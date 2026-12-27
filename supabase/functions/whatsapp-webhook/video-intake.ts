// ---------------------------------------------------------------------------
// סרטון שסוכן/ת שולח/ת בוואטסאפ, בדרך למודעה
//
// עד 1.12.2026 סרטון נכנס נענה במשפט קבוע ("סרטונים אפשר להעלות מהדשבורד")
// ולא נשמר בשום מקום. התור שאחריו ("תכניסי את הסרטון למודעה 1512") לא ידע
// שהגיע סרטון, גבריאלה ענתה "לא הגיע אליי סרטון", ניחשה איפה מעלים ב-CRM,
// ואז חזרה בה והפנתה לתמיכה - על שדה שקיים ("סרטון הנכס" בעריכת הנכס).
//
// מעכשיו הקובץ נשמר בדלי property-videos תחת `<agent_id>/whatsapp/`, התור
// מקבל שורת סימון, והכלי `attach_video` (‏agent.ts) מצמיד אותו לנכס שהסוכן/ת
// אמר/ה. **הסרטון אינו מצורף לשום נכס בלי שנאמר לאיזה** - אותו לקח של תמונה
// זרה במודעה (27.10.2026).
//
// אין עמודת מצב חדשה: "הסרטון הממתין" הוא הקובץ האחרון בתיקייה, והצירוף
// מעביר אותו משם לתיקיית הנכס. כך אין מיגרציה, ואין מה שיתיישן בשיחה.
// ---------------------------------------------------------------------------

import { mp4SecondsFromBytes } from "../_shared/property-video.ts";

/** אותן תקרות של ההעלאה מה-CRM (‏assets/crm.js, ‏VIDEO_MAX_SECONDS). */
const VIDEO_INTAKE_MAX_BYTES = 50 * 1024 * 1024;
const VIDEO_INTAKE_MAX_SECONDS = 90;
/** מרווח קטן: סרטון של "דקה וחצי" מהטלפון יוצא לעתים 90.4 שניות. */
const LENGTH_SLACK_SECONDS = 2;
/** סרטון שהגיע לפני יותר מזה אינו "הסרטון ששלחתי עכשיו". */
export const VIDEO_PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** הסוגים שהדלי מקבל ושדף הנכס מנגן. וואטסאפ מוסר כמעט תמיד video/mp4. */
const VIDEO_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

/** התיקייה שבה ממתין סרטון שעוד לא נאמר לאיזה נכס הוא שייך. */
export function pendingVideoFolder(agentId: string): string {
  return `${agentId}/whatsapp`;
}

/** איפה מעלים סרטון ב-CRM. נוסח אחד, כדי שגבריאלה לא תנחש (1.12.2026). */
export const VIDEO_CRM_WHERE =
  "בכרטיס הנכס לוחצים על עריכה, ובחלק \"תיאור ומדיה\", מתחת לתמונות, יש שדה \"סרטון הנכס\" " +
  "עם הכפתור \"+ העלאת סרטון מהמכשיר\" (או קישור ליוטיוב / וימאו). בסוף שומרים את הנכס.";

/** השורה שהתור רואה. נשמרת גם בהיסטוריה, ולכן התור הבא יודע שהגיע סרטון. */
export const VIDEO_RECEIVED_MARK = "[סרטון התקבל בוואטסאפ ונשמר";

export function videoReceivedLine(seconds: number | null): string {
  const len = seconds ? `, ${Math.round(seconds)} שניות` : "";
  return `${VIDEO_RECEIVED_MARK}${len}. הוא עדיין לא מצורף לשום נכס: ` +
    "attach_video עם הנכס שהסוכן/ת אמר/ה. אם לא נאמר לאיזה נכס - שואלים.]";
}

export type VideoCheck =
  | { ok: true; ext: string; mime: string; seconds: number | null }
  | { ok: false; code: "format" | "too_large" | "too_long"; reply: string };

/** מה מותר לשמור. כל דחייה אומרת למה, ומה כן אפשר לעשות. */
export function checkVideo(bytes: Uint8Array, mimeType: string): VideoCheck {
  const mime = String(mimeType || "").split(";")[0].trim().toLowerCase();
  const ext = VIDEO_EXT[mime];
  if (!ext) {
    return {
      ok: false,
      code: "format",
      reply: "את הסרטון הזה אני לא יכולה לצרף למודעה מכאן, כי הפורמט שלו לא מתנגן בדף הנכס. " +
        "אפשר להעלות אותו מה-CRM: " + VIDEO_CRM_WHERE,
    };
  }
  if (bytes.byteLength > VIDEO_INTAKE_MAX_BYTES) {
    return {
      ok: false,
      code: "too_large",
      reply: "הסרטון גדול מדי בשביל לצרף אותו מכאן. ב-CRM הוא נדחס אוטומטית לפני ההעלאה: " + VIDEO_CRM_WHERE,
    };
  }
  // ‏null כשאי אפשר לקרוא - ואז לא חוסמים: התקרה בבתים עדיין חלה.
  const seconds = mp4SecondsFromBytes(bytes);
  if (seconds !== null && seconds > VIDEO_INTAKE_MAX_SECONDS + LENGTH_SLACK_SECONDS) {
    return {
      ok: false,
      code: "too_long",
      reply: `הסרטון באורך ${Math.round(seconds)} שניות, ובדף הנכס אפשר סרטון של עד דקה וחצי. ` +
        "אפשר לקצר אותו ולשלוח לי שוב, ואצרף אותו למודעה.",
    };
  }
  return { ok: true, ext, mime, seconds };
}
