import { isInternalEmail } from "./phone-signin.ts";

// ============================================================================
// ‏`user.email` הוא **מזהה כניסה**. בחשבון שנפתח עם וואטסאפ זו כתובת פנימית בלי
// תיבת דואר, ולכן לא קוראים אותו ישירות (‏scripts/check_contact_email.py):
//
//   loginEmail   - המייל של בעל/ת החשבון, או null. לכל דבר שנשמר, מוצג או מזהה.
//   formEmail    - המייל שהוקלד בעמוד התשלום. גובר על כל השאר, ורק כיעד לחשבונית.
//   invoiceEmailFor - לאן לשלוח חשבונית. לחשבון כזה: המייל שבכרטיס הסוכן/ת.
//
// **המייל שבכרטיס אינו מאומת** (המנהל/ת הקליד/ה אותו, והסוכן/ת יכול/ה לערוך), ולכן
// הוא **רק** יעד לחשבונית. ‏billing-renew מחפש לפי contact_email כרטיס אשראי שמור:
// כתובת של אדם אחר שם הייתה מחייבת את הכרטיס שלו/ה (‏/code-review, 24.12.2026).
// ============================================================================

type LoginUser = { id: string; email?: string | null };

export function loginEmail(user: Pick<LoginUser, "email">): string | null {
  return user.email && !isInternalEmail(user.email) ? user.email : null;
}

/** המייל שהוקלד ב-checkout.html: יעד החשבונית בלבד, אף פעם לא contact_email של מנוי. */
export function formEmail(body: unknown): string | null {
  const v = (body as { client_email?: unknown } | null)?.client_email;
  // סימני כיוון ורוחב אפס מגיעים בהדבקה מטקסט עברי, ו-trim אינו מסיר אותם
  const email = typeof v === "string"
    ? v.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").trim().toLowerCase() : "";
  return email.length <= 254 && /^[\w%+'-]+(\.[\w%+'-]+)*@([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(email)
    ? loginEmail({ email }) : null;
}

export async function invoiceEmailFor(
  // לקוח service_role. שאילתה נוספת רק לחשבון שנפתח עם וואטסאפ.
  // deno-lint-ignore no-explicit-any
  db: any,
  user: LoginUser,
): Promise<string | null> {
  const login = loginEmail(user);
  if (login) return login;
  const { data, error } = await db.from("agency_members")
    .select("email").eq("user_id", user.id).maybeSingle();
  // בלי כתובת התשלום ממשיך והחשבונית נשמרת במורנינג, רק לא נשלחת במייל
  if (error) console.error("invoiceEmailFor: card lookup failed", user.id, error.message);
  return loginEmail({ email: String(data?.email ?? "").trim() });
}
