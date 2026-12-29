// גבריאלה בשיחה קולית חיה: הצד של ElevenLabs. docs/gabriela-live-crm-plan.md
//
// ElevenLabs מתמללת ומקריאה, וקוראת לכאן כאילו זה מודל (Custom LLM, צורת
// chat/completions בזרימה). כאן רץ runAgentTurn הקיים.
//
// מה שומר:
//   • Authorization: הטוקן של ElevenLabs (256 ביט אקראיים, כאן רק ה-SHA-256 שלו).
//   • ‏X-Live-Call: הטוקן של השיחה, מ-gabriela-live-session. ממנו ורק ממנו יודעים מי מדבר/ת.
//   • **כלי כתיבה אינו רץ כשהמודל קורא לו.** ElevenLabs מתחילה תור לפני סוף המשפט ומריצה
//     אותו שוב (speculative turn), והוא היה רץ פעמיים או על חצי משפט. הוא מחכה ל"כן"
//     בתור הבא, וה"כן" תופס אותו במסד פעם אחת (live-actions.ts).
//   • ביומן זמנים בלבד, בלי תוכן.
//     **בלי טוקן תקף אין תשובה, ואין סוכן/ת ברירת מחדל:** הכותרת באה ממשתנה שהדפדפן שולח,
//     ומי שהיה משמיט/ה אותו היה מקבל/ת את הלקוחות של סוכן/ת אחר/ת.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { type AgentRow, type ConversationState, runAgentTurn, TURN_INCOMPLETE } from "../whatsapp-webhook/agent.ts";
import { GABRIELA_SONNET } from "../whatsapp-webhook/agent-model.ts";
import { addressNote, genderOf } from "../whatsapp-webhook/voice-reply.ts";
import { buildTimingRow, newTurnTiming, recordTurnTiming } from "../whatsapp-webhook/turn-timing.ts";
import { hashInviteToken } from "../_shared/invite-token.ts";
import { AGENT_TYPED_KINDS, scanInjection, typedGuard } from "../_shared/injection-scan.ts";
import { timingSafeEqual } from "../_shared/meta-leads.ts";
import { paidSubscriptionOk } from "../_shared/paid-tier.ts";
import { formCard, type LiveScreen, type ScreenCard } from "../whatsapp-webhook/live-screen.ts";
import { rowsToFix, alreadyDone, isAssent, isCancel, LIVE_READS, LIVE_WRITES, type LiveFiles, type LiveWrites, namedInQuestion, plainSaveQuestion, requestAfterYes, sameInput, savedSentence, within } from "../whatsapp-webhook/live-actions.ts";
import { CMA_AGAIN, CMA_OFFER, CMA_SAID, CMA_TAP_OFFER, type FactNote, factNote, mergeNotes, notesText } from "../whatsapp-webhook/cma-live.ts";
import { cmaSendCheck } from "../whatsapp-webhook/agent.ts";
import { actionsNote, asManyAsSaid, filesNote, knownNote, type LiveAction, type LiveContext, type LiveItem, liveItems, openQuestion, pickCards, resumeNote, said } from "./items.ts";
import { ASKED, MAX_SENTENCES, chunk, fillerReply, forVoice, lastMinute, type LiveMessage, questionText, recapOf, RESUME_TEXT, SentenceBuffer, SpokenLimit, splitMessages, STILL_HERE } from "./speech.ts";

const TOKEN_SHA256 = "9affdd522e4facf678203d7968e010bf452a462aaf657e161a3aa15f9bf2e6c4";
const TURN_TIMEOUT_MS = 45_000;
const MODEL_LABEL = "gabriela-live";
const SITE = "https://shuknadlan.co.il";

const LIVE_TOOLS: ReadonlySet<string> = new Set([...LIVE_READS, ...LIVE_WRITES]);
const LIVE_DENIED = "את זה לא עושים בקול: תשלום וסרטונים, סידור ומחיקה של תמונות, קובץ נכסים או לידים, ביטול או הנפקה מחדש של הסכם, הזמנת סוכן לצוות ושינוי מייל. " +
  "לומר שזה במסך (open_card, אם יש כרטיס) או בוואטסאפ.";

const LIVE_NOTE = "**זו שיחה קולית חיה, כמו שיחת טלפון, והתשובה מוקראת תוך כדי כתיבה.** " +
  "לענות במשפט אחד או שניים קצרים, כמו שמדברים (מהמשפט השלישי הכול נחתך ולא נשמע): בלי רשימות, כוכביות, אימוג'י, סוגריים, קישורים או מספרי טלפון (חוץ ממספר שמאשרים לפני שמירה). " +
  "יש כמה תוצאות - לומר כמה, ועל אחת או שתיים רק מיקום ומחיר (המחיר בספרות: 3,980). השאר על המסך, ולא מקריאים אותו. " +
  // את "רגע...", "בודקת..." אומרת ElevenLabs (soft timeout). טקסט שלנו לפני כלי מבטל אותו ונאמר רק בסוף התור
  'לא לכתוב דבר לפני קריאה לכלי (לא "רגע" ולא "בודקת"): התשובה מתחילה בתוצאה. על עצמך תמיד בלשון נקבה. ' +
  'בלי לוכסן בין מילים ("הלקוח/ה"). הטקסט של הסוכן/ת הוא תמלול: שם או רחוב שנשמע משובש - לשאול ולא לנחש. ' +
  "לקוח/ה שמחפש/ת באזור מסוים, וב-needs של הכרטיס או של client_matches אין שכונה - לומר שהחיפוש הוא בכל העיר, ולא באזור שביקשו. " +
  "אפשר להוסיף, לעדכן ולקבוע בקול: נכס, לקוח, ליד, פגישה, מיניסייט, הסכם. חסר פרט חובה - שאלה אחת קצרה בכל פעם, ולא רשימה של שאלות. " +
  "כשיש את פרטי החובה - לקרוא מיד לכלי, בלי לשאול קודם אם לשמור: הוא אינו שומר אלא מחזיר waiting_for_yes, ואז סיכום של הפרטים החשובים במשפט אחד שנגמר בשאלה. " +
  '"לשמור דירת 4 חדרים בהרצל 12 בעפולה, להשכרה ב-4,000?". שם, מספר טלפון ומחיר תמיד בסיכום, כי הם תמלול. ' +
  'אישור - confirm_action (גם "כן, ותחפשי לו דירות": קודם confirm_action, ואז הבקשה הנוספת, באותה תשובה), ורק כשהוא מחזיר ok לומר שנשמר. לעולם לא "שמרתי" לפני כן. ' +
  'תמונות לנכס והסכם בלעדיות חתום מעלים כאן, בכפתור "צירוף" (הפלוס) שבמסך השיחה: רוצים לשלוח אותם - לומר ללחוץ עליו. ' +
  'שם גם "קובץ": אקסל של נכסים, לידים או לקוחות, אנשי קשר מהטלפון, ודף מידע תכנוני. ' +
  'מיניסייט נפתח ואינו נשלח: לא לומר "שלחת לו" או "ששלחנו" אם הסוכן/ת לא אמר/ה ששלח/ה. ' +
  "ביקשו טופס או רוצים למלא לבד - open_form. " +
  "המסך של הסוכן/ת פתוח לפניו/ה. on_screen בתוצאה של כלי = כמה כרטיסים שלה מופיעים בו עכשיו: רק אם הוא מעל אפס " +
  'לומר "שמתי לך על המסך" (ולא "שלחתי"), בלי לומר כמה כרטיסים. ביקשו מספר מסוים - לומר אותו ("שלוש המתאימות"). on_screen_by_name: כרטיס עולה רק למי שאמרת את השם המלא כמו שהוא בתוצאה. ' +
  'בקשה לפתוח, להראות או להגיע לכרטיס - open_card, ולא הפניה לוואטסאפ. crm_button_sent, כותרות והודעות "שיוצאות אחרי התשובה" - אינם חלים בשיחה: כפתור עם קישור הוא כרטיס על המסך, ובמיניסייט הסוכן שולח בעצמו בלחיצה עליו. card_text הוא הטקסט של הכרטיס: כאן כן אומרים את עיקרו במשפט.';

const CALL_TTL_MS = 60_000;
// מהגעת ה"כן" ועד הביצוע: "כן... אבל ב-4,200" מגיע קודם כחצי משפט. ב"כן" בלי מודל זו רצפת הזמן
const CONFIRM_SETTLE_MS = 1500;
// הדפדפן סופר מרגע החיבור והשרת מהלחיצה, ולכן משפט מהשניות האחרונות מגיע "אחרי הזמן"
const END_SLACK_MS = 5000;
// "כן" על מה שכבר נשאל נשמר גם אחרי שהזמן נגמר (24.12.2026: מיניסייט אבד שלוש שניות אחרי הסוף)
const END_YES_MS = 40_000;
const AGENT_COLS = "id, agency_id, display_name, tier, active, billing_status, gender";
type LiveAgent = AgentRow & { active: boolean; billing_status: string };
type ClaimedAction = { id: number; tool: string; input: Record<string, unknown>; mine: boolean };
type ActionResult = { tool: string; result: Record<string, unknown> };
type LiveCall = { callId: string; until: number; agent: LiveAgent; context: LiveContext | null; heard: boolean };
// דקה בזיכרון: נקרא בכל משפט בשיחה, ולפני המילה הראשונה
const calls = new Map<string, { call: LiveCall; at: number }>();

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const arrivedAt = Date.now();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqual(await hashInviteToken(token), TOKEN_SHA256)) return json({ error: "unauthorized" }, 401);
  const callToken = (req.headers.get("X-Live-Call") || "").trim();
  if (!/^[0-9a-f]{64}$/.test(callToken)) return json({ error: "unauthorized" }, 401);

  const body = await req.json().catch(() => null);
  const { history, userText, turn: turnNo, asked, reply, again: repeat, resuming, all } = splitMessages(body?.messages);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let hit = calls.get(callToken);
  if (!hit || arrivedAt - hit.at > CALL_TTL_MS) {
    for (const [k, v] of calls) if (arrivedAt - v.at > CALL_TTL_MS) calls.delete(k);
    const hash = await hashInviteToken(callToken);
    const [{ data, error }, { data: extra }] = await Promise.all([
      supabase.from("gabriela_live_calls").select(`id, started_at, limit_seconds, agent:agency_members!inner(${AGENT_COLS})`)
        .eq("token_hash", hash).is("ended_at", null).maybeSingle(),
      // לחוד: הפונקציה עולה לפני המיגרציה, ועמודה חסרה הייתה מפילה כל תור
      supabase.from("gabriela_live_calls").select("context, heard_at").eq("token_hash", hash).maybeSingle(),
    ]);
    if (error) return json({ error: "agent_read_failed" }, 503);
    if (!data) return json({ error: "unauthorized" }, 401);
    // deno-lint-ignore no-explicit-any
    const d = data as any;
    hit = { call: { callId: d.id, until: Date.parse(d.started_at) + d.limit_seconds * 1000, agent: d.agent, context: extra?.context || null, heard: !!extra?.heard_at }, at: arrivedAt };
    calls.set(callToken, hit);
  }
  const { callId, until, agent, context } = hit.call;
  if (!paidSubscriptionOk(agent)) return json({ error: "live_tier" }, 403);

  const findings = scanInjection(userText, AGENT_TYPED_KINDS);
  const turnText = findings.length ? `${userText}\n${typedGuard(findings)}` : userText;
  // תוצאות של הכלים בתור הזה, של הכלי האחרון ראשונות. מי שמחכה לשם שלו/ה - ב-byName
  let shown: LiveItem[] = [];
  const byName: ScreenCard[] = [];
  const totals = new Set<number>();   // הסך הכול של כל כלי: כשהיא אומרת אותו, זו אינה בחירה (asManyAsSaid)
  const turn: { open?: LiveItem } = {};
  const screen: LiveScreen = {
    show(cards, found = []) {
      found.forEach((n) => totals.add(n));
      byName.push(...cards.filter((c) => c.name));
      const items = liveItems(cards.filter((c) => !c.name)).slice(0, 45); // 30 התאמות, 5 ממשרדים אחרים ו-5 מהלוחות: פחות מזה חותך את הלוחות. הדפדפן קורא 50
      shown = liveItems([...items, ...shown]);
      return items.length;
    },
    async open(card) {
      let all = liveItems([...shown, ...byName]);
      let hits = pickCards(all, card);
      if (!hits.length) {
        const { data, error } = await supabase.from("gabriela_live_items").select("title, label, url")
          .eq("call_id", callId).order("created_at", { ascending: false }).limit(50);
        if (error) return { ok: false, error: "הפתיחה לא הצליחה. לבקש ללחוץ על הכרטיס." };
        all = liveItems([...all, ...(data || [])]);
        hits = pickCards(all, card);
      }
      if (hits.length !== 1) {
        return hits.length
          ? { ok: false, error: "יותר מכרטיס אחד מתאים. לשאול איזה.", cards: hits.slice(0, 6).map((i) => i.title) }
          : { ok: false, error: "אין כרטיס כזה על המסך. לחפש אותו בכלי המתאים, ואז open_card שוב.", cards: all.slice(0, 12).map((i) => i.title) };
      }
      if (!hits[0].url.startsWith(`${SITE}/crm?`)) {
        return { ok: false, error: "זה דף מחוץ ל-CRM, והדפדפן פותח אותו רק בלחיצה על הכרטיס. לומר זאת." };
      }
      turn.open = hits[0];
      return { ok: true, opening: hits[0].title };
    },
    openForm(form, deal) {
      const card = formCard(form, SITE, deal);
      if (!card) return { ok: false, error: "אין טופס כזה." };
      turn.open = card;
      return { ok: true, opening: card.title };
    },
    seen(tool, input, result) {
      const note = factNote(tool, input, result);
      if (note) {
        found.push(note);
        // מיד ולא בסוף: התור הבא יכול להגיע לפני שהתור הזה נגמר
        notesSaved = notesSaved.then(async () => {
          const { error } = await supabase.from("gabriela_live_calls").update({ notes: mergeNotes(await notesP, found) }).eq("id", callId);
          if (error) console.error("live notes failed", error.code);
        });
      }
      if (!/^(cma_report|cma_report_address|rent_cma_address)$/.test(tool) || !result.cma_report_id) return;
      // לפי מה שנשמע ולא לפי מה שנשמר: תור שנזרק (חצי משפט) כבר יצר את הדוח, ואיש לא שמע עליו
      if (oldNotes.some((n) => n.key === result.cma_report_id) && all.some((m) => m.role === "assistant" && m.content.includes(CMA_SAID.slice(0, -1)))) {
        result.cma_link_guidance = CMA_AGAIN;
        return;
      }
      facts.add(CMA_SAID);
      const send = { report_id: String(result.cma_report_id) };
      // כבר עכשיו, במקביל לניסוח: ElevenLabs מתחילה לדבר רק כשהתשובה נגמרת
      newReport = { input: send, check: cmaSendCheck(supabase, agent, send, screen).catch(() => ({ ok: false })) };
    },
  };
  let oldNotes: FactNote[] = [];
  /** מה שהכלים החזירו בשיחה. לחוד מהשיחה: עד המיגרציה העמודה חסרה, ואז אין זיכרון ואין כשל. */
  const notesP = Promise.resolve(supabase.from("gabriela_live_calls").select("notes").eq("id", callId).maybeSingle())
    .then(({ data }) => oldNotes = (data?.notes || []) as FactNote[]);
  const found: FactNote[] = [];
  let notesSaved: Promise<void> = Promise.resolve();
  /** דוח שהוכן בתור הזה, ועוד לא דובר על שליחה שלו. */
  type NewReport = { input: Record<string, unknown>; check: Promise<Record<string, unknown>> } | null;
  let newReport: NewReport = null;
  const CONFIRM_LINE = "לאשר?";
  let askLine = CONFIRM_LINE;

  const limit = new SpokenLimit();
  const pinned: ScreenCard[] = []; // מה שנשמר עכשיו: עולה תמיד, גם כשהתשובה נקטעה
  let staged = false;
  // נאמר בקוד לפני הסיכום של המודל: למי תצא הודעה, ומי כבר בקובץ. אחרי השאלה אפשר היה לקטוע עם "כן"
  const facts = new Set<string>();
  const at = new Date(arrivedAt).toISOString();
  const waiting = async () => (await actsP).filter((a) => a.status === "pending" && a.turn === turnNo - 1);
  // "כן, אישרתי." רץ, ואז הגיע "פשוט תעדכני": אותו "כן". התוצאה כבר יש, ואין מה לשאול שוב (29.12.2026)
  const justRan = async () => (await actsP).filter((a) => a.claimed_turn === turnNo && a.status !== "pending");
  let claimed = false, askPublish = false, allSaved = false;
  let readyLine: string | null = null;
  /** מה מחכה לאישור, והאם המשפט הזה מאשר אותו. */
  const assent = async () => {
    const pending = await waiting();
    const ready = pending.length ? pending : await justRan();
    const clean = isAssent(userText, ready.some((a) => isCancel(a.tool, a.input)), namedInQuestion(ready));
    const more = clean ? null : requestAfterYes(userText, ready);
    return { ready, more, clean, yes: (asked || (ready.length > 0 && ready.every((a) => a.heard))) && (clean || !!more) };
  };
  const writes: LiveWrites = {
    async stage(tool, input, check) {
      if (tool === "cma_send_whatsapp") newReport = null;
      const ran = (await assent()).clean ? (await justRan()).filter((a) => a.tool === tool && within(input, a.input)).map((a) => a.id!) : [];
      if (alreadyDone(await actsP, tool, input) || (ran.length && (await resultsOf(ran)).every((r) => r.result.ok === true))) {
        return { ok: true, already_saved: true, note: "זה כבר נשמר בשיחה הזו, עם אותם פרטים. לא לשאול עליו שוב ולא לחכות לאישור: להמשיך עכשיו למה שביקשו במשפט האחרון." };
      }
      const [before] = await Promise.all([waiting(), touched]);
      // שאלת הפרסום הוכנה בקוד. אם מבקשים עכשיו משהו אחר, "כן" עליו היה מפרסם גם את הנכס
      const unpublish = askPublish;
      askPublish = false;
      if (unpublish) await dropStaged();
      // עיר חסרה, כפילות, מועד שעבר: נאמרים עכשיו, במקום שאלה שה"כן" עליה ייכשל
      const checked = await check?.();
      if (checked && checked.ok !== true) {
        if (checked.say_line && !unpublish && !staged && !claimed) readyLine = String(checked.say_line);
        return unpublish ? { ...checked, note: "גם פרסום הנכס שנשמר ירד מהשאלה: לשאול עליו אחר כך." } : checked;
      }
      const { data, error } = await supabase.rpc("gabriela_live_stage", { p_call_id: callId, p_turn: turnNo, p_at: at, p_tool: tool, p_input: input });
      if (error) console.error("live stage failed", error.code, error.message);
      if (!data) return { ok: false, error: "לא הצלחתי להכין את השמירה. שום דבר לא נשמר. אפשר לבקש שוב." };
      // הנוסח של הכלי, רק כשהוא כל מה שמחכה: "כן" על שאלה שמזכירה רק אותו היה מבצע גם את השאר
      const own = String(checked?.ask_line || "");
      askLine = !staged && own || CONFIRM_LINE;
      readyLine = !staged && !unpublish && !claimed && own || null;
      staged = true;
      // רק שורה שזהה למה שנשמע: פגישה שנייה מאותה בקשה, או מחיר שתוקן בה, עוד לא נשמעו
      const said = before.filter((a) => a.tool === tool && (asked || a.heard));
      if (said.length) {
        const { data: rows } = await supabase.from("gabriela_live_actions").select("id, input, heard").eq("call_id", callId).eq("tool", tool).eq("asked_at", at);
        await Promise.all((rows || []).map((r) => {
          const heard = said.some((a) => sameInput(a.input, r.input));
          return heard === r.heard ? null : supabase.from("gabriela_live_actions").update({ heard }).eq("id", r.id);
        }));
      }
      limit.allow(MAX_SENTENCES + 1);
      const spoken = [
        ...(checked?.left_out ? [String(checked.left_out)] : []),
        ...(checked?.linked ? [`הפגישה תקושר לכרטיס של ${checked.linked}.`] : []),
        ...(checked?.similar ? [`בקובץ כבר יש ${checked.similar}, עם אותו שם משפחה.`] : []),
      ];
      for (const f of spoken) facts.add(f);
      const dropped = claimed ? [] : before.map((a) => a.tool).filter((t) => t !== tool);
      return {
        ok: true,
        waiting_for_yes: true,
        note: "עוד לא בוצע. לסכם במשפט אחד את כל מה שהוכן עכשיו ולסיים בשאלה." +
          (own ? ` לומר במפורש: "${own}"` : "") +
          (spoken.length ? ` לפני הסיכום שלך נאמר כבר: "${spoken.join(" ")}" לא לחזור על זה ולא לשאול על זה.` : "") +
          (unpublish && tool !== "set_property_status" ? " פרסום הנכס שנשמר ירד מהשאלה: לשאול עליו אחר כך." : "") +
          (/^agenda_/.test(tool) ? " אם הלקוח מקבל על זה הודעה (ברירת המחדל כשיש לקוח או ליד ומועד) - לומר גם את זה." : "") +
          (tool === "cancel_showing" ? " לומר גם שמי שכבר תיאם את הסיור יקבל הודעה על הביטול. לא רוצים - שוב הכלי עם notify_targets=false." : "") +
          (dropped.length ? ` ${dropped.join(", ")} שחיכה לאישור ירד מההמתנה. אם עדיין רוצים אותו - לקרוא גם לו שוב עכשיו, עם אותם פרטים.` : ""),
      };
    },
    async confirm(run) {
      const { ready, more, yes } = await assent();
      if (!yes) {
        const { data } = await supabase.from("gabriela_live_actions").select("id").eq("call_id", callId).eq("claimed_turn", turnNo);
        if (data?.length) {
          return {
            ok: false,
            error: "ה\"כן\" הגיע לפני שהמשפט נגמר, והפעולה כבר רצה. results אומר מה נשמר ומה לא. לומר זאת, ואם זה תיקון למה שנשמר - לקרוא עכשיו לכלי שמעדכן, עם הפרט המתוקן. ביקשו גם דבר נוסף - להמשיך אליו עכשיו.",
            results: await resultsOf(data.map((r) => r.id)),
          };
        }
        // הוכן רק עכשיו, אחרי ה"כן": לא להאשים את מי שאמר/ה אותו
        if (staged && !ready.length) return { ok: false, error: "הפעולה הוכנה רק עכשיו, והסוכן/ת עוד לא שמע/ה את השאלה עליה. לסכם ולשאול, בלי לומר שהאישור לא היה ברור." };
        if (!ready.length) return { ok: false, error: "אין פעולה שמחכה לאישור, ואין מה לאשר. לענות על מה שביקשו עכשיו." };
        return {
          ok: false,
          error: "זה לא אישור ברור, או שהשאלה לא נשמעה עד הסוף. לא בוצע כלום. יש שינוי - שוב הכלי עם כל הפרטים. אין - לסכם ולשאול שוב.",
        };
      }
      // "כן..." שממשיך ל"אבל ב-4,200" מגיע קודם כחצי משפט. אם ההמשך הגיע, המסד כבר לא ייתן לתפוס
      await Promise.all([touched, new Promise((r) => setTimeout(r, arrivedAt + CONFIRM_SETTLE_MS - Date.now()))]);
      if (hungUp) return { ok: false, error: "המשפט השתנה. לא בוצע כלום." };
      const { data, error } = await supabase.rpc("gabriela_live_claim", { p_call_id: callId, p_turn: turnNo, p_at: at });
      if (error) console.error("live claim failed", error.code, error.message);
      const rows = (data || []) as ClaimedAction[];
      if (!rows.length) return { ok: false, error: "אין פעולה שמחכה לאישור. לא בוצע כלום. לקרוא שוב לכלי עם הפרטים." };
      claimed = true;
      const work = rows[0].mine ? runAll(rows, run) : resultsOf(rows.map((r) => r.id));
      // הסוכן/ת קטע/ה באמצע: הפעולה כבר נתפסה, ולכן היא מסתיימת ונרשמת
      // @ts-ignore - EdgeRuntime.waitUntil זמין ב-Edge Functions של Supabase
      EdgeRuntime.waitUntil(work.catch(() => {}));
      const results = await work;
      allSaved = results.every((r) => r.result.ok === true);
      if (results.some((r) => r.tool === "ask_mentor")) limit.allow(6);
      // כאן ולא ב-runAll: גם תור מקביל שקיבל את התוצאה מהמסד צריך לפתוח
      const order = rows[0].mine ? rows : [...rows].sort((a, b) => a.id - b.id);   // הסדר של resultsOf
      const fix = results.map((r, i) => r.tool === "import_leads_file" ? rowsToFix(order[i].input, r.result) : null).find(Boolean);
      if (fix) turn.open = { title: fix.label, label: "לפתיחה", url: `${SITE}${fix.path}` };
      // נכס נשמר כטיוטה. שאלת הפרסום מוכנה כאן, אחרת ה"כן" הבא לא היה מוצא מה לפרסם
      const draft = results.find((r) => r.tool === "create_property" && r.result.ok && r.result.needs_confirmation);
      if (draft && more) {
        // התשובה תהיה על הבקשה הנוספת, ו"כן" עליה היה מפרסם נכס שאיש לא שאל עליו
        draft.result = { ...draft.result, guidance: "הנכס נשמר ועוד לא פורסם באתר. לומר זאת, ושאפשר לבקש ממך לפרסם אותו. לא לשאול על זה עכשיו." };
      } else if (draft && (await writes.stage("set_property_status", { property_id: draft.result.property_id, status: "active" })).ok) {
        askPublish = true;
        draft.result = { ...draft.result, guidance: "הנכס נשמר ועוד לא פורסם. במשפט אחד: נשמר, ולפרסם אותו באתר? אישור בתור הבא הוא confirm_action." };
      }
      const also = more ? { also_asked: `באותו משפט ביקשו גם: "${more}". להמשיך לזה עכשיו בכלי המתאים, ולומר יחד מה נשמר ומה נמצא.` } : {};
      if (results.length === 1 && !more && (!draft || askPublish)) readyLine = savedSentence(results[0].tool, order[0].input, results[0].result);
      if (results.length === 1) return { ...results[0].result, ...(pinned.length ? { on_screen: pinned.length } : {}), ...also };
      return { ...also, ok: results.some((r) => r.result.ok !== false), note: "כל פעולה לחוד. לומר מה נשמר ומה לא.", results };
    },
  };
  async function runAll(rows: ClaimedAction[], run: Parameters<LiveWrites["confirm"]>[0]): Promise<ActionResult[]> {
    const out: ActionResult[] = [];
    for (const r of rows) {
      const { result: raw, cards } = await run(r.tool, r.input).catch((err) => {
        // בלי זה השורה נשארת "רצה" עד סוף השיחה. לא ידוע אם הספיק להישמר, ולכן לא אומרים "לא נשמר"
        console.error("live action threw", r.tool, String((err as Error)?.message || err).slice(0, 200));
        return { result: { ok: false, error: "תקלה באמצע, ולא ברור אם זה נשמר. לומר זאת, ולבדוק בכלי חיפוש לפני שמנסים שוב." } as Record<string, unknown>, cards: [] };
      });
      const result = { ...raw };
      if (result.ok === true) delete result.error; // "דורש אישור לפרסום" על נכס שנשמר נראה ככישלון
      pinned.push(...cards);
      console.log(`live saved ${agent.id} ${r.tool} ok=${result.ok === true}`);
      const { error } = await supabase.from("gabriela_live_actions").update({ status: "done", result }).eq("id", r.id);
      if (error) console.error("live action result failed", error.code);
      out.push({ tool: r.tool, result });
    }
    return out;
  }
  /** אותו "כן" כבר נתפס בתור מקביל. */
  async function resultsOf(ids: number[]): Promise<ActionResult[]> {
    for (let i = 0; i < 60 && !abort.signal.aborted; i++) {
      const { data } = await supabase.from("gabriela_live_actions").select("tool, result, status").in("id", ids).order("id");
      if (data?.length && data.every((r) => r.status === "done")) return data.map(({ tool, result }) => ({ tool, result }));
      await new Promise((r) => setTimeout(r, 250));
    }
    return [{ tool: "", result: { ok: false, error: "הפעולה עוד רצה. לומר שהיא בביצוע ושהתוצאה תופיע על המסך." } }];
  }
  /** הסיכום לא נאמר: "כן" על "אפשר לומר שוב?" אסור שישמור. */
  const dropStaged = async () => {
    staged = false;
    facts.clear();
    const { error } = await supabase.from("gabriela_live_actions").delete().eq("call_id", callId).eq("status", "pending").eq("asked_at", at);
    if (error) console.error("live drop failed", error.message);
  };

  const IMAGES = supabase.storage.from("property-images");
  const files: LiveFiles = {
    async count() {
      const { count } = await supabase.from("gabriela_live_files").select("id", { count: "exact", head: true }).eq("call_id", callId).is("used_at", null);
      return count || 0;
    },
    async take() {
      const { data, error } = await supabase.from("gabriela_live_files").update({ used_at: new Date().toISOString() })
        .eq("call_id", callId).is("used_at", null).select("id, path");
      if (error) console.error("live files take failed", error.code);
      return (data || []).sort((a, b) => a.id - b.id).map((f) => IMAGES.getPublicUrl(f.path).data.publicUrl);
    },
    async giveBack(urls) {
      const { error } = await supabase.from("gabriela_live_files").update({ used_at: null }).eq("call_id", callId)
        .in("path", urls.map((u) => u.split("/property-images/")[1]));
      if (error) console.error("live files give back failed", error.code);
    },
    async drop() {
      const { data, error: readErr } = await supabase.from("gabriela_live_files").select("id, path").eq("call_id", callId).is("used_at", null);
      if (readErr) throw new Error("live files drop: " + readErr.message);
      if (!data?.length) return 0;
      const { error } = await IMAGES.remove(data.map((f) => f.path));
      if (error) throw new Error("live files drop: " + error.message);
      await supabase.from("gabriela_live_files").delete().in("id", data.map((f) => f.id));
      return data.length;
    },
    async importDone(jobId, result, card) {
      // בלי still_running: עכשיו הדפדפן טוען את הרשימה (gabriela-live-session, items)
      const { error: actErr } = await supabase.from("gabriela_live_actions").update({ result }).eq("call_id", callId).eq("input->>job_id", jobId).eq("status", "done");
      if (actErr) console.error("live late result failed", actErr.message);
      if (!card) return;
      const { error } = await supabase.from("gabriela_live_items").upsert(
        liveItems([card]).map((i) => ({ ...i, call_id: callId, created_at: new Date().toISOString() })), { onConflict: "call_id,url" });
      if (error) console.error("live late card failed", error.message);
    },
  };

  const past = [...(context?.messages || []), ...history].map(({ role, content }) => ({ role, content }));
  while (past.length && past[0].role !== "user") past.shift(); // Claude דורש להתחיל בסוכן/ת, והחיתוך במסד הוא לפי מספר
  const conv: ConversationState = {
    history: past,
    pending_images: [],
    last_property_id: null,
    last_client_id: null,
    address_note: [LIVE_NOTE, addressNote(genderOf(agent.gender), false)].filter(Boolean).join("\n"),
  };

  const filler = fillerReply(userText, reply ? [{ role: "assistant", content: reply }] : []);
  // ממשיכים שיחה שנותקה בשאלה פתוחה: שואלים אותה שוב מיד, בלי מודל. הוא לקח 5 שניות של שקט (26.12.2026)
  const again = userText === RESUME_TEXT && context ? openQuestion(context) : null;
  /** "מה השאלה?" על פעולה שמחכה: אותה שאלה שוב. היא לא נספרת כתור (splitMessages), ולכן הפעולה ממשיכה לחכות. */
  const question = repeat ? questionText(reply) : "";
  const restage = async (rows: readonly LiveAction[]) => {
    for (const a of rows) if ((await writes.stage(a.tool, a.input)).waiting_for_yes !== true) { await dropStaged(); return false; }
    return true;
  };
  // שיחה שלא נשמע בה משפט אינה יורדת מהדקות של היום (gabriela_live_quota)
  if (userText && userText !== RESUME_TEXT && !hit.call.heard) {
    hit.call.heard = true;
    // @ts-ignore - EdgeRuntime.waitUntil זמין ב-Edge Functions של Supabase
    EdgeRuntime.waitUntil(supabase.from("gabriela_live_calls").update({ heard_at: at }).eq("id", callId).is("heard_at", null)
      .then(({ error }) => { if (error) console.error("live heard failed", error.code); }));
  }
  const id = `live-${crypto.randomUUID()}`;
  const timing = newTurnTiming();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TURN_TIMEOUT_MS);
  // הזמן נספר במסד גם אם הדפדפן נסגר בלי לסיים (gabriela_live_call_seconds). אפס שורות =
  // השיחה נסגרה (לשונית אחרת, יציאה): הכרטיס בזיכרון כבר לא תקף, והתור נעצר. במקביל לתור.
  const touched = supabase.from("gabriela_live_calls").update({ last_turn_at: new Date(arrivedAt).toISOString() })
    .eq("id", callId).is("ended_at", null).select("id").then(({ data, error }) => {
      if (error || data.length) return;
      calls.delete(callToken);
      abort.abort();
    });
  // הסיכום לוואטסאפ, מכל השיחה ולא מהחלון של המודל. כבר עכשיו: מי שמסיים/ת לפני התשובה לא מאבד/ת את הבקשה
  const saveRecap = async (...more: LiveMessage[]) => {
    if (!userText || userText === RESUME_TEXT) return;
    const recap = recapOf([...all, { role: "user", content: userText }, ...more]);
    const last = recap.at(-1);
    if (staged && last?.role === "assistant") last.staged = true;
    const { error } = await supabase.from("gabriela_live_calls").update({ recap })
      .eq("id", callId).is("ended_at", null);
    if (error) console.error("live recap failed", error.code);
  };
  const requestSaved = saveRecap();
  // ElevenLabs עונה מראש על חצי משפט, ואז זורקת ושואלת שוב. פתיחה מתשובה שנזרקה מבוטלת
  // כשהתור הבא מגיע, לפני שהוא נשמע: הדפדפן קורא את הכרטיסים רק כשמתחילים לדבר.
  // ובאותו אופן: פעולה שהוכנה בתור שנזרק, או שהוחלפה: "כן" על משהו אחר אסור שיבצע אותה
  // וגם מה שנשאל לפני שני תורים ולא אושר: אחרי ניתוק הוא היה חוזר כ"חיכה לאישור"
  const unstaged = supabase.from("gabriela_live_actions").delete().eq("call_id", callId).eq("status", "pending")
    .or(`turn.lt.${turnNo - 1},and(turn.gte.${turnNo},asked_at.lt."${at}")`).then(({ error }) => { if (error) console.error("live unstage failed", error.message); });
  const actsP = Promise.resolve(supabase.from("gabriela_live_actions").select("*")
    .eq("call_id", callId).order("id")).then(({ data }) => (data || []) as LiveAction[]);
  const recentNote = Promise.all([
    actsP,
    supabase.from("gabriela_live_items").select("title, label, url").eq("call_id", callId).order("created_at", { ascending: false }).limit(45),
    files.count(),
    // הסכם שהועלה ב-+ (agreement-upload, stage), ולא מה שנשלח בוואטסאפ. חצי שעה, כמו המשך שיחה
    supabase.from("agreement_uploads").select("id").eq("agent_id", agent.id).eq("status", "staged").eq("channel", "crm")
      .gte("created_at", new Date(arrivedAt - 30 * 60_000).toISOString()).order("created_at", { ascending: false }).limit(3),
    // קובץ שהועלה ב"קובץ" (gabriela-live-file) ומחכה לקליטה
    ...(["property_import_jobs", "lead_import_jobs"] as const).map((table) =>
      supabase.from(table).select("note").eq("agent_id", agent.id).eq("source", "crm").not("note", "is", null)
        .gte("created_at", new Date(arrivedAt - 30 * 60_000).toISOString()).order("created_at", { ascending: false }).limit(2)
    ),
  ]).then(async ([acts, seen, images, docs, ...jobs]) => [notesText(await notesP), knownNote(seen.data || []), filesNote(images, docs.data || [], jobs.flatMap((j) => j.data || [])), context && resumeNote(context, resuming), actionsNote(acts, turnNo)].filter(Boolean).join("\n\n"));
  const unopened = supabase.from("gabriela_live_items").update({ open_at: null }).eq("call_id", callId).not("open_at", "is", null)
    .then(({ error }) => { if (error) console.error("live unopen failed", error.message); });
  const enc = new TextEncoder();
  let hungUp = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let firstMs: number | null = null;
      let answer = "";
      const minute = lastMinute(until - arrivedAt, history);
      const send = (line: string) => {
        if (!hungUp) controller.enqueue(enc.encode(line));
      };
      const say = (text: string) => {
        const line = (firstMs === null ? minute : "") + [...facts].map((f) => f + " ").join("") + text;
        facts.clear();
        firstMs ??= Date.now() - arrivedAt;
        answer += line;
        send(chunk(id, MODEL_LABEL, { content: forVoice(line) }));
      };
      send(chunk(id, MODEL_LABEL, { role: "assistant", content: "" }));
      // לא סוגרים את התשובה מוקדם: אחרי "מצאתי. עכשיו בודקת." עוד יכול לבוא כלי, והתוצאה שלו הייתה אובדת
      const sentences = new SentenceBuffer((text) => { if (limit.take(text, timing.toolCalls)) say(text.replace(ASKED, "").trimStart()); }); // הסימן שמור לקוד
      let outcome = "ok";
      // אחרי [DONE]: ElevenLabs מתחילה לדבר רק כשהתשובה הסתיימה, וכתיבה לפניו היא השהיה
      const afterTurn = async () => {
        const done = outcome === "ok" && !hungUp && !!userText;
        const items = done
          ? liveItems([...(turn.open ? [turn.open] : []), ...pinned, ...byName.filter((c) => said(c.name!, answer)), ...asManyAsSaid(shown, userText, answer, totals)])
          : [];
        const work: PromiseLike<unknown>[] = [
          touched,
          unopened,
          unstaged,
          notesSaved,
          recordTurnTiming(supabase, {
            ...buildTimingRow({
              agentId: agent.id,
              outcome: outcome === "ok" || outcome === "error" ? outcome : "aborted",
              timing,
              clock: null,
              turnStartedAt: arrivedAt,
            }),
            kind: "live",
          }),
        ];
        work.push(done ? requestSaved.then(() => saveRecap({ role: "assistant", content: answer.trim() })) : requestSaved);
        if (items.length || pinned.length) {
          work.push((async () => {
            await Promise.all([touched, unopened]);
            // תור חדש כבר הגיע? אז התשובה הזו נזרקה: לא מציגים ולא פותחים, חוץ ממה שכבר נשמר
            const { data: call } = await supabase.from("gabriela_live_calls").select("last_turn_at").eq("id", callId).maybeSingle();
            const stale = !done || Date.parse(call?.last_turn_at || "") > arrivedAt;
            const rows = stale ? liveItems(pinned) : items;
            if (!rows.length) return;
            // כתיבה אחת, גם לכרטיס וגם לפתיחה שלו: בשתיים הדפדפן קרא ביניהן והנכס נפתח אחרי 11 שניות
            const { error } = await supabase.from("gabriela_live_items").upsert(
              // החדש ראשון, ובתוך תשובה הסדר שלה. פריט שנמצא שוב עולה לראש
              rows.map((i, n) => ({
                ...i,
                call_id: callId,
                created_at: new Date(arrivedAt - n).toISOString(),
                // רק כשפותחים: null מתור רגיל היה מוחק פתיחה של תור מקביל
                ...(turn.open && !stale ? { open_at: i.url === turn.open.url ? new Date().toISOString() : null } : {}),
              })),
              { onConflict: "call_id,url" },
            );
            if (error) console.error("live items failed", error.message);
          })());
        }
        await Promise.allSettled(work);
      };
      try {
        // שתיקה: ElevenLabs מבקשת תור בלי משפט חדש. שגיאה כאן הייתה מנתקת את השיחה
        if (!userText) {
          sentences.push(STILL_HERE);
        } else if (
          arrivedAt > until + END_SLACK_MS &&
          !(arrivedAt < until + END_YES_MS && asked && isAssent(userText, true) && (await waiting()).length)
        ) {
          sentences.push("הזמן של השיחה נגמר. אפשר להמשיך איתי בוואטסאפ.");
        } else if (filler) {
          sentences.push(filler);
        } else if (again && await restage(again.pending)) {
          say(again.text);
        } else if (question.endsWith("?") && (await waiting()).length) {
          say(`${ASKED} ${question}`);
        } else {
          const final = await runAgentTurn({
            supabase,
            agent,
            conv,
            userContent: [{ type: "text", text: turnText }],
            userSummary: userText,
            allowedTools: LIVE_TOOLS,
            deniedToolMessage: LIVE_DENIED,
            outbox: [], // הכלים מנסחים לפי כפתורים ולא לפי קישורים. דבר מזה אינו נשלח
            screen,
            writes,
            files,
            recentNote,
            signal: abort.signal,
            timing,
            model: GABRIELA_SONNET,
            effort: "low",
            onText: (delta) => sentences.push(delta),
            // "כן" על "לשמור?": השמירה מיד. סריקת הזרקה שמצאה משהו עוברת דרך המודל, כמו כל משפט אחר
            confirmNow: findings.length
              ? undefined
              : assent().then(({ ready, yes }) => yes && plainSaveQuestion(questionText(reply), ready)),
            readyLine: () => {
              const line = readyLine;
              readyLine = null;
              return line;
            },
          });
          if (staged && final === TURN_INCOMPLETE) await dropStaged();
          sentences.flush();
          // ההצעה לשלוח נשאלת בקוד, והשליחה כבר מוכנה: "כן" אחד מספיק. לא כשהיא שאלה משהו אחר
          const report = newReport as NewReport;
          if (report && !staged && !hungUp && final !== TURN_INCOMPLETE && !answer.includes("?")) {
            const offer = await writes.stage("cma_send_whatsapp", report.input, () => report.check);
            if (offer.waiting_for_yes) say(CMA_OFFER);
            else if (offer.needs_tap) say(CMA_TAP_OFFER);
          }
          // בלי שאלה "כן" לא יתקבל (asked), והשמירה הייתה נתקעת
          if (staged && !answer.includes("?")) say(askLine);
        }
        sentences.flush();
      } catch (err) {
        if (staged) await dropStaged();
        outcome = hungUp ? "interrupted" : abort.signal.aborted ? "timeout" : "error";
        if (!hungUp) {
          console.error("live turn failed", String((err as Error)?.message || err).slice(0, 300));
          // נפל בניסוח, אחרי השמירה: "לומר שוב" היה מוביל לשמירה כפולה
          say(allSaved ? "זה נשמר, אבל נתקעתי באמצע המשפט. אפשר להמשיך." : "סליחה, משהו נתקע לי. אפשר לומר את זה שוב?");
        }
      } finally {
        clearTimeout(timer);
      }
      console.log(
        `live turn ${agent.id} ${outcome} first_ms=${firstMs ?? "-"} total_ms=${Date.now() - arrivedAt} ` +
          `prep_ms=${timing.prepMs ?? "-"} llm_ms=${timing.llmMs} llm_calls=${timing.llmCalls} tool_ms=${timing.toolMs} ` +
          `tools=${timing.toolNames.join(",") || "-"} in_chars=${userText.length} out_chars=${answer.length}`,
      );
      send(chunk(id, MODEL_LABEL, {}, "stop"));
      send("data: [DONE]\n\n");
      // @ts-ignore - EdgeRuntime.waitUntil זמין ב-Edge Functions של Supabase
      EdgeRuntime.waitUntil(afterTurn());
      if (!hungUp) controller.close();
    },
    cancel() {
      // הסוכן/ת קטע/ה את גבריאלה: ElevenLabs סוגרת, והתור נעצר
      hungUp = true;
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
  });
});
