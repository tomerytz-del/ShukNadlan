-- ============================================================================
-- מסך המוזמן/ת (docs/onboarding-redesign.md, שלב 2, PR ה)
--
-- 1. ‏`agency_invite_preview(token)` - מה שמסך הכניסה מראה למי שפתח/ה קישור
--    הזמנה, **לפני** שיש חשבון: "דנה, נדל״ן העמק מחכה לך". עד היום המסך אמר
--    "הוזמנת להצטרף לצוות משרד" בלי לומר לאיזה, ומוזמן/ת שנכנס/ה עם כתובת אחרת
--    מזו שהוזמנה גילה/תה את זה רק אחרי הכניסה (בקשת שיוך במקום שיוך).
--
--    ‏**מה יוצא ולמי:** רק למחזיק/ת האסימון (sha256 שלו מול `token_hash`; 24
--    בתים אקראיים, ולכן אין ניחוש), ורק מה שהמכתב עצמו כבר אמר: השם הפרטי, שם
--    המשרד והלוגו, ורמז לכתובת ("d***@gmail.com") - לא הכתובת המלאה ולא הנייד,
--    כי הקישור עובר בוואטסאפ ובהעברה. הזמנה שאינה בתוקף מחזירה סטטוס בלבד,
--    ושם המשרד רק כשהיא פגה (כדי לומר ממי לבקש קישור חדש). הסטטוסים זהים ל-
--    `classifyInvite` (‏`_shared/invite-token.ts`), בלי ההשוואה לכתובת - אין
--    עדיין חשבון להשוות אליו.
--
-- 2. ‏"דנה הצטרפה לצוות" למנהלי המשרד. עד היום רק מנהל/ת הפלטפורמה שמע/ה על
--    הצטרפות (`announcePlatformSignup`). **טריגר ולא קוד ב-join-agency**: כרטיס
--    ממתין מקבל `user_id` בשלושה מסלולים (קישור, התאמת אימייל, אישור בקשה),
--    וכל מסלול עתידי מקבל את ההתראה מעצמו. רק מעבר מ-null: החלפת חשבון של
--    כרטיס קיים (`docs/google-login.md`) אינה הצטרפות, וגם לא כרטיס שנולד עם
--    `user_id` (פתיחת משרד).
-- ============================================================================

create or replace function public.agency_invite_preview(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_inv    public.agency_invitations%rowtype;
  v_member record;
  v_agency record;
  v_email  text;
begin
  if p_token is null or length(btrim(p_token)) < 16 or length(p_token) > 200 then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_inv from public.agency_invitations
   where token_hash = encode(sha256(convert_to(btrim(p_token), 'UTF8')), 'hex')
   limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  -- ‏**אותו סדר בדיוק כמו `classifyInvite`** (‏`_shared/invite-token.ts`): פג
  -- לפני הכרטיס. סדר אחר נותן לאותו קישור תשובה אחת כאן ואחרת ב-join-agency.
  if v_inv.status = 'accepted' then return jsonb_build_object('status', 'used'); end if;
  if v_inv.status <> 'pending' then return jsonb_build_object('status', 'revoked'); end if;

  select nullif(btrim(a.name), '') as name, nullif(btrim(a.logo_url), '') as logo
    into v_agency from public.agencies a where a.id = v_inv.agency_id;

  if v_inv.expires_at is not null and v_inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired', 'agency_name', v_agency.name);
  end if;

  select m.display_name, m.user_id, m.released_at, m.agency_id into v_member
    from public.agency_members m where m.id = v_inv.member_id;
  if not found or v_member.agency_id is distinct from v_inv.agency_id then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_member.user_id is not null then return jsonb_build_object('status', 'used'); end if;
  if v_member.released_at is not null then return jsonb_build_object('status', 'revoked'); end if;

  v_email := lower(btrim(coalesce(v_inv.contact, '')));
  return jsonb_build_object(
    'status',      'valid',
    'first_name',  nullif(split_part(btrim(coalesce(v_member.display_name, '')), ' ', 1), ''),
    'agency_name', v_agency.name,
    'agency_logo', v_agency.logo,
    'email_hint',  case when position('@' in v_email) > 1
                        then left(v_email, 1) || '***' || substr(v_email, position('@' in v_email))
                   end);
end;
$$;

revoke all on function public.agency_invite_preview(text) from public, anon, authenticated;
grant execute on function public.agency_invite_preview(text) to anon, authenticated, service_role;


create or replace function public.agency_members_notify_team_join()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_name text := coalesce(nullif(btrim(new.display_name), ''), 'סוכן/ת חדש/ה');
begin
  -- ‏כשל בהתראה לעולם אינו מפיל את ההצטרפות עצמה
  begin
    insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
    select m.id, 'system',
           v_name || ' הצטרף/ה לצוות',
           v_name || ' נכנס/ה למערכת ומחובר/ת עכשיו למשרד.',
           '/crm?goto=accTeam', false
      from public.agency_members m
     where m.agency_id = new.agency_id
       and m.role = 'manager'
       and m.active
       and m.user_id is not null
       and m.id <> new.id;
  exception when others then
    raise warning 'agency_members_notify_team_join: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.agency_members_notify_team_join() from public, anon, authenticated;

drop trigger if exists agency_members_notify_team_join on public.agency_members;
create trigger agency_members_notify_team_join
  after update of user_id on public.agency_members
  for each row
  when (old.user_id is null and new.user_id is not null and new.agency_id is not null)
  execute function public.agency_members_notify_team_join();


select public.crm_update_propose(
  'invitee-screen',
  'הזמנה לצוות: מסך אישי למוזמן/ת, והתראה כשמצטרפים',
  E'מי שפותח/ת את קישור ההזמנה רואה עכשיו מסך עם השם שלו/ה ושם המשרד, ולאיזו כתובת מייל ההזמנה נשלחה.\n\n'
  || E'• כך פחות מוזמנים נכנסים עם מייל אחר, ופחות בקשות חיבור מגיעות לאישורך\n'
  || E'• כשסוכן/ת מהצוות מצטרף/ת, מגיעה אליך התראה, גם בוואטסאפ',
  'managers',
  'accTeam');
