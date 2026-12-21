/* דף השכרה פותח את "קבלו התראה" על להשכרה. דף מכירה נשאר על לקנייה.
   הרצה: node scripts/landing_alert_test.mjs */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../assets/landing.js", import.meta.url), "utf8");
let failed = 0;
function check(name, ok) {
  console.log((ok ? "✓ " : "✗ ") + name);
  if (!ok) failed++;
}

function run(pathname, rentAlready, extra = {}) {
  const clicks = [];
  const rentBtn = {
    classList: { contains: (c) => c === "active" && rentAlready },
    click() { clicks.push("rent"); },
  };
  const saleBtn = {
    classList: { contains: (c) => c === "active" && !rentAlready },
    click() { clicks.push("sale"); },
  };
  const alertBtn = {
    closest(sel) { return sel === "[data-land-alert]" ? alertBtn : null; },
    getAttribute() { return null; },
  };
  const start = {
    getAttribute() { return "false"; },
    click() { clicks.push("start"); },
  };
  const banner = { attrs: { ...(extra.bannerAttrs || {}) }, scrollIntoView() {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  let onClick = null;
  const document = {
    getElementById(id) {
      if (id === "buyerStartBtn") return start;
      if (id === "buyerBanner") return banner;
      if (id === "buyCity") return extra.citySel || null;
      return null;
    },
    querySelector(sel) {
      if (sel === '#buyDealToggle button[data-buy-deal="rent"]') return rentBtn;
      if (sel === '#buyDealToggle button[data-buy-deal="sale"]') return saleBtn;
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { if (type === "click") onClick = fn; },
  };
  const context = {
    document,
    location: { pathname },
    window: {},
    IntersectionObserver: undefined,
    Event: class { constructor(type) { this.type = type; } },
    ShukSilo: extra.ShukSilo,
    ListingExplorer: extra.ListingExplorer,
  };
  context.window = context;
  vm.runInNewContext(src, context);
  onClick({ target: alertBtn, preventDefault() {} });
  clicks.city = banner.attrs["data-city"] || "";
  return clicks;
}

check("השכרה: בוחר להשכרה ואז פותח", run("/afula/דירות-להשכרה", false).join(",") === "rent,start");
check("השכרה מקודדת: בוחר להשכרה", run("/afula/" + encodeURIComponent("דירות-להשכרה"), false).join(",") === "rent,start");
check("השכרה שכבר על להשכרה: לא לוחץ שוב", run("/afula/דירות-להשכרה", true).join(",") === "start");
check("מכירה: נשאר על לקנייה", run("/afula/דירות-למכירה", false).join(",") === "start");
check("בתים: נשאר על לקנייה", run("/afula/בתים-פרטיים", false).join(",") === "start");

/* ‏עם ShukSilo: העסקה והעיר מהגדרת הדף, ואם הסרגל הוחלף - מהסרגל */
const silo = (deal, cityName, names) => ({ pageOf: () => ({ deal, cityName, names: names || null }) });
check("דף השכרה לפי ההגדרה, גם בנתיב אחר", run("/haifa/x", false, { ShukSilo: silo("rent", "חיפה") }).join(",") === "rent,start");
check("סרגל שהוחלף להשכרה בדף מכירה: להשכרה", run("/afula/דירות-למכירה", false, {
  ShukSilo: silo("sale", "עפולה"),
  ListingExplorer: { current: () => ({ deal: "rent", city: "" }) },
}).join(",") === "rent,start");
check("סרגל שהוחלף למכירה בדף השכרה: לקנייה", run("/afula/דירות-להשכרה", true, {
  ShukSilo: silo("rent", "עפולה"),
  ListingExplorer: { current: () => ({ deal: "sale", city: "" }) },
}).join(",") === "sale,start");
check("העיר של הדף נכתבת לבאנר", run("/nof-hagalil/דירות-למכירה", false, { ShukSilo: silo("sale", "נוף הגליל") }).city === "נוף הגליל");
check("דף של כמה יישובים: בלי עיר אחת", run("/emek-yizrael/x", false, { ShukSilo: silo("sale", "עמק", ["נהלל", "גבע"]) }).city === "");
check("כל היישובים אחרי יישוב שנבחר: העיר הישנה יורדת מהבאנר", run("/emek-yizrael/x", false, {
  ShukSilo: silo("sale", "עמק", ["נהלל", "גבע"]), bannerAttrs: { "data-city": "נהלל" },
  ListingExplorer: { current: () => ({ deal: "sale", city: "" }) },
}).city === "");
{
  const changes = [];
  const citySel = { value: "עפולה", options: [{ value: "עפולה" }, { value: "נוף הגליל" }], dispatchEvent(e) { changes.push(e.type + ":" + this.value); } };
  run("/nof-hagalil/דירות-למכירה", false, { ShukSilo: silo("sale", "נוף הגליל"), citySel });
  check("בורר העיר שכבר נבנה עובר לעיר של הדף", changes.join() === "change:נוף הגליל");
}

if (failed) {
  console.error("\n✗ " + failed + " מקרים התנהגו אחרת.");
  process.exit(1);
}
console.log("\n✓ התראה בדף השכרה נפתחת על להשכרה.");
