-- ============================================================================
-- מודעות שירדו מהלוח: ליבה אחת ל-CRM ולגבריאלה
-- ============================================================================
-- עד כאן היו שני חיפושים שונים על אותו מאגר (20280406090000):
--   * ה-CRM - agent_board_removed_search, עם הסינונים של המסד (בלי סוג לא מסווג,
--     בלי מגרש אלא אם ביקשו, בלי מודעה בלי מחיר, עותק כפול פעם אחת), ועם
--     "חזרה ללוח" ו"ירד מ-".
--   * גבריאלה - שאילתת PostgREST ישירה על listing_inventory, בלי אף אחד מאלה.
-- כך אותה שאלה החזירה תשובה אחרת בבוט ובמסך.
--
-- מעכשיו _board_removed_search_core היא החיפוש, ושני הצרכנים קוראים לה:
--   * agent_board_removed_search - עטיפה לדפדפן: רק סוכן/ת מחובר/ת, וסוג עסקה חובה.
--   * גבריאלה (board-listings.ts) - קוראת לליבה ב-service_role.
-- מה שנוסף לליבה, כי גבריאלה כבר סיננה כך:
--   * שכונה - neighborhood_ids (מפוענחות), או neighborhood_text שכתוב במודעה.
--   * רחוב - street_words, כל מילה חייבת להופיע, בכל סדר.
--   * city_ids - ערים שכבר פוענחו (קבוצה כמו חבל תענך היא 12 מזהים).
--   * סוג עסקה רשות בליבה (בלי = מכירה והשכרה).
-- וסוג הנכס: בלי סוג - מגורים מסווגים בלבד, כמו קודם. עם סוג - מה שביקשו, גם
-- מסחרי ("אילו משרדים ירדו"), והשוואה בכתיב של האתר משני הצדדים: "מיני פנטהאוז"
-- הוא "גג/פנטהאוז" במודעה, ו"מגרש" מוצא גם "מגרשים".
--
-- מה שלא משתנה: קריאה בלבד, אין טלפון ואין שם, אין ליד ואין פנייה לבעלים.
-- ירידה מהלוח אינה "נמכר". docs/listing-inventory.md
-- ============================================================================

create or replace function public._board_removed_search_core(p_filters jsonb, p_limit int default 50)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_f         jsonb := coalesce(p_filters, '{}'::jsonb);
  v_deal      text;
  v_deals     text[];
  v_cities    text[];
  v_city_ids  uuid[];
  v_types     text[];
  v_site      text[];
  v_site_comm text[];
  v_hood_ids  uuid[];
  v_hood_txt  text;
  v_street    text[];
  v_days      int;
  v_limit     int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_min_p     numeric;
  v_max_p     numeric;
  v_min_r     numeric;
  v_max_r     numeric;
  v_min_s     numeric;
  v_total     int;
  v_from      timestamptz;
  v_land      boolean;
  v_comm_all  boolean;
  v_items     jsonb;
begin
  if jsonb_typeof(v_f) <> 'object' then
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  v_deal := nullif(btrim(coalesce(v_f ->> 'deal_type', '')), '');
  if v_deal is not null and v_deal not in ('sale', 'rent') then
    return jsonb_build_object('error', 'invalid_filters');
  end if;

  begin
    v_cities   := array(select btrim(x) from jsonb_array_elements_text(coalesce(v_f -> 'cities', '[]'::jsonb)) x
                         where btrim(x) <> '');
    v_city_ids := array(select x::uuid from jsonb_array_elements_text(coalesce(v_f -> 'city_ids', '[]'::jsonb)) x);
    v_types    := array(select btrim(x) from jsonb_array_elements_text(coalesce(v_f -> 'property_types', '[]'::jsonb)) x
                         where btrim(x) <> '');
    v_hood_ids := array(select x::uuid from jsonb_array_elements_text(coalesce(v_f -> 'neighborhood_ids', '[]'::jsonb)) x);
    -- אות, ספרה ורווח בלבד: % ו-_ של like לא נכנסים מהקלט
    v_hood_txt := (select case when char_length(t) >= 2 then t end
                     from btrim(regexp_replace(coalesce(v_f ->> 'neighborhood_text', ''), '[^א-תa-zA-Z0-9]+', ' ', 'g')) t);
    v_street   := array(select w from (
                          select nullif(btrim(regexp_replace(x, '[^א-תa-zA-Z0-9]+', ' ', 'g')), '') as w
                            from jsonb_array_elements_text(coalesce(v_f -> 'street_words', '[]'::jsonb)) x) s
                         where char_length(w) >= 2);
    v_min_p    := (v_f ->> 'min_price')::numeric;
    v_max_p    := (v_f ->> 'max_price')::numeric;
    v_min_r    := (v_f ->> 'min_rooms')::numeric;
    v_max_r    := (v_f ->> 'max_rooms')::numeric;
    v_min_s    := (v_f ->> 'min_size_sqm')::numeric;
    v_days     := least(greatest(coalesce(round((v_f ->> 'removed_within_days')::numeric)::int, 30), 1), 730);
  exception when others then
    return jsonb_build_object('error', 'invalid_filters');
  end;

  -- city_ids: שוק שלם (עד 82 ערים ב-12.2026) כשהסוכן/ת לא ציין/ה עיר
  if cardinality(v_cities) > 5 or cardinality(v_city_ids) > 200 then
    return jsonb_build_object('error', 'too_many_cities');
  end if;
  if cardinality(v_types) > 20 or cardinality(v_hood_ids) > 30 or cardinality(v_street) > 4 then
    return jsonb_build_object('error', 'invalid_filters');
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_city_ids
    from (select unnest(v_city_ids) as x
          union
          select unnest(public.city_ids_for_name(c.name)) from unnest(v_cities) c(name)) u;
  if cardinality(v_city_ids) = 0 and cardinality(v_cities) = 0 then
    -- בלי עיר לא סורקים את כל הארץ
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  if cardinality(v_city_ids) = 0 then
    -- שם שאינו בטבלת הערים: העיר כפי שהסורק כתב אותה במודעות
    v_city_ids := array(select distinct i.city_id from public.listing_inventory i
                         where i.city = any (v_cities) and i.city_id is not null);
    if cardinality(v_city_ids) = 0 then
      return jsonb_build_object('status', 'ok', 'days', v_days, 'total', 0, 'items', '[]'::jsonb);
    end if;
  end if;

  v_from := pg_catalog.now() - make_interval(days => v_days);
  -- מערך ולא "null או שווה": כך גם בלי סוג עסקה deal_type נשאר תנאי באינדקס
  v_deals := case when v_deal is null then array['sale', 'rent'] else array[v_deal] end;
  -- אותיות בלבד משני הצדדים: "דו-משפחתי" במודעה הוא "דו משפחתי" שנשאל
  v_site := array(select distinct regexp_replace(public.board_listing_site_type(t), '[^א-תa-zA-Z]', '', 'g')
                    from unnest(v_types) t);
  v_land := exists (select 1 from unnest(v_types) t where public.board_listing_kind(t) = 'land');
  -- מסחרי רק כשביקשו סוג מסחרי ("משרדים"), ו"מסחרי" לבד הוא כל מסחרי. מודעה מהמדור
  -- המסחרי מסוג "דירה" אינה עונה למי שביקש דירה.
  -- כל סוג לחוד: "דירה" ו"משרדים" באותה בקשה אינם פותחים מודעה מסחרית מסוג "דירה"
  v_comm_all := 'מסחרי' = any (v_types);
  v_site_comm := array(select distinct regexp_replace(public.board_listing_site_type(t), '[^א-תa-zA-Z]', '', 'g')
                         from unnest(v_types) t where public.listing_type_is_commercial(t));

  with hits as (
    select i.*
      from public.listing_inventory i
     where i.source in ('yad2', 'madlan')
       and i.city_id = any (v_city_ids)
       and i.removed_at is not null
       and i.removed_at >= v_from
       and i.deal_type = any (v_deals)
       and i.price > 0 and i.price <> 'NaN'::numeric
       -- בלי סוג: מגורים מסווגים בלבד, כמו client_board_matches (משק, בניין, חניה
       -- ומסחרי אינם מגורים, ומגרש רק למי שביקש). עם סוג: מה שביקשו, גם מסחרי.
       and (case
              when cardinality(v_types) = 0 then
                not i.is_commercial
                and coalesce(public.board_listing_kind(i.property_type), 'land') <> 'land'
              else
                case when i.is_commercial then
                  v_comm_all
                  or regexp_replace(public.board_listing_site_type(i.property_type), '[^א-תa-zA-Z]', '', 'g') = any (v_site_comm)
                else
                  regexp_replace(public.board_listing_site_type(i.property_type), '[^א-תa-zA-Z]', '', 'g') = any (v_site)
                  or (v_land and public.board_listing_kind(i.property_type) = 'land')
                end
            end)
       -- עותק כפול מוסתר רק כשהמקור שלו יופיע או עדיין באוויר. is_duplicate אינו
       -- מתאפס, ולכן עותק שהמקור שלו ירד מזמן (או נמחק) הוא הנכס עצמו כאן.
       and not (coalesce(i.is_duplicate, false)
                and exists (select 1 from public.listing_inventory o
                             where o.id = i.duplicate_of
                               and (o.removed_at is null or o.removed_at >= v_from)))
       -- שכונה: המזהה המפוענח, או השם שכתוב במודעה. מודעה בלי שכונה אינה נכללת.
       and ((cardinality(v_hood_ids) = 0 and v_hood_txt is null)
            or i.neighborhood_id = any (v_hood_ids)
            or (v_hood_txt is not null
                and i.neighborhood ilike '%' || replace(v_hood_txt, ' ', '%') || '%'))
       -- רחוב: כל מילה, בכל סדר. מודעה בלי רחוב אינה נכללת.
       and not exists (select 1 from unnest(v_street) w
                        where coalesce(i.street, '') not ilike '%' || replace(w, ' ', '%') || '%')
       and (v_min_p is null or i.price >= v_min_p)
       and (v_max_p is null or i.price <= v_max_p)
       and (v_min_r is null or i.rooms >= v_min_r)
       and (v_max_r is null or i.rooms <= v_max_r)
       and (v_min_s is null or i.size_sqm >= v_min_s)
  ), page as (
    select h.*, count(*) over () as total from hits h order by h.removed_at desc, h.id limit v_limit
  )
  select coalesce(max(p.total), 0)::int,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id,
           'source', p.source,
           'city', p.city,
           'neighborhood', p.neighborhood,
           'deal_type', p.deal_type,
           'property_type', public.board_listing_site_type(p.property_type),
           'rooms', p.rooms,
           'size_sqm', p.size_sqm,
           'floor', p.floor,
           'price', p.price,
           'url', p.url,
           'no_broker', p.no_broker,
           'first_seen_at', p.first_seen_at,
           'removed_at', p.removed_at,
           -- הזריעה הראשונה של עיר רושמת first_seen_at של יום הזריעה: "לפחות"
           'days_live', greatest(0, extract(day from p.removed_at - p.first_seen_at)::int),
           'seen_from_seed', p.from_seed,
           'relists', (select count(*) from public.listing_inventory_relists r where r.listing_id = p.id),
           -- ירידה נטו מהמחיר הראשון, עם אותו סף שפיות של client_board_matches
           'price_was', case when p.first_old > p.price and p.price >= p.first_old * 0.5 then p.first_old end
         ) order by p.removed_at desc, p.id), '[]'::jsonb)
    into v_total, v_items
    from (select pg.*, (select h.old_price from public.listing_inventory_price_history h
                          where h.listing_id = pg.id order by h.changed_at, h.id limit 1) as first_old
            from page pg) p;

  return jsonb_build_object('status', 'ok', 'days', v_days, 'total', v_total, 'items', v_items);
end $$;
comment on function public._board_removed_search_core(jsonb, int) is
  'החיפוש במודעות יד2/מדלן שירדו מהלוח (1-730 יום), משותף ל-CRM (דרך agent_board_removed_search) ולגבריאלה (service_role). רשימה סגורה של מפתחות; בלי סוג - מגורים בלבד, עם סוג - גם מסחרי. מודעה שירדה אינה "נמכרה". docs/listing-inventory.md';
revoke all on function public._board_removed_search_core(jsonb, int) from public, anon, authenticated;
grant execute on function public._board_removed_search_core(jsonb, int) to service_role;

-- העטיפה לדפדפן: אותה חתימה ואותן הרשאות. סוג עסקה נשאר חובה במסך.
create or replace function public.agent_board_removed_search(p_filters jsonb, p_limit int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_agent_id() is null then
    return null;
  end if;
  -- שאר הבדיקות בליבה; כאן רק מה שהמסך מחייב
  if coalesce(p_filters ->> 'deal_type', '') not in ('sale', 'rent') then
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  return public._board_removed_search_core(p_filters, p_limit);
end $$;
comment on function public.agent_board_removed_search(jsonb, int) is
  'מודעות יד2/מדלן שירדו מהלוח ב-N הימים האחרונים, ל-CRM: עטיפה של _board_removed_search_core, רק לסוכן/ת מחובר/ת. docs/listing-inventory.md';
revoke all on function public.agent_board_removed_search(jsonb, int) from public, anon, authenticated;
grant execute on function public.agent_board_removed_search(jsonb, int) to authenticated, service_role;
