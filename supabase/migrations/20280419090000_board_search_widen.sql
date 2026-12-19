-- חיפוש בלוחות: "אין" עם הצעה להרחיב גם ב-CRM, ומהר יותר (בקשת תומר, 19.12.2026).
--
-- עד כאן ההרחבות נבנו בגבריאלה בלבד (boardWidenOptions ב-board-listings.ts), בארבע
-- קריאות נוספות למסד, וה-CRM אמר "אין" בלי הצעה. מעכשיו הן במסד, אחת ל-CRM ולגבריאלה:
--
--   _board_widen_variants(filters)  מה אפשר להרחיב, דבר אחד בכל פעם (כל העיר במקום
--                                   השכונה, מחיר +15%, חדר אחד פחות, כל סוגי המגורים)
--   _board_search_widen(agent, f)   כמה מודעות בכל הרחבה, בקריאה אחת למסד (במקום ארבע
--                                   קריאות של גבריאלה). המדידה שמאחורי זה - בגוף הפונקציה.
--   _board_search_base              הגוף של _board_search_core מ-20280411090000, בלי שינוי
--   _board_search_core              עטיפה: filters.widen = true, ו"אין" - מוסיפה widen
--
-- סוג מסחרי אינו כאן: המנוע מדרג מגורים ומגרש בלבד, וגבריאלה מחפשת אותו בשאילתה הישירה
-- ומרחיבה שם (boardWidenOptions, רק למסחרי). docs/listing-inventory.md.

create or replace function public._board_search_base(p_agent uuid, p_filters jsonb, p_limit int default 20)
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
comment on function public._board_search_base(uuid, jsonb, int) is
  'הגוף של החיפוש החופשי בלוחות (20280411090000). קוראים ל-_board_search_core, שמוסיפה את ההרחבות. docs/listing-inventory.md';
revoke all on function public._board_search_base(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public._board_search_base(uuid, jsonb, int) to service_role;

-- מה אפשר להרחיב: דבר אחד בכל הרחבה, כדי שיהיה ברור מה עושה את ההבדל. filters הוא
-- הסינון אחרי ההרחבה, כדי שהמסך והבוט יחפשו בו כמו שהוא.
create or replace function public._board_widen_variants(p_filters jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  f       jsonb := coalesce(p_filters, '{}'::jsonb);
  v_out   jsonb := '[]'::jsonb;
  v_rent  boolean;
  v_max   numeric;
  v_step  numeric;
  v_up    numeric;
  v_min_r numeric;
  v_max_r numeric;
begin
  if jsonb_typeof(f) is distinct from 'object' then
    return v_out;
  end if;
  v_rent := f ->> 'deal_type' = 'rent';
  if (jsonb_typeof(f -> 'neighborhood_id') = 'string')
     or (jsonb_typeof(f -> 'neighborhood_ids') = 'array' and jsonb_array_length(f -> 'neighborhood_ids') > 0)
     or nullif(btrim(coalesce(f ->> 'neighborhood_text', '')), '') is not null
     or (jsonb_typeof(f -> 'street_words') = 'array' and jsonb_array_length(f -> 'street_words') > 0) then
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', 'area', 'change', 'בכל העיר ולא רק בשכונה או ברחוב',
      'filters', f - 'neighborhood_id' - 'neighborhood_ids' - 'neighborhood_text' - 'street_words'));
  end if;
  v_max := case when jsonb_typeof(f -> 'max_price') = 'number' then (f ->> 'max_price')::numeric end;
  if v_max > 0 then
    -- שכירות בעשרות שקלים לא מעוגלת לעשרת אלפים. בלי סוג עסקה - לפי גודל המחיר.
    v_step := case when v_rent or (f ->> 'deal_type' is null and v_max < 20000) then 100 else 10000 end;
    v_up := ceil(v_max * 1.15 / v_step) * v_step;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', 'price',
      'change', 'מחיר עד ' || to_char(v_up, 'FM999,999,999,990') || ' ₪' || case when v_rent then ' לחודש' else '' end,
      'filters', f || jsonb_build_object('max_price', v_up)));
  end if;
  v_min_r := case when jsonb_typeof(f -> 'min_rooms') = 'number' then (f ->> 'min_rooms')::numeric end;
  v_max_r := case when jsonb_typeof(f -> 'max_rooms') = 'number' then (f ->> 'max_rooms')::numeric end;
  if v_min_r > 1 then
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', 'rooms', 'change', 'מ-' || trim_scale(v_min_r - 1)::text || ' חדרים',
      'filters', f || jsonb_build_object('min_rooms', v_min_r - 1)));
  elsif v_max_r > 0 then
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', 'rooms', 'change', 'עד ' || trim_scale(v_max_r + 1)::text || ' חדרים',
      'filters', f || jsonb_build_object('max_rooms', v_max_r + 1)));
  end if;
  if jsonb_typeof(f -> 'property_types') = 'array' and jsonb_array_length(f -> 'property_types') > 0 then
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', 'types', 'change', 'כל סוגי המגורים', 'filters', f - 'property_types'));
  end if;
  return v_out;
end $$;
comment on function public._board_widen_variants(jsonb) is
  'ההרחבות של חיפוש בלוחות שלא מצא: דבר אחד בכל הרחבה, עם השם בעברית והסינון שאחריה. docs/listing-inventory.md';
revoke all on function public._board_widen_variants(jsonb) from public, anon, authenticated;
grant execute on function public._board_widen_variants(jsonb) to service_role;

-- כמה מודעות בכל הרחבה. רק מה שמוצא, מהגדולה לקטנה. ריק כשאין מה להרחיב.
-- כל הרחבה היא ריצה של המנוע עם limit 1. נוסה גם "הרחבה מלאה" אחת (כל השינויים
-- יחד) וספירה על המודעות שלה בלבד, ונמדדה איטית יותר: בעפולה 0.39 שנ' לריצה המלאה
-- מול 0.29 לארבע ההרחבות יחד (19.12.2026), כי הרחבה בתוך שכונה זולה והמלאה היא כל העיר.
--
-- תקציב זמן: ההרחבות רצות באותה פקודה כמו החיפוש, ולכן תחת אותו statement_timeout
-- (‏8 שנ' ל-authenticated ב-CRM). ביטול על timeout אינו נתפס ב-plpgsql, והוא היה מפיל
-- גם את ה"אין" עצמו. לכן הרחבה רצה רק אם הצפי שלה (הריצה הארוכה עד כה, כולל החיפוש
-- עצמו - p_spent) נכנס ב-4 שנ' מתחילת החיפוש. חיפוש רחב בכמה ערים מקבל פחות הצעות,
-- ולא שגיאה.
create or replace function public._board_search_widen(p_agent uuid, p_filters jsonb, p_spent interval default interval '0')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_budget constant interval := interval '4 seconds';
  v_spent interval := coalesce(p_spent, interval '0');
  v_est interval := coalesce(p_spent, interval '0');
  v_t0 timestamptz;
  v_run interval;
  v jsonb;
  r jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  for v in select x from jsonb_array_elements(public._board_widen_variants(p_filters)) x loop
    exit when v_spent + v_est > v_budget;
    v_t0 := clock_timestamp();
    r := public._board_search_base(p_agent, v -> 'filters', 1);
    v_run := clock_timestamp() - v_t0;
    v_spent := v_spent + v_run;
    v_est := greatest(v_est, v_run);
    if r ->> 'status' = 'ok' and (r ->> 'total')::int > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'key', v ->> 'key', 'change', v ->> 'change', 'count', (r ->> 'total')::int, 'filters', v -> 'filters'));
    end if;
  end loop;
  return coalesce((select jsonb_agg(e order by (e ->> 'count')::int desc) from jsonb_array_elements(v_out) e), '[]'::jsonb);
end $$;
comment on function public._board_search_widen(uuid, jsonb, interval) is
  'כמה מודעות בלוחות בכל הרחבה של חיפוש שלא מצא (_board_widen_variants), ריצה של המנוע לכל הרחבה, בתקציב של 4 שנ'' מתחילת החיפוש (p_spent). docs/listing-inventory.md';
revoke all on function public._board_search_widen(uuid, jsonb, interval) from public, anon, authenticated;
grant execute on function public._board_search_widen(uuid, jsonb, interval) to service_role;

-- אותה חתימה ואותן הרשאות. filters.widen = true: על "אין" מצורף widen.
create or replace function public._board_search_core(p_agent uuid, p_filters jsonb, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  v_t0 timestamptz := clock_timestamp();
  r jsonb;
begin
  if jsonb_typeof(f) = 'object' then
    f := f - 'widen';
  end if;
  r := public._board_search_base(p_agent, f, p_limit);
  -- stock = 0: אין מודעות בעיר ובמקורות בכלל, ושום הרחבה (היא אינה משנה עיר, עסקה
  -- או מקור) לא תמצא. לא מריצים אותן לחינם.
  if r ->> 'status' = 'none' and coalesce((r ->> 'stock')::int, 1) > 0 and (p_filters ->> 'widen') = 'true' then
    r := r || jsonb_build_object('widen', public._board_search_widen(p_agent, f, clock_timestamp() - v_t0));
  end if;
  return r;
end $$;
comment on function public._board_search_core(uuid, jsonb, int) is
  'חיפוש חופשי בלוחות שבאוויר, ל-CRM (agent_board_search) ולגבריאלה (service_role). filters.widen = true: על "אין" מצורפות ההרחבות עם מספר המודעות (_board_search_widen). docs/listing-inventory.md';
revoke all on function public._board_search_core(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public._board_search_core(uuid, jsonb, int) to service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר ומפרסם (הסקיל whats-new).
select public.crm_update_propose(
  'board-search-widen',
  'חיפוש בלוחות: במקום "אין", הצעה להרחיב',
  E'כשחיפוש בלוחות יד 2 ומדלן לא מוצא מודעה, המסך מציע עכשיו להרחיב, כמו גבריאלה.\n\n• כל הצעה משנה דבר אחד: מחיר קצת גבוה יותר, חדר אחד פחות או כל סוגי המגורים\n• ליד כל הצעה מופיע כמה מודעות יש בה\n• לחיצה על ההצעה מעדכנת את הסינון ומחפשת שוב',
  'all',
  'accClients');
