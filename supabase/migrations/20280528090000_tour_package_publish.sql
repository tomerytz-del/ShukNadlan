-- שלב 7א בחבילת הסיורים: פרסום לדף הנכס וביטול פרסום (docs/virtual-tour-360.md, "פרסום").
--
-- הפרסום כותב ל-property_virtual_tours, שם יכול כבר להיות סיור: פנורמות שהסוכן/ת צילם/ה, או הפיילוט של דירה 19
-- שכוון ביד. לכן הסיור הקודם נשמר על העבודה (replaced) לפני הדריסה, וביטול הפרסום מחזיר אותו.
-- published_at הוא תיעוד: מה באוויר עכשיו נקבע לפי הקבצים שבשורת הסיור עצמה (הסוכן/ת יכול/ה להחליף או למחוק אותה
-- ב-CRM). אין כאן חיוב: מחיר לסוכנים עוד לא נקבע.
--
-- הטבלה נשארת פנימית (service_role בלבד, 20280319090000), ולכן אין כאן שורת הרשאות.

alter table public.tour_package_jobs add column if not exists published_at timestamptz;
alter table public.tour_package_jobs add column if not exists replaced jsonb;

comment on column public.tour_package_jobs.published_at is 'הפרסום האחרון של החבילה. מה באוויר עכשיו - לפי property_virtual_tours.';
comment on column public.tour_package_jobs.replaced is
  'הסיור שהיה בנכס לפני הפרסום: {initial_scene, scenes}; null = לא היה. ביטול הפרסום מחזיר אותו.';
