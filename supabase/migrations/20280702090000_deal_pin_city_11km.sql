-- עסקאות רשמיות: בדיקת העיר עד ~11 ק"מ, וחוזרת כל לילה
--
-- ההרצה הלילית של 29.12.2026 מיקמה ביבנה 70 עסקאות של בני עי"ש: הן רשומות
-- בגוש 4922 חלקה 16, וכמעט בוודאות הכוונה ל-4992 חלקה 16, ששם רשומות 276 עסקאות
-- של היישוב מאותם חודשים. יבנה רחוקה 12.5 ק"מ, ו-deal_point_in_city אפשרה ~15.
--
-- 1. המרחק ירד ל-~11 ק"מ. על כל הפינים הקיימים הכלל פוסל רק את 70 האלה.
-- 2. הן מנוקות כאן, ולא רק בלילה: הן ליד עסקאות של יבנה, בדוחות CMA.
-- 3. deal_parcel_pins_fill בודקת שוב כל לילה את הפינים **שלנו** (parcels_open).
--
-- הבדיקה: scripts/deal_parcel_pin_test.py. התיעוד: docs/parcels-open.md

create or replace function public.deal_point_in_city(
  p_city text, p_lat double precision, p_lng double precision
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  -- ‏true = רוב העסקאות הממוקמות בעיר נמצאות עד ~11 ק"מ; null = אין די פינים להשוות.
  -- ‏פינים שנקבעו כאן אינם מצביעים, אחרת טעות אחת מאשרת את הבאה.
  -- ‏פחות מ-5 פינים אינם פוסלים: פין שגוי אחד היה חוסם את כל הנכונים.
  select case
           when avg((n.lat between p_lat - 0.10 and p_lat + 0.10
                     and n.lng between p_lng - 0.117 and p_lng + 0.117)::integer) > 0.5 then true
           when count(*) >= 5 then false
         end
    from public.market_deals_official n
   where n.city = p_city and n.geocode_source is null
     and n.lat is not null and n.lng is not null;
$$;

comment on function public.deal_point_in_city(text, double precision, double precision) is
  'האם הנקודה ליד רוב העסקאות הממוקמות של העיר (~11 ק"מ). null כשאין בעיר די פינים (5) כדי לפסול. לגוש שגוי במקור.';

revoke all on function public.deal_point_in_city(text, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.deal_point_in_city(text, double precision, double precision) to service_role;

-- ‏אותו גוף כמו 20280622090000, ועוד בדיקת העיר החוזרת
create or replace function public.deal_parcel_pins_fill()
returns jsonb
language plpgsql
security definer
set search_path to ''
set statement_timeout to '120s'
as $$
declare
  v_cleared integer;
  v_far     integer;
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

  -- ‏בדיקת העיר חוזרת על הפינים שלנו: הכלל או הרוב בעיר משתנים אחרי שנקבעו
  with far as materialized (
    select g.city, g.gush, g.helka
      from (select o.city, o.gush, o.helka, min(o.lat) as lat, min(o.lng) as lng
              from public.market_deals_official o
             where o.geocode_source = 'parcels_open'
             group by o.city, o.gush, o.helka) g
     where public.deal_point_in_city(g.city, g.lat, g.lng) is false
  )
  update public.market_deals_official o
     set lat = null, lng = null, geocode_source = null
    from far f
   where o.city = f.city and o.gush = f.gush and o.helka = f.helka
     and o.geocode_source = 'parcels_open';
  get diagnostics v_far = row_count;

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

  return jsonb_build_object('filled', v_filled, 'cleared', v_cleared + v_far);
end;
$$;

comment on function public.deal_parcel_pins_fill() is
  'משלימה פין לעסקאות רשמיות (deal_pin_for). cron לילי deal-parcel-pins. אינה מזיזה פין של כתובת.';

revoke all on function public.deal_parcel_pins_fill() from public, anon, authenticated;
grant execute on function public.deal_parcel_pins_fill() to service_role;

-- ‏אין טריגר על lat/lng. geocode_source הופך הרצה חוזרת לאפס שורות.
update public.market_deals_official
   set lat = null, lng = null, geocode_source = null
 where city = 'בני עי"ש' and gush = '4922' and helka = '16'
   and geocode_source = 'parcels_open';
