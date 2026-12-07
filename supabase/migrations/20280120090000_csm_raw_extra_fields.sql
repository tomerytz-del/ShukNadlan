-- ============================================================================
-- מאגר הטלפונים של ההטמעה: כל עמודה בקובץ נשמרת ומוצגת בכרטיס
--
-- עד היום העלאה שמרה שש עמודות מזוהות (טלפון, שם, משרד, עיר, מייל, הערות), וכל עמודה אחרת
-- בקובץ נזרקה בשקט. ב-7.12.2026 עלו 287 מספרים בלי עיר אחת, כי כותרת העמודה לא זוהתה.
--
-- 1. csm_raw_contacts.extra - מערך [{k: כותרת העמודה, v: הערך}] לפי סדר העמודות בקובץ
--    (מערך ולא אובייקט: jsonb ממיין מפתחות, והסדר של הקובץ הוא מה שהמנהלת מכירה).
-- 2. csm_raw_import שומרת אותו, ו**משלימה פרטים חסרים למספר שכבר במאגר** (העלאה חוזרת של אותו
--    קובץ): ממלאת רק שדה ריק, ומוסיפה רק זוג (כותרת, ערך) שעוד אין. לא דורסת מה שנכתב ביד.
--    ההשלמה נרשמת (csm_raw_import_fills), ו"ביטול ההעלאה" מחזיר אותה.
-- 3. csm_raw_promote מעבירה את הפרטים הנוספים להערות של המתעניין/ת.
-- docs/csm-adoption.md, "מאגר טלפונים ותור חיוג".
-- ============================================================================

alter table public.csm_raw_contacts add column if not exists extra jsonb;

-- ניקוי: עד 30 זוגות, כותרת עד 60 תווים וערך עד 500, בלי ריקים
create or replace function public._csm_raw_extra(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select nullif(coalesce(jsonb_agg(jsonb_build_object('k', s.k, 'v', s.v) order by s.ord), '[]'::jsonb), '[]'::jsonb)
    from (select left(btrim(t.e->>'k'), 60) as k, left(btrim(t.e->>'v'), 500) as v, t.ord
            from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end)
                 with ordinality as t(e, ord)
           where jsonb_typeof(t.e) = 'object'
             and btrim(coalesce(t.e->>'k', '')) <> '' and btrim(coalesce(t.e->>'v', '')) <> ''
           order by t.ord limit 30) s;
$$;
revoke all on function public._csm_raw_extra(jsonb) from public, anon, authenticated;
grant execute on function public._csm_raw_extra(jsonb) to service_role;

-- מיזוג: הקיים קודם, ומהחדש נוסף כל זוג (כותרת, ערך) שעוד אין - כך העלאה חוזרת של אותו קובץ לא משכפלת,
-- ועמודה אחרת באותה כותרת ("עמודה 3" בשני קבצים בלי כותרות) לא נבלעת. עד 30 גם אחרי המיזוג.
create or replace function public._csm_raw_extra_merge(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select nullif(coalesce(jsonb_agg(l.e order by l.src, l.ord), '[]'::jsonb), '[]'::jsonb)
    from (select d.e, d.src, d.ord
            from (select distinct on (u.e->>'k', u.e->>'v') u.e, u.src, u.ord
                    from (select t.e, 0 as src, t.ord
                            from jsonb_array_elements(coalesce(p_old, '[]'::jsonb)) with ordinality as t(e, ord)
                          union all
                          select t.e, 1, t.ord
                            from jsonb_array_elements(coalesce(p_new, '[]'::jsonb)) with ordinality as t(e, ord)) u
                   order by u.e->>'k', u.e->>'v', u.src, u.ord) d
           order by d.src, d.ord limit 30) l;
$$;
revoke all on function public._csm_raw_extra_merge(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public._csm_raw_extra_merge(jsonb, jsonb) to service_role;

-- מה כל העלאה השלימה בכרטיסים קיימים - כדי ש"ביטול ההעלאה" יחזיר גם את זה
alter table public.csm_raw_imports add column if not exists filled int not null default 0;
create table if not exists public.csm_raw_import_fills (
  batch_id     uuid not null references public.csm_raw_imports(id) on delete cascade,
  raw_id       uuid not null references public.csm_raw_contacts(id) on delete cascade,
  set_fields   jsonb not null default '{}'::jsonb,   -- השדות שהיו ריקים ומולאו: {city: "עפולה"}
  extra_before jsonb,
  extra_after  jsonb,
  primary key (batch_id, raw_id)
);
alter table public.csm_raw_import_fills enable row level security;
-- נקראת ונכתבת רק מתוך csm_raw_import / csm_raw_import_undo (SECURITY DEFINER)
revoke all on table public.csm_raw_import_fills from public, anon, authenticated;
grant all on table public.csm_raw_import_fills to service_role;

-- ---------------------------------------------------------------------------
-- העלאה: p_rows = [{phone, name, office, city, email, notes, extra: [{k, v}]}], עד 5,000.
-- p_commit=false - רק דוח; true - נכתב. fill = מספרים שכבר במאגר ויש בקובץ פרט שחסר להם
-- (בדוח - כמה יושלמו; אחרי כתיבה - כמה הושלמו).
-- ---------------------------------------------------------------------------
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

  -- מספר שכבר במאגר: מכל השורות שלו בקובץ (הערך הראשון שאינו ריק בכל שדה), ורק מה שחסר בכרטיס
  drop table if exists pg_temp.csm_raw_fill;
  create temp table csm_raw_fill on commit drop as
  select x.id,
         case when x.name   is null then g.f_name   end as s_name,
         case when x.office is null then g.f_office end as s_office,
         case when x.city   is null then g.f_city   end as s_city,
         case when x.email  is null then g.f_email  end as s_email,
         case when x.notes  is null then g.f_notes  end as s_notes,
         x.extra as extra_before, m.extra as extra_after
    from (select e164,
                 (array_agg(f_name   order by line) filter (where f_name   is not null))[1] as f_name,
                 (array_agg(f_office order by line) filter (where f_office is not null))[1] as f_office,
                 (array_agg(f_city   order by line) filter (where f_city   is not null))[1] as f_city,
                 (array_agg(f_email  order by line) filter (where f_email  is not null))[1] as f_email,
                 (array_agg(f_notes  order by line) filter (where f_notes  is not null))[1] as f_notes,
                 jsonb_agg(f_extra order by line) filter (where f_extra is not null) as extras
            from pg_temp.csm_raw_imp where kind = 'raw' group by e164) g
    join public.csm_raw_contacts x on x.phone_e164 = g.e164
   cross join lateral (
     select public._csm_raw_extra_merge(x.extra, (
       select jsonb_agg(b.e order by a.ord, b.ord)
         from jsonb_array_elements(coalesce(g.extras, '[]'::jsonb)) with ordinality as a(arr, ord),
              jsonb_array_elements(a.arr) with ordinality as b(e, ord))) as extra) m
   where (x.name is null and g.f_name is not null) or (x.office is null and g.f_office is not null)
      or (x.city is null and g.f_city is not null) or (x.email is null and g.f_email is not null)
      or (x.notes is null and g.f_notes is not null)
      or m.extra is distinct from x.extra;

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
      from pg_temp.csm_raw_imp where kind = 'ok'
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

-- ביטול העלאה: נמחקות רק שורות שעוד לא נגעו בהן, ופרט שההעלאה השלימה חוזר לקדמותו -
-- אלא אם שונה מאז ביד (אז הוא נשאר).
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
    returning 1)
  select count(*) into v_rev from rev;
  delete from public.csm_raw_import_fills where batch_id = p_batch;
  update public.csm_raw_imports set undone_at = now() where id = p_batch;
  return jsonb_build_object('success', true, 'removed', v_n, 'kept', v_kept, 'reverted', v_rev);
end;
$$;
revoke all on function public.csm_raw_import_undo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_import_undo(uuid, uuid) to authenticated, service_role;

-- העברה לצנרת: הפרטים הנוספים מהקובץ נכנסים להערות של המתעניין/ת ("כותרת: ערך" בשורה)
create or replace function public.csm_raw_promote(p_id uuid, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._csm_actor(p_staff_id);
  v       public.csm_raw_contacts%rowtype;
  v_pid   uuid;
  v_extra text;
begin
  if v_actor is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v from public.csm_raw_contacts where id = p_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v.prospect_id is not null then return jsonb_build_object('success', true, 'prospect_id', v.prospect_id, 'already', true); end if;
  if exists (select 1 from public.csm_suppression where phone_e164 = v.phone_e164) then
    return jsonb_build_object('error', 'suppressed');
  end if;
  if exists (select 1 from public.agency_members where phone_e164 = v.phone_e164) then
    return jsonb_build_object('error', 'agent');
  end if;
  select id into v_pid from public.csm_prospects where phone_e164 = v.phone_e164;
  if v_pid is null then
    select string_agg((t.e->>'k') || ': ' || (t.e->>'v'), E'\n' order by t.ord) into v_extra
      from jsonb_array_elements(coalesce(v.extra, '[]'::jsonb)) with ordinality as t(e, ord);
    insert into public.csm_prospects (name, phone_e164, email, office, notes, status, source, created_by)
    values (v.name, v.phone_e164, v.email, v.office,
            left(concat_ws(E'\n', 'מהמאגר: ' || v.source, nullif(v.city, ''), v.notes, v_extra), 2000),
            'contacted', 'manual', nullif(v_actor, '00000000-0000-0000-0000-000000000000'))
    on conflict (phone_e164) where phone_e164 is not null do nothing
    returning id into v_pid;
    if v_pid is null then select id into v_pid from public.csm_prospects where phone_e164 = v.phone_e164; end if;
  end if;
  update public.csm_raw_contacts
     set status = 'promoted', prospect_id = v_pid, next_action_at = null, last_outcome = 'interested',
         last_contact_at = now(), updated_at = now()
   where id = p_id;
  -- השיחות המוקלטות עם המספר עוברות עם המתעניין/ת
  update public.csm_calls set prospect_id = v_pid where raw_id = p_id and agent_id is null and prospect_id is null;
  return jsonb_build_object('success', true, 'prospect_id', v_pid);
end;
$$;
revoke all on function public.csm_raw_promote(uuid, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_promote(uuid, uuid) to authenticated, service_role;
