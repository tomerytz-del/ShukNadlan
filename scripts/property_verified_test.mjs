// "אימתתי" (ב12): שעון "לא נגעו בו" וכפתור הסימון
//   node scripts/property_verified_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const cut = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error("✗ לא נמצא בקוד: " + from); process.exit(1); }
  return src.slice(a, b);
};

// ---- propertyIsStale ----
const staleSrc = cut(crm, "function propertyIsStale", "/* כמו missing_house_number");
const isStale = new Function("priceOf", staleSrc + "; return propertyIsStale;")(() => 60);
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
const base = { created_at: ago(200), updated_at: ago(100), bumped_at: null };
check("בלי אימות, נכס שלא נגעו בו 100 יום ישן", isStale(base) === true);
check("אימות לפני 5 ימים מחזיר אותו לטרי", isStale({ ...base, verified_at: ago(5) }) === false);
check("אימות ישן מ-60 יום לא מציל", isStale({ ...base, verified_at: ago(90) }) === true);
check("בלי העמודה (המיגרציה עוד לא רצה) ההתנהגות כמו קודם", isStale({ ...base, verified_at: undefined }) === true);

// ---- verifyProperty ----
const vSrc = cut(crm, "async function verifyProperty", "async function unshareProperty");
async function run({ rows = [{ id: "p1" }], error = null } = {}) {
  const updates = [], toasts = []; let reloads = 0;
  const sb = { from: () => ({ update: (patch) => ({ eq: () => ({ select: async () => { updates.push(patch); return { data: rows, error }; } }) }) }) };
  const env = {
    sb, actionLabel: () => "x", setActionLabel() {}, showToast: (m) => toasts.push(m), heErr: (e) => e.message,
    missingSchema: (e) => /does not exist|schema cache|could not find/i.test(e?.message || ""),
    loadProperties: async () => { reloads++; },
  };
  const names = Object.keys(env);
  const fn = new Function(...names, vSrc + "; return verifyProperty;")(...names.map((n) => env[n]));
  const btn = { disabled: false };
  await fn({ id: "p1" }, btn, "a1");
  return { updates, toasts, reloads, btn };
}
let r = await run();
check("הסימון כותב 'now' (שעון המסד) ורק את verified_at", r.updates.length === 1 && r.updates[0].verified_at === "now" && Object.keys(r.updates[0]).length === 1, r);
check("הצלחה: הודעה, וטעינה מחדש", /נבדק היום/.test(r.toasts[0]) && r.reloads === 1, r);
r = await run({ rows: [] });
check("0 שורות (RLS) אינו הצלחה", /אין הרשאה/.test(r.toasts[0]) && r.reloads === 0 && r.btn.disabled === false, r);
r = await run({ rows: null, error: { message: 'column "verified_at" does not exist' } });
check("עמודה חסרה: הודעה שהיכולת עוד לא הופעלה", /לא הופעל/.test(r.toasts[0]) && r.reloads === 0, r);
check("העמודה נטענת בשאילתה הראשונה בלבד ונופלת בנפרד מקבוצת \"לא פורסם\"",
  /PROPERTY_VERIFIED_COLUMN = ', verified_at'/.test(crm) && !/PROPERTY_UNPUBLISHED_COLUMNS = '[^']*verified_at/.test(crm) &&
  /if \(verifiedSchemaMissing\(error\)\)/.test(crm));
check("הכפתור רק לבעלים של הנכס", /label:'אימתתי'/.test(crm) && /p\.agent_id === agentId\)\) addQuickAction\(actions, \{\s*label:'אימתתי'/.test(crm));
check("שאילתת המשרד שומרת את כיווני האוויר גם כשרק verified_at חסרה",
  /verifiedSchemaMissing\(r\.error\) \? officeQuery\(propSelect \+ ', air_directions, living_room_sqm'\)/.test(crm));

process.exit(failed ? 1 : 0);
