// ============================================================================
// "דף מידע תכנוני" שנשלח לגבריאלה כקובץ PDF
//
// הסוכן/ת מפיק/ה את הדף באתר הוועדה ושולח/ת אותו בוואטסאפ. כאן הוא נקרא באותה
// ליבה של הדף /plan (‏_shared/planning-sheet-core.js, עותק זהה של assets), נשמר
// לסוכן/ת ולחלקה (‏planning_sheet_agent_put), והתשובה היא **רק** הכפתור
// "📄 מידע תכנוני" לדף הבדיקה - שם הזכויות מוצגות. לא טקסט עם אחוזים, קומות או
// קווי בניין (תומר, 22.10.2026; הסקיל planning-page).
//
// קובץ שאינו דף מידע, או כל כשל בדרך - ‏null, והקובץ ממשיך למסלול הרגיל של
// מסמכים (‏media-intake.ts). הענף הזה אינו יכול להפיל קליטה של מסמך אחר.
//
// הקובץ עצמו אינו נשמר, רק השדות; ‏cleanSheet זורק טקסט שיש בו טלפון.
// כרגע עפולה בלבד: זה המבנה היחיד שהליבה מזהה. ‏docs/govmap.md.
// ============================================================================
import "../_shared/planning-sheet-core.js";
import { cleanSheet } from "../_shared/planning-sheet-clean.ts";
import { PLANNING_BUTTON_LABEL, planningLinkUrl } from "./planning-button.ts";

// deno-lint-ignore no-explicit-any
const PS = (globalThis as any).PlanningSheet;

/* ה-webhook לא פתח PDF בעצמו עד כאן, ופענוח ב-pdf.js הוא עבודת CPU וזיכרון בתוך
   הפונקציה: חריגה ממגבלות Edge עוצרת אותה בלי ש-try/catch יתפוס, והסוכן/ת נשאר/ת
   בלי תשובה על המסמך. לכן הבדיקה רצה רק על קובץ קטן - דף מידע של עפולה שוקל כחצי
   מגה (‏0.52 ו-0.56MB בשני הדפים שנבדקו) - וקובץ גדול יותר הולך ישר למסלול הרגיל,
   כמו לפני הענף הזה. דף גדול מזה עדיין אפשר להעלות ב-/plan וב-CRM, שם הדפדפן קורא. */
export const MAX_INTAKE_BYTES = 2 * 1024 * 1024;
const READ_TIMEOUT_MS = 8000;
const SHEET_KEPT_BODY = "לחלקה כבר שמור דף מידע עדכני יותר, ולכן הוא נשאר. לצפייה בזכויות הבנייה ובמידע התכנוני:";
const SHEET_BUTTON_BODY = "דף המידע נקלט. לצפייה בזכויות הבנייה ובמידע התכנוני של החלקה:";

export type SheetOutcome =
  | { kind: "cta"; body: string; label: string; url: string }
  | { kind: "text"; text: string };

/**
 * איזו חלקה מהדף. דף של חלקה אחת - היא. מגרש של כמה חלקות - זו שנכתבה בכיתוב
 * אחרי המילה "חלקה", או כיתוב שכולו מספר. מספר אחר בכיתוב (מספר בית, תאריך)
 * אינו נבחר: לא מנחשים חלקה, כי הדף נשמר לה.
 */
export function pickParcel(parcels: unknown, caption: string): number | null {
  const list = Array.isArray(parcels) ? parcels.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (list.length === 1) return list[0];
  const named = [...caption.matchAll(/חלק(?:ה|ת)\s*(?:מס(?:פר|')?\s*)?(\d{1,5})(?!\d)/g)].map((m) => Number(m[1]));
  const bare = /^\s*\d{1,5}\s*$/.test(caption) ? [Number(caption)] : [];
  const hits = new Set([...named, ...bare].filter((n) => list.includes(n)));
  return hits.size === 1 ? [...hits][0] : null;
}

/**
 * רחוב ומספר מהכתובת שבדף, לקישור לדף הבדיקה. הדף מחפש קודם לפי כתובת ורק
 * אחריה לפי גוש/חלקה - וחיפוש הגוש/חלקה של GovMap לא תמיד מוצא חלקה קיימת
 * (16712/155, ‏16.12.2026: "אופק 4" נמצא, "16712/155" לא). מגרש פינתי
 * ("הנשיא וייצמן 32, משה שרת 2") - הכתובת הראשונה; תוספת כמו "4 א+ 4" נזרקת.
 * בלי רחוב ומספר ברורים - null, והקישור לפי גוש/חלקה בלבד, כמו קודם.
 */
/* הליבה מזהה רק את המבנה של עפולה, ולכן העיר של כתובת מהדף היא עפולה. כמו
   PLANNING_CITY ב-_shared/afula-planning.ts, שלא מיובא כאן: הוא מושך תלות npm:,
   ו-planning_link_test.ts מריץ את הקובץ הזה ב-node (אין Deno בסשן). */
const SHEET_CITY = "עפולה";

export function sheetAddress(address: unknown): { street: string; house_number: string } | null {
  const first = String(address ?? "").split(",")[0].replace(/\s+/g, " ").trim();
  const m = first.match(/^(\D*[א-ת]\D*?)\s+(\d{1,4})(?!\d)/);
  if (!m) return null;
  const street = m[1].trim();
  return street.length >= 2 && street.length <= 120 ? { street, house_number: m[2] } : null;
}

/** הרשומה מה-PDF, או null: לא PDF קריא, ארוך מדי, או לא דף מידע תכנוני. */
// deno-lint-ignore no-explicit-any
async function sheetFromPdf(bytes: Uint8Array, deadline: number): Promise<any | null> {
  if (bytes.length > MAX_INTAKE_BYTES) return null;
  // ייבוא דינמי: ספרייה שלא נטענה אינה מפילה את ה-webhook, רק את הענף הזה
  const { getDocumentProxy } = await import("npm:unpdf@3.0.0");
  // עותק: pdf.js מעביר את המאגר ל-worker, והמסלול הרגיל עוד צריך את הבתים
  const doc = await getDocumentProxy(bytes.slice());
  try {
    if (doc.numPages > PS.MAX_PAGES) return null;
    const pages: unknown[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      // אחרי התקרה מפסיקים באמת, ולא ממשיכים לפענח ברקע בזמן שהמסלול הרגיל רץ
      if (Date.now() > deadline) return null;
      pages.push((await (await doc.getPage(p)).getTextContent()).items);
      // רוב הקבצים שנשלחים לגבריאלה אינם דף מידע: העמוד הראשון מכריע, ולא קוראים את השאר
      if (p === 1 && !PS.firstPageLooksLikeSheet(PS.textFromItems(pages))) return null;
    }
    const rec = PS.parse(PS.textFromItems(pages));
    return rec && rec.ok ? rec : null;
  } finally {
    // לפרוקסי של המסמך אין destroy; משחררים דרך משימת הטעינה (כמו בדפדפן)
    await doc.loadingTask.destroy().catch((e: unknown) => console.warn("planning sheet pdf release:", e));
  }
}

export async function planningSheetIntake(opts: {
  // deno-lint-ignore no-explicit-any
  supabase: any;
  agentId: string;
  bytes: Uint8Array;
  caption: string;
  siteBase: string;
}): Promise<SheetOutcome | null> {
  try {
    // קריאה שנתקעת אינה מעכבת את המסלול הרגיל של המסמך
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rec = await Promise.race([
      sheetFromPdf(opts.bytes, Date.now() + READ_TIMEOUT_MS),
      new Promise<null>((done) => { timer = setTimeout(() => done(null), READ_TIMEOUT_MS); }),
    ]).finally(() => clearTimeout(timer));
    const sheet = rec ? cleanSheet(rec) : null;
    if (!sheet || sheet.land.gush == null || !sheet.land.parcels.length) return null;

    const helka = pickParcel(sheet.land.parcels, opts.caption);
    if (helka == null) {
      return { kind: "text", text: "זיהיתי דף מידע תכנוני של מגרש שכולל כמה חלקות. כדי לצרף אותו לחלקה, " +
        "שלח/י את הקובץ שוב, ובכיתוב את מספר החלקה (למשל: חלקה 123)." };
    }
    const gush = String(sheet.land.gush), parcel = String(helka);
    // קובץ שהועבר יכול להיות ישן מהדף שכבר שמור (שהועלה ב-/plan או ב-CRM): לא דורסים
    // דף עדכני יותר. התאריכים בפורמט YYYY-MM-DD, ולכן השוואת טקסט מספיקה.
    const { data: stored } = await opts.supabase.rpc("planning_sheet_agent_get",
      { p_agent: opts.agentId, p_gush: gush, p_helka: parcel });
    const storedIssued = String(stored?.sheet?.issued || "");
    const keepStored = !!storedIssued && (!sheet.issued || storedIssued > sheet.issued);
    if (!keepStored) {
      const { data: put, error: putErr } = await opts.supabase.rpc("planning_sheet_agent_put",
        { p_agent: opts.agentId, p_gush: gush, p_helka: parcel, p_sheet: sheet, p_built: null });
      if (putErr || put?.status !== "saved") {
        console.warn("planning sheet intake:", putErr?.message || put?.status);
        return null;
      }
    }
    // הכתובת שבדף נוסעת עם הגוש והחלקה: הדף ינסה אותה קודם (‏sheetAddress)
    const addr = sheetAddress(sheet.land.address);
    const url = await planningLinkUrl(opts.supabase, opts.agentId, opts.siteBase,
      addr ? { city: SHEET_CITY, ...addr, gush, helka: parcel } : { gush, helka: parcel });
    if (!url) {
      // תקרת הקישורים היומית או תקלה: הדף כבר שמור, ויופיע בבדיקה הבאה של החלקה
      return { kind: "text", text: (keepStored ? "לחלקה כבר שמור דף מידע עדכני יותר. " : "דף המידע נקלט ונשמר לחלקה. ") + "לא הצלחתי ליצור כרגע קישור לדף - " +
        "אפשר לבקש ממני מידע תכנוני על החלקה בעוד כמה דקות, והזכויות יחכו שם." };
    }
    console.log("planning sheet intake:", keepStored ? "kept newer" : "saved");
    return { kind: "cta", body: keepStored ? SHEET_KEPT_BODY : SHEET_BUTTON_BODY, label: PLANNING_BUTTON_LABEL, url };
  } catch (err) {
    console.warn("planning sheet intake failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
