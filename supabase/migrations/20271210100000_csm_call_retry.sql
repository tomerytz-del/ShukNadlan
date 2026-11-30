-- ===========================================================================
-- יומן השיחות: תזכורת לחזור לשיחה שלא נענתה, ועד שלושה ניסיונות
--
-- החלטת תומר (30.11.2026): כל שיחה נכנסת שלא נענתה מקבלת תזכורת אוטומטית
-- שאפשר להזיז או לבטל; ניסיון חוזר שלא נענה קובע תזכורת חדשה, עד 3 ניסיונות.
--
-- מה בקובץ:
--   1. ‏csm_calls: retry_at (מתי להזכיר), retry_attempts (כמה ניסיונות חזרה
--      נכשלו), retry_notified_at (מתי נשלחה התזכורת האחרונה), retry_off
--      (היא ביטלה - לא לקבוע מחדש).
--   2. ‏_csm_next_retry: המועד הבא - שעה מעכשיו אם זה בתוך יום העבודה שלה
--      (work_days, ומחוץ לשעות השקט), אחרת שעה אחרי סוף שעות השקט ביום העבודה הבא.
--   3. טריגר csm_calls_retry:
--      - נכנסת שקיבלה תוצאה של "לא נענתה" (לא נענתה / תפוס / נכשלה / תא קולי) -
--        התזכורת הראשונה.
--      - יוצאת לאותו/ה סוכן/ת או ליד: נענתה - השיחות שחיכו לחזרה מסומנות
--        "חזרת" מעצמן; לא נענתה - ניסיון נוסף ותזכורת חדשה, ואחרי 3 - בלי תזכורת.
--   4. ‏csm_callback_run (pg_cron, כל דקה): נכנסת שנשארה abandoned (ניתוק בזמן
--      ההודעה, ואין אחריה שום אירוע) מקבלת תזכורת אחרי 3 דקות; ותזכורת שהגיע
--      זמנה נכתבת כהתראה call_ready (באותו סוג, ולכן אותו מתג בהגדרות).
--
-- ‏'abandoned' אינו בטריגר: כך נפתחת כל שיחה נכנסת עוד לפני ההודעה, ורק מי
-- שנשאר/ה בו אחרי כמה דקות באמת ניתק/ה. המיגרציה אידמפוטנטית. docs/csm-adoption.md
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. העמודות
-- ---------------------------------------------------------------------------
alter table public.csm_calls add column if not exists retry_at timestamptz;
alter table public.csm_calls add column if not exists retry_attempts smallint not null default 0;
alter table public.csm_calls add column if not exists retry_notified_at timestamptz;
alter table public.csm_calls add column if not exists retry_off boolean not null default false;

create index if not exists csm_calls_retry_due_idx
  on public.csm_calls (retry_at) where retry_at is not null and returned_at is null;

comment on column public.csm_calls.retry_at is
  'מתי להזכיר לחזור לשיחה נכנסת שלא נענתה. null = אין תזכורת (חזרה, ביטלה, או אחרי 3 ניסיונות)';
comment on column public.csm_calls.retry_attempts is
  'כמה ניסיונות חזרה (שיחה יוצאת לאותו/ה סוכן/ת או ליד) לא נענו. ב-3 התזכורות נעצרות';

-- ---------------------------------------------------------------------------
-- 2. המועד הבא לתזכורת
-- ---------------------------------------------------------------------------
create or replace function public._csm_next_retry(p_staff uuid, p_from timestamptz)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s       record;
  v_at    timestamptz := p_from + interval '1 hour';
  v_local timestamp;
  v_day   date;
  i       int;
begin
  select work_days, quiet_from, quiet_to into s from public.csm_staff where id = p_staff;
  if not found then
    return v_at;
  end if;
  v_local := v_at at time zone 'Asia/Jerusalem';
  -- בתוך יום עבודה ומחוץ לשעות השקט (ברירת המחדל: א'-ה', 08:00-21:00)
  if extract(dow from v_local)::int = any (s.work_days)
     and v_local::time >= s.quiet_to and v_local::time < s.quiet_from then
    return v_at;
  end if;
  -- אחרת: יום העבודה הבא, שעה אחרי סוף שעות השקט (09:00 כברירת מחדל)
  v_day := v_local::date;
  if v_local::time >= s.quiet_to then
    v_day := v_day + 1;
  end if;
  for i in 0..7 loop
    if extract(dow from v_day + i)::int = any (s.work_days) then
      return ((v_day + i) + s.quiet_to + interval '1 hour') at time zone 'Asia/Jerusalem';
    end if;
  end loop;
  return v_at;
end;
$$;

revoke all on function public._csm_next_retry(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public._csm_next_retry(uuid, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 3. הטריגר
-- ---------------------------------------------------------------------------
create or replace function public.csm_calls_retry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missed boolean := new.call_status in ('no_answer', 'busy', 'failed', 'voicemail');
begin
  if new.source is distinct from 'phone' or new.staff_id is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.call_status is not distinct from old.call_status then
    return null;
  end if;

  -- נכנסת שלא נענתה: התזכורת הראשונה
  if new.direction = 'inbound' and v_missed and new.returned_at is null
     and new.retry_at is null and not new.retry_off and new.retry_attempts = 0 then
    update public.csm_calls set retry_at = public._csm_next_retry(new.staff_id, now()) where id = new.id;
  end if;

  -- יוצאת לאותו/ה סוכן/ת או ליד: סוגרת את הממתינות, או נספרת כניסיון שלא נענה
  if new.direction = 'outbound' and (new.agent_id is not null or new.prospect_id is not null) then
    if new.call_status = 'answered' then
      update public.csm_calls c
         set returned_at = now(), retry_at = null
       where c.direction = 'inbound' and c.returned_at is null and c.id <> new.id
         and c.call_status in ('no_answer', 'busy', 'failed', 'voicemail', 'abandoned')
         and ((new.agent_id is not null and c.agent_id = new.agent_id)
           or (new.prospect_id is not null and c.prospect_id = new.prospect_id));
    elsif v_missed then
      update public.csm_calls c
         set retry_attempts = c.retry_attempts + 1,
             retry_at = case when c.retry_attempts + 1 >= 3 or c.retry_off then null
                             else public._csm_next_retry(c.staff_id, now()) end
       where c.direction = 'inbound' and c.returned_at is null and c.id <> new.id
         and c.call_status in ('no_answer', 'busy', 'failed', 'voicemail', 'abandoned')
         and ((new.agent_id is not null and c.agent_id = new.agent_id)
           or (new.prospect_id is not null and c.prospect_id = new.prospect_id));
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.csm_calls_retry() from public, anon, authenticated;

-- ‏UPDATE OF call_status: העדכונים שהטריגר עצמו עושה לא נוגעים ב-call_status, ולכן לא חוזרים אליו
drop trigger if exists csm_calls_retry on public.csm_calls;
create trigger csm_calls_retry
  after insert or update of call_status on public.csm_calls
  for each row execute function public.csm_calls_retry();

-- ---------------------------------------------------------------------------
-- 4. ההרצה: abandoned שנשאר, ותזכורות שהגיע זמנן
-- ---------------------------------------------------------------------------
create or replace function public.csm_callback_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n   int := 0;
  r     record;
  v_who text;
begin
  if not exists (select 1 from public.csm_staff where active) then
    return 0;
  end if;

  -- ניתוק בזמן ההודעה: אין אחריו אירוע, ולכן התזכורת נקבעת כאן אחרי 3 דקות.
  -- רק מהיומיים האחרונים, כדי שהרצה ראשונה לא תזכיר שיחות ישנות.
  update public.csm_calls c
     set retry_at = public._csm_next_retry(c.staff_id, now())
   where c.source = 'phone' and c.direction = 'inbound' and c.call_status = 'abandoned'
     and c.staff_id is not null and c.returned_at is null and c.retry_at is null
     and not c.retry_off and c.retry_attempts = 0
     and c.created_at < now() - interval '3 minutes'
     and c.created_at > now() - interval '2 days';

  for r in
    select c.id, c.staff_id, c.agent_id, c.from_number, c.created_at, c.retry_at, c.retry_attempts,
           m.display_name as agent_name, p.name as prospect_name, p.phone_e164 as prospect_phone
      from public.csm_calls c
      join public.csm_staff s on s.id = c.staff_id and s.active
      left join public.agency_members m on m.id = c.agent_id
      left join public.csm_prospects p on p.id = c.prospect_id
     where c.retry_at is not null and c.retry_at <= now() and c.returned_at is null and not c.retry_off
       and (c.retry_notified_at is null or c.retry_notified_at < c.retry_at)
     order by c.retry_at
     limit 50
  loop
    v_who := coalesce(nullif(r.agent_name, ''), nullif(r.prospect_name, ''),
      '0' || substr(regexp_replace(coalesce(r.prospect_phone, r.from_number, ''), '\D', '', 'g'), 4));
    perform public._csm_notify(
      r.staff_id, 'call_ready',
      'לחזור ל' || coalesce(nullif(v_who, '0'), 'מספר חסוי'),
      'שיחה שלא נענתה מ-' || to_char(r.created_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI')
        || case when r.retry_attempts > 0 then '. ניסיון ' || (r.retry_attempts + 1) || ' מתוך 3' else '' end
        || '. אפשר לחייג חזרה מיומן השיחות.',
      r.agent_id, r.id, null,
      'retry:' || r.id || ':' || extract(epoch from r.retry_at)::bigint);
    update public.csm_calls set retry_notified_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.csm_callback_run() from public, anon, authenticated;
grant execute on function public.csm_callback_run() to service_role;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - תזכורות החזרה של צוות ההטמעה לא תוזמנו';
    return;
  end if;
  perform cron.unschedule('csm-callbacks')
    where exists (select 1 from cron.job where jobname = 'csm-callbacks');
  -- ההתראה נכתבת כאן; הוואטסאפ יוצא בהרצה הבאה של csm-notify (כל דקה), כמו כל התראה אחרת
  perform cron.schedule('csm-callbacks', '* * * * *', 'select public.csm_callback_run();');
end $$;
