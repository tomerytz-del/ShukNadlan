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
--      (work_days, ומחוץ לשעות השקט), אחרת תחילת יום העבודה הבא (_csm_work_morning:
--      שעה אחרי סוף שעות השקט, או 09:00 למי שאין לה שעות שקט). תזכורת אחת לאדם.
--   3. טריגר csm_calls_retry:
--      - נכנסת שקיבלה תוצאה של "לא נענתה" (לא נענתה / תפוס / נכשלה / תא קולי) -
--        התזכורת הראשונה.
--      - יוצאת לאותו/ה סוכן/ת או ליד: נענתה - השיחות שחיכו לחזרה מסומנות
--        "חזרת" מעצמן; לא נענתה - ניסיון נוסף ותזכורת חדשה, ואחרי 3 - בלי תזכורת.
--   4. ‏csm_callback_run, שנקראת מ-csm_notify_run (pg_cron ‏csm-notify, כל דקה): נכנסת
--      שנשארה abandoned (ניתוק בזמן ההודעה, ואין אחריה שום אירוע) מקבלת תזכורת
--      אחרי 3 דקות; ותזכורת שהגיע זמנה נכתבת כהתראה call_ready (אותו מתג בהגדרות).
--      ה-dedupe שלה מתחיל ב-retry:, ולפיו csm-notify.ts שולח אותה כטקסט ולא כסיכום השיחה.
--   5. ‏csm_call_retry_set: הזזה וביטול מהאזור. "יום העבודה הבא" מחושב כאן
--      (_csm_next_retry), כדי שהדפדפן לא יקבע תזכורת לשישי.
--   6. ‏csm_notify_run מוחלפת כולה (הגוף של 20271123190000) ומוסיף לה קריאה אחת.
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
-- 2. עזרים: "לא נענתה", והמועד הבא לתזכורת
-- ---------------------------------------------------------------------------
-- הרשימה המקבילה בדפדפן: csmCallMissed ב-assets/crm-csm.js. ‏abandoned נספר רק כשמבקשים
-- (p_abandoned): כל נכנסת נפתחת בו, ולכן בטריגר הוא עוד לא "לא נענתה".
create or replace function public._csm_call_missed(p_status text, p_abandoned boolean default false)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_status in ('no_answer', 'busy', 'failed', 'voicemail') or (p_abandoned and p_status = 'abandoned');
$$;

revoke all on function public._csm_call_missed(text, boolean) from public, anon, authenticated;
grant execute on function public._csm_call_missed(text, boolean) to service_role;

-- תחילת יום העבודה הראשון מ-p_day והלאה: שעה אחרי סוף שעות השקט, ו-09:00 למי שאין לה שעות שקט
create or replace function public._csm_work_morning(p_staff uuid, p_day date)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s record;
  i int;
begin
  select work_days, quiet_from, quiet_to into s from public.csm_staff where id = p_staff;
  for i in 0..7 loop
    if s.work_days is null or extract(dow from p_day + i)::smallint = any (s.work_days) then
      return ((p_day + i) + case when s.quiet_from is null or s.quiet_from = s.quiet_to then time '09:00'
                                 else s.quiet_to + interval '1 hour' end) at time zone 'Asia/Jerusalem';
    end if;
  end loop;
  return (p_day + time '09:00') at time zone 'Asia/Jerusalem';
end;
$$;

revoke all on function public._csm_work_morning(uuid, date) from public, anon, authenticated;
grant execute on function public._csm_work_morning(uuid, date) to service_role;

-- שעה מעכשיו אם זה בתוך יום העבודה שלה ומחוץ לשעות השקט, אחרת תחילת יום העבודה הבא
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
  v_local timestamp := v_at at time zone 'Asia/Jerusalem';
  v_start timestamptz;
begin
  select work_days, quiet_from, quiet_to into s from public.csm_staff where id = p_staff;
  if not found then
    return v_at;
  end if;
  -- אותה הגדרה של שעות שקט כמו בוואטסאפ (_csm_in_quiet)
  if extract(dow from v_local)::smallint = any (s.work_days)
     and not public._csm_in_quiet(s.quiet_from, s.quiet_to, v_at) then
    return v_at;
  end if;
  -- לפני תחילת היום (למשל 06:00) - היום עצמו, אם הוא יום עבודה; אחרת מחר והלאה
  v_start := public._csm_work_morning(p_staff, v_local::date);
  if v_start > v_at then
    return v_start;
  end if;
  return public._csm_work_morning(p_staff, v_local::date + 1);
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
  v_answered boolean := new.call_status = 'answered';
  v_missed   boolean := public._csm_call_missed(new.call_status);
  v_phone    text;   -- הטלפון של הצד השני, כפי שהוא נשמר ב-from_number של שיחה נכנסת (+972…)
begin
  if new.source is distinct from 'phone' or new.staff_id is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.call_status is not distinct from old.call_status then
    return null;
  end if;
  -- מספר שלא במערכת: נכנסת נושאת רק from_number, וחיוג חוזר אליו יוצר ליד (_csm_prospect_for_phone).
  -- לכן ההתאמה היא גם לפי הטלפון, ולא רק לפי סוכן/ת או ליד
  v_phone := case when new.direction = 'inbound' then nullif(new.from_number, '')
                  when new.prospect_id is not null then
                    (select '+' || p.phone_e164 from public.csm_prospects p where p.id = new.prospect_id) end;

  if new.direction = 'inbound' then
    -- נענתה (גם אחרי שהצד השני חזר בעצמו): השיחות שחיכו לחזרה מאותו/ה מתקשר/ת נסגרות
    if v_answered then
      update public.csm_calls c
         set returned_at = now(), retry_at = null
       where c.staff_id = new.staff_id and c.direction = 'inbound' and c.returned_at is null and c.id <> new.id
         and public._csm_call_missed(c.call_status, true)
         and ((new.agent_id is not null and c.agent_id = new.agent_id)
           or (new.prospect_id is not null and c.prospect_id = new.prospect_id)
           or (v_phone is not null and c.from_number = v_phone));
      if new.retry_at is not null then
        update public.csm_calls set retry_at = null where id = new.id;
      end if;
    -- לא נענתה: התזכורת הראשונה - אלא אם כבר יש תזכורת פעילה לאותו/ה מתקשר/ת (תזכורת אחת לאדם)
    elsif v_missed and new.returned_at is null and new.retry_at is null and not new.retry_off
          and new.retry_attempts = 0
          and not exists (
            select 1 from public.csm_calls c
             where c.staff_id = new.staff_id and c.direction = 'inbound' and c.id <> new.id
               and c.returned_at is null and c.retry_at is not null
               and ((new.agent_id is not null and c.agent_id = new.agent_id)
                 or (new.prospect_id is not null and c.prospect_id = new.prospect_id)
                 or (v_phone is not null and c.from_number = v_phone))) then
      update public.csm_calls set retry_at = public._csm_next_retry(new.staff_id, now()) where id = new.id;
    end if;
    return null;
  end if;

  -- יוצאת לאותו/ה סוכן/ת, ליד או מספר (שלה בלבד - staff_id): נענתה - כל מה שחיכה לחזרה מסומן "חזרת";
  -- לא נענתה - ניסיון נוסף ותזכורת חדשה עד 3, ורק לשיחות שבתהליך חזרה (תזכורת פעילה או ניסיון קודם),
  -- כדי שחיוג אחד לא יעיר שיחות ישנות שאיש לא עקב אחריהן
  if new.direction = 'outbound' and (v_answered or v_missed)
     and (new.agent_id is not null or new.prospect_id is not null or v_phone is not null) then
    update public.csm_calls c
       set returned_at    = case when v_answered then now() else c.returned_at end,
           retry_attempts = c.retry_attempts + case when v_missed then 1 else 0 end,
           retry_at       = case when v_answered or c.retry_attempts + 1 >= 3 or c.retry_off then null
                                 else public._csm_next_retry(c.staff_id, now()) end
     where c.staff_id = new.staff_id and c.direction = 'inbound' and c.returned_at is null and c.id <> new.id
       and public._csm_call_missed(c.call_status, true)
       and (v_answered or c.retry_at is not null or c.retry_attempts > 0)
       and ((new.agent_id is not null and c.agent_id = new.agent_id)
         or (new.prospect_id is not null and c.prospect_id = new.prospect_id)
         or (v_phone is not null and c.from_number = v_phone));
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
-- 4. ההרצה: abandoned שנשאר, ותזכורות שהגיע זמנן (נקראת מ-csm_notify_run)
-- ---------------------------------------------------------------------------
create or replace function public.csm_callback_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n     int := 0;
  r       record;
  v_phone text;
begin
  -- ניתוק בזמן ההודעה: אין אחריו אירוע, ולכן התזכורת נקבעת כאן אחרי 3 דקות.
  -- רק מהיומיים האחרונים, כדי שהרצה ראשונה לא תזכיר שיחות ישנות.
  update public.csm_calls c
     set retry_at = public._csm_next_retry(c.staff_id, now())
   where c.source = 'phone' and c.direction = 'inbound' and c.call_status = 'abandoned'
     and c.staff_id is not null and c.returned_at is null and c.retry_at is null
     and not c.retry_off and c.retry_attempts = 0
     and c.created_at < now() - interval '3 minutes'
     and c.created_at > now() - interval '2 days'
     -- תזכורת אחת לאדם: אם כבר יש תזכורת פעילה לאותו/ה מתקשר/ת, השיחה הזו לא מקבלת עוד אחת
     and not exists (
       select 1 from public.csm_calls o
        where o.staff_id = c.staff_id and o.direction = 'inbound' and o.id <> c.id
          and o.returned_at is null and o.retry_at is not null
          and ((c.agent_id is not null and o.agent_id = c.agent_id)
            or (c.prospect_id is not null and o.prospect_id = c.prospect_id)
            or (c.from_number is not null and o.from_number = c.from_number)));

  for r in
    select c.id, c.staff_id, c.agent_id, c.from_number, c.created_at, c.retry_at, c.retry_attempts,
           m.display_name as agent_name, p.name as prospect_name, p.phone_e164 as prospect_phone
      from public.csm_calls c
      join public.csm_staff s on s.id = c.staff_id and s.active
      left join public.agency_members m on m.id = c.agent_id
      left join public.csm_prospects p on p.id = c.prospect_id
     where c.retry_at is not null and c.retry_at <= now() and c.returned_at is null
       and (c.retry_notified_at is null or c.retry_notified_at < c.retry_at)
     order by c.retry_at
     limit 50
  loop
    -- 972… - מקומי (0…); מספר מחו"ל כמו שהוא; המספרים ש-Twilio שולחת למתקשר/ת חסוי/ה - בלי מספר
    v_phone := regexp_replace(coalesce(r.prospect_phone, r.from_number, ''), '\D', '', 'g');
    v_phone := case when v_phone in ('', '266696687', '86282452253', '8656696', '2562533') then null
                    when v_phone like '972%' then '0' || substr(v_phone, 4)
                    else '+' || v_phone end;
    perform public._csm_notify(
      r.staff_id, 'call_ready',
      'לחזור ל' || coalesce(nullif(r.agent_name, ''), nullif(r.prospect_name, ''), v_phone, 'מספר חסוי'),
      'שיחה שלא נענתה מ-' || to_char(r.created_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI')
        || case when r.retry_attempts between 1 and 2 then '. ניסיון ' || (r.retry_attempts + 1) || ' מתוך 3' else '' end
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

-- ---------------------------------------------------------------------------
-- 5. הזזה וביטול מהאזור
-- ---------------------------------------------------------------------------
-- ‏p_mode: hour (בעוד שעה), next_day (יום העבודה הבא, אחרי שעות השקט), at (p_at, בעתיד), off (ביטול)
create or replace function public.csm_call_retry_set(p_call uuid, p_mode text, p_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_at    timestamptz;
begin
  if not public.current_is_csm() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select staff_id into v_staff from public.csm_calls where id = p_call;
  if not found then
    return jsonb_build_object('error', 'call_not_found');
  end if;
  if p_mode = 'off' then
    update public.csm_calls set retry_at = null, retry_off = true where id = p_call;
    return jsonb_build_object('success', true, 'retry_at', null);
  end if;
  v_at := case p_mode
    when 'hour' then now() + interval '1 hour'
    when 'next_day' then public._csm_work_morning(v_staff, (now() at time zone 'Asia/Jerusalem')::date + 1)
    when 'at' then p_at
  end;
  if v_at is null or v_at <= now() then
    return jsonb_build_object('error', 'invalid_time');
  end if;
  update public.csm_calls set retry_at = v_at, retry_off = false where id = p_call;
  return jsonb_build_object('success', true, 'retry_at', v_at);
end;
$$;

revoke all on function public.csm_call_retry_set(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.csm_call_retry_set(uuid, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. ‏csm_notify_run: הגוף של 20271123190000, ועוד הקריאה ל-csm_callback_run (סעיף ד)
-- ---------------------------------------------------------------------------
create or replace function public.csm_notify_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n      int := 0;
  v_now    timestamptz := now();
  v_local  timestamp := now() at time zone 'Asia/Jerusalem';
  v_today  date := (now() at time zone 'Asia/Jerusalem')::date;
  e        record;
  s        record;
  r        record;
  v_lines  text;
  v_cnt    int;
  v_body   text;
begin
  -- אין צוות פעיל - אין למי להתריע. כל שלושת החלקים שלמטה עוברים דרך
  -- csm_staff where active, ולכן התוצאה זהה (0) והיציאה כאן רק חוסכת את
  -- השאילתות: ‏_csm_risk_agents לבדה עלתה כ-110ms תכנון + 110ms ריצה כל
  -- 5 דקות בחיבור קר של pg_cron, בשביל לולאה פנימית ריקה.
  if not exists (select 1 from public.csm_staff where active) then
    return 0;
  end if;

  -- ד. תזכורת לחזור לשיחה שלא נענתה (20271210100000). כאן ולא ב-job נפרד: אותו חיבור של pg_cron, וההתראה
  -- נכתבת לפני ה-net.http_post שב-csm-notify מעיר את הוואטסאפ - באותה דקה ולא בבאה.
  v_n := v_n + public.csm_callback_run();

  -- א. תזכורת לפני פגישה
  for e in
    select g.*, st.reminder_minutes as staff_reminder, m.display_name as agent_name,
           ag.name as agency_name, coalesce(m.phone, m.phone_e164) as agent_phone
      from public.csm_agenda g
      join public.csm_staff st on st.id = g.staff_id and st.active
      left join public.agency_members m on m.id = g.agent_id
      left join public.agencies ag on ag.id = m.agency_id
     where g.status = 'scheduled' and g.reminded_at is null
       and g.starts_at > v_now
       and coalesce(g.reminder_minutes, st.reminder_minutes) > 0
       and g.starts_at - make_interval(mins => coalesce(g.reminder_minutes, st.reminder_minutes)) <= v_now
     for update of g skip locked
  loop
    update public.csm_agenda set reminded_at = v_now where id = e.id;
    if public._csm_notify(
         e.staff_id, 'meeting_reminder',
         'ב-' || public._csm_hhmm(e.starts_at) || ': ' || coalesce(nullif(e.title, ''), e.agent_name, 'פגישה'),
         concat_ws(E'\n',
           case when e.agent_name is not null then 'עם ' || e.agent_name || coalesce(' (' || e.agency_name || ')', '') end,
           case when e.agent_phone is not null then 'טלפון: ' || e.agent_phone end,
           case when e.location is not null then 'איפה: ' || e.location end,
           case when e.meeting_url is not null then 'קישור: ' || e.meeting_url end,
           case when e.notes is not null then left(e.notes, 400) end),
         e.agent_id, null, e.id, 'mtg:' || e.id || ':' || extract(epoch from e.starts_at)::bigint) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  -- ב. סוכן/ת חדש/ה ומי שעבר/ה עכשיו את 5 הימים - כל 5 דקות, לכל הצוות.
  -- ‏"עכשיו" = בתוך היום שאחרי החצייה, כך שבהרצה הראשונה לא יוצף הפעמון
  -- בכל מי שכבר היה בסיכון לפני כן (הם בסיכום הבוקר).
  if extract(minute from v_now)::int % 5 = 0 then
    for r in
      select m.id, m.display_name, a.name as agency_name, coalesce(m.phone, m.phone_e164) as phone, m.role
        from public.agency_members m
        left join public.agencies a on a.id = m.agency_id
       where m.created_at > v_now - interval '1 day'
         and m.active = true and m.closed_at is null and coalesce(m.is_platform_admin, false) = false
    loop
      for s in select id from public.csm_staff where active loop
        if public._csm_notify(s.id, 'new_agent',
             'נרשם/ה: ' || coalesce(r.display_name, 'סוכן/ת חדש/ה'),
             concat_ws(E'\n',
               coalesce(r.agency_name, 'בלי משרד') || case when r.role = 'manager' then ' · מנהל/ת משרד' else '' end,
               case when r.phone is not null then 'טלפון: ' || r.phone end,
               'כדאי לקבוע פגישת הצלחה ראשונה בימים הקרובים.'),
             r.id, null, null, 'new:' || r.id) is not null then
          v_n := v_n + 1;
        end if;
      end loop;
    end loop;

    for r in
      select * from public._csm_risk_agents() k
       where coalesce(k.last_in, k.joined_at) > v_now - interval '6 days'
    loop
      for s in select id from public.csm_staff where active loop
        if public._csm_notify(s.id, 'at_risk',
             coalesce(r.display_name, 'סוכן/ת') || ': 5 ימים בלי גבריאלה',
             concat_ws(E'\n',
               r.agency_name,
               case when r.last_in is null then 'עוד לא כתב/ה לגבריאלה מאז ההרשמה.' end,
               case when r.phone is not null then 'טלפון: ' || r.phone end),
             r.agent_id, null, null, 'risk:' || r.agent_id || ':' || coalesce(r.last_in::date::text, 'never')) is not null then
          v_n := v_n + 1;
        end if;
      end loop;
    end loop;
  end if;

  -- ג. סיכום הבוקר: בשעה שבחרה, בימי העבודה שלה, פעם ביום, ועד שלוש שעות
  -- אחרי (פריסה בצהריים לא שולחת סיכום "בוקר" בערב)
  for s in
    select st.* from public.csm_staff st
     where st.active and not ('daily_digest' = any(st.notify_off))
       and st.last_digest_on is distinct from v_today
       and extract(dow from v_local)::smallint = any(st.work_days)
       and v_local >= v_today + st.digest_time
       and v_local <  v_today + st.digest_time + interval '3 hours'
     for update of st skip locked
  loop
    update public.csm_staff set last_digest_on = v_today where id = s.id;
    v_body := '';

    select count(*), string_agg(public._csm_hhmm(g.starts_at) || ' ' ||
             coalesce(nullif(g.title, ''), m.display_name, 'פגישה'), E'\n' order by g.starts_at)
      into v_cnt, v_lines
      from public.csm_agenda g
      left join public.agency_members m on m.id = g.agent_id
     where g.staff_id = s.id and g.status = 'scheduled'
       and (g.starts_at at time zone 'Asia/Jerusalem')::date = v_today;
    if v_cnt > 0 then
      v_body := v_body || 'פגישות היום (' || v_cnt || '):' || E'\n' || v_lines || E'\n\n';
    end if;

    select count(*), string_agg(coalesce(m.display_name, 'סוכן/ת'), ', ' order by st2.next_followup_at)
      into v_cnt, v_lines
      from public.csm_agent_stage st2
      join public.agency_members m on m.id = st2.agent_id and m.active and m.closed_at is null
     where (st2.next_followup_at at time zone 'Asia/Jerusalem')::date <= v_today
       and st2.stage <> 'champion'
       and not exists (select 1 from public.csm_agenda g2
                        where g2.agent_id = st2.agent_id and g2.status = 'scheduled'
                          and (g2.starts_at at time zone 'Asia/Jerusalem')::date = v_today);
    if v_cnt > 0 then
      v_body := v_body || 'לחזור היום (' || v_cnt || '): ' || left(v_lines, 500) || E'\n\n';
    end if;

    select count(*) into v_cnt from public._csm_risk_agents();
    if v_cnt > 0 then
      v_body := v_body || 'בסיכון - 5 ימים ומעלה בלי גבריאלה: ' || v_cnt || E'\n';
    end if;

    select count(*) into v_cnt from public.agency_members m
     where m.created_at > v_now - interval '1 day' and m.active and coalesce(m.is_platform_admin, false) = false;
    if v_cnt > 0 then
      v_body := v_body || 'נרשמו ב-24 השעות האחרונות: ' || v_cnt || E'\n';
    end if;

    if v_body <> '' then
      if public._csm_notify(s.id, 'daily_digest', 'הבוקר שלך באזור ההטמעה', btrim(v_body, E'\n'),
           null, null, null, 'digest:' || v_today) is not null then
        v_n := v_n + 1;
      end if;
    end if;
  end loop;

  return v_n;
end;
$$;

revoke all on function public.csm_notify_run() from public, anon, authenticated;
grant execute on function public.csm_notify_run() to service_role;
