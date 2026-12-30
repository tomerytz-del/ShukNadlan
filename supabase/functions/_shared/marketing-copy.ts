// ============================================================================
// הטקסט השיווקי של נכס — הפרומפט, העובדות והקריאה ל-Claude, במקום אחד.
//
// למה קובץ משותף: עד עכשיו הנוסח הזה חי בתוך property-marketing-publish, כלומר
// היכולת לכתוב תיאור שיווקי הייתה חלק מהפוסט לפייסבוק. מרגע ש-property-description
// כותבת תיאורים גם בלי שום ערוץ פרסום מחובר, שתי הפונקציות חייבות לדבר באותה
// שפה בדיוק — אחרת אותו נכס היה מקבל טקסט אחר לפי מי הגיע אליו קודם, ותיקון
// בפרומפט היה צריך להיזכר פעמיים.
//
// שתי תוצרות בקריאה אחת: תיאור ארוך (marketing_description, נשמר על הנכס
// ומשמש בכל ערוץ) ופוסט קצר (post_text). הפרדה לשתי קריאות הייתה מכפילה עלות
// ומזמינה שני נוסחים שלא מדברים זה עם זה.
// ============================================================================
import { anthropicRow, logAiUsage } from "./ai-usage.ts";
import { customerAirLine, mentionsLivingSizeClaim } from "./air-living.ts";

/** אחרי ניסיון שני הטקסט עדיין טוען לגודל סלון. התור נסגר, בלי ניסיון חוזר. */
export class LivingSizeClaimError extends Error {
  constructor() {
    super("living_size_claim");
    this.name = "LivingSizeClaimError";
  }
}

/** שורת העובדות של נכס אחד — התוצאה של property_marketing_facts במסד. */
// deno-lint-ignore no-explicit-any
export type PropertyFacts = Record<string, any>;

export interface MarketingCopy {
  description: string;
  post: string;
}

// ---------------------------------------------------------------------------
// עובדות הנכס — אותה שפה שהאתר מדבר בה
// ---------------------------------------------------------------------------

export const nis = (n: number | null | undefined) =>
  n === null || n === undefined ? "" : "₪" + Math.round(Number(n)).toLocaleString("he-IL");

/** "₪1,850,000" למכירה · "₪4,800 לחודש" להשכרה · "₪2,966 לחודש + מע״מ" למסחרי.
 *
 *  ‏**"+ מע״מ" — אותו כלל של האתר** (‏vatSuffix ב-assets/property.js,
 *  ‏property-card.js, ‏home.js): נכס מסחרי מתומחר לפני מע״מ, אלא אם הסוכן/ת
 *  סימן/ה במפורש שהמחיר כולל (‏price_includes_vat = true). בלי הסיומת פוסט על
 *  חנות הציג ₪2,966 ליד טקסט שאמר 3,500 כולל מע״מ (‏29.9.2026).
 *
 *  הסיומת נכתבת רק כשהקורא טען את השדה (המפתח קיים בשורה, גם אם ערכו null).
 *  קורא שלא טען אותו לא יודע אם המחיר כולל - ולכן לא ממציא סיומת. */
export function priceLine(row: PropertyFacts): string {
  if (row.price === null || row.price === undefined) return "";
  // יחידת המחיר (‏price_unit, docs/price-unit.md): 'sqm' = למ״ר, ריק = לפי סוג העסקה
  const unit = row.price_unit || (row.deal_type === "rent" ? "month" : "total");
  const per = unit === "sqm" ? (row.deal_type === "rent" ? " למ״ר לחודש" : " למ״ר") : unit === "month" ? " לחודש" : "";
  const base = `${nis(row.price)}${per}`;
  const vat = "price_includes_vat" in row && row.category === "commercial" &&
    row.price_includes_vat !== true;
  return vat ? `${base} + מע״מ` : base;
}

/** ‏"קומה 3", ו"קומת קרקע" לקומה 0 - אותה מילה שהאתר מציג (‏property-card.js). */
function floorLabel(floor: number | string): string {
  return Number(floor) === 0 ? "קומת קרקע" : `קומה ${floor}`;
}

/** "4 חדרים · 98 מ״ר · קומה 3 מתוך 8" — רק מה שקיים במודעה. */
/** השדה garden_sqm הוא "גינה / מרפסת" בטופס: פנטהאוז / גג, או קומה 4 ומעלה - מרפסת; כל השאר - גינה (הסף של has_own_garden).
 *  העתק של outdoorLabel ב-assets/property.js. בלי זה התיאור השיווקי כתב "גינה" לפנטהאוז. */
function outdoorLabel(row: PropertyFacts): string {
  const t = String(row.property_type ?? "");
  if (/פנטהאוז|גג/.test(t)) return "מרפסת";
  return Number(row.floor) >= 4 ? "מרפסת" : "גינה";
}

export function specLine(row: PropertyFacts): string {
  const floor = row.floor === null || row.floor === undefined
    ? null
    : row.total_floors ? `${floorLabel(row.floor)} מתוך ${row.total_floors}` : floorLabel(row.floor);
  return [
    row.rooms ? `${row.rooms} חדרים` : null,
    row.size_sqm ? `${Math.round(row.size_sqm)} מ״ר` : null,
    row.garden_sqm ? `${outdoorLabel(row)} ${Math.round(row.garden_sqm)} מ״ר` : null,
    row.living_room_sqm ? `גודל הסלון: כ־${Math.round(Number(row.living_room_sqm))} מ״ר` : null,
    customerAirLine(row.air_directions) || null,
    floor,
  ].filter(Boolean).join(" · ");
}

/** "רובע יזרעאל, עפולה" — השכונה קודמת, היא מה שמזהה את המיקום בעין. */
export function placeLine(row: PropertyFacts): string {
  return [row.neighborhood, row.street, row.city].filter(Boolean).join(", ");
}

/** "למכירה בעפולה: דירה" - השורה הראשונה בכל פוסט: ברשת רואים רק את ההתחלה, עד "עוד". */
export function dealHeadline(row: PropertyFacts): string {
  const city = String(row.city ?? "").trim();
  return `${row.deal_type === "rent" ? "להשכרה" : "למכירה"}${city ? ` ב${city}` : ""}: ${row.property_type || "נכס"}`;
}

/** המיקום למודל, עם תווית לכל חלק. ב-placeLine אין, והמודל כתב "בשכונת קינמון" על רחוב (42 מודעות, 30.12.2026). */
function labeledPlace(row: PropertyFacts): string[] {
  return [
    row.city ? `עיר: ${row.city}` : "",
    row.neighborhood ? `שכונה: ${row.neighborhood}` : "",
    row.street ? `רחוב (לא שכונה): ${row.street}` : "",
  ].filter(Boolean);
}

/** ‏קודי המאפיינים בעברית — אותו אוצר של FEATURE_LABELS ב-assets/property.js.
 *
 *  עד 30.9.2026 המודל קיבל את הקודים עצמם (‏"mamad, balcony, elevator"),
 *  התעלם מהם, ונשאר עם החדרים, הקומה והמחיר בלבד - כלומר כתב פוסט שחוזר
 *  על שורות העובדות שמתחתיו. קוד שאין לו תווית (‏exclusive, price_dropped
 *  וכו') אינו תכונה של הנכס עצמו, ולכן אינו נכנס. */
export const FEATURE_LABELS: Record<string, string> = {
  moshav_kibbutz_only: "במושב/קיבוץ",
  parking: "חניה", elevator: "מעלית", balcony: "מרפסת", sun_balcony: "מרפסת שמש", ac: "מיזוג",
  bars: "סורגים", accessible: "גישה לנכים", renovated_feature: "משופצת", furnished: "מרוהטת",
  mamad: "ממ״ד", building_shelter: "מקלט בבניין", mamak: "ממ״ק", storage: "מחסן",
  high_ceiling: "תקרה גבוהה", cameras: "מצלמות", kitchenette: "מטבחון", alarm: "אזעקה",
  meeting_room: "חדר ישיבות", loading_ramp: "רמפת העמסה", comms: "תקשורת", cold_room: "חדר קירור",
  ev_charger: "עמדת טעינה לרכב חשמלי",
};

export function featureNames(features: unknown): string[] {
  if (!Array.isArray(features)) return [];
  return features.map((f) => FEATURE_LABELS[String(f)]).filter(Boolean);
}

/** כל מה שידוע על הנכס, בטקסט אחד — הקלט של Claude ושל בונה הפוסט. */
export function factsText(row: PropertyFacts): string {
  const dealType = row.deal_type === "rent" ? "להשכרה" : "למכירה";
  // מידע תכנוני נכנס רק לקרקע/מגרש: על דירה הוא לא קיים ממילא, ועל נכס
  // מסחרי הוא לא מה שמוכר אותו.
  const planning = [
    row.land_zoning ? `ייעוד קרקע: ${row.land_zoning}` : null,
    row.land_building_rights_pct ? `אחוזי בנייה: ${row.land_building_rights_pct}%` : null,
    row.land_max_units ? `יחידות דיור מותרות: ${row.land_max_units}` : null,
    row.land_max_floors ? `קומות מותרות: ${row.land_max_floors}` : null,
    row.land_planning_notes ? `הערה תכנונית: ${row.land_planning_notes}` : null,
  ].filter(Boolean);

  return [
    row.title ? `כותרת המודעה: ${row.title}` : null,
    `סוג עסקה: ${dealType}`,
    row.property_type ? `סוג נכס: ${row.property_type}` : null,
    row.category === "commercial" ? "מדובר בנכס מסחרי" : null,
    ...labeledPlace(row),
    specLine(row) ? `נתונים: ${specLine(row)}` : null,
    row.built_size_sqm ? `שטח בנוי: ${Math.round(row.built_size_sqm)} מ״ר` : null,
    priceLine(row) ? `מחיר: ${priceLine(row)}` : null,
    row.condition ? `מצב הנכס: ${row.condition}` : null,
    row.project_status ? `סטטוס הפרויקט: ${row.project_status}` : null,
    featureNames(row.features).length ? `מאפיינים: ${featureNames(row.features).join(", ")}` : null,
    row.furniture_details ? `ריהוט: ${row.furniture_details}` : null,
    row.move_in_date ? `כניסה: ${row.move_in_date}` : null,
    ...planning,
    row.description ? `תיאור המודעה כפי שנכתב על ידי הסוכן/ת: ${row.description}` : null,
    row.agent_name ? `סוכן/ת: ${row.agent_name}` : null,
    row.agency_name ? `משרד: ${row.agency_name}` : null,
  ].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------------------
// הפרומפט
//
// המגבלה החשובה בו היא "רק מה שכתוב": מודל שממציא "קרוב לפארק" על נכס שלא
// נאמר עליו דבר יוצר מודעה שקרית, וזו חשיפה משפטית של הפלטפורמה — לא רק טקסט
// פחות טוב.
// ---------------------------------------------------------------------------

// החוקים המוחלטים יושבים בקבוע משלהם כי גם המודעה הממומנת לנכס
// (‏ads-admin/copy.ts) נכתבת לפיהם — אותן עובדות, אותם איסורים, ולא פרומפט
// שני שמתפצל מהראשון בשקט (docs/marketing-console.md).
export const PROPERTY_COPY_RULES = `1. מותר להשתמש אך ורק בעובדות שמופיעות בנתוני הנכס. אסור להמציא מרחק ממוסדות,
   נוף, שכנים, פוטנציאל השבחה, תשואה, או כל פרט שלא נמסר.
2. אין הבטחות תשואה, אין "השקעה בטוחה", אין הצהרות על מגמות מחירים.
3. אין אזכור של מוצא, דת, לאום או הרכב משפחתי - לא ישיר ולא ברמז.
4. לא לכתוב טלפונים, אימיילים או קישורים. המערכת מוסיפה אותם בעצמה.
5. אין לכתוב שם של בעל/ת הנכס, מוכר/ת, שוכר/ת או דייר/ת - גם לא כשהשם
   מופיע בתיאור שהסוכן/ת כתב/ה. השמות היחידים שמותר לכתוב הם שם הסוכן/ת
   ושם המשרד.
6. עברית תקנית, גוף שלישי, ללא סימני קריאה כפולים וללא מילים כמו "מדהים",
   "חלומי", "הזדמנות שלא תחזור".
7. כשהנתונים דלים - לכתוב קצר. טקסט קצר ומדויק עדיף על טקסט ארוך ומנופח.
8. אין להשתמש במקף ארוך (\u2014 או \u2013). כשצריך מקף, לכתוב מקף רגיל: -.
9. סלון: רק אם יש מספר במ"ר בנתונים. בלי מספר, אסור לטעון לגודל הסלון: לא "סלון גדול", "סלון מרווח", "סלון ענק", "סלון עצום" ולא "סלון רחב ידיים", גם עם ו/ב/ל/מ/ש/כ/ה, גם "הסלון הוא מרווח", גם "סלון-מרווח", גם "סלון מואר, גדול", גם "סלון אירוח מרווח", גם "סלון ומטבח מרווחים" וגם ברבים. "מרווחת", "מרווחים" ו"משרד מרווח" מותרים. בנכס מסחרי אין איסור על סלון. לא חותכים מילה ממשפט, ואת הטקסט שהסוכן/ת כתב/ה לא משנים.`;

export const SYSTEM_PROMPT = `את/ה קופירייטר/ית נדל"ן ישראלי/ת שכותב/ת עבור לוח הנכסים שוק נדל"ן.

חוקים מוחלטים:
${PROPERTY_COPY_RULES}

פלט: JSON תקין בלבד, בלי טקסט לפניו או אחריו, במבנה:
{"marketing_description": "...", "post_text": "..."}

marketing_description - 50 עד 90 מילים, פסקה אחת רציפה, מתארת את הנכס
ומסתיימת בהזמנה לצפייה. לא רשימת נתונים: לספר מה מקבלים בנכס הזה - מה
המאפיינים והמיקום נותנים ביום-יום (למשל ממ״ד ומעלית = שקט ונוחות, מרפסת =
מקום לשבת בחוץ) - ולשלב את המספרים בתוך המשפטים.

post_text - פוסט לפייסבוק ולאינסטגרם, 35 עד 60 מילים בשניים-שלושה משפטים,
בטון חם ואנושי שפונה לקורא/ת - טקסט שמספר על בית, לא שורת נתונים.
**מעל הפוסט המערכת מוסיפה שורה עם סוג העסקה, העיר וסוג הנכס, ומתחתיו שורות עם המיקום, מספר החדרים, השטח,
הקומה והמחיר - ולכן אסור לחזור עליהם כרשימה ואסור לכתוב אותם כמספרים.**
מותר להזכיר את השכונה או העיר בתוך משפט. הפוסט הוא הסיבה לעצור ולהסתכל:
משפט פותח שמושך את העין, ואחריו מה שמייחד את הנכס ומה הוא נותן ביום-יום
(מאפיינים, מצב, ריהוט, מועד כניסה, מה שהסוכן/ת כתב/ה). כשהנתונים דלים -
לכתוב פחות, מתוך מה שכן ידוע (סוג הנכס, השכונה, סוג העסקה), ולא להמציא.
שתיים עד שלוש אימוג'י לכל היותר, ובסוף שורה נפרדת עם 3 עד 5 האשטגים
בעברית (לדוגמה: #נדלן #עפולה #דירהלמכירה). בלי קישור ובלי טלפון.`;

// ---------------------------------------------------------------------------
// הקריאה
//
// מחזירה null כשאין מפתח — ולא זורקת. הקוראים מבחינים בין "לא מוגדר" (מצב
// התקנה, שצריך לומר אותו במפורש) לבין "נכשל" (שצריך לנסות שוב).
// ---------------------------------------------------------------------------

/** מפתח שקיים אבל Anthropic דוחה אותו — תקלת התקנה, בדיוק כמו מפתח חסר.
 *
 *  ההבחנה הזו אינה קוסמטית. מפתח שפג או הודבק חסר תו נכשל בכל קריאה, ובלי
 *  הסיווג הנפרד הוא נראה כמו כישלון כתיבה: הסוכן/ת מקבל/ת "נסו שוב" על משהו
 *  שלא יעבוד גם בניסיון המאה, והתור שורף ארבעה ניסיונות לכל נכס ומסמן אותו
 *  ‏failed — כך שגם אחרי החלפת המפתח הנכסים לא חוזרים לבד. */
export class MarketingCopyAuthError extends Error {
  constructor(detail: string) {
    super(`ANTHROPIC_API_KEY נדחה על ידי Anthropic: ${detail}`);
    this.name = "MarketingCopyAuthError";
  }
}

/** מקף ארוך יוצא מכל טקסט שמתפרסם - גם מזה שהמודל כתב.
 *
 *  **למה גם כאן וגם בפרומפט.** סעיף 8 בפרומפט מבקש מקף רגיל, ורוב הזמן
 *  זה עובד - אבל מקף ארוך הוא מה שמודל שפה מייצר כברירת מחדל בעברית
 *  ובאנגלית, והוא חוזר בדיוק כשהניסוח נעשה יפה יותר. הנחיה היא בקשה;
 *  זה מה שהופך אותה לערובה.
 *
 *  והטעות כאן שקטה במיוחד: התיאור נכתב פעם אחת, נשמר במסד, ומשם הוא
 *  זורם למודעה ולפוסט בפייסבוק. אף אחד לא קורא אותו לפני שהוא באוויר,
 *  ואין בדיקת CI שתתפוס טקסט שנוצר בזמן ריצה. */
export function noLongDash(s: string): string {
  return s.replace(/[\u2014\u2013\u2015]/g, "-");
}

const COPY_SCHEMA = {
  type: "object",
  properties: {
    marketing_description: { type: "string" },
    post_text: { type: "string" },
  },
  required: ["marketing_description", "post_text"],
  additionalProperties: false,
};

export async function generateMarketingCopy(
  row: PropertyFacts,
  opts: { apiKey: string; model: string },
): Promise<MarketingCopy | null> {
  if (!opts.apiKey) return null;
  // ‏8000 טוקנים: החשיבה של המודל נספרת בתקציב, ובלי זה תיאור עשיר נחתך.
  let copy = await requestMarketingCopy(row, opts, "");
  const commercial = row.category === "commercial";
  const noSqm = row.living_room_sqm === null || row.living_room_sqm === undefined || row.living_room_sqm === "";
  const claimsSize = (c: MarketingCopy) =>
    mentionsLivingSizeClaim(c.description) || mentionsLivingSizeClaim(c.post);
  // רק "סלון גדול" / "סלון מרווח" בטקסט שנוצר, ורק כשאין מספר. נכס מסחרי לא נבדק.
  if (!commercial && noSqm && claimsSize(copy)) {
    copy = await requestMarketingCopy(
      row,
      opts,
      "\n\nאין נתון על גודל הסלון. כתוב מחדש בלי טענה על גודל הסלון (סלון גדול, מרווח, ענק, רחב ידיים, גם ברבים וגם אחרי תואר אחר). מילים כמו מרווחת ומרווחים במקום אחר נשארות. לא לחתוך מילה.",
    );
    if (claimsSize(copy)) {
      throw new LivingSizeClaimError();
    }
  }
  return copy;
}

async function requestMarketingCopy(
  row: PropertyFacts,
  opts: { apiKey: string; model: string },
  extra: string,
): Promise<MarketingCopy> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": opts.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      output_config: { format: { type: "json_schema", schema: COPY_SCHEMA } },
      messages: [{ role: "user", content: `נתוני הנכס:\n${factsText(row)}${extra}` }],
    }),
  });
  if (res.status === 401 || res.status === 403) {
    throw new MarketingCopyAuthError((await res.text()).slice(0, 200));
  }
  if (!res.ok) {
    throw new Error(`anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = await res.json();
  logAiUsage(anthropicRow("marketing_copy", data?.model || opts.model, data?.usage));
  const text = (data?.content ?? [])
    // deno-lint-ignore no-explicit-any
    .filter((b: any) => b?.type === "text")
    // deno-lint-ignore no-explicit-any
    .map((b: any) => b.text)
    .join("")
    .trim();
  const raw = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  // deno-lint-ignore no-explicit-any
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error(`תשובת Claude אינה JSON (stop_reason=${data?.stop_reason}): ${raw.slice(0, 200)}`);
    parsed = JSON.parse(m[0]);
  }
  return finishCopy(parsed);
}

function finishCopy(parsed: { marketing_description?: unknown; post_text?: unknown }): MarketingCopy {
  const description = noLongDash(String(parsed?.marketing_description ?? "").trim());
  const post = noLongDash(String(parsed?.post_text ?? "").trim());
  if (!description) throw new Error("Claude החזיר תיאור ריק");
  return { description, post: post || description };
}
