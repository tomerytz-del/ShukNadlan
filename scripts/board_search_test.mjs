// חיפוש חופשי בלוחות (ב1): בונה הסינון, הקריאה, וההודעות
//   node scripts/board_search_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const mig = readFileSync("supabase/migrations/20280301090000_agent_board_search.sql", "utf8");
const a = crm.indexOf("const BS_FEATS"), b = crm.indexOf("function openBoardSearch");
if (a < 0 || b < 0) { console.error("✗ הקוד לא נמצא"); process.exit(1); }
const src = crm.slice(a, b);

function run({ vals = {}, checked = [], rpc = async () => ({ data: { status: "none" }, error: null }) } = {}) {
  const els = {};
  const el = (id) => (els[id] ||= { value: vals[id] ?? "", textContent: "", innerHTML: "" });
  const env = {
    document: {
      getElementById: el,
      querySelectorAll: () => checked.map((v) => ({ value: v })),
    },
    sb: { rpc: async (n, a) => { env.calls.push({ n, a }); return rpc(n, a); } },
    calls: [], BOARD_MATCHES_MAX: 20, missingSchema: (e) => e.code === "PGRST202", heErr: (e) => e.message,
    boardMatchesHtml: (d) => (d && d.status === "unavailable" ? "" : "<b>" + (d && d.status) + "</b>"),
  };
  const names = Object.keys(env);
  const fns = new Function(...names, src + "; return { bsFilters, runBoardSearch };")(...names.map((k) => env[k]));
  return { fns, env, els };
}

let t = run({ vals: { bsDeal: "rent", bsCity: " עפולה , נצרת עילית ,", bsPriceMax: "6000", bsRoomsMin: "3", bsType: "דירה", bsPriceMin: "" }, checked: ["mamad"] });
const f = t.fns.bsFilters();
check("הסינון: עסקה, ערים בלי רווחים ובלי ריקים, ורק מספרים חיוביים",
  f.deal_type === "rent" && f.cities.join("|") === "עפולה|נצרת עילית" && f.max_price === 6000 && f.min_rooms === 3 && !("min_price" in f), f);
check("סוג נכס ומאפיין נשלחים כמערכים (מאפיין כהעדפה, לא כחובה)", f.property_types[0] === "דירה" && f.preferred_features[0] === "mamad" && !f.required_features, f);

t = run({ vals: { bsDeal: "sale", bsCity: "" } });
await t.fns.runBoardSearch();
check("בלי עיר: הודעה, ובלי קריאה", t.env.calls.length === 0 && /עיר/.test(t.els.bsErr.textContent), t.els.bsErr);

t = run({ vals: { bsDeal: "sale", bsCity: "עפולה" } });
await t.fns.runBoardSearch();
check("קוראת ל-agent_board_search עם תקרת 20 ומציירת את התוצאה",
  t.env.calls[0].n === "agent_board_search" && t.env.calls[0].a.p_limit === 20 && /none/.test(t.els.bsResults.innerHTML), t.env.calls);

t = run({ vals: { bsCity: "חיפה" }, rpc: async () => ({ data: { status: "unavailable" }, error: null }) });
await t.fns.runBoardSearch();
check("עיר שאינה במלאי נאמרת, לא שקט", /אינה במלאי/.test(t.els.bsResults.innerHTML), t.els.bsResults);

t = run({ vals: { bsCity: "עפולה" }, rpc: async () => ({ data: { error: "too_many_cities" }, error: null }) });
await t.fns.runBoardSearch();
check("שגיאת שרת מוצגת בעברית", /חמש ערים/.test(t.els.bsErr.textContent), t.els.bsErr);

t = run({ vals: { bsCity: "עפולה" }, rpc: async () => ({ data: null, error: { code: "PGRST202", message: "x" } }) });
await t.fns.runBoardSearch();
check("לפני המיגרציה: אומרים שהחיפוש עוד לא הופעל", /עוד לא הופעל/.test(t.els.bsErr.textContent) && t.els.bsResults.innerHTML === "", t.els);

check("הדיאלוג ב-crm.html עם כל השדות", ["bsDialog", "bsForm", "bsDeal", "bsCity", "bsType", "bsPriceMin", "bsPriceMax", "bsRoomsMin", "bsRoomsMax", "bsSize", "bsFeats", "bsResults", "bsErr"].every((id) => html.includes(`id="${id}"`)));
check("שורת ניווט (פעולה) ופתיחה מ-navGo", /acc:NAV_BOARD,/.test(crm) && /item\.acc === NAV_BOARD\)\{ openBoardSearch\(\); return; \}/.test(crm));
check("ה-RPC: מרשימה סגורה, בלי כתיבה, עטיפה של client_board_matches",
  /e\.key = any \(array\[/.test(mig) && /public\.client_board_matches\(v_client/.test(mig) && !/\b(insert|update|delete)\b\s+(into|public)/i.test(mig.replace(/--.*$/gm, "")));
check("ההרשאה לכל השלושה, ו-current_agent_id", /from public, anon, authenticated/.test(mig) && /to authenticated, service_role/.test(mig) && /current_agent_id\(\)/.test(mig));

if (failed) { console.error(`\n${failed} בדיקות נכשלו`); process.exit(1); }
