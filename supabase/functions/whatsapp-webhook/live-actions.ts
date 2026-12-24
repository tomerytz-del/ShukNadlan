// שמירה בשיחה קולית חיה: כלי כתיבה אינו רץ כשהמודל קורא לו, אלא מחכה ל"כן" בתור הבא.
// הסיבה והטבלה: 20280607090000_gabriela_live_actions.sql, docs/gabriela-live-crm-plan.md
import type Anthropic from "npm:@anthropic-ai/sdk";
import type { OutboxItem } from "./lookup_turn.ts";
import type { ScreenCard } from "./live-screen.ts";

/** מה שמותר לשמור בקול, אחרי אישור. מה שאינו כאן ואינו קריאה - חסום. */
export const LIVE_WRITES: ReadonlySet<string> = new Set([
  "create_property",
  "update_property",
  "set_property_status",
  "share_property",
  "unshare_property",
  "set_share_level",
  "record_building_developer",
  "create_client",
  "update_client",
  "set_client_status",
  "create_showcase",
  "remove_from_showcase",
  "prepare_agreement",
  "add_lead",
  "update_lead",
  "agenda_add",
  "agenda_update",
  "cancel_showing",
  "update_profile",
  "whatsapp_alerts",
  "voice_replies",
  "set_address_gender",
]);

/** בוואטסאפ הם שואלים בכפתור. כאן ה"כן" כבר נאמר, ובלי outbox הם כותבים לפי confirm. */
const ASKS_BY_BUTTON: ReadonlySet<string> = new Set(["create_property", "set_property_status"]);
const TAKES_CONFIRM: ReadonlySet<string> = new Set(["set_property_status", "cancel_showing"]);

/** רמת שיתוף בלי level והתראות עם get הן קריאה בלבד. */
export const savesSomething = (tool: string, input: Record<string, unknown>) =>
  LIVE_WRITES.has(tool) && !(tool === "set_share_level" && !input.level) && !(tool === "whatsapp_alerts" && input.action === "get");

export type LiveWrites = {
  stage(tool: string, input: Record<string, unknown>): Promise<Record<string, unknown>>;
  confirm(run: (tool: string, input: Record<string, unknown>) => Promise<unknown>): Promise<Record<string, unknown>>;
};

export const CONFIRM_ACTION_TOOL: Anthropic.Tool = {
  name: "confirm_action",
  description: "מבצע את הפעולה שמחכה לאישור, בדיוק כפי שסוכמה. רק כשהסוכן/ת אישר/ה עכשיו (\"כן\", \"תשמרי\"). " +
    "ביקש/ה לשנות פרט - לא לקרוא לזה, אלא שוב לכלי עצמו עם כל הפרטים אחרי התיקון.",
  input_schema: { type: "object", properties: {} },
};

export const confirmedInput = (tool: string, input: Record<string, unknown>) =>
  TAKES_CONFIRM.has(tool) ? { ...input, confirm: true } : input;
export const confirmedOutbox = (tool: string): OutboxItem[] | undefined => ASKS_BY_BUTTON.has(tool) ? undefined : [];

const w = (list: string) => new RegExp(`(?:^| )ו?(?:${list})(?= |$)`);
const YES = w("כן|בטח|ברור|מאשר|מאשרת|אשרי|תאשרי|לאשר|תשמרי|שמרי|לשמור|תוסיפי|תקבעי|תעדכני|תכניסי|תפתחי|תפרסמי|לפרסם|תבטלי|תסירי|תעשי|תמשיכי|קדימה|יאללה|סבבה|בסדר|אוקיי|אוקי|או קיי|מעולה|מצוין|נכון|בדיוק|סגור|אין בעיה|טוב|יופי");
const NOT_YET = w("לא|אל|אבל|רגע|שנייה|שניה|חכי|תחכי|עצרי|תעצרי|במקום|טעות|בעצם|עזבי|תשני|תתקני|לשנות|לתקן|גם|וגם|ועוד|רק|אולי");

/** אישור נקי וקצר. "כן, אבל תשני את המחיר" ו"כן, ותוסיפי גם ממ״ד" הם תיקון, גם אם המודל קרא להם אישור. */
export function isAssent(text: string): boolean {
  const t = text.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return t.split(" ").length <= 8 && !/\d/.test(t) && YES.test(t) && !NOT_YET.test(t);
}

/** כפתורי הקישור של הכלים, ככרטיסים על המסך. כפתורי תשובה אינם חלים בשיחה. */
export function outboxCards(items: readonly OutboxItem[]): ScreenCard[] {
  return items.flatMap((i) =>
    i.kind === "cta" && i.origin !== "lookup"
      ? [{ title: (i.listLine || i.label).trim(), label: "לפתיחה", url: i.url }]
      : []
  );
}

/** הכרטיס של מה שנשמר עכשיו. */
export function savedCards(tool: string, result: unknown, site: string): ScreenCard[] {
  // deno-lint-ignore no-explicit-any
  const r = (result || {}) as any;
  if (r.ok !== true) return [];
  const crm = (goto: string) => `${site}/crm?goto=${goto}`;
  if (tool.startsWith("agenda_") && r.item?.item_id) {
    return [{ title: [r.item.title, r.item.when].filter(Boolean).join(" · "), label: "ליומן", url: crm(`accAgenda&agenda=${r.item.item_id}`) }];
  }
  if (/^(create|update)_property$|^set_property_status$/.test(tool) && r.property_id) {
    return [{ title: String(r.title || "נכס"), label: "לכרטיס", url: crm(`accProperties&property=${r.property_id}`) }];
  }
  if (/^(create|update)_client$/.test(tool) && r.client_id) {
    return [{ title: `${r.full_name || "לקוח"} · לקוח/ה`, label: "ללקוח/ה", url: crm(`accClients&client=${r.client_id}`) }];
  }
  return [];
}

/** איזו רשימה ב-CRM השתנתה, כדי שהדפדפן יטען אותה מחדש. */
export function changedList(tool: string): string {
  if (/propert|share_level|developer/.test(tool)) return "properties";
  if (/client|showcase/.test(tool)) return "clients";
  if (/agenda|showing/.test(tool)) return "agenda";
  if (/lead/.test(tool)) return "leads";
  return /agreement/.test(tool) ? "agreements" : "";
}
