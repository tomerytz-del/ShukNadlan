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
  device       text,          -- "Chrome במחשב" - מה שגבריאלה מראה בשאלה
  ip           text,
  requested_at timestamptz not null default now(),
  member_id    uuid references public.agency_members(id) on delete cascade,
  kind         text check (kind in ('invite', 'returning')),
  messaged_at  timestamptz,   -- ההודעה הגיעה מנייד שמותר לו
  confirmed_at timestamptz,   -- "✅ זה אני"
  denied_at    timestamptz,   -- "❌ לא אני"
  used_at      timestamptz,   -- phone-signin נתנה token (פעם אחת)
  user_id      uuid references auth.users(id) on delete set null  -- החשבון שנכנס
);

create index if not exists phone_signin_requests_code_idx
  on public.phone_signin_requests (code, requested_at desc);
create index if not exists phone_signin_requests_ip_idx
  on public.phone_signin_requests (ip, requested_at desc);
create index if not exists phone_signin_requests_member_idx
  on public.phone_signin_requests (member_id, requested_at desc);
create index if not exists phone_signin_requests_user_idx
  on public.phone_signin_requests (user_id, used_at desc);

alter table public.phone_signin_requests enable row level security;
revoke all on public.phone_signin_requests from anon, authenticated;
grant select, insert, update, delete on public.phone_signin_requests to service_role;

-- ---------------------------------------------------------------------------
-- 3. הכרטיס שהנייד הזה רשאי להיכנס אליו, ואיזה סוג כניסה. נקודה אחת להודעה,
--    לכפתור ולמתן ה-token, כדי שלא יחלקו על "מי מותר".
-- ---------------------------------------------------------------------------
create or replace function public._phone_signin_member(p_from text)
returns table (member_id uuid, kind text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id,
         case when m.user_id is null then 'invite' else 'returning' end
    from public.agency_members m
   where m.phone_e164 = p_from
     and coalesce(p_from, '') <> ''
     and m.released_at is null
     and m.closed_at is null
     and coalesce(m.role, '') <> 'manager'
     and not coalesce(m.is_platform_admin, false)
     and (
           -- מוזמן/ת: כרטיס ממתין עם הזמנה בתוקף
           (m.user_id is null
            and exists (select 1 from public.agency_invitations i
                         where i.member_id = m.id and i.agency_id = m.agency_id
                           and i.status = 'pending' and i.revoked_at is null
                           and i.expires_at > now()))
           -- כרטיס מחובר: פעיל, הנייד אומת בידי בעל/ת החשבון ולא הוחלף מאז,
           -- החשבון אינו מנהל/ת בשום כרטיס אחר, ובלי אימות דו-שלבי
        or (m.user_id is not null and m.active
            and exists (select 1 from public.agent_verified_phones v
                         where v.member_id = m.id and v.phone_e164 = p_from)
            and not exists (select 1 from public.agency_members o
                             where o.user_id = m.user_id and o.id <> m.id
                               and (o.role = 'manager' or coalesce(o.is_platform_admin, false)))
            and not exists (select 1 from public.agent_wa_2fa t where t.user_id = m.user_id)
            and not exists (select 1 from auth.mfa_factors f
                             where f.user_id = m.user_id and f.status = 'verified'))
         )
   -- ‏phone_e164 ייחודי (20260824090000), ולכן לכל היותר שורה אחת
   limit 1;
$$;

revoke all on function public._phone_signin_member(text) from public, anon, authenticated;
grant execute on function public._phone_signin_member(text) to service_role;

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
  if coalesce(p_ip, '') <> '' and (select count(*) from public.phone_signin_requests r
                                    where r.ip = p_ip and r.requested_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  loop
    v_try := v_try + 1;
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from public.phone_signin_requests r
                           where r.code = v_code and r.requested_at > now() - interval '15 minutes');
    if v_try >= 20 then
      return jsonb_build_object('ok', false, 'reason', 'busy');
    end if;
  end loop;

  insert into public.phone_signin_requests (code, secret_hash, device, ip)
  values (v_code, p_secret_hash, left(nullif(btrim(coalesce(p_device, '')), ''), 60), nullif(p_ip, ''));
  return jsonb_build_object('ok', true, 'code', v_code);
end;
$$;

revoke all on function public.phone_signin_start(text, text, text) from public, anon, authenticated;
grant execute on function public.phone_signin_start(text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. ההודעה "כניסה ל-CRM NNNNNN" הגיעה (ה-webhook). ‏ok:false אחד לכל כשל -
--    "אין קוד", "נייד לא רשום" ו"מנהל/ת" נראים זהים, אחרת זו שאילתה שבודקת
--    אילו ניידים רשומים. מגבלה: 5 בקשות לכרטיס בשעה.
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
  v_member uuid;
  v_kind   text;
  v_name   text;
  v_agency text;
begin
  select * into v_member, v_kind from public._phone_signin_member(coalesce(p_from, ''));
  if v_member is null then
    return jsonb_build_object('ok', false);
  end if;
  if (select count(*) from public.phone_signin_requests r
       where r.member_id = v_member and r.requested_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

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
     set member_id = v_member, kind = v_kind, messaged_at = now()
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
  v_member uuid;
  v_name   text;
  v_denied int;
begin
  select m.member_id into v_member from public._phone_signin_member(coalesce(p_from, '')) m;
  if v_member is null then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_req
    from public.phone_signin_requests r
   where r.code = btrim(coalesce(p_code, ''))
     and r.member_id = v_member
     and r.requested_at > now() - interval '10 minutes'
   order by r.requested_at desc
   limit 1
   for update;
  -- המצב נבדק **אחרי** הנעילה: שתי לחיצות באותו רגע עברו שתיהן את החיפוש
  if v_req.id is null or v_req.messaged_at is null
     or v_req.confirmed_at is not null or v_req.denied_at is not null or v_req.used_at is not null then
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
      select t.id, 'system', t.title, t.body, null, false
        from (
          -- בעל/ת הכרטיס, כשהוא מחובר: מישהו ניסה להיכנס לחשבון שלו/ה
          select m.id,
                 'ניסיון כניסה לחשבון שלך נחסם' as title,
                 'מישהו פתח כניסה ל-CRM בשמך, ודחית אותה מהנייד. לא נדרש דבר נוסף. אם זה חוזר, כדאי לפנות אלינו.' as body
            from public.agency_members m
           where m.id = v_member and m.user_id is not null
          union all
          select p.id,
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
--    ‏prior_user_id: מוזמן/ת שכבר נכנס/ה בנייד ועוד לא הושלם השיוך (שער
--    הרישיון ננטש) - אותו חשבון שוב, ולא חשבון שני.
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
  v_ok    uuid;
  v_user  uuid;
  v_prior uuid;
  v_phone text;
  v_inv   uuid;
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
    return jsonb_build_object('status', case when v_req.messaged_at is null then 'waiting' else 'confirming' end,
                              'code', v_req.code);
  end if;

  -- עדיין רשאי/ת? (הנייד, ההזמנה או התפקיד יכלו להשתנות מאז ההודעה)
  select m.phone_e164, m.user_id into v_phone, v_user
    from public.agency_members m where m.id = v_req.member_id;
  select s.member_id into v_ok from public._phone_signin_member(v_phone) s where s.member_id = v_req.member_id;
  if v_ok is null then
    update public.phone_signin_requests set denied_at = now() where id = v_req.id;
    return jsonb_build_object('status', 'not_allowed');
  end if;

  if v_user is null then
    select r.user_id into v_prior from public.phone_signin_requests r
     where r.member_id = v_req.member_id and r.user_id is not null
     order by r.used_at desc nulls last limit 1;
    select i.id into v_inv from public.agency_invitations i
     where i.member_id = v_req.member_id and i.status = 'pending'
       and i.revoked_at is null and i.expires_at > now()
     order by i.created_at desc limit 1;
  end if;

  update public.phone_signin_requests set used_at = now() where id = v_req.id;
  return jsonb_build_object(
    'status',        'ready',
    'request_id',    v_req.id,
    'kind',          v_req.kind,
    'member_id',     v_req.member_id,
    'user_id',       v_user,
    'prior_user_id', v_prior,
    'invite_id',     v_inv,
    'phone_e164',    v_phone);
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

  if v_req.kind = 'invite' then
    insert into public.agent_verified_phones (member_id, phone_e164, via)
    select m.id, m.phone_e164, 'phone_signin'
      from public.agency_members m where m.id = v_req.member_id and m.phone_e164 is not null
    on conflict (member_id) do update
      set phone_e164 = excluded.phone_e164, verified_at = now(), via = excluded.via;
  end if;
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
  select r.member_id,
         (select i.id from public.agency_invitations i
           where i.member_id = r.member_id and i.status = 'pending'
             and i.revoked_at is null and i.expires_at > now()
           order by i.created_at desc limit 1)
    from public.phone_signin_requests r
    join public.agency_members m on m.id = r.member_id
   where r.user_id = p_user_id
     and r.kind = 'invite'
     and r.used_at > now() - interval '1 hour'
     and m.user_id is null and m.released_at is null
     and exists (select 1 from public._phone_signin_member(m.phone_e164) s where s.member_id = m.id)
   order by r.used_at desc
   limit 1;
$$;

revoke all on function public.phone_signin_join_target(uuid) from public, anon, authenticated;
grant execute on function public.phone_signin_join_target(uuid) to service_role;
