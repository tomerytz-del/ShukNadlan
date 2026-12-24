// ============================================================================
// wa-template-check - פעם ביום: האם כל תבנית וואטסאפ שהקוד שולח באמת מאושרת ב-Meta.
//
// קריאה בלבד מול Meta. התוצאות עוברות ל-wa_template_check_apply, שמשווה למצב הקודם
// וכותבת התראה למנהל/ת הפלטפורמה רק כשמשהו השתנה. גם כשל בבדיקה עצמה נרשם ומתריע.
//
// נקראת מ-pg_cron (x-alert-cron-secret) או ידנית (service role). verify_jwt = false,
// והאימות כאן: authorizeInternalCaller, fail-closed. docs/whatsapp-setup.md.
// ============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { evaluateTemplates, fetchTemplates, type TemplateResult } from "../_shared/wa-templates.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function check(): Promise<TemplateResult[]> {
  // ‏_check: מצב הבדיקה עצמה. המיגרציה וה-probe מזהים את השורה לפי המפתח הזה
  const self = { key: "_check", label: "הבדיקה היומית של התבניות" };
  let error = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 3000));
    try {
      const live = await fetchTemplates({
        token: Deno.env.get("WHATSAPP_TOKEN") || "",
        // מזהה החשבון (WABA) אינו סוד: docs/whatsapp-setup.md, "המזהים של החשבון"
        wabaId: Deno.env.get("WHATSAPP_WABA_ID") || "1414200433976496",
        version: Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0",
      });
      return [{ ...self, problem: null, detail: "עובדת" }, ...evaluateTemplates((n) => Deno.env.get(n), live)];
    } catch (err) {
      error = (err as Error).message;
    }
  }
  console.error("wa-template-check:", error);
  return [{ ...self, problem: "failed", detail: `לא הצלחנו לבדוק מול Meta. ${error}` }];
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  const results = await check();
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await supabase.rpc("wa_template_check_apply", { p_results: results });
  if (error) {
    console.error("wa-template-check: apply failed", error.message);
    return json({ error: "db_error", detail: error.message }, 500);
  }
  return json({ ok: true, ...data });
});
