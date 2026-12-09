// תשובות מוגדרות לגבריאלה (ב14): הדיאלוג ב-CRM, והחיבור ל-get_property
//   node scripts/bot_faq_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const agent = readFileSync("supabase/functions/whatsapp-webhook/public-agent.ts", "utf8");
const mig = readFileSync("supabase/migrations/20280302090000_agent_bot_faq.sql", "utf8");
const a = crm.indexOf("let faqRows"), b = crm.indexOf("function openBotFaq");
if (a < 0 || b < 0) { console.error("✗ הקוד לא נמצא"); process.exit(1); }
const src = crm.slice(a, b);

function run({ rows = [], insertError = null, mutate = { data: [{ id: "r1" }], error: null } } = {}) {
  const els = {};
  const el = (id) => (els[id] ||= { value: "", textContent: "", innerHTML: "", disabled: false });
  const log = [];
  const chain = (kind, payload) => {
    const c = {
      eq: () => c, order: () => c, select: () => (kind === "select" ? c : Promise.resolve(mutate)),
      then: (res) => res(kind === "select" ? { data: rows, error: null } : mutate),
    };
    return c;
  };
  const env = {
    document: { getElementById: el },
    sb: { from: () => ({
      select: () => chain("select"),
      insert: async (r) => { log.push(["insert", r]); return { error: insertError }; },
      update: (p) => { log.push(["update", p]); return chain("mut"); },
      delete: () => { log.push(["delete"]); return chain("mut"); },
    }) },
    currentAgent: { id: "ag1" }, missingSchema: () => false, heErr: (e) => e.message, esc: (x) => String(x),
  };
  const names = Object.keys(env);
  const fns = new Function(...names, src + "; return { faqLoad, faqSubmit, faqRowAction, get rows(){ return faqRows; }, setRows(r){ faqRows = r; } };")(...names.map((k) => env[k]));
  return { fns, els, log };
}

let t = run();
t.els.faqQ = { value: "", textContent: "" }; t.els.faqA = { value: "x" };
await t.fns.faqSubmit();
check("שאלה או תשובה קצרות לא נשמרות", t.log.length === 0 && /3 תווים/.test(t.els.faqErr.textContent), t.els.faqErr);

t = run();
t.els.faqQ = { value: " יש גמישות? " }; t.els.faqA = { value: " תלוי בהצעה " };
await t.fns.faqSubmit();
check("שמירה: מקוצצת, עם הסוכן/ת והסדר", t.log[0][0] === "insert" && t.log[0][1].question === "יש גמישות?" && t.log[0][1].answer === "תלוי בהצעה" && t.log[0][1].agent_id === "ag1", t.log);

t = run({ insertError: { message: "bot_faq_limit" } });
t.els.faqQ = { value: "שאלה" }; t.els.faqA = { value: "תשובה" };
await t.fns.faqSubmit();
check("התקרה מהמסד מוצגת בעברית", /15/.test(t.els.faqErr.textContent), t.els.faqErr);

t = run({ rows: [{ id: "r1", question: "ש", answer: "ת", active: true }] });
t.fns.setRows([{ id: "r1", question: "ש", answer: "ת", active: true }]);
await t.fns.faqRowAction({ dataset: { faqToggle: "r1" } });
check("כיבוי מעדכן active=false", t.log.some((l) => l[0] === "update" && l[1].active === false), t.log);

t = run({ mutate: { data: [], error: null } });
t.fns.setRows([{ id: "r1", question: "ש", answer: "ת", active: true }]);
await t.fns.faqRowAction({ dataset: { faqDel: "r1" } });
check("0 שורות (RLS) אינו הצלחה", /לא נמצאה/.test(t.els.faqErr.textContent), t.els.faqErr);

check("הדיאלוג ב-crm.html", ["faqDialog", "faqForm", "faqList", "faqQ", "faqA", "faqErr", "faqAdd", "faqClose"].every((id) => html.includes(`id="${id}"`)));
check("שורת ניווט (פעולה) ופתיחה מ-navGo", /acc:NAV_FAQ,/.test(crm) && /item\.acc === NAV_FAQ\)\{ openBotFaq\(\); return; \}/.test(crm));
check("get_property מחזיר את התשובות הפעילות של הסוכן/ת של הנכס, מנוקות",
  /loadAgentFaq\(ctx, String\(p\.agent_id\), /.test(agent) && /\.eq\("active", true\)/.test(agent) && /clean\(String\(r\.answer/.test(agent) && /agent_faq_note/.test(agent) && /לדברי הסוכן/.test(agent) && /streetRe/.test(agent));
check("המסד: RLS של הסוכן/ת, תקרת 15 בטריגר, והרשאות מפורשות",
  /current_agent_id\(\)/.test(mig) && />= 15/.test(mig) && /enable row level security/.test(mig) && /grant all on table public\.agent_bot_faq to service_role/.test(mig));

if (failed) { console.error(`\n${failed} בדיקות נכשלו`); process.exit(1); }
