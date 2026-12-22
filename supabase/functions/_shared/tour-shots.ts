// ============================================================================
// tour-shots.ts - מתכנן הצילומים של חבילת הסיורים (שלב 2, docs/virtual-tour-360.md, "מתכנן הצילומים")
//
// קוד טהור: מקבל את המודל של הסיור התלת-ממדי (plan-model.ts) ומחזיר לכל חלל בסיור 360:
// נקודת צילום, כיוון פתיחה, תגיות מעבר עם yaw, ושטח לכרטיס. בלי רשת, בלי מסד ובלי WebGL -
// הצילום עצמו (Plan3D.pano) הוא שלב 3. הבדיקה: scripts/tour_shots_test.ts מול הפיילוט של דירה 19.
//
// הכללים, כפי שנלמדו בפיילוט (10-12.12.2026):
//   * חלל = חדרי המודל באותו שם שנוגעים זה בזה בלי קיר ביניהם (living1..3 הם סלון אחד). שני
//     חדרים בשם "חדר" עם קיר ביניהם, או שני "ח.רחצה" שאינם נוגעים, הם שני חללים.
//   * מעבר = פתח בקיר שבין שני חללים: דלת (d) או הזזה (s), או קטע של 60 ס"מ ומעלה בלי קיר
//     (סלון פתוח למטבח). חלון אינו מעבר. דלת שבצד השני שלה אין חלל היא דלת הכניסה, ואינה תגית.
//   * נקודות הצילום של חלל נבחרות מבין מרכזי החדרים שלו, בכיסוי חמדני: כל נקודה מכסה את
//     המעברים שהיא רואה (בלי קיר באמצע, בתוך החלל, עד 6 מ'). כך מסדרון ארוך מקבל שתי נקודות
//     (מסדרון ואגף השינה), וסוויטה מצולמת מהחלק שרואה גם את הכניסה וגם את המקלחת.
//   * נקודה שנופלת על מיטה זזה אל הדלת: 70 ס"מ פנימה ו-35 ס"מ לצד מרכז החדר. במרכז החדר
//     המצלמה עומדת בתוך המיטה, והפנורמה נראית כמו שמיכה ענקית.
//   * נקודה שעדיין נופלת בתוך רהיט (אסלה, כיור, ארון) זזה לנקודה הפנויה הקרובה בתוך החלל, 35 ס"מ לפחות מהקיר
//     ו-25 ס"מ מכל רהיט. בפנטהאוז ב-my city המודל הניח אסלה על מרכז החדר, והמצלמה עמדה עליה (21.12.2026).
//   * כיוון הפתיחה הוא מהפתח שממנו נכנסים אל הנקודה, כלומר אל תוך החדר. בחלל הראשון - אל
//     הפתח הרחב ביותר החוצה (הזזה למרפסת או חלון).
//   * תגית יושבת על הפתח ולא על מרכז החדר הבא: yaw = atan2(dx, -dy), כש-dx מזרחה ו-dy דרומה
//     בפיקסלי התוכנית. בין שתי נקודות באותו חלל - על המעבר הראשון בדרך.
//   * שטח לכרטיס: סכום המלבנים של החלל (ס"מ לפיקסל בריבוע). ממספר 10 מ"ר ומעלה - שלם, מתחת -
//     ספרה אחת אחרי הנקודה. למסדרון אין שטח.
//
// הפלט הוא טיוטה: הבעלים רואה/ה את התוצאה לפני פרסום (שלב 7), ובפיילוט תגית אחת תוקנה ביד
// כי הפתח הסתתר מאחורי עמוד.
// ============================================================================

import { SERVICE_BALCONY, type PlanModel, type Rect, type Room, type Wall } from "./plan-model.ts";

export type ShotLink = { to: string; x: number; y: number; yaw: number };
export type Shot = {
  id: string;
  title: string;
  /** מזהה החדר במודל שבו הנקודה יושבת */
  room: string;
  x: number;
  y: number;
  yaw: number;
  /** מ"ר לכרטיס, או null (מסדרון, נקודה שנייה באותו חלל) */
  area: number | null;
  order: number;
  links: ShotLink[];
  /** הפתחים בקירות החלל: חלונות, דלתות והזזות, ו-r: מעקות על גבול החלל. שלב 4 אומר אותם למודל, כדי שלא ימציא
   *  חלון. r נוסף ב-19.12.2026: עבודה שצולמה לפניו אין לה אותו, וחסר נקרא "לא ידוע" ולא "אין מעקה" */
  openings: { w: number; d: number; s: number; r?: number };
  /** סוגי הרהיטים שבחלל (furniture[0] במודל, ממוין, עם כפילויות), כדי ששלב 4 יגיד למודל מה יש ומה אין: חדר רחצה
   *  ריק במודל קיבל אסלה, כיור ומראה (21.12.2026). חסר בעבודה ישנה - "לא ידוע", ולא "ריק" */
  fx?: string[];
  /** אינדקס החלל (כמה חדרים מחוברים, למשל סלון עם המסדרון שלו) שהנקודה בו. נקודות עם אותו space חולקות את fx.
   *  בעבודה ישנה חסר - ואז משווים לפי room */
  space?: number;
};
export type ShotPlan = {
  shots: Shot[];
  /** חללים שאין אליהם מעבר מהחלל הראשון (בדרך כלל קריאה חלקית של קיר) */
  unreached: string[];
};

type Kind = "living" | "kitchen" | "balcony" | "service" | "mamad" | "wc" | "laundry" | "bath" | "master" | "corridor" | "bedroom" | "other";
type Piece = { room: Room; r: Rect; space: number; area: number };
type Space = { name: string; kind: Kind; pieces: number[] };
type Passage = { a: number; b: number; x: number; y: number; type: "d" | "s" | "open"; axis: "h" | "v" };
type Draft = { space: number; piece: number; x: number; y: number; covers: number[] };

const KIND_RULES: [RegExp, Kind][] = [
  [/סלון|מגורים|טרקלין/, "living"],
  [/מטבח/, "kitchen"],
  [SERVICE_BALCONY, "service"],
  [/מרפסת|גינה|גג/, "balcony"],
  [/ממ"?ד|ממ״ד|מרחב\s*מוגן/, "mamad"],
  // "חדר שירות" הוא חדר כביסה, לא חדר שינה: לפני הכלל הזה "חדר" תפס אותו, והשדרוג הוסיף מיטה (21.12.2026)
  [/חדר\s*שירות(?!ים|י)/, "laundry"],
  [/ב\.\s*ש|שירותי|שירותים|wc/i, "wc"],
  [/כביסה/, "laundry"],
  [/רחצה|אמבט|מקלחת/, "bath"],
  [/הורים|מאסטר|סוויטה/, "master"],
  [/מסדרון|פרוזדור|מבואה|כניסה|מעבר/, "corridor"],
  [/חדר|שינה|ילדים|עבודה/, "bedroom"],
];
const TITLES: Partial<Record<Kind, string>> = {
  living: "סלון", kitchen: "מטבח", balcony: "מרפסת", service: "מרפסת שירות", mamad: 'ממ"ד',
  wc: "שירותי אורחים", laundry: "חדר כביסה", bath: "חדר רחצה", master: "סוויטת הורים",
  corridor: "מסדרון", bedroom: "חדר שינה",
};
const IDS: Record<Kind, string> = {
  living: "living", kitchen: "kitchen", balcony: "balcony", service: "service", mamad: "mamad", wc: "wc",
  laundry: "laundry", bath: "bath", master: "master", corridor: "hall", bedroom: "bed", other: "room",
};
const SLEEP: Kind[] = ["bedroom", "master", "mamad"];

export function roomKind(name: string): Kind {
  for (const [re, k] of KIND_RULES) if (re.test(name)) return k;
  return "other";
}

/** yaw של Pannellum במעלות שלמות, (-180, 180], מנקודה אל נקודה בפיקסלי התוכנית */
export function yawTo(fx: number, fy: number, tx: number, ty: number): number {
  let d = Math.round(Math.atan2(tx - fx, -(ty - fy)) * 180 / Math.PI);
  if (d <= -180) d += 360;
  return d;
}

const cx = (r: Rect) => (r[0] + r[2]) / 2, cy = (r: Rect) => (r[1] + r[3]) / 2;
const inRect = (r: Rect, x: number, y: number, pad = 0) => x >= r[0] - pad && x <= r[2] + pad && y >= r[1] - pad && y <= r[3] + pad;

/** גבול משותף של שני מלבנים: ציר, קואורדינטה, וטווח החפיפה. null אם אינם נוגעים */
function sharedEdge(A: Rect, B: Rect, tol: number, minLen: number): { axis: "h" | "v"; c: number; lo: number; hi: number } | null {
  const lo = (a: number, b: number) => Math.max(a, b), hi = (a: number, b: number) => Math.min(a, b);
  for (const [p, q] of [[A[2], B[0]], [B[2], A[0]]]) {
    const ylo = lo(A[1], B[1]), yhi = hi(A[3], B[3]);
    if (Math.abs(p - q) <= tol && yhi - ylo >= minLen) return { axis: "v", c: (p + q) / 2, lo: ylo, hi: yhi };
  }
  for (const [p, q] of [[A[3], B[1]], [B[3], A[1]]]) {
    const xlo = lo(A[0], B[0]), xhi = hi(A[2], B[2]);
    if (Math.abs(p - q) <= tol && xhi - xlo >= minLen) return { axis: "h", c: (p + q) / 2, lo: xlo, hi: xhi };
  }
  return null;
}

/** המעברים בגבול: פתחים (d/s) בקירות שעליו, וקטעים פתוחים בלי קיר */
function edgePassages(e: { axis: "h" | "v"; c: number; lo: number; hi: number }, walls: Wall[], tol: number, openMin: number) {
  const out: { at: number; c: number; type: "d" | "s" | "open" }[] = [];
  const covered: [number, number][] = [];
  for (const w of walls) {
    const wc = e.axis === "h" ? w.h : w.v;
    if (wc == null || Math.abs(wc - e.c) > tol) continue;
    const a = Math.max(w.a, e.lo), b = Math.min(w.b, e.hi);
    if (b <= a) continue;
    covered.push([a, b]);
    for (const o of w.o || []) {
      if (o[0] === "w") continue;
      // פתח ששייך לגבול הזה: האמצע שלו עליו (דלת בפינה לא נותנת מעבר גם לחדר השכן)
      const mid = (o[1] + o[2]) / 2;
      if (mid >= e.lo && mid <= e.hi) out.push({ at: mid, c: wc, type: o[0] });
    }
  }
  covered.sort((p, q) => p[0] - q[0]);
  let cur = e.lo;
  for (const [a, b] of [...covered, [e.hi, e.hi] as [number, number]]) {
    if (a - cur >= openMin) out.push({ at: (cur + a) / 2, c: e.c, type: "open" });
    cur = Math.max(cur, b);
  }
  return out;
}

/** האם רואים את q מ-p: בלי קיר באמצע (פתח בקיר אינו חוסם), בלי גוש, ובתוך החלל */
function visible(p: [number, number], q: [number, number], walls: Wall[], solids: Rect[], pieces: Rect[], tol: number): boolean {
  const [px, py] = p, [qx, qy] = q;
  const len = Math.hypot(qx - px, qy - py);
  if (len < 1) return true;
  for (const w of walls) {
    const horiz = w.h != null;
    const wc = (horiz ? w.h : w.v) as number;
    const d0 = horiz ? py - wc : px - wc, d1 = horiz ? qy - wc : qx - wc;
    if (d0 === 0 || (d0 > 0) === (d1 > 0)) continue;
    const t = d0 / (d0 - d1);
    if (t > 1 - tol / len) continue; // הקיר שעליו המטרה יושבת
    const along = horiz ? px + t * (qx - px) : py + t * (qy - py);
    if (along < w.a || along > w.b) continue;
    if ((w.o || []).some((o) => o[0] !== "w" && along >= o[1] && along <= o[2])) continue;
    return false;
  }
  const steps = Math.ceil(len / 10);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (t * len > len - tol) break;
    const x = px + t * (qx - px), y = py + t * (qy - py);
    if (solids.some((s) => inRect(s, x, y))) return false;
    if (!pieces.some((r) => inRect(r, x, y, tol))) return false;
  }
  return true;
}

/** רוחב ועומק ברירת מחדל בס"מ, כמו CAT ב-assets/plan3d.js. מה שאינו כאן (שטיח, שמשייה, דמות) אינו מכשול למצלמה */
const FURN_CM: Record<string, [number, number]> = {
  bed2: [160, 200], bed1: [90, 200], sofa: [220, 95], arm: [85, 85], coffee: [100, 60], coffeeR: [90, 90], table: [240, 100],
  chair: [44, 44], wardrobe: [200, 60], desk: [140, 60], tv: [200, 40], island: [270, 90], kitchen: [300, 65], plant: [50, 50],
  lamp: [40, 40], tub: [170, 75], toilet: [40, 60], sink: [60, 48], shower: [100, 90], osofa: [220, 90], otable: [220, 90],
  ochair: [48, 48], lounger: [70, 190], planter: [90, 40], pool: [310, 555],
};

/** הנקודה בתוך רהיט (ועוד pad ס"מ מסביב); only מצמצם לסוגים */
function furnHit(model: PlanModel, x: number, y: number, scale: number, padCm: number, only?: RegExp): boolean {
  const pad = padCm / scale;
  return model.furniture.some((f) => {
    const cm = FURN_CM[f[0]];
    if (!cm || (only && !only.test(f[0]))) return false;
    const wide = f[4] ?? cm[0], long = f[5] ?? cm[1];
    const rot = ((f[3] % 180) + 180) % 180 === 90;
    const hw = (rot ? long : wide) / scale / 2, hh = (rot ? wide : long) / scale / 2;
    return Math.abs(x - f[1]) <= hw + pad && Math.abs(y - f[2]) <= hh + pad;
  });
}
const bedHit = (model: PlanModel, x: number, y: number, scale: number) => furnHit(model, x, y, scale, 30, /^bed/);

/** הנקודה הפנויה הקרובה בתוך החלקים: 35 ס"מ מהקירות, 25 ס"מ מכל רהיט, לא בתוך גוש. null - אין */
function freeSpot(model: PlanModel, rs: Rect[], x: number, y: number, scale: number): [number, number] | null {
  const inset = 35 / scale, step = 5 / scale;
  let best: [number, number] | null = null, bd = Infinity;
  for (const r of rs) {
    for (let px = r[0] + inset; px <= r[2] - inset; px += step) {
      for (let py = r[1] + inset; py <= r[3] - inset; py += step) {
        const d = Math.hypot(px - x, py - y);
        if (d >= bd || furnHit(model, px, py, scale, 25) || model.solids.some((q) => inRect(q, px, py))) continue;
        best = [px, py]; bd = d;
      }
    }
  }
  return best;
}

/** ס"מ לפיקסל של התוכנית, עם אותה ברירת מחדל בכל מי שמחשב מרחקים מהנקודות (planShots, doorWindows) */
export const shotScale = (settings: { scale?: number }) => (settings.scale && settings.scale > 0 ? settings.scale : 1.5);

export function planShots(model: PlanModel, settings: { scale?: number; start?: { x: number; y: number } | null } = {}): ShotPlan {
  const scale = shotScale(settings);
  const TOL = 30 / scale, MIN = 30 / scale, OPEN = 60 / scale, RANGE = 600 / scale;

  // 1. חדרי המודל לחלקים, וחלקים באותו שם שנוגעים - לחללים
  const pieces: Piece[] = [];
  for (const room of model.rooms) for (const r of room.r) pieces.push({ room, r, space: -1, area: (r[2] - r[0]) * (r[3] - r[1]) });
  const spaces: Space[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (pieces[i].space >= 0) continue;
    const s = spaces.length, name = pieces[i].room.name;
    spaces.push({ name, kind: roomKind(name), pieces: [] });
    const stack = [i];
    pieces[i].space = s;
    while (stack.length) {
      const k = stack.pop() as number;
      spaces[s].pieces.push(k);
      for (let j = 0; j < pieces.length; j++) {
        if (pieces[j].space >= 0 || pieces[j].room.name !== name) continue;
        // אותו שם לא מספיק: שני חדרי שינה בשם "חדר" עם קיר ביניהם הם שני חללים
        const e = sharedEdge(pieces[k].r, pieces[j].r, TOL, MIN);
        const open = e && edgePassages(e, model.walls, TOL, OPEN).some((p) => p.type === "open");
        if (open || rectsOverlap(pieces[k].r, pieces[j].r)) {
          pieces[j].space = s;
          stack.push(j);
        }
      }
    }
  }

  // 2. מעברים: בין חללים (תגיות), ובתוך חלל (הדרך בין שתי נקודות באותו מסדרון)
  const passages: Passage[] = [];
  const inner: { a: number; b: number; x: number; y: number }[] = [];
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const e = sharedEdge(pieces[i].r, pieces[j].r, TOL, MIN);
    if (!e) continue;
    for (const p of edgePassages(e, model.walls, TOL, OPEN)) {
      const x = e.axis === "h" ? p.at : p.c, y = e.axis === "h" ? p.c : p.at;
      if (pieces[i].space === pieces[j].space) inner.push({ a: i, b: j, x, y });
      else if (!passages.some((q) => Math.hypot(q.x - x, q.y - y) < TOL && new Set([q.a, q.b, pieces[i].space, pieces[j].space]).size === 2)) {
        passages.push({ a: pieces[i].space, b: pieces[j].space, x, y, type: p.type, axis: e.axis });
      }
    }
  }

  // 3. נקודות צילום: כיסוי חמדני של המעברים של כל חלל, ממרכזי החדרים שלו
  const drafts: Draft[] = [];
  const passOwner = new Map<string, number>(); // `${passage}:${space}` -> draft
  for (let s = 0; s < spaces.length; s++) {
    const mine = passages.map((p, k) => ({ p, k })).filter(({ p }) => p.a === s || p.b === s);
    if (!mine.length) continue;
    const rects = spaces[s].pieces.map((k) => pieces[k].r);
    const sees = (k: number, p: Passage) => {
      const c: [number, number] = [cx(pieces[k].r), cy(pieces[k].r)];
      return Math.hypot(p.x - c[0], p.y - c[1]) <= RANGE && visible(c, [p.x, p.y], model.walls, model.solids, rects, TOL);
    };
    const left = new Set(mine.map(({ k }) => k));
    const firstOfSpace = drafts.length;
    while (left.size) {
      let best = -1, bestN = 0;
      for (const k of spaces[s].pieces) {
        const n = mine.filter(({ p, k: pk }) => left.has(pk) && sees(k, p)).length;
        if (n > bestN || (n === bestN && n > 0 && pieces[k].area > pieces[best].area)) { best = k; bestN = n; }
      }
      if (best < 0) {
        // אף מרכז לא רואה את מה שנשאר: המעבר עובר לנקודה הקרובה, או לחדר הגדול אם אין עדיין נקודה
        if (drafts.length === firstOfSpace) {
          const k = spaces[s].pieces.reduce((m, q) => (pieces[q].area > pieces[m].area ? q : m));
          drafts.push({ space: s, piece: k, x: cx(pieces[k].r), y: cy(pieces[k].r), covers: [] });
        }
        for (const pk of left) {
          const p = passages[pk];
          let near = firstOfSpace;
          for (let d = firstOfSpace; d < drafts.length; d++) {
            if (Math.hypot(drafts[d].x - p.x, drafts[d].y - p.y) < Math.hypot(drafts[near].x - p.x, drafts[near].y - p.y)) near = d;
          }
          drafts[near].covers.push(pk);
          passOwner.set(`${pk}:${s}`, near);
        }
        break;
      }
      const d = drafts.length;
      drafts.push({ space: s, piece: best, x: cx(pieces[best].r), y: cy(pieces[best].r), covers: [] });
      for (const { p, k } of mine) if (left.has(k) && sees(best, p)) { left.delete(k); drafts[d].covers.push(k); passOwner.set(`${k}:${s}`, d); }
    }
  }

  // 4. הגרף: תגית לכל מעבר בין חללים, ובין שתי נקודות באותו חלל - על המעבר הראשון בדרך
  type Edge = { to: number; x: number; y: number };
  const adj: Edge[][] = drafts.map(() => []);
  passages.forEach((p, k) => {
    const da = passOwner.get(`${k}:${p.a}`), db = passOwner.get(`${k}:${p.b}`);
    if (da == null || db == null) return;
    adj[da].push({ to: db, x: p.x, y: p.y });
    adj[db].push({ to: da, x: p.x, y: p.y });
  });
  for (let d = 0; d < drafts.length; d++) for (let e = 0; e < d; e++) {
    if (drafts[d].space !== drafts[e].space) continue;
    const path = piecePath(drafts[e].piece, drafts[d].piece, inner);
    if (!path) continue;
    const first = path[0], last = path[path.length - 1];
    adj[e].push({ to: d, x: first.x, y: first.y });
    adj[d].push({ to: e, x: last.x, y: last.y });
  }

  for (let d = 0; d < adj.length; d++) {
    // שתי הזזות לאותה מרפסת הן תגית אחת: הקרובה לנקודה
    const best = new Map<number, Edge>();
    for (const e of adj[d]) {
      const b = best.get(e.to);
      if (!b || Math.hypot(e.x - drafts[d].x, e.y - drafts[d].y) < Math.hypot(b.x - drafts[d].x, b.y - drafts[d].y)) best.set(e.to, e);
    }
    adj[d] = [...best.values()];
  }

  // 5. סדר (לעומק, חדרים לפני המשך המסדרון) והחלל הראשון: זה שבו מתחיל הסיור התלת-ממדי
  const st = settings.start;
  const startPiece = st ? pieces.findIndex((p) => inRect(p.r, st.x, st.y)) : -1;
  let root = drafts.findIndex((d) => startPiece >= 0 && d.space === pieces[startPiece].space);
  if (root < 0) root = drafts.findIndex((d) => spaces[d.space].kind === "living");
  if (root < 0) root = drafts.reduce((m, d, i) => (m < 0 || spaces[d.space].pieces.length > spaces[drafts[m].space].pieces.length ? i : m), -1);
  const order: number[] = [], parentAt = new Map<number, [number, number]>();
  const seen = new Set<number>();
  const visit = (d: number) => {
    seen.add(d);
    order.push(d);
    const next = adj[d].filter((e) => !seen.has(e.to)).sort((p, q) => {
      const pc = spaces[drafts[p.to].space].kind === "corridor" ? 1 : 0, qc = spaces[drafts[q.to].space].kind === "corridor" ? 1 : 0;
      return pc - qc || Math.hypot(p.x - drafts[d].x, p.y - drafts[d].y) - Math.hypot(q.x - drafts[d].x, q.y - drafts[d].y);
    });
    for (const e of next) {
      if (seen.has(e.to)) continue;
      const back = adj[e.to].find((b) => b.to === d);
      parentAt.set(e.to, back ? [back.x, back.y] : [e.x, e.y]);
      visit(e.to);
    }
  };
  if (root >= 0) visit(root);

  // 6. נקודה שנופלת על מיטה זזה אל הדלת שממנה נכנסים
  for (const d of order) {
    const at = parentAt.get(d), dr = drafts[d];
    if (!at || !bedHit(model, dr.x, dr.y, scale)) continue;
    const [px, py] = at;
    const onEdge = (k: number) => {
      const q = pieces[k].r;
      return ((Math.abs(py - q[1]) <= TOL || Math.abs(py - q[3]) <= TOL) && px >= q[0] - TOL && px <= q[2] + TOL) ||
        ((Math.abs(px - q[0]) <= TOL || Math.abs(px - q[2]) <= TOL) && py >= q[1] - TOL && py <= q[3] + TOL);
    };
    const r = pieces[onEdge(dr.piece) ? dr.piece : (spaces[dr.space].pieces.find(onEdge) ?? dr.piece)].r;
    const horizDoor = Math.abs(py - r[1]) <= TOL || Math.abs(py - r[3]) <= TOL;
    const inward = 70 / scale, side = 35 / scale;
    if (horizDoor) {
      dr.y = py + (cy(r) > py ? inward : -inward);
      dr.x = px + Math.sign(cx(r) - px) * Math.min(side, Math.abs(cx(r) - px));
    } else {
      dr.x = px + (cx(r) > px ? inward : -inward);
      dr.y = py + Math.sign(cy(r) - py) * Math.min(side, Math.abs(cy(r) - py));
    }
  }

  // 6א. נקודה שעדיין על רהיט (אסלה במרכז חדר רחצה קטן) - לנקודה הפנויה הקרובה בחלל
  for (const d of order) {
    const dr = drafts[d];
    // הטריגר: בתוך הרהיט עצמו. לא שולחן נמוך במרכז פינת ישיבה - משם מצלמים את הפינה (המרפסת בפיילוט של דירה 19),
    // ולא מיטה - כלל 6 כבר הציב את הנקודה ליד הדלת, על קצה המיטה בכוונה
    if (!furnHit(model, dr.x, dr.y, scale, 0, /^(?!coffee|bed)/)) continue;
    // רק בתוך החלק שבו הנקודה יושבת: מה שהיא מכסה נקבע ממנה, וחלק אחר (או מאחורי גוש) לא נבדק שוב
    const own = spaces[dr.space].pieces.find((k) => inRect(pieces[k].r, dr.x, dr.y)) ?? dr.piece;
    const spot = freeSpot(model, [pieces[own].r], dr.x, dr.y, scale);
    if (spot) [dr.x, dr.y] = spot;
  }

  // 7. מזהים, כותרות, כיוון פתיחה ושטח
  const ids = new Map<number, string>(), titles = new Map<number, string>();
  const used = new Map<string, number>();
  const bedrooms = [...new Set(order.filter((d) => spaces[drafts[d].space].kind === "bedroom").map((d) => drafts[d].space))]
    .sort((p, q) => model.rooms.indexOf(pieces[spaces[p].pieces[0]].room) - model.rooms.indexOf(pieces[spaces[q].pieces[0]].room));
  for (const d of order) {
    const sp = spaces[drafts[d].space];
    let base = IDS[sp.kind], title = TITLES[sp.kind] ?? sp.name;
    const nb = adj[d].map((e) => spaces[drafts[e.to].space]);
    if (sp.kind === "bedroom") base = `bed${bedrooms.indexOf(drafts[d].space) + 1}`;
    if (sp.kind === "bath" && nb.length && nb.every((s) => s.kind === "master")) { base = "mbath"; title = "מקלחת הורים"; }
    if (sp.kind === "corridor" && order.some((o) => o !== d && drafts[o].space === drafts[d].space && order.indexOf(o) < order.indexOf(d))) {
      const rooms = nb.filter((s) => s.kind !== "corridor");
      if (rooms.length && rooms.every((s) => SLEEP.includes(s.kind) || s.kind === "bath")) { base = "wing"; title = "אגף השינה"; }
    }
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    ids.set(d, n === 1 ? base : `${base}_${n}`);
    titles.set(d, title);
  }

  const rootYaw = (d: number) => {
    // אל הפתח הרחב ביותר בקירות של החדר: הזזה למרפסת, אחרת החלון הגדול
    const r = pieces[drafts[d].piece].r;
    let best: { w: number; x: number; y: number } | null = null;
    for (const w of model.walls) for (const o of w.o || []) {
      if (o[0] === "d") continue;
      const horiz = w.h != null, c = (horiz ? w.h : w.v) as number, mid = (o[1] + o[2]) / 2;
      const onEdge = horiz ? (Math.abs(c - r[1]) <= TOL || Math.abs(c - r[3]) <= TOL) && mid >= r[0] && mid <= r[2]
        : (Math.abs(c - r[0]) <= TOL || Math.abs(c - r[2]) <= TOL) && mid >= r[1] && mid <= r[3];
      const width = (o[2] - o[1]) * (o[0] === "s" ? 2 : 1);
      if (onEdge && (!best || width > best.w)) best = { w: width, x: horiz ? mid : c, y: horiz ? c : mid };
    }
    return best ? yawTo(drafts[d].x, drafts[d].y, best.x, best.y) : 0;
  };

  const areaShown = new Set<number>();
  const shots: Shot[] = order.map((d, i) => {
    const dr = drafts[d], sp = spaces[dr.space];
    const at = parentAt.get(d);
    let area: number | null = null;
    if (sp.kind !== "corridor" && !areaShown.has(dr.space)) {
      areaShown.add(dr.space);
      const sqm = unionArea(sp.pieces.map((k) => pieces[k].r)) * scale * scale / 10000;
      area = sqm >= 10 ? Math.round(sqm) : Math.round(sqm * 10) / 10;
    }
    return {
      id: ids.get(d) as string,
      title: titles.get(d) as string,
      room: pieces[dr.piece].room.id,
      space: dr.space,
      x: Math.round(dr.x),
      y: Math.round(dr.y),
      yaw: at ? yawTo(at[0], at[1], dr.x, dr.y) : rootYaw(d),
      area,
      order: i,
      links: adj[d].map((e) => ({ to: ids.get(e.to) as string, x: Math.round(e.x), y: Math.round(e.y), yaw: yawTo(dr.x, dr.y, e.x, e.y) }))
        .filter((l) => l.to),
      openings: spaceOpenings(sp.pieces.map((k) => pieces[k].r), model.walls, TOL),
      fx: model.furniture.filter((f) => sp.pieces.some((k) => inRect(pieces[k].r, f[1], f[2]))).map((f) => f[0]).sort(),
    };
  });
  // חלל שאחת הנקודות שלו לא הושגה נחשב לא מושג: נקודה לא נעלמת בשקט
  const inOrder = new Set(order);
  const missing = new Set(drafts.filter((_, d) => !inOrder.has(d)).map((d) => d.space));
  const unreached = spaces.filter((_, s) => missing.has(s) || !drafts.some((d) => d.space === s)).map((s) => s.name);
  return { shots, unreached };
}

/** הפתחים שהאמצע שלהם על גבול החלל, ולא על קיר פנימי בין שני חלקים שלו */
function spaceOpenings(rs: Rect[], walls: Wall[], tol: number) {
  const n = { w: 0, d: 0, s: 0, r: 0 };
  // מעקה שיושב על צלע של החלל (חופף לה באורך): מרפסת פתוחה, לא סגורה בקירות
  for (const w of walls) {
    if (w.t !== "rail") continue;
    const horiz = w.h != null, c = (horiz ? w.h : w.v) as number;
    if (rs.some((r) => horiz
      ? (Math.abs(c - r[1]) <= tol || Math.abs(c - r[3]) <= tol) && Math.min(w.b, r[2]) - Math.max(w.a, r[0]) > tol
      : (Math.abs(c - r[0]) <= tol || Math.abs(c - r[2]) <= tol) && Math.min(w.b, r[3]) - Math.max(w.a, r[1]) > tol)) n.r++;
  }
  for (const w of walls) for (const o of w.o || []) {
    const horiz = w.h != null, c = (horiz ? w.h : w.v) as number, mid = (o[1] + o[2]) / 2;
    const x = horiz ? mid : c, y = horiz ? c : mid;
    const onEdge = rs.some((r) => inRect(r, x, y, tol) && (horiz
      ? Math.abs(c - r[1]) <= tol || Math.abs(c - r[3]) <= tol
      : Math.abs(c - r[0]) <= tol || Math.abs(c - r[2]) <= tol));
    // גבול פנימי: משני צדי הקיר יש חלק של אותו חלל
    const side = (k: number) => rs.some((r) => horiz ? inRect(r, x, y + k * tol) : inRect(r, x + k * tol, y));
    if (onEdge && !(side(1) && side(-1))) n[o[0] as "w" | "d" | "s"]++;
  }
  return n;
}

function unionArea(rs: Rect[]): number {
  const xs = [...new Set(rs.flatMap((r) => [r[0], r[2]]))].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2;
    const ys = rs.filter((r) => r[0] <= mx && mx <= r[2]).map((r) => [r[1], r[3]]).sort((a, b) => a[0] - b[0]);
    let len = 0, lo = -Infinity, hi = -Infinity;
    for (const [a, b] of ys) {
      if (a > hi) { len += hi - lo > 0 ? hi - lo : 0; lo = a; hi = b; } else hi = Math.max(hi, b);
    }
    len += hi - lo > 0 ? hi - lo : 0;
    sum += len * (xs[i + 1] - xs[i]);
  }
  return sum;
}

function rectsOverlap(A: Rect, B: Rect): boolean {
  return A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3];
}

/** הדרך בין שני חדרים באותו חלל, דרך המעברים הפנימיים: הנקודות שעל הגבולות, לפי הסדר */
function piecePath(from: number, to: number, inner: { a: number; b: number; x: number; y: number }[]) {
  const prev = new Map<number, { p: number; x: number; y: number }>();
  const q = [from], seen = new Set([from]);
  while (q.length) {
    const k = q.shift() as number;
    if (k === to) break;
    for (const e of inner) {
      const n = e.a === k ? e.b : e.b === k ? e.a : -1;
      if (n < 0 || seen.has(n)) continue;
      seen.add(n);
      prev.set(n, { p: k, x: e.x, y: e.y });
      q.push(n);
    }
  }
  if (!seen.has(to) || from === to) return null;
  const pts: { x: number; y: number }[] = [];
  for (let k = to; k !== from;) { const s = prev.get(k)!; pts.unshift({ x: s.x, y: s.y }); k = s.p; }
  return pts;
}
