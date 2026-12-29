-- כניסה עם טביעת אצבע (passkey): שתי הגנות על החשבון. docs/passkey-login.md
--
--   1. שינוי סיסמה מוחק את כל המפתחות של אותו/ה משתמש/ת, כמו המכשירים הזכורים
--      (mfa_devices_on_password_change). בלי זה מי שהגיע/ה לרגע לחשבון פתוח והפעיל/ה
--      את המכשיר שלו/ה ממשיך/ה להיכנס גם אחרי שהסיסמה הוחלפה.
--   2. הפעלה במכשיר חדש כותבת התראה passkey_added לסוכן/ת, שיוצאת בוואטסאפ גם מחוץ לחלונות
--      הסיכום ומעל התקרה היומית (שעות השקט נשמרות), ושאי אפשר להשתיק.
--
-- "יציאה מכל המכשירים" אינה מוחקת מפתחות, בכוונה: ‏signOut() ב-CRM הוא global כברירת
-- מחדל, ולכן כל יציאה רגילה של מי שמחובר/ת גם בטלפון וגם במחשב הייתה מוחקת אותם.
--
-- כשל בטריגר לעולם אינו עוצר פעולת auth: אזהרה, והפעולה ממשיכה. הטריגרים נוצרים רק אם
-- הטבלאות קיימות (ב-CI של החלת המיגרציות auth היא stub). בפרודקשן ל-postgres יש TRIGGER
-- ו-DELETE על auth.webauthn_credentials (נבדק 29.12.2026).

select public.notification_types_add(array['passkey_added']);

-- לא בתפריט הקצב. העתק מדויק של הגוף שבפרודקשן
-- (md5 5b5e7fe406e0281c9fb6952ebf2f86f5, 20271117150000) בתוספת הסוג.
create or replace function public.notif_cadence_group(p_type text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_type = any(array[
      'ops_alert', 'security_alert', 'platform_signup', 'platform_upgrade',
      'deal_sync_summary', 'deal_data_gap', 'review_alert', 'lead_unrouted',
      'access_review', 'admin_overdue', 'market_nudge', 'budget_alert',
      'improvement_suggestion', 'email_intake', 'lead_entered', 'share_digest',
      'passkey_added'
    ]::text[]) then null
    else coalesce(
      (select g.cadence_group from public.notif_cadence_group_map g where g.notif_type = p_type),
      'system_mentor')
  end;
$$;

revoke all on function public.notif_cadence_group(text) from public, anon, authenticated;
grant execute on function public.notif_cadence_group(text) to service_role;

-- יוצאת גם מחוץ לחלון הסיכום, כמו security_alert. זהה ל-LESS_KEPT_TYPES (notif-digest.ts)
-- ול-NOTIF_LESS_KEPT (crm-settings.js). הגוף מ-20271029133000 (זהה לפרודקשן) בתוספת הסוג.
create or replace function public.notification_push_less_kept_types()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'agenda_reminder',
    'showcase_meeting',
    'new_lead',
    'lead_unrouted',
    'security_alert',
    'budget_alert',
    'ops_alert',
    'passkey_added'
  ]::text[];
$$;

-- ומעל התקרה היומית. הגוף מ-20271205140000 (זהה לפרודקשן) בתוספת הסוג.
create or replace function public.notification_proactive_tier1_types()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['new_lead', 'showcase_meeting', 'agenda_reminder', 'ops_alert', 'passkey_added']::text[];
$$;

revoke all on function public.notification_push_less_kept_types() from public, anon, authenticated;
revoke all on function public.notification_proactive_tier1_types() from public, anon, authenticated;
grant execute on function public.notification_push_less_kept_types() to service_role;
grant execute on function public.notification_proactive_tier1_types() to service_role;

-- הדפדפן כותב ישירות ל-agent_notification_preferences, ולכן הסתרת המתג במסך אינה מספיקה:
-- מי שפרץ/ה לחשבון היה משתיק את הסוג ואז מפעיל את המכשיר. כאן הוא לא נשמר בשום דרך.
create or replace function public.notif_prefs_keep_passkey_alert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.muted_types := array_remove(new.muted_types, 'passkey_added');
  new.whatsapp_off_types := array_remove(new.whatsapp_off_types, 'passkey_added');
  return new;
end;
$$;

revoke all on function public.notif_prefs_keep_passkey_alert() from public, anon, authenticated;

drop trigger if exists notif_prefs_keep_passkey_alert on public.agent_notification_preferences;
create trigger notif_prefs_keep_passkey_alert
  before insert or update on public.agent_notification_preferences
  for each row
  execute function public.notif_prefs_keep_passkey_alert();

create or replace function public.passkeys_on_password_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.webauthn_credentials where user_id = new.id;
  return null;
exception when others then
  raise warning 'passkeys_on_password_change failed (%): %', sqlstate, sqlerrm;
  return null;
end;
$$;

create or replace function public.passkey_added_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (agent_id, type, title, body, suppress_push)
  select m.id, 'passkey_added',
         'הופעלה כניסה עם טביעת אצבע במכשיר חדש',
         'אם זה לא היית את/ה: מסירים את המכשיר תחת "אימות כניסה" ומחליפים סיסמה.',
         false
    from public.agency_members m
   where m.user_id = new.user_id;
  return null;
exception when others then
  raise warning 'passkey_added_notify failed (%): %', sqlstate, sqlerrm;
  return null;
end;
$$;

revoke all on function public.passkeys_on_password_change() from public, anon, authenticated;
revoke all on function public.passkey_added_notify() from public, anon, authenticated;

do $$
begin
  if to_regclass('auth.webauthn_credentials') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'auth' and table_name = 'users' and column_name = 'encrypted_password') then
    raise notice 'auth.webauthn_credentials או encrypted_password חסרות: הטריגרים של passkey לא נוצרו';
    return;
  end if;

  drop trigger if exists passkeys_on_password_change on auth.users;
  create trigger passkeys_on_password_change
    after update of encrypted_password on auth.users
    for each row
    when (old.encrypted_password is distinct from new.encrypted_password)
    execute function public.passkeys_on_password_change();

  drop trigger if exists passkey_added_notify on auth.webauthn_credentials;
  create trigger passkey_added_notify
    after insert on auth.webauthn_credentials
    for each row
    execute function public.passkey_added_notify();
end;
$$;

notify pgrst, 'reload schema';
