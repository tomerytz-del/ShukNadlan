// planning_sheet_test.cjs — הליבה שקוראת "דף מידע תכנוני" (assets/planning-sheet-core.js).
//
//   node scripts/planning_sheet_test.cjs
//
// מקרי האמת הם שני דפים אמיתיים של עפולה, כפי שהופקו ב-7.12.2026:
//   - גוש 16658 חלקה 52 (משה שרת 2), זכויות מ-ג/5681 וקו בניין קדמי מ-ג/11425
//   - מגרש 104 בתוכנית עפ/מק/22/302 (העלייה 20), 21 חלקות במגרש אחד
// כל דף נשמר בצורה שבה הדפדפן קורא אותו (pdf.js), ולצדו אותו דף בצורה
// אחרת (הדבקה מהטלפון, pdftotext) שחייבת לתת בדיוק אותם מספרים.
//
// הקבצים נחתכו לפני "פרטי עורך המידע": שמות וטלפונים של עובדי הוועדה אינם
// נכנסים לריפו, והבדיקה האחרונה כאן מוודאת שגם אינם יוצאים מהמפענח.

'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

require(path.join(__dirname, '..', 'assets', 'planning-sheet-core.js'));
const PS = globalThis.PlanningSheet;
const FIX = path.join(__dirname, 'fixtures', 'planning_sheet');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { console.error('✗ ' + name + '\n  ' + e.message); process.exitCode = 1; }
}
const v = (rec, key) => [rec.rights[key] && rec.rights[key].value, rec.rights[key] && rec.rights[key].plan];

// ── דף אמת 1: גוש 16658 חלקה 52 ─────────────────────────────────────────────

const s52 = PS.parse(read('afula_16658_52.pdfjs.txt'));

test('16658/52: פרטי הקרקע', () => {
  assert.strictEqual(s52.ok, true);
  assert.strictEqual(s52.issued, '2026-12-07');
  assert.deepStrictEqual(s52.land, {
    plan: 'ג/11425', lot: '16658/52',
    zoning: 'אזור מגורים ג משולב במסחר/משרדים עם חזית מסחרית',
    lotArea: 308.48, gush: 16658, parcels: [52],
    address: 'הנשיא וייצמן 32, משה שרת 2',
  });
});

test('16658/52: הזכויות והתוכנית שכל אחת באה ממנה', () => {
  assert.deepStrictEqual(v(s52, 'main_above'), [180, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'main_total'), [180, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'service_above'), [120, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'service_total'), [120, 'ג/5681']);
  // "סה"כ שטחי בניה" הוא השדה היחיד בדף הזה שהתוכנית שלו בשורה שמעליו.
  assert.deepStrictEqual(v(s52, 'total'), [300, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'coverage'), [75, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'units_per_dunam'), [10, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'setback_front'), [3, 'ג/11425']);
  assert.deepStrictEqual(v(s52, 'setback_side'), [0, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'setback_rear'), [6, 'ג/5681']);
  assert.deepStrictEqual(v(s52, 'floors'), [4, 'ג/5681']);
  assert.deepStrictEqual(s52.flags, []);
  assert.deepStrictEqual(s52.missing, []);
});

test('16658/52: גובה מופיע פעמיים, והערך בא מהשורה שיש בה מספר', () => {
  // "גובה מבנה מתוכנית: ג/11425" ריקה; "גובה מבנה מתוכנית: ג/5681" ואחריה "18 מטר".
  assert.deepStrictEqual(v(s52, 'height'), [18, 'ג/5681']);
});

test('16658/52: קו בניין 0 הוא ערך, לא "חסר"', () => {
  assert.strictEqual(s52.rights.setback_side.value, 0);
});

test('16658/52: שדה בלי מספר נשמר כטקסט ואינו ערך', () => {
  assert.strictEqual(s52.rights.service_below.value, null);
  assert.ok(/חניה תת קרקעית/.test(s52.rights.service_below.text));
  assert.ok(/כמסומן/.test(s52.rights.setback_front.note));
});

test('16658/52: קו בניין "כמסומן בתשריט" מסומן לאימות, והאחרים לא', () => {
  // הדף כותב 3 מ' קדמי מ-ג/11425 ומפנה לתשריט. בשטח הקו יכול להיות אחר.
  assert.strictEqual(s52.rights.setback_front.perTashrit, true);
  assert.strictEqual(s52.rights.setback_rear.perTashrit, undefined);
  assert.strictEqual(s52.rights.setback_side.perTashrit, undefined);
});

test('16658/52: 11 תוכניות, כולל מספר שנשבר לשתי שורות ותאריך שירד שורה', () => {
  assert.strictEqual(s52.plans.length, 11);
  const by = Object.fromEntries(s52.plans.map((p) => [p.plan, p]));
  assert.deepStrictEqual(by['עפ/מק/6/5681'], { plan: 'עפ/מק/6/5681', status: 'בתוקף', date: '2011-02-09' });
  assert.deepStrictEqual(by['עפ/מק/2/5681'], { plan: 'עפ/מק/2/5681', status: 'בתוקף', date: '2002-10-31' });
  assert.strictEqual(by['ג/554'].date, '1964-05-14');
  assert.strictEqual(by['ג/מש/42/1'].date, '1942-03-23');
  assert.strictEqual(by['215-0898114'].date, '2025-07-15');
  assert.deepStrictEqual(s52.deposited, []);
  assert.deepStrictEqual(s52.comprehensive, ['215-0898114']);
});

// ── דף אמת 2: מגרש 104, עפ/מק/22/302 ────────────────────────────────────────

const s104 = PS.parse(read('afula_lot104.pdfjs.txt'));

test('מגרש 104: מגרש אחד, 21 חלקות', () => {
  assert.strictEqual(s104.land.plan, 'עפ/מק/22/302');
  assert.strictEqual(s104.land.lot, '104');
  assert.strictEqual(s104.land.lotArea, 11211.34);
  assert.strictEqual(s104.land.gush, 16663);
  assert.strictEqual(s104.land.parcels.length, 21);
  // הרשימה נשברת בדף לשתי שורות, ותווית העמודה נוחתת ביניהן.
  assert.ok([107, 123, 124, 125, 203].every((p) => s104.land.parcels.includes(p)));
  assert.ok(!s104.land.parcels.includes(113));
});

test('מגרש 104: הזכויות', () => {
  const P = 'עפ/מק/22/302';
  assert.deepStrictEqual(v(s104, 'min_lot'), [600, P]);
  assert.deepStrictEqual(v(s104, 'main_above'), [131, P]);
  assert.deepStrictEqual(v(s104, 'service_above'), [60, P]);
  assert.deepStrictEqual(v(s104, 'total'), [191, P]);
  assert.deepStrictEqual(v(s104, 'coverage'), [40, P]);
  assert.deepStrictEqual(v(s104, 'units_per_dunam'), [10, P]);
  assert.deepStrictEqual(v(s104, 'setback_front'), [5, P]);
  assert.deepStrictEqual(v(s104, 'setback_rear'), [6, P]);
  assert.deepStrictEqual(v(s104, 'setback_side_right'), [4, P]);
  assert.deepStrictEqual(v(s104, 'setback_side_left'), [4, P]);
  assert.deepStrictEqual(v(s104, 'height'), [18, P]);
  assert.deepStrictEqual(s104.flags, []);
  assert.deepStrictEqual(s104.missing, []);
});

test('מגרש 104: "ע+4" הוא טקסט, לא 4 קומות', () => {
  assert.strictEqual(s104.rights.floors_above.value, null);
  assert.strictEqual(s104.rights.floors_above.text, 'ע+4');
});

test('מגרש 104: תוכנית שנשברה לשתי שורות, ותוכנית חדשה בלי הוראות', () => {
  const plans = s104.plans.map((p) => p.plan);
  assert.strictEqual(plans.length, 8);
  assert.ok(plans.includes('עפ/מק/22/302'));
  assert.ok(plans.includes('215-1310812'));
});

// ── אותו דף בצורה אחרת נותן אותם מספרים ────────────────────────────────────

function sameNumbers(a, b) {
  assert.strictEqual(b.ok, true);
  assert.deepStrictEqual(Object.keys(b.rights).sort(), Object.keys(a.rights).sort());
  for (const k of Object.keys(a.rights)) assert.deepStrictEqual(v(b, k), v(a, k), k);
  assert.deepStrictEqual(b.land, a.land);
  assert.deepStrictEqual(b.plans, a.plans);
  assert.deepStrictEqual(b.comprehensive, a.comprehensive);
  assert.deepStrictEqual(b.flags, a.flags);
  assert.deepStrictEqual(b.missing, a.missing);
}

test('הדבקה מהטלפון (ג5681/, כותרת עמוד בסוף שורה) = pdf.js', () => {
  sameNumbers(s52, PS.parse(read('afula_16658_52.pasted.txt')));
});

test('pdftotext (תווית, ערך ותוכנית בשלוש שורות) = pdf.js', () => {
  const t = PS.parse(read('afula_lot104.pdftotext.txt'));
  sameNumbers(s104, t);
  assert.strictEqual(t.rights.floors_above.text, 'ע+4');
});

test('מספר תוכנית בכל הכתיבים', () => {
  assert.strictEqual(PS.normPlan('ג/ 5681'), 'ג/5681');
  assert.strictEqual(PS.normPlan('ג5681/'), 'ג/5681');
  assert.strictEqual(PS.normPlan('ג,11425/'), 'ג/11425');
  assert.strictEqual(PS.normPlan('עפ/מק22/302/'), 'עפ/מק/22/302');
  assert.strictEqual(PS.normPlan('עפ/מק/ 22/302'), 'עפ/מק/22/302');
  assert.strictEqual(PS.normPlan('ג/מש42/1/'), 'ג/מש/42/1');
  assert.strictEqual(PS.normPlan('215-0898114'), '215-0898114');
  assert.strictEqual(PS.normPlan('בתוקף'), null);
});

// ── מה שאינו דף, ומה שהדף אינו אומר ────────────────────────────────────────

const HEAD = 'דף מידע תכנוני\nפרטי הקרקע\nתוכנית ג/ 1 , מגרש 7 , יעוד קרקע - מגורים א, שטח מחושב - 500 מ"ר\n' +
  'גוש 100 חלקה 7\nכתובת הרצל 1\nתוכניות מאושרות\nג/ 1 בתוקף 01/01/2000\nתוכניות מופקדות\n- אין מידע -\n' +
  'זכויות בנייה ותכליות\n';
const PAD = '\n' + 'הוראות כלליות של התוכנית שאינן זכויות בנייה. '.repeat(8);
const sheet = (rights) => PS.parse(HEAD + rights + PAD);

test('טקסט ריק או קצר: no_text', () => {
  assert.deepStrictEqual(PS.parse(''), { ok: false, reason: 'no_text' });
  assert.deepStrictEqual(PS.parse(null), { ok: false, reason: 'no_text' });
  assert.deepStrictEqual(PS.parse('דף מידע תכנוני'), { ok: false, reason: 'no_text' });
});

test('מסמך אחר (נסח, חוזה): not_sheet', () => {
  const other = 'נסח רישום מקרקעין. גוש 16658 חלקה 52. תכסית - 75 % מתוכנית: ג/ 5681. '.repeat(10);
  assert.deepStrictEqual(PS.parse(other), { ok: false, reason: 'not_sheet' });
});

test('שדה שאינו בדף חוזר חסר, ואינו מושלם', () => {
  const r = sheet('תכסית - 40 % מתוכנית: ג/ 1');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.rights.coverage.value, 40);
  assert.strictEqual(r.rights.total, undefined);
  assert.deepStrictEqual(r.missing, ['total', 'units_per_dunam', 'height']);
});

test('מספר בלי היחידה של השדה אינו ערך', () => {
  const r = sheet('תכסית - 40 מתוכנית: ג/ 1\nגובה מבנה - 18 % מתוכנית: ג/ 1');
  assert.strictEqual(r.rights.coverage, undefined);
  assert.strictEqual(r.rights.height.value, null);
});

test('משפט בגוף התוכנית שמתחיל במילות התווית אינו שדה', () => {
  const r = sheet('הוראות מתוכנית: ג/ 1\nתכסית הבניין לא תעלה על 50 % משטח המגרש.\nגובה מבנה ימדד ממפלס 18 מ\' מעל הכביש.');
  assert.strictEqual(r.rights.coverage, undefined);
  assert.strictEqual(r.rights.height, undefined);
});

test('אותו שדה משתי תוכניות עם מספרים שונים: לא בוחרים', () => {
  const r = sheet('תכסית - 40 % מתוכנית: ג/ 1\nתכסית - 55 % מתוכנית: ג/ 2');
  assert.deepStrictEqual(r.flags, ['conflict:coverage']);
  assert.strictEqual(r.rights.coverage.value, null);
  assert.deepStrictEqual(r.rights.coverage.options, [{ value: 40, plan: 'ג/1' }, { value: 55, plan: 'ג/2' }]);
  assert.ok(r.missing.includes('coverage'));
});

test('עיקרי ועוד שירות שאינם הסה"כ: דגל', () => {
  const r = sheet('שטחים למטרות עיקריות - על קרקעי - 100 % מתוכנית: ג/ 1\nשטחי שרות - על קרקעי - 30 % מתוכנית: ג/ 1\nסה"כ שטחי בניה - 150 % מתוכנית: ג/ 1');
  assert.deepStrictEqual(r.flags, ['sum_mismatch']);
});

test('טבלת תוכניות בעמודות הפוכות: לא קוראים, ולא מצמידים תאריך לתוכנית הלא נכונה', () => {
  const r = PS.parse(HEAD.replace('ג/ 1 בתוקף 01/01/2000', '01/01/2000 בתוקף ג/ 1\n02/02/2002 בתוקף ג/ 2') + PAD);
  assert.deepStrictEqual(r.plans, []);
  assert.deepStrictEqual(r.flags, ['plans_unread']);
});

test('תוכנית מופקדת נקראת', () => {
  const r = PS.parse(HEAD.replace('- אין מידע -', 'ג/ 999 בהפקדה 03/03/2026') + PAD);
  assert.deepStrictEqual(r.deposited, [{ plan: 'ג/999', status: 'בהפקדה', date: '2026-03-03' }]);
});

// ── מה שסקירת הקוד מצאה (7.12.2026) ─────────────────────────────────────────

test('16658/52: קו בניין צידי 0 נושא את ההערה שאחריו, וסימן שיש עוד הוראות', () => {
  // הדף כותב "0 מטר." ומיד אחריו שהקו חל רק על הקומה המסחרית. בלי זה הדף אומר 0 וזהו.
  assert.ok(/הנחיות בניה על קו בנין צדדי/.test(s52.rights.setback_side.note));
  assert.strictEqual(s52.rights.setback_side.more, true);
  assert.strictEqual(s52.rights.setback_rear.more, undefined);
});

test('"חלקה" ביחיד היא מספר אחד: מספר הבית שאחריה אינו חלקה', () => {
  const r = PS.parse(HEAD.replace('גוש 100 חלקה 7\nכתובת הרצל 1', 'גוש 100 חלקה 7\n308 הרצל') + PAD);
  assert.deepStrictEqual(r.land.parcels, [7]);
  assert.strictEqual(PS.matchesParcel(r, 100, 308), false);
});

test('שורה שרק פותחת במספר אינה הערך של התווית שמעליה', () => {
  const r = sheet('תכסית מתוכנית: ג/ 1\n40 % משטח הגג לחדרי יציאה לגג');
  assert.strictEqual(r.rights.coverage.value, null);
  // נשמר כטקסט לקריאה, ואינו נכנס לחישוב
  assert.ok(/משטח הגג/.test(r.rights.coverage.text));
  assert.strictEqual(PS.compute(r, { area: 500 }).coverage, null);
  // ושורה שהיא רק הערך כן
  assert.strictEqual(sheet('תכסית מתוכנית: ג/ 1\n%40').rights.coverage.value, 40);
});

test('סה"כ שיש עליו סתירה אינו מחושב מחדש מעיקרי ועוד שירות', () => {
  const r = sheet('שטחים למטרות עיקריות - על קרקעי - 180 % מתוכנית: ג/ 1\nשטחי שרות - על קרקעי - 120 % מתוכנית: ג/ 1\n' +
    'סה"כ שטחי בניה - 300 % מתוכנית: ג/ 1\nסה"כ שטחי בניה - 250 % מתוכנית: ג/ 2');
  assert.deepStrictEqual(r.flags, ['conflict:total']);
  const c = PS.compute(r, { area: 308, builtMain: 100, builtService: 50 });
  assert.strictEqual(c.allowed.total, null);
  assert.strictEqual(c.remaining.total, null);
  assert.strictEqual(c.allowed.main, 554.4);
});

test('בנוי כסה"כ בלבד (builtTotal): נשאר וחריגה מאותו חישוב; עיקרי ושירות קודמים לו', () => {
  const r = sheet('שטחים למטרות עיקריות - על קרקעי - 100 % מתוכנית: ג/ 1\nשטחי שרות - על קרקעי - 30 % מתוכנית: ג/ 1');
  assert.strictEqual(PS.compute(r, { area: 500, builtTotal: 140 }).remaining.total, 510);
  assert.strictEqual(PS.compute(r, { area: 500, builtTotal: 700 }).over, true);
  assert.strictEqual(PS.compute(r, { area: 500, builtTotal: 140, builtMain: 100, builtService: 50 }).built.total, 150);
  assert.strictEqual(PS.compute(r, { area: 500, builtTotal: '' }).remaining.total, null);
});

test('סה"כ שחסר בדף כן מושלם מעיקרי ועוד שירות', () => {
  const r = sheet('שטחים למטרות עיקריות - על קרקעי - 100 % מתוכנית: ג/ 1\nשטחי שרות - על קרקעי - 30 % מתוכנית: ג/ 1');
  assert.strictEqual(PS.compute(r, { area: 500 }).allowed.total, 650);
});

test('גרשיים עבריים בתווית וביחידה', () => {
  const r = sheet('סה״כ שטחי בניה - 300 % מתוכנית: ג/ 1\nמספר יחידות דיור לדונם - 10 יח״ד מתוכנית: ג/ 1\nגובה מבנה - 18 מ׳ מתוכנית: ג/ 1');
  assert.strictEqual(r.rights.total.value, 300);
  assert.strictEqual(r.rights.units_per_dunam.value, 10);
  assert.strictEqual(r.rights.height.value, 18);
});

test('תוכנית ששמה מילה ומספר ("תמ"א 38") אינה נבלעת בסטטוס של קודמתה', () => {
  const r = PS.parse(HEAD.replace('ג/ 1 בתוקף 01/01/2000', 'ג1151/ בתוקף 08/01/1971\nתמ"א 38 בתוקף 14/05/1964\nתמא/38/3(א) בתוקף 01/01/2010') + PAD);
  assert.deepStrictEqual(r.plans, [
    { plan: 'ג/1151', status: 'בתוקף', date: '1971-01-08' },
    { plan: 'תמ"א 38', status: 'בתוקף', date: '1964-05-14' },
    { plan: 'תמא/38/3(א)', status: 'בתוקף', date: '2010-01-01' },
  ]);
});

// ── שיוך לחלקה וחישוב ──────────────────────────────────────────────────────

test('הדף שייך לחלקה: גוש, ואחת מחלקות המגרש', () => {
  assert.strictEqual(PS.matchesParcel(s52, 16658, 52), true);
  assert.strictEqual(PS.matchesParcel(s52, '16658', '52'), true);
  assert.strictEqual(PS.matchesParcel(s52, 16658, 51), false);
  assert.strictEqual(PS.matchesParcel(s104, 16663, 123), true);
  assert.strictEqual(PS.matchesParcel(s104, 16663, 113), false);
  assert.strictEqual(PS.matchesParcel(s104, 16658, 123), false);
  assert.strictEqual(PS.matchesParcel({ ok: false }, 16658, 52), false);
});

test('חישוב: העלייה 20, חלקה של 614 מ"ר מתוך מגרש של 11,211', () => {
  const c = PS.compute(s104, { area: 614 });
  assert.deepStrictEqual(c.allowed, { main: 804.34, service: 368.4, total: 1172.74 });
  assert.strictEqual(c.coverage, 245.6);
  assert.strictEqual(c.units, 6);
  // בלי שטח בנוי אין "נשאר": ריק אינו אפס.
  assert.deepStrictEqual(c.remaining, { main: null, service: null, total: null });
  assert.strictEqual(c.over, false);
});

test('חישוב: כמה נשאר אחרי הבנוי', () => {
  const c = PS.compute(s104, { area: 614, builtMain: 300, builtService: '40' });
  assert.deepStrictEqual(c.built, { main: 300, service: 40, total: 340 });
  assert.deepStrictEqual(c.remaining, { main: 504.34, service: 328.4, total: 832.74 });
});

test('חישוב: רק עיקרי הוזן, ולכן אין "נשאר" כולל', () => {
  const c = PS.compute(s104, { area: 614, builtMain: 300, builtService: '' });
  assert.strictEqual(c.remaining.main, 504.34);
  assert.strictEqual(c.remaining.service, null);
  assert.strictEqual(c.remaining.total, null);
});

test('חישוב: בנוי מעל המותר מסומן חריגה', () => {
  const c = PS.compute(s52, { area: 308.48, builtMain: 700, builtService: 300 });
  assert.strictEqual(c.allowed.total, 925.44);
  assert.strictEqual(c.over, true);
  assert.strictEqual(c.remaining.total, -74.56);
});

test('חישוב: בלי שטח חלקה אין חישוב', () => {
  assert.strictEqual(PS.compute(s52, {}), null);
  assert.strictEqual(PS.compute(s52, { area: 0 }), null);
  assert.strictEqual(PS.compute({ ok: false }, { area: 300 }), null);
});

// ── תצוגה, שטח המגרש, והטקסט מ-pdf.js ───────────────────────────────────────

test('לכל שדה ב-FIELDS יש שם להצגה, ולהפך', () => {
  assert.deepStrictEqual(PS.LABELS.map((l) => l[0]).sort(), PS.FIELD_KEYS.slice().sort());
});

test('describe: ערך עם יחידה, טקסט, הפניה לתשריט ו"לא חולץ"', () => {
  const rows = Object.fromEntries(PS.describe(s52).map((r) => [r.key, r]));
  assert.strictEqual(rows.total.value, '300%');
  assert.deepStrictEqual(rows.total.notes, ['מתוכנית ג/5681']);
  assert.strictEqual(rows.setback_front.perTashrit, true);
  assert.ok(rows.setback_front.notes.includes('הדף מפנה לתשריט - הערך בפועל לפי התשריט'));
  assert.strictEqual(rows.service_below.isText, true);
  const floors = PS.describe(s104).find((r) => r.key === 'floors_above');
  assert.strictEqual(floors.value, 'ע+4');
  const none = PS.describe(sheet('תכסית - 40 % מתוכנית: ג/ 1'));
  assert.strictEqual(none.find((r) => r.key === 'height').value, null);
  assert.ok(!none.some((r) => r.key === 'min_lot'));
});

test('רשומה שחזרה מהמסד (בלי ok) מחושבת ומותאמת לחלקה', () => {
  const stored = JSON.parse(JSON.stringify(s52)); delete stored.ok;
  assert.strictEqual(PS.compute(stored, { area: 308.48 }).allowed.total, 925.44);
  assert.ok(PS.matchesParcel(stored, '16658', '52'));
  assert.strictEqual(PS.describe(stored).length, PS.describe(s52).length);
});

test('שטח המגרש: מהדף כשהוא חלקה אחת, אחרת השטח הרשום', () => {
  assert.deepStrictEqual(PS.lotArea(s52, 308), { area: 308.48, from: 'sheet' });
  assert.deepStrictEqual(PS.lotArea(s104, 540), { area: 540, from: 'registered' });
  assert.deepStrictEqual(PS.lotArea(s104, null), { area: 11211.34, from: 'sheet' });
  assert.deepStrictEqual(PS.lotArea({ land: { parcels: [1] } }, 0), { area: null, from: null });
});

test('textFromItems: שורה לפי גובה, מימין לשמאל, ועמודים מופרדים', () => {
  const it = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const text = PS.textFromItems([
    [it('75 %', 300, 700.4), it('תכסית -', 400, 699.5), it(' ', 350, 700), it('פרטי הקרקע', 400, 760)],
    [it('עמוד שני', 400, 800)],
  ]);
  assert.strictEqual(text, 'פרטי הקרקע\nתכסית - 75 %\n\f\nעמוד שני');
  // אותה שורה משני צדי גבול של עיגול (700.4 / 700.6), ושורה צמודה מתחת
  assert.strictEqual(PS.textFromItems([[it('18 מ\'', 300, 700.4), it('גובה מבנה -', 400, 700.6), it('הערה', 400, 690)]]),
    'גובה מבנה - 18 מ\'\nהערה');
});

// ── פרטיות ─────────────────────────────────────────────────────────────────

test('שמות וטלפונים של עובדי הוועדה אינם יוצאים מהמפענח', () => {
  const tail = '\nהערות\nפרטי עורך המידע\nתפקיד: ראש מדור\nשם: פלוני אלמוני\nטלפון: 04-0000000\n' +
    'פרטי מאשר המידע\nשם: פלונית – מהנדסת הוועדה\nטלפון: 04-1111111\nתכסית - 99 % מתוכנית: ג/ 9';
  const out = JSON.stringify(PS.parse(read('afula_16658_52.pdfjs.txt') + tail));
  assert.ok(!/פלוני|04-0000000|04-1111111|מהנדסת/.test(out));
  // ומה שאחרי הבלוק הזה אינו נקרא בכלל, גם אם הוא נראה כמו שורת זכויות.
  assert.ok(!/"value":99/.test(out));
});

test('קובצי הבדיקה עצמם נחתכו לפני פרטי העובדים', () => {
  for (const f of fs.readdirSync(FIX)) {
    const t = read(f);
    assert.ok(!/פרטי עורך המידע|פרטי מאשר המידע|טלפון\s*:/.test(t), f);
  }
});

if (process.exitCode) console.error('\nנכשל');
else console.log('✓ ' + passed + ' בדיקות עברו');
