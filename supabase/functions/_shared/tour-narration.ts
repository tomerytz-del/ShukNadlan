// הקריינות לחבילת הסיורים - שלב 5 (docs/virtual-tour-360.md, "קריינות").
//
// הטקסט נבנה מהעובדות שבמודל ולא במודל שפה: שם החלל, השטח, החלונות, מה יש בו ולאן ממשיכים. כך אין המצאה,
// אין עלות על הטקסט, ואותה נקודה תמיד נשמעת אותו דבר. הקול (ElevenLabs, דלית) והמוזיקה מוסיפים את החום.
//
// מה שנשבר בשקט:
// * "ממ"ד", "מ"ר" ומספר בלי מילה נקראים לא נכון בקול. לכן השם המדובר (SPOKEN) ולא ה-title, ו"מטרים רבועים".
// * "זה המרפסת", "זה שירותי האורחים": שם חלל הוא זכר, נקבה או רבים. לכן "אנחנו ב...", שאין בו מין.
// * נקודה שנייה באותו חלל (living_2) אינה מקריאה שוב את השטח והריהוט: הסיור נשמע כמו לולאה.
// * הריהוט במודל הוא הצעה ולא תכולה: מיטה ושולחן הם "מקום ל...", ורק מה שבנוי (אמבטיה, מקלחון, אי) "יש כאן".
// * "ההדמיה להמחשה בלבד" רק בנקודה הראשונה (כמו בפיילוט): בכל חדר זה חוזר על עצמו.
import type { Shot } from "./tour-shots.ts";

/** השם המדובר לפי סוג החלל (roomOf ב-pano-upgrade.ts), עם ה' הידיעה */
const SPOKEN: Record<string, string> = {
  living: "הסלון", kitchen: "המטבח", balcony: "המרפסת", hall: "המסדרון", wing: "אגף השינה",
  mamad: "החדר הממוגן", bed: "חדר השינה", master: "סוויטת ההורים", bath: "חדר הרחצה",
  mbath: "המקלחת של ההורים", wc: "שירותי האורחים", laundry: "חדר הכביסה", service: "מרפסת השירות", room: "החדר",
};

/** מבנה ונבנה: "יש כאן" */
export const BUILT: Record<string, string> = { tub: "אמבטיה", shower: "מקלחון", island: "אי מטבח", pool: "בריכה" };
/** ריהוט: "יש מקום ל..." (בלי ה-ל) */
const ROOMY: Record<string, string> = {
  bed2: "מיטה זוגית", bed1: "מיטת יחיד", desk: "פינת עבודה", table: "פינת אוכל", sofa: "פינת ישיבה",
  osofa: "פינת ישיבה", otable: "שולחן בחוץ", lounger: "מיטות שיזוף",
};

const OUTDOOR = new Set(["balcony", "service"]);
const COUNT: Record<number, string> = { 2: "שני", 3: "שלושה", 4: "ארבעה", 5: "חמישה" };

const kindOf = (id: string) => {
  const base = id.replace(/_\d+$/, "").replace(/^bed\d+$/, "bed");
  return SPOKEN[base] ? base : "room";
};
export const sameSpace = (a: Pick<Shot, "id" | "room" | "space">, b: Pick<Shot, "id" | "room" | "space">) =>
  a.space !== undefined && b.space !== undefined ? a.space === b.space : a.room === b.room;
/** "הסלון" -> "לסלון", "חדר השינה" -> "לחדר השינה" */
const toward = (name: string) => "ל" + name.replace(/^ה/, "");
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ו${xs[xs.length - 1]}`);

export type NarrShot = Pick<Shot, "id" | "room" | "area" | "order" | "links" | "openings" | "fx" | "space"> & { title?: string };

/** השם המדובר. חלל מסוג כללי (room) נקרא בשם מהתוכנית ("לובי", "מחסן"), אבל לא בקיצור ("ח.הלבשה") ולא בגרשיים */
function spokenName(s: NarrShot): string {
  const kind = kindOf(s.id), t = (s.title || "").trim();
  if (kind === "room" && /^[\u05D0-\u05EA ]{2,20}$/.test(t)) return "ה" + t.replace(/^ה/, "");
  return SPOKEN[kind];
}

/** משפט הקריינות של נקודה אחת. shots - כל הנקודות של העבודה (לשכנים, ולמי הראשונה בחלל) */
export function narrationText(shot: NarrShot, shots: NarrShot[]): string {
  const name = spokenName(shot);
  const first = Math.min(...shots.map((s) => s.order)) === shot.order;
  const earlier = shots.some((s) => s.id !== shot.id && sameSpace(s, shot) && s.order < shot.order);
  const parts: string[] = [];
  if (first) parts.push("ברוכים הבאים לסיור בדירה.");
  // "אנחנו ב..." ולא "זה/זו": בלי מין דקדוקי (מרפסת, סוויטה) ובלי רבים (שירותי האורחים)
  const at = `אנחנו ב${name.replace(/^ה/, "")}`;
  if (earlier) {
    parts.push(`${at}.`);
  } else {
    const area = shot.area && shot.area >= 4 ? Math.round(shot.area) : null;
    // החלונות שבגבול מרפסת הם של הדירה, לא שלה
    const w = OUTDOOR.has(kindOf(shot.id)) ? 0 : shot.openings?.w || 0;
    let s = `${at}${area ? `, בשטח של ${area} מטרים רבועים` : ""}`;
    if (w) s += `, עם ${w === 1 ? "חלון אחד" : `${COUNT[w] || w} חלונות`}`;
    parts.push(s + ".");
    const fx = new Set(shot.fx || []);
    const built = [...new Set([...fx].map((t) => BUILT[t]).filter(Boolean))];
    const roomy = [...new Set([...fx].map((t) => ROOMY[t]).filter(Boolean))].slice(0, 3);
    if (built.length) parts.push(`יש כאן ${andList(built)}.`);
    if (roomy.length) parts.push(`יש מקום ${andList(roomy.map(toward))}.`);
  }
  // לאן ממשיכים: כל חלל פעם אחת, ושני חדרי שינה הם "חדרי השינה"
  const byId = new Map(shots.map((s) => [s.id, s]));
  const seen = new Map<string, number>();
  for (const l of shot.links || []) {
    const t = byId.get(l.to);
    if (!t || sameSpace(t, shot)) continue;
    const n = spokenName(t);
    seen.set(n, (seen.get(n) || 0) + 1);
  }
  const next = [...seen].map(([n, k]) => (k > 1 && n === SPOKEN.bed ? "חדרי השינה" : n)).slice(0, 3);
  if (next.length) parts.push(`מכאן ממשיכים ${andList(next.map(toward))}.`);
  if (first) parts.push("ההדמיה להמחשה בלבד.");
  return parts.join(" ");
}
