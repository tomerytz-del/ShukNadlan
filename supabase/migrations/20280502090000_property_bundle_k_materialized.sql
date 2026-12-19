-- ops-triage 15.12.2026: property_page_bundle עלתה לראש "שאילתה שצורכת את רוב זמן המסד"
-- (cost:heavy_query:query_ed54322ec55b - 333 שניות מסד ליום, 2,692 קריאות, ממוצע 124-162ms ל-anon).
--
-- הסיבה: ה-CTE ‏k (עיר, סוג נכס ושם הרחוב של הנכס) מופיע פעם אחת ב-from, ולכן Postgres משטיח
-- אותו לתוך תת-השאילתה של "siblings". הביטוי property_public_street_name(p.street, p.address,
-- p.house_number) עובר לפילטר של הסריקה ומחושב מחדש לכל נכס פעיל - עד ארבע פעמים לשורה
-- (התנאי ב-case ושלוש ההשוואות) - והסריקה עצמה רצה על אינדקס הסטטוס בלבד, בלי עיר וסוג.
-- explain analyze כ-anon בפרודקשן, נכס בעפולה: siblings ‏31.6ms מתוך 38.4ms ביצוע.
--
-- מה נכנס: "k as materialized" - שם הרחוב מחושב פעם אחת, והסריקה עוברת ל-BitmapAnd על עיר,
-- סטטוס וסוג נכס. אותו נכס: siblings ‏31.6 -> 1.6ms, אותן 3 שורות. אין שינוי אחר בגוף
-- (הבסיס: md5(prosrc) בפרודקשן = fe1034139abc47e92fbffda040ca8bcd = 20280307090000).
create or replace function public.property_page_bundle(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $fn$
  with p as (
    select pr.*
      from public.properties pr
     where pr.id = p_id and pr.status = 'active'
  ), k as materialized (
    -- materialized: בלי זה המתכנן משטיח את k לתוך "siblings", ו-property_public_street_name
    -- רצה עד ארבע פעמים לכל נכס פעיל בפילטר (31ms מתוך 38 בקריאה בודדת), ובלי אינדקס עיר/סוג.
    select btrim(coalesce(p.city, '')) as city,
           btrim(coalesce(p.property_type, '')) as ptype,
           public.property_public_street_name(p.street, p.address, p.house_number) as street_name
      from p
  ), c as (
    -- מועמדות ל"נכסים דומים": אותה שכונה, או אותה עיר. אותו סוג עסקה, בלי המודעה עצמה.
    select x.id, x.title, x.price, x.price_unit, x.deal_type, x.property_type,
           x.rooms, x.size_sqm, x.street, x.house_number, x.city, x.images, x.updated_at,
           (p.neighborhood_id is not null and x.neighborhood_id = p.neighborhood_id) as same_hood,
           (x.property_type is not distinct from p.property_type) as same_type,
           (x.city = p.city) as same_city
      from public.properties x, p
     where x.status = 'active'
       and x.id <> p.id
       and x.deal_type is not distinct from p.deal_type
       and ((p.neighborhood_id is not null and x.neighborhood_id = p.neighborhood_id)
            or x.city = p.city)
  ), pick as (
    -- השלב הראשון שנותן 3 לפחות. פחות מ-3 בכולם: אין בלוק (scope = null)
    select case when count(*) filter (where same_hood and same_type) >= 3 then 'hood'
                when count(*) filter (where same_hood) >= 3 then 'hood_deal'
                when count(*) filter (where same_city and same_type) >= 3 then 'city_type'
                when count(*) >= 3 then 'city'
           end as scope
      from c
  )
  select coalesce((
    select jsonb_build_object(
      'found', true,
      'property', (
        select to_jsonb(t) from (
          select p.title, p.house_number, p.address, p.street, p.city, p.sales_area, p.images,
                 p.price, p.deal_type, p.rooms, p.size_sqm, p.status,
                 (select jsonb_build_object('name', n.name, 'is_planned', n.is_planned)
                    from public.neighborhoods n where n.id = p.neighborhood_id) as neighborhoods,
                 p.description, p.marketing_description, p.marketing_description_stale,
                 p.property_type, p.floor, p.updated_at, p.created_at, p.price_per_sqm, p.category,
                 p.price_includes_vat, p.price_unit, p.total_floors, p.built_size_sqm,
                 p.garden_sqm, p.condition, p.move_in_date, p.move_in_soon, p.project_status,
                 p.furniture_details, p.maintenance_fee, p.arnona, p.features,
                 p.air_directions, p.living_room_sqm,
                 p.mamad_location, p.storage_location, p.restrooms_location,
                 p.agent_id, p.agent2_name,
                 (select jsonb_build_object('name', a.name, 'slug', a.slug, 'logo_url', a.logo_url)
                    from public.agencies a where a.id = p.agency_id) as agencies,
                 p.video_url, p.video_poster_url, p.city_id, p.lat, p.lng, p.has_virtual_tour
        ) t
      ),
      'siblings', case when k.city = '' or k.ptype = '' then null else (
        select case when count(*) > 6000 then null
                    else coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]'::jsonb) end
          from (
          select x.id, x.street, x.address, x.house_number, x.city, x.rooms, x.size_sqm,
                 x.floor, x.deal_type, x.price, x.property_type, x.title
            from public.properties x
           where x.status = 'active'
             and x.city = k.city
             and x.property_type = k.ptype
             and case
                   when k.street_name <> '' then
                     x.street = k.street_name
                     or x.street = 'רחוב ' || k.street_name
                     or x.address ilike '%' || k.street_name || '%'
                   else
                     (x.street is null or x.street = '')
                     and (x.address is null or x.address = '')
                 end
           limit 6001
        ) s
      ) end,
      'agent_display', (
        select m.display_name from public.agency_members_public m where m.id = p.agent_id
      ),
      'hoods', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'name', i.name, 'city_slug', i.city_slug, 'slug', i.slug, 'props', i.props))
          from public.neighborhood_pages_public() i
          join public.neighborhoods n on n.id = p.neighborhood_id
         where i.city = k.city
           and i.name in (n.name, btrim(regexp_replace(n.name, '\s+', ' ', 'g')))
      ), '[]'::jsonb),
      'similar', coalesce((
        select jsonb_agg(to_jsonb(s) - 'rn' order by s.rn)
          from (
          select c.id, c.title, c.price, c.price_unit, c.deal_type, c.property_type,
                 c.rooms, c.size_sqm, c.street, c.house_number, c.city, c.images, c.updated_at,
                 row_number() over (order by c.same_hood desc, c.same_type desc,
                                    c.updated_at desc nulls last, c.id) as rn
            from c, pick
           where (pick.scope = 'hood' and c.same_hood and c.same_type)
              or (pick.scope = 'hood_deal' and c.same_hood)
              or (pick.scope = 'city_type' and c.same_city and c.same_type)
              or pick.scope = 'city'
           order by rn
           limit 6
        ) s
      ), '[]'::jsonb),
      'similar_scope', (select scope from pick)
    )
    from p cross join k
  ), jsonb_build_object('found', false));
$fn$;

revoke all on function public.property_page_bundle(uuid) from public, anon, authenticated;
grant execute on function public.property_page_bundle(uuid) to anon, authenticated, service_role;
