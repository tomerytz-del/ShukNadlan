// ============================================================================
// תשובה קצרה בוואטסאפ על זכויות הבנייה, מדף מידע תכנוני שהסוכן/ת שלח/ה
//
// עד 16.12.2026 התשובה על דף מידע הייתה רק הכפתור "📄 מידע תכנוני". תומר שינה
// את ההחלטה למקרה אחד: הכיתוב על הקובץ **שואל** על זכויות או על מה שנשאר
// לבנות. אז גבריאלה עונה בכמה שורות מעל אותו כפתור - מותר, בנוי (רק אם נכתב
// בכיתוב) ונשאר. בלי שאלה בכיתוב - הכפתור בלבד, כמו קודם. בדיקת חלקה
// (‏planning_lookup / planning_info) נשארת כפתור בלבד; הסקיל planning-page.
//
// מה שומר מתשובה שגויה בביטחון:
// * השורות והמספרים מהליבה (‏PS.describe, ‏PS.compute עם builtTotal) - אותם שמות
//   ואותו חישוב של הדף /plan, לא עותק שני כאן.
// * ערך שהתוכניות חלוקות בו (‏options) או שהדף מפנה בו לתשריט (‏perTashrit) אינו
//   הופך למ"ר: שורה אחת שאומרת למה, והפניה לדף.
// * מגרש של כמה חלקות - בלי טקסט (השטח לחישוב הוא של החלקה, והוא בדף ולא כאן).
// * "נשאר" רק מבנוי שנכתב בכיתוב. שדה ריק אינו אפס, וגבריאלה אינה מנחשת.
// * שורת הסתייגות בסוף, תמיד.
//
// טהור, בלי רשת: ‏scripts/planning_link_test.ts.
// ============================================================================
import "../_shared/planning-sheet-core.js";
import type { PlanningSheet } from "../_shared/planning-sheet-clean.ts";

// deno-lint-ignore no-explicit-any
const PS = (globalThis as any).PlanningSheet;

const ASK_RE = /זכויות|נשאר|לבנות|להרחיב|הרחבה|תוספת|אחוזי\s*בני|כמה\s*(?:מותר|אפשר|מ["״]ר|מטר)|שטח\s*(?:מותר|עיקרי|שירות)|תכסית/;

/** הכיתוב שואל על זכויות הבנייה או על מה שנשאר לבנות. */
export function asksRights(caption: string): boolean {
  return ASK_RE.test(caption || "");
}

// "1,200" הוא אלף ומאתיים ולא 1.2. ומספר שאחריו קומות, דירות, חדרים, יחידות או שנים
// ("קיימות 3 דירות", "קיים 30 שנה") אינו שטח.
const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d{1,6}(?:[.,]\d{1,2})?)(?![\d.,]*\s*(?:קומ|דיר|חדר|יח|שנ|בתים|מבנ))`;
const UNIT = String.raw`\s*(?:מ["״]ר|מטר(?:\s*רבוע)?|מ'|מר)`;
// מספר לפני "בנוי" חייב יחידת שטח: "חלקה 155 בנויה" הוא מספר החלקה ולא 155 מ"ר.
// אחרי "בנוי" היחידה רשות ("בנוי 140"), כי שם המספר הוא תמיד מה שבנוי.
const BUILT_RE = [
  new RegExp(String.raw`(?:בנוי(?:ים|ה|ות)?|קיי?(?:מים|מות|מת|ם)|יש\s+בנייה\s+של)\s*(?:היום\s*)?(?:כ-?\s*)?${NUM}(?:${UNIT})?`),
  new RegExp(String.raw`${NUM}${UNIT}\s*(?:בנוי(?:ים|ה|ות)?|קיי?(?:מים|מות|מת|ם))`),
];

/** שטח בנוי סביר במ"ר, או null - לכיתוב ולשטח שהסוכן/ת אמר/ה לגבריאלה (‏built_sqm). */
export function builtSqm(n: unknown): number | null {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 && v < 100_000 ? v : null;
}

/** השטח הבנוי שנכתב בכיתוב ("בנוי 140 מ"ר", "140 מ"ר בנויים"), או null. */
export function builtFromCaption(caption: string): number | null {
  for (const re of BUILT_RE) {
    const m = re.exec(caption || "");
    if (!m) continue;
    return builtSqm(Number(/,\d{3}(?!\d)/.test(m[1]) ? m[1].replace(/,/g, "") : m[1].replace(",", ".")));
  }
  return null;
}

const fmt = (n: number) => PS.fmt(n) as string;
const dmy = (iso: string | null) => iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join(".") : null;

// השורות בתשובה, מתוך describe של הליבה (אותם שמות וערכים של הדף). עיקרי ושירות:
// ה"סה"כ" של הדף קודם לעל-קרקעי, כמו ב-compute. ‏sqm: איזה שדה של compute הוא המ"ר.
const ROWS: { keys: string[]; sqm?: (c: Calc) => number | null }[] = [
  { keys: ["total"], sqm: (c) => c.allowed.total },
  { keys: ["main_total", "main_above"], sqm: (c) => c.allowed.main },
  { keys: ["service_total", "service_above"], sqm: (c) => c.allowed.service },
  { keys: ["coverage"], sqm: (c) => c.coverage },
  { keys: ["floors"] },
  { keys: ["height"] },
];
const TOTAL_KEYS = ["total", "main_total", "main_above", "service_total", "service_above"];
type Calc = {
  allowed: { main: number | null; service: number | null; total: number | null };
  built: { total: number | null }; remaining: { total: number | null };
  coverage: number | null; over: boolean;
};
type Row = { key: string; label: string; value: string | null; isText: boolean; perTashrit?: boolean; notes: string[] };

// ערך שהתוכניות חלוקות בו, או שכפוף לתשריט, אינו הופך למ"ר: הוא נשאר כמו בדף, עם ההערה.
function line(row: Row, sqm: number | null): string {
  // ‏describe מסמנת תוכניות חלוקות בהערה הראשונה, ואין לה דגל נפרד
  const split = /^התוכניות חלוקות/.test(row.notes[0] || "");
  const m2 = !row.isText && !row.perTashrit && sqm != null ? ` = ${fmt(sqm)} מ"ר` : "";
  const why = split ? " - התוכניות חלוקות, לא נבחר ערך (הפירוט בדף)"
    : row.perTashrit ? " - כפוף לתשריט, לאימות בדף"
    : row.notes[0] ? ` (${row.notes[0]})` : "";
  return `• ${row.label}: ${row.value}${m2}${why}`;
}

/**
 * גוף ההודעה מעל הכפתור. ‏null כשאין מה לחשב (אין שטח מגרש בדף, או אף שורה):
 * אז הכפתור לבד, והדף אומר מה חסר.
 */
export type AnswerOpts = {
  /** דף ששמור כבר (planning_lookup / planning_info), ולא קובץ שנשלח עכשיו */
  saved?: boolean;
  /** הדף השמור הועלה בידי עמית/ה במשרד */
  office?: boolean;
  now?: number;
};

/** השטח הבנוי: מספר שנכתב בהודעה, או עיקרי ושירות שהוזנו בדף (שמורים לסוכן/ת). */
export type Built = number | { main: number | null; service: number | null } | null;

export function rightsAnswer(sheet: PlanningSheet, helka: string, built: Built,
                             opts: AnswerOpts = {}): string | null {
  // מגרש של כמה חלקות: האחוזים בדף הם משטח המגרש כולו, והדף /plan מחשב לפי השטח הרשום
  // של החלקה. בלי השטח הזה כאן - אין תשובה בטקסט, רק הכפתור לדף.
  if (sheet.land.parcels.length > 1) return null;
  const area = PS.lotArea(sheet, null).area as number | null;
  const stored = built != null && typeof built === "object";
  const c: Calc | null = !area ? null : PS.compute(sheet, stored
    ? { area, builtMain: built.main, builtService: built.service }
    : { area, builtTotal: built });
  if (!c) return null;
  const described: Row[] = PS.describe(sheet).filter((r: Row) => r.value);
  const rows = ROWS.map((spec) => {
    const row = described.find((r) => spec.keys.includes(r.key));
    return row ? line(row, spec.sqm ? spec.sqm(c) : null) : null;
  }).filter((l): l is string => !!l);
  if (!rows.length) return null;

  const issued = dmy(sheet.issued);
  const head = `זכויות הבנייה לגוש ${sheet.land.gush} חלקה ${helka}, לפי דף המידע` + (issued ? ` מ-${issued}` : "") +
    ` (שטח החלקה בדף: ${fmt(area!)} מ"ר):`;
  const saved = !!opts.saved;
  const notes = [
    saved && opts.office ? "הדף שמור במשרד - העלה אותו מישהו מהצוות." : "",
    saved && PS.isStale(sheet, opts.now)
      ? `הדף הופק לפני יותר מ-${PS.STALE_DAYS} יום. תוכניות משתנות - כדאי להפיק דף עדכני ולשלוח לי אותו.` : "",
  ].filter(Boolean);

  // סה"כ מותר שנשען על ערך כפוף לתשריט (גם כשהוא מושלם מעיקרי ועוד שירות) אינו בסיס
  // לא ל"נשאר" ולא ל"יותר מהמותר".
  const shaky = TOTAL_KEYS.some((k) => sheet.rights[k]?.perTashrit);
  // ‏compute מחברת עיקרי ושירות רק כששניהם הוזנו - אחרת אין בנוי
  const builtTotal = c.built.total;
  const builtLine = builtTotal == null ? ""
    : `בנוי (${stored ? "לפי מה שהוזן בדף" : "לפי מה שכתבת"}): ${fmt(builtTotal)} מ"ר`;
  const tail = builtTotal == null
    ? "כדי לחשב כמה נשאר לבנות, " +
      (saved ? "כתבו לי כמה בנוי" : "שלחו את הקובץ שוב וכתבו בכיתוב כמה בנוי") +
      " (למשל: בנוי 140 מ\"ר), או הזינו את השטח הבנוי בדף."
    : c.remaining.total == null || shaky
    ? `${builtLine}. את מה שנשאר אי אפשר לחשב מהדף לבד - הפירוט בדף.`
    : c.over
    ? `${builtLine} - יותר מהמותר לפי הדף (${fmt(c.allowed.total!)} מ"ר). כדאי לבדוק את המספרים מול ההיתר.`
    : `${builtLine}\n*נשאר לבנות: כ-${fmt(c.remaining.total)} מ"ר* מסה"כ שטחי הבנייה.`;

  return [head, ...notes, ...rows, "", tail, "",
    "החישוב מדף המידע בלבד, ואינו תחליף לבדיקה של אדריכל/ית או של הוועדה. קווי הבניין וההוראות המלאות בדף:"]
    .join("\n");
}
