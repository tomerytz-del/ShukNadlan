-- שיחה חיה עם גבריאלה, אחרי הבדיקה של 24.12.2026 (docs/gabriela-live-crm-plan.md).
--
-- 1. heard_at - המשפט הראשון שנשמע. שיחה שלא נשמע בה דבר אינה יורדת מהדקות של הסוכן/ת. עד חמש ביום,
--    כי ElevenLabs גובה גם עליהן. בתקרה של הפלטפורמה כולן נספרות.
-- 2. context - שיחה שנותקה (שיחת טלפון, אפליקציה אחרת) נשמרת חצי שעה כדי שאפשר יהיה להמשיך ממנה:
--    המשפטים האחרונים ומה שחיכה ל"כן". gabriela_live_start עם p_resume מעביר אותה ואת הכרטיסים לשיחה החדשה.
-- 3. הזמן שאחרי ניתוק אינו נספר: עד 30 שניות אחרי התור האחרון (אז ElevenLabs מנתקת על שקט).
--
-- אידמפוטנטית.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'gabriela_live_calls' and column_name = 'heard_at') then
    alter table public.gabriela_live_calls add column heard_at timestamptz;
    -- שיחות שכבר היו נשארות בספירה
    update public.gabriela_live_calls set heard_at = last_turn_at where last_turn_at is not null;
  end if;
end;
$$;
alter table public.gabriela_live_calls add column if not exists context jsonb;
comment on column public.gabriela_live_calls.heard_at is 'המשפט הראשון שנשמע מהסוכן/ת. null = לא נשמע דבר, והשיחה אינה יורדת מהדקות שלו/ה.';
comment on column public.gabriela_live_calls.context is
  'להמשך שיחה שנותקה: המשפטים האחרונים והפעולות. יש בו פרטי לקוחות, ולכן נמחק אחרי חצי שעה (gabriela_live_sweep).';

create or replace function public.gabriela_live_quota(p_agent_id uuid)
returns table (agent_left int, global_left int, call_limit int)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (
    select c.agent_id, public.gabriela_live_call_seconds(c) as s,
           c.ended_at is not null and c.heard_at is null
             and row_number() over (partition by c.agent_id, c.ended_at is not null and c.heard_at is null order by c.started_at) <= 5 as free,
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
           - coalesce((select sum(s) from today where agent_id = p_agent_id and not free), 0)::int),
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
  v_context jsonb;
begin
  select * into v from public.gabriela_live_calls
   where id = p_call_id and agent_id = p_agent_id for update;
  if not found then return null; end if;
  if v.ended_at is not null then return v.seconds; end if;

  -- superseded / idle: שיחה שנשארה פתוחה, ולכן לפי התור האחרון. disconnected: הדף היה יכול לישון
  -- שעה ברקע עד שדיווח. connect_failed: לא התחילה.
  v_seconds := case
    when p_reason = 'connect_failed' and v.last_turn_at is null then 0
    when p_reason in ('superseded', 'idle') then public.gabriela_live_call_seconds(v)
    when p_reason = 'disconnected' then least(v.limit_seconds, greatest(0, extract(epoch from
      least(now(), coalesce(v.last_turn_at, v.started_at) + interval '30 seconds') - v.started_at)::int))
    else least(v.limit_seconds, greatest(0, extract(epoch from now() - v.started_at)::int)) end;

  -- רק ניתוק שלא ביקשו. עוד לא קרה דבר בשיחה הזו? אז ממשיכים ממה שהיא עצמה המשיכה
  if p_reason in ('disconnected', 'superseded', 'idle') then
    v_context := case
      when v.recap is null and not exists (select 1 from public.gabriela_live_actions where call_id = v.id) then v.context else jsonb_build_object(
      -- נותקה פעמיים: גם מה שנאמר לפני הניתוק הראשון, ומה שכבר בוצע בו
      'messages', (select coalesce(jsonb_agg(m.value order by m.ordinality), '[]'::jsonb)
                     from (select * from jsonb_array_elements(coalesce(v.context->'messages', '[]'::jsonb) || coalesce(v.recap, '[]'::jsonb))
                             with ordinality order by ordinality desc limit 8) m),
      'actions', coalesce((select jsonb_agg(o.value order by o.ordinality)
                             from jsonb_array_elements(v.context->'actions') with ordinality o
                            where o.value->>'status' <> 'pending'), '[]'::jsonb) || coalesce((
        select jsonb_agg(jsonb_build_object('tool', a.tool, 'input', a.input, 'status', a.status,
                 'result', (select jsonb_object_agg(e.key, e.value) from jsonb_each(a.result) e
                             where e.key in ('ok', 'error', 'property_id', 'client_id', 'agreement_id', 'title', 'full_name', 'item'))) order by a.id)
          from (select * from public.gabriela_live_actions where call_id = v.id order by id desc limit 8) a), '[]'::jsonb)) end;
  end if;

  update public.gabriela_live_calls
     set ended_at = now(), end_reason = left(p_reason, 40), recap = null, context = v_context, seconds = v_seconds
   where id = v.id;
  if jsonb_typeof(v.recap) = 'array' and jsonb_array_length(v.recap) > 0 then
    perform public.whatsapp_history_append(p_agent_id, v.recap);
  end if;
  return v_seconds;
end;
$$;

-- פרמטר חדש הוא פונקציה חדשה: בלי למחוק את הישנה, קריאה עם שני פרמטרים הייתה דו-משמעית
drop function if exists public.gabriela_live_start(uuid, text);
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
begin
  perform pg_advisory_xact_lock(hashtext('gabriela_live_start'));
  for v_open in select id from public.gabriela_live_calls where agent_id = p_agent_id and ended_at is null loop
    perform public.gabriela_live_end(p_agent_id, v_open, 'superseded');
  end loop;

  select * into q from public.gabriela_live_quota(p_agent_id);
  -- פחות מחצי דקה אינו שיחה
  if q.agent_left < 30 then return jsonb_build_object('error', 'live_day_cap'); end if;
  if q.global_left < 30 then return jsonb_build_object('error', 'live_global_cap'); end if;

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
  update public.gabriela_live_calls set context = null
   where context is not null and ended_at < now() - interval '30 minutes';
  delete from public.gabriela_live_items where created_at < now() - interval '30 days';
end;
$$;

revoke all on function public.gabriela_live_quota(uuid) from public, anon, authenticated;
revoke all on function public.gabriela_live_end(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.gabriela_live_start(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.gabriela_live_sweep() from public, anon, authenticated;
grant execute on function public.gabriela_live_quota(uuid) to service_role;
grant execute on function public.gabriela_live_end(uuid, uuid, text) to service_role;
grant execute on function public.gabriela_live_start(uuid, text, uuid) to service_role;
grant execute on function public.gabriela_live_sweep() to service_role;
