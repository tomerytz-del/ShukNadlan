// ============================================================================
// _shared/coach/csm.ts — מנטור ההטמעה: שאלה חופשית של צוות ההטמעה
//
// מנטור נפרד משלושת המנטורים של הסוכנים: אין לו סיכום יומי ואין לו כפתורים,
// והנתונים שלו הם תיק ההטמעה כולו (csm_agents_overview). שני ערוצים:
// ‏csm-workspace (‏action = ask_mentor, הלשונית "המנטור" ב-/csm) ו-csm_ask_mentor
// של גבריאלה מול הצוות (whatsapp-webhook/csm-chat.ts). **הזהות היא תמיד
// csm_staff.id של מי שזוהה/תה** (JWT או טלפון), לא פרמטר. docs/csm-adoption.md.
//
// מה יוצא למודל: שמות משרדים וסוכנים (ציבוריים באתר), עיר, מסלול, השלב
// בצנרת ומספרי שימוש. **לא** טלפון, מייל, כתובת או ת.ז. - המנטור ממליץ את מי
// להתחיל ואיך, ומנהלת ההטמעה רואה את פרטי הקשר במסך.
// ============================================================================
import { mentorQuestionCheck } from "../injection-scan.ts";
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.120.0";
import { askHistory, cleanAnswer, cleanQuestion, type Row, splitGap } from "./payload.ts";
import { CSM_SYSTEM, CSM_TIP_QUESTION, csmPortfolio, csmTipPayload, num } from "./csm-prompt.ts";
import { anthropicRow, logAiUsage } from "../ai-usage.ts";

const MODEL = Deno.env.get("COACH_ASK_MODEL") || "claude-sonnet-5-5";
// צוות ההטמעה שואל/ת יותר מסוכן/ת - זה כלי העבודה שלו/ה. חלון של 24 שעות.
export const CSM_DAILY = Math.max(1, Number(Deno.env.get("COACH_CSM_DAILY")) || 30);

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  return client ??= new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") || "" });
}

/* הזיכרון של המנטור: הניתוח הכולל האחרון של שיחות ההטמעה, בקיצור. אין ניתוח (או שהמיגרציה
   עוד לא רצה) - null והמנטור עונה כמו קודם. */
async function csmLearned(service: SupabaseClient): Promise<Row | null> {
  const { data } = await service.from("csm_insight_reports").select("report, calls_count, created_at")
    .eq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const r = data?.report as Row | undefined;
  if (!r) return null;
  const top = <T>(v: unknown, n: number) => ((Array.isArray(v) ? v : []) as T[]).slice(0, n);
  return {
    as_of: String(data?.created_at || "").slice(0, 10), calls: data?.calls_count, headline: r.headline, confidence: r.confidence,
    objection_replies: top<Row>(r.objection_playbook, 6).map((o) => ({ type: o.problem_type, times: o.times, reply: o.best_reply })),
    script_changes: top<Row>(r.script_improvements, 4).map((x) => ({ stage: x.stage, issue: x.issue, suggestion: x.suggestion })),
    experiments: top<string>(r.next_experiments, 3),
  };
}

export type CsmAskResult =
  | { answer: string; remaining: number }
  | { error: string; status: number; remaining?: number };

/* ‏staffId: csm_staff.id שהקורא/ת כבר זיהה/תה (‏JWT ב-csm-workspace, טלפון
   בגבריאלה). כאן נבדק רק שהשורה פעילה. */
export async function askCsmMentor(
  service: SupabaseClient, staffId: string, rawQuestion: unknown, channel: "web" | "whatsapp" = "web",
): Promise<CsmAskResult> {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return { error: "coach_unavailable", status: 503 };
  const question = cleanQuestion(rawQuestion);
  if (question.length < 3) return { error: "bad_question", status: 400 };
  const { data: me } = await service.from("csm_staff").select("id, active").eq("id", staffId).maybeSingle();
  if (!me || !me.active) return { error: "not_allowed", status: 403 };
  const check = mentorQuestionCheck(question);
  if (check.findings.length) console.warn("csm mentor injection flagged", me.id, JSON.stringify(check.findings));
  if (check.refuse) return { error: "coach_refused", status: 422 };

  const since24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const since12 = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const [{ count: used, error: usedErr }, { data: past }, overview, fb, learned] = await Promise.all([
    service.from("csm_mentor_questions").select("id", { count: "exact", head: true })
      .eq("staff_id", me.id).gte("created_at", since24),
    service.from("csm_mentor_questions").select("question, answer")
      .eq("staff_id", me.id).gte("created_at", since12)
      .order("created_at", { ascending: false }).limit(3),
    service.rpc("csm_agents_overview"),
    service.from("csm_feedback").select("title, category, severity, csm_feedback_votes(count)")
      .in("status", ["open", "planned", "in_progress"]).limit(200),
    csmLearned(service),
  ]);
  if (usedErr || overview.error) return { error: "db_error", status: 500 };
  if (Number(used) >= CSM_DAILY) return { error: "coach_ask_quota", status: 429, remaining: 0 };

  const feedback = ((fb.data as Row[] | null) ?? [])
    .map((f) => ({ ...f, votes: num(((f.csm_feedback_votes as Row[] | undefined) ?? [])[0]?.count) }))
    .sort((a, b) => b.votes - a.votes);
  const data = csmPortfolio((overview.data as Row[]) ?? [], feedback);

  let response: Anthropic.Beta.Messages.BetaMessage;
  try {
    response = await anthropic().beta.messages.create({
      model: MODEL,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 2000,
      system: [{ type: "text", text: CSM_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [
        ...askHistory(past as Row[] | null),
        {
          role: "user",
          content: [
            { type: "text", text: JSON.stringify(data) },
            ...(learned ? [{ type: "text" as const, text: "מה למדנו משיחות ההטמעה (הניתוח הכולל האחרון): " + JSON.stringify(learned) }] : []),
            { type: "text", text: "השאלה: " + question + (check.guard ? "\n\n" + check.guard : "") },
          ],
        },
      ],
    });
  } catch (err) {
    console.error("csm mentor failed", err instanceof Anthropic.APIError ? err.status : "network");
    return { error: "coach_unavailable", status: 503 };
  }
  if (response.stop_reason === "refusal") return { error: "coach_refused", status: 422 };

  const raw = splitGap(response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
  const answer = cleanAnswer(raw.answer) ||
    (raw.gap ? "על זה עוד אין לי את השיטה של שוק נדל״ן. העברתי את הנושא לצוות כדי שיוסיפו אותו." : "");
  if (!answer) return { error: "coach_unavailable", status: 503 };

  const inputTokens = response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) +
    (response.usage.cache_creation_input_tokens ?? 0);
  logAiUsage(anthropicRow("csm_mentor", response.model || MODEL, response.usage));
  const { error: logErr } = await service.from("csm_mentor_questions").insert({
    staff_id: me.id, channel, question, answer, gap_topic: raw.gap,
    model: response.model, input_tokens: inputTokens, output_tokens: response.usage.output_tokens,
    cache_read_tokens: response.usage.cache_read_input_tokens ?? 0,
    cache_write_tokens: response.usage.cache_creation_input_tokens ?? 0,
  });
  if (logErr) console.error("csm mentor log failed", logErr.message);

  return { answer, remaining: Math.max(0, CSM_DAILY - Number(used) - 1) };
}

/* ---------- העצה היומית ----------
   ‏whatsapp-webhook?task=csm-mentor-tips, אחרי csm_mentor_tip_claim. לא נספרת
   במכסת השאלות שלה (היא לא שאלה), אבל נרשמת בעלויות (csm_mentor). התוצאה -
   התראה mentor_tip דרך _csm_notify, ומשם לפעמון ולוואטסאפ כמו שאר ההתראות. */
export async function csmMentorTip(service: SupabaseClient, staffId: string): Promise<string | null> {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return null;
  // היום בשעון ישראל: מחצות UTC של התאריך המקומי פחות שלוש שעות, ל-27 שעות -
  // מכסה את היום המקומי בקיץ ובחורף (פגישה אחת מאתמול בלילה אינה נזק)
  const ilDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const startIso = new Date(Date.parse(ilDay + "T00:00:00Z") - 3 * 3600000).toISOString();
  const [overview, fb, agenda] = await Promise.all([
    service.rpc("csm_agents_overview"),
    service.from("csm_feedback").select("title, category, severity, csm_feedback_votes(count)")
      .in("status", ["open", "planned", "in_progress"]).limit(200),
    service.from("csm_agenda").select("starts_at, title, agent_id").eq("staff_id", staffId).eq("status", "scheduled")
      .gte("starts_at", startIso).lt("starts_at", new Date(Date.parse(startIso) + 27 * 3600000).toISOString())
      .order("starts_at").limit(12),
  ]);
  if (overview.error) return null;
  const rows = (overview.data as Row[]) ?? [];
  const names = new Map(rows.map((r) => [r.agent_id, r.display_name as string]));
  const feedback = ((fb.data as Row[] | null) ?? [])
    .map((f) => ({ ...f, votes: num(((f.csm_feedback_votes as Row[] | undefined) ?? [])[0]?.count) }))
    .sort((a, b) => b.votes - a.votes);
  const meetings = ((agenda.data as Row[] | null) ?? []).map((g) => ({
    time: new Date(String(g.starts_at)).toLocaleTimeString("he-IL", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit" }),
    title: String(g.title || "פגישה"),
    agent: g.agent_id ? names.get(g.agent_id) ?? null : null,
  }));

  let response: Anthropic.Beta.Messages.BetaMessage;
  try {
    response = await anthropic().beta.messages.create({
      model: MODEL,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 700,
      system: [{ type: "text", text: CSM_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{
        role: "user",
        content: [
          { type: "text", text: JSON.stringify(csmTipPayload(csmPortfolio(rows, feedback), meetings)) },
          { type: "text", text: "השאלה: " + CSM_TIP_QUESTION },
        ],
      }],
    });
  } catch (err) {
    console.error("csm mentor tip failed", err instanceof Anthropic.APIError ? err.status : "network");
    return null;
  }
  if (response.stop_reason === "refusal") return null;
  logAiUsage(anthropicRow("csm_mentor", response.model || MODEL, response.usage));
  const raw = splitGap(response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
  return cleanAnswer(raw.answer) || null;
}
