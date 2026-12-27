// בדיקת הלוגיקה של קריאת תוכנית דירה (supabase/functions/_shared/plan-model.ts).
// קוד טהור, רץ ב-node:  node --experimental-strip-types scripts/plan_model_test.ts
import assert from "node:assert/strict";
import {
  autoFurnish, buildModel, imageSize, isPlanModel, mirrorModel, mirrorSettings, parseHints, parsePlanReading, PlanReadError,
} from "../supabase/functions/_shared/plan-model.ts";
import { parsePlanVector, snapEnd, vectorWalls, type PlanVector } from "../supabase/functions/_shared/plan-vector.ts";

import { modelFromPixels, parsePlanPixels, scaleFromDims } from "../supabase/functions/_shared/plan-pixels.ts";
import { readFileSync } from "node:fs";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (e) { console.error(`✗ ${name}`); throw e; }
}

// תמונה של 1000x800: קואורדינטה מנורמלת x היא פיקסל, ו-y מוכפלת ב-0.8
const W = 1000, H = 800;
const sample = () => ({
  rooms: [
    { kind: "living", name: "סלון", x1: 100, y1: 100, x2: 600, y2: 500 },
    { kind: "bedroom", x1: 600, y1: 100, x2: 900, y2: 500 },
    { kind: "balcony", x1: 100, y1: 500, x2: 600, y2: 700 },
    { kind: "spaceship", x1: 600, y1: 500, x2: 900, y2: 700 },
    { kind: "wc", x1: 10, y1: 10, x2: 11, y2: 11 },
    { kind: "bath", x1: "x", y1: 0, x2: 5, y2: 5 },
  ],
  walls: [
    { kind: "exterior", x1: 100, y1: 100, x2: 900, y2: 100, openings: [
      { kind: "window", x1: 200, y1: 100, x2: 300, y2: 100 },
      { kind: "window", x1: 250, y1: 100, x2: 350, y2: 100 },
      { kind: "door", x1: 50, y1: 100, x2: 150, y2: 100 },
    ] },
    { kind: "interior", x1: 600, y1: 500, x2: 600, y2: 100, openings: [{ kind: "door", x1: 600, y1: 200, x2: 600, y2: 300 }] },
    { kind: "railing", x1: 100, y1: 700, x2: 600, y2: 700, openings: [{ kind: "door", x1: 200, y1: 700, x2: 300, y2: 700 }] },
    { kind: "interior", x1: 100, y1: 100, x2: 400, y2: 400 },
    { kind: "exterior", x1: 900, y1: 100, x2: 900, y2: 700 },
  ],
  core: [{ x1: 700, y1: 550, x2: 800, y2: 650 }],
  dimensions: [{ cm: 500, x1: 100, y1: 300, x2: 600, y2: 300 }, { cm: 99999, x1: 0, y1: 0, x2: 10, y2: 10 }],
  north_deg: 325,
  apartment_sqm: 30,   // תואם למידה הכתובה (1 ס"מ לפיקסל): מידה שסותרת את השטח נדחית
  balcony_sqm: null,
});

test("parsePlanReading: JSON עטוף בגדר קוד ועם טקסט לפניו", () => {
  const obj = parsePlanReading('הנה התוצאה:\n```json\n{"rooms": []}\n```');
  assert.deepEqual(obj, { rooms: [] });
  assert.throws(() => parsePlanReading("אין כאן כלום"), PlanReadError);
  assert.throws(() => parsePlanReading("{ broken"), PlanReadError);
});

test("buildModel: חדרים, סוג לא מוכר, חדר קטן וחדר בלי מספרים", () => {
  const { model, settings } = buildModel(sample(), W, H);
  assert.equal(model.rooms.length, 4);
  assert.deepEqual(model.rooms[0].r[0], [100, 80, 600, 400]);
  assert.equal(model.rooms[0].name, "סלון");
  assert.equal(model.rooms[1].name, "חדר שינה");
  assert.equal(model.rooms[1].f, "wood");
  assert.equal(model.rooms[2].bal, 1);
  assert.equal(model.rooms[2].nc, 1);
  assert.equal(model.rooms[3].id, "other1");
  // החדר הקטן והחדר בלי מספרים נזרקו ונספרו בקוד אחד
  assert.deepEqual(settings.checks.find((c) => c.code === "rooms_dropped"), { code: "rooms_dropped", n: 2 });
  // מנורה לכל חדר עם תקרה, לא למרפסת
  assert.equal(model.lamps.length, 3);
});

test("buildModel: קירות ישרים בלבד, פתחים נחתכים לקיר ולא חופפים, אין פתחים במעקה", () => {
  const { model, settings } = buildModel(sample(), W, H);
  assert.equal(model.walls.length, 4);
  assert.deepEqual(settings.checks.find((c) => c.code === "diagonal_walls"), { code: "diagonal_walls", n: 1 });
  const top = model.walls[0];
  assert.equal(top.h, 80);
  assert.equal(top.t, "ext");
  // הדלת נחתכה לתחילת הקיר (100), והחלון החופף השני נזרק
  assert.deepEqual(top.o, [["d", 100, 150], ["w", 200, 300]]);
  const inner = model.walls[1];
  assert.equal(inner.v, 600);
  assert.deepEqual([inner.a, inner.b], [80, 400]);
  assert.deepEqual(inner.o, [["d", 160, 240]]);
  const rail = model.walls[2];
  assert.equal(rail.t, "rail");
  assert.equal(rail.o, undefined);
  assert.deepEqual(model.solids, [[700, 440, 800, 520]]);
});

test("buildModel: קנה מידה ממידה כתובה, וצפון מנורמל לטווח -180 עד 180", () => {
  const { settings } = buildModel(sample(), W, H);
  assert.equal(settings.scale, 1);
  assert.equal(settings.scale_source, "dimensions");
  assert.equal(settings.north, -35);
  assert.equal(settings.declared_area_sqm, 30);
  assert.equal(settings.declared_balcony_sqm, null);
  assert.ok(!settings.checks.some((c) => c.code === "scale_estimated" || c.code === "no_north"));
});

test("buildModel: בלי מידות נופלים לשטח, אחר כך לרוחב דלת, ותמיד עם אזהרה", () => {
  const a = sample(); a.dimensions = [];
  const byArea = buildModel(a, W, H);
  assert.equal(byArea.settings.scale_source, "area");
  assert.deepEqual(byArea.settings.checks.find((c) => c.code === "scale_estimated"), { code: "scale_estimated", source: "area" });
  const d = sample(); d.dimensions = []; (d as { apartment_sqm: number | null }).apartment_sqm = null;
  const byDoor = buildModel(d, W, H);
  assert.equal(byDoor.settings.scale_source, "door");
  // חציון רוחבי הדלתות: 50 ו-80 פיקסלים -> 65, ו-85 ס"מ לדלת
  assert.equal(byDoor.settings.scale, Math.round(85 / 65 * 1000) / 1000);
  // בלי מידות, בלי שטח ובלי דלתות: ברירת מחדל, ואז לא מרהטים (אין לדעת מה נכנס לחדר)
  const n = sample(); n.dimensions = []; (n as { apartment_sqm: number | null }).apartment_sqm = null;
  n.walls.forEach((w) => { (w as { openings?: unknown[] }).openings = []; });
  const byDefault = buildModel(n, W, H);
  assert.equal(byDefault.settings.scale_source, "default");
  assert.deepEqual(byDefault.model.furniture, []);
  assert.ok(byDoor.model.furniture.length > 0);
});

test("buildModel: מידות לא עקביות מקבלות אזהרה, ואין צפון = אזהרה", () => {
  const s = sample();
  s.dimensions.push({ cm: 900, x1: 100, y1: 300, x2: 600, y2: 300 });
  (s as { north_deg: number | null }).north_deg = null;
  const { settings } = buildModel(s, W, H);
  assert.ok(settings.checks.some((c) => c.code === "scale_inconsistent"));
  assert.ok(settings.checks.some((c) => c.code === "no_north"));
  assert.equal(settings.north, 0);
});

test("buildModel: תוכנית שאי אפשר לבנות ממנה נכשלת בקוד ברור", () => {
  assert.throws(() => buildModel({ rooms: [], walls: [] }, W, H), (e: unknown) => e instanceof PlanReadError && e.code === "plan_unreadable");
  const noWalls = sample(); noWalls.walls = [];
  assert.throws(() => buildModel(noWalls, W, H), PlanReadError);
  assert.throws(() => buildModel(sample(), 50, 50), (e: unknown) => e instanceof PlanReadError && e.code === "bad_image_size");
});

test("autoFurnish: פריט נכנס רק כשיש לו מקום", () => {
  const big = autoFurnish([{ id: "bedroom1", name: "x", f: "wood", r: [[0, 0, 400, 300]] }], 1);
  assert.deepEqual(big, [["bed2", 200, 150, 0]]);
  const tiny = autoFurnish([{ id: "bedroom1", name: "x", f: "wood", r: [[0, 0, 100, 100]] }], 1);
  assert.deepEqual(tiny, []);
});

test("mirrorModel: היפוך כפול מחזיר את המקור, והיפוך אחד נכון", () => {
  const { model } = buildModel(sample(), W, H);
  const m = mirrorModel(model);
  assert.deepEqual(m.rooms[0].r[0], [400, 80, 900, 400]);
  assert.equal(m.walls[1].v, 400);
  assert.deepEqual(m.walls[0].o, [["w", 700, 800], ["d", 850, 900]]);
  assert.deepEqual([m.walls[0].a, m.walls[0].b], [100, 900]);
  assert.deepEqual(m.solids, [[200, 440, 300, 520]]);
  assert.deepEqual(mirrorModel(m), model);
  assert.equal(mirrorSettings({ north: -35, scale: 1 }).north, 35);
  // הצפון נשאר בטווח, ומראה של מראה אינו מסומן כמראה
  assert.equal(mirrorSettings({ north: -180 }).north, -180);
  const once = mirrorSettings({ north: 10 });
  assert.equal(once.mirrored, true);
  assert.equal(mirrorSettings(once).mirrored, false);
  assert.equal(mirrorSettings(once).north, 10);
});

test("mirrorModel: סיבוב ריהוט מתהפך ומידות נשמרות", () => {
  const { model } = buildModel(sample(), W, H);
  model.furniture = [["sofa", 300, 200, 90, 250], ["bed2", 700, 200, 0]];
  const m = mirrorModel(model);
  assert.deepEqual(m.furniture, [["sofa", 700, 200, 270, 250], ["bed2", 300, 200, 0]]);
});

test("buildModel: פתח שבא אחרי פתח שנזרק נבדק מול האחרון שנשמר", () => {
  const s = sample();
  s.walls[0].openings = [
    { kind: "window", x1: 200, y1: 100, x2: 400, y2: 100 },
    { kind: "window", x1: 250, y1: 100, x2: 300, y2: 100 },
    { kind: "door", x1: 320, y1: 100, x2: 380, y2: 100 },
    { kind: "door", x1: 500, y1: 100, x2: 560, y2: 100 },
  ];
  assert.deepEqual(buildModel(s, W, H).model.walls[0].o, [["w", 200, 400], ["d", 500, 560]]);
});

test("buildModel: שטח שנקרא שגוי נופל לרוחב הדלת, לא לברירת המחדל", () => {
  // תמונה גדולה ושטח של 16 מ"ר: קנה מידה של 0.18 ס"מ לפיקסל, מחוץ לטווח הסביר
  const s = sample(); s.dimensions = []; (s as { apartment_sqm: number | null }).apartment_sqm = 16;
  const r = buildModel(s, 4000, 3200);
  assert.equal(r.settings.scale_source, "door");
});

test("isPlanModel: מודל שנבנה עובר, jsonb שנערך ונשבר לא", () => {
  const { model } = buildModel(sample(), W, H);
  assert.equal(isPlanModel(model), true);
  assert.equal(isPlanModel({ ...model, walls: "x" }), false);
  assert.equal(isPlanModel({}), false);
  assert.equal(isPlanModel(null), false);
});

test("imageSize: PNG, JPEG ו-WebP מהכותרת, וקובץ שאינו תמונה", () => {
  const pad = (a: number[]) => Uint8Array.from([...a, ...new Array(40).fill(0)]);
  // PNG 1600x1354
  const png = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x06, 0x40, 0, 0, 0x05, 0x4a]);
  assert.deepEqual(imageSize(png), { w: 1600, h: 1354, mime: "image/png" });
  // JPEG: מקטע APP0 באורך 16 ואז SOF0 עם גובה 1354 ורוחב 1600
  const jpg = pad([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...new Array(14).fill(0), 0xff, 0xc0, 0, 17, 8, 0x05, 0x4a, 0x06, 0x40]);
  assert.deepEqual(imageSize(jpg), { w: 1600, h: 1354, mime: "image/jpeg" });
  // WebP מורחב (VP8X): רוחב וגובה פחות אחת, 24 ביט little-endian
  const webp = pad([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0, 0, 0, 0, 0x3f, 0x06, 0, 0x49, 0x05, 0]);
  assert.deepEqual(imageSize(webp), { w: 1600, h: 1354, mime: "image/webp" });
  assert.equal(imageSize(pad([1, 2, 3, 4])), null);
  assert.equal(imageSize(Uint8Array.from([0xff, 0xd8])), null);
});


// הקריאה האמיתית הראשונה (פנטהאוז, 23.11.2026), בפיקסלים של תמונה 1080x908: 11 חדרים, קירות
// חיצוניים בלבד, "סלון" שעוטף את כל הדירה, ומידות שנתנו 4.6 ס"מ לפיקסל. הסיור יצא אולם אחד.
const PH_W = 1080, PH_H = 908;
const phNorm = (x1: number, y1: number, x2: number, y2: number) =>
  ({ x1: x1 * 1000 / PH_W, y1: y1 * 1000 / PH_H, x2: x2 * 1000 / PH_W, y2: y2 * 1000 / PH_H });
const penthouse = () => ({
  rooms: ([["living", 299, 63, 715, 719], ["master", 131, 63, 298, 229], ["bath", 131, 246, 255, 328], ["storage", 252, 308, 399, 386],
    ["mamad", 252, 392, 402, 526], ["service", 239, 528, 309, 652], ["bath", 310, 576, 377, 705], ["bedroom", 377, 576, 521, 706],
    ["bedroom", 521, 576, 666, 706], ["balcony", 727, 63, 997, 721], ["balcony", 94, 461, 438, 793]] as [string, number, number, number, number][])
    .map(([kind, a, b, c, d]) => ({ kind, ...phNorm(a, b, c, d) })),
  walls: [
    { kind: "exterior", ...phNorm(131, 63, 715, 63), openings: [{ kind: "window", ...phNorm(150, 63, 220, 63) }] },
    { kind: "exterior", ...phNorm(715, 63, 715, 721), openings: [{ kind: "sliding", ...phNorm(715, 106, 715, 337) }] },
    { kind: "exterior", ...phNorm(131, 63, 131, 328) },
    { kind: "exterior", ...phNorm(377, 706, 666, 706), openings: [{ kind: "window", ...phNorm(411, 706, 454, 706) }] },
    { kind: "railing", ...phNorm(997, 63, 997, 721) },
  ],
  dimensions: [{ cm: 979, ...phNorm(299, 80, 512, 80) }],   // הותאמה לקטע קצר מדי: 4.6 ס"מ לפיקסל
  apartment_sqm: 156.46, balcony_sqm: 135.2, north_deg: 30,
});

test("buildModel: בלי קירות פנימיים הם משוחזרים מהחדרים, ולכל חדר יש דלת", () => {
  const { model, settings } = buildModel(penthouse(), PH_W, PH_H);
  assert.ok(settings.checks.some((c) => c.code === "walls_inferred"));
  assert.ok(model.walls.filter((w) => w.t === "int").length >= 8, "קירות פנימיים");
  const doors = model.walls.flatMap((w) => (w.o ?? []).filter((o) => o[0] === "d"));
  assert.ok(doors.length >= 7, `דלתות: ${doors.length}`);
  // אין קיר באורך אפס ואין פתח שיוצא מהקיר
  for (const w of model.walls) {
    assert.ok(w.b > w.a);
    for (const o of w.o ?? []) assert.ok(o[1] >= w.a && o[2] <= w.b && o[2] > o[1]);
  }
  // החלון והוויטרינה שנקראו עברו לקירות המשוחזרים
  assert.ok(model.walls.some((w) => (w.o ?? []).some((o) => o[0] === "s")));
  assert.ok(model.walls.some((w) => (w.o ?? []).some((o) => o[0] === "w")));
});

test("buildModel: חדרים חופפים אינם חופפים אחרי השחזור, והסלון אינו בולע את חדרי השינה", () => {
  const { model } = buildModel(penthouse(), PH_W, PH_H);
  const rects = model.rooms.flatMap((r) => r.r.map((q) => ({ id: r.id, q })));
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i].q, b = rects[j].q;
    assert.ok(!(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]), `${rects[i].id} חופף את ${rects[j].id}`);
  }
  assert.ok(model.rooms.find((r) => r.id === "living1")!.r.length > 1);
});

test("buildModel: מידה כתובה שסותרת את השטח הכתוב נדחית, וקנה המידה נגזר מהשטח", () => {
  const { settings } = buildModel(penthouse(), PH_W, PH_H);
  assert.equal(settings.scale_source, "area");
  assert.ok(settings.scale > 1.6 && settings.scale < 2.7, String(settings.scale));
  assert.ok(settings.checks.some((c) => c.code === "scale_inconsistent"));
});

test("buildModel: רווח בעובי קיר בין חדרים אינו משאיר אותם אטומים", () => {
  // מרווחים של 25 פיקסלים (מעל tol): בלי בליעת הרווח יצאו 12 קירות חיצוניים ואף דלת
  const raw = {
    rooms: [{ kind: "living", x1: 100, y1: 100, x2: 500, y2: 900 }, { kind: "mamad", x1: 525, y1: 100, x2: 900, y2: 450 },
      { kind: "bedroom", x1: 525, y1: 475, x2: 900, y2: 900 }],
    walls: [{ kind: "exterior", x1: 100, y1: 100, x2: 900, y2: 100 }, { kind: "exterior", x1: 900, y1: 100, x2: 900, y2: 900 },
      { kind: "exterior", x1: 100, y1: 900, x2: 900, y2: 900 }, { kind: "exterior", x1: 100, y1: 100, x2: 100, y2: 900 }],
    apartment_sqm: 90,
  };
  const { model } = buildModel(raw, 1000, 1000);
  assert.ok(model.walls.some((w) => w.t === "int"));
  assert.equal(model.walls.flatMap((w) => (w.o ?? []).filter((o) => o[0] === "d")).length, 2);
});

test("buildModel: ויטרינה של חדר אל המרפסת אינה פוטרת אותו מדלת אל הדירה, והתוויות לפי החדרים שנשארו", () => {
  const raw = {
    rooms: [{ kind: "living", x1: 100, y1: 100, x2: 600, y2: 500 }, { kind: "bedroom", x1: 600, y1: 100, x2: 900, y2: 500 },
      { kind: "balcony", x1: 600, y1: 500, x2: 900, y2: 700 }, { kind: "corridor", x1: 100, y1: 100, x2: 600, y2: 500 }],
    walls: [{ kind: "exterior", x1: 100, y1: 100, x2: 900, y2: 100 },
      { kind: "exterior", x1: 600, y1: 500, x2: 900, y2: 500, openings: [{ kind: "sliding", x1: 650, y1: 500, x2: 850, y2: 500 }] },
      { kind: "exterior", x1: 100, y1: 100, x2: 100, y2: 500 }],
    apartment_sqm: 60,
  };
  const { model, settings } = buildModel(raw, 1000, 1000);
  const inner = model.walls.find((w) => w.t === "int" && w.v === 600)!;
  assert.ok((inner.o ?? []).some((o) => o[0] === "d"), "דלת בין חדר השינה לסלון");
  // שני חדרים באותו מלבן: אחד ירד, נספר, ואין לו תווית או מנורה יתומה
  assert.equal(model.rooms.length, 3);
  assert.equal(model.labels.length, 3);
  assert.deepEqual(settings.checks.find((c) => c.code === "rooms_dropped"), { code: "rooms_dropped", n: 1 });
});

test("buildModel: מטבח ופינת אוכל בחלל פתוח הם אזורים: ריהוט ותווית, בלי קירות", () => {
  const raw = {
    rooms: [{ kind: "living", x1: 100, y1: 100, x2: 800, y2: 600 }, { kind: "bedroom", x1: 800, y1: 100, x2: 950, y2: 600 },
      { kind: "kitchen", x1: 100, y1: 100, x2: 350, y2: 500 }],   // "חדר" שכולו בתוך הסלון: הופך לאזור
    walls: [{ kind: "exterior", x1: 100, y1: 100, x2: 950, y2: 100 }, { kind: "exterior", x1: 100, y1: 100, x2: 100, y2: 600 },
      { kind: "interior", x1: 800, y1: 100, x2: 800, y2: 600 }, { kind: "exterior", x1: 100, y1: 600, x2: 950, y2: 600 }],
    zones: [{ kind: "dining", x1: 400, y1: 150, x2: 560, y2: 420 }],
    entrance: { x1: 500, y1: 600, x2: 560, y2: 600 },
    apartment_sqm: 100,
  };
  const { model } = buildModel(raw, 1000, 1000);
  assert.equal(model.rooms.length, 2, "המטבח אינו חדר");
  const kit = model.furniture.find((f) => f[0] === "kitchen")!;
  assert.ok(kit, "יחידת מטבח");
  assert.equal(kit[3], 270, "גב אל הקיר השמאלי");
  assert.ok(model.furniture.some((f) => f[0] === "table"));
  assert.ok(model.furniture.filter((f) => f[0] === "chair").length >= 4);
  assert.ok(model.labels.some((l) => l[0] === "מטבח") && model.labels.some((l) => l[0] === "פינת אוכל"));
  // דלת הכניסה נכנסה לקיר התחתון, והתווית "כניסה" בצד של הדירה (מעל הקיר)
  const bottom = model.walls.find((w) => w.h === 600)!;
  assert.ok((bottom.o ?? []).some((o) => o[0] === "d"));
  const entry = model.labels.find((l) => l[0] === "כניסה")!;
  assert.ok(entry && entry[2] < 600);
});

test("buildModel: גרעין הבניין נחצב מהסלון שעוטף אותו, ויש סביבו קיר", () => {
  const raw = penthouse() as Record<string, unknown>;
  raw.core = [phNorm(400, 307, 670, 528)];
  const { model } = buildModel(raw, PH_W, PH_H);
  assert.equal(model.solids.length, 1);
  const s = model.solids[0], cxm = (s[0] + s[2]) / 2, cym = (s[1] + s[3]) / 2;
  assert.ok(!model.rooms.some((r) => r.r.some((q) => cxm > q[0] && cxm < q[2] && cym > q[1] && cym < q[3])), "אין רצפה בתוך הגרעין");
  assert.ok(model.walls.some((w) => w.t === "ext" && w.h !== undefined && Math.abs(w.h - s[1]) <= 20 && w.a < cxm && w.b > cxm), "קיר בראש הגרעין");
});

test("parseHints: טווחים, חצי חדר, וערך שגוי הוא null ולא שגיאה", () => {
  assert.deepEqual(parseHints({ apartment_sqm: 100.88, rooms: 4 }), { apartment_sqm: 100.9, rooms: 4 });
  assert.deepEqual(parseHints({ apartment_sqm: "120", rooms: 3.4 }), { apartment_sqm: 120, rooms: 3.5 });
  assert.deepEqual(parseHints({ apartment_sqm: 5, rooms: 40 }), null);
  assert.deepEqual(parseHints({ apartment_sqm: 80, rooms: 0 }), { apartment_sqm: 80, rooms: null });
  assert.equal(parseHints(null), null);
  assert.equal(parseHints("x"), null);
});

test("buildModel: שטח מהטופס ממלא חסר, ושטח כתוב בתוכנית גובר עליו", () => {
  const d = sample(); d.dimensions = []; (d as { apartment_sqm: number | null }).apartment_sqm = null;
  const viaHint = buildModel(d, W, H, { apartment_sqm: 16, rooms: null });
  const viaPlan = buildModel({ ...d, apartment_sqm: 16 }, W, H);
  assert.equal(viaHint.settings.scale, viaPlan.settings.scale);
  assert.equal(viaHint.settings.scale_source, "area");
  assert.equal(viaHint.settings.declared_area_sqm, null);   // מה שהוקלד אינו "שטח כתוב": לא נשמר ולא מוצג
  assert.equal(viaPlan.settings.declared_area_sqm, 16);
  // שטח שנקרא בטעות (12000 במקום 16, מחוץ לטווח הסביר): נפסל, ולא חוסם את ההצהרה
  const bad = buildModel({ ...d, apartment_sqm: 12000 }, W, H, { apartment_sqm: 16, rooms: null });
  assert.equal(bad.settings.scale, viaPlan.settings.scale);
  // מידה כתובה גוברת על שטח מהטופס, גם כשהוא רחוק מאוד: ההצהרה אינה מסנן של מידות כתובות
  const withDims = sample(); (withDims as { apartment_sqm: number | null }).apartment_sqm = null;
  const far = buildModel(withDims, W, H, { apartment_sqm: 400, rooms: null });
  assert.equal(far.settings.scale_source, "dimensions");
  assert.equal(far.settings.scale, buildModel(withDims, W, H).settings.scale);
  assert.equal(far.settings.checks.some((c) => c.code === "scale_inconsistent"), false);
  const win = buildModel(sample(), W, H, { apartment_sqm: 99, rooms: null });
  assert.equal(win.settings.declared_area_sqm, 30);
});

test("buildModel: מספר חדרים שהוצהר מסמן 'בדקו' רק בהפרש של חדר שלם, ולא משנה את המודל", () => {
  // בדוגמה: סלון וחדר שינה נספרים (המרפסת והחלל הלא מוכר לא)
  const at = (rooms: number) => buildModel(sample(), W, H, { apartment_sqm: null, rooms }).settings.checks.find((c) => c.code === "rooms_mismatch");
  assert.deepEqual(at(4), { code: "rooms_mismatch", declared: 4, found: 2 });
  assert.equal(at(2), undefined);
  assert.equal(at(1), undefined);   // נקראו יותר מהמוצהר: אין "חסר חדר" 
  assert.equal(at(2.5), undefined);
  assert.equal(buildModel(sample(), W, H, { apartment_sqm: null, rooms: 4 }).model.rooms.length, buildModel(sample(), W, H).model.rooms.length);
});

test("buildModel: 'לא היה ברור' מנוקה (בלי HTML ובלי מקף ארוך), מוגבל ל-6, ובלי כפילויות", () => {
  const raw = sample() as Record<string, unknown>;
  raw.uncertain = [
    { about: "wall", note: "קיר <b>מוסתר</b> מאחורי הארון \u2014 לא בטוח." },
    { about: "wall", note: "קיר <b>מוסתר</b> מאחורי הארון \u2014 לא בטוח" },
    { about: "constructor", note: "סוג שאינו ברשימה" },
    { about: "spaceship", note: "x".repeat(300) },
    { note: "   " }, { about: "opening", note: "" }, 5, null,
    ...Array.from({ length: 8 }, (_, i) => ({ about: "room", note: `חלל ${i}` })),
  ];
  const c = buildModel(raw, W, H).settings.checks.find((k) => k.code === "model_uncertain") as { notes: string[] };
  assert.ok(c && c.notes.length <= 6);
  assert.equal(c.notes[0], "קיר: קיר b מוסתר /b מאחורי הארון - לא בטוח");   // בלי נקודה בסוף, והכפילות הוסרה
  assert.ok(c.notes.includes("סוג שאינו ברשימה"), "about שאינו ברשימה לא נכנס לטקסט");
  assert.ok(c.notes.every((n) => !/[<>\u2014\u2013]/.test(n)), "בלי HTML ובלי מקף ארוך");
  assert.ok(c.notes.every((n) => n.length <= 130));
  assert.equal(new Set(c.notes).size, c.notes.length);
  const clean = sample() as Record<string, unknown>; clean.uncertain = [];
  assert.equal(buildModel(clean, W, H).settings.checks.some((k) => k.code === "model_uncertain"), false);
});

/** דירה של שני חדרים, לבדיקות של שדות רשות שנוספו אחרי הקריאה (כניסה, דירות, בריכה) */
const TWO_ROOMS = {
    rooms: [{ kind: "living", x1: 100, y1: 100, x2: 800, y2: 600 }, { kind: "bedroom", x1: 800, y1: 100, x2: 950, y2: 600 }],
    walls: [{ kind: "exterior", x1: 100, y1: 100, x2: 950, y2: 100 }, { kind: "exterior", x1: 100, y1: 100, x2: 100, y2: 600 },
      { kind: "interior", x1: 800, y1: 100, x2: 800, y2: 600 }, { kind: "exterior", x1: 100, y1: 600, x2: 950, y2: 600 }],
    apartment_sqm: 100,
};

test("buildModel: בלי כניסה שנקראה = אזהרה no_entrance, ועם כניסה אין", () => {
  const base = TWO_ROOMS;
  const has = (r: object) => buildModel(r, 1000, 1000).settings.checks.some((c) => c.code === "no_entrance");
  assert.ok(has({ ...base, entrance: null }));
  assert.ok(!has({ ...base, entrance: { x1: 400, y1: 600, x2: 460, y2: 600 } }));
});

test("buildModel: יותר מדירה אחת בקובץ נדחה (plan_multi_unit), דירה אחת עוברת", () => {
  const base = TWO_ROOMS;
  assert.doesNotThrow(() => buildModel({ ...base, units: 1 }, 1000, 1000));
  assert.doesNotThrow(() => buildModel(base, 1000, 1000));
  assert.throws(() => buildModel({ ...base, units: 2 }, 1000, 1000), (e: unknown) => e instanceof PlanReadError && e.code === "plan_multi_unit");
});

test("buildModel: בריכה נכנסת כריהוט pool במידות אמיתיות, ובלי קנה מידה לא מציירים אותה", () => {
  const base = TWO_ROOMS;
  const pools = (r: object) => buildModel(r, 1000, 1000).model.furniture.filter((f) => f[0] === "pool");
  const p = pools({ ...base, pool: { x1: 300, y1: 200, x2: 400, y2: 500 } });
  assert.equal(p.length, 1);
  assert.equal(p[0][3], 0, "בריכה אנכית: בלי סיבוב");
  assert.ok((p[0][4] as number) < (p[0][5] as number), "w הצד הקצר, d הארוך");
  assert.equal(pools({ ...base, pool: { x1: 300, y1: 200, x2: 600, y2: 320 } })[0][3], 90, "בריכה אופקית: סיבוב 90");
  assert.equal(pools(base).length, 0);
  assert.equal(pools({ ...base, pool: { x1: 300, y1: 200, x2: 302, y2: 500 } }).length, 0, "צר מדי: לא בריכה");
});


// ---- קירות מהווקטור (plan-vector.ts) ----
// תמונה ריבועית 1000x1000: קואורדינטה מנורמלת היא פיקסל. קירות אמיתיים בעובי 12 פיקסלים כל 50 פיקסלים (34 זוגות ארוכים)
const VW = 1000;
const gridPen = (lw: number, step = 50, t = 12): PlanVector["pens"][0] => {
  const h: [number, number, number][] = [], v: [number, number, number][] = [];
  for (let c = 100; c <= 900; c += step) { h.push([c - t / 2, 100, 900], [c + t / 2, 100, 900]); v.push([c - t / 2, 100, 900], [c + t / 2, 100, 900]); }
  return { lw, h, v };
};
const vecOf = (...pens: PlanVector["pens"]): PlanVector => ({ w: VW, h: VW, pens });
// הקריאה סוטה 7 פיקסלים מהקירות האמיתיים (y=100, y=500, x=100, x=600, x=900)
const vecRaw = () => ({
  rooms: [
    { kind: "living", name: "סלון", x1: 103, y1: 103, x2: 597, y2: 497 },
    { kind: "bedroom", x1: 603, y1: 103, x2: 897, y2: 497 },
  ],
  walls: [
    { kind: "exterior", x1: 100, y1: 107, x2: 900, y2: 107 },
    { kind: "exterior", x1: 100, y1: 507, x2: 900, y2: 507, openings: [{ kind: "window", x1: 200, y1: 507, x2: 300, y2: 507 }] },
    { kind: "exterior", x1: 107, y1: 100, x2: 107, y2: 500 },
    { kind: "interior", x1: 607, y1: 100, x2: 607, y2: 500, openings: [{ kind: "door", x1: 607, y1: 200, x2: 607, y2: 280 }] },
    { kind: "exterior", x1: 893, y1: 100, x2: 893, y2: 500 },
  ],
  dimensions: [
    { cm: 512, x1: 100, y1: 300, x2: 600, y2: 300 },
    { cm: 407, x1: 350, y1: 100, x2: 350, y2: 500 },
    { cm: 302, x1: 600, y1: 300, x2: 900, y2: 300 },
  ],
  north_deg: null, apartment_sqm: null, balcony_sqm: null,
});

test("parsePlanVector: מידות אחרות או קווים פגומים נדחים, ועודף נחתך", () => {
  const ok = vecOf(gridPen(13));
  assert.ok(parsePlanVector(ok, VW, VW));
  assert.equal(parsePlanVector(ok, 1200, VW), null, "תמונה אחרת");
  assert.equal(parsePlanVector({ w: VW, h: VW, pens: "x" }, VW, VW), null);
  assert.equal(parsePlanVector(null, VW, VW), null);
  assert.equal(parsePlanVector({ w: VW, h: VW, pens: [{ lw: 1, h: [[1, 2]], v: [["a", 1, 2]] }] }, VW, VW), null, "בלי קו תקין");
  const dirty = parsePlanVector({ w: VW, h: VW, pens: [{ lw: 3, h: [[10, 5, 9], [NaN, 0, 5], [5000, 0, 9], [20, 9, 5], ...gridPen(0).h], v: gridPen(0).v }] }, VW, VW)!;
  assert.equal(dirty.pens[0].h.length, gridPen(0).h.length + 1, "הקו התקין [10,5,9] נשאר, ושלוש הפגומות נזרקו");
  const many = parsePlanVector({ w: VW, h: VW, pens: Array.from({ length: 12 }, (_, i) => gridPen(i + 1)) }, VW, VW)!;
  assert.equal(many.pens.length, 6, "עד שישה עטים");
});

test("vectorWalls: העט הכבד שיש בו קירות, לא העט עם הכי הרבה זוגות", () => {
  // עט דק עם 160 קווים (רשת צפופה) מול עט כבד עם קירות: הכבד נבחר
  assert.equal(vectorWalls(vecOf(gridPen(1, 25, 12), gridPen(13)), 1)?.pen, 13);
  // עט כבד בלי קירות (חמישה קווים בלבד): נופלים לעט הבא
  const few = { lw: 13, h: [[100, 100, 900], [112, 100, 900]] as [number, number, number][], v: [[100, 100, 900], [112, 100, 900], [300, 100, 900], [312, 100, 900]] as [number, number, number][] };
  assert.equal(vectorWalls(vecOf(few, gridPen(5)), 1)?.pen, 5);
  assert.equal(vectorWalls(vecOf(few), 1), null, "אין עט קירות");
  assert.equal(vectorWalls(vecOf(gridPen(13)), 0), null, "בלי קנה מידה");
});

test("buildModel עם וקטור: קירות וחדרים מוצמדים, וקנה המידה מצלעות החדרים", () => {
  const vec = vecOf(gridPen(13));
  const base = buildModel(vecRaw(), VW, VW);
  const { model, settings } = buildModel(vecRaw(), VW, VW, null, vec);
  const hs = model.walls.filter((w) => w.h !== undefined).map((w) => w.h).sort();
  const vs = model.walls.filter((w) => w.v !== undefined).map((w) => w.v).sort();
  assert.deepEqual(hs, [100, 500], "הקירות האופקיים על מרכז הקיר");
  assert.deepEqual(vs, [100, 600, 900]);
  assert.deepEqual(model.rooms[0].r[0], [106, 106, 594, 494], "החדר על פני הקירות");
  assert.deepEqual(model.rooms[1].r[0], [606, 106, 894, 494]);
  assert.deepEqual(base.model.rooms[0].r[0], [103, 103, 597, 497], "בלי וקטור: כמו שנקרא");
  assert.equal(settings.vector?.used, true);
  assert.equal(settings.vector?.walls_snapped, 5);
  assert.equal(settings.vector?.scale_from_rooms, true);
  assert.ok(Math.abs(settings.scale - 1.049) < 0.003, `scale ${settings.scale}`);
  assert.ok(base.settings.scale < 1.03, "הקריאה לבדה: קנה מידה גס");
  assert.equal(base.settings.vector, undefined, "בלי וקטור אין שדה");
  // הפתח של החלון נשאר על הקיר שזז, בתוך טווחו
  const win = model.walls.find((w) => w.h === 500)!;
  assert.deepEqual(win.o, [["w", 200, 300]]);
});

test("buildModel עם וקטור שאין בו קירות: המודל זהה לזה בלי וקטור", () => {
  const base = buildModel(vecRaw(), VW, VW);
  const weak = buildModel(vecRaw(), VW, VW, null, vecOf({ lw: 1, h: [[10, 0, 50], [20, 0, 50], [30, 0, 50], [40, 0, 50]], v: [] }));
  assert.deepEqual(weak.model, base.model);
  assert.equal(weak.settings.vector?.used, false);
  assert.equal(weak.settings.scale, base.settings.scale);
});

test("buildModel עם וקטור: שני חדרים מסכימים אינם מספיקים לשינוי קנה המידה", () => {
  const raw = vecRaw();
  raw.dimensions = raw.dimensions.slice(0, 2);
  const { settings } = buildModel(raw, VW, VW, null, vecOf(gridPen(13)));
  assert.equal(settings.vector?.scale_from_rooms, false);
  assert.ok(settings.scale < 1.03);
});

test("buildModel עם וקטור: מידה חריגה אחת אינה פוסלת את קנה המידה מצלעות החדרים", () => {
  const raw = vecRaw();
  raw.dimensions.push({ cm: 520, x1: 100, y1: 200, x2: 600, y2: 200 });   // מידה שגויה: 520 על צלע שנמדדת 488
  const { settings } = buildModel(raw, VW, VW, null, vecOf(gridPen(13)));
  assert.equal(settings.vector?.scale_from_rooms, true);
  assert.ok(Math.abs(settings.scale - 1.049) < 0.003, `scale ${settings.scale}`);
});

test("snapEnd: רק קיר ניצב שחוצה את קו הקיר סוגר אותו", () => {
  const perp = [{ c: 490, t: 12, a: 400, b: 600 }, { c: 505, t: 12, a: 80, b: 120 }];
  assert.equal(snapEnd(500, 100, perp, 22), 505, "הקיר ב-x=490 קיים רק ב-y=400..600");
  assert.equal(snapEnd(500, 500, perp, 22), 490);
  assert.equal(snapEnd(500, 300, perp, 22), null);
});

test("vectorWalls: קלט צפוף מאוד אינו יוצר יותר מ-20,000 זוגות", () => {
  // 2000 קווים כל 0.6 פיקסל, בקנה מידה קטן (טווח עובי הקיר רחב בפיקסלים): בלי תקרה אלה מאות אלפי זוגות
  const lines: [number, number, number][] = Array.from({ length: 2000 }, (_, i) => [100 + i * 0.6, 100, 900]);
  const vw = vectorWalls(vecOf({ lw: 13, h: lines, v: lines }), 0.25);
  assert.ok(vw);
  assert.ok(vw.wh.length <= 20_000 && vw.wv.length <= 20_000, `${vw.wh.length} / ${vw.wv.length}`);
});

test("buildModel: ח.כביסה הוא חדר סגור גם כשהמודל אמר service, ומ.כביסה נשארת מרפסת שירות", () => {
  const read = (name: string, kind = "service") => {
    const raw = penthouse();
    Object.assign(raw.rooms[5] as Record<string, unknown>, { name, kind });   // החדר מסוג service בפנטהאוז
    return buildModel(raw, PH_W, PH_H).model.rooms.find((r) => r.name === name)!;
  };
  for (const name of ["ח.כביסה", "חדר כביסה", "כביסה"]) {
    const r = read(name);
    assert.ok(r.id.startsWith("laundry") && !r.nc && !r.svc, `${name}: עם תקרה ובתוך הדירה`);
  }
  for (const name of ["מ.כביסה", "מרפסת שירות"]) {
    for (const kind of ["service", "laundry"]) {
      const r = read(name, kind);
      assert.ok(r.id.startsWith("service") && r.nc && r.svc, `${name} (${kind}): פתוחה`);
    }
  }
});

// ---- קירות מהפיקסלים: דירת 4 חדרים אמיתית. הקריאה האוטומטית של 28.11.2026 (סריקה מוסטת 8 פיקסלים), המדידה מהדפדפן, ומודל שתוקן ביד ----
const planSet = (f: string) => JSON.parse(readFileSync(new URL(`./plan_set/${f}`, import.meta.url), "utf8"));
type AnyWall = { t: string; h?: number; v?: number; a: number; b: number; o?: [string, number, number][] };
const apt4 = () => {
  const auto = planSet("apt4.auto.json"), W4 = 1080, H4 = 749, X = (v: number) => v / W4 * 1000, Y = (v: number) => (v - 8) / H4 * 1000;
  const seg = (w: AnyWall, a: number, b: number) => w.h !== undefined ? { x1: X(a), y1: Y(w.h), x2: X(b), y2: Y(w.h) } : { x1: X(w.v!), y1: Y(a), x2: X(w.v!), y2: Y(b) };
  const raw = {
    rooms: auto.rooms.map((r: { id: string; name: string; r: number[][] }) => ({ kind: r.id.replace(/\d+$/, ""), name: r.name, x1: X(r.r[0][0]), y1: Y(r.r[0][1]), x2: X(r.r[0][2]), y2: Y(r.r[0][3]) })),
    walls: auto.walls.map((w: AnyWall) => ({
      kind: { ext: "exterior", int: "interior", rail: "railing" }[w.t], ...seg(w, w.a, w.b),
      openings: (w.o ?? []).map((o) => ({ kind: { d: "door", w: "window", s: "sliding" }[o[0]], ...seg(w, o[1], o[2]) })),
    })),
    // הקריאה של אז לא שמרה את דלת הכניסה בנפרד: כאן היא במקומה בתוכנית
    entrance: { x1: 587 / W4 * 1000, y1: 353 / H4 * 1000, x2: 641 / W4 * 1000, y2: 353 / H4 * 1000 },
  };
  return { raw: raw as Record<string, unknown>, W4, H4, px: parsePlanPixels(planSet("apt4.pixels.json"), W4, H4)! };
};
/** איזה חלק מאורך הקירות של A יושב על קיר של B, עד 8 פיקסלים */
const onWalls = (A: AnyWall[], B: AnyWall[]) => {
  let hit = 0, all = 0;
  for (const w of A) for (let x = w.a; w.t !== "rail" && x <= w.b; x += 4) {
    all++;
    if (B.some((q) => q.t !== "rail" && (q.h !== undefined) === (w.h !== undefined) && Math.abs((q.h ?? q.v!) - (w.h ?? w.v!)) <= 8 && x >= q.a - 8 && x <= q.b + 8)) hit++;
  }
  return hit / all;
};
const windows = (ws: AnyWall[]) => ws.flatMap((w) => (w.o ?? []).filter((o) => o[0] !== "d")).length;

test("קירות מהפיקסלים: דירה אמיתית מתקרבת למודל שתוקן ביד, מול הקריאה לבדה", () => {
  const { raw, W4, H4, px } = apt4(), t = planSet("apt4.truth.json"), truth = (t.model ?? t).walls as AnyWall[];
  const alone = buildModel(raw, W4, H4).model.walls as AnyWall[], full = buildModel(raw, W4, H4, null, null, px);
  const got = full.model.walls as AnyWall[];
  assert.ok(full.settings.pixels?.used && isPlanModel(full.model));
  assert.ok(onWalls(truth, alone) < 0.75, "בלי מדידה חסרים קירות");
  assert.ok(onWalls(truth, got) >= 0.9 && onWalls(got, truth) >= 0.9, `${onWalls(truth, got)} / ${onWalls(got, truth)}`);
  assert.ok(windows(alone) <= 3 && windows(got) === windows(truth), `${windows(alone)} / ${windows(got)}`);
  // קנה המידה משטח כתוב (118.34 מ"ר) סופר גם את החלקים המשניים של חדר בצורת L: 2.035 במודל המתוקן
  const scale = buildModel({ ...raw, apartment_sqm: 118.34 }, W4, H4, null, null, px).settings.scale;
  assert.ok(Math.abs(scale / 2.035 - 1) < 0.08, `scale ${scale}`);
  // מכל חדר מגיעים לסלון דרך דלתות: לחדר ההורים יש דלת שאינה של הרחצה שלו
  const ds = (n: string) => got.filter((w) => w.t === "int").flatMap((w) => (w.o ?? []).filter((o) => o[0] === "d").map((o) => w.h !== undefined ? [(o[1] + o[2]) / 2, w.h] : [w.v!, (o[1] + o[2]) / 2]))
    .filter(([x, y]) => full.model.rooms.some((r) => r.id.startsWith(n) && r.r.some((q) => x >= q[0] - 2 && x <= q[2] + 2 && y >= q[1] - 2 && y <= q[3] + 2))).length;
  assert.ok(ds("master") >= 2, `דלתות להורים: ${ds("master")}`);
  // החדרים שנקראו נשארו, בשמם
  for (const r of raw.rooms as { name: string }[]) assert.ok(full.model.rooms.some((x) => x.name === r.name), r.name);
});

test("קירות מהפיקסלים: מה שנשען על החדרים ממשיך לעבוד (ריהוט, מזהים, כניסה, גרעין, אזורים)", () => {
  const { raw, W4, H4, px } = apt4(), A = { ...raw, apartment_sqm: 118.34 };
  const X = (v: number) => v / W4 * 1000, Y = (v: number) => v / H4 * 1000, box = (a: number, b: number, c: number, d: number) => ({ x1: X(a), y1: Y(b), x2: X(c), y2: Y(d) });
  const run = (o: Record<string, unknown>) => buildModel({ ...A, ...o }, W4, H4, null, null, px).model;
  const base = run({});
  // סלון בצורת L: המלבן הראשון הוא הגדול שנכנס בו ולא רצועה, ולכן יש ספה
  const living = base.rooms.find((r) => r.id.startsWith("living"))!, q0 = living.r[0];
  assert.ok(q0[3] - q0[1] > 200 && q0[2] - q0[0] > 200, String(q0));
  assert.ok(base.furniture.some((f) => f[0] === "sofa"));
  for (const r of base.rooms) for (const [i, p] of r.r.entries()) for (const q of r.r.slice(i + 1)) {
    assert.ok(Math.min(p[2], q[2]) <= Math.max(p[0], q[0]) || Math.min(p[3], q[3]) <= Math.max(p[1], q[1]), `חפיפה בתוך ${r.id}`);
  }
  // מסדרון שהמדידה מוסיפה אינו לוקח מזהה של מסדרון שנקרא
  const ids = run({ rooms: (A.rooms as { kind: string }[]).map((r) => r.kind === "storage" ? { ...r, kind: "corridor" } : r) }).rooms.map((r) => r.id);
  assert.ok(ids.includes("corridor1") && ids.includes("corridor2"), String(ids));
  assert.equal(new Set(ids).size, ids.length);
  // כניסה שנקראה כמה פיקסלים בתוך חלון: החלון (628-697) נשאר חלון, והדלת ברוחב של דלת
  const top = run({ entrance: box(690, 73, 745, 73) }).walls.filter((w) => w.h !== undefined && Math.abs(w.h - 73) < 4).flatMap((w) => w.o ?? []);
  const door = top.find((o) => o[0] === "d")!;
  assert.ok(door && door[2] - door[1] < 60, String(door));
  assert.ok(top.some((o) => o[0] === "w" && o[1] < 640 && o[2] > 670), JSON.stringify(top));
  // גרעין שנקרא מחוץ לקירות שנמדדו נשאר
  assert.ok(run({ core: [box(500, 382, 650, 452)] }).solids.length > 0);
  // אזור שנקרא מחוץ לסלון נכנס אליו, ואיתו התווית
  const lab = run({ zones: [{ kind: "dining", ...box(500, 250, 600, 330) }] }).labels.find((l) => l[0] === "פינת אוכל")!;
  assert.ok(living.r.some((q) => lab[1] - 40 >= q[0] && lab[1] <= q[2] && lab[2] >= q[1] && lab[2] <= q[3]), String(lab));
});

test("קירות מהפיקסלים: בלי אף חדר להשוות אליו חוזרים לקריאה, ולא לציון שאינו מספר", () => {
  const { px } = apt4();
  assert.equal(modelFromPixels(px, [], [], [], [], 2), null);
  const only = modelFromPixels(px, [{ id: "balcony1", name: "מרפסת", f: "wood", bal: true, r: [[5000, 5000, 5100, 5100]] }] as never, [], [], [], 2);
  assert.ok(only === null || Number.isFinite(only.info.fit), String(only?.info.fit));
});

test("קירות מהפיקסלים: מספיקים גם כשהמודל לא קרא אף קיר, ובלעדיהם זו עדיין שגיאה", () => {
  const { raw, W4, H4, px } = apt4();
  raw.walls = [];
  assert.throws(() => buildModel(raw, W4, H4), PlanReadError);
  assert.ok(buildModel(raw, W4, H4, null, null, px).model.walls.length > 20);
});

test("קירות מהפיקסלים: מדידה שאינה של התוכנית הזו לא משנה את הקריאה", () => {
  const { raw, W4, H4, px } = apt4();
  const far = { ...px, walls: px.walls.map((w) => ({ ...w, c: w.c * 0.1, a: w.a * 0.1, b: w.b * 0.1 })) };
  const m = buildModel(raw, W4, H4, null, null, far);
  assert.equal(m.settings.pixels?.used, false);
  assert.deepEqual(m.model, buildModel(raw, W4, H4).model);
});

test("parsePlanPixels: קלט לא אמין הוא null, ופס פגום נזרק לבדו", () => {
  const walls = Array.from({ length: 6 }, (_, i) => [i % 2, 100 + i * 50, 100, 600, 10]);
  const ok = { w: 1000, h: 800, ext: 10, walls };
  assert.equal(parsePlanPixels({ ...ok, walls: [...walls, [2, 1, 1, 9, 1], [0, NaN, 0, 50, 5], "x", [0, 5000, 0, 50, 5]] }, 1000, 800)!.walls.length, 6);
  for (const bad of [null, "x", {}, { ...ok, w: 500 }, { ...ok, ext: 0 }, { ...ok, ext: 900 }, { ...ok, walls: walls.slice(1) }, { ...ok, walls: "x" }]) {
    assert.equal(parsePlanPixels(bad, 1000, 800), null);
  }
});

test("modelFromPixels: קלט צפוף מאוד נדחה מהר, ואינו נתקע", () => {
  const walls = Array.from({ length: 400 }, (_, i) => ({ v: i % 2 === 1, c: 20 + i * 4.9, a: 0, b: 1900, t: 6 }));
  const from = Date.now();
  assert.equal(modelFromPixels({ w: 2000, h: 2000, ext: 10, walls }, [], [], [], [], 1), null);
  // ומתחת לתקרה: 120 על 120 קירות מלאים הם 14,000 אזורים של תא אחד. מעבר על הרשת כולה לכל אזור לקח 11 שניות, יותר ממה שהפונקציה מקבלת
  const cross = Array.from({ length: 240 }, (_, i) => ({ v: i % 2 === 1, c: 20 + (i >> 1) * 16, a: 0, b: 2000, t: 6 }));
  modelFromPixels({ w: 2000, h: 2000, ext: 6, walls: cross }, [], [], [], [], 1);
  assert.ok(Date.now() - from < 2000, `${Date.now() - from}ms`);
});

test("scaleFromDims: הערך שלפחות שלוש מידות מסכימות עליו, ומידה שגויה אינה מזיזה אותו", () => {
  const rooms = [[0, 0, 210, 160], [220, 0, 400, 160], [0, 170, 310, 400]].map((q, i) => ({ id: `r${i}`, name: "", f: "wood" as const, r: [q as [number, number, number, number]] }));
  const dims = [{ cm: 400, hz: true, x: 100, y: 80 }, { cm: 300, hz: false, x: 100, y: 80 }, { cm: 340, hz: true, x: 310, y: 80 }, { cm: 500, hz: true, x: 150, y: 280 }];
  assert.equal(scaleFromDims(dims, rooms, 10, 1.8), 2);
  assert.equal(scaleFromDims(dims.slice(0, 2), rooms, 10, 1.8), null);
});

console.log(`✓ ${passed} בדיקות של plan-model עברו`);
