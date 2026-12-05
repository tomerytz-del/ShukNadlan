-- ============================================================================
-- "מיני פנטהאוז" כסוג נכס, ועסקאות רלוונטיות בדף הנכס
--
-- ## 1. סוג נכס חדש: מיני פנטהאוז (תומר, 2.12.2026)
--
-- נוסף לטופס הנכס ולכל הרשימות המקבילות באתר ובבוטים (הסקיל search-core, סעיף 7).
-- סוג שאינו ברשימות של property_type_class חוזר null ונופל מדוח ה-CMA ומ"עסקאות
-- אחרונות בסביבה" בלי שגיאה, ולכן הוא נכנס כאן באותו PR: מחלקה dwelling, ותת-סוג
-- roof (כמו "גג/פנטהאוז"), כך שההשוואה היא קודם לדירות גג ולפנטהאוזים.
-- board_listing_kind כבר מכירה אותו (regex על "פנטהאוז").
--
-- ## 2. property_recent_deals: הקרוב ביותר אינו הרלוונטי ביותר
--
-- הפונקציה החזירה את חמש העסקאות **הקרובות ביותר** מאותה מחלקה (מגורים). בדף של
-- פנטהאוז 5 חדרים, 198 מ"ר, ב-3.55 מיליון הוצגו ארבע דירות 4 חדרים של 119-130 מ"ר
-- ב-1.6 מיליון, וחציון של 13,000 ₪ למ"ר מול 17,929 של הנכס. זה מטעה את הקונה ופוגע
-- במכירה, כשבאותו רדיוס יש 11 עסקאות של דירות גג בנות 5 חדרים (נבדק על המסד, 2.12.2026).
--
-- מעכשיו, מאותה בריכה (cma_deal_pool, 2,000 מ', 24 חודשים, עסקאות רשמיות):
--   * **אותו תת-סוג קודם.** לנכס גן / גג: עסקאות שהבריכה סימנה garden / roof (קירוב
--     מהקומה ומהגודל, כמו בדוח ה-CMA), בהפרש של עד חדר אחד. יש שלוש כאלה ומעלה -
--     מוצגות רק הן.
--   * **ואז חדרים.** מה שאינו מאותו תת-סוג נכנס רק בהפרש של עד חדר אחד (לנכס גן / גג
--     שאין לו שלוש עסקאות מהסוג: עד חצי חדר), וההפרש הקטן קודם.
--   * **ואז מרחק ותאריך,** כמו קודם.
--   * נכס בלי מספר חדרים, ועסקה בלי מספר חדרים: אין במה לסנן, ונשארים לפי מרחק
--     (עסקה כזו אחרונה בסדר). כך נכס מסחרי אינו מאבד את הבלוק.
-- אין עסקה מתאימה - הפונקציה מחזירה ריק והבלוק בדף נשאר מוסתר. עדיף בלי השוואה
-- מהשוואה לנכסים אחרים.
--
-- טיפוס ההחזרה לא השתנה, ולכן create or replace, והדף אינו משתנה.
-- הקובץ אידמפוטנטי.
-- ============================================================================

create or replace function public.property_type_class(p_type text)
returns text
language sql
immutable
set search_path to ''
as $$
  select case
    when nullif(btrim(coalesce(p_type, '')), '') is null or btrim(p_type) = '-'
      then null
    when btrim(p_type) in ('דירה', 'דירת גן', 'גג/פנטהאוז', 'מיני פנטהאוז', 'דו משפחתי',
                           'בית פרטי/קוטג''', 'יחידת דיור', 'דירות',
                           'פנטהאוז', 'קוטג''', 'וילה', 'טריפלקס', 'דופלקס',
                           'בית פרטי', 'דירת גג', 'מרתף/פרטר', 'סטודיו/לופט',
                           'קוטג'' דו משפחתי', 'קוטג'' חד משפחתי')
      then 'dwelling'
    when btrim(p_type) in ('חנויות/שטח מסחרי', 'משרדים', 'מבני תעשייה',
                           'מחסן', 'חנות', 'משרד', 'מבנה מסחרי', 'אולם',
                           'מסחרי', 'אולמות', 'חלל עבודה משותף', 'בניין משרדים',
                           'מחסנים', 'סטודיו', 'קליניקות',
                           'מרלו״ג/מרכז לוגיסטי')
      then 'commercial'
    when btrim(p_type) in ('מגרש', 'מגרשים', 'קרקע', 'קרקעות', 'נחלה', 'משק')
      then 'land'
    else null   -- סוג שאיננו מכירים - וגם "בנין" - אינו מנוחש למחלקה
  end;
$$;

revoke all on function public.property_type_class(text) from public, anon;
grant execute on function public.property_type_class(text) to authenticated, service_role;

create or replace function public.property_kind(p_type text)
returns text
language sql
immutable
set search_path to ''
as $$
  select case
    when public.property_type_class(p_type) is distinct from 'dwelling' then null
    when btrim(p_type) in ('בית פרטי/קוטג''', 'בית פרטי', 'דו משפחתי', 'קוטג''', 'וילה',
                           'קוטג'' דו משפחתי', 'קוטג'' חד משפחתי') then 'house'
    when btrim(p_type) in ('דירת גן', 'מרתף/פרטר') then 'garden'
    when btrim(p_type) in ('גג/פנטהאוז', 'מיני פנטהאוז', 'פנטהאוז', 'דירת גג') then 'roof'
    else 'unit'
  end;
$$;

revoke all on function public.property_kind(text) from public, anon;
grant execute on function public.property_kind(text) to authenticated, service_role;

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
  with p as (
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
