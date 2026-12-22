-- הסריקה של הסוכן התפעולי בזמן: pg_cron מפעיל את ops_agent.yml דרך ops-scan-dispatch.
--
-- ה-schedule של GitHub Actions אינו אמין: מ-1.12.2026 רצו 39 מתוך כ-84 סריקות
-- מתוכננות, עם 13 פערים של 16 עד 29 שעות. מרכז הפיקוד מתריע על יממה בלי סריקה
-- (20280520090000), ולכן פער כזה נראה כתקלה. ‏pg_cron רץ בזמן.
--
-- הקריאה יוצאת רק כשלא הסתיימה סריקה בארבע השעות האחרונות: כש-GitHub כן הריץ
-- (‏:10 בכל שש שעות, וסריקה לוקחת דקות), ה-job ב-:40 מוותר. ‏ops_scans נכתבת
-- בסוף הסריקה בלבד (ops_agent/store.py), ולכן finished_at הוא הסימן הנכון.
-- סריקה כפולה אינה מזיקה: ה-concurrency של ה-workflow מעמיד אותה בתור.
-- docs/ops-agent.md.
do $$
declare
  v_url text := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/ops-scan-dispatch';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - יש לתזמן את ops-scan-dispatch בדרך אחרת';
    return;
  end if;

  perform cron.unschedule('ops-scan-dispatch')
    where exists (select 1 from cron.job where jobname = 'ops-scan-dispatch');

  perform cron.schedule('ops-scan-dispatch', '40 */6 * * *', format($cron$
    select net.http_post(
      url := %L,
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
    where not exists (select 1 from public.ops_scans
                       where finished_at > now() - interval '4 hours');
  $cron$, v_url));
end;
$$;
