-- הקפצה מזיזה את הנכס ברשימות באתר.
--
-- דף המחירים, הדף ליועצים והתקנון הבטיחו שהקפצה מעלה את המודעה לראש התוצאות, אבל אף
-- רשימה באתר לא קראה את bumped_at: כולן מוינו לפי created_at. רק הבוט הציבורי התחשב בה.
-- נמצא ב-25.12.2026, בסקירת כלי ההקפצה של גבריאלה.
--
-- listed_at הוא שדה מחושב של PostgREST (פונקציה על שורת properties): אפשר לבקש אותו
-- ב-select ולמיין לפיו כמו עמודה. בכוונה לא עמודה:
--   * עמודה רגילה דורשת backfill, ו-update על כל הנכסים מפעיל את הטריגרים שלהם.
--   * עמודה מחושבת (generated) ריקה בטריגרים מסוג before, ו-properties_touch_updated_at
--     משווה שם את השורה כולה: כל עדכון טכני היה נספר כעריכה.
-- ‏"ימים בשוק" והתגית "חדש" נשארים לפי created_at: הקפצה אינה נכס חדש.

create or replace function public.listed_at(public.properties)
returns timestamptz
language sql
stable
set search_path = ''
as $$ select greatest($1.created_at, $1.bumped_at) $$;

comment on function public.listed_at(public.properties) is
  'שדה מחושב למיון ברשימות: המאוחר מבין פרסום הנכס וההקפצה האחרונה. נקרא מ-PostgREST כ-order=listed_at.desc.';

revoke all on function public.listed_at(public.properties) from public, anon, authenticated;
grant execute on function public.listed_at(public.properties) to anon, authenticated, service_role;

-- מועדי ההקפצה נכתבים רק ב-bump_property_for_agent. ה-policy מתיר לסוכן/ת לעדכן כל עמודה
-- בנכס שלו/ה, ולכן כתיבה ישירה ל-API עקפה את מגבלת 24 השעות. כל עוד איש לא מיין לפי
-- העמודה זה לא שינה דבר; מעכשיו תאריך עתידי היה מקבע נכס בראש כל רשימה.
-- הערך מוחזר בשקט ולא נזרקת שגיאה: טופס ששולח את השורה כולה חייב להמשיך להישמר.
create or replace function public.properties_guard_bump_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.bumped_at := null;
    new.last_free_bump_at := null;
  else
    new.bumped_at := old.bumped_at;
    new.last_free_bump_at := old.last_free_bump_at;
  end if;
  return new;
end;
$$;

revoke all on function public.properties_guard_bump_columns() from public, anon, authenticated;

drop trigger if exists properties_0_guard_bump_columns on public.properties;
create trigger properties_0_guard_bump_columns
  before insert or update on public.properties
  for each row execute function public.properties_guard_bump_columns();

-- דף השכונה מקבל את הנכסים מ-neighborhood_page ולא מהטבלה, ולכן "חדשים" שם צריך את השדה
-- בתוך התשובה. הגוף הועתק מ-20280513090000 (‏md5 זהה לפרודקשן ב-25.12.2026), עם listed_at
-- בלבד. הסדר הרגיל לא השתנה: הוא לפי updated_at, והקפצה כבר מקדמת אותו.
create or replace function public.neighborhood_page(p_city text, p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $page$
  with h as (
    select n.id, n.name, n.slug, c.id as city_id, c.name as city, c.slug as city_slug, c.market_slug,
           n.lat, n.lng, n.radius_m, n.cover_path, n.cover_alt, n.cover_credit, n.poi
      from public.neighborhoods n
      join public.cities c on c.id = n.city_id
     where c.slug = lower(btrim(coalesce(p_city, '')))
       and n.slug = public.neighborhood_slug(p_slug)
     order by n.created_at
     limit 1
  ), p as (
    select pr.id, pr.title, pr.property_type, pr.deal_type, pr.price, pr.price_unit,
           pr.rooms, pr.size_sqm, pr.built_size_sqm,
           pr.images[1] as image, pr.updated_at, pr.created_at, public.listed_at(pr) as listed_at,
           exists (
             select 1 from public.property_visualizations v
              where v.property_id = pr.id and v.status = 'done'
           ) as vis
      from public.properties pr, h
     where pr.neighborhood_id = h.id and pr.status = 'active'
  )
  select case when not exists (select 1 from h) then null else jsonb_build_object(
    'id', (select id from h),
    'city_id', (select city_id from h),
    'name', (select name from h),
    'slug', (select slug from h),
    'city', (select city from h),
    'city_slug', (select city_slug from h),
    'market_slug', (select market_slug from h),
    'lat', (select lat from h),
    'lng', (select lng from h),
    'radius_m', (select radius_m from h),
    'cover_path', (select cover_path from h),
    'cover_alt', (select cover_alt from h),
    'cover_credit', (select cover_credit from h),
    'poi', coalesce((select poi from h), '{}'::jsonb),
    'props_active', (select count(*) from p),
    'props_sale', (select count(*) from p where p.deal_type = 'sale'),
    'props_rent', (select count(*) from p where p.deal_type = 'rent'),
    'sale_min', (select min(p.price) from p where p.deal_type = 'sale' and p.price > 0),
    'sale_max', (select max(p.price) from p where p.deal_type = 'sale' and p.price > 0),
    'rent_min', (select min(p.price) from p where p.deal_type = 'rent' and p.price > 0),
    'rent_max', (select max(p.price) from p where p.deal_type = 'rent' and p.price > 0),
    'props', coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc nulls last, x.id desc) from (
               select p.id, p.title, p.property_type, p.deal_type, p.price, p.price_unit,
                      p.rooms, p.size_sqm, p.built_size_sqm, p.image, p.updated_at, p.created_at, p.listed_at, p.vis
                 from p order by p.updated_at desc nulls last, p.id desc limit 12) x), '[]'::jsonb),
    'listings', coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc nulls last, x.id desc) from (
               select p.id, p.title, p.property_type, p.deal_type, p.price, p.price_unit,
                      p.rooms, p.size_sqm, p.built_size_sqm, p.image, p.updated_at, p.created_at, p.listed_at, p.vis
                 from p order by p.updated_at desc nulls last, p.id desc limit 240) x), '[]'::jsonb),
    'agencies', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', s.name, 'slug', s.slug, 'logo', s.logo, 'n', s.n
             ) order by s.n desc, s.name)
        from (
          select a.name, a.slug,
                 case when coalesce(a.logo_url, '') like 'https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/%'
                      then a.logo_url else null end as logo,
                 count(*)::int as n
            from public.properties pr
            join public.agencies a on a.id = pr.agency_id
           where pr.neighborhood_id = (select id from h)
             and pr.status = 'active'
             and public.agency_is_live(a.id)
           group by a.id, a.name, a.slug, a.logo_url
           order by count(*) desc, a.name
           limit 8
        ) s
    ), '[]'::jsonb),
    'deals', coalesce((select st.deals from public.neighborhood_deal_stats st, h
                        where st.neighborhood_id = h.id), 0),
    'period_start', (select st.period_start from public.neighborhood_deal_stats st, h
                      where st.neighborhood_id = h.id),
    'period_end', (select st.period_end from public.neighborhood_deal_stats st, h
                    where st.neighborhood_id = h.id),
    'median_price', (select st.median_price from public.neighborhood_deal_stats st, h
                      where st.neighborhood_id = h.id),
    'median_ppsqm', (select st.median_ppsqm from public.neighborhood_deal_stats st, h
                      where st.neighborhood_id = h.id),
    'by_rooms', coalesce((select st.by_rooms from public.neighborhood_deal_stats st, h
                           where st.neighborhood_id = h.id), '[]'::jsonb),
    'siblings', coalesce((select jsonb_agg(jsonb_build_object(
                    'name', s.name, 'slug', s.slug, 'props', s.props
                  ) order by s.name)
                  from public.neighborhood_pages_public() s, h
                 where s.city_slug = h.city_slug and s.slug <> h.slug), '[]'::jsonb),
    'about', (select jsonb_build_object(
                'intro', d.intro, 'fits', d.fits, 'faq', d.faq,
                'hero_intro', d.hero_intro, 'approved_at', d.decided_at)
                from public.neighborhood_descriptions d, h
               where d.neighborhood_id = h.id and d.status = 'approved'
               limit 1),
    'content', public.neighborhood_substantive((select id from h))
  ) end
$page$;

revoke all on function public.neighborhood_page(text, text) from public, anon, authenticated;
grant execute on function public.neighborhood_page(text, text) to anon, authenticated, service_role;
