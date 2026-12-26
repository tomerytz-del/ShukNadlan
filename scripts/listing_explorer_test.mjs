/* ============================================================================
   הבדיקה של assets/listing-explorer.js - החלק הטהור (בלי דפדפן)
   ----------------------------------------------------------------------------
     · המצב ההתחלתי של כל דף ב-PAGES זהה לשאילתה של השרת (‏queryOf): אותם
       נכסים, באותו סדר - אחרת ההידרציה מחליפה את הכרטיסים וקופצת.
     · הכתובת: מה שנכתב נקרא בחזרה, ערך לא מוכר נזרק, ודף בסיס הוא כתובת נקייה.
     · הסינון דרך הליבה (‏search-core): מאפיין, טקסט, חדרים ומחיר.
     · המיון: נכס בלי מחיר יורד לסוף.
     · ‏/swipe מקבל את העסקה, העיר, החדרים, הסוג והתקציב.

   הרצה: node scripts/listing_explorer_test.mjs
   ========================================================================== */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("../assets/search-core.js");
const X = require("../assets/listing-explorer.js");
require("../assets/listing-media.js");
require("../assets/broker-areas.js");
require("../assets/silo-render.js");
const S = globalThis.ShukSilo;

let failed = 0;
function check(name, ok, detail = "") {
  if (!ok) failed++;
  console.log((ok ? "✓ " : "✗ ") + name + (ok ? "" : "  " + detail));
}

const day = (n) => new Date(Date.UTC(2026, 11, 20 - n)).toISOString();
let id = 0;
const row = (o) => ({ id: "p" + (++id), title: "נכס", city: "עפולה", deal_type: "sale", property_type: "דירה", rooms: 3, price: 1000000, size_sqm: 80, features: [], created_at: day(id), is_promoted: false, ...o });
const ROWS = [
  row({ rooms: 3 }),
  row({ rooms: 3.5 }),
  row({ rooms: 4, is_promoted: true }),
  row({ rooms: 4.5, features: ["elevator", "parking"] }),
  row({ rooms: 5, property_type: "גג/פנטהאוז" }),
  row({ rooms: 6, property_type: "בית פרטי/קוטג'", price: 2500000, size_sqm: 200 }),
  row({ rooms: 5, property_type: "דו משפחתי", price: 0 }),
  row({ rooms: 2, deal_type: "rent", price: 3200, neighborhoods: { name: "מרכז העיר" }, title: "דירה ברחוב הנשיאים" }),
  row({ rooms: 4, deal_type: "rent", price: 5100, features: ["sun_balcony"] }),
  row({ property_type: "דירת גן", rooms: 4 }),
  row({ property_type: "משק חקלאי/נחלה", rooms: 7 }),
  row({ property_type: "מגרש", rooms: null, city: "נהלל" }),
];

/* אותו תנאי של queryParts ב-silo-render.js, כמו שהמסד מפרש אותו */
function serverRows(page) {
  const types = page.property_types && page.property_types.length ? page.property_types : page.property_type ? [page.property_type] : null;
  const names = page.names && page.names.length ? page.names : [S.cityOf(page).name];
  return X.sortRows(ROWS.filter((p) => {
    if (names.indexOf(p.city) < 0) return false;
    if (!page.anyDeal && p.deal_type !== (page.deal === "rent" ? "rent" : "sale")) return false;
    if (types && types.indexOf(p.property_type) < 0) return false;
    if (page.roomsMin != null && !(p.rooms >= page.roomsMin)) return false;
    if (page.roomsMax != null && !(p.rooms < page.roomsMax)) return false;
    if (page.roomsMin == null && page.roomsMax == null && page.rooms != null && p.rooms !== page.rooms) return false;
    return true;
  }), "rec").map((p) => p.id).join(",");
}

{
  let ok = true;
  let detail = "";
  for (const page of S.pages) {
    if (S.isCommercial(page)) continue;
    const mine = ROWS.filter((p) => (page.names || [S.cityOf(page).name]).indexOf(p.city) >= 0);
    const got = X.results(mine, X.baseState(page), page).map((p) => p.id).join(",");
    const want = serverRows(page);
    if (got !== want) { ok = false; detail += page.path + " [" + got + "] != [" + want + "] "; }
  }
  check("מצב התחלתי זהה לשאילתת השרת בכל דף מגורים", ok, detail);
}

{
  const page = S.pageOf("/afula/דירות-3-חדרים");
  const base = X.baseState(page);
  check("דף 3 חדרים: בדיוק 3, בלי 3.5", base.rooms === "3" && base.roomsExact
    && X.results(ROWS, base, page).every((p) => p.rooms === 3));
  const wider = X.readQuery(base, new URLSearchParams("rooms=4"), page);
  check("שינוי חדרים בכתובת מבטל את 'בדיוק'", wider.rooms === "4" && !wider.roomsExact
    && X.results(ROWS, wider, page).map((p) => p.rooms).sort().join(",") === "4,4,4.5");
  check("ערכים לא מוכרים נזרקים", (() => {
    const s = X.readQuery(base, new URLSearchParams("rooms=9&sort=evil&ptype=xx&deal=buy&minPrice=-5&f=garden,parking&view=3d"), page);
    return s.rooms === "3" && s.sort === "rec" && s.ptype === base.ptype && s.deal === "sale" && !s.minPrice
      && s.features.join() === "parking" && s.view === "list";
  })());
}

{
  const page = S.pageOf("/afula/דירות-למכירה");
  const base = X.baseState(page);
  check("דף בסיס: כתובת נקייה", X.writeQuery(base, base) === "" && X.isBase(base, base));
  const s = { ...base, q: "הנשיאים", deal: "rent", hood: "מרכז העיר", rooms: "2", roomsExact: false, maxPrice: 4000, features: ["parking"], sort: "price_asc", view: "map" };
  const qs = X.writeQuery(s, base);
  const back = X.readQuery(base, new URLSearchParams(qs), page);
  check("הכתובת נקראת בחזרה", ["q", "deal", "hood", "rooms", "maxPrice", "sort", "view"].every((k) => String(back[k]) === String(s[k]))
    && back.features.join() === "parking" && !X.isBase(back, base), qs);
  check("ptype ריק נכתב כשהדף נועל סוג", X.writeQuery({ ...base, ptype: "" }, base) === "ptype=");
  check("ptype ריק נקרא בחזרה", X.readQuery(base, new URLSearchParams("ptype="), page).ptype === "");
}

{
  const page = S.pageOf("/afula/דירות-למכירה");
  const base = X.baseState(page);
  const f = (o) => X.results(ROWS, { ...base, ...o }, page).map((p) => p.id);
  check("השכרה מתוך דף מכירה", f({ deal: "rent", ptype: "" }).length === 2);
  check("מאפיין דרך הליבה: מרפסת כוללת מרפסת שמש", f({ deal: "rent", ptype: "", features: ["balcony"] }).length === 1);
  check("מעלית וחניה", f({ features: ["elevator", "parking"] }).length === 1);
  check("טקסט חופשי דרך הליבה (רחוב בכותרת)", f({ deal: "rent", ptype: "", q: "הנשיאים" }).length === 1);
  check("שכונה", f({ deal: "rent", ptype: "", hood: "מרכז העיר" }).length === 1);
  check("מחיר עד: נכס בלי מחיר אינו נכנס", f({ ptype: "", maxPrice: 1200000 }).every((i) => ROWS.find((p) => p.id === i).price > 0));
  check("בתים בלי משקים", f({ ptype: "house" }).length === 2);
  check("משקים ונחלות", f({ ptype: "farm" }).length === 1);
  check("דירות = דירה, גן ופנטהאוז", f({ ptype: "flats" }).length === ROWS.filter((p) => p.deal_type === "sale" && p.city === "עפולה" && /דירה|דירת גן|גג/.test(p.property_type)).length);
}

{
  const list = X.sortRows(ROWS.filter((p) => p.deal_type === "sale"), "price_asc");
  check("מיון מחיר: בלי מחיר בסוף", list[list.length - 1].price === 0 && list[0].price <= list[1].price);
  const desc = X.sortRows(ROWS.filter((p) => p.deal_type === "sale"), "price_desc");
  check("מיון מחיר יורד: בלי מחיר בסוף", desc[desc.length - 1].price === 0 && desc[0].price === 2500000);
  check("מומלצים: מקודם ראשון", X.sortRows(ROWS, "rec")[0].is_promoted === true);
  check("שטח: הגדול ראשון", X.sortRows(ROWS, "size")[0].size_sqm === 200);
  /* הסדר של דף הבית: מקודם, אחריו תמונה, ואז החדש; ב"חדש" התאריך קודם לתמונה */
  const IMG = "https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/x.jpg";
  const P = [
    { id: "old-photo", created_at: "2026-01-01", images: [IMG] },
    { id: "new-bare", created_at: "2026-03-01", images: [] },
    { id: "promo-bare", created_at: "2026-02-01", images: [], is_promoted: true },
    { id: "mid-photo", created_at: "2026-02-15", images: [IMG] },
    { id: "same-day-bare", created_at: "2026-02-15", images: ["http://other.example/x.jpg"] },
  ];
  const ids = (k) => X.sortRows(P, k).map((p) => p.id).join(",");
  check("מומלצים: מקודם, תמונה, חדש", ids("rec") === "promo-bare,mid-photo,old-photo,new-bare,same-day-bare", ids("rec"));
  check("חדש: התאריך, והתמונה שוברת שוויון", ids("new") === "new-bare,mid-photo,same-day-bare,promo-bare,old-photo", ids("new"));
  /* הקפצה: הנכס הישן ביותר, שהוקפץ היום, לפני החדשים ממנו. לא לפני מקודם */
  const bumped = P.map((p) => ({ ...p, listed_at: p.id === "old-photo" ? "2026-04-01" : p.created_at }));
  const bids = (k) => X.sortRows(bumped, k).map((p) => p.id).join(",");
  check("הקפצה מעלה נכס ישן, אחרי המקודם", bids("rec").startsWith("promo-bare,old-photo,mid-photo") && bids("new").startsWith("old-photo,new-bare"), bids("rec"));
  /* השאילתה בשרת מחזירה לפי listed_at.desc (‏queryParts), ו-render מסדר מחדש */
  const S = globalThis.ShukSilo;
  const ssr = S.render(S.pageOf("/afula/דירות-למכירה"), X.sortRows(P, "new").map((p) => ({ ...p, deal_type: "sale", city: "עפולה", price: 1000000, title: p.id })), {});
  const order = [...ssr.matchAll(/property\?id=([\w-]+)/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i).join(",");
  check("השרת מצייר באותו סדר כמו מומלצים", order.startsWith(ids("rec")), order);
  const ld = S.jsonLd(S.pageOf("/afula/דירות-למכירה"), X.sortRows(P, "new"), "https://shuknadlan.co.il");
  const ldIds = JSON.stringify(ld).match(/property\?id=[\w-]+/g).map((u) => u.split("=")[1]).filter((v, i, a) => a.indexOf(v) === i).join(",");
  check("ה-ItemList באותו סדר כמו הכרטיסים", ldIds === ids("rec"), ldIds);
}

{
  const page = S.pageOf("/afula/דירות-להשכרה");
  const base = X.baseState(page);
  const href = X.swipeHref({ ...base, rooms: "4", minPrice: 3000, maxPrice: 5000, sort: "new" }, page);
  const q = new URL(href, "https://x").searchParams;
  check("/swipe: עסקה, עיר, חדרים, סוג, תקציב ומיון", q.get("deal") === "rent" && q.get("area") === "city:עפולה"
    && q.get("rooms") === "4" && q.get("type") === "flats" && q.get("pmin") === "3000" && q.get("pmax") === "5000" && q.get("sort") === "new", href);
  const house = S.pageOf("/afula/בתים-פרטיים");
  check("/swipe מבתים פרטיים: type=house", new URL(X.swipeHref(X.baseState(house), house), "https://x").searchParams.get("type") === "house");
  check("/swipe: חדרים 2 לא נשלחים", !new URL(X.swipeHref({ ...base, rooms: "2" }, page), "https://x").searchParams.has("rooms"));
}

{
  let ok = true;
  for (const page of S.pages) {
    if (S.isCommercial(page)) continue;
    const html = X.toolbarHtml(page, ROWS, 3, "/");
    if (/[—–]/.test(html) || /מתווכ|מיד\b|\/ת|\/ה\b/.test(html)) ok = false;
  }
  check("קופי בסרגל: בלי מקף ארוך, בלי 'מתווכים', בלי לוכסן מגדר ובלי 'מיד'", ok);
}

{
  const page = S.pageOf("/afula/דירות-להשכרה");
  const base = X.baseState(page);
  const plain = X.gabHello(base, page);
  check("גבריאלה: בלי סינון - רק הדף", plain.includes("הגעתי מהאתר") && plain.includes(page.h1) && !plain.includes("חיפשתי"), plain);
  const f = X.gabHello({ ...base, rooms: "4", maxPrice: 5000, hood: "גבעת המורה", features: ["mamad"], q: "שקט" }, page);
  check("גבריאלה: הסינון בהודעה", f.includes("4 חדרים") && f.includes("עד 5,000 ₪") && f.includes("גבעת המורה") && f.includes("ממ") && f.includes("שקט"), f);
  const three = S.pageOf("/afula/דירות-3-חדרים");
  check("גבריאלה: 3 החדרים של הדף אינם 'חיפוש'", !X.gabHello(X.baseState(three), three).includes("חיפשתי"));
  let clean = true;
  for (const p of S.pages) if (!S.isCommercial(p) && /[—–]/.test(X.gabHello({ ...X.baseState(p), maxPrice: 1 }, p))) clean = false;
  check("גבריאלה: בלי מקף ארוך בהודעה", clean);
  const html = X.toolbarHtml(page, ROWS, 3, "/");
  const gab = X.gabHtml();
  check("גבריאלה מחוץ לסרגל: data-bot, entry, ובלי wa.me שנבנה ביד", /id="lxGab"[^>]*data-bot="1"[^>]*data-bot-entry="silo_search"/.test(gab) && !gab.includes("wa.me") && !html.includes('id="lxGab"'));
  check("סרגל: כפתור סינון לטלפון", html.includes('data-lx-filter-toggle') && html.includes(">סינון</button>"));
}

if (failed) {
  console.error(`\n✗ ${failed} מקרים התנהגו אחרת.`);
  process.exit(1);
}
console.log("\n✓ סרגל החיפוש: מצב התחלתי כמו השרת, כתובת, סינון, מיון ו-/swipe.");
