// פיצול מנה גדולה לקריאות קטנות ל-listing_inventory_sync. docs/listing-inventory.md
//
// הקריאה ל-RPC עוברת ב-PostgREST, שם statement_timeout הוא 8 שניות. מודעה
// חדשה שפותחת ליד עולה כ-40ms, ולכן מנה של 300-400 מודעות חדשות נעצרה
// באמצע ונכשלה ב-500 (טבריה, 16.12.2026). מנה גדולה מ-CHUNK_SIZE נשלחת
// בחלקים: כולם partial (בלי סימון הסרות), והאחרון עם הדגל שהסורק שלח -
// בדיוק כמו שסורק ששולח בעצמו בכמה מנות היה עושה. המנה הסופית אינה מסירה
// את מה שנקלט בחלקים הקודמים (חלון ההגנה של 20280229090000), וזריעה בכמה
// חלקים נשארת שקטה (20280321090000).

export const CHUNK_SIZE = 150;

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

const SUMS = ["added", "updated", "removed", "new_leads", "price_changes"] as const;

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
