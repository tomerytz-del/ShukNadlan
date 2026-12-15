-- ===========================================================================
-- סבב הרחובות (gov): כל ערי השווקים, ומי שלא נקלטה - קודם, ובלילה הבא
--
-- ‏street-registry-sync קרא את ערי השווקים בשאילתה אחת, ו-PostgREST חותך
-- ב-1,000 שורות בשקט. מ-1,163 ערי השווקים נקלטו 1,000, ו-123 ערים - ביניהן
-- טבריה, צפת, שדרות, ירוחם ויקנעם עילית - לא קיבלו רחובות מעולם. בלי שגיאה
-- ובלי שורה ביומן, ולכן גם בלי ממצא.
--
-- 1. ‏street_registry_gov_cities() מחזירה את כל הרשימה כמערך אחד (שורה אחת,
--    ולכן בלי תקרת 1,000), והערים שעוד לא נקלטו בראשה: סבב שנקטע באמצע
--    (תקרת הזמן של הפונקציה) מספיק אותן קודם, ולא נתקע על אותו זנב בכל לילה.
-- 2. ‏street_registry_gov_sync_due מחכה ארבעה חודשים מסבב מוצלח (האחרון:
--    19.10.2026), כלומר התיקון היה מגיע לערים האלה בפברואר. מעכשיו "הגיע
--    הזמן" הוא גם: יש עיר בשוק שאין לה קליטת gov מוצלחת, ואין לה ניסיון
--    gov בשבוע האחרון. עיר שהסבב לא הגיע אליה (אין שורה בכלל) - בלילה הבא;
--    עיר שהקליטה שלה נכשלה (‏ok = false) - אחרי שבוע, כדי שכישלון קבוע לא
--    יוריד את כל המאגר מחדש כל לילה. זה מכסה גם שוק חדש: מיגרציית שוק אינה
--    צריכה עוד לסמן את הסבבים הקודמים כמיושנים.
--
-- הקליטה רושמת שורה לכל עיר שהסבב עבר עליה, גם עם 0 רחובות וגם בדילוג
-- (‏street_registry_absorb_gov), ולכן עיר שאינה במאגר אינה מדליקה סבב חוזר.
-- ===========================================================================

create or replace function public.street_registry_gov_cities()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.name order by
           exists (select 1 from public.street_registry_syncs s
                    where s.city = c.name and s.source = 'gov' and s.ok),
           c.id), '{}')
    from public.cities c
   where c.market_slug is not null;
$$;

comment on function public.street_registry_gov_cities() is
  'כל ערי השווקים לסבב הרחובות (gov), כמערך אחד - הערים בלי קליטה מוצלחת בראש. street-registry-sync.';

revoke all on function public.street_registry_gov_cities() from public, anon, authenticated;
grant execute on function public.street_registry_gov_cities() to service_role;

create or replace function public.street_registry_gov_sync_due(
  p_every interval default interval '4 months'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
           select 1 from public.street_registry_syncs
            where ok and source = 'gov' and finished_at > now() - p_every
         )
      or exists (
           select 1 from public.cities c
            where c.market_slug is not null
              and not exists (select 1 from public.street_registry_syncs s
                               where s.city = c.name and s.source = 'gov'
                                 and (s.ok or s.finished_at > now() - interval '7 days'))
         );
$$;

comment on function public.street_registry_gov_sync_due(interval) is
  'האם עברו ארבעה חודשים מאז סבב gov מוצלח, או שיש עיר בשוק בלי קליטת gov מוצלחת ובלי ניסיון בשבוע האחרון. תנאי הדליקה של ה-cron street-registry-sync-gov.';

revoke all on function public.street_registry_gov_sync_due(interval) from public, anon, authenticated;
