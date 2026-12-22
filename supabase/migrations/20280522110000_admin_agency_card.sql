-- כרטיס משרד אחד למנהל/ת הפלטפורמה (docs/admin-redesign/v2-plan.md, "כרטיס משרד אחד").
--
-- עד היום כל מה שידוע על משרד היה מפוזר בחמישה מסכים (מצבת, הטמעה, מנויים,
-- סגירות, הדף הציבורי), ולחיצה על משרד בחיפוש פתחה רק את הדף הציבורי.
-- admin_agency_card מחזירה הכול בקריאה אחת: פרטי המשרד, האם הוא באוויר
-- (agency_is_live), הסוכנים הפעילים עם המסלול, הרישיון, הכניסה האחרונה, שלב
-- ההטמעה והמודעות הפעילות, ומספרי הנכסים והלידים.
--
-- **בלי טלפון, מייל ות.ז.** של הסוכנים: הכרטיס הוא תמונת מצב, ומי שצריך/ה
-- ליצור קשר עושה זאת מאזור ההטמעה, שבו זה נרשם ביומן.
--
-- ו-admin_search מחזירה מעכשיו גם agency_id לסוכנים, כדי שסוכן/ת
-- בתוצאות יפתח/תפתח את כרטיס המשרד שלו/ה. הגוף מ-20271031230000 (זהה
-- לפרודקשן ב-22.12.2026, md5 של prosrc), עם השדה בלבד. לא משנה סדר עמודות:
-- הפלט הוא jsonb.

create or replace function public.admin_agency_card(p_agency_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agency jsonb;
  v_props  jsonb;
  v_by_agent jsonb;
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  select jsonb_build_object(
           'name', a.name, 'slug', a.slug, 'city', c.name,
           'created_at', a.created_at, 'is_demo', coalesce(a.is_demo, false),
           'live', public.agency_is_live(a.id))
    into v_agency
    from public.agencies a
    left join public.cities c on c.id = a.city_id
   where a.id = p_agency_id;
  if v_agency is null then
    return null;
  end if;

  -- נכסי המשרד בקריאה אחת: הסיכום למשרד, ומודעות פעילות לכל סוכן/ת
  select jsonb_build_object('active', coalesce(sum(n_active), 0), 'total', coalesce(sum(n_total), 0)),
         coalesce(jsonb_object_agg(agent_id, n_active) filter (where agent_id is not null), '{}'::jsonb)
    into v_props, v_by_agent
    from (select p.agent_id,
                 count(*) filter (where p.status = 'active') as n_active,
                 count(*) as n_total
            from public.properties p
           where p.agency_id = p_agency_id
           group by p.agent_id) t;

  return jsonb_build_object(
    'agency', v_agency,
    -- מנהלים קודם, ואחר כך לפי ותק במשרד
    'agents', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', m.display_name, 'slug', m.slug, 'role', m.role, 'tier', m.tier,
               'paid_until', m.paid_tier_until, 'promo_ends_at', m.promo_ends_at,
               'license_ok', public.agent_license_ok(m.license_number, m.license_status),
               'joined_at', m.created_at, 'last_login_at', u.last_sign_in_at,
               'onboarding_done', m.onboarding_done_at is not null,
               'stage', s.stage,
               'active_listings', coalesce((v_by_agent ->> m.id::text)::int, 0))
             order by (m.role = 'manager') desc, m.created_at)
        from public.agency_members m
        left join auth.users u on u.id = m.user_id
        left join public.csm_agent_stage s on s.agent_id = m.id
       where m.agency_id = p_agency_id and m.active and m.released_at is null), '[]'::jsonb),
    'properties', v_props,
    'leads_30d', (
      select count(*) from public.leads l
       where l.agency_id = p_agency_id and l.created_at > now() - interval '30 days'));
end;
$$;

revoke all on function public.admin_agency_card(uuid) from public, anon, authenticated;
grant execute on function public.admin_agency_card(uuid) to authenticated;

-- admin_search - הגוף מ-20271031230000_street_key_search.sql, ועוד agency_id.
create or replace function public.admin_search(p_q text, p_limit int default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q      text := btrim(coalesce(p_q, ''));
  v_lim    int  := least(greatest(coalesce(p_limit, 6), 1), 20);
  v_like   text;
  v_key    text;
  v_digits text;
  v_out    jsonb;
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  if char_length(v_q) < 2 then
    return jsonb_build_object('q', v_q, 'counts',
      jsonb_build_object('agencies', 0, 'agents', 0, 'aprops', 0),
      'agencies', '[]'::jsonb, 'agents', '[]'::jsonb, 'aprops', '[]'::jsonb);
  end if;

  v_q := left(v_q, 80);
  -- תווי LIKE מהקלט הם טקסט ולא תבנית (כמו ב-crm_search)
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_key := public.street_name_key(v_q);
  v_digits := regexp_replace(v_q, '[^0-9]', '', 'g');

  with
  ag as (
    select a.id, a.name, a.slug, c.name as city, a.created_at as ts,
           (select count(*) from public.agency_members m
             where m.agency_id = a.id and m.active and m.released_at is null) as agents
      from public.agencies a
      left join public.cities c on c.id = a.city_id
     where a.name ilike v_like or a.slug ilike v_like or c.name ilike v_like
  ),
  am as (
    select m.id, m.display_name, m.slug, m.tier, m.role, a.name as agency, m.created_at as ts,
           m.agency_id
      from public.agency_members m
      left join public.agencies a on a.id = m.agency_id
     where m.active and m.released_at is null
       and (m.display_name ilike v_like or m.slug ilike v_like)
  ),
  pr as (
    select p.id, p.title, p.city, p.status, p.listing_number, a.name as agency,
           coalesce(p.updated_at, p.created_at) as ts,
           coalesce(p.title ilike v_like or p.street ilike v_like or p.address ilike v_like,
                    false) as x_exact
      from public.properties p
      left join public.agencies a on a.id = p.agency_id
     where p.title ilike v_like or p.address ilike v_like or p.city ilike v_like
        or p.street ilike v_like or p.street_key = v_key
        or (v_digits <> '' and p.listing_number::text = v_digits)
  )
  select jsonb_build_object(
    'q', v_q,
    'counts', jsonb_build_object(
      'agencies', (select count(*) from ag),
      'agents',   (select count(*) from am),
      'aprops',   (select count(*) from pr)),
    'agencies', coalesce((select jsonb_agg(to_jsonb(x) - 'ts' order by x.ts desc)
                          from (select * from ag order by ts desc limit v_lim) x), '[]'::jsonb),
    'agents',   coalesce((select jsonb_agg(to_jsonb(x) - 'ts' order by x.ts desc)
                          from (select * from am order by ts desc limit v_lim) x), '[]'::jsonb),
    'aprops',   coalesce((select jsonb_agg(to_jsonb(x) - 'ts' - 'x_exact' order by x.x_exact desc, x.ts desc)
                          from (select * from pr order by x_exact desc, ts desc limit v_lim) x), '[]'::jsonb)
  ) into v_out;

  return v_out;
end;
$$;

revoke all on function public.admin_search(text, int) from public, anon, authenticated;
grant execute on function public.admin_search(text, int) to authenticated;
