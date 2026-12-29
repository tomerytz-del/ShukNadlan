// מה שיוצא מגבריאלה אל הקול בשיחה חיה, ומה שמגיע מ-ElevenLabs אליה.
// בקובץ נפרד כדי שהבדיקה תרוץ בלי לטעון את agent.ts. docs/gabriela-live-crm-plan.md

import { stripSpeechMarkup } from "../_shared/tts.ts";
import { asksAgain } from "../whatsapp-webhook/live-actions.ts";

/** כמו בהודעה הקולית, אבל קישור נמחק ולא פוסל: בשיחה חייבים לומר משהו. */
export function cleanForSpeech(text: string): string {
  return stripSpeechMarkup(
    text
      .replace(/\[([^\]\n]*)\]\((?:https?:)?[^)\s]*\)/g, "$1")
      .replace(/https?:\/\/\S+/gi, ""),
  );
}

const MILLION = "מִילְיוֹן";
/**
 * רק מה שנשלח לקול. "1,450,000" ו"מיליון" בלי ניקוד נהגו לא נכון (27.12.2026), ולכן המילה מנוקדת והסכום
 * נכתב כמו שאומרים אותו. splitMessages מוריד את הניקוד כשהטקסט חוזר אלינו בהיסטוריה.
 */
export function forVoice(text: string): string {
  return text
    .replace(/(?:(?<![\u05D0-\u05EA])([\u05D0-\u05EA]{1,2})-)?(?<![\d.,])(\d{1,3}),(\d{3}),(\d{3})(?!,?\d)/g, (_, prefix = "", m, k, u) => {
      const head = m === "1" ? MILLION : `${m === "2" ? "שני" : m} ${MILLION}`;
      const thousands = +k === 1 ? "אלף" : `${+k} אלף`;
      const tail = +k === 500 && !+u ? " וחצי" : +k && +u ? ` ${thousands} ו-${+u}` : +k ? (+k === 1 ? " ואלף" : ` ו-${thousands}`) : +u ? ` ו-${+u}` : "";
      return (prefix && +m > 2 ? `${prefix}-` : prefix) + head + tail;
    })
    .replace(/מי?ליון(?![\u05D0-\u05EA])/g, MILLION);
}

/**
 * אוסף את הטקסט שהמודל כותב ומשחרר משפטים שלמים: קישור או סימון שנחתך באמצע
 * לא היה מתנקה. סוף משפט הוא פיסוק ואחריו רווח, ולכן "1.5" ו-"co.il" נשארים שלמים.
 */
export class SentenceBuffer {
  #buf = "";
  #emit: (text: string) => void;
  constructor(emit: (text: string) => void) {
    this.#emit = emit;
  }
  push(delta: string) {
    this.#buf += delta;
    let cut = 0;
    for (const m of this.#buf.matchAll(/[.!?…:]\s+|\n+/g)) {
      this.#send(this.#buf.slice(cut, m.index + m[0].length)); // אחד אחד: SpokenLimit סופר אותם
      cut = m.index + m[0].length;
    }
    this.#buf = this.#buf.slice(cut);
  }
  flush() {
    this.#send(this.#buf);
    this.#buf = "";
  }
  #send(raw: string) {
    const text = cleanForSpeech(raw).trim();
    if (text) this.#emit(text + " ");
  }
}

export const MAX_SENTENCES = 2;

/**
 * שני משפטים לתשובה, גם כשהמודל כתב חמישה: ההנחיה לבדה לא הספיקה (23.12.2026). מונה
 * מחדש אחרי כל כלי, כדי שמשפט שנאמר לפני הכלי לא יחתוך את התשובה עצמה.
 */
export class SpokenLimit {
  #left = MAX_SENTENCES;
  #tools = 0;
  #max = MAX_SENTENCES;
  /** סיכום לפני שמירה (השאלה עצמה נחתכה) ותשובת המנטור. חל אחרי הכלי שרץ עכשיו. */
  allow(n: number) {
    this.#max = n;
  }
  /** האם לומר את הקטע. "שלוש מהטובות:" ו-"1." אינם משפט. */
  take(text: string, toolsRun: number): boolean {
    if (toolsRun !== this.#tools) [this.#tools, this.#left] = [toolsRun, this.#max];
    if (this.#left <= 0) return false;
    if (/\p{L}/u.test(text) && !/:\s*$/.test(text)) this.#left--;
    return true;
  }
}

/** ‏staged: התשובה שאלה על פעולה שהוכנה באותו תור, ו"כן" עליה הוא עליה (openQuestion). */
export type LiveMessage = { role: "user" | "assistant"; content: string; staged?: true };

export const RESUMING = "ממשיכים.";
/** כשהסוכן/ת שתק/ה. נדבק לתשובה שלפניו. */
export const STILL_HERE = "אני כאן, אפשר להמשיך.";
/** תשובה שנשמעה, בלי מה שהקוד הוסיף לה ובלי מילת הביניים ("אוקיי, רגע...") שלפניה. */
export const questionText = (said: string): string =>
  [RESUMING, STILL_HERE, ...LAST_MINUTE].reduce((t, s) => t.replace(s, ""), said).replace(/\s+/g, " ").trim().replace(/^(?:[^.?!:]{1,20}\.\.\.\s*)+/, "");
const HOLDING = "בסדר, אני מחכה.", LISTENING = "כן, אני מקשיבה.";
/** לפני השאלה שחוזרת אחרי "מה השאלה?". זה גם הסימן שלפיו התשובה אינה נספרת. */
export const ASKED = "שאלתי:";

/** ההודעות של ElevenLabs (צורת OpenAI) → ההיסטוריה והמשפט האחרון של הסוכן/ת. */
export function splitMessages(raw: unknown, limit = 20): { history: LiveMessage[]; userText: string; turn: number; asked: boolean; reply: string; again: boolean; resuming: boolean; all: LiveMessage[] } {
  const all: LiveMessage[] = [];
  for (const m of Array.isArray(raw) ? raw : []) {
    if (m?.role !== "user" && m?.role !== "assistant") continue; // ההוראות יושבות ב-SYSTEM_STATIC
    const content = typeof m.content === "string"
      ? m.content
      : Array.isArray(m.content)
      ? m.content.map((p: { text?: unknown }) => typeof p?.text === "string" ? p.text : "").join(" ")
      : "";
    const text = content.replace(/[\u05B0-\u05BC\u05C1\u05C2\u05C7]/g, "").trim().slice(0, 4000); // הניקוד של forVoice
    // "..." הוא מה ש-ElevenLabs שולחת כשהסוכן/ת שתק/ה: לא משפט
    if (/[\p{L}\p{N}]/u.test(text)) all.push({ role: m.role, content: text });
  }
  // מה שנאמר מאז התשובה האחרונה הוא התור הנוכחי, גם כשהתמלול פיצל אותו
  const tail: string[] = [];
  while (all.length && all[all.length - 1].role === "user") tail.unshift(all.pop()!.content);
  // הסימן של המשך שיחה: יורד מהטקסט כשנאמר אחריו משהו, ומההיסטוריה תמיד (היא עוברת לוואטסאפ)
  const resuming = tail.includes(RESUME_TEXT);
  if (tail.some((t) => t !== RESUME_TEXT)) tail.splice(0, tail.length, ...tail.filter((t) => t !== RESUME_TEXT));
  // מספר התשובות שנאמרו. תור שנזרק ונשאל שוב נושא אותו מספר, ולכן "כן" תקף רק למה שנשאל לפניו
  // "בסדר, אני מחכה" ו"שאלתי: ..." אינן תור: מה שנשאל לפניהן עדיין מחכה, וה"כן" שאחריהן הוא עליו
  const blocks: string[] = [];
  all.forEach((m, i) => {
    if (m.role !== "assistant") return;
    if (all[i - 1]?.role === "assistant") blocks.push(`${blocks.pop()} ${m.content}`);
    else blocks.push(m.content);
  });
  const waits = (b: string) => [HOLDING, LISTENING].includes(questionText(b));
  const replies = blocks.filter((b) => !waits(b) && !questionText(b).startsWith(ASKED));
  const reply = replies.at(-1) || "";
  const userText = tail.join(" ");
  // "אוקיי" אחרי "בסדר, אני מחכה" הוא תשובה ל"אני מחכה" ולא אישור לשמור: שואלים שוב
  const again = asksAgain(userText) || (waits(blocks.at(-1) || "") && plain(userText).every((w) => ACK.test(w)));
  // בקפיצות של 10 ולא חלון מחליק: תחילת ההיסטוריה חייבת להישאר זהה כדי שתיקרא מהמטמון
  const history = all.slice(Math.max(0, Math.ceil((all.length - limit) / 10) * 10));
  while (history.length && history[0].role !== "user") history.shift();
  if (history[0]?.content === RESUME_TEXT) history.shift();
  return { history, userText, turn: replies.length, asked: reply.includes("?"), reply, again, resuming, all };
}

const plain = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
const WAIT = /^(?:רגע|שנייה|שניה|דקה|חכי|תחכי)$/;
// בלי "כן" ו"לא": הם תשובה להצעה, גם כשהיא לא נגמרה בסימן שאלה וגם ב"כן, רגע"
const ACK = /^(?:רק|אוקיי|אוקי|או|קיי|קי|טוב|בסדר|אה+|אמ+|יופי|סבבה|הבנתי)$/;

/** פתיחה של בקשה בלי הבקשה: "אני מבקש...". */
const OPENER = /^(?:אני|אנחנו|מבקש|מבקשת|רוצה|צריך|צריכה|רציתי|תראי|תגידי|תקשיבי|תשמעי|בבקשה)$/;

/**
 * "אוקיי, רגע, רגע" אינו שאלה: בלי זה המודל חזר על התשובה הקודמת והכרטיסים שלה קפצו לראש המסך.
 * "אוקיי" אחרי שאלה שלה הוא תשובה, ולכן עובר למודל.
 */
export function fillerReply(userText: string, history: readonly LiveMessage[]): string | null {
  const said = plain(userText);
  if (!said.every((w) => WAIT.test(w) || ACK.test(w) || OPENER.test(w))) return null;
  const last = history[history.length - 1];
  const asked = !last || /[?…]|\.\.\.\s*$/.test(last.content);
  const waiting = said.some((w) => WAIT.test(w));
  if (asked && !waiting) return null;
  // "בבקשה" ו"אני רוצה" בלי "רגע" ובלי משפט קטוע הם תשובה להצעה, גם כשהיא לא נגמרה בסימן שאלה
  if (said.some((w) => OPENER.test(w))) return waiting || /(?:\.\.\.|…|-)\s*$/.test(userText) ? LISTENING : null;
  return waiting ? HOLDING : "אני כאן. מה עוד לבדוק?";
}

/**
 * כל השיחה, מקוצרת. gabriela_live_digest הופכת אותה בסוף לסיכום בוואטסאפ, ושמונה האחרונות משמשות להמשך שיחה
 * שנותקה: לכן הסוף כמעט מלא, ומה שלפניו קצר. חורג מהתקציב? יורד הישן ביותר.
 */
export function recapOf(messages: readonly LiveMessage[]): LiveMessage[] {
  const all = messages.filter((m) => m.content !== RESUME_TEXT);
  const out: LiveMessage[] = [];
  let left = 6000;
  for (let i = all.length - 1; i >= 0; i--) {
    const max = i >= all.length - 6 ? 600 : all[i].role === "user" ? 200 : 100;
    const text = all[i].content.replace(/\s+/g, " ").trim();
    const content = text.length > max ? text.slice(0, max) + "..." : text;
    if ((left -= content.length) < 0) break;
    if (content) out.unshift({ role: all[i].role, content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

/** הדפדפן שולח את זה בשם הסוכן/ת כשממשיכים שיחה שנותקה (crm-live.js). אינו משפט שנאמר. */
export const RESUME_TEXT = "ממשיכים מאיפה שהפסקנו";

export const LAST_MINUTE = ["נשארה לנו בערך דקה.", "עוד רגע נגמר לנו הזמן."];
/** פעם אחת בשיחה, בתחילת התשובה. 75 שניות: עם דקה בדיוק, תור שהתחיל שנייה קודם לא היה אומר דבר. */
export function lastMinute(leftMs: number, history: readonly LiveMessage[]): string {
  if (leftMs > 75_000 || leftMs <= 0) return "";
  if (history.some((m) => m.role === "assistant" && LAST_MINUTE.some((t) => m.content.includes(t.slice(0, -1))))) return "";
  return LAST_MINUTE[leftMs > 30_000 ? 0 : 1] + " ";
}

/** שורת SSE בצורת chat.completion.chunk. */
export function chunk(id: string, model: string, delta: Record<string, unknown>, finish: string | null = null): string {
  return `data: ${JSON.stringify({
    id,
    object: "chat.completion.chunk",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}\n\n`;
}
