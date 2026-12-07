-- צפיות לכל נכס במיניסייט האישי (7.12.2026, הסקיל client-showcase).
--
-- עד היום ידענו רק שהלקוח/ה פתח/ה את העמוד (client_showcases.view_count). לא ידענו
-- במה התעניין/ה: נכס שנראה שלוש פעמים בלי תגובה הוא שיחה טובה, ונכס שאיש לא
-- עצר עליו הוא נכס שכדאי להחליף. הדף שולח את הפריטים שהיו גלויים בפועל
-- (IntersectionObserver, שנייה וחצי), וה-Edge Function (שמגבילה ל-40 בקשה)
-- סופרת דרך הפונקציה כאן.
--
-- הספירה היא של "ביקורים" ולא של גלילות: צפייה שבאה פחות מ-30 דקות אחרי הקודמת
-- מעדכנת את last_viewed_at ואינה מוסיפה ל-view_count, כך שרענון או חזרה לטאב
-- אינם מנפחים את המספר.

alter table public.client_showcase_items add column if not exists view_count int not null default 0;
alter table public.client_showcase_items add column if not exists first_viewed_at timestamptz;
alter table public.client_showcase_items add column if not exists last_viewed_at timestamptz;

comment on column public.client_showcase_items.view_count is
  'ביקורים של הלקוח/ה בנכס (30 דקות בין ביקור לביקור). נכתב רק מ-showcase_items_viewed.';

-- הכתיבה רק דרך הפונקציה (הלקוח/ה אינו משתמש מחובר). הסוכן/ת קורא/ת בלבד:
-- ה-grant לעדכון בעמודות קיימות בלבד (20270208090000), ולכן העמודות החדשות
-- אינן ניתנות לעדכון מהדפדפן.
create or replace function public.showcase_items_viewed(p_showcase uuid, p_items uuid[])
returns int
language sql
volatile
security definer
set search_path = ''
as $$
  with upd as (
    update public.client_showcase_items i
       set view_count = i.view_count
             + case when i.last_viewed_at is null
                      or i.last_viewed_at < pg_catalog.now() - interval '30 minutes'
                    then 1 else 0 end,
           first_viewed_at = coalesce(i.first_viewed_at, pg_catalog.now()),
           last_viewed_at = pg_catalog.now()
     where i.showcase_id = p_showcase
       and i.id = any (p_items)
       and i.removed_at is null
    returning 1)
  select count(*)::int from upd;
$$;

revoke all on function public.showcase_items_viewed(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.showcase_items_viewed(uuid, uuid[]) to service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'showcase-item-views',
  'רואים במה הלקוח/ה התעניין/ה במיניסייט',
  E'בכל נכס במיניסייט האישי מופיע עכשיו כמה פעמים הלקוח/ה עצר/ה עליו ומתי בפעם האחרונה.\n\n• נכס שנצפה כמה פעמים בלי תגובה הוא סיבה טובה לפתוח שיחה\n• נכס שאיש לא עצר עליו, אולי כדאי להחליף\n• גבריאלה יודעת לענות על "במה דנה התעניינה?"\n• רק ביקור של הלקוח/ה נספר, לא התצוגה המקדימה שלך',
  'all',
  'accClients');

-- ולפני/אחרי במיניסייט: אותה טיוטה לא כוללת אותו, כי זה מה שהלקוח/ה רואה.
select public.crm_update_propose(
  'showcase-before-after',
  'לפני ואחרי בנכסים שבמיניסייט של הלקוח/ה',
  E'נכס שיש לו הדמיית AI מציג עכשיו במיניסייט הלקוח/ה סרגל "לפני ואחרי": הצילום המקורי מול ההדמיה, לכל חלל בנפרד.\n\n• מופיע רק כשיש הדמיה מוכנה, ורק לצילום שנבדק ונמצא בלי לוגו\n• ההדמיה תמיד מסומנת כהדמיה, ובהשכרה מנוסחת כריהוט ועיצוב\n• אותו טיפול בנכס שלך ובנכס בשת"פ',
  'all',
  'accClients');

