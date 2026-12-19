// איך נסגרה המכירה (א6): השאלה בסימון "נמכר", הנפילה כשהעמודה עוד לא קיימת, והשורה בדאשבורד.
//   node scripts/sale_closed_via_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const dash = readFileSync("assets/crm-office-dashboard.js", "utf8");
const cut = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error("✗ לא נמצא בקוד: " + from); process.exit(1); }
  return src.slice(a, b);
};

// ---- askClosingVia ----
const viaSrc = cut(crm, "const CLOSING_VIA", "const PUBLISH_DEST_OPTIONS");
const askVia = (answer) => new Function("prompt", viaSrc + "; return askClosingVia;")(() => answer)();
check("1-4 ממופים לערכים, ריק וביטול ושאר הקלט לא מדווחים",
  askVia("1") === "office" && askVia(" 2 ") === "other_agent" && askVia("3") === "owner_direct" && askVia("4") === "other" &&
  askVia("") === null && askVia(null) === null && askVia("7") === null && askVia("office") === null);
check("ברירת המחדל של השאלה ריקה (לא מסומנת מראש על 'דרך המשרד')", /'ביטול או שדה ריק - לא לדווח\.', ''\)/.test(viaSrc));

// ---- setPropertyStatus: הנפילה כשהעמודה חסרה ----
const stSrc = cut(crm, "async function setPropertyStatus", "/* הכרטיס נבנה מחדש ב-loadProperties");
function runStatus({ failFirstWith = null, via = "owner_direct", platform = true } = {}) {
  const updates = []; const toasts = [];
  let call = 0;
  const sb = { from: () => ({ update: (patch) => ({ eq: () => ({ select: async () => {
    updates.push({ ...patch });
    call++;
    if (call === 1 && failFirstWith) return { error: { message: failFirstWith }, data: null };
    return { error: null, data: [{ id: "p1" }] };
  } }) }) }) };
  const env = {
    sb, confirm: () => true, PROPERTY_STATUS_CONFIRM: {}, propertyIsExpired: () => false,
    askClosingDetails: () => ({ sale_closed_price: 1000, sale_closed_on: "2026-12-07" }), askClosingVia: () => via,
    actionLabel: () => "x", setActionLabel() {}, propUpdateError: (res, msg) => res.error || ((res.data && res.data.length) ? null : { message: msg }),
    propertyStatusErrorText: (e) => "ERR " + e.message, showToast: (m) => toasts.push(m),
    propIsOfficeView: () => false, licenseState: null, refreshLicenseHold() {}, loadProperties: async () => {},
    propRowById: () => null, refreshOpenPropertyStatusPanel() {},
    // משא ומתן (20280216090000) והשאלה "בזכות שוק נדל״ן" (20280217090000)
    propertyStatusKey: (p) => p.status, propertyInNegotiation: () => false, propertyNegotiationOnSite: () => false,
    propertyNegotiationInfo: () => null, negotiationDaysText: () => "", askNegotiationDetails: async () => {},
    askClosedViaPlatform: () => platform,
  };
  const names = Object.keys(env);
  const fn = new Function(...names, stSrc + "; return setPropertyStatus;")(...names.map((n) => env[n]));
  return fn({ id: "p1", status: "active", price: 1000 }, "sold", null, "a1").then(() => ({ updates, toasts }));
}
let r = await runStatus();
check("סימון נמכר כותב את איך נסגרה בעדכון אחד עם הסטטוס והמחיר",
  r.updates.length === 1 && r.updates[0].status === "sold" && r.updates[0].sale_closed_via === "owner_direct" && r.updates[0].sale_closed_price === 1000, r);
r = await runStatus({ via: null });
check("לא דווח: נכתב null, כדי שמכירה חוזרת לא תשאיר את התשובה הישנה", r.updates.length === 1 && r.updates[0].sale_closed_via === null, r);
r = await runStatus({ failFirstWith: 'column "sale_closed_via" of relation "properties" does not exist' });
check("עמודה שעוד אינה קיימת: עדכון שני בלעדיה, והסטטוס והמחיר נכתבים",
  r.updates.length === 2 && r.updates[1].status === "sold" && r.updates[1].sale_closed_price === 1000 && !("sale_closed_via" in r.updates[1]) &&
  !r.toasts.some((t) => /^ERR/.test(t)), r);
r = await runStatus({ platform: false });
check("בזכות שוק נדל״ן או מחוץ למערכת נכתב באותו עדכון", r.updates.length === 1 && r.updates[0].closed_via_platform === false, r);
r = await runStatus({ failFirstWith: 'column "closed_via_platform" of relation "properties" does not exist' });
check("closed_via_platform שעוד אינה קיימת: עדכון שני בלעדיה",
  r.updates.length === 2 && r.updates[1].status === "sold" && !("closed_via_platform" in r.updates[1]) && !r.toasts.some((t) => /^ERR/.test(t)), r);
r = await runStatus({ failFirstWith: "permission denied" });
check("שגיאה אחרת לא מנוסה שוב, ומוצגת", r.updates.length === 1 && r.toasts.some((t) => t.startsWith("ERR permission denied")), r);

// ---- שורת הדאשבורד ----
const dashSrc = cut(dash, "function odClosingHtml", "function odKpis");
const html = new Function("odNum", "odInt", "odCount", dashSrc + "; return odClosingHtml;")(
  (v) => Number(v) || 0, (v) => String(Math.round(Number(v) || 0)),
  (n, one, many, countText) => (Math.round(Number(n)) === 1 ? one : (countText === undefined ? String(n) : countText) + " " + many));
check("בלי מכירות או בלי נתון: אין שורה", html(null) === "" && html({ sold: 0 }) === "");
const row = html({ sold: 5, office: 2, other_agent: 1, owner_direct: 0, other: 0, unreported: 2 });
check("השורה סופרת, מדלגת על אפסים ואומרת שמכירה חיצונית אינה נספרת בעסקאות",
  /<b>5<\/b> מכירות נסגרו/.test(row) && /דרך המשרד: <b>2<\/b>/.test(row) && /לא דווח: <b>2<\/b>/.test(row) &&
  !/הבעלים/.test(row) && /אינה נספרת בעסקאות/.test(row), row);
check("מכירה אחת בלשון יחיד", /מכירה אחת<\/b> נסגרה/.test(html({ sold: 1, office: 1 })));
check("הדאשבורד קורא ל-office_closing_split במקביל ואינו נופל בכשל",
  /office_closing_split/.test(dash) && /Promise\.all\(\[\s*sb\.rpc\('office_dashboard'/.test(dash) && /\.then\(r => r, \(\) => \(\{ error: true \}\)\)/.test(dash));
check("אין מקף ארוך בטקסט החדש", !/[—–]/.test((viaSrc + dashSrc).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")));

if (failed) { console.error(`\nנכשלו ${failed}`); process.exit(1); }
console.log("\n✓ איך נסגרה המכירה: כל הבדיקות עברו");
