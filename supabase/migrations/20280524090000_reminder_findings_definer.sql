-- תיקון דחוף ל-20280521090000_onboarding_daily_nudge.sql.
--
-- המיגרציה ההיא העתיקה את גוף agent_reminder_findings כלשונו (md5 נבדק), אבל
-- ה-SECURITY DEFINER שלה לא יושב בגוף: הוא נוסף ב-20280227090000 בשורת
-- alter function נפרדת, והעותק החזיר את ה-security invoker שבגוף. הפונקציה
-- קוראת מ-unpublished_reminder_snooze ומ-unpublished_nudge_log, שאין עליהן
-- select ל-authenticated (RLS בלי מדיניות), ולכן "תזכורות וטיפים" ב-CRM נפל
-- ב-permission denied לכל סוכן/ת מחובר/ת. בדיקת היעד בתחילת הפונקציה
-- (הסוכן/ת עצמו/ה, service_role, מנהל/ת פלטפורמה) נשארת כמו שהיא.
--
-- הלקח: כשמעתיקים פונקציה, בודקים גם את prosecdef ו-proconfig ולא רק את
-- md5 של הגוף (docs/supabase-migrations.md).

alter function public.agent_reminder_findings(uuid) security definer;
alter function public.agent_reminder_findings(uuid) set search_path = '';

revoke all on function public.agent_reminder_findings(uuid) from public, anon;
grant execute on function public.agent_reminder_findings(uuid) to authenticated, service_role;
