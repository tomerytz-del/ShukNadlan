/**
 * כפתור וואטסאפ שנפתח על //crm: הנתיב עם לוכסן כפול, replaceState,
 * כניסה, ופתיחת accNotifPrefs. בלי רשת אמיתית ובלי כתיבה לפרודקשן.
 *
 *     node scripts/crm_double_slash_test.mjs
 *
 * דורש playwright או playwright-core, וכרום מקומי.
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8771;

let chromium;
try { ({ chromium } = require('playwright')); }
catch {
  try { ({ chromium } = require('playwright-core')); }
  catch {
    try { ({ chromium } = require('/tmp/pw/node_modules/playwright-core')); }
    catch (err) {
      console.error('חסר playwright:', err.message);
      process.exit(2);
    }
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

function collapse(pathname) {
  return '/' + String(pathname || '/').replace(/^\/+/, '');
}

function fileFor(urlPath) {
  const path = collapse(urlPath.split('?')[0].split('#')[0]);
  if (path === '/crm' || path === '/crm.html') return join(ROOT, 'crm.html');
  const rel = path.replace(/^\//, '');
  const full = join(ROOT, rel);
  if (!full.startsWith(ROOT)) return null;
  if (existsSync(full) && statSync(full).isFile()) return full;
  return null;
}

const server = createServer((req, res) => {
  const file = fileFor(req.url || '/');
  if (!file) { res.writeHead(404); res.end('missing'); return; }
  let body = readFileSync(file);
  if (file.endsWith('crm.html')) {
    body = Buffer.from(body.toString('utf8').replace(/\sintegrity="[^"]*"/g, ''));
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(body);
});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const AGENT = {
  id: 'a1', agency_id: 'g1', slug: 't', display_name: 'בדיקה', role: 'agent',
  tier: 'premium', credit_balance: 100, is_platform_admin: false, is_mortgage_advisor: false,
  ethics_code_accepted_at: '2026-01-01', ethics_code_version: 99, tier_selected_at: '2026-01-01',
  email: 'a@b.c', phone: '0500000000', license_number: '1', gallery: [], specialties: [],
};
const SESSION = { access_token: 'x', user: { id: 'u1', email: 'a@b.c' } };

const STUB = `
window.__listeners = [];
window.__session = window.__initSession || null;
function builder(table){
  let single = false;
  const rows = table === 'agency_members' ? [${JSON.stringify(AGENT)}]
    : table === 'agencies' ? [{ id:'g1', name:'משרד' }]
    : [];
  const self = new Proxy(function(){}, {
    get(t, k){
      if (k === 'then') {
        const data = single ? (rows[0] || null) : rows;
        const p = Promise.resolve({ data, error: null, count: rows.length });
        return (a, c) => p.then(a, c);
      }
      if (k === 'single' || k === 'maybeSingle') return () => { single = true; return self; };
      if (k === 'catch' || k === 'finally') return (f) => Promise.resolve()[k](f);
      return () => self;
    },
    apply(){ return self; },
  });
  return self;
}
window.supabase = { createClient: () => ({
  auth: {
    getSession: async () => ({ data: { session: window.__session } }),
    getUser: async () => ({ data: { user: window.__session && window.__session.user } }),
    onAuthStateChange: (cb) => { window.__listeners.push(cb); setTimeout(() => cb('INITIAL_SESSION', window.__session), 0); return { data: { subscription: { unsubscribe(){} } } }; },
    signInWithPassword: async () => {
      window.__session = ${JSON.stringify(SESSION)};
      window.__listeners.forEach((cb) => cb('SIGNED_IN', window.__session));
      return { data: { session: window.__session }, error: null };
    },
    signOut: async () => ({ error: null }),
  },
  from: (t) => builder(t),
  rpc: () => builder('rpc'),
  storage: { from: () => builder('storage') },
  functions: { invoke: async () => ({ data: {}, error: null }) },
  channel: () => ({ on(){ return this; }, subscribe(){ return this; } }),
  removeChannel(){},
}) };
`;

let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? '✓ ' : '✗ ') + name + (ok || detail === undefined ? '' : ' - ' + JSON.stringify(detail)));
  if (!ok) failed++;
};

const chrome = process.env.CHROME_PATH
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome'].find((p) => existsSync(p));

const browser = await chromium.launch({
  headless: true,
  executablePath: chrome,
  args: ['--no-sandbox'],
});

async function open(path, session) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (/supabase-js|@supabase/.test(url)) {
      return route.fulfill({ contentType: 'application/javascript', body: STUB });
    }
    if (url.startsWith(`http://127.0.0.1:${PORT}`)) return route.continue();
    return route.abort();
  });
  await page.addInitScript((s) => { window.__initSession = s; }, session);
  await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  return { ctx, page, errors };
}

try {
  const raw = await browser.newPage();
  await raw.goto(`http://127.0.0.1:${PORT}/crm?goto=accNotifPrefs`, { waitUntil: 'domcontentloaded' });
  const threw = await raw.evaluate(() => {
    const fake = '//crm' + location.search;
    try { history.replaceState(history.state, '', fake); return null; }
    catch (e) { return String(e && e.name); }
  });
  check('replaceState עם //crm זורק SecurityError', threw === 'SecurityError', threw);
  await raw.close();

  const guest = await open('//crm?goto=accNotifPrefs&focus=lead_wa&wc=a1b2c3d4e5f6&wt=notif_prefs#kept', null);
  await guest.page.waitForSelector('#loginScreen', { state: 'visible', timeout: 10000 });
  const guestState = await guest.page.evaluate(() => ({
    href: location.href,
    pathname: location.pathname,
    search: location.search,
    hash: location.hash,
    login: document.getElementById('loginScreen').style.display,
  }));
  check('אורח על //crm נוחת על /crm', guestState.pathname === '/crm', guestState);
  check('ה-query וה-hash נשמרים במסך הכניסה',
    /goto=accNotifPrefs/.test(guestState.search)
    && /focus=lead_wa/.test(guestState.search)
    && /wc=a1b2c3d4e5f6/.test(guestState.search)
    && /wt=notif_prefs/.test(guestState.search)
    && guestState.hash === '#kept',
    guestState);
  check('אין SecurityError בטעינת //crm', !guest.errors.some((e) => /SecurityError/.test(e)), guest.errors);
  await guest.page.fill('#email', 'a@b.c');
  await guest.page.fill('#password', 'password1');
  await guest.page.click('#loginBtn');
  await guest.page.waitForFunction(() => {
    const dash = document.getElementById('dashboard');
    const acc = document.getElementById('accNotifPrefs');
    return dash && dash.style.display === 'block' && acc && acc.open;
  }, { timeout: 20000 });
  const afterLogin = await guest.page.evaluate(() => ({
    pathname: location.pathname,
    search: location.search,
    dash: document.getElementById('dashboard').style.display,
    open: document.getElementById('accNotifPrefs').open,
  }));
  check('אחרי סיסמה הדשבורד וההגדרות נפתחים', afterLogin.dash === 'block' && afterLogin.open === true, afterLogin);
  check('אחרי סיסמה הכתובת נוקתה מ-goto', afterLogin.pathname === '/crm' && !/goto=/.test(afterLogin.search), afterLogin);
  await guest.ctx.close();

  const signed = await open('//crm?goto=accNotifPrefs&wc=a1b2c3d4e5f6&wt=notif_prefs', SESSION);
  await signed.page.waitForFunction(() => {
    const dash = document.getElementById('dashboard');
    const acc = document.getElementById('accNotifPrefs');
    return dash && dash.style.display === 'block' && acc && acc.open;
  }, { timeout: 20000 });
  const signedState = await signed.page.evaluate(() => ({
    pathname: location.pathname,
    search: location.search,
    dash: document.getElementById('dashboard').style.display,
    open: document.getElementById('accNotifPrefs').open,
    kpi: !!document.getElementById('kpiActiveValue'),
  }));
  check('מחובר על //crm פותח התראות והודעות', signedState.dash === 'block' && signedState.open === true, signedState);
  check('מחובר על //crm מסיים על /crm בלי goto', signedState.pathname === '/crm' && !/goto=/.test(signedState.search), signedState);
  check('אין SecurityError אצל מחובר', !signed.errors.some((e) => /SecurityError/.test(e)), signed.errors);
  await signed.ctx.close();

  const other = await open('//crm?goto=accLeads&tab=demand', SESSION);
  await other.page.waitForFunction(() => {
    const dash = document.getElementById('dashboard');
    return dash && dash.style.display === 'block';
  }, { timeout: 20000 });
  const otherState = await other.page.evaluate(() => ({
    pathname: location.pathname,
    dash: document.getElementById('dashboard').style.display,
  }));
  check('goto אחר על //crm עדיין טוען דשבורד', otherState.dash === 'block' && otherState.pathname === '/crm', otherState);
  await other.ctx.close();
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error('נכשלו ' + failed);
  process.exit(1);
}
console.log('עבר');
