-- תיקון הנייד מתוך מסך אימות הכניסה
--
-- מה שבור היום: אימות הכניסה בוואטסאפ (‏wa_login_verify) מאשר רק הודעה שמגיעה
-- מהנייד שבכרטיס. מי שהקליד/ה נייד שגוי בהרשמה ננעל/ת מחוץ לחשבון כבר בכניסה
-- הראשונה: כל הודעה מקבלת "נשלחה ממספר שאינו הנייד שרשום בכרטיס", ואין
-- דרך לתקן בלי מנהל/ת פלטפורמה. כך קרה ב-20.12.2026: מנהלת משרד חדשה נרשמה עם
-- 050 במקום 054, ושלוש הודעות נדחו. ארבע הספרות האחרונות שהמסך מציג היו זהות
-- בשני המספרים, ולכן גם הרמז לא עזר.
--
-- מה נכנס:
--   1. mfa_phone_hint() - הקידומת וארבע הספרות האחרונות (‏054-•••1676), ואם
--      אפשר לתקן מכאן ('ok'), אפשר אחרי כניסה עם Google ('google'), או לא.
--   2. mfa_phone_fix(p_phone) - מחליפה את הנייד בכרטיס.
--
-- למה רק אחרי כניסה עם Google (החלטת תומר, 20.12.2026): מי שמגיע/ה למסך עם
-- סיסמה בלבד אינו/ה מוכיח/ה דבר מעבר לסיסמה, והנייד שבכרטיס הוקלד בידי
-- הבעלים. אילו הותר לו/ה להחליף אותו, סיסמה שדלפה הייתה עוקפת את האימות.
-- כניסה עם Google (‏auth.mfa_amr_claims = 'oauth' לסשן הזה) מוכיחה שליטה
-- בחשבון המייל, ו-35 מכל 40 הכניסות בחודש האחרון הן כאלה. ובנוסף: כרטיס
-- פעיל שנפתח ב-14 הימים האחרונים, לא מנהל/ת פלטפורמה, ונייד ש**מעולם לא
-- הוכח** (אין אימות כניסה מוצלח, ‏agent_wa_2fa, מכשיר זכור או אפליקציית אימות).
-- כל השאר - דרך התמיכה.
--
-- תקרה: 5 ניסיונות ביממה, כולל ניסיון שנכשל, כדי שהתשובה phone_taken לא
-- תשמש לבדיקה אילו מספרים רשומים. כל ניסיון נרשם ב-security_audit_log
-- (‏mfa_phone_fix) עם המשתמש/ת בפרטים, כי בסשן שממתין לאימות auth.uid() ריק
-- והשחקן ביומן יוצא null. המספר המלא נרשם ממילא בטריגר member_changed.
-- docs/mfa.md.

-- הנייד של המשתמש/ת, באותו כלל בחירה כמו wa_login_start (מנהל/ת פלטפורמה קודם),
-- והמסכה שמוצגת במסך וביומן: 054-•••1676. במקום אחד, כדי שהמסך, היומן
-- והתשובה לא יתפצלו.
create or replace function public._mfa_member_id(p_uid uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from agency_members where user_id = p_uid and active
   order by is_platform_admin desc limit 1;
$$;

create or replace function public._mfa_member_phone(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select phone_e164 from agency_members where id = public._mfa_member_id(p_uid);
$$;

create or replace function public._mfa_phone_mask(p_e164 text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_e164, '') = '' then null
              when p_e164 like '972%' then '0' || substr(p_e164, 4, 2) || '-•••' || right(p_e164, 4)
              else left(p_e164, 3) || '-•••' || right(p_e164, 4) end;
$$;

revoke all on function public._mfa_member_id(uuid) from public, anon, authenticated;
grant execute on function public._mfa_member_id(uuid) to service_role;
revoke all on function public._mfa_member_phone(uuid) from public, anon, authenticated;
grant execute on function public._mfa_member_phone(uuid) to service_role;
revoke all on function public._mfa_phone_mask(text) from public, anon, authenticated;
grant execute on function public._mfa_phone_mask(text) to service_role;

-- הנייד מעולם לא הוכח, בכרטיס חדש. בלי תנאי הסשן - אותו בודקת
-- _mfa_session_is_google, כדי שהמסך יוכל לומר "נכנסים עם Google".
-- ‏plpgsql ולא sql: גוף sql נבדק מול auth.mfa_factors כבר ב-create function, וב-CI
-- (‏apply_pending_migrations.py) אין את טבלאות auth. כמו mfa_status().
create or replace function public._mfa_phone_fix_allowed(p_uid uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return p_uid is not null
     and exists (select 1 from agency_members m
                  where m.user_id = p_uid and m.active
                    and m.created_at > now() - interval '14 days')
     and not exists (select 1 from agency_members m
                      where m.user_id = p_uid and m.is_platform_admin)
     and not exists (select 1 from wa_login_verifications v
                      where v.user_id = p_uid and v.verified_at is not null)
     and not exists (select 1 from agent_wa_2fa t where t.user_id = p_uid)
     and not exists (select 1 from mfa_trusted_devices d where d.user_id = p_uid)
     and not exists (select 1 from auth.mfa_factors f
                      where f.user_id = p_uid and f.status = 'verified');
end;
$$;

revoke all on function public._mfa_phone_fix_allowed(uuid) from public, anon, authenticated;
grant execute on function public._mfa_phone_fix_allowed(uuid) to service_role;

-- הסשן הנוכחי נפתח בכניסה עם Google. ‏session_id מה-JWT, או מה שה-pre-request
-- השאיר בסשן שממתין לאימות (כמו wa_login_start).
create or replace function public._mfa_session_is_google()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return exists (
    select 1 from auth.mfa_amr_claims c
     where c.session_id = nullif(coalesce(auth.jwt()->>'session_id',
                                         current_setting('shuk.mfa_pending_session', true)), '')::uuid
       and c.authentication_method = 'oauth');
end;
$$;

revoke all on function public._mfa_session_is_google() from public, anon, authenticated;
grant execute on function public._mfa_session_is_google() to service_role;

create or replace function public.mfa_phone_hint()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid   uuid := coalesce(auth.uid(), nullif(current_setting('shuk.mfa_pending_sub', true), '')::uuid);
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'hint', public._mfa_phone_mask(public._mfa_member_phone(v_uid)),
    'fix', case when not public._mfa_phone_fix_allowed(v_uid) then null
                when public._mfa_session_is_google() then 'ok'
                else 'google' end);
end;
$$;

revoke all on function public.mfa_phone_hint() from public, anon, authenticated;
grant execute on function public.mfa_phone_hint() to authenticated;

create or replace function public.mfa_phone_fix(p_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid  uuid := coalesce(auth.uid(), nullif(current_setting('shuk.mfa_pending_sub', true), '')::uuid);
  v_new  text := public.normalize_msisdn(coalesce(p_phone, ''));
  v_id   uuid;
  v_old  text;
  v_err  text;
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if not public._mfa_phone_fix_allowed(v_uid) then
    return jsonb_build_object('error', 'not_allowed');
  end if;
  if not public._mfa_session_is_google() then
    return jsonb_build_object('error', 'needs_google');
  end if;
  -- לפני כל בדיקה של המספר עצמו, כדי ש-phone_taken לא יהיה שאילתה פתוחה.
  -- הנעילה: שתי בקשות מקבילות לא סופרות את אותו מצב ועוברות שתיהן את התקרה.
  perform pg_advisory_xact_lock(hashtext('mfa_phone_fix:' || v_uid::text));
  if (select count(*) from security_audit_log
       where action = 'mfa_phone_fix' and target_user = v_uid
         and at > now() - interval '24 hours') >= 5 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  v_id := public._mfa_member_id(v_uid);
  select phone_e164 into v_old from agency_members where id = v_id;

  if v_new is null or v_new !~ '^9725[0-9]{8}$' then
    v_err := 'bad_phone';
  elsif v_old = v_new then
    v_err := 'same_phone';
  -- אותו אינדקס ייחודי שהבוט נשען עליו: מספר אחד, כרטיס אחד (גם שורה ישנה שלי)
  elsif exists (select 1 from agency_members where phone_e164 = v_new and id <> v_id) then
    v_err := 'phone_taken';
  else
    begin
      update agency_members set phone = '0' || substr(v_new, 4) where id = v_id;
    exception when unique_violation then
      v_err := 'phone_taken';
    end;
  end if;

  perform public._audit('mfa_phone_fix', v_uid, v_id::text,
    jsonb_build_object('user', v_uid, 'via', 'google',
                       'result', coalesce(v_err, 'ok'),
                       'from', public._mfa_phone_mask(v_old),
                       'to', public._mfa_phone_mask(v_new)));

  if v_err is not null then
    return jsonb_build_object('error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'hint', public._mfa_phone_mask(v_new));
end;
$$;

revoke all on function public.mfa_phone_fix(text) from public, anon, authenticated;
grant execute on function public.mfa_phone_fix(text) to authenticated;
