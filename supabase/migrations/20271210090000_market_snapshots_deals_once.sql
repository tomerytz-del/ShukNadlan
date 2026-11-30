-- ---------------------------------------------------------------------------
-- רענון תמונות השווקים: ספירת העסקאות הרשמיות פעם אחת, ולא פעם לכל שוק
--
-- ‏**מה נמדד (29.11.2026):** `select public.market_snapshots_refresh()` (pg_cron,
-- דקה 17 בכל שעה) רץ 9.7-11.3 שניות, 24 פעמים ביום - 230-270 שניות מסד ליום,
-- והממצא cost:heavy_query:query_1a28cae90015 של הסוכן התפעולי פתוח מ-19.10.
--
-- ‏**למה:** _platform_market_report_core סופר את `deals_official` של השוק כך:
-- קיבוץ של כל market_deals_official לפי שם עיר (87,434 עסקאות, 591 שמות, 72ms)
-- ואז city_id_for_name לכל שם (כ-245ms). העבודה הזו אינה תלויה בשוק, והרענון
-- חוזר עליה 37 פעמים, והיא כמעט כל הזמן של כל שוק (כ-300ms).
-- כש-20270629090000 נכתבה היו 150 שמות ערים; מאז יש כמעט פי ארבעה.
--
-- ‏**מה נכנס:**
--   1. ‏_platform_market_report_core(text, numeric) - אותו גוף בדיוק, עם פרמטר
--      שני: ספירת העסקאות של השוק, אם כבר חושבה. null = לחשב כאן, כמו קודם.
--   2. ‏_platform_market_report_core(text) נשארת, כעטיפה שקוראת עם null. החישוב
--      החי (platform_market_report) אינו משתנה: שוק אחד, כ-320ms.
--   3. ‏market_snapshots_refresh() סופרת פעם אחת לכל השווקים (כ-400ms) ומעבירה
--      לכל שוק את המספר שלו. אותם מספרים: 37 מתוך 37 שווקים זהים לתמונה
--      השמורה בפרודקשן. כשל בספירה המשותפת מחזיר כל שוק לחישוב עצמי.
--
-- הגופים הועתקו מהפרודקשן (md5 של prosrc: הליבה 4bf9dea2d0b064f51c5abbe0b9b8e71b,
-- הרענון 2dd3989c5b60b0a1f764f054e6321200, שניהם זהים ל-20270629090000).
-- docs/regional-pages.md.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. גוף הדוח, עם ספירת עסקאות שאפשר לקבל מבחוץ
-- ---------------------------------------------------------------------------
create or replace function public._platform_market_report_core(
  p_market text,
  p_deals_official numeric
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_city_ids uuid[];
  v_result   jsonb;
begin
  select coalesce(array_agg(c.id), '{}')
    into v_city_ids
    from public.cities c
   where c.market_slug = p_market;

  with
  props as (
    select p.id, p.title, p.city, p.city_id, p.price, p.deal_type, p.status,
           p.created_at, p.agency_id, (p.lat is not null and p.lng is not null) as has_pin
      from public.properties p
     where p.city_id = any (v_city_ids)
  ),
  ags as (
    select a.id, a.name, a.slug, a.created_at, a.city_id
      from public.agencies a
     where a.city_id = any (v_city_ids)
        or exists (select 1 from public.agency_members sm
                    where sm.agency_id = a.id
                      and sm.active and sm.released_at is null
                      and p_market = any (sm.service_markets))
  ),
  members as (
    select m.agency_id, count(*) as n
      from public.agency_members m
     where m.active and m.released_at is null
       and m.agency_id in (select id from ags)
     group by m.agency_id
  ),
  -- ‏materialized: city_id_for_name פעם לכל שם עיר, ולא לכל ליד. בלי הגדר
  -- המתכנן רשאי לפתוח את ה-CTE ולחזור לקריאה לכל שורה (ראו deal_cities).
  lead_cities as materialized (
    select d.city, public.city_id_for_name(d.city) as city_id
      from (select distinct l.city from public.leads l where l.city is not null) d
  ),
  market_leads as (
    select l.id, l.created_at, l.unlocked_at
      from public.leads l
      left join public.properties p on p.id = l.property_id
      left join lead_cities lc on lc.city = l.city
     where coalesce(p.city_id, lc.city_id) = any (v_city_ids)
  ),
  hoods as (
    select n.id, n.city_id,
           (jsonb_typeof(to_jsonb(n.boundary)) = 'array'
            and jsonb_array_length(to_jsonb(n.boundary)) >= 3) as marked
      from public.neighborhoods n
     where n.city_id = any (v_city_ids)
  ),
  -- ‏materialized הוא כל התיקון: התנאי על city_id_for_name הוא על מפתח הקיבוץ,
  -- ובלי הגדר המתכנן דחף אותו אל מתחת לקיבוץ - קריאה לכל אחת מ-67,633
  -- העסקאות, 13.9 שניות. עם הגדר: פעם לכל אחד מ-150 שמות הערים.
  deal_cities as materialized (
    select o.city, count(*) as n
      from public.market_deals_official o
     group by o.city
  )
  select jsonb_build_object(
    'market', p_market,
    'generated_at', now(),
    'totals', jsonb_build_object(
      'props_active',   (select count(*) from props where status = 'active'),
      'props_new_30d',  (select count(*) from props where created_at > now() - interval '30 days'),
      'props_no_pin',   (select count(*) from props where status = 'active' and not has_pin),
      'agencies',       (select count(*) from ags),
      'agents',         (select coalesce(sum(n), 0) from members),
      'leads_30d',      (select count(*) from market_leads where created_at > now() - interval '30 days'),
      'leads_open',     (select count(*) from market_leads where unlocked_at is null),
      'neighborhoods',  (select count(*) from hoods),
      'hoods_marked',   (select count(*) from hoods where marked),
      -- ‏p_deals_official מגיע מהרענון המתוזמן, שסופר פעם אחת לכל השווקים.
      -- כשהוא ניתן, deal_cities אינו נסרק כלל (CTE מחושב רק כשקוראים ממנו).
      'deals_official', coalesce(
                          p_deals_official,
                          (select coalesce(sum(g.n), 0)
                             from deal_cities g
                            where public.city_id_for_name(g.city) = any (v_city_ids)))
    ),
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', c.name,
               'is_live', c.is_live,
               'props_active', (select count(*) from props p where p.city_id = c.id and p.status = 'active'),
               'agencies', (select count(*) from ags a where a.city_id = c.id),
               'neighborhoods', (select count(*) from hoods h where h.city_id = c.id)
             ) order by c.name)
        from public.cities c
       where c.id = any (v_city_ids)
    ), '[]'::jsonb),
    'agencies', coalesce((
      select jsonb_agg(x order by (x->>'props_active')::int desc, x->>'name')
        from (
          select jsonb_build_object(
                   'id', a.id, 'name', a.name, 'slug', a.slug, 'created_at', a.created_at,
                   'city', (select c.name from public.cities c where c.id = a.city_id),
                   'agents', coalesce((select n from members m where m.agency_id = a.id), 0),
                   'props_active', (select count(*) from props p where p.agency_id = a.id and p.status = 'active')
                 ) as x
            from ags a
        ) s
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'title', r.title, 'city', r.city, 'price', r.price,
               'deal_type', r.deal_type, 'status', r.status,
               'created_at', r.created_at, 'has_pin', r.has_pin
             ) order by r.created_at desc)
        from (select * from props order by created_at desc limit 8) r
    ), '[]'::jsonb),
    -- ‏נכסים פעילים שאינם שייכים לאף שוק - עיר שלא הוכרה, או עיר בלי שוק.
    -- לא של השוק הזה, אבל זה המקום שבו מנהל/ת מגלה אותם.
    'unassigned', coalesce((
      select jsonb_agg(jsonb_build_object('city', u.city, 'n', u.n) order by u.n desc)
        from (
          select coalesce(nullif(btrim(p.city), ''), '(ללא עיר)') as city, count(*) as n
            from public.properties p
            left join public.cities c on c.id = p.city_id
           where p.status = 'active' and c.market_slug is null
           group by 1
        ) u
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end $$;

comment on function public._platform_market_report_core(text, numeric) is
  'גוף דוח השוק המקומי, בלי בדיקת הרשאה. p_deals_official: ספירת העסקאות הרשמיות של השוק אם כבר חושבה (market_snapshots_refresh סופרת פעם אחת לכל השווקים), או null כדי לחשב כאן. סגור לכל תפקיד של הדפדפן.';

revoke all on function public._platform_market_report_core(text, numeric) from public, anon, authenticated;
grant execute on function public._platform_market_report_core(text, numeric) to service_role;

-- ---------------------------------------------------------------------------
-- 2. החתימה הקיימת - עטיפה
-- ---------------------------------------------------------------------------
create or replace function public._platform_market_report_core(p_market text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  return public._platform_market_report_core(p_market, null::numeric);
end $$;

comment on function public._platform_market_report_core(text) is
  'גוף דוח השוק המקומי, בלי בדיקת הרשאה. נקרא רק מ-platform_market_report (אחרי בדיקת מנהל/ת); עטיפה של הגרסה עם שני הפרמטרים, שמחשבת את ספירת העסקאות בעצמה. סגור לכל תפקיד של הדפדפן.';

revoke all on function public._platform_market_report_core(text) from public, anon, authenticated;
grant execute on function public._platform_market_report_core(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. הרענון המתוזמן
-- ---------------------------------------------------------------------------
create or replace function public.market_snapshots_refresh()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_t0   timestamptz;
  v_data jsonb;
  v_done integer := 0;
  v_deals jsonb;
begin
  -- ספירת העסקאות לכל שוק, פעם אחת. כשל כאן אינו עוצר את הרענון: v_deals
  -- נשאר null, וכל שוק סופר לעצמו כמו קודם (ונכשל לעצמו, אם נכשל).
  begin
    with
    deal_cities as materialized (
      select o.city, count(*) as n
        from public.market_deals_official o
       group by o.city
    ),
    -- ‏materialized: city_id_for_name פעם לכל שם עיר, לפני הצירוף.
    deal_city_ids as materialized (
      select public.city_id_for_name(g.city) as city_id, g.n
        from deal_cities g
    )
    select coalesce(jsonb_object_agg(x.market_slug, x.n), '{}'::jsonb)
      into v_deals
      from (
        select c.market_slug, sum(d.n) as n
          from deal_city_ids d
          join public.cities c on c.id = d.city_id
         where c.market_slug is not null
         group by c.market_slug
      ) x;
  exception when others then
    v_deals := null;
  end;

  for v_slug in
    select distinct c.market_slug from public.cities c
     where c.market_slug is not null
     order by 1
  loop
    v_t0 := clock_timestamp();
    begin
      v_data := public._platform_market_report_core(
                  v_slug,
                  case when v_deals is null then null
                       else coalesce((v_deals ->> v_slug)::numeric, 0) end);
      insert into public.market_snapshots as s (market_slug, data, computed_at, duration_ms, source)
      values (v_slug, v_data, now(),
              (extract(epoch from clock_timestamp() - v_t0) * 1000)::int, 'cron')
      on conflict (market_slug) do update
        set data = excluded.data, computed_at = excluded.computed_at,
            duration_ms = excluded.duration_ms, source = excluded.source;
      v_done := v_done + 1;
    exception when others then
      insert into public.market_snapshots as s (market_slug, last_error, last_error_at)
      values (v_slug, left(sqlerrm, 500), now())
      on conflict (market_slug) do update
        set last_error = excluded.last_error, last_error_at = excluded.last_error_at;
    end;
  end loop;

  -- שוק שהוצא מהרשימה (אין לו עוד ערים) אינו נשאר עם תמונה ישנה.
  delete from public.market_snapshots s
   where not exists (select 1 from public.cities c where c.market_slug = s.market_slug);

  return v_done;
end $$;

comment on function public.market_snapshots_refresh() is
  'מחשב מחדש את market_snapshots לכל השווקים (pg_cron, פעם בשעה). ספירת העסקאות הרשמיות מחושבת פעם אחת לכל השווקים. שוק שנכשל נרשם ב-last_error ושומר את הנתונים האחרונים. מחזיר כמה שווקים חושבו.';

revoke all on function public.market_snapshots_refresh() from public, anon, authenticated;
grant execute on function public.market_snapshots_refresh() to service_role;
