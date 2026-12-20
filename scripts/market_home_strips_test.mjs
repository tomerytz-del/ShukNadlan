/**
 * שיוך כתבות ובעלי מקצוע לשוק (assets/market-strips.js).
 *
 * כתבה בלי market_slug אינה עולה בשוק אחר. "מגדל העמק" אינו "מגדל".
 * "כל הארץ" כן משרת את טבריה. נוסח הוואטסאפ של עפולה נשאר מילה במילה.
 * תווית המיקום בטבריה אינה "עפולה" למי שמשרת את כל הארץ או את השוק.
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
const strips = readFileSync(join(root, 'assets', 'market-strips.js'), 'utf8');
const home = readFileSync(join(root, 'assets', 'home.js'), 'utf8');
const professionals = readFileSync(join(root, 'professionals.html'), 'utf8');
const articles = readFileSync(join(root, 'articles.html'), 'utf8');
const marketText = readFileSync(join(root, 'assets', 'market-text.js'), 'utf8');
const index = readFileSync(join(root, 'index.html'), 'utf8');

const g = {};
g.globalThis = g;
g.window = g;
runInNewContext(strips, g);
const api = g.MarketStrips;
assert.ok(api && api.keepArticles && api.professionalServesMarket, 'MarketStrips לא נטען');

const marketsSrc = readFileSync(join(root, 'assets', 'markets.js'), 'utf8');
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

test('כמה שווקים: שוק אחד, שני שווקים, כל השווקים ושוק עתידי', () => {
  const one = { title: 'עפולה בלבד', market_slug: 'afula-emek', is_all_markets: false, market_slugs: ['afula-emek'] };
  const two = { title: 'עפולה וטבריה', market_slug: 'afula-emek', is_all_markets: false, market_slugs: ['afula-emek', 'tiberias'] };
  const all = { title: 'כל השווקים', market_slug: 'afula-emek', is_all_markets: true, market_slugs: ['afula-emek'] };
  const tibOnly = { title: 'טבריה בלבד', market_slug: 'tiberias', is_all_markets: false, market_slugs: ['tiberias'] };
  const rows = [one, two, all, tibOnly];
  const titles = (m) => api.keepArticles(rows, m).map(a => a.title);
  assert.deepEqual(titles(AFULA), ['עפולה בלבד', 'עפולה וטבריה', 'כל השווקים']);
  assert.deepEqual(titles(TIB), ['עפולה וטבריה', 'כל השווקים', 'טבריה בלבד']);
  // שוק שעוד לא נפתח: רק כתבת כל השווקים, בלי שורות ובלי עדכון
  const haifa = strip(g.ShukMarkets.bySlug('haifa'));
  assert.equal(haifa.other, true);
  assert.deepEqual(titles(haifa), ['כל השווקים']);
  // השורה הראשית לבד אינה מספיקה כשיש market_slugs: טבריה אינה ברשימה של one
  assert.equal(api.articleInMarket({ market_slug: 'tiberias', market_slugs: ['afula-emek'] }, 'tiberias'), false);
  // שורה בלי market_slugs אינה בשוק: keepArticles מטפל בשורות כאלה בנפרד
  assert.equal(api.articleInMarket({ market_slug: 'tiberias' }, 'tiberias'), false);
  assert.equal(api.articlesUrl(api.articleMarketBySlug('tiberias')), '/articles?market=tiberias');
  assert.equal(api.articleMarketFilter('tiberias'), 'is_all_markets.eq.true,market_slugs.cs.{tiberias}');
  assert.equal(api.ARTICLE_MARKET_COLS, 'market_slug, is_all_markets, market_slugs');
  assert.equal(api.articleMarketBySlug('tiberias').slug, 'tiberias');
  assert.equal(api.articleMarketBySlug('no-such-market'), null);
});

test('הדפים מסננים בכלל של כמה שווקים', () => {
  const article = readFileSync(join(root, 'article.html'), 'utf8');
  assert.match(home, /\.or\(MarketStrips\.articleMarketFilter\(market\.slug\)\)/);
  assert.match(home, /MarketStrips\.articlesUrl\(market\)/);
  assert.match(articles, /\.or\(MarketStrips\.articleMarketFilter\(market\.slug\)\)/);
  assert.match(articles, /MarketStrips\.articleMarketBySlug\(asked\)/);
  // ?market= הוא השוק של הדף כולו (הלוגו והטקסט), ולא רק של הרשת
  assert.match(articles, /window\.SHUK_MARKET=\{slug:m\}/);
  assert.ok(articles.indexOf('window.SHUK_MARKET') < articles.indexOf('src="assets/markets.js"'));
  assert.match(articles, /<link rel="canonical" href="https:\/\/shuknadlan\.co\.il\/articles">/);
  assert.match(article, /assets\/market-strips\.js/);
  assert.match(article, /MarketStrips\.articleInMarket\(a, market\.slug\)/);
  assert.match(article, /a === article \|\|/);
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

test('תווית מיקום: עפולה נשארת, טבריה בלי עפולה מטעה', () => {
  assert.equal(api.professionalLocationLabel('עפולה', ['כל הארץ'], AFULA), 'עפולה');
  assert.equal(api.professionalLocationLabel('עפולה', ['כל הארץ'], TIB), 'כל הארץ');
  assert.equal(api.professionalLocationLabel('עפולה', ['בכל הארץ'], TIB), 'כל הארץ');
  assert.equal(api.professionalLocationLabel('עפולה', ['ארצי'], TIB), 'כל הארץ');
  assert.equal(api.professionalLocationLabel('עפולה', ['טבריה והכנרת', 'עפולה והעמק'], TIB), 'טבריה והכנרת');
  assert.equal(api.professionalLocationLabel('טבריה', ['טבריה'], TIB), 'טבריה');
  assert.equal(
    api.professionalCardAreasText(['כל הארץ'], 'עפולה', AFULA),
    'כל הארץ',
  );
  assert.equal(
    api.professionalCardAreasText(['עפולה', 'מגדל העמק', 'נוף הגליל', 'בית שאן'], 'עפולה', AFULA),
    'עפולה · מגדל העמק · נוף הגליל ועוד 1',
  );
  assert.equal(api.professionalCardAreasText(['כל הארץ'], 'עפולה', TIB), 'כל הארץ');
  assert.equal(
    api.professionalCardAreasText(['חיפה והצפון', 'עפולה והעמק', 'טבריה והכנרת'], 'עפולה', TIB),
    'טבריה והכנרת',
  );
});

test('בורר האזור: עפולה גולמי, טבריה בלי עפולה והעמק', () => {
  const lists = [
    ['כל הארץ'],
    ['חיפה והצפון', 'עפולה והעמק', 'טבריה והכנרת', 'כל צפון הארץ'],
    ['עפולה', 'מגדל העמק'],
  ];
  assert.deepEqual(
    Array.from(api.professionalMarketAreaOptions(lists, AFULA)),
    ['חיפה והצפון', 'טבריה והכנרת', 'כל הארץ', 'כל צפון הארץ', 'מגדל העמק', 'עפולה', 'עפולה והעמק'].sort((a, b) => a.localeCompare(b, 'he')),
  );
  assert.deepEqual(Array.from(api.professionalMarketAreaOptions(lists, TIB)), ['טבריה והכנרת', 'כל הארץ']);
  assert.equal(api.professionalMatchesMarketArea(['כל הארץ'], 'כל הארץ', TIB), true);
  assert.equal(api.professionalMatchesMarketArea(['בכל הארץ'], 'כל הארץ', TIB), true);
  assert.equal(api.professionalMatchesMarketArea(['טבריה והכנרת', 'עפולה והעמק'], 'טבריה והכנרת', TIB), true);
  assert.equal(api.professionalMatchesMarketArea(['טבריה והכנרת', 'עפולה והעמק'], 'עפולה והעמק', TIB), false);
  assert.equal(api.professionalMatchesMarketArea(['עפולה'], 'עפולה', AFULA), true);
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
  assert.equal(
    api.professionalsWaLine(AFULA),
    'הגעתי דרך רשימת בעלי המקצוע בשוק הנדל״ן של עפולה והסביבה ואשמח לפרטים.',
  );
  assert.equal(
    api.professionalsWaLine(TIB),
    'הגעתי דרך רשימת בעלי המקצוע בשוק הנדל״ן של טבריה והכנרת ואשמח לפרטים.',
  );
});

test('הדפים קוראים לעוזר המשותף, והלוגו חוזר לשוק', () => {
  assert.match(index, /assets\/market-strips\.js/);
  assert.match(home, /MarketStrips\.keepArticles/);
  assert.match(home, /professionalServesMarket\(p\.service_areas, market\)/);
  assert.match(home, /professionalLocationLabel\(p\.target_region, p\.service_areas/);
  assert.match(home, /if \(market\.other\) return \[\];/);
  assert.match(professionals, /assets\/market-strips\.js/);
  assert.match(professionals, /MarketStrips\.professionalServesMarket/);
  assert.match(professionals, /MarketStrips\.professionalCardAreasText/);
  assert.match(articles, /assets\/market-strips\.js/);
  assert.match(articles, /MarketStrips\.keepArticles/);
  assert.match(articles, /market_slug/);
  assert.match(articles, /if \(market\.other\)/);
  assert.match(articles, /showEmptyArchive/);
  assert.match(articles, /grid\.innerHTML = ''/);
  assert.match(articles, /m && !m\.isDefault/);
  assert.match(professionals, /m && !m\.isDefault/);
  assert.match(professionals, /professionalMarketAreaOptions/);
  assert.match(marketText, /a\.logo, a\.footer-logo, a\.back-link, #emptyState a, nav\.crumbs a/);
  assert.match(marketText, /מהעמק/);
  assert.equal(home.includes('function keepArticles(rows, market){'), true);
  assert.equal(strips.includes('function keepArticles(rows, market){'), true);
});

test('market-text: בטבריה הלוגו ו"לדף הבית" ל-/tiberias, בעפולה נשאר /', () => {
  function node(href, text){
    return {
      href,
      textContent: text || '',
      setAttribute(n, v){ if (n === 'href') this.href = v; },
      getAttribute(n){ return n === 'href' ? this.href : ''; },
    };
  }
  function run(market){
    const logo = node('/');
    const footer = node('/');
    const back = node('/');
    const empty = node('/');
    const crumb = node('/');
    const lede = { textContent: 'מדריכים לקונים ולמוכרים, ניתוחי שוק מהעמק, משכנתאות' };
    const doc = {
      readyState: 'complete',
      querySelectorAll(sel){
        if (sel === 'a.logo, a.footer-logo, a.back-link, #emptyState a, nav.crumbs a') return [logo, footer, back, empty, crumb];
        if (sel === '.lede') return [lede];
        return [];
      },
      addEventListener(){},
    };
    const ctx = { market: () => market };
    const sandbox = { window: { CityContext: ctx }, document: doc };
    sandbox.window.document = doc;
    runInNewContext(marketText, sandbox);
    return { logo: logo.href, footer: footer.href, back: back.href, empty: empty.href, crumb: crumb.href, lede: lede.textContent };
  }
  assert.deepEqual(run(tiberias), {
    logo: '/tiberias', footer: '/tiberias', back: '/tiberias', empty: '/tiberias', crumb: '/tiberias',
    lede: 'מדריכים לקונים ולמוכרים, ניתוחי שוק מטבריה והכנרת, משכנתאות',
  });
  assert.deepEqual(run(afula), {
    logo: '/', footer: '/', back: '/', empty: '/', crumb: '/',
    lede: 'מדריכים לקונים ולמוכרים, ניתוחי שוק מהעמק, משכנתאות',
  });
});

test('{עיר} בכתבה כללית: שם העיר של השוק, וברירת המחדל בלי שוק', () => {
  const M = g.ShukMarkets;
  assert.equal(M.cityText('מוכרים ב{עיר} ו{עיר}', tiberias), 'מוכרים בטבריה וטבריה');
  assert.equal(M.cityText('מוכרים ב{עיר}', afula), 'מוכרים בעפולה');
  // שוק שעוד לא נפתח מקבל את שמו כבר עכשיו - "כל השווקים" כולל אותו
  assert.equal(M.cityText('ב{עיר}', M.bySlug('haifa')), 'ב' + M.bySlug('haifa').city);
  // בלי שוק (סורק, תגיות שיתוף): העיר של ברירת המחדל, ולעולם לא "{עיר}"
  assert.equal(M.cityText('ב{עיר}'), 'בעפולה');
  assert.equal(M.cityText('ב{עיר}', null), 'בעפולה');
  // הצורה של market-strips (marketShape) נושאת city ומתקבלת כמו שוק
  assert.equal(M.cityText('ב{עיר}', TIB), 'בטבריה');
  assert.equal(M.cityText(null), '');
  assert.equal(M.cityText('בלי תבנית', tiberias), 'בלי תבנית');
  for (const m of M.list) assert.ok(m.city, 'שוק בלי city: ' + m.slug);
});

test('{עיר}: cityArticle מחליף בכותרת, בכותרת המשנה ובגוף, ולא נוגע במקור', () => {
  const M = g.ShukMarkets;
  const row = { slug: 'x-ב-עיר', title: 'מוכרים ב{עיר}', subtitle: null, body: 'דירה ב{עיר}', category: '{עיר}' };
  const out = M.cityArticle(row, tiberias);
  assert.equal(out.title, 'מוכרים בטבריה');
  assert.equal(out.body, 'דירה בטבריה');
  assert.equal(out.subtitle, null);
  assert.equal(out.slug, 'x-ב-עיר');
  assert.equal(row.title, 'מוכרים ב{עיר}');
  assert.equal(M.cityArticle(row).title, 'מוכרים בעפולה');
});

test('{עיר}: הדפים עוברים ב-cityArticle, והשוק נקבע לפני הציור', () => {
  const article = readFileSync(join(root, 'article.html'), 'utf8');
  const swipe = readFileSync(join(root, 'assets', 'swipe.js'), 'utf8');
  const swipeHtml = readFileSync(join(root, 'swipe.html'), 'utf8');
  // ‏{עיר} היה מוצג לרגע (או ריק) אם הכתבה מצוירת לפני שהשוק ידוע
  assert.ok(article.indexOf('await marketScriptsReady();') < article.indexOf('renderMeta(article);'));
  // ‏MarketStrips נטען אחרון מהסקריפטים של השוק - מחכים גם לו, לא רק ל-CityContext
  assert.match(article, /\(window\.CityContext && window\.MarketStrips\) \|\| domReady/);
  assert.ok(article.indexOf('assets/city-context.js') < article.indexOf('assets/market-strips.js'));
  // swipe מסנן לפי השוק באותו כלל של שאר הדפים
  assert.match(swipe, /MarketStrips\.articleMarketFilter\(market\.slug\)/);
  assert.ok(swipeHtml.indexOf('assets/market-strips.js') < swipeHtml.indexOf('src="assets/swipe.js"'));
});
