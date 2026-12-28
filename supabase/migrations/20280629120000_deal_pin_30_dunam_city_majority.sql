-- עסקאות רשמיות: חלקה עד 30 דונם, ובדיקת עיר לפי הרוב
--
-- שלושה תיקונים אחרי ההרצה הלילית הראשונה של 20280622090000 (28.12.2026):
--
-- 1. **30 דונם ולא 15.** מול עסקאות עם פין לפי כתובת, מרכז חלקה של 15-20 דונם
--    רחוק 69 מ' בחציון (90% עד 119), ושל 20-30 דונם 78 מ' (119). הרדיוס של
--    ה-CMA מתחיל ב-750 מ'. ב-30-50 דונם כבר 134 (207), ומעל 50 - 166 (357).
--    מוסיף כ-1,000 עסקאות, בהרצה הלילית הבאה ולא כאן (נעילה).
-- 2. **רוב העסקאות בעיר, ולא אחת.** עסקה של אפרת בגוש 6705 קיבלה פין ליד לוד,
--    44 ק"מ מהיישוב, כי חמש עסקאות שגויות מאותה חלקה כבר ישבו שם ו"אישרו"
--    אותה. מכל 76,709 הפינים, השגויים (6 באפרת, 2 בנתיבות ו-2 באריאל)
--    רחוקים 43 ק"מ ומעלה ממרכז העיר, וכל השאר עד 13.
-- 3. **ניקוי עשר העסקאות השגויות.** תשע מהן כתב הכפתור: GovMap עצמו ממקם שם את
--    הגוש. לכן גם govmap_deal_save בודקת, אחרת הלחיצה הבאה הייתה מחזירה אותן.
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
  -- ‏true = רוב העסקאות הממוקמות בעיר נמצאות עד ~15 ק"מ; null = אין די פינים להשוות.
  -- ‏פינים שנקבעו כאן אינם מצביעים, אחרת טעות אחת מאשרת את הבאה.
  -- ‏פחות מ-5 פינים אינם פוסלים: פין שגוי אחד היה חוסם את כל הנכונים.
  select case
           when avg((n.lat between p_lat - 0.135 and p_lat + 0.135
                     and n.lng between p_lng - 0.16 and p_lng + 0.16)::integer) > 0.5 then true
           when count(*) >= 5 then false
         end
    from public.market_deals_official n
   where n.city = p_city and n.geocode_source is null
     and n.lat is not null and n.lng is not null;
$$;

comment on function public.deal_point_in_city(text, double precision, double precision) is
  'האם הנקודה ליד רוב העסקאות הממוקמות של העיר (~15 ק"מ). null כשאין בעיר די פינים (5) כדי לפסול. לגוש שגוי במקור.';

revoke all on function public.deal_point_in_city(text, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.deal_point_in_city(text, double precision, double precision) to service_role;

create or replace function public.deal_parcel_point(p_city text, p_gush text, p_helka text)
returns table (lat double precision, lng double precision)
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_lat      double precision;
  v_lng      double precision;
  v_locality text;
begin
  -- ‏בדיקת הצורה לפני ההמרה, בפקודה נפרדת: ב-SQL אחד הסדר אינו מובטח
  if coalesce(p_gush, '') !~ '^\d{1,7}$' or coalesce(p_helka, '') !~ '^\d{1,5}$' then
    return;
  end if;

  select p.lat, p.lng, p.locality_name
    into v_lat, v_lng, v_locality
    from public.parcels_open p
   where p.gush = p_gush::integer
     and p.helka = p_helka::integer
     and p.gush_suffix = 0
     and p.lat is not null and p.lng is not null
     and p.legal_area > 0 and p.legal_area <= 30000;
  if v_lat is null then return; end if;

  -- ‏פרויקט שלם על חלקה אחת, או חלקה ש-GovMap סימן כארוכה מדי
  if (select count(*) from (select 1 from public.market_deals_official o
                             where o.gush = p_gush and o.helka = p_helka
                             limit 400) k) >= 400
     or exists (select 1 from public.market_deals_official t
                 where t.gush = p_gush and t.helka = p_helka
                   and t.geocode_error = 'govmap:parcel_too_large') then
    return;
  end if;

  -- ‏גוש שגוי. עיר בלי די פינים להשוואה: רק חלקה שהקדסטר רושם באותו יישוב
  if coalesce(public.deal_point_in_city(p_city, v_lat, v_lng),
              public.city_name_key(v_locality) = public.city_name_key(p_city), false) then
    return query select v_lat, v_lng;
  end if;
end;
$$;

comment on function public.deal_parcel_point(text, text, text) is
  'מרכז החלקה מ-parcels_open כפין לעסקה רשמית, או אף שורה כשהוא אינו פין (מעל 30 דונם, 400 עסקאות בחלקה, רחוק מרוב העסקאות בעיר). המקום היחיד שבו הכלל כתוב.';

revoke all on function public.deal_parcel_point(text, text, text) from public, anon, authenticated;
grant execute on function public.deal_parcel_point(text, text, text) to service_role;

-- ‏אותו גוף כמו 20280622090000, ועוד בדיקת העיר וניקוי חלקה ארוכה מדי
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
    -- ‏נקודה רחוקה מהעיר: הגוש שגוי. גם כשיש כתובת - הדפדפן עובר לחלקה כשהיא
    -- לא נמצאה, ואינו אומר מאיפה הנקודה.
    if public.deal_point_in_city(p_city, p_lat, p_lng) is false then
      p_lat := null;
      p_lng := null;
      p_reason := 'far_from_city';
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

  -- ‏חלקה ארוכה מדי: גם מרכז החלקה שנקבע לה כאן קודם יורד, לכל העסקאות בה
  if p_lat is null and p_reason = 'parcel_too_large' then
    update public.market_deals_official o
       set lat = null, lng = null, geocode_source = null
     where o.gush = p_gush and o.helka = p_helka and o.geocode_source = 'parcels_open';
  end if;

  -- ‏הפאנל סופר את מה שחוזר כ"קיבלו מיקום"
  return case when p_reason = 'far_from_city' then 0 else v_n end;
end;
$$;

revoke all on function public.govmap_deal_save(text, text, text, text, text, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.govmap_deal_save(text, text, text, text, text, double precision, double precision, text)
  to authenticated;

-- ‏כל הפינים על החלקות האלה שגויים. lat is not null הופך הרצה חוזרת לאפס שורות.
update public.market_deals_official
   set lat = null, lng = null, geocode_source = null,
       geocode_attempted_at = now(), geocode_error = 'govmap:far_from_city'
 where (city, gush, helka) in (('אפרת', '6705', '1'), ('נתיבות', '3992', '8'),
                              ('אריאל', '3570', '66'), ('אריאל', '3570', '105'))
   and lat is not null;
