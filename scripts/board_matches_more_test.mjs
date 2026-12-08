// "הצגת עוד" במודעות הלוח שבמגירת ההתאמות (א1): הכפתור, הבקשה ל-20, וכשל רשת.
//   node scripts/board_matches_more_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};

const src = readFileSync("assets/crm.js", "utf8");
const a = src.indexOf("const BOARD_MATCHES_MAX = 20;");
const b = src.indexOf("/* ---------- פוסטים בפייסבוק (ביקוש פתוח)");
const c = src.indexOf("async function loadClientBoardMatches");
const d = src.indexOf("function renderClientMatches");
if ([a, b, c, d].some((x) => x < 0)) { console.error("✗ הקוד לא נמצא ב-crm.js"); process.exit(1); }
const moreSrc = src.slice(a, b);
const loadSrc = src.slice(c, d);

// boardMoreHtml בלבד
const { boardMoreHtml } = new Function(moreSrc + "; return { boardMoreHtml };")();
check("הכל מוצג: אין כפתור", boardMoreHtml(5, 5) === "");
check("יש עוד: כפתור הצגת עוד", /data-board-more/.test(boardMoreHtml(5, 40)));
check("אחרי 20 ויש עוד: אין כפתור, יש הסבר איך מצמצמים", !/data-board-more/.test(boardMoreHtml(20, 40)) && /20 המתאימות ביותר מתוך 40/.test(boardMoreHtml(20, 40)));

function setup({ fail = false } = {}) {
  const calls = [];
  const box = {
    innerHTML: "", isConnected: true, handlers: {},
    addEventListener(t, h) { this.handlers[t] = h; },
  };
  const document = { createElement: () => box };
  const panel = { appendChild() {} };
  let failNext = fail;
  const sb = {
    rpc: (name, args) => {
      calls.push([name, args.p_limit]);
      if (name === "agent_client_demand_matches") return Promise.resolve({ data: null, error: null });
      if (failNext) return Promise.reject(new Error("net"));
      return Promise.resolve({ data: { status: "ok", total: 40, items: Array(args.p_limit).fill({}) }, error: null });
    },
  };
  const env = {
    sb, document, BOARD_MATCHES_MAX: 20,
    boardMatchesHtml: (r) => `<b>${r.items.length}/${r.total}</b>` + (r.items.length < 20 ? '<button data-board-more="1"></button>' : ""),
    demandMatchesHtml: () => "",
  };
  const names = Object.keys(env);
  const load = new Function(...names, loadSrc + "; return loadClientBoardMatches;")(...names.map((n) => env[n]));
  return { load, box, panel, calls, setFail: (v) => (failNext = v) };
}

let t = setup();
await t.load(t.panel, { id: "c1" });
check("בטעינה ראשונה מבקשים 5", t.calls[0][1] === 5 && /5\/40/.test(t.box.innerHTML), t.calls);
const btn = { disabled: false, textContent: "", isConnected: true };
const ev = { target: { closest: (sel) => (sel === "[data-board-more]" ? btn : null) } };
await t.box.handlers.click(ev);
check("הצגת עוד מבקשת 20 ומציירת מחדש", t.calls.some((x) => x[0] === "agent_client_board_matches" && x[1] === 20) && /20\/40/.test(t.box.innerHTML), t.calls);

t = setup();
await t.load(t.panel, { id: "c1" });
t.setFail(true);
const before = t.box.innerHTML;
const btn2 = { disabled: false, textContent: "", isConnected: true };
await t.box.handlers.click({ target: { closest: (sel) => (sel === "[data-board-more]" ? btn2 : null) } });
check("כשל רשת: הרשימה נשארת, והכפתור חוזר לפעול", t.box.innerHTML === before && btn2.disabled === false && /הצגת עוד/.test(btn2.textContent), { html: t.box.innerHTML, btn2 });
t.setFail(false);
await t.box.handlers.click({ target: { closest: (sel) => (sel === "[data-board-more]" ? btn2 : null) } });
check("ניסיון חוזר אחרי כשל מבקש שוב 20", t.calls.filter((x) => x[0] === "agent_client_board_matches" && x[1] === 20).length === 2, t.calls);

check("אין מקף ארוך בטקסט החדש", !/[—–]/.test((moreSrc + loadSrc).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")));
if (failed) { console.error(`\nנכשלו ${failed}`); process.exit(1); }
console.log("\n✓ הצגת עוד במודעות הלוח: כל הבדיקות עברו");
