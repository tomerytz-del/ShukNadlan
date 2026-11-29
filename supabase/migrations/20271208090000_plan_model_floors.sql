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

-- הנעילה: הדפדפן אינו משנה קבוצה או מספר קומה (אחרת אפשר לצרף דגם של אחר/ת לסיור שלי)
create or replace function public.plan_models_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if old.status <> 'ready' then
    raise exception 'אפשר לערוך את הדגם רק אחרי שהוא מוכן'
      using errcode = '42501';
  end if;

  if new.owner_kind       is distinct from old.owner_kind
  or new.agent_id         is distinct from old.agent_id
  or new.developer_id     is distinct from old.developer_id
  or new.project_id       is distinct from old.project_id
  or new.status           is distinct from old.status
  or new.mirrored_from    is distinct from old.mirrored_from
  or new.source_plan_path is distinct from old.source_plan_path
  or new.renders_included is distinct from old.renders_included
  or new.renders_used     is distinct from old.renders_used
  or new.amount_charged   is distinct from old.amount_charged
  or new.tour_id          is distinct from old.tour_id
  or new.floor_no         is distinct from old.floor_no
  or new.floor_label      is distinct from old.floor_label
  or new.created_at       is distinct from old.created_at then
    raise exception 'אי אפשר לשנות כאן בעלות, סטטוס, חיוב, קומה או מונה הדמיות'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
