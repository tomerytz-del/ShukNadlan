import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  audienceSize,
  isInternalCaller,
  logLeadRouting,
  normalizeSource,
  resolveAgencyRouting,
  resolveAgentRouting,
} from "../_shared/lead-routing.ts";
import { stampVisitAttr, writeClickIds } from "../_shared/visit-attr.ts";

// ============================================================================
// שמירת חיפוש של מחפש/ת דירה — "הסוכן החכם".
//
// אותה תבנית כמו mortgage-lead-intake ו-owner-lead-intake: הקורא/ת הוא
// מבקר/ת אנונימי/ת באתר עם ה-anon key, והכתיבה נעשית ב-service_role כי
// ‏saved_searches סגורה ל-anon לגמרי (שם, טלפון ואימייל של אדם פרטי).
//
// ‏שלושה דברים שהפונקציה אחראית עליהם ואי אפשר לסמוך על הדפדפן בהם:
//
//   ‏1. ולידציה של הקריטריונים — לא רק של פרטי הקשר. חיפוש עם max_price=0
//      או עם 200 סוגי נכס הוא חיפוש שיפגיז את התור, ואלה נתונים שמגיעים
//      מדפדפן שאפשר לערוך בו כל שדה.
//   ‏2. תקרה למספר החיפושים לאותו טלפון. בלעדיה כל אחד יכול לפתוח מאה
//      חיפושים ולהפוך את שרת ההתראות לתור אינסופי.
//   ‏3. ‏consent_agent_contact נכתב מהסימון בטופס בלבד, ולעולם לא כברירת
//      מחדל. זה ההבדל בין ליד שמותר למכור לבין ליד שאסור.
//
// ‏החזרה על אותו חיפוש בדיוק אינה שגיאה: המחפש/ת חושב/ת שהוא/היא נרשמ/ה,
// ובאמת נרשמ/ה. מחזירים success עם duplicate=true, בדיוק כמו ב-intake של
// לידי המשכנתאות.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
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

/** מספר לא-שלילי בתוך תקרה שפויה, או null. */
function num(value: unknown, max: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return n;
}
function int(value: unknown, min: number, max: number): number | null {
  const n = num(value, Number.MAX_SAFE_INTEGER);
  if (n === null) return null;
  const r = Math.round(n);
  return r >= min && r <= max ? r : null;
}

/**
 * רשימת מחרוזות נקייה: בלי ריקים, בלי כפילויות, בתקרת אורך ובתקרת כמות.
 * המיון וההסרה החוזרת של כפילויות נעשים שוב בטריגר saved_searches_normalize —
 * כאן זה בלם גודל, שם זו נורמליזציה.
 */
function strList(value: unknown, maxItems: number, maxLen = 60): string[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const s = raw.trim();
    if (s && s.length <= maxLen) out.add(s);
    if (out.size >= maxItems) break;
  }
  return [...out];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidList(value: unknown, maxItems: number): string[] {
  return strList(value, maxItems, 36).filter((s) => UUID_RE.test(s));
}

const DEAL_TYPES = ["sale", "rent"];
const CATEGORIES = ["residential", "commercial"];
const CHANNELS = ["whatsapp", "email", "both"];
const CONDITIONS = [
  "new_from_contractor", "new", "renovated", "maintained", "needs_renovation",
];

/* ---- הסכמה שניתנת אחרי השמירה ---------------------------------------------
   גבריאלה שומרת חיפוש מיד בלחיצה ("שמרי לי"), בלי הסכמה, ורק אז שואלת אם
   מתווך/ת יעזור/תעזור. "כן" שם אינו חיפוש חדש: שליחה חוזרת של אותם
   קריטריונים עם consent=true נופלת על הכפילות ב-create_saved_search, שאינה
   נוגעת בשורה הקיימת. לכן הפעולה הזו מעדכנת את **אותה** שורה.

   ‏search_id הוא ה-uuid ש-intake החזיר למי שיצר/ה את החיפוש, ולכן הוא ההרשאה:
   מי שמחזיק/ה אותו הוא/היא מי ששמר/ה. ההסכמה רק נדלקת, לעולם לא נכבית כאן
   (ביטול עובר דרך saved-search-manage), וחיפוש שהוסר אינו חוזר דרכה.

   ‏lead_routing_log מחזיק שורה אחת לליד (‏unique על lead_table+lead_id), ו-
   ‏log_lead_routing עושה do nothing בהתנגשות. לכן השורה הקיימת ("no_consent")
   מתעדכנת במקום, וליד אחד נספר פעם אחת בדוחות. */
async function grantConsent(body: any): Promise<Response> {
  const id = String(body.search_id ?? "");
  if (!UUID_RE.test(id)) return json({ error: "invalid_search_id" }, 400);

  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const { data: updated, error } = await serviceClient
    .from("saved_searches")
    .update({ consent_agent_contact: true })
    .eq("id", id)
    .eq("consent_agent_contact", false)
    .neq("status", "unsubscribed")
    .is("agency_id", null)
    .select("id")
    .maybeSingle();
  if (error) return json({ error: "db_error", detail: error.message }, 500);

  if (!updated) {
    const { data: row } = await serviceClient
      .from("saved_searches").select("consent_agent_contact, status").eq("id", id).maybeSingle();
    if (!row || row.status === "unsubscribed") return json({ error: "not_found" }, 404);
    return json({ success: true, already: true });
  }

  // אותה הכרעה כמו ביצירה: מדף, מתחת לרף, או אין סוכנים פעילים
  const agents = await audienceSize(serviceClient, "agent_buyer");
  let onShelf = false;
  if (agents > 0) {
    const { data: shelfRow } = await serviceClient
      .from("saved_search_leads_public").select("id").eq("id", id).maybeSingle();
    onShelf = !!shelfRow;
  }
  const routing = onShelf ? "shelf" : "unrouted";
  const { error: logError } = await serviceClient
    .from("lead_routing_log")
    .update({
      routing,
      recipients: Math.max(agents, 0),
      reason: onShelf ? null : agents > 0 ? "below_min_intent" : "no_active_agents",
    })
    .eq("lead_table", "saved_searches")
    .eq("lead_id", id);
  if (logError) console.warn("lead_routing_log consent update failed:", logError.message);

  return json({ success: true, routing });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  if (body.action === "grant_consent") return await grantConsent(body);

  // ---- פרטי הקשר -----------------------------------------------------------
  const fullName = String(body.full_name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();

  if (fullName.length < 2 || fullName.length > 80) return json({ error: "invalid_name" }, 400);
  if (phone && phone.replace(/\D/g, "").length < 9) return json({ error: "invalid_phone" }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);

  let channel = CHANNELS.includes(body.contact_channel) ? body.contact_channel : "whatsapp";
  // ‏הערוץ מותאם למה שבאמת נמסר, ולא נדחה: מי שבחר/ה "וואטסאפ ומייל" ומילא/ה
  // רק טלפון התכוון/ה לקבל התראות, לא לקבל שגיאה. הצמצום כאן שומר על
  // האילוץ saved_searches_reachable מרוצה בלי להפיל את הבקשה.
  if (!phone && !email) return json({ error: "missing_contact" }, 400);
  if (!phone) channel = "email";
  if (!email) channel = "whatsapp";

  // ---- הקריטריונים ---------------------------------------------------------
  const dealType = DEAL_TYPES.includes(body.deal_type) ? body.deal_type : "sale";
  const category = CATEGORIES.includes(body.category) ? body.category : "residential";

  const minPrice = num(body.min_price, 500_000_000);
  const maxPrice = num(body.max_price, 500_000_000);
  const minRooms = num(body.min_rooms, 40);
  const maxRooms = num(body.max_rooms, 40);
  const minSize = num(body.min_size_sqm, 100_000);
  const maxSize = num(body.max_size_sqm, 100_000);
  const minFloor = int(body.min_floor, -5, 200);
  const maxFloor = int(body.max_floor, -5, 200);

  // טווח הפוך הוא תמיד באג בצד הקורא. במקום להחזיר שגיאה שהמחפש/ת לא יכול/ה
  // לתקן, מיישרים — ה-CHECK במסד היה דוחה את השורה כולה.
  const [pMin, pMax] = minPrice !== null && maxPrice !== null && minPrice > maxPrice
    ? [maxPrice, minPrice] : [minPrice, maxPrice];
  const [rMin, rMax] = minRooms !== null && maxRooms !== null && minRooms > maxRooms
    ? [maxRooms, minRooms] : [minRooms, maxRooms];
  const [sMin, sMax] = minSize !== null && maxSize !== null && minSize > maxSize
    ? [maxSize, minSize] : [minSize, maxSize];
  const [fMin, fMax] = minFloor !== null && maxFloor !== null && minFloor > maxFloor
    ? [maxFloor, minFloor] : [minFloor, maxFloor];

  // ‏חיפוש בלי שום קריטריון הוא מנוי לכל נכס שעולה באתר. זו לא בקשה
  // סבירה של מחפש/ת דירה, וזו הצפה ודאית של התור — ולכן נדחית.
  const cities = strList(body.cities, 10);
  const neighborhoodIds = uuidList(body.neighborhood_ids, 20);
  const propertyTypes = strList(body.property_types, 15);
  const features = strList(body.required_features, 20, 40);
  const hasCriteria = pMax !== null || pMin !== null || rMin !== null || rMax !== null ||
    sMin !== null || sMax !== null || fMin !== null || fMax !== null ||
    cities.length > 0 || neighborhoodIds.length > 0 || propertyTypes.length > 0 ||
    features.length > 0;
  if (!hasCriteria) return json({ error: "no_criteria" }, 400);

  /* ---- ההרשמה ליריד הבתים הפתוחים (‏open_house_only, ‏docs/proposals/fair_signup_and_lead_consent.sql) ------
     התראות רק על נכסים שביריד, ולכן ההסכמה השיווקית חובה (הנוסח והגרסה נשמרים;
     הזמן נכתב כאן ולא מהדפדפן), וגם יישוב אחד לפחות - "כל הארץ" אינה בקשה. */
  const openHouseOnly = body.open_house_only === true;
  if (openHouseOnly && body.marketing_consent !== true) return json({ error: "consent_required" }, 400);
  if (openHouseOnly && cities.length === 0) return json({ error: "no_criteria" }, 400);
  const consentVersion = typeof body.consent_version === "string" && /^[a-z0-9-]{1,20}$/.test(body.consent_version)
    ? body.consent_version : null;
  const consentText = typeof body.consent_text === "string" ? body.consent_text.slice(0, 400) : null;

  /* ---- הליד של דף המשרד ושל דף הסוכן/ת --------------------------------------
     ‏agency_slug נשלח מווידג'ט "מחפשים נכס" שבדף המשרד, ו-agent_slug מאותו
     ווידג'ט בדף הסוכן/ת. כשאחד מהם מגיע, החיפוש נשמר בדיוק כרגיל — ההתראות
     הן ההבטחה למחפש/ת ואינן משתנות — אבל הליד שנוצר ממנו אינו נכנס למדף של
     הפלטפורמה אלא משויך למי שהדף שייך לו/ה, בחינם. זו אותה הבטחה בדיוק ששני
     הווידג'טים האחרים באותו דף כבר מקיימים.

     דף הסוכן/ת נבדק ראשון, והוא הצר מבין השניים: הוא שולח גם את ה-slug של
     המשרד, וזה משמש רק כרשת ביטחון לפרופיל שעדיין אין לו slug משלו.

     השיוך מותנה בהסכמה מפורשת ליצירת קשר, ונאכף פעמיים: כאן וב-
     ‏create_saved_search. מי שביקש/ה התראות בלבד נשאר/ת עם התראות בלבד. */
  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const consent = body.consent_agent_contact === true;
  const agentRouting = consent
    ? await resolveAgentRouting(serviceClient, body.agent_slug)
    : null;
  const agencyRouting = agentRouting ??
    (consent ? await resolveAgencyRouting(serviceClient, body.agency_slug) : null);
  const pageSource = agentRouting ? "agent_page" : "agency_page";

  /* ---- ליד בלי התראות (‏lead_only, ‏docs/social-leads.md) ------------------
     פונה שגבריאלה פגשה בפייסבוק או באינסטגרם לא ביקש/ה התראות בוואטסאפ, ולא
     נכון לשלוח לו/ה אותן. ‏lead_only שומר את החיפוש 'paused': מנוע ההתראות
     עובר רק על 'active', והמדף ("מחפשי דירה") מסנן רק 'unsubscribed'. בלי
     הסכמה ליצירת קשר אין בזה כלום - לא התראות ולא ליד - ולכן נדחה.
     רק מקורא פנימי (‏social-lead-intake): מהדפדפן זה היה טופס שמוכר פרטים
     בלי לתת דבר בתמורה. */
  const trusted = isInternalCaller(req);
  const leadOnly = trusted && body.lead_only === true;
  if (leadOnly && !consent) return json({ error: "lead_only_requires_consent" }, 400);
  const source = normalizeSource(
    body.source,
    (agentRouting || agencyRouting) ? `${pageSource}_buyer_wizard` : "homepage_search_agent",
    trusted,
  );

  const row = {
    full_name: fullName,
    phone: phone || null,
    email: email || null,
    contact_channel: channel,
    label: String(body.label ?? "").trim().slice(0, 200) || null,
    deal_type: dealType,
    category,
    cities,
    neighborhood_ids: neighborhoodIds,
    property_types: propertyTypes,
    min_price: pMin,
    max_price: pMax,
    min_rooms: rMin,
    max_rooms: rMax,
    min_size_sqm: sMin,
    max_size_sqm: sMax,
    min_floor: fMin,
    max_floor: fMax,
    required_features: features,
    condition: CONDITIONS.includes(body.condition) ? body.condition : null,
    free_text: String(body.free_text ?? "").trim().slice(0, 500) || null,
    // ההסכמה נכתבת מהסימון בלבד. ברירת המחדל היא "לא".
    consent_agent_contact: consent,
    // ‏null בליד רגיל של הפלטפורמה — כלומר בדיוק ההתנהגות שהייתה כאן עד היום
    agency_id: agencyRouting?.agencyId ?? null,
    assigned_agent_id: agencyRouting?.agentId ?? null,
    // ‏20270806090000: המקור נשמר בחיפוש, ועובר לליד כשסוכן/ת קונה אותו בחנות
    source,
    status: leadOnly ? "paused" : "active",
  };

  // ‏הכתיבה עצמה, התקרה לאותו טלפון וזיהוי הכפילות — הכול בטרנזקציה אחת
  // ב-create_saved_search. הן נשענות על criteria_hash ועל phone_e164
  // שהטריגר במסד מחשב, ולכן אינן יכולות לחיות כאן: כל ניסיון לספור מראש
  // מהקוד הזה היה מחייב לשכפל את normalize_msisdn ואת חישוב ה-hash.
  let { data: result, error } = await serviceClient.rpc("create_saved_search", {
    p_payload: row,
  });

  /* ‏נפילה לאחור לסביבה שטרם הריצה את מיגרציית שיוך המשרד: הפונקציה שם
     אינה מכירה את שני השדות החדשים ופשוט מתעלמת מהם, אבל אם ה-insert שלה
     נופל על עמודה לא מוכרת — עדיף חיפוש שנשמר בלי שיוך מאשר מחפש/ת דירה
     שקיבל/ה שגיאה. */
  if (error && agencyRouting) {
    console.warn("create_saved_search with agency failed, retrying unattributed:", error.message);
    const { agency_id: _a, assigned_agent_id: _b, ...plain } = row;
    ({ data: result, error } = await serviceClient.rpc("create_saved_search", {
      p_payload: plain,
    }));
  }

  if (error) return json({ error: "db_error", detail: error.message }, 500);

  /* ‏create_saved_search אינה מכירה את עמודות היריד, ולכן הן נכתבות אחריה.
     אם הכתיבה נכשלת (מסד שטרם הריץ את המיגרציה) החיפוש מושהה - חיפוש רגיל
     פעיל היה שולח נכסים שאינם ביריד למי שאישר/ה רק את היריד. */
  if (openHouseOnly && result?.search_id && !result?.duplicate) {
    const { error: ohErr } = await serviceClient.from("saved_searches").update({
      open_house_only: true,
      marketing_consent_at: new Date().toISOString(),
      consent_text: consentText,
      consent_version: consentVersion,
    }).eq("id", result.search_id);
    if (ohErr) {
      console.warn("open_house_only update failed, pausing search:", ohErr.message);
      await serviceClient.from("saved_searches").update({ status: "paused" }).eq("id", result.search_id);
      return json({ error: "not_ready" }, 503);
    }
  }

  // מה שהמסד באמת עשה, ולא מה שביקשנו ממנו: פונקציה ישנה מחזירה בלי השדות
  // האלה, וגם הסכמה חסרה מאפסת שם את השיוך.
  const assignedAgencyId: string | null = result?.agency_id ?? null;
  const assignedAgentId: string | null = result?.assigned_agent_id ?? null;

  const statusMap: Record<string, number> = {
    too_many_searches: 409,
    invalid_criteria: 400,
  };
  if (result?.error) return json(result, statusMap[result.error] ?? 400);

  /* רישום הניתוב.
     ‏חיפוש שמור נכנס למדף לידי מחפשי הדירה רק אם התקיימו *שני* תנאים: אישור
     מפורש ליצירת קשר, וציון התעניינות מעל הרף. הבדיקה כאן היא מול המדף עצמו
     ‏(saved_search_leads_public) ולא מול חישוב מקביל — מדף שמסנן אחרת מהבדיקה
     הוא בדיוק המצב שבו הליד נעלם בלי שאיש ידע.

     כפילות (‏duplicate) אינה נרשמת: לא נוצר ליד חדש, ואין מה לנתב. */
  if (result?.search_id) {
    await stampVisitAttr(
      (attr) => serviceClient.from("saved_searches").update(attr).eq("id", result.search_id),
      body,
    );
    if (!result.duplicate) await writeClickIds(serviceClient, "saved_search", result.search_id, body);
    /* ב2: חיפוש ששויך לסוכן/ת הופך גם לכרטיס לקוח/ה עם התראה שמובילה אליו.
       הכתיבה אחרי השמירה ולא בתוכה, וכשלה אינו מפיל את הבקשה: המחפש/ת כבר
       נרשם/ה, והסוכן/ת עדיין מקבל/ת את הליד כמו קודם (מסד שטרם הריץ את
       המיגרציה מחזיר כאן "function does not exist"). */
    if (!result.duplicate && assignedAgentId && consent) {
      const { error: cardErr } = await serviceClient.rpc("client_from_saved_search", {
        p_search_id: result.search_id,
      });
      if (cardErr) console.warn("client_from_saved_search failed:", cardErr.message);
    }
    /* ליד של משרד אינו נמדד מול המדף: הוא לא אמור להיות שם, ויש לו נמען
       אחד ידוע. שלושת המצבים שנשארו הם של ליד הפלטפורמה כמו קודם. */
    const assigned = !!assignedAgencyId;
    const agents = (!assigned && consent) ? await audienceSize(serviceClient, "agent_buyer") : 0;
    let onShelf = false;
    if (!assigned && consent && agents > 0) {
      const { data: shelfRow } = await serviceClient
        .from("saved_search_leads_public").select("id").eq("id", result.search_id).maybeSingle();
      onShelf = !!shelfRow;
    }

    await logLeadRouting(serviceClient, {
      source: normalizeSource(body.source, assigned ? `${pageSource}_buyer_wizard` : "homepage_search_agent", trusted),
      lead_kind: "agent_buyer",
      lead_table: "saved_searches",
      lead_id: result.search_id,
      routing: assigned ? "assigned" : !consent ? "no_consent" : onShelf ? "shelf" : "unrouted",
      recipients: assigned ? 1 : Math.max(agents, 0),
      reason: assigned
        // משרד בלי אף חבר/ת צוות פעיל/ה: הליד שלו, אבל אין למי להתריע
        ? (assignedAgentId ? null : "agency_without_active_member")
        : !consent
          ? "visitor_declined_agent_contact"
          : onShelf
            ? null
            : agents > 0
              ? "below_min_intent"
              : "no_active_agents",
      summary: [row.label, dealType === "rent" ? "להשכרה" : "למכירה",
                category === "commercial" ? "מסחרי" : null,
                openHouseOnly ? "רק יריד הבתים הפתוחים" : null,
                leadOnly ? "בלי התראות" : null].filter(Boolean).join(" · "),
      deal_type: dealType,
      city: cities[0] ?? null,
      neighborhood_id: neighborhoodIds[0] ?? null,
      property_type: propertyTypes[0] ?? null,
      assigned_agent_id: assignedAgentId,
    });
  }

  // ‏assigned_to_agency אומר לדף המשרד אם הפרטים באמת הגיעו למשרד, כדי
  // שמסך הסיום לא יבטיח משהו שלא קרה (הסכמה שלא ניתנה, ‏slug לא מוכר).
  return json({ ...result, assigned_to_agency: !!assignedAgencyId }, 200);
});
