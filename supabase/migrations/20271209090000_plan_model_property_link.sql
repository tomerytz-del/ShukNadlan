-- סיור תלת-ממדי בדף הנכס (30.11.2026): קישור בין דגם לנכס.
-- property_id ריק = סיור שאינו קשור לנכס. דגם שפורסם וקשור לנכס מוצג בדף הנכס במקום ההדמיות.
-- הדפדפן אינו כותב את העמודה (update מוענק לעמודות בשם בלבד, והיא מחוץ לרשימה). היא נקבעת
-- בפונקציית שירות עתידית או בנתונים, אחרי בדיקת בעלות על שניהם. אידמפוטנטית.

alter table public.plan_models
  add column if not exists property_id uuid references public.properties(id) on delete set null;

create index if not exists plan_models_property_idx
  on public.plan_models (property_id) where property_id is not null;

comment on column public.plan_models.property_id is
  'הנכס שהסיור שייך לו. קריאה ציבורית (דגם מפורסם בלבד, ה-policy הקיים), כתיבה רק מהשרת.';

-- הצופה בדף הנכס שואל "איזה דגם מפורסם יש לנכס הזה"
grant select (property_id) on table public.plan_models to anon, authenticated;
