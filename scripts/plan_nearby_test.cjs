/* ============================================================================
   "תוכניות בסביבה" בדף הבדיקה - הבחירה מתוך התשובה של XPlan (‏assets/plan-nearby.js)

       node scripts/plan_nearby_test.cjs

   ‏docs/govmap.md, "תוכניות בסביבה".
   ========================================================================== */
'use strict';
require('../assets/plan-nearby.js');
const PN = globalThis.PlanNearby;

let fail = 0;
const ok = (name, cond) => { console.log((cond ? '✓ ' : '✗ ') + name); if (!cond) fail++; };

const NOW = Date.parse('2026-12-17');
const D = s => Date.parse(s);
const f = a => ({ attributes: Object.assign({ entity_subtype_desc: 'תכנית מתאר מקומית', pl_area_dunam: 1,
  pl_url: 'https://mavat.iplan.gov.il/SV4/1/2005293250/310' }, a) });
const FEATURES = [
  f({ pl_number: '215-1200526', pl_name: 'התחדשות עירונית במתחם ההדסים', internet_short_status: 'החלטה בדיון',
    station_desc: 'במילוי תנאים להפקדה', last_update_date: D('2026-09-02') }),
  f({ pl_number: '215-1624733', pl_name: 'הרחבת שצ"פ', internet_short_status: 'קיום תנאי סף',
    station_desc: 'בבדיקה תכנונית', last_update_date: D('2026-12-01') }),
  f({ pl_number: '215-1409358', pl_name: 'תוספת זכויות רחוב שרת', internet_short_status: 'פרסום אישור',
    station_desc: 'אישור', last_update_date: D('2025-11-10') }),
  f({ pl_number: '215-0245563', pl_name: 'ישנה', internet_short_status: 'פרסום אישור', station_desc: 'אישור',
    pl_date_8: D('2016-05-30'), last_update_date: D('2018-12-04') }),
  f({ pl_number: '215-1398314', pl_name: 'אושרה עם תאריך', internet_short_status: 'התכנית אושרה', station_desc: 'אישור',
    pl_date_8: D('2025-12-28'), last_update_date: D('2026-01-04') }),
  f({ pl_number: '215-0805697', pl_name: 'נסגרה', internet_short_status: 'סיום טיפול', station_desc: 'אישור',
    pl_date_8: D('2026-03-18') }),
  f({ pl_number: '215-0898114', pl_name: 'תכנית מתאר כוללנית עפולה', internet_short_status: 'התכנית אושרה',
    station_desc: 'אישור', entity_subtype_desc: 'תכנית כוללנית', pl_area_dunam: 29199, pl_date_8: D('2025-07-16') }),
  f({ pl_number: 'תמא/ 15/ ד', pl_name: 'שדה תעופה', internet_short_status: 'החלטה בדיון',
    station_desc: 'עריכת תכנית תמ"א', entity_subtype_desc: 'תכנית מתאר ארצית', pl_area_dunam: 112344 }),
  f({ pl_number: 'תתל/ 130', pl_name: 'חשמול', internet_short_status: 'התכנית אושרה', station_desc: 'אישור',
    entity_subtype_desc: 'תכנית תשתית לאומית', pl_area_dunam: 5440, pl_date_8: D('2026-07-18') }),
  f({ pl_number: '215-1111111', pl_name: 'חלה על החלקה', internet_short_status: 'פרסום הפקדה',
    station_desc: 'הפקדה להתנגדויות/השגות', last_update_date: D('2026-01-01') }),
  f({ pl_number: '215-2222222', pl_name: 'קישור זר', internet_short_status: 'פרסום הפקדה',
    station_desc: 'הפקדה', last_update_date: D('2026-02-01'), pl_url: 'https://evil.example/x' }),
];
const r = PN.pick(FEATURES, ['215-1111111'], NOW);
const nums = l => l.map(p => p.number);

ok('בתהליך, מהעדכון האחרון לראשון', JSON.stringify(nums(r.active)) === JSON.stringify(['215-1624733', '215-1200526', '215-2222222']));
ok('אושרו בשלוש השנים האחרונות, וישנה לא נכנסת', JSON.stringify(nums(r.approved)) === JSON.stringify(['215-1398314', '215-1409358']));
ok('סיום טיפול אינו מוצג', !nums(r.active.concat(r.approved)).includes('215-0805697'));
ok('כוללנית, ארצית ותשתית לאומית (עיר או אזור שלם) אינן "בסביבה"',
  !nums(r.active.concat(r.approved)).some(n => /0898114|תמא|תתל/.test(n)));
ok('תוכנית שכבר חלה על החלקה לא חוזרת', !nums(r.active).includes('215-1111111'));
ok('קישור רק למבא"ת', r.active.find(p => p.number === '215-2222222').url === null &&
  /^https:\/\/mavat\.iplan\.gov\.il\//.test(r.active[0].url));
ok('תאריך אישור מסומן כאישור, ואחרת כעדכון', r.approved[0].dated === 'approval' && r.approved[1].dated === 'update' &&
  r.active[0].dated === 'update');
ok('אותה תוכנית ברווחים שונים היא אחת', PN.pick([FEATURES[0], f(Object.assign({}, FEATURES[0].attributes,
  { pl_number: '215- 1200526' }))], [], NOW).active.length === 1);
const many = Array.from({ length: 9 }, (_, i) => f({ pl_number: '215-90' + i, internet_short_status: 'פרסום הפקדה',
  station_desc: 'הפקדה', last_update_date: D('2026-01-01') + i }));
const capped = PN.pick(many, [], NOW);
ok('עד שש בכל קבוצה, והשאר נספרות', capped.active.length === 6 && capped.more === 3);
ok('בלי מקף ארוך בטקסט שמגיע מ-XPlan', PN.pick([f({ pl_number: '215-1', pl_name: 'א — ב', internet_short_status: 'פרסום הפקדה',
  station_desc: 'הפקדה', last_update_date: NOW })], [], NOW).active[0].name === 'א - ב');
ok('תשובה ריקה או חסרה', PN.pick(null, null, NOW).active.length === 0 && PN.pick([{}], [], NOW).approved.length === 0);

if (fail) { console.log(fail + ' נכשלו'); process.exit(1); }
