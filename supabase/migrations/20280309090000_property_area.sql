-- ============================================================================
-- הסביבה בתלת-ממד: נקודות העניין סביב נכס (docs/area-3d.md)
--
-- הדף /area3d מצייר את השכונה מ-OpenStreetMap (בדפדפן, מאריחי OpenFreeMap),
-- מדגיש את הבניין, ומותח חיצים לנקודות עניין שהסוכן/ת אישר/ה: גן ילדים, בית
-- ספר, תחנת רכבת, פארק. ההצעות מגיעות מהדפדפן (OSM ומאגר מוסדות החינוך של
-- משרד החינוך ב-data.gov.il), ומה שנשמר כאן הוא הרשימה שאושרה בלבד.
--
-- למה טבלה בלי הרשאה ישירה: הכתיבה עוברת בדיקה (קטגוריה מרשימה סגורה, שם
-- קצר, נקודה במרחק סביר מהנכס) ב-property_area_save, והקריאה הציבורית רק
-- לנכס שכבר מוצגת לו מפה (property_map_enabled), כי ההדמיה מסמנת את הבניין.
-- ============================================================================

create table if not exists public.property_area (
  property_id uuid primary key references public.properties(id) on delete cascade,
  pois        jsonb not null default '[]'::jsonb,
  published   boolean not null default false,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

alter table public.property_area enable row level security;
revoke all on public.property_area from anon, authenticated;
grant all on public.property_area to service_role;

comment on table public.property_area is
  'נקודות העניין שאושרו להדמיית הסביבה בתלת-ממד (/area3d). נכתבת רק דרך property_area_save. docs/area-3d.md';

-- מי עורך/ת: הסוכן/ת של הנכס, מנהל/ת המשרד שלו, או מנהל/ת הפלטפורמה.
-- אותו כלל כמו עריכת נכס ב-CRM (20271213090000_manager_updates_agency_properties).
create or replace function public.property_area_can_edit(p_property_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_is_platform_admin(), false)
      or exists (
        select 1 from public.properties p
         where p.id = p_property_id
           and (p.agent_id = public.current_agent_id()
                or (p.agency_id = public.current_agency_id()
                    and public.current_member_role() = 'manager')));
$$;

revoke all on function public.property_area_can_edit(uuid) from public, anon, authenticated;
grant execute on function public.property_area_can_edit(uuid) to authenticated, service_role;

-- הנכס זכאי להדמיה: זכאי למפה, ובמיקום מדויק (ההדמיה מדגישה בניין אחד,
-- ומיקום משוער היה מדגיש בניין אחר).
create or replace function public.property_area_eligible(p_property_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.property_map_enabled(p_property_id)
     and exists (select 1 from public.properties p
                  where p.id = p_property_id
                    and coalesce(p.location_precision, 'exact') = 'exact');
$$;

revoke all on function public.property_area_eligible(uuid) from public, anon, authenticated;
grant execute on function public.property_area_eligible(uuid) to anon, authenticated, service_role;

-- הקריאה של הדף. גולש/ת: רק נכס זכאי עם רשימה שפורסמה, אחרת null.
-- עורך/ת: תמיד (גם טיוטה), עם can_edit ו-eligible כדי שהעורך יאמר למה אי אפשר לפרסם.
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
    'eligible', v_ok);
end;
$$;

revoke all on function public.property_area_get(uuid) from public, anon, authenticated;
grant execute on function public.property_area_get(uuid) to anon, authenticated, service_role;

-- השמירה. הרשימה נבנית מחדש מהשדות המותרים בלבד, וכל פריט נבדק:
-- קטגוריה מהרשימה הסגורה (אותה רשימה כמו CATS ב-assets/area3d.js), שם עד 40
-- תווים בלי תגיות, ונקודה עד 2.5 ק"מ מהנכס. עד 10 נקודות.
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
  v_it  jsonb;
  v_k   text;
  v_n   text;
  v_src text;
  v_plat double precision;
  v_plng double precision;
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

  if coalesce(p_published, false) and jsonb_array_length(v_out) = 0 then
    raise exception 'area_empty' using errcode = '22023';
  end if;

  insert into public.property_area (property_id, pois, published, updated_at, updated_by)
  values (p_property_id, v_out, coalesce(p_published, false), now(), auth.uid())
  on conflict (property_id) do update
     set pois = excluded.pois, published = excluded.published,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  return public.property_area_get(p_property_id);
end;
$$;

revoke all on function public.property_area_save(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.property_area_save(uuid, jsonb, boolean) to authenticated, service_role;

select public.crm_update_propose(
  'area-3d',
  'הסביבה בתלת-ממד בדף הנכס',
  'בדף הנכס אפשר עכשיו להציג הדמיה תלת-ממדית של השכונה: הבניין מודגש, וחיצים יוצאים ממנו לגני ילדים, בתי ספר, תחנת רכבת ופארקים, עם דקות הליכה. המערכת מציעה נקודות מהמפה וממאגר משרד החינוך, ואתם בוחרים מה מוצג ומוסיפים נקודות משלכם (למשל בית הכנסת הקרוב). בכרטיס הנכס: הכפתור "סביבה בתלת-ממד" בשורת הכלים.',
  'all',
  'accProperties');
