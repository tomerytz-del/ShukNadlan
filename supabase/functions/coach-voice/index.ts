// ============================================================================
// coach-voice — המנטור בקול ב-CRM (docs/mentor-voice-plan.md, docs/coaches.md)
//
// שאלה שנאמרה בקול, ותשובה בטקסט ובקול של ארז (ElevenLabs). **הכול עובר ב-askCoach**
// (‏_shared/coach/ask.ts), כמו coach-ask: אותה הרשאה, אותה בדיקת הזרקה, אותה מכסה
// יומית ואותו יומן. מה שנוסף כאן: הגייט של המסלול, התמלול כגיבוי, וההקראה.
//
// ‏verify_jwt = true, והסוכן/ת נגזר/ת מה-JWT בלבד.
//
// מה שנשבר בשקט:
// * **הגייט לפני כל דבר שעולה כסף** (תמלול, מודל, הקראה): מנוי חודשי בתשלום
//   בלבד, PROFESSIONAL או Elite (‏paidSubscriptionOk). המנטור בטקסט (coach-ask)
//   נשאר לכל המסלולים - החלטת תומר, 18.12.2026. הבדיקה בדפדפן היא רק תצוגה.
// * **התשובה לעולם לא נכשלת בגלל הקול.** טקסט שאינו ניתן להקראה, התקרה הכללית,
//   או כל כשל של ElevenLabs = ‏`audio: null` עם `audio_skipped`, והתשובה מוצגת.
// * **התקרה הכללית נספרת לפני הקריאה ל-ElevenLabs**, מהשורות שכבר ניסו
//   (‏tts_chars), כי אחרי הקריאה הכסף כבר שולם.
// * ההקלטה עצמה (גיבוי Whisper) לא נשמרת. נשמר רק טקסט השאלה, כמו בשאלה מוקלדת.
//
// גוף הבקשה: ‏JSON ‏{ kind, question, speak? }  ← הכתבה בדפדפן
//            או multipart: kind, audio, speak?    ← גיבוי Whisper
//            או ‏{ probe: true }                  ← ה-CRM: { ok } / coach_voice_off / coach_voice_tier
// תשובה:     { question, answer, remaining, audio: <base64 mp3> | null, audio_skipped? }
//            או { error }
// ============================================================================
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { adminAlertDbFor, notifyPlatformAdminsOnce } from "../_shared/admin-alert.ts";
import { askCoach } from "../_shared/coach/ask.ts";
import type { CoachKind } from "../_shared/coach/payload.ts";
import { israelStartIso } from "../_shared/il-time.ts";
import { MediaStageError } from "../_shared/media-error.ts";
import { paidSubscriptionOk } from "../_shared/paid-tier.ts";
import { elevenKey, speakableText, synthesize } from "../_shared/tts.ts";
import { sniff, transcribeDetail, WHISPER_MAX_BYTES } from "../_shared/whisper.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// ארז - "Erez - Natural Israeli Hebrew" (החלטת תומר אחרי מבחן השמיעה, 18.12.2026)
const VOICE_ID = (Deno.env.get("MENTOR_VOICE_ID") || "AZzja2JCoYeMe9vDQBll").trim();
// כ-90 מילים מדוברות הן כ-500 תווים; התקרה משאירה מרווח לתשובה שהתארכה מעט
export const MENTOR_VOICE_MAX_CHARS = 900;
const GLOBAL_CAP_DEFAULT = 500;
// 60 שניות הקלטה ב-webm/opus או mp4/aac הן הרבה פחות מזה; התקרה נגד קובץ אחר
const AUDIO_MAX_BYTES = Math.min(WHISPER_MAX_BYTES, 4 * 1024 * 1024);

/** המתג בשרת: כבוי עד ש-MENTOR_VOICE=on, ובלי מפתח של ElevenLabs. */
function mentorVoiceOn(): boolean {
  return (Deno.env.get("MENTOR_VOICE") || "").trim().toLowerCase() === "on" && !!elevenKey();
}

function corsHeaders() {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: corsHeaders() });
}

type Input = { kind: string; question?: string; audio?: File; speak: boolean; probe?: boolean };

async function readInput(req: Request): Promise<Input | null> {
  const type = req.headers.get("content-type") || "";
  try {
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const audio = form.get("audio");
      return {
        kind: String(form.get("kind") || ""),
        audio: audio instanceof File ? audio : undefined,
        speak: form.get("speak") !== "0",
      };
    }
    const body = await req.json();
    return { kind: String(body?.kind || ""), question: body?.question, speak: body?.speak !== false, probe: body?.probe === true };
  } catch {
    return null;
  }
}

/** תמלול ההקלטה (גיבוי, כשאין הכתבה בדפדפן). ‏null + silent = לא נשמע דיבור. */
async function transcribeUpload(audio: File): Promise<{ text: string | null; silent: boolean; tooBig?: boolean }> {
  if (audio.size > AUDIO_MAX_BYTES) return { text: null, silent: false, tooBig: true };
  const bytes = new Uint8Array(await audio.arrayBuffer());
  const kind = sniff(bytes);
  // הסיומת לפי הבתים: ספארי מקליט mp4/aac, כרום webm/opus
  const [mime, ext] = kind.startsWith("mp4(") ? ["audio/mp4", "m4a"]
    : kind === "ogg" ? ["audio/ogg", "ogg"]
    : ["audio/webm", "webm"];
  return await transcribeDetail(Deno.env.get("OPENAI_API_KEY") || "", bytes, mime, ext, WHISPER_MENTOR_HINT);
}

// רמז אוצר מילים ל-Whisper: שאלה של יועץ/ת נדל״ן למנטור, לא שיחה עם לקוח/ה
const WHISPER_MENTOR_HINT = "שאלה של יועץ נדל״ן למנטור: לידים, בלעדיות, עמלה, בעלי נכס, קונים, שוכרים, " +
  "מחיר מבוקש, דוח CMA, מיניסייט, פגישה, סיור, התנגדות, משא ומתן.";

// deno-lint-ignore no-explicit-any
type Db = any;

/** כמה הקראות של המנטור יצאו היום (שעון ישראל) בכל הפלטפורמה, מול התקרה. כשל = לא מקריאים. */
async function underGlobalCap(service: Db): Promise<boolean | null> {
  try {
    const [cfg, used] = await Promise.all([
      service.from("pricing_config").select("value").eq("key", "mentor_voice_daily_global_cap").maybeSingle(),
      service.from("coach_questions").select("id", { count: "exact", head: true })
        .eq("channel", "voice").not("tts_chars", "is", null).gte("created_at", israelStartIso("day")),
    ]);
    if (used.error) throw used.error;
    const cap = Number(cfg.data?.value);
    return (used.count ?? 0) < (Number.isFinite(cap) && cap >= 0 ? cap : GLOBAL_CAP_DEFAULT);
  } catch (err) {
    console.error("mentor voice cap read failed", String((err as Error)?.message || err));
    return null;
  }
}

/** ‏audio_skipped ביומן (וגם tts_chars כשהגענו ל-ElevenLabs). שגיאה כאן אינה מפילה תשובה. */
async function logVoice(service: Db, logId: string | undefined, patch: Record<string, unknown>) {
  if (!logId) return;
  const { error } = await service.from("coach_questions").update(patch).eq("id", logId);
  if (error) console.error("mentor voice log failed", error.message);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!mentorVoiceOn()) return json({ error: "coach_voice_off" }, 503);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing_authorization" }, 401);

  // מי שואל/ת: מה-JWT בכותרת, לא מה-body
  const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await authed.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "unauthorized" }, 401);

  const service = createClient(supabaseUrl, serviceRoleKey);
  const { data: me, error: meErr } = await service.from("agency_members")
    .select("id, tier, billing_status, active").eq("user_id", userData.user.id).maybeSingle();
  if (meErr) return json({ error: "db_error" }, 500);
  if (!me) return json({ error: "no_matching_agent_profile" }, 403);
  // הגייט: לפני התמלול, לפני המודל ולפני ההקראה
  if (!paidSubscriptionOk(me)) return json({ error: "coach_voice_tier" }, 403);

  const input = await readInput(req);
  if (!input) return json({ error: "invalid_body" }, 400);
  // ה-CRM שואל פעם אחת בטעינה אם להציג 🎤, מנעול או כלום: המתג והמסלול נבדקו למעלה
  if (input.probe) return json({ ok: true });

  const t0 = Date.now();
  let question = typeof input.question === "string" ? input.question : "";
  let sttMs = 0;
  if (input.audio) {
    const stt = await transcribeUpload(input.audio);
    sttMs = Date.now() - t0;
    if (stt.tooBig) return json({ error: "coach_voice_too_long" }, 413);
    if (!stt.text) return json({ error: stt.silent ? "coach_voice_silent" : "coach_voice_stt_failed" }, stt.silent ? 422 : 503);
    question = stt.text;
  }

  const t1 = Date.now();
  const r = await askCoach(service, me.id as string, input.kind as CoachKind, question, { voice: true });
  const llmMs = Date.now() - t1;
  if ("error" in r) {
    return json({ error: r.error, ...(r.remaining != null ? { remaining: r.remaining } : {}) }, r.status);
  }
  const base = { question: question.trim(), answer: r.answer, remaining: r.remaining };

  const skip = async (reason: string) => {
    await logVoice(service, r.logId, { audio_skipped: reason });
    console.log(`coach voice ${me.id} skipped=${reason} stt_ms=${sttMs} llm_ms=${llmMs} total_ms=${Date.now() - t0}`);
    return json({ ...base, audio: null, audio_skipped: reason });
  };

  if (!input.speak) return await skip("muted");
  const spoken = speakableText(r.answer, MENTOR_VOICE_MAX_CHARS);
  if (!spoken.ok) return await skip(spoken.reason);
  const under = await underGlobalCap(service);
  if (under === null) return await skip("cap_read_failed");
  if (!under) {
    // פעם אחת ביום (כפילות לפי כותרת מאז חצות בישראל)
    await notifyPlatformAdminsOnce(adminAlertDbFor(service), {
      type: "ops_alert",
      title: "המנטור: התקרה היומית של תשובות בקול",
      body: "הגענו לתקרה היומית של הקראות המנטור בכל הפלטפורמה. עד חצות התשובות מוצגות בטקסט בלבד. " +
        "התקרה ב-pricing_config (mentor_voice_daily_global_cap).",
      sinceIso: israelStartIso("day"),
    });
    return await skip("global_cap");
  }

  // נספר בתקרה מרגע הניסיון: מכאן ElevenLabs מחייבת גם אם משהו נכשל אחר כך
  await logVoice(service, r.logId, { tts_chars: spoken.text.length });
  const t2 = Date.now();
  try {
    const bytes = await synthesize(spoken.text, { voiceId: VOICE_ID, format: "mp3" });
    console.log(`coach voice ${me.id} chars=${spoken.text.length} stt_ms=${sttMs} llm_ms=${llmMs} ` +
      `tts_ms=${Date.now() - t2} total_ms=${Date.now() - t0}`);
    return json({ ...base, audio: encodeBase64(bytes) });
  } catch (err) {
    const e = err as MediaStageError;
    console.error("mentor voice tts failed", String(e?.message || err));
    return await skip(`voice_failed:${e instanceof MediaStageError ? `${e.stage}:${e.status ?? "-"}` : "network:-"}`);
  }
});
