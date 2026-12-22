-- אזור בתכנון (neighborhoods.is_planned) אינו דף לאינדקס, ולא נכתב לו תיאור AI.
--
-- למה: באזור בתכנון אין מודעות מעצם הגדרתו (shapeProperty באתר חוסם שיוך אליו),
-- ולכן כל תיאור שנכתב לו מתאר נתונים שאינם שלו. "B1 אזור בתכנון" בעפולה קיבל
-- ב-16.11.2026 תיאור שאושר ב-21.11, ובו "27 נכסים: 8 למכירה ו-19 להשכרה" ושכר
-- דירה "בין 40 ל-43,500 ש"ח" - בזמן שלאזור לא שויך מעולם נכס. התיאור המאושר
-- הוא שהפך את הדף ל"דף עם תוכן" (neighborhood_substantive), ולכן הוא נכנס
-- ל-sitemap, לרשימת "שכונות סמוכות" ולאינדקס של גוגל עם עובדות שגויות.
--
-- מה:
--   1. neighborhood_substantive מחזירה false לאזור בתכנון. זה מקור הדגל content
--      בכל מקום (neighborhood_page_index, ה-sitemap, הדף, הכרטיס).
--   2. neighborhood_describe_candidates מדלגת על אזור בתכנון, כדי שלא תיווצר
--      טיוטה חדשה כשחלון 30 הימים של הדחייה נגמר.
--   3. התיאור של B1 מסומן rejected עם הסבר (לא נמחק - ההיסטוריה נשמרת).
--   4. רענון האינדקס, כדי שהשינוי יחול מיד ולא בסבב הבא.
--
-- הגופים של 1 ו-2 הם הגופים שבפרודקשן (md5 נבדק מול pg_get_functiondef),
-- והשינוי היחיד בכל אחד הוא התנאי is_planned is not true. docs/neighborhood-pages.md.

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
       and n.is_planned is not true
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
  'לשכונה יש תיאור מאושר עם פתיחה, או מדריך מפורסם. אזור בתכנון (is_planned) - תמיד false. docs/neighborhood-pages.md';

revoke all on function public.neighborhood_substantive(uuid) from public, anon, authenticated;
grant execute on function public.neighborhood_substantive(uuid) to service_role;

create or replace function public.neighborhood_describe_candidates(p_limit integer default 10)
returns table(neighborhood_id uuid, city_slug text, slug text, name text, city text)
language sql
stable
security definer
set search_path = ''
as $$
  with city_props as (
    select p.city_id, count(*) as n
      from public.properties p
     where p.status = 'active' and p.city_id is not null
     group by p.city_id
  )
  select n.id, i.city_slug, i.slug, i.name, i.city
    from public.neighborhood_page_index i
    join public.cities c on c.slug = i.city_slug
    join public.neighborhoods n on n.city_id = c.id and n.slug = i.slug
    left join city_props cp on cp.city_id = c.id
   where n.is_planned is not true
     and not exists (select 1 from public.neighborhood_descriptions d
                      where d.neighborhood_id = n.id
                        and (d.status in ('approved', 'draft')
                             or (d.status = 'rejected' and d.decided_at > now() - interval '30 days')))
   order by (i.props > 0) desc, i.props desc,
            (coalesce(cp.n, 0) > 0) desc, coalesce(cp.n, 0) desc,
            i.deals desc, i.name
   limit greatest(1, least(coalesce(p_limit, 10), 25));
$$;

revoke all on function public.neighborhood_describe_candidates(integer) from public, anon, authenticated;
grant execute on function public.neighborhood_describe_candidates(integer) to service_role;

-- 3. תיאור מאושר או טיוטה של אזור בתכנון - נדחה, עם הסבר. אידמפוטנטי: רק מה שעוד לא נדחה.
update public.neighborhood_descriptions d
   set status = 'rejected',
       decided_at = now(),
       decision_note = 'אזור בתכנון: אין בו מודעות, והתיאור תיאר נתונים שאינם שלו (20280522090000)'
  from public.neighborhoods n
 where n.id = d.neighborhood_id
   and n.is_planned
   and d.status in ('approved', 'draft');

-- 4. האינדקס מחושב מחדש עכשיו, ולא רק בסבב הבא.
select public.neighborhood_pages_refresh();
