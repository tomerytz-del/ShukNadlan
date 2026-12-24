// בקשת שיוך שאיש אינו יכול לאשר: הכרטיס כבר מחובר לחשבון, והמנהל/ת היחיד/ה במשרד
// הוא/היא בעל/ת הכרטיס. קורה למי שנרשם/ה במחשב ונכנס/ה בטלפון עם Apple ו"הסתרת
// הדוא״ל": נוצר חשבון שני, והבקשה מחכה לאישור של החשבון שלא נכנסים אליו.
// docs/google-login.md, "Apple והסתרת הדוא״ל".
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { isInternalEmail } from "./phone-signin.ts";

export type LoginMethod = "whatsapp" | "google" | "apple" | "email";

/**
 * באילו דרכים נכנסים לחשבון. רק הדרך ולא הכתובת, גם לא חלק ממנה: מספר רישיון
 * הוא מידע ציבורי, וכל מי שמחובר/ת יכול/ה להקליד רישיון של אחר/ת.
 */
export function loginMethods(user: { email?: string; app_metadata?: { providers?: string[] } }): LoginMethod[] {
  if (isInternalEmail(user.email)) return ["whatsapp"];
  const has = user.app_metadata?.providers ?? [];
  return (["google", "apple", "email"] as const).filter((m) => has.includes(m));
}

/** ‏null = יש מי שיאשר, או שהבדיקה נכשלה: אז הבקשה נפתחת כרגיל. */
export async function soleManagerLogin(
  supabase: SupabaseClient,
  card: { id: string; agency_id: string; user_id: string | null; role: string; active: boolean },
): Promise<LoginMethod[] | null> {
  if (!card.user_id || !card.active || card.role !== "manager") return null;
  const { data, error } = await supabase
    .from("agency_members").select("id")
    .eq("agency_id", card.agency_id).eq("role", "manager").eq("active", true)
    .not("user_id", "is", null).neq("id", card.id).limit(1);
  if (error || data.length) return null;
  const { data: found } = await supabase.auth.admin.getUserById(card.user_id);
  return found?.user ? loginMethods(found.user) : null;
}
