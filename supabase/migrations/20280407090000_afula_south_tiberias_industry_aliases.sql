-- עפולה: "דרום עפולה" ו"עפולה דרום-מערב" הם השכונה "דרום העיר" (החלטת תומר, 19.12.2026)
--
-- "דרום עפולה" הוא השם שיד2 נותן לכל דרום העיר: 242 מודעות במלאי, ומכל
-- 91 המודעות שהרחוב שלהן משויך לשכונה (listing_street_hood_id) - כולן
-- ב"דרום העיר" (וולפסון, ירושלים, קרן היסוד, הבנים...). ב-20280225090000
-- הוא נשאר בחוץ, כשההתאמה הייתה חלקית; תומר החליט לאחד.
--
-- "עפולה דרום-מערב" - 8 עסקאות ו-7 מודעות (הבנים, שדרות מנחם בגין).
-- הנקודות שלהן מחוץ לכל פוליגון שכונה, כלומר אזור חדש בדרום-מערב העיר
-- שעוד אין לו שכונה משלו. תומר החליט לאחד אותו עם דרום העיר.
--
-- "עפולה עילית" ו"עפולה עלית" נשארות שתי שכונות נפרדות (החלטת תומר).
-- וטבריה: "אזור תעשיה" הוא "אזור תעשייה אגוז", אזור התעשייה היחיד בעיר
-- (העסקה היחידה בשם הזה, ברחוב הבורג, נמצאת בתוך הפוליגון שלו).
--
-- הטריגר על neighborhood_aliases מקשר מחדש את העסקאות של שתי הערים.

insert into public.neighborhood_aliases (neighborhood_id, alias, shared, note)
select n.id, v.alias, false, 'דרום עפולה מאוחד עם דרום העיר (החלטת תומר, 19.12.2026)'
  from (values ('דרום עפולה'), ('עפולה דרום-מערב'), ('דרום מערב עפולה')) as v(alias)
  join public.cities c on c.name_key = public.city_name_key('עפולה')
  join public.neighborhoods n on n.city_id = c.id and n.name = 'דרום העיר'
on conflict (neighborhood_id, alias_key) do nothing;

insert into public.neighborhood_aliases (neighborhood_id, alias, shared, note)
select n.id, 'אזור תעשיה', false, 'אזור התעשייה היחיד בטבריה (החלטת תומר, 19.12.2026)'
  from public.cities c
  join public.neighborhoods n on n.city_id = c.id and n.name = 'אזור תעשייה אגוז'
 where c.name_key = public.city_name_key('טבריה')
on conflict (neighborhood_id, alias_key) do nothing;

do $$
declare v_missing text[];
begin
  select array_agg(a) into v_missing
    from unnest(array['דרום עפולה', 'עפולה דרום-מערב', 'דרום מערב עפולה']) a
   where public.neighborhood_ids_for('עפולה', a) is null;
  if v_missing is not null then
    raise warning 'כינויים שאינם נפתרים בעפולה: % - השכונה "דרום העיר" שינתה שם?', v_missing;
  end if;
  if public.neighborhood_ids_for('טבריה', 'אזור תעשיה') is null then
    raise warning 'אזור תעשיה בטבריה אינו נפתר - השכונה "אזור תעשייה אגוז" שינתה שם?';
  end if;
end $$;
