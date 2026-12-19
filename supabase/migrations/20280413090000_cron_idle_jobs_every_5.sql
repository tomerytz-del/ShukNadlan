-- ===========================================================================
-- שלושה jobs של "כל דקה" עוברים לכל 5 דקות
--
-- מה נמדד (19.12.2026, cron.job_run_details ו-pg_stat_statements): תשעה jobs
-- רצים כל דקה, 1,440 פעם ביום כל אחד, וצורכים יחד כ-770 שניות מסד ביום.
-- רוב הזמן הוא פתיחת חיבור קר של pg_cron ולא העבודה עצמה (הסוכן התפעולי,
-- ממצאי heavy_query על csm_notify_run ו-showing_coord_ready). שלושה מהם
-- אינם צריכים דקה:
--
--   showing-coord         תיאום ביקור עם בעלים ומתווכים. מעיר את
--                         whatsapp-webhook רק כש-showing_coord_ready(). אפס
--                         בקשות ב-30 הימים האחרונים; ההצעה לתאם, התזכורת
--                         (חלון של שעה לפחות) והשליחה סובלים עיכוב של עד 5
--                         דקות.
--   showing-coord-briefs  הסיכום לפני הסיור (early לפני 40 דקות, final מ-30
--                         דקות). בכל 5 דקות ה-final יוצא 25 עד 30 דקות לפני
--                         הסיור, וה-early נשאר בחלון של 80 דקות.
--   csm-gcal-sync         יומן Google של צוות ההטמעה. אפס חיבורים היום, ו-
--                         csm_gcal_sync_ready() שומר שלא יישלח דבר בלעדיהם.
--                         פגישה שנקבעת באזור ההטמעה נכנסת ליומן עד 5 דקות
--                         אחרי.
--
-- מה נשאר כל דקה, ולמה: csm-notify, agent-agenda-dispatch ו-meeting-client-
-- dispatch (תזכורת ל-10:00 יוצאת ב-10:00), google-calendar-sync (22 סוכנים
-- מחוברים), client-match-digest (כל שעה-ודקה ב-pricing_config עובדת), ו-
-- share-digest: המשבצת האחרונה של הסיכום (delta 25-29 ב-share_digest_build)
-- מקבלת חמש הרצות כל דקה, ובכל 5 דקות הייתה מקבלת אחת - הרצה אחת שנכשלה
-- הייתה משאירה כשישית מהסוכנים בלי הסיכום של היום, בשקט.
--
-- ההיסטים נבחרו בסימולציה על כל התזמונים הפעילים (scripts/cron_idle_jobs_test.py):
-- השיא יורד מ-18 jobs בדקה ל-15, וההרצות בשעה מ-811 ל-667. ‏0 נשאר ל-
-- notification-push ול-missed-call-sla-alerts (ראו 20271120120000).
--
-- מה זה לא פותר: הסיבה שהרצה ריקה עולה 50-90ms היא שכל הרצה פותחת חיבור
-- חדש (cron.use_background_workers = off, ראו 20271120120000). זו הגדרה של
-- הפלטפורמה, עם סיכון משלה לתקרת החיבורים, ונשארת מחוץ למיגרציה הזו.
--
-- מה לא משתנה: הפקודה של כל job. cron.alter_job נוגע רק ב-schedule. job
-- שהתזמון שלו כבר אינו "* * * * *" (שונה ביד, או שהמיגרציה כבר רצה) נשאר
-- כמו שהוא.
-- ===========================================================================

do $$
declare
  r record;
  v_job bigint;
  v_cur text;
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron אינו מותקן - אין תזמונים לשנות';
    return;
  end if;

  for r in
    select * from (values
      ('showing-coord',        '3-59/5 * * * *'),
      ('showing-coord-briefs', '4-59/5 * * * *'),
      ('csm-gcal-sync',        '4-59/5 * * * *')
    ) as t(jobname, new_schedule)
  loop
    select j.jobid, j.schedule into v_job, v_cur
      from cron.job j where j.jobname = r.jobname;
    if v_job is null then
      raise notice 'cron idle: % אינו קיים, מדלגים', r.jobname;
    elsif v_cur = r.new_schedule then
      null;  -- כבר עבר
    elsif v_cur <> '* * * * *' then
      raise notice 'cron idle: % מתוזמן % ולא כל דקה, נשאר כמו שהוא',
        r.jobname, v_cur;
    else
      perform cron.alter_job(v_job, schedule := r.new_schedule);
    end if;
  end loop;
end $$;
