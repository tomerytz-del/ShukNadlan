-- ============================================================================
-- זכויות בנייה מדף מידע תכנוני: גם מה-CRM, לפי סוכן/ת וחלקה
-- ============================================================================
-- עד כאן הדף נשמר רק דרך קישור של /plan (‏planning_link_sheet). כלי "מידע
-- תכנוני על נכס" ב-CRM בודק חלקה בלי קישור, ולכן הלוגיקה עוברת לשתי פונקציות
-- שהמפתח שלהן הוא הסוכן/ת והחלקה, ושתי הפונקציות של הקישור נעשות עטיפה דקה
-- מעליהן. כך יש בדיקת "הדף שייך לחלקה" אחת, ולא שתיים שיתפצלו.
--
-- אותה טבלה ואותה שורה: דף שהועלה מהקישור מופיע ב-CRM, ולהפך.
--
-- מי הסוכן/ת - מחליט/ה planning-link מה-JWT (‏agency_members.user_id). הפונקציות
-- כאן הן ל-service_role בלבד, ואינן קוראות auth.uid().
-- ‏docs/govmap.md, "זכויות בנייה מדף מידע תכנוני".
-- ============================================================================

-- ---------------------------------------------------------------------------
-- קריאה. ‏null = אין חלקה תקינה, או שאין דף שמור.
-- ---------------------------------------------------------------------------
create or replace function public.planning_sheet_agent_get(p_agent uuid, p_gush text, p_helka text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
           'sheet', s.sheet, 'built_main', s.built_main, 'built_service', s.built_service,
           'saved_at', to_char(s.updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')))
    from public.planning_sheets s
   where s.agent_id = p_agent
     -- בלי אפסים מובילים, כמו ב-_planning_link_parcel: "016658" ו-16658 הם אותו גוש
     and s.gush = ltrim(coalesce(p_gush, ''), '0')
     and s.helka = ltrim(coalesce(p_helka, ''), '0');
$$;

comment on function public.planning_sheet_agent_get(uuid, text, text) is
  'הדף השמור של הסוכן/ת לחלקה, או null. רק דרך planning-link.';

revoke all on function public.planning_sheet_agent_get(uuid, text, text) from public, anon, authenticated;
grant execute on function public.planning_sheet_agent_get(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- שמירה. מחזירה { status }:
--   saved        נשמר (או הוחלף)
--   no_parcel    הגוש או החלקה אינם מספר תקין
--   mismatch     הדף של חלקה אחרת (מוחזרים גם הגוש והחלקות שבדף)
--   no_sheet     נשלח רק שטח בנוי, ואין דף שמור לעדכן
--   bad_sheet    הרשומה אינה במבנה שהליבה מפיקה
--
-- ‏p_sheet null = מעדכנים רק את השטח הבנוי. ‏p_built הוא { main, service };
-- מפתח שחסר בו אינו נוגע בערך השמור, ו-null מפורש מוחק אותו.
-- הגוף הוא זה של planning_link_sheet מ-20280122090000, בלי הקישור.
-- ---------------------------------------------------------------------------
create or replace function public.planning_sheet_agent_put(p_agent uuid, p_gush text, p_helka text,
                                                           p_sheet jsonb, p_built jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_gush   text := ltrim(coalesce(p_gush, ''), '0');
  v_helka  text := ltrim(coalesce(p_helka, ''), '0');
  v_land   jsonb;
  v_main   numeric;
  v_serv   numeric;
  v_set_m  boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'main';
  v_set_s  boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'service';
  v_n      int;
begin
  if p_agent is null or v_gush !~ '^\d{1,7}$' or v_helka !~ '^\d{1,5}$' then
    return jsonb_build_object('status', 'no_parcel');
  end if;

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
     where t.agent_id = p_agent and t.gush = v_gush and t.helka = v_helka;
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
  if coalesce(v_land->>'gush', '') <> v_gush
     or not exists (select 1 from jsonb_array_elements_text(v_land->'parcels') e where e = v_helka) then
    return jsonb_build_object('status', 'mismatch',
      'sheet_gush', left(v_land->>'gush', 7), 'sheet_parcels', v_land->'parcels');
  end if;

  insert into public.planning_sheets as t (agent_id, gush, helka, sheet, built_main, built_service)
  values (p_agent, v_gush, v_helka, p_sheet, v_main, v_serv)
  on conflict (agent_id, gush, helka) do update set
    sheet = excluded.sheet,
    built_main    = case when v_set_m then excluded.built_main else t.built_main end,
    built_service = case when v_set_s then excluded.built_service else t.built_service end,
    updated_at = now();
  return jsonb_build_object('status', 'saved');
end;
$$;

comment on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) is
  'שמירת זכויות בנייה מדף מידע תכנוני לסוכן/ת ולחלקה, אחרי בדיקה שהדף שייך לה. רק דרך planning-link.';

revoke all on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- הקישור: אותן שתי פונקציות ואותו חוזה, מעכשיו עטיפה. ‏null = אין קישור או שפג.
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
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into v from public.planning_links l where l.id = p_id and l.expires_at > now();
  if v.id is null then return null; end if;
  select * into p from public._planning_link_parcel(v);
  if p.gush is null then return null; end if;
  return public.planning_sheet_agent_get(v.agent_id, p.gush, p.helka);
end;
$$;

revoke all on function public.planning_link_sheet_get(text) from public, anon, authenticated;
grant execute on function public.planning_link_sheet_get(text) to service_role;

create or replace function public.planning_link_sheet(p_id text, p_sheet jsonb, p_built jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v public.planning_links;
  p record;
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' then return null; end if;
  -- הנעילה על הקישור נשארת: שתי שמירות מאותו דף אינן מתחרות
  select * into v from public.planning_links l where l.id = p_id and l.expires_at > now() for update;
  if v.id is null then return null; end if;
  select * into p from public._planning_link_parcel(v);
  if p.gush is null then return jsonb_build_object('status', 'no_parcel'); end if;
  return public.planning_sheet_agent_put(v.agent_id, p.gush, p.helka, p_sheet, p_built);
end;
$$;

revoke all on function public.planning_link_sheet(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.planning_link_sheet(text, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- "מה חדש": טיוטה. רק תומר מפרסם (הסקיל whats-new).
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'planning-sheet-crm',
  'זכויות בנייה גם ב"מידע תכנוני על נכס"',
  E'בכלי "מידע תכנוני על נכס" אפשר מעכשיו לראות גם כמה מותר לבנות בחלקה, בלי לעבור דרך גבריאלה.\n\n• בודקים חלקה בעפולה, ומעלים את דף המידע התכנוני שהופק באתר העירייה (PDF)\n• מקבלים אחוזי בנייה, תכסית, קומות, גובה וקווי בניין, ומאיזו תוכנית כל נתון\n• מזינים את השטח הבנוי, ורואים כמה נשאר לבנות\n• דף שהועלה כאן מופיע גם בדף שגבריאלה שולחת, ולהפך\n\nכרגע לחלקות בעפולה.',
  'all',
  'accPlanning');
