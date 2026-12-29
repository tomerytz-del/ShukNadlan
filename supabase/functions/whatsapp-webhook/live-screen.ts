// מה שמוצג על המסך בזמן שיחה קולית חיה (docs/gabriela-live-crm-plan.md). נפרד מה-outbox:
// בוואטסאפ מודעות יוצאות רק כשהתשובה כוללת את הכותרת שלהן, ונכסים כבורר "איזה נכס לפתוח?".
// בדיבור אין כותרת, ועל המסך צריך שם. כל כלי שהשיחה מתירה כותב לכאן את מה שמצא.
import type Anthropic from "npm:@anthropic-ai/sdk";

export type ScreenCard = {
  /** השם או הכתובת, ואחריו " · " ופרטים: open_card מחפש רק בשם (בלי זה "לשם 4" פתח דירת 4 חדרים בלשם 12). */
  title: string;
  label: string;
  url: string;
  /** מוצג רק אם השם נאמר בתשובה: רשימת כל הלקוחות אינה התשובה, מי שהוזכר - כן. */
  name?: string;
};

export type LiveScreen = {
  /** מחזיר כמה מהכרטיסים באמת יוצגו: רק לפי המספר הזה גבריאלה אומרת "על המסך". ‏`totals` = הסך הכול שהכלי החזיר. */
  show(cards: readonly ScreenCard[], totals?: readonly number[]): number;
  open(card: string): Promise<Record<string, unknown>>;
  openForm(form: string, deal?: string): Record<string, unknown>;
  /** כל תוצאה של כלי, אחרי שרץ: מה לזכור לתור הבא, ודוח שעלה למסך. */
  seen(tool: string, input: Record<string, unknown>, result: Record<string, unknown>): void;
};

/** כל total בתוצאה, גם מקונן: create_client מחזיר אותו ב-matches_now, ו-confirm_action בתוך results. */
export const totalsIn = (result: unknown): number[] =>
  [...(JSON.stringify(result) || "").matchAll(/"total":(\d+)/g)].map((m) => Number(m[1]));

export const OPEN_CARD_TOOL: Anthropic.Tool = {
  name: "open_card",
  description: "פותח ב-CRM, במסך של הסוכן/ת, כרטיס שכבר מופיע על המסך בשיחה (נכס, לקוח/ה, ליד, פריט יומן). " +
    "לבקשות כמו \"תפתחי לי את הנכס\" או \"תביאי אותי לכרטיס שלו\". לא מופיע עדיין - באותה תשובה קודם הכלי שמוצא אותו ומיד אחריו open_card, בלי לחכות.",
  input_schema: {
    type: "object",
    properties: { card: { type: "string", description: "הכתובת או השם כפי שבכרטיס, בלי מילים כמו נכס או לקוח. למשל: לשם 12" } },
    required: ["card"],
  },
};

/** הטפסים שנפתחים בבקשה להוסיף. ה-goto הוא של handleGotoParam ב-assets/crm.js. */
const FORMS: Record<string, { title: string; goto: string }> = {
  property: { title: "טופס נכס חדש", goto: "accProperties&focus=new" },
  client: { title: "טופס לקוח/ה חדש/ה", goto: "accClients&focus=new" },
  meeting: { title: "טופס פגישה חדשה", goto: "accAgenda&focus=meeting" },
  task: { title: "טופס משימה חדשה", goto: "accAgenda&focus=task" },
};

export const OPEN_FORM_TOOL: Anthropic.Tool = {
  name: "open_form",
  description: "פותח ב-CRM, במסך של הסוכן/ת, טופס ריק להוספה: נכס, לקוח/ה, פגישה או סיור, משימה או תזכורת. " +
    "רק כשביקשו לפתוח טופס או למלא לבד. בקשה להוסיף או לקבוע בקול היא הכלי ששומר (create_property, create_client, agenda_add). הטופס אינו שומר דבר: הסוכן/ת ממלא/ת ושומר/ת.",
  input_schema: {
    type: "object",
    properties: { form: { type: "string", enum: Object.keys(FORMS) },
      deal: { type: "string", enum: ["sale", "rent"], description: "לנכס חדש, כשנאמר למכירה או להשכרה: הטופס נפתח כשזה כבר מסומן." },
    },
    required: ["form"],
  },
};

export function formCard(form: string, site: string, deal?: string): ScreenCard | null {
  const f = Object.hasOwn(FORMS, form) ? FORMS[form] : null;
  return f && { title: f.title, label: "לטופס", url: `${site}/crm?goto=${f.goto}${form === "property" && (deal === "sale" || deal === "rent") ? `&deal=${deal}` : ""}` };
}

const join = (parts: unknown[]) => parts.filter(Boolean).join(" · ");

/** ‏`price_unit` הוא התווית (priceUnitLabel). ‏`source` שאינו own נפתח בדף הציבורי: ה-CRM לא מציג אותו לסוכן/ת. */
export function propertyCard(p: Record<string, unknown>, site: string): ScreenCard {
  const address = String(p.address || "").trim(), city = String(p.city || "").trim();
  const place = city && !address.includes(city) ? [address, city].filter(Boolean).join(", ") : address;
  const price = Number(p.price);
  const own = !p.source || p.source === "own";
  return {
    title: join([
      place || p.title || "נכס",
      Number(p.rooms) > 0 && `${Number(p.rooms)} חדרים`,
      // רק כשיודעים את היחידה: 8,000 ₪ למ״ר בלי "למ״ר" נראה כמו המחיר של החנות
      price > 0 && p.price_unit && `${Math.round(price).toLocaleString("en-US")} ₪${p.price_unit === "סה״כ" ? "" : ` ${p.price_unit}`}`,
    ]),
    label: own ? "לכרטיס" : "לדף הנכס",
    url: own ? `${site}/crm?goto=accProperties&property=${p.id || p.property_id}` : `${site}/property?id=${p.id || p.property_id}`,
  };
}

export const clientCard = (id: unknown, title: string, site: string, name?: string): ScreenCard => ({
  title,
  label: "ללקוח/ה",
  url: `${site}/crm?goto=accClients&client=${id}`,
  ...(name ? { name } : {}),
});

/** הרשימה המלאה ב-CRM: בשיחה מקריאים שם או שניים, ומי שרוצה את כולם פותח/ת אותה. */
export const allClientsCard = (site: string): ScreenCard => ({ title: "כל הלקוחות", label: "לרשימה", url: `${site}/crm?goto=accClients&focus=all` });

type Item = { item_id: unknown; title: unknown; when: string; overdue?: boolean };
type Showing = { client_id: string | null; client_name: string; when: string; closed: boolean };

/** סיורים, מה שלפנינו, ואז האיחורים מהחדש לישן. */
export function agendaCards(items: readonly Item[], showings: readonly Showing[], site: string): ScreenCard[] {
  const late = items.filter((i) => i.overdue).reverse();
  // כרטיס אחד ללקוח/ה עם כל השעות: הכרטיסים מזוהים לפי הקישור, וסיור שני היה נעלם
  const tours = new Map<string, Showing[]>();
  for (const s of showings) if (s.client_id && !s.closed) tours.set(s.client_id, [...(tours.get(s.client_id) || []), s]);
  return [
    ...[...tours].map(([id, t]) => clientCard(id, `${t[0].client_name} · סיור · ${t.map((s) => s.when).join(", ")}`, site)),
    ...[...items.filter((i) => !i.overdue), ...late].map((i) => ({
      title: `${i.title} · ${i.when}${i.overdue ? " · באיחור" : ""}`,
      label: "ליומן",
      url: `${site}/crm?goto=accAgenda&agenda=${i.item_id}`,
    })),
  ];
}
