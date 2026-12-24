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

const head = (i: LiveItem) => i.title.split(" · ")[0];
const pricesIn = (s: string) => s.match(/\d{1,3}(?:,\d{3})+/g) || [];
/** תקציב וטווח אינם מחיר של נכס שהוזכר. */
const RANGE = /(?:עד|בין|מעל|מתחת|תקציב)[^\d.]{0,14}[\d,]+(?: ?(?:ל-?|עד) ?[\d,]+)?/g;
/** וגם לא המחיר הקודם ("ירידה מ-4,500") או גודל ההורדה. "ירד ל-4,300" הוא המחיר של היום. */
const OLD_PRICE = /(?:(?<!החל )(?<!\p{L})מ-?|(?:ממחיר|במקום|לעומת|קודם|הקודם|היה|היתה|(?:ירד|יריד|הוזל)\p{L}* (?:ב-|של))[^\d.,]{0,10})\d[\d,]*/gu;

/** מה שהוזכר בתשובה ראשון (לפי המחיר או הרחוב והמספר), אחריו שאר הכרטיסים מאותו סוג, ואז השאר. */
export function spokenFirst(items: readonly LiveItem[], answer: string): LiveItem[] {
  const prices = new Set(pricesIn(answer.replace(OLD_PRICE, " ").replace(RANGE, " ")));
  const spoken = (i: LiveItem) => {
    const street = head(i).split(",")[0];
    return pricesIn(i.title).some((p) => prices.has(p)) || (/\d/.test(street) && said(street, answer));
  };
  const first = new Set(items.filter(spoken));
  const labels = new Set([...first].map((i) => i.label));
  const rank = (i: LiveItem) => first.has(i) ? 0 : labels.has(i.label) ? 1 : 2;
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** הכרטיסים שמתאימים למה שביקשו לפתוח: כותרת זהה, ואחריה רק השם או הכתובת (לא חדרים ומחיר). */
export function pickCards(items: readonly LiveItem[], card: string): LiveItem[] {
  const exact = items.filter((i) => flat(i.title) === flat(card));
  return exact.length ? exact : items.filter((i) => fuzzyMatches(card, head(i)));
}
