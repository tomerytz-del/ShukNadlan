-- דוח שכירות לכל העיר, בלי רחוב ובלי שכונה
--
-- סוכן ביקש מגבריאלה "כמה עולה שכירות של 4 חדרים בנוף הגליל". הכלי החזיר
-- address_required, וגבריאלה התנצלה ש"טעתה" ושאלה על רחוב או שכונה. כשנמסרה
-- שכונה (הר יונה), לא היו בה מספיק מודעות, והדוח עלה לעיר כולה. כלומר הדרישה
-- חסמה בדיוק את הדוח שבסוף הופק.
--
-- rent_cma_core כבר מתנהלת נכון בלי שכונה: שלב השכונה מוצא 0 מודעות
-- (same_hood שקר), והסולם מתחיל מהעיר. לכן השינוי היחיד הוא בתנאי: עיר
-- חובה, רחוב ושכונה לא. העתק מלא של 20280327120000 חוץ מהתנאי ומהנוסח שלו.
-- דוח המכירה לכתובת (cma_report_address) נשאר עם רחוב: עסקאות מכירה
-- נבדלות בין שכונות יותר מכדי שממוצע עירוני יהיה הערכה לנכס.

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

  -- בלי רחוב ושכונה: דוח לכל העיר (20280331100000)
  if v_city is null then
    return jsonb_build_object('error', 'address_required',
      'detail', 'צריך לפחות עיר כדי להפיק דוח שכירות.');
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
  elsif v_street is not null then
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
  'דוח CMA לשכירות לכתובת, לשכונה או לכל העיר (PROFESSIONAL ו-Elite): rent_cma_core על נכס בזיכרון. שכונה בשם (neighborhood_ids_for) או מהרחוב (listing_street_hood_id, ואז מהנקודה). בלי סוג - type_required. docs/cma.md, "דוח לשכירות".';

revoke all on function public.agent_rent_cma_address(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.agent_rent_cma_address(uuid, jsonb) to service_role;
