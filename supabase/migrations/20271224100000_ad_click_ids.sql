-- מזהי לחיצה פרסומיים (gclid, gbraid, wbraid, fbclid) ועוגיות _fbp / _fbc של מטא, ומזהה האירוע
-- (event_id) שהדפדפן יצר, לצד השורה שנוצרה: ליד, ליד משכנתא, חיפוש שמור,
-- ליד פרויקט והרשמת משרד.
--
-- למה טבלה נפרדת ולא עמודות: ל-agencies יש קריאה ציבורית, ו-leads נקראת דרך
-- leads_masked. עמודה כזו הייתה נחשפת. הטבלה כאן סגורה לגמרי: RLS בלי policy,
-- הרשאות ל-service_role בלבד, בלי view. הכתיבה רק מפונקציות ה-Edge.
--
-- השימוש: מדידת פרסום בלבד, ובעתיד העברה שרתית עם אותו event_id. ניקוי אחרי 90
-- יום (ad_click_ids_purge). אין כאן שם, טלפון, מייל או כתובת.

create table if not exists public.ad_click_ids (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null,
  row_id uuid not null,
  event_id uuid,
  gclid text,
  gbraid text,
  wbraid text,
  fbclid text,
  fbc text,
  fbp text
);

alter table public.ad_click_ids add column if not exists gbraid text;
alter table public.ad_click_ids add column if not exists wbraid text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_kind_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_kind_check
      check (kind in ('lead','mortgage_lead','saved_search','project_lead','office_signup'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_gclid_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_gclid_check
      check (gclid is null or gclid ~ '^[A-Za-z0-9_-]{10,200}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_gbraid_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_gbraid_check
      check (gbraid is null or gbraid ~ '^[A-Za-z0-9_-]{10,200}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_wbraid_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_wbraid_check
      check (wbraid is null or wbraid ~ '^[A-Za-z0-9_-]{10,200}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_fbclid_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_fbclid_check
      check (fbclid is null or fbclid ~ '^[A-Za-z0-9_-]{10,200}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_fbp_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_fbp_check
      check (fbp is null or fbp ~ '^fb\.[0-2]\.[0-9]{10,13}\.[0-9]{5,20}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_fbc_check') then
    alter table public.ad_click_ids add constraint ad_click_ids_fbc_check
      check (fbc is null or fbc ~ '^fb\.[0-2]\.[0-9]{10,13}\.[A-Za-z0-9_-]{10,200}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ad_click_ids_kind_row_key') then
    alter table public.ad_click_ids add constraint ad_click_ids_kind_row_key unique (kind, row_id);
  end if;
end $$;

create index if not exists ad_click_ids_created_at_idx on public.ad_click_ids (created_at);

alter table public.ad_click_ids enable row level security;

revoke all on public.ad_click_ids from public, anon, authenticated;
grant select, insert, update, delete on public.ad_click_ids to service_role;

comment on table public.ad_click_ids is
  'מזהי לחיצה פרסומיים ו-event_id לצד שורת ליד או הרשמה. מדידת פרסום בלבד, נמחק אחרי 90 יום. service_role בלבד, בלי policy ובלי view.';

-- ---------------------------------------------------------------------------
-- שמירה: 90 יום, לא פחות מ-30 (קריאה עם 0 לא מרוקנת את הטבלה בטעות).
-- ---------------------------------------------------------------------------
create or replace function public.ad_click_ids_purge(p_keep_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  days integer := greatest(30, least(coalesce(p_keep_days, 90), 3650));
begin
  delete from public.ad_click_ids
   where created_at < pg_catalog.now() - pg_catalog.make_interval(days => days);
  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function public.ad_click_ids_purge(integer) is
  'מוחקת מ-ad_click_ids שורות ישנות מ-90 יום (ברירת מחדל, לא פחות מ-30). רצה פעם ביום מ-pg_cron. service_role בלבד.';

revoke all on function public.ad_click_ids_purge(integer) from public, anon, authenticated;
grant execute on function public.ad_click_ids_purge(integer) to service_role;

do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - המשימה ad-click-ids-purge לא תוזמנה';
    return;
  end if;
  perform cron.unschedule('ad-click-ids-purge')
    where exists (select 1 from cron.job where jobname = 'ad-click-ids-purge');
  -- פעם ביום, 03:29 UTC, ליד link-clicks-purge (17 3) ולא על אותה דקה.
  perform cron.schedule('ad-click-ids-purge', '29 3 * * *',
                        $cron$select public.ad_click_ids_purge(90)$cron$);
end $$;
