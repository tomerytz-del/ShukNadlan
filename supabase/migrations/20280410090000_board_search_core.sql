-- ============================================================================
-- חיפוש חופשי בלוחות (יד2 / מדלן / פייסבוק) שבאוויר: מנוע אחד ל-CRM ולגבריאלה
-- ============================================================================
-- עד כאן גבריאלה חיפשה מודעות שבאוויר בשאילתה ישירה (boardQueryOps): בלי ציון,
-- בלי הסינונים של המנוע (מסחרי, חניה ומשק נכנסו, ועותק כפול הופיע פעמיים), ומה
-- שירד מהלוח כבר עבר לליבה (20280409090000). ה-CRM ("חיפוש בלוחות") עבר דרך
-- client_board_matches. אותה שאלה החזירה מודעות אחרות בבוט ובמסך.
--
-- מה כאן:
--   1. _board_matches_core(client, limit, waive, opts) - גוף המנוע של
--      client_board_matches (20280223090000) כמו שהוא, ועוד p_opts שרק החיפוש
--      החופשי שולח: min_score, order, sources, listing_ids (ירידת מחיר), city_ids,
--      neighborhood_ids / neighborhood_text, street_words. ו-stock בתשובת none.
--   2. client_board_matches - עטיפה עם opts ריק. כרטיס לקוח/ה לא משתנה בכלום.
--   3. _board_search_core(agent, filters, limit) - החיפוש החופשי, service_role:
--      כרטיס זמני מהסינון ועוד opts. **בלי סף ציון** (min_score 0, רק השער של
--      המנוע), **התאמה מלאה קודם ובתוכה החדשה ראשונה** (החלטת תומר, 19.12.2026),
--      ובלי סוג עסקה - מכירה והשכרה יחד.
--   4. agent_board_search - עטיפה ל-CRM: סוכן/ת מחובר/ת וסוג עסקה חובה.
--
-- מסחרי: המנוע אינו מדרג מסחרי (category residential), ולכן גבריאלה ממשיכה
-- לחפש סוג מסחרי בשאילתה הישירה. docs/listing-inventory.md
-- ============================================================================

create or replace function public._board_matches_core(
  p_client public.agent_clients,
  p_limit int,
  p_waive_features text[],
  p_opts jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit   int := least(greatest(coalesce(p_limit, 5), 1), 20);
  v_opts    jsonb := coalesce(p_opts, '{}'::jsonb);
  -- 50: אותו סף של match_properties_for_client. חיפוש חופשי שולח 0 (בלי סף, רק השער
  -- של המנוע): הסוכן/ת לא הגדיר/ה לקוח/ה, וציון נמוך הוא מידע ולא סיבה להסתיר.
  v_min     int := coalesce((v_opts ->> 'min_score')::int, 50);
  -- חיפוש חופשי (החלטת תומר, 19.12.2026): התאמה מלאה קודם, ובתוכה החדשה ראשונה;
  -- אחריהן החלקיות, גם הן מהחדשה. כרטיס לקוח/ה נשאר בסדר של הציון.
  v_newest  boolean := (v_opts ->> 'order') = 'full_then_newest';
  v_sources text[] := array(select jsonb_array_elements_text(coalesce(v_opts -> 'sources', '[]'::jsonb)));
  v_ids     uuid[] := case when v_opts ? 'listing_ids'
                         then array(select x::uuid from jsonb_array_elements_text(v_opts -> 'listing_ids') x limit 500) end;
  v_hood_ids uuid[] := array(select x::uuid from jsonb_array_elements_text(coalesce(v_opts -> 'neighborhood_ids', '[]'::jsonb)) x limit 50);
  -- אות, ספרה ורווח בלבד: % ו-_ של like לא נכנסים מהקלט (כמו _board_removed_search_core)
  v_hood_txt text := (select case when char_length(t) >= 2 then t end
                        from btrim(regexp_replace(coalesce(v_opts ->> 'neighborhood_text', ''), '[^א-תa-zA-Z0-9]+', ' ', 'g')) t);
  v_street  text[] := array(select w from (
                         select nullif(btrim(regexp_replace(x, '[^א-תa-zA-Z0-9]+', ' ', 'g')), '') as w
                           from jsonb_array_elements_text(coalesce(v_opts -> 'street_words', '[]'::jsonb)) x) s
                        where char_length(w) >= 2 limit 4);
  v_waive   text[] := coalesce(p_waive_features, '{}'::text[]);
  v_wants_land boolean;
  v_city_ids uuid[];
  v_stock   int;
  v_out     jsonb;
  v_required text[] := '{}'::text[];
  v_asked   text[] := '{}'::text[];
begin
  if p_client.id is null
     or p_client.client_kind is distinct from 'seeker'
     or p_client.deal_type is null then
    return null;
  end if;
  -- מאפיין חובה (ממ"ד, מעלית, חניה) אינו חוסם את הלוחות. מודעה שציינה אותו
  -- מקבלת אותו כמאפיין של הנכס, והמנוע מדרג אותה מעל מודעה שלא ציינה
  -- (20271215090000). מודעה שלא ציינה אינה נפסלת: בלוח ריק הוא "לא צוין" ולא
  -- "אין". לכן מוותרים למנוע על כל דרישות החובה: מה שהמודעה ציינה ממילא אינו
  -- חסר, ומה שלא ציינה יורד בציון (8 לכל אחת) ומסומן features_unverified, כדי
  -- שהסוכן/ת יוודא במודעה. v_required: הדרישות שהסוכן/ת לא ויתר/ה עליהן.
  select coalesce(array_agg(f), '{}'::text[]) into v_required
    from (select distinct f from unnest(coalesce(p_client.required_features, '{}'::text[])) f
           where f is not null and f <> '' and not (f = any (v_waive))) x;
  v_asked := array(select distinct f from unnest(v_required || coalesce(p_client.preferred_features, '{}'::text[])) f
                    where f is not null and f <> '' order by f);
  v_waive := v_waive || v_required;
  -- מגרש נכנס רק כשהכרטיס מבקש מגרש במפורש. כרטיס בלי סוג נכס מחפש בית,
  -- ומגרש ב-900 אלף אינו "דירה זולה".
  v_wants_land := coalesce(p_client.property_types, '{}'::text[]) && array['מגרש', 'מגרשים'];
  -- במלאי אין נכסים מסחריים (רק מגורים ומגרשים). לקוח/ה מסחרי/ת שאינו/ה
  -- מחפש/ת מגרש לא נבדק/ת כאן, וזה נאמר: "אין מודעות" היה שקר.
  if p_client.category is distinct from 'residential' and not v_wants_land then
    return jsonb_build_object('status', 'unsupported');
  end if;
  if cardinality(coalesce(p_client.cities, '{}'::text[])) = 0 and not (v_opts ? 'city_ids') then
    return jsonb_build_object('status', 'no_city');
  end if;

  -- city_ids: ערים שכבר פוענחו (שוק שלם, כשהסוכן/ת לא ציין/ה עיר)
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_city_ids
    from (select unnest(public.city_ids_for_name(c.name)) as x from unnest(coalesce(p_client.cities, '{}'::text[])) c(name)
          union
          select y::uuid from jsonb_array_elements_text(coalesce(v_opts -> 'city_ids', '[]'::jsonb)) y) u;

  select count(*)::int into v_stock
    from public.listing_inventory i
   where i.removed_at is null
     and i.deal_type = p_client.deal_type
     and i.city_id = any (v_city_ids)
     -- אותם מקורות של החיפוש: פוסט בפייסבוק אינו "יש מלאי ביד2 ובמדלן"
     and (cardinality(v_sources) = 0 or i.source = any (v_sources));
  if v_stock = 0 then
    return jsonb_build_object('status', 'unavailable');
  end if;

  with cand as (
    -- סינון זול לפני המנוע: אותם גבולות מחיר של השער שלו, כדי לא להריץ
    -- אותו על מודעות שהוא ידחה ממילא.
    select i.id, i.source, i.city, i.city_id, i.deal_type, i.rooms, i.price, i.size_sqm,
           i.floor, i.neighborhood, i.neighborhood_id as hood_id, i.url, i.no_broker, i.first_seen_at,
           coalesce(i.condition, (
             select d.condition from public.listing_inventory d
              where d.duplicate_of = i.id and d.removed_at is null and d.condition is not null
              order by d.first_seen_at desc limit 1)) as condition,
           -- מה שהמודעה ציינה, בקודים של properties.features. קוד שאינו במערך
           -- הוא "לא צוין". מרפסת בלוח היא מרפסת או מרפסת שמש בלי הבחנה, ולכן
           -- sun_balcony אינו מאומת מכאן.
           -- אותו נכס בלוח השני: העותק החדש מוסתר (is_duplicate) ומצביע לכאן
           -- ב-duplicate_of. מה שהוא ציין נכון גם לשורה שמוצגת, אחרת מודעה
           -- שנקלטה קודם ממדלן (בלי מאפיינים) מאבדת את מה שיד2 ציין.
           coalesce(i.features, '{}'::text[]) || coalesce((
             select array_agg(distinct f)
               from public.listing_inventory d, unnest(d.features) f
              where d.duplicate_of = i.id and d.removed_at is null), '{}'::text[]) as feats,
           public.board_listing_site_type(i.property_type) as site_type,
           public.board_listing_kind(i.property_type) as kind
      from public.listing_inventory i
     where i.removed_at is null
       and i.deal_type = p_client.deal_type
       and i.city_id = any (v_city_ids)
       and i.price is not null and i.price > 0 and i.price <> 'NaN'::numeric
       and (p_client.max_price is null or i.price <= p_client.max_price * 1.10)
       and (p_client.min_price is null or i.price >= p_client.min_price * 0.85)
       -- רק מודעה שאפשר לפתוח: בלי קישור של לוח אין מה להציג, והיא לא
       -- נספרת ב-total ולא תופסת מקום בחמש הראשונות.
       and (
         i.url ~ '^https://(www\.)?(yad2|madlan)\.co\.il/'
         or (i.source = 'facebook' and i.url ~ '^https://([a-z0-9-]+\.)?facebook\.com/')
       )
       -- to_jsonb ולא i.is_duplicate: העמודה מגיעה עם #1330, ועד אז אינה קיימת
       and not coalesce((to_jsonb(i) ->> 'is_duplicate')::boolean, false)
       -- מה שרק החיפוש החופשי שולח (p_opts). כרטיס לקוח/ה אינו שולח אף אחד מהם.
       and (cardinality(v_sources) = 0 or i.source = any (v_sources))
       and (v_ids is null or i.id = any (v_ids))
       -- שכונה: המזהה המפוענח, או השם שכתוב במודעה. מודעה בלי שכונה אינה נכללת.
       and ((cardinality(v_hood_ids) = 0 and v_hood_txt is null)
            or i.neighborhood_id = any (v_hood_ids)
            or (v_hood_txt is not null
                and i.neighborhood ilike '%' || replace(v_hood_txt, ' ', '%') || '%'))
       -- רחוב: כל מילה, בכל סדר. מודעה בלי רחוב אינה נכללת.
       and not exists (select 1 from unnest(v_street) w
                        where coalesce(i.street, '') not ilike '%' || replace(w, ' ', '%') || '%')
  ),
  typed as (
    -- סוג שאין לו סיווג (משק, בניין, חניה, מסחרי) אינו נכס מגורים ואינו מגרש:
    -- הוא לא נכנס. ומגרש רק למי שביקש מגרש.
    select c.* from cand c
     where c.kind is not null
       and (c.kind <> 'land' or v_wants_land)
       and (c.kind = 'land' or p_client.category = 'residential')
  ),
  chood as (
    -- עיר השכונה שבכרטיס. השכונה מסננת רק מודעות בעיר שלה (כמו במנוע).
    select coalesce(n.city_id, public.city_id_for_name(n.city)) as city_id
      from public.neighborhoods n
     where n.id = p_client.neighborhood_id
  ),
  hoods as (
    -- שם השכונה שבמודעה -> מזהה, פעם אחת לכל שם, ורק כשהכרטיס מבקש שכונה ורק
    -- למודעה שהמלאי לא פענח (listing_inventory.neighborhood_id ריק). is_place:
    -- הטקסט הוא שם יישוב ולא שכונה (יד2 ממלא כך ביישובים קטנים: אומן, גן נר).
    select h.city, h.neighborhood, public.neighborhood_ids_for(h.city, h.neighborhood) as ids,
           public.city_id_for_name(h.neighborhood) is not null as is_place
      from (select distinct c.city, c.neighborhood from typed c
             where p_client.neighborhood_id is not null and c.neighborhood is not null
               and c.hood_id is null) h
  ),
  scored as (
    select c.*, m.score, m.reasons,
           -- מצב השכונה מול הכרטיס (20280223090000). null: הכרטיס לא מבקש שכונה, או
           -- שהמודעה בעיר אחרת מעיר השכונה. resolved: השכונה ידועה (והמנוע שופט).
           -- blank: אין שכונה, או שם יישוב: "לא ידוע", עובר בציון מופחת. zone: כתוב
           -- אזור ("דרום עפולה") שלא התפענח ואינו שכונה שלנו: לא מראים כהתאמה.
           case
             when p_client.neighborhood_id is null
               or not exists (select 1 from chood k where k.city_id = c.city_id) then null
             when c.hood_id is not null or cardinality(coalesce(h.ids, '{}'::uuid[])) > 0 then 'resolved'
             when nullif(btrim(coalesce(c.neighborhood, '')), '') is null or coalesce(h.is_place, false) then 'blank'
             else 'zone'
           end as area_state,
           -- דרישות החובה שהמודעה לא ציינה. פעם אחת, לשורה ולסיכום שבראש התשובה.
           array(select f from unnest(v_required) f where not (f = any (c.feats))) as unverified
      from typed c
      left join hoods h on h.city = c.city and h.neighborhood = c.neighborhood
      cross join lateral public.client_property_match(
        p_client,
        jsonb_populate_record(null::public.properties, jsonb_build_object(
          'id', c.id,
          'status', 'active',
          'deal_type', c.deal_type,
          -- מגרש אינו "מגורים" או "מסחרי" במודעת לוח: הוא מקבל את הקטגוריה
          -- ואת שם הסוג שבכרטיס ("מגרש" / "מגרשים"), אם הכרטיס מבקש מגרש.
          'category', case when c.kind = 'land' then p_client.category else 'residential' end,
          'property_type', case
              when c.kind = 'land' then coalesce(
                (select t from unnest(coalesce(p_client.property_types, '{}'::text[])) t
                  where t in ('מגרש', 'מגרשים') limit 1), c.site_type)
              else c.site_type end,
          'price', c.price,
          'rooms', c.rooms,
          'size_sqm', c.size_sqm,
          'floor', c.floor,
          'city', c.city,
          'city_id', c.city_id,
          'neighborhood_id', coalesce(c.hood_id, case
              when h.ids is null or cardinality(h.ids) = 0 then null
              when p_client.neighborhood_id = any (h.ids) then p_client.neighborhood_id
              else h.ids[1] end),
          'features', c.feats)),
        v_waive
      ) m
     where m.score >= v_min
  ),
  priced as (
    select s.*,
           -- מחיר למ"ר רק במכירה: שכירות חודשית חלקי שטח אינה מחיר למ"ר
           case when s.size_sqm > 0 and s.kind is distinct from 'land' and s.deal_type = 'sale'
                then round(s.price / s.size_sqm) end as price_per_sqm,
           -- המחיר שהיה בתחילת 30 הימים, רק אם הוא גבוה מהמחיר היום (ירידה נטו)
           (select h.old_price
              from public.listing_inventory_price_history h
             where h.listing_id = s.id
               and h.changed_at >= pg_catalog.now() - interval '30 days'
             order by h.changed_at, h.id
             limit 1) as first_old
      from scored s
     -- אזור שלא זוהה אינו התאמה: נספר ונאמר (area_unverified), לא מדורג.
     where s.area_state is distinct from 'zone'
  ),
  ranked as (
    -- **הציון לבדו אינו מבחין.** הוא נמדד מול הדרישות שבכרטיס, וכרטיס רחב
    -- ("דירה, 4 חדרים ומעלה, עד 1.5 מיליון") נותן 100% למאות מודעות: 203 מתוך
    -- 268 בעפולה, נמדד 19.11.2026. לכן בתוך אותו ציון הסדר הוא: מודעה שירדה
    -- במחיר, אחר כך המחיר למ"ר הנמוך, אחר כך החדשה. זה סדר הצגה ולא כלל
    -- התאמה, ו-top_count אומר למסך כמה חולקות את הציון הגבוה.
    select p.*, count(*) over () as total,
           count(*) over (partition by p.score) as same_score,
           case when p.first_old > p.price and p.price >= p.first_old * 0.5 then p.first_old end as price_was,
           row_number() over (
             order by case when v_newest then (p.score >= 100)::int end desc nulls last,
                      case when v_newest then p.first_seen_at end desc nulls last,
                      p.score desc,
                      case when p.first_old > p.price and p.price >= p.first_old * 0.5 then 0 else 1 end,
                      p.price_per_sqm asc nulls last,
                      p.first_seen_at desc, p.id) as rn
      from priced p
  )
  select jsonb_build_object(
           'status', 'ok',
           -- דרישות החובה שלפחות אחת מהמודעות המוצגות לא ציינה. ריק כשכל
           -- המוצגות ציינו את כולן: אין מה לוודא.
           'features_ignored', coalesce((
             select jsonb_agg(distinct f)
               from ranked x, unnest(x.unverified) f
              where x.rn <= v_limit), '[]'::jsonb),
           'total', max(r.total),
           'area_unverified', (select count(*) from scored z where z.area_state = 'zone'),
           'area_unverified_names', coalesce((
             select jsonb_agg(n order by n)
               from (select distinct z.neighborhood as n from scored z
                      where z.area_state = 'zone' order by 1 limit 5) q), '[]'::jsonb),
           'top_score', max(r.score),
           'top_count', max(r.same_score) filter (where r.rn = 1),
           'items', jsonb_agg(jsonb_build_object(
             'id', r.id,
             'source', r.source,
             'city', r.city,
             'deal_type', r.deal_type,
             'neighborhood', r.neighborhood,
             'property_type', r.site_type,
             'rooms', r.rooms,
             'size_sqm', r.size_sqm,
             'floor', r.floor,
             'price', r.price,
             'price_per_sqm', r.price_per_sqm,
             'score', r.score,
             'reasons', to_jsonb(r.reasons),
             'first_seen_at', r.first_seen_at,
             'price_was', r.price_was,
             'url', r.url,
             'no_broker', r.no_broker,
             'condition', r.condition,
             -- מה שהלקוח/ה ביקש/ה (חובה או העדפה) והמודעה ציינה
             'features_matched', to_jsonb(array(
               select f from unnest(v_asked) f where f = any (r.feats))),
             -- דרישות חובה שהמודעה לא ציינה: לוודא במודעה
             'features_unverified', to_jsonb(r.unverified)
           ) order by r.rn))
    into v_out
    from ranked r
   where r.rn <= v_limit;


  -- אגרגט בלי group by מחזיר שורה גם על אפס מודעות (items הוא null), ולכן
  -- בודקים את items ולא את v_out.
  if v_out is null or jsonb_typeof(v_out->'items') is distinct from 'array' then
    -- כשכל המודעות הן אזור שלא זוהה, הסוכן/ת צריך/ה לשמוע שיש מה לבדוק ידנית.
    -- stock: כמה מודעות יש בעיר בכלל, כדי לומר "יש X בעיר, אף אחת לא מתאימה"
    return jsonb_build_object('status', 'none', 'total', 0, 'stock', v_stock,
             'area_unverified', coalesce(v_out->'area_unverified', '0'::jsonb),
             'area_unverified_names', coalesce(v_out->'area_unverified_names', '[]'::jsonb));
  end if;
  return v_out;
end $$;

comment on function public._board_matches_core(public.agent_clients, int, text[], jsonb) is
  'מנוע ההתאמות של הלוחות: כל מודעה ב-client_property_match מול כרטיס. p_opts רק מהחיפוש החופשי (_board_search_core); client_board_matches שולחת ריק. docs/listing-inventory.md';
revoke all on function public._board_matches_core(public.agent_clients, int, text[], jsonb) from public, anon, authenticated;
grant execute on function public._board_matches_core(public.agent_clients, int, text[], jsonb) to service_role;

create or replace function public.client_board_matches(
  p_client public.agent_clients,
  p_limit int default 5,
  p_waive_features text[] default '{}'
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public._board_matches_core(p_client, p_limit, p_waive_features, '{}'::jsonb)
$$;
revoke all on function public.client_board_matches(public.agent_clients, int, text[])
  from public, anon, authenticated;
grant execute on function public.client_board_matches(public.agent_clients, int, text[]) to service_role;

create or replace function public._board_search_core(p_agent uuid, p_filters jsonb, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f      jsonb := coalesce(p_filters, '{}'::jsonb);
  v_deal   text;
  v_deals  text[];
  v_obj    jsonb;
  v_opts   jsonb;
  v_client public.agent_clients;
  v_res    jsonb[] := '{}';
  v_ok     jsonb[];
  d        text;
begin
  if p_agent is null then
    return null;
  end if;
  if jsonb_typeof(v_f) <> 'object' then
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  v_deal := nullif(btrim(coalesce(v_f ->> 'deal_type', '')), '');
  if v_deal is not null and v_deal not in ('sale', 'rent') then
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  v_deals := case when v_deal is null then array['sale', 'rent'] else array[v_deal] end;

  -- הכרטיס הזמני: אותה רשימה סגורה של agent_board_search
  -- מערך שלא נשלח הוא ריק ולא null: jsonb_populate_record אינו ממלא ברירת מחדל,
  -- ו-cardinality(null) = 0 הוא null בשער של client_property_match. כך "הכול
  -- (מגורים)" ב-CRM החזיר "אין" על כל עיר (295 מודעות בעפולה, 19.12.2026), וחיפוש
  -- לפי city_ids בלבד (שוק שלם) היה נופל באותו שער.
  select '{"cities": [], "property_types": [], "required_features": [], "preferred_features": [],
           "required_directions": []}'::jsonb
         || coalesce(jsonb_object_agg(e.key, e.value) filter (where e.value <> 'null'::jsonb), '{}'::jsonb) into v_obj
    from jsonb_each(v_f) e
   where e.key = any (array[
     'cities', 'neighborhood_id', 'min_price', 'max_price',
     'min_rooms', 'max_rooms', 'min_size_sqm', 'max_size_sqm', 'max_floor',
     'property_types', 'required_features', 'preferred_features'
   ]);
  -- מה שאינו בכרטיס: רשימה סגורה, ועוד שני הכללים של החיפוש החופשי
  select jsonb_build_object('min_score', 0, 'order', 'full_then_newest')
         || coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_opts
    from jsonb_each(v_f) e
   where e.key = any (array[
     'city_ids', 'sources', 'listing_ids', 'neighborhood_ids', 'neighborhood_text', 'street_words'
   ]);

  if jsonb_typeof(coalesce(v_f -> 'cities', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(v_f -> 'city_ids', '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  -- city_ids: שוק שלם (עד 82 ערים ב-12.2026) כשהסוכן/ת לא ציין/ה עיר
  if jsonb_array_length(coalesce(v_f -> 'cities', '[]'::jsonb)) > 5
     or jsonb_array_length(coalesce(v_f -> 'city_ids', '[]'::jsonb)) > 200 then
    return jsonb_build_object('error', 'too_many_cities');
  end if;

  begin
    foreach d in array v_deals loop
      v_client := jsonb_populate_record(null::public.agent_clients, v_obj || jsonb_build_object(
        'id', '00000000-0000-0000-0000-000000000001',
        'agent_id', p_agent,
        'deal_type', d,
        'client_kind', 'seeker',
        'category', 'residential'));
      v_res := v_res || public._board_matches_core(v_client, p_limit, '{}'::text[], v_opts);
    end loop;
  exception when invalid_text_representation or invalid_parameter_value or datatype_mismatch
            or numeric_value_out_of_range or invalid_datetime_format then
    return jsonb_build_object('error', 'invalid_filters');
  end;

  -- top_count מסביר סדר לפי ציון ("באותו ציון, ולכן קודם מי שירדו במחיר"). בחיפוש
  -- החופשי הסדר אחר, ולכן הוא אינו נשלח, וה-CRM אינו מציג את ההסבר.
  if cardinality(v_res) = 1 then
    return v_res[1] - 'top_count';
  end if;

  -- מכירה והשכרה יחד: מאחדים לפי אותו סדר (התאמה מלאה, ואז החדשה)
  v_ok := array(select r from unnest(v_res) r where r ->> 'status' = 'ok');
  if cardinality(v_ok) = 0 then
    if exists (select 1 from unnest(v_res) r where r ->> 'status' = 'none') then
      return jsonb_build_object('status', 'none', 'total', 0,
        'stock', (select sum(coalesce((r ->> 'stock')::int, 0)) from unnest(v_res) r),
        'area_unverified', (select sum(coalesce((r ->> 'area_unverified')::int, 0)) from unnest(v_res) r),
        'area_unverified_names', coalesce((select jsonb_agg(distinct n) from unnest(v_res) r,
                                           jsonb_array_elements(coalesce(r -> 'area_unverified_names', '[]'::jsonb)) n), '[]'::jsonb));
    end if;
    return v_res[1];
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'total', (select sum((r ->> 'total')::int) from unnest(v_ok) r),
    'top_score', (select max((r ->> 'top_score')::int) from unnest(v_ok) r),
    'area_unverified', (select sum(coalesce((r ->> 'area_unverified')::int, 0)) from unnest(v_res) r),
    'area_unverified_names', coalesce((select jsonb_agg(distinct n) from unnest(v_res) r,
                                       jsonb_array_elements(coalesce(r -> 'area_unverified_names', '[]'::jsonb)) n), '[]'::jsonb),
    'features_ignored', coalesce((select jsonb_agg(distinct f) from unnest(v_ok) r,
                                  jsonb_array_elements(r -> 'features_ignored') f), '[]'::jsonb),
    'items', (select coalesce(jsonb_agg(x.it order by x.full desc, x.seen desc nulls last, x.score desc), '[]'::jsonb)
                from (select it, ((it ->> 'score')::int >= 100) as full, (it ->> 'first_seen_at')::timestamptz as seen,
                             (it ->> 'score')::int as score
                        from unnest(v_ok) r, jsonb_array_elements(r -> 'items') it
                       order by 2 desc, 3 desc nulls last, 4 desc
                       limit least(greatest(coalesce(p_limit, 20), 1), 20)) x));
end $$;
comment on function public._board_search_core(uuid, jsonb, int) is
  'חיפוש חופשי בלוחות שבאוויר, ל-CRM (agent_board_search) ולגבריאלה (service_role): כרטיס זמני ב-_board_matches_core, בלי סף ציון, התאמה מלאה קודם ובתוכה החדשה. בלי סוג עסקה - מכירה והשכרה. docs/listing-inventory.md';
revoke all on function public._board_search_core(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public._board_search_core(uuid, jsonb, int) to service_role;

-- העטיפה לדפדפן: אותה חתימה ואותן הרשאות. סוג עסקה נשאר חובה במסך.
create or replace function public.agent_board_search(p_filters jsonb, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agent uuid := public.current_agent_id();
begin
  if v_agent is null then
    return null;
  end if;
  if coalesce(p_filters ->> 'deal_type', '') not in ('sale', 'rent') then
    return jsonb_build_object('error', 'invalid_filters');
  end if;
  return public._board_search_core(v_agent, p_filters, p_limit);
end $$;
comment on function public.agent_board_search(jsonb, int) is
  'חיפוש חופשי במלאי הלוחות ל-CRM: עטיפה של _board_search_core, רק לסוכן/ת מחובר/ת. docs/listing-inventory.md';
revoke all on function public.agent_board_search(jsonb, int) from public, anon, authenticated;
grant execute on function public.agent_board_search(jsonb, int) to authenticated, service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר ומפרסם (הסקיל whats-new).
select public.crm_update_propose(
  'board-search-newest',
  'חיפוש בלוחות: החדשות קודם, ו"הכול" עובד',
  E'ב"חיפוש בלוחות" ובשאלה לגבריאלה על מודעות מיד 2 ומדלן, התוצאות זהות עכשיו ובאותו סדר.\n\n• קודם המודעות שעונות על כל מה שביקשת, מהחדשה לישנה, ואחריהן אלה שעונות על חלק\n• "הכול (מגורים)" בסוג הנכס מחזיר עכשיו מודעות (עד היום הוא החזיר "אין")\n• כשאין מודעה מתאימה, גבריאלה מציעה להרחיב ואומרת כמה מודעות יש, למשל במחיר קצת גבוה יותר או בחדר אחד פחות',
  'all',
  'accClients');
