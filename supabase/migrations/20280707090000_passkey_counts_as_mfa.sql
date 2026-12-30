-- כניסה עם טביעת אצבע פוטרת מאימות הכניסה, כשהמפתח עצמו אומת פעם אחת. docs/passkey-login.md
--
-- לא כל מפתח: מי שמחזיק/ה סיסמה גנובה מקבל/ת session שממתין לאימות, ובו שרת ה-Auth מרשה לרשום
-- מפתח (mfa_pre_request שומר על ה-Data API ולא עליו). לכן מפתח פוטר רק אחרי אחד מאלה:
--   1. הופעל מתוך session שכבר אומת (passkey_trust, נקראת מהדף מיד אחרי ההפעלה);
--   2. נכנסו איתו, ואותו session עבר אימות בוואטסאפ.
-- "אימות אמיתי" = קוד וואטסאפ בן 6 ספרות (או aal2). מכשיר זכור ושחרור ידני של התמיכה ('manual')
-- הם זמניים, ומפתח אינו פג, ולכן אינם מאשרים אותו.
-- "לשכוח את כל המכשירים" מבטל גם את האישורים, ו-mfa_device_trust_days = 0 מכבה גם את הפטור הזה.
--
-- כניסה עם מפתח כזה כותבת שורה ב-wa_login_verifications ‏(nonce ‏'passkey:…'), ולכן הגייטים עצמם
-- (mfa_pre_request, ‏Storage, ‏mfa-gate.ts) לא משתנים. כל כשל = בלי פטור, והכניסה עצמה ממשיכה.

create table if not exists public.passkey_trust (
  credential_id uuid primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  last_session  uuid,
  trusted_at    timestamptz
);
create index if not exists passkey_trust_user_idx on public.passkey_trust (user_id);
alter table public.passkey_trust enable row level security;
revoke all on table public.passkey_trust from public, anon, authenticated;
grant select, delete on table public.passkey_trust to service_role;

-- הכניסה: GoTrue מעדכן את המפתח וכותב את mfa_amr_claims באותה טרנזקציה (נבדק בפרודקשן 30.12.2026),
-- וכך יודעים באיזה מפתח נכנסו. לא נמצא בדיוק אחד = אין פטור.
create or replace function public.passkey_login_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid;
  v_creds   uuid[];
  v_builtin boolean;
  v_trusted timestamptz;
begin
  select s.user_id into v_uid from auth.sessions s where s.id = new.session_id;
  select array_agg(c.id), bool_and(c.transports::text like '%"internal"%') into v_creds, v_builtin
    from auth.webauthn_credentials c
   where c.user_id = v_uid and c.xmin = pg_current_xact_id()::xid;
  if coalesce(cardinality(v_creds), 0) <> 1 then
    raise warning 'passkey_login_verified: המפתח של הכניסה לא זוהה';
    return null;
  end if;

  insert into public.passkey_trust as t (credential_id, user_id, last_session)
  values (v_creds[1], v_uid, new.session_id)
  on conflict (credential_id) do update set last_session = excluded.last_session
  returning t.trusted_at into v_trusted;

  -- רק מאמת מובנה במכשיר (טלפון, Windows Hello). מפתח USB עלול להסתפק בנגיעה בלי אצבע או קוד:
  -- Supabase מבקש userVerification ‏'preferred' ואינו שומר אם האימות נעשה.
  if v_trusted is not null and v_builtin and public.mfa_device_trust_days() > 0 then
    insert into public.wa_login_verifications (user_id, session_id, nonce, verified_at)
    values (v_uid, new.session_id, 'passkey:' || left(v_creds[1]::text, 8), now());
  end if;
  return null;
exception when others then
  raise warning 'passkey_login_verified failed (%): %', sqlstate, sqlerrm;
  return null;
end;
$$;

-- ה-session של המפתח עבר אימות אמיתי: מכאן המפתח פוטר
create or replace function public.passkey_trust_on_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.passkey_trust
     set trusted_at = now()
   where last_session = new.session_id and user_id = new.user_id and trusted_at is null;
  return null;
exception when others then
  raise warning 'passkey_trust_on_verified failed (%): %', sqlstate, sqlerrm;
  return null;
end;
$$;

-- מיד אחרי ההפעלה. false = ה-session לא עבר אימות אמיתי, והכניסה הראשונה תבקש אותו פעם אחת.
-- רק מפתח שנוצר עכשיו: כך אי אפשר לאשר בטעות מפתח ישן שמישהו אחר רשם.
create or replace function public.passkey_trust(p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_session uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
begin
  if v_uid is null or v_session is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2'
     and not exists (select 1 from public.wa_login_verifications v
                      where v.user_id = v_uid and v.session_id = v_session
                        and v.verified_at is not null and v.nonce ~ '^[0-9]{6}$') then
    return false;
  end if;
  insert into public.passkey_trust as t (credential_id, user_id, trusted_at)
  select c.id, c.user_id, now()
    from auth.webauthn_credentials c
   where c.id = p_id and c.user_id = v_uid and c.created_at > now() - interval '5 minutes'
  on conflict (credential_id) do update set trusted_at = coalesce(t.trusted_at, excluded.trusted_at);
  return found;
end;
$$;

revoke all on function public.passkey_login_verified() from public, anon, authenticated;
revoke all on function public.passkey_trust_on_verified() from public, anon, authenticated;
revoke all on function public.passkey_trust(uuid) from public, anon, authenticated;
grant execute on function public.passkey_trust(uuid) to authenticated;

-- "לזכור את המכשיר" נשאר רק על אימות אמיתי של ה-session: אחרת כניסה באצבע הייתה פוטרת 30 יום גם
-- כניסה עם סיסמה באותו דפדפן. הגוף שבפרודקשן (md5 17440361040e1d30ebe39990601365b0) ועוד שורה.
create or replace function public.mfa_device_remember()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_session  uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  v_days     integer := public.mfa_device_trust_days();
  v_verified timestamptz;
  v_token    text;
begin
  if v_uid is null or v_session is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if v_days <= 0 then
    return jsonb_build_object('token', null, 'reason', 'disabled');
  end if;

  if coalesce(auth.jwt()->>'aal', '') = 'aal2' then
    v_verified := now();
  else
    select max(v.verified_at) into v_verified
      from wa_login_verifications v
     where v.user_id = v_uid
       and v.session_id = v_session
       and v.verified_at is not null
       and v.nonce not like 'device:%'
       and v.nonce not like 'passkey:%';
  end if;
  if v_verified is null then
    return jsonb_build_object('token', null, 'reason', 'not_verified');
  end if;
  if v_verified + make_interval(days => v_days) <= now() then
    return jsonb_build_object('token', null, 'reason', 'expired');
  end if;

  delete from mfa_trusted_devices where user_id = v_uid and expires_at <= now();
  delete from mfa_trusted_devices d
   where d.user_id = v_uid
     and d.id in (select x.id from mfa_trusted_devices x
                   where x.user_id = v_uid
                   order by x.created_at desc offset 9);

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into mfa_trusted_devices (user_id, token_hash, verified_at, expires_at)
  values (v_uid, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
          v_verified, v_verified + make_interval(days => v_days));

  return jsonb_build_object('token', v_token,
                            'expires_at', v_verified + make_interval(days => v_days));
end;
$$;

revoke all on function public.mfa_device_remember() from public, anon, authenticated;
grant execute on function public.mfa_device_remember() to authenticated;

-- הכפתור מבטיח "בכניסה הבאה מכל מכשיר יידרש אימות מחדש": גם ממי שנכנס/ת באצבע. המפתחות עצמם
-- נשארים, ורק האישור מתאפס. הגוף מ-20271121150000 ועוד שורה.
create or replace function public.mfa_devices_forget()
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  if auth.uid() is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  delete from passkey_trust where user_id = auth.uid();
  delete from mfa_trusted_devices where user_id = auth.uid();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.mfa_devices_forget() from public, anon, authenticated;
grant execute on function public.mfa_devices_forget() to authenticated;

-- וכך גם כיבוי האימות בוואטסאפ. הגוף מ-20271121150000 ועוד שורה.
create or replace function public.mfa_trusted_devices_on_2fa_off()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from passkey_trust where user_id = old.user_id;
  delete from mfa_trusted_devices where user_id = old.user_id;
  return old;
end;
$$;

revoke all on function public.mfa_trusted_devices_on_2fa_off() from public, anon, authenticated;

drop trigger if exists passkey_trust_on_verified on public.wa_login_verifications;
create trigger passkey_trust_on_verified
  after insert or update of verified_at on public.wa_login_verifications
  for each row
  when (new.verified_at is not null and new.nonce ~ '^[0-9]{6}$')
  execute function public.passkey_trust_on_verified();

do $$
begin
  if to_regclass('auth.webauthn_credentials') is null or to_regclass('auth.mfa_amr_claims') is null then
    raise notice 'טבלאות auth של passkey חסרות: הטריגר לא נוצר';
    return;
  end if;

  drop trigger if exists passkey_login_verified on auth.mfa_amr_claims;
  create trigger passkey_login_verified
    after insert on auth.mfa_amr_claims
    for each row
    when (new.authentication_method = 'passkey')
    execute function public.passkey_login_verified();

  -- מי שכבר נכנס/ה עם מפתח ואימת/ה את אותו session בוואטסאפ, ויש לו/ה מפתח אחד בלבד
  insert into public.passkey_trust (credential_id, user_id, trusted_at)
  select c.id, c.user_id, now()
    from auth.webauthn_credentials c
   where (select count(*) from auth.webauthn_credentials x where x.user_id = c.user_id) = 1
     and exists (select 1
                   from auth.mfa_amr_claims a
                   join auth.sessions s on s.id = a.session_id
                   join public.wa_login_verifications v on v.session_id = s.id and v.user_id = s.user_id
                  where s.user_id = c.user_id and a.authentication_method = 'passkey'
                    and s.created_at > c.created_at
                    and v.verified_at is not null
                    and v.nonce ~ '^[0-9]{6}$')
  on conflict (credential_id) do nothing;
end;
$$;

notify pgrst, 'reload schema';
