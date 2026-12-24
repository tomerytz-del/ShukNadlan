// ============================================================================
// plan-pixels.ts - קירות שנמדדו מתמונת התוכנית (docs/plan-3d-tour.md, "קירות מהפיקסלים")
//
// קוד טהור, כמו plan-vector.ts: בלי רשת ובלי מסד, ורץ ב-node בבדיקה.
//
// הדפדפן מודד את פסי הקירות (assets/plan-pixels.js) ושולח אותם עם התמונה. כאן הם מתחברים לקריאה של מודל הראייה:
// **הגיאומטריה מהפיקסלים, והשמות מהמודל.** ההפך מ-plan-vector.ts, ששם הקריאה מוצמדת לקו הקרוב: בתמונה המודל מפספס
// חצי מהקירות ומזיז חדרים בעשרות פיקסלים (דירת 4 חדרים, 24.12.2026: 32% התאמה), ולכן אין מה להצמיד.
//
// השיטה: הקירות והפתחים שביניהם מחלקים את הדף לאזורים. כל אזור שייך לחדר שהמודל קרא במקום הזה, לפי הרוב, וקיר
// נוצר בין שני אזורים של חדרים שונים. חלוקה עודפת אינה מזיקה (שני אזורים של אותו חדר מתאחדים); מה שמזיק הוא קיר
// שלא נמדד, ושם נופלים לקו שהמודל קרא.
//
// הקלט מהדפדפן אינו אמין: נבדק ב-parsePlanPixels, וכל כשל הוא "בלי פיקסלים" ולא שגיאה.
// ============================================================================
import type { Opening, Rect, Room, Wall } from "./plan-model.ts";
import { fin } from "./plan-vector.ts";

/** פס קיר: כיוון (0 אופקי, 1 אנכי), מיקום, מ, עד, עובי. בפיקסלים של תמונת התוכנית */
export type PixWall = { v: boolean; c: number; a: number; b: number; t: number };
export type PlanPixels = { w: number; h: number; ext: number; walls: PixWall[] };
export type PixelModel = { rooms: Room[]; walls: Wall[]; solids: Rect[]; info: PixelInfo };
export type PixelInfo = { used: boolean; walls?: number; openings?: number; rooms_added?: number; fit?: number };

/** אותה תקרה כמו ב-measure (assets/plan-pixels.js) */
const MAX_PIX_WALLS = 400;
/** הפתח הרחב ביותר שנסגר (ויטרינה), ביחס לגודל התמונה. אין ערך אחד נכון: צר מדי והסלון דולף החוצה דרך הוויטרינה, רחב מדי
 * והמשך של קיר חוצה חדר אחר. מנסים את כולם ובוחרים את זה שהחדרים בו הכי דומים למה שנקרא */
const GAP_KS = [0.16, 0.2, 0.25, 0.3];
/** תוכנית אמיתית היא כ-5,000 תאים. הקלט מהדפדפן, וזמן המעבד של הפונקציה מוגבל */
const MAX_CELLS = 16_000;
/** אורך הקירות שהושלמו מהקריאה, מול אלה שנמדדו: לפחות חצי נמדד. בתוכניות שבסט 0.01 עד 0.2, ובאחת 0.77 */
const MAX_SOFT = 1;
/** דלת או מעבר ברוחב הזה הם פתח בקיר; רחב מזה בין שני חדרים הוא חלל פתוח (ס"מ) */
const DOOR_MAX_CM = 135;

export function parsePlanPixels(x: unknown, imgW: number, imgH: number): PlanPixels | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!fin(o.w) || !fin(o.h) || Math.abs(o.w - imgW) > 2 || Math.abs(o.h - imgH) > 2) return null;
  if (!fin(o.ext) || o.ext < 2 || o.ext > Math.max(imgW, imgH) * 0.05 || !Array.isArray(o.walls)) return null;
  const walls: PixWall[] = [];
  for (const q of o.walls.slice(0, MAX_PIX_WALLS)) {
    if (!Array.isArray(q) || q.length !== 5 || !q.every(fin) || (q[0] !== 0 && q[0] !== 1)) continue;
    const [k, c, a, b, t] = q as number[], along = k ? imgH : imgW, across = k ? imgW : imgH;
    if (c < 0 || c > across || a < 0 || b > along + 1 || b - a < 4 || t < 1 || t > across * 0.1) continue;
    walls.push({ v: k === 1, c, a, b, t });
  }
  return walls.length >= 6 ? { w: imgW, h: imgH, ext: o.ext, walls } : null;
}

type Span = { a: number; b: number };
/** קו של קירות באותו מיקום: הקטעים, והפתחים שביניהם */
type Line = { c: number; segs: Span[]; gaps: Span[] };

/** מאחד פסים על אותו קו (הארוך קובע את המיקום) */
function toLines(walls: PixWall[], tol: number): Line[] {
  const lines: Line[] = [];
  for (const w of [...walls].sort((p, q) => (q.b - q.a) - (p.b - p.a))) {
    let best: Line | null = null;
    for (const l of lines) if (Math.abs(l.c - w.c) <= tol && (!best || Math.abs(l.c - w.c) < Math.abs(best.c - w.c))) best = l;
    if (best) best.segs.push({ a: w.a, b: w.b }); else lines.push({ c: w.c, segs: [{ a: w.a, b: w.b }], gaps: [] });
  }
  return lines;
}

function mergeSpans(s: Span[], join: number): Span[] {
  const out: Span[] = [];
  for (const x of [...s].sort((p, q) => p.a - q.a)) {
    const l = out[out.length - 1];
    if (l && x.a - l.b <= join) l.b = Math.max(l.b, x.b); else out.push({ ...x });
  }
  return out;
}

const overlap = (a: number, b: number, c: number, d: number) => Math.min(b, d) - Math.max(a, c);

const crosses = (p: Line, c: number, ext: number) => p.segs.some((s) => s.a - ext <= c && c <= s.b + ext);

/** כל קצה של קיר מתארך או מתקצר עד מרכז הקיר הניצב שלידו */
function snapEnds(L: Line[], P: Line[], ext: number) {
  for (const l of L) {
    l.segs = mergeSpans(l.segs, 3);
    for (const s of l.segs) {
      for (const end of ["a", "b"] as const) {
        let best: number | null = null;
        for (const p of P) if (crosses(p, l.c, ext) && Math.abs(p.c - s[end]) <= ext * 1.3 && (best === null || Math.abs(p.c - s[end]) < Math.abs(best - s[end]))) best = p.c;
        if (best !== null) s[end] = best;
      }
    }
    l.segs = mergeSpans(l.segs.filter((s) => s.b > s.a), 3);
  }
}

/** פתחים: בין שני קטעים על אותו קו, או מקצה חופשי עד הקיר הניצב הראשון. אחרי snapEnds בשני הכיוונים, אחרת קיר שהתארך נבדק לפי הקצה הישן */
function findGaps(L: Line[], P: Line[], ext: number, gapMax: number) {
  for (const l of L) {
    const cross = P.filter((p) => crosses(p, l.c, ext)).map((p) => p.c);
    l.segs.forEach((s, i) => {
      const next = l.segs[i + 1];
      const right = Math.min(...cross.filter((c) => c > s.b + ext), next ? next.a : Infinity);
      if (right - s.b <= gapMax) l.gaps.push({ a: s.b, b: right });
      const prev = l.segs[i - 1];
      const left = Math.max(...cross.filter((c) => c < s.a - ext), prev ? prev.b : -Infinity);
      if (s.a - left <= gapMax && !l.gaps.some((g) => overlap(g.a, g.b, left, s.a) > 0)) l.gaps.push({ a: left, b: s.a });
    });
  }
}

/** דלת שמשני צדדיה קירות **מקבילים** שנגמרים באותו גובה (פינת כניסה): אין על הקו שלה אף קיר, ולכן היא לא נמצאה ב-findGaps */
function cornerGaps(L: Line[], P: Line[], ext: number, max: number): { c: number; s: Span }[] {
  const out: { c: number; s: Span }[] = [], sorted = [...L].sort((p, q) => p.c - q.c);
  sorted.forEach((l, i) => {
    for (const e of l.segs.flatMap((s) => [s.a, s.b])) {
      for (let j = i + 1; j < sorted.length && sorted[j].c - l.c <= max; j++) {
        if (sorted[j].c - l.c < ext * 2 || !sorted[j].segs.some((s) => s.a - ext <= e && e <= s.b + ext)) continue;
        const near = sorted[j].segs.flatMap((s) => [s.a, s.b]).some((v) => Math.abs(v - e) <= ext * 2.5);
        const taken = P.some((p) => Math.abs(p.c - e) <= ext * 2.5 && p.segs.concat(p.gaps).some((s) => overlap(s.a, s.b, l.c, sorted[j].c) > 0.5 * (sorted[j].c - l.c)));
        if (near && !taken) out.push({ c: e, s: { a: l.c, b: sorted[j].c } });
        break;
      }
    }
  });
  return out;
}

function addGaps(L: Line[], G: { c: number; s: Span }[], tol: number) {
  for (const g of G) {
    const l = L.find((x) => Math.abs(x.c - g.c) <= tol);
    if (!l) L.push({ c: g.c, segs: [], gaps: [g.s] });
    else if (!l.gaps.concat(l.segs).some((x) => overlap(x.a, x.b, g.s.a, g.s.b) > 0.5 * (g.s.b - g.s.a))) l.gaps.push(g.s);
  }
}

/** קווים סמוכים (עד d) הם קו אחד. קו של קיר גובר על קצה חופשי או על קצה של חדר שנקרא */
function gridCoords(wallC: number[], other: number[], d: number, lim: number): number[] {
  const out = [...new Set(wallC)];
  for (const v of other) if (!out.some((c) => Math.abs(c - v) <= d)) out.push(v);
  return [0, ...out.filter((c) => c > 0 && c < lim), lim].sort((p, q) => p - q);
}

/** מלבני החדר: רצפים של תאים בכל שורה, ומיזוג שורות עוקבות עם אותו טווח. הגדול ראשון (r[0] הוא החדר "הראשי") */
export function cellRects(xs: number[], ys: number[], mine: (j: number, i: number) => boolean): Rect[] {
  const out: Rect[] = [], nx = xs.length - 1;
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx; i++) {
    if (!mine(j, i)) continue;
    let e = i;
    while (e + 1 < nx && mine(j, e + 1)) e++;
    const prev = out.find((q) => q[0] === xs[i] && q[2] === xs[e + 1] && q[3] === ys[j]);
    if (prev) prev[3] = ys[j + 1]; else out.push([xs[i], ys[j], xs[e + 1], ys[j + 1]]);
    i = e;
  }
  return out.sort((p, q) => (q[2] - q[0]) * (q[3] - q[1]) - (p[2] - p[0]) * (p[3] - p[1]));
}

/** תקרה למלבנים הגדולים של חדר אחד; מה שנשאר אחריהם נחתך לרצועות */
const MAX_BIG_RECTS = 8;
/**
 * חדר שנמדד: r[0] הוא המלבן הגדול ביותר שנכנס בו, ואחריו מה שנשאר. לא רצועות: סלון בצורת L נחתך לרצועות בעומק מטר וחצי, והריהוט,
 * התווית ונקודת העמידה בסיור נשענים כולם על r[0].
 */
export function roomRects(xs: number[], ys: number[], mine: (j: number, i: number) => boolean): Rect[] {
  const nx = xs.length - 1, ny = ys.length - 1, left = new Set<number>(), out: Rect[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (mine(j, i)) left.add(j * nx + i);
  while (left.size && out.length < MAX_BIG_RECTS) {
    let best = [0, 0, 0, 0], area = 0;
    const up = new Array(nx).fill(0);   // כמה שורות רצופות של החדר נגמרות בתא
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) up[i] = left.has(j * nx + i) ? up[i] + 1 : 0;
      for (let i = 0; i < nx; i++) {
        let h = up[i];
        for (let e = i; e < nx && up[e]; e++) {
          h = Math.min(h, up[e]);
          const a = (xs[e + 1] - xs[i]) * (ys[j + 1] - ys[j + 1 - h]);
          if (a > area) { area = a; best = [i, j + 1 - h, e + 1, j + 1]; }
        }
      }
    }
    const [i0, j0, i1, j1] = best;
    out.push([xs[i0], ys[j0], xs[i1], ys[j1]]);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) left.delete(j * nx + i);
  }
  return left.size ? out.concat(cellRects(xs, ys, (j, i) => left.has(j * nx + i))) : out;
}

export type ReadOpen = { hz: boolean; line: number; a: number; b: number; kind: Opening[0] };

const OUT = -1, CORE = -2;
/** גבול בין שני תאים: 0 פתוח, 1 קיר, 2 פתח */
type Edge = 0 | 1 | 2;

/**
 * חדרים, קירות ופתחים מהפיקסלים, עם השמות מהקריאה. null כשהמדידה אינה מתיישבת עם הקריאה (פחות מ-70% מהחדרים מצאו
 * לעצמם אזור): אז המודל נבנה מהקריאה, כמו קודם. scale הוא אומדן בס"מ לפיקסל, לרוחב של דלת בלבד.
 */
export function modelFromPixels(px: PlanPixels, rooms: Room[], read: Wall[], opens: ReadOpen[], cores: Rect[], scale: number): PixelModel | null {
  let best: (PixelModel & { fit: number }) | null = null;
  for (const k of GAP_KS) {
    const m = tryGap(px, rooms, read, opens, cores, scale, k);
    if (m && (!best || m.fit > best.fit + 0.005)) best = m;
  }
  return best && { rooms: best.rooms, walls: best.walls, solids: best.solids, info: best.info };
}

function tryGap(px: PlanPixels, rooms: Room[], read: Wall[], opens: ReadOpen[], cores: Rect[], scale: number, gapK: number): (PixelModel & { fit: number }) | null {
  const SZ = Math.max(px.w, px.h), gapMax = SZ * gapK, near = SZ * 0.025, ext = px.ext, tol = Math.max(3, ext * 0.6);
  // פס דק וקצר הוא קו של רהיט (מיטה, ארון) ולא מחיצה, ובלי הסינון הוא חוצה חדר לשניים
  const solid = px.walls.filter((w) => w.t >= 0.4 * ext || (w.b - w.a) * scale >= 120);
  const H = toLines(solid.filter((w) => !w.v), tol), V = toLines(solid.filter((w) => w.v), tol);
  snapEnds(H, V, ext); snapEnds(V, H, ext);
  findGaps(H, V, ext, gapMax); findGaps(V, H, ext, gapMax);
  const c1 = cornerGaps(V, H, ext, 170 / scale), c2 = cornerGaps(H, V, ext, 170 / scale);
  addGaps(H, c1, ext); addGaps(V, c2, ext);

  // ---- רשת: קווי הקירות, קצוות חופשיים, וקצוות החדרים שנקראו (מוצמדים לקיר קרוב) ----
  const ends = (L: Line[]) => L.flatMap((l) => l.segs.concat(l.gaps).flatMap((s) => [s.a, s.b]));
  const snap = (v: number, L: Line[], lo: number, hi: number) => {
    let best = v, bd = near;
    for (const l of L) if (Math.abs(l.c - v) < bd && l.segs.some((s) => overlap(s.a, s.b, lo, hi) > 0)) { best = l.c; bd = Math.abs(l.c - v); }
    return best;
  };
  const box = (q: Rect): Rect => [snap(q[0], V, q[1], q[3]), snap(q[1], H, q[0], q[2]), snap(q[2], V, q[1], q[3]), snap(q[3], H, q[0], q[2])];
  const rects = rooms.map((r) => r.r.map(box)), coreR = cores.map(box);
  const all = rects.flat().concat(coreR);
  const xs = gridCoords(V.map((l) => l.c), ends(H).concat(all.flatMap((q) => [q[0], q[2]])), 3, px.w);
  const ys = gridCoords(H.map((l) => l.c), ends(V).concat(all.flatMap((q) => [q[1], q[3]])), 3, px.h);
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx * ny > MAX_CELLS) return null;
  const cell = (i: number, j: number) => j * nx + i;
  const area = (i: number, j: number) => (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);

  // כיסוי של קטע רשת: קיר, או פתח
  const cover = (spans: Span[], a: number, b: number) => spans.reduce((n, s) => n + Math.max(0, overlap(s.a, s.b, a, b)), 0) / (b - a);
  const edgesOf = (L: Line[], lines: number[], along: number[]) => lines.map((c) => {
    const l = L.find((x) => x.c === c);
    return along.slice(0, -1).map((a, i): Edge => {
      if (!l) return 0;
      // תא צר שחציו קיר וחציו פתח חוסם גם הוא: בלי הסכום הסלון דלף דרכו החוצה
      const w = cover(l.segs, a, along[i + 1]), g = cover(l.gaps, a, along[i + 1]);
      return w + g < 0.6 ? 0 : w >= g ? 1 : 2;
    });
  });
  const eh = edgesOf(H, ys, xs), ev = edgesOf(V, xs, ys);   // eh[j][i] מעל התא (i,j); ev[i][j] משמאלו

  // ---- אזורים: תאים שאין ביניהם קיר או פתח ----
  const par = Array.from({ length: nx * ny }, (_, i) => i);
  const find = (i: number) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (i && !ev[i][j]) par[find(cell(i, j))] = find(cell(i - 1, j));
    if (j && !eh[j][i]) par[find(cell(i, j))] = find(cell(i, j - 1));
  }
  // של מי התא לפי הקריאה: החדר הקטן ביותר שמכיל אותו ("סלון" שעוטף הכול אינו בולע חדר)
  const size = rects.map((rs) => rs.reduce((n, q) => n + (q[2] - q[0]) * (q[3] - q[1]), 0));
  const inside = (q: Rect, x: number, y: number) => x > q[0] && x < q[2] && y > q[1] && y < q[3];
  const claim: number[] = new Array(nx * ny).fill(OUT), regArea = new Map<number, number>(), votes = new Map<number, Map<number, number>>(), border = new Set<number>();
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = cell(i, j), x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2, r = find(c), ar = area(i, j);
    let k = coreR.some((q) => inside(q, x, y)) ? CORE : OUT;
    if (k === OUT) rects.forEach((rs, n) => { if (rs.some((q) => inside(q, x, y)) && (k < 0 || size[n] < size[k])) k = n; });
    claim[c] = k;
    regArea.set(r, (regArea.get(r) ?? 0) + ar);
    if (!votes.has(r)) votes.set(r, new Map());
    votes.get(r)!.set(k, (votes.get(r)!.get(k) ?? 0) + ar);
    if (!i || !j || i === nx - 1 || j === ny - 1) border.add(r);
  }
  const outRooms: Room[] = rooms.map((r) => ({ ...r }));
  const kindOf = (k: number) => (k < 0 ? "" : outRooms[k].id.replace(/\d+$/, ""));
  const wet = (k: number) => ["bath", "wc"].includes(kindOf(k));
  /** חדר סגור: יש לו קירות ודלת. סלון, מטבח ומסדרון הם חלל שאפשר להמשיך ממנו בלי דלת */
  const closed = (k: number) => k >= 0 && !outRooms[k].bal && !["living", "kitchen", "dining", "corridor", "entry", "other"].includes(kindOf(k));

  // ---- של מי כל אזור ----
  // חדר סגור שיושב רובו באזור אחד אינו לוקח אזור נוסף שהוא רק נוגע בו: כך תיבה רחבה מדי בלעה את המסדרון
  const home = new Set<number>();
  for (const v of votes.values()) for (const [k, a] of v) if (k >= 0 && a >= 0.5 * size[k]) home.add(k);
  const main = new Map<number, number[]>();   // אזור -> החדרים שחולקים אותו
  for (const [r, v] of votes) {
    const tot = regArea.get(r)!, named = [...v].filter(([k]) => k !== OUT).sort((p, q) => q[1] - p[1]);
    if (border.has(r)) { main.set(r, named.filter(([k, a]) => k >= 0 && a >= 0.4 * size[k]).map(([k]) => k)); continue; }
    // שני חדרים באותו אזור רק כשכל אחד מהם יושב רובו בו: פלישה של חדר שכן היא טעות של הקריאה
    const strong = named.filter(([k, a]) => k >= 0 && a >= (rooms[k].bal ? 0.25 : 0.5) * size[k] && a >= 0.12 * tot).map(([k]) => k);
    if (strong.length) main.set(r, strong);
    else if (named.length && named[0][1] >= (closed(named[0][0]) && home.has(named[0][0]) ? 0.7 : 0.35) * tot) main.set(r, [named[0][0]]);
    else main.set(r, []);
  }
  const own: number[] = claim.map((k, c) => {
    const r = find(c), m = main.get(r)!;
    if (border.has(r)) return k === CORE || m.includes(k) ? k : OUT;
    if (!m.length) return OUT;
    if (m.length === 1) return m[0];
    return m.includes(k) ? k : m[0];
  });

  const gapAt = (hz: boolean, c: number, a: number, b: number) => (hz ? H : V).find((l) => l.c === c)?.gaps.find((s) => overlap(s.a, s.b, a, b) > 0);
  /** ארבעת השכנים של תא: השכן, סוג הגבול, והגבול עצמו */
  const sides = (c: number) => {
    const i = c % nx, j = (c - i) / nx, out: { o: number; e: Edge; hz: boolean; c: number; a: number; b: number }[] = [];
    if (j) out.push({ o: c - nx, e: eh[j][i], hz: true, c: ys[j], a: xs[i], b: xs[i + 1] });
    if (j < ny - 1) out.push({ o: c + nx, e: eh[j + 1][i], hz: true, c: ys[j + 1], a: xs[i], b: xs[i + 1] });
    if (i) out.push({ o: c - 1, e: ev[i][j], hz: false, c: xs[i], a: ys[j], b: ys[j + 1] });
    if (i < nx - 1) out.push({ o: c + 1, e: ev[i + 1][j], hz: false, c: xs[i + 1], a: ys[j], b: ys[j + 1] });
    return out;
  };

  const openCm = (s: Span) => (s.b - s.a) * scale;
  const bounds = (cells: number[]) => {
    let x0 = Infinity, x1 = 0, y0 = Infinity, y1 = 0, ar = 0;
    for (const c of cells) {
      const i = c % nx, j = (c - i) / nx;
      ar += area(i, j);
      x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i + 1]); y0 = Math.min(y0, ys[j]); y1 = Math.max(y1, ys[j + 1]);
    }
    return { x0, x1, y0, y1, ar };
  };
  const isBox = (cells: number[]) => {
    const { x0, x1, y0, y1, ar } = bounds(cells);
    return ar > 0 && ar >= 0.9 * (x1 - x0) * (y1 - y0);
  };
  // התאים של כל אזור: בלעדיהם כל בדיקה של אזור עוברת על הרשת כולה
  const cellsOf = new Map<number, number[]>();
  own.forEach((_, c) => { const r = find(c), l = cellsOf.get(r); if (l) l.push(c); else cellsOf.set(r, [c]); });

  // ---- שקע בקו החיצוני (הרחבה שלפני הכניסה): סגירה רחבה הפכה אותו לאזור, אבל הוא פתוח החוצה לרווחה ורובו לא נקרא כחדר ----
  const lobby = new Set<number>();
  for (const [r, v] of votes) {
    if (border.has(r) || (v.get(OUT) ?? 0) < 0.5 * regArea.get(r)!) continue;
    if (cellsOf.get(r)!.some((c) => sides(c).some((x) => x.e === 2 && border.has(find(x.o)) && own[x.o] === OUT && openCm(gapAt(x.hz, x.c, x.a, x.b)!) > 200))) lobby.add(r);
  }
  own.forEach((_, c) => { if (lobby.has(find(c))) own[c] = OUT; });

  // ---- קו של רהיט שנמדד כקיר חוצה חדר לשניים: חלק בלי שם שפתוח לחדר לרווחה, ויחד הם מלבן, חוזר אליו ----
  const loose = new Set([...main].filter(([r, m]) => !m.length && !border.has(r) && !lobby.has(r)).map(([r]) => r));
  for (let again = true; again;) {
    again = false;
    for (const r of loose) {
      const next = new Map<number, { open: number; wall: number }>();
      for (const c of cellsOf.get(r)!) {
        for (const x of sides(c)) {
          if (own[x.o] < 0) continue;
          const n = next.get(own[x.o]) ?? { open: 0, wall: 0 };
          if (x.e === 1) n.wall += x.b - x.a;
          else if (x.e === 2 && openCm(gapAt(x.hz, x.c, x.a, x.b)!) > DOOR_MAX_CM) n.open += x.b - x.a;
          next.set(own[x.o], n);
        }
      }
      for (const [k, { open, wall }] of next) {
        if (!closed(k) || open <= wall || !isBox(cellsOf.get(r)!.concat(own.flatMap((o, c) => (o === k ? [c] : []))))) continue;
        for (const c of cellsOf.get(r)!) own[c] = k;
        loose.delete(r);
        again = true;
        break;
      }
    }
  }

  // ---- חדר סגור שהאזור שלו גדול ממנו: הפתח שלו לא נמדד, והמסדרון שמחוצה לו נבלע. מה שמחוץ לתיבה שלו, ומוביל
  // לשני חללים אחרים לפחות, יוצא. חלק של החדר שהקריאה קיצצה ממנו מוביל לכל היותר לאחד (הדלת שלו) ----
  const hall = new Set<number>(), wide = 70 / scale;
  {
    const seen = new Set<number>();
    for (let c0 = 0; c0 < own.length; c0++) {
      const k = own[c0];
      if (seen.has(c0) || !closed(k) || claim[c0] === k || border.has(find(c0))) continue;
      const comp = [c0];
      seen.add(c0);
      for (let q = 0; q < comp.length; q++) {
        for (const { o } of sides(comp[q])) {
          if (!seen.has(o) && own[o] === k && claim[o] !== k && find(o) === find(c0)) { seen.add(o); comp.push(o); }
        }
      }
      const { x0, x1, y0, y1 } = bounds(comp);
      const doors = comp.flatMap((c) => sides(c).filter((x) => x.e === 2 && find(x.o) !== find(c0) && !border.has(find(x.o))));
      const to = new Set(doors.map((x) => own[x.o])), facing = [x0, x1].every((v) => doors.some((d) => !d.hz && d.c === v)) || [y0, y1].every((v) => doors.some((d) => d.hz && d.c === v));
      // אזור מלבני הוא חדר שלם, אלא אם עוברים דרכו מצד לצד
      if (Math.min(x1 - x0, y1 - y0) >= wide && to.size >= 2 && (facing || !isBox(cellsOf.get(find(c0))!))) for (const c of comp) { own[c] = OUT; hall.add(c); }
    }
  }

  // ---- אזורים סגורים בלי שם: מתחברים זה לזה דרך כל פתח, ואז לחלל הפתוח שלידם, ואחרת הם מסדרון ----
  // לובי: אזור שדלת המעלית או המדרגות נפתחת אליו. אינו של הדירה. מסדרון שרק מקיף את הגרעין, עם קיר ביניהם, כן שלה
  own.forEach((k, c) => { if (k === OUT && sides(c).some((x) => x.e === 2 && own[x.o] === CORE && openCm(gapAt(x.hz, x.c, x.a, x.b)!) <= DOOR_MAX_CM)) lobby.add(find(c)); });
  const free = (c: number) => own[c] === OUT && !lobby.has(find(c)) && (hall.has(c) || !border.has(find(c)));
  let added = 0;
  const seenFree = new Set<number>();
  for (let c0 = 0; c0 < own.length; c0++) {
    if (seenFree.has(c0) || !free(c0)) continue;
    const comp = [c0], touch = new Map<number, { len: number; doors: Set<Span> }>();
    let ar = 0;
    seenFree.add(c0);
    for (let q = 0; q < comp.length; q++) {
      const i = comp[q] % nx;
      ar += area(i, (comp[q] - i) / nx);
      for (const s of sides(comp[q])) {
        if (s.e === 1) continue;
        if (free(s.o)) { if (!seenFree.has(s.o)) { seenFree.add(s.o); comp.push(s.o); } continue; }
        if (own[s.o] < 0) continue;
        const t = touch.get(own[s.o]) ?? { len: 0, doors: new Set<Span>() }, g = s.e === 2 ? gapAt(s.hz, s.c, s.a, s.b) : undefined;
        t.len += s.b - s.a;
        if (g) t.doors.add(g);
        touch.set(own[s.o], t);
      }
    }
    if (!touch.size) continue;   // פיר אטום
    const by = [...touch].sort((p, q) => q[1].len - p[1].len), open = by.find(([k, t]) => !closed(k) && !outRooms[k].bal && t.len * scale > DOOR_MAX_CM);
    let k: number;
    if (open) k = open[0];
    else if (ar * scale * scale < 13_000 || touch.size < 2) k = by[0][0];   // גומחה קטנה, או חלל עם שכן אחד: חלק ממנו
    else {
      added++;
      let n = 1;
      while (outRooms.some((r) => r.id === `corridor${n}`)) n++;   // ייתכן שהקריאה כבר נתנה מסדרון
      outRooms.push({ id: `corridor${n}`, name: "מסדרון", f: "tile", r: [] });
      k = outRooms.length - 1;
    }
    for (const c of comp) own[c] = k;
  }

  // ---- כמה מהחדרים מצאו אזור ----
  const got = new Set(own.filter((k) => k >= 0));
  const need = rooms.map((_, k) => k).filter((k) => !rooms[k].bal && !rooms[k].svc);
  if (need.filter((k) => got.has(k)).length < 0.7 * need.length) return null;

  // התאמה: כמה ממה שנקרא יצא של אותו חדר. חלל בלי בעלים שהדירה מקיפה מארבעה צדדים (מבואה שדלפה החוצה) נחשב טעות
  let both = 0, any = 0;
  const has = (c: number) => own[c] !== OUT;
  const span = (n: number, at: (i: number) => number) => { let a = -1, b = -1; for (let i = 0; i < n; i++) if (has(at(i))) { if (a < 0) a = i; b = i; } return [a, b]; };
  const rowS = ys.slice(0, -1).map((_, j) => span(nx, (i) => cell(i, j))), colS = xs.slice(0, -1).map((_, i) => span(ny, (j) => cell(i, j)));
  own.forEach((k, c) => {
    const i = c % nx, j = (c - i) / nx, ar = area(i, j);
    const hole = !has(c) && i > rowS[j][0] && i < rowS[j][1] && j > colS[i][0] && j < colS[i][1];
    if (claim[c] < 0 && !hole) return;
    any += ar;
    if (k === claim[c]) both += k === OUT ? 0 : ar;
  });
  if (!any) return null;   // אין שום שטח להשוות אליו
  const fit = both / any;

  // ---- קירות: בכל גבול בין שני בעלים ----
  const bal = (k: number) => k >= 0 && !!outRooms[k].bal, room = (k: number) => k >= 0 && !outRooms[k].bal;
  const walls: Wall[] = [];
  type Side = { wall: Wall; a: number; b: number; A: number; B: number; soft: boolean };
  const segs: Side[] = [], links: [number, number][] = [];   // links: שני חללים שמחוברים בלי דלת
  let nOpen = 0;
  const typed = (hz: boolean, c: number, g: Span): Opening[0] | null => {
    let best: Opening[0] | null = null, bo = 0;
    for (const o of opens) {
      const ov = overlap(o.a, o.b, g.a, g.b);
      if (o.hz === hz && Math.abs(o.line - c) <= near * 1.6 && ov > 0.3 * Math.min(o.b - o.a, g.b - g.a) && ov > bo) { best = o.kind; bo = ov; }
    }
    return best;
  };
  const readWall = (hz: boolean, c: number, a: number, b: number) =>
    read.some((w) => w.t !== "rail" && (w.h !== undefined) === hz && Math.abs((w.h ?? w.v!) - c) <= near && overlap(w.a, w.b, a, b) >= 0.6 * (b - a));
  const sweep = (hz: boolean) => {
    const lines = hz ? ys : xs, along = hz ? xs : ys, E = hz ? eh : ev;
    const at = (li: number, i: number) => (li < 0 || li >= lines.length - 1 ? OUT : own[hz ? cell(i, li) : cell(li, i)]);
    lines.forEach((c, li) => {
      let cur: Wall | null = null;
      const push = (t: Wall["t"], a: number, b: number, A: number, B: number, soft: boolean): Wall => {
        if (cur && cur.t === t && cur.b === a) cur.b = b;
        else { cur = hz ? { h: c, a, b, t } : { v: c, a, b, t }; walls.push(cur); }
        const l = segs[segs.length - 1];
        if (l && l.wall === cur && l.A === A && l.B === B && l.soft === soft && l.b === a) l.b = b;
        else segs.push({ wall: cur, a, b, A, B, soft });
        return cur;
      };
      const link = (A: number, B: number) => { cur = null; links.push([A, B]); };
      for (let i = 0; i < along.length - 1; i++) {
        const a = along[i], b = along[i + 1], A = at(li - 1, i), B = at(li, i), e = E[li][i];
        if (A === B) {
          // קיר בתוך אותו חדר (מחיצה, גומחה). מחוץ לדירה: לא שלנו
          if (e === 1 && room(A)) push("int", a, b, A, B, false); else cur = null;
          continue;
        }
        if (!room(A) && !room(B)) {
          if (bal(A) !== bal(B)) push("rail", a, b, A, B, false); else cur = null;
          continue;
        }
        const both = room(A) && room(B), t: Wall["t"] = both ? "int" : "ext", tight = closed(A) || closed(B);
        // בלי קיר ובלי פתח: בין חללים פתוחים זה מעבר. ליד חדר סגור חייב להיות שם קיר, גם אם לא נמדד
        if (e === 0 && both && !tight && !readWall(hz, c, a, b)) { link(A, B); continue; }
        if (e === 2) {
          const g = gapAt(hz, c, a, b)!, rd = typed(hz, c, g), cm = openCm(g);
          if (both && rd !== "d" && !tight) { link(A, B); continue; }
          if (both && cm > (rd === "d" ? 2 : 1) * DOOR_MAX_CM) {
            if (tight) push(t, a, b, A, B, true); else link(A, B);
            continue;
          }
          const w = push(t, a, b, A, B, false), os = (w.o ??= []), last = os[os.length - 1];
          // מחדר סגור (שינה, רחצה) אין דלת החוצה: זה חלון שנקרא כדלת, וכך גם פתח רחב מדלת. מחסן בלי שכן מטופל למטה
          const kind: Opening[0] = both ? "d" : bal(A) || bal(B) ? (rd === "w" ? "w" : cm > DOOR_MAX_CM ? "s" : rd ?? "d") : rd === "d" && (tight || cm > DOOR_MAX_CM) ? "w" : (rd ?? "w");
          if (last && last[2] === a) last[2] = b; else { os.push([kind, a, b]); nOpen++; }
          continue;
        }
        push(t, a, b, A, B, e === 0);
      }
    });
  };
  sweep(true); sweep(false);

  const onLine = (x: Side, o: ReadOpen, d: number) => (x.wall.h !== undefined) === o.hz && Math.abs((x.wall.h ?? x.wall.v!) - o.line) <= d;
  const other = (x: Side, k: number) => (x.A === k ? x.B : x.A);
  const opensIn = (x: Side) => (x.wall.o ?? []).filter((q) => overlap(q[1], q[2], x.a, x.b) > 4);
  const passable = (x: Side) => opensIn(x).some((q) => q[0] !== "w");

  // רוב הקירות צריכים להיות מדודים: אחרת אלה תיבות החדרים שנקראו, והמדידה אינה של התוכנית הזו
  const wallLen = (soft: boolean) => segs.reduce((n, x) => n + (x.wall.t !== "rail" && x.soft === soft ? x.b - x.a : 0), 0);
  if (wallLen(true) > MAX_SOFT * wallLen(false)) return null;

  // ---- פתחים שהמודל קרא במקום שהפיקסלים לא אמרו בו דבר (soft), ודלת לחדר שאי אפשר להגיע אליו ----
  const put = (w: Wall, k: Opening[0], a: number, b: number) => {
    const os = (w.o ??= []);
    if (os.some((o) => overlap(o[1], o[2], a, b) > 0)) return false;
    os.push([k, a, b]);
    os.sort((p, q) => p[1] - q[1]);
    nOpen++;
    return true;
  };
  for (const o of opens) {
    const s = segs.find((x) => x.soft && x.wall.t !== "rail" && onLine(x, o, near * 1.6) && overlap(x.a, x.b, o.a, o.b) >= 0.6 * (o.b - o.a));
    if (s && (o.kind === "d" || !(room(s.A) && room(s.B)))) put(s.wall, o.kind, Math.max(s.a, o.a), Math.min(s.b, o.b));
  }
  // חלון שנקרא על קיר חיצוני שנמדד רציף: רק כשלחדר אין שם אף פתח שנמדד (חלון שמצויר בצבע הקיר)
  for (const o of opens) {
    if (o.kind === "d") continue;
    const s = segs.find((x) => !x.soft && x.wall.t === "ext" && onLine(x, o, near) && overlap(x.a, x.b, o.a, o.b) >= 0.8 * (o.b - o.a));
    if (s && !(s.wall.o ?? []).some((q) => overlap(q[1], q[2], s.a, s.b) > 0)) put(s.wall, o.kind, Math.max(s.a, o.a), Math.min(s.b, o.b));
  }
  const doorPx = 85 / scale;
  // מרפסת בלי אף פתח אליה: ויטרינה באמצע הגבול הארוך שלה עם חדר
  outRooms.forEach((r, k) => {
    if (!r.bal) return;
    const mine = segs.filter((x) => (x.A === k) !== (x.B === k) && room(other(x, k)));
    if (mine.some(passable)) return;
    const s = mine.sort((p, q) => (q.b - q.a) * (closed(other(q, k)) ? 1 : 3) - (p.b - p.a) * (closed(other(p, k)) ? 1 : 3))[0];
    if (!s || (s.b - s.a) * scale < 90) return;
    const w = Math.min(200 / scale, (s.b - s.a) * 0.8), mid = (s.a + s.b) / 2;
    put(s.wall, "s", mid - w / 2, mid + w / 2);
  });
  // מכל חדר מגיעים לחלל הפתוח. קבוצה שאינה מחוברת אליו (חדר בלי דלת, או הורים שהדלת היחידה שלהם היא לרחצה שלהם) מקבלת דלת
  const inner = segs.filter((x) => x.wall.t === "int" && x.A !== x.B);
  const reach = (from: number) => {
    const set = new Set([from]), pairs = links.concat(inner.filter(passable).map((x) => [x.A, x.B]));
    for (let n = 0; n < set.size;) {
      n = set.size;
      for (const [A, B] of pairs) if (set.has(A) || set.has(B)) set.add(A).add(B);
    }
    return set;
  };
  outRooms.forEach((r, k) => {
    if (!closed(k) || r.svc || !got.has(k)) return;
    const set = reach(k);
    if ([...set].some((x) => !closed(x))) return;
    const mine = inner.filter((x) => set.has(x.A) !== set.has(x.B));
    // קודם במקום שלא נמדד בו קיר, אחר כך אל מסדרון או סלון, ואז הגבול הארוך. חדר רחצה אינו מעבר
    const inn = (x: Side) => (set.has(x.A) ? x.A : x.B), out = (x: Side) => (set.has(x.A) ? x.B : x.A);
    const rank = (x: Side) => (wet(inn(x)) && set.size > 1 ? 0 : 1e7) + (x.soft ? 1e6 : 0) + (closed(out(x)) ? 0 : 1e5) + (wet(out(x)) ? 0 : 1e4) + (x.b - x.a);
    const s = mine.filter((x) => x.b - x.a >= 0.75 * doorPx).sort((p, q) => rank(q) - rank(p))[0];
    if (!s) {
      // חדר שאין לו אף שכן בתוך הדירה (מחסן בלובי): הפתח הצר שלו החוצה הוא הדלת
      const o = mine.length || set.size > 1 ? undefined : segs.filter((x) => x.A === k || x.B === k).flatMap(opensIn).find((q) => (q[2] - q[1]) * scale >= 60 && (q[2] - q[1]) * scale <= DOOR_MAX_CM);
      if (o) o[0] = "d";
      return;
    }
    const w = Math.min(doorPx, s.b - s.a), pad = Math.min(12 / scale, (s.b - s.a - w) / 2);
    put(s.wall, "d", s.a + pad, s.a + pad + w);
  });

  const shape = (k: number) => roomRects(xs, ys, (j, i) => own[cell(i, j)] === k);
  const R = Math.round, round = (q: Rect): Rect => [R(q[0]), R(q[1]), R(q[2]), R(q[3])];
  const minW = 25 / scale;   // קיר קצר מ-25 ס"מ הוא שארית של הרשת
  // מחיצה קצרה שכולה בתוך חדר סגור אחד היא רהיט (שמיכה כהה, כיור), גם כשהוא בצבע הקיר. בחדר רחצה יש גם מחיצת מקלחת
  const furniture = (w: Wall) => {
    const mine = segs.filter((x) => x.wall === w), k = mine[0]?.A;
    return closed(k) && mine.every((x) => x.A === k && x.B === k) && (w.b - w.a) * scale < (wet(k) ? 70 : 150);
  };
  const finalWalls = walls.filter((w) => w.b - w.a >= minW && !furniture(w)).map((w): Wall => {
    const o = (w.o ?? []).map((x): Opening => [x[0], R(x[1]), R(x[2])]).filter((x) => x[2] - x[1] >= 35 / scale);
    const base = w.h !== undefined ? { h: R(w.h), a: R(w.a), b: R(w.b), t: w.t } : { v: R(w.v!), a: R(w.a), b: R(w.b), t: w.t };
    return o.length ? { ...base, o } : base;
  });
  const finalRooms = outRooms.map((r, k) => ({ ...r, r: shape(k).map(round) })).filter((r) => r.r.length);
  return {
    rooms: finalRooms, walls: finalWalls, solids: shape(CORE).map(round),
    info: { used: true, walls: finalWalls.length, openings: nOpen, rooms_added: added, fit: Math.round(fit * 100) / 100 }, fit,
  };
}

export type ReadDim = { cm: number; hz: boolean; x: number; y: number };

/**
 * קנה מידה (ס"מ לפיקסל) ממידות שכתובות בתוכנית: כל מידה מול כל צלע של חדר שהיא רשומה בו, והערך שהכי הרבה מידות מסכימות
 * עליו (עד 3%). הקו שהמודל קרא לצד המידה אינו נמדד: הוא סוטה בעשרות פיקסלים. inset: עובי הקירות שהצלע כוללת.
 * null כשפחות משלוש מידות מסכימות: שתיים יכולות להסכים במקרה.
 */
export function scaleFromDims(dims: ReadDim[], rooms: Room[], inset: number, s0: number): number | null {
  const cand: { d: number; v: number }[] = [];
  dims.forEach((d, i) => {
    for (const r of rooms) for (const q of r.r) {
      const pw = 0.15 * (q[2] - q[0]), ph = 0.15 * (q[3] - q[1]);
      if (d.x < q[0] - pw || d.x > q[2] + pw || d.y < q[1] - ph || d.y > q[3] + ph) continue;
      const side = (d.hz ? q[2] - q[0] : q[3] - q[1]) - inset;
      if (side > 0 && Math.abs(Math.log(d.cm / side / s0)) < 0.45) cand.push({ d: i, v: d.cm / side });
    }
  });
  let best: { n: number; v: number } | null = null;
  for (const c of cand) {
    const inl = cand.filter((x) => Math.abs(x.v / c.v - 1) <= 0.03), n = new Set(inl.map((x) => x.d)).size;
    if (!best || n > best.n) best = { n, v: inl.map((x) => x.v).sort((p, q) => p - q)[Math.floor(inl.length / 2)] };
  }
  return best && best.n >= 3 ? best.v : null;
}
