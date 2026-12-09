// שדות מותאמים למשרד בכרטיס לקוח/ה (ב11)
//   node scripts/client_custom_fields_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const mig = readFileSync("supabase/migrations/20280303090000_agency_client_fields.sql", "utf8");
const a = crm.indexOf("let agencyClientFields"), b = crm.indexOf("function clientNeighborhoodColumnMissing");
if (a < 0 || b < 0) { console.error("✗ הקוד לא נמצא"); process.exit(1); }
const src = crm.slice(a, b);

function env({ fields = [], row = null, inputs = [] } = {}) {
  const els = {};
  const el = (id) => (els[id] ||= { value: "", textContent: "", innerHTML: "", hidden: false, disabled: false });
  const e = {
    document: { getElementById: el, querySelectorAll: () => inputs },
    currentAgent: { agency_id: "ag" }, editingClientRow: row, esc: (x) => String(x ?? ""),
    sb: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ order: async () => ({ data: fields, error: null }) }) }) }) }) },
    missingSchema: () => false, heErr: (x) => x.message, confirm: () => true, propIsManager: () => true, loadClients: () => {},
  };
  const names = Object.keys(e);
  const fns = new Function(...names, src + "; return { loadAgencyClientFields, clientCustomPairs, renderClientCustom, collectClientCustom, clientCustomColumnMissing, setF(f){ agencyClientFields = f; } };")(...names.map((k) => e[k]));
  return { fns, els };
}

const F = [
  { id: "f1", label: "מקור", kind: "text", options: [], active: true },
  { id: "f2", label: "יועץ", kind: "select", options: ["א", "ב"], active: true },
  { id: "f3", label: "ישן", kind: "text", options: [], active: false },
];
let t = env({ fields: F });
await t.fns.loadAgencyClientFields();
const pairs = t.fns.clientCustomPairs({ custom_fields: { f1: "פייסבוק", f3: "ערך ישן", fx: "זר", f2: "" } });
check("זוגות לתצוגה: לפי הגדרה, בלי ריקים ובלי שדה לא מוכר, ושדה שכבה עם ערך מוצג",
  JSON.stringify(pairs) === JSON.stringify([["מקור", "פייסבוק"], ["ישן", "ערך ישן"]]), pairs);

t.fns.renderClientCustom({ f2: "ב" });
check("הטופס מציג רק שדות פעילים, ובחירה מסומנת", /data-cf="f1"/.test(t.els.clCustom.innerHTML) && !/data-cf="f3"/.test(t.els.clCustom.innerHTML) && /value="ב" selected/.test(t.els.clCustom.innerHTML) && t.els.clCustomWrap.hidden === false, t.els.clCustom);

t = env({ fields: F, row: { custom_fields: { f3: "ערך ישן", f1: "ישן" } }, inputs: [{ dataset: { cf: "f1" }, value: " חדש " }, { dataset: { cf: "f2" }, value: "" }] });
await t.fns.loadAgencyClientFields();
const out = t.fns.collectClientCustom();
check("איסוף: ערכים מקוצצים, ריק נשמט, וערך של שדה שכבה נשמר", out.f1 === "חדש" && out.f3 === "ערך ישן" && !("f2" in out), out);

t = env({ fields: [] });
await t.fns.loadAgencyClientFields();
t.fns.renderClientCustom({});
check("בלי שדות: הבלוק מוסתר", t.els.clCustomWrap.hidden === true);
check("העמודה חסרה מזוהה", t.fns.clientCustomColumnMissing({ code: "PGRST204", message: "Could not find the 'custom_fields' column" }) && !t.fns.clientCustomColumnMissing({ code: "23505", message: "custom_fields" }));

check("שמירה: custom_fields נשלח רק כשיש שדות, עם גיבוי לעמודה חסרה",
  /if \(agencyClientFields && agencyClientFields\.length && !foreignClient\) payload\.custom_fields = customValues;/.test(crm) && /clientCustomColumnMissing\(error\)\)\{ delete payload\.custom_fields/.test(crm));
check("חיפוש וכרטיס משתמשים באותם זוגות", /clientCustomPairs\(c\)\.map\(\(\[, v\]\) => v\)/.test(crm) && /clientCustomPairs\(c\)\.map\(\(\[l, v\]\)/.test(crm));
check("הדיאלוג, הבלוק בטופס ושורת הניווט (מנהל/ת בלבד)", ["cfDialog", "cfForm", "cfList", "cfLabel", "cfKind", "cfOpts", "cfErr", "clCustomWrap", "clCustom"].every((id) => html.includes(`id="${id}"`))
  && /item\.acc === NAV_CFIELDS\) return dashView === 'agent' && propIsManager\(\)/.test(crm) && /NAV_CFIELDS\)\{ openClientFields\(\)/.test(crm));
check("המסד: כתיבה למנהל/ת בלבד, תקרת 10, ואימות בטריגר",
  /current_member_role\(\) = 'manager'/.test(mig) && />= 10/.test(mig) && /custom_field_invalid/.test(mig) && /agent_clients_custom_fields_guard_trg/.test(mig));

if (failed) { console.error(`\n${failed} בדיקות נכשלו`); process.exit(1); }
