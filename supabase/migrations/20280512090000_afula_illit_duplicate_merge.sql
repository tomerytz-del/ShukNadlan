-- איחוד «עפולה עילית» ל«עפולה עלית» (תומר, 21.12.2026, t328u + t399u).
--
-- ב-7.12.2026 המיגרציה 20280124090000 איחדה את הכתיב הכפול, ו-20280127090000
-- שחזרה אותו כי רק 19% מהפוליגון ישב בתוך «עפולה עלית». ב-19.12.2026
-- ‏20280407090000 השאירה את שתי השכונות נפרדות. ההחלטה עכשיו אחרת: הכתיב
-- שנשאר הוא «עפולה עלית» (/n/afula/עפולה-עלית), «עפולה עילית» נמחקת,
-- והכתובת הישנה מקבלת 301 ב-_redirects.
--
-- הנכסים של הכפולה עוברים ישירות ל«עפולה עלית». הנכס ce0e1f12 כבר משויך
-- לשם, והמיגרציה נוגעת רק בשורות שמזהה השכונה שלהן הוא של הכפולה.
--
-- שינוי neighborhood_id מפעיל את טריגרי ההתראות של חיפוש שמור ושל התאמת
-- לקוח. שניהם כבויים כאן, ו-notification_push_suppress חוסם push, כדי
-- שהאיחוד לא ישלח הודעה לסוכן/ת או ללקוח/ה. app.neighborhood_autofill
-- אינו מספיק: הוא משתיק רק מילוי של שכונה ריקה.
--
-- אידמפוטנטית: אם הכפולה כבר איננה, נשאר רק הכינוי ורענון אינדקס הדפים.
-- ב-CI הסכימה משוחזרת בלי שורות, ולכן כש«עפולה עלית» חסרה המיגרציה יוצאת
-- בלי שגיאה. הגבול נשמר ב-neighborhood_boundary_backup, וההפניות ב-
-- hood_merge_illit_backup.

set local app.keep_updated_at = '1';

create table if not exists public.hood_merge_illit_backup (
  kind text not null,
  row_id uuid not null,
  old_neighborhood uuid,
  new_neighborhood uuid,
  payload jsonb,
  saved_at timestamptz not null default now(),
  primary key (kind, row_id)
);
alter table public.hood_merge_illit_backup enable row level security;
revoke all on table public.hood_merge_illit_backup from public, anon, authenticated;
grant all on table public.hood_merge_illit_backup to service_role;
comment on table public.hood_merge_illit_backup is
  'גיבוי הפניות «עפולה עילית» לפני האיחוד ל«עפולה עלית» (21.12.2026). service_role בלבד.';

do $$
declare
  v_dup  uuid;
  v_keep uuid;
  v_fresh uuid[];
begin
  perform public.notification_push_suppress(true);

  select id into v_dup  from public.neighborhoods where city = 'עפולה' and slug = 'עפולה-עילית';
  select id into v_keep from public.neighborhoods where city = 'עפולה' and slug = 'עפולה-עלית';

  -- ‏CI משחזר סכימה בלי שורות. בפרודקשן שכונת היעד חייבת להיות שם.
  if v_keep is null then
    return;
  end if;

  if v_dup is not null then
    insert into public.neighborhood_boundary_backup (id, city, name, slug, boundary, merged_into, reason)
    select n.id, n.city, n.name, n.slug, n.boundary, v_keep, 'איות כפול (21.12.2026)'
      from public.neighborhoods n where n.id = v_dup
    on conflict (id) do update
      set merged_into = excluded.merged_into,
          reason = excluded.reason,
          boundary = excluded.boundary,
          name = excluded.name,
          slug = excluded.slug,
          city = excluded.city;

    insert into public.hood_merge_illit_backup (kind, row_id, old_neighborhood, new_neighborhood)
    select 'property', p.id, p.neighborhood_id, v_keep
      from public.properties p where p.neighborhood_id = v_dup
    on conflict (kind, row_id) do nothing;

    insert into public.hood_merge_illit_backup (kind, row_id, old_neighborhood, new_neighborhood)
    select 'lead_pref', lp.agent_id, v_dup, v_keep
      from public.agent_lead_preferences lp
     where v_dup = any(lp.preferred_neighborhoods)
    on conflict (kind, row_id) do nothing;

    insert into public.hood_merge_illit_backup (kind, row_id, old_neighborhood, new_neighborhood, payload)
    select 'description', d.id, d.neighborhood_id, v_keep, to_jsonb(d)
      from public.neighborhood_descriptions d
     where d.neighborhood_id = v_dup
    on conflict (kind, row_id) do nothing;

    -- טביעת האצבע כוללת neighborhood_id. מי שהיה טרי נשאר טרי, כמו ב-20280124.
    select array_agg(p.id) into v_fresh
      from public.properties p
     where p.neighborhood_id = v_dup
       and p.marketing_description_fingerprint is not null
       and p.marketing_description_fingerprint = public.property_marketing_fingerprint(p);

    alter table public.properties disable trigger properties_saved_search_alerts_upd;
    alter table public.properties disable trigger properties_client_match_alerts_upd;

    update public.properties        set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.listing_inventory set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.leads             set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.market_deals      set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.lead_routing_log  set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.projects          set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.agent_clients     set neighborhood_id = v_keep where neighborhood_id = v_dup;
    update public.scraped_leads     set neighborhood_id = v_keep where neighborhood_id = v_dup;

    delete from public.lead_distribution_rotation f
     where f.neighborhood_id = v_dup
       and exists (select 1 from public.lead_distribution_rotation r
                    where r.neighborhood_id = v_keep
                      and r.property_type is not distinct from f.property_type
                      and r.tier is not distinct from f.tier);
    update public.lead_distribution_rotation set neighborhood_id = v_keep where neighborhood_id = v_dup;

    update public.neighborhood_aliases a set neighborhood_id = v_keep
     where a.neighborhood_id = v_dup
       and not exists (select 1 from public.neighborhood_aliases b
                        where b.neighborhood_id = v_keep and b.alias_key = a.alias_key);

    update public.market_deals_official
       set neighborhood_ids = array_replace(neighborhood_ids, v_dup, v_keep)
     where v_dup = any(neighborhood_ids);
    update public.saved_searches
       set neighborhood_ids = array_replace(neighborhood_ids, v_dup, v_keep)
     where v_dup = any(neighborhood_ids);

    -- מערך בלי FK. חמשת הסוכנים מחזיקים כבר גם את «עפולה עלית», ולכן
    -- ההחלפה רק מורידה את המזהה הכפול.
    update public.agent_lead_preferences lp
       set preferred_neighborhoods = (
             select array_agg(distinct case when x = v_dup then v_keep else x end)
               from unnest(lp.preferred_neighborhoods) as x)
     where v_dup = any(lp.preferred_neighborhoods);

    -- ל«עפולה עלית» כבר יש תיאור מאושר. תיאור הכפולה יורד איתה ב-cascade,
    -- אחרי שנשמר בגיבוי. אין מעבירים אותו, כי הייחודיות היא תיאור מאושר אחד לשכונה.
    delete from public.neighborhoods where id = v_dup;

    alter table public.properties enable trigger properties_saved_search_alerts_upd;
    alter table public.properties enable trigger properties_client_match_alerts_upd;

    update public.properties p
       set marketing_description_fingerprint = public.property_marketing_fingerprint(p)
     where p.id = any(coalesce(v_fresh, '{}'::uuid[]))
       and p.marketing_description_fingerprint is distinct from
           public.property_marketing_fingerprint(p);
  end if;

  -- השם הישן נשאר כינוי, כדי שחיפוש ועסקה «עפולה עילית» ימשיכו לזהות את השכונה.
  -- רק אחרי שהשכונה עצמה איננה: שם קיים גובר על כינוי ב-neighborhood_ids_for.
  insert into public.neighborhood_aliases (neighborhood_id, alias, shared, note)
  select v_keep, 'עפולה עילית', false, 'שם שאוחד (איות כפול, 21.12.2026)'
   where not exists (select 1 from public.neighborhoods n
                      where n.city = 'עפולה' and n.slug = 'עפולה-עילית')
     and not exists (select 1 from public.neighborhood_aliases b
                      join public.neighborhoods n on n.id = b.neighborhood_id
                     where n.city_id = (select city_id from public.neighborhoods where id = v_keep)
                       and b.alias_key = public.neighborhood_name_key('עפולה עילית'))
  on conflict (neighborhood_id, alias_key) do nothing;

  perform public.neighborhood_pages_refresh();
end $$;
