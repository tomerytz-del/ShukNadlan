// הפקה אוטומטית של חבילת הסיורים - שלב 3, עובד הצילום (docs/virtual-tour-360.md, "עובד הצילום").
//
// שני סוגי קוראים:
//   * הבעלים של הדגם ושל הנכס, או מנהל/ת פלטפורמה (JWT): start {plan_model_id} - יוצר עבודה ומפעיל את tour_capture.yml.
//     אין כאן חיוב: ה-₪49 של הדגם (start_plan_model) כוללים הפקה מוצלחת אחת, והמכסה ב-quota.
//     שלב 7, באותה הרשאה: review {plan_model_id} - החבילה האחרונה לבדיקה; publish {job_id, include, dry} - הנקודות
//     שאושרו עולות לדף הנכס (dry: רק החללים, לתצוגה מקדימה); unpublish {job_id} - הסיור הקודם חוזר.
//   * העובד ב-GitHub Actions (x-tour-worker-secret = REEL_SITE_SECRET, אותו סוד של עובד הרילס):
//       job_data {job_id}  - תופס עבודה ב-queued, מריץ את planShots ומחזיר מודל, נקודות וכתובות העלאה חתומות
//       heartbeat {job_id} - העובד חי
//       captured {job_id, upgrade} - כל הקבצים בדלי: הפונקציה בודקת שהם שם לפני שהיא מסמנת (עם upgrade - ישר ל-upgrading)
//       upgrade {job_id, shot, attempt} - שלב 4: פנורמה אחת ל-gpt-image-2, והתוצאה לדלי (pkg/.../up/<job>/)
//       upgraded {job_id, results} - הציונים של בדיקת הקווים, שהעובד מדד, לכל נקודה
//       narrate {job_id, shot} - שלב 5: הקריינות של נקודה בקול של דלית (ElevenLabs) לדלי (pkg/.../voice/<job>/),
//         וכתובת העלאה חתומה לקובץ המעורבב עם המוזיקה (pkg/.../narr/<job>/), שהעובד מערבב ב-ffmpeg
//       narrate_shots {job_id} - מזהי הנקודות של עבודה ששודרגה, לקריינות בלבד (--narrate-only)
//       fail {job_id, error} - קוד בלבד
//
// הקבצים הולכים ל-pkg/<property_id>/raw/<job_id>/ בדלי property-tours (jobFiles): תיקייה לכל עבודה, כדי
// שהפקה חדשה לא תדרוס חבילה שכבר באוויר. רק publish ו-unpublish נוגעות ב-property_virtual_tours.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders, json, tokensMatch } from "../_shared/property-video.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { dispatchWorkflow } from "../_shared/gh-dispatch.ts";
import { isPlanModel } from "../_shared/plan-model.ts";
import { planShots, shotScale, type Shot } from "../_shared/tour-shots.ts";
import { doorWindows, promptFor, railWindows, roomNotes, upgradePano, viewChecked } from "../_shared/pano-upgrade.ts";
import { narrationText } from "../_shared/tour-narration.ts";
import { MAX_SCENES, type SceneFiles, tourScenes } from "../_shared/tour-publish.ts";
import { dalitVoice, elevenKey, speakableText, synthesize } from "../_shared/tts.ts";

const BUCKET = "property-tours";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHOT_ID = /^[a-z][a-z0-9_]{0,30}$/;
const CODE = /^[a-z0-9_]{1,40}$/;
// עובד שלא דיווח דופק כל כך הרבה זמן נחשב מת, ולא חוסם עבודה חדשה לאותו דגם
const STALE_MS = 15 * 60 * 1000;
// עבודה שעובד עוד מחזיק: אחת לדגם (האינדקס החלקי tour_package_jobs_one_active מונה את אותם שלושה)
const ACTIVE = ["queued", "capturing", "upgrading"];
// שלב 4: מתחת לציון הזה בבדיקת הקווים הפנורמה ממתינה לבדיקה ידנית. העובד מחזיק את אותו סף (SCORE_MIN)
// כדי להחליט על ניסיון שני; ההחלטה מה ממתין לבדיקה היא כאן.
const SCORE_MIN = 0.7;
// ומעל זה בבדיקת הנוף (פיקסלים ב-512x256 של אזור שהומצא על קיר חלק) - גם. העובד מחזיק את אותו סף (VIEW_MAX)
const VIEW_MAX = 120;
// ומרקם חדש בפתח לחלל סגור (door, פיקסלים ב-512x256) מעל זה - גם. העובד מחזיק את אותו סף (DOOR_MAX)
const DOOR_MAX = 40;

// deno-lint-ignore no-explicit-any
type Sb = any;

function isWorker(req: Request): boolean {
  const secret = Deno.env.get("REEL_SITE_SECRET") || "";
  return secret.length >= 32 && tokensMatch(req.headers.get("x-tour-worker-secret") || "", secret);
}

/** הקבצים של עבודה: נקודה -> נתיב בדלי, ו-"top" לתמונה מלמעלה. מקור אחד לשמות, ל-job_data ול-captured */
function jobFiles(propertyId: string, jobId: string, shots: { id: string }[]): Record<string, string> {
  return Object.fromEntries([...shots.map((s) => s.id), "top"].map((n) => [n, rawFile(propertyId, jobId, n)]));
}
const rawFile = (propertyId: string, jobId: string, name: string) => `pkg/${propertyId}/raw/${jobId}/${name}.jpg`;
const narrDir = (propertyId: string, jobId: string) => `pkg/${propertyId}/narr/${jobId}`;
const upDir = (propertyId: string, jobId: string) => `pkg/${propertyId}/up/${jobId}`;

/** הפנורמה המשודרגת: ניסיון ראשון <shot>.jpg, שני <shot>-2.jpg. ליד הגולמיות, בתיקייה של העבודה */
function upFile(propertyId: string, jobId: string, shot: string, attempt: number): string {
  return `${upDir(propertyId, jobId)}/${shot}${attempt === 2 ? "-2" : ""}.jpg`;
}

/** הנתיבים מתוך paths שאינם בתיקייה, או שהם בה בגודל אפס. null = הדלי לא ענה */
async function missingFiles(sb: Sb, dir: string, paths: string[]): Promise<string[] | null> {
  const { data: list, error } = await sb.storage.from(BUCKET).list(dir, { limit: 200 });
  if (error) return null;
  const have = new Set((list || []).filter((f: { metadata?: { size?: number } }) => (f.metadata?.size ?? 0) > 0).map((f: { name: string }) => `${dir}/${f.name}`));
  return paths.filter((p) => !have.has(p));
}

/** עבודה פעילה עוברת ל-failed עם קוד. filter מצמצם (לפי id, או עבודות מתות של דגם) */
// deno-lint-ignore no-explicit-any
function failJobs(sb: Sb, code: string, filter: (q: any) => any) {
  return filter(sb.from("tour_package_jobs").update({ status: "failed", error: code, updated_at: new Date().toISOString() })
    .in("status", ACTIVE));
}

type Actor = { id: string; admin: boolean };
/** היועץ/ת הפעיל/ה לפי ה-JWT (אותה הגדרה של current_agent_id), או תשובת השגיאה */
async function actorOf(sb: Sb, req: Request): Promise<Actor | Response> {
  const auth = req.headers.get("Authorization");
  if (!auth) return json({ error: "unauthorized" }, 401);
  const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!u?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(auth);
  if (mfa) return json({ error: mfa.error }, mfa.status);
  const { data: member, error } = await sb.from("agency_members").select("id, is_platform_admin")
    .eq("user_id", u.user.id).eq("active", true).is("released_at", null).limit(1).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  return member ? { id: member.id, admin: member.is_platform_admin === true } : json({ error: "forbidden" }, 403);
}

/** הנכס של הקורא/ת, או מנהל/ת פלטפורמה. null = מותר */
async function deniedProperty(sb: Sb, actor: Actor, propertyId: string): Promise<Response | null> {
  if (actor.admin) return null;
  const { data, error } = await sb.from("properties").select("agent_id").eq("id", propertyId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  return data?.agent_id === actor.id ? null : json({ error: "forbidden" }, 403);
}

/** הדגם, כשהוא של הקורא/ת (או למנהל/ת פלטפורמה), או תשובת השגיאה */
type Model = { id: string; status: string; property_id: string | null; archived_at: string | null; agent_id: string | null };
async function ownModel(sb: Sb, actor: Actor, id: string): Promise<Model | Response> {
  const { data, error } = await sb.from("plan_models").select("id, status, property_id, archived_at, agent_id").eq("id", id).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!data) return json({ error: "not_found" }, 404);
  return actor.admin || data.agent_id === actor.id ? data as Model : json({ error: "forbidden" }, 403);
}

/** מה נשאר לדגם: ₪49 כוללים הפקה מוצלחת אחת, כלומר כזו שיש בה תמונה לכל חדר. הפקה חסרה או שנכשלה מותר לחזור עליה,
 *  עד MAX_TRIES עבודות שעובד תפס (heartbeat_at): כל אחת עולה לנו כ-3$ */
const MAX_TRIES = 3;
type JobRow = { id: string; status: string; error: string | null; heartbeat_at: string | null; upgrade: Record<string, Result> | null };
function quota(actor: Actor, jobs: JobRow[]): "ok" | "package_used" | "package_attempts" {
  if (actor.admin) return "ok";
  if (jobs.some((j) => j.status === "upgraded" && Object.values(j.upgrade || {}).every((r) => r.pick))) return "package_used";
  return jobs.filter((j) => j.heartbeat_at).length >= MAX_TRIES ? "package_attempts" : "ok";
}
const jobsOf = (sb: Sb, modelId: string) => sb.from("tour_package_jobs").select("id, status, error, heartbeat_at, upgrade")
  .eq("plan_model_id", modelId).order("created_at", { ascending: false }).limit(50);

/** עובד שמת: העבודה שלו נסגרת. גם ב-review, אחרת המסך היה מראה "בהפקה" לנצח ומסתיר את כפתור ההפקה */
function failStale(sb: Sb, modelId: string) {
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  return failJobs(sb, "stale", (q) => q.eq("plan_model_id", modelId).or(`heartbeat_at.lt.${cutoff},and(heartbeat_at.is.null,created_at.lt.${cutoff})`));
}

async function start(sb: Sb, actor: Actor, body: Record<string, unknown>) {
  const mid = String(body.plan_model_id || "");
  if (!UUID.test(mid)) return json({ error: "missing_fields" }, 400);
  const m = await ownModel(sb, actor, mid);
  if (m instanceof Response) return m;
  if (m.status !== "ready" || m.archived_at) return json({ error: "model_not_ready" }, 409);
  if (!m.property_id) return json({ error: "model_without_property" }, 409);
  const no = await deniedProperty(sb, actor, m.property_id);
  if (no) return no;

  await failStale(sb, mid);
  const { data: past, error: pErr } = await jobsOf(sb, mid);
  if (pErr) return json({ error: "db_error" }, 500);
  const left = quota(actor, past);
  if (left !== "ok") return json({ error: left }, 409);
  const { data: job, error: iErr } = await sb.from("tour_package_jobs")
    .insert({ property_id: m.property_id, plan_model_id: mid, created_by: actor.id }).select("id").single();
  if (iErr) return json({ error: iErr.code === "23505" ? "job_running" : "db_error" }, iErr.code === "23505" ? 409 : 500);

  const d = await dispatchWorkflow("tour_capture.yml", { job_id: job.id }, Deno.env.get("GH_TOUR_REF") || "main");
  if (!d.ok) {
    console.error("tour-package dispatch:", d.error);
    await failJobs(sb, "dispatch_failed", (q) => q.eq("id", job.id));
    return json({ error: "dispatch_failed" }, 502);
  }
  return json({ ok: true, job_id: job.id });
}

async function jobData(sb: Sb, jobId: string) {
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, plan_model_id")
    .eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  // כל עבודה נשלחת לעובד פעם אחת; עבודה שהעובד שלה מת מסומנת stale ב-start הבא
  if (job.status !== "queued") return json({ error: "job_not_queued", status: job.status }, 409);

  const { data: m, error: mErr } = await sb.from("plan_models").select("id, model, settings, views, lights").eq("id", job.plan_model_id).maybeSingle();
  if (mErr) return json({ error: "db_error" }, 500);
  const fail = async (code: string, status = 422) => {
    await failJobs(sb, code, (q) => q.eq("id", jobId));
    return json({ error: code }, status);
  };
  if (!m || !isPlanModel(m.model)) return await fail("bad_model");
  const settings = { ...(m.settings || {}) };
  // הנוף מהחלונות לפי עיר הנכס, כמו ש-tour3d.js עושה בדפדפן (העובד אינו מריץ את tour3d.js)
  if (!settings.city) {
    const { data: p } = await sb.from("properties").select("city").eq("id", job.property_id).maybeSingle();
    if (p?.city) settings.city = p.city;
  }
  const plan = planShots(m.model, settings);
  if (!plan.shots.length) return await fail("no_shots");
  // המודל נערך בידי הבעלים, וכל נקודה היא עד שתי קריאות בתשלום: מה שאי אפשר לפרסם גם לא מפיקים
  if (plan.shots.length > MAX_SCENES) return await fail("too_many_rooms");
  if (plan.shots.some((s) => !SHOT_ID.test(s.id))) return await fail("bad_shot_id");

  // תפיסה מותנית: שני עובדים שקראו יחד - רק אחד מצליח
  const now = new Date().toISOString();
  const { data: claimed, error: cErr } = await sb.from("tour_package_jobs")
    .update({ status: "capturing", heartbeat_at: now, updated_at: now, shots: plan.shots, unreached: plan.unreached, city: settings.city || null })
    .eq("id", jobId).eq("status", "queued").select("id");
  if (cErr) return json({ error: "db_error" }, 500);
  if (!claimed?.length) return json({ error: "job_not_queued" }, 409);

  const files = jobFiles(job.property_id, jobId, plan.shots);
  const bucket = sb.storage.from(BUCKET);
  const names = Object.keys(files);
  const signed = await Promise.all(names.map((n) => bucket.createSignedUploadUrl(files[n], { upsert: true })));
  const uploads: Record<string, string> = {};
  for (let i = 0; i < names.length; i++) {
    if (signed[i].error || !signed[i].data) return await fail("sign_failed", 500);
    uploads[names[i]] = signed[i].data.signedUrl;
  }
  // בדיקת הפתחים של העובד: הגאומטריה כאן, ליד roomNotes ועם אותו קנה מידה כמו planShots
  const scale = shotScale(settings);
  const doors = Object.fromEntries(plan.shots.map((s) => [s.id, doorWindows(s, plan.shots, scale)]));
  // ובמרפסת: הרצועה שמעבר למעקה, שבדיקת הקווים מדלגת עליה (railWindows). רק נקודות שיש להן
  const rails = Object.fromEntries(plan.shots.map((s) => [s.id, railWindows(s, m.model.walls, scale)]).filter(([, r]) => r.length));
  // בדיקת הנוף אינה חלה על חדרים רטובים (viewChecked): העובד שולח בהם view: null
  const noView = plan.shots.filter((s) => !viewChecked(s.id)).map((s) => s.id);
  return json({ model: m.model, settings, views: m.views || [], lights: m.lights || [], shots: plan.shots, unreached: plan.unreached, uploads, doors, rails, noView });
}

// עם upgrade: true העבודה עוברת ישר ל-upgrading ונשארת פעילה (האינדקס, הדופק, stale). בלי - captured, ושם היא נגמרת.
async function captured(sb: Sb, jobId: string, upgrade: boolean) {
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, shots").eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  if (job.status !== "capturing") return json({ error: "job_not_capturing", status: job.status }, 409);
  const files = jobFiles(job.property_id, jobId, job.shots || []);
  const gone = await missingFiles(sb, files.top.slice(0, files.top.lastIndexOf("/")), Object.values(files));
  if (!gone) return json({ error: "storage_error" }, 500);
  const missing = Object.keys(files).filter((n) => gone.includes(files[n]));
  if (missing.length) return json({ error: "files_missing", missing }, 422);
  const now = new Date().toISOString();
  const { error: uErr } = await sb.from("tour_package_jobs")
    .update({ status: upgrade ? "upgrading" : "captured", captured_at: now, heartbeat_at: now, updated_at: now, error: null })
    .eq("id", jobId).eq("status", "capturing");
  if (uErr) return json({ error: "db_error" }, 500);
  return json({ ok: true });
}

// שלב 4: פנורמה אחת, ניסיון אחד. העובד קורא לזה במקביל (כמה נקודות יחד) ומחכה לתשובה: ~60 שניות.
// שני הניסיונות נושאים את העובדות מהמודל (roomNotes): בריצה הראשונה על דירה 19 (19.12.2026) ניסיון בלי
// עובדות הפך מראה לחלון ועבר את בדיקת הקווים. ניסיון שני הוא הגרלה נוספת, וההחלטה מתי היא של העובד.
// attempt קובע רק את שם הקובץ.
async function upgrade(sb: Sb, jobId: string, body: Record<string, unknown>) {
  const shotId = String(body.shot || ""), attempt = Number(body.attempt);
  if (!SHOT_ID.test(shotId) || (attempt !== 1 && attempt !== 2)) return json({ error: "missing_fields" }, 400);
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return json({ error: "openai_not_configured" }, 503);
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, shots, city").eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  if (job.status !== "upgrading") return json({ error: "job_not_upgrading", status: job.status }, 409);
  const shot = ((job.shots || []) as Shot[]).find((s) => s.id === shotId);
  if (!shot) return json({ error: "bad_shot" }, 400);
  // נקודה מעבודה שצולמה לפני שלב 4 אין לה ספירת פתחים, ובלי העובדות אין שדרוג: מצלמים מחדש
  if (!shot.openings) return json({ error: "shot_missing_openings" }, 409);

  const { data: raw, error: dErr } = await sb.storage.from(BUCKET).download(rawFile(job.property_id, jobId, shot.id));
  if (dErr || !raw) return json({ error: "raw_missing" }, 422);
  // העיר נקבעה ב-job_data, אותה עיר שממנה Plan3D צייר את הנוף בגולמית
  const out = await upgradePano(new Uint8Array(await raw.arrayBuffer()), promptFor(shot.id, job.city || "", roomNotes(shot, job.shots as Shot[])), key);
  if (!out.ok) return json({ error: out.error }, 502);
  const path = upFile(job.property_id, jobId, shot.id, attempt);
  const { error: upErr } = await sb.storage.from(BUCKET).upload(path, out.bytes, { contentType: "image/jpeg", upsert: true });
  if (upErr) return json({ error: "upload_failed" }, 500);
  return json({ ok: true, url: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl });
}

/** שלב 5: הקריינות של נקודה אחת. הטקסט מהמודל (narrationText), הקול בשרת (המפתח לא יוצא), והמוזיקה אצל העובד:
 *  ל-Edge אין ffmpeg. אחרי השדרוג (upgraded) או בזמנו - הקריינות אינה תלויה בתמונה. אין רשומה במסד: הקובץ ב-narr הוא
 *  הרשומה, והפרסום (שלב 7) יקרא את התיקייה */
async function narrate(sb: Sb, jobId: string, body: Record<string, unknown>) {
  const shotId = String(body.shot || "");
  if (!SHOT_ID.test(shotId)) return json({ error: "missing_fields" }, 400);
  if (!elevenKey()) return json({ error: "tts_not_configured" }, 503);
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, shots").eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  if (job.status !== "upgrading" && job.status !== "upgraded") return json({ error: "job_not_upgrading", status: job.status }, 409);
  const shots = (job.shots || []) as Shot[];
  const shot = shots.find((s) => s.id === shotId);
  if (!shot) return json({ error: "bad_shot" }, 400);
  const spoken = speakableText(narrationText(shot, shots), 600);
  if (!spoken.ok) return json({ error: "narration_unspeakable", reason: spoken.reason }, 422);
  // הקול נשמר לפי טביעת הטקסט: הרצה חוזרת (כישלון בערבוב, --narrate-only) אינה משלמת שוב על אותו משפט, וטקסט
  // שהשתנה מקבל קובץ חדש. ב-22.12.2026 הקול הוקלט ושולם ל-14 חדרים, והערבוב נפל על ffmpeg שחסר בעובד
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${dalitVoice()}|${spoken.text}`)))]
    .slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
  const voice = `pkg/${job.property_id}/voice/${jobId}/${shotId}-${hash}.mp3`;
  const { data: had } = await sb.storage.from(BUCKET).list(`pkg/${job.property_id}/voice/${jobId}`, { search: `${shotId}-${hash}.mp3` });
  const reused = !!had?.some((f: { name: string }) => f.name === `${shotId}-${hash}.mp3`);
  if (!reused) {
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = await synthesize(spoken.text, { voiceId: dalitVoice(), format: "mp3" });
    } catch (e) {
      console.error("tour narrate tts", String((e as Error)?.message || e).slice(0, 200));
      return json({ error: "tts_failed" }, 502);
    }
    // העלות של ElevenLabs לפי תווים: ביומן, עד שתהיה לה שורה ב-ai_model_prices
    console.log(`tour narrate ${jobId} ${shotId} chars=${spoken.text.length}`);
    const { error: upErr } = await sb.storage.from(BUCKET).upload(voice, bytes, { contentType: "audio/mpeg", upsert: true });
    if (upErr) return json({ error: "upload_failed" }, 500);
  }
  const signed = await sb.storage.from(BUCKET).createSignedUploadUrl(`${narrDir(job.property_id, jobId)}/${shotId}.mp3`, { upsert: true });
  if (signed.error || !signed.data) return json({ error: "sign_failed" }, 500);
  return json({ ok: true, voice: sb.storage.from(BUCKET).getPublicUrl(voice).data.publicUrl, upload: signed.data.signedUrl, chars: reused ? 0 : spoken.text.length, text: spoken.text });
}

const over = (v: number | null, max: number) => v !== null && v >= max;
type Result = { score: number | null; view: number | null; door: number | null; attempts: number; pick: number; review: boolean };

/** הציונים מהעובד: לכל נקודה {score, view, door, attempts, pick}. נבדק שכל נקודה מופיעה, שהערכים בטווח ושהתמונה שנבחרה
 * בדלי. מה ממתין לבדיקה ידנית נקבע כאן (SCORE_MIN), לא אצל העובד */
async function upgraded(sb: Sb, jobId: string, body: Record<string, unknown>) {
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, status, property_id, shots").eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  if (job.status !== "upgrading") return json({ error: "job_not_upgrading", status: job.status }, 409);
  const ids: string[] = ((job.shots || []) as Shot[]).map((s) => s.id);
  const raw = body.results && typeof body.results === "object" ? body.results as Record<string, Record<string, unknown>> : {};
  if (Object.keys(raw).length !== ids.length || !ids.every((id) => raw[id] && typeof raw[id] === "object")) return json({ error: "bad_results" }, 400);
  const results: Record<string, Result> = {};
  for (const id of ids) {
    const r = raw[id], attempts = Number(r.attempts), pick = Number(r.pick), score = Number(r.score);
    if (![1, 2].includes(attempts) || ![0, 1, 2].includes(pick) || pick > attempts) return json({ error: "bad_results" }, 400);
    if (pick && !(score >= 0 && score <= 1)) return json({ error: "bad_results" }, 400);
    // view ו-door חסרים אצל עובד שקדם לבדיקות האלה: נשפט רק לפי מה שנשלח
    const [view, door] = [r.view, r.door].map((v) => (v == null ? null : Number(v)));
    if (pick && [view, door].some((v) => v !== null && !(Number.isInteger(v) && v >= 0))) return json({ error: "bad_results" }, 400);
    // בלי תמונה אין מה לפרסם: נקודה כזו תמיד ממתינה לבדיקה
    results[id] = pick
      ? { score: Math.round(score * 1000) / 1000, view, door, attempts, pick, review: score < SCORE_MIN || (viewChecked(id) && over(view, VIEW_MAX)) || over(door, DOOR_MAX) }
      : { score: null, view: null, door: null, attempts, pick, review: true };
  }
  // בלי אף תמונה (OpenAI לא ענה כל ההפקה) זו הפקה שנכשלה, ולא סיור שהופק
  if (!ids.some((id) => results[id].pick)) {
    await failJobs(sb, "no_images", (q) => q.eq("id", jobId));
    return json({ ok: true, review: ids });
  }
  const dir = upDir(job.property_id, jobId);
  const wanted = ids.filter((id) => results[id].pick).map((id) => upFile(job.property_id, jobId, id, results[id].pick));
  const gone = await missingFiles(sb, dir, wanted);
  if (!gone) return json({ error: "storage_error" }, 500);
  if (gone.length) return json({ error: "files_missing", missing: gone.map((p) => p.slice(dir.length + 1)) }, 422);
  const now = new Date().toISOString();
  const { error: uErr } = await sb.from("tour_package_jobs")
    .update({ status: "upgraded", upgrade: results, upgraded_at: now, updated_at: now, error: null })
    .eq("id", jobId).eq("status", "upgrading");
  if (uErr) return json({ error: "db_error" }, 500);
  return json({ ok: true, review: ids.filter((id) => results[id].review) });
}

// ---- שלב 7: בדיקה ופרסום ----

type Job = { id: string; status: string; property_id: string; shots: Shot[]; upgrade: Record<string, Result>; published_property_id: string | null };
const JOB_COLS = "id, status, property_id, shots, upgrade, published_property_id";

/** הקבצים שיש להציג לכל נקודה, מתוך תיקיות העבודה: הניסיון שנבחר, והקריינות אם נוצרה. null = הדלי לא ענה */
async function readyFiles(sb: Sb, job: Job): Promise<SceneFiles | null> {
  const narr = (id: string) => `${narrDir(job.property_id, job.id)}/${id}.mp3`;
  const ids = (job.shots || []).map((s) => s.id).filter((id) => job.upgrade?.[id]?.pick);
  const silent = await missingFiles(sb, narrDir(job.property_id, job.id), ids.map(narr));
  if (!silent) return null;
  return Object.fromEntries(ids.map((id) => [id, {
    pano: upFile(job.property_id, job.id, id, job.upgrade[id].pick),
    ...(silent.includes(narr(id)) ? {} : { audio: narr(id) }),
  }]));
}

/** הקבצים שפורסמו: ישירות תחת pkg/<נכס>/ (רק שם הדף מנגן קריינות), עם תחילת מזהה העבודה בשם. לפי השם יודעים איזו עבודה באוויר */
const liveName = (jobId: string) => `${jobId.slice(0, 8)}-`;
type Tour = { scenes?: Record<string, { panorama?: string }> } | null;
const liveRooms = (tour: Tour, jobId: string) => Object.entries(tour?.scenes || {})
  .filter(([, s]) => String(s?.panorama || "").split("/").pop()!.startsWith(liveName(jobId))).map(([id]) => id);
const isLive = (tour: Tour, jobId: string) => liveRooms(tour, jobId).length > 0;

const tourOf = (sb: Sb, propertyId: string) =>
  sb.from("property_virtual_tours").select("initial_scene, scenes").eq("property_id", propertyId).maybeSingle();

/** הנכס שבו העבודה הזו באוויר עכשיו, אם יש כזה, והסיור שלו. לא תמיד הנכס שהדגם מקושר אליו: אפשר לשנות קישור אחרי פרסום */
async function liveAt(sb: Sb, job: Job): Promise<{ id: string | null; rooms: string[] } | null> {
  if (!job.published_property_id) return { id: null, rooms: [] };
  const { data, error } = await tourOf(sb, job.published_property_id);
  if (error) return null;
  const rooms = liveRooms(data, job.id);
  return { id: rooms.length ? job.published_property_id : null, rooms };
}

async function review(sb: Sb, actor: Actor, body: Record<string, unknown>) {
  const mid = String(body.plan_model_id || "");
  if (!UUID.test(mid)) return json({ error: "missing_fields" }, 400);
  const m = await ownModel(sb, actor, mid);
  if (m instanceof Response) return m;
  await failStale(sb, mid);
  const { data: jobs, error } = await jobsOf(sb, mid);
  if (error) return json({ error: "db_error" }, 500);
  const latest = jobs[0] ? { status: jobs[0].status, error: jobs[0].error } : null;
  const left = quota(actor, jobs);
  // החבילה עם הכי הרבה תמונות, ובשוויון החדשה: ניסיון חוזר שיצא חסר יותר אינו מסתיר את הקודם
  const picks = (j: JobRow) => Object.values(j.upgrade || {}).filter((r) => r.pick).length;
  const best = (jobs as JobRow[]).filter((j) => j.status === "upgraded").sort((x, y) => picks(y) - picks(x))[0];
  if (!best) return json({ ok: true, latest, left, job: null });

  const { data: row, error: jErr } = await sb.from("tour_package_jobs").select(JOB_COLS).eq("id", best.id).maybeSingle();
  if (jErr || !row) return json({ error: "db_error" }, 500);
  const job = row as Job;
  const [files, live] = await Promise.all([readyFiles(sb, job), liveAt(sb, job)]);
  if (!files) return json({ error: "storage_error" }, 500);
  if (!live) return json({ error: "db_error" }, 500);
  const pid = live.id || m.property_id;
  const [prop, tour] = pid
    ? await Promise.all([sb.from("properties").select("address, title").eq("id", pid).maybeSingle(), tourOf(sb, pid)])
    : [{ data: null, error: null }, { data: null, error: null }];
  if (prop.error || tour.error) return json({ error: "db_error" }, 500);
  const url = (p?: string) => p ? sb.storage.from(BUCKET).getPublicUrl(p).data.publicUrl : null;
  return json({
    ok: true, latest, left,
    job: {
      id: job.id, property_id: pid, property: prop.data?.address || prop.data?.title || null,
      live: !!live.id, moved: !!live.id && live.id !== m.property_id, other_tour: !live.id && !!tour.data,
      shots: job.shots.map((s) => ({
        id: s.id, title: s.title, area: s.area, pano: url(files[s.id]?.pano), audio: url(files[s.id]?.audio),
        review: job.upgrade[s.id]?.review !== false, live: live.rooms.includes(s.id),
      })),
    },
  });
}

async function publish(sb: Sb, actor: Actor, jobId: string, body: Record<string, unknown>) {
  const include = Array.isArray(body.include) ? [...new Set(body.include.map(String))] : [];
  if (!include.length || !include.every((id) => SHOT_ID.test(id))) return json({ error: "missing_fields" }, 400);
  if (include.length > MAX_SCENES) return json({ error: "too_many_scenes" }, 422);
  const { data, error } = await sb.from("tour_package_jobs").select(`${JOB_COLS}, plan_model_id`).eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!data) return json({ error: "not_found" }, 404);
  const job = data as Job;
  const m = await ownModel(sb, actor, data.plan_model_id);
  if (m instanceof Response) return m;
  if (job.status !== "upgraded") return json({ error: "job_not_upgraded", status: job.status }, 409);
  const files = await readyFiles(sb, job);
  if (!files) return json({ error: "storage_error" }, 500);
  if (!include.every((id) => files[id])) return json({ error: "bad_shot" }, 400);

  // מפרסמים לנכס שהדגם מקושר אליו עכשיו; property_id של העבודה הוא רק התיקייה שממנה מעתיקים
  const dry = body.dry === true, target = m.property_id;
  const flagged = include.filter((id) => job.upgrade[id].review);
  if (!dry) {
    if (!target) return json({ error: "model_without_property" }, 409);
    const no = await deniedProperty(sb, actor, target);
    if (no) return no;
    if (body.approved !== true) return json({ error: "approval_required", rooms: flagged }, 409);
    const live = await liveAt(sb, job);
    if (!live) return json({ error: "db_error" }, 500);
    if (live.id && live.id !== target) return json({ error: "published_elsewhere" }, 409);
  }

  const bucket = sb.storage.from(BUCKET);
  const pub = (p: string) => bucket.getPublicUrl(p).data.publicUrl;
  // חותמת בשם: פרסום חוזר אחרי קריינות חדשה מקבל כתובת חדשה, ולא עותק ישן מהמטמון
  const stamp = Date.now().toString(36);
  const copies: [string, string][] = [];
  const place = (from: string, name: string) => {
    if (dry) return pub(from);
    const to = `pkg/${target}/${liveName(job.id)}${stamp}-${name}`;
    copies.push([from, to]);
    return pub(to);
  };
  const out: SceneFiles = Object.fromEntries(include.map((id) => [id, {
    pano: place(files[id].pano, `${id}.jpg`),
    ...(files[id].audio ? { audio: place(files[id].audio!, `${id}.mp3`) } : {}),
  }]));
  const built = tourScenes(job.shots, out);
  if (dry || !target) return json({ ok: true, ...built });   // בלי נכס מגיעה לכאן רק תצוגה מקדימה
  if (built.unreachable.length) return json({ error: "rooms_unreachable", rooms: built.unreachable }, 422);

  const { data: cur, error: cErr } = await tourOf(sb, target);
  if (cErr) return json({ error: "db_error" }, 500);
  const copied = await Promise.all(copies.map(([from, to]) => bucket.copy(from, to)));
  if (copied.some((c: { error: unknown }) => c.error)) {
    await bucket.remove(copies.map(([, to]) => to));
    return json({ error: "copy_failed" }, 502);
  }
  // הסיור הקודם נשמר לפני הדריסה. פרסום חוזר של אותה עבודה אינו דורס את מה שנשמר בפעם הראשונה
  const now = new Date().toISOString();
  const { error: rErr } = await sb.from("tour_package_jobs").update({
    ...(isLive(cur, job.id) ? {} : { replaced: cur }),
    published_property_id: target, approval: { by: actor.id, at: now, rooms: include, flagged },
  }).eq("id", job.id);
  if (rErr) return json({ error: "db_error" }, 500);
  // intro (הפתיח והתוכנית) אינו בכתיבה, ולכן נשאר כמו שהיה
  const { error: tErr } = await sb.from("property_virtual_tours")
    .upsert({ property_id: target, initial_scene: built.initial, scenes: built.scenes, updated_at: now }, { onConflict: "property_id" });
  if (tErr) return json({ error: "db_error" }, 500);
  const { error: jErr } = await sb.from("tour_package_jobs").update({ published_at: now, updated_at: now }).eq("id", job.id);
  if (jErr) console.error("tour publish: published_at", jErr.message);   // תיעוד בלבד, הסיור כבר באוויר
  return json({ ok: true });
}

async function unpublish(sb: Sb, actor: Actor, jobId: string) {
  const { data: job, error } = await sb.from("tour_package_jobs").select("id, plan_model_id, published_property_id, replaced").eq("id", jobId).maybeSingle();
  if (error) return json({ error: "db_error" }, 500);
  if (!job) return json({ error: "not_found" }, 404);
  const pid = job.published_property_id;
  if (!pid) return json({ error: "not_published" }, 409);
  const m = await ownModel(sb, actor, job.plan_model_id);
  if (m instanceof Response) return m;
  const no = await deniedProperty(sb, actor, pid);
  if (no) return no;
  const { data: cur, error: cErr } = await tourOf(sb, pid);
  if (cErr) return json({ error: "db_error" }, 500);
  // סיור אחר כבר במקומה (הסוכן/ת החליף/ה, או חבילה חדשה): לא נוגעים בו
  if (!isLive(cur, job.id)) return json({ error: "not_published" }, 409);
  const now = new Date().toISOString(), old = job.replaced;
  const t = sb.from("property_virtual_tours");
  const { error: tErr } = old?.scenes
    ? await t.update({ initial_scene: old.initial_scene, scenes: old.scenes, updated_at: now }).eq("property_id", pid)
    : await t.delete().eq("property_id", pid);
  if (tErr) return json({ error: "db_error" }, 500);
  await sb.from("tour_package_jobs").update({ published_at: null, published_property_id: null, updated_at: now }).eq("id", job.id);
  return json({ ok: true, restored: !!old?.scenes });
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
  const jobId = String(body.job_id || "");
  if (["start", "review", "publish", "unpublish"].includes(action)) {
    const actor = await actorOf(sb, req);
    if (actor instanceof Response) return actor;
    if (action === "start") return await start(sb, actor, body);
    if (action === "review") return await review(sb, actor, body);
    if (!UUID.test(jobId)) return json({ error: "missing_fields" }, 400);
    return action === "publish" ? await publish(sb, actor, jobId, body) : await unpublish(sb, actor, jobId);
  }

  if (!isWorker(req)) return json({ error: "unauthorized" }, 401);
  if (!UUID.test(jobId)) return json({ error: "missing_fields" }, 400);
  switch (action) {
    case "job_data":
      return await jobData(sb, jobId);
    case "heartbeat": {
      const { error } = await sb.from("tour_package_jobs").update({ heartbeat_at: new Date().toISOString() }).eq("id", jobId).in("status", ["capturing", "upgrading"]);
      return error ? json({ error: "db_error" }, 500) : json({ ok: true });
    }
    case "captured":
      return await captured(sb, jobId, body.upgrade === true);
    case "upgrade":
      return await upgrade(sb, jobId, body);
    case "upgraded":
      return await upgraded(sb, jobId, body);
    case "narrate":
      return await narrate(sb, jobId, body);
    case "narrate_shots": {
      // קריינות מחדש לעבודה שכבר שודרגה, בלי צילום ובלי שדרוג (ולכן בלי OpenAI)
      const { data: job, error } = await sb.from("tour_package_jobs").select("status, shots").eq("id", jobId).maybeSingle();
      if (error) return json({ error: "db_error" }, 500);
      if (!job) return json({ error: "not_found" }, 404);
      if (job.status !== "upgraded") return json({ error: "job_not_upgraded", status: job.status }, 409);
      return json({ ok: true, shots: ((job.shots || []) as Shot[]).map((s) => s.id) });
    }
    case "fail": {
      const code = String(body.error || "");
      const { error } = await failJobs(sb, CODE.test(code) ? code : "worker_failed", (q) => q.eq("id", jobId));
      return error ? json({ error: "db_error" }, 500) : json({ ok: true });
    }
    default:
      return json({ error: "unknown_action" }, 400);
  }
});
