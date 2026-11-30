-- סיור תלת-ממדי: כמה קומות של אותו נכס (29.11.2026, החלטת תומר).
-- כל קומה היא דגם נפרד (קובץ משלה, ₪49 משלה), וקומות של אותו נכס חולקות tour_id.
-- tour_id ריק = דגם בודד. הדגם הראשון שמוסיפים לו קומה מקבל tour_id = ה-id שלו.
-- אידמפוטנטית. אין פונקציה חדשה: הקומה נקבעת בפונקציית ה-Edge (service_role) אחרי החיוב.

alter table public.plan_models add column if not exists tour_id     uuid;
alter table public.plan_models add column if not exists floor_no    integer not null default 0;
alter table public.plan_models add column if not exists floor_label text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'plan_models_floor_label_len') then
    alter table public.plan_models add constraint plan_models_floor_label_len
      check (floor_label is null or char_length(btrim(floor_label)) between 1 and 40);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'plan_models_floor_no_range') then
    alter table public.plan_models add constraint plan_models_floor_no_range
      check (floor_no between 0 and 30);
  end if;
end $$;

create index if not exists plan_models_tour_idx on public.plan_models (tour_id) where tour_id is not null;

comment on column public.plan_models.tour_id is
  'קבוצת קומות של אותו נכס. ריק = דגם בודד. נקבע רק בפונקציית plan-model (service_role).';

-- הצופה צריך לדעת אילו קומות יש לסיור (תוספת לגרנט העמודות הקיים; select בלבד, בלי update)
grant select (tour_id, floor_no, floor_label) on table public.plan_models to anon, authenticated;

-- הנעילה: אין צורך לגעת ב-plan_models_guard. update לדפדפן מוענק לעמודות בשם בלבד
-- (name, model, settings, views, lights, published), ושלוש העמודות החדשות מחוץ לרשימה.
-- שתי קומות באותו סיור אינן באותו מספר. מחוץ לאינדקס: קומה שנכשלה (הוחזרה), כדי שניסיון חוזר יוכל לחזור על המספר.
-- שתי הוספות במקביל לאותו נכס: אחת נכשלת בקול, והפונקציה מחזירה את החיוב.
create unique index if not exists plan_models_tour_floor_key
  on public.plan_models (tour_id, floor_no) where tour_id is not null and status <> 'failed';
