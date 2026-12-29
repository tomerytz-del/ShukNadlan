// דוח CMA בשיחה קולית חיה: מה נאמר עליו, איך מוצאים אותו שוב, ואיך הוא יוצא לוואטסאפ של הסוכן/ת.
// 29.12.2026: הדוח עלה למסך ולא נאמר עליו דבר, רץ שוב בכל שאלה, ו"שלחי לי אותו בוואטסאפ" נענה ב"אני לא יכולה".
// docs/gabriela-live-crm-plan.md
import type Anthropic from "npm:@anthropic-ai/sdk";
import type { ScreenCard } from "./live-screen.ts";

/** רק בשיחה (runAgentTurn, screen): בוואטסאפ הדוח כבר יוצא ככפתור, וכלי נוסף היה מבטל את המטמון. */
export const CMA_LIVE_TOOLS: Anthropic.Tool[] = [
  {
    name: "cma_recent",
    description: "דוחות CMA (הערכת מחיר) שכבר הוכנו לסוכן/ת הזה/ו ב-30 הימים האחרונים, גם בשיחה קודמת ובוואטסאפ. מעלה אותם למסך ומחזיר " +
      "report_id, ולדוח הראשון גם את המספרים. לבקשות כמו \"הדוח שעשינו\", ולשאלה נוספת על דוח קיים, במקום להריץ אותו שוב.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "רחוב, שכונה או עיר, אם נאמרו. בלי זה - האחרונים." } },
    },
  },
  {
    name: "cma_send_whatsapp",
    description: "שולח לסוכן/ת עצמו/ה, לוואטסאפ, כפתור לדוח CMA שכבר הוכן. רק כשביקשו לשלוח. לא ללקוח/ה: את זה הסוכן/ת מעביר/ה משם. " +
      "אין report_id - קודם cma_recent, ודוח שעוד לא הוכן - קודם cma_report או cma_report_address.",
    input_schema: {
      type: "object",
      properties: { report_id: { type: "string", description: "מתוצאת הדוח או מ-cma_recent." } },
      required: ["report_id"],
    },
  },
];

/** בתוצאה של דוח שהוכן עכשיו. בלעדיו היא אמרה את המספר ולא שיש דוח. */
export const CMA_ON_SCREEN = "הדוח המלא עלה עכשיו ככרטיס על המסך. במשפט אחד הטווח וההערכה, ובמשפט השני שהדוח המלא על המסך ושאפשר לשלוח לך אותו לוואטסאפ. " +
  "ביקשו לשלוח - cma_send_whatsapp עם cma_report_id. שאלה נוספת על אותו דוח - לענות מהמספרים או cma_recent, ולא להריץ שוב.";

type Subject = Record<string, unknown> | null | undefined;
const text = (v: unknown) => String(v ?? "").trim();
/** "האגוז 28, עפולה" / "רובע יזרעאל, עפולה". בלי סוג העסקה: המכירה היא ברירת המחדל, ושכירות נאמרת. */
export function cmaPlace(subject: Subject, rent: boolean): string {
  const s = subject || {};
  const city = text(s.city);
  const where = text(s.address) || text(s.neighborhood);
  const place = !where ? city : city && !where.includes(city) ? `${where}, ${city}` : where;
  return (place || text(s.title) || "דוח") + (rent ? ", שכירות" : "");
}

export const cmaCard = (place: string, url: string): ScreenCard => ({ title: `${place} · דוח CMA`, label: "לפתיחה", url });

/** כל מילה שנאמרה נמצאת במקום או בכותרת. "ברחוב האגוז" = "האגוז". */
export function cmaMatches(query: string, subject: Subject, place: string): boolean {
  const all = `${place} ${text(subject?.title)} ${text(subject?.neighborhood)}`;
  const words = query.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter((w) => w && !/^(?:ב?רחוב|ה?בית|ה?דירה|ה?דוח|של|על|ב?שכונת|cma)$/i.test(w));
  const has = new Set(all.replace(/[^\p{L}\p{N}]+/gu, " ").split(" "));
  return words.every((w) => has.has(w) || (/^[בל]/.test(w) && w.length > 3 && has.has(w.slice(1))));
}
