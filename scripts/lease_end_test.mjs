// תזכורת סיום שכירות (ב3): השאלה בסימון "הושכר", שדה הטופס, והנפילה כשהעמודה עוד לא קיימת.
//   node scripts/lease_end_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const cut = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error("✗ לא נמצא בקוד: " + from); process.exit(1); }
  return src.slice(a, b);
};

// ---- parseLeaseEnd / askLeaseEnd ----
const leaseSrc = cut(crm, "function parseLeaseEnd", "/* איך נסגרה המכירה (sale_closed_via");
const lease = new Function("prompt", "isoToday", leaseSrc + "; return { parseLeaseEnd, askLeaseEnd };");
const { parseLeaseEnd } = lease(() => null, () => "2026-12-09");
check("תאריך עתידי ותקין נשמר, והיום עצמו מותר",
  parseLeaseEnd("2027-03-01", "2026-12-09") === "2027-03-01" && parseLeaseEnd(" 2026-12-09 ", "2026-12-09") === "2026-12-09");
check("ריק, ביטול, פורמט שגוי, תאריך שעבר ותאריך שאינו קיים - לא דווח",
  [null, "", "x", "1.3.2027", "2026-12-08", "2027-02-31", "2027-13-01"].every((v) => parseLeaseEnd(v, "2026-12-09") === null));
check("askLeaseEnd קורא ל-prompt ומעביר ל-parseLeaseEnd",
  lease(() => "2027-05-05", () => "2026-12-09").askLeaseEnd() === "2027-05-05" &&
  lease(() => null, () => "2026-12-09").askLeaseEnd() === null);

// ---- setPropertyStatus ----
const stSrc = cut(crm, "async function setPropertyStatus", "/* הכרטיס נבנה מחדש ב-loadProperties");
function runStatus(next, { failFirstWith = null, lease = "2027-05-05" } = {}) {
  const updates = []; const toasts = [];
  let call = 0;
  const sb = { from: () => ({ update: (patch) => ({ eq: () => ({ select: async () => {
    updates.push({ ...patch });
    call++;
    if (call === 1 && failFirstWith) return { error: { message: failFirstWith }, data: null };
    return { error: null, data: [{ id: "p1" }] };
  } }) }) }) };
  const env = {
    sb, confirm: () => true, PROPERTY_STATUS_CONFIRM: {}, propertyIsExpired: () => false, propertyStatusKey: (p) => p.status,
    propertyInNegotiation: () => false, propertyNegotiationOnSite: () => false,
    askClosingDetails: () => ({}), askClosingVia: () => null, askClosedViaPlatform: () => null, askLeaseEnd: () => lease,
    actionLabel: () => "x", setActionLabel() {}, propUpdateError: (res, msg) => res.error || ((res.data && res.data.length) ? null : { message: msg }),
    propertyStatusErrorText: (e) => "ERR " + e.message, showToast: (m) => toasts.push(m),
    propIsOfficeView: () => false, licenseState: null, refreshLicenseHold() {}, loadProperties: async () => {},
    propRowById: () => null, refreshOpenPropertyStatusPanel() {},
  };
  const names = Object.keys(env);
  const fn = new Function(...names, stSrc + "; return setPropertyStatus;")(...names.map((n) => env[n]));
  return fn({ id: "p1", status: "active", price: 1000 }, next, null, "a1").then(() => ({ updates, toasts }));
}
let r = await runStatus("rented");
check("הושכר כותב את תום החוזה באותו update עם הסטטוס", r.updates.length === 1 && r.updates[0].status === "rented" && r.updates[0].lease_ends_on === "2027-05-05", r);
r = await runStatus("rented", { lease: null });
check("לא דווח: נכתב null, כדי שהשכרה חוזרת לא תשאיר תאריך ישן", r.updates[0].lease_ends_on === null, r);
r = await runStatus("sold");
check("מכירה אינה שואלת על חוזה", !("lease_ends_on" in r.updates[0]), r);
r = await runStatus("rented", { failFirstWith: 'column "lease_ends_on" of relation "properties" does not exist' });
check("עמודה שעוד אינה קיימת: עדכון שני בלעדיה, והסטטוס נכתב",
  r.updates.length === 2 && r.updates[1].status === "rented" && !("lease_ends_on" in r.updates[1]) && !r.toasts.some((t) => /^ERR/.test(t)), r);
r = await runStatus("rented", { failFirstWith: "permission denied" });
check("שגיאה אחרת לא מנוסה שוב, ומוצגת", r.updates.length === 1 && r.toasts.some((t) => t.startsWith("ERR permission denied")), r);

// ---- שדה הטופס ----
const pay = (hidden, value, known, editing) => {
  const input = { value, closest: () => ({ hidden }) };
  const env = { document: { getElementById: () => input }, editingPropertyId: editing, npLeaseKnownFor: known };
  const names = Object.keys(env);
  const src = cut(crm, "function npLeasePayload", "function loadLeaseEnd");
  return new Function(...names, src + "; return npLeasePayload();")(...names.map((n) => env[n]));
};
check("שדה מוסתר (לא הושכר או נכס חדש): לא נכתב", JSON.stringify(pay(true, "2027-01-01", "p1", "p1")) === "{}");
check("יש תאריך: נכתב", pay(false, "2027-01-01", null, "p1").lease_ends_on === "2027-01-01");
check("תאריך שנמחק, והעמודה ידועה: נכתב null", "lease_ends_on" in pay(false, "", "p1", "p1") && pay(false, "", "p1", "p1").lease_ends_on === null);
check("ריק והעמודה לא ידועה (המיגרציה עוד לא עלתה): לא נכתב", JSON.stringify(pay(false, "", null, "p1")) === "{}");
check("השדה מוסתר כברירת מחדל ב-crm.html", /<div class="field" hidden><label for="npLeaseEnds">/.test(html));
const refreshSrc = cut(crm, "function refreshOpenPropertyStatusPanel", "/* מחיקה סופית");
check("שינוי סטטוס מתוך הטופס מרענן את שדה תום החוזה", /loadLeaseEnd\(fresh\)/.test(refreshSrc), refreshSrc);
check("סוג המשימה מופיע בהגדרות היומן", /kind:'lease_end'/.test(crm));

if (failed) { console.error(`\n${failed} בדיקות נכשלו`); process.exit(1); }
console.log("\n✓ תזכורת סיום שכירות: כל הבדיקות עברו");
