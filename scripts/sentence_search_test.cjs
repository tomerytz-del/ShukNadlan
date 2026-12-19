#!/usr/bin/env node
/* בדיקות ל-Core של assets/sentence-search.js - הפירוש, הכתובת והספירה.
   ‏docs/sentence-search.md. הרצה: node scripts/sentence_search_test.cjs

   המלאי כאן בנוי כמו המלאי האמיתי של עפולה: שמות השכונות הם אלה שבמסד
   ("עפולה עלית" בלי יוד, "לב העמק C1"), ולא הרשימה מהאפיון. */
'use strict';
const assert = require('assert');
const path = require('path');
const C = require(path.join(__dirname, '..', 'assets', 'sentence-search.js'));

const P = (o) => Object.assign({ id: String(Math.random()), category: 'residential', city: 'עפולה', lat: 32.6, lng: 35.29 }, o);
const PROPS = [
  P({ id: 'a', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1650000, neighborhood_id: 1, neighborhood_name: 'גבעת המורה' }),
  P({ id: 'b', deal_type: 'sale', property_type: 'דירה', rooms: 3.5, price: 1250000, neighborhood_id: 1, neighborhood_name: 'גבעת המורה' }),
  P({ id: 'c', deal_type: 'rent', property_type: 'דירה', rooms: 4, price: 5200, neighborhood_id: 1, neighborhood_name: 'גבעת המורה' }),
  P({ id: 'd', deal_type: 'rent', property_type: 'דירה', rooms: 3, price: 3500, neighborhood_id: 2, neighborhood_name: 'מרכז העיר' }),
  P({ id: 'e', deal_type: 'sale', property_type: "בית פרטי/קוטג'", rooms: 5, price: 2390000, neighborhood_id: 3, neighborhood_name: 'עפולה עלית' }),
  P({ id: 'f', deal_type: 'sale', property_type: 'דו משפחתי', rooms: 5, price: 1900000, neighborhood_id: 3, neighborhood_name: 'עפולה עלית' }),
  P({ id: 'g', deal_type: 'rent', category: 'commercial', property_type: 'משרדים', rooms: null, price: 4000, neighborhood_id: 4, neighborhood_name: 'לב העמק C1' }),
  P({ id: 'h', deal_type: 'sale', property_type: 'מגרש', rooms: null, price: 3900000, city: 'היוגב' }),
  P({ id: 'i', deal_type: 'sale', property_type: 'דירת גן', rooms: 4, price: null, neighborhood_id: 2, neighborhood_name: 'מרכז העיר', street: 'הנרקיס' }),
];
/* הכינויים כפי שהם ב-neighborhood_aliases (‏21.10.2026) - מקור אחד לאתר
   ולבוטים. "עלית" נוסף במיגרציה 20270717090000 (היה עד אז ALIASES בקוד). */
const ALIASES = [
  { neighborhood_id: 1, alias: 'גבעה' }, { neighborhood_id: 1, alias: 'הגבעה' }, { neighborhood_id: 1, alias: 'נוף יזרעאל' },
  { neighborhood_id: 3, alias: 'עלית' }, { neighborhood_id: 3, alias: 'עפולה הצעירה' },
  { neighborhood_id: 4, alias: 'לב העמק' }, { neighborhood_id: 4, alias: 'C1' }, { neighborhood_id: 4, alias: 'סי 1' },
  { neighborhood_id: 2, alias: 'מרכז' }, { neighborhood_id: 2, alias: 'מרכז עפולה' },
];
const AREAS = C.deriveAreas(PROPS, ALIASES);
const CTX = { marketLabel: 'עפולה והעמק' };

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { console.error('✗ ' + name + '\n  ' + e.message); process.exitCode = 1; }
}

// המשפט, כפי שהוא מוצג, אחרי פירוש על מצב נתון
function afterParse(text, st) {
  st = st || C.defaultState();
  const r = C.parse(text, st, AREAS);
  const next = C.applyPatch(st, r.patch);
  return { st: next, fields: r.fields, slots: C.slotsFor(next, AREAS, CTX).map(s => s.value) };
}

test('רחוב בלי "ב": "חנות החשמל" מסננת לרחוב, לא לכל החנויות', () => {
  const shops = [
    P({ id: 's1', deal_type: 'rent', category: 'commercial', property_type: 'חנויות/שטח מסחרי', street: 'החשמל', address: 'החשמל 3', title: 'חנות, מרכז העיר החשמל 3 - 75 מ"ר' }),
    P({ id: 's2', deal_type: 'rent', category: 'commercial', property_type: 'חנויות/שטח מסחרי', street: 'הרצל', address: 'הרצל 4', title: 'חנות ברחוב הרצל' }),
  ];
  const areas = C.deriveAreas(shops, []);
  const ctx = { areaIndex: areas.index, marketLabel: 'עפולה והעמק' };
  const st = C.defaultState();
  ['חנות החשמל', 'חנות בחשמל', 'החשמל חנות להשכרה'].forEach((t) => {
    const r = C.compileQuery(t, st, areas, shops, ctx, []);
    const hits = shops.filter((p) => C.matches(p, C.applyPatch(st, r.patch), ctx)).map((p) => p.id);
    assert.deepStrictEqual(hits, ['s1'], t);
  });
  // מילה שמופיעה רק בכותרת ("שקטה") אינה רחוב
  shops.push(P({ id: 's3', deal_type: 'rent', category: 'commercial', property_type: 'חנויות/שטח מסחרי', street: 'הנרקיס', address: 'הנרקיס 1', title: 'חנות שקטה בלב העיר' }));
  const quiet = C.compileQuery('חנות שקטה', st, areas, shops, ctx, []);
  assert.ok(!('area' in quiet.patch));
  // שם שאין לו נכסים אינו הופך לאזור ריק
  const none = C.compileQuery('חנות זזזזז', st, areas, shops, ctx, []);
  assert.ok(!('area' in none.patch));
});

test('"דירה עם גינה" היא דירת גן, ומוצאת גם דירה רגילה שיש לה גינה (has_own_garden)', () => {
  const gardenApt = P({ id: 'g1', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1500000, floor: 2, has_own_garden: true });
  const plainApt = P({ id: 'g2', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1500000, floor: 5, has_own_garden: false });
  const gardenType = P({ id: 'g3', deal_type: 'sale', property_type: 'דירת גן', rooms: 4, price: 2000000 });
  const house = P({ id: 'g4', deal_type: 'sale', property_type: "בית פרטי/קוטג'", rooms: 5, price: 2500000, has_own_garden: true });
  const pool = [gardenApt, plainApt, gardenType, house];
  const areas = C.deriveAreas(pool, []);
  const ctx = { areaIndex: areas.index, marketLabel: 'עפולה והעמק' };
  const st = C.defaultState();
  ['דירה עם גינה', '4 חדרים עם גינה', 'גינה'].forEach((t) => {
    const r = C.compileQuery(t, st, areas, pool, ctx, []);
    assert.strictEqual(r.patch.type, 'garden', t);
    const ids = pool.filter((p) => C.matches(p, C.applyPatch(st, r.patch), ctx)).map((p) => p.id);
    assert.deepStrictEqual(ids, ['g1', 'g3'], t);   // לא דירה בלי גינה, ולא בית
  });
  // בלי הדגל (העמודה טרם נטענה) - דירת גן בלבד
  const noFlag = pool.map((p) => Object.assign({}, p, { has_own_garden: undefined }));
  const r2 = C.compileQuery('דירה עם גינה', st, areas, noFlag, ctx, []);
  assert.deepStrictEqual(noFlag.filter((p) => C.matches(p, C.applyPatch(st, r2.patch), ctx)).map((p) => p.id), ['g3']);
});

test('האזורים נגזרים מהמלאי, והיישוב העיקרי אינו אזור', () => {
  const labels = AREAS.map(a => a.label);
  assert.ok(labels.includes('גבעת המורה'));
  assert.ok(labels.includes('היוגב'));
  assert.ok(!labels.includes('עפולה'));
  assert.strictEqual(AREAS.mainCity, 'עפולה');
});

test('קבלה 1: "לשכור 4 חדרים בגבעת המורה עד 5500"', () => {
  const { slots } = afterParse('לשכור 4 חדרים בגבעת המורה עד 5500');
  assert.deepStrictEqual(slots, ['לשכור', 'דירה', 'גבעת המורה', '4 חדרים', 'עד ₪5,500']);
});

test('קבלה 2: "בית פרטי בעפולה עד 2.8 מיליון" - גם כשהמצב הקודם היה שכירות', () => {
  const rentState = C.applyPatch(C.defaultState(), { deal: 'rent', area: 'hood:2' });
  const { st, slots } = afterParse('בית פרטי בעפולה עד 2.8 מיליון', rentState);
  assert.strictEqual(st.deal, 'sale');
  assert.strictEqual(st.area, 'all');
  assert.deepStrictEqual([slots[0], slots[1], slots[2], slots[slots.length - 1]], ['לקנות', 'בית פרטי', 'כל עפולה והעמק', 'עד 2.8 מ׳']);
});

test('"דירה" בהקלדה היא כל סוגי הדירות, כמו הכפתור "דירות" - ולא רק דירה רגילה', () => {
  const props = [
    { id: 1, property_type: 'דירה' }, { id: 2, property_type: 'דירת גן' },
    { id: 3, property_type: 'גג/פנטהאוז' }, { id: 4, property_type: "בית פרטי/קוטג'" },
  ];
  ['דירה', 'דירות למכירה', '4 חדרים'].forEach((text) => {
    assert.strictEqual(C.parse(text, C.defaultState(), AREAS).patch.type, 'flats', text);
  });
  const st = C.applyPatch(C.defaultState(), C.parse('דירה', C.defaultState(), AREAS).patch);
  assert.deepStrictEqual(C.filter(props, st, {}).map(p => p.id), [1, 2, 3]);
  // מי שביקש/ה דווקא את הרגילה מקבל/ת אותה
  ['דירה בלי גינה', 'דירה רגילה'].forEach((text) => {
    assert.strictEqual(C.parse(text, C.defaultState(), AREAS).patch.type, 'apt', text);
  });
  // סוג מדויק נשאר מדויק
  assert.strictEqual(C.parse('דירת גן', C.defaultState(), AREAS).patch.type, 'garden');
  assert.strictEqual(C.parse('פנטהאוז', C.defaultState(), AREAS).patch.type, 'penthouse');
  assert.strictEqual(C.parse('דופלקס', C.defaultState(), AREAS).patch.type, 'raw:דופלקס');
});

test('דוגמת ה-placeholder: "דירת 4 חדרים בגבעת המורה עד 1.7 מיליון" - התקציב כמו שנאמר', () => {
  const { st } = afterParse('דירת 4 חדרים בגבעת המורה עד 1.7 מיליון');
  assert.strictEqual(st.type, 'flats');
  assert.deepStrictEqual(st.rooms, [4, 4.5]);
  assert.strictEqual(st.priceMax, 1700000);
  assert.strictEqual(st.area, 'hood:1');
});

test('כתיב חלופי: "עפולה עילית", "גבעה", "לב העמק"', () => {
  assert.strictEqual(afterParse('בית בעפולה עילית').st.area, 'hood:3');
  assert.strictEqual(afterParse('דירה בגבעה').st.area, 'hood:1');
  assert.strictEqual(afterParse('משרד בלב העמק').st.area, 'hood:4');
});

test('מספר עם פסיקים, "5+ חדרים", ומספר במילים', () => {
  assert.strictEqual(afterParse('עד 1,600,000').st.priceMax, 1600000);
  assert.deepStrictEqual(afterParse('5+ חדרים').st.rooms, [5, 99]);
  assert.deepStrictEqual(afterParse('שלושה חדרים').st.rooms, [3, 3.5]);
});

test('"4 חדרים" הוא 4 עד 4.5 - בלי דירות 5 חדרים, ונשמר בכתובת', () => {
  const st = afterParse('4 חדרים להשכרה').st;
  assert.deepStrictEqual(st.rooms, [4, 4.5]);
  assert.strictEqual(C.roomsLabel(st.rooms), '4 חדרים');
  assert.deepStrictEqual(afterParse('4.5 חדרים').st.rooms, [4.5, 4.5]);
  assert.deepStrictEqual(afterParse('5 חדרים').st.rooms, [5, 5.5]);
  assert.deepStrictEqual(afterParse('4+ חדרים').st.rooms, [4, 99]);
  const back = C.fromParams(new URLSearchParams(C.toParams(st, AREAS, CTX)));
  assert.deepStrictEqual(back.rooms, [4, 4.5]);
});

test('תקציב מעל הסולם נשאר כמו שנאמר, ומה שלא זוהה נשאר', () => {
  const base = C.applyPatch(C.defaultState(), { rooms: [3, 4.5] });
  const { st } = afterParse('עד 9 מיליון', base);
  assert.strictEqual(st.priceMax, 9000000);
  assert.deepStrictEqual(st.rooms, [3, 4.5]);
});

test('"דירה במגדל העמק" באתר של עפולה - נכסי העיר ולא כל הדירות בעפולה', () => {
  require(path.join(__dirname, '..', 'assets', 'markets.js'));
  const places = globalThis.ShukMarkets.list.flatMap(m => (m.places || []).map(name => ({
    name, market: { label: m.label, live: m.live, path: m.path }, here: m.label === CTX.marketLabel, main: name === m.city,
  })));
  const r = C.parse('דירה במגדל העמק', C.defaultState(), AREAS, places);
  assert.deepStrictEqual(r.fields, ['type', 'area']);
  assert.strictEqual(r.patch.area, 'text:מגדל העמק');
  assert.strictEqual(r.place.here, false);
  const st = C.applyPatch(C.defaultState(), r.patch);
  // לפני שנכסי העיר נטענו - אפס, ולא 86 דירות בעפולה
  assert.strictEqual(C.filter(PROPS, st, CTX).length, 0);
  // אחרי הטעינה (‏_away): מופיעים בחיפוש של העיר בלבד
  const away = [P({ id: 'm1', _away: true, deal_type: 'sale', property_type: 'דירה', rooms: 4, city: 'מגדל העמק' })];
  const all = PROPS.concat(away);
  assert.deepStrictEqual(C.filter(all, st, CTX).map(p => p.id), ['m1']);
  assert.ok(!C.filter(all, C.defaultState(), CTX).some(p => p._away), 'לא ב"כל עפולה והעמק"');
  // חיפוש רחוב אחרי - רק נכסי השוק, גם כשלנכס של מגדל העמק אותו רחוב
  const street = C.applyPatch(C.defaultState(), { area: 'text:הנרקיס' });
  const awayStreet = all.concat([P({ id: 'm2', _away: true, deal_type: 'sale', property_type: 'דירה', city: 'מגדל העמק', street: 'הנרקיס' })]);
  assert.deepStrictEqual(C.filter(awayStreet, street, CTX).map(p => p.id), ['i']);
  assert.ok(!C.deriveAreas(all).some(a => a.label === 'מגדל העמק'), 'לא אזור של השוק');
  assert.strictEqual(C.placeNote(r.place, 1, 'עפולה והעמק'), 'נכס אחד במגדל העמק - מחוץ לעפולה והעמק');
  assert.strictEqual(C.placeNote(r.place, 0, 'עפולה והעמק'), 'אין כרגע נכסים במגדל העמק');
  assert.strictEqual(C.placeNote(r.place, null), 'מחפשים נכסים במגדל העמק…');
  // כתיב בלי יוד, ועיר בשוק הנוכחי שאין בה נכס
  assert.strictEqual(C.parse('דירה בקרית אתא', C.defaultState(), AREAS, places).place.name, 'קריית אתא');
  const here = C.parse('בית בבלפוריה', C.defaultState(), AREAS, places).place;
  assert.strictEqual(C.placeNote(here, 0), 'אין כרגע נכסים בבלפוריה');
  // שכונה ויישוב שיש בהם נכסים עדיין קודמים, והיישוב העיקרי הוא "הכול"
  assert.strictEqual(C.parse('דירה בהיוגב', C.defaultState(), AREAS, places).patch.area, 'city:היוגב');
  assert.strictEqual(C.parse('דירה בעפולה', C.defaultState(), AREAS, places).patch.area, 'all');
  // לפני שהמלאי נטען אין mainCity - ועפולה עדיין אינה "עיר בלי נכסים"
  assert.ok(!('area' in C.parse('דירה בעפולה', C.defaultState(), C.deriveAreas([]), places).patch));
});

test('דיוק (14.10.2026): תקציב בלי עיגול, חלל, דופלקס, מעלית, יוגב ומאפיינים', () => {
  // התקציב שנאמר - לא המדרגה שמעליו
  assert.strictEqual(afterParse('דירה עד 1.5 מיליון').st.priceMax, 1500000);
  assert.strictEqual(afterParse('דירה עד 3000 לחודש').st.priceMax, 3000);
  // "חלל" הוא מסחרי, לא כל הנכסים להשכרה
  assert.strictEqual(afterParse('חלל להשכרה').st.type, 'commercial');
  // סוגים שלא זוהו והחזירו את כל המלאי
  assert.strictEqual(afterParse('דופלקס למכירה').st.type, 'raw:דופלקס');
  assert.strictEqual(afterParse('סטודיו להשכרה').st.type, 'raw:סטודיו/לופט');
  // "מעלית" אינה עפולה עלית, והיא מאפיין
  const elev = C.parse('דירה עם מעלית', C.defaultState(), AREAS);
  assert.ok(!('area' in elev.patch), 'מעלית נקראה כאזור');
  assert.deepStrictEqual(elev.features, ['elevator']);
  assert.strictEqual(C.parse('בית בעפולה עלית', C.defaultState(), AREAS).patch.area, 'hood:3');
  // ה' הידיעה בשם יישוב: "ביוגב" = היוגב
  assert.strictEqual(C.parse('מגרש ביוגב', C.defaultState(), AREAS).patch.area, 'city:היוגב');
  // מאפיינים
  assert.deepStrictEqual(C.parse('דירה מרוהטת עם חניה וממ"ד', C.defaultState(), AREAS).features.sort(), ['furnished', 'mamad', 'parking']);
  assert.deepStrictEqual(C.parse('דירה עם מרפסת שמש', C.defaultState(), AREAS).features, ['sun_balcony']);
  assert.deepStrictEqual(C.parse('דירה עם מחסן', C.defaultState(), AREAS).features, ['storage']);
  assert.deepStrictEqual(C.parse('מחסן להשכרה', C.defaultState(), AREAS).features, [], 'מחסן לבד הוא סוג נכס');
  assert.strictEqual(C.parse('מחסן להשכרה', C.defaultState(), AREAS).patch.type, 'warehouse');
  assert.strictEqual(C.featuresNote(['elevator', 'parking']), 'מעלית, חניה');
});

test('טקסט בלי שום זיהוי מחזיר fields ריק', () => {
  assert.deepStrictEqual(afterParse('שלום').fields, []);
});

test('שינוי עסקה מאפס את התקציב, וסוג בלי חדרים מוריד אותם', () => {
  let st = C.applyPatch(C.defaultState(), { priceMax: 1600000, rooms: [3, 4.5] });
  st = C.applyPatch(st, { deal: 'rent' });
  assert.strictEqual(st.priceMax, null);
  st = C.applyPatch(st, { type: 'office' });
  assert.strictEqual(st.rooms, null);
  assert.ok(!C.slotsFor(st, AREAS, CTX).some(s => s.slot === 'rooms'));
});

test('המונים בבורר שווים לתוצאה בפועל של כל בחירה', () => {
  const st = C.applyPatch(C.defaultState(), { rooms: [3, 4.5] });
  ['deal', 'type', 'area', 'rooms', 'price'].forEach(slot => {
    C.options(slot, st, PROPS, CTX, AREAS).forEach(o => {
      if (o.count === null) return;
      const patch = { deal: { deal: o.value }, type: { type: o.value }, area: { area: o.value }, rooms: { rooms: o.value }, price: { priceMax: o.value } }[slot];
      assert.strictEqual(o.count, C.filter(PROPS, C.applyPatch(st, patch), CTX).length, slot + ':' + o.label);
    });
  });
});

test('אזור בלי התאמה יורד מהרשימה, ושאר האפשרויות עם 0 נשארות', () => {
  const st = C.applyPatch(C.defaultState(), { deal: 'rent' });
  const areas = C.options('area', st, PROPS, CTX, AREAS).map(o => o.label);
  assert.ok(!areas.includes('עפולה עלית'));
  const types = C.options('type', st, PROPS, CTX, AREAS);
  assert.ok(types.some(o => o.count === 0));
});

test('כשאין תוצאה - הרחבה שמחזירה משהו', () => {
  const st = C.applyPatch(C.defaultState(), { deal: 'sale', area: 'hood:1', priceMax: 1200000, rooms: [4, 5.5] });
  assert.strictEqual(C.filter(PROPS, st, CTX).length, 0);
  const hint = C.widenHint(st, PROPS, CTX);
  assert.strictEqual(hint.slot, 'price');
  assert.strictEqual(hint.count, 1);
});

test('כתובות החיפוש הפופולרי נקראות ונכתבות בחזרה כמו שהן', () => {
  [
    'deal=sale&rooms=4',
    'deal=sale&maxPrice=1500000',
    'deal=sale&ptype=' + encodeURIComponent('דירת גן'),
    'deal=sale&ptype=' + encodeURIComponent("בית פרטי/קוטג'"),
    'deal=rent&maxPrice=4000',
    'deal=commercial&ptype=' + encodeURIComponent('משרדים'),
  ].forEach(qs => {
    const st = C.fromParams(new URLSearchParams(qs));
    assert.strictEqual(C.toParams(st, AREAS, CTX), qs, qs);
  });
});

test('?deal=sale&q=גבעת המורה נפתר לשכונה, ו-?rooms=3,3.5,4 לטווח', () => {
  let st = C.fromParams(new URLSearchParams('deal=sale&q=' + encodeURIComponent('גבעת המורה')));
  st = C.resolveArea(st, AREAS);
  assert.strictEqual(st.area, 'hood:1');
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=3,3.5,4')).rooms, [3, 4]);
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=%2B6')).rooms, [6, 99]);
});

test('rooms=3-4 הוא המדרגה "3-4 חדרים", ו-rooms=4 כולל 4.5', () => {
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=3-4')).rooms, [3, 4.5]);
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=4')).rooms, [4, 4.5]);
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=3.5')).rooms, [3.5, 3.5]);
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=5%2B')).rooms, [5, 99]);
  // הצורה הישנה של "4 חדרים" שהוקלד עדיין נקראת, ונכתבת בחזרה כ-rooms=4
  assert.deepStrictEqual(C.fromParams(new URLSearchParams('rooms=4,4.5')).rooms, [4, 4.5]);
  assert.strictEqual(C.toParams(C.fromParams(new URLSearchParams('rooms=4,4.5')), AREAS, CTX), 'rooms=4');
  C.ROOM_BUCKETS.forEach(b => {
    const st = C.applyPatch(C.defaultState(), { rooms: b });
    assert.deepStrictEqual(C.fromParams(new URLSearchParams(C.toParams(st, AREAS, CTX))).rooms, b);
  });
});

test('דף נחיתה: city מסנן, חדרים כוללים חצי, ומסחרי יוצא', () => {
  const extra = [
    P({ id: 'off', deal_type: 'sale', category: 'commercial', property_type: 'משרדים', rooms: 3, city: 'עפולה', street: 'המלאכה' }),
    P({ id: 'off2', deal_type: 'sale', category: 'residential', property_type: 'משרדים', rooms: 3, city: 'עפולה' }),
    P({ id: 'shop', deal_type: 'sale', category: 'commercial', property_type: 'חנויות/שטח מסחרי', rooms: 3, city: 'עפולה' }),
    P({ id: 'g3', deal_type: 'sale', property_type: 'דירת גן', rooms: 3, city: 'עפולה' }),
    P({ id: 'a3', deal_type: 'sale', property_type: 'דירה', rooms: 3, city: 'עפולה' }),
    P({ id: 'a35', deal_type: 'sale', property_type: 'דירה', rooms: 3.5, city: 'עפולה' }),
    P({ id: 'a4', deal_type: 'sale', property_type: 'דירה', rooms: 4, city: 'עפולה' }),
    P({ id: 'mig', deal_type: 'sale', property_type: 'דירה', rooms: 3, city: 'מגדל העמק' }),
    P({ id: 'nof', deal_type: 'sale', property_type: 'דירה', rooms: 3.5, city: 'נוף הגליל' }),
    P({ id: 'house', deal_type: 'sale', property_type: "בית פרטי/קוטג'", rooms: 3, city: 'עפולה' }),
    P({ id: 'ph', deal_type: 'sale', property_type: 'גג/פנטהאוז', rooms: 3.5, city: 'עפולה' }),
  ];
  const qs = 'deal=sale&rooms=3&city=' + encodeURIComponent('עפולה') + '&utm_source=google&utm_medium=cpc&utm_campaign=3rooms&gclid=abc';
  const st = C.fromParams(new URLSearchParams(qs));
  const plain = C.fromParams(new URLSearchParams('deal=sale&rooms=3&city=' + encodeURIComponent('עפולה')));
  assert.strictEqual(st.city, 'עפולה');
  assert.deepStrictEqual(st.rooms, [3, 3.5]);
  assert.strictEqual(st.deal, 'sale');
  assert.strictEqual(st.type, 'any');
  ['deal', 'type', 'area', 'rooms', 'city', 'priceMax', 'priceMin', 'ai'].forEach(k => {
    assert.deepStrictEqual(st[k], plain[k], k);
  });
  // b במלאי הבסיסי: דירה למכירה, 3.5, עפולה
  const ids = C.filter(PROPS.concat(extra), st, CTX).map(p => p.id).sort();
  assert.deepStrictEqual(ids, ['a3', 'a35', 'b', 'g3', 'house', 'ph']);
  const back = C.toParams(st, AREAS, CTX);
  assert.strictEqual(back, 'deal=sale&rooms=3&city=' + encodeURIComponent('עפולה'));
  const again = C.fromParams(new URLSearchParams(back));
  assert.strictEqual(again.city, 'עפולה');
  assert.deepStrictEqual(again.rooms, [3, 3.5]);
  const slots = C.slotsFor(st, AREAS, CTX).map(s => s.value);
  assert.ok(slots.includes('עפולה'), slots.join(' | '));
  assert.ok(slots.includes('3 חדרים'), slots.join(' | '));
  // q= של היישוב העיקרי נשאר "כל השוק", ולא מסנן לעיר
  const qst = C.resolveArea(C.fromParams(new URLSearchParams('q=' + encodeURIComponent('עפולה'))), AREAS);
  assert.strictEqual(qst.area, 'all');
  assert.strictEqual(qst.city, null);
  assert.strictEqual(C.fromParams(new URLSearchParams('city=<script>')).city, null);
  assert.strictEqual(C.fromParams(new URLSearchParams('city=' + encodeURIComponent('עפולה1'))).city, null);
});

test('מצב → כתובת → מצב שומר על החיפוש', () => {
  const st = C.applyPatch(C.defaultState(), { deal: 'rent', type: 'apt', area: 'hood:1', rooms: [4, 5.5], priceMax: 5500 });
  const back = C.resolveArea(C.fromParams(new URLSearchParams(C.toParams(st, AREAS, CTX))), AREAS);
  ['deal', 'type', 'area', 'rooms', 'priceMax'].forEach(k => assert.deepStrictEqual(back[k], st[k], k));
});

test('לפני כל בחירה המשפט אינו מסנן: כל הנכסים', () => {
  assert.strictEqual(C.filter(PROPS, C.defaultState(), CTX).length, PROPS.length);
  assert.strictEqual(C.toParams(C.defaultState(), AREAS, CTX), '');
  const deal = C.options('deal', C.defaultState(), PROPS, CTX, AREAS);
  assert.deepStrictEqual(deal.map(o => o.value), ['sale', 'rent', null]);
  assert.ok(deal[2].selected);
});

test('המילה המתחלפת: רק אפשרויות עם נכסים, וקצרות', () => {
  assert.deepStrictEqual(C.rollLabels('deal', C.defaultState(), PROPS, CTX, AREAS), ['לקנות', 'לשכור']);
  // בעפולה עלית יש רק בתים למכירה - אין "לשכור" להציע
  assert.deepStrictEqual(C.rollLabels('deal', C.applyPatch(C.defaultState(), { area: 'hood:3' }), PROPS, CTX, AREAS), ['לקנות']);
  const types = C.rollLabels('type', C.defaultState(), PROPS, CTX, AREAS);
  assert.ok(types.includes('דירה') && !types.includes('פנטהאוז') && !types.includes('נכס'));
  const hoods = C.rollLabels('area', C.defaultState(), PROPS, CTX, AREAS);
  assert.strictEqual(hoods[0], 'גבעת המורה');
  assert.ok(hoods.every(l => l.length <= 14));
});

test('סינון מתקדם חל על המונים, וההרחבה מציעה לנקות אותו', () => {
  const ctx = Object.assign({}, CTX, { extra: p => p.rooms === 99 });
  const st = C.defaultState();
  assert.strictEqual(C.filter(PROPS, st, ctx).length, 0);
  const hint = C.widenHint(st, PROPS, ctx);
  assert.strictEqual(hint.slot, 'extra');
  assert.strictEqual(hint.count, PROPS.length);
});

test('וויזארד: השלבים נספרים לפי המשפט, וחנות מורידה את שלב החדרים', () => {
  const st = C.defaultState();
  assert.deepStrictEqual(C.stepOf('type', st), { index: 2, total: 5 });
  const shop = C.applyPatch(st, { type: 'shop' });
  assert.deepStrictEqual(C.slotOrder(shop), ['deal', 'type', 'area', 'price']);
  assert.deepStrictEqual(C.stepOf('price', shop), { index: 4, total: 4 });
});

test('וויזארד: בחירה עוברת לשלב הבא שעוד לא נבחר, ובסוף - null', () => {
  const st = C.defaultState();
  assert.strictEqual(C.nextOpenSlot('deal', st, { deal: true }), 'type');
  // מי שחוזר/ת לתקן מילה אחת לא נגרר/ת שוב דרך מה שכבר נבחר
  const all = { deal: true, type: true, area: true, rooms: true, price: true };
  assert.strictEqual(C.nextOpenSlot('deal', st, all), null);
  assert.strictEqual(C.nextOpenSlot('deal', st, { deal: true, type: true }), 'area');
  // אחרי חנות אין חדרים - מהאזור ישר לתקציב
  const shop = C.applyPatch(st, { type: 'shop' });
  assert.strictEqual(C.nextOpenSlot('area', shop, { deal: true, type: true, area: true }), 'price');
  assert.strictEqual(C.nextOpenSlot('price', st, {}), null);
  assert.strictEqual(C.nextOpenSlot('nope', st, {}), null);
});

test('כותרות השלבים בלי מקף ארוך', () => {
  Object.values(C.SLOT_TITLES).forEach(t => assert.ok(!/[–—]/.test(t), t));
});

test('תוויות המשפט בלי מקף ארוך', () => {
  const st = C.applyPatch(C.defaultState(), { rooms: [3, 4.5] });
  C.slotsFor(st, AREAS, CTX).forEach(s => assert.ok(!/[–—]/.test(s.value), s.value));
});

/* הדוגמאות שמוקלדות בשדה החופשי בדף הבית. examplePhrases כבר מסננת את מה
   שלא עובר - ולכן הבדיקה כאן היא שהסינון לא אכל את הרשימה: שוק עם מלאי
   מקבל את כל שבע הדוגמאות, וכל אחת מזהה לפחות שני שדות כשמריצים אותה
   כמו שגולש/ת היה/תה מקליד/ה אותה. */
test('הדוגמאות המוקלדות: כולן עוברות ב-parse עם לפחות שני שדות', () => {
  [false, true].forEach(short => {
    const list = C.examplePhrases(AREAS, short);
    assert.strictEqual(list.length, 7, (short ? 'נייד: ' : 'מחשב: ') + JSON.stringify(list));
    list.forEach(p => {
      const r = C.parse(p, C.defaultState(), AREAS);
      assert.ok(r.fields.length >= 2, p + ' → ' + r.fields.join(','));
      assert.ok(!/[–—]/.test(p), p);
      if (short) assert.ok(p.length <= C.SHORT_MAX, p + ' ארוך מדי לנייד');
    });
  });
});

/* דוגמאות לבעלי מקצוע (19.11.2026). הן אינן עוברות ב-parse (אינן חיפוש נכסים), ולכן הבדיקה היא על
   הצד השני: PRO_INTENTS ב-assets/home.js חייב לזהות כל אחת, ובלי להתבלבל עם חיפוש נכס. גולש/ת
   שמקליד/ה דוגמה שהאתר עצמו הציע ולא מקבל/ת הצעה - זו הדוגמה שמלמדת שהחיפוש לא עובד. */
test('דוגמאות בעלי המקצוע: כל אחת מזוהה ב-PRO_INTENTS, ונכנסות ללא תלות בשוק', () => {
  const fs = require('fs');
  const home = fs.readFileSync(path.join(__dirname, '..', 'assets', 'home.js'), 'utf8');
  const i = home.indexOf('const PRO_INTENTS'), j = home.indexOf('(function searchExtras');
  const k = home.indexOf('  function proOf(t){'), k2 = home.indexOf('  function show(html)');
  assert.ok(i > 0 && j > i && k > j && k2 > k, 'לא נמצא PRO_INTENTS או proOf ב-home.js');
  const proOf = new Function(home.slice(i, j) + home.slice(k, k2) + '; return proOf;')();
  const list = C.proExamplePhrases();
  assert.ok(list.length >= 3, JSON.stringify(list));
  const types = [];
  list.forEach(p => {
    const hit = proOf(p);
    assert.ok(hit, 'דוגמה שאינה מזוהה ב-PRO_INTENTS: ' + p);
    types.push(hit.type);
    assert.ok(!/[–—]/.test(p), p);
    assert.ok(p.length <= C.SHORT_MAX, p + ' ארוך מדי לנייד');
    assert.strictEqual(C.parse(p, C.defaultState(), AREAS).fields.length < 2, true, p + ' נקרא כחיפוש נכס');
  });
  assert.deepStrictEqual(types, ['real_estate_lawyer', 'cleaning', 'mortgage_advisor', 'contractor', 'contractor']);
  // האיות הנפוץ "נקיון" (בלי יוד) מזוהה כמו הכתיב המלא
  assert.ok(proOf('חברת נקיון'), 'חברת נקיון');
});

test('שילוב דוגמאות בעלי המקצוע: פיזור שווה, בלי רצף ובלי איבוד דוגמה', () => {
  [false, true].forEach(short => {
    const base = C.examplePhrases(AREAS, short), pro = C.proExamplePhrases();
    const mixed = C.mixProExamples(base, pro);
    assert.strictEqual(mixed.length, base.length + pro.length);
    assert.deepStrictEqual(mixed.filter(x => base.includes(x)), base, 'סדר דוגמאות הנכסים נשמר');
    assert.deepStrictEqual(mixed.filter(x => pro.includes(x)), pro, 'סדר דוגמאות המקצוע נשמר');
    const isPro = mixed.map(x => pro.includes(x));
    for (let i = 1; i < isPro.length; i++) assert.ok(!(isPro[i] && isPro[i - 1]), 'שתי דוגמאות מקצועיות ברצף: ' + JSON.stringify(mixed));
    assert.strictEqual(isPro[0], false, 'הדוגמה הראשונה צריכה להיות נכס: ' + JSON.stringify(mixed));
    assert.ok(isPro.indexOf(true) <= 2, 'הראשונה מופיעה רק מאוחר: ' + JSON.stringify(mixed));
  });
  assert.deepStrictEqual(C.mixProExamples([], ['a', 'b']), ['a', 'b']);
  assert.deepStrictEqual(C.mixProExamples(['x'], []), ['x']);
});

test('הדוגמאות המוקלדות נבנות מהשוק ולא מקובעות לעפולה', () => {
  const props = [
    P({ id: 'x1', city: 'חיפה', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1900000, neighborhood_id: 9, neighborhood_name: 'כרמל צרפתי' }),
    P({ id: 'x2', city: 'חיפה', deal_type: 'sale', property_type: 'דירה', rooms: 3, price: 1500000, neighborhood_id: 8, neighborhood_name: 'נווה שאנן' }),
    P({ id: 'x3', city: 'טירת כרמל', deal_type: 'rent', property_type: 'דירה', rooms: 3, price: 4200 }),
  ];
  const areas = C.deriveAreas(props);
  const list = C.examplePhrases(areas, false);
  assert.ok(list.some(p => p.includes('כרמל צרפתי')), JSON.stringify(list));
  assert.ok(list.some(p => p.includes('בחיפה')), JSON.stringify(list));
  assert.ok(!list.some(p => p.includes('עפולה')), JSON.stringify(list));
  list.forEach(p => assert.ok(C.parse(p, C.defaultState(), areas).fields.length >= 2, p));
});

test('הדוגמאות המוקלדות לפני שהמלאי נטען: רק כאלה שאינן תלויות באזור', () => {
  const list = C.examplePhrases([], true);
  assert.ok(list.length >= 3, JSON.stringify(list));
  list.forEach(p => assert.ok(C.parse(p, C.defaultState(), []).fields.length >= 2, p));
});

test('חיפוש עם ממ״ד שאין לו התאמה: לא מציגים בלעדיו, ואומרים על מה מוותרים', () => {
  const st = C.applyPatch(C.defaultState(), { deal: 'sale', rooms: [3, 3.5] });
  const ctx = Object.assign({}, CTX, { extra: p => (p.features || []).includes('mamad'), extraLabel: 'ממ״ד' });
  assert.strictEqual(C.filter(PROPS, st, ctx).length, 0);
  const hint = C.widenHint(st, PROPS, ctx);
  assert.strictEqual(hint.slot, 'extra');
  assert.strictEqual(hint.text, 'בלי ממ״ד');
  assert.strictEqual(hint.action, 'גם בלי ממ״ד');
  assert.strictEqual(hint.count, C.filter(PROPS, st, CTX).length);
  // בלי תווית (סינון מתקדם מעורב) - הנוסח הכללי
  assert.strictEqual(C.widenHint(st, PROPS, Object.assign({}, ctx, { extraLabel: null })).action, 'נקה סינון מתקדם');
});

test('"בלי מעלית" אינו בקשה למעלית - והממ״ד שאחריו כן (‏search-core.js)', () => {
  assert.deepStrictEqual(C.parse('3 חדרים בלי מעלית ועם ממד', C.defaultState(), AREAS).features, ['mamad']);
  assert.deepStrictEqual(C.parse('דירה ללא חנייה', C.defaultState(), AREAS).features, []);
});

test('רחוב בתוך משפט אינו נזרק, ובכל סדר (‏search-core.js, 21.10.2026)', () => {
  // נכס i - רחוב הנרקיס. עד כאן "דירה ברחוב הנרקיס" חיפש בכל האזור
  const r = C.parse('דירת גן ברחוב הנרקיס', C.defaultState(), AREAS);
  assert.ok(!('area' in r.patch), 'parse עצמו אינו מכיר רחובות - runParse משלים מול המלאי');
  const st = C.applyPatch(C.defaultState(), { area: 'text:נרקיס' });
  assert.deepStrictEqual(C.filter(PROPS, st, { areaIndex: AREAS.index }).map(p => p.id), ['i']);
});

test('compileQuery - אותו פענוח לשדה החכם ולחיפוש בנכסים ב-CRM', () => {
  const ctx = { areaIndex: AREAS.index };
  // רחוב בתוך משפט: הסוג זוהה, והרחוב נבדק מול המלאי
  let cq = C.compileQuery('דירת גן ברחוב הנרקיס', C.defaultState(), AREAS, PROPS, ctx, []);
  assert.strictEqual(cq.patch.area, 'text:הנרקיס');
  assert.ok(cq.fields.includes('area') && cq.fields.includes('type'));
  // שכונה מכינוי, ומאפיין
  cq = C.compileQuery('3 חדרים בגבעה עם ממד', C.defaultState(), AREAS, PROPS, ctx, []);
  assert.strictEqual(cq.patch.area, 'hood:1');
  assert.deepStrictEqual(cq.features, ['mamad']);
  // שם שאינו מקום ואינו במלאי - לא מומצא אזור
  cq = C.compileQuery('כהן', C.defaultState(), AREAS, PROPS, ctx, []);
  assert.ok(!cq.fields.length && !cq.features.length);
});

/* ‏R8: מספרים שנאמרו בקול - לספרות לפני הפענוח (‏spokenNumbers) */
test('חיפוש קולי: מספרים במילים', () => {
  const cases = [
    ['דירה עד מיליון ושבע מאות אלף', 1700000], ['דירה עד מיליון ושבע מאות', 1700000], ['עד שני מיליון', 2000000],
    ['דירה עד מיליון וחצי', 1500000], ['דירה עד מיליון', 1000000], ['שניים וחצי מיליון', 2500000],
    ['דירה להשכרה עד חמשת אלפים', 5000], ['להשכרה עד שלושת וחצי', 3500], ['דירה עד שבע מאות אלף', 700000],
    ['עד שבע מאות וחמישים אלף', 750000], ['להשכרה עד ארבעת אלפים וחמש מאות', 4500], ['להשכרה עד אלף וחמש מאות', 1500],
  ];
  cases.forEach(([text, want]) => {
    const r = C.parse(C.spokenNumbers(text), C.defaultState(), AREAS);
    assert.strictEqual(r.patch.priceMax, want, text + ' → ' + C.spokenNumbers(text));
  });
  // מילים שאינן מחיר לא משתנות
  assert.strictEqual(C.spokenNumbers('דירת ארבעה חדרים בעפולה'), 'דירת ארבעה חדרים בעפולה');
  assert.strictEqual(C.spokenNumbers('עד 5 אלף'), 'עד 5 אלף');
  assert.strictEqual(C.spokenNumbers('עד 1.5 מיליון'), 'עד 1.5 מיליון');
});

/* ‏A3-1 / C3 / C4 / R5 (PR 1010): משקים ונחלות, "למכירה" כמגורים, והכתובת הקנונית */
test('משק ונחלה - סוג משלו, לא בית', () => {
  const props = PROPS.concat([P({ id: 'farm1', deal_type: 'sale', property_type: 'משק חקלאי/נחלה', rooms: 5, price: 3000000 })]);
  assert.strictEqual(C.parse('נחלה בעמק', C.defaultState(), AREAS).patch.type, 'farm');
  assert.strictEqual(C.parse('משק עזר', C.defaultState(), AREAS).patch.type, 'farm');
  const st = Object.assign(C.defaultState(), { deal: 'sale' });
  assert.deepStrictEqual(C.filter(props, Object.assign({}, st, { type: 'farm' }), CTX).map(p => p.id), ['farm1']);
  assert.ok(!C.filter(props, Object.assign({}, st, { type: 'house' }), Object.assign({ farmSplit: true }, CTX)).some(p => p.id === 'farm1'));
  // בלי הדגל (‏farmSplit) - כמו היום: הנחלה היא גם "בית"
  assert.ok(C.filter(props, Object.assign({}, st, { type: 'house' }), CTX).some(p => p.id === 'farm1'));
});
test('C4: למכירה בלי סוג - מגורים בלבד, רק עם saleResidential', () => {
  const props = PROPS.concat([P({ id: 'shop1', deal_type: 'sale', category: 'commercial', property_type: 'חנויות/שטח מסחרי', price: 900000 })]);
  const st = Object.assign(C.defaultState(), { deal: 'sale' });
  assert.ok(C.filter(props, st, CTX).some(p => p.id === 'shop1'));
  assert.ok(!C.filter(props, st, Object.assign({ saleResidential: true }, CTX)).some(p => p.id === 'shop1'));
  assert.ok(C.filter(props, Object.assign({}, st, { type: 'commercial' }), Object.assign({ saleResidential: true }, CTX)).some(p => p.id === 'shop1'));
});
test('F2: מגרשים במכירה - בלי המגרשים המסחריים, עם saleResidential', () => {
  const props = PROPS.concat([P({ id: 'cland', deal_type: 'sale', category: 'commercial', property_type: 'מגרשים', price: 2000000 })]);
  const st = Object.assign(C.defaultState(), { deal: 'sale', type: 'land' });
  assert.ok(C.filter(props, st, CTX).some(p => p.id === 'cland'));
  const res = C.filter(props, st, Object.assign({ saleResidential: true }, CTX));
  assert.deepStrictEqual(res.map(p => p.id), ['h']);
  // תחת מסחרי הוא עדיין שם
  assert.ok(C.filter(props, Object.assign({}, st, { deal: null, type: 'comm_land' }), Object.assign({ saleResidential: true }, CTX)).some(p => p.id === 'cland'));
});
test('C3: נחלה נספרת רק תחת משקים ונחלות - לא בתים ולא מגרשים', () => {
  const props = PROPS.concat([P({ id: 'farm2', deal_type: 'sale', property_type: 'משק חקלאי/נחלה', rooms: 5, price: 3100000 })]);
  const ctx = Object.assign({ saleResidential: true, farmSplit: true }, CTX);
  const st = Object.assign(C.defaultState(), { deal: 'sale' });
  const has = (type) => C.filter(props, Object.assign({}, st, { type }), ctx).some(p => p.id === 'farm2');
  assert.ok(has('farm')); assert.ok(!has('house')); assert.ok(!has('land')); assert.ok(has('any'));
});
test('R5: type= במקום ptype=, ו-ptype= עדיין נקרא', () => {
  const st = Object.assign(C.defaultState(), { deal: 'sale', type: 'garden' });
  assert.ok(/(^|&)type=garden(&|$)/.test(C.toParams(st, AREAS, { typeParam: true })));
  assert.ok(!/ptype=/.test(C.toParams(st, AREAS, { typeParam: true })));
  const multi = Object.assign(C.defaultState(), { deal: 'sale', types: ['flats', 'farm'] });
  const back = C.fromParams(new URLSearchParams(C.toParams(multi, AREAS, { typeParam: true })));
  assert.deepStrictEqual(back.types, ['flats', 'farm']);
  assert.strictEqual(C.fromParams(new URLSearchParams('ptype=' + encodeURIComponent('דירת גן'))).type, 'garden');
  assert.strictEqual(C.fromParams(new URLSearchParams('type=' + encodeURIComponent('raw:דופלקס'))).type, 'raw:דופלקס');
  assert.strictEqual(C.fromParams(new URLSearchParams('type=nonsense')).type, 'any');
});

test('חיפוש קולי: קטעים מצטברים של אנדרואיד אינם משורשרים', () => {
  assert.strictEqual(C.joinSpeech(['מחפש', 'מחפש דירת', 'מחפש דירת ארבעה חדרים', 'מחפש דירת ארבעה חדרים ברובע']), 'מחפש דירת ארבעה חדרים ברובע');
  // ‏Chrome במחשב: קטעים נפרדים
  assert.strictEqual(C.joinSpeech(['דירה ', 'בעפולה']), 'דירה בעפולה');
  assert.strictEqual(C.joinSpeech(['דירה בעפולה', 'בעפולה']), 'דירה בעפולה');
  assert.strictEqual(C.joinSpeech([]), '');
});

test('עדכון כתובת שומר utm, gclid ו-fbclid, ו-deal=sale מפורש נשאר', () => {
  const base = 'https://shuknadlan.co.il/?utm_source=google&utm_medium=cpc&gclid=abc&fbclid=z&beta=1';
  const withRooms = C.applySearchToUrl(base, 'deal=sale&rooms=4');
  assert.ok(withRooms.includes('utm_source=google'), withRooms);
  assert.ok(withRooms.includes('utm_medium=cpc'), withRooms);
  assert.ok(withRooms.includes('gclid=abc'), withRooms);
  assert.ok(withRooms.includes('fbclid=z'), withRooms);
  assert.ok(withRooms.includes('beta=1'), withRooms);
  assert.ok(withRooms.includes('deal=sale'), withRooms);
  assert.ok(withRooms.includes('rooms=4'), withRooms);
  const bare = C.applySearchToUrl(base + '&deal=rent', 'deal=sale');
  assert.ok(/(^|[?&])deal=sale(&|$)/.test(bare), bare);
  assert.ok(!/deal=rent/.test(bare), bare);
  assert.ok(bare.includes('utm_source=google') && bare.includes('gclid=abc') && bare.includes('fbclid=z'), bare);
  const flats = C.applySearchToUrl(base, 'deal=sale&type=flats');
  assert.ok(/deal=sale/.test(flats) && /type=flats/.test(flats), flats);
  const kept = C.applySearchToUrl('https://shuknadlan.co.il/?utm_source=a&q=' + encodeURIComponent('גבעת המורה'), 'deal=rent&q=' + encodeURIComponent('מרכז העיר'));
  assert.ok(kept.includes('utm_source=a'), kept);
  assert.ok(kept.includes('deal=rent'), kept);
  assert.ok(!kept.includes(encodeURIComponent('גבעת המורה')), kept);
  assert.ok(kept.includes(encodeURIComponent('מרכז העיר')), kept);
  const hash = C.applySearchToUrl('https://shuknadlan.co.il/?gclid=1#allProps', 'rooms=3&deal=sale');
  assert.ok(hash.endsWith('#allProps'), hash);
  assert.ok(hash.includes('gclid=1') && hash.includes('rooms=3'), hash);
});

const TAANACH = ['אביטל', 'אדירים', 'ברק', 'גדיש', 'דבורה', 'מלאה', 'מיטב', 'אומן', 'חבר', 'יעל', 'ניר יפה', 'פרזון'];
const TAANACH_GROUPS = [{
  name: 'חבל תענך',
  aliases: ['תענכים', 'התענכים', 'חבל תענך', 'תענך', 'יישובי תענך', 'ישובי תענך', 'גוש תענך', 'אזור תענך'],
  member_names: TAANACH,
}];
function taanachPack(ptype) {
  const props = TAANACH.map((city, i) => P({
    id: 't' + i, city, deal_type: 'sale', property_type: ptype, rooms: 4, price: 1500000,
  }));
  [1, 2, 3].forEach(n => props.push(P({
    id: 'af' + n, city: 'עפולה', deal_type: 'sale', property_type: ptype, rooms: 4, price: 1500000,
  })));
  const areas = C.deriveAreas(props, [], TAANACH_GROUPS);
  return { props, areas, ctx: { areaIndex: areas.index, marketLabel: 'עפולה והעמק' } };
}
function taanachCities(q, ptype) {
  const pack = taanachPack(ptype);
  const parsed = C.compileQuery(q, C.defaultState(), pack.areas, pack.props, pack.ctx, []);
  const st = C.applyPatch(C.defaultState(), parsed.patch);
  const hits = C.filter(pack.props, st, pack.ctx);
  return { cities: [...new Set(hits.map(p => p.city))].sort(), n: hits.length };
}
test('חבל תענך: תענכים, התענכים, דירה בחבל תענך ובית בתענך הם 12 היישובים בלי עפולה', () => {
  const want = TAANACH.slice().sort();
  [['תענכים', 'דירה'], ['התענכים', 'דירה'], ['דירה בחבל תענך', 'דירה']].forEach(([q, ptype]) => {
    const got = taanachCities(q, ptype);
    assert.deepStrictEqual(got.cities, want, q);
    assert.strictEqual(got.n, 12, q);
    assert.ok(!got.cities.includes('עפולה'), q);
  });
  const house = taanachCities('בית בתענך', "בית פרטי/קוטג'");
  assert.deepStrictEqual(house.cities, want, 'בית בתענך');
  assert.strictEqual(house.n, 12);
  assert.ok(!house.cities.includes('עפולה'));
});
test('אומן לבד הוא רק אומן, לא כל חבל תענך', () => {
  const got = taanachCities('אומן', 'דירה');
  assert.deepStrictEqual(got.cities, ['אומן']);
  assert.strictEqual(got.n, 1);
});

/* 19.12.2026: "עמק יזרעאל" באתר של עפולה הוא כל השוק (קבוצה שהיישוב העיקרי חבר בה),
   ו"מבואות גלבוע" הוא אזור התעשייה מבואות הגלבוע (כינויי עיר, city_aliases_public).
   20280420090000. */
const EMEK_GROUPS = [
  { name: 'עמק יזרעאל', aliases: ['עמק יזרעאל', 'יישובי עמק יזרעאל', 'אזור עמק יזרעאל'],
    member_names: ['עפולה', 'אומן', 'מבואות הגלבוע', 'יזרעאל'] },
];
const MEVUOT_ALIASES = ['מבואות גלבוע', 'אזור תעשייה מבואות גלבוע', 'אזור תעשייה מבואות הגלבוע', 'פארק תעשיות מבואות גלבוע']
  .map(alias => ({ city: 'מבואות הגלבוע', alias }));
function emekHits(q) {
  const props = [
    P({ id: 'e1', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1500000, neighborhood_id: 9, neighborhood_name: 'רובע יזרעאל' }),
    P({ id: 'e2', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1500000 }),
    P({ id: 'e3', deal_type: 'sale', property_type: 'משרדים', category: 'commercial', rooms: null, price: 900000, neighborhood_id: 8, neighborhood_name: 'אזור התעשייה' }),
    P({ id: 'e4', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1500000, city: 'אומן' }),
    P({ id: 'e5', deal_type: 'sale', property_type: 'משרדים', category: 'commercial', rooms: null, price: 900000, city: 'מבואות הגלבוע' }),
  ];
  const areas = C.deriveAreas(props, [{ neighborhood_id: 8, alias: 'אזור תעשיה ומסחר' }], EMEK_GROUPS, MEVUOT_ALIASES);
  const ctx = { areaIndex: areas.index, marketLabel: 'עפולה והעמק' };
  const parsed = C.compileQuery(q, C.defaultState(), areas, props, ctx, []);
  return C.filter(props, C.applyPatch(C.defaultState(), parsed.patch), ctx).map(p => p.id).sort();
}
test('עמק יזרעאל הוא כל השוק, כולל עפולה עצמה', () => {
  assert.deepStrictEqual(emekHits('עמק יזרעאל'), ['e1', 'e2', 'e3', 'e4', 'e5']);
  assert.deepStrictEqual(emekHits('דירה בעמק יזרעאל'), ['e1', 'e2', 'e4']);
  assert.deepStrictEqual(emekHits('דירה ברובע יזרעאל'), ['e1'], 'השכונה לא נבלעת בשם האזור');
});
test('מבואות גלבוע הוא אזור התעשייה מבואות הגלבוע, לא אזור התעשייה של עפולה', () => {
  ['מבואות גלבוע', 'משרד במבואות גלבוע', 'אזור תעשייה מבואות גלבוע', 'משרד באזור התעשיה מבואות הגלבוע'].forEach(q => {
    assert.deepStrictEqual(emekHits(q), ['e5'], q);
  });
  assert.deepStrictEqual(emekHits('משרד באזור התעשייה'), ['e3']);
});
test('מילה מתוך כינוי של עיר אינה מילה מזהה: "דירה קרובה לפארק" נשארת בכל השוק', () => {
  // "פארק תעשיות מבואות גלבוע" הוא כינוי; "פארק" ו"תעשיות" לבדם אינם העיר
  assert.deepStrictEqual(emekHits('דירה קרובה לפארק'), ['e1', 'e2', 'e4']);
  assert.deepStrictEqual(emekHits('משרד בפארק תעשיות מבואות גלבוע'), ['e5']);
});

test('רם און בנכס ורם-און ביישובים הם אותו חבר בקבוצה', () => {
  const props = [P({ id: 'r1', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1, city: 'רם און' }),
    P({ id: 'r2', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1 }),
    P({ id: 'r3', deal_type: 'sale', property_type: 'דירה', rooms: 4, price: 1 })];
  const areas = C.deriveAreas(props, [], [{ name: 'עמק יזרעאל', aliases: [], member_names: ['עפולה', 'רם-און'] }]);
  const ctx = { areaIndex: areas.index, marketLabel: 'עפולה והעמק' };
  const parsed = C.compileQuery('דירה בעמק יזרעאל', C.defaultState(), areas, props, ctx, []);
  assert.strictEqual(C.filter(props, C.applyPatch(C.defaultState(), parsed.patch), ctx).length, 3);
});

/* 19.12.2026: "יבניאל" באתר של עפולה. הכינוי מהמסד (city_aliases_public) מזהה את העיר,
   והשורה "הבנתי" מקבלת קישור לאתר של השוק שלה. */
const YAVNEEL = () => [
  { name: 'יבנאל', market: { label: 'טבריה והכנרת', live: true, path: '/tiberias' }, here: false, main: false },
  { name: 'קצרין', market: { label: 'רמת הגולן', live: false, path: '/golan' }, here: false, main: false },
  { name: 'עפולה', market: { label: 'עפולה והעמק', live: true, path: '/' }, here: true, main: true },
];
test('יבניאל: כינוי העיר מזוהה כעיר משוק אחר, בשם הקנוני', () => {
  const places = YAVNEEL();
  assert.strictEqual(C.parse('בית ביבניאל', C.defaultState(), AREAS, places).place, null, 'בלי הכינויים - לא מזוהה');
  C.setPlaceAliases(places, [{ city: 'יבנאל', alias: 'יבניאל' }, { city: 'עיר אחרת', alias: 'משהו' }]);
  const res = C.parse('בית ביבניאל', C.defaultState(), AREAS, places);
  assert.strictEqual(res.place && res.place.name, 'יבנאל');
  assert.strictEqual(res.patch.area, 'text:יבנאל');
  assert.strictEqual(res.patch.type, 'house');
});
test('קישור לשוק של העיר: עם החיפוש כשיש נכסים, בלי העיר כשאין, ורק לשוק חי', () => {
  const [yav, katzrin, afula] = YAVNEEL();
  const st = C.applyPatch(C.defaultState(), { type: 'house', area: 'text:יבנאל' });
  const withHits = C.placeLink(yav, 3, st, AREAS, CTX);
  assert.ok(withHits.href.startsWith('/tiberias?'), withHits.href);
  assert.ok(withHits.href.includes('q=' + encodeURIComponent('יבנאל')), withHits.href);
  assert.ok(withHits.text.includes('טבריה והכנרת'));
  const empty = C.placeLink(yav, 0, st, AREAS, CTX);
  assert.ok(empty.href.startsWith('/tiberias?') && !empty.href.includes('q='), empty.href);
  assert.notStrictEqual(empty.text, withHits.text);
  assert.strictEqual(C.placeLink(katzrin, 0, st, AREAS, CTX), null, 'שוק שעוד לא חי');
  assert.strictEqual(C.placeLink(afula, 0, st, AREAS, CTX), null, 'העיר של השוק הזה');
});

console.log(passed + ' בדיקות עברו' + (process.exitCode ? ' - ויש כישלונות' : ''));
