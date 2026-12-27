// ============================================================================
// agreement-staged-cleanup - ניקוי קבצי הסכם שהגיעו בוואטסאפ ולא צורפו לנכס.
//
// שורה 'staged' ב-agreement_uploads היא קובץ שהסוכן/ת שלח/ה לגבריאלה ועדיין לא אמר/ה לאיזה נכס הוא שייך.
// אחרי יום (STAGED_TTL_MS) הצירוף מתעלם ממנה, והקובץ (מסמך משפטי, בדלי פרטי) נשאר לשווא.
// עד היום היא נמחקה רק כשהסוכן/ת שלח/ה קובץ נוסף; מי שלא שלח/ה - הקובץ נשאר לנצח.
//
// נקראת מ-pg_cron פעם ביום (x-alert-cron-secret) או ידנית (service role). verify_jwt = false,
// ולכן האימות כאן: authorizeInternalCaller, fail-closed.
// באותה ריצה: תמונות שהועלו בשיחה הקולית (gabriela_live_files) ולא צורפו. הדלי שלהן ציבורי.
// docs/external-exclusivity.md, docs/gabriela-live-crm-plan.md.
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { BUCKET, STAGED_TTL_MS } from "../_shared/external-agreement-run.ts";

const BATCH = 200;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const cutoff = new Date(Date.now() - STAGED_TTL_MS).toISOString();

  // הקובץ קודם: שורה שנשארה תנוסה שוב מחר, וקובץ ציבורי בלי שורה לא היה נמחק לעולם
  const { data: photos } = await supabase.from("gabriela_live_files").select("id, path")
    .is("used_at", null).lt("created_at", cutoff).order("created_at").limit(BATCH);
  if (photos?.length) {
    const rm = await supabase.storage.from("property-images").remove(photos.map((f: { path: string }) => f.path));
    if (rm.error) console.error("agreement-staged-cleanup: live photos", rm.error.message);
    else await supabase.from("gabriela_live_files").delete().in("id", photos.map((f: { id: number }) => f.id));
  }

  const { data: stale, error } = await supabase.from("agreement_uploads").select("id")
    .eq("status", "staged").lt("created_at", cutoff).order("created_at").limit(BATCH);
  if (error) return json({ error: "db_error" }, 500);
  if (!stale?.length) return json({ ok: true, deleted: 0, photos: photos?.length ?? 0, remaining: photos?.length === BATCH });

  // השורה קודם, ובתנאי status: שורה שצורפה לנכס בין הבחירה למחיקה אינה נמחקת. קובץ יתום (מחיקה שנכשלה)
  // פחות גרוע משורה חיה שהקובץ שלה נעלם, ולכן הקובץ נמחק רק אחרי שהשורה הלכה.
  const { data: gone, error: delErr } = await supabase.from("agreement_uploads").delete()
    .in("id", stale.map((r: { id: string }) => r.id)).eq("status", "staged").select("id, storage_path");
  if (delErr) return json({ error: "db_error" }, 500);

  let orphans = 0;
  if (gone?.length) {
    const rm = await supabase.storage.from(BUCKET).remove(gone.map((r: { storage_path: string }) => r.storage_path));
    if (rm.error) {
      orphans = gone.length;
      console.error("agreement-staged-cleanup: storage", rm.error.message);
    }
  }
  return json({ ok: true, deleted: gone?.length ?? 0, orphan_files: orphans, photos: photos?.length ?? 0, remaining: stale.length === BATCH || photos?.length === BATCH });
});
