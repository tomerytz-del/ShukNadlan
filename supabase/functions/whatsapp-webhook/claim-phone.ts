// ============================================================================
// אישור בקשת שיוך מהנייד שבכרטיס ("אישור הצטרפות 482193")
//
// מוזמן/ת שנכנס/ה עם מייל אחר מזה שאליו נשלחה ההזמנה מאשר/ת את ההצטרפות
// בעצמו/ה, מהנייד שהמנהל/ת הזין/ה. שני שלבים, שניהם לפני זיהוי הסוכן/ת:
//
//   1. ההודעה עם הקוד -> ‏claim_phone_verify בודקת קוד, תוקף, ו-from מול הנייד
//      שבכרטיס הממתין. התשובה: שני כפתורים שמראים **לאיזה חשבון** החיבור.
//   2. הכפתור -> ‏claim_phone_answer. ‏"כן" מסמן אישור, והדפדפן משייך
//      (‏join-agency ‏claim_phone_status). ‏"לא" דוחה את הבקשה ומתריע למנהלים.
//
// הכפתור הוא ההגנה מפני מי שקיבל/ה את קישור ההזמנה ומבקש/ת מהמוזמן/ת "לשלוח
// את ההודעה הזו". המיגרציה 20280516090000_claim_phone_verify.sql,
// ‏docs/agent-invitations.md.
// ============================================================================

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { SigninReply } from "../_shared/phone-signin.ts";

// ‏"אישור" ולא "אימות": "אימות כניסה" הוא אימות ה-MFA, וה-regex שלו לא יתפוס את זה.
const CLAIM_PHONE_RE = /אישור\s*הצטרפות[\s‎‏:#-]*(\d{6})/;
const CLAIM_BUTTON_RE = /^cpv:([yn]):(\d{6})$/;

const FAIL = "לא הצלחנו לאמת כרגע. נסו לשלוח שוב בעוד דקה.";
const NOT_FOUND = "הקוד לא נמצא או שפג תוקפו. כדאי לחזור לדף ולבקש קוד חדש. " +
  "ההודעה צריכה להישלח מהנייד שמנהל/ת המשרד הזין/ה בהזמנה.";

/** אותה צורה כמו תשובת הכניסה בנייד - מה ש-replyButtons מקבלת. */
export type ClaimPhoneReply = SigninReply;

export function claimPhoneNonce(text: string): string | null {
  return CLAIM_PHONE_RE.exec(text || "")?.[1] ?? null;
}

export function parseClaimButton(id: string | null | undefined): { yes: boolean; nonce: string } | null {
  const m = CLAIM_BUTTON_RE.exec(String(id || ""));
  return m ? { yes: m[1] === "y", nonce: m[2] } : null;
}

/** ההודעה עם הקוד הגיעה: שאלה עם כפתורים, או הסבר למה לא. */
export async function claimPhoneMessage(
  db: SupabaseClient,
  nonce: string,
  from: string,
): Promise<ClaimPhoneReply> {
  const { data, error } = await db.rpc("claim_phone_verify", { p_nonce: nonce, p_from: from });
  if (error) {
    console.error("claim phone verify failed", error.message);
    return { text: FAIL };
  }
  if (!data?.ok) return { text: NOT_FOUND };
  const hi = data.first_name ? `היי ${data.first_name}, ` : "";
  const where = data.agency_name ? ` ב${data.agency_name}` : "";
  const account = data.account ? `החשבון ${data.account}` : "החשבון שממנו ביקשת";
  return {
    text: `${hi}לחבר את ${account} לכרטיס שלך${where}?\n\n` +
      "אם מישהו ביקש ממך לשלוח את ההודעה הזו ואת/ה לא מכיר/ה את החשבון - לוחצים \"לא אני\".",
    buttons: [
      { id: `cpv:y:${nonce}`, title: "✅ כן, זה אני" },
      { id: `cpv:n:${nonce}`, title: "❌ לא אני" },
    ],
  };
}

/** לחיצה על אחד הכפתורים. */
export async function claimPhoneAnswer(
  db: SupabaseClient,
  tap: { yes: boolean; nonce: string },
  from: string,
): Promise<string> {
  const { data, error } = await db.rpc("claim_phone_answer", {
    p_nonce: tap.nonce, p_from: from, p_yes: tap.yes,
  });
  if (error) {
    console.error("claim phone answer failed", error.message);
    return FAIL;
  }
  if (!data?.ok) return NOT_FOUND;
  return data.answer === "yes"
    ? "אושר 👍 אפשר לחזור לדף. ההצטרפות תושלם שם בעוד כמה שניות."
    : "בוטל. החשבון לא חובר לכרטיס שלך, ומנהל/ת המשרד קיבל/ה התראה.";
}
