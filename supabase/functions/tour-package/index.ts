// הפקה אוטומטית של חבילת הסיורים - שלב 3, עובד הצילום (docs/virtual-tour-360.md, "עובד הצילום").
//
// שני סוגי קוראים:
//   * מנהל/ת פלטפורמה (JWT): start {plan_model_id} - יוצר עבודה ומפעיל את tour_capture.yml.
//     בשלב הזה אין חיוב ואין כפתור לסוכנים (זה שלב 7), ולכן רק מנהל/ת פלטפורמה.
//   * העובד ב-GitHub Actions (x-tour-worker-secret = REEL_SITE_SECRET, אותו סוד של עובד הרילס):
//       job_data {job_id}  - תופס את העבודה, מריץ את planShots ומחזיר מודל, נקודות וכתובות העלאה חתומות
//       heartbeat {job_id} - העובד חי
//       captured {job_id}  - כל הקבצים בדלי: הפונקציה בודקת שהם שם לפני שהיא מסמנת
//       fail {job_id, error} - קוד בלבד
//
// הקבצים הולכים ל-pkg/<property_id>/raw/<job_id>/ בדלי property-tours: תיקייה לכל עבודה, כדי
// שהפקה חדשה לא תדרוס חבילה שכבר באוויר. הפונקציה אינה נוגעת ב-property_virtual_tours.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/morning.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { tokensMatch } from "../_shared/property-video.ts";
import { dispatchWorkflow } from "../_shared/gh-dispatch.ts";
import { isPlanModel } from "../_shared/plan-model.ts";
import { planShots } from "../_shared/tour-shots.ts";

const BUCKET = "property-tours";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHOT_ID = /^[a-z][a-z0-9_]{0,30}$/;
const CODE = /^[a-z0-9_]{1,40}$/;
// עובד שלא דיווח דופק כל כך הרבה זמן נחשב מת: עבודה שלו נתפסת מחדש, ולא חוסמת עבודה חדשה
const STALE_MS = 15 * 60 * 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(), "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any
type Sb = any;

function isWorker(req: Request): boolean {
  const secret = Deno.env.get("REEL_SITE_SECRET") || "";
  return secret.length >= 32 && tokensMatch(req.headers.get("x-tour-worker-secret") || "", secret);
}

function rawDir(propertyId: string, jobId: string): string {
  return `pkg/${propertyId}/raw/${jobId}`;
}

async function failStale(sb: Sb, planModelId: string) {
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  await sb.from("tour_package_jobs").update({ status: "failed", error: "stale", updated_at: new Date().toISOString() })
    .eq("plan_model_id", planModelId).in("status", ["queued", "capturing"])
    .or(`heartbeat_at.lt.${cutoff},and(heartbeat_at.is.null,created_at.lt.${cutoff})`);
}

async function start(sb: Sb, req: Request, body: Record<string, unknown>) {
  const auth = req.headers.get("Authorization");
  if (!auth) return json({ error: "unauthorized" }, 401);
  const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!u?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(auth);
  if (mfa) return json({ error: mfa.error }, mfa.status);
  const { data: member, error: mErr } = await sb.from("agency_members").select("id, is_platform_admin, active")
    .eq("user_id", u.user.id).maybeSingle();
  if (mErr) return json({ error: "db_error" }, 500);
  if (!member?.active || !member?.is_platform_admin) return json({ error: "forbidden" }, 403);

  const mid = String(body.plan_model_id || "");
  if (!UUID.test(mid)) return json({ error: "missing_fields" }, 400);
  const { data: m, error } = await sb.from("plan_models").select("id, status, property_id, archived_at").eq("id", mid).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!m) return json({ error: "not_found" }, 404);
  if (m.status !== "ready" || m.archived_at) return json({ error: "model_not_ready" }, 409);
  if (!m.property_id) return json({ error: "model_without_property" }, 409);

  await failStale(sb, mid);
  const { data: job, error: iErr } = await sb.from("tour_package_jobs")
    .insert({ property_id: m.property_id, plan_model_id: mid, created_by: member.id }).select("id").single();
  if (iErr) return json({ error: iErr.code === "23505" ? "job_running" : "db_error" }, iErr.code === "23505" ? 409 : 500);

  const d = await dispatchWorkflow("tour_capture.yml", { job_id: job.id });
  if (!d.ok) {
    console.error("tour-package dispatch:", d.error);
    await sb.from("tour_package_jobs").update({ status: "failed", error: "dispatch_failed", updated_at: new Date().toISOString() }).eq("id", job.id);
    return json({ error: "dispatch_failed" }, 502);
  }
  return json({ ok: true, job_id: job.id });
}

async function jobData(sb: Sb, jobId: string) {
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, plan_model_id, heartbeat_at, attempts")
    .eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  const stale = job.status === "capturing" && (!job.heartbeat_at || Date.parse(job.heartbeat_at) < Date.now() - STALE_MS);
  if (job.status !== "queued" && !stale) return json({ error: "job_not_queued", status: job.status }, 409);

  const { data: m, error: mErr } = await sb.from("plan_models").select("id, model, settings, views, lights").eq("id", job.plan_model_id).maybeSingle();
  if (mErr) return json({ error: "db_error" }, 500);
  const fail = async (code: string, status = 422) => {
    await sb.from("tour_package_jobs").update({ status: "failed", error: code, updated_at: new Date().toISOString() }).eq("id", jobId);
    return json({ error: code }, status);
  };
  if (!m || !isPlanModel(m.model)) return await fail("bad_model");
  const settings = { ...(m.settings || {}) };
  // הנוף מהחלונות לפי עיר הנכס, כמו ש-tour3d.js עושה בדפדפן (הלקוח המדומה של העובד אינו שולף אותה)
  if (!settings.city) {
    const { data: p } = await sb.from("properties").select("city").eq("id", job.property_id).maybeSingle();
    if (p?.city) settings.city = p.city;
  }
  const plan = planShots(m.model, settings);
  if (!plan.shots.length) return await fail("no_shots");
  if (plan.shots.some((s) => !SHOT_ID.test(s.id))) return await fail("bad_shot_id");

  // תפיסה מותנית: שני עובדים שקראו יחד - רק אחד מצליח
  const now = new Date().toISOString();
  const { data: claimed, error: cErr } = await sb.from("tour_package_jobs")
    .update({ status: "capturing", attempts: job.attempts + 1, heartbeat_at: now, updated_at: now, shots: plan.shots, unreached: plan.unreached })
    .eq("id", jobId).eq("status", job.status).eq("attempts", job.attempts).select("id");
  if (cErr) return json({ error: "db_error" }, 500);
  if (!claimed?.length) return json({ error: "job_not_queued" }, 409);

  const dir = rawDir(job.property_id, jobId);
  const names = [...plan.shots.map((s) => s.id), "top"];
  const bucket = sb.storage.from(BUCKET);
  const signed = await Promise.all(names.map((n) => bucket.createSignedUploadUrl(`${dir}/${n}.jpg`, { upsert: true })));
  const uploads: Record<string, string> = {};
  for (let i = 0; i < names.length; i++) {
    if (signed[i].error || !signed[i].data) return await fail("sign_failed", 500);
    uploads[names[i]] = signed[i].data.signedUrl;
  }
  return json({
    job_id: jobId,
    plan_model_id: job.plan_model_id,
    model: m.model,
    settings,
    views: m.views || [],
    lights: m.lights || [],
    shots: plan.shots,
    unreached: plan.unreached,
    uploads,
  });
}

async function captured(sb: Sb, jobId: string) {
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, shots").eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  if (job.status !== "capturing") return json({ error: "job_not_capturing", status: job.status }, 409);
  const dir = rawDir(job.property_id, jobId);
  const { data: list, error: lErr } = await sb.storage.from(BUCKET).list(dir, { limit: 200 });
  if (lErr) return json({ error: "storage_error" }, 500);
  const have = new Set((list || []).filter((f: { metadata?: { size?: number } }) => (f.metadata?.size ?? 0) > 0).map((f: { name: string }) => f.name));
  const names = [...(job.shots || []).map((s: { id: string }) => s.id), "top"];
  const missing = names.filter((n) => !have.has(`${n}.jpg`));
  if (missing.length) return json({ error: "files_missing", missing }, 422);
  const files = Object.fromEntries(names.map((n) => [n, `${dir}/${n}.jpg`]));
  const now = new Date().toISOString();
  const { error: uErr } = await sb.from("tour_package_jobs")
    .update({ status: "captured", files, captured_at: now, heartbeat_at: now, updated_at: now, error: null })
    .eq("id", jobId).eq("status", "capturing");
  if (uErr) return json({ error: "db_error" }, 500);
  return json({ ok: true, files });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const action = String(body.action || "");
  if (action === "start") return await start(sb, req, body);

  if (!isWorker(req)) return json({ error: "unauthorized" }, 401);
  const jobId = String(body.job_id || "");
  if (!UUID.test(jobId)) return json({ error: "missing_fields" }, 400);
  const now = new Date().toISOString();
  switch (action) {
    case "job_data":
      return await jobData(sb, jobId);
    case "heartbeat": {
      const { error } = await sb.from("tour_package_jobs").update({ heartbeat_at: now }).eq("id", jobId).eq("status", "capturing");
      return error ? json({ error: "db_error" }, 500) : json({ ok: true });
    }
    case "captured":
      return await captured(sb, jobId);
    case "fail": {
      const code = String(body.error || "");
      const { error } = await sb.from("tour_package_jobs")
        .update({ status: "failed", error: CODE.test(code) ? code : "worker_failed", updated_at: now })
        .eq("id", jobId).in("status", ["queued", "capturing"]);
      return error ? json({ error: "db_error" }, 500) : json({ ok: true });
    }
    default:
      return json({ error: "unknown_action" }, 400);
  }
});
