-- ============================================================================
-- הרצה מרוכזת שנייה: שיחות הטמעה שהתמלול שלהן הוא משפט מהפרומפט בלולאה
--
-- ‏Whisper החזיר "שיחת הדרכה על מערכת שוק נדל״ן" שוב ושוב במקום השיחה (16 שיחות, 27.12.2026).
-- מ-#1830 תמלול כזה מזוהה ומתומלל מחדש. סיכום, ניתוח ותובנות שנבנו עליו נמחקים: הם על שיחה שלא נקראה.
--
-- אותו תור ואותו job של 20280619090000, עם חמישה שינויים ב-claim: כשל נסגר אחרי 3 דקות
-- ולא אחת (התחלה איטית של הפונקציה), המתנה של עשר דקות לפריסת
-- הפונקציות, הקלטה בלי דיבור אינה כשל שעוצר, הסדר לפי אורך ההקלטה, ומפתח חדש להתראה המסכמת.
-- docs/csm-adoption.md
-- ============================================================================

-- ההרצה הקודמת הסתיימה ודווחה: אינה נספרת שוב. אם היא עוד רצה - השורות נשארות, וההתראה המסכמת סופרת גם אותן
delete from public.csm_call_reruns
 where not exists (select 1 from public.csm_call_reruns where finished_at is null);

-- ‏started_at זמני (תאריך קבוע ולא now(), שמשתנה בין פקודות): כך csm_calls_notify לא מתריעה על ההחזרה ל-failed שלמטה
insert into public.csm_call_reruns (call_id, started_at)
select c.id, '2000-01-01' from public.csm_calls c
 where c.status in ('done', 'failed') and c.audio_path is not null
   and c.created_at < '2026-12-28'
   and c.transcript like '%שיחת הדרכה על מערכת שוק נדל״ן%שיחת הדרכה על מערכת שוק נדל״ן%'
   and btrim(replace(c.transcript, 'שיחת הדרכה על מערכת שוק נדל״ן', ''), E' .,:\n') = ''
on conflict (call_id) do update set queued_at = now(), started_at = '2000-01-01', finished_at = null, ok = null;

delete from public.csm_call_insights i using public.csm_call_reruns r
 where r.call_id = i.call_id and r.started_at = '2000-01-01';

update public.csm_calls c
   set status = 'failed', error = 'ממתינה לתמלול מחדש.', analysis = null,
       review = null, reviewed_at = null, review_error = null
  from public.csm_call_reruns r
 where r.call_id = c.id and r.started_at = '2000-01-01';

update public.csm_call_reruns set started_at = null where started_at = '2000-01-01';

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
     and (c.status = 'done' or (c.status = 'failed' and r.started_at < now() - interval '3 minutes'));

  if exists (select 1 from public.csm_call_reruns where started_at is not null and finished_at is null) then
    return null;
  end if;

  -- עשר דקות מהכניסה לתור: פונקציות ה-Edge נפרסות באותו מיזוג, ולפעמים אחרי המיגרציה
  if exists (select 1 from public.csm_call_reruns where queued_at > now() - interval '10 minutes') then
    return null;
  end if;

  select count(*) into v_left from public.csm_call_reruns where finished_at is null;
  select count(*) filter (where not l.ok) into v_bad
    from (select r.ok from public.csm_call_reruns r join public.csm_calls c on c.id = r.call_id
           where r.started_at is not null and r.finished_at is not null
             -- הקלטה בלי דיבור (csm-call.ts) אינה תקלה
             and coalesce(c.error, '') not like 'לא זוהה דיבור%'
           order by r.finished_at desc limit 2) l;

  -- היממה היא מתאריך הכניסה לתור: שיחה שנתקעה בהרצה ידנית לא משאירה את ה-job לנצח
  if v_left > 0 and v_bad < 2
     and exists (select 1 from public.csm_call_reruns
                  where finished_at is null and queued_at > now() - interval '1 day') then
    select r.call_id into v_id
      from public.csm_call_reruns r join public.csm_calls c on c.id = r.call_id
     where r.finished_at is null and c.status = 'failed'
     order by c.duration_sec desc nulls last limit 1;
    if v_id is not null then
      update public.csm_call_reruns set started_at = now() where call_id = v_id;
    end if;
    -- null כאן = מה שנשאר רץ עכשיו ביד; בודקים שוב בעוד שתי דקות
    return v_id;
  end if;

  -- נעצר באמצע: מה שלא הגיע תורו לא נשאר "ממתינה"
  update public.csm_calls c
     set error = 'ההרצה נעצרה לפני השיחה הזו. אפשר ללחוץ "לנסות שוב".'
    from public.csm_call_reruns r
   where r.call_id = c.id and r.finished_at is null and c.status = 'failed';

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
             then ' שיחות שעדיין בלי סיכום: ' || v_s.missing || '. הסיבה כתובה ליד כל אחת בלשונית "שיחות".' else '' end),
      null, null, null, 'rerun:20280620');
  end loop;
  return null;
end;
$$;
revoke all on function public.csm_call_rerun_claim() from public, anon, authenticated;
grant execute on function public.csm_call_rerun_claim() to service_role;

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
