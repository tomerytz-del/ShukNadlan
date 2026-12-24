import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { grantLaunchPromo } from "../_shared/launch-promo.ts";
import { announcePlatformSignup } from "../_shared/platform-signup-alert.ts";
import { checkBrokerLicense, licenseSummary } from "../_shared/broker-license-gate.ts";
import { agencyName } from "../_shared/agency-lookup.ts";
import { cleanAgencyAddress, resolveAgencyCityId } from "../_shared/agency-city.ts";
import { cleanServiceMarkets, serviceAreaText } from "../_shared/service-markets.ts";
import { writeVisitInsert, writeClickIds } from "../_shared/visit-attr.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { isInternalEmail } from "../_shared/phone-signin.ts";
import { findPendingInvite, pendingInviteBody } from "../_shared/pending-invite.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// גרסת הקוד האתי שהמסך מציג. ראו supabase/functions/agency-signup/index.ts —
// שני מסלולי פתיחת המשרד חייבים להישאר על אותה גרסה.
const ETHICS_CODE_VERSION = "2026-08";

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
/** נייד ישראלי בצורה המקומית, או null. זהה ל-normalizeMobile ב-agency-signup. */
function normalizeMobile(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("972")) d = "0" + d.slice(3).replace(/^0+/, "");
  else if (d.length === 9 && d.startsWith("5")) d = "0" + d;
  return /^05\d{8}$/.test(d) ? d : null;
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

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing_authorization" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const { agency_name, manager_name, license_number, initial_tier } = body;
  if (!agency_name || !manager_name || !license_number) {
    return json({ error: "missing_fields", required: ["agency_name","manager_name","license_number"] }, 400);
  }
  // אישור הקוד האתי הוא תנאי לפתיחת משרד, בשני המסלולים במידה שווה — אחרת
  // המסלול הזה היה הדלת האחורית שעוקפת את הדרישה
  if (body.ethics_code_accepted !== true) {
    return json({ error: "ethics_not_accepted", detail: "פתיחת המשרד מותנית באישור הקוד האתי" }, 400);
  }
  // ‏initial_tier לא נקרא יותר: המסלול של מי שפותח/ת משרד נקבע כמו של כל
  // מצטרף/ת אחר/ת — הטבת ההשקה בכניסה, ובחירה בתום התקופה. ‏הפרמטר מתקבל
  // ומתעלמים ממנו בשקט, כדי שגרסת HTML ישנה שעוד שולחת אותו לא תיכשל.
  void initial_tier;

  const authedClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await authedClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(authHeader);
  if (mfa) return json({ error: mfa.error }, mfa.status);
  // מנהל/ת אינו/ה נכנס/ת עם וואטסאפ בלבד. גם הטריגר במסד חוסם, אבל כאן - לפני
  // בדיקת הרישיון ולפני שנוצר משרד. ‏docs/phone-login-proposal.md.
  if (isInternalEmail(userData.user.email)) return json({ error: "phone_only_account" }, 409);

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // שם המשרד נטען בשאילתה נפרדת ולא ב-embed‏ (agencies(name)): ‏PostgREST מחזיר
  // ‏PGRST201 (HTTP 300) על embed מ-agency_members ל-agencies ומפיל את **כל**
  // השאילתה (ההסבר ב-`_shared/agency-lookup.ts`). כאן זה הפך את השורה הזו ל-null,
  // כלומר "אין לך כרטיס" — ואימוץ כרטיס מנותק נפל ב-23505 במקום לעבוד.
  const { data: existing } = await supabase
    .from("agency_members")
    .select("id, released_at, agency_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  // שורה קיימת שנותקה מהמשרד אינה "כבר יש לך משרד" — היא בדיוק מי שהמסך
  // הזה נועד לו/ה. במקרה כזה לא נוצרת שורה חדשה: הקיימת **עוברת** למשרד
  // שנפתח כאן, עם אותו id, ואיתה הנכסים. ראו adopt_released_member_into_agency.
  const releasedMember = existing?.released_at ? existing : null;
  if (existing && !releasedMember) {
    return json({
      error: "already_has_agency",
      agency_name: await agencyName(supabase, existing.agency_id),
    }, 409);
  }

  // מי שמשרד כבר הזמין/ה לצוות אינו/ה פותח/ת משרד ריק משלו/ה - גם כשקישור
  // ההזמנה פג. לפני בדיקת הרישיון, כדי לא לפנות לרשם על פתיחה שלא תקרה.
  // האימייל כאן הוא של החשבון המחובר (אומת בשרת), ולכן מותר להחזיר את שם
  // המשרד. ‏_shared/pending-invite.ts.
  //
  // **לא לסוכן/ת מנותק/ת:** ‏join-agency עונה לחשבון שיש לו כרטיס "member" ולא
  // משייך אותו לכרטיס אחר, ולכן ההפניה לקישור הייתה מבוי סתום. ממילא כמעט
  // אינו קורה - הזמנה לאימייל או לנייד שכבר על כרטיס נחסמת ביצירה.
  const pending = releasedMember ? null : await findPendingInvite(supabase, {
    email: userData.user.email,
    localMobile: normalizeMobile(body.manager_phone),
  });
  if (pending) {
    return json(await pendingInviteBody(supabase, pending, { emailVerified: true }), 409);
  }

  // ---------------------------------------------------------------------
  // אימות רישיון התיווך - **אינו חוסם את פתיחת המשרד**
  //
  // התוצאה נכתבת על הכרטיס, ומה שמחכה לאישור הוא האוויר: דף המשרד, דף
  // הסוכן/ת והמודעות (`20270216090000_license_hold.sql`). כך מי שהרישיון
  // שלו/ה עוד לא במאגר נכנס/ת, שולח/ת צילום, ורואה את הסטטוס ב-CRM.
  // ---------------------------------------------------------------------
  const licenseCheck = await checkBrokerLicense(supabase, license_number, {
    who: manager_name,
    email: userData.user.email ?? undefined,
    source: "create-own-agency",
  });
  const license = licenseSummary(licenseCheck, license_number);
  // ‏ת.ז. נבדקה בטופס (ספרת ביקורת, עם עקיפה מכוונת) - כאן היא רק נשמרת.
  // רשות, כדי שגרסה ישנה של ה-CRM במטמון לא תיפול על השדה החסר.
  const idNumber = typeof body.id_number === "string" && body.id_number.trim()
    ? body.id_number.trim().slice(0, 20) : null;

  // הנייד - המספר שגבריאלה מזהה. אותו כלל של agency-signup, ואותה נפילה
  // רכה: מספר שכבר רשום אצל אחר/ת אינו מפיל את פתיחת המשרד.
  const phone = normalizeMobile(body.manager_phone);
  const savePhone = async (memberId: string): Promise<boolean> => {
    if (!phone) return false;
    const { error } = await supabase.from("agency_members").update({ phone }).eq("id", memberId);
    if (error) console.warn("manager phone not saved", error.code, error.message);
    return !error;
  };

  // ‏האזורים להצגת המשרד מהטופס - אזורי הפעילות של המנהל/ת (‏service_markets,
  // אותו שדה של הפרופיל). עדכון נפרד, כמו הנייד: כשל כאן אינו מפיל משרד.
  // סוכן/ת שנותק/ה ועובר/ת למשרד שלו/ה שומר/ת גם את מה שבחר/ה קודם.
  const serviceMarkets = cleanServiceMarkets(body.service_markets);
  const saveMarkets = async (memberId: string): Promise<void> => {
    if (!serviceMarkets.length) return;
    const { data: row } = await supabase.from("agency_members").select("service_markets").eq("id", memberId).maybeSingle();
    const prev = Array.isArray(row?.service_markets) ? row.service_markets as string[] : [];
    const merged = [...new Set([...prev, ...serviceMarkets])];
    const { error } = await supabase.from("agency_members")
      .update({ service_markets: merged, service_area: serviceAreaText(merged) || null })
      .eq("id", memberId);
    if (error) console.warn("service markets not saved", error.code, error.message);
  };

  try {
    let baseSlug = slugify(agency_name) || "agency";
    let finalSlug = baseSlug;
    let attempt = 1;
    while (true) {
      const { data: taken } = await supabase.from("agencies").select("id").eq("slug", finalSlug).maybeSingle();
      if (!taken) break;
      attempt += 1;
      finalSlug = `${baseSlug}-${attempt}`;
    }

    // עיר המשרד - מטופס ישן; בטופס הנוכחי הטריגר agencies_set_city_id גוזר
    // אותה מסוף הכתובת המלאה (20270115101000). לא הוכרה - מהנכס הראשון.
    const cityId = await resolveAgencyCityId(supabase, body);
    const { data: agency, error: agencyErr } = await writeVisitInsert(
      (payload) => supabase.from("agencies").insert(payload).select().single(),
      { slug: finalSlug, name: agency_name, city_id: cityId, address: cleanAgencyAddress(body) },
      body,
    );
    if (agencyErr) return json({ error: "db_error", detail: agencyErr.message }, 500);

    // ----------------------------------------------------------------------
    // מסלול הסוכן/ת שנותק/ה: מעבר במקום יצירה
    // ----------------------------------------------------------------------
    if (releasedMember) {
      const { data: moved, error: moveErr } = await supabase.rpc("adopt_released_member_into_agency", {
        p_member_id: releasedMember.id,
        p_agency_id: agency.id,
        p_display_name: manager_name,
        p_license_number: license_number,
      });

      if (moveErr) {
        // המשרד נמחק כדי שלא יישאר משרד ריק שאיש אינו מנהל שלו, והסוכן/ת
        // נשאר/ת במצב "מנותק/ת" — כלומר יכול/ה פשוט לנסות שוב.
        await supabase.from("agencies").delete().eq("id", agency.id);
        return json({ error: "db_error", detail: moveErr.message }, 500);
      }
      // רק אחרי שהמעבר הצליח: בכשל המשרד נמחק, ושורה כאן הייתה נשארת יתומה.
      await writeClickIds(supabase, "office_signup", agency.id, body);

      // תוצאת בדיקת הרישיון על הכרטיס שאומץ. ‏adopt_released_member_into_agency
      // כותבת את license_number בעצמה ואינה מכירה את שדות הבדיקה, ולכן הם
      // נכתבים כאן בעדכון נפרד. כשל כאן אינו מפיל את המעבר — המשרד כבר עבר,
      // והשורה נשארת unverified, שאינו חוסם.
      const { error: licErr } = await supabase
        .from("agency_members")
        .update({ ...licenseCheck.columns, ...(idNumber ? { id_number: idNumber } : {}) })
        .eq("id", releasedMember.id);
      if (licErr) console.error("license stamp failed", licErr);

      // חתימת הקוד האתי על המשרד החדש. שורת הסוכן/ת כבר חתומה מהמשרד הקודם,
      // והחתימה אישית ולא נמחקת במעבר.
      const { error: agencyEthicsErr } = await supabase
        .from("agencies")
        .update({ ethics_code_accepted_at: new Date().toISOString(), ethics_code_version: ETHICS_CODE_VERSION })
        .eq("id", agency.id);

      // גם כאן ההצטרפות מדווחת כ"משרד חדש": מה שנפתח הוא משרד, גם כשהסוכן/ת
      // שמאחוריו כבר הייתה במערכת. המסלול בהודעה הוא זה שעבר איתו/ה.
      await announcePlatformSignup(supabase, releasedMember.id, "agency");
      await savePhone(releasedMember.id);
      await saveMarkets(releasedMember.id);

      return json({
        success: true,
        adopted: true,
        agency_slug: finalSlug,
        member_slug: (moved as any)?.member_slug ?? null,
        tier: (moved as any)?.tier ?? null,
        moved: {
          properties: (moved as any)?.properties_moved ?? 0,
          leads: (moved as any)?.leads_moved ?? 0,
          clients: (moved as any)?.clients_moved ?? 0,
        },
        ethics_recorded: !agencyEthicsErr,
        license,
      });
    }

    let memberSlug = slugify(manager_name) || "agent";
    let finalMemberSlug = memberSlug;
    let mAttempt = 1;
    while (true) {
      const { data: taken } = await supabase.from("agency_members").select("id").eq("slug", finalMemberSlug).maybeSingle();
      if (!taken) break;
      mAttempt += 1;
      finalMemberSlug = `${memberSlug}-${mAttempt}`;
    }

    const { data: member, error: memberErr } = await supabase.from("agency_members").insert({
      user_id: userData.user.id,
      agency_id: agency.id,
      slug: finalMemberSlug,
      role: "manager",
      active: true,
      display_name: manager_name,
      email: userData.user.email,
      license_number: license_number,
      id_number: idNumber,
      ...licenseCheck.columns,
    }).select().single();

    if (memberErr) {
      await supabase.from("agencies").delete().eq("id", agency.id);
      if (memberErr.code === "23505") {
        const { data: nowExisting } = await supabase
          .from("agency_members").select("agency_id").eq("user_id", userData.user.id).maybeSingle();
        return json({
          error: "already_has_agency",
          agency_name: await agencyName(supabase, nowExisting?.agency_id ?? null),
        }, 409);
      }
      return json({ error: "db_error", detail: memberErr.message }, 500);
    }
    await writeClickIds(supabase, "office_signup", agency.id, body);

    // חתימת הקוד האתי — ראו ההסבר המלא ב-agency-signup: עדכון נפרד אחרי
    // ה-INSERT, כדי שכשל כאן לא יפיל את פתיחת המשרד כולה.
    const ethicsStamp = {
      ethics_code_accepted_at: new Date().toISOString(),
      ethics_code_version: ETHICS_CODE_VERSION,
    };
    const [memberEthics, agencyEthics] = await Promise.all([
      supabase.from("agency_members").update(ethicsStamp).eq("id", member.id),
      supabase.from("agencies").update(ethicsStamp).eq("id", agency.id),
    ]);
    const ethicsRecorded = !memberEthics.error && !agencyEthics.error;
    if (!ethicsRecorded) {
      console.error("ethics stamp failed", memberEthics.error ?? agencyEthics.error);
    }

    // הטבת ההשקה — אותה פונקציה בדיוק שמעניקה אותה בשיוך לפי הזמנה. כישלון
    // כאן אינו מפיל את פתיחת המשרד: המשרד קיים, וההטבה תוענק בכניסה הבאה
    // (‏grant_launch_promo אידמפוטנטית ורצה גם מ-join-agency/resolve).
    const promo = await grantLaunchPromo(supabase, member.id);
    const phoneSaved = await savePhone(member.id);
    await saveMarkets(member.id);

    // אחרי ההטבה, כדי שהמסלול בהודעה יהיה הנכון. ראו
    // ‏_shared/platform-signup-alert.ts.
    await announcePlatformSignup(supabase, member.id, "agency");

    return json({
      success: true,
      agency_slug: finalSlug,
      member_slug: finalMemberSlug,
      tier: promo?.tier ?? "free",
      promo,
      ethics_recorded: ethicsRecorded,
      phone_saved: phoneSaved,
      license,
    });
  } catch (err: any) {
    return json({ error: "unhandled", detail: String(err?.message ?? err) }, 500);
  }
});
