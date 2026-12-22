// החללים שהפרסום של חבילת הסיורים בונה (tourScenes ב-_shared/tour-publish.ts), על דירה 19 מהמתכנן האמיתי.
//   node --experimental-strip-types scripts/tour_publish_test.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { MAX_SCENES, tourScenes } from "../supabase/functions/_shared/tour-publish.ts";
import { planShots, type Shot } from "../supabase/functions/_shared/tour-shots.ts";

const fx = JSON.parse(fs.readFileSync(new URL("./fixtures/tour_shots_apt19.json", import.meta.url), "utf8"));
const shots = planShots(fx.model, fx.settings).shots;
const files = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { pano: `${id}.jpg`, audio: `${id}.mp3` }]));
const ids = shots.map((s) => s.id);

const full = tourScenes(shots, files(ids));
assert.equal(Object.keys(full.scenes).length, 14);
assert.equal(full.initial, "living");
assert.deepEqual(full.unreachable, []);
for (const [id, s] of Object.entries(full.scenes)) {
  assert.ok(s.hotSpots.length > 0, id);
  for (const h of s.hotSpots) {
    assert.ok(full.scenes[h.sceneId], `${id} -> ${h.sceneId}`);
    assert.ok([h.yaw, h.targetYaw, s.yaw].every((v) => v >= -180 && v <= 180), `${id}: ${h.yaw} ${h.targetYaw}`);
  }
  // תגיות זהות באותו חלל אינן אומרות לאן הולכים
  assert.equal(new Set(s.hotSpots.map((h) => h.text)).size, s.hotSpots.length, id);
}
assert.deepEqual([full.scenes.bed1.title, full.scenes.bed2.title], ["חדר שינה 1", "חדר שינה 2"]);
assert.equal(full.scenes.hall.title, "מסדרון");
assert.deepEqual(full.scenes.bath.info?.features, ["אמבטיה"]);
assert.ok(full.scenes.living.info?.features?.includes("יציאה למרפסת"));
// נכנסים לחדר עם הגב לדלת: הכיוון ההפוך מהתגית שחוזרת
const back = full.scenes.wc.hotSpots.find((h) => h.sceneId === "hall")!.yaw;
const into = full.scenes.hall.hotSpots.find((h) => h.sceneId === "wc")!.targetYaw;
assert.equal(Math.abs(back - into), 180);

// נקודה שלא אושרה: גם התגיות אליה יורדות, ומה שמאחוריה מדווח
const noHall = tourScenes(shots, files(ids.filter((id) => id !== "hall")));
assert.ok(!noHall.scenes.hall && !noHall.scenes.living.hotSpots.some((h) => h.sceneId === "hall"));
assert.ok(noHall.unreachable.includes("wc") && !noHall.unreachable.includes("kitchen"));
// בלי קריינות אין שדה audio, ובלי כלום אין פתיחה
assert.ok(!("audio" in tourScenes(shots, { living: { pano: "x.jpg" } }).scenes.living));
assert.equal(tourScenes(shots, {}).initial, null);
// נקודה שנייה באותו חלל אינה "סלון 2"
const two = [{ ...shots[0], space: 0 }, { ...shots[0], id: "living_2", order: 1, space: 0, links: [] }] as Shot[];
assert.equal(tourScenes(two, files(["living", "living_2"])).scenes.living_2.title, "סלון");

// החוזה עם הדף: מה שמתפרסם עובר את הסינון האמיתי של assets/property.js בלי לאבד חלל, קריינות, כרטיס או תגית
const js = fs.readFileSync(new URL("../assets/property.js", import.meta.url), "utf8");
const from = js.indexOf("function tourPanoFile("), to = js.indexOf("/* הסיור כפי שנבנה ל-#tourViewer");
assert.ok(from > 0 && to > from);
const P = "https://x.supabase.co/storage/v1/object/public/property-tours/";
const sanitize = new Function("TOUR_PUBLIC_PREFIX", `${js.slice(from, to)}; return sanitizeTourScenes;`)(P);
const dir = `${P}pkg/b5099ebf-3480-4289-874d-8d4404f7c6ca/e54de367-mabc12-`;
const live = tourScenes(shots, Object.fromEntries(ids.map((id) => [id, { pano: `${dir}${id}.jpg`, audio: `${dir}${id}.mp3` }]))).scenes;
const shown = sanitize(live);
assert.equal(shown.length, ids.length);
for (const s of shown) {
  assert.equal(s.audio, live[s.id].audio);
  assert.equal(s.hotSpots.length, live[s.id].hotSpots.length, s.id);
  assert.deepEqual(s.info?.features ?? [], live[s.id].info?.features ?? []);
}
const many = Array.from({ length: MAX_SCENES }, (_, i) => ({ ...shots[0], id: `r_${i}`, order: i, links: [] })) as Shot[];
assert.equal(sanitize(tourScenes(many, Object.fromEntries(many.map((s) => [s.id, { pano: `${dir}${s.id}.jpg` }]))).scenes).length, MAX_SCENES);
console.log("✓ tour publish");
