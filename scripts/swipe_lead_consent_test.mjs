/* תיבת האישור בהחלקה: אחת לכל נכס, ולא מסומנת כשעוברים לנכס הבא. וגם: הקשה מחליפה תמונה, והכרטיס הראשון מהשרת (swipe-first).
   אין קריאה לפרודקשן: supabase מזויף, וכל POST לפונקציות נעצר בדפדפן.

       node scripts/swipe_lead_consent_test.mjs
*/
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const playwrightMod = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
  : await import('playwright');
const { chromium } = playwrightMod.chromium ? playwrightMod : playwrightMod.default;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// 800x600: בתמונה של פיקסל אחד עם srcset ה-naturalWidth מתעגל ל-0, כמו תמונה שנכשלה
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAyAAAAJYAQAAAACyDb/dAAAAUUlEQVR42u3BAQ0AAADCoPdPbQ8HFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8G+y4AAFJyw/RAAAAAElFTkSuQmCC',
  'base64'
);
const IMG = 'https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/property-images/';
const APT = '11111111-1111-4111-8111-111111111111';
const HOUSE = '22222222-2222-4222-8222-222222222222';

function prop(id, extra) {
  return Object.assign({
    id: id,
    price: 1590000,
    price_unit: 'total',
    title: 'דירה בעפולה',
    description: '',
    marketing_description: '',
    rooms: 4,
    size_sqm: 110,
    floor: 3,
    city: 'עפולה',
    city_id: '33333333-3333-4333-8333-333333333333',
    street: 'הנשיא',
    address: '',
    house_number: '',
    property_type: 'דירה',
    deal_type: 'sale',
    category: 'residential',
    created_at: '2026-11-10T00:00:00Z',
    lat: 32.61,
    lng: 35.29,
    is_promoted: false,
    images: [IMG + id + '.jpg'],
    features: [],
    agent_id: 'agent-1',
    agency_id: null,
    listing_number: 4201,
    neighborhoods: { name: 'מרכז' },
    agencies: null,
    video_url: null,
    video_poster_url: null,
    open_house: false
  }, extra);
}

const PROPS = [
  prop(APT, { title: 'דירת 4 חדרים', created_at: '2026-11-12T00:00:00Z', images: [1, 2, 3].map((n) => IMG + APT + '-' + n + '.jpg') }),
  prop(HOUSE, { title: 'בית פרטי', property_type: 'בית פרטי', price: 2400000, created_at: '2026-11-08T00:00:00Z', listing_number: 4203 })
];
const AGENTS = [{ id: 'agent-1', display_name: 'דנה כהן', slug: 'dana', phone_e164: '972501112233', photo_url: '' }];

/* מה ש-swipe-first.ts שם בדף: מועמד אחד לכרטיס הראשון */
const FIRST = [{ id: APT, ph: PROPS[0].images, n: 3, price: '₪1,590,000', area: 'מרכז, עפולה', facts: '4 חד׳', title: 'דירת 4 חדרים',
  where: 'הנשיא, עפולה', type: 'דירה', deal: 'sale', res: true, tag: 'למכירה', at: 0, fresh: false }];
let first = null;

function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/swipe' || urlPath === '/swipe/') urlPath = '/swipe.html';
      const file = normalize(join(root, urlPath));
      if (!file.startsWith(root)) {
        res.writeHead(403);
        res.end();
        return;
      }
      try {
        let body = readFileSync(file);
        if (first && urlPath === '/swipe.html') {
          body = String(body).replace('<meta charset="UTF-8">', (m) => m + '<script type="application/json" id="swFirstData">' + JSON.stringify(first) + '</script>');
        }
        res.writeHead(200);
        res.end(body);
      } catch (e) {
        res.writeHead(404);
        res.end();
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const html = readFileSync(join(root, 'swipe.html'), 'utf8');
const visitAt = html.indexOf('src="assets/visit-attr.js"');
const eventsAt = html.indexOf('src="assets/events.js"');
const swipeAt = html.indexOf('src="assets/swipe.js"');
assert.ok(html.includes('<script defer src="assets/visit-attr.js"></script>'), 'visit-attr נטען ב-defer');
assert.ok(visitAt > 0 && visitAt < eventsAt && eventsAt < swipeAt, 'visit-attr לפני events.js ולפני swipe.js');

const server = await serve();
const base = 'http://127.0.0.1:' + server.address().port;
const leads = [];
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
/* ‏hold: רשימת הנכסים לא מגיעה עד window.__release() */
let held = '', gate = null;   // תמונה שנשארת בדרך עד שמשחררים
let broken = false;   // התמונה הראשונה המוקטנת נכשלת, הקובץ המקורי תקין
async function open(hold, newcomer) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'he-IL'
  });
  await context.addInitScript({ content: `(() => {
    const PROPS = ${JSON.stringify(PROPS)};
    const AGENTS = ${JSON.stringify(AGENTS)};
    const ready = ${hold ? 'new Promise((ok) => { window.__release = ok; })' : 'Promise.resolve()'};
    function qb(table) {
      const self = {
        select() { return self; }, eq() { return self; }, order() { return self; },
        limit() { return self; }, range() { return self; }, in() { return self; }, or() { return self; },
        maybeSingle() { return Promise.resolve({ data: { description: 'תיאור', marketing_description: null }, error: null }); },
        then(ok, err) {
          const data = table === 'properties' ? PROPS : table === 'agency_members_public' ? AGENTS : [];
          return (table === 'properties' ? ready : Promise.resolve()).then(() => ({ data: data, error: null })).then(ok, err);
        }
      };
      return self;
    }
    const mock = { createClient() { return { from: qb }; } };
    Object.defineProperty(window, 'supabase', { configurable: true, get() { return mock; }, set() {} });
    try {
      if (${!newcomer}) localStorage.setItem('sk_swipe_tour_seen_mobile', '2');
      localStorage.setItem('sk_swipe_tour_seen_desktop', '2');
    } catch (e) {}
  })();` });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (/supabase\.co\/functions\/v1\//.test(url)) {
      leads.push(url);
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }
    if (held && url.includes(held)) await gate;
    if (broken && /render\/image.*-1\.jpg/.test(url)) { await route.fulfill({ status: 500, body: '' }); return; }
    if (/\/storage\/v1\/(render\/image|object)\/public\//.test(url)) {
      await route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      return;
    }
    if (/googletagmanager|google-analytics|fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr\.net/.test(url)) {
      const type = /fonts\.googleapis/.test(url) ? 'text/css' : 'application/javascript';
      await route.fulfill({ status: 200, contentType: type, body: '' });
      return;
    }
    await route.continue();
  });
  return { page, errors };
}
const showsIn = (page, box, n) => page.waitForFunction(([b, x]) => {
  const i = document.querySelector(b + ' img.sw-cimg');
  return i && i.complete && i.currentSrc.includes('-' + x + '.jpg');
}, [box, n], { timeout: 5000 });

try {
  /* הכרטיס מהשרת: מצויר ומגיב לפני שרשימת הנכסים הגיעה, והכרטיס המלא ממשיך מאותה תמונה ובאותו צומת */
  first = FIRST;
  for (const early of ['photo', 'like', 'details', 'drag']) {
    const { page, errors } = await open(true);
    await page.goto(base + '/swipe', { waitUntil: 'domcontentloaded' });
    await showsIn(page, '.sw-top-card', 1);
    assert.equal(await page.locator('#swTopCard').count(), 0, 'הרשימה עוד לא הגיעה');
    const b = await page.locator('.sw-top-card .sw-card').boundingBox();
    await page.touchscreen.tap(b.x + b.width * 0.2, b.y + 300);
    await showsIn(page, '.sw-top-card', 2);
    if (early === 'like') {
      await page.locator('#swLike').click();
      assert.equal(await page.locator('.is-asked').getAttribute('id'), 'swLike', 'רואים שהלחיצה נקלטה');
    }
    if (early === 'details') await page.locator('.sw-top-card .sw-cmain').click();
    if (early === 'drag') {
      await page.mouse.move(b.x + 250, b.y + 300);
      await page.mouse.down();
      await page.mouse.move(b.x + 100, b.y + 300, { steps: 4 });
      await page.mouse.up();
    }
    await page.evaluate(() => { window.__img = document.querySelector('.sw-top-card img.sw-cimg'); window.__release(); });
    await page.waitForSelector('#swTopCard .sw-card');
    assert.equal(await page.locator('.is-asked').count(), 0);
    const top = () => page.locator('#swTopCard .sw-ctitle').evaluate((el) => el.textContent.trim());
    if (early === 'photo') {
      assert.equal(await page.evaluate(() => window.__img === document.querySelector('#swTopCard img.sw-cimg')), true, 'אותו צומת תמונה');
      await showsIn(page, '#swTopCard', 2);
      await page.touchscreen.tap(b.x + b.width * 0.2, b.y + 300);
      await showsIn(page, '#swTopCard', 3);
    } else if (early === 'details') {
      await page.waitForSelector('#swBanner');
    } else {
      await page.waitForFunction(() => document.querySelector('#swTopCard .sw-ctitle')?.textContent.trim() === 'בית פרטי', null, { timeout: 5000 });
      assert.equal(await page.locator('#swLikesN').textContent(), early === 'like' ? '1' : '0');
    }
    if (early === 'photo') assert.equal(await top(), 'דירת 4 חדרים');
    assert.deepEqual(errors, []);
    await page.context().close();
  }
  /* שתי הקשות, והרשימה מגיעה כשהתמונות עוד בדרך: הן לא הולכות לאיבוד */
  {
    let free;
    gate = new Promise((ok) => { free = ok; });
    held = APT + '-';
    const { page, errors } = await open(true);
    await page.goto(base + '/swipe', { waitUntil: 'domcontentloaded' });
    const b = await page.locator('.sw-top-card .sw-card').boundingBox();
    for (const n of ['2/3', '3/3']) {
      await page.touchscreen.tap(b.x + b.width * 0.2, b.y + 300);
      await page.waitForFunction((x) => document.querySelector('.sw-top-card .sw-count').textContent === x, n, { timeout: 2000 });
    }
    await page.evaluate(() => window.__release());
    await page.waitForSelector('#swTopCard .sw-card');
    free();
    await showsIn(page, '#swTopCard', 3);
    assert.equal(await page.locator('#swTopCard .sw-count').textContent(), '3/3');
    assert.deepEqual(errors, []);
    held = '';
    await page.context().close();
  }
  /* ביקור ראשון, ולחיצה על קשר לפני הרשימה: הגיליון נפתח, וההדרכה לא חוסמת אותו */
  {
    const { page } = await open(true, true);
    await page.goto(base + '/swipe', { waitUntil: 'domcontentloaded' });
    await showsIn(page, '.sw-top-card', 1);
    await page.locator('#swRailAdv').click();
    await page.evaluate(() => window.__release());
    await page.waitForSelector('#swBsBody [data-contact="wa"]', { timeout: 5000 });
    assert.equal(await page.locator('#swTour').isVisible(), false);
    await page.context().close();
  }
  /* התמונה המוקטנת נכשלה לפני ש-swipe.js הגיע: הכרטיס המלא עדיין נופל לקובץ המקורי */
  {
    broken = true;
    const { page } = await open(true);
    await page.goto(base + '/swipe', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { const i = document.querySelector('.sw-top-card img.sw-cimg'); return i && i.complete && !i.naturalWidth; });
    await page.evaluate(() => window.__release());
    await page.waitForFunction(() => { const i = document.querySelector('#swTopCard img.sw-cimg'); return i && i.naturalWidth && /object\/public/.test(i.currentSrc) && !i.classList.contains('sw-wait'); }, null, { timeout: 5000 });
    await page.context().close();
    broken = false;
  }
  /* נכס שכבר נראה, או שירד מהאתר בזמן שהדף במטמון */
  {
    const { page } = await open(true);
    await page.addInitScript((id) => localStorage.setItem('sk_swipe_seen_v1', JSON.stringify({ v: 1, last: Date.now(), items: { [id]: [Date.now(), 'v', 0, ''] } })), APT);
    await page.goto(base + '/swipe', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.sw-top-card').count(), 0, 'מה שנראה לא מוצג שוב ראשון');
    await page.context().close();
  }
  {
    first = [Object.assign({}, FIRST[0], { id: 'gone', title: 'נכס שירד' })];
    const { page } = await open(false);
    await page.goto(base + '/swipe', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#swTopCard .sw-card');
    assert.notEqual(await page.locator('#swTopCard .sw-ctitle').textContent(), 'נכס שירד');
    await page.context().close();
  }
  first = null;

  const { page, errors } = await open(false);
  await page.goto(base + '/swipe?utm_medium=paid&utm_source=facebook', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#swTopCard .sw-card', { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.ShukPaidSocial()), true);

  /* הקשה מחליפה את התמונה שמוצגת בפועל (currentSrc), ולא רק את המונה: srcset שנשאר מהתמונה
     הראשונה גבר על src, והנכס הראשון נשאר קפוא */
  const shows = (n) => showsIn(page, '#swTopCard', n);
  const card0 = await page.locator('#swTopCard .sw-card').boundingBox();
  await shows(1);
  for (const [x, n] of [[0.2, 2], [0.2, 3], [0.8, 2], [0.8, 1]]) {
    await page.touchscreen.tap(card0.x + card0.width * x, card0.y + 300);
    await shows(n);
  }

  await page.locator('#swTopCard .sw-cmain').click();
  await page.waitForSelector('#swBanner');
  assert.equal(await page.locator('#leadForm').isHidden(), true, 'הכפתור הזהב פותח פרטים, לא טופס');
  // הקשר תמיד על המסך, לנכס שפתוח, והנכס לפני המפרסם
  const bar = await page.evaluate(() => {
    const wa = document.getElementById('swSheetWa'), call = document.getElementById('swSheetCall');
    const seen = [wa, call, document.getElementById('swCta')].every((el) => {
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit && el.contains(hit);
    });
    return { seen, wa: wa.href, call: call.href, ids: [wa.dataset.propertyId, call.dataset.propertyId], cta: document.getElementById('swCta').textContent,
      order: document.querySelector('.sw-dhead').getBoundingClientRect().top < document.getElementById('swBanner').getBoundingClientRect().top };
  });
  assert.equal(bar.seen, true, 'וואטסאפ, חיוג והשארת פרטים גלויים בפס');
  assert.match(bar.wa, /^https:\/\/wa\.me\/972501112233/);
  assert.equal(bar.call, 'tel:+972501112233');
  assert.deepEqual(bar.ids, [APT, APT]);
  assert.equal(bar.cta, 'השארת פרטים');
  assert.equal(bar.order, true);
  await page.locator('#swCta').click();
  await page.waitForSelector('#swCtaBar .sw-consent input');
  assert.equal(await page.locator('#swSheetWa').isVisible(), false, 'בטופס פתוח נשארת רק השליחה');
  await page.locator('#swCtaBar .sw-consent input').check();
  assert.equal(await page.locator('#swLConsent').isChecked(), true);
  await page.locator('#swSheet .sw-x').click();
  await page.waitForSelector('#swSheet', { state: 'hidden' });

  // רצועת העוגיות (ביקור ראשון) לא מכסה את שמירה / ביטול / דילוג
  const covered = await page.evaluate(() => ['swLike', 'swUndo', 'swSkip'].filter((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !hit || !hit.closest('#' + id);
  }));
  assert.ok(await page.locator('.shuk-cookie').isVisible(), 'הבדיקה נערכת עם רצועת העוגיות');
  assert.deepEqual(covered, []);

  const topTitle = () => page.locator('#swTopCard .sw-ctitle').evaluate((el) => el.textContent.trim());
  const box = await page.locator('#swTopCard .sw-card').boundingBox();
  // 60px לאט ועצירה - לא החלטה
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 200, { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(100);
  assert.equal(await topTitle(), 'דירת 4 חדרים');
  // אותם 60px מהר - דילוג, והכרטיס הבא פעיל מיד ולא אחרי האנימציה; ביטול מחזיר
  await page.evaluate(({ x, y }) => new Promise((ok) => {
    const c = document.querySelector('#swTopCard .sw-card');
    c.setPointerCapture = () => {};
    const f = (t, dx) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, clientX: x + dx, clientY: y }));
    f('pointerdown', 0);
    setTimeout(() => { f('pointermove', -30); setTimeout(() => { f('pointermove', -60); f('pointerup', -60); ok(); }, 16); }, 16);
  }), { x: box.x + 200, y: box.y + 200 });
  assert.equal(await topTitle(), 'בית פרטי');
  await page.locator('#swUndo').click();
  assert.equal(await topTitle(), 'דירת 4 חדרים');
  await page.waitForTimeout(150);

  const y = box.y + box.height * 0.45;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 - 170, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.equal(await topTitle(), 'בית פרטי');

  await page.locator('#swTopCard .sw-cmain').click();
  await page.waitForSelector('#swBanner');
  assert.equal(await page.locator('#leadForm').isHidden(), true, 'הכפתור הזהב פותח פרטים, לא טופס');
  await page.locator('#swBanner').click();
  await page.waitForSelector('#swCtaBar .sw-consent input');
  const state = await page.evaluate(() => {
    const all = Array.prototype.slice.call(document.querySelectorAll('#swLConsent'));
    const shown = document.querySelector('#swCtaBar .sw-consent input');
    return { n: all.length, checked: shown && shown.checked, same: shown === document.getElementById('swLConsent') };
  });
  assert.deepEqual(state, { n: 1, checked: false, same: true });

  await page.locator('#swLName').fill('דנה');
  await page.locator('#swLPhone').fill('0501112233');
  await page.locator('#swCta').click();
  await page.waitForTimeout(200);
  assert.match(await page.locator('#swLErr').innerText(), /לסמן את האישור/);
  assert.equal(leads.length, 0);
  await page.locator('#swSheet .sw-x').click();
  await page.waitForSelector('#swSheet', { state: 'hidden' });

  await page.locator('#swRailAdv').click();
  await page.waitForSelector('#swBsBody [data-contact="wa"]');
  const tracked = await page.evaluate((id) => {
    const wa = document.querySelector('#swBsBody [data-contact="wa"]');
    const call = document.querySelector('#swBsBody [data-contact="call"]');
    const lead = document.querySelector('#swBsBody [data-bs-lead]');
    return {
      first: lead && lead.textContent.trim(),
      waId: wa && wa.getAttribute('data-property-id'),
      callId: call && call.getAttribute('data-property-id'),
      waHref: wa && wa.getAttribute('href'),
      callHref: call && call.getAttribute('href')
    };
  }, HOUSE);
  assert.equal(tracked.first, 'השארת פרטים');
  assert.equal(tracked.waId, HOUSE);
  assert.equal(tracked.callId, HOUSE);
  assert.match(tracked.waHref, /^https:\/\/wa\.me\//);
  assert.match(tracked.callHref, /^tel:\+972/);
  assert.equal(leads.length, 0);
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ok swipe lead consent');
} finally {
  await browser.close();
  server.close();
}
