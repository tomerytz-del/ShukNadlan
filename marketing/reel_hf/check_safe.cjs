// בודק שכל טקסט ברילס יושב באזור הבטוח של Reels, בדפדפן אמיתי ולא בהערכה.
//
//   node marketing/reel_hf/check_safe.cjs <project_dir>
//
// compose.py מסמן כל אלמנט טקסט ב-data-safe="<שנייה>": הרגע שבו האנימציה שלו
// כבר הסתיימה. כאן מזיזים את ציר הזמן לשם, מודדים את המלבן, ומשווים לגבולות של
// תבנית D: x 65..1015, y 270..1250, ומתחת ל-y 900 רק עד x 960 (עמודת הכפתורים).
// סרטון לרוחב (‏data-resolution="landscape", העריכה wide) אינו רילס ואין בו עמודת
// כפתורים: שוליים של 5% - x 96..1824, y 54..1026.
// תמונות אינן נבדקות - מותר להן לצאת. יציאה 1 על כל חריגה, עם המספרים.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
const dir = path.resolve(process.argv[2] || ".");
const ZONES = {
  portrait: { w: 1080, h: 1920, left: 65, right: 1015, top: 270, bottom: 1250, iconX: 960, iconY: 900 },
  landscape: { w: 1920, h: 1080, left: 96, right: 1824, top: 54, bottom: 1026, iconX: Infinity, iconY: Infinity },
};
const file = path.join(dir, "index.html");
const res = (fs.readFileSync(file, "utf8").match(/data-resolution="(\w+)"/) || [])[1] || "portrait";
const SAFE = ZONES[res];
if (!SAFE) { console.log(`unknown data-resolution ${res}`); process.exit(1); }
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: SAFE.w, height: SAFE.h } });
await page.goto("file://" + file);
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
console.log(`${rows.length - bad}/${rows.length} text elements inside the ${res} safe zone`);
process.exit(bad ? 1 : 0);
})();
