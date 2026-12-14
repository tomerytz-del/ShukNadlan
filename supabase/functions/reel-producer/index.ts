import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { json, removeStoredVideo, tokensMatch, VIDEOS_BUCKET, failVideoJob } from "../_shared/property-video.ts";
import { dispatchReelWorkflow, fallbackToFal, handoffToSite } from "../_shared/reel-fallback.ts";

// ============================================================================
// ‏reel-producer - הממשק של מפיקי הרילסים (תבנית D) מול המסד.
//
// שני קוראים, כל אחד עם סוד משלו בכותרת ‎x-reel-producer-secret‎:
//
//   • ‏Grok Bot   - ‏REEL_PRODUCER_SECRET → ‏producer = grok_reel
//   • הגיבוי שלנו - ‏REEL_SITE_SECRET     → ‏producer = site_reel
//     (‏.github/workflows/reel_render.yml)
//
// **הזהות נגזרת מהסוד, ולא מגוף הבקשה.** כך Grok אינו יכול להשלים בקשה
// שעברה לגיבוי, והגיבוי אינו יכול לדגום את התור של Grok. שני סודות נפרדים
// גם אומרים שדליפה של אחד אינה פותחת את השני, ושאפשר להחליף אחד בלי לעצור
// את המפיק השני.
//
// ‏verify_jwt = false: לאף אחד מהם אין JWT שלנו. ‏service_role נשאר בפנים.
//
//   POST ?action=heartbeat          ‏{ version?, status? }                      (grok)
//   POST ?action=claim              ‏{}  → הבקשה + כל הנתונים לרינדור, או null  (grok)
//   POST ?action=job_data           ‏{ job_id } → אותם נתונים לבקשה שבידיו      (שניהם)
//   POST ?action=job_heartbeat      ‏{ job_id } → ‏not_owner = הבקשה עברה, לעצור (שניהם)
//   POST ?action=upload_urls        ‏{ job_id }                                  (שניהם)
//   POST ?action=complete           ‏{ job_id, video_path, cover_path }          (שניהם)
//   POST ?action=fail               ‏{ job_id, reason } → לגיבוי, לא זיכוי       (שניהם)
//   POST ?action=daily_upload_urls  ‏{ property_id }                             (grok)
//   POST ?action=daily_attach       ‏{ property_id, video_path, cover_path, published_urls } (grok)
//
// רילס לפי בקשה של Grok (תבנית HyperFrames, בלי בקשה במסד ובלי חיוב):
//   POST ?action=request_render       ‏{ listing_number | property_id, variant? }   (grok)
//   POST ?action=request_status       ‏{ property_id, request_id }                  (grok)
//   POST ?action=request_data         ‏{ property_id }                              (הגיבוי)
//   POST ?action=request_upload_urls  ‏{ property_id, request_id }                  (הגיבוי)
//
// ‏docs/property-marketing-video.md, "תבנית D" ו"רילס לפי בקשה של Grok".
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TOMER_AGENT_ID = "2f552dcf-90d0-4578-9038-cc6e7b9e26a5";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MUSIC_BUCKET = "reel-assets";
const MUSIC_PATH = "music/pixabay/candidate_1.mp3";
const REEL_PREFIX = "marketing-reel-";
// סרטון 1920x1080 של תבנית HyperFrames (בקשה ביחס 16:9). שם משלו, כי האתר מציג כל
// ‎marketing-reel-…‎ במסגרת 9:16 (‏isReelVideo ב-property.js, ‏REEL_FILE ב-property-card.js).
// ‏property_video_is_system מכיר כל ‎marketing-…‎, ולכן הוא נמחק כשמוחלף כמו רילס.
const WIDE_PREFIX = "marketing-wide-";
const DAILY_PREFIX = "marketing-reel-daily-";
// רילס ש-Grok ביקש: מתחיל בקידומת של הרילס היומי, כדי ש-daily_attach יקבל אותו.
const REQUEST_PREFIX = `${DAILY_PREFIX}req-`;

type Producer = "grok_reel" | "site_reel";
// deno-lint-ignore no-explicit-any
type Sb = any;

function whoIs(req: Request): Producer | null {
  const got = req.headers.get("x-reel-producer-secret") || "";
  const grok = Deno.env.get("REEL_PRODUCER_SECRET") || "";
  const site = Deno.env.get("REEL_SITE_SECRET") || "";
  // שתי ההשוואות רצות תמיד, כדי שהזמן לא יסגיר איזה סוד כמעט התאים.
  const isGrok = grok.length >= 32 && tokensMatch(got, grok);
  const isSite = site.length >= 32 && tokensMatch(got, site);
  if (isGrok) return "grok_reel";
  if (isSite) return "site_reel";
  return null;
}

function publicUrl(supabase: Sb, path: string): string {
  return supabase.storage.from(VIDEOS_BUCKET).getPublicUrl(path).data.publicUrl;
}

// נתיב שהמפיק החזיר. חייב לשבת בתיקיית הנכס ולשאת את הקידומת של הרילס,
// אחרת "complete" היה מצמיד לנכס כל קובץ בדלי - גם של נכס אחר.
function pathOk(path: unknown, dir: string, prefix: string, ext: string): path is string {
  return typeof path === "string"
    && path.startsWith(`${dir}/${prefix}`)
    && path.endsWith(ext)
    && !path.includes("..")
    && path.split("/").length === dir.split("/").length + 1;
}

async function fileExists(supabase: Sb, path: string): Promise<boolean> {
  const at = path.lastIndexOf("/");
  const { data } = await supabase.storage.from(VIDEOS_BUCKET)
    .list(path.slice(0, at), { search: path.slice(at + 1), limit: 5 });
  return (data ?? []).some((f: any) => f.name === path.slice(at + 1) && (f.metadata?.size ?? 1) > 0);
}

async function removePaths(supabase: Sb, paths: string[]) {
  const list = paths.filter(Boolean);
  if (list.length) await supabase.storage.from(VIDEOS_BUCKET).remove(list).catch(() => {});
}

// שער ישן נמחק רק כשהוא שער של המערכת בדלי שלנו (‏marketing-…-cover.jpg).
async function removeSystemPoster(supabase: Sb, url: string | null) {
  if (url && /\/property-videos\/[^?]*\/marketing-[^/?]*-cover\.jpg(\?.*)?$/.test(url)) {
    await removeStoredVideo(supabase, url);
  }
}

// ---------------------------------------------------------------------------
// הנתונים לרינדור. בלי property_owners ובלי שום פרט של הבעלים.
// ---------------------------------------------------------------------------
const PROPERTY_COLS =
  "id, listing_number, title, status, images, category, property_type, deal_type, price, price_includes_vat, price_unit, " +
  "rooms, size_sqm, built_size_sqm, area_sqm, floor, total_floors, features, city, street, sales_area, " +
  "neighborhood_id, garden_sqm, price_per_sqm, move_in_date, land_zoning, maintenance_fee, arnona, " +
  "created_at, agent_id, agency_id, video_url";

async function renderData(supabase: Sb, propertyId: string) {
  const { data: property } = await supabase.from("properties").select(PROPERTY_COLS).eq("id", propertyId).maybeSingle();
  if (!property) return null;

  const [tagsRes, nbRes, agencyRes, discRes] = await Promise.all([
    supabase.from("property_image_tags")
      .select("image_url, photo_type, space_role, room_type, has_branding")
      .eq("property_id", propertyId),
    property.neighborhood_id
      ? supabase.from("neighborhoods").select("name, is_planned").eq("id", property.neighborhood_id).maybeSingle()
      : Promise.resolve({ data: null }),
    property.agency_id
      ? supabase.from("agencies").select("name, logo_url").eq("id", property.agency_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("ads_settings").select("value").eq("key", "disclosure_line").maybeSingle(),
  ]);

  // ‏show_photo_in_ads: הצ'קבוקס "הצג את התמונה שלי בפרסומים" בפרופיל
  // (‏20270810090000). הנסיון השני בלעדיה הוא לדקות שבין פריסת הפונקציה
  // להחלת המיגרציה - "חסר = true".
  const memberCols = "display_name, phone, phone_e164, photo_url, photo_position, license_number";
  let agentRes = await supabase.from("agency_members").select(`${memberCols}, show_photo_in_ads`)
    .eq("id", property.agent_id).maybeSingle();
  if (agentRes.error) {
    agentRes = await supabase.from("agency_members").select(memberCols).eq("id", property.agent_id).maybeSingle();
  }
  const agent = agentRes.data ?? {};
  const isTomer = property.agent_id === TOMER_AGENT_ID;

  // ‏ads_settings.disclosure_line הוא מ-26.10.2026 רק 'שוק נדל"ן' - השורה של
  // שיווק הפלטפורמה, בלי שם ורישיון. בנכסים של תומר השם והרישיון חובה
  // (‏27.10.2026), ולכן השורה נבנית מהרשומה שלו ב-agency_members, וההגדרה
  // הכללית היא רק גיבוי כשחסר שם או מספר רישיון.
  const disclosure = isTomer && agent.display_name && agent.license_number
    ? `שוק נדל"ן | ${agent.display_name}, רישיון תיווך ${agent.license_number}`
    : (discRes.data?.value ?? null);

  return {
    property,
    images: Array.isArray(property.images) ? property.images.filter(Boolean) : [],
    image_tags: tagsRes.data ?? [],
    neighborhood: nbRes.data?.is_planned ? null : (nbRes.data?.name ?? null),
    agent: {
      id: property.agent_id,
      name: agent.display_name ?? null,
      phone: agent.phone || agent.phone_e164 || null,
      photo_url: agent.photo_url ?? null,
      photo_position: agent.photo_position ?? null,
      show_photo_in_ads: agent.show_photo_in_ads !== false,
      license_number: agent.license_number ?? null,
    },
    agency: { name: agencyRes.data?.name ?? null, logo_url: agencyRes.data?.logo_url ?? null },
    // שורת הגילוי של תומר - רק בנכסים שלו עצמו. סוכנים אחרים במשרד אינם תומר.
    is_tomer: isTomer,
    disclosure_line: isTomer ? disclosure : null,
  };
}

async function loadOwnedJob(supabase: Sb, jobId: unknown, producer: Producer) {
  if (typeof jobId !== "string" || !UUID.test(jobId)) return { error: "bad_job_id" as const };
  const { data: job } = await supabase
    .from("property_video_jobs")
    .select("id, status, claimed_by, property_id, agent_id, aspect_ratio, previous_video_url")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return { error: "job_not_found" as const };
  if (job.status !== "rendering" || job.claimed_by !== producer) return { error: "not_owner" as const, job };
  return { job };
}

// שמות הקבצים של רילס אחד. מקום אחד, כי request_status מחפש את מה ש-request_upload_urls יצר.
function reelPaths(dir: string, prefix: string, id: string) {
  const stem = `${dir}/${prefix}${id}`;
  // ‏mobile_path: הגרסה הקלה (‏720p) של סרטון לרוחב, שדף הנכס מנגן בטלפון בלי לחיצה
  // (‏lightVideoSrc ב-assets/property.js גוזר אותה מהשם, ולכן השם הוא החוזה).
  return {
    video_path: `${stem}.mp4`,
    cover_path: `${stem}-cover.jpg`,
    mobile_path: prefix === WIDE_PREFIX ? `${stem}-m.mp4` : null,
  };
}

// המוזיקה ברישיון Pixabay יושבת בדלי פרטי. כתובת לחצי שעה - מספיק לרינדור
// אחד, וקצר מכדי להפוך להפצה של הקובץ.
async function musicUrl(supabase: Sb): Promise<string | null> {
  const { data } = await supabase.storage.from(MUSIC_BUCKET).createSignedUrl(MUSIC_PATH, 1800);
  return data?.signedUrl ?? null;
}

// בקשה עם תמונה ראשית לרוחב שהגיעה לגיבוי מופקת בתבנית HyperFrames (‏property-video-create
// שם עליה 16:9, ו-fal מפיק לפיו אם הגיבוי נכשל). ההחלטה כאן, והגיבוי רק מציית לה.
function templateOf(job: { aspect_ratio?: string | null }, producer: Producer): "HF" | "D" {
  return producer === "site_reel" && job.aspect_ratio === "16:9" ? "HF" : "D";
}

// ‏HF כאן הוא סרטון לרוחב (‏run_job.py מפיק 1920x1080), ולכן גם השם שלו לרוחב.
function jobPrefix(job: { aspect_ratio?: string | null }, producer: Producer): string {
  return templateOf(job, producer) === "HF" ? WIDE_PREFIX : REEL_PREFIX;
}

async function signedUploads(supabase: Sb, dir: string, prefix: string, id: string = crypto.randomUUID()) {
  const paths = reelPaths(dir, prefix, id);
  const bucket = supabase.storage.from(VIDEOS_BUCKET);
  const [video, cover, mobile] = await Promise.all([
    bucket.createSignedUploadUrl(paths.video_path),
    bucket.createSignedUploadUrl(paths.cover_path),
    paths.mobile_path ? bucket.createSignedUploadUrl(paths.mobile_path) : null,
  ]);
  if (video.error || cover.error) return { error: video.error?.message ?? cover.error?.message };
  if (mobile?.error) console.warn("reel-producer: no light upload url", paths.mobile_path, mobile.error.message);
  const slot = (d: { path: string; signedUrl: string; token: string }, content_type: string) =>
    ({ path: d.path, signed_url: d.signedUrl, token: d.token, content_type });
  return {
    video: slot(video.data, "video/mp4"),
    cover: slot(cover.data, "image/jpeg"),
    // בלי הגרסה הקלה הסרטון עדיין תקין (הדף חוזר למלאה), ולכן כשל בה אינו מפיל את ההעלאה
    ...(mobile?.data ? { mobile: slot(mobile.data, "video/mp4") } : {}),
  };
}

// ---------------------------------------------------------------------------
// רילס לפי בקשה של Grok. אין שורה ב-property_video_jobs: המצב הוא הקובץ עצמו.
// השם נגזר ממזהה הבקשה ונושא את הקידומת של הרילס היומי, ולכן Grok יכול לצרף
// אותו לדף הנכס ב-daily_attach הקיים אחרי שפרסם - ורק אם פרסם.
// ---------------------------------------------------------------------------
const REEL_VARIANTS = ["band", "full", "gallery"];

function requestPaths(agentId: string, propertyId: string, requestId: string) {
  return reelPaths(`${agentId}/${propertyId}`, REQUEST_PREFIX, requestId);
}

// נכס לבקשה כזו: פעיל, עם סוכן/ת ועם תמונות. אותו סינון לשני הצדדים.
async function requestProperty(supabase: Sb, body: any) {
  let q = supabase.from("properties").select("id, agent_id, listing_number, status, images");
  if (typeof body.property_id === "string" && UUID.test(body.property_id)) q = q.eq("id", body.property_id);
  else if (Number.isInteger(Number(body.listing_number)) && Number(body.listing_number) > 0) {
    q = q.eq("listing_number", Number(body.listing_number));
  } else return { error: "bad_property" as const, status: 400 };
  const { data: p } = await q.maybeSingle();
  if (!p?.agent_id) return { error: "property_not_found" as const, status: 404 };
  if (p.status !== "active") return { error: "property_not_active" as const, status: 409 };
  if (!Array.isArray(p.images) || !p.images.filter(Boolean).length) return { error: "no_images" as const, status: 409 };
  return { p };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const producer = whoIs(req);
  if (!producer) return json({ error: "unauthorized" }, 401);

  const action = new URL(req.url).searchParams.get("action") || "";
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const grokOnly = ["heartbeat", "claim", "daily_upload_urls", "daily_attach", "request_render", "request_status"];
  const siteOnly = ["request_data", "request_upload_urls"];
  if (grokOnly.includes(action) && producer !== "grok_reel") return json({ error: "forbidden" }, 403);
  if (siteOnly.includes(action) && producer !== "site_reel") return json({ error: "forbidden" }, 403);

  switch (action) {
    // ---- הדופק ------------------------------------------------------------
    case "heartbeat": {
      const { error } = await supabase.rpc("producer_heartbeat_touch", {
        p_producer: producer,
        p_version: typeof body.version === "string" ? body.version.slice(0, 80) : null,
        p_status: typeof body.status === "string" ? body.status.slice(0, 80) : null,
      });
      if (error) return json({ error: "db_error", detail: error.message }, 500);
      return json({ ok: true });
    }

    // ---- לקיחת בקשה --------------------------------------------------------
    case "claim": {
      const { data: claimed, error } = await supabase.rpc("claim_reel_job", { p_producer: producer });
      if (error) return json({ error: "db_error", detail: error.message }, 500);
      if (!claimed) return json({ ok: true, job: null });
      const data = await renderData(supabase, claimed.property_id);
      if (!data) {
        await failVideoJob(supabase, claimed.job_id, "reel_property_missing");
        return json({ ok: true, job: null });
      }
      return json({ ok: true, job: claimed, ...data });
    }

    case "job_data": {
      const owned = await loadOwnedJob(supabase, body.job_id, producer);
      if ("error" in owned) return json({ error: owned.error }, owned.error === "not_owner" ? 409 : 404);
      const data = await renderData(supabase, owned.job.property_id);
      if (!data) return json({ error: "property_not_found" }, 404);
      return json({
        ok: true,
        job: {
          job_id: owned.job.id,
          property_id: owned.job.property_id,
          agent_id: owned.job.agent_id,
          listing_number: data.property.listing_number,
          aspect_ratio: owned.job.aspect_ratio,
          previous_video_url: owned.job.previous_video_url,
          template: templateOf(owned.job, producer),
        },
        ...data,
        music_url: await musicUrl(supabase),
      });
    }

    case "job_heartbeat": {
      if (typeof body.job_id !== "string" || !UUID.test(body.job_id)) return json({ error: "bad_job_id" }, 400);
      const { data, error } = await supabase.rpc("reel_job_heartbeat", { p_job_id: body.job_id, p_producer: producer });
      if (error) return json({ error: "db_error", detail: error.message }, 500);
      return json(data, data?.error ? 409 : 200);
    }

    // ---- העלאה והשלמה -------------------------------------------------------
    case "upload_urls": {
      const owned = await loadOwnedJob(supabase, body.job_id, producer);
      if ("error" in owned) return json({ error: owned.error }, owned.error === "not_owner" ? 409 : 404);
      const urls = await signedUploads(supabase, `${owned.job.agent_id}/${owned.job.property_id}`,
        jobPrefix(owned.job, producer));
      if ("error" in urls) return json({ error: "storage_error", detail: urls.error }, 500);
      return json({ ok: true, ...urls });
    }

    case "complete": {
      const owned = await loadOwnedJob(supabase, body.job_id, producer);
      if ("error" in owned) return json({ error: owned.error }, owned.error === "not_owner" ? 409 : 404);
      const job = owned.job;
      const dir = `${job.agent_id}/${job.property_id}`;
      const videoPath = body.video_path;
      const coverPath = body.cover_path;
      const prefix = jobPrefix(job, producer);
      if (!pathOk(videoPath, dir, prefix, ".mp4")) return json({ error: "bad_video_path" }, 400);
      if (coverPath != null && !pathOk(coverPath, dir, prefix, "-cover.jpg")) {
        return json({ error: "bad_cover_path" }, 400);
      }
      if (!(await fileExists(supabase, videoPath))) return json({ error: "video_not_uploaded" }, 400);
      const coverOk = typeof coverPath === "string" && await fileExists(supabase, coverPath);

      const { data: done, error } = await supabase.rpc("complete_property_video_job", {
        p_job_id: job.id,
        p_result_url: publicUrl(supabase, videoPath),
        p_cover_url: coverOk ? publicUrl(supabase, coverPath) : null,
        p_producer: producer,
      });
      if (error) return json({ error: "db_error", detail: error.message }, 500);
      if (done?.error) {
        // איבד את הבקשה בין הבדיקה להשלמה. הקבצים שלו אינם על אף נכס.
        await removePaths(supabase, [videoPath, coverOk ? coverPath : ""]);
        return json(done, 409);
      }
      // הסרטון הקודם - רק אם המערכת יצרה אותו. סרטון שהסוכן/ת העלה נשאר
      // בדלי גם אחרי שהוחלף באישור, כמו שההנחיה קובעת.
      if (!done.already_done) {
        if (done.previous_is_system) await removeStoredVideo(supabase, done.previous_video_url ?? null);
        await removeSystemPoster(supabase, done.previous_poster_url ?? null);
      }
      // איזו תבנית הפיקה (‏HF = סרטון HyperFrames לרוחב, לתמונה לרוחב). לתיעוד בלבד.
      if (templateOf(job, producer) === "HF" && !done.already_done) {
        await supabase.from("property_video_jobs").update({ template: "HF" }).eq("id", job.id);
      }
      return json({ ok: true, result_url: done.result_url });
    }

    // ---- כישלון: לא זיכוי, אלא המפיק הבא ------------------------------------
    case "fail": {
      const owned = await loadOwnedJob(supabase, body.job_id, producer);
      if ("error" in owned) return json({ error: owned.error }, owned.error === "not_owner" ? 409 : 404);
      const reason = `producer_failed: ${String(body.reason ?? "").slice(0, 200)}`;
      if (producer === "grok_reel") {
        const r = await handoffToSite(supabase, owned.job.id, reason, "grok_reel");
        return json({ ok: true, next: r === "dispatched" ? "site_reel" : r });
      }
      const r = await fallbackToFal(supabase, owned.job.id, reason);
      return json({ ok: true, next: r.ok ? "fal_legacy" : (r.error === "lost_race" ? "lost_race" : "failed") });
    }

    // ---- הרילס היומי --------------------------------------------------------
    case "daily_upload_urls": {
      if (typeof body.property_id !== "string" || !UUID.test(body.property_id)) return json({ error: "bad_property_id" }, 400);
      const { data: p } = await supabase.from("properties").select("id, agent_id").eq("id", body.property_id).maybeSingle();
      if (!p?.agent_id) return json({ error: "property_not_found" }, 404);
      const urls = await signedUploads(supabase, `${p.agent_id}/${p.id}`, DAILY_PREFIX);
      if ("error" in urls) return json({ error: "storage_error", detail: urls.error }, 500);
      return json({ ok: true, ...urls });
    }

    case "daily_attach": {
      if (typeof body.property_id !== "string" || !UUID.test(body.property_id)) return json({ error: "bad_property_id" }, 400);
      const { data: p } = await supabase.from("properties").select("id, agent_id").eq("id", body.property_id).maybeSingle();
      if (!p?.agent_id) return json({ error: "property_not_found" }, 404);
      const dir = `${p.agent_id}/${p.id}`;
      const videoPath = body.video_path;
      const coverPath = body.cover_path;
      if (!pathOk(videoPath, dir, DAILY_PREFIX, ".mp4")) return json({ error: "bad_video_path" }, 400);
      if (coverPath != null && !pathOk(coverPath, dir, DAILY_PREFIX, "-cover.jpg")) {
        return json({ error: "bad_cover_path" }, 400);
      }
      if (!(await fileExists(supabase, videoPath))) return json({ error: "video_not_uploaded" }, 400);
      const coverOk = typeof coverPath === "string" && await fileExists(supabase, coverPath);

      const published = body.published_urls && typeof body.published_urls === "object" ? body.published_urls : null;
      const { data: res, error } = await supabase.rpc("attach_daily_reel", {
        p_property_id: p.id,
        p_result_url: publicUrl(supabase, videoPath),
        p_cover_url: coverOk ? publicUrl(supabase, coverPath) : null,
        p_published: published,
      });
      if (error) return json({ error: "db_error", detail: error.message }, 500);
      if (res?.error) return json(res, 404);
      if (!res?.attached) {
        // לא נשמר - הקבצים שהועלו לא יישארו יתומים בדלי.
        await removePaths(supabase, [videoPath, coverOk ? coverPath : ""]);
        return json({ ok: true, attached: false, reason: res?.reason ?? "not_attached" });
      }
      // ‏attach_daily_reel החליפה רק סרטון של המערכת, ולכן מותר למחוק אותו.
      await removeStoredVideo(supabase, res.previous_video_url ?? null);
      await removeSystemPoster(supabase, res.previous_poster_url ?? null);
      return json({ ok: true, attached: true, job_id: res.job_id });
    }

    // ---- רילס לפי בקשה של Grok ---------------------------------------------
    case "request_render": {
      const found = await requestProperty(supabase, body);
      if ("error" in found) return json({ error: found.error }, found.status);
      const variant = REEL_VARIANTS.includes(body.variant) ? body.variant as string : "";
      const requestId = crypto.randomUUID();
      const sent = await dispatchReelWorkflow({ property_id: found.p.id, request_id: requestId, variant });
      if (!sent.ok) return json({ error: "dispatch_failed", detail: sent.error }, 502);
      return json({
        ok: true,
        request_id: requestId,
        property_id: found.p.id,
        listing_number: found.p.listing_number,
        ...requestPaths(found.p.agent_id, found.p.id, requestId),
        // הרינדור לוקח כמה דקות. ל-workflow יש 25 דקות; אחרי חצי שעה בלי קובץ הריצה
        // נכשלה (הסיבה ביומן של Actions), ואפשר לבקש מחדש.
        poll_after_seconds: 180,
        give_up_after_seconds: 1800,
      });
    }

    case "request_status": {
      if (typeof body.request_id !== "string" || !UUID.test(body.request_id)) return json({ error: "bad_request_id" }, 400);
      const found = await requestProperty(supabase, body);
      if ("error" in found) return json({ error: found.error }, found.status);
      const paths = requestPaths(found.p.agent_id, found.p.id, body.request_id);
      const [videoOk, coverOk] = await Promise.all([
        fileExists(supabase, paths.video_path),
        fileExists(supabase, paths.cover_path),
      ]);
      if (!videoOk) return json({ ok: true, ready: false });
      return json({
        ok: true,
        ready: true,
        video_url: publicUrl(supabase, paths.video_path),
        cover_url: coverOk ? publicUrl(supabase, paths.cover_path) : null,
        video_path: paths.video_path,
        cover_path: coverOk ? paths.cover_path : null,
      });
    }

    case "request_data": {
      const found = await requestProperty(supabase, body);
      if ("error" in found) return json({ error: found.error }, found.status);
      const data = await renderData(supabase, found.p.id);
      if (!data) return json({ error: "property_not_found" }, 404);
      return json({ ok: true, ...data, music_url: await musicUrl(supabase) });
    }

    case "request_upload_urls": {
      if (typeof body.request_id !== "string" || !UUID.test(body.request_id)) return json({ error: "bad_request_id" }, 400);
      const found = await requestProperty(supabase, body);
      if ("error" in found) return json({ error: found.error }, found.status);
      // ריצה חוזרת של אותה בקשה (‏Re-run ב-Actions, או ריצה שנפלה באמצע ההעלאה): השם
      // קבוע, והעלאה חתומה אינה דורסת - ולכן מה שנשאר מהריצה הקודמת יורד קודם.
      const old = requestPaths(found.p.agent_id, found.p.id, body.request_id);
      await removePaths(supabase, [old.video_path, old.cover_path]);
      const urls = await signedUploads(supabase, `${found.p.agent_id}/${found.p.id}`, REQUEST_PREFIX, body.request_id);
      if ("error" in urls) return json({ error: "storage_error", detail: urls.error }, 500);
      return json({ ok: true, ...urls });
    }
  }

  return json({ error: "unknown_action" }, 400);
});
