/* ============================================================================
   תגיות שיתוף לדפי הפירוט — מוזרקות בשרת, לפני שהדפדפן מקבל את הדף
   ----------------------------------------------------------------------------
   ## הבעיה

   שבעת דפי הפירוט — נכס, משרד, סוכן/ת, פרויקט, חברה יזמית, בעל/ת מקצוע
   וכתבה — הם קבצים סטטיים: הכותרת בהם היא "נכס | שוק נדל״ן", והתוכן
   האמיתי נטען ב-JS אחרי שהדף כבר בדפדפן.

   הסורק של וואטסאפ **אינו מריץ JS**. הוא מושך את ה-HTML, מחפש תגיות
   ‎og:‎ — ולא מוצא אף אחת. התוצאה היא שקישור לנכס שסוכן/ת שולח/ת ללקוח/ה
   מופיע בשיחה ככתובת עירומה: בלי תמונה, בלי כותרת, בלי מחיר.

   בשוק שבו וואטסאפ הוא ערוץ ההפצה העיקרי, זה מחיר ישיר על כל שיתוף.
   אותו דבר בפייסבוק, בטלגרם ובתצוגה המקדימה של גוגל.

   ## מה הפונקציה עושה

   רצה על ה-edge לפני שהתשובה יוצאת, מושכת את הנכס/המשרד/הסוכן מ-Supabase,
   ומזריקה ל-‎<head>‎ תגיות ‎og:‎, ‎twitter:‎ ו-‎canonical‎. בדף נכס היא גם
   חושפת את גוף המודעה ומכניסה את תמונת השער, כדי שהפוטר לא יקפוץ
   וה-LCP לא יחכה ל-JS. שאר הדפים לא משתנים מעבר לתגיות.

   ## שני סוגי דפים, ולמה ההזרקה שונה בהם

   נכס, משרד וסוכן/ת אינם נושאים תגיות ‎og:‎ כלל, ולכן הן נכתבות כאן מאפס.

   פרויקט, חברה יזמית, בעל/ת מקצוע וכתבה **כן** נושאים אותן — עם ערכים
   כלליים ועם ‎id‎ (‏‎ogTitle‎, ‎metaDescription‎, ‎ogDescription‎, ‎ogImage‎),
   כי ה-JS שלהם ממלא אותן אחרי הטעינה. שם התפקיד כאן הוא **למלא את
   התגיות הקיימות ולא להוסיף חדשות**, משתי סיבות:

     • תגית ‎og:title‎ כפולה משאירה לסורק לבחור, והוא בוחר את הכללית.
     • ה-JS בדפים האלה כותב ‎el('ogTitle').content = …‎ **בלי בדיקת null**.
       הסרה של התגית הייתה זורקת ‎TypeError‎ באמצע ‎renderMeta‎ ושוברת את
       כל מה שבא אחריה בדף — כלומר ההזרקה לסורק הייתה משלמת בדף של הגולש/ת.

   ‏og:type נשאר כפי שהדף כתב אותו (‏article‎ לכתבה, ‎profile‎ לבעל/ת מקצוע),
   ונכתב כ-‎website‎ רק בדפים שאין בהם אחד.

   ## שלוש החלטות שחשוב להבין

   ‏**1. מפתח anon ולא service_role.** הפונקציה רואה בדיוק מה שגולש/ת
   אנונימי/ת רואה, ו-RLS חל עליה כרגיל. נכס שאינו ‎active‎ פשוט לא יימצא,
   והדף יוגש עם התגיות הכלליות. אין כאן שום הרשאה חדשה.

   ‏**2. מספר הבית ממוסך.** ‏docs/property-address-privacy.md קובע שדף
   הנכס מציג רחוב ושכונה ולא כתובת מלאה, ואומר במפורש שזה חל גם על מה
   שנראה בשיתוף. ‎maskHouseNumber‎ כאן היא העתק מדויק של זו שב-
   ‏property.html. **בלעדיה הפונקציה הזו הייתה מדליפה את מספר הבית לכל
   שיתוף בוואטסאפ** — כלומר הופכת את כלל הפרטיות לאות מתה.

   ‏**3. כישלון אינו noindex, ובנכס הוא גם אינו 200.** כל קריאת רשת עטופה
   ב-timeout קצר. כשל (‏5xx, ‏401, ‏timeout) **אינו** מקבל noindex: הסקה
   ממנו הייתה מוחקת נכסים חיים בגלל שנייה של Supabase איטי. בדף נכס הכשל
   יוצא 503 עם Retry-After ו-no-store, וה-HTML המקורי נשאר כדי שה-JS ימלא.
   בשאר דפי הפירוט הכשל עדיין מחזיר את התשובה המקורית כמו שהיא.

   ## ‏canonical, וכתובת אחת לכל דף

   ‏professional ו-article מקבלים גם ‎?slug=‎ וגם ‎?id=‎ (קישורים ישנים,
   ופרופיל שעוד לא נשמר פעם אחת). שתי הכתובות מגישות את אותו תוכן, וזה
   בדיוק המצב שגוגל קוראת לו תוכן משוכפל.

   לכן ה-‎canonical‎ כאן נבנה **מה-slug שחזר מהמסד**, ולא מהפרמטר שבכתובת:
   פנייה ב-‎?id=‎ מצהירה על ‎?slug=‎ כמקור. זו גם הכתובת היחידה שנכנסת
   ל-sitemap (‏docs/sitemap.md), ולכן השתיים מסכימות.

   ‏**ולכן דף פירוט אינו נושא תגית ‎canonical‎ סטטית בקובץ ה-HTML שלו** —
   בשונה מ-18 הדפים הסטטיים, שכן נושאים אחת (‏scripts/check_canonical.py).
   תגית סטטית ב-‎property.html‎ הייתה מצהירה ‎/property‎ בלי ‎?id=‎, ובמסלול
   הנפילה כאן — ‏Supabase איטי, נכס שאינו ‎active‎, כל ‎catch‎ בקובץ — היא
   הייתה נשארת בדף ומאחדת את **כל** הנכסים לכתובת אחת. כלומר תקלה זמנית
   בשרת הייתה מוחקת כל דפי הנכסים מהאינדקס. היום כשל כזה פשוט משאיר דף
   בלי ‎canonical‎, וזה מה שהיה לפני הפונקציה הזו.

   ## ודף פירוט שאין מאחוריו רשומה — ‎noindex‎

   ‏"דף בלי canonical" הוא מצב תקין כשהוא נדיר, אבל יש מצב שבו הוא **חוזר
   על עצמו בשבע כתובות זהות**: ‎/property‎ בלי ‎?id=‎, נכס שנמכר ואינו
   ‎active‎, ‎?slug=‎ שנמחק. בכל אלה הדף מציג "לא נמצא", וה-HTML זהה
   לחלוטין בין כתובת לכתובת. ‏Search Console קורא לאשכול הזה **"עותק
   משוכפל בלי שנבחר דף קנוני על ידי המשתמש"** — וזה בדיוק מה שהוא.

   התשובה כאן אינה ‎canonical‎ אלא ‎noindex,follow‎, ומההבחנה הזו נגזר גם
   ‎Fetched‎ למטה: המסלול נבחר **רק** כשהמסד ענה במפורש שאין רשומה
   (‏406/404), ולעולם לא כשלא הצלחנו לשאול. ‏canonical במקומו היה מאחד
   נכסים אמיתיים אל ‎/property‎ ברגע הראשון של Supabase איטי — הכשל שכל
   הסעיף שמעל נבנה כדי למנוע.

   בדף נכס, "אין רשומה" הוא **404** עם no-store (לא 200 שנשמר לדקה),
   והמשפט "הנכס לא נמצא" הוא פסקה ולא H1. H1 יחיד נשאר ‎#propTitle‎.
   אותו 404 גם למשרד ולסוכן/ת כשה-slug אינו קיים. ‎/agent‎ ו-‎/agency‎
   בלי slug מופנים (301) אל ‎/agents‎ ו-‎/agencies‎. שאר דפי הפירוט
   נשארים 200 עם noindex.

   ## מטמון

   תשובה שהתמלאה נשמרת ב-CDN של Netlify לדקה (‏stale-while-revalidate
   לחמש), כדי שלא תצא קריאה ל-Supabase על כל צפייה. הדפדפן עצמו מקבל
   ‎must-revalidate‎. ‏404 ו-503 של דף נכס הם no-store: נכס שפורסם אחר כך,
   או כשל של דקה, לא נתקעים במטמון. כשל מסד בדף נכס מגיש קודם את העותק
   המלא האחרון ב-200 (‏lib/last-good.ts); 503 רק כשאין עותק. שאר דפי
   הפירוט אינם עוברים ל-503 בכשל.
   ========================================================================== */

import type { Config, Context } from "https://edge.netlify.com/v1/index.ts";
/* ‏גוף הכתבה ו"על המשרד": אותו קוד שהדפדפן מריץ, מיובא לתופעת הלוואי שלו
   (‏globalThis.ShukArticleBody / ShukAgencyAbout) - כך מה שהשרת כותב והטקסט
   שה-JS כותב אחריו אינם יכולים להתפצל. */
import "../../assets/listing-media.js";
import "../../assets/article-body.js";
import "../../assets/agency-about.js";
/* ‏עיר המשרד וכותרת הדף - אותו כלל ש-agency.js כותב אחרי הטעינה. */
import "../../assets/markets.js";
import "../../assets/agency-place.js";
import "../../assets/specialties.js";
import "../../assets/agency-public.js";
import { neighborhoodPublicName } from "../../supabase/functions/_shared/neighborhood-public.ts";
import { lastGoodKey, recall, remember, waitUntilOf } from "./lib/last-good.ts";
import { liveMarketSlugs, neighborhoodIndexable } from "./lib/indexability.ts";
import { registry } from "./lib/markets.ts";
import "../../assets/air-living.js";
import "../../assets/listing-title.js";

type ArticleBlock = { tag: "p" | "h2" | "blockquote" | "ul"; text?: string; items?: string[]; lead?: boolean; cite?: string };
const shared = globalThis as unknown as {
  ShukArticleBody: {
    parse: (text: string) => ArticleBlock[];
    html: (text: string) => string;
    isPressSummary: (a: Record<string, unknown>) => boolean;
    pageH1: (a: Record<string, unknown>) => string;
    pressDocumentTitle: (a: Record<string, unknown>) => string;
    pressDescription: (a: Record<string, unknown>) => string;
    pressJsonLd: (a: Record<string, unknown>, canonical: string) => Record<string, unknown>;
    guideAbout: (a: Record<string, unknown>, origin: string) => Record<string, unknown> | null;
  };
  ShukAgencyAbout: { paragraphs: (a: Record<string, unknown>) => string[] };
  ShukAgencyPlace?: {
    officeCity: (a: Record<string, unknown>) => string;
    title: (name: unknown, city: string) => string;
    description: (opts: Record<string, unknown>) => string;
  };
  ShukAgencyPublic?: {
    LISTING_LIMIT: number;
    phoneOk: (phone: unknown) => boolean;
    sortTeam: (members: Record<string, unknown>[]) => Record<string, unknown>[];
    pickContact: (members: Record<string, unknown>[]) => Record<string, unknown> | null;
    teamHtml: (members: Record<string, unknown>[], opts?: { agencyName?: string; pageUrl?: string }) => string;
    listingsHtml: (props: Record<string, unknown>[]) => string;
    listingLinksHtml: (props: Record<string, unknown>[]) => string;
    contactHtml: (address: unknown, phone: unknown) => string;
    bannerCtaHtml: (phone: unknown, waHref: unknown, name: unknown) => string;
    expertiseLabels: (ids: string[], declared: boolean) => string[];
    expertiseChips: (ids: string[], declared: boolean) => string;
    statGridHtml: (count: number | null, ethics: boolean) => string;
    trendChipHtml: () => string;
  };
  Specialties?: {
    forAgency: (agency: Record<string, unknown>, properties: unknown) => { source: string; ids: string[] };
    iconFor: (id: string) => string;
  };
};

const SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";

const SITE = "https://shuknadlan.co.il";
const DEFAULT_IMAGE = `${SITE}/assets/logo-shuknadlan.png`;
/* ‏לוגו הארגון בנתונים המובנים. ה-PNG של השיתוף הוא 512×610, וגוגל מבקשת
   לוגו ריבועי (לפחות 112). הריבוע הוא אותו סמל בריפוד, לא מתיחה. */
const ORG_LOGO = `${SITE}/assets/logo-shuknadlan-square.png`;
const SITE_NAME = "שוק נדל״ן";
const FETCH_TIMEOUT_MS = 1200;
/* מפתח המטמון ב-CDN: רק הפרמטר שבוחר את הרשומה. ‏utm, ‏fbclid ו-gclid
   אינם עותק נפרד, ואין עוגייה שמשנה את הדף. */
const DETAIL_VARY = "query=id|slug";

/* ---------- עזרים ---------- */

/* אותה בריחה כמו assets/esc.js. הערכים כאן מגיעים מהמסד — כותרת שסוכן/ת
   הקליד/ה — ונכנסים ל-content="…" של תגית meta. */
function esc(s: unknown): string {
  return String(s === null || s === undefined ? "" : s)
    .replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
    );
}

/* העתק מדויק של maskHouseNumber ב-property.html. מוחקת מספר ולא מילה:
   דורשת גבול ספרה משני הצדדים, כדי ש-"52" לא ייחתך מתוך "152" ולא מתוך
   "128 מ״ר" שבאותה כותרת. */
function maskHouseNumber(text: unknown, houseNumber: unknown): string {
  const t = String(text || "");
  const hn = String(houseNumber ?? "").trim();
  if (!t || !hn) return t;
  const re = new RegExp(
    "(^|[^\\d])" + hn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?!\\d)",
    "g",
  );
  return t
    .replace(re, "$1")
    .replace(/\s+/g, " ")
    .replace(/\s+([,·])/g, "$1")
    .replace(/^[\s,·—–-]+|[\s,·—–-]+$/g, "")
    .trim();
}

function clamp(s: string, max: number): string {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "…";
}

/* ‏מדריך בלי תקציר קצר: חיתוך על גבול מילה, בלי מקף ארוך ובלי שלוש נקודות. */
function clipWords(s: string, max: number): string {
  const t = String(s || "").replace(/[—–]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  let cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  if (sp > 40) cut = cut.slice(0, sp);
  return cut.replace(/[—–\s]+$/g, "").trim();
}

/* כתובת מוחלטת: הסורק של וואטסאפ אינו פותר נתיבים יחסיים ב-og:image. */
function absolute(u: unknown): string {
  const s = String(u || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return SITE + (s.startsWith("/") ? s : "/" + s);
}

/* כתובת תמונה שנכנסת ל-src. רק http(s) על הדומיינים שלנו, או נתיב יחסי
   באתר. javascript: ומארח זר לא נכתבים לדף. אותו רעיון כמו safeImageUrl
   ב-agency.js, עם הגבלת דומיין כי כאן הכתובת מגיעה מהמסד אל ה-HTML. */
function safeImageUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (!s || s.startsWith("//")) return "";
  if (s.startsWith("/") || s.startsWith("assets/")) return s;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    const host = u.hostname.toLowerCase();
    if (host === "obookujgolazrwycsiyn.supabase.co" || host === "shuknadlan.co.il" || host === "www.shuknadlan.co.il") {
      return s;
    }
  } catch { /* לא כתובת */ }
  return "";
}

/* ‏שלוש תשובות ולא שתיים, וההפרדה בין השתיים האחרונות היא כל העניין:
   ‏"אין רשומה כזו" ו-"לא הצלחנו לשאול" נראים אותו דבר מכאן — שניהם חוסר
   מידע — אבל ההשלכה שלהם הפוכה. על הראשון מותר להסיק שאין דף לאנדקס
   (‏noindex למטה); על השני אסור להסיק דבר, כי הסקה ממנו הייתה מוחקת
   נכסים חיים מגוגל בגלל שנייה אחת של Supabase איטי. */
type Fetched =
  | { kind: "row"; row: Record<string, unknown> }
  | { kind: "missing" }
  | { kind: "error"; status?: number };

async function sbFetch(path: string): Promise<Fetched> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/vnd.pgrst.object+json",
      },
      signal: ctrl.signal,
    });
    /* ‏PostgREST עם ‎Accept: vnd.pgrst.object+json‎ מחזיר 406 (‏PGRST116)
       כשלא חזרה בדיוק שורה אחת, ו-404 לנתיב שאינו קיים. **רק שני אלה**
       הם "אין רשומה". ‏401/403 (מפתח שהוחלף, מדיניות RLS שהשתנתה), 5xx,
       ‏timeout ו-JSON פגום הם "לא יודעים" — ומי שיסווג אותם כאן כחוסר
       רשומה יקבל noindex על כל האתר בבת אחת, בשקט. */
    if (res.status === 404 || res.status === 406) return { kind: "missing" };
    if (!res.ok) return { kind: "error", status: res.status };
    const row = await res.json();
    // ‏גרסה עתידית שתחזיר 200 עם null במקום 406 עדיין תיקרא נכון
    return row && typeof row === "object" ? { kind: "row", row } : { kind: "missing" };
  } catch {
    return { kind: "error" }; // ‏timeout, רשת, JSON פגום — הדף יוצא כמו שהוא
  } finally {
    clearTimeout(timer);
  }
}

/* רשימה. null הוא כשל (הדף ממשיך בלעדיה). מערך ריק הוא תשובה. */
async function sbList(path: string): Promise<Record<string, unknown>[] | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/json",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data as Record<string, unknown>[] : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- בניית התגיות לכל סוג דף ---------- */

type Meta = {
  title: string;
  description: string;
  image: string;
  canonical: string;
  /* רק לכתבה — ‎article:published_time‎ ו-‎article:modified_time‎ */
  publishedAt?: string;
  modifiedAt?: string;
  /* ‏נתונים מובנים (JSON-LD): נכס, משרד, סוכן/ת וכתבה. ראו "תוכן לסורק" למטה. */
  jsonLd?: unknown;
  /* ‏אלמנטים בדף שמתמלאים בטקסט כבר בשרת, לפי id. ה-JS כותב אליהם שוב
     אחר כך, אותו ערך בדיוק - כך שבדפדפן אין שינוי, ומי שאינו מריץ JS
     רואה מודעה ולא "-". */
  fills?: { id: string; text: string }[];
  /* ‏אלמנטים שה-hidden שלהם יורד יחד עם המילוי (‏descSection) */
  reveal?: string[];
  /* ‏אלמנט ריק שמקבל מבנה ולא רק טקסט (‏גוף הכתבה, "על המשרד"). ה-HTML
     נבנה כאן בבריחה מלאה, וה-JS בונה אחריו את אותו מבנה ב-textContent. */
  inner?: { id: string; html: string }[];
  /* דף נכס: חושפים את המודעה, שומרים מקום לסרגל, ומכניסים את תמונת השער.
     placeholder: אין תמונה ואין פוסטר, והשער הוא קובץ הפלטפורמה. */
  paint?: { count: number; html: string; lcp: string; placeholder?: boolean };
  /* דף משרד: חושפים את התוכן כבר ב-HTML (agency-ready), ועם תמונת נושא
     גם has-cover. preloadImage היא תמונת ה-LCP, אותה כתובת כמו ה-img. */
  bodyClass?: string;
  preloadImage?: string;
  /* מאפיין על אלמנט קיים (ה-href של רצועת המשרד בדף נכס). */
  attrs?: { id: string; name: string; value: string }[];
  /* מחלקה על אלמנט קיים, בלי לדרוס את השאר (is-on למקטע שמולא). */
  addClass?: { id: string; className: string }[];
  /* מקטע ריק יורד מה-HTML. כשל בשאילתה אינו מוחק - הדפדפן עוד עשוי למלא. */
  omitIds?: string[];
  /* משרד שנמצא: בלי המשפטים המוסתרים "המשרד לא נמצא" / "לא נמצאו נכסים". */
  stripAgencyMiss?: boolean;
  /* כשל בשאילתה משנית: הדף יוצא, אבל לא נשמר במטמון. */
  noStore?: boolean;
  /* ‏דף נכס בלי עיר ומחוץ לתיבת השוק (‏P0-A2): 200 עם כל התגיות, ועוד noindex */
  noindex?: boolean;
};

/* ‏מה שפונקציית ה-meta מחזירה: תגיות, "אין רשומה" (‏noindex), או null —
   לא הצלחנו לברר, ואז הדף יוצא כמו שהוא בדיוק כמו קודם. */
type MetaResult = Meta | "missing" | null;

const nis = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? "₪" + v.toLocaleString("he-IL") : "";
};

/* ‏PostgREST מחזיר numeric כמחרוזת — ‎rooms‎ מגיע כ-"4.0", ו-‎`${p.rooms}`‎
   היה כותב "4.0 חד׳" בכל תצוגה מקדימה בוואטסאפ. חצי חדר קיים ומשמעותי
   ("3.5 חד׳"), ולכן רק האפס הסופי נופל ולא כל השבר. */
const num = (n: unknown): string => {
  // ‏null ומחרוזת ריקה הם שניהם 0 אחרי Number() — נכס מסחרי בלי חדרים היה
  // מקבל "0 חד׳" בתצוגה המקדימה. ערך חסר או אפס פשוט לא נכתב.
  if (n === null || n === undefined || String(n).trim() === "") return "";
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "";
  return String(Number(v.toFixed(1)));
};

/* ---------- תוכן לסורק: מה שמנועי AI ותוצאות עשירות צריכים ----------

   ‏og: מספיק לתצוגה מקדימה בוואטסאפ, אבל לא לשני קוראים אחרים:

   ‏1. **גוגל, לתוצאה עשירה.** בלי נתונים מובנים היא יודעת שיש כאן דף, לא
      שיש כאן נכס במחיר מסוים עם מספר חדרים. ‏RealEstateListing + Offer
      אומרים את זה במפורש.
   ‏2. **מנועי AI** (ChatGPT, Perplexity, Claude) **אינם מריצים JS.** עד
      9.10.2026 ה-H1 בדף נכס היה "-" והתיאור ריק, כי שניהם נכתבים ב-
      ‏assets/property.js אחרי הטעינה. סורק כזה ראה כותרת ותיאור קצר
      בתגיות, וגוף דף ריק - כלומר אין מה לצטט.

   לכן הכותרת והתיאור נכתבים כאן גם לתוך הדף עצמו (‏fills), באותו id
   שה-JS כותב אליו אחר כך - **אותו ערך בדיוק**, ולכן בדפדפן לא משתנה דבר.
   בחירת התיאור היא העתק של ‎renderDescription‎: הנוסח השיווקי, חוץ מנוסח
   מתיישן כשיש תיאור מודעה (‏docs/marketing-description.md).

   כותרת ה-H1, שורת הכתובת ו-streetAddress כוללים רחוב ומספר בית, אותו
   נוסח כמו publicHeadline ב-assets/property.js. גוש, חלקה וקואורדינטות
   לא נכנסים. docs/property-address-privacy.md. */

const APARTMENT_TYPES = new Set(["דירה", "דירת גן", "גג/פנטהאוז", "מיני פנטהאוז", "דופלקס", "טריפלקס"]);
const HOUSE_TYPES = new Set(["בית פרטי/קוטג'", "דו משפחתי"]);

/* ‏Accommodation (דירה/בית) נושא חדרים, שטח וקומה; נכס מסחרי או מגרש אינו
   "מקום לגור בו", ולכן הוא Place - בלי השדות שאינם שייכים לו. */
/* העתק של publicHeadline / publicStreetLine ב-assets/property.js.
   שינוי באחד מחייב את אותו שינוי בשני. */
function streetNameOf(p: Record<string, unknown>): string {
  const raw = String(p.street || p.address || "").trim();
  return maskHouseNumber(raw, p.house_number).replace(/^רחוב\s+/, "").replace(/\s+/g, " ").trim();
}

function publicStreetLine(p: Record<string, unknown>): string {
  const street = streetNameOf(p);
  const hn = String(p.house_number ?? "").trim();
  if (!street) return "";
  return hn ? `${street} ${hn}` : street;
}

function publicHeadline(p: Record<string, unknown>): string {
  const type = String(p.property_type || "").trim();
  const street = streetNameOf(p);
  const city = String(p.city || "").trim();
  const hn = String(p.house_number ?? "").trim();
  const rooms = num(p.rooms);
  const fallback = maskHouseNumber(p.title, p.house_number) || String(p.title || "נכס");
  if (!type || !street) return fallback;
  let head = type;
  if (rooms) head += ` ${rooms} חד׳`;
  head += ` ב${street}`;
  if (hn) head += ` ${hn}`;
  if (city) head += `, ${city}`;
  return head;
}

/* מבדיל כותרת רק כשיש עוד מודעה פעילה עם אותו publicHeadline
   (כמה משרדים באותה כתובת). כותרת יחידה נשארת בדיוק כמו שהייתה.
   אותו סדר ב-assets/property.js (‏distinctTitleSuffix). */
function bitSqm(p: Record<string, unknown>): string {
  const n = num(p.size_sqm);
  return n ? `${n} מ״ר` : "";
}
function bitFloor(p: Record<string, unknown>): string {
  if (p.floor === null || p.floor === undefined || String(p.floor).trim() === "") return "";
  const floor = Number(p.floor);
  if (!Number.isFinite(floor)) return "";
  return floor === 0 ? "קומת קרקע" : `קומה ${String(floor)}`;
}
function bitDeal(p: Record<string, unknown>): string {
  if (p.deal_type === "rent") return "להשכרה";
  if (p.deal_type === "sale") return "למכירה";
  return "";
}
/* מחיר חסר או 0 אינו מבדיל. nis(null) הוא "₪0", וזה אסור בכותרת. */
function bitPrice(p: Record<string, unknown>): string {
  const v = Number(p.price);
  if (!Number.isFinite(v) || v <= 0) return "";
  return "₪" + v.toLocaleString("he-IL");
}

function titleSuffix(self: Record<string, unknown>, rows: Record<string, unknown>[]): string {
  const base = publicHeadline(self);
  const group = rows.filter((row) => publicHeadline(row) === base);
  const selfId = String(self.id || "");
  if (!group.some((row) => String(row.id || "") === selfId)) group.push(self);
  if (group.length < 2) return "";
  const picks = [bitSqm, bitFloor, bitDeal, bitPrice];
  const parts: string[] = [];
  let left = group;
  for (const pick of picks) {
    const mine = pick(self);
    if (!mine) continue;
    const same = left.filter((row) => pick(row) === mine);
    if (same.length < left.length) {
      parts.push(mine);
      left = same;
      if (left.length < 2) break;
    }
  }
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

/* אותו pageTitle כמו ב-assets/listing-title.js: חותכים רק את הבסיס,
   הסיומת והמותג נשארים, והאורך הכולל עד 90. */
function pageTitle(base: string, suffix: string): string {
  const shared = (globalThis as unknown as {
    ShukListingTitle: { pageTitle: (base: string, suffix: string) => string };
  }).ShukListingTitle;
  return shared.pageTitle(base, suffix);
}

/* משפט קבוע לתיאור קצר מ-70 תווים. סוג העסקה וסוג הנכס נכנסים אליו.
   כיווני אוויר ושטח סלון (‏metaClause) נשארים בנוסח המספרי. */
const LISTING_NOUN: Record<string, string> = {
  "דירה": "דירה",
  "דירת גן": "דירת גן",
  "דירת גג": "דירת גג",
  "גג/פנטהאוז": "פנטהאוז",
  "מיני פנטהאוז": "מיני פנטהאוז",
  "דופלקס": "דופלקס",
  "טריפלקס": "טריפלקס",
  "בית פרטי/קוטג'": "בית פרטי",
  "דו משפחתי": "דו משפחתי",
  "משרדים": "משרד",
  "חנויות/שטח מסחרי": "חנות",
  "מגרש": "מגרש",
  "מחסן": "מחסן",
  "אולם": "אולם",
  "בניין": "בניין",
};

/* מקום הוא שם שכונה או שם עיר בלבד. רחוב ומספר בית לא נכנסים.
   מילה אחת לסוג העסקה: למכירה, או להשכרה. */
function priceFact(p: Record<string, unknown>): string {
  if (p.price === null || p.price === undefined || String(p.price).trim() === "") return "";
  const v = Number(p.price);
  if (!Number.isFinite(v) || v <= 0) return "";
  const unit = p.price_unit || (p.deal_type === "rent" ? "month" : "total");
  const suffix = unit === "sqm"
    ? (p.deal_type === "rent" ? " למ״ר לחודש" : " למ״ר")
    : unit === "month" ? "/חוד׳" : "";
  return nis(v) + suffix;
}

/* ‏רחוב בלי מספר בית, ואם אין רחוב - השכונה. לעולם לא מספר בית. */
function metaAddress(p: Record<string, unknown>): string {
  return streetNameOf(p) || propertyHoodName(p) || "";
}

function listingMetaDescription(p: Record<string, unknown>): string {
  const size = num(p.size_sqm) ? `${num(p.size_sqm)} מ״ר` : "";
  const facts = [priceFact(p), size, metaAddress(p)].filter(Boolean);
  const noun = LISTING_NOUN[String(p.property_type || "").trim()] || "נכס";
  const deal = p.deal_type === "rent" ? "להשכרה" : "למכירה";
  const place = listingPlace(p);
  const where = place ? ` ב${place}` : "";
  const sentence = `${noun} ${deal}${where}. תמונות, מפה ופנייה ישירה דרך האתר.`;
  return facts.length ? `${facts.join(" · ")}. ${sentence}` : sentence;
}

function propertyHoodName(p: Record<string, unknown>): string {
  const raw = p.neighborhoods;
  const row = Array.isArray(raw) ? raw[0] : raw;
  return neighborhoodPublicName(row as { name?: string | null; is_planned?: boolean | null } | null);
}

function listingPlace(p: Record<string, unknown>): string {
  const hood = propertyHoodName(p);
  const city = String(p.city || "").trim();
  if (hood && hood !== city) return hood;
  return city;
}

/* אותו siblingFilter כמו ב-assets/listing-title.js. בלי רחוב: עיר, סוג,
   ורחוב וכתובת ריקים. שכונה לא מסוננת. כשל או עמוד חסר: null, בלי מבדיל. */
function siblingFilter(p: Record<string, unknown>): string | null {
  const shared = (globalThis as unknown as {
    ShukListingTitle: {
      siblingFilter: (row: Record<string, unknown>) => string;
      SIBLING_PAGE: number;
    };
  }).ShukListingTitle;
  const filter = shared.siblingFilter({
    city: p.city,
    property_type: p.property_type,
    streetName: streetNameOf(p),
  });
  return filter || null;
}

function siblingPageSize(): number {
  return (globalThis as unknown as {
    ShukListingTitle: { SIBLING_PAGE: number };
  }).ShukListingTitle.SIBLING_PAGE;
}

async function siblingRows(p: Record<string, unknown>): Promise<Record<string, unknown>[] | null> {
  const filter = siblingFilter(p);
  if (!filter) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  const all: Record<string, unknown>[] = [];
  try {
    const pageSize = siblingPageSize();
    for (let offset = 0; offset <= pageSize * 5; offset += pageSize) {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/properties?${filter}&offset=${offset}`,
        {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            Accept: "application/json",
          },
          signal: ctrl.signal,
        },
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data)) return null;
      all.push(...data as Record<string, unknown>[]);
      if (data.length < pageSize) return all;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* שכונות עפולה שה-slug שלהן ידוע (אותה רשימה כמו HOODS ב-silo-render.js).
   בלי slug לא ממציאים כתובת /n/. */
const AFULA_HOODS: Record<string, string> = {
  "אזור התעשייה": "אזור-התעשייה",
  "גבעת המורה": "גבעת-המורה",
  "דרום העיר": "דרום-העיר",
  "השכונה הצפון מערבית": "השכונה-הצפון-מערבית",
  "לב העמק C1": "לב-העמק-c1",
  "מזרח העיר": "מזרח-העיר",
  "מערב העיר (שיכון גאולים)": "מערב-העיר-שיכון-גאולים",
  "מרכז העיר": "מרכז-העיר",
  "עפולה הירוקה": "עפולה-הירוקה",
  "עפולה עלית": "עפולה-עלית",
  "רובע יזרעאל": "רובע-יזרעאל",
};

/* עפולה מצביעה ל-/afula, וטבריה ל-/n/tiberias (דף העיר; /tiberias הוא השוק).
   אותו נתיב ב-listingCrumbHtml וב-renderPropCrumbs ב-assets/property.js.
   עיר בלי דף נשארת בלי יעד, כדי לא לפסול את ה-BreadcrumbList. */
function cityCrumbPath(p: Record<string, unknown>): string {
  const city = String(p.city || "").trim();
  if (city === "עפולה") return "/afula";
  if (city === "טבריה") return "/n/tiberias";
  return "";
}

/* ‏BreadcrumbList דורשת `item` לכל פריט חוץ מהאחרון, ופריט אמצעי בלי כתובת
   פוסל את כל הפירור בגוגל (נמדד ב-9.12.2026: 43 מתוך 358 נכסים פעילים, 41 מהם
   בעיר בלי דף ו-2 בשכונת עפולה שאינה במילון). לכן פריט בלי יעד נשמט מהנתונים
   המובנים, והפירור הגלוי ממשיך להראות אותו כטקסט (listingCrumbHtml).
   דף השכונה בא קודם מהמסד (hoodPageOf), ורק אחריו ממילון עפולה. */
function listingCrumbs(
  p: Record<string, unknown>, title: string, url: string, hoodPage: { name: string; url: string } | null = null,
) {
  const city = String(p.city || "").trim();
  const hood = propertyHoodName(p);
  const items: Record<string, unknown>[] = [
    { "@type": "ListItem", position: 1, name: "דף הבית", item: `${SITE}/` },
  ];
  if (city) {
    const path = cityCrumbPath(p);
    if (path) items.push({ "@type": "ListItem", position: items.length + 1, name: city, item: `${SITE}${path}` });
  }
  if (hood && hood !== city) {
    const href = crumbHoodHref(p, hood, hoodPage);
    if (href) items.push({ "@type": "ListItem", position: items.length + 1, name: hood, item: `${SITE}${href}` });
  }
  items.push({ "@type": "ListItem", position: items.length + 1, name: title, item: url });
  return items;
}

/* היעד של פריט השכונה בפירור: הדף מהמסד, ואחרת מילון עפולה. בלי slug אין יעד. */
function crumbHoodHref(
  p: Record<string, unknown>, hood: string, hoodPage: { name: string; url: string } | null,
): string {
  if (hoodPage) return hoodPage.url.replace(SITE, "");
  const slug = String(p.city || "").trim() === "עפולה" ? AFULA_HOODS[hood] : "";
  return slug ? `/n/afula/${encodeURIComponent(slug)}` : "";
}

/* הפירור הגלוי. אותו סדר ואותם יעדים כמו listingCrumbs. #propCrumbs ריק
   ב-property.html, ו-renderPropCrumbs כותב את אותו HTML כשהשרת לא הספיק. */
function listingCrumbHtml(
  p: Record<string, unknown>, title: string, hoodPage: { name: string; url: string } | null = null,
): string {
  const city = String(p.city || "").trim();
  const hood = propertyHoodName(p);
  const bits = [`<li><a href="/">דף הבית</a></li>`];
  if (city) {
    const path = cityCrumbPath(p);
    bits.push(path
      ? `<li><a href="${esc(path)}">${esc(city)}</a></li>`
      : `<li><span>${esc(city)}</span></li>`);
  }
  if (hood && hood !== city) {
    const href = crumbHoodHref(p, hood, hoodPage);
    bits.push(href
      ? `<li><a href="${esc(decodeURIComponent(href))}">${esc(hood)}</a></li>`
      : `<li><span>${esc(hood)}</span></li>`);
  }
  bits.push(`<li aria-current="page"><span>${esc(title)}</span></li>`);
  return `<ol>${bits.join("")}</ol>`;
}

function listingSubject(
  p: Record<string, unknown>, title: string, street: string, hoodPage: { name: string; url: string } | null,
) {
  const type = String(p.property_type || "");
  const kind = APARTMENT_TYPES.has(type) ? "Apartment" : HOUSE_TYPES.has(type) ? "SingleFamilyResidence" : "Place";
  const subject: Record<string, unknown> = {
    "@type": kind,
    name: title,
    address: {
      "@type": "PostalAddress",
      ...(street ? { streetAddress: street } : {}),
      ...(p.city ? { addressLocality: String(p.city) } : {}),
      addressCountry: "IL",
    },
  };
  const size = num(p.size_sqm);
  const airLiving = (globalThis as { ShukAirLiving?: {
    jsonLd: (dirs: unknown, sqm: unknown) => Array<Record<string, unknown>>;
  } }).ShukAirLiving;
  const extra = airLiving ? airLiving.jsonLd(p.air_directions, p.living_room_sqm) : [];
  if (size) extra.push({ "@type": "PropertyValue", name: "שטח", value: Number(size), unitCode: "MTK" });
  if (kind !== "Place") {
    const rooms = num(p.rooms);
    if (rooms) subject.numberOfRooms = Number(rooms);
    if (size) subject.floorSize = { "@type": "QuantitativeValue", value: Number(size), unitCode: "MTK" };
    if (p.floor !== null && p.floor !== undefined && String(p.floor).trim() !== "") {
      subject.floorLevel = String(p.floor);
    }
  }
  if (extra.length) subject.additionalProperty = extra;
  if (hoodPage) {
    subject.containedInPlace = { "@type": "Place", name: hoodPage.name, url: hoodPage.url };
  }
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  if (p.lat != null && p.lng != null && p.lat !== "" && p.lng !== "" && Number.isFinite(lat) && Number.isFinite(lng)) {
    subject.geo = { "@type": "GeoCoordinates", latitude: lat, longitude: lng };
  }
  return subject;
}

/* השכרה שהשדה price_unit שלה הוא sqm: המחיר הוא למ״ר לחודש, לא סכום לנכס.
   null אינו sqm. לא מנחשים לפי גובה המחיר. */
function perSqmRent(p: Record<string, unknown>): boolean {
  return p.deal_type === "rent" && p.price_unit === "sqm";
}

function listingJsonLd(
  p: Record<string, unknown>, url: string, title: string, description: string,
  images: string[], street: string, hoodPage: { name: string; url: string } | null,
) {
  const price = Number(p.price);
  const listing: Record<string, unknown> = {
    "@type": "RealEstateListing",
    "@id": `${url}#listing`,
    url,
    name: title,
    inLanguage: "he",
    about: listingSubject(p, title, street, hoodPage),
  };
  if (description) listing.description = clamp(description, 500);
  if (images.length) listing.image = images;
  if (p.created_at) listing.datePosted = String(p.created_at);
  if (p.updated_at) listing.dateModified = String(p.updated_at);
  const agencySlug = agencySlugOf(p);
  if (agencySlug) {
    listing.offeredBy = { "@id": `${SITE}/agency?slug=${encodeURIComponent(agencySlug)}#agency` };
  }
  if (Number.isFinite(price) && price > 0) {
    const offer: Record<string, unknown> = {
      "@type": "Offer",
      priceCurrency: "ILS",
      availability: "https://schema.org/InStock",
      businessFunction: p.deal_type === "rent"
        ? "http://purl.org/goodrelations/v1#LeaseOut"
        : "http://purl.org/goodrelations/v1#Sell",
    };
    if (perSqmRent(p)) {
      offer.priceSpecification = {
        "@type": "UnitPriceSpecification",
        price,
        priceCurrency: "ILS",
        referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MTK" },
        billingDuration: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" },
        unitText: "למ״ר לחודש",
      };
    } else {
      offer.price = price;
    }
    listing.offers = offer;
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      listing,
      {
        "@type": "BreadcrumbList",
        itemListElement: listingCrumbs(p, title, url, hoodPage),
      },
    ],
  };
}

/* ‏התוויות הן עותק של assets/property.js (‏FEATURE_LABELS, CONDITION_LABELS,
   PROJECT_STATUS_LABELS, CONDITION_HIGHLIGHTS). הקובץ אינו מודול, ולכן
   אי אפשר לייבא אותו לכאן. שינוי שם בעברית חייב לקרות בשני המקומות. */
const FEATURE_LABELS: Record<string, string> = {
  moshav_kibbutz_only: "במושב/קיבוץ", price_dropped: "המחיר ירד לאחרונה",
  parking: "חניה", elevator: "מעלית", balcony: "מרפסת", sun_balcony: "מרפסת שמש", ac: "מיזוג", bars: "סורגים",
  accessible: "גישה לנכים", renovated_feature: "משופצת", furnished: "מרוהטת", mamad: "ממ״ד", exclusive: "בבלעדיות",
  building_shelter: "מקלט בבניין", mamak: "ממ״ק", storage: "מחסן", high_ceiling: "תקרה גבוהה", cameras: "מצלמות",
  kitchenette: "מטבחון", alarm: "אזעקה", meeting_room: "חדר ישיבות", loading_ramp: "רמפת העמסה",
  comms: "תקשורת", cold_room: "חדר קירור", ev_charger: "עמדת טעינה לרכב חשמלי",
};
const CONDITION_LABELS: Record<string, string> = {
  new_from_contractor: "חדש מקבלן", new: "חדש", renovated: "משופץ",
  maintained: "שמור", needs_renovation: "דרוש שיפוץ",
};
const PROJECT_STATUS_LABELS: Record<string, string> = {
  planning: "תכנון ראשוני", permit_requested: "הוגשה בקשה להיתר",
  permit_issued: "ניתן היתר בנייה", construction_complete: "הבנייה הסתיימה",
};
const CONDITION_HIGHLIGHTS: Record<string, string> = {
  new_from_contractor: "חדש מקבלן", new: "נכס חדש", renovated: "משופץ", maintained: "במצב שמור",
};
const PROTECTION_FEATURES = ["mamad", "mamak", "building_shelter"];
const LOCATION_WORD: Record<string, string> = { unit: "בנכס", building: "בבניין" };

function heNum(n: unknown): string {
  if (n === null || n === undefined || String(n).trim() === "") return "";
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v.toLocaleString("he-IL") : "";
}

function agencyRecord(p: Record<string, unknown>): { name?: string; slug?: string } | null {
  const a = p.agencies;
  const row = Array.isArray(a) ? a[0] : a;
  if (!row || typeof row !== "object") return null;
  return row as { name?: string; slug?: string };
}

function agencyOf(p: Record<string, unknown>): string {
  return String(agencyRecord(p)?.name || "");
}

function agencySlugOf(p: Record<string, unknown>): string {
  return String(agencyRecord(p)?.slug || "").trim();
}

/* ‏אותו פירוק של priceParts / priceFlat ב-property.js, בלי האייקון. */
function priceBits(p: Record<string, unknown>): { num: string; flat: string; html: string } | null {
  const n = heNum(p.price);
  if (!n) return null;
  const vat = p.category === "commercial" && p.price_includes_vat !== true ? " + מע״מ" : "";
  // יחידת המחיר (‏price_unit, docs/price-unit.md): 'sqm' = למ״ר, ריק = לפי סוג העסקה
  const unit = p.price_unit || (p.deal_type === "rent" ? "month" : "total");
  const per = unit === "sqm" ? (p.deal_type === "rent" ? " למ״ר / חודש" : " למ״ר") : unit === "month" ? " / חודש" : "";
  const suffix = per + vat;
  const num = `${n} ₪`;
  const html = esc(num) + (suffix ? `<span class="suffix">${esc(suffix)}</span>` : "");
  return { num, flat: num + suffix, html };
}

function floorLabel(p: Record<string, unknown>): string {
  if (p.floor === null || p.floor === undefined || p.floor === "") return "";
  const floor = Number(p.floor);
  if (!Number.isFinite(floor)) return "";
  const base = floor === 0 ? "קומת קרקע" : "קומה " + String(p.floor);
  return p.total_floors ? base + " מ־" + p.total_floors : base;
}

/* השדה garden_sqm הוא "גינה / מרפסת" בטופס. העתק של outdoorLabel ב-assets/property.js:
   פנטהאוז / גג, או קומה 4 ומעלה - מרפסת; כל השאר - גינה (הסף של has_own_garden). */
function outdoorLabel(p: Record<string, unknown>): string {
  const t = String(p.property_type ?? "");
  if (/פנטהאוז|גג/.test(t)) return "מרפסת";
  return Number(p.floor) >= 4 ? "מרפסת" : "גינה";
}

function specPillsHtml(p: Record<string, unknown>): string {
  const isRent = p.deal_type === "rent";
  const moveIn = p.move_in_date
    ? new Date(String(p.move_in_date)).toLocaleDateString("he-IL")
    : (p.move_in_soon ? "כניסה מיידית" : "");
  const pills: { v: string; k: string }[] = [];
  const add = (v: string, k: string) => { if (v) pills.push({ v, k }); };
  if (heNum(p.size_sqm)) add(heNum(p.size_sqm) + " מ״ר", "שטח הנכס");
  if (heNum(p.rooms)) add(heNum(p.rooms) + " חדרים", "חדרים");
  add(floorLabel(p), p.floor === 0 || p.floor === "0" ? "גישה ישירה" : "קומה");
  if (heNum(p.price_per_sqm)) add(heNum(p.price_per_sqm) + " ₪", isRent ? "למ״ר לחודש" : "מחיר למ״ר");
  if (heNum(p.built_size_sqm)) add(heNum(p.built_size_sqm) + " מ״ר", "שטח בנוי");
  if (heNum(p.garden_sqm)) add(heNum(p.garden_sqm) + " מ״ר", outdoorLabel(p));
  const airLiving = (globalThis as { ShukAirLiving?: {
    customerLivingLine: (v: unknown) => string;
    customerAirLine: (v: unknown) => string;
  } }).ShukAirLiving;
  if (airLiving) {
    const living = airLiving.customerLivingLine(p.living_room_sqm);
    const air = airLiving.customerAirLine(p.air_directions);
    if (living) add(living, "");
    if (air) add(air, "");
  }
  add(CONDITION_LABELS[String(p.condition || "")] || "", "מצב הנכס");
  add(moveIn, "תאריך כניסה");
  add(PROJECT_STATUS_LABELS[String(p.project_status || "")] || "", "סטטוס הפרויקט");
  if (p.furniture_details) add(String(p.furniture_details), "ריהוט");
  if (heNum(p.maintenance_fee)) add(heNum(p.maintenance_fee) + " ₪ לחודש", "ועד בית / דמי ניהול");
  if (heNum(p.arnona)) {
    add(heNum(p.arnona) + (p.category === "commercial" ? " ₪ לחודש" : " ₪ לחודשיים"), "ארנונה");
  }
  return pills.map((c) =>
    `<div class="spec-pill"><span class="txt"><span class="v">${esc(c.v)}</span><span class="k">${esc(c.k)}</span></span></div>`
  ).join("");
}

function highlightsHtml(p: Record<string, unknown>): string {
  const features = Array.isArray(p.features) ? p.features.map(String) : [];
  const labels: string[] = [];
  const loc = (code: unknown, noun: string) =>
    LOCATION_WORD[String(code || "")] ? `${noun} ${LOCATION_WORD[String(code)]}` : "";
  const mamadLoc = loc(p.mamad_location, "ממ״ד");
  if (mamadLoc) labels.push(mamadLoc);
  for (const code of PROTECTION_FEATURES) {
    if (code === "mamad" && mamadLoc) continue;
    if (features.includes(code) && FEATURE_LABELS[code]) labels.push(FEATURE_LABELS[code]);
  }
  const cond = CONDITION_HIGHLIGHTS[String(p.condition || "")];
  if (cond) labels.push(cond);
  if (p.move_in_soon) labels.push("כניסה מיידית");
  const storageLoc = loc(p.storage_location, "מחסן");
  if (storageLoc) labels.push(storageLoc);
  const restLoc = loc(p.restrooms_location, "שירותים");
  if (restLoc) labels.push(restLoc);
  for (const code of features) {
    if (PROTECTION_FEATURES.includes(code)) continue;
    if (code === "storage" && storageLoc) continue;
    if (FEATURE_LABELS[code]) labels.push(FEATURE_LABELS[code]);
  }
  return labels.map((label) => `<div class="highlight"><span>${esc(label)}</span></div>`).join("");
}

/* קובץ מדיה, לא יוטיוב. אותו סיומת ש-videoEmbed ב-assets/property.js מכיר.
   בלי src על <video>: הניגון נשאר בלחיצה. */
function isFileVideo(raw: unknown): boolean {
  const s = String(raw || "").trim();
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    return /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(new URL(s).pathname);
  } catch {
    return false;
  }
}

/* תמונת שער מהאחסון שלנו יורדת ב-render/image, לא כ-JPEG המלא.
   הנוסחה זהה ל-posterForHero ב-assets/property.js (ListingMedia): src
   ו-preload הם רוחב 800 ואיכות 70, ו-srcset מוסיף 400, 1200 ו-1600.
   כתובת אחרת ב-JS מוחקת את הצומת וההורדה מתחילה מחדש. כתובת שאינה
   object/public נשארת כמו שהיא. og:image נשאר על הקובץ המלא.
   כיסוי משרד (למטה) נשאר על heroRenderUrl עם גובה, לא על הנוסחה הזו. */
const HERO_OBJECT = "/storage/v1/object/public/";
const HERO_SIZES = "(min-width:640px) 640px, 100vw";

type ListingMediaApi = {
  renderUrl: (url: string, width: number, quality?: number) => string;
  srcset: (url: string, widths?: number[], quality?: number) => string;
  alt: (listing: Record<string, unknown>, opts?: { index?: number; total?: number }) => string;
  imgTag: (url: string, listing: Record<string, unknown>, opts?: Record<string, unknown>) => string;
  HERO_WIDTHS: number[];
  CARD_WIDTHS: number[];
};

function listingMedia(): ListingMediaApi | undefined {
  return (globalThis as { ListingMedia?: ListingMediaApi }).ListingMedia;
}

function heroRenderUrl(url: string, w: number, h: number): string {
  const at = url.indexOf(HERO_OBJECT);
  if (at < 0) return "";
  const path = url.slice(at + HERO_OBJECT.length).split(/[?#]/)[0];
  if (!path) return "";
  return url.slice(0, at) + "/storage/v1/render/image/public/" + path
    + `?width=${w}&height=${h}&resize=cover&quality=60`;
}

function propertyRenderUrl(url: string, w: number): string {
  const out = listingMedia()?.renderUrl(url, w) || "";
  return out.includes("/storage/v1/render/image/") ? out : "";
}

/* ‏alt של תמונת השער הוא כותרת הנכס: תמונת ה-LCP היא התמונה שגוגל מציגה
   בחיפוש התמונות, ו-alt="" מחק אותה משם (ביקורת 5.11.2026, docs/seo-audits).
   פוסטר של סרטון נשאר aria-hidden, ולכן ה-alt שלו ריק. */
function heroImg(original: string, video: boolean, alt = ""): { tag: string; lcp: string } {
  const src800 = propertyRenderUrl(original, 800);
  const set = src800 ? (listingMedia()?.srcset(original, listingMedia()!.HERO_WIDTHS) || "") : "";
  const transformed = !!(src800 && set);
  const src = transformed ? src800 : original;
  const bits = [
    video ? 'class="bento-video-bg"' : "",
    'data-lcp="1"',
    `src="${esc(src)}"`,
    transformed ? `srcset="${esc(set)}"` : "",
    transformed ? `sizes="${HERO_SIZES}"` : "",
    transformed ? `data-full="${esc(original)}"` : "",
    `alt="${video ? "" : esc(alt)}"`,
    'width="800"',
    'height="500"',
    'fetchpriority="high"',
    video ? 'style="filter:none;transform:none"' : "",
    video ? 'aria-hidden="true"' : "",
    transformed
      ? 'onerror="this.onerror=null;this.removeAttribute(\'srcset\');this.src=this.getAttribute(\'data-full\')"'
      : "",
  ].filter(Boolean);
  return { tag: `<img ${bits.join(" ")}>`, lcp: src };
}

/* אותה ספירה ש-renderGallery כותב ל-data-count, כדי שהגובה לא יזוז
   כשה-JS מחליף את התאים. תמונת השער היא data-lcp.
   בלי תמונה ובלי פוסטר (גם סרטון בלי פוסטר) השער הוא img אמיתי של
   קובץ הפלטפורמה, לא רקע CSS שה-JS מוסיף אחרי השאילתה. lcp נשאר ריק
   כדי ש-heroHead לא יוסיף preload שני בסוף ה-head: ה-preload של
   הפלייסהולדר נכנס מיד אחרי charset, ורק במקרה הזה. */
const HERO_PLACEHOLDER = "/assets/property-placeholder.jpg";

function agencyLogoOf(p: Record<string, unknown>): { name: string; logo: string } {
  const a = p.agencies;
  const row = Array.isArray(a) ? a[0] : a;
  const name = row && typeof row === "object" ? String((row as { name?: string }).name || "").trim() : "";
  const raw = row && typeof row === "object" ? (row as { logo_url?: string }).logo_url : "";
  /* אותו סדר כמו agencyLogoOf / agencyNameOf ב-assets/property.js:
     לוגו המשרד, ובלי שם ובלי לוגו הלוגו של האתר. */
  const logo = absolute(raw) || (name ? "" : "assets/logo-shuknadlan.svg");
  return { name, logo };
}

/* 16/10 כמו .bento[data-count="1"] .bento-main. המידות על ה-img שומרות
   את היחס לפני שה-CSS נקרא. התא עצמו נשאר ביחס הזה, אז שום דבר לא זז
   כשה-JS מעביר לתוכו את תגית המחיר. */
function placeholderImg(): string {
  return `<img class="hero-placeholder" data-lcp="1" src="${HERO_PLACEHOLDER}" alt="" width="1600" height="1000" fetchpriority="high">`;
}

/* אותו מבנה ש-renderGallery בונה ל-.bento-empty. בלי זה שמירת הצומת
   הייתה משאירה תמונה בלי הלוגו וההודעה. */
function emptyHeroInner(p: Record<string, unknown>): string {
  const { name, logo } = agencyLogoOf(p);
  const mark = logo
    ? `<img class="empty-logo" src="${esc(logo)}" alt="${esc(name)}" onerror="this.remove()">`
    : `<span class="empty-logo empty-initial" aria-hidden="true">${esc((name || "?").trim()[0] || "?")}</span>`;
  const office = name ? `<div class="empty-agency">${esc(name)}</div>` : "";
  return `<div class="empty-inner">${mark}${office}<div class="empty-note">תמונות של הנכס יעלו בקרוב</div></div>`;
}

function heroPaint(p: Record<string, unknown>): { count: number; html: string; lcp: string; placeholder?: boolean } {
  const images = (Array.isArray(p.images) ? p.images : []).map(absolute).filter(Boolean);
  const video = isFileVideo(p.video_url);
  const poster = (video && absolute(p.video_poster_url)) || images[0] || "";
  if (!poster) {
    const cell = video
      ? `<div class="bento-cell bento-main bento-video">${placeholderImg()}</div>`
      : `<div class="bento-cell bento-main bento-empty">${placeholderImg()}${emptyHeroInner(p)}</div>`;
    return { count: 1, html: cell, lcp: "", placeholder: true };
  }
  /* ‏אותו alt ש-galleryAlt ב-assets/property.js כותב, מ-ListingMedia. */
  const total = images.length || (poster ? 1 : 0);
  const altOf = (index: number) => listingMedia()?.alt(p, { index, total }) || "";
  const thumb = (src: string, last: boolean, index: number) => {
    const tag = listingMedia()?.imgTag(src, p, {
      index,
      total,
      widths: listingMedia()!.CARD_WIDTHS,
      srcWidth: 800,
      sizes: "(min-width:640px) 240px, 45vw",
      width: 800,
      height: 500,
      lazy: true,
    }) || `<img src="${esc(src)}" alt="${esc(altOf(index))}" loading="lazy" width="800" height="500">`;
    return `<div class="bento-cell bento-thumb${last ? " carries-count" : ""}">${tag}</div>`;
  };
  if (video) {
    const thumbEnd = Math.max(0, Math.min(images.length, 2));
    const count = 1 + thumbEnd;
    const shot = heroImg(poster, true);
    const main = `<div class="bento-cell bento-main bento-video">${shot.tag}</div>`;
    const thumbs = images.slice(0, thumbEnd).map((src, i) => thumb(src, i === thumbEnd - 1, i)).join("");
    return { count, html: main + thumbs, lcp: shot.lcp };
  }
  const thumbEnd = Math.max(1, Math.min(images.length, 3));
  const shot = heroImg(images[0], false, altOf(0));
  const main = `<div class="bento-cell bento-main">${shot.tag}</div>`;
  const extra = images.slice(1, thumbEnd);
  const thumbs = extra.map((src, i) => thumb(src, i === extra.length - 1, i + 1)).join("");
  return { count: thumbEnd, html: main + thumbs, lcp: shot.lcp };
}

/* ‏המחיר, המאפיינים, המשרד והסוכן/ת - אותם id ש-renderProperty כותב.
   בלי אייקונים: ה-JS דורס את ה-innerHTML, והסורק צריך את הטקסט. */
function propertyVisible(p: Record<string, unknown>, agentDisplay: string): Pick<Meta, "fills" | "inner" | "reveal"> {
  const fills: { id: string; text: string }[] = [];
  const inner: { id: string; html: string }[] = [];
  const reveal: string[] = [];
  const price = priceBits(p);
  if (price) {
    inner.push({ id: "heroPriceNum", html: price.html });
    fills.push(
      { id: "heroPriceSub", text: heNum(p.price_per_sqm) ? heNum(p.price_per_sqm) + " ₪ למ״ר" : (p.deal_type === "rent" ? "להשכרה" : "למכירה") },
      { id: "agentPriceLabel", text: p.deal_type === "rent" ? "שכר דירה חודשי" : "מחיר מבוקש" },
      { id: "agentPriceValue", text: price.flat },
      { id: "sbPriceLabel", text: p.deal_type === "rent" ? "לחודש" : "מחיר" },
      { id: "sbPriceValue", text: price.flat },
    );
    reveal.push("heroPrice");
  }
  const office = agencyOf(p) || "משרד תיווך";
  fills.push({ id: "agencyName", text: office });
  fills.push({ id: "agentCardName", text: agentDisplay || agencyOf(p) || "צוות שוק נדל״ן" });
  if (p.agent2_name) {
    fills.push({ id: "agentName", text: "בשיתוף: " + String(p.agent2_name) });
    reveal.push("agentName");
  }
  const pills = specPillsHtml(p);
  if (pills) inner.push({ id: "specPills", html: pills });
  const highlights = highlightsHtml(p);
  if (highlights) {
    inner.push({ id: "highlightsList", html: highlights });
    reveal.push("highlightsSection");
  }
  return { fills, inner, reveal };
}

/* ‏כרטיס "רוצים לדעת עוד על השכונה?" - הקישור לדף השכונה (‏/n/{עיר}/{שכונה},
   docs/neighborhood-pages.md) כבר ב-HTML הראשון, כדי שכל נכס יצביע לדף השכונה שלו
   בלי JS (קישור פנימי לסורק). אותו מבנה ש-renderHoodCard ב-assets/property.js כותב
   כשהשרת לא הספיק; ‏assets/property.js אינו מודול, ולכן המבנה משוכפל, והבדיקה
   (‏scripts/hood_card_test.ts) מחזיקה את שני הצדדים. התמונה דקורטיבית (‏alt="") -
   הטקסט לידה אומר הכול. */
function hoodCardHtml(href: string, hood: string): string {
  return `<a class="hood-card-link" href="${esc(href)}" data-hood-card>` +
    `<img class="hood-card-ava" src="/assets/gabriela-avatar.webp" alt="" width="56" height="56" loading="lazy" decoding="async">` +
    `<span class="hood-card-txt"><b>רוצים לדעת עוד על השכונה?</b>` +
    `<span>נכסים נוספים ב${esc(hood)}, מחירי עסקאות ושכונות סמוכות</span></span>` +
    `<span class="hood-card-go" aria-hidden="true">←</span></a>`;
}

/* רק שכונה שיש לה דף שנכנס לאינדקס: ‏neighborhood_pages_public (שכונה עם מודעה
   פעילה או חמש עסקאות), ושוק חי - אותו ‏neighborhoodIndexable כמו ב-sitemap ובדף
   עצמו. כשל, timeout או "אין" - בלי כרטיס, והנכס יוצא כרגיל. */
type HoodRow = { name?: string; city_slug?: string; slug?: string; props?: number };

/* השם והעיר שלפיהם מחפשים את דף השכונה. null - אין מה לחפש. */
function hoodLookup(p: Record<string, unknown>): { hood: string; city: string } | null {
  const hood = propertyHoodName(p);
  const city = String(p.city || "").trim();
  return !hood || !city || hood === city ? null : { hood, city };
}

async function hoodRowLegacy(p: Record<string, unknown>): Promise<HoodRow | null> {
  const key = hoodLookup(p);
  if (!key) return null;
  const got = await sbFetch(
    `rpc/neighborhood_pages_public?name=eq.${encodeURIComponent(key.hood)}` +
      `&city=eq.${encodeURIComponent(key.city)}&select=city_slug,slug,props&limit=1`,
  );
  return got.kind === "row" ? got.row as HoodRow : null;
}

function hoodCard(p: Record<string, unknown>, row: HoodRow | null): string {
  const key = hoodLookup(p);
  if (!key || !row || !row.city_slug || !row.slug) return "";
  const lat = Number(p.lat), lng = Number(p.lng);
  const reg = registry();
  const market = reg && Number.isFinite(lat) && Number.isFinite(lng) && p.lat != null && p.lng != null
    ? reg.locate(lat, lng, true) // אותה צורה כמו renderHoodCard בדפדפן: רק שוק חי
    : null;
  if (!neighborhoodIndexable(Number(row.props || 0), market?.slug || "", liveMarketSlugs())) return "";
  return hoodCardHtml(`/n/${encodeURIComponent(row.city_slug)}/${encodeURIComponent(row.slug)}`, key.hood);
}

/* קישור לדף השכונה כשיש slug אמיתי: מהשורה הציבורית, או ממילון עפולה.
   אותו מילון לכרטיס ולכתובת, כולל מודעה מסחרית. בלי slug אין קישור. */
function hoodPageOf(p: Record<string, unknown>, row: HoodRow | null): { name: string; url: string } | null {
  const key = hoodLookup(p);
  if (!key) return null;
  if (row && row.city_slug && row.slug) {
    return {
      name: key.hood,
      url: `${SITE}/n/${encodeURIComponent(row.city_slug)}/${encodeURIComponent(row.slug)}`,
    };
  }
  const slug = String(p.city || "").trim() === "עפולה" ? AFULA_HOODS[key.hood] : "";
  if (!slug) return null;
  return { name: key.hood, url: `${SITE}/n/afula/${encodeURIComponent(slug)}` };
}

function listingAddressHtml(p: Record<string, unknown>, hoodPage: { name: string; url: string } | null): string {
  const street = publicStreetLine(p);
  /* אותו סדר כמו publicAddressHtml: שכונה ציבורית, ואם אין - sales_area כטקסט. */
  const named = propertyHoodName(p);
  const area = String(p.sales_area || "").trim();
  const hood = named || area;
  const city = String(p.city || "").trim();
  const bits: string[] = [];
  if (street) bits.push(esc(street));
  if (hood && hood !== city) {
    const path = named && hoodPage ? hoodPage.url.replace(SITE, "") : "";
    bits.push(path ? `<a href="${esc(path)}">${esc(hood)}</a>` : esc(hood));
  }
  if (city) bits.push(esc(city));
  return bits.join(", ");
}

function hoodSimilarHtml(rows: Record<string, unknown>[]): string {
  const items = rows.map((row) => {
    const id = String(row.id || "").trim();
    if (!id) return "";
    const name = String(row.title || row.property_type || "נכס").replace(/\s+/g, " ").trim() || "נכס";
    const price = heNum(row.price);
    const label = price ? `${name} · ${price} ₪` : name;
    return `<li><a href="/property?id=${encodeURIComponent(id)}">${esc(label)}</a></li>`;
  }).filter(Boolean);
  if (items.length < 3) return "";
  return `<ul class="hood-similar-list">${items.join("")}</ul>`;
}

/* ---------- שליפת דף הנכס: סבב אחד, ושני סבבים כגיבוי ---------- */

/* מה ש-propertyMeta צריך מהמסד. siblings: null הוא "לא יודעים" (בלי מבדיל). */
type PropertyParts = {
  p: Record<string, unknown>;
  siblings: Record<string, unknown>[] | null;
  agentDisplay: string;
  hood: HoodRow | null;
  /* מודעות באותה שכונה, אותו סוג עסקה ואותו סוג נכס. undefined = הפונקציה
     במסד עוד בלי השדה, והדפדפן ממלא. מערך (גם ריק) הוא תשובה. */
  similar?: Record<string, unknown>[];
  /* באיזה שלב נבחרו המודעות: hood, hood_deal (אותה שכונה), city_type, city (אותה
     עיר). חסר = פונקציה ישנה במסד, וכותרת הבלוק נשארת לפי השכונה כמו קודם. */
  similarScope?: string;
  /* המסלול הישן: שלוש השאילתות המשניות יכולות להיכשל כל אחת לבדה, והדף
     יוצא חלקי. תשובה כזו אינה נשמרת ב-CDN. */
  legacy?: boolean;
};

/* ‏Server-Timing של דף הנכס: כמה עלה כל שלב, ובאיזה מסלול נשלף. */
type Timing = { db?: number; path?: "bundle" | "legacy" };

/* ‏property_page_bundle (‏20271201170000) מחזירה בסבב אחד את הנכס, האחים
   באותו רחוב, שם הסוכן/ת ודף השכונה. "fallback" - התשובה אינה בצורה הזו
   (הפונקציה עוד לא במסד - 404, שגיאה בגוף שלה - 400, ‏406, או 200 בצורה אחרת),
   ואז שני הסבבים הישנים. null - לא יודעים: timeout, כשל רשת, 401/403/429
   ו-5xx אינם fallback, כי מסד שלא ענה לא יענה גם לשני סבבים נוספים. */
async function propertyBundle(id: string): Promise<PropertyParts | "missing" | null | "fallback"> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/property_page_bundle?p_id=${encodeURIComponent(id)}`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json",
        },
        signal: ctrl.signal,
      },
    );
    // ‏406 אינו תשובה של הפונקציה (היא מחזירה jsonb); גם הוא אל המסלול שיודע לקרוא אותו
    if (res.status === 400 || res.status === 404 || res.status === 406) {
      // הסימן היחיד מלבד desc="legacy" שהפונקציה במסד חסרה או נכשלת
      console.warn(`property_page_bundle: ${res.status}, חוזרים לשני סבבים`);
      return "fallback";
    }
    if (!res.ok) return null;
    const data = await res.json() as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) return "fallback";
    if (data.found === false) return "missing";
    const p = data.property as Record<string, unknown> | null;
    if (data.found !== true || !p || typeof p !== "object") return "fallback";
    const key = hoodLookup(p);
    const hoods = Array.isArray(data.hoods) ? data.hoods as HoodRow[] : [];
    return {
      p,
      siblings: Array.isArray(data.siblings) ? data.siblings as Record<string, unknown>[] : null,
      agentDisplay: String(data.agent_display || ""),
      hood: key ? hoods.find((h) => h && h.name === key.hood) || null : null,
      ...(Array.isArray(data.similar) ? { similar: data.similar as Record<string, unknown>[] } : {}),
      ...(typeof data.similar_scope === "string" ? { similarScope: data.similar_scope } : {}),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function propertyPartsLegacy(id: string): Promise<PropertyParts | "missing" | null> {
  const cols =
    "title,house_number,address,street,city,sales_area,images,price,deal_type," +
    "rooms,size_sqm,status,neighborhoods(name,is_planned)," +
    "description,marketing_description,marketing_description_stale,property_type,floor,updated_at,created_at," +
    "price_per_sqm,category,price_includes_vat,price_unit,total_floors,built_size_sqm,garden_sqm,condition," +
    "move_in_date,move_in_soon,project_status,furniture_details,maintenance_fee,arnona,features," +
    "air_directions,living_room_sqm," +
    "mamad_location,storage_location,restrooms_location,agent_id,agent2_name,agencies!properties_agency_id_fkey(name,slug,logo_url)," +
    "video_url,video_poster_url,city_id,lat,lng,has_virtual_tour";
  const base = `properties?id=eq.${encodeURIComponent(id)}&status=eq.active&select=`;
  let got = await sbFetch(base + encodeURIComponent(cols));
  // האתר עולה לפני המיגרציה. עמודה חסרה היא 400, לא "אין נכס".
  if (got.kind === "error" && got.status === 400) {
    const bare = cols.replace("air_directions,living_room_sqm,", "");
    got = await sbFetch(base + encodeURIComponent(bare));
  }
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  const p = got.row;

  /* הסוכן/ת והאחים באותה כתובת רצים יחד. כשל באחד אינו מפיל את הדף:
     בלי סוכן/ת נשאר שם המשרד, ובלי אחים הכותרת נשארת בלי מבדיל. */
  const agentP = p.agent_id
    ? sbFetch(
      `agency_members_public?id=eq.${encodeURIComponent(String(p.agent_id))}&select=${encodeURIComponent("display_name")}`,
    )
    : Promise.resolve(null);
  const [siblings, agent, hood] = await Promise.all([siblingRows(p), agentP, hoodRowLegacy(p)]);
  return {
    p,
    siblings,
    agentDisplay: agent && agent.kind === "row" ? String(agent.row.display_name || "") : "",
    hood,
    legacy: true,
  };
}

/* העמודות ש-property_page_bundle מחזירה ב-property הן אותה רשימה כמו cols
   למעלה. עמודה חדשה נכנסת לשני המקומות. */
async function propertyParts(id: string, timing?: Timing): Promise<PropertyParts | "missing" | null> {
  const started = performance.now();
  const done = (path: Timing["path"]) => {
    if (timing) {
      timing.db = performance.now() - started;
      timing.path = path;
    }
  };
  const got = await propertyBundle(id);
  if (got !== "fallback") {
    done("bundle");
    return got;
  }
  const legacy = await propertyPartsLegacy(id);
  done("legacy");
  return legacy;
}

async function propertyMeta(id: string, canonical: string, timing?: Timing): Promise<MetaResult> {
  const parts = await propertyParts(id, timing);
  if (!parts || parts === "missing") return parts;
  const { p, siblings, agentDisplay } = parts;

  const title = publicHeadline(p);
  /* כותרת "נכסים דומים ב…" רק משם שכונה ציבורי, כמו loadAndRenderSimilar.
     sales_area נשאר בכתובת ובתיאור, לא בכותרת הבלוק. */
  const hoodName = propertyHoodName(p);
  const street = publicStreetLine(p);
  const description = listingMetaDescription(p);

  const images = Array.isArray(p.images) ? p.images : [];

  // ‏העתק של renderDescription ב-assets/property.js - ראו "תוכן לסורק"
  const marketing = p.marketing_description_stale && p.description ? "" : p.marketing_description;
  const body = String(marketing || p.description || "").trim();

  const hoodHtml = hoodCard(p, parts.hood);
  const hoodPage = hoodPageOf(p, parts.hood);
  const addressHtml = listingAddressHtml(p, hoodPage);
  const similarRows = Array.isArray(parts.similar) ? parts.similar.filter((row) => row && row.id) : [];
  /* שלב עירוני כותב "נכסים דומים ב{עיר}", כדי שהכותרת לא תבטיח שכונה שהמודעות אינן ממנה */
  const cityName = String(p.city || "").trim();
  const similarPlace = parts.similarScope === "city_type" || parts.similarScope === "city" ? cityName : hoodName;
  const similarHtml = similarPlace && similarRows.length >= 3 ? hoodSimilarHtml(similarRows.slice(0, 6)) : "";
  const afulaBrokers = cityName === "עפולה"
    ? `<a class="btn agency-city-btn" href="/afula/מתווכים">משרדי תיווך בעפולה</a>`
    : "";
  const suffix = siblings ? titleSuffix({ ...p, id }, siblings) : "";
  const visible = propertyVisible(p, agentDisplay);
  const offMarket = !p.city_id && !inMarketBox(p.lat, p.lng);

  return {
    title: pageTitle(title, suffix),
    description,
    image: absolute(images[0]) || DEFAULT_IMAGE,
    canonical,
    jsonLd: listingJsonLd(
      p, canonical, title, body,
      images.slice(0, 6).map(absolute).filter(Boolean), street, hoodPage,
    ),
    fills: [
      { id: "propTitle", text: title },
      { id: "propDescription", text: body },
      ...(similarHtml ? [{ id: "similarTitle", text: `נכסים דומים ב${similarPlace}` }] : []),
      ...(visible.fills || []),
    ],
    reveal: [
      ...(body ? ["descSection"] : []),
      ...(hoodHtml ? ["hoodCard"] : []),
      "propCrumbs",
      ...(similarHtml ? ["similarSection"] : []),
      ...(afulaBrokers ? ["agencyCityLink"] : []),
      ...(visible.reveal || []),
    ],
    inner: [
      ...(visible.inner || []),
      ...(addressHtml ? [{ id: "propAddress", html: addressHtml }] : []),
      ...(hoodHtml ? [{ id: "hoodCard", html: hoodHtml }] : []),
      { id: "propCrumbs", html: listingCrumbHtml(p, title, hoodPage) },
      ...(similarHtml ? [{ id: "similarScroll", html: similarHtml }] : []),
      ...(afulaBrokers ? [{ id: "agencyCityLink", html: afulaBrokers }] : []),
    ],
    addClass: similarHtml ? [{ id: "similarSection", className: "is-hood" }] : undefined,
    paint: heroPaint(p),
    /* דירה חדשה מקבלן עם סיור עשויה להפוך לדף התצוגה (mountLux ב-assets/property.js), וההחלטה
       נופלת בדפדפן. עד אז הגלריה הרגילה מוסתרת (property.html, ‏lux-wait) במקום להבהב עם תמונות
       התוכנית. ה-JS מוריד את המחלקה בכל מקרה, וה-CSS חושף לבד אחרי 3 שניות */
    bodyClass: p.condition === "new_from_contractor" && p.has_virtual_tour === true ? "lux-wait" : undefined,
    noindex: offMarket,
    noStore: parts.legacy,
    attrs: agencySlugOf(p)
      ? [{ id: "agencyStrip", name: "href", value: `/agency?slug=${encodeURIComponent(agencySlugOf(p))}` }]
      : undefined,
  };
}

/* ‏תיבת השוק של עפולה והעמק - אותה DEFAULT_BOX של assets/market-scope.js
   ‏[latMin, lngMin, latMax, lngMax]. נכס בלי city_id נחשב בשוק רק אם הוא
   בתוכה (‏PR 1010, P0-A2); בלי קואורדינטות - מחוץ לשוק. */
const MARKET_BOX = [32.45, 35.05, 32.80, 35.60];
function inMarketBox(lat: unknown, lng: unknown): boolean {
  if (lat == null || lng == null || lat === "" || lng === "") return false;
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return a >= MARKET_BOX[0] && a <= MARKET_BOX[2] && b >= MARKET_BOX[1] && b <= MARKET_BOX[3];
}

/* ‏הסף של agency.html (‏MIN_REVIEWS_SHOWN) - מתחתיו הדף אינו מציג דירוג. */
const MIN_REVIEWS_RATED = 2;

/* ‏ספירת נכסים פעילים. כשל, timeout, או תשובה בלי Content-Range (הבדיקות
   שמחזירות את שורת המשרד לכל קריאה) מחזירים null - והדף יוצא בלי מספר,
   לא עם מספר מומצא. */
/* ספירה בלי להוריד את השורות. null הוא כשל או תשובה בלי Content-Range. */
async function headCount(path: string): Promise<number | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/json",
        Prefer: "count=exact",
        Range: "0-0",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const range = res.headers.get("content-range") || "";
    const m = /\/(\d+)\s*$/.exec(range);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function activeListingCount(agencyId: string): Promise<number | null> {
  return headCount(
    `properties?agency_id=eq.${encodeURIComponent(agencyId)}&status=eq.active&select=id`,
  );
}

function countPhrase(n: number): string {
  if (n === 0) return "אין כרגע נכסים פעילים";
  if (n === 1) return "נכס פעיל אחד";
  return `${n} נכסים פעילים`;
}

/* ‏בלי עיר ובלי ספירה נשאר בדיוק הטקסט הישן (aboutText).
   ‏"על המשרד" של ShukAgencyAbout פותח בעצמו בשם המשרד, ולכן השם לא חוזר
   פעמיים: כשהוא כבר בפסקה, הפתיח הוא העיר והספירה בלבד. 160 תווים ולא
   200: גוגל חותכת סביב 155, והחיתוך נפל באמצע משפט (ביקורת 5.11.2026). */
function agencyBlurb(name: unknown, city: string, count: number | null, aboutText: string): string {
  if (!city && count == null) return aboutText;
  const who = String(name || "").trim() || "משרד תיווך";
  const named = who !== "משרד תיווך" && aboutText.includes(who);
  let lead = named
    ? (city ? `משרד תיווך ב${city}` : "משרד תיווך")
    : who + (city ? ` - משרד תיווך ב${city}` : " - משרד תיווך");
  if (count != null) lead += `, ${countPhrase(count)}`;
  return clamp(`${lead}. ${aboutText}`, 160);
}

/* העיר יושבת ב-addressLocality. streetAddress נשאר הרחוב, בלי שם העיר בסוף. */
function streetWithoutCity(address: string, city: string): string {
  const raw = address.replace(/\s+/g, " ").trim();
  const place = city.trim();
  if (!raw || !place) return raw;
  if (raw === place) return "";
  const escCity = place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = raw.replace(new RegExp(`(?:\\s*,\\s*|\\s+)${escCity}\\s*$`), "").replace(/[,\s]+$/, "").trim();
  return stripped === place ? "" : stripped;
}

async function agencyMeta(slug: string, canonical: string): Promise<MetaResult> {
  const got = await sbFetch(
    `agencies?slug=eq.${encodeURIComponent(slug)}&select=id,name,description,logo_url,cover_url,tagline,address,specialty_areas,specialties,ethics_code_accepted_at,ethics_badge_revoked_at`,
  );
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  const a = got.row;
  /* ‏"על המשרד": התיאור שהמשרד כתב, או משפט עובדתי מהשם, הכתובת והאזורים -
     אותן פסקאות שאגף ה-JS של agency.html כותב (‏assets/agency-about.js). */
  const about = shared.ShukAgencyAbout.paragraphs(a);
  /* ‏הטקסט של "על המשרד" נשאר ה-description ב-JSON-LD, כמו קודם. תגית
     ה-meta מקבלת לפניו את העיר ואת מספר הנכסים, כשהספירה הצליחה. */
  const aboutText = clamp(
    about.join(" ") || `משרד התיווך ${a.name || ""} ב${SITE_NAME} - נכסים, סוכנים וחוות דעת.`,
    200,
  );
  const image = absolute(a.cover_url || a.logo_url) || DEFAULT_IMAGE;

  /* ‏משרד תיווך הוא עסק עם כתובת ציבורית - הכתובת כאן היא של המשרד, לא של
     אדם, ולכן היא נכנסת כמו שהיא (בשונה מנכס, שבו מספר הבית ממוסך). */
  const realImage = absolute(a.cover_url || a.logo_url);
  const agency: Record<string, unknown> = {
    "@type": ["RealEstateAgent", "LocalBusiness"],
    "@id": `${canonical}#agency`,
    name: String(a.name || ""),
    url: canonical,
    description: aboutText,
  };
  if (realImage) agency.image = realImage;
  if (a.logo_url) agency.logo = absolute(a.logo_url);
  if (a.tagline) agency.slogan = String(a.tagline);

  const city = shared.ShukAgencyPlace?.officeCity(a) || "";
  const street = streetWithoutCity(String(a.address || ""), city);
  if (street || city) {
    const postal: Record<string, unknown> = { "@type": "PostalAddress", addressCountry: "IL" };
    if (street) postal.streetAddress = street;
    if (city) postal.addressLocality = city;
    agency.address = postal;
  }
  const served: Record<string, unknown>[] = [];
  if (city) served.push({ "@type": "City", name: city });
  const areas = Array.isArray(a.specialty_areas) ? a.specialty_areas : [];
  for (const area of areas) {
    const name = String(area || "").trim();
    if (name && name !== city) served.push({ "@type": "Place", name });
  }
  if (served.length === 1) agency.areaServed = served[0];
  else if (served.length) agency.areaServed = served;

  /* ‏שאילתות משניות. כשל באחת מהן אינו 503: הדף יוצא בלי החלק הזה,
     ובלי מטמון, כדי שדקה של Supabase לא תקפיא HTML חסר. */
  let listingCount: number | null = null;
  let saleCount: number | null = null;
  let rentCount: number | null = null;
  let members: Record<string, unknown>[] | null = null;
  let listings: Record<string, unknown>[] | null = null;
  let typeRows: Record<string, unknown>[] | null = null;
  let closedDeals: number | null = null;
  let ratingsFailed = false;
  let typesFailed = false;
  let dealsFailed = false;
  if (a.id) {
    const id = encodeURIComponent(String(a.id));
    const [r, counted, team, props, types, closed] = await Promise.all([
      sbFetch(`agency_ratings_public?agency_id=eq.${id}&select=score,review_count`),
      activeListingCount(String(a.id)),
      sbList(
        `agency_members_public?agency_id=eq.${id}&select=${encodeURIComponent("id,slug,display_name,role,photo_url,photo_position,license_number,has_ethics_badge,phone_e164")}`,
      ),
      sbList(
        `properties?agency_id=eq.${id}&status=eq.active&select=${encodeURIComponent("id,title,price,deal_type,property_type,rooms,size_sqm,floor,city,street,images")}&order=created_at.desc&limit=12`,
      ),
      sbList(
        `properties?agency_id=eq.${id}&status=eq.active&select=${encodeURIComponent("deal_type,property_type,category")}&limit=1000`,
      ),
      headCount(`market_deals?agency_id=eq.${id}&select=id`),
    ]);
    listingCount = counted;
    members = team;
    listings = props;
    typeRows = types;
    closedDeals = closed;
    typesFailed = typeRows === null;
    dealsFailed = closedDeals === null;
    ratingsFailed = r.kind === "error";
    const score = r.kind === "row" ? Number(r.row.score) : NaN;
    const count = r.kind === "row" ? Number(r.row.review_count) : 0;
    if (r.kind === "row" && r.row.score != null && Number.isFinite(score) && count >= MIN_REVIEWS_RATED) {
      agency.aggregateRating = {
        "@type": "AggregateRating",
        ratingValue: Math.round(score * 10) / 10,
        reviewCount: count,
        bestRating: 5,
        worstRating: 1,
      };
    }
    const typed = typeRows;
    const typedComplete = !!(typed && listingCount != null && typed.length === listingCount);
    const cardsComplete = !!(listings && listingCount != null && listings.length === listingCount);
    if (typedComplete && typed) {
      saleCount = typed.filter((p) => p.deal_type !== "rent").length;
      rentCount = typed.filter((p) => p.deal_type === "rent").length;
    } else if (cardsComplete && listings) {
      saleCount = listings.filter((p) => p.deal_type !== "rent").length;
      rentCount = listings.filter((p) => p.deal_type === "rent").length;
    } else if (listings && listingCount == null && listings.length < 12) {
      saleCount = listings.filter((p) => p.deal_type !== "rent").length;
      rentCount = listings.filter((p) => p.deal_type === "rent").length;
      listingCount = listings.length;
    }
  }

  const pub = shared.ShukAgencyPublic;
  const contact = members && pub ? pub.pickContact(members) : null;
  const phone = contact && pub && pub.phoneOk(contact.phone_e164) ? String(contact.phone_e164) : "";
  if (phone) agency.telephone = "+" + phone;
  if (members && members.length && pub) {
    agency.employee = pub.sortTeam(members).map((m) => {
      const href = String(m.slug || m.id || "").trim();
      const person: Record<string, unknown> = {
        "@type": "Person",
        name: String(m.display_name || ""),
        jobTitle: m.role === "manager" ? "ניהול משרד" : "יועץ נדל״ן",
      };
      if (href) person.url = `${SITE}/agent?slug=${encodeURIComponent(href)}`;
      return person;
    }).filter((p) => p.url);
  }

  const specRows = (typeRows && listingCount != null && typeRows.length === listingCount) ? typeRows : listings;
  const picked = shared.Specialties?.forAgency(a, specRows || null);
  const know = picked && pub ? pub.expertiseLabels(picked.ids, picked.source === "declared") : [];
  if (know.length) agency.knowsAbout = know;

  const title = shared.ShukAgencyPlace
    ? shared.ShukAgencyPlace.title(a.name, city)
    : clamp(`${a.name || "משרד תיווך"} | ${SITE_NAME}`, 90);
  const aboutFirst = about[0] || "";
  const description = shared.ShukAgencyPlace?.description
    ? shared.ShukAgencyPlace.description({
      name: a.name,
      city,
      address: a.address || "",
      total: listingCount,
      sale: saleCount,
      rent: rentCount,
      tagline: a.tagline || "",
      aboutFirst: a.tagline ? "" : aboutFirst,
      hasPhone: !!phone,
      hasAgents: !!(members && members.length),
      slug,
    })
    : agencyBlurb(a.name, city, listingCount, aboutText);

  const crumbs: Record<string, unknown>[] = [
    { "@type": "ListItem", position: 1, name: "דף הבית", item: `${SITE}/` },
    { "@type": "ListItem", position: 2, name: "משרדי תיווך", item: `${SITE}/agencies` },
  ];
  if (city === "עפולה") {
    crumbs.push({
      "@type": "ListItem",
      position: crumbs.length + 1,
      name: city,
      item: `${SITE}/afula/%D7%9E%D7%AA%D7%95%D7%95%D7%9B%D7%99%D7%9D`,
    });
  } else if (city) {
    crumbs.push({ "@type": "ListItem", position: crumbs.length + 1, name: city });
  }
  crumbs.push({ "@type": "ListItem", position: crumbs.length + 1, name: String(a.name || ""), item: canonical });
  const graph: Record<string, unknown>[] = [
    agency,
    { "@type": "BreadcrumbList", "@id": `${canonical}#breadcrumb`, itemListElement: crumbs },
  ];
  if (listings && listings.length) {
    graph.push({
      "@type": "ItemList",
      "@id": `${canonical}#listings`,
      numberOfItems: listingCount != null ? listingCount : listings.length,
      itemListElement: listings.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${SITE}/property?id=${encodeURIComponent(String(p.id))}`,
        name: String(p.title || p.property_type || "נכס"),
      })),
    });
  }

  /* תמונת הנושא היא ה-LCP. ה-og:image נשאר על הקובץ המלא; ה-img וה-preload
     על העותק המוקטן, אותה מחרוזת ש-coverRenderUrl ב-agency.js כותב.
     רק אחרי safeImageUrl: מארח זר לא נכנס ל-src. */
  const coverSafe = safeImageUrl(a.cover_url);
  const coverAbs = coverSafe ? absolute(coverSafe) : "";
  const coverLcp = coverAbs ? (heroRenderUrl(coverAbs, 1400, 800) || coverAbs) : "";
  const inner: { id: string; html: string }[] = [];
  const fills: { id: string; text: string }[] = [{ id: "brandName", text: String(a.name || "") }];
  const reveal: string[] = [];
  const addClass: { id: string; className: string }[] = [];
  const omitIds: string[] = [];
  if (about.length) {
    inner.push({ id: "aboutText", html: about.map((t) => `<p>${esc(t)}</p>`).join("") });
    reveal.push("aboutSec");
  }
  if (coverLcp) {
    inner.push({
      id: "bannerMedia",
      html: `<img class="banner-lcp" alt="${esc(`תמונת הנושא של ${String(a.name || "המשרד").trim()}`)}" width="1400" height="800" fetchpriority="high" decoding="async" src="${esc(coverLcp)}">`,
    });
  }
  const logoSafe = safeImageUrl(a.logo_url);
  if (logoSafe) {
    inner.push({
      id: "brandLogo",
      html: `<img src="${esc(logoSafe)}" alt="" width="96" height="96">`,
    });
  }
  const tagline = String(a.tagline || "").trim();
  if (tagline) {
    fills.push({ id: "brandTagline", text: tagline });
    reveal.push("brandTagline");
  }
  const eyebrow = areas.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 3).join(" · ");
  if (eyebrow) {
    fills.push({ id: "brandEyebrow", text: eyebrow });
    reveal.push("brandEyebrow");
  }
  /* עוגן בשם הדף, רק למשרד שעיר המשרד שלו עפולה. אותו תג ש-renderAgencyBrokersLink כותב. */
  if (city === "עפולה") {
    inner.push({ id: "agencyBrokersLink", html: `<a href="/afula/מתווכים">מתווכים בעפולה</a>` });
    reveal.push("agencyBrokersLink");
  }
  const ethics = !!(a.ethics_code_accepted_at && !a.ethics_badge_revoked_at);
  if (pub) {
    const grid = pub.statGridHtml(listingCount, ethics);
    let chips = picked ? pub.expertiseChips(picked.ids, picked.source === "declared") : "";
    if (closedDeals != null && closedDeals >= 10) chips += pub.trendChipHtml();
    if (grid) inner.push({ id: "statGrid", html: grid });
    if (chips) inner.push({ id: "trustStrip", html: chips });
    if (grid || chips) reveal.push("statBar");
  }
  /* מקטע ריק נשאר ב-HTML ומוסתר. מחיקה שלו נתקעת במטמון, וליסטינג
     או יועץ חדש לא יופיעו עד שהעותק יפוג. */
  if (members && pub && members.length) {
    const cards = pub.teamHtml(members, { agencyName: String(a.name || ""), pageUrl: canonical });
    if (cards) {
      inner.push({ id: "teamRail", html: cards });
      addClass.push({ id: "teamSec", className: "is-on" });
      const n = members.length;
      fills.push({ id: "teamCount", text: n === 1 ? "יועץ נדל״ן אחד במשרד" : `${n} יועצי נדל״ן במשרד` });
    }
  }
  if (listings && pub && listings.length) {
    const rows = pub.listingLinksHtml(listings);
    if (rows) {
      /* בלי is-on: המקטע נשאר display:none כמו ב-main, והמדפים מחליפים
         את הקישורים לפני שהוא נפתח, בלי קפיצה. */
      inner.push({ id: "activeProps", html: rows });
      const n = listingCount != null ? listingCount : listings.length;
      fills.push({ id: "propsCount", text: n === 1 ? "נכס פעיל אחד" : `${n} נכסים פעילים` });
    }
  }
  if (phone && pub) {
    const wa = `https://wa.me/${phone}`;
    const cta = pub.bannerCtaHtml(phone, wa, String(a.name || ""));
    if (cta) inner.push({ id: "brandCta", html: cta });
  }
  if (pub && (phone || a.address)) {
    const block = pub.contactHtml(a.address, phone);
    if (block) {
      inner.push({ id: "contactCard", html: block });
      addClass.push({ id: "contactSec", className: "is-on" });
    }
  }

  const secondaryFailed = !!a.id && (ratingsFailed || typesFailed || dealsFailed || listingCount === null || members === null || listings === null);
  const attrs: { id: string; name: string; value: string }[] = [];
  for (const id of ["teamRail", "activeProps", "contactCard", "trustStrip", "statGrid"]) {
    if (inner.some((part) => part.id === id)) attrs.push({ id, name: "data-ssr", value: "1" });
  }

  return {
    title,
    description,
    image,
    canonical,
    jsonLd: { "@context": "https://schema.org", "@graph": graph },
    fills,
    inner,
    reveal,
    attrs,
    addClass,
    omitIds,
    stripAgencyMiss: !!(members && members.length),
    noStore: secondaryFailed,
    bodyClass: coverLcp ? "agency-ready has-cover" : "agency-ready",
    preloadImage: coverLcp || undefined,
  };
}

/* ‏גרש ישר בשם משרד ("נדל"ן") יוצא ב-meta כגרשיים עבריים. */
function gershayimName(s: string): string {
  return s.replace(/"/g, "״").replace(/\s+/g, " ").trim();
}

/* ‏ידוע: יועץ או יועצת. לא ידוע: בלי לוכסן. חוות דעת רק כשיש ביקורת מפורסמת. */
function agentPublicDescription(opts: {
  name: string;
  gender: string;
  city: string;
  agency: string;
  reviews: number;
}): string {
  const name = gershayimName(opts.name) || "יועץ נדל״ן";
  const city = opts.city.replace(/\s+/g, " ").trim();
  const agency = gershayimName(opts.agency);
  const known = opts.gender === "female" ? "יועצת" : opts.gender === "male" ? "יועץ" : "";
  if (known) {
    const bits = [city ? `ב${city}` : "", agency ? `ב${agency}` : ""].filter(Boolean);
    const place = bits.length ? ` ${bits.join(" ")}` : "";
    const tail = opts.reviews >= 1
      ? "הנכסים הפעילים, חוות דעת של לקוחות ויצירת קשר ישירה בוואטסאפ."
      : "הנכסים הפעילים ויצירת קשר ישירה בוואטסאפ.";
    return `${name}, ${known} נדל״ן${place}: ${tail}`;
  }
  const from = agency ? ` מ${agency}` : "";
  const inCity = city ? ` ב${city}` : "";
  return `${name}${from}, תיווך נדל״ן${inCity}: הנכסים הפעילים ויצירת קשר ישירה בוואטסאפ.`;
}

async function agentMeta(slug: string, canonical: string): Promise<MetaResult> {
  const base = `agency_members_public?slug=eq.${encodeURIComponent(slug)}&select=`;
  const withGender = "id,agency_id,display_name,bio,photo_url,cover_url,license_number,gender";
  const bare = "id,agency_id,display_name,bio,photo_url,cover_url,license_number";
  /* ‏gender נוסף ל-view אחרי שהאתר כבר באוויר. עמודה חסרה היא 400, לא "אין סוכן". */
  let got = await sbFetch(base + encodeURIComponent(withGender));
  if (got.kind === "error" && got.status === 400) got = await sbFetch(base + encodeURIComponent(bare));
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  const m = got.row;
  let office: Record<string, unknown> | null = null;
  let city = "";
  let reviews = 0;
  if (m.agency_id || m.id) {
    const [ag, rated] = await Promise.all([
      m.agency_id
        ? sbFetch(`agencies?id=eq.${encodeURIComponent(String(m.agency_id))}&select=${encodeURIComponent("name,slug,address,specialty_areas")}`)
        : Promise.resolve(null),
      m.id
        ? sbFetch(`agent_ratings_public?agent_id=eq.${encodeURIComponent(String(m.id))}&select=review_count`)
        : Promise.resolve(null),
    ]);
    if (ag && ag.kind === "row") {
      office = ag.row;
      city = shared.ShukAgencyPlace?.officeCity(office) || "";
    }
    if (rated && rated.kind === "row") reviews = Number(rated.row.review_count) || 0;
  }
  const description = agentPublicDescription({
    name: String(m.display_name || ""),
    gender: String(m.gender || ""),
    city,
    agency: office ? String(office.name || "") : "",
    reviews,
  });

  /* ‏רישיון התיווך כ-hasCredential: מספר שמאומת מול רשם המתווכים
     (‏docs/broker-registry.md) הוא סיגנל אמון נדיר, ובחוק הוא ממילא מוצג
     בדף. ‏agency_members_public כבר מסננת למי שמותר להיות באוויר. */
  const person: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${canonical}#agent`,
    name: String(m.display_name || ""),
    url: canonical,
    jobTitle: "יועץ נדל״ן",
    description,
  };
  if (m.photo_url) person.image = absolute(m.photo_url);
  const officeSlug = String(office?.slug || "").trim();
  if (officeSlug) {
    person.worksFor = { "@id": `${SITE}/agency?slug=${encodeURIComponent(officeSlug)}#agency` };
  }
  const license = String(m.license_number || "").trim();
  if (license) {
    person.hasCredential = {
      "@type": "EducationalOccupationalCredential",
      credentialCategory: "רישיון תיווך במקרקעין",
      identifier: license,
      recognizedBy: { "@type": "GovernmentOrganization", name: "רשם המתווכים במקרקעין, משרד המשפטים" },
    };
  }

  return {
    title: clamp(`${m.display_name || "סוכן/ת"} | ${SITE_NAME}`, 90),
    description,
    image: absolute(m.cover_url || m.photo_url) || DEFAULT_IMAGE,
    canonical,
    jsonLd: person,
    /* ‏אותו טקסט ש-renderProfile ב-agent.html כותב, כולל ברירת המחדל לביו ריק */
    fills: [
      { id: "profileName", text: String(m.display_name || "") },
      { id: "profileBio", text: String(m.bio || "") || "סוכן/ת נדל״ן פעיל/ה באזור עפולה והעמק." },
    ],
    inner: officeLinkHtml(office) ? [{ id: "profileAgency", html: officeLinkHtml(office) }] : [],
  };
}

/* אותו קישור ש-renderProfileHeader כותב: ייעוץ נדל״ן, ושם המשרד הוא הקישור. */
function officeLinkHtml(office: Record<string, unknown> | null): string {
  const name = String(office?.name || "").trim();
  const slug = String(office?.slug || "").trim();
  if (!name || !slug) return "";
  return `ייעוץ נדל״ן · <a class="profile-office" href="/agency?slug=${encodeURIComponent(slug)}">${esc(name)}</a>`;
}

/* ‏שלושת הדפים הבאים בונים את הכותרת והתיאור **באותו כלל בדיוק** שבו
   ה-JS שבדף בונה אותם (‏renderMeta בכל אחד מהם). שינוי בצד אחד מחייב את
   אותו שינוי בשני, בדיוק כמו maskHouseNumber — אחרת הסורק והגולש/ת רואים
   שני דברים שונים, וזה גם מה שגוגל קוראת לו "תוכן שונה מהמובטח". */

/* ‏העתק של TYPE_LABELS ב-professional.html - יחיד, בלי לוכסן */
const TYPE_LABELS: Record<string, string> = {
  mortgage_advisor: "יועץ משכנתאות",
  appraiser: "שמאי מקרקעין",
  architect: "אדריכל",
  interior_designer: "מעצב פנים",
  cleaning: "חברת ניקיון",
  contractor: "קבלן בנייה ושיפוצים",
  planning_consultant: "יועץ תכנון ובנייה",
  surveyor: "מודד מוסמך",
  electrician: "חשמלאי",
  plumber: "אינסטלטור",
  real_estate_lawyer: "עו״ד מקרקעין",
  general: "בעל מקצוע",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* ‏מזהה נכס מתוך ‎?id=‎ גם כשנדבק אליו טקסט: פוסט שבו שורת הקישור איבדה את
   ירידת השורה מגיע כ-‎<uuid>שוק‎ (27.10.2026). ה-UUID הראשון בערך הוא המזהה;
   ערך בלי UUID בכלל הוא "אין נכס" ודאי, בלי קריאה למסד. */
const UUID_IN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
function propertyIdFrom(raw: string): string {
  const m = UUID_IN.exec(raw || "");
  return m ? m[0].toLowerCase() : "";
}

/* ‏‎?slug=‎ היא הכתובת הקנונית גם כשנכנסו דרך ‎?id=‎. ברירת המחדל היא
   המפתח שהגיע, כדי שרשומה בלי slug עדיין תצהיר על כתובת שקיימת. */
function canonicalBySlug(page: string, row: Record<string, unknown>, key: string): string {
  const slug = String(row.slug || "").trim() || key;
  return `${SITE}/${page}?slug=${encodeURIComponent(slug)}`;
}

async function projectMeta(slug: string, canonical: string): Promise<MetaResult> {
  const got = await sbFetch(
    `projects_public?slug=eq.${encodeURIComponent(slug)}&select=name,city,tagline,description,cover_url,logo_url`,
  );
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  const p = got.row;

  const title = `${p.name || "פרויקט חדש"}${p.city ? " - " + p.city : ""}`;
  const desc =
    clamp(String(p.tagline || p.description || ""), 200) ||
    `פרויקט חדש מקבלן${p.city ? " ב" + p.city : ""} - תמהיל דירות, מחירים וגלריה.`;
  const image = absolute(p.cover_url || p.logo_url) || DEFAULT_IMAGE;
  const tagline = String(p.tagline || "").trim();
  const about = String(p.description || "").trim();

  const complex: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ApartmentComplex",
    "@id": `${canonical}#project`,
    name: String(p.name || "פרויקט חדש"),
    url: canonical,
    description: desc,
    image,
  };
  if (p.city) complex.address = { "@type": "PostalAddress", addressLocality: String(p.city), addressCountry: "IL" };

  return {
    title: clamp(`${title} | ${SITE_NAME}`, 90),
    description: desc,
    image,
    canonical,
    jsonLd: complex,
    fills: [
      { id: "projectName", text: String(p.name || "") },
      { id: "projectTagline", text: tagline },
      { id: "projectDescription", text: about },
    ],
    reveal: [...(tagline ? ["projectTagline"] : []), ...(about ? ["aboutSec"] : [])],
  };
}

async function developerMeta(slug: string, canonical: string): Promise<MetaResult> {
  const got = await sbFetch(
    `developers_public?slug=eq.${encodeURIComponent(slug)}&select=name,city,tagline,description,cover_url,logo_url`,
  );
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  const d = got.row;

  const title = `${d.name || "חברה יזמית"}${d.city ? " - " + d.city : ""}`;
  const desc =
    clamp(String(d.tagline || d.description || ""), 200) ||
    `כל הפרויקטים החדשים של החברה${d.city ? " ב" + d.city : ""} במקום אחד.`;
  const image = absolute(d.cover_url || d.logo_url) || DEFAULT_IMAGE;
  const tagline = String(d.tagline || "").trim();
  const about = String(d.description || "").trim();

  const org: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${canonical}#developer`,
    name: String(d.name || "חברה יזמית"),
    url: canonical,
    description: desc,
    image,
  };
  if (d.logo_url) org.logo = absolute(d.logo_url);
  if (d.city) org.address = { "@type": "PostalAddress", addressLocality: String(d.city), addressCountry: "IL" };

  return {
    title: clamp(`${title} | ${SITE_NAME}`, 90),
    description: desc,
    image,
    canonical,
    jsonLd: org,
    fills: [
      { id: "devName", text: String(d.name || "") },
      { id: "devTagline", text: tagline },
    ],
    inner: about ? [{ id: "devAbout", html: esc(about) }] : [],
    reveal: [...(tagline ? ["devTagline"] : []), ...(about ? ["aboutSec"] : [])],
  };
}

async function professionalMeta(key: string): Promise<MetaResult> {
  const cols = "slug,advertiser_name,business_name,advertiser_type,target_region,headline,description,cover_url,creative_url";
  const got = await sbFetch(
    `professional_cards_public?${UUID.test(key) ? "id" : "slug"}=eq.${encodeURIComponent(key)}&select=${cols}`,
  );
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  const p = got.row;

  const name = p.advertiser_name || "בעל מקצוע";
  const role = TYPE_LABELS[String(p.advertiser_type || "")] || TYPE_LABELS.general;
  const region = String(p.target_region || "עפולה והעמק").trim();
  /* ‏"אלדד סורק עו"ד · אלדד סורק חברת עו"ד": כששם האדם כבר בתוך שם העסק,
     הכותרת היא שם העסק בלבד, ואחריו התחום והאזור - מילות המפתח שבהן
     מחפשים בעל/ת מקצוע. ארוך מ-65 תווים נשאר שם העסק והאתר. */
  const personTokens = String(p.advertiser_name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const business = String(p.business_name || "").trim();
  const sameParty = !!business && personTokens.length > 0 && personTokens.every((t) => business.includes(t));
  const titleCore = business && !sameParty ? `${name} · ${business}` : (business || String(name));
  /* ‏תחום כללי ("בעל מקצוע") אינו מילת מפתח, ולכן אינו נכנס לכותרת. */
  const withRole = `${titleCore} - ${role} ב${region} | ${SITE_NAME}`;
  const title = role !== TYPE_LABELS.general && withRole.length <= 65 ? withRole : `${titleCore} | ${SITE_NAME}`;
  /* ‏תיאור קצר ("עו״ד מקרקעין באזור עפולה." - 25 תווים) מקבל אחריו מה יש
     בדף, כדי שיהיה מה להציג בתוצאה. */
  const given = String(p.headline || p.description || "").trim() || `${role} באזור ${region}.`;
  const description = clamp(
    given.length >= 70 ? given : `${given} ${business || name}: שירותים, אזורי שירות ויצירת קשר ישירה, ב${SITE_NAME}.`,
    155,
  );
  const image = absolute(p.cover_url || p.creative_url) || DEFAULT_IMAGE;
  const canonical = canonicalBySlug("professional", p, key);
  const headline = String(p.headline || "").trim();
  const about = String(p.description || "").trim();
  const personName = String(p.advertiser_name || "").trim();
  const heading = String(p.business_name || "").trim() || personName || "בעל מקצוע";
  const person = personName && personName !== heading ? personName : "";

  const service: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${canonical}#professional`,
    name: String(p.business_name || name),
    url: canonical,
    description,
    image,
    serviceType: role,
    areaServed: String(p.target_region || "עפולה והעמק"),
  };
  if (p.business_name && p.advertiser_name) {
    service.employee = { "@type": "Person", name: String(p.advertiser_name), jobTitle: role };
  }

  return {
    title: clamp(title, 90),
    description,
    image,
    canonical,
    jsonLd: service,
    fills: [
      // אותו כלל של renderHeader בדף: הכותרת היא שם העסק, ושם האדם
      // בשורת המשנה רק כשהוא שונה ממנה
      { id: "profileName", text: heading },
      { id: "profilePerson", text: person },
      { id: "profileHeadline", text: headline },
      { id: "profileDescription", text: about },
    ],
    reveal: [...(person || headline ? ["profileSub"] : []), ...(about ? ["aboutBlock"] : [])],
  };
}

async function articleMeta(key: string): Promise<MetaResult> {
  /* ‏select=* ולא רשימת עמודות: updated_at מצטרפת ל-articles_public במיגרציה
     ‏20271105170000, והאתר עולה לפניה. עמודה שמבקשים בשם ואינה קיימת היא
     400, כלומר כל הכתבות בלי תגיות עד שהמיגרציה רצה. */
  const got = await sbFetch(
    `articles_public?${UUID.test(key) ? "id" : "slug"}=eq.${encodeURIComponent(key)}&select=*`,
  );
  if (got.kind !== "row") return got.kind === "missing" ? "missing" : null;
  /* ‏{עיר} בכתבה כללית: הסורק ותגיות השיתוף מקבלים את שם העיר של שוק ברירת
     המחדל, והדף מחליף לשוק של הקורא/ת (ShukMarkets.cityText, docs/articles.md) */
  const M = registry();
  const city = (t: unknown) => M ? M.cityText(t) : String(t == null ? "" : t).replace(/\{עיר\}/g, "");
  const a = { ...got.row, title: city(got.row.title), subtitle: city(got.row.subtitle), body: city(got.row.body) };

  /* ‏גוף הכתבה נכתב בעורך ועלול להכיל תגיות. הן יורדות לפני ה-clamp, אחרת
     תגית חתוכה באמצע נכנסת ל-content="…" של ה-meta. */
  const body = String(a.body || "").replace(/<[^>]*>/g, " ");

  const canonical = canonicalBySlug("article", a, key);
  /* ‏מדריכים: התקציר (subtitle) הוא ה-meta. בלי תקציר, או כשהוא ארוך מ-155,
     חותכים על גבול מילה. כתבה שאינה מדריך נשארת ב-clamp הישן. */
  const subtitleRaw = String(a.subtitle || "").replace(/\s+/g, " ").trim();
  const isGuide = String(a.category || "") === "מדריכים";
  /* ‏התקציר המאושר יושב ב-subtitle (מיגרציה). מדריך בלי תקציר, או עם תקציר
     ארוך מ-155, נחתך על גבול מילה. כתבה שאינה מדריך נשארת ב-clamp הישן. */
  const description = isGuide
    ? clipWords(subtitleRaw || body, 155)
    : clamp(subtitleRaw || body, 155);
  const image = absolute(a.cover_url) || DEFAULT_IMAGE;
  const publishedAt = String(a.published_at || "").trim() || undefined;

  /* ‏author: שם המחבר/ת כשיש, ואחרת האתר עצמו כארגון - כתבה בלי author
     היא מה שגוגל מסמנת כחסר, וכרגע אף כתבה לא נושאת שם (9.10.2026). */
  const publisher = { "@type": "Organization", name: SITE_NAME, url: `${SITE}/`, logo: ORG_LOGO };
  const author = String(a.author_name || "").trim();
  /* ‏dateModified ו-wordCount: שני השדות שגוגל ומנועי ה-AI קוראים כדי לדעת
     כמה הכתבה טרייה וכמה יש בה (ביקורת 5.11.2026). updated_at מגיעה מה-view
     רק אחרי המיגרציה, ועד אז השדה פשוט נעדר. */
  const updatedAt = String(a.updated_at || "").trim() || undefined;
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const article: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${canonical}#article`,
    headline: clamp(String(a.title || "כתבה"), 110),
    description,
    image: [image],
    inLanguage: "he",
    mainEntityOfPage: canonical,
    author: author ? { "@type": "Person", name: author, worksFor: publisher } : publisher,
    publisher,
  };
  if (publishedAt) article.datePublished = publishedAt;
  if (updatedAt && updatedAt !== publishedAt) article.dateModified = updatedAt;
  if (wordCount) article.wordCount = wordCount;
  const aboutPlace = shared.ShukArticleBody.guideAbout(a, SITE);
  if (aboutPlace) article.about = aboutPlace;

  /* ‏גוף הכתבה עצמו - הטקסט שמנוע AI יצטט. אותו HTML ש-renderBody מכניס
     (‏ShukArticleBody.html): מבנה, בריחה, וקישורי http(s). גוף שנכתב
     בעורך עם תגיות יוצא כטקסט, כמו בדפדפן. */
  const bodyHtml = shared.ShukArticleBody.html(String(a.body || ""));
  const subtitle = String(a.subtitle || "").trim();

  /* ‏סיכום מגזין הבלוק: כותרת המסמך והתיאור מהשורה, ה-H1 קצר, בלי כותרת
     משנה גלויה, ו-JSON-LD של WebPage + Article (לא NewsArticle). */
  if (shared.ShukArticleBody.isPressSummary(a)) {
    return {
      title: shared.ShukArticleBody.pressDocumentTitle(a),
      description: shared.ShukArticleBody.pressDescription(a),
      image,
      canonical,
      publishedAt,
      modifiedAt: updatedAt && updatedAt !== publishedAt ? updatedAt : undefined,
      jsonLd: shared.ShukArticleBody.pressJsonLd(a, canonical),
      fills: [{ id: "articleTitle", text: shared.ShukArticleBody.pageH1(a) }],
      reveal: [],
      inner: bodyHtml ? [{ id: "articleBody", html: bodyHtml }] : [],
    };
  }

  return {
    title: clamp(`${a.title || "כתבה"} | ${SITE_NAME}`, 90),
    description,
    image,
    canonical,
    publishedAt,
    modifiedAt: updatedAt && updatedAt !== publishedAt ? updatedAt : undefined,
    jsonLd: article,
    fills: [
      { id: "articleTitle", text: String(a.title || "כתבה") },
      { id: "articleSubtitle", text: subtitle },
    ],
    reveal: subtitle ? ["articleSubtitle"] : [],
    inner: bodyHtml ? [{ id: "articleBody", html: bodyHtml }] : [],
  };
}

/* ---------- הזרקה ---------- */

/* ‏מילוי תגית קיימת לפי ה-id שלה, בלי לגעת בשאר המאפיינים — ובלי להסיר
   אותה. ‏ה-JS שבדף כותב אליה אחר כך לפי אותו id. */
function fillById(html: string, id: string, value: string): string | null {
  const re = new RegExp(`<meta\\b[^>]*\\bid="${id}"[^>]*>`, "i");
  const found = html.match(re);
  if (!found) return null;

  const tag = /content="[^"]*"/i.test(found[0])
    ? found[0].replace(/content="[^"]*"/i, `content="${esc(value)}"`)
    : found[0].replace(/\s*\/?>$/, ` content="${esc(value)}">`);

  return html.replace(re, tag);
}

/* ‏מילוי טקסט של אלמנט פשוט לפי id - ‎<h1 id="propTitle">-</h1>‎. רק
   אלמנט שאין בתוכו תגיות: מבנה אחר בדף לא נדרס, ופשוט נשאר כמו שהוא. */
function fillText(html: string, id: string, text: string): string {
  if (!text) return html;
  const re = new RegExp(`(<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>)[^<]*(</\\2>)`, "i");
  return html.replace(re, (_m, open, _tag, close) => `${open}${esc(text)}${close}`);
}

/* ‏מילוי אלמנט **ריק** במבנה - ‎<div id="articleBody"></div>‎. אלמנט שכבר יש
   בו משהו אינו נדרס. ה-html כבר מוברח בידי מי שבנה אותו. */
function fillInner(html: string, id: string, inner: string): string {
  if (!inner) return html;
  const re = new RegExp(`(<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>)\\s*(</\\2>)`, "i");
  return html.replace(re, (_m, open, _tag, close) => `${open}${inner}${close}`);
}

function unhide(html: string, id: string): string {
  const re = new RegExp(`<[a-z0-9]+\\b[^>]*\\bid="${id}"[^>]*>`, "i");
  return html.replace(re, (tag) => tag.replace(/\s+hidden(?=[\s>])/i, ""));
}

function setAttr(html: string, id: string, name: string, value: string): string {
  const re = new RegExp(`(<[a-z0-9]+\\b[^>]*\\bid="${id}"[^>]*)>`, "i");
  return html.replace(re, (tag) => {
    const attr = `${name}="${esc(value)}"`;
    if (new RegExp(`\\b${name}="`).test(tag)) return tag.replace(new RegExp(`\\b${name}="[^"]*"`), attr);
    return tag.replace(/>$/, ` ${attr}>`);
  });
}

function addClassById(html: string, id: string, cls: string): string {
  const re = new RegExp(`(<[a-z0-9]+\\b[^>]*\\bid="${id}"[^>]*)>`, "i");
  return html.replace(re, (tag) => {
    if (new RegExp(`\\b${cls}\\b`).test(tag)) return tag;
    if (/\bclass="/.test(tag)) return tag.replace(/\bclass="/, `class="${cls} `);
    return tag.replace(/>$/, ` class="${cls}">`);
  });
}

function omitById(html: string, id: string): string {
  const re = new RegExp(`<section\\b[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</section>`, "i");
  return html.replace(re, "");
}

function stripAgencyMissText(html: string): string {
  return html
    .replace(/(<p\b[^>]*\bclass="nf-title"[^>]*>)[\s\S]*?(<\/p>)/i, "$1$2")
    .replace(/(<div\b[^>]*\bid="propsEmpty"[^>]*>)[\s\S]*?(<\/div>)/i, "$1$2");
}

function addBodyClass(html: string, cls: string): string {
  return html.replace(/<body(\s[^>]*)?>/i, (tag) => {
    if (/\bclass="/i.test(tag)) return tag.replace(/\bclass="/i, `class="${cls} `);
    return tag.replace(/<body/i, `<body class="${cls}"`);
  });
}

/* תמונת השער נכנסת לרשת הריקה. data-count זהה לזה שה-JS יכתוב. */
function fillHero(html: string, count: number, inner: string): string {
  if (!inner) return html;
  const re = /<div\b[^>]*\bid="bentoGrid"[^>]*>\s*<\/div>/i;
  return html.replace(re, (tag) => {
    const open = tag.replace(/\s*<\/div>\s*$/i, "").replace(/>\s*$/, "");
    const withCount = /\bdata-count=/.test(open)
      ? open.replace(/\bdata-count="[^"]*"/, `data-count="${count}"`)
      : `${open} data-count="${count}"`;
    return `${withCount}>${inner}</div>`;
  });
}

/* הפלייסהולדר בלבד, מיד אחרי charset. תמונת שער אמיתית נשארת
   ב-preload של heroHead, גם הוא מיד אחרי charset, ולא מקבלת את הקובץ הזה. */
function preloadPlaceholder(html: string): string {
  const tag = `<link rel="preload" as="image" href="${HERO_PLACEHOLDER}" fetchpriority="high">`;
  if (html.includes(`href="${HERO_PLACEHOLDER}"`)) return html;
  const withCharset = html.replace(/(<meta\b[^>]*\bcharset\b[^>]*>)/i, `$1\n${tag}`);
  if (withCharset !== html) return withCharset;
  return html.replace(/<head\b[^>]*>/i, (open) => `${open}\n${tag}`);
}

/* מיד אחרי charset, לא בסוף ה-head: ה-preload יושב אחרי עשרות KB של
   CSS, והדפדפן מגלה את תמונת ה-LCP רק אחרי שהם ירדו. */
function insertAfterCharset(html: string, block: string): string {
  if (!block) return html;
  const withCharset = html.replace(/(<meta\b[^>]*\bcharset\b[^>]*>)/i, `$1\n${block}`);
  if (withCharset !== html) return withCharset;
  return html.replace(/<head\b[^>]*>/i, (open) => `${open}\n${block}`);
}

function heroHead(lcp: string): string[] {
  const tags = [
    `<link rel="preconnect" href="${SUPABASE_URL}" crossorigin>`,
    `<link rel="preconnect" href="${SUPABASE_URL}">`,
  ];
  if (!lcp) return tags;
  try {
    const origin = new URL(lcp).origin;
    if (origin && origin !== SUPABASE_URL && /^https?:$/i.test(new URL(lcp).protocol)) {
      tags.push(`<link rel="preconnect" href="${esc(origin)}">`);
    }
  } catch { /* כתובת יחסית כבר על הדומיין של האתר */ }
  tags.push(`<link rel="preload" as="image" href="${esc(lcp)}" fetchpriority="high">`);
  return tags;
}

/* התגיות שממולאות לפי id כשהן כבר בדף, ונכתבות מחדש כשאינן. */
const BY_ID: [string, (m: Meta) => string, string][] = [
  ["metaDescription", (m) => m.description, `<meta name="description" content="%s">`],
  ["ogTitle", (m) => m.title, `<meta property="og:title" content="%s">`],
  ["ogDescription", (m) => m.description, `<meta property="og:description" content="%s">`],
  ["ogImage", (m) => m.image, `<meta property="og:image" content="%s">`],
];

/* ‏מחזירה את ה-HTML אחרי מילוי מה שכבר קיים, ואת התגיות שנשאר להוסיף. */
function inject(html: string, m: Meta): string {
  let out = html;
  const add: string[] = [];

  for (const [id, pick, template] of BY_ID) {
    const filled = fillById(out, id, pick(m));
    if (filled) out = filled;
    else add.push(template.replace("%s", esc(pick(m))));
  }

  /* ‏canonical: דף פירוט אינו נושא תגית סטטית — ראו "canonical" בראש הקובץ
     ובסעיף של scripts/check_canonical.py — אבל אם אחת נשתלה שם בכל זאת,
     היא יורדת כאן. **שתי תגיות canonical גורמות לגוגל להתעלם משתיהן**,
     וזה כשל שקט לגמרי: הדף נטען, התגית שהזרקנו בתוכו, והאיחוד לא קורה. */
  out = out.replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, "");
  /* ‏noindex בלי canonical: שתי ההצהרות יחד סותרות (‏scripts/og_tags_test.ts) */
  if (m.noindex) add.unshift(`<meta name="robots" content="noindex,follow">`);
  else add.unshift(`<link rel="canonical" href="${esc(m.canonical)}">`);
  if (!/<meta[^>]+property="og:type"/i.test(out)) {
    add.push(`<meta property="og:type" content="website">`);
  }
  add.push(
    `<meta property="og:site_name" content="${esc(SITE_NAME)}">`,
    `<meta property="og:locale" content="he_IL">`,
    `<meta property="og:url" content="${esc(m.canonical)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${esc(m.image)}">`,
  );
  if (m.publishedAt) {
    add.push(`<meta property="article:published_time" content="${esc(m.publishedAt)}">`);
  }
  if (m.modifiedAt) {
    add.push(`<meta property="article:modified_time" content="${esc(m.modifiedAt)}">`);
  }

  // ‏<title> הקיים מוחלף, וגם הוא ממוסך — הוא מה שנראה בלשונית ובשיתוף
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(m.title)}</title>`);

  for (const f of m.fills || []) out = fillText(out, f.id, f.text);
  for (const f of m.inner || []) out = fillInner(out, f.id, f.html);
  for (const id of m.reveal || []) out = unhide(out, id);
  for (const attr of m.attrs || []) out = setAttr(out, attr.id, attr.name, attr.value);
  for (const item of m.addClass || []) out = addClassById(out, item.id, item.className);
  for (const id of m.omitIds || []) out = omitById(out, id);
  if (m.stripAgencyMiss) out = stripAgencyMissText(out);
  if (m.bodyClass) out = addBodyClass(out, m.bodyClass);
  if (m.preloadImage) {
    add.push(`<link rel="preload" as="image" href="${esc(m.preloadImage)}" fetchpriority="high">`);
  }
  if (m.paint) {
    out = addBodyClass(out, "property-ready has-sticky-bar");
    if (m.paint.placeholder) out = preloadPlaceholder(out);
    if (m.paint.html) out = fillHero(out, m.paint.count, m.paint.html);
    /* תמונה אמיתית: preconnect ו-preload לפני כל סקריפט וכל CSS.
       בלי תמונה ה-preload של הפלייסהולדר כבר יושב מיד אחרי charset,
       וה-preconnect נשאר עם שאר התגיות כדי לא להיכנס בינו לבין ה-charset. */
    const head = heroHead(m.paint.lcp);
    if (m.paint.lcp) out = insertAfterCharset(out, head.join("\n"));
    else add.push(...head);
  }
  if (m.jsonLd) {
    // ‏‎</script>‎ בתוך כותרת שסוכן/ת הקליד/ה היה סוגר את התגית - ולכן ‎<‎ מוברח
    const json = JSON.stringify(m.jsonLd).replace(/</g, "\\u003c");
    add.push(`<script type="application/ld+json">${json}</script>`);
  }

  // מה שנשאר נכנס מיד לפני </head>, אחרי ה-title ואחרי GTM
  return out.replace(/<\/head>/i, `${add.join("\n")}\n</head>`);
}

/* ‏דף פירוט שאין מאחוריו רשומה: ‎/property‎ בלי ‎?id=‎, נכס שכבר אינו
   ‎active‎, כתבה שנמחקה, ‎?slug=‎ שאינו קיים. שבעת הדפים האלה מגישים אז
   את **אותו שלד "לא נמצא" בדיוק** — ובלי ‎canonical‎, כי תגית סטטית
   אסורה כאן (ראו למעלה) ואין מה להזריק. גוגל רואה אשכול כתובות זהות
   שאף אחת מהן לא הצהירה על מקור, וקוראת לזה **"עותק משוכפל בלי שנבחר
   דף קנוני על ידי המשתמש"**.

   ‏noindex אומר את מה שנכון באמת: אין כאן דף לאנדקס. זו גם התשובה
   הזהירה מבין השתיים — ‎canonical‎ על ‎/property‎ היה מאחד אליו כתובות
   של נכסים אמיתיים ברגע שהבירור נכשל, וזה בדיוק הכשל שהקובץ הזה נמנע
   ממנו. לכן המסלול הזה נבחר **רק** כשהמסד ענה במפורש "אין רשומה"
   (‏‎Fetched.missing‎), ולעולם לא על כשל רשת.

   ‏follow נשאר: הפוטר בדף מקשר לכל האתר, ואין סיבה לעצור שם סריקה. */
function noindex(html: string): string {
  // דף שכבר נושא הנחיה משלו (‏sign, agreement) אינו נדרס
  if (/<meta\b[^>]*\bname="robots"/i.test(html)) return html;
  return html.replace(/<\/head>/i, `<meta name="robots" content="noindex,follow">\n</head>`);
}

/* ‏404 או 503 של דף נכס בלבד. דף שהתמלא, ודפי פירוט אחרים, אינם עוברים כאן. */
function failureHeaders(base: Headers, status: number): Headers {
  const headers = new Headers(base);
  headers.delete("content-length");
  headers.set("Cache-Control", "no-store");
  headers.set("Netlify-CDN-Cache-Control", "no-store");
  if (status === 503) headers.set("Retry-After", "60");
  return headers;
}

/* דף שיוצא בלי מילוי (כשל מסד בדף שאינו נכס, או זריקה): אותו גוף ואותן
   כותרות, ורק ה-CDN אינו שומר אותו. עם cache: "manual" תשובה כזו בלי
   הכותרת הייתה תלויה בכותרות של הקובץ הסטטי. */
function unfilled(res: Response): Response {
  try {
    const headers = new Headers(res.headers);
    headers.set("Netlify-CDN-Cache-Control", "no-store");
    return new Response(res.body, { status: res.status, headers });
  } catch {
    return res; // הגוף כבר נקרא - מחזירים את המקור כמו שהוא
  }
}

/* ‏Server-Timing לדף נכס שנשאל עליו המסד: origin - ה-HTML הסטטי, db - המסד (desc: באיזה
   מסלול), total - כל הפונקציה. נראה בלשונית Network ובכל curl, בלי כלי נוסף.
   מספרים בלבד, בלי שום פרט של הנכס או של הגולש/ת. תשובת 200 נשמרת ב-CDN
   עם הכותרת, ולכן הזמנים הם של הבקשה שמילאה את המטמון (‏age: 0). */
function serverTiming(headers: Headers, originMs: number, timing: Timing, began: number): Headers {
  if (timing.db === undefined) return headers; // דף אחר, או נכס בלי קריאה למסד
  const ms = (n: number) => n.toFixed(1);
  const parts = [
    `origin;dur=${ms(originMs)}`,
    `db;dur=${ms(timing.db)};desc="${timing.path}"`,
    `total;dur=${ms(performance.now() - began)}`,
  ];
  try {
    headers.set("Server-Timing", parts.join(", "));
  } catch { /* כותרות נעולות - הדף יוצא בלי המדידה */ }
  return headers;
}

/* ‏פסקה, לא H1. ‏#propTitle נשאר ה-H1 היחיד גם כשהנכס חסר. */
function missingProperty(html: string): string {
  let out = noindex(html);
  if (out.includes('id="notFoundState"')) return out;
  const block =
    `<div id="notFoundState" class="wrap" style="display:block">` +
    `<p class="prop-missing" style="font-size:1.3rem;font-weight:700">הנכס לא נמצא</p>` +
    `<p style="color:var(--ink-soft)">ייתכן שהמודעה הוסרה או שהקישור שגוי.</p>` +
    `<a href="/" class="btn btn-gold" style="margin-top:16px">חזרה לדף הבית</a></div>\n`;
  if (/<div id="loadingState"/.test(out)) return out.replace(/<div id="loadingState"/, block + `<div id="loadingState"`);
  return out.replace(/<\/body>/i, block + `</body>`);
}

export default async function handler(request: Request, context: Context) {
  /* ‏/agency.html ו-/agency?slug= מגישים אותו משרד. הפונקציה הזו רצה על
     שניהם ומחזירה 200 אחרי context.next(), ולכן הפניה ב-_redirects לבדה
     לא רצה. ה-301 כאן, לפני next, שומר את השאילתה. יעד יחסי כדי שתצוגת
     פריוויו לא תשלח לפרודקשן. */
  try {
    const early = new URL(request.url);
    /* ‏‎/property?id=<uuid><זנב>‎ - 301 לכתובת הקנונית, עם שאר השאילתה
       (‏utm, ‏fbclid). רק כשיש UUID תקין והערך אינו בדיוק הוא. */
    if ((early.pathname === "/property" || early.pathname === "/property.html") &&
        (request.method === "GET" || request.method === "HEAD")) {
      const raw = early.searchParams.get("id") || "";
      const clean = propertyIdFrom(raw);
      if (clean && raw !== clean) {
        early.searchParams.set("id", clean);
        return new Response(null, {
          status: 301,
          headers: {
            Location: "/property?" + early.searchParams.toString(),
            "Cache-Control": "public, max-age=3600",
            "Netlify-CDN-Cache-Control": "public, max-age=3600",
          },
        });
      }
    }
    /* בלי slug אין דף: לרשימה, לא לשלד "לא נמצא" ב-200. */
    if ((request.method === "GET" || request.method === "HEAD") && !early.searchParams.get("slug")) {
      const bare = early.pathname === "/agent" || early.pathname === "/agent.html"
        ? "/agents"
        : (early.pathname === "/agency" || early.pathname === "/agency.html" ? "/agencies" : "");
      if (bare) {
        return new Response(null, {
          status: 301,
          headers: {
            Location: bare,
            "Cache-Control": "public, max-age=3600",
            "Netlify-CDN-Cache-Control": "public, max-age=3600",
          },
        });
      }
    }
    if (early.pathname === "/agency.html" && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: "/agency" + early.search,
          "Cache-Control": "public, max-age=3600",
          "Netlify-CDN-Cache-Control": "public, max-age=3600",
        },
      });
    }
  } catch { /* כתובת פגומה - ממשיכים לדף */ }

  const began = performance.now();
  const res = await context.next();
  const originMs = performance.now() - began;

  // רק HTML. תמונות, CSS ו-JS עוברים כמו שהם.
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/html")) return res;

  try {
    const url = new URL(request.url);
    const page = url.pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
    const id = url.searchParams.get("id") || "";
    const slug = url.searchParams.get("slug") || "";
    // ‏professional ו-article מקבלים גם ?id= — ראו "canonical" בראש הקובץ
    const key = slug || id;

    /* הכתובת הקנונית היא הצורה בלי הסיומת — זו שהאתר מוגש בה בפרודקשן.
       ‏דף פירוט שהגיע **בלי המפתח שלו** (‏‎/property‎ בלי ‎?id=‎) אינו צריך
       קריאה למסד כדי שנדע שאין מאחוריו רשומה: זה "missing" ודאי. */
    let meta: MetaResult = null;
    const timing: Timing = {};
    const timed = (headers: Headers) => serverTiming(headers, originMs, timing, began);
    if (page.endsWith("/property")) {
      // ערך שאין בו UUID - 404 ודאי, בלי 400 מ-PostgREST שהופך ל-503
      const pid = propertyIdFrom(id);
      meta = pid ? await propertyMeta(pid, `${SITE}/property?id=${pid}`, timing) : "missing";
    } else if (page.endsWith("/agency")) {
      meta = slug ? await agencyMeta(slug, `${SITE}/agency?slug=${encodeURIComponent(slug)}`) : "missing";
    } else if (page.endsWith("/agent")) {
      meta = slug ? await agentMeta(slug, `${SITE}/agent?slug=${encodeURIComponent(slug)}`) : "missing";
    } else if (page.endsWith("/project")) {
      meta = slug ? await projectMeta(slug, `${SITE}/project?slug=${encodeURIComponent(slug)}`) : "missing";
    } else if (page.endsWith("/developer")) {
      meta = slug ? await developerMeta(slug, `${SITE}/developer?slug=${encodeURIComponent(slug)}`) : "missing";
    } else if (page.endsWith("/professional")) {
      meta = key ? await professionalMeta(key) : "missing";
    } else if (page.endsWith("/article")) {
      meta = key ? await articleMeta(key) : "missing";
    }
    const isProperty = page.endsWith("/property");
    // ‏null = לא ידענו. בנכס: עותק קודם ב-200, ואחרת 503 בלי noindex.
    // בשאר הדפים התשובה המקורית.
    if (!meta) {
      if (!isProperty) return unfilled(res);
      const prev = await recall(lastGoodKey(request.url));
      if (prev) {
        // עותק ישן בזמן כשל: לגולש/ת הזה/ו, לא ל-CDN לשש הדקות הבאות
        prev.headers.set("Netlify-CDN-Cache-Control", "no-store");
        timed(prev.headers);
        return prev;
      }
      return new Response(res.body, { status: 503, headers: timed(failureHeaders(res.headers, 503)) });
    }

    const html = await res.text();
    /* נכס, משרד וסוכן/ת בלי רשומה: 404 עם noindex. פרויקט, יזם, בעל מקצוע
       וכתבה נשארים 200 עם noindex. */
    if (meta === "missing" && (isProperty || page.endsWith("/agent") || page.endsWith("/agency"))) {
      const body = isProperty ? missingProperty(html) : noindex(html);
      return new Response(body, { status: 404, headers: timed(failureHeaders(res.headers, 404)) });
    }
    const out = meta === "missing" ? noindex(html) : inject(html, meta);

    const headers = new Headers(res.headers);
    /* "אין רשומה" ב-200 (פרויקט, יזם, בעל מקצוע, כתבה) אינו נשמר: כתבה
       שפורסמה דקה אחרי שנפתחה לא תישאר noindex ב-CDN. */
    if (meta === "missing" || meta.noStore) {
      headers.set("Cache-Control", "no-store");
      headers.set("Netlify-CDN-Cache-Control", "no-store");
    } else {
      headers.set("Netlify-CDN-Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      headers.set("Netlify-Vary", DETAIL_VARY);
      /* ה-ETag וה-Last-Modified הם של הקובץ הסטטי ומשתנים רק בדיפלוי.
         על גוף שמולא מהמסד הם היו נותנים 304 על מחיר שהשתנה. */
      headers.delete("etag");
      headers.delete("last-modified");
    }
    const response = new Response(out, { status: res.status, headers });
    if (isProperty && meta !== "missing") {
      await remember(lastGoodKey(request.url), response, waitUntilOf(context));
    }
    // אחרי remember: העותק השמור אינו נושא זמנים של בקשה אחרת
    timed(response.headers);
    return response;
  } catch {
    return unfilled(res); // הזרקה שנכשלה לא תשבור דף
  }
}

/* ‏cache: "manual" הוא מה שגורם ל-Netlify-CDN-Cache-Control לחול. בלעדיו
   הכותרת נכתבה והפונקציה רצה בכל בקשה בכל זאת, כולל הסבב למסד (נמדד
   25.11.2026: ‏age: 0 וזמני db שונים בכל בקשה). רק תשובה שהתמלאה נושאת
   כותרת מטמון; 404, 503 ודף שלא מולא נשארים בלי מטמון, כמו קודם. */
/* ‏‎excludedPath‎ אינו נחוץ: ההתאמה כאן היא לנתיבים המדויקים בלבד, בשתי
   הצורות שבהן Netlify מגיש כל דף — עם הסיומת ובלעדיה. */
export const config: Config = {
  path: [
    "/property", "/property.html",
    "/agency", "/agency.html",
    "/agent", "/agent.html",
    "/project", "/project.html",
    "/developer", "/developer.html",
    "/professional", "/professional.html",
    "/article", "/article.html",
  ],
  cache: "manual",
};
