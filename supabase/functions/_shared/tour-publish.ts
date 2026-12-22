// הפרסום של חבילת הסיורים - שלב 7 (docs/virtual-tour-360.md, "פרסום"): מהנקודות של המתכנן לחללים של Pannellum,
// במבנה ש-property_virtual_tours.scenes ו-sanitizeTourScenes (assets/property.js) מצפים לו. פונקציה טהורה.
//
// * נקודה שלא אושרה אינה בסיור, וגם התגיות אליה לא. חלל שנשאר בלי דרך אליו חוזר ב-unreachable: בדף הנכס
//   אין רשימת חדרים, ולכן חלל כזה היה נעלם בשקט.
// * targetYaw הוא כיוון ההליכה פנימה: ההפך מהתגית שחוזרת. כך הגב אל הדלת, גם כשהנקודות אינן על קו אחד.
import { BUILT, sameSpace } from "./tour-narration.ts";
import type { Shot } from "./tour-shots.ts";

export type SceneFiles = Record<string, { pano: string; audio?: string }>;
type HotSpot = { id: string; pitch: number; yaw: number; type: "scene"; text: string; sceneId: string; targetYaw: number };
export type Scene = {
  title: string; type: "equirectangular"; panorama: string; audio?: string; order: number;
  pitch: number; yaw: number; hfov: number; info?: { area?: number; features?: string[] }; hotSpots: HotSpot[];
};

/** התקרה של sanitizeTourScenes: מה שמעבר לה נחתך בדף בלי הודעה */
export const MAX_SCENES = 20;

const base = (id: string) => id.replace(/_\d+$/, "");
const norm = (deg: number) => Math.round(((deg % 360) + 540) % 360 - 180);

/** שני חדרי שינה באותו שם הם שתי תגיות זהות באותו מסדרון, ולכן הם ממוספרים. מסדרון ונקודה שנייה באותו חלל - לא */
function titles(shots: Shot[]): Map<string, string> {
  const rooms = new Map<string, Shot[]>();   // לכל שם, נקודה אחת מכל חלל
  for (const s of shots) {
    if (["hall", "wing"].includes(base(s.id))) continue;
    const same = rooms.get(s.title) || [];
    if (!same.some((t) => sameSpace(t, s))) rooms.set(s.title, [...same, s]);
  }
  return new Map(shots.map((s) => {
    const same = rooms.get(s.title) || [], n = same.findIndex((t) => sameSpace(t, s));
    return [s.id, same.length > 1 && n >= 0 ? `${s.title} ${n + 1}` : s.title];
  }));
}

export function tourScenes(all: Shot[], files: SceneFiles): { scenes: Record<string, Scene>; initial: string | null; unreachable: string[] } {
  const shots = all.filter((s) => files[s.id]).sort((a, b) => a.order - b.order);
  const by = new Map(shots.map((s) => [s.id, s]));
  const name = titles(shots);
  const scenes: Record<string, Scene> = {};
  shots.forEach((s, order) => {
    const links = s.links.filter((l) => by.has(l.to) && l.to !== s.id);
    const features = [...new Set((s.fx || []).map((t) => BUILT[t]).filter(Boolean))];
    if (links.some((l) => base(l.to) === "balcony") && base(s.id) !== "balcony") features.unshift("יציאה למרפסת");
    const info = { ...(s.area ? { area: s.area } : {}), ...(features.length ? { features: features.slice(0, 4) } : {}) };
    scenes[s.id] = {
      title: name.get(s.id)!, type: "equirectangular", panorama: files[s.id].pano,
      ...(files[s.id].audio ? { audio: files[s.id].audio } : {}),
      order, pitch: 0, yaw: norm(s.yaw), hfov: 100,
      ...(Object.keys(info).length ? { info } : {}),
      hotSpots: links.map((l) => {
        const back = by.get(l.to)!.links.find((b) => b.to === s.id);
        return {
          id: `hs-${s.id}-${l.to}`, pitch: -6, yaw: norm(l.yaw), type: "scene", text: name.get(l.to)!, sceneId: l.to,
          targetYaw: norm(back ? back.yaw + 180 : l.yaw),
        };
      }),
    };
  });
  // הסלון הוא הפתיחה הטובה ביותר; בלעדיו - הנקודה הראשונה של המתכנן (הכניסה)
  const initial = (shots.find((s) => base(s.id) === "living") || shots[0])?.id ?? null;
  const seen = new Set<string>(initial ? [initial] : []);
  for (const id of seen) for (const h of scenes[id].hotSpots) seen.add(h.sceneId);
  return { scenes, initial, unreachable: shots.map((s) => s.id).filter((id) => !seen.has(id)) };
}
