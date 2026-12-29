/* ‏/swipe: מועמדים לכרטיס הראשון ב-HTML. מילוי ומטמון, no-store בכל יציאה בלי
   מילוי, והטקסט מ-assets/swipe-card.js. */
import { readFileSync } from "node:fs";
import handler, { config, FILTER_PARAMS, toCard, type Row } from "../netlify/edge-functions/swipe-first.ts";

const PAGE = readFileSync(new URL("../swipe.html", import.meta.url), "utf8");
const IMG = "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : "   " + detail}`);
}
const row = (id: string, extra: Partial<Row> = {}): Row => ({
  id, price: 1590000, title: "דירה ברחוב הרצל 12", rooms: 4, size_sqm: 100, floor: 2, city: "עפולה",
  street: "רחוב הרצל 12", house_number: "12", property_type: "דירה", deal_type: "sale",
  created_at: "2026-12-01T00:00:00Z", images: [IMG + id + ".jpg", IMG + id + "-2.jpg"], ...extra,
});

let calls: string[] = [];
async function run(path: string, answer: (url: string) => unknown, status = 200, page = PAGE, method = "GET", nextStatus = 200): Promise<Response> {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    const body = answer(String(input));
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return await handler(new Request("https://shuknadlan.co.il" + path, { method }), {
    next: async () => new Response(nextStatus === 304 ? null : page, { status: nextStatus, headers: { "content-type": "text/html; charset=utf-8", etag: '"static"' } }),
  } as never);
}
const cdn = (r: Response) => r.headers.get("Netlify-CDN-Cache-Control") || "";
const cardsOf = (html: string) => JSON.parse((html.match(/id="swFirstData">([\s\S]*?)<\/script>/) || [])[1] || "[]");
const normal = (url: string) => url.includes("is_promoted=is.true") ? [] : url.includes("created_at.desc") ? [row("n1")] : url.includes("deal_type=eq.sale") ? [row("s1"), row("m1")] : [row("m1")];

{
  const res = await run("/swipe?utm_source=facebook&fbclid=1", normal);
  const html = await res.text(), cards = cardsOf(html);
  check("מועמדים בלי כפילות", cards.map((c: { id: string }) => c.id).join() === "m1,s1,n1", JSON.stringify(cards));
  check("רק החדשים מסומנים", cards.filter((c: { fresh: boolean }) => c.fresh).length === 1);
  check("מיד אחרי charset", /<meta charset="UTF-8">\s*<script type="application\/json" id="swFirstData">/.test(html));
  check("בלי מספר בית", !JSON.stringify(cards).includes("הרצל 12"));
  check("מטמון קצר", cdn(res).includes("s-maxage=120") && config.cache === "manual");
  check("בלי ETag של הקובץ הסטטי", !res.headers.get("etag"));
  const vary = res.headers.get("Netlify-Vary") || "";
  check("Vary על הסינון ולא על utm", vary.includes("deal|") && vary.includes("|pid") && !vary.includes("utm") && !vary.includes("fbclid"));
}
{
  const res = await run("/swipe", (u) => u.includes("is_promoted=is.true") ? [row("p1")] : normal(u));
  check("יש מקודמים: רק הם, והחדשים", cardsOf(await res.text()).map((c: { id: string }) => c.id).join() === "p1,n1");
}
{
  const res = await run("/swipe", (u) => u.includes("is_promoted=is.true") ? [row("p1", { video_url: "https://x/v.mp4" })] : normal(u));
  const ids = [...(await res.text()).matchAll(/"id":"(\w+)"/g)].map((m) => m[1]).join();
  check("מקודם עם סרטון: אף נכס רגיל לא תופס את מקומו", ids === "n1", ids);
}
{
  const res = await run("/swipe", (u) => u.includes("is_promoted=is.true") ? [] : [row("x", { title: "</script><b>" })]);
  check("בלי סגירת script", !(await res.text()).includes("</script><b>"));
}
for (const [name, path, answer, status, method, next] of [
  ["סינון בכתובת", "/swipe?deal=rent", normal, 200, "GET", 200],
  ["המסד מחזיר 500", "/swipe", normal, 500, "GET", 200],
  ["המסד לא עונה", "/swipe", () => new Error("timeout"), 200, "GET", 200],
  ["אין נכסים", "/swipe", () => [], 200, "GET", 200],
  ["תשובה שאינה רשימה", "/swipe", () => ({}), 200, "GET", 200],
  ["HEAD", "/swipe", normal, 200, "HEAD", 200],
  ["304", "/swipe", normal, 200, "GET", 304],
] as [string, string, (u: string) => unknown, number, string, number][]) {
  const res = await run(path, answer, status, PAGE, method, next);
  const body = await res.text();
  check(name + ": הדף כמו שהוא, no-store", res.status === next && cdn(res) === "no-store" && (next === 304 || body === PAGE));
  if (path.includes("deal=")) check(name + ": בלי שאילתה", calls.length === 0);
}
check("תמונה שאינה מהאחסון שלנו אינה מועמדת", toCard(row("a", { images: ["https://x.example/a.jpg"] }), false) === null);

{
  const c = toCard(row("a", { images: [IMG + "1.jpg", "https://x.example/2.jpg", IMG + "3.jpg"], neighborhoods: { name: "גבעת המורה" } }), false)!;
  check("רק התמונות הרצופות שלנו, והמונה של כולן", c.ph.length === 1 && c.n === 3);
  check("הטקסט", c.price === "₪1,590,000" && c.title === "דירה ברחוב הרצל" && c.where === "הרצל, גבעת המורה, עפולה" && c.area === "גבעת המורה, עפולה"
    && c.facts === "4 חד׳ · 100 מ״ר · קומה 2" && c.tag === "למכירה", JSON.stringify(c));
  check("מגורים", c.res && !toCard(row("b", { property_type: "מחסנים" }), false)!.res && !toCard(row("c", { category: "commercial" }), false)!.res);
}
/* פרמטר סינון ש-swipe.js קורא מהכתובת ואינו ב-PARAMS היה מקבל כרטיס שלא לפי הסינון */
{
  const read = [...readFileSync(new URL("../assets/swipe.js", import.meta.url), "utf8").matchAll(/params\.(?:get|has)\('(\w+)'\)/g)].map((m) => m[1]);
  const missing = [...new Set(read)].filter((k) => !FILTER_PARAMS.includes(k));
  check("כל פרמטר ש-swipe.js קורא", read.length > 10 && !missing.length, missing.join());
}
if (failed) { console.log(`\n✗ ${failed} נכשלו`); process.exit(1); }
console.log("\n✓ swipe-first");
