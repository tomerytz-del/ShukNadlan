-- supabase/migrations/20280125100000_neighborhood_industrial_wins.sql
-- החלטת תומר (7.12.2026): בחפיפה בין אזור תעשייה לשכונה אחרת, אזור התעשייה גובר.
-- ‏`neighborhood_for_city_point` החזירה null בכל חפיפה, ולכן נכסים ברחוב ירושלים 47-53
-- בעפולה (בין "דרום העיר" ל"אזור התעשייה") נשארו בלי שכונה או בשכונה שנקבעה ידנית.
-- הכלל: כשהנקודה בכמה פוליגונים ובדיוק אחד מהם is_industrial, הוא הנבחר.
-- שני תעשייתיים, או שני לא-תעשייתיים, נשארים null (חפיפה שצריך לתקן בנתונים).

create or replace function public.neighborhood_for_city_point(
  p_city_id uuid, p_city text, p_lat double precision, p_lng double precision)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  -- ‏(array_agg(...))[1] ולא min(): ל-PostgreSQL 17 אין min/max ל-uuid.
  with hit as (
    select n.id, coalesce(n.is_industrial, false) as ind
      from public.neighborhoods n
     where (case when p_city_id is not null then n.city_id = p_city_id
                 else n.city = p_city end)
       and n.boundary is not null
       and not coalesce(n.is_planned, false)
       and public.point_in_ring(n.boundary, p_lat, p_lng))
  select case
           when (select count(*) from hit) = 1 then (select (array_agg(id))[1] from hit)
           when (select count(*) from hit where ind) = 1 then (select (array_agg(id))[1] from hit where ind)
         end;
$$;

-- שיוך מחדש של נכסים מדויקים שהכלל החדש קובע להם שכונה אחרת (או חסרה). היום:
-- חמישה נכסים ברחוב ירושלים בעפולה. טביעת האצבע של התיאור השיווקי מוחזרת למי שהיה
-- טרי, ושיוך שכונה אינו סיבה לרענן תיאור (כמו long_dash_backfill).
do $$
declare
  v_fresh uuid[];
begin
  perform public.notification_push_suppress(true);
  perform set_config('app.neighborhood_autofill', '1', true);

  select array_agg(p.id) into v_fresh
    from public.properties p
   where p.marketing_description_fingerprint is not null
     and p.marketing_description_fingerprint = public.property_marketing_fingerprint(p);

  -- שינוי משכונה לשכונה (ולא רק null לערך) מפעיל את התראות החיפוש השמור וההתאמה
  -- ללקוחות, על מודעה שלא השתנתה. ‏app.neighborhood_autofill פוטר רק null לערך,
  -- ולכן שני הטריגרים כבויים לאותה הצהרה בלבד, באותה טרנזקציה.
  alter table public.properties disable trigger properties_saved_search_alerts_upd;
  alter table public.properties disable trigger properties_client_match_alerts_upd;

  -- רק נקודה שבפועל בכמה פוליגונים (מקרה החפיפה שתומר הכריע בו): נכס שהנקודה שלו
  -- בפוליגון תעשייה יחיד וקיבל שכונה אחרת ידנית אינו נוגעים בו.
  update public.properties p
     set neighborhood_id = public.neighborhood_for_city_point(p.city_id, p.city, p.lat, p.lng)
   where p.status = 'active'
     and p.lat is not null and p.lng is not null
     and public.location_pin_is_exact(p.location_precision)
     and public.neighborhood_for_city_point(p.city_id, p.city, p.lat, p.lng) is not null
     and p.neighborhood_id is distinct from
         public.neighborhood_for_city_point(p.city_id, p.city, p.lat, p.lng)
     and (select count(*) from public.neighborhoods n
           where n.city_id = p.city_id and n.boundary is not null
             and not coalesce(n.is_planned, false)
             and public.point_in_ring(n.boundary, p.lat, p.lng)) > 1;

  alter table public.properties enable trigger properties_saved_search_alerts_upd;
  alter table public.properties enable trigger properties_client_match_alerts_upd;

  update public.properties p
     set marketing_description_fingerprint = public.property_marketing_fingerprint(src)
    from public.properties src
   where src.id = p.id
     and p.id = any(coalesce(v_fresh, '{}'::uuid[]))
     and p.marketing_description_fingerprint is distinct from
         public.property_marketing_fingerprint(src);
end $$;
