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
-- * **סיור עם כמה קומות עובר כולו** (אותו tour_id), כמו בקישור לנכס. **קומה שנכשלה
--   היא שורה לבדה** ברשימה, ולכן גם כאן: ארכיון שלה אינו נוגע בסיור החי שלצדה.
-- * **דגם שעוד נקרא (draft / reading) אינו עובר, וגם לא הסיור שהוא קומה בו:** הוא
--   באמצע חיוב, ו-complete / fail עוד יגעו בו. דגם שנכשל והוחזר כן.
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
  v_arch  boolean := coalesce(p_archive, true);
  v_row   record;
  v_ids   uuid[];
  v_unpub uuid[];
  v_busy  boolean;
begin
  select agent_id, developer_id, tour_id, status into v_row
    from public.plan_models where id = p_model_id;
  if not found
     or not coalesce((v_agent is not null and v_row.agent_id = v_agent)
                  or (v_dev   is not null and v_row.developer_id = v_dev), false) then
    return jsonb_build_object('success', false, 'error', 'forbidden');
  end if;

  -- ההיקף, כמו שהרשימה מציגה אותו: דגם שנכשל הוא שורה לבדו (גם כשיש לו tour_id של סיור חי),
  -- וסיור הוא כל הקומות שלו שלא נכשלו. הנעילה: מה שנבדק כאן הוא מה שמתעדכן למטה.
  select array_agg(m.id), coalesce(array_agg(m.id) filter (where m.published), '{}'),
         coalesce(bool_or(m.status in ('draft', 'reading')), false)
    into v_ids, v_unpub, v_busy
    from (select id, published, status from public.plan_models
           where (id = p_model_id
                  or (v_row.status <> 'failed' and v_row.tour_id is not null
                      and tour_id = v_row.tour_id and status <> 'failed'))
             and agent_id is not distinct from v_row.agent_id
             and developer_id is not distinct from v_row.developer_id
             for update) m;

  -- קומה אחת שעוד נקראת עוצרת את כל הסיור: אחרת חלק מהקומות בארכיון וחלק לא
  if v_busy then
    return jsonb_build_object('success', false, 'error', 'model_in_progress');
  end if;

  update public.plan_models
     set archived_at = case when v_arch then coalesce(archived_at, now()) end,
         published   = case when v_arch then false else published end
   where id = any (v_ids);

  return jsonb_build_object(
    'success', true,
    'unpublished', case when v_arch then to_jsonb(v_unpub) else '[]'::jsonb end);
end;
$$;

revoke all on function public.plan_model_archive(uuid, boolean) from public, anon, authenticated;
grant execute on function public.plan_model_archive(uuid, boolean) to authenticated, service_role;
