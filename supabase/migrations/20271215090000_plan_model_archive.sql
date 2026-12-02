-- ============================================================================
-- plan_models.archived_at: ארכיון לסיורים התלת-ממדיים
--
-- רשימת "הדגמים שלי" ב-/tour3d רק גדלה: ניסיונות, דגמים שנכשלו והוחזרו, וסיורים של
-- נכסים שנמכרו נשארו בה לתמיד. מחיקה אינה הפתרון: דגם נקנה ב-₪49, ואין policy של
-- delete לבעלים בכוונה (20271129090000). ארכיון מסתיר בלי למחוק, ואפשר לשחזר.
--
-- * **העברה לארכיון מסירה מפרסום.** סיור בארכיון אינו ציבורי ואינו מופיע בדף הנכס
--   (שם התנאי הוא published). האילוץ למטה שומר על זה גם מול כפתור הפרסום שבעורך.
--   שחזור אינו מפרסם מחדש: הבעלים מפרסם/ת כשמתאים.
-- * **סיור עם כמה קומות עובר כולו** (אותו tour_id), כמו בקישור לנכס.
-- * **דגם שעוד נקרא (draft / reading) אינו עובר:** הוא באמצע חיוב, ו-complete / fail
--   עוד יגעו בו. דגם שנכשל והוחזר כן.
-- * **הקישור לנכס נשמר,** כדי ששחזור ופרסום יחזירו את הסיור לדף הנכס.
-- * **הכתיבה רק דרך plan_model_archive:** הדפדפן אינו מקבל update על העמודה, והבעלות
--   נבדקת מה-JWT, לסוכן/ת וליזם כאחד.
-- * הפונקציה מחזירה את הדגמים שהוסרו מפרסום, כדי שהדף ימחק את תמונות השער שלהם
--   מהדלי הציבורי plan-posters (דרך plan-model).
--
-- הקובץ אידמפוטנטי.
-- ============================================================================
alter table public.plan_models add column if not exists archived_at timestamptz;

comment on column public.plan_models.archived_at is
  'מתי הבעלים העביר/ה את הסיור לארכיון (null = פעיל). סיור בארכיון אינו מפורסם. נכתב רק דרך plan_model_archive.';

-- הרשאת עמודות היא לפי תפקיד: הבעלים קורא/ת את העמודה ברשימה שלו/ה. ל-anon אין בה צורך,
-- כי סיור בארכיון אינו מפורסם ולכן אינו נקרא לגולש.
grant select (archived_at) on table public.plan_models to authenticated;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'plan_models_archived_unpublished'
                    and conrelid = 'public.plan_models'::regclass) then
    alter table public.plan_models
      add constraint plan_models_archived_unpublished check (archived_at is null or not published);
  end if;
end $$;

create or replace function public.plan_model_archive(p_model_id uuid, p_archive boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent uuid := (select public.current_agent_id());
  v_dev   uuid := (select public.current_developer_id());
  v_row   record;
  v_unpub uuid[];
begin
  select agent_id, developer_id, tour_id, status into v_row
    from public.plan_models where id = p_model_id;
  if not found
     or not coalesce((v_agent is not null and v_row.agent_id = v_agent)
                  or (v_dev   is not null and v_row.developer_id = v_dev), false) then
    return jsonb_build_object('success', false, 'error', 'forbidden');
  end if;
  if v_row.status in ('draft', 'reading') then
    return jsonb_build_object('success', false, 'error', 'model_in_progress');
  end if;

  -- for update: הרשימה של מה שהיה מפורסם והעדכון רואים אותן שורות
  select coalesce(array_agg(m.id) filter (where m.published), '{}') into v_unpub
    from (select id, published from public.plan_models
           where (id = p_model_id or (v_row.tour_id is not null and tour_id = v_row.tour_id))
             and agent_id is not distinct from v_row.agent_id
             and developer_id is not distinct from v_row.developer_id
             and status not in ('draft', 'reading')
             for update) m;

  update public.plan_models
     set archived_at = case when coalesce(p_archive, true) then coalesce(archived_at, now()) end,
         published   = case when coalesce(p_archive, true) then false else published end
   where (id = p_model_id or (v_row.tour_id is not null and tour_id = v_row.tour_id))
     and agent_id is not distinct from v_row.agent_id
     and developer_id is not distinct from v_row.developer_id
     and status not in ('draft', 'reading');

  return jsonb_build_object(
    'success', true,
    'unpublished', case when coalesce(p_archive, true) then to_jsonb(v_unpub) else '[]'::jsonb end);
end;
$$;

revoke all on function public.plan_model_archive(uuid, boolean) from public, anon, authenticated;
grant execute on function public.plan_model_archive(uuid, boolean) to authenticated, service_role;
