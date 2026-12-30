import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import {
  generateMarketingCopy,
  LivingSizeClaimError,
  noLongDash,
  dealHeadline,
  placeLine,
  priceLine,
  specLine,
} from "../_shared/marketing-copy.ts";

// ============================================================================
// תיאור שיווקי ופרסום לדף הפייסבוק — השרת שמרוקן את property_publications.
//
// ‏נקרא מ-pg_cron כל חמש דקות (‏§8 במיגרציה 20260906090000). הטריגר על
// ‏properties כותב לתור ברגע שהנכס נעשה active, וכאן קורים שני הדברים:
//
//   1. אם אין לנכס `marketing_description` — Claude כותב אחד, יחד עם
//      ‏`post_text` קצר לרשתות. שניהם נשמרים על הנכס, ולכן הם זמינים גם
//      ל-CRM, לדף הנכס ולכל ערוץ שיתווסף אחר כך. מה שהסוכן/ת כתב/ה לא
//      נדרס לעולם — בלי `force` הקוד לא נוגע בשדה מלא.
//   2. הפוסט יוצא לדף הפייסבוק של האתר.
//
// שלב 1 כאן הוא היום **רשת ביטחון בלבד**: מאז מיגרציה 20260925090000 יש
// לתיאור השיווקי מסלול משלו (‏property-description), שרץ על כל נכס בלי קשר
// לפרסום ברשתות ומקדים את הפוסט בעשר דקות. הנוסח, הפרומפט ועובדות הנכס
// חיים ב-_shared/marketing-copy.ts, כך ששני המסלולים כותבים אותו דבר בדיוק.
//
// שני מסלולי פרסום, לפי מה שמוגדר בסודות:
//
//   ‏MAKE_FACEBOOK_WEBHOOK_URL  → הפוסט נשלח כ-JSON ל-Make, ושם מודול
//     ‏"Facebook Pages › Create a Post" מפרסם. זו ברירת המחדל המומלצת:
//     ל-Make יש אפליקציית פייסבוק מאושרת משלו, ולכן אין צורך באישור אפליקציה
//     מול Meta ואין טוקן שפג בחשבון שלנו.
//   ‏FACEBOOK_PAGE_ID + FACEBOOK_PAGE_ACCESS_TOKEN → פרסום ישיר ל-Graph API,
//     בלי מתווך. דורש אפליקציית Meta עם pages_manage_posts וטוקן ארוך-טווח.
//
// ‏Make מקבל עדיפות אם שניהם מוגדרים. בלי אף אחד מהם הפונקציה מחזירה
// ‏publish_not_configured ולא נוגעת בתור — נכס לא "נכשל" רק כי עוד לא
// חיברנו את הערוץ.
//
// ‏**אינסטגרם** הוא ערוץ שני באותו תור (‏channel = 'instagram', מיגרציה
// ‏20270116090000), עם שורה, ניסיונות ויומן משלו — ולא עוד מודול בתרחיש
// הפייסבוק, כדי שכישלון שלו לעולם לא יחזיר לתור פוסט שכבר עלה בפייסבוק.
// גם לו שני מסלולים: ‏MAKE_INSTAGRAM_WEBHOOK_URL (תרחיש Make נפרד), או
// ‏INSTAGRAM_ACCOUNT_ID + טוקן (‏Graph API ישיר). ערוץ שאין לו סודות פשוט
// אינו נמשך מהתור, ולכן אינו שורף ניסיונות עד שיחובר.
//
// ‏האימות זהה ל-saved-search-notify: סוד ה-cron ב-header, או service role,
// או JWT של מנהל/ת פלטפורמה (המסלול הידני, לכפתור עתידי ב-CRM).
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const SITE_BASE_URL = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/+$/, "");

const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const CLAUDE_MODEL = Deno.env.get("CLAUDE_MODEL") || "claude-sonnet-5";

const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_FACEBOOK_WEBHOOK_URL") || "";
const MAKE_WEBHOOK_SECRET = Deno.env.get("MAKE_WEBHOOK_SECRET") || "";

const FB_PAGE_ID = Deno.env.get("FACEBOOK_PAGE_ID") || "";
const FB_PAGE_TOKEN = Deno.env.get("FACEBOOK_PAGE_ACCESS_TOKEN") || "";
const GRAPH_VERSION = Deno.env.get("FACEBOOK_GRAPH_VERSION") || "v23.0";

const MAKE_IG_WEBHOOK_URL = Deno.env.get("MAKE_INSTAGRAM_WEBHOOK_URL") || "";
const IG_ACCOUNT_ID = Deno.env.get("INSTAGRAM_ACCOUNT_ID") || "";
// טוקן הדף משרת גם את אינסטגרם כשלאפליקציה יש instagram_content_publish —
// החשבון העסקי מחובר לדף, והפרסום עובר דרכו. טוקן נפרד גובר אם הוגדר.
const IG_TOKEN = Deno.env.get("INSTAGRAM_ACCESS_TOKEN") || FB_PAGE_TOKEN;

type Channel = "facebook_page" | "instagram";
const CHANNELS: Channel[] = ["facebook_page", "instagram"];

// אילו ערוצים מחוברים. רק הם נמשכים מהתור.
const CHANNEL_READY: Record<Channel, boolean> = {
  facebook_page: Boolean(MAKE_WEBHOOK_URL || (FB_PAGE_ID && FB_PAGE_TOKEN)),
  instagram: Boolean(MAKE_IG_WEBHOOK_URL || (IG_ACCOUNT_ID && IG_TOKEN)),
};
const READY_CHANNELS = CHANNELS.filter((c) => CHANNEL_READY[c]);

// גבול הכיתוב באינסטגרם. פוסט ארוך יותר נדחה כולו.
const IG_CAPTION_MAX = 2200;

// ---------------------------------------------------------------------------
// מצב תרחישי Make
//
// ‏**למה:** תרחיש Make כבוי עדיין מקבל webhook ועונה 200 "Accepted" — הוא
// רק שומר את הנתונים בתור שלו. ב-27.9.2026 תרחיש הפייסבוק נכבה, ואותה חנות
// נשלחה אליו ארבע פעמים (כל ניסיון חוזר הוסיף עותק לתור של Make). כשהתרחיש
// חזר לפעול, ארבעתם עלו לדף בבת אחת.
//
// שתי שכבות, והשנייה עובדת גם בלי הראשונה:
//   1. בדיקה מקדימה ב-Make API — ערוץ שהתרחיש שלו כבוי אינו נשלח בכלל.
//      דורשת MAKE_API_TOKEN (‏scope ‏scenarios:read). בלי הטוקן היא מדלגת.
//   2. ‏"Accepted" בלי post_id אינו נשלח שוב אוטומטית (ראו `unconfirmed`
//      ב-handle). ניסיון חוזר לתרחיש כבוי הוא עותק נוסף בתור שלו.
//
// המזהים גלויים בכתובת התרחיש ב-Make (‏/scenarios/<id>/edit) ואינם סוד.
// ---------------------------------------------------------------------------
const MAKE_API_TOKEN = Deno.env.get("MAKE_API_TOKEN") || "";
const MAKE_API_BASE = (Deno.env.get("MAKE_API_BASE") || "https://eu1.make.com/api/v2").replace(/\/+$/, "");
const MAKE_SCENARIO_ID: Record<Channel, string> = {
  facebook_page: Deno.env.get("MAKE_FACEBOOK_SCENARIO_ID") || "7218015",
  instagram: Deno.env.get("MAKE_INSTAGRAM_SCENARIO_ID") || "7641885",
};

// הסימון שבו נפתח last_error. ‏ops_agent מחפש אותו (‏probes/pipeline.py,
// ‏_make_scenarios), ולכן שינוי כאן הוא שינוי גם שם.
const MARK_SCENARIO_OFF = "[make-scenario-off]";
const MARK_UNCONFIRMED = "[make-unconfirmed]";

/** ‏true = פעיל, false = כבוי, null = לא ידוע (אין טוקן, או שה-API לא ענה). */
async function makeScenarioActive(channel: Channel): Promise<boolean | null> {
  if (!MAKE_API_TOKEN || !MAKE_SCENARIO_ID[channel]) return null;
  try {
    const res = await fetch(`${MAKE_API_BASE}/scenarios/${MAKE_SCENARIO_ID[channel]}`, {
      headers: { Authorization: `Token ${MAKE_API_TOKEN}` },
    });
    if (!res.ok) {
      console.warn("make api", channel, res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const sc = (await res.json())?.scenario;
    if (!sc || typeof sc.isActive !== "boolean") return null;
    return sc.isActive && !sc.isPaused;
  } catch (e) {
    // תקלה ב-API של Make אינה עוצרת את הפרסום. השכבה השנייה עדיין מגינה
    // מפני כפילות, ותור שנעצר בגלל בדיקה שנפלה הוא תקלה שנייה על הראשונה.
    console.warn("make api", channel, e instanceof Error ? e.message : String(e));
    return null;
  }
}

// כמה נכסים בהרצה. הקצב האמיתי נשמר בתקרה היומית שב-pricing_config; כאן זו
// רק הגנה על זמן הריצה של הפונקציה — כל נכס הוא קריאה ל-Claude ועד שש
// קריאות ל-Meta.
const BATCH = 5;
const MAX_PHOTOS = 5;

// אחרי כמה זמן מההתחלה לא מתחילים נכס נוסף בהרצה. פוסט לאינסטגרם לוקח עד
// כדקה וחצי (כולל ההמתנה לעיבוד), וחמישה ברצף עוברים את תקרת זמן הריצה של
// ‏Edge Function. פונקציה שנקטעת באמצע משאירה שורה תפוסה עם ניסיון ובלי
// תוצאה — לא ידוע אם עלתה (14.10.2026: ‏1266 לא עלה, ‏1267 עלה). נכס שלא
// התחיל פשוט נשאר בתור להרצה הבאה, בעוד חמש דקות.
const RUN_BUDGET_MS = 40_000;

// ---------------------------------------------------------------------------
// יחס התמונה באינסטגרם
//
// ‏אינסטגרם מקבלת רק יחס בין 4:5 (‏0.8, לאורך) ל-1.91:1 (לרוחב), ותמונה אחת
// מחוץ לטווח מפילה את כל הקרוסלה: ‏"The aspect ratio is not supported"
// ‏(‏36003). צילומי מסך ותמונות מוואטסאפ הם בדיוק כאלה — 9:16 ומעלה — וכך
// נפל נכס 1162 בפוסט הראשון מבין ארבעה.
//
// לכן כל תמונה נמדדת (‏Range על 64KB הראשונים, רק כותרת ה-JPEG) ותמונה
// חורגת עוברת דרך image transformation של Supabase Storage עם `cover`:
// חיתוך למרכז, ביחס הקרוב המותר. ‏`format=origin` שומר JPEG — בלעדיו
// השירות מחזיר WebP, שאינסטגרם דוחה.
//
// מה **לא** נעשה: תמונה שאינה ב-Storage שלנו, או שהכותרת שלה לא נקראה,
// יוצאת כמו שהיא. אין לנו איך לחתוך אותה, והשמטה שקטה של תמונה גרועה
// מכישלון גלוי שמתועד ב-last_error.
// ---------------------------------------------------------------------------
const IG_MIN_RATIO = 0.8;
const IG_MAX_RATIO = 1.91;

function jpegSize(buf: Uint8Array): { w: number; h: number } | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    // ‏SOF0–SOF15, בלי DHT (‏C4), JPG (‏C8) ו-DAC (‏CC) — הם באותו טווח ואינם מסגרת.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const h = (buf[i + 5] << 8) | buf[i + 6];
      const w = (buf[i + 7] << 8) | buf[i + 8];
      return w && h ? { w, h } : null;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (buf[i + 2] << 8) | buf[i + 3];
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

// ‏EXIF orientation 5–8 אומר שהתמונה מוצגת מסובבת ב-90°, ולכן הרוחב והגובה
// שבכותרת הפוכים ממה שאינסטגרם תראה. מספיק לדעת אם יש סיבוב, לא לאיזה צד.
function exifRotated(buf: Uint8Array): boolean {
  for (let i = 2; i + 12 < buf.length && i < 65536; i++) {
    if (buf[i] === 0x45 && buf[i + 1] === 0x78 && buf[i + 2] === 0x69 && buf[i + 3] === 0x66 && buf[i + 4] === 0 && buf[i + 5] === 0) {
      const t = i + 6;
      const le = buf[t] === 0x49;
      const u16 = (o: number) => le ? buf[o] | (buf[o + 1] << 8) : (buf[o] << 8) | buf[o + 1];
      const u32 = (o: number) => le
        ? (buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24)) >>> 0
        : ((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]) >>> 0;
      const ifd = t + u32(t + 4);
      if (ifd + 2 > buf.length) return false;
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 10 > buf.length) return false;
        if (u16(e) === 0x0112) return u16(e + 8) >= 5 && u16(e + 8) <= 8;
      }
      return false;
    }
  }
  return false;
}

const STORAGE_PUBLIC = "/storage/v1/object/public/";

function instagramCropUrl(url: string, ratio: number): string | null {
  const at = url.indexOf(STORAGE_PUBLIC);
  if (at < 0) return null;
  const [path] = url.slice(at + STORAGE_PUBLIC.length).split(/[?#]/);
  const size = ratio < IG_MIN_RATIO ? "width=1080&height=1350" : "width=1080&height=566";
  return `${url.slice(0, at)}/storage/v1/render/image/public/${path}?${size}&resize=cover&format=origin`;
}

async function fitForInstagram(url: string): Promise<string> {
  try {
    const res = await fetch(url, { headers: { Range: "bytes=0-65535" } });
    if (!res.ok) return url;
    const buf = new Uint8Array(await res.arrayBuffer());
    const size = jpegSize(buf);
    if (!size) return url;
    const ratio = exifRotated(buf) ? size.h / size.w : size.w / size.h;
    if (ratio >= IG_MIN_RATIO && ratio <= IG_MAX_RATIO) return url;
    const cropped = instagramCropUrl(url, ratio);
    if (cropped) console.log("instagram crop", url, size.w, size.h, ratio.toFixed(2));
    return cropped ?? url;
  } catch (e) {
    console.warn("instagram ratio", url, e instanceof Error ? e.message : String(e));
    return url;
  }
}

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ---------------------------------------------------------------------------
// עובדות הנכס והנוסח עצמו יושבים ב-_shared/marketing-copy.ts. כאן נשאר רק מה
// ששייך לפוסט: הקישור לעמוד הנכס והרכבת ההודעה.
// ---------------------------------------------------------------------------

const propertyUrl = (id: string) =>
  `${SITE_BASE_URL}/property?id=${encodeURIComponent(id)}`;

const generateMarketing = (row: any) =>
  generateMarketingCopy(row, { apiKey: ANTHROPIC_KEY, model: CLAUDE_MODEL });

// ---------------------------------------------------------------------------
// הרכבת הפוסט
//
// המבנה קבוע גם כשהטקסט משתנה: פתיח שיווקי, ואחריו שורות העובדות והקישור.
// גולש/ת בפייסבוק סורק/ת את השורות האלה לפני שהוא/היא קורא/ת מילה מהפתיח,
// ולכן הן לא נכנסות לתוך הטקסט החופשי אלא יושבות מתחתיו תמיד באותו סדר.
// ---------------------------------------------------------------------------
// ‏**הקריאה לפעולה - לכל המסלולים.** עד 6.10.2026 היא נכתבה רק ל-PROFESSIONAL
// ומעלה (‏30.9.2026). זה בוטל לבקשת בעל האתר: הפוסטים ברשתות מביאים תנועה
// לאתר שלנו, והאינטרס שלנו הוא שכל נכס שמתפרסם יזמין להיכנס אליו - בדיוק
// הנימוק שבגללו הפרסום עצמו פתוח לכל המסלולים (docs/pricing-and-tiers.md).
// ‏ההבדל היחיד שנשאר הוא "הדמיות", שנכתב רק ב-Elite: ההדמיות עצמן הן יכולת
// premium (‏property_visualizations_enabled), ומשפט שמבטיח הדמיות בנכס שאין
// לו אותן הוא הבטחה שהקונה מגלה שאינה נכונה בלחיצה הראשונה. מסלול שפג
// (‏billing_status / active) אינו premium, כמו בכל גייט אחר.
type CtaTier = "mid" | "premium";

// deno-lint-ignore no-explicit-any
async function ctaTier(sb: any, agentId: string | null | undefined): Promise<CtaTier> {
  if (!agentId) return "mid";
  const { data: m } = await sb.from("agency_members").select("tier, billing_status, active")
    .eq("id", agentId).maybeSingle();
  return m?.active && m.billing_status === "active" && m.tier === "premium" ? "premium" : "mid";
}

// deno-lint-ignore no-explicit-any
function postCta(row: any, channel: "facebook" | "instagram"): string | null {
  const what = row.cta_tier === "premium" ? "בתמונות ובהדמיות של הנכס"
    : "בכל התמונות והפרטים של הנכס";
  return channel === "instagram"
    ? `🔗 לצפייה ${what} כנסו לקישור שבביו`
    : `👇 לצפייה ${what} כנסו לקישור`;
}

// ‏רישיון התיווך בשורת "לפרטים" (27.10.2026): כל פוסט נושא את השם ואת מספר
// הרישיון של הסוכן/ת של הנכס עצמו/ה - של תומר בנכסים שלו, של טל בנכסים שלה.
// רק רישיון שאומת ברשם או אושר ידנית (‏verified / manual), כמו שורת הסוכן/ת
// במודעות של ads-admin: מספר שלא נמצא ברשם לא יוצא בפרסום, והשורה יוצאת בלעדיו.
// deno-lint-ignore no-explicit-any
async function agentLicense(sb: any, agentId: string | null | undefined): Promise<string | null> {
  if (!agentId) return null;
  const { data: m } = await sb.from("agency_members").select("license_number, license_status")
    .eq("id", agentId).maybeSingle();
  if (!m?.license_number || !["verified", "manual"].includes(m.license_status)) return null;
  return String(m.license_number).trim() || null;
}

// deno-lint-ignore no-explicit-any
function contactLine(row: any): string | null {
  // החתימה היא של הסוכן/ת של הנכס (השם והרישיון מהשורה), לא של משרד אחר
  // ולא של בעל/ת הפלטפורמה. גבריאלה רק מסמנת יעד ומכניסה לתור הזה.
  if (!row.agent_name) return null;
  const agent = row.agent_license ? `${row.agent_name}, רישיון תיווך ${row.agent_license}` : row.agent_name;
  return `לפרטים: ${[agent, row.agency_name].filter(Boolean).join(" · ")}`;
}

function buildMessage(row: any, marketing: { description: string; post: string }): string {
  const link = propertyUrl(row.property_id);
  const lead = (row.post_text?.trim() || marketing.post || marketing.description).trim();

  const lines = [`🏠 ${dealHeadline(row)}`, "", lead, ""];
  const place = placeLine(row);
  const specs = specLine(row);
  const price = priceLine(row);

  if (place) lines.push(`📍 ${place}`);
  if (specs) lines.push(`🏠 ${specs}`);
  if (price) lines.push(`💰 ${price}`);
  if (row.listing_number) lines.push(`🔖 מודעה מס׳ ${row.listing_number}`);
  lines.push("");
  const contact = contactLine(row);
  if (contact) lines.push(contact);
  // ‏קריאה לפעולה מעל הקישור: הפוסט מציג שתיים-שלוש תמונות, ובדף הנכס יש
  // את כולן. בלי המשפט הקישור נראה כמו חתימה ולא כמו הזמנה.
  const cta = postCta(row, "facebook");
  if (cta) lines.push(cta);
  if (!lead.includes(link)) lines.push(`🔗 ${link}`);

  // ‏**הניקוי כאן ולא רק במחולל, כי כאן זה גבול הפרסום.** ‏`lead` יכול
  // להגיע משלושה מקומות: ‏post_text שהמודל כתב (שכבר נוקה), נוסח שסוכן/ת
  // כתב/ה ביד, או שורה שנשמרה במסד לפני שהכלל הזה נולד. גם שורות המיקום,
  // המפרט והמחיר נבנות מנתוני המסד. ניקוי אחד על הטקסט המורכב מכסה את
  // כולם, ולא צריך לזכור אותו בכל מקור בנפרד.
  return noLongDash(lines.join("\n").replace(/\n{3,}/g, "\n\n").trim());
}

// ---------------------------------------------------------------------------
// הכיתוב לאינסטגרם
//
// אותו פתיח ואותן שורות עובדות, בשלושה הבדלים:
//   · **הקישור לא לחיץ.** אינסטגרם אינה הופכת כתובת בכיתוב לקישור, ולכן
//     הוא מופיע כטקסט (להעתקה) יחד עם ההפניה לקישור שבפרופיל ומספר המודעה.
//     עד 29.9.2026 הקישור הושמט כליל; הוחזר לבקשת בעל האתר.
//   · **האשטגים** — שם העיר, השכונה וסוג העסקה. זו הדרך העיקרית שבה פוסט
//     באינסטגרם נמצא, בניגוד לפייסבוק שבו הקהל הוא עוקבי הדף.
//   · **תקרה של 2,200 תווים.** אם צריך לקצר — מקצרים את הפתיח, לעולם לא
//     את העובדות.
// ---------------------------------------------------------------------------
function hashtag(s: string | null | undefined): string | null {
  const t = String(s ?? "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
  return t ? `#${t}` : null;
}

function buildInstagramCaption(row: any, marketing: { description: string; post: string }): string {
  const link = propertyUrl(row.property_id);
  let lead = (row.post_text?.trim() || marketing.post || marketing.description).trim();
  lead = lead.split(link).join("").trim();

  const facts: string[] = [];
  const place = placeLine(row);
  const specs = specLine(row);
  const price = priceLine(row);
  if (place) facts.push(`📍 ${place}`);
  if (specs) facts.push(`🏠 ${specs}`);
  if (price) facts.push(`💰 ${price}`);
  if (row.listing_number) facts.push(`🔖 מודעה מס׳ ${row.listing_number}`);
  facts.push("");
  const contact = contactLine(row);
  if (contact) facts.push(contact);
  // ‏אינסטגרם אינה הופכת קישור בכיתוב ללחיץ — גם לא את הקצר (‏/p/1162) —
  // ולכן אין כאן כתובת בכלל. הדרך היחידה ללחוץ היא הקישור בביו, שמוביל
  // ל-/instagram: כל הנכסים מהפוסטים, עם חיפוש לפי מספר המודעה.
  facts.push(postCta(row, "instagram") ?? "🔗 כל הנכסים, עם כל הפרטים והתמונות - בקישור שבביו");
  if (row.listing_number) facts.push(`🔎 מחפשים שם את מודעה מס׳ ${row.listing_number}`);

  const deal = row.deal_type === "rent" ? "להשכרה" : row.deal_type === "sale" ? "למכירה" : null;
  const tags = [
    "#שוק_נדלן", "#נדלן",
    hashtag(row.city), hashtag(row.city ? `נדלן ${row.city}` : null),
    hashtag(row.neighborhood),
    deal ? hashtag(`${row.property_type || "נכס"} ${deal}`) : null,
  ].filter((t, i, a): t is string => Boolean(t) && a.indexOf(t) === i);

  const tail = [...facts, "", tags.join(" ")].join("\n");
  const head = `🏠 ${dealHeadline(row)}`;
  const room = IG_CAPTION_MAX - tail.length - head.length - 4;
  if (lead.length > room) lead = lead.slice(0, Math.max(room - 1, 0)).trimEnd() + "…";

  return noLongDash([head, "", lead, "", tail].join("\n").replace(/\n{3,}/g, "\n\n").trim());
}

// ---------------------------------------------------------------------------
// הכתובת הציבורית של פוסט, משני המסלולים
//
// מזהה פוסט של פייסבוק הוא `<page_id>_<post_id>`, וכתובת שמדביקה אותו כמו
// שהוא אחרי הדומיין לא תמיד נפתחת. החלק הראשון של המזהה הוא ממילא מזהה הדף,
// ולכן אפשר לבנות את הצורה שעובדת בלי להכיר את הדף מראש — מה שמאפשר לגזור
// אותה גם במסלול Make, שבו אין לנו FACEBOOK_PAGE_ID.
// ---------------------------------------------------------------------------
function facebookPostUrl(id: string | null): string | null {
  if (!id) return null;
  const [page, post] = id.split("_");
  return post ? `https://www.facebook.com/${page}/posts/${post}`
              : `https://www.facebook.com/${id}`;
}

// ---------------------------------------------------------------------------
// פרסום — מסלול Make
// ---------------------------------------------------------------------------
async function publishViaMake(row: any, message: string, images: string[], channel: Channel = "facebook_page") {
  const url = channel === "instagram" ? MAKE_IG_WEBHOOK_URL : MAKE_WEBHOOK_URL;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(MAKE_WEBHOOK_SECRET ? { "x-shuknadlan-secret": MAKE_WEBHOOK_SECRET } : {}),
    },
    body: JSON.stringify({
      channel,
      property_id: row.property_id,
      listing_number: row.listing_number,
      message,
      link: propertyUrl(row.property_id),
      images,
      // ‏Make צריך לבחור בין פוסט תמונה יחידה לקרוסלה (שדורשת שתיים לפחות) —
      // ב-Router עם פילטר על השדה הזה, בלי פונקציות מערך בתוך Make.
      image_count: images.length,
      // השדות הבודדים נשלחים כדי שאפשר יהיה לבנות ב-Make תבנית משלו או
      // תמונה מעוצבת, בלי לפרסר את הטקסט המוכן.
      title: row.title,
      price: row.price,
      deal_type: row.deal_type,
      property_type: row.property_type,
      rooms: row.rooms,
      size_sqm: row.size_sqm,
      floor: row.floor,
      city: row.city,
      neighborhood: row.neighborhood,
      street: row.street,
      agent_name: row.agent_name,
      agency_name: row.agency_name,
    }),
  });

  const body = await res.text();
  if (!res.ok) throw new Error(`make ${channel} ${res.status}: ${body.slice(0, 300)}`);

  // ‏Make מחזיר כברירת מחדל "Accepted". תרחיש שמוגדר עם Webhook response
  // יכול להחזיר את מזהה הפוסט, ואז הוא נשמר ביומן.
  //
  // ‏`post_url` נגזר מהמזהה ולא נלקח מהתשובה, גם כשהיא מכילה אותו: המזהה
  // שפייסבוק מחזיר הוא מורכב (`<page>_<post>`), וכתובת בצורה
  // ‏facebook.com/<page>_<post> לא תמיד נפתחת. הצורה שעובדת היא
  // ‏facebook.com/<page>/posts/<post> — אותה נוסחה שהמסלול הישיר בונה.
  // כך ה-Body ב-Make צריך להחזיר רק `post_id`, ויש שדה אחד פחות להתבלבל בו.
  try {
    const j = JSON.parse(body);
    const postId = j?.post_id ? String(j.post_id) : null;
    if (!postId) return { post_id: null, post_url: null, unconfirmed: body.slice(0, 120) };
    // במזהה של אינסטגרם אין ממה לגזור כתובת — היא נלקחת מהתשובה (‏permalink).
    if (channel === "instagram") return { post_id: postId, post_url: j?.post_url ? String(j.post_url) : null };
    return { post_id: postId, post_url: facebookPostUrl(postId) ?? j?.post_url ?? null };
  } catch {
    // ‏"Accepted" — תשובת ברירת המחדל של Make כשמודול ה-Webhook response לא
    // רץ: התרחיש כבוי והנתונים נכנסו לתור שלו, או שהוא נפל לפני הסוף.
    return { post_id: null, post_url: null, unconfirmed: body.slice(0, 120) };
  }
}

// ---------------------------------------------------------------------------
// פרסום — מסלול Graph API ישיר
//
// שלב אחד לכל תמונה (‏published=false, מחזיר media_fbid) ואז פוסט אחד ל-feed
// שמצרף את כולן. זה המבנה היחיד שנותן פוסט מרובה תמונות; ‎/photos‎ לבדו
// מפרסם תמונה אחת בכל פעם, כלומר חמישה פוסטים לאותו נכס.
//
// תמונה שנכשלת אינה מפילה את הפוסט: עדיף פוסט עם שלוש תמונות מתוך חמש על
// פני נכס שלא פורסם.
// ---------------------------------------------------------------------------
async function publishViaGraph(row: any, message: string, images: string[]) {
  const base = `https://graph.facebook.com/${GRAPH_VERSION}`;
  const link = propertyUrl(row.property_id);
  const mediaIds: string[] = [];

  for (const url of images) {
    const photoForm = new URLSearchParams({
      url,
      published: "false",
      access_token: FB_PAGE_TOKEN,
    });
    const res = await fetch(`${base}/${FB_PAGE_ID}/photos`, { method: "POST", body: photoForm });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.id) mediaIds.push(String(data.id));
    else console.warn("העלאת תמונה נכשלה", url, JSON.stringify(data).slice(0, 200));
  }

  const form = new URLSearchParams({ message, access_token: FB_PAGE_TOKEN });
  if (mediaIds.length) {
    mediaIds.forEach((id, i) =>
      form.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
  } else {
    // בלי תמונות — פוסט קישור. פייסבוק ימשוך את התצוגה המקדימה מהעמוד.
    form.set("link", link);
  }

  const res = await fetch(`${base}/${FB_PAGE_ID}/feed`, { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    throw new Error(`facebook ${res.status}: ${data?.error?.message ?? JSON.stringify(data).slice(0, 300)}`);
  }

  const id = String(data.id);
  return { post_id: id, post_url: facebookPostUrl(id) };
}

// ---------------------------------------------------------------------------
// פרסום — אינסטגרם דרך Graph API ישיר
//
// שני שלבים, כמו שאינסטגרם דורשת: יוצרים "מכל" (‏container) לכל תמונה, ואז
// מפרסמים אותו ב-media_publish. יותר מתמונה אחת = מכל לכל תמונה עם
// ‏is_carousel_item, ומכל CAROUSEL שמאגד אותם. תמונה שנדחית (למשל יחס
// גובה-רוחב מחוץ לטווח של אינסטגרם) אינה מפילה את הפוסט, בדיוק כמו בפייסבוק.
// ---------------------------------------------------------------------------
async function igCall(path: string, params: Record<string, string>, method = "POST") {
  const base = `https://graph.facebook.com/${GRAPH_VERSION}`;
  const qs = new URLSearchParams({ ...params, access_token: IG_TOKEN });
  const res = method === "GET"
    ? await fetch(`${base}/${path}?${qs}`)
    : await fetch(`${base}/${path}`, { method: "POST", body: qs });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`instagram ${res.status}: ${data?.error?.message ?? JSON.stringify(data).slice(0, 300)}`);
  }
  return data;
}

// עד כמה ממתינים לעיבוד המכל. קרוסלה של חמש תמונות לוקחת לפעמים יותר
// מחצי דקה (התקרה הקודמת), והשהיה כאן היא בתוך זמן הריצה של הפונקציה —
// ראו RUN_BUDGET_MS בלולאה הראשית.
const IG_CONTAINER_WAIT_MS = 75_000;
const IG_CONTAINER_POLL_MS = 3_000;

async function waitForContainer(creationId: string) {
  const deadline = Date.now() + IG_CONTAINER_WAIT_MS;
  let last = "";
  while (Date.now() < deadline) {
    const st = await igCall(creationId, { fields: "status_code,status" }, "GET").catch(() => null);
    last = String(st?.status_code ?? last);
    if (st?.status_code === "FINISHED") return;
    if (st?.status_code === "ERROR" || st?.status_code === "EXPIRED") {
      throw new Error(`instagram: עיבוד התמונות נכשל (status_code=${st.status_code}${st?.status ? `, ${st.status}` : ""})`);
    }
    await new Promise((r) => setTimeout(r, IG_CONTAINER_POLL_MS));
  }
  throw new Error(`instagram: המכל לא סיים עיבוד תוך ${IG_CONTAINER_WAIT_MS / 1000} שניות ` +
    `(status_code=${last || "לא ידוע"}) - לא פורסם, ינוסה שוב`);
}

async function publishViaInstagramGraph(caption: string, images: string[]) {
  let creationId: string;

  if (images.length === 1) {
    creationId = String((await igCall(`${IG_ACCOUNT_ID}/media`, { image_url: images[0], caption })).id);
  } else {
    const children: string[] = [];
    const accepted: string[] = [];
    for (const url of images) {
      try {
        const c = await igCall(`${IG_ACCOUNT_ID}/media`, { image_url: url, is_carousel_item: "true" });
        if (c?.id) { children.push(String(c.id)); accepted.push(url); }
      } catch (e) {
        console.warn("תמונה נדחתה באינסטגרם", url, e instanceof Error ? e.message : String(e));
      }
    }
    if (!children.length) throw new Error("instagram: כל התמונות נדחו");
    creationId = children.length === 1
      // קרוסלה דורשת שתיים. נשארה אחת — מפרסמים אותה כפוסט תמונה רגיל.
      ? String((await igCall(`${IG_ACCOUNT_ID}/media`, {
          image_url: accepted[0], caption })).id)
      : String((await igCall(`${IG_ACCOUNT_ID}/media`, {
          media_type: "CAROUSEL", children: children.join(","), caption })).id);
  }

  // המכל מעובד אצל אינסטגרם. ‏media_publish לפני FINISHED נכשל ב-
  // ‏"Media ID is not available" (‏9007) — זו בדיוק השגיאה שהפילה את תרחיש
  // ‏Make ב-14.10.2026, שבו שני המודולים רצים צמודים בלי המתנה ביניהם.
  //
  // לכן לא מפרסמים עד שהסטטוס FINISHED, וגם לא "מנסים בכל זאת" כשהזמן נגמר:
  // מכל שלא פורסם אינו פוסט, ולכן ניסיון חוזר מהתור בטוח ואינו יוצר כפילות.
  await waitForContainer(creationId);

  const published = await igCall(`${IG_ACCOUNT_ID}/media_publish`, { creation_id: creationId });
  const mediaId = published?.id ? String(published.id) : null;
  if (!mediaId) throw new Error("instagram: media_publish לא החזיר מזהה");

  // הכתובת היא נוחות ליומן בלבד. הפוסט כבר באוויר, ולכן כישלון כאן לא נזרק.
  let permalink: string | null = null;
  try {
    permalink = (await igCall(mediaId, { fields: "permalink" }, "GET"))?.permalink ?? null;
  } catch { /* ראו למעלה */ }

  return { post_id: mediaId, post_url: permalink };
}

// ---------------------------------------------------------------------------
// טיפול בנכס אחד
// ---------------------------------------------------------------------------
async function handle(
  sb: any,
  row: any,
  opts: { force: boolean; dryRun: boolean },
  written: Map<string, { description: string; post: string }>,
) {
  const channel: Channel = row.channel === "instagram" ? "instagram" : "facebook_page";
  const gallery: string[] = (row.images ?? []).filter((u: any) => typeof u === "string" && /^https?:\/\//.test(u));
  if (row.marketing_image && /^https?:\/\//.test(row.marketing_image)) {
    // התמונה השיווקית המעוצבת קודמת לגלריה — היא נבנתה בדיוק בשביל פוסט כזה.
    gallery.unshift(row.marketing_image);
  }
  // התקרה חלה על שני המסלולים, לא רק על Graph. לנכס יכולות להיות תשע תמונות,
  // ובמסלול Make כל תמונה היא איטרציה ומודול העלאה — כלומר פי שלושה פעולות
  // בחבילה על נכס אחד, ופוסט שגולל. חמש הן גם מה שפייסבוק מציג בגריד בלי
  // לקפל, ולכן זו אותה תקרה בשני המקומות.
  //
  // ‏אינסטגרם מקבלת JPEG בלבד. תמונות הנכס מה-CRM נשמרות כ-JPEG בכוונה
  // (‏IMAGE_TYPE_EXTERNAL ב-assets/crm.js), אבל תמונה שהגיעה מוואטסאפ או
  // מייבוא יכולה להיות PNG או WebP — והיא נדחית כאן, לא אצל אינסטגרם.
  let images = (channel === "instagram"
    ? gallery.filter((u) => !/\.(png|webp|gif|heic|avif)(\?|#|$)/i.test(u))
    : gallery).slice(0, MAX_PHOTOS);
  if (channel === "instagram") images = await Promise.all(images.map(fitForInstagram));

  // נכס בלי תמונה אינו מפורסם. ‏pending_property_publications כבר מסננת אותו
  // (מיגרציה 20261020090000), ולכן אין דרך מוכרת להגיע לכאן — אבל אם שתי
  // ההגדרות ייפרדו אי פעם, עדיף דילוג מתועד על פני באנדל שנופל ב-Make עם
  // ‏Missing value of required parameter 'url', מכבה את התרחיש ועוצר את התור.
  // הבדיקה מקדימה את הקריאה ל-Claude: אין טעם לכתוב תיאור לפוסט שלא ייצא.
  if (!images.length) {
    const jpegOnly = channel === "instagram" && gallery.length > 0;
    if (!opts.dryRun) {
      await sb.from("property_publications").update({
        status: "skipped",
        last_error: jpegOnly
          ? "אין לנכס תמונת JPEG - אינסטגרם אינה מקבלת PNG או WebP"
          : "נכס בלי תמונה - לא מפרסמים פוסט בלי תמונות",
      }).eq("id", row.publication_id);
    }
    return { property_id: row.property_id, channel, skipped: jpegOnly ? "no_jpeg" : "no_image" };
  }

  // ‏"+ מע״מ" ליד מחיר של נכס מסחרי (‏priceLine) דורש את price_includes_vat,
  // ו-pending_property_publications אינה מחזירה אותו. קריאה אחת לנכס
  // זולה בהרבה משינוי סוג ההחזרה של הפונקציה במסד.
  // ‏באותה קריאה: הסוכן/ת, לשורת הקריאה לפעולה (‏ctaTier), ויחידת המחיר
  // (‏price_unit - "למ״ר" במקום "לחודש", docs/price-unit.md), ורישיון התיווך
  // של הסוכן/ת (‏agentLicense).
  if (!("price_includes_vat" in row) || !("price_unit" in row) || !("cta_tier" in row) || !("agent_license" in row)) {
    const { data: prop } = await sb.from("properties").select("price_includes_vat, price_unit, agent_id")
      .eq("id", row.property_id).maybeSingle();
    if (!("price_includes_vat" in row)) row.price_includes_vat = prop?.price_includes_vat ?? null;
    if (!("price_unit" in row)) row.price_unit = prop?.price_unit ?? null;
    row.cta_tier = await ctaTier(sb, prop?.agent_id);
    row.agent_license = await agentLicense(sb, prop?.agent_id);
  }

  // 1. תיאור שיווקי — רק אם אין, אלא אם ביקשו במפורש לכתוב מחדש
  let generated = false;
  let marketing = written.get(row.property_id) ?? {
    description: (row.marketing_description || "").trim(),
    post: (row.post_text || "").trim(),
  };

  // ‏`written` — תיאור שנכתב כבר בהרצה הזו לאותו נכס בערוץ אחר. בלעדיו
  // שורת האינסטגרם, שנמשכה יחד עם שורת הפייסבוק לפני שהתיאור נשמר, הייתה
  // קוראת ל-Claude בשנית ודורסת את מה שנכתב דקה קודם.
  if ((!marketing.description || opts.force) && !written.has(row.property_id)) {
    const fresh = await generateMarketing(row);
    if (fresh) {
      marketing = fresh;
      generated = true;
      written.set(row.property_id, fresh);
      if (!opts.dryRun) {
        // דרך ה-RPC ולא בעדכון ישיר: היא מה שמסמן את הטקסט כ"נכתב אוטומטית"
        // ומעדכן את טביעת האצבע שלפיה נמדדת ההתיישנות. ‏post_text של
        // הסוכן/ת נשמר בתוכה — המערכת משלימה מה שחסר, לא מחליפה מה שנכתב ביד.
        const { error } = await sb.rpc("apply_property_marketing_description", {
          p_property_id: row.property_id,
          p_description: fresh.description,
          p_post_text: fresh.post,
        });
        if (error) throw new Error(`שמירת התיאור נכשלה: ${error.message}`);
      }
    } else if (!marketing.description) {
      throw new Error("אין תיאור שיווקי ו-ANTHROPIC_API_KEY לא מוגדר");
    }
  }

  // 2. הפוסט
  const message = channel === "instagram"
    ? buildInstagramCaption(row, marketing)
    : buildMessage(row, marketing);
  if (opts.dryRun) {
    return { property_id: row.property_id, channel, dry_run: true, generated, message, images };
  }

  const result = channel === "instagram"
    ? (MAKE_IG_WEBHOOK_URL
        ? await publishViaMake(row, message, images, "instagram")
        : await publishViaInstagramGraph(message, images))
    : (MAKE_WEBHOOK_URL
        ? await publishViaMake(row, message, images)
        : await publishViaGraph(row, message, images));

  // ‏Make ענה 200 ולא החזיר מזהה. לא יודעים אם הפוסט עלה, ולכן גם לא
  // שולחים שוב: אם התרחיש כבוי, הנתונים כבר בתור שלו ויעלו כשיודלק, וכל
  // ניסיון נוסף הוא עוד עותק של אותו פוסט (27.9.2026: ארבעה). השורה נעצרת
  // כ-failed עם סימון שהסוכן התפעולי מחפש, ומי שבודק/ת מחזיר/ה אותה לתור
  // ביד אם הפוסט באמת לא עלה.
  //
  // ‏רק כשדרישת ה-post_id דלוקה. כבויה — תשובת 200 היא אישור, כמו תמיד.
  if ("unconfirmed" in result && result.unconfirmed !== undefined) {
    const { data: req } = await sb.from("pricing_config").select("value")
      .eq("key", "facebook_autopost_require_post_id").maybeSingle();
    if (Number(req?.value ?? 0) === 1) {
      console.error("make unconfirmed", channel, row.property_id, result.unconfirmed);
      await sb.from("property_publications").update({
        status: "failed",
        message,
        description_generated: generated,
        last_error: `${MARK_UNCONFIRMED} Make קיבל את הפוסט ולא החזיר מזהה (${result.unconfirmed}). ` +
          "כנראה שהתרחיש כבוי והפוסט ממתין בתור שלו. לא נשלח שוב כדי לא ליצור כפילות - " +
          "לבדוק את הדף ואת התור ב-Make, ואם הפוסט לא עלה להחזיר לתור ביד.",
      }).eq("id", row.publication_id);
      return { property_id: row.property_id, channel, generated, unconfirmed: result.unconfirmed };
    }
  }

  const { error: markErr } = await sb.rpc("mark_property_publication", {
    p_publication_id: row.publication_id,
    p_ok: true,
    p_message: message,
    p_post_id: result.post_id,
    p_post_url: result.post_url,
    p_error: null,
    p_description_generated: generated,
  });
  // הפוסט כבר בערוץ. שורה שנשארת pending תפורסם שוב בעוד חצי שעה, ולכן
  // כישלון בסימון לא נזרק אלא נרשם ומתוקן בכתיבה ישירה לטבלה — הדרך השנייה
  // לאותו מסד.
  if (markErr) {
    console.error("סימון הפרסום נכשל", row.property_id, markErr.message);
    await sb.from("property_publications").update({
      status: "posted",
      message,
      post_id: result.post_id,
      post_url: result.post_url,
      posted_at: new Date().toISOString(),
      description_generated: generated,
    }).eq("id", row.publication_id);
  }

  return { property_id: row.property_id, channel, generated, post_id: result.post_id, post_url: result.post_url };
}

// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  // האימות של ה-cron ושל ה-service_role עבר ל-cron-auth המשותף. השינוי
  // המהותי: קודם `!CRON_SECRET` פתח את הפונקציה לגמרי כשהסוד לא הוגדר —
  // וזה היה המצב בפרודקשן. ‏JWT של מנהל/ת פלטפורמה נבדק בנפרד ומאפשר את
  // המסלול הידני מהדשבורד.
  const authHeader = req.headers.get("Authorization") || "";
  const internal = authorizeInternalCaller(req);
  const cronOk = internal.ok;
  const serviceOk = internal.ok && internal.via === "service_role";

  const sb = createClient(supabaseUrl, serviceRoleKey);

  let adminOk = false;
  if (!cronOk && !serviceOk && authHeader) {
    const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await authed.auth.getUser();
    if (userData?.user) {
      const mfa = await mfaGate(authHeader);
      if (mfa) return json({ error: mfa.error }, mfa.status);
      const { data: member } = await sb
        .from("agency_members")
        .select("is_platform_admin, active")
        .eq("user_id", userData.user.id)
        .maybeSingle();
      adminOk = Boolean(member?.active && member?.is_platform_admin);
    }
  }

  if (!cronOk && !serviceOk && !adminOk) {
    // חוסר הגדרה (503) לא מתחפש ל-401: מנהל/ת שנכנס/ת ידנית עדיין מקבל/ת
    // מעבר, אבל קורא שנדחה מקבל את הסיבה האמיתית.
    if (!internal.ok && internal.status === 503) {
      // תקלת הגדרה שלנו, ולכן היא נרשמת — בניגוד ל-401 שמתחתיה, שקורא
      // חיצוני יכול לייצר בכמות ולהציף את היומן. בלי השורה הזו סוד cron
      // שנמחק מ-Vault היה עוצר את כל התור בשקט מוחלט.
      console.error("cron auth לא מוגדר", internal.error, internal.detail ?? "");
      return json({ error: internal.error, detail: internal.detail }, 503);
    }
    return json({ error: "unauthorized" }, 401);
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {}; // ‏pg_cron שולח בקשה בלי גוף
  }

  const propertyId: string | null = body?.property_id ?? null;
  const force = Boolean(body?.force);
  const dryRun = Boolean(body?.dry_run);
  // פרסום ידני הוא לערוץ אחד. ברירת המחדל נשארת פייסבוק, כמו שהייתה.
  const manualChannel: Channel = body?.channel === "instagram" ? "instagram" : "facebook_page";
  if (body?.channel && !CHANNELS.includes(body.channel)) {
    return json({ error: "unknown_channel", detail: String(body.channel) }, 400);
  }

  if (!dryRun && !READY_CHANNELS.length) {
    // אף ערוץ לא מחובר. לא נוגעים בתור: השורות ימתינו לחיבור ולא יישרפו
    // על חמישה ניסיונות כושלים.
    //
    // שלוש היציאות המוקדמות כאן ולמטה מחזירות 500 ומשאירות את התור כמו
    // שהוא — וזה נכון. מה שלא היה נכון הוא שהן עשו זאת **בשקט**: ‏POST | 500
    // ביומן ה-Edge Functions בלי שום שורה שמסבירה למה, והתסמין היחיד הוא
    // שורה שנשארת pending עם attempts=0 אחרי מועד הפרסום שלה. כך נעלמה
    // הרצה ב-11.9.2026 בלי שאפשר היה לשחזר את הסיבה בדיעבד.
    console.error("publish_not_configured: אין ערוץ מחובר - לא פייסבוק (MAKE_FACEBOOK_WEBHOOK_URL / FACEBOOK_PAGE_ID+TOKEN) ולא אינסטגרם (MAKE_INSTAGRAM_WEBHOOK_URL / INSTAGRAM_ACCOUNT_ID)");
    return json({ error: "publish_not_configured" }, 500);
  }
  if (propertyId && !dryRun && !CHANNEL_READY[manualChannel]) {
    console.error("channel_not_configured", manualChannel);
    return json({ error: "channel_not_configured", channel: manualChannel }, 500);
  }

  // ‏ערוץ Make שהתרחיש שלו כבוי אינו נשלח. השורות שלו לא נתפסות ולא שורפות
  // ניסיון; הן מקבלות סימון ב-last_error כדי שיהיה ברור בתור למה הן ממתינות,
  // וממשיכות מעצמן ברגע שהתרחיש חוזר לפעול.
  const channelsNow = propertyId ? [manualChannel] : [...READY_CHANNELS];
  const scenarioOff: Channel[] = [];
  if (!dryRun) {
    for (const ch of channelsNow) {
      const viaMake = ch === "instagram" ? Boolean(MAKE_IG_WEBHOOK_URL) : Boolean(MAKE_WEBHOOK_URL);
      if (viaMake && (await makeScenarioActive(ch)) === false) scenarioOff.push(ch);
    }
  }
  if (scenarioOff.length) {
    console.error("make_scenario_off", scenarioOff.join(","));
    await sb.from("property_publications").update({
      last_error: `${MARK_SCENARIO_OFF} תרחיש Make של הערוץ כבוי - לא נשלח כדי שהפוסט לא ייכנס לתור של Make ויוכפל. ימשיך מעצמו כשהתרחיש יחזור לפעול.`,
    }).in("channel", scenarioOff).eq("status", "pending").lte("publish_after", new Date().toISOString());
    if (propertyId) {
      return json({ error: "make_scenario_off", channel: manualChannel }, 409);
    }
  }
  const channelsToPull = channelsNow.filter((c) => !scenarioOff.includes(c));
  if (!propertyId && !dryRun && !channelsToPull.length) {
    return json({ ok: true, processed: 0, skipped_channels: scenarioOff });
  }

  // בקשה ידנית לנכס מסוים — מכניסים אותו לתור (או מחזירים אותו אליו) לפני
  // המשיכה. בלי זה נכס שכבר פורסם לא יופיע ברשימה.
  //
  // ‏בדיקה יבשה לא מחזירה שורה לתור: המשמעות הייתה שהצצה בטקסט של נכס
  // שכבר פורסם מזמינה אותו לפרסום שני בהרצת ה-cron הבאה. לכן dry_run רואה
  // רק נכס שממתין ממילא.
  //
  // ‏ולכן בבדיקה יבשה לא קוראים לה בכלל — גם בלי force היא **יוצרת** שורה
  // לנכס שאין לו אחת בערוץ (כל נכס ותיק, באינסטגרם), והשורה הזו הייתה
  // יוצאת לפוסט בהרצה הבאה.
  // בחירות רשתות שנרשמו כשהדגל היה כבוי. עד 10 נכסים בסבב, ואז התור
  // הרגיל מכבד השהיה ותקרה. בלי הדגל או בלי הפונקציה: לא נוגעים.
  if (!propertyId && !dryRun) {
    const drained = await sb.rpc("gabriela_social_drain", { p_limit: 10 });
    if (drained.error) {
      const code = String(drained.error.code || "");
      const msg = String(drained.error.message || "");
      if (code !== "42883" && code !== "PGRST202" && code !== "42P01" && code !== "PGRST205"
        && !/gabriela_social_drain|does not exist|schema cache/i.test(msg)) {
        console.error("gabriela social drain failed", code, msg.slice(0, 300));
      }
    }
  }

  if (propertyId && !dryRun) {
    const { error } = await sb.rpc("queue_property_publication", {
      p_property_id: propertyId,
      p_channel: manualChannel,
      p_force: true,
      p_delay_minutes: 0,
    });
    if (error) {
      console.error("queue_failed", propertyId, error.message);
      return json({ error: "queue_failed", detail: error.message }, 500);
    }
  }

  const { data: rows, error } = await sb.rpc("pending_property_publications", {
    p_limit: propertyId ? 1 : BATCH,
    p_property_id: propertyId,
    // בדיקה יבשה מותרת גם לערוץ שעוד לא חובר — כך רואים את הכיתוב לפני
    // שמחברים. פרסום אמיתי מושך רק ערוצים שיש להם סודות.
    p_channels: dryRun ? channelsNow : channelsToPull,
  });
  if (error) {
    console.error("queue_read_failed", error.message);
    return json({ error: "queue_read_failed", detail: error.message }, 500);
  }
  if (!rows?.length) {
    return json({
      ok: true,
      processed: 0,
      ...(propertyId
        ? { note: "הנכס אינו ממתין לפרסום - לא פעיל, או שכבר פורסם ובבדיקה יבשה לא מחזירים אותו לתור" }
        : {}),
    });
  }

  const results: any[] = [];
  const written = new Map<string, { description: string; post: string }>();
  const startedAt = Date.now();
  for (const row of rows) {
    // לפני התפיסה: שורה שלא נתפסה נשארת בתור כמו שהיא, בלי ניסיון שנשרף.
    if (results.length && Date.now() - startedAt > RUN_BUDGET_MS) {
      results.push({ property_id: row.property_id, channel: row.channel, skipped: "run_budget" });
      continue;
    }
    try {
      // התפיסה קודמת לכל השאר. שתי הרצות חופפות של ה-cron מושכות את אותה
      // שורה, ובלי זה שתיהן היו מפרסמות את אותו נכס.
      if (!dryRun) {
        const { data: claimed } = await sb.rpc("claim_property_publication", {
          p_publication_id: row.publication_id,
        });
        if (!claimed) {
          results.push({ property_id: row.property_id, skipped: "claimed_by_another_run" });
          continue;
        }
      }
      results.push(await handle(sb, row, { force, dryRun }, written));
    } catch (e) {
      if (e instanceof LivingSizeClaimError) {
        console.error("living_size_claim", row.property_id);
        if (!dryRun) {
          const { error: closeErr } = await sb.from("property_publications").update({
            status: "failed",
            last_error: "living_size_claim",
          }).eq("id", row.publication_id);
          if (closeErr) console.error("living_size_claim_mark", row.property_id, closeErr.message);
        }
        results.push({ property_id: row.property_id, channel: row.channel, skipped: "living_size_claim" });
        continue;
      }
      const message = e instanceof Error ? e.message : String(e);
      console.error("פרסום נכס נכשל", row.channel, row.property_id, message);
      if (!dryRun) {
        await sb.rpc("mark_property_publication", {
          p_publication_id: row.publication_id,
          p_ok: false,
          p_message: null,
          p_post_id: null,
          p_post_url: null,
          p_error: message.slice(0, 500),
          p_description_generated: false,
        });
      }
      results.push({ property_id: row.property_id, channel: row.channel, error: message });
    }
  }

  return json({
    ok: true,
    processed: results.length,
    results,
    ...(scenarioOff.length ? { skipped_channels: scenarioOff } : {}),
  });
});
