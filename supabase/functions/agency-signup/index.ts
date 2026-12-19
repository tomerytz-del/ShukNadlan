import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { grantLaunchPromo } from "../_shared/launch-promo.ts";
import { announcePlatformSignup } from "../_shared/platform-signup-alert.ts";
import { checkBrokerLicense, licenseSummary } from "../_shared/broker-license-gate.ts";
import { cleanAgencyAddress, resolveAgencyCityId } from "../_shared/agency-city.ts";
import { cleanServiceMarkets, serviceAreaText } from "../_shared/service-markets.ts";
import { writeVisitInsert, writeClickIds } from "../_shared/visit-attr.ts";
import { findPendingInvite, pendingInviteBody } from "../_shared/pending-invite.ts";

// פתיחת משרד חדש ("פתיחת משרד"). זו הדרך היחידה שמישהו נכנסת
// למערכת לראשונה (רובמנו) — אין הרשמה עצמאית לסוכן, רק למשרד.
// משתמש שיוצר משרד הוא אוטומטית role='manager' של המשרד החדש.
// גם למנהל המייסד נדרש מספר רישיון תיווך — סביר: מי שפותח משרד הוא כמעט תמיד גם סוכן/מתווך פעיל, וזה
// עקבי עם ה-CRM שכבר מאפשר למנהל לפעול כסוכן בעצמו (מודול 4 §2.1).

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// גרסת הקוד האתי שהטופס מציג. נשמרת יחד עם האישור, כדי שעדכון עתידי של
// הקוד יוכל לדרוש אישור מחדש בלי לאבד את התיעוד של האישור הקודם.
const ETHICS_CODE_VERSION = "2026-08";

// תחומי ההתמחות שהטופס מציע. חייב להישאר זהה ל-SPECIALTY_CATALOG ב-
// assets/specialties.js ול-agencies_specialties_check במסד. מסונן כאן ולא
// רק בטופס, כי הגוף מגיע מהדפדפן: ערך שאינו ברשימה היה מפיל את ה-INSERT
// על בדיקת ה-CHECK ואיתו את פתיחת המשרד כולה.
const SPECIALTY_IDS = new Set([
  "residential_sale", "residential_rent", "commercial", "income", "land",
  "urban_renewal", "new_projects", "luxury", "industrial", "property_management",
]);
const MAX_SPECIALTIES = 6;

function cleanSpecialties(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === "string" && SPECIALTY_IDS.has(item)) seen.add(item);
    if (seen.size >= MAX_SPECIALTIES) break;
  }
  return [...seen];
}

/**
 * הנייד של המנהל/ת - המספר שגבריאלה מזהה (‏agency_members.phone, ממנו
 * נגזרת phone_e164). אותו כלל בדיוק של normalizeMobile ב-add-team-member:
 * ספרות בצורה המקומית (‏0521112222), נייד ישראלי בלבד. ‏null = לא הוזן או
 * לא תקין - פתיחת המשרד אינה נופלת עליו, והמספר נשמר אחר כך בדשבורד.
 */
function normalizeMobile(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("972")) d = "0" + d.slice(3).replace(/^0+/, "");
  else if (d.length === 9 && d.startsWith("5")) d = "0" + d;
  return /^05\d{8}$/.test(d) ? d : null;
}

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
function slugify(text: string) {
  return text.trim().toLowerCase()
    .replace(/[^\u0590-\u05FFa-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const { agency_name, manager_name, manager_email, manager_password, license_number } = body;
  if (!agency_name || !manager_name || !manager_email || !manager_password || !license_number) {
    return json({ error: "missing_fields", required: ["agency_name","manager_name","manager_email","manager_password","license_number"] }, 400);
  }
  if (String(manager_password).length < 8) {
    return json({ error: "weak_password", detail: "סיסמה צריכה להכיל לפחות 8 תווים" }, 400);
  }
  // אישור הקוד האתי הוא תנאי להצטרפות, ולכן הוא נבדק בשרת ולא רק בטופס:
  // תיבת סימון בדפדפן היא בקשה מנומסת, זו הדרישה עצמה.
  if (body.ethics_code_accepted !== true) {
    return json({ error: "ethics_not_accepted", detail: "ההצטרפות מותנית באישור הקוד האתי" }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // ---------------------------------------------------------------------
  // מוזמן/ת לצוות אינו/ה פותח/ת כאן משרד (‏_shared/pending-invite.ts)
  //
  // הטופס הזה פתוח לכל אחד/ת, וזו הייתה הדרך הקצרה של סוכן/ת מוזמן/ת למשרד
  // ריק: חשבון נוצר כאן עם `email_confirm: true`, הכרטיס שלו/ה נכתב כמנהל/ת,
  // ומרגע זה `join-agency` רואה "כבר חבר/ה" ולעולם לא מגיע לכרטיס שמחכה במשרד
  // האמיתי. לפני כל כתיבה, ולפני בדיקת הרישיון.
  //
  // **אימייל בלבד, ובלי שם המשרד בתשובה.** הטופס ציבורי והפרטים בו רק
  // הוקלדו. אימייל תפוס כבר נחשף כאן ממילא (`auth_error` כשיש חשבון), אבל
  // בדיקה לפי נייד הייתה פותחת שאילתה חינמית חדשה: "האם למספר הזה ממתינה
  // הזמנה". ב-`create-own-agency` (חשבון מחובר) הנייד כן נבדק.
  // ---------------------------------------------------------------------
  const pending = await findPendingInvite(supabase, { email: manager_email });
  if (pending) {
    return json(await pendingInviteBody(supabase, pending, { emailVerified: false }), 409);
  }

  // ---------------------------------------------------------------------
  // אימות רישיון התיווך מול רשם המתווכים - **אינו חוסם את פתיחת החשבון**
  //
  // עד `20270216090000_license_hold.sql` רישיון שלא נמצא החזיר 403 ולא נוצר
  // כלום, ולכן מי ששלח/ה צילום לא היה/ה יכול/ה להיכנס לבדוק סטטוס, וכל
  // ניסיון חוזר התחיל מההתחלה. עכשיו החשבון נפתח תמיד, התוצאה נכתבת על
  // הכרטיס, ומה שמחכה לאישור הוא האוויר: דף המשרד, דף הסוכן/ת והמודעות.
  //
  // הבדיקה עדיין רצה כאן, לפני הכתיבה, כדי שהתוצאה תיכנס כבר ב-INSERT.
  // ---------------------------------------------------------------------
  const licenseCheck = await checkBrokerLicense(supabase, license_number, {
    who: manager_name,
    email: manager_email,
    source: "agency-signup",
  });
  const license = licenseSummary(licenseCheck, license_number);

  try {
    // slug יינו למשרד — בדיקת ייחוד עם fallback מספרי (מודול 3 §2.2)
    let baseSlug = slugify(agency_name) || "agency";
    let finalSlug = baseSlug;
    let attempt = 1;
    while (true) {
      const { data: existing } = await supabase.from("agencies").select("id").eq("slug", finalSlug).maybeSingle();
      if (!existing) break;
      attempt += 1;
      finalSlug = `${baseSlug}-${attempt}`;
    }

    // עיר המשרד - מטופס ישן; בטופס הנוכחי הטריגר agencies_set_city_id גוזר
    // אותה מסוף הכתובת המלאה (20270115101000). לא הוכרה - מהנכס הראשון.
    const cityId = await resolveAgencyCityId(supabase, body);
    const { data: agency, error: agencyErr } = await writeVisitInsert(
      (payload) => supabase.from("agencies").insert(payload).select().single(),
      { slug: finalSlug, name: agency_name, city_id: cityId, address: cleanAgencyAddress(body), specialties: cleanSpecialties(body.specialties) },
      body,
    );
    if (agencyErr) return json({ error: "db_error", detail: agencyErr.message }, 500);

    // יצירת משתמש Auth אמתי דרך Admin API — לא INSERT ישיר ל-auth.users כמו שעשיתי
    // לצורכי בדיקה קודם — זהו ה-API הרשמי והיציב עליו (רץ מתוך Edge Function,
    // לא מה-sandbox של הסוכן שלי).
    const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
      email: manager_email,
      password: manager_password,
      email_confirm: true,
      user_metadata: { full_name: manager_name },
    });
    if (authErr || !authUser?.user) {
      await supabase.from("agencies").delete().eq("id", agency.id); // rollback ידני
      return json({ error: "auth_error", detail: authErr?.message || "יצירת משתמש נכשלה" }, 400);
    }

    let memberSlug = slugify(manager_name) || "agent";
    let finalMemberSlug = memberSlug;
    let mAttempt = 1;
    while (true) {
      const { data: existing } = await supabase.from("agency_members").select("id").eq("slug", finalMemberSlug).maybeSingle();
      if (!existing) break;
      mAttempt += 1;
      finalMemberSlug = `${memberSlug}-${mAttempt}`;
    }

    const { data: member, error: memberErr } = await supabase
      .from("agency_members")
      .insert({
        user_id: authUser.user.id,
        agency_id: agency.id,
        slug: finalMemberSlug,
        role: "manager",
        active: true,
        display_name: manager_name,
        email: manager_email,
        license_number: license_number,
        // ‏ת.ז. נבדקה בטופס (ספרת ביקורת, עם עקיפה מכוונת) - כאן היא רק נשמרת.
        // רשות, כדי שטופס ישן במטמון של דפדפן לא ייפול על השדה החסר.
        id_number: typeof body.id_number === "string" && body.id_number.trim()
          ? body.id_number.trim().slice(0, 20) : null,
        // תוצאת הבדיקה שרצה למעלה, על השורה. זו הבדיקה היחידה — היא אינה
        // חוזרת, ולכן מה שנכתב כאן הוא התיעוד הקבוע שלה.
        ...licenseCheck.columns,
      })
      .select()
      .single();

    if (memberErr) {
      await supabase.auth.admin.deleteUser(authUser.user.id);
      await supabase.from("agencies").delete().eq("id", agency.id);
      return json({ error: "db_error", detail: memberErr.message }, 500);
    }
    // אחרי שהמשרד, המשתמש והכרטיס נוצרו: בכשל קודם המשרד נמחק.
    await writeClickIds(supabase, "office_signup", agency.id, body);

    // ---------------------------------------------------------------------
    // אישור הקוד האתי
    //
    // נכתב בעדכון נפרד אחרי ההוספה, ולא כעמודות בתוך ה-INSERT עצמו, בכוונה:
    // כך פונקציה שעלתה לפני שהמיגרציה של תו האיכות הורצה לא מפילה את פתיחת
    // המשרד כולה. במקרה כזה המשרד נפתח כרגיל, האישור פשוט לא נחתם, והמנהל/ת
    // מתבקש/ת לאשר בכניסה הראשונה ל-CRM — אותו מסלול שממילא קיים.
    //
    // ‏service_role עוקף את הטריגרים שנועלים את השדות האלה מול הדפדפן, ולכן
    // החותמת שנכתבת כאן היא זו שנשמרת.
    // ---------------------------------------------------------------------
    const acceptedAt = new Date().toISOString();
    const ethicsStamp = { ethics_code_accepted_at: acceptedAt, ethics_code_version: ETHICS_CODE_VERSION };

    const [memberEthics, agencyEthics] = await Promise.all([
      supabase.from("agency_members").update(ethicsStamp).eq("id", member.id),
      supabase.from("agencies").update(ethicsStamp).eq("id", agency.id),
    ]);
    const ethicsRecorded = !memberEthics.error && !agencyEthics.error;
    if (!ethicsRecorded) {
      console.error("ethics stamp failed", memberEthics.error ?? agencyEthics.error);
    }

    // הטבת ההשקה: 6 חודשים Elite למי שפותח/ת משרד חדש, בדיוק כמו לסוכן/ת
    // שמצטרף/ת לצוות קיים. כישלון כאן אינו מפיל את ההרשמה — ‎grant_launch_promo‎
    // אידמפוטנטית, ו-join-agency/resolve יעניק/תעניק אותה בכניסה הראשונה.
    const promo = await grantLaunchPromo(supabase, member.id);

    // ‏הנייד נשמר בעדכון נפרד ולא בתוך ה-INSERT: מספר שכבר רשום אצל סוכן/ת
    // אחר/ת נופל על האינדקס הייחודי של phone_e164 (‏23505), ומשרד שלם לא
    // אמור ליפול על זה. במקרה כזה הדשבורד מבקש את המספר שוב, בצעד של גבריאלה.
    const phone = normalizeMobile(body.manager_phone);
    let phoneSaved = false;
    if (phone) {
      const { error: phoneErr } = await supabase.from("agency_members")
        .update({ phone }).eq("id", member.id);
      phoneSaved = !phoneErr;
      if (phoneErr) console.warn("manager phone not saved", phoneErr.code, phoneErr.message);
    }

    // ‏האזורים להצגת המשרד מהטופס - אזורי הפעילות של המנהל/ת, אותו שדה של
    // הפרופיל; המשרד מופיע בכל שוק שנבחר (assets/market-scope.js). גם הם
    // בעדכון נפרד: כשל כאן משאיר משרד בלי אזורים נוספים, ולא בלי משרד.
    const serviceMarkets = cleanServiceMarkets(body.service_markets);
    if (serviceMarkets.length) {
      const { error: mErr } = await supabase.from("agency_members")
        .update({ service_markets: serviceMarkets, service_area: serviceAreaText(serviceMarkets) || null })
        .eq("id", member.id);
      if (mErr) console.warn("service markets not saved", mErr.code, mErr.message);
    }

    // ‏רשתות חברתיות ואישור התיוג (רשות; docs/social-tagging.md). עדכון נפרד
    // מאותה סיבה: שם משתמש שנדחה באילוץ משאיר משרד בלי אינסטגרם, ולא בלי
    // משרד. הנרמול והחותמת של האישור נעשים בטריגרים במסד, וזה מה שמשלים/ה
    // אחר כך ב-CRM. אישור אחד בטופס חל על הסוכן/ת ועל המשרד.
    const social = body.social && typeof body.social === "object" ? body.social : null;
    if (social) {
      const str = (v: unknown, max: number) =>
        typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
      const consent = social.consent === true;
      const memberSocial = {
        instagram_handle: str(social.instagram_handle, 80),
        facebook_url: str(social.facebook_url, 300),
        social_tag_consent: consent,
      };
      if (memberSocial.instagram_handle || memberSocial.facebook_url || consent) {
        const { error: sErr } = await supabase.from("agency_members").update(memberSocial).eq("id", member.id);
        if (sErr) console.warn("member social not saved", sErr.code, sErr.message);
      }
      const agencySocial = {
        agency_id: agency.id,
        instagram_handle: str(social.agency_instagram_handle, 80),
        facebook_page_url: str(social.agency_facebook_page_url, 300),
        social_tag_consent: consent,
      };
      if (agencySocial.instagram_handle || agencySocial.facebook_page_url || consent) {
        const { error: aErr } = await supabase.from("agency_social").upsert(agencySocial, { onConflict: "agency_id" });
        if (aErr) console.warn("agency social not saved", aErr.code, aErr.message);
      }
    }

    // ההתראה למנהל/ת הפלטפורמה — **אחרי** ההטבה ולא לפניה, כדי שהמסלול
    // שבהודעה יהיה המסלול שבאמת יושב על השורה. ראו _shared/platform-signup-alert.ts.
    await announcePlatformSignup(supabase, member.id, "agency");

    return json({
      success: true,
      agency_slug: finalSlug,
      member_slug: finalMemberSlug,
      promo,
      ethics_recorded: ethicsRecorded,
      phone_saved: phoneSaved,
      license,
    });
  } catch (err: any) {
    return json({ error: "unhandled", detail: String(err?.message ?? err) }, 500);
  }
});
