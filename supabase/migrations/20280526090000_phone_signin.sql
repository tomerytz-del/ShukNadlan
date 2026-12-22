-- ============================================================================
-- כניסה מלאה עם הנייד (docs/phone-login-proposal.md, אפשרות ב', PR 1 - המסד)
--
-- הדפדפן פותח בקשה (קוד בן 6 ספרות + סוד שנשאר בו), הסוכן/ת שולח/ת מהנייד
-- "כניסה ל-CRM NNNNNN", גבריאלה עונה "זה את/ה?" עם כפתורים, ורק "✅ זה אני"
-- מאפשר לפונקציית Edge (‏phone-signin, PR 2) להפוך את הבקשה ל-session.
--
-- החלטות תומר (22.12.2026):
--   1. סוכנים ומוזמנים בלבד. מנהלי משרד ומנהלי פלטפורמה לא: אצלם הנייד הוא
--      גורם **שני**, וכניסה בנייד בלבד מורידה גורם.
--   2. חשבון שנפתח בנייד מקבל כתובת פנימית (m-<id>@users.shuknadlan.co.il) שאינה
--      מקבלת דואר - לא המייל שהמנהל/ת הקליד/ה (טעות בו = זר/ה עם "שכחתי סיסמה").
--   3. כפתור אישור. ‏"❌ לא אני" סוגר את הבקשה ומתריע.
--
-- ומה שנקבע כאן, בכוונה שמרני:
--   • **כרטיס מחובר נכנס בנייד רק אם הנייד אומת בידי בעל/ת החשבון**
--     (‏agent_verified_phones, והמספר בכרטיס שווה למספר המאומת). מנהל/ת יכול/ה
--     לשנות נייד של סוכן/ת (‏phone אינו נעול), ושינוי כזה מכבה את הכניסה
--     מעצמו, בלי טריגר. בגרסה הזו הטבלה מתמלאת רק בהרשמה מהנייד, ולכן סוכנים
--     קיימים ממשיכים עם Google וסיסמה.
--   • **חשבון עם אימות דו-שלבי** (וואטסאפ או אפליקציה) אינו נכנס בנייד בלבד -
--     מאותה סיבה כמו החלטה 1. כך אין צורך לגעת במנגנון ה-MFA.
--
-- כל הפונקציות ל-service_role בלבד: הדפדפן מדבר רק עם phone-signin, וה-webhook
-- עם phone_signin_verify / phone_signin_answer.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. נייד שבעל/ת החשבון אימת/ה. סגורה לדפדפן לגמרי: אם מנהל/ת היה/הייתה יכול/ה
--    לכתוב כאן, הייתה חוזרת בדיוק הפרצה שהטבלה סוגרת.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_verified_phones (
  member_id   uuid primary key references public.agency_members(id) on delete cascade,
  phone_e164  text not null,
  verified_at timestamptz not null default now(),
  via         text not null check (via in ('phone_signin'))
);

alter table public.agent_verified_phones enable row level security;
revoke all on public.agent_verified_phones from anon, authenticated;
grant select, insert, update, delete on public.agent_verified_phones to service_role;

comment on table public.agent_verified_phones is
  'נייד שבעל/ת החשבון אימת/ה בעצמו/ה (הודעה נכנסת ממנו). כניסה בנייד לכרטיס מחובר רק כשהנייד בכרטיס שווה לנייד כאן. סגורה לדפדפן. docs/phone-login-proposal.md';

-- ---------------------------------------------------------------------------
-- 2. בקשות כניסה. הסוד נשמר רק כ-hash (כמו token_hash של ההזמנות): מי שרואה
--    את הקוד בטלפון של אחר/ת אינו מחזיק/ה את הסוד, ולכן אינו/ה מקבל/ת session.
-- ---------------------------------------------------------------------------
create table if not exists public.phone_signin_requests (
  id           uuid primary key default gen_random_uuid(),
  code         text not null check (code ~ '^[0-9]{6}$'),
  secret_hash  text not null unique,
  device       text,          -- "Chrome במחשב" - מה שגבריאלה מראה בשאלה (רשימה סגורה, ראו phone_signin_start)
  ip           text,
  requested_at timestamptz not null default now(),
  member_id    uuid references public.agency_members(id) on delete cascade,  -- ההודעה הגיעה מהנייד שלו
  from_e164    text,          -- הנייד ששלח את ההודעה. רק הוא נרשם כמאומת, ורק כל עוד הוא בכרטיס
  confirmed_at timestamptz,   -- "✅ זה אני"
  denied_at    timestamptz,   -- "❌ לא אני"
  used_at      timestamptz,   -- phone-signin נתנה token (פעם אחת)
  user_id      uuid references auth.users(id) on delete set null  -- החשבון שנכנס (יומן)
);

-- ‏החשבון של כרטיס שנכנס בנייד הוא תמיד m-<member_id>@users.shuknadlan.co.il:
-- phone-signin מוצאת או יוצרת אותו לפי הכתובת, ולכן אין כאן "איזה חשבון שייך
-- לכרטיס" - הכתובת קובעת, גם כשהשיוך לא הושלם וגם כששורות ישנות נמחקו.

create index if not exists phone_signin_requests_code_idx
  on public.phone_signin_requests (code, requested_at desc);
create index if not exists phone_signin_requests_ip_idx
  on public.phone_signin_requests (ip, requested_at desc);
create index if not exists phone_signin_requests_member_idx
  on public.phone_signin_requests (member_id, requested_at desc) where member_id is not null;
create index if not exists phone_signin_requests_user_idx
  on public.phone_signin_requests (user_id, used_at desc) where user_id is not null;
create index if not exists phone_signin_requests_requested_idx
  on public.phone_signin_requests (requested_at);

alter table public.phone_signin_requests enable row level security;
revoke all on public.phone_signin_requests from anon, authenticated;
grant select, insert, update, delete on public.phone_signin_requests to service_role;

-- כל הודעת "כניסה ל-CRM" - גם עם קוד שגוי - נרשמת כאן לפי הנייד ששלח. בלי זה
-- מגבלת הקצב הייתה סופרת רק פגיעות, וניחוש קודים היה בלתי מוגבל: ניחוש שפוגע
-- תופס בקשה של דפדפן אחר (login-CSRF).
create table if not exists public.phone_signin_attempts (
  id        bigint generated always as identity primary key,
  from_e164 text not null,
  at        timestamptz not null default now()
);
create index if not exists phone_signin_attempts_from_idx
  on public.phone_signin_attempts (from_e164, at desc);

alter table public.phone_signin_attempts enable row level security;
revoke all on public.phone_signin_attempts from anon, authenticated;
grant select, insert, delete on public.phone_signin_attempts to service_role;

-- ---------------------------------------------------------------------------
-- 3. מי רשאי/ת. נקודה אחת להודעה, לכפתור, למתן ה-token ולשיוך, כדי שלא יחלקו
--    על "מי מותר".
-- ---------------------------------------------------------------------------
-- הזמנה בתוקף לכרטיס (אותו משרד, ממתינה, לא בוטלה, לא פגה)
create or replace function public._member_live_invite(p_member_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.id
    from public.agency_invitations i
    join public.agency_members m on m.id = i.member_id and m.agency_id = i.agency_id
   where i.member_id = p_member_id
     and i.status = 'pending' and i.revoked_at is null and i.expires_at > now()
   order by i.created_at desc
   limit 1;
$$;

revoke all on function public._member_live_invite(uuid) from public, anon, authenticated;
grant execute on function public._member_live_invite(uuid) to service_role;

-- ‏kind: invite (כרטיס ממתין) או returning (מחובר). שורה ריקה = לא רשאי/ת.
-- ‏plpgsql ולא sql: היא קוראת את auth.mfa_factors, שאינה במסד של ה-CI, וגוף
-- sql נבדק כבר ביצירה (20280506090000). ו-_mfa_enrolled אינה מתאימה כאן: היא
-- עונה רק על המשתמש/ת המחובר/ת (auth.uid()), ומ-service_role הייתה מחזירה
-- false תמיד ומכבה את הבדיקה בשקט.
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
     or m.released_at is not null or m.closed_at is not null
     or coalesce(m.role, '') = 'manager' or coalesce(m.is_platform_admin, false) then
    return;
  end if;

  if m.user_id is null then
    -- מוזמן/ת: כרטיס ממתין עם הזמנה בתוקף
    v_inv := public._member_live_invite(m.id);
    if v_inv is not null then
      return query select 'invite'::text, null::uuid, v_inv;
    end if;
    return;
  end if;

  -- כרטיס מחובר: פעיל, הנייד אומת בידי בעל/ת החשבון ולא הוחלף מאז, החשבון
  -- אינו מנהל/ת בשום כרטיס אחר, ובלי אימות דו-שלבי
  if m.active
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

-- הכרטיס שהנייד הזה שייך לו (‏phone_e164 ייחודי, 20260824090000)
create or replace function public._phone_signin_member_by_phone(p_from text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.agency_members m
   where m.phone_e164 = p_from and coalesce(p_from, '') <> ''
   limit 1;
$$;

revoke all on function public._phone_signin_member_by_phone(text) from public, anon, authenticated;
grant execute on function public._phone_signin_member_by_phone(text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. הדפדפן פותח בקשה (דרך phone-signin). מגבלת קצב: 20 בקשות לכתובת IP בשעה.
--    הקוד ייחודי בין הבקשות הפתוחות, כדי שהודעה לא תתפוס בקשה של אחר/ת.
-- ---------------------------------------------------------------------------
create or replace function public.phone_signin_start(p_secret_hash text, p_device text, p_ip text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_try  int := 0;
begin
  if coalesce(length(p_secret_hash), 0) < 32 then
    return jsonb_build_object('ok', false, 'reason', 'bad_request');
  end if;
  -- ניקוי: בקשה ישנה מ-30 יום אינה נדרשת גם ליומן (כמו lawyer_lead_submit)
  delete from public.phone_signin_requests where requested_at < now() - interval '30 days';
  delete from public.phone_signin_attempts where at < now() - interval '1 day';
  if coalesce(p_ip, '') <> '' and (select count(*) from public.phone_signin_requests r
                                    where r.ip = p_ip and r.requested_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  loop
    v_try := v_try + 1;
    -- ‏gen_random_uuid ולא random(): מקור אקראיות קריפטוגרפי, בלי הרחבה
    v_code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.phone_signin_requests r
                           where r.code = v_code and r.requested_at > now() - interval '15 minutes');
    if v_try >= 20 then
      return jsonb_build_object('ok', false, 'reason', 'busy');
    end if;
  end loop;

  insert into public.phone_signin_requests (code, secret_hash, device, ip)
  -- המכשיר מוצג בשאלה "זה את/ה?", ולכן רק מרשימה סגורה: טקסט חופשי מהדפדפן
  -- היה נותן לתוקף לכתוב שם "אישור עדכון חשבון".
  values (v_code, p_secret_hash,
          case when p_device ~ '^(Chrome|Safari|Firefox|Edge|Samsung Internet|דפדפן) (במחשב|בטלפון|בטאבלט)$'
               then p_device end,
          nullif(p_ip, ''));
  return jsonb_build_object('ok', true, 'code', v_code);
end;
$$;

revoke all on function public.phone_signin_start(text, text, text) from public, anon, authenticated;
grant execute on function public.phone_signin_start(text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. ההודעה "כניסה ל-CRM NNNNNN" הגיעה (ה-webhook). ‏ok:false אחד לכל כשל -
--    "אין קוד", "נייד לא רשום" ו"מנהל/ת" נראים זהים, אחרת זו שאילתה שבודקת
--    אילו ניידים רשומים. מגבלה: 5 ניסיונות לנייד בשעה, גם עם קוד שגוי.
-- ---------------------------------------------------------------------------
create or replace function public.phone_signin_verify(p_code text, p_from text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req    public.phone_signin_requests%rowtype;
  v_member uuid := public._phone_signin_member_by_phone(coalesce(p_from, ''));
  v_kind   text;
  v_name   text;
  v_agency text;
begin
  select e.kind into v_kind from public._phone_signin_eligible(v_member, p_from) e;
  if v_kind is null then
    return jsonb_build_object('ok', false);
  end if;
  -- 5 ניסיונות לנייד בשעה, **כולל קוד שגוי**. נייד שאינו רשאי/ת לא נרשם: לא
  -- הייתה לו בקשה לתפוס.
  if (select count(*) from public.phone_signin_attempts t
       where t.from_e164 = p_from and t.at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  insert into public.phone_signin_attempts (from_e164) values (p_from);

  select * into v_req
    from public.phone_signin_requests r
   where r.code = btrim(coalesce(p_code, ''))
     and r.requested_at > now() - interval '5 minutes'
     and r.member_id is null and r.denied_at is null
   order by r.requested_at desc
   limit 1
   for update;
  if v_req.id is null then
    return jsonb_build_object('ok', false);
  end if;

  update public.phone_signin_requests
     set member_id = v_member, from_e164 = p_from
   where id = v_req.id;

  select m.display_name, a.name into v_name, v_agency
    from public.agency_members m left join public.agencies a on a.id = m.agency_id
   where m.id = v_member;

  return jsonb_build_object(
    'ok',          true,
    'kind',        v_kind,
    'first_name',  nullif(split_part(btrim(coalesce(v_name, '')), ' ', 1), ''),
    'agency_name', v_agency,
    'device',      v_req.device,
    'minutes_ago', greatest(0, floor(extract(epoch from now() - v_req.requested_at) / 60))::int);
end;
$$;

revoke all on function public.phone_signin_verify(text, text) from public, anon, authenticated;
grant execute on function public.phone_signin_verify(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 6. הכפתור. ‏10 דקות מהבקשה, רק אחרי שההודעה עצמה הגיעה מאותו נייד, והנייד
--    עדיין רשאי (כרטיס שהשתנה בין ההודעה לכפתור - נדחה).
--    "לא אני": הבקשה נסגרת, ובעל/ת הכרטיס (כשהוא מחובר) ומנהלי הפלטפורמה
--    מקבלים התראה - עד 3 התראות כאלה לכרטיס ביום, כדי שהלחצן לא יהפוך לספאם.
-- ---------------------------------------------------------------------------
create or replace function public.phone_signin_answer(p_code text, p_from text, p_yes boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req    public.phone_signin_requests%rowtype;
  v_member uuid := public._phone_signin_member_by_phone(coalesce(p_from, ''));
  v_name   text;
  v_denied int;
begin
  if not exists (select 1 from public._phone_signin_eligible(v_member, p_from)) then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_req
    from public.phone_signin_requests r
   where r.code = btrim(coalesce(p_code, ''))
     and r.member_id = v_member and r.from_e164 = p_from
     and r.requested_at > now() - interval '10 minutes'
   order by r.requested_at desc
   limit 1
   for update;
  -- המצב נבדק **אחרי** הנעילה: שתי לחיצות באותו רגע עברו שתיהן את החיפוש
  if v_req.id is null or v_req.confirmed_at is not null or v_req.denied_at is not null then
    return jsonb_build_object('ok', false);
  end if;

  if p_yes then
    update public.phone_signin_requests set confirmed_at = now() where id = v_req.id;
    return jsonb_build_object('ok', true, 'answer', 'yes');
  end if;

  update public.phone_signin_requests set denied_at = now() where id = v_req.id;

  select count(*) into v_denied from public.phone_signin_requests r
   where r.member_id = v_member and r.denied_at > now() - interval '1 day';
  if v_denied <= 3 then
    select coalesce(nullif(btrim(m.display_name), ''), 'סוכן/ת') into v_name
      from public.agency_members m where m.id = v_member;
    begin
      insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
      select t.id, t.type, t.title, t.body, null, false
        from (
          -- בעל/ת הכרטיס, כשהוא מחובר: מישהו ניסה להיכנס לחשבון שלו/ה
          select m.id, 'system' as type,
                 'ניסיון כניסה לחשבון שלך נחסם' as title,
                 'מישהו פתח כניסה ל-CRM בשמך, ודחית אותה מהנייד. לא נדרש דבר נוסף. אם זה חוזר, כדאי לפנות אלינו.' as body
            from public.agency_members m
           where m.id = v_member and m.user_id is not null
          union all
          -- מנהלי הפלטפורמה: אירוע אבטחה (כמו _alert_platform_admin_granted)
          select p.id, 'security_alert',
                 'ניסיון כניסה בנייד נדחה - ' || v_name,
                 v_name || ' לחץ/ה "לא אני" על בקשת כניסה בנייד (' || coalesce(v_req.device, 'מכשיר לא מזוהה')
                   || coalesce(', ' || v_req.ip, '') || '). ייתכן ניסיון פישינג.'
            from public.agency_members p
           where p.is_platform_admin and p.active and p.user_id is not null
        ) t;
    exception when others then
      raise warning 'phone_signin_answer notify: %', sqlerrm;
    end;
  end if;
  return jsonb_build_object('ok', true, 'answer', 'no');
end;
$$;

revoke all on function public.phone_signin_answer(text, text, boolean) from public, anon, authenticated;
grant execute on function public.phone_signin_answer(text, text, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 7. הדפדפן שואל (phone-signin poll עם הסוד). אחרי "זה אני" - פעם אחת בלבד -
--    מחזירה את הכרטיס ואת החשבון שה-token יינתן לו, ומסמנת used_at.
--    מוזמן/ת: phone-signin מוצאת או יוצרת את החשבון לפי הכתובת הפנימית, ולכן
--    כניסה חוזרת לפני שהשיוך הושלם מגיעה לאותו חשבון.
-- ---------------------------------------------------------------------------
create or replace function public.phone_signin_poll(p_secret_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req   public.phone_signin_requests%rowtype;
  v_phone text;
  v_el    record;
begin
  select * into v_req from public.phone_signin_requests r
   where r.secret_hash = coalesce(p_secret_hash, '') for update;
  if v_req.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_req.used_at is not null then
    return jsonb_build_object('status', 'used');
  end if;
  if v_req.denied_at is not null then
    return jsonb_build_object('status', 'denied');
  end if;
  if v_req.requested_at < now() - interval '10 minutes' then
    return jsonb_build_object('status', 'expired');
  end if;
  if v_req.confirmed_at is null then
    return jsonb_build_object('status', case when v_req.member_id is null then 'waiting' else 'confirming' end,
                              'code', v_req.code);
  end if;

  -- עדיין רשאי/ת? (הנייד, ההזמנה או התפקיד יכלו להשתנות מאז ההודעה.) נבדק מול
  -- הנייד **ששלח**, ולא מול מה שבכרטיס עכשיו: נייד שהוחלף בינתיים נכשל כאן.
  v_phone := v_req.from_e164;
  select * into v_el from public._phone_signin_eligible(v_req.member_id, v_phone);
  if v_el.kind is null then
    update public.phone_signin_requests set denied_at = now() where id = v_req.id;
    return jsonb_build_object('status', 'not_allowed');
  end if;

  update public.phone_signin_requests set used_at = now() where id = v_req.id;
  return jsonb_build_object(
    'status',     'ready',
    'request_id', v_req.id,
    'kind',       v_el.kind,
    'member_id',  v_req.member_id,
    'user_id',    v_el.user_id,     -- returning: החשבון הקיים
    'invite_id',  v_el.invite_id,   -- invite: ההזמנה שהשיוך יסגור
    'phone_e164', v_phone);
end;
$$;

revoke all on function public.phone_signin_poll(text) from public, anon, authenticated;
grant execute on function public.phone_signin_poll(text) to service_role;

-- ---------------------------------------------------------------------------
-- 8. phone-signin רושמת לאיזה חשבון נכנסו. במוזמן/ת - גם הנייד כמאומת: מעכשיו
--    הוא הדרך של בעל/ת החשבון לחזור, כל עוד הכרטיס נושא אותו מספר.
-- ---------------------------------------------------------------------------
create or replace function public.phone_signin_attach_user(p_request_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req public.phone_signin_requests%rowtype;
begin
  select * into v_req from public.phone_signin_requests r where r.id = p_request_id for update;
  if v_req.id is null or v_req.used_at is null or v_req.used_at < now() - interval '5 minutes'
     or (v_req.user_id is not null and v_req.user_id <> p_user_id) then
    return jsonb_build_object('ok', false);
  end if;
  update public.phone_signin_requests set user_id = p_user_id where id = v_req.id;

  -- מוזמן/ת (הכרטיס עדיין ממתין): הנייד **ששלח את ההודעה** נרשם כמאומת, ורק
  -- אם הוא עדיין הנייד שבכרטיס. נייד שמנהל/ת הזין/ה אחרי האישור לא אומת בידי איש.
  insert into public.agent_verified_phones (member_id, phone_e164, via)
  select m.id, v_req.from_e164, 'phone_signin'
    from public.agency_members m
   where m.id = v_req.member_id and m.user_id is null
     and v_req.from_e164 is not null and m.phone_e164 = v_req.from_e164
  on conflict (member_id) do update
    set phone_e164 = excluded.phone_e164, verified_at = now(), via = excluded.via;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.phone_signin_attach_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.phone_signin_attach_user(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 9. השיוך: join-agency (‏service_role, עם החשבון המחובר) שואלת אם החשבון הזה
--    נכנס בנייד לכרטיס ממתין בשעה האחרונה. זה המסלול שמחליף את השוואת המייל
--    (‏classifyInvite היה מחזיר mismatch לכתובת הפנימית), ועדיין דרך שער הרישיון.
-- ---------------------------------------------------------------------------
create or replace function public.phone_signin_join_target(p_user_id uuid)
returns table (member_id uuid, invite_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select r.member_id, e.invite_id
    from public.phone_signin_requests r
    join public.agency_members m on m.id = r.member_id
    cross join lateral public._phone_signin_eligible(m.id, r.from_e164) e
   where r.user_id = p_user_id
     and r.used_at > now() - interval '1 hour'
     and e.kind = 'invite'
   order by r.used_at desc
   limit 1;
$$;

revoke all on function public.phone_signin_join_target(uuid) from public, anon, authenticated;
grant execute on function public.phone_signin_join_target(uuid) to service_role;
