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
--      מותר לתקן מכאן.
--   2. mfa_phone_fix(p_phone) - מחליפה את הנייד בכרטיס, רק כשהוא מעולם לא הוכח.
--
-- למה זה לא פותח עקיפה של האימות: מי שמגיע/ה למסך מחזיק/ה רק בסיסמה. החלפת
-- הנייד מותרת רק כשהנייד שבכרטיס **מעולם לא אומת** - אין אף אימות כניסה
-- מוצלח, אין אפליקציית אימות, ואין מכשיר זכור - ורק בכרטיס שנפתח ב-14 הימים
-- האחרונים. במצב כזה הנייד הוא עדיין מה שהוקלד בהרשמה, והסיסמה לבדה כבר
-- שולטת בו, כך שהחלפה אינה מוסיפה כוח. חשבון שאומת פעם אחת מתקן נייד רק
-- דרך ההגדרות אחרי כניסה, או דרך מנהל/ת הפלטפורמה. מנהל/ת פלטפורמה לעולם לא.
-- תקרה: 3 החלפות ביממה, נספרות מ-security_audit_log. החלפה נרשמת שם גם
-- בטריגר הקיים (‏member_changed) וגם כ-mfa_phone_fixed (קידומת וארבע ספרות). docs/mfa.md.

-- זהות: כמו wa_login_start - ‏auth.uid() בסשן מאומת, או מה שה-pre-request
-- השאיר בסשן שממתין לאימות.
create or replace function public._mfa_phone_fix_allowed(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_uid is not null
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
$$;

revoke all on function public._mfa_phone_fix_allowed(uuid) from public, anon, authenticated;
grant execute on function public._mfa_phone_fix_allowed(uuid) to service_role;

create or replace function public.mfa_phone_hint()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid   uuid := coalesce(auth.uid(), nullif(current_setting('shuk.mfa_pending_sub', true), '')::uuid);
  v_phone text;
  v_local text;
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  select phone_e164 into v_phone
    from agency_members where user_id = v_uid and active
   order by is_platform_admin desc limit 1;
  v_local := case when v_phone like '972%' then '0' || substr(v_phone, 4) else v_phone end;
  return jsonb_build_object(
    'hint', case when coalesce(v_local, '') = '' then null
                 else left(v_local, 3) || '-•••' || right(v_local, 4) end,
    'can_fix', public._mfa_phone_fix_allowed(v_uid));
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
  v_old  text;
  v_n    int;
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if not public._mfa_phone_fix_allowed(v_uid) then
    return jsonb_build_object('error', 'not_allowed');
  end if;
  if v_new is null or v_new !~ '^9725[0-9]{8}$' then
    return jsonb_build_object('error', 'bad_phone');
  end if;

  select phone_e164 into v_old
    from agency_members where user_id = v_uid and active
   order by is_platform_admin desc limit 1;
  if v_old = v_new then
    return jsonb_build_object('error', 'same_phone');
  end if;

  -- אותו אינדקס ייחודי שהבוט נשען עליו: מספר אחד, כרטיס אחד
  if exists (select 1 from agency_members where phone_e164 = v_new and user_id is distinct from v_uid) then
    return jsonb_build_object('error', 'phone_taken');
  end if;

  select count(*) into v_n from security_audit_log
   where action = 'mfa_phone_fixed' and target_user = v_uid and at > now() - interval '24 hours';
  if v_n >= 3 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  update agency_members set phone = '0' || substr(v_new, 4)
   where user_id = v_uid and active;

  perform public._audit('mfa_phone_fixed', v_uid, null,
    jsonb_build_object('from', '0' || substr(coalesce(v_old, ''), 4, 2) || '-•••' || right(coalesce(v_old, ''), 4),
                       'to',   '0' || substr(v_new, 4, 2) || '-•••' || right(v_new, 4)));

  -- קוד שהופק למספר הישן אינו רלוונטי יותר; המסך מבקש חדש
  delete from wa_login_verifications where user_id = v_uid and verified_at is null;

  return jsonb_build_object('ok', true,
    'hint', '0' || substr(v_new, 4, 2) || '-•••' || right(v_new, 4));
end;
$$;

revoke all on function public.mfa_phone_fix(text) from public, anon, authenticated;
grant execute on function public.mfa_phone_fix(text) to authenticated;
