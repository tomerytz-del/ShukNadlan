-- ============================================================================
-- שכונת מודעת לוח: בלי חישוב שנזרק
--
-- הבעיה (הסוכן התפעולי, 22.12.2026): listing_inventory_sync עם מנה של כ-100 מודעות
-- לקחה 1,964ms בממוצע. רוב הזמן אינו בסנכרון אלא בטריגר listing_inventory_set_hood:
--
-- 1. `insert ... on conflict do update` מפעיל את ה-BEFORE INSERT על **כל** שורה מוצעת, גם
--    על מודעה שכבר במלאי. השכונה שחושבה שם נזרקת (ה-UPDATE אינו קורא אותה), ואז
--    ה-BEFORE UPDATE מחליט מחדש. כ-95% מהמנה הן מודעות קיימות.
-- 2. listing_inventory_hood_id היא פונקציית SQL שעוטפת פונקציות SQL אחרות, והן
--    מתוכננות מחדש בכל קריאה: 12.9ms לקריאה, מול 3.4ms לאותו חישוב ב-plpgsql.
--
-- התוצאה זהה. נבדק מול הפרודקשן (קריאה בלבד): 1,500 מודעות אקראיות, 0 הבדלים.
-- שני הגופים מתחילים מהגוף שבפרודקשן (זהה ל-20280225090000).
-- ============================================================================

-- אותו סדר: טקסט שהתפענח לשכונה אחת, אחריו הליד, אחריו הרחוב.
create or replace function public.listing_inventory_hood_id(p_city text, p_hood text, p_lead uuid, p_street text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids  uuid[];
  v_hood uuid;
begin
  if p_hood is not null then
    v_ids := public.neighborhood_ids_for(p_city, p_hood);
    if cardinality(v_ids) = 1 then
      v_hood := v_ids[1];
    end if;
  end if;
  if v_hood is null and p_lead is not null then
    v_hood := (select s.neighborhood_id from public.scraped_leads s where s.id = p_lead);
  end if;
  if v_hood is null then
    v_hood := public.listing_street_hood_id(p_city, p_street);
  end if;
  return v_hood;
end $$;

revoke all on function public.listing_inventory_hood_id(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.listing_inventory_hood_id(text, text, uuid, text) to service_role;

create or replace function public.listing_inventory_set_hood()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- מודעה שכבר במלאי: ה-insert יתנגש ויהפוך ל-update, ושם השכונה נבדקת שוב.
  if tg_op = 'INSERT' then
    if exists (
      select 1 from public.listing_inventory i
       where i.source = new.source and i.external_ref = new.external_ref
    ) then
      return new;
    end if;
  end if;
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
