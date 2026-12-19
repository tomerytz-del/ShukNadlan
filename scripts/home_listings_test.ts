/* דף הבית: קישורי נכס ו-ItemList ב-HTML הראשון, ורק בלי פרמטרי חיפוש. */
import { readFileSync } from "node:fs";
import handler from "../netlify/edge-functions/home-listings.ts";

const REAL = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const FIXTURE = `<!doctype html><html><head><title>t</title>
<link rel="canonical" href="https://shuknadlan.co.il/">
</head><body>
<section class="section wrap" id="allProps" hidden data-browse="home"></section>
</body></html>`;

const ROWS = [
  { id: "p1", title: "דירה </script><b>x", price: 1250000, deal_type: "sale" },
  { id: "p2", title: "דירה להשכרה", price: 4000, deal_type: "rent" },
  { id: "p3", title: "בלי מחיר", price: null, deal_type: "sale" },
];

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : "   " + detail}`);
}

let calls: { url: string; cache?: string }[] = [];
async function run(path: string, status: number, body: unknown, page = FIXTURE): Promise<Response> {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), cache: init?.cache });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return await handler(
    new Request("https://shuknadlan.co.il" + path),
    { next: async () => new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } }) } as never,
  );
}

{
  const res = await run("/", 200, ROWS, REAL);
  const html = await res.text();
  const links = [...html.matchAll(/href="(\/property\?id=[^"]+)"/g)].map((m) => m[1]);
  const visible = [...html.matchAll(/<a href="\/property\?id=[^"]+">([\s\S]*?)<\/a>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  check("דף הבית: 3 קישורים", links.length === 3, String(links.length));
  check("טקסט גלוי: כותרת ומחיר", visible[0]?.includes("דירה") && visible[0].includes("₪") && visible[1]?.includes("לחודש") && visible[2]?.includes("לפי בקשה"), visible.join(" | "));
  check("ItemList", html.includes('"@type":"ItemList"') || html.includes('"@type": "ItemList"'));
  check("canonical של /", (html.match(/rel="canonical" href="([^"]+)"/) || [])[1] === "https://shuknadlan.co.il/");
  check("בלי סגירת script", !html.includes("</script><b>"));
  const vary = res.headers.get("Netlify-Vary") || "";
  const cc = res.headers.get("Cache-Control") || "";
  check("מטמון להצלחה", (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("s-maxage=3600")
    && (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("stale-while-revalidate=600")
    && cc === "public, max-age=0, must-revalidate"
    && !cc.includes("s-maxage")
    && !(res.headers.get("CDN-Cache-Control") || "").includes("s-maxage"));
  check("Vary על עוגיית שוק ולא על utm", vary.includes("cookie=shuk_market|shuk_soon")
    && vary.includes("query=deal|") && !vary.includes("utm") && !vary.includes("gclid"));
  check("data-ssr", html.includes('id="allProps"') && html.includes('data-ssr="1"'));
  const open = html.match(/<section\b[^>]*\bid="allProps"[^>]*>/);
  check("בלי hidden", !!open && !/\shidden\b/.test(open[0]), open?.[0] || "");
  check("שאילתה אחת ו-cache manual", calls.length === 1 && calls[0].url.includes("/properties?") && !calls[0].url.includes("market_cities") && calls[0].cache === "manual", JSON.stringify(calls));
}

{
  const res = await run("/?utm_source=google&gclid=abc&fbclid=z", 200, ROWS);
  const html = await res.text();
  check("utm אינו תוכן", html.includes('href="/property?id=p1"') && html.includes("ItemList"));
}

{
  const res = await run("/?deal=sale", 200, ROWS);
  const html = await res.text();
  check("עמוד סינון בלי הרשימה של דף הבית", !html.includes("home-ssr") && !html.includes("ItemList"));
  check("עמוד סינון: Vary גם בלי מטמון הרשימה", (res.headers.get("Netlify-Vary") || "").includes("cookie=shuk_market|shuk_soon"));
}

{
  const res = await run("/", 500, ROWS);
  const html = await res.text();
  check("כשל מסד: הדף כמו שהוא", res.status === 200 && !html.includes("home-ssr") && !html.includes("ItemList"));
  check("כשל בלי מטמון", res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && (res.headers.get("Netlify-Vary") || "").includes("cookie=shuk_market|shuk_soon"));
}

{
  const res = await run("/", 200, []);
  const html = await res.text();
  check("רשימה ריקה: בלי ItemList ובלי noindex", !html.includes("ItemList") && !/noindex/.test(html));
  check("רשימה ריקה: Vary בלי מטמון", res.headers.get("Netlify-CDN-Cache-Control") === "no-store"
    && (res.headers.get("Netlify-Vary") || "").includes("cookie=shuk_market|shuk_soon"));
}

{
  globalThis.fetch = (async () => new Response("", { status: 500 })) as typeof fetch;
  const res = await handler(
    new Request("https://shuknadlan.co.il/"),
    { next: async () => new Response("nope", { status: 502, headers: { "content-type": "text/html" } }) } as never,
  );
  check("מקור שאינו 200: Vary בלי מטמון", res.status === 502
    && (res.headers.get("Netlify-Vary") || "").includes("cookie=shuk_market|shuk_soon")
    && !res.headers.get("Netlify-CDN-Cache-Control"));
}

/* ‏שוק חי שאינו ברירת המחדל (‏/tiberias): ערי השוק מ-market_cities_public,
   ואז הנכסים לפי city_id. כל שוק חי חייב להיות ב-config.path. */
async function runMarket(path: string, cities: unknown, props: unknown, propsStatus = 200): Promise<Response> {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, cache: init?.cache });
    const isCities = url.includes("/market_cities_public?");
    return new Response(JSON.stringify(isCities ? cities : props), {
      status: isCities ? 200 : propsStatus,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return await handler(
    new Request("https://shuknadlan.co.il" + path),
    { next: async () => new Response(FIXTURE, { headers: { "content-type": "text/html; charset=utf-8" } }) } as never,
  );
}

{
  const TIB_CITY = "7214fb88-79d7-4391-94ee-3b797b535ea3";
  const res = await runMarket("/tiberias", [{ city_id: TIB_CITY }, { city_id: "bad" }], ROWS);
  const html = await res.text();
  check("טבריה: קישורי נכס", (html.match(/href="\/property\?id=/g) || []).length === 3);
  check("טבריה: ItemList עם שם השוק", html.includes('"name":"נכסים אחרונים בטבריה והכנרת"'));
  check("טבריה: שתי שאילתות, לפי city_id", calls.length === 2
    && calls[0].url.includes("market_slug=eq.tiberias")
    && calls[1].url.includes(`city_id=in.(${TIB_CITY})`)
    && !calls[1].url.includes("city=in.")
    && calls.every((c) => c.cache === "manual"), JSON.stringify(calls));
  check("טבריה: מטמון להצלחה", (res.headers.get("Netlify-CDN-Cache-Control") || "").includes("s-maxage=3600"));
}

{
  const res = await runMarket("/tiberias", [], ROWS);
  const html = await res.text();
  check("טבריה בלי ערים: בלי רשימה ובלי מטמון", !html.includes("home-ssr") && calls.length === 1
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store");
}

{
  const res = await runMarket("/tiberias", [{ city_id: "7214fb88-79d7-4391-94ee-3b797b535ea3" }], { message: "x" }, 500);
  const html = await res.text();
  check("טבריה, כשל מסד: הדף כמו שהוא, no-store, בלי noindex", !html.includes("home-ssr") && !/noindex/.test(html)
    && res.headers.get("Netlify-CDN-Cache-Control") === "no-store");
}

{
  const res = await runMarket("/haifa", [{ city_id: "751fcf13-a02b-4370-97a5-fc4ec42ea4fe" }], ROWS);
  const html = await res.text();
  check("שוק שאינו חי (חיפה): בלי רשימה ובלי שאילתה", !html.includes("home-ssr") && calls.length === 0);
}

{
  const { config } = await import("../netlify/edge-functions/home-listings.ts");
  const paths = new Set((config.path as string[]) || []);
  const reg = (globalThis as unknown as { ShukMarkets: { list: { path: string; live: boolean; isDefault: boolean }[] } }).ShukMarkets;
  const missing = reg.list.filter((m) => m.live && !m.isDefault && !paths.has(m.path)).map((m) => m.path);
  check("כל שוק חי ב-config.path", missing.length === 0, missing.join(", "));
}

if (failed) {
  console.error(`\n✗ ${failed}`);
  process.exit(1);
}
console.log("\n✓ home-listings");
