-- עסקאות לפי מחיר ולפי חדרים (docs/market-deals-official.md, docs/gabriela-live-crm-plan.md)
--
-- 29.12.2026: "אילו דירות 3 חדרים הכי יקרות נמכרו ב-700 מטר?" נענה ב-1.4, 1.13 ו-1 מיליון, כשבמאגר 1.43, 1.4 ו-1.355.
-- הפונקציה מחזירה רק את העסקאות האחרונות (עד 50), והמודל בחר את היקרות מתוכן.
--
-- שני פרמטרים חדשים בסוף, עם ברירת מחדל, ולכן מי שקורא בלעדיהם (market_deals_lookup, agent_market_deals_by_parcel)
-- מקבל אותה תשובה. החתימה השתנתה, ולכן הישנה נמחקת: שתי גרסאות עם ברירות מחדל הן קריאה דו-משמעית.
-- שאר הגוף זהה ל-20271201150000 (md5 של הגוף מול הפרודקשן נבדק).
--
-- ו-gabriela_live_calls.notes: מה שהכלים החזירו בשיחה. ההיסטוריה של שיחה היא טקסט בלבד, ולכן גבריאלה חזרה בה
-- ממספרים נכונים ("לא הגיעו מהמערכת").

drop function if exists public.agent_market_deals_lookup(uuid, text, double precision, double precision, text, text, integer, integer, integer, text, text);

create or replace function public.agent_market_deals_lookup(
  p_agent_id      uuid,
  p_city          text,
  p_lat           double precision default null,
  p_lng           double precision default null,
  p_street        text default null,
  p_house_number  text default null,
  p_radius_m      integer default 300,
  p_months        integer default 24,
  p_limit         integer default 5,
  p_property_type text default null,
  p_neighborhood  text default null,
  p_rooms         numeric default null,
  p_order         text default 'recent'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tier     text;
  v_city     text := nullif(btrim(coalesce(p_city, '')), '');
  v_street   text := nullif(btrim(coalesce(p_street, '')), '');
  v_house    text := nullif(btrim(coalesce(p_house_number, '')), '');
  v_hood     text := nullif(btrim(coalesce(p_neighborhood, '')), '');
  v_radius   integer := least(greatest(coalesce(p_radius_m, 300), 50), 5000);
  v_months   integer := least(greatest(coalesce(p_months, 24), 1), 120);
  v_limit    integer := least(greatest(coalesce(p_limit, 5), 1), 50);
  v_cutoff   date;
  v_mode     text;
  v_city_key text;
  v_canon    text;
  v_st_key   text;
  v_use_house boolean := false;
  v_hood_ids  uuid[];
  v_hood_names text[];
  v_from_street boolean := false;
  v_city_id   uuid;
  v_by_name   integer;
  v_by_pin    integer;
  v_deals    jsonb;
  v_total    integer;
  v_coverage jsonb;
  v_outside  jsonb;
  v_exact_any boolean;
begin
  if p_agent_id is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;

  select m.tier into v_tier
    from public.agency_members m
   where m.id = p_agent_id and m.active = true and m.billing_status = 'active';

  if v_tier is distinct from 'premium' then
    return jsonb_build_object(
      'error',         'tier_required',
      'required_tier', 'premium',
      'detail',        'שאילתת עסקאות היסטוריות זמינה במסלול Elite.');
  end if;

  if v_city is null then
    return jsonb_build_object('error', 'city_required',
      'detail', 'צריך לציין עיר.');
  end if;

  v_cutoff   := (current_date - (v_months || ' months')::interval)::date;
  v_city_key := public.property_text_key(v_city);
  v_st_key   := public.property_text_key(v_street);

  -- עיר בכינוי ("תל אביב", "ת"א", "יהוד") - המאגר נושא את השם ברישום
  -- ("תל אביב - יפו"). city_id_for_name מכירה את city_aliases; שם העיר
  -- ברישום הוא מה שהסוכן הדפדפן כותב ל-market_deals_official.city.
  -- רק כשהמפתח שהוקלד אינו פוגש אף עסקה - כתיב שכבר במאגר נשאר כמו שהוא.
  if not exists (select 1 from public.market_deals_official o
                  where public.property_text_key(o.city) = v_city_key) then
    select c.name into v_canon
      from public.cities c
     where c.id = public.city_id_for_name(v_city);
    if v_canon is not null and public.property_text_key(v_canon) is distinct from v_city_key then
      v_city     := v_canon;
      v_city_key := public.property_text_key(v_canon);
    end if;
  end if;

  -- רחוב שאינו במאגר אבל הוא שם של שכונה בעיר ("גבעת המורה") - שכונה.
  -- רק בלי נקודה: נקודה היא כתובת שגאוקדה, כלומר רחוב אמיתי.
  if v_hood is null and v_street is not null
     and (p_lat is null or p_lng is null)
     and not exists (
       select 1 from public.market_deals_official o
        where public.property_text_key(o.city) = v_city_key
          and public.property_text_key(o.street) = v_st_key)
     and public.neighborhood_ids_for(v_city, v_street) is not null then
    v_hood        := v_street;
    v_street      := null;
    v_from_street := true;
  end if;

  if v_hood is not null then
    v_hood_ids := public.neighborhood_ids_for(v_city, v_hood);
    if v_hood_ids is null then
      return jsonb_build_object(
        'error',  'neighborhood_not_found',
        'detail', 'לא נמצאה שכונה בשם הזה בעיר.',
        'city',   v_city,
        'known_neighborhoods', coalesce((
          select jsonb_agg(n.name order by n.name)
            from public.neighborhoods n
            join public.cities c on c.id = n.city_id
           where c.name_key = public.city_name_key(v_city)
             and not coalesce(n.is_planned, false)), '[]'::jsonb));
    end if;
    select array_agg(n.name order by n.name) into v_hood_names
      from public.neighborhoods n where n.id = any(v_hood_ids);
    select c.id into v_city_id from public.cities c
     where c.name_key = public.city_name_key(v_city) limit 1;
  end if;

  -- מצב הרדיוס דורש **שתי** קואורדינטות. אחת בלבד אינה נקודה.
  if p_lat is not null and p_lng is not null then
    v_mode := 'radius';
  elsif v_hood_ids is not null then
    v_mode := 'neighborhood';
  elsif v_street is not null then
    v_mode := 'street';
    if v_house is not null then
      select exists (
        select 1 from public.market_deals_official o
         where public.property_text_key(o.city) = v_city_key
           and o.sold_at >= v_cutoff
           and public.property_text_key(o.street) = v_st_key
           and public.property_text_key(o.house_number) = public.property_text_key(v_house))
        into v_use_house;
    end if;
    if not exists (
        select 1 from public.market_deals_official o
         where public.property_text_key(o.city) = v_city_key
           and o.sold_at >= v_cutoff
           and public.property_text_key(o.street) = v_st_key)
       and length(coalesce(v_st_key, '')) >= 3 then
      v_mode := 'street_partial';
    end if;
  else
    v_mode := 'city';
  end if;

  with pool as (
    select o.street, o.house_number, o.neighborhood,
           o.gush, o.helka, o.property_type, o.rooms, o.floor,
           o.size_sqm, o.sale_price, o.sold_at,
           case when o.size_sqm > 0
                then round(o.sale_price / o.size_sqm) end as price_per_sqm,
           case when v_mode = 'radius'
                then round(public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng))
           end as distance_meters,
           -- ‏name: לפי שם השכונה במאגר; location: בלי שם מותאם, והפין נופל
           -- במצולע אחד ויחיד (20270211092000)
           case when v_mode = 'neighborhood' then
             case when o.neighborhood_ids && v_hood_ids then 'name' else 'location' end
           end as matched_by
      from public.market_deals_official o
     where public.property_text_key(o.city) = v_city_key
       and o.sold_at >= v_cutoff
       and (p_property_type is null
            or o.property_type is not distinct from p_property_type)
       and (p_rooms is null or o.rooms = p_rooms)
       and (
         case v_mode
           when 'radius' then
             o.lat is not null and o.lng is not null
             and public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng) <= v_radius
           when 'neighborhood' then
             o.neighborhood_ids && v_hood_ids
             or (o.neighborhood_ids is null
                 and o.lat is not null and o.lng is not null
                 and public.neighborhood_for_city_point(v_city_id, v_city, o.lat, o.lng) = any(v_hood_ids))
           when 'street' then
             public.property_text_key(o.street) = v_st_key
             and (not v_use_house
                  or public.property_text_key(o.house_number) = public.property_text_key(v_house))
           when 'street_partial' then
             length(coalesce(public.property_text_key(o.street), '')) >= 3
             and (public.property_text_key(o.street) like '%' || v_st_key || '%'
                  or v_st_key like '%' || public.property_text_key(o.street) || '%')
           else true   -- city
         end
       )
  )
  select coalesce(jsonb_agg((to_jsonb(d) - 'rn' - 'total' - 'n_name' - 'n_pin') order by d.rn), '[]'::jsonb),
         max(d.total), max(d.n_name), max(d.n_pin)
    into v_deals, v_total, v_by_name, v_by_pin
    from (
      select p.*,
             row_number() over (order by case p_order when 'price_desc' then -p.sale_price
                                                      when 'price_asc'  then  p.sale_price end nulls last,
                                         p.sold_at desc,
                                         p.distance_meters asc nulls last) as rn,
             count(*) over () as total,
             count(*) filter (where p.matched_by = 'name') over () as n_name,
             count(*) filter (where p.matched_by = 'location') over () as n_pin
        from pool p
    ) d
   where d.rn <= v_limit;

  if coalesce(v_total, 0) = 0 then
    select jsonb_build_object(
             'deals_in_city', count(*),
             'with_street',   count(*) filter (where o.street is not null),
             'with_location', count(*) filter (where o.lat is not null),
             'first_sold_at', min(o.sold_at),
             'last_sold_at',  max(o.sold_at),
             'top_streets',   coalesce((
               select jsonb_agg(jsonb_build_object('street', s.street, 'deals', s.n) order by s.n desc)
                 from (select o2.street, count(*) as n
                         from public.market_deals_official o2
                        where public.property_text_key(o2.city) = v_city_key
                          and o2.street is not null
                        group by o2.street
                        order by count(*) desc
                        limit 15) s), '[]'::jsonb),
             -- השכונות עם הכי הרבה עסקאות, כמו top_streets
             'top_neighborhoods', coalesce((
               select jsonb_agg(jsonb_build_object('neighborhood', s.name, 'deals', s.n) order by s.n desc)
                 from (select n.name, count(*) as n
                         from public.market_deals_official o2
                         cross join lateral unnest(o2.neighborhood_ids) h(id)
                         join public.neighborhoods n on n.id = h.id
                        where public.property_text_key(o2.city) = v_city_key
                        group by n.name
                        order by count(*) desc
                        limit 15) s), '[]'::jsonb))
      into v_coverage
      from public.market_deals_official o
     where public.property_text_key(o.city) = v_city_key;

    -- רחוב שיש לו עסקאות, אבל **לפני** החלון: "בשנה האחרונה אין" אינו "אין
    -- ברחוב". בלי זה coverage מחזיר רק את הרחובות העמוסים בעיר, והעוזר/ת
    -- אומר/ת "לא מצאתי" על רחוב ששתי עסקאות שלו מלפני 14 חודשים (החלוץ בחדרה,
    -- 24.11.2026). שם מדויק קודם; רק בלעדיו שם דומה, כמו מצב street_partial.
    if v_street is not null and v_mode in ('street', 'street_partial') then
      -- רחוב בשם מדויק שקיים במאגר (בכל תאריך ובכל סוג) אינו עובר לשם דומה:
      -- "הרצל" לא יחזיר "שדרות הרצל" רק כי לרחוב עצמו אין עסקאות מהסוג שסונן.
      select exists (
        select 1 from public.market_deals_official o
         where public.property_text_key(o.city) = v_city_key
           and public.property_text_key(o.street) = v_st_key)
        into v_exact_any;

      with m as (
        select o.street, o.sold_at,
               (public.property_text_key(o.street) = v_st_key) as is_exact
          from public.market_deals_official o
         where public.property_text_key(o.city) = v_city_key
           and o.sold_at < v_cutoff
           and (p_property_type is null
                or o.property_type is not distinct from p_property_type)
           and (p_rooms is null or o.rooms = p_rooms)
           and (public.property_text_key(o.street) = v_st_key
                or (not v_exact_any
                    and length(coalesce(v_st_key, '')) >= 3
                    and length(coalesce(public.property_text_key(o.street), '')) >= 3
                    and (public.property_text_key(o.street) like '%' || v_st_key || '%'
                         or v_st_key like '%' || public.property_text_key(o.street) || '%')))
      )
      select jsonb_build_object(
               'deals',         count(*),
               'first_sold_at', min(m.sold_at),
               'last_sold_at',  max(m.sold_at),
               'streets',       jsonb_agg(distinct m.street),
               'exact_name',    bool_or(m.is_exact))
        into v_outside
        from m
       where m.is_exact or not (select coalesce(bool_or(m2.is_exact), false) from m m2);
      if v_outside is not null and coalesce((v_outside->>'deals')::integer, 0) > 0 then
        v_coverage := coalesce(v_coverage, '{}'::jsonb)
                      || jsonb_build_object('street_outside_window', v_outside);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok',            true,
    'mode',          v_mode,
    'city',          v_city,
    'radius_meters', case when v_mode = 'radius' then v_radius end,
    'neighborhood',  case when v_mode = 'neighborhood' then array_to_string(v_hood_names, ', ') end,
    'neighborhood_from_street', case when v_mode = 'neighborhood' then v_from_street end,
    'matched_by_name',     case when v_mode = 'neighborhood' then coalesce(v_by_name, 0) end,
    'matched_by_location', case when v_mode = 'neighborhood' then coalesce(v_by_pin, 0) end,
    'order',         case when p_order in ('price_desc', 'price_asc') then p_order else 'recent' end,
    'rooms',         p_rooms,
    'months',        v_months,
    'oldest_considered', v_cutoff,
    'house_number_applied', v_use_house,
    'returned',      jsonb_array_length(coalesce(v_deals, '[]'::jsonb)),
    'total_found',   coalesce(v_total, 0),
    'source',        'רשות המיסים - מאגר עסקאות מקרקעין',
    'deals',         coalesce(v_deals, '[]'::jsonb),
    'coverage',      v_coverage);
end $$;

comment on function public.agent_market_deals_lookup(uuid, text, double precision, double precision, text, text, integer, integer, integer, text, text, numeric, text) is
  'עסקאות רשמיות לסוכן/ת (Elite): רדיוס, שכונה, רחוב, רחוב דומה או עיר. p_order: recent / price_desc / price_asc, על כל העסקאות שעונות ולא רק על האחרונות. p_rooms: מספר חדרים מדויק (20280705090000).';

revoke all on function public.agent_market_deals_lookup(uuid, text, double precision, double precision, text, text, integer, integer, integer, text, text, numeric, text)
  from public, anon, authenticated;
grant execute on function public.agent_market_deals_lookup(uuid, text, double precision, double precision, text, text, integer, integer, integer, text, text, numeric, text)
  to service_role;

alter table public.gabriela_live_calls add column if not exists notes jsonb;
comment on column public.gabriela_live_calls.notes is
  'תמצית של מה שכלי הדוחות והעסקאות החזירו בשיחה, עד ארבע (gabriela-live-llm). בלי פרטי לקוחות.';

notify pgrst, 'reload schema';
