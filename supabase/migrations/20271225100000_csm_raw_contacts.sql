-- ============================================================================
-- מאגר הטלפונים הגולמי של צוות ההטמעה, רשימת "לא לפנות", ותור החיוג
-- (בקשת תומר, 3.12.2026; docs/csm-adoption.md, "מאגר טלפונים"; הסקיל csm-prospecting).
--
-- 1. csm_raw_contacts - מספרים שהיא רוצה לפנות אליהם ועוד אינם מתעניינים (csm_prospects).
--    טלפון אחד לשורה (ייחודי), מקור (חובה לפי חוק הגנת הפרטיות - מאיפה הגיע המספר), סטטוס,
--    ניסיונות ומועד הפעולה הבאה - שממנו נבנה תור החיוג.
-- 2. csm_raw_imports - כל העלאה (קובץ, הדבקה, גבריאלה) היא אצווה, ואפשר לבטל אותה.
-- 3. csm_suppression - "לא לפנות". נבדקת בכל כתיבה למאגר, בהעברה לצנרת ובחיוג (twilio-voice).
--    מספר שנכנס לכאן לא חוזר, גם בהעלאה חוזרת של אותו קובץ.
-- 4. csm_calls.raw_id - שיחה מוקלטת עם מספר מהמאגר נרשמת עליו, בלי להפוך אותו למתעניין.
--
-- הכתיבה רק בפונקציות (current_is_csm(), או service_role לגבריאלה עם p_staff_id - כמו
-- _csm_agent_note_add_as). הצוות קורא ישירות (RLS). אידמפוטנטית.
-- ============================================================================

create table if not exists public.csm_raw_imports (
  id          uuid primary key default gen_random_uuid(),
  source      text not null check (char_length(source) between 1 and 200),
  file_name   text check (file_name is null or char_length(file_name) <= 200),
  channel     text not null default 'upload' check (channel in ('upload', 'paste', 'whatsapp')),
  total       int not null default 0,
  added       int not null default 0,
  report      jsonb,
  undone_at   timestamptz,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.csm_raw_contacts (
  id              uuid primary key default gen_random_uuid(),
  phone_e164      text not null,
  name            text check (name is null or char_length(name) <= 120),
  office          text check (office is null or char_length(office) <= 160),
  city            text check (city is null or char_length(city) <= 80),
  email           text check (email is null or char_length(email) <= 200),
  notes           text check (notes is null or char_length(notes) <= 2000),
  source          text not null check (char_length(source) between 1 and 200),
  batch_id        uuid references public.csm_raw_imports(id) on delete set null,
  status          text not null default 'new'
                  check (status in ('new', 'no_answer', 'callback', 'not_relevant', 'wrong_number', 'do_not_contact', 'promoted')),
  attempts        int not null default 0,
  last_outcome    text,
  last_contact_at timestamptz,
  next_action_at  timestamptz,
  prospect_id     uuid references public.csm_prospects(id) on delete set null,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists csm_raw_contacts_phone_key on public.csm_raw_contacts (phone_e164);
create index if not exists csm_raw_contacts_queue_idx on public.csm_raw_contacts (status, next_action_at);
create index if not exists csm_raw_contacts_batch_idx on public.csm_raw_contacts (batch_id);

create table if not exists public.csm_suppression (
  phone_e164  text primary key,
  reason      text check (reason is null or char_length(reason) <= 300),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

comment on table public.csm_raw_contacts is
  'מאגר הטלפונים הגולמי של צוות ההטמעה. נכתב רק בפונקציות csm_raw_*. docs/csm-adoption.md';
comment on table public.csm_suppression is
  'לא לפנות: נבדק בכל כתיבה למאגר, בהעברה לצנרת ובחיוג. docs/csm-adoption.md';

alter table public.csm_raw_imports  enable row level security;
alter table public.csm_raw_contacts enable row level security;
alter table public.csm_suppression  enable row level security;

revoke all on table public.csm_raw_imports  from public, anon, authenticated;
revoke all on table public.csm_raw_contacts from public, anon, authenticated;
revoke all on table public.csm_suppression  from public, anon, authenticated;
grant select on table public.csm_raw_imports  to authenticated;
grant select on table public.csm_raw_contacts to authenticated;
grant select on table public.csm_suppression  to authenticated;
grant all on table public.csm_raw_imports  to service_role;
grant all on table public.csm_raw_contacts to service_role;
grant all on table public.csm_suppression  to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'csm_raw_contacts' and policyname = 'csm team reads raw contacts') then
    create policy "csm team reads raw contacts" on public.csm_raw_contacts for select to authenticated using (public.current_is_csm());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'csm_raw_imports' and policyname = 'csm team reads raw imports') then
    create policy "csm team reads raw imports" on public.csm_raw_imports for select to authenticated using (public.current_is_csm());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'csm_suppression' and policyname = 'csm team reads suppression') then
    create policy "csm team reads suppression" on public.csm_suppression for select to authenticated using (public.current_is_csm());
  end if;
end $$;

-- שיחה מוקלטת עם מספר מהמאגר (twilio-voice, ‏raw=<id>)
alter table public.csm_calls add column if not exists raw_id uuid references public.csm_raw_contacts(id) on delete set null;
create index if not exists csm_calls_raw_idx on public.csm_calls (raw_id) where raw_id is not null;

-- ---------------------------------------------------------------------------
-- מי פועל/ת: בדפדפן auth.uid(); מגבריאלה (service_role) - אשת הצוות הפעילה לפי p_staff_id.
-- null = אין הרשאה.
-- ---------------------------------------------------------------------------
create or replace function public._csm_actor(p_staff_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  if public.current_is_csm() then
    return coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  end if;
  if coalesce(auth.role(), '') = 'service_role' and p_staff_id is not null then
    select coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid) into v
      from public.csm_staff where id = p_staff_id and active;
    return v;
  end if;
  return null;
end;
$$;
revoke all on function public._csm_actor(uuid) from public, anon, authenticated;
grant execute on function public._csm_actor(uuid) to authenticated, service_role;

-- סיווג מספר לפני כתיבה: invalid / suppressed / agent / staff / prospect / raw / ok
create or replace function public._csm_raw_classify(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_e164 text := public.csm_dialable_msisdn(p_phone);
  v_id   uuid;
begin
  if v_e164 is null then return jsonb_build_object('kind', 'invalid'); end if;
  if exists (select 1 from public.csm_suppression where phone_e164 = v_e164) then
    return jsonb_build_object('kind', 'suppressed', 'e164', v_e164);
  end if;
  if exists (select 1 from public.agency_members where phone_e164 = v_e164) then
    return jsonb_build_object('kind', 'agent', 'e164', v_e164);
  end if;
  if exists (select 1 from public.csm_staff where phone_e164 = v_e164) then
    return jsonb_build_object('kind', 'staff', 'e164', v_e164);
  end if;
  select id into v_id from public.csm_prospects where phone_e164 = v_e164;
  if v_id is not null then return jsonb_build_object('kind', 'prospect', 'e164', v_e164, 'id', v_id); end if;
  select id into v_id from public.csm_raw_contacts where phone_e164 = v_e164;
  if v_id is not null then return jsonb_build_object('kind', 'raw', 'e164', v_e164, 'id', v_id); end if;
  return jsonb_build_object('kind', 'ok', 'e164', v_e164);
end;
$$;
revoke all on function public._csm_raw_classify(text) from public, anon, authenticated;
grant execute on function public._csm_raw_classify(text) to service_role;

-- ---------------------------------------------------------------------------
-- הוספה או עדכון של שורה אחת. בעדכון: שדה null נשאר כמו שהוא (לא דריסה), והטלפון לא משתנה.
-- ---------------------------------------------------------------------------
create or replace function public.csm_raw_save(
  p_id uuid, p_phone text, p_name text, p_office text, p_city text, p_email text, p_notes text,
  p_source text, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._csm_actor(p_staff_id);
  v_cls   jsonb;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_id    uuid;
begin
  if v_actor is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('error', 'invalid_email');
  end if;
  if p_id is not null then
    update public.csm_raw_contacts set
      name   = coalesce(nullif(btrim(coalesce(p_name, '')), ''), name),
      office = coalesce(nullif(btrim(coalesce(p_office, '')), ''), office),
      city   = coalesce(nullif(btrim(coalesce(p_city, '')), ''), city),
      email  = coalesce(v_email, email),
      notes  = coalesce(nullif(btrim(coalesce(p_notes, '')), ''), notes),
      updated_at = now()
     where id = p_id
    returning id into v_id;
    if v_id is null then return jsonb_build_object('error', 'not_found'); end if;
    return jsonb_build_object('success', true, 'id', v_id);
  end if;
  -- מקור חובה (חוק הגנת הפרטיות - מאיפה הגיע המספר), כמו בהעלאה ובגבריאלה
  if nullif(btrim(coalesce(p_source, '')), '') is null then
    return jsonb_build_object('error', 'source_required');
  end if;
  v_cls := public._csm_raw_classify(p_phone);
  if v_cls->>'kind' <> 'ok' then
    return jsonb_build_object('error', v_cls->>'kind', 'id', v_cls->>'id');
  end if;
  insert into public.csm_raw_contacts (phone_e164, name, office, city, email, notes, source, created_by)
  values (v_cls->>'e164', left(nullif(btrim(coalesce(p_name, '')), ''), 120), left(nullif(btrim(coalesce(p_office, '')), ''), 160),
          left(nullif(btrim(coalesce(p_city, '')), ''), 80), v_email, left(nullif(btrim(coalesce(p_notes, '')), ''), 2000),
          left(btrim(p_source), 200), nullif(v_actor, '00000000-0000-0000-0000-000000000000'))
  on conflict (phone_e164) do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('error', 'raw'); end if;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;
revoke all on function public.csm_raw_save(uuid, text, text, text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_save(uuid, text, text, text, text, text, text, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- העלאה: p_rows = [{phone, name, office, city, email, notes}], עד 5,000. p_commit=false - רק דוח
-- (מה ייכנס, כפולים, שגויים, כבר לקוח/ה, כבר מתעניין/ת, לא לפנות); true - נכתב כאצווה.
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
         end as kind
    from src s;

  select count(*) into v_total from pg_temp.csm_raw_imp;
  select jsonb_build_object('ok', 0, 'invalid', 0, 'suppressed', 0, 'agent', 0, 'staff', 0, 'prospect', 0, 'raw', 0, 'in_file', 0)
         || coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
    into v_counts
    from (select kind, count(*) n from pg_temp.csm_raw_imp group by kind) k;
  select coalesce(jsonb_agg(jsonb_build_object('line', line, 'phone', left(coalesce(row->>'phone', ''), 30),
           'name', left(coalesce(row->>'name', ''), 60), 'kind', kind) order by line), '[]'::jsonb)
    into v_issues
    from (select * from pg_temp.csm_raw_imp where kind <> 'ok' order by line limit 60) b;

  if not coalesce(p_commit, false) or (v_counts->>'ok')::int = 0 then
    return jsonb_build_object('total', v_total, 'counts', v_counts, 'issues', v_issues, 'committed', false);
  end if;

  insert into public.csm_raw_imports (source, file_name, channel, total, created_by)
  values (v_source, left(nullif(btrim(coalesce(p_file, '')), ''), 200),
          case when p_channel in ('upload', 'paste', 'whatsapp') then p_channel else 'upload' end,
          v_total, nullif(v_actor, '00000000-0000-0000-0000-000000000000'))
  returning id into v_batch;
  with ins as (
    insert into public.csm_raw_contacts (phone_e164, name, office, city, email, notes, source, batch_id, created_by)
    select e164,
           left(nullif(btrim(coalesce(row->>'name', '')), ''), 120),
           left(nullif(btrim(coalesce(row->>'office', '')), ''), 160),
           left(nullif(btrim(coalesce(row->>'city', '')), ''), 80),
           case when lower(btrim(coalesce(row->>'email', ''))) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                then left(lower(btrim(row->>'email')), 200) end,
           left(nullif(btrim(coalesce(row->>'notes', '')), ''), 2000),
           v_source, v_batch, nullif(v_actor, '00000000-0000-0000-0000-000000000000')
      from pg_temp.csm_raw_imp where kind = 'ok'
    on conflict (phone_e164) do nothing
    returning 1)
  select count(*) into v_added from ins;
  update public.csm_raw_imports
     set added = v_added, report = jsonb_build_object('counts', v_counts, 'issues', v_issues)
   where id = v_batch;
  return jsonb_build_object('total', v_total, 'counts', v_counts, 'issues', v_issues, 'committed', true,
    'batch_id', v_batch, 'added', v_added);
end;
$$;
revoke all on function public.csm_raw_import(jsonb, text, text, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_import(jsonb, text, text, text, boolean, uuid) to authenticated, service_role;

-- ביטול העלאה: נמחקות רק שורות שעוד לא נגעו בהן (סטטוס new, בלי ניסיונות)
create or replace function public.csm_raw_import_undo(p_batch uuid, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n    int;
  v_kept int;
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
  update public.csm_raw_imports set undone_at = now() where id = p_batch;
  return jsonb_build_object('success', true, 'removed', v_n, 'kept', v_kept);
end;
$$;
revoke all on function public.csm_raw_import_undo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_import_undo(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- תוצאת שיחה, והצעד הבא שנקבע ממנה:
--   no_answer      ניסיון +1; עוד יומיים (עד 3 ניסיונות, ואז בלי מועד - "לא נענה 3 פעמים")
--   busy           ניסיון +1; עוד שעתיים
--   callback       לחזור במועד p_at (חובה)
--   interested     העברה לצנרת (csm_raw_promote)
--   not_relevant / wrong_number   סגור, בלי מועד
--   do_not_contact נכנס ל-csm_suppression, סגור לתמיד
-- ---------------------------------------------------------------------------
create or replace function public.csm_raw_outcome(p_id uuid, p_outcome text, p_at timestamptz default null,
  p_note text default null, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._csm_actor(p_staff_id);
  v       public.csm_raw_contacts%rowtype;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_actor is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v from public.csm_raw_contacts where id = p_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_outcome is null or p_outcome not in ('no_answer', 'busy', 'callback', 'interested', 'not_relevant', 'wrong_number', 'do_not_contact') then
    return jsonb_build_object('error', 'invalid_outcome');
  end if;
  if v.status = 'do_not_contact' and p_outcome <> 'do_not_contact' then
    return jsonb_build_object('error', 'suppressed');
  end if;
  -- מי שכבר עבר לצנרת לא חוזר למאגר (גבריאלה מקבלת כל מזהה; המסך מסתיר את הכפתורים)
  if v.status = 'promoted' and p_outcome <> 'do_not_contact' then
    return jsonb_build_object('error', 'promoted');
  end if;
  if p_outcome = 'interested' then
    return public.csm_raw_promote(p_id, p_staff_id);
  end if;
  if p_outcome = 'callback' and (p_at is null or p_at <= now()) then
    return jsonb_build_object('error', 'invalid_time');
  end if;
  if p_outcome = 'do_not_contact' then
    insert into public.csm_suppression (phone_e164, reason, created_by)
    values (v.phone_e164, coalesce(left(v_note, 300), 'ביקש/ה לא לפנות'), nullif(v_actor, '00000000-0000-0000-0000-000000000000'))
    on conflict (phone_e164) do nothing;
    -- מי שכבר עבר/ה לצנרת: גם המתעניין/ת נסגר/ת, כדי שלא יישאר/תישאר פעיל/ה ברשימה
    update public.csm_prospects
       set status = 'dropped', updated_at = now(),
           notes = left(concat_ws(E'\n', notes, 'ביקש/ה לא לפנות'), 2000)
     where phone_e164 = v.phone_e164 and status <> 'dropped';
  end if;
  update public.csm_raw_contacts set
    attempts = attempts + case when p_outcome in ('no_answer', 'busy') then 1 else 0 end,
    last_outcome = p_outcome,
    last_contact_at = now(),
    status = case p_outcome when 'busy' then 'no_answer' else p_outcome end,
    next_action_at = case p_outcome
      when 'no_answer' then case when attempts + 1 >= 3 then null else now() + interval '2 days' end
      when 'busy' then case when attempts + 1 >= 3 then null else now() + interval '2 hours' end
      when 'callback' then p_at
      else null end,
    notes = case when v_note is null then notes
                 else left(concat_ws(E'\n', notes, to_char(now() at time zone 'Asia/Jerusalem', 'DD.MM') || ': ' || v_note), 2000) end,
    updated_at = now()
   where id = p_id
  returning * into v;
  return jsonb_build_object('success', true, 'status', v.status, 'attempts', v.attempts, 'next_action_at', v.next_action_at);
end;
$$;

-- העברה לצנרת: מתעניין/ת חדש/ה (או קיים/ת באותו טלפון), והשורה במאגר מסומנת promoted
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
    insert into public.csm_prospects (name, phone_e164, email, office, notes, status, source, created_by)
    values (v.name, v.phone_e164, v.email, v.office,
            left(concat_ws(E'\n', 'מהמאגר: ' || v.source, nullif(v.city, ''), v.notes), 2000),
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
revoke all on function public.csm_raw_outcome(uuid, text, timestamptz, text, uuid) from public, anon, authenticated;
grant execute on function public.csm_raw_outcome(uuid, text, timestamptz, text, uuid) to authenticated, service_role;

-- "לא לפנות" ישירות, למספר שאינו במאגר (למשל ביקש בשיחה נכנסת), והסרה (רק מהאזור, לא מגבריאלה)
create or replace function public.csm_suppress(p_phone text, p_reason text, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._csm_actor(p_staff_id);
  v_e164  text := public.normalize_msisdn(p_phone);
begin
  if v_actor is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_e164 is null or v_e164 !~ '^972[0-9]{8,9}$' then return jsonb_build_object('error', 'invalid'); end if;
  insert into public.csm_suppression (phone_e164, reason, created_by)
  values (v_e164, left(nullif(btrim(coalesce(p_reason, '')), ''), 300), nullif(v_actor, '00000000-0000-0000-0000-000000000000'))
  on conflict (phone_e164) do nothing;
  update public.csm_raw_contacts set status = 'do_not_contact', next_action_at = null, updated_at = now()
   where phone_e164 = v_e164;
  update public.csm_prospects
     set status = 'dropped', updated_at = now(), notes = left(concat_ws(E'\n', notes, 'ביקש/ה לא לפנות'), 2000)
   where phone_e164 = v_e164 and status <> 'dropped';
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.csm_suppress(text, text, uuid) from public, anon, authenticated;
grant execute on function public.csm_suppress(text, text, uuid) to authenticated, service_role;

create or replace function public.csm_unsuppress(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e164 text := public.normalize_msisdn(p_phone);
begin
  if not public.current_is_csm() then raise exception 'not_allowed' using errcode = '42501'; end if;
  delete from public.csm_suppression where phone_e164 = v_e164;
  update public.csm_raw_contacts set status = 'not_relevant', updated_at = now()
   where phone_e164 = v_e164 and status = 'do_not_contact';
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.csm_unsuppress(text) from public, anon, authenticated;
grant execute on function public.csm_unsuppress(text) to authenticated;

-- ---------------------------------------------------------------------------
-- דוח המשפך: מאגר ← שוחחנו ← מתעניינים ← פגישה ← הצטרפו, ושלבי ההטמעה; שיחות ואחוז מענה;
-- ולפי מקור. ספירה במסד (בלי תקרת 1,000 של PostgREST).
-- ---------------------------------------------------------------------------
create or replace function public.csm_funnel(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
begin
  if not (public.current_is_csm() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', greatest(1, least(coalesce(p_days, 30), 365)),
    'raw_total', (select count(*) from public.csm_raw_contacts),
    'raw_added', (select count(*) from public.csm_raw_contacts where created_at >= v_since),
    'raw_open', (select count(*) from public.csm_raw_contacts
                  where status = 'new' or (status in ('no_answer', 'callback') and next_action_at is not null)),
    -- תור החיוג: חדשים, ומי שמועד הפעולה שלו הגיע. "אין מענה" 3 פעמים נשאר בלי מועד ולכן מחוץ לתור
    'raw_due', (select count(*) from public.csm_raw_contacts
                 where status = 'new' or (status in ('no_answer', 'callback') and next_action_at <= now())),
    'reached', (select count(*) from public.csm_raw_contacts
                 where last_contact_at >= v_since and last_outcome in ('callback', 'interested', 'not_relevant', 'do_not_contact')),
    'promoted', (select count(*) from public.csm_raw_contacts where status = 'promoted' and last_contact_at >= v_since),
    'suppressed', (select count(*) from public.csm_suppression),
    'prospects_new', (select count(*) from public.csm_prospects where created_at >= v_since),
    'prospects_meeting', (select count(*) from public.csm_prospects where status = 'meeting'),
    'prospects_joined', (select count(*) from public.csm_prospects where status = 'joined' and updated_at >= v_since),
    'stages', (select coalesce(jsonb_object_agg(stage, n), '{}'::jsonb)
                 from (select stage, count(*) n from public.csm_agent_stage group by stage) s),
    'calls_out', (select count(*) from public.csm_calls where direction = 'outbound' and created_at >= v_since),
    'calls_answered', (select count(*) from public.csm_calls
                        where direction = 'outbound' and created_at >= v_since and call_status = 'answered'),
    'calls_in', (select count(*) from public.csm_calls where direction = 'inbound' and created_at >= v_since),
    'by_source', (select coalesce(jsonb_agg(x order by (x->>'total')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('source', source, 'total', count(*),
          'reached', count(*) filter (where last_outcome in ('callback', 'interested', 'not_relevant', 'do_not_contact')),
          'promoted', count(*) filter (where status = 'promoted'),
          'open', count(*) filter (where status = 'new' or (status in ('no_answer', 'callback') and next_action_at is not null))) x
          from public.csm_raw_contacts group by source order by count(*) desc limit 20) t)
  );
end;
$$;
revoke all on function public.csm_funnel(int) from public, anon, authenticated;
grant execute on function public.csm_funnel(int) to authenticated, service_role;
