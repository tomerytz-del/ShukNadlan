// הכרטיסים שעולים למסך בשיחה החיה: ניקוי, מי נאמר/ה בשם, ומה לפתוח.
import type { ScreenCard } from "../whatsapp-webhook/live-screen.ts";
import { fuzzyMatches, words } from "../whatsapp-webhook/fuzzy-text.ts";

export type LiveItem = { title: string; label: string; url: string };

/** כרטיס אחד לכל קישור. הראשון ברשימה קובע. */
export function liveItems(cards: readonly ScreenCard[]): LiveItem[] {
  const seen = new Set<string>();
  return cards
    .filter((c) => /^https:\/\//.test(c.url) && !seen.has(c.url) && !!seen.add(c.url))
    .map((c) => ({ title: c.title.replace(/[*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 160), label: c.label.slice(0, 40), url: c.url }));
}

const flat = (s: string) => words(s.replace(/[^\p{L}\p{N}"'״׳`]+/gu, " ")).join(" ");

/** השם המלא נאמר בתשובה, גם עם אות שימוש לפניו ("לרהב דרור"). */
export function said(name: string, answer: string): boolean {
  const n = flat(name);
  return !!n && new RegExp(`(?:^| )[ולבשמהכ]{0,2}${n}(?= |$)`, "u").test(flat(answer));
}

/** הכרטיסים שמתאימים למה שביקשו לפתוח: כותרת זהה, ואחריה רק השם או הכתובת (לא חדרים ומחיר). */
export function pickCards(items: readonly LiveItem[], card: string): LiveItem[] {
  const exact = items.filter((i) => flat(i.title) === flat(card));
  return exact.length ? exact : items.filter((i) => fuzzyMatches(card, i.title.split(" · ")[0]));
}
