// בדיקת הליבה של הבחירה האוטומטית להדמיית הסביבה (supabase/functions/_shared/area-auto.ts).
// הרצה: node --experimental-strip-types scripts/area_auto_test.ts
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import {
  type Candidate, cityVariants, cleanName, MAX_POIS, moeCandidates, moePlaces, osmCandidates, osmCat, pickPois,
  readTilePois, tilesAround, tileToLngLat, tileXY, walkMin, RULE_REV,
} from "../supabase/functions/_shared/area-auto.ts";

const LAT = 32.6107, LNG = 35.295;
// מועמד במרחק נתון (מטרים צפונה), כדי שהמרחקים בבדיקה יהיו ידועים
const at = (k: string, n: string, d: number, extra: Partial<Candidate> = {}): Candidate =>
  ({ k, n, lat: LAT + d / 111320, lng: LNG, src: "osm", d, ...extra });

// --- 11 דקות הליכה: הגבול לפי אותו עיגול שהדף מציג ---
assert.equal(walkMin(700), 11);
assert.equal(walkMin(715), 12);
{
  const got = pickPois([at("park", "קרוב", 700), at("park", "רחוק", 715)], []);
  assert.deepEqual(got.map((p) => p.n), ["קרוב"], "נקודה של 12 דקות אינה נכנסת");
}

// --- חובה: אחת מכל ארבע הקטגוריות גם כשהן הרחוקות ביותר ---
{
  const gardens = Array.from({ length: 12 }, (_, i) => at("edu", "גן " + i, 50 + i * 10, { src: "moe" }));
  const got = pickPois(
    [at("park", "פארק", 690), at("worship", "בית כנסת", 695), at("shop", "סופר", 698)],
    gardens.concat([at("edu", "בית ספר", 699, { src: "moe", school: true })]),
  );
  assert.equal(got.length, MAX_POIS);
  for (const k of ["park", "worship", "shop"]) assert.ok(got.some((p) => p.k === k), "חסרה קטגוריה " + k);
  assert.ok(got.some((p) => p.n === "בית ספר"), "בית ספר קודם לגן בחובה, גם כשגנים קרובים יותר");
}

// --- סבבים: שכונה מלאה גנים אינה מציגה רק גנים ---
{
  const moe = Array.from({ length: 10 }, (_, i) => at("edu", "גן " + i, 100 + i, { src: "moe" }));
  const osm = [at("health", "בית מרקחת", 600), at("sport", "ספרייה", 610), at("bus", "תחנת רכבת עפולה", 620),
    at("park", "פארק א", 300), at("park", "פארק ב", 310), at("shop", "סופר", 400)];
  const got = pickPois(osm, moe);
  assert.equal(got.length, MAX_POIS);
  for (const k of ["health", "sport", "bus", "park", "shop", "edu"]) assert.ok(got.some((p) => p.k === k), "חסרה " + k);
  const d = got.map((p) => Math.round((p.lat - LAT) * 111320));
  assert.deepEqual(d, d.slice().sort((a, b) => a - b), "הרשימה חוזרת לפי מרחק");
}

// --- כפילויות: אותו שם באותה קטגוריה, ומוסד מהמפה ליד מוסד של המשרד ---
{
  const got = pickPois(
    [at("edu", "בית ספר אלון (מהמפה)", 210), at("park", "גן העיר", 100), at("park", "גן העיר", 400)],
    [at("edu", "אלון", 200, { src: "moe", school: true })],
  );
  assert.deepEqual(got.map((p) => p.n), ["גן העיר", "אלון"]);
  assert.equal(got[1].src, "moe");
}
assert.deepEqual(pickPois([], []), [], "אין מועמדים: רשימה ריקה, לא שגיאה");

// --- גרסת הכלל בקוד שווה לגרסה האחרונה שהוגדרה במסד ---
{
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const revs = readdirSync(dir).sort().flatMap((f) => {
    const m = /function public\.property_area_auto_rev_current\(\)[\s\S]*?select (\d+)::smallint/.exec(readFileSync(new URL(f, dir), "utf8"));
    return m ? [Number(m[1])] : [];
  });
  assert.equal(RULE_REV, revs.at(-1), "RULE_REV ב-area-auto.ts מול property_area_auto_rev_current() במיגרציה האחרונה");
}

// --- אותו מקום בכמה רשומות של המפה תופס מקום אחד ---
{
  const got = pickPois([at("park", "שדרת ארלוזורוב", 120), at("park", "שדרת ארלוזורוב/פארק הרכבת", 170),
    at("park", "פארק הרכבת", 200), at("park", "גן הבנים", 300), at("shop", "פארק הרכבת", 210)], []);
  assert.deepEqual(got.map((p) => p.k + ":" + p.n), ["park:שדרת ארלוזורוב", "park:פארק הרכבת", "shop:פארק הרכבת", "park:גן הבנים"]);
  // שם זהה במרחק גדול הוא סניף אחר
  assert.equal(pickPois([at("shop", "ויקטורי", 100), at("shop", "ויקטורי", 600)], []).length, 2);
  // השוואה מלאה ולא הכלה: גן קרוב אינו מוחק בית ספר ששמו מכיל את שמו, ורשת אינה הסניף שלה
  const names = pickPois([at("shop", "שופרסל", 200), at("shop", "שופרסל דיל", 360)],
    [at("edu", "תמר", 100, { src: "moe" }), at("edu", "איתמר בן אבי", 350, { src: "moe", school: true }),
      at("edu", "תמר", 300, { src: "moe", school: true })]).map((p) => p.n);
  assert.deepEqual(names, ["תמר", "שופרסל", "תמר", "איתמר בן אבי", "שופרסל דיל"]);
}

// --- קטגוריות: בית תפילה נכנס רק כשהוא מסומן יהודי ---
assert.equal(osmCat("place_of_worship", "jewish"), "worship");
assert.equal(osmCat("place_of_worship", "muslim"), null);
assert.equal(osmCat("place_of_worship", ""), null);
assert.equal(osmCat("grocery", "supermarket"), "shop");
assert.equal(osmCat("grocery", "convenience"), null);
assert.equal(osmCat("railway", "station"), "bus");
assert.equal(osmCat("bus", "bus_stop"), null);

// --- השם נשמר כמו ב-property_area_save ---
assert.equal(cleanName("  <b>גן</b> — הדר\u0007 "), "bגן/b - הדר");
assert.equal(cleanName("א".repeat(60)).length, 40);
// חיתוך לפי תווים: חצי זוג תחליפי נדחה ב-jsonb, והנכס היה נכשל בכל ריצה
assert.equal(cleanName("א".repeat(39) + "🌳🌳"), "א".repeat(39) + "🌳");
assert.equal(cleanName("\u0085\u007f"), "", "תווי בקרה של המסד אינם שם");
assert.ok(cityVariants("תל אביב").includes("תל אביב - יפו"));
assert.ok(cityVariants("קרית שמונה").includes("קריית שמונה"));
assert.ok(cityVariants("תל אביב - יפו").includes("תל אביב-יפו"));

// --- משרד החינוך: רק גנים ובתי ספר עם קואורדינטות ---
{
  const itm = (x: number, y: number): [number, number] => [LNG + (x - 1000) / 94000, LAT + (y - 1000) / 111320];
  const got = moeCandidates(moePlaces([
    { SHEM_MOSAD: "גן רימון", TEUR_TAT_SUG_MISGERET: "גן ילדים", X: 1000, Y: 1100 },
    { SHEM_MOSAD: "יסודי אלון", TEUR_TAT_SUG_MISGERET: "בית ספר יסודי", X: "1000", Y: "1200" },
    { SHEM_MOSAD: "מרכז הדרכה", TEUR_TAT_SUG_MISGERET: "מרכז", X: 1000, Y: 1000 },
    { SHEM_MOSAD: "בלי מיקום", TEUR_TAT_SUG_MISGERET: "גן ילדים", X: 0, Y: 0 },
  ], itm), LAT, LNG);
  assert.deepEqual(got.map((c) => [c.n, !!c.school, Math.round(c.d)]), [["גן רימון", false, 100], ["יסודי אלון", true, 200]]);
}

// --- אריחים: הלוך ושוב, ומפענח על אריח שנבנה ביד ---
{
  const [fx, fy] = tileXY(LAT, LNG);
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const ll = tileToLngLat(tx, ty, (fx - tx) * 4096, (fy - ty) * 4096, 4096);
  assert.ok(Math.abs(ll[0] - LNG) < 1e-9 && Math.abs(ll[1] - LAT) < 1e-9);
  assert.ok(tilesAround(LAT, LNG, 800).some((t) => t[0] === tx && t[1] === ty));

  const enc = new TextEncoder();
  const varint = (n: number) => { const o: number[] = []; do { let b = n & 127; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
  const field = (no: number, body: number[]) => [...varint(no << 3 | 2), ...varint(body.length), ...body];
  const str = (s: string) => Array.from(enc.encode(s));
  const zig = (n: number) => n < 0 ? -n * 2 - 1 : n * 2;
  const px = Math.round((fx - tx) * 4096), py = Math.round((fy - ty) * 4096);
  const feature = [...field(2, [0, 0, 1, 1, 2, 2]), ...varint(3 << 3), 1, ...field(4, [...varint(9), ...varint(zig(px)), ...varint(zig(py))])];
  const layer = (name: string) => field(3, [
    ...field(1, str(name)), ...field(2, feature),
    ...field(3, str("class")), ...field(3, str("subclass")), ...field(3, str("name")),
    ...field(4, field(1, str("park"))), ...field(4, field(1, str("park"))), ...field(4, field(1, str("פארק הרכבת"))),
    ...varint(5 << 3), ...varint(4096),
  ]);
  const tile = new Uint8Array([...layer("building"), ...layer("poi")]);
  const pois = readTilePois(tile);
  assert.equal(pois.length, 1, "רק שכבת poi");
  assert.deepEqual(pois[0].props, { class: "park", subclass: "park", name: "פארק הרכבת" });
  const cand = osmCandidates([{ tx, ty, pois }], LAT, LNG);
  assert.equal(cand.length, 1);
  assert.equal(cand[0].k, "park");
  assert.ok(cand[0].d < 5, "הנקודה חוזרת למקום שממנו קודדה");
}

// --- בית ספר מהמפה מסומן, וגן מהמפה לא: "בית ספר אחד לפחות" חל גם בלי רשומה של המשרד ---
{
  const [fx, fy] = tileXY(LAT, LNG);
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const poi = (cls: string, sub: string, name: string, dy: number) =>
    ({ px: (fx - tx) * 4096, py: (fy - ty) * 4096 - dy, ext: 4096, props: { class: cls, subclass: sub, name } });
  const cand = osmCandidates([{ tx, ty, pois: [poi("school", "kindergarten", "גן מהמפה", 100), poi("school", "school", "תיכון מהמפה", 900)] }], LAT, LNG);
  assert.deepEqual(cand.map((c) => [c.n, !!c.school]), [["גן מהמפה", false], ["תיכון מהמפה", true]]);
  const gardens = Array.from({ length: 12 }, (_, i) => at("edu", "גן " + i, 60 + i * 5, { src: "moe" }));
  const far = { ...cand[1], d: 690, lat: LAT + 690 / 111320, lng: LNG };
  assert.ok(pickPois([far], gardens).some((p) => p.n === "תיכון מהמפה"), "בית ספר מהמפה נכנס כחובה");
}

// --- אותן הגדרות בדפדפן ובשרת: הסוכן/ת פותח/ת את הרשימה בעורך ומצפה לראות את אותן נקודות ---
{
  const src = readFileSync(new URL("../assets/area3d.js", import.meta.url), "utf8");
  const grab = (name: string) => {
    const i = src.indexOf("function " + name + "(");
    assert.ok(i >= 0, name + " לא נמצאה ב-assets/area3d.js");
    let depth = 0, j = src.indexOf("{", i);
    for (;; j++) { if (src[j] === "{") depth++; else if (src[j] === "}" && --depth === 0) break; }
    return src.slice(i, j + 1);
  };
  const web = new Function(grab("osmCat") + grab("walkMin") + grab("cityVariants") + "return {osmCat,walkMin,cityVariants}")() as {
    osmCat: (p: { c: string; s: string }) => string | null; walkMin: (d: number) => number; cityVariants: (c: string) => string[];
  };
  for (const d of [0, 1, 30, 61, 123, 677, 700, 715, 1200]) assert.equal(web.walkMin(d), walkMin(d), "walkMin " + d);
  for (const c of ["עפולה", "קרית שמונה", "קריית גת", "תל אביב", "תל אביב - יפו", "מודיעין-מכבים-רעות", "נוף הגליל", 'פתח תקווה"']) {
    assert.deepEqual(web.cityVariants(c), cityVariants(c), "cityVariants " + c);
  }
  const pairs = [["railway", "station"], ["railway", "halt"], ["railway", "tram_stop"], ["park", "park"], ["park", "garden"],
    ["school", "school"], ["school", "kindergarten"], ["college", "college"], ["sports_centre", ""], ["swimming_pool", ""],
    ["stadium", ""], ["library", ""], ["town_hall", "community_centre"], ["town_hall", "townhall"], ["grocery", "supermarket"],
    ["grocery", "marketplace"], ["grocery", "convenience"], ["shop", "mall"], ["shop", "clothes"], ["hospital", ""],
    ["pharmacy", ""], ["doctors", ""], ["bus", "bus_stop"], ["restaurant", ""]];
  for (const [c, s] of pairs) assert.equal(web.osmCat({ c, s }), osmCat(c, s), `osmCat ${c}/${s}`);
  // ההבדל המכוון היחיד: בבחירה אוטומטית בית תפילה נכנס רק כשהוא מסומן יהודי
  assert.equal(web.osmCat({ c: "place_of_worship", s: "muslim" }), "worship");
  assert.equal(osmCat("place_of_worship", "muslim"), null);
  assert.equal(web.osmCat({ c: "place_of_worship", s: "jewish" }), osmCat("place_of_worship", "jewish"));
}

console.log("✓ area-auto: הבחירה, הקטגוריות, המפענח והתאמה לדפדפן");
