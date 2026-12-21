-- ============================================================================
-- שכונה עם תיאור מאושר או מדריך מפורסם נכנסת לאינדקס גם בלי מודעה פעילה
--
-- עד עכשיו /n/{עיר}/{שכונה} היה noindex, ומחוץ ל-sitemap, כשאין מודעה
-- פעילה - גם כשהיה תיאור מאושר מלא. קריית שמואל בטבריה היא המקרה:
-- 0 מודעות, 121 עסקאות באינדקס, תיאור מאושר, והדף הוחזר עם noindex.
-- תומר אישר (21.12.2026) לאנדקס דף עם תוכן ממשי גם באפס מודעות.
-- שכונה בלי תיאור ובלי מדריך נשארת דלה, כמו קודם.
--
-- מה נכנס:
--   * neighborhood_page_index.content - הדגל שה-sitemap והכרטיס קוראים
--   * הרענון כולל גם שכונה עם תיאור מאושר או מדריך, גם בלי מודעה ובלי 5 עסקאות
--   * neighborhood_pages_public מחזירה content בסוף (עמודה חדשה בסוף בלבד)
--   * neighborhood_page מחזירה content, כדי שהדף לא יהיה תלוי בשאילתת המדריך
--     של 300ms
--
-- האתר עולה לפני המיגרציה: בלי העמודה הדף כבר קורא about ו-guide,
-- וה-sitemap נשאר על הכלל הישן עד שהעמודה קיימת.
-- docs/neighborhood-pages.md
-- ============================================================================

alter table public.neighborhood_page_index
  add column if not exists content boolean not null default false;

comment on column public.neighborhood_page_index.content is
  'יש תיאור מאושר עם פתיחה, או מדריך שכונה מפורסם. מאפשר אינדקס גם בלי מודעה פעילה.';

comment on table public.neighborhood_page_index is
  'השכונות שיש להן דף: נכס פעיל, 5 עסקאות ב-24 חודשים, תיאור מאושר או מדריך מפורסם. מתרעננת כל שעה (neighborhood-pages-refresh). docs/neighborhood-pages.md';

-- ---------------------------------------------------------------------------
-- מדריך שכונה: אותו כלל כמו pickGuide ב-assets/neighborhood-render.js
-- slug הכתבה מכיל את slug השכונה כקטע שלם בין מקפים. העיר (שם או slug)
-- חייבת להופיע בכותרת או ב-slug, ושוק הכתבה חייב להיות שוק השכונה.
-- בלי ההתאמה הזו «ברק» בנוף הגליל נתפסה על מדריך אחוזת ברק, ו«העמק»
-- בנס ציונה על מדריך לב העמק C1 בעפולה. אין נפילה להתאמה יחידה מעיר אחרת.
-- ---------------------------------------------------------------------------

create or replace function public.neighborhood_article_has_hood(p_article_slug text, p_hood_slug text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(btrim(p_article_slug), '') = '' or coalesce(btrim(p_hood_slug), '') = '' then false
    else (
      lower(p_article_slug) = lower(p_hood_slug)
      or position('-' || lower(p_hood_slug) || '-' in lower(p_article_slug)) > 0
      or right(lower(p_article_slug), char_length(p_hood_slug) + 1) = '-' || lower(p_hood_slug)
      or left(lower(p_article_slug), char_length(p_hood_slug) + 1) = lower(p_hood_slug) || '-'
    )
  end
$$;

comment on function public.neighborhood_article_has_hood(text, text) is
  'slug של כתבה מכיל את slug השכונה כקטע שלם. אותו כלל כמו pickGuide. docs/neighborhood-pages.md';

revoke all on function public.neighborhood_article_has_hood(text, text) from public, anon, authenticated;
grant execute on function public.neighborhood_article_has_hood(text, text) to service_role;

drop function if exists public.neighborhood_has_published_guide(text, text);

create or replace function public.neighborhood_has_published_guide(
  p_hood_slug text, p_city text, p_city_slug text, p_market_slug text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.articles_public a
     where coalesce(btrim(p_hood_slug), '') <> ''
       and coalesce(btrim(p_market_slug), '') <> ''
       and (coalesce(btrim(p_city), '') <> '' or coalesce(btrim(p_city_slug), '') <> '')
       and public.neighborhood_article_has_hood(a.slug, p_hood_slug)
       and (
         (coalesce(btrim(p_city), '') <> ''
           and position(lower(btrim(p_city)) in lower(coalesce(a.slug, '') || ' ' || coalesce(a.title, ''))) > 0)
         or (coalesce(btrim(p_city_slug), '') <> ''
           and position(lower(btrim(p_city_slug)) in lower(coalesce(a.slug, '') || ' ' || coalesce(a.title, ''))) > 0)
       )
       and (
         a.is_all_markets
         or a.market_slug = btrim(p_market_slug)
         or btrim(p_market_slug) = any (coalesce(a.market_slugs, '{}'::text[]))
       )
  );
$$;

comment on function public.neighborhood_has_published_guide(text, text, text, text) is
  'יש כתבה מפורסמת שהיא מדריך השכונה: קטע slug שלם, העיר בכותרת או ב-slug, ואותו שוק. docs/neighborhood-pages.md';

revoke all on function public.neighborhood_has_published_guide(text, text, text, text) from public, anon, authenticated;
grant execute on function public.neighborhood_has_published_guide(text, text, text, text) to service_role;

create or replace function public.neighborhood_substantive(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.neighborhoods n
      join public.cities c on c.id = n.city_id
     where n.id = p_id
       and (
         exists (
           select 1 from public.neighborhood_descriptions d
            where d.neighborhood_id = n.id
              and d.status = 'approved'
              and btrim(coalesce(d.intro, '')) <> ''
         )
         or public.neighborhood_has_published_guide(n.slug, c.name, c.slug, c.market_slug)
       )
  );
$$;

comment on function public.neighborhood_substantive(uuid) is
  'לשכונה יש תיאור מאושר עם פתיחה, או מדריך מפורסם. docs/neighborhood-pages.md';

revoke all on function public.neighborhood_substantive(uuid) from public, anon, authenticated;
grant execute on function public.neighborhood_substantive(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- הרענון. שכונה עם תוכן נכנסת גם בלי מודעה ובלי חמש עסקאות.
-- ---------------------------------------------------------------------------

create or replace function public.neighborhood_pages_refresh()
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  delete from public.neighborhood_page_index;
  with pr as (
    select p.neighborhood_id, count(*)::int n
      from public.properties p
     where p.status = 'active' and p.neighborhood_id is not null
     group by 1
  ), dl as (
    select u.id, count(*)::int n
      from public.market_deals_official o, unnest(o.neighborhood_ids) u(id)
     where o.sold_at > now() - interval '24 months'
     group by 1
  )
  insert into public.neighborhood_page_index (city_slug, slug, name, city, props, deals, path_key, content)
  select distinct on (c.slug, n.slug)
         c.slug, n.slug, n.name, c.name, coalesce(pr.n, 0), coalesce(dl.n, 0),
         c.slug || '/' || n.slug,
         public.neighborhood_substantive(n.id)
    from public.neighborhoods n
    join public.cities c on c.id = n.city_id
    left join pr on pr.neighborhood_id = n.id
    left join dl on dl.id = n.id
   where c.slug is not null and n.slug is not null
     and (
       coalesce(pr.n, 0) > 0
       or coalesce(dl.n, 0) >= 5
       or public.neighborhood_substantive(n.id)
     )
   order by c.slug, n.slug, n.created_at;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.neighborhood_pages_refresh() from public, anon, authenticated;
grant execute on function public.neighborhood_pages_refresh() to service_role;

-- ---------------------------------------------------------------------------
-- הרשימה הציבורית. שינוי סוג ההחזרה מחייב drop. neighborhood_page תלויה
-- בה (שאילתת SQL), ולכן יורדת קודם ונבנית מחדש מיד אחרי.
-- ---------------------------------------------------------------------------

drop function if exists public.neighborhood_page(text, text);
drop function if exists public.neighborhood_pages_public();

create function public.neighborhood_pages_public()
returns table (
  city_slug text, slug text, name text, city text,
  props int, deals int, path_key text, content boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.city_slug, i.slug, i.name, i.city, i.props, i.deals, i.path_key, i.content
    from public.neighborhood_page_index i
   order by i.city_slug, i.props desc, i.name;
$$;

comment on function public.neighborhood_pages_public() is
  'השכונות שיש להן דף: נכס פעיל, 5 עסקאות, תיאור מאושר או מדריך. content אומר אם יש תוכן ממשי. ל-sitemap ולקישורים. docs/neighborhood-pages.md';

revoke all on function public.neighborhood_pages_public() from public, anon, authenticated;
grant execute on function public.neighborhood_pages_public() to anon, authenticated, service_role;

create function public.neighborhood_page(p_city text, p_slug text)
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
           pr.images[1] as image, pr.updated_at, pr.created_at,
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
                      p.rooms, p.size_sqm, p.built_size_sqm, p.image, p.updated_at, p.created_at, p.vis
                 from p order by p.updated_at desc nulls last, p.id desc limit 12) x), '[]'::jsonb),
    'listings', coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc nulls last, x.id desc) from (
               select p.id, p.title, p.property_type, p.deal_type, p.price, p.price_unit,
                      p.rooms, p.size_sqm, p.built_size_sqm, p.image, p.updated_at, p.created_at, p.vis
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

comment on function public.neighborhood_page(text, text) is
  'הנתונים של /n/{עיר}/{שכונה}. עסקאות מ-neighborhood_deal_stats. משרדים חיים בלבד, בלי טלפון. null לשכונה לא קיימת. content = תיאור מאושר או מדריך. docs/neighborhood-pages.md';

revoke all on function public.neighborhood_page(text, text) from public, anon, authenticated;
grant execute on function public.neighborhood_page(text, text) to anon, authenticated, service_role;

select public.neighborhood_pages_refresh();
