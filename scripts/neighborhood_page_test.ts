/* ============================================================================
   ‏הבדיקה של netlify/edge-functions/neighborhood-page.ts
   ----------------------------------------------------------------------------
   מריצה את הפונקציה על `neighborhood.html` עצמו, ומוודאת:

     ‏· שכונה, המסד ענה  → כותרת, H1, כרטיסים, נכסים, ‏data-ssr, ‏JSON-LD ו-canonical
       מקודד מהכתובת.
     ‏· שכונה, המסד נכשל → 503, canonical של השכונה בכל זאת, בלי noindex, no-store.
     ‏· שכונה שאינה קיימת (המסד ענה null) → ‏404 ו-noindex, בלי מטמון.
     ‏· דף דל (בלי נכסים, בלי תיאור מאושר ובלי מדריך) → ‏200, ‏noindex, אבל ממולא.
     ‏· אפס מודעות עם תיאור מאושר או מדריך → ‏200 בלי noindex.
     ‏· כתובת לא תקינה → 404 ו-noindex, בלי קריאה למסד.
     ‏· שם עם ‎</script>‎ אינו סוגר תגית; תמונה מכתובת זרה אינה נכנסת.

   הרצה:

       node --experimental-strip-types scripts/neighborhood_page_test.ts

   התיעוד: ‎docs/neighborhood-pages.md‎.
   ========================================================================== */

import { readFileSync } from "node:fs";
import handler from "../netlify/edge-functions/neighborhood-page.ts";
import { resetLastGood } from "../netlify/edge-functions/lib/last-good.ts";

const PAGE = readFileSync(new URL("../neighborhood.html", import.meta.url), "utf8");

const context = () =>
  ({
    next: async () => new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } }),
  }) as never;

const HOOD = {
  name: "גבעת המורה",
  slug: "גבעת-המורה",
  city: "עפולה",
  city_slug: "afula",
  market_slug: "afula-emek",
  props_active: 5, props_sale: 4, props_rent: 1,
  sale_min: 1200000, sale_max: 2100000,
  props: [
    { id: "p1", title: "4 חדרים </script><b>x", property_type: "דירה", deal_type: "sale", price: 1500000, rooms: 4, size_sqm: 105,
      image: "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/a.jpg" },
    { id: "p2", title: "דירה", property_type: "דירה", deal_type: "rent", price: 4200, rooms: 3, size_sqm: 80,
      image: "https://evil.example/x.jpg" },
    { id: "p3", title: "דירה שניה", property_type: "דירה", deal_type: "sale", price: 1600000, rooms: 3, size_sqm: 90,
      image: "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/b.jpg" },
  ],
  deals: 151, period_start: "2024-09-01", period_end: "2026-08-31",
  median_price: 1430000, median_ppsqm: 13600,
  by_rooms: [{ rooms: 4, deals: 60, median_price: 1450000, median_ppsqm: 13500 }, { rooms: 6, deals: 3, median_price: null, median_ppsqm: null }],
  siblings: [{ name: "מרכז העיר", slug: "מרכז-העיר" }],
  about: { intro: "פסקה ראשונה על השכונה, עם מספיק מילים כדי להיות פסקה.\n\nפסקה שנייה </script>", fits: "למשפחות",
    faq: [{ q: "כמה עולה דירת 4 חדרים?", a: "החציון הוא 1,450,000 ש\"ח." }] },
};

const URL_HOOD = "https://shuknadlan.co.il/n/afula/" + encodeURIComponent("גבעת-המורה");
const CANON = "https://shuknadlan.co.il/n/afula/" + encodeURIComponent("גבעת-המורה");

let calls = 0;
async function run(url: string, status: number, body: unknown): Promise<Response> {
  calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return await handler(new Request(url), context());
}

let failed = 0;
function check(name: string, ok: boolean) {
  if (!ok) failed++;
  console.log((ok ? "✓ " : "✗ ") + name);
}

{
  const res = await run(URL_HOOD, 200, HOOD);
  const html = await res.text();
  check("כותרת", html.includes("<title>גבעת המורה עפולה: דירות למכירה ומחירי עסקאות | שוק נדל״ן</title>"));
  const Hood = (globalThis as unknown as {
    ShukHood: { title: (d: { name: string; city: string; deals: number; slug: string }) => string };
  }).ShukHood;
  check("כותרות עפולה לא זזות",
    Hood.title({ name: "גבעת המורה", city: "עפולה", deals: 3, slug: "גבעת-המורה" })
      === "גבעת המורה עפולה: דירות למכירה ומחירי עסקאות"
    && Hood.title({ name: "עפולה עלית", city: "עפולה", deals: 3, slug: "עפולה-עלית" })
      === "עפולה עלית עפולה: דירות למכירה ומחירי עסקאות"
    && Hood.title({ name: "לב העמק C1", city: "עפולה", deals: 0, slug: "לב-העמק-c1" })
      === "לב העמק C1 עפולה (שכונת הרכבת): דירות ונכסים");
  check("בלי עיר כפולה בכותרת",
    Hood.title({ name: "מורדות טבריה", city: "טבריה", deals: 3, slug: "מורדות-טבריה" })
      === "מורדות טבריה: דירות למכירה ומחירי עסקאות"
    && Hood.title({ name: "טבריה המושבה", city: "טבריה", deals: 0, slug: "טבריה-המושבה" })
      === "טבריה המושבה: דירות ונכסים בשכונה"
    && !Hood.title({ name: "מורדות טבריה", city: "טבריה", deals: 1, slug: "z" }).includes("טבריה טבריה"));
  check("H1", html.includes('<h1 id="dealsH1">שכונת גבעת המורה, עפולה</h1>'));
  check("ממולא בשרת", html.includes('data-ssr="1"') && html.includes("נכסים בשכונה"));
  check("canonical מקודד מהכתובת", html.includes(`<link rel="canonical" href="${CANON}">`));
  check("JSON-LD", html.includes('"@type":"Place"'));
  check("בלי noindex", !html.includes("noindex"));
  check("200 ומטמון", res.status === 200 && (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
  check("שם עם </script> מוברח", !html.includes("</script><b>x"));
  check("תמונה זרה לא נכנסת", !html.includes("evil.example"));
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  const first = imgs.find((t) => t.includes("property-images/a.jpg"));
  const second = imgs.find((t) => t.includes("property-images/b.jpg"));
  check("כרטיס ראשון eager ובגודל התא", !!first && first.includes('fetchpriority="high"')
    && first.includes("/render/image/") && first.includes("width=800") && first.includes("quality=70")
    && !first.includes("height=500") && !first.includes('loading="lazy"'));
  check("alt מנתוני המודעה, בלי כותרת ובלי ספירה", !!first
    && first.includes('alt="דירת 4 חדרים למכירה בגבעת המורה, עפולה"')
    && !first.includes("script"));
  check("שאר הכרטיסים lazy", !!second && second.includes('loading="lazy"') && !second.includes("fetchpriority"));
  check("בלי שער אין preload של כרטיס", !html.includes('rel="preload" as="image"'));
  const meta = html.match(/name="description" content="([^"]*)"/);
  check("תיאור בלי ספירת מודעות", !!meta && !/\d+ נכס(ים)? פעיל/.test(meta[1])
    && meta[1].startsWith("גבעת המורה בעפולה: מחיר חציוני ₪1,430,000 ו-₪13,600 למ״ר")
    && !meta[1].includes("..."));
  check("הספירה היא כל הפעילים", html.includes("מציג 3 מתוך 5"));
  check("בלי כפתור התראה", !html.includes("hoodAlert") && !html.includes("קבלו התראה"));
  check("ממלא מקום בלי תמונה", html.includes("תמונת הנכס") && html.includes("/assets/property-placeholder.jpg"));
  check("סימן פתיחה בשאלה", html.includes('class="hood-faq-plus"'));
  check("תיאור מאושר: פסקאות ושאלות", html.includes("פסקה ראשונה") && html.includes("<h3>כמה עולה דירת 4 חדרים?</h3>"));
  check("FAQPage ב-JSON-LD", html.includes('"@type":"FAQPage"'));
  check("קישור לשכונה סמוכה", html.includes("/n/afula/" + encodeURIComponent("מרכז-העיר")));
  check("בלי קישור ל-swipe", !html.includes("/swipe"));
  check("פירורי לחם גלויים", html.includes('aria-label="פירורי לחם"') && html.includes(">דף הבית</a>")
    && html.includes('href="/afula">עפולה</a>')
    && html.includes(">שכונת גבעת המורה</span>"));
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const graph = ld ? JSON.parse(ld[1]) : null;
  const crumbs = graph && graph["@graph"].find((x: { "@type": string }) => x["@type"] === "BreadcrumbList");
  check("JSON-LD תקין ותואם לפירורים", !!crumbs
    && crumbs.itemListElement[0].name === "דף הבית"
    && crumbs.itemListElement[1].item === "https://shuknadlan.co.il/afula"
    && crumbs.itemListElement[2].name === "שכונת גבעת המורה");
  check("פירור עפולה לדף העיר", html.includes('href="/afula">עפולה</a>'));
  check("שאלות נפוצות כ-3 לכל היותר", (html.match(/<details class="hood-faq-item">/g) || []).length === 1);
  check("חלון העסקאות הוא שנתיים", html.includes("עסקאות · שנתיים") && !html.includes("12 חודשים"));
  check("מקור העסקאות ליד טבלת העסקאות", html.includes('id="hoodDeals"')
    && html.indexOf('class="hood-kpi-src"') > html.indexOf('id="hoodDeals"')
    && html.includes("מקור העסקאות: רשות המסים")
    && !/\.hood-kpi-src\{[^}]*display:\s*none/.test(PAGE));
  check("סרגל הסינון עוטף את הפאנלים", html.includes('class="hood-filters-bar"')
    && html.indexOf('class="hood-filters-bar"') < html.indexOf('id="hoodFilterPanel"')
    && html.indexOf('id="hoodFilterPanel"') < html.indexOf('id="hoodSortPanel"')
    && !/\.hood-filters\{[^}]*flex-wrap:\s*nowrap/.test(PAGE));
  check("בלי הדמיה כשאין עמודה", !html.includes("רק עם הדמיה") && !html.includes('data-hood="vis"'));
  check("מיון מסומן", html.includes('data-hood="sort" data-v="default" aria-pressed="true"')
    && html.includes('data-v="" aria-pressed="true"'));
}
{
  const withVis = {
    ...HOOD,
    props: HOOD.props.map((p, i) => ({ ...p, vis: i === 0 })),
  };
  const res = await run(URL_HOOD, 200, withVis);
  const html = await res.text();
  check("מתג הדמיה רק כשיש נתון", html.includes('role="switch"') && html.includes('aria-checked="false"')
    && html.includes("רק עם הדמיה"));
}
{
  const cover = {
    ...HOOD,
    cover_path: "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.jpg",
    cover_alt: "רחוב בשכונה",
    cover_credit: "תומר",
  };
  const res = await run(URL_HOOD, 200, cover);
  const html = await res.text();
  const hero = html.match(/<img[^>]*neighborhood-covers[^>]*>/);
  check("שער עם מידות ו-webp", !!hero && hero[0].includes('width="1200"') && hero[0].includes('height="520"')
    && hero[0].includes("format=webp") && hero[0].includes('fetchpriority="high"'));
  check("קרדיט גלוי ו-og:image", html.includes("צילום: תומר")
    && html.includes('property="og:image" content="https://obookujgolazrwycsiyn.supabase.co/storage/v1/render/image/public/neighborhood-covers/')
    && html.includes("width=1200") && html.includes("height=630"));
  check("preload לשער, כרטיס לא LCP", html.includes('rel="preload" as="image"') && html.includes("imagesrcset=")
    && html.includes('imagesizes="100vw"') && html.includes("neighborhood-covers")
    && !html.includes('property-images/a.jpg" fetchpriority'));
}
{
  const credited = {
    ...HOOD,
    cover_path: "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.jpg",
    cover_credit: { author: "תומר", license: "CC BY", url: "https://example.com/lic" },
  };
  const res = await run(URL_HOOD, 200, credited);
  const html = await res.text();
  check("קרדיט אובייקט", html.includes("צילום: תומר · ")
    && html.includes('href="https://example.com/lic"')
    && html.includes('target="_blank"')
    && html.includes('rel="noopener noreferrer"')
    && html.includes(">CC BY</a>"));
}
{
  const named = { ...HOOD, name: "השכונה הצפון מערבית", slug: "השכונה-הצפון-מערבית" };
  const res = await run(URL_HOOD, 200, named);
  const html = await res.text();
  check("בלי שכונת השכונה בכותרת", !html.includes("שכונת השכונה"));
  check("H1 בלי הכפלה", html.includes('<h1 id="dealsH1">השכונה הצפון מערבית, עפולה</h1>'));
}
{
  const yizrael = {
    ...HOOD,
    name: "רובע יזרעאל",
    slug: "רובע-יזרעאל",
    about: {
      ...HOOD.about,
      intro: "פסקת פתיחה על רובע יזרעאל עם מספיק מילים כדי להיות פסקה, ליד גבעת המורה.\n\nפסקה שנייה על השכונה. [רע](javascript:alert(1)) [זר](//evil.example) </script>",
    },
  };
  const href = "/article?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%A9%D7%9B%D7%95%D7%A0%D7%AA-%D7%92%D7%91%D7%A2%D7%AA-%D7%94%D7%9E%D7%95%D7%A8%D7%94-%D7%91%D7%A2%D7%A4%D7%95%D7%9C%D7%94-%D7%A0%D7%95%D7%A3-%D7%99%D7%A2%D7%A8-%D7%95%D7%A7%D7%94%D7%99%D7%9C%D7%94-%D7%A2%D7%9C-%D7%94%D7%94%D7%A8";
  const sentence = 'מי ששוקל לגור באזור יכול לקרוא גם את המדריך על <a href="' + href + '">גבעת המורה</a>.';
  const res = await run("https://shuknadlan.co.il/n/afula/" + encodeURIComponent("רובע-יזרעאל"), 200, yizrael);
  const html = await res.text();
  const about = html.match(/<section class="hood-about">[\s\S]*?<\/section>/);
  const lead = html.match(/<p id="dealsLead">[\s\S]*?<\/p>/);
  check("רובע יזרעאל: משפט המדריך אחרי פסקת הפתיחה",
    !!about && about[0].includes('<p id="dealsLead">פסקת פתיחה על רובע יזרעאל עם מספיק מילים כדי להיות פסקה, ליד גבעת המורה.</p><p>' + sentence + "</p>")
    && (about[0].match(/גבעת המורה<\/a>/g) || []).length === 1
    && !about[0].includes("[גבעת המורה]")
    && about[0].includes("[רע](javascript:alert(1))") && about[0].includes("[זר](//evil.example)")
    && !about[0].includes('href="javascript:') && !about[0].includes('href="//evil.example"')
    && !about[0].includes("</script>")
    && !!lead && !lead[0].includes("מי ששוקל לגור באזור") && !lead[0].includes("<a "));
  const other = await run(URL_HOOD, 200, HOOD);
  const otherHtml = await other.text();
  check("שכונה אחרת בלי משפט המדריך של רובע יזרעאל",
    !otherHtml.includes("מי ששוקל לגור באזור") && !otherHtml.includes(href));
}
{
  const lead = { ...HOOD, about: { ...HOOD.about, hero_intro: "משפט קצר על גבעת המורה." } };
  const res = await run(URL_HOOD, 200, lead);
  const html = await res.text();
  check("פתיחה קצרה בפתיחת על השכונה", html.includes('<p id="dealsLead">משפט קצר על גבעת המורה.</p>')
    && html.indexOf('id="dealsLead"') > html.indexOf('id="hoodInfo"'));
  check("פתיחה קצרה בגוף, וה-meta נשאר הנוסח", html.includes('<p id="dealsLead">משפט קצר על גבעת המורה.</p>')
    && html.includes('name="description" content="גבעת המורה בעפולה: מחיר חציוני')
    && !html.includes('name="description" content="משפט קצר'));
}
{
  const fits = { ...HOOD, about: { ...HOOD.about, fits: "• זוגות צעירים\n• משפחות" } };
  const res = await run(URL_HOOD, 200, fits);
  const html = await res.text();
  check("למי מתאימה כרשימה", html.includes('<ul class="hood-fits-list">') && html.includes("<li>זוגות צעירים</li>"));
}
{
  const words = Array.from({ length: 122 }, (_v, i) => "מילה" + i);
  words[121] = "כאן.";
  const more = "המשך שחייב להישאר ב-HTML של הדף.";
  const long = { ...HOOD, about: { ...HOOD.about, intro: words.join(" ") + " " + more } };
  const res = await run(URL_HOOD, 200, long);
  const html = await res.text();
  check("המשך קריאה אחרי סוף משפט", html.includes("כאן.") && html.includes(more)
    && (html.includes("להמשך קריאה ←") || html.includes('id="dealsLead"')));
}
{
  const poi = { ...HOOD, poi: { parks: [], transport: ["תחנת רכבת"], education: ["  "] } };
  const res = await run(URL_HOOD, 200, poi);
  const html = await res.text();
  check("צ'יפ ריק לא מוצג", html.includes("תחבורה") && html.includes("תחנת רכבת") && !html.includes("פארקים") && !html.includes("חינוך") && !html.includes("פנאי"));
}
{
  const leisure = { ...HOOD, poi: { leisure: ["ספרייה"] } };
  const res = await run(URL_HOOD, 200, leisure);
  const html = await res.text();
  check("פנאי כשיש נתון", html.includes("פנאי") && html.includes("ספרייה"));
}
{
  const faqs = { ...HOOD, about: { ...HOOD.about, faq: [
    { q: "שאלה אחת?", a: "תשובה אחת." },
    { q: "שאלה שתיים?", a: "תשובה שתיים." },
    { q: "שאלה שלוש?", a: "תשובה שלוש." },
    { q: "שאלה רביעית שלא תוצג", a: "לא." },
  ] } };
  const res = await run(URL_HOOD, 200, faqs);
  const html = await res.text();
  check("שלוש שאלות ולא ארבע", (html.match(/<details class="hood-faq-item">/g) || []).length === 3
    && !html.includes("שאלה רביעית"));
}
{
  const offices = { ...HOOD, agencies: [
    { name: "משרד לדוגמה", slug: "demo-office", n: 3, phone: "053-9876543", email: "secret@example.com", license_number: "99999",
      logo: "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/logo.jpg" },
    { name: "r.b נכסים", slug: "rb", n: 1 },
    { name: "נדל\u05F4ן עפולה", slug: "nd", n: 1 },
  ] };
  const res = await run(URL_HOOD, 200, offices);
  const html = await res.text();
  check("משרד בלי טלפון", html.includes("/agency?slug=demo-office") && html.includes("יועצי נדל״ן")
    && html.includes("3 נכסים בשכונה") && !html.includes("053-9876543") && !html.includes("secret@example.com") && !html.includes("99999")
    && html.includes(">RB<") && html.includes(">נע<"));
}
resetLastGood();
{
  const res = await run(URL_HOOD, 500, {});
  const html = await res.text();
  check("כשל מסד: canonical בכל זאת", html.includes(`<link rel="canonical" href="${CANON}">`));
  check("כשל מסד: 503 בלי noindex", res.status === 503 && !html.includes("noindex"));
  check("כשל מסד: no-store ו-Retry-After", res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && res.headers.get("Retry-After") === "60");
}
{
  const res = await run(URL_HOOD, 200, null);
  const html = await res.text();
  check("שכונה שאינה קיימת: 404 ו-noindex", res.status === 404 && html.includes("noindex"));
  check("שכונה שאינה קיימת: no-store בלי Retry-After", res.headers.get("Cache-Control") === "no-store"
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && !res.headers.get("Retry-After"));
}
{
  const res = await run(URL_HOOD, 200, "לא אובייקט");
  const html = await res.text();
  check("תשובה שאינה אובייקט: 503 בלי noindex", res.status === 503 && !html.includes("noindex"));
}
{
  const thin = { ...HOOD, about: null, props_active: 0, props: [], deals: 3, median_price: null, median_ppsqm: null };
  const res = await run(URL_HOOD, 200, thin);
  const html = await res.text();
  check("דף דל: 200, ממולא ו-noindex", res.status === 200 && html.includes('data-ssr="1"') && html.includes("noindex"));
  check("דף דל: נשמר במטמון", (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("max-age=3600"));
}
{
  const empty = { ...HOOD, about: null, props_active: 0, props: [], deals: 20 };
  const res = await run(URL_HOOD, 200, empty);
  const html = await res.text();
  check("בלי מודעות ובלי תוכן: 200 ו-noindex גם עם עסקאות", res.status === 200 && html.includes("noindex")
    && res.headers.get("X-Robots-Tag") === "noindex, follow");
}
{
  const written = { ...HOOD, props_active: 0, props: [], deals: 20 };
  const res = await run(URL_HOOD, 200, written);
  const html = await res.text();
  check("בלי מודעות עם תיאור מאושר: 200 בלי noindex", res.status === 200
    && html.includes('data-ssr="1"') && !html.includes("noindex")
    && !res.headers.get("X-Robots-Tag"));
  check("בלי מודעות: מצב ריק בלי סינון ובלי הודעת סינון",
    html.includes("כרגע אין נכסים פעילים בשכונה")
    && !html.includes("אין נכסים שמתאימים לסינון")
    && !html.includes('id="hoodFilters"'));
}
{
  const flagged = { ...HOOD, about: null, content: true, props_active: 0, props: [], deals: 0 };
  const res = await run(URL_HOOD, 200, flagged);
  const html = await res.text();
  check("בלי מודעות עם דגל content: 200 בלי noindex", res.status === 200
    && html.includes('data-ssr="1"') && !html.includes("noindex"));
}
{
  resetLastGood();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("articles_public")) {
      return new Response(JSON.stringify([{
        slug: "מדריך-שכונת-גבעת-המורה-בעפולה-נוף-יער-וקהילה-על-ההר",
        title: "מדריך שכונת גבעת המורה בעפולה",
        market_slug: "afula-emek",
        is_all_markets: false,
        market_slugs: ["afula-emek"],
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      ...HOOD, about: null, props_active: 0, props: [], deals: 0,
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request(URL_HOOD), context());
  const html = await res.text();
  check("בלי מודעות עם מדריך מפורסם: 200 בלי noindex", res.status === 200
    && html.includes('data-ssr="1"') && html.includes('class="hood-guide-link"') && !html.includes("noindex"));
}
{
  const away = { ...HOOD, market_slug: "haifa-krayot", city: "חיפה", city_slug: "haifa" };
  const res = await run(URL_HOOD, 200, away);
  const html = await res.text();
  check("מחוץ לשוק חי: 200 ו-noindex", res.status === 200 && html.includes('data-ssr="1"') && html.includes("noindex"));
}
{
  const res = await run("https://shuknadlan.co.il/n/afula/<x>", 200, HOOD);
  const html = await res.text();
  check("כתובת לא תקינה: 404 ו-noindex בלי מסד", res.status === 404 && html.includes("noindex") && calls === 0);
  check("כתובת לא תקינה: no-store", res.headers.get("Cache-Control") === "no-store");
}
{
  const res = await run("https://shuknadlan.co.il/n", 200, HOOD);
  const html = await res.text();
  check("‏/n בלי slug: 404 ו-noindex בלי מסד", res.status === 404 && html.includes("noindex,follow") && calls === 0);
  check("‏/n בלי slug: בלי canonical", !html.includes('rel="canonical"'));
}

const LISTING_COUNT = /\d[\d,]*\s*נכס/;
const EM_DASH = /[—–―]/;

function mirrors(html: string) {
  const meta = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
  const og = (html.match(/<meta property="og:description" content="([^"]*)"/) || [])[1] || "";
  const tw = (html.match(/<meta name="twitter:description" content="([^"]*)"/) || [])[1] || "";
  const lead = (html.match(/<p id="dealsLead">([^<]*)<\/p>/) || [])[1] || "";
  const raw = (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "{}";
  const graph = JSON.parse(raw)["@graph"] || [];
  const place = graph.find((n: { "@type"?: string }) => n["@type"] === "Place") || {};
  return { meta, og, tw, lead, ld: String(place.description || "") };
}

function sameCopy(html: string): boolean {
  const m = mirrors(html);
  /* ‏הפתיחה (dealsLead) נבנית מהטקסט של השכונה כשיש, ולכן אינה חייבת להיות זהה למטא */
  return !!m.meta && m.meta === m.og && m.meta === m.tw && m.meta === m.ld;
}

/* ‏הקישורים של דף הבדיקה, לפני שהתיאור ירד מהספירה. שינוי בתיאור לא אמור להזיז אף href. */
const HREFS_BEFORE = ["/", "/assets/favicon-192.png", "/assets/favicon-96.png", "/assets/favicon-48.png", "/favicon.ico", "/assets/favicon.svg", "/manifest.webmanifest", "/assets/apple-touch-icon.png", "https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700;800&display=swap", "assets/site-footer.css", "assets/buyer-banner.css", "assets/design-system.css", "assets/content-page.css", "https://shuknadlan.co.il/n/afula/%D7%92%D7%91%D7%A2%D7%AA-%D7%94%D7%9E%D7%95%D7%A8%D7%94", "https://obookujgolazrwycsiyn.supabase.co/storage/v1/render/image/public/property-images/a.jpg?width=800&amp;height=500&amp;resize=cover&amp;quality=60", "/", "/", "/property?id=p1", "/property?id=p2", "/property?id=p3", "/?q=%D7%92%D7%91%D7%A2%D7%AA%20%D7%94%D7%9E%D7%95%D7%A8%D7%94", "/deals/afula", "/n/afula/%D7%9E%D7%A8%D7%9B%D7%96-%D7%94%D7%A2%D7%99%D7%A8", "https://www.govmap.gov.il/", "/", "/agents", "/", "/markets", "/agency-signup", "/developer-signup", "/professional-signup", "mailto:shuknadlan@gmail.com", "https://www.facebook.com/share/19LytY6L6b/", "https://www.instagram.com/shuknadlan/", "/#allProps-sale", "/#allProps-rent", "/#allProps-commercial", "/#allProps", "/open-house", "/projects", "/#calc", "/#yield", "/sell", "/#heroSection", "/articles", "/agencies", "/agents", "/professionals", "/agency-signup", "/developer-signup", "/about", "mailto:shuknadlan@gmail.com", "/faq", "/pricing", "/for-brokers", "/ethics-code", "/crm", "/?deal=sale", "/?deal=sale&amp;rooms=3", "/?deal=sale&amp;rooms=4", "/?deal=sale&amp;rooms=5", "/?deal=sale&amp;maxPrice=1500000", "/?deal=sale&amp;ptype=%D7%93%D7%99%D7%A8%D7%AA%20%D7%92%D7%9F", "/?deal=sale&amp;ptype=%D7%92%D7%92%2F%D7%A4%D7%A0%D7%98%D7%94%D7%90%D7%95%D7%96", "/?deal=sale&amp;ptype=%D7%91%D7%99%D7%AA%20%D7%A4%D7%A8%D7%98%D7%99%2F%D7%A7%D7%95%D7%98%D7%92'", "/?deal=sale&amp;q=%D7%92%D7%91%D7%A2%D7%AA%20%D7%94%D7%9E%D7%95%D7%A8%D7%94", "/?deal=sale&amp;q=%D7%A2%D7%A4%D7%95%D7%9C%D7%94%20%D7%A2%D7%99%D7%9C%D7%99%D7%AA", "/?deal=rent&amp;rooms=3", "/?deal=rent&amp;rooms=4", "/?deal=rent&amp;maxPrice=4000", "/?deal=commercial", "/?deal=commercial&amp;ptype=%D7%9E%D7%A9%D7%A8%D7%93%D7%99%D7%9D", "/?deal=commercial&amp;ptype=%D7%97%D7%A0%D7%95%D7%99%D7%95%D7%AA%2F%D7%A9%D7%98%D7%97%20%D7%9E%D7%A1%D7%97%D7%A8%D7%99", "/agencies", "/afula/מתווכים", "/agents", "/prices", "/afula/דירות-3-חדרים", "/afula/בתים-פרטיים", "/afula/דירות-גן", "/afula/נדלן-מסחרי", "/emek-yizrael/בתים-ומגרשים", "/terms", "/privacy", "/accessibility"];

{
  const res = await run(URL_HOOD, 200, HOOD);
  const html = await res.text();
  const m = mirrors(html);
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((x) => x[1]);
  const many = "גבעת המורה בעפולה: מחיר חציוני ₪1,430,000 ו-₪13,600 למ״ר לפי עסקאות שדווחו לרשות המסים, נכסים פעילים למכירה ולהשכרה, משרדי התיווך שפועלים בשכונה ושכונות סמוכות.";
  check("תיאור אחד ב-meta, og, twitter ו-JSON-LD", sameCopy(html) && m.meta === many);
  check("בלי ספירת מודעות", !LISTING_COUNT.test(m.meta) && !LISTING_COUNT.test(m.ld));
  check("בלי מקף ארוך בתיאור", !EM_DASH.test(m.meta));
  check("כותרת", html.includes("<title>גבעת המורה עפולה: דירות למכירה ומחירי עסקאות | שוק נדל״ן</title>"));
  check("H1 לא זז", html.includes('<h1 id="dealsH1">שכונת גבעת המורה, עפולה</h1>'));
  check("canonical לא זז", html.includes(`<link rel="canonical" href="${CANON}">`));
  // רק הקישורים שהדף הזה בונה מהנתונים (שכונות, נכסים, עסקאות, חיפוש). הפוטר והכותרת של התבנית
  // משתנים ב-PR-ים אחרים, ובדיקה שמקבעת את כולם נופלת על כל שינוי בהם
  /* ‏החיפוש בדף השכונה נעשה בלי פרמטרים (#1052), ולכן /?q= אינו מוחזק */
const own = (h: string) => /^(\/n\/|\/deals\/|\/property\?|https:\/\/shuknadlan\.co\.il\/n\/)/.test(h);
  /* ‏#1052 הוסיף קישורים (משרדים, חיפוש), ולכן בודקים שהקישורים הקיימים של הדף לא נעלמו ולא שונו */
  const hrefSet = new Set(hrefs);
  check("אף href לא נעלם", HREFS_BEFORE.filter(own).every((h) => hrefSet.has(h)));
  check("כותרת שכונות סמוכות בעפולה", html.includes("שכונות סמוכות בעפולה"));
}

async function described(over: Record<string, unknown>): Promise<string> {
  const res = await run(URL_HOOD, 200, { ...HOOD, ...over });
  return mirrors(await res.text()).meta;
}

const NO_PRICE = ": נכסים פעילים למכירה ולהשכרה, משרדי התיווך שפועלים בשכונה ושכונות סמוכות.";

{
  const res = await run("https://shuknadlan.co.il/n/afula/" + encodeURIComponent("לב-העמק-c1"), 200, {
    ...HOOD, name: "לב העמק C1", slug: "לב-העמק-c1", deals: 0, median_price: null, median_ppsqm: null,
  });
  const html = await res.text();
  check("לב העמק C1: כותרת ומטא מאושרים",
    html.includes("<title>לב העמק C1 עפולה (שכונת הרכבת): דירות ונכסים | שוק נדל״ן</title>")
    && html.includes('content="לב העמק C1, שכונת הרכבת בצפון עפולה: בנייה חדשה, פארק שכונתי וקרבה לתחנת הרכבת. נכסים פעילים למכירה ולהשכרה ומשרדי התיווך שפועלים בשכונה."')
    && html.includes('<h1 id="dealsH1">שכונת לב העמק C1, עפולה</h1>'));
}

{
  const one = await described({
    name: "רמת ישי", city: "חיפה", city_slug: "haifa", props_active: 1, props_sale: 1, props_rent: 0,
    props: [{ id: "only", title: "דירה", property_type: "דירה", deal_type: "sale", price: 1, rooms: 3, size_sqm: 70, image: "" }],
    deals: 0, median_price: null, median_ppsqm: null, siblings: [], sale_min: null,
  });
  check("מודעה אחת: בלי ספירה", one === "רמת ישי בחיפה" + NO_PRICE && !LISTING_COUNT.test(one));
}
{
  const none = await described({
    name: "שכונה עתידית", city: "נוף הגליל", props_active: 0, props: [], deals: 0,
    median_price: null, median_ppsqm: null, siblings: [], sale_min: null,
  });
  check("בלי עסקאות: בלי מחיר", none === "שכונה עתידית בנוף הגליל" + NO_PRICE && !none.includes("₪"));
}
{
  const prices = await described({
    props_active: 0, props: [], siblings: [{ name: "מרכז העיר", slug: "מרכז-העיר" }],
  });
  check("עם עסקאות ושני מחירים", prices.startsWith("גבעת המורה בעפולה: מחיר חציוני ₪1,430,000 ו-₪13,600 למ״ר")
    && !LISTING_COUNT.test(prices));
}
{
  const listings = await described({ deals: 0, median_price: null, median_ppsqm: null, props_active: 22 });
  check("בלי עסקאות: בלי מחיר ובלי 22", listings === "גבעת המורה בעפולה" + NO_PRICE
    && !listings.includes("22") && !listings.includes("₪"));
}
{
  const emek = await described({
    name: "לב", city: "העמק", props_active: 9, props: [], deals: 0, median_price: null, siblings: [],
  });
  check("העמק: בעמק ולא בהעמק", emek === "לב בעמק" + NO_PRICE && !emek.includes("בהעמק"));
}
{
  const emekim = await described({
    name: "צפון", city: "העמקים", props_active: 0, props: [], deals: 0, median_price: null, siblings: [],
  });
  check("העמקים: בעמקים", emekim === "צפון בעמקים" + NO_PRICE);
}
{
  const herz = await described({
    name: "מרכז", city: "הרצליה", props_active: 4, props: [{ id: "h", title: "דירה" }], deals: 0, median_price: null, siblings: [],
  });
  check("הרצליה נשארת בהרצליה", herz === "מרכז בהרצליה" + NO_PRICE && !herz.includes("ברצליה"));
}
{
  const hod = await described({
    name: "מזרח", city: "הוד השרון", props_active: 0, props: [], deals: 0, median_price: null, siblings: [],
  });
  check("הוד השרון נשאר בהוד השרון", hod === "מזרח בהוד השרון" + NO_PRICE);
}
{
  const haz = await described({
    name: "הקיבוץ", city: "הזורע", props_active: 2, props: [{ id: "z", title: "בית" }], deals: 0, median_price: null, siblings: [],
  });
  check("הזורע נשאר בהזורע", haz === "הקיבוץ בהזורע" + NO_PRICE);
}
{
  const galil = await described({
    name: "דרום", city: "הגליל והגולן", props_active: 0, props: [], deals: 3, median_price: null, siblings: [],
  });
  check("הגליל: בגליל, בלי מחיר מומצא", galil === "דרום בגליל והגולן" + NO_PRICE && !galil.includes("₪"));
}
{
  const migdal = await described({
    name: "ותיקים", city: "מגדל העמק", props_active: 0, props: [], deals: 0, median_price: null, siblings: [],
  });
  check("מגדל העמק נשאר במגדל העמק", migdal === "ותיקים במגדל העמק" + NO_PRICE);
}
{
  const manyFuture = await described({
    name: "שכונה שעוד לא נולדה", city: "עפולה", props_active: 1000,
    props: [{ id: "n", title: "דירה" }], deals: 0, median_price: null, siblings: [],
  });
  check("שכונה עם אלף מודעות: בלי הספירה", manyFuture === "שכונה שעוד לא נולדה בעפולה" + NO_PRICE
    && !LISTING_COUNT.test(manyFuture));
}

resetLastGood();
{
  const good = await run(URL_HOOD, 200, HOOD);
  const goodHtml = await good.text();
  const bad = await run(URL_HOOD, 500, {});
  const badHtml = await bad.text();
  check("אחרי הצלחה, כשל מגיש את אותו דף", bad.status === 200 && badHtml === goodHtml && goodHtml.includes("data-ssr"));
  check("העותק בלי Retry-After", !bad.headers.get("Retry-After"));
}

{
  const plain = await run(URL_HOOD, 200, HOOD);
  const plainHtml = await plain.text();
  check("שם לבוט: גבעת המורה", plainHtml.includes('data-hood-name="גבעת המורה"')
    && plainHtml.includes('data-hood-city="עפולה"'));
  const gereshName = "ג\u05f3ת";
  const gersh = { ...HOOD, name: gereshName, slug: "gat" };
  const gres = await run(URL_HOOD, 200, gersh);
  const ghtml = await gres.text();
  check("שם לבוט עם גרש", ghtml.includes('data-hood-name="' + gereshName + '"'));

  const hoodJs = readFileSync(new URL("../assets/neighborhood.js", import.meta.url), "utf8");
  check("הדפדפן קורא ל-hoodHello", hoodJs.includes("ShukHood.hoodHello(rawName, city)"));
  const H = (globalThis as unknown as { ShukHood: { hoodHello: (n: string, c: string) => string } }).ShukHood;
  const botSrc = readFileSync(new URL("../assets/bot-link.js", import.meta.url), "utf8")
    .replace(/\(window\);\s*$/, "(globalThis); return globalThis.ShukBot;");
  const ShukBot = new Function(botSrc)() as { NUMBER: string; link: (hello: string) => string };
  check("bot-link.js חושף את המספר הציבורי", /^\d{9,15}$/.test(String(ShukBot.NUMBER)));
  const phrases: [string, string][] = [["מדף הבית", "homepage"], ["חיפשתי באתר", "search_empty"], ["הגעתי מהאתר", "site"]];
  function entryOf(text: string): string {
    for (const [phrase, entry] of phrases) if (text.includes(phrase)) return entry;
    return "direct";
  }
  const samples: [string, string, string][] = [
    ["גבעת המורה", "מגדל העמק", "שלום, הגעתי מהאתר, מדף שכונת גבעת המורה במגדל העמק, ואשמח לעזרה במציאת נכס"],
    ["מרכז", "קרית טבעון", "שלום, הגעתי מהאתר, מדף שכונת מרכז בקרית טבעון, ואשמח לעזרה במציאת נכס"],
    ["השכונה", "תל-עדשים", "שלום, הגעתי מהאתר, מדף השכונה בתל-עדשים, ואשמח לעזרה במציאת נכס"],
    ["עפולה עלית", "עפולה", "שלום, הגעתי מהאתר, מדף שכונת עפולה עלית, ואשמח לעזרה במציאת נכס"],
    ["קרית יהודה", "יהוד", "שלום, הגעתי מהאתר, מדף שכונת קרית יהודה ביהוד, ואשמח לעזרה במציאת נכס"],
    ["העפולה", "עפולה", "שלום, הגעתי מהאתר, מדף שכונת העפולה, ואשמח לעזרה במציאת נכס"],
    [gereshName, "בית שאן", "שלום, הגעתי מהאתר, מדף שכונת " + gereshName + " בבית שאן, ואשמח לעזרה במציאת נכס"],
  ];
  for (const [hood, city, expected] of samples) {
    const msg = H.hoodHello(hood, city);
    const url = ShukBot.link(msg);
    const text = new URL(url).searchParams.get("text");
    check("קידוד וואטסאפ: " + hood + " / " + city, msg === expected && entryOf(msg) === "site"
      && !msg.includes("מדף הבית")
      && url.startsWith("https://wa.me/" + ShukBot.NUMBER + "?text=")
      && url.includes(encodeURIComponent(msg))
      && text === msg);
  }
}

{
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("articles_public")) {
      return new Response(JSON.stringify([{
        slug: "מדריך-שכונת-גבעת-המורה-בעפולה-נוף-יער-וקהילה-על-ההר",
        title: "מדריך שכונת גבעת המורה בעפולה",
        market_slug: "afula-emek",
        is_all_markets: false,
        market_slugs: ["afula-emek"],
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify(HOOD), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request(URL_HOOD), context());
  const html = await res.text();
  const top = html.match(/<p class="hood-guide-top"><a class="hood-guide-link"[^>]*>[^<]+<\/a><\/p>/);
  check("קישור עליון למדריך, בלי מחלקת הכפתור", res.status === 200
    && !!top && top[0].includes("איך זה לגור בגבעת המורה? מדריך לשכונה")
    && !top[0].includes('class="hood-guide"'));
  check("כפתור המדריך התחתון נשאר", html.includes('class="hood-guide"')
    && html.includes("מדריך שכונת גבעת המורה"));
}
{
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("articles_public")) return new Response("no", { status: 500 });
    return new Response(JSON.stringify(HOOD), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request(URL_HOOD), context());
  const html = await res.text();
  check("כשל מדריך: 200 בלי הקישור ובלי noindex", res.status === 200
    && html.includes('data-ssr="1"') && !html.includes('class="hood-guide-link"') && !html.includes("noindex"));
}
{
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("articles_public")) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
        const signal = init && init.signal;
        if (!signal) return;
        const abort = () => {
          clearTimeout(timer);
          reject(new DOMException("The operation was aborted.", "AbortError"));
        };
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify(HOOD), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const started = Date.now();
  const res = await handler(new Request(URL_HOOD), context());
  const waited = Date.now() - started;
  const html = await res.text();
  const hoodJs = readFileSync(new URL("../assets/neighborhood.js", import.meta.url), "utf8");
  check("מדריך איטי: לא מחזיק את התשובה, והכפתור התחתון לא נחסם", waited < 1000
    && res.status === 200 && html.includes('data-ssr="1"') && html.includes("נכסים בשכונה")
    && !html.includes('class="hood-guide-link"') && !html.includes('class="hood-guide"')
    && hoodJs.includes("a.className = 'hood-guide'")
    && hoodJs.includes("mountTopGuide(name, g.slug)")
    && hoodJs.includes("mountGuide(name, g.slug)"));
}

{
  const tib = {
    ...HOOD,
    name: "מורדות טבריה",
    slug: "מורדות-טבריה",
    city: "טבריה",
    city_slug: "tiberias",
    market_slug: "tiberias",
  };
  const url = "https://shuknadlan.co.il/n/tiberias/" + encodeURIComponent("מורדות-טבריה");
  const res = await run(url, 200, tib);
  const html = await res.text();
  const crumb = html.match(/<nav class="hood-crumbs"[\s\S]*?<\/nav>/);
  check("פירור טבריה לדף העיר", !!crumb
    && crumb[0].includes('href="/n/tiberias"')
    && crumb[0].includes(">טבריה</a>")
    && !crumb[0].includes("/deals/"));
  check("כותרת טבריה בלי עיר כפולה", html.includes("<title>מורדות טבריה: דירות למכירה ומחירי עסקאות | שוק נדל״ן</title>")
    && !html.includes("מורדות טבריה טבריה"));
  const graph = JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "{}");
  const ld = (graph["@graph"] || []).find((x: { "@type": string }) => x["@type"] === "BreadcrumbList");
  check("JSON-LD של טבריה לדף העיר", ld && ld.itemListElement[1].item === "https://shuknadlan.co.il/n/tiberias");
}
{
  const res = await handler(new Request("https://shuknadlan.co.il/n/tiberias"), context()) as Response | undefined;
  check("דף העיר אינו נבלע כשכונה", res == null);
}

{
  const H = (globalThis as unknown as {
    ShukHood: {
      pickGuide: (rows: unknown[], d: Record<string, string>) => { slug: string } | null;
    };
  }).ShukHood;
  const barakArticle = {
    slug: "מדריך-אחוזת-ברק-בעמק-יזרעאל-יישוב-קהילתי-ליד-עפולה-3b0af1",
    title: "איך זה לגור באחוזת ברק? מדריך ליישוב קהילתי ליד עפולה",
    market_slug: "afula-emek",
    is_all_markets: false,
    market_slugs: ["afula-emek"],
  };
  const emekArticle = {
    slug: "מדריך-שכונת-לב-העמק-C1-בעפולה-שכונת-הרכבת-החדשה-301685",
    title: "איך זה לגור בלב העמק C1 בעפולה? מדריך לשכונת הרכבת החדשה",
    market_slug: "afula-emek",
    is_all_markets: false,
    market_slugs: ["afula-emek"],
  };
  const tiberiasGuide = {
    slug: "מדריך-שכונת-קריית-שמואל-בטבריה",
    title: "איך זה לגור בקריית שמואל בטבריה? מדריך לשכונה",
    market_slug: "tiberias",
    is_all_markets: false,
    market_slugs: ["tiberias"],
  };
  check("ברק בנוף הגליל לא נתפס על מדריך אחוזת ברק",
    H.pickGuide([barakArticle], {
      slug: "ברק", city: "נוף הגליל", city_slug: "nof-hagalil", market_slug: "nof-hagalil-migdal",
    }) == null);
  check("העמק בנס ציונה לא נתפס על מדריך לב העמק",
    H.pickGuide([emekArticle], {
      slug: "העמק", city: "נס ציונה", city_slug: "ness-ziona", market_slug: "rehovot",
    }) == null);
  check("מדריך קריית שמואל בטבריה נתפס",
    H.pickGuide([tiberiasGuide], {
      slug: "קריית-שמואל", city: "טבריה", city_slug: "tiberias", market_slug: "tiberias",
    })?.slug === tiberiasGuide.slug);
  check("מדריך גבעת המורה בעפולה נשאר",
    H.pickGuide([{
      slug: "מדריך-שכונת-גבעת-המורה-בעפולה-נוף-יער-וקהילה-על-ההר",
      title: "איך זה לגור בגבעת המורה בעפולה? מדריך לשכונה",
      market_slug: "afula-emek",
      is_all_markets: false,
      market_slugs: ["afula-emek"],
    }], {
      slug: "גבעת-המורה", city: "עפולה", city_slug: "afula", market_slug: "afula-emek",
    })?.slug === "מדריך-שכונת-גבעת-המורה-בעפולה-נוף-יער-וקהילה-על-ההר");
}
{
  resetLastGood();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("articles_public")) {
      return new Response(JSON.stringify([{
        slug: "מדריך-אחוזת-ברק-בעמק-יזרעאל-יישוב-קהילתי-ליד-עפולה-3b0af1",
        title: "איך זה לגור באחוזת ברק? מדריך ליישוב קהילתי ליד עפולה",
        market_slug: "afula-emek",
        is_all_markets: false,
        market_slugs: ["afula-emek"],
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      name: "ברק", slug: "ברק", city: "נוף הגליל", city_slug: "nof-hagalil",
      market_slug: "nof-hagalil-migdal", props_active: 0, props: [], deals: 0,
      about: null,
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request("https://shuknadlan.co.il/n/nof-hagalil/" + encodeURIComponent("ברק")), context());
  const html = await res.text();
  check("ברק בלי מדריך של העיר: בלי קישור מדריך", res.status === 200
    && html.includes('data-ssr="1"') && !html.includes('class="hood-guide-link"'));
}
{
  resetLastGood();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("articles_public")) {
      return new Response(JSON.stringify([{
        slug: "מדריך-שכונת-קריית-שמואל-בטבריה",
        title: "איך זה לגור בקריית שמואל בטבריה? מדריך לשכונה",
        market_slug: "tiberias",
        is_all_markets: false,
        market_slugs: ["tiberias"],
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      name: "קריית שמואל", slug: "קריית-שמואל", city: "טבריה", city_slug: "tiberias",
      market_slug: "tiberias", props_active: 0, props: [], deals: 0, about: null,
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const res = await handler(new Request(
    "https://shuknadlan.co.il/n/tiberias/" + encodeURIComponent("קריית-שמואל"),
  ), context());
  const html = await res.text();
  check("קריית שמואל עם מדריך העיר: 200 בלי noindex", res.status === 200
    && html.includes('data-ssr="1"') && html.includes("hood-guide-link") && !html.includes("noindex"));
}

{
  /* הסדר של דף הבית: מודעה עם תמונה לפני מודעה בלי (p2 בלי תמונה מהאחסון שלנו), וספירה 0 לא מוצגת */
  const H = (globalThis as unknown as { ShukHood: { render: (d: unknown) => string } }).ShukHood;
  const html = H.render({ ...HOOD, city_slug: "afula", slug: "גבעת-המורה",
    siblings: [{ name: "אזור בתכנון", slug: "b1", props: 0 }, { name: "מרכז העיר", slug: "מרכז-העיר", props: 3 }] });
  const ids = [...html.matchAll(/property\?id=(p\d)/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i).join(",");
  check("דף שכונה: מודעה עם תמונה קודם (" + ids + ")", ids === "p1,p3,p2");
  check("שכונות סמוכות: בלי · 0, ועם · 3", !/אזור בתכנון <span>· 0/.test(html) && /מרכז העיר <span>· 3<\/span>/.test(html));
  const yHtml = H.render({
    ...HOOD, city_slug: "afula", slug: "רובע-יזרעאל", name: "רובע יזרעאל",
    about: { ...HOOD.about, intro: "פסקת פתיחה על רובע יזרעאל.\n\nפסקה שנייה." },
  });
  check("רובע יזרעאל: אותו קישור גם בציור של הדפדפן, פעם אחת",
    (yHtml.match(/מי ששוקל לגור באזור יכול לקרוא גם את המדריך על <a href="\/article\?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%A9%D7%9B%D7%95%D7%A0%D7%AA-%D7%92%D7%91%D7%A2%D7%AA-%D7%94%D7%9E%D7%95%D7%A8%D7%94-%D7%91%D7%A2%D7%A4%D7%95%D7%9C%D7%94-%D7%A0%D7%95%D7%A3-%D7%99%D7%A2%D7%A8-%D7%95%D7%A7%D7%94%D7%99%D7%9C%D7%94-%D7%A2%D7%9C-%D7%94%D7%94%D7%A8">גבעת המורה<\/a>\./g) || []).length === 1);
}

if (failed) {
  console.error(`\n${failed} בדיקות נכשלו`);
  process.exit(1);
}
console.log("\n✓ neighborhood-page.ts");
