// שמירה בשיחה קולית חיה: כלי כתיבה אינו רץ כשהמודל קורא לו, אלא מחכה ל"כן" בתור הבא.
// הסיבה והטבלה: 20280608090000_gabriela_live_actions.sql, docs/gabriela-live-crm-plan.md
import type Anthropic from "npm:@anthropic-ai/sdk";
import type { OutboxItem } from "./lookup_turn.ts";
import { agendaCards, clientCard, type ScreenCard } from "./live-screen.ts";

/** מה שמותר לעשות בקול אחרי אישור, ואיזו רשימה ב-CRM נטענת אחריו. מה שאינו כאן ואינו קריאה - חסום. */
const WRITES: Record<string, "properties" | "clients" | "agenda" | "leads" | "agreements" | ""> = {
  create_property: "properties",
  update_property: "properties",
  set_property_status: "properties",
  share_property: "properties",
  unshare_property: "properties",
  bump_properties: "properties",
  set_share_level: "properties",
  record_building_developer: "properties",
  create_client: "clients",
  update_client: "clients",
  set_client_status: "clients",
  create_showcase: "clients",
  remove_from_showcase: "clients",
  prepare_agreement: "agreements",
  add_lead: "leads",
  update_lead: "leads",
  agenda_add: "agenda",
  agenda_update: "agenda",
  cancel_showing: "agenda",
  update_profile: "",
  whatsapp_alerts: "",
  voice_replies: "",
  set_address_gender: "",
  // אינו שומר, אבל כל קריאה יורדת מהמכסה היומית, וחצי משפט היה שורף שאלה
  ask_mentor: "",
  // יוצר הזמנה לחוות דעת וכרטיס לשליחה. ללקוח/ה הסוכן/ת שולח/ת בלחיצה
  request_review: "",
};
export const LIVE_WRITES: ReadonlySet<string> = new Set(Object.keys(WRITES));
export const changedList = (tool: string): string => WRITES[tool] || "";

/** בוואטסאפ הם שואלים בכפתור תשובה. כאן ה"כן" כבר נאמר, ושאלת החברה היזמית נשארת לוואטסאפ. */
const ASKS_BY_BUTTON: ReadonlySet<string> = new Set(["create_property", "update_property", "set_property_status"]);

/** רמת שיתוף בלי level והתראות עם get הן קריאה בלבד. */
export const savesSomething = (tool: string, input: Record<string, unknown>) =>
  LIVE_WRITES.has(tool) && !(tool === "set_share_level" && !input.level) && !(tool === "whatsapp_alerts" && input.action === "get");

/**
 * כלים שיודעים לבדוק בלי לכתוב (dryRun ב-agent.ts). עיר חסרה או כפילות נאמרות לפני "לשמור?" ולא אחרי ה"כן":
 * ב-24.12.2026 לקוח אחד נשמר רק בניסיון החמישי. **כלי שנכנס לכאן חייב לעצור ב-dryRun לפני הכתיבה הראשונה**
 * (gabriela_live_test בודק), אחרת הוא שומר בלי אישור.
 */
export const CHECKED_BEFORE_YES: ReadonlySet<string> = new Set(["create_property", "create_client", "update_client", "create_showcase", "agenda_add"]);

/** ‏`cards`: מה שנשמר וקישורים לשליחה. עולים למסך גם כשהתשובה נקטעה. */
export type LiveDone = { result: Record<string, unknown>; cards: ScreenCard[] };
export type LiveWrites = {
  stage(tool: string, input: Record<string, unknown>, check?: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown>>;
  confirm(run: (tool: string, input: Record<string, unknown>) => Promise<LiveDone>): Promise<Record<string, unknown>>;
};

export const CONFIRM_ACTION_TOOL: Anthropic.Tool = {
  name: "confirm_action",
  description: "מבצע את הפעולה שמחכה לאישור, בדיוק כפי שסוכמה. רק כשהסוכן/ת אישר/ה עכשיו (\"כן\", \"תשמרי\"). " +
    "ביקש/ה לשנות פרט - לא לקרוא לזה, אלא שוב לכלי עצמו עם כל הפרטים אחרי התיקון.",
  input_schema: { type: "object", properties: {} },
};

/** ביטול סיור: אחריו אי אפשר עוד להודיע למי שכבר תיאם, ולכן זה חלק מהאישור (stage אומר זאת בסיכום). */
export const confirmedInput = (tool: string, input: Record<string, unknown>) =>
  tool === "cancel_showing"
    ? { ...input, confirm: true, notify_targets: input.notify_targets !== false }
    : tool === "set_property_status" ? { ...input, confirm: true } : input;
export const confirmedOutbox = (tool: string): OutboxItem[] | undefined => ASKS_BY_BUTTON.has(tool) ? undefined : [];

const words = (s: string) => new Set(s.split(" "));
const YES = words("כן בטח ברור מאשר מאשרת אשרי תאשרי לאשר תשמרי שמרי לשמור תוסיפי תקבעי תעדכני תכניסי תפתחי תפרסמי לפרסם תשאלי תכיני תשתפי תקפיצי להקפיץ תעשי תמשיכי קדימה יאללה סבבה בסדר אוקיי אוקי קיי מעולה מצוין נכון בדיוק סגור טוב יופי");
const CANCEL = words("תבטלי לבטל תסירי להסיר תמחקי תורידי להוריד");
const PLAIN = words("או אין בעיה את אותו אותה אותם זה זאת לי נו אז עכשיו כבר מיד תודה בבקשה גבריאלה הנכס הדירה הלקוח הלקוחה הליד הפגישה הסיור המשימה המיניסייט ההסכם המודעה המנטור באתר ביומן");

/**
 * אישור נקי: כל מילה מהרשימות. "כן, בשלושת אלפים", "כן, בלי לפרסם" ו"מה לשמור?" אינם אישור, ומילה
 * לא מוכרת עולה שאלה נוספת ולא שמירה שגויה. "תבטלי" הוא אישור רק כשהפעולה עצמה היא ביטול.
 */
export function isAssent(text: string, cancelling = false): boolean {
  if (text.includes("?")) return false;
  const all = text.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
  const yes = (t: string) => YES.has(t) || (cancelling && CANCEL.has(t));
  return all.some(yes) && all.every((t) => yes(t) || PLAIN.has(t));
}
/** הפעולה שמחכה היא הורדה או ביטול. "לפרסם?" ואחריו "תבטלי" אינו אישור לפרסם. */
export const isCancel = (tool: string, input: Record<string, unknown>) =>
  /^(cancel|remove|unshare)_/.test(tool) || (tool === "agenda_update" && input.action === "cancel") ||
  (/_status$/.test(tool) && !!input.status && input.status !== "active");

/** כפתורי הקישור של הכלים, ככרטיסים על המסך. כפתורי תשובה אינם חלים בשיחה. */
export function outboxCards(items: readonly OutboxItem[]): ScreenCard[] {
  return items.flatMap((i) =>
    i.kind === "cta" && i.origin !== "lookup"
      ? [{ title: (i.listLine || i.label).trim(), label: "לפתיחה", url: i.url }]
      : []
  );
}

/** הכרטיס של מה שנשמר עכשיו (נכס: savedPropertyCard ב-agent.ts, עם המחיר המעודכן). */
export function savedCards(result: Record<string, unknown>, site: string): ScreenCard[] {
  // deno-lint-ignore no-explicit-any
  const r = (result || {}) as any;
  if (r.ok !== true) return [];
  if (r.item?.item_id && r.item.when) return agendaCards([r.item], [], site);
  return r.client_id && r.full_name && !r.showcase_id ? [clientCard(r.client_id, `${r.full_name} · לקוח/ה`, site)] : [];
}
