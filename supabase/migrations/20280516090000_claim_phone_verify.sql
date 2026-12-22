-- ============================================================================
-- בקשת שיוך שמאושרת מהנייד שבכרטיס (שלב 3, החלופה הצרה לכניסה עם הנייד)
--
-- מוזמן/ת שנכנס/ה עם מייל אחר מזה שאליו נשלחה ההזמנה מקבל/ת היום בקשת שיוך
-- שממתינה למנהל/ת המשרד (‏join-agency, ‏`invite_mismatch`). את הנייד המנהל/ת
-- כבר הזין/ה בהזמנה, ולכן הודעה **נכנסת** מהנייד הזה מוכיחה את אותו דבר שהמייל
-- היה מוכיח: ההזמנה הגיעה לאדם הזה.
--
-- הזרימה:
--   1. ‏join-agency ‏`claim_phone_start` - שורה כאן עם קוד בן 6 ספרות, לבקשה
--      הממתינה של החשבון המחובר.
--   2. מהנייד: "אישור הצטרפות 482193". ה-webhook קורא ל-`claim_phone_verify`,
--      שבודקת שה-`from` הוא הנייד שבכרטיס הממתין, ועונה בשני כפתורים שמראים
--      **לאיזה חשבון** החיבור (הכתובת המלאה של מי שביקש/ה).
--   3. "✅ כן, זה אני" -> ‏`claim_phone_answer(..., true)` רושמת `confirmed_at`.
--      ‏"❌ לא אני" -> הבקשה נדחית, ומנהלי המשרד מקבלים התראה.
--   4. הדפדפן (‏`claim_phone_status`) רואה את האישור ומשייך באותו מסלול של
--      אישור מנהל/ת (‏approveClaim ב-join-agency: שער הרישיון, ההטבה, ההתראה).
--
-- **למה כפתור ולא ההודעה עצמה:** מי שמחזיק/ה בקישור ההזמנה (הועבר, צולם)
-- יכול/ה לפתוח בקשה ולשכנע את המוזמן/ת "לשלוח את ההודעה הזו". הכפתור מראה את
-- המייל של החשבון שיחובר, והמוזמן/ת רואה שזה לא שלו/ה.
--
-- **רק כרטיס ממתין** (‏`user_id is null`): בכרטיס שכבר מחובר, הנייד יכול
-- להשתנות בידי מנהל/ת, ולכן הוא אינו הוכחה לבעלות. ‏docs/agent-invitations.md.
-- ============================================================================

create table if not exists public.claim_phone_verifications (
  id           uuid primary key default gen_random_uuid(),
  claim_id     uuid not null references public.agency_member_claims(id) on delete cascade,
  member_id    uuid not null references public.agency_members(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  nonce        text not null check (nonce ~ '^[0-9]{6}$'),
  requested_at timestamptz not null default now(),
  messaged_at  timestamptz,   -- ההודעה הגיעה מהנייד שבכרטיס
  confirmed_at timestamptz,   -- "כן, זה אני"
  denied_at    timestamptz,   -- "לא אני"
  used_at      timestamptz    -- join-agency שייך לפיה
);

-- ‏לא ייחודי: קוד יכול לחזור בבקשה שפגה. הבחירה היא לפי הקוד **והנייד**, ובתוך
-- חלון של 10 דקות, ולכן שני קודים זהים בשני כרטיסים אינם מתערבבים.
create index if not exists claim_phone_verifications_nonce_idx
  on public.claim_phone_verifications (nonce, requested_at desc);
create index if not exists claim_phone_verifications_user_idx
  on public.claim_phone_verifications (user_id, requested_at desc);
create index if not exists claim_phone_verifications_claim_idx
  on public.claim_phone_verifications (claim_id, requested_at desc);

alter table public.claim_phone_verifications enable row level security;
revoke all on public.claim_phone_verifications from anon, authenticated;
grant select, insert, update, delete on public.claim_phone_verifications to service_role;

-- ---------------------------------------------------------------------------
-- השורה הפתוחה שהקוד והנייד מצביעים עליה. נקודה אחת לשתי הפונקציות, כדי
-- שהודעה וכפתור לא יחלקו על "מה נחשב בתוקף".
-- ---------------------------------------------------------------------------
create or replace function public._claim_phone_open(p_nonce text, p_from text, p_window interval)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.id
    from public.claim_phone_verifications v
    join public.agency_member_claims c
      on c.id = v.claim_id and c.status = 'pending' and c.user_id = v.user_id
     and c.via = 'invite_mismatch'
    join public.agency_members m
      on m.id = v.member_id and m.user_id is null and m.released_at is null
     and m.phone_e164 = p_from
   where v.nonce = p_nonce
     and v.requested_at > now() - p_window
     and v.denied_at is null and v.confirmed_at is null
   order by v.requested_at desc
   limit 1;
$$;

revoke all on function public._claim_phone_open(text, text, interval) from public, anon, authenticated;
grant execute on function public._claim_phone_open(text, text, interval) to service_role;

-- ---------------------------------------------------------------------------
-- ההודעה "אישור הצטרפות NNNNNN" הגיעה. ‏ok:false לא מבחין בין "אין קוד כזה"
-- לבין "נשלח מנייד אחר" - אחרת זו שאילתה שבודקת אילו ניידים רשומים.
-- ---------------------------------------------------------------------------
create or replace function public.claim_phone_verify(p_nonce text, p_from text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid := public._claim_phone_open(btrim(coalesce(p_nonce, '')), coalesce(p_from, ''), interval '10 minutes');
  v_email text;
  v_name  text;
  v_agency text;
begin
  if v_id is null then
    return jsonb_build_object('ok', false);
  end if;

  update public.claim_phone_verifications
     set messaged_at = coalesce(messaged_at, now())
   where id = v_id;

  select lower(btrim(coalesce(c.claim_email, ''))), m.display_name, a.name
    into v_email, v_name, v_agency
    from public.claim_phone_verifications v
    join public.agency_member_claims c on c.id = v.claim_id
    join public.agency_members m on m.id = v.member_id
    left join public.agencies a on a.id = m.agency_id
   where v.id = v_id;

  return jsonb_build_object(
    'ok',          true,
    'first_name',  nullif(split_part(btrim(coalesce(v_name, '')), ' ', 1), ''),
    'agency_name', v_agency,
    -- הכתובת **המלאה**: היא של מי שמבקש/ת להתחבר, ומי שמאשר/ת צריך/ה לזהות
    -- אותה. רמז (אות ראשונה ודומיין) קל לזייף: התוקף בוחר/ת כתובת שהרמז שלה
    -- זהה לזה של המוזמן/ת.
    'account',     nullif(v_email, ''));
end;
$$;

revoke all on function public.claim_phone_verify(text, text) from public, anon, authenticated;
grant execute on function public.claim_phone_verify(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- הכפתור. ‏15 דקות מהבקשה (10 להודעה, ועוד זמן ללחיצה), ורק אחרי שההודעה
-- עצמה הגיעה מאותו נייד.
-- ---------------------------------------------------------------------------
create or replace function public.claim_phone_answer(p_nonce text, p_from text, p_yes boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id     uuid := public._claim_phone_open(btrim(coalesce(p_nonce, '')), coalesce(p_from, ''), interval '15 minutes');
  v_row    public.claim_phone_verifications%rowtype;
  v_name   text;
  v_agency uuid;
begin
  if v_id is null then
    return jsonb_build_object('ok', false);
  end if;
  -- הבקשה והשורה נעולות, והמצב נבדק שוב **אחרי** הנעילה: שתי לחיצות באותו
  -- רגע ("כן" ואז "לא אני", או webhook שנשלח פעמיים) עברו שתיהן את
  -- _claim_phone_open, והשנייה הייתה דוחה בקשה שכבר אושרה ומתריעה לשווא.
  select * into v_row from public.claim_phone_verifications where id = v_id for update;
  perform 1 from public.agency_member_claims
   where id = v_row.claim_id and status = 'pending' for update;
  if not found or v_row.messaged_at is null
     or v_row.confirmed_at is not null or v_row.denied_at is not null then
    return jsonb_build_object('ok', false);
  end if;

  if p_yes then
    update public.claim_phone_verifications set confirmed_at = now() where id = v_id;
    return jsonb_build_object('ok', true, 'answer', 'yes');
  end if;

  update public.claim_phone_verifications set denied_at = now() where id = v_id;
  -- ‏decided_by ריק = נסגרה בלי מנהל/ת (כמו בסגירה האוטומטית ב-bind). בקשה
  -- כזו אינה חוסמת בקשה חדשה מאותו חשבון, כי מי שלחץ/ה אולי טעה/תה.
  update public.agency_member_claims
     set status = 'rejected', decided_at = now(), decided_by = null
   where id = v_row.claim_id and status = 'pending';

  select m.display_name, m.agency_id into v_name, v_agency
    from public.agency_members m where m.id = v_row.member_id;
  v_name := coalesce(nullif(btrim(v_name), ''), 'סוכן/ת שהוזמן/ה');
  begin
    insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
    select m.id, 'system',
           'ניסיון חיבור לכרטיס של ' || v_name || ' נדחה',
           v_name || ' דחה/תה מהנייד בקשה לחבר חשבון אחר לכרטיס. אם ההזמנה הועברה למישהו אחר, כדאי לבטל אותה ולשלוח חדשה.',
           '/crm?goto=accTeam', false
      from public.agency_members m
     where m.agency_id = v_agency
       and m.role = 'manager'
       and m.active
       and m.user_id is not null;
  exception when others then
    raise warning 'claim_phone_answer notify: %', sqlerrm;
  end;
  return jsonb_build_object('ok', true, 'answer', 'no');
end;
$$;

revoke all on function public.claim_phone_answer(text, text, boolean) from public, anon, authenticated;
grant execute on function public.claim_phone_answer(text, text, boolean) to service_role;

select public.crm_update_propose(
  'invite-phone-approve',
  'הזמנה לצוות: מי שנכנס/ה עם מייל אחר מאשר/ת מהנייד',
  E'מוזמן/ת שנכנס/ה עם כתובת מייל אחרת מזו שאליה נשלחה ההזמנה יכול/ה עכשיו להשלים את ההצטרפות בעצמו/ה: שולח/ת הודעה לגבריאלה מהנייד שהזנת בהזמנה, ומאשר/ת בכפתור.\n\n'
  || E'• פחות בקשות חיבור מחכות לאישורך\n'
  || E'• אם מישהו אחר ניסה להתחבר לכרטיס והסוכן/ת דחה/תה מהנייד, מגיעה אליך התראה',
  'managers',
  'accTeam');
