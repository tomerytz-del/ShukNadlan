-- ============================================================================
-- ניקוי צפיות של בדיקת המהירות המדומה מנכס אחד.
--
-- מ-29.10.2026 רצה בכל יום עבודה (א'-ה', בין 09:36 ל-10:05 שעון ישראל) בדיקת
-- מהירות אוטומטית של קישורי ה-CRM. היא נבנתה ב-27.10.2026, אינה מתחברת, ובין
-- השאר פותחת את דף הנכס 2950832b-86de-419e-bb5a-b4b4da369763 ארבע פעמים בכל
-- ריצה, כל פעם בסשן חדש. כל פתיחה נרשמה ב-property_views, ולכן 93% מהצפיות
-- בנכס הן של הבדיקה - והמונה הזה מוצג לסוכן/ת ב-CRM ונכנס לדוח לבעל הנכס.
--
-- מה נמחק (נמדד ב-8.12.2026 בקריאה בלבד: 104 + 18 שורות מתוך 152):
--   1. צפיות בנכס הזה מ-29.10.2026, בימים א'-ה', בין 09:30 ל-10:10 שעון
--      ישראל, שהן הצפייה היחידה של הסשן שלהן. כל 104 השורות בחלון עומדות
--      בתנאי, ואין נכס אחר עם הדפוס הזה.
--   2. צפיות בנכס הזה בערב הבנייה, 27.10.2026 בין 19:00 ל-23:00.
-- מה נשאר: 30 צפיות (22 מלפני 27.10.2026 ושמונה מחוץ לחלון), וכל צפייה
-- בכל נכס אחר.
--
-- אין טריגרים על property_views ואין מפתח זר שמפנה אליה; המונים
-- (property_view_counts, _owner_report_build) מחושבים בכל קריאה, ולכן אין
-- מה לרענן. קישורי דוח לבעלים שכבר נוצרו אינם משתנים.
--
-- חד-פעמי, ורץ שוב בלי נזק. המחיקה אינה מונעת צפיות חדשות: הבדיקה עצמה
-- צריכה להפסיק לרשום צפיות (חסימת הבקשה בסקריפט שלה). אם המספר שנמצא חורג
-- בהרבה ממה שנמדד, המיגרציה נעצרת בלי למחוק דבר.
-- ============================================================================

do $$
declare
  v_property constant uuid := '2950832b-86de-419e-bb5a-b4b4da369763';
  v_found integer;
  v_deleted integer;
begin
  create temporary table _synthetic_views on commit drop as
  select v.id
  from public.property_views v
  where v.property_id = v_property
    and (
      (
        v.viewed_at >= timestamptz '2026-10-29 00:00 Asia/Jerusalem'
        and extract(dow from v.viewed_at at time zone 'Asia/Jerusalem') between 0 and 4
        and (v.viewed_at at time zone 'Asia/Jerusalem')::time between time '09:30' and time '10:10'
        and v.visitor_session_id is not null
        and not exists (
          select 1 from public.property_views o
          where o.visitor_session_id = v.visitor_session_id and o.id <> v.id
        )
      )
      or (
        v.viewed_at >= timestamptz '2026-10-27 19:00 Asia/Jerusalem'
        and v.viewed_at <  timestamptz '2026-10-27 23:00 Asia/Jerusalem'
      )
    );

  select count(*) into v_found from _synthetic_views;

  -- 122 שורות ב-8.12.2026, ועוד ארבע בכל יום עבודה עד שהבדיקה מתוקנת
  if v_found > 250 then
    raise exception 'synthetic_views_cleanup: נמצאו % שורות, הרבה מעל המצופה. לא נמחק דבר.', v_found;
  end if;

  delete from public.property_views v using _synthetic_views s where v.id = s.id;
  get diagnostics v_deleted = row_count;
  raise notice 'synthetic_views_cleanup: נמחקו % צפיות של בדיקת המהירות', v_deleted;
end $$;
