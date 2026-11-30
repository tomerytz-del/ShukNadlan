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
export type VectorWalls = { pen: number; h: VecLine[]; v: VecLine[]; wh: VWall[]; wv: VWall[] };

export const MAX_VEC_PENS = 6, MAX_VEC_LINES = 2000;
/** עובי קיר בס"מ, ומה נחשב קיר ארוך (לבחירת העט) */
const WALL_MIN_CM = 9, WALL_MAX_CM = 32, LONG_CM = 150, MIN_LONG_PAIRS = 20;

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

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
export function mergeLines(L: VecLine[]): VecLine[] {
  const out: VecLine[] = [];
  for (const [c, lo, hi] of [...L].sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
    const o = out.find((m) => Math.abs(m[0] - c) <= 0.5 && lo <= m[2] + 3 && hi >= m[1] - 3);
    if (o) { o[1] = Math.min(o[1], lo); o[2] = Math.max(o[2], hi); } else out.push([c, lo, hi]);
  }
  return out;
}

/** שני קווים מקבילים במרחק של עובי קיר, עם חפיפה: זה קיר. עובי בפיקסלים */
export function wallPairs(L: VecLine[], tMin: number, tMax: number, minLen: number): VWall[] {
  const s = [...L].sort((p, q) => p[0] - q[0]), out: VWall[] = [];
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const d = s[j][0] - s[i][0];
      if (d > tMax) break;
      if (d < tMin) continue;
      const a = Math.max(s[i][1], s[j][1]), b = Math.min(s[i][2], s[j][2]);
      if (b - a > minLen) out.push({ c: (s[i][0] + s[j][0]) / 2, t: d, a, b });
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
  for (const pen of [...vec.pens].sort((p, q) => q.lw - p.lw)) {
    const h = mergeLines(pen.h), v = mergeLines(pen.v);
    if (wallPairs(h, tMin, tMax, longPx).length + wallPairs(v, tMin, tMax, longPx).length < MIN_LONG_PAIRS) continue;
    const minLen = Math.max(6, 30 / scale);
    return { pen: pen.lw, h, v, wh: wallPairs(h, tMin, tMax, minLen), wv: wallPairs(v, tMin, tMax, minLen) };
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

/** קצה של קיר: למרכז הקיר הניצב הקרוב */
export function snapEnd(v: number, perp: VWall[], tol: number): number | null {
  let best: number | null = null;
  for (const w of perp) if (near(w.c, v, tol) && (best === null || Math.abs(w.c - v) < Math.abs(best - v))) best = w.c;
  return best;
}

/**
 * קצה של חדר: לקו הקרוב (פני קיר) שחופף לפחות 30% מהצלע, **עם הטיה פנימה**. מודל הראייה מצייר את החדר לעיתים במרכז הקיר
 * ולעיתים בפניו, ושני הפנים של קיר באותו מרחק ממנו: בלי הטיה נבחר פנים אקראי, והחדר יוצא רחב מהאמת בעובי קיר.
 * inward הוא כיוון פנים החדר (1 לצלע השמאלית והעליונה, ‎-1‎ לימנית והתחתונה), ו-bias כמה לסמוך על עובי קיר (פיקסלים).
 * היעד של החיפוש הוא v + inward*bias: מרכז קיר נמשך לפנים, ופנים שכבר נכונים נשארים.
 */
export function snapEdge(v: number, lo: number, hi: number, lines: VecLine[], tol: number, inward = 1, bias = 0): number | null {
  let best: number | null = null;
  const goal = v + inward * bias;
  for (const l of lines) {
    if (!near(l[0], v, tol + bias) || Math.min(hi, l[2]) - Math.max(lo, l[1]) < 0.3 * (hi - lo)) continue;
    if (best === null || Math.abs(l[0] - goal) < Math.abs(best - goal)) best = l[0];
  }
  return best;
}
