// איזה פריטי יומן מגיעים למודל כשיש יותר מדי. הקרובים להיום, ולא הישנים ביותר: עד 23.12.2026
// נלקחו 40 הראשונים לפי תאריך, ומי שהיו לו/ה יותר מ-40 באיחור לא קיבל/ה את הפגישות של היום.
type Row = Record<string, unknown>;

/** `rows` ממוינות לפי מועד. בלי מועד - אחרונות. `total` ו-`overdue` נספרים לפני החיתוך. */
export function agendaCut<T extends Row>(rows: readonly T[], now: number, max = 40): { rows: T[]; total: number; overdue: number } {
  const far = (r: T) => r.due_at ? Math.abs(Date.parse(String(r.due_at)) - now) : Infinity;
  const near = new Set(rows.length > max
    ? rows.map((r) => ({ r, d: far(r) })).sort((a, b) => a.d === b.d ? 0 : a.d - b.d).slice(0, max).map((x) => x.r)
    : rows);
  return {
    rows: rows.filter((r) => near.has(r)),
    total: rows.length,
    overdue: rows.filter((r) => r.due_at && Date.parse(String(r.due_at)) < now).length,
  };
}
