-- ============================================================================
-- שכונת מודעת לוח: מהרחוב, כשהטקסט שביד2 אינו שכונה
--
-- הבעיה: יד2 נותן לעיתים אזור רחב ("דרום עפולה", "מרכז עפולה עלית") ולא שכונה, ובחלק מהמודעות
-- אין שכונה בכלל. כ-600 מודעות פעילות אינן מפוענחות, ו-client_board_matches (20280223090000)
-- לא מדרגת אזור שלא זוהה כהתאמה לכרטיס עם שכונה. אבל לרוב המודעות יש רחוב (`street`), ובמאגר
-- העסקאות (market_deals_official) כבר ידוע באיזו שכונה כל רחוב.
--
-- הבדיקה (9.12.2026, קריאה בלבד), מודעות עפולה שרחובן במאגר העסקאות:
--   "דרום עפולה":        107 מ-123 ברחובות של דרום העיר (87%), 16 ברחובות של מרכז העיר
--   "מרכז עפולה עלית":   41 מ-41 ברחובות של עפולה עלית (100%)
--   "עפולה דרום-מערב":    5 ברחובות של דרום העיר, 2 בלי עסקאות
-- ולכן אזור כמו "דרום עפולה" אינו שכונה אחת, ומיפוי שלו לשכונה אחת היה טועה ב-13%. הרחוב מדויק יותר.
--
-- מה משתנה:
--   1. listing_street_hood_id(city, street): השכונה שרוב עסקאות הרחוב יושבות בה, רק כשיש לפחות
--      שלוש עסקאות עם שכונה אחת וש-80% מהן באותה שכונה. אחרת null (רחוב שחוצה שכונות לא מנחש).
--   2. listing_inventory_hood_id מקבלת גם רחוב, והוא נבדק רק אחרי הטקסט ואחרי הליד: טקסט שכונה
--      שהתפענח גובר תמיד. הטריגר מחשב מחדש גם כשהרחוב משתנה, ומילוי חד-פעמי למודעות הקיימות.
--   3. הכינוי "מרכז עפולה עלית" = עפולה עלית (100% מהמודעות שרחובן ידוע).
--      "דרום עפולה" לא נעשה לכינוי בכוונה (ראו למעלה).
--
-- הכינוי מפעיל את neighborhood_aliases_relink_deals (קישור מחדש של 1,656 עסקאות עפולה, כ-10 שניות).
-- מה שלא נפתר נשאר כמו קודם: אזור שלא זוהה אינו התאמה.
-- docs/listing-inventory.md
-- ============================================================================

insert into public.neighborhood_aliases (neighborhood_id, alias, shared, note)
select n.id, 'מרכז עפולה עלית', false,
       'האזור ביד2; כל 41 המודעות שרחובן ידוע יושבות ברחובות של עפולה עלית (בדיקה מול עסקאות, 9.12.2026)'
  from public.cities c
  join public.neighborhoods n on n.city_id = c.id and n.name = 'עפולה עלית'
 where c.name = 'עפולה'
on conflict (neighborhood_id, alias_key) do nothing;

create or replace function public.listing_street_hood_id(p_city text, p_street text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.h
    from (
      select h, count(*) as c, sum(count(*)) over () as tot
        from public.market_deals_official d, unnest(d.neighborhood_ids) h
       where nullif(btrim(coalesce(p_street, '')), '') is not null
         and d.city = p_city
         and public.street_name_key(d.street)
             = public.street_name_key(nullif(btrim(regexp_replace(p_street, '[0-9]+', '', 'g')), ''))
         -- עסקה שהמאגר שייך לכמה שכונות אינה מעידה על אחת
         and cardinality(d.neighborhood_ids) = 1
       group by h
    ) t
   where t.tot >= 3 and t.c::numeric / t.tot >= 0.8
   order by t.c desc
   limit 1;
$$;

revoke all on function public.listing_street_hood_id(text, text) from public, anon, authenticated;
grant execute on function public.listing_street_hood_id(text, text) to service_role;

create or replace function public.listing_inventory_hood_id(p_city text, p_hood text, p_lead uuid, p_street text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select x.ids[1]
       from (select public.neighborhood_ids_for(p_city, p_hood) as ids) x
      where x.ids is not null and cardinality(x.ids) = 1),
    (select s.neighborhood_id from public.scraped_leads s where s.id = p_lead),
    public.listing_street_hood_id(p_city, p_street));
$$;

revoke all on function public.listing_inventory_hood_id(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.listing_inventory_hood_id(text, text, uuid, text) to service_role;

create or replace function public.listing_inventory_set_hood()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.neighborhood_id is null
     or new.neighborhood is distinct from old.neighborhood
     or new.city is distinct from old.city
     or new.street is distinct from old.street
     or new.scraped_lead_id is distinct from old.scraped_lead_id then
    new.neighborhood_id := public.listing_inventory_hood_id(new.city, new.neighborhood, new.scraped_lead_id, new.street);
  end if;
  return new;
end $$;

revoke all on function public.listing_inventory_set_hood() from public, anon, authenticated;

-- הטריגר קורא עכשיו לגרסה בארבעה ארגומנטים; הישנה (שלושה) אינה בשימוש.
drop function if exists public.listing_inventory_hood_id(text, text, uuid);

update public.listing_inventory
   set neighborhood_id = public.listing_inventory_hood_id(city, neighborhood, scraped_lead_id, street)
 where neighborhood_id is null
   and street is not null;
