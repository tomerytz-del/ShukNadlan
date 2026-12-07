-- ============================================================================
-- דף מידע תכנוני של הוועדה: זכויות הבנייה שהסוכן/ת העלה/תה לדף /plan
--
-- ## למה
--
-- דף הבדיקה (/plan) יודע לומר איזו תוכנית חלה על חלקה, ולא כמה מותר לבנות
-- בה: האחוזים, התכסית וקווי הבניין כתובים בתקנון, ואין להם מקור פתוח שמכונה
-- קוראת. המקור היחיד שכן נושא אותם בשורות קבועות הוא "דף מידע תכנוני" שהוועדה
-- המקומית מפיקה לפי סעיף 119א. הסוכן/ת מפיק/ה אותו באתר העירייה ומעלה אותו
-- לדף; הדפדפן קורא את הטקסט (assets/planning-sheet-core.js) ושולח לכאן את
-- השדות שחולצו. הקובץ עצמו אינו עולה ואינו נשמר.
--
-- ## מה נשמר
--
-- שורה אחת לסוכן/ת ולחלקה (החלטת תומר, 7.12.2026: הדף נשמר לשימוש חוזר של
-- אותו/ה סוכן/ת). קישור חדש לאותה חלקה מציג את הזכויות בלי העלאה נוספת, ודף
-- חדש מחליף את הקודם. לצדן השטח הבנוי שהסוכן/ת הזין/ה מההיתר (עיקרי ושירות),
-- כדי שהחישוב "כמה נשאר" לא יתאפס בכל פתיחה. ריק אינו אפס: בלי שטח בנוי אין
-- "נשאר".
--
-- **אין כאן שמות או טלפונים של עובדי הוועדה.** הליבה חותכת את הדף לפני "פרטי
-- עורך המידע", ו-planning-link/sheet.ts מעבירה רק רשימה סגורה של שדות.
--
-- ## ההרשאות
--
-- כמו planning_links: הטבלה והפונקציות ל-service_role בלבד. הדף מדבר רק עם
-- planning-link, והקישור הוא ההרשאה. הפונקציה בודקת שהדף שייך לחלקה של
-- הקישור (גוש, ואחת מחלקות המגרש) - דף של חלקה אחרת אינו נשמר.
--
-- ## ומחיקת חשבון
--
-- agent_account_erase מוחקת את planning_links של הסוכן/ת ומשאירה את שורת
-- agency_members בלי פרטים, ולכן on delete cascade לבדו אינו מספיק. במקום
-- לכתוב מחדש את פונקציית המחיקה (רשימה סגורה שגם PR אחר נוגע בה), טריגר על
-- planning_links: כשנמחק הקישור האחרון של סוכן/ת, נמחקים גם הדפים שלו/ה.
-- ============================================================================

create table if not exists public.planning_sheets (
  id            uuid        primary key default gen_random_uuid(),
  agent_id      uuid        not null references public.agency_members(id) on delete cascade,
  gush          text        not null,
  helka         text        not null,
  sheet         jsonb       not null,
  issued        date,
  built_main    numeric,
  built_service numeric,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.planning_sheets'::regclass
                    and conname = 'planning_sheets_parcel_chk') then
    alter table public.planning_sheets add constraint planning_sheets_parcel_chk
      check (gush ~ '^\d{1,7}$' and helka ~ '^\d{1,5}$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.planning_sheets'::regclass
                    and conname = 'planning_sheets_sheet_chk') then
    alter table public.planning_sheets add constraint planning_sheets_sheet_chk
      check (jsonb_typeof(sheet) = 'object' and length(sheet::text) < 20000);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.planning_sheets'::regclass
                    and conname = 'planning_sheets_built_chk') then
    alter table public.planning_sheets add constraint planning_sheets_built_chk
      check ((built_main is null or built_main between 0 and 1000000)
         and (built_service is null or built_service between 0 and 1000000));
  end if;
end $$;

create unique index if not exists planning_sheets_agent_parcel_uidx
  on public.planning_sheets (agent_id, gush, helka);

comment on table public.planning_sheets is
  'זכויות בנייה שחולצו מדף מידע תכנוני שסוכן/ת העלה/תה ל-/plan. שורה לסוכן/ת ולחלקה. רק דרך planning_link_sheet. docs/govmap.md.';

alter table public.planning_sheets enable row level security;
revoke all on table public.planning_sheets from public, anon, authenticated;
grant select, insert, update, delete on table public.planning_sheets to service_role;

-- ---------------------------------------------------------------------------
-- החלקה של קישור: מה שגבריאלה ביקשה (גוש וחלקה), או מה שהדף מצא לכתובת.
-- פנימית. ‏null בשני השדות = הקישור עוד לא יודע חלקה.
-- ---------------------------------------------------------------------------
create or replace function public._planning_link_parcel(p_link public.planning_links,
                                                        out gush text, out helka text)
language sql
immutable
set search_path to ''
as $$
  select case when g ~ '^\d{1,7}$' and h ~ '^\d{1,5}$' then g end,
         case when g ~ '^\d{1,7}$' and h ~ '^\d{1,5}$' then h end
    from (select coalesce(nullif(p_link.gush, ''), p_link.result->>'gush', '')  as g,
                 coalesce(nullif(p_link.helka, ''), p_link.result->>'helka', '') as h) t;
$$;

revoke all on function public._planning_link_parcel(public.planning_links) from public, anon, authenticated;
grant execute on function public._planning_link_parcel(public.planning_links) to service_role;

-- ---------------------------------------------------------------------------
-- קריאה - הדף, בפתיחה ואחרי שהבדיקה הסתיימה. ‏null = אין קישור, אין חלקה,
-- או שהסוכן/ת עוד לא העלה/תה דף לחלקה הזו.
-- ---------------------------------------------------------------------------
create or replace function public.planning_link_sheet_get(p_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v public.planning_links;
  p record;
  s public.planning_sheets;
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into v from public.planning_links l where l.id = p_id and l.expires_at > now();
  if v.id is null then return null; end if;
  select * into p from public._planning_link_parcel(v);
  if p.gush is null then return null; end if;
  select * into s from public.planning_sheets t
   where t.agent_id = v.agent_id and t.gush = p.gush and t.helka = p.helka;
  if s.id is null then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'sheet', s.sheet, 'built_main', s.built_main, 'built_service', s.built_service,
    'saved_at', to_char(s.updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')));
end;
$$;

comment on function public.planning_link_sheet_get(text) is
  'הדף השמור של הסוכן/ת לחלקה של הקישור, או null. רק דרך planning-link.';

revoke all on function public.planning_link_sheet_get(text) from public, anon, authenticated;
grant execute on function public.planning_link_sheet_get(text) to service_role;

-- ---------------------------------------------------------------------------
-- שמירה - הדף, דרך planning-link. מחזירה { status }:
--   saved        נשמר (או הוחלף)
--   no_parcel    הקישור עוד לא יודע חלקה - הבדיקה לא הסתיימה או לא מצאה
--   mismatch     הדף של חלקה אחרת (מוחזרים גם הגוש והחלקות שבדף)
--   no_sheet     נשלח רק שטח בנוי, ואין דף שמור לעדכן
--   bad_sheet    הרשומה אינה במבנה שהליבה מפיקה
-- ‏null = אין קישור כזה או שפג.
--
-- ‏p_sheet null = מעדכנים רק את השטח הבנוי. ‏p_built הוא { main, service };
-- מפתח שחסר בו אינו נוגע בערך השמור, ו-null מפורש מוחק אותו.
-- ---------------------------------------------------------------------------
create or replace function public.planning_link_sheet(p_id text, p_sheet jsonb, p_built jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v        public.planning_links;
  p        record;
  v_land   jsonb;
  v_issued date;
  v_main   numeric;
  v_serv   numeric;
  v_set_m  boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'main';
  v_set_s  boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'service';
  v_n      int;
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into v from public.planning_links l where l.id = p_id and l.expires_at > now() for update;
  if v.id is null then return null; end if;
  select * into p from public._planning_link_parcel(v);
  if p.gush is null then return jsonb_build_object('status', 'no_parcel'); end if;

  if v_set_m and jsonb_typeof(p_built->'main') = 'number' then v_main := (p_built->>'main')::numeric; end if;
  if v_set_s and jsonb_typeof(p_built->'service') = 'number' then v_serv := (p_built->>'service')::numeric; end if;
  if v_main not between 0 and 1000000 or v_serv not between 0 and 1000000 then
    return jsonb_build_object('status', 'bad_sheet');
  end if;

  if p_sheet is null or jsonb_typeof(p_sheet) = 'null' then
    update public.planning_sheets t
       set built_main    = case when v_set_m then v_main else t.built_main end,
           built_service = case when v_set_s then v_serv else t.built_service end,
           updated_at = now()
     where t.agent_id = v.agent_id and t.gush = p.gush and t.helka = p.helka;
    get diagnostics v_n = row_count;
    return jsonb_build_object('status', case when v_n > 0 then 'saved' else 'no_sheet' end);
  end if;

  v_land := p_sheet->'land';
  -- ‏is distinct from ולא <>: מפתח שחסר נותן null, ו-null <> 'array' אינו true.
  if jsonb_typeof(p_sheet) <> 'object' or length(p_sheet::text) >= 20000
     or jsonb_typeof(v_land) is distinct from 'object'
     or jsonb_typeof(v_land->'parcels') is distinct from 'array'
     or jsonb_typeof(p_sheet->'rights') is distinct from 'object' then
    return jsonb_build_object('status', 'bad_sheet');
  end if;

  -- הדף שייך לחלקה? מגרש יכול לכלול כמה חלקות, ודי שאחת מהן היא שלנו.
  if coalesce(v_land->>'gush', '') <> p.gush
     or not exists (select 1 from jsonb_array_elements_text(v_land->'parcels') e where e = p.helka) then
    return jsonb_build_object('status', 'mismatch',
      'sheet_gush', left(v_land->>'gush', 7), 'sheet_parcels', v_land->'parcels',
      'gush', p.gush, 'helka', p.helka);
  end if;

  if coalesce(p_sheet->>'issued', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    begin
      v_issued := (p_sheet->>'issued')::date;
    exception when others then
      v_issued := null;
    end;
  end if;

  insert into public.planning_sheets as t (agent_id, gush, helka, sheet, issued, built_main, built_service)
  values (v.agent_id, p.gush, p.helka, p_sheet, v_issued, v_main, v_serv)
  on conflict (agent_id, gush, helka) do update set
    sheet = excluded.sheet, issued = excluded.issued,
    built_main    = case when v_set_m then excluded.built_main else t.built_main end,
    built_service = case when v_set_s then excluded.built_service else t.built_service end,
    updated_at = now();
  return jsonb_build_object('status', 'saved');
end;
$$;

comment on function public.planning_link_sheet(text, jsonb, jsonb) is
  'שמירת זכויות בנייה מדף מידע תכנוני לחלקה של הקישור, אחרי בדיקה שהדף שייך לה. רק דרך planning-link.';

revoke all on function public.planning_link_sheet(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.planning_link_sheet(text, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- מחיקת חשבון: כשנמחק הקישור האחרון של סוכן/ת, הדפים שלו/ה נמחקים איתו.
-- ---------------------------------------------------------------------------
create or replace function public.planning_sheets_follow_links()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  delete from public.planning_sheets s
   where s.agent_id = old.agent_id
     and not exists (select 1 from public.planning_links l where l.agent_id = old.agent_id);
  return null;
end;
$$;

revoke all on function public.planning_sheets_follow_links() from public, anon, authenticated;
grant execute on function public.planning_sheets_follow_links() to service_role;

drop trigger if exists planning_links_drop_sheets on public.planning_links;
create trigger planning_links_drop_sheets
  after delete on public.planning_links
  for each row execute function public.planning_sheets_follow_links();
