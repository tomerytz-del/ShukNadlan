-- ============================================================================
-- listing_inventory_sync: ההשלמה אחרי זריעה נשפטת מול המנה המלאה (16.12.2026).
--
-- listing-inventory-intake מפצלת מנה גדולה לחלקים של 100 (statement_timeout של
-- 8 שניות). ההשלמה (v_catchup) נשפטה מול גודל הקריאה, ולכן אחרי זריעה סגורה
-- של 157 מנה של 1,357 - השלמה שקטה כשנשלחה בקריאה אחת - הייתה פותחת ליד לכל
-- מודעה שלא נראתה כשהיא מפוצלת. p_batch_total נושא את גודל המנה המלאה, וכל
-- חלק נשפט לפיו. ריק (ברירת המחדל) = ההתנהגות הקודמת בדיוק.
--
-- החתימה משתנה (פרמטר חמישי), ולכן הגרסה בת ארבעת הפרמטרים נמחקת: שתי
-- גרסאות עם ברירות מחדל הן קריאה דו-משמעית ב-PostgREST. הקליטה נפרסת רק
-- אחרי שהמיגרציות של אותו קומיט עברו (supabase_functions.yml).
-- הגוף הוא של 20280321090000 עם השינוי הזה בלבד. אידמפוטנטית.
-- ============================================================================

drop function if exists public.listing_inventory_sync(text, text, jsonb, boolean);

create or replace function public.listing_inventory_sync(p_source text, p_city text, p_items jsonb, p_partial boolean default false,
                                                      p_batch_total int default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_city     text := nullif(btrim(p_city), '');
  v_city_id  uuid;
  v_ratio    numeric := 0.5;
  v_active   int := 0;
  v_n        int := 0;
  v_total    int := 0;
  v_total_skip boolean := false;
  v_added    int := 0;
  v_updated  int := 0;
  v_removed  int := 0;
  v_protect_from timestamptz;
  v_protected int := 0;
  v_new      int := 0;
  v_skip     boolean := false;
  v_seeded_before boolean := false;
  v_is_seed  boolean := false;
  v_catchup  boolean := false;
  v_catchup_days int := 2;
  v_catchup_ratio numeric := 2;
  v_seed_count int := 0;
  v_seeded_at timestamptz;
  v_seed_open boolean := false;
  v_note     text := 'ok';
  v_fp       text;
  v_item     jsonb;
  v_street   text;
  v_url      text;
  v_ref      text;
  v_deal     text;
  v_type     text;
  v_rooms    numeric;
  v_price    numeric;
  v_size     numeric;
  v_floor    numeric;
  v_hood     text;
  v_feats    text[];
  v_cond     text;
  v_price_changes int := 0;
  v_phone    text;
  v_name     text;
  v_summary  text;
  v_payload  jsonb;
  v_res      jsonb;
  v_e164     text;
  v_tail     text;
  v_block    text;
  v_switch   boolean;
  rec        record;
begin
  if p_source not in ('yad2', 'madlan') then
    return jsonb_build_object('error', 'invalid_source');
  end if;
  if v_city is null or char_length(v_city) > 80 then
    return jsonb_build_object('error', 'missing_city');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('error', 'invalid_items');
  end if;
  if jsonb_array_length(p_items) > 2000 then
    return jsonb_build_object('error', 'too_many_items');
  end if;

  -- סנכרון אחד לעיר בכל רגע. קריאה כפולה מחכה, ואז רואה את מה שהראשונה כתבה.
  perform pg_catalog.pg_advisory_xact_lock(881122, pg_catalog.hashtext(p_source || ':' || v_city));

  begin
    v_ratio := coalesce((select value::numeric from public.app_config
                          where key = 'listing_inventory_min_snapshot_ratio'), 0.5);
  exception when others then
    v_ratio := 0.5;
  end;
  if v_ratio <= 0 or v_ratio > 1 then
    v_ratio := 0.5;
  end if;
  begin
    v_catchup_days := coalesce((select value::int from public.app_config
                                 where key = 'listing_inventory_seed_catchup_days'), 2);
  exception when others then
    v_catchup_days := 2;
  end;
  begin
    v_catchup_ratio := coalesce((select value::numeric from public.app_config
                                  where key = 'listing_inventory_seed_catchup_ratio'), 2);
  exception when others then
    v_catchup_ratio := 2;
  end;
  if v_catchup_days < 0 then
    v_catchup_days := 2;
  end if;
  if v_catchup_ratio <= 1 then
    v_catchup_ratio := 2;
  end if;

  v_city_id := public.city_id_for_name(v_city);

  drop table if exists pg_temp._li_in;
  create temp table _li_in (
    external_ref text primary key,
    url text not null,
    deal_type text,
    property_type text,
    rooms numeric,
    price numeric,
    size_sqm numeric,
    floor int,
    neighborhood text,
    street text,
    features text[] not null default '{}',
    condition text,
    raw_phone text,
    raw_name text,
    summary text
  ) on commit drop;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      continue;
    end if;
    v_url := nullif(btrim(coalesce(v_item ->> 'url', v_item ->> 'external_ref')), '');
    if v_url is null or v_url !~ '^https://' or char_length(v_url) > 500 then
      continue;
    end if;
    v_ref := public.scraped_lead_ref(v_url);
    if v_ref is null or v_ref !~ '^[A-Za-z0-9._:/-]{1,128}$' then
      continue;
    end if;
    v_deal := nullif(btrim(v_item ->> 'deal_type'), '');
    if v_deal is not null and v_deal not in ('sale', 'rent') then
      v_deal := null;
    end if;
    v_type := left(nullif(btrim(v_item ->> 'property_type'), ''), 40);
    begin
      v_rooms := nullif(v_item ->> 'rooms', '')::numeric;
    exception when others then
      v_rooms := null;
    end;
    if v_rooms is not null and v_rooms <= 0 then
      v_rooms := null;
    end if;
    begin
      v_price := nullif(v_item ->> 'price', '')::numeric;
    exception when others then
      v_price := null;
    end;
    -- NaN ו-Infinity עוברים את "גדול מאפס" (NaN גדול מכל מספר ב-Postgres),
    -- ומחיר כזה היה נכתב להיסטוריה ומרעיל כל ממוצע.
    if v_price is not null
       and (v_price <= 0 or v_price = 'NaN'::numeric or v_price > 100000000000) then
      v_price := null;
    end if;
    -- שטח, קומה ושכונה: רשות. ערך שאינו סביר נזרק ולא מנוחש.
    begin
      v_size := nullif(v_item ->> 'size_sqm', '')::numeric;
    exception when others then
      v_size := null;
    end;
    if v_size is not null and (v_size < 5 or v_size > 100000) then
      v_size := null;
    end if;
    begin
      v_floor := nullif(v_item ->> 'floor', '')::numeric;
    exception when others then
      v_floor := null;
    end;
    if v_floor is not null and (v_floor <> trunc(v_floor) or v_floor < -5 or v_floor > 120) then
      v_floor := null;
    end if;
    v_hood := left(nullif(btrim(v_item ->> 'neighborhood'), ''), 60);
    -- שם שכונה בלבד. חמש ספרות ומעלה הן טלפון או מיקוד, ו"רחוב ..." הוא
    -- כתובת: שניהם לא נשמרים במלאי.
    if v_hood is not null
       and (char_length(regexp_replace(v_hood, '\D', '', 'g')) >= 5
            or v_hood ~ '^(רחוב\s|רח''|רח׳|רח\.)')
    then
      v_hood := null;
    end if;
    -- רחוב: שם בלבד. מספר בית, דירה וכל מה שאחרי הספרה הראשונה נחתכים לפני השמירה
    -- ("יפה ירקוני 20, עפולה" נשמר "יפה ירקוני"), כי כתובת מדויקת מזהה בית ובעלים.
    -- שדה street קודם, ואחריו address.
    v_street := coalesce(nullif(btrim(v_item ->> 'street'), ''), nullif(btrim(v_item ->> 'address'), ''));
    if v_street is not null then
      v_street := btrim(regexp_replace(
        regexp_replace(split_part(regexp_replace(v_street, '\d.*$', ''), ',', 1),
                       '^(רחוב|רח''|רח׳|רח\.)\s+', ''),
        '\s+', ' ', 'g'));
      if char_length(v_street) < 2 or v_street ~ '@' then
        v_street := null;
      else
        v_street := left(v_street, 60);
      end if;
    end if;
    -- מאפיינים: רק true בוליאני נכנס למערך. הלוח מדווח רק על תיבה שסומנה,
    -- ולכן false, ריק, מחרוזת או כל ערך אחר אינם נכנסים: מה שאינו במערך הוא
    -- "לא צוין", לא "אין". המפתחות של הסורק -> הקודים של properties.features.
    -- בסדר אלפביתי של הקודים, כמו האיחוד שבהמשך: אותו מערך בכל מסלול.
    v_feats := array_remove(array[
      case when (v_item -> 'air_conditioner') = 'true'::jsonb then 'ac' end,
      case when (v_item -> 'balcony') = 'true'::jsonb then 'balcony' end,
      case when (v_item -> 'elevator') = 'true'::jsonb then 'elevator' end,
      case when (v_item -> 'mamad') = 'true'::jsonb then 'mamad' end,
      case when (v_item -> 'parking') = 'true'::jsonb then 'parking' end,
      case when (v_item -> 'storeroom') = 'true'::jsonb then 'storage' end
    ], null);
    -- מצב הנכס כפי שכתוב במודעה ("חדש מקבלן"). חמש ספרות ומעלה הן טלפון ו-@
    -- הוא מייל. הספרות נספרות לפני החיתוך: טלפון שנחתך באמצע היה עובר.
    v_cond := nullif(btrim(v_item ->> 'condition'), '');
    if v_cond is not null
       and (char_length(regexp_replace(v_cond, '\D', '', 'g')) >= 5 or v_cond like '%@%') then
      v_cond := null;
    end if;
    v_cond := left(v_cond, 40);
    v_phone := left(nullif(btrim(v_item ->> 'raw_phone'), ''), 40);
    v_name := left(nullif(btrim(v_item ->> 'raw_name'), ''), 80);
    v_summary := left(nullif(btrim(v_item ->> 'summary'), ''), 160);
    insert into _li_in (external_ref, url, deal_type, property_type, rooms, price,
                        size_sqm, floor, neighborhood, street, features, condition,
                        raw_phone, raw_name, summary)
    values (v_ref, v_url, v_deal, v_type, v_rooms, v_price,
            v_size, v_floor::int, v_hood, v_street, v_feats, v_cond, v_phone, v_name, v_summary)
    on conflict (external_ref) do update
      set url = excluded.url,
          deal_type = coalesce(excluded.deal_type, _li_in.deal_type),
          property_type = coalesce(excluded.property_type, _li_in.property_type),
          rooms = coalesce(excluded.rooms, _li_in.rooms),
          price = coalesce(excluded.price, _li_in.price),
          size_sqm = coalesce(excluded.size_sqm, _li_in.size_sqm),
          floor = coalesce(excluded.floor, _li_in.floor),
          neighborhood = coalesce(excluded.neighborhood, _li_in.neighborhood),
          street = coalesce(excluded.street, _li_in.street),
          features = array(select distinct f from unnest(_li_in.features || excluded.features) f order by f),
          condition = coalesce(excluded.condition, _li_in.condition),
          raw_phone = coalesce(excluded.raw_phone, _li_in.raw_phone),
          raw_name = coalesce(excluded.raw_name, _li_in.raw_name),
          summary = coalesce(excluded.summary, _li_in.summary);
  end loop;

  select count(*)::int into v_n from _li_in;
  -- גודל המנה המלאה כשהקליטה פיצלה אותה (p_batch_total). ריק = המנה הזו בלבד.
  v_total := greatest(coalesce(p_batch_total, 0), v_n);
  select count(*)::int into v_active
    from public.listing_inventory
   where source = p_source and city = v_city and removed_at is null;

  -- מנות חלקיות שנקלטו מאז הצילום האחרון (עד שש שעות) הן ראיה שהמודעות עדיין באוויר: המנה
  -- הסופית אינה מסמנת אותן כמוסרות, וסופרת אותן לשומר ה-50%.
  if not coalesce(p_partial, false) then
    select greatest(min(l.created_at), pg_catalog.now() - interval '6 hours')
      into v_protect_from
      from public.listing_inventory_sync_log l
     where l.source = p_source and l.city = v_city and l.note = 'partial'
       and l.created_at > coalesce((
         select max(f.created_at) from public.listing_inventory_sync_log f
          where f.source = p_source and f.city = v_city and f.note is distinct from 'partial'
       ), '-infinity'::timestamptz);
    if v_protect_from is not null then
      select count(*)::int into v_protected
        from public.listing_inventory i
       where i.source = p_source and i.city = v_city and i.removed_at is null
         and i.last_seen_at >= v_protect_from
         and not exists (select 1 from _li_in t where t.external_ref = i.external_ref);
    end if;
  end if;

  v_seeded_before := exists (
    select 1 from public.listing_inventory_seeds s
     where s.source = p_source and s.city = v_city
  );
  v_skip := v_active > 0 and ((v_n + v_protected)::numeric / v_active::numeric) < v_ratio;
  v_is_seed := (not v_seeded_before) and v_n > 0 and not v_skip;
  v_total_skip := v_active > 0 and ((v_total + v_protected)::numeric / v_active::numeric) < v_ratio;
  -- זריעה של 10 מודעות ואחר כך 200 הייתה פותחת 190 לידים. בתוך חלון
  -- הימים, תמונה שגדולה לפחות פי היחס מהזריעה האחרונה היא השלמה שקטה.
  -- ההשלמה נשפטת מול המנה המלאה (v_total) ולא מול החלק: מנה של 1,357 שהקליטה
  -- פיצלה לחלקים של 100 היא השלמה, והחלק הראשון שלה פותח מחדש את הזריעה
  -- (seeded_at) - כך שאר החלקים נופלים ב-v_seed_open ונשארים שקטים.
  if v_seeded_before and v_catchup_days > 0 and not v_total_skip then
    select s.item_count, s.seeded_at into v_seed_count, v_seeded_at
      from public.listing_inventory_seeds s
     where s.source = p_source and s.city = v_city;
    v_catchup := coalesce(v_seed_count, 0) > 0
      and v_seeded_at >= pg_catalog.now() - make_interval(days => v_catchup_days)
      and v_total > v_seed_count
      and v_total::numeric >= v_seed_count::numeric * v_catchup_ratio;
  end if;

  -- זריעה שנשלחת בכמה מנות היא עדיין זריעה (16.12.2026, טבריה: 800 לידים).
  -- השלמה (`v_catchup`) נשפטת מול גודל המנה, ולכן מנות של 100 אחרי זריעה של
  -- 400 נחשבו מודעות חדשות. הזריעה "פתוחה" עד המנה הסופית הראשונה (note שאינו
  -- partial) מאז seeded_at, ולכל היותר שש שעות - כמו חלון ההגנה של המנות החלקיות.
  -- מנה בזמן הזה מסומנת from_seed ואינה פותחת לידים. זריעה מקריאה אחת נסגרת
  -- מיד: שורת היומן שלה נכתבת באותה טרנזקציה, עם אותו now().
  if v_seeded_before and not v_catchup then
    select s.seeded_at into v_seeded_at
      from public.listing_inventory_seeds s
     where s.source = p_source and s.city = v_city;
    v_seed_open := coalesce(v_seeded_at >= pg_catalog.now() - interval '6 hours', false)
      and not exists (
        select 1 from public.listing_inventory_sync_log f
         where f.source = p_source and f.city = v_city
           and f.note is distinct from 'partial'
           and f.created_at >= v_seeded_at
      );
  end if;

  -- מנה חלקית קטנה מ-50% היא הרגילה, וזריעה של עיר חדשה בכמה מנות גם: 'partial' גובר על
  -- snapshot_too_small ועל seed, אחרת היא נקראת צילום סופי והמנה הסופית אינה מגינה עליה.
  if coalesce(p_partial, false) then
    v_note := 'partial';
  elsif v_skip then
    v_note := case when v_n = 0 then 'empty_snapshot' else 'snapshot_too_small' end;
  elsif v_is_seed then
    v_note := 'seed';
  elsif v_catchup or v_seed_open then
    v_note := 'seed_catchup';
  elsif v_n = 0 and v_active = 0 then
    v_note := 'empty';
  end if;

  drop table if exists pg_temp._li_existed;
  create temp table _li_existed on commit drop as
    select i.external_ref
      from public.listing_inventory i
      join _li_in t on t.external_ref = i.external_ref
     where i.source = p_source;

  -- רק ספירה, לתשובה וליומן. את השורה בהיסטוריה כותב הטריגר
  -- listing_inventory_price_history_trg, באותו תנאי.
  select count(*)::int into v_price_changes
    from public.listing_inventory i
    join _li_in t on t.external_ref = i.external_ref
   where i.source = p_source
     and i.price is not null
     and t.price is not null
     and t.price <> i.price
     and coalesce(t.deal_type, i.deal_type) is not distinct from i.deal_type;

  insert into public.listing_inventory (
    source, external_ref, city, city_id, deal_type, property_type, rooms, price,
    size_sqm, floor, neighborhood, street, features, condition, url,
    first_seen_at, last_seen_at, removed_at, from_seed
  )
  select p_source, t.external_ref, v_city, v_city_id, t.deal_type, t.property_type,
         t.rooms, t.price, t.size_sqm, t.floor, t.neighborhood, t.street, t.features, t.condition, t.url,
         pg_catalog.now(), pg_catalog.now(), null, false
    from _li_in t
  on conflict (source, external_ref) do update
    set city = excluded.city,
        city_id = excluded.city_id,
        deal_type = coalesce(excluded.deal_type, public.listing_inventory.deal_type),
        property_type = coalesce(excluded.property_type, public.listing_inventory.property_type),
        rooms = coalesce(excluded.rooms, public.listing_inventory.rooms),
        price = coalesce(excluded.price, public.listing_inventory.price),
        size_sqm = coalesce(excluded.size_sqm, public.listing_inventory.size_sqm),
        floor = coalesce(excluded.floor, public.listing_inventory.floor),
        neighborhood = coalesce(excluded.neighborhood, public.listing_inventory.neighborhood),
        street = coalesce(excluded.street, public.listing_inventory.street),
        -- איחוד ולא החלפה: פריט בלי מאפיין אינו מוחק מה שכבר צוין.
        features = array(select distinct f
                           from unnest(public.listing_inventory.features || excluded.features) f
                          order by f),
        condition = coalesce(excluded.condition, public.listing_inventory.condition),
        url = excluded.url,
        last_seen_at = pg_catalog.now(),
        removed_at = null;

  select count(*)::int into v_updated from _li_existed;
  v_added := v_n - v_updated;

  -- מודעה חדשה בלבד. שורה שכבר הייתה לא מסומנת מחדש, גם אם המחיר השתנה.
  update public.listing_inventory i
     set is_duplicate = true,
         duplicate_of = nullif(m.dup ->> 'inventory_id', '')::uuid,
         duplicate_match = m.dup
    from _li_in t
    cross join lateral (
      select public.board_cross_source_match(
        p_source, v_city, v_city_id, t.deal_type, t.rooms, t.price, null, null
      ) as dup
    ) m
   where i.source = p_source
     and i.external_ref = t.external_ref
     and not exists (
       select 1 from _li_existed e where e.external_ref = i.external_ref
     )
     and m.dup is not null;

  -- מנה חלקית של עיר שנשלחת בכמה קריאות אינה תמונה מלאה: לא מסמנים הסרות.
  if not v_skip and not coalesce(p_partial, false) then
    update public.listing_inventory i
       set removed_at = pg_catalog.now()
     where i.source = p_source
       and i.city = v_city
       and i.removed_at is null
       and not (v_protect_from is not null and i.last_seen_at >= v_protect_from)
       and not exists (select 1 from _li_in t where t.external_ref = i.external_ref);
    get diagnostics v_removed = row_count;
  end if;

  if v_is_seed then
    update public.listing_inventory i
       set from_seed = true
      from _li_in t
     where i.source = p_source
       and i.external_ref = t.external_ref;
    insert into public.listing_inventory_seeds (source, city, item_count)
    -- גודל המנה המלאה: זריעה שנשלחת מפוצלת אינה זריעה של 100.
    values (p_source, v_city, v_total)
    on conflict (source, city) do nothing;
  elsif v_catchup then
    update public.listing_inventory i
       set from_seed = true
      from _li_in t
     where i.source = p_source
       and i.external_ref = t.external_ref
       and i.scraped_lead_id is null;
    update public.listing_inventory_seeds
       set item_count = v_total,
           seeded_at = pg_catalog.now()
     where source = p_source and city = v_city;
  elsif v_seed_open then
    update public.listing_inventory i
       set from_seed = true
      from _li_in t
     where i.source = p_source
       and i.external_ref = t.external_ref
       and i.scraped_lead_id is null;
  elsif v_seeded_before then
    for rec in
      select i.id, i.lead_offered_at, t.url, t.raw_phone, t.raw_name, t.summary,
             t.deal_type, t.property_type, t.rooms, t.price,
             encode(extensions.digest(
               coalesce(regexp_replace(coalesce(t.raw_phone, ''), '\D', '', 'g'), '')
               || '|' || coalesce(t.price::text, ''),
               'sha256'), 'hex') as fp
        from public.listing_inventory i
        join _li_in t on t.external_ref = i.external_ref
       where i.source = p_source
         and not i.from_seed
         and i.scraped_lead_id is null
         and i.removed_at is null
         and (i.lead_offered_at is null or i.lead_offered_at <= pg_catalog.now() - interval '30 days')
         and (
           i.lead_attempted_at is null
           or i.lead_attempted_at <= pg_catalog.now() - interval '30 days'
           or i.lead_attempt_fingerprint is distinct from encode(extensions.digest(
                coalesce(regexp_replace(coalesce(t.raw_phone, ''), '\D', '', 'g'), '')
                || '|' || coalesce(t.price::text, ''),
                'sha256'), 'hex')
         )
       order by i.external_ref
       for update of i
    loop
      -- מדלן בלבד. יד2 נופל ישר ל-scraped_lead_add, גם בלי טלפון.
      -- שורה שכבר יש לה scraped lead באותו מזהה קנוני לא נחסמת כאן:
      -- scraped_lead_add מחזירה duplicate ומקשרת, בלי שורה שניה.
      if p_source = 'madlan'
         and not exists (
           select 1 from public.scraped_leads s
            where s.source = 'madlan'
              and s.external_ref = public.scraped_lead_ref(rec.url)
         )
      then
        v_e164 := public.normalize_msisdn(rec.raw_phone);
        v_ref := public.scraped_lead_ref(rec.url);
        v_tail := public.phone_tail9(rec.raw_phone);
        v_switch := public.madlan_switchboard_phone(rec.raw_phone);
        v_block := null;
        if v_e164 is null then
          -- אין מספר שמתנרמל ל-E.164. המלאי, המחיקה והמחיר כבר נכתבו.
          v_block := 'missing_phone';
        elsif exists (
          select 1
            from public.leads l
           where l.created_at > pg_catalog.now() - interval '30 days'
             and (
               (l.source = 'madlan' and l.external_ref = v_ref)
               or (
                 not v_switch
                 and (
                   l.phone_e164 = v_e164
                   or (
                     l.phone_e164 is null
                     and public.normalize_msisdn(l.raw_phone) = v_e164
                   )
                 )
               )
             )
        ) or (
          not v_switch
          and exists (
            select 1
              from public.scraped_leads s
             where s.source = 'madlan'
               and s.created_at > pg_catalog.now() - interval '30 days'
               and (
                 public.normalize_msisdn(s.raw_phone) = v_e164
                 or (
                   v_tail is not null
                   and s.phone_hash = encode(
                     extensions.digest(v_tail || '|shuk-scraped-v1', 'sha256'), 'hex')
                 )
               )
          )
        ) then
          -- אותו מזהה מודעה, או אותו טלפון של אדם, ב-30 הימים האחרונים.
          -- מספר מרכזיה אינו אדם ולכן אינו חוסם מודעה אחרת.
          v_block := 'recent_lead';
        end if;
        if v_block is not null then
          update public.listing_inventory
             set lead_skip_reason = v_block,
                 lead_attempted_at = pg_catalog.now(),
                 lead_attempt_fingerprint = rec.fp
           where id = rec.id;
          continue;
        end if;
      end if;
      v_payload := jsonb_build_object(
        'lead_type', 'owner_inbound',
        'source', p_source,
        'source_detail', v_city,
        'external_ref', rec.url,
        'first_seen_at', pg_catalog.now(),
        'date_known', true,
        'raw_phone', rec.raw_phone,
        'raw_name', rec.raw_name,
        'city', v_city,
        'summary', rec.summary,
        'consent_requested', false
      );
      if rec.deal_type is not null then
        v_payload := v_payload || jsonb_build_object('deal_type', rec.deal_type);
      end if;
      if rec.property_type is not null then
        v_payload := v_payload || jsonb_build_object('property_type', rec.property_type);
      end if;
      if rec.rooms is not null then
        v_payload := v_payload || jsonb_build_object('rooms', rec.rooms);
      end if;
      if rec.price is not null then
        v_payload := v_payload || jsonb_build_object('budget', rec.price);
      end if;
      -- השמה, לא perform: מחולל ההתראות רץ מתוך scraped_lead_add, ושם
      -- כבר יש suppress_push. קריאה כאן היא ליד אחד חדש, לא מילוי.
      v_res := public.scraped_lead_add(v_payload);
      v_fp := rec.fp;
      if coalesce(v_res ->> 'success', '') = 'true' and (v_res ->> 'id') is not null then
        update public.listing_inventory
           set scraped_lead_id = (v_res ->> 'id')::uuid,
               lead_offered_at = pg_catalog.now(),
               lead_skip_reason = null,
               lead_attempted_at = null,
               lead_attempt_fingerprint = null
         where id = rec.id;
        v_new := v_new + 1;
      elsif v_res ->> 'duplicate' = 'post' and (v_res ->> 'id') is not null then
        update public.listing_inventory
           set scraped_lead_id = (v_res ->> 'id')::uuid,
               lead_offered_at = coalesce(lead_offered_at, pg_catalog.now()),
               lead_skip_reason = null,
               lead_attempted_at = null,
               lead_attempt_fingerprint = null
         where id = rec.id;
      else
        update public.listing_inventory
           set lead_skip_reason = left(coalesce(v_res ->> 'error', v_res ->> 'duplicate', 'rejected'), 40),
               lead_attempted_at = pg_catalog.now(),
               lead_attempt_fingerprint = v_fp
         where id = rec.id;
      end if;
    end loop;
  end if;

  insert into public.listing_inventory_sync_log (
    source, city, item_count, active_before, added, updated, removed,
    new_leads, seeded, removals_skipped, note, price_changes
  ) values (
    p_source, v_city, v_n, v_active, v_added, v_updated, v_removed,
    v_new, (v_is_seed or v_catchup or v_seed_open), (v_skip or coalesce(p_partial, false)), v_note, v_price_changes
  );

  return jsonb_build_object(
    'added', v_added,
    'updated', v_updated,
    'removed', v_removed,
    'new_leads', v_new,
    'seeded', (v_is_seed or v_catchup or v_seed_open),
    'removals_skipped', (v_skip or coalesce(p_partial, false)),
    'price_changes', v_price_changes
  );
end $$;

comment on function public.listing_inventory_sync(text, text, jsonb, boolean, int) is
  'מעדכן מלאי מודעות למקור ועיר (יד2/מדלן). p_partial = true: מנה שאינה אחרונה של עיר, בלי סימון הסרות (note = partial). p_batch_total: גודל המנה המלאה כשהיא נשלחת בחלקים - ההשלמה אחרי זריעה נשפטת לפיו. מנה סופית אינה מסמנת הסרה למודעה שנקלטה במנה חלקית מאז הצילום האחרון (עד 6 שעות). זריעה בכמה מנות שקטה עד המנה הסופית הראשונה (עד 6 שעות). שאר ההתנהגות כפי שב-20280226090000.';
revoke all on function public.listing_inventory_sync(text, text, jsonb, boolean, int) from public, anon, authenticated;
grant execute on function public.listing_inventory_sync(text, text, jsonb, boolean, int) to service_role;
