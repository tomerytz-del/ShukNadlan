// בדיקת מתכנן הצילומים של חבילת הסיורים (supabase/functions/_shared/tour-shots.ts).
// קוד טהור, רץ ב-node:  node --experimental-strip-types scripts/tour_shots_test.ts
//
// הקו שמולו בודקים הוא הפיילוט של דירה 19 (אדמונית 5, עפולה, 10-12.12.2026): נקודות הצילום,
// כיווני הפתיחה והתגיות שנבחרו ביד, על אותו מודל (scripts/fixtures/tour_shots_apt19.json).
// היעד בתוכנית העבודה: 30 ס"מ ו-10 מעלות. החללים שבהם הבחירה הידנית לא נגזרת מכלל (המרפסת,
// המסדרון, הממ"ד, וכיוון הפתיחה של חללים פתוחים) מסומנים כאן במפורש, עם הסטייה שנמדדה כתקרה,
// כדי ששינוי בכללים שמרחיק אותם עוד ייתפס.
import assert from "node:assert/strict";
import fs from "node:fs";
import { planShots, roomKind, yawTo } from "../supabase/functions/_shared/tour-shots.ts";
import { doorWindows, promptFor, railWindows, roomNotes, roomOf, viewChecked } from "../supabase/functions/_shared/pano-upgrade.ts";
import type { PlanModel } from "../supabase/functions/_shared/plan-model.ts";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (e) { console.error(`✗ ${name}`); throw e; }
}
const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

// ---------------------------------------------------------------- דירה 19 מול הפיילוט
const apt = JSON.parse(fs.readFileSync(new URL("./fixtures/tour_shots_apt19.json", import.meta.url), "utf8"));
const plan = planShots(apt.model as PlanModel, apt.settings);
const byId = new Map(plan.shots.map((s) => [s.id, s]));

// [x, y, yaw, area] כפי שנבחרו בפיילוט (property_virtual_tours.scenes, ונקודות הצילום מהסקריפט)
const PILOT: Record<string, [number, number, number, number | null]> = {
  living: [450, 600, 0, 30], kitchen: [1010, 620, 45, 14], balcony: [560, 230, 59, 30], hall: [650, 995, 0, null],
  mamad: [985, 1060, 136, 11], wc: [819, 1104, -172, 1.7], bath: [682, 1277, 166, 5], laundry: [871, 1277, 95, 3.6],
  service: [1080, 1270, 85, 3.1], wing: [422, 1430, -163, null], bed1: [530, 1570, 152, 11], bed2: [860, 1475, 109, 10],
  master: [512, 1950, 120, 18], mbath: [332, 2162, -155, 5.4],
};
// התגיות של הפיילוט: מאיזה חלל, לאיזה, ב-yaw
const PILOT_TAGS: [string, string, number][] = [
  ["living", "kitchen", 88], ["living", "hall", -150], ["living", "balcony", -25], ["balcony", "living", -121],
  ["kitchen", "living", -88], ["hall", "living", -63], ["hall", "mamad", 89], ["hall", "wc", 108], ["hall", "bath", 180],
  ["hall", "wing", -100], ["wc", "hall", 8], ["bath", "hall", -14], ["bath", "laundry", 86], ["laundry", "bath", -85],
  ["laundry", "service", 92], ["service", "laundry", -95], ["mamad", "hall", -44], ["wing", "hall", 17], ["wing", "bed1", 135],
  ["wing", "bed2", 94], ["wing", "master", -171], ["bed1", "wing", -28], ["bed2", "wing", -71], ["master", "wing", -60],
  ["master", "mbath", -125], ["mbath", "master", 25],
];
// הסטייה שנמדדה במקומות שבהם הפיילוט בחר ביד (ס"מ / מעלות). תקרה, לא יעד
const POINT_CEIL: Record<string, number> = { balcony: 70, hall: 95, mamad: 100 };
const YAW_CEIL: Record<string, number> = { living: 25, kitchen: 40, hall: 105, wing: 40, mamad: 70 };
const TAG_CEIL: Record<string, number> = {
  "living>kitchen": 15, "living>hall": 40, "kitchen>living": 15, "hall>living": 20, "hall>wc": 20, "hall>bath": 35,
  "wing>hall": 40, "mamad>hall": 70,
};

test("דירה 19: אותם 14 חללים כמו בפיילוט, וכולם מחוברים", () => {
  assert.deepEqual(plan.shots.map((s) => s.id).sort(), Object.keys(PILOT).sort());
  assert.deepEqual(plan.unreached, []);
  assert.equal(plan.shots[0].id, "living");
});

test("דירה 19: אותן תגיות מעבר כמו בפיילוט", () => {
  const got = plan.shots.flatMap((s) => s.links.map((l) => `${s.id}>${l.to}`)).sort();
  assert.deepEqual(got, PILOT_TAGS.map(([a, b]) => `${a}>${b}`).sort());
});

test("דירה 19: נקודות הצילום עד 30 ס\"מ מהפיילוט (חוץ משלוש שנבחרו ביד)", () => {
  const scale = apt.settings.scale;
  for (const [id, [x, y]] of Object.entries(PILOT)) {
    const s = byId.get(id)!, cm = Math.hypot(s.x - x, s.y - y) * scale;
    assert.ok(cm <= (POINT_CEIL[id] ?? 30), `${id}: ${Math.round(cm)} ס"מ מהפיילוט`);
  }
});

test("דירה 19: כיוון הפתיחה עד 10° מהפיילוט בחדרים שנכנסים אליהם בדלת", () => {
  for (const [id, [, , yaw]] of Object.entries(PILOT)) {
    const d = angle(byId.get(id)!.yaw, yaw);
    assert.ok(d <= (YAW_CEIL[id] ?? 10), `${id}: ${d}° מהפיילוט`);
  }
});

test("דירה 19: תגיות עד 10° מהפיילוט, חוץ מאלה שתלויות בנקודה שנבחרה ביד", () => {
  for (const [a, b, yaw] of PILOT_TAGS) {
    const l = byId.get(a)!.links.find((t) => t.to === b)!;
    const d = angle(l.yaw, yaw);
    assert.ok(d <= (TAG_CEIL[`${a}>${b}`] ?? 10), `${a}>${b}: ${d}°`);
  }
});

test("דירה 19: שטח לכרטיס כמו בפיילוט, חוץ מהסלון שכולל עכשיו גם את הכניסה", () => {
  for (const [id, [, , , area]] of Object.entries(PILOT)) {
    if (id === "living") continue;
    assert.equal(byId.get(id)!.area, area, id);
  }
  assert.equal(byId.get("living")!.area, 35);
});

test("דירה 19: שמות החללים", () => {
  assert.equal(byId.get("wing")!.title, "אגף השינה");
  assert.equal(byId.get("mbath")!.title, "מקלחת הורים");
  assert.equal(byId.get("wc")!.title, "שירותי אורחים");
  assert.equal(byId.get("service")!.title, "מרפסת שירות");
});

// ---------------------------------------------------------------- כללים על מודלים קטנים
test("yawTo: צפון 0, מזרח 90, דרום 180, מערב -90", () => {
  assert.equal(yawTo(0, 0, 0, -10), 0);
  assert.equal(yawTo(0, 0, 10, 0), 90);
  assert.equal(yawTo(0, 0, 0, 10), 180);
  assert.equal(yawTo(0, 0, -10, 0), -90);
});

test("roomKind: מרפסת שירות אינה מרפסת, ב.ש הם שירותים", () => {
  assert.equal(roomKind("מ.כביסה"), "service");
  assert.equal(roomKind("מרפסת"), "balcony");
  assert.equal(roomKind("ב.ש"), "wc");
  assert.equal(roomKind("ח.שינה הורים"), "master");
  assert.equal(roomKind("חדר"), "bedroom");
  // "חדר שירות" הוא חדר כביסה: כחדר שינה השדרוג הוסיף לו מיטה (21.12.2026)
  assert.equal(roomKind("חדר שירות"), "laundry");
  assert.equal(roomKind("חדר שירותים"), "wc");
  assert.equal(roomKind("חדר שירותי אורחים"), "wc");
});

// סלון 0-600 על 0-400, וחדר שינה 600-900 מתחתיו מימין; דלת בקיר ביניהם
const small = (extra: Partial<PlanModel> = {}): PlanModel => ({
  imgW: 1000, imgH: 800, solids: [], labels: [], lamps: [], furniture: [],
  rooms: [
    { id: "living1", name: "סלון", f: "tile", r: [[0, 0, 600, 400]] },
    { id: "bedroom1", name: "חדר", f: "wood", r: [[600, 0, 900, 400]] },
  ],
  walls: [
    { v: 600, a: 0, b: 400, t: "int", o: [["d", 150, 230]] },
    { h: 0, a: 0, b: 900, t: "ext", o: [["s", 100, 500]] },
  ],
  ...extra,
});

test("דלת בין שני חדרים: תגית על הדלת בשני הכיוונים, וכיוון הפתיחה מהדלת פנימה", () => {
  const p = planShots(small(), { scale: 1 });
  const [l, b] = p.shots;
  assert.equal(l.id, "living");
  assert.equal(b.id, "bed1");
  assert.deepEqual([l.links[0].x, l.links[0].y], [600, 190]);
  assert.equal(b.links[0].to, "living");
  assert.equal(b.yaw, yawTo(600, 190, b.x, b.y));
  assert.equal(l.yaw, 0, "החלל הראשון פונה אל ההזזה הרחבה");
});

test("קיר מלא בלי פתח: אין מעבר, והחדר מדווח כמנותק", () => {
  const m = small({ walls: [{ v: 600, a: 0, b: 400, t: "int" }] });
  const p = planShots(m, { scale: 1 });
  assert.equal(p.shots.length, 0);
  assert.deepEqual(p.unreached.sort(), ["חדר", "סלון"]);
});

test("בלי קיר בגבול: מעבר פתוח באמצע הקטע", () => {
  const m = small({ walls: [], rooms: [
    { id: "living1", name: "סלון", f: "tile", r: [[0, 0, 600, 400]] },
    { id: "kitchen1", name: "מטבח", f: "tile", r: [[600, 0, 900, 400]] },
  ] });
  const p = planShots(m, { scale: 1 });
  const k = p.shots.find((s) => s.id === "kitchen")!;
  assert.deepEqual([k.links[0].x, k.links[0].y], [600, 200]);
});

test("נקודה בתוך אסלה זזה לנקודה הפנויה הקרובה, 35 ס\"מ מהקיר; שולחן נמוך במרכז פינה אינו מכשול", () => {
  // החדר 600-900 x 0-400, ומרכזו (750, 200). אסלה שם: המצלמה עמדה עליה בפנטהאוז ב-my city (21.12.2026)
  const m = small({ rooms: [
    { id: "living1", name: "סלון", f: "tile", r: [[0, 0, 600, 400]] },
    { id: "bath1", name: "ח.רחצה", f: "wet", r: [[600, 0, 900, 400]] },
  ], furniture: [["toilet", 750, 200, 0], ["coffeeR", 300, 200, 0]] });
  const shots = planShots(m, { scale: 1 }).shots;
  const b = shots.find((s) => s.id === "bath")!, l = shots.find((s) => s.id === "living")!;
  assert.ok(Math.abs(b.x - 750) > 20 + 25 || Math.abs(b.y - 200) > 30 + 25, `${b.x},${b.y}`);
  assert.ok(b.x >= 635 && b.x <= 865 && b.y >= 35 && b.y <= 365);
  assert.deepEqual([l.x, l.y], [300, 200]);
  assert.deepEqual(b.fx, ["toilet"]);
  assert.deepEqual(l.fx, ["coffeeR"]);
});

test("נקודה על מיטה זזה 70 ס\"מ פנימה מהדלת ו-35 לצד מרכז החדר", () => {
  const m = small({ furniture: [["bed2", 750, 200, 0]] });
  const b = planShots(m, { scale: 1 }).shots.find((s) => s.id === "bed1")!;
  assert.deepEqual([b.x, b.y], [670, 200], "הדלת ב-190 ומרכז החדר ב-200: הצעד לצד הוא 10, לא 35");
});

test("שני חדרים באותו שם עם קיר ביניהם הם שני חללים, ושטח לכל אחד", () => {
  const m = small({
    rooms: [
      { id: "living1", name: "סלון", f: "tile", r: [[0, 0, 600, 400]] },
      { id: "bedroom1", name: "חדר", f: "wood", r: [[600, 0, 900, 200]] },
      { id: "bedroom2", name: "חדר", f: "wood", r: [[600, 200, 900, 400]] },
    ],
    walls: [
      { v: 600, a: 0, b: 400, t: "int", o: [["d", 60, 140], ["d", 260, 340]] },
      { h: 200, a: 600, b: 900, t: "int" },
    ],
  });
  const p = planShots(m, { scale: 1 });
  assert.deepEqual(p.shots.map((s) => s.id).sort(), ["bed1", "bed2", "living"]);
  assert.equal(p.shots.find((s) => s.id === "bed1")!.area, 6);
});

test("שני פתחים לאותו חדר הם תגית אחת, הקרובה לנקודה", () => {
  const m = small({ walls: [
    { v: 600, a: 0, b: 400, t: "int", o: [["d", 150, 230], ["d", 300, 380]] },
    { h: 0, a: 0, b: 900, t: "ext", o: [["s", 100, 500]] },
  ] });
  const l = planShots(m, { scale: 1 }).shots.find((s) => s.id === "living")!;
  assert.equal(l.links.length, 1);
  assert.deepEqual([l.links[0].x, l.links[0].y], [600, 190]);
});

test("דלת שאמצעה מחוץ לגבול אינה מעבר לחדר השכן", () => {
  // הדלת 560-620 בקיר האופקי: האמצע (590) אצל החדר השמאלי בלבד
  const m = small({
    rooms: [
      { id: "living1", name: "סלון", f: "tile", r: [[0, 400, 900, 600]] },
      { id: "bedroom1", name: "חדר", f: "wood", r: [[0, 0, 600, 400]] },
      { id: "bedroom2", name: "חדר", f: "wood", r: [[600, 0, 900, 400]] },
    ],
    walls: [
      { h: 400, a: 0, b: 900, t: "int", o: [["d", 560, 620], ["d", 700, 780]] },
      { v: 600, a: 0, b: 400, t: "int" },
    ],
  });
  const l = planShots(m, { scale: 1 }).shots.find((s) => s.id === "living")!;
  assert.deepEqual(l.links.map((k) => [k.to, k.x]).sort(), [["bed1", 590], ["bed2", 740]]);
});

test("שטח של חלל משני מלבנים חופפים נספר פעם אחת", () => {
  const m = small({ rooms: [
    { id: "living1", name: "סלון", f: "tile", r: [[0, 0, 400, 400], [300, 0, 600, 400]] },
    { id: "bedroom1", name: "חדר", f: "wood", r: [[600, 0, 900, 400]] },
  ] });
  assert.equal(planShots(m, { scale: 1 }).shots.find((s) => s.id === "living")!.area, 24);
});

// ---------------------------------------------------------------- שלב 4: הפתחים והפרומפט
// בניסוי (17-18.12.2026) gpt-image-2 המציא חלון בדיוק בחדרים האלה: הרחצה, רחצת ההורים ומרפסת השירות.
// הניסיון החוזר אומר לו כמה חלונות יש לפי המודל, ולכן הספירה כאן היא החוזה.
test("ספירת הפתחים בדירה 19: אין חלון בחדרים שבהם המודל המציא", () => {
  for (const id of ["bath", "mbath", "service", "wc", "laundry"]) assert.equal(byId.get(id)!.openings.w, 0, id);
  assert.deepEqual(byId.get("living")!.openings, { w: 1, d: 1, s: 1, r: 0 });
  assert.equal(byId.get("master")!.openings.w, 2);
  assert.equal(byId.get("bed1")!.openings.w, 1);
});

test("פתח בגבול פנימי בין שני חלקים של אותו חלל אינו נספר", () => {
  const m = small({
    rooms: [
      { id: "living1", name: "סלון", f: "tile", r: [[0, 0, 400, 400]] },
      { id: "living2", name: "סלון", f: "tile", r: [[400, 0, 800, 400]] },
      { id: "bedroom1", name: "חדר", f: "wood", r: [[800, 0, 1100, 400]] },
    ],
    walls: [
      { h: 0, a: 0, b: 1100, t: "ext", o: [["w", 100, 300], ["w", 500, 700]] },
      { v: 400, a: 0, b: 100, t: "int", o: [["w", 20, 80]] },
      { v: 800, a: 0, b: 400, t: "int", o: [["d", 150, 240]] },
    ],
  });
  const l = planShots(m, { scale: 1 }).shots.find((s) => s.id === "living")!;
  assert.deepEqual(l.openings, { w: 2, d: 1, s: 0, r: 0 });
});

test("הפרומפט: סוג החלל מהמזהה, נוף לפי עיר, ובלי מכונת כביסה", () => {
  assert.equal(roomOf("bed2"), "bed");
  assert.equal(roomOf("hall_2"), "hall");
  assert.equal(roomOf("xyz"), "room");
  assert.match(promptFor("living", "עפולה"), /Jezreel Valley/);
  assert.doesNotMatch(promptFor("living", "חיפה"), /Afula/);
  assert.match(promptFor("living", "חיפה"), /NO sea/);
  assert.doesNotMatch(promptFor("laundry", "עפולה"), /washing machine|dryer/i);
  assert.doesNotMatch(promptFor("balcony", "עפולה"), /ceiling/);
  assert.doesNotMatch(promptFor("bath", "עפולה"), /Facts about/);
});

test("העובדות לניסיון החוזר", () => {
  assert.match(roomNotes(byId.get("bath")!, []), /NO window/);
  assert.match(roomNotes(byId.get("master")!, []), /exactly 2 windows/);
  assert.match(roomNotes(byId.get("living")!, []), /exactly one window.*one glass sliding door/);
  assert.match(promptFor("bath", "עפולה", roomNotes(byId.get("bath")!, [])), /Facts about this room that override anything else: This room has NO window/);
});

test("העובדות: מה רואים דרך כל פתח, והמראה בחדרי הרחצה", () => {
  const all = plan.shots;
  const laundry = roomNotes(byId.get("laundry")!, all);
  // מרפסת השירות סגורה בקירות ואין לה המשך: בלי מעקה ובלי נוף (הכביסה קיבלה מעקה ונוף, 19.12.2026)
  assert.match(laundry, /open-air utility balcony \([^)]*it is enclosed by full-height solid walls: no railing, no horizon/);
  // וקירותיה נשארים חלקים כמו ברינדור (טיח ושמש שהומצאו בפתח, 20.12.2026)
  assert.match(laundry, /utility balcony \([^)]*walls stay plain, smooth and evenly lit/);
  // חדר הרחצה ממשיך למסדרון, ולכן בלי הסתייגות של קירות - רק מה יש בו
  assert.match(laundry, /the family bathroom \(with one basin with a vanity, one toilet, one bathtub\);/);
  assert.match(roomNotes(byId.get("hall")!, all), /guest toilet \([^)]*it has no window/);
  assert.doesNotMatch(roomNotes(byId.get("hall")!, all), /bedroom-wing corridor \(/);
  assert.match(roomNotes(byId.get("bath")!, all), /above the basin is a MIRROR/);
  // הרהיטים מהמודל: חדר ריק נשאר ריק, ומראה רק מעל כיור שקיים (21.12.2026); עבודה ישנה בלי fx - כמו קודם
  const bathShot = byId.get("bath")!;
  assert.match(roomNotes({ ...bathShot, fx: ["sink", "toilet", "tub"] }, all), /exactly: one basin with a vanity, one toilet, one bathtub\./);
  const empty = roomNotes({ ...bathShot, fx: [] }, all);
  assert.match(empty, /EMPTY in the render/);
  assert.doesNotMatch(empty, /above the basin/);
  assert.doesNotMatch(roomNotes({ ...bathShot, fx: ["toilet"] }, all), /above the basin/);
  assert.match(roomNotes({ ...bathShot, fx: ["chair", "chair", "table"] }, all), /exactly: 2 chairs, one dining table\./);
  assert.match(roomNotes({ ...bathShot, fx: undefined }, all), /above the basin is a MIRROR/);
  // מה יש בחדר שמעבר לפתח (ריצה 11: חדר שינה עם שולחן כתיבה הפך לפינת אוכל דרך הפתח, 21.12.2026)
  const hall = roomNotes(byId.get("hall")!, all);
  assert.match(hall, /the living room \(with [^)]*sofa/);
  assert.match(hall, /never turn it into a different kind of room/);
  assert.doesNotMatch(hall, /bedroom-wing corridor \(/);
  const noFx = all.map((t) => ({ ...t, fx: undefined }));
  const oldHall = roomNotes(noFx.find((t) => t.id === "hall")!, noFx);
  assert.doesNotMatch(oldHall, /different kind of room|\(with /);
  // חלל שמצולם מכמה נקודות: אצלו "חלק מחלל גדול יותר", ומהשכן רק השם (מטבח שהוכנס לפתח של חדר שינה, ריצה 11)
  const living = byId.get("living")!;
  const two = [...all, { ...living, id: "living_9", links: [] }];
  assert.match(roomNotes(living, two), /one part of a larger space that contains at most/);
  assert.match(roomNotes(byId.get("hall")!, two), /the living room;/);
  // חלל של כמה חדרים: לכל נקודה room אחר, ו-space משותף
  const multi = [...all, { ...living, id: "living_9", room: "corridor9", links: [] }];
  assert.match(roomNotes(living, multi), /one part of a larger space/);
  assert.equal(typeof living.space, "number");
  assert.doesNotMatch(promptFor("wc", "עפולה"), /basin|sanitary/);
  assert.doesNotMatch(roomNotes(byId.get("master")!, all), /above the basin/);
  // מרפסת פתוחה עם מעקה, שהגישה אליה בדלת ציר: אסור לומר "בלי מעקה" (סקירת #1687)
  assert.equal(byId.get("service")!.openings.r, 0);
  assert.ok(byId.get("balcony")!.openings.r! > 0);
  const railed = all.map((s) => s.id === "service" ? { ...s, openings: { ...s.openings, r: 1 } } : s);
  assert.match(roomNotes(byId.get("laundry")!, railed), /utility balcony \(it is open-air with a railing along its open edge; the outside view is beyond that railing\)/);
  const old = all.map((s) => s.id === "service" ? { ...s, openings: { w: 0, d: 1, s: 0 } } : s);
  assert.doesNotMatch(roomNotes(byId.get("laundry")!, old), /utility balcony \(/);
  // מרפסת השירות עצמה: סגורה בקירות, בלי מעקה; המרפסת הראשית: עם מעקה; ובלי "railing" בתיאור הקבוע
  assert.match(roomNotes(byId.get("service")!, all), /enclosed by full-height solid walls on every side: NO railing/);
  assert.match(roomNotes(byId.get("balcony")!, all), /open-air with \d+ railings? along its open edge/);
  assert.doesNotMatch(promptFor("service", "עפולה"), /railing/);
  assert.doesNotMatch(roomNotes({ ...byId.get("service")!, openings: { w: 0, d: 1, s: 0 } }, all), /open-air/);
  // בלי רשימת הנקודות אין שורת שכנים, והשאר כמו קודם
  assert.doesNotMatch(roomNotes(byId.get("laundry")!, []), /Through its doors/);

  // בדיקת הפתחים: אותו כלל "עיוור" כמו roomNotes, בלי תנאי "אין המשך". מחדר הכביסה - הפתח למרפסת השירות (עיוורת)
  // ולא לרחצה: חלל רטוב, שהשדרוג נותן לאריחים שלו מרקם בצדק (85 על תמונה נאמנה, 20.12.2026);
  // מהסלון - לא למרפסת עם המעקות ולא למטבח עם החלונות
  const doors = (id: string) => doorWindows(byId.get(id)!, all, apt.settings.scale);
  const toService = byId.get("laundry")!.links.find((l) => l.to === "service")!;
  assert.equal(doors("laundry").length, 1);
  assert.ok(doors("laundry").some((d) => d.yaw === toService.yaw));
  assert.ok(doors("laundry").every((d) => d.half > 0 && d.half < 45 && d.top > 0 && d.bot < 0 && d.bot >= -12));
  assert.equal(doorWindows(byId.get("laundry")!, railed, apt.settings.scale).length, 0);
  // מהמסדרון לשירותים (בלי חלון) - לא
  assert.ok(doors("hall").every((d) => byId.get("hall")!.links.find((l) => l.yaw === d.yaw)!.to !== "wc"));
  // נקודה שנייה באותו חלל: הקישור אליה אינו פתח
  const wing2 = { ...byId.get("wing")!, id: "wing_2", links: [{ to: "wing", x: 0, y: 0, yaw: 0 }] };
  assert.equal(doorWindows(wing2, [...all, wing2], apt.settings.scale).length, 0);
  assert.ok(doors("living").every((d) => !["balcony", "kitchen"].includes(byId.get("living")!.links.find((l) => l.yaw === d.yaw)!.to)));
});

console.log(`✓ ${passed} בדיקות`);
for (const s of plan.shots) {
  const [x, y, yaw] = PILOT[s.id];
  console.log(`  ${s.id.padEnd(8)} ${String(Math.round(Math.hypot(s.x - x, s.y - y) * apt.settings.scale)).padStart(3)} ס"מ  ${String(angle(s.yaw, yaw)).padStart(3)}°`);
}

test("בדיקת הנוף אינה חלה על חדר רטוב (חיפוי שנספר כנוף, ריצה 12)", () => {
  for (const id of ["bath", "bath_2", "mbath", "wc", "wc_2"]) assert.equal(viewChecked(id), false, id);
  for (const id of ["living", "laundry", "service", "bed1", "master", "hall_3", "balcony"]) assert.equal(viewChecked(id), true, id);
});

test("בלי וילונות: אין במודל, והפרומפט ביקש אותם (21.12.2026)", () => {
  for (const id of ["living", "bed1", "master", "kitchen", "balcony"]) {
    const p = promptFor(id, "עפולה");
    assert.doesNotMatch(p, /sheer curtains|Curtains only/);
    assert.match(p, /NO curtains, NO drapes, NO blinds/);
  }
});

test("נוף רק מבעד לחלון, להזזה או למעקה - לא בפתח (חדר הכביסה, ריצה 14)", () => {
  const p = promptFor("laundry", "עפולה");
  assert.doesNotMatch(p, /opening to the outside shows/);
  assert.match(p, /A plain doorway is not a window/);
  assert.doesNotMatch(p, /cabinets/);
  assert.match(promptFor("living", "עפולה"), /Only through a real window or glass sliding door, or beyond an open edge that the facts below describe, the outside shows an inland Israeli city view/);
});

test("מרפסת עם מעקה מעבר לדלת: הנוף מותר מעבר למעקה", () => {
  const shots = [
    { id: "bed", room: "b", space: 1, fx: [], links: [{ to: "balcony" }], openings: { d: 1, r: 0, s: 0, w: 1 } },
    { id: "balcony", room: "k", space: 2, fx: [], links: [{ to: "bed" }], openings: { d: 1, r: 2, s: 0, w: 0 } },
  ];
  const n = roomNotes(shots[0] as any, shots as any);
  assert.match(n, /apartment balcony \(it is open-air with a railing along its open edge; the outside view is beyond that railing\)/);
});

test("railWindows: הרצועה שמעבר למעקה, רק במרפסת ורק מעקה שאין קיר לפניו (ריצה 15)", () => {
  const rail = { t: "rail" as const, h: 0, a: 0, b: 200 };
  // מעקה 100 ס"מ מצפון לנקודה: מהאופק (1.5 מעלות מעליו) עד הרצפה שלרגליו
  const w = railWindows({ id: "balcony", x: 100, y: 100 }, [rail], 1);
  assert.ok(w.length > 10);
  const mid = w.find((r) => Math.abs(r.yaw) < 1)!;
  assert.equal(mid.top, 1.5);
  assert.equal(mid.bot, Math.round((-Math.atan(148 / 100) * 180 / Math.PI - 1.5) * 10) / 10);
  assert.ok(w.some((r) => r.yaw < -30) && w.some((r) => r.yaw > 30));
  // לא במרפסת: אין החרגה, גם כשרואים מעקה
  assert.deepEqual(railWindows({ id: "living", x: 100, y: 100 }, [rail], 1), []);
  // קיר בין הנקודה למעקה: אין החרגה (מרפסת השירות של דירה 19)
  const wall = { t: "ext" as const, h: 50, a: -500, b: 700 };
  assert.deepEqual(railWindows({ id: "service", x: 100, y: 100 }, [rail, wall], 1), []);
  // מעקה שנשען על קיר בקצה אינו נחסם בקיר הזה
  const side = { t: "ext" as const, v: 0, a: 0, b: 300 };
  assert.equal(railWindows({ id: "balcony", x: 100, y: 100 }, [rail, side], 1).length, w.length);
});
