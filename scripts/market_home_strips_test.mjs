/**
 * רצועת הכתבות ורצועת בעלי המקצוע לפי שוק (assets/home.js).
 *
 * כתבה בלי market_slug אינה עולה בשוק אחר. "מגדל העמק" אינו "מגדל".
 * "כל הארץ" כן משרת את טבריה. נוסח הוואטסאפ של עפולה נשאר מילה במילה.
 *
 *     node scripts/market_home_strips_test.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = readFileSync(join(root, 'assets', 'home.js'), 'utf8');
const start = home.indexOf('/* MARKET_STRIPS_START');
const end = home.indexOf('/* MARKET_STRIPS_END');
assert.ok(start >= 0 && end > start, 'בלוק MARKET_STRIPS לא נמצא');
const api = runInNewContext(
  home.slice(start, end) + '\n({ articleMarketOf, keepArticles, proServiceTokens, professionalServesMarket, proWaLine });',
  {},
);

const marketsSrc = readFileSync(join(root, 'assets', 'markets.js'), 'utf8');
const g = {};
g.globalThis = g;
g.window = g;
runInNewContext(marketsSrc, g);
const tiberias = g.ShukMarkets.bySlug('tiberias');
const afula = g.ShukMarkets.defaultMarket();

function strip(m){
  return api.articleMarketOf({ market: () => m });
}

const AFULA = strip(afula);
const TIB = strip(tiberias);

const afulaArticle = { title: 'איך זה לגור בגבעת המורה בעפולה? מדריך לשכונה', market_slug: 'afula-emek' };
const tibArticle = { title: 'מדריך לטבריה', market_slug: 'tiberias' };
const bare = { title: 'כתבה בלי שוק' };

test('עפולה: בלי העמודה נשארות כל הכתבות, ואיתה רק של השוק', () => {
  assert.equal(AFULA.other, false);
  assert.equal(AFULA.slug, 'afula-emek');
  assert.deepEqual(api.keepArticles([bare, afulaArticle], AFULA).map(a => a.title), [bare.title, afulaArticle.title]);
  const withSlug = [afulaArticle, tibArticle, { ...bare, market_slug: null }];
  const kept = api.keepArticles(withSlug, AFULA);
  assert.deepEqual(kept.map(a => a.title), [afulaArticle.title, bare.title]);
});

test('טבריה: רק כתבה של השוק, ובלי העמודה אין רצועה', () => {
  assert.equal(TIB.other, true);
  assert.equal(TIB.slug, 'tiberias');
  assert.deepEqual(api.keepArticles([bare], TIB), []);
  assert.deepEqual(api.keepArticles([afulaArticle, tibArticle, { ...bare, market_slug: null }], TIB), [tibArticle]);
  assert.deepEqual(api.keepArticles([], TIB), []);
});

test('בעל מקצוע: עפולה בלי סינון, טבריה רק לפי אזור שירות', () => {
  const ofek = ['עפולה', 'מגדל העמק', 'נוף הגליל', 'בית שאן', 'יוקנעם'];
  const architect = ['עפולה והסביבה,עמק יזרעאל,עמק המעיינות.'];
  const cleaner = ['עמק יזרעאל', 'עפולה', 'יקנעם', 'קריות', 'חיפה', 'חדרה'];
  const handyman = ['עפולה', 'מגדל העמק', 'בית שאן'];
  assert.equal(api.professionalServesMarket(null, AFULA), true);
  assert.equal(api.professionalServesMarket(ofek, AFULA), true);
  assert.equal(api.professionalServesMarket(null, TIB), false);
  assert.equal(api.professionalServesMarket([], TIB), false);
  assert.equal(api.professionalServesMarket(ofek, TIB), false);
  assert.equal(api.professionalServesMarket(architect, TIB), false);
  assert.equal(api.professionalServesMarket(cleaner, TIB), false);
  assert.equal(api.professionalServesMarket(handyman, TIB), false);
  assert.equal(api.professionalServesMarket(['כל הארץ'], TIB), true);
  assert.equal(api.professionalServesMarket(['בכל הארץ'], TIB), true);
  assert.equal(api.professionalServesMarket(['טבריה'], TIB), true);
  assert.equal(api.professionalServesMarket(['טבריה והכנרת'], TIB), true);
  assert.equal(api.professionalServesMarket(['מגדל'], TIB), true);
  assert.equal(api.professionalServesMarket(['מגדל העמק'], TIB), false);
  assert.equal(api.professionalServesMarket(['הצפון'], TIB), false);
});

test('וואטסאפ: עפולה מילה במילה, טבריה עם שם השוק', () => {
  assert.equal(
    api.proWaLine(AFULA),
    'הגעתי דרך שוק הנדל״ן של עפולה והסביבה ואשמח לשמוע פרטים.',
  );
  assert.equal(
    api.proWaLine(TIB),
    'הגעתי דרך שוק הנדל״ן של טבריה והכנרת ואשמח לשמוע פרטים.',
  );
  assert.equal(api.proWaLine(null), api.proWaLine(AFULA));
});

test('הדף לא שולף כתבות בלי סינון בשוק אחר, והוואטסאפ אינו קשיח', () => {
  assert.match(home, /if \(market\.other\) return \[\];/);
  assert.match(home, /proWaLine\(articleMarketOf\(window\.CityContext\)\)/);
  assert.equal(home.includes("'הגעתי דרך שוק הנדל״ן של עפולה והסביבה ואשמח לשמוע פרטים.'"), true);
  const outside = home.replace(/function proWaLine[\s\S]*?\n\}/, '');
  assert.equal(outside.includes('הגעתי דרך שוק הנדל״ן של עפולה והסביבה'), false);
  assert.match(home, /service_areas/);
  assert.match(home, /professionalServesMarket\(p\.service_areas, market\)/);
});
