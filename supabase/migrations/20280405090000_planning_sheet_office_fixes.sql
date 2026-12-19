-- דף מידע תכנוני במשרד - שני תיקונים אחרי 20280401090000 (סקירת PR #1675).
--
-- 1. סוכן/ת שהושבת/ה (active = false) ומחזיק/ה קישור /plan?k= שעדיין בתוקף ראה/תה דפים חדשים
--    של עמיתים במשרד הקודם: ‏_planning_same_office בדקה רק את העמית/ה. עכשיו גם את המבקש/ת.
--    השורות של הסוכן/ת עצמו/ה נשארות שלו/ה (p_other = p_agent).
-- 2. דף בלי תאריך הפקה מדורג לפי updated_at, והזנת שטח בנוי קידמה אותו ל-now() - כך דף ישן
--    עקף דף חדש יותר של עמית/ה. עכשיו updated_at הוא זמן הדף: הזנת שטח בנוי אינה נוגעת בו,
--    שמירה חוזרת של אותו דף אינה נוגעת בו, והעתקת דף של עמית/ה נושאת את הזמן שלו.
--    ו-issued ריק נחשב חסר (nullif).
--    אין backfill: שורה שקודמה בעבר אינה נושאת את זמן הדף המקורי בשום מקום. נבדק במסד לפני
--    המיזוג (19.12.2026): שתי השורות הקיימות נושאות issued, ולכן אף אחת אינה מדורגת לפי updated_at.
--
-- הדירוג עבר לפונקציה אחת (_planning_sheet_best) שגם הקריאה וגם השמירה משתמשות בה.

create or replace function public._planning_same_office(p_agent uuid, p_other uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select p_other = p_agent
      or exists (select 1 from public.agency_members me, public.agency_members o
                  where me.id = p_agent and o.id = p_other and me.active and o.active
                    and me.agency_id is not null and o.agency_id = me.agency_id);
$$;

revoke all on function public._planning_same_office(uuid, uuid) from public, anon, authenticated;
grant execute on function public._planning_same_office(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- הדף שמוצג לחלקה במשרד. גוש וחלקה כבר מנורמלים.
-- ---------------------------------------------------------------------------
create or replace function public._planning_sheet_best(p_agent uuid, p_gush text, p_helka text)
returns table (sheet jsonb, updated_at timestamptz, mine boolean)
language sql
stable
security definer
set search_path to ''
as $$
  -- דף בלי תאריך הפקה מדורג לפי יום השמירה, ולא מתחת לכל דף עם תאריך:
  -- אחרת העלאה טרייה כזו הייתה "נשמרת" ונעלמת מאחורי דף ישן של עמית/ה.
  select s.sheet, s.updated_at, (s.agent_id = p_agent)
    from public.planning_sheets s
   where s.gush = p_gush and s.helka = p_helka
     and public._planning_same_office(p_agent, s.agent_id)
   order by coalesce(nullif(s.sheet->>'issued', ''),
                     to_char(s.updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')) desc,
            (s.agent_id = p_agent) desc, s.updated_at desc
   limit 1;
$$;

revoke all on function public._planning_sheet_best(uuid, text, text) from public, anon, authenticated;
grant execute on function public._planning_sheet_best(uuid, text, text) to service_role;

create or replace function public.planning_sheet_agent_get(p_agent uuid, p_gush text, p_helka text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  with g as (
    select ltrim(coalesce(p_gush, ''), '0') as gush, ltrim(coalesce(p_helka, ''), '0') as helka
  )
  select jsonb_strip_nulls(jsonb_build_object(
           'sheet', b.sheet,
           'built_main', o.built_main, 'built_service', o.built_service,
           'saved_at', to_char(b.updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD'),
           'office', case when b.mine then null else true end))
    from g
    cross join lateral public._planning_sheet_best(p_agent, g.gush, g.helka) b
    left join public.planning_sheets o
      on o.agent_id = p_agent and o.gush = g.gush and o.helka = g.helka;
$$;

revoke all on function public.planning_sheet_agent_get(uuid, text, text) from public, anon, authenticated;
grant execute on function public.planning_sheet_agent_get(uuid, text, text) to service_role;

create or replace function public.planning_sheet_agent_put(p_agent uuid, p_gush text, p_helka text,
                                                           p_sheet jsonb, p_built jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_gush     text := ltrim(coalesce(p_gush, ''), '0');
  v_helka    text := ltrim(coalesce(p_helka, ''), '0');
  v_land     jsonb;
  v_main     numeric;
  v_serv     numeric;
  v_set_m    boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'main';
  v_set_s    boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'service';
  v_n        int;
  v_found    boolean;
  v_mine     boolean;
  v_sheet_at timestamptz;   -- זמן הדף כשמעתיקים דף של עמית/ה; null = דף שהועלה עכשיו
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
    -- השטח הבנוי נשמר לצד הדף שהסוכן/ת רואה. כשזה דף של עמית/ה (גם כשיש לו/ה שורה עם דף
    -- ישן יותר), הדף המוצג נכנס לשורה שלו/ה עם הזמן שלו, וממשיכים לאותה בדיקה ושמירה.
    select true, b.mine, b.sheet, b.updated_at into v_found, v_mine, p_sheet, v_sheet_at
      from public._planning_sheet_best(p_agent, v_gush, v_helka) b;
    if v_found is null then return jsonb_build_object('status', 'no_sheet'); end if;
    if v_mine then
      -- שטח בנוי בלבד: updated_at הוא זמן הדף, ולכן לא נוגעים בו.
      update public.planning_sheets t
         set built_main    = case when v_set_m then v_main else t.built_main end,
             built_service = case when v_set_s then v_serv else t.built_service end
       where t.agent_id = p_agent and t.gush = v_gush and t.helka = v_helka;
      get diagnostics v_n = row_count;
      return jsonb_build_object('status', case when v_n > 0 then 'saved' else 'no_sheet' end);
    end if;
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

  insert into public.planning_sheets as t (agent_id, gush, helka, sheet, built_main, built_service, updated_at)
  values (p_agent, v_gush, v_helka, p_sheet, v_main, v_serv, coalesce(v_sheet_at, now()))
  on conflict (agent_id, gush, helka) do update set
    sheet = excluded.sheet,
    built_main    = case when v_set_m then excluded.built_main else t.built_main end,
    built_service = case when v_set_s then excluded.built_service else t.built_service end,
    -- אותו דף שנשמר שוב אינו נעשה "חדש" בדירוג
    updated_at = case when t.sheet is distinct from excluded.sheet then excluded.updated_at
                      else t.updated_at end;
  return jsonb_build_object('status', 'saved');
end;
$$;

comment on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) is
  'שמירת זכויות בנייה מדף מידע תכנוני לסוכן/ת ולחלקה, אחרי בדיקה שהדף שייך לה. שטח בנוי על דף של עמית/ה מעתיק את הדף עם הזמן שלו. updated_at = זמן הדף. רק דרך planning-link והוובהוק.';

revoke all on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) to service_role;
