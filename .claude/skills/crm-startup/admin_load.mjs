// מדידת הכניסה של מנהל/ת פלטפורמה ב-CRM, והמעבר לתצוגת הניהול אחריה.
//
//   node admin_load.mjs <תיקיית אתר> manager [השהיה ב-ms]
//
// אותו Supabase מדומה כמו dashboard_load.mjs (‏150ms לבקשה), ושלושה שלבים:
// ‏loadDashboard ועד שקט, ‏setDashView('admin') ועד שקט, ופתיחת מסך עם דוח
// (‏dashPanelOps) ועד שקט. "שקט" = 800ms בלי בקשה חדשה, והזמן הוא עד יציאת
// הבקשה האחרונה - בלי התשובה שלה.
//
// **למה לא dashboard_load.mjs לבד:** הוא נגמר בסוף loadDashboard, והדוחות של
// הניהול יצאו לפני 2.0 רק במעבר לתצוגת הניהול. מדידה של הכניסה בלבד הראתה
// "אין הבדל" (‏1,760 מול 1,770ms), והמעבר הוא שירד מ-20 בקשות ל-0
// (‏docs/admin-redesign/v2-plan.md, 24.12.2026).
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';

const root = process.argv[2];
const role = process.argv[3] || 'agent';
const DELAY = Number(process.argv[4] || 150);
if (!root) { console.error('usage: node dashboard_load.mjs <site dir> [agent|manager] [delay ms]'); process.exit(2); }

const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 412, height: 900 } });
await pg.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.hostname === 'x.test') return r.fulfill({ path: root + u.pathname }).catch(() => r.fulfill({ status: 404 }));
  return r.fulfill({ status: 200, body: '' });   // CDN, גופנים, אנליטיקס - לא חלק מהשאלה
});
await pg.addInitScript(({ DELAY, role }) => {
  window.__calls = 0;
  const manager = role === 'manager';
  const AGENT = {
    id: 'a1', agency_id: 'g1', slug: 't', display_name: 'בדיקה', role: manager ? 'manager' : 'agent',
    tier: 'premium', credit_balance: 100, is_platform_admin: manager, is_mortgage_advisor: false,
    ethics_code_accepted_at: '2026-01-01', ethics_code_version: 99, tier_selected_at: '2026-01-01',
    email: 'a@b.c', phone: '0500000000', license_number: '1', gallery: [], specialties: [],
  };
  const PROPS = [...Array(20)].map((_, i) => ({ id: 'p' + i, status: 'active', deal_type: 'sale', price: 1e6,
    agent_id: 'a1', created_at: '2026-10-01', features: [], images: [], title: 'נכס ' + i, city: 'עפולה' }));
  const CLIENTS = [...Array(10)].map((_, i) => ({ id: 'c' + i, full_name: 'לקוח ' + i, status: 'active', created_at: '2026-10-01' }));
  const user = { id: 'u1', email: 'a@b.c' };
  // שכונה אחת ועיר אחת: ‏ensureNeighborhoodsLoaded בודקת `allNeighborhoods.length`,
  // ורשימה ריקה גרמה לכל קורא לטעון אותה מחדש - סבב מדומה שאינו קיים באתר
  // (‏2.11.2026: ‏loadClients ישבה עליו, והוא נראה כחלק מהשרשרת).
  const HOODS = [{ id: 'n1', city: 'עפולה', name: 'מרכז', city_id: 'c1', is_planned: false, is_industrial: false }];
  const rows = t => t === 'properties' ? PROPS : t === 'agent_clients' ? CLIENTS
    : t === 'agency_members' ? [AGENT] : t === 'agencies' ? [{ id: 'g1', name: 'משרד' }]
    : t === 'neighborhoods' ? HOODS : t === 'market_cities_public' ? [{ city_id: 'c1', market_slug: 'afula' }] : [];
  // בונה שאילתה מדומה: כל שרשור מחזיר אותו, והבקשה "יוצאת" רק ב-then -
  // בדיוק כמו ב-supabase-js, ולכן גם המוקש של שאילתה שלא יצאה נמדד נכון
  function builder(table) {
    let single = false;
    const self = new Proxy(function () {}, {
      get(t, k) {
        if (k === 'then') {
          window.__calls++;
          const all = rows(table);
          const data = single ? (all[0] || null) : all;
          const P = new Promise(res => setTimeout(() => res({ data, error: null, count: 0 }), DELAY));
          return (a, c) => P.then(a, c);
        }
        if (k === 'single' || k === 'maybeSingle') return () => { single = true; return self; };
        if (k === 'catch' || k === 'finally') return f => Promise.resolve()[k](f);
        return () => self;
      },
      apply() { return self; },
    });
    return self;
  }
  const client = {
    from: t => builder(t), rpc: f => builder('rpc:' + f),
    auth: {
      getSession: async () => ({ data: { session: { user, access_token: 'x' } } }),
      getUser: async () => ({ data: { user } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({}),
    },
    storage: { from: () => builder('storage') }, functions: { invoke: () => builder('fn') },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  };
  Object.defineProperty(window, 'supabase', { value: { createClient: () => client }, writable: false });
  window.fetch = () => new Promise(res => setTimeout(() =>
    res(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })), DELAY));
}, { DELAY, role });

const errs = [];
pg.on('pageerror', e => errs.push(e.message));
await pg.goto('http://x.test/crm.html');
const r = await pg.evaluate(async () => {
  const quiet = async (ms) => { let last = window.__calls, at = performance.now();
    while (performance.now() - at < ms) { await new Promise(r => setTimeout(r, 25)); if (window.__calls !== last) { last = window.__calls; at = performance.now(); } }
    return at; };
  const t0 = performance.now(); let err = null;
  try { await loadDashboard({ id: 'u1', email: 'a@b.c' }); } catch (e) { err = String(e); }
  const dash = Math.round(performance.now() - t0), cDash = window.__calls;
  const endLogin = await quiet(800); const cLogin = window.__calls;
  const t1 = performance.now(); setDashView('admin');
  const endAdmin = await quiet(800);
  // ואז פתיחה של מסך עם דוח (בריאות) - מה שעולה רק כשנכנסים אליו
  const c2 = window.__calls, t2 = performance.now(); gotoSection('dashPanelOps');
  const endOps = await quiet(800);
  return { loadDashboard_ms: dash, calls_in_loadDashboard: cDash, login_settle_ms: Math.round(endLogin - t0), calls_login: cLogin,
           admin_settle_ms: Math.max(0, Math.round(endAdmin - t1)), calls_admin: window.__calls - cLogin - (window.__calls - c2),
           ops_settle_ms: Math.max(0, Math.round(endOps - t2)), calls_ops: window.__calls - c2, err };
});
console.log(JSON.stringify({ role, delay: DELAY, ...r, pageErrors: errs.slice(0, 5) }));
await b.close();
