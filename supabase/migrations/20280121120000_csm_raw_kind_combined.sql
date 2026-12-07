-- ============================================================================
-- מאגר הטלפונים: גם "סוג" משולב שיש בו סוכן/ת הוא "סוכן/ת"
--
-- 20280121100000 איחדה רק ערך שהוא בדיוק "סוכן" / "סוכנת" / "יועץ" / "יועצת", ולכן בתפריט הסינון
-- נשארו שש אפשרויות של כרטיס אחד או שניים: "סוכן/בעלים", "סוכן ומגשר", "סוכן/מאמן", "בעלים/סוכנת",
-- "בק אופיס/סוכנת". החלטת תומר (7.12.2026): כל ערך שיש בו "סוכן" או "סוכנת" הוא "סוכן/ת". שתי תבניות,
-- כי ב"סוכנת" הנו"ן אינה סופית; ולא "סוכנ" לבדה, כדי ש"סוכנות" לא תיתפס.
-- ערך בלי המילה ("צוות", "משרד", "בעלים") נשאר כמו שהוא.
--
-- הנרמול יושב ב-_csm_raw_kind_label, ו-_csm_raw_extra (שכל העלאה עוברת בו) כבר קוראת לה, כך שמספיק
-- להחליף אותה ולהריץ שוב את הגיבוי - לכרטיסים ולרישום ההשלמות (csm_raw_import_fills), אחרת "ביטול
-- ההעלאה" לא היה מזהה את הכרטיסים.
-- ============================================================================

create or replace function public._csm_raw_kind_label(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when btrim(p) in ('יועץ', 'יועצת') then 'יועץ/ת'
           when p like '%סוכן%' or p like '%סוכנת%' then 'סוכן/ת'
           else p end;
$$;
revoke all on function public._csm_raw_kind_label(text) from public, anon, authenticated;
grant execute on function public._csm_raw_kind_label(text) to service_role;

-- הגיבוי: רק שורות שהניקוי באמת משנה בהן משהו (ריצה חוזרת אינה נוגעת בכלום)
update public.csm_raw_contacts c
   set extra = public._csm_raw_extra(c.extra), updated_at = now()
 where c.extra is not null and public._csm_raw_extra(c.extra) is distinct from c.extra;

update public.csm_raw_import_fills f
   set extra_before = public._csm_raw_extra(f.extra_before),
       extra_after  = public._csm_raw_extra(f.extra_after)
 where public._csm_raw_extra(f.extra_before) is distinct from f.extra_before
    or public._csm_raw_extra(f.extra_after)  is distinct from f.extra_after;
