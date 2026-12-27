-- ============================================================================
-- כניסה עם וואטסאפ - הפעלה בידי בעל/ת החשבון. הנימוק המלא, כולל מה נדחה ולמה:
-- docs/phone-login-proposal.md, "הפעלה בידי בעל/ת החשבון".
--
-- בקצרה: הקוד נוצר רק בתוך session של החשבון, וההודעה איתו חייבת להגיע מהנייד
-- שבכרטיס. לא רישום אוטומטי מהודעה נכנסת: מנהל/ת יכול/ה לשנות נייד של סוכן/ת.
--
-- וכלל הזכאות של כרטיס מחובר יוצא לפונקציה אחת (_phone_signin_account_block),
-- שגם הכניסה עצמה (_phone_signin_eligible) וגם ההפעלה קוראות לה. הגרסה הקודמת
-- של _phone_signin_eligible (20280604090000) נשמרת כאן כלשונה בהתנהגותה.
-- ============================================================================

-- 1. מקור הרישום: הרשמה מהנייד, הפעלה בידי בעל/ת החשבון, ורישום ידני של מנהל/ת הפלטפורמה
do $$
begin
  if exists (select 1 from pg_constraint
              where conrelid = 'public.agent_verified_phones'::regclass
                and conname = 'agent_verified_phones_via_check') then
    alter table public.agent_verified_phones drop constraint agent_verified_phones_via_check;
  end if;
  alter table public.agent_verified_phones
    add constraint agent_verified_phones_via_check
    check (via in ('phone_signin', 'owner_enable', 'manual'));
end $$;

-- 2. בקשות הפעלה. הקוד מוצג רק ב-session של בעל/ת החשבון.
create table if not exists public.phone_signin_enable_requests (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.agency_members(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  phone_e164   text not null,   -- הנייד שבכרטיס ברגע הבקשה. שינוי מאז = הבקשה נכשלת
  code         text not null check (code ~ '^[0-9]{6}$'),
  requested_at timestamptz not null default now(),
  done_at      timestamptz
);
create index if not exists phone_signin_enable_requests_code_idx
  on public.phone_signin_enable_requests (code, requested_at desc);
create index if not exists phone_signin_enable_requests_member_idx
  on public.phone_signin_enable_requests (member_id, requested_at desc);

alter table public.phone_signin_enable_requests enable row level security;
revoke all on public.phone_signin_enable_requests from anon, authenticated;
grant select, insert, update, delete on public.phone_signin_enable_requests to service_role;

comment on table public.phone_signin_enable_requests is
  'הפעלת כניסה עם וואטסאפ בידי בעל/ת החשבון: קוד שנוצר ב-session שלו/ה ונשלח מהנייד שבכרטיס. סגורה לדפדפן. docs/phone-login-proposal.md';

-- 3. הכלל האחד: מה מונע מכרטיס **מחובר** להיכנס בנייד, חוץ מהנייד המאומת עצמו.
--    null = אין מניעה. plpgsql (ולא sql) בגלל auth.mfa_factors, כמו _phone_signin_eligible.
create or replace function public._phone_signin_account_block(p_member public.agency_members)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_member.id is null or p_member.user_id is null or p_member.closed_at is not null
     or not (p_member.active or p_member.released_at is not null) then
    return 'no_card';
  end if;
  if coalesce(p_member.role, '') = 'manager' or coalesce(p_member.is_platform_admin, false)
     or exists (select 1 from public.agency_members o
                 where o.user_id = p_member.user_id and o.id <> p_member.id
                   and (o.role = 'manager' or coalesce(o.is_platform_admin, false))) then
    return 'manager';
  end if;
  if coalesce(p_member.phone_e164, '') = '' then
    return 'no_phone';
  end if;
  if exists (select 1 from public.agent_wa_2fa t where t.user_id = p_member.user_id)
     or exists (select 1 from auth.mfa_factors f
                 where f.user_id = p_member.user_id and f.status = 'verified') then
    return 'two_factor';
  end if;
  return null;
end;
$$;
revoke all on function public._phone_signin_account_block(public.agency_members) from public, anon, authenticated;
grant execute on function public._phone_signin_account_block(public.agency_members) to service_role;

-- 4. הכניסה עצמה, על אותו כלל. ההתנהגות זהה ל-20280604090000.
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

  -- כרטיס מחובר: הכלל האחד, והנייד אומת בידי בעל/ת החשבון ולא הוחלף מאז
  if public._phone_signin_account_block(m) is null
     and exists (select 1 from public.agent_verified_phones v
                  where v.member_id = m.id and v.phone_e164 = p_from) then
    return query select 'returning'::text, m.user_id, null::uuid;
  end if;
end;
$$;
revoke all on function public._phone_signin_eligible(uuid, text) from public, anon, authenticated;
grant execute on function public._phone_signin_eligible(uuid, text) to service_role;

-- 5. הכרטיס של החשבון המחובר: פעיל קודם, ואחריו כרטיס שנותק מהמשרד
--    (גם הוא נכנס בנייד, כדי לפתוח משרד או להצטרף לאחר).
create or replace function public._phone_signin_my_card()
returns public.agency_members
language sql
stable
security definer
set search_path = ''
as $$
  select a.* from public.agency_members a
   where a.user_id = (select auth.uid()) and a.closed_at is null
     and (a.active or a.released_at is not null)
   order by a.active desc
   limit 1;
$$;
revoke all on function public._phone_signin_my_card() from public, anon, authenticated;
grant execute on function public._phone_signin_my_card() to service_role;

-- 6. המצב למקטע ב"אימות כניסה". "פעיל" = הכניסה עצמה הייתה מכניסה עכשיו.
create or replace function public.phone_signin_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m public.agency_members := public._phone_signin_my_card();
begin
  return jsonb_build_object(
    'block',      public._phone_signin_account_block(m),
    'enabled',    m.id is not null
                  and exists (select 1 from public._phone_signin_eligible(m.id, m.phone_e164)),
    'phone_tail', right(coalesce(m.phone_e164, ''), 3));
end;
$$;
revoke all on function public.phone_signin_status() from public, anon, authenticated;
grant execute on function public.phone_signin_status() to authenticated;

-- 7. הסוכן/ת לוחץ/ת "הפעלה": קוד להודעה. 5 בקשות לכרטיס בשעה.
--    הקוד אינו חייב להיות ייחודי: האימות מחפש קוד **ונייד** יחד.
create or replace function public.phone_signin_enable_start()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  m     public.agency_members := public._phone_signin_my_card();
  v_blk text := public._phone_signin_account_block(m);
  v_code text;
begin
  if v_blk is not null then
    return jsonb_build_object('ok', false, 'reason', v_blk);
  end if;
  delete from public.phone_signin_enable_requests
   where member_id = m.id and requested_at < now() - interval '30 days';
  if (select count(*) from public.phone_signin_enable_requests r
       where r.member_id = m.id and r.requested_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  -- ‏gen_random_uuid ולא random(): מקור אקראיות קריפטוגרפי (כמו phone_signin_start)
  v_code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into public.phone_signin_enable_requests (member_id, user_id, phone_e164, code)
  values (m.id, m.user_id, m.phone_e164, v_code);
  return jsonb_build_object('ok', true, 'code', v_code);
end;
$$;
revoke all on function public.phone_signin_enable_start() from public, anon, authenticated;
grant execute on function public.phone_signin_enable_start() to authenticated;

-- 8. ההודעה "הפעלת כניסה בוואטסאפ NNNNNN" הגיעה (ה-webhook). ‏ok:false אחד לכל
--    כשל, כמו phone_signin_verify. הקוד בתוקף 10 דקות, רק מהנייד שהיה בכרטיס
--    בבקשה ועדיין בו, ולאותו חשבון. מגבלת הניסיונות משותפת לכניסה (אותה טבלה):
--    5 לנייד בשעה, בין שזו כניסה ובין שזו הפעלה.
create or replace function public.phone_signin_enable_verify(p_code text, p_from text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.phone_signin_enable_requests%rowtype;
  m public.agency_members%rowtype;
begin
  if coalesce(p_from, '') = '' then
    return jsonb_build_object('ok', false);
  end if;
  if (select count(*) from public.phone_signin_attempts t
       where t.from_e164 = p_from and t.at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  insert into public.phone_signin_attempts (from_e164) values (p_from);

  select * into r from public.phone_signin_enable_requests q
   where q.code = btrim(coalesce(p_code, ''))
     and q.phone_e164 = p_from
     and q.requested_at > now() - interval '10 minutes'
     and q.done_at is null
   order by q.requested_at desc
   limit 1
   for update;
  if r.id is null then
    return jsonb_build_object('ok', false);
  end if;

  select * into m from public.agency_members a where a.id = r.member_id;
  if m.user_id is distinct from r.user_id or m.phone_e164 is distinct from p_from
     or public._phone_signin_account_block(m) is not null then
    return jsonb_build_object('ok', false);
  end if;

  insert into public.agent_verified_phones (member_id, phone_e164, via)
  values (m.id, p_from, 'owner_enable')
  on conflict (member_id) do update
    set phone_e164 = excluded.phone_e164, verified_at = now(), via = excluded.via;
  update public.phone_signin_enable_requests set done_at = now() where id = r.id;

  return jsonb_build_object('ok', true,
    'first_name', nullif(split_part(btrim(coalesce(m.display_name, '')), ' ', 1), ''));
end;
$$;
revoke all on function public.phone_signin_enable_verify(text, text) from public, anon, authenticated;
grant execute on function public.phone_signin_enable_verify(text, text) to service_role;

-- 9. כיבוי בידי בעל/ת החשבון. חשבון שנכנס **רק** בנייד (בלי מייל וסיסמה) אינו
--    מכבה: זו דרך הכניסה היחידה שלו, כמו agency_members_phone_only_guard.
create or replace function public.phone_signin_disable()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if public._is_phone_only_account((select auth.uid())) then
    return jsonb_build_object('ok', false, 'reason', 'phone_only_account');
  end if;
  delete from public.agent_verified_phones v
   using public.agency_members m
   where v.member_id = m.id and m.user_id = (select auth.uid());
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.phone_signin_disable() from public, anon, authenticated;
grant execute on function public.phone_signin_disable() to authenticated;

-- "מה חדש": טיוטה בלבד, עולה רק באישור של תומר (הסקיל whats-new)
select public.crm_update_propose(
  'phone-signin-owner-enable-2026-12',
  'כניסה ל-CRM עם וואטסאפ, בלי סיסמה',
  E'אפשר להיכנס ל-CRM בהודעה אחת לגבריאלה מהנייד שבכרטיס שלך, בלי לזכור סיסמה.\n\n• מפעילים פעם אחת ב"אימות כניסה": לוחצים "הפעלה" ושולחים את ההודעה המוכנה\n• מעכשיו, במסך הכניסה לוחצים "כניסה עם וואטסאפ"\n• רק את/ה יכול/ה להפעיל, מתוך החשבון שלך ומהנייד שבכרטיס\n• לסוכנים בלבד: מנהלי משרדים ממשיכים להיכנס עם Google או אימייל וסיסמה',
  'all',
  'accSecurity');
