// אב-טיפוס השיחה החיה: node --experimental-strip-types scripts/gabriela_live_test.ts
import { readFileSync } from "node:fs";
import { chunk, cleanForSpeech, SentenceBuffer, splitMessages } from "../supabase/functions/gabriela-live-llm/speech.ts";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  failed++;
  console.log(`✗ ${name}\n  קיבלנו: ${JSON.stringify(got)}\n  ציפינו: ${JSON.stringify(want)}`);
};

const run = (parts: string[]) => {
  const out: string[] = [];
  const b = new SentenceBuffer((t) => out.push(t));
  parts.forEach((p) => b.push(p));
  b.flush();
  return out;
};
eq("משפט יוצא כשהוא נגמר", run(["רגע, ", "בודקת. יש", " לך שלושה לקוחות"]), ["רגע, בודקת... ", "יש לך שלושה לקוחות "]);
eq("סוף קטע משחרר לפני הכלי", (() => {
  const out: string[] = [];
  const b = new SentenceBuffer((t) => out.push(t));
  b.push("רגע, בודקת.");
  b.push("\n");
  return out;
})(), ["רגע, בודקת... "]);
eq("ההיסטוריה נחתכת בקפיצות", [22, 24, 30].map((n) =>
  splitMessages(Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })).concat({ role: "user", content: "x" }))
    .history[0].content), ["m10", "m10", "m10"]);
eq("מספר עשרוני לא נחתך", run(["המחיר 1.", "5 מיליון"]), ["המחיר 1.5 מיליון... "]);
eq("קישור שנחתך בין חלקים נמחק", run(["הנה https://shuk", "nadlan.co.il/p/1 הנכס"]), ["הנה הנכס... "]);
eq("עיצוב ואימוג'י", cleanForSpeech("*דנה* 🏠 [laughs] כהן").trim(), "דנה כהן");

eq("הוראות המערכת של ElevenLabs אינן נכנסות", splitMessages([
  { role: "system", content: "x" }, { role: "assistant", content: "היי" }, { role: "user", content: "כמה לקוחות" },
  { role: "assistant", content: "שלושה" }, { role: "user", content: "ומי" }, { role: "user", content: "הראשון?" },
]), { history: [{ role: "user", content: "כמה לקוחות" }, { role: "assistant", content: "שלושה" }], userText: "ומי הראשון?" });
eq("שתיקה אינה משפט", splitMessages([{ role: "assistant", content: "היי" }, { role: "user", content: "..." }]).userText, "");
eq("פתיחה ארוכה נשארת כמו שהיא", run(["יש לך שישים ואחד לקוחות פעילים. "]), ["יש לך שישים ואחד לקוחות פעילים. "]);
eq("בלי הודעה", splitMessages(null), { history: [], userText: "" });
eq("צורת החלק", JSON.parse(chunk("a", "m", { content: "x" }).slice(6)).choices[0].delta.content, "x");

const src = readFileSync("supabase/functions/gabriela-live-llm/index.ts", "utf8");
const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
const tools = src.slice(src.indexOf("LIVE_TOOLS:"), src.indexOf("]);", src.indexOf("LIVE_TOOLS:")));
const lookup = readFileSync("supabase/functions/whatsapp-webhook/lookup_turn.ts", "utf8");
const mutating = lookup.slice(lookup.indexOf("const MUTATING_TOOLS"), lookup.indexOf("]);", lookup.indexOf("const MUTATING_TOOLS")));
eq("נמצאה רשימת כלי הכתיבה", mutating.length > 100, true);
for (const [, t] of tools.matchAll(/"([a-z_]+)"/g)) {
  eq(`${t} קיים`, agent.includes(`name: "${t}"`), true);
  eq(`${t} אינו כלי כתיבה`, mutating.includes(`"${t}"`), false);
}
eq("הטוקן לפני הכול", src.indexOf("timingSafeEqual(await") < src.indexOf("req.json()"), true);

console.log(failed ? `${failed} נכשלו` : "הכול עבר");
process.exit(failed ? 1 : 0);
