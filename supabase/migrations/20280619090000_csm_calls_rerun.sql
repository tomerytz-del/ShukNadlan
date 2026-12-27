-- ============================================================================
-- הרצה מרוכזת, חד-פעמית, של שיחות ההטמעה שהתמלול שלהן נשמר והסיכום נכשל
--
-- כל הסיכומים נכשלו מ-29.11.2026 עד PR #1826 (‏tool_choice כפוי = 400). כאן נכנסות
-- לתור 19 השיחות עם תמלול ממשי (200 תווים ומעלה); שיחות של שנייה-שתיים לא.
--
-- ‏pg_cron מעיר את whatsapp-webhook?task=csm-calls-rerun כל שתי דקות, והפונקציה תופסת
-- **שיחה אחת** ב-csm_call_rerun_claim. הארוכה ראשונה, ושני כשלים **ברצף** עוצרים את הכול:
-- תקלה במודל לא תחויב 19 פעמים. כשנגמר התור, נעצר, או עברה יממה - ה-job מסיר את עצמו.
--
-- ההתראות על השיחות האלה מושתקות, ובסוף נשלחת אחת: Meta כבר חסמה לה התראות בגלל כמות.
-- docs/csm-adoption.md
-- ============================================================================

create table if not exists public.csm_call_reruns (
  call_id     uuid primary key references public.csm_calls(id) on delete cascade,
  queued_at   timestamptz not null default now(),
  started_at  timestamptz,
  finished_at timestamptz,
  ok          boolean
);
comment on table public.csm_call_reruns is
  'תור חד-פעמי של שיחות הטמעה לסיכום מחדש (csm_call_rerun_claim). docs/csm-adoption.md';
alter table public.csm_call_reruns enable row level security;
revoke all on table public.csm_call_reruns from anon, authenticated;
grant all on table public.csm_call_reruns to service_role;

insert into public.csm_call_reruns (call_id)
select c.id from public.csm_calls c
 where c.status = 'failed' and c.analysis is null and c.audio_path is not null
   and char_length(c.transcript) >= 200
   and c.created_at < '2026-12-28'
on conflict (call_id) do nothing;

-- השיחה הבאה לסיכום, או null. סוגרת קודם את מה שהסתיים, ולכן רק שיחה אחת רצה בכל רגע.
create or replace function public.csm_call_rerun_claim()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid;
  v_left int;
  v_bad  int;
  v_s    record;
begin
  -- שתי קריאות באותו רגע: השנייה יוצאת, ולא תופסת שיחה נוספת
  if not pg_try_advisory_xact_lock(hashtext('csm_call_rerun_claim')) then
    return null;
  end if;

  -- נתקעה ב-processing (הפונקציה נהרגה באמצע): חוזרת ל-failed, כדי ש"לנסות שוב" יופיע
  update public.csm_calls c
     set status = 'failed', error = 'העיבוד נעצר באמצע. אפשר לנסות שוב.'
    from public.csm_call_reruns r
   where r.call_id = c.id and r.finished_at is null
     and r.started_at < now() - interval '10 minutes' and c.status = 'processing';

  -- הסתיימה כאן, או שהצוות הריץ אותה ביד לפני שהגיע תורה
  update public.csm_call_reruns r
     set finished_at = now(), ok = (c.status = 'done')
    from public.csm_calls c
   where c.id = r.call_id and r.finished_at is null
     and (c.status = 'done' or (c.status = 'failed' and r.started_at < now() - interval '1 minute'));

  if exists (select 1 from public.csm_call_reruns where started_at is not null and finished_at is null) then
    return null;
  end if;

  select count(*) into v_left from public.csm_call_reruns where finished_at is null;
  select count(*) filter (where not l.ok) into v_bad
    from (select ok from public.csm_call_reruns
           where started_at is not null and finished_at is not null
           order by finished_at desc limit 2) l;

  -- היממה היא מתאריך הכניסה לתור: שיחה שנתקעה בהרצה ידנית לא משאירה את ה-job לנצח
  if v_left > 0 and v_bad < 2
     and exists (select 1 from public.csm_call_reruns
                  where finished_at is null and queued_at > now() - interval '1 day') then
    select r.call_id into v_id
      from public.csm_call_reruns r join public.csm_calls c on c.id = r.call_id
     where r.finished_at is null and c.status = 'failed'
     order by char_length(c.transcript) desc limit 1;
    if v_id is not null then
      update public.csm_call_reruns set started_at = now() where call_id = v_id;
    end if;
    -- null כאן = מה שנשאר רץ עכשיו ביד; בודקים שוב בעוד שתי דקות
    return v_id;
  end if;

  -- נגמר או נעצר: ה-job מוסר, והתראה אחת על כל מה שסוכם
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'csm-calls-rerun';
  end if;
  for v_s in
    select c.staff_id, count(*) filter (where r.ok) as n, count(*) filter (where r.ok is not true) as missing
      from public.csm_call_reruns r join public.csm_calls c on c.id = r.call_id
     where c.staff_id is not null and (r.started_at is not null or r.finished_at is null)
     group by c.staff_id
  loop
    perform public._csm_notify(
      v_s.staff_id, 'call_ready',
      case when v_s.n = 0 then 'הסיכום של השיחות הקודמות נכשל'
           when v_s.n = 1 then 'שיחה קודמת אחת סוכמה'
           else v_s.n || ' שיחות קודמות סוכמו' end,
      btrim(case when v_s.n > 0 then 'הסיכומים וניתוח המנטור מחכים בלשונית "שיחות" באזור ההטמעה.' else '' end
        || case when v_s.missing > 0
             then ' שיחות שעדיין בלי סיכום: ' || v_s.missing || '. אפשר ללחוץ "לנסות שוב" בלשונית "שיחות".' else '' end),
      null, null, null, 'rerun:20280619');
  end loop;
  return null;
end;
$$;
revoke all on function public.csm_call_rerun_claim() from public, anon, authenticated;
grant execute on function public.csm_call_rerun_claim() to service_role;

-- הגוף מ-20271207100000, בתוספת התנאי האחרון: שיחה מההרצה המרוכזת לא מתריעה בנפרד
create or replace function public.csm_calls_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source in ('upload', 'phone') and new.staff_id is not null
     and new.status in ('done','failed') and new.status is distinct from old.status
     and not exists (select 1 from public.csm_call_reruns r
                      where r.call_id = new.id and r.started_at is not null and r.finished_at is null) then
    perform public._csm_notify(
      new.staff_id, 'call_ready',
      case when new.status = 'done' then
             case when new.source = 'phone' then 'סיכום: ' else 'ההקלטה מוכנה: ' end
           else 'ההקלטה נכשלה: ' end || coalesce(new.title, 'שיחה'),
      case when new.status = 'done' then left(coalesce(new.analysis->>'summary', ''), 600)
           else coalesce(new.error, '') || ' אפשר לנסות שוב בלשונית "שיחות".' end,
      new.agent_id, new.id, null, 'call:' || new.id || ':' || new.status);
  end if;
  return null;
end;
$$;
revoke all on function public.csm_calls_notify() from public, anon, authenticated;

do $$
declare
  v_url text := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/whatsapp-webhook?task=csm-calls-rerun';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - ההרצה המרוכזת לא תוזמנה';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'csm-calls-rerun';
  if not exists (select 1 from public.csm_call_reruns where finished_at is null) then
    return;
  end if;
  perform cron.schedule('csm-calls-rerun', '*/2 * * * *', format($cron$
    select net.http_post(
      url := %L,
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      timeout_milliseconds := 5000
    );
  $cron$, v_url));
end;
$$;
