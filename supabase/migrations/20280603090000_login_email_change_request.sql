-- ============================================================================
-- בקשה להחליף את המייל שאיתו נכנסים, מהצ'אט עם גבריאלה
--
-- סוכנת שלא הצליחה להיכנס ביקשה מגבריאלה "תשני לי לאימייל חדש", והתשובה
-- הפנתה אותה לאזור האישי - בדיוק המקום שאליו לא הצליחה להיכנס (סריקת
-- "לא יכולה", 23.12.2026).
--
-- **גבריאלה אינה מחליפה את המייל בעצמה, וזה מכוון.** מי ששולט במייל הכניסה
-- שולט בחשבון, והנייד בכרטיס מחובר אינו הוכחת בעלות: מנהל/ת יכול/ה לשנות
-- אותו (אותו נימוק כמו "רק כרטיס ממתין" ב-claim_phone_verify,
-- ‏20280516090000). ההחלפה עצמה נשארת ידנית, בדיוק כמו אישור בקשת שיוך
-- (הסקיל office-team, "החלפת חשבון הכניסה").
--
-- מה כן: הבקשה מגיעה כהתראה למנהלי הפלטפורמה, עם הכרטיס, המייל הנוכחי והמייל
-- המבוקש, ועם הסימון אם יש במשרד מנהל/ת אחר/ת שיכול/ה לאשר לבד (המסלול
-- הרגיל: כניסה עם המייל החדש, "מי את/ה?", מספר רישיון, ואישור המנהל/ת).
--
-- ‏service_role בלבד: נקראת מ-whatsapp-webhook, אחרי שהשולח/ת זוהה/תה לפי
-- הנייד שבכרטיס. אותה בקשה (כרטיס ומייל) פעם אחת ב-24 שעות, כדי ששיחה חוזרת
-- לא תציף; מייל מתוקן נשלח שוב.
-- ============================================================================

create or replace function public.login_email_change_request(
  p_member uuid, p_new_email text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m        public.agency_members%rowtype;
  v_email    text := lower(btrim(coalesce(p_new_email, '')));
  v_current  text;
  v_agency   text;
  v_others   int;
  v_reason   text := left(btrim(coalesce(p_reason, '')), 300);
  v_name     text;
  v_title    text;
  v_sent     int;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' or length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'reason', 'bad_email');
  end if;
  select * into v_m from public.agency_members where id = p_member and active;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_member');
  end if;
  select lower(u.email) into v_current from auth.users u where u.id = v_m.user_id;
  if v_current = v_email then
    return jsonb_build_object('ok', false, 'reason', 'same_email');
  end if;
  select a.name into v_agency from public.agencies a where a.id = v_m.agency_id;
  -- מנהל/ת אחר/ת פעיל/ה ומחובר/ת יכול/ה לאשר בקשת שיוך מהמייל החדש
  select count(*) into v_others
    from public.agency_members o
   where o.agency_id = v_m.agency_id and o.id <> v_m.id
     and o.role = 'manager' and o.active and o.user_id is not null;

  v_name  := coalesce(nullif(btrim(v_m.display_name), ''), 'סוכן/ת');
  v_title := 'בקשה להחלפת מייל הכניסה: ' || v_name;
  -- המפתח הוא מזהה הכרטיס שבסוף הגוף (ולא השם): שני סוכנים באותו שם אינם
  -- חוסמים זה את זה, והמזהה הוא בדיוק מה שהתיקון הידני צריך.
  if exists (select 1 from public.notifications n
              where n.type = 'system' and n.created_at > now() - interval '24 hours'
                and n.title like 'בקשה להחלפת מייל הכניסה: %'
                and n.body like '%' || p_member::text
                -- גם המייל המבוקש: תיקון של מייל שהוקלד שגוי חייב להגיע, אחרת
                -- המנהל/ת רואה רק את השגוי ועלול/ה להחליף אליו
                and position('מבוקש: ' || v_email || '.' in n.body) > 0) then
    return jsonb_build_object('ok', true, 'already', true, 'self_service', v_others > 0);
  end if;

  insert into public.notifications (agent_id, type, title, body, suppress_push)
  select a.id, 'system', v_title,
         v_name ||
         coalesce(' (' || nullif(btrim(v_agency), '') || ')', '') ||
         ' ביקש/ה בוואטסאפ מגבריאלה להחליף את המייל שאיתו נכנסים. ' ||
         'נוכחי: ' || coalesce(v_current, 'אין חשבון מחובר') || '. מבוקש: ' || v_email || '. ' ||
         coalesce('הסיבה: ' || nullif(v_reason, '') || '. ', '') ||
         case when v_others > 0
              then 'יש במשרד מנהל/ת אחר/ת, ולכן אפשר גם לבד: כניסה עם המייל החדש, מספר רישיון, ואישור המנהל/ת.'
              else 'אין מנהל/ת אחר/ת שיכול/ה לאשר, ולכן ההחלפה ידנית (office-team, "החלפת חשבון הכניסה").' end ||
         ' כרטיס: ' || p_member::text,
         false
    from public.agency_members a
   where a.is_platform_admin = true and a.active and a.user_id is not null;
  get diagnostics v_sent = row_count;
  return jsonb_build_object('ok', v_sent > 0, 'reason', case when v_sent = 0 then 'no_admin' end,
                            'self_service', v_others > 0);
end;
$$;

revoke all on function public.login_email_change_request(uuid, text, text) from public, anon, authenticated;
grant execute on function public.login_email_change_request(uuid, text, text) to service_role;
