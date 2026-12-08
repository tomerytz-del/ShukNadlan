-- ============================================================================
-- מאגר הטלפונים: שני תיקונים מהסקירה של PR #1544 (המשך ל-20280120090000)
--
-- 1. csm_raw_import: מספר **חדש** שמופיע בכמה שורות בקובץ קיבל פרטים רק מהשורה הראשונה, ומספר שכבר
--    במאגר - מכולן. עכשיו כלל אחד (csm_raw_agg): הערך הראשון שאינו ריק בכל שדה, והפרטים הנוספים של כל השורות.
-- 2. csm_raw_import_undo: reverted ספר כל שורת השלמה, גם כשלא הוחזר בה כלום (פרט ששונה מאז ביד).
--    עכשיו נספר רק כרטיס שמשהו בו באמת חזר.
-- ============================================================================

create or replace function public.csm_raw_import(
  p_rows jsonb, p_source text, p_file text, p_channel text, p_commit boolean, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
-- בבת אחת ולא שורה-שורה: 5,000 שורות עם חמש בדיקות לכל אחת היו עוברות את תקרת הזמן של authenticated
declare
  v_actor  uuid := public._csm_actor(p_staff_id);
  v_source text := left(nullif(btrim(coalesce(p_source, '')), ''), 200);
  v_counts jsonb;
  v_issues jsonb;
  v_total  int;
  v_batch  uuid;
  v_added  int := 0;
  v_fill   int := 0;
begin
  if v_actor is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_source is null then return jsonb_build_object('error', 'source_required'); end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return jsonb_build_object('error', 'empty');
  end if;
  if jsonb_array_length(p_rows) > 5000 then return jsonb_build_object('error', 'too_many'); end if;

  drop table if exists pg_temp.csm_raw_imp;
  create temp table csm_raw_imp on commit drop as
  with src as (
    select ord::int as line, r as row, public.csm_dialable_msisdn(r->>'phone') as e164
      from jsonb_array_elements(p_rows) with ordinality as t(r, ord)
  )
  select s.line, s.row, s.e164,
         case
           when s.e164 is null then 'invalid'
           when exists (select 1 from public.csm_suppression x where x.phone_e164 = s.e164) then 'suppressed'
           when exists (select 1 from public.agency_members x where x.phone_e164 = s.e164) then 'agent'
           when exists (select 1 from public.csm_staff x where x.phone_e164 = s.e164) then 'staff'
           when exists (select 1 from public.csm_prospects x where x.phone_e164 = s.e164) then 'prospect'
           when exists (select 1 from public.csm_raw_contacts x where x.phone_e164 = s.e164) then 'raw'
           when row_number() over (partition by s.e164 order by s.line) > 1 then 'in_file'
           else 'ok'
         end as kind,
         left(nullif(btrim(coalesce(s.row->>'name', '')), ''), 120) as f_name,
         left(nullif(btrim(coalesce(s.row->>'office', '')), ''), 160) as f_office,
         left(nullif(btrim(coalesce(s.row->>'city', '')), ''), 80) as f_city,
         case when lower(btrim(coalesce(s.row->>'email', ''))) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
              then left(lower(btrim(s.row->>'email')), 200) end as f_email,
         left(nullif(btrim(coalesce(s.row->>'notes', '')), ''), 2000) as f_notes,
         public._csm_raw_extra(s.row->'extra') as f_extra
    from src s;

  -- מספר אחד = כרטיס אחד: מכל השורות שלו בקובץ, הערך הראשון שאינו ריק בכל שדה והפרטים הנוספים
  -- של כולן. אותו כלל למספר חדש ולמספר שכבר במאגר.
  drop table if exists pg_temp.csm_raw_agg;
  create temp table csm_raw_agg on commit drop as
  select g.e164, g.is_raw, g.f_name, g.f_office, g.f_city, g.f_email, g.f_notes,
         public._csm_raw_extra_merge(null, (
           select jsonb_agg(b.e order by a.ord, b.ord)
             from jsonb_array_elements(coalesce(g.extras, '[]'::jsonb)) with ordinality as a(arr, ord),
                  jsonb_array_elements(a.arr) with ordinality as b(e, ord))) as f_extra
    from (select e164, bool_or(kind = 'raw') as is_raw,
                 (array_agg(f_name   order by line) filter (where f_name   is not null))[1] as f_name,
                 (array_agg(f_office order by line) filter (where f_office is not null))[1] as f_office,
                 (array_agg(f_city   order by line) filter (where f_city   is not null))[1] as f_city,
                 (array_agg(f_email  order by line) filter (where f_email  is not null))[1] as f_email,
                 (array_agg(f_notes  order by line) filter (where f_notes  is not null))[1] as f_notes,
                 jsonb_agg(f_extra order by line) filter (where f_extra is not null) as extras
            from pg_temp.csm_raw_imp where kind in ('ok', 'in_file', 'raw') group by e164) g;

  -- מספר שכבר במאגר: רק מה שחסר בכרטיס
  drop table if exists pg_temp.csm_raw_fill;
  create temp table csm_raw_fill on commit drop as
  select x.id,
         case when x.name   is null then g.f_name   end as s_name,
         case when x.office is null then g.f_office end as s_office,
         case when x.city   is null then g.f_city   end as s_city,
         case when x.email  is null then g.f_email  end as s_email,
         case when x.notes  is null then g.f_notes  end as s_notes,
         x.extra as extra_before, m.extra as extra_after
    from pg_temp.csm_raw_agg g
    join public.csm_raw_contacts x on x.phone_e164 = g.e164
   cross join lateral (select public._csm_raw_extra_merge(x.extra, g.f_extra) as extra) m
   where g.is_raw
     and ((x.name is null and g.f_name is not null) or (x.office is null and g.f_office is not null)
       or (x.city is null and g.f_city is not null) or (x.email is null and g.f_email is not null)
       or (x.notes is null and g.f_notes is not null)
       or m.extra is distinct from x.extra);

  select count(*) into v_total from pg_temp.csm_raw_imp;
  select count(*) into v_fill from pg_temp.csm_raw_fill;
  select jsonb_build_object('ok', 0, 'invalid', 0, 'suppressed', 0, 'agent', 0, 'staff', 0, 'prospect', 0, 'raw', 0, 'in_file', 0)
         || coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
    into v_counts
    from (select kind, count(*) n from pg_temp.csm_raw_imp group by kind) k;
  select coalesce(jsonb_agg(jsonb_build_object('line', line, 'phone', left(coalesce(row->>'phone', ''), 30),
           'name', left(coalesce(row->>'name', ''), 60), 'kind', kind) order by line), '[]'::jsonb)
    into v_issues
    from (select * from pg_temp.csm_raw_imp where kind <> 'ok' order by line limit 60) b;

  if not coalesce(p_commit, false) or ((v_counts->>'ok')::int = 0 and v_fill = 0) then
    return jsonb_build_object('total', v_total, 'counts', v_counts, 'issues', v_issues, 'fill', v_fill, 'committed', false);
  end if;

  -- כל כתיבה היא אצווה, גם כשרק הושלמו פרטים: המקור נשמר, וההשלמה ניתנת לביטול
  insert into public.csm_raw_imports (source, file_name, channel, total, created_by)
  values (v_source, left(nullif(btrim(coalesce(p_file, '')), ''), 200),
          case when p_channel in ('upload', 'paste', 'whatsapp') then p_channel else 'upload' end,
          v_total, nullif(v_actor, '00000000-0000-0000-0000-000000000000'))
  returning id into v_batch;

  update public.csm_raw_contacts x
     set name = coalesce(x.name, f.s_name), office = coalesce(x.office, f.s_office),
         city = coalesce(x.city, f.s_city), email = coalesce(x.email, f.s_email),
         notes = coalesce(x.notes, f.s_notes), extra = f.extra_after, updated_at = now()
    from pg_temp.csm_raw_fill f
   where x.id = f.id;
  insert into public.csm_raw_import_fills (batch_id, raw_id, set_fields, extra_before, extra_after)
  select v_batch, f.id,
         jsonb_strip_nulls(jsonb_build_object('name', f.s_name, 'office', f.s_office, 'city', f.s_city,
           'email', f.s_email, 'notes', f.s_notes)),
         f.extra_before, f.extra_after
    from pg_temp.csm_raw_fill f;

  with ins as (
    insert into public.csm_raw_contacts (phone_e164, name, office, city, email, notes, extra, source, batch_id, created_by)
    select e164, f_name, f_office, f_city, f_email, f_notes, f_extra,
           v_source, v_batch, nullif(v_actor, '00000000-0000-0000-0000-000000000000')
      from pg_temp.csm_raw_agg where not is_raw
    on conflict (phone_e164) do nothing
    returning 1)
  select count(*) into v_added from ins;
  update public.csm_raw_imports
     set added = v_added, filled = v_fill,
         report = jsonb_build_object('counts', v_counts, 'issues', v_issues, 'fill', v_fill)
   where id = v_batch;
  return jsonb_build_object('total', v_total, 'counts', v_counts, 'issues', v_issues, 'committed', true,
    'batch_id', v_batch, 'added', v_added, 'fill', v_fill);
end;
$$;
revoke all on function public.csm_raw_import(jsonb, text, text, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_import(jsonb, text, text, text, boolean, uuid) to authenticated, service_role;

create or replace function public.csm_raw_import_undo(p_batch uuid, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n    int;
  v_kept int;
  v_rev  int;
begin
  if public._csm_actor(p_staff_id) is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.csm_raw_imports where id = p_batch) then
    return jsonb_build_object('error', 'not_found');
  end if;
  with del as (
    delete from public.csm_raw_contacts
     where batch_id = p_batch and status = 'new' and attempts = 0
       and not exists (select 1 from public.csm_calls c where c.raw_id = csm_raw_contacts.id)
    returning 1)
  select count(*) into v_n from del;
  select count(*) into v_kept from public.csm_raw_contacts where batch_id = p_batch;
  with rev as (
    update public.csm_raw_contacts x set
        name   = case when x.name   = f.set_fields->>'name'   then null else x.name   end,
        office = case when x.office = f.set_fields->>'office' then null else x.office end,
        city   = case when x.city   = f.set_fields->>'city'   then null else x.city   end,
        email  = case when x.email  = f.set_fields->>'email'  then null else x.email  end,
        notes  = case when x.notes  = f.set_fields->>'notes'  then null else x.notes  end,
        extra  = case when x.extra is not distinct from f.extra_after then f.extra_before else x.extra end,
        updated_at = now()
      from public.csm_raw_import_fills f
     where f.batch_id = p_batch and x.id = f.raw_id
       -- רק כרטיס שמשהו בו באמת חוזר: המונה reverted הוא מה שהמסך מדווח
       and (x.name = f.set_fields->>'name' or x.office = f.set_fields->>'office' or x.city = f.set_fields->>'city'
         or x.email = f.set_fields->>'email' or x.notes = f.set_fields->>'notes'
         or (x.extra is not distinct from f.extra_after and f.extra_after is distinct from f.extra_before))
    returning 1)
  select count(*) into v_rev from rev;
  delete from public.csm_raw_import_fills where batch_id = p_batch;
  update public.csm_raw_imports set undone_at = now() where id = p_batch;
  return jsonb_build_object('success', true, 'removed', v_n, 'kept', v_kept, 'reverted', v_rev);
end;
$$;
revoke all on function public.csm_raw_import_undo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_import_undo(uuid, uuid) to authenticated, service_role;
