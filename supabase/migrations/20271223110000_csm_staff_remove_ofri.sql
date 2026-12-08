-- עופרי דרור יוצאת מצוות ההטמעה (בקשת תומר, 2.12.2026).
--
-- השורה כבר מושבתת (active = false). מה שנמחק איתה (on delete cascade): פגישה אחת שבוטלה,
-- ההתראות שלה, השיחה עם גבריאלה וחיבור יומן Google (הטוקן השמור - כך אין יותר גישה ליומן שלה).
-- אין לה שיחות מוקלטות, מספר וירטואלי, הודעות לסוכנים או שאלות למנטור (נבדק לפני). csm_calls,
-- csm_call_insights ו-csm_insight_reports הם on delete set null, כך ששום תיעוד לא נמחק בגללה.
-- רק השורה המושבתת עם המייל הזה. אידמפוטנטית.
delete from public.csm_staff
 where lower(email) = 'ofridror6@gmail.com'
   and not active;
