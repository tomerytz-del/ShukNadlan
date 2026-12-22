// מה שיוצא מגבריאלה אל הקול בשיחה חיה, ומה שמגיע מ-ElevenLabs אליה.
// בקובץ נפרד כדי שהבדיקה תרוץ בלי לטעון את agent.ts. docs/gabriela-live-crm-plan.md

/** מנקה משפט שיוקרא: בלי עיצוב, אימוג'י, קישורים והוראות לקול בסוגריים מרובעים. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/\[([^\]\n]*)\]\((?:https?:)?[^)\s]*\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\[[^\]\n]*\]/g, " ")
    .replace(/<[^>\n]*>/g, " ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[\u200d\ufe0f\u20e3*_~`#]/g, "")
    .replace(/^\s*([-•·]|\d+[.)])\s+/gm, "")
    .replace(/[ \t]+/g, " ");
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
    if (text) all.push({ role: m.role, content: text });
  }
  // מה שנאמר מאז התשובה האחרונה הוא התור הנוכחי, גם כשהתמלול פיצל אותו
  const tail: string[] = [];
  while (all.length && all[all.length - 1].role === "user") tail.unshift(all.pop()!.content);
  const history = all.slice(-limit);
  while (history.length && history[0].role !== "user") history.shift();
  return { history, userText: tail.join(" ") };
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
