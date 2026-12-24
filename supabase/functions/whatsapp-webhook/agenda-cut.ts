// איזה פריטי יומן מגיעים למודל כשיש יותר מדי.

/** כמה פריטים בשיחה חיה: אומרים שניים, ומציגים עד כאן. */
export const SCREEN_CARDS = 12;

/**
 * הקרובים להיום, ולא הישנים ביותר: עד 23.12.2026 נלקחו 40 הראשונים לפי תאריך, ומי שהיו לו/ה
 * יותר מ-40 באיחור לא קיבל/ה את הפגישות של היום. ‏`rows` ממוינות לפי מועד, בלי מועד - אחרונות.
 * ‏`total` ו-`overdue` נספרים לפני החיתוך.
 */
export function agendaCut<T extends Record<string, unknown>>(rows: readonly T[], now: number, max: number) {
  const due = (r: T) => r.due_at ? Date.parse(String(r.due_at)) : Number.MAX_VALUE;
  const near = new Set([...rows].sort((a, b) => Math.abs(due(a) - now) - Math.abs(due(b) - now)).slice(0, max));
  return { rows: rows.filter((r) => near.has(r)), total: rows.length, overdue: rows.filter((r) => due(r) < now).length };
}
