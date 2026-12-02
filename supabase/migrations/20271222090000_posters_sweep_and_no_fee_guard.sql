-- ============================================================================
-- שני תיקונים קטנים מסקירות ה-PR של 2.12.2026 (#1479, #1481)
--
-- ## 1. properties.no_broker_fee נכבה כשהנכס אינו "חדש מקבלן"
--
-- הדגל (20271221090000) תקף רק יחד עם condition = 'new_from_contractor'. טופס הנכס
-- ב-CRM כותב את שניהם יחד, אבל גבריאלה והייבוא מקובץ משנים את מצב הנכס ואינם מכירים
-- את הדגל: נכס מסומן שהמצב שלו שונה דרכם, ואחר כך חזר ל"חדש מקבלן", היה חוזר להציג
-- "ללא דמי תיווך" בלי שאיש בחר בזה. מעכשיו שינוי מצב למשהו אחר מכבה את הדגל במסד.
-- BEFORE, על כל insert ו-update (השוואה אחת, בלי שאילתה): UPDATE OF היה מפספס שינוי
-- של condition בידי טריגר אחר. כתיבה של true על נכס שאינו חדש מקבלן נשמרת כ-false. הדף ו-/projects ממשיכים לבדוק גם את condition.
-- אין backfill: נבדק שאין היום שורה עם הדגל ובלי "חדש מקבלן" (14 שורות, כולן תקינות).
--
-- ## 2. cron שמנקה תמונות שער של סיורים שאינם מפורסמים
--
-- הדלי plan-posters ציבורי, והמחיקה בהסרה מפרסום ובארכיון נעשית מהדפדפן. קריאה
-- שנכשלה או דגם שנמחק בצד השרת משאירים תמונה ציבורית. הפונקציה plan-posters-sweep
-- מוחקת כל תמונה שהדגם שלה אינו קיים, אינו מוכן או אינו מפורסם. ה-cron כאן קורא לה
-- פעם בשעה (בדקה 17, לא על השעה העגולה), ורק כשיש בדלי משהו.
--
-- הקובץ אידמפוטנטי.
-- ============================================================================

create or replace function public.properties_no_broker_fee_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.no_broker_fee and new.condition is distinct from 'new_from_contractor' then
    new.no_broker_fee := false;
  end if;
  return new;
end;
$$;

comment on function public.properties_no_broker_fee_guard() is
  'מכבה את no_broker_fee כשהנכס אינו "חדש מקבלן": הדגל תקף רק יחד עם condition = new_from_contractor. docs/mortgage-leads.md';

-- פונקציית טריגר: אינה נקראת ישירות, וההרשאה נסגרת לשלושת התפקידים
revoke all on function public.properties_no_broker_fee_guard() from public, anon, authenticated;

drop trigger if exists properties_no_broker_fee_guard_trg on public.properties;
create trigger properties_no_broker_fee_guard_trg
  before insert or update on public.properties
  for each row execute function public.properties_no_broker_fee_guard();

do $$
declare
  v_url text := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/plan-posters-sweep';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - ניקוי תמונות השער לא תוזמן';
    return;
  end if;

  perform cron.unschedule('plan-posters-sweep')
    where exists (select 1 from cron.job where jobname = 'plan-posters-sweep');
  perform cron.schedule('plan-posters-sweep', '17 * * * *', format($cron$
    select net.http_post(
      url := %L,
      body := '{}'::jsonb,
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      timeout_milliseconds := 30000
    )
    where exists (select 1 from storage.objects where bucket_id = 'plan-posters');
  $cron$, v_url));
end;
$$;
