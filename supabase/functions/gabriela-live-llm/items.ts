// מה שגבריאלה שולחת בוואטסאפ ככפתור או כרשימה → כרטיס בחלון השיחה החיה.
// כפתורי תשובה של וואטסאפ (kind = buttons) אינם פותחים דבר ב-CRM, ולכן יורדים.
import type { OutboxItem } from "../whatsapp-webhook/lookup_turn.ts";
import { bareCrmPath, parseNavId } from "../_shared/agent-deep-link.ts";
import { boardButtonLabelForUrl, boardUrlFromRowId } from "../whatsapp-webhook/board-listings.ts";

export type LiveItem = { title: string; label: string; url: string };

const MAX_CARDS = 12;

/** היומן אינו שולח כרטיסים בוואטסאפ, ולכן הם נבנים מתוצאת הכלי: מה שלפנינו, ואז האיחורים מהחדש לישן. */
export function agendaCards(result: unknown, siteBase: string): OutboxItem[] {
  // deno-lint-ignore no-explicit-any
  const r = result as any;
  const items = Array.isArray(r?.items) ? r.items : [];
  const late = items.filter((i: { overdue?: boolean }) => i.overdue).reverse();
  const card = (parts: unknown[], label: string, path: string): OutboxItem =>
    ({ kind: "cta", body: parts.filter(Boolean).join(" · "), label, url: siteBase + path });
  return [
    ...(Array.isArray(r?.showings) ? r.showings : []).filter((s: { client_id?: string; closed?: boolean }) => s.client_id && !s.closed)
      // deno-lint-ignore no-explicit-any
      .map((s: any) => card(["סיור", s.client, s.when], "ללקוח/ה", `/crm?goto=accClients&client=${s.client_id}`)),
    ...items.filter((i: { overdue?: boolean }) => !i.overdue).concat(late).filter((i: { item_id?: string }) => i.item_id)
      // deno-lint-ignore no-explicit-any
      .map((i: any) => card([i.title, i.when, i.overdue && "באיחור"], "ליומן", `/crm?goto=accAgenda&agenda=${i.item_id}`)),
  ].slice(0, MAX_CARDS);
}

export function liveItems(outbox: readonly OutboxItem[], siteBase: string): LiveItem[] {
  const all = outbox.flatMap((o): LiveItem[] => {
    if (o.kind === "cta") return [{ title: o.body, label: o.label, url: o.url }];
    if (o.kind !== "list") return [];
    return o.rows.flatMap((r) => {
      const path = parseNavId(r.id);
      const board = path ? null : boardUrlFromRowId(r.id);   // מודעה מיד2, ממדלן או מפייסבוק
      const url = path ? siteBase + path : board;
      if (!url) return [];
      return [{ title: [r.title, r.description].filter(Boolean).join(" · "), label: (board && boardButtonLabelForUrl(board)) || "פתיחה", url }];
    });
  });
  const seen = new Set<string>();
  return all
    // מזהה הלחיצה (wc) אקראי בכל קריאה, ואותו נכס היה מופיע שוב בכל פעם שנמצא
    .map((i) => i.url.startsWith(`${siteBase}/crm?`) ? { ...i, url: siteBase + bareCrmPath(i.url.slice(siteBase.length)) } : i)
    .filter((i) => /^https:\/\//.test(i.url) && !seen.has(i.url) && !!seen.add(i.url))
    .slice(0, MAX_CARDS)
    .map((i) => ({ title: i.title.replace(/[*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 160), label: i.label.slice(0, 40), url: i.url }));
}
