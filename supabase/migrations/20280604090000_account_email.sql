-- "מייל וסיסמה לכניסה" לחשבון שנפתח בוואטסאפ, וחסימת מה שהיה נועל אותו בחוץ
-- (docs/phone-login-proposal.md, "חשבון שאיבד את הזכאות").
--
-- לחשבון כזה אין סיסמה ואין תיבת דואר. מינוי למנהל/ת, אימות דו-שלבי או החלפת
-- הנייד מבטלים את הזכאות של _phone_signin_eligible, כלומר את הדרך היחידה להיכנס.
--   1. עד שנוספו מייל וסיסמה - המעברים האלה נחסמים, עם הודעה שאומרת מה לעשות.
--   2. ניתוק מהמשרד אינו נחסם (המנהל/ת חייב/ת להיות מסוגל/ת): במקום זה, כרטיס
--      מנותק נשאר זכאי לכניסה, ומשם מוסיפים מייל וסיסמה ופותחים משרד.
--   3. ‏account_email_codes: קוד בן 6 ספרות לכתובת החדשה, ל-account-email בלבד.
-- 0 חשבונות כאלה היו במסד ביום הכתיבה (23.12.2026).

-- ---------------------------------------------------------------------------
-- 1. חשבון שהכתובת שלו פנימית (INTERNAL_EMAIL_DOMAIN ב-_shared/phone-signin.ts)
-- ---------------------------------------------------------------------------
create or replace function public._is_phone_only_account(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u
                  where u.id = p_user_id
                    and lower(u.email) like '%@users.shuknadlan.co.il');
$$;
revoke all on function public._is_phone_only_account(uuid) from public, anon, authenticated;
grant execute on function public._is_phone_only_account(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. השומר על הכרטיס. ‏zz_: אחרי trg_protect_agency_member_fields, שמחזיר
--    לערך הישן שדות שמי שכתב/ה אינו/ה רשאי/ת לשנות.
-- ---------------------------------------------------------------------------
create or replace function public.agency_members_phone_only_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_linked boolean;   -- חשבון שחובר עכשיו לכרטיס: בודקים את המצב כולו, לא רק את השינוי
  v_reason text;
begin
  if new.user_id is null or new.closed_at is not null then
    return new;
  end if;
  v_linked := tg_op = 'INSERT' or new.user_id is distinct from old.user_id;

  if (new.role = 'manager' or coalesce(new.is_platform_admin, false))
     and (v_linked or not (coalesce(old.role, '') = 'manager' or coalesce(old.is_platform_admin, false))) then
    v_reason := 'לחשבון הזה נכנסים רק עם וואטסאפ, ומנהלי משרד נכנסים עם מייל וסיסמה או עם Google.';
  -- חזרה לנייד המאומת מותרת: היא פותחת את הכניסה ולא סוגרת אותה
  elsif tg_op = 'UPDATE'
     and (v_linked or new.phone is distinct from old.phone)
     and (v_linked or public.normalize_msisdn(new.phone) is distinct from old.phone_e164)
     and not exists (select 1 from public.agent_verified_phones v
                      where v.member_id = new.id
                        and v.phone_e164 = public.normalize_msisdn(new.phone)) then
    v_reason := 'לחשבון הזה נכנסים רק עם וואטסאפ מהנייד הנוכחי, והחלפת הנייד הייתה סוגרת את הכניסה.';
  end if;

  if v_reason is not null and public._is_phone_only_account(new.user_id) then
    raise exception '% קודם מוסיפים לחשבון מייל וסיסמה: בכניסה ל-CRM, "הגדרות חשבון" ואז "אימות כניסה".', v_reason
      using hint = 'phone_only_account';
  end if;
  return new;
end;
$$;
revoke all on function public.agency_members_phone_only_guard() from public, anon, authenticated;
grant execute on function public.agency_members_phone_only_guard() to service_role;

drop trigger if exists zz_agency_members_phone_only_guard on public.agency_members;
create trigger zz_agency_members_phone_only_guard
  before insert or update of role, is_platform_admin, phone, user_id on public.agency_members
  for each row execute function public.agency_members_phone_only_guard();

-- ---------------------------------------------------------------------------
-- 3. הזכאות לכניסה עם וואטסאפ: גם כרטיס מחובר שנותק מהמשרד. שאר התנאים
--    כלשונם מ-20280526090000.
-- ---------------------------------------------------------------------------
create or replace function public._phone_signin_eligible(p_member_id uuid, p_from text)
returns table (kind text, user_id uuid, invite_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m public.agency_members%rowtype;
  v_inv uuid;
begin
  select * into m from public.agency_members a where a.id = p_member_id;
  if m.id is null or coalesce(p_from, '') = '' or m.phone_e164 is distinct from p_from
     or m.closed_at is not null
     or coalesce(m.role, '') = 'manager' or coalesce(m.is_platform_admin, false) then
    return;
  end if;

  if m.user_id is null then
    if m.released_at is not null then return; end if;
    -- מוזמן/ת: כרטיס ממתין עם הזמנה בתוקף
    v_inv := public._member_live_invite(m.id);
    if v_inv is not null then
      return query select 'invite'::text, null::uuid, v_inv;
    end if;
    return;
  end if;

  -- כרטיס מחובר: פעיל, או מנותק מהמשרד (נכנסים כדי לפתוח משרד או להצטרף לאחר), הנייד אומת בידי בעל/ת החשבון ולא הוחלף מאז, החשבון
  -- אינו מנהל/ת בשום כרטיס אחר, ובלי אימות דו-שלבי
  if (m.active or m.released_at is not null)
     and exists (select 1 from public.agent_verified_phones v
                  where v.member_id = m.id and v.phone_e164 = p_from)
     and not exists (select 1 from public.agency_members o
                      where o.user_id = m.user_id and o.id <> m.id
                        and (o.role = 'manager' or coalesce(o.is_platform_admin, false)))
     and not exists (select 1 from public.agent_wa_2fa t where t.user_id = m.user_id)
     and not exists (select 1 from auth.mfa_factors f
                      where f.user_id = m.user_id and f.status = 'verified') then
    return query select 'returning'::text, m.user_id, null::uuid;
  end if;
end;
$$;
revoke all on function public._phone_signin_eligible(uuid, text) from public, anon, authenticated;
grant execute on function public._phone_signin_eligible(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. הפעלת אימות בוואטסאפ: לא לפני שיש דרך כניסה נוספת. השאר כלשונו
--    מ-20270421090000. (אפליקציית אימות נרשמת מול Supabase Auth ולא כאן,
--    ולכן היא נחסמת רק במסך.)
-- ---------------------------------------------------------------------------
create or replace function public.wa_login_start(p_enable boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid     uuid := coalesce(auth.uid(), nullif(current_setting('shuk.mfa_pending_sub', true), '')::uuid);
  v_session uuid := nullif(coalesce(auth.jwt()->>'session_id',
                                    current_setting('shuk.mfa_pending_session', true)), '')::uuid;
  v_phone   text;
  v_nonce   text;
  v_recent  int;
begin
  if v_uid is null or v_session is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  -- חשבון שהכניסה היחידה שלו היא וואטסאפ: אימות דו-שלבי היה סוגר אותה
  if coalesce(p_enable, false) and public._is_phone_only_account(v_uid) then
    return jsonb_build_object('error', 'phone_only_account');
  end if;

  select phone_e164 into v_phone
    from agency_members where user_id = v_uid and active
   order by is_platform_admin desc limit 1;
  if coalesce(v_phone, '') = '' then
    return jsonb_build_object('error', 'no_phone');
  end if;

  -- תקרה פשוטה נגד לחיצות חוזרות: 10 בקשות ב-10 דקות לחשבון
  select count(*) into v_recent from wa_login_verifications
   where user_id = v_uid and requested_at > now() - interval '10 minutes';
  if v_recent >= 10 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  v_nonce := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into wa_login_verifications (user_id, session_id, nonce, enable)
  values (v_uid, v_session, v_nonce, coalesce(p_enable, false));

  return jsonb_build_object('nonce', v_nonce, 'phone_tail', right(v_phone, 4));
end;
$$;
revoke all on function public.wa_login_start(boolean) from public, anon, authenticated;
grant execute on function public.wa_login_start(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. הקוד לכתובת החדשה. שורה אחת לחשבון, רק ה-hash, ונמחקת אחרי ההוספה.
-- ---------------------------------------------------------------------------
create table if not exists public.account_email_codes (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  code_hash    text not null,
  expires_at   timestamptz not null,
  attempts     int not null default 0,
  sent_at      timestamptz not null default now(),
  window_start timestamptz not null default now(),
  sends        int not null default 1
);
alter table public.account_email_codes enable row level security;
revoke all on table public.account_email_codes from public, anon, authenticated;
grant select, insert, update, delete on table public.account_email_codes to service_role;
comment on table public.account_email_codes is
  'קוד אימות לכתובת מייל שמוסיפים לחשבון שנפתח בוואטסאפ (account-email). ה-hash כולל את החשבון ואת הכתובת. docs/phone-login-proposal.md';

-- דקה בין שליחות, 5 ביממה. שליחה חוזרת פוסלת את הקוד הקודם.
create or replace function public.account_email_begin(p_user_id uuid, p_code_hash text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.account_email_codes%rowtype;
  v_same_day boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('account_email:' || p_user_id::text));
  select * into r from public.account_email_codes c where c.user_id = p_user_id;
  v_same_day := coalesce(r.window_start > now() - interval '24 hours', false);
  if r.sent_at > now() - interval '1 minute' then return 'too_soon'; end if;
  if v_same_day and r.sends >= 5 then return 'rate_limited'; end if;
  insert into public.account_email_codes as c (user_id, code_hash, expires_at)
  values (p_user_id, p_code_hash, now() + interval '15 minutes')
  on conflict (user_id) do update
    set code_hash = excluded.code_hash, expires_at = excluded.expires_at,
        attempts = 0, sent_at = now(),
        sends = case when v_same_day then c.sends + 1 else 1 end,
        window_start = case when v_same_day then c.window_start else now() end;
  return 'ok';
end;
$$;
revoke all on function public.account_email_begin(uuid, text) from public, anon, authenticated;
grant execute on function public.account_email_begin(uuid, text) to service_role;

-- חמישה ניסיונות לקוד. קוד נכון אינו נצרך כאן: אם GoTrue דוחה אחריו את הסיסמה,
-- מתקנים ומנסים שוב עם אותו קוד. הפונקציה מוחקת את השורה כשהמייל נוסף.
create or replace function public.account_email_check(p_user_id uuid, p_code_hash text, p_email text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.account_email_codes%rowtype;
begin
  select * into r from public.account_email_codes c where c.user_id = p_user_id for update;
  if r.user_id is null or r.expires_at < now() then return 'code_expired'; end if;
  if r.attempts >= 5 then return 'code_locked'; end if;
  if r.code_hash is distinct from p_code_hash then
    update public.account_email_codes set attempts = attempts + 1 where user_id = p_user_id;
    return 'code_wrong';
  end if;
  -- רק אחרי קוד נכון, כלומר רק למי שמחזיק/ה את התיבה. ‏GoTrue עצמו עונה על כתובת
  -- תפוסה בעדכון ב-500 כללי, ולא ב-email_exists.
  if exists (select 1 from auth.users u
              where lower(u.email) = lower(p_email) and u.id <> p_user_id) then
    return 'email_in_use';
  end if;
  return 'ok';
end;
$$;
revoke all on function public.account_email_check(uuid, text, text) from public, anon, authenticated;
grant execute on function public.account_email_check(uuid, text, text) to service_role;
