-- סינון מלאי הלוחות לפי שיעור ירידת מחיר (7.12.2026, סעיף א4 ברשימת הפערים).
--
-- ההיסטוריה (listing_inventory_price_history) נכתבת מנובמבר 2026 ושימשה עד היום רק
-- לתווית "היה X" ולסדר בתוך אותו ציון. כאן היא הופכת לסינון: "מודעות שירדו לפחות
-- 5% בחודש האחרון" בחיפוש של גבריאלה.
--
-- ירידה נטו, באותה הגדרה של client_board_matches (price_was): המחיר שהיה בתחילת
-- החלון מול המחיר היום, ורק כשהמחיר היום לפחות חצי ממנו. ירידה של יותר מ-50% היא
-- בדרך כלל תיקון של הסורק או מודעה שהוחלפה, לא מבצע. מודעה שהוסרה אינה נכללת.
--
-- הפונקציה מחזירה מזהים ולא מודעות: הבוט מצרף אותם ל-in של אותה שאילתה שהיה עושה
-- בלעדיה, ולכן כל שאר הסינונים (עיר, מחיר, חדרים, שכונה) נשארים כמו שהיו.
-- בלי עיר היא מחזירה ריק: אין "כל המלאי". תקרה של 150 מזהים, כי הם נכנסים
-- לכתובת של בקשה.
create or replace function public.listing_inventory_price_drop_ids(
  p_min_pct   numeric,
  p_days      int default 30,
  p_city_ids  uuid[] default null,
  p_city_names text[] default null
)
returns table (listing_id uuid, drop_pct numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id,
         round((f.first_old - l.price) / f.first_old * 100, 1) as drop_pct
    from public.listing_inventory l
    cross join lateral (
      select h.old_price as first_old
        from public.listing_inventory_price_history h
       where h.listing_id = l.id
         and h.changed_at >= pg_catalog.now()
               - pg_catalog.make_interval(days => least(greatest(coalesce(p_days, 30), 1), 180))
       order by h.changed_at, h.id
       limit 1
    ) f
   where l.removed_at is null
     and l.price is not null
     and f.first_old > l.price
     and l.price >= f.first_old * 0.5
     and (f.first_old - l.price) / f.first_old * 100
           >= least(greatest(coalesce(p_min_pct, 1), 1), 50)
     and ((p_city_ids is not null and l.city_id = any (p_city_ids))
          or (p_city_names is not null and l.city = any (p_city_names)))
   order by drop_pct desc, l.id
   limit 150;
$$;
comment on function public.listing_inventory_price_drop_ids(numeric, int, uuid[], text[]) is
  'מזהי מודעות פעילות במלאי יד2/מדלן שירדו במחיר נטו לפחות p_min_pct אחוז בחלון של p_days ימים (ברירת מחדל 30, עד 180), לפי ההיסטוריה. רק בערים שנשלחו (בלי עיר: ריק), עד 150, מהירידה הגדולה. ירידה של יותר מ-50% אינה נספרת (תיקון של הסורק). לבוט בלבד. docs/listing-inventory.md';

revoke all on function public.listing_inventory_price_drop_ids(numeric, int, uuid[], text[])
  from public, anon, authenticated;
grant execute on function public.listing_inventory_price_drop_ids(numeric, int, uuid[], text[])
  to service_role;
