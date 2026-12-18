-- שוק טבריה ושוק עפולה: כינויי יישובים ושכונות לכתיב שאנשים, יד2 ורשות המיסים כותבים
--
-- "יבניאל" (הכתיב הנפוץ) החזיר city_not_found בדוח ה-CMA ובחיפוש, כי השם
-- במאגר הוא "יבנאל". אותו דבר לכתיב חסר/מלא של יישובים אחרים בשני השווקים.
-- רק כינויים שנבדקו מול city_id_for_name שאינם נפתרים היום ואינם שם של
-- יישוב אחר. בחוץ בכוונה: "פוריה" (שלושה יישובים), "שדמות" (גם שדמות
-- מחולה), "דבורה"/"דבוריה" (יישובים שונים), ו"עפולה עילית"
-- כעיר (היא שכונה בעפולה, וכינוי עיר היה בולע את סינון השכונה).
--
-- שכונות: רק כתיב אחר של אותה שכונה (כנרת/כינרת, קלדוש/קלדש), מהשמות
-- שנשארו בלי שכונה במלאי הלוחות ובעסקאות. שמות שאינם בוודאות אותה שכונה
-- ("דרום עפולה", "פאר", "הרמב"ם", "חוף דרום", "רבי עקיבא") נשארים בחוץ
-- עד החלטה. הטריגר על neighborhood_aliases מקשר מחדש את העסקאות.

insert into public.city_aliases (city_id, alias)
select c.id, v.alias
  from (values
    ('יבנאל',   'יבניאל'),
    ('טבריה',   'טבריא'),
    ('כפר חיטים', 'כפר חטים'),
    ('חוקוק',   'חוקק'),
    ('כפר תבור', 'מסחה'),
    ('גיניגר',  'גניגר'),
    ('גדעונה',  'גידעונה'),
    ('היוגב',   'יוגב'),
    ('לביא',    'קבוץ לביא'),
    ('גינוסר',  'גנוסר'),
    ('הזורעים', 'זורעים'),
    ('אילניה',  'סג''רה'),
    ('אילניה',  'שג''רה'),
    ('בלפוריה', 'בלפוריא'),
    ('נהלל',    'נהלאל')
  ) as v(city, alias)
  join public.cities c on c.name_key = public.city_name_key(v.city) and c.active
 where not exists (select 1 from public.cities x where x.name_key = public.city_name_key(v.alias))
on conflict (alias_key) do nothing;

insert into public.neighborhood_aliases (neighborhood_id, alias, shared, note)
select n.id, v.alias, false, 'כתיב אחר של אותה שכונה (מלאי הלוחות ועסקאות, 18.12.2026)'
  from (values
    ('טבריה', 'אחוזת כינרת',    'אחוזת כנרת'),
    ('טבריה', 'נוף כינרת',      'נוף כנרת'),
    ('טבריה', 'קלדש נוף כינרת', 'קלדוש נוף כינרת'),
    ('טבריה', 'קלדש נוף כינרת', 'קלדש נוף כנרת'),
    ('טבריה', 'קלדש נוף כינרת', 'קלדוש נוף כנרת'),
    ('טבריה', 'ואדי רקת',       'רקת'),
    ('עפולה', 'השכונה הצפון מערבית',     'השכונה המערבית'),
    ('עפולה', 'מערב העיר (שיכון גאולים)', 'שיכון גאולים'),
    ('עפולה', 'מערב העיר (שיכון גאולים)', 'גאולים'),
    ('עפולה', 'מערב העיר (שיכון גאולים)', 'גאולים ; בנה ביתך')
  ) as v(city, hood, alias)
  join public.cities c on c.name_key = public.city_name_key(v.city)
  join public.neighborhoods n on n.city_id = c.id and n.name = v.hood
on conflict (neighborhood_id, alias_key) do nothing;

do $$
declare v_c integer; v_n integer;
begin
  select count(*) into v_c from public.city_aliases a
   where a.alias in ('יבניאל','טבריא','כפר חטים','חוקק','מסחה','גניגר','גידעונה','יוגב',
                     'קבוץ לביא','גנוסר','זורעים','סג''רה','שג''רה','בלפוריא','נהלאל');
  select count(*) into v_n from public.neighborhood_aliases a
    join public.neighborhoods n on n.id = a.neighborhood_id
    join public.cities c on c.id = n.city_id
   where c.name_key in (public.city_name_key('טבריה'), public.city_name_key('עפולה'))
     and a.note = 'כתיב אחר של אותה שכונה (מלאי הלוחות ועסקאות, 18.12.2026)';
  raise notice 'כינויי יישוב: % מתוך 15, כינויי שכונה: % מתוך 10', v_c, v_n;
  if v_c < 15 or v_n < 10 then
    raise warning 'חסרים כינויים - יישוב או שכונה ששמם השתנה?';
  end if;
end $$;
