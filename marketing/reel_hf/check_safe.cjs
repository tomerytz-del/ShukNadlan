// בודק שכל טקסט ברילס יושב באזור הבטוח של Reels, בדפדפן אמיתי ולא בהערכה.
//
//   node marketing/reel_hf/check_safe.cjs <project_dir>
//
// compose.py מסמן כל אלמנט טקסט ב-data-safe="<שנייה>": הרגע שבו האנימציה שלו
// כבר הסתיימה. כאן מזיזים את ציר הזמן לשם, מודדים את המלבן, ומשווים לגבולות של
// תבנית D: x 65..1015, y 270..1250, ומתחת ל-y 900 רק עד x 960 (עמודת הכפתורים).
// תמונות אינן נבדקות - מותר להן לצאת. יציאה 1 על כל חריגה, עם המספרים.
const { chromium } = require("playwright");
const path = require("node:path");

(async () => {
const dir = path.resolve(process.argv[2] || ".");
const SAFE = { left: 65, right: 1015, top: 270, bottom: 1250, iconX: 960, iconY: 900 };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto("file://" + path.join(dir, "index.html"));
await page.waitForFunction(() => window.__timelines && window.__timelines.main && document.fonts.status === "loaded");

const rows = await page.evaluate(() => {
  const tl = window.__timelines.main;
  return [...document.querySelectorAll("[data-safe]")].map((el) => {
    tl.seek(parseFloat(el.dataset.safe));
    // המלבן של הטקסט עצמו: ילדים עם תוכן, ולא הקופסה שמתמתחת לרוחב השורה
    const r = document.createRange();
    r.selectNodeContents(el);
    const b = el.id === "ephone" ? el.getBoundingClientRect() : r.getBoundingClientRect();
    return { id: el.id, t: el.dataset.safe, l: b.left, r: b.right, top: b.top, b: b.bottom };
  });
});
await browser.close();

let bad = 0;
for (const x of rows) {
  const why = [];
  if (x.l < SAFE.left - 0.5) why.push(`left ${x.l.toFixed(0)} < ${SAFE.left}`);
  if (x.r > SAFE.right + 0.5) why.push(`right ${x.r.toFixed(0)} > ${SAFE.right}`);
  if (x.top < SAFE.top - 0.5) why.push(`top ${x.top.toFixed(0)} < ${SAFE.top}`);
  if (x.b > SAFE.bottom + 0.5) why.push(`bottom ${x.b.toFixed(0)} > ${SAFE.bottom}`);
  if (x.b > SAFE.iconY && x.r > SAFE.iconX + 0.5) why.push(`icon column: right ${x.r.toFixed(0)} > ${SAFE.iconX} below y ${SAFE.iconY}`);
  if (why.length) { bad++; console.log(`FAIL #${x.id} @${x.t}s: ${why.join("; ")}`); }
}
console.log(`${rows.length - bad}/${rows.length} text elements inside the safe zone`);
process.exit(bad ? 1 : 0);
})();
