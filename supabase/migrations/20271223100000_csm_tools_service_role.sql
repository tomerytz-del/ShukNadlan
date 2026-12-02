-- גבריאלה של ההטמעה (וואטסאפ) מקבלת את הכלים שהיו רק באזור (בקשת תומר, 2.12.2026):
-- תזכורת לחזור לשיחה, לידים ידניים ועדכון פרטי סוכן/ת. גבריאלה רצה כ-service_role,
-- ושלוש הפונקציות בדקו רק current_is_csm(). כאן אותו גוף בדיוק (מהגרסה האחרונה של
-- כל אחת), עם הבדיקה שכבר משמשת את csm_agents_overview ו-csm_insights_overview:
-- current_is_csm() או service_role. הדפדפן לא מקבל שום דבר חדש. ושינוי אחד ב-csm_prospect_save, לשני
-- הערוצים: בעדכון, נייד שלא השתנה לא נבדק שוב מול הסוכנים (ליד שהצטרף נשאר ניתן לסימון). אידמפוטנטית.
create or replace function public.csm_call_retry_set(p_call uuid, p_mode text, p_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_at    timestamptz;
begin
  if not (public.current_is_csm() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select staff_id into v_staff from public.csm_calls where id = p_call;
  if not found then
    return jsonb_build_object('error', 'call_not_found');
  end if;
  if p_mode = 'off' then
    update public.csm_calls set retry_at = null, retry_off = true where id = p_call;
    return jsonb_build_object('success', true, 'retry_at', null);
  end if;
  v_at := case p_mode
    when 'hour' then now() + interval '1 hour'
    when 'next_day' then public._csm_work_morning(v_staff, (now() at time zone 'Asia/Jerusalem')::date + 1)
    when 'at' then p_at
  end;
  if v_at is null or v_at <= now() then
    return jsonb_build_object('error', 'invalid_time');
  end if;
  update public.csm_calls set retry_at = v_at, retry_off = false where id = p_call;
  return jsonb_build_object('success', true, 'retry_at', v_at);
end;
$$;
revoke all on function public.csm_call_retry_set(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.csm_call_retry_set(uuid, text, timestamptz) to authenticated, service_role;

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
  if not (public.current_is_csm() or coalesce(auth.role(), '') = 'service_role') then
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
    -- נייד שלא השתנה בעדכון לא נבדק שוב: ליד שנרשם בינתיים כסוכן/ת (אותו נייד) עדיין עובר ל"הצטרף/ה"
    if not exists (select 1 from public.csm_prospects p where p.id = p_id and p.phone_e164 = v_e164) then
      if exists (select 1 from public.agency_members m where m.phone_e164 = v_e164) then
        return jsonb_build_object('error', 'phone_is_agent');
      end if;
      if exists (select 1 from public.csm_staff s where s.phone_e164 = v_e164) then
        return jsonb_build_object('error', 'phone_is_staff');
      end if;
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
grant execute on function public.csm_prospect_save(uuid, text, text, text, text, text, text) to authenticated, service_role;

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
  if not (public.current_is_csm() or coalesce(auth.role(), '') = 'service_role') then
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
grant execute on function public.csm_agent_update(uuid, text, text, text) to authenticated, service_role;

-- הערות מגבריאלה: אותה בדיקה ואותה כתיבה של csm_agent_note_add / csm_call_note_add, אבל
-- ב-service_role אין auth.uid(), ולכן מי שכתבה מגיעה מ-p_staff_id (אשת צוות פעילה) - המחברת
-- ו-created_by נשמרים כמו מהאזור, ולא "הנהלת הפלטפורמה". ‏service_role בלבד.
create or replace function public._csm_agent_note_add_as(p_staff_id uuid, p_agent_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body  text := btrim(coalesce(p_body, ''));
  v_staff public.csm_staff%rowtype;
  v_id    uuid;
begin
  select * into v_staff from public.csm_staff where id = p_staff_id and active;
  if not found then
    return jsonb_build_object('error', 'not_allowed');
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    return jsonb_build_object('error', 'invalid_note');
  end if;
  if not exists (select 1 from public.agency_members m where m.id = p_agent_id) then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  insert into public.csm_agent_notes (agent_id, body, author_name, created_by)
  values (p_agent_id, v_body, coalesce(nullif(v_staff.display_name, ''), v_staff.email), v_staff.user_id)
  returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;
revoke all on function public._csm_agent_note_add_as(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public._csm_agent_note_add_as(uuid, uuid, text) to service_role;

create or replace function public._csm_call_note_add_as(p_staff_id uuid, p_call_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body  text := btrim(coalesce(p_body, ''));
  v_staff public.csm_staff%rowtype;
  v_id    uuid;
begin
  select * into v_staff from public.csm_staff where id = p_staff_id and active;
  if not found then
    return jsonb_build_object('error', 'not_allowed');
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    return jsonb_build_object('error', 'invalid_note');
  end if;
  if not exists (select 1 from public.csm_calls c where c.id = p_call_id) then
    return jsonb_build_object('error', 'call_not_found');
  end if;
  insert into public.csm_call_notes (call_id, body, author_name, created_by)
  values (p_call_id, v_body, coalesce(nullif(v_staff.display_name, ''), v_staff.email), v_staff.user_id)
  returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;
revoke all on function public._csm_call_note_add_as(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public._csm_call_note_add_as(uuid, uuid, text) to service_role;
