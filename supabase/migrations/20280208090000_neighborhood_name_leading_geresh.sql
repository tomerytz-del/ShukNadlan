-- supabase/migrations/20280208090000_neighborhood_name_leading_geresh.sql
-- 66 שכונות ב-26 ערים שמורות עם הגרש בתחילת השם ולא בסופו: 'רובע א במקום רובע א',
-- 'אזור תעשייה ב במקום אזור תעשייה ב'. טעות מהייבוא המקורי (היא קיימת גם ב-
-- neighborhood_boundary_backup), שנמצאה כש"אזור תעשייה ב'" בעפולה שוחזר ב-
-- 20280127090000. השם מוצג כמו שהוא בדפי השכונה, בחיפוש וב-CRM.
--
-- הגרסה הראשונה של הקובץ (#1569) נכשלה בפרודקשן ב-8.12.2026 ב-statement timeout
-- (SQLSTATE 57014, שלושה ניסיונות, שום דבר לא נכתב): הטריגר
-- neighborhoods_relink_deals_upd מריץ אחרי העדכון קישור מחדש של כל העסקאות ב-26
-- הערים (כ-17,400 עסקאות). עיר אחת לבדה (אשדוד, 1,624 עסקאות) נמדדה ב-9.6 שניות,
-- ולכן 26 ערים חורגות מ-120 השניות של ההרצה.
--
-- הקישור מחדש מיותר כאן: עסקה מותאמת לשכונה לפי neighborhood_name_key, והמפתח
-- הזה מתעלם מגרש, כלומר הוא זהה לפני התיקון ואחריו. לכן הטריגר מושבת סביב העדכון,
-- והעדכון עצמו מוגבל לשורות שהמפתח שלהן אינו משתנה - כך הדילוג על הקישור נכון
-- גם אם הנתונים ישתנו עד ההרצה. שורה שהמפתח שלה כן היה משתנה נשארת כמו שהיא.
--
-- מה נבדק מול הפרודקשן (8.12.2026, קריאה בלבד):
--   * התבנית תופסת בדיוק את 66 השורות שמתחילות בגרש, ואף אחת אחרת.
--   * neighborhood_name_key אינו משתנה באף אחת מה-66.
--   * אין התנגשות עם neighborhoods_city_name_key. התנאי not exists נשאר כדי ששורה
--     מתנגשת תדולג ולא תפיל את הצינור.
--   * ה-slug (עמודה מחושבת) אינו משתנה באף שורה, ולכן אף כתובת /n/... אינה זזה.
--
-- אידמפוטנטית: אחרי התיקון אף שם אינו מתחיל בגרש. המיגרציה רצה בטרנזקציה אחת,
-- ולכן כשל באמצע מחזיר גם את הטריגר למצבו. אין התראות ואין הודעות.
-- טבלת הגיבוי והכינויים (neighborhood_aliases) נשארים כמו שהם.

alter table public.neighborhoods disable trigger neighborhoods_relink_deals_upd;

update public.neighborhoods n
   set name = substr(n.name, 2) || ''''
 where n.name ~ '^''[^'']+ [0-9]*[א-ת]$'
   and public.neighborhood_name_key(substr(n.name, 2) || '''')
       is not distinct from public.neighborhood_name_key(n.name)
   and not exists (
     select 1 from public.neighborhoods x
      where x.city = n.city
        and x.name = substr(n.name, 2) || ''''
   );

alter table public.neighborhoods enable trigger neighborhoods_relink_deals_upd;
