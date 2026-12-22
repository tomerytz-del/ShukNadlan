// ============================================================================
// אסימון ההזמנה לצוות - יצירה, hash, ומה עושים עם קישור שנפתח.
//
// **במסד נשמר רק ה-hash** (‏`agency_invitations.token_hash`, sha256 hex).
// האסימון הגלוי קיים רק בקישור שנשלח במייל ובוואטסאפ. מי שקורא/ת את הטבלה -
// גיבוי, יומן, הרשאה שנפתחה בטעות - אינו/ה יכול/ה לבנות ממנה קישור שמשייך.
// השורות שנוצרו לפני 12.2026 קיבלו hash ב-backfill
// (‏`20280425090000_agency_invitations_token_hash.sql`), ולכן החיפוש לפי hash
// בלבד מוצא גם אותן.
//
// הקובץ בלי תלויות ב-Deno או ב-supabase, כדי ש-`scripts/invite_token_test.ts`
// יבדוק אותו ב-node כמו שהוא.
// ============================================================================

/** תוקף הזמנה חדשה. עד 12.2026 - 30 יום (ברירת המחדל של העמודה). */
export const INVITE_TTL_DAYS = 7;

export function inviteExpiresAt(now: Date = new Date()): string {
  return new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000).toISOString();
}

// ‏sha256Hex קיים גם ב-_shared/external-agreement-run.ts, אבל הייבוא משם מושך
// את לקוח המודל ושובר את הבדיקה ב-node. העותק כאן בכוונה.
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export async function hashInviteToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return hex(new Uint8Array(digest));
}

/** ‏24 בתים אקראיים, hex - אותו אורך כמו ברירת המחדל הישנה של העמודה. ‏`bytes` -
 *  לסוד אחר באותה תבנית (‏phone-signin: ‏32). */
export async function newInviteToken(bytes = 24): Promise<{ token: string; token_hash: string }> {
  const token = hex(crypto.getRandomValues(new Uint8Array(bytes)));
  return { token, token_hash: await hashInviteToken(token) };
}

export const normInviteEmail = (raw: unknown) => String(raw ?? "").trim().toLowerCase();

export interface InviteRow {
  id: string; agency_id: string; member_id: string | null;
  contact: string | null; status: string; expires_at: string | null;
}
export interface InviteMember {
  id: string; agency_id: string; user_id: string | null; released_at: string | null;
}

export type InviteVerdict =
  | { kind: "bind"; member_id: string; invite_id: string }
  | { kind: "mismatch"; member_id: string; agency_id: string }
  | { kind: "invalid"; reason: "not_found" | "used" | "revoked" | "expired"; card_waiting: boolean };

/**
 * מה עושים עם קישור שנפתח, בלי לגעת במסד - כל ההחלטות כאן כדי שייבדקו.
 *
 *   bind     - הזמנה בתוקף, הכרטיס ממתין, והכתובת שאיתה נכנסו היא הכתובת
 *              שאליה ההזמנה נשלחה. משייכים (אחרי שער הרישיון).
 *   mismatch - הכול תקין חוץ מהכתובת. **לא משייכים**: הקישור עובר גם
 *              בוואטסאפ ובהעברה, ומי שמחזיק/ה בו אינו/ה בהכרח מי שהוזמן/ה.
 *              נפתחת בקשת שיוך למנהל/ת המשרד, כמו `claim`.
 *   invalid  - לא נמצא / נוצל / בוטל / פג. ‏`card_waiting` אומר שהכרטיס עוד
 *              ממתין במשרד (קישור שפג, או ישן אחרי שליחה חוזרת).
 *
 * הזמנה שה-`agency_id` שלה אינו של הכרטיס היא `not_found`: כך נכתבה הזמנה
 * מהדפדפן דרך ה-policy הישנה, שהוסרה ב-PR 2, ואסור שתשייך לכרטיס במשרד אחר.
 *
 * ‏`phoneMemberId` - הכרטיס שהחשבון הזה **הוכיח בנייד** (כניסה עם וואטסאפ,
 * ‏`phone_signin_join_target`): הנייד שהמנהל/ת הזין/ה שלח הודעה ולחץ "זה אני".
 * זו הוכחת זהות חזקה לפחות כמו המייל שאליו נשלח הקישור, ולכן היא מחליפה את
 * השוואת הכתובת - **ורק אותה**: כל שאר הבדיקות (נוצל, בוטל, פג, משרד אחר) חלות.
 */
// ‏עותק ב-SQL: ‏`agency_invite_preview` (‏20280515090000) - מסך המוזמן/ת לפני הכניסה,
// בלי `phoneMemberId` (לפני הכניסה אין חשבון שהוכיח משהו),
// באותו סדר בדיקות. שינוי כאן נכנס גם לשם.
export function classifyInvite(
  invite: InviteRow | null,
  member: InviteMember | null,
  userEmail: string,
  now: Date = new Date(),
  phoneMemberId: string | null = null,
): InviteVerdict {
  const sameAgency = !!member && !!invite && member.agency_id === invite.agency_id;
  const card_waiting = sameAgency && !member!.user_id && !member!.released_at;
  const invalid = (reason: "not_found" | "used" | "revoked" | "expired") =>
    ({ kind: "invalid" as const, reason, card_waiting });

  if (!invite) return invalid("not_found");
  if (invite.status === "accepted") return invalid("used");
  if (invite.status !== "pending") return invalid("revoked");
  if (invite.expires_at && new Date(invite.expires_at) <= now) return invalid("expired");
  if (!member || !sameAgency) return invalid("not_found");
  if (member.user_id) return invalid("used");
  if (member.released_at) return invalid("revoked");

  if (phoneMemberId && phoneMemberId === member.id) {
    return { kind: "bind", member_id: member.id, invite_id: invite.id };
  }
  const invited = normInviteEmail(invite.contact);
  if (!invited || invited !== normInviteEmail(userEmail)) {
    return { kind: "mismatch", member_id: member.id, agency_id: member.agency_id };
  }
  return { kind: "bind", member_id: member.id, invite_id: invite.id };
}
