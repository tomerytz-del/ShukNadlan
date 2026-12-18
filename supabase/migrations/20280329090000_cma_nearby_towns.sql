-- ============================================================================
-- דוח ה-CMA ביישוב קטן: אותו מספר חדרים ביישובים הסמוכים
--
-- ## מה היה
--
-- ביבניאל (18.12.2026) שני הדוחות נתנו תשובה שאינה תשובה:
--   - שכירות: 5 מודעות בכל הגדלים, 2,000 עד 5,000 ₪. הסולם ויתר על מספר החדרים
--     ביישוב לפני שהסתכל על היישובים הסמוכים.
--   - מכירה: 9 עסקאות עד 3 ק"מ, אף אחת לא של 4 חדרים (no_similar_rooms), 7,258
--     עד 17,308 ₪ למ"ר.
--
-- ## מה כאן
--
-- 1. rent_cma_core - העתק מלא של 20280324090000. בסולם המגורים נכנס השוק המקומי
--    (cities.market_slug, אותם יישובים שכבר נשלפים לנכס מסחרי) אחרי היישוב בכל
--    רמת חדרים: שכונה ±0.5, יישוב ±0.5, **שוק ±0.5**, יישוב ±1, **שוק ±1**, יישוב
--    בכל גודל, **שוק בכל גודל**. ו-own_city_count ב-data_coverage: כמה מההשוואה
--    ביישוב של הנכס.
-- 2. cma_report_core - העתק מלא של 20271110120000. אחרי הסולם, כשלא נמצאה אף
--    רמת חדרים (הסולם נגמר בשלב בלי חדרים) והאזור דליל (עד 100 עסקאות מאותה
--    מחלקה בשלב הרחב ביותר), שלב נוסף: אותו מספר חדרים עד
--    cma_nearby_radius_meters (15,000 מ'): 4.5 ק"מ, חצי וכל הרדיוס, 0 / ±0.5 / ±1.
--    rooms_band_reason = 'nearby_rooms', ו-nearby_cities / own_city_count
--    ב-data_coverage. ביישוב עירוני השלב אינו רץ - שם ממילא יש חדרים תואמים.
--    תקרה לחלקה (cma_nearby_parcel_cap, 3) בשלב הזה: פרויקט שנמכר בבת אחת אינו שוק.
--    ובכל דוח: רבעונים ב-stats (p25/p75 למחיר ולמ"ר, וחציון למ"ר), לטווח "מ- עד-".
--
-- הבוט מציג טווח "מ-₪X עד ₪Y" תמיד, ובהרחבה ליישובים הסמוכים - "הערכה: כ-₪X"
-- ושמות היישובים (agent.ts). docs/cma.md, "היישובים הסמוכים".
-- ============================================================================

insert into public.pricing_config (key, value, description)
values ('cma_nearby_radius_meters', 15000,
        'דוח CMA למכירה: עד לאן מחפשים אותו מספר חדרים ביישובים הסמוכים, כשבסביבה הקרובה (עד 3 ק"מ) אין. רץ רק באזור דליל. docs/cma.md')
on conflict (key) do nothing;

insert into public.pricing_config (key, value, description)
values ('cma_nearby_parcel_cap', 3,
        'דוח CMA למכירה, בהרחבה ליישובים הסמוכים: כמה עסקאות מאותו גוש+חלקה נספרות לכל היותר, כדי שפרויקט שנמכר בבת אחת לא יקבע את הטווח. docs/cma.md')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 1. rent_cma_core - העתק מלא של 20280324090000, הסולם ו-own_city_count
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
    -- אותו מספר חדרים ביישובים הסמוכים (השוק המקומי) **לפני** שמוותרים על החדרים
    -- ביישוב עצמו (20280329090000): ביבניאל היו 5 מודעות בכל הגדלים, 2,000 עד
    -- 5,000 ₪, וממוצע כזה אינו אומר כמה עולה דירת 4 חדרים. האזור אינו נכנס
    -- למגורים - הוא רחב מכדי להיות שוק שכירות אחד.
    v_steps := jsonb_build_array(
      jsonb_build_object('scope', 'neighborhood', 'geo', 0, 'rooms', 0.5, 'hood', true),
      jsonb_build_object('scope', 'city',         'geo', 0, 'rooms', 0.5),
      jsonb_build_object('scope', 'market',       'geo', 1, 'rooms', 0.5),
      jsonb_build_object('scope', 'city',         'geo', 0, 'rooms', 1),
      jsonb_build_object('scope', 'market',       'geo', 1, 'rooms', 1),
      jsonb_build_object('scope', 'city',         'geo', 0, 'rooms', null),
      jsonb_build_object('scope', 'market',       'geo', 1, 'rooms', null));
  end if;

  for v_step in select value from jsonb_array_elements(v_steps) loop
    -- יישוב בלי שוק מקומי: שלבי השוק היו בוחרים בדיוק את היישוב ומדווחים "הסמוכים"
    continue when v_step->>'scope' = 'market' and v_market is null;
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
      -- כמה מההשוואה ביישוב של הנכס עצמו - "3 מהן ביבניאל" (20280329090000)
      'own_city_count', (select count(*) from jsonb_array_elements(v_sel) e
                          where (e->>'geo')::int = 0),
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
  'דוח CMA לשכירות: מחירים מבוקשים במודעות פעילות באתר ובלוחות (יד2/מדלן), לא חוזים. מגורים - שכ"ד חודשי, מסחרי - ₪ למ"ר. במגורים אותו מספר חדרים ביישובים הסמוכים לפני שמוותרים על החדרים (20280329090000). חציון וטווח רק מעל cma_min_comparables. docs/cma.md, "דוח לשכירות".';

revoke all on function public.rent_cma_core(uuid, public.properties) from public, anon, authenticated;
grant execute on function public.rent_cma_core(uuid, public.properties) to service_role;

-- ---------------------------------------------------------------------------
-- 2. cma_report_core - העתק מלא של 20271110120000, עם השלב ליישובים הסמוכים
-- ---------------------------------------------------------------------------
create or replace function public.cma_report_core(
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
  v_prop          public.properties := p_prop;
  v_subject_size  numeric;
  v_subject_rooms numeric;
  -- הממד שהסולם מסנן לפיו (20270226090000): חדרים לנכס מגורים, קבוצת
  -- קומה לנכס מסחרי. ‏v_band_rooms הוא מספר החדרים **שמסננים לפיו** -
  -- null בנכס מסחרי, גם כשרשום לו מספר חדרים.
  v_subject_class text;
  v_dim           text;
  v_band_rooms    numeric;
  v_subject_floor text;
  v_base_radius   numeric;
  v_min_comps     integer;
  v_max_age       integer;
  v_similar_max   numeric;   -- עד לאן מרחיבים כדי לשמור על התאמת חדרים
  v_commercial_max numeric;  -- הרדיוס המרבי לנכס מסחרי (cma_commercial_max_radius_meters)
  v_rare_max      numeric;   -- הרדיוס המורחב לבית, דירת גן ודירת גג (cma_rare_type_radius_meters)
  v_subject_kind  text;      -- property_kind של הנכס: house / garden / roof / unit
  v_kinds         boolean[]; -- לכל שלב: האם דורש תת-סוג תואם
  v_used_kind     boolean := false;
  v_cutoff        date;
  v_pool_radius   numeric;
  v_counts        integer[];
  v_bands         numeric[];
  v_radii         numeric[];
  v_i             integer;
  v_used_radius   numeric := null;
  v_used_band     numeric := null;
  v_band_reason   text    := null;
  v_comps         jsonb   := '[]'::jsonb;
  v_city_comps    jsonb   := '[]'::jsonb;
  v_n             integer := 0;   -- מה שנכנס לסטטיסטיקה: מחלקה **וגם** חדרים
  v_n_class       integer := 0;   -- מחלקה תואמת ברדיוס, בלי סינון חדרים
  v_n_all         integer := 0;   -- כל מה שנפל ברדיוס, לתצוגה בלבד
  v_city_n        integer := 0;
  v_city_limit    integer;
  v_stats         jsonb;
  v_planning      jsonb;
  v_coverage      text;
  v_sources       jsonb;
  v_asking_n      integer := 0;
  -- שכבת השוק: נכסים פעילים למכירה, כלומר מחירים **מבוקשים**
  v_market_radius numeric := null;
  v_market_pool   jsonb   := '[]'::jsonb;
  v_market_comps  jsonb   := '[]'::jsonb;
  v_market_stats  jsonb   := null;
  v_market_n      integer := 0;
  v_market_feat_n integer := 0;
  v_subject_feat_n integer := 0;
  v_market_reason text    := null;
  v_min_market    integer;
  v_feat_min      numeric;
  v_market_limit  integer;
  -- שכבת השכונה: עסקאות רשמיות **בלי פין** באותה שכונה (20270114091000)
  v_hood_id       uuid    := null;
  v_hood_name     text    := null;
  v_hood_band     numeric := null;
  v_hood_comps    jsonb   := '[]'::jsonb;
  v_hood_stats    jsonb   := null;
  v_hood_total    integer := 0;
  v_hood_in       integer := 0;
  -- היישובים הסמוכים (20280329090000): אותו מספר חדרים עד cma_nearby_radius_meters,
  -- כשבסולם הרגיל לא נמצאה אף רמת חדרים
  v_nearby_max    numeric;
  v_nearby        boolean := false;
  v_nb_counts     integer[];
  v_nb_bands      numeric[];
  v_nb_radii      numeric[];
  v_nearby_cities jsonb   := null;
  v_nearby_local  integer := null;
  v_nearby_raw    text[];    -- שמות היישובים כפי שבמאגר העסקאות, לפני נרמול
  v_parcel_cap    integer;   -- כמה עסקאות מאותו גוש+חלקה נספרות בשלב הזה
  v_subject_city  uuid;      -- היישוב של הנכס, לספירת own_city_count
  v_capped        integer := 0;  -- מה שנשאר בחוץ בגלל התקרה לחלקה
begin
  v_subject_size  := coalesce(v_prop.built_size_sqm, v_prop.size_sqm, v_prop.area_sqm);
  v_subject_rooms := nullif(v_prop.rooms, 0);
  v_subject_class := public.property_type_class(v_prop.property_type);
  v_dim           := case when v_subject_class = 'commercial' then 'floor' else 'rooms' end;
  v_band_rooms    := case when v_dim = 'rooms' then v_subject_rooms end;
  v_subject_floor := case when v_dim = 'floor' then public.floor_group(v_prop.floor::text) end;
  v_subject_kind  := public.property_kind(v_prop.property_type);

  select coalesce(max(value) filter (where key = 'cma_default_radius_meters'), 500),
         coalesce(max(value) filter (where key = 'cma_min_comparables'), 5),
         coalesce(max(value) filter (where key = 'cma_max_deal_age_months'), 24),
         coalesce(max(value) filter (where key = 'cma_city_comparables_limit'), 12),
         coalesce(max(value) filter (where key = 'cma_similar_radius_meters'), 1000),
         coalesce(max(value) filter (where key = 'cma_min_market_comparables'), 3),
         coalesce(max(value) filter (where key = 'cma_feature_match_min'), 0.6),
         coalesce(max(value) filter (where key = 'cma_market_comparables_limit'), 12),
         coalesce(max(value) filter (where key = 'cma_commercial_max_radius_meters'), 2000),
         coalesce(max(value) filter (where key = 'cma_rare_type_radius_meters'), 2000),
         coalesce(max(value) filter (where key = 'cma_nearby_radius_meters'), 15000),
         coalesce(max(value) filter (where key = 'cma_nearby_parcel_cap'), 3)
    into v_base_radius, v_min_comps, v_max_age, v_city_limit, v_similar_max,
         v_min_market, v_feat_min, v_market_limit, v_commercial_max, v_rare_max,
         v_nearby_max, v_parcel_cap
    from public.pricing_config;

  v_cutoff := (current_date - (v_max_age || ' months')::interval)::date;

  -- כמה מאפיינים **נספרים** יש לנכס עצמו. אפס פירושו שאי אפשר למדוד
  -- דמיון בכלל, וזו אמירה אחרת לגמרי מ"לא נמצאו נכסים דומים".
  select count(distinct x) into v_subject_feat_n
    from unnest(coalesce(v_prop.features, '{}'::text[])) x
   where x = any (public.cma_price_features());

  -- הסולם, מפורש. שני ממדים: התאמת חדרים (הדוק לרופף) ורדיוס (קרוב
  -- לרחוק), וכל קבוצת חדרים ממצה את הרדיוס המורחב **לפני** שמרפים ממנה.
  -- ‏null בעמודת הבנד = בלי סינון חדרים, כלומר התנהגות הדוח עד כאן.
  v_bands := array[0,             0,             0.5,           0.5,
                   1,             1,             null,          null,
                   null,          null,          null]::numeric[];
  v_radii := array[v_base_radius, v_similar_max, v_base_radius, v_similar_max,
                   v_base_radius, v_similar_max, v_base_radius, v_base_radius*2,
                   v_base_radius*3, v_base_radius*4, v_base_radius*6]::numeric[];

  -- ונכס מסחרי: סולם משלו, עד `cma_commercial_max_radius_meters` (2,000 מ').
  -- עסקאות מסחריות דלילות בסדר גודל מדירות, ולכן גם השלב המסונן (אותה
  -- קבוצת קומה) מתרחב עד הקצה **לפני** שמוותרים על הקומה - אותו עיקרון
  -- של סולם החדרים: מרחק הוא הוויתור הזול. ומעבר ל-2,000 מ' אין המשך:
  -- חנות במרכז העיר וחנות באזור תעשייה בקצה השני אינן שוק אחד, ומוטב
  -- `insufficient` מממוצע שמערבב אותן.
  if v_dim = 'floor' then
    v_bands := array[0,             0,             0,
                     null,          null,          null]::numeric[];
    v_radii := array[v_base_radius, v_similar_max, v_commercial_max,
                     v_base_radius, v_similar_max, v_commercial_max]::numeric[];
  end if;

  -- ונכס מגורים מיוחד (20270226090000). לבית, לדירת גן ולפנטהאוז יש מעט
  -- עסקאות, והן שוק אחר: ממוצע של דירות רגילות מתמחר פנטהאוז כדירה.
  --
  --   בית           - בית מושווה רק לבתים (same_type), ולכן הסולם הרגיל,
  --                   עם שלב נוסף ב-2,000 מ' בכל רמת חדרים.
  --   גן / גג       - קודם אותו תת-סוג (בקירוב, ראו property_kind) בטווח
  --                   ‎±1‎ חדר, ב-1,000 ואז ב-2,000 מ'; אחר כך אותו תת-סוג
  --                   בכל גודל ב-2,000 מ'; ורק אז הסולם הרגיל של דירות -
  --                   ואז הדוח אומר שלא נמצאו עסקאות מאותו סוג.
  if v_dim = 'rooms' and v_subject_kind = 'house' then
    v_bands := array[0, 0, 0, 0.5, 0.5, 0.5, 1, 1, 1,
                     null, null, null, null, null]::numeric[];
    v_radii := array[v_base_radius, v_similar_max, v_rare_max,
                     v_base_radius, v_similar_max, v_rare_max,
                     v_base_radius, v_similar_max, v_rare_max,
                     v_base_radius, v_base_radius*2, v_base_radius*3,
                     v_base_radius*4, v_base_radius*6]::numeric[];
  elsif v_dim = 'rooms' and v_subject_kind in ('garden', 'roof') then
    v_kinds := array[true, true, true]
               || array_fill(null::boolean, array[array_length(v_radii, 1)]);
    v_bands := array[1, 1, null]::numeric[] || v_bands;
    v_radii := array[v_similar_max, v_rare_max, v_rare_max]::numeric[] || v_radii;
  end if;
  v_kinds := coalesce(v_kinds, array_fill(null::boolean, array[array_length(v_radii, 1)]));
  v_pool_radius := (select max(x) from unnest(v_radii) x);

  if v_prop.lat is not null and v_prop.lng is not null then
    -- הבריכה נשלפת **פעם אחת** (‏materialized), וכל שלב בסולם סופר ממנה.
    -- הספירה נשענת על v_bands/v_radii ולא על קבועים, כי לנכס מסחרי יש
    -- סולם באורך אחר (20270226090000).
    with pool as materialized (
      -- ‏band_diff: המרחק מהנכס בממד של הסולם. חדרים - ההפרש; קומה - 0
      -- באותה קבוצה ו-1 בקבוצה אחרת. ‏null כשלאחד הצדדים חסר הנתון, ואז
      -- העסקה אינה נכנסת לשום שלב מסונן - בדיוק כמו rooms_diff.
      select p.same_type, p.distance_meters, p.kind,
             case when v_dim = 'floor'
                  then case when p.floor_group is null or v_subject_floor is null then null
                            when p.floor_group = v_subject_floor then 0 else 1 end
                  else p.rooms_diff end as band_diff
        from public.cma_deal_pool(v_prop.lat, v_prop.lng, v_cutoff, v_pool_radius,
                                  v_prop.id, v_prop.property_type, v_band_rooms) p
    )
    select array_agg(k.n order by g.i)
      into v_counts
      from generate_subscripts(v_radii, 1) g(i)
      cross join lateral (
        select count(*)::integer as n
          from pool c
         where c.same_type
           and (not coalesce(v_kinds[g.i], false) or c.kind = v_subject_kind)
           and (v_bands[g.i] is null or c.band_diff <= v_bands[g.i])
           and c.distance_meters <= v_radii[g.i]
      ) k;

    for v_i in 1 .. array_length(v_radii, 1) loop
      -- נכס בלי מספר חדרים מדלג על השלבים המסוננים במקום לצבור בהם אפסים
      continue when v_bands[v_i] is not null and v_dim = 'rooms' and v_subject_rooms is null;
      -- ונכס מסחרי בלי קומה רשומה - אותו דבר בשלבי הקומה
      continue when v_bands[v_i] is not null and v_dim = 'floor' and v_subject_floor is null;
      v_used_band   := v_bands[v_i];
      v_used_kind   := coalesce(v_kinds[v_i], false);
      v_used_radius := v_radii[v_i];
      v_n           := v_counts[v_i];
      exit when v_n >= v_min_comps;
    end loop;

    -- ---- היישובים הסמוכים (20280329090000) ----
    --
    -- הסולם הגיע לשלב בלי חדרים: אין די עסקאות באותו מספר חדרים עד 3 ק"מ. ביבניאל
    -- היו 9 עסקאות ואף אחת לא של 4 חדרים, ו"ממוצע" של 7,258 עד 17,308 ₪ למ"ר
    -- אינו תשובה. כאן מחפשים אותו מספר חדרים ביישובים הסמוכים - קצה הסולם הרגיל,
    -- חצי מהרדיוס ואז כולו, וכל רמת חדרים ממצה את המרחק לפני שמרפים ממנה.
    --
    -- רק באזור דליל: כשבשלב הרחב ביותר יש מעל 100 עסקאות מאותה מחלקה, הבעיה אינה
    -- מחסור ביישוב אלא נכס חריג (12 חדרים בתל אביב), ו-15 ק"מ שם הם עשרות אלפי
    -- עסקאות לכל דוח. ובית/גן/גג שנמצא לו תת-סוג - לא נוגעים.
    --
    -- **תקרה לחלקה** (cma_nearby_parcel_cap, 3): ביבניאל, ב-7,500 מ', 81 עסקאות
    -- של 4 חדרים היו בטווח 7,390-7,579 ₪ למ"ר - פרויקט אחד שנמכר בבת אחת, ו"טווח"
    -- שנשען עליו מתאר את הפרויקט ולא את השוק. לכן כאן נספרות עד 3 עסקאות מכל
    -- גוש+חלקה (הקרובות), גם בספירת השלבים וגם בסטטיסטיקה. עסקה בלי חלקה (עסקת
    -- פלטפורמה) נספרת כחלקה משלה.
    if v_dim = 'rooms' and v_subject_rooms is not null and not v_used_kind
       and v_used_band is null and v_nearby_max > v_pool_radius
       and v_counts[array_length(v_counts, 1)] <= 100 then
      -- שלושה מרחקים לכל רמת חדרים: קצה הסולם הרגיל (4.5 ק"מ), חצי, וכל הרדיוס
      v_nb_bands := array[0, 0, 0, 0.5, 0.5, 0.5, 1, 1, 1]::numeric[];
      v_nb_radii := array[v_pool_radius, v_nearby_max / 2, v_nearby_max,
                          v_pool_radius, v_nearby_max / 2, v_nearby_max,
                          v_pool_radius, v_nearby_max / 2, v_nearby_max]::numeric[];
      with pool as materialized (
        select p.distance_meters, p.rooms_diff,
               coalesce(o.gush || '/' || o.helka, p.id::text) as pk
          from public.cma_deal_pool(v_prop.lat, v_prop.lng, v_cutoff, v_nearby_max,
                                    v_prop.id, v_prop.property_type, v_band_rooms) p
          left join public.market_deals_official o on o.id = p.id
         where p.same_type
      )
      select array_agg(k.n order by g.i)
        into v_nb_counts
        from generate_subscripts(v_nb_radii, 1) g(i)
        cross join lateral (
          select coalesce(sum(least(x.n, v_parcel_cap)), 0)::integer as n
            from (select count(*) as n
                    from pool c
                   where c.rooms_diff <= v_nb_bands[g.i]
                     and c.distance_meters <= v_nb_radii[g.i]
                   group by c.pk) x
        ) k;

      for v_i in 1 .. array_length(v_nb_radii, 1) loop
        if v_nb_counts[v_i] >= v_min_comps then
          v_used_band   := v_nb_bands[v_i];
          v_used_radius := v_nb_radii[v_i];
          v_nearby      := true;
          v_subject_city := coalesce(v_prop.city_id, public.city_id_for_name(v_prop.city));
          exit;
        end if;
      end loop;
    end if;

    v_band_reason := case
      -- נכס מיוחד שנמצאו לו די עסקאות מאותו תת-סוג
      when v_used_kind then case when v_used_band is null then 'kind_any_rooms' else 'kind_rooms' end
      when v_nearby then 'nearby_rooms'
      when v_dim = 'floor' then case
        when v_used_band = 0           then 'floor_exact'
        when v_subject_floor is null   then 'subject_floor_missing'
        else                                'no_similar_floor'
      end
      when v_used_band = 0           then 'exact'
      when v_used_band is not null   then 'relaxed'
      when v_subject_rooms is null   then 'subject_rooms_missing'
      else                                'no_similar_rooms'
    end;

    -- והרדיוס שנבחר, הפעם עם השורות עצמן. ‏`in_stats` נושא לכל עסקה אם
    -- היא זו שהמספרים נשענים עליה - התצוגה מסמנת לפיו, ואין בה לוגיקה
    -- משלה שתוכל להיפרד מהחישוב.
    --
    -- בהרחבה ליישובים הסמוכים: התקרה לחלקה (עד v_parcel_cap הקרובות מכל חלקה
    -- נכנסות ל-in_stats), ו-comparables נושא רק את מה שנכנס לסטטיסטיקה - ב-15 ק"מ
    -- יש מעל אלף עסקאות בכל הגדלים, ואין טעם לשלוח אותן לדפדפן ולבוט.
    --
    -- החלקה והעיר: מהמאגר לפי המזהה, ורק בהרחבה (lateral עם v_nearby) - כך הדוח
    -- הרגיל אינו משלם עליהן. אותו left join כמו בספירת השלבים, כדי שהתקרה בספירה
    -- ובסטטיסטיקה תהיה אחת.
    select coalesce(jsonb_agg(to_jsonb(c) - 'in_raw' - 'pk' - 'prn' - 'deal_city' order by c.distance_meters)
                      filter (where not v_nearby or c.in_stats), '[]'::jsonb),
           count(*),
           count(*) filter (where c.same_type),
           count(*) filter (where c.in_stats),
           count(*) filter (where c.in_raw and not c.in_stats),
           array_agg(c.deal_city) filter (where c.in_stats)
      into v_comps, v_n_all, v_n_class, v_n, v_capped, v_nearby_raw
      from (
        select r.*, r.in_raw and (not v_nearby or r.prn <= v_parcel_cap) as in_stats
          from (
            select q.*, row_number() over (partition by q.pk, q.in_raw
                                           order by q.distance_meters, q.sold_at desc) as prn
              from (
                -- ‏coalesce ולא רק ה-and: עסקה בלי מספר חדרים נותנת
                -- ‏`true and null` = null, ותצוגה שבודקת `=== false` לא הייתה
                -- מסמנת אותה. שלושה ערכים לדגל בוליאני הם באג שממתין.
                select p.*,
                       coalesce(p.same_type
                                and (not v_used_kind or p.kind = v_subject_kind)
                                and (v_used_band is null
                                     or (v_dim = 'rooms' and p.rooms_diff <= v_used_band)
                                     or (v_dim = 'floor' and p.floor_group = v_subject_floor)), false) as in_raw,
                       coalesce(o.gush || '/' || o.helka, p.id::text) as pk,
                       coalesce(o.city, md.city) as deal_city
                  from public.cma_deal_pool(v_prop.lat, v_prop.lng, v_cutoff, v_used_radius,
                                            v_prop.id, v_prop.property_type, v_band_rooms) p
                  left join lateral (select o.gush, o.helka, o.city from public.market_deals_official o
                                      where v_nearby and o.id = p.id) o on true
                  left join lateral (select md.city from public.market_deals md
                                      where v_nearby and md.id = p.id) md on true
              ) q
          ) r
      ) c;

    -- היישובים בשמם הקנוני: רשות המיסים והאתר כותבים אותו יישוב אחרת ("יבנאל" /
    -- "יבניאל"), ולכן השוואה לפי city_id_for_name ולא לפי הטקסט - אחרת היישוב של
    -- הנכס היה נספר "שכן" ו-own_city_count היה 0. פעם אחת לכל שם, לא לכל עסקה.
    if v_nearby then
      select jsonb_agg(distinct coalesce(ci.name, n.raw)),
             coalesce(sum(n.cnt) filter (where n.id is not null and n.id = v_subject_city), 0)
        into v_nearby_cities, v_nearby_local
        from (select r.raw, r.cnt, public.city_id_for_name(r.raw) as id
                from (select x as raw, count(*) as cnt
                        from unnest(v_nearby_raw) x group by x) r) n
        left join public.cities ci on ci.id = n.id
       where n.raw is not null;
    end if;

    -- ---- שכבת השוק: מול מי הנכס הזה מתחרה עכשיו ----
    --
    -- הרדיוס הוא לפחות `cma_similar_radius_meters`, כי מלאי פעיל דליל
    -- בסדר גודל מעסקאות: 1,512 עסקאות מול 31 מודעות באותה עיר.
    -- ובהרחבה ליישובים הסמוכים - לא מעבר לסולם הרגיל: מודעות מכירה ב-15 ק"מ הן
    -- כבר לא "מול מי הנכס מתחרה"
    v_market_radius := greatest(case when v_nearby then v_pool_radius
                                     else coalesce(v_used_radius, v_base_radius) end,
                                v_similar_max);

    select coalesce(jsonb_agg(c order by c.feature_match desc nulls last, c.distance_meters), '[]'::jsonb)
      into v_market_pool
      from (
        select m.id,
               m.title,
               m.rooms,
               m.price,
               m.size_sqm,
               case when m.size_sqm > 0 then round(m.price / m.size_sqm) end as price_per_sqm,
               m.features,
               m.is_own,
               public.cma_feature_similarity(v_prop.features, m.features) as feature_match,
               round(public.geo_distance_meters(v_prop.lat, v_prop.lng, m.lat, m.lng))::numeric
                 as distance_meters
          from (
            select p.id, p.title, nullif(p.rooms, 0) as rooms, p.price, p.features, p.floor,
                   p.property_type,
                   p.lat, p.lng, (p.agent_id = p_agent_id) as is_own,
                   coalesce(p.built_size_sqm, p.size_sqm, p.area_sqm) as size_sqm
              from public.properties p
             where p.status = 'active'
               and p.deal_type = 'sale'
               and p.id is distinct from v_prop.id
               and p.price > 0
               and p.lat is not null and p.lng is not null
               and public.property_type_class(p.property_type)
                   = public.property_type_class(v_prop.property_type)
          ) m
         where public.geo_distance_meters(v_prop.lat, v_prop.lng, m.lat, m.lng) <= v_market_radius
           and (v_used_band is null
                or (v_dim = 'rooms' and m.rooms is not null and v_subject_rooms is not null
                    and abs(m.rooms - v_subject_rooms) <= v_used_band)
                or (v_dim = 'floor' and public.floor_group(m.floor::text) = v_subject_floor))
           -- נכס מיוחד שהשוואת העסקאות שלו נשענה על אותו תת-סוג: גם המתחרים
           and (not v_used_kind or public.property_kind(m.property_type) = v_subject_kind)
      ) c;

    select count(*), count(*) filter (where (x->>'feature_match')::numeric >= v_feat_min)
      into v_market_n, v_market_feat_n
      from jsonb_array_elements(v_market_pool) x;

    v_market_reason := case
      when v_market_n < v_min_market       then 'too_few'
      when v_market_feat_n >= v_min_market then 'features'
      when v_subject_feat_n = 0            then 'subject_features_missing'
      else                                      'rooms_only'
    end;

    -- החציון מושתק מתחת לסף, והרשימה לא: כל שורה בה היא נכס אחד עם
    -- מחיר אחד - עובדה - וחציון משתי מודעות הוא סטטיסטיקה שאין עליה
    -- על מה להישען. אותה הבחנה בדיוק שבין `comparables` ל-`stats`.
    if v_market_reason <> 'too_few' then
      select jsonb_build_object(
               'count',                count(*),
               'median_price',         round(percentile_cont(0.5) within group (order by (x->>'price')::numeric)::numeric),
               'min_price',            min((x->>'price')::numeric),
               'max_price',            max((x->>'price')::numeric),
               'median_price_per_sqm', round(percentile_cont(0.5) within group (
                                          order by (x->>'price_per_sqm')::numeric)
                                          filter (where x->>'price_per_sqm' is not null)::numeric),
               'sqm_sample_size',      count(*) filter (where x->>'price_per_sqm' is not null),
               'own_count',            count(*) filter (where (x->>'is_own')::boolean),
               'feature_matched',      (v_market_reason = 'features')
             )
        into v_market_stats
        from jsonb_array_elements(v_market_pool) x
       where v_market_reason <> 'features'
          or (x->>'feature_match')::numeric >= v_feat_min;
    end if;

    select coalesce(jsonb_agg(s.x || jsonb_build_object('in_market_stats',
             v_market_reason <> 'too_few'
             and (v_market_reason <> 'features'
                  or coalesce((s.x->>'feature_match')::numeric, -1) >= v_feat_min))
             order by s.ord), '[]'::jsonb)
      into v_market_comps
      from (select x, ord
              from jsonb_array_elements(v_market_pool) with ordinality t(x, ord)
             order by ord
             limit v_market_limit) s;
  end if;

  -- ---- שכבת השכונה: עסקאות בלי פין, באותה שכונה ----
  --
  -- עסקה רשמית בלי פין אינה יכולה להיכנס לרדיוס, אבל לרובן יש שם שכונה
  -- מהמאגר (market_deals_official.neighborhood_ids). כאן הן נאספות לפי
  -- השכונה של הנכס - **בלי מרחק ובלי מיקום מומצא**, ובנפרד מ-stats: זו
  -- השוואה מסוג אחר ("באותה שכונה") ולא עוד שורות ברדיוס.
  --
  -- השכונה של הנכס: השיוך שלו, ואם אין - המצולע שהפין שלו נופל בו (אחד
  -- בלבד, כמו תמיד ב-neighborhood_for_point). כך השכבה עובדת גם לנכס בלי
  -- פין שיש לו שכונה, שבו כל הדוח שמעליו ריק.
  v_hood_id := coalesce(
    v_prop.neighborhood_id,
    case when v_prop.lat is not null and v_prop.lng is not null
         then public.neighborhood_for_point(v_prop.city, v_prop.lat, v_prop.lng) end);

  if v_hood_id is not null then
    select n.name into v_hood_name from public.neighborhoods n where n.id = v_hood_id;

    -- החדרים: אותו בנד שהרדיוס בחר, ואם הרדיוס לא הגביל (או לא רץ -
    -- נכס בלי פין) אז ±1, השלב הרופף ביותר שעדיין מסנן. נכס בלי מספר
    -- חדרים - בלי סינון, ואז גם אין מה לומר על חדרים.
    v_hood_band := case when v_band_rooms is null then null
                        else coalesce(v_used_band, 1) end;

    select coalesce(jsonb_agg((to_jsonb(c) - 'rn' - 'total') order by c.sold_at desc), '[]'::jsonb),
           coalesce(max(c.total), 0)
      into v_hood_comps, v_hood_total
      from (
        select h.*, row_number() over (order by h.sold_at desc) as rn,
               count(*) over () as total
          from (
            select o.id, o.property_type, nullif(o.rooms, 0) as rooms, o.sale_price, o.sold_at,
                   o.size_sqm, o.source, 'official'::text as price_basis,
                   case when o.size_sqm > 0 then round(o.sale_price / o.size_sqm) end as price_per_sqm,
                   -- שם שמכסה כמה שכונות (כינוי משותף, "הדר"): העסקה אינה
                   -- ממוקמת בשכונה הזו דווקא, והתצוגה אומרת זאת.
                   (cardinality(o.neighborhood_ids) > 1) as shared_neighborhood,
                   coalesce(public.deal_type_class(o.property_type, o.rooms)
                            = public.property_type_class(v_prop.property_type), false) as same_type,
                   coalesce(public.deal_type_class(o.property_type, o.rooms)
                              = public.property_type_class(v_prop.property_type)
                            and (v_hood_band is null
                                 or abs(nullif(o.rooms, 0) - v_band_rooms) <= v_hood_band), false) as in_stats
              from public.market_deals_official o
             where v_hood_id = any(o.neighborhood_ids)
               and o.lat is null
               and o.sold_at >= v_cutoff
          ) h
      ) c
     where c.rn <= v_city_limit;

    select count(*) into v_hood_in
      from public.market_deals_official o
     where v_hood_id = any(o.neighborhood_ids)
       and o.lat is null
       and o.sold_at >= v_cutoff
       and coalesce(public.deal_type_class(o.property_type, o.rooms)
                      = public.property_type_class(v_prop.property_type)
                    and (v_hood_band is null
                         or abs(nullif(o.rooms, 0) - v_band_rooms) <= v_hood_band), false);

    -- אותה השתקה בדיוק כמו ב-stats: מתחת ל-cma_min_comparables אין חציון,
    -- רק השורות. החציון על **כל** השורות שנספרות, לא רק על המוצגות.
    if v_hood_in >= v_min_comps then
      select jsonb_build_object(
               'count',                count(*),
               'median_price',         round(percentile_cont(0.5) within group (order by o.sale_price)::numeric),
               'min_price',            min(o.sale_price),
               'max_price',            max(o.sale_price),
               'median_price_per_sqm', round(percentile_cont(0.5) within group (
                                          order by o.sale_price / o.size_sqm)
                                          filter (where o.size_sqm > 0)::numeric),
               'sqm_sample_size',      count(*) filter (where o.size_sqm > 0),
               'rooms_band',           v_hood_band
             )
        into v_hood_stats
        from public.market_deals_official o
       where v_hood_id = any(o.neighborhood_ids)
         and o.lat is null
         and o.sold_at >= v_cutoff
         and coalesce(public.deal_type_class(o.property_type, o.rooms)
                        = public.property_type_class(v_prop.property_type)
                      and (v_hood_band is null
                           or abs(nullif(o.rooms, 0) - v_band_rooms) <= v_hood_band), false);
    end if;
  end if;

  -- עסקאות באותה עיר שאי אפשר למקם — מוחזרות בנפרד, לא מעורבבות ברדיוס
  -- ולא נכנסות לסטטיסטיקה. מה שכבר מוצג בשכבת השכונה אינו חוזר כאן.
  select coalesce(jsonb_agg((to_jsonb(c) - 'rn') order by c.sold_at desc), '[]'::jsonb),
         max(c.total)
    into v_city_comps, v_city_n
    from (
      select w.*, row_number() over (order by w.sold_at desc) as rn,
             count(*) over () as total
        from (
      select md.id, md.property_type, md.rooms, md.sale_price, md.sold_at,
             md.source, md.price_basis
        from public.market_deals md
        left join public.properties rp on rp.id = md.related_property_id
       where md.city = v_prop.city
         and md.sold_at >= v_cutoff
         and (rp.id is null or rp.lat is null or rp.lng is null)

      union all

      select o.id, o.property_type, o.rooms, o.sale_price, o.sold_at,
             o.source, 'official'::text
        from public.market_deals_official o
       where o.city = v_prop.city
         and o.sold_at >= v_cutoff
         and (o.lat is null or o.lng is null)
         and (v_hood_id is null or not (v_hood_id = any(coalesce(o.neighborhood_ids, '{}'::uuid[]))))
        ) w
    ) c
   where c.rn <= v_city_limit;

  v_coverage := case
    when v_prop.lat is null or v_prop.lng is null then 'no_location'
    when v_n = 0                                  then 'none'
    when v_n < v_min_comps                        then 'insufficient'
    else 'ok'
  end;

  -- ההשתקה. ממוצע מ-2 עסקאות אינו "ממוצע עם אזהרה" — הוא מספר שאסור לו
  -- לצאת מה-RPC, כי כל מי שיקבל אותו יציג אותו.
  if v_coverage = 'ok' then
    select jsonb_build_object(
             'comparables_count',    count(*),
             'avg_price',            round(avg((x->>'sale_price')::numeric)),
             'median_price',         round(percentile_cont(0.5) within group (order by (x->>'sale_price')::numeric)::numeric),
             'min_price',            min((x->>'sale_price')::numeric),
             'max_price',            max((x->>'sale_price')::numeric),
             'avg_price_per_sqm',    round(avg((x->>'price_per_sqm')::numeric) filter (where x->>'price_per_sqm' is not null)),
             -- הטווח שהבוט מוסר, "מ-₪X עד ₪Y" (20280329090000): הרבעונים ולא min/max,
             -- כי עסקה חריגה אחת מותחת את הקצוות. חציון למ"ר לצד הממוצע - להערכה "כ-".
             'p25_price',            round(percentile_cont(0.25) within group (order by (x->>'sale_price')::numeric)::numeric),
             'p75_price',            round(percentile_cont(0.75) within group (order by (x->>'sale_price')::numeric)::numeric),
             'median_price_per_sqm', round(percentile_cont(0.5) within group (order by (x->>'price_per_sqm')::numeric)
                                       filter (where x->>'price_per_sqm' is not null)::numeric),
             'p25_price_per_sqm',    round(percentile_cont(0.25) within group (order by (x->>'price_per_sqm')::numeric)
                                       filter (where x->>'price_per_sqm' is not null)::numeric),
             'p75_price_per_sqm',    round(percentile_cont(0.75) within group (order by (x->>'price_per_sqm')::numeric)
                                       filter (where x->>'price_per_sqm' is not null)::numeric),
             -- השטח הממוצע של ההשוואות: זה מה שמסביר פער כולל שרחוק
             -- מהפער למ"ר, ובלעדיו שורת ההסבר טוענת בלי להראות.
             'avg_size_sqm',         round(avg((x->>'size_sqm')::numeric) filter (where x->>'size_sqm' is not null)),
             'sqm_sample_size',      count(*) filter (where x->>'price_per_sqm' is not null),
             'same_type_count',      count(*) filter (where (x->>'same_type')::boolean),
             'rooms_band',           case when v_dim = 'rooms' then v_used_band end,
             'asking_basis_count',   count(*) filter (where x->>'price_basis' = 'asking'),
             'official_basis_count', count(*) filter (where x->>'price_basis' = 'official')
           )
      into v_stats
      from jsonb_array_elements(v_comps) x
     where (x->>'in_stats')::boolean;
  else
    v_stats := jsonb_build_object('comparables_count', v_n, 'sample_too_small', true);
  end if;

  select count(*) into v_asking_n
    from jsonb_array_elements(v_comps || v_city_comps || v_hood_comps) x
   where x->>'price_basis' = 'asking';

  select coalesce(jsonb_agg(jsonb_build_object(
           'source', s.source,
           'label',  case s.source
                       when 'platform_derived' then 'עסקאות שנסגרו דרך שוק נדל״ן'
                       when 'tax_authority'    then 'רשות המיסים - מאגר עסקאות מקרקעין'
                       else s.source end,
           'deals',  s.n) order by s.n desc), '[]'::jsonb)
    into v_sources
    from (
      select x->>'source' as source, count(*) as n
        from jsonb_array_elements(v_comps || v_city_comps || v_hood_comps) x
       group by 1
    ) s;

  select to_jsonb(i) - 'property_id' into v_planning
    from public.property_planning_info i where i.property_id = v_prop.id;

  return jsonb_build_object(
    'generated_at', now(),
    'subject', jsonb_build_object(
      'id', v_prop.id, 'title', v_prop.title, 'address', v_prop.address,
      'city', v_prop.city, 'property_type', v_prop.property_type,
      'deal_type', v_prop.deal_type, 'price', v_prop.price, 'rooms', v_prop.rooms,
      'size_sqm', v_subject_size,
      'price_per_sqm', case when v_subject_size > 0 then round(v_prop.price / v_subject_size) end,
      'features', to_jsonb(coalesce(v_prop.features, '{}'::text[])),
      'lat', v_prop.lat, 'lng', v_prop.lng,
      'location_precision', v_prop.location_precision
    ),
    'planning', v_planning,
    'radius_meters_used', v_used_radius,
    'radius_exhausted', (v_used_radius is not null and v_n < v_min_comps),
    'comparables', v_comps,
    'city_comparables', v_city_comps,
    -- שכבת השוק. **מחירים מבוקשים**, ולכן היא לעולם אינה נוגעת ב-stats.
    'market_comparables', v_market_comps,
    'market_stats', v_market_stats,
    -- שכבת השכונה. עסקאות רשמיות בלי פין; **לעולם אינה נוגעת ב-stats**.
    'neighborhood_comparables', v_hood_comps,
    'neighborhood_stats', v_hood_stats,
    'stats', v_stats,
    'data_coverage', jsonb_build_object(
      'status',             v_coverage,
      'comparables_found',  v_n,
      'comparables_in_radius', v_n_all,
      'comparables_same_type', v_n_class,
      'excluded_other_type', greatest(v_n_all - v_n_class, 0),
      -- מה שנשאר בחוץ בגלל מספר החדרים. דוח שמשתיק נתונים חייב לומר
      -- שהשתיק, בדיוק כמו excluded_other_type שלידו.
      -- בהרחבה ליישובים הסמוכים: null. ב-15 ק"מ "עסקאות בגודל אחר" הן מאות שאינן
      -- מתארות את סביבת הנכס.
      'excluded_other_rooms', case when v_nearby then null
                                   when v_used_band is null or v_dim <> 'rooms' or v_used_kind then 0
                                   else greatest(v_n_class - v_n - v_capped, 0) end,
      -- עסקאות באותו גודל שנשארו בחוץ בגלל התקרה לחלקה (20280329090000)
      'excluded_parcel_cap',    v_capped,
      'parcel_cap',             case when v_nearby then v_parcel_cap end,
      'subject_rooms',      v_subject_rooms,
      'rooms_band',         case when v_dim = 'rooms' then v_used_band end,
      'rooms_band_reason',  v_band_reason,
      'similar_radius_meters', v_similar_max,
      'min_required',       v_min_comps,
      'max_deal_age_months',v_max_age,
      'oldest_considered',  v_cutoff,
      'asking_basis_count', v_asking_n,
      'city_comparables_total', coalesce(v_city_n, 0),
      'city_comparables_shown', jsonb_array_length(v_city_comps),
      'has_statistics',     (v_coverage = 'ok'),
      -- שכבת השוק מדווחת את עצמה באותה מידה: כמה יש, כמה תואמים
      -- במאפיינים, על מה החציון נשען, וכמה מאפיינים בכלל רשומים לנכס.
      'market_comparables_total', v_market_n,
      'market_comparables_shown', jsonb_array_length(v_market_comps),
      'market_feature_matched',   v_market_feat_n,
      'market_band_reason',       v_market_reason,
      'market_radius_meters',     v_market_radius,
      'min_market_required',      v_min_market,
      'feature_match_min',        v_feat_min,
      'subject_features_counted', v_subject_feat_n,
      'has_market_statistics',    (v_market_stats is not null),
      'neighborhood_id',                 v_hood_id,
      'neighborhood_name',               v_hood_name,
      'neighborhood_comparables_total',  v_hood_total,
      'neighborhood_comparables_shown',  jsonb_array_length(v_hood_comps),
      'neighborhood_comparables_counted', v_hood_in,
      'neighborhood_rooms_band',         v_hood_band,
      'neighborhood_shared_count',       (select count(*) from jsonb_array_elements(v_hood_comps) x
                                           where (x->>'shared_neighborhood')::boolean),
      'has_neighborhood_statistics',     (v_hood_stats is not null),
      -- הממד של הסולם (20270226090000). ‏rooms_band_reason נושא ערכי
      -- floor_* כש-band_dimension = 'floor'.
      'subject_class',          v_subject_class,
      'band_dimension',         v_dim,
      'subject_floor_group',    v_subject_floor,
      'excluded_other_floor',   case when v_used_band is null or v_dim <> 'floor' then 0
                                     else greatest(v_n_class - v_n, 0) end,
      -- הרדיוס הרחוק ביותר שהסולם בודק: 2,000 מ' בנכס מסחרי
      'max_radius_meters',      greatest((select max(x) from unnest(v_radii) x),
                                         case when v_nearby then v_used_radius end),
      -- היישובים הסמוכים (20280329090000): אותו מספר חדרים מחוץ לסביבה הקרובה
      'nearby_used',            v_nearby,
      'nearby_radius_meters',   v_nearby_max,
      'nearby_cities',          v_nearby_cities,
      'own_city_count',         v_nearby_local,
      -- תת-הסוג של נכס מגורים, והאם הממוצע נשען על אותו תת-סוג
      'subject_kind',           v_subject_kind,
      'kind_matched',           v_used_kind,
      'excluded_other_kind',    case when v_used_kind then greatest(v_n_class - v_n, 0) else 0 end
    ),
    'sources', v_sources
  );
end;
$$;

comment on function public.cma_report_core(uuid, public.properties) is
  'אותו מספר חדרים ביישובים הסמוכים (cma_nearby_radius_meters) כשבסביבה הקרובה אין, באזור דליל בלבד (20280329090000). הגוף של דוח ה-CMA: נכס נושא (שורת properties, גם כזו שנבנתה בזיכרון בלי id) → עסקאות, סולם, שכבות ו-stats. בלי גייט ובלי שליפה - אלה בעטיפות agent_cma_report ו-agent_cma_report_address. docs/cma.md';

revoke all on function public.cma_report_core(uuid, public.properties) from public, anon, authenticated;
grant execute on function public.cma_report_core(uuid, public.properties) to service_role;

-- ---------------------------------------------------------------------------
-- 3. "מה חדש" - טיוטה בלבד; תומר מאשר ומפרסם
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'cma-nearby-towns',
  'דוח CMA ביישוב קטן: גם היישובים הסמוכים',
  E'ביישוב שאין בו די מודעות או עסקאות באותו מספר חדרים, דוח ה-CMA משווה עכשיו לאותו מספר חדרים ביישובים הסמוכים, במקום לערבב דירות בכל הגדלים. בשכירות - ביישובי השוק המקומי, ובמכירה - עסקאות עד 15 ק"מ. הדוח אומר על אילו יישובים ההשוואה נשענת, וגבריאלה עונה בטווח "מ-₪ עד ₪" ובהערכה "כ-₪".',
  'all',
  'cmaAddress');
