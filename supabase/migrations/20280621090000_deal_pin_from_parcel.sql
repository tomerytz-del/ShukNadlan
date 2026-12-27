-- ============================================================================
-- מיקום לעסקה רשמית נקבע אצלנו, בזמן הקליטה, לפי גוש וחלקה
--
-- ## מה היה
--
-- עסקה מחוץ לעפולה קיבלה פין רק כשמנהל/ת הפלטפורמה לחץ/ה "השלמת מיקום
-- לעסקאות" והשאיר/ה את הדפדפן פתוח: GovMap מותר מצד הלקוח בלבד (docs/govmap.md),
-- ולכן אי אפשר לתזמן אותו. ב-27.12.2026 חסר פין ל-13,260 מ-87,437 עסקאות,
-- והכפתור חזר כל 7 ימים על אותן עסקאות ש-GovMap כבר לא מצא: ~11,700 באותו
-- יום, אפס הצלחות.
--
-- ## מה נכנס
--
-- ‏`parcels_open` - עותק של שכבת החלקות מ-data.gov.il, ברישיון פתוח
-- (docs/parcels-open.md) - נותן מרכז חלקה בשרת. נמדד מול ~50,000 עסקאות
-- שהפין שלהן לפי כתובת: חציון 8 מ' בחלקה של עד 2 דונם, ‏57 מ' ב-10-20 דונם.
--
--   1. ‏deal_parcel_point(עיר, גוש, חלקה) - הכלל היחיד: מתי מרכז החלקה הוא פין.
--      ‏deal_pin_for(...) - הסדר: נקודת הבית מעסקה אחרת באותה כתובת, ואז החלקה.
--   2. טריגר - עסקה חדשה, מכל מסלול קליטה, נולדת עם פין; וכתובת שהושלמה
--      אחר כך מחליפה פין של חלקה.
--   3. ‏deal_parcel_pins_fill() - משימה לילית. **המילוי הראשון הוא ההרצה הראשונה
--      שלה ולא כאן:** המיגרציה מחזיקה נעילה על הטבלה עד סופה.
--   4. התור של הכפתור: כישלון של GovMap חוזר אחרי 90 יום ולא אחרי 7, ועסקה עם
--      כתובת שיושבת על מרכז חלקה נשארת בו, כדי לקבל את נקודת הבית.
--   5. ‏location_point_candidates (גבריאלה) - מרכז חלקה אינו ראיה לכתובת.
--
-- ## מתי מרכז חלקה אינו פין
--
-- | תנאי | למה |
-- | --- | --- |
-- | שטח לא ידוע או מעל 15 דונם | חלקת פרויקט או משק: נקודה אחת לשכונה שלמה |
-- | ‏400 עסקאות ומעלה באותה חלקה | השטח הרשום אינו תמיד אמין: 16547/5 בנוף הגליל רשומה 5.5 דונם, ויושבות עליה 641 עסקאות. המרבי בחלקה ש-GovMap אישר: 350. **לא צפיפות** - מגדלים על חצי דונם באור יהודה תקינים |
-- | אין אף עסקה ממוקמת של אותה עיר ב-15 ק"מ | גוש שגוי במקור. ב-`cities` אין קואורדינטות, ולכן ההשוואה לעסקאות. במילוי הראשון לא נתפסה אף אחת; זו הגנה לקליטה הבאה |
-- | עיר עם שכבת כתובות (עפולה) ולעסקה יש כתובת | הפין שלה מגיע מהעירייה תוך דקות; רק אחרי 3 "לא נמצא" - החלקה |
--
-- | ‏GovMap סימן את החלקה parcel_too_large | צרה וארוכה: השטח קטן והצלע מעל 250 מ' |
--
-- פין של כתובת או של GovMap לא זז לעולם. ‏`geocode_source = 'parcels_open'` מסמן
-- מרכז חלקה, ורק הוא מוחלף או נמחק.
-- תיעוד: docs/parcels-open.md, "פין לעסקאות"
-- ============================================================================

alter table public.market_deals_official add column if not exists geocode_source text;
comment on column public.market_deals_official.geocode_source is
  'מאיפה הפין: parcels_open = מרכז החלקה מהמאגר הפתוח; address_copy = הועתק מעסקה באותה כתובת; null = העירייה או GovMap. 20280621090000.';

-- ---------------------------------------------------------------------------
-- 1. הכלל
-- ---------------------------------------------------------------------------
create or replace function public.deal_parcel_point(p_city text, p_gush text, p_helka text)
returns table (lat double precision, lng double precision)
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  -- ‏בדיקת הצורה לפני ההמרה, בפקודה נפרדת: ב-SQL אחד הסדר אינו מובטח
  if coalesce(p_gush, '') !~ '^\d{1,7}$' or coalesce(p_helka, '') !~ '^\d{1,5}$' then
    return;
  end if;

  return query
  select p.lat::double precision, p.lng::double precision
    from public.parcels_open p
   where p.gush = p_gush::integer
     and p.helka = p_helka::integer
     and p.gush_suffix = 0
     and p.lat is not null and p.lng is not null
     and p.legal_area > 0 and p.legal_area <= 15000
     and (select count(*) from (select 1 from public.market_deals_official o
                                 where o.gush = p_gush and o.helka = p_helka
                                 limit 400) k) < 400
     and not exists (select 1 from public.market_deals_official t
                      where t.gush = p_gush and t.helka = p_helka
                        and t.geocode_error = 'govmap:parcel_too_large')
     -- ‏יש בעיר עסקאות ממוקמות, ואף אחת מהן לא בסביבה: הגוש שגוי.
     -- ‏רק פינים שלא נקבעו כאן - אחרת טעות אחת מאשרת את הבאה.
     and (exists (
            select 1 from public.market_deals_official n
             where n.city = p_city and n.geocode_source is null
               and n.lat between p.lat::double precision - 0.135 and p.lat::double precision + 0.135
               and n.lng between p.lng::double precision - 0.16 and p.lng::double precision + 0.16)
          -- ‏עיר בלי אף פין להשוואה: רק חלקה שהקדסטר רושם באותו יישוב
          or (public.city_name_key(p.locality_name) = public.city_name_key(p_city)
              and not exists (
                select 1 from public.market_deals_official n
                 where n.city = p_city and n.geocode_source is null and n.lat is not null)));
end;
$$;

comment on function public.deal_parcel_point(text, text, text) is
  'מרכז החלקה מ-parcels_open כפין לעסקה רשמית, או אף שורה כשהוא אינו פין (מעל 15 דונם, 400 עסקאות בחלקה, רחוק מהעיר). המקום היחיד שבו הכלל כתוב.';

revoke all on function public.deal_parcel_point(text, text, text) from public, anon, authenticated;
grant execute on function public.deal_parcel_point(text, text, text) to service_role;

create or replace function public.deal_pin_for(
  p_city text, p_street text, p_house_number text, p_gush text, p_helka text, p_attempts integer
)
returns table (lat double precision, lng double precision, source text)
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if nullif(btrim(coalesce(p_street, '')), '') is not null
     and nullif(btrim(coalesce(p_house_number, '')), '') is not null then
    -- ‏אותו בניין = אותו פין, אחרת ה-CMA מודד שני מרחקים לבית אחד
    return query
    select o.lat, o.lng, 'address_copy'::text
      from public.market_deals_official o
     where o.city = p_city
       and public.street_name_key(o.street) = public.street_name_key(p_street)
       and o.street = p_street and o.house_number = p_house_number
       and o.lat is not null and o.lng is not null
       and o.geocode_source is distinct from 'parcels_open'
     limit 1;
    if found then return; end if;

    -- ‏עיר עם שכבת כתובות: geocode-backfill ייתן את נקודת הבית
    if coalesce(p_attempts, 0) < 3
       and exists (select 1 from public.city_geocode_sources s
                    where s.active and s.city_key = public.city_name_key(p_city)) then
      return;
    end if;
  end if;

  return query
  select d.lat, d.lng, 'parcels_open'::text
    from public.deal_parcel_point(p_city, p_gush, p_helka) d;
end;
$$;

comment on function public.deal_pin_for(text, text, text, text, text, integer) is
  'הפין לעסקה רשמית: נקודת הבית מעסקה אחרת באותה כתובת, ואז מרכז החלקה. בלי שורה - אין פין. לטריגר ולמשימה הלילית.';

revoke all on function public.deal_pin_for(text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.deal_pin_for(text, text, text, text, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 2. בזמן הקליטה, וכשכתובת מושלמת
-- ---------------------------------------------------------------------------
create or replace function public.market_deals_official_parcel_pin()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_pin record;
begin
  if tg_op = 'UPDATE' then
    if (new.street, new.house_number) is not distinct from (old.street, old.house_number) then
      return new;
    end if;
    -- ‏הכתובת הגיעה אחרי הפין: מרכז החלקה מפנה את מקומו לנקודת הבית
    if old.geocode_source = 'parcels_open' and new.lat is not distinct from old.lat then
      new.lat := null;
      new.lng := null;
      new.geocode_source := null;
      new.geocode_attempts := 0;
      new.geocode_attempted_at := null;
      new.geocode_error := null;
    end if;
  end if;
  if new.lat is not null and new.lng is not null then return new; end if;

  select * into v_pin
    from public.deal_pin_for(new.city, new.street, new.house_number, new.gush, new.helka, new.geocode_attempts);
  if v_pin.lat is not null then
    new.lat := v_pin.lat;
    new.lng := v_pin.lng;
    new.geocode_source := v_pin.source;
  end if;
  return new;
exception when others then
  -- ‏פין חסר יושלם בלילה; עסקה שלא נקלטה אובדת
  raise warning 'market_deals_official_parcel_pin %/%: %', new.gush, new.helka, sqlerrm;
  return new;
end;
$$;

revoke all on function public.market_deals_official_parcel_pin() from public, anon, authenticated;

drop trigger if exists market_deals_official_parcel_pin on public.market_deals_official;
create trigger market_deals_official_parcel_pin
  before insert or update of street, house_number on public.market_deals_official
  for each row execute function public.market_deals_official_parcel_pin();

-- ---------------------------------------------------------------------------
-- 3. מה שנשאר: כל לילה
-- ---------------------------------------------------------------------------
create or replace function public.deal_parcel_pins_fill()
returns jsonb
language plpgsql
security definer
set search_path to ''
set statement_timeout to '120s'
as $$
declare
  v_cleared integer;
  v_filled  integer;
begin
  -- ‏חלקה שהגיעה ל-400 עסקאות אחרי שהראשונות בה כבר קיבלו פין: היא פרויקט
  -- שלם, והפינים של מרכז החלקה (ורק הם) יורדים.
  with big as (
    select o.gush, o.helka
      from public.market_deals_official o
     where o.gush is not null and o.helka is not null
     group by o.gush, o.helka
    having count(*) >= 400 and bool_or(o.geocode_source = 'parcels_open')
  )
  update public.market_deals_official o
     set lat = null, lng = null, geocode_source = null
    from big b
   where o.gush = b.gush and o.helka = b.helka and o.geocode_source = 'parcels_open';
  get diagnostics v_cleared = row_count;

  with todo as materialized (
    select o.id, o.city, o.street, o.house_number, o.gush, o.helka, o.geocode_attempts
      from public.market_deals_official o
     where o.lat is null or o.lng is null
  ), points as materialized (
    select g.*, d.lat, d.lng, d.source
      from (select distinct t.city, t.street, t.house_number, t.gush, t.helka, t.geocode_attempts
              from todo t) g
     cross join lateral public.deal_pin_for(g.city, g.street, g.house_number, g.gush, g.helka,
                                            g.geocode_attempts) d
  )
  update public.market_deals_official o
     set lat = p.lat, lng = p.lng, geocode_source = p.source
    from todo t
    join points p
      on (p.city, p.street, p.house_number, p.gush, p.helka, p.geocode_attempts)
         is not distinct from
         (t.city, t.street, t.house_number, t.gush, t.helka, t.geocode_attempts)
   where o.id = t.id;
  get diagnostics v_filled = row_count;

  return jsonb_build_object('filled', v_filled, 'cleared', v_cleared);
end;
$$;

comment on function public.deal_parcel_pins_fill() is
  'משלימה פין לעסקאות רשמיות (deal_pin_for). cron לילי deal-parcel-pins. אינה מזיזה פין של כתובת.';

revoke all on function public.deal_parcel_pins_fill() from public, anon, authenticated;
grant execute on function public.deal_parcel_pins_fill() to service_role;

do $do$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - התזמון לא נוצר';
    return;
  end if;
  perform cron.schedule('deal-parcel-pins', '13 2 * * *', 'select public.deal_parcel_pins_fill()');
end $do$;

-- ---------------------------------------------------------------------------
-- 4. התור של הכפתור: כישלון של GovMap ממתין 90 יום, לא 7
-- ---------------------------------------------------------------------------
create or replace function public.govmap_deal_locations(p_limit integer default 150)
returns table (
  city         text,
  street       text,
  house_number text,
  gush         text,
  helka        text,
  deals        integer
)
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin';
  end if;

  return query
  select o.city, o.street, o.house_number, o.gush, o.helka, count(*)::integer
    from public.market_deals_official o
   where (o.lat is null or o.lng is null
          -- ‏מרכז חלקה לעסקה עם כתובת: GovMap עדיין יכול לתת את הבית עצמו
          or (o.geocode_source = 'parcels_open' and btrim(o.city) <> 'עפולה'
              and nullif(btrim(coalesce(o.street, '')), '') is not null
              and nullif(btrim(coalesce(o.house_number, '')), '') is not null))
     and nullif(btrim(coalesce(o.city, '')), '') is not null
     and (
       -- מחוץ לעפולה: כתובת או חלקה
       (btrim(o.city) <> 'עפולה'
        and ((nullif(btrim(coalesce(o.street, '')), '') is not null
              and nullif(btrim(coalesce(o.house_number, '')), '') is not null)
             or (o.gush ~ '^\d+$' and o.helka ~ '^\d+$')))
       -- בעפולה: רק עסקה בלי כתובת, עם חלקה. כתובת נשארת של השכבה העירונית.
       or (btrim(o.city) = 'עפולה'
           and (nullif(btrim(coalesce(o.street, '')), '') is null
                or nullif(btrim(coalesce(o.house_number, '')), '') is null)
           and o.gush ~ '^\d+$' and o.helka ~ '^\d+$')
     )
     and (o.geocode_attempted_at is null
          or o.geocode_attempted_at < now() - case when o.geocode_error like 'govmap:%'
                                                   then interval '90 days'
                                                   else interval '7 days' end)
   group by o.city, o.street, o.house_number, o.gush, o.helka
   order by bool_or(o.lat is null) desc, count(*) desc, o.city, o.street, o.house_number
   limit greatest(1, least(coalesce(p_limit, 150), 500));
end;
$$;

revoke all on function public.govmap_deal_locations(integer) from public, anon, authenticated;
grant execute on function public.govmap_deal_locations(integer) to authenticated;

-- ‏אותו גוף כמו 20270105090000, ועוד: מחליפה גם פין של מרכז חלקה
create or replace function public.govmap_deal_save(
  p_city         text,
  p_street       text,
  p_house_number text,
  p_gush         text,
  p_helka        text,
  p_lat          double precision,
  p_lng          double precision,
  p_reason       text default null
)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_n integer;
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin';
  end if;

  if p_lat is not null or p_lng is not null then
    if p_lat is null or p_lng is null
       or p_lat not between 29.3 and 33.5 or p_lng not between 34.2 and 35.95 then
      raise exception 'bad_coordinates';
    end if;
  elsif coalesce(p_reason, '') not in ('not_found', 'parcel_too_large') then
    raise exception 'bad_reason';
  end if;

  update public.market_deals_official o
     set lat = case when p_lat is not null then p_lat else o.lat end,
         lng = case when p_lat is not null then p_lng else o.lng end,
         geocode_source = case when p_lat is not null then null else o.geocode_source end,
         geocode_attempted_at = now(),
         geocode_error = case when p_lat is not null then null else 'govmap:' || p_reason end
   where (o.lat is null or o.lng is null or o.geocode_source = 'parcels_open')
     and o.city = p_city
     and o.street is not distinct from p_street
     and o.house_number is not distinct from p_house_number
     and o.gush is not distinct from p_gush
     and o.helka is not distinct from p_helka;

  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.govmap_deal_save(text, text, text, text, text, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.govmap_deal_save(text, text, text, text, text, double precision, double precision, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. גבריאלה: מרכז חלקה אינו ראיה לכתובת
--
-- אותו גוף כמו 20280508090000 (md5 מול הפרודקשן), ועוד תנאי אחד בכתובות.
-- ---------------------------------------------------------------------------
create or replace function public.location_point_candidates(
  p_lat double precision,
  p_lng double precision
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
-- מתחת ל-4 השניות של הלקוח (‏LOOKUP_TIMEOUT_MS): השרת עוצר ראשון
set statement_timeout to '3500ms'
as $$
declare
  -- ~155 מ' לכל כיוון לחלקות ולכתובות, ~1.1 ק"מ לעיר
  v_dlat      double precision := 0.0014;
  v_dlng      double precision;
  v_city_dlat double precision := 0.01;
  v_city_dlng double precision;
  v_parcels   jsonb;
  v_addresses jsonb;
  v_city      text;
  v_city_m    integer;
begin
  -- אותה תיבה של בדיקות הנקודה הקיימות (govmap_deal_locations, planning_links)
  -- ושל inIsrael ב-location-point.ts
  if p_lat is null or p_lng is null
     or p_lat not between 29.3 and 33.5
     or p_lng not between 34.2 and 35.95 then
    return jsonb_build_object('error', 'out_of_range');
  end if;

  v_dlng      := v_dlat / cos(radians(p_lat));
  v_city_dlng := v_city_dlat / cos(radians(p_lat));

  -- המרחק מחושב פעם אחת לשורה (lateral), ומשמש גם למיון
  select coalesce(jsonb_agg(jsonb_build_object(
           'gush', x.gush, 'helka', x.helka, 'gush_suffix', x.gush_suffix,
           'locality_name', x.locality_name, 'distance_m', round(x.d)::integer)
         order by x.d), '[]'::jsonb)
    into v_parcels
    from (
      select p.gush, p.helka, p.gush_suffix, p.locality_name, g.d
        from public.parcels_open p
        cross join lateral (select public.geo_distance_meters(p_lat, p_lng, p.lat::float8, p.lng::float8) as d) g
       where p.lat is not null and p.lng is not null
         and p.lat between (p_lat - v_dlat)::numeric and (p_lat + v_dlat)::numeric
         and p.lng between (p_lng - v_dlng)::numeric and (p_lng + v_dlng)::numeric
       order by g.d
       limit 3
    ) x;

  -- כתובת אחת לכל רחוב+בית: בבניין יש עשרות עסקאות באותו פין
  select coalesce(jsonb_agg(jsonb_build_object(
           'city', y.city, 'street', y.street, 'house_number', y.house_number,
           'distance_m', round(y.d)::integer)
         order by y.d), '[]'::jsonb)
    into v_addresses
    from (
      select o.city, o.street, o.house_number, min(g.d) as d
        from public.market_deals_official o
        cross join lateral (select public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng) as d) g
       where o.lat is not null and o.lng is not null
         and o.street is not null and btrim(o.street) <> ''
         and o.geocode_source is distinct from 'parcels_open'
         and o.lat between p_lat - v_dlat and p_lat + v_dlat
         and o.lng between p_lng - v_dlng and p_lng + v_dlng
       group by o.city, o.street, o.house_number
       order by min(g.d)
       limit 3
    ) y;

  -- העיר: מהכתובת הקרובה כשיש (היא כבר עד ~155 מ'). רק בלעדיה - התיבה הגדולה.
  if jsonb_array_length(v_addresses) > 0 and nullif(btrim(v_addresses->0->>'city'), '') is not null then
    v_city   := v_addresses->0->>'city';
    v_city_m := (v_addresses->0->>'distance_m')::integer;
  else
    select o.city, round(g.d)::integer
      into v_city, v_city_m
      from public.market_deals_official o
      cross join lateral (select public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng) as d) g
     where o.lat is not null and o.lng is not null
       and o.city is not null and btrim(o.city) <> ''
       and o.lat between p_lat - v_city_dlat and p_lat + v_city_dlat
       and o.lng between p_lng - v_city_dlng and p_lng + v_city_dlng
     order by g.d
     limit 1;
  end if;

  return jsonb_build_object(
    'parcels',         v_parcels,
    'addresses',       v_addresses,
    'city',            v_city,
    'city_distance_m', v_city_m
  );
end;
$$;

revoke all on function public.location_point_candidates(double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.location_point_candidates(double precision, double precision)
  to service_role;
