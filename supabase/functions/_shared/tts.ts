// הקראה ב-ElevenLabs - משותף לגבריאלה בוואטסאפ (דלית, Ogg) ולמנטור בקול ב-CRM
// (ארז, mp3). docs/voice-reply-spec.md, docs/mentor-voice-plan.md.
//
// מה שנשבר בשקט:
// * ב-eleven_v3 סוגריים מרובעים הם הוראות לקול שמבוצעות ולא מוקראות, ולכן
//   speakableText מוחקת כל [...] ו-<...> - גם כשהן הגיעו מציטוט של מודעה.
// * המפתח רק בכותרת הבקשה. גוף השגיאה נכנס ליומן בקיצור, והמפתח אינו בו.
// * כל מה שאינו 200 עם קובץ שמע מהסוג שביקשנו זורק MediaStageError("tts").
//   ‏JSON של שגיאה שהגיע עם 200 אינו נשלח כשמע.

import { MediaStageError } from "./media-error.ts";

/** הקול של דלית (החלטת תומר אחרי מבחן השמיעה), או הקול שבסוד ELEVENLABS_VOICE_ID. גבריאלה וקריינות הסיורים */
export function dalitVoice(): string {
  return (Deno.env.get("ELEVENLABS_VOICE_ID") || "MEuFCMd6dNJqQaLoEa8r").trim();
}

export function elevenKey(): string {
  return (Deno.env.get("ELEVENLABS_API_KEY") || Deno.env.get("ELEVEN_LABS_API_KEY") ||
    Deno.env.get("XI_API_KEY") || "").trim();
}

/**
 * לוכסן בין שתי מילים בעברית אינו מוקרא: "הלקוח/ה" מתאר אדם שלישי שמינו לא
 * ידוע, "מכירה/השכרה" אינו מגדר בכלל, ו"כשאת/ה" מתהפך בכל כלל של סיומות. לכן לא
 * מנחשים - התשובה יוצאת בכתב. ההוראה במודל אומרת לכתוב בלי לוכסנים כשהתשובה
 * תוקרא. "ו/או" אינו לוכסן כזה והופך ל"או".
 */
export function dropSlashForms(text: string): string | null {
  const s = text.replace(/(^|[^\u05D0-\u05EA])ו\/או(?![\u05D0-\u05EA])/g, "$1או");
  return /[\u05D0-\u05EA]\/[\u05D0-\u05EA]/.test(s) ? null : s;
}

const URL_RE = /(https?:\/\/|www\.|wa\.me\/|\b[\w-]+\.(co\.il|com|org|net|io|il)\b)/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/;
// טלפון: 050-1234567, ‏0501234567, ‏+972..., ‏04-6123456. לא מחיר (1,250,000) ולא שנה.
const PHONE_RE = /(\+?972[\s-]?|\b0)\d{1,2}[\s-]?\d{3}[\s-]?\d{4}\b/;

export type Speakable = { ok: true; text: string } | { ok: false; reason: string };

/** מסיר מה שאסור להקריא: הוראות לקול, תגיות, אימוג'י, סימוני עיצוב ותבליטים. */
export function stripSpeechMarkup(text: string): string {
  return text
    .replace(/\[[^\]\n]*\]/g, " ") // ב-v3: הוראות לקול
    .replace(/<[^>\n]*>/g, " ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[\u200d\ufe0f\u20e3]/g, "")
    .replace(/[*_~`#]/g, "")
    .replace(/^\s*([-•·]|\d+[.)])\s+/gm, "")
    .replace(/[ \t]+/g, " ");
}

/**
 * הטקסט כפי שיוקרא, או סיבה למה התשובה יוצאת כטקסט.
 * לא מוקראים: קישור, מייל, טלפון (מה שצריך לראות), לוכסן בין מילים
 * (dropSlashForms), ותשובה ארוכה מהתקרה. מוסרים: סימוני עיצוב, אימוג'י, סוגריים.
 * הסכומים נשארים בספרות - v3 מקריא אותם נכון (מבחני השמיעה, 17-18.12.2026).
 */
export function speakableText(raw: string, maxChars: number): Speakable {
  const text = String(raw || "");
  if (URL_RE.test(text)) return { ok: false, reason: "link" };
  if (EMAIL_RE.test(text)) return { ok: false, reason: "email" };
  if (PHONE_RE.test(text)) return { ok: false, reason: "phone" };
  let s = stripSpeechMarkup(text)
    .replace(/\n{2,}/g, "\n")
    .trim();
  const resolved = dropSlashForms(s);
  if (resolved == null) return { ok: false, reason: "slash" };
  s = resolved;
  if (!s) return { ok: false, reason: "empty" };
  if (s.length > maxChars) return { ok: false, reason: "too_long" };
  return { ok: true, text: s };
}

/** קובץ Ogg מתחיל ב-"OggS". */
export function isOgg(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
}

/** ‏mp3: תגית ID3, או מסגרת שמתחילה ב-11 ביטים דלוקים. */
export function isMp3(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

export type TtsFormat = "ogg" | "mp3";

const FORMATS: Record<TtsFormat, { query: string; accept: string; check: (b: Uint8Array) => boolean }> = {
  // וואטסאפ: הודעה קולית היא Ogg Opus בלבד
  ogg: { query: "opus_48000_64", accept: "audio/ogg", check: isOgg },
  // דפדפן: ספארי באייפון אינו מנגן Ogg/Opus בכל הגרסאות
  mp3: { query: "mp3_44100_64", accept: "audio/mpeg", check: isMp3 },
};

const TTS_TIMEOUT_MS = 25_000;

/** ‏ElevenLabs → בתים של שמע. המודל: eleven_v3 (מבחן השמיעה), אלא אם הסוד אומר אחרת. */
export async function synthesize(
  text: string,
  opts: { voiceId: string; format: TtsFormat },
): Promise<Uint8Array<ArrayBuffer>> {
  const fmt = FORMATS[opts.format];
  const model = (Deno.env.get("ELEVENLABS_VOICE_MODEL") || "eleven_v3").trim();
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}` +
    `?output_format=${fmt.query}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "xi-api-key": elevenKey(), "Content-Type": "application/json", Accept: fmt.accept },
      body: JSON.stringify({ text, model_id: model }),
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    });
  } catch (err) {
    throw new MediaStageError("tts", null, `voice tts: ${String((err as Error)?.name || err)}`);
  }
  if (!res.ok) {
    throw new MediaStageError("tts", res.status, `voice tts ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!fmt.check(bytes)) {
    throw new MediaStageError("tts", res.status, `voice tts: not ${opts.format} (${res.headers.get("content-type")})`);
  }
  return bytes;
}
