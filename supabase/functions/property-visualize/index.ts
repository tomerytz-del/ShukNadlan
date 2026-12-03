import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { writeVisitInsert, writeClickIds } from "../_shared/visit-attr.ts";
import { logAiUsage } from "../_shared/ai-usage.ts";
import { clientIp, hashIp, SHARED_IP_HASH } from "../_shared/fair-contact.ts";
import {
  buildCommercialPrompt,
  buildPrivatePrompt,
  corsHeaders,
  DEFAULT_STYLE,
  ensureTagged,
  isLandType,
  isStyleKey,
  json,
  pickCommercialSources,
  pickPrivateSources,
  prerenderAllStylesOn,
  privateTargetsFor,
  queueOtherStyles,
  STYLE_KEYS,
  renderModeFor,
  runVisualizationJob,
  sourceStillFits,
  type CommercialTarget,
  type PrivateTarget,
  type StyleKey,
  type WorkItem,
} from "../_shared/visualization.ts";

// ============================================================================
// הדמיית נכס לפי דרישת הגולש/ת — הצד ה"חי" של המנגנון ההיברידי.
//
// ‏POST { property_id, style?, business_type?, business_description?, name?, phone? }
// ‏name/phone נדרשים בנכס מסחרי בלבד — ראו נקודה 1 למטה.
// מחזיר מיד { ok, job_id, ready } והעיבוד ממשיך ברקע; הפרונט עושה polling דרך
// ‏rpc('visualization_job_status', { p_job_id }).
//
// שלוש נקודות שכדאי להכיר לפני שנוגעים כאן:
//
//   1. הפרטים נדרשים בנכס מסחרי בלבד. מי שמדמה עסק מתאר מה הוא מתכוון לעשות
//      בנכס — פנייה בפועל — והליד נוצר לפני ההדמיה ולא אחריה, ונכנס לאותו
//      מסלול tier של property-inquiry-intake. בנכס פרטי אין דרישה כזאת:
//      ארבעת הסגנונות זהים לכל הנכס ומשרתים כל מבקר/ת אחריו, ומסך שדורש שם
//      וטלפון לפני שרואים אותם הוא מחסום לפני הערך ולא אחריו. בקשה בלי
//      פרטים פשוט לא מייצרת ליד.
//   2. הדמיה פרטית שכבר קיימת לא נוצרת מחדש. שני גולשים שביקשו "סלון בסגנון
//      ים תיכוני" מקבלים את אותה תמונה — הליד נרשם פעמיים, ה-API נקרא פעם אחת.
//      זה מה שהופך את המודל ההיברידי לזול יותר מ-batch מראש.
//   3. הזכאות נקבעת ב-DB (property_visualizations_enabled) ולא כאן, כדי שלא
//      יהיו שתי הגדרות שונות ל"מי זכאי".
// ============================================================================

// סוג עסק הוא טקסט חופשי, ו"בית קפה" ו"בית  קפה." הם אותה בקשה. הנרמול
// הזה זהה ל-bizKey() ב-assets/property.js, שמקבץ לפיו את השבבים בדף הנכס.
function businessKey(s: unknown): string {
  return String(s ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/["'`׳״.,!?()\-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// בלם לגולש/ת: עד 10 בקשות שמייצרות הדמיה ב-24 שעות, לפי מכשיר **או** IP.
// ההדמיה מקאש ובקשה שנכשלה אינן נספרות.
const VISITOR_DAILY_CAP = 10;
const VISITOR_LIMIT_MESSAGE = "הגעתם למכסה היומית של ההדמיות. נשמח לראותכם מחר ✨";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "gemini_not_configured" }, 500);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const { property_id, style, business_type, business_description, name, phone } = body ?? {};
  if (!property_id) return json({ error: "missing_property_id" }, 400);

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // ---- זכאות ------------------------------------------------------------
  const { data: enabled } = await supabase.rpc("property_visualizations_enabled", {
    p_property_id: property_id,
  });
  if (!enabled) {
    return json({ error: "not_available", message: "הדמיות זמינות רק בנכסים של סוכני Premium" }, 403);
  }

  // ‏**ה-embed נושא את שם המפתח הזר במפורש.** מאז ‏referred_by (‏#508) יש
  // ל-properties שני מפתחות זרים ל-agency_members, ו-‎agency_members(tier)‎
  // בלי רמז נכשל ב-PGRST201 — השאילתה כולה, לא רק ה-embed. ‏data יצא null,
  // והפונקציה ענתה property_not_found על כל נכס: אף הדמיה לפי דרישה לא
  // נוצרה מאז, והדף הראה "לא הצלחנו ליצור את ההדמיה כרגע".
  const { data: property, error: propErr } = await supabase
    .from("properties")
    .select("id, title, category, property_type, rooms, size_sqm, area_sqm, city, deal_type, agency_id, agent_id, images, agency_members!properties_agent_id_fkey(tier)")
    .eq("id", property_id)
    .single();
  if (propErr && propErr.code !== "PGRST116") {
    console.error("property-visualize: שליפת הנכס נכשלה", propErr);
    return json({ error: "db_error", detail: propErr.message }, 500);
  }
  if (!property) return json({ error: "property_not_found" }, 404);

  // מגרש וקרקע אינם ניתנים להדמיה — ראו isLandType. דף הנכס לא מציג להם את
  // הטופס בכלל, וכאן נסגרת גם הדרך הישירה לפונקציה.
  if (isLandType(property.property_type)) {
    return json({
      error: "land_not_supported",
      message: "לנכסי קרקע מוצג מידע תכנוני במקום הדמיה",
    }, 400);
  }

  // ---- בלם קצב ----------------------------------------------------------
  // ‏Gemini עולה כסף לכל קריאה, והנכס פתוח לכל האינטרנט. הבלם הוא פר נכס ליום
  // ולא פר גולש/ת, כי אין לנו זהות אמינה של גולש/ת בצד הזה.
  const { data: capRow } = await supabase
    .from("pricing_config")
    .select("value")
    .eq("key", "visualization_ondemand_daily_cap")
    .maybeSingle();
  const dailyCap = Number(capRow?.value ?? 30);

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: todayCount } = await supabase
    .from("visualization_jobs")
    .select("id", { count: "exact", head: true })
    .eq("property_id", property_id)
    .eq("trigger_source", "ondemand")
    .gte("created_at", since);

  if ((todayCount ?? 0) >= dailyCap) {
    return json({ error: "rate_limited", message: "הנכס הזה הגיע למכסת ההדמיות היומית. נסו שוב מחר." }, 429);
  }

  const isPrivate = property.category === "residential";
  const kind = isPrivate ? "private_room" : "commercial_business";

  // נכס להשכרה מקבל הלבשת בית ולא שיפוץ — ראו RenderMode ב-_shared. המצב
  // נשמר על כל שורה: הוא חלק ממפתח הייחודיות, ומה שמחליט אילו הדמיות
  // קיימות הוא (מטרה, סגנון, **מצב**) ולא רק השניים הראשונים. בלעדיו נכס
  // שהוחלף בו deal_type היה מקבל "כבר קיים" על הדמיות של המצב הישן.
  // בהדמיה מסחרית אין מצב — הוא נגזר מסוג העסק ולא מסוג העסקה — והעמודה
  // נשארת בברירת המחדל שלה.
  const mode = renderModeFor(property.deal_type);

  // ---- מי נדרש/ת לפרטים -------------------------------------------------
  // נכס פרטי: אף אחד. ההדמיה היא המוצר, ומסך שדורש שם וטלפון לפני שרואים
  // אותה הוא מחסום לפני הערך ולא אחריו — ובמסלול הפרטי גם מיותר, כי ארבעת
  // הסגנונות זהים לכל הנכס ומשמשים כל מבקר/ת אחריו. הבלם היחיד שם הוא
  // המכסה היומית פר נכס שלמעלה.
  //
  // נכס מסחרי: כן. מי שמדמה עסק בנכס מסחרי מתאר מה הוא מתכוון לעשות בו,
  // וזו פנייה בפועל ולא סקרנות עיצובית. גם ההדמיה עצמה ייחודית לו ועולה
  // קריאת API לכל בקשה.
  if (!isPrivate && (!name || !phone)) {
    return json({ error: "missing_contact", message: "יש למלא שם וטלפון" }, 400);
  }
  const hasContact = Boolean(name && phone);

  let styleKey: StyleKey | null = null;
  if (isPrivate) {
    styleKey = isStyleKey(style) ? style : DEFAULT_STYLE;
  } else if (!business_type) {
    return json({ error: "missing_business_type", message: "יש לבחור סוג עסק" }, 400);
  }

  // ---- תמונות המקור -----------------------------------------------------
  const images: string[] = Array.isArray(property.images) ? property.images.filter(Boolean) : [];
  if (images.length === 0) return json({ error: "no_images", message: "אין תמונות לנכס הזה" }, 400);

  const tags = await ensureTagged(supabase, apiKey, property_id, images);
  const sizeSqm = property.size_sqm ?? property.area_sqm ?? null;

  const sources: Array<{ target: PrivateTarget | CommercialTarget; url: string; prompt: string }> = [];

  if (isPrivate) {
    const targets: PrivateTarget[] = privateTargetsFor(property.property_type, mode);

    const picked = pickPrivateSources(tags, targets, mode);
    for (const target of targets) {
      const url = picked[target];
      if (!url) continue;
      sources.push({
        target,
        url,
        prompt: buildPrivatePrompt(target, styleKey!, {
          propertyType: property.property_type,
          sizeSqm: sizeSqm ? Number(sizeSqm) : null,
          rooms: property.rooms ? Number(property.rooms) : null,
          mode,
        }),
      });
    }
  } else {
    // הבחירה יושבת ב-_shared ליד pickPrivateSources: שתיהן ההגדרה של "איזו
    // תמונה מדמים", וההעדפות והנפילות שבה הן החלטה מתועדת ולא שתי שורות find.
    const picked = pickCommercialSources(tags, images);
    const targets: CommercialTarget[] = ["exterior", "interior_main"];
    for (const target of targets) {
      const url = picked[target];
      if (!url) continue;
      sources.push({
        target,
        url,
        prompt: buildCommercialPrompt(
          target,
          business_type,
          business_description ?? "",
          sizeSqm ? Number(sizeSqm) : null
        ),
      });
    }
  }

  if (sources.length === 0) {
    return json(
      {
        error: "no_suitable_images",
        message: "לא נמצאו תמונות מתאימות להדמיה בנכס הזה",
        // ‏all_classified: הדף מוריד את התיבה רק כשזו תשובה סופית. צילום שהסיווג שלו נכשל
        // (‏classified_at ריק) ינוסה שוב בבקשה הבאה, ואז "אין ממה לדמות" אינו ידוע עדיין.
        all_classified: tags.length === images.length && tags.every((t: any) => t.classified_at),
      },
      400
    );
  }

  // ---- מה כבר קיים ------------------------------------------------------
  // רק status='done' נחשב שימוש חוזר. שורה שנכשלה או שתקועה ב-processing
  // נוצרת מחדש — עדיף לשלם עוד קריאה מאשר להשאיר גולש/ת מול תמונה חסרה.
  //
  // ‏source_image_url נשלף יחד עם התוצאה: הווילון בדף הנכס משווה כל הדמיה
  // לצילום שהיא נוצרה ממנו, ותשובה בלעדיו הייתה מחזירה את הדף לניחוש.
  let ready: Array<{
    target: string;
    style_key: string | null;
    source_image_url: string;
    result_url: string;
  }> = [];
  if (isPrivate) {
    const { data: existing } = await supabase
      .from("property_visualizations")
      .select("target, style_key, source_image_url, result_url, status")
      .eq("property_id", property_id)
      .eq("kind", "private_room")
      .eq("style_key", styleKey)
      .eq("mode", mode)
      .eq("status", "done");
    /* ‏viz-speed + viz-1115-fix: הדמיה תקפה כל עוד הצילום שלה עדיין בנכס ועדיין מתויג לאותו חדר
       (‏sourceStillFits) - לא רק כשהוא בדיוק הצילום שנבחר היום. עד 1.11 המפתח לא כלל את הצילום כלל,
       ונכס שהחליף צילום הציג הדמיה של צילום שכבר אינו שם. רק שורה כזו נוצרת מחדש למטה (‏todo) */
    ready = (existing ?? [])
      .filter((r: any) => r.result_url && sourceStillFits(tags, r.source_image_url, r.target as PrivateTarget, mode))
      .map((r: any) => ({
        target: r.target,
        style_key: r.style_key,
        source_image_url: r.source_image_url,
        result_url: r.result_url,
      }));
  } else {
    // ‏**גם הדמיה מסחרית נשמרת לבא/ה אחריה.** עד כאן כל בקשה מסחרית ייצרה
    // מחדש, מתוך הנחה שסוג עסק חופשי לא חוזר על עצמו. הוא חוזר: בנכס אחד
    // נוצר "בית קפה" שלוש פעמים ויותר, כי מי שחזר/ה לדף לא מצא/ה את
    // ההדמיה הקודמת וביקש/ה אותה שוב — כל פעם קריאת Gemini בתשלום.
    //
    // ההתאמה היא לפי סוג העסק המנורמל (רווחים, פיסוק, אותיות) ולפי התיאור,
    // ו**רק כשתמונת המקור זהה**: נכס שהחליף תמונות מקבל הדמיה חדשה מהתמונה
    // החדשה, ולא את הישנה מתמונה שכבר איננה בנכס.
    const wanted = businessKey(business_type) + "|" + businessKey(business_description);
    const { data: jobs } = await supabase
      .from("visualization_jobs")
      .select("id, business_type, business_description")
      .eq("property_id", property_id)
      .eq("kind", "commercial_business")
      .order("created_at", { ascending: false })
      .limit(100);
    const jobIds = (jobs ?? [])
      .filter((j: any) =>
        businessKey(j.business_type) + "|" + businessKey(j.business_description) === wanted
      )
      .map((j: any) => j.id);

    if (jobIds.length) {
      const { data: prior } = await supabase
        .from("property_visualizations")
        .select("target, source_image_url, result_url, created_at")
        .in("job_id", jobIds)
        .eq("status", "done")
        .not("result_url", "is", null)
        .order("created_at", { ascending: false });
      const sourceOf = new Map(sources.map((s) => [s.target, s.url]));
      const seen = new Set<string>();
      for (const r of prior ?? []) {
        if (seen.has(r.target) || sourceOf.get(r.target) !== r.source_image_url) continue;
        seen.add(r.target);
        ready.push({
          target: r.target,
          style_key: null,
          source_image_url: r.source_image_url,
          result_url: r.result_url,
        });
      }
    }
  }

  const readyTargets = new Set(ready.map((r) => r.target));
  const todo = sources.filter((s) => !readyTargets.has(s.target));

  /* ‏viz-speed: פגיעה במטמון לא יוצרת job ולא ליד, ולכן לא נמדדה. שורה ביומן (‏units = כמה תמונות),
     בלי טוקנים ובלי עלות - כדי לדעת כמה מהבקשות כבר מוגשות מיד */
  if (ready.length > 0) {
    logAiUsage({
      feature: "viz_cache_hit", provider: "google", model: "cache",
      uncached_input_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, cache_write_1h_tokens: 0, output_tokens: 0,
      units: ready.length, agency_id: property.agency_id ?? null, agent_id: property.agent_id ?? null,
    });
  }

  /* ‏viz-speed שינוי 1: מי שביקש/ה סגנון אחד בנכס פרטי - שאר הסגנונות החסרים נוצרים ברקע (רק כשהדגל
     visualization_prerender_all_styles דלוק), כך שהלחיצה הבאה על סגנון אחר כבר מיידית */
  if (isPrivate && await prerenderAllStylesOn(supabase)) {
    const { data: have } = await supabase
      .from("property_visualizations")
      .select("style_key")
      .eq("property_id", property_id)
      .eq("kind", "private_room")
      .eq("mode", mode)
      .eq("status", "done");
    const done = new Set((have ?? []).map((r: any) => r.style_key));
    const missing = STYLE_KEYS.filter((k) => k !== styleKey && !done.has(k));
    // @ts-ignore — EdgeRuntime.waitUntil זמין בסביבת ה-Edge Functions של Supabase
    if (missing.length) EdgeRuntime.waitUntil(queueOtherStyles(property_id, missing));
  }

  // ---- בלם לגולש/ת (מכשיר ו-IP) -----------------------------------------
  // נבדק רק כשבאמת יש מה לייצר: קאש אינו נספר ואינו נחסם. המזהה מגיע מהדפדפן
  // (‏x-sk-device, ‏sk_device_id ב-localStorage). ה-IP הוא מה שהפלטפורמה כתבה
  // (‏cf-connecting-ip, או הקפיצה האחרונה ב-x-forwarded-for - לא הראשונה, שהדפדפן
  // יכול לכתוב בעצמו), ונשמר רק כגיבוב של מפתח הקצב (‏IPv6 לפי /64) עם
  // ‏VIZ_IP_SALT; בלי הסוד - המלח הקבוע של fair-contact, כך שהבלם לפי IP פעיל
  // גם לפניו. ‏device_id ו-client_ip_hash נוספו במיגרציה
  // ‏20271106160000_visualization_visitor_cap ומאופסות אחרי 30 יום.
  const deviceId = String(req.headers.get("x-sk-device") ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64) || null;
  const rawIpHash = await hashIp(clientIp(req), Deno.env.get("VIZ_IP_SALT") ?? "");
  // בלי IP (‏SHARED_IP_HASH) אין מה לספור לפי IP: אחרת כל הבקשות בלי כתובת
  // היו חולקות מכסה אחת של 10 ביום.
  const ipHash = rawIpHash === SHARED_IP_HASH ? null : rawIpHash;
  // המזהים נכתבים על העבודה רק אחרי שהספירה הצליחה: הפונקציה והמיגרציה
  // נפרסות מאותו מיזוג בשני workflows מקבילים, וספירה שהצליחה היא ההוכחה
  // שהעמודות כבר קיימות. ‏insert שמונה עמודה חסרה היה מפיל כל בקשה בחלון הזה.
  let visitorCols: Record<string, string | null> = {};
  if (todo.length > 0 && (deviceId || ipHash)) {
    const anyOf = [deviceId ? `device_id.eq.${deviceId}` : "", ipHash ? `client_ip_hash.eq.${ipHash}` : ""]
      .filter(Boolean).join(",");
    const { count: visitorCount, error: visitorErr } = await supabase
      .from("visualization_jobs")
      .select("id", { count: "exact", head: true })
      .eq("trigger_source", "ondemand")
      .neq("status", "failed")
      .gte("created_at", since)
      .or(anyOf);
    if (visitorErr) {
      // תקלה במסד אינה חוסמת גולש/ת, אבל היא גם לא שקטה: בלי השורה הזו
      // בלם שנפל נראה בדיוק כמו בלם שעובד.
      console.warn("property-visualize: visitor cap count failed:", visitorErr.message);
    } else {
      if ((visitorCount ?? 0) >= VISITOR_DAILY_CAP) {
        return json({ error: "visitor_rate_limited", message: VISITOR_LIMIT_MESSAGE }, 429);
      }
      if (deviceId) {
        const { count: busyCount } = await supabase
          .from("visualization_jobs")
          .select("id", { count: "exact", head: true })
          .eq("trigger_source", "ondemand")
          .eq("status", "processing")
          .eq("device_id", deviceId)
          .gte("created_at", new Date(Date.now() - 3 * 60 * 1000).toISOString());
        if ((busyCount ?? 0) > 0) {
          return json({ error: "busy", message: "ההדמיה הקודמת עדיין בהכנה" }, 429);
        }
      }
      visitorCols = { device_id: deviceId, client_ip_hash: ipHash };
    }
  }

  // ---- הליד -------------------------------------------------------------
  // נוצר בכל בקשה שיש בה פרטים, גם כשאין מה לייצר: מה שמעניין את הסוכן/ת
  // הוא הפנייה, לא האם התמונה במקרה כבר הייתה בקאש.
  //
  // בקשה פרטית בלי פרטים לא מייצרת ליד — אין ליד בלי אדם. ההדמיה כן נוצרת:
  // היא נשמרת על הנכס ומשרתת גם את המבקר/ת הבא/ה.
  let leadId: string | null = null;
  if (hasContact) {
    const tier = (property as any).agency_members?.tier ?? "free";
    const autoUnlock = tier === "mid" || tier === "premium";
    // בנכס להשכרה ההדמיה היא הלבשת בית ולא שיפוץ, והשורה שהסוכן/ת רואה
    // ב-CRM אומרת את זה: היא מה שקובע איזו שיחה מתקיימת אחר כך.
    const details = isPrivate
      ? `${mode === "staging" ? "הדמיית הלבשת בית" : "הדמיית נכס פרטי"} · סגנון: ${styleKey}`
      : `הדמיית עסק · סוג: ${business_type}${business_description ? ` · ${business_description}` : ""}`;

    // מגלישה בהחלקה (‏/swipe) הליד נושא את המקור, כמו פנייה מגיליון הנכס שם
    const fromSwipe = body?.source === "swipe";
    const leadPayload: Record<string, unknown> = {
      ...(fromSwipe ? { source: "swipe" } : {}),
      lead_type: "visualization",
      deal_type: property.deal_type,
      property_id: property.id,
      agency_id: property.agency_id,
      agent_id: property.agent_id,
      raw_name: name,
      raw_phone: phone,
      raw_message: fromSwipe ? `${details}\nמקור: גלישה בהחלקה` : details,
      property_details: details,
      city: property.city,
      property_type: property.property_type,
      status: autoUnlock ? "unlocked" : "masked",
    };
    if (autoUnlock) {
      leadPayload.quota_source = "subscription_unlimited";
      leadPayload.unlocked_at = new Date().toISOString();
      leadPayload.unlocked_by = property.agent_id;
    }

    const { data: lead, error: leadErr } = await writeVisitInsert(
      (payload) => supabase.from("leads").insert(payload).select("id").single(),
      leadPayload,
      body,
    );
    if (leadErr) return json({ error: "db_error", detail: leadErr.message }, 500);
    leadId = lead.id;
    await writeClickIds(supabase, "lead", lead.id, body);
  }

  if (todo.length === 0) {
    // ‏already_exists: בנכס מסחרי הדף אומר לגולש/ת במפורש שהעסק הזה כבר
    // הודמה, ולא "ההדמיה מוכנה" — בלי זה נראה שנוצרה עכשיו הדמיה חדשה,
    // והתמונה על המסך היא אותה תמונה שכבר הייתה שם.
    return json({
      ok: true,
      job_id: null,
      lead_id: leadId,
      ready,
      already_exists: true,
      note: isPrivate ? "כל ההדמיות בסגנון הזה כבר קיימות" : "כבר בוצעה הדמיה לסוג העסק הזה בנכס",
    });
  }

  // ---- הבקשה ------------------------------------------------------------
  const { data: job, error: jobErr } = await supabase
    .from("visualization_jobs")
    .insert({
      property_id,
      kind,
      trigger_source: "ondemand",
      style_key: styleKey,
      business_type: business_type ?? null,
      business_description: business_description ?? null,
      lead_id: leadId,
      status: "processing",
      ...visitorCols,
    })
    .select("id")
    .single();
  if (jobErr) return json({ error: "db_error", detail: jobErr.message }, 500);

  const items: WorkItem[] = [];
  for (const s of todo) {
    // בהדמיה פרטית המפתח (נכס, מטרה, סגנון) ייחודי — מעדכנים שורה קיימת
    // שנכשלה במקום להתנגש באינדקס.
    let rowId: string | null = null;
    let previous: WorkItem["previous"] = undefined;
    if (isPrivate) {
      const { data: prior } = await supabase
        .from("property_visualizations")
        .select("id, status, result_url, source_image_url")
        .eq("property_id", property_id)
        .eq("kind", "private_room")
        .eq("target", s.target)
        .eq("style_key", styleKey)
        .eq("mode", mode)
        .maybeSingle();
      if (prior) {
        /* ‏viz-1115-fix: שורה שמוצגת (‏done עם תמונה) נשארת כמו שהיא עד שהחדשה מוכנה, וחוזרת אליה
           אם היצירה נכשלת (‏WorkItem.previous ב-runVisualizationJob). רק שורה שאינה מוצגת עוברת ל-pending */
        if (prior.status === "done" && prior.result_url) {
          previous = { result_url: prior.result_url, source_image_url: prior.source_image_url ?? null };
          await supabase.from("property_visualizations").update({ job_id: job.id }).eq("id", prior.id);
        } else {
          await supabase
            .from("property_visualizations")
            .update({ job_id: job.id, source_image_url: s.url, status: "pending", error_detail: null })
            .eq("id", prior.id);
        }
        rowId = prior.id;
      }
    }

    if (!rowId) {
      const { data: inserted, error: insErr } = await supabase
        .from("property_visualizations")
        .insert({
          property_id,
          job_id: job.id,
          kind,
          target: s.target,
          style_key: styleKey,
          // המצב נשמר בהדמיה פרטית בלבד; במסחרית העמודה נשארת בברירת המחדל
          ...(isPrivate ? { mode } : {}),
          source_image_url: s.url,
          status: "pending",
        })
        .select("id")
        .single();
      if (insErr) continue;
      rowId = inserted.id;
    }

    items.push({ rowId, target: s.target, sourceUrl: s.url, prompt: s.prompt, previous });
  }

  if (items.length === 0) {
    await supabase
      .from("visualization_jobs")
      .update({ status: "failed", error_detail: "לא נוצרו שורות הדמיה" })
      .eq("id", job.id);
    return json({ error: "db_error", detail: "לא נוצרו שורות הדמיה" }, 500);
  }

  // @ts-ignore — EdgeRuntime.waitUntil זמין בסביבת ה-Edge Functions של Supabase
  EdgeRuntime.waitUntil(runVisualizationJob(supabase, apiKey, job.id, items));

  return json({
    ok: true,
    job_id: job.id,
    lead_id: leadId,
    ready,
    pending_targets: items.map((i) => i.target),
  });
});
