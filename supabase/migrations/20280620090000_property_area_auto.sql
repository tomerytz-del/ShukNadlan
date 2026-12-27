-- ============================================================================
-- הסביבה בתלת-ממד: נקודות עניין אוטומטיות לכל נכס זכאי (docs/area-3d.md)
--
-- מה שבור היום: ההדמיה מוצגת בדף הנכס רק אחרי שהסוכן/ת פתח/ה את העורך
-- (/area3d?edit=1), בחר/ה נקודות ופרסם/ה. ב-27.12.2026, מתוך 234 נכסים זכאים,
-- לשניים הייתה הדמיה: הסוכנים לא מצאו את העורך. המוצר קיים ואיש אינו רואה אותו.
--
-- מה נכנס (החלטת תומר, 27.12.2026): לכל נכס זכאי (מפה בדף הנכס ומיקום מדויק)
-- המערכת בוחרת עד עשר נקודות בטווח 11 דקות הליכה ומפרסמת אותן. הבחירה נעשית
-- ב-Edge Function property-area-auto (האריחים ומאגר משרד החינוך אינם נגישים
-- מהמסד), והמסד מחליט שני דברים: מי בתור (property_area_auto_due), ומה מותר
-- לשמור (property_area_auto_save, עם אותה בדיקת נקודות כמו שמירה של סוכן/ת).
--
-- שלושה כללים:
--   1. רשימה שסוכן/ת נגע/ה בה אינה אוטומטית יותר. property_area_save כותבת
--      auto = false, ומאותו רגע התור מדלג על הנכס - גם אחרי "הסרה מדף הנכס".
--      שתי הרשימות שכבר קיימות נשארות כמו שהן (ברירת המחדל של העמודה false).
--   2. נכס שזז (כתובת שתוקנה) מחושב מחדש, כל עוד הרשימה אוטומטית: הנקודות
--      נבחרו לפי מרחק מהמיקום הישן. auto_lat / auto_lng זוכרות מאיפה חושב.
--   3. נכס שלא נמצאה לו אף נקודה נשמר ריק ולא מפורסם, ונבדק שוב אחרי 30 יום
--      (OSM מתעדכן). בלי השורה הוא היה חוזר לתור כל עשר דקות.
--   4. ניסיון שנכשל (אריח או מאגר שלא נטענו) נרשם ב-auto_tried_at, והתור חוזר
--      לנכס אחרי שלוש שעות. בלי זה נכס שנכשל תמיד היה נשאר בראש התור, מעיר את
--      ה-cron 144 פעמים ביום, ושישים כאלה היו חוסמים את כל מי שמאחוריהם.
-- ============================================================================

alter table public.property_area add column if not exists auto     boolean not null default false;
alter table public.property_area add column if not exists auto_at  timestamptz;
alter table public.property_area add column if not exists auto_lat double precision;
alter table public.property_area add column if not exists auto_lng double precision;
alter table public.property_area add column if not exists auto_tried_at timestamptz;

comment on column public.property_area.auto is
  'הרשימה נבחרה אוטומטית (property-area-auto) ועוד לא נערכה בידי סוכן/ת. property_area_save מכבה.';

-- ---------------------------------------------------------------------------
-- 1. בדיקת הנקודות, פעם אחת לשני המסלולים. הגוף הועתק כלשונו מהלולאה שישבה
--    ב-property_area_save (20280309090000): קטגוריה מהרשימה הסגורה (אותה רשימה
--    כמו CATS ב-assets/area3d.js), שם של 1-40 תווים בלי תגיות, מקור מוכר, ונקודה
--    עד 2.5 ק"מ מהנכס.
-- ---------------------------------------------------------------------------
create or replace function public.property_area_clean_pois(p_lat double precision, p_lng double precision, p_pois jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lat double precision := p_lat;
  v_lng double precision := p_lng;
  v_out jsonb := '[]'::jsonb;
  v_it  jsonb;
  v_k   text;
  v_n   text;
  v_src text;
  v_plat double precision;
  v_plng double precision;
begin
  for v_it in select * from jsonb_array_elements(p_pois) loop
    if jsonb_typeof(v_it) <> 'object' then
      raise exception 'bad_pois' using errcode = '22023';
    end if;
    v_k := v_it->>'k';
    v_n := btrim(regexp_replace(translate(coalesce(v_it->>'n', ''), '—–<>', '--'), '[[:cntrl:]]', '', 'g'));
    v_src := coalesce(nullif(v_it->>'src', ''), 'manual');
    if v_k is null or v_k not in ('edu', 'bus', 'park', 'sport', 'shop', 'worship', 'health')
       or length(v_n) not between 1 and 40
       or v_src not in ('osm', 'moe', 'manual')
       or coalesce(jsonb_typeof(v_it->'lat'), '') <> 'number' or coalesce(jsonb_typeof(v_it->'lng'), '') <> 'number' then
      raise exception 'bad_pois' using errcode = '22023';
    end if;
    v_plat := (v_it->>'lat')::double precision;
    v_plng := (v_it->>'lng')::double precision;
    if coalesce(public.geo_distance_meters(v_lat, v_lng, v_plat, v_plng), 1e9) > 2500 then
      raise exception 'area_poi_too_far' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'k', v_k, 'n', v_n, 'src', v_src,
      'lat', round(v_plat::numeric, 6), 'lng', round(v_plng::numeric, 6)));
  end loop;
  return v_out;
end;
$$;

revoke all on function public.property_area_clean_pois(double precision, double precision, jsonb) from public, anon, authenticated;
grant execute on function public.property_area_clean_pois(double precision, double precision, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 2. השמירה של הסוכן/ת. כמו ב-20280309090000, עם שני שינויים: הלולאה עברה
--    ל-property_area_clean_pois, והכתיבה מכבה את auto.
-- ---------------------------------------------------------------------------
create or replace function public.property_area_save(p_property_id uuid, p_pois jsonb, p_published boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_lat double precision;
  v_lng double precision;
  v_out jsonb := '[]'::jsonb;
begin
  if not public.property_area_can_edit(p_property_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_pois is null or jsonb_typeof(p_pois) <> 'array' or jsonb_array_length(p_pois) > 10 then
    raise exception 'bad_pois' using errcode = '22023';
  end if;
  select p.lat, p.lng into v_lat, v_lng from public.properties p where p.id = p_property_id;
  if v_lat is null or v_lng is null then
    raise exception 'no_location' using errcode = '22023';
  end if;
  if coalesce(p_published, false) and not public.property_area_eligible(p_property_id) then
    raise exception 'area_not_eligible' using errcode = '22023';
  end if;

  v_out := public.property_area_clean_pois(v_lat, v_lng, p_pois);

  if coalesce(p_published, false) and jsonb_array_length(v_out) = 0 then
    raise exception 'area_empty' using errcode = '22023';
  end if;

  -- שמירה של סוכן/ת מוציאה את הרשימה מהמסלול האוטומטי (auto = false), ומאותו רגע
  -- property_area_auto_due אינה מחזירה את הנכס: גם "הסרה מדף הנכס" נשארת הסרה.
  insert into public.property_area (property_id, pois, published, updated_at, updated_by, auto)
  values (p_property_id, v_out, coalesce(p_published, false), now(), auth.uid(), false)
  on conflict (property_id) do update
     set pois = excluded.pois, published = excluded.published,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by, auto = false;

  return public.property_area_get(p_property_id);
end;
$$;

revoke all on function public.property_area_save(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.property_area_save(uuid, jsonb, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. הקריאה של הדף. כמו ב-20280309090000, עם המפתח auto בסוף.
-- ---------------------------------------------------------------------------
create or replace function public.property_area_get(p_property_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_edit boolean;
  v_ok   boolean;
  v_area public.property_area;
  v_p    record;
  v_show boolean;
begin
  -- דף הנכס קורא לפונקציה בכל צפייה, ולרוב אין תצוגה מפורסמת: הבדיקה הזולה קודם
  select * into v_area from public.property_area where property_id = p_property_id;
  v_show := coalesce(v_area.published, false)
            and jsonb_array_length(coalesce(v_area.pois, '[]'::jsonb)) > 0;
  v_edit := (auth.uid() is not null) and public.property_area_can_edit(p_property_id);
  if not v_edit and not v_show then
    return null;
  end if;
  v_ok := public.property_area_eligible(p_property_id);
  if not v_edit and not v_ok then
    return null;
  end if;
  select p.lat, p.lng, p.city, p.street, p.house_number, p.total_floors into v_p from public.properties p where p.id = p_property_id;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'lat', v_p.lat, 'lng', v_p.lng, 'city', v_p.city,
    -- התווית על הבניין: רחוב ומספר, כמו בכותרת דף הנכס (docs/property-address-privacy.md)
    'label', nullif(btrim(concat_ws(' ', v_p.street, v_p.house_number)), ''),
    'floors', v_p.total_floors,
    'pois', coalesce(v_area.pois, '[]'::jsonb),
    'published', coalesce(v_area.published, false),
    'can_edit', v_edit,
    'eligible', v_ok,
    -- הרשימה נבחרה אוטומטית ועוד לא נערכה: העורך אומר זאת לסוכן/ת
    'auto', coalesce(v_area.auto, false));
end;
$$;

revoke all on function public.property_area_get(uuid) from public, anon, authenticated;
grant execute on function public.property_area_get(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. התור: נכסים פעילים וזכאים שאין להם רשימה, או שהרשימה האוטומטית שלהם
--    התיישנה (הנכס זז ביותר מ-50 מ', או שלא נמצא דבר לפני 30 יום ומעלה).
--    הזכאות נבדקת אחרונה: היא הבדיקה היקרה, ורוב הנכסים נופלים לפניה.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 5. השמירה האוטומטית. מחזירה 'published', 'saved' (נשמר בלי פרסום: רשימה
--    ריקה) או 'skipped'. מדלגת כשסוכן/ת כבר שמר/ה רשימה משלו/ה, כשהנכס זז
--    מאז החישוב (הריצה הבאה תחשב מהמיקום החדש), וכשהנכס כבר אינו זכאי.
-- ---------------------------------------------------------------------------
create or replace function public.property_area_auto_save(
  p_property_id uuid, p_pois jsonb, p_lat double precision, p_lng double precision)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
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
  insert into public.property_area (property_id, pois, published, updated_at, updated_by, auto, auto_at, auto_lat, auto_lng, auto_tried_at)
  values (p_property_id, v_out, v_pub, now(), null, true, now(), v_lat, v_lng, null)
  on conflict (property_id) do update
     set pois = excluded.pois, published = excluded.published, updated_at = excluded.updated_at,
         updated_by = null, auto = true, auto_at = excluded.auto_at,
         auto_lat = excluded.auto_lat, auto_lng = excluded.auto_lng, auto_tried_at = null
   where public.property_area.auto;
  -- סוכן/ת ששמר/ה בדיוק עכשיו: התנאי של העדכון לא התקיים ולא נכתב דבר
  if not found then
    return 'skipped';
  end if;
  return case when v_pub then 'published' else 'saved' end;
end;
$$;

revoke all on function public.property_area_auto_save(uuid, jsonb, double precision, double precision) from public, anon, authenticated;
grant execute on function public.property_area_auto_save(uuid, jsonb, double precision, double precision) to service_role;

-- ---------------------------------------------------------------------------
-- 5א. ניסיון שנכשל. לנכס בלי שורה נוצרת שורה אוטומטית ריקה ולא מפורסמת
--     (auto_lat ריק, ולכן היא עדיין בתור), ולשורה אוטומטית קיימת מתעדכן
--     הזמן: הרשימה שכבר מוצגת נשארת, אלא אם הנכס זז. רשימה של סוכן/ת אינה נגעת.
-- ---------------------------------------------------------------------------
create or replace function public.property_area_auto_failed(p_property_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.property_area (property_id, pois, published, updated_at, updated_by, auto, auto_tried_at)
  select p.id, '[]'::jsonb, false, now(), null, true, now() from public.properties p where p.id = p_property_id
  on conflict (property_id) do update
     set auto_tried_at = now(),
         -- נכס שזז והחישוב החדש נכשל: הרשימה נמדדה מהמיקום הישן, ולכן היא יורדת מהדף
         -- עד שחישוב מצליח. נכס שלא זז שומר את מה שמוצג.
         published = public.property_area.published and coalesce((
           select public.geo_distance_meters(public.property_area.auto_lat, public.property_area.auto_lng,
                                             p.lat::double precision, p.lng::double precision) <= 50
             from public.properties p where p.id = public.property_area.property_id), false)
   where public.property_area.auto;
$$;

revoke all on function public.property_area_auto_failed(uuid) from public, anon, authenticated;
grant execute on function public.property_area_auto_failed(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 6. כל עשר דקות, ורק כשיש נכס בתור (אחרת 144 קריאות ריקות ביום). 60 נכסים
--    בריצה: המילוי הראשון של כ-230 נכסים מסתיים בתוך שעה.
-- ---------------------------------------------------------------------------
do $$
declare
  v_url text := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/property-area-auto';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - יש לתזמן את property-area-auto בדרך אחרת';
    return;
  end if;
  perform cron.unschedule('property-area-auto')
    where exists (select 1 from cron.job where jobname = 'property-area-auto');
  perform cron.schedule('property-area-auto', '3-59/10 * * * *', format($cron$
    select net.http_post(
      url := %L,
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      timeout_milliseconds := 150000
    )
    where exists (select 1 from public.property_area_auto_due(1));
  $cron$, v_url));
end;
$$;

select public.crm_update_propose(
  'area-3d-auto',
  'הסביבה בתלת-ממד מופיעה מעצמה בדף הנכס',
  E'מעכשיו אין צורך להגדיר דבר: לכל נכס עם כתובת מדויקת המערכת בוחרת עד עשר נקודות עניין במרחק הליכה (גני ילדים ובתי ספר, פארקים, קניות, בריאות ועוד), וההדמיה התלת-ממדית מוצגת בדף הנכס במקום המפה. הגולש/ת עובר/ת למפה הרגילה בכפתור אחד.\n\n• רוצים לשנות? בכרטיס הנכס, "סביבה בתלת-ממד": מסמנים, מוסיפים נקודה משלכם (למשל בית הכנסת הקרוב) או מסירים את ההדמיה מהדף\n• רשימה שערכתם נשארת שלכם, והמערכת לא משנה אותה\n• זמין במסלולים PROFESSIONAL ו-Elite, כמו המפה בדף הנכס',
  'all',
  'accProperties');
