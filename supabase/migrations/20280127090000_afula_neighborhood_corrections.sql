-- supabase/migrations/20280127090000_afula_neighborhood_corrections.sql
-- תיקון ל-20280124090000 (אושר ב-7.12.2026). האחוזים שהצדיקו את האיחוד נמדדו בתוך
-- חלון החפיפה של כל זוג ולא ביחס לשטח הפוליגון: "אזור תעשייה ב'" אינו בתוך אזור
-- התעשייה כלל (0%), ו"עפולה עילית" (97 קודקודים) רק 19% בתוך "עפולה עלית". שניהם
-- משוחזרים מ-neighborhood_boundary_backup. בנוסף: "עפולה דרום מערב" הוא אזור
-- גאוגרפי ולא שכונה ונמחק (עם גיבוי), ונכס אחד מחוץ לגבול בכ-30 מטר משויך ידנית.
-- אידמפוטנטית. לא משוחזרים: תיאור "עפולה עילית" שנמחק ב-cascade (יחושב מחדש), ו-5
-- מודעות מלאי שהועברו (אין להן קואורדינטות לזיהוי).

do $$
declare
  m record;
  v_city_id uuid;
  v_id uuid;
  v_rows integer;
  v_fresh uuid[];
begin
  perform public.notification_push_suppress(true);
  select city_id into v_city_id from public.neighborhoods
   where city = 'עפולה' and slug = 'עפולה-עלית';

  select array_agg(p.id) into v_fresh
    from public.properties p
   where p.city = 'עפולה'
     and p.marketing_description_fingerprint is not null
     and p.marketing_description_fingerprint = public.property_marketing_fingerprint(p);

  -- 1. שחזור שני הפוליגונים
  for m in
    select b.* from public.neighborhood_boundary_backup b
     where b.city = 'עפולה' and b.slug in ('אזור-תעשייה-ב', 'עפולה-עילית')
  loop
    -- ‏slug עמודה מחושבת מהשם (generated always): לא מכניסים אותה
    insert into public.neighborhoods (id, city, city_id, name, boundary)
    values (m.id, m.city, v_city_id, m.name, m.boundary)
    on conflict (id) do nothing;

    -- הכינוי שנוסף באיחוד ("שם שאוחד") כבר אינו נכון
    delete from public.neighborhood_aliases a
     where a.note like 'שם שאוחד%'
       and a.neighborhood_id = m.merged_into
       and a.alias = m.name;
  end loop;

  -- נכס שהסיכה שלו בתוך הפוליגון המשוחזר חוזר אליו. התראות ההתאמה כבויות להצהרה זו:
  -- מודעה שלא השתנתה אינה "חדשה" (כמו ב-20280125100000).
  alter table public.properties disable trigger properties_saved_search_alerts_upd;
  alter table public.properties disable trigger properties_client_match_alerts_upd;
  perform set_config('app.neighborhood_autofill', '1', true);
  update public.properties p
     set neighborhood_id = n.id
    from public.neighborhoods n
   where n.city = 'עפולה' and n.slug = 'עפולה-עילית'
     and p.neighborhood_id = (select id from public.neighborhoods where city = 'עפולה' and slug = 'עפולה-עלית')
     and p.lat is not null and p.lng is not null
     and public.point_in_ring(n.boundary, p.lat, p.lng);

  -- 2. "עפולה דרום מערב" הוא אזור גאוגרפי. נכסים: 0. מלאי: מתנתק (set null).
  select id into v_id from public.neighborhoods where city = 'עפולה' and slug = 'עפולה-דרום-מערב';
  if v_id is not null then
    insert into public.neighborhood_boundary_backup (id, city, name, slug, boundary, merged_into, reason)
    select n.id, n.city, n.name, n.slug, n.boundary, null, 'אזור גאוגרפי ולא שכונה (תומר, 7.12.2026)'
      from public.neighborhoods n where n.id = v_id
    on conflict (id) do nothing;
    update public.saved_searches set neighborhood_ids = array_remove(neighborhood_ids, v_id)
     where v_id = any(neighborhood_ids);
    update public.market_deals_official set neighborhood_ids = array_remove(neighborhood_ids, v_id)
     where v_id = any(neighborhood_ids);
    delete from public.neighborhoods where id = v_id;
  end if;

  -- 2א. העדפות שכונה של סוכנים (ניתוב לידים): מזהים של שכונות שאוחדו ב-20280124090000
  -- עוברים ליעד (בלי כפילות), ושל "עפולה דרום מערב" נמחקים. שני הפוליגונים ששוחזרו
  -- כאן אינם ברשימת האיחוד, ולכן נשארים כמות שהם.
  update public.agent_lead_preferences lp
     set preferred_neighborhoods = coalesce((
           select array_agg(distinct coalesce(mm.merged_into, x))
             from unnest(lp.preferred_neighborhoods) as x
             left join public.neighborhood_boundary_backup mm
               on mm.id = x and mm.merged_into is not null
              and mm.slug not in ('אזור-תעשייה-ב', 'עפולה-עילית')
            where not exists (select 1 from public.neighborhood_boundary_backup d
                               where d.id = x and d.merged_into is null)
         ), '{}'::uuid[])
   where exists (select 1 from unnest(lp.preferred_neighborhoods) as x
                  join public.neighborhood_boundary_backup b on b.id = x
                 where b.slug not in ('אזור-תעשייה-ב', 'עפולה-עילית'));

  -- 3. יוסף ברזילאי 5: סיכה מדויקת כ-30 מטר מחוץ לפוליגון, ובעל הנכס אישר שהוא ברובע
  -- יזרעאל. שיוך ידני אינו נדרס אף פעם. רק אם עדיין בלי שכונה.
  update public.properties
     set neighborhood_id = (select id from public.neighborhoods
                             where city = 'עפולה' and slug = 'רובע-יזרעאל')
   where id = '3642844c-2186-4791-8e6a-d91c1a2a3c55'
     and neighborhood_id is null;

  alter table public.properties enable trigger properties_saved_search_alerts_upd;
  alter table public.properties enable trigger properties_client_match_alerts_upd;

  -- 4. טביעת האצבע של התיאור השיווקי מוחזרת למי שהיה טרי
  update public.properties p
     set marketing_description_fingerprint = public.property_marketing_fingerprint(src)
    from public.properties src
   where src.id = p.id
     and p.id = any(coalesce(v_fresh, '{}'::uuid[]))
     and p.marketing_description_fingerprint is distinct from
         public.property_marketing_fingerprint(src);
end $$;
