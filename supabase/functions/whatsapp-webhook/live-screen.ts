// מה שמוצג על המסך בזמן שיחה קולית חיה (docs/gabriela-live-crm-plan.md). נפרד מה-outbox:
// בוואטסאפ מודעות יוצאות רק כשהתשובה כוללת את הכותרת שלהן, ונכסים כבורר "איזה נכס לפתוח?".
// בדיבור אין כותרת, ועל המסך צריך שם. כל כלי שהשיחה מתירה כותב לכאן את מה שמצא.
import type Anthropic from "npm:@anthropic-ai/sdk";
import type { OutboxItem } from "./lookup_turn.ts";
import { boardButtonLabelForUrl, boardUrlFromRowId } from "./board-listings.ts";

export type ScreenCard = {
  title: string;
  label: string;
  url: string;
  /** מוצג רק אם השם נאמר בתשובה: רשימת כל הלקוחות אינה התשובה, מי שהוזכר - כן. */
  name?: string;
};

export type LiveScreen = {
  /** מחזיר כמה מהכרטיסים באמת יוצגו: רק לפי המספר הזה גבריאלה אומרת "על המסך". */
  show(cards: readonly ScreenCard[]): number;
  open(card: string): Promise<Record<string, unknown>>;
};

export const OPEN_CARD_TOOL: Anthropic.Tool = {
  name: "open_card",
  description: "פותח ב-CRM, במסך של הסוכן/ת, כרטיס שכבר מופיע על המסך בשיחה (נכס, לקוח/ה, ליד, פריט יומן). " +
    "לבקשות כמו \"תפתחי לי את הנכס\" או \"תביאי אותי לכרטיס שלו\". לא מופיע עדיין - קודם הכלי שמוצא אותו, ואז זה.",
  input_schema: {
    type: "object",
    properties: { card: { type: "string", description: "הכתובת או השם כפי שבכרטיס, בלי מילים כמו נכס או לקוח. למשל: לשם 12" } },
    required: ["card"],
  },
};

const join = (parts: unknown[]) => parts.filter(Boolean).join(" · ");

export function propertyCard(p: Record<string, unknown>, site: string): ScreenCard {
  const address = String(p.address || "").trim(), city = String(p.city || "").trim();
  const place = city && !address.includes(city) ? [address, city].filter(Boolean).join(", ") : address;
  const price = Number(p.price);
  const own = !p.source || p.source === "own";
  return {
    title: join([
      place || p.title || "נכס",
      Number(p.rooms) > 0 && `${Number(p.rooms)} חדרים`,
      // מתחת לאלף זה מחיר למ״ר, ובלי היחידה הוא מטעה
      price >= 1000 && `${Math.round(price).toLocaleString("en-US")} ₪`,
    ]),
    label: own ? "לכרטיס" : "לדף הנכס",
    // ה-CRM פותח רק נכס של הסוכן/ת
    url: own ? `${site}/crm?goto=accProperties&property=${p.id || p.property_id}` : `${site}/property?id=${p.id || p.property_id}`,
  };
}

export const clientCard = (id: unknown, title: string, site: string, name?: string): ScreenCard => ({
  title,
  label: "ללקוח/ה",
  url: `${site}/crm?goto=accClients&client=${id}`,
  ...(name ? { name } : {}),
});

/** הודעת הלוחות של וואטסאפ → כרטיס לכל מודעה. התיאור בשורה נחתך ב-72 תווים, ולכן השורה המלאה. */
export function boardCards(message: OutboxItem, lines: readonly string[]): ScreenCard[] {
  const title = (line: string) =>
    line.split(/ - (?:צוין|לוודא) במודעה: /)[0].split(" - ").slice(1).join(" · ") || line;
  if (message.kind === "cta") return [{ title: title(message.body.split("\n").at(-1)!), label: message.label, url: message.url }];
  if (message.kind !== "list") return [];
  return message.rows.flatMap((r) => {
    const url = boardUrlFromRowId(r.id);
    if (!url) return [];
    const short = r.description || r.title;
    return [{ title: title(lines.find((l) => l.startsWith(short)) || short), label: boardButtonLabelForUrl(url) || "פתיחה", url }];
  });
}

type Item = { item_id: unknown; title: unknown; when: string; overdue?: boolean };
type Showing = { client_id: string | null; client_name: string; when: string; closed: boolean };

/** סיורים, מה שלפנינו, ואז האיחורים מהחדש לישן. */
export function agendaCards(items: readonly Item[], showings: readonly Showing[], site: string): ScreenCard[] {
  const late = items.filter((i) => i.overdue).reverse();
  // כרטיס אחד ללקוח/ה עם כל השעות: הכרטיסים מזוהים לפי הקישור, וסיור שני היה נעלם
  const tours = new Map<string, Showing[]>();
  for (const s of showings) if (s.client_id && !s.closed) tours.set(s.client_id, [...(tours.get(s.client_id) || []), s]);
  return [
    ...[...tours].map(([id, t]) => clientCard(id, `סיור · ${t[0].client_name} · ${t.map((s) => s.when).join(", ")}`, site)),
    ...[...items.filter((i) => !i.overdue), ...late].map((i) => ({
      title: `${i.title} · ${i.when}${i.overdue ? " · באיחור" : ""}`,
      label: "ליומן",
      url: `${site}/crm?goto=accAgenda&agenda=${i.item_id}`,
    })),
  ];
}
