// ============================================================================
// plan-vector.ts - קירות מדויקים מ-PDF וקטורי (docs/plan-3d-tour.md, "קירות מ-PDF וקטורי")
//
// קוד טהור, כמו plan-model.ts: בלי רשת ובלי מסד, ורץ ב-node בבדיקה.
//
// הדפדפן פותח את ה-PDF ב-pdf.js, מצייר אותו לתמונה ששולחים לקריאה, ומוציא מאותו עמוד את הקווים הישרים
// (אופקיים ואנכיים) לפי עובי העט, **באותם פיקסלים של התמונה**. כך הקירות מהווקטור יושבים על אותה מערכת קואורדינטות
// כמו מה שמודל הראייה קורא, ואין צורך בהמרה ובהערכת קנה מידה. בקובץ AutoCAD שנבדק (דירה 19) המידות הפנימיות שהווקטור נותן
// תאמו את כל 14 המידות הכתובות בסטייה של 0 ס"מ, מול 9 עד 15 ס"מ בקריאה מהתמונה.
//
// **הווקטור אינו מחליף את הקריאה, הוא מצמיד אותה.** שמות חדרים, דלתות, חלונות וריהוט נקראים מהתמונה, והקירות, קצותיהם
// וקצוות החדרים נמשכים לקו הקרוב מהווקטור. מה שאין לו קו תואם נשאר כמו שנקרא. הקלט מהדפדפן אינו אמין: הוא נבדק
// (parsePlanVector), וכל כשל בו הוא "בלי וקטור" ולא שגיאה: המודל נבנה מהקריאה, כמו תמיד.
// ============================================================================

/** קו ישר: [מיקום על הציר הניצב, מ, עד], בפיקסלים של תמונת התוכנית */
export type VecLine = [number, number, number];
export type VecPen = { lw: number; h: VecLine[]; v: VecLine[] };
export type PlanVector = { w: number; h: number; pens: VecPen[] };
/** קיר: שני קווים מקבילים בעובי קיר. c מרכז, t עובי, a..b הטווח המשותף */
export type VWall = { c: number; t: number; a: number; b: number };
import type { Opening, Rect, Room, Wall } from "./plan-model.ts";

export type VectorWalls = { pen: number; h: VecLine[]; v: VecLine[]; wh: VWall[]; wv: VWall[] };

/** מגבלות הבקשה. הלקוח (pdfVector ב-assets/tour3d.js) חותך לאותם מספרים: שומרים אותם זהים בשני הקבצים */
const MAX_VEC_PENS = 6, MAX_VEC_LINES = 2000;
/** הצמדה: עד כמה קו נקרא יכול לסטות מקו וקטורי, והטיית צלע חדר פנימה (כחצי עובי קיר). כוונון על קובץ אחד (דירה 19) */
const SNAP_TOL_CM = 22, END_TOL_K = 1.1, ROOM_BIAS_CM = 7, MIN_TOL_PX = 4;
/** תקרה לזוגות בכל קריאה ל-wallPairs: קלט עוין (אלפי קווים בצפיפות) יוצר מאות אלפי זוגות כשקנה המידה קטן והטווח בפיקסלים רחב */
const MAX_WALL_PAIRS = 20_000;
/** עובי קיר בס"מ, ומה נחשב קיר ארוך (לבחירת העט) */
const WALL_MIN_CM = 9, WALL_MAX_CM = 32, LONG_CM = 150, MIN_LONG_PAIRS = 20;

export const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function parseLines(x: unknown, lim: number): VecLine[] {
  if (!Array.isArray(x)) return [];
  const out: VecLine[] = [];
  for (const l of x.slice(0, MAX_VEC_LINES)) {
    if (!Array.isArray(l) || l.length !== 3 || !fin(l[0]) || !fin(l[1]) || !fin(l[2])) continue;
    if (l[0] < -5 || l[0] > lim + 5 || l[2] <= l[1]) continue;
    out.push([l[0], l[1], l[2]]);
  }
  return out;
}

/**
 * הווקטור שהדפדפן שלח, אחרי בדיקה. null אם אין בו שימוש: מידות שאינן של אותה תמונה (עד 2 פיקסלים),
 * או אין בו קווים. עטים מעל המקסימום וקווים מעל המקסימום נחתכים, ולא נדחים.
 */
export function parsePlanVector(x: unknown, imgW: number, imgH: number): PlanVector | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!fin(o.w) || !fin(o.h) || Math.abs(o.w - imgW) > 2 || Math.abs(o.h - imgH) > 2) return null;
  if (!Array.isArray(o.pens)) return null;
  const pens: VecPen[] = [];
  for (const p of o.pens.slice(0, MAX_VEC_PENS)) {
    if (!p || typeof p !== "object") continue;
    const q = p as Record<string, unknown>;
    if (!fin(q.lw) || q.lw < 0 || q.lw > 200) continue;
    const h = parseLines(q.h, imgH), v = parseLines(q.v, imgW);
    if (h.length + v.length >= 4) pens.push({ lw: q.lw, h, v });
  }
  return pens.length ? { w: imgW, h: imgH, pens } : null;
}

/** קווים באותו מקום (עד חצי פיקסל) שנוגעים זה בזה (פער עד 3 פיקסלים) הופכים לקו אחד */
function mergeLines(L: VecLine[]): VecLine[] {
  const out: VecLine[] = [];
  for (const [c, lo, hi] of [...L].sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
    // הקלט ממוין לפי c: רק הקווים האחרונים ב-out קרובים מספיק, ולכן סורקים אחורה ועוצרים
    let o: VecLine | undefined;
    for (let i = out.length - 1; i >= 0 && c - out[i][0] <= 0.5; i--) {
      if (lo <= out[i][2] + 3 && hi >= out[i][1] - 3) { o = out[i]; break; }
    }
    if (o) { o[1] = Math.min(o[1], lo); o[2] = Math.max(o[2], hi); } else out.push([c, lo, hi]);
  }
  return out;
}

/** שני קווים מקבילים במרחק של עובי קיר, עם חפיפה: זה קיר. עובי בפיקסלים */
function wallPairs(s: VecLine[], tMin: number, tMax: number, minLen: number): VWall[] {
  const out: VWall[] = [];   // s ממוין לפי c (תוצאת mergeLines)
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const d = s[j][0] - s[i][0];
      if (d > tMax) break;
      if (d < tMin) continue;
      const a = Math.max(s[i][1], s[j][1]), b = Math.min(s[i][2], s[j][2]);
      if (b - a > minLen) {
        out.push({ c: (s[i][0] + s[j][0]) / 2, t: d, a, b });
        if (out.length >= MAX_WALL_PAIRS) return out;
      }
    }
  }
  return out;
}

/**
 * עט הקירות: **הכבד ביותר** שיש בו לפחות 20 זוגות קווים ארוכים (מטר וחצי) בעובי קיר. בחירה לפי מספר הזוגות
 * הכולל נכשלה בקובץ שנבדק: עט דק (רשת ריצוף) ועט מעקות ומסגרות יצרו יותר זוגות מהקירות עצמם.
 * scale הוא ס"מ לפיקסל. null כשאין עט כזה (סריקה, או קובץ שהקירות בו מילוי ולא קו).
 */
export function vectorWalls(vec: PlanVector, scale: number): VectorWalls | null {
  if (!(scale > 0.2 && scale < 12)) return null;
  const tMin = WALL_MIN_CM / scale, tMax = WALL_MAX_CM / scale, longPx = LONG_CM / scale;
  const minLen = Math.max(6, 30 / scale);
  for (const pen of [...vec.pens].sort((p, q) => q.lw - p.lw)) {
    const h = mergeLines(pen.h), v = mergeLines(pen.v), wh = wallPairs(h, tMin, tMax, minLen), wv = wallPairs(v, tMin, tMax, minLen);
    // minLen קטן תמיד מ-longPx (הקנה מידה מתחת ל-12), ולכן הזוגות הארוכים הם תת-קבוצה
    if (wh.concat(wv).filter((p) => p.b - p.a > longPx).length < MIN_LONG_PAIRS) continue;
    return { pen: pen.lw, h, v, wh, wv };
  }
  return null;
}

const near = (x: number, c: number, tol: number) => Math.abs(x - c) <= tol;

/** קיר שהקו שלו (coord) וטווחו (lo..hi) מתאימים לקיר וקטורי: הקרוב ביותר שחופף לפחות לחצי מאורך הקיר */
export function snapLine(coord: number, lo: number, hi: number, walls: VWall[], tol: number): number | null {
  let best: number | null = null;
  for (const w of walls) {
    if (!near(w.c, coord, tol) || Math.min(hi, w.b) - Math.max(lo, w.a) < 0.5 * (hi - lo)) continue;
    if (best === null || Math.abs(w.c - coord) < Math.abs(best - coord)) best = w.c;
  }
  return best;
}

/** קצה של קיר: למרכז הקיר הניצב הקרוב, ורק קיר שחוצה את קו הקיר עצמו (line): קיר ניצב במקום אחר אינו סוגר אותו */
export function snapEnd(v: number, line: number, perp: VWall[], tol: number): number | null {
  let best: number | null = null;
  for (const w of perp) {
    if (!near(w.c, v, tol) || line < w.a - tol || line > w.b + tol) continue;
    if (best === null || Math.abs(w.c - v) < Math.abs(best - v)) best = w.c;
  }
  return best;
}

/**
 * קצה של חדר: לקו הקרוב (פני קיר) שחופף לפחות 30% מהצלע, **עם הטיה פנימה**. מודל הראייה מצייר את החדר לעיתים במרכז הקיר
 * ולעיתים בפניו, ושני הפנים של קיר באותו מרחק ממנו: בלי הטיה נבחר פנים אקראי, והחדר יוצא רחב מהאמת בעובי קיר.
 * inward הוא כיוון פנים החדר (1 לצלע השמאלית והעליונה, ‎-1‎ לימנית והתחתונה), ו-bias כמה לסמוך על עובי קיר (פיקסלים).
 * היעד של החיפוש הוא v + inward*bias: מרכז קיר נמשך לפנים, ופנים שכבר נכונים נשארים.
 */
export function snapEdge(v: number, lo: number, hi: number, lines: VecLine[], tol: number, inward: 1 | -1, bias: number): number | null {
  let best: number | null = null;
  const goal = v + inward * bias;
  for (const l of lines) {
    if (!near(l[0], v, tol + bias) || Math.min(hi, l[2]) - Math.max(lo, l[1]) < 0.3 * (hi - lo)) continue;
    if (best === null || Math.abs(l[0] - goal) < Math.abs(best - goal)) best = l[0];
  }
  return best;
}

export type VectorInfo = { used: boolean; walls_snapped?: number; walls_total?: number; rects_moved?: number; scale_from_rooms?: boolean };

/**
 * מצמיד למקום (משנה את הקלט): קירות לקירות הוקטוריים, קצותיהם לקירות הניצבים, וצלעות חדרים (עם הטיה פנימה) וגרעין לקווים.
 * פתחים נשארים בקיר שזז. קיר או צלע שאין להם קו תואם נשארים כמו שנקראו, ומלבן שהיה קורס מתחת לגודל מינימלי נשאר.
 * scale: ס"מ לפיקסל; minSide: הצלע המינימלית בפיקסלים.
 */
export function snapToVector(vw: VectorWalls, scale: number, minSide: number, walls: Wall[], rooms: Room[], solids: Rect[]): Pick<VectorInfo, "walls_snapped" | "walls_total" | "rects_moved"> {
  const tol = Math.max(MIN_TOL_PX, SNAP_TOL_CM / scale), tolEnd = tol * END_TOL_K, bias = ROOM_BIAS_CM / scale;
  let snapped = 0, total = 0, moved = 0;
  for (const w of walls) {
    if (w.t === "rail") continue;
    total++;
    const horiz = w.h !== undefined, line = horiz ? w.h! : w.v!;
    const c = snapLine(line, w.a, w.b, horiz ? vw.wh : vw.wv, tol);
    if (c !== null) { snapped++; if (horiz) w.h = Math.round(c); else w.v = Math.round(c); }
    const perp = horiz ? vw.wv : vw.wh;
    const na = snapEnd(w.a, line, perp, tolEnd) ?? w.a, nb = snapEnd(w.b, line, perp, tolEnd) ?? w.b;
    if (nb - na >= minSide) { w.a = Math.round(na); w.b = Math.round(nb); }
    if (w.o) {
      const o = w.o.map((x): Opening => [x[0], Math.max(x[1], w.a), Math.min(x[2], w.b)]).filter((x) => x[2] - x[1] >= Math.max(4, minSide / 2));
      if (o.length) w.o = o; else delete w.o;
    }
  }
  const snapRect = (q: Rect, inner: boolean): Rect => {
    const [x1, y1, x2, y2] = q, b = inner ? bias : 0;
    const n: Rect = [
      snapEdge(x1, y1, y2, vw.v, tol, 1, b) ?? x1, snapEdge(y1, x1, x2, vw.h, tol, 1, b) ?? y1,
      snapEdge(x2, y1, y2, vw.v, tol, -1, b) ?? x2, snapEdge(y2, x1, x2, vw.h, tol, -1, b) ?? y2,
    ];
    if (n[2] - n[0] < minSide || n[3] - n[1] < minSide) return q;
    const r = n.map(Math.round) as Rect;
    if (r.some((v, i) => v !== q[i])) moved++;
    return r;
  };
  for (const r of rooms) r.r = r.r.map((q) => snapRect(q, true));
  solids.forEach((q, i) => { solids[i] = snapRect(q, false); });
  return { walls_snapped: snapped, walls_total: total, rects_moved: moved };
}
