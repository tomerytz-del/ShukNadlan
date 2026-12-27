-- תמונות שהסוכן/ת מעלה ב-+ באמצע שיחה קולית (docs/gabriela-live-crm-plan.md).
-- לא ב-whatsapp_conversations.pending_images: תמונות שמחכות בוואטסאפ שייכות לנכס אחר.
-- הסכם בלעדיות אינו כאן: הוא ב-agreement_uploads (staged), בדלי הפרטי.
create table if not exists public.gabriela_live_files (
  id         bigint generated always as identity primary key,
  call_id    uuid not null references public.gabriela_live_calls(id) on delete cascade,
  agent_id   uuid not null references public.agency_members(id) on delete cascade,
  path       text not null unique,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists gabriela_live_files_call_idx on public.gabriela_live_files (call_id) where used_at is null;
create index if not exists gabriela_live_files_stale_idx on public.gabriela_live_files (created_at) where used_at is null;
comment on table public.gabriela_live_files is
  'תמונות מהשיחה החיה, נתיב ב-property-images. used_at = צורפו לנכס (או שנאמר שאינן שייכות). מה שלא נלקח נמחק מהדלי אחרי יום (agreement-staged-cleanup).';

alter table public.gabriela_live_files enable row level security;
revoke all on public.gabriela_live_files from public, anon, authenticated;
grant select, insert, update, delete on public.gabriela_live_files to service_role;

-- אותה פעולה נשאלה שוב אחרי שהשאלה כבר נשמעה פעם אחת עד הסוף: "כן" שקוטע את השאלה השנייה הוא אישור.
alter table public.gabriela_live_actions add column if not exists heard boolean not null default false;

-- אותה משימה יומית שמנקה הסכמים שלא צורפו (20280128090000), עכשיו גם כשיש רק תמונות ישנות.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - אין תזמון';
    return;
  end if;
  perform cron.unschedule('agreement-staged-cleanup')
    where exists (select 1 from cron.job where jobname = 'agreement-staged-cleanup');
  perform cron.schedule('agreement-staged-cleanup', '17 3 * * *', $cron$
    select net.http_post(
      url := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/agreement-staged-cleanup',
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
    where exists (select 1 from public.agreement_uploads
                   where status = 'staged' and created_at < now() - interval '1 day')
       or exists (select 1 from public.gabriela_live_files
                   where used_at is null and created_at < now() - interval '1 day');
  $cron$);
end $$;
