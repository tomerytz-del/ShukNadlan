/* ‏/swipe: מועמדים לכרטיס הראשון ב-HTML. מילוי ומטמון, no-store בכל יציאה בלי
   מילוי, והטקסט זהה למה ש-assets/swipe.js יצייר אחריו. */
import { readFileSync } from "node:fs";
import handler, { area, config, FILTER_PARAMS, fmtPrice, title, toCard, where, type Row } from "../netlify/edge-functions/swipe-first.ts";

const PAGE = readFileSync(new URL("../swipe.html", import.meta.url), "utf8");
const SWIPE = readFileSync(new URL("../assets/swipe.js", import.meta.url), "utf8");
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

/* הפרמטרים ש-swipe.js קורא מהכתובת כסינון (‏writeUrl) - כולם יוצאים בלי מועמדים */
const keys = [...(SWIPE.match(/\[('deal', 'cdeal'[^\]]*)\]\.forEach/) || ["", ""])[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
check("כל פרמטרי הסינון של swipe.js", keys.length > 10 && keys.filter((k) => k !== "layout").every((k) => FILTER_PARAMS.includes(k)), keys.join());

/* אותן נוסחאות כמו בדפדפן */
{
  const src = ["isComm", "fmtPrice", "maskHouse", "street", "hood", "where", "area", "title"].map((n) => {
    const m = SWIPE.match(new RegExp(`\\n  function ${n}\\([^\\n]*(?:\\}\\n|\\n[\\s\\S]*?\\n  \\}\\n)`));
    if (!m) throw new Error("לא נמצאה הפונקציה " + n + " ב-swipe.js");
    return m[0];
  }).join("");
  const js = new Function(src + "return { fmtPrice, where, area, title };")();
  const rows = [
    row("1"), row("2", { deal_type: "rent", price: 4200 }), row("3", { price: null }),
    row("4", { category: "commercial", price: 90, price_unit: "sqm", deal_type: "rent" }),
    row("5", { category: "commercial", price_includes_vat: true }), row("6", { title: "", street: null, address: "העצמאות 12, עפולה" }),
    row("7", { neighborhoods: { name: "גבעת המורה", is_planned: false } }), row("8", { neighborhoods: { name: "x", is_planned: true }, sales_area: "רובע יזרעאל" }),
  ];
  const mine = { fmtPrice, where, area, title } as Record<string, (p: Row) => string>;
  for (const name of Object.keys(mine)) {
    const bad = rows.filter((r) => mine[name](r) !== js[name](r));
    check(`${name} זהה ל-swipe.js`, !bad.length, bad.map((r) => `${r.id}: ${mine[name](r)} / ${js[name](r)}`).join(" | "));
  }
}
if (failed) { console.log(`\n✗ ${failed} נכשלו`); process.exit(1); }
console.log("\n✓ swipe-first");
