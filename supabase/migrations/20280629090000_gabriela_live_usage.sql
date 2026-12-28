-- מדידת העומס של השיחות החיות עם גבריאלה (תומר, 28.12.2026): האם 50 הדקות ביום ו-5 השיחות במקביל מספיקות.
-- השיחות עצמן כבר נרשמות. חסר היה מי שניסה ונחסם, וכמה שיחות היו יחד. docs/gabriela-live-crm-plan.md, סעיף 6
create table if not exists public.gabriela_live_refusals (
  id         bigint generated always as identity primary key,
  agent_id   uuid not null references public.agency_members(id) on delete cascade,
  reason     text not null check (reason in ('live_day_cap', 'live_global_cap')),
  created_at timestamptz not null default now()
);
create index if not exists gabriela_live_refusals_created_idx on public.gabriela_live_refusals (created_at);
create index if not exists gabriela_live_refusals_agent_idx on public.gabriela_live_refusals (agent_id);
alter table public.gabriela_live_refusals enable row level security;
revoke all on table public.gabriela_live_refusals from public, anon, authenticated;
grant select, insert on table public.gabriela_live_refusals to service_role;
comment on table public.gabriela_live_refusals is
  'ניסיון לפתוח שיחה חיה שנחסם בתקרת הדקות: live_day_cap - של הסוכן/ת, live_global_cap - של הפלטפורמה. נכתב מ-gabriela-live-session.';

-- 14 ימים, שעון ישראל. peak - הכי הרבה שיחות פתוחות ברגע אחד: +1 בכל התחלה, -1 בכל סוף
create or replace function public.gabriela_live_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cap  numeric := (select value from public.pricing_config where key = 'gabriela_live_daily_global_minutes');
  v_from date := (now() at time zone 'Asia/Jerusalem')::date - 13;
begin
  if not coalesce(public.current_is_platform_admin(), false) then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;
  return (
    with calls as (
      select c.agent_id, (c.started_at at time zone 'Asia/Jerusalem')::date as day, c.started_at, s.secs,
             c.started_at + make_interval(secs => s.secs) as until, c.end_reason
        from public.gabriela_live_calls c
       cross join lateral (select public.gabriela_live_call_seconds(c) as secs) s
       where c.started_at >= (v_from::timestamp at time zone 'Asia/Jerusalem')
    ), peaks as (
      select day, max(n) as peak
        from (select day, k, sum(k) over (order by at, k) as n
                from (select day, started_at as at, 1 as k from calls where secs > 0
                      union all select day, until, -1 from calls where secs > 0) edges) running
       where k = 1 group by day
    ), by_day as (
      select day, count(*) filter (where secs > 0) as calls, count(distinct agent_id) filter (where secs > 0) as agents,
             round(sum(secs) / 60.0, 1) as minutes, count(*) filter (where end_reason = 'connect_failed') as failed
        from calls group by day
    ), refused as (
      select (created_at at time zone 'Asia/Jerusalem')::date as day,
             count(distinct agent_id) filter (where reason = 'live_global_cap' and spent) as blocked_all,
             count(distinct agent_id) filter (where reason = 'live_global_cap' and not spent) as blocked_busy,
             count(distinct agent_id) filter (where reason = 'live_day_cap') as blocked_own
        from (
          -- שיחה פתוחה תופסת מראש את כל הדקות שלה (gabriela_live_quota), ולכן התקרה חוסמת גם כשרוב הדקות פנויות
          -- וכמה שיחות פתוחות יחד. spent: הדקות שבאמת דוברו עד רגע החסימה מילאו את התקרה
          select r.agent_id, r.reason, r.created_at, v_cap * 60 - coalesce((
                   select sum(least(c.secs, extract(epoch from r.created_at - c.started_at))) from calls c
                    where c.day = (r.created_at at time zone 'Asia/Jerusalem')::date and c.started_at < r.created_at), 0) < 30 as spent
            from public.gabriela_live_refusals r
           where r.created_at >= (v_from::timestamp at time zone 'Asia/Jerusalem')) x
       group by 1
    )
    select jsonb_build_object(
      'cap_minutes', v_cap,
      'days', coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day, 'calls', coalesce(b.calls, 0), 'agents', coalesce(b.agents, 0), 'minutes', coalesce(b.minutes, 0),
        'peak', coalesce(p.peak, 0), 'failed', coalesce(b.failed, 0),
        'blocked_all', coalesce(r.blocked_all, 0), 'blocked_busy', coalesce(r.blocked_busy, 0), 'blocked_own', coalesce(r.blocked_own, 0)) order by d.day desc), '[]'::jsonb))
      from (select day from by_day union select day from refused) d
      left join by_day b using (day) left join peaks p using (day) left join refused r using (day));
end;
$$;
comment on function public.gabriela_live_usage() is
  'שימוש יומי בשיחות החיות עם גבריאלה מול התקרה: דקות, שיחות, שיא במקביל, חסומים וכישלונות חיבור. מנהל/ת פלטפורמה בלבד (42501).';
revoke all on function public.gabriela_live_usage() from public, anon, authenticated;
grant execute on function public.gabriela_live_usage() to authenticated;
