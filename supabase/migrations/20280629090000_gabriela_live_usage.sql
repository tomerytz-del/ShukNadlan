-- מדידת העומס של השיחות החיות עם גבריאלה (תומר, 28.12.2026): האם 50 הדקות ביום ו-5 השיחות במקביל מספיקות.
-- השיחות עצמן כבר נרשמות. חסר היה מי שניסה ונחסם, וכמה שיחות היו יחד. docs/gabriela-live-crm-plan.md, סעיף 6
-- גוף gabriela_live_start מ-20280610090000 (md5 הושווה לפרודקשן), ונוסף רק רישום החסימה.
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
grant select on table public.gabriela_live_refusals to service_role;
comment on table public.gabriela_live_refusals is
  'ניסיון לפתוח שיחה חיה שנחסם בתקרת הדקות: live_day_cap - של הסוכן/ת, live_global_cap - של הפלטפורמה. נכתב מ-gabriela_live_start.';

create or replace function public.gabriela_live_start(p_agent_id uuid, p_token_hash text, p_resume uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q record;
  v_open uuid;
  v_id uuid;
  v_limit int;
  v_context jsonb;
  v_refused text;
begin
  perform pg_advisory_xact_lock(hashtext('gabriela_live_start'));
  for v_open in select id from public.gabriela_live_calls where agent_id = p_agent_id and ended_at is null loop
    perform public.gabriela_live_end(p_agent_id, v_open, 'superseded');
  end loop;

  select * into q from public.gabriela_live_quota(p_agent_id);
  -- פחות מחצי דקה אינו שיחה
  if q.agent_left < 30 or q.global_left < 30 then
    v_refused := case when q.agent_left < 30 then 'live_day_cap' else 'live_global_cap' end;
    insert into public.gabriela_live_refusals (agent_id, reason) values (p_agent_id, v_refused);
    return jsonb_build_object('error', v_refused);
  end if;

  if p_resume is not null then
    select context into v_context from public.gabriela_live_calls
     where id = p_resume and agent_id = p_agent_id and ended_at > now() - interval '30 minutes';
  end if;

  v_limit := least(q.agent_left, q.global_left, q.call_limit);
  insert into public.gabriela_live_calls (agent_id, token_hash, limit_seconds, context)
  values (p_agent_id, p_token_hash, v_limit, v_context) returning id into v_id;
  if v_context is not null then
    insert into public.gabriela_live_items (call_id, title, label, url, created_at)
    select v_id, title, label, url, created_at from public.gabriela_live_items where call_id = p_resume;
  end if;
  return jsonb_build_object('call_id', v_id, 'limit_seconds', v_limit, 'resumed', v_context is not null);
end;
$$;
revoke all on function public.gabriela_live_start(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.gabriela_live_start(uuid, text, uuid) to service_role;

-- יום אחר יום, שעון ישראל. peak - הכי הרבה שיחות פתוחות ברגע אחד (נבדק בכל רגע ששיחה מתחילה)
create or replace function public.gabriela_live_usage(p_days int default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
  v_from  date := v_today - (least(greatest(coalesce(p_days, 14), 1), 90) - 1);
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
      select a.day, max((select count(*) from calls b where b.started_at <= a.started_at and b.until > a.started_at)) as peak
        from calls a group by a.day
    ), by_day as (
      select day, count(*) filter (where secs > 0) as calls, count(distinct agent_id) filter (where secs > 0) as agents,
             round(sum(secs) / 60.0, 1) as minutes, count(*) filter (where end_reason = 'connect_failed') as failed
        from calls group by day
    ), refused as (
      select (created_at at time zone 'Asia/Jerusalem')::date as day,
             count(distinct agent_id) filter (where reason = 'live_global_cap') as blocked_all,
             count(distinct agent_id) filter (where reason = 'live_day_cap') as blocked_own
        from public.gabriela_live_refusals
       where created_at >= (v_from::timestamp at time zone 'Asia/Jerusalem')
       group by 1
    )
    select jsonb_build_object(
      'cap_minutes', (select value from public.pricing_config where key = 'gabriela_live_daily_global_minutes'),
      'days', coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day, 'calls', coalesce(b.calls, 0), 'agents', coalesce(b.agents, 0), 'minutes', coalesce(b.minutes, 0),
        'peak', coalesce(p.peak, 0), 'failed', coalesce(b.failed, 0),
        'blocked_all', coalesce(r.blocked_all, 0), 'blocked_own', coalesce(r.blocked_own, 0)) order by d.day desc), '[]'::jsonb))
      from (select day from by_day union select day from refused) d
      left join by_day b using (day) left join peaks p using (day) left join refused r using (day));
end;
$$;
comment on function public.gabriela_live_usage(int) is
  'שימוש יומי בשיחות החיות עם גבריאלה מול התקרה: דקות, שיחות, שיא במקביל, חסומים וכישלונות חיבור. מנהל/ת פלטפורמה בלבד (42501).';
revoke all on function public.gabriela_live_usage(int) from public, anon, authenticated;
grant execute on function public.gabriela_live_usage(int) to authenticated;
