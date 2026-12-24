import { isInternalEmail } from "./phone-signin.ts";

// ============================================================================
// המייל שאליו כותבים לבעל/ת החשבון: חשבוניות, חידוש מנוי, רמז ל-Google.
//
// ‏`user.email` הוא **מזהה כניסה**. בחשבון שנפתח עם וואטסאפ זו כתובת פנימית בלי
// תיבת דואר, ולכן שם לוקחים את המייל שבכרטיס הסוכן/ת - אותו מייל שאליו יוצאות
// התזכורות. בלעדיו חשבונית לא הייתה נשלחת, וחידוש מנוי לא היה מוצא את הכרטיס
// השמור (‏billing-renew מחפש אותו לפי המייל). ‏scripts/check_contact_email.py.
//
// ‏db הוא לקוח service_role. שאילתה נוספת רק לחשבון כזה.
// ============================================================================

export async function contactEmail(
  // deno-lint-ignore no-explicit-any
  db: any,
  user: { id: string; email?: string | null },
): Promise<string | null> {
  if (!isInternalEmail(user.email)) return user.email || null;
  const { data, error } = await db.from("agency_members")
    .select("email").eq("user_id", user.id).maybeSingle();
  if (error) console.error("contactEmail: card lookup failed", user.id, error.message);
  const card = String(data?.email ?? "").trim();
  return card && !isInternalEmail(card) ? card : null;
}
