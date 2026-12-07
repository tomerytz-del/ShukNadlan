-- תיקון טכני אינו "עריכה" של המודעה (7.12.2026, סעיף א5 ברשימת הפערים).
--
-- `properties.updated_at` נקבע בכל UPDATE. היא נקראת כשעון "לא עודכן מזמן"
-- (agent_reminder_findings, propertyIsStale: הגדול מבין bumped_at, created_at
-- ו-updated_at מול agent_reminder_stale_days), ולכן כל מיגרציה שנגעה בשורות, כל
-- השלמת שכונה או גיאוקוד, וכל חישוב מחדש של טביעת האצבע של התיאור, אפסו את
-- השעון של נכס שאיש לא נגע בו: 43 נכסים פעילים קיבלו את אותו תאריך ב-10.11.2026,
-- ו-42 ב-12.10.2026. נכס שנשכח נראה טרי, והתזכורת לסוכן/ת לא יצאה.
--
-- שני מנגנונים, והראשון בטוח יותר:
--   1. `set local app.keep_updated_at = '1'` בתוך המיגרציה או הסקריפט: שום עדכון
--      באותה טרנזקציה אינו נוגע ב-updated_at. כך מסמנים backfill.
--   2. עדכון שכל מה שהשתנה בו הוא עמודות שמערכת כותבת ולא סוכן/ת (ניסיונות
--      גיאוקוד ותכנון, טביעת אצבע וסטטוס "מתיישן" של התיאור, מפתח הרחוב, קישור
--      לבניין, דיוק המיקום, פוסטר הסרטון, חותמות סטטוס) אינו נוגע בה. שכונה
--      שהושלמה מריק (השלמה אוטומטית) נחשבת כך. שכונה שהסוכן/ת החליף/ה אינה.
--
-- מה שנשאר "עריכה" בכוונה: כל שדה תוכן, וגם lat/lng ותיאור שיווקי שנכתב מחדש. ההכרעה
-- היא לטובת העדכון: טעות בכיוון הזה היא נכס שנראה טרי יותר ממה שהוא, וההפך היה
-- תזכורת מיותרת על נכס שכן נערך.
create or replace function public.properties_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_system text[] := array[
    'updated_at',
    'geocode_attempted_at', 'geocode_attempts', 'geocode_error',
    'planning_attempted_at', 'planning_attempts', 'planning_error',
    'marketing_description_fingerprint', 'marketing_description_stale',
    'marketing_description_at', 'marketing_description_source',
    'street_key', 'building_project_id',
    'location_precision', 'location_radius_m',
    'video_poster_url', 'unpublished_origin', 'closure_archived_at',
    'license_hold_at', 'open_house_joined_at'
  ];
begin
  if pg_catalog.current_setting('app.keep_updated_at', true) = '1' then
    new.updated_at := old.updated_at;
    return new;
  end if;
  -- שכונה שהושלמה אוטומטית מריק אינה עריכה. שכונה שסוכן/ת בחר/ה בעצמו/ה היא עריכה,
  -- ולכן התנאי הוא הדגל של ההשלמה האוטומטית (כמו בטריגרי ההתראות) ולא רק "היה ריק".
  if old.neighborhood_id is null
     and pg_catalog.current_setting('app.neighborhood_autofill', true) = '1' then
    v_system := v_system || array['neighborhood_id'];
  end if;
  if (pg_catalog.to_jsonb(new) - v_system) = (pg_catalog.to_jsonb(old) - v_system) then
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
comment on function public.properties_touch_updated_at() is
  'טריגר על properties: מעדכן updated_at רק בעריכה. לא נוגע בה כש-app.keep_updated_at = 1, או כשרק עמודות שמערכת כותבת השתנו (גיאוקוד, תכנון, טביעת אצבע, מפתח רחוב, שכונה מריק). הסקיל new-migration.';
revoke all on function public.properties_touch_updated_at() from public, anon, authenticated;
grant execute on function public.properties_touch_updated_at() to service_role;

drop trigger if exists properties_set_updated_at on public.properties;
create trigger properties_set_updated_at
  before update on public.properties
  for each row execute function public.properties_touch_updated_at();
