// הסתרת נכס בודד ממשרד (ב7): הדיאלוג, והסיבה לחסימת משרד
//   node scripts/property_share_exclusion_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const mig = readFileSync("supabase/migrations/20280228090000_property_share_exclusions.sql", "utf8");
const cut = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error("✗ לא נמצא בקוד: " + from); process.exit(1); }
  return src.slice(a, b);
};

// ---- pshCall ----
const src = cut(crm, "async function pshCall", "async function openPropertyShareExclusions");
async function call({ data = { success: true }, error = null } = {}) {
  const calls = [], toasts = []; let renders = 0;
  const err = { textContent: "", classList: { add() {}, remove() {} } };
  const env = {
    sb: { rpc: async (n, a) => { calls.push({ n, a }); return { data, error }; } },
    pshProperty: { id: "p1" }, showToast: (m) => toasts.push(m), heErr: (e) => e.message,
    shareErrorMessages: { not_your_property: "אפשר לשתף רק נכס שפורסם על ידך" },
    document: { getElementById: () => err }, pshRender: async () => { renders++; },
  };
  const names = Object.keys(env);
  const fn = new Function(...names, src + "; return pshCall;")(...names.map((k) => env[k]));
  const ok = await fn("a1", true, " מתחרה ");
  return { ok, calls, toasts, renders, err };
}
let r = await call();
check("החרגה קוראת ל-RPC עם הנכס, המשרד והסיבה", r.ok && r.calls[0].n === "set_property_share_exclusion" &&
  r.calls[0].a.p_property_id === "p1" && r.calls[0].a.p_agency_id === "a1" && r.calls[0].a.p_excluded === true, r);
check("הצלחה מציירת מחדש ומודיעה", r.renders === 1 && /הוסר/.test(r.err.textContent), r);
r = await call({ data: { error: "not_your_property" } });
check("שגיאה מהשרת מוצגת, בלי הצלחה", !r.ok && /רק נכס שפורסם/.test(r.err.textContent) && r.renders === 0, r);
r = await call({ data: null, error: { message: "boom" } });
check("כשל רשת מוצג", !r.ok && /boom/.test(r.err.textContent), r);

// ---- המבנה ----
check("הדיאלוג קיים ב-crm.html עם שדה הסיבה", /id="pshDialog"/.test(html) && /id="pshReason"[^>]*maxlength="200"/.test(html));
check("הכפתור בכרטיס מחוץ לתצוגת משרד, גם בלי שיתוף פעיל (החרגה מראש והחזרה)",
  /if \(!officeView\) addQuickAction\(actions, \{\s*label:'הסתרה ממשרד'/.test(crm) && !/if \(p\.shared_with_partners && !officeView\)\{[^}]*?label:'הסתרה ממשרד'/.test(crm));
check("סיבה לחסימת משרד נשמרת, ונופלת לבלעדיה כשהעמודה חסרה",
  /shareReasonColumn/.test(crm) && /select\('agency_id, reason'\)/.test(crm) && /reason: String\(shareExcludedReasons/.test(crm));

// ---- המיגרציה: שני המנועים מכבדים את ההחרגה ----
const uses = (mig.match(/public\.property_share_exclusions pe/g) || []).length;
check("שני המנועים (share_property_for_agent, unpublished_collab_fanout) בודקים החרגה, והראשון גם בביטול", uses === 3, uses);
check("הכתיבה רק דרך ה-RPC: אין הרשאת כתיבה לטבלה", /grant select on table public\.property_share_exclusions to authenticated/.test(mig) &&
  !/grant (all|insert|update|delete)[^;]*property_share_exclusions to authenticated/.test(mig));

process.exit(failed ? 1 : 0);
