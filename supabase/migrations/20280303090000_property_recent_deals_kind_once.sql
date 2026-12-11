-- property_recent_deals: תת-הסוג של הנכס מחושב פעם אחת, לא לכל עסקה בבריכה
--
-- ## מה שבור היום
--
-- הסוכן התפעולי (10.12.2026, performance:slow_query:query_9aae3e9f1ef9) מצא
-- את "עסקאות אחרונות בסביבה" בדף הנכס בממוצע 332ms, יומיים אחרי ש-
-- 20280212120000 הורידה את הבריכה עצמה (cma_deal_pool) ל-30ms. הבריכה באמת
-- מהירה: 20-30ms לדירה בעפולה. הזמן שנשאר יושב בעטיפה.
--
-- ה-CTE `p` מחזיר שורה אחת, עם `property_kind(pr.property_type) as kind`.
-- הוא נקרא פעם אחת, ולכן המתכנן מטמיע אותו בשאילתה - והביטוי `p.kind` הופך
-- לקריאה ל-property_kind לכל שורה של הבריכה, פעמיים (same_kind ו-
-- subject_kind). property_kind נושאת `set search_path` ולכן אינה מוטמעת:
-- כל קריאה היא קריאה של ממש, כ-0.2ms. על 608 עסקאות אלה כ-1,200 קריאות.
--
-- נמדד בפרודקשן ב-explain analyze על גוף הפונקציה (דירת 4 חדרים, עפולה):
-- הבריכה מסתיימת ב-34ms, וה-WindowAgg שמעליה ב-293ms. סך הכל 303ms.
--
-- ## מה נכנס
--
-- מילה אחת: `p as materialized`. השורה של הנכס מחושבת פעם אחת, ו-`p.kind`
-- הוא ערך ולא קריאה. אותה שאילתה: 39.5ms. שום דבר אחר בגוף לא השתנה -
-- הבסיס הוא הגוף שבפרודקשן (md5(prosrc) = dd7b64ef33c95668c9ed35a628064a4c,
-- זהה ל-20271218090000).
--
-- זה אותו כלל של docs/cma.md, "ביצועים": פונקציית עזר שאינה מוטמעת ורצה על
-- הרבה שורות מחושבת פעם אחת. docs/cma.md.

create or replace function public.property_recent_deals(p_property_id uuid)
returns table (
  sold_month      date,
  rooms           numeric,
  size_sqm        numeric,
  sale_price      numeric,
  price_per_sqm   numeric,
  distance_meters numeric,
  street          text,
  city            text
)
language sql
stable
security definer
set search_path = ''
as $$
  with p as materialized (
    select pr.id, pr.lat, pr.lng, pr.property_type, pr.rooms,
           public.property_kind(pr.property_type) as kind
      from public.properties pr
     where pr.id = p_property_id
       and pr.status = 'active'
       and pr.deal_type is distinct from 'rent'
       and pr.lat is not null and pr.lng is not null
  ),
  pool as (
    select d.id, d.sold_at, d.rooms, d.size_sqm, d.sale_price, d.price_per_sqm,
           d.distance_meters, d.rooms_diff,
           -- תת-הסוג שהבריכה נותנת לעסקה, רק לנכס גן / גג (לבית same_type כבר דורש בית)
           -- ועד חדר אחד הפרש: פנטהאוז 3 חדרים אינו מושווה לפנטהאוזים של 6
           coalesce(p.kind in ('garden', 'roof') and d.kind = p.kind
                    and (d.rooms_diff is null or d.rooms_diff <= 1), false) as same_kind,
           p.kind  as subject_kind
      from p
      cross join lateral public.cma_deal_pool(
        p.lat, p.lng,
        (current_date - interval '24 months')::date,
        2000,
        p.id,
        p.property_type,
        p.rooms
      ) d
     where d.same_type
       and d.price_basis = 'official'
       and d.sale_price > 0
  ),
  ranked as (
    select pool.*, count(*) filter (where same_kind) over () as n_same_kind
      from pool
  )
  select date_trunc('month', r.sold_at)::date as sold_month,
         r.rooms,
         r.size_sqm,
         r.sale_price,
         r.price_per_sqm,
         r.distance_meters,
         nullif(btrim(o.street), '') as street,
         o.city
    from ranked r
    join public.market_deals_official o on o.id = r.id
   where r.same_kind
      or (r.n_same_kind < 3
          -- rooms_diff ריק = לנכס או לעסקה אין מספר חדרים (נכס מסחרי, עסקה בלי חדרים): אין במה
          -- לסנן, והעסקה נשארת, אחרונה בסדר. בלי זה הבלוק נעלם לכל נכס מסחרי שרשומים בו חדרים
          and (r.rooms_diff is null
               or r.rooms_diff <= case when r.subject_kind in ('garden', 'roof') then 0.5 else 1 end))
   order by r.same_kind desc,
            r.rooms_diff nulls last,
            r.distance_meters,
            r.sold_at desc
   limit 5;
$$;

comment on function public.property_recent_deals(uuid) is
  'דף הנכס: עד 5 עסקאות רשמיות ברדיוס 2,000 מ'' ו-24 חודשים, רחוב בלבד, לנכס פעיל למכירה. הרלוונטיות קודמות לקרובות: אותו תת-סוג (גן / גג), אחריו הפרש חדרים, ורק אז מרחק (20271218090000). docs/cma.md';

revoke all on function public.property_recent_deals(uuid) from public, anon, authenticated;
grant execute on function public.property_recent_deals(uuid) to anon, authenticated, service_role;
