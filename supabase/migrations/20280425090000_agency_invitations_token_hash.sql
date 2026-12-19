-- ============================================================================
-- הזמנות לצוות: hash לאסימון, revoked_at, וסגירת הכתיבה מהדפדפן
-- (הזמנות, PR 2 מתוך 5 - docs/agent-invitations.md)
--
-- ‏**מה לא בסדר היום, שלושה דברים:**
--
-- 1. **האסימון נשמר גלוי** (`agency_invitations.token`). כל מי שקורא את הטבלה -
--    גיבוי, יומן שאילתות, מנהל/ת משרד דרך ה-RLS - מחזיק/ה קישור הצטרפות חי.
--    המטרה היא לשמור רק `sha256(token)`, ולשלוח את האסימון עצמו רק במייל
--    ובוואטסאפ.
--
-- 2. **policy ישן שאיש לא כתב בריפו: "manager manage own agency invitations".**
--    הוא נמצא בפרודקשן בלי קובץ (גלגול קודם של הטבלה, לפני
--    ‎20260903090000‎), והוא `for all` בלי `with check`: מנהל/ת משרד יכול/ה
--    לכתוב לטבלה ישירות מהדפדפן. ‏`member_id` אינו מוגבל בו, ולכן מנהל/ת
--    במשרד א' יכול/ה ליצור הזמנה עם אסימון שבחר/ה, שמצביעה על כרטיס ממתין
--    **במשרד ב'** - ו-`join-agency` היה משייך אליו חשבון לפי האסימון.
--    הכתיבה לטבלה נעשית רק מפונקציות Edge (‏service role), והדפדפן אינו קורא
--    אותה כלל (שני הצרכנים במסד, ‏agent_onboarding_state ו-
--    platform_admin_monthly_report, הם SECURITY DEFINER). לכן ה-policy יורד,
--    וכל ההרשאות של anon ו-authenticated יורדות איתו.
--
-- 3. **אין `revoked_at`.** הזמנה שבוטלה או שהוחלפה בשליחה חוזרת מסומנת רק
--    ב-`status`, בלי מתי.
--
-- ‏**מה נכנס כאן - תוספת בלבד, בלי לשבור את הקוד שרץ עכשיו:**
--
--   • `token_hash` (‏sha256 hex) עם אינדקס ייחודי, ומילוי לאחור לכל השורות.
--   • טריגר שמחשב את ה-hash מכל `token` שנכתב, ומחתים `revoked_at` כשהסטטוס
--     עובר ל-`revoked`. כך הקוד הנוכחי (שעוד כותב `token` וקורא לפיו) ממשיך
--     לעבוד, וה-hash מסונכרן כבר מהרגע הזה.
--   • `token` נעשה nullable. ‏PR 3 (הפונקציות) יכתוב רק `token_hash` ויחפש
--     לפיו; מיגרציה אחרי שהוא באוויר תרוקן את `token` ותוריד את ברירת המחדל.
--     הסדר הזה (עמודה קודם, קוד אחר כך, מחיקה בסוף) הוא מה שמאפשר לאתר
--     ולמיגרציה לעלות בכל סדר (הסקיל deploy-path).
--
-- ‏**מה לא כאן:** תוקף של 7 ימים. ברירת המחדל של `expires_at` נשארת 30 יום,
-- כי המייל עדיין כותב "תקף 30 יום". ‏PR 3 יכתוב `expires_at` במפורש יחד עם
-- הנוסח החדש.
--
-- ‏**backfill:** ‏`update ... set token_hash` אינו נוגע ב-`token` או ב-`status`,
-- ולכן הטריגר החדש אינו נורה בו. אין לטבלה טריגרים אחרים (נבדק ב-
-- pg_trigger), ולכן לא יוצאות התראות או הודעות.
-- ============================================================================

alter table public.agency_invitations
  add column if not exists token_hash text,
  add column if not exists revoked_at timestamptz;

alter table public.agency_invitations
  alter column token drop not null;

-- ---------------------------------------------------------------------------
-- הסנכרון. ‏sha256 של האסימון כ-UTF-8, ב-hex קטן - בדיוק מה ש-
-- crypto.subtle.digest("SHA-256") מחזיר בפונקציה, אחרי המרה ל-hex.
-- ---------------------------------------------------------------------------
create or replace function public.agency_invitations_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- ‏hash שנשלח במפורש גובר. בלי התנאי הזה, `insert` של PR 3 עם `token_hash`
  -- בלבד היה מקבל `token` אקראי מברירת המחדל (שנשארת עד שהקוד הנוכחי יורד),
  -- והטריגר היה דורס את ה-hash של הקישור שנשלח - וכל הזמנה חדשה מתה.
  if new.token is not null and (
       (tg_op = 'INSERT' and new.token_hash is null)
    or (tg_op = 'UPDATE' and (new.token is distinct from old.token or new.token_hash is null))
  ) then
    new.token_hash := encode(extensions.digest(new.token, 'sha256'), 'hex');
  end if;

  if new.status = 'revoked' and new.revoked_at is null
     and (tg_op = 'INSERT' or old.status is distinct from 'revoked') then
    new.revoked_at := now();
  end if;

  return new;
end;
$$;

comment on function public.agency_invitations_sync() is
  'מחשב את token_hash מכל token שנכתב, ומחתים revoked_at במעבר ל-revoked. גשר עד שהפונקציות כותבות רק את ה-hash. docs/agent-invitations.md';

revoke all on function public.agency_invitations_sync() from public, anon, authenticated;

drop trigger if exists agency_invitations_sync on public.agency_invitations;
create trigger agency_invitations_sync
  before insert or update on public.agency_invitations
  for each row execute function public.agency_invitations_sync();

-- ---------------------------------------------------------------------------
-- מילוי לאחור - רק שורות בלי hash, ולכן הרצה שנייה מעדכנת אפס שורות.
-- ---------------------------------------------------------------------------
update public.agency_invitations
   set token_hash = encode(extensions.digest(token, 'sha256'), 'hex')
 where token_hash is null and token is not null;

create unique index if not exists agency_invitations_token_hash_key
  on public.agency_invitations (token_hash);

-- ---------------------------------------------------------------------------
-- הכתיבה מהדפדפן נסגרת. השורה הזו היא הסיבה שה-PR הזה דחוף יותר מה-hash.
-- ---------------------------------------------------------------------------
drop policy if exists "manager manage own agency invitations" on public.agency_invitations;

-- ‏agency_invitations_manager_read נשאר (קריאה למנהל/ת המשרד), אבל בלי
-- הרשאת select הוא אינו פותח דבר - והאסימון לא נחשף. אם יום אחד ה-CRM יקרא
-- את רשימת ההזמנות, זה יהיה דרך פונקציה שמחזירה את העמודות בלי token.
revoke all on table public.agency_invitations from anon, authenticated;
grant select, insert, update, delete on table public.agency_invitations to service_role;
