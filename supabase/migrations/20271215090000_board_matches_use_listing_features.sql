-- ============================================================================
-- התאמות הלוחות (יד2 / מדלן): המאפיינים שהמודעה ציינה נכנסים לדירוג
--
-- הבעיה: מודעת לוח נכנסה למנוע עם features = {}. לקוח/ה שדורש/ת ממ"ד, מעלית
-- ומרפסת קיבל/ה את כל המודעות באותו ציון, והסדר ביניהן נקבע רק לפי ירידת
-- מחיר ומחיר למ"ר. ההתאמה הייתה בפועל לפי עיר, סוג, חדרים ומחיר בלבד.
--
-- מה משתנה: מ-20271214090000 המלאי שומר ב-listing_inventory.features מה
-- שהמודעה ציינה, בקודים של properties.features. client_board_matches מעבירה
-- את המערך למנוע כמאפייני הנכס, ולכן client_property_match מדרג בעצמו:
--   * דרישת חובה שהמודעה ציינה: בלי קנס.
--   * דרישת חובה שהמודעה לא ציינה: 8 נקודות פחות לכל אחת (עד 24), כמו קודם.
--   * העדפה (preferred_features) שהמודעה ציינה: 4 נקודות יותר (עד 12).
-- כלומר מודעה שציינה את מה שהלקוח/ה ביקש/ה עולה לראש הרשימה.
--
-- מה לא משתנה: מודעה שלא ציינה מאפיין אינה נפסלת. הלוח מדווח רק על תיבה
-- שסומנה, ולכן ריק הוא "לא צוין" ולא "אין"; סינון קשיח היה מעלים את כל מדלן
-- (שאין לו מאפיינים במלאי) ואת כל מודעה שהמפרסם לא טרח לסמן. לכן המנוע
-- מקבל ויתור על דרישות החובה, ומה שלא צוין רק יורד בציון.
--
-- אותו נכס בשני הלוחות: העותק שהוסתר ככפילות תורם את המאפיינים שלו לשורה
-- שמוצגת.
--
-- מה חוזר: לכל מודעה features_matched (ביקשו וצוין), features_unverified
-- (חובה שלא צוינה, לוודא במודעה) ו-condition. features_ignored שבראש
-- התשובה הוא עכשיו רק מה שלפחות אחת מהמודעות המוצגות לא ציינה, וריק כשאין
-- מה לוודא. הצרכנים: גבריאלה (board-listings.ts) וכרטיס הלקוח/ה ב-CRM.
--
-- client_board_matches מוחלפת כולה. הבסיס הוא 20271211130000, והגוף שם זהה
-- לפרודקשן (md5(prosrc) = 30a73e77567a1e57504c72ce32ab1246, נבדק 2.12.2026).
-- העטיפות (agent_client_board_matches, _for_agent) לא משתנות.
-- docs/listing-inventory.md
-- ============================================================================

-- החיפוש ההפוך של אותו נכס בלוח השני (מי מצביע אליי).
create index if not exists listing_inventory_duplicate_of_idx
  on public.listing_inventory (duplicate_of) where duplicate_of is not null;

create or replace function public.client_board_matches(
  p_client public.agent_clients,
  p_limit int default 5,
  p_waive_features text[] default '{}'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit   int := least(greatest(coalesce(p_limit, 5), 1), 20);
  v_min     int := 50;   -- אותו סף של match_properties_for_client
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
  if cardinality(coalesce(p_client.cities, '{}'::text[])) = 0 then
    return jsonb_build_object('status', 'no_city');
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_city_ids
    from unnest(p_client.cities) c(name), unnest(public.city_ids_for_name(c.name)) x;

  select count(*)::int into v_stock
    from public.listing_inventory i
   where i.removed_at is null
     and i.deal_type = p_client.deal_type
     and i.city_id = any (v_city_ids);
  if v_stock = 0 then
    return jsonb_build_object('status', 'unavailable');
  end if;

  with cand as (
    -- סינון זול לפני המנוע: אותם גבולות מחיר של השער שלו, כדי לא להריץ
    -- אותו על מודעות שהוא ידחה ממילא.
    select i.id, i.source, i.city, i.city_id, i.deal_type, i.rooms, i.price, i.size_sqm,
           i.floor, i.neighborhood, i.url, i.no_broker, i.first_seen_at,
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
  ),
  typed as (
    -- סוג שאין לו סיווג (משק, בניין, חניה, מסחרי) אינו נכס מגורים ואינו מגרש:
    -- הוא לא נכנס. ומגרש רק למי שביקש מגרש.
    select c.* from cand c
     where c.kind is not null
       and (c.kind <> 'land' or v_wants_land)
       and (c.kind = 'land' or p_client.category = 'residential')
  ),
  hoods as (
    -- שם השכונה שבמודעה -> מזהה, פעם אחת לכל שם, ורק כשהכרטיס מבקש שכונה
    select h.city, h.neighborhood, public.neighborhood_ids_for(h.city, h.neighborhood) as ids
      from (select distinct c.city, c.neighborhood from typed c
             where p_client.neighborhood_id is not null and c.neighborhood is not null) h
  ),
  scored as (
    select c.*, m.score, m.reasons,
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
          'neighborhood_id', case
              when h.ids is null or cardinality(h.ids) = 0 then null
              when p_client.neighborhood_id = any (h.ids) then p_client.neighborhood_id
              else h.ids[1] end,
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
             order by p.score desc,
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
    return jsonb_build_object('status', 'none', 'total', 0);
  end if;
  return v_out;
end $$;
