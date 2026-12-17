// תשובה קולית של גבריאלה להודעה קולית של הסוכן/ת (docs/voice-reply-spec.md).
//
// הזרימה: הודעה קולית שהסוכן/ת הקליט/ה בעצמו/ה (לא מועברת) מסומנת ב-VOICE_MARK
// בתחילת הטקסט שנכנס לרצף. ‏playTextTurn קורא את הסימון, מכין את ההקשר (לשון
// הפנייה, והוראה שהתשובה תוקרא), ואחרי שהמודל ענה - מנסה להקריא ב-ElevenLabs
// ולשלוח כהודעה קולית. **כל כשל, בכל שלב, הוא תשובת טקסט כמו היום.**
//
// מה שנשבר בשקט:
// * הסימון חייב לרדת לפני המודל (takeVoiceMarks). הוא עובר דרך pending_texts
//   במסד, ואחרי [[rq:n]] כשהתור חוזר.
// * ב-eleven_v3 סוגריים מרובעים הם הוראות לקול שמבוצעות ולא מוקראות, ולכן
//   speakableText מוחקת כל [...] ו-<...> - גם כשהן הגיעו מציטוט של מודעה.
// * הנמען הוא תמיד השולח של ההודעה הנכנסת (index.ts), לעולם לא טקסט מהתשובה.
// * התקרות נבדקות **לפני** הקריאה ל-ElevenLabs: אחריה הכסף כבר שולם.

/** סימון פנימי בתחילת הטקסט שנכנס לרצף: "הודעה קולית שהסוכן/ת הקליט/ה". */
export const VOICE_MARK = "[[vn]]";

const RQ_PREFIX = /^\[\[rq:\d+\]\]/;

/** מסמן טקסט של הודעה קולית. ריק נשאר ריק. */
export function markVoiceNote(text: string): string {
  return text.trim() ? VOICE_MARK + text : text;
}

/**
 * מוריד את הסימון מכל טקסט ברצף. ‏`lastIsVoice` - הטקסט האחרון שאינו ריק היה
 * הודעה קולית: גבריאלה עונה בצורה שבה הסוכן/ת פנה/תה אחרון/ה.
 * הסימון יכול לשבת אחרי [[rq:n]] (תור שחזר) - נשאר שם, רק בלי הסימון.
 */
export function takeVoiceMarks(texts: string[]): { texts: string[]; lastIsVoice: boolean } {
  let lastIsVoice = false;
  const out = texts.map((raw) => {
    const text = String(raw ?? "");
    const rq = RQ_PREFIX.exec(text)?.[0] || "";
    const rest = text.slice(rq.length);
    const voice = rest.startsWith(VOICE_MARK);
    const clean = rq + (voice ? rest.slice(VOICE_MARK.length) : rest);
    if (clean.replace(RQ_PREFIX, "").trim()) lastIsVoice = voice;
    return clean;
  });
  return { texts: out, lastIsVoice };
}

export type Gender = "male" | "female" | null;

export function genderOf(value: unknown): Gender {
  return value === "male" || value === "female" ? value : null;
}

/** תקרת אורך: מעל כדקה של דיבור (512KB ב-64kbps) וואטסאפ מציג סמל הורדה ולא הודעה קולית. */
export const VOICE_MAX_CHARS = 550;

// סיומות נקבה אחרי לוכסן. כל דבר אחר הוא מילה שלמה.
const GENDER_SUFFIXES = new Set(["ה", "י", "ת", "תה", "ית", "ים", "ות"]);
// "את/ה" הפוך מהכלל: הזכר ארוך יותר.
const ATA: Record<string, [string, string]> = { "את/ה": ["אתה", "את"], "אתה/את": ["אתה", "את"] };
const FINAL_TO_REGULAR: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

/**
 * לוכסן מגדרי ("שלח/י", "הסוכן/ת", "לו/ה", "ענה/תה", "הוא/היא") לפי המין.
 * בלי מין ידוע - null: אין צורה אחת להקריא, והתשובה יוצאת כטקסט.
 */
export function resolveGenderSlashes(text: string, gender: Gender): string | null {
  // "ו/או" אינו מגדרי
  text = text.replace(/(^|[^\u05D0-\u05EA])ו\/או(?![\u05D0-\u05EA])/g, "$1או");
  const re = /([\u05D0-\u05EA]+)\/([\u05D0-\u05EA]+)/g;
  if (!re.test(text)) return text;
  if (!gender) return null;
  re.lastIndex = 0;
  return text.replace(re, (m, base: string, alt: string) => {
    const fixed = ATA[m];
    if (fixed) return gender === "male" ? fixed[0] : fixed[1];
    // שתי מילים שלמות ("הוא/היא", "לו/לה"): מה שאחרי הלוכסן אינו סיומת
    if (!GENDER_SUFFIXES.has(alt)) return gender === "male" ? base : alt;
    if (gender === "male") return base;
    const last = base.slice(-1);
    // "רוצה/ה" → רוצה, "ענה/תה" → ענתה, "לו/ה" → לה, "אותו/ה" → אותה
    if (last === "ה" || (last === "ו" && alt === "ה")) return base.slice(0, -1) + alt;
    // "הסוכן/ת" → הסוכנת, "שלח/י" → שלחי, "יכול/ה" → יכולה
    return base.slice(0, -1) + (FINAL_TO_REGULAR[last] || last) + alt;
  });
}

const URL_RE = /(https?:\/\/|www\.|wa\.me\/|\b[\w-]+\.(co\.il|com|org|net|io|il)\b)/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/;
// טלפון: 050-1234567, ‏0501234567, ‏+972..., ‏04-6123456. לא מחיר (1,250,000) ולא שנה.
const PHONE_RE = /(\+?972[\s-]?|\b0)\d{1,2}[\s-]?\d{3}[\s-]?\d{4}\b/;

export type Speakable = { ok: true; text: string } | { ok: false; reason: string };

/**
 * הטקסט כפי שיוקרא, או סיבה למה התשובה יוצאת כטקסט.
 * לא מוקראים: קישור, מייל, טלפון (מה שהסוכן/ת צריך/ה לראות), לוכסן מגדרי בלי
 * מין ידוע, ותשובה ארוכה מהתקרה. מוסרים: סימוני עיצוב, אימוג'י, סוגריים.
 * הסכומים נשארים בספרות - v3 מקריא אותם נכון (מבחן השמיעה, 17.12.2026).
 */
export function speakableText(raw: string, gender: Gender): Speakable {
  const text = String(raw || "");
  if (URL_RE.test(text)) return { ok: false, reason: "link" };
  if (EMAIL_RE.test(text)) return { ok: false, reason: "email" };
  if (PHONE_RE.test(text)) return { ok: false, reason: "phone" };
  let s = text
    .replace(/\[[^\]\n]*\]/g, " ") // ב-v3: הוראות לקול
    .replace(/<[^>\n]*>/g, " ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[\u200d\ufe0f\u20e3]/g, "")
    .replace(/[*_~`]/g, "")
    .replace(/^\s*[-•·]\s+/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
  const resolved = resolveGenderSlashes(s, gender);
  if (resolved == null) return { ok: false, reason: "gender_slash" };
  s = resolved;
  if (!s) return { ok: false, reason: "empty" };
  if (s.length > VOICE_MAX_CHARS) return { ok: false, reason: "too_long" };
  return { ok: true, text: s };
}

/** קובץ Ogg מתחיל ב-"OggS". כל דבר אחר (JSON של שגיאה) אינו נשלח כשמע. */
export function isOgg(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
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

function elevenKey(): string {
  return (Deno.env.get("ELEVENLABS_API_KEY") || Deno.env.get("ELEVEN_LABS_API_KEY") ||
    Deno.env.get("XI_API_KEY") || "").trim();
}

/** דלית (MEuFCMd6dNJqQaLoEa8r), ו-eleven_v3 - החלטת תומר אחרי מבחן השמיעה. */
const VOICE_ID = () => (Deno.env.get("ELEVENLABS_VOICE_ID") || "MEuFCMd6dNJqQaLoEa8r").trim();
const VOICE_MODEL = () => (Deno.env.get("ELEVENLABS_VOICE_MODEL") || "eleven_v3").trim();
const TTS_TIMEOUT_MS = 25_000;

export const VOICE_DAILY_CAP_DEFAULT = 30;
export const VOICE_GLOBAL_CAP_DEFAULT = 1000;

// deno-lint-ignore no-explicit-any
type Db = any;

/**
 * מין הסוכן/ת ו"רק טקסט". שתי שאילתות נפרדות, כי העמודה voice_replies נולדת
 * במיגרציה שרצה אחרי שהפונקציה כבר באוויר: כשל בה = לא מקריאים, והמין עדיין נקרא.
 */
export async function loadVoicePrefs(db: Db, agentId: string): Promise<{ gender: Gender; voiceReplies: boolean }> {
  const [member, prefs] = await Promise.all([
    db.from("agency_members").select("gender").eq("id", agentId).maybeSingle(),
    db.from("agent_notification_preferences").select("voice_replies").eq("agent_id", agentId).maybeSingle(),
  ]);
  if (member.error) console.warn("voice prefs: gender read failed", member.error.message);
  if (prefs.error) console.warn("voice prefs: voice_replies read failed", prefs.error.message);
  return {
    gender: member.error ? null : genderOf(member.data?.gender),
    // בלי שורה = ברירת המחדל (דלוק). שגיאה = טקסט.
    voiceReplies: prefs.error ? false : prefs.data?.voice_replies !== false,
  };
}

/** תחילת היום בשעון ישראל, כ-ISO. */
export function israelDayStartIso(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jerusalem", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offsetMs = wall - now.getTime();
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")) - offsetMs).toISOString();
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
export async function checkVoiceQuota(db: Db, agentId: string): Promise<VoiceQuota> {
  try {
    const since = israelDayStartIso();
    const voiceRows = () => db.from("whatsapp_messages").select("id", { count: "exact", head: true })
      .eq("direction", "out").eq("msg_type", "voice").gte("created_at", since);
    const [cfg, mine, all] = await Promise.all([
      db.from("pricing_config").select("key, value")
        .in("key", ["gabriela_voice_daily_cap", "gabriela_voice_daily_global_cap"]),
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
      num("gabriela_voice_daily_cap", VOICE_DAILY_CAP_DEFAULT),
      num("gabriela_voice_daily_global_cap", VOICE_GLOBAL_CAP_DEFAULT),
    );
  } catch (err) {
    console.error("voice quota read failed", String((err as Error)?.message || err));
    return { ok: false, reason: "read_failed" };
  }
}

/**
 * התקרה הכללית נחצתה: התראה אחת למנהלי הפלטפורמה ליום. התפיסה היא שורה ב-
 * gabriela_voice_cap_alerts (מפתח = התאריך), ומי שהכניס/ה אותה שולח/ת.
 */
export async function claimGlobalCapAlert(db: Db): Promise<boolean> {
  const day = israelDayStartIso().slice(0, 10);
  const { data, error } = await db.from("gabriela_voice_cap_alerts")
    .upsert({ day }, { onConflict: "day", ignoreDuplicates: true })
    .select("day");
  if (error) {
    console.warn("voice cap alert claim failed", error.message);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

export class VoiceStageError extends Error {
  stage: "tts" | "upload" | "send";
  status: number | null;
  constructor(stage: "tts" | "upload" | "send", status: number | null, detail: string) {
    super(`voice ${stage}${status != null ? ` ${status}` : ""}: ${detail.slice(0, 200)}`);
    this.stage = stage;
    this.status = status;
  }
}

/** ‏ElevenLabs → Ogg Opus. זורקת VoiceStageError("tts") על כל מה שאינו 200 עם Ogg. */
export async function synthesizeVoice(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(VOICE_ID())}` +
    "?output_format=opus_48000_64";
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "xi-api-key": elevenKey(), "Content-Type": "application/json", Accept: "audio/ogg" },
      body: JSON.stringify({ text, model_id: VOICE_MODEL() }),
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    });
  } catch (err) {
    throw new VoiceStageError("tts", null, String((err as Error)?.name || err));
  }
  if (!res.ok) {
    // גוף השגיאה ליומן בקיצור. המפתח אינו בו (הוא בכותרת שלנו).
    throw new VoiceStageError("tts", res.status, (await res.text().catch(() => "")).slice(0, 200));
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!isOgg(bytes)) throw new VoiceStageError("tts", res.status, `not ogg (${res.headers.get("content-type")})`);
  return bytes;
}
