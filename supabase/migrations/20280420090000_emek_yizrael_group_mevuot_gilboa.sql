-- ============================================================================
-- "עמק יזרעאל" הוא כל שוק עפולה והעמק, ו"מבואות גלבוע" הוא אזור התעשייה
-- מבואות הגלבוע (החלטת תומר, 19.12.2026)
--
-- שני השמות עלו ב"שמות שלא זוהו" ב-CRM, ושניהם אינם שכונה - ולכן "אישור
-- ככינוי" (neighborhood_aliases) אינו המקום שלהם:
--
-- 1. "עמק יזרעאל" (2 חיפושים באתר של עפולה). החיפוש כבר החזיר את כל השוק,
--    אבל אמר לגולש/ת "לא זיהיתי", ואצל גבריאלה ובהתאמת לקוחות השם לא נפתר
--    לשום עיר. מעכשיו הוא קבוצת יישובים (כמו חבל תענך, 20271101100000):
--    כל היישובים ש-market_slug שלהם afula-emek.
--
-- 2. "מבואות גלבוע" (3 חיפושים בוואטסאפ). היישוב קיים כ"מבואות הגלבוע"
--    (20270429093000), אבל city_ids_for_name('מבואות גלבוע') החזירה ריק,
--    ו"אזור תעשייה מבואות גלבוע" לא זוהה בשום מקום. אלה כינויי עיר
--    (city_aliases); האתר וה-CRM קוראים אותם דרך city_aliases_public
--    (20280421090000).
--
-- מה שלא נכנס, בכוונה: "העמק" / "עמק" לבד (באתר היו נתפסים בתוך "מגדל
-- העמק"), ושמות עם "עפולה" (באתר "עפולה" הוא ממילא כל השוק).
--
-- עיר חדשה שמצטרפת לשוק afula-emek נכנסת לקבוצה באותה מיגרציה שמשייכת
-- אותה (הסקיל new-market).
-- ============================================================================

-- כינויי העיר. כינוי שהוא שם של עיר אחרת אינו נכנס (כמו ב-20271101100000).
insert into public.city_aliases (city_id, alias)
select c.id, v.alias
  from (values
    ('מבואות גלבוע'),
    ('אזור תעשייה מבואות גלבוע'),
    ('אזור תעשייה מבואות הגלבוע'),
    ('פארק תעשיות מבואות גלבוע'),
    ('פארק תעשיות מבואות הגלבוע')
  ) as v(alias)
  join public.cities c
    on c.active and c.name_key = public.city_name_key('מבואות הגלבוע')
 where not exists (
   select 1 from public.cities x
    where x.name_key = public.city_name_key(v.alias)
 )
on conflict (alias_key) do nothing;

insert into public.city_groups (slug, name)
values ('emek-yizrael', 'עמק יזרעאל')
on conflict (slug) do update
  set name = excluded.name,
      active = true;

insert into public.city_group_aliases (group_id, alias)
select g.id, v.alias
  from public.city_groups g
  cross join (values
    ('עמק יזרעאל'),
    ('יישובי עמק יזרעאל'),
    ('אזור עמק יזרעאל')
  ) as v(alias)
 where g.slug = 'emek-yizrael'
on conflict (alias_key) do nothing;

-- כינוי קבוצה לא דורס שם של עיר ולא כינוי עיר קיים. נבדק על מה שנכנס,
-- והחריגה מבטלת את כל המיגרציה.
do $$
declare
  bad text;
begin
  select string_agg(a.alias, ', ' order by a.alias) into bad
    from public.city_group_aliases a
    join public.city_groups g on g.id = a.group_id and g.slug = 'emek-yizrael'
   where exists (select 1 from public.cities c where c.name_key = a.alias_key)
      or exists (select 1 from public.city_aliases x where x.alias_key = a.alias_key);
  if bad is not null then
    raise exception 'city group alias collides with a city or city alias: %', bad;
  end if;
end $$;

-- כל יישוב פעיל בשוק. בלי נתוני ערים (החלת המיגרציות ב-CI) אין מה לשייך.
insert into public.city_group_members (group_id, city_id)
select g.id, c.id
  from public.city_groups g
  join public.cities c on c.active and c.market_slug = 'afula-emek'
 where g.slug = 'emek-yizrael'
on conflict (group_id, city_id) do nothing;

do $$
declare
  n_emek int;
  n_mevuot int;
begin
  if not exists (select 1 from public.cities where name_key = public.city_name_key('עפולה')) then
    return;   -- אין נתוני ערים
  end if;
  n_emek   := coalesce(cardinality(public.city_ids_for_name('עמק יזרעאל')), 0);
  n_mevuot := coalesce(cardinality(public.city_ids_for_name('אזור תעשייה מבואות גלבוע')), 0);
  if n_emek < 2 then
    raise warning 'עמק יזרעאל נפתר ל-% יישובים - market_slug של afula-emek השתנה?', n_emek;
  end if;
  if n_mevuot <> 1 then
    raise warning 'מבואות גלבוע נפתר ל-% יישובים, מצופה 1', n_mevuot;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- "שמות שלא זוהו": שם של יישוב או של קבוצת יישובים אינו שם חסר. הדוח הכיר
-- רק שכונות וכינויים שלהן, ולכן שני השמות שלמעלה היו נשארים ברשימה גם
-- אחרי שהחיפוש מזהה אותם. הגוף מ-20270718090000, ועוד תנאי אחד.
-- ---------------------------------------------------------------------------
create or replace function public._area_miss_report(p_days integer default 30)
returns table (
  phrase_key text, phrase text, city text, searches bigint, sessions bigint,
  sources text[], last_seen timestamptz,
  suggestion_id uuid, suggestion_name text, suggestion_hits bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with win as (
    select m.*
      from public.area_name_misses m
     where m.occurred_at >= now() - make_interval(days => greatest(1, least(365, coalesce(p_days, 30))))
       and m.phrase_key is not null
  ),
  grouped as (
    select w.phrase_key,
           coalesce(w.city, '') as city,
           mode() within group (order by w.phrase) as phrase,
           count(*) as searches,
           count(distinct coalesce(w.session_id, w.source || ':' || w.id)) as sessions,
           array_agg(distinct w.source) as sources,
           max(w.occurred_at) as last_seen
      from win w
     group by 1, 2
  ),
  open_rows as (
    select g.*
      from grouped g
     where not exists (
             select 1 from public.area_name_dismissed d
              where d.phrase_key = g.phrase_key and d.city = g.city)
       and not exists (
             select 1
               from public.neighborhoods n
               left join public.neighborhood_aliases a on a.neighborhood_id = n.id
              where (g.city = '' or n.city = g.city)
                and (public.neighborhood_name_key(n.name) = g.phrase_key or a.alias_key = g.phrase_key))
       -- יישוב, כינוי של יישוב או קבוצת יישובים (עמק יזרעאל, מבואות גלבוע) -
       -- רק באותו שוק של העיר שבה חיפשו. cities מחזיקה את כל יישובי הארץ, ושם
       -- של שכונה בעפולה שהוא גם מושב בדרום ("כנות") נשאר בדוח. בלי עיר
       -- (חיפוש של גבריאלה בלי יישוב) - כל יישוב.
       and not exists (
             select 1
               from public.cities c
              where c.id = any(public.city_ids_for_name(g.phrase))
                and (g.city = ''
                     or c.market_slug = (select m.market_slug from public.cities m
                                          where m.id = public.city_id_for_name(g.city))))
  )
  select o.phrase_key, o.phrase, nullif(o.city, ''), o.searches, o.sessions, o.sources, o.last_seen,
         s.neighborhood_id, s.name, s.hits
    from open_rows o
    left join lateral (
      select p.neighborhood_id, n.name, count(*) as hits
        from public.properties p
        join public.neighborhoods n on n.id = p.neighborhood_id
       where p.status = 'active'
         and (o.city = '' or p.city = o.city)
         and strpos(coalesce(public.neighborhood_name_key(
               concat_ws(' ', p.sales_area, p.title, p.street, p.address)), ''), o.phrase_key) > 0
       group by p.neighborhood_id, n.name
       order by count(*) desc
       limit 1
    ) s on true
   order by o.sessions desc, o.searches desc, o.last_seen desc
   limit 100;
$$;

comment on function public._area_miss_report(integer) is
  'הליבה של דוח "שמות שלא זוהו", בלי בדיקת קורא/ת - לסוכן התפעולי ול-area_miss_report(). docs/search-core.md';

revoke all on function public._area_miss_report(integer) from public, anon, authenticated;
grant execute on function public._area_miss_report(integer) to service_role;
