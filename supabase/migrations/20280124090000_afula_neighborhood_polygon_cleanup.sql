-- supabase/migrations/20280124090000_afula_neighborhood_polygon_cleanup.sql
-- ניקוי פוליגוני השכונות בעפולה (אושר ב-7.12.2026). 22 פוליגונים חפפו עד 90%,
-- ולכן `neighborhood_for_city_point` (שמחזירה שכונה רק כשנקודה נמצאת בפוליגון
-- אחד) החזירה null ל-6 מ-7 הנכסים עם סיכה מדויקת. שישה פוליגונים כפולים נמחקים,
-- הפניות מועברות לשכונה שנשארת, והגבולות נשמרים לשחזור בטבלת גיבוי.
-- לא נוגעים בלב העמק C1 מול השכונה הצפון מערבית ובעפולה דרום מערב (טרם הוכרע).
-- אידמפוטנטית: מחיקה לפי slug, וגיבוי רק אם השורה עוד קיימת.

create table if not exists public.neighborhood_boundary_backup (
  id           uuid primary key,
  city         text,
  name         text,
  slug         text,
  boundary     jsonb,
  merged_into  uuid,
  reason       text,
  backed_up_at timestamptz not null default now()
);
alter table public.neighborhood_boundary_backup enable row level security;
revoke all on public.neighborhood_boundary_backup from anon, authenticated;
grant all on public.neighborhood_boundary_backup to service_role;
comment on table public.neighborhood_boundary_backup is
  'פוליגוני שכונות שנמחקו באיחוד כפילויות (עפולה, 7.12.2026), לשחזור. service_role בלבד.';

-- פוליגון "בתכנון" אינו שכונה שנכס שייך אליה, ולכן אינו משמש לשיוך אוטומטי.
-- יש היום שניים (B1, D1), שניהם בעפולה, והם חפפו שכונות קיימות.
create or replace function public.neighborhood_for_city_point(
  p_city_id uuid, p_city text, p_lat double precision, p_lng double precision)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  -- ‏(array_agg(...))[1] ולא min(): ל-PostgreSQL 17 אין min/max ל-uuid.
  select case when count(*) = 1 then (array_agg(n.id))[1] end
    from public.neighborhoods n
   where (case when p_city_id is not null then n.city_id = p_city_id
               else n.city = p_city end)
     and n.boundary is not null
     and not coalesce(n.is_planned, false)
     and public.point_in_ring(n.boundary, p_lat, p_lng);
$$;

do $$
declare
  m record;
  v_to uuid;
  v_from uuid;
  v_fresh uuid[];
begin
  perform public.notification_push_suppress(true);

  -- מי טרי לפני שינוי השכונה. ‏property_marketing_fingerprint כוללת
  -- neighborhood_id, ושיוך שכונה אינו סיבה לרענן תיאור שיווקי (כמו long_dash_backfill).
  select array_agg(p.id) into v_fresh
    from public.properties p
   where p.city = 'עפולה'
     and p.marketing_description_fingerprint is not null
     and p.marketing_description_fingerprint = public.property_marketing_fingerprint(p);

  -- (slug שנמחק) -> (slug שנשאר), כולם בעפולה. אזור התעשייה א' וב' מתאחדות
  -- לאזור התעשייה, עפולה עילית (איות כפול) לעפולה עלית.
  for m in
    select * from (values
      ('בנה-ביתך',          'מערב-העיר-שיכון-גאולים', 'כפילות 88%'),
      ('עפולה-דרום',        'דרום-העיר',              'כפילות 82%'),
      ('אזור-תעשייה-א',     'אזור-התעשייה',           'איחוד אזור תעשייה'),
      ('אזור-תעשייה-ב',     'אזור-התעשייה',           'איחוד אזור תעשייה'),
      ('נווה-יוסף',         'גבעת-המורה',             'תת-שכונה של גבעת המורה'),
      ('עפולה-עילית',       'עפולה-עלית',             'איות כפול')
    ) as t(from_slug, to_slug, why)
  loop
    select id into v_from from public.neighborhoods where city = 'עפולה' and slug = m.from_slug;
    select id into v_to   from public.neighborhoods where city = 'עפולה' and slug = m.to_slug;
    continue when v_from is null;   -- כבר אוחד (הרצה חוזרת)
    if v_to is null then
      raise exception 'שכונת היעד % חסרה בעפולה, האיחוד של % נעצר', m.to_slug, m.from_slug;
    end if;

    insert into public.neighborhood_boundary_backup (id, city, name, slug, boundary, merged_into, reason)
    select n.id, n.city, n.name, n.slug, n.boundary, v_to, m.why
      from public.neighborhoods n where n.id = v_from
    on conflict (id) do nothing;

    -- הפניות שאינן cascade. ‏app.neighborhood_autofill מונע התראת התאמה
    -- על נכס שרק השכונה שלו קיבלה שם אחר.
    perform set_config('app.neighborhood_autofill', '1', true);
    update public.properties        set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.listing_inventory set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.leads             set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.market_deals      set neighborhood_id = v_to where neighborhood_id = v_from;
    -- המפתח הייחודי הוא (neighborhood_id, property_type, tier): שורה שיש לה
    -- מקבילה ביעד נמחקת, השאר עוברות.
    delete from public.lead_distribution_rotation f
     where f.neighborhood_id = v_from
       and exists (select 1 from public.lead_distribution_rotation r
                    where r.neighborhood_id = v_to
                      and r.property_type is not distinct from f.property_type
                      and r.tier is not distinct from f.tier);
    update public.lead_distribution_rotation set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.lead_routing_log  set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.projects          set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.agent_clients     set neighborhood_id = v_to where neighborhood_id = v_from;
    update public.scraped_leads     set neighborhood_id = v_to where neighborhood_id = v_from;

    -- שורות שנמחקות ב-cascade: הכינויים עוברים (והשם הישן הופך לכינוי, כדי
    -- שעסקאות וחיפושים בשם הישן עדיין יזוהו), ותיאור ונתוני עסקאות מתחשבים מחדש.
    -- מערכים של מזהים אינם FK ולכן נכתבים מחדש במפורש.
    update public.neighborhood_aliases a set neighborhood_id = v_to
     where a.neighborhood_id = v_from
       and not exists (select 1 from public.neighborhood_aliases b
                        where b.neighborhood_id = v_to and b.alias_key = a.alias_key);
    insert into public.neighborhood_aliases (neighborhood_id, alias, shared, note)
    select v_to, n.name, true, 'שם שאוחד (' || m.why || ')'
      from public.neighborhoods n
     where n.id = v_from
       and not exists (select 1 from public.neighborhood_aliases b
                        where b.neighborhood_id = v_to
                          and b.alias_key = public.neighborhood_name_key(n.name));
    update public.market_deals_official
       set neighborhood_ids = array_replace(neighborhood_ids, v_from, v_to)
     where v_from = any(neighborhood_ids);
    update public.saved_searches
       set neighborhood_ids = array_replace(neighborhood_ids, v_from, v_to)
     where v_from = any(neighborhood_ids);

    delete from public.neighborhoods where id = v_from;
  end loop;

  -- מילוי בלבד (לא החלפה) לנכסי עפולה עם סיכה מדויקת וללא שכונה.
  perform set_config('app.neighborhood_autofill', '1', true);
  update public.properties p
     set neighborhood_id = public.neighborhood_for_city_point(p.city_id, p.city, p.lat, p.lng)
   where p.city = 'עפולה'
     and p.neighborhood_id is null
     and p.lat is not null and p.lng is not null
     and public.location_pin_is_exact(p.location_precision)
     and public.neighborhood_for_city_point(p.city_id, p.city, p.lat, p.lng) is not null;

  -- החזרת טביעת האצבע למי שהיה טרי לפני האיחוד והמילוי.
  update public.properties p
     set marketing_description_fingerprint = public.property_marketing_fingerprint(src)
    from public.properties src
   where src.id = p.id
     and p.id = any(coalesce(v_fresh, '{}'::uuid[]))
     and p.marketing_description_fingerprint is distinct from
         public.property_marketing_fingerprint(src);
end $$;
