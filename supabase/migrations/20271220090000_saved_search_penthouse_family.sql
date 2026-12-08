-- ============================================================================
-- saved_search_matches: פנטהאוז ומיני פנטהאוז הם משפחה אחת
--
-- המשך של 20271219090000 (התאמות לקוחות), לחיפושים השמורים של גולשים: חיפוש שנשמר
-- עם "גג/פנטהאוז" מתריע גם על נכס "מיני פנטהאוז", ולהפך (תומר, 2.12.2026).
-- תנאי אחד. הגוף הועתק מ-20271101100000, שה-md5 של prosrc שלה זהה למה שרץ
-- בפרודקשן (15065487e2bf6716f03b34ab0f29e236, נבדק 2.12.2026).
-- הקובץ אידמפוטנטי.
-- ============================================================================

create or replace function public.saved_search_matches(p_search public.saved_searches, p_property public.properties)
 returns boolean
 language sql
 stable
 set search_path to ''
as $function$
  with search_ids as materialized (
    select coalesce((
      select array_agg(u.id)
        from unnest(coalesce(p_search.cities, '{}'::text[])) cn(name)
        cross join lateral unnest(public.city_ids_for_name(cn.name)) as u(id)
    ), '{}'::uuid[]) as ids
  ),
  prop_id as materialized (
    select public.city_id_for_name(p_property.city) as id
  )
  select
        p_property.status    = 'active'
    and p_property.deal_type = p_search.deal_type
    and p_property.category  = p_search.category
    and (
      (cardinality(p_search.cities) = 0 and cardinality(p_search.neighborhood_ids) = 0)
      or p_property.city = any(p_search.cities)
      or exists (
        select 1 from search_ids s
         where (p_property.city_id is not null and p_property.city_id = any(s.ids))
            or ((select id from prop_id) is not null and (select id from prop_id) = any(s.ids))
      )
      or (p_property.neighborhood_id is not null
          and p_property.neighborhood_id = any(p_search.neighborhood_ids))
    )
    and (cardinality(p_search.property_types) = 0
         or p_property.property_type = any(p_search.property_types)
         -- פנטהאוז ומיני פנטהאוז הם משפחה אחת, כמו ב-client_property_match (20271219090000)
         or (p_property.property_type in ('גג/פנטהאוז', 'מיני פנטהאוז')
             and p_search.property_types && array['גג/פנטהאוז', 'מיני פנטהאוז']))
    and (p_search.max_price is null or coalesce(p_property.price_total, p_property.price) <= p_search.max_price)
    and (p_search.min_price is null or coalesce(p_property.price_total, p_property.price) >= p_search.min_price)
    and (p_search.min_rooms is null
         or (p_property.rooms is not null and p_property.rooms >= p_search.min_rooms))
    and (p_search.max_rooms is null
         or (p_property.rooms is not null and p_property.rooms <= p_search.max_rooms))
    and (p_search.min_size_sqm is null
         or (coalesce(p_property.size_sqm, p_property.area_sqm) is not null
             and coalesce(p_property.size_sqm, p_property.area_sqm) >= p_search.min_size_sqm))
    and (p_search.max_size_sqm is null
         or (coalesce(p_property.size_sqm, p_property.area_sqm) is not null
             and coalesce(p_property.size_sqm, p_property.area_sqm) <= p_search.max_size_sqm))
    and (p_search.min_floor is null
         or (p_property.floor is not null and p_property.floor >= p_search.min_floor))
    and (p_search.max_floor is null
         or (p_property.floor is not null and p_property.floor <= p_search.max_floor))
    -- מה שיש בנכס: המערך, מרפסת שמש כמרפסת, וממ״ד מסחרי מעמודת המיקום
    -- (‏FEATURES ב-assets/search-core.js; אותו ביטוי ב-client_property_match)
    and (cardinality(p_search.required_features) = 0
         or p_search.required_features <@ (
              coalesce(p_property.features, '{}'::text[])
              || case when 'sun_balcony' = any(coalesce(p_property.features, '{}'::text[]))
                      then array['balcony'] else '{}'::text[] end
              || case when p_property.mamad_location = 'unit'
                      then array['mamad'] else '{}'::text[] end))
    and (p_search.condition is null or p_property.condition = p_search.condition);
$function$;


revoke all on function public.saved_search_matches(public.saved_searches, public.properties)
  from public, anon, authenticated;

comment on function public.saved_search_matches(public.saved_searches, public.properties) is
  'האם נכס עונה על חיפוש שמור. עיר שהיא כינוי של קבוצה מתאימה גם לפי city_id של כל יישוב בקבוצה. "גג/פנטהאוז" ו"מיני פנטהאוז" הם משפחה אחת (20271220090000).';
