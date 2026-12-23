// גבריאלה בשיחה קולית חיה: הצד של ElevenLabs. docs/gabriela-live-crm-plan.md
//
// ElevenLabs מתמללת ומקריאה, וקוראת לכאן כאילו זה מודל (Custom LLM, צורת
// chat/completions בזרימה). כאן רץ runAgentTurn הקיים.
//
// מה שומר:
//   • Authorization: הטוקן של ElevenLabs (256 ביט אקראיים, כאן רק ה-SHA-256 שלו).
//   • ‏X-Live-Call: הטוקן של השיחה, מ-gabriela-live-session. ממנו ורק ממנו יודעים מי מדבר/ת.
//   • **כלי קריאה בלבד.** ElevenLabs מתחילה תור לפני סוף המשפט ומריצה אותו שוב
//     (speculative turn): כלי כתיבה היה רץ פעמיים, או על חצי משפט.
//   • ביומן זמנים בלבד, בלי תוכן.
//     **בלי טוקן תקף אין תשובה, ואין סוכן/ת ברירת מחדל:** הכותרת באה ממשתנה שהדפדפן שולח,
//     ומי שהיה משמיט/ה אותו היה מקבל/ת את הלקוחות של סוכן/ת אחר/ת.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { type AgentRow, type ConversationState, runAgentTurn } from "../whatsapp-webhook/agent.ts";
import { GABRIELA_SONNET } from "../whatsapp-webhook/agent-model.ts";
import { addressNote, genderOf } from "../whatsapp-webhook/voice-reply.ts";
import { buildTimingRow, newTurnTiming, recordTurnTiming } from "../whatsapp-webhook/turn-timing.ts";
import { hashInviteToken } from "../_shared/invite-token.ts";
import { AGENT_TYPED_KINDS, scanInjection, typedGuard } from "../_shared/injection-scan.ts";
import { timingSafeEqual } from "../_shared/meta-leads.ts";
import { paidSubscriptionOk } from "../_shared/paid-tier.ts";
import type { OutboxItem } from "../whatsapp-webhook/lookup_turn.ts";
import { agendaCards, liveItems } from "./items.ts";
import { chunk, recapOf, SentenceBuffer, splitMessages } from "./speech.ts";

const TOKEN_SHA256 = "9affdd522e4facf678203d7968e010bf452a462aaf657e161a3aa15f9bf2e6c4";
const TURN_TIMEOUT_MS = 45_000;
const MODEL_LABEL = "gabriela-live";
const SITE = "https://shuknadlan.co.il";

const LIVE_TOOLS: ReadonlySet<string> = new Set([
  "list_clients",
  "client_matches",
  "property_matches",
  "list_properties",
  "search_properties",
  "market_deals_lookup",
  "list_leads",
  "agenda_list",
  "agenda_free_slots",
  "list_showings",
]);
const LIVE_DENIED = "בשיחה הזו אפשר רק לבדוק ולקרוא. יש לומר שאת הפעולה עצמה עושים בוואטסאפ או ב-CRM.";

const LIVE_NOTE = "**זו שיחה קולית חיה, כמו שיחת טלפון, והתשובה מוקראת תוך כדי כתיבה.** " +
  "לענות במשפט אחד עד שלושה, כמו שמדברים: בלי רשימות, כוכביות, אימוג'י, סוגריים, קישורים או מספרי טלפון. " +
  "יש הרבה תוצאות - לומר כמה, להזכיר שתיים ולשאול אם להמשיך. " +
  // את "רגע..." אומרת ElevenLabs (soft timeout). טקסט שלנו לפני כלי מבטל אותו ונאמר רק בסוף התור
  'לא לכתוב דבר לפני קריאה לכלי (לא "רגע" ולא "בודקת"): התשובה מתחילה בתוצאה. על עצמך תמיד בלשון נקבה. ' +
  'בלי לוכסן בין מילים ("הלקוח/ה"). הטקסט של הסוכן/ת הוא תמלול: שם או רחוב שנשמע משובש - לשאול ולא לנחש. ' +
  "בשיחה הזו אפשר רק לבדוק ולקרוא, לא לשמור ולא לשלוח. " +
  'כרטיס או רשימה שכלי שלח, וגם פריטי היומן, מופיעים עכשיו במסך של הסוכן/ת: לומר "שמתי לך על המסך", ולא "שלחתי".';

const CALL_TTL_MS = 60_000;
const AGENT_COLS = "id, agency_id, display_name, tier, active, billing_status, gender";
type LiveAgent = AgentRow & { active: boolean; billing_status: string };
type LiveCall = { callId: string; until: number; agent: LiveAgent };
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
  const { history, userText } = splitMessages(body?.messages);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let hit = calls.get(callToken);
  if (!hit || arrivedAt - hit.at > CALL_TTL_MS) {
    for (const [k, v] of calls) if (arrivedAt - v.at > CALL_TTL_MS) calls.delete(k);
    const { data, error } = await supabase.from("gabriela_live_calls")
      .select(`id, started_at, limit_seconds, agent:agency_members!inner(${AGENT_COLS})`)
      .eq("token_hash", await hashInviteToken(callToken)).is("ended_at", null).maybeSingle();
    if (error) return json({ error: "agent_read_failed" }, 503);
    if (!data) return json({ error: "unauthorized" }, 401);
    // deno-lint-ignore no-explicit-any
    const d = data as any;
    hit = { call: { callId: d.id, until: Date.parse(d.started_at) + d.limit_seconds * 1000, agent: d.agent }, at: arrivedAt };
    calls.set(callToken, hit);
  }
  const { callId, until, agent } = hit.call;
  if (!paidSubscriptionOk(agent)) return json({ error: "live_tier" }, 403);

  const findings = scanInjection(userText, AGENT_TYPED_KINDS);
  const turnText = findings.length ? `${userText}\n${typedGuard(findings)}` : userText;
  const outbox: OutboxItem[] = [];

  const conv: ConversationState = {
    history,
    pending_images: [],
    last_property_id: null,
    last_client_id: null,
    address_note: [LIVE_NOTE, addressNote(genderOf(agent.gender), false)].filter(Boolean).join("\n"),
  };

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
  const enc = new TextEncoder();
  let hungUp = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let firstMs: number | null = null;
      let answer = "";
      const send = (line: string) => {
        if (!hungUp) controller.enqueue(enc.encode(line));
      };
      const say = (text: string) => {
        firstMs ??= Date.now() - arrivedAt;
        answer += text;
        send(chunk(id, MODEL_LABEL, { content: text }));
      };
      send(chunk(id, MODEL_LABEL, { role: "assistant", content: "" }));
      const sentences = new SentenceBuffer(say);
      let outcome = "ok";
      // אחרי [DONE]: ElevenLabs מתחילה לדבר רק כשהתשובה הסתיימה, וכתיבה לפניו היא השהיה
      const afterTurn = async () => {
        const done = outcome === "ok" && !hungUp && !!userText;
        const items = done ? liveItems(outbox, SITE) : [];
        const work: PromiseLike<unknown>[] = [
          touched,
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
        if (done) {
          const recap = recapOf([...history, { role: "user", content: userText }, { role: "assistant", content: answer.trim() }]);
          work.push(supabase.from("gabriela_live_calls").update({ recap }).eq("id", callId).is("ended_at", null));
        }
        if (items.length) {
          work.push(supabase.from("gabriela_live_items")
            // החדש ראשון, ובתוך תשובה הסדר שלה. פריט שנמצא שוב עולה לראש
            .upsert(items.map((i, n) => ({ ...i, call_id: callId, created_at: new Date(arrivedAt - n).toISOString() })), { onConflict: "call_id,url" }));
        }
        await Promise.allSettled(work);
      };
      try {
        // שתיקה: ElevenLabs מבקשת תור בלי משפט חדש. שגיאה כאן הייתה מנתקת את השיחה
        if (!userText) {
          sentences.push("אני כאן, אפשר להמשיך.");
        } else if (arrivedAt > until) {
          sentences.push("הזמן של השיחה נגמר. אפשר להמשיך איתי בוואטסאפ.");
        } else {
          await runAgentTurn({
            supabase,
            agent,
            conv,
            userContent: [{ type: "text", text: turnText }],
            userSummary: userText,
            allowedTools: LIVE_TOOLS,
            deniedToolMessage: LIVE_DENIED,
            outbox,
            signal: abort.signal,
            timing,
            model: GABRIELA_SONNET,
            effort: "low",
            onText: (delta) => sentences.push(delta),
            onToolResult: (name, result) => {
              if (name === "agenda_list" || name === "list_showings") outbox.push(...agendaCards(result, SITE));
            },
          });
        }
        sentences.flush();
      } catch (err) {
        outcome = hungUp ? "interrupted" : abort.signal.aborted ? "timeout" : "error";
        if (!hungUp) {
          console.error("live turn failed", String((err as Error)?.message || err).slice(0, 300));
          say("סליחה, משהו נתקע לי. אפשר לומר את זה שוב?");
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
