import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.120.0";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { anthropicRow, logAiUsage } from "../_shared/ai-usage.ts";
import { evalPromptParts } from "../whatsapp-webhook/agent.ts";
import { TOOLS as PUBLIC_TOOLS } from "../whatsapp-webhook/public-agent.ts";
import { CSM_TOOLS } from "../whatsapp-webhook/csm-tools.ts";
import { LIVE_READS, LIVE_WRITES } from "../whatsapp-webhook/live-actions.ts";
import { buildChunks, type Day, type Known, masker, readAnswer, SCHEMA, SYSTEM_PROMPT, toolLines, userPrompt } from "./lib.ts";

// ============================================================================
// מה גבריאלה לא הצליחה - סריקה יומית של השיחות (docs/gabriela-gaps.md)
//
// ‏pg_cron קורא כל עשר דקות בבוקר, רק כשיש יום שמחכה (gabriela_gap_next_day).
// כל יום: תפיסה (gabriela_gap_claim) -> השיחות (gabriela_gap_day) -> ניקוי שמות
// וטלפונים -> המודל, מול הנושאים הקיימים ורשימת הכלים של היום -> שמירה.
// הדוח רק ממליץ: שום דבר כאן אינו משנה את גבריאלה.
//
// אימות: cron / service_role, או JWT של מנהל/ת פלטפורמה (הכפתור ב-CRM).
// ביומן: ימים ומספרים בלבד, בלי תוכן.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const MODEL = Deno.env.get("GABRIELA_GAPS_MODEL") || "claude-sonnet-5-5";
// הפונקציה נעצרת אחרי 150 שניות. מנה מתחילה רק כשנשאר לקריאה שלה זמן; השאר בהרצה הבאה
const START_BEFORE_MS = 55_000;
const CALL_TIMEOUT_MS = 85_000;

function corsHeaders() {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-alert-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: corsHeaders() });
}

async function authorize(req: Request): Promise<Response | null> {
  const internal = authorizeInternalCaller(req);
  if (internal.ok) return null;
  const auth = req.headers.get("Authorization") || "";
  if (!auth) return json({ error: internal.error, detail: internal.detail }, internal.status);
  const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data, error } = await authed.rpc("current_is_platform_admin");
  return !error && data === true ? null : json({ error: "forbidden" }, 403);
}

const TOOLS_TEXT = [
  "<tools_today>\nגבריאלה של הסוכנים בוואטסאפ:", toolLines(evalPromptParts().tools),
  "\nבשיחה קולית ב-CRM יש לה רק חלק מהם: " + [...LIVE_READS, ...LIVE_WRITES].join(", "),
  "\nגבריאלה של הגולשים:", toolLines(PUBLIC_TOOLS),
  "\nגבריאלה של צוות ההטמעה:", toolLines(CSM_TOOLS), "</tools_today>",
].join("\n");

async function ask(client: Anthropic, chunk: string, known: Known[]): Promise<unknown> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 12000,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    // קבוע בין קריאות: 14 הימים הראשונים ויום עמוס קוראים אותו מהמטמון
    system: [{ type: "text", text: SYSTEM_PROMPT + "\n\n" + TOOLS_TEXT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: userPrompt(chunk, known) }],
  }, { timeout: CALL_TIMEOUT_MS, maxRetries: 0 });
  logAiUsage(anthropicRow("gabriela_gaps", response.model || MODEL, response.usage));
  if (response.stop_reason !== "end_turn") throw new Error(`stop_${response.stop_reason}`);
  return JSON.parse(response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
}

/** סורקת את המנות שנותרו ביום. כל מנה נשמרת לבד, ולכן נושא שנפתח באחת מוכר בבאה. */
async function scanDay(supabase: SupabaseClient, client: Anthropic, day: string, hasTime: () => boolean) {
  const [dayR, scanR] = await Promise.all([
    supabase.rpc("gabriela_gap_day", { p_day: day }),
    supabase.from("gabriela_gap_scans").select("chunks_done").eq("day", day).single(),
  ]);
  const dbErr = dayR.error ?? scanR.error;
  if (dbErr) throw new Error(`db_${dbErr.code}`);
  const data = dayR.data as Day;
  const mask = masker(data.names);
  const { chunks, refs } = buildChunks(data, mask);
  const total = Math.max(1, chunks.length);   // יום ריק נסגר בלי קריאה למודל
  let topics = 0;
  // המנות נבנות מחדש בכל הרצה. סיכום קולי שיצא בינתיים מההיסטוריה יכול לקצר את היום אל
  // מתחת למה שכבר נסרק: אין מה לסרוק, והיום נסגר (אחרת הוא נשאר "רץ" עד שנספר כתקלה)
  if (scanR.data!.chunks_done >= total) {
    const { error } = await supabase.from("gabriela_gap_scans").update({ status: "done" }).eq("day", day).eq("status", "running");
    if (error) throw new Error(`db_${error.code}`);
  }
  for (let i = scanR.data!.chunks_done; i < total; i++) {
    if (!hasTime()) {
      await supabase.from("gabriela_gap_scans").update({ status: "partial" }).eq("day", day).eq("status", "running");
      return { day, partial: true, chunks: `${i}/${total}`, topics };
    }
    const { data: known, error: kErr } = await supabase.from("gabriela_gaps")
      .select("id, kind, title, detail, exists_today, status").order("created_at", { ascending: false }).limit(500);
    if (kErr) throw new Error(`db_${kErr.code}`);
    const out = readAnswer(chunks[i] ? await ask(client, chunks[i], known as Known[]) : null, known as Known[], refs, mask);
    const { error } = await supabase.rpc("gabriela_gap_save", {
      p_day: day, p_chunk: i, p_last: i + 1 >= total, p_messages: data.messages.length,
      p_declined: out.declined, p_items: out.items, p_updates: out.updates,
    });
    if (error) throw new Error(`db_${error.code}`);
    topics += out.items.length;
  }
  return { day, messages: data.messages.length, topics };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const denied = await authorize(req);
  if (denied) return denied;
  if (!ANTHROPIC_KEY) return json({ error: "anthropic_not_configured" }, 503);

  const started = Date.now();
  const hasTime = () => Date.now() - started < START_BEFORE_MS;
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const client = new Anthropic({ apiKey: ANTHROPIC_KEY });
  const days: Record<string, unknown>[] = [];
  while (hasTime()) {
    const { data: day, error } = await supabase.rpc("gabriela_gap_claim");
    if (error) return json({ error: "db_error", detail: error.code }, 500);
    if (!day) break;
    try {
      days.push(await scanDay(supabase, client, String(day), hasTime));
    } catch (err) {
      const reason = err instanceof Anthropic.APIError ? `api_${err.status ?? "network"}` : String((err as Error)?.message || err).slice(0, 80);
      console.error("gabriela-gaps failed", day, reason);
      await supabase.from("gabriela_gap_scans").update({ status: "failed", error: reason }).eq("day", String(day)).eq("status", "running");
      days.push({ day, error: reason });
      break;   // תקלה של הספק או המסד תחזור גם ביום הבא. ה-cron מנסה שוב
    }
  }
  const { data: announced, error: aErr } = await supabase.rpc("gabriela_gap_announce");
  if (aErr) console.error("gabriela-gaps announce failed", aErr.code);
  console.log("gabriela-gaps", JSON.stringify({ days, announced }));
  return json({ days, announced: announced ?? 0 });
});
