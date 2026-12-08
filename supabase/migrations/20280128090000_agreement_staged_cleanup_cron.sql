-- ניקוי יומי של קבצי הסכם בלעדיות שהגיעו בוואטסאפ ולא צורפו לנכס (agreement-staged-cleanup).
-- הקריאה יוצאת רק כשיש שורה staged ישנה מיום, כדי שלא יהיו הרצות ריקות.
do $$
declare
  v_url text := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/agreement-staged-cleanup';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - יש לתזמן את agreement-staged-cleanup בדרך אחרת';
    return;
  end if;

  perform cron.unschedule('agreement-staged-cleanup')
    where exists (select 1 from cron.job where jobname = 'agreement-staged-cleanup');

  perform cron.schedule('agreement-staged-cleanup', '17 3 * * *', format($cron$
    select net.http_post(
      url := %L,
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
    where exists (select 1 from public.agreement_uploads
                   where status = 'staged' and created_at < now() - interval '1 day');
  $cron$, v_url));
end;
$$;
