/* ============================================================================
   הבדיקה של netlify/edge-functions/silo-page.ts
   ----------------------------------------------------------------------------
   מריצה את הפונקציה על silo.html, ומוודאת:

     · יש מודעות → כותרת, H1, כרטיסים, קישורים, data-ssr, JSON-LD ו-canonical
       מהכתובת.
     · המסד נכשל → 503, canonical בכל זאת, בלי noindex, no-store ו-Retry-After.
     · מערך ריק → 200 ו-noindex, לא 503.
     · כתובת שאינה אחד משלושת הדפים → 404 ו-noindex, בלי קריאה למסד.
     · כותרת עם </script> אינה סוגרת תגית; תמונה מכתובת זרה אינה נכנסת.
     · WebPage, BreadcrumbList ו-ItemList נפרסים.
     · חיפה: אותה תבנית, שאילתה לפי העיר, וקישורים לחיפה. השוק אינו
       live, ולכן הדף מלא ועם noindex ו-X-Robots-Tag.

   הרצה:

       node --experimental-strip-types scripts/silo_page_test.ts
   ========================================================================== */

import { readFileSync } from "node:fs";
import handler from "../netlify/edge-functions/silo-page.ts";
import { resetLastGood } from "../netlify/edge-functions/lib/last-good.ts";

const PAGE = readFileSync(new URL("../silo.html", import.meta.url), "utf8");
const SITE = "https://shuknadlan.co.il";
const PATH = "/afula/" + encodeURIComponent("בתים-פרטיים");
const CANON = SITE + "/afula/בתים-פרטיים";

const context = () =>
  ({
    next: async () => new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  }) as never;

const RECENT = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const ROWS = [
  {
    id: "p1",
    title: "קוטג' </script><b>x",
    property_type: "בית פרטי/קוטג'",
    deal_type: "sale",
    price: 2500000,
    rooms: 5,
    size_sqm: 180,
    city: "עפולה",
    features: ["price_dropped"],
    neighborhoods: { name: "גבעת המורה" },
    created_at: "2020-01-01T00:00:00.000Z",
    updated_at: RECENT,
    images: ["https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/a.jpg"],
  },
  {
    id: "p2",
    title: "בית",
    property_type: "בית פרטי/קוטג'",
    deal_type: "sale",
    price: 1800000,
    rooms: 4,
    size_sqm: 140,
    city: "עפולה",
    created_at: RECENT,
    updated_at: RECENT,
    images: ["https://evil.example/x.jpg"],
  },
];

let calls = 0;
let urls: string[] = [];
async function run(url: string, status: number, body: unknown, page = PAGE): Promise<Response> {
  calls = 0;
  urls = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls++;
    urls.push(String(input));
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const ctx = {
    next: async () => new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } }),
  } as never;
  return await handler(new Request(url), ctx);
}

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log((ok ? "✓ " : "✗ ") + name + (ok ? "" : "  " + detail));
}

function ldBlocks(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    out.push(JSON.parse(m[1]));
  }
  return out;
}

{
  const res = await run(SITE + PATH, 200, ROWS);
  const html = await res.text();
  const blocks = ldBlocks(html);
  const types = blocks.map((b) => b["@type"]);
  const crumbs = blocks.find((b) => b["@type"] === "BreadcrumbList") as { itemListElement: { position: number; name: string; item: string }[] } | undefined;
  const list = blocks.find((b) => b["@type"] === "ItemList") as { numberOfItems: number; itemListElement: { position: number; url: string }[] } | undefined;
  const web = blocks.find((b) => b["@type"] === "CollectionPage") as { url?: string; name?: string; inLanguage?: string; about?: { "@type"?: string; name?: string } } | undefined;
  check("200", res.status === 200);
  check("עפולה: city=eq ומסוג אחד", urls.some((u) => u.includes("/properties?")
    && u.includes("city=eq." + encodeURIComponent("עפולה"))
    && u.includes("property_type=eq." + encodeURIComponent("בית פרטי/קוטג'"))
    && !u.includes("city=in.")));
  check("כותרת", html.includes("<title>בית פרטי למכירה בעפולה | שוק נדל״ן</title>"));
  check("H1", html.includes("<h1 id=\"siloH1\">בית פרטי למכירה בעפולה</h1>"));
  check("ממולא", html.includes('data-ssr="1"') && html.includes("מודעות פעילות"));
  check("canonical מהכתובת", html.includes(`<link rel="canonical" href="${CANON}">`));
  check("קישורי אזור", html.includes('href="/deals/afula"') && html.includes('href="/prices"') && html.includes('href="/"'));
  check("שכונה", html.includes("/n/afula/" + encodeURIComponent("גבעת-המורה")));
  check("תמונה זרה בחוץ", !html.includes("evil.example"));
  check("script לא נשבר", !html.includes("</script><b>"));
  check("מקום לתמונה", html.includes('width="320"') && html.includes('height="200"'));
  check("שלושה סוגים", types.includes("CollectionPage") && types.includes("BreadcrumbList") && types.includes("ItemList"), types.join(","));
  check("CollectionPage.url", web?.url === SITE + "/afula/" + encodeURIComponent("בתים-פרטיים")
    && web?.name === "בית פרטי למכירה בעפולה | שוק נדל״ן"
    && web?.inLanguage === "he-IL"
    && web?.about?.["@type"] === "City" && web?.about?.name === "עפולה");
  check("פירורי לחם", !!crumbs && crumbs.itemListElement.length === 3
    && crumbs.itemListElement.every((x, i) => x.position === i + 1 && !!x.item && !!x.name));
  check("ItemList", !!list && list.numberOfItems === 2 && list.itemListElement[0].position === 1
    && list.itemListElement[0].url === SITE + "/property?id=p1");
  check("מטמון", (res.headers.get("Cache-Control") || "").includes("must-revalidate")
    && (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
  const faq = blocks.find((b) => b["@type"] === "FAQPage") as { mainEntity?: unknown[] } | undefined;
  const houseQa = (faq?.mainEntity || []) as { name: string; acceptedAnswer: { text: string } }[];
  const houseBy = "המודעות מתפרסמות על ידי יועצי נדל״ן ומשרדים.";
  const faqP = (text: string) => "<p>" + text.replace(/'/g, "&#39;") + "</p>";
  const faqSum = (text: string) => "<summary>" + text.replace(/'/g, "&#39;") + "</summary>";
  const houseNames = [
    "מה נכלל בבית פרטי למכירה בעפולה?",
    "יש הבדל בין בית פרטי, בית קרקע וקוטג'?",
    "מאיפה המודעות בעמוד הזה?",
    "איפה רואים את המחיר ואת כל הפרטים?",
    "איפה רואים עסקאות ומחירי דירות?",
    "מה עושים אם אין כרגע מודעות?",
  ];
  check("FAQ", types.includes("FAQPage") && houseQa.length === houseNames.length
    && (html.match(/<details><summary>/g) || []).length === houseNames.length
    && houseQa.every((q, i) => q.name === houseNames[i] && html.includes(faqSum(q.name))));
  check("בית: יועצי נדל״ן ב-FAQ וב-JSON-LD", !!houseQa[0] && houseQa[0].acceptedAnswer.text.endsWith(houseBy)
    && html.includes(faqP(houseQa[0].acceptedAnswer.text))
    && !html.includes("בלי תיווך")
    && !houseQa.some((q) => q.name.includes("בלי תיווך"))
    && html.includes("שיועצי נדל״ן ומשרדים מפרסמים באתר"));
  check("פירור גלוי", html.includes('aria-label="נתיב ניווט"') && html.includes(">דף הבית</a>") && html.includes(">עפולה</a>") && html.includes('aria-current="page"'));
  check("פירור עפולה לדף העיר", html.includes('href="/afula" id="landCityCrumb">עפולה</a>')
    && crumbs?.itemListElement[0]?.name === "דף הבית"
    && crumbs?.itemListElement[1]?.name === "עפולה"
    && crumbs?.itemListElement[1]?.item === SITE + "/afula");
  check("התראה", html.includes("קבלו התראה") && html.includes("data-land-alert"));
  const houseFilters = (html.split('aria-label="סינון מהיר"')[1] || "").split("</nav>")[0];
  const saleChip = (houseFilters.match(/<a href="\/afula\/דירות-למכירה"[^>]*>/) || [""])[0];
  check("בתים: צ'יפ לקנייה בלי aria-current", saleChip.includes('href="/afula/דירות-למכירה"') && !saleChip.includes("aria-current"));
  check("בתים: התראה נשארת על לקנייה", html.includes('class="active" data-buy-deal="sale"') && !html.includes('class="active" data-buy-deal="rent"'));
  check("בלי שמירה", !html.includes("land-save") && !html.includes("שמור נכס"));
  check("תג ירד מחיר", html.includes('class="land-badge">ירד מחיר'));
  check("תג חדש", html.includes('class="land-badge">חדש'));
  check("מחיר ב-bdi", html.includes("<bdi>₪2,500,000</bdi>") && html.includes("מחיר חציוני"));
  check("רווח בחדרים", html.includes("<bdi>3</bdi><span>חדרים</span>"));
  const hero0 = (html.split('id="landHeroBg"')[1] || "").split("land-hero-overlay")[0];
  check("גיבור הוא תמונת הבית", hero0.includes("hero-house-800.webp") && hero0.includes("hero-house-1600.webp 1600w") && hero0.includes('sizes="100vw"') && hero0.includes('fetchpriority="high"') && !hero0.includes("property-images/") && !hero0.includes("hero-valley"));
  check("שכונה בכרטיס", html.includes("גבעת המורה"));
  check("עפולה עילית", html.includes("עפולה עילית") && html.includes('href="/n/afula/עפולה-עלית"'));
  check("preload לפי הסוג", html.includes('href="assets/hero-house-800.webp" media="(max-width: 759px)"')
    && html.includes('href="assets/hero-house-1600.webp" media="(min-width: 760px)"')
    && !html.includes("hero-valley"));
  check("og לפי הסוג", html.includes('property="og:image" content="https://shuknadlan.co.il/assets/hero-house-1600.webp"')
    && html.includes('property="og:image:width" content="1600"'));
  check("H1 לא הוכפל", html.split("<h1").length === 2);
}

{
  const newer = {
    id: "p-new",
    title: "בית חדש",
    property_type: "בית פרטי/קוטג'",
    deal_type: "sale",
    price: 2100000,
    rooms: 5,
    size_sqm: 160,
    city: "עפולה",
    created_at: new Date().toISOString(),
    images: ["https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/new-house.jpg"],
  };
  const res = await run(SITE + PATH, 200, [ROWS[0], newer]);
  const html = await res.text();
  const hero = (html.split('id="landHeroBg"')[1] || "").split("land-hero-overlay")[0];
  check("גיבור לא לוקח תמונת מודעה", hero.includes("hero-house-800.webp") && !hero.includes("new-house.jpg") && !hero.includes("property-images/a.jpg"));
}

resetLastGood();
{
  const res = await run(SITE + PATH, 500, { message: "no" });
  const html = await res.text();
  check("כשל הוא 503", res.status === 503 && calls === 1);
  check("בלי noindex על כשל", !/noindex/.test(html));
  check("canonical נשאר", html.includes(`<link rel="canonical" href="${CANON}">`));
  check("no-store", res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store");
  check("Retry-After", res.headers.get("Retry-After") === "60");
}
{
  resetLastGood();
  const good = await run(SITE + PATH, 200, ROWS);
  const goodHtml = await good.text();
  const bad = await run(SITE + PATH, 500, { message: "no" });
  const badHtml = await bad.text();
  check("אחרי הצלחה, כשל מגיש את אותו דף", bad.status === 200 && badHtml === goodHtml && goodHtml.includes("data-ssr"));
  check("העותק בלי Retry-After", !bad.headers.get("Retry-After") && !/noindex/.test(badHtml));
  check("עותק חירום בלי מטמון CDN", bad.headers.get("Cache-Control") === "no-store"
    && bad.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && !(bad.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
}

{
  const res = await run(SITE + PATH, 200, []);
  const html = await res.text();
  check("רשימה ריקה היא 200", res.status === 200);
  check("noindex רק כשריק", /noindex/.test(html));
  check("ריק בלי Retry-After", res.headers.get("Retry-After") == null);
  check("ריק אינו נשמר", res.headers.get("Cache-Control") === "no-store");
  check("ריק עם התראה במקום גריד", html.includes("אין כרגע מודעות פעילות") && html.includes("data-land-alert") && !html.includes('class="land-grid"'));
}

{
  const res = await run(SITE + "/silo", 200, ROWS);
  const html = await res.text();
  check("נתיב בלי סוג הוא 404", res.status === 404 && calls === 0);
  check("404 עם noindex", /noindex/.test(html));
  check("404 בלי Retry-After", res.headers.get("Retry-After") == null);
}

{
  const marker = "<!--other-page-->";
  const res = await run(SITE + "/afula/" + encodeURIComponent("מתווכים"), 200, ROWS, marker);
  const html = await res.text();
  check("נתיב /afula אחר עובר הלאה, בלי 404 ובלי noindex", res.status === 200 && html.includes(marker) && !/noindex/.test(html) && calls === 0
    && res.headers.get("Netlify-CDN-Cache-Control") == null
    && res.headers.get("Cache-Control") == null);
}

{
  const res = await run(SITE + "/afula/" + encodeURIComponent("דירות-גן"), 200, ROWS);
  const html = await res.text();
  const gardenFaq = ldBlocks(html).find((b) => b["@type"] === "FAQPage") as { mainEntity?: { acceptedAnswer: { text: string } }[] } | undefined;
  const gardenA = "דירת גן היא דירה עם גינה פרטית, בדרך כלל בקומת קרקע. בעמוד הזה מופיעות דירות גן פעילות למכירה בעפולה, מיועצי נדל״ן ומשרדים.";
  check("דירות גן", res.status === 200 && html.includes("דירות גן למכירה בעפולה")
    && html.includes("<title>דירות גן למכירה בעפולה | שוק נדל״ן</title>")
    && html.includes("hero-garden-800.webp")
    && html.includes('href="https://shuknadlan.co.il/afula/דירות-גן"'));
  check("דירות גן: יועצי נדל״ן ב-FAQ וב-JSON-LD", gardenFaq?.mainEntity?.[0]?.acceptedAnswer.text === gardenA
    && html.includes("<p>" + gardenA + "</p>"));
}

{
  const res = await run(SITE + "/afula/" + encodeURIComponent("דירות-3-חדרים"), 200, ROWS);
  const html = await res.text();
  const filters = (html.split('aria-label="סינון מהיר"')[1] || "").split("</nav>")[0];
  check("בלי צ'יפ 3 חדרים", !filters.includes("<bdi>3</bdi>"));
  check("גיבור דירות", html.includes("hero-apt-800.webp"));
  check("שכונה במקום הצ'יפ", filters.includes("/n/afula/" + encodeURIComponent("מרכז-העיר")));
  const sharedFaq = ldBlocks(html).find((b) => b["@type"] === "FAQPage") as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] } | undefined;
  const priceQ = "איפה רואים את המחיר ואת כל הפרטים?";
  const priceA = "בדף של כל נכס מופיעים המחיר שפורסם והמפרט המלא. אם אין מחיר במודעה, אפשר לפנות דרך האתר ולשאול.";
  const sourceA = "אלה נכסים למכירה בעפולה שיועצי נדל״ן ומשרדים מפרסמים באתר.";
  check("FAQ משותף: טקסט ו-JSON-LD", sharedFaq?.mainEntity?.[0]?.acceptedAnswer.text === sourceA
    && sharedFaq.mainEntity[1]?.name === priceQ
    && sharedFaq.mainEntity[1].acceptedAnswer.text === priceA
    && html.includes("<summary>מאיפה המודעות בעמוד הזה?</summary><p>" + sourceA + "</p>")
    && html.includes("<summary>" + priceQ + "</summary><p>" + priceA + "</p>")
    && !html.includes("האם המחיר שמופיע הוא המחיר הסופי?"));
  check("3 חדרים: צ'יפ 4 ו-5 אל דף הנחיתה", filters.includes('href="/afula/דירות-4-חדרים"')
    && filters.includes('href="/afula/דירות-5-חדרים"')
    && !filters.includes("rooms=4") && !filters.includes("rooms=5"));
  check("3 חדרים: קישור בולט לכל הדירות למכירה", html.includes('<p class="land-parent"><a href="/afula/דירות-למכירה">כל הדירות למכירה בעפולה</a></p>')
    && html.includes("<title>דירות 3 חדרים למכירה בעפולה | שוק נדל״ן</title>")
    && !html.includes("<title>דירות למכירה בעפולה"));
  const roomSaleChip = (filters.match(/<a href="\/afula\/דירות-למכירה"[^>]*>/) || [""])[0];
  check("3 חדרים: צ'יפ לקנייה בלי aria-current", roomSaleChip.includes('href="/afula/דירות-למכירה"') && !roomSaleChip.includes("aria-current"));
  check("3 חדרים נשאר שוויון", urls.some((u) => u.includes("/properties?") && u.includes("rooms=eq.3") && !u.includes("rooms=gte.")));
}

{
  const DESC4 = "דירות 4 חדרים למכירה בעפולה מיועצי הנדל״ן ומשרדים באזור: מחיר, גודל, קומה ותמונות, ופנייה ישירה למשווק.";
  const DESC5 = "דירות 5 חדרים ומעלה למכירה בעפולה מיועצי הנדל״ן ומשרדים באזור: מחיר, גודל, קומה ותמונות, ופנייה ישירה למשווק.";
  const row4 = { ...ROWS[0], id: "r4", title: "דירה", property_type: "דירה", rooms: 4, price: 980000 };
  for (const [n, desc] of [[4, DESC4], [5, DESC5]] as [number, string][]) {
    const heading = n === 5 ? "דירות 5 חדרים ומעלה למכירה בעפולה" : `דירות ${n} חדרים למכירה בעפולה`;
    const crumb = n === 5 ? "דירות 5 חדרים ומעלה" : `דירות ${n} חדרים`;
    const path = "/afula/" + encodeURIComponent(`דירות-${n}-חדרים`);
    const canon = `${SITE}/afula/דירות-${n}-חדרים`;
    const res = await run(SITE + path, 200, [{ ...row4, id: "r" + n, rooms: n }]);
    const html = await res.text();
    const blocks = ldBlocks(html);
    const graph = blocks.find((b) => Array.isArray(b["@graph"])) as { "@graph": Record<string, unknown>[] } | undefined;
    const gtypes = (graph?.["@graph"] || []).map((b) => b["@type"]);
    const pageLd = (graph?.["@graph"] || []).find((b) => b["@type"] === "CollectionPage") as { url?: string; name?: string; description?: string; inLanguage?: string; about?: { "@type"?: string; name?: string } } | undefined;
    const crumbs = (graph?.["@graph"] || []).find((b) => b["@type"] === "BreadcrumbList") as { itemListElement?: { name: string; item: string }[] } | undefined;
    const visible = (html.split('class="land-crumbs"')[1] || "").split("</ol>")[0];
    check(`${n} חדרים: כותרת, H1 ותיאור`, res.status === 200
      && html.includes(`<title>${heading} | שוק נדל״ן</title>`)
      && html.includes(`<h1 id="siloH1">${heading}</h1>`)
      && html.includes(`content="${desc}"`)
      && !html.includes("noindex"));
    check(`${n} חדרים: canonical עצמי`, html.includes(`<link rel="canonical" href="${canon}">`));
    check(`${n} חדרים: CollectionPage`, gtypes.join(",") === "CollectionPage,BreadcrumbList,FAQPage"
      && blocks.some((b) => b["@type"] === "ItemList")
      && !blocks.some((b) => b["@type"] === "WebPage")
      && pageLd?.url === SITE + "/afula/" + encodeURIComponent(`דירות-${n}-חדרים`)
      && pageLd?.name === heading + " | שוק נדל״ן" && pageLd?.description === desc
      && pageLd?.inLanguage === "he-IL"
      && pageLd?.about?.["@type"] === "City" && pageLd?.about?.name === "עפולה");
    check(`${n} חדרים: פירורים`, crumbs?.itemListElement?.[0]?.name === "דף הבית"
      && crumbs?.itemListElement?.[0]?.item === SITE + "/"
      && crumbs?.itemListElement?.[1]?.name === "דירות למכירה בעפולה"
      && crumbs?.itemListElement?.[1]?.item === SITE + "/afula/דירות-למכירה"
      && crumbs?.itemListElement?.[2]?.name === crumb
      && crumbs?.itemListElement?.[2]?.item === SITE + "/afula/" + encodeURIComponent(`דירות-${n}-חדרים`)
      && visible.includes('href="/"')
      && visible.includes('href="/afula/דירות-למכירה" id="landCityCrumb">דירות למכירה בעפולה')
      && visible.includes(`<span id="siloCrumb">${crumb}</span>`));
    const roomQuery = n === 5
      ? (u: string) => u.includes("rooms=gte.5") && !u.includes("rooms=eq.") && !u.includes("rooms=lt.")
      : (u: string) => u.includes("rooms=gte.4") && u.includes("rooms=lt.5") && !u.includes("rooms=eq.");
    check(`${n} חדרים: שאילתה לפי חדרים`, urls.some((u) => u.includes("/properties?")
      && roomQuery(u)
      && u.includes("city=eq." + encodeURIComponent("עפולה"))
      && u.includes("deal_type=eq.sale")));
    const shown = [
      (html.match(/<title>[^<]*<\/title>/) || [""])[0],
      (html.match(/<meta name="description" content="[^"]*"/) || [""])[0],
      (html.match(/<meta property="og:title" content="[^"]*"/) || [""])[0],
      (html.match(/<meta property="og:description" content="[^"]*"/) || [""])[0],
      (html.match(/<h1 id="siloH1">[\s\S]*?<\/h1>/) || [""])[0],
      (html.match(/<p class="land-benefit"[\s\S]*?<\/p>/) || [""])[0],
      visible,
      (html.split('id="siloBody"')[1] || "").split("<!--/silo-->")[0],
    ].join("\n");
    check(`${n} חדרים: בלי מקף ארוך ובלי שם`, !/[—–]/.test(shown)
      && !shown.includes("תומר") && !shown.includes("3134355")
      && html.includes(`property="og:title" content="${heading} | שוק נדל״ן"`));
    const other = n === 4 ? 5 : 3;
    const filters = (html.split('aria-label="סינון מהיר"')[1] || "").split("</nav>")[0];
    check(`${n} חדרים: בלי צ'יפ עצמי, עם אח`, !filters.includes(`<bdi>${n}</bdi>`)
      && filters.includes(`/afula/דירות-${other}-חדרים`)
      && filters.includes("/n/afula/" + encodeURIComponent("מרכז-העיר")));
    if (n === 5) {
      check("5 חדרים: קישור בולט לכל הדירות למכירה", html.includes('<p class="land-parent"><a href="/afula/דירות-למכירה">כל הדירות למכירה בעפולה</a></p>')
        && html.includes("<title>דירות 5 חדרים ומעלה למכירה בעפולה | שוק נדל״ן</title>")
        && !html.includes("<title>דירות למכירה בעפולה"));
    }
    if (n === 4) {
      check("4 חדרים: בלי קישור הקטגוריה של 3 ו-5", !html.includes("כל הדירות למכירה בעפולה"));
    }
  }
}

{
  const HAIFA = SITE + "/haifa/" + encodeURIComponent("בתים-פרטיים");
  const rows = ROWS.map((r) => ({ ...r, city: "חיפה", neighborhoods: { name: "נווה שאנן" } }));
  const res = await run(HAIFA, 200, rows);
  const html = await res.text();
  const blocks = ldBlocks(html);
  const crumbs = blocks.find((b) => b["@type"] === "BreadcrumbList") as { itemListElement: { name: string; item: string }[] } | undefined;
  check("חיפה: 200 וממולא", res.status === 200 && html.includes('data-ssr="1"') && html.includes("מודעות פעילות"));
  check("חיפה: כותרת ו-H1", html.includes("<title>בית פרטי למכירה בחיפה | שוק נדל״ן</title>")
    && html.includes('<h1 id="siloH1">בית פרטי למכירה בחיפה</h1>'));
  check("חיפה: canonical", html.includes('<link rel="canonical" href="https://shuknadlan.co.il/haifa/בתים-פרטיים">'));
  check("חיפה: השאילתה לפי העיר", urls.some((u) => u.includes("/properties?") && u.includes("city=eq." + encodeURIComponent("חיפה")))
    && !urls.some((u) => u.includes(encodeURIComponent("עפולה"))));
  check("חיפה: משרדים לפי שוק", urls.some((u) => u.includes("/agencies?") && u.includes("service_markets"))
    && urls.some((u) => u.includes("market_slug=eq.haifa"))
    && !urls.some((u) => u.includes("/agencies?") && u.includes("city_id=eq.")));
  check("חיפה: קישורים", html.includes('href="/deals/haifa"') && html.includes("/n/haifa/" + encodeURIComponent("נווה-שאנן"))
    && html.includes('href="/haifa/מתווכים"') && html.includes('href="/haifa/דירות-גן"') && html.includes('href="/haifa">חיפה והסביבה</a>'));
  check("חיפה: החיפוש של חיפה", html.includes('id="landSwitchList"') && html.includes('href="#lxResults"')
    && html.includes("נכסים פעילים")
    && !html.includes('id="landAll"') && !html.includes("לנכסים בעמוד")
    && !((html.split('id="siloBody"')[1] || "").split("<!--/silo-->")[0]).includes('href="/?'));
  check("חיפה: בלי עפולה בגוף", !(html.split('id="siloBody"')[1] || "").split("<!--/silo-->")[0].includes("עפולה"));
  check("חיפה: פירור גלוי", html.includes('<a href="/haifa" id="landCityCrumb">חיפה</a>'));
  check("חיפה: פירור ב-JSON-LD", crumbs?.itemListElement[1]?.name === "חיפה" && crumbs?.itemListElement[1]?.item === SITE + "/haifa");
  check("חיפה: רמז השוק", html.includes('<script>window.SHUK_MARKET={"slug":"haifa"};</script>'));
  check("חיפה: שוק לא חי - noindex", /<meta name="robots" content="noindex,follow">/.test(html)
    && res.headers.get("X-Robots-Tag") === "noindex, follow");
}

{
  const res = await run(SITE + PATH, 200, ROWS);
  const html = await res.text();
  check("עפולה: שוק חי - בלי noindex", !/noindex/.test(html) && res.headers.get("X-Robots-Tag") == null);
  check("עפולה: בלי רמז שוק", !html.includes("SHUK_MARKET"));
}

{
  const marker = "<!--other-page-->";
  const res = await run(SITE + "/haifa/" + encodeURIComponent("מתווכים"), 200, ROWS, marker);
  const html = await res.text();
  check("נתיב /haifa אחר עובר הלאה", res.status === 200 && html.includes(marker) && !/noindex/.test(html) && calls === 0);
}

{
  const URL_YAM = SITE + "/kiryat-yam/" + encodeURIComponent("דירות-3-חדרים");
  const rows = ROWS.map((r) => ({ ...r, city: "קריית ים", rooms: 3, neighborhoods: { name: "קריית ים ב'" } }));
  const res = await run(URL_YAM, 200, rows);
  const html = await res.text();
  const body = (html.split('id="siloBody"')[1] || "").split("<!--/silo-->")[0];
  const filters = (html.split('aria-label="סינון מהיר"')[1] || "").split("</nav>")[0];
  check("קריית ים: H1", html.includes('<h1 id="siloH1">דירות 3 חדרים למכירה בקריית ים</h1>'));
  check("קריית ים: השאילתה לפי העיר", urls.some((u) => u.includes("/properties?") && u.includes("city=eq." + encodeURIComponent("קריית ים"))));
  check("קריית ים: שכונה עם גרש בורחת", body.includes("קריית ים ב&#39;") && !body.includes("קריית ים ב'<"));
  check("קריית ים: צ'יפים של שכונות", filters.includes("/n/kiryat-yam/" + encodeURIComponent("קריית-ים-ב")));
  check("קריית ים: הקריות", html.includes('href="/krayot" id="landCityCrumb">קריית ים</a>') && html.includes('href="/deals/kiryat-yam"')
    && html.includes('<script>window.SHUK_MARKET={"slug":"krayot"};</script>'));
  check("קריית ים: noindex", /<meta name="robots" content="noindex,follow">/.test(html) && res.headers.get("X-Robots-Tag") === "noindex, follow");
}

{
  const EMEK = SITE + "/emek-yizrael/" + encodeURIComponent("בתים-ומגרשים");
  const CANON_E = SITE + "/emek-yizrael/%D7%91%D7%AA%D7%99%D7%9D-%D7%95%D7%9E%D7%92%D7%A8%D7%A9%D7%99%D7%9D";
  const H1 = "בתים ומגרשים למכירה ביישובי עמק יזרעאל";
  const DESC = "בתים פרטיים ומגרשים למכירה במושבים וביישובים שסביב עפולה, מיועצי הנדל״ן באתר, עם מחיר, גודל ומיקום.";
  const INTRO = "בעמוד הזה מרוכזים בתים פרטיים ומגרשים למכירה ביישובים שסביב עפולה, ביניהם היוגב, אומן וחבר. המודעות מתפרסמות על ידי יועצי נדל״ן ומשרדים שפועלים בעפולה ובעמק, ובכל אחת מופיעים המחיר, הגודל והתמונות כפי שפורסמו. דירות בעפולה עצמה מופיעות בדפים של העיר: בתים פרטיים, דירות גן ודירות 3 חדרים.";
  const FAQ: [string, string][] = [
    ["אילו יישובים כלולים בעמוד?", "היישובים שסביב עפולה שהאתר משייך לאזור עפולה והעמק, ביניהם היוגב, אומן, חבר, גן נר, כפר תבור, תל עדשים, בלפוריה, מרחביה, כפר גדעון, מגן שאול, נורית, גדיש, אביטל ואחוזת ברק. נכסים בעפולה עצמה מופיעים בדפים של העיר. באתר יש גם מדריך על היישוב גן נר, עם מידע על המיקום, הקהילה, החינוך והתחבורה לעפולה. מדריך נוסף מוקדש ליישוב אחוזת ברק, ומסביר מה כדאי לבדוק לפני קנייה."],
    ["מי מפרסם את הנכסים?", "יועצי נדל״ן ומשרדים שמפרסמים באתר. בדף של כל נכס מופיעים שם המשרד ופרטי הקשר שלו."],
    ["מה כדאי לבדוק לפני קניית מגרש או בית במושב?", "את ייעוד הקרקע וזכויות הבנייה, מול הוועדה המקומית לתכנון ובנייה, ואת תנאי הקבלה ליישוב, שבחלק מהיישובים כוללים הליך קבלה. הפרטים שפורסמו במודעה מופיעים בדף הנכס."],
    ["איפה רואים מחירי עסקאות ביישובים?", "בעמוד עסקאות הנדל״ן לפי יישוב, מתוך דיווחי רשות המסים. ביישוב עם פחות מ-5 עסקאות בשנה האחרונה האתר אינו מציג מחיר חציוני."],
    ["מה עושים אם אין כרגע נכס שמתאים לי?", "אפשר להשאיר התראה ולקבל עדכון כשעולה נכס מתאים באחד מיישובי העמק."],
  ];
  const rows = [
    {
      id: "plot-1",
      title: "מגרש <ב",
      property_type: "מגרש",
      deal_type: "sale",
      price: 900000,
      size_sqm: 500,
      city: "אומן",
      created_at: RECENT,
      updated_at: RECENT,
      images: ["https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/plot.jpg"],
    },
    {
      id: "house-1",
      title: "בית בהיוגב",
      property_type: "בית פרטי/קוטג'",
      deal_type: "sale",
      price: 2100000,
      rooms: 5,
      size_sqm: 160,
      city: "היוגב",
      created_at: RECENT,
      updated_at: RECENT,
      images: [],
    },
  ];
  const res = await run(EMEK, 200, rows);
  const html = await res.text();
  const blocks = ldBlocks(html);
  const graph = blocks.find((b) => Array.isArray(b["@graph"])) as { "@graph": Record<string, unknown>[] } | undefined;
  const gtypes = (graph?.["@graph"] || []).map((b) => b["@type"]);
  const faq = (graph?.["@graph"] || []).find((b) => b["@type"] === "FAQPage") as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] } | undefined;
  const list = blocks.find((b) => b["@type"] === "ItemList") as { numberOfItems?: number } | undefined;
  const props = urls.filter((u) => u.includes("/properties?"));
  check("עמק: 200 ובלי noindex", res.status === 200 && !/noindex/.test(html) && res.headers.get("X-Robots-Tag") == null);
  check("עמק: כותרת, תיאור ו-H1", html.includes(`<title>${H1} | שוק נדל״ן</title>`)
    && html.includes(`content="${DESC}"`)
    && html.includes(`<h1 id="siloH1">${H1}</h1>`));
  const ganHref = "/article?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%92%D7%9F-%D7%A0%D7%A8-%D7%91%D7%92%D7%9C%D7%91%D7%95%D7%A2-%D7%99%D7%99%D7%A9%D7%95%D7%91-%D7%A7%D7%94%D7%99%D7%9C%D7%AA%D7%99-%D7%91%D7%A9%D7%99%D7%A4%D7%95%D7%9C%D7%99-%D7%94%D7%94%D7%A8-%D7%A2%D7%A9%D7%A8-%D7%93%D7%A7%D7%95%D7%AA-%D7%9E%D7%A2%D7%A4%D7%95%D7%9C%D7%94";
  const ahuzatHref = "/article?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%90%D7%97%D7%95%D7%96%D7%AA-%D7%91%D7%A8%D7%A7-%D7%91%D7%A2%D7%9E%D7%A7-%D7%99%D7%96%D7%A8%D7%A2%D7%90%D7%9C-%D7%99%D7%99%D7%A9%D7%95%D7%91-%D7%A7%D7%94%D7%99%D7%9C%D7%AA%D7%99-%D7%9C%D7%99%D7%93-%D7%A2%D7%A4%D7%95%D7%9C%D7%94-3b0af1";
  const emekFaqHtml = "היישובים שסביב עפולה שהאתר משייך לאזור עפולה והעמק, ביניהם היוגב, אומן, חבר, גן נר, כפר תבור, תל עדשים, בלפוריה, מרחביה, כפר גדעון, מגן שאול, נורית, גדיש, אביטל ואחוזת ברק. נכסים בעפולה עצמה מופיעים בדפים של העיר. באתר יש גם מדריך על היישוב <a href=\"" + ganHref + "\">גן נר</a>, עם מידע על המיקום, הקהילה, החינוך והתחבורה לעפולה. מדריך נוסף מוקדש ליישוב <a href=\"" + ahuzatHref + "\">אחוזת ברק</a>, ומסביר מה כדאי לבדוק לפני קנייה.";
  const emekFaqBlock = html.match(/<details><summary>אילו יישובים כלולים בעמוד\?<\/summary><p>([\s\S]*?)<\/p><\/details>/);
  check("עמק: פתיח וחמש שאלות", html.includes(INTRO) && FAQ.every(([q]) => html.includes(q))
    && FAQ.slice(1).every(([, a]) => html.includes(a))
    && (html.match(/<details><summary>/g) || []).length === 5);
  check("עמק: מדריכי יישובים באזור", html.includes("מדריכי יישובים באזור")
    && html.includes(">מדריך גן נר</a>") && html.includes(">מדריך אחוזת ברק</a>"));
  check("עמק: קישורי המדריכים בתשובת היישובים", !!emekFaqBlock && emekFaqBlock[1] === emekFaqHtml
    && (html.match(new RegExp(ganHref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length === 2
    && (html.match(new RegExp(ahuzatHref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length === 2
    && !html.includes("[גן נר]") && !html.includes("[אחוזת ברק]"));
  check("עמק: תמונת הבתים הקיימת", html.includes("hero-house-800.webp") && html.includes("hero-house-1600.webp") && !html.includes("hero-emek"));
  check("עמק: canonical מקודד", html.includes(`<link rel="canonical" href="${CANON_E}">`));
  check("עמק: שאילתה על כמה יישובים", props.some((u) => u.includes("city=in.(")
    && u.includes(encodeURIComponent("אומן"))
    && u.includes(encodeURIComponent("היוגב"))
    && u.includes(encodeURIComponent("חבר"))
    && u.includes(encodeURIComponent("מרחביה (מושב)"))
    && u.includes("property_type=in.")
    && u.includes(encodeURIComponent("מגרש"))
    && u.includes(encodeURIComponent("בית פרטי/קוטג'").replace(/'/g, "%27"))));
  check("עמק: בלי עפולה ובלי שדה נחום בשאילתה", !props.some((u) => u.includes("city=eq." + encodeURIComponent("עפולה")) || u.includes(encodeURIComponent("שדה נחום"))));
  check("עמק: בלי שאילתת משרדים", !urls.some((u) => u.includes("/agencies?")));
  check("עמק: JSON-LD", gtypes.includes("CollectionPage") && gtypes.includes("BreadcrumbList") && gtypes.includes("FAQPage")
    && !gtypes.includes("ItemList") && list?.numberOfItems === 2 && blocks.filter((b) => b["@type"] === "WebPage").length === 0);
  const pageLd = (graph?.["@graph"] || []).find((b) => b["@type"] === "CollectionPage") as { url?: string; name?: string; description?: string; inLanguage?: string; isPartOf?: { "@id"?: string }; about?: { "@type"?: string; name?: string } } | undefined;
  const crumbs = (graph?.["@graph"] || []).find((b) => b["@type"] === "BreadcrumbList") as { itemListElement?: { name: string; item: string }[] } | undefined;
  check("עמק: כתובות ה-JSON-LD", pageLd?.url === CANON_E && pageLd?.name === H1 + " | שוק נדל״ן" && pageLd?.description === DESC
    && pageLd?.isPartOf?.["@id"] === SITE + "/#website" && pageLd?.about?.name === "עמק יזרעאל"
    && pageLd?.about?.["@type"] === "City" && pageLd?.inLanguage === "he-IL"
    && crumbs?.itemListElement?.[1]?.name === "עפולה והעמק" && crumbs?.itemListElement?.[1]?.item === SITE + "/"
    && crumbs?.itemListElement?.[2]?.name === H1 && crumbs?.itemListElement?.[2]?.item === CANON_E);
  check("עמק: FAQ ב-JSON-LD", JSON.stringify(faq?.mainEntity?.map((q) => [q.name, q.acceptedAnswer.text])) === JSON.stringify(FAQ)
    && !!faq?.mainEntity?.[0] && !/[<>\[\]]/.test(faq.mainEntity[0].acceptedAnswer.text)
    && emekFaqBlock?.[1].replace(/<[^>]+>/g, "") === faq.mainEntity[0].acceptedAnswer.text);
  check("עמק: בלי HTML ב-JSON", html.includes("\\u003c") && !html.includes("מגרש <ב"));
  check("עמק: קישורים לעפולה ולעסקאות", html.includes('href="/afula/בתים-פרטיים"') && html.includes('href="/afula/מתווכים"') && html.includes('href="/deals"')
    && !html.includes("/emek-yizrael/מתווכים"));
  check("עמק: בלי רמז שוק", !html.includes("SHUK_MARKET"));
}

{
  const marker = "<!--other-page-->";
  const res = await run(SITE + "/emek-yizrael/" + encodeURIComponent("מתווכים"), 200, ROWS, marker);
  const html = await res.text();
  check("עמק: אין דף מתווכים", res.status === 200 && html.includes(marker) && !/noindex/.test(html) && calls === 0);
}

{
  const NOF = SITE + "/nof-hagalil/" + encodeURIComponent("דירות-למכירה");
  const row = { ...ROWS[0], id: "nof-1", city: "נוף הגליל", property_type: "דירה", rooms: 4, neighborhoods: null };
  const res = await run(NOF, 200, [row]);
  const html = await res.text();
  const blocks = ldBlocks(html);
  const graph = blocks.find((b) => Array.isArray(b["@graph"])) as { "@graph": { "@type": string }[] } | undefined;
  check("נוף הגליל: 200 ו-noindex", res.status === 200
    && /<meta name="robots" content="noindex,follow">/.test(html)
    && res.headers.get("X-Robots-Tag") === "noindex, follow");
  check("נוף הגליל: כותרת", html.includes("<title>דירות למכירה בנוף הגליל | שוק נדל״ן</title>")
    && html.includes("1,020 עסקאות") && html.includes("hero-apt-800.webp"));
  check("נוף הגליל: שאילתה", urls.some((u) => u.includes("city=eq." + encodeURIComponent("נוף הגליל"))
    && u.includes("property_type=in.")
    && u.includes(encodeURIComponent("דירה"))
    && u.includes(encodeURIComponent("דירת גן"))));
  check("נוף הגליל: JSON-LD", (graph?.["@graph"] || []).map((b) => b["@type"]).join(",") === "CollectionPage,BreadcrumbList,FAQPage");
  check("נוף הגליל: רמז השוק", html.includes('<script>window.SHUK_MARKET={"slug":"nof-hagalil-migdal"};</script>'));
}

{
  const MIG = SITE + "/migdal-haemek/" + encodeURIComponent("דירות-למכירה");
  const row = { ...ROWS[1], id: "mig-1", city: "מגדל העמק", property_type: "דירה", rooms: 3 };
  const res = await run(MIG, 200, [row]);
  const html = await res.text();
  check("מגדל העמק: 200 ו-noindex", res.status === 200
    && /<meta name="robots" content="noindex,follow">/.test(html)
    && res.headers.get("X-Robots-Tag") === "noindex, follow"
    && html.includes("<title>דירות למכירה במגדל העמק | שוק נדל״ן</title>")
    && html.includes("562 עסקאות")
    && urls.some((u) => u.includes("city=eq." + encodeURIComponent("מגדל העמק"))));
}

{
  // ‏טבריה: השוק חי (מ-15.12.2026), ולכן בניגוד לנוף הגליל הדף לאינדקס.
  const TIB = SITE + "/tiberias/" + encodeURIComponent("דירות-למכירה");
  const row = { ...ROWS[1], id: "tib-1", city: "טבריה", property_type: "דירה", rooms: 4 };
  const res = await run(TIB, 200, [row]);
  const html = await res.text();
  check("טבריה: 200 בלי noindex", res.status === 200 && html.includes('data-ssr="1"')
    && !/noindex/.test(html) && !res.headers.get("X-Robots-Tag"));
  check("טבריה: כותרת, canonical ושאילתה", html.includes("<title>דירות למכירה בטבריה | שוק נדל״ן</title>")
    && html.includes("702 עסקאות")
    && html.includes(`<link rel="canonical" href="${TIB}">`)
    && urls.some((u) => u.includes("city=eq." + encodeURIComponent("טבריה"))));
  check("טבריה: רמז השוק", html.includes('<script>window.SHUK_MARKET={"slug":"tiberias"};</script>'));
}

{
  const SALE = SITE + "/afula/" + encodeURIComponent("דירות-למכירה");
  const row = { ...ROWS[1], id: "apt-1", title: "דירת 4 חדרים", property_type: "דירה", price: 1250000, rooms: 4 };
  const res = await run(SALE, 200, [row]);
  const html = await res.text();
  const blocks = ldBlocks(html);
  const types = blocks.map((b) => b["@type"]);
  check("דירות למכירה: 200", res.status === 200 && html.includes('data-ssr="1"'));
  check("דירות למכירה: כותרת ו-H1", html.includes("<title>דירות למכירה בעפולה | שוק נדל״ן</title>")
    && html.includes('<h1 id="siloH1">דירות למכירה בעפולה</h1>'));
  check("דירות למכירה: canonical", html.includes('<link rel="canonical" href="https://shuknadlan.co.il/afula/דירות-למכירה">'));
  check("דירות למכירה: פתיח", html.includes("דירות למכירה בעפולה מיועצי הנדל״ן והמשרדים בעיר. בכל מודעה מופיעים המחיר, הגודל והתמונות."));
  check("דירות למכירה: תיאור", html.includes("דירות למכירה בעפולה מיועצי הנדל״ן והמשרדים בעיר, עם מחיר, גודל ומיקום, מעבר לפי שכונה ופנייה ישירה דרך האתר."));
  check("דירות למכירה: FAQ", html.includes("אלה נכסים למכירה בעפולה שיועצי נדל״ן ומשרדים מפרסמים באתר.")
    && html.includes("איפה רואים את המחיר ואת כל הפרטים?")
    && html.includes("בדף של כל נכס מופיעים המחיר שפורסם והמפרט המלא. אם אין מחיר במודעה, אפשר לפנות דרך האתר ולשאול.")
    && html.includes("מה עושים אם אין כרגע מודעות?"));
  const saleFaq = ldBlocks(html).find((b) => b["@type"] === "FAQPage") as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] } | undefined;
  check("דירות למכירה: FAQPage זהה לטקסט", saleFaq?.mainEntity?.[1]?.name === "איפה רואים את המחיר ואת כל הפרטים?"
    && saleFaq.mainEntity[1].acceptedAnswer.text.startsWith("בדף של כל נכס מופיעים המחיר שפורסם")
    && saleFaq.mainEntity.length === 4);
  check("דירות למכירה: בלי שם ובלי רישיון", !html.includes("תומר") && !html.includes("3134355"));
  check("דירות למכירה: שאילתת דירות", urls.some((u) => u.includes("/properties?")
    && u.includes("city=eq." + encodeURIComponent("עפולה"))
    && u.includes("property_type=in.")
    && u.includes(encodeURIComponent("דירה"))
    && u.includes(encodeURIComponent("גג/פנטהאוז"))
    && !u.includes("rooms=eq.")));
  check("דירות למכירה: JSON-LD", types.includes("CollectionPage") && types.includes("BreadcrumbList") && types.includes("ItemList") && types.includes("FAQPage"));
  check("דירות למכירה: קישור לנכס", html.includes('href="/property?id=apt-1"'));
  check("דירות למכירה: שאילתת מכירה", urls.some((u) => u.includes("/properties?") && u.includes("deal_type=eq.sale")));
  const saleFilters = (html.split('aria-label="סינון מהיר"')[1] || "").split("</nav>")[0];
  const saleSelf = (saleFilters.match(/<a href="\/afula\/דירות-למכירה"[^>]*>/) || [""])[0];
  check("דירות למכירה: צ'יפ לקנייה הוא העמוד", saleSelf.includes('aria-current="page"'));
  check("דירות למכירה: התראה על לקנייה", html.includes('class="active" data-buy-deal="sale"') && !html.includes('class="active" data-buy-deal="rent"'));
  check("דירות למכירה: טווח בלי לחודש", !html.includes("לחודש"));
}

{
  const RENT = SITE + "/afula/" + encodeURIComponent("דירות-להשכרה");
  const row = { ...ROWS[1], id: "rent-1", title: "דירת 3 חדרים", property_type: "דירה", deal_type: "rent", price: 3200, rooms: 3 };
  const res = await run(RENT, 200, [row]);
  const html = await res.text();
  const blocks = ldBlocks(html);
  const types = blocks.map((b) => b["@type"]);
  check("דירות להשכרה: 200 בלי noindex", res.status === 200 && html.includes('data-ssr="1"') && !/noindex/.test(html));
  check("דירות להשכרה: כותרת ו-H1", html.includes("<title>דירות להשכרה בעפולה | שוק נדל״ן</title>")
    && html.includes('<h1 id="siloH1">דירות להשכרה בעפולה</h1>'));
  check("דירות להשכרה: canonical עצמי", html.includes('<link rel="canonical" href="https://shuknadlan.co.il/afula/דירות-להשכרה">'));
  check("דירות להשכרה: פתיח ותיאור", html.includes("דירות להשכרה בעפולה מיועצי הנדל״ן והמשרדים בעיר. בכל מודעה מופיעים שכר הדירה, הגודל והתמונות.")
    && html.includes("דירות להשכרה בעפולה מיועצי הנדל״ן והמשרדים בעיר, עם שכר דירה, גודל ומיקום, מעבר לפי שכונה ופנייה ישירה דרך האתר."));
  check("דירות להשכרה: שאילתת השכרה", urls.some((u) => u.includes("/properties?")
    && u.includes("city=eq." + encodeURIComponent("עפולה"))
    && u.includes("deal_type=eq.rent")
    && u.includes("property_type=in.")
    && u.includes(encodeURIComponent("דירה"))
    && !u.includes("deal_type=eq.sale")
    && !u.includes("rooms=eq.")));
  check("דירות להשכרה: JSON-LD", types.includes("CollectionPage") && types.includes("BreadcrumbList") && types.includes("ItemList") && types.includes("FAQPage"));
  const rentPageLd = blocks.find((b) => b["@type"] === "CollectionPage") as { url?: string; name?: string; inLanguage?: string; about?: { "@type"?: string; name?: string } } | undefined;
  const rentCrumbs = blocks.find((b) => b["@type"] === "BreadcrumbList") as { itemListElement?: { name: string; item: string }[] } | undefined;
  const rentLdUrl = SITE + "/afula/" + encodeURIComponent("דירות-להשכרה");
  check("דירות להשכרה: CollectionPage מלא", rentPageLd?.url === rentLdUrl
    && rentPageLd?.name === "דירות להשכרה בעפולה | שוק נדל״ן"
    && rentPageLd?.inLanguage === "he-IL"
    && rentPageLd?.about?.["@type"] === "City" && rentPageLd?.about?.name === "עפולה"
    && rentCrumbs?.itemListElement?.[0]?.name === "דף הבית"
    && rentCrumbs?.itemListElement?.[1]?.name === "עפולה"
    && rentCrumbs?.itemListElement?.[2]?.name === "דירות להשכרה בעפולה"
    && rentCrumbs?.itemListElement?.[2]?.item === rentLdUrl);
  const rentFaq = blocks.find((b) => b["@type"] === "FAQPage") as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] } | undefined;
  check("דירות להשכרה: FAQPage זהה לטקסט", rentFaq?.mainEntity?.[0]?.name === "מאיפה המודעות בעמוד הזה?"
    && rentFaq.mainEntity[0].acceptedAnswer.text.includes("להשכרה")
    && html.includes("אלה נכסים להשכרה בעפולה שיועצי נדל״ן ומשרדים מפרסמים באתר.")
    && rentFaq.mainEntity.length === 4);
  check("דירות להשכרה: מחיר לחודש", html.includes("<bdi>₪3,200</bdi>") && html.includes("לחודש"));
  check("דירות להשכרה: קישור לנכס ולמכירה", html.includes('href="/property?id=rent-1"')
    && html.includes('href="/afula/דירות-למכירה"'));
  const shown = [
    (html.match(/<title>[^<]*<\/title>/) || [""])[0],
    (html.match(/<meta name="description" content="[^"]*"/) || [""])[0],
    (html.match(/<h1 id="siloH1">[\s\S]*?<\/h1>/) || [""])[0],
    (html.split('id="siloBody"')[1] || "").split("<!--/silo-->")[0],
  ].join("\n");
  check("דירות להשכרה: בלי מקף ארוך, בלי שם ובלי רישיון", !/[—–]/.test(shown)
    && !html.includes("תומר") && !html.includes("3134355")
    && !/(^|[^\u05D0-\u05EA])מיד([^\u05D0-\u05EA]|$)/.test(shown));
  const filters = (html.split('aria-label="סינון מהיר"')[1] || "").split("</nav>")[0];
  check("דירות להשכרה: סינון השכרה", filters.includes('aria-current="page"')
    && filters.includes("/afula/דירות-להשכרה")
    && filters.includes("deal=rent")
    && !filters.includes("מיליון"));
  const rentSelf = (filters.match(/<a href="\/afula\/דירות-להשכרה"[^>]*>/) || [""])[0];
  const rentSaleChip = (filters.match(/<a href="\/afula\/דירות-למכירה"[^>]*>/) || [""])[0];
  check("דירות להשכרה: aria-current רק על להשכרה", rentSelf.includes('aria-current="page"') && !rentSaleChip.includes("aria-current"));
  const rentSeo = (html.split('class="land-seo"')[1] || "").split("</section>")[0];
  check("דירות להשכרה: טווח המחיר לחודש", rentSeo.includes("המחיר הוא") && rentSeo.includes("לחודש"));
  check("דירות להשכרה: התראה נפתחת על להשכרה", html.includes('class="active" data-buy-deal="rent"')
    && html.includes('data-buy-deal="sale"') && !html.includes('class="active" data-buy-deal="sale"'));
}

{
  const RENT = SITE + "/afula/" + encodeURIComponent("דירות-להשכרה");
  const res = await run(RENT, 200, []);
  const html = await res.text();
  check("דירות להשכרה ריק: 200 ו-noindex", res.status === 200 && /noindex/.test(html)
    && html.includes('<link rel="canonical" href="https://shuknadlan.co.il/afula/דירות-להשכרה">'));
}

const COMM = SITE + "/afula/" + encodeURIComponent("נדלן-מסחרי");

function commFetch(listings: unknown, stock: unknown) {
  urls = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const body = url.includes("select=property_type%2Cdeal_type") || url.includes("select=property_type,deal_type")
      ? stock
      : listings;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const COMM_DESC = "משרדים, חנויות, מחסנים ושטחי מסחר למכירה ולהשכרה בעפולה. מחפשים משרד או חנות להשכרה? כל המודעות הפעילות במקום אחד.";
const AGENT = "11111111-1111-4111-8111-111111111111";

function h1Of(html: string): string {
  return ((html.match(/<h1 id="siloH1">([\s\S]*?)<\/h1>/) || [])[1] || "");
}
function descOf(html: string): string {
  return (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
}

{
  commFetch([], []);
  const res = await handler(new Request(COMM), context());
  const html = await res.text();
  const graph = ldBlocks(html).flatMap((b) => Array.isArray(b["@graph"]) ? b["@graph"] as Record<string, unknown>[] : [b]);
  const collection = graph.find((x) => x["@type"] === "CollectionPage") as { description?: string } | undefined;
  check("מסחרי ריק: 200 ו-noindex", res.status === 200 && html.includes("noindex"));
  check("מסחרי ריק: התראה", html.includes('id="cmEmpty"') && html.includes("data-cm-alert") && html.includes("data-cm-lead"));
  check("מסחרי ריק: התיאור קבוע", descOf(html) === COMM_DESC && collection?.description === COMM_DESC);
}

{
  const office = { id: "o1", title: "משרד", property_type: "משרדים", deal_type: "rent", price: 4000, size_sqm: 80, city: "עפולה", created_at: RECENT, updated_at: RECENT, images: [] };
  commFetch([office], [{ property_type: "משרדים", deal_type: "rent" }, { property_type: "משרדים", deal_type: "rent" }]);
  const res = await handler(new Request(COMM), context());
  const html = await res.text();
  check("מסחרי עם מלאי: בלי noindex", res.status === 200 && !html.includes("noindex"));
  check("מסחרי: ה-H1 לפי הסוגים שבמלאי בלבד", h1Of(html).includes("משרדים") && !h1Of(html).includes("חנויות") && !h1Of(html).includes("מבני תעשייה"));
  check("מסחרי: התיאור קבוע גם עם מלאי", descOf(html) === COMM_DESC);
  check("מסחרי: השאילתה אינה נועלת מכירה", urls.some((u) => u.includes("category=eq.commercial") && !u.includes("deal_type=eq.sale")));
  check("מסחרי: בלי שם ובלי רישיון", !html.includes("תומר") && !html.includes("3134355"));
  const switchListTag = (html.match(/<a\b[^>]*\bid="landSwitchList"[^>]*>/) || [""])[0];
  check("מסחרי: כפתורי השער גוללים לרשימה",
    switchListTag.includes('href="#lxResults"')
    && !html.includes('id="landAll"')
    && html.includes('id="lxResults"')
    && html.includes('id="cmRoot"')
    && html.indexOf('id="lxResults"') < html.indexOf('id="cmGrid"')
    && readFileSync(new URL("../assets/landing.js", import.meta.url), "utf8").includes('a[href^="#"]'));
}

{
  const rows = [
    { property_type: "משרדים", deal_type: "sale" },
    { property_type: "חנויות/שטח מסחרי", deal_type: "rent" },
    { property_type: "מבני תעשייה", deal_type: "rent" },
  ];
  const cards = rows.map((r, i) => ({ id: "c" + i, title: "נכס", price: 1000, city: "עפולה", created_at: RECENT, updated_at: RECENT, images: [], ...r }));
  commFetch(cards, rows);
  const res = await handler(new Request(COMM), context());
  const html = await res.text();
  const h1 = h1Of(html);
  check("מסחרי: מכירה והשכרה ב-H1 לפי המלאי", h1.includes("משרדים") && h1.includes("חנויות ושטחי מסחר") && h1.includes("מבני תעשייה"));
  check("מסחרי: בלי סוג שלא במלאי", !h1.includes("אולמות") && !h1.includes("מחסנים"));
}

/* ---- הכרטיסים, היחידות והמספרים ---- */
{
  const base = { city: "עפולה", created_at: RECENT, updated_at: RECENT, images: [], agent_id: AGENT };
  const cards = [
    { ...base, id: "a1", property_type: "משרדים", deal_type: "rent", price: 40, size_sqm: 300, floor: 2, features: ["parking"], street: "הבנים", neighborhoods: { name: "B1 אזור בתכנון", is_planned: true } },
    { ...base, id: "a2", property_type: "משרדים", deal_type: "rent", price: 9000, size_sqm: 90, neighborhoods: { name: "אזור התעשייה", is_planned: false } },
    { ...base, id: "a3", property_type: "חנויות/שטח מסחרי", deal_type: "sale", price: 1750000, size_sqm: 100, price_per_sqm: 0, neighborhoods: { name: "מרכז העיר", is_planned: false } },
    { ...base, id: "a4", property_type: "מגרשים", deal_type: "sale", price: null, size_sqm: 500, neighborhoods: { name: "מזרח העיר", is_planned: false } },
  ];
  urls = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    let body: unknown = cards;
    if (url.includes("agency_members_public")) body = [{ id: AGENT, display_name: "סוכן", phone_e164: "972521112222" }];
    else if (url.includes("select=property_type%2Cdeal_type") || url.includes("select=property_type,deal_type")) body = cards;
    else if (url.includes("agencies")) body = [];
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", "content-range": "0-3/4" } });
  }) as typeof fetch;
  const res = await handler(new Request(COMM), context());
  const html = await res.text();
  const flat = html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ");
  check("כרטיס: מחיר למ״ר לחודש כשהמחיר נמוך מ-500", /₪40<\/bdi>[^<]*|₪40 למ״ר לחודש/.test(html) && html.includes("₪40 למ״ר לחודש"));
  check("כרטיס: מחיר חודשי עם יחידה", html.includes("₪9,000 לחודש"));
  check("כרטיס: מכירה בלי יחידה", html.includes(">₪1,750,000<"));
  check("כרטיס: בלי מחיר - לפי פנייה", html.includes("מחיר לפי פנייה"));
  check("כרטיס: תגיות להשכרה ולמכירה", html.includes(">להשכרה</span>") && html.includes(">למכירה</span>"));
  check("כרטיס: כל המודעות ב-HTML", (html.match(/class="cm-item"/g) || []).length === 4);
  check("כרטיס: B1 אזור בתכנון מוחלף ברחוב", !html.includes("B1 אזור בתכנון") && html.includes("הבנים"));
  check("כרטיס: מחיר למ״ר מחושב רק כשחסר", html.includes("₪10,000") === false && html.includes("₪17,500"));
  check("כרטיס: קומה וחניה", flat.includes("קומה") && flat.includes("חניה"));
  check("כרטיס: וואטסאפ וחיוג עם data-property-id", html.includes('href="tel:+972521112222" data-property-id="a1"') && /href="https:\/\/wa\.me\/972521112222\?text=[^"]*" target="_blank" rel="noopener noreferrer" data-property-id="a1"/.test(html));
  check("כרטיס: בלי מייל כטקסט בתוך הרשימה", !/cm-grid[\s\S]*?@[a-z]/.test(html.slice(html.indexOf('id="cmGrid"'), html.indexOf('id="cmEmpty"'))));

  /* מספרים: לא בטקסט, לא בכותרות ולא ב-JSON-LD */
  const lds = ldBlocks(html);
  check("מסחרי: אין numberOfItems", !JSON.stringify(lds).includes("numberOfItems"));
  check("מסחרי: אין מספר מודעות בטקסט", !/\d+\s*(מודעות פעילות|מודעה פעילה|נכסים)/.test(flat) && !/לכל\s*\d/.test(flat));
  check("מסחרי: אין טווח מחירים בדף", !html.includes("₪35") && !/מחיר חציוני/.test(html) && !/המחיר נע/.test(html));
  check("מסחרי: בלי data-count חיובי", !/data-count="[1-9]/.test(html));
  check("מסחרי: ItemList נשאר", lds.some((b) => b["@type"] === "ItemList") && lds.some((b) => Array.isArray(b["@graph"]) && (b["@graph"] as { "@type": string }[]).some((x) => x["@type"] === "BreadcrumbList")));

  /* FAQ 1:1 */
  const faq = lds.flatMap((b) => Array.isArray(b["@graph"]) ? b["@graph"] as { "@type": string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[] : [])
    .find((x) => x["@type"] === "FAQPage");
  const summaries = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)];
  const unesc = (t: string) => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  check("FAQ: 8 שאלות, תואם 1:1 ל-JSON-LD",
    summaries.length === 8 && !!faq && faq.mainEntity!.length === 8 &&
    summaries.every((m, i) => unesc(m[1]) === faq.mainEntity![i].name && unesc(m[2]) === faq.mainEntity![i].acceptedAnswer.text));
  const qs = summaries.map((m) => unesc(m[1]));
  for (const q of ["איפה מוצאים משרד להשכרה בעפולה?", "יש חנויות או שטח מסחרי להשכרה?", "מה לגבי מחסן או מבנה תעשייה?", "אפשר גם לקנות?", "מחפשים ביקנעם, במגדל העמק או בעמק?"]) {
    check("FAQ: " + q, qs.includes(q));
  }

  /* כותרות H2 לפי הסדר */
  const h2s = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
  const want = ["מודעות פעילות", "משרדים למכירה ולהשכרה", "חנויות ושטחי מסחר", "מחסנים, מבני תעשייה ומגרשים", "שכונות", "על הרשימה", "שאלות נפוצות", "גם מעניין", "התראה"];
  let at = -1;
  const inOrder = want.every((w) => { const i = h2s.indexOf(w, at + 1); if (i < 0) return false; at = i; return true; });
  check("H2: כל הכותרות לפי הסדר", inOrder);
  check("H2: עוגן למשרדים", html.includes('<h2 id="offices">משרדים למכירה ולהשכרה</h2>'));
  check("מבנה: מתג, צ'יפים, מגירה, כפתור קבוע וטופס", ["data-cm-deal=\"rent\"", "data-cm-type=\"offices\"", "data-cm-type=\"land\"", 'id="cmDrawer"', 'id="cmSticky"', 'id="cmLeadForm"', "מחפשים נכס מסחרי? נמצא לכם"].every((x) => html.includes(x)));
  check("טופס: הסכמה מעל כפתור השליחה", html.indexOf('name="consent"') > 0 && html.indexOf('name="consent"') < html.indexOf('class="cm-gold cm-send"'));
  check("כותרת קומפקטית בלי תמונת hero", html.includes('land-hero land-hero--compact') && !html.includes("<picture>"));
  check("תת-כותרת מתחת ל-H1", html.includes("משרדים, חנויות, מחסנים וקליניקות · השכרה ומכירה"));
  check("קישורים פנימיים מהדף", html.includes('href="/n/afula/%D7%90%D7%96%D7%95%D7%A8-%D7%94%D7%AA%D7%A2%D7%A9%D7%99%D7%99%D7%94"') && html.includes('href="/deals/afula"'));
  check("canonical עצמי בלי query", html.includes(`<link rel="canonical" href="${COMM}">`));
  const withQuery = await (await handler(new Request(COMM + "?type=offices&utm_source=g&gclid=x"), context())).text();
  check("canonical עצמי גם עם type ו-utm", withQuery.includes(`<link rel="canonical" href="${COMM}">`) && h1Of(withQuery) === h1Of(html));
}

{
  resetLastGood();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("agency_members_public") && url.includes("service_markets")) {
      return new Response("no", { status: 500 });
    }
    if (url.includes("/properties?")) {
      return new Response(JSON.stringify(ROWS), {
        status: 200,
        headers: { "content-type": "application/json", "content-range": "0-1/2" },
      });
    }
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request(SITE + PATH), context());
  const html = await res.text();
  check("כשל בהצהרות בדף נחיתה: 200 בלי שמירה", res.status === 200 && !/noindex/.test(html)
    && html.includes('data-ssr="1"')
    && html.includes("/property?id=p1")
    && res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && !(res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
}

/* ‏סרגל החיפוש (‏assets/listing-explorer.js) נכתב בשרת, עם הערכים של הדף, בכל דף
   מגורים ב-PAGES - גם דף שייפתח מחר - ולא בדף המסחרי, שיש לו סינון משלו. */
{
  const S = (globalThis as unknown as { ShukSilo: { pages: { path: string; category?: string | null; deal?: string; names?: string[] | null }[] } }).ShukSilo;
  const enc = (p: string) => p.split("/").map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg))).join("/");
  let every = true;
  let detail = "";
  for (const pg of S.pages) {
    const res = await run(SITE + enc(pg.path), 200, ROWS.slice(0, 2));
    const html = await res.text();
    const has = html.includes('id="siloExplorer"');
    const want = pg.category !== "commercial";
    if (has !== want) { every = false; detail += pg.path + " "; continue; }
    if (!want) continue;
    const canon = html.match(/<link rel="canonical" href="([^"]+)">/);
    if (!canon || canon[1].includes("?")) { every = false; detail += "canonical:" + pg.path + " "; }
    if (html.indexOf('id="siloExplorer"') > html.indexOf('id="lxGrid"')) { every = false; detail += "order:" + pg.path + " "; }
    const dealOn = pg.deal === "rent" ? "rent" : "sale";
    if (!html.includes(`data-lx-deal="${dealOn}" aria-pressed="true"`)) { every = false; detail += "deal:" + pg.path + " "; }
    if (!!pg.names !== html.includes('id="lxCity"')) { every = false; detail += "city:" + pg.path + " "; }
  }
  check("סרגל: בכל דף מגורים, בשרת, לפני הכרטיסים, לא במסחרי", every, detail);
}

{
  const RENT = SITE + "/afula/" + encodeURIComponent("דירות-להשכרה");
  const row = { ...ROWS[1], id: "rent-1", title: "דירה", property_type: "דירה", deal_type: "rent", price: 3200, rooms: 3, neighborhoods: { name: "מרכז העיר" } };
  const html = await (await run(RENT, 200, [row])).text();
  const bar = (html.split('id="siloExplorer"')[1] || "").split("</section>")[0];
  check("סרגל בהשכרה: להשכרה לחוץ, ₪ לחודש, ושדה עסקה לגיבוי בלי JS",
    bar.includes('data-lx-deal="rent" aria-pressed="true"') && bar.includes('data-lx-deal="sale" aria-pressed="false"')
      && bar.includes("₪ לחודש") && bar.includes('name="deal" value="rent"') && bar.includes('action="/"'));
  check("סרגל בהשכרה: סוג הדף (דירות) נבחר, חדרים פתוחים", /<option value="flats" selected>דירות<\/option>/.test(bar)
    && /<option value="" selected>כל החדרים<\/option>/.test(bar));
  check("סרגל: שכונה מהמודעות, מיון ותצוגות", bar.includes('<option value="מרכז העיר">מרכז העיר</option>')
    && bar.includes('value="price_asc"') && bar.includes('data-lx-view="map"')
    && /href="\/swipe\?deal=rent&amp;area=city%3A[^"]+&amp;type=flats"/.test(bar));
  check("סרגל: מונה המודעות", bar.includes('id="lxCount"') && bar.includes("מודעה אחת"));
  check("צ'יפ מחיר מסנן בדף", html.includes('data-lx-set="maxPrice=3000"'));
  /* בלי JS הטופס נשלח לחיפוש של דף הבית, ושם המשפט קורא type=<מפתח> ו-city (‏fromParams) */
  check("סרגל בלי JS: type ולא ptype, והעיר של הדף", bar.includes('id="lxType" name="type"') && !bar.includes('name="ptype"')
    && /<input type="hidden" name="city" value="[^"]+">/.test(bar));
  const SS = (globalThis as unknown as { ShukSilo: { listQuery: (p: unknown) => string; pageOf: (p: string) => unknown } }).ShukSilo;
  const lq = SS.listQuery(SS.pageOf("/afula/דירות-להשכרה"));
  check("מלאי הסרגל: בלי נעילת עסקה/סוג/חדרים, ארבע תמונות ודיוק מיקום", !/deal_type=|property_type=|rooms=/.test(lq)
    && lq.includes("i3:images->3") && lq.includes("location_precision") && lq.includes("limit=1000"));
  check("שער בהשכרה: חציון לחודש", /מחיר חציוני[\s\S]{0,120}לחודש/.test(html));
  check("בלי מקף ארוך בסרגל", !/[—–]/.test(bar));
}

{
  const ROOMS3 = SITE + "/afula/" + encodeURIComponent("דירות-3-חדרים");
  const html = await (await run(ROOMS3, 200, ROWS.slice(0, 2))).text();
  const bar = (html.split('id="siloExplorer"')[1] || "").split("</section>")[0];
  check("סרגל בדף 3 חדרים: 3 נבחר", /<option value="3" selected>3<\/option>/.test(bar));
  const house = await (await run(SITE + PATH, 200, ROWS.slice(0, 2))).text();
  const hbar = (house.split('id="siloExplorer"')[1] || "").split("</section>")[0];
  check("סרגל בבתים פרטיים: סוג הדף כאפשרות משלו", /<option value="page" selected>בתים פרטיים<\/option>/.test(hbar));
}

{
  resetLastGood();
  const res = await run(SITE + PATH, 500, { error: "x" });
  const html = await res.text();
  check("503: בלי סרגל בשרת (silo.js ממלא בדפדפן)", res.status === 503 && !html.includes('id="siloExplorer"') && !/noindex/.test(html));
}

{
  const S = (globalThis as unknown as { ShukSilo: { render: (page: unknown, rows: unknown[], extras?: unknown) => string; pageOf: (path: string) => unknown } }).ShukSilo;
  const page = S.pageOf("/emek-yizrael/בתים-ומגרשים");
  const html = S.render(page, [], {});
  check("עמק: אותם קישורי מדריך גם בציור של הדפדפן, פעם אחת",
    (html.match(/<a href="\/article\?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%92%D7%9F-%D7%A0%D7%A8-%D7%91%D7%92%D7%9C%D7%91%D7%95%D7%A2-%D7%99%D7%99%D7%A9%D7%95%D7%91-%D7%A7%D7%94%D7%99%D7%9C%D7%AA%D7%99-%D7%91%D7%A9%D7%99%D7%A4%D7%95%D7%9C%D7%99-%D7%94%D7%94%D7%A8-%D7%A2%D7%A9%D7%A8-%D7%93%D7%A7%D7%95%D7%AA-%D7%9E%D7%A2%D7%A4%D7%95%D7%9C%D7%94">גן נר<\/a>/g) || []).length === 1
    && (html.match(/<a href="\/article\?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%90%D7%97%D7%95%D7%96%D7%AA-%D7%91%D7%A8%D7%A7-%D7%91%D7%A2%D7%9E%D7%A7-%D7%99%D7%96%D7%A8%D7%A2%D7%90%D7%9C-%D7%99%D7%99%D7%A9%D7%95%D7%91-%D7%A7%D7%94%D7%99%D7%9C%D7%AA%D7%99-%D7%9C%D7%99%D7%93-%D7%A2%D7%A4%D7%95%D7%9C%D7%94-3b0af1">אחוזת ברק<\/a>/g) || []).length === 1
    && !html.includes("[גן נר]") && !html.includes("[אחוזת ברק]"));
}

{
  const zones = readFileSync(new URL("../assets/silo-zones.css", import.meta.url), "utf8");
  const commercial = readFileSync(new URL("../assets/silo-commercial.css", import.meta.url), "utf8");
  check("שורת העדכון נשארת גלויה", !/\.land-updated\s*\{[^}]*display:\s*none/.test(zones)
    && !/\.land-updated\s*\{[^}]*display:\s*none/.test(commercial)
    && PAGE.includes('id="landUpdated"'));
  check("דפי הנחיתה חוסמים גלילה אופקית בלי hidden", /html,\s*body\.land-page\s*\{\s*overflow-x:\s*clip/.test(zones)
    && !/overflow-x:\s*hidden/.test(zones));
}

if (failed) {
  console.error(`\n✗ ${failed} מקרים התנהגו אחרת.`);
  process.exit(1);
}
console.log("\n✓ דפי הנחיתה: מודעות, canonical, 503 בלי noindex, ו-JSON-LD.");
