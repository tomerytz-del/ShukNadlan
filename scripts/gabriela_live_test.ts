// השיחה החיה עם גבריאלה: node --experimental-strip-types scripts/gabriela_live_test.ts
import { readFileSync } from "node:fs";
import { actionsNote, asManyAsSaid, filesNote, knownNote, liveItems, openQuestion, pickCards, resumeNote, said, spokenFirst } from "../supabase/functions/gabriela-live-llm/items.ts";
import { CMA_OFFER, cmaAskLine, cmaCard, cmaEmpty, cmaMatches, cmaPlace, factNote, mergeNotes, notesText, sameSubject, similarDeals } from "../supabase/functions/whatsapp-webhook/cma-live.ts";
import { cmaRequestId, cmaRequestText } from "../supabase/functions/whatsapp-webhook/cma-request.ts";
import { agendaCut } from "../supabase/functions/whatsapp-webhook/agenda-cut.ts";
import { agendaCards, allClientsCard, clientCard, formCard, OPEN_CARD_TOOL, OPEN_FORM_TOOL, propertyCard, totalsIn } from "../supabase/functions/whatsapp-webhook/live-screen.ts";
import { agentToolMutates } from "../supabase/functions/whatsapp-webhook/lookup_turn.ts";
import { agreementAskLine, asksAgain, namedInQuestion, plainSaveQuestion, savedSentence, alreadyDone, changedList, CHECKED_BEFORE_YES, confirmedInput, isAssent, isCancel, LIVE_READS, LIVE_WRITES, outboxCards, requestAfterYes, sameInput, savedCards, savesSomething, within } from "../supabase/functions/whatsapp-webhook/live-actions.ts";
import { skipOtpWarned, templateFor } from "../supabase/functions/_shared/agreement-build.ts";
import { boardStatusFields, presentBoardListings } from "../supabase/functions/whatsapp-webhook/board-listings.ts";
import { demandCard } from "../supabase/functions/whatsapp-webhook/demand-matches.ts";
import { chunk, cleanForSpeech, fillerReply, forVoice, lastMinute, questionText, recapOf, RESUME_TEXT, SentenceBuffer, SpokenLimit, splitMessages } from "../supabase/functions/gabriela-live-llm/speech.ts";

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
const spokenOf = (text: string, tools = 1) => {
  const l = new SpokenLimit();
  return run([text]).filter((t) => l.take(t, tools)).join("").trim();
};
// 23.12.2026: חמישה משפטים אחרי הנחיה לשניים, והסוכן קטע אותה פעמיים
eq("שני משפטים, ונקודתיים אינן משפט", spokenOf("יש 54 מודעות. שלוש מהטובות: אחת ב-3,980. כולן בלי תיווך. יש גם שש התאמות."), "יש 54 מודעות. שלוש מהטובות: אחת ב-3,980.");
eq("אחרי כלי סופרים מחדש", (() => {
  const l = new SpokenLimit();
  return [l.take("רגע.", 0), l.take("בודקת.", 0), l.take("עוד.", 0), l.take("מצאתי.", 1)];
})(), [true, true, false, true]);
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
]), { history: [{ role: "user", content: "כמה לקוחות" }, { role: "assistant", content: "שלושה" }], userText: "ומי הראשון?", turn: 2, asked: false, reply: "שלושה", again: false, resuming: false, all: [{ role: "assistant", content: "היי" }, { role: "user", content: "כמה לקוחות" }, { role: "assistant", content: "שלושה" }] });
eq("שתיקה אינה משפט", splitMessages([{ role: "assistant", content: "היי" }, { role: "user", content: "..." }]).userText, "");
eq("בלי הודעה", splitMessages(null), { history: [], userText: "", turn: 0, asked: false, reply: "", again: false, resuming: false, all: [] });
eq("צורת החלק", JSON.parse(chunk("a", "m", { content: "x" }).slice(6)).choices[0].delta.content, "x");

const src = readFileSync("supabase/functions/gabriela-live-llm/index.ts", "utf8");
const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
const cmaLive = readFileSync("supabase/functions/whatsapp-webhook/cma-live.ts", "utf8");
const lookup = readFileSync("supabase/functions/whatsapp-webhook/lookup_turn.ts", "utf8");
const mutating = lookup.slice(lookup.indexOf("const MUTATING_TOOLS"), lookup.indexOf("]);", lookup.indexOf("const MUTATING_TOOLS")));
eq("נמצאה רשימת כלי הכתיבה", mutating.length > 100, true);
for (const t of LIVE_READS) {
  eq(`${t} קיים`, t === OPEN_CARD_TOOL.name || t === OPEN_FORM_TOOL.name || (agent + cmaLive).includes(`name: "${t}"`), true);
  eq(`${t} אינו כלי כתיבה`, mutating.includes(`"${t}"`), false);
}
// שמירה בקול: רק ברשימה, ורק אחרי "כן"
for (const t of LIVE_WRITES) {
  if (!/^(ask_mentor|request_review|cma_send_whatsapp)$/.test(t)) eq(`${t} ברשימת הכלים שכותבים`, agentToolMutates(t), true);
  eq(`${t} קיים`, (agent + cmaLive).includes(`name: "${t}"`), true);
  eq(`${t} אינו רץ ישר`, savesSomething(t, { level: "office", action: "enable" }), true);
  if (!/^(update_profile|whatsapp_alerts|voice_replies|set_address_gender|ask_mentor|request_review|discard_pending_images|cma_send_whatsapp)$/.test(t)) eq(`${t} מרענן רשימה`, !!changedList(t), true);
}
for (const t of ["create_property_video", "cancel_agreement", "reissue_agreement", "invite_team_member", "manage_images", "login_email_change_request", "phone_change_request"]) {
  eq(`${t} חסום בקול`, LIVE_WRITES.has(t) || LIVE_READS.includes(t), false);
}
for (const t of ["כן", "כן, תשמרי", "אוקיי מעולה", "יאללה", "כן, תקבעי את הפגישה", "או קיי", "אין בעיה, תפרסמי", "כן, תקפיצי", "חיובי.", "כן, כן, כן, אני מאשר.", "כן, תצרפי את התמונות", "אה, כן.", "אהה, אוקיי, כן.", "אמ, כן", "כן, אני כבר אישרתי את זה. פשוט תעדכני.", "כן, אני מאשר ל-לעדכן"]) eq(`אישור: ${t}`, isAssent(t), true);
for (const t of ["לא", "כן, אבל ב-4,200", "כן, רגע", "כן, ותוסיפי גם ממ״ד", "תשני את המחיר", "אה", "מה?", "כן, בחמש ולא בשש", "תבטלי", "כן, תבטלי", "כן, בשלושת אלפים", "כן, בלי לפרסם", "מה לשמור?", "למה לשמור", "מתי תקבעי", "זה", "אני", "כן, אני רוצה גם מחסן", "העליתי 8 תמונות"]) eq(`לא אישור: ${t}`, isAssent(t), false);
// 27.12.2026: "כן" ואחריו בקשה נפרדת קיבל שוב את אותה שאלה
const CLIENT = [{ tool: "update_client", input: {} }];
for (const t of ["כן, ותעשי עוד הפעם בדיקה ואני רוצה לראות איזה אפשרויות יש ביד שתיים רק.", "כן, ותחפשי לו דירות ביד 2", "כן, תשמרי ואז תראי לי את ההתאמות שלו", "כן, תמצאי לו גם משהו בגבעת המורה?", "כן, ותפתחי לו מיניסייט", "מעולה, ותקבעי לו פגישה מחר בחמש"]) {
  eq(`כן ובקשה: ${t}`, !!requestAfterYes(t, CLIENT), true);
}
for (const t of ["כן", "כן, אבל תחפשי ב-4,200", "כן, ותבדקי שוב את הטלפון", "כן, ותבדקי שוב", "כן, ותראי שזה בקומה שלוש", "כן, ותחפשי עד מיליון וחצי", "כן, ותוסיפי גם ממ״ד", "כן, בשלושת אלפים", "לא, תחפשי לו דירות", "כן, תחפשי לו דירות ולא לשמור", "תחפשי לו דירות", "כן? תחפשי לו דירות", "כן, ותגידי לי שוב מה שומרים", "כן, רגע, תראי לי מה כתבת", "כן, ותראי לי מה הטלפון", "כן, תבדקי לי את הקומה", "כן, תראי הוא רוצה חמישה חדרים", "כן תראי זה בקומה חמש", "כן, תראי לי דירות והוא רוצה חמישה חדרים"]) {
  eq(`לא כן ובקשה: ${t}`, requestAfterYes(t, CLIENT), null);
}
eq("פגישה שמחכה לאישור, ותיקון שלה", requestAfterYes("כן, ותקבעי פגישה בחמש", [{ tool: "agenda_add", input: {} }]), null);
for (const [t, want] of [["1,450,000?", "מיליון ו-450 אלף?"], ["בין 1,400,000 ל-1,500,000. ", "בין מיליון ו-400 אלף למיליון וחצי. "], ["כ-1,090,000 שקל", "כמיליון ו-90 אלף שקל"], ["ב-2,000,000", "בשני מיליון"], ["ב-3,001,000", "ב-3 מיליון ואלף"], ["1,447,500", "מיליון 447 אלף ו-500"], ["ב-450,000", "ב-450,000"], ["במליון", "במיליון"], ["054-692-9991", "054-692-9991"]]) {
  const heard = forVoice(t);
  eq(`סכום בקול: ${t}`, splitMessages([{ role: "assistant", content: heard }]).all[0].content, want.trim());
  eq(`מיליון מנוקד: ${t}`, /מי?ליון/.test(heard), false);
}
eq("כמה מילות ביניים הן תשובה אחת", splitMessages([{ role: "user", content: "נכס" }, { role: "assistant", content: "אוקיי... בודקת..." }, { role: "assistant", content: "לשמור?" }, { role: "user", content: "כן" }]).turn, 1);
const ask = (q: string, u: string) => splitMessages([{ role: "assistant", content: "היי" }, { role: "user", content: "נכס" }, { role: "assistant", content: q }, { role: "user", content: u }]);
eq("שאלה שנקטעה לא נשמעה", [ask("לשמור?", "כן").asked, ask("לשמור דירת...", "כן").asked, ask("לשמור?", "כן").turn], [true, false, 2]);
{
  const after = (...more: string[]) => {
    const r = splitMessages(["היי", "נכס", "אוקיי, רגע... לשמור?", ...more].map((content, i) => ({ role: i % 2 ? "user" : "assistant", content })));
    return [r.turn, r.asked, questionText(r.reply)];
  };
  eq("רגע ומה השאלה: מה שנשאל עדיין מחכה", [
    after("רגע", "בסדר, אני מחכה.", "כן"), after("מה השאלה?", "אוקיי, רגע... שאלתי: לשמור?", "כן"),
    after("רגע", "נשארה לנו בערך דקה. בסדר, אני מחכה.", "מה שאלת?", "שאלתי: לש...", "כן"),
  ], Array(3).fill([2, true, "לשמור?"]));
  const again = (...m: string[]) => splitMessages(["היי", "נכס", "לשמור?", ...m].map((content, i) => ({ role: i % 2 ? "user" : "assistant", content }))).again;
  eq("אוקיי אחרי אני מחכה: שואלים שוב", [again("רגע", "בסדר, אני מחכה.", "אוקיי, טוב"), again("רגע", "בסדר, אני מחכה.", "כן"), again("אוקיי"), again("מה השאלה?")], [true, false, false, true]);
  const split = (...m: [string, string][]) => { const r = splitMessages(m.map(([role, content]) => ({ role, content }))); return [r.turn, r.asked, questionText(r.reply)]; };
  eq("מילת ביניים בהודעה נפרדת, ושתיקה", [
    split(["assistant", "לשמור?"], ["user", "מה?"], ["assistant", "אוקיי, רגע..."], ["assistant", "שאלתי: לשמור?"], ["user", "כן"]),
    split(["assistant", "לשמור?"], ["assistant", "אני כאן, אפשר להמשיך."], ["user", "מה השאלה?"]),
  ], [[1, true, "לשמור?"], [1, true, "לשמור?"]]);
  eq("תשובה של המודל שמזכירה את הסימן היא תור", after("ב-5,000", "תיקנתי. שאלתי: לעדכן ל-5,000?", "כן"), [3, true, "תיקנתי. שאלתי: לעדכן ל-5,000?"]);
  eq("תשובה אחרת היא תור", after("כמה לידים?", "שלושה.", "כן"), [3, false, "שלושה."]);
}
eq("רגע לפני התשובה אינו תשובה נוספת", splitMessages([{ role: "user", content: "נכס" }, { role: "assistant", content: "רגע..." }, { role: "assistant", content: "לשמור?" }, { role: "user", content: "כן" }]).turn, 1);
eq("רק מה שנשאל לפני רגע מחכה", [2, 3].map((n) => actionsNote([{ tool: "create_client", input: { full_name: "דנה" }, status: "pending", turn: 1, claimed_turn: null, result: null }], n).includes("דנה")), [true, false]);
eq("שלושה משפטים כשמחכים לאישור", (() => {
  const l = new SpokenLimit();
  l.allow(3);
  return [1, 2, 3, 4].map(() => l.take("משפט.", 1));
})(), [true, true, true, false]);
eq("קישור הופך לכרטיס, וכפתור תשובה לא", outboxCards([{ kind: "cta", body: "x", label: "📤 שליחה לזמיר", url: "https://a/w/1" }, { kind: "buttons", body: "x", buttons: [] }]).length, 1);
eq("כרטיס רק למה שנשמר", [savedCards({ ok: true, client_id: "c", full_name: "דנה" }, "https://s")[0]?.url, savedCards({ ok: false, client_id: "c", full_name: "דנה" }, "").length], ["https://s/crm?goto=accClients&client=c", 0]);
eq("תבטלי הוא אישור רק לביטול", isAssent("כן, תבטלי", true), true);
eq("מה נחשב ביטול", [isCancel("set_property_status", { status: "active" }), isCancel("set_property_status", { status: "archived" }), isCancel("agenda_update", { action: "reschedule" }), isCancel("cancel_showing", {})], [false, true, false, true]);
eq("ביטול סיור מודיע למי שתיאם, אלא אם ביקשו שלא", [{}, { notify_targets: false }].map((i) => confirmedInput("cancel_showing", i).notify_targets), [true, false]);
const note = (o: object) => actionsNote([{ tool: "create_client", input: {}, status: "done", turn: 1, claimed_turn: 2, result: { ok: true }, ...o }], 3);
eq("כישלון אינו בוצע", [note({}).includes("כבר בוצע"), note({ result: { ok: false } }).includes("כבר בוצע"), note({ result: { ok: false } }).includes("נכשל (")], [true, false, true]);
eq("תיקון שהגיע אחרי הכן", note({ claimed_turn: 3 }).includes("לפני שהמשפט נגמר"), true);
eq("הטופס נפתח על השכרה", formCard("property", "", "rent")!.url.endsWith("&deal=rent"), true);
eq("סוג עסקה רק לנכס", formCard("client", "", "rent")!.url.includes("deal"), false);

// 24.12.2026: ביקשו שלוש מודעות מיד2, ועלו 16 כרטיסים
{
  const mk = (n: number, label: string, base: number) => Array.from({ length: n }, (_, i) => ({ title: `דירה · ${(base + i * 10).toLocaleString("en-US")} ₪`, label, url: `https://s/${label}${i}` }));
  const all = [...mk(11, "לדף הנכס", 4000), ...mk(5, "פתיחה ביד2", 3980)];
  const show = (u: string, a: string) => asManyAsSaid(all, u, a).map((i) => i.label);
  eq("שלוש מודעות", show("תמצאי שלוש מודעות", "מצאתי שלוש מודעות. הראשונה ב-3,990."), ["פתיחה ביד2", "פתיחה ביד2", "פתיחה ביד2"]);
  eq("חמש התאמות", show("יש דירה במאגר?", "יש חמש התאמות מלאות. למשל ב-4,100.").length, 5);
  const mixed = [...mk(2, "לכרטיס", 4000), ...mk(3, "לדף הנכס", 5000)];
  const lots = Array.from({ length: 37 }, (_, n) => ({ title: `רחוב ${n} · 1,000,000 ₪`, label: n < 32 ? "לדף הנכס" : "פתיחה ביד2", url: `https://x.co/${n}` }));
  eq("סך הכול אינו בחירה", asManyAsSaid(lots, "תמצאי לו דירות", "מצאתי 27 דירות, למשל ב-1,000,000.").length, 37);
  eq("סך הכול קטן", [[], [8]].map((t) => asManyAsSaid(lots.slice(24), "תמצאי לו דירות", "מצאתי 8 דירות.", new Set(t as number[])).length), [8, 13]);
  eq("סך הכול מקונן", totalsIn({ results: [{ result: { matches_now: { total: 8 } } }] }), [8]);
  eq("ביקשו מספר גדול", asManyAsSaid(lots, "תראי לי 12 דירות", "הנה.").length, 12);
  eq("חמש משני סוגים", asManyAsSaid(mixed, "מה יש", "יש חמש התאמות, למשל ב-4,000.").length, 5);
  eq("בלי מספר אין חיתוך", show("מה יש", "יש כמה.").length, 16);
  eq("4 חדרים אינו מספר תוצאות", show("דירת 4 חדרים", "יש כמה.").length, 16);
}
const ID = "11111111-1111-4111-8111-111111111111";
eq("הלקוח שכבר נמצא", knownNote([{ title: "אבירם · לקוח/ה", label: "", url: `https://s/crm?goto=accClients&client=${ID}` }, { title: "x", label: "", url: "https://yad2" }]).includes(`אבירם · לקוח/ה | client_id=${ID}`), true);

// 24.12.2026: לקוח אחד נשמר רק בניסיון החמישי. הבדיקה לפני "לשמור?" רצה בלי אישור, ולכן אסור שתכתוב
for (const t of CHECKED_BEFORE_YES) {
  const fn = agent.match(new RegExp(`case "${t}":\\s+return await (\\w+)`))![1];
  const at = agent.indexOf(`async function ${fn}(`);
  const body = agent.slice(at, agent.indexOf("\n}\n", at));
  const stop = body.search(/if \(ctx\.dryRun\) return (?:\{ ok: true|await check\w*Import)/);
  const write = body.search(/\.(insert|update|upsert|delete)\(|runImportJob\(|runLeadImport\(|takeImagesForNewProperty|agent_showcase_add_properties|clientFollowupPlan\(|property_images_append|runExternalUpload\(|sendCmaReport\(/);
  eq(`${t} עוצר לפני הכתיבה הראשונה`, [LIVE_WRITES.has(t), stop > 0 && stop < write], [true, true]);
}
eq("נשארה דקה, פעם אחת", [lastMinute(90_000, []), lastMinute(60_000, []), lastMinute(20_000, []), lastMinute(-1, []), lastMinute(50_000, [{ role: "assistant", content: "נשארה לנו בערך דקה. לשמור?" }])],
  ["", "נשארה לנו בערך דקה. ", "עוד רגע נגמר לנו הזמן. ", "", ""]);
const back = splitMessages([{ role: "assistant", content: "היי" }, { role: "user", content: RESUME_TEXT }, { role: "user", content: "כן" }]);
eq("דיברו לפני שהיא סיכמה", [back.userText, back.resuming], ["כן", true]);
eq("הסימן לא נשאר בהיסטוריה", splitMessages([{ role: "user", content: RESUME_TEXT }, { role: "assistant", content: "עצרנו בדנה" }, { role: "user", content: "כן" }]).history.length, 1);
const cut = { actions: [
  { tool: "create_client", input: { full_name: "דנה" }, status: "pending", turn: 1, claimed_turn: null, result: null },
  { tool: "agenda_add", input: {}, status: "done", turn: 1, claimed_turn: 2, result: { ok: true, title: "פגישה" } },
] };
eq("מה שחיכה לאישור חוזר כשאלה, ורק במשפט הראשון", [true, false].map((f) => resumeNote(cut, f)).map((n) => [n.includes("דנה"), n.includes("לקרוא עכשיו"), n.includes("פגישה")]), [[true, true, true], [false, false, true]]);
// 26.12.2026: אחרי ניתוק היו חמש שניות של שקט עד שהמודל חזר לשאלה שכבר נשאלה
const cutAt = (content: string, extra = {}, actions: unknown[] = []) =>
  // deno-lint-ignore no-explicit-any
  openQuestion({ messages: [{ role: "user", content: "תוסיפי את דנה" }, { role: "assistant", content, ...extra }], actions } as any);
const wait1 = [cut.actions[0]];
eq("ממשיכים בשאלה שנקטעה, ובלי לחזור על מה שכבר לא נכון", [
  cutAt("לשמור את דנה?", { staged: true }, wait1)?.text, cutAt("נשארה לנו בערך דקה. לאיזה נכס?")?.text, cutAt("ממשיכים. לאיזה נכס?")?.text,
], ["ממשיכים. לשמור את דנה?", "ממשיכים. לאיזה נכס?", "ממשיכים. לאיזה נכס?"]);
eq("מה שמחכה חוזר עם השאלה עליו", cutAt("לשמור את דנה?", { staged: true }, cut.actions)?.pending.map((a) => a.tool), ["create_client"]);
eq("שאלה על דבר אחר, פעולה באמצע, בלי שאלה, או שכבר ענו: המודל", [
  cutAt("ובאיזו עיר?", {}, wait1), cutAt("לשמור?", { staged: true }), cutAt("לשמור?", {}, [{ ...wait1[0], status: "running" }]), cutAt("שמרתי את דנה."),
  openQuestion({ messages: [{ role: "assistant", content: "לשמור?" }, { role: "user", content: "כן" }] }), openQuestion({}),
  cutAt("לקבוע ל-14:20?", { staged: true }, [{ ...wait1[0], tool: "agenda_add", input: { in_minutes: 20 } }]),
], [null, null, null, null, null, null, null]);
eq("המשך שיחה: אותו משפט בדפדפן ובשרת", readFileSync("assets/crm-live.js", "utf8").includes(`RESUME_TEXT = '${RESUME_TEXT}'`), true);

// 24.12.2026: ארבע מחמש בקשות היו להוסיף משהו, ובכולן היא סירבה
const crmJs = readFileSync("assets/crm.js", "utf8");
const goto_ = crmJs.slice(crmJs.indexOf("function handleGotoParam("), crmJs.indexOf("function openBlankForm("));
// deno-lint-ignore no-explicit-any
for (const f of (OPEN_FORM_TOOL.input_schema.properties as any).form.enum as string[]) {
  const q = new URL(formCard(f, "https://shuknadlan.co.il")!.url).searchParams;
  eq(`הטופס ${f} מטופל ב-CRM`, goto_.split("\n").some((l) => l.includes(`raw === '${q.get("goto")}'`) && l.includes(`focus === '${q.get("focus")}'`) && l.includes("openBlankForm(")), true);
}
eq("טופס שאינו ברשימה", [formCard("x", ""), formCard("constructor", "")], [null, null]);
eq("הטוקן לפני הכול", src.indexOf("timingSafeEqual(await") < src.indexOf("req.json()"), true);

// 25.12.2026: "תחפשי לו התאמות" קיבל שוב את שאלת התקציב שכבר נשמר
{
  const saved = (max: number, tool = "update_client") => ({ tool, input: { client_id: "c", max_price: max }, status: "done", result: { ok: true } });
  const upd = (max: number) => ({ max_price: max, client_id: "c", description: "" });
  eq("כבר נשמר, ורק מול הפעם האחרונה", [
    alreadyDone([saved(5000)], "update_client", upd(5000)), alreadyDone([saved(5000)], "update_client", upd(6000)),
    alreadyDone([saved(5000), saved(6000)], "update_client", upd(5000)), alreadyDone([{ ...saved(5000), result: { ok: false } }], "update_client", upd(5000)),
    alreadyDone([{ ...saved(5000), input: { ...upd(5000), description: "א" } }], "update_client", { ...upd(5000), description: "ב" }),
    alreadyDone([saved(5000, "agenda_add")], "agenda_add", upd(5000)),
    alreadyDone([saved(5000, "attach_images")], "attach_images", upd(5000)),
    alreadyDone([{ ...saved(5000), input: { ...upd(5000), min_price: 3000 } }], "update_client", { client_id: "c", max_price: "5000" }),
    alreadyDone([saved(5000)], "update_client", { ...upd(5000), min_price: 3000 }), alreadyDone([saved(5000)], "update_client", { client_id: "c" }),
    alreadyDone([saved(5000)], "update_client", { ...upd(5000), client_id: "d" }), within({ full_name: "רון", phone: "2" }, { full_name: "דנה", phone: "1" }),
  ], [true, false, false, false, false, false, false, true, false, false, false, false]);
  eq("אותה פעולה גם בניסוח אחר של התיאור", [sameInput({ price: 50, description: "שלושה חדרים" }, { description: "מחולק לשלושה", price: 50 }), sameInput({ price: 50 }, { price: 60 })], [true, false]);
}
eq("קבצים שהועלו", [filesNote(0, []), filesNote(8, []).includes("8 תמונות"), filesNote(1, []).includes("תמונה אחת"), filesNote(0, [{ id: "u1" }]).includes("u1")], ["", true, true, true]);

// מה שמוצג במסך
const SITE = "https://shuknadlan.co.il";
eq("כרטיס אחד לקישור, ורק https", liveItems([
  { title: "*דירה*  בעפולה", label: "פתיחה", url: SITE + "/p/1" }, { title: "כפול", label: "פתיחה", url: SITE + "/p/1" },
  { title: "רע", label: "x", url: "javascript:alert(1)" },
]).map((c) => c.title), ["דירה בעפולה"]);
// 23.12.2026: חמש מודעות מיד2 לא עלו למסך, ודירה הופיעה בשם "איזה נכס לפתוח?"
const ad = { id: "11111111-1111-4111-8111-111111111111", source: "yad2", url: "https://www.yad2.co.il/item/abc", property_type: "דירה", rooms: 4,
  size_sqm: 110, deal_type: "rent", price: 4700, neighborhood: "לב העמק", city: "עפולה", features_matched: ["מעלית"] };
// deno-lint-ignore no-explicit-any
eq("מודעה מהלוח בלי תנאי הכותרת", presentBoardListings([ad as any], 1, { buttons: true })!.cards,
  [{ title: "דירה · 4 חדרים · 110 מ״ר · להשכרה · 4,700 ₪ לחודש · לב העמק · עפולה", label: "פתיחה ביד2", url: ad.url }]);
// deno-lint-ignore no-explicit-any
const post = demandCard({ id: ad.id, token: "a".repeat(32), city: "עפולה", dealType: "rent", propertyType: "דירה", rooms: 3, price: null, score: 90, daysAgo: 1, mine: false, noBroker: null } as any, SITE);
eq("פוסט מפייסבוק", post, [{ title: "דירה · 3 חדרים · להשכרה · עפולה · פורסם אתמול", label: "אני פונה", url: `${SITE}/demand?k=${"a".repeat(32)}` }]);
const flat12 = propertyCard({ id: "p1", address: "לשם 12", city: "עפולה", rooms: 4, price: 1450000, price_unit: "סה״כ" }, SITE);
eq("נכס בשם שלו", flat12, { title: "לשם 12, עפולה · 4 חדרים · 1,450,000 ₪", label: "לכרטיס", url: SITE + "/crm?goto=accProperties&property=p1" });
eq("נכס של אחר/ת נפתח בדף הציבורי", propertyCard({ property_id: "p2", source: "market", title: "חנות", price: 8000 }, SITE), { title: "חנות", label: "לדף הנכס", url: SITE + "/property?id=p2" });
eq("מחיר למ״ר אומר זאת", propertyCard({ id: "p", address: "הרצל 3", price: 8000, price_unit: "למ״ר" }, SITE).title, "הרצל 3 · 8,000 ₪ למ״ר");
eq("לקוח/ה עולה רק כשהשם המלא נאמר", ["מצאתי לרהב דרור מגל 68", "ורהב, מחפש", "רהב דרור מגלן"].map((a) => said("רהב דרור-מגל", a)), [true, false, false]);
const onScreen = liveItems([flat12, propertyCard({ id: "p3", address: "לשם 2", city: "עפולה" }, SITE), clientCard("c1", "רהב דרור מגל · לקוח/ה", SITE)]);
eq("מה לפתוח", ["לשם 12", "לשם", "רהב", "הרצל 3", "לשם 4", "לשם 1"].map((q) => pickCards(onScreen, q).length), [1, 2, 1, 0, 0, 0]);
// 23.12.2026: ביקשו מודעות מיד2, ואחד-עשר נכסים אחרים הופיעו מעליהן
const mixed = [["הולנד 5, עפולה · 4,000 ₪ לחודש", "לדף הנכס"], ["דירה · 134 מ״ר · 4,301 ₪ לחודש", "פתיחה ביד2"], ["דירה · 3,980 ₪ לחודש", "פתיחה ביד2"]]
  .map(([title, label], n) => ({ title, label, url: `${SITE}/x${n}` }));
eq("מה שהוזכר ראשון, ואחריו אותו סוג", spokenFirst(mixed, "דירה בעפולה הצעירה ב-3,980 שקל.").map((i) => i.url.at(-1)), ["2", "1", "0"]);
eq("תקציב ומחיר קודם אינם אזכור", spokenFirst(mixed, "שלוש מודעות בתקציב של עד 4,000 שקל, אחת ב-3,980 שקל, שירדה מ-4,000.")[0].url.at(-1), "2");
const drop = (t: string) => spokenFirst([{ title: "רוזמרין · 4,500 ₪", label: "a", url: "1" }, { title: "דירה · 3,980 ₪", label: "b", url: "2" }], t)[0].url;
eq("המחיר הקודם אינו אזכור, והחדש כן", ["ב-3,980, אחרי ירידה מ-4,500.", "ב-3,980 שירד ממחיר של 4,500", "ב-3,980 במקום 4,500", "ירד מ-4,500 ל-3,980", "החל מ-4,500"].map(drop), ["2", "2", "2", "2", "1"]);
eq("לפי רחוב ומספר, ובלי אזכור הסדר נשמר", [spokenFirst(mixed, "הדירה בהולנד 5.")[0], spokenFirst(mixed, "מצאתי שלוש.")[0]].map((i) => i.url.at(-1)), ["0", "0"]);
const asked = [{ role: "user" as const, content: "x" }, { role: "assistant" as const, content: "רוצה שאמשיך?" }];
const told = [asked[0], { role: "assistant" as const, content: "שמתי על המסך." }];
eq("רגע אינו שאלה, ואוקיי אחרי שאלה הוא תשובה", [
  fillerReply("אוקיי, רגע, רגע, רגע.", asked), fillerReply("אוקיי.", asked), fillerReply("אוקיי.", told), fillerReply("רגע, תפתחי את לשם", told), fillerReply("כן", told), fillerReply("כן, רגע", asked), fillerReply("אוקיי", [asked[0], { role: "assistant", content: "לפתוח? הוא על המסך." }]),
].map((r) => r && r.slice(0, 5)), ["בסדר,", null, "אני כ", null, null, null, null]);
eq("בקשה שנקטעה", [
  fillerReply("רגע, רגע, רגע, רגע. אני מבקש...", asked), fillerReply("אני רוצה...", told), fillerReply("אני רוצה", told), fillerReply("בבקשה", told), fillerReply("אני רוצה", asked), fillerReply("כן, אני רוצה", asked), fillerReply("רגע, אני רוצה את לשם", asked),
].map((r) => r && r.slice(0, 7)), ["כן, אני", "כן, אני", null, null, null, null, null]);
for (const f of ["toolListClients", "toolClientMatches", "toolPropertyMatches", "toolListProperties", "toolSearchProperties", "toolListLeads", "toolAgendaList", "toolListShowings"]) {
  const at = agent.indexOf(`async function ${f}(`);
  eq(`${f} כותב למסך`, at > 0 && agent.slice(at, agent.indexOf("\nasync function ", at + 9)).includes("ctx.screen?.push("), true);
}
eq("כל הלקוחות: כרטיס שנפתח ב-CRM", ["כל הלקוחות", "הלקוחות"].map((q) => pickCards(liveItems([allClientsCard(SITE)]), q).map((i) => i.url)[0]), [SITE + "/crm?goto=accClients&focus=all", SITE + "/crm?goto=accClients&focus=all"]);
eq("הכרטיס פותח את כולם, בלי הסינון של קודם", crmJs.includes("focus === 'all' && !clientId) openAllClients()"), true);
eq("אין נתונים מהלוחות: נאמר רק כשביקשו אותם", [/ביקשו במפורש.*אין לנו כרגע נתונים.*לא ביקשו/.test(String(boardStatusFields("unavailable").board_note)), /unavailable[^+]*(?:לא מזכירים|אל תזכירי)/.test(agent)], [true, false]);
eq("בלי סוכן/ת ברירת מחדל", src.includes("GABRIELA_LIVE_TEST_AGENT"), false);

// 29.12.2026: אישור שחוזר על מה שנשאל, ו"מה השאלה?"
{
  const upd = (input: Record<string, unknown>, tool = "update_client") => namedInQuestion([{ tool, input: { client_id: "c", ...input } }]);
  const SAID = "כן, אני מאשר, כן, אני מאשר ל-לעדכן את התקציב שלו.";
  eq("חוזר על השדה היחיד שמחכה", [isAssent(SAID, false, upd({ max_price: 5 })), isAssent("כן, את המחיר", false, upd({ price: 5 }, "update_property"))], [true, true]);
  eq("שדה אחר, שני שדות או סכום: המודל שואל", [
    isAssent(SAID), isAssent(SAID, false, upd({ phone: "05" })), isAssent(SAID, false, upd({ max_price: 5, phone: "05" })) || isAssent(SAID, false, upd({ max_price: 5, deal_type: "rent" })), isAssent(SAID, false, upd({ max_price: 5 }, "create_client")),
    isAssent("כן, לעדכן את התקציב לשני מיליון", false, upd({ max_price: 5 })), isAssent("כן, אה, בארבעת אלפים"), isAssent("אה"), isAssent("כן, ב-4,200"), isAssent("אם כן"),
  ], Array(9).fill(false));
  for (const t of ["מה השאלה?", "אה, מה שאלת?", "סליחה, לא שמעתי", "תחזרי על זה בבקשה", "מה?", "רגע, תגידי שוב", "שניה, מה שאלת?", "עוד פעם"]) eq(`שוב: ${t}`, asksAgain(t), true);
  for (const t of ["כן", "שמעתי", "תגידי לי", "מה המחיר?", "מה השאלה שלו?", "לא", "על מה הוא גר?", "", "אוקיי", "תחזרי אליו מחר"]) eq(`לא שוב: ${t}`, asksAgain(t), false);
  eq("השאלה בלי מילת הביניים", questionText("אוקיי, רגע... הבנתי, שנייה... נשארה לנו בערך דקה. לשמור את דנה?"), "לשמור את דנה?");
}

// דוח CMA בשיחה: כרטיס עם הכתובת, חיפוש בדוחות קודמים, ושליחה לסוכן/ת
{
  const s = { city: "עפולה", address: "האגוז 28", title: "דו משפחתי, האגוז 28" };
  const hood = { city: "עפולה", address: "", neighborhood: "רובע יזרעאל", title: "דירה" };
  eq("מקום הדוח", [cmaPlace(s, false), cmaPlace(hood, true), cmaPlace({ city: "עפולה", address: "הרצל 1, עפולה" }, false), cmaPlace(null, false)],
    ["האגוז 28, עפולה", "רובע יזרעאל, עפולה, שכירות", "הרצל 1, עפולה", "דוח"]);
  const hit = (q: string, x = s) => cmaMatches(q, x);
  eq("מציאת דוח", [hit("רחוב האגוז 28"), hit("הדוח של הבית ברחוב האגוז"), hit("בעפולה"), hit("הרצל"), hit("רובע יזרעאל", hood), hit("האגוז 2"), hit("אגוז 28")], [true, true, true, false, true, false, true]);
  eq("שתי דירות באותו בניין", [cmaCard({ ...s, property_type: "דירה", rooms: 4 }, false, "u").title, cmaCard(s, false, "u").title], ["האגוז 28, עפולה · דוח CMA · דירה, 4 חדרים", "האגוז 28, עפולה · דוח CMA"]);
  const SEND = [{ tool: "cma_send_whatsapp", input: { report_id: "a" } }];
  eq("אישור לשלוח", ["כן", "תשלחי", "כן, שלחי לי אותו בוואטסאפ", "כן, תשלחי ללקוח"].map((t) => isAssent(t, false, namedInQuestion(SEND))), [true, true, true, false]);
  eq("תשלחי אינו אישור לשמירה", isAssent("תשלחי", false, namedInQuestion([{ tool: "create_client", input: {} }])), false);
  eq("שאלת השליחה", [plainSaveQuestion("לשלוח לך לוואטסאפ את הדוח על האגוז 28?", SEND), savedSentence("cma_send_whatsapp", {}, { ok: true, title: "האגוז 28, עפולה" })], [true, "שלחתי לך לוואטסאפ את הדוח על האגוז 28, עפולה."]);
  eq("השאלות של הקוד הן אישור לשליחה", [CMA_OFFER, "הטווח 925,000 עד 1,258,000. " + CMA_OFFER, cmaAskLine("עלייה 7, עפולה")].map((q) => plainSaveQuestion(q, SEND)), [true, true, true]);
  const key = "0a1b2c3d" + "4".repeat(24);
  eq("ההודעה המוכנה מזוהה בוואטסאפ", [cmaRequestId(cmaRequestText("עלייה 7, עפולה", key)), cmaRequestId("שלחי לי את הדוח"), cmaRequestId("תגידי, " + cmaRequestText("x", key))], ["0a1b2c3d", null, null]);
  eq("אותו דוח", [sameSubject({ ...s, rooms: 3, features: ["a", "b"] }, { ...s, rooms: "3", features: ["b", "a"] }), sameSubject({ ...s, price: 1 }, { ...s, price: 2 })], [true, false]);
  eq("דוח ריק", [{ data_coverage: { status: "no_location" } }, { data_coverage: { status: "no_location" }, board_supply: { status: "ok" } }, { data_coverage: { status: "ok" } }, { data_coverage: { status: "no_location", has_neighborhood_statistics: true } }, { data_coverage: { status: "no_location", city_comparables_total: 147 } }].map((r) => cmaEmpty({ comparables: [], ...r })), [true, false, false, false, false]);
  const found = factNote("market_deals_lookup", { street: "הרצל", rooms: 3, sort: "price_desc" }, { ok: true, city: "עפולה", mode: "street", months: 24, total_found: 9, order: "price_desc", deals: [{ rooms: 3, sale_price: 1 }] })!;
  eq("הזיכרון אומר מה חיפשו", ["רחוב הרצל", "רק 3 חדרים", "נמצאו 9, כאן 1 היקרות"].every((x) => found.text.includes(x)), true);
  eq("בלי חדרים ושטח אין דומות", similarDeals([{ rooms: 4, property_type: "דירה" }], { rooms: null, size: null, house: true, land: false }).length, 0);
  // אומן, 29.12.2026: ארבעה בתים דומים מתוך שמונה עסקאות
  const deals = [[5, 217, 2500000], [6, 160, 2500000], [5, 220, 1800000], [7, 199, 2378000], [3, 80, 900000], [null, 500, 700000, "קרקע"]].map(([rooms, size_sqm, sale_price, t]) => ({ rooms, size_sqm, sale_price, property_type: t || "דירה" }));
  eq("דומות ביישוב", [similarDeals(deals, { rooms: 5, size: 200, house: true, land: false }).length, similarDeals(deals, { rooms: 3, size: null, house: false, land: false }).length, similarDeals(deals, { rooms: null, size: null, house: false, land: true }).length], [4, 1, 1]);
  const note = factNote("cma_report", {}, { ok: true, cma_report_id: key, subject: { ...s, asking_price: 1270000 }, price_estimate: { approx: 1085000, from: 925000, to: 1258000 } })!;
  eq("זיכרון של דוח", ["1,085,000", "925,000", "1,270,000", key].every((x) => note.text.includes(x)) && note.key === key, true);
  const rent = factNote("rent_cma_address", {}, { ok: true, report_type: "rent_asking_prices", unit: "₪ לחודש, מבוקש", cma_report_id: key, subject: s, stats: { median: 4000, p25: 3600, p75: 4500 } })!;
  eq("זיכרון של שכירות", rent.text.includes("שכירות") && rent.text.includes("4,000") && rent.text.includes("לחודש, מבוקש") && !rent.text.includes("אין דוח"), true);
  const town = factNote("cma_report_address", {}, { ok: true, subject: s, no_report_guidance: "x", town_deals: { months: 36, total: 8, similar: 4, from: 1800000, to: 2500000 } })!;
  eq("זיכרון של יישוב", town.text.includes("8 עסקאות, מהן 4 דומות ב-1,800,000 עד 2,500,000"), true);
  eq("מה לא נזכר", [factNote("cma_report", {}, { ok: false }), factNote("list_clients", {}, { ok: true }), factNote("market_deals_lookup", {}, { ok: true, deals: [] }), notesText([])], [null, null, null, ""]);
  eq("ארבע האחרונות, כל אחת פעם אחת", mergeNotes(["1", "2", "3", "4"].map((k) => ({ key: k, text: "" })), [{ key: "2", text: "x" }, { key: "5", text: "" }]).map((n) => n.key), ["3", "4", "2", "5"]);
}

// "כן" בלי מודל: רק על שאלת שמירה אחת, ורק תוצאה שאין בה מה לספר
const waits = (tool: string, input: Record<string, unknown> = {}) => [{ tool, input }];
const PUBLISH = waits("set_property_status", { status: "active" });
for (const [q, p] of [
  ["לשמור דירת 4 חדרים בהרצל 12 בעפולה, להשכרה ב-4,000?", waits("create_property")], ["דנה לוי, מחפשת 4.5 חדרים, לשמור?", waits("create_client")],
  ["הנכס נשמר. לפרסם אותו באתר?", PUBLISH], ["לקבוע פגישה עם דנה מחר ב-10:00?", waits("agenda_add")], ["לעדכן את המחיר ל-1.45 מיליון?", waits("update_property")],
  ["להוריד את הדירה מהפרסום?", waits("set_property_status", { status: "unpublished" })], ["לאשר?", waits("create_client")],
] as const) eq(`שאלת שמירה: ${q}`, plainSaveQuestion(q, p), true);
for (const [q, p] of [
  ["לשמור, או קודם להוסיף טלפון?", waits("create_client")], ["להוסיף גם ממ״ד?", waits("create_property")], ["לשמור ולהוסיף ממ״ד?", waits("create_property")],
  ["הכנתי את הנכס. להוסיף חניה?", waits("create_property")], ["הנכס נשמר. להוסיף תמונות?", PUBLISH], ["רוצה לעדכן פרט נוסף?", waits("update_property")],
  ["לעדכן פרט נוסף?", waits("update_property")], ["לשמור את דנה כלקוחה?", PUBLISH], ["לפרסם אותו?", waits("create_client")], ["לפרסם אותו?", waits("set_property_status", { status: "sold" })],
  ["לשמור?", []], ["לשמור?", [...waits("create_client"), ...PUBLISH]], ["לשמור? ומה המחיר?", waits("create_property")], ["לשמור את דנה? הטלפון חסר.", waits("create_client")], ["", PUBLISH],
] as const) eq(`המודל מחליט: ${q}`, plainSaveQuestion(q, p), false);
const draft = { ok: true, property_id: "p", title: "דירה", status: "unpublished", published: false, images_attached: 0, on_map: true, on_public_site: false, matching_alerts: false, needs_confirmation: true, guidance: "x", crm_link: "u", on_screen: 1 };
eq("משפט מוכן", [
  savedSentence("create_property", {}, draft),
  savedSentence("create_property", {}, { ...draft, approximate_location: "x" }),
  savedSentence("update_property", { price: 1450000 }, { ok: true, property_id: "p", updated_fields: ["price"], link: "u" }),
  savedSentence("update_property", { price: 5, rooms: 4 }, { ok: true, property_id: "p", updated_fields: ["price", "rooms"] }),
  savedSentence("set_property_status", {}, { ok: true, property_id: "p", title: "דירה", status: "active" }),
  savedSentence("create_client", {}, { ok: true, client_id: "c", full_name: "דנה לוי", ask: [], needs: "x", guidance: "x", cities_note: undefined }),
  savedSentence("agenda_add", {}, { ok: true, item: { title: "פגישה עם דנה", when: "יום שלישי, 5.1, 10:00" }, reminder: "x", guidance: "x" }),
  savedSentence("agenda_update", {}, { ok: true, action: "cancel", item: { title: "פגישה" } }),
], ["הנכס נשמר. לפרסם אותו באתר?", "הנכס נשמר, והמיקום על המפה מוערך. לפרסם אותו באתר?", "המחיר עודכן ל-1,450,000.", "הנכס עודכן.", "הנכס עלה לאתר.",
  "הכרטיס של דנה לוי נשמר.", "רשמתי ביומן: פגישה עם דנה, יום שלישי, 5.1, 10:00.", "ביטלתי ביומן."]);
eq("יש מה לספר: המודל מנסח", [
  savedSentence("create_property", {}, { ...draft, needs_price: true }),
  savedSentence("create_property", {}, { ...draft, images_held: 2 }),
  savedSentence("create_client", {}, { ok: true, full_name: "דנה", matches_now: { total: 3 } }),
  savedSentence("create_client", {}, { ok: true, full_name: "דנה", ask: ["באיזו עיר?"] }),
  savedSentence("add_lead", {}, { ok: true, duplicate: true, saved: false }),
  savedSentence("agenda_add", {}, { ok: true, item: { title: "x", when: "y" }, client_followup: "הלקוח יקבל הודעה" }),
  savedSentence("set_property_status", {}, { ok: true, status: "active", note: "x" }),
  savedSentence("update_property", {}, { ok: false, error: "x" }),
  savedSentence("ask_mentor", {}, { ok: true }),
], Array(9).fill(null));
eq("שאלת הפרסום המוכנה היא שאלת שמירה", plainSaveQuestion(savedSentence("create_property", {}, draft)!, PUBLISH), true);

// 30.12.2026: הסכם אחד "בלי קוד" נשאל שבע פעמים, 3 דקות ו-12 שניות
{
  const a = { kind: "buy", who: ["דניאלה לוי"], places: ["קרן היסוד 16"], pct: 2 };
  const AGR = [{ tool: "prepare_agreement", input: { verification: "none" } }];
  const q = agreementAskLine({ ...a, unverified: true });
  const warned = (content: string) => skipOtpWarned([{ role: "assistant", content }]);
  eq("השאלה על הסכם", [agreementAskLine(a), agreementAskLine({ kind: "exclusive_sell", who: ["דן", "רות"], places: ["הרצל 1"], amount: 20000, from: "2027-01-01", until: "2027-03-01", notes: "x" })],
    ["להוציא לדניאלה לוי הזמנת תיווך לקנייה, קרן היסוד 16, עמלה 2 אחוז?", "להוציא לדן ורות הסכם בלעדיות למכירה מ-1.1.2027 עד 1.3.2027, הרצל 1, עמלה 20,000 שקל, עם ההערה שנאמרה?"]);
  eq("העמלה נאמרת כמו שמודפס בטופס", [{ kind: "tenant" }, { amount: 5000 }].map((x) => agreementAskLine({ ...a, ...x }).split("עמלה ")[1]), ["2 אחוז במכירה וחודש שכירות בהשכרה?", "2 אחוז ולא פחות מ-5,000 שקל?"]);
  eq("הטפסים עדיין אומרים חודש שכירות", ["tenant", "landlord", "exclusive_landlord"].map((k) => templateFor(k).clauses.join().includes("חודש דמי שכירות")), [true, true, true]);
  eq("ה\"כן\" על השאלה מספיק להסכם בלי קוד, גם אחרי \"מה השאלה?\"", [warned(q), warned(`שאלתי: ${q}`), warned(forVoice(q)), plainSaveQuestion(q, AGR), warned(agreementAskLine(a))], [true, true, true, true, false]);
  eq("האישור עובר לכלי רק כשביקשו בלי קוד", [confirmedInput("prepare_agreement", { verification: "none" }).verification_confirmed, confirmedInput("prepare_agreement", { kind: "buy" }).verification_confirmed], [true, undefined]);
}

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
eq("כרטיסי היומן: מה שלפנינו, ואז האיחור החדש", cards.map((c) => c.title), ["דנה · סיור · מחר 10:00, מחר 16:00", "פגישה · היום 18:00", "חדש · 15.12 · באיחור", "ישן · 3.11 · באיחור"]);
eq("כרטיס יומן פותח את הפריט", cards[1].url, "https://shuknadlan.co.il/crm?goto=accAgenda&agenda=3");
eq("המסך רק בשיחה החיה, ומה שבו אינו נשלח בוואטסאפ", [src.includes("outbox: [],"), agent.includes("outbox.push(...agendaCards"),
  readFileSync("supabase/functions/whatsapp-webhook/index.ts", "utf8").includes("screen:")], [true, false, false]);

const search = agent.slice(agent.indexOf("async function toolSearchProperties("), agent.indexOf("async function logAgentSearchMiss("));
eq("חיפוש שרק סופר נכסים בלי המאפיין אינו מציג אותם", search.indexOf("ctx.screen?.push(") > search.indexOf("without_required"), true);

// הסיכום לוואטסאפ: כל השיחה, הסוף מלא והתחלה קצרה, מתחיל בסוכן/ת ובלי משפט ההמשך
const recap = recapOf([{ role: "assistant", content: "היי" }, { role: "user", content: RESUME_TEXT }, ...Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content: `m${i} ` + "א".repeat(700) }))]);
eq("סיכום לוואטסאפ", [recap[0].role, recap[0].content.startsWith("m0 "), recap[0].content.length, recap[1].content.length, recap.at(-1)!.content.length, recap.length], ["user", true, 203, 103, 603, 20]);
const whole = splitMessages(Array.from({ length: 51 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })));
eq("הסיכום מכל השיחה ולא מהחלון של המודל", [recapOf(whole.all)[0].content, whole.history.length <= 20], ["m0", true]);
const longCall = recapOf(Array.from({ length: 120 }, (_, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content: "ב".repeat(300) })));
eq("שיחה ארוכה נשארת בתקציב", [longCall[0].role, longCall.reduce((n, m) => n + m.content.length, 0) <= 6000, longCall.length > 20], ["user", true, true]);

// שם עמודה שגוי אינו שגיאת טיפוס, והשאילתה נכשלת בשקט: פעולה שנזרקה נשארת ומחכה ל"כן"
{
  const llm = readFileSync("supabase/functions/gabriela-live-llm/index.ts", "utf8");
  const cols = new Set("id call_id turn asked_at tool input status claimed_turn result created_at heard".split(" "));
  const used = [...llm.matchAll(/from\("gabriela_live_actions"\)([\s\S]*?);/g)].flatMap((q) => [...q[1].matchAll(/\.(?:eq|neq|in|is|lt|gt|gte|lte|order)\("(\w+)"/g)].map((m) => m[1]));
  eq("עמודות של gabriela_live_actions", [used.length > 5, used.filter((c) => !cols.has(c))], [true, []]);
}

// הסדר בפתיחה: זיהוי, מתג, מסלול, תקרה, ורק אז ElevenLabs
const session = readFileSync("supabase/functions/gabriela-live-session/index.ts", "utf8");
const order = ["auth.getUser()", "if (!liveOn(", "if (!paidSubscriptionOk(", 'rpc("gabriela_live_start"', "[signedUrl(), "].map((x) => session.indexOf(x));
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
