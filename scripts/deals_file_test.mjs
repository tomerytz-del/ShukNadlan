// ייבוא עסקאות מקובץ Govmap (assets/crm-deals-file.js): פענוח והתאמה מול המאגר.
// הכשל כאן שקט: עסקה שנכנסת פעמיים, או דירה זהה שנעלמת. בלי רשת ובלי דפדפן.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
createRequire(import.meta.url)('../assets/crm-deals-file.js');
const { parse, classify, sendRows, looksForeign } = globalThis.DealsFile;

const row = (tat, date, price, sqm = 100, parts = null, gh = '17833-52') =>
  [...gh.split('-'), tat, date, price, sqm, null, null, null, 'דירה', 4, null, parts];
const old = (id, tat, date, price, sqm = 100, gh = '17833-52') => [id, ...gh.split('-'), tat, date, price, sqm];
const counts = c => [c.same.length, c.fix.length, c.unclear.length, c.fresh.length].join();

test('עסקה קיימת, גם בתת-חלקה אחרת וביום לידה, אינה חדשה', () => {
  assert.equal(counts(classify([row('9', '2026-09-02', 1500000)], [old('a', '4', '2026-09-01', 1500000)])), '1,0,0,0');
  assert.equal(counts(classify([row('4', '2026-09-03', 1500000)], [old('a', '4', '2026-09-01', 1500000)])), '0,0,0,1');
});
test('דירות זהות: כל עסקה קיימת סופגת שורה אחת', () => {
  const r = row('1', '2026-09-01', 1500000);
  assert.equal(counts(classify([r, r, r], [old('a', '1', '2026-09-01', 1500000), old('b', '2', '2026-09-01', 1500000)])), '2,0,0,1');
});
test('מחיר מעוגל, חצי, וחלק ממכירה - תיקון ולא עסקה חדשה', () => {
  for (const [o, n, parts, why] of [[1786000, 1786978, null, 'rounded'], [980000, 1960000, null, 'half'],
    [284000, 569180, null, 'half'], [393750, 1575000, '393750,393750,787500', 'part']]) {
    const c = classify([row('1', '2026-09-01', n, 100, parts)], [old('a', '1', '2026-09-01', o)]);
    assert.equal(counts(c), '0,1,0,0', why);
    assert.equal(c.fix[0].why, why);
  }
});
test('הטעות של 29.12.2026: המחיר המעוגל שייך לתת-חלקה שלו, והשכנה היא עסקה חדשה', () => {
  const c = classify([row('244', '2026-09-03', 1518413, 104), row('15', '2026-09-03', 1489545, 104)], [old('a', '15', '2026-09-03', 1489000, 104)]);
  assert.equal(counts(c), '0,1,0,1');
  assert.equal(c.fix[0].price, 1489545);
  assert.equal(c.fresh[0].price, 1518413);
});
test('חלקים שאינם מסתכמים במחיר - לבדיקה, כמו שהמסד מכריע', () => {
  assert.equal(counts(classify([row('1', '2026-09-01', 1000000, 100, '400000,500000')], [old('a', '1', '2026-09-01', 400000)])), '0,0,1,0');
});
test('דירה זהה חדשה נשלחת אחרי זו שמחירה תוקן, אחרת היא נספגת בה', () => {
  const c = classify([row('2', '2026-09-01', 1786978), row('1', '2026-09-01', 1786978)], [old('a', '1', '2026-09-01', 1786000)]);
  assert.equal(counts(c), '0,1,0,1');
  assert.deepEqual(sendRows(c, c.fix).map(r => r[2]), ['1', '2']);
  assert.equal(sendRows(c, c.fix)[0].length, 12);
});
test('מחיר זהה קודם לתיקון, גם כשהשורה המעוגלת באה ראשונה', () => {
  const c = classify([row('1', '2026-09-01', 1500400), row('2', '2026-09-01', 1500000)], [old('a', '1', '2026-09-01', 1500000)]);
  assert.equal(counts(c), '1,0,0,1');
});
test('מחיר כפול בתת-חלקה אחרת - לבדיקה, לא תיקון', () => {
  assert.equal(counts(classify([row('2', '2026-06-24', 760000, 410)], [old('a', '1', '2026-06-24', 380000, 410)])), '0,0,1,0');
});
test('אותה תת-חלקה ואותו יום במחיר לא מוסבר - לבדיקה, לא נכתבת', () => {
  assert.equal(counts(classify([row('1', '2026-09-01', 1700000)], [old('a', '1', '2026-09-01', 1275000)])), '0,0,1,0');
});
test('שטח חסר: null מול null מתאים, null מול 0 לא', () => {
  assert.equal(counts(classify([row('1', '2026-09-01', 1, null)], [old('a', '1', '2026-09-01', 1, null)])), '1,0,0,0');
});
test('רשימה של יישוב אחר (מלאה - אומן)', () => {
  const rows = [row('1', '2026-09-01', 1650000, 500, null, '20734-79')];
  const ex = [old('a', '1', '2018-06-28', 400000, 90, '20785-24')];
  assert.equal(looksForeign(classify(rows, ex), rows, ex, ['20785']), true);
  assert.equal(looksForeign(classify(rows, []), rows, [], ['20785']), true);
  assert.equal(looksForeign(classify(rows, []), rows, [], ['20734']), false);
  assert.equal(looksForeign(classify(rows, []), rows, [], []), false);
});
test('קובץ חתוך, זר או חסר נדחה כולו', () => {
  const s = { name: 'עפולה', from: '2026-07-06', count: 1, rows: [row('1', '2026-09-01', 1)] };
  const f = o => JSON.stringify({ format: 'govmap-deals', version: 1, settlements: [s], ...o });
  assert.equal(parse(f()).settlements.length, 1);
  assert.ok(parse(f().slice(0, -5)).error);
  assert.ok(parse(f({ format: 'x' })).error);
  assert.ok(parse(f({ version: 2 })).error);
  assert.ok(parse(f({ settlements: [{ ...s, count: 2 }] })).error);
});
