// עריכת תמונת נכס ב-AI מתוך עורך התמונות ב-CRM: ניקוי ריהוט וסידור הבית.
// JWT חובה, והסוכן/ת נגזר/ת ממנו בלבד. המסלול (Elite) והתקרה היומית נבדקים
// במסד (photo_ai_begin), לא כאן ולא בדפדפן.
//
// התמונה מגיעה מהדפדפן כ-base64 וחוזרת כ-base64. הפונקציה אינה כותבת לאחסון:
// התוצאה נכנסת לגלריה רק אם הסוכן/ת אישר/ה אותה בעורך ושמר/ה את הנכס.
// docs/photo-editor.md
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { corsHeaders, generateImage, json } from "../_shared/visualization.ts";
import type { AiFeature } from "../_shared/ai-usage.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// הדפדפן מקטין ל-1600 פיקסלים לפני השליחה; 8MB של base64 הם כ-6MB תמונה
const MAX_BASE64 = 8 * 1024 * 1024;
const MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

/* הכלל של ההדמיות, בגרסה המחמירה: מה שמחובר לקיר, לרצפה או לתקרה נשאר בדיוק
   כמו שהוא. כאן אין סגנון ואין "שיפור" - רק מה שאפשר להוציא מהדירה בארגז.
   פגמים נשארים: תמונה שמסתירה סדק או רטיבות היא הטעיה של קונה. */
const DECLUTTER_PROMPT = [
  "Edit this real-estate photo. Remove ONLY movable furniture and loose objects, and return the same photo of the same room, empty.",
  "REMOVE: sofas, chairs, tables, beds, mattresses, free-standing wardrobes and shelving units, rugs, floor and table lamps, TVs and electronics, toys, clothes, boxes, bags, laundry, dishes, toiletries and bottles, plants in pots, wall pictures and mirrors that hang on a nail, and any other loose item.",
  "KEEP EXACTLY AS IS, pixel-faithful: walls, floor and its tiles and pattern, ceiling, windows, shutters, doors and frames, built-in closets, kitchen cabinets and countertops, sinks, toilets, bathtubs, showers and glass partitions, taps, radiators, air conditioners, ceiling lights, curtains and blinds, switches and sockets, railings, stairs, and the view through the windows.",
  "Where an object is removed, continue the wall, floor or skirting behind it using the exact same material, color, tile size and grout lines that are visible next to it. Do not invent doors, windows, niches or anything that is not implied by the visible surfaces.",
  "Do NOT change: camera position, angle, perspective, framing, crop, aspect ratio, lighting, shadows direction, colors, white balance, or the size and proportions of the room.",
  "Do NOT repair, clean or improve anything: keep stains, cracks, peeling paint, moisture marks, worn tiles and any defect exactly as they are.",
  "Do NOT add anything: no furniture, no decoration, no plants, no text, no watermark, no people.",
  "If the photo is not an interior or exterior of a property (for example a floor plan or a document), return it unchanged.",
].join("\n");

/* סידור הבית: אותו כלל, הפוך בהיקף. הרהיטים נשארים; יוצא רק מה שמרימים ביד
   לפני שצלם מגיע. */
const TIDY_PROMPT = [
  "Edit this real-estate photo. Remove ONLY small loose clutter, as if someone tidied up before the photographer arrived, and return the same photo of the same room.",
  "REMOVE: laundry and clothes, towels left out, shoes, bags, toys, dishes and food, bottles, toiletries and cosmetics, cleaning supplies, trash and trash bags, bins, boxes, papers and mail, loose cables and chargers, drying racks, pet bowls, and small items scattered on floors, tables, countertops, shelves and beds.",
  "KEEP EXACTLY AS IS, pixel-faithful: ALL furniture (sofas, chairs, tables, beds, wardrobes, shelving units), rugs, lamps, TVs and appliances, plants, wall pictures and mirrors, curtains and blinds, and everything fixed: walls, floor and tiles, ceiling, windows, doors, built-in closets, kitchen cabinets and countertops, sinks, toilets, bathtubs, showers, taps, air conditioners, lights, switches and sockets, and the view through the windows.",
  "Where an item is removed, show the surface that was under or behind it (floor, tabletop, countertop, bedding, wall) using the exact same material, color and pattern that are visible next to it. A bed stays a bed with the same bedding; do not restyle it.",
  "Do NOT change: camera position, angle, perspective, framing, crop, aspect ratio, lighting, shadows direction, colors, white balance, or the size and proportions of the room.",
  "Do NOT repair, clean or improve anything: keep stains, cracks, peeling paint, moisture marks, worn tiles and any defect exactly as they are.",
  "Do NOT add anything: no furniture, no decoration, no plants, no text, no watermark, no people.",
  "If there is nothing to tidy, or the photo is not an interior or exterior of a property (for example a floor plan or a document), return it unchanged.",
].join("\n");

const KINDS: Record<string, { prompt: string; feature: AiFeature; name: string }> = {
  declutter: { prompt: DECLUTTER_PROMPT, feature: "image_declutter", name: "ניקוי הריהוט" },
  tidy: { prompt: TIDY_PROMPT, feature: "image_tidy", name: "סידור הבית" },
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = req.headers.get("Authorization") || "";
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json({ error: "unauthorized" }, 401);
  const gate = await mfaGate(auth);
  if (gate) return json({ error: gate.error }, gate.status);
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  // למשתמש/ת יכולה להיות יותר מחברות פעילה אחת (maybeSingle היה נכשל שם, והכפתור
  // היה עונה 403). ה-CRM שולח את הכרטיס שבו הוא עובד; הוא מתקבל רק אם הוא
  // אחת החברויות הפעילות של אותו JWT.
  const { data: members } = await userClient.from("agency_members")
    .select("id").eq("user_id", userData.user.id).eq("active", true).order("created_at").limit(20);
  const wanted = String(body.agent_id || "");
  const member = (members || []).find((m) => m.id === wanted) || (members || [])[0];
  if (!member?.id) return json({ error: "forbidden" }, 403);
  const admin = createClient(supabaseUrl, serviceKey);

  // התוצאה אושרה ונכנסה לגלריה: מדידה בלבד (photo_ai_accept מאמתת שהשורה של הסוכן/ת)
  if (body.action === "accepted") {
    const { error } = await admin.rpc("photo_ai_accept", { p_id: String(body.id || ""), p_agent_id: member.id });
    if (error) console.error("property-photo-ai: photo_ai_accept", error);
    return json({ ok: !error });
  }

  const kind = String(body.kind || "");
  const spec = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
  const mime = String(body.mime || "");
  const image = typeof body.image === "string" ? body.image : "";
  if (!spec || !MIMES.has(mime) || !image) return json({ error: "missing_fields" }, 400);
  if (image.length > MAX_BASE64) {
    return json({ error: "too_large", detail: "התמונה גדולה מדי לעיבוד." }, 413);
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    console.error("property-photo-ai: GEMINI_API_KEY חסר");
    return json({ error: "ai_unavailable", detail: `${spec.name} אינו זמין כרגע. נסו שוב מאוחר יותר.` }, 503);
  }

  const { data: begun, error: beginErr } = await admin.rpc("photo_ai_begin", {
    p_agent_id: member.id, p_kind: kind,
  });
  if (beginErr || !begun) {
    console.error("property-photo-ai: photo_ai_begin", beginErr);
    return json({ error: "db_error" }, 500);
  }
  if (begun.error) {
    const status = begun.error === "tier_required" ? 403 : begun.error === "rate_limited" ? 429 : 400;
    return json(begun, status);
  }

  let ok = false;
  try {
    const result = await generateImage(apiKey, mime, image, spec.prompt, spec.feature);
    if (!result.ok) {
      console.error("property-photo-ai: generateImage", result.reason);
      return json({ error: "ai_failed", detail: "לא הצלחנו לעבד את התמונה הזו. אפשר לנסות שוב, או תמונה אחרת." }, 502);
    }
    ok = true;
    return json({ ok: true, id: begun.id, mime: result.mime, image: result.data });
  } catch (err) {
    console.error("property-photo-ai:", err);
    return json({ error: "ai_failed", detail: "לא הצלחנו לעבד את התמונה הזו. נסו שוב." }, 502);
  } finally {
    // בקשה שנכשלה אינה נספרת בתקרה היומית
    const { error } = await admin.rpc("photo_ai_finish", { p_id: begun.id, p_ok: ok });
    if (error) console.error("property-photo-ai: photo_ai_finish", error);
  }
});
