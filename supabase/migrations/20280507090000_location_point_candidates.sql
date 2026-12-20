-- ============================================================================
-- מיקום שנשלח בוואטסאפ (Pin) → גוש/חלקה וכתובת קרובה, בלי GovMap
--
-- ## למה
--
-- סוכן/ת ששולח/ת לגבריאלה נקודה על המפה ומבקש/ת עסקאות או דוח שווי קיבל/ה
-- "הדוח עובד רק לפי כתובת או גוש וחלקה". ‏agent_market_deals_lookup כבר
-- מקבלת p_lat/p_lng (מצב radius), ו-agent_cma_report_address מקבלת גוש
-- וחלקה - חסר רק התרגום של הנקודה.
--
-- ## מה הפונקציה מחזירה
--
-- **מועמדים ולא הכרעה.** ההכרעה (מה מספיק קרוב כדי לומר "זו החלקה" או "זו
-- הכתובת", ומתי לשאול) יושבת ב-location-point.ts, כפונקציה טהורה שנבדקת בלי
-- מסד. כאן רק השאילתה:
--
--   parcels   - עד 3 חלקות מ-parcels_open שמרכזן הקרוב לנקודה (עד ~150 מ').
--               בשכבה יש נקודה לחלקה ולא צורה (docs/parcels-open.md), ולכן
--               זו "החלקה שמרכזה הקרוב" ולא "החלקה שמכילה" - הקוד מחליט רק
--               כשהקרובה ברורה.
--   addresses - עד 3 כתובות שונות מעסקאות רשות המיסים (market_deals_official)
--               עם פין, הקרובות לנקודה (עד ~150 מ').
--   city      - העיר של העסקה הקרובה עד ~1 ק"מ, כפי שהיא כתובה במאגר
--               העסקאות (השם שהכלים מחפשים לפיו).
--
-- נקודה מחוץ לתיבת ישראל - out_of_range, בלי שאילתה.
--
-- ## האינדקס
--
-- בלעדיו התיבה על parcels_open היא סריקה מלאה של 1.1 מיליון שורות (1.6 שניות,
-- נמדד 20.12.2026). ‏lat/lng הן numeric, ולכן הגבולות מומרים ל-numeric -
-- השוואה ל-double precision ממירה את העמודה ומוותרת על האינדקס.
-- ============================================================================

create index if not exists parcels_open_latlng_idx
  on public.parcels_open (lat, lng)
  where lat is not null and lng is not null;

create or replace function public.location_point_candidates(
  p_lat double precision,
  p_lng double precision
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set statement_timeout to '5s'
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
  if p_lat is null or p_lng is null
     or p_lat not between 29.3 and 33.5
     or p_lng not between 34.1 and 36.0 then
    return jsonb_build_object('error', 'out_of_range');
  end if;

  v_dlng      := v_dlat / cos(radians(p_lat));
  v_city_dlng := v_city_dlat / cos(radians(p_lat));

  select coalesce(jsonb_agg(to_jsonb(x) order by x.distance_m), '[]'::jsonb)
    into v_parcels
    from (
      select p.gush, p.helka, p.gush_suffix, p.locality_name,
             p.legal_area,
             round(public.geo_distance_meters(p_lat, p_lng, p.lat::float8, p.lng::float8))::integer as distance_m
        from public.parcels_open p
       where p.lat is not null and p.lng is not null
         and p.lat between (p_lat - v_dlat)::numeric and (p_lat + v_dlat)::numeric
         and p.lng between (p_lng - v_dlng)::numeric and (p_lng + v_dlng)::numeric
       order by public.geo_distance_meters(p_lat, p_lng, p.lat::float8, p.lng::float8)
       limit 3
    ) x;

  -- כתובת אחת לכל רחוב+בית: בבניין יש עשרות עסקאות באותו פין
  select coalesce(jsonb_agg(to_jsonb(y) order by y.distance_m), '[]'::jsonb)
    into v_addresses
    from (
      select a.city, a.street, a.house_number, a.distance_m
        from (
          select distinct on (o.city, o.street, o.house_number)
                 o.city, o.street, o.house_number,
                 round(public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng))::integer as distance_m
            from public.market_deals_official o
           where o.lat is not null and o.lng is not null
             and o.street is not null and btrim(o.street) <> ''
             and o.lat between p_lat - v_dlat and p_lat + v_dlat
             and o.lng between p_lng - v_dlng and p_lng + v_dlng
           order by o.city, o.street, o.house_number,
                    public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng)
        ) a
       order by a.distance_m
       limit 3
    ) y;

  select o.city, round(public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng))::integer
    into v_city, v_city_m
    from public.market_deals_official o
   where o.lat is not null and o.lng is not null
     and o.city is not null and btrim(o.city) <> ''
     and o.lat between p_lat - v_city_dlat and p_lat + v_city_dlat
     and o.lng between p_lng - v_city_dlng and p_lng + v_city_dlng
   order by public.geo_distance_meters(p_lat, p_lng, o.lat, o.lng)
   limit 1;

  return jsonb_build_object(
    'parcels',         v_parcels,
    'addresses',       v_addresses,
    'city',            v_city,
    'city_distance_m', v_city_m
  );
end;
$$;

comment on function public.location_point_candidates(double precision, double precision) is
  'מיקום מוואטסאפ: חלקות (parcels_open) וכתובות (עסקאות) קרובות לנקודה, ועיר. מועמדים בלבד - ההכרעה ב-location-point.ts. service_role בלבד.';

revoke all on function public.location_point_candidates(double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.location_point_candidates(double precision, double precision)
  to service_role;

-- ---------------------------------------------------------------------------
-- "מה חדש" - טיוטה בלבד. תומר מאשר ומפרסם (הסקיל whats-new).
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'gabriela-location-pin',
  'גבריאלה: עסקאות ודוח שווי לפי מיקום ששולחים בוואטסאפ',
  E'אפשר לשלוח לגבריאלה מיקום (📎 ← מיקום) ולבקש עסקאות או דוח שווי לנקודה.\n\n'
  || E'• גבריאלה אומרת לאיזה גוש/חלקה או כתובת המיקום תורגם\n'
  || E'• עסקאות נשלפות ברדיוס סביב הנקודה עצמה\n'
  || E'• כשאי אפשר לתרגם את הנקודה בוודאות, גבריאלה תבקש כתובת או גוש וחלקה ולא תנחש\n'
  || E'• וגם: כל המודעות מיד 2 ומדלן אצל גבריאלה הן של בעלים פרטיים, ולכן "בלי תיווך" עובד בחיפוש',
  'all',
  null);
