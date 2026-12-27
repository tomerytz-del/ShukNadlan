-- ‏הסכמים בלי אימות לקוח - העדפה אישית של הסוכן/ת
--
-- ‏מ-29.11.2026 כל הסכם נוצר עם אימות לפני החתימה מרחוק (‏agreements.require_otp),
-- והדרך היחידה לכבות אותו היא להסיר את הסימון בשלב החתימה, בכל הסכם מחדש. סוכנים
-- שעובדים בלי קוד ביקשו לקבוע את זה פעם אחת.
--
-- ‏ברירת המחדל נשארת עם אימות (‏false): בלעדיו קשה יותר להוכיח מי חתם/ה, וקישור
-- שהועבר הלאה חושף את פרטי הנכסים. מי שקורא/ת: האשף ב-CRM וגבריאלה
-- (‏prepare_agreement), ושניהם יוצרים עם אימות כשהעמודה לא נקראה.
-- ‏docs/client-agreements.md, "אימות בקוד לפני הצגת ההסכם".

alter table public.agency_members
  add column if not exists agreements_skip_otp boolean not null default false;

comment on column public.agency_members.agreements_skip_otp is
  'הסכמים חדשים של הסוכן/ת נוצרים בלי אימות לקוח (agreements.require_otp = false). ברירת מחדל: false.';

-- ‏האימות מגן על הסוכן/ת במחלוקת, ולכן רק הוא/היא מוותר/ת עליו. ה-RLS פותח למנהל/ת
-- המשרד עדכון של שורות הצוות, והטריגר משאיר את העמודה הזו אישית.
create or replace function public.agency_members_skip_otp_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon')
     and old.user_id is distinct from (select auth.uid()) then
    new.agreements_skip_otp := old.agreements_skip_otp;
  end if;
  return new;
end;
$$;

revoke all on function public.agency_members_skip_otp_guard() from public, anon, authenticated;

drop trigger if exists agency_members_skip_otp_guard on public.agency_members;
create trigger agency_members_skip_otp_guard
  before update of agreements_skip_otp on public.agency_members
  for each row execute function public.agency_members_skip_otp_guard();

select public.crm_update_propose(
  'agreements-without-otp',
  'החתמת לקוחות בלי קוד אימות',
  E'מי שמעדיף/ה להחתים בלי אימות יכול/ה לקבוע את זה פעם אחת, במקום להסיר את הסימון בכל הסכם.\n\n• הגדרה קבועה: "הסכמים והחתמות", ואז "לשלוח הסכמים בלי אימות לקוח"\n• להסכם אחד: לכתוב לגבריאלה "תכיני הסכם בלי קוד"\n• כשהלקוח/ה לידך אין צורך בקוד גם היום: "חתימה פנים מול פנים במכשיר הזה"\n\nשימו לב: האימות עוזר להוכיח מי חתם/ה אם תהיה מחלוקת, ולכן הוא נשאר ברירת המחדל.',
  'all',
  'accAgreements');
