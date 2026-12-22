-- תיאור שכונה בלי מספרי מודעות, ושלושה תיאורים מאושרים שנכתבים מחדש.
--
-- למה: תיאור מאושר נשאר בדף חודשים, והמודעות מתחלפות כל יום. בבדיקה של 22.12.2026
-- (102 תיאורים מאושרים) שלושה ציטטו את מספר המודעות - "נכס אחד למכירה", "מכיוון
-- שיש נכס אחד בלבד", "כרגע יש באתר מודעה אחת" - נכון היום ושגוי ביום שעולה מודעה
-- שנייה. מעכשיו פונקציית הכתיבה אינה מקבלת את נתוני המודעות בכלל
-- (supabase/functions/neighborhood-describe/facts.ts), והשלושה נכתבים מחדש.
--
-- איך: needs_rewrite על התיאור המאושר. neighborhood_describe_candidates מחזירה
-- שכונה כזו (בראש התור) למרות שיש לה תיאור מאושר, והטיוטה החדשה נכנסת לאישור
-- ב"SEO ושכונות" כרגיל. **התיאור הקיים נשאר בדף עד שהטיוטה מאושרת**:
-- admin_hood_draft_decide מעבירה אותו ל-replaced, והשורה החדשה נולדת בלי הדגל.
-- טיוטה שנדחתה - התור מחכה 30 יום כמו בכל שכונה.
--
-- הגוף של neighborhood_describe_candidates הוא הגוף של 20280522090000 (אזור בתכנון
-- אינו מועמד), ושני שינויים: needs_rewrite אינו חוסם, ובא ראשון בסדר.
-- ‏docs/neighborhood-pages.md.

alter table public.neighborhood_descriptions
  add column if not exists needs_rewrite boolean not null default false;

comment on column public.neighborhood_descriptions.needs_rewrite is
  'תיאור מאושר שצריך טיוטה חדשה (נשאר בדף עד שהיא מאושרת). neighborhood_describe_candidates. docs/neighborhood-pages.md';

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
                        and ((d.status = 'approved' and not d.needs_rewrite)
                             or d.status = 'draft'
                             or (d.status = 'rejected' and d.decided_at > now() - interval '30 days')))
   order by exists (select 1 from public.neighborhood_descriptions d
                     where d.neighborhood_id = n.id and d.status = 'approved' and d.needs_rewrite) desc,
            (i.props > 0) desc, i.props desc,
            (coalesce(cp.n, 0) > 0) desc, coalesce(cp.n, 0) desc,
            i.deals desc, i.name
   limit greatest(1, least(coalesce(p_limit, 10), 25));
$$;

revoke all on function public.neighborhood_describe_candidates(integer) from public, anon, authenticated;
grant execute on function public.neighborhood_describe_candidates(integer) to service_role;

-- שלושת התיאורים שציטטו את מספר המודעות (22.12.2026). לפי מזהה השכונה, כדי
-- ששינוי שם לא יפספס, ורק התיאור המאושר. אידמפוטנטי.
update public.neighborhood_descriptions d
   set needs_rewrite = true
 where d.status = 'approved'
   and not d.needs_rewrite
   and d.neighborhood_id in (
     select n.id
       from public.neighborhoods n
       join public.cities c on c.id = n.city_id
      where (c.name, n.name) in (('בית שאן', 'נווה הנחל'),
                                 ('טבריה', 'שיכון ב'''),
                                 ('עפולה', 'אזור התעשייה ע. עלית'))
   );
