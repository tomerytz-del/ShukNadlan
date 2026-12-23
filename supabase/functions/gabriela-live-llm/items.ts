// מה שגבריאלה שולחת בוואטסאפ ככפתור או כרשימה → כרטיס בחלון השיחה החיה.
// כפתורי תשובה של וואטסאפ (kind = buttons) אינם פותחים דבר ב-CRM, ולכן יורדים.
import type { OutboxItem } from "../whatsapp-webhook/lookup_turn.ts";
import { bareCrmPath, parseNavId } from "../_shared/agent-deep-link.ts";
import { boardButtonLabelForUrl, boardUrlFromRowId } from "../whatsapp-webhook/board-listings.ts";

export type LiveItem = { title: string; label: string; url: string };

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
    .slice(0, 12)
    .map((i) => ({ title: i.title.replace(/[*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 160), label: i.label.slice(0, 40), url: i.url }));
}
