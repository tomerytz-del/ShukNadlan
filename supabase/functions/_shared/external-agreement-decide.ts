// ============================================================================
// _shared/external-agreement-decide.ts - ההחלטה על מסמך בלעדיות חיצוני (פונקציות טהורות)
//
// בלי ייבואים ובלי Deno, כדי שהבדיקה (scripts/external_agreement_test.ts) תרוץ ב-node.
// המודל מדווח (external-agreement.ts), וכאן מחליטים. docs/external-exclusivity.md.
// ============================================================================

/** אישור אוטומטי: עד 6 חודשים (ובמסד, עם יום סובלנות). החלטת תומר, 6.12.2026 */
export const AUTO_MAX_MONTHS = 6;
/** ביטחון מינימלי של המודל באישור אוטומטי */
export const AUTO_MIN_CONFIDENCE = 0.8;
/** בלעדיות שמתחילה בעתיד: עד כמה ימים קדימה עדיין "תקין" לאישור אוטומטי */
export const AUTO_MAX_FUTURE_START_DAYS = 30;

export type Reading = {
  is_exclusivity_agreement: boolean;
  deal: "sell" | "rent" | "unknown";
  start_date: string | null;
  end_date: string | null;
  address_text: string | null;
  signatures_visible: number;
  owner_signed: boolean;
  broker_signed: boolean;
  tampering_signs: boolean;
  legible: boolean;
  confidence: number;
  notes: string | null;
};

export type PropertyFacts = { city: string | null; street: string | null; house_number: string | null; deal_type: string | null };

export const REASON_TEXT: Record<string, string> = {
  not_exclusivity: "המסמך אינו נראה כהסכם בלעדיות",
  illegible: "המסמך אינו קריא מספיק",
  low_confidence: "הקריאה אינה בטוחה מספיק",
  tampering: "יש סימנים לעריכה במסמך",
  no_dates: "חסר תאריך התחלה או סיום",
  expired: "תקופת הבלעדיות כבר נגמרה",
  bad_range: "תאריכי ההתחלה והסיום אינם הגיוניים",
  too_long: "הבלעדיות ארוכה מ-6 חודשים",
  starts_far_ahead: "הבלעדיות מתחילה רחוק בעתיד",
  not_signed_by_owner: "לא נראית חתימה של הבעלים",
  not_signed_by_broker: "לא נראית חתימה או חותמת של המתווך/ת",
  deal_mismatch: "סוג העסקה במסמך (מכירה/השכרה) שונה מהנכס",
  address_mismatch: "הכתובת במסמך אינה תואמת לנכס",
  read_failed: "הקריאה האוטומטית נכשלה",
  conflict_exclusivity: "יש על הנכס בלעדיות חיה של סוכן/ת אחר/ת",
  conflict_listing: "יש מודעה פעילה של משרד אחר על אותו נכס",
  address_incomplete: "בכתובת הנכס חסר רחוב או מספר בית",
  too_long_for_auto: "הבלעדיות ארוכה מ-6 חודשים",
  no_start_date: "חסר תאריך התחלה",
  approve_failed: "האישור האוטומטי נכשל",
};

const norm = (s: string | null | undefined) => String(s || "").replace(/[֑-ׇ"'׳״.,\-()]/g, " ").replace(/\s+/g, " ").trim();

/** הכתובת במסמך תואמת: שם הרחוב (כל מילה) ומספר הבית מופיעים בה. עיר לבדה אינה מספיקה. */
export function addressMatches(text: string | null, p: PropertyFacts): boolean {
  const t = norm(text);
  if (!t) return false;
  const words = norm(p.street).split(" ").filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !["רחוב", "רח"].includes(w));
  if (!words.length) return false;
  // העיר חייבת להופיע: רחוב ומספר בית זהים קיימים בהרבה ערים
  const cityWords = norm(p.city).split(" ").filter((w) => w.length >= 2);
  if (cityWords.length && !cityWords.every((w) => t.includes(w))) return false;
  if (!words.every((w) => t.includes(w))) return false;
  const houseRaw = norm(p.house_number);
  const house = houseRaw.replace(/\D/g, "");
  if (house) {
    // סיומת אות (12א) היא בניין אחר מ-12: הסיומת חייבת להיות זהה, ובנכס בלי סיומת אסור שהמסמך יוסיף אחת
    const suffix = (houseRaw.match(/\d\s*\/?\s*([א-תa-z])(?![א-תa-z])/i) || [])[1] || "";
    const re = suffix
      ? new RegExp(`(^|[^\\d])${house}\\s?/?\\s?${suffix}(?![א-תa-z])`, "i")
      : new RegExp(`(^|[^\\d])${house}(?![\\d]|\\s?/?\\s?[א-תa-z](?![א-תa-z]))`, "i");
    if (!re.test(t)) return false;
  }
  return true;
}

const dayMs = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** הוספת חודשים בלוח, כמו interval '6 months' במסד (יום בחודש נחתך לסוף החודש) */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return ymd(target);
}

export type Decision = { auto: boolean; reasons: string[]; from: string | null; until: string | null };

export function decideUpload(r: Reading, p: PropertyFacts, today: string): Decision {
  const reasons: string[] = [];
  if (!r.is_exclusivity_agreement) reasons.push("not_exclusivity");
  if (!r.legible) reasons.push("illegible");
  if (r.confidence < AUTO_MIN_CONFIDENCE) reasons.push("low_confidence");
  if (r.tampering_signs) reasons.push("tampering");
  if (!r.owner_signed) reasons.push("not_signed_by_owner");
  if (!r.broker_signed) reasons.push("not_signed_by_broker");
  const want = p.deal_type === "rent" ? "rent" : "sell";
  if (r.deal !== "unknown" && r.deal !== want) reasons.push("deal_mismatch");
  if (!addressMatches(r.address_text, p)) reasons.push("address_mismatch");

  const { start_date: from, end_date: until } = r;
  if (!from || !until) {
    reasons.push("no_dates");
  } else if (from > until) {
    reasons.push("bad_range");
  } else {
    if (until < today) reasons.push("expired");
    // יום סובלנות כמו במסד: "6 חודשים" נכתב לעתים עד היום שלפני
    const limit = ymd(new Date(Date.parse(addMonths(from, AUTO_MAX_MONTHS)) + dayMs));
    if (until > limit) reasons.push("too_long");
    if (Date.parse(from) > Date.parse(today) + AUTO_MAX_FUTURE_START_DAYS * dayMs) reasons.push("starts_far_ahead");
  }
  return { auto: reasons.length === 0, reasons, from, until };
}

/** כיתוב של קובץ שנשלח בוואטסאפ שאומר שזה הסכם בלעדיות (אחרת הקובץ מטופל כמו כל מסמך או תמונה) */
export const isExclusivityCaption = (caption: string | null | undefined) => /בלעדי/.test(String(caption || ""));

/**
 * קובץ שנשלח בלי כיתוב, והטקסט שלו נראה כהסכם בלעדיות: "בלעדיות" יחד עם תיווך/מתווך/ת ועם "הסכם" או "הזמנה".
 * משמש רק להציע לרשום אותו (הסוכן/ת מאשר/ת), ולא כדי להחליט במקומו/ה. דורש את שלוש המילים כדי שמסמך
 * שמזכיר בלעדיות בדרך אגב (חוזה שכירות, פרוספקט) לא יישמר בדלי הפרטי.
 */
export const looksLikeExclusivityAgreement = (text: string | null | undefined) => {
  const t = String(text || "");
  return /בלעדי/.test(t) && /תיווך|מתווך/.test(t) && /הסכם|הזמנ/.test(t);
};
