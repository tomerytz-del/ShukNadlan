-- הערה במאגר הטלפונים אפשר למחוק.
--
-- csm_raw_save התייחסה להערה ריקה כמו לשדה שלא נשלח, ולכן מחיקת ההערה בטופס העריכה
-- באזור ההטמעה הציגה "נשמר במאגר" והשאירה אותה, וגבריאלה ענתה שאין לה דרך למחוק (15.12.2026).
-- מעכשיו: p_notes = null משאיר, '' מוחק. שאר השדות כמו קודם (ריק משאיר).
--
-- העתק מלא מ-20271225100000 (הגרסה היחידה), עם שינוי בשורת notes בעדכון בלבד.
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
      notes  = case when p_notes is null then notes else left(nullif(btrim(p_notes), ''), 2000) end,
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
