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
/** ‏100 ולא 1,000: המזהים נשלחים ל-PostgREST בכתובת (‏in), ואלף מזהים הם כתובת של 37KB שנדחית */
const PAGE = 100;
/** תקרה להרצה אחת: 5,000 תמונות. היום יש בדלי בודדות; מעבר לתקרה צריך סמן בין הרצות. */
const MAX_PAGES = 50;
/** תמונה שעלתה בדקות האחרונות אינה נמחקת: בין בדיקת המסד למחיקה הבעלים יכול/ה לפרסם מחדש ולהעלות
 *  תמונה חדשה באותו שם, והמחיקה (לפי שם בלבד) הייתה לוקחת אותה. ההרצה הבאה תבדוק אותה שוב. */
const FRESH_MS = 10 * 60 * 1000;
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
    const now = Date.now();
    const stale = files.filter((f) => {
      const touched = Date.parse(String(f.updated_at ?? f.created_at ?? ""));
      // בלי תאריך אי אפשר לדעת שהתמונה ישנה, ולכן היא נשארת
      if (!(now - touched > FRESH_MS)) return false;
      const id = NAME_RE.exec(f.name)?.[1];
      return !id || !live.has(id);
    }).map((f) => f.name);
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
