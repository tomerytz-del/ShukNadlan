// ============================================================================
// _shared/call-review.ts - המנטור עובר על שיחה של סוכן/ת: ה-I/O
//
// צעד נפרד אחרי analyzeCall ב-twilio-voice: הסיכום והוואטסאפ כבר יצאו, וכאן המנטור (עם השיטה
// של הסוכנים) מזהה התנגדויות ונותן עצות לשיחה הבאה. **לא נכשל בקול:** תקלה לא משנה את השיחה -
// היא נרשמת ב-agent_calls.review_error, ובכרטיס יש "ניתוח חוזר". הפורמט והפרומפט ב-
// call-review-format.ts. docs/call-tracking.md, "המנטור עובר על השיחה".
// ============================================================================
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { CSM_ANALYSIS_MODEL, forcedToolCall } from "./csm-model.ts";
import { type AgentCallReview, CALL_REVIEW_TOOL, callReviewSystem, cleanAgentCallReview } from "./call-review-format.ts";

const MODEL = CSM_ANALYSIS_MODEL("CALL_REVIEW_MODEL");
/* שיחה קצרה מזה (תיאום, טעות במספר) אין בה מה לנתח, ולא משלמים עליה */
export const CALL_REVIEW_MIN_CHARS = 200;

/* ריצה שהתחילה לפני יותר מזה ולא סיימה - נחשבת שנקטעה, ומותר להתחיל שוב */
export const CALL_REVIEW_CLAIM_MS = 5 * 60_000;

export type CallReviewResult = { ok: true; review: AgentCallReview } | { ok: false; error: string; busy?: true };

async function fail(service: SupabaseClient, callId: string, error: string): Promise<CallReviewResult> {
  // התפיסה משתחררת: "ניתוח חוזר" אחרי כשל לא מחכה 5 דקות
  await service.from("agent_calls").update({ review_error: error, review_started_at: null }).eq("id", callId);
  return { ok: false, error };
}

/** ניתוח המנטור לשיחה אחת. לעולם לא זורק. */
export async function reviewAgentCall(service: SupabaseClient, callId: string): Promise<CallReviewResult> {
  try {
    const { data: call } = await service.from("agent_calls").select("id, status, transcript").eq("id", callId).maybeSingle();
    if (!call) return { ok: false, error: "השיחה לא נמצאה." };
    // הודעה קולית (שיחה שלא נענתה עם הקלטה) היא חד-צדדית - אין בה מכירה לנתח
    if (call.status !== "answered") return { ok: false, error: "רק שיחה שנענתה מנותחת." };
    const transcript = String(call.transcript || "");
    if (transcript.length < CALL_REVIEW_MIN_CHARS) return { ok: false, error: "השיחה קצרה מדי לניתוח." };
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return fail(service, callId, "ניתוח המנטור עדיין לא מופעל.");

    // תפיסה בתנאי: שתי ריצות על אותה שיחה (האוטומטית ולחיצה) לא משלמות פעמיים
    const now = new Date();
    const { data: claimed } = await service.from("agent_calls").update({ review_started_at: now.toISOString() })
      .eq("id", callId)
      .or(`review_started_at.is.null,review_started_at.lt.${new Date(now.getTime() - CALL_REVIEW_CLAIM_MS).toISOString()}`)
      .select("id");
    if (!claimed?.length) return { ok: false, error: "המנטור כבר עובר על השיחה. אפשר לחזור בעוד כמה דקות.", busy: true };

    const res = await forcedToolCall({
      feature: "call_review", model: MODEL, maxTokens: 6000, system: callReviewSystem(transcript),
      tool: CALL_REVIEW_TOOL, content: "התמלול:\n" + transcript.slice(0, 60000),
    });
    if ("error" in res) return fail(service, callId, "ניתוח המנטור נכשל. אפשר לנסות שוב בעוד כמה דקות.");
    const review = cleanAgentCallReview(res.input);
    if (!review) return fail(service, callId, "ניתוח המנטור יצא ריק. אפשר לנסות שוב.");

    const { error } = await service.from("agent_calls")
      .update({ review, reviewed_at: new Date().toISOString(), review_error: null }).eq("id", callId);
    if (error) {
      console.error("call review save failed", error.message);
      return fail(service, callId, "הניתוח הושלם אבל לא נשמר. אפשר לנסות שוב.");
    }
    return { ok: true, review };
  } catch (err) {
    console.error("call review threw", err);
    return { ok: false, error: "ניתוח המנטור נכשל. אפשר לנסות שוב בעוד כמה דקות." };
  }
}
