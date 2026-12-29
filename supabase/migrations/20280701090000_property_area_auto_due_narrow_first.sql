-- ============================================================================
-- property_area_auto_due: מצמצמים קודם, ובודקים זכאות אחר כך
--
-- מה איטי היום: הפונקציה היא השער של ה-cron ‏property-area-auto (כל עשר דקות), והיא
-- לוקחת כ-300ms בכל הרצה גם כשהתור ריק (ממצא slow_query של הסוכן התפעולי, 29.12.2026).
-- המתכנן הריץ את property_area_eligible - הבדיקה היקרה - כבר בסריקה של properties,
-- כלומר על כל נכס פעיל ומדויק (244), ורק אחר כך צירף את property_area, שמשאיר מהם עשרה.
-- הסדר שבו התנאים כתובים אינו מחייב אותו.
--
-- מה נכנס: אותם תנאים בדיוק ב-CTE ‏materialized, והזכאות רק על מה שנשאר ממנו.
-- נמדד על הפרודקשן בקריאה בלבד: ‏200ms ← 15ms, אותה קבוצה ואותו סדר.
--
-- הבסיס הוא הגוף שבפרודקשן (‏md5(prosrc) = 51bff060eee9427f481d839d87b905b3, זהה
-- ל-20280625120000). החתימה, ההרשאות ותוצאת הפונקציה לא משתנות.
-- docs/area-3d.md
-- ============================================================================

create or replace function public.property_area_auto_due(p_limit integer default 60)
returns table (property_id uuid, lat double precision, lng double precision, city text)
language sql
stable
security definer
set search_path = ''
as $$
  -- materialized: בלעדיו המתכנן מחזיר את property_area_eligible לסריקה של כל הנכסים
  with cand as materialized (
    select p.id, p.lat::double precision as lat, p.lng::double precision as lng, p.city,
           p.created_at, a.auto_tried_at, a.auto_at
      from public.properties p
      left join public.property_area a on a.property_id = p.id
     where p.status = 'active'
       and p.lat is not null and p.lng is not null
       and (a.auto_tried_at is null or a.auto_tried_at < now() - interval '3 hours')
       and (a.property_id is null
            or (a.auto and (
                  a.auto_lat is null
                  or a.auto_rev < public.property_area_auto_rev_current()
                  or coalesce(public.geo_distance_meters(a.auto_lat, a.auto_lng, p.lat::double precision, p.lng::double precision), 1e9) > 50
                  or (jsonb_array_length(a.pois) = 0 and a.auto_at < now() - interval '30 days'))))
       -- מיקום משוער אינו זכאי ממילא
       and coalesce(p.location_precision, 'exact') = 'exact'
  )
  select c.id, c.lat, c.lng, c.city
    from cand c
   where public.property_area_eligible(c.id)
   order by c.auto_tried_at nulls first, c.auto_at nulls first, c.created_at desc
   limit greatest(1, least(coalesce(p_limit, 60), 200));
$$;

revoke all on function public.property_area_auto_due(integer) from public, anon, authenticated;
grant execute on function public.property_area_auto_due(integer) to service_role;
