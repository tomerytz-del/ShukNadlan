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

function run(pathname, rentAlready) {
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
  let onClick = null;
  const document = {
    getElementById(id) {
      if (id === "buyerStartBtn") return start;
      if (id === "buyerBanner") return { scrollIntoView() {} };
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
  };
  context.window = context;
  vm.runInNewContext(src, context);
  onClick({ target: alertBtn, preventDefault() {} });
  return clicks;
}

check("השכרה: בוחר להשכרה ואז פותח", run("/afula/דירות-להשכרה", false).join(",") === "rent,start");
check("השכרה מקודדת: בוחר להשכרה", run("/afula/" + encodeURIComponent("דירות-להשכרה"), false).join(",") === "rent,start");
check("השכרה שכבר על להשכרה: לא לוחץ שוב", run("/afula/דירות-להשכרה", true).join(",") === "start");
check("מכירה: נשאר על לקנייה", run("/afula/דירות-למכירה", false).join(",") === "start");
check("בתים: נשאר על לקנייה", run("/afula/בתים-פרטיים", false).join(",") === "start");

if (failed) {
  console.error("\n✗ " + failed + " מקרים התנהגו אחרת.");
  process.exit(1);
}
console.log("\n✓ התראה בדף השכרה נפתחת על להשכרה.");
