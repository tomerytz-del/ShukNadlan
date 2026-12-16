/* ============================================================================
   דפי השווקים - ‎/haifa‎ וחבריו
   ----------------------------------------------------------------------------
   כל שוק שאינו ברירת המחדל מקבל כתובת משלו. ‏`_redirects` ממפה אותה לקובץ
   שמגיש אותה (‏`index.html` לשוק חי, ‏`market-soon.html` לשוק שעוד לא
   נפתח), והפונקציה כאן רצה לפני שהתשובה יוצאת ומזריקה את מה שקובץ סטטי
   אינו יכול לדעת: **איזה שוק זה.**

     • ‏`<title>`, התיאור ותגיות השיתוף - הקישור שנשלח בוואטסאפ למשרדים
       בחיפה נראה כמו חיפה, לא כמו עפולה.
     • ‏canonical לשוק חי; ‏noindex בלי canonical לשוק שעוד לא נפתח.
     • ‏`window.SHUK_MARKET` - לפני `markets.js` ו-`city-context.js`, כדי
       שההכרעה בדפדפן תהיה סינכרונית והמפה לא תקפוץ.

   ## ‏הרשימה אינה כאן

   היא ב-`assets/markets.js`, שמיובא כאן לתופעת הלוואי שלו (הוא מגדיר
   `globalThis.ShukMarkets`) ונטען אותו קובץ בדפדפן. ‏`config.path` למטה
   הוא ליטרל, כי Netlify קורא אותו בזמן הבנייה - ו-`check_markets.py` מוודא
   שהוא מכסה בדיוק את השווקים שאינם ברירת המחדל.

   ## שם השוק ב-HTML, לא רק בדפדפן

   בשוק חי, `applyMarketCopy` כותב את שם השוק ואת שאר הטקסט הקבוע של עפולה
   (הסימונים של `market-text.js`, וגם `#heroCityName`) לתוך ה-HTML שיוצא.
   הקובץ `index.html` נשאר עפולה, ולכן `/` אינו משתנה. שוק שאינו חי לא
   עובר כאן: המעטפת שלו היא `market-soon.html`.

   ## כישלון אינו שובר דף

   שם השוק נגזר מהכתובת, בלי רשת. רשימת השכונות היא הקריאה היחידה: כישלון
   שלה משאיר בלוק עם `/prices` בלבד, לא משנה את הסטטוס ולא מוסיף noindex.
   ההחלפה של השם רצה גם אז, כי היא אינה תלויה במסד.
   כל חריגה אחרת מחזירה את התשובה המקורית - ‏market-soon.html נושא noindex
   משלו, ו-JS בתוכו מסיק את השוק מהכתובת. כלומר הזרקה שנכשלה מאבדת את
   תגיות השיתוף, לא את הדף.

   התיעוד: ‎docs/regional-pages.md‎.
   ========================================================================== */

import type { Config, Context } from "https://edge.netlify.com/v1/index.ts";
import { applyMarketCopy } from "./lib/market-copy.ts";
import { esc, type Market, registry } from "./lib/markets.ts";

const SITE = "https://shuknadlan.co.il";
const SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
const HOOD_TIMEOUT_MS = 1200;
/* ‏מתחת ל-1,000 השורות של PostgREST. מעל זה שכונה עם מעט נכסים עלולה
   להיחתך; היום יש כ-500. */
const HOOD_FETCH_LIMIT = 1000;
const HOOD_LINK_CAP = 36;

const PRICES_ONLY = [{ href: "/prices", text: "מחירי דירות לפי עסקאות" }];

/* ‏מה שהדפדפן צריך מהשוק, ולא יותר. ‏JSON בתוך `<script>` - ולכן `<` מוחלף
   ברצף הבריחה של JSON: תווית שמכילה ‎</script>‎ לא תסגור את התג. */
function bootstrap(m: Market): string {
  const data = JSON.stringify({ slug: m.slug, label: m.label, live: m.live })
    .replace(/</g, "\\u003c");
  return `<script>window.SHUK_MARKET=${data};</script>`;
}

function setMeta(html: string, attr: string, value: string): string {
  const re = new RegExp(`<meta\\b[^>]*\\b${attr}[^>]*>\\s*`, "gi");
  const out = html.replace(re, "");
  return out.replace(/<\/head>/i, `<meta ${attr} content="${esc(value)}">\n</head>`);
}

export function inject(html: string, m: Market): string {
  let out = html;
  const url = `${SITE}${m.path}`;

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(m.title)}</title>`);
  out = setMeta(out, 'name="description"', m.description);
  out = setMeta(out, 'property="og:title"', m.title);
  out = setMeta(out, 'property="og:description"', m.description);
  out = setMeta(out, 'property="og:url"', url);
  /* ‏index.html נושא את כרטיס השיתוף של עפולה ("בעפולה והעמק"), ולכן שוק
     חי מחליף אותו בשלו. ‏markets_test.ts דורש ogImage לכל שוק חי שאינו
     ברירת המחדל, וקובץ שקיים. */
  if (m.ogImage) out = setMeta(out, 'property="og:image"', `${SITE}${m.ogImage}`);

  /* ‏שתי תגיות canonical גורמות לגוגל להתעלם משתיהן - לכן תמיד מסירים את
     הקיימת (‏index.html מצהיר על ‎/‎) לפני שמחליטים. */
  out = out.replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, "");
  out = out.replace(/<meta\b[^>]*\bname="robots"[^>]*>\s*/gi, "");
  const indexing = m.live
    ? `<link rel="canonical" href="${esc(url)}">`
    : `<meta name="robots" content="noindex,follow">`;
  out = out.replace(/<\/head>/i, `${indexing}\n</head>`);

  /* ‏לפני markets.js, כי city-context.js קורא את SHUK_MARKET ברגע שהוא רץ. */
  const boot = bootstrap(m);
  const anchor = /<script\s+src="assets\/markets\.js"><\/script>/i;
  out = anchor.test(out)
    ? out.replace(anchor, (tag) => `${boot}\n${tag}`)
    : out.replace(/<\/head>/i, `${boot}\n</head>`);

  return out;
}

type HoodRow = { name?: unknown; city?: unknown; path_key?: unknown; props?: unknown };

function cityNames(m: Market): Set<string> {
  const extra = m as Market & { city?: string; places?: string[] };
  return new Set(
    [extra.city, ...(extra.places || [])]
      .map((s) => String(s || "").trim())
      .filter(Boolean),
  );
}

/* ‏undefined = לא הצלחנו לשאול. מערך (גם ריק) = המסד ענה. */
async function loadHoods(): Promise<HoodRow[] | undefined> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HOOD_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/neighborhood_pages_public?select=name,city,path_key,props&limit=${HOOD_FETCH_LIMIT}`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: "application/json",
        },
        signal: ctrl.signal,
      },
    );
    if (!res.ok) return undefined;
    const rows = await res.json();
    return Array.isArray(rows) ? rows : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export function linksFor(m: Market, rows: HoodRow[]): { href: string; text: string }[] {
  const names = cityNames(m);
  const mine = rows.filter((r) => names.has(String(r.city || "").trim()));
  mine.sort((a, b) => {
    const d = Number(b.props || 0) - Number(a.props || 0);
    return d || String(a.name || "").localeCompare(String(b.name || ""), "he");
  });
  const links = mine.slice(0, HOOD_LINK_CAP).flatMap((r) => {
    const text = String(r.name || "").trim();
    const key = String(r.path_key || "").trim();
    const parts = key.split("/").filter(Boolean);
    if (!text || parts.length < 2) return [];
    return [{ href: "/n/" + parts.map(encodeURIComponent).join("/"), text }];
  });
  links.push(PRICES_ONLY[0], ...marketLinks(m));
  return links;
}

/* ‏הקישורים הקבועים של השוק (עסקאות, דפי נחיתה). נכנסים גם כשהשכונות לא
   נטענו: סורק שמגיע ל-/tiberias צריך את הדרך ל-/deals/tiberias בכל מקרה. */
function marketLinks(m: Market): { href: string; text: string }[] {
  return (m.links || []).filter((l) => l && typeof l.href === "string" && typeof l.text === "string");
}

/* ‏מחליף רק את הבלוק המסומן. בלי הסמן ה-HTML נשאר. כישלון הקריאה מעביר
   את קישור המחירים לבד, כדי שדף של חיפה לא יישאר עם שכונות עפולה. */
export function fillAreaLinks(html: string, links: { href: string; text: string }[]): string {
  const marker = /<!--area-links-->[\s\S]*?<!--\/area-links-->/;
  const at = html.search(/<!--area-links-->/);
  if (at < 0) return html;
  const pills = /footer-seo-links/.test(html.slice(Math.max(0, at - 500), at));
  const anchors = links
    .filter((l) => l.href.startsWith("/") && !l.href.startsWith("//") && l.text)
    .map((l) => `<a href="${esc(l.href)}">${esc(l.text)}</a>`);
  const inner = pills ? anchors.join("\n") : anchors.join(" · ");
  return html.replace(marker, `<!--area-links-->\n${inner}\n<!--/area-links-->`);
}

export default async function handler(request: Request, context: Context) {
  const res = await context.next();
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/html")) return res;

  try {
    const reg = registry();
    const market = reg && reg.byPath(new URL(request.url).pathname);
    if (!market || market.isDefault) return res;

    const html = await res.text();
    const rows = await loadHoods();
    const links = rows ? linksFor(market, rows) : [...PRICES_ONLY, ...marketLinks(market)];
    const out = applyMarketCopy(fillAreaLinks(inject(html, market), links), market);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    return new Response(out, { status: res.status, headers });
  } catch {
    return res;
  }
}

/* ‏כל שוק שאינו ברירת המחדל. ‏check_markets.py חוסם פער מול markets.js. */
export const config: Config = {
  path: ["/haifa", "/krayot", "/akko-nahariya", "/karmiel-misgav", "/nof-hagalil-migdal", "/hadera", "/netanya", "/kfar-saba-raanana", "/herzliya", "/tel-aviv", "/ramat-gan", "/bnei-brak-elad", "/petah-tikva", "/holon-bat-yam", "/rishon", "/rehovot", "/modiin", "/lod-ramla", "/ashdod", "/ashkelon", "/kiryat-gat", "/sderot-netivot", "/beer-sheva", "/jerusalem", "/beit-shemesh", "/samaria", "/binyamin", "/gush-etzion", "/dimona-arad", "/eilat", "/kiryat-shmona", "/safed", "/golan", "/tiberias", "/beit-shean", "/yokneam"],
};
