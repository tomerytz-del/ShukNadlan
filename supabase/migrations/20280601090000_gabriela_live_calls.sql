-- שיחה קולית חיה עם גבריאלה מה-CRM (docs/gabriela-live-crm-plan.md).
--
-- 1. gabriela_live_calls - שיחה אחת. token_hash הוא מה שמזהה את הסוכן/ת כש-ElevenLabs
--    קוראת ל-gabriela-live-llm: הטוקן עצמו אצל הדפדפן בלבד, ותקף לשיחה אחת.
--    recap - שלושת חילופי הדברים האחרונים, רק עד סוף השיחה: אז הם עוברים להיסטוריה
--    של גבריאלה בוואטסאפ ונמחקים מכאן.
-- 2. gabriela_live_items - מה שגבריאלה מציגה במסך בזמן השיחה (נכס, לקוח/ה, יומן).
-- 3. gabriela_live_start / _end - התקרות והספירה **במסד**, בנעילה: שתי לשוניות שנפתחות
--    יחד לא מקבלות פעמיים את אותן דקות. שיחה חדשה סוגרת את הקודמת של אותו/ה סוכן/ת.
-- 4. שיחה שלא נסגרה (הדפדפן נסגר) נספרת עד דקה אחרי התור האחרון: ElevenLabs מנתקת
--    לבד אחרי 30 שניות של שקט.
-- 5. gabriela_live_sweep כל חמש דקות: סוגר שיחה כזו (ואז הסיכום עובר לוואטסאפ ונמחק),
--    ומוחק כרטיסים אחרי 30 יום, כי יש בהם שמות לקוחות.
-- 6. ארבע תקרות (החלטת תומר, 22.12.2026) וטיוטה ל"מה חדש".
--
-- אידמפוטנטית.

create table if not exists public.gabriela_live_calls (
  id              uuid primary key default gen_random_uuid(),
  agent_id        uuid not null references public.agency_members(id) on delete cascade,
  token_hash      text not null unique,
  conversation_id text,
  started_at      timestamptz not null default now(),
  last_turn_at    timestamptz,
  ended_at        timestamptz,
  limit_seconds   int not null check (limit_seconds > 0),
  seconds         int,
  end_reason      text,
  recap           jsonb
);
create index if not exists gabriela_live_calls_agent_idx on public.gabriela_live_calls (agent_id, started_at desc);
create index if not exists gabriela_live_calls_started_idx on public.gabriela_live_calls (started_at);

create table if not exists public.gabriela_live_items (
  id         uuid primary key default gen_random_uuid(),
  call_id    uuid not null references public.gabriela_live_calls(id) on delete cascade,
  title      text not null,
  label      text not null,
  url        text not null,
  created_at timestamptz not null default now(),
  -- ElevenLabs מתחילה לפעמים תור פעמיים, ואותו כרטיס היה מופיע כפול
  unique (call_id, url)
);

alter table public.gabriela_live_calls enable row level security;
alter table public.gabriela_live_items enable row level security;
revoke all on public.gabriela_live_calls from public, anon, authenticated;
revoke all on public.gabriela_live_items from public, anon, authenticated;
grant select, insert, update, delete on public.gabriela_live_calls to service_role;
grant select, insert, update, delete on public.gabriela_live_items to service_role;

comment on table public.gabriela_live_calls is
  'שיחות קוליות חיות עם גבריאלה מה-CRM. נכתב מ-gabriela-live-session ומ-gabriela-live-llm בלבד.';
comment on table public.gabriela_live_items is
  'מה שגבריאלה הציגה במסך בזמן שיחה חיה. נקרא דרך gabriela-live-session.';

insert into public.pricing_config (key, value, description) values
  ('gabriela_live_daily_minutes_mid', 10, 'שיחה חיה עם גבריאלה: דקות ביום לסוכן/ת ב-PROFESSIONAL (שעון ישראל). gabriela_live_start'),
  ('gabriela_live_daily_minutes_premium', 15, 'שיחה חיה עם גבריאלה: דקות ביום לסוכן/ת ב-Elite (שעון ישראל). gabriela_live_start'),
  ('gabriela_live_call_minutes', 10, 'שיחה חיה עם גבריאלה: אורך שיחה אחת בדקות. גם max_duration_seconds של הסוכן ב-ElevenLabs'),
  ('gabriela_live_daily_global_minutes', 200, 'שיחה חיה עם גבריאלה: דקות ביום לכל הפלטפורמה. מעליה הכפתור נחסם עד חצות, והתראה אחת למנהלי הפלטפורמה')
on conflict (key) do update set description = excluded.description;

alter table public.gabriela_turn_timings drop constraint if exists gabriela_turn_timings_kind_chk;
alter table public.gabriela_turn_timings add constraint gabriela_turn_timings_kind_chk
  check (kind in ('text', 'voice', 'audio_file', 'image', 'document', 'button', 'email', 'live', 'other'));

create or replace function public.gabriela_live_call_seconds(c public.gabriela_live_calls)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce(c.seconds, least(c.limit_seconds, greatest(0, extract(epoch from
    least(now(), coalesce(c.last_turn_at, c.started_at) + interval '60 seconds') - c.started_at)::int)));
$$;

-- כמה נשאר היום: לסוכן/ת ולפלטפורמה. בלי המסלול המתאים 0.
create or replace function public.gabriela_live_quota(p_agent_id uuid)
returns table (agent_left int, global_left int, call_limit int)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (
    select c.agent_id, public.gabriela_live_call_seconds(c) as s,
           -- לתקרת הפלטפורמה שיחה פתוחה תופסת את כל הדקות שלה, אחרת עשרים שיחות
           -- שנפתחות יחד רואות כולן את אותה יתרה
           case when c.ended_at is null then c.limit_seconds else public.gabriela_live_call_seconds(c) end as reserved
      from public.gabriela_live_calls c
     where c.started_at >= (date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem')
  ), cfg as (
    select key, value from public.pricing_config where key like 'gabriela\_live\_%'
  )
  select greatest(0, coalesce((
           select cfg.value from cfg join public.agency_members m on m.id = p_agent_id
            where m.active and m.billing_status = 'active'
              and cfg.key = 'gabriela_live_daily_minutes_' || m.tier), 0)::int * 60
           - coalesce((select sum(s) from today where agent_id = p_agent_id), 0)::int),
         greatest(0, coalesce((select value from cfg where key = 'gabriela_live_daily_global_minutes'), 0)::int * 60
           - coalesce((select sum(reserved) from today), 0)::int),
         coalesce((select value from cfg where key = 'gabriela_live_call_minutes'), 10)::int * 60;
$$;

create or replace function public.gabriela_live_end(p_agent_id uuid, p_call_id uuid, p_reason text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.gabriela_live_calls;
  v_seconds int;
begin
  select * into v from public.gabriela_live_calls
   where id = p_call_id and agent_id = p_agent_id for update;
  if not found then return null; end if;
  if v.ended_at is not null then return v.seconds; end if;

  -- superseded / idle: שיחה שנשארה פתוחה, ולכן לפי התור האחרון. connect_failed: לא התחילה.
  v_seconds := case
    when p_reason = 'connect_failed' and v.last_turn_at is null then 0
    when p_reason in ('superseded', 'idle') then public.gabriela_live_call_seconds(v)
    else least(v.limit_seconds, greatest(0, extract(epoch from now() - v.started_at)::int)) end;

  update public.gabriela_live_calls
     set ended_at = now(), end_reason = left(p_reason, 40), recap = null, seconds = v_seconds
   where id = v.id;
  if jsonb_typeof(v.recap) = 'array' and jsonb_array_length(v.recap) > 0 then
    perform public.whatsapp_history_append(p_agent_id, v.recap);
  end if;
  return v_seconds;
end;
$$;

create or replace function public.gabriela_live_start(p_agent_id uuid, p_token_hash text)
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
begin
  perform pg_advisory_xact_lock(hashtext('gabriela_live_start'));
  for v_open in select id from public.gabriela_live_calls where agent_id = p_agent_id and ended_at is null loop
    perform public.gabriela_live_end(p_agent_id, v_open, 'superseded');
  end loop;

  select * into q from public.gabriela_live_quota(p_agent_id);
  -- פחות מחצי דקה אינו שיחה
  if q.agent_left < 30 then return jsonb_build_object('error', 'live_day_cap'); end if;
  if q.global_left < 30 then return jsonb_build_object('error', 'live_global_cap'); end if;

  v_limit := least(q.agent_left, q.global_left, q.call_limit);
  insert into public.gabriela_live_calls (agent_id, token_hash, limit_seconds)
  values (p_agent_id, p_token_hash, v_limit) returning id into v_id;
  return jsonb_build_object('call_id', v_id, 'limit_seconds', v_limit);
end;
$$;

create or replace function public.gabriela_live_sweep()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  -- 3 דקות: שתיקה מנתקת אחרי 30 שניות, ותור נקטע אחרי פחות מדקה
  for r in select id, agent_id from public.gabriela_live_calls
            where ended_at is null and coalesce(last_turn_at, started_at) < now() - interval '3 minutes' loop
    perform public.gabriela_live_end(r.agent_id, r.id, 'idle');
  end loop;
  delete from public.gabriela_live_items where created_at < now() - interval '30 days';
end;
$$;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.unschedule('gabriela-live-sweep') where exists (select 1 from cron.job where jobname = 'gabriela-live-sweep');
  perform cron.schedule('gabriela-live-sweep', '*/5 * * * *', 'select public.gabriela_live_sweep()');
end;
$$;

revoke all on function public.gabriela_live_sweep() from public, anon, authenticated;
grant execute on function public.gabriela_live_sweep() to service_role;
revoke all on function public.gabriela_live_call_seconds(public.gabriela_live_calls) from public, anon, authenticated;
revoke all on function public.gabriela_live_quota(uuid) from public, anon, authenticated;
revoke all on function public.gabriela_live_end(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.gabriela_live_start(uuid, text) from public, anon, authenticated;
grant execute on function public.gabriela_live_call_seconds(public.gabriela_live_calls) to service_role;
grant execute on function public.gabriela_live_quota(uuid) to service_role;
grant execute on function public.gabriela_live_end(uuid, uuid, text) to service_role;
grant execute on function public.gabriela_live_start(uuid, text) to service_role;

select public.crm_update_propose(
  'gabriela-live-call',
  'מדברים עם גבריאלה בשיחה קולית',
  E'כפתור חדש ב-CRM, "דברו עם גבריאלה": לוחצים, מדברים, והיא עונה בקול. בלי להקליד ובלי לעבור לוואטסאפ.\n\n• שואלים על לקוחות, נכסים, לידים, התאמות, עסקאות ויומן, ואפשר לקטוע אותה באמצע\n• מה שהיא מוצאת מופיע גם במסך, והשיחה ממשיכה כשעוברים בין מסכים\n• בשיחה היא בודקת ומחפשת. הוספה ועדכון ממשיכים בוואטסאפ, ומי שכבר מתכתב/ת איתה שם - היא זוכרת על מה דיברתם\n• ב-PROFESSIONAL עד 10 דקות ביום, ב-Elite עד 15',
  'all',
  null);
