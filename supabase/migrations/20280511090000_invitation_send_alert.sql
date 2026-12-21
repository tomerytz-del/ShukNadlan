-- ============================================================================
-- הזמנה לצוות שלא יצאה - התראה למנהל/ת הפלטפורמה
--
-- ‏`_shared/team-invite.ts` שולח/ת כל הזמנה בשני ערוצים (מייל ווואטסאפ) ורושם/ת
-- את התוצאה על השורה (`deliveryStamp`: ‏`sent_at`, `send_error`, `wa_sent_at`,
-- `wa_error`). כישלון אינו מפיל את ההזמנה, וזה נכון - אבל עד היום הוא גם לא
-- הגיע לאף אחד: הקישור הוצג למנהל/ת המשרד, ואם הוא/היא לא העתיק/ה אותו,
-- הסוכן/ת פשוט לא שמע/ה מאיתנו. "אף כשל לא שקט" (docs/onboarding-redesign.md,
-- שלב 1, סעיף 5).
--
-- ‏**טריגר ולא קוד בפונקציה:** היום שני המסלולים (הוספה לצוות, שליחה מחדש)
-- עוברים דרך `deliveryStamp`, אבל התראות נכתבות במסד (הסקיל
-- agent-notifications), וכל מסלול עתידי שיכתוב את העמודות מקבל אותה מעצמו.
-- ‏ה-`when` של הטריגר מסנן שליחה מוצלחת, כך שהפונקציה נקראת רק על כישלון.
--
-- ‏**כל ניסיון שליחה שנכשל הוא התראה אחת.** ‏`deliveryStamp` כותב את ארבע
-- העמודות בכל ניסיון, ו-`update of` נורה גם כשהערך לא השתנה (הסקיל
-- new-migration) - כאן זה מה שרוצים: "שליחה מחדש" שנכשלה שוב היא כישלון חדש.
-- ‏`no_mobile` (אין נייד בכרטיס, ולכן לא ניסינו וואטסאפ) אינו כישלון.
--
-- ‏**מה ההתראה לא נושאת:** את המייל והנייד של המוזמן/ת. היא יוצאת לוואטסאפ
-- (‏suppress_push = false: הנמען/ת צריך/ה לדעת כשלא מסתכל/ת), ולכן רק שם
-- המשרד, הערוץ וקוד השגיאה - וממנו נמחק כל מה שנראה כמו כתובת מייל או מספר
-- טלפון (9 ספרות ומעלה; קודי השגיאה של Meta הם 6), כי ספקים מחזירים לפעמים
-- את הנמען בהודעת השגיאה. היעד: "משרדים וסוכנים"
-- (‏action_path, הסקיל agent-notifications) - אין למנהל/ת הפלטפורמה גישה
-- להזמנה עצמה.
-- ============================================================================

create or replace function public.agency_invitations_alert_send_failure()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_mail   text := nullif(btrim(coalesce(new.send_error, '')), '');
  v_wa     text := nullif(btrim(coalesce(new.wa_error, '')), '');
  v_agency text;
  v_body   text;
begin
  if v_wa = 'no_mobile' then v_wa := null; end if;
  if v_mail is null and v_wa is null then return new; end if;

  -- ‏כשל בהתראה לעולם אינו מפיל את הרישום של ההזמנה עצמה
  begin
    select coalesce(nullif(btrim(a.name), ''), 'משרד') into v_agency
      from public.agencies a where a.id = new.agency_id;

    v_body := 'משרד ' || coalesce(v_agency, '') || ': '
      || case
           when v_mail is not null and v_wa is not null then 'ההזמנה לא יצאה במייל וגם לא בוואטסאפ.'
           when v_mail is not null then 'ההזמנה לא יצאה במייל'
             || case when new.wa_sent_at is not null then ' (בוואטסאפ כן).' else '.' end
           else 'ההזמנה לא יצאה בוואטסאפ'
             || case when new.sent_at is not null then ' (במייל כן).' else '.' end
         end
      || ' קוד: '
      || left(regexp_replace(regexp_replace(concat_ws(' | ', v_mail, v_wa),
                '[^\s@|]+@[^\s@|]+', '<email>', 'g'),
                '\+?\d[\d\- ]{7,}\d', '<phone>', 'g'), 160);

    insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
    select m.id, 'system', 'הזמנה לצוות לא נשלחה', v_body, '/crm?goto=dashPanelInventory', false
      from public.agency_members m
     where m.is_platform_admin and m.active;
  exception when others then
    raise warning 'agency_invitations_alert_send_failure: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.agency_invitations_alert_send_failure() from public, anon, authenticated;

drop trigger if exists agency_invitations_alert_send_failure on public.agency_invitations;
create trigger agency_invitations_alert_send_failure
  after insert or update of send_error, wa_error on public.agency_invitations
  for each row
  when (nullif(btrim(new.send_error), '') is not null
        or coalesce(nullif(btrim(new.wa_error), ''), 'no_mobile') <> 'no_mobile')
  execute function public.agency_invitations_alert_send_failure();
