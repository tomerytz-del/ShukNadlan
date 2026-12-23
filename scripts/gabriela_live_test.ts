// השיחה החיה עם גבריאלה: node --experimental-strip-types scripts/gabriela_live_test.ts
import { readFileSync } from "node:fs";
import { liveItems, pickCards, said } from "../supabase/functions/gabriela-live-llm/items.ts";
import { agendaCut } from "../supabase/functions/whatsapp-webhook/agenda-cut.ts";
import { agendaCards, boardCards, clientCard, OPEN_CARD_TOOL, propertyCard } from "../supabase/functions/whatsapp-webhook/live-screen.ts";
import { boardRowId } from "../supabase/functions/whatsapp-webhook/board-listings.ts";
import { chunk, cleanForSpeech, recapOf, SentenceBuffer, splitMessages } from "../supabase/functions/gabriela-live-llm/speech.ts";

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
eq("משפט יוצא כשהוא נגמר", run(["רגע, ", "בודקת. יש", " לך שלושה לקוחות"]), ["רגע, בודקת. ", "יש לך שלושה לקוחות "]);
eq("סוף קטע משחרר לפני הכלי", (() => {
  const out: string[] = [];
  const b = new SentenceBuffer((t) => out.push(t));
  b.push("רגע, בודקת.");
  b.push("\n");
  return out;
})(), ["רגע, בודקת. "]);
eq("ההיסטוריה נחתכת בקפיצות", [22, 24, 30].map((n) =>
  splitMessages(Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })).concat({ role: "user", content: "x" }))
    .history[0].content), ["m10", "m10", "m10"]);
eq("מספר עשרוני לא נחתך", run(["המחיר 1.", "5 מיליון"]), ["המחיר 1.5 מיליון "]);
eq("קישור שנחתך בין חלקים נמחק", run(["הנה https://shuk", "nadlan.co.il/p/1 הנכס"]), ["הנה הנכס "]);
eq("עיצוב ואימוג'י", cleanForSpeech("*דנה* 🏠 [laughs] כהן").trim(), "דנה כהן");

eq("הוראות המערכת של ElevenLabs אינן נכנסות", splitMessages([
  { role: "system", content: "x" }, { role: "assistant", content: "היי" }, { role: "user", content: "כמה לקוחות" },
  { role: "assistant", content: "שלושה" }, { role: "user", content: "ומי" }, { role: "user", content: "הראשון?" },
]), { history: [{ role: "user", content: "כמה לקוחות" }, { role: "assistant", content: "שלושה" }], userText: "ומי הראשון?" });
eq("שתיקה אינה משפט", splitMessages([{ role: "assistant", content: "היי" }, { role: "user", content: "..." }]).userText, "");
eq("בלי הודעה", splitMessages(null), { history: [], userText: "" });
eq("צורת החלק", JSON.parse(chunk("a", "m", { content: "x" }).slice(6)).choices[0].delta.content, "x");

const src = readFileSync("supabase/functions/gabriela-live-llm/index.ts", "utf8");
const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
const tools = src.slice(src.indexOf("LIVE_TOOLS:"), src.indexOf("]);", src.indexOf("LIVE_TOOLS:")));
const lookup = readFileSync("supabase/functions/whatsapp-webhook/lookup_turn.ts", "utf8");
const mutating = lookup.slice(lookup.indexOf("const MUTATING_TOOLS"), lookup.indexOf("]);", lookup.indexOf("const MUTATING_TOOLS")));
eq("נמצאה רשימת כלי הכתיבה", mutating.length > 100, true);
for (const [, t] of tools.matchAll(/"([a-z_]+)"/g)) {
  eq(`${t} קיים`, t === OPEN_CARD_TOOL.name || agent.includes(`name: "${t}"`), true);
  eq(`${t} אינו כלי כתיבה`, mutating.includes(`"${t}"`), false);
}
eq("הטוקן לפני הכול", src.indexOf("timingSafeEqual(await") < src.indexOf("req.json()"), true);

// מה שמוצג במסך
const SITE = "https://shuknadlan.co.il";
eq("כרטיס אחד לקישור, ורק https", liveItems([
  { title: "*דירה*  בעפולה", label: "פתיחה", url: SITE + "/p/1" }, { title: "כפול", label: "פתיחה", url: SITE + "/p/1" },
  { title: "רע", label: "x", url: "javascript:alert(1)" },
]).map((c) => c.title), ["דירה בעפולה"]);
// 23.12.2026: חמש מודעות מיד2 לא עלו למסך, ודירה הופיעה בשם "איזה נכס לפתוח?"
const adLine = "יד2 - דירה - 4 חדרים - 110 מ״ר - להשכרה - 4,700 ₪ לחודש - ירד מ-5,200 ₪ - לב העמק - עפולה";
eq("מודעה מהלוח: השורה המלאה, בלי הדרישות", boardCards({ kind: "list", body: "x", button: "b", section: "s",
  rows: [{ id: boardRowId("https://www.yad2.co.il/item/abc")!, title: "יד2 - 4 חדרים", description: adLine.slice(0, 72) }, { id: "zzz", title: "זר" }],
}, [adLine + " - צוין במודעה: מעלית"]), [{ title: "דירה · 4 חדרים · 110 מ״ר · להשכרה · 4,700 ₪ לחודש · ירד מ-5,200 ₪ · לב העמק · עפולה", label: "פתיחה ביד2", url: "https://www.yad2.co.il/item/abc" }]);
eq("מודעה אחת", boardCards({ kind: "cta", body: "כותרת\n" + adLine, label: "פתיחה ביד2", url: "https://www.yad2.co.il/item/abc" }, [])[0].title.startsWith("דירה · 4 חדרים"), true);
const flat12 = propertyCard({ id: "p1", address: "לשם 12", city: "עפולה", rooms: 4, price: 1450000 }, SITE);
eq("נכס בשם שלו", flat12, { title: "לשם 12, עפולה · 4 חדרים · 1,450,000 ₪", label: "לכרטיס", url: SITE + "/crm?goto=accProperties&property=p1" });
eq("נכס של אחר/ת נפתח בדף הציבורי", propertyCard({ property_id: "p2", source: "market", title: "חנות", price: 80 }, SITE), { title: "חנות", label: "לדף הנכס", url: SITE + "/property?id=p2" });
eq("לקוח/ה עולה רק כשהשם המלא נאמר", ["מצאתי לרהב דרור מגל 68", "ורהב, מחפש", "רהב דרור מגלן"].map((a) => said("רהב דרור-מגל", a)), [true, false, false]);
const onScreen = liveItems([flat12, propertyCard({ id: "p3", address: "לשם 2", city: "עפולה" }, SITE), clientCard("c1", "לקוח/ה · רהב דרור מגל", SITE)]);
eq("מה לפתוח", ["לשם 12", "לשם", "רהב", "הרצל 3"].map((q) => pickCards(onScreen, q).length), [1, 2, 1, 0]);
for (const f of ["toolListClients", "toolClientMatches", "toolPropertyMatches", "toolListProperties", "agentPropertySearch", "toolListLeads", "toolAgendaList", "toolListShowings"]) {
  const at = agent.indexOf(`async function ${f}(`);
  eq(`${f} כותב למסך`, at > 0 && agent.slice(at, agent.indexOf("\nasync function ", at + 9)).includes("ctx.screen?.push("), true);
}
eq("בלי סוכן/ת ברירת מחדל", src.includes("GABRIELA_LIVE_TEST_AGENT"), false);

// היומן: 47 באיחור ופגישה אחת היום. עד 23.12.2026 הפגישה של היום נחתכה
const now = Date.parse("2026-12-23T10:00:00Z");
const day = (n: number) => new Date(now + n * 864e5).toISOString();
const diary = [...Array.from({ length: 47 }, (_, i) => ({ id: `l${i}`, due_at: day(i - 50) })), { id: "today", due_at: day(0.1) }, { id: "none", due_at: null }];
const cutDiary = agendaCut(diary, now, 40);
eq("החיתוך שומר את היום ואת האיחורים האחרונים", [cutDiary.rows.length, cutDiary.rows[0].id, cutDiary.rows.at(-1)!.id, cutDiary.total, cutDiary.overdue], [40, "l8", "today", 49, 47]);
eq("רשימה קצרה נשארת כמו שהיא", agendaCut(diary.slice(-2), now, 40).rows.map((r) => r.id), ["today", "none"]);
const cards = liveItems(agendaCards(
  [{ item_id: "1", title: "ישן", when: "3.11", overdue: true }, { item_id: "2", title: "חדש", when: "15.12", overdue: true }, { item_id: "3", title: "פגישה", when: "היום 18:00" }],
  [{ client_name: "דנה", when: "מחר 10:00", client_id: "c1", closed: false }, { client_name: "דנה", when: "מחר 16:00", client_id: "c1", closed: false }, { client_name: "סגור", when: "", client_id: "c2", closed: true }],
  SITE,
));
eq("כרטיסי היומן: מה שלפנינו, ואז האיחור החדש", cards.map((c) => c.title), ["סיור · דנה · מחר 10:00, מחר 16:00", "פגישה · היום 18:00", "חדש · 15.12 · באיחור", "ישן · 3.11 · באיחור"]);
eq("כרטיס יומן פותח את הפריט", cards[1].url, "https://shuknadlan.co.il/crm?goto=accAgenda&agenda=3");
eq("המסך רק בשיחה החיה, ומה שבו אינו נשלח בוואטסאפ", [src.includes("outbox: [],"), agent.includes("outbox.push(...agendaCards"),
  readFileSync("supabase/functions/whatsapp-webhook/index.ts", "utf8").includes("screen:")], [true, false, false]);

// מה שעובר לוואטסאפ: עד שלושה חילופי דברים, מתחיל בסוכן/ת, עם סימון
const recap = recapOf(Array.from({ length: 9 }, (_, i) => ({ role: i % 2 ? "user" : "assistant", content: `m${i}` })));
eq("סיכום לוואטסאפ", [recap[0].role, recap[0].content, recap.length], ["user", "[בשיחה קולית ב-CRM] m3", 6]);

// הסדר בפתיחה: זיהוי, מתג, מסלול, תקרה, ורק אז ElevenLabs
const session = readFileSync("supabase/functions/gabriela-live-session/index.ts", "utf8");
const order = ["auth.getUser()", "if (!liveOn(", "if (!paidSubscriptionOk(", 'rpc("gabriela_live_start"', "await signedUrl()"].map((x) => session.indexOf(x));
eq("סדר הגייטים", order.every((n, i) => n > 0 && (!i || n > order[i - 1])), true);

// הגרסה של ה-SDK ושל ה-worklets
const client = readFileSync("assets/crm-live.js", "utf8");
const versions = new Set([...client.matchAll(/(?:@elevenlabs\/client|elevenlabs-client)@([\d.]+)/g)].map((m) => m[1]));
eq("אותה גרסה", versions.size, 1);
for (const f of ["rawAudioProcessor", "audioConcatProcessor"]) {
  eq(f, readFileSync(`vendor/elevenlabs-client@${[...versions][0]}/${f}.js`, "utf8").length > 500, true);
}

console.log(failed ? `${failed} נכשלו` : "הכול עבר");
process.exit(failed ? 1 : 0);
