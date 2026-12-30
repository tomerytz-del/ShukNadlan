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
  // תמונות והסכם שהועלו ב-+ של השיחה
  attach_images: "properties",
  discard_pending_images: "",
  external_exclusivity_upload: "properties",
  // קובץ שהועלה בכפתור "קובץ". לאן נכנסו האנשים (לידים או לקוחות) - changedList
  import_properties_file: "properties",
  import_leads_file: "leads",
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
  // הודעה לוואטסאפ של הסוכן/ת עצמו/ה: חצי משפט היה שולח אותה פעמיים
  cma_send_whatsapp: "",
};
export const LIVE_WRITES: ReadonlySet<string> = new Set(Object.keys(WRITES));
/** כלי הקריאה של השיחה הקולית. כאן ולא ב-gabriela-live-llm, כי גם gabriela-gaps קוראת אותם */
export const LIVE_READS = [
  "list_clients",
  "client_matches",
  "property_matches",
  "list_properties",
  "search_properties",
  "market_deals_lookup",
  "list_leads",
  "agenda_list",
  "agenda_free_slots",
  "list_showings",
  "property_stats",
  "property_performance",
  "property_link",
  "property_share_status",
  "cma_report",
  "cma_report_address",
  "rent_cma_address",
  "cma_recent",
  "building_developer_lookup",
  "planning_info",
  "planning_lookup",
  "showcase_status",
  "list_match_alerts",
  "list_agreements",
  "agreement_details",
  "agreement_sign_links",
  "list_calls",
  "open_demand_leads",
  "list_notifications",
  "profile_get",
  "page_link",
  "office_page_link",
  "open_card",
  "open_form",
];
export const changedList = (tool: string, input?: Record<string, unknown> | null): string =>
  tool === "import_leads_file" && input?.save_as === "clients" ? "clients" : WRITES[tool] || "";

/** שורות אנשים מקובץ שחסר בהן פרט: הכרטיס שלהן, שנפתח לבד בשיחה (28.12.2026: הכרטיס הקטן לא נראה). */
export function rowsToFix(input: Record<string, unknown>, result: Record<string, unknown>): { label: string; path: string } | null {
  const wait = Number(result.pending) || 0;
  return wait
    ? { label: wait === 1 ? "שורה אחת להשלמה" : `${wait} שורות להשלמה`, path: `/crm?goto=${input.save_as === "clients" ? "accClients" : "accLeads"}&import=${String(input.job_id).trim()}` }
    : null;
}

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
export const CHECKED_BEFORE_YES: ReadonlySet<string> = new Set(["create_property", "create_client", "update_client", "create_showcase", "agenda_add", "attach_images", "external_exclusivity_upload", "import_properties_file", "import_leads_file", "cma_send_whatsapp", "prepare_agreement"]);

/** ‏`cards`: מה שנשמר וקישורים לשליחה. עולים למסך גם כשהתשובה נקטעה. */
export type LiveDone = { result: Record<string, unknown>; cards: ScreenCard[] };
/** התמונות שהועלו בשיחה וטרם צורפו. ‏take לוקח פעם אחת, giveBack מחזיר כשהצירוף נכשל, ו-drop מוחק מהדלי הציבורי. */
export type LiveFiles = { count(): Promise<number>; take(): Promise<string[]>; giveBack(urls: string[]): Promise<void>; drop(): Promise<number>; /** קליטת קובץ שהסתיימה אחרי שהתור נגמר: התוצאה הסופית, והכרטיס */ importDone(jobId: string, result: Record<string, unknown>, card: ScreenCard | null): Promise<void> };
export type LiveWrites = {
  stage(tool: string, input: Record<string, unknown>, check?: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown>>;
  confirm(run: (tool: string, input: Record<string, unknown>) => Promise<LiveDone>): Promise<Record<string, unknown>>;
};

export const CONFIRM_ACTION_TOOL: Anthropic.Tool = {
  name: "confirm_action",
  description: "מבצע את הפעולה שמחכה לאישור, בדיוק כפי שסוכמה. רק כשהסוכן/ת אישר/ה עכשיו (\"כן\", \"תשמרי\"). " +
    "אישר/ה וביקש/ה באותו משפט גם דבר אחר (\"כן, ותחפשי לו דירות\") - קודם זה, ואז הכלי של הבקשה הנוספת. " +
    "ביקש/ה לשנות פרט - לא לקרוא לזה, אלא שוב לכלי עצמו עם כל הפרטים אחרי התיקון.",
  input_schema: { type: "object", properties: {} },
};

/** ביטול סיור: אחריו אי אפשר עוד להודיע למי שכבר תיאם, ולכן זה חלק מהאישור (stage אומר זאת בסיכום). */
export const confirmedInput = (tool: string, input: Record<string, unknown>): Record<string, unknown> => {
  if (tool === "cancel_showing") return { ...input, confirm: true, notify_targets: input.notify_targets !== false };
  if (tool === "set_property_status") return { ...input, confirm: true };
  // agent.ts עדיין בודק שהאזהרה נאמרה בשאלה שעליה ענו (skipOtpWarned)
  if (tool === "prepare_agreement" && input.verification === "none") return { ...input, verification_confirmed: true };
  return input;
};

const AGREEMENT_SAID: Record<string, string> = {
  buy: "הזמנת תיווך לקנייה", sell: "הזמנת תיווך למכירה", tenant: "הזמנת תיווך לשכירות", landlord: "הזמנת תיווך להשכרה",
  exclusive_sell: "הסכם בלעדיות למכירה", exclusive_landlord: "הסכם בלעדיות להשכרה",
};
/**
 * השאלה לפני הסכם בשיחה, עם כל מה שננעל בו. קצרה: שאלה שנקטעה ב"כן" נשאלת שוב מהתחלה.
 * האזהרה חייבת להישאר בנוסח ש-skipOtpWarned מזהה (gabriela_live_test בודק).
 */
export function agreementAskLine(a: { kind: string; who: string[]; places: string[]; pct?: number | null; amount?: number | null; from?: string | null; until?: string | null; notes?: string | null; unverified?: boolean }): string {
  // כמו שמודפס (commissionText): סכום ליד אחוז הוא מינימום
  const fee = [a.pct ? `${a.pct} אחוז` : "", a.amount ? `${a.amount.toLocaleString("en-US")} שקל` : ""].filter(Boolean).join(" ולא פחות מ-");
  // בטופסי השכירות העמלה שמוזנת היא על מכירה, ועל שכירות כתוב בטופס חודש שכירות (agreement-templates.js)
  const rent = /tenant|landlord/.test(a.kind) ? " במכירה וחודש שכירות בהשכרה" : "";
  const day = (iso: string) => iso.split("-").reverse().map(Number).join(".");
  const period = a.from && a.until ? ` מ-${day(a.from)} עד ${day(a.until)}` : "";
  return (a.unverified ? "בלי קוד אימות קשה יותר להוכיח מי חתם, וכל מי שיקבל את הקישור יראה את ההסכם. " : "") +
    `להוציא ל${a.who.join(" ו")} ${AGREEMENT_SAID[a.kind] || "הסכם"}${period}, ${a.places.join(", ")}, עמלה ${fee}${rent}${a.notes ? ", עם ההערה שנאמרה" : ""}?`;
}
export const confirmedOutbox = (tool: string): OutboxItem[] | undefined => ASKS_BY_BUTTON.has(tool) ? undefined : [];

const words = (s: string) => new Set(s.split(" "));
const tokens = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
// "אה", "אהה", "אמ", "אהמ": ב-29.12.2026 "אה, כן." לא נחשב אישור, והעדכון נשאל שלוש פעמים
const HUM = /^(?:אה+|אהמ+|אה+ם|אמ+|ה+מ+)$/;
// "ל-לעדכן": תחילת מילה שנאמרה פעמיים. "ב-4,200" נשאר
const clean = (s: string) => s.replace(/(?<!\p{L})(\p{L})-(?=\1)/gu, "").replace(/\p{L}+/gu, (w) => HUM.test(w) ? "" : w);
const filled = (o: object) => Object.entries(o).filter(([, v]) => v != null && v !== "");
const YES = words("כן חיובי בטח ברור מאשר מאשרת אישרתי מאושר תצרפי לצרף תרשמי לרשום אשרי תאשרי לאשר תשמרי שמרי לשמור תוסיפי תקבעי תעדכני לעדכן תכניסי להכניס תקלטי לקלוט תייבאי לייבא תפתחי תפרסמי לפרסם תשאלי תכיני תשתפי תקפיצי להקפיץ תעשי תמשיכי קדימה יאללה סבבה בסדר אוקיי אוקי קיי מעולה מצוין נכון בדיוק סגור טוב יופי");
const CANCEL = words("תבטלי לבטל תסירי להסיר תמחקי תורידי להוריד");
const PLAIN = words("או אני אין בעיה את אותו אותה אותם זה זאת לי נו אז עכשיו כבר מיד פשוט תודה בבקשה גבריאלה הנכס הדירה הלקוח הלקוחה הליד הפגישה הסיור המשימה המיניסייט ההסכם הבלעדיות התמונות הקובץ הנכסים הלקוחות הלידים כולם המודעה המנטור באתר ביומן");

/**
 * אישור נקי: כל מילה מהרשימות. "כן, בשלושת אלפים", "כן, בלי לפרסם" ו"מה לשמור?" אינם אישור, ומילה
 * לא מוכרת עולה שאלה נוספת ולא שמירה שגויה. "תבטלי" הוא אישור רק כשהפעולה עצמה היא ביטול.
 */
export function isAssent(text: string, cancelling = false, named: ReadonlySet<string> = NONE): boolean {
  if (text.includes("?")) return false;
  const all = tokens(clean(text));
  const yes = (t: string) => YES.has(t) || (cancelling && CANCEL.has(t)) || (SEND.has(t) && named.has(t));
  return all.some(yes) && all.every((t) => yes(t) || PLAIN.has(t) || named.has(t));
}
const NONE: ReadonlySet<string> = new Set();
const SEND = words("תשלחי שלחי לשלוח");

const SEND_REPORT = words("תשלחי שלחי לשלוח לוואטסאפ בוואטסאפ הדוח"); // SEND, והיעד
const TARGET = /^(client_id|property_id)$/;
const FIELD_NAMES: [RegExp, string][] = [[/^(min|max)_price$/, "התקציב"], [/^price$/, "המחיר"], [/^phone$/, "הטלפון המספר"]];
/**
 * "כן, לעדכן את התקציב שלו": חזרה על מה שנשאל, בלי פרט חדש. רק בעדכון אחד של שדה אחד: כשמחכים תקציב וטלפון,
 * "כן, את התקציב" הוא אולי רק חצי מהם, והמודל שואל.
 */
export function namedInQuestion(pending: readonly { tool: string; input: Record<string, unknown> }[]): ReadonlySet<string> {
  if (pending.length === 1 && pending[0].tool === "cma_send_whatsapp") return SEND_REPORT;
  if (pending.length !== 1 || !/^update_(client|property)$/.test(pending[0].tool)) return NONE;
  const keys = filled(pending[0].input).map(([k]) => k).filter((k) => !TARGET.test(k));
  const name = keys.length && FIELD_NAMES.find(([re]) => keys.every((k) => re.test(k)))?.[1];
  return name ? words(`${name} שלו שלה`) : NONE;
}

const MORE = "(?:שוב|עוד פעם)";
const AGAIN = new RegExp("^(?:(?:רגע|שנייה|שניה|סליחה|אוקיי|גבריאלה) )*(?:" + [
  "מה(?: (?:השאלה|הייתה השאלה|היתה השאלה|שאלת|שאלת אותי|אמרת|את שואלת|לאשר))?", "על מה", "לא (?:שמעתי|הבנתי את השאלה)(?: אותך| את השאלה)?",
  `תחזרי(?: על (?:זה|השאלה))?(?: ${MORE})?`, `(?:תגידי|תשאלי)(?: לי| אותי)?(?: את (?:זה|השאלה))? ${MORE}`, MORE,
].join("|") + ")(?: בבקשה| גבריאלה)*$");
/** "מה השאלה?": לא שמעו אותה. ב-29.12.2026 היא חזרה עליה, אבל הפעולה כבר לא חיכתה וה"כן" שאחריה נדחה. */
export const asksAgain = (text: string): boolean => AGAIN.test(tokens(clean(text)).join(" "));

// בקשה חדשה אחרי ה"כן": חיפוש, או פריט אחר (מיניסייט, פגישה) שאינו מה שמחכה לאישור
const LEAD = "^ו?(?:(?:אז|עכשיו|גם|אחר כך|אחרי זה|אחרי כן) )*ו?";
// דברים שמחפשים, ברבים: "תראי, הוא רוצה חמישה חדרים" ו"תבדקי לי את הקומה" הם תיקון ולא חיפוש
const ASKS_SEARCH = new RegExp(`${LEAD}(?:(?:תחפשי|תמצאי|תבדקי|תראי לי|תראי את|אני רוצה לראות) (?:\\S+ ){0,4}(?:ה?דירות|ה?נכסים|ה?בתים|ה?התאמות|ה?מודעות|ה?אפשרויות|ה?לקוחות|ה?עסקאות|משהו)|תעשי (?:\\S+ ){0,3}(?:בדיקה|חיפוש))(?: |$)`);
const ASKS_NEW = new RegExp(`${LEAD}(?:תפתחי|תכיני|תיצרי|תעשי|תקבעי|תוסיפי)(?: (?:לי|לו|לה|להם|גם|עוד))* (מיניסייט|פגישה|תזכורת|משימה|סיור)(?: |$)`);
// ספק או תיקון של מה שמחכה: "כן, ותבדקי שוב את הטלפון", "כן, ותראי שזה 4,200"
const DOUBT = words("אבל לא בלי במקום קודם לפני רגע בעצם טעות טעיתי תשני תעדכני תתקני תחליפי תורידי תמחקי תבטלי לשנות לתקן מחיר המחיר טלפון הטלפון מספר המספר שם השם כתובת הכתובת פרטים הפרטים תקציב התקציב חדרים קומה הקומה הוא היא שמרת רשמת כתבת");
const CHANGES = /\d{3}|אלף|אלפים|מיליון|מליון|(?:^| )ש(?:ה|זה|זו|זאת|י)|תבדקי (?:לי |זה )*(?:את|שוב|עוד)/;

/**
 * "כן, ותחפשי לו דירות ביד 2": האישור נקי, ומה שאחריו הוא בקשה נפרדת. מחזיר אותה, או null. ב-27.12.2026
 * משפט כזה קיבל שוב את השאלה שכבר נענתה. בכל ספק null: שאלה נוספת, ולא שמירה של פרט שתוקן.
 */
export function requestAfterYes(text: string, pending: readonly { tool: string; input: Record<string, unknown> }[]): string | null {
  const said = clean(text).trim().replace(/\?$/, "");
  if (said.includes("?")) return null;
  const all = tokens(said);
  const cancelling = pending.some((a) => isCancel(a.tool, a.input));
  for (let i = 1; i < all.length; i++) {
    if (!isAssent(all.slice(0, i).join(" "), cancelling)) continue;
    const rest = all.slice(i).join(" ");
    const fresh = rest.match(ASKS_NEW)?.[1];
    const family = fresh === "מיניסייט" ? /showcase/ : /^agenda_|showing/;
    if (!ASKS_SEARCH.test(rest) && !(fresh && !pending.some((a) => family.test(a.tool)))) continue;
    return CHANGES.test(rest) || all.slice(i).some((w) => DOUBT.has(w.replace(/^ו/, ""))) ? null : rest;
  }
  return null;
}

// הפועל בשאלה חייב להיות של הפעולה שמחכה: "להוסיף תמונות?" כשמחכה פרסום אינו שאלה על הפרסום. בלי "להוסיף",
// שהוא כמעט תמיד פרט ולא הפעולה כולה. כלי שאינו כאן - המודל מחליט
const ASKED_AS: [RegExp, ReadonlySet<string>][] = [
  [/^(create_property|create_client|add_lead)$/, words("לשמור לפתוח לרשום לאשר")],
  [/^(update_property|update_client)$/, words("לשמור לעדכן לשנות לאשר")],
  [/^agenda_add$/, words("לקבוע לרשום לשמור לאשר")],
  [/^cma_send_whatsapp$/, words("לשלוח לאשר")],
  [/^prepare_agreement$/, words("להוציא להכין לאשר")],
  [/^agenda_update$/, words("להזיז לדחות לסמן לעדכן לאשר")],
];
const TAKE_DOWN = words("להוריד לסמן להעביר לבטל לאשר");
// "לשמור, או קודם להוסיף טלפון?", "לשמור ולהוסיף ממ״ד?", "לעדכן פרט נוסף?": "כן" עליהן אינו אישור למה שהוכן
const NOT_THIS = words("או גם עוד נוסף נוספת נוספים אחר אחרת משהו קודם במקום עדיין מה מי איזה איזו כמה מתי איפה למי");

/**
 * התשובה שנשמעה מסתיימת בשאלת אישור אחת ופשוטה על הפעולה שמחכה. רק עליה "כן" שומר בלי לשאול את המודל
 * (gabriela-live-llm). בכל ספק false: המודל מחליט, כמו קודם, ורק לאט יותר.
 */
export function plainSaveQuestion(answer: string, pending: readonly { tool: string; input: Record<string, unknown> }[]): boolean {
  const said = answer.trim();
  if (pending.length !== 1 || said.indexOf("?") !== said.length - 1) return false;
  const { tool, input } = pending[0];
  const verbs = tool === "set_property_status" && !isCancel(tool, input) ? words("לפרסם להעלות לאשר")
    : isCancel(tool, input) ? TAKE_DOWN : ASKED_AS.find(([re]) => re.test(tool))?.[1];
  const all = tokens(said.split(/[.!:\n]\s+/).at(-1)!);
  if (!verbs || all.some((w) => NOT_THIS.has(w) || /^ול/.test(w))) return false;
  // "לשמור דירה בהרצל 12?" או "דירה בהרצל 12, לשמור?"
  return verbs.has(all[0]) || verbs.has(all.at(-1)!);
}

/** הפעולה שמחכה היא הורדה או ביטול. "לפרסם?" ואחריו "תבטלי" אינו אישור לפרסם. */
export const isCancel = (tool: string, input: Record<string, unknown>) =>
  /^(cancel|remove|unshare|discard)_/.test(tool) || (tool === "agenda_update" && input.action === "cancel") ||
  (/_status$/.test(tool) && !!input.status && input.status !== "active");

const asText = (v: unknown): string =>
  v && typeof v === "object" && !Array.isArray(v)
    ? `{${filled(v).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => k + asText(x)).join()}}`
    : JSON.stringify(typeof v === "string" && /^[1-9]\d*$/.test(v) ? Number(v) : v); // המודל שולח פעם 5000 ופעם "5000"
/** אותה פעולה, גם כשהמודל ניסח את התיאור החופשי קצת אחרת. */
export const sameInput = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  asText({ ...a, description: null }) === asText({ ...b, description: null });

/** כל הפרטים שבקריאה הזו כבר היו בפעולה שרצה. */
export function within(input: Record<string, unknown>, ran: Record<string, unknown>): boolean {
  const given = filled(input);
  return given.length > 1 && given.every(([k, v]) => asText(v) === asText(ran[k]));
}

type DoneAction = { tool: string; input: Record<string, unknown>; status: string; result: { ok?: boolean } | null };
/**
 * כבר נשמר בשיחה הזו, עם אותם פרטים. ב-25.12.2026 "תחפשי לו התאמות" קיבל שוב את שאלת התקציב שנשמר דקה
 * קודם. רק מול הפעם האחרונה של אותו כלי: 5,000, 6,000 ושוב 5,000 הם שלושה שינויים. בלי היומן: פגישה שבוטלה
 * מותר להוסיף שוב, ו"בעוד 5 דקות" הוא כל פעם מועד אחר. וכאן התיאור נחשב: שינוי שלו הוא שינוי. בעדכון די בחלק
 * מהפרטים שנשמרו: כך "פשוט תעדכני" אחרי השמירה נשאל שוב (29.12.2026).
 */
export function alreadyDone(actions: readonly DoneAction[], tool: string, input: Record<string, unknown>): boolean {
  if (!/^(create_property|create_client|update_property|update_client)$/.test(tool)) return false;
  const last = actions.filter((a) => a.tool === tool && a.status === "done" && a.result?.ok === true).at(-1);
  return !!last && (tool.startsWith("update_") ? within(input, last.input) : asText(last.input) === asText(input));
}

// מה שמותר להתעלם ממנו: מזהים, מה שכבר על המסך, והנחיות שהמשפט המוכן ממלא. **כל שדה אחר מחזיר למודל**
const QUIET = new Set(("ok property_id client_id lead_id title full_name status published updated_fields images_attached on_map on_public_site matching_alerts " +
  "needs_confirmation guidance reply_note crm_link link needs neighborhood saved_to item reminder action on_screen").split(" "));
const STATUS_SAID: Record<string, string> = {
  active: "הנכס עלה לאתר.", unpublished: "הנכס ירד מהפרסום.", archived: "הנכס עבר לארכיון.",
  sold: "סימנתי שהנכס נמכר.", rented: "סימנתי שהנכס הושכר.",
};

/**
 * המשפט שאחרי שמירה נקייה, בלי לשאול את המודל. null: יש בתוצאה מה לומר (התאמות, שאלה, אזהרה, שדה שלא
 * מוכר כאן), והמודל מנסח. לכן שדה חדש בתוצאה של כלי נאמר תמיד, גם אם לא הוסיפו אותו לכאן.
 */
export function savedSentence(tool: string, input: Record<string, unknown>, result: Record<string, unknown>): string | null {
  // deno-lint-ignore no-explicit-any
  const r = result as Record<string, any>;
  if (r.ok !== true) return null;
  const guessed = tool === "create_property" && !!r.approximate_location;
  const quiet = (k: string, v: unknown) => v === undefined || QUIET.has(k) || (guessed && k === "approximate_location") || (Array.isArray(v) && !v.length);
  if (Object.entries(r).some(([k, v]) => !quiet(k, v))) return null;
  switch (tool) {
    case "create_property": {
      const saved = `הנכס נשמר${r.published ? " ועלה לאתר" : ""}${guessed ? ", והמיקום על המפה מוערך" : ""}.`;
      return r.needs_confirmation ? `${saved} לפרסם אותו באתר?` : saved;
    }
    case "update_property": {
      const price = Number(input.price);
      return price > 0 && String(r.updated_fields) === "price" ? `המחיר עודכן ל-${price.toLocaleString("en-US")}.` : "הנכס עודכן.";
    }
    case "set_property_status":
      return STATUS_SAID[r.status] || null;
    case "create_client":
      return r.full_name ? `הכרטיס של ${r.full_name} נשמר.` : null;
    case "update_client":
    case "set_client_status":
      return r.full_name ? `הכרטיס של ${r.full_name} עודכן.` : null;
    case "cma_send_whatsapp":
      return `שלחתי לך לוואטסאפ את הדוח על ${r.title}.`;
    case "add_lead":
      return "הליד נשמר בלידים שלך.";
    case "agenda_add":
    case "agenda_update": {
      if (!r.item?.title || r.item.client_followup) return null;
      if (tool === "agenda_add") return `רשמתי ביומן: ${r.item.title}, ${r.item.when}.`;
      return r.action === "done" ? "סימנתי שבוצע." : r.action === "cancel" ? "ביטלתי ביומן." : r.action === "reschedule" ? `הזזתי ל${r.item.when}.` : null;
    }
  }
  return null;
}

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
