// ============================================================================
// pano-upgrade.ts - שלב 4 בהפקת חבילת הסיורים: שדרוג פנורמה גולמית לצילום (docs/virtual-tour-360.md,
// "שדרוג ובקרה").
//
// הפנורמה הגולמית (Plan3D.pano, לבנה) נשלחת ל-gpt-image-2 של OpenAI (‏/v1/images/edits) עם פרומפט לפי
// סוג החלל והעיר. מה שנלמד בניסוי על 14 החדרים של דירה 19 (17-18.12.2026) ונכנס לכאן:
//   * gpt-image-2 נאמן לקירות ולפתחים יותר מ-Gemini, וברוב החדרים גם יותר מ-Higgsfield.
//   * בחדרים קטנים בלי חלון הוא ממציא חלון (מראה שהפכה לחלון, פתח עם מעקה). כל קריאה מוסיפה `notes`:
//     כמה חלונות ודלתות יש בחלל לפי המודל (Shot.openings), כעובדות שגוברות. עד 19.12.2026 הן נשלחו רק
//     בניסיון החוזר, ובריצה הראשונה החלון במקום המראה ובמקלחת עבר את בדיקת הקווים (75% ו-81%).
//   * אין חפצים ואין חומרים קבועים בפרומפט: "מכונת כביסה" בחדר הכביסה וריצוף במרפסת שינו את מה
//     שנראה ברינדור. הריצוף נשאר של הרינדור, רק נעשה אמיתי.
//   * גם עם העובדות, בהרצה השנייה (19.12.2026) המראה באמבטיה שוב הפכה לחלון, וחדר הכביסה קיבל נוף בפתח
//     למרפסת שירות סגורה. לכן העובדות אומרות גם מה רואים דרך כל פתח, ובחדרי הרחצה איפה המראה; ובצד
//     הרינדור המראה משקפת חדר ולא שמיים (envRoom ב-plan3d.js).
//   * הנוף מהחלון לפי העיר. נוף שלא כתוב מקבל ים, גם בעפולה.
// ============================================================================
import type { Shot } from "./tour-shots.ts";
import type { Wall } from "./plan-model.ts";
import { logAiUsage, openaiRow } from "./ai-usage.ts";

export const UPGRADE_MODEL = "gpt-image-2";
/** ‏2048x1024 הוא 2:1, כמו הפנורמה. התקבל ב-API הישיר בניסוי */
export const UPGRADE_SIZE = "2048x1024";
// ‏~62 שניות בניסוי. התקרה משאירה את הקריאה כולה (הורדה, מודל, העלאה) מתחת ל-150 שניות של פונקציה
const OPENAI_TIMEOUT_MS = 120_000;

/** סוג החלל לפי מזהה הנקודה (tour-shots.ts, IDS): bed2, hall_2 → bed, hall */
const ROOMS: Record<string, { name: string; look: string; outdoor?: boolean }> = {
  living: { name: "living room", look: "soft fabric sofa, textured off-white walls" },
  kitchen: { name: "open-plan kitchen", look: "matte kitchen cabinets with a stone countertop" },
  hall: { name: "entrance hallway", look: "off-white textured walls, interior doors in the colour of the render" },
  wing: { name: "bedroom-wing corridor", look: "off-white textured walls, interior doors in the colour of the render" },
  mamad: { name: "reinforced safe room used as a study", look: "off-white walls, a heavy steel blast window" },
  bed: { name: "bedroom", look: "soft bedding, textured off-white walls" },
  master: { name: "master bedroom", look: "soft linen bedding, textured off-white walls" },
  // בלי כלים סניטריים בתיאור: אלה מהעובדות (shot.fx). "white toilet and small basin" הוסיף כיור ומראה לשירותים שיש בהם
  // רק אסלה, ו"white sanitary ware" מילא חדר רחצה ריק (21.12.2026)
  bath: { name: "family bathroom", look: "porcelain wall tiles, matte black taps" },
  mbath: { name: "en-suite shower room", look: "porcelain wall tiles, matte black taps" },
  wc: { name: "guest toilet", look: "porcelain tiles" },
  // בלי ארונות בתיאור: חדר כביסה ריק במודל (fx), והעובדות אומרות "השאר ריק" - שתי הוראות סותרות
  laundry: { name: "laundry room", look: "plain off-white walls" },
  // בלי "מעקה" בתיאור: מרפסת שירות סגורה בקירות קיבלה ממנו מעקה ונוף בקיר (19.12.2026). המעקה, כשיש, מגיע מהעובדות (openings.r)
  balcony: { name: "apartment balcony", look: "the floor, walls and any railing exactly as in the render", outdoor: true },
  service: { name: "small open-air utility balcony", look: "plain walls exactly as in the render", outdoor: true },
  room: { name: "room", look: "textured off-white walls" },
};

/** הנוף מהחלונות לפי עיר. עיר שאינה כאן מקבלת נוף עירוני כללי, ולעולם לא ים */
const VIEWS: Record<string, string> = {
  "עפולה": "an inland Israeli city view in the Jezreel Valley (Afula): low residential buildings, rooftops, trees, flat green fields, distant hills",
};
const DEFAULT_VIEW = "an inland Israeli residential neighbourhood: low residential buildings, rooftops, trees";

export function roomOf(shotId: string): string {
  const base = shotId.replace(/_\d+$/, "").replace(/^bed\d+$/, "bed");
  return ROOMS[base] ? base : "room";
}

/** החללים הרטובים: כיור עם מראה (BUILD.sink ב-plan3d.js) וחיפוי קרמיקה (wetTiles), שהשדרוג נותן לו פוגות */
const WET_ROOMS = new Set(["bath", "mbath", "wc"]);
/** בדיקת הנוף (view) אינה חלה על חדר רטוב: החיפוי שהפרומפט מבקש ("porcelain wall tiles") הוא מרקם על קיר שהיה
 *  חלק ברינדור, והבדיקה סופרת אותו כנוף. בריצה 12 (21.12.2026) חדר רחצה נאמן סומן בשני הניסיונות (141 ו-208), ובריצה
 *  11 עבר ב-119. מה שנשאר עליו: ציון הקווים, ובדיקת הפתחים מבחוץ (שאינה בודקת פתח אל חדר רטוב, מאותה סיבה).
 *  חלון במקום מראה כבר לא נתפס כאן: מאז envRoom (#1687) המראות נשארו מראות בכל הריצות */
export const viewChecked = (shotId: string) => !WET_ROOMS.has(roomOf(shotId));

/** מה שיש בחלל לפי המודל, במילים. בכל ניסיון (הניסוי: הפך 53% ל-78% ברחצה).
 *  `shots` - כל הנקודות של העבודה: מהן נאמר מה רואים דרך כל פתח (shot.links). בלי זה חדר הכביסה קיבל מעקה ונוף
 *  בפתח למרפסת השירות, שבמודל סגורה בקירות (19.12.2026) */
type NoteShot = Pick<Shot, "id" | "openings" | "links" | "fx"> & { room?: string; space?: number };
/** שתי נקודות באותו חלל (ולכן עם אותו fx). בעבודה בלי space - לפי room, שמכסה רק חלל של חדר אחד */
const sameSpace = (a: NoteShot, b: NoteShot) =>
  a.id !== b.id && (a.space !== undefined && b.space !== undefined ? a.space === b.space : !!a.room && a.room === b.room);

/** furniture[0] במודל, במילים. מה שאינו כאן (שטיח, דמות) אינו נאמר */
const FX_NAMES: Record<string, [string, string]> = {
  bed2: ["double bed", "double beds"], bed1: ["single bed", "single beds"], sofa: ["sofa", "sofas"], arm: ["armchair", "armchairs"],
  coffee: ["coffee table", "coffee tables"], coffeeR: ["round coffee table", "round coffee tables"], table: ["dining table", "dining tables"],
  chair: ["chair", "chairs"], wardrobe: ["wardrobe", "wardrobes"], desk: ["desk", "desks"], tv: ["TV unit", "TV units"],
  island: ["kitchen island", "kitchen islands"], kitchen: ["run of kitchen cabinets", "runs of kitchen cabinets"],
  plant: ["potted plant", "potted plants"], lamp: ["floor lamp", "floor lamps"], tub: ["bathtub", "bathtubs"],
  toilet: ["toilet", "toilets"], sink: ["basin with a vanity", "basins with vanities"], shower: ["shower", "showers"],
  osofa: ["outdoor sofa", "outdoor sofas"], otable: ["outdoor table", "outdoor tables"], ochair: ["outdoor chair", "outdoor chairs"],
  lounger: ["sun lounger", "sun loungers"], planter: ["planter", "planters"], pool: ["swimming pool", "swimming pools"],
};
/** הריהוט במילים ("one desk, 2 chairs"), "" לחלל ריק, ו-undefined לעבודה ישנה (בלי fx) */
function fxList(fx: string[] | undefined): string | undefined {
  if (!fx) return undefined;
  const n = new Map<string, number>();
  for (const t of fx) if (FX_NAMES[t]) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].map(([t, k]) => `${k === 1 ? "one" : k} ${FX_NAMES[t][k === 1 ? 0 : 1]}`).join(", ");
}
/** מה יש בחלל, או שהוא ריק. בעבודה ישנה (בלי fx) לא אומרים כלום.
 *  `part` - החלל מצולם מכמה נקודות, ומכאן רואים רק חלק ממנו: הנקודה במסדרון של "סלון, אוכל ומטבח" קיבלה "הריהוט
 *  כאן הוא בדיוק: ספה, אי, שולחן אוכל", והשדרוג הכניס פינת אוכל ומטבח לפתחי חדרי השינה (ריצה 11, 21.12.2026) */
function furnitureNote(fx: string[] | undefined, part = false): string {
  const list = fxList(fx);
  if (list === undefined) return "";
  if (part && list) return `This is one part of a larger space that contains at most: ${list}. From this point only some of it, or none of it, is in view: keep exactly the items visible in the render, and never add any of the others to this part or to the rooms beyond its openings.`;
  if (!list) return "This room is EMPTY in the render: no furniture, no toilet, no basin, no mirror, no bath or shower and no appliance - keep it empty.";
  return `The furniture and fixtures in this room are exactly: ${list}. Do not add any other furniture, fixture, appliance or mirror.`;
}
/** מה יש בחלל שמעבר לפתח. בלי זה המסדרון בפנטהאוז קיבל פינת אוכל ומטבח במקום חדר שינה עם שולחן כתיבה, וסלון
 *  במקום חדר שינה (ריצה 11, 21.12.2026): השם לבדו ("the bedroom") לא עצר את המודל. חלל ריק אינו מתואר כריק:
 *  מסדרון ריק מוביל לחדרים הלאה, ורואים אותם דרכו */
function beyondNote(fx: string[] | undefined): string {
  return fxList(fx) ? `with ${fxList(fx)}` : "";
}
const BEYOND_RULE = "Each room seen through an opening keeps exactly the furniture shown in the render (and listed for it, where listed): never turn it into a different kind of room, and never add kitchen, dining, living or bedroom furniture where the render has none.";

/** חלל שאין ממנו מבט החוצה: בלי חלון, בלי הזזה, ובחלל פתוח גם בלי מעקה (r === 0; עבודה ישנה בלי r - לא ידוע,
 *  ולכן לא). הכלל האחד ל-roomNotes (מה אומרים למודל) ול-doorWindows (מה בודקים בתמונה) */
function blind(to: NoteShot): boolean {
  return !to.openings.w && !to.openings.s && (!ROOMS[roomOf(to.id)].outdoor || to.openings.r === 0);
}
export function roomNotes(shot: NoteShot, shots: NoteShot[]): string {
  const o = shot.openings;
  const count = (n: number, one: string, many: string) => `${n === 1 ? "one" : n} ${n === 1 ? one : many}`;
  const me = roomOf(shot.id);
  const byId = new Map(shots.map((s) => [s.id, s]));
  const next: string[] = [];
  for (const l of shot.links || []) {
    const to = byId.get(l.to), kind = roomOf(l.to);
    if (!to?.openings || kind === me) continue;
    byId.delete(l.to);
    // רק חלל ללא המשך (כל הקישורים שלו חוזרים לכאן) ובלי חלונות: דרכו רואים רק קירות. במסדרון רואים חדרים הלאה.
    // נשען על כך שהגרף של planShots שלם: חלל שלא הושג (unreached) אינו ברשימה ולא יתואר
    // ובחלל פתוח גם בלי מעקה על הגבול (r === 0; עבודה ישנה בלי r - לא ידוע, ולכן בלי הסתייגות)
    const closed = blind(to) && (to.links || []).every((k) => k.to === shot.id);
    // הקירות שם חלקים כמו ברינדור: בלי זה המודל נתן לקיר שמעבר לפתח טיח מחוספס ואור שמש, ובדיקת הפתחים (door)
    // סימנה את חדר הכביסה בשתי ריצות (103 ו-80, 20.12.2026)
    const plain = "its walls stay plain, smooth and evenly lit exactly as in the render, with no added texture, pattern, sun patch or object";
    const what = ROOMS[kind].outdoor ? `it is enclosed by full-height solid walls: no railing, no horizon, no buildings and no landscape - through the doorway you see only its plain walls, and sky only straight up above them; ${plain}` : `it has no window: only its solid walls are visible, no view; ${plain}`;
    // חלל שמצולם מכמה נקודות (סלון עם מסדרון): מהפתח רואים רק חלק ממנו, ורשימת כל הריהוט שלו הייתה מזמינה מטבח
    // בפתח של חדר שינה. רק השם, והכלל שאחרי הרשימה
    const parted = shots.some((t) => sameSpace(t, to));
    // מרפסת עם מעקה מעבר לדלת רגילה: זה ה"גבול הפתוח" שהכלל בראש הפרומפט מתיר בו נוף. בלי זה "פתח אינו חלון" היה מוחק אותו
    const open = !closed && ROOMS[kind].outdoor && (to.openings.r || 0) > 0
      ? "it is open-air with a railing along its open edge; the outside view is beyond that railing" : "";
    const notes = [parted ? "" : beyondNote(to.fx), closed ? what : open].filter(Boolean).join("; ");
    next.push(`the ${ROOMS[kind].name}${notes ? ` (${notes})` : ""}`);
  }
  // חלל פתוח: האם יש מעקה על הגבול. בלי r (עבודה ישנה) - לא אומרים דבר
  const out = ROOMS[me].outdoor && o.r !== undefined
    ? o.r
      ? `It is open-air with ${count(o.r, "railing", "railings")} along its open edge; the view is only beyond the railing.`
      : "It is open-air but enclosed by full-height solid walls on every side: NO railing, NO parapet, NO opening in any wall and NO view out; only the sky above."
    : "";
  const parts = [
    out,
    o.w ? `This room has exactly ${count(o.w, "window", "windows")}.` : "This room has NO window at all.",
    o.s ? `It has ${count(o.s, "glass sliding door", "glass sliding doors")}.` : "",
    o.d ? `It has ${count(o.d, "door or doorway", "doors or doorways")}; through a doorway the next room stays as it is in the render.` : "",
    next.length ? `Through its doors and openings you see: ${next.join("; ")}.` : "",
    next.length && shots.some((t) => t.fx) ? BEYOND_RULE : "",
    "Every other wall area is a solid wall, also at the left and right edges of the panorama.",
    furnitureNote(shot.fx, shots.some((t) => sameSpace(t, shot))),
    // המראה רק מעל כיור שקיים: בעבודה ישנה (בלי fx) כמו קודם
    WET_ROOMS.has(me) && (!shot.fx || shot.fx.includes("sink"))
      ? "The rectangle above the basin is a MIRROR: it stays a mirror with a soft reflection of this same room, never a window and never a view outside; a cabinet stays a cabinet."
      : "A mirror stays a mirror, a cabinet stays a cabinet; nothing becomes a window or an opening.",
  ];
  return parts.filter(Boolean).join(" ");
}

export type DoorWindow = { yaw: number; half: number; top: number; bot: number };
/** גובה המצלמה בפנורמה (EYE_H ב-plan3d.js) */
const EYE_CM = 148;

/** בדיקת הפתחים של העובד (line-score.js, door): היכן בפנורמה הפתחים של הנקודה אל חלל עיוור (blind). במעלות:
 *  yaw כמו ShotLink.yaw (0 = מעלה התוכנית, כמו lon ב-pano של plan3d.js), חצי רוחב של 40 ס"מ, ומ-55 ס"מ מעל גובה
 *  העיניים עד 12 מעלות מתחת לאופק (הרצפה שמעבר לפתח מקבלת מרקם בשדרוג, ואינה נוף).
 *  בלי תנאי "אין המשך" של roomNotes, בכוונה: הבדיקה רואה גם שני חדרים הלאה. מסדרון עיוור שמוביל לחדר עם חלון
 *  נבדק גם הוא, והחלון שרואים דרכו אינו נספר: הוא כבר מרקם ברינדור, והשמיים שלו מוחרגים (calm ב-line-score.js).
 *  קישור לנקודה אחרת באותו חלל (wing ו-wing_2) אינו פתח, וגם roomNotes מדלגת עליו.
 *  ופתח אל חלל רטוב אינו נבדק: האריחים ברינדור חלקים, והשדרוג נותן להם פוגות ומרקם בצדק. בדירה 19 (20.12.2026) זה
 *  היה ה-85 של חדר הכביסה הנאמן, וגם ה-103 וה-80 של הריצה שלפניו; בלעדיו 13 ההמצאות בכיול נשארות 80 ומעלה, והנאמנות 0 */
export function doorWindows(shot: NoteShot & Pick<Shot, "x" | "y">, shots: NoteShot[], scale: number): DoorWindow[] {
  const byId = new Map(shots.map((s) => [s.id, s]));
  const deg = (v: number) => v * 180 / Math.PI;
  const space = (id: string) => id.replace(/_\d+$/, "");
  return (shot.links || []).flatMap((l) => {
    if (space(l.to) === space(shot.id) || WET_ROOMS.has(roomOf(l.to))) return [];
    const to = byId.get(l.to);
    const d = Math.hypot(l.x - shot.x, l.y - shot.y) * scale;
    if (!to?.openings || !blind(to) || !(d > 20)) return [];
    return [{ yaw: l.yaw, half: deg(Math.atan(40 / d)), top: deg(Math.atan(55 / d)), bot: -Math.min(12, deg(Math.atan(120 / d))) }];
  });
}

/** בדיקת הקווים של העובד (line-score.js, score) במרפסת: היכן בפנורמה רואים מעבר למעקה. במעלות, באותו מבנה כמו
 *  DoorWindow: לכל נקודה על מעקה שנראה מהנקודה (כל 10 ס"מ), מהאופק ועד הרצפה שלרגלי המעקה. שם השדרוג מצייר את הנוף
 *  שהפרומפט מבקש, וברינדור יש שם משטח הקרקע הבהיר של הצופה ולא שמיים, ולכן ההחרגה של השמיים אינה חלה עליו: כל קו בנוף
 *  נספר "בלי מקור", ומרפסת נאמנה של דירה 19 קיבלה 66% ו-54% (ריצה 15, 22.12.2026). עם ההחרגה: 91%. ניסיון שהזיז
 *  מסגרות של דלתות נשאר מתחת לסף (68%), כי מה שמחוץ לרצועה נבדק כרגיל.
 *  רק בנקודה במרפסת (outdoor), ורק מעקה שאין קיר בינו לבין הנקודה: מעקה שמאחורי קיר היה מסתיר רצועה של קיר אמיתי.
 *  פתחים בקיר אינם נחשבים - מעקה שרואים דרך דלת פשוט אינו מוחרג, וזה הכיוון הבטוח */
export function railWindows(shot: Pick<Shot, "id" | "x" | "y">, walls: Wall[], scale: number): DoorWindow[] {
  if (!ROOMS[roomOf(shot.id)].outdoor) return [];
  const deg = (v: number) => v * 180 / Math.PI;
  const seg = (w: Wall) => (w.h !== undefined ? [w.a, w.h, w.b, w.h] : [w.v ?? 0, w.a, w.v ?? 0, w.b]);
  const solid = walls.filter((w) => w.t !== "rail").map(seg);
  // חיתוך ממש של הקטע מהנקודה אל p עם קיר; נגיעה בקצה (מעקה שנשען על קיר) אינה חסימה
  const blocked = (px: number, py: number) => solid.some(([ax, ay, bx, by]) => {
    const d = (px - shot.x) * (by - ay) - (py - shot.y) * (bx - ax);
    if (Math.abs(d) < 1e-9) return false;
    const t = ((ax - shot.x) * (by - ay) - (ay - shot.y) * (bx - ax)) / d;
    const u = ((ax - shot.x) * (py - shot.y) - (ay - shot.y) * (px - shot.x)) / d;
    return t > 0.001 && t < 0.98 && u > 0.001 && u < 0.999;
  });
  const out: DoorWindow[] = [];
  for (const w of walls) {
    if (w.t !== "rail") continue;
    const [x1, y1, x2, y2] = seg(w), len = Math.hypot(x2 - x1, y2 - y1) * scale, n = Math.max(1, Math.ceil(len / 10));
    for (let i = 0; i <= n; i++) {
      const px = x1 + (x2 - x1) * i / n, py = y1 + (y2 - y1) * i / n;
      const d = Math.hypot(px - shot.x, py - shot.y) * scale;
      if (!(d > 20) || blocked(px, py)) continue;
      const yaw = deg(Math.atan2(px - shot.x, -(py - shot.y)));
      out.push({ yaw: Math.round(yaw * 10) / 10, half: Math.round((deg(Math.atan(8 / d)) + 0.3) * 100) / 100, top: 1.5, bot: Math.round((-deg(Math.atan(EYE_CM / d)) - 1.5) * 10) / 10 });
    }
  }
  return out;
}

export function promptFor(shotId: string, city: string, notes = ""): string {
  const r = ROOMS[roomOf(shotId)];
  return [
    `Edit this equirectangular 360 panorama of an apartment ${r.name}: keep EXACTLY the same geometry, camera position,`,
    "layout, furniture and fixture positions, walls, windows, doors, openings and proportions, and keep the left and",
    "right edges seamlessly matching. Turn the plain CG render into a photorealistic, warm, inviting interior",
    `photograph: ${r.look}; keep the floor material and colour of the render, only make it real; soft natural daylight,`,
    "high-end real estate photography look.",
    // "כל פתח החוצה מראה נוף" חל גם על פתח אל מרפסת שירות סגורה, שמעליה רואים שמיים: חדר הכביסה קיבל בו נוף עירוני
    // בכל הריצות, גם עם העובדות "בלי נוף" (ריצה 14, 21.12.2026). הנוף רק מבעד לחלון, להזזה או לגבול פתוח שבעובדות.
    // בלי המילה "מעקה" כאן: מרפסת שירות סגורה קיבלה ממנה מעקה (19.12.2026, הבדיקה ב-tour_shots_test)
    `Only through a real window or glass sliding door, or beyond an open edge that the facts below describe, the outside shows ${VIEWS[city] ?? DEFAULT_VIEW}, clear blue sky - absolutely NO sea, NO lake, NO water.`,
    "A plain doorway is not a window: through it you see only the next space as it is in the render, never a city, a landscape or a horizon.",
    r.outdoor ? "" : "Where the render shows no ceiling, complete a plain white ceiling with recessed spot lights.",
    "Do not add or remove furniture, appliances or built-in elements, no people, no text or watermarks.",
    "STRICT: every wall area that is solid in the render stays a solid wall - do NOT add any window, glass, curtain,",
    "blind or opening that is not in the render, and do not move, widen or remove any existing window or door;",
    // בלי וילונות: אין כאלה במודל, והתיאור של הסלון ביקש אותם - כל השדרוגים הוסיפו וילונות ומוט, וכל הבדיקות עברו
    // (מוט מעל חלון קיים יושב על קווים קיימים). הניסוי עם Blender (21.12.2026) הראה שגם בסיס אחר לא עוצר את זה
    "every door in the render stays clearly visible as a door. Every window and glass door stays bare exactly as in",
    "the render: NO curtains, NO drapes, NO blinds and NO curtain rods or tracks anywhere.",
    notes ? `Facts about this room that override anything else: ${notes}` : "",
    "Output the full 2:1 equirectangular panorama.",
  ].filter(Boolean).join(" ");
}

export type UpgradeResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; error: string };

/** קריאה אחת ל-gpt-image-2. שגיאה חוזרת כקוד (‏openai_<code>), בלי גוף התשובה ובלי הכתובת */
export async function upgradePano(bytes: Uint8Array, prompt: string, key: string): Promise<UpgradeResult> {
  const form = new FormData();
  form.append("model", UPGRADE_MODEL);
  form.append("image[]", new Blob([bytes.buffer as ArrayBuffer], { type: "image/jpeg" }), "pano.jpg");
  form.append("prompt", prompt);
  form.append("size", UPGRADE_SIZE);
  form.append("quality", "high");
  form.append("output_format", "jpeg");
  form.append("n", "1");
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, error: (e as Error)?.name === "TimeoutError" ? "openai_timeout" : "openai_network" };
  }
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    const code = String(err?.error?.code ?? err?.error?.type ?? res.status).toLowerCase().replace(/[^a-z0-9_]/g, "_");
    console.error("pano-upgrade openai", res.status, String(err?.error?.message ?? "").slice(0, 300));
    return { ok: false, error: `openai_${code}`.slice(0, 40) };
  }
  const out = await res.json().catch(() => null);
  logAiUsage(openaiRow("tour_upgrade", UPGRADE_MODEL, out?.usage));
  const b64 = out?.data?.[0]?.b64_json;
  if (!b64) return { ok: false, error: "openai_no_image" };
  // לא base64ToBytes מ-visualization.ts: הוא קורא ל-Deno בטעינה, והבדיקה של הקובץ הזה רצה ב-node
  const bin = atob(b64), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return { ok: true, bytes: buf };
}
