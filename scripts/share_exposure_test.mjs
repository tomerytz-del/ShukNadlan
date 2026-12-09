// שיתוף חלקי של נכס (ב6): הכפתור ב-CRM, וההסתרה בחיפוש של גבריאלה
//   node scripts/share_exposure_test.mjs
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const cut = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error("✗ לא נמצא בקוד: " + from); process.exit(1); }
  return src.slice(a, b);
};

// ---- partialExposureIds (agent.ts) ----
const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
const tsSrc = cut(agent, "export async function partialExposureIds", "/** הליבה של search_properties");
const jsSrc = stripTypeScriptTypes(tsSrc.replace("export ", "")).replace(/\/\/ deno-lint-ignore[^\n]*\n/g, "");
const partialExposureIds = new Function(jsSrc + "; return partialExposureIds;")();
const fakeDb = (res) => ({ from: () => ({ select: () => ({ in: () => ({ eq: async () => res }) }) }) });
let s = await partialExposureIds(fakeDb({ data: [{ id: "a" }], error: null }), ["a", "b"]);
check("רק הנכס בחשיפה חלקית מוסתר", s.size === 1 && s.has("a"), [...s]);
s = await partialExposureIds(fakeDb({ data: null, error: { message: "column properties.share_exposure does not exist" } }), ["a", "b"]);
check("עמודה שעוד לא קיימת: אין חשיפה חלקית, ולא נכשלים", s.size === 0, [...s]);
s = await partialExposureIds(fakeDb({ data: null, error: { message: "timeout" } }), ["a", "b"]);
check("כל שגיאה אחרת נכשלת סגור: כל המספרים בשת\"פ מוסתרים", s.size === 2, [...s]);
s = await partialExposureIds(fakeDb({ data: [], error: null }), []);
check("בלי נכסים בשת\"פ אין שאילתה", s.size === 0);
check("showNumber מסתיר מספר בית רק בנכס shared שבחשיפה חלקית",
  /source !== "market" && !\(source === "shared" && partialShared\.has\(String\(p\.id\)\)\)/.test(agent));

// ---- toggleShareExposure (crm.js) ----
const crm = readFileSync("assets/crm.js", "utf8");
const tSrc = cut(crm, "async function toggleShareExposure", "async function unshareProperty");
function runToggle({ current = "full", readError = null, confirmAnswer = true, updateError = null } = {}) {
  const updates = [], toasts = [], asked = [];
  const sb = { from: () => ({
    select: () => ({ eq: () => ({ single: async () => readError ? { data: null, error: readError } : { data: { share_exposure: current }, error: null } }) }),
    update: (patch) => ({ eq: async () => { updates.push(patch); return { error: updateError }; } }),
  }) };
  const env = {
    sb, missingSchema: (e) => /does not exist|schema cache|could not find/i.test(e?.message || ""), heErr: (e) => e.message,
    confirm: (q) => { asked.push(q); return confirmAnswer; }, showToast: (m) => toasts.push(m),
    actionLabel: () => "x", setActionLabel() {},
  };
  const names = Object.keys(env);
  const fn = new Function(...names, tSrc + "; return toggleShareExposure;")(...names.map((n) => env[n]));
  const btn = { disabled: false };
  return fn({ id: "p1", title: "דירה" }, btn, "a1").then(() => ({ updates, toasts, asked, btn }));
}
let r = await runToggle({ current: "full" });
check("מלאה הופכת לחלקית, אחרי אישור", r.updates.length === 1 && r.updates[0].share_exposure === "partial", r);
r = await runToggle({ current: "partial" });
check("חלקית חוזרת למלאה", r.updates[0].share_exposure === "full", r);
r = await runToggle({ current: "full", confirmAnswer: false });
check("ביטול באישור לא כותב", r.updates.length === 0, r);
r = await runToggle({ current: "full" });
check("האישור מזהיר שמספר בית בכותרת או בתיאור נשאר", /בכותרת או בתיאור/.test(r.asked[0]), r.asked);
r = await runToggle({ readError: { message: 'column properties.share_exposure does not exist' } });
check("עמודה חסרה: הודעה שהיכולת לא הופעלה, בלי כתיבה", r.updates.length === 0 && /לא הופעלה/.test(r.toasts[0]), r);
r = await runToggle({ updateError: { message: "denied" } });
check("כשל בכתיבה מדווח והכפתור חוזר לפעול", /שגיאה/.test(r.toasts[0]) && r.btn.disabled === false, r);
check("הכפתור מופיע רק בנכס משותף ומחוץ לתצוגת משרד",
  /if \(p\.shared_with_partners && !officeView\)\{\s*addQuickAction\(actions, \{\s*label:'חשיפה בשת״פ'/.test(crm));

process.exit(failed ? 1 : 0);
