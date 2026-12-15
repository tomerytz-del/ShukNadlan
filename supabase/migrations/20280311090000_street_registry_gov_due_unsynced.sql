-- ===========================================================================
-- סבב הרחובות (gov) רץ גם כשיש עיר בשוק שלא נקלטה מעולם
--
-- ‏street-registry-sync קרא את ערי השווקים בשאילתה אחת, ו-PostgREST חותך
-- ב-1,000 שורות בשקט. מ-1,163 ערי השווקים נקלטו 1,000, ו-123 ערים - ביניהן
-- טבריה, צפת, שדרות, ירוחם ויקנעם עילית - לא קיבלו רחובות מעולם. בלי שגיאה
-- ובלי שורה ביומן, ולכן גם בלי ממצא. הפונקציה קוראת מעכשיו בעמודים.
--
-- אבל street_registry_gov_sync_due מחכה ארבעה חודשים מסבב מוצלח (האחרון:
-- 19.10.2026), כלומר התיקון היה מגיע לערים האלה בפברואר. מעכשיו "הגיע הזמן"
-- הוא גם: יש עיר בשוק שאין לה אף שורת gov ביומן. זה מכסה גם שוק חדש
-- (עד היום כל מיגרציית שוק סימנה את הסבבים הקודמים כמיושנים ביד).
--
-- לא נוצרת לולאה: הקליטה רושמת שורה לכל עיר שהסבב עבר עליה, גם עם 0 רחובות
-- וגם בדילוג (‏street_registry_absorb_gov), וכישלון בקליטה נרשם לעיר עצמה
-- (‏street_registry_sync_failed_source). עיר שנשארת בלי שורה היא רק עיר
-- שהסבב לא הגיע אליה - ובשבילה בדיוק הוא רץ שוב בלילה הבא.
-- ===========================================================================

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
                               where s.city = c.name and s.source = 'gov')
         );
$$;

comment on function public.street_registry_gov_sync_due(interval) is
  'האם עברו ארבעה חודשים מאז סבב gov מוצלח, או שיש עיר בשוק שלא נקלטה מעולם. תנאי הדליקה של ה-cron street-registry-sync-gov.';

revoke all on function public.street_registry_gov_sync_due(interval) from public, anon, authenticated;
