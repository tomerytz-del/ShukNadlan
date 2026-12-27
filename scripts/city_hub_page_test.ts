/* ============================================================================
   הבדיקה של netlify/edge-functions/city-hub-page.ts
   ----------------------------------------------------------------------------
   מריצה את הפונקציה על afula.html:

     · יש מודעות → כותרת, H1, קישורים, data-ssr, canonical ו-JSON-LD
     · שליפת המודעות נכשלת → 503, canonical, בלי noindex
     · רשימה ריקה → 200 בלי noindex, ומצב ריק
     · נתיב אחר תחת /afula לא נעצר כאן

       node --experimental-strip-types scripts/city_hub_page_test.ts
   ========================================================================== */

import { readFileSync } from "node:fs";
import handler from "../netlify/edge-functions/city-hub-page.ts";
import { resetLastGood } from "../netlify/edge-functions/lib/last-good.ts";

const PAGE = readFileSync(new URL("../afula.html", import.meta.url), "utf8");
const SITE = "https://shuknadlan.co.il";
const IMG = "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/a.jpg";

const LISTINGS = [
  {
    id: "p1",
    title: "דירה </script><b>x",
    property_type: "דירה",
    deal_type: "sale",
    price: 900000,
    rooms: 4,
    size_sqm: 100,
    city: "עפולה",
    images: [IMG],
    neighborhoods: { name: "גבעת המורה" },
    created_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "p2",
    title: "בית",
    property_type: "בית פרטי/קוטג'",
    deal_type: "sale",
    price: 1500000,
    rooms: 5,
    city: "עפולה",
    images: ["https://evil.example/x.jpg"],
    created_at: "2026-11-01T00:00:00.000Z",
  },
  {
    id: "p3",
    title: "דירה 2 חדרים בשרת 10, כפר גדעון",
    property_type: "דירה",
    deal_type: "rent",
    category: "residential",
    price: 2500,
    rooms: 2,
    city: "עפולה",
    neighborhoods: { name: "מרכז העיר" },
    images: [],
    created_at: "2026-10-01T00:00:00.000Z",
  },
  {
    id: "p4",
    title: "חנות",
    property_type: "משרדים",
    deal_type: "rent",
    category: "commercial",
    price: 1700,
    rooms: 1,
    city: "עפולה",
    images: [],
    created_at: "2026-09-01T00:00:00.000Z",
  },
  {
    id: "p5",
    title: "חנות, היצירה 3 - 230 מ״ר",
    property_type: "חנויות/שטח מסחרי",
    deal_type: "rent",
    category: "commercial",
    price_unit: "sqm",
    price: 45,
    city: "עפולה",
    images: [],
    created_at: "2026-08-01T00:00:00.000Z",
  },
];

const STOCK = [
  { category: "residential", deal_type: "sale", rooms: 3, property_type: "דירה" },
  { category: "residential", deal_type: "sale", rooms: 5, property_type: "בית פרטי/קוטג'" },
  { category: "residential", deal_type: "rent", rooms: 3, property_type: "דירה" },
  { category: "commercial", deal_type: "rent", rooms: null, property_type: "משרדים" },
];

const PAGES = [
  { city_slug: "afula", slug: "גבעת-המורה", name: "גבעת המורה", props: 1 },
  { city_slug: "afula", slug: "רובע-יזרעאל", name: "רובע יזרעאל", props: 9 },
  { city_slug: "haifa", slug: "אחוזה", name: "אחוזה", props: 40 },
  { city_slug: "tiberias", slug: "מורדות-טבריה", name: "מורדות טבריה", props: 4 },
];

const COUNTS = [
  { slug: "גבעת-המורה", name: "גבעת המורה", properties: [{ count: 6 }] },
];

const DEALS = { name: "עפולה", slug: "afula", deals: 120, median_price: 980000, median_ppsqm: 12500 };
const GUIDES = [{
  slug: "מדריך-השכונות-של-עפולה-dd9519",
  title: "מדריך השכונות של עפולה",
  subtitle: "איפה לגור",
  category: "בלוג המתווכים",
  cover_url: "https://shuknadlan.co.il/assets/articles/x.webp",
  published_at: "2026-08-29T04:57:44.000Z",
}];
const AGENCIES = [{
  id: "ag1",
  slug: "hadar",
  name: "משרד הדר",
  logo_url: IMG,
  city_id: "c2a8426f-7bac-4c48-bcb5-53a5ca06f001",
}];

function bodyFor(url: string): { status: number; body: unknown; range?: string } {
  const u = String(url);
  if (u.includes("/properties?") && u.includes("limit=12")) return { status: 200, body: LISTINGS, range: "0-1/8" };
  if (u.includes("/properties?") && u.includes("limit=1000")) return { status: 200, body: STOCK, range: "0-3/4" };
  if (u.includes("/agencies?")) return { status: 200, body: AGENCIES, range: "0-0/1" };
  if (u.includes("agency_members_public")) return { status: 200, body: [], range: "0-0/0" };
  if (u.includes("market_cities_public") && u.includes("tiberias")) {
    return { status: 200, body: [{ city_id: "7214fb88-79d7-4391-94ee-3b797b535ea3" }], range: "0-0/1" };
  }
  if (u.includes("market_cities_public")) {
    return { status: 200, body: [{ city_id: "c2a8426f-7bac-4c48-bcb5-53a5ca06f001" }], range: "0-0/1" };
  }
  if (u.includes("neighborhood_pages_public")) return { status: 200, body: PAGES };
  if (u.includes("/neighborhoods?")) return { status: 200, body: COUNTS };
  if (u.includes("deal_settlement_page")) return { status: 200, body: DEALS };
  if (u.includes("articles_public")) return { status: 200, body: GUIDES };
  return { status: 500, body: { error: "unexpected" } };
}

const MANY = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: "m" + n,
  title: "נכס " + n,
  property_type: "דירה",
  deal_type: n % 2 ? "rent" : "sale",
  category: "residential",
  price: 1000 * n,
  rooms: n === 1 ? 1 : 3,
  city: "עפולה",
  images: [],
  created_at: "2026-12-0" + n + "T00:00:00.000Z",
}));

let mode: "ok" | "down" | "empty" | "many" = "ok";
function installFetch() {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (mode === "down" && u.includes("limit=12")) {
      return new Response("no", { status: 500 });
    }
    if (mode === "empty" && u.includes("limit=12")) {
      return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "*/0" } });
    }
    if (mode === "many" && u.includes("limit=12")) {
      return new Response(JSON.stringify(MANY), {
        status: 200,
        headers: { "content-type": "application/json", "content-range": "0-5/6" },
      });
    }
    const got = bodyFor(u);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (got.range) headers["content-range"] = got.range;
    return new Response(JSON.stringify(got.body), { status: got.status, headers });
  }) as typeof fetch;
}

async function run(url: string, headers?: Record<string, string>): Promise<Response> {
  installFetch();
  const ctx = {
    next: async () => new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  } as never;
  return await handler(new Request(url, { headers }), ctx);
}

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log((ok ? "✓ " : "✗ ") + name + (ok ? "" : "  " + detail));
}

function graphOf(html: string): Record<string, unknown>[] {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!m) return [];
  const parsed = JSON.parse(m[1]) as { "@graph"?: Record<string, unknown>[] };
  return parsed["@graph"] || [];
}

resetLastGood();
{
  mode = "ok";
  const res = await run(SITE + "/afula");
  const html = await res.text();
  const graph = graphOf(html);
  const types = graph.map((n) => JSON.stringify(n["@type"]));
  const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList") as { itemListElement?: { name: string; item: string }[] } | undefined;
  const faq = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] } | undefined;
  const questions = [...html.matchAll(/<details><summary>([^<]*)<\/summary><p>([^<]*)<\/p><\/details>/g)];
  check("200", res.status === 200);
  check("כותרת ומטא", html.includes("<title>נדל״ן בעפולה: דירות ובתים למכירה ולהשכרה, שכונות ומחירי עסקאות | שוק נדל״ן</title>")
    && html.includes("מיועצי הנדל״ן בעיר"));
  check("canonical עצמי", html.includes('<link rel="canonical" href="https://shuknadlan.co.il/afula">'));
  check("H1", html.includes('<h1 id="hubH1">נדל״ן בעפולה</h1>'));
  check("ממולא", html.includes('id="hubBody" data-ssr="1"'));
  check("בלי noindex", !/noindex/.test(html));
  check("פירורים", html.includes('href="/">דף הבית</a>') && html.includes(">עפולה</span>"));
  check("שורת נתונים", html.includes("8 מודעות") && html.includes("משרד אחד") && html.includes("2 שכונות"));
  check("קישורי קטגוריה", ["/afula/דירות-למכירה", "/afula/דירות-להשכרה", "/afula/דירות-3-חדרים", "/afula/דירות-4-חדרים", "/afula/דירות-5-חדרים", "/afula/בתים-פרטיים", "/afula/נדלן-מסחרי", "/afula/מתווכים"].every((p) => html.includes('href="' + p + '"')));
  check("צ'יפ בלי מספר כשאין", html.includes(">4 חדרים</span></a>") || html.includes(">4 חדרים</span> </a>") || /4 חדרים<\/span><\/a>/.test(html));
  check("צ'יפ עם מספר", html.includes(">3 חדרים</span>"));
  check("שכונות מהמקור החי", html.includes("/n/afula/" + encodeURIComponent("גבעת-המורה"))
    && html.includes("/n/afula/" + encodeURIComponent("רובע-יזרעאל"))
    && html.includes(">6</bdi>")
    && html.includes(">9</bdi>")
    && !html.includes("אחוזה")
    && !html.includes("מורדות טבריה")
    && html.includes("נכסים פעילים"));
  check("עפולה: הטקסט הקבוע לא הוחלף", html.includes('data-market-label>עפולה והעמק<')
    && html.includes('<h1 id="hubH1">נדל״ן בעפולה</h1>')
    && !html.includes("נדל״ן בטבריה")
    && !html.includes("window.SHUK_MARKET")
    && html.includes('href="/agency-signup"')
    && html.includes('<a href="/" class="logo"')
    && html.includes('<a href="/" class="back-link"')
    && html.includes('<li><a href="/">דף הבית</a></li>')
    && html.includes('<a href="/" class="footer-logo"')
    && html.includes('href="/#allProps-sale"')
    && html.includes('href="/#allProps-rent"')
    && html.includes('og:image" content="https://shuknadlan.co.il/assets/og-default.png"')
    && html.includes('<body class="land-page hub-page">')
    && !html.includes("hub-market"));
  check("עסקאות", html.includes('href="/deals/afula"') && html.includes("120") && html.includes("980,000"));
  check("לוגו משרד", html.includes('href="/agency?slug=hadar"') && html.includes("משרד הדר") && html.includes('href="/afula/מתווכים"'));
  check("מדריך", html.includes("/article?slug=" + encodeURIComponent("מדריך-השכונות-של-עפולה-dd9519"))
    && html.includes("הבלוג של יועצי")
    && !html.includes(">בלוג המתווכים<"));
  check("חיפושים נוספים ב-HTML", html.includes("חיפושים נוספים") && html.includes("/afula/דירות-גן") && html.includes("/prices")
    && html.includes("/article?slug=" + encodeURIComponent("מדריך-גן-נר-בגלבוע-יישוב-קהילתי-בשיפולי-ההר-עשר-דקות-מעפולה"))
    && html.includes(">מדריך גן נר</a>")
    && (html.match(new RegExp(encodeURIComponent("מדריך-גן-נר-בגלבוע-יישוב-קהילתי-בשיפולי-ההר-עשר-דקות-מעפולה"), "g")) || []).length === 1);
  check("התראה בתוך הדף", html.includes("data-land-alert") && html.includes("קבלו התראה") && !html.includes("land-bar"));
  check("כרטיס ראשון eager", html.includes('fetchpriority="high"') && html.includes("/render/image/") && html.includes('rel="preload" as="image"'));
  check("תמונה זרה בחוץ", !html.includes("evil.example"));
  check("script לא נשבר", !html.includes("</script><b>"));
  check("JSON-LD", types.some((t) => t.includes("CollectionPage"))
    && types.some((t) => t.includes("BreadcrumbList"))
    && types.some((t) => t.includes("City"))
    && !!crumbs
    && crumbs.itemListElement?.[0]?.name === "דף הבית"
    && crumbs.itemListElement?.[1]?.name === "עפולה"
    && crumbs.itemListElement?.[1]?.item === SITE + "/afula");
  check("FAQ רק מהגלוי", !!faq && questions.length === faq.mainEntity!.length
    && questions.every((q, i) => q[1] === faq.mainEntity![i].name && q[2] === faq.mainEntity![i].acceptedAnswer.text));
  const hubOnly = (html.split('id="hubBody"')[1] || "").split("<!--/hub-->")[0];
  check("בלי מקף ארוך", !/[—–―]/.test(hubOnly));
  check("בלי הבטחות", !html.includes("מכל משרדי התיווך") && !html.includes("תמונות לכל מודעה") && !html.includes("בכל מודעה"));
  check("השכרה עם לחודש ותגית", html.includes("לחודש") && html.includes(">להשכרה<") && html.includes(">למכירה<"));
  check("מסחרי וחדר אחד", html.includes(">מסחרי<") && html.includes("חדר אחד") && !html.includes("1 חדרים"));
  check("מקום אחד בכרטיס", html.includes("מרכז העיר") && !html.includes("כפר גדעון")
    && html.includes("דירה 2 חדרים בשרת 10"));
  check("כותרת מסחרית לא נחתכת", html.includes("חנות, היצירה 3 - 230 מ״ר"));
  check("שכירות למ״ר", html.includes("למ״ר לחודש"));
  check("מספר משרדים אחרי סינון השוק", html.includes("משרדי תיווך שפועלים בעפולה והעמק · 1"));
  const guideCard = (html.split('class="hub-guides"')[1] || "").split("</section>")[0];
  check("קטגוריית מדריך פעם אחת", (guideCard.match(/class="kicker"/g) || []).length === 1
    && (guideCard.split("הבלוג").length - 1) === 1);
  check("מטמון", (res.headers.get("Cache-Control") || "").includes("must-revalidate")
    && (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
}

{
  resetLastGood();
  mode = "down";
  const res = await run(SITE + "/afula");
  const html = await res.text();
  check("כשל מסד: 503", res.status === 503);
  check("כשל מסד: בלי noindex", !/noindex/.test(html));
  check("כשל מסד: canonical", html.includes('rel="canonical" href="https://shuknadlan.co.il/afula"'));
  check("כשל מסד: no-store ו-Retry-After", res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && res.headers.get("Retry-After") === "60");
}

{
  resetLastGood();
  mode = "empty";
  const res = await run(SITE + "/afula");
  const html = await res.text();
  check("רשימה ריקה: 200 בלי noindex", res.status === 200 && !/noindex/.test(html) && html.includes("אין כרגע מודעות פעילות"));
}

{
  resetLastGood();
  mode = "many";
  const phone = await run(SITE + "/afula", { "sec-ch-ua-mobile": "?1", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile" });
  const phoneHtml = await phone.text();
  const desk = await run(SITE + "/afula", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" });
  const deskHtml = await desk.text();
  check("טלפון וסורק: אותם 6 כרטיסים", (phoneHtml.match(/class="land-card"/g) || []).length === 6
    && (deskHtml.match(/class="land-card"/g) || []).length === 6);
  const css = readFileSync(new URL("../assets/city-hub.css", import.meta.url), "utf8");
  check("בטלפון מוסתרים כרטיסים 5 ו-6", css.includes("nth-child(n + 5)") && css.includes("display: none"));
  const blocks = css.split('סינון מהיר"] a');
  const afulaChip = (blocks[1] || "").split("}")[0];
  const marketChip = (blocks[2] || "").split("}")[0];
  check("עפולה: הצ'יפ נשבר כמו קודם", afulaChip.includes("white-space: normal")
    && afulaChip.includes("padding: 8px 6px")
    && !afulaChip.includes("nowrap"));
  check("שוק אחר: צ'יפ בשורה אחת בלי גלילה", marketChip.includes("white-space: nowrap")
    && css.includes("body.hub-page.hub-market .land-filters")
    && css.includes("flex-wrap: wrap")
    && css.includes("overflow-x: visible"));
}

{
  mode = "ok";
  const res = await run(SITE + "/afula/" + encodeURIComponent("דירות-למכירה"));
  const html = await res.text();
  check("קטגוריה לא נעצרת כאן", res.status === 200 && !html.includes('id="hubBody" data-ssr="1"') && !html.includes("מודעות אחרונות"));
  const brokers = await run(SITE + "/afula/" + encodeURIComponent("מתווכים"));
  const brokersHtml = await brokers.text();
  check("מתווכים לא נעצרים כאן", !brokersHtml.includes('id="hubBody" data-ssr="1"'));
}

{
  resetLastGood();
  mode = "ok";
  const res = await run(SITE + "/n/tiberias");
  const html = await res.text();
  const graph = graphOf(html);
  const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList") as { itemListElement?: { name: string; item: string }[] } | undefined;
  const api = (globalThis as unknown as { ShukCityHub: { forPath: (p: string) => { requests: () => { key: string; url?: string; body?: string }[] } | null } }).ShukCityHub;
  const specs = api.forPath("/n/tiberias")!.requests();
  check("טבריה: 200 ו-canonical", res.status === 200
    && html.includes('<link rel="canonical" href="https://shuknadlan.co.il/n/tiberias">')
    && !/noindex/.test(html));
  check("טבריה: H1 וכותרת מהשרת", html.includes('<h1 id="hubH1">נדל״ן בטבריה</h1>')
    && html.includes("<title>נדל״ן בטבריה: דירות למכירה ולהשכרה, שכונות ומחירי עסקאות | שוק נדל״ן</title>")
    && html.includes('data-ssr="1"'));
  check("טבריה: שם השוק במעטפת", html.includes('data-market-label>טבריה והכנרת<')
    && html.includes('window.SHUK_MARKET={"slug":"tiberias"}')
    && html.includes('data-market-default-only open hidden')
    && html.includes('href="/for-brokers"')
    && !html.includes('href="/agency-signup"'));
  const hub = (html.split('id="hubBody"')[1] || "").split("<!--/hub-->")[0];
  check("טבריה: קישורים לעיר, לא לעפולה", html.includes('href="/deals/tiberias"')
    && html.includes('href="/tiberias/דירות-למכירה"')
    && html.includes('href="/tiberias/מתווכים"')
    && html.includes("/n/tiberias/" + encodeURIComponent("מורדות-טבריה"))
    && html.includes("יועצי נדל״ן בטבריה")
    && !hub.includes("/afula/")
    && !html.includes("<title>נדל״ן בעפולה"));
  check("טבריה: JSON-LD", crumbs?.itemListElement?.[1]?.name === "טבריה"
    && crumbs?.itemListElement?.[1]?.item === SITE + "/n/tiberias"
    && crumbs?.itemListElement?.[0]?.item === SITE + "/tiberias");
  check("טבריה: הבית הוא דף השוק", html.includes('<a href="/tiberias" class="logo"')
    && html.includes('<a href="/tiberias" class="back-link"')
    && html.includes('<li><a href="/tiberias">דף הבית</a></li>')
    && html.includes('<a href="/tiberias" class="footer-logo"')
    && html.includes('href="/tiberias/דירות-למכירה"')
    && html.includes('href="/tiberias#allProps-rent"')
    && !html.includes('href="/#allProps-sale"')
    && !html.includes('href="/#allProps-rent"')
    && html.includes('og:image" content="https://shuknadlan.co.il/assets/og-tiberias.png"')
    && html.includes('<body class="land-page hub-page hub-market">'));
  const statsApi = (globalThis as unknown as {
    ShukCityHub: { forPath: (p: string) => { statsText: (d: Record<string, unknown>) => string } };
  }).ShukCityHub;
  const one = { counted: true, total: 1, agencyCounted: true, agencyTotal: 1, hoods: [{}] };
  const many = { counted: true, total: 9, agencyCounted: true, agencyTotal: 2, hoods: [{}, {}] };
  check("ספירה: יחיד ורבים", statsApi.forPath("/n/tiberias").statsText(one) === "מודעה אחת · משרד אחד · שכונה אחת"
    && statsApi.forPath("/afula").statsText(many) === "9 מודעות · 2 משרדים · 2 שכונות");
  check("טבריה: שאילתות של העיר", specs.some((s) => s.key === "deals" && s.body === '{"p_slug":"tiberias"}')
    && specs.some((s) => s.key === "listings" && (s.url || "").includes(encodeURIComponent("טבריה")))
    && !specs.some((s) => s.key === "guides"));
  check("טבריה: מטמון הצלחה", (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600")
    && (res.headers.get("Cache-Control") || "").includes("must-revalidate"));
  check("/tiberias אינו דף העיר", api.forPath("/tiberias") === null && api.forPath("/n/afula") === null);
}

{
  resetLastGood();
  mode = "down";
  const res = await run(SITE + "/n/tiberias");
  const html = await res.text();
  check("טבריה, כשל מסד: 503 בלי noindex", res.status === 503 && !/noindex/.test(html));
  check("טבריה, כשל מסד: canonical ו-no-store", html.includes('rel="canonical" href="https://shuknadlan.co.il/n/tiberias"')
    && html.includes('<h1 id="hubH1">נדל״ן בטבריה</h1>')
    && res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && res.headers.get("Retry-After") === "60");
}

{
  resetLastGood();
  const AFULA_ID = "c2a8426f-7bac-4c48-bcb5-53a5ca06f001";
  const TIB_ID = "7214fb88-79d7-4391-94ee-3b797b535ea3";
  const offices = [
    { id: "a", slug: "afula-only", name: "רק עפולה", city_id: AFULA_ID, service_markets: [] as string[], logo_url: IMG },
    { id: "t", slug: "tiberias-only", name: "רק טבריה", city_id: TIB_ID, service_markets: [] as string[], logo_url: IMG },
    { id: "b", slug: "both-areas", name: "שני האזורים", city_id: AFULA_ID, service_markets: ["tiberias"], logo_url: IMG },
  ];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    const json = (body: unknown, range: string) => new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json", "content-range": range },
    });
    if (u.includes("market_cities_public") && u.includes("market_slug=eq.tiberias")) return json([{ city_id: TIB_ID }], "0-0/1");
    if (u.includes("market_cities_public")) return json([{ city_id: AFULA_ID }], "0-0/1");
    if (u.includes("agency_members_public")) return json([{ agency_id: "b", service_markets: ["tiberias"] }], "0-0/1");
    if (u.includes("/agencies?")) return json(offices, "0-2/3");
    const got = bodyFor(u);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (got.range) headers["content-range"] = got.range;
    return new Response(JSON.stringify(got.body), { status: got.status, headers });
  }) as typeof fetch;
  const ctx = { next: async () => new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }) } as never;
  const afulaHtml = await (await handler(new Request(SITE + "/afula"), ctx)).text();
  const tiberiasHtml = await (await handler(new Request(SITE + "/n/tiberias"), ctx)).text();
  const afulaHub = (afulaHtml.split('id="hubBody"')[1] || "").split("<!--/hub-->")[0];
  const tiberiasHub = (tiberiasHtml.split('id="hubBody"')[1] || "").split("<!--/hub-->")[0];
  check("עפולה: משרדי העמק, לא משרד שיושב רק בטבריה", afulaHub.includes("/agency?slug=afula-only")
    && afulaHub.includes("/agency?slug=both-areas")
    && !afulaHub.includes("/agency?slug=tiberias-only")
    && afulaHub.includes('href="/afula/מתווכים"')
    && afulaHub.includes("יועצי נדל״ן שפועלים בעפולה והעמק"));
  check("טבריה: משרדי הכנרת, לא משרד שיושב רק בעפולה", tiberiasHub.includes("/agency?slug=tiberias-only")
    && tiberiasHub.includes("/agency?slug=both-areas")
    && !tiberiasHub.includes("/agency?slug=afula-only")
    && tiberiasHub.includes('href="/tiberias/מתווכים"')
    && tiberiasHub.includes("יועצי נדל״ן שפועלים בטבריה והכנרת")
    && !tiberiasHub.includes("/afula/מתווכים"));
  const saved = (globalThis as unknown as { ShukBrokerAreas?: unknown }).ShukBrokerAreas;
  delete (globalThis as unknown as { ShukBrokerAreas?: unknown }).ShukBrokerAreas;
  const hub = (globalThis as unknown as { ShukCityHub: { forPath: (p: string) => { model: (raw: unknown) => { agencies: { slug: string }[] | null } } } }).ShukCityHub.forPath("/afula")!;
  const filtered = hub.model({
    listings: { rows: [{ id: "p" }], counted: true, total: 1 },
    agencies: {
      rows: [
        { id: "1", slug: "in-city", city_id: AFULA_ID },
        { id: "2", slug: "other-city", city_id: "other" },
      ],
      counted: true,
      total: 2,
    },
    members: { rows: [] },
    cities: { rows: [{ city_id: AFULA_ID }] },
  });
  (globalThis as unknown as { ShukBrokerAreas?: unknown }).ShukBrokerAreas = saved;
  const slugs = (filtered.agencies || []).map((row) => row.slug);
  check("בלי מודול האזורים נשארת עיר השוק", slugs.join(",") === "in-city");
}

{
  resetLastGood();
  const markets = (globalThis as unknown as {
    ShukMarkets: { bySlug: (slug: string) => { live: boolean } };
    ShukCityHub: { forPath: (p: string) => unknown };
  });
  const tib = markets.ShukMarkets.bySlug("tiberias");
  const was = tib.live;
  tib.live = false;
  mode = "ok";
  const res = await run(SITE + "/n/tiberias");
  const html = await res.text();
  check("שוק שאינו חי: 404", res.status === 404
    && /noindex/.test(html)
    && !html.includes('data-ssr="1"')
    && res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && !res.headers.get("Retry-After"));
  check("שוק שאינו חי: forPath ריק, עפולה נשארת", markets.ShukCityHub.forPath("/n/tiberias") === null
    && markets.ShukCityHub.forPath("/afula") !== null);
  tib.live = was;
}

{
  resetLastGood();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u.includes("agency_members_public")) return new Response("no", { status: 500 });
    const got = bodyFor(u);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (got.range) headers["content-range"] = got.range;
    return new Response(JSON.stringify(got.body), { status: got.status, headers });
  }) as typeof fetch;
  const ctx = { next: async () => new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }) } as never;
  const res = await handler(new Request(SITE + "/afula"), ctx);
  const html = await res.text();
  check("כשל בהצהרות בדף העיר: 200 בלי שמירה", res.status === 200 && !/noindex/.test(html)
    && html.includes('data-ssr="1"')
    && res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && !(res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
}

{
  /* הסדר של דף הבית: מודעה עם תמונה לפני מודעה בלי, ובתוך כל קבוצה סדר השאילתה (החדש קודם) */
  const hub = (globalThis as unknown as { ShukCityHub: { forPath: (p: string) => { model: (raw: unknown) => { rows: { id: string }[] }; requests: () => { key: string; url?: string }[] } } }).ShukCityHub.forPath("/afula")!;
  const m = hub.model({
    listings: { rows: [{ id: "a", images: [] }, { id: "b", images: [IMG] }, { id: "c", images: null }, { id: "d", images: [IMG] }], counted: true, total: 4 },
    members: { rows: [] },
  });
  check("דף העיר: מודעה עם תמונה ראשונה, והחדש בתוך כל קבוצה", m.rows.map((r) => r.id).join(",") === "b,d,a,c", m.rows.map((r) => r.id).join(","));
}

if (failed) {
  console.log(`\n✗ ${failed} כשלו`);
  process.exit(1);
}
console.log("\n✓ דף העיר /afula");
