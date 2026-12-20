// ============================================================================
// מיקום (Pin) שסוכן/ת שולח/ת בוואטסאפ → גוש/חלקה, כתובת קרובה ועיר
//
// ## למה
//
// סוכן/ת שלח/ה נקודה על המפה וביקש/ה עסקאות או דוח שווי, וגבריאלה ענתה
// שהדוח עובד רק לפי כתובת או גוש וחלקה. הכלים כבר יודעים לעבוד עם נקודה
// (‏market_deals_lookup ברדיוס, ‏cma_report_address עם גוש/חלקה או כתובת),
// וחסר רק התרגום.
//
// ## איך
//
// ‏handleMessage (‏index.ts) קורא כאן ל-`resolveLocationPoint` **לפני הרצף**,
// והתוצאה נכנסת לטקסט התור כבלוק `[מיקום שנשלח בוואטסאפ]` - כמו הקטלוג
// והמסמכים. ההיסטוריה היא טקסט בלבד, ולכן הבלוק הוא גם מה שמאפשר לסוכן/ת
// לכתוב "תני עסקאות" בהודעה הבאה.
//
// ## לא מנחשים
//
// ‏`location_point_candidates` במסד מחזירה **מועמדים**, וההכרעה כאן, טהורה:
//
//   - גוש/חלקה: בשכבת החלקות הפתוחה יש נקודה לחלקה ולא צורה
//     (‏docs/parcels-open.md), ולכן "החלקה שמרכזה הקרוב". מקבלים אותה רק
//     כשהיא קרובה (‏PARCEL_MAX_M) **וברורה** - השנייה רחוקה ממנה לפחות
//     ב-PARCEL_MARGIN_M. אחרת אין גוש/חלקה.
//   - כתובת: עסקה עם פין עד ADDRESS_MAX_M מהנקודה, עם אותו תנאי פער.
//   - עיר: של העסקה הקרובה עד CITY_MAX_M, ואחריה היישוב של חלקה שהתקבלה.
//     בלי אף אחד מהם - אין עיר, ולעולם לא עיר הסוכן/ת כברירת מחדל.
//
// כשל במסד או בזמן (‏LOOKUP_TIMEOUT_MS) הוא `unavailable`, לא זריקה: התור
// ממשיך, וגבריאלה אומרת שלא הצליחה לבדוק ומבקשת כתובת.
// ============================================================================

export const PARCEL_MAX_M = 35;
export const PARCEL_MARGIN_M = 12;
export const ADDRESS_MAX_M = 40;
export const ADDRESS_MARGIN_M = 10;
export const CITY_MAX_M = 800;
export const LOOKUP_TIMEOUT_MS = 4000;

export const LOCATION_OPEN = "[מיקום שנשלח בוואטסאפ]";
export const LOCATION_CLOSE = "[סוף המיקום]";

export type WaLocation = { lat: number; lng: number; name: string | null; address: string | null };

export type ParcelCandidate = {
  gush: number | string;
  helka: number | string;
  gush_suffix?: number | null;
  locality_name?: string | null;
  legal_area?: number | string | null;
  distance_m: number;
};
export type AddressCandidate = { city: string; street: string; house_number?: string | null; distance_m: number };
export type Candidates = {
  error?: string;
  parcels?: ParcelCandidate[];
  addresses?: AddressCandidate[];
  city?: string | null;
  city_distance_m?: number | null;
};

export type LocationResolution = {
  status: "resolved" | "city_only" | "unresolved" | "out_of_range" | "unavailable";
  lat: number;
  lng: number;
  parcel: { gush: string; helka: string; distance_m: number; locality: string | null } | null;
  address: { city: string; street: string; house_number: string | null; distance_m: number } | null;
  city: string | null;
};

/** ‏Israel bounding box - אותה תיבה של המסד. */
export function inIsrael(lat: number, lng: number): boolean {
  return lat >= 29.3 && lat <= 33.5 && lng >= 34.1 && lng <= 36.0;
}

/** טקסט מ-Meta (שם מקום, כתובת שהאפליקציה מילאה) נכתב בידי אחרים: בלי
 *  סוגריים מרובעים שיזייפו את סוף הבלוק, בשורה אחת, ועד 120 תווים. */
export function cleanPlaceText(v: unknown): string | null {
  const s = String(v ?? "")
    .replace(/\[/g, "(").replace(/\]/g, ")")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  return Array.from(s).slice(0, 120).join("");
}

/** הודעת location של Meta → נקודה. מחזירה null על נקודה חסרה או לא מספרית. */
export function parseWaLocation(raw: unknown): WaLocation | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? NaN : Number(v));
  const lat = num(r.latitude);
  const lng = num(r.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, name: cleanPlaceText(r.name), address: cleanPlaceText(r.address) };
}

/** שורת היומן (‏whatsapp_messages.body) להודעת מיקום. */
export function locationLogLine(raw: unknown): string | null {
  const loc = parseWaLocation(raw);
  if (!loc) return null;
  const label = [loc.name, loc.address].filter(Boolean).join(", ");
  return `[מיקום] ${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}${label ? ` (${label})` : ""}`;
}

/** מקבלת את הראשון רק כשהוא קרוב ורחוק מהשני לפחות במרווח. */
function clearNearest<T extends { distance_m: number }>(list: T[] | undefined, max: number, margin: number): T | null {
  const sorted = (list || [])
    .filter((c) => Number.isFinite(Number(c?.distance_m)))
    .sort((a, b) => Number(a.distance_m) - Number(b.distance_m));
  const first = sorted[0];
  if (!first || Number(first.distance_m) > max) return null;
  const second = sorted[1];
  if (second && Number(second.distance_m) - Number(first.distance_m) < margin) return null;
  return first;
}

/** ההכרעה, בלי מסד. */
export function decideLocation(lat: number, lng: number, cand: Candidates | null): LocationResolution {
  const base = { lat, lng, parcel: null, address: null, city: null };
  if (!inIsrael(lat, lng) || cand?.error === "out_of_range") return { status: "out_of_range", ...base };
  if (!cand || cand.error) return { status: "unavailable", ...base };

  const p = clearNearest(cand.parcels, PARCEL_MAX_M, PARCEL_MARGIN_M);
  const gush = p ? String(p.gush ?? "").replace(/\D/g, "") : "";
  const helka = p ? String(p.helka ?? "").replace(/\D/g, "") : "";
  // גוש עם סיומת הוא גוש אחר, והכלים אינם מקבלים סיומת - לא מציגים אותו כאילו בלעדיה
  const parcel = p && gush && helka && !Number(p.gush_suffix || 0)
    ? { gush, helka, distance_m: Math.round(Number(p.distance_m)), locality: String(p.locality_name || "").trim() || null }
    : null;

  const a = clearNearest(cand.addresses, ADDRESS_MAX_M, ADDRESS_MARGIN_M);
  const address = a && String(a.city || "").trim() && String(a.street || "").trim()
    ? {
      city: String(a.city).trim(),
      street: String(a.street).trim(),
      house_number: String(a.house_number ?? "").trim() || null,
      distance_m: Math.round(Number(a.distance_m)),
    }
    : null;

  const nearCity = String(cand.city || "").trim() && Number(cand.city_distance_m) <= CITY_MAX_M
    ? String(cand.city).trim()
    : null;
  const city = address?.city || nearCity || parcel?.locality || null;

  const status = parcel || address ? "resolved" : city ? "city_only" : "unresolved";
  return { status, lat, lng, parcel, address, city };
}

// deno-lint-ignore no-explicit-any
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };

/** קוראת למסד ומכריעה. לעולם לא זורקת. */
export async function resolveLocationPoint(
  supabase: Rpc,
  loc: { lat: number; lng: number },
  timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<LocationResolution> {
  if (!inIsrael(loc.lat, loc.lng)) return decideLocation(loc.lat, loc.lng, null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = Promise.resolve(supabase.rpc("location_point_candidates", { p_lat: loc.lat, p_lng: loc.lng }));
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const res = await Promise.race([call, timeout]);
    if (!res) {
      console.warn("location_point_candidates timeout");
      return decideLocation(loc.lat, loc.lng, null);
    }
    if (res.error) {
      console.warn("location_point_candidates failed", res.error?.message || res.error);
      return decideLocation(loc.lat, loc.lng, null);
    }
    return decideLocation(loc.lat, loc.lng, (res.data || null) as Candidates | null);
  } catch (err) {
    console.warn("location_point_candidates threw", err);
    return decideLocation(loc.lat, loc.lng, null);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** תווית הכתובת: "הרצל 20, עפולה". */
export function addressLabel(a: { street: string; house_number: string | null; city: string }): string {
  return `${a.street}${a.house_number ? ` ${a.house_number}` : ""}, ${a.city}`;
}

/** הבלוק שנכנס לטקסט התור. ההנחיות כאן ולא ב-SYSTEM_STATIC (מטמון). */
export function locationBlock(loc: WaLocation, r: LocationResolution): string {
  const lines = [LOCATION_OPEN, `נקודה: lat ${r.lat.toFixed(6)}, lng ${r.lng.toFixed(6)}`];
  if (loc.name) lines.push(`שם המקום כפי שוואטסאפ שלח (לא נבדק): ${loc.name}`);
  if (loc.address) lines.push(`כתובת כפי שוואטסאפ שלח (לא נבדקה): ${loc.address}`);

  if (r.parcel) {
    lines.push(
      `גוש ${r.parcel.gush} חלקה ${r.parcel.helka} - החלקה שמרכזה הקרוב ביותר לנקודה (${r.parcel.distance_m} מ'), ` +
        "משכבת החלקות של מפ\"י.",
    );
  }
  if (r.address) {
    lines.push(
      `כתובת קרובה: ${addressLabel(r.address)} (כ-${r.address.distance_m} מ' מהנקודה, לפי עסקאות רשות המיסים).`,
    );
  }
  if (r.city) lines.push(`עיר: ${r.city}`);

  const tell =
    "אמרי לסוכן/ת בקצרה, במשפט אחד, לאן המיקום תורגם (גוש/חלקה ו/או כתובת, כפי שכתוב כאן), ושזה לפי הנקודה.";
  const dealsHow =
    `עסקאות סביב הנקודה = market_deals_lookup עם city "${r.city ?? ""}", lat ${r.lat.toFixed(6)}, lng ${r.lng.toFixed(6)} ` +
    "(בלי street ובלי gush), והמרחקים בתוצאה הם מהנקודה.";

  if (r.status === "resolved") {
    const cmaBy = r.parcel
      ? `cma_report_address עם gush ${r.parcel.gush} ו-helka ${r.parcel.helka}`
      : `cma_report_address עם city, street ו-house_number של הכתובת הקרובה`;
    lines.push(
      "הנחיה: " + tell + " " + (r.city ? dealsHow + " " : "") +
        `דוח שווי / CMA = ${cmaBy}, ועם lat ו-lng של הנקודה. ` +
        "אם הסוכן/ת לא ביקש/ה עדיין עסקאות או שווי - שאלי מה לבדוק על המיקום, בשורה אחת. " +
        "אל תוסיפי שכונה או פרט שלא כתוב כאן.",
    );
  } else if (r.status === "city_only") {
    lines.push(
      `הנחיה: לא הצלחתי לתרגם את הנקודה לגוש/חלקה או לכתובת בוודאות. ידוע רק שהיא ב${r.city}. ` +
        dealsHow + " " +
        "לדוח שווי אמרי זאת במשפט אחד ובקשי כתובת (רחוב ומספר) או גוש וחלקה. אל תנחשי כתובת, רחוב או שכונה.",
    );
  } else if (r.status === "out_of_range") {
    lines.push("הנחיה: הנקודה מחוץ לישראל. אמרי זאת בקצרה ובקשי כתובת או גוש וחלקה.");
  } else if (r.status === "unavailable") {
    lines.push(
      "הנחיה: בדיקת המיקום לא הצליחה כרגע. אמרי זאת בקצרה ובקשי כתובת (עיר, רחוב ומספר) או גוש וחלקה. " +
        "אל תנחשי עיר, שכונה או כתובת.",
    );
  } else {
    lines.push(
      "הנחיה: לא הצלחתי לתרגם את הנקודה לגוש/חלקה, לכתובת או לעיר בוודאות. אמרי זאת בקצרה ובקשי כתובת " +
        "(עיר, רחוב ומספר) או גוש וחלקה. אל תנחשי עיר, שכונה או כתובת, ואל תשתמשי בעיר של הסוכן/ת.",
    );
  }
  lines.push(LOCATION_CLOSE);
  return lines.join("\n");
}

/** נקודה תקינה לכלים (lat/lng בתוצאת המודל). */
export function toolPoint(input: Record<string, unknown>): { lat: number; lng: number } | null {
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (input.lat === undefined || input.lng === undefined || input.lat === null || input.lng === null) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inIsrael(lat, lng)) return null;
  return { lat, lng };
}
