// כתובת משותפת לבניין: רחוב ומספר בית אינם יחידה.
//
// מודעה פעילה באותו רחוב ומספר בית חוסמת עדכון כתובת כשאין מה שמפריד
// בין שתי יחידות (קומה או מספר משרד). גבריאלה שואלת את המספר, לא ממלאת
// אותו. מספר שונה עובר. אותו מספר, או היעדר מספר, נשאר חסום.
// הטריגר properties_guard_duplicate אוכף את אותו כלל במסד.

export interface UnitAddress {
  floor: number | null;
  unit: string | null;
  /** כמו property_dedupe_key: null אינו שווה למספר. */
  rooms?: number | null;
  /** sale / rent. ריק אינו שווה לעסקה שנאמרה. */
  deal?: string | null;
  /** מסחרי בלי חדרים: משרד בבניין, לא דירה. */
  commercial?: boolean;
  /** שטח במ"ר. מבדיל משרדים באותה קומה כשאין מספר משרד (כמו property_units_conflict). */
  size?: number | null;
  /** שם הבעלים כפי שנאמר. מול יחידה זהה של משרד אחר: שם שונה = יחידה אחרת, שם זהה = דורש מספר. */
  owner?: string | null;
}

export interface ListedUnit extends UnitAddress {
  listing_number?: number | null;
  /** false = משרד אחר. חסר = אותו משרד (הקוראים הישנים). */
  sameOffice?: boolean;
  /** המודעה של הסוכן/ת עצמו/ה. של עמית/ה מהמשרד אי אפשר לעדכן מכאן (ownedProperty). */
  mine?: boolean;
}

export type ShareStop =
  | {
    ok: false;
    needs_owner: true;
    error: string;
    say: string;
    guidance: string;
    listing_number: number | null;
  }
  | {
    ok: false;
    needs_unit: true;
    error: string;
    say: string;
    guidance: string;
    listing_number: number | null;
  }
  | {
    ok: false;
    blocked: true;
    same_unit: true;
    error: string;
    say: string;
    guidance: string;
    listing_number: number | null;
  }
  | {
    ok: false;
    blocked: true;
    elsewhere: true;
    error: string;
    say: string;
    guidance: string;
    listing_number: number | null;
  };

/** המשפט שהסוכן/ת שומע/ת כשחסר מספר. בלי טלפון ובלי כתובת אתר. */
export const UNIT_ASK_SAY =
  "בכתובת הזו כבר יש מודעה. כדי לשמור משרד אחר באותו בניין צריך מספר קומה או מספר משרד. מה המספר?";

/**
 * דירה (לא מסחרי) מול מודעה ידועה של אותו משרד: קודם שואלים אם זו אותה דירה.
 * הנוסח הכללי ביקש "מספר משרד" על דירה, ולא אמר שהמודעה כבר קיימת אצל המשרד.
 */
export function sameHomeAskSay(listing: number, floor: number | null, mine = true): string {
  const where = mine ? "אצלך" : "אצל עמית/ה מהמשרד שלך";
  return floor === null
    ? `כבר יש ${where} מודעה לדירה כזו בכתובת הזו (מספר ${listing}). זו אותה דירה? אם זו דירה אחרת בבניין, באיזו קומה היא או מה מספר הדירה?`
    : `כבר יש ${where} מודעה לדירה כזו בכתובת הזו (מספר ${listing}), באותה קומה. זו אותה דירה? אם זו דירה אחרת, מה מספר הדירה?`;
}

export const SAME_HOME_GUIDANCE =
  "הכתובת לא נשמרה. אמרי את say כמו שהוא ואל תנחשי מספר. אם זו אותה דירה: אל תפתחי מודעה נוספת, מעדכנים את המודעה הקיימת לפי listing_number, " +
  "ותמונות שנשלחו שייכות אליה. אם נפתחה בדרך טיוטה כפולה - אמרי זאת ושאלי אם להעביר אותה לארכיון. " +
  "אם זו דירה אחרת: קראי שוב לאותו כלי עם floor או unit_label כמו שנאמר. אין למסור טלפון ואין לכתוב כתובת אתר.";

/** אותה דירה אצל עמית/ה: אין מה לעדכן מכאן, ו-update_property היה עונה "לא נמצא". */
export const SAME_HOME_COLLEAGUE_GUIDANCE =
  "הכתובת לא נשמרה. אמרי את say כמו שהוא ואל תנחשי מספר. אם זו אותה דירה: היא כבר מפורסמת במשרד, אין לפתוח מודעה נוספת, " +
  "ואי אפשר לעדכן אותה או לצרף לה תמונות מכאן - זה אצל מי שפרסם/ה אותה או אצל מנהל/ת המשרד. " +
  "אם זו דירה אחרת: קראי שוב לאותו כלי עם floor או unit_label כמו שנאמר. אין למסור טלפון ואין לכתוב כתובת אתר.";

export const UNIT_ASK_GUIDANCE =
  "הכתובת לא נשמרה. אמרי את say כמו שהוא. אל תנחשי מספר ואל תמלאי 1 או כל ברירת מחדל. " +
  "אחרי שהסוכן/ת עונה, קראי שוב לאותו כלי עם floor (אם נאמרה קומה) או unit_label (אם נאמר מספר משרד או יחידה), בדיוק כפי שנאמר. " +
  "אל תאמרי שהכתובת השתנתה. אין למסור טלפון ואין לכתוב כתובת אתר.";

export const UNIT_BLOCK_SAY =
  "הכתובת הזו, עם אותה קומה ואותו מספר משרד, כבר מפורסמת. לא שמרתי אותה.";

export const UNIT_BLOCK_GUIDANCE =
  "אל תנסי שוב בלי מספר אחר. force_new לא עוקף את זה. אין למסור טלפון ואין לכתוב כתובת אתר.";

/** משרד אחר באותה כתובת. בלי שם ובלי הזמנה להמציא מספר. */
export const UNIT_ELSEWHERE_SAY =
  "הנכס כבר מפורסם במערכת. אפשר לפרסם אותו רק עם הסכם בלעדיות חתום.";

export const UNIT_ELSEWHERE_GUIDANCE =
  "אמרי את say כמו שהוא. אל תציעי למלא מספר משרד או קומה כדי לעקוף, ואל תמסרי שם, טלפון או כתובת אתר.";

/** יחידה זהה של משרד אחר, ולמודעה הקיימת יש בעלים רשום: שואלים את השם. בלי לחשוף את הקיים. */
export const OWNER_ASK_SAY =
  "בכתובת הזו כבר מפורסמת יחידה זהה אצל משרד אחר. מה שם הבעלים של הנכס?";

export const OWNER_ASK_GUIDANCE =
  "הנכס לא נשמר. אמרי את say כמו שהוא ואל תנחשי שם. אחרי שהסוכן/ת עונה, קראי שוב לאותו כלי עם owner_name בדיוק כפי שנאמר. " +
  "אל תגלי מי הבעלים הרשום, מי המתווך/ת או איזה משרד. אין למסור טלפון ואין לכתוב כתובת אתר.";

/** אותו בעלים כבר רשום ליחידה באותה כתובת: מספר דירה או משרד מפריד, ורק אם הוא שונה. */
export const OWNER_UNIT_ASK_SAY =
  "בעלים בשם הזה כבר רשום ליחידה באותה כתובת. כדי לשמור יחידה נוספת שלו צריך מספר דירה, מספר משרד או קומה, והוא חייב להיות שונה מהקיים. מה המספר?";

export function floorOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  return n;
}

/** מספר בית: '25א' ו-'25 א' הם אותו בית. רווחים אינם הבדל. */
export function houseCompact(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, "").trim().toLowerCase();
}

export function sameHouseNumber(a: unknown, b: unknown): boolean {
  const x = houseCompact(a);
  const y = houseCompact(b);
  return x !== "" && x === y;
}

/** קידומת לחיפוש, כדי ש-'25 א' יימצא גם כשהשאילתה היא '25א'. */
export function houseNumberPrefix(value: unknown): string {
  const compact = houseCompact(value).replace(/[%_]/g, "");
  const digits = /^(\d+)/.exec(compact);
  return digits ? digits[1] : compact;
}

/** חדרים כמו trim_scale במפתח: 3 ו-3.0 זהים, וריק אינו 3. */
export function roomsKey(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return String(n);
}

export function dealKey(value: unknown): string {
  return String(value ?? "").trim();
}

/**
 * האם מפתח הכפילות (חדרים, קומה, עסקה) מתנגש.
 * קומה שמולאה מול מודעה בלי קומה של משרד אחר עדיין מתנגשת:
 * המילוי אינו הופך את זה לדירה אחרת.
 */
export function dedupeKeyCollides(incoming: UnitAddress, row: ListedUnit): boolean {
  if (roomsKey(incoming.rooms) !== roomsKey(row.rooms)) return false;
  if (dealKey(incoming.deal) !== dealKey(row.deal)) return false;
  const inFloor = floorOrNull(incoming.floor);
  const rowFloor = floorOrNull(row.floor);
  if (sizeSeparates(incoming, row, inFloor, rowFloor)) return false;
  if (inFloor === rowFloor) return true;
  return row.sameOffice === false && rowFloor === null && inFloor !== null;
}

/** אותו נירמול של property_text_key: רווחים, גרשיים ופיסוק אינם מספר אחר. */
export function normUnit(value: unknown): string | null {
  const s = String(value ?? "")
    .replace(/["'׳״,.\-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return s || null;
}

export function cleanUnitLabel(value: unknown): string | null {
  const s = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  return s || null;
}

export function sizeOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * בניין משרדים: כמה משרדים באותה קומה (או בלי קומה) ובלי מספר משרד. שטח שונה הוא יחידה אחרת,
 * כמו property_units_conflict במסד (הטריגר כבר מבדיל כך). רק במסחרי בלי חדרים, בלי מספר
 * משרד בשני הצדדים ובלי קומה בשניהם. שטח שלא נאמר בצד החדש מול שטח ידוע הוא גם "שונה", כמו במסד.
 */
function sizeSeparates(
  incoming: UnitAddress,
  row: ListedUnit,
  inFloor: number | null,
  rowFloor: number | null,
): boolean {
  if (!commercialWithoutRooms(incoming)) return false;
  if (normUnit(incoming.unit) || normUnit(row.unit)) return false;
  if (inFloor !== null || rowFloor !== null) return false;
  const inSize = sizeOrNull(incoming.size);
  const rowSize = sizeOrNull(row.size);
  // המשרד של הסוכן/ת עצמו: שטח שלא נאמר אינו הוכחה שזו יחידה אחרת (אזהרת כפילות עצמית נשארת).
  if (row.sameOffice !== false && (inSize === null || rowSize === null)) return false;
  return inSize !== rowSize;
}

function commercialWithoutRooms(incoming: UnitAddress): boolean {
  return incoming.commercial === true && roomsKey(incoming.rooms) === "";
}

/**
 * מספר חדש מול מודעה בלי מספר מפריד רק באותו משרד, או במסחרי בלי חדרים.
 * שני מספרים שונים שנאמרו הם שתי יחידות. מספר זהה הוא אותה יחידה.
 */
export function unitSeparates(incoming: UnitAddress, row: ListedUnit): boolean {
  const next = normUnit(incoming.unit);
  const prev = normUnit(row.unit);
  if (next && prev) return next !== prev;
  if (next && !prev) return row.sameOffice !== false || commercialWithoutRooms(incoming);
  return false;
}

/** שם בעלים להשוואה: בלי ניקוד, גרשיים ופיסוק; מילים בלי סדר. */
export function ownerTokens(value: unknown): string[] {
  const s = String(value ?? "")
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/["'׳״,.\-]/g, " ")
    .toLowerCase();
  return Array.from(new Set(s.split(/\s+/).filter(Boolean))).sort();
}

/**
 * אותו בעלים: אותן מילים בכל סדר, או שהשם הקצר כולל לפחות שתי מילים וכולו בתוך הארוך
 * ("ישראל ישראלי" מול "ישראל כהן ישראלי"). מילה אחת בלבד נחשבת זהה רק כשהיא כל השם בשני הצדדים.
 */
export function sameOwnerName(a: unknown, b: unknown): boolean {
  const x = ownerTokens(a);
  const y = ownerTokens(b);
  if (!x.length || !y.length) return false;
  if (x.join(" ") === y.join(" ")) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 2 && short.every((t) => long.includes(t));
}

/**
 * אותו רחוב ומספר בית כבר סוננו על ידי הקורא.
 * שואלים מספר רק כשמפתח הכפילות באמת מתנגש ואין מספר.
 * חדרים או סוג עסקה שונים אינם אותה דירה. משרד אחר אינו נעקף במספר שהומצא.
 */
export function sharedBuildingDecision(
  incoming: UnitAddress,
  existing: ListedUnit[],
): "allow" | "ask" | "block" | "elsewhere" | "ask_owner" | "ask_unit_owner" {
  const hits = existing.filter((row) => dedupeKeyCollides(incoming, row));
  if (!hits.length) return "allow";
  const foreign = hits.filter((row) => row.sameOffice === false);
  const blocking = foreign.filter((row) => !unitSeparates(incoming, row));
  if (blocking.length) {
    // יחידה זהה של משרד אחר. בלי בעלים רשום בקיימת אין מה להשוות, וזו אותה חסימה כמו קודם.
    if (blocking.some((row) => !ownerTokens(row.owner).length)) return "elsewhere";
    if (!ownerTokens(incoming.owner).length) return "ask_owner";
    const same = blocking.filter((row) => sameOwnerName(row.owner, incoming.owner));
    if (same.length) {
      // אותו בעלים: רק מספר דירה/משרד שונה מהקיים מפריד. מספר שהומצא מול בעלים אחר אינו נבדק כאן.
      if (!normUnit(incoming.unit)) return "ask_unit_owner";
      if (same.some((row) => normUnit(row.unit) === normUnit(incoming.unit))) return "elsewhere";
    }
    // בעלים אחר, או אותו בעלים עם מספר שונה: יחידה אחרת. ממשיכים לבדיקת המשרד עצמו.
  }
  const local = hits.filter((row) => row.sameOffice !== false);
  if (!local.length) return "allow";
  if (!normUnit(incoming.unit)) return "ask";
  if (local.some((row) => normUnit(row.unit) === normUnit(incoming.unit))) return "block";
  return "allow";
}

export function shareStop(incoming: UnitAddress, existing: ListedUnit[]): ShareStop | null {
  const kind = sharedBuildingDecision(incoming, existing);
  if (kind === "allow") return null;
  if (kind === "ask") {
    // ‏"ask" נקבע לפי מודעות המשרד בלבד, ולכן גם המספר שנאמר הוא שלהן ולא של משרד אחר
    const hits = existing.filter((row) => row.sameOffice !== false && dedupeKeyCollides(incoming, row));
    const hit = hits.find((row) => row.mine) ?? hits[0];
    const mine = hit?.mine !== false;
    const listing = listingOf(hit);
    const home = incoming.commercial === false && listing !== null;
    const say = home ? sameHomeAskSay(listing, floorOrNull(incoming.floor), mine) : UNIT_ASK_SAY;
    return {
      ok: false,
      needs_unit: true,
      error: say,
      say,
      guidance: home ? (mine ? SAME_HOME_GUIDANCE : SAME_HOME_COLLEAGUE_GUIDANCE) : UNIT_ASK_GUIDANCE,
      listing_number: listing,
    };
  }
  if (kind === "ask_owner" || kind === "ask_unit_owner") {
    const hit = existing.find((row) => row.sameOffice === false && dedupeKeyCollides(incoming, row));
    const unit = kind === "ask_unit_owner";
    return {
      ok: false,
      ...(unit ? { needs_unit: true as const } : { needs_owner: true as const }),
      error: unit ? OWNER_UNIT_ASK_SAY : OWNER_ASK_SAY,
      say: unit ? OWNER_UNIT_ASK_SAY : OWNER_ASK_SAY,
      guidance: unit ? UNIT_ASK_GUIDANCE : OWNER_ASK_GUIDANCE,
      listing_number: listingOf(hit || existing[0]),
    } as ShareStop;
  }
  if (kind === "elsewhere") {
    const foreign = existing.find((row) => row.sameOffice === false && dedupeKeyCollides(incoming, row));
    return {
      ok: false,
      blocked: true,
      elsewhere: true,
      error: UNIT_ELSEWHERE_SAY,
      say: UNIT_ELSEWHERE_SAY,
      guidance: UNIT_ELSEWHERE_GUIDANCE,
      listing_number: listingOf(foreign || existing[0]),
    };
  }
  const match = existing.find((row) =>
    dedupeKeyCollides(incoming, row) && normUnit(row.unit) === normUnit(incoming.unit)
  );
  return {
    ok: false,
    blocked: true,
    same_unit: true,
    error: UNIT_BLOCK_SAY,
    say: UNIT_BLOCK_SAY,
    guidance: UNIT_BLOCK_GUIDANCE,
    listing_number: listingOf(match || existing[0]),
  };
}

function listingOf(row: ListedUnit | undefined): number | null {
  const n = Number(row?.listing_number);
  return Number.isFinite(n) ? n : null;
}

/** הכתובת שנשמרת, עם הקומה ומספר המשרד שנאמרו. בלי מספר לא מוסיפים כלום. */
export function composeAddress(
  street: unknown,
  house: unknown,
  floor: unknown,
  unit: unknown,
): string | null {
  const head = [street, house].map((v) => String(v ?? "").trim()).filter(Boolean).join(" ");
  const floorN = floorOrNull(floor);
  const unitText = cleanUnitLabel(unit);
  const tail: string[] = [];
  if (floorN !== null) tail.push(`קומה ${floorN}`);
  if (unitText) tail.push(unitText);
  const full = [head, ...tail].filter(Boolean).join(", ");
  return full || null;
}
