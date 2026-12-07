// ============================================================================
// דף מידע תכנוני שהועלה ל-/plan - ניקוי
//
// הדפדפן קורא את ה-PDF (‏assets/planning-sheet-core.js) ושולח את הרשומה. היא
// קלט זר כמו כל דבר שמגיע מהדפדפן: כאן עוברים רק שדות מרשימה סגורה, כל מספר
// בטווח של היחידה שלו, וכל טקסט נחתך. המסד בודק בנפרד שהדף שייך לחלקה של
// הקישור (‏planning_link_sheet).
//
// **פרטיות:** הליבה חותכת את הדף לפני "פרטי עורך המידע". כאן השכבה השנייה -
// טקסט חופשי שיש בו מספר טלפון נזרק, כדי שגם דף במבנה שלא הכרנו לא יכניס
// למסד טלפון של עובד/ת ועדה.
//
// טהור, בלי רשת: ‏scripts/planning_link_test.ts.
// ============================================================================

export type RightUnit = "pct" | "sqm" | "m" | "units" | "floors";

export interface SheetRight {
  value: number | null;
  unit: RightUnit;
  text: string | null;
  plan: string | null;
  note: string | null;
  perTashrit?: true;
  more?: true;
  options?: { value: number; plan: string | null }[];
}

export interface SheetPlan { plan: string; status: string | null; date: string | null }

export interface PlanningSheet {
  issued: string | null;
  land: {
    plan: string | null; lot: string | null; zoning: string | null; lotArea: number | null;
    gush: number; parcels: number[]; address: string | null;
  };
  plans: SheetPlan[];
  deposited: SheetPlan[];
  comprehensive: string[];
  rights: Record<string, SheetRight>;
  flags: string[];
  missing: string[];
}

// אותם מפתחות ויחידות כמו FIELDS בליבה. שדה חדש שם נכנס גם לכאן, אחרת הוא
// מחולץ בדפדפן ונעלם בשמירה - scripts/planning_link_test.ts משווה את הרשימות.
export const RIGHT_UNITS: Record<string, RightUnit> = {
  min_lot: "sqm",
  main_above: "pct", main_below: "pct", main_total: "pct",
  service_above: "pct", service_below: "pct", service_total: "pct",
  total: "pct", units_per_dunam: "units", coverage: "pct",
  setback_front: "m", setback_rear: "m", setback_side: "m",
  setback_side_right: "m", setback_side_left: "m",
  floors: "floors", floors_above: "floors", floors_below: "floors",
  height: "m",
};

const MAX: Record<RightUnit, number> = { pct: 2000, sqm: 10_000_000, m: 500, units: 500, floors: 200 };
// CORE_KEYS של הליבה ועוד שני החסרים של פרטי הקרקע; הבדיקה משווה.
export const MISSING_KEYS = ["total", "coverage", "units_per_dunam", "height", "parcel", "lot_area"];
// כולל סוגריים, אותיות לטיניות ורווח אחד: "תמא/38/3(א)", "תמ"א 38".
const PLAN_RE = /^[0-9A-Za-zא-ת"'\/.\-()]+(?: [0-9A-Za-zא-ת"'\/.\-()]+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// ‏typeof: ‏RegExp.test הופך מערך למחרוזת, ו-["2026-12-07"] היה עובר ונשמר כמערך.
const date = (v: unknown): string | null => typeof v === "string" && DATE_RE.test(v) ? v : null;
const PHONE_RE = /(?:^|\D)0\d{1,2}[\s-]?\d{3}[\s-]?\d{4}(?:\D|$)/;

// deno-lint-ignore no-explicit-any
type Rec = Record<string, any>;
const isObj = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s || PHONE_RE.test(s)) return null;
  return s.slice(0, max);
}

function plan(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length >= 2 && s.length <= 40 && PLAN_RE.test(s) && /\d/.test(s) ? s : null;
}

function num(v: unknown, max: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : null;
}

function digits(v: unknown, max: number): string | null {
  const s = typeof v === "number" && Number.isInteger(v) ? String(v) : typeof v === "string" ? v.trim() : "";
  return new RegExp(`^\\d{1,${max}}$`).test(s) ? s : null;
}

function planRows(v: unknown, cap: number): SheetPlan[] {
  return (Array.isArray(v) ? v : []).filter(isObj)
    .map((p) => ({ plan: plan(p.plan) || "", status: text(p.status, 40), date: date(p.date) }))
    .filter((p) => p.plan).slice(0, cap);
}

function right(v: unknown, unit: RightUnit): SheetRight | null {
  if (!isObj(v)) return null;
  const value = num(v.value, MAX[unit]);
  const options = (Array.isArray(v.options) ? v.options : []).filter(isObj)
    .map((o) => ({ value: num(o.value, MAX[unit]), plan: plan(o.plan) }))
    .filter((o): o is { value: number; plan: string | null } => o.value !== null).slice(0, 6);
  const out: SheetRight = {
    value, unit,
    // הליבה שומרת טקסט רק כשאין מספר, והערה רק כשיש. כאן זה נאכף ולא מונח.
    text: value === null ? text(v.text, 200) : null,
    plan: plan(v.plan),
    note: value !== null ? text(v.note, 200) : null,
  };
  if (v.perTashrit === true) out.perTashrit = true;
  if (v.more === true) out.more = true;
  if (value === null && options.length > 1) out.options = options;
  return out.value !== null || out.text || out.options ? out : null;
}

/** רשומת הליבה (‏PlanningSheet.parse) -> מה שנשמר. ‏null = לא דף, או דף בלי חלקה. */
export function cleanSheet(record: unknown): PlanningSheet | null {
  if (!isObj(record) || record.ok !== true || !isObj(record.land) || !isObj(record.rights)) return null;
  const land = record.land as Rec;
  // מספרים, כמו שהליבה מפיקה: הרשומה השמורה חוזרת לדף ונכנסת ל-PlanningSheet.compute.
  const gush = Number(digits(land.gush, 7) ?? 0);
  const parcels = (Array.isArray(land.parcels) ? land.parcels : [])
    .map((p: unknown) => Number(digits(p, 5) ?? 0)).filter((p: number) => p > 0).slice(0, 200);
  if (!gush || !parcels.length) return null;

  const rights: Record<string, SheetRight> = {};
  for (const [key, unit] of Object.entries(RIGHT_UNITS)) {
    const r = right((record.rights as Rec)[key], unit);
    if (r) rights[key] = r;
  }

  const flags = (Array.isArray(record.flags) ? record.flags : []).filter((f: unknown): f is string =>
    typeof f === "string" && (f === "sum_mismatch" || f === "plans_unread" ||
      (f.startsWith("conflict:") && f.slice(9) in RIGHT_UNITS)));

  return {
    issued: date(record.issued),
    land: {
      plan: plan(land.plan), lot: text(land.lot, 30), zoning: text(land.zoning, 200),
      lotArea: num(land.lotArea, 100_000_000), gush, parcels, address: text(land.address, 300),
    },
    plans: planRows(record.plans, 40),
    deposited: planRows(record.deposited, 20),
    comprehensive: (Array.isArray(record.comprehensive) ? record.comprehensive : [])
      .map(plan).filter((p: string | null): p is string => !!p).slice(0, 5),
    rights,
    flags: [...new Set<string>(flags)],
    missing: MISSING_KEYS.filter((k) => Array.isArray(record.missing) && record.missing.includes(k)),
  };
}

export type Built = { main?: number | null; service?: number | null };

/**
 * השטח הבנוי שהסוכן/ת הזין/ה. מפתח שלא נשלח נשאר בחוץ; null או ריק = מחיקה.
 * ערך אחר שאינו מספר בטווח מחזיר "invalid": אחרת הקלדה שגויה ("1200000")
 * הייתה מוחקת בשקט את הערך השמור ועונה "נשמר".
 */
export function cleanBuilt(v: unknown): Built | null | "invalid" {
  if (!isObj(v)) return null;
  const out: Built = {};
  for (const key of ["main", "service"] as const) {
    if (!(key in v)) continue;
    const raw = v[key];
    if (raw === null || raw === "") { out[key] = null; continue; }
    const n = typeof raw === "string" && /^\d{1,7}(\.\d{1,2})?$/.test(raw.trim()) ? Number(raw) : raw;
    const ok = num(n, 1_000_000);
    if (ok === null) return "invalid";
    out[key] = ok;
  }
  return "main" in out || "service" in out ? out : null;
}
