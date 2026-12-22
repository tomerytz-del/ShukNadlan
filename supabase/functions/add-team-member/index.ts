import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { createInvitation, inviteUrl, normalizeEmail, normalizeMobile, teamInvite } from "../_shared/team-invite.ts";

// ============================================================================
// הוספת סוכן/ת לצוות המשרד — בהזמנה, לא בסיסמה שממציאים עבורו/ה
//
// מודול 4 §2.4: רק מנהל/ת יכול/ה להכניס סוכן/ת למשרד שלו/ה, ואין הרשמה
// עצמאית. האכיפה היא מול המשתמש/ת המאומת/ת (JWT) ולא מה-body — אחרת סוכן
// כלשהו היה יכול להתחזות למנהל ולהכניס אנשים למשרד שאינו שלו.
//
// מה השתנה, ולמה: הגרסה הקודמת ביקשה מהמנהל/ת אימייל **וסיסמה זמנית**, יצרה
// חשבון auth על הכתובת שהוקלדה וקשרה אליו מיד את שורת ה-agency_members.
// בפועל הוקלדה כתובת עם אות אחת עודפת, השורה נקשרה לחשבון שאיש לא ייכנס
// אליו, והסוכנת האמיתית — שנכנסה עם הכתובת שלה — נראתה למערכת כמשתמשת חדשה
// לגמרי וקיבלה את מסך "עדיין לא פתחת משרד תיווך". לא הייתה שום נקודה שבה
// מישהו יכול היה לגלות את הטעות.
//
// עכשיו: השורה נוצרת עם user_id ריק, ונשלחת הזמנה. החיבור בין החשבון
// לשורה קורה בכניסה של הסוכן/ת עצמו/ה (join-agency), ולכן:
//   • כתובת שגויה אינה קושרת כלום — היא רק לא מגיעה, וזה מצב שרואים במסך.
//   • הקישור מוחזר גם לממשק, כדי שאפשר יהיה לשלוח אותו בוואטסאפ.
//   • אף אחד לא ממציא סיסמה עבור אדם אחר.
//
// ---------------------------------------------------------------------------
// מה הטופס מבקש היום, ולמה כל כך מעט
//
// **אימייל ונייד. זה הכול.** שני פרטי קשר, ושניהם של מי שמזמינים.
//
//   · **מספר רישיון התיווך ירד מהטופס.** הוא נבדק מול רשם המתווכים לפני
//     שההזמנה בכלל יצאה — כלומר מנהל/ת המשרד הקליד/ה מספר של אדם אחר,
//     וספרה שגויה חסמה את ההזמנה כולה. גרוע מכך היה מסלול הערעור: הוא דורש
//     **צילום תעודת הרישיון**, שאינו בידי מי שמילא/ה את הטופס. המספר עבר
//     למסך הפתיחה של הסוכן/ת עצמו/ה, שם גם התעודה נמצאת. השער החוקי לא זז
//     מילימטר: ‏join-agency אינו מקשר חשבון לכרטיס עד שהמספר נמסר ונבדק.
//   · **שם מלא נשאר, אופציונלי.** הוא רק הפתיח של ההודעה ושם השורה ברשימת
//     הצוות; מי שמשאיר/ה אותו ריק מקבל/ת "שלום", והסוכן/ת ממלא/ת את שמו/ה
//     בכניסה הראשונה. אין סיבה לחסום הזמנה בגללו.
//   · **הנייד הפך לחובה**, והסיבה היא ההודעה עצמה: ההזמנה יוצאת בשני ערוצים.
//
// ---------------------------------------------------------------------------
// שני ערוצים, לא אחד
//
// מייל שנחת בספאם נראה בדיוק כמו מייל שלא נשלח — זו הייתה ההערה כאן מהיום
// הראשון, והמסקנה שלה הייתה כפתור וואטסאפ *ידני* למנהל/ת. עכשיו ההזמנה יוצאת
// בוואטסאפ מעצמה, לצד המייל. הכפתור הידני נשאר: הוא הרשת האחרונה כשהשליחה
// האוטומטית נכשלת, והיא עלולה — ראו `_shared/whatsapp-invite.ts` על תבניות
// מאושרות ועל חלון 24 השעות.
//
// **אף אחד משני הערוצים אינו מפיל את ההוספה.** הכרטיס וההזמנה נוצרים, מה
// שנכשל נרשם (`send_error` / `wa_error`), והקישור חוזר לממשק.
//
// פעולות: invite (ברירת מחדל) · resend (כולל תיקון הכתובת) · set_phone · revoke.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function corsHeaders() {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: corsHeaders() });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing_authorization" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const authedClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await authedClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(authHeader);
  if (mfa) return json({ error: mfa.error }, mfa.status);

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const { data: caller, error: callerErr } = await supabase
    .from("agency_members")
    .select("id, agency_id, role, active, display_name")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (callerErr || !caller) return json({ error: "no_matching_agent_profile" }, 403);
  if (!caller.active) return json({ error: "caller_inactive" }, 403);
  if (caller.role !== "manager") {
    return json({ error: "managers_only", detail: "רק מנהל משרד יכול להכניס סוכנים" }, 403);
  }

  const { data: agency } = await supabase
    .from("agencies").select("name").eq("id", caller.agency_id).maybeSingle();
  const agencyName = agency?.name || "המשרד";
  const inviterName = caller.display_name || "מנהל/ת המשרד";

  const action = ["invite", "resend", "revoke", "set_phone", "link"].includes(body?.action) ? body.action : "invite";

  try {
    // -----------------------------------------------------------------------
    // ביטול הזמנה. הכרטיס נמחק יחד איתה רק אם מעולם לא חובר לחשבון — כרטיס
    // של סוכן/ת פעיל/ה לא ייעלם בגלל לחיצה על "ביטול הזמנה".
    // -----------------------------------------------------------------------
    if (action === "revoke") {
      const memberId = String(body?.member_id || "");
      if (!memberId) return json({ error: "missing_fields", required: ["member_id"] }, 400);

      const { data: member } = await supabase
        .from("agency_members").select("id, agency_id, user_id")
        .eq("id", memberId).maybeSingle();
      if (!member || member.agency_id !== caller.agency_id) return json({ error: "member_not_found" }, 404);
      if (member.user_id) return json({ error: "already_joined" }, 409);

      await supabase.from("agency_invitations")
        .update({ status: "revoked" }).eq("member_id", memberId).eq("status", "pending");
      const { error: delErr } = await supabase.from("agency_members").delete().eq("id", memberId);
      if (delErr) return json({ error: "db_error", detail: delErr.message }, 500);
      return json({ success: true, revoked: true });
    }

    // -----------------------------------------------------------------------
    // "העתקת קישור" מלוח ההזמנות: קישור חדש לשליחה ידנית, **בלי לבטל** את
    // ההזמנה שכבר יצאה - זו שבתיבה עדיין צריכה להיפתח. האסימון נשמר רק כ-hash
    // (‏_shared/invite-token.ts), ולכן אי אפשר להחזיר את הקודם: כל העתקה היא
    // הזמנה נוספת, בלי משלוח, שמתאחדת עם הקודמות בלוח (‏agency_invite_board).
    // -----------------------------------------------------------------------
    if (action === "link") {
      const memberId = String(body?.member_id || "");
      if (!memberId) return json({ error: "missing_fields", required: ["member_id"] }, 400);

      const { data: member } = await supabase
        .from("agency_members").select("id, agency_id, user_id, released_at, email")
        .eq("id", memberId).maybeSingle();
      if (!member || member.agency_id !== caller.agency_id || member.released_at) {
        return json({ error: "member_not_found" }, 404);
      }
      if (member.user_id) return json({ error: "already_joined" }, 409);

      const { invite, error: invErr } = await createInvitation(supabase, {
        agency_id: caller.agency_id, member_id: memberId, invited_by: caller.id,
        contact: normalizeEmail(member.email),
      });
      if (invErr || !invite) return json({ error: "db_error", detail: invErr?.message }, 500);
      return json({ success: true, invite_url: inviteUrl(invite.token) });
    }

    // -----------------------------------------------------------------------
    // תיקון הנייד בידי המנהל/ת
    //
    // המקבילה של תיקון הכתובת ב-resend, ומאותה סיבה: את המספר מקליד/ה מי
    // שאינו/ה בעליו, וספרה שגויה לא מתגלה עד שמישהו מנסה לחייג. כל עוד
    // הכרטיס ממתין להזמנה אין אף אחד אחר שיכול לתקן — לסוכן/ת עדיין אין
    // חשבון. אחרי ההצטרפות שתי הדרכים פתוחות: המנהל/ת כאן, והסוכן/ת
    // מהאזור האישי.
    //
    // ‏member_phone ריק מסיר את המספר (null) — זו הדרך לחזור בה, ולא ערך
    // דמה. הנרמול והבדיקה הם אותם אלה של ההזמנה עצמה, כדי שלא ייווצר הבדל
    // בין מספר שנכנס בהוספה למספר שנכנס בתיקון.
    // -----------------------------------------------------------------------
    if (action === "set_phone") {
      const memberId = String(body?.member_id || "");
      if (!memberId) return json({ error: "missing_fields", required: ["member_id"] }, 400);

      const phone = normalizeMobile(body?.member_phone);
      if (phone === false) return json({ error: "invalid_phone" }, 400);

      const { data: member } = await supabase
        .from("agency_members").select("id, agency_id").eq("id", memberId).maybeSingle();
      if (!member || member.agency_id !== caller.agency_id) return json({ error: "member_not_found" }, 404);

      const { error: updErr } = await supabase
        .from("agency_members")
        .update({ phone, updated_at: new Date().toISOString() })
        .eq("id", memberId);

      if (updErr) {
        const errText = `${updErr.message || ""} ${updErr.details || ""}`;
        if (updErr.code === "23505" && /phone_e164/.test(errText)) {
          return json({ error: "phone_in_use" }, 409);
        }
        return json({ error: "db_error", detail: updErr.message }, 500);
      }
      return json({ success: true, phone });
    }

    // invite ו-resend: ליבה משותפת עם גבריאלה (_shared/team-invite.ts).
    const out = await teamInvite(
      supabase, { id: caller.id, agency_id: caller.agency_id },
      { agencyName, inviterName }, body, action === "resend" ? "resend" : "invite",
    );
    return json(out.body, out.status);
  } catch (err: any) {
    return json({ error: "unhandled", detail: String(err?.message ?? err) }, 500);
  }
});
