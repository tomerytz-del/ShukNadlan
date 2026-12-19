// ============================================================================
// pano-upgrade-trial: שלב 0 בתוכנית ההפקה האוטומטית של חבילת הסיורים
//
// השאלה: האם Gemini, שכבר מחובר אצלנו בצד השרת, יכול להחליף את Higgsfield בשדרוג
// פנורמת ההדמיה הגולמית (הלבנה, מ-Plan3D.pano) לצילום, בלי להזיז קירות ופתחים.
// Higgsfield אינו נגיש מהשרת שלנו, ולכן בלי תשובה כאן אין הפקה אוטומטית.
//
// הפונקציה מקבלת פנורמה גולמית אחת בכתובת, שולחת אותה ל-Gemini עם פרומפט לפי סוג
// החלל, ושומרת את התוצאה ואת נתוני הקריאה בדלי הציבורי property-tours תחת
// `_trials/pano/<run>/<model>/`. ההשוואה למודל (קווי הקירות) ול-Higgsfield נעשית
// מחוץ לפונקציה. זה ניסוי ולא מוצר: אין חיוב, אין כתיבה לטבלאות, ואין קורא בדפדפן.
//
// שלב 4 (17.12.2026): גם gpt-image-2 של OpenAI, ישירות. זה המודל ש-Higgsfield הריץ
// בפיילוט (`gpt_image_2_6`), ומפתח OpenAI כבר בשרת (התמלול). אם הוא נותן את אותה
// נאמנות לפתחים, ההפקה האוטומטית אינה תלויה ב-Higgsfield.
//
// verify_jwt = false: הקורא הוא net.http_post מהמסד עם service role, והאימות כאן,
// ב-authorizeInternalCaller. מקור התמונה מוגבל לריפו שלנו ב-GitHub או לפנורמות
// הגולמיות של עובד הצילום בדלי שלנו, כדי שהפונקציה לא תשמש להורדת כתובת שרירותית.
// ============================================================================
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { geminiRow, logAiUsage, openaiRow } from "../_shared/ai-usage.ts";
import { base64ToBytes } from "../_shared/visualization.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const BUCKET = "property-tours";
const SOURCE_PREFIX = "https://raw.githubusercontent.com/tomerytz-del/ShukNadlan/";
const MAX_BYTES = 8 * 1024 * 1024;
/** המודלים שהניסוי משווה. ברירת המחדל היא המודל של ההדמיות בייצור */
const GEMINI_MODELS = ["gemini-3.1-flash-image-preview", "gemini-3-pro-image-preview"];
const OPENAI_MODEL = "gpt-image-2";
const MODELS = [...GEMINI_MODELS, OPENAI_MODEL];
const ASPECTS = ["16:9", "21:9"];
/** ‏Gemini: ‏1K/2K. ‏OpenAI: רוחב×גובה. ‏2048x1024 הוא מה ש-Higgsfield ביקש מאותו מודל; אם
 * ה-API הישיר דוחה אותו (‏`openai_invalid_value` בדוח, בלי חיוב), מריצים שוב ב-1536x1024. */
const SIZES: Record<"gemini" | "openai", string[]> = {
  gemini: ["1K", "2K"],
  openai: ["2048x1024", "1536x1024"],
};
const DEFAULT_SIZE = { gemini: "2K", openai: "2048x1024" };
/** הפנורמות הגולמיות של עובד הצילום: pkg/<property>/raw/<job>/<scene>.jpg */
const RAW_RE = /^pkg\/[0-9a-f-]{36}\/raw\/[0-9a-f-]{36}\/[a-z0-9_]+\.jpg$/;
// ההרצה הראשונה (14.12.2026) נהרגה אחרי 200 שניות בלי תשובה מ-Gemini ובלי דוח.
// תקרה מפורשת לכל קריאה, כדי שהדוח ייכתב לפני שהריצה ברקע נעצרת.
const SOURCE_TIMEOUT_MS = 20_000;
const GEMINI_TIMEOUT_MS = 140_000;
// ‏gpt-image-2 באיכות גבוהה לוקח יותר מ-Gemini. ‏20 שניות למקור ועוד 120 כאן נשארות מתחת
// ל-150 שניות של הריצה ברקע, עם מקום להעלאה ולדוח האחרון.
const OPENAI_TIMEOUT_MS = 120_000;

/** סוג החלל → מה הוא, ממה הוא עשוי, והאם הוא בחוץ (בלי תקרה להשלים) */
const ROOMS: Record<string, { name: string; materials: string; outdoor?: boolean }> = {
  living: { name: "living room", materials: "light oak wood floor, soft fabric sofa, textured off-white walls, sheer curtains" },
  kitchen: { name: "open-plan kitchen", materials: "light oak wood floor, dark grey matte kitchen cabinets with a stone countertop" },
  hall: { name: "entrance hallway", materials: "light oak wood floor, off-white textured walls, wooden interior doors" },
  wing: { name: "bedroom-wing corridor", materials: "light oak wood floor, off-white textured walls, wooden interior doors" },
  mamad: { name: "reinforced safe room used as a study", materials: "light oak wood floor, off-white walls, a heavy steel blast window" },
  bed1: { name: "child's bedroom", materials: "light oak wood floor, soft bedding, textured off-white walls" },
  bed2: { name: "child's bedroom", materials: "light oak wood floor, soft bedding, textured off-white walls" },
  master: { name: "master bedroom", materials: "light oak wood floor, soft linen bedding, textured off-white walls" },
  bath: { name: "family bathroom", materials: "large light porcelain floor and wall tiles, white sanitary ware, matte black fixtures" },
  mbath: { name: "en-suite shower room", materials: "large light porcelain floor and wall tiles, glass shower screen, white sanitary ware" },
  wc: { name: "guest toilet", materials: "large light porcelain tiles, white wall-hung toilet and small basin" },
  laundry: { name: "laundry room", materials: "light porcelain tiles, white washing machine and dryer, simple white cabinets" },
  balcony: { name: "large apartment balcony", materials: "outdoor porcelain deck tiles, glass railing", outdoor: true },
  service: { name: "small open-air utility balcony", materials: "outdoor porcelain tiles, simple railing", outdoor: true },
};

/** ‏`notes`: מה שיש בחדר הזה בפועל, במילים (ניסוי 18.12.2026: gpt-image-2 הפך מראה לחלון ופתח
 * חלונות בקירות אטומים בחדרים הקטנים). זה מה שהניסיון החוזר בשלב 4 יעביר מהמודל של הדירה. */
function promptFor(scene: string, notes = ""): string | null {
  const r = ROOMS[scene];
  if (!r) return null;
  return [
    `Edit this equirectangular 360 panorama of an apartment ${r.name}: keep EXACTLY the same geometry, camera position,`,
    "layout, furniture and fixture positions, walls, windows, doors, openings and proportions, and keep the left and",
    "right edges seamlessly matching. Turn the plain white CG render into a photorealistic, warm, inviting interior",
    `photograph: ${r.materials}, soft natural daylight, high-end real estate photography look.`,
    "Every window or opening to the outside shows an inland Israeli city view in the Jezreel Valley (Afula): low",
    "residential buildings, rooftops, trees, flat green fields, distant hills, clear blue sky - absolutely NO sea, NO lake, NO water.",
    r.outdoor ? "" : "Where the render shows no ceiling, complete a plain white ceiling with recessed spot lights.",
    "Do not add or remove furniture or built-in elements, no people, no text or watermarks.",
    // ניסוי apt19-v2: Gemini הוסיף שני חלונות עם וילונות בקיר אטום בסלון, והחליש דלת.
    "STRICT: every wall area that is solid in the render stays a solid wall - do NOT add any window, glass, curtain,",
    "blind or opening that is not in the render, and do not move, widen or remove any existing window or door;",
    "every door in the render stays clearly visible as a door. Curtains only on windows that already exist.",
    notes ? `Facts about this room that override anything else: ${notes}` : "",
    "Output the full 2:1 equirectangular panorama.",
  ].filter(Boolean).join(" ");
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function bytesToBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

type Job = { run: string; scene: string; sourceUrl: string; model: string; aspect: string | null; size: string; notes: string };

async function runJob(job: Job, apiKey: string): Promise<void> {
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const dir = `_trials/pano/${job.run}/${job.model}-${job.size}`;
  const started = Date.now();
  const report: Record<string, unknown> = { ...job, started_at: new Date(started).toISOString() };
  // הדלי מקבל רק JPEG/WebP, ולכן הדוח נכתב ליומן הפונקציה ולא לדלי (14.12.2026: כל שמירת JSON נדחתה).
  const writeReport = () => console.log("pano-upgrade-trial report", JSON.stringify(report));
  // דוח "רץ" מיד: אם הריצה נהרגת באמצע, רואים שהיא התחילה ואיפה נעצרה.
  report.stage = "source";
  writeReport();
  try {
    const src = await fetch(job.sourceUrl, { signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
    if (!src.ok) throw new Error(`source HTTP ${src.status}`);
    const bytes = new Uint8Array(await src.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) throw new Error(`source size ${bytes.length}`);
    const out = job.model === OPENAI_MODEL
      ? await callOpenAI(job, bytes, apiKey, report, writeReport)
      : await callGemini(job, bytes, apiKey, report, writeReport);
    report.seconds = Math.round((Date.now() - started) / 100) / 10;
    if (out) {
      const { error } = await supabase.storage.from(BUCKET)
        .upload(`${dir}/${job.scene}.${out.ext}`, out.bytes, { contentType: out.mime, upsert: true });
      report.image = error ? null : `${dir}/${job.scene}.${out.ext}`;
      if (error) report.error = "upload_failed";
    }
  } catch (e) {
    // הודעת חריגה עלולה לכלול כתובת או כותרות; בדלי ציבורי נשמר רק סוג השגיאה.
    report.error = `exception_${(e as Error)?.name ?? "unknown"}`;
    console.error("pano-upgrade-trial exception", (e as Error)?.name);
  }
  report.stage = "done";
  report.total_seconds = Math.round((Date.now() - started) / 100) / 10;
  writeReport();
}

type Out = { bytes: Uint8Array; mime: string; ext: string } | null;

async function callGemini(
  job: Job, bytes: Uint8Array, apiKey: string, report: Record<string, unknown>, writeReport: () => void,
): Promise<Out> {
  report.stage = "gemini";
  writeReport();
  console.log("pano-upgrade-trial gemini start", job.scene, job.model, job.size);
  const imageConfig: Record<string, unknown> = { imageSize: job.size };
  if (job.aspect) imageConfig.aspectRatio = job.aspect;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${job.model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: bytesToBase64(bytes) } }, { text: promptFor(job.scene, job.notes) }] }],
      generationConfig: { responseModalities: ["IMAGE"], temperature: 0.2, imageConfig },
    }),
  });
  report.http = res.status;
  if (!res.ok) {
    // הדוח נכתב ליומן: רק הקוד והסטטוס של Gemini, לא גוף השגיאה.
    const err = await res.json().catch(() => null);
    report.error = `gemini_${err?.error?.status ?? res.status}`;
    console.error("pano-upgrade-trial gemini", res.status, String(err?.error?.message ?? "").slice(0, 300));
    return null;
  }
  const out = await res.json();
  logAiUsage(geminiRow("image_visualize", job.model, out?.usageMetadata));
  report.usage = out?.usageMetadata ?? null;
  report.finish = out?.candidates?.[0]?.finishReason ?? out?.promptFeedback?.blockReason ?? null;
  // deno-lint-ignore no-explicit-any
  const part = (out?.candidates?.[0]?.content?.parts ?? []).find((p: any) => (p.inlineData || p.inline_data)?.data);
  const inline = part ? (part.inlineData || part.inline_data) : null;
  if (!inline) { report.error = "no image in response"; return null; }
  const mime = inline.mimeType || inline.mime_type || "image/png";
  const ext = mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
  return { bytes: base64ToBytes(inline.data), mime, ext };
}

/** ‏gpt-image-2 דרך /v1/images/edits: התמונה הגולמית כקלט, אותו פרומפט, JPEG בגודל שנבחר */
async function callOpenAI(
  job: Job, bytes: Uint8Array, key: string, report: Record<string, unknown>, writeReport: () => void,
): Promise<Out> {
  report.stage = "openai";
  writeReport();
  console.log("pano-upgrade-trial openai start", job.scene, job.size);
  const form = new FormData();
  form.append("model", OPENAI_MODEL);
  form.append("image[]", new Blob([bytes.buffer as ArrayBuffer], { type: "image/jpeg" }), `${job.scene}.jpg`);
  form.append("prompt", promptFor(job.scene, job.notes)!);
  form.append("size", job.size);
  form.append("quality", "high");
  form.append("output_format", "jpeg");
  form.append("n", "1");
  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
  });
  report.http = res.status;
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    report.error = `openai_${err?.error?.code ?? err?.error?.type ?? res.status}`;
    console.error("pano-upgrade-trial openai", res.status, String(err?.error?.message ?? "").slice(0, 300));
    return null;
  }
  const out = await res.json();
  report.usage = out?.usage ?? null;
  logAiUsage(openaiRow("image_visualize", OPENAI_MODEL, out?.usage));
  const b64 = out?.data?.[0]?.b64_json;
  if (!b64) { report.error = "no image in response"; return null; }
  return { bytes: base64ToBytes(b64), mime: "image/jpeg", ext: "jpg" };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const run = String(body?.run ?? ""), scene = String(body?.scene ?? ""), sourceUrl = String(body?.source_url ?? "");
  const model = String(body?.model ?? MODELS[0]);
  const aspect = body?.aspect == null ? null : String(body.aspect);
  const family = model === OPENAI_MODEL ? "openai" : "gemini";
  const size = String(body?.size ?? DEFAULT_SIZE[family]);
  // טקסט חופשי מקורא פנימי בלבד (service role); תקרה כדי שהפרומפט לא יתנפח.
  const notes = String(body?.notes ?? "").replace(/[\u0000-\u001f]/g, " ").trim();
  if (notes.length > 600) return json({ error: "bad_notes" }, 400);
  if (!/^[a-z0-9-]{1,40}$/.test(run)) return json({ error: "bad_run" }, 400);
  if (!ROOMS[scene]) return json({ error: "bad_scene" }, 400);
  // תבנית מלאה במקום חסימת "..": גם `%2e%2e` וכל קידוד אחר נופלים כאן.
  const rawPrefix = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/`;
  const fromRepo = sourceUrl.startsWith(SOURCE_PREFIX) &&
    /^[0-9a-f]{7,40}\/scripts\/pano_trial\/raw\/[a-z0-9]+\.jpg$/.test(sourceUrl.slice(SOURCE_PREFIX.length));
  const fromWorker = sourceUrl.startsWith(rawPrefix) && RAW_RE.test(sourceUrl.slice(rawPrefix.length));
  if (!fromRepo && !fromWorker) return json({ error: "bad_source" }, 400);
  if (!MODELS.includes(model)) return json({ error: "bad_model" }, 400);
  const apiKey = Deno.env.get(family === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY");
  if (!apiKey) return json({ error: `${family}_not_configured` }, 503);
  if (aspect && (family === "openai" || !ASPECTS.includes(aspect))) return json({ error: "bad_aspect" }, 400);
  if (!SIZES[family].includes(size)) return json({ error: "bad_size" }, 400);

  // הקריאה למודל לוקחת עשרות שניות; net.http_post אינו מחכה לה
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime.waitUntil(runJob({ run, scene, sourceUrl, model, aspect, size, notes }, apiKey));
  return json({ ok: true, queued: `${run}/${model}-${size}/${scene}` }, 202);
});
