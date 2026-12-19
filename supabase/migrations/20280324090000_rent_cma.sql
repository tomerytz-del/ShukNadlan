-- ============================================================================
-- דוח CMA לשכירות: השוואה למחירים מבוקשים (17.12.2026)
--
-- עד היום agent_cma_report החזירה rent_not_supported לנכס להשכרה: מאגר
-- העסקאות הוא מאגר מכר, ואין בו חוזי שכירות. בסריקה של גבריאלה (16.12) עלתה
-- בקשה לדוח על מפעל להשכרה במבואות הגלבוע - "האם דמי השכירות שמבקשים גבוהים".
--
-- הדוח לשכירות משווה **למחירים מבוקשים**: מודעות שכירות פעילות באתר
-- (properties) ובלוחות (listing_inventory, יד2 ומדלן). זה לא מחיר שנחתם, והדוח
-- אומר את זה (basis = 'asking'). אותו כלל כמו בדוח המכר: מתחת לסף
-- (cma_min_comparables) אין חציון ואין טווח - המסד אינו מחזיר אותם - והרשימה
-- עדיין מוצגת.
--
-- מגורים: שכ"ד חודשי, אותו סוג (board_listing_kind: דירה / גן / גג / בית),
-- חדרים ±0.5, שכונה ואז עיר, ואז ±1 ובלי סינון חדרים.
-- מסחרי: ₪ למ"ר לחודש, אותה קבוצה (תעשייה ולוגיסטיקה / משרדים / חנויות /
-- אולמות), היישוב, השוק המקומי (cities.market_slug) והאזור (cities.area_id), ואז
-- כל המסחרי. לא לפי מרחק: ל-cities אין קואורדינטות (2 מתוך 1,317 ב-17.12.2026),
-- ול-listing_inventory אין פין.
-- מודעה מהלוח שיש לה תאומה באתר (אותה עיר, אותו מחיר, אותו שטח) נספרת פעם אחת.
--
-- agent_cma_report ו-agent_cma_report_full הועתקו מ-20270819090000 ומ-
-- 20271105090000; md5(prosrc) שלהן נבדק מול הפרודקשן ב-17.12.2026. docs/cma.md,
-- "דוח לשכירות".
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. שכ"ד חודשי ו-₪ למ"ר משורת נכס באתר
--
-- החודשי הוא price_total - העמודה המחושבת שהיא "המחיר להשוואה" באתר
-- (docs/price-unit.md): ב-price_unit = 'sqm' המחיר כפול השטח, אחרת המחיר. ה-₪ למ"ר
-- מחולק באותו שטח שהעמודה משתמשת בו (בנוי ואז נטו). properties.price_per_sqm
-- אינה בשימוש: בשכירות יש בה 0, 1 ו-2 במודעות של ₪/מ"ר.
-- ---------------------------------------------------------------------------

create or replace function public.rent_listing_area(p_built numeric, p_size numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$ select coalesce(nullif(p_built, 0), nullif(p_size, 0)) $$;

revoke all on function public.rent_listing_area(numeric, numeric) from public, anon, authenticated;
grant execute on function public.rent_listing_area(numeric, numeric) to service_role;

-- סוג מגורים לשכירות: דירה / גן / גג / בית (board_listing_kind), ומגורים שהמסווג של
-- הלוחות אינו מכיר (מרתף/פרטר) - דירה. כל השאר (בניין שלם, נחלה, חניה, סוג ריק) הוא
-- null: אין לו מול מה להשוות, ובלי זה היה מושווה לדירות 3-4 חדרים.
create or replace function public.rent_dwelling_kind(p_type text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(public.board_listing_kind(coalesce(p_type, '')),
                  case when public.property_type_class(coalesce(p_type, '')) = 'dwelling' then 'unit' end)
$$;

revoke all on function public.rent_dwelling_kind(text) from public, anon, authenticated;
grant execute on function public.rent_dwelling_kind(text) to service_role;

-- קבוצת נכס מסחרי: מה שמשווים אליו קודם. על טקסט מנורמל (לוכסן בלי רווחים,
-- כמו listing_type_is_commercial), כי היא מסווגת גם את הכתיב של הלוחות.
create or replace function public.rent_commercial_group(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when t ~ '(תעשי|מרלו|לוגיסט|מחס[נן])' then 'industrial'
    when t ~ '(משרד|קליניק|חלל עבודה)'    then 'office'
    when t ~ '(חנו|מסחרי)'                then 'retail'
    when t ~ 'אולם'                       then 'hall'
    else 'other' end
    from (select regexp_replace(btrim(coalesce(p_type, '')), '\s*/\s*', '/', 'g') as t) s
$$;

revoke all on function public.rent_commercial_group(text) from public, anon, authenticated;
grant execute on function public.rent_commercial_group(text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. הליבה
--
-- הסדר חשוב לביצועים (הסקיל cma-report, "כל פונקציה בבריכה מוכפלת"): קודם
-- היישובים שבהשוואה (יישוב, שוק, אזור), אחר כך רק המודעות בהם, והסיווג פעם אחת
-- לכל סוג נכס ולא לכל מודעה.
--
-- הלוחות - אותם כללים של _listing_supply_pool: יד2 ומדלן בלבד, זוג יד2/מדלן
-- נספר פעם אחת (board_dup_hidden), ויישוב שהסורק לא ראה בו מודעה מעל
-- listing_supply_stale_days אינו נכנס. מסחרי בלוח לפי is_commercial (גם מה
-- שהסורק סימן segment = commercial), ובאתר לפי listing_type_is_commercial.
-- ---------------------------------------------------------------------------
create or replace function public.rent_cma_core(
  p_agent_id uuid,
  p_prop     public.properties
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_min       integer := coalesce((select value::int from public.pricing_config
                                    where key = 'cma_min_comparables'), 5);
  v_listed    integer := coalesce((select value::int from public.pricing_config
                                    where key = 'cma_city_comparables_limit'), 12);
  v_stale     integer;
  v_type      text := coalesce(p_prop.property_type, '');
  v_commercial boolean;
  v_kind      text;
  v_group     text;
  v_key       text;   -- המדד: monthly_rent במגורים, rent_per_sqm במסחרי
  v_size      numeric := public.rent_listing_area(p_prop.built_size_sqm, p_prop.size_sqm);
  -- מחיר למ"ר בלי שטח אינו שכ"ד חודשי (price_total הוא null שם)
  v_monthly   numeric := case when p_prop.price_unit = 'sqm' then p_prop.price_total else p_prop.price end;
  v_per_sqm   numeric;
  v_city_id   uuid := coalesce(p_prop.city_id, public.city_id_for_name(p_prop.city));
  v_market    text;
  v_area      uuid;
  v_hood      text;
  v_pool      jsonb;
  v_steps     jsonb;
  v_step      jsonb;
  v_sel       jsonb := '[]'::jsonb;
  v_used      jsonb := null;
  v_n         integer := 0;
  v_stats     jsonb := null;
  v_subject_v numeric;
begin
  if public.property_type_class(v_type) = 'land' or public.board_listing_kind(v_type) = 'land' then
    return jsonb_build_object(
      'error',  'rent_type_not_supported',
      'detail', 'דוח שכירות זמין לדירות, לבתים ולנכסים מסחריים. למגרש להשכרה אין די מודעות להשוואה.');
  end if;
  if v_city_id is null then
    return jsonb_build_object(
      'error',  'no_location',
      'detail', 'לנכס אין יישוב מזוהה, ולכן אין מול מה להשוות. יש לעדכן עיר בכרטיס הנכס.');
  end if;

  v_commercial := public.listing_type_is_commercial(v_type);
  if v_commercial then
    v_group := public.rent_commercial_group(v_type);
    v_key   := 'rent_per_sqm';
  else
    v_kind  := public.rent_dwelling_kind(v_type);
    v_key   := 'monthly_rent';
    if v_kind is null then
      return jsonb_build_object(
        'error',  'rent_type_not_supported',
        'detail', 'דוח שכירות זמין לדירות, לבתים ולנכסים מסחריים. לסוג הנכס הזה אין מודעות דומות להשוואה - יש לבדוק את סוג הנכס בכרטיס.');
    end if;
  end if;
  v_per_sqm := case when p_prop.price_unit = 'sqm' then nullif(p_prop.price, 0)
                    when v_size > 0 then v_monthly / v_size end;

  select c.market_slug, c.area_id into v_market, v_area from public.cities c where c.id = v_city_id;
  select n.name into v_hood from public.neighborhoods n where n.id = p_prop.neighborhood_id;

  begin
    v_stale := coalesce((select value::int from public.app_config
                          where key = 'listing_supply_stale_days'), 4);
  exception when others then
    v_stale := 4;
  end;
  if v_stale < 1 then v_stale := 4; end if;

  with cand as (
    -- 0 = אותו יישוב, 1 = אותו שוק מקומי, 2 = אותו אזור
    select c.id, case when c.id = v_city_id then 0 when c.market_slug = v_market then 1 else 2 end as geo
      from public.cities c
     where c.id = v_city_id or c.market_slug = v_market or c.area_id = v_area
  ),
  site_all as (
    -- כולל הנכס עצמו: מודעה שלו בלוח היא תאומה ונזרקת, ורק אחר כך הוא יוצא מההשוואה
    select 'site'::text as source, p.id as property_id, p.property_type, p.city, p.city_id, c.geo,
           p.neighborhood_id, coalesce(n.name, p.sales_area) as hood, p.rooms,
           public.rent_listing_area(p.built_size_sqm, p.size_sqm) as size,
           case when p.price_unit = 'sqm' then p.price_total else p.price end as monthly,
           case when p.price_unit = 'sqm' then nullif(p.price, 0)
                else p.price / nullif(public.rent_listing_area(p.built_size_sqm, p.size_sqm), 0) end as per_sqm,
           case p.price_includes_vat when true then 'incl_vat' when false then 'plus_vat' end as vat,
           p.created_at as listed_at,
           public.listing_type_is_commercial(coalesce(p.property_type, '')) as is_commercial
      from public.properties p
      join cand c on c.id = p.city_id
      left join public.neighborhoods n on n.id = p.neighborhood_id
     where p.deal_type = 'rent' and (p.status = 'active' or p.id = p_prop.id)
  ),
  board_raw as (
    select i.*, c.geo
      from public.listing_inventory i
      join cand c on c.id = i.city_id
     where i.deal_type = 'rent' and i.removed_at is null
       and i.source in ('yad2', 'madlan')
  ),
  fresh as (
    select b.city_id from board_raw b group by b.city_id
    having max(b.last_seen_at) >= pg_catalog.now() - make_interval(days => v_stale)
  ),
  board as (
    select i.source, null::uuid as property_id, i.property_type, i.city, i.city_id, i.geo,
           i.neighborhood_id, coalesce(n.name, i.neighborhood) as hood, i.rooms,
           nullif(i.size_sqm, 0) as size,
           coalesce(nullif(i.price, 0), i.price_per_sqm * nullif(i.size_sqm, 0)) as monthly,
           coalesce(i.price_per_sqm, nullif(i.price, 0) / nullif(i.size_sqm, 0)) as per_sqm,
           i.price_vat as vat, i.first_seen_at as listed_at, i.is_commercial
      from board_raw i
      join fresh f on f.city_id = i.city_id
      left join public.neighborhoods n on n.id = i.neighborhood_id
     where not public.board_dup_hidden(i.is_duplicate, i.id, i.first_seen_at, i.duplicate_match)
  ),
  allrows as (
    select * from site_all where property_id is distinct from p_prop.id
    union all
    select b.* from board b
     -- מודעה בלוח שיש לה תאומה באתר (כולל הנכס עצמו) נספרת פעם אחת. תאומה היא אותו
     -- יישוב (city_id), אותו מקטע, מחיר עד 2% (הרצועה של board_cross_source_match בין
     -- יד2 למדלן), אותם חדרים כשידועים, ושטח עד 5% - או, כששתיהן בלי שטח, אותה שכונה.
     -- בלי השטח או השכונה כל מודעת 3 חדרים ב-5,000 ₪ הייתה "תאומה" של כל השאר בעיר.
     where not exists (
       select 1 from site_all s
        where s.city_id = b.city_id
          and s.is_commercial = b.is_commercial
          -- המדד של המקטע: במסחרי המחיר למ"ר (מודעה בלוח לפעמים בלי חודשי)
          and case when b.is_commercial
                   then abs(s.per_sqm - b.per_sqm) <= greatest(s.per_sqm, b.per_sqm) * 0.02
                   else abs(s.monthly - b.monthly) <= greatest(s.monthly, b.monthly) * 0.02 end
          and (s.rooms is null and b.rooms is null or s.rooms = b.rooms)
          and (abs(s.size - b.size) <= greatest(s.size, b.size) * 0.05
               or (s.size is null and b.size is null and s.neighborhood_id = b.neighborhood_id)))
  ),
  types as (
    -- הסיווג פעם אחת לכל סוג נכס
    select t.property_type,
           public.rent_dwelling_kind(t.property_type) as kind,
           public.rent_commercial_group(t.property_type) as grp
      from (select distinct property_type from allrows) t
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'source', a.source, 'property_id', a.property_id, 'property_type', a.property_type,
           'city', a.city, 'geo', a.geo,
           'same_hood', p_prop.neighborhood_id is not null and a.neighborhood_id = p_prop.neighborhood_id,
           'neighborhood', a.hood, 'rooms', a.rooms, 'size_sqm', a.size,
           'monthly_rent', round(a.monthly), 'rent_per_sqm', round(a.per_sqm, 1), 'vat', a.vat,
           'days_listed', greatest(0, (current_date - (a.listed_at at time zone 'Asia/Jerusalem')::date)),
           'kind', case when not v_commercial then t.kind end,
           'group', case when v_commercial then t.grp end
         )), '[]'::jsonb)
    into v_pool
    from allrows a
    join types t on t.property_type is not distinct from a.property_type
   where a.is_commercial = v_commercial
     and (v_commercial or t.kind is distinct from 'land')
     -- מחירים שאינם שכ"ד (מחיר מכירה בטעות, 1 ₪) נזרקים, לא מנוחשים - אותה רצועה
     -- של ההיצע בלוחות במגורים
     and case when v_commercial
              then a.per_sqm between 5 and 1000
              else a.monthly between 500 and 50000 end;

  -- הסולם: הצעד הראשון שמגיע לסף. אם אף אחד - הצעד הרחב ביותר, בלי סטטיסטיקה.
  if v_commercial then
    v_steps := jsonb_build_array(
      jsonb_build_object('scope', 'city',   'geo', 0, 'group', true),
      jsonb_build_object('scope', 'market', 'geo', 1, 'group', true),
      jsonb_build_object('scope', 'area',   'geo', 2, 'group', true),
      jsonb_build_object('scope', 'city',   'geo', 0, 'group', false),
      jsonb_build_object('scope', 'market', 'geo', 1, 'group', false),
      jsonb_build_object('scope', 'area',   'geo', 2, 'group', false));
  else
    v_steps := jsonb_build_array(
      jsonb_build_object('scope', 'neighborhood', 'geo', 0, 'rooms', 0.5, 'hood', true),
      jsonb_build_object('scope', 'city',         'geo', 0, 'rooms', 0.5),
      jsonb_build_object('scope', 'city',         'geo', 0, 'rooms', 1),
      jsonb_build_object('scope', 'city',         'geo', 0, 'rooms', null));
  end if;

  for v_step in select value from jsonb_array_elements(v_steps) loop
    select coalesce(jsonb_agg(e), '[]'::jsonb) into v_sel
      from jsonb_array_elements(v_pool) e
     where (e->>v_key) is not null
       and (e->>'geo')::int <= (v_step->>'geo')::int
       and (not (v_step ? 'hood') or (e->>'same_hood')::boolean)
       and (not v_commercial or not (v_step->>'group')::boolean or e->>'group' = v_group)
       and (v_commercial or e->>'kind' = v_kind)
       -- בצעד עם רצועת חדרים מודעה בלי מספר חדרים אינה נכנסת: הדוח אומר "N חדרים"
       and (v_commercial or v_step->'rooms' = 'null'::jsonb or p_prop.rooms is null
            or abs((e->>'rooms')::numeric - p_prop.rooms) <= (v_step->>'rooms')::numeric);
    v_used := v_step;
    v_n := jsonb_array_length(v_sel);
    exit when v_n >= v_min;
  end loop;

  v_subject_v := case when v_commercial then v_per_sqm else v_monthly end;
  if v_n >= v_min then
    select jsonb_build_object(
             'median', round(percentile_cont(0.5) within group (order by x)::numeric, 1),
             'p25',    round(percentile_cont(0.25) within group (order by x)::numeric, 1),
             'p75',    round(percentile_cont(0.75) within group (order by x)::numeric, 1),
             'min',    min(x), 'max', max(x),
             'median_days_listed', percentile_cont(0.5) within group (order by d)::int,
             'cheaper', count(*) filter (where x < v_subject_v))
      into v_stats
      from (select (e->>v_key)::numeric as x, (e->>'days_listed')::int as d
              from jsonb_array_elements(v_sel) e) t;
    if v_subject_v > 0 and (v_stats->>'median')::numeric > 0 then
      v_stats := v_stats || jsonb_build_object(
        'subject_value', round(v_subject_v, 1),
        'subject_diff_pct', round((v_subject_v / (v_stats->>'median')::numeric - 1) * 100),
        'subject_percentile', round(100.0 * (v_stats->>'cheaper')::int / v_n));
    end if;
    v_stats := v_stats - 'cheaper';
  end if;

  -- ‏mode/basis: התצוגה והבוט מזהים לפיהם את הדוח
  return jsonb_build_object(
    'mode', 'rent',
    'basis', 'asking',
    'segment', case when v_commercial then 'commercial' else 'residential' end,
    'metric', case when v_commercial then 'per_sqm' else 'monthly' end,
    'generated_at', pg_catalog.now(),
    'subject', jsonb_build_object(
      'id', p_prop.id, 'title', p_prop.title, 'property_type', p_prop.property_type,
      'address', p_prop.address, 'city', p_prop.city, 'neighborhood', v_hood,
      'rooms', p_prop.rooms, 'size_sqm', v_size,
      'monthly_rent', round(v_monthly), 'rent_per_sqm', round(v_per_sqm, 1),
      'vat', case p_prop.price_includes_vat when true then 'incl_vat' when false then 'plus_vat' end,
      'group', v_group, 'kind', v_kind),
    'data_coverage', jsonb_build_object(
      'status', case when v_n >= v_min then 'ok' when v_n > 0 then 'insufficient' else 'none' end,
      'has_statistics', v_n >= v_min,
      'min_comparables', v_min,
      'total', v_n,
      'scope', v_used->>'scope',
      -- היישובים שנכנסו להשוואה, כשהיא יצאה מהיישוב של הנכס
      'cities', case when v_used->>'scope' in ('market', 'area') then
                  (select jsonb_agg(distinct e->>'city') from jsonb_array_elements(v_sel) e) end,
      'rooms_band', case when v_commercial or p_prop.rooms is null then null
                         else v_used->'rooms' end,
      'group_relaxed', v_commercial and not coalesce((v_used->>'group')::boolean, true),
      'sources', (select coalesce(jsonb_object_agg(src, n), '{}'::jsonb)
                    from (select e->>'source' as src, count(*) as n
                            from jsonb_array_elements(v_sel) e group by 1) s),
      'plus_vat', (select count(*) from jsonb_array_elements(v_sel) e where e->>'vat' = 'plus_vat'),
      'incl_vat', (select count(*) from jsonb_array_elements(v_sel) e where e->>'vat' = 'incl_vat')),
    'stats', v_stats,
    -- הקרובים קודם: שכונה, יישוב, שוק, אזור, ואז הקרוב בגודל
    'comparables', (
      select coalesce(jsonb_agg(e - 'same_hood' - 'geo' - 'kind' - 'group' order by o), '[]'::jsonb)
        from (select e, row_number() over (order by
                       (e->>'same_hood')::boolean desc, (e->>'geo')::int,
                       abs(coalesce((e->>'size_sqm')::numeric, 0) - coalesce(v_size, 0)),
                       (e->>'days_listed')::int) as o
                from jsonb_array_elements(v_sel) e) t
       where o <= v_listed)
  );
end;
$$;

comment on function public.rent_cma_core(uuid, public.properties) is
  'דוח CMA לשכירות: מחירים מבוקשים במודעות פעילות באתר ובלוחות (יד2/מדלן), לא חוזים. מגורים - שכ"ד חודשי, מסחרי - ₪ למ"ר. יישוב, שוק מקומי ואזור. חציון וטווח רק מעל cma_min_comparables. docs/cma.md, "דוח לשכירות".';

revoke all on function public.rent_cma_core(uuid, public.properties) from public, anon, authenticated;
grant execute on function public.rent_cma_core(uuid, public.properties) to service_role;

-- ---------------------------------------------------------------------------
-- 3. agent_cma_report: שכירות עוברת לליבת השכירות במקום סירוב
-- ---------------------------------------------------------------------------
create or replace function public.agent_cma_report(
  p_agent_id    uuid,
  p_property_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agent record;
  v_prop  public.properties;
begin
  select m.id, m.tier, m.active
    into v_agent
    from public.agency_members m
   where m.id = p_agent_id;

  if not found or not v_agent.active then
    return jsonb_build_object('error', 'no_matching_agent_profile');
  end if;

  if v_agent.tier not in ('mid', 'premium') then
    return jsonb_build_object(
      'error',  'upgrade_required',
      'detail', 'דוח CMA זמין רק למנוי Mid/Premium',
      'cta',    'שדרג למנוי Mid או Premium כדי להפיק דוחות CMA'
    );
  end if;

  select p.* into v_prop
    from public.properties p
   where p.id = p_property_id
     and (p.agent_id = v_agent.id or p.status = 'active');

  if not found then
    return jsonb_build_object('error', 'property_not_found');
  end if;

  -- שני המאגרים הם מאגרי מכר, ולכן שכירות מושווית למחירים מבוקשים במודעות
  -- (20280324090000) ולא לעסקאות.
  if v_prop.deal_type = 'rent' then
    return public.rent_cma_core(v_agent.id, v_prop);
  end if;

  return public.cma_report_core(v_agent.id, v_prop);
end;
$$;

revoke all on function public.agent_cma_report(uuid, uuid) from public, anon, authenticated;
grant execute on function public.agent_cma_report(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. agent_cma_report_full: דוח שכירות חוזר כמו שהוא (בלי בעלות, מגרש ורבעוני מכר)
-- ---------------------------------------------------------------------------
create or replace function public.agent_cma_report_full(
  p_agent_id    uuid,
  p_property_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_r     jsonb;
  v_gush  text;
  v_helka text;
  v_plot  numeric;
begin
  v_r := public.agent_cma_report(p_agent_id, p_property_id);

  -- שגיאה (מסלול, נכס לא נמצא) ודוח שכירות חוזרים כמו שהם.
  if v_r ? 'error' or v_r->>'mode' = 'rent' then
    return v_r;
  end if;

  select i.gush, i.helka
    into v_gush, v_helka
    from public.property_planning_info i
   where i.property_id = p_property_id;

  -- המגרש של בית: השטח הרשום של החלקה שלו
  if (v_r->'data_coverage'->>'subject_kind') = 'house' and v_gush is not null and v_helka is not null then
    select po.legal_area into v_plot
      from public.parcels_open po
     where po.gush = public.land_parcel_num(v_gush)
       and po.helka = public.land_parcel_num(v_helka)
       and po.gush_suffix = 0;
  end if;

  v_r := public.cma_house_context(v_r, v_plot, 'parcel');
  return public.cma_report_finish(v_r, v_gush, v_helka);
end;
$$;

revoke all on function public.agent_cma_report_full(uuid, uuid) from public, anon, authenticated;
grant execute on function public.agent_cma_report_full(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 5. "מה חדש": טיוטה בלבד. תומר מאשר ומפרסם בחלון (הסקיל whats-new).
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'rent-cma-report',
  'דוח CMA לנכס להשכרה',
  E'דוח ה-CMA עובד מעכשיו גם על נכס להשכרה - דירה, משרד, חנות או מבנה תעשייה. הוא משווה את דמי השכירות למחירים המבוקשים במודעות שכירות דומות באתר וביד2 ובמדלן.\n\n• בדירה - שכ״ד לחודש, באותה שכונה ובאותו מספר חדרים\n• בנכס מסחרי - מחיר למ״ר לחודש, ביישוב ואז ביישובים הסמוכים\n• הדוח אומר ללקוח/ה במפורש שאלה מחירים מבוקשים ולא חוזים שנחתמו\n• איך מפיקים: "דוח CMA" בכרטיס הנכס, או לבקש מגבריאלה בוואטסאפ',
  'all',
  'cma');
