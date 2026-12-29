// תשובה קולית של גבריאלה להודעה קולית של הסוכן/ת (docs/voice-reply-spec.md).
//
// הזרימה: הודעה קולית שהסוכן/ת הקליט/ה בעצמו/ה (לא מועברת) מסומנת ב-VOICE_MARK
// בתחילת הטקסט שנכנס לרצף (markVoiceNote ב-turn-lock.ts). ‏playTextTurn קורא את הסימון, מכין את ההקשר (לשון
// הפנייה, והוראה שהתשובה תוקרא), ואחרי שהמודל ענה - מנסה להקריא ב-ElevenLabs
// ולשלוח כהודעה קולית. **כל כשל, בכל שלב, הוא תשובת טקסט כמו היום.**
//
// מה שנשבר בשקט:
// * הסימון חייב לרדת לפני המודל (takeQueueMarks). הוא עובר דרך pending_texts
//   במסד, ואחרי [[rq:n]] כשהתור חוזר.
// * ב-eleven_v3 סוגריים מרובעים הם הוראות לקול (_shared/tts.ts, speakableText).
// * הנמען הוא תמיד השולח של ההודעה הנכנסת (index.ts), לעולם לא טקסט מהתשובה.
// * התקרות נבדקות **לפני** הקריאה ל-ElevenLabs: אחריה הכסף כבר שולם.

import { israelStartIso } from "../_shared/il-time.ts";
import { dalitVoice, elevenKey, type Speakable, speakableText as speakableFor, synthesize } from "../_shared/tts.ts";

export type Gender = "male" | "female" | null;

export function genderOf(value: unknown): Gender {
  return value === "male" || value === "female" ? value : null;
}

/** תקרת אורך: מעל כדקה של דיבור (512KB ב-64kbps) וואטסאפ מציג סמל הורדה ולא הודעה קולית. */
export const VOICE_MAX_CHARS = 550;

/** הטקסט כפי שיוקרא בוואטסאפ, בתקרת האורך של הודעה קולית (_shared/tts.ts). */
export function speakableText(raw: string): Speakable {
  return speakableFor(raw, VOICE_MAX_CHARS);
}

/**
 * שורות להקשר התור (לא ל-SYSTEM_STATIC: הן אישיות, והמטמון משותף לכולם).
 * לשון הפנייה בכל תור כשהיא ידועה; הוראת ההקראה רק כשהתשובה תוקרא.
 */
export function addressNote(gender: Gender, speak: boolean): string {
  const lines: string[] = [];
  if (gender === "male") lines.push("לשון הפנייה: הסוכן הוא גבר - פני אליו בלשון זכר, בלי לוכסנים (\"שלח\", לא \"שלח/י\").");
  if (gender === "female") lines.push("לשון הפנייה: הסוכנת היא אישה - פני אליה בלשון נקבה, בלי לוכסנים (\"שלחי\", לא \"שלח/י\").");
  if (speak) {
    lines.push(
      "**הסוכן/ת שלח/ה הודעה קולית, והתשובה שלך תוקרא בקול.** לכתוב כמו שמדברים: עד חמישה משפטים " +
        `(עד ${VOICE_MAX_CHARS} תווים), בלי רשימות, בלי כוכביות, בלי אימוג'י ובלי סוגריים. ` +
        (gender ? "" : "לשון הפנייה לא ידועה: לנסח בלי פנייה ממוגדרת (\"אפשר לשלוח\", \"רוצים שאתאם?\") ובלי לוכסנים. ") +
        "בלי שום לוכסן בין מילים, גם לא על לקוחות ובעלים (\"הלקוח/ה\" - בשם או בלי מגדר; " +
        "\"מכירה/השכרה\" - \"מכירה או השכרה\"). " +
        "אם חייבים קישור, טלפון או רשימה ארוכה - לכתוב רגיל, והתשובה תצא כטקסט.",
    );
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// ההגדרות, ההעדפות והתקרות
// ---------------------------------------------------------------------------

/** המתג בשרת: כבוי עד ש-GABRIELA_VOICE_REPLY=on. */
export function voiceReplyEnabled(): boolean {
  return (Deno.env.get("GABRIELA_VOICE_REPLY") || "").trim().toLowerCase() === "on" && !!elevenKey();
}

const VOICE_DAILY_CAP_DEFAULT = 30;
const VOICE_DAILY_CAP_PREMIUM_DEFAULT = 50;
const VOICE_GLOBAL_CAP_DEFAULT = 1000;

// deno-lint-ignore no-explicit-any
type Db = any;

/**
 * "רק טקסט" (voice_replies). נקרא רק בתור שעומד לדבר. בלי שורה = דלוק; שגיאה
 * (למשל העמודה עוד לא קיימת, כי המיגרציה רצה אחרי הפונקציה) = טקסט.
 */
export async function voiceRepliesOn(db: Db, agentId: string): Promise<boolean> {
  const { data, error } = await db.from("agent_notification_preferences")
    .select("voice_replies").eq("agent_id", agentId).maybeSingle();
  if (error) {
    console.warn("voice_replies read failed", error.message);
    return false;
  }
  return data?.voice_replies !== false;
}

export type VoiceQuota = { ok: true } | { ok: false; reason: "agent_cap" | "global_cap" | "read_failed" };

/** הכרעה טהורה מול שתי התקרות. ‏>= כי ההודעה הנוכחית עוד לא נרשמה. */
export function quotaDecision(agentUsed: number, globalUsed: number, agentCap: number, globalCap: number): VoiceQuota {
  if (globalUsed >= globalCap) return { ok: false, reason: "global_cap" };
  if (agentUsed >= agentCap) return { ok: false, reason: "agent_cap" };
  return { ok: true };
}

/**
 * כמה תשובות קוליות יצאו היום (שעון ישראל), לסוכן/ת ולכל הפלטפורמה, מול התקרות
 * ב-pricing_config. נספר כל ניסיון שהגיע ל-ElevenLabs (שורה msg_type = 'voice'),
 * גם כשנכשל אחר כך - שם כבר שולם. כשל בקריאה = לא מקריאים.
 */
export async function checkVoiceQuota(db: Db, agentId: string, tier: string): Promise<VoiceQuota> {
  // ב-Elite תקרה נפרדת (תומר, 29.12.2026)
  const [capKey, capDefault] = tier === "premium"
    ? ["gabriela_voice_daily_cap_premium", VOICE_DAILY_CAP_PREMIUM_DEFAULT] as const
    : ["gabriela_voice_daily_cap", VOICE_DAILY_CAP_DEFAULT] as const;
  try {
    const since = israelStartIso("day");
    const voiceRows = () => db.from("whatsapp_messages").select("id", { count: "exact", head: true })
      .eq("direction", "out").eq("msg_type", "voice").gte("created_at", since);
    const [cfg, mine, all] = await Promise.all([
      db.from("pricing_config").select("key, value")
        .in("key", [capKey, "gabriela_voice_daily_global_cap"]),
      voiceRows().eq("agent_id", agentId),
      voiceRows(),
    ]);
    if (mine.error || all.error) throw mine.error || all.error;
    const num = (key: string, dflt: number) => {
      const v = Number((cfg.data || []).find((r: { key: string }) => r.key === key)?.value);
      return Number.isFinite(v) && v >= 0 ? v : dflt;
    };
    return quotaDecision(
      mine.count ?? 0,
      all.count ?? 0,
      num(capKey, capDefault),
      num("gabriela_voice_daily_global_cap", VOICE_GLOBAL_CAP_DEFAULT),
    );
  } catch (err) {
    console.error("voice quota read failed", String((err as Error)?.message || err));
    return { ok: false, reason: "read_failed" };
  }
}

/** ‏ElevenLabs → Ogg Opus, בקול של דלית (החלטת תומר אחרי מבחן השמיעה). */
export function synthesizeVoice(text: string): Promise<Uint8Array<ArrayBuffer>> {
  return synthesize(text, { voiceId: dalitVoice(), format: "ogg" });
}
