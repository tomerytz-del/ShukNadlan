import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { sendPlatformEmail, PLATFORM_CONTACT_EMAIL } from "../_shared/platform-mail-client.ts";
import {
  grantLaunchPromo, PROMO_TIER, TIERS, TIER_NAMES, TIER_PRICES, type Tier,
} from "../_shared/launch-promo.ts";
import {
  APPEAL_PENDING_MESSAGE, appealForEmail, checkBrokerLicense, licenseSummary,
} from "../_shared/broker-license-gate.ts";
import { normalizeLicense } from "../_shared/broker-registry.ts";
import { cardsWithLicense, normLicense } from "../_shared/license-cards.ts";
import { announcePlatformSignup } from "../_shared/platform-signup-alert.ts";
import { freeAgentSlug } from "../_shared/agent-slug.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { ilikeNarrow, sameEmailRows } from "../_shared/pending-invite.ts";
import { classifyInvite, hashInviteToken, type InviteVerdict } from "../_shared/invite-token.ts";
import { agencyName } from "../_shared/agency-lookup.ts";
import { newOtpCode } from "../_shared/otp-code.ts";
import { isInternalEmail } from "../_shared/phone-signin.ts";
import { soleManagerLogin } from "../_shared/sole-manager.ts";

/** מאיזה פתח נפתחה בקשת שיוך - נשמר ב-`agency_member_claims.via`. */
type ClaimVia = "license" | "invite_mismatch";

/** בקשת אישור מהנייד: 10 דקות להודעה, ו-15 מהבקשה ללחיצה על הכפתור - כמו
 *  החלונות ב-`claim_phone_verify` / `claim_phone_answer` במסד. */
const CLAIM_PHONE_MSG_MS = 10 * 60_000;
const CLAIM_PHONE_TAP_MS = 15 * 60_000;
const CLAIM_PHONE_MAX_PER_HOUR = 5;

/** ‏054-•••1676. עותק של `_mfa_phone_mask` במסד (‏20280506090000), באותו פורמט. */
function phoneMask(e164: string): string {
  return e164.startsWith("972")
    ? `0${e164.slice(3, 5)}-•••${e164.slice(-4)}`
    : `${e164.slice(0, 3)}-•••${e164.slice(-4)}`;
}

// ============================================================================
// חיבור חשבון לכרטיס סוכן/ת קיים — "המערכת מזהה אותי"
//
// זו החוליה שהייתה חסרה. עד היום החיבור בין חשבון auth לשורת agency_members
// נעשה **רק** ברגע יצירת השורה, ולכן כל פער בין הכתובת שהוקלדה לבין הכתובת
// שאיתה נכנסים בפועל היה סופי: המשתמש/ת נראה/ית למערכת חדש/ה לגמרי וקיבל/ה
// את מסך "עדיין לא פתחת משרד תיווך" — גם כשהכרטיס שלו/ה יושב במשרד ומחכה.
//
// שלוש דרכי זיהוי, מהחזקה לחלשה. resolve מנסה אותן לפי הסדר:
//
//   1. אסימון הזמנה (?invite=…). הוכחה שהמנהל/ת שלח/ה את הקישור הזה לאדם
//      הזה. עובד גם כשהכתובת שהוקלדה שגויה, כי אפשר להעביר את הקישור בכל דרך.
//   2. התאמת אימייל. כתובת הכניסה זהה לכתובת שעל כרטיס ממתין — משייכים מיד,
//      בלי לשאול. זה הרוב המוחלט של המקרים, והוא צריך להיות שקוף לגמרי.
//   3. בקשת שיוך לפי מספר רישיון (claim), באישור מנהל/ת. זו רשת הביטחון
//      לטעות ההקלדה עצמה: הכתובת על הכרטיס פשוט אינה הכתובת של האדם.
//      מספר רישיון הוא מידע ציבורי ולכן לבדו אינו משייך — האישור האנושי של
//      מנהל/ת המשרד הוא מה שסוגר את הפרצה.
//
// בכל שלושת המסלולים, השיוך גם **מיישר את האימייל** על הכרטיס לכתובת שאיתה
// נכנסים בפועל. אחרת אותה טעות תחזור בכניסה הבאה.
//
// **השלב שלפני השיוך: מה שרק הסוכן/ת יכול/ה למסור.** טופס ההזמנה מבקש
// ממנהל/ת המשרד אימייל ונייד בלבד, ולכן כרטיס ממתין נולד בלי מספר רישיון
// ולעיתים גם בלי שם. ‏resolve שמזהה כרטיס כזה מחזיר `status:"needs_license"`
// **בלי לשייך**, והמסך שואל את הסוכן/ת. השיחה השנייה מגיעה עם המספר, הוא
// נבדק מול רשם המתווכים, ורק אז `bind` רץ. כלומר השער החוקי לא נחלש: הוא
// פשוט עבר למי שהתעודה בידיו/ה — וזה גם מי שיכול/ה לערער עליה.
//
// ‏שתי תוספות מתקופת ההשקה:
//
//   • **הענקת ההטבה בשיוך.** ‏ההזמנה כבר לא נושאת מסלול — מנהל/ת המשרד
//     מזמין/ה, והמסלול נקבע אצל הסוכן/ת. ברגע שהשיוך מצליח, השורה מקבלת
//     Elite לחצי שנה דרך ‎grant_launch_promo‎ (אידמפוטנטית: קריאה שנייה
//     אינה מאריכה).
//   • **‏set_tier** — הפעולה שדרכה הסוכן/ת בוחר/ת מסלול לעצמו/ה. זו הדרך
//     היחידה: ‎tier‎ ושדות ההטבה נעולים מול הדפדפן בטריגר
//     ‎protect_sensitive_agency_member_fields‎.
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
const normEmail = (raw: unknown) => String(raw ?? "").trim().toLowerCase();

/** שם ואימייל של סוכן/ת נכנסים לגוף מייל — טקסט שהמשתמש/ת שולט/ת בו. */
const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing_authorization" }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { /* resolve בלי body הוא קריאה חוקית */ }

  const authedClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await authedClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(authHeader);
  if (mfa) return json({ error: mfa.error }, mfa.status);

  const user = userData.user;
  // חשבון שנפתח בכניסה עם הנייד נושא כתובת פנימית (`m-<id>@users.shuknadlan.co.il`),
  // שאינה מייל של אף אחד. מבחינת השיוך הוא "בלי מייל": לא מתאים לכרטיס לפי כתובת,
  // לא פותח בקשת שיוך בשמה, ולא נכתב על הכרטיס במקום הכתובת שהמנהל/ת הזין/ה.
  const phoneAccount = isInternalEmail(user.email);
  const userEmail = phoneAccount ? "" : normEmail(user.email);
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const action = ["resolve", "claim", "decide", "cancel_claim", "claim_phone_start", "claim_phone_status", "set_tier", "license_status", "set_license"].includes(body?.action)
    ? body.action : "resolve";

  /** הענקת הטבת ההשקה. כישלון כאן לא מפיל את השיוך — המשרד חשוב מהמתנה. */
  const grantPromo = (memberId: string) => grantLaunchPromo(supabase, memberId);

  /**
   * סוף מסלול ההצטרפות, לשלושת המסלולים כאחד: ההטבה, ואז ההתראה למנהל/ת
   * הפלטפורמה על מתווך/ת שהצטרף/ה.
   *
   * שתי הפעולות יחד ובסדר הזה, ולא כל אחת אצל הקורא: ההתראה נושאת את המסלול,
   * והמסלול נקבע בשורה שמעליה. קורא ששכח אחת מהן היה מדווח "Pay&GO" על
   * מצטרף/ת שקיבל/ה Elite — או לא מדווח כלל.
   */
  async function joined(memberId: string) {
    const promo = await grantPromo(memberId);
    await announcePlatformSignup(supabase, memberId, "agent");
    return promo;
  }

  /**
   * שער הרישיון על כרטיס קיים - **מספר חובה, אישור לא**.
   *
   * עד `20270216090000_license_hold.sql` כרטיס שהרישיון שלו לא נמצא לא קיבל
   * `user_id`, כלומר מי שנחסם/ה לא נכנס/ה כלל - גם לא כדי לראות שהערעור
   * שלו/ה בבדיקה. עכשיו השיוך נעשה, והשער עבר למה שמוצג לגולשים: דף
   * הסוכן/ת והמודעות מחכים לאישור במסד, ולא בפונקציה הזו.
   *
   * מה שנשאר כאן:
   *   • כרטיס בלי מספר **אינו** משויך (`license_required`) - בלי מספר אין מה
   *     לבדוק ואין על מה לערער.
   *   • כרטיס שמעולם לא נבדק נבדק עכשיו, והתוצאה נכתבת עליו.
   */
  async function licenseGate(memberId: string) {
    const { data: card } = await supabase
      .from("agency_members")
      .select("license_number, license_status, license_checked_at, display_name, email")
      .eq("id", memberId).maybeSingle();
    if (!card) return null;

    if (!card.license_number) {
      return {
        error: "license_required",
        detail: "כדי להיכנס למערכת צריך למסור את מספר רישיון התיווך.",
      };
    }
    if (card.license_checked_at) return null;

    const decision = await checkBrokerLicense(supabase, card.license_number, {
      who: card.display_name || undefined,
      email: card.email || userEmail || undefined,
      source: "join-agency",
    });
    await supabase.from("agency_members").update(decision.columns).eq("id", memberId);
    return null;
  }

  /**
   * מה שהכרטיס עוד לא יודע על בעליו — ומי שמוסר/ת אותו הוא/היא עצמו/ה.
   *
   * טופס ההזמנה מבקש ממנהל/ת המשרד שני פרטי קשר בלבד, ולכן כרטיס ממתין
   * נולד **בלי מספר רישיון** ולעיתים גם בלי שם. שניהם נאספים כאן, במסך
   * הפתיחה של הסוכן/ת, ברגע שלפני השיוך.
   *
   * **זה אותו שער בדיוק, רק במקום שבו הוא יכול לעבוד.** עד היום המספר
   * נבדק בטופס של מנהל/ת המשרד: ספרה שגויה חסמה הזמנה תקינה, ומסלול
   * הערעור — שדורש צילום תעודה — נפתח בידי מי שהתעודה אינה אצלו/ה. עכשיו
   * הבדיקה רצה מול מי שהמספר שלו/ה, והערעור נפתח עם המסמך ביד.
   *
   * התשובות, וכל אחת מסך אחר אצל הקורא:
   *   ok      — יש רישיון (כרטיס ותיק), או שנמסר עכשיו ונכתב - גם אם לא
   *             נמצא ברשם. אפשר לשייך; האוויר מחכה לאישור במסד.
   *   needs   — עוד לא נמסר. זה **אינו** כישלון: זו הבקשה הראשונה.
   *   taken   — המספר כבר רשום על כרטיס אחר.
   *   invalid — מה שהוקלד אינו יכול להיות מספר רישיון.
   */
  /**
   * מספר הרישיון שנמסר (או שכבר נשלח בערעור), אחרי בדיקת הצורה ושהוא אינו
   * רשום על כרטיס אחר - **בלי לכתוב דבר.** משותף לשיוך (‏fillMissingProfile),
   * לבקשת שיוך מקישור שנפתח בכתובת אחרת, ול-decide.
   * ‏`emails` - הכתובות שלפיהן מחפשים ערעור: של מי שמוסר/ת את המספר, ולא של
   * מי שמריץ/ה את הבקשה (ב-decide זה/זו המנהל/ת).
   */
  async function resolveLicense(
    memberId: string, given: { license?: unknown; name?: unknown }, emails: unknown[],
  ) {
    let license = normLicense(given.license);
    let name = String(given.name || "").trim().slice(0, 80);

    // **מי שכבר שלח/ה צילום לא מתבקש/ת שוב את המספר.** החסימה לא כותבת
    // כלום על הכרטיס, ולכן בלי זה הכניסה הבאה שאלה מחדש את מספר הרישיון —
    // ואחרי אישור הערעור הסוכן/ת היה/תה צריך/ה להקליד אותו פעם שלישית. הערעור
    // הממתין עובר דרך אותה בדיקה ונחסם שוב, הפעם עם `appeal_pending`; המאושר
    // עובר, והשיוך נעשה בלי מסך ביניים.
    if (!license) {
      const appeal = await appealForEmail(supabase, emails as string[]);
      if (appeal) {
        license = normLicense(appeal.license_number);
        if (!name) name = String(appeal.applicant_name || "").trim().slice(0, 80);
      }
    }
    if (!license) return { needs: true as const, name };

    // אותו טווח של טופס הערעור (`broker-license-appeal`), כדי ששני המקומות
    // שמקבלים מספר רישיון מאדם לא יחלקו עליו.
    if (!/^\d{3,9}$/.test(license)) return { invalid: "invalid_license" as const };

    // **רישיון שייך לאדם אחד.** בלי הבדיקה הזו שני כרטיסים יכולים לשאת את
    // אותו מספר — ואז `claim` מוצא שניים, מחזיר `license_not_found`, ורשת
    // הביטחון של טעות ההקלדה נשברת לשניהם בבת אחת.
    if ((await cardsWithLicense(supabase, license)).some((r: any) => r.id !== memberId)) {
      return { taken: true as const };
    }
    return { license, name };
  }

  /**
   * מה שנכתב על כרטיס שמקבל עכשיו מספר רישיון: המספר, תוצאת הרשם, ושם אם
   * חסר. ‏`email` - של מי שהמספר שלו/ה (לשם הולכים הערעור וההודעות).
   */
  async function licensePatch(
    card: { display_name?: string | null }, license: string, name: string, email: string | null | undefined,
  ) {
    // התוצאה נכתבת על הכרטיס **גם כשהיא שלילית**: החשבון נכנס, ומה שמחכה
    // לאישור הוא דף הסוכן/ת והמודעות (20270216090000_license_hold.sql).
    const decision = await checkBrokerLicense(supabase, license, {
      who: name || card.display_name || undefined,
      email: email || undefined,
      source: "join-agency",
    });

    const patch: Record<string, unknown> = { license_number: license, ...decision.columns };
    // השם נכתב רק כשהכרטיס נוצר בלעדיו. כשמנהל/ת המשרד כבר מילא/ה אותו,
    // הוא כבר מוצג ברשימת הצוות ו-`slug` נגזר ממנו — ושינוי שלו כאן היה
    // מחליף כתובת של דף שכבר קיים. מי שרוצה לתקן עושה זאת מהפרופיל.
    if (name && !card.display_name) {
      patch.display_name = name;
      patch.slug = await freeAgentSlug(supabase, name);
    }
    return patch;
  }

  async function fillMissingProfile(memberId: string) {
    const { data: card } = await supabase
      .from("agency_members")
      .select("id, display_name, license_number, email")
      .eq("id", memberId).maybeSingle();
    if (!card) return { error: "member_not_found" as const };
    if (card.license_number) return { ok: true as const };

    const got = await resolveLicense(
      memberId, { license: body?.license_number, name: body?.display_name }, [userEmail, card.email],
    );
    if ("needs" in got) return { needs: { display_name: card.display_name || "" } };
    if ("invalid" in got) return { invalid: got.invalid! };
    if ("taken" in got) return { taken: true as const };
    const { license, name } = got as { license: string; name: string };

    const patch = await licensePatch(card, license, name, card.email || userEmail);
    const { error } = await supabase.from("agency_members").update(patch).eq("id", memberId);
    if (error) return { error: "db_error" as const, detail: error.message };
    return { ok: true as const };
  }

  /** שם המשרד למסך הפתיחה — מי שנוחת/ת בו צריך/ה לדעת לאן הוזמן/ה. */
  async function agencyNameOf(memberId: string) {
    const { data: m } = await supabase
      .from("agency_members").select("agency_id").eq("id", memberId).maybeSingle();
    if (!m?.agency_id) return "";
    const { data: a } = await supabase
      .from("agencies").select("name").eq("id", m.agency_id).maybeSingle();
    return a?.name || "";
  }

  /**
   * התשובה של `fillMissingProfile` כמענה HTTP. נקודה אחת לשני מסלולי
   * הזיהוי, כדי שלא ייווצר הבדל בין מי שהגיע/ה עם קישור למי שנקלט/ה
   * בהתאמת אימייל.
   */
  async function profileGateResponse(memberId: string, via: string) {
    const prep = await fillMissingProfile(memberId);
    if ("ok" in prep) return null;
    if ("needs" in prep) {
      return json({
        status: "needs_license",
        via,
        agency_name: await agencyNameOf(memberId),
        display_name: prep.needs.display_name,
      });
    }
    if ("taken" in prep) return json({ error: "license_in_use" }, 409);
    if ("invalid" in prep) return json({ error: prep.invalid }, 400);
    return json({ error: prep.error, detail: (prep as any).detail }, 500);
  }

  /** השיוך עצמו. נקודה אחת, כדי ששלושת המסלולים לא יתפצלו בהתנהגות. */
  async function bind(memberId: string, opts: { inviteId?: string } = {}) {
    // השער קודם לכתיבה: כרטיס חסום לא מקבל user_id, ולכן הכניסה הבאה תראה
    // בדיוק את אותו מסך ולא "כבר משויך/ת".
    const blocked = await licenseGate(memberId);
    if (blocked) return { blocked };

    const patch: Record<string, unknown> = { user_id: user.id };
    // יישור האימייל לכתובת הכניסה — אחרת הכרטיס נשאר עם הכתובת השגויה
    // וההתאמה האוטומטית לא תעבוד גם בפעם הבאה.
    if (userEmail) patch.email = userEmail;

    const { data: bound, error: bindErr } = await supabase
      .from("agency_members").update(patch).eq("id", memberId)
      .select("id, slug, agency_id, display_name").single();

    if (bindErr) {
      // ‏one_agency_per_user: החשבון כבר משויך לכרטיס אחר.
      if ((bindErr as any).code === "23505") return { error: "already_member" as const };
      return { error: "db_error" as const, detail: bindErr.message };
    }

    if (opts.inviteId) {
      await supabase.from("agency_invitations")
        .update({ status: "accepted", accepted_at: new Date().toISOString(), accepted_by: user.id })
        .eq("id", opts.inviteId);
    }
    // כל הזמנה אחרת שממתינה לאותו כרטיס כבר מיותרת
    await supabase.from("agency_invitations")
      .update({ status: "accepted", accepted_at: new Date().toISOString(), accepted_by: user.id })
      .eq("member_id", memberId).eq("status", "pending");
    // **וגם בקשות שיוך שממתינות לכרטיס** (למשל מי שפתח/ה את הקישור בכתובת
    // אחרת): המוזמן/ת עצמו/ה כבר בפנים, ואישור מאוחר של בקשה כזו היה מנתק
    // אותו/ה. ‏`decided_by` ריק = נסגרה מעצמה, לא דחייה של מנהל/ת.
    await supabase.from("agency_member_claims")
      .update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: null })
      .eq("member_id", memberId).eq("status", "pending");

    return { member: bound };
  }

  /**
   * הזמנה שאושרה (‏classifyInvite → bind) - לקישור ולכניסה מהנייד. מספר הרישיון
   * (ואם חסר - גם השם) לפני השיוך, ולא אחריו: כרטיס שקיבל `user_id` הוא כרטיס
   * שנכנס/ה אליו, ואין טעם לבקש רישיון ממי שכבר בפנים.
   */
  async function bindInvite(v: { member_id: string; invite_id: string }, via: "invite" | "phone_signin") {
    const gate = await profileGateResponse(v.member_id, via);
    if (gate) return gate;
    const res = await bind(v.member_id, { inviteId: v.invite_id });
    if ("blocked" in res) return json(res.blocked, 403);
    if ("error" in res) return json({ status: "error", error: res.error, detail: (res as any).detail }, 409);
    const promo = await joined(v.member_id);
    return json({ status: "joined", via, member_slug: res.member!.slug, promo });
  }

  /**
   * בקשת שיוך של החשבון הזה לכרטיס - לשני הפתחים (‏claim, וקישור בכתובת אחרת).
   * ‏`via` נשמר על הבקשה, כדי שהמנהל/ת והמבקש/ת יראו מאיזה פתח היא באה גם
   * בטעינה הבאה, ולא לפי ניחוש ממצב הכרטיס.
   */
  async function openClaim(c: {
    member_id: string; agency_id: string; license: string; name?: string | null; via: ClaimVia;
  }) {
    const row = {
      member_id: c.member_id,
      agency_id: c.agency_id,
      user_id: user.id,
      claim_email: userEmail,
      claim_name: c.name || user.user_metadata?.full_name || null,
      license_number: c.license,
    };
    const res = await supabase.from("agency_member_claims").insert({ ...row, via: c.via }).select("id").single();
    // הפונקציה עשויה לעלות לפני המיגרציה שמוסיפה את `via` (‏20280429090000):
    // ‏PGRST204 = עמודה שאינה בסכימה. אז הבקשה נפתחת בלעדיה, כמו קודם.
    if ((res.error as any)?.code === "PGRST204") {
      return supabase.from("agency_member_claims").insert(row).select("id").single();
    }
    return res;
  }

  /**
   * אישור בקשת שיוך - נקודה אחת לשני המאשרים: מנהל/ת המשרד (‏decide), והנייד
   * שבכרטיס הממתין (‏approveByPhone). מחזירה תשובת שגיאה, או null כשהשיוך נעשה.
   *
   * **הבקשה נתפסת קודם**, בעדכון מותנה מ-pending ל-approved: מנהל/ת שמאשר/ת
   * באותו רגע שהנייד מאשר היה מריץ את השיוך פעמיים (‏joined - ההטבה וההודעה
   * למנהל/ת הפלטפורמה - פעמיים). כשל בשיוך מחזיר אותה ל-pending.
   * ‏decidedBy ריק = אושר מהנייד (השורה ב-claim_phone_verifications).
   */
  async function approveClaim(claim: {
    id: string; member_id: string; user_id: string; claim_email: string;
    claim_name: string | null; license_number: string;
  }, decidedBy: string | null): Promise<Response | null> {
    const { data: mine } = await supabase
      .from("agency_member_claims")
      .update({ status: "approved", decided_at: new Date().toISOString(), decided_by: decidedBy })
      .eq("id", claim.id).eq("status", "pending").select("id").maybeSingle();
    if (!mine) return json({ error: "claim_already_decided" }, 409);
    const failed = await bindClaim(claim, { pendingCardOnly: decidedBy === null });
    if (failed) {
      await supabase.from("agency_member_claims")
        .update({ status: "pending", decided_at: null, decided_by: null }).eq("id", claim.id);
    }
    return failed;
  }

  async function bindClaim(claim: {
    id: string; member_id: string; user_id: string; claim_email: string;
    claim_name: string | null; license_number: string;
  }, { pendingCardOnly = false } = {}): Promise<Response | null> {
    // המסלול הזה משייך בעצמו ואינו עובר דרך bind, ולכן הוא צריך את השער
    // במפורש. בלעדיו אישור של מנהל/ת משרד היה הדלת האחורית שעוקפת את
    // בדיקת הרישיון — והיא הדלת שהכי קל להגיע אליה.
    // בקשה שנפתחה מקישור הזמנה בכתובת אחרת (שלב 3א ב-resolve) מצביעה על
    // כרטיס שעוד אין עליו רישיון. המספר שבבקשה נבדק מול הרשם **לפי כתובת
    // המבקש/ת**, ונכתב **באותו update** עם user_id: אם השיוך נכשל, הכרטיס
    // לא נשאר עם רישיון של מי שלא שויך/ה. כרטיס שיש עליו רישיון מאושר רק
    // לבקשה עם אותו מספר.
    const { data: card } = await supabase
      .from("agency_members").select("display_name, license_number")
      .eq("id", claim.member_id).maybeSingle();
    if (!card) return json({ error: "member_not_found" }, 404);

    let patchLicense: Record<string, unknown> = {};
    if (!card.license_number) {
      const got = await resolveLicense(
        claim.member_id, { license: claim.license_number, name: claim.claim_name }, [claim.claim_email],
      );
      if ("taken" in got) return json({ error: "license_in_use" }, 409);
      if ("invalid" in got || "needs" in got) return json({ error: "invalid_license" }, 400);
      patchLicense = await licensePatch(card, got.license!, got.name || "", claim.claim_email);
    } else {
      if (normLicense(card.license_number) !== normLicense(claim.license_number)) {
        return json({ error: "license_mismatch" }, 409);
      }
      const blocked = await licenseGate(claim.member_id);
      if (blocked) return json(blocked, 403);
    }

    // ניתוק החשבון הישן ושיוך החדש. זה בדיוק התיקון של "הכרטיס קשור
    // לחשבון שאיש לא ייכנס אליו" — ובלעדיו התיקון היחיד הוא ידני, במסד.
    // אישור מהנייד (pendingCardOnly) משייך רק כרטיס שעדיין ממתין, **בעדכון
    // עצמו**: בין הלחיצה בוואטסאפ לשיוך מנהל/ת יכול/ה לשחרר את הכרטיס או לחבר
    // אליו חשבון אחר, והנייד אינו הוכחה מול כרטיס מחובר. אישור מנהל/ת מחליף
    // גם חשבון ישן, וזו כוונתו.
    let upd = supabase
      .from("agency_members")
      .update({ ...patchLicense, user_id: claim.user_id, email: claim.claim_email })
      .eq("id", claim.member_id);
    if (pendingCardOnly) upd = upd.is("user_id", null).is("released_at", null);
    const { data: updated, error: updErr } = await upd.select("id");
    if (updErr) {
      if ((updErr as any).code === "23505") return json({ error: "already_member" }, 409);
      return json({ error: "db_error", detail: updErr.message }, 500);
    }
    if (!updated?.length) return json({ error: "card_not_pending" }, 409);
    await supabase.from("agency_invitations")
      .update({ status: "accepted", accepted_at: new Date().toISOString(), accepted_by: claim.user_id })
      .eq("member_id", claim.member_id).eq("status", "pending");
    // שאר הבקשות לאותו כרטיס נסגרות, כמו ב-bind: קישור שהועבר יכול לפתוח
    // כמה, ואישור מאוחר של אחת מהן היה מנתק את מי שאושר/ה עכשיו.
    await supabase.from("agency_member_claims")
      .update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: null })
      .eq("member_id", claim.member_id).eq("status", "pending").neq("id", claim.id);
    // אישור בקשת שיוך הוא הצטרפות לכל דבר, ולכן גם כאן ההטבה מוענקת
    // וההתראה יוצאת.
    await joined(claim.member_id);
    return null;
  }

  /**
   * רמז לנייד שבכרטיס, כשבקשת השיוך אליו יכולה להיות מאושרת מהנייד
   * (‏claim_phone_start). רק כרטיס ממתין: בכרטיס מחובר, מנהל/ת יכול/ה לשנות את
   * הנייד, ולכן הוא אינו הוכחה. ‏null = אין דרך כזו, והמסך מציג רק "ממתין".
   */
  async function claimPhoneHint(memberId: string, via: string | null | undefined): Promise<string | null> {
    // רק בקשה שנפתחה מקישור הזמנה: מי שהחזיק/ה בקישור כבר ראה/תה את שם
    // המוזמן/ת ורמז למייל. בבקשה לפי מספר רישיון - שהוא ציבורי - הרמז היה
    // חושף חלק מנייד של אדם אחר לכל מי שמקליד/ה מספר.
    if (via !== "invite_mismatch") return null;
    const { data: card } = await supabase
      .from("agency_members").select("user_id, released_at, phone_e164")
      .eq("id", memberId).maybeSingle();
    if (!card || card.user_id || card.released_at || !card.phone_e164) return null;
    return phoneMask(card.phone_e164);
  }

  /**
   * בקשה שהנייד כבר אישר ("כן, זה אני") - השיוך עצמו. נקרא גם מ-resolve וגם
   * מ-claim_phone_status, כדי שאישור לא יאבד כשהדף רוענן או נסגר בינתיים:
   * הכניסה הבאה משייכת. ‏null = אין אישור שמחכה.
   */
  async function approveByPhone(claim: {
    id: string; member_id: string; user_id: string; claim_email: string;
    claim_name: string | null; license_number: string;
  }): Promise<{ joined: Response } | { failed: Response } | null> {
    const { data: row } = await supabase
      .from("claim_phone_verifications").select("id")
      .eq("claim_id", claim.id).not("confirmed_at", "is", null).is("used_at", null)
      .order("confirmed_at", { ascending: false }).limit(1).maybeSingle();
    if (!row) return null;
    // נעילה בעדכון: שתי קריאות מקבילות (שתי לשוניות) לא משייכות פעמיים.
    const { data: taken } = await supabase
      .from("claim_phone_verifications").update({ used_at: new Date().toISOString() })
      .eq("id", row.id).is("used_at", null).select("id").maybeSingle();
    if (!taken) return null;

    const failed = await approveClaim(claim, null);
    if (failed) {
      // השיוך לא נעשה (למשל רישיון שנחסם): השורה חוזרת, כדי שכניסה אחרי
      // תיקון תשייך בלי הודעה חדשה מהנייד.
      await supabase.from("claim_phone_verifications").update({ used_at: null }).eq("id", row.id);
      return { failed };
    }
    return { joined: json({ status: "joined", via: "phone" }) };
  }

  try {
    // =====================================================================
    // resolve — מה המערכת יודעת עלי, ומה עכשיו
    // =====================================================================
    if (action === "resolve") {
      const { data: mine } = await supabase
        .from("agency_members").select("id, slug, agency_id").eq("user_id", user.id).maybeSingle();
      if (mine) return json({ status: "member", member_slug: mine.slug });

      // --- 1. אסימון הזמנה ---
      // **קישור שלא תפס אינו סוף הבירור.** עד 12.2026 כל כשל כאן החזיר
      // `invite_invalid` מיד, ולכן מי שנכנס/ה דרך קישור שפג **עם אותה כתובת
      // שעל הכרטיס** לא הגיע/ה להתאמת האימייל שהייתה משייכת אותו/ה. עכשיו
      // הכשל נשמר בצד, הבירור ממשיך, והוא מוחזר רק אם שום דרך אחרת לא תפסה.
      //
      // ‏`card_waiting`: הכרטיס שהקישור הצביע עליו עדיין ממתין במשרד (קישור
      // שפג, או ישן אחרי "שליחה חוזרת"). זה מה שמוריד ב-CRM את "אני פותח/ת
      // משרד חדש" - ולא עצם הכשל: הזמנה שבוטלה מוחקת את הכרטיס, ומי שבוטלה
      // לו/ה ההזמנה רשאי/ת לפתוח משרד.
      // ‏`mismatch` - קישור תקף שנפתח בכתובת אחרת מזו שאליה נשלח: לא משייכים,
      // ובסוף הבירור נפתחת בקשת שיוך למנהל/ת (שלב 3א).
      let verdict: InviteVerdict | null = null;
      let cardLicense: string | null = null;

      // --- 0. נכנסו עכשיו עם הנייד לכרטיס ממתין ---
      // הנייד שבכרטיס שלח "כניסה ל-CRM" ולחץ "זה אני", והחשבון הזה הוא שנפתח
      // מהכניסה ההיא (‏phone_signin_join_target, שעה אחורה). ההחלטה עצמה ב-
      // classifyInvite, עם ההוכחה מהנייד במקום השוואת הכתובת - אותן בדיקות
      // הזמנה, אותו שער רישיון ואותו bind. בלי קישור: הכניסה עצמה מצאה את הכרטיס.
      // רק לחשבון בכתובת פנימית: רק כזה נוצר בכניסה מהנייד למוזמן/ת, וכך כל
      // שאר הכניסות לא משלמות על הקריאה.
      if (phoneAccount) {
        const { data: ptRow, error: ptErr } = await supabase
          .rpc("phone_signin_join_target", { p_user_id: user.id }).maybeSingle();
        if (ptErr) console.error("phone_signin_join_target failed", ptErr.message);
        const phoneTarget = ptRow as { member_id: string; invite_id: string } | null;
        if (phoneTarget) {
          const [{ data: invite }, { data: member }] = await Promise.all([
            supabase.from("agency_invitations")
              .select("id, agency_id, member_id, contact, status, expires_at")
              .eq("id", phoneTarget.invite_id).maybeSingle(),
            supabase.from("agency_members")
              .select("id, agency_id, user_id, released_at").eq("id", phoneTarget.member_id).maybeSingle(),
          ]);
          const v = classifyInvite(invite, member, userEmail, new Date(), phoneTarget.member_id);
          if (v.kind === "bind") return await bindInvite(v, "phone_signin");
        }
      }

      const token = String(body?.token || "").trim();
      if (token) {
        // ‏**חיפוש לפי hash בלבד** - במסד אין אסימון גלוי (‏_shared/invite-token.ts).
        const { data: invite } = await supabase
          .from("agency_invitations")
          .select("id, agency_id, member_id, contact, status, expires_at, opened_at")
          .eq("token_hash", await hashInviteToken(token)).maybeSingle();

        // "נפתח" בלוח ההזמנות (‏20280518090000). בדרך כלל agency_invite_preview
        // רושמת אותו במסך הכניסה, אבל מי שכבר מחובר/ת מגיע/ה לכאן בלי המסך הזה -
        // ודווקא זה המקרה של כניסה בכתובת אחרת, שהלוח צריך להראות.
        if (invite && !invite.opened_at && invite.status === "pending") {
          await supabase.from("agency_invitations").update({ opened_at: new Date().toISOString() })
            .eq("id", invite.id).is("opened_at", null);
        }

        const { data: member } = invite?.member_id
          ? await supabase.from("agency_members")
              .select("id, agency_id, user_id, released_at, license_number").eq("id", invite.member_id).maybeSingle()
          : { data: null };

        verdict = classifyInvite(invite, member, userEmail);
        cardLicense = member?.license_number || null;
        if (verdict.kind === "bind") return await bindInvite(verdict, "invite");
      }

      // --- 2. התאמת אימייל ---
      if (userEmail) {
        // ‏ilike הוא תבנית (`_` ו-`%` הם תווים כלליים), ולכן צמצום במסד והשוואה
        // מדויקת כאן. בלי זה `a_b@` היה משויך לכרטיס של `axb@` - ולנכסים שלו.
        const { data: candidates } = await supabase
          .from("agency_members").select("id, slug, email")
          .is("user_id", null).ilike("email", ilikeNarrow(userEmail)).limit(20);
        const matches = sameEmailRows(candidates, userEmail).slice(0, 2);

        // יותר מהתאמה אחת = לא ברור לאיזה כרטיס, ולכן לא משייכים בשקט.
        if (matches && matches.length === 1) {
          const gate = await profileGateResponse(matches[0].id, "email");
          if (gate) return gate;

          const res = await bind(matches[0].id);
          // חסימת רישיון אינה "לא הצלחנו לשייך" ואסור לה ליפול בשקט למסך
          // הבא: הכרטיס נמצא, הכתובת תואמת, ומה שעוצר הוא הרישיון. בלי
          // ההחזרה הזו הסוכן/ת היה/תה מקבל/ת "עדיין לא פתחת משרד" ולא מבין/ה
          // למה.
          if ("blocked" in res) return json(res.blocked, 403);
          if (!("error" in res)) {
            const promo = await joined(matches[0].id);
            return json({ status: "joined", via: "email", member_slug: res.member!.slug, promo });
          }
        }
      }

      // --- 3. בקשת שיוך שכבר הוגשה וממתינה ---
      const { data: claim } = await supabase
        // ‏`*` ולא רשימת עמודות: `via` אולי עוד לא קיים (המיגרציה רצה אחרי הפונקציה).
        .from("agency_member_claims").select("*")
        .eq("user_id", user.id).eq("status", "pending").maybeSingle();
      if (claim) {
        // אישור מהנייד שלא הושלם (הדף נסגר) משייך כאן. כשל בשיוך עצמו אינו
        // מחליף את מסך הבקשה הממתינה: משם יש "ביטול" ובדיקה חוזרת.
        const byPhone = await approveByPhone(claim);
        if (byPhone && "joined" in byPhone) return byPhone.joined;
        if (byPhone) console.warn("phone approval bind failed", claim.id, byPhone.failed.status);
        const [{ data: agency }, phone_hint] = await Promise.all([
          supabase.from("agencies").select("name").eq("id", claim.agency_id).maybeSingle(),
          claimPhoneHint(claim.member_id, claim.via),
        ]);
        return json({
          status: "claim_pending", via: claim.via || undefined, claim_id: claim.id, agency_name: agency?.name || "",
          phone_hint,
        });
      }

      // --- 3א. קישור תקף, כתובת אחרת: בקשת שיוך במקום שיוך ---
      // **ההזמנה נשלחה לכתובת מסוימת, והיא מה שמוכיח זהות.** הקישור עצמו עובר
      // בוואטסאפ, בהעברה ובצילום מסך, ולכן לבדו אינו משייך. מנהל/ת המשרד
      // מאשר/ת ב-decide, כמו כל בקשת שיוך. הבקשה צריכה מספר רישיון (העמודה
      // חובה, וזה מה שהמנהל/ת מזהה לפיו), ולכן קודם מסך הרישיון - **בלי לכתוב
      // דבר על הכרטיס**: מי שעוד לא אושר/ה אינו/ה כותב/ת על כרטיס של אחר/ת.
      if (verdict?.kind === "mismatch") {
        const { member_id, agency_id } = verdict;
        // ‏claim_email חובה בטבלה, והיא מה שהמנהל/ת רואה מול הכתובת שהוזמנה.
        // החשבון בלי מייל: מוצג כקישור שלא תפס, עם הסבר ובלי "פתיחת משרד".
        if (!userEmail) return json({ status: "invite_invalid", reason: "email_required", card_waiting: true });
        const [{ data: rejected }, got, agency_name] = await Promise.all([
          // מנהל/ת שכבר דחה/תה את החשבון הזה לכרטיס הזה - לא בקשה חדשה בכל כניסה.
          // ‏`cancel_claim` (ביטול עצמי) רושם decided_by = החשבון עצמו, וסגירה
          // אוטומטית ב-bind רושמת null - ‏`neq` מוציא את שניהם.
          supabase.from("agency_member_claims").select("id")
            .eq("user_id", user.id).eq("member_id", member_id).eq("status", "rejected")
            .neq("decided_by", user.id)
            .limit(1).maybeSingle(),
          // ערעור רק לפי הכתובת של מי שנכנס/ה - לא לפי זו שעל הכרטיס, שהיא של המוזמן/ת.
          resolveLicense(member_id, { license: body?.license_number, name: body?.display_name }, [userEmail]),
          agencyName(supabase, agency_id),
        ]);
        if (rejected) return json({ status: "invite_invalid", reason: "mismatch_rejected", card_waiting: false });
        if ("needs" in got) {
          // השם הוא של המבקש/ת (מ-Google), לא זה שעל הכרטיס - שהוא של המוזמן/ת.
          // בלי שם, ה-CRM שואל עליו: המנהל/ת מזהה את הבקשה לפיו, ו-decide כותב אותו
          // על הכרטיס.
          return json({
            status: "needs_license", via: "invite_mismatch", agency_name: agency_name || "",
            display_name: user.user_metadata?.full_name || "",
          });
        }
        if ("invalid" in got) return json({ error: got.invalid }, 400);
        if ("taken" in got) return json({ error: "license_in_use" }, 409);
        // כרטיס שכבר יש עליו רישיון: הבקשה רק עם אותו מספר. אחרת המנהל/ת היה/תה
        // מאשר/ת חשבון לכרטיס שהרישיון שעליו אינו של מי שביקש/ה.
        if (cardLicense && normLicense(cardLicense) !== got.license) {
          return json({ error: "license_mismatch" }, 409);
        }

        const { data: created, error: insErr } = await openClaim({
          member_id, agency_id, license: got.license!, name: got.name, via: "invite_mismatch",
        });
        let claimId = created?.id || null;
        if (insErr) {
          // ‏23505 = כבר יש לחשבון בקשה ממתינה (לחיצה כפולה). רק אם היא באמת
          // קיימת עונים "ממתין"; אחרת זו שגיאה, ולא מסך המתנה לבקשה שאין.
          const { data: existing } = (insErr as any).code === "23505"
            ? await supabase.from("agency_member_claims").select("id")
                .eq("user_id", user.id).eq("status", "pending").maybeSingle()
            : { data: null };
          if (!existing) return json({ error: "db_error", detail: insErr.message }, 500);
          claimId = existing.id;
        }
        return json({
          status: "claim_pending", via: "invite_mismatch", claim_id: claimId, agency_name: agency_name || "",
          phone_hint: await claimPhoneHint(member_id, "invite_mismatch"),
        });
      }

      // הקישור לא תפס וגם שום דבר אחר לא. ‏claim_pending קודם: מי שכבר ביקש/ה
      // שיוך מחכה לאישור, לא לקישור חדש.
      if (verdict?.kind === "invalid") {
        return json({ status: "invite_invalid", reason: verdict.reason, card_waiting: verdict.card_waiting });
      }

      // --- 4. ערעור רישיון שנשלח מהכתובת הזו ---
      // מי שנחסם/ה בפתיחת משרד לא קיבל/ה כלום — לא משרד ולא כרטיס — ולכן
      // בלי הבדיקה הזו הכניסה הבאה הייתה "none", כלומר מסך "מי את/ה?" עם
      // "אני פותח/ת משרד חדש", כאילו הערעור מעולם לא נשלח.
      const appeal = await appealForEmail(supabase, [userEmail]);
      if (appeal?.status === "pending") {
        return json({
          status: "appeal_pending",
          license_number: appeal.license_number,
          detail: APPEAL_PENDING_MESSAGE,
        });
      }
      if (appeal?.status === "approved") {
        // אושר — ממשיכים לפתיחת המשרד עם מה שכבר נמסר בערעור.
        return json({
          status: "none",
          appeal: {
            license_number: appeal.license_number,
            name: appeal.applicant_name || "",
            source: appeal.source || "",
          },
        });
      }

      return json({ status: "none" });
    }

    // =====================================================================
    // claim — "יש לי כרטיס במשרד, זה מספר הרישיון שלי"
    // =====================================================================
    if (action === "claim") {
      // בקשת שיוך נושאת את המייל של המבקש/ת (המנהל/ת מזהה לפיו, ו-bindClaim כותב אותו
      // על הכרטיס). חשבון בכתובת פנימית (כניסה מהנייד) - בלי מייל, ולכן לא בקשה:
      // אחרת האישור היה מוחק מהכרטיס את הכתובת שהמנהל/ת הזין/ה.
      if (!userEmail) return json({ error: "email_required" }, 400);
      const license = normLicense(body?.license_number);
      if (!license) return json({ error: "missing_fields", required: ["license_number"] }, 400);

      const { data: mine } = await supabase
        .from("agency_members").select("id").eq("user_id", user.id).maybeSingle();
      if (mine) return json({ error: "already_member" }, 409);

      // העמודות מוגבלות לאלה שאין בהן מידע רגיש.
      const found = await cardsWithLicense(supabase, license, "agency_id, display_name, user_id, active, role");

      if (found.length !== 1) return json({ error: "license_not_found" }, 404);
      const target = found[0] as any;
      if (target.user_id === user.id) return json({ error: "already_member" }, 409);

      // השער כאן הוא **מוקדם**, לא נוסף: ‏decide יבדוק שוב לפני השיוך עצמו.
      // הנקודה היא לא להשאיר אדם ממתין לאישור מנהל/ת שממילא ייחסם אחריו —
      // ולתת לו/ה את מסלול הערעור עכשיו, כשהוא/היא מול המסך.
      const blocked = await licenseGate(target.id);
      if (blocked) return json(blocked, 403);

      const methods = await soleManagerLogin(supabase, target);
      if (methods) {
        return json({ error: "sole_manager", agency_name: await agencyName(supabase, target.agency_id), methods }, 409);
      }

      const { error: insErr } = await openClaim({ member_id: target.id, agency_id: target.agency_id, license, via: "license" });
      if (insErr) {
        if ((insErr as any).code === "23505") return json({ error: "claim_already_pending" }, 409);
        return json({ error: "db_error", detail: insErr.message }, 500);
      }

      // שם המשרד הוא כל מה שמוחזר. הוא מאשר לסוכן/ת שהגיע/ה למקום הנכון,
      // בלי לחשוף פרטי אדם אחר על סמך מספר רישיון בלבד.
      const { data: agency } = await supabase
        .from("agencies").select("name").eq("id", target.agency_id).maybeSingle();
      return json({ success: true, agency_name: agency?.name || "" });
    }

    // =====================================================================
    // cancel_claim — ביטול בקשה שהוגשה בטעות (למשל מספר רישיון שגוי)
    // =====================================================================
    if (action === "cancel_claim") {
      const { error } = await supabase
        .from("agency_member_claims")
        .update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: user.id })
        .eq("user_id", user.id).eq("status", "pending");
      if (error) return json({ error: "db_error", detail: error.message }, 500);
      return json({ success: true });
    }

    // =====================================================================
    // claim_phone_start — אישור הבקשה מהנייד שבכרטיס, במקום לחכות למנהל/ת
    //
    // הקוד נשלח מהנייד ("אישור הצטרפות 482193"), ה-webhook בודק את ה-from מול
    // הכרטיס ושואל בכפתור אם החשבון הוא של השולח/ת. המיגרציה
    // ‏20280516090000_claim_phone_verify.sql, ‏docs/agent-invitations.md.
    // =====================================================================
    if (action === "claim_phone_start") {
      const { data: claim } = await supabase
        .from("agency_member_claims").select("*")
        .eq("user_id", user.id).eq("status", "pending").maybeSingle();
      if (!claim) return json({ error: "no_claim" }, 404);
      const now = Date.now();
      const [phone_hint, { data: open }, { count }] = await Promise.all([
        claimPhoneHint(claim.member_id, claim.via),
        // קוד שעוד בתוקף חוזר כמו שהוא: המסך נטען מחדש בכל כניסה, וכל טעינה
        // הייתה מבטלת את ההודעה שכבר בדרך ושורפת את התקרה. קוד שכבר נשלח
        // ממנו הודעה נשאר עד סוף חלון הכפתור, כדי ש"כן" עליו לא ייפול.
        supabase.from("claim_phone_verifications").select("nonce, requested_at, messaged_at")
          .eq("claim_id", claim.id).is("confirmed_at", null).is("denied_at", null)
          .gt("requested_at", new Date(now - CLAIM_PHONE_TAP_MS).toISOString())
          .order("requested_at", { ascending: false }).limit(1).maybeSingle(),
        // חמש בקשות בשעה: מספיק לטעות ולנסות שוב, ולא לסריקת קודים.
        supabase.from("claim_phone_verifications").select("id", { count: "exact", head: true })
          .eq("claim_id", claim.id).gt("requested_at", new Date(now - 3_600_000).toISOString()),
      ]);
      if (!phone_hint) return json({ error: "no_phone" }, 409);
      const openLeft = open
        ? (open.messaged_at ? CLAIM_PHONE_TAP_MS : CLAIM_PHONE_MSG_MS) - (now - new Date(open.requested_at).getTime())
        : 0;
      if (open && openLeft > 60_000) return json({ nonce: open.nonce });
      if ((count ?? 0) >= CLAIM_PHONE_MAX_PER_HOUR) return json({ error: "rate_limited" }, 429);

      const nonce = newOtpCode();
      const { error: insErr } = await supabase.from("claim_phone_verifications").insert({
        claim_id: claim.id, member_id: claim.member_id, user_id: user.id, nonce,
      });
      if (insErr) return json({ error: "db_error", detail: insErr.message }, 500);
      return json({ nonce });
    }

    // =====================================================================
    // claim_phone_status — הדפדפן בודק אם הנייד אישר, ואם כן משייך
    //
    // השיוך ב-approveByPhone, שגם resolve קורא לה: אותו approveClaim של
    // המנהל/ת (רישיון, ההטבה, ההתראה), ולא עותק שני ב-webhook.
    // =====================================================================
    if (action === "claim_phone_status") {
      // קודם אישור שמחכה לשיוך, מכל קוד של הבקשה - לא רק מהאחרון: "כן" על
      // הודעה ישנה יכול להגיע אחרי שהמסך ביקש קוד חדש.
      const { data: claim } = await supabase
        .from("agency_member_claims")
        .select("id, member_id, user_id, claim_email, claim_name, license_number")
        .eq("user_id", user.id).eq("status", "pending").maybeSingle();
      if (claim) {
        const byPhone = await approveByPhone(claim);
        if (byPhone) return "joined" in byPhone ? byPhone.joined : byPhone.failed;
      }
      const { data: row } = await supabase
        .from("claim_phone_verifications")
        .select("requested_at, messaged_at, confirmed_at, denied_at")
        .eq("user_id", user.id).order("requested_at", { ascending: false }).limit(1).maybeSingle();
      if (!row) return json({ status: "none" });
      if (row.denied_at) return json({ status: "denied" });
      if (row.confirmed_at) {
        // אושר, ואין בקשה ממתינה: לשונית אחרת כבר שייכה, או שהבקשה נסגרה. לא
        // "waiting" עד שהבדיקה מתייאשת - תשובה סופית.
        const { data: mine } = await supabase
          .from("agency_members").select("id").eq("user_id", user.id).maybeSingle();
        return json({ status: mine ? "joined" : "closed" });
      }
      const age = Date.now() - new Date(row.requested_at).getTime();
      const expired = age > (row.messaged_at ? CLAIM_PHONE_TAP_MS : CLAIM_PHONE_MSG_MS);
      return json({ status: expired ? "expired" : "waiting", messaged: !!row.messaged_at });
    }

    // =====================================================================
    // decide — מנהל/ת מאשר/ת או דוחה בקשת שיוך
    // =====================================================================
    if (action === "decide") {
      const claimId = String(body?.claim_id || "");
      const decision = body?.decision === "approve" ? "approved" : body?.decision === "reject" ? "rejected" : null;
      if (!claimId || !decision) {
        return json({ error: "missing_fields", required: ["claim_id", "decision"] }, 400);
      }

      const { data: caller } = await supabase
        .from("agency_members").select("id, agency_id, role, active").eq("user_id", user.id).maybeSingle();
      if (!caller || !caller.active || caller.role !== "manager") return json({ error: "managers_only" }, 403);

      const { data: claim } = await supabase
        .from("agency_member_claims")
        .select("id, member_id, agency_id, user_id, claim_email, claim_name, license_number, status")
        .eq("id", claimId).maybeSingle();
      if (!claim || claim.agency_id !== caller.agency_id) return json({ error: "claim_not_found" }, 404);
      if (claim.status !== "pending") return json({ error: "claim_already_decided" }, 409);

      if (decision === "approved") {
        const failed = await approveClaim(claim, caller.id);
        if (failed) return failed;
      } else {
        const { error: decErr } = await supabase
          .from("agency_member_claims")
          .update({ status: decision, decided_at: new Date().toISOString(), decided_by: caller.id })
          .eq("id", claimId).eq("status", "pending");
        if (decErr) return json({ error: "db_error", detail: decErr.message }, 500);
      }

      return json({ success: true, decision });
    }

    // =====================================================================
    // set_tier — הסוכן/ת בוחר/ת מסלול לעצמו/ה
    //
    // שלוש תשובות אפשריות, וההבדל ביניהן הוא מה שמונע חלוקת מסלולים
    // בתשלום בלחיצה:
    //
    //   applied   — המסלול נכנס לתוקף עכשיו. זה המצב ל-Pay&GO (אין מה
    //               לגבות) ולאישור הטבת ההשקה (הוענקה כבר בשרת).
    //   requested — מסלול בתשלום מחוץ לתקופת ההטבה. **המסלול לא משתנה**:
    //               נרשמת בקשה, נשלח מייל להנהלה, והשדרוג בפועל נעשה אחרי
    //               הסדרת התשלום. כל עוד אין מנוע מנויים, כל התנהגות אחרת
    //               כאן פירושה Elite חינם למי שלוחץ/ת.
    //   promo_locked — ניסיון לבחור מסלול אחר בזמן ההטבה. בתקופת ההשקה
    //               כולם על Elite; אין מה לרדת ממנו כשהוא חינם.
    // =====================================================================
    if (action === "set_tier") {
      const tier = String(body?.tier || "") as Tier;
      if (!TIERS.includes(tier)) return json({ error: "invalid_tier", allowed: TIERS }, 400);

      const { data: me } = await supabase
        .from("agency_members")
        // ‏pending_tier_change נטען כאן ולא רק נכתב: בלעדיו הבדיקה שמתחת
        // ("בקשה זהה כבר פתוחה") משווה מול undefined, לעולם אינה מתקיימת, וכל
        // לחיצה חוזרת שולחת מייל נוסף להנהלה על אותה בקשה בדיוק.
        .select("id, agency_id, display_name, email, tier, tier_source, pending_tier_change, promo_tier, promo_ends_at, promo_ended_at, active, released_at")
        .eq("user_id", user.id).maybeSingle();
      if (!me) return json({ error: "no_matching_agent_profile" }, 403);
      if (!me.active || me.released_at) return json({ error: "member_inactive" }, 403);

      // =====================================================================
      // הנעילה: בשלב הזה מסלול אינו משתנה מהדפדפן, בכלל
      //
      // ‏set_tier החילה ירידה ל-Pay&GO **מיד** — וזו לחיצה אחת בדף המסלולים,
      // שחוזרת ל-CRM כ-`?tier=free` ונצרכת בטעינת הדשבורד בלי שאלה. כך ירד
      // חשבון מ-Elite ל-Pay&GO בטעות, והירידה גוררת גם מחיקה חד-כיוונית של
      // מספרי טלפון מהתיאורים ומהביו (`paygo_text_rules_apply`): נזק שחזרה
      // למסלול אינה מתקנת.
      //
      // מה שעדיין מותר הוא **אישור המסלול הקיים** — אותה חתימת "ראיתי"
      // שהשער מבקש בכניסה הראשונה, ובכלל זה אישור הטבת ההשקה. היא אינה
      // משנה מסלול, ובלעדיה סוכן/ת חדש/ה נתקע/ת בשער.
      //
      // **מה בדיוק נחסם:** כל בקשה שהייתה נכנסת לתוקף מיד — כלומר מעבר
      // ל-Pay&GO, שהוא היחיד שהוחל בלחיצה. מסלול בתשלום ממילא אינו משנה
      // כלום אלא רושם בקשה שההנהלה מאשרת במסך ניהול המנויים, וזו גם הדרך
      // לתקן מסלול שהשתנה בטעות — ולכן היא נשארת פתוחה. התוצאה: **אף
      // מסלול אינו משתנה מהדפדפן**, ובכל שינוי יש אדם שמאשר ושורת יומן.
      //
      // הפתיחה תהיה כאן, כשיהיה מנוע מנויים: `TIER_SWITCH_OPEN = true`,
      // ובצד התצוגה `SWITCH.open` ב-`assets/tiers.js`.
      // =====================================================================
      const TIER_SWITCH_OPEN = false;
      if (!TIER_SWITCH_OPEN && tier !== me.tier && tier === "free") {
        return json({
          status: "tier_locked",
          current_tier: me.tier,
          requested_tier: tier,
          detail: "מעבר ל-Pay&GO סגור כרגע ונעשה מולנו. כתבו ל-shuknadlan@gmail.com ונטפל בזה.",
        }, 409);
      }

      const promoActive = !!me.promo_ends_at && !me.promo_ended_at &&
                          new Date(me.promo_ends_at) > new Date();

      if (promoActive) {
        const promoTier = (me.promo_tier || PROMO_TIER) as Tier;
        if (tier !== promoTier) {
          return json({
            status: "promo_locked",
            promo_tier: promoTier,
            promo_ends_at: me.promo_ends_at,
            detail: `בתקופת ההשקה כל הסוכנים על ${TIER_NAMES[promoTier]} ללא תשלום. בחירת מסלול תיפתח בתום התקופה.`,
          }, 409);
        }
        // אישור ההטבה. המסלול כבר premium מרגע ההענקה — מה שנרשם כאן הוא
        // שהמסך נראה, ולכן המקור נשאר "הטבה" ולא "בחירה": בתום התקופה
        // ‎expire_launch_promos‎ מוריד/ה בדיוק את המקור הזה ל-Pay&GO.
        const { error } = await supabase.rpc("record_tier_selection", {
          p_member_id: me.id,
          p_tier: promoTier,
          p_source: "launch_promo_accepted",
          p_note: "אישור הטבת ההשקה במסך בחירת המסלול",
        });
        if (error) return json({ error: "db_error", detail: error.message }, 500);
        return json({ status: "applied", tier: promoTier, promo_ends_at: me.promo_ends_at });
      }

      if (tier === "free") {
        const { error } = await supabase.rpc("record_tier_selection", {
          p_member_id: me.id, p_tier: "free", p_source: "self", p_note: "בחירה עצמית במסך המסלולים",
        });
        if (error) return json({ error: "db_error", detail: error.message }, 500);
        return json({ status: "applied", tier: "free" });
      }

      // מסלול בתשלום: בקשה, לא שינוי.
      // בקשה זהה שכבר פתוחה לא נרשמת פעמיים ולא מייצרת מייל שני — לחיצה
      // חוזרת אחרי שהתשובה כבר נאמרה היא הדבר הטבעי ביותר לעשות.
      if (me.pending_tier_change === tier) {
        return json({
          status: "requested",
          tier,
          current_tier: me.tier,
          already: true,
          detail: `הבקשה למסלול ${TIER_NAMES[tier]} כבר נקלטה. ניצור קשר להסדרת התשלום.`,
        });
      }

      const { error: reqErr } = await supabase
        .from("agency_members")
        .update({ pending_tier_change: tier, pending_tier_change_at: new Date().toISOString().slice(0, 10) })
        .eq("id", me.id);
      if (reqErr) return json({ error: "db_error", detail: reqErr.message }, 500);

      await supabase.from("tier_changes").insert({
        member_id: me.id, agency_id: me.agency_id,
        from_tier: me.tier, to_tier: tier, source: "requested",
        note: "בקשת שדרוג מדף המסלולים - ממתינה להסדרת תשלום",
      });

      const { data: agency } = await supabase
        .from("agencies").select("name").eq("id", me.agency_id).maybeSingle();
      const price = TIER_PRICES[tier];
      const who = `${me.display_name || "סוכן/ת"} (${me.email || userEmail}) · ${agency?.name || "ללא משרד"}`;
      await sendPlatformEmail({
        to: [PLATFORM_CONTACT_EMAIL],
        subject: `בקשת שדרוג מסלול: ${TIER_NAMES[tier]} - ${String(me.display_name || me.email || "").slice(0, 80)}`,
        html: `<div dir="rtl" style="font-family:system-ui,Arial,sans-serif;font-size:15px;line-height:1.7">
          <p><b>${esc(who)}</b> ביקש/ה לעבור למסלול <b>${TIER_NAMES[tier]}</b> (₪${price} לחודש + מע״מ).</p>
          <p>המסלול <b>לא</b> שונה - הבקשה רשומה ב-<code>pending_tier_change</code>, וההפעלה נעשית אחרי הסדרת התשלום.</p>
        </div>`,
        text: `${who} ביקש/ה לעבור ל-${TIER_NAMES[tier]} (₪${price} + מע"מ). המסלול לא שונה - ההפעלה אחרי הסדרת התשלום.`,
      });

      return json({
        status: "requested",
        tier,
        current_tier: me.tier,
        detail: `הבקשה למסלול ${TIER_NAMES[tier]} נקלטה. ניצור קשר להסדרת התשלום, והמסלול יופעל מיד אחריה.`,
      });
    }

    // =====================================================================
    // license_status — "מה מצב הרישיון שלי?"
    //
    // מה שה-CRM מציג למי שהרישיון שלו/ה עוד לא אושר: האם הדף והמודעות
    // באוויר, והאם יש ערעור ובאיזה מצב. ‏broker_license_appeals סגורה לדפדפן,
    // ולכן התשובה עוברת כאן ולא בשאילתה ישירה.
    // =====================================================================
    if (action === "license_status") {
      const { data: me } = await supabase
        .from("agency_members")
        .select("id, license_number, license_status")
        .eq("user_id", user.id).maybeSingle();
      if (!me) return json({ error: "no_matching_agent_profile" }, 403);

      const cleared = !!me.license_number && !["not_found", "inactive"].includes(me.license_status || "");
      let appeal: any = null;
      if (!cleared && me.license_number) {
        const { data } = await supabase
          .from("broker_license_appeals")
          .select("status, decision_note, created_at, decided_at")
          .eq("license_number", normalizeLicense(me.license_number))
          .order("created_at", { ascending: false })
          .limit(1).maybeSingle();
        appeal = data ?? null;
      }
      const { count: held } = await supabase
        .from("properties").select("id", { count: "exact", head: true })
        .eq("agent_id", me.id).not("license_hold_at", "is", null);

      return json({
        status: me.license_status,
        cleared,
        license_number: me.license_number,
        appeal,
        held_properties: held ?? 0,
      });
    }

    // =====================================================================
    // set_license — מספר רישיון חדש או מתוקן, נבדק בשמירה
    //
    // הדרך היחידה לשנות את המספר אחרי הכניסה: שדות ה-license_* נעולים מול
    // הדפדפן, ולכן שמירה ישירה של המספר הייתה משאירה עליו את תוצאת הבדיקה
    // של המספר הקודם. מספר שכבר אומת אינו משתנה כאן (וגם לא בטריגר).
    // אישור כאן מעלה לאוויר את מה שחיכה - הטריגר על agency_members עושה זאת.
    // =====================================================================
    if (action === "set_license") {
      // אותו נרמול של טבלת הערעורים (בלי אפסים מובילים), כדי שאישור ערעור
      // ימצא את הכרטיס לפי אותו מספר.
      const license = normalizeLicense(String(body?.license_number ?? ""));
      if (!/^\d{3,9}$/.test(license)) return json({ error: "invalid_license" }, 400);

      const { data: me } = await supabase
        .from("agency_members")
        .select("id, display_name, email, license_number, license_status")
        .eq("user_id", user.id).maybeSingle();
      if (!me) return json({ error: "no_matching_agent_profile" }, 403);

      const locked = ["verified", "manual"].includes(me.license_status || "");
      if (locked && normLicense(me.license_number) !== license) {
        return json({ error: "license_locked", detail: "מספר הרישיון כבר אומת ואינו ניתן לשינוי. לתיקון - פנו אלינו." }, 409);
      }

      if ((await cardsWithLicense(supabase, license)).some((r: any) => r.id !== me.id)) {
        return json({ error: "license_in_use" }, 409);
      }

      const decision = await checkBrokerLicense(supabase, license, {
        who: me.display_name || undefined,
        email: me.email || userEmail || undefined,
        source: "set-license",
      });
      const { error } = await supabase
        .from("agency_members")
        .update({ license_number: license, ...decision.columns })
        .eq("id", me.id);
      if (error) return json({ error: "db_error", detail: error.message }, 500);

      return json({ success: true, license: licenseSummary(decision, license) });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (err: any) {
    return json({ error: "unhandled", detail: String(err?.message ?? err) }, 500);
  }
});
