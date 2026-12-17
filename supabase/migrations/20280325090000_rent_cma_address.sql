-- ============================================================================
-- דוח CMA לשכירות לכתובת או לשכונה (Elite)
--
-- ## מה היה
--
-- הדוח לשכירות (20280324090000) רץ רק על נכס שהסוכן/ת כבר הכניס/ה למערכת.
-- "כמה אמורה לעלות שכירות של דירת 4 חדרים ברובע יזרעאל בעפולה?" לא קיבלה דוח:
-- גבריאלה רק חיפשה מודעות והציגה אותן, בלי חציון ובלי כפתור.
--
-- ## מה כאן
--
-- ‏agent_rent_cma_address - אותה ליבה (rent_cma_core) על נכס שנבנה בזיכרון, כמו
-- שדוח המכר לכתובת (agent_cma_report_address) מריץ את cma_report_core. מקבלת עיר
-- ו**רחוב או שכונה**:
--   - שכונה בשם: neighborhood_ids_for (שם, כינוי, "רובע" בסדר הפוך). שם שלא זוהה
--     חוזר neighborhood_not_found עם רשימת השכונות בעיר, כדי שגבריאלה תשאל.
--   - רחוב: השכונה מהעסקאות ברחוב (listing_street_hood_id - אותו כלל שמשייך מודעות
--     בלוח), ואם אין - מהנקודה (גאוקוד שהקורא נתן, או cma_locate_address).
--     בלי שכונה הדוח מתחיל מהעיר.
-- סוג הנכס אינו מנוחש (אותו כלל של 20271105130000): בלי סוג - type_required.
--
-- **הגייט:** Elite, כמו הדוח לכתובת למכירה - זו אותה שורה במחירון ("דוח CMA לכל
-- כתובת, גם לנכס שאינו במערכת"). על נכס במערכת הדוח לשכירות נשאר ב-PROFESSIONAL.
--
-- ה-CRM: rent_cma_report_address (הטופס), ו-cma_link_share עם deal_type = 'rent'
-- בכתובת. הבקשה היא jsonb אחת בשלושתם, כדי שהדוח בקישור יחושב מאותם שדות כמו
-- הדוח שעל המסך.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. הליבה לכתובת / שכונה
-- ---------------------------------------------------------------------------
-- הבקשה היא jsonb אחת לשלושת הצרכנים (גבריאלה, הטופס, הקישור): city, neighborhood,
-- street, house_number, property_type, rooms, size_sqm, monthly_rent, rent_per_sqm,
-- lat, lng. שדה חדש נכנס כאן בלבד.
create or replace function public.agent_rent_cma_address(p_agent_id uuid, p_req jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tier     text;
  v_city     text := nullif(btrim(coalesce(p_req->>'city', '')), '');
  v_hood_in  text := nullif(btrim(coalesce(p_req->>'neighborhood', '')), '');
  v_street   text := nullif(btrim(coalesce(p_req->>'street', '')), '');
  v_num      text := nullif(btrim(coalesce(p_req->>'house_number', '')), '');
  v_type     text := nullif(btrim(coalesce(p_req->>'property_type', '')), '');
  v_rooms    numeric := nullif(nullif(p_req->>'rooms', '')::numeric, 0);
  v_monthly  numeric := nullif(nullif(p_req->>'monthly_rent', '')::numeric, 0);
  v_per_sqm  numeric := nullif(nullif(p_req->>'rent_per_sqm', '')::numeric, 0);
  v_city_id  uuid;
  v_hood_id  uuid;
  v_ids      uuid[];
  v_lat      double precision := nullif(p_req->>'lat', '')::double precision;
  v_lng      double precision := nullif(p_req->>'lng', '')::double precision;
  v_loc      jsonb;
  v_size     numeric := nullif(nullif(p_req->>'size_sqm', '')::numeric, 0);
  v_prop     public.properties;
  v_r        jsonb;
begin
  if p_agent_id is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;
  if jsonb_typeof(p_req) is distinct from 'object' then
    return jsonb_build_object('error', 'bad_request');
  end if;

  -- אותו גייט של agent_cma_report_address: Elite, פעיל, ומנוי בתוקף
  select m.tier into v_tier
    from public.agency_members m
   where m.id = p_agent_id and m.active = true and m.billing_status = 'active';
  if v_tier is distinct from 'premium' then
    return jsonb_build_object(
      'error',         'tier_required',
      'required_tier', 'premium',
      'detail',        'דוח שכירות לכל כתובת או שכונה, גם לנכס שאינו במערכת, זמין במסלול Elite.');
  end if;

  if v_city is null or (v_street is null and v_hood_in is null) then
    return jsonb_build_object('error', 'address_required',
      'detail', 'צריך עיר, ורחוב או שכונה, כדי להפיק דוח שכירות.');
  end if;
  v_city_id := public.city_id_for_name(v_city);
  if v_city_id is null then
    return jsonb_build_object('error', 'city_not_found',
      'detail', 'היישוב "' || v_city || '" לא נמצא. כדאי לבדוק את השם.');
  end if;
  select c.name into v_city from public.cities c where c.id = v_city_id;

  if v_type is null then
    return jsonb_build_object('error', 'type_required',
      'detail', 'צריך לדעת את סוג הנכס - הדוח משווה לנכסים מאותו סוג: דירה, דירת גן, פנטהאוז, בית פרטי, או נכס מסחרי (חנות, משרד, מחסן, מבנה תעשייה).');
  end if;

  if v_hood_in is not null then
    v_ids := public.neighborhood_ids_for(v_city, v_hood_in);
    if v_ids is null then
      return jsonb_build_object('error', 'neighborhood_not_found',
        'detail', 'השכונה "' || v_hood_in || '" לא זוהתה ב' || v_city || '.',
        'neighborhoods', (select coalesce(jsonb_agg(n.name order by n.name), '[]'::jsonb)
                            from public.neighborhoods n
                           where n.city_id = v_city_id
                             and not coalesce(n.is_planned, false)));
    end if;
    -- כינוי משותף לכמה שכונות: אין שכונה אחת להשוות בה, והדוח מתחיל מהעיר
    if cardinality(v_ids) = 1 then
      v_hood_id := v_ids[1];
    end if;
  else
    v_hood_id := public.listing_street_hood_id(v_city, v_street);
    if v_hood_id is null and (v_lat is null or v_lng is null) then
      v_loc := public.cma_locate_address(v_city, v_street, v_num);
      v_lat := (v_loc->>'lat')::double precision;
      v_lng := (v_loc->>'lng')::double precision;
    end if;
    if v_hood_id is null and v_lat is not null and v_lng is not null then
      v_hood_id := public.neighborhood_for_city_point(v_city_id, v_city, v_lat, v_lng);
    end if;
  end if;

  -- הנכס בזיכרון. המחיר כמו בשורת נכס אמיתית: חודשי, או למ"ר עם price_total
  -- (המחיר כפול השטח) - כך rent_cma_core קוראת אותו בלי ענף משלה.
  v_prop.deal_type      := 'rent';
  v_prop.status         := 'active';
  v_prop.property_type  := v_type;
  v_prop.title          := v_type || ' להשכרה';
  v_prop.city           := v_city;
  v_prop.city_id        := v_city_id;
  v_prop.neighborhood_id := v_hood_id;
  v_prop.street         := v_street;
  v_prop.address        := nullif(concat_ws(' ', v_street, v_num), '');
  v_prop.rooms          := v_rooms;
  v_prop.size_sqm       := v_size;
  if v_monthly is not null then
    v_prop.price       := v_monthly;
    v_prop.price_total := v_monthly;
  elsif v_per_sqm is not null then
    v_prop.price       := v_per_sqm;
    v_prop.price_unit  := 'sqm';
    v_prop.price_total := round(v_per_sqm * v_size);
  end if;

  v_r := public.rent_cma_core(p_agent_id, v_prop);
  if v_r ? 'error' then
    return v_r;
  end if;
  return jsonb_set(v_r, '{subject,source}', '"address"', true);
end;
$$;

comment on function public.agent_rent_cma_address(uuid, jsonb) is
  'דוח CMA לשכירות לכתובת או לשכונה (Elite): rent_cma_core על נכס בזיכרון. שכונה בשם (neighborhood_ids_for) או מהרחוב (listing_street_hood_id, ואז מהנקודה). בלי סוג - type_required. docs/cma.md, "דוח לשכירות".';

revoke all on function public.agent_rent_cma_address(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.agent_rent_cma_address(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 2. הטופס ב-CRM: הסוכן/ת המחובר/ת
-- ---------------------------------------------------------------------------
create or replace function public.rent_cma_report_address(p_request jsonb)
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
    return jsonb_build_object('error', 'no_matching_agent_profile');
  end if;
  return public.agent_rent_cma_address(v_agent, p_request);
end;
$$;

revoke all on function public.rent_cma_report_address(jsonb) from public, anon;
grant execute on function public.rent_cma_report_address(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. הקישור: cma_link_share עם deal_type = 'rent' בכתובת. העתק מלא של
--    20270824090000 עם ענף אחד.
-- ---------------------------------------------------------------------------
create or replace function public.cma_link_share(
  p_property_id    uuid  default null,
  p_address        jsonb default null,
  p_feature_labels jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_agent  uuid := public.current_agent_id();
  v_rep    jsonb;
  v_labels jsonb;
  v_id     text;
  v_exp    timestamptz;
  v_feats  text[];
begin
  if v_agent is null then
    return jsonb_build_object('error', 'no_matching_agent_profile');
  end if;

  if p_property_id is not null then
    v_rep := public.agent_cma_report_full(v_agent, p_property_id);
  elsif jsonb_typeof(p_address) = 'object' and p_address->>'deal_type' = 'rent' then
    -- דוח שכירות לכתובת או לשכונה (20280325090000)
    v_rep := public.agent_rent_cma_address(v_agent, p_address);
  elsif jsonb_typeof(p_address) = 'object' then
    if jsonb_typeof(p_address->'features') = 'array' then
      select array_agg(x) into v_feats from jsonb_array_elements_text(p_address->'features') x;
    end if;
    v_rep := public.agent_cma_report_address(v_agent,
      p_address->>'city', p_address->>'street', nullif(p_address->>'house_number', ''),
      coalesce(nullif(p_address->>'property_type', ''), 'דירה'),
      nullif(p_address->>'rooms', '')::numeric,
      nullif(p_address->>'size_sqm', '')::numeric,
      nullif(p_address->>'floor', '')::integer,
      nullif(p_address->>'price', '')::numeric,
      v_feats,
      nullif(p_address->>'lat', '')::double precision,
      nullif(p_address->>'lng', '')::double precision);
  else
    return jsonb_build_object('error', 'bad_request');
  end if;

  if v_rep is null or jsonb_typeof(v_rep) <> 'object' then
    return jsonb_build_object('error', 'report_failed');
  end if;
  if v_rep ? 'error' then
    return v_rep;
  end if;

  if jsonb_typeof(v_rep->'subject') = 'object' then
    select coalesce(jsonb_object_agg(f, p_feature_labels->>f), '{}'::jsonb)
      into v_labels
      from jsonb_array_elements_text(
             case when jsonb_typeof(v_rep#>'{subject,features}') = 'array'
                  then v_rep#>'{subject,features}' else '[]'::jsonb end) f
     where jsonb_typeof(p_feature_labels->f) = 'string'
       and char_length(p_feature_labels->>f) between 1 and 60;
    v_rep := jsonb_set(v_rep, '{subject,feature_labels}', v_labels, true);
  end if;

  v_id := public.cma_link_create(v_agent, v_rep, p_property_id);
  if v_id is null then
    return jsonb_build_object('error', 'link_limit',
      'detail', 'לא ניתן ליצור קישור כרגע - אפשר עד 40 קישורים לדוח ביום. בינתיים אפשר לשמור את הדוח כ-PDF.');
  end if;
  select expires_at into v_exp from public.cma_links where id = v_id;
  return jsonb_build_object('id', v_id, 'expires_at', v_exp);
end;
$$;

comment on function public.cma_link_share(uuid, jsonb, jsonb) is
  'קישור לדוח CMA מה-CRM (/cma?k=). הדוח מחושב מחדש במסד (cma_report / cma_report_address / rent_cma_report_address), לא מתקבל מהדפדפן. docs/cma.md.';

revoke all on function public.cma_link_share(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.cma_link_share(uuid, jsonb, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. "מה חדש" - טיוטה בלבד; רק תומר מפרסם (הסקיל whats-new)
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'rent-cma-address',
  'דוח שכירות לכל כתובת או שכונה',
  E'אפשר להפיק דוח CMA לשכירות גם לנכס שאינו במערכת: לפי כתובת או לפי שכונה. בגבריאלה - "כמה אמורה לעלות שכירות של דירת 4 חדרים ברובע יזרעאל בעפולה?", וב-CRM - "דוח CMA" > "לכתובת שאינה במערכת" > להשכרה. הדוח משווה למחירים המבוקשים במודעות שכירות דומות באתר, ביד2 ובמדלן, ולא לחוזים שנחתמו. במסלול Elite.',
  'all',
  'cmaAddress');
