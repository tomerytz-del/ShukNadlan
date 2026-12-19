-- ============================================================================
-- דף מידע תכנוני: שימוש חוזר בכל המשרד
-- ============================================================================
-- עד כאן דף נשמר לסוכן/ת ולחלקה (‏20280122090000, ‏20280129090000), וחבר/ת
-- צוות שבדק/ה את אותה חלקה העלה/תה אותו שוב. החלטת תומר (18.12.2026): דף שמישהו
-- במשרד העלה משמש את כל הסוכנים הפעילים של אותו משרד.
--
-- * **הדף:** העדכני במשרד, לפי תאריך ההפקה שבדף (‏sheet->>'issued'), ואז לפי
--   מועד השמירה. בתיקו - של הסוכן/ת עצמו/ה. דף של עמית/ה מסומן ‏office = true.
-- * **השטח הבנוי:** רק מהשורה של הסוכן/ת עצמו/ה. הוא מה שהסוכן/ת הזין/ה, ולא
--   עובר בין סוכנים.
-- * **שמירת שטח בנוי על דף של עמית/ה:** הדף שמוצג מועתק לשורה של הסוכן/ת (גם כשיש
--   לו/ה שורה עם דף ישן יותר), ואז השטח נשמר. כך השטח הבנוי תמיד לצד הדף שהוזן מולו,
--   והמחשבון אינו עונה no_sheet על דף שרואים.
-- * **דף בלי תאריך הפקה** מדורג לפי יום השמירה, ולא מתחת לכל דף עם תאריך.
-- * סוכן/ת לא פעיל/ה, או של משרד אחר, אינו/ה מקור.
--
-- וחלקה לכתובת (‏planning_sheet_parcel_for_address): גבריאלה מקבלת כתובת, והדף
-- שמור לגוש ולחלקה. החלקה נלקחת מבדיקה שכבר רצה במשרד לאותה כתובת בדף /plan
-- (‏planning_links.result) - אותה חלקה שהדף הציג. לא ממטמון הכתובות ולא מעסקאות:
-- שם החלקה יכולה להיות השכנה (‏docs/govmap.md).
--
-- הכול ל-service_role בלבד, כמו קודם. ‏docs/govmap.md, "שימוש חוזר במשרד".
-- ============================================================================

-- הקריאה מחפשת לפי חלקה בכל המשרד, ולא לפי סוכן/ת: האינדקס הייחודי מתחיל ב-agent_id.
create index if not exists planning_sheets_parcel_idx on public.planning_sheets (gush, helka);

-- ---------------------------------------------------------------------------
-- מי במשרד: הסוכן/ת עצמו/ה, או סוכן/ת פעיל/ה של אותו משרד. כלל אחד לדף ולכתובת.
-- ---------------------------------------------------------------------------
create or replace function public._planning_same_office(p_agent uuid, p_other uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select p_other = p_agent
      or exists (select 1 from public.agency_members me, public.agency_members o
                  where me.id = p_agent and o.id = p_other and o.active
                    and me.agency_id is not null and o.agency_id = me.agency_id);
$$;

revoke all on function public._planning_same_office(uuid, uuid) from public, anon, authenticated;
grant execute on function public._planning_same_office(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- קריאה. אותו חוזה, ועוד office כשהדף של עמית/ה.
-- ---------------------------------------------------------------------------
create or replace function public.planning_sheet_agent_get(p_agent uuid, p_gush text, p_helka text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  with pool as (
    select s.*, (s.agent_id = p_agent) as mine
      from public.planning_sheets s
     where s.gush = ltrim(coalesce(p_gush, ''), '0')
       and s.helka = ltrim(coalesce(p_helka, ''), '0')
       and public._planning_same_office(p_agent, s.agent_id)
  ), best as (
    -- דף בלי תאריך הפקה (השורה לא נקראה) מדורג לפי יום השמירה, ולא מתחת לכל דף עם תאריך:
    -- אחרת העלאה טרייה כזו הייתה "נשמרת" ונעלמת מאחורי דף ישן של עמית/ה.
    select * from pool
     order by coalesce(sheet->>'issued', to_char(updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')) desc,
              mine desc, updated_at desc
     limit 1
  ), own as (
    select * from pool where mine
  )
  select jsonb_strip_nulls(jsonb_build_object(
           'sheet', b.sheet,
           'built_main', o.built_main, 'built_service', o.built_service,
           'saved_at', to_char(b.updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD'),
           'office', case when b.mine then null else true end))
    from best b left join own o on true;
$$;

comment on function public.planning_sheet_agent_get(uuid, text, text) is
  'הדף העדכני במשרד לחלקה (office = של עמית/ה), והשטח הבנוי של הסוכן/ת. null = אין. רק דרך planning-link והוובהוק.';

revoke all on function public.planning_sheet_agent_get(uuid, text, text) from public, anon, authenticated;
grant execute on function public.planning_sheet_agent_get(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- שמירה. כמו ב-20280129090000, ועוד: שטח בנוי על דף של עמית/ה מעתיק את הדף
-- שמוצג לסוכן/ת לשורה שלו/ה, כדי שהשטח יישמר לצד הדף שהוזן מולו.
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
  v_shown  jsonb;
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
    -- ישן יותר), הדף המוצג נכנס לשורה שלו/ה, וממשיכים לאותה בדיקה ושמירה של דף.
    v_shown := public.planning_sheet_agent_get(p_agent, v_gush, v_helka);
    if v_shown is null then return jsonb_build_object('status', 'no_sheet'); end if;
    if (v_shown->>'office')::boolean is true then
      p_sheet := v_shown->'sheet';
    end if;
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
  'שמירת זכויות בנייה מדף מידע תכנוני לסוכן/ת ולחלקה, אחרי בדיקה שהדף שייך לה. שטח בנוי על דף של עמית/ה מעתיק את הדף. רק דרך planning-link והוובהוק.';

revoke all on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.planning_sheet_agent_put(uuid, text, text, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- החלקה של כתובת, מבדיקה שכבר רצה במשרד בדף /plan. ‏null = לא נבדקה.
-- ---------------------------------------------------------------------------
create or replace function public.planning_sheet_parcel_for_address(p_agent uuid, p_city text,
                                                                    p_street text, p_house_number text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  -- ‏_planning_link_parcel: אותה קריאה של החלקה מהקישור (בלי אפסים מובילים) כמו בשמירת הדף
  select jsonb_build_object('gush', p.gush, 'helka', p.helka)
    from public.planning_links l
   cross join lateral public._planning_link_parcel(l) p
   where l.street is not null
     and btrim(l.house_number) = btrim(coalesce(p_house_number, ''))
     and public.street_name_key(l.street) = public.street_name_key(p_street)
     and public.city_id_for_name(btrim(coalesce(l.city, ''))) = public.city_id_for_name(btrim(coalesce(p_city, '')))
     and l.result->>'gush' is not null
     and p.gush is not null
     and public._planning_same_office(p_agent, l.agent_id)
   order by l.result_at desc nulls last
   limit 1;
$$;

comment on function public.planning_sheet_parcel_for_address(uuid, text, text, text) is
  'גוש וחלקה לכתובת, מבדיקה שהדף /plan כבר הריץ במשרד. null = לא נבדקה. רק דרך הוובהוק.';

revoke all on function public.planning_sheet_parcel_for_address(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.planning_sheet_parcel_for_address(uuid, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- "מה חדש": טיוטה. רק תומר מפרסם (הסקיל whats-new).
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'planning-sheet-office',
  'דף מידע תכנוני - פעם אחת לכל המשרד',
  E'דף מידע תכנוני שמישהו במשרד כבר העלה משמש מעכשיו את כל הצוות.\n\n• בודקים חלקה שעמית/ה כבר העלה לה דף - הזכויות מופיעות בדף הבדיקה ובכלי "מידע תכנוני על נכס", בלי להעלות שוב\n• שואלים את גבריאלה "כמה נשאר לבנות בגוש X חלקה Y" - והיא עונה בוואטסאפ מהדף השמור, עם התאריך שבו הופק\n• דף ישן משנה מקבל הערה שכדאי להפיק דף עדכני\n• השטח הבנוי שהזנת נשאר שלך\n\nבלי דף שמור - גבריאלה שולחת את הכפתור ומבקשת את ה-PDF.',
  'all',
  'accPlanning');
