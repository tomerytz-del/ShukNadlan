-- cma_deal_pool: הסיווג פעם אחת לצירוף, ומסגרת לאינדקס (20271223120000)
--
-- הממצא performance:slow_query (3.12.2026): property_recent_deals - "עסקאות
-- אחרונות בסביבה" בדף הנכס - ממוצע 912ms, 52 קריאות ביום. כל הזמן בבריכה:
--
-- 1. deal_type_class / deal_property_kind / floor_group נקראו לכל עסקה. אלה
--    פונקציות SQL עם SET search_path, ולכן אינן מוטמעות ועולות כ-0.27ms לקריאה
--    (2,000 קריאות: 550ms; אותן קריאות לכל צירוף שונה: 13ms). בבריכה של 2,000 מ'
--    בעפולה 790 עסקאות ו-17 צירופים של (סוג, חדרים); בכל המאגר 58.
-- 2. המרחק חושב לכל 74 אלף העסקאות במאגר: אין מסגרת שהאינדקס (lat, lng) יכול
--    לעבוד איתה.
--
-- התיקון: ty ו-fl - הסיווג וקבוצת הקומה פעם אחת לכל ערך שונה; ומסגרת סביב
-- הרדיוס לפני המרחק המדויק. tops ו-hp מסומנים materialized כי עם המסגרת
-- המתכנן מעריך שורה אחת לבריכה ומריץ אותם מחדש לכל עסקה.
--
-- מתחיל מהגוף שבפרודקשן (md5(prosrc) = 6b18a2b62930789545b3098a8767e145, זהה
-- ל-20271110120000). התוצאה זהה: 7 נכסים (דירה, יחידת דיור, דירת גן, פנטהאוז,
-- בית, מסחרי, מגרש) ברדיוס 2,000 ו-4,500 - 12,830 שורות, אפס הבדלים ב-except all
-- לשני הכיוונים. הזמן: 504 -> 30ms לבריכה של 2,000 מ'. docs/cma.md.

create or replace function public.cma_deal_pool(
  p_lat           double precision,
  p_lng           double precision,
  p_cutoff        date,
  p_max_radius    numeric,
  p_exclude       uuid,
  p_subject_type  text,
  p_subject_rooms numeric
)
returns table (
  id              uuid,
  source          text,
  price_basis     text,
  property_type   text,
  rooms           numeric,
  sale_price      numeric,
  sold_at         date,
  size_sqm        numeric,
  same_type       boolean,
  rooms_diff      numeric,
  price_per_sqm   numeric,
  distance_meters numeric,
  floor_group     text,
  kind            text,
  plot_sqm        numeric
)
language sql
stable
set search_path = ''
as $$
  with s as (
    -- הנכס: פעם אחת לבריכה, לא לכל עסקה
    select public.property_type_class(p_subject_type) as s_cls,
           public.property_kind(p_subject_type)       as s_kind
  ), d as (
    select b.*
      from (
        select md.id, md.source, md.price_basis, md.property_type, md.rooms,
               md.sale_price, md.sold_at,
               rp.lat, rp.lng,
               coalesce(rp.built_size_sqm, rp.size_sqm, rp.area_sqm) as size_sqm,
               rp.floor::text as floor,
               -- בעסקת פלטפורמה מספר הקומות בבניין רשום בנכס עצמו
               rp.total_floors::integer as top_floor,
               null::text as gush, null::text as helka
          from public.market_deals md
          join public.properties rp on rp.id = md.related_property_id
         where md.related_property_id is distinct from p_exclude

        union all

        select o.id, o.source, 'official'::text, o.property_type, o.rooms,
               o.sale_price, o.sold_at, o.lat, o.lng, o.size_sqm, o.floor,
               null::integer, o.gush, o.helka
          from public.market_deals_official o
      ) b
     where b.lat is not null and b.lng is not null
       and b.sold_at >= p_cutoff
       -- מסגרת סביב הרדיוס, רק כדי שהאינדקס (lat, lng) יעבוד (20271223120000):
       -- 111,000 מ' למעלה (קצת פחות מ-111,195, כלומר מסגרת רחבה יותר) ו-10%
       -- מרווח לקו האורך. המרחק המדויק נבדק בשורה שאחריה, והתוצאה זהה.
       and b.lat between p_lat - p_max_radius::double precision / 111000
                     and p_lat + p_max_radius::double precision / 111000
       and b.lng between p_lng - 1.1 * p_max_radius::double precision / (111000 * cos(radians(p_lat)))
                     and p_lng + 1.1 * p_max_radius::double precision / (111000 * cos(radians(p_lat)))
       and public.geo_distance_meters(p_lat, p_lng, b.lat, b.lng) <= p_max_radius
  ), tops as materialized (
    -- הקומה העליונה שנמכרה בכל בניין, וגם השטח החציוני ומספר העסקאות בו -
    -- פעם אחת לבניין, ורק לפנטהאוז (20271105140000: פנטהאוז לפי גודל)
    select o2.gush, o2.helka, max(public.floor_num(o2.floor)) as top_floor,
           percentile_cont(0.5) within group (order by o2.size_sqm)
             filter (where o2.size_sqm > 0) as med_size,
           count(*) filter (where o2.size_sqm > 0) as n_sized
      from public.market_deals_official o2
     where (select s.s_kind from s) = 'roof'
       and (o2.gush, o2.helka) in (select d.gush, d.helka from d
                                    where d.gush is not null and d.helka is not null)
     group by o2.gush, o2.helka
  ), hp as materialized (
    -- בית לפי החלקה (20271105090000): עסקה בלי קומה, היחידה שנרשמה אי פעם
    -- בחלקה שלה, וחלקה עד 1,500 מ"ר או בלי שטח ידוע. פעם אחת **לחלקה**,
    -- ורק כשהנכס בית. הספירה לפי gush/helka הגולמיים - שם האינדקס
    -- (market_deals_official_parcel_idx), וכל הערכים במאגר ספרות נקיות.
    select x.gush, x.helka, po.legal_area
      from (
        select distinct d.gush, d.helka
          from d
         where (select s.s_kind from s) = 'house'
           and d.gush is not null and d.helka is not null
           and nullif(btrim(d.floor), '') is null
      ) x
      cross join lateral (
        select count(*) as n
          from public.market_deals_official o3
         where o3.gush = x.gush and o3.helka = x.helka
      ) c
      left join public.parcels_open po
        on po.gush = public.land_parcel_num(x.gush)
       and po.helka = public.land_parcel_num(x.helka)
       and po.gush_suffix = 0
     where c.n = 1
       and (po.legal_area is null or po.legal_area <= 1500)
  ), ty as materialized (
    -- הסיווג פעם אחת לכל (סוג, חדרים) ולא לכל עסקה (20271223120000). כל אחת
    -- מהפונקציות כאן היא SQL עם SET search_path, ולכן אינה מוטמעת ועולה כ-0.25ms
    -- לקריאה; בבריכה של 2,000 מ' יש כ-800 עסקאות ו-58 צירופים בכל המאגר.
    -- materialized: בלי זה ה-CTE מוטמע ב-lateral ומחושב מחדש לכל עסקה.
    select x.property_type, x.rooms,
           public.deal_type_class(x.property_type, x.rooms) as cls,
           case when s.s_cls = 'dwelling'
                then public.deal_property_kind(x.property_type, x.rooms) end as pk
      from (select distinct d.property_type, d.rooms from d) x
      cross join s
  ), fl as materialized (
    -- קבוצת הקומה פעם אחת לכל טקסט קומה, ורק לנכס מסחרי או גן/גג
    select x.floor, public.floor_group(x.floor) as fg
      from (select distinct d.floor from d) x
      cross join s
     where s.s_cls = 'commercial' or s.s_kind in ('garden', 'roof')
  )
  select d.id,
         d.source,
         d.price_basis,
         d.property_type,
         nullif(d.rooms, 0) as rooms,
         d.sale_price,
         d.sold_at,
         d.size_sqm,
         -- בית ודירה אינם אותו סוג גם כששניהם dwelling (20270226090000)
         coalesce(f.cls = s.s_cls
                  and (s.s_cls <> 'dwelling'
                       or (g.dk = 'house') = (s.s_kind = 'house')), false) as same_type,
         abs(nullif(d.rooms, 0) - nullif(p_subject_rooms, 0)) as rooms_diff,
         case when d.size_sqm > 0 then round(d.sale_price / d.size_sqm) end as price_per_sqm,
         round(public.geo_distance_meters(p_lat, p_lng, d.lat, d.lng))::numeric as distance_meters,
         f.fg as floor_group,
         case
           -- בית: בית לפי הסוג, או בית לפי החלקה
           when s.s_kind = 'house' then
             case when g.by_parcel then 'house_parcel' when g.dk = 'house' then 'house' end
           -- תת-הסוג, רק לנכס גן/גג. לעסקה "דירה" - בקירוב מהקומה.
           when s.s_kind is null or s.s_kind not in ('garden', 'roof') then null
           when f.pk is distinct from 'unit' then f.pk
           when d.floor ~ 'גג' then 'roof'
           -- עסקת פלטפורמה: מספר הקומות רשום בנכס, ואין נתוני בניין - כמו קודם
           when d.gush is null and d.top_floor >= 3
            and public.floor_num(d.floor) = d.top_floor then 'roof'
           -- עסקה רשמית (20271105140000): הקומה העליונה **וגם** גדולה בלפחות
           -- רבע מהחציון של הבניין, מתוך 3 עסקאות לפחות. "הקומה העליונה" לבדה
           -- תפסה דירות רגילות בקומה העליונה של בניינים ישנים: בעפולה 358
           -- עסקאות, חציון 110 מ"ר ו-1.24 מיליון, מול פנטהאוזים של 150-178 מ"ר.
           when t.top_floor >= 3
            and public.floor_num(d.floor) = t.top_floor
            and t.n_sized >= 3
            and d.size_sqm >= 1.25 * t.med_size then 'roof'
           when f.fg = 'ground' then 'garden'
           else 'unit'
         end as kind,
         case when g.by_parcel then h.legal_area end as plot_sqm
    from d
    cross join s
    -- העסקה: כל פונקציה פעם אחת לצירוף (ty, fl), ורק כשהנכס צריך אותה
    cross join lateral (
      select ty.cls, ty.pk,
             (select fl.fg from fl where fl.floor is not distinct from d.floor) as fg
        from ty
       where ty.property_type is not distinct from d.property_type
         and ty.rooms is not distinct from d.rooms
    ) f
    left join tops t on t.gush = d.gush and t.helka = d.helka
    left join hp h on h.gush = d.gush and h.helka = d.helka
    cross join lateral (
      select (s.s_kind = 'house' and f.pk = 'unit' and h.gush is not null) is true as by_parcel
    ) g0
    cross join lateral (
      select g0.by_parcel,
             case when g0.by_parcel then 'house' else f.pk end as dk
    ) g;
$$;

comment on function public.cma_deal_pool(double precision, double precision, date, numeric, uuid, text, numeric) is
  'הסיווג פעם אחת לכל (סוג, חדרים) ומסגרת לאינדקס (lat, lng), בלי שינוי בתוצאה (20271223120000). עסקה בלי סוג נכס אבל עם חדרים נחשבת דירה (20271110120000). פנטהאוז לעסקה רשמית: הקומה העליונה וגדולה פי 1.25 מהחציון בבניין (20271105140000). בני ההשוואה לדוח CMA: איחוד market_deals ו-market_deals_official ברדיוס ובחלון הזמן, עם מרחק, התאמת מחלקה, הפרש חדרים, קבוצת קומה (מסחרי, גן/גג) ותת-סוג. לבית: עסקת "דירה" בלי קומה שהיא היחידה בחלקה שלה (עד 1,500 מ"ר) נחשבת לבית (kind = house_parcel, plot_sqm מ-parcels_open). 20271105090000.';

revoke all on function public.cma_deal_pool(double precision, double precision, date, numeric, uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.cma_deal_pool(double precision, double precision, date, numeric, uuid, text, numeric) to service_role;
