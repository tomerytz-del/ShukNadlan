// איזה פריטי יומן מגיעים למודל כשיש יותר מדי, ומה מוצג על המסך בשיחה החיה.
import type { OutboxItem } from "./lookup_turn.ts";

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

type Item = { item_id: unknown; title: unknown; when: string; overdue?: boolean };
type Showing = { client_id: string | null; client_name: string; when: string; closed: boolean };

/** סיורים, מה שלפנינו, ואז האיחורים מהחדש לישן. */
export function agendaCards(items: readonly Item[], showings: readonly Showing[], site: string): OutboxItem[] {
  const card = (body: string, label: string, path: string): OutboxItem => ({ kind: "cta", body, label, url: site + path });
  const late = items.filter((i) => i.overdue).reverse();
  return [
    ...showings.filter((s) => s.client_id && !s.closed)
      .map((s) => card(`סיור · ${s.client_name} · ${s.when}`, "ללקוח/ה", `/crm?goto=accClients&client=${s.client_id}`)),
    ...[...items.filter((i) => !i.overdue), ...late]
      .map((i) => card(`${i.title} · ${i.when}${i.overdue ? " · באיחור" : ""}`, "ליומן", `/crm?goto=accAgenda&agenda=${i.item_id}`)),
  ];
}
