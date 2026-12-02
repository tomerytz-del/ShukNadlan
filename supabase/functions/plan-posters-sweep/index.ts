// ============================================================================
// plan-posters-sweep: ניקוי תמונות השער של סיורים שכבר אינם מפורסמים
//
// תמונת השער של סיור תלת-ממדי יושבת בדלי הציבורי plan-posters, בנתיב `<מזהה הדגם>.jpg`
// (plan-model, action: poster). רק סיור מפורסם אמור להחזיק תמונה, אבל המחיקה בהסרה
// מפרסום ובארכיון נעשית בקריאה מהדפדפן: קריאה שנכשלה, לשונית שנסגרה, העלאה שהגיעה
// אחרי המחיקה, או דגם שנמחק בצד השרת - והתמונה נשארת ציבורית. (שני ממצאים קלים
// בסקירת PR #1479, 2.12.2026.)
//
// הפונקציה סוגרת את זה מצד השרת: עוברת על הדלי, ומוחקת כל תמונה שהדגם שלה אינו
// קיים, אינו מוכן או אינו מפורסם. היא רצה מ-pg_cron פעם בשעה (20271222090000), ורק
// כשיש בדלי משהו. מחיקה מטבלאות storage ב-SQL אסורה ב-Supabase, ולכן זו פונקציה
// ולא טריגר.
//
// verify_jwt = false: הקורא הוא pg_cron עם x-alert-cron-secret (או service role), והאימות
// כאן, ב-authorizeInternalCaller. אין קלט מהקורא: הפונקציה אינה מקבלת מזהים או נתיבים.
// ============================================================================
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const BUCKET = "plan-posters";
const PAGE = 1000;
/** תקרה להרצה אחת. מעבר לה ההרצה הבאה ממשיכה: מה שנמחק כבר אינו ברשימה. */
const MAX_PAGES = 10;
const NAME_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  let scanned = 0, removed = 0;
  // offset קבוע: מה שנמחק יוצא מהרשימה, ומה שנשאר מזיז את החלון קדימה
  let offset = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    const { data: files, error } = await supabase.storage.from(BUCKET)
      .list("", { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) { console.error("plan-posters-sweep: list", error.message); return json({ error: "storage_error", scanned, removed }, 500); }
    if (!files?.length) break;
    scanned += files.length;

    // קובץ שאינו בתבנית `<uuid>.jpg` לא אמור להיות בדלי (רק plan-model כותבת אליו), ונמחק
    const ids = files.map((f) => NAME_RE.exec(f.name)?.[1]).filter((x): x is string => !!x);
    const live = new Set<string>();
    if (ids.length) {
      const { data: rows, error: dbErr } = await supabase.from("plan_models")
        .select("id").in("id", ids).eq("published", true).eq("status", "ready");
      // כשל במסד אינו "אין דגמים": בלי תשובה לא מוחקים דבר
      if (dbErr) { console.error("plan-posters-sweep: models", dbErr.message); return json({ error: "db_error", scanned, removed }, 500); }
      for (const r of rows ?? []) live.add(String(r.id));
    }
    const stale = files.filter((f) => { const id = NAME_RE.exec(f.name)?.[1]; return !id || !live.has(id); }).map((f) => f.name);
    if (stale.length) {
      const { error: rmErr } = await supabase.storage.from(BUCKET).remove(stale);
      if (rmErr) { console.error("plan-posters-sweep: remove", rmErr.message); return json({ error: "storage_error", scanned, removed }, 500); }
      removed += stale.length;
    }
    offset += files.length - stale.length;
    if (files.length < PAGE) break;
  }
  return json({ ok: true, scanned, removed });
});
