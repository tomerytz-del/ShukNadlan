import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { attachToOpenLead, metaAdsSourceLabel } from "../_shared/lead-dedupe.ts";
import { duplicateLeadBody, leadInsertRetryable, ownerPhoneAttach, pageLeadInsertAttempts } from "../_shared/lead-attach-plan.ts";
import {
  audienceSize,
  logLeadRouting,
  normalizeSource,
  resolveAgencyRouting,
  resolveAgentRouting,
  cleanExternalRef,
  isInternalCaller,
  socialSourceLabel,
} from "../_shared/lead-routing.ts";
import { writeVisitInsert, writeClickIds } from "../_shared/visit-attr.ts";

// מודול 2 §5 — מנגנון התאמה/הפצה ללידי בעל-נכס (owner_inbound).
// רץ עם service_role — צריך לקרוא חוצי-סוכנים (agent_lead_preferences של כל הסוכנים
// המתאימים, לא רק של הקורא), משהו RLS פר-שורה רגיל חוסם (מודול 6 §2.1).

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

// קלט חופשי מדף הבית — גוזרים אורך וזורקים ערכים לא-טקסטואליים, כדי שלא
// ייכנס ל-raw_message זבל שיישלח בהמשך ב-SMS/התראה לסוכן.
function cleanText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

// מפרט הנכס שהאשף בדף הבית אוסף: חדרים, מצב, ומאפיינים (ממ\"ד/מרפסת/מעלית).
// נשמר בנפרד מהכתובת כי הוא לא מזהה את בעל הנכס — הסוכן רואה אותו גם בליד מוסתר.
//
// ‏note הוא שדה חופשי קצר שהכלי ששלח את הליד מוסיף לעצמו — כרגע רק מחשבון
// התשואה בדף המשרד, ששולח דרכו את המספרים שהגולש/ת הזין/ה. הוא נכנס
// ל-property_details ולא ל-raw_message כי אין בו PII, ולכן הוא מוצג לסוכן/ת
// כבר בליד המוסתר — וזה כל הערך שלו: בלי המספרים אי אפשר לדעת על מה לחזור.
//
// ‏subtype ו-sizeSqm באים מנכס מסחרי: property_type שלו הוא 'מסחרי' (הערך
// שהניתוב משווה להעדפות הסוכנים), ולכן "משרד" או "חנות" והשטח נכנסים לכאן,
// במקום החדרים.
function buildPropertyDetails(
  rooms: unknown,
  condition: unknown,
  features: unknown,
  note?: unknown,
  subtype?: unknown,
  sizeSqm?: unknown,
): string | null {
  const parts: string[] = [];
  const noteText = cleanText(note, 180);
  if (noteText) parts.push(noteText);
  const subtypeText = cleanText(subtype, 40);
  if (subtypeText) parts.push(subtypeText);
  const size = Number(sizeSqm);
  if (Number.isFinite(size) && size > 0 && size < 1_000_000) parts.push(`${Math.round(size)} מ״ר`);
  const roomsText = cleanText(String(rooms ?? ""), 10);
  if (roomsText) parts.push(`${roomsText} חדרים`);
  const conditionText = cleanText(condition, 40);
  if (conditionText) parts.push(conditionText);
  if (Array.isArray(features)) {
    const clean = features.map((f) => cleanText(f, 30)).filter(Boolean).slice(0, 8);
    if (clean.length > 0) parts.push(clean.join(", "));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

// ---------------------------------------------------------------------------
// ליד שהגיע מדף משרד מסוים
//
// ‏agency_slug נשלח משני הווידג'טים של דף המשרד שנקלטים כאן — הערכת השווי
// ומחשבון התשואה. כשהוא מגיע, כל מנגנון ההתאמה והרוטציה נעקף: הליד שייך
// למשרד שבדף שבו הגולש/ת בחר/ה להשאיר פרטים, ולא למי שתורו הגיע. הוא
// משויך למנהל/ת המשרד, ובמסלול בתשלום נפתח מיד (‏status='unlocked') —
// אין מה לרכוש ואין מה לחכות לו. ב-Pay&GO הוא נכנס מוסתר ונספר במכסת
// הפניות החודשית, כי זה בדיוק מה שהמסלול הזה מוכר.
//
// ‏resolveAgencyRouting יושבת ב-_shared: הווידג'ט השלישי בדף (התאמת נכס)
// נקלט ב-saved-search-intake וצריך בדיוק את אותה תשובה.
// ---------------------------------------------------------------------------

async function getConfigValue(supabase: any, key: string, fallback: number) {
  const { data } = await supabase.from("pricing_config").select("value").eq("key", key).maybeSingle();
  return data?.value ?? fallback;
}

/* המועמדים לליד בעלים של הפלטפורמה: קודם סוכנים בתשלום (mid/premium); אם אין
   אף אחד/ת שמתאים/ה לסוג הנכס ולעסקה - גם Pay&GO (9.11.2026), שפותח/ת את
   הליד ב-ppl_price_owner_free (claim_lead). זו המשמעות המעשית של "המנויים
   רואים קודם": אין כאן מאגר, כל ליד מנותב לסוכן/ת אחד/ת. עד היום ליד בלי
   סוכן/ת בתשלום מתאים/ה נשאר לא מנותב, כלומר אבד. */
async function findCandidateAgentIds(
  supabase: any,
  neighborhoodId: string | null,
  propertyType: string,
  dealType: string,
): Promise<string[]> {
  const paid = await findCandidateAgentIdsIn(supabase, ["mid", "premium"], neighborhoodId, propertyType, dealType);
  if (paid.length) return paid;
  return findCandidateAgentIdsIn(supabase, ["free"], neighborhoodId, propertyType, dealType);
}

async function findCandidateAgentIdsIn(
  supabase: any,
  tiers: string[],
  neighborhoodId: string | null,
  propertyType: string,
  dealType: string,
): Promise<string[]> {
  const { data: eligibleAgents, error: e1 } = await supabase
    .from("agency_members")
    .select("id")
    .in("tier", tiers)
    .eq("active", true)
    // מי שאינו/ה סוכן/ת פעיל/ה (מנהל/ת שאינו/ה מקבל/ת לידים, docs/teams.md) יוצא/ת כבר
    // כאן, כמו ב-order_lead_candidates: null נחשב פעיל. הסינון במקור ולא רק בסידור,
    // כי מועמד/ת יחיד/ה אינו/ה עובר/ת בסידור בכלל, וכשכל בעלי המסלול בתשלום אינם
    // פעילים הליד צריך לרדת ל-Pay&GO ולא להיעצר.
    .or("is_active_agent.is.null,is_active_agent.eq.true");
  if (e1) throw e1;
  const eligibleIds: string[] = (eligibleAgents ?? []).map((a: any) => a.id);
  if (eligibleIds.length === 0) return [];

  const { data: prefs, error: e2 } = await supabase
    .from("agent_lead_preferences")
    .select("agent_id, preferred_neighborhoods")
    .eq("active", true)
    .in("agent_id", eligibleIds)
    .contains("preferred_property_types", [propertyType])
    .contains("preferred_deal_types", [dealType]);
  if (e2) throw e2;

  if (neighborhoodId) {
    return (prefs ?? [])
      .filter((p: any) => (p.preferred_neighborhoods ?? []).includes(neighborhoodId))
      .map((p: any) => p.agent_id);
  }
  return (prefs ?? []).map((p: any) => p.agent_id);
}

// סדר התור של המועמדים.
//
// הסדר קבוע (לפי id), דרך order_lead_candidates ב-DB, שגם מוציאה את מי שאינו/ה
// סוכן/ת פעיל/ה. הדירוג אינו משתתף מ-20280101090000: הרוטציה למטה לוקחת את מי
// שבא/ה אחרי last_agent_id, וסדר שמשתנה בין ליד לליד (ציון שמתעדכן כל יום)
// מדלג על חלק ומגיש לאחרים פעמיים. סדר קבוע הוא מה שהופך אותה למחזור שווה.
//
// אם הקריאה נכשלת חוזרים למיון מקומי: עדיף חלוקה מלאה מאשר ליד שנתקע.
async function orderCandidates(supabase: any, candidateIds: string[]): Promise<string[]> {
  const unique = [...new Set(candidateIds)];
  try {
    const { data, error } = await supabase.rpc("order_lead_candidates", { p_agent_ids: unique });
    if (error) throw error;
    // רשימה קצרה יותר, וגם ריקה, היא תשובה תקינה ולא תקלה: ה-RPC מוציאה את מי
    // שאינו/ה סוכן/ת פעיל/ה. לגיבוי נופלים רק על שגיאה או על תשובה שאינה מערך.
    if (Array.isArray(data)) return data;
    console.warn("order_lead_candidates returned unexpected shape, falling back to id sort");
  } catch (err) {
    console.warn("order_lead_candidates failed, falling back to id sort:", String(err));
  }
  return unique.sort();
}

async function pickViaRotation(
  supabase: any,
  neighborhoodId: string | null,
  propertyType: string,
  tierLabel: string,
  candidateIds: string[],
): Promise<string | null> {
  if (candidateIds.length === 0) return null;
  if (candidateIds.length === 1) return candidateIds[0];

  const sorted = await orderCandidates(supabase, candidateIds);
  if (sorted.length === 0) return null;

  const { data: rotationRow } = await supabase
    .from("lead_distribution_rotation")
    .select("last_agent_id")
    .eq("neighborhood_id", neighborhoodId)
    .eq("property_type", propertyType)
    .eq("tier", tierLabel)
    .maybeSingle();

  let nextIndex = 0;
  const lastAgentId = rotationRow?.last_agent_id;
  if (lastAgentId) {
    // האחרון/ה בתור כבר אינו/ה ברשימה (יצא/ה מהמועמדים): ממשיכים ממי שבא/ה
    // אחריו/ה בסדר ה-id, ולא חוזרים לראש הרשימה.
    const lastIdx = sorted.indexOf(lastAgentId);
    const after = lastIdx >= 0 ? lastIdx + 1 : sorted.findIndex((id) => id > lastAgentId);
    nextIndex = after < 0 ? 0 : after % sorted.length;
  }
  const chosen = sorted[nextIndex];

  await supabase.from("lead_distribution_rotation").upsert(
    {
      neighborhood_id: neighborhoodId,
      property_type: propertyType,
      tier: tierLabel,
      last_agent_id: chosen,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "neighborhood_id,property_type,tier" },
  );

  return chosen;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders() });
  }
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const {
    city, neighborhood_id, property_type, deal_type, address, rooms, condition, features,
    name, phone, agency_slug, agent_slug, intent, note, property_subtype, size_sqm,
  } = body;

  if (!city || !property_type || !deal_type || !name || !phone) {
    return json({ error: "missing_fields", required: ["city", "property_type", "deal_type", "name", "phone"] }, 400);
  }
  if (!["sale", "rent"].includes(deal_type)) {
    return json({ error: "invalid_deal_type" }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // ליד מגבריאלה (‏social-lead-intake) או מטופס מטא (‏meta-leads), קורא
  // פנימי בלבד: המקור נכתב לליד עצמו ולא רק ליומן, עם תווית לסוכן/ת
  // ו-external_ref. ‏meta_ads_owner_form בלי זה נשאר null ונעלם מבקרת הלידים.
  const trusted = isInternalCaller(req);
  const inboundSource = normalizeSource(body.source, "", trusted);
  const socialLabel = socialSourceLabel(inboundSource);
  const metaLabel = metaAdsSourceLabel(inboundSource);
  const trackedLabel = socialLabel || metaLabel;
  const externalRef = trackedLabel ? cleanExternalRef(body.external_ref) : null;
  if (externalRef) {
    const { data: dup } = await supabase.from("leads").select("id")
      .eq("source", inboundSource).eq("external_ref", externalRef).maybeSingle();
    if (dup) return json({ success: true, duplicate: true, lead_id: dup.id });
  }

  try {
    // הכתובת המדויקת היא PII ולכן היא ב-raw_message (נחשף רק בפתיחה),
    // ומפרט הנכס ב-property_details (גלוי גם בליד מוסתר).
    const cleanAddress = cleanText(address, 160);
    const propertyDetails = buildPropertyDetails(rooms, condition, features, note, property_subtype, size_sqm);
    const rawMessage = [cleanAddress, propertyDetails].filter(Boolean).join(" · ") || null;
    // ‏intent מבדיל בין שני הכלים בדף המשרד ובדף הסוכן/ת. אשף הערכת השווי
    // הוא בעל/ת נכס (‏owner_inbound); מחשבון התשואה הוא פנייה על נכס
    // (‏property_inquiry). בלי דף משרד/סוכן/ת הליד נשאר owner_inbound.
    const preferredType = intent === "investment" ? "property_inquiry" : "owner_inbound";

    let matchedAgentId: string | null = null;
    let matchType: "neighborhood" | "fallback" | "none" | "agency_page" | "agent_page" = "none";

    // שלב 0: ליד מדף סוכן/ת או מדף משרד — שייך לדף שבו נמסרו הפרטים, ולכן
    // עוקף את ההתאמה כולה. דף הסוכן/ת נבדק ראשון: הוא הצר מבין השניים, והוא
    // שולח את ה-slug של המשרד לצדו רק כרשת ביטחון לפרופיל בלי slug משלו.
    // קריאה בלבד - הרוטציה (כתיבה) מתחילה רק אחרי בדיקת הכפילות לפי טלפון.
    const agentRouting = await resolveAgentRouting(supabase, agent_slug);
    const agencyRouting = agentRouting ?? await resolveAgencyRouting(supabase, agency_slug);
    const pageSource = agentRouting ? "agent_page" : "agency_page";
    const insertedType = agencyRouting ? preferredType : "owner_inbound";

    /* owner_inbound בלבד, ורק מקורא פנימי (isInternalCaller). מחשבון תשואה
       הוא property_inquiry בלי נכס. בלי אותה כתובת (עיר + רחוב, ומספר בית
       אם נכתב) אין הצמדה: נכס שני היה נבלע בראשון. דף משרד או סוכן/ת מצמיד
       רק לאותו שולחן. פניית פלטפורמה בלי slug אינה נצמדת לליד של דף.
       מהדפדפן התוכנית היא null: insert רגיל, בלי duplicate ובלי lead_id
       של ליד אחר. ליד שכבר פתוח מקבל התראת "פנייה נוספת" רק אחרי שהעדכון
       הצליח, בלי רוטציה. */
    const plan = ownerPhoneAttach({
      trusted,
      insertedType,
      phone,
      agencyId: agencyRouting?.agencyId ?? null,
      agentId: agencyRouting?.agentId ?? null,
      city: typeof city === "string" ? city : null,
      address: cleanAddress,
      source: inboundSource || null,
      externalRef,
      message: rawMessage,
      sourceLabel: trackedLabel,
    });
    const merged = plan ? await attachToOpenLead(supabase, plan) : null;
    if (merged) return json(duplicateLeadBody(merged.lead_id));

    // שלב 1: התאמה שכונתית מדויקת (מודול 2 §5, שלב 3a)
    if (!agencyRouting && neighborhood_id) {
      const candidates = await findCandidateAgentIds(supabase, neighborhood_id, property_type, deal_type);
      if (candidates.length > 0) {
        matchedAgentId = await pickViaRotation(supabase, neighborhood_id, property_type, "mid_or_premium", candidates);
        if (matchedAgentId) matchType = "neighborhood";
      }
    }

    // שלב 2: fallback — אותו סוג-עסקה/נכס, כל שכונה אחרת (שלב 3b)
    if (!agencyRouting && !matchedAgentId) {
      const fallbackCandidates = await findCandidateAgentIds(supabase, null, property_type, deal_type);
      if (fallbackCandidates.length > 0) {
        matchedAgentId = await pickViaRotation(supabase, null, property_type, "fallback", fallbackCandidates);
        if (matchedAgentId) matchType = "fallback";
      }
    }

    let matchedAgencyId: string | null = null;
    if (agencyRouting) {
      matchedAgentId = agencyRouting.agentId;
      matchedAgencyId = agencyRouting.agencyId;
      matchType = pageSource;
    } else if (matchedAgentId) {
      const { data: agentRow } = await supabase
        .from("agency_members")
        .select("agency_id")
        .eq("id", matchedAgentId)
        .single();
      matchedAgencyId = agentRow?.agency_id ?? null;
    }

    const exclusivityHours = await getConfigValue(supabase, "owner_lead_exclusivity_hours", 12);

    // שלב 4: הליד הוא מוסתר תמיד (גם ל-Premium) — מודול 2 §6.
    // היוצא מן הכלל הוא ליד מדף משרד או מדף סוכן/ת: הוא לא נמכר לאיש, ולכן
    // במסלול בתשלום הוא נכנס פתוח ומי שהדף שייך לו/ה רואה/ה שם וטלפון מיד.
    //
    // **ב-Pay&GO הוא נכנס מוסתר**, ולא מפני שהוא שייך למישהו אחר אלא מפני
    // שהמסלול הזה נמכר כ"10 פניות חינם בחודש מכל המקורות יחד, ואז ₪25
    // לפנייה". ליד שנפתח כאן מעצמו היה עוקף את המונה — כלומר מקור אחד שבו
    // Pay&GO מקבל/ת פניות ללא הגבלה וללא עלות, בלי שאיש התכוון לכך ובלי
    // שמשהו היה מתלונן. הפתיחה עצמה, המכסה והמחיר יושבים ב-claim_lead.
    const paidTier = agencyRouting?.tier === "mid" || agencyRouting?.tier === "premium";
    const baseRow: Record<string, unknown> = {
      deal_type,
      agent_id: matchedAgentId,
      agency_id: matchedAgencyId,
      status: agencyRouting && paidTier ? "unlocked" : "masked",
      raw_name: name,
      raw_phone: phone,
      raw_message: rawMessage,
      property_details: propertyDetails,
      city,
      neighborhood_id: neighborhood_id ?? null,
      property_type,
    };

    /* סדר הניסיונות. ליד רגיל של הפלטפורמה נשאר שורה אחת, בלי source.
       ליד מדף נושא source בכל ניסיון. ניסיון בלי source שמר ליד של דף
       עם עמודה ריקה. הניסיון האחרון מוריד רק את סוג הליד ל-owner_inbound,
       אם property_inquiry אינו חוקי בסביבה. השיוך והפתיחה זהים.
       שגיאה חולפת עם SQLSTATE מהרשימה מנסה את אותה שורה פעם נוספת.
       בלי SQLSTATE, וגם אילוץ, עוברים לשורה הבאה בלי ניסיון שני. */
    /* הסכמה עם חותמת זמן (‏docs/proposals/fair_signup_and_lead_consent.sql, ממתינה לאישור): כרטיס "חושבים למכור?" בהחלקה שולח
       את הנוסח שאושר; הזמן נכתב כאן ולעולם לא מהדפדפן. רק בניסיון הראשון של
       כל מסלול - מסד שטרם הריץ את המיגרציה נסוג לשורה בלעדיה ולא מפיל ליד. */
    const consent: Record<string, unknown> = body.consent_contact === true
      ? {
        consent_contact_at: new Date().toISOString(),
        consent_text: typeof body.consent_text === "string" ? body.consent_text.slice(0, 400) : null,
        consent_version: typeof body.consent_version === "string" && /^[a-z0-9-]{1,20}$/.test(body.consent_version)
          ? body.consent_version : null,
      }
      : {};
    const hasConsent = Object.keys(consent).length > 0;
    // מקור שנכתב ל-leads.source גם במסלול הפלטפורמה (ולא רק ליומן): בלעדיו
    // ליד מההחלקה נעלם בדוח הערוצים
    const platformSource = normalizeSource(body.source, "", trusted);
    const ownSource = ["swipe_seller", "sell_page", "sell_page_agent"].includes(platformSource) ? platformSource : "";
    const attempts: Record<string, unknown>[] = agencyRouting
      ? [
        ...(hasConsent ? [{ ...baseRow, lead_type: preferredType, source: ownSource || pageSource, ...consent }] : []),
        ...pageLeadInsertAttempts(baseRow, preferredType, pageSource),
      ]
      : trackedLabel
      ? [
        { ...baseRow, lead_type: "owner_inbound", source: inboundSource, source_detail: trackedLabel, external_ref: externalRef },
        { ...baseRow, lead_type: "owner_inbound" },
      ]
      : ownSource || hasConsent
      ? [
        ...(hasConsent ? [{ ...baseRow, lead_type: "owner_inbound", ...(ownSource ? { source: ownSource } : {}), ...consent }] : []),
        ...(ownSource ? [{ ...baseRow, lead_type: "owner_inbound", source: ownSource }] : []),
        { ...baseRow, lead_type: "owner_inbound" },
      ]
      : [{ ...baseRow, lead_type: "owner_inbound" }];

    let lead: any = null;
    let leadErr: any = null;
    for (const row of attempts) {
      let retried = false;
      for (;;) {
        ({ data: lead, error: leadErr } = await writeVisitInsert(
          (payload) => supabase.from("leads").insert(payload).select().single(),
          row,
          body,
        ));
        if (!leadErr) break;
        // אותה פנייה מהרשתות במקביל: הליד כבר קיים - לא לנסות שורה בלי המקור
        if (externalRef && (leadErr as any).code === "23505") {
          const { data: dup } = await supabase.from("leads").select("id")
            .eq("source", inboundSource).eq("external_ref", externalRef).maybeSingle();
          if (dup) return json({ success: true, duplicate: true, lead_id: dup.id });
        }
        if (retried || !leadInsertRetryable((leadErr as { code?: string }).code)) break;
        retried = true;
      }
      if (!leadErr) break;
    }

    if (leadErr) return json({ error: "db_error", detail: leadErr.message }, 500);

    await writeClickIds(supabase, "lead", lead?.id, body);

    /* רישום הניתוב — ומה קורה כשאין למי להפנות.
       ‏עד היום ליד שלא נמצא לו סוכן/ת נשמר עם agent_id ריק, וההודעה על כך
       הוחזרה לדפדפן של הפונה: המקום היחיד שבו היא חסרת ערך. מכאן היא נרשמת
       ‏ב-lead_routing_log, ומנהל/ת הפלטפורמה מקבל/ת התראה.

       שלושה מצבים נפרדים, ולא אחד: ליד מדף משרד שאין לו מנהל/ת פעיל/ה גם
       הוא ליד תקוע — אבל מסיבה אחרת לגמרי מזו של ליד פלטפורמה בלי סוכנים
       מתאימים, והתשובה לשתיהן שונה. */
    const routedAgentId = matchedAgentId;
    /* קהל המנויים (lead_audience_size סופרת mid/premium). מ-9.11.2026 גם free
       מועמד/ת כשאין מנוי/ה מתאים/ה, ולכן "אין סוכנים זכאים" נכון רק כשאין גם
       סוכן/ת free פעיל/ה עם העדפות; אחרת הסיבה היא ההעדפות. */
    const audience = await audienceSize(supabase, "agent_owner");
    const { count: freeAudience } = routedAgentId ? { count: 0 } : await supabase
      .from("agency_members").select("id", { count: "exact", head: true })
      .eq("tier", "free").eq("active", true)
      .or("is_active_agent.is.null,is_active_agent.eq.true");
    await logLeadRouting(supabase, {
      source: normalizeSource(
        body.source,
        agencyRouting
          ? (intent === "investment"
            ? `${pageSource}_yield_calc`
            : `${pageSource}_owner_wizard`)
          : "homepage_owner_wizard",
        trusted,
      ),
      lead_kind: "agent_owner",
      lead_table: "leads",
      lead_id: lead.id,
      routing: routedAgentId ? "assigned" : "unrouted",
      recipients: routedAgentId ? 1 : Math.max(audience, 0),
      reason: routedAgentId
        ? null
        : agencyRouting
          ? "agency_without_active_member"
          : audience > 0 || (freeAudience ?? 0) > 0
            ? "no_matching_agent_preferences"
            : "no_eligible_agents",
      summary: [
        deal_type === "rent" ? "להשכרה" : "למכירה",
        property_type,
        city,
        propertyDetails,
      ].filter(Boolean).join(" · "),
      city,
      neighborhood_id: neighborhood_id ?? null,
      deal_type,
      property_type,
      assigned_agent_id: routedAgentId,
    });

    // TODO שלב המשך: חיבור notification_service (Push+CRM→SMS→WhatsApp, מודול 6 §4)
    // כרגע רק יוצר את הליד ומשיב מי שובץ, ללא שליחת התראה בפועל.

    return json({
      success: true,
      lead_id: lead.id,
      match_type: matchType,
      matched_agent_id: matchedAgentId,
      matched_agency_id: matchedAgencyId,
      exclusivity_hours: agencyRouting ? 0 : exclusivityHours,
      note: agentRouting
        ? paidTier
          ? "ליד מדף הסוכן/ת - שויך לסוכן/ת ונפתח מיד, ללא עלות"
          : "ליד מדף הסוכן/ת - שויך לסוכן/ת ונשמר מוסתר; הפתיחה נספרת במכסת הפניות החודשית"
        : agencyRouting
        ? paidTier
          ? "ליד מדף המשרד - שויך למנהל/ת המשרד ונפתח מיד, ללא עלות"
          : "ליד מדף המשרד - שויך למנהל/ת המשרד ונשמר מוסתר; הפתיחה נספרת במכסת הפניות החודשית"
        : matchedAgentId
          ? "הליד שויך ונשמר במצב מוסתר (masked). שליחת התראה בפועל עדיין לא מוטמעת בשלב זה"
          : "לא נמצא סוכן/ת מתאים/ה כרגע (בתשלום ואז Pay&GO) - הליד נשמר ללא שיוך",
    });
  } catch (err: any) {
    return json({ error: "unhandled", detail: String(err?.message ?? err) }, 500);
  }
});
