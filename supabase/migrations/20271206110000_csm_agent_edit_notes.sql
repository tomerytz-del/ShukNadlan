-- אזור ההטמעה: עריכת פרטי סוכן/ת (שם, טלפון, מייל קשר) והערות חופשיות.
-- docs/csm-adoption.md
--
-- שם, טלפון ומייל נכתבים ב-agency_members רק דרך csm_agent_update (הצוות אינו
-- סוכנת ואין לה RLS על הטבלה). ‏slug לא משתנה: אין לו הפניה. המייל כאן הוא מייל
-- הקשר בכרטיס; החשבון שאיתו נכנסים (auth.users) לא משתנה - ראו office-team.
-- הערות: טבלה משלהן (כמה הערות, עם תאריך וכותב/ת), נכתבות רק ב-csm_agent_note_add.

create table if not exists public.csm_agent_notes (
  id          uuid primary key default gen_random_uuid(),
  agent_id    uuid not null references public.agency_members(id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  author_name text,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists csm_agent_notes_agent_idx
  on public.csm_agent_notes (agent_id, created_at desc);

comment on table public.csm_agent_notes is
  'הערות חופשיות של צוות ההטמעה על סוכן/ת. נכתבת רק ב-csm_agent_note_add. docs/csm-adoption.md';

alter table public.csm_agent_notes enable row level security;
revoke all on table public.csm_agent_notes from anon;
revoke all on table public.csm_agent_notes from authenticated;
grant select, delete on table public.csm_agent_notes to authenticated;
grant all on table public.csm_agent_notes to service_role;

drop policy if exists "csm team reads notes" on public.csm_agent_notes;
create policy "csm team reads notes" on public.csm_agent_notes for select to authenticated
  using (public.current_is_csm());
drop policy if exists "csm team deletes notes" on public.csm_agent_notes;
create policy "csm team deletes notes" on public.csm_agent_notes for delete to authenticated
  using (public.current_is_csm());

create or replace function public.csm_agent_note_add(p_agent_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body   text := btrim(coalesce(p_body, ''));
  v_author text;
  v_id     uuid;
begin
  if not public.current_is_csm() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    return jsonb_build_object('error', 'invalid_note');
  end if;
  if not exists (select 1 from public.agency_members m where m.id = p_agent_id) then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  select coalesce(nullif(s.display_name, ''), s.email) into v_author
    from public.csm_staff s where s.user_id = auth.uid();
  insert into public.csm_agent_notes (agent_id, body, author_name, created_by)
  values (p_agent_id, v_body, coalesce(v_author, 'הנהלת הפלטפורמה'), auth.uid())
  returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

revoke all on function public.csm_agent_note_add(uuid, text) from public, anon, authenticated;
grant execute on function public.csm_agent_note_add(uuid, text) to authenticated;

create or replace function public.csm_agent_update(
  p_agent_id uuid, p_name text, p_phone text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_e164  text;
begin
  if not public.current_is_csm() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.agency_members m where m.id = p_agent_id) then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  if v_name is null or char_length(v_name) > 120 then
    return jsonb_build_object('error', 'invalid_name');
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200) then
    return jsonb_build_object('error', 'invalid_email');
  end if;
  if v_phone is not null then
    v_e164 := public.normalize_msisdn(v_phone);
    if v_e164 is null then
      return jsonb_build_object('error', 'invalid_phone');
    end if;
    if exists (select 1 from public.agency_members m
                where m.phone_e164 = v_e164 and m.id <> p_agent_id) then
      return jsonb_build_object('error', 'phone_taken');
    end if;
    -- גבריאלה מזהה סוכנים קודם: נייד של אשת צוות בכרטיס סוכן/ת היה מבלבל את הניתוב
    if exists (select 1 from public.csm_staff s where s.phone_e164 = v_e164) then
      return jsonb_build_object('error', 'phone_is_staff');
    end if;
  end if;
  update public.agency_members
     set display_name = v_name, phone = v_phone, email = v_email
   where id = p_agent_id;
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.csm_agent_update(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.csm_agent_update(uuid, text, text, text) to authenticated;
