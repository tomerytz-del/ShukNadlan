-- פתיח הסיור (10.12.2026, פיילוט): מעוף רחפן קצר סביב הבניין, עצירה על החזית
-- וזום אל הקומה של הדירה. docs/virtual-tour-360.md, "פתיח הסיור".
--
-- intro הוא אובייקט אחד לנכס:
--   { video, video_sm, still, still_sm, label, target: { x, y, w, h } }
-- הקבצים רק ב-/assets/tour-pano/ (נבדק ב-sanitizeTourIntro בדף), והיעד באחוזים
-- מתמונת החזית. העמודה יורשת את ה-RLS ואת ההרשאות של הטבלה: קריאה למודעה פעילה,
-- כתיבה לסוכן/ת של הנכס.
alter table public.property_virtual_tours
  add column if not exists intro jsonb;

comment on column public.property_virtual_tours.intro is
  'פתיח הסיור: וידאו רחפן, תמונת חזית ויעד הזום לקומה (אחוזים). docs/virtual-tour-360.md';
