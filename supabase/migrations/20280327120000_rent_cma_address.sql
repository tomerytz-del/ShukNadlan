-- ============================================================================
-- דוח CMA לשכירות לכתובת או לשכונה, ודוח המכר לכתובת - לכל המסלולים בתשלום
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
-- **הגייט:** PROFESSIONAL ו-Elite (‏mid/premium), כמו הדוח לנכס במערכת - החלטת
-- תומר (18.12.2026): דוח CMA למכירה ולהשכרה, לנכס ולכתובת, בכל מסלול בתשלום.
-- לכן גם agent_cma_report_address (דוח המכר לכתובת, עד כאן Elite בלבד) מועתקת
-- כאן במלואה מ-20271105130000 עם הגייט החדש (סעיף 5). שאילתת העסקאות לפי כתובת
-- (agent_market_deals_lookup) נשארת ב-Elite.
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

  -- אותו גייט של agent_cma_report_address: מסלול בתשלום, פעיל, ומנוי בתוקף
  select m.tier into v_tier
    from public.agency_members m
   where m.id = p_agent_id and m.active = true and m.billing_status = 'active';
  if v_tier is null or v_tier not in ('mid', 'premium') then
    return jsonb_build_object(
      'error',         'tier_required',
      'required_tier', 'mid',
      'detail',        'דוח שכירות לכל כתובת או שכונה, גם לנכס שאינו במערכת, זמין במסלולי PROFESSIONAL ו-Elite.');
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
  'דוח CMA לשכירות לכתובת או לשכונה (PROFESSIONAL ו-Elite): rent_cma_core על נכס בזיכרון. שכונה בשם (neighborhood_ids_for) או מהרחוב (listing_street_hood_id, ואז מהנקודה). בלי סוג - type_required. docs/cma.md, "דוח לשכירות".';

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
    -- דוח שכירות לכתובת או לשכונה (20280327120000)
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
  E'אפשר להפיק דוח CMA לשכירות גם לנכס שאינו במערכת: לפי כתובת או לפי שכונה. בגבריאלה - "כמה אמורה לעלות שכירות של דירת 4 חדרים ברובע יזרעאל בעפולה?", וב-CRM - "דוח CMA" > "לכתובת שאינה במערכת" > להשכרה. הדוח משווה למחירים המבוקשים במודעות שכירות דומות באתר, ביד2 ובמדלן, ולא לחוזים שנחתמו. גם דוח ה-CMA למכירה לכתובת שאינה במערכת זמין עכשיו ב-PROFESSIONAL, ולא רק ב-Elite.',
  'all',
  'cmaAddress');

-- ---------------------------------------------------------------------------
-- 5. דוח המכר לכתובת - לכל המסלולים בתשלום. העתק מלא של 20271105130000, ורק
--    הגייט (Elite → mid/premium), ה-detail וההערה שונו.
-- ---------------------------------------------------------------------------
create or replace function public.agent_cma_report_address(
  p_agent_id      uuid,
  p_city          text,
  p_street        text,
  p_house_number  text,
  p_property_type text    default 'דירה',
  p_rooms         numeric default null,
  p_size_sqm      numeric default null,
  p_floor         integer default null,
  p_price         numeric default null,
  p_features      text[]  default null,
  p_lat           double precision default null,
  p_lng           double precision default null,
  p_gush          text    default null,
  p_helka         text    default null,
  p_plot_sqm      numeric default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_tier      text;
  v_city      text := nullif(btrim(coalesce(p_city, '')), '');
  v_street    text := nullif(btrim(coalesce(p_street, '')), '');
  v_num       text := nullif(btrim(coalesce(p_house_number, '')), '');
  -- בלי סוג: מסיקים מהעסקאות בחלקה של הכתובת, ואם אי אפשר - שואלים (20271105130000)
  v_type      text := nullif(btrim(coalesce(p_property_type, '')), '');
  v_pdeals    integer;
  v_pfloor    integer;
  v_parea     numeric;
  v_st_n      integer;
  v_st_house  integer;
  v_land_use  text;
  v_gush      integer := public.land_parcel_num(p_gush);
  v_helka     integer := public.land_parcel_num(p_helka);
  v_lat       double precision := p_lat;
  v_lng       double precision := p_lng;
  v_precision text := case when p_lat is not null and p_lng is not null then 'geocoded' end;
  v_loc       jsonb;
  v_parcel    jsonb;
  v_po        record;
  v_in_layer  boolean := false;
  v_plot      numeric := nullif(p_plot_sqm, 0);
  v_plot_src  text := case when nullif(p_plot_sqm, 0) is not null then 'agent' end;
  v_address   text;
  v_prop      public.properties;
  v_r         jsonb;
begin
  if p_agent_id is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;

  -- מסלול בתשלום (PROFESSIONAL או Elite), פעיל, ומנוי בתוקף (20280327120000)
  select m.tier into v_tier
    from public.agency_members m
   where m.id = p_agent_id and m.active = true and m.billing_status = 'active';

  if v_tier is null or v_tier not in ('mid', 'premium') then
    return jsonb_build_object(
      'error',         'tier_required',
      'required_tier', 'mid',
      'detail',        'דוח CMA לכל כתובת, גם לנכס שאינו במערכת, זמין במסלולי PROFESSIONAL ו-Elite.');
  end if;

  if v_type is not null and public.property_type_class(v_type) is null then
    return jsonb_build_object('error', 'unknown_property_type',
      'detail', 'סוג הנכס "' || v_type || '" אינו מוכר לדוח. אפשר: דירה, דירת גן, פנטהאוז, בית פרטי, דו משפחתי, חנות, משרד, מגרש.');
  end if;

  -- גוש/חלקה: החלקה בשכבה של מפ"י נותנת מיקום, יישוב ושטח מגרש - גם כשלא
  -- נמכר בה כלום (20271105090000)
  if v_gush is not null and v_helka is not null then
    select po.lat, po.lng, po.legal_area, po.locality_name
      into v_po
      from public.parcels_open po
     where po.gush = v_gush and po.helka = v_helka and po.gush_suffix = 0;
    v_in_layer := found;
    if not v_in_layer and v_street is null then
      return jsonb_build_object('error', 'parcel_not_found',
        'detail', 'גוש ' || v_gush || ' חלקה ' || v_helka || ' אינם בשכבת החלקות של המרכז למיפוי ישראל. '
                  || 'כדאי לבדוק את המספרים מול הנסח - ספרות שהתחלפו הן הטעות הנפוצה.');
    end if;
    v_parcel := jsonb_build_object('gush', v_gush::text, 'helka', v_helka::text);
    if v_in_layer then
      v_city := coalesce(v_city, v_po.locality_name);
      if v_plot is null and v_po.legal_area > 0 then
        v_plot := v_po.legal_area; v_plot_src := 'parcel';
      end if;
      if (v_lat is null or v_lng is null) and v_po.lat is not null and v_po.lng is not null then
        v_lat := v_po.lat; v_lng := v_po.lng; v_precision := 'parcel';
      end if;
    end if;
  elsif v_city is null or v_street is null then
    return jsonb_build_object('error', 'address_required',
      'detail', 'צריך עיר ורחוב (ועדיף מספר בית), או גוש וחלקה, כדי להפיק דוח לכתובת.');
  end if;

  -- מיקום: מה שהקורא כבר מצא (גאוקוד), ואם אין - מהמסד
  if (v_lat is null or v_lng is null) and v_city is not null and v_street is not null then
    v_loc := public.cma_locate_address(v_city, v_street, v_num);
    v_lat := (v_loc->>'lat')::double precision;
    v_lng := (v_loc->>'lng')::double precision;
    v_precision := v_loc->>'precision';
  end if;

  -- הבניין: גוש/חלקה שנמסרו, ואם לא - מעסקאות שנרשמו בכתובת
  if v_parcel is null and v_num is not null and v_street is not null then
    v_parcel := public.address_parcel_from_deals(v_city, v_street, v_num);
  end if;

  -- סוג שלא נמסר (20271105130000). עד כאן הוא נפל ל"דירה", ובית צמוד קרקע
  -- ברחוב האגוז בעפולה הושווה ל-134 דירות: חציון 1.18 מיליון מול 2.9 של
  -- הבתים בסביבה. **לא מנחשים** - בבניין עם עסקאות בקומות יכולים לשבת גם
  -- פנטהאוז ודירת גן, והדוח של כל אחד מהם שונה. חוזרת שאלה אחת, עם שני רמזים:
  --   - העסקאות בחלקה של הכתובת, באותו כלל של cma_deal_pool: עסקה עם קומה =
  --     בניין; כולן בלי קומה בחלקה עד 1,500 מ"ר = בית.
  --   - הייעוד, אם המידע התכנוני של החלקה כבר נשמר אצלנו (planning_lookups,
  --     property_planning_info - נשמרים מהדפדפן; GovMap אסור בשרת).
  --     "מגורים א" הוא בדרך כלל צמודי קרקע, אבל זה רמז ולא החלטה.
  if v_type is null then
    if v_parcel is not null then
      select count(*), count(*) filter (where nullif(btrim(o.floor), '') is not null)
        into v_pdeals, v_pfloor
        from public.market_deals_official o
       where public.land_parcel_num(o.gush)  = public.land_parcel_num(v_parcel->>'gush')
         and public.land_parcel_num(o.helka) = public.land_parcel_num(v_parcel->>'helka');
      select po.legal_area into v_parea
        from public.parcels_open po
       where po.gush  = public.land_parcel_num(v_parcel->>'gush')
         and po.helka = public.land_parcel_num(v_parcel->>'helka')
         and po.gush_suffix = 0;
      select u.land_use into v_land_use
        from (
          select l.land_use_designation as land_use, l.looked_up_at as at
            from public.planning_lookups l
           where public.land_parcel_num(l.gush::text)  = public.land_parcel_num(v_parcel->>'gush')
             and public.land_parcel_num(l.helka::text) = public.land_parcel_num(v_parcel->>'helka')
             and l.land_use_designation is not null
          union all
          select i.land_use_designation, null
            from public.property_planning_info i
           where public.land_parcel_num(i.gush::text)  = public.land_parcel_num(v_parcel->>'gush')
             and public.land_parcel_num(i.helka::text) = public.land_parcel_num(v_parcel->>'helka')
             and i.land_use_designation is not null
        ) u
       order by u.at desc nulls last
       limit 1;
    end if;
    if v_street is not null and v_city is not null then
      select count(*),
             count(*) filter (where nullif(btrim(o.floor), '') is null
                                and not exists (select 1 from public.market_deals_official o2
                                                 where o2.gush = o.gush and o2.helka = o.helka
                                                   and o2.id <> o.id))
        into v_st_n, v_st_house
        from public.market_deals_official o
       where public.city_name_key(o.city) = public.city_name_key(v_city)
         and public.street_name_key(o.street) = public.street_name_key(v_street);
    end if;
    return jsonb_build_object('error', 'type_required',
      'detail', 'צריך לדעת את סוג הנכס - הדוח משווה לנכסים מאותו סוג.',
      'parcel_hint', case
        when v_pfloor > 0 then 'building'
        when v_pdeals > 0 and (v_parea is null or v_parea <= 1500) then 'house'
      end,
      'parcel_area', v_parea,
      'land_use', v_land_use,
      'street_deals', coalesce(v_st_n, 0),
      'street_house_like', coalesce(v_st_house, 0));
  end if;

  -- מגרש של בית בכתובת: השטח הרשום של החלקה שלו
  if v_plot is null and v_parcel is not null and public.property_kind(v_type) = 'house' then
    select po.legal_area into v_plot
      from public.parcels_open po
     where po.gush = public.land_parcel_num(v_parcel->>'gush')
       and po.helka = public.land_parcel_num(v_parcel->>'helka')
       and po.gush_suffix = 0
       and po.legal_area > 0;
    if v_plot is not null then v_plot_src := 'parcel'; end if;
  end if;

  v_address := coalesce(btrim(v_street || ' ' || coalesce(v_num, '')),
                        'גוש ' || v_gush || ' חלקה ' || v_helka);

  -- הנכס בזיכרון. בלי id: הליבה מטפלת ב-null (is distinct from), ושום
  -- שורה לא נכתבת. ‏deal_type תמיד sale - המאגר הוא מאגר מכר.
  v_prop := jsonb_populate_record(null::public.properties, jsonb_build_object(
    'agent_id',      p_agent_id,
    'title',         v_type || ', ' || v_address,
    'city',          v_city,
    'street',        v_street,
    'house_number',  v_num,
    'address',       v_address,
    'property_type', v_type,
    'deal_type',     'sale',
    'price',         nullif(p_price, 0),
    'rooms',         nullif(p_rooms, 0),
    'size_sqm',      nullif(p_size_sqm, 0),
    'floor',         p_floor,
    'features',      to_jsonb(coalesce(p_features, '{}'::text[])),
    'lat',           v_lat,
    'lng',           v_lng
  ));

  v_r := public.cma_report_core(p_agent_id, v_prop);
  v_r := public.cma_house_context(v_r, v_plot, v_plot_src);
  v_r := public.cma_report_finish(v_r, v_parcel->>'gush', v_parcel->>'helka');

  -- הדוח אומר שהוא דוח לכתובת, ועד כמה המיקום מדויק
  return jsonb_set(
    jsonb_set(v_r, '{subject}', (v_r->'subject') || jsonb_build_object(
      'source',            'address',
      'street',            v_street,
      'house_number',      v_num,
      'floor',             p_floor,
      'gush',              v_parcel->>'gush',
      'helka',             v_parcel->>'helka',
      'plot_sqm',          case when public.property_kind(v_type) = 'house' then v_plot end,
      'location_precision', v_precision,
      'nearest_house_number', v_loc->>'nearest_house_number')),
    '{data_coverage}', (v_r->'data_coverage') || jsonb_build_object(
      'location_precision', v_precision));
end;
$$;

comment on function public.agent_cma_report_address(uuid, text, text, text, text, numeric, numeric, integer, numeric, text[], double precision, double precision, text, text, numeric) is
  'דוח CMA לכתובת או לגוש/חלקה, גם לנכס שאינו במערכת. PROFESSIONAL ו-Elite (20280327120000). סוג שלא נמסר - מהחלקה של הכתובת, ואחרת type_required (20271105130000). docs/cma.md';

revoke all on function public.agent_cma_report_address(uuid, text, text, text, text, numeric, numeric, integer, numeric, text[], double precision, double precision, text, text, numeric) from public, anon, authenticated;
grant execute on function public.agent_cma_report_address(uuid, text, text, text, text, numeric, numeric, integer, numeric, text[], double precision, double precision, text, text, numeric) to service_role;
