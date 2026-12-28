// ============================================================================
// הסביבה בתלת-ממד: בחירה אוטומטית של נקודות העניין (docs/area-3d.md)
//
// עד 27.12.2026 נקודות העניין נבחרו רק ביד, בעורך שב-/area3d?edit=1. מתוך 234
// נכסים זכאים, לשניים הייתה הדמיה: הסוכנים לא מצאו את העורך. מכאן שהמערכת
// בוחרת בעצמה, והסוכן/ת רק מתקן/ת.
//
// הקובץ הזה הוא הליבה, בלי Deno ובלי רשת: מפענח האריח, המיון לקטגוריות וכלל
// הבחירה. כך הוא נבדק ב-node (scripts/area_auto_test.ts), והפונקציה
// property-area-auto רק מביאה את הנתונים ושומרת.
//
// שלושה דברים שחייבים להישאר זהים ל-assets/area3d.js, כי הסוכן/ת פותח/ת את
// אותה רשימה בעורך ומצפה לראות את אותן נקודות:
//   * osmCat - אותו מיפוי משכבת ה-poi של OpenMapTiles, חוץ מבתי תפילה (למטה).
//   * walkMin - קו אווירי כפול 1.3, ב-80 מ' לדקה.
//   * cityVariants - הכתיבים של שם היישוב במאגר משרד החינוך.
// scripts/area_auto_test.ts משווה את שלושתם מול הקובץ של הדפדפן, כי הערה אינה ערובה.
// ============================================================================

export type Poi = { k: string; n: string; lat: number; lng: number; src: "osm" | "moe" };
export type Candidate = Poi & { d: number; school?: boolean };

export const MAX_POIS = 10;
/** עד כמה דקות הליכה נקודה נכנסת מעצמה (החלטת תומר, 27.12.2026). */
export const MAX_WALK_MIN = 11;
/** קטגוריות שחייבת להיות מהן נקודה אחת לפחות, כשיש כזו בטווח. */
export const REQUIRED = ["edu", "park", "worship", "shop"];
/** סדר הסבבים אחרי החובה: אחת מכל קטגוריה בכל סבב, כדי שעשרה גנים לא ימלאו את הרשימה. */
export const ROUND = ["edu", "park", "shop", "worship", "bus", "health", "sport"];
export const TILE_Z = 14;

export function walkMin(d: number): number {
  return Math.max(1, Math.round(d * 1.3 / 80));
}

// ---------------------------------------------------------------------------
// מפענח אריחי וקטור (MVT), שכבות ותכונות בלבד. העתק של המפענח ב-area3d.js.
// ---------------------------------------------------------------------------
class Pbf {
  p = 0;
  b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; }   // בלי parameter property: node מריץ את הקובץ בהסרת טיפוסים בלבד
  varint(): number {
    let v = 0, s = 1, x: number;
    do { x = this.b[this.p++]; v += (x & 127) * s; s *= 128; } while (x & 128);
    return v;
  }
  bytes(): Uint8Array {
    const n = this.varint(), st = this.p;
    this.p += n;
    return this.b.subarray(st, st + n);
  }
  skip(w: number) {
    if (w === 0) this.varint();
    else if (w === 1) this.p += 8;
    else if (w === 2) this.p += this.varint();
    else if (w === 5) this.p += 4;
    else throw new Error("wire");
  }
}
const TD = new TextDecoder();
function packed(b: Uint8Array): number[] {
  const r = new Pbf(b), o: number[] = [];
  while (r.p < b.length) o.push(r.varint());
  return o;
}
function readValue(b: Uint8Array): unknown {
  const r = new Pbf(b);
  let v: unknown = null;
  while (r.p < b.length) {
    const t = r.varint(), f = t >> 3, w = t & 7;
    if (f === 1) v = TD.decode(r.bytes());
    else if (f === 2) { v = new DataView(b.buffer, b.byteOffset + r.p, 4).getFloat32(0, true); r.p += 4; }
    else if (f === 3) { v = new DataView(b.buffer, b.byteOffset + r.p, 8).getFloat64(0, true); r.p += 8; }
    else if (f === 4 || f === 5) v = r.varint();
    else if (f === 6) { const z = r.varint(); v = (z % 2) ? -(z + 1) / 2 : z / 2; }
    else if (f === 7) v = !!r.varint();
    else r.skip(w);
  }
  return v;
}

export type TilePoi = { px: number; py: number; ext: number; props: Record<string, unknown> };

/** נקודות שכבת ה-poi באריח אחד: מיקום ביחידות האריח, והתכונות. */
export function readTilePois(buf: ArrayBuffer | Uint8Array): TilePoi[] {
  const r = new Pbf(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
  const out: TilePoi[] = [];
  while (r.p < r.b.length) {
    const t = r.varint();
    if ((t >> 3) !== 3) { r.skip(t & 7); continue; }
    const lb = r.bytes(), l = new Pbf(lb);
    let name = "", ext = 4096;
    const feats: Uint8Array[] = [], keys: string[] = [], vals: unknown[] = [];
    while (l.p < lb.length) {
      const lt = l.varint(), lf = lt >> 3;
      if (lf === 1) name = TD.decode(l.bytes());
      else if (lf === 2) feats.push(l.bytes());
      else if (lf === 3) keys.push(TD.decode(l.bytes()));
      else if (lf === 4) vals.push(readValue(l.bytes()));
      else if (lf === 5) ext = l.varint();
      else l.skip(lt & 7);
    }
    if (name !== "poi") continue;
    for (const fb of feats) {
      const f = new Pbf(fb);
      let tags: number[] = [], type = 0, geom: number[] = [];
      while (f.p < fb.length) {
        const ft = f.varint(), ff = ft >> 3;
        if (ff === 2) tags = packed(f.bytes());
        else if (ff === 3) type = f.varint();
        else if (ff === 4) geom = packed(f.bytes());
        else f.skip(ft & 7);
      }
      // נקודה: פקודת MoveTo אחת ואחריה שני ערכי זיגזג
      if (type !== 1 || geom.length < 3) continue;
      const zz = (n: number) => (n % 2) ? -(n + 1) / 2 : n / 2;
      const props: Record<string, unknown> = {};
      for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
      out.push({ px: zz(geom[1]), py: zz(geom[2]), ext, props });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// אריחים וקואורדינטות
// ---------------------------------------------------------------------------
export function tileXY(lat: number, lng: number, z = TILE_Z): [number, number] {
  const n = Math.pow(2, z);
  return [(lng + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n];
}
/** האריחים שמכסים רדיוס במטרים סביב הנקודה. */
export function tilesAround(lat: number, lng: number, meters: number, z = TILE_Z): Array<[number, number]> {
  const dLat = meters / 111320, dLng = meters / (111320 * Math.cos(lat * Math.PI / 180));
  const a = tileXY(lat + dLat, lng - dLng, z), b = tileXY(lat - dLat, lng + dLng, z);
  const out: Array<[number, number]> = [];
  for (let tx = Math.floor(a[0]); tx <= Math.floor(b[0]); tx++) {
    for (let ty = Math.floor(a[1]); ty <= Math.floor(b[1]); ty++) out.push([tx, ty]);
  }
  return out;
}
export function tileToLngLat(tx: number, ty: number, px: number, py: number, ext: number, z = TILE_Z): [number, number] {
  const n = Math.pow(2, z), x = (tx + px / ext) / n, y = (ty + py / ext) / n;
  return [x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI];
}
/** מרחק במטרים, בקירוב מישורי. מספיק לקילומטר סביב הנכס, וזהה לחישוב בדפדפן. */
export function metersBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const mlng = 111320 * Math.cos(lat1 * Math.PI / 180);
  return Math.hypot((lng2 - lng1) * mlng, (lat2 - lat1) * 111320);
}

// ---------------------------------------------------------------------------
// קטגוריות
// ---------------------------------------------------------------------------
/**
 * קטגוריה לנקודה בשכבת ה-poi, או null. כמו osmCat ב-area3d.js, עם הבדל אחד:
 * הקטגוריה מוצגת לגולש/ת כ"בתי כנסת", ולכן בבחירה אוטומטית נכנס רק בית תפילה
 * ש-OSM מסמן כיהודי. בעורך הסוכן/ת רואה את השם ומחליט/ה; כאן אין מי שיבדוק,
 * ומסגד או כנסייה תחת הכותרת "בתי כנסת" הם טעות שמתפרסמת.
 */
export function osmCat(c: string, s: string): string | null {
  if (c === "railway" && /station|halt/.test(s)) return "bus";
  if (c === "park" && s === "park") return "park";
  if (c === "school" || c === "college") return "edu";
  if (c === "place_of_worship") return s === "jewish" ? "worship" : null;
  if (c === "sports_centre" || c === "swimming_pool" || c === "stadium" || c === "library" ||
      (c === "town_hall" && s === "community_centre")) return "sport";
  if (c === "grocery" && /supermarket|marketplace/.test(s)) return "shop";
  if (c === "shop" && s === "mall") return "shop";
  if (c === "hospital" || c === "pharmacy" || c === "doctors") return "health";
  return null;
}

/** השם כפי ש-property_area_save שומרת אותו: בלי תגיות, בלי תווי בקרה, מקף רגיל, עד 40 תווים. */
export function cleanName(n: unknown): string {
  // גם \u007f-\u009f: ב-[[:cntrl:]] של המסד הם תווי בקרה, ושם שכולו כאלה היה מגיע לשם ריק ונדחה.
  const s = String(n ?? "").replace(/[<>\u0000-\u001f\u007f-\u009f]/g, "").replace(/[\u2013\u2014]/g, "-").trim();
  // לפי תווים ולא לפי יחידות קוד: חיתוך באמצע זוג תחליפי משאיר חצי תו, ו-jsonb דוחה אותו.
  return Array.from(s).slice(0, 40).join("").trim();
}

/** נקודות האריח כמועמדים: רק מה שיש לו שם וקטגוריה. */
export function osmCandidates(
  tiles: Array<{ tx: number; ty: number; pois: TilePoi[] }>, lat: number, lng: number,
): Candidate[] {
  const out: Candidate[] = [];
  for (const t of tiles) {
    for (const p of t.pois) {
      const c = String(p.props["class"] ?? ""), s = String(p.props["subclass"] ?? "");
      const k = osmCat(c, s);
      let n = cleanName(p.props["name:he"] || p.props["name"]);
      if (!k || !n) continue;
      if (c === "railway" && n.indexOf("רכבת") < 0) n = cleanName("תחנת רכבת " + n.replace(/\s*\(.*\)\s*$/, ""));
      const ll = tileToLngLat(t.tx, t.ty, p.px, p.py, p.ext);
      // ב-OpenMapTiles המחלקה school כוללת גם גנים (subclass = kindergarten)
      const school = c === "college" || (c === "school" && s !== "kindergarten");
      out.push({ k, n, lat: ll[1], lng: ll[0], src: "osm", d: metersBetween(lat, lng, ll[1], ll[0]),
        ...(k === "edu" && school ? { school: true } : {}) });
    }
  }
  return out;
}

/** הכתיבים של שם היישוב במאגר משרד החינוך ("קרית"/"קריית", מקף או רווח, גרשיים). */
export function cityVariants(city: string): string[] {
  const c = String(city || "").trim(), out = [c];
  const add = (v: string) => { if (out.indexOf(v) < 0) out.push(v); };
  // במאגר העיר רשומה רק כ"תל אביב - יפו", ובכתובות שלנו לרוב "תל אביב"
  if (/^תל[ -]אביב$/.test(c)) add("תל אביב - יפו");
  out.slice().forEach((v) => { add(v.replace(/קריית/g, "קרית")); add(v.replace(/קרית(?!ת)/g, "קריית")); });
  out.slice().forEach((v) => {
    const b = v.replace(/\s*-\s*/g, "-");
    add(b); add(b.replace(/-/g, " ")); add(b.replace(/-/g, " - ")); add(v.replace(/ /g, "-"));
  });
  out.slice().forEach((v) => {
    add(v.replace(/[״"]/g, '"').replace(/[׳']/g, "'"));
    add(v.replace(/[״"]/g, "״").replace(/[׳']/g, "׳"));
  });
  return out;
}

export type MoeRecord = { SHEM_MOSAD?: unknown; TEUR_TAT_SUG_MISGERET?: unknown; X?: unknown; Y?: unknown };

export type MoePlace = { n: string; lat: number; lng: number; school: boolean };

/**
 * רשומות משרד החינוך של עיר, מומרות פעם אחת: רק גנים ובתי ספר עם קואורדינטות. ההמרה מ-ITM
 * מגיעה מבחוץ (proj4 ב-Deno), כדי שהקובץ ירוץ גם ב-node. הפונקציה שומרת את התוצאה לכל
 * הנכסים של אותה עיר בריצה, ולכן ההמרה אינה חוזרת לכל נכס.
 */
export function moePlaces(records: MoeRecord[], itmToWgs84: (x: number, y: number) => [number, number]): MoePlace[] {
  const out: MoePlace[] = [];
  for (const r of records) {
    const x = Number(r.X), y = Number(r.Y), kind = String(r.TEUR_TAT_SUG_MISGERET ?? "");
    const n = cleanName(r.SHEM_MOSAD);
    if (!x || !y || !n || !/גן ילדים|בית ספר/.test(kind)) continue;
    const ll = itmToWgs84(x, y);
    if (!Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) continue;
    out.push({ n, lat: ll[1], lng: ll[0], school: /בית ספר/.test(kind) });
  }
  return out;
}

/** המוסדות כמועמדים לנכס אחד: עם המרחק ממנו. */
export function moeCandidates(places: MoePlace[], lat: number, lng: number): Candidate[] {
  return places.map((m) => ({ k: "edu", n: m.n, lat: m.lat, lng: m.lng, src: "moe" as const, school: m.school,
    d: metersBetween(lat, lng, m.lat, m.lng) }));
}

// ---------------------------------------------------------------------------
// הבחירה
// ---------------------------------------------------------------------------
/** גרסת כלל הבחירה. שינוי בכלל מעלה אותה כאן **וגם** ב-property_area_auto_rev_current() במיגרציה:
 *  השמירה כותבת את הגרסה שהקוד חישב לפיה, והתור מחזיר רשימות שגרסתן נמוכה מהנוכחית. */
export const RULE_REV = 2;

/**
 * אותו מקום בשתי רשומות: ב-OSM שדרה או פארק ארוך מופיעים כמה פעמים ("שדרת ארלוזורוב",
 * "שדרת ארלוזורוב/פארק הרכבת"), ושלוש שורות כאלה תפסו שלושה מעשרת המקומות. נחשב כפילות: אותה
 * קטגוריה, עד 400 מ' זה מזה, ושם זהה - כולו, או אחד החלקים שמשני צדי "/". השוואה מלאה ולא הכלה:
 * "תמר" אינו "איתמר בן אבי", ו"שופרסל" אינו "שופרסל דיל". בית ספר וגן אינם אותו מקום לעולם.
 * הרשימה ממוינת לפי מרחק מהנכס, ולכן הקרוב נשאר; שם זהה רחוק יותר הוא סניף אחר.
 */
export function samePlace(a: Candidate, b: Candidate): boolean {
  if (a.k !== b.k || !!a.school !== !!b.school || metersBetween(a.lat, a.lng, b.lat, b.lng) > 400) return false;
  const parts = (n: string) => n.split("/").map((x) => x.trim()).filter(Boolean);
  const pb = parts(b.n);
  return parts(a.n).some((x) => pb.includes(x));
}

/**
 * עד עשר נקודות מתוך המועמדים שבטווח 11 דקות הליכה.
 *
 *   1. מוסד חינוך מהמפה שיושב עד 150 מ' ממוסד של משרד החינוך נזרק (אותו בית ספר
 *      פעמיים), ואותו שם באותה קטגוריה נשאר פעם אחת, הקרוב.
 *   2. חובה: הקרוב ביותר מכל אחת מ-REQUIRED, כשיש. בחינוך בית ספר קודם לגן,
 *      כי הבקשה הייתה "בית ספר אחד לפחות" וגנים קרובים יש כמעט תמיד.
 *   3. השאר בסבבים: הקרוב הבא מכל קטגוריה, עד עשר. בלי זה שכונה עם שמונה גנים
 *      ברדיוס 300 מ' הייתה מציגה רק גנים.
 *
 * הסדר שחוזר הוא לפי מרחק: כך הרשימה נראית בעורך, וכך נבחרות התוויות.
 */
export function pickPois(osm: Candidate[], moe: Candidate[]): Poi[] {
  const near = (c: Candidate) => walkMin(c.d) <= MAX_WALK_MIN;
  const moeNear = moe.filter(near);
  const all = osm.filter(near)
    .filter((o) => o.k !== "edu" || !moe.some((m) => metersBetween(m.lat, m.lng, o.lat, o.lng) < 150))
    .concat(moeNear)
    .sort((a, b) => a.d - b.d);
  const pool: Candidate[] = [];
  for (const c of all) if (!pool.some((p) => samePlace(p, c))) pool.push(c);
  const byCat = new Map<string, Candidate[]>();
  for (const c of pool) {
    if (!byCat.has(c.k)) byCat.set(c.k, []);
    byCat.get(c.k)!.push(c);
  }
  const chosen: Candidate[] = [];
  const take = (c: Candidate | undefined) => {
    if (!c || chosen.length >= MAX_POIS) return;
    const list = byCat.get(c.k)!;
    list.splice(list.indexOf(c), 1);
    chosen.push(c);
  };
  for (const k of REQUIRED) {
    const list = byCat.get(k) || [];
    take(k === "edu" ? (list.find((c) => c.school) || list[0]) : list[0]);
  }
  for (let guard = 0; chosen.length < MAX_POIS && guard < MAX_POIS; guard++) {
    const before = chosen.length;
    for (const k of ROUND) take((byCat.get(k) || [])[0]);
    if (chosen.length === before) break;
  }
  return chosen.sort((a, b) => a.d - b.d).map((c) => ({
    k: c.k, n: c.n, lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6, src: c.src,
  }));
}
