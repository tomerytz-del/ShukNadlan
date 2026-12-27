// ============================================================================
// _shared/csm-model.ts - קריאה אחת למודל שהתשובה שלה היא קלט של כלי (סיכום שיחה, ניתוח, קריאת הסכם)
//
// **לא tool_choice כפוי.** ‏Sonnet 5.5 (וכל מודל שהחשיבה בו תמיד פעילה) מחזיר 400 על
// `tool_choice: { type: "tool" }`, וכך מ-29.11.2026 כל סיכום שיחה של ההטמעה נכשל. במקום זה: כלי אחד,
// הוראה מפורשת לקרוא לו, וניסיון שני אם המודל ענה בטקסט. ‏csm_model_test ב-office_coach_test חוסם חזרה.
//
// כשל ברשת או ב-API מחזיר { error } (ולא זורק), כי אף אחד מהקוראים לא משנה מצב שיחה בגללו.
// הודעת ה-API נרשמת ביומן, לא רק הסטטוס: "400" לבדו הסתיר את הסיבה חודש. docs/csm-adoption.md.
// ============================================================================
import Anthropic from "npm:@anthropic-ai/sdk@0.120.0";
import { type AiFeature, anthropicRow, logAiUsage } from "./ai-usage.ts";

export const CSM_ANALYSIS_MODEL = (override: string) =>
  Deno.env.get(override) || Deno.env.get("COACH_ASK_MODEL") || "claude-sonnet-5-5";

/** החשיבה נספרת בתוך max_tokens, ולכן מתווספת למה שהכלי עצמו צריך. עם 6,000 ניתוח המנטור נחתך גם על תמלול
 *  של 2,700 תווים (27.12.2026). זו תקרה ולא יעד: משלמים רק על מה שנכתב בפועל. */
const THINKING_ROOM = 14000;
/** מעל 21,333 ה-SDK זורק לפני השליחה ("Streaming is required") בקריאה בלי streaming, וכל קריאה כזו נכשלת */
const MAX_OUTPUT = 21000;

export async function toolCall(o: {
  feature: AiFeature; model: string; maxTokens: number; system: string; tool: { name: string };
  content: string | Anthropic.ContentBlockParam[]; ids?: { agent_id?: string | null; agency_id?: string | null };
}): Promise<{ input: unknown } | { error: "truncated" | "empty" | "model_failed" }> {
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") || "" });
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await client.messages.create({
        model: o.model,
        max_tokens: Math.min(o.maxTokens + THINKING_ROOM, MAX_OUTPUT),
        system: [{
          type: "text",
          text: `${o.system}\n\nהתשובה נמסרת רק בקריאה אחת לכלי ${o.tool.name}, עם כל השדות. טקסט מחוץ לכלי לא נקרא.`,
          cache_control: { type: "ephemeral" },
        }],
        tools: [o.tool as unknown as Anthropic.Tool],
        tool_choice: { type: "auto" },
        messages: [{ role: "user", content: o.content }],
      });
      logAiUsage(anthropicRow(o.feature, response.model || o.model, response.usage, o.ids));
      // פלט שנחתך באמצע הכלי הוא קלט חלקי - כשל, ולא ניתוח חסר שנשמר כתקין
      if (response.stop_reason === "max_tokens") {
        console.error(`${o.feature} hit max_tokens`);
        return { error: "truncated" };
      }
      const use = response.content.find((b) => b.type === "tool_use") as Anthropic.ToolUseBlock | undefined;
      if (use) return { input: use.input };
      console.warn(`${o.feature} answered without the tool`, response.stop_reason, attempt);
    }
    return { error: "empty" };
  } catch (err) {
    console.error(`${o.feature} model call failed`, err instanceof Anthropic.APIError ? `${err.status} ${String(err.message).slice(0, 300)}` : String((err as Error)?.message || err).slice(0, 300));
    return { error: "model_failed" };
  }
}
