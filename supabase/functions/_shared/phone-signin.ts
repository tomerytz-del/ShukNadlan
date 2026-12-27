// ============================================================================
// כניסה עם הנייד ("כניסה ל-CRM 482193") - מה שמשותף ל-phone-signin, ל-webhook,
// ל-join-agency ול-platform-mail.
//
// הזרימה (‏docs/phone-login-proposal.md, אפשרות ב'):
//   1. הדפדפן: phone-signin {start} -> קוד בן 6 ספרות + סוד שנשאר בדפדפן.
//   2. הנייד שולח לגבריאלה "כניסה ל-CRM 482193" (קישור wa.me מוכן).
//   3. ה-webhook: phone_signin_verify, ושאלה עם "✅ זה אני" / "❌ לא אני".
//   4. הדפדפן: phone-signin {poll} -> אחרי "זה אני", token_hash של magiclink.
//   5. ‏verifyOtp בדפדפן -> session. מוזמן/ת משויך/ת ב-join-agency.
//
// הקובץ בלי תלויות ב-Deno או ב-supabase, כדי ש-`scripts/phone_signin_test.ts`
// יבדוק אותו ב-node כמו שהוא.
// ============================================================================

/**
 * **החשבון של מי שנכנס/ה בנייד בלי חשבון: כתובת פנימית, לא מייל אמיתי.**
 * החלטת תומר (22.12.2026): `m-<member_id>@users.shuknadlan.co.il`. אין תיבת דואר
 * ואין DNS, ולכן **כל שליחת מייל מדלגת עליה** (`isInternalEmail`).
 *
 * למה לא המייל שהמנהל/ת הקליד/ה: אם הוא שגוי ונסמן אותו כמאומת, מי שמחזיק/ה את
 * הכתובת השגויה יכול/ה לבקש "שכחתי סיסמה" ולהיכנס לחשבון.
 */
export const INTERNAL_EMAIL_DOMAIN = "users.shuknadlan.co.il";

export function phoneSigninEmail(memberId: string): string {
  return `m-${String(memberId).toLowerCase()}@${INTERNAL_EMAIL_DOMAIN}`;
}

export function isInternalEmail(email: unknown): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  return e.endsWith("@" + INTERNAL_EMAIL_DOMAIN);
}

/**
 * ‏"Chrome במחשב" - מה שגבריאלה מציגה בשאלה "זה את/ה?". נגזר **בשרת** מה-User-Agent,
 * ומרשימה סגורה שזהה ל-regex שב-`phone_signin_start`: טקסט חופשי מהדפדפן היה נותן
 * לתוקף לכתוב שם "אישור עדכון חשבון" (‏/code-review של PR 1).
 */
export function deviceLabel(ua: string | null | undefined): string {
  const s = String(ua || "");
  // הסדר חשוב: Edge ו-Samsung מכריזים גם על Chrome, ו-Chrome מכריז גם על Safari.
  const browser = /SamsungBrowser/i.test(s) ? "Samsung Internet"
    : /Edg(e|A|iOS)?\//.test(s) ? "Edge"
    : /Firefox|FxiOS/.test(s) ? "Firefox"
    : /Chrome|CriOS|Chromium/.test(s) ? "Chrome"
    : /Safari/.test(s) ? "Safari"
    : "דפדפן";
  const form = /iPad|Tablet/i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s)) ? "בטאבלט"
    : /Mobi|iPhone|Android/i.test(s) ? "בטלפון"
    : "במחשב";
  return `${browser} ${form}`;
}

// ‏"כניסה ל-CRM" ולא "אימות כניסה": זה ה-regex של ה-MFA, ושם הקוד הוא של session
// קיים. רווחים, מקף, נקודתיים ותווי כיוון - כמו שוואטסאפ מעביר.
// מעוגן לתחילת ההודעה וגבול אחרי 6 הספרות: "יש לי בעיה בכניסה ל-CRM 0501234567"
// היא שאלה לגבריאלה, לא קוד (וגם לא ניסיון שנספר במגבלת הקצב).
const SIGNIN_RE = /^[\s‎‏]*כניסה\s*ל[\s‎‏-]*CRM[\s‎‏:#-]*(\d{6})(?!\d)/i;
const SIGNIN_BUTTON_RE = /^psi:([yn]):(\d{6})$/;

export function phoneSigninCode(text: string): string | null {
  return SIGNIN_RE.exec(text || "")?.[1] ?? null;
}

export function parsePhoneSigninButton(id: string | null | undefined): { yes: boolean; code: string } | null {
  const m = SIGNIN_BUTTON_RE.exec(String(id || ""));
  return m ? { yes: m[1] === "y", code: m[2] } : null;
}

/** הטקסט שהדפדפן שם בקישור ה-wa.me. ה-regex למעלה חייב לתפוס אותו. */
export function phoneSigninMessage(code: string): string {
  return `כניסה ל-CRM ${code}`;
}

export interface SigninReply {
  text: string;
  buttons?: { id: string; title: string }[];
}

const FAIL = "לא הצלחנו לבדוק כרגע. נסו לשלוח שוב בעוד דקה.";
// אחד לכל כשל: "אין קוד", "נייד לא רשום" ו"מנהל/ת" נראים זהים (המסד מחזיר ok:false
// אחד בכוונה), אחרת ההודעה הייתה בודקת אילו ניידים רשומים.
// לכן הנוסח אומר לכולם למי הכניסה פתוחה: "הקוד לא נמצא" שלח מנהלים לבקש עוד קודים.
const NOT_FOUND = "לא הצלחנו לאשר את הכניסה. היא פתוחה רק למי שהוזמן/ה לצוות של משרד, מהנייד שבהזמנה, " +
  "למי שכבר הצטרף/ה כך, ולמי שהפעיל/ה אותה ב-CRM (\"אימות כניסה\"). מנהלי משרדים וכל השאר נכנסים עם Google או עם אימייל וסיסמה. " +
  "אם הוזמנת, כדאי לבקש קוד חדש בדף הכניסה. שליחה חוזרת של אותו קוד לא תעזור.\n\n" +
  "לא זוכרים את הסיסמה? במסך הכניסה לוחצים \"שכחתי סיסמה\". אין גישה למייל? מי שרשום/ה כיועץ/ת נדל״ן וכותב/ת מהנייד שבכרטיס יכול/ה לבקש כאן להחליף את מייל הכניסה. אחרת - פנו לתמיכה דרך האתר.";
const RATE = "היו כאן הרבה ניסיונות כניסה בשעה האחרונה. נסו שוב מאוחר יותר, או היכנסו עם Google או עם מייל וסיסמה.";

function ago(minutes: number): string {
  if (!minutes || minutes < 1) return "עכשיו";
  if (minutes === 1) return "לפני דקה";
  return `לפני ${minutes} דקות`;
}

/** ההודעה עם הקוד הגיעה, ו-`phone_signin_verify` ענתה: שאלה עם כפתורים, או הסבר. */
export function phoneSigninVerifyReply(
  data: Record<string, any> | null,
  code: string,
): SigninReply {
  if (!data) return { text: FAIL };
  if (!data.ok) return { text: data.reason === "rate_limited" ? RATE : NOT_FOUND };
  const hi = data.first_name ? `היי ${data.first_name}, ` : "";
  const where = data.agency_name ? ` של ${data.agency_name}` : "";
  const device = data.device ? ` מ-${data.device}` : "";
  return {
    text: `${hi}מישהו מבקש להיכנס ל-CRM${where}${device}, ${ago(Number(data.minutes_ago))}. זה את/ה?\n\n` +
      "אם מישהו ביקש ממך לשלוח את ההודעה הזו - לוחצים \"לא אני\". " +
      "אף אחד מצוות שוק נדל״ן לא יבקש ממך לשלוח אותה.",
    // ‏20 תווים לכותרת כפתור (‏whatsapp-bots).
    buttons: [
      { id: `psi:y:${code}`, title: "✅ זה אני" },
      { id: `psi:n:${code}`, title: "❌ לא אני" },
    ],
  };
}

/** לחיצה על אחד הכפתורים, ו-`phone_signin_answer` ענתה. */
export function phoneSigninAnswerReply(data: Record<string, any> | null): string {
  if (!data) return FAIL;
  if (!data.ok) return NOT_FOUND;
  return data.answer === "yes"
    ? "מאושר 👍 אפשר לחזור לדף. הכניסה תושלם שם בעוד כמה שניות."
    : "בוטל. אף אחד לא נכנס לחשבון שלך, ושלחנו התראה לצוות שוק נדל״ן.";
}

// ---------------------------------------------------------------------------
// הפעלה בידי בעל/ת החשבון ("הפעלת כניסה בוואטסאפ 482193"): ‏phone_signin_enable_verify.
// הנימוק: docs/phone-login-proposal.md. לא "כניסה ל-CRM" ולא "אימות כניסה":
// אלה ה-regex-ים של הכניסה ושל ה-MFA, ו-phone_signin_test.ts בודק שאינם חופפים.
// ---------------------------------------------------------------------------
const ENABLE_RE = /^[\s\u200e\u200f]*הפעלת\s*כניסה\s*ב?וואטסאפ[\s\u200e\u200f:#-]*(\d{6})(?!\d)/;

export function phoneSigninEnableCode(text: string): string | null {
  return ENABLE_RE.exec(text || "")?.[1] ?? null;
}

/** הטקסט שה-CRM שם בקישור ה-wa.me. ה-regex למעלה חייב לתפוס אותו. */
export function phoneSigninEnableMessage(code: string): string {
  return `הפעלת כניסה בוואטסאפ ${code}`;
}

/** ‏`phone_signin_enable_verify` ענתה. */
export function phoneSigninEnableReply(data: Record<string, any> | null): string {
  if (!data) return FAIL;
  if (!data.ok) {
    return data.reason === "rate_limited" ? RATE
      : "לא הצלחנו להפעיל. הקוד בתוקף 10 דקות, ורק מהנייד שרשום בכרטיס שלך. " +
        "אפשר ליצור קוד חדש ב-CRM, ב\"אימות כניסה\".";
  }
  const hi = data.first_name ? `${data.first_name}, ` : "";
  return `✅ ${hi}כניסה עם וואטסאפ הופעלה. מעכשיו אפשר להיכנס ל-CRM בלי סיסמה: ` +
    "במסך הכניסה לוחצים \"כניסה עם וואטסאפ\" ושולחים לי את ההודעה. " +
    "אם לא את/ה הפעלת את זה, כדאי לכבות ב-CRM ולכתוב לנו.";
}
