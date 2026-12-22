// ============================================================================
// ops-scan-dispatch - מפעיל את הסריקה של הסוכן התפעולי (ops_agent.yml) בזמן.
//
// ה-schedule של GitHub Actions אינו אמין: מ-1.12.2026 רצו 39 מתוך כ-84 סריקות
// מתוכננות, עם 13 פערים של 16 עד 29 שעות. מאז שמרכז הפיקוד מתריע על יממה בלי
// סריקה (20280520090000), פער כזה הוא "תקלה פעילה" שאינה קיימת. pg_cron במסד
// רץ בזמן, ולכן הוא קורא לכאן כל שש שעות, וכאן מבקשים מ-GitHub הרצה ידנית
// (workflow_dispatch). ה-schedule של GitHub נשאר כגיבוי, וה-concurrency של
// ה-workflow מונע שתי סריקות חופפות.
//
// ה-cron קורא רק כשלא הסתיימה סריקה בארבע השעות האחרונות (התנאי במיגרציה
// 20280521090000), כדי לא להוסיף סריקה כשהגיבוי כבר רץ.
//
// נקראת מ-pg_cron (x-alert-cron-secret) או ידנית (service role). verify_jwt = false,
// ולכן האימות כאן: authorizeInternalCaller, fail-closed. הטוקן ל-GitHub הוא
// GH_DISPATCH_TOKEN (‏_shared/gh-dispatch.ts). docs/ops-agent.md.
// ============================================================================
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { dispatchWorkflow } from "../_shared/gh-dispatch.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  // כשל נרשם בתשובה (net._http_response). אם הוא נמשך, הסריקה לא רצה יממה,
  // ומרכז הפיקוד מתריע על זה - זו הרשת שמתחת.
  const r = await dispatchWorkflow("ops_agent.yml", {});
  if (!r.ok) {
    console.error("ops-scan-dispatch:", r.error);
    return json({ error: "dispatch_failed", detail: r.error }, 502);
  }
  return json({ ok: true });
});
