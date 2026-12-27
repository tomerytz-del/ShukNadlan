/* ============================================================================
   ‏16 עמודי תוצאות — כותרת, תיאור, H1 ו-canonical משלהם, מוזרקים בשרת
   ----------------------------------------------------------------------------
   ## הבעיה

   בפוטר של 21 דפים יושב הבלוק "חיפושים פופולריים בעפולה והעמק", ובו 14
   קישורים לתוצאות מסוננות (‏‎/?deal=sale&rooms=4‎ וחבריו). ההערה בקוד
   אומרת למה הוא שם: **"זה הבלוק שמאפשר למנוע החיפוש להגיע לעמודי תוצאות
   ולא רק לדף הבית הכללי".**

   הוא לא עשה את זה. ‏Search Console דיווח על חמש מהכתובות האלה תחת
   "נסרק - לא נכלל באינדקס כרגע", וזו הייתה החלטה נכונה של גוגל: כל 14
   הכתובות מגישות את **אותו HTML בדיוק** — אותה כותרת, אותו תיאור, ומאז
   ‏PR ‎#358 גם אותה תגית ‎canonical‎ שמצביעה על ‎/‎. כלומר הדף עצמו הצהיר
   "אני העתק של דף הבית", והן לא יכלו להתאנדקס לעולם.

   ## מה הפונקציה עושה

   רצה על ה-edge לפני שדף הבית יוצא, בודקת אם הפרמטרים בכתובת הם אחד מ-16
   הצירופים שברשימה למטה, ואם כן מחליפה את ה-‎<title>‎, את התיאור, את
   ה-‎canonical‎ ואת ה-‎<h1>‎ בשלה. ‏HTML אחד מגיש מעכשיו 17 דפים: דף הבית
   ו-16 עמודי תוצאות, לכל אחד כתובת אחת משלו. ה-H1 הוא נושא הכותרת (בלי
   שם האתר), כי דף נחיתה של מודעה נמדד גם לפי הכותרת שגולש/ת רואה.

   ## הרשימה סגורה, וזה העיקר

   ‏**כל צירוף שאינו ברשימה אינו מקבל canonical עצמי.** זו ההגנה מפני
   הכשל ההפוך: אינסוף כתובות עם אותו תוכן. יעד ברירת המחדל הוא דף הבית.
   יוצא מן הכלל, כדי שכתובת סינון לא תתחרה בדף נחיתה: ‎deal=sale‎ עם כל
   סינון נוסף שאין לו דף משלו (חדרים, מחיר, וכל פרמטר אחר) מצהיר על
   ‎/afula/דירות-למכירה‎, אותה כתובת ש-‎/?deal=sale‎ מצהיר עליה. צירוף
   שכבר מצביע לדף מדויק (3, 4 ו-5 חדרים, דירת גן, בית פרטי, ‎/n/‎) נשאר עליו.
   ‎deal=commercial‎ ו-‎deal=commercial&ptype=‎ (כל סוג) מצהירים על
   ‎/afula/נדלן-מסחרי‎ רק כשיש מלאי מסחרי פעיל בעפולה. בלי מלאי, או כשהמסד
   לא ענה, לא מצביעים אליו. ‎deal=rent‎ עם כל סינון שאין לו דף משלו מצהיר
   על ‎/afula/דירות-להשכרה‎, אותה כתובת ש-‎/?deal=rent‎ מצהיר עליה.

   ‏**14 נבחרו כי מישהו כתב להן קישור** — הן מקושרות מהפוטר, יש להן ביקוש
   בחיפוש, והניסוח שלהן נבדק. ‎scripts/check_canonical.py‎ מוודא שהשלושה
   מסכימים: הרשימה כאן, הקישורים בפוטר, והשורות ב-‎sitemap.xml‎. קישור חדש
   בפוטר בלי שורה כאן הוא ממצא, ולהפך.

   ## שלוש החלטות

   ‏**1. ההשוואה מנורמלת, והכתובת הקנונית היא של הרשימה.** ‎?rooms=4&deal=sale‎,
   ‎?deal=sale&rooms=4&src=pwa‎ ו-‎?deal=sale&ptype=דירת גן‎ בעברית גולמית
   הם אותו עמוד — סדר הפרמטרים, פרמטרי מעקב וצורת הקידוד אינם תוכן. כולם
   מצהירים על הכתיב שברשימה, ולכן שיתוף מקמפיין אינו יוצר כתובת שנייה.

   ‏**2. הכותרת נכתבת פעם אחת, כאן.** אותו ‎title‎ נכנס ל-‎<title>‎, ל-H1
   ול-‎<meta name="shuk-search-heading">‎. הדף אינו מחזיק עותק של הרשימה:
   את התגית הוא קורא ומציג מעל התוצאות (‏‎renderSearchRows‎ ב-‎assets/home.js‎,
   כותרת ‎h2‎ ולא ‎h1‎ שני). שתי רשימות שצריכות להסכים הן רשימה אחת
   שמתיישנת — הכלל שכבר נלמד ב-‎maskHouseNumber‎.

   ה-H1 המוזרק אינו כולל את ‎#heroCityName‎. הסקריפט שאחרי ה-H1 בדף הבית
   כותב לשם את שם השוק, ובעמוד תוצאות זה היה מחליף את הכותרת אחרי הטעינה.

   ‏**3. כישלון אינו שובר דף.** אין כאן קריאת רשת בכלל (הרשימה סטטית),
   וכל מסלול שאינו התאמה מדויקת מחזיר את התשובה המקורית בלי לקרוא את הגוף.
   דף הבית עצמו — הכתובת הנפוצה ביותר באתר — יוצא מכאן בלי שנגענו בו.

   ‏**4. כתובת עם פרמטר סינון אינה נכנסת לאינדקס.** גוגל בחרה ב-
   ‎/?deal=sale&rooms=4‎ כ-canonical של עצמה, למרות שהדף מצהיר על דף
   החדרים, והכתובת התחרתה ב-‎/afula/דירות-למכירה‎. לכן כל ‎/‎ עם פרמטר
   תוכן (‎deal‎, ‎ptype‎, ‎rooms‎, ‎city‎, ‎q‎, מחיר ועוד) יוצא עם
   ‎noindex,follow‎ בתגית וב-‎X-Robots-Tag‎. ‎/‎ נקי, ופרמטרי מעקב
   (‎utm_*‎, ‎fbclid‎, ‎gclid‎ וחבריהם) נשארים בלי noindex. הכותרת
   וה-canonical של עמוד התוצאות נשארים: הגולש/ת עדיין מקבל/ת את הסינון.

   ## מטמון

   אותה מדיניות כמו רשימת דף הבית (`lib/page-cache.ts`): שעה ב-CDN
   דרך Netlify-CDN-Cache-Control בלבד, ‏stale-while-revalidate לעשר
   דקות, ו-Cache-Control של ‏max-age=0 לדפדפן ולפרוקסי משותף.
   ‏Netlify-Vary על עוגיות השוק ועל פרמטרי התוכן, גם ביציאה בלי מטמון.
   ‏utm, ‏gclid ו-fbclid אינם חלק מהמפתח.
   תשובה עם Set-Cookie נשארת private, no-store.

   התיעוד: ‎docs/search-landing-pages.md‎.
   ========================================================================== */

import type { Config, Context } from "https://edge.netlify.com/v1/index.ts";
import "../../assets/listing-media.js";
import "../../assets/silo-render.js";
import { liveMarketSlugs } from "./lib/indexability.ts";
import { decide, registry } from "./lib/markets.ts";
import { HOME_VARY, setHomeCache, withHomeVary } from "./lib/page-cache.ts";

const SITE = "https://shuknadlan.co.il";
const SITE_NAME = "שוק נדל״ן";

export type SearchPage = {
  /* הכתיב הקנוני של הפרמטרים. בלי landing זו כתובת העמוד, אלא אם הסינון
     מתקפל לדף נחיתה (מכירה אל דירות-למכירה, מסחרי כשיש מלאי). כתובת
     ‎?deal=‎ אינה נכנסת ל-sitemap. */
  query: string;
  title: string;
  description: string;
  landing?: string;
  /* סוג הנכס שהעמוד נפתח עליו, כשהכותרת מבטיחה אותו ("דירות למכירה"):
     ‏flats = דירה, דירת גן וגג/פנטהאוז (‏chipOnly ב-sentence-search.js).
     בלעדיו ‎?deal=sale‎ הציג גם מגרשים ומשרדים מתחת לכותרת "דירות".
     נכתב ל-‎<meta name="shuk-search-type">‎ ואינו משנה את הכתובת. */
  type?: "flats";
};

/* ‏16 הצירופים שמקושרים מבלוק "חיפושים פופולריים" בפוטר. הוספה כאן מחייבת
   קישור בפוטר. כתובת ‎?deal=‎ אינה שורה ב-sitemap.xml: היא מצהירה על דף
   נחיתה. ‎check_canonical.py‎ חוסם שורה כזו. */
export const SEARCH_PAGES: SearchPage[] = [
  {
    query: "deal=sale",
    type: "flats",
    title: "דירות למכירה בעפולה והעמק",
    description: "כל הדירות שמוצעות היום למכירה בעפולה ובעמק יזרעאל, עם מחיר, תמונות ופרטי קשר ישירים.",
    landing: "/afula/דירות-למכירה",
  },
  {
    query: "deal=rent",
    type: "flats",
    title: "דירות להשכרה בעפולה והעמק",
    description: "כל הדירות שמוצעות היום להשכרה בעפולה ובעמק יזרעאל, עם שכר דירה, תמונות ופרטי קשר ישירים.",
    landing: "/afula/דירות-להשכרה",
  },
  {
    query: "deal=sale&rooms=3",
    type: "flats",
    title: "דירות 3 חדרים למכירה בעפולה והעמק",
    description: "כל דירות 3 החדרים שמוצעות היום למכירה בעפולה ובעמק יזרעאל, עם מחיר, תמונות ופרטי קשר ישירים.",
    landing: "/afula/דירות-3-חדרים",
  },
  {
    query: "deal=sale&rooms=4",
    type: "flats",
    title: "דירות 4 חדרים למכירה בעפולה והעמק",
    description: "כל דירות 4 החדרים שמוצעות היום למכירה בעפולה ובעמק יזרעאל, עם מחיר, תמונות ופרטי קשר ישירים.",
    landing: "/afula/דירות-4-חדרים",
  },
  {
    query: "deal=sale&rooms=5",
    type: "flats",
    title: "דירות 5 חדרים למכירה בעפולה והעמק",
    description: "כל דירות 5 החדרים שמוצעות היום למכירה בעפולה ובעמק יזרעאל, עם מחיר, תמונות ופרטי קשר ישירים.",
    landing: "/afula/דירות-5-חדרים",
  },
  {
    query: "deal=sale&maxPrice=1500000",
    title: "נכסים למכירה בעפולה עד 1.5 מיליון ₪",
    description: "כל הנכסים שמוצעים היום למכירה בעפולה ובעמק במחיר של עד 1.5 מיליון ₪, עם מחיר ותמונות.",
  },
  {
    query: "deal=sale&ptype=%D7%93%D7%99%D7%A8%D7%AA%20%D7%92%D7%9F",
    title: "דירות גן למכירה בעפולה והעמק",
    description: "כל דירות הגן שמוצעות היום למכירה בעפולה ובעמק יזרעאל, עם מחיר, גודל, תמונות ופרטי קשר.",
    landing: "/afula/דירות-גן",
  },
  {
    query: "deal=sale&ptype=%D7%92%D7%92%2F%D7%A4%D7%A0%D7%98%D7%94%D7%90%D7%95%D7%96",
    title: "פנטהאוזים ודירות גג למכירה בעפולה",
    description: "כל הפנטהאוזים ודירות הגג שמוצעים היום למכירה בעפולה ובעמק יזרעאל, עם מחיר ותמונות.",
  },
  {
    query: "deal=sale&ptype=%D7%91%D7%99%D7%AA%20%D7%A4%D7%A8%D7%98%D7%99%2F%D7%A7%D7%95%D7%98%D7%92%27",
    title: "בתים פרטיים וקוטג׳ים למכירה בעפולה והעמק",
    landing: "/afula/בתים-פרטיים",
    description: "כל הבתים הפרטיים והקוטג׳ים שמוצעים היום למכירה בעפולה ובעמק יזרעאל, עם מחיר, גודל ותמונות.",
  },
  {
    query: "deal=sale&q=%D7%92%D7%91%D7%A2%D7%AA%20%D7%94%D7%9E%D7%95%D7%A8%D7%94",
    title: "נכסים למכירה בגבעת המורה, עפולה",
    description: "כל הנכסים שמוצעים היום למכירה בשכונת גבעת המורה בעפולה, עם מחיר, תמונות ופרטי קשר ישירים.",
    /* הדף הראשי הוא /n/, לא צירוף על דף הבית. */
    landing: "/n/afula/גבעת-המורה",
  },
  {
    query: "deal=sale&q=%D7%A2%D7%A4%D7%95%D7%9C%D7%94%20%D7%A2%D7%99%D7%9C%D7%99%D7%AA",
    title: "נכסים למכירה בעפולה עילית",
    description: "כל הנכסים שמוצעים היום למכירה בעפולה עילית, עם מחיר, תמונות ופרטי קשר ישירים.",
    landing: "/n/afula/עפולה-עלית",
  },
  {
    query: "deal=rent&rooms=3",
    type: "flats",
    title: "דירות 3 חדרים להשכרה בעפולה והעמק",
    description: "כל דירות 3 החדרים שמוצעות היום להשכרה בעפולה ובעמק יזרעאל, עם שכר דירה, תמונות ופרטי קשר.",
  },
  {
    query: "deal=rent&rooms=4",
    type: "flats",
    title: "דירות 4 חדרים להשכרה בעפולה והעמק",
    description: "כל דירות 4 החדרים שמוצעות היום להשכרה בעפולה ובעמק יזרעאל, עם שכר דירה, תמונות ופרטי קשר.",
  },
  {
    query: "deal=rent&maxPrice=4000",
    type: "flats",
    title: "דירות להשכרה בעפולה עד 4,000 ₪ לחודש",
    description: "כל הדירות שמוצעות היום להשכרה בעפולה ובעמק בשכר דירה של עד 4,000 ₪ לחודש, עם תמונות ופרטי קשר.",
  },
  {
    query: "deal=commercial",
    title: "נכסים מסחריים בעפולה והעמק",
    description: "כל הנכסים המסחריים שמוצעים היום בעפולה ובעמק יזרעאל, עם מחיר, גודל ופרטי קשר ישירים.",
    /* ה-canonical לדף עפולה נקבע בבקשה, לא בשדה landing: גם בלי city וגם
       עם ptype, ורק כשיש מלאי. בלי מלאי נשארת כתובת הצירוף. */
  },
  {
    query: "deal=commercial&ptype=%D7%9E%D7%A9%D7%A8%D7%93%D7%99%D7%9D",
    title: "משרדים להשכרה בעפולה והעמק",
    description: "כל המשרדים ושטחי המשרד שמוצעים היום בעפולה ובעמק יזרעאל, עם מחיר, גודל ופרטי קשר ישירים.",
  },
  {
    query: "deal=commercial&ptype=%D7%97%D7%A0%D7%95%D7%99%D7%95%D7%AA%2F%D7%A9%D7%98%D7%97%20%D7%9E%D7%A1%D7%97%D7%A8%D7%99",
    title: "חנויות ושטחי מסחר בעפולה והעמק",
    description: "כל החנויות ושטחי המסחר שמוצעים היום בעפולה ובעמק יזרעאל, עם מחיר, גודל ופרטי קשר ישירים.",
  },
];

/* ---------- עזרים ---------- */

/* אותה בריחה כמו assets/esc.js. הערכים כאן הם שלנו ולא מהמסד, אבל הם
   נכנסים ל-content="…" ולכן עוברים בה כמו כל ערך אחר. */
function esc(s: unknown): string {
  return String(s === null || s === undefined ? "" : s)
    .replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
    );
}

/* ‏פרמטרים שאינם תוכן: מאיפה הגיעו, לא מה מציגים. ‎src‎ הוא של האתר עצמו
   (‏PWA, קמפיינים פנימיים), והשאר הם מה שרשתות הפרסום מדביקות. */
/* ‏gad_source ו-gad_campaignid הם מה שגוגל אדס מדביקה ליד gclid. בלי זה
   קליק ממודה היה מאבד את הכותרת ואת ה-H1 ומתאחד לדף הבית. */
const NOT_CONTENT = new Set([
  "src", "fbclid", "gclid", "gbraid", "wbraid", "gad_source", "gad_campaignid", "msclkid", "ref",
  /* אזור מפורש בקישור קמפיין. decide() מטפל בו ומוריד אותו מהכתובת. */
  "region",
  /* ‏A-SEO-3 (PR 1010): ‏?beta=1 מדליק את העיצוב החדש בדפדפן ואינו תוכן - בלעדיו
     ‏/?deal=sale&beta=1 איבד את הכותרת וה-canonical של עמוד התוצאות */
  "beta",
]);

/* ‏המפתח שמשווים לפיו: זוגות מפוענחים, ממוינים, בלי פרמטרי מעקב. כך
   ‎?rooms=4&deal=sale‎, ‎?deal=sale&rooms=4&src=pwa‎ וקידוד עברית גולמי
   נופלים כולם על אותה שורה ברשימה. */
function contentKey(params: URLSearchParams, drop?: ReadonlySet<string>): string {
  const pairs: string[] = [];
  for (const [key, raw] of params) {
    if (NOT_CONTENT.has(key) || key.startsWith("utm_") || drop?.has(key)) continue;
    /* גרש, גרשיים עבריים ו-%27 הם אותו סוג נכס. בלי זה
       בית פרטי/קוטג' ו-קוטג%27 נופלים לשתי כתובות. */
    const value = raw.trim().replace(/[\u2018\u2019\u05f3']/g, "'");
    if (!value) continue;
    pairs.push(`${key}=${value}`);
  }
  return pairs.sort().join("&");
}

/* מפתח התוכן, כולל city. הפניה לשוק המקומי רצה רק כשאין שום תוכן,
   ו-?city=עפולה לבדה אינה דף הבית הריק. */
function matchKey(params: URLSearchParams): string {
  return contentKey(params);
}

/* city= מסנן את הרשימה (sentence-search) ואינו צירוף חדש ברשימה הסגורה.
   בחיפוש העמוד הוא יורד, כדי ש-?deal=sale&rooms=3&city=עפולה יישאר העמוד
   של 3 חדרים. ה-canonical נשאר בלי העיר ובלי utm. */
const CITY_PARAM = new Set(["city"]);

/* פרמטרי הסינון של `/`, תת-קבוצה של HOME_VARY בלי `region`.
   `region` בוחר שוק. פרמטר שאינו ברשימה, כולל מעקב ופרסום
   (`ttclid`, `igshid`, `srsltid`, `_gl`, `twclid`, `mc_cid`), אינו noindex. */
const LISTING_FILTER = new Set([
  "deal", "type", "ptype", "rooms", "minPrice", "maxPrice", "q", "hoods", "city", "ai", "page",
  "features", "listing", "floorMin", "floorMax", "sizeMin", "sizeMax", "condition", "status",
  "moveIn", "soon", "text", "restrooms", "storageAt", "mamadAt", "ppsqmMin", "ppsqmMax", "newOnly",
]);

function hasListingFilter(params: URLSearchParams): boolean {
  for (const [key, raw] of params) {
    if (!LISTING_FILTER.has(key)) continue;
    if (!String(raw || "").trim()) continue;
    return true;
  }
  return false;
}

function robotsNoindex(html: string): string {
  if (/<meta\b[^>]*\bname=["']robots["'][^>]*noindex/i.test(html)) return html;
  return html.replace(/<\/head>/i, `<meta name="robots" content="noindex,follow">\n</head>`);
}

async function withFilterNoindex(request: Request, res: Response): Promise<Response> {
  if (res.status >= 300 && res.status < 400) return res;
  let params: URLSearchParams;
  let page = "/";
  try {
    const url = new URL(request.url);
    params = url.searchParams;
    page = url.pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
  } catch {
    return res;
  }
  if (page !== "/" && page !== "/index") return res;
  if (!hasListingFilter(params)) return res;
  const headers = new Headers(res.headers);
  headers.set("X-Robots-Tag", "noindex, follow");
  const type = headers.get("content-type") || "";
  if (!type.includes("text/html")) {
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  try {
    const html = robotsNoindex(await res.text());
    headers.delete("content-length");
    return new Response(html, { status: res.status, statusText: res.statusText, headers });
  } catch {
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}

/* עיר לכותרת: עברית, רווח, גרש ומקף. ערך אחר אינו משנה את הכותרת. */
function cityFromParams(params: URLSearchParams): string | null {
  const raw = (params.get("city") || "").replace(/\s+/g, " ").trim();
  if (!raw || raw.length > 40) return null;
  if (!/^[\u0590-\u05FF][\u0590-\u05FF '"״׳-]{0,39}$/.test(raw)) return null;
  return raw;
}

/* "בעפולה והעמק" הופך ל"בעפולה" (או "במגדל העמק"). "בעפולה עילית" נשארת:
   זו שכונה, לא שם השוק. */
function localizePlace(text: string, city: string): string {
  const here = "ב" + city;
  return text.replace(
    /בעפולה והעמק|בעפולה ובעמק יזרעאל|בעפולה ובעמק|בעפולה(?! עילית)/g,
    here,
  );
}

function withCity(page: SearchPage, city: string): SearchPage {
  return {
    query: page.query,
    title: localizePlace(page.title, city),
    description: localizePlace(page.description, city),
    landing: page.landing,
  };
}

const BY_KEY = new Map(
  SEARCH_PAGES.map((page) => [matchKey(new URLSearchParams(page.query)), page]),
);

const SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";

type HoodCity = { slug: string; name: string; market: string; hoods?: [string, string][] };

function normHood(name: string): string {
  return name.replace(/\s+/g, " ").trim().replace(/[\u2018\u2019\u05f3']/g, "'");
}

/* בלי city בכתובת החיפוש הוא של עפולה, שוק ברירת המחדל. */
const DEFAULT_HOOD_CITY = "עפולה";

function siloCities(): HoodCity[] {
  return (globalThis as unknown as { ShukSilo?: { cities?: HoodCity[] } }).ShukSilo?.cities || [];
}

/* עיר + שם. "מרכז העיר" קיימת בכמה יישובים, ושם לבדו היה מצביע לעיר הלא נכונה. */
function hoodKey(city: string, name: string): string {
  return `${normHood(city)}\n${normHood(name)}`;
}

function rememberAlias(map: Map<string, string>): void {
  const alit = map.get(hoodKey("עפולה", "עפולה עלית"));
  if (alit) map.set(hoodKey("עפולה", "עפולה עילית"), alit);
}

/* שכונות של שוק חי, מהרשימה שב-silo-render. בלי רשת. */
function staticHoods(): Map<string, string> {
  const live = liveMarketSlugs();
  const map = new Map<string, string>();
  for (const city of siloCities()) {
    if (live && !live.has(city.market)) continue;
    for (const pair of city.hoods || []) {
      map.set(hoodKey(city.name, pair[0]), `/n/${city.slug}/${pair[1]}`);
    }
  }
  rememberAlias(map);
  return map;
}

function hoodLandingCity(landing: string | undefined): string | null {
  if (!landing || !landing.startsWith("/n/")) return null;
  const slug = landing.split("/")[2] || "";
  const city = siloCities().find((item) => item.slug === slug);
  return city ? city.name : null;
}

/* הצלחה נשמרת עשר דקות. כשל נשמר רגע, כדי לא להפציץ את המסד,
   ולא כדי להגיש שעה את הרשימה הסטטית בלי השכונות שרק במסד. */
const HOOD_OK_MS = 10 * 60 * 1000;
const HOOD_FAIL_MS = 15 * 1000;

type HoodMapResult = { map: Map<string, string>; ok: boolean };

let hoodCache: { at: number; map: Map<string, string>; ok: boolean } | null = null;

function liveCitySlugs(): string[] {
  const live = liveMarketSlugs();
  return siloCities()
    .filter((city) => /^[a-z0-9-]+$/.test(city.slug) && (!live || live.has(city.market)))
    .map((city) => city.slug);
}

/* שכונה עם מודעה פעילה שאינה ברשימה הסגורה (למשל אזור התעשייה ע. עלית).
   ok:false = המסד לא ענה. המפה אז היא רק הרשימה הסטטית, והתשובה לא נשמרת. */
async function hoodMap(): Promise<HoodMapResult> {
  const now = Date.now();
  if (hoodCache) {
    const ttl = hoodCache.ok ? HOOD_OK_MS : HOOD_FAIL_MS;
    if (now - hoodCache.at < ttl) return { map: hoodCache.map, ok: hoodCache.ok };
  }
  const map = staticHoods();
  let ok = false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1200);
  try {
    const slugs = liveCitySlugs();
    const filter = slugs.length
      ? `&city_slug=in.(${slugs.join(",")})&props=gt.0`
      : "&props=gt.0";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/neighborhood_pages_public?select=name,city,path_key${filter}`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json",
        },
        signal: ctrl.signal,
      },
    );
    if (res.ok) {
      const data = await res.json();
      const liveNames = new Set(siloCities().map((city) => city.name));
      if (Array.isArray(data)) {
        for (const row of data as { name?: string; city?: string; path_key?: string; props?: number }[]) {
          if (row.props != null && !(Number(row.props) > 0)) continue;
          const cityName = String(row.city || "");
          if (cityName && !liveNames.has(cityName)) continue;
          const parts = String(row.path_key || "").split("/");
          if (parts.length !== 2 || !/^[a-z0-9-]+$/.test(parts[0]) || !parts[1]) continue;
          map.set(hoodKey(cityName, String(row.name || "")), `/n/${parts[0]}/${parts[1]}`);
        }
        rememberAlias(map);
        ok = true;
      }
    }
  } catch {
    ok = false;
  } finally {
    clearTimeout(timer);
  }
  hoodCache = { at: now, map, ok };
  return { map, ok };
}

export function resetHoodCache(): void {
  hoodCache = null;
}

/* deal=sale&q=שם, בלי פרמטר תוכן נוסף. null אם זה לא חיפוש שכונה.
   city נשאר מחוץ למפתח של הרשימה הסגורה (הוא רק משכתב כותרת), ולכן
   שם השכונה נקרא מכאן והעיר נקראת בנפרד. */
function saleHoodName(params: URLSearchParams): string | null {
  const key = contentKey(params, CITY_PARAM);
  const m = /^deal=sale&q=(.+)$/.exec(key);
  return m ? normHood(m[1]) : null;
}

function hoodCityOf(params: URLSearchParams): string {
  return cityFromParams(params) || DEFAULT_HOOD_CITY;
}

/* true / false כשהמסד ענה. null = לא ידענו (timeout, סטטוס, גוף לא מערך).
   null אינו "אין מלאי", ולא נשמר במטמון. */
async function afulaCommercialHasInventory(): Promise<boolean | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1200);
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/properties?select=id&status=eq.active&category=eq.commercial&city=eq.${encodeURIComponent(DEFAULT_HOOD_CITY)}&limit=1`,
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
    return data.length > 0;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* אותה מחרוזת ש-/?deal=sale כבר כותב, ושהדף עצמו מצהיר עליה. */
const SALE_LANDING_PATH = "/afula/דירות-למכירה";
const RENT_LANDING_PATH = "/afula/דירות-להשכרה";
/* הדף המסחרי הוא collection, וה-canonical שלו מקודד. הסינון מצביע לאותה מחרוזת. */
const COMMERCIAL_LANDING_PATH = "/afula/" + encodeURIComponent("נדלן-מסחרי");

function saleCanonical(): string {
  return `${SITE}${SALE_LANDING_PATH}`;
}

function rentCanonical(): string {
  return `${SITE}${RENT_LANDING_PATH}`;
}

function commercialCanonical(): string {
  return `${SITE}${COMMERCIAL_LANDING_PATH}`;
}

/* deal=commercial לבד, או עם ptype אחד ובלי פרמטר תוכן נוסף. */
function commercialFamily(params: URLSearchParams): boolean {
  const key = contentKey(params, CITY_PARAM);
  return key === "deal=commercial" || /^deal=commercial&ptype=[^&]+$/.test(key);
}

/* עיר שיש לה דף ב-silo-render. "אבגד" עובר את בדיקת העברית של
   cityFromParams ואינו עיר. */
function isSiloCity(city: string): boolean {
  const key = normHood(city);
  return siloCities().some((item) => normHood(item.name) === key);
}

/* landing: הדף חי, ואין עיר או שהעיר עפולה. self: עיר אחרת מהרשימה,
   כשהדף חי, כדי שלא תיווצר שרשרת דרך /?deal=commercial. query: אין מלאי,
   או עיר שאינה ברשימה (נופלת לכתובת הצירוף, כמו בלי מלאי). unknown:
   המסד לא ענה. unknown אינו "אין מלאי". */
type CommercialDecision = "skip" | "unknown" | "landing" | "self" | "query";

async function commercialDecision(params: URLSearchParams): Promise<CommercialDecision> {
  if (!commercialFamily(params)) return "skip";
  const has = await afulaCommercialHasInventory();
  if (has === null) return "unknown";
  if (!has) return "query";
  const city = cityFromParams(params);
  if (!city || normHood(city) === normHood(DEFAULT_HOOD_CITY)) return "landing";
  if (isSiloCity(city)) return "self";
  return "query";
}

/* מכירה עם סינון. שכונה בעיר שאין לה את הדף אינה מתקפלת לעפולה. */
function foldSaleFilters(params: URLSearchParams): boolean {
  const key = contentKey(params, CITY_PARAM);
  if (!/(?:^|&)deal=sale(?:&|$)/.test(key)) return false;
  const city = cityFromParams(params);
  if (saleHoodName(params) && city && normHood(city) !== normHood(DEFAULT_HOOD_CITY)) return false;
  return true;
}

/* השכרה עם סינון. עיר שאינה עפולה אינה מתקפלת לדף עפולה. */
function foldRentFilters(params: URLSearchParams): boolean {
  const key = contentKey(params, CITY_PARAM);
  if (!/(?:^|&)deal=rent(?:&|$)/.test(key)) return false;
  const city = cityFromParams(params);
  if (city && normHood(city) !== normHood(DEFAULT_HOOD_CITY)) return false;
  return true;
}

/* הכתובת עצמה, כולל city, בלי פרמטרי מעקב. כך אין שרשרת canonical. */
function selfSearchUrl(params: URLSearchParams): string {
  const pairs: string[] = [];
  for (const [key, raw] of params) {
    if (NOT_CONTENT.has(key) || key.startsWith("utm_")) continue;
    const value = raw.trim().replace(/[\u2018\u2019\u05f3']/g, "'");
    if (!value) continue;
    pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  pairs.sort();
  return `${SITE}/?${pairs.join("&")}`;
}

function markNoStore(headers: Headers): void {
  headers.set("Netlify-Vary", HOME_VARY);
  headers.set("Cache-Control", "no-store");
  headers.set("Netlify-CDN-Cache-Control", "no-store");
}

function noStore(res: Response): Response {
  const headers = new Headers(res.headers);
  markNoStore(headers);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/* רק ה-canonical ו-og:url. הכותרת של דף הבית נשארת: זו הפניה, לא דף חדש. */
function pointCanonical(html: string, url: string): string {
  let out = html.replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, "");
  const filled = fillMeta(out, 'property="og:url"', url);
  if (filled) out = filled;
  return out.replace(/<\/head>/i, `<link rel="canonical" href="${esc(url)}">\n</head>`);
}

/* canonical בלבד, עם אותו מטמון כמו הזרקה מלאה. כישלון קריאה אינו נשמר. */
async function replyPointed(res: Response, url: string, store: boolean): Promise<Response> {
  const fallback = res.clone();
  try {
    const out = pointCanonical(await res.text(), url);
    const headers = new Headers(fallback.headers);
    if (store) setHomeCache(headers);
    else markNoStore(headers);
    fallback.body?.cancel();
    return new Response(out, { status: res.status, headers });
  } catch {
    const headers = new Headers(fallback.headers);
    headers.set("Netlify-Vary", HOME_VARY);
    headers.set("Netlify-CDN-Cache-Control", "no-store");
    return new Response(fallback.body, {
      status: fallback.status,
      statusText: fallback.statusText,
      headers,
    });
  }
}

/* ‏מילוי ‎content‎ של תגית קיימת. מחזירה null כשאין תגית כזו, וכך הקורא
   יודע אם להוסיף אותה — בדיוק כמו ‎fillById‎ ב-og-tags.ts. */
function fillMeta(html: string, selector: string, value: string): string | null {
  const re = new RegExp(`<meta\\b[^>]*\\b${selector}[^>]*>`, "i");
  const found = html.match(re);
  if (!found) return null;

  const tag = /content="[^"]*"/i.test(found[0])
    ? found[0].replace(/content="[^"]*"/i, `content="${esc(value)}"`)
    : found[0].replace(/\s*\/?>$/, ` content="${esc(value)}">`);

  return html.replace(re, tag);
}

function inject(html: string, page: SearchPage & { canonicalUrl?: string }): string {
  const canonical = page.canonicalUrl
    || (page.landing ? `${SITE}${page.landing}` : `${SITE}/?${page.query}`);
  const title = `${page.title} | ${SITE_NAME}`;
  let out = html;
  const add: string[] = [];

  /* ‏og:title ו-og:url נכתבים **במקום** הקיימים: מאז 9.10.2026 index.html
     נושא אותם בעצמו, ותגית כפולה משאירה לסורק לבחור - והוא בוחר את של
     דף הבית. */
  for (const [selector, value] of [
    ['name="description"', page.description],
    ['property="og:description"', page.description],
    ['property="og:title"', title],
    ['property="og:url"', canonical],
  ] as const) {
    const filled = fillMeta(out, selector, value);
    if (filled) out = filled;
    else add.push(`<meta ${selector} content="${esc(value)}">`);
  }

  /* ‏ה-canonical של דף הבית (‏‎/‎) יורדת. **שתי תגיות canonical גורמות
     לגוגל להתעלם משתיהן**, וזה כשל שקט לגמרי — אותו לקח שכתוב ב-og-tags.ts. */
  out = out.replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, "");

  add.unshift(`<link rel="canonical" href="${esc(canonical)}">`);
  add.push(
    /* הכותרת שמעל התוצאות (‏h2). הדף קורא אותה מכאן ולא מרשימה משלו. */
    `<meta name="shuk-search-heading" content="${esc(page.title)}">`,
  );
  if (page.type) add.push(`<meta name="shuk-search-type" content="${esc(page.type)}">`);

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
  out = out.replace(/<\/head>/i, `${add.join("\n")}\n</head>`);
  return injectH1(out, page.title);
}

/* ‏ה-H1 של דף הבית ("כל הנכסים בעפולה והעמק…") מוחלף בנושא העמוד.
   כפתור בורר השוק נשאר בתוך ה-H1, בלי ‎#heroCityName‎: הסקריפט שאחריו
   כותב לשם את שם השוק, וזה היה מחליף את הכותרת אחרי שהדף נטען. */
function injectH1(html: string, title: string): string {
  const re = /<h1\b([^>]*)>([\s\S]*?)<\/h1>/i;
  const found = html.match(re);
  if (!found) return html;
  const button = found[2].match(/<button\b[^>]*\bdata-market-menu\b[^>]*>[\s\S]*?<\/button>/i);
  const attrs = /\bclass\s*=/.test(found[1]) ? found[1] : `${found[1]} class="is-topic"`;
  return html.replace(re, `<h1${attrs}>${esc(title)}${button ? button[0] : ""}</h1>`);
}

/* ---------- ההפניה לשוק המקומי (docs/regional-pages.md) ----------

   ‏‎/‎ בלי פרמטרי תוכן, ורק שם: מי ששוקו/ה אחר מברירת המחדל מופנה/ית
   לכתובת שלו (‏‎/haifa‎). ההחלטה עצמה - קישור `?region=`, בחירה, GPS,
   סורקים - ב-‎decide()‎ שב-lib/markets.ts. זיהוי IP אינו בוחר שוק.
   היא יושבת כאן ולא בפונקציה משלה (‏geo-city.ts, שנדחה ב-‎#346‎) כי זו
   כבר רצה על כל בקשה ל-‎/‎: הרחבה שלה אינה מוסיפה אף הפעלה בחיוב.

   ‏‎302‎ ולא ‎301‎, ו-‎no-store‎: הפניה לפי בחירה שנשמרה במטמון הייתה שולחת
   את כל מי שבא אחריו לאותו שוק. `?region=` נשמר גם כשיש פרמטרי תוכן,
   אבל לא מחליף את עמוד התוצאות בכתובת של שוק אחר. */
function marketRouting(request: Request, context: Context, url: URL) {
  if (request.method !== "GET") return null;
  const reg = registry();
  if (!reg) return null;
  const hasContent = matchKey(url.searchParams) !== "";
  /* בלי region ובלי תוכן אין מה להחליט כאן מעבר לעוגיות, וגם זה ב-decide. */
  if (hasContent && !url.searchParams.has("region")) return null;
  return decide(reg, {
    cookie: request.headers.get("cookie") || "",
    userAgent: request.headers.get("user-agent") || "",
    geo: (context as unknown as { geo?: Parameters<typeof decide>[1]["geo"] }).geo || null,
    search: url.search,
    region: url.searchParams.has("region") ? (url.searchParams.get("region") ?? "") : null,
    hasContent,
  });
}

const GEO_COOKIE_TAIL = "; Max-Age=86400; Path=/; SameSite=Lax; Secure";
const MARKET_COOKIE_TAIL = "; Max-Age=31536000; Path=/; SameSite=Lax; Secure";

function decisionCookies(routing: NonNullable<ReturnType<typeof marketRouting>>): string[] {
  const out: string[] = [];
  if (routing.marketCookie) {
    out.push(`shuk_market=${encodeURIComponent(routing.marketCookie)}${MARKET_COOKIE_TAIL}`);
  }
  if (routing.geoCookie) {
    out.push(`shuk_geo=${encodeURIComponent(routing.geoCookie)}${GEO_COOKIE_TAIL}`);
  }
  if (routing.soon) {
    out.push(`shuk_soon=${encodeURIComponent(routing.soon)}${GEO_COOKIE_TAIL}`);
  } else if (routing.clearSoon) {
    out.push("shuk_soon=; Max-Age=0; Path=/; SameSite=Lax; Secure");
  }
  return out;
}

async function serveHome(request: Request, context: Context): Promise<Response> {
  let routing: ReturnType<typeof marketRouting> = null;
  try {
    const url = new URL(request.url);
    const page = url.pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
    if (page === "/" || page === "/index") routing = marketRouting(request, context, url);
  } catch {
    routing = null; // ‏הפניה שנכשלה לא תשבור את דף הבית
  }

  if (routing?.location) {
    let here = "/";
    try {
      const url = new URL(request.url);
      const page = url.pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
      here = (page === "/index" ? "/" : page) + url.search;
    } catch { /* בלי כתובת אין לאן להשוות, וההפניה תצא */ }
    /* ‏Netlify מחזירה את ה-query של הבקשה להפניה שאין לה query משלה, גם
       כשההחלטה הסירה אותו בכוונה: `/?region=afula-emek` → `/` חזר כ-
       `/?region=afula-emek`, לולאה עד שהדפדפן מוותר (16.12.2026). הפניה
       לאותו דף בלי query היא רק ניקוי של הכתובת, ולכן הדף מוגש במקום
       (עם העוגיות של ההחלטה). ה-canonical של "/" נשאר "/". */
    const target = routing.location;
    const samePageOnlyQuery = !target.includes("?") && here.includes("?")
      && target === here.slice(0, here.indexOf("?"));
    if (routing.location !== here && !samePageOnlyQuery) {
      const headers = new Headers({
        "Location": routing.location,
        "Cache-Control": "private, no-store",
        "Netlify-Vary": HOME_VARY,
      });
      for (const cookie of decisionCookies(routing)) headers.append("Set-Cookie", cookie);
      return new Response(null, { status: 302, headers });
    }
  }

  const res = withDecisionCookies(await context.next(), routing);

  // רק HTML
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/html")) return withHomeVary(res);

  try {
    const url = new URL(request.url);
    const page = url.pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
    if (page !== "/" && page !== "/index") return withHomeVary(res);

    // ‏דף הבית עצמו יוצא בלי שנקרא את הגוף. city יורד רק מההתאמה:
    // הוא משכתב את כותרת העמוד המוכר, לא פותח עמוד חדש.
    // סינון מכירה בלי דף משלו, ומסחרי כשיש מלאי, מצביעים לדף הנחיתה.
    const params = url.searchParams;
    const match = BY_KEY.get(contentKey(params, CITY_PARAM));
    const hoodName = saleHoodName(params);
    const hoodCity = hoodCityOf(params);
    let store = true;
    if (!match) {
      if (hoodName) {
        const hoods = await hoodMap();
        if (!hoods.ok) store = false;
        const path = hoods.map.get(hoodKey(hoodCity, hoodName));
        if (path) return await replyPointed(res, `${SITE}${path}`, store);
        /* שכונה שלא נמצאה. כשל מסד אינו "אין דף": לא שומרים קיפול למכירה. */
        if (foldSaleFilters(params)) return await replyPointed(res, saleCanonical(), hoods.ok);
        return store ? withHomeVary(res) : noStore(res);
      }
      const commercial = await commercialDecision(params);
      if (commercial === "unknown") return noStore(res);
      if (commercial === "landing") return await replyPointed(res, commercialCanonical(), true);
      /* self על צירוף שאינו ברשימה היה canonical עצמי אינסופי. נשאר מאוחד ל-/. */
      if (foldSaleFilters(params)) return await replyPointed(res, saleCanonical(), true);
      if (foldRentFilters(params)) return await replyPointed(res, rentCanonical(), true);
      return withHomeVary(res);
    }
    const city = cityFromParams(params);
    let pageForInject: SearchPage & { canonicalUrl?: string } = city ? withCity(match, city) : match;
    const landingCity = hoodLandingCity(pageForInject.landing);
    if (landingCity && normHood(landingCity) !== normHood(hoodCity)) {
      pageForInject = { ...pageForInject, landing: undefined };
      const hoods = hoodName ? await hoodMap() : { map: new Map<string, string>(), ok: true };
      if (!hoods.ok) store = false;
      const alt = hoodName ? hoods.map.get(hoodKey(hoodCity, hoodName)) : undefined;
      if (alt) {
        pageForInject = { ...pageForInject, landing: alt };
      } else if (city) {
        /* בלי דף /n/ לעיר הזו לא מצביעים לכתובת בלי city: היא עצמה
           מצביעה ל-/n/ של עפולה, וזו שרשרת. הכתובת נשארת של עצמה,
           בלי כותרת שממקמת את השכונה בעפולה. */
        const fallback = res.clone();
        try {
          const out = pointCanonical(await res.text(), selfSearchUrl(params));
          const headers = new Headers(fallback.headers);
          if (store) setHomeCache(headers);
          else markNoStore(headers);
          fallback.body?.cancel();
          return new Response(out, { status: res.status, headers });
        } catch {
          const headers = new Headers(fallback.headers);
          markNoStore(headers);
          return new Response(fallback.body, {
            status: fallback.status,
            statusText: fallback.statusText,
            headers,
          });
        }
      }
    }
    /* מסחרי: הדף רק כשיש מלאי, ובלי עיר או city=עפולה. null אינו "אין
       מלאי", והתשובה לא נשמרת. עיר מהרשימה שאינה עפולה, כשהדף חי, נשארת
       על עצמה כדי לא לשרשר. עיר שאינה ברשימה נופלת לכתובת הצירוף. */
    const commercial = await commercialDecision(params);
    if (commercial === "unknown") {
      store = false;
      pageForInject = { ...pageForInject, landing: undefined };
    } else if (commercial === "landing") {
      pageForInject = { ...pageForInject, landing: COMMERCIAL_LANDING_PATH };
    } else if (commercial === "self") {
      pageForInject = { ...pageForInject, landing: undefined, canonicalUrl: selfSearchUrl(params) };
    } else if (commercial === "query") {
      pageForInject = { ...pageForInject, landing: undefined };
    } else if (!pageForInject.landing && foldSaleFilters(params)) {
      pageForInject = { ...pageForInject, landing: SALE_LANDING_PATH };
    } else if (!pageForInject.landing && foldRentFilters(params)) {
      pageForInject = { ...pageForInject, landing: RENT_LANDING_PATH };
    }
    /* clone לפני הקריאה: ב-catch הגוף המקורי כבר נעול, ומחזרים
       Response חדש עם כותרות חדשות ולא נוגעים בנעולות. */
    const fallback = res.clone();
    try {
      const out = inject(await res.text(), pageForInject);
      const headers = new Headers(fallback.headers);
      /* s-maxage רק ב-Netlify-CDN-Cache-Control. Cache-Control הוא
         max-age=0 לפרוקסי שאינו Netlify. Set-Cookie נשאר no-store
         מ-withDecisionCookies, וה-Vary נכתב גם אז. */
      if (store) setHomeCache(headers);
      else markNoStore(headers);
      fallback.body?.cancel();
      return new Response(out, { status: res.status, headers });
    } catch {
      const headers = new Headers(fallback.headers);
      headers.set("Netlify-Vary", HOME_VARY);
      headers.set("Netlify-CDN-Cache-Control", "no-store");
      return new Response(fallback.body, {
        status: fallback.status,
        statusText: fallback.statusText,
        headers,
      });
    }
  } catch {
    return withHomeVary(res); // הזרקה שנכשלה לא תשבור את דף הבית
  }
}

/* עוגיות האזור על התשובה הרגילה. התשובה המקורית אינה ניתנת לשינוי, ולכן
   עותק - ורק כשיש מה לכתוב, כך שרוב הבקשות יוצאות בדיוק כמו קודם.

   ‏shuk_market: בחירה מקישור `?region=` (שנה). shuk_soon: פס "נפתחים
   בקרוב" כשהבחירה השמורה היא שוק שעוד לא נפתח. clearSoon מוחק פס ישן
   שנקבע מזיהוי IP. תשובה עם עוגייה היא פרטית, כדי שמטמון לא ידביק אותה
   לגולש/ת הבא/ה. */
export default async function handler(request: Request, context: Context) {
  return withFilterNoindex(request, await serveHome(request, context));
}

function withDecisionCookies(res: Response, routing: ReturnType<typeof marketRouting>): Response {
  const cookies = routing ? decisionCookies(routing) : [];
  if (!cookies.length) return res;
  const copy = new Response(res.body, res);
  for (const cookie of cookies) copy.headers.append("Set-Cookie", cookie);
  copy.headers.set("Cache-Control", "private, no-store");
  copy.headers.set("Netlify-CDN-Cache-Control", "private, no-store");
  copy.headers.set("Netlify-Vary", HOME_VARY);
  return copy;
}

/* שתי הצורות שבהן Netlify מגיש את דף הבית.
   cache: "manual" גם כאן: הפונקציה הזו רצה על אותן כתובות כמו
   home-listings, ולפעמים היא זו שמחזירה את התשובה ל-CDN. בלי ההסכמה
   הזו הכותרות של הרשימה לא נשמרות. תשובה בלי כותרת מטמון אינה נשמרת. */
export const config: Config = {
  cache: "manual",
  path: ["/", "/index.html"],
};
