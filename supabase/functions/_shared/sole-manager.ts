// בקשת שיוך שאיש אינו יכול לאשר: הכרטיס כבר מחובר לחשבון, והמנהל/ת היחיד/ה במשרד
// הוא/היא בעל/ת הכרטיס. קורה למי שנרשם/ה במחשב ונכנס/ה בטלפון עם Apple ו"הסתרת
// הדוא״ל": נוצר חשבון שני, והבקשה מחכה לאישור של החשבון שלא נכנסים אליו.
// docs/google-login.md, "Apple והסתרת הדוא״ל".
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { isInternalEmail } from "./phone-signin.ts";

/** ‏pi•••@gmail.com - מספיק כדי לזהות את הכתובת שלך, ולא כדי ללמוד אותה. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "";
  return `${email.slice(0, at > 3 ? 2 : 1)}•••${email.slice(at)}`;
}

export type SoleManagerLogin = { login: "email" | "apple" | "phone"; email_hint: string };

/** איך נכנסים לחשבון הקיים, לפי כתובת הכניסה שלו. */
export function loginOf(email: string): SoleManagerLogin {
  if (isInternalEmail(email)) return { login: "phone", email_hint: "" };
  if (/@privaterelay\.appleid\.com$/i.test(email)) return { login: "apple", email_hint: "" };
  return { login: "email", email_hint: maskEmail(email) };
}

/** ‏null = יש מי שיאשר, או שהבדיקה נכשלה: אז הבקשה נפתחת כרגיל. */
export async function soleManagerLogin(
  supabase: SupabaseClient,
  card: { id: string; agency_id: string; user_id: string | null },
): Promise<SoleManagerLogin | null> {
  if (!card.user_id) return null;
  const { data, error } = await supabase
    .from("agency_members").select("id")
    .eq("agency_id", card.agency_id).eq("role", "manager").eq("active", true)
    .not("user_id", "is", null).neq("id", card.id).limit(1);
  if (error || data.length) return null;
  const { data: found } = await supabase.auth.admin.getUserById(card.user_id);
  return found?.user ? loginOf(found.user.email ?? "") : null;
}
