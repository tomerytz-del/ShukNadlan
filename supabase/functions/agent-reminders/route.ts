// באיזו צורה יוצאת תזכורת בוואטסאפ. ‏Meta מקבלת טקסט חופשי גם מחוץ לחלון 24 השעות
// ודוחה אותו אחר כך (131047), ולכן "sent" ביומן לא אומר שהגיע: ב-24.12.2026 נמצא
// שרוב התזכורות של 30 יום יצאו כך. docs/agent-reminders.md, "וואטסאפ דורש מספר ותבנית".

/**
 * כמה אחורה כישלון עוד מעביר למייל. ארוך מהקצב השבועי (6 ימים): חסימה מגיעה אחרי
 * שהתזכורת נרשמה sent, ובחלון קצר יותר גם התזכורת הבאה הייתה נחסמת, וכך כל שבוע.
 */
export const BLOCK_LOOKBACK_MS = 8 * 24 * 3600_000;

export type Template = { name: string; lang: string };
export type Block = "cap" | "opt_out";
export type Route =
  | { mode: "free" }
  | { mode: "template"; template: Template }
  | { mode: "email"; reason: string };
export type Failure = { last_error: string | null; delivery_detail: string | null };

/** ‏131050: הנמען/ת ביקש/ה להפסיק. 131049: ‏Meta מגבילה אליו/ה הודעות שיווק. */
export function metaBlock(failures: Failure[]): Block | null {
  const text = failures.map((f) => `${f.last_error ?? ""} ${f.delivery_detail ?? ""}`).join(" ");
  return text.includes("131050") ? "opt_out" : text.includes("131049") ? "cap" : null;
}

/** ‏templates לפי סדר העדיפות; הראשונה שהוגדרה נשלחת. */
export function pickRoute(o: { inWindow: boolean; block: Block | null; templates: Template[] }): Route {
  // בלי קוד השגיאה בנוסח: metaBlock קוראת את last_error, והחסימה הייתה מאריכה את עצמה
  if (o.block === "opt_out") return { mode: "email", reason: "agent opted out at Meta" };
  if (o.inWindow) return { mode: "free" };
  const template = o.templates.find((t) => t.name);
  // שם הסוד בשגיאה הוא מה שהבדיקה היומית סופרת (wa_template_check_apply)
  if (!template) return { mode: "email", reason: "WHATSAPP_NOTIFY_TEMPLATE is not configured" };
  if (o.block === "cap") return { mode: "email", reason: "Meta is limiting templates to this agent" };
  return { mode: "template", template };
}
