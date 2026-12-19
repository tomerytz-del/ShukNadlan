-- ============================================================================
-- הזמנות לצוות, שלב 4: מצב ההזמנה בפאנל הצוות, ופינוי האסימון הגלוי.
--
-- 1. **‏agency_pending_invites()** - מאז `20280425090000` הדפדפן אינו קורא את
--    `agency_invitations` (ההרשאות של anon ו-authenticated הוסרו). פאנל הצוות
--    ב-CRM צריך לדעת, לכל כרטיס ממתין, עד מתי הקישור האחרון תקף - כדי לסמן
--    "הקישור פג" ולהציע שליחה מחדש לפני שהסוכן/ת נתקע/ת. הפונקציה מחזירה
--    **רק** את זה (בלי אסימון ובלי hash), ורק למנהל/ת של אותו משרד.
--
-- 2. **פינוי `token`.** מ-`join-agency` של שלב 3 החיפוש הוא לפי `token_hash`
--    בלבד, וההזמנות החדשות נכתבות עם `token = null`. כאן מתרוקנות גם הישנות,
--    וברירת המחדל של העמודה יורדת - בלעדיה insert שמגיע מפתח אחר אינו מקבל
--    אסימון גלוי מעצמו. הטריגר `agency_invitations_sync` אינו נוגע ב-hash
--    כשהאסימון מתאפס (התנאי שלו הוא `new.token is not null`), ולכן קישורים
--    שכבר נשלחו ממשיכים להיפתח עד שפגים.
--
-- 3. **ברירת המחדל של `expires_at` - 7 ימים**, כמו `INVITE_TTL_DAYS` בקוד.
--    הקוד כותב את התוקף במפורש; זו רשת למי שכותב/ת בלעדיו.
--
-- 4. טיוטה ל"מה חדש" (למנהלי משרדים), לאישור של תומר.
-- ============================================================================

create or replace function public.agency_pending_invites()
returns table (
  member_id   uuid,
  contact     text,
  created_at  timestamptz,
  expires_at  timestamptz,
  sent_at     timestamptz,
  wa_sent_at  timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (i.member_id)
         i.member_id, i.contact, i.created_at, i.expires_at, i.sent_at, i.wa_sent_at
    from public.agency_invitations i
    join public.agency_members m on m.id = i.member_id
   where exists (
           -- מנהל/ת פעיל/ה של אותו משרד. ‏current_member_role() אינו בודק active.
           select 1 from public.agency_members me
            where me.user_id = (select auth.uid())
              and me.released_at is null and me.active
              and me.role = 'manager' and me.agency_id = i.agency_id)
     and m.agency_id = i.agency_id
     and m.user_id is null
     and i.status = 'pending'
   order by i.member_id, i.created_at desc
$$;

revoke all on function public.agency_pending_invites() from public, anon, authenticated;
grant execute on function public.agency_pending_invites() to authenticated, service_role;

comment on function public.agency_pending_invites() is
  'פאנל הצוות: ההזמנה האחרונה של כל כרטיס ממתין במשרד של הקורא/ת (מנהל/ת בלבד) - תוקף ושליחה, בלי אסימון.';

update public.agency_invitations set token = null where token is not null;
alter table public.agency_invitations alter column token drop default;
alter table public.agency_invitations alter column expires_at set default (now() + interval '7 days');

select public.crm_update_propose(
  'team-invite-7-days',
  'הזמנה לצוות: קישור לשבוע, ורק לכתובת שהוזמנה',
  E'קישור ההזמנה לסוכן/ת חדש/ה בצוות תקף עכשיו שבעה ימים, ונפתח רק עם כתובת המייל שאליה נשלח.\n\n'
  || E'• ברשימת הצוות רואים עד מתי הקישור תקף, וקישור שפג מסומן - "שליחה מחדש" שולחת קישור חדש\n'
  || E'• מי שפותח/ת את הקישור עם מייל אחר שולח/ת בקשת חיבור, והיא מגיעה לאישורך ברשימת הצוות\n'
  || E'• לאשר בקשה כזו רק אם זה אותו אדם: הקישור עובר בקלות הלאה',
  'managers',
  'accTeam');
