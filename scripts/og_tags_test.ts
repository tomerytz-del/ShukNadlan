/* ============================================================================
   ‏הבדיקה של ההחלטה האחת ב-og-tags.ts שאי אפשר לראות שהיא נשברה
   ----------------------------------------------------------------------------
   ‏`netlify/edge-functions/og-tags.ts` מחליטה, לכל דף פירוט, בין שלושה
   מצבים — ושלושתם נראים בדפדפן **בדיוק אותו דבר**:

     ‏1. יש רשומה  → מזריקים canonical ותגיות שיתוף.
     ‏2. אין רשומה (המסד ענה 406/404) → ‎noindex,follow‎.
     ‏3. לא הצלחנו לשאול (‏timeout, ‏5xx, ‏401) → הגוף יוצא **כמו שהוא**,
        בלי noindex. בדף נכס, בלי עותק קודם, הסטטוס הוא 503; אם נשמר
        דף מלא הוא מוגש 200. בשאר דפי הפירוט 200.

   ההפרדה בין 2 ל-3 היא כל העניין. מי שיאחד אותן — `if (!res.ok)` אחד
   במקום סיווג לפי סטטוס — יקבל ‎noindex‎ על **כל דפי הפירוט באתר** בכל
   דקה שבה Supabase איטי או מפתח הוחלף. שום דבר לא ייראה שבור: הדפים
   ייטענו, הגולשים לא ירגישו, וגוגל תוציא אותם מהאינדקס בשקט. את זה
   מגלים חודש אחרי, מהודעה של Search Console.

   לכן ההחלטה נבדקת כאן, ולא נשענת על קריאה בקוד.

   הרצה:

       node --experimental-strip-types scripts/og_tags_test.ts

   ‏יציאה 0 = הכול תקין. יציאה 1 = מקרה שהתנהג אחרת, והפלט מראה מי.
   התיעוד: ‎docs/social-preview.md‎.
   ========================================================================== */

import handler, { config as ogConfig } from "../netlify/edge-functions/og-tags.ts";
import { resetLastGood } from "../netlify/edge-functions/lib/last-good.ts";

/* הבדיקות מחליפות את fetch. השאילתה החיה נשארת על המקור. */
const realFetch = globalThis.fetch;

const PAGE =
  `<!doctype html><html><head><title>נכס | שוק נדל״ן</title></head><body>x</body></html>`;

/* ‏‎context.next()‎ של Netlify — מחזיר את הקובץ הסטטי כפי שהוא על הדיסק */
const context = () =>
  ({
    next: async () =>
      new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  }) as never;

/* השורה מהמסד, כפי ש-PostgREST מחזיר אותה: numeric כמחרוזת */
const PROPERTY = {
  title: "דירת 4 חדרים ברחוב הרצל 12",
  house_number: "12",
  address: "הרצל 12",
  city: "עפולה",
  city_id: "afula",
  images: ["/a.jpg"],
  price: 1500000,
  deal_type: "sale",
  rooms: "4.0",
  size_sqm: "100",
  status: "active",
  neighborhoods: { name: "גבעת המורה" },
};

type Expected = "noindex" | "tags" | "untouched";

type Case = {
  name: string;
  url: string;
  /* התשובה ש-Supabase יחזיר. חסר = אין קריאה למסד בכלל. */
  status?: number;
  body?: unknown;
  expect: Expected;
};

const CASES: Case[] = [
  /* ‏1. דף פירוט בלי המפתח שלו. אין מה לשאול את המסד: הדף מציג "לא נמצא",
        וה-HTML שלו זהה בכל שבעת הדפים — האשכול שגוגל קוראת לו "עותק
        משוכפל בלי שנבחר דף קנוני". */
  { name: "‏/property בלי ?id=", url: "/property", expect: "noindex" },
  { name: "‏/property.html בלי ?id=", url: "/property.html", expect: "noindex" },
  /* ‏/agent ו-/agency בלי slug הם 301 לרשימה, לא noindex. נבדק למטה. */
  { name: "‏/project בלי ?slug=", url: "/project", expect: "noindex" },
  { name: "‏/developer בלי ?slug=", url: "/developer", expect: "noindex" },
  { name: "‏/professional בלי מפתח", url: "/professional", expect: "noindex" },
  { name: "‏/article בלי מפתח", url: "/article", expect: "noindex" },
  /* ‏‎?slug=‎ על דף שהמפתח שלו הוא ‎?id=‎ אינו כתובת של נכס */
  { name: "‏/property עם ?slug= במקום ?id=", url: "/property?slug=x", expect: "noindex" },

  /* ‏2. המסד ענה במפורש "אין שורה": נכס שנמכר ואינו active, כתבה שנמחקה.
        ‏406 הוא PGRST116 של PostgREST, ו-404 הוא נתיב שאינו קיים. */
  { name: "נכס שאינו active (‏406)", url: "/property?id=11111111-1111-4111-8111-111111111111", status: 406, body: { code: "PGRST116" }, expect: "noindex" },
  { name: "משרד שנמחק (‏406)", url: "/agency?slug=a", status: 406, body: { code: "PGRST116" }, expect: "noindex" },
  { name: "כתבה שאינה קיימת (‏404)", url: "/article?slug=a", status: 404, body: {}, expect: "noindex" },

  /* ‏3. לא ידענו. כאן אסור להסיק דבר, והדף חייב לצאת בדיוק כמו שהוא —
        ‏noindex כאן היה מוחק נכסים חיים מגוגל בגלל תקלה של דקה. */
  { name: "‏Supabase 500", url: "/property?id=11111111-1111-4111-8111-111111111111", status: 500, body: {}, expect: "untouched" },
  { name: "מפתח שנשלל (‏401)", url: "/property?id=11111111-1111-4111-8111-111111111111", status: 401, body: {}, expect: "untouched" },
  { name: "‏RLS חוסם (‏403)", url: "/agency?slug=a", status: 403, body: {}, expect: "untouched" },
  { name: "‏PostgREST החזיר 400", url: "/agent?slug=a", status: 400, body: {}, expect: "untouched" },

  /* ‏4. המסלול הרגיל, כדי שהבדיקה לא תעבור על פונקציה שהפסיקה להזריק */
  { name: "נכס קיים", url: "/property?id=11111111-1111-4111-8111-111111111111", status: 200, body: PROPERTY, expect: "tags" },
  /* ‏P0-A2: נכס בלי עיר - בתוך תיבת עפולה והעמק נשאר, מחוץ לה (‏"אזור השרון") noindex */
  { name: "נכס בלי עיר בעפולה", url: "/property?id=11111111-1111-4111-8111-111111111111", status: 200, body: { ...PROPERTY, city_id: null, lat: "32.61", lng: "35.29" }, expect: "tags" },
  { name: "נכס בלי עיר מחוץ לשוק", url: "/property?id=11111111-1111-4111-8111-111111111111", status: 200, body: { ...PROPERTY, city_id: null, lat: "32.3181", lng: "34.9108" }, expect: "noindex" },
  { name: "משרד קיים", url: "/agency?slug=a", status: 200, body: { name: "משרד", description: "ד" }, expect: "tags" },
  { name: "כתבה קיימת", url: "/article?slug=a", status: 200, body: { slug: "a", title: "כותרת" }, expect: "tags" },
];

const NOINDEX = /<meta name="robots" content="noindex,follow">/;
const CANONICAL = /<link rel="canonical" href="([^"]+)">/;

async function actual(c: Case): Promise<Expected | string> {
  // ‏אין status = הבדיקה מצפה שלא תצא קריאה בכלל, ולכן כל קריאה היא כשל
  globalThis.fetch = (async () => {
    if (c.status === undefined) throw new Error("יצאה קריאה למסד שלא הייתה צריכה לצאת");
    return new Response(JSON.stringify(c.body), {
      status: c.status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  const res = await handler(new Request(`https://shuknadlan.co.il${c.url}`), context());
  const html = await res.text();

  if (html === PAGE) return "untouched";
  const hasNoindex = NOINDEX.test(html);
  const canonical = html.match(CANONICAL);

  if (hasNoindex && canonical) return "‏noindex **וגם** canonical — שתי הצהרות סותרות";
  if (hasNoindex) return "noindex";
  if (canonical) return "tags";
  return "הדף שונה אבל בלי noindex ובלי canonical";
}

let failed = 0;
for (const c of CASES) {
  const got = await actual(c);
  const ok = got === c.expect;
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${c.name.padEnd(34)} ציפינו ל-${c.expect}, קיבלנו ${got}`);
}

/* ---------------------------------------------------------------------------
   ‏תוכן לסורק בדף נכס: JSON-LD, וה-H1 והתיאור כבר ב-HTML
   ---------------------------------------------------------------------------
   ‏מנועי AI אינם מריצים JS, ולכן מה שלא יוצא מהשרת לא קיים בשבילם. וכל
   שדה כאן הוא טקסט שסוכן/ת הקליד/ה - ולכן גם הבריחה נבדקת, וגם שמספר
   הבית לא דולף לנתונים המובנים. */
const PROP_PAGE =
  `<!doctype html><html><head><title>נכס | שוק נדל״ן</title></head><body>` +
  `<nav class="prop-crumbs" id="propCrumbs" aria-label="פירורי לחם" hidden></nav>` +
  `<h1 class="prop-title" id="propTitle">-</h1>` +
  `<div class="prop-address" id="propAddress"></div>` +
  `<div class="desc-block" id="descSection" hidden>` +
  `<p class="prop-desc" id="propDescription"></p></div></body></html>`;

const RICH = {
  ...PROPERTY,
  property_type: "דירה",
  floor: 3,
  updated_at: "2026-10-01T10:00:00+00:00",
  description: "תיאור ישן",
  marketing_description: "דירה מוארת </script><script>alert(1)</script> ליד הפארק",
  marketing_description_stale: false,
};

async function render(row: unknown): Promise<string> {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(row), { status: 200, headers: { "content-type": "application/json" } })
  ) as typeof fetch;
  const ctx = {
    next: async () => new Response(PROP_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  } as never;
  const res = await handler(new Request("https://shuknadlan.co.il/property?id=11111111-1111-4111-8111-111111111111"), ctx);
  return res.text();
}

const checks: [string, (html: string) => boolean][] = [];
const richHtml = await render(RICH);
const ld = (() => {
  const m = richHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
})();
const listing = ld?.["@graph"]?.find((n: { "@type": string }) => n["@type"] === "RealEstateListing");

checks.push(
  ["JSON-LD נפרס כ-JSON תקין", () => !!ld],
  ["‏RealEstateListing עם מחיר ב-ILS", () => listing?.offers?.price === 1500000 && listing?.offers?.priceCurrency === "ILS"],
  ["‏Apartment עם 4 חדרים, 100 מ״ר וקומה 3", () =>
    listing?.about?.["@type"] === "Apartment" && listing?.about?.numberOfRooms === 4 &&
    listing?.about?.floorSize?.value === 100 && listing?.about?.floorLevel === "3"],
  ["‏BreadcrumbList עיר, שכונה, מודעה", () => {
    const crumbs = ld?.["@graph"]?.find((n: { "@type": string }) => n["@type"] === "BreadcrumbList");
    const names = (crumbs?.itemListElement || []).map((x: { name: string }) => x.name);
    const hood = (crumbs?.itemListElement || []).find((x: { name: string }) => x.name === "גבעת המורה");
    const city = (crumbs?.itemListElement || []).find((x: { name: string }) => x.name === "עפולה");
    return names.join("|") === "דף הבית|עפולה|גבעת המורה|דירה 4 חד׳ בהרצל 12, עפולה"
      && decodeURIComponent(hood?.item || "").includes("/n/afula/גבעת-המורה")
      && decodeURIComponent(city?.item || "") === "https://shuknadlan.co.il/afula";
  }],
  ["פירור גלוי: מכירה בעפולה אל דף העיר", (h) =>
    h.includes('id="propCrumbs"') && !/id="propCrumbs"[^>]*hidden/.test(h)
    && h.includes('>דף הבית</a>')
    && h.includes('href="/afula">עפולה</a>')
    && h.includes('href="/n/afula/גבעת-המורה">גבעת המורה</a>')],
  ["רחוב ומספר בכתובת המובנית, בלי גוש", () =>
    listing?.about?.address?.streetAddress === "הרצל 12" &&
    listing?.about?.address?.addressLocality === "עפולה" &&
    !/גוש|חלקה|geo/.test(JSON.stringify(ld))],
  ["‏</script> מתיאור אינו סוגר את התגית", (h) => (h.match(/<script/g) || []).length === 1],
  ["‏H1 עם רחוב ומספר", (h) => /<h1 class="prop-title" id="propTitle">דירה 4 חד׳ בהרצל 12, עפולה<\/h1>/.test(h)],
  ["שורת כתובת ב-HTML", (h) => /id="propAddress">הרצל 12, <a href="\/n\/afula\/%D7%92%D7%91%D7%A2%D7%AA-%D7%94%D7%9E%D7%95%D7%A8%D7%94">גבעת המורה<\/a>, עפולה</.test(h)],
  ["התיאור השיווקי בגוף הדף, מוברח", (h) => /id="propDescription">דירה מוארת &lt;\/script&gt;/.test(h)],
  ["‏descSection נחשף", (h) => /<div class="desc-block" id="descSection">/.test(h)],
);

for (const [name, ok] of checks) {
  const pass = ok(richHtml);
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

/* נוסח מתיישן: תיאור המודעה עדיף - כמו renderDescription */
const staleHtml = await render({ ...RICH, marketing_description_stale: true });
const stalePass = /id="propDescription">תיאור ישן</.test(staleHtml);
if (!stalePass) failed++;
console.log(`${stalePass ? "✓" : "✗"} נוסח שיווקי מתיישן מוחלף בתיאור המודעה`);

/* נכס מסחרי: Place, בלי חדרים */
const shopHtml = await render({ ...RICH, property_type: "חנויות/שטח מסחרי" });
const shopLd = JSON.parse(shopHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
const shop = shopLd["@graph"][0].about;
const shopPass = shop["@type"] === "Place" && shop.numberOfRooms === undefined;
if (!shopPass) failed++;
console.log(`${shopPass ? "✓" : "✗"} נכס מסחרי הוא Place בלי חדרים`);

function cityCrumbItem(html: string): string {
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
  const crumbs = ld["@graph"].find((n: { "@type": string }) => n["@type"] === "BreadcrumbList");
  const city = (crumbs.itemListElement || []).find((x: { name: string }) => x.name === "עפולה");
  return String(city?.item || "");
}
const rentCity = cityCrumbItem(await render({ ...RICH, deal_type: "rent" }));
const rentPass = rentCity === "https://shuknadlan.co.il/afula"
  && (await render({ ...RICH, deal_type: "rent" })).includes('href="/afula">עפולה</a>');
if (!rentPass) failed++;
console.log(`${rentPass ? "✓" : "✗"} השכרה בעפולה: הפירור לדף העיר`);
const commCity = cityCrumbItem(await render({ ...RICH, category: "commercial" }));
const commPass = commCity === "https://shuknadlan.co.il/afula";
if (!commPass) failed++;
console.log(`${commPass ? "✓" : "✗"} מסחרי בעפולה: הפירור לדף העיר`);
const sqmHtml = await render({
  ...RICH,
  category: "commercial",
  property_type: "משרדים",
  deal_type: "rent",
  price_unit: "sqm",
  price: 40,
  rooms: null,
  size_sqm: "735",
  street: "הפרסה",
  house_number: "6",
  neighborhoods: null,
  sales_area: null,
  created_at: "2026-11-04T14:27:10Z",
  updated_at: "2026-12-02T11:37:05Z",
  lat: 32.616817,
  lng: 35.302557,
  agencies: { name: "נדלן עפולה", slug: "נדלן-עפולה" },
  description: "משרד",
  marketing_description: null,
});
const sqmLd = JSON.parse(sqmHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
const sqmListing = sqmLd["@graph"].find((n: { "@type": string }) => n["@type"] === "RealEstateListing");
const spec = sqmListing?.offers?.priceSpecification;
const sqmPass = sqmListing?.offers?.price === undefined
  && spec?.["@type"] === "UnitPriceSpecification"
  && spec?.price === 40
  && spec?.priceCurrency === "ILS"
  && spec?.referenceQuantity?.unitCode === "MTK"
  && spec?.referenceQuantity?.value === 1
  && spec?.billingDuration?.unitCode === "MON"
  && spec?.unitText === "למ״ר לחודש"
  && sqmListing?.offers?.businessFunction === "http://purl.org/goodrelations/v1#LeaseOut"
  && sqmListing?.datePosted === "2026-11-04T14:27:10Z"
  && sqmListing?.dateModified === "2026-12-02T11:37:05Z"
  && sqmListing?.offeredBy?.["@id"] === "https://shuknadlan.co.il/agency?slug=%D7%A0%D7%93%D7%9C%D7%9F-%D7%A2%D7%A4%D7%95%D7%9C%D7%94#agency"
  && sqmListing?.about?.geo?.latitude === 32.616817
  && sqmListing?.about?.additionalProperty?.some((x: { unitCode?: string }) => x.unitCode === "MTK")
  && /הפרסה\. משרד להשכרה בעפולה/.test(sqmHtml)
  && !/הפרסה 6/.test((sqmHtml.match(/name="description"[^>]*content="([^"]*)"/) || [])[1] || "");
if (!sqmPass) failed++;
console.log(`${sqmPass ? "✓" : "✗"} מסחרי למ״ר: UnitPriceSpecification, תאריכים, משרד ונקודה בתיאור`);

/* בלי תיאור: הבלוק נשאר מוסתר, כמו ב-JS */
const bareHtml = await render({ ...RICH, description: null, marketing_description: null });
const barePass = /id="descSection" hidden>/.test(bareHtml);
if (!barePass) failed++;
console.log(`${barePass ? "✓" : "✗"} בלי תיאור הבלוק נשאר מוסתר`);

/* ---------------------------------------------------------------------------
   ‏משרד, סוכן/ת וכתבה: הנתונים המובנים של כל אחד
   --------------------------------------------------------------------------- */
async function ldAt(url: string, row: unknown): Promise<Record<string, any> | null> {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(row), { status: 200, headers: { "content-type": "application/json" } })
  ) as typeof fetch;
  const res = await handler(new Request(`https://shuknadlan.co.il${url}`), context());
  const m = (await res.text()).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
}

function agencyNode(ld: Record<string, any> | null): Record<string, any> | null {
  if (!ld) return null;
  const graph = ld["@graph"];
  if (Array.isArray(graph)) {
    return graph.find((n) => {
      const t = n["@type"];
      return t === "RealEstateAgent" || (Array.isArray(t) && t.includes("RealEstateAgent"));
    }) || null;
  }
  return ld;
}
const agencyLd = agencyNode(await ldAt("/agency?slug=a", { name: "משרד הדר", description: "ד", logo_url: "/l.png", address: "הנשיא 5, עפולה", tagline: "ס" }));
const agentLd = await ldAt("/agent?slug=a", { display_name: "דנה", bio: "ב", photo_url: "/p.jpg", license_number: "123456" });
const agentNoLicense = await ldAt("/agent?slug=a", { display_name: "דנה", bio: "ב", license_number: null });
const articleLd = await ldAt("/article?slug=a", { slug: "a", title: "כותרת", subtitle: "תת", published_at: "2026-10-01T00:00:00Z", author_name: null });

/* ‏משרד עם דירוג: שתי שאילתות, ולכן ה-fetch המדומה עונה לפי הנתיב */
async function agencyWithRating(rating: unknown, status = 200): Promise<Record<string, any> | null> {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    const body = u.includes("agency_ratings_public") ? rating : { id: "ag1", name: "משרד הדר", description: "ד" };
    const st = u.includes("agency_ratings_public") ? status : 200;
    return new Response(JSON.stringify(body), { status: st, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request("https://shuknadlan.co.il/agency?slug=a"), context());
  const m = (await res.text()).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
}
const rated = agencyNode(await agencyWithRating({ score: "4.67", review_count: 3 }));
const ratedOne = agencyNode(await agencyWithRating({ score: "5", review_count: 1 }));
const ratedNull = agencyNode(await agencyWithRating({ score: null, review_count: 0 }));
const ratedErr = agencyNode(await agencyWithRating({}, 500));
/* הנשיא 5 הוא מוק של משרד הדר. הכתובת החיה של נדלן-עפולה היא בלי פסיק. */
const liveOffice = agencyNode(await ldAt("/agency?slug=" + encodeURIComponent("נדלן-עפולה"), {
  name: "נדל״ן עפולה",
  address: "חטיבה תשע 18 עפולה",
}));

const more: [string, boolean][] = [
  ["משרד עם 3 ביקורות: AggregateRating 4.7 מתוך 3", rated?.aggregateRating?.ratingValue === 4.7 &&
    rated?.aggregateRating?.reviewCount === 3],
  ["משרד עם ביקורת אחת: בלי דירוג (הדף אינו מציג מתחת ל-2)", Array.isArray(ratedOne?.["@type"]) && ratedOne["@type"].includes("LocalBusiness") &&
    ratedOne?.aggregateRating === undefined],
  ["משרד בלי ביקורות: בלי דירוג", Array.isArray(ratedNull?.["@type"]) && ratedNull?.aggregateRating === undefined],
  ["כשל בשאילתת הדירוג: הדף יוצא בלי דירוג", Array.isArray(ratedErr?.["@type"]) && ratedErr?.aggregateRating === undefined],
  ["משרד: RealEstateAgent ו-LocalBusiness עם כתובת ולוגו", Array.isArray(agencyLd?.["@type"]) &&
    agencyLd["@type"].includes("RealEstateAgent") && agencyLd["@type"].includes("LocalBusiness") &&
    agencyLd?.address?.streetAddress === "הנשיא 5" && agencyLd?.address?.addressLocality === "עפולה" &&
    agencyLd?.["@context"] === undefined &&
    agencyLd?.logo === "https://shuknadlan.co.il/l.png"],
  ["נדלן עפולה: הרחוב בלי העיר, כמו agencies.address החי", liveOffice?.address?.streetAddress === "חטיבה תשע 18" &&
    liveOffice?.address?.addressLocality === "עפולה"],
  ["סוכן/ת: Person עם רישיון התיווך", agentLd?.["@type"] === "Person" &&
    agentLd?.hasCredential?.identifier === "123456"],
  ["סוכן/ת בלי רישיון: בלי hasCredential", agentNoLicense?.["@type"] === "Person" && agentNoLicense?.hasCredential === undefined],
  ["כתבה: Article עם תאריך ו-author", articleLd?.["@type"] === "Article" &&
    articleLd?.datePublished === "2026-10-01T00:00:00Z" && articleLd?.author?.name === "שוק נדל״ן"],
];
for (const [name, pass] of more) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

/* ---------------------------------------------------------------------------
   ‏גוף הכתבה ו"על המשרד" בשרת - בדפים האמיתיים, כי ה-id-ים שם הם החוזה
   --------------------------------------------------------------------------- */
import { readFileSync } from "node:fs";
async function serve(file: string, url: string, row: unknown): Promise<string> {
  const page = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(row), { status: 200, headers: { "content-type": "application/json" } })
  ) as typeof fetch;
  const ctx = { next: async () => new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } }) } as never;
  return (await handler(new Request(`https://shuknadlan.co.il${url}`), ctx)).text();
}

const LONG = "פסקה ראשונה ארוכה מספיק כדי לקבל את האות המוגדלת. ".repeat(4).trim();
const art = await serve("article.html", "/article?slug=a", {
  slug: "a", title: "כותרת", subtitle: "תת כותרת", published_at: "2026-10-01T00:00:00Z",
  body: `${LONG}\n\nמה חשוב לדעת:\n- פריט <b>ראשון</b>\n- פריט שני\n\n"ציטוט"\nשורה שנייה\nשל אותה פסקה`,
});
const artBare = await serve("article.html", "/article?slug=a", { slug: "a", title: "כותרת", body: "" });
// ‏{עיר} בכתבה כללית: הסורק מקבל את שם העיר של שוק ברירת המחדל, ולא "{עיר}"
const artCity = await serve("article.html", "/article?slug=a", {
  slug: "a", title: "מוכרים ב{עיר}", subtitle: "המחיר ב{עיר}", body: "דירה ב{עיר} נמכרת",
});
const ag = await serve("agency.html", "/agency?slug=a", { id: "x", name: "משרד הדר", description: "פסקה א\n\nפסקה <ב>", address: "הנשיא 5, עפולה" });
const agFallback = await serve("agency.html", "/agency?slug=a", { id: "x", name: "אביה גולדברג - תיווך", description: null, address: "עפולה", specialty_areas: ["עפולה", "גבעת המורה", "בית שאן"] });
const agEmpty = await serve("agency.html", "/agency?slug=a", { id: "x", name: "משרד", description: null, address: null, specialty_areas: [] });
const COVER = "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/a/cover.jpg";
const agCover = await serve("agency.html", "/agency?slug=a", { id: "x", name: "משרד", description: "ד", cover_url: COVER });
const agEvil = await serve("agency.html", "/agency?slug=a", { id: "x", name: "משרד", description: "ד", cover_url: "https://evil.example/storage/v1/object/public/x.jpg" });

const bodies: [string, boolean][] = [
  ["כתבה: H1 בשרת", /<h1 class="title" id="articleTitle">כותרת<\/h1>/.test(art)],
  ["כתבה: כותרת משנה בשרת ונחשפת", /<p class="subtitle" id="articleSubtitle">תת כותרת<\/p>/.test(art)],
  ["כתבה: הגוף בשרת - פסקה עם אות מוגדלת, h2, רשימה, ציטוט", /id="articleBody"><p class="lead-para">פסקה ראשונה/.test(art) &&
    art.includes("<h2>מה חשוב לדעת</h2>") && art.includes("<li>פריט &lt;b&gt;ראשון&lt;/b&gt;</li>") &&
    art.includes("<blockquote>&quot;ציטוט&quot;</blockquote>") && art.includes("<p>שורה שנייה של אותה פסקה</p>")],
  ["כתבה כללית: {עיר} הוא עפולה בכותרת, בתיאור, ב-H1, בכותרת המשנה ובגוף",
    !artCity.includes("ב{עיר}") && /<title>מוכרים בעפולה \|/.test(artCity) &&
    /id="articleTitle">מוכרים בעפולה<\/h1>/.test(artCity) &&
    /id="articleSubtitle">המחיר בעפולה<\/p>/.test(artCity) && artCity.includes("דירה בעפולה נמכרת")],
  ["כתבה בלי גוף: הגוף נשאר ריק וכותרת המשנה מוסתרת", /id="articleBody"><\/div>/.test(artBare) && /id="articleSubtitle" hidden>/.test(artBare)],
  ["משרד: התיאור בשתי פסקאות, מוברח, והמקטע נחשף", /id="aboutText"><p>פסקה א<\/p><p>פסקה &lt;ב&gt;<\/p>/.test(ag) && /id="aboutSec" aria-labelledby="aboutHeading">/.test(ag)],
  ["משרד: H1 בשרת", /id="brandName">משרד הדר<\/h1>/.test(ag)],
  ["משרד בלי תיאור: משפט עובדתי עם הכתובת והאזורים", agFallback.includes("<p>משרד התיווך אביה גולדברג - תיווך, עפולה. אזורי פעילות: עפולה, גבעת המורה ובית שאן.</p>")],
  ["משרד בלי תיאור, כתובת ואזורים: המקטע מוסתר", /id="aboutSec" aria-labelledby="aboutHeading" hidden>/.test(agEmpty) && /id="aboutText"><\/div>/.test(agEmpty)],
  ["משרד בלי תמונת נושא: אין img של השער", !ag.includes('<img class="banner-lcp"')],
  ["משרד עם כיסוי מהאחסון: img ו-preload של העותק המוקטן", agCover.includes('<img class="banner-lcp"') && agCover.includes("width=1400&amp;height=800") && agCover.includes('rel="preload"')],
  ["משרד עם כיסוי מארח זר: אין img", !agEvil.includes('<img class="banner-lcp"')],
];

/* ‏קישורים בגוף הכתבה. אותו html() לשרת ולדפדפן, ורק http(s). */
const ab = (globalThis as unknown as { ShukArticleBody: { html: (text: string) => string } }).ShukArticleBody;
const same = "https://shuknadlan.co.il/n/afula/%D7%92%D7%91%D7%A2%D7%AA-%D7%94%D7%9E%D7%95%D7%A8%D7%94";
const sameHtml = ab.html("ראו " + same + ".");
const extHtml = ab.html("וגם https://example.com/a?x=1&y=2.");
const longSlug = "א".repeat(80);
const longUrl = "https://shuknadlan.co.il/article?slug=" + encodeURIComponent(longSlug);
const longHtml = ab.html(longUrl);
const longAnchor = longHtml.match(/<a href="([^"]*)" dir="ltr" title="([^"]*)">([^<]*)<\/a>/);
const xss = ab.html('<img src=x onerror="alert(1)"> https://example.com/"><script>alert(1)</script>');
const schemes = ab.html("javascript:alert(1) data:text/html,hi xhttps://example.com/no");
const spoof = ab.html("https://shuknadlan.co.il.evil.com/x https://shuknadlan.co.il@evil.com/x https://evil.com/shuknadlan.co.il https://notshuknadlan.co.il/a https://shuknadlan.co.il%00.evil.com/x");
const spoofAnchors = spoof.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) || [];
const linkBody = "ראו " + same + " וגם https://example.com/a?x=1&y=2.";
const artLinks = await serve("article.html", "/article?slug=a", { slug: "a", title: "כותרת", body: linkBody });
const linkInner = (artLinks.match(/id="articleBody">([\s\S]*?)<\/div>/) || [])[1];
const articleSrc = readFileSync(new URL("../article.html", import.meta.url), "utf8");
bodies.push(
  ["כתבה: קישור פנימי - נתיב מפוענח, אותה לשונית",
    sameHtml.includes('href="' + same + '"') && sameHtml.includes(">/n/afula/גבעת-המורה</a>.") &&
    !sameHtml.includes("target=") && !sameHtml.includes("nofollow") && !sameHtml.includes("%D7%92%D7%91%D7%A2%D7%AA</a>")],
  ["כתבה: קישור חיצוני - nofollow ולשונית חדשה, & מוברח",
    extHtml.includes('<a href="https://example.com/a?x=1&amp;y=2" dir="ltr" rel="noopener nofollow" target="_blank">https://example.com/a?x=1&amp;y=2</a>.')],
  ["כתבה: www ושורש האתר פנימיים",
    ab.html("https://www.shuknadlan.co.il/pricing").includes('dir="ltr">/pricing</a>') &&
    !ab.html("https://www.shuknadlan.co.il/pricing").includes("target=") &&
    ab.html("https://shuknadlan.co.il/") === '<p><a href="https://shuknadlan.co.il/" dir="ltr">shuknadlan.co.il</a></p>'],
  ["כתבה: http לאותו אתר, בלי העוגן בתווית",
    ab.html("http://SHUKNADLAN.CO.IL/about#team").includes('href="http://SHUKNADLAN.CO.IL/about#team"') &&
    ab.html("http://SHUKNADLAN.CO.IL/about#team").includes(">/about</a>") &&
    !ab.html("http://SHUKNADLAN.CO.IL/about#team").includes("target=")],
  ["כתבה: שאילתה מפוענחת",
    ab.html("https://shuknadlan.co.il/?q=%D7%93%D7%99%D7%A8%D7%94").includes(">/?q=דירה</a>")],
  ["כתבה: נתיב ארוך נחתך, וה-href וה-title מלאים",
    !!longAnchor && longAnchor[1] === longUrl && longAnchor[2] === "/article?slug=" + longSlug &&
    longAnchor[3].endsWith("\u2026") && longAnchor[3].length <= 64 && !longHtml.includes("target=")],
  ["כתבה: תגית ופריצת מאפיין נשארות טקסט",
    !xss.includes("<img") && !xss.includes("<script") && xss.includes("&lt;img") && xss.includes("&quot;") &&
    xss.includes('href="https://example.com/"') && !/<a\b[^>]*\son\w+=/i.test(xss)],
  ["כתבה: אחוזים של תגית בנתיב פנימי יוצאים מוברחים",
    ab.html("https://shuknadlan.co.il/%3Cscript%3E").includes(">/&lt;script&gt;</a>") &&
    !ab.html("https://shuknadlan.co.il/%3Cscript%3E").includes("<script>")],
  ["כתבה: כתובת של האתר בלי סכמה הופכת לקישור https פנימי",
    ab.html("נמצאת בדף:\nshuknadlan.co.il/prices. להערכה").includes('<a href="https://shuknadlan.co.il/prices" dir="ltr">/prices</a>. להערכה') &&
    ab.html("www.shuknadlan.co.il/about,").includes('href="https://www.shuknadlan.co.il/about"') &&
    ab.html("ב-shuknadlan.co.il/n/afula)").includes('ב-<a href="https://shuknadlan.co.il/n/afula"') &&
    !ab.html("shuknadlan.co.il/prices").includes("target=")],
  ["כתבה: בלי סכמה - רק האתר שלנו, ולא חלק ממארח, מייל או נתיב אחר",
    !ab.html("x@shuknadlan.co.il a.shuknadlan.co.il/x evil.com/shuknadlan.co.il shuknadlan.co.ilx my-shuknadlan.co.il/x example.com/prices").includes("<a")],
  ["כתבה: javascript, data, ואות שנדבקת לסכמה - בלי קישור", !schemes.includes("<a")],
  ["כתבה: מארח זר שנראה כמו האתר - חיצוני או טקסט",
    spoofAnchors.length >= 4 && spoofAnchors.every((a) => a.includes('rel="noopener nofollow"') && a.includes('target="_blank"'))],
  ["כתבה: userinfo לא הופך מארח זר לפנימי",
    ab.html("https://shuknadlan.co.il@evil.com/phish").includes("nofollow") &&
    !ab.html("https://shuknadlan.co.il@evil.com/phish").includes(">/phish</a>")],
  ["כתבה: סוגריים מאוזנים נשארים, סוגר מיותר נשאר בחוץ",
    ab.html("https://en.wikipedia.org/wiki/Real_estate_(Israel)").includes('href="https://en.wikipedia.org/wiki/Real_estate_(Israel)"') &&
    ab.html("(https://example.com/a)").includes('">https://example.com/a</a>)')],
  ["כתבה: קישור בפריט רשימה, ושני קישורים בפסקה",
    ab.html("- https://shuknadlan.co.il/pricing") === '<ul><li><a href="https://shuknadlan.co.il/pricing" dir="ltr">/pricing</a></li></ul>' &&
    ab.html("https://example.com/one https://shuknadlan.co.il/two").includes('target="_blank">https://example.com/one</a>') &&
    ab.html("https://example.com/one https://shuknadlan.co.il/two").includes('dir="ltr">/two</a>')],
  ["כתבה: לוכסן הפוך קוטע כתובת ולא מצמיד את האתר אליה",
    ab.html("https://evil.com\\@shuknadlan.co.il/secret").includes('href="https://evil.com"') &&
    ab.html("https://evil.com\\@shuknadlan.co.il/secret").includes("nofollow") &&
    !ab.html("https://evil.com\\@shuknadlan.co.il/secret").includes(">/secret</a>")],
  ["כתבה: השרת והדפדפן מקבלים אותו HTML",
    linkInner === ab.html(linkBody) &&
    articleSrc.includes("el('articleBody').innerHTML = window.ShukArticleBody.html(text)")],
);

/* ‏סוכן/ת, פרויקט, יזם ובעל/ת מקצוע: H1 ותוכן מהשרת, ונתונים מובנים */
const ldOf = (h: string) => {
  const m = h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
};
const agentPage = await serve("agent.html", "/agent?slug=a", { display_name: "דנה <לוי>", bio: null, license_number: "1" });
const agentMale = await serve("agent.html", "/agent?slug=a", {
  id: "m1", agency_id: "ag1", display_name: "תומר יצחק", gender: "male",
  name: "נדל\"ן עפולה", address: "חטיבה תשע 18 עפולה", review_count: 2, license_number: "1", bio: "ביו",
});
const agentOpen = await serve("agent.html", "/agent?slug=a", {
  id: "m2", agency_id: "ag1", display_name: "טל אטדגי", gender: null,
  name: "נדל\"ן עפולה", address: "חטיבה תשע 18 עפולה", review_count: 0, license_number: "1",
});
const guideLong = "מילה ".repeat(40).trim() + " סוףהמילהשנחתכתלאבאמצע";
const guidePage = await serve("article.html", "/article?slug=g", {
  slug: "g", category: "מדריכים", title: "מדריך", subtitle: "", body: guideLong,
});
const projPage = await serve("project.html", "/project?slug=a", { name: "מגדלי העמק", city: "עפולה", tagline: "ס", description: "על <הפרויקט>" });
const projBare = await serve("project.html", "/project?slug=a", { name: "מגדלי העמק", city: null, tagline: null, description: null });
const devPage = await serve("developer.html", "/developer?slug=a", { name: "יזם בע\"מ", city: "עפולה", tagline: null, description: "על החברה", logo_url: "/l.png" });
const proPage = await serve("professional.html", "/professional?slug=a", { slug: "a", advertiser_name: "רון", business_name: "שמאות רון", advertiser_type: "appraiser", target_region: "עפולה", headline: "שמאי מוסמך", description: "תיאור" });
bodies.push(
  ["סוכן/ת: H1 מוברח וביו ברירת מחדל בשרת", /id="profileName">דנה &lt;לוי&gt;<\/h1>/.test(agentPage) &&
    agentPage.includes('id="profileBio">סוכן/ת נדל״ן פעיל/ה באזור עפולה והעמק.</p>')],
  ["יועץ עם ביקורת: לשון זכר וחוות דעת", (agentMale.match(/<meta name="description" content="([^"]*)">/) || [])[1]
    === "תומר יצחק, יועץ נדל״ן בעפולה בנדל״ן עפולה: הנכסים הפעילים, חוות דעת של לקוחות ויצירת קשר ישירה בוואטסאפ."],
  ["בלי מגדר ובלי ביקורת: בלי יועץ/ת ובלי חוות דעת", (() => {
    const d = (agentOpen.match(/<meta name="description" content="([^"]*)">/) || [])[1];
    return d === "טל אטדגי מנדל״ן עפולה, תיווך נדל״ן בעפולה: הנכסים הפעילים ויצירת קשר ישירה בוואטסאפ."
      && !d.includes("יועץ/ת") && !d.includes("חוות דעת");
  })()],
  ["מדריך בלי תקציר: חיתוך על גבול מילה", (() => {
    const d = (guidePage.match(/name="description"[^>]*content="([^"]*)"/) || [])[1] || "";
    return d.length > 0 && d.length <= 155 && !d.includes("סוףהמילה") && !/[—–]/.test(d) && /מילה$/.test(d);
  })()],
  ["פרויקט: ApartmentComplex עם עיר, H1, סלוגן ותיאור נחשפים", ldOf(projPage)?.["@type"] === "ApartmentComplex" &&
    ldOf(projPage)?.address?.addressLocality === "עפולה" && /id="projectName">מגדלי העמק<\/h1>/.test(projPage) &&
    /id="projectTagline">ס<\/p>/.test(projPage) && /id="aboutSec">/.test(projPage) && projPage.includes("על &lt;הפרויקט&gt;")],
  ["פרויקט בלי תיאור: המקטע נשאר מוסתר", /id="aboutSec" hidden>/.test(projBare) && /id="projectTagline" hidden>/.test(projBare)],
  ["יזם: Organization עם לוגו, H1 ו'על החברה' בשרת", ldOf(devPage)?.["@type"] === "Organization" &&
    ldOf(devPage)?.logo === "https://shuknadlan.co.il/l.png" && /id="devName">יזם בע&quot;מ<\/h1>/.test(devPage) &&
    /id="devAbout">על החברה<\/div>/.test(devPage)],
  ["בעל/ת מקצוע: ProfessionalService עם employee, H1, כותרת ותיאור בשרת", ldOf(proPage)?.["@type"] === "ProfessionalService" &&
    ldOf(proPage)?.employee?.name === "רון" && ldOf(proPage)?.serviceType === "שמאי מקרקעין" &&
    /id="profileName">שמאות רון<\/h1>/.test(proPage) && /id="profilePerson">רון<\/span>/.test(proPage) &&
    /id="profileHeadline" dir="auto">שמאי מוסמך<\/span>/.test(proPage) &&
    /id="profileSub">/.test(proPage) && /id="aboutBlock">/.test(proPage)],
);

const PRESS_SLUG = "איך-זה-לא-קרה-קודם-מגזין-הבלוק";
const PRESS_TITLE = "איך זה לא קרה קודם? תומר יצחק ושוק נדל״ן במגזין הבלוק";
const PRESS_DESC = "ב-30 בנובמבר 2026 פרסם מגזין הבלוק כתבה על תומר יצחק ועל שוק נדל״ן, פלטפורמה למתווכים שמחברת ניהול, שיתופי פעולה, שיווק וגבריאלה בוואטסאפ.";
const PRESS_BODY = [
  "ב-30 בנובמבר 2026 פרסם מגזין הבלוק כתבה מאת קרן שרה חיות על תומר יצחק ועל שוק נדל״ן. הכותרת על השער: «איך זה לא קרה קודם?».",
  "",
  "הכתבה מתארת מציאות מוכרת למתווכים: הנכסים במקום אחד, הלקוחות במקום אחר, והפניות מתפזרות בין וואטסאפ, קבוצות ומערכות נפרדות. שוק נדל״ן מוצג שם כסביבת עבודה אחת: ניהול העסק, שיתופי פעולה בין משרדים, שיווק, וגבריאלה, עוזרת AI בוואטסאפ.",
  "",
  "«נכסים במקום אחד, לקוחות במקום אחר, והזדמנויות שנבלעות בין הודעות הוואטסאפ וקבוצות הפייסבוק.»",
  "> מתוך הכתבה במגזין הבלוק, מאת קרן שרה חיות.",
  "",
  "[הכתבה המלאה במגזין הבלוק](https://www.theblock.co.il/2026/11/30/shuk-nadlan-tomer-yitzhak/)",
  "",
  "רוצים לראות את הפלטפורמה מקרוב? [הפלטפורמה למתווכים](/for-brokers)",
].join("\n");
const pressHtml = ab.html(PRESS_BODY);
const pressPage = await serve("article.html", "/article?slug=" + encodeURIComponent(PRESS_SLUG), {
  slug: PRESS_SLUG, title: PRESS_TITLE, subtitle: PRESS_DESC,
  published_at: "2026-12-04T06:00:00+00:00", body: PRESS_BODY,
});
const pressLd = ldOf(pressPage) as { "@graph"?: Record<string, any>[] } | null;
const pressNodes = pressLd?.["@graph"] || [];
const pressArticle = pressNodes.find((n) => n["@type"] === "Article");
const pressPageNode = pressNodes.find((n) => n["@type"] === "WebPage");
bodies.push(
  ["סיכום הבלוק: ציטוט עם ייחוס, וקישורים עם הטקסט שאושר",
    pressHtml.includes("<blockquote>«נכסים במקום אחד, לקוחות במקום אחר, והזדמנויות שנבלעות בין הודעות הוואטסאפ וקבוצות הפייסבוק.»<footer>מתוך הכתבה במגזין הבלוק, מאת קרן שרה חיות.</footer></blockquote>") &&
    pressHtml.includes('<a href="https://www.theblock.co.il/2026/11/30/shuk-nadlan-tomer-yitzhak/" rel="noopener" target="_blank">הכתבה המלאה במגזין הבלוק</a>') &&
    pressHtml.includes('רוצים לראות את הפלטפורמה מקרוב? <a href="/for-brokers" class="nw">הפלטפורמה למתווכים</a>') &&
    !pressHtml.includes("nofollow") &&
    pressHtml.indexOf("הכתבה המלאה") < pressHtml.indexOf("הפלטפורמה למתווכים") &&
    !ab.html("[x](javascript:alert(1))").includes("<a")],
  ["סיכום הבלוק: H1 קצר, בלי כותרת משנה גלויה, וכותרת ותיאור כלשונם",
    pressPage.includes('<h1 class="title" id="articleTitle">איך זה לא קרה קודם?</h1>') &&
    pressPage.includes('id="articleSubtitle" hidden></p>') &&
    !pressPage.includes(`id="articleSubtitle">${PRESS_DESC}`) &&
    pressPage.includes(`<title>${PRESS_TITLE}</title>`) &&
    pressPage.includes(`id="metaDescription" content="${PRESS_DESC}"`) &&
    pressPage.includes(`id="ogTitle" content="${PRESS_TITLE}"`) &&
    pressPage.includes(pressHtml.slice(0, 80))],
  ["סיכום הבלוק: WebPage + Article, והמקור הוא NewsArticle בלי רישיון",
    pressNodes.length === 2 && !!pressPageNode && !!pressArticle &&
    pressArticle.headline === "איך זה לא קרה קודם?" &&
    pressArticle.name === PRESS_TITLE &&
    pressArticle.description === PRESS_DESC &&
    pressArticle.author?.["@type"] === "Organization" &&
    pressArticle.author?.name === "שוק נדל״ן" &&
    pressArticle.about?.["@type"] === "Person" &&
    pressArticle.about?.name === "תומר יצחק" &&
    Object.keys(pressArticle.about).sort().join() === "@type,name" &&
    pressArticle.isBasedOn?.["@type"] === "NewsArticle" &&
    pressArticle.isBasedOn?.datePublished === "2026-11-30" &&
    pressArticle.isBasedOn?.author?.name === "קרן שרה חיות" &&
    pressArticle.isBasedOn?.publisher?.name === "מגזין הבלוק" &&
    pressArticle.isBasedOn?.url === "https://www.theblock.co.il/2026/11/30/shuk-nadlan-tomer-yitzhak/" &&
    pressArticle.citation?.["@type"] === "NewsArticle" &&
    pressArticle.citation?.datePublished === "2026-11-30" &&
    pressPageNode.url === "https://shuknadlan.co.il/article?slug=" + encodeURIComponent(PRESS_SLUG) &&
    !JSON.stringify(pressLd).includes("3134355") &&
    !JSON.stringify(pressLd).includes("רישיון") &&
    !pressNodes.some((n) => n["@type"] === "NewsArticle")],
);
for (const [name, pass] of bodies) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

/* כותרת המשרד, ספירת הנכסים, ו-301 מ-/agency.html. הספירה נקראת רק
   כשיש Content-Range; מוק בלי הכותרת הזו משאיר את הדף בלי מספר. */
const agTitle = (ag.match(/<title>([^<]*)<\/title>/) || [])[1];
const agMeta = (ag.match(/<meta name="description" content="([^"]*)">/) || [])[1];
const agLd = agencyNode(ldOf(ag));
async function agencyCounted(row: Record<string, unknown>, range: string | null): Promise<string> {
  const page = readFileSync(new URL("../agency.html", import.meta.url), "utf8");
  globalThis.fetch = (async (input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    if (u.includes("/properties?")) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (range) headers["content-range"] = range;
      return new Response("[]", { status: 200, headers });
    }
    return new Response(JSON.stringify(row), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const ctx = { next: async () => new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } }) } as never;
  return (await handler(new Request("https://shuknadlan.co.il/agency?slug=adel"), ctx)).text();
}
const ADEL = {
  id: "adel",
  name: "אדל נכסים - פתרונות נדל״ן",
  description: "משרד מקומי.",
  address: "הולנד 12 עפולה",
};
const SP = {
  id: "sp",
  name: "s.p שיווק ניהול ומכירת נכסים",
  description: "משרד מקומי.",
  address: "יצחק נבון 3 עפולה",
};
const adelHtml = await agencyCounted(ADEL, "0-0/2");
const spHtml = await agencyCounted(SP, "0-0/2");
const oneHtml = await agencyCounted({ ...ADEL, description: "משרד מקומי." }, "0-0/1");
const noRange = await agencyCounted(ADEL, null);
const areasFirst = await agencyCounted({
  id: "avia",
  name: "אביה גולדברג - תיווך",
  description: null,
  address: "עפולה",
  specialty_areas: ["בית שאן", "גבעת המורה"],
}, null);
function metaOf(html: string): string {
  return (html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || "";
}
function titleOf(html: string): string {
  return (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
}
let redirected = false;
globalThis.fetch = (async () => { throw new Error("הפניה אינה קוראת למסד"); }) as typeof fetch;
const redir = await handler(new Request("https://shuknadlan.co.il/agency.html?slug=%D7%90%D7%93%D7%9C&utm=1"), {
  next: async () => { redirected = true; return new Response(PAGE, { headers: { "content-type": "text/html" } }); },
} as never);
const headRedir = await handler(new Request("https://shuknadlan.co.il/agency.html?slug=a", { method: "HEAD" }), {
  next: async () => new Response(PAGE, { headers: { "content-type": "text/html" } }),
} as never);
const agencyHead: [string, boolean][] = [
  ["משרד הדר: כותרת עם העיר מהכתובת", agTitle === "משרד הדר | משרד תיווך בעפולה - נכסים למכירה ולהשכרה | שוק נדל״ן"],
  ["בלי Content-Range: התיאור בלי מספר מומצא", !!agMeta && !agMeta.includes("נכסים פעילים") && agMeta.includes("פסקה א")],
  ["JSON-LD נשאר RealEstateAgent והתיאור שבו הוא על המשרד, לא שורת הספירה",
    Array.isArray(agLd?.["@type"]) && agLd["@type"].includes("RealEstateAgent") &&
    agLd?.description === "פסקה א פסקה <ב>" && agLd?.name === "משרד הדר"],
  ["אדל נכסים: כותרת (מתחת ל-65 תווים), בלי ספירת מודעות",
    /* ביקורת 5.11.2026: כותרת עד 65 תווים. שם ארוך מאבד את "משרד תיווך בעיר" ונשאר "שם | שוק נדל״ן" */
    titleOf(adelHtml) === "אדל נכסים - פתרונות נדל״ן | שוק נדל״ן"
    && !/\d+ נכס/.test(metaOf(adelHtml)) && metaOf(adelHtml).includes("משרד תיווך בעפולה") && !metaOf(adelHtml).includes("בדף הזה")],
  ["s.p: כותרת מתחת ל-65 תווים",
    titleOf(spHtml) === "s.p שיווק ניהול ומכירת נכסים | שוק נדל״ן"],
  ["נכס אחד: התיאור בלי ספירה", !/\d+ נכס/.test(metaOf(oneHtml)) && metaOf(oneHtml).includes("משרד תיווך")],
  ["בלי Content-Range גם כשיש id: בלי מספר", !metaOf(noRange).includes("נכסים פעילים")],
  ["כותרת מתחת ל-65 תווים גם כשהעיר נלקחת מהכתובת (גוברת על עיר ארוכה באזורי הפעילות)",
    titleOf(areasFirst) === "אביה גולדברג - תיווך | שוק נדל״ן" && metaOf(areasFirst).includes("משרד תיווך בעפולה")],
  ["/agency.html?slug= מופנה ל-/agency עם אותה שאילתה, בלי לקרוא למסד",
    redir.status === 301 && redir.headers.get("Location") === "/agency?slug=%D7%90%D7%93%D7%9C&utm=1" && !redirected],
  ["HEAD ל-/agency.html מופנה גם הוא",
    headRedir.status === 301 && headRedir.headers.get("Location") === "/agency?slug=a"],
];
const describe = (globalThis as { ShukAgencyPlace?: { description: (o: Record<string, unknown>) => string } }).ShukAgencyPlace!.description;
const countMeta = (sale: number, rent: number) => describe({
  name: "משרד הדר", city: "עפולה", address: "הנשיא 5", total: sale + rent, sale, rent,
  tagline: "", aboutFirst: "", hasPhone: true, hasAgents: true,
});
const bothCounts = countMeta(3, 2);
const oneSale = countMeta(1, 0);
const oneRent = countMeta(0, 1);
const saleAndOneRent = countMeta(3, 1);
const oneSaleAndRent = countMeta(1, 3);
const oneAndOne = countMeta(1, 1);
agencyHead.push(
  ["בלי ספירת מודעות בתיאור",
    [bothCounts, oneSale, oneRent, saleAndOneRent, oneSaleAndRent, oneAndOne, countMeta(4, 0)]
      .every((t) => !t.includes("נכס") && !t.includes("למכירה") && !t.includes("להשכרה"))
    && bothCounts.includes("משרד הדר, משרד תיווך בעפולה (הנשיא 5).")
    && bothCounts.includes("טלפון, וואטסאפ ויועצי הנדל״ן של המשרד.")
    && !bothCounts.includes("–")],
  ["נדלן-עפולה: הנוסח המאושר, בלי ספירה",
    describe({ slug: "נדלן-עפולה", name: "נדל\"ן עפולה", city: "עפולה", total: 81, sale: 22, rent: 59 })
      === "נדל״ן עפולה, משרד תיווך בעפולה (חטיבה תשע 18): מכירה והשכרה של דירות, בתים ונכסים מסחריים בעפולה והעמק. יועצי הנדל״ן של המשרד, טלפון ווואטסאפ ישיר."],
  ["הכותרת נשארת עם מקף רגיל", (() => {
    const titled = (globalThis as { ShukAgencyPlace?: { title: (n: string, c: string) => string } }).ShukAgencyPlace!.title("משרד הדר", "עפולה");
    return titled.includes(" - ") && !titled.includes("–") && !titled.includes("—");
  })()],
);
for (const [name, pass] of agencyHead) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

/* נכס: 404 כשאין רשומה, 503 בלי noindex כשהמסד נכשל, ושאר הדפים לא זזים. */
async function responseOf(url: string, status: number, body: unknown): Promise<Response> {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  ) as typeof fetch;
  return await handler(new Request(`https://shuknadlan.co.il${url}`), context());
}
resetLastGood();
const propDown = await responseOf("/property?id=11111111-1111-4111-8111-111111111111", 500, {});
const propDownHtml = await propDown.text();
const propMiss = await responseOf("/property?id=11111111-1111-4111-8111-111111111111", 406, { code: "PGRST116" });
const propMissHtml = await propMiss.text();
globalThis.fetch = (async () => {
  throw new Error("לא הייתה צריכה לצאת קריאה");
}) as typeof fetch;
const propBare = await handler(new Request("https://shuknadlan.co.il/property"), context());
const propBareHtml = await propBare.text();
const agencyDown = await responseOf("/agency?slug=a", 403, {});
const agencyDownHtml = await agencyDown.text();
const propHttp: [string, boolean][] = [
  ["נכס, מסד 500: 503, הגוף כמו שהוא, בלי noindex", propDown.status === 503 && propDownHtml === PAGE && !NOINDEX.test(propDownHtml)],
  ["נכס, מסד 500: no-store ו-Retry-After", propDown.headers.get("Cache-Control") === "no-store"
    && propDown.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && propDown.headers.get("Retry-After") === "60"],
  ["נכס חסר: 404 ו-noindex, פסקה ולא H1", propMiss.status === 404 && NOINDEX.test(propMissHtml)
    && propMissHtml.includes('class="prop-missing"') && !/<h1[^>]*>הנכס לא נמצא</.test(propMissHtml)],
  ["נכס חסר: no-store בלי Retry-After", propMiss.headers.get("Cache-Control") === "no-store" && !propMiss.headers.get("Retry-After")],
  ["‏/property בלי id: 404", propBare.status === 404 && NOINDEX.test(propBareHtml)],
  ["משרד, 403: נשאר 200 בלי שינוי", agencyDown.status === 200 && agencyDownHtml === PAGE],
];

async function redirectOf(url: string): Promise<Response> {
  globalThis.fetch = (async () => {
    throw new Error("לא הייתה צריכה לצאת קריאה");
  }) as typeof fetch;
  return await handler(new Request(`https://shuknadlan.co.il${url}`), context());
}
const agentBare = await redirectOf("/agent");
const agencyBare = await redirectOf("/agency.html");
const agentMiss = await responseOf("/agent?slug=nobody", 406, { code: "PGRST116" });
const agentMissHtml = await agentMiss.text();
const agencyMiss = await responseOf("/agency?slug=nobody", 406, { code: "PGRST116" });
const agencyMissHtml = await agencyMiss.text();
propHttp.push(
  ["‏/agent בלי slug: 301 ל-/agents", agentBare.status === 301 && agentBare.headers.get("Location") === "/agents"],
  ["‏/agency.html בלי slug: 301 ל-/agencies", agencyBare.status === 301 && agencyBare.headers.get("Location") === "/agencies"],
  ["סוכן שאינו קיים: 404 ו-noindex", agentMiss.status === 404 && NOINDEX.test(agentMissHtml)
    && !/<h1[^>]*>הסוכן לא נמצא</.test(agentMissHtml)],
  ["משרד שאינו קיים: 404 ו-noindex, בלי canonical", agencyMiss.status === 404 && NOINDEX.test(agencyMissHtml)
    && !CANONICAL.test(agencyMissHtml)],
);

/* מחיר, מאפיינים, משרד וסוכן/ת ב-HTML הראשון. שאילתת הסוכן/ת נפרדת. */
const VISIBLE =
  `<!doctype html><html><head><meta charset="UTF-8"><title>x</title></head><body>` +
  `<div id="loadingState">טוען</div><div id="propertyContent">` +
  `<div class="bento" id="bentoGrid"></div>` +
  `<h1 id="propTitle">-</h1>` +
  `<div class="hero-price" id="heroPrice" hidden><div class="num" id="heroPriceNum"></div><div class="sub" id="heroPriceSub"></div></div>` +
  `<span id="agentPriceLabel">מחיר</span><span id="agentPriceValue">-</span>` +
  `<div id="sbPriceLabel">מחיר</div><div id="sbPriceValue">-</div>` +
  `<div id="agencyName">-</div><div id="agentCardName">צוות שוק נדל״ן</div>` +
  `<div id="agentName" hidden></div>` +
  `<div id="specPills"></div>` +
  `<section id="highlightsSection" hidden><div id="highlightsList"></div></section>` +
  `</div></body></html>`;
const VISIBLE_ROW = {
  ...PROPERTY,
  price_per_sqm: "15000",
  rooms: "4.0",
  size_sqm: "100",
  features: ["parking", "mamad"],
  agent_id: "agent-1",
  agent2_name: "שותף <ב>",
  agencies: { name: "משרד הדר" },
};
async function visible(row: unknown, agent: unknown, agentStatus = 200): Promise<string> {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    const isAgent = u.includes("agency_members_public");
    return new Response(JSON.stringify(isAgent ? agent : row), {
      status: isAgent ? agentStatus : 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const res = await handler(new Request("https://shuknadlan.co.il/property?id=11111111-1111-4111-8111-111111111111"), {
    next: async () => new Response(VISIBLE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  } as never);
  return await res.text();
}
const seen = await visible(VISIBLE_ROW, { display_name: "דנה כהן" });
const commercial = await visible({
  ...VISIBLE_ROW, deal_type: "rent", category: "commercial", price_includes_vat: false, agent2_name: null,
}, { display_name: "" }, 500);
propHttp.push(
  ["מחיר ומשרד ב-HTML, H1 אחד", seen.includes("1,500,000 ₪") && seen.includes("מחיר מבוקש")
    && seen.includes(">משרד הדר<") && seen.includes(">דנה כהן<")
    && seen.includes("בשיתוף: שותף &lt;ב&gt;") && seen.includes(">חניה<") && seen.includes(">ממ״ד<")
    && seen.includes("100 מ״ר") && seen.includes("4 חדרים")
    && /<div class="hero-price" id="heroPrice">/.test(seen)
    && (seen.match(/<h1\b/g) || []).length === 1 && !seen.includes("הנכס לא נמצא")
    && /<body class="property-ready has-sticky-bar">/.test(seen)
    && seen.includes('id="bentoGrid" data-count="1"')
    && seen.includes('data-lcp="1" src="https://shuknadlan.co.il/a.jpg"')
    && seen.includes('rel="preload" as="image" href="https://shuknadlan.co.il/a.jpg"')
    && seen.includes(`rel="preconnect" href="https://obookujgolazrwycsiyn.supabase.co"`)
    && !seen.includes("<video")],
  ["מסחרי להשכרה: מע״מ וחודש, וכשל סוכן/ת לא מפיל את הדף", commercial.includes("שכר דירה חודשי")
    && commercial.includes("/ חודש") && commercial.includes("+ מע״מ") && commercial.includes(">משרד הדר<")],
);
const reel = await visible({
  ...VISIBLE_ROW,
  video_url: "https://cdn.example/property-videos/marketing-reel-a.mp4",
  video_poster_url: "https://cdn.example/poster.jpg",
  images: ["https://cdn.example/1.jpg", "https://cdn.example/2.jpg"],
}, { display_name: "דנה כהן" });
propHttp.push(
  ["שער סרטון ב-HTML בלי src, עם preload", reel.includes('class="bento-video-bg"')
    && reel.includes('src="https://cdn.example/poster.jpg"')
    && reel.includes('data-count="3"')
    && reel.includes('rel="preload" as="image" href="https://cdn.example/poster.jpg"')
    && reel.includes('rel="preconnect" href="https://cdn.example"')
    && !reel.includes("<video")],
  ["404 בלי חשיפת המודעה", !propMissHtml.includes("property-ready") && !propMissHtml.includes("bento-video-bg")],
);
const ORIG = "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/a.jpg?token=1";
const PATH = "https://obookujgolazrwycsiyn.supabase.co/storage/v1/render/image/public/property-images/a.jpg";
const R800 = `${PATH}?width=800&resize=contain&quality=70`;
const RSET = [400, 800, 1200, 1600].map((w) => `${PATH}?width=${w}&resize=contain&quality=70 ${w}w`).join(", ");
const amp = (s: string) => s.replace(/&/g, "&amp;");
const stored = await visible({
  ...VISIBLE_ROW,
  images: [ORIG, "https://cdn.example/2.jpg"],
}, { display_name: "דנה כהן" });
const storedReel = await visible({
  ...VISIBLE_ROW,
  video_url: "https://cdn.example/property-videos/marketing-reel-a.mp4",
  video_poster_url: ORIG,
  images: ["https://cdn.example/1.jpg"],
}, { display_name: "דנה כהן" });
propHttp.push(
  ["שער מהאחסון: render 800, srcset 1200, והמקור ב-og", stored.includes(`src="${amp(R800)}"`)
    && stored.includes(`srcset="${amp(RSET)}"`)
    && stored.includes('alt="4 חדרים למכירה בגבעת המורה, עפולה, תמונה 1 מתוך 2"')
    && stored.includes('sizes="(min-width:640px) 640px, 100vw"')
    && stored.includes(`data-full="${amp(ORIG)}"`)
    && stored.includes("this.removeAttribute('srcset')")
    && stored.includes(`rel="preload" as="image" href="${amp(R800)}"`)
    && stored.includes(`property="og:image" content="${ORIG}"`)
    && stored.includes(`"${ORIG}"`)
    && !stored.includes("<video")],
  ["שער סרטון מהאחסון: אותה כתובת ב-src וב-preload", storedReel.includes('class="bento-video-bg"')
    && storedReel.includes(`src="${amp(R800)}"`)
    && storedReel.includes(`rel="preload" as="image" href="${amp(R800)}"`)
    && storedReel.includes(`data-full="${amp(ORIG)}"`)
    && !storedReel.includes("<video")
    && !storedReel.includes("property-placeholder")],
);
const PLACEHOLDER = "/assets/property-placeholder.jpg";
const noPhoto = await visible({
  ...VISIBLE_ROW,
  images: [],
  agencies: { name: "משרד הדר", logo_url: "https://cdn.example/logo.png" },
}, { display_name: "דנה כהן" });
const videoBare = await visible({
  ...VISIBLE_ROW,
  images: [],
  video_url: "https://cdn.example/property-videos/reel.mp4",
  video_poster_url: null,
  agencies: { name: "משרד הדר" },
}, { display_name: "דנה כהן" });
const videoPoster = await visible({
  ...VISIBLE_ROW,
  images: [],
  video_url: "https://cdn.example/property-videos/reel.mp4",
  video_poster_url: "https://cdn.example/poster.jpg",
}, { display_name: "דנה כהן" });
const h1 = (html: string) => (html.match(/<h1\b[^>]*>([^<]*)<\/h1>/) || [])[1] || "";
const canon = (html: string) => (html.match(/rel="canonical" href="([^"]+)"/) || [])[1] || "";
const ogImage = (html: string) => (html.match(/property="og:image" content="([^"]+)"/) || [])[1] || "";
const jsonLd = (html: string) => (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "";
const preloadCount = (html: string, href: string) => html.split(`rel="preload" as="image" href="${href}"`).length - 1;
propHttp.push(
  ["בלי תמונה: img של הפלייסהולדר ו-preload מיד אחרי charset",
    noPhoto.includes(`class="hero-placeholder" data-lcp="1" src="${PLACEHOLDER}"`)
    && noPhoto.includes('width="1600" height="1000"')
    && noPhoto.includes('fetchpriority="high"')
    && noPhoto.includes('class="bento-cell bento-main bento-empty"')
    && noPhoto.includes('id="bentoGrid" data-count="1"')
    && noPhoto.includes('class="empty-logo" src="https://cdn.example/logo.png"')
    && noPhoto.includes("תמונות של הנכס יעלו בקרוב")
    && /<meta charset="UTF-8">\s*<link rel="preload" as="image" href="\/assets\/property-placeholder\.jpg" fetchpriority="high">/.test(noPhoto)
    && preloadCount(noPhoto, PLACEHOLDER) === 1
    && !noPhoto.includes("<video")],
  ["עם תמונה: אין preload של הפלייסהולדר, וה-preload של השער מיד אחרי charset",
    !seen.includes("property-placeholder")
    && seen.includes('rel="preload" as="image" href="https://shuknadlan.co.il/a.jpg"')
    && preloadCount(seen, PLACEHOLDER) === 0
    && /<meta charset="UTF-8">\s*<link rel="preconnect" href="https:\/\/obookujgolazrwycsiyn\.supabase\.co" crossorigin>[\s\S]*?<link rel="preload" as="image" href="https:\/\/shuknadlan\.co\.il\/a\.jpg" fetchpriority="high">/.test(seen)
    && seen.indexOf('rel="preload" as="image" href="https://shuknadlan.co.il/a.jpg"') < seen.indexOf("<title>")],
  ["סרטון בלי פוסטר: הפלייסהולדר נשאר, בלי תגית video",
    videoBare.includes('class="bento-cell bento-main bento-video"')
    && videoBare.includes(`src="${PLACEHOLDER}"`)
    && videoBare.includes('data-lcp="1"')
    && preloadCount(videoBare, PLACEHOLDER) === 1
    && !videoBare.includes("bento-empty")
    && !videoBare.includes("<video")],
  ["סרטון עם פוסטר: הפוסטר כמו שהיה, בלי פלייסהולדר",
    videoPoster.includes('class="bento-video-bg"')
    && videoPoster.includes('src="https://cdn.example/poster.jpg"')
    && videoPoster.includes('rel="preload" as="image" href="https://cdn.example/poster.jpg"')
    && !videoPoster.includes("property-placeholder")
    && !videoPoster.includes("<video")],
  ["הפלייסהולדר לא נוגע ב-title, ב-h1, ב-canonical, ב-og:image וב-JSON-LD",
    titleOf(noPhoto) === titleOf(seen)
    && h1(noPhoto) === h1(seen)
    && canon(noPhoto) === canon(seen)
    && ogImage(noPhoto) === "https://shuknadlan.co.il/assets/logo-shuknadlan.png"
    && !ogImage(noPhoto).includes("placeholder")
    && !jsonLd(noPhoto).includes("placeholder")
    && !jsonLd(noPhoto).includes("property-placeholder")
    && jsonLd(seen).includes("https://shuknadlan.co.il/a.jpg")],
);
resetLastGood();
const propGood = await responseOf("/property?id=11111111-1111-4111-8111-111111111111", 200, PROPERTY);
const propGoodHtml = await propGood.text();
const propStale = await responseOf("/property?id=11111111-1111-4111-8111-111111111111", 500, {});
const propStaleHtml = await propStale.text();
const agencyStale = await responseOf("/agency?slug=a", 500, {});
const agencyStaleHtml = await agencyStale.text();
propHttp.push(
  ["נכס, כשל אחרי הצלחה: 200 ואותו HTML", propStale.status === 200 && propStaleHtml === propGoodHtml && propGoodHtml !== PAGE && !propStale.headers.get("Retry-After")],
  ["משרד, כשל נשאר התשובה המקורית", agencyStale.status === 200 && agencyStaleHtml === PAGE],
);
const PROP = "11111111-1111-4111-8111-111111111111";
const MIXED = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
let gluedFetch = false;
let gluedNext = false;
globalThis.fetch = (async () => {
  gluedFetch = true;
  throw new Error("לא הייתה צריכה לצאת קריאה");
}) as typeof fetch;
const glued = await handler(
  new Request(`https://shuknadlan.co.il/property?id=${PROP}%D7%A9%D7%95%D7%A7&utm_source=fb&fbclid=abc`),
  { next: async () => { gluedNext = true; return new Response(PAGE, { headers: { "content-type": "text/html" } }); } } as never,
);
const gluedLoc = glued.headers.get("Location") || "";
const gluedParams = new URLSearchParams(gluedLoc.split("?")[1] || "");
let upperNext = false;
const upper = await handler(
  new Request(`https://shuknadlan.co.il/property.html?id=${MIXED.toUpperCase()}&utm=1`, { method: "HEAD" }),
  { next: async () => { upperNext = true; return new Response(PAGE, { headers: { "content-type": "text/html" } }); } } as never,
);
let bareFetch = false;
globalThis.fetch = (async () => {
  bareFetch = true;
  return new Response("{}", { status: 500, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const garbage = await handler(new Request("https://shuknadlan.co.il/property?id=not-a-uuid"), context());
const garbageHtml = await garbage.text();
propHttp.push(
  ["מזהה עם זנב: 301 ל-UUID נקי, עם utm ו-fbclid, בלי מסד",
    glued.status === 301 && !gluedFetch && !gluedNext
    && gluedLoc.startsWith("/property?")
    && gluedParams.get("id") === PROP
    && gluedParams.get("utm_source") === "fb"
    && gluedParams.get("fbclid") === "abc"
    && glued.headers.get("Cache-Control") === "public, max-age=3600"
    && glued.headers.get("Netlify-CDN-Cache-Control") === "public, max-age=3600"],
  ["UUID באותיות גדולות מ-/property.html: 301 לכתובת בלי סיומת",
    upper.status === 301 && upper.headers.get("Location") === `/property?id=${MIXED}&utm=1` && !upperNext],
  ["מזהה בלי UUID: 404 ולא 503, בלי קריאה למסד",
    garbage.status === 404 && !bareFetch && NOINDEX.test(garbageHtml)
    && !garbage.headers.get("Retry-After")],
);
const OFFICE = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "משרד",
  house_number: "25",
  street: "המלאכה",
  address: "המלאכה 25",
  city: "עפולה",
  city_id: "afula",
  images: ["/a.jpg"],
  price: 900000,
  deal_type: "sale",
  property_type: "משרדים",
  status: "active",
  size_sqm: "80",
  floor: 2,
  neighborhoods: { name: "אזור התעשייה" },
};
async function renderRouted(row: Record<string, unknown>, list: unknown): Promise<string> {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    const body = u.includes("order=id.asc") ? list : row;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const res = await handler(new Request("https://shuknadlan.co.il/property?id=11111111-1111-4111-8111-111111111111"), {
    next: async () => new Response(PROP_PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  } as never);
  return res.text();
}
const aloneHtml = await renderRouted(OFFICE, [OFFICE]);
const twinHtml = await renderRouted(OFFICE, [OFFICE, {
  ...OFFICE, id: "22222222-2222-4222-8222-222222222222", size_sqm: "140",
}]);
const airHtml = await renderRouted({ ...OFFICE, air_directions: ["צפון", "דרום"], living_room_sqm: 32, size_sqm: null, price: 1650000, rooms: "5" }, []);
const tabTitle = (h: string) => (h.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
const descOf = (h: string) => (h.match(/<meta name="description" content="([^"]*)">/) || [])[1] || "";
const aloneTitle = tabTitle(aloneHtml);
const twinTitle = tabTitle(twinHtml);
const airDesc = descOf(airHtml);
const aloneDesc = descOf(aloneHtml);
const rentHtml = await renderRouted({ ...OFFICE, deal_type: "rent", price: 3500 }, [OFFICE]);
const rentDesc = descOf(rentHtml);
const freeHtml = await renderRouted(
  { ...OFFICE, price: null },
  [OFFICE, { ...OFFICE, id: "22222222-2222-4222-8222-222222222222", price: null, size_sqm: "140" }],
);
const freeTitle = tabTitle(freeHtml);
const NOSTREET = {
  ...OFFICE,
  street: null,
  address: null,
  house_number: null,
  title: "משרד להשכרה בעפולה",
  neighborhoods: { name: "מרכז העיר" },
};
const nostreetAloneHtml = await renderRouted(NOSTREET, [NOSTREET]);
const nostreetTwinHtml = await renderRouted(NOSTREET, [
  NOSTREET,
  { ...NOSTREET, id: "33333333-3333-4333-8333-333333333333", size_sqm: "40", price: 2000 },
]);
propHttp.push(
  ["כותרת יחידה בלי מבדיל", aloneTitle === "משרדים בהמלאכה 25, עפולה | שוק נדל״ן"],
  ["כותרת כפולה מקבלת שטח, וה-H1 נשאר בלי מבדיל",
    twinTitle.includes("80 מ״ר") && !twinTitle.includes("140")
    && /<h1 class="prop-title" id="propTitle">משרדים בהמלאכה 25, עפולה<\/h1>/.test(twinHtml)],
  ["תיאור: מחיר, שטח ורחוב בלי מספר בית, ואז סוג העסקה",
    aloneDesc.includes("המלאכה") && !aloneDesc.includes("25")
    && aloneDesc.includes("80 מ״ר")
    && aloneDesc.includes("משרד למכירה באזור התעשייה. תמונות, מפה ופנייה ישירה דרך האתר.")
    && !aloneDesc.includes("פרטי קשר")
    && !aloneDesc.includes("למכירה/להשכרה")
    && !aloneDesc.includes(" · .")],
  ["כיווני אוויר וסלון אינם בתיאור",
    !airDesc.includes("כיווני אוויר") && !airDesc.includes("סלון")
    && airDesc.includes("משרד למכירה באזור התעשייה. תמונות, מפה ופנייה ישירה דרך האתר.")],
  ["השכרה: מילה אחת, לא למכירה",
    rentDesc.includes("משרד להשכרה באזור התעשייה. תמונות, מפה ופנייה ישירה דרך האתר.")
    && !rentDesc.includes("למכירה")],
  ["בלי מחיר: אין ₪0 בכותרת",
    freeTitle.includes("80 מ״ר") && !freeTitle.includes("₪0") && !freeTitle.includes("₪")],
  ["בלי רחוב, כותרת יחידה: אין מבדיל",
    tabTitle(nostreetAloneHtml) === "משרד להשכרה בעפולה | שוק נדל״ן"],
  ["בלי רחוב, כותרת כפולה: מבדיל שטח",
    tabTitle(nostreetTwinHtml).includes("80 מ״ר") && tabTitle(nostreetTwinHtml).includes("משרד להשכרה בעפולה")],
);
const titles = (globalThis as unknown as {
  ShukListingTitle: {
    pageTitle: (base: string, suffix: string) => string;
    siblingFilter: (row: Record<string, unknown>) => string;
    pgQuoted: (value: string) => string;
  };
}).ShukListingTitle;
const longBase = "דירה 4 חד׳ ברחוב הארוך מאוד " + "א".repeat(80);
const brand = " | שוק נדל״ן";
const suf = " · 80 מ״ר";
const priceSuf = " · 115 מ״ר · קומה 7 · למכירה · ₪1,440,000";
const clamped = titles.pageTitle(longBase, "");
const withSuffix = titles.pageTitle(longBase, suf);
const priced = titles.pageTitle(longBase, priceSuf);
const spaced = titles.pageTitle("דירה   4   חד׳", "");
const short = titles.pageTitle("דירה קצרה", suf);
const bumpy = titles.pageTitle("דירה " + "א ".repeat(60), "");
const street = 'מערב העיר (שיכון, "גאולים")';
const quoted = titles.siblingFilter({
  city: "עפולה", property_type: "דירה", streetName: street, neighborhood: "",
});
const noStreet = titles.siblingFilter({
  city: "עפולה", property_type: "דירה", streetName: "", neighborhood: "גבעת המורה",
});
const clientSrc = readFileSync(new URL("../assets/property.js", import.meta.url), "utf8");
propHttp.push(
  ["כותרת ארוכה: נחתך רק הבסיס, הסיומת והמותג נשארים",
    clamped.length <= 90 && clamped.endsWith(brand) && clamped.includes("…") && !clamped.endsWith("…")
    && !/\s…/.test(clamped)
    && withSuffix.length <= 90 && withSuffix.endsWith("80 מ״ר" + brand) && withSuffix.includes("…")
    && !/\s…/.test(withSuffix)
    && priced.length <= 90 && priced.endsWith("₪1,440,000" + brand) && priced.includes("קומה 7")
    && short === "דירה קצרה · 80 מ״ר | שוק נדל״ן"
    && bumpy.length <= 90 && bumpy.endsWith(brand) && !/\s…/.test(bumpy)
    && spaced === "דירה 4 חד׳ | שוק נדל״ן"],
  ["רחוב עם פסיק וסוגריים מצוטט ב-or",
    quoted.includes("street.eq." + titles.pgQuoted(street))
    && quoted.includes(encodeURIComponent('"' + street.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'))
    && !quoted.includes("street.eq." + encodeURIComponent(street) + ",")],
  ["בלי רחוב: עיר, סוג, רחוב ריק, בלי שכונה",
    noStreet.includes("street.is.null") && noStreet.includes("address.is.null")
    && !noStreet.includes("neighborhoods")
    && noStreet.includes("city=eq." + encodeURIComponent("עפולה"))
    && noStreet.includes("property_type=eq." + encodeURIComponent("דירה"))
    && noStreet.includes("order=id.asc")],
  ["הלקוח קורא לאותו pageTitle",
    clientSrc.includes("ShukListingTitle.pageTitle") && !clientSrc.includes("function documentTitleWithSuffix")],
);
/* צורת השאילתה נבדקת למעלה בלי רשת. הקריאה ל-PostgREST רצה רק
   כש-RUN_NETWORK_TESTS=1, כדי ש-CI לא ייפול על 400 מזדמן. */
if (process.env.RUN_NETWORK_TESTS === "1") {
  const ANON = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
  const liveHeaders = { apikey: ANON, Authorization: `Bearer ${ANON}`, Accept: "application/json" };
  const liveUrl = "https://obookujgolazrwycsiyn.supabase.co/rest/v1/properties?" + noStreet + "&offset=0";
  const liveRes = await realFetch(liveUrl, { headers: liveHeaders });
  const liveText = await liveRes.text();
  let liveRows: unknown = null;
  try { liveRows = JSON.parse(liveText); } catch { liveRows = null; }
  const brokenUrl = liveUrl + "&neighborhoods.name=eq." + titles.pgQuoted("גבעת המורה");
  const brokenRes = await realFetch(brokenUrl, { headers: liveHeaders });
  const brokenText = await brokenRes.text();
  propHttp.push(
    ["שאילתת אחים בלי רחוב חיה: 200 ומערך, לא PGRST108",
      liveRes.status === 200 && Array.isArray(liveRows) && !liveText.includes("PGRST108")
      && !noStreet.includes("neighborhoods")],
    ["neighborhoods.name בלי embed: 400 PGRST108",
      brokenRes.status === 400 && brokenText.includes("PGRST108")],
  );
}
for (const [name, pass] of propHttp) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}
if (process.env.RUN_NETWORK_TESTS !== "1") {
  console.log("· דילוג על PostgREST (הגדר RUN_NETWORK_TESTS=1)");
}

const richPage = readFileSync(new URL("../agency.html", import.meta.url), "utf8");
globalThis.fetch = (async (input: string | URL | Request) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.includes("agency_ratings_public")) {
    return new Response(JSON.stringify({ score: null, review_count: 0 }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("market_deals")) {
    return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "0-0/12" } });
  }
  if (u.includes("agency_members_public")) {
    return new Response(JSON.stringify([
      { id: "m1", slug: "dana", display_name: "דנה לוי", role: "manager", phone_e164: "972501234567", license_number: "9", has_ethics_badge: true },
    ]), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("/properties?") && u.includes("select=id&")) {
    return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "0-0/1" } });
  }
  if (u.includes("/properties?")) {
    return new Response(JSON.stringify([{
      id: "11111111-1111-4111-8111-111111111111",
      title: "דירה בהולנד", price: 1000000, deal_type: "sale",
      property_type: "דירה", city: "עפולה", street: "הולנד", rooms: 4, images: [],
    }]), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({
    id: "ag", name: "אדל נכסים", description: null, address: "הולנד 12 עפולה",
    tagline: "פתרונות נדלן", specialty_areas: ["עפולה"], specialties: ["residential_sale"],
  }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const officeRes = await handler(new Request("https://shuknadlan.co.il/agency?slug=adel"), {
  next: async () => new Response(richPage, { headers: { "content-type": "text/html; charset=utf-8" } }),
} as never);
const officeHtml = await officeRes.text();
let richLd: Record<string, any> | null = null;
try { richLd = JSON.parse(officeHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]); } catch { richLd = null; }
const richBiz = agencyNode(richLd);
const richCrumbs = richLd?.["@graph"]?.find((n: { "@type": string }) => n["@type"] === "BreadcrumbList");
const richList = richLd?.["@graph"]?.find((n: { "@type": string }) => n["@type"] === "ItemList");
const richSeo: [string, boolean][] = [
  ["JSON-LD של משרד נפרס", !!richBiz && Array.isArray(richCrumbs?.itemListElement) && richCrumbs.itemListElement.length >= 3],
  ["טלפון ויישוב בנתונים, בלי sameAs", richBiz?.telephone === "+972501234567" && richBiz?.address?.addressLocality === "עפולה" && richBiz?.sameAs === undefined],
  ["יועץ עם קישור לדף שלו", richBiz?.employee?.[0]?.url === "https://shuknadlan.co.il/agent?slug=dana"],
  ["רשימת נכסים עם קישור למודעה", richList?.itemListElement?.[0]?.url === "https://shuknadlan.co.il/property?id=11111111-1111-4111-8111-111111111111"],
  ["יועץ ונכס ב-HTML, בלי משפטי החסר", officeHtml.includes('href="/agent?slug=dana"') && officeHtml.includes('href="/property?id=11111111-1111-4111-8111-111111111111"')
    && !officeHtml.includes("המשרד לא נמצא") && !officeHtml.includes("לא נמצאו נכסים") && officeHtml.includes("להתקשר למשרד")],
  ["משרד בעפולה מקשר למתווכים בעפולה", officeHtml.includes('<a href="/afula/מתווכים">מתווכים בעפולה</a>')
    && !/id="agencyBrokersLink"[^>]*\bhidden\b/.test(officeHtml)],
  ["כרטיס יועץ: השם הוא הקישור, והכפתורים אחים שלו", (() => {
    const nameAt = officeHtml.indexOf('class="team-name" href="/agent?slug=dana"');
    const nameEnd = nameAt < 0 ? -1 : officeHtml.indexOf("</a>", nameAt);
    const badgeAt = officeHtml.indexOf('class="qb-badge"');
    const waAt = officeHtml.indexOf('class="ta-wa"');
    const between = nameAt < 0 || nameEnd < 0 ? "" : officeHtml.slice(nameAt, nameEnd);
    return nameAt > 0 && nameEnd > nameAt && badgeAt > nameEnd && waAt > nameEnd
      && officeHtml.includes('class="ta-tel"') && officeHtml.includes("> חיוג<")
      && officeHtml.includes("ניהול המשרד") && officeHtml.includes("רישיון")
      && !/<a[^>]*class="team-card"/.test(officeHtml)
      && !/<(a|button)\b/.test(between);
  })()],
  ["סרגל המדדים ותגית העסקאות בשרת",
    /id="statGrid"[^>]*data-ssr="1"/.test(officeHtml) && officeHtml.includes("נכס פעיל")
    && officeHtml.includes("ניסיון מוכח בסגירת עסקאות")],
  ["שליפות משניות שהצליחו: 200 והדף נשמר", officeRes.status === 200 && officeRes.headers.get("Cache-Control") !== "no-store"],
];
globalThis.fetch = (async (input: string | URL | Request) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.includes("agency_members_public")) return new Response("no", { status: 500 });
  if (u.includes("/properties?")) return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "0-0/1" } });
  if (u.includes("agency_ratings_public")) return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  return new Response(JSON.stringify({ id: "ag", name: "משרד", address: "עפולה" }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const downMembers = await handler(new Request("https://shuknadlan.co.il/agency?slug=adel"), {
  next: async () => new Response(richPage, { headers: { "content-type": "text/html; charset=utf-8" } }),
} as never);
richSeo.push(
  ["כשל בשליפת הצוות: 200 ו-no-store, עם כותרת", downMembers.status === 200
    && downMembers.headers.get("Cache-Control") === "no-store"
    && downMembers.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && (await downMembers.text()).includes("משרד | משרד תיווך בעפולה - נכסים למכירה ולהשכרה | שוק נדל״ן")],
);
const manySale = Array.from({ length: 10 }, () => ({ deal_type: "sale", property_type: "דירה", category: "residential" }));
const manyRent = Array.from({ length: 4 }, () => ({ deal_type: "rent", property_type: "דירה", category: "residential" }));
globalThis.fetch = (async (input: string | URL | Request) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.includes("select=deal_type")) {
    return new Response(JSON.stringify([...manySale, ...manyRent]), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("market_deals")) {
    return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "0-0/0" } });
  }
  if (u.includes("agency_members_public")) {
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("agency_ratings_public")) {
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("/properties?")) {
    return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "0-11/14" } });
  }
  return new Response(JSON.stringify({
    id: "ag", name: "משרד הדר", description: "משרד מקומי.", address: "הנשיא 5 עפולה",
  }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const manyRes = await handler(new Request("https://shuknadlan.co.il/agency?slug=adel"), {
  next: async () => new Response(richPage, { headers: { "content-type": "text/html; charset=utf-8" } }),
} as never);
const manyMeta = metaOf(await manyRes.text());
richSeo.push(
  ["מעל 12 נכסים: התיאור בלי ספירה, עם העיר והכתובת",
    !/\d+ נכס/.test(manyMeta) && manyMeta.includes("משרד הדר, משרד תיווך בעפולה (הנשיא 5 עפולה).")],
);
for (const [name, pass] of richSeo) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

const stripPage = `<!doctype html><html><head><title>x</title></head><body>
<a class="panel agency-strip" id="agencyStrip"><div id="agencyName">-</div><div id="agentName" hidden></div></a>
<h1 id="propTitle">-</h1><div id="propAddress"></div><div id="propDescription"></div><div id="bentoGrid"></div>
<div id="heroPriceNum"></div><div id="heroPriceSub"></div><div id="agentPriceLabel"></div><div id="agentPriceValue"></div>
<div id="sbPriceLabel"></div><div id="sbPriceValue"></div><div id="agentCardName"></div>
</body></html>`;
globalThis.fetch = (async (input: string | URL | Request) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.includes("agency_members_public")) {
    return new Response(JSON.stringify({ display_name: "דנה" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.includes("offset=")) return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  return new Response(JSON.stringify({
    id: "11111111-1111-4111-8111-111111111111", title: "דירה", city: "עפולה", street: "הרצל",
    price: 1000000, deal_type: "sale", status: "active", images: [], agencies: { name: "אדל נכסים", slug: "adel", logo_url: null },
  }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const stripRes = await handler(new Request("https://shuknadlan.co.il/property?id=11111111-1111-4111-8111-111111111111"), {
  next: async () => new Response(stripPage, { headers: { "content-type": "text/html" } }),
} as never);
const stripOut = await stripRes.text();
richSeo.push(
  ["רצועת המשרד בדף נכס היא קישור אל דף המשרד",
    /<a\b[^>]*\bid="agencyStrip"[^>]*\bhref="\/agency\?slug=adel"/.test(stripOut)],
);
for (const [name, pass] of richSeo.slice(-1)) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

/* ---------------------------------------------------------------------------
   ‏property_page_bundle: סבב אחד למסד, ושני הסבבים כגיבוי
   ---------------------------------------------------------------------------
   ‏הכשל כאן שקט לשני הכיוונים: גיבוי שרץ תמיד מחזיר את הסבב השני בלי שאיש
   ישים לב, וגיבוי שלא רץ כשהפונקציה חסרה מפיל כל דף נכס ל-503. */
const BUNDLE_ID = "11111111-1111-4111-8111-111111111111";
const BUNDLE_PROP = {
  title: "דירה", city: "עפולה", city_id: "afula", street: "הרצל", house_number: "12", property_type: "דירה",
  rooms: 4, price: 1000000, deal_type: "sale", status: "active", images: [],
  agent_id: "ag1", agencies: { name: "אדל נכסים", slug: "adel", logo_url: null },
  neighborhoods: { name: "גבעת המורה", is_planned: false },
};
const sibling = (id: string, price: number) => ({
  id, city: "עפולה", street: "הרצל", house_number: "12", property_type: "דירה",
  rooms: 4, price, deal_type: "sale", title: "דירה",
});
async function bundleRun(reply: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  resetLastGood();
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const u = String(input instanceof Request ? input.url : input);
    calls.push(u);
    return await reply(u, init);
  }) as typeof fetch;
  const res = await handler(new Request(`https://shuknadlan.co.il/property?id=${BUNDLE_ID}`), {
    next: async () => new Response(stripPage, { headers: { "content-type": "text/html" } }),
  } as never);
  return { res, html: await res.text(), calls, timing: res.headers.get("Server-Timing") || "" };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const full = await bundleRun(() => json({
  found: true, property: BUNDLE_PROP, agent_display: "דנה לוי",
  siblings: [sibling(BUNDLE_ID, 1000000), sibling("22222222-2222-4222-8222-222222222222", 1200000)],
  hoods: [{ name: "גבעת המורה", city_slug: "afula", slug: "גבעת-המורה", props: 3 }],
}));
const gone = await bundleRun(() => json({ found: false }));
const absent = await bundleRun((u) => {
  if (u.includes("rpc/property_page_bundle")) return json({ code: "PGRST202" }, 404);
  if (u.includes("agency_members_public")) return json({ display_name: "דנה" });
  if (u.includes("offset=")) return json([]);
  if (u.includes("neighborhood_pages_public")) return json({}, 406);
  return json(BUNDLE_PROP);
});
const slow = await bundleRun((_u, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  })
);
const down = await bundleRun(() => json({ message: "upstream" }, 503));
/* משרד שהמסד נכשל עליו יוצא כמו שהוא - ואסור שה-CDN ישמור אותו */
globalThis.fetch = (async () => json({}, 500)) as typeof fetch;
globalThis.fetch = (async () => json({}, 406)) as typeof fetch;
const articleGone = await handler(new Request("https://shuknadlan.co.il/article?slug=x"), {
  next: async () => new Response(PAGE, { headers: { "content-type": "text/html", etag: '"static"' } }),
} as never);
/* עותק אחרון בזמן כשל: קודם הצלחה שנשמרת, ואז 503 מהמסד על אותה כתובת */
resetLastGood();
const withEtag = { next: async () => new Response(stripPage, { headers: { "content-type": "text/html", etag: '"static"', "last-modified": "x" } }) } as never;
globalThis.fetch = (async () => json({ found: true, property: BUNDLE_PROP, siblings: [], hoods: [] })) as typeof fetch;
const filled = await handler(new Request(`https://shuknadlan.co.il/property?id=${BUNDLE_ID}`), withEtag);
globalThis.fetch = (async () => json({}, 503)) as typeof fetch;
const stale = await handler(new Request(`https://shuknadlan.co.il/property?id=${BUNDLE_ID}`), withEtag);
globalThis.fetch = (async () => json({}, 500)) as typeof fetch;
const agencyUnfilled = await handler(new Request("https://shuknadlan.co.il/agency?slug=a"), context());
const bundleChecks: [string, boolean][] = [
  ["מטמון: הפונקציה מוגדרת cache manual, אחרת כותרת ה-CDN אינה חלה",
    (ogConfig as { cache?: string }).cache === "manual"],
  ["מטמון: דף נכס שמולא נשמר לדקה, והמפתח הוא id ו-slug בלבד",
    full.res.headers.get("Netlify-CDN-Cache-Control") === "public, max-age=60, stale-while-revalidate=300"
      && full.res.headers.get("Netlify-Vary") === "query=id|slug"],
  ["מטמון: 404, 503 ודף שלא מולא אינם נשמרים ב-CDN",
    gone.res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
      && slow.res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
      && agencyUnfilled.headers.get("Netlify-CDN-Cache-Control") === "no-store"
      && (await agencyUnfilled.text()) === PAGE],
  ["מטמון: 'אין רשומה' ב-200 (כתבה) אינו נשמר",
    articleGone.status === 200 && NOINDEX.test(await articleGone.text())
      && articleGone.headers.get("Netlify-CDN-Cache-Control") === "no-store"],
  ["מטמון: המסלול הישן (דף שעלול לצאת חלקי) אינו נשמר",
    absent.res.status === 200 && absent.res.headers.get("Netlify-CDN-Cache-Control") === "no-store"],
  ["מטמון: דף שמולא אינו נושא את ה-ETag של הקובץ הסטטי",
    filled.status === 200 && filled.headers.get("etag") === null && filled.headers.get("last-modified") === null],
  ["מטמון: העותק האחרון בזמן כשל יוצא 200 ואינו נשמר ב-CDN",
    stale.status === 200 && stale.headers.get("Netlify-CDN-Cache-Control") === "no-store"],
  ["bundle: קריאה אחת למסד, והיא ל-property_page_bundle",
    full.calls.length === 1 && full.calls[0].includes(`rpc/property_page_bundle?p_id=${BUNDLE_ID}`)],
  ["bundle: הכותרת, המבדיל מהאחים ושם הסוכן/ת מהתשובה האחת",
    full.res.status === 200 && /<h1 id="propTitle">דירה 4 חד׳ בהרצל 12, עפולה<\/h1>/.test(full.html)
      && /<title>[^<]*₪1,000,000[^<]*<\/title>/.test(full.html) && full.html.includes("דנה לוי")],
  ["bundle: Server-Timing אומר origin, db במסלול bundle, ו-total",
    /^origin;dur=[\d.]+, db;dur=[\d.]+;desc="bundle", total;dur=[\d.]+$/.test(full.timing)],
  ["bundle: found=false הוא 404 עם noindex, בלי סבב נוסף",
    gone.res.status === 404 && NOINDEX.test(gone.html) && gone.calls.length === 1],
  ["bundle: פונקציה שאינה במסד (404) אינה 'אין נכס' - שני הסבבים הישנים ממלאים",
    absent.res.status === 200 && CANONICAL.test(absent.html) && !NOINDEX.test(absent.html)
      && absent.calls.length > 1 && /desc="legacy"/.test(absent.timing)],
  ["bundle: timeout הוא 503 בלי noindex ובלי סבב נוסף",
    slow.res.status === 503 && !NOINDEX.test(slow.html) && slow.calls.length === 1],
  ["bundle: 5xx מהמסד הוא 503 בלי noindex ובלי סבב נוסף",
    down.res.status === 503 && !NOINDEX.test(down.html) && down.calls.length === 1],
];
for (const [name, pass] of bundleChecks) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

/* ---------------------------------------------------------------------------
   פירורי לחם בלי פריט אמצעי בלי כתובת, ו"נכסים דומים" במדרג
   ---------------------------------------------------------------------------
   ‏9.12.2026: 43 מתוך 358 נכסים פעילים נשאו BreadcrumbList עם פריט בלי `item`
   באמצע (עיר בלי דף, או שכונה שאינה במילון עפולה), וגוגל פוסלת כך את כל הפירור.
   ובלוק "נכסים דומים" יצא ריק מה-HTML הראשון אצל 44% מהנכסים. */
const simPage = `<!doctype html><html><head><title>x</title></head><body>
<nav id="propCrumbs" hidden></nav><h1 id="propTitle">-</h1><div id="propAddress"></div><div id="propDescription"></div>
<section id="similarSection" hidden><h2 id="similarTitle">נכסים דומים שעשויים לעניין אתכם</h2><div id="similarScroll"></div></section>
</body></html>`;
const simRows = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `3333333${i}-3333-4333-8333-333333333333`, title: `דירה ${i}`, price: 1000000 + i, deal_type: "sale",
  property_type: "דירה", city: "נוף הגליל", images: [],
}));
async function simRun(bundle: Record<string, unknown>) {
  resetLastGood();
  globalThis.fetch = (async () => json(bundle)) as typeof fetch;
  const res = await handler(new Request(`https://shuknadlan.co.il/property?id=${BUNDLE_ID}`), {
    next: async () => new Response(simPage, { headers: { "content-type": "text/html" } }),
  } as never);
  const html = await res.text();
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
  const crumbs = ld["@graph"].find((n: { "@type": string }) => n["@type"] === "BreadcrumbList").itemListElement as
    { position: number; name: string; item?: string }[];
  return { html, crumbs };
}
const noHub = { ...BUNDLE_PROP, city: "נוף הגליל", neighborhoods: null };
const noHubRun = await simRun({ found: true, property: noHub, siblings: [], hoods: [], similar: simRows(4), similar_scope: "city" });
const hoodDb = await simRun({
  found: true, property: { ...BUNDLE_PROP, city: "עפולה", neighborhoods: { name: "עפולה עילית", is_planned: false } },
  siblings: [], hoods: [{ name: "עפולה עילית", city_slug: "afula", slug: "עפולה-עילית", props: 3 }],
  similar: simRows(3), similar_scope: "hood_deal",
});
const hoodNoPage = await simRun({
  found: true, property: { ...BUNDLE_PROP, city: "אומן", neighborhoods: { name: "שכונה בלי דף", is_planned: false } },
  siblings: [], hoods: [], similar: [], similar_scope: null,
});
const legacyScope = await simRun({ found: true, property: BUNDLE_PROP, siblings: [], hoods: [], similar: simRows(3) });
const sparse = await simRun({ found: true, property: BUNDLE_PROP, siblings: [], hoods: [], similar: simRows(2), similar_scope: "city" });
const allLinked = (r: { crumbs: { item?: string }[] }) => r.crumbs.slice(0, -1).every((c) => !!c.item);
const simChecks: [string, boolean][] = [
  ["פירור: עיר בלי דף נשמטת מהנתונים המובנים, וכל פריט אמצעי נושא כתובת",
    allLinked(noHubRun) && noHubRun.crumbs.map((c) => c.name).join("|") === "דף הבית|דירה 4 חד׳ בהרצל 12, נוף הגליל"
      && noHubRun.crumbs.map((c) => c.position).join() === "1,2"],
  ["פירור: העיר ללא דף נשארת טקסט בפירור הגלוי",
    /<li><span>נוף הגליל<\/span><\/li>/.test(noHubRun.html)],
  ["פירור: שכונה שאינה במילון עפולה מקבלת את דף המסד, בנתונים ובגלוי",
    hoodDb.crumbs.some((c) => c.name === "עפולה עילית" && decodeURIComponent(c.item || "") === "https://shuknadlan.co.il/n/afula/עפולה-עילית")
      && allLinked(hoodDb) && hoodDb.html.includes('href="/n/afula/עפולה-עילית">עפולה עילית</a>')],
  ["פירור: שכונה בלי דף ובלי מילון נשמטת, ושאר הפירור תקין",
    allLinked(hoodNoPage) && !hoodNoPage.crumbs.some((c) => c.name === "שכונה בלי דף")
      && /<li><span>שכונה בלי דף<\/span><\/li>/.test(hoodNoPage.html)],
  ["דומים: שלב עירוני כותב כותרת עם העיר, לא שכונה, וכל הקישורים ב-HTML",
    noHubRun.html.includes(">נכסים דומים בנוף הגליל<") && (noHubRun.html.match(/href="\/property\?id=/g) || []).length === 4
      && /id="similarSection"(?![^>]*hidden)/.test(noHubRun.html)],
  ["דומים: שלב שכונתי כותב כותרת עם השכונה",
    hoodDb.html.includes(">נכסים דומים בעפולה עילית<") && (hoodDb.html.match(/href="\/property\?id=/g) || []).length === 3],
  ["דומים: פונקציה ישנה בלי similar_scope נשארת לפי השכונה",
    legacyScope.html.includes(">נכסים דומים בגבעת המורה<")],
  ["דומים: פחות מ-3 אינו בלוק, והדפדפן ממלא",
    !sparse.html.includes("hood-similar-list") && /id="similarSection"[^>]*hidden/.test(sparse.html)
      && !hoodNoPage.html.includes("hood-similar-list")],
];
for (const [name, pass] of simChecks) {
  if (!pass) failed++;
  console.log(`${pass ? "✓" : "✗"} ${name}`);
}

const total = CASES.length + checks.length + 3 + more.length + bodies.length + propHttp.length + richSeo.length + bundleChecks.length + simChecks.length;
if (failed) {
  console.error(`\n✗ ${failed} מתוך ${total} מקרים התנהגו אחרת.`);
  process.exit(1);
}
console.log(`\n✓ ${total} מקרים: הרשומה שאינה קיימת מקבלת noindex, הכשל הזמני אינו, ודף נכס יוצא עם תוכן לסורק.`);
