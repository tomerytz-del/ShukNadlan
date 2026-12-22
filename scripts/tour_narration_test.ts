// הקריינות של חבילת הסיורים (narrationText ב-_shared/tour-narration.ts).
//   node --experimental-strip-types scripts/tour_narration_test.ts
import assert from "node:assert/strict";
import { narrationText, type NarrShot } from "../supabase/functions/_shared/tour-narration.ts";

const o = (w = 0) => ({ w, d: 1, s: 0 });
const S = (id: string, order: number, x: Partial<NarrShot> = {}): NarrShot =>
  ({ id, room: id + "1", area: 11, order, links: [], openings: o(), fx: [], space: order, ...x });
const link = (...to: string[]) => to.map((t) => ({ to, x: 0, y: 0, yaw: 0 })).map((l, i) => ({ ...l, to: to[i] }));

const shots: NarrShot[] = [
  S("living", 0, { area: 35, openings: o(1), fx: ["sofa", "table", "chair", "tv"], links: link("kitchen", "balcony", "hall") }),
  S("balcony", 1, { area: 30, openings: { w: 2, d: 0, s: 1 }, fx: ["lounger", "ochair"], links: link("living") }),
  S("kitchen", 2, { area: 14, openings: o(2), fx: ["kitchen", "island"], links: link("living") }),
  S("hall", 3, { area: null, space: 100, links: link("living", "wc", "bath") }),
  S("wc", 4, { area: 1.7, fx: ["toilet", "sink"], links: link("hall") }),
  S("bath", 5, { area: 5, fx: ["tub", "sink"], links: link("hall") }),
  S("wing", 6, { area: null, space: 100, links: link("bed1", "bed2", "hall") }),
  S("bed1", 7, { openings: o(1), fx: ["bed2"], links: link("wing") }),
  S("bed2", 8, { openings: o(1), fx: ["bed1", "desk"], links: link("wing") }),
  S("room", 9, { title: "ח.הלבשה", area: 6, links: link("bed1") }),
  S("room_2", 10, { title: "מחסן", area: 3, links: link("hall") }),
  S("mamad", 11, { title: 'ממ"ד', openings: o(1), links: link("hall") }),
];
const t = (id: string) => narrationText(shots.find((s) => s.id === id)!, shots);

// הראשונה: פתיחה, והסתייגות פעם אחת בלבד בכל הסיור
assert.match(t("living"), /^ברוכים הבאים/);
assert.match(t("living"), /ההדמיה להמחשה בלבד\.$/);
assert.equal(shots.filter((s) => /להמחשה/.test(narrationText(s, shots))).length, 1);
assert.match(t("living"), /בשטח של 35 מטרים רבועים, עם חלון אחד/);
assert.match(t("living"), /מכאן ממשיכים למטבח, למרפסת ולמסדרון\./);
// ריהוט הוא "יש מקום ל", ומה שבנוי "יש כאן"
assert.match(t("living"), /יש מקום לפינת ישיבה ולפינת אוכל/);
assert.match(t("kitchen"), /יש כאן אי מטבח/);
assert.match(t("bath"), /יש כאן אמבטיה/);
// בלי מין דקדוקי ובלי מספר בספרה לפני "חלונות"
assert.match(t("balcony"), /^אנחנו במרפסת, בשטח של 30 מטרים רבועים\./);
assert.doesNotMatch(t("balcony"), /חלון/); // החלונות שבגבול המרפסת הם של הדירה
assert.match(t("kitchen"), /עם שני חלונות/);
// שטח קטן או חסר אינו נאמר
assert.doesNotMatch(t("wc"), /שטח/);
assert.doesNotMatch(t("hall"), /שטח/);
// נקודה שנייה באותו חלל אינה חוזרת על השטח, ואינה אומרת לאן ממשיכים בתוכו
assert.equal(t("wing"), "אנחנו באגף השינה. מכאן ממשיכים לחדרי השינה.");
// שם מהתוכנית לחלל כללי, אבל לא קיצור; ממ"ד נקרא בשם המלא
assert.match(t("room"), /^אנחנו בחדר,/);
assert.match(t("room_2"), /^אנחנו במחסן\./);
assert.match(t("mamad"), /^אנחנו בחדר הממוגן/);
// אין גרשיים, ספרה בודדת לפני מילה או "מ\"ר" בשום טקסט (נקראים לא נכון בקול)
for (const s of shots) {
  const x = narrationText(s, shots);
  assert.doesNotMatch(x, /["׳״]|מ"ר|\b\d חלונות/, x);
  assert.ok(x.length < 300, x);
}
console.log("✓ tour narration");
