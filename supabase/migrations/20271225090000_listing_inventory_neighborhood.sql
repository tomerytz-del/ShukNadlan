-- ============================================================================
-- שכונה במלאי יד2 / מדלן / פייסבוק: עמודה מפוענחת, וההיצע בדוחות יורד לשכונה
--
-- הבעיה: listing_inventory.neighborhood הוא טקסט חופשי מהמודעה ("שכונת גבעת המורה",
-- "דרום עפולה"), ואין עליו שום סינון. מי שביקש "מודעות יד2 בגבעת המורה" קיבל את כל
-- העיר, ודוח ה-CMA והיצע הלוחות בכרטיס הנכס נספרו תמיד ברמת עיר.
--
-- מה נכנס:
--   1. listing_inventory.neighborhood_id: השכונה המפוענחת. נגזרת ב-neighborhood_ids_for
--      (שם, כינויים, ושכונה משותפת נשארת null), ובפוסט פייסבוק גם מהליד שממנו הוא בא
--      (scraped_leads.neighborhood_id). טריגר ממלא בכל כתיבה, ומילוי חד-פעמי למה שכבר שם.
--      טקסט שלא מתפענח (אזורים כמו "דרום עפולה") נשאר בטקסט: הבוט מחפש גם בו.
--   2. _listing_supply_pool(..., p_hood): כשהנכס יושב בשכונה ויש בה מספיק מודעות
--      (listing_supply_min_sample, 8), ההיצע נספר בשכונה בלבד. אחרת - העיר כמו קודם,
--      והתוצאה אומרת scope = 'city' ו-hood_sample (כמה היו בשכונה), כדי שהתצוגה לא תציג
--      מספר עיר כאילו הוא של השכונה.
--   3. listing_supply_stats, properties_board_supply ו-cma_report_finish מעבירים את
--      שכונת הנכס, ומחזירים scope / neighborhood / hood_sample.
--
-- מה לא משתנה: סף המדגם, ההשתקה, המחירים המבוקשים כאובייקט נפרד מ-stats, וירידות המחיר.
-- קריאה בלבד מהמלאי; אין טלפון, אין שם, אין פנייה לבעלים.
-- אידמפוטנטית.
-- ============================================================================

alter table public.listing_inventory
  add column if not exists neighborhood_id uuid references public.neighborhoods(id) on delete set null;

create index if not exists listing_inventory_neighborhood_id_idx
  on public.listing_inventory (neighborhood_id);

comment on column public.listing_inventory.neighborhood_id is
  'השכונה המפוענחת של המודעה (neighborhood_ids_for, ובפייסבוק גם הליד). null = לא פוענחה, והטקסט ב-neighborhood נשאר.';

-- שכונה אחת בלבד: שם משותף לכמה שכונות (null) אינו שיוך.
create or replace function public.listing_inventory_hood_id(p_city text, p_hood text, p_lead uuid)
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
    (select s.neighborhood_id from public.scraped_leads s where s.id = p_lead));
$$;

revoke all on function public.listing_inventory_hood_id(text, text, uuid) from public, anon, authenticated;
grant execute on function public.listing_inventory_hood_id(text, text, uuid) to service_role;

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
     or new.scraped_lead_id is distinct from old.scraped_lead_id then
    new.neighborhood_id := public.listing_inventory_hood_id(new.city, new.neighborhood, new.scraped_lead_id);
  end if;
  return new;
end $$;

revoke all on function public.listing_inventory_set_hood() from public, anon, authenticated;

drop trigger if exists listing_inventory_set_hood on public.listing_inventory;
create trigger listing_inventory_set_hood
  before insert or update on public.listing_inventory
  for each row execute function public.listing_inventory_set_hood();

-- מילוי חד-פעמי. הטריגר רץ על כל שורה שנוגעים בה, ולכן מספיק לגעת בעמודה.
update public.listing_inventory
   set neighborhood_id = public.listing_inventory_hood_id(city, neighborhood, scraped_lead_id)
 where neighborhood_id is null
   and (neighborhood is not null or scraped_lead_id is not null);

-- ---------------------------------------------------------------------------
-- הבריכה: אותה שאילתה, עם שכונה אופציונלית. הגרסה הישנה (4 ארגומנטים) יורדת,
-- וקריאה בארבעה ארגומנטים מגיעה לחדשה דרך ברירת המחדל.
-- ---------------------------------------------------------------------------
drop function if exists public._listing_supply_pool(text, text, text, numeric);

create or replace function public._listing_supply_pool(
  p_city  text,
  p_deal  text,
  p_kind  text,
  p_rooms numeric,
  p_hood  uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_city     text := nullif(btrim(p_city), '');
  v_city_id  uuid;
  v_lo       numeric;
  v_hi       numeric;
  v_has_dup  boolean;
  v_stale    int := 4;
  v_min      int := 8;
  v_boards   jsonb;
  v_as_of    timestamptz;
  v_items    jsonb;
  v_sql      text;
  v_scope    text := null;
  v_hood_n   int := null;
  v_hood_nm  text := null;
begin
  if v_city is null or p_deal is null or p_deal not in ('sale', 'rent') or p_kind is null then
    return null;
  end if;
  -- בלי חדרים אין "דומה": דירת 2 ודירת 6 אינן אותו שוק. מגרש נספר בלי חדרים.
  if p_kind <> 'land' and (p_rooms is null or p_rooms <= 0) then
    return null;
  end if;

  if p_deal = 'sale' then v_lo := 100000; v_hi := 50000000;
  else v_lo := 500; v_hi := 50000; end if;

  v_city_id := public.city_id_for_name(v_city);

  -- האם המלאי מכסה את העיר בכלל, ומתי נראתה בה מודעה לאחרונה. עיר שאינה
  -- נסרקת אינה "0 מודעות בלוחות", וצילום שהפסיק להגיע אינו "כרגע".
  select coalesce(jsonb_agg(distinct i.source), '[]'::jsonb), max(i.last_seen_at)
    into v_boards, v_as_of
    from public.listing_inventory i
   where i.removed_at is null
     and i.source in ('yad2', 'madlan')
     and i.deal_type = p_deal
     and ((v_city_id is not null and i.city_id = v_city_id) or btrim(i.city) = v_city);
  if v_as_of is null then
    return null;
  end if;
  begin
    v_stale := coalesce((select value::int from public.app_config
                          where key = 'listing_supply_stale_days'), 4);
  exception when others then
    v_stale := 4;
  end;
  if v_stale < 1 then v_stale := 4; end if;
  if v_as_of < pg_catalog.now() - make_interval(days => v_stale) then
    return null;
  end if;

  -- is_duplicate מגיע עם #1330. כל עוד העמודה אינה קיימת - אין מה לסנן.
  v_has_dup := exists (
    select 1 from pg_catalog.pg_attribute a
     where a.attrelid = 'public.listing_inventory'::regclass
       and a.attname = 'is_duplicate' and not a.attisdropped);

  v_sql := '
    select coalesce(jsonb_agg(jsonb_build_object(
             ''id'', i.id, ''source'', i.source, ''price'', i.price)), ''[]''::jsonb)
      from public.listing_inventory i
     where i.removed_at is null
       and i.source in (''yad2'', ''madlan'')
       and i.deal_type = $1
       and i.price between $2 and $3
       and i.price <> ''NaN''::numeric
       and (($4::uuid is not null and i.city_id = $4) or btrim(i.city) = $5)
       and public.board_listing_kind(i.property_type) = $6
       and ($6 = ''land'' or (i.rooms is not null and abs(i.rooms - $7) <= 0.5))'
    || case when v_has_dup then ' and not public.board_dup_hidden(i.is_duplicate, i.id, i.first_seen_at, i.duplicate_match)' else '' end;

  -- שכונה: רק כשיש בה מספיק מודעות. מדגם קטן של שכונה אינו שוק, והעיר נשארת הבסיס.
  if p_hood is not null then
    begin
      v_min := coalesce((select value::int from public.app_config
                          where key = 'listing_supply_min_sample'), 8);
    exception when others then
      v_min := 8;
    end;
    if v_min < 3 then v_min := 8; end if;
    select n.name into v_hood_nm from public.neighborhoods n where n.id = p_hood;
    execute v_sql || ' and i.neighborhood_id = $8'
      into v_items
      using p_deal, v_lo, v_hi, v_city_id, v_city, p_kind, p_rooms, p_hood;
    v_hood_n := jsonb_array_length(v_items);
    if v_hood_n >= v_min then
      v_scope := 'neighborhood';
    else
      v_scope := 'city';
      v_items := null;
    end if;
  end if;

  if v_items is null then
    execute v_sql
      into v_items
      using p_deal, v_lo, v_hi, v_city_id, v_city, p_kind, p_rooms;
  end if;

  return jsonb_build_object(
    'city', v_city, 'deal_type', p_deal, 'kind', p_kind,
    'rooms', case when p_kind <> 'land' then p_rooms end,
    'boards', v_boards, 'as_of', v_as_of,
    'price_lo', v_lo, 'price_hi', v_hi,
    'scope', v_scope, 'neighborhood', v_hood_nm, 'hood_sample', v_hood_n,
    'items', v_items);
end $$;

revoke all on function public._listing_supply_pool(text, text, text, numeric, uuid) from public, anon, authenticated;
grant execute on function public._listing_supply_pool(text, text, text, numeric, uuid) to service_role;

-- מה שהבריכה אומרת על ההיקף, לצירוף לתוצאה. בלי שכונה - אובייקט ריק.
create or replace function public._listing_supply_scope(p_pool jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_pool is null or p_pool->>'scope' is null then '{}'::jsonb
    else jsonb_strip_nulls(jsonb_build_object(
           'scope', p_pool->'scope',
           'neighborhood', p_pool->'neighborhood',
           'hood_sample', p_pool->'hood_sample'))
  end
$$;

revoke all on function public._listing_supply_scope(jsonb) from public, anon, authenticated;
grant execute on function public._listing_supply_scope(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- listing_supply_stats: ארגומנט שישי (שכונה), עם ברירת מחדל. קריאה בחמישה ארגומנטים
-- נשארת עיר בלבד.
-- ---------------------------------------------------------------------------
drop function if exists public.listing_supply_stats(text, text, text, numeric, numeric);

create or replace function public.listing_supply_stats(
  p_city  text,
  p_deal  text,
  p_type  text,
  p_rooms numeric,
  p_price numeric,
  p_hood  uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_pool  jsonb;
  v_place jsonb;
begin
  v_pool  := public._listing_supply_pool(p_city, p_deal, public.board_listing_kind(p_type), p_rooms, p_hood);
  v_place := public._listing_supply_place(v_pool, public._listing_supply_base(v_pool), p_price);
  if v_place is null then
    return null;
  end if;
  return v_place || public._listing_supply_scope(v_pool);
end $function$;

revoke all on function public.listing_supply_stats(text, text, text, numeric, numeric, uuid) from public, anon, authenticated;
grant execute on function public.listing_supply_stats(text, text, text, numeric, numeric, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- properties_board_supply: אותו חישוב לכל נכס פעיל, עם השכונה של הנכס. הבריכה
-- מחושבת פעם אחת לכל (עיר, עסקה, סוג, חדרים, שכונה).
-- ---------------------------------------------------------------------------
create or replace function public.properties_board_supply(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_agent  uuid := public.current_agent_id();
  v_agency uuid := public.current_agency_id();
  v_mgr    boolean := coalesce(public.current_member_role() = 'manager', false);
  v_out    jsonb := '{}'::jsonb;
  v_key    text := null;
  v_pool   jsonb;
  v_base   jsonb;
  v_one    jsonb;
  r        record;
begin
  if v_agent is null or p_ids is null or coalesce(cardinality(p_ids), 0) = 0 then
    return v_out;
  end if;
  -- ממוין לפי (עיר, עסקה, סוג, חדרים, שכונה): הבריכה והרבעונים מחושבים פעם אחת
  -- לכל צירוף, ורק האחוזון לכל נכס. 300 דירות 4 חדרים בעפולה הן מעבר אחד
  -- על המלאי, לא 300.
  for r in
    select p.id, p.city, p.deal_type, p.rooms, p.neighborhood_id,
           -- נכס שמחירו למ"ר: המחיר הכולל, אם יש. אחרת אין אחוזון.
           case when p.price_unit = 'sqm' then p.price_total else p.price end as price,
           public.board_listing_kind(p.property_type) as kind
      from public.properties p
     where p.id = any (p_ids[1:500])
       and p.status = 'active'
       and coalesce(p.agent_id = v_agent
                    or (v_mgr and v_agency is not null and p.agency_id = v_agency), false)
     order by p.city, p.deal_type, 7, p.rooms, p.neighborhood_id
  loop
    begin
      if v_key is distinct from concat_ws('|', r.city, r.deal_type, r.kind, r.rooms::text, r.neighborhood_id::text) then
        v_key  := concat_ws('|', r.city, r.deal_type, r.kind, r.rooms::text, r.neighborhood_id::text);
        v_pool := public._listing_supply_pool(r.city, r.deal_type, r.kind, r.rooms, r.neighborhood_id);
        v_base := public._listing_supply_base(v_pool);
      end if;
      v_one := public._listing_supply_place(v_pool, v_base, r.price);
      if v_one is not null then
        v_one := v_one || public._listing_supply_scope(v_pool);
      end if;
    exception when others then
      v_key := null;
      v_one := null;
    end;
    if v_one is not null then
      v_out := v_out || jsonb_build_object(r.id::text, v_one);
    end if;
  end loop;
  return v_out;
end $function$;

revoke all on function public.properties_board_supply(uuid[]) from public, anon, authenticated;
grant execute on function public.properties_board_supply(uuid[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- cma_report_finish: העתק מלא מהפרודקשן (md5(prosrc) 9a8fb74941591a4266349c40a6ec8364),
-- עם שינוי אחד: קריאת board_supply מעבירה את שכונת הנכס (data_coverage.neighborhood_id).
-- ---------------------------------------------------------------------------
create or replace function public.cma_report_finish(p_r jsonb, p_gush text, p_helka text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_r        jsonb;
  v_as_of    timestamptz;
  v_loaded   boolean;
  v_min      integer;
  v_listed   integer;
  v_subject  jsonb := null;
  v_counts   jsonb;
  v_split    jsonb := null;
  v_p_n      integer;
  v_s_n      integer;
  v_size     numeric;
  v_range    jsonb := null;
  v_of       integer;
  -- הבניין של הנכס. נכס במערכת - מהמידע התכנוני; כתובת - מעסקאות שנרשמו בה
  v_gush     text := nullif(btrim(p_gush), '');
  v_helka    text := nullif(btrim(p_helka), '');
  v_psm      numeric;  -- המחיר המבוקש למ"ר של הנכס
begin
  v_r := p_r;

  select coalesce(max(value) filter (where key = 'cma_min_comparables'), 5),
         coalesce(max(value) filter (where key = 'cma_comparables_listed'), 8)
    into v_min, v_listed
    from public.pricing_config;

  -- ---- שכבת הבעלות (20270115091000, ללא שינוי) ----
  select l.source_modified into v_as_of
    from public.land_ownership_loads l
   where l.status = 'done'
   order by l.finished_at desc
   limit 1;
  -- ‏found ולא `v_as_of is null`: טעינה מ-source_url ידני מצליחה בלי תאריך.
  v_loaded := found;

  if v_loaded then
    select jsonb_build_object('ownership', o.ownership, 'mixed_units', o.mixed_units)
      into v_subject
      from public.land_ownership o
     where o.gush  = public.land_parcel_num(v_gush)
       and o.helka = public.land_parcel_num(v_helka);

    v_r := jsonb_set(v_r, '{comparables}',              public.cma_annotate_ownership(v_r->'comparables'));
    v_r := jsonb_set(v_r, '{neighborhood_comparables}', public.cma_annotate_ownership(v_r->'neighborhood_comparables'));
    v_r := jsonb_set(v_r, '{city_comparables}',         public.cma_annotate_ownership(v_r->'city_comparables'));

    -- על מה הממוצע נשען, לפי בעלות. רק עסקאות שנספרות ב-stats (‏in_stats),
    -- וכולן - **לפני** החיתוך למטה.
    select jsonb_build_object(
             'in_stats',  count(*),
             'private',   count(*) filter (where x->>'ownership' = 'P'),
             'state',     count(*) filter (where x->>'ownership' = 'S'),
             'local',     count(*) filter (where x->>'ownership' = 'L'),
             'other',     count(*) filter (where x->>'ownership' in ('M', 'O')),
             'unknown',   count(*) filter (where x->>'ownership' is null)),
           count(*) filter (where x->>'ownership' = 'P' and x->>'price_per_sqm' is not null),
           count(*) filter (where x->>'ownership' = 'S' and x->>'price_per_sqm' is not null)
      into v_counts, v_p_n, v_s_n
      from jsonb_array_elements(v_r->'comparables') x
     where (x->>'in_stats')::boolean;

    if v_p_n >= v_min and v_s_n >= v_min then
      select jsonb_build_object(
               'private_median_price_per_sqm', round(percentile_cont(0.5) within group (
                   order by (x->>'price_per_sqm')::numeric) filter (where x->>'ownership' = 'P')::numeric),
               'state_median_price_per_sqm',   round(percentile_cont(0.5) within group (
                   order by (x->>'price_per_sqm')::numeric) filter (where x->>'ownership' = 'S')::numeric),
               'private_sample', v_p_n,
               'state_sample',   v_s_n)
        into v_split
        from jsonb_array_elements(v_r->'comparables') x
       where (x->>'in_stats')::boolean
         and x->>'price_per_sqm' is not null;
    end if;
  end if;

  -- ---- 1. טווח השוק למ"ר ----
  --
  -- רק מעל הסף, כמו כל מספר אחר בדוח: רבעונים משלוש עסקאות הם רעש
  -- שנראה כמו טווח.
  if (v_r->'data_coverage'->>'has_statistics')::boolean then
    select case when count(*) >= v_min then jsonb_build_object(
             'p25_price_per_sqm',    round(percentile_cont(0.25) within group (order by (x->>'price_per_sqm')::numeric)::numeric),
             'median_price_per_sqm', round(percentile_cont(0.5)  within group (order by (x->>'price_per_sqm')::numeric)::numeric),
             'p75_price_per_sqm',    round(percentile_cont(0.75) within group (order by (x->>'price_per_sqm')::numeric)::numeric),
             'min_price_per_sqm',    min((x->>'price_per_sqm')::numeric),
             'max_price_per_sqm',    max((x->>'price_per_sqm')::numeric)) end
      into v_range
      from jsonb_array_elements(v_r->'comparables') x
     where (x->>'in_stats')::boolean
       and x->>'price_per_sqm' is not null;

    -- והאחוזון של הנכס בתוך הטווח: כמה מהעסקאות זולות ממנו למ"ר (שוויון
    -- נספר בחצי). זה המספר שהשעון בתצוגה מראה - "יקר מ-72% מהעסקאות
    -- הדומות" - ובאותו סף כמו הרבעונים.
    v_psm := nullif((v_r->'subject'->>'price_per_sqm')::numeric, 0);
    if v_range is not null and v_psm is not null then
      select v_range || jsonb_build_object('subject_percentile', round(100.0 *
               (count(*) filter (where (x->>'price_per_sqm')::numeric < v_psm)
                + 0.5 * count(*) filter (where (x->>'price_per_sqm')::numeric = v_psm))
               / count(*)))
        into v_range
        from jsonb_array_elements(v_r->'comparables') x
       where (x->>'in_stats')::boolean
         and x->>'price_per_sqm' is not null;
    end if;

    if v_range is not null then
      v_r := jsonb_set(v_r, '{stats}', (v_r->'stats') || v_range);
    end if;
  end if;

  -- ---- 2. העסקאות להצגה: הדומות ביותר, לא כולן ----
  --
  -- **ואותו בניין קודם.** אין במאגר שנת בנייה (0 מתוך 23 אלף), ולכן עסקה
  -- באותו גוש+חלקה היא הקירוב הטוב ביותר לגיל ולרמת הבנייה של הנכס: אותו
  -- בניין, אותו גיל, אותו מפרט. היא מסומנת `same_building` ומקבלת עדיפות
  -- שקולה ל-40% פער בשטח או ל-800 מ׳ - כלומר עסקה בבניין גוברת כמעט תמיד.
  v_size := nullif((v_r->'subject'->>'size_sqm')::numeric, 0);
  v_of   := jsonb_array_length(coalesce(v_r->'comparables', '[]'::jsonb));

  v_r := jsonb_set(v_r, '{comparables}', coalesce((
    select jsonb_agg(z.x || jsonb_build_object('similarity_rank', z.rn, 'same_building', z.same_building)
                     order by z.rn)
      from (
        select t.x, b.same_building,
               coalesce((t.x->>'in_stats')::boolean, false) as in_stats,
               bool_or(coalesce((t.x->>'in_stats')::boolean, false)) over () as any_in_stats,
               row_number() over (
                 order by
                   -- מה שנספר בממוצע קודם: הטבלה מראה על מה המספר נשען
                   case when coalesce((t.x->>'in_stats')::boolean, false) then 0 else 1 end,
                   -- שטח לא ידוע (של הנכס או של העסקה) = פער בינוני, לא אפס:
                   -- עסקה בלי שטח אינה "זהה בגודל"
                   coalesce(abs((t.x->>'size_sqm')::numeric - v_size) / v_size, 0.35)
                   + 0.5 * coalesce((t.x->>'distance_meters')::numeric, 1000) / 1000.0
                   + 0.4 * coalesce((current_date - (t.x->>'sold_at')::date), 365) / 365.0
                   - case when b.same_building then 0.4 else 0 end,
                   t.ord) as rn
          from jsonb_array_elements(coalesce(v_r->'comparables', '[]'::jsonb))
               with ordinality t(x, ord)
          cross join lateral (
            -- גוש וחלקה כמספרים (land_parcel_num), כמו בשכבת הבעלות:
            -- "016720" במאגר ו-"16720" במידע התכנוני הם אותה חלקה.
            select coalesce(v_gush is not null and exists (
                     select 1 from public.market_deals_official d
                      where d.id = nullif(t.x->>'id', '')::uuid
                        and public.land_parcel_num(d.gush)  = public.land_parcel_num(v_gush)
                        and public.land_parcel_num(d.helka) = public.land_parcel_num(v_helka)), false)
                   as same_building
          ) b
      ) z
     -- כשיש עסקאות שנספרות - רק הן. השלמה בעסקאות מסוג אחר הייתה ממלאת
     -- את הטבלה בשורות "סוג אחר" שהממוצע אינו נשען עליהן.
     where z.rn <= v_listed
       and (z.in_stats or not z.any_in_stats)), '[]'::jsonb));

  v_r := jsonb_set(v_r, '{data_coverage}', (v_r->'data_coverage') || jsonb_build_object(
    'comparables_listed',    jsonb_array_length(v_r->'comparables'),
    'comparables_listed_of', v_of));

  -- ---- 3. ההיצע בלוחות (יד2 / מדלן) ----
  --
  -- מחירים **מבוקשים** של מודעות ציבוריות באותה עיר (ובאותה שכונה, כשיש בה מספיק
  -- מודעות: scope = 'neighborhood'), ולכן אובייקט נפרד שאינו
  -- נוגע ב-stats, כמו market_stats. ההשתקה מתחת לסף נעשית בתוך
  -- listing_supply_stats, לא כאן ולא בתצוגה. כשל שם אינו מפיל את הדוח.
  begin
    v_r := v_r || jsonb_build_object('board_supply', public.listing_supply_stats(
      v_r->'subject'->>'city',
      v_r->'subject'->>'deal_type',
      v_r->'subject'->>'property_type',
      nullif(v_r->'subject'->>'rooms', '')::numeric,
      nullif(v_r->'subject'->>'price', '')::numeric,
      nullif(v_r->'data_coverage'->>'neighborhood_id', '')::uuid));
  exception when others then
    v_r := v_r || jsonb_build_object('board_supply', null);
  end;

  if not v_loaded then
    -- עוד לא נטען כלום: ownership: null אומר לתצוגה לשתוק.
    return public.cma_attach_building_developer(v_r || jsonb_build_object('ownership', null));
  end if;

  return public.cma_attach_building_developer(v_r || jsonb_build_object('ownership', jsonb_build_object(
    'as_of',        v_as_of,
    'subject',      v_subject,
    'counts',       v_counts,
    'split',        v_split,
    'min_required', v_min
  )));
end;
$function$;

revoke all on function public.cma_report_finish(jsonb, text, text) from public, anon, authenticated;
grant execute on function public.cma_report_finish(jsonb, text, text) to service_role;
