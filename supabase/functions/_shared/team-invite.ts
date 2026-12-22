import { sendPlatformEmail } from "./platform-mail-client.ts";
import { sendWhatsappInvite, toWhatsappMsisdn, type WhatsappSendResult } from "./whatsapp-invite.ts";
import { freeAgentSlug } from "./agent-slug.ts";
import { promoMonthsText } from "./launch-promo.ts";
import { INVITE_TTL_DAYS, inviteExpiresAt, newInviteToken } from "./invite-token.ts";

// ============================================================================
// ליבת ההזמנה לצוות המשרד (invite / resend), משותפת ל-add-team-member
// (ה-CRM, אחרי JWT ו-mfaGate) ולגבריאלה (invite_team_member, אחרי זיהוי
// השולח לפי הנייד שבכרטיס). **הקורא מוכיח שהמזמין/ה מנהל/ת פעיל/ה של
// caller.agency_id** - כאן אין בדיקת הרשאה. הכתיבה ב-service role.
// ביטול הזמנה ותיקון נייד נשארים ב-CRM בלבד (add-team-member).
// ============================================================================

const SITE_BASE_URL = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/+$/, "");

export interface InviteCaller { id: string; agency_id: string }
export interface InviteResult { status: number; body: Record<string, unknown> }

function json(obj: Record<string, unknown>, status = 200): InviteResult {
  return { status, body: obj };
}

const esc = (s: string) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** ‏gmail.con, שתי נקודות, רווח בסוף — התקלות שבאמת קורות בהקלדה ידנית. */
export function normalizeEmail(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/**
 * הטלפון הנייד של הסוכן/ת המוזמן/ת — **שדה חובה בהזמנה**, כי ההזמנה יוצאת
 * אליו בוואטסאפ. שלושה דברים נוספים תלויים בו: זה המספר שדף הסוכן/ת מחייג
 * אליו, זה מה שכפתור הוואטסאפ הידני פותח, וזה גם המספר שהעוזר בוואטסאפ מזהה
 * לפיו (‏whatsapp-webhook מחפש את הכרטיס לפי phone_e164). בלעדיו הסוכן/ת
 * נוחת/ת במערכת עם דף בלי כפתור חיוג ועם בוט שעונה "איני מזהה את מספר
 * הטלפון שלך".
 *
 * המספר מוחזר כספרות בלבד בצורה המקומית (‏0521112222) — אותה צורה בדיוק
 * ש-‏localPhone ב-CRM מייצרת, כך שכל הצרכנים קוראים אותו הדבר. ‏phone_e164
 * נגזרת ממנו במסד (עמודה מחושבת) ואין צורך לכתוב אותה.
 *
 * נייד בלבד, ולא מתוך קפדנות: ארבעת השימושים שלמעלה אינם עובדים על קו נייח,
 * ומספר נייח שהיה נכנס כאן היה נראה שמור ולא עובד באף אחד מהם.
 *
 * ‏null = לא הוזן. ‏false = הוזן משהו שאינו נייד ישראלי. בהזמנה חדשה שניהם
 * נדחים — המספר הוא ערוץ ההזמנה עצמו — וב-`set_phone` ריק עדיין מסיר מספר.
 */
export function normalizeMobile(raw: unknown): string | null | false {
  const typed = String(raw ?? "").trim();
  if (!typed) return null;

  let d = typed.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("972")) d = "0" + d.slice(3).replace(/^0+/, "");
  else if (d.length === 9 && d.startsWith("5")) d = "0" + d;

  return /^05\d{8}$/.test(d) ? d : false;
}

/**
 * **הקישור מוביל ישר ל-CRM.** לזמן מה הוא עבר דרך `pricing.html`, כדי
 * שההצטרפות תתחיל בבחירת מסלול — אלא שבתקופת ההשקה אין שם מה לבחור: כל
 * המצטרפים מקבלים Elite, ושני המסלולים האחרים מוצגים נעולים. כלומר הדף
 * הזה היה עמוד שלם שכל תפקידו לחיצה אחת על האפשרות היחידה, לפני
 * ההתחברות. מה שההטבה שווה נאמר במכתב ההזמנה, ושוב ברצועת ההטבה
 * שבדשבורד.
 *
 * קישור ישן ל-`pricing.html?invite=…` ממשיך לעבוד כמו שעבד — הדף עדיין
 * קורא את האסימון ומעביר אותו הלאה.
 */
const inviteUrl = (token: string) =>
  `${SITE_BASE_URL}/crm?invite=${encodeURIComponent(token)}`;

// ---------------------------------------------------------------------------
// מכתב ההזמנה
// ---------------------------------------------------------------------------

/**
 * המשפט השיווקי הוא הסיבה היחידה שמישהו יקליק. הוא מדבר על מה שהסוכן/ת מקבל/ת
 * — נוכחות מול מחפשי דירה — ולא על "מערכת" ו"פלטפורמה".
 */
const PITCH = "כל הנכסים, הלידים והלקוחות שלך במקום אחד - ודף סוכן/ת אישי שמופיע מול כל מי שמחפש דירה בעפולה והעמק.";

/* הטבת ההשקה נאמרת כבר במכתב ההזמנה, ולא רק במסך שאחרי ההתחברות: היא הסיבה
   הטובה ביותר ללחוץ על הקישור היום ולא "מתישהו". הענקתה עצמה נעשית בשרת
   (‏grant_launch_promo) ברגע השיוך. */
const PROMO_LINE = `ההצטרפות עכשיו כוללת ${promoMonthsText()} במסלול Elite - המסלול המלא, ללא תשלום וללא כרטיס אשראי (ההטבה ניתנת פעם אחת לכל רישיון).`;

/** שם מלא הוא שדה אופציונלי בטופס, ולכן הפתיח חייב לעבוד גם בלעדיו. */
const greet = (name: string) => (name || "").trim() || "שלום";

function inviteHtml(a: { name: string; agency: string; inviter: string; url: string }) {
  return `<!doctype html>
<html lang="he" dir="rtl"><body style="margin:0;background:#F5F2ED;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#1B2A41">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#fff;border:1px solid #E4DFD6;border-radius:14px;padding:26px">
      <p style="font-size:13px;color:#7A8899;margin:0 0 10px">הזמנה להצטרף לצוות</p>
      <h1 style="margin:0 0 12px;font-size:21px;line-height:1.35">
        ${esc(greet(a.name))}, ${esc(a.inviter)} מזמין/ה אותך למשרד ${esc(a.agency)}
      </h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#3D4A5C">${esc(PITCH)}</p>
      <p style="margin:0 0 20px;padding:11px 13px;background:#F7F1E2;border:1px solid #E5C76A;border-radius:9px;font-size:14px;line-height:1.55;color:#3D4A5C">
        🎁 ${esc(PROMO_LINE)}
      </p>
      <a href="${esc(a.url)}"
         style="display:inline-block;background:#1B2A41;color:#fff;text-decoration:none;padding:13px 26px;border-radius:9px;font-size:15px;font-weight:bold">
        הצטרפות למשרד
      </a>
      <p style="margin:20px 0 0;font-size:13px;color:#7A8899;line-height:1.6">
        הכניסה היא עם חשבון Google שלך או עם סיסמה שתגדיר/י בעצמך - אף אחד
        לא מגדיר לך סיסמה. הקישור אישי, ותקף ${INVITE_TTL_DAYS} ימים, ונפתח רק עם
        הכתובת שאליה נשלחה ההזמנה.
      </p>
    </div>
    <p style="font-size:12px;color:#98A2B0;margin:18px 0 0;text-align:center;line-height:1.6">
      אם הקישור לא נפתח, אפשר להעתיק אותו לדפדפן:<br>
      <span style="color:#7A8899;word-break:break-all">${esc(a.url)}</span>
    </p>
    <p style="font-size:12px;color:#98A2B0;margin:14px 0 0;text-align:center">
      קיבלת את ההודעה כי מנהל/ת המשרד הוסיף/ה אותך לצוות בשוק נדל״ן.<br>
      אם זו טעות, אפשר פשוט להתעלם.
    </p>
  </div>
</body></html>`;
}

function inviteText(a: { name: string; agency: string; inviter: string; url: string }) {
  return [
    `${greet(a.name)}, ${a.inviter} מזמין/ה אותך להצטרף למשרד ${a.agency} בשוק נדל״ן.`,
    "",
    PITCH,
    "",
    PROMO_LINE,
    "",
    `להצטרפות: ${a.url}`,
    "",
    `הכניסה היא עם חשבון Google שלך או עם סיסמה שתגדיר/י בעצמך. הקישור אישי, תקף ${INVITE_TTL_DAYS} ימים, ונפתח רק עם הכתובת שאליה נשלחה ההזמנה.`,
  ].join("\n");
}

/**
 * שליחה שנכשלה איננה כישלון של ההוספה: הכרטיס וההזמנה כבר קיימים, והקישור
 * חוזר לממשק. לכן מוחזר סטטוס ולא נזרקת חריגה — המנהל/ת רואה "לא נשלח",
 * ויכול/ה לשלוח את הקישור בעצמו/ה. זה בדיוק מה שהיה חסר קודם.
 */
async function sendInviteEmail(to: string, a: { name: string; agency: string; inviter: string; url: string }) {
  // המשלוח דרך platform-mail, ולא ישירות: ההזמנה מגיעה מאותה כתובת שממנה
  // מגיע כל מייל אחר של הפלטפורמה — וזה חשוב דווקא כאן, כי סוכן/ת שמקבל/ת
  // הזמנה מכתובת לא מוכרת מסמן/ת אותה כספאם.
  const result = await sendPlatformEmail({
    to: [to],
    subject: `${a.inviter} מזמין/ה אותך להצטרף למשרד ${a.agency}`,
    html: inviteHtml(a),
    text: inviteText(a),
  });
  return { sent: result.sent, error: result.error };
}

type InviteDelivery = {
  email_sent: boolean;
  email_error: string | null;
  wa_sent: boolean;
  wa_error: string | null;
  /** לרישום בלבד (‏stampDelivery), לא חוזר לקורא */
  wa_message_id: string | null;
};

/**
 * שני הערוצים, ושליחה אחת.
 *
 * **הם נשלחים במקביל ולא בטור**, וזו לא אופטימיזציה: שני ספקים חיצוניים
 * בטור הם שני timeout אפשריים זה אחרי זה, בתוך בקשה שמנהל/ת המשרד מחכה
 * לתשובתה מול טופס פתוח.
 *
 * ‏`Promise.all` ולא `allSettled` כי שתי הפונקציות **אינן זורקות** —
 * שתיהן מחזירות סטטוס. זו כל הנקודה: כישלון ערוץ הוא נתון שנרשם, לא
 * חריגה שמפילה את ההוספה.
 */
async function sendInvite(
  a: { email: string; phone: string | null; name: string; agency: string; inviter: string; url: string },
): Promise<InviteDelivery> {
  const msisdn = toWhatsappMsisdn(a.phone);
  const [mail, wa] = await Promise.all([
    sendInviteEmail(a.email, a),
    msisdn
      ? sendWhatsappInvite(msisdn, { name: a.name, agency: a.agency, url: a.url })
      : Promise.resolve<WhatsappSendResult>({ sent: false, error: "no_mobile" }),
  ]);
  return {
    email_sent: mail.sent, email_error: mail.error, wa_sent: wa.sent, wa_error: wa.error,
    wa_message_id: wa.message_id ?? null,
  };
}

/**
 * רישום המשלוח על שורת ההזמנה - אותה רשומה בשני מסלולי השליחה.
 *
 * ‏wa_message_id (‏20280518090000) הוא מה שמחבר את אירוע המסירה של Meta
 * להזמנה ("נמסר" בלוח). הפונקציות נפרסות רק אחרי שהמיגרציות של אותו קומיט
 * הצליחו (‏supabase_functions.yml), ולכן העמודה כבר קיימת.
 */
async function stampDelivery(supabase: Sb, inviteId: string, d: InviteDelivery) {
  const now = new Date().toISOString();
  await supabase.from("agency_invitations").update({
    sent_at: d.email_sent ? now : null,
    send_error: d.email_error,
    wa_sent_at: d.wa_sent ? now : null,
    wa_error: d.wa_error,
    wa_message_id: d.wa_message_id,
  }).eq("id", inviteId);
}

/** מה שחוזר לממשק על המשלוח - בלי המזהה הפנימי של Meta. */
function deliveryReply({ wa_message_id: _, ...d }: InviteDelivery) {
  return d;
}

// ---------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
type Sb = any;

/**
 * שורת הזמנה חדשה. **האסימון נוצר כאן ונשמר במסד רק כ-hash** - הגלוי חוזר
 * לקורא כדי לבנות את הקישור, ואינו נכתב לשום מקום אחר. התוקף נכתב במפורש
 * (‏INVITE_TTL_DAYS) ולא נשען על ברירת המחדל של העמודה.
 */
async function createInvitation(
  supabase: Sb, row: { agency_id: string; member_id: string; invited_by: string; contact: string },
) {
  const { token, token_hash } = await newInviteToken();
  const { data, error } = await supabase
    .from("agency_invitations")
    .insert({ ...row, token: null, token_hash, expires_at: inviteExpiresAt() })
    .select("id").single();
  return { invite: data ? { id: data.id as string, token } : null, error };
}

export async function teamInvite(
  supabase: Sb,
  caller: InviteCaller,
  names: { agencyName: string; inviterName: string },
  // deno-lint-ignore no-explicit-any
  body: any,
  action: "invite" | "resend" | "link",
): Promise<InviteResult> {
  const { agencyName, inviterName } = names;
    // -----------------------------------------------------------------------
    // שליחה מחדש — ובעיקר: **תיקון הכתובת**. זו הדרך שבה טעות הקלדה נסגרת
    // בלי לגעת במסד, וזו הסיבה שהיא כאן ולא בגרסה נפרדת "מאוחר יותר".
    // -----------------------------------------------------------------------
    if (action === "resend" || action === "link") {
      const memberId = String(body?.member_id || "");
      if (!memberId) return json({ error: "missing_fields", required: ["member_id"] }, 400);

      const { data: member } = await supabase
        .from("agency_members").select("id, agency_id, user_id, released_at, display_name, email, phone")
        .eq("id", memberId).maybeSingle();
      if (!member || member.agency_id !== caller.agency_id || member.released_at) {
        return json({ error: "member_not_found" }, 404);
      }
      if (member.user_id) return json({ error: "already_joined" }, 409);

      // ‏"העתקת קישור" מלוח ההזמנות: קישור חדש לשליחה ידנית, **בלי לבטל** את
      // ההזמנה שכבר יצאה - זו שבתיבה עדיין צריכה להיפתח. האסימון נשמר רק
      // כ-hash, ולכן אין "קישור קיים" להחזיר: כל העתקה היא הזמנה נוספת בלי
      // משלוח, שמתאחדת עם הקודמות בלוח (‏agency_invite_board).
      if (action === "link") {
        // העתקה קודמת שלא נשלחה (בלי שום ניסיון משלוח) מתבטלת: אחרת כל לחיצה
        // משאירה עוד אסימון תקף לשבוע. ההזמנה שיצאה במייל/בוואטסאפ לא נוגעים בה.
        await supabase.from("agency_invitations").update({ status: "revoked" })
          .eq("member_id", memberId).eq("status", "pending")
          .is("sent_at", null).is("wa_sent_at", null)
          .is("send_error", null).is("wa_error", null);
        const { invite, error: invErr } = await createInvitation(supabase, {
          agency_id: caller.agency_id, member_id: memberId, invited_by: caller.id,
          contact: normalizeEmail(member.email),
        });
        if (invErr || !invite) return json({ error: "db_error", detail: invErr?.message }, 500);
        return json({ success: true, invite_url: inviteUrl(invite.token) });
      }

      let email = normalizeEmail(body?.member_email) || normalizeEmail(member.email);
      if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);

      if (email !== normalizeEmail(member.email)) {
        await supabase.from("agency_members").update({ email }).eq("id", memberId);
      }

      // אסימון חדש בכל שליחה: הישן עלול להיות בתיבה של הכתובת השגויה.
      await supabase.from("agency_invitations")
        .update({ status: "revoked" }).eq("member_id", memberId).eq("status", "pending");

      const { invite, error: invErr } = await createInvitation(supabase,
        { agency_id: caller.agency_id, member_id: memberId, invited_by: caller.id, contact: email });
      if (invErr || !invite) return json({ error: "db_error", detail: invErr?.message }, 500);

      const url = inviteUrl(invite.token);
      const delivery = await sendInvite({
        email, phone: member.phone || null,
        name: member.display_name || "", agency: agencyName, inviter: inviterName, url,
      });
      await stampDelivery(supabase, invite.id, delivery);

      return json({
        success: true, invite_url: url, email, ...deliveryReply(delivery),
        // אותו טלפון ששמור על הכרטיס — כדי ששליחה חוזרת תוכל לצאת בוואטסאפ
        // ישירות אליו, בדיוק כמו ההזמנה הראשונה.
        phone: member.phone || null,
      });
    }
    // -----------------------------------------------------------------------
    // הזמנה חדשה
    // -----------------------------------------------------------------------
    // ‏שם מלא — אופציונלי. שני שדות החובה הם שני ערוצי ההזמנה, וזהו.
    const member_name = String(body?.member_name || "").trim();
    const member_email = normalizeEmail(body?.member_email);
    if (!member_email) {
      return json({ error: "missing_fields", required: ["member_email", "member_phone"] }, 400);
    }
    if (!EMAIL_RE.test(member_email)) return json({ error: "invalid_email" }, 400);

    // ‏הנייד חובה כאן, בניגוד ל-set_phone: ההזמנה יוצאת אליו. ‏null (לא הוזן)
    // ו-false (הוזן משהו שאינו נייד) שניהם נדחים, ובשתי הודעות שונות —
    // "שכחת" ו"זה לא נייד" הן שתי בעיות שונות למי שממלא/ת את הטופס.
    const member_phone = normalizeMobile(body?.member_phone);
    if (member_phone === null) {
      return json({ error: "missing_fields", required: ["member_email", "member_phone"] }, 400);
    }
    if (member_phone === false) return json({ error: "invalid_phone" }, 400);

    // כתובת שכבר משויכת לכרטיס אחר היא כמעט תמיד הזמנה כפולה, לא סוכן/ת שני/ה.
    const { data: emailTaken } = await supabase
      .from("agency_members").select("id, agency_id")
      .ilike("email", member_email).limit(1).maybeSingle();
    if (emailTaken) {
      return json({
        error: "email_in_use",
        same_agency: emailTaken.agency_id === caller.agency_id,
      }, 409);
    }

    // -----------------------------------------------------------------------
    // ‏**אין כאן יותר אימות רישיון, כי אין כאן יותר מספר רישיון.**
    //
    // עד היום הבדיקה רצה כאן, על מספר שמנהל/ת המשרד הקליד/ה עבור אדם אחר.
    // היא נשמעה כמו זהירות והייתה בעיקר מכשול: ספרה שגויה חסמה הזמנה תקינה,
    // ומסלול הערעור דורש **צילום תעודת הרישיון** — מסמך שאינו בידי מי
    // שממלא/ת את הטופס. הבדיקה עברה לרגע שבו גם המספר וגם התעודה נמצאים
    // אצל בעליהם: מסך הפתיחה של הסוכן/ת (‏join-agency ← `bind`).
    //
    // מה **לא** השתנה: אי אפשר להיכנס בלי רישיון מאומת. הכרטיס נוצר כאן
    // ריק מרישיון (`license_number` הוא NULL מאז
    // ‎20261129090000_onboarding_simplify‎), ו-`bind` אינו מקשר אליו חשבון עד
    // שהמספר נמסר ועבר. כלומר הכרטיס הממתין אינו חשבון — הוא מקום שמור.
    // -----------------------------------------------------------------------

    // ‏אין כאן יותר initial_tier. המסלול הוא החלטה של מי שמשלם עליו, והוא
    // נקבע אצל הסוכן/ת בכניסה הראשונה (מסך בחירת המסלול ב-CRM →
    // ‎join-agency/set_tier‎). השורה נוצרת על ברירת המחדל של העמודה, ‎free‎,
    // ומיד עם השיוך היא מקבלת את הטבת ההשקה. גוף בקשה ישן ששולח
    // ‎initial_tier‎ פשוט מתעלמים ממנו — לא נכשלים בגללו.
    // ‏slug זמני כשאין שם: הוא אינו מתפרסם בשום מקום לפני ההצטרפות (הכרטיס
    // מוסתר מהדפים הציבוריים כל עוד `user_id` ריק), ו-`join-agency` נותן לו
    // את השם האמיתי ברגע שהסוכן/ת ממלא/ת אותו במסך הפתיחה.
    const finalSlug = await freeAgentSlug(supabase, member_name);

    // ‏user_id ריק בכוונה. הוא ייכתב בכניסה הראשונה של הסוכן/ת עצמו/ה
    // (join-agency), ורק אז — כי רק אז ידוע איזה חשבון באמת שייך לו/ה.
    const { data: member, error: memberErr } = await supabase
      .from("agency_members")
      .insert({
        user_id: null,
        agency_id: caller.agency_id,
        slug: finalSlug,
        role: "agent",
        active: true,
        display_name: member_name || null,
        email: member_email,
        phone: member_phone,
        license_number: null,
      })
      .select("id")
      .single();

    // מספר שכבר רשום אצל סוכן/ת אחר/ת נעצר על האינדקס הייחודי
    // ‏(agency_members_phone_e164_key) ולא בבדיקה מקדימה — כך יש כלל אחד
    // ולא שניים שעלולים להיפרד. השורה לא נוצרה, ולכן אין מה לנקות.
    if (memberErr) {
      // ‏PostgREST מפזר את שם האינדקס בין message ל-details לפי המקרה, ולכן
      // הבדיקה על שניהם — אחרת ההודעה הייתה מתחלפת ב-"db_error" הגנרי.
      const errText = `${memberErr.message || ""} ${memberErr.details || ""}`;
      if (memberErr.code === "23505" && /phone_e164/.test(errText)) {
        return json({ error: "phone_in_use" }, 409);
      }
      return json({ error: "db_error", detail: memberErr.message }, 500);
    }

    const { invite, error: invErr } = await createInvitation(supabase,
      { agency_id: caller.agency_id, member_id: member.id, invited_by: caller.id, contact: member_email });

    if (invErr || !invite) {
      await supabase.from("agency_members").delete().eq("id", member.id);
      return json({ error: "db_error", detail: invErr?.message }, 500);
    }

    const url = inviteUrl(invite.token);
    const delivery = await sendInvite({
      email: member_email, phone: member_phone,
      name: member_name, agency: agencyName, inviter: inviterName, url,
    });
    await stampDelivery(supabase, invite.id, delivery);

    return json({
      success: true,
      member_slug: finalSlug,
      member_id: member.id,
      invite_url: url,
      ...deliveryReply(delivery),
      // ‏הטלפון חוזר כדי שהממשק יוכל לפתוח את ההזמנה בוואטסאפ **אל הסוכן/ת**
      // ולא אל בורר אנשי הקשר. חוזר מנורמל, שלא יישלח מה שהוקלד.
      phone: member_phone,
    });
}
