// אב-טיפוס למדידה: גבריאלה בשיחה קולית חיה. docs/gabriela-live-crm-plan.md, סעיף 8.1.
//
// ElevenLabs מתמללת ומקריאה, וקוראת לכאן כאילו זה מודל (Custom LLM, צורת
// chat/completions בזרימה). כאן רץ runAgentTurn הקיים.
//
// מה שומר על האב-טיפוס:
//   • סוכן/ת אחד/ת בלבד, מהסוד GABRIELA_LIVE_TEST_AGENT. בלעדיו 503 - זה גם המתג.
//   • כלי קריאה בלבד. אין כתיבה, אין ארנק, ואין הודעה יוצאת.
//   • הטוקן אקראי (256 ביט), ורק ה-SHA-256 שלו כאן. אחרי EXPIRES_AT הכול נסגר.
//   • ההיסטוריה מגיעה מ-ElevenLabs ואינה נשמרת אצלנו; ביומן זמנים בלבד, בלי תוכן.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { type AgentRow, type ConversationState, runAgentTurn } from "../whatsapp-webhook/agent.ts";
import { newTurnTiming } from "../whatsapp-webhook/turn-timing.ts";
import { timingSafeEqual } from "../_shared/meta-leads.ts";
import { paidSubscriptionOk } from "../_shared/paid-tier.ts";
import { chunk, SentenceBuffer, splitMessages } from "./speech.ts";

const TOKEN_SHA256 = "9affdd522e4facf678203d7968e010bf452a462aaf657e161a3aa15f9bf2e6c4";
const EXPIRES_AT = Date.parse("2027-01-15T00:00:00Z");
const TURN_TIMEOUT_MS = 45_000;
const MODEL_LABEL = "gabriela-live";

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
  "לפני קריאה לכלי - משפט קצר אחד כמו \"רגע, בודקת\". " +
  "בלי לוכסן בין מילים (\"הלקוח/ה\"). הטקסט של הסוכן/ת הוא תמלול: שם או רחוב שנשמע משובש - לשאול ולא לנחש. " +
  "בשיחה הזו אפשר רק לבדוק ולקרוא, לא לשמור ולא לשלוח.";

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const arrivedAt = Date.now();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqual(await sha256Hex(token), TOKEN_SHA256)) return json({ error: "unauthorized" }, 401);
  const agentId = (Deno.env.get("GABRIELA_LIVE_TEST_AGENT") || "").trim();
  if (!agentId || arrivedAt > EXPIRES_AT) return json({ error: "live_off" }, 503);

  const body = await req.json().catch(() => null);
  const { history, userText } = splitMessages(body?.messages);
  if (!userText) return json({ error: "empty_turn" }, 400);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: agent, error } = await supabase.from("agency_members")
    .select("id, agency_id, display_name, tier, active, billing_status, gender")
    .eq("id", agentId).maybeSingle();
  if (error) return json({ error: "agent_read_failed" }, 503);
  if (!agent || !paidSubscriptionOk(agent)) return json({ error: "live_tier" }, 403);

  const conv: ConversationState = {
    history,
    pending_images: [],
    last_property_id: null,
    last_client_id: null,
    address_note: LIVE_NOTE +
      (agent.gender === "male" ? " לפנות אליו בלשון זכר." : agent.gender === "female" ? " לפנות אליה בלשון נקבה." : ""),
  };

  const id = `live-${crypto.randomUUID()}`;
  const timing = newTurnTiming();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TURN_TIMEOUT_MS);
  const enc = new TextEncoder();
  let hungUp = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let firstMs: number | null = null;
      let chars = 0;
      const send = (line: string) => {
        if (!hungUp) controller.enqueue(enc.encode(line));
      };
      const say = (text: string) => {
        firstMs ??= Date.now() - arrivedAt;
        chars += text.length;
        send(chunk(id, MODEL_LABEL, { content: text }));
      };
      send(chunk(id, MODEL_LABEL, { role: "assistant", content: "" }));
      const sentences = new SentenceBuffer(say);
      let outcome = "ok";
      try {
        const answer = await runAgentTurn({
          supabase,
          agent: agent as AgentRow,
          conv,
          userContent: [{ type: "text", text: userText }],
          userSummary: userText,
          allowedTools: LIVE_TOOLS,
          deniedToolMessage: LIVE_DENIED,
          signal: abort.signal,
          timing,
          onText: (delta) => sentences.push(delta),
        });
        sentences.flush();
        // סירוב או תור ריק: הנוסח נקבע אחרי הזרימה, ולכן לא יצא בה
        if (firstMs === null) {
          sentences.push(answer);
          sentences.flush();
        }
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
          `tools=${timing.toolNames.join(",") || "-"} in_chars=${userText.length} out_chars=${chars}`,
      );
      send(chunk(id, MODEL_LABEL, {}, "stop"));
      send("data: [DONE]\n\n");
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
