// מודעות ציבוריות מיד2 וממדלן, כמקור שלישי בחיפוש של גבריאלה לסוכן/ת.
//
// המאגר של הסוכן/ת ושל המשרד נשארים כמו שהיו. כאן רק listing_inventory:
// מודעה באוויר (removed_at ריק; מודעות שירדו - fetchRemovedBoardListings), בלי טלפון ובלי שם. הקישור יוצא ככפתור
// CTA, לא ככתובת בטקסט. כשל או מלאי ריק נבלעים - החיפוש הרגיל לא נפגע.
// אין כאן ליד, התראה, ארנק או פנייה לבעלים.
// docs/listing-inventory.md, docs/whatsapp-setup.md

import type { ScreenCard } from "./live-screen.ts";
import { SearchCore, typePattern } from "./property-search.ts";

/** כמה מודעות מהלוחות מראים. השאר נספרות ב-more. */
export const BOARD_CAP = 5;

/** הכותרת לסוכן/ת. לא מערבים את השורות עם הנכסים שלו/ה. */
export const BOARD_HEADING = "מודעות מהלוחות יד 2 / מדלן";

/** מודעות שירדו מהלוח. מתחילה ב-BOARD_HEADING, כדי ש-replyPresentsBoard יזהה אותה. */
export const BOARD_REMOVED_HEADING = `${BOARD_HEADING} שירדו מהלוח`;

/**
 * הכותרת של פוסטים בפייסבוק (ביקוש פתוח) שמתאימים ללקוח/ה. מקור נפרד מהלוחות:
 * הלחיצה על שורה כזו מסמנת "אני פונה" (demand-matches.ts). הכותרת היא גם מה
 * שמוציא את ההודעה, כמו BOARD_HEADING.
 */
export const DEMAND_HEADING = "פוסטים בפייסבוק";

/** כל המודעות מיד2 וממדלן במאגר הן של בעלים פרטיים: אנחנו לא אוספים מודעות של
 *  מתווכים מהלוחות (החלטת תומר, 20.12.2026). לכן "בלי תיווך" / "פרטי בלבד" אינו
 *  סינון חסר: מריצים את החיפוש כרגיל, ומודעות הלוחות הן התשובה. הנוסח הזה
 *  נכנס להנחיה של כל תוצאה עם מודעות מהלוחות, ושורה מקבילה ב-SYSTEM_STATIC. */
export const BOARD_PRIVATE_NOTE =
  "כל המודעות מיד 2 וממדלן במאגר הן של בעלים פרטיים (ללא תיווך) - מודעות של מתווכים מהלוחות לא נאספות. " +
    "אם הסוכן/ת ביקש/ה \"בלי תיווך\", \"פרטי בלבד\" או \"מבעלים פרטיים\", אלה המודעות שעונות על זה: " +
    "אמרי זאת במשפט אחד, ואל תאמרי שאין דרך לסנן בלי תיווך.";

/** נאמר רק כשהחיפוש בלוחות רץ והעיר כן במלאי, ואין התאמה. */
export const BOARD_NONE_LINE = "בלוחות יד 2 ומדלן אין כרגע מודעות מתאימות.";

/** נאמר כשמאפיין חובה מנע את החיפוש בלוחות. */
export const BOARD_FEATURE_LINE =
  "מודעות בלוחות יד 2 ומדלן לא נבדקו, כי אין בהן נתון על המאפיין שנדרש.";

export type BoardStatus = "matches" | "none" | "skipped_feature" | "unavailable";

/** רק העמודות לחיפוש. id ליומן ההצגה, לא לתשובה לסוכן/ת. */
export const BOARD_COLUMNS = "id, source, city, deal_type, property_type, rooms, price, url, no_broker";
/** בלי no_broker, אם המיגרציה עוד לא רצה. חיפוש הלוחות נשאר. */
const BOARD_COLUMNS_BASE = "id, source, city, deal_type, property_type, rooms, price, url";

// מזהה שאינו קיים: in על מערך ריק הוא תחביר שבור ב-PostgREST
const NO_ID = "00000000-0000-0000-0000-000000000000";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BoardListingRow = {
  id?: unknown;
  source?: unknown;
  city?: unknown;
  deal_type?: unknown;
  property_type?: unknown;
  rooms?: unknown;
  price?: unknown;
  url?: unknown;
  no_broker?: unknown;
  /** מתי ירדה מהלוח. ריק במודעה שבאוויר. */
  removed_at?: unknown;
  // רק בשורה מדורגת (client_board_matches): מה שהמודעה נושאת מעבר לבסיס
  size_sqm?: unknown;
  floor?: unknown;
  neighborhood?: unknown;
  score?: unknown;
  price_was?: unknown;
  /** רק במודעה שירדה: כמה פעמים חזרה ללוח אחרי שירדה (listing_inventory_relists). */
  relists?: unknown;
  // הפערים שהמנוע החזיר (client_property_match.reasons): למה הציון אינו 100%
  reasons?: unknown;
  // מ-20271215090000, בשמות בעברית (agent.ts ממיר מהקודים): מה שהלקוח/ה ביקש/ה
  // והמודעה ציינה, ודרישות החובה שהיא לא ציינה. ריק במודעה הוא "לא צוין", לא "אין".
  features_matched?: unknown;
  features_unverified?: unknown;
  condition?: unknown;
};

/**
 * התשובה של agent_client_board_matches_for_agent -> שורות להצגה, באותו סדר.
 * הדירוג נעשה במסד (client_property_match, ואז ירידת מחיר ומחיר למ"ר בתוך
 * אותו ציון). כאן לא ממיינים ולא מסננים: רק מוסיפים את סוג העסקה של הכרטיס.
 */
export function rankedBoardRows(result: unknown, dealType: unknown): BoardListingRow[] {
  const items = result && typeof result === "object" ? (result as { items?: unknown }).items : null;
  if (!Array.isArray(items)) return [];
  // בלי סוג עסקה (חיפוש חופשי במכירה ובהשכרה) - מה שבשורה
  const deal = dealOf(dealType);
  const out: BoardListingRow[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    out.push({ ...(raw as BoardListingRow), deal_type: deal ?? (raw as BoardListingRow).deal_type });
  }
  return out;
}

/** מה אומרים כשהרבה מודעות חולקות את הציון הגבוה. null כשאין מה לומר. */
export function boardRankNote(result: unknown, shown: number): string | null {
  const r = (result && typeof result === "object" ? result : {}) as Record<string, unknown>;
  const top = finite(r.top_count);
  const score = finite(r.top_score);
  if (top === null || score === null || top <= shown) return null;
  return `${top} מודעות קיבלו את אותו ציון (${score}%), ולכן מוצגות קודם מודעות שירדו במחיר ` +
    "ואחריהן לפי מחיר למ״ר. אמרי את זה במשפט אחד, והציעי לפרט בכרטיס שכונה, שטח או קומה כדי לצמצם.";
}

/**
 * מודעות שבכרטיס עם שכונה לא נבדקו מולה: האזור במודעה ("דרום עפולה") אינו שכונה
 * שהמסד מכיר (20280223090000). הן לא מדורגות כהתאמה, והסוכן/ת צריך/ה לשמוע שהן קיימות.
 * null כשאין כאלה.
 */
export function boardAreaNote(result: unknown): string | null {
  const r = (result && typeof result === "object" ? result : {}) as Record<string, unknown>;
  const n = finite(r.area_unverified);
  if (n === null || n <= 0) return null;
  const names = Array.isArray(r.area_unverified_names)
    ? r.area_unverified_names.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, 3)
    : [];
  const where = names.length ? ` (${names.join(", ")})` : "";
  return `עוד ${n} מודעות בלוחות מפורסמות באזור רחב${where} ולא בשכונה שבכרטיס, ולא ניתן לדעת אם הן בשכונה. ` +
    "הן לא נכללו כהתאמות. אמרי את זה במשפט אחד, ואל תציגי אותן כהתאמות.";
}

export type BoardScope = {
  /** true כשהסוכן/ת או כרטיס הלקוח/ה ציינו עיר. בלי מזהה לא נופלים לשוק המשרד. */
  askedCity: boolean;
  cityIds: string[];
  cityNames: string[];
  /** ערי השוק של המשרד, רק כשלא ביקשו עיר. */
  fallbackCityIds: string[];
};

export type BoardCriteria = {
  cityIds: string[];
  cityNames: string[];
  dealType: "sale" | "rent" | null;
  propertyTypes: string[];
  minPrice: number | null;
  maxPrice: number | null;
  minRooms: number | null;
  maxRooms: number | null;
  /** שכונות מפוענחות (listing_inventory.neighborhood_id), לפי אותו מפענח של חיפוש הנכסים. */
  neighborhoodIds?: string[];
  /** השם שנשאל, להתאמה גם לטקסט החופשי שבמודעה (neighborhood), כשהשכונה לא התפענחה. */
  neighborhoodText?: string | null;
  /** מילות שם הרחוב, בלי מספר בית (listing_inventory.street). כל מילה חייבת להופיע, בכל סדר. מודעה בלי רחוב אינה נכללת. */
  streetWords?: string[];
  /**
   * מזהי מודעות שירדו במחיר (listing_inventory_price_drop_ids). מוגדר רק כשביקשו
   * סינון לפי ירידה: אז רק המודעות האלה, וריק אינו "בלי סינון".
   */
  dropIds?: string[];
};

export type BoardOp =
  | { op: "is"; column: "removed_at"; value: null }
  | { op: "eq"; column: string; value: string }
  | { op: "gte" | "lte"; column: string; value: number }
  | { op: "in"; column: "city_id" | "city" | "source" | "id"; value: string[] }
  | { op: "or"; value: string }
  | { op: "order"; column: "last_seen_at"; ascending: false }
  | { op: "limit"; value: number };

/** מזהה שורת רשימה. הלחיצה נתפסת לפני המודל ופותחת את המודעה בכפתור. */
export const BOARD_ROW_PREFIX = "bu:";
/** תקרת מזהה שורה בוואטסאפ. מעבר לה המזהה נחתך והקישור נשבר. */
export const BOARD_ROW_ID_MAX = 200;

export type BoardInteractive =
  | { kind: "cta"; body: string; label: string; url: string }
  | {
    kind: "list";
    body: string;
    button: string;
    section: string;
    rows: { id: string; title: string; description?: string }[];
  };

export type BoardPresentation = {
  listings: Record<string, unknown>[];
  /** הודעה אינטראקטיבית אחת. נשלחת רק אם התשובה מציגה את המודעות. */
  message: BoardInteractive | null;
  lines: string[];
  /** כרטיס לכל מודעה, למסך של השיחה החיה (live-screen.ts). */
  cards: ScreenCard[];
  /** המודעות שנכנסו להודעה, באותו סדר. בלי כתובת. */
  logged: { id: string; source: "yad2" | "madlan" | "facebook" }[];
  note: string;
  heading: string;
  total: number;
  shown: number;
  more: number;
};

export type BoardPresentationLog = {
  agent_id: string;
  tool: "search_properties" | "client_matches";
  listing_ids: string[];
  sources: ("yad2" | "madlan" | "facebook")[];
};

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function texts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const s = String(item || "").trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

function uuids(value: readonly string[]): string[] {
  const out: string[] = [];
  for (const item of value) {
    const s = String(item || "").trim();
    if (!UUID_RE.test(s) || out.includes(s)) continue;
    out.push(s);
  }
  return out;
}

function dealOf(value: unknown): "sale" | "rent" | null {
  const s = String(value || "").trim();
  return s === "sale" || s === "rent" ? s : null;
}

function expandedTypes(value: unknown): string[] {
  const asked = texts(value).slice(0, 6);
  if (!asked.length) return [];
  const bt = SearchCore.botTypes(asked) as { types?: string[] };
  const out: string[] = [];
  for (const t of bt.types || []) {
    const s = String(t || "").trim();
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * עיר שנשאלה גוברת על שוק המשרד, כולל קבוצה (חבל תענך = 12 מזהים).
 * בלי עיר - רק ערי השוק. בלי אף אחת - אין חיפוש, לא סריקה של כל הארץ.
 */
export function boardCriteria(input: {
  askedCity: boolean;
  cityIds?: readonly string[];
  cityNames?: readonly string[];
  fallbackCityIds?: readonly string[];
  dealType?: unknown;
  propertyTypes?: unknown;
  minPrice?: unknown;
  maxPrice?: unknown;
  minRooms?: unknown;
  maxRooms?: unknown;
  neighborhoodIds?: readonly string[];
  neighborhoodText?: unknown;
  streetText?: unknown;
}): BoardCriteria | null {
  const ids = uuids(input.cityIds || []);
  const names = texts(input.cityNames).slice(0, 12);
  const fallback = uuids(input.fallbackCityIds || []);
  let cityIds: string[] = [];
  let cityNames: string[] = [];
  if (input.askedCity) {
    if (ids.length) cityIds = ids;
    else if (names.length) cityNames = names;
    else return null;
  } else if (fallback.length) {
    cityIds = fallback;
  } else {
    return null;
  }
  return {
    cityIds,
    cityNames,
    dealType: dealOf(input.dealType),
    propertyTypes: expandedTypes(input.propertyTypes),
    minPrice: finite(input.minPrice),
    maxPrice: finite(input.maxPrice),
    minRooms: finite(input.minRooms),
    maxRooms: finite(input.maxRooms),
    neighborhoodIds: uuids(input.neighborhoodIds || []).slice(0, 12),
    neighborhoodText: hoodText(input.neighborhoodText),
    streetWords: streetWords(input.streetText),
  };
}

/**
 * שם שכונה לתוך `or` של PostgREST: אות, ספרה ורווח בלבד (פסיק או סוגריים שוברים את התחביר),
 * בלי "שכונת"/"שכונה" בהתחלה, כי במודעה כתוב "שכונת גבעת המורה" ובשאלה "גבעת המורה".
 */
export function hoodText(value: unknown): string | null {
  const s = String(value ?? "").replace(/[^א-תa-zA-Z0-9\s]/g, " ")
    .replace(/^\s*שכונ[הת]\s+/, "").trim().replace(/\s+/g, "*");
  return s.length >= 2 ? s.slice(0, 40) : null;
}

/**
 * מילות שם רחוב לתוך `or` של PostgREST: אות וספרה בלבד, בלי "רחוב"/"רח'" בהתחלה
 * (במודעה נשמר "יפה ירקוני" ובשאלה "רחוב יפה ירקוני"), עד ארבע מילים.
 */
export function streetWords(value: unknown): string[] {
  const s = String(value ?? "").replace(/^\s*(רחוב|רח['׳]?)\s+/u, "")
    .replace(/[^א-תa-zA-Z0-9\s]/g, " ").trim();
  // מספר בית ("הרצל 20") אינו חלק מהשם: במסד נשמר הרחוב בלבד.
  return s.split(/\s+/).filter((w) => w.length >= 2 && !/^\d+$/.test(w)).slice(0, 4).map((w) => w.slice(0, 30));
}

/** כמה פוסטים מפייסבוק מצטרפים אחרי חמש המודעות מיד2 וממדלן. */
export const BOARD_FACEBOOK_CAP = 2;

const BOARD_SOURCES = ["yad2", "madlan", "facebook"] as const;

/**
 * סדר הפעולות על listing_inventory. בלי טווח גיאוגרפי - null, בלי שאילתה.
 * ברירת המחדל היא יד2 ומדלן, כדי שפוסט פייסבוק טרי לא יתפוס את חמשת המקומות.
 */
export function boardQueryOps(
  criteria: BoardCriteria | null,
  sources: readonly string[] = ["yad2", "madlan"],
): BoardOp[] | null {
  if (!criteria) return null;
  const sourceList = sources.filter((s) => (BOARD_SOURCES as readonly string[]).includes(s));
  if (!sourceList.length) return null;
  // רק מה שבאוויר. מודעות שירדו - בליבה במסד (fetchRemovedBoardListings).
  const ops: BoardOp[] = [{ op: "is", column: "removed_at", value: null }];
  if (criteria.cityIds.length) ops.push({ op: "in", column: "city_id", value: criteria.cityIds });
  else if (criteria.cityNames.length) ops.push({ op: "in", column: "city", value: criteria.cityNames });
  else return null;
  ops.push({ op: "in", column: "source", value: sourceList });
  if (criteria.dealType) ops.push({ op: "eq", column: "deal_type", value: criteria.dealType });
  if (criteria.minRooms !== null) ops.push({ op: "gte", column: "rooms", value: criteria.minRooms });
  if (criteria.maxRooms !== null) ops.push({ op: "lte", column: "rooms", value: criteria.maxRooms });
  if (criteria.minPrice !== null) ops.push({ op: "gte", column: "price", value: criteria.minPrice });
  if (criteria.maxPrice !== null) ops.push({ op: "lte", column: "price", value: criteria.maxPrice });
  const patterns = criteria.propertyTypes
    .map((t) => typePattern(t))
    .filter((p): p is string => !!p);
  if (patterns.length) ops.push({ op: "or", value: patterns.join(",") });
  // שכונה: המזהה המפוענח, או הטקסט שבמודעה. מודעה בלי שכונה כלל אינה נכללת.
  const hoodClauses: string[] = [];
  if (criteria.neighborhoodIds?.length) hoodClauses.push(`neighborhood_id.in.(${criteria.neighborhoodIds.join(",")})`);
  if (criteria.neighborhoodText) hoodClauses.push(`neighborhood.ilike.*${criteria.neighborhoodText}*`);
  if (hoodClauses.length) ops.push({ op: "or", value: hoodClauses.join(",") });
  // רחוב: טקסט בלבד, מאותו ניקוי של hoodText (בלי פסיק וסוגריים). מודעה בלי רחוב אינה נכללת.
  // כל מילה בפעולה משלה, ולכן הסדר לא משנה ("רום יעל" ו"יעל רום").
  for (const w of criteria.streetWords || []) ops.push({ op: "or", value: `street.ilike.*${w}*` });
  // ירידת מחיר: רק מזהים שהמסד החזיר. מערך ריק לא מגיע לכאן (הקורא עונה "אין" לפני כן),
  // וגם אם יגיע, in על ריק מחזיר אפס שורות ולא את כל המלאי.
  if (criteria.dropIds) ops.push({ op: "in", column: "id", value: criteria.dropIds.length ? criteria.dropIds : [NO_ID] });
  ops.push({ op: "order", column: "last_seen_at", ascending: false });
  ops.push({ op: "limit", value: BOARD_CAP });
  return ops;
}

/** ירידה מינימלית שהמשתמש/ת יכול/ה לבקש, באחוזים. מתחת ל-1% זה רעש, ומעל 50% הפונקציה במסד אינה סופרת. */
export const BOARD_DROP_MIN = 1;
export const BOARD_DROP_MAX = 50;

/** "ירדו לפחות X%": מספר בטווח, או null כשלא ביקשו (או שהערך אינו מספר). */
export function dropPctOf(value: unknown): number | null {
  if (value === null || value === undefined || value === "" || value === false) return null;
  if (value === true) return 5;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(BOARD_DROP_MAX, Math.max(BOARD_DROP_MIN, Math.round(n)));
}

/** כמה ימים אחורה מחפשים מודעות שירדו מהלוח. ברירת מחדל 30, ותקרה 730: המאגר שומר מודעה שירדה שנתיים (20280406090000). */
export const BOARD_REMOVED_DEFAULT_DAYS = 30;
export const BOARD_REMOVED_MAX_DAYS = 730;

/** "שירדו מהלוח בN הימים האחרונים": מספר בטווח, או null כשלא ביקשו. true וערך לא תקין = ברירת המחדל. */
export function removedDaysOf(value: unknown): number | null {
  if (value === null || value === undefined || value === "" || value === false) return null;
  if (value === true) return BOARD_REMOVED_DEFAULT_DAYS;
  // ביקשו "שירדו" אבל הערך אינו מספר תקין ("שבוע שעבר", 0): ברירת המחדל, ולא חיפוש של מה שבאוויר
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return BOARD_REMOVED_DEFAULT_DAYS;
  return Math.min(BOARD_REMOVED_MAX_DAYS, Math.max(1, Math.round(n)));
}

/** מפתח יום קלנדרי בשעון ישראל (YYYY-MM-DD). */
function israelDayKey(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
}

/** "ירדה מהלוח היום / אתמול / לפני N ימים", לפי ימים קלנדריים בישראל. null כשאין תאריך תקין. */
export function removedAgoText(removedAt: unknown, now: Date = new Date()): string | null {
  const t = typeof removedAt === "string" ? Date.parse(removedAt) : NaN;
  if (!Number.isFinite(t)) return null;
  const days = Math.max(
    0,
    Math.round((Date.parse(israelDayKey(now.getTime())) - Date.parse(israelDayKey(t))) / 864e5),
  );
  if (days === 0) return "ירדה מהלוח היום";
  if (days === 1) return "ירדה מהלוח אתמול";
  return `ירדה מהלוח לפני ${days} ימים`;
}

/**
 * מזהי המודעות שירדו במחיר, בערי הקריטריונים. null = לא ידוע (כשל, או שהמיגרציה
 * עוד לא רצה): הקורא אינו מציג מודעות לא מסוננות כאילו סוננו.
 */
export async function fetchPriceDropIds(
  db: { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> },
  criteria: BoardCriteria,
  minPct: number,
  days = 30,
): Promise<string[] | null> {
  if (!criteria.cityIds.length && !criteria.cityNames.length) return null;
  try {
    const { data, error } = await db.rpc("listing_inventory_price_drop_ids", {
      p_min_pct: minPct,
      p_days: days,
      p_city_ids: criteria.cityIds.length ? criteria.cityIds : null,
      p_city_names: criteria.cityIds.length ? null : criteria.cityNames,
    });
    if (error || !Array.isArray(data)) return null;
    return uuids(data.map((r) => String((r as Record<string, unknown>)?.listing_id ?? "")));
  } catch {
    return null;
  }
}

export function sourceLabel(source: unknown): "יד2" | "מדלן" | "פייסבוק" | null {
  if (source === "yad2") return "יד2";
  if (source === "madlan") return "מדלן";
  if (source === "facebook") return "פייסבוק";
  return null;
}

export function boardButtonLabel(source: unknown): string | null {
  if (source === "yad2") return "פתיחה ביד2";
  if (source === "madlan") return "פתיחה במדלן";
  if (source === "facebook") return "לפוסט";
  return null;
}

function boardHost(url: string): "yad2" | "madlan" | "facebook" | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "yad2.co.il" || host.endsWith(".yad2.co.il")) return "yad2";
    if (host === "madlan.co.il" || host.endsWith(".madlan.co.il")) return "madlan";
    if (host === "facebook.com" || host.endsWith(".facebook.com")) return "facebook";
  } catch {
    return null;
  }
  return null;
}

/** מזהה שורה רק לכתובת לוח קצרה מספיק. אחרת אין שורה, כי חיתוך שובר את הקישור. */
export function boardRowId(url: string): string | null {
  const safe = safeListingUrl(url);
  if (!safe || !boardHost(safe)) return null;
  const id = BOARD_ROW_PREFIX + safe;
  return id.length <= BOARD_ROW_ID_MAX ? id : null;
}

/** הכתובת מלחיצה על שורת הרשימה. רק יד2, מדלן או פוסט פייסבוק. */
export function boardUrlFromRowId(id: string): string | null {
  if (!id.startsWith(BOARD_ROW_PREFIX)) return null;
  const url = safeListingUrl(id.slice(BOARD_ROW_PREFIX.length));
  if (!url || !boardHost(url)) return null;
  return url;
}

export function boardButtonLabelForUrl(url: string): string | null {
  const host = boardHost(url);
  return host ? boardButtonLabel(host) : null;
}

/**
 * חיפוש עם מאפיין מפורש (features) לא מצרף לוחות: אין בהם מאפיינים לסנן.
 * **דרישת חובה בכרטיס לקוח/ה אינה חוסמת** (29.11.2026): הלוחות נבדקים לפי
 * עיר, סוג, חדרים ומחיר, והמאפיין נאמר כ"יש לוודא במודעה" (boardVerifyFields).
 */
/**
 * אפס אחרי חיפוש אמיתי הוא none רק אם בעיר יש מלאי. עיר בלי מלאי,
 * או כשל, הם unavailable - לא אומרים "אין מודעות".
 */
export function boardSearchStatus(input: {
  filtered: number | null;
  cityStock: number | null;
}): BoardStatus {
  if (input.filtered === null || input.filtered < 0) return "unavailable";
  if (input.filtered > 0) return "matches";
  if (input.cityStock === null || input.cityStock <= 0) return "unavailable";
  return "none";
}

/** ספירת המלאי החי בעיר, בלי שאר הסינונים. */
export function boardCityStockCriteria(criteria: BoardCriteria): BoardCriteria {
  return {
    cityIds: criteria.cityIds,
    cityNames: criteria.cityNames,
    dealType: null,
    propertyTypes: [],
    minPrice: null,
    maxPrice: null,
    minRooms: null,
    maxRooms: null,
    neighborhoodIds: [],
    neighborhoodText: null,
    streetWords: [],
  };
}

export function boardStatusFields(status: BoardStatus): Record<string, unknown> {
  if (status === "none") {
    return {
      board_status: status,
      board_say: BOARD_NONE_LINE,
      board_note: "החיפוש בלוחות רץ ואין התאמה. כתבי את board_say כמו שהוא, בתוך התשובה. בלי הודעה נוספת.",
    };
  }
  if (status === "skipped_feature") {
    return {
      board_status: status,
      board_say: BOARD_FEATURE_LINE,
      board_note: "הלוחות לא נבדקו. כתבי את board_say בקצרה. אל תאמרי שאין בהם מודעות.",
    };
  }
  if (status === "unavailable") {
    return {
      board_status: status,
      board_note: "אין לנו כרגע נתונים מהלוחות לחיפוש הזה (העיר לא נאספת, או שהבדיקה נכשלה). אל תאמרי שאין מודעות ביד 2 ובמדלן. " +
        "ביקשו במפורש יד 2, מדלן, לוחות או מודעות פרטיות - לומר שאין לנו כרגע נתונים משם על העיר הזו, ושכדאי לבדוק באתר שלהם. לא ביקשו - לא להזכיר אותם.",
    };
  }
  return { board_status: status };
}

export function shouldAttachBoardListings(input: {
  features?: readonly unknown[] | null;
}): boolean {
  return !texts(input.features).length;
}

/**
 * דרישות החובה של הלקוח/ה שלפחות אחת מהמודעות המוצגות לא ציינה. הלוחות כן
 * מוצגים, והסוכן/ת מתבקש/ת לבדוק אותן במודעה. names בעברית (ממ״ד, מעלית).
 * ריק - אין שדה: כל המוצגות ציינו את הדרישות, או שאין דרישות.
 */
export function boardVerifyFields(names: readonly string[]): Record<string, unknown> {
  const list = names.map((n) => String(n || "").trim()).filter(Boolean);
  if (!list.length) return {};
  const say = `בחלק מהמודעות ביד 2 ובמדלן לא צוין: ${list.join(", ")}. יש לוודא במודעה.`;
  return {
    board_verify_say: say,
    board_verify_note: "מודעה שציינה דרישה מדורגת גבוה יותר (features_matched). מודעה שלא ציינה אינה נפסלת, " +
      "כי בלוח ריק הוא \"לא צוין\" ולא \"אין\". כתבי את board_verify_say כמו שהוא, פעם אחת, אחרי רשימת " +
      "הלוחות. אל תאמרי על מודעה שהיא מתאימה לדרישה שמופיעה אצלה ב-features_unverified.",
  };
}

function clipChars(value: string, max: number): string {
  return Array.from(value).slice(0, max).join("");
}

function foldText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** התשובה מציגה את המודעות. בלי הכותרת או שורת מודעה - אין הודעה. */
export function replyPresentsBoard(reply: string, lines: readonly string[]): boolean {
  const text = foldText(reply);
  if (!text) return false;
  if (text.includes(foldText("אין מודעות מהלוחות"))) return false;
  if (text.includes(foldText(BOARD_HEADING)) || text.includes(foldText("מודעות מהלוחות"))) return true;
  if (text.includes(foldText(DEMAND_HEADING))) return true;
  for (const line of lines) {
    const folded = foldText(line);
    if (folded && text.includes(folded)) return true;
  }
  return false;
}

/** הודעה אחת, ורק אם התשובה הציגה את המודעות. */
export function boardInteractiveForReply(
  reply: string,
  lines: readonly string[],
  message: BoardInteractive | null,
): BoardInteractive | null {
  if (!message || !replyPresentsBoard(reply, lines)) return null;
  return message;
}

function listingUuid(value: unknown): string | null {
  const s = String(value || "").trim();
  return UUID_RE.test(s) ? s : null;
}

/** שורת יומן רק להודעה שבאמת יוצאת. בלי הצגה, או בלי מזהים תקינים - null. */
export function boardPresentationLog(input: {
  agentId: string;
  tool: unknown;
  reply: string;
  lines: readonly string[];
  message: BoardInteractive | null;
  logged: readonly { id?: unknown; source?: unknown }[];
}): BoardPresentationLog | null {
  if (!boardInteractiveForReply(input.reply, input.lines, input.message)) return null;
  const tool = input.tool === "search_properties" || input.tool === "client_matches" ? input.tool : null;
  const agentId = listingUuid(input.agentId);
  if (!tool || !agentId) return null;
  const listingIds: string[] = [];
  const sources: ("yad2" | "madlan" | "facebook")[] = [];
  for (const row of input.logged) {
    const id = listingUuid(row.id);
    const source = row.source === "yad2" || row.source === "madlan" || row.source === "facebook"
      ? row.source
      : null;
    if (!id || !source) continue;
    listingIds.push(id);
    sources.push(source);
  }
  if (!listingIds.length) return null;
  return { agent_id: agentId, tool, listing_ids: listingIds, sources };
}

/** כתיבה ליומן. כשל לא עולה למעלה. */
export async function recordBoardPresentation(
  db: {
    from(table: string): {
      insert(row: BoardPresentationLog): PromiseLike<{ error: { message?: string } | null }>;
    };
  },
  row: BoardPresentationLog | null,
): Promise<void> {
  if (!row) return;
  try {
    const { error } = await db.from("board_listing_presentations").insert(row);
    if (error) console.warn("board presentation log skipped", error.message || "error");
  } catch (err) {
    console.warn("board presentation log skipped", err instanceof Error ? err.message : "error");
  }
}

/** https בלבד, בלי רווח, בתקרת העמודה. אחרת אין כפתור ואין שורה. */
export function safeListingUrl(url: unknown): string | null {
  const s = String(url || "").trim();
  if (!s.startsWith("https://") || s.length > 500 || /\s/.test(s)) return null;
  return s;
}

function formatNis(n: number): string {
  const digits = Math.round(n).toString();
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function roomsLabel(n: number): string {
  const s = Number.isInteger(n) ? String(n) : String(n);
  return `${s} חדרים`;
}

function dealLabel(deal: "sale" | "rent" | null): string | null {
  if (deal === "sale") return "למכירה";
  if (deal === "rent") return "להשכרה";
  return null;
}

/**
 * features: false - בלי "צוין במודעה" ו"לוודא במודעה". לתיאור שורת רשימה
 * בוואטסאפ, שנחתך ב-72 תווים: שם הזנב הזה היה נקטע באמצע מילה.
 */
export function boardLine(row: BoardListingRow, opts: { features?: boolean; now?: Date } = {}): string | null {
  const label = sourceLabel(row.source);
  const url = safeListingUrl(row.url);
  if (!label || !url) return null;
  const deal = dealOf(row.deal_type);
  const rooms = finite(row.rooms);
  const price = finite(row.price);
  const kind = String(row.property_type || "").trim();
  const city = String(row.city || "").trim();
  const priceText = price !== null && price > 0
    ? `${formatNis(price)} ₪${deal === "rent" ? " לחודש" : ""}`
    : "";
  const noFee = row.no_broker === "post" || row.no_broker === "group" ? "ללא תיווך" : null;
  const size = finite(row.size_sqm);
  const hood = String(row.neighborhood || "").trim();
  const withFeatures = opts.features !== false;
  const stated = withFeatures ? texts(row.features_matched) : [];
  const unverified = withFeatures ? texts(row.features_unverified) : [];
  // מודעה שירדה: הירידה נטו מהמחיר הראשון, וכמה פעמים חזרה ללוח (מהליבה במסד)
  const gone = removedAgoText(row.removed_at, opts.now);
  const was = gone ? finite(row.price_was) : null;
  const relists = gone ? finite(row.relists) : null;
  return [
    label,
    // מוקדם בשורה: תיאור שורת רשימה בוואטסאפ נחתך ב-72 תווים, והגיל הוא מה שמבדיל מודעה שירדה
    gone,
    kind || null,
    rooms !== null && rooms > 0 ? roomsLabel(rooms) : null,
    size !== null && size > 0 ? `${size} מ״ר` : null,
    dealLabel(deal),
    priceText || null,
    was !== null && price !== null && was > price ? `ירד מ-${formatNis(was)} ₪` : null,
    relists !== null && relists > 0 ? (relists === 1 ? "חזרה ללוח פעם אחת" : `חזרה ללוח ${relists} פעמים`) : null,
    hood || null,
    city || null,
    noFee,
    stated.length ? `צוין במודעה: ${stated.join(", ")}` : null,
    unverified.length ? `לוודא במודעה: ${unverified.join(", ")}` : null,
  ].filter(Boolean).join(" - ");
}

function rowTitle(row: BoardListingRow, label: string): string {
  const rooms = finite(row.rooms);
  const title = rooms !== null && rooms > 0 ? `${label} - ${roomsLabel(rooms)}` : label;
  return clipChars(title, 24);
}

/**
 * שורות רשימה למודעות לוח, באותו מבנה של boardInteractiveMessage. לשימוש
 * הרשימה המשולבת (demand-matches.ts): מודעה בלי כתובת לוח תקינה אינה שורה.
 */
export function boardListRows(
  rows: readonly BoardListingRow[],
): { id: string; title: string; description?: string }[] {
  const out: { id: string; title: string; description?: string }[] = [];
  for (const row of rows) {
    const line = boardLine(row, { features: false });
    const url = safeListingUrl(row.url);
    const label = boardButtonLabel(row.source);
    const id = url ? boardRowId(url) : null;
    if (!line || !url || !label || !id) continue;
    const description = clipChars(line, 72);
    out.push({
      id,
      title: rowTitle(row, sourceLabel(row.source) || label),
      ...(description ? { description } : {}),
    });
  }
  return out;
}

/**
 * הודעה אינטראקטיבית אחת. מודעה אחת: כפתור קישור. כמה: רשימה אחת,
 * כי וואטסאפ מתיר כפתור קישור אחד להודעה. אין כתובת בגוף.
 */
export function boardInteractiveMessage(
  picked: readonly { row: BoardListingRow; line: string; url: string; label: string }[],
  opts: { removed?: boolean; now?: Date } = {},
): BoardInteractive | null {
  const openable = picked.flatMap((item) => {
    const id = boardRowId(item.url);
    return id ? [{ ...item, id }] : [];
  });
  if (!openable.length) return null;
  const head = openable.some((item) => item.row.source !== "facebook")
    ? (opts.removed ? BOARD_REMOVED_HEADING : BOARD_HEADING)
    : "מודעות מקבוצות פייסבוק";
  if (openable.length === 1) {
    const one = openable[0];
    return {
      kind: "cta",
      body: `${head}\n${one.line}`,
      label: one.label,
      url: one.url,
    };
  }
  return {
    kind: "list",
    body: head,
    button: "למודעות",
    section: boardSectionTitle(openable),
    rows: openable.map((item) => {
      const description = clipChars(boardLine(item.row, { features: false, now: opts.now }) || item.line, 72);
      const title = rowTitle(item.row, sourceLabel(item.row.source) || item.label);
      return {
        id: item.id,
        title,
        ...(description ? { description } : {}),
      };
    }),
  };
}

/**
 * שורות להצגה. הודעת הלוחות היא אחת, ונשלחת רק אם התשובה מציגה אותן.
 * בלי כפתורים (תור מייל) ה-url נשאר בתוצאה. בטקסט אין כתובת.
 */
function boardSectionTitle(
  picked: readonly { row: BoardListingRow }[],
): string {
  const hasFacebook = picked.some((item) => item.row.source === "facebook");
  const hasBoard = picked.some((item) => item.row.source !== "facebook");
  if (hasFacebook && hasBoard) return "מודעות";
  if (hasFacebook) return "פייסבוק";
  return "יד2 / מדלן";
}

export function presentBoardListings(
  rows: readonly BoardListingRow[],
  total: number,
  opts: { buttons: boolean; ranked?: boolean; removed?: boolean; now?: Date },
): BoardPresentation | null {
  const boards: { row: BoardListingRow; line: string; url: string; label: string }[] = [];
  const facebook: { row: BoardListingRow; line: string; url: string; label: string }[] = [];
  for (const row of rows) {
    const line = boardLine(row, { now: opts.now });
    const url = safeListingUrl(row.url);
    const label = boardButtonLabel(row.source);
    if (!line || !url || !label) continue;
    const bucket = row.source === "facebook" ? facebook : boards;
    const cap = row.source === "facebook" ? BOARD_FACEBOOK_CAP : BOARD_CAP;
    if (bucket.length >= cap) continue;
    bucket.push({ row, line, url, label });
  }
  const picked = [...boards, ...facebook];
  if (!picked.length) return null;
  const shown = picked.length;
  const counted = Number.isFinite(total) && total >= shown ? Math.floor(total) : shown;
  const more = counted - shown;
  const listings = picked.map(({ row, line, url }) => {
    const deal = dealOf(row.deal_type);
    const item: Record<string, unknown> = {
      source: row.source,
      source_label: sourceLabel(row.source),
      city: String(row.city || "").trim() || null,
      deal_type: deal,
      deal_label: dealLabel(deal),
      property_type: String(row.property_type || "").trim() || null,
      rooms: finite(row.rooms),
      price: finite(row.price),
      line,
    };
    // שורה מדורגת נושאת גם את מה שהמודעה אומרת על עצמה, ואת הציון של המנוע
    const size = finite(row.size_sqm);
    if (size !== null && size > 0) item.size_sqm = size;
    const floor = row.floor === null || row.floor === undefined || row.floor === "" ? null : Number(row.floor);
    if (floor !== null && Number.isFinite(floor)) item.floor = floor;
    const hood = String(row.neighborhood || "").trim();
    if (hood) item.neighborhood = hood;
    const score = finite(row.score);
    if (score !== null) item.score = score;
    const was = finite(row.price_was);
    if (was !== null && was > 0) item.price_was = was;
    // למה הציון אינו 100%: אותם reasons של המנוע שחוזרים בנכסים (gaps)
    const gaps = texts(row.reasons);
    if (gaps.length) item.gaps = gaps;
    const stated = texts(row.features_matched);
    if (stated.length) item.features_matched = stated;
    const unverified = texts(row.features_unverified);
    if (unverified.length) item.features_unverified = unverified;
    const condition = String(row.condition || "").trim();
    if (condition) item.condition = condition;
    const gone = removedAgoText(row.removed_at, opts.now);
    if (gone) item.removed = gone;
    const relists = finite(row.relists);
    if (gone && relists !== null && relists > 0) item.relists = relists;
    if (!opts.buttons) item.url = url;
    return item;
  });
  const lines = picked.map((item) => item.line);
  const cards = picked.map(({ row, line, url, label }) => ({
    title: (boardLine(row, { features: false, now: opts.now }) || line).split(" - ").slice(1).join(" · "),
    label,
    url,
  }));
  const message = opts.buttons ? boardInteractiveMessage(picked, { removed: opts.removed, now: opts.now }) : null;
  const logged: { id: string; source: "yad2" | "madlan" | "facebook" }[] = [];
  for (const item of picked) {
    if (!boardRowId(item.url)) continue;
    const id = listingUuid(item.row.id);
    const source = item.row.source === "yad2" || item.row.source === "madlan" || item.row.source === "facebook"
      ? item.row.source
      : null;
    if (id && source) logged.push({ id, source });
  }
  const heading = boards.length ? (opts.removed ? BOARD_REMOVED_HEADING : BOARD_HEADING) : "מודעות מקבוצות פייסבוק";
  const bits = [
    `${heading}. אלה מודעות ציבוריות, לא נכסים שלך ולא של המשרד. ` +
      "להציג אותן אחרי הנכסים שלך ושל המשרד, בכותרת הזו, בלי לערבב.",
    "אין טלפון ואין שם ואין כתובת רחוב. אין לפנות לבעלים, ואין חיוב. " +
      (opts.ranked
        ? "neighborhood הוא שם השכונה שכתוב במודעה. בשורה בלי neighborhood אל תאמרי שהמודעה בשכונה שנשאלה. " +
          "score הוא אותו ציון התאמה של הנכסים. features_matched: מה שהלקוח/ה ביקש/ה והמודעה ציינה, " +
          "וזה כבר בציון. features_unverified: דרישת חובה שהמודעה לא ציינה. זה לא אומר שאין אותה בנכס, " +
          "ולכן אל תאמרי שחסר, אמרי שיש לוודא. condition הוא מצב הנכס כפי שכתוב במודעה. " +
          "price_was הוא המחיר לפני ירידה ב-30 הימים האחרונים. gaps: למה הציון אינו 100%, כמו בנכסים. " +
          "הסדר כבר מדורג: אל תמייני מחדש."
        : opts.removed
          // הליבה של שירדו מחזירה את השכונה שכתובה במודעה
          ? "neighborhood הוא שם השכונה שכתוב במודעה. בשורה בלי neighborhood אל תאמרי שהמודעה בשכונה שנשאלה."
          : "אין שכונה במודעות. אם נשאלה שכונה, אל תאמרי שהמודעה בה."),
  ];
  if (opts.buttons) {
    bits.push(
      "אם את מציגה את המודעות, כתבי את הכותרת ואל תכתבי כתובת אתר. " +
        "הודעה אחת יוצאת אחרי התשובה. אם אינך מציגה אותן, אל תכתבי את הכותרת.",
    );
  } else {
    bits.push("בכל שורה יש url. העתיקי אותו לתשובה: בוואטסאפ הוא יוצא ככפתור ולא כטקסט גלוי.");
  }
  if (boards.length) bits.push(BOARD_PRIVATE_NOTE);
  if (picked.some((item) => item.row.no_broker === "post" || item.row.no_broker === "group")) {
    bits.push("מסומן ללא תיווך: הבעלים לא משלמים עמלה. מותר להציג את המודעה.");
  }
  if (opts.removed) {
    bits.push(
      "אלה מודעות שירדו מהלוח. לא ידוע אם הנכס נמכר או הושכר: אל תאמרי שהוא נמכר ואל תאמרי שהוא עדיין פנוי, " +
        "אמרי רק מתי המודעה ירדה (removed). הקישור עשוי שלא להיפתח, וייתכן שהנכס פורסם מחדש במקור אחר או בכתובת " +
        "אחרת. המערכת אינה פונה לבעלים: אם הסוכן/ת רוצה לבדוק את הנכס, זו החלטה שלו/ה. " +
        "price_was הוא המחיר הראשון שנראה במודעה, כשהמחיר ירד ממנו. relists: כמה פעמים המודעה ירדה וחזרה ללוח.",
    );
  }
  if (more > 0) bits.push(`מוצגות ${shown} מתוך ${counted}. יש עוד ${more}.`);
  bits.push("אם אין נכסים שלך או של המשרד ויש כאן מודעות - יש מה להראות, לא אפס.");
  return {
    listings,
    message,
    lines,
    cards,
    logged,
    note: bits.join(" "),
    heading,
    total: counted,
    shown,
    more,
  };
}

/**
 * דרישות החובה שלפחות אחת מהמודעות **שהוצגו בפועל** לא ציינה, בשמות בעברית.
 * מהשורות שעברו את presentBoardListings ולא מהתשובה של המסד: שורה שנפלה שם
 * (בלי כתובת תקינה) אינה סיבה לומר "לא צוין".
 */
export function boardUnverified(presented: BoardPresentation | null): string[] {
  const out: string[] = [];
  for (const item of presented ? presented.listings : []) {
    for (const name of texts(item.features_unverified)) if (!out.includes(name)) out.push(name);
  }
  return out;
}

export function boardToolFields(presented: BoardPresentation | null): Record<string, unknown> {
  if (!presented) return {};
  return {
    board_listings: presented.listings,
    board_total: presented.total,
    board_shown: presented.shown,
    board_more: presented.more,
    board_heading: presented.heading,
    board_note: presented.note,
  };
}

type BoardResult = {
  data: BoardListingRow[] | null;
  error: { message?: string } | null;
  count: number | null;
};

// deno-lint-ignore no-explicit-any
type BoardQuery = any;

/** מפעיל את סדר הפעולות על שאילתת supabase-js. */
function applyBoardOps(query: BoardQuery, ops: readonly BoardOp[]): BoardQuery {
  for (const op of ops) {
    if (op.op === "is") query = query.is(op.column, op.value);
    else if (op.op === "eq") query = query.eq(op.column, op.value);
    else if (op.op === "gte") query = query.gte(op.column, op.value);
    else if (op.op === "lte") query = query.lte(op.column, op.value);
    else if (op.op === "in") query = query.in(op.column, op.value);
    else if (op.op === "or") query = query.or(op.value);
    else if (op.op === "order") query = query.order(op.column, { ascending: op.ascending });
    else if (op.op === "limit") query = query.limit(op.value);
  }
  return query;
}

/**
 * מה שנשלח לליבות במסד (_board_search_core למה שבאוויר, _board_removed_search_core
 * למה שירד). אותן ליבות משרתות את "חיפוש בלוחות" ב-CRM, ולכן אותה שאלה מחזירה
 * אותן מודעות בבוט ובמסך.
 */
function boardCoreFilters(criteria: BoardCriteria): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  if (criteria.cityIds.length) f.city_ids = criteria.cityIds;
  else f.cities = criteria.cityNames.slice(0, 5);
  if (criteria.dealType) f.deal_type = criteria.dealType;
  if (criteria.propertyTypes.length) f.property_types = criteria.propertyTypes;
  if (criteria.minPrice !== null) f.min_price = criteria.minPrice;
  if (criteria.maxPrice !== null) f.max_price = criteria.maxPrice;
  if (criteria.minRooms !== null) f.min_rooms = criteria.minRooms;
  if (criteria.maxRooms !== null) f.max_rooms = criteria.maxRooms;
  if (criteria.neighborhoodIds?.length) f.neighborhood_ids = criteria.neighborhoodIds;
  if (criteria.neighborhoodText) f.neighborhood_text = criteria.neighborhoodText;
  if (criteria.streetWords?.length) f.street_words = criteria.streetWords;
  return f;
}

export function removedSearchFilters(criteria: BoardCriteria, days: number): Record<string, unknown> {
  return { ...boardCoreFilters(criteria), removed_within_days: days };
}

/**
 * חיפוש חופשי במה שבאוויר (_board_search_core, 20280411090000): מקורות, מאפיינים
 * שהסוכן/ת ביקש/ה (מסומנים "לוודא במודעה" כשהמודעה לא ציינה), ומזהי ירידת המחיר.
 */
export function liveSearchFilters(
  criteria: BoardCriteria,
  opts: { sources: readonly string[]; features?: readonly unknown[] | null; widen?: boolean },
): Record<string, unknown> {
  const f: Record<string, unknown> = { ...boardCoreFilters(criteria), sources: [...opts.sources] };
  // על "אין" המסד מצרף את ההרחבות עם מספר המודעות (_board_search_widen, 20280419090000)
  if (opts.widen) f.widen = true;
  const feats = texts(opts.features);
  if (feats.length) f.required_features = feats;
  if (criteria.dropIds) f.listing_ids = criteria.dropIds;
  return f;
}

/**
 * סוגי נכס מסחריים. המנוע מדרג מגורים ומגרש בלבד, ולכן חיפוש של סוג מסחרי נשאר
 * בשאילתה הישירה (boardQueryOps). בלי "מגרשים", "סטודיו" ו"מרתף" של
 * COMMERCIAL_PTYPES (agent.ts): הם גם סוגי מגורים או מגרש.
 */
const BOARD_COMMERCIAL_TYPES = new Set([
  "מסחרי", "משרדים", "חנויות/שטח מסחרי", "מבני תעשייה", "אולמות", "חלל עבודה משותף",
  "בניין משרדים", "מחסנים", "מחסן", "חניון", "בית מלון", "קליניקות", "מרלו״ג/מרכז לוגיסטי", "כללי",
]);

export function boardCommercialAsked(types: readonly string[]): boolean {
  return types.some((t) => BOARD_COMMERCIAL_TYPES.has(t));
}

type RpcDb = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};

/**
 * קריאה לליבה במסד. שגיאה, תשובה בלי status, או פונקציה שעוד לא קיימת מחזירות
 * null, ונרשמות בלוג תחת label.
 */
async function boardCoreRpc(
  db: RpcDb,
  fn: string,
  args: Record<string, unknown>,
  label: string,
): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await db.rpc(fn, args);
    const r = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    if (error || !r || typeof r.status !== "string") {
      console.warn(`${label} skipped`, error?.message || (r?.error as string) || "empty");
      return null;
    }
    return r;
  } catch (err) {
    console.warn(`${label} skipped`, err instanceof Error ? err.message : "error");
    return null;
  }
}

/**
 * החיפוש החופשי במנוע. התשובה כמו של client_board_matches (status, total, items,
 * stock כשאין). שגיאה, או פונקציה שעוד לא קיימת, מחזירות null: הקורא חוזר לשאילתה
 * הישירה, כי פונקציית ה-Edge עולה לפני המיגרציה.
 */
export async function fetchLiveBoardSearch(
  db: RpcDb,
  agentId: string,
  filters: Record<string, unknown>,
  limit: number,
): Promise<Record<string, unknown> | null> {
  return boardCoreRpc(db, "_board_search_core", { p_agent: agentId, p_filters: filters, p_limit: limit }, "live board search");
}

/** הרחבה אחת לבדיקה כשאין מודעות: מה משתנה, בעברית, והקריטריונים אחריה. */
export type BoardWiden = { change: string; criteria: BoardCriteria };

/**
 * ההרחבות שהמסד החזיר (widen של _board_search_core) -> מה להציע. רק מה שמוצא.
 */
export function boardWidenFromCore(result: unknown): { change: string; count: number }[] {
  const w = result && typeof result === "object" ? (result as { widen?: unknown }).widen : null;
  if (!Array.isArray(w)) return [];
  return w.flatMap((x) => {
    const o = (x && typeof x === "object" ? x : {}) as { change?: unknown; count?: unknown };
    const count = finite(o.count);
    return typeof o.change === "string" && o.change && count !== null && count > 0 ? [{ change: o.change, count }] : [];
  });
}

/**
 * במקום "אין" בחיפוש מסחרי (השאילתה הישירה; המנוע מדרג מגורים ומגרש בלבד). מגורים
 * מקבלים את ההרחבות מהמסד (_board_widen_variants), ואותם כללים כאן נבדקים מול אותן
 * מחרוזות בשתי הבדיקות (board_listings_test.ts, client_board_matches_test.py).
 * ה"סוג" כאן הוא כל הסוגים המסחריים. כל הרחבה משנה דבר אחד.
 */
export function boardWidenOptions(criteria: BoardCriteria): BoardWiden[] {
  const out: BoardWiden[] = [];
  if (criteria.neighborhoodIds?.length || criteria.neighborhoodText || criteria.streetWords?.length) {
    out.push({
      change: "בכל העיר ולא רק בשכונה או ברחוב",
      criteria: { ...criteria, neighborhoodIds: [], neighborhoodText: null, streetWords: [] },
    });
  }
  if (criteria.maxPrice !== null && criteria.maxPrice > 0) {
    // כמו _board_widen_variants: שכירות, או בלי סוג עסקה ומחיר של שכירות, במדרגות של 100
    const step = criteria.dealType === "rent" || (criteria.dealType === null && criteria.maxPrice < 20000) ? 100 : 10000;
    const up = Math.ceil((criteria.maxPrice * 1.15) / step) * step;
    out.push({
      change: `מחיר עד ${formatNis(up)} ₪${criteria.dealType === "rent" ? " לחודש" : ""}`,
      criteria: { ...criteria, maxPrice: up },
    });
  }
  if (criteria.minRooms !== null && criteria.minRooms > 1) {
    const down = criteria.minRooms - 1;
    out.push({ change: `מ-${roomsLabel(down)}`, criteria: { ...criteria, minRooms: down } });
  } else if (criteria.maxRooms !== null) {
    const up = criteria.maxRooms + 1;
    out.push({ change: `עד ${roomsLabel(up)}`, criteria: { ...criteria, maxRooms: up } });
  }
  if (boardCommercialAsked(criteria.propertyTypes)) {
    if (criteria.propertyTypes.length < BOARD_COMMERCIAL_TYPES.size) {
      out.push({ change: "כל סוגי הנכסים המסחריים", criteria: { ...criteria, propertyTypes: [...BOARD_COMMERCIAL_TYPES] } });
    }
  } else if (criteria.propertyTypes.length) {
    out.push({ change: "כל סוגי המגורים", criteria: { ...criteria, propertyTypes: [] } });
  }
  return out;
}

/** כמה מודעות יש בכל הרחבה. רק מה שמוצא משהו; ממוין מהגדולה. כשל - רשימה ריקה. */
export async function boardWidenCounts(
  widen: readonly BoardWiden[],
  count: (criteria: BoardCriteria) => Promise<number | null>,
): Promise<{ change: string; count: number }[]> {
  const counts = await Promise.all(widen.map((w) => count(w.criteria).catch(() => null)));
  return widen.map((w, i) => ({ change: w.change, count: counts[i] ?? 0 }))
    .filter((w) => w.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** השדות לתשובה: מה להציע במקום "אין". ריק כשאף הרחבה לא מוצאת. */
export function boardWidenFields(found: readonly { change: string; count: number }[]): Record<string, unknown> {
  if (!found.length) return {};
  return {
    board_widen: found,
    board_widen_note:
      "אין מודעה שעונה על הכול, אבל board_widen אומר כמה מודעות יש אם משנים דבר אחד. אל תסתפקי ב\"אין\": " +
      "כתבי את board_say, ואחריו הציעי במשפט אחד את ההרחבות עם המספרים (למשל \"אם נרחיב ל... יש 12\"), " +
      "ושאלי אם להרחיב. אל תציגי את המודעות עצמן לפני שהסוכן/ת בחר/ה.",
  };
}

/**
 * מודעות יד2 ומדלן שירדו מהלוח ב-days הימים האחרונים, מהליבה המשותפת עם ה-CRM.
 * שגיאה, או פונקציה שעוד לא קיימת, מחזירות null (הכלי אומר "לא זמין").
 */
export async function fetchRemovedBoardListings(
  db: RpcDb,
  criteria: BoardCriteria | null,
  days: number,
): Promise<{ rows: BoardListingRow[]; total: number } | null> {
  if (!criteria || (!criteria.cityIds.length && !criteria.cityNames.length)) return null;
  const res = await boardCoreRpc(db, "_board_removed_search_core", {
    p_filters: removedSearchFilters(criteria, days),
    p_limit: BOARD_CAP,
  }, "removed board listings");
  if (!res || res.status !== "ok" || !Array.isArray(res.items)) {
    if (res) console.warn("removed board listings skipped", res.error || res.status);
    return null;
  }
  const rows = res.items as BoardListingRow[];
  const total = Number(res.total);
  return { rows, total: Number.isFinite(total) ? total : rows.length };
}

/**
 * קריאה ל-listing_inventory דרך לקוח service_role. שגיאה או טבלה חסרה
 * מחזירות null, והכלי לא מספר על זה.
 */
export async function fetchBoardListings(
  db: { from(table: string): BoardQuery },
  criteria: BoardCriteria | null,
  sources: readonly string[] = ["yad2", "madlan"],
): Promise<{ rows: BoardListingRow[]; total: number } | null> {
  const ops = boardQueryOps(criteria, sources);
  if (!ops) return null;
  try {
    let res = await applyBoardOps(db.from("listing_inventory").select(BOARD_COLUMNS, { count: "exact" }), ops) as BoardResult;
    if (res.error && /no_broker/i.test(res.error.message || "")) {
      res = await applyBoardOps(db.from("listing_inventory").select(BOARD_COLUMNS_BASE, { count: "exact" }), ops) as BoardResult;
    }
    if (res.error || !res.data) {
      console.warn("board listings skipped", res.error?.message || "empty");
      return null;
    }
    const total = typeof res.count === "number" ? res.count : res.data.length;
    return { rows: res.data, total };
  } catch (err) {
    console.warn("board listings skipped", err instanceof Error ? err.message : "error");
    return null;
  }
}
