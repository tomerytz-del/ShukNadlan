// מה שיוצא מגבריאלה אל הקול בשיחה חיה, ומה שמגיע מ-ElevenLabs אליה.
// בקובץ נפרד כדי שהבדיקה תרוץ בלי לטעון את agent.ts. docs/gabriela-live-crm-plan.md

import { stripSpeechMarkup } from "../_shared/tts.ts";

/** כמו בהודעה הקולית, אבל קישור נמחק ולא פוסל: בשיחה חייבים לומר משהו. */
export function cleanForSpeech(text: string): string {
  return stripSpeechMarkup(
    text
      .replace(/\[([^\]\n]*)\]\((?:https?:)?[^)\s]*\)/g, "$1")
      .replace(/https?:\/\/\S+/gi, ""),
  );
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
    for (const m of this.#buf.matchAll(/[.!?…:]\s+|\n+/g)) cut = m.index + m[0].length;
    if (cut) {
      this.#send(this.#buf.slice(0, cut));
      this.#buf = this.#buf.slice(cut);
    }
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

export type LiveMessage = { role: "user" | "assistant"; content: string };

/** ההודעות של ElevenLabs (צורת OpenAI) → ההיסטוריה והמשפט האחרון של הסוכן/ת. */
export function splitMessages(raw: unknown, limit = 20): { history: LiveMessage[]; userText: string } {
  const all: LiveMessage[] = [];
  for (const m of Array.isArray(raw) ? raw : []) {
    if (m?.role !== "user" && m?.role !== "assistant") continue; // ההוראות יושבות ב-SYSTEM_STATIC
    const content = typeof m.content === "string"
      ? m.content
      : Array.isArray(m.content)
      ? m.content.map((p: { text?: unknown }) => typeof p?.text === "string" ? p.text : "").join(" ")
      : "";
    const text = content.trim().slice(0, 4000);
    // "..." הוא מה ש-ElevenLabs שולחת כשהסוכן/ת שתק/ה: לא משפט
    if (/[\p{L}\p{N}]/u.test(text)) all.push({ role: m.role, content: text });
  }
  // מה שנאמר מאז התשובה האחרונה הוא התור הנוכחי, גם כשהתמלול פיצל אותו
  const tail: string[] = [];
  while (all.length && all[all.length - 1].role === "user") tail.unshift(all.pop()!.content);
  // בקפיצות של 10 ולא חלון מחליק: תחילת ההיסטוריה חייבת להישאר זהה כדי שתיקרא מהמטמון
  const history = all.slice(Math.max(0, Math.ceil((all.length - limit) / 10) * 10));
  while (history.length && history[0].role !== "user") history.shift();
  return { history, userText: tail.join(" ") };
}

const WAIT = /^(?:רגע|שנייה|שניה|דקה|חכי|תחכי)$/;
// בלי "כן" ו"לא": הם תשובה להצעה, גם כשהיא לא נגמרה בסימן שאלה וגם ב"כן, רגע"
const ACK = /^(?:רק|אוקיי|אוקי|או|קיי|קי|טוב|בסדר|אה+|אמ+|יופי|סבבה|הבנתי)$/;

/**
 * "אוקיי, רגע, רגע" אינו שאלה: בלי זה המודל חזר על התשובה הקודמת והכרטיסים שלה קפצו לראש המסך.
 * "אוקיי" אחרי שאלה שלה הוא תשובה, ולכן עובר למודל.
 */
export function fillerReply(userText: string, history: readonly LiveMessage[]): string | null {
  const said = userText.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
  if (!said.every((w) => WAIT.test(w) || ACK.test(w))) return null;
  if (said.some((w) => WAIT.test(w))) return "בסדר, אני מחכה.";
  const last = history[history.length - 1];
  return !last || /[?…]|\.\.\.\s*$/.test(last.content) ? null : "אני כאן. מה עוד לבדוק?";
}

/** מה שעובר בסוף השיחה להיסטוריה בוואטסאפ: שלושה חילופי דברים, כי שם נשמרות רק 12 הודעות. */
export function recapOf(messages: readonly LiveMessage[]): LiveMessage[] {
  const last = messages.slice(-6);
  while (last.length && last[0].role !== "user") last.shift();
  return last.map((m, i) => ({ role: m.role, content: (i === 0 ? "[בשיחה קולית ב-CRM] " : "") + m.content.slice(0, 600) }));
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
