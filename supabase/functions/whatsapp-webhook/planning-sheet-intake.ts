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

// deno-lint-ignore no-explicit-any
const PS = (globalThis as any).PlanningSheet;

const MAX_PDF = 15 * 1024 * 1024, MAX_PAGES = 40;   // כמו בדפדפן (planning-sheet-ui.js)
export const SHEET_BUTTON_LABEL = "📄 מידע תכנוני";  // אותו כפתור של planningButton
const SHEET_BUTTON_BODY = "דף המידע נקלט. לצפייה בזכויות הבנייה ובמידע התכנוני של החלקה:";

export type SheetOutcome =
  | { kind: "cta"; body: string; label: string; url: string }
  | { kind: "text"; text: string };

/**
 * איזו חלקה מהדף. דף של חלקה אחת - היא. מגרש של כמה חלקות - זו שמספרה בכיתוב,
 * ורק אם היא אחת: לא מנחשים חלקה, כי הדף נשמר לה.
 */
export function pickParcel(parcels: unknown, caption: string): number | null {
  const list = Array.isArray(parcels) ? parcels.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (list.length === 1) return list[0];
  const named = new Set((caption.match(/\d{1,5}/g) || []).map(Number).filter((n) => list.includes(n)));
  return named.size === 1 ? [...named][0] : null;
}

/** הרשומה מה-PDF, או null: לא PDF קריא, ארוך מדי, או לא דף מידע תכנוני. */
// deno-lint-ignore no-explicit-any
async function sheetFromPdf(bytes: Uint8Array): Promise<any | null> {
  if (bytes.length > MAX_PDF) return null;
  // ייבוא דינמי: ספרייה שלא נטענה אינה מפילה את ה-webhook, רק את הענף הזה
  const { getDocumentProxy } = await import("npm:unpdf@3.0.0");
  // עותק: pdf.js מעביר את המאגר ל-worker, והמסלול הרגיל עוד צריך את הבתים
  const doc = await getDocumentProxy(bytes.slice());
  try {
    if (doc.numPages > MAX_PAGES) return null;
    const pages: unknown[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      pages.push((await (await doc.getPage(p)).getTextContent()).items);
    }
    const rec = PS.parse(PS.textFromItems(pages));
    return rec && rec.ok ? rec : null;
  } finally {
    try { await doc.destroy(); } catch (_) { /* כבר שוחרר */ }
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
    const rec = await sheetFromPdf(opts.bytes);
    const sheet = rec ? cleanSheet(rec) : null;
    if (!sheet || sheet.land.gush == null || !sheet.land.parcels.length) return null;

    const helka = pickParcel(sheet.land.parcels, opts.caption);
    if (helka == null) {
      return { kind: "text", text: "זיהיתי דף מידע תכנוני של מגרש שכולל כמה חלקות. כדי לצרף אותו לחלקה, " +
        "שלח/י את הקובץ שוב, ובכיתוב את מספר החלקה (למשל: חלקה 123)." };
    }
    const gush = String(sheet.land.gush), parcel = String(helka);
    const { data: put, error: putErr } = await opts.supabase.rpc("planning_sheet_agent_put",
      { p_agent: opts.agentId, p_gush: gush, p_helka: parcel, p_sheet: sheet, p_built: null });
    if (putErr || put?.status !== "saved") {
      console.warn("planning sheet intake:", putErr?.message || put?.status);
      return null;
    }
    const { data: k, error: linkErr } = await opts.supabase.rpc("planning_link_create", {
      p_agent: opts.agentId, p_city: null, p_street: null, p_house_number: null, p_gush: gush, p_helka: parcel,
    });
    if (linkErr) console.warn("planning sheet link:", linkErr.message);
    if (!k) {
      // תקרת הקישורים היומית או תקלה: הדף כבר שמור, ויופיע בבדיקה הבאה של החלקה
      return { kind: "text", text: "דף המידע נקלט ונשמר לחלקה. לא הצלחתי ליצור כרגע קישור לדף - " +
        "אפשר לבקש ממני מידע תכנוני על החלקה בעוד כמה דקות, והזכויות יחכו שם." };
    }
    console.log("planning sheet intake: saved");
    return { kind: "cta", body: SHEET_BUTTON_BODY, label: SHEET_BUTTON_LABEL, url: `${opts.siteBase}/plan?k=${k}` };
  } catch (err) {
    console.warn("planning sheet intake failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
