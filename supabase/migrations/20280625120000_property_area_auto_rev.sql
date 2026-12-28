-- ============================================================================
-- הסביבה בתלת-ממד: חישוב מחדש של הרשימות האוטומטיות אחרי שינוי בכלל הבחירה
--
-- מה שבור היום: כלל הבחירה (pickPois ב-_shared/area-auto.ts) לא איחד רשומות של אותו
-- מקום, ושדרה אחת יכלה לתפוס שלושה מעשרת המקומות ("שדרת ארלוזורוב", "פארק הרכבת",
-- "שדרת ארלוזורוב/פארק הרכבת"). הכלל תוקן, אבל רשימה אוטומטית שכבר נשמרה אינה חוזרת
-- לתור: property_area_auto_due מחזירה רק נכס בלי רשימה, נכס שזז, או רשימה ריקה ישנה.
--
-- מה נכנס: auto_rev - גרסת הכלל שלפיו הרשימה חושבה. התור מחזיר רשימה אוטומטית
-- שגרסתה נמוכה מהנוכחית, והשמירה כותבת את הנוכחית. המספר יושב במקום אחד,
-- property_area_auto_rev_current(): שינוי עתידי בכלל מחליף רק אותה (ומסמן את השורות
-- כמנוסות, כמו כאן, כדי שהחישוב ימתין לפריסת הפונקציה).
--
-- רשימה של סוכן/ת (auto = false) אינה נוגעת: התנאי כולו בתוך "a.auto and (...)".
-- הרשימה הישנה ממשיכה להיות מוצגת עד שהחישוב החדש מצליח.
--
-- סדר הפריסה: המיגרציה והפונקציה נפרסות בשני תהליכים נפרדים. כדי שהחישוב מחדש לא
-- ירוץ על הקוד הישן, השורות הקיימות מסומנות כאילו נוסו לפני שעתיים וחצי - והתור
-- (שמחכה שלוש שעות אחרי ניסיון) מגיע אליהן רק בעוד חצי שעה.
-- ============================================================================

alter table public.property_area add column if not exists auto_rev smallint not null default 1;

comment on column public.property_area.auto_rev is
  'גרסת כלל הבחירה האוטומטי שלפיו הרשימה חושבה. property_area_auto_due מחזירה לתור גרסה ישנה.';

create or replace function public.property_area_auto_rev_current()
returns smallint
language sql
stable  -- לא immutable: תוכנית שמורה הייתה מחזיקה את המספר הישן אחרי שהוא מוחלף
set search_path = ''
as $$ select 2::smallint $$;

revoke all on function public.property_area_auto_rev_current() from public, anon, authenticated;
grant execute on function public.property_area_auto_rev_current() to service_role;

-- פעם אחת: שורה שכבר חושבה בגרסה הנוכחית, או שכבר סומנה, אינה נוגעת בהרצה חוזרת
update public.property_area
   set auto_tried_at = now() - interval '2 hours 30 minutes'
 where auto and auto_rev < public.property_area_auto_rev_current() and auto_tried_at is null;

-- כמו ב-20280620090000, עם התנאי על auto_rev
create or replace function public.property_area_auto_due(p_limit integer default 60)
returns table (property_id uuid, lat double precision, lng double precision, city text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.lat::double precision, p.lng::double precision, p.city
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
     -- הבדיקה הזולה לפני היקרה: מיקום משוער אינו זכאי ממילא
     and coalesce(p.location_precision, 'exact') = 'exact'
     and public.property_area_eligible(p.id)
   order by a.auto_tried_at nulls first, a.auto_at nulls first, p.created_at desc
   limit greatest(1, least(coalesce(p_limit, 60), 200));
$$;

revoke all on function public.property_area_auto_due(integer) from public, anon, authenticated;
grant execute on function public.property_area_auto_due(integer) to service_role;

-- כמו ב-20280620090000, עם auto_rev בכתיבה
-- p_rev: גרסת הכלל שלפיו **הקוד שקרא** חישב. פונקציית ה-Edge נפרסת בתהליך נפרד מהמיגרציה, ואם
-- הפריסה מתעכבת הקוד הישן ממשיך לקרוא בלי הפרמטר: הרשימה שלו נשמרת כגרסה 1, מסומנת כמנוסה, וחוזרת
-- לתור אחרי שלוש שעות. בלי זה היא הייתה מסומנת כגרסה נוכחית ולא מחושבת שוב לעולם.
-- החתימה הישנה (בלי p_rev) נמחקת, אחרת קריאה בלי הפרמטר דו-משמעית.
drop function if exists public.property_area_auto_save(uuid, jsonb, double precision, double precision);

create or replace function public.property_area_auto_save(
  p_property_id uuid, p_pois jsonb, p_lat double precision, p_lng double precision, p_rev smallint default 1)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rev smallint := least(greatest(coalesce(p_rev, 1), 1), public.property_area_auto_rev_current());
  v_lat double precision;
  v_lng double precision;
  v_auto boolean;
  v_out jsonb;
  v_pub boolean;
begin
  if p_pois is null or jsonb_typeof(p_pois) <> 'array' or jsonb_array_length(p_pois) > 10 then
    raise exception 'bad_pois' using errcode = '22023';
  end if;
  select p.lat, p.lng into v_lat, v_lng from public.properties p where p.id = p_property_id for share;
  if v_lat is null or v_lng is null
     or coalesce(public.geo_distance_meters(v_lat, v_lng, p_lat, p_lng), 1e9) > 50
     or not public.property_area_eligible(p_property_id) then
    return 'skipped';
  end if;
  select a.auto into v_auto from public.property_area a where a.property_id = p_property_id for update;
  if found and not v_auto then
    return 'skipped';
  end if;
  v_out := public.property_area_clean_pois(v_lat, v_lng, p_pois);
  v_pub := jsonb_array_length(v_out) > 0;
  insert into public.property_area (property_id, pois, published, updated_at, updated_by, auto, auto_at, auto_lat, auto_lng, auto_tried_at, auto_rev)
  values (p_property_id, v_out, v_pub, now(), null, true, now(), v_lat, v_lng,
          case when v_rev < public.property_area_auto_rev_current() then now() end, v_rev)
  on conflict (property_id) do update
     set pois = excluded.pois, published = excluded.published, updated_at = excluded.updated_at,
         updated_by = null, auto = true, auto_at = excluded.auto_at,
         auto_lat = excluded.auto_lat, auto_lng = excluded.auto_lng, auto_tried_at = excluded.auto_tried_at, auto_rev = excluded.auto_rev
   where public.property_area.auto;
  -- סוכן/ת ששמר/ה בדיוק עכשיו: התנאי של העדכון לא התקיים ולא נכתב דבר
  if not found then
    return 'skipped';
  end if;
  return case when v_pub then 'published' else 'saved' end;
end;
$$;

revoke all on function public.property_area_auto_save(uuid, jsonb, double precision, double precision, smallint) from public, anon, authenticated;
grant execute on function public.property_area_auto_save(uuid, jsonb, double precision, double precision, smallint) to service_role;
