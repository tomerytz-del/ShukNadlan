// פיצול מנה גדולה לקריאות קטנות ל-listing_inventory_sync. docs/listing-inventory.md
//
// הקריאה ל-RPC עוברת ב-PostgREST, שם statement_timeout הוא 8 שניות. מודעה
// חדשה שפותחת ליד עולה כ-40ms, ולכן מנה של 300-400 מודעות חדשות נעצרה
// באמצע ונכשלה ב-500 (טבריה, 16.12.2026). 100 מודעות חדשות נמדדו ב-4.1-4.8
// שניות, כלומר מחצית מהתקרה. מנה גדולה מ-CHUNK_SIZE נשלחת
// בחלקים: כולם partial (בלי סימון הסרות), והאחרון עם הדגל שהסורק שלח -
// בדיוק כמו שסורק ששולח בעצמו בכמה מנות היה עושה. המנה הסופית אינה מסירה
// את מה שנקלט בחלקים הקודמים (חלון ההגנה של 20280229090000), וזריעה בכמה
// חלקים נשארת שקטה (20280321090000).
//
// כל חלק נושא את גודל המנה המלאה (p_batch_total), כי ההשלמה אחרי זריעה
// נשפטת מול גודל המנה: בלי זה מנה של 1,357 שהייתה השלמה שקטה בקריאה אחת
// הייתה פותחת ליד לכל מודעה כשהיא מפוצלת (20280322090000).

export const CHUNK_SIZE = 100;
export const MAX_BATCH_TOTAL = 20000;

/** גודל המנה המלאה: batch_total מהסורק (כששלח בעצמו בכמה מנות), ולא פחות
    ממספר הפריטים בקריאה. undefined = לא נשלח. null = ערך לא תקין. */
export function batchTotal(given: unknown, count: number): number | null {
  if (given === undefined || given === null) return count;
  if (typeof given !== "number" || !Number.isInteger(given) || given < 0 || given > MAX_BATCH_TOTAL) return null;
  return Math.max(given, count);
}

/** כמה מהמנה סומנו segment = commercial (בלי תלות באותיות, כמו במסד). ההשלמה
    אחרי זריעה נשפטת על המגורים בלבד, ובמנה מפוצלת החלק שבו הדירות אינו יודע
    כמה מסחריות היו בחלקים האחרים (20280323090000). מסחרית שזוהתה רק לפי הסוג
    אינה נספרת כאן: המסד סופר אותה בחלק שלה, והטעות היא לכיוון השלמה שקטה. */
export function batchCommercial(items: unknown[]): number {
  let n = 0;
  for (const it of items) {
    const seg = it && typeof it === "object" ? (it as Record<string, unknown>).segment : undefined;
    if (typeof seg === "string" && seg.trim().toLowerCase() === "commercial") n++;
  }
  return n;
}

export interface Chunk<T> {
  items: T[];
  partial: boolean;
}

/** מנה ריקה או קטנה - קריאה אחת, כמו קודם. */
export function planChunks<T>(items: T[], partial: boolean, size = CHUNK_SIZE): Chunk<T>[] {
  if (items.length <= size) return [{ items, partial }];
  const out: Chunk<T>[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push({ items: items.slice(i, i + size), partial: true });
  }
  out[out.length - 1].partial = partial;
  return out;
}

const SUMS = ["added", "updated", "removed", "new_leads", "price_changes", "commercial"] as const;

export type SyncResult = Record<string, unknown>;

/** סכום החלקים בצורה של תשובה אחת. removals_skipped - של החלק האחרון, כי
    רק הוא יכול לסמן הסרות. chunks נוסף רק כשהיה פיצול. */
export function mergeResults(results: SyncResult[]): SyncResult {
  if (results.length === 1) return results[0];
  const out: SyncResult = {};
  for (const key of SUMS) {
    out[key] = results.reduce((n, r) => n + (typeof r[key] === "number" ? (r[key] as number) : 0), 0);
  }
  out.seeded = results.some((r) => r.seeded === true);
  out.removals_skipped = results[results.length - 1].removals_skipped === true;
  out.chunks = results.length;
  return out;
}
