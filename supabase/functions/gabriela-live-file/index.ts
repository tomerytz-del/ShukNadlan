// קובץ שהועלה ב"קובץ" שבשיחה החיה עם גבריאלה, והשלמת שורות שחסר בהן פרט. docs/gabriela-live-crm-plan.md
//
// { action: "file", call_id, file_name, file_base64, parcel? }
//      → { kind: "properties" | "people" }   הקובץ מחכה ל"כן" (property_import_jobs / lead_import_jobs, note)
//      → { kind: "planning" }                דף מידע תכנוני: נשמר לחלקה, והכרטיס על המסך
//      → { kind: "parcel", parcels }         הדף של כמה חלקות: שולחים שוב עם parcel
//      → { kind: "unknown" }                 לא זוהה. ‏CSV של אנשי קשר הדפדפן יודע לפתוח בעצמו
// { action: "rows", job_id }                 → { target, rows } השורות שמחכות להשלמה
// { action: "answer", job_id, answers }      → { inserted, failed, target, rows } ומה שנשאר
//
// לחוד מ-gabriela-live-session: קריאת אקסל ו-PDF היא קוד כבד, ופתיחת שיחה לא צריכה לחכות לו.
// שום דבר אינו נקלט כאן: הקליטה רק אחרי "כן" בשיחה (live-actions.ts). הסוכן/ת מה-JWT בלבד.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { uuidOr } from "../_shared/agent-deep-link.ts";
import { corsHeaders, json } from "../_shared/projects.ts";
import { paidSubscriptionOk } from "../_shared/paid-tier.ts";
import { answerLeadRows, pendingLeadRows, prepareLeadImportJob } from "../whatsapp-webhook/lead-import.ts";
import { planningSheetIntake } from "../whatsapp-webhook/planning-sheet-intake.ts";
import { prepareImportJob, TOO_MANY_ROWS } from "../whatsapp-webhook/property-import.ts";

const MAX_BYTES = 5 * 1024 * 1024;
const SITE = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/$/, "");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const authed = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
  });
  const { data: user } = await authed.auth.getUser();
  if (!user?.user) return json({ error: "unauthorized" }, 401);

  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: me, error: meErr } = await service.from("agency_members")
    .select("id, agency_id, tier, billing_status, active")
    .eq("user_id", user.user.id).is("released_at", null).maybeSingle();
  if (meErr) return json({ error: "db_error" }, 500);
  if (!me) return json({ error: "no_matching_agent_profile" }, 403);

  const body = await req.json().catch(() => ({}));

  if (body?.action === "rows" || body?.action === "answer") {
    const jobId = uuidOr(body.job_id);
    if (!jobId) return json({ error: "invalid_body" }, 400);
    if (body.action === "answer" && (!Array.isArray(body.answers) || !body.answers.length || body.answers.length > 300)) {
      return json({ error: "invalid_body" }, 400);
    }
    const r = body.action === "rows" ? await pendingLeadRows(service, me.id, jobId)
      : await answerLeadRows(service, me, jobId, body.answers.filter((a: unknown) => a && typeof a === "object" && !Array.isArray(a)));
    return r.ok === true ? json(r) : json({ error: "import_rows", message: r.error }, 409);
  }

  if (body?.action !== "file") return json({ error: "invalid_body" }, 400);
  if (!paidSubscriptionOk(me)) return json({ error: "live_tier" }, 403);
  const callId = uuidOr(body.call_id);
  const base64 = typeof body.file_base64 === "string" ? body.file_base64 : "";
  if (!callId || !base64) return json({ error: "invalid_body" }, 400);
  if (base64.length > MAX_BYTES * 1.4) return json({ error: "file_too_large" }, 413);
  // גם לשיחה שנותקה: בבחירת הקובץ הדף מוסתר, והקובץ מחכה חצי שעה לשיחה שממשיכה
  const { data: call } = await service.from("gabriela_live_calls").select("id").eq("id", callId).eq("agent_id", me.id).maybeSingle();
  if (!call) return json({ error: "not_found" }, 404);

  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)); } catch (_) { return json({ error: "invalid_body" }, 400); }
  if (bytes.length > MAX_BYTES) return json({ error: "file_too_large" }, 413);
  const name = String(body.file_name || "").slice(0, 200);

  // ‏%PDF: לפי התוכן, כי בטלפון הסוג והסיומת חסרים לפעמים
  if (String.fromCharCode(...bytes.subarray(0, 4)) === "%PDF") {
    const parcel = Number.isInteger(body.parcel) ? `חלקה ${body.parcel}` : "";
    const sheet = await planningSheetIntake({ supabase: service, agentId: me.id, bytes, caption: parcel, siteBase: SITE });
    if (!sheet) return json({ kind: "unknown" });
    if (sheet.kind === "text") return sheet.parcels ? json({ kind: "parcel", parcels: sheet.parcels }) : json({ kind: "planning", message: sheet.text });
    const { error } = await service.from("gabriela_live_items").upsert(
      { call_id: callId, title: "דף מידע תכנוני", label: "לפתיחה", url: sheet.url, created_at: new Date().toISOString() },
      { onConflict: "call_id,url" },
    );
    if (error) {
      console.error("live planning card failed", error.message);
      return json({ error: "db_error" }, 500);
    }
    return json({ kind: "planning" });
  }

  const properties = await prepareImportJob(service, me, bytes, name, "crm");
  const block = properties || await prepareLeadImportJob(service, me, bytes, name, "crm");
  if (!block) return json({ kind: "unknown" });
  if (block === TOO_MANY_ROWS) return json({ error: "file_too_many_rows" }, 413);
  return json({ kind: properties ? "properties" : "people" });
});
