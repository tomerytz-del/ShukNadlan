-- אזור ההטמעה: לידים ידניים (סוכנים ומשרדים שעוד לא במערכת) וחיוג מוקלט אליהם.
-- docs/csm-adoption.md, "לידים ידניים".
--
-- ליד של הטמעה הוא לא ליד של הפלטפורמה (leads) ולא סוכן/ת (agency_members): הוא
-- מי שאשת הצוות פוגשת לפני שנרשם/ה. נכתב רק ב-csm_prospect_save, והחיוג אליו
-- (twilio-voice?task=csm-click2call) משייך אליו את ההקלטה ב-csm_calls.prospect_id.
-- מספר חופשי שחויג בלי ליד נקלט כליד (_csm_prospect_for_phone), כדי שלהקלטה יהיה בית.

create table if not exists public.csm_prospects (
  id          uuid primary key default gen_random_uuid(),
  name        text check (name is null or char_length(name) <= 120),
  phone_e164  text,
  email       text check (email is null or char_length(email) <= 200),
  office      text check (office is null or char_length(office) <= 160),
  notes       text check (notes is null or char_length(notes) <= 2000),
  status      text not null default 'new'
              check (status in ('new', 'contacted', 'meeting', 'joined', 'dropped')),
  source      text not null default 'manual' check (source in ('manual', 'dial')),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint csm_prospects_identified check (name is not null or phone_e164 is not null)
);

create unique index if not exists csm_prospects_phone_key
  on public.csm_prospects (phone_e164) where phone_e164 is not null;
create index if not exists csm_prospects_created_idx on public.csm_prospects (created_at desc);

comment on table public.csm_prospects is
  'לידים ידניים של צוות ההטמעה, לפני ההצטרפות. נכתבת רק ב-csm_prospect_save / _csm_prospect_for_phone. docs/csm-adoption.md';

alter table public.csm_prospects enable row level security;
revoke all on table public.csm_prospects from anon;
revoke all on table public.csm_prospects from authenticated;
grant select, delete on table public.csm_prospects to authenticated;
grant all on table public.csm_prospects to service_role;

drop policy if exists "csm team reads prospects" on public.csm_prospects;
create policy "csm team reads prospects" on public.csm_prospects for select to authenticated
  using (public.current_is_csm());
drop policy if exists "csm team deletes prospects" on public.csm_prospects;
create policy "csm team deletes prospects" on public.csm_prospects for delete to authenticated
  using (public.current_is_csm());

alter table public.csm_calls
  add column if not exists prospect_id uuid references public.csm_prospects(id) on delete set null;
create index if not exists csm_calls_prospect_idx on public.csm_calls (prospect_id) where prospect_id is not null;

-- מספר ישראלי שמותר לחייג אליו: קווי (2,3,4,8,9), נייד (5x) ו-VoIP (7x). לא 1-700/1-800/1-900.
create or replace function public.csm_dialable_msisdn(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select n from (select public.normalize_msisdn(p_phone) as n) x
   where n ~ '^972([23489][0-9]{7}|5[0-9]{8}|7[0-9]{8})$';
$$;
revoke all on function public.csm_dialable_msisdn(text) from public, anon, authenticated;
grant execute on function public.csm_dialable_msisdn(text) to authenticated, service_role;

create or replace function public.csm_prospect_save(
  p_id uuid, p_name text, p_phone text, p_email text, p_office text, p_notes text, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone  text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email  text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_office text := nullif(btrim(coalesce(p_office, '')), '');
  v_notes  text := nullif(btrim(coalesce(p_notes, '')), '');
  v_status text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'new');
  v_e164   text;
  v_other  uuid;
  v_id     uuid;
begin
  if not public.current_is_csm() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- ליד שנוצר מחיוג יכול להישאר בלי שם, כל עוד יש לו טלפון
  if char_length(coalesce(v_name, '')) > 120 or (v_name is null and v_phone is null) then
    return jsonb_build_object('error', 'invalid_name');
  end if;
  if v_status not in ('new', 'contacted', 'meeting', 'joined', 'dropped') then
    return jsonb_build_object('error', 'invalid_status');
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200) then
    return jsonb_build_object('error', 'invalid_email');
  end if;
  if char_length(coalesce(v_office, '')) > 160 or char_length(coalesce(v_notes, '')) > 2000 then
    return jsonb_build_object('error', 'too_long');
  end if;
  if v_phone is not null then
    v_e164 := public.csm_dialable_msisdn(v_phone);
    if v_e164 is null then
      return jsonb_build_object('error', 'invalid_phone');
    end if;
    if exists (select 1 from public.agency_members m where m.phone_e164 = v_e164) then
      return jsonb_build_object('error', 'phone_is_agent');
    end if;
    if exists (select 1 from public.csm_staff s where s.phone_e164 = v_e164) then
      return jsonb_build_object('error', 'phone_is_staff');
    end if;
    select id into v_other from public.csm_prospects where phone_e164 = v_e164 and id is distinct from p_id;
    if v_other is not null then
      return jsonb_build_object('error', 'phone_taken', 'id', v_other);
    end if;
  end if;

  begin
  if p_id is null then
    insert into public.csm_prospects (name, phone_e164, email, office, notes, status, created_by)
    values (v_name, v_e164, v_email, v_office, v_notes, v_status, auth.uid())
    returning id into v_id;
  else
    update public.csm_prospects
       set name = v_name, phone_e164 = v_e164, email = v_email, office = v_office,
           notes = v_notes, status = v_status, updated_at = now()
     where id = p_id
    returning id into v_id;
    if v_id is null then
      return jsonb_build_object('error', 'not_found');
    end if;
  end if;
  exception when unique_violation then
    return jsonb_build_object('error', 'phone_taken');
  end;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;
revoke all on function public.csm_prospect_save(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.csm_prospect_save(uuid, text, text, text, text, text, text) to authenticated;

-- חיוג למספר חופשי: ליד קיים באותו מספר, או ליד חדש (source = 'dial'). service_role בלבד (twilio-voice).
create or replace function public._csm_prospect_for_phone(p_phone text, p_name text, p_uid uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e164 text := public.csm_dialable_msisdn(p_phone);
  v_id   uuid;
begin
  if v_e164 is null then return null; end if;
  select id into v_id from public.csm_prospects where phone_e164 = v_e164;
  if v_id is not null then return v_id; end if;
  insert into public.csm_prospects (name, phone_e164, source, created_by)
  values (nullif(btrim(coalesce(p_name, '')), ''), v_e164, 'dial', p_uid)
  on conflict (phone_e164) where phone_e164 is not null do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.csm_prospects where phone_e164 = v_e164;
  end if;
  return v_id;
end;
$$;
revoke all on function public._csm_prospect_for_phone(text, text, uuid) from public, anon, authenticated;
grant execute on function public._csm_prospect_for_phone(text, text, uuid) to service_role;
