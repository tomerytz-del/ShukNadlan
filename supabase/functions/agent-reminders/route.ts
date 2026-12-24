// באיזו צורה יוצאת תזכורת בוואטסאפ. ‏Meta מקבלת טקסט חופשי גם מחוץ לחלון 24 השעות
// ודוחה אותו אחר כך (131047), ולכן "sent" ביומן לא אומר שהגיע: ב-24.12.2026 נמצא
// שרוב התזכורות של 30 יום יצאו כך. docs/agent-reminders.md, "וואטסאפ דורש מספר ותבנית".

const HOUR = 3600_000;
/** ‏23 ולא 24, כמו notification_push_due_agents: שוליים לזמן שלוקח לסבב לצאת. */
const WINDOW_MS = 23 * HOUR;
/** ‏131049: ‏Meta מגבילה הודעות שיווק לנמען/ת. אותו פרק זמן כמו notif_131049_hold_hours. */
const CAP_HOLD_MS = 72 * HOUR;
/** ‏131050: הנמען/ת ביקש/ה להפסיק. מגיע בדיווח המסירה, אחרי שהשליחה "הצליחה". */
const OPT_OUT_HOLD_MS = 30 * 24 * HOUR;
/** כמה אחורה לקרוא את היומנים. */
export const HOLD_LOOKBACK_MS = OPT_OUT_HOLD_MS;

export type Template = { name: string; lang: string };
export type Route =
  | { mode: "free" }
  | { mode: "template"; template: Template }
  | { mode: "email"; reason: string };
export type Failure = { created_at: string; last_error: string | null; delivery_detail: string | null };

export function inServiceWindow(lastMessageAt: string | null | undefined, now: number): boolean {
  return !!lastMessageAt && now - Date.parse(lastMessageAt) < WINDOW_MS;
}

/** האם Meta חוסמת עכשיו תבניות לסוכן/ת הזה/ו, לפי הכישלונות ביומנים. */
export function templatesHeld(failures: Failure[], now: number): boolean {
  return failures.some((f) => {
    const text = `${f.last_error ?? ""} ${f.delivery_detail ?? ""}`;
    const age = now - Date.parse(f.created_at);
    return (text.includes("131049") && age < CAP_HOLD_MS)
      || (text.includes("131050") && age < OPT_OUT_HOLD_MS);
  });
}

/** ‏templates לפי סדר העדיפות; הראשונה שהוגדרה נשלחת. */
export function pickRoute(o: { inWindow: boolean; held: boolean; templates: Template[] }): Route {
  if (o.inWindow) return { mode: "free" };
  const template = o.templates.find((t) => t.name);
  // שם הסוד בשגיאה הוא מה שהבדיקה היומית סופרת (wa_template_check_apply)
  if (!template) return { mode: "email", reason: "WHATSAPP_NOTIFY_TEMPLATE is not configured" };
  // בלי קוד השגיאה: templatesHeld קוראת את השדה הזה, והחסימה הייתה מאריכה את עצמה
  if (o.held) return { mode: "email", reason: "Meta is holding templates for this agent" };
  return { mode: "template", template };
}
