// ============================================================================
// "כבר מחכה לך כרטיס במשרד" - השער שלפני פתיחת משרד חדש
//
// הבעיה (12.2026): סוכן/ת שמנהל/ת המשרד כבר הזמין/ה יכול/ה היה/הייתה לפתוח
// משרד משלו/ה - דרך `/agency-signup` (שפתוח לכל אחד/ת, גם בלי קישור) או דרך
// "אני פותח/ת משרד חדש" במסך "מי את/ה?" אחרי שקישור ההזמנה פג. התוצאה: משרד
// ריק עם מנהל/ת אחד/ת, וכרטיס במשרד האמיתי שאיש לא ייכנס אליו.
//
// הבדיקה יושבת **בשרת**, בשתי הפונקציות שפותחות משרד (`agency-signup`,
// `create-own-agency`), ולא רק בהסתרת כפתור: כל דרך לטופס - קישור ישן, דף
// במטמון, הקלדה ידנית של הכתובת - נעצרת באותה נקודה.
//
// מה נחשב "ממתין": כרטיס ב-`agency_members` בלי `user_id` ובלי `released_at`,
// שהאימייל או הנייד שלו זהים למה שמגיע מהפונה. **תוקף ההזמנה אינו משנה**:
// הכרטיס נשאר במשרד גם אחרי שהקישור פג, והדרך קדימה היא שליחה חוזרת ולא משרד
// חדש. כרטיס שבוטל נמחק (`add-team-member` `revoke`), ולכן אינו נמצא כאן.
// ============================================================================

import { agencyName } from "./agency-lookup.ts";
import { clientPhoneE164 } from "./phone-il.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

export interface PendingInvite {
  member_id: string;
  agency_id: string;
  /** במה נמצאה ההתאמה. אימייל מאומת בלבד מקבל את שם המשרד (ראו pendingInviteBody). */
  matched_by: "email" | "phone";
}

/**
 * ‏`ilike` הוא תבנית: `_` ו-`%` בכתובת (‏`a_b@gmail.com`) תופסים כתובות אחרות,
 * ו-PostgREST הופך גם `*` ל-`%`. לכן הסינון במסד הוא רק צמצום (התווים האלה
 * מוחלפים בתו-כלשהו), וההשוואה עצמה נעשית כאן, מדויקת ובלי תלות ברישיות.
 */
export function ilikeNarrow(s: string): string {
  return s.replace(/[\\%_*]/g, "_");
}

/** ההשוואה המדויקת שאחרי `ilikeNarrow`: רק שורות שהאימייל שלהן זהה בדיוק. */
// deno-lint-ignore no-explicit-any
export function sameEmailRows(rows: any[] | null | undefined, email: string): any[] {
  const want = email.trim().toLowerCase();
  return (rows || []).filter((r) => String(r?.email ?? "").trim().toLowerCase() === want);
}

/**
 * הכרטיס הממתין לפונה, או null. אימייל קודם לנייד: הוא מה שההזמנה נשלחה אליו.
 * שגיאת שאילתה מחזירה null ולא זורקת - השער הזה מגן מטעות, והוא לא אמור להפיל
 * פתיחת משרד בגלל תקלה רגעית במסד.
 */
export async function findPendingInvite(
  supabase: Sb,
  who: { email?: string | null; localMobile?: string | null },
): Promise<PendingInvite | null> {
  const email = String(who.email ?? "").trim().toLowerCase();
  // נייד בצורה המקומית → ‏phone_e164 כפי שהמסד גוזר (‏972521112222)
  const e164 = clientPhoneE164(who.localMobile ?? null);

  const base = (limit: number) =>
    supabase.from("agency_members")
      .select("id, agency_id, email")
      .is("user_id", null)
      .is("released_at", null)
      .limit(limit);

  // שתי השאילתות במקביל: במקרה הרגיל (אין התאמה) שתיהן רצות ממילא.
  const none = Promise.resolve({ data: null, error: null });
  const [byEmail, byPhone] = await Promise.all([
    email ? base(20).ilike("email", ilikeNarrow(email)) : none,
    e164 ? base(1).eq("phone_e164", e164) : none,
  ]);

  const row = !byEmail.error && email && sameEmailRows(byEmail.data, email)[0];
  if (row) return { member_id: row.id, agency_id: row.agency_id, matched_by: "email" };
  if (!byPhone.error && byPhone.data?.length) {
    return { member_id: byPhone.data[0].id, agency_id: byPhone.data[0].agency_id, matched_by: "phone" };
  }
  return null;
}

/**
 * גוף התשובה (409). **שם המשרד רק כשמותר לחשוף אותו:** כשההתאמה היא לפי
 * אימייל שהשרת אימת (חשבון מחובר ב-`create-own-agency`). בכל מקרה אחר - נייד
 * שהוקלד, או אימייל שהוקלד בטופס הציבורי `agency-signup` - השם היה עונה לכל
 * אחד/ת על השאלה "האם X הוזמן/ה למשרד Y".
 */
export async function pendingInviteBody(
  supabase: Sb,
  hit: PendingInvite,
  opts: { emailVerified: boolean },
): Promise<Record<string, unknown>> {
  // בלי matched_by בתשובה: אף צד לקוח אינו קורא אותו, ובטופס הציבורי הוא היה
  // אומר למי שמנחש אם האימייל או הנייד הוא שנמצא.
  const body: Record<string, unknown> = { error: "pending_invite" };
  if (opts.emailVerified && hit.matched_by === "email") {
    const name = await agencyName(supabase, hit.agency_id);
    if (name) body.agency_name = name;
  }
  return body;
}
