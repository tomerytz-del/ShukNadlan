-- ============================================================================
-- מאגר הטלפונים: "סוג" אחד לסוכן וסוכנת, ואחד ליועץ ויועצת
--
-- תפריט הסינון לפי סוג (20280121090000) הציג את הערכים כמו בקובץ, ולכן "סוכן" (60) ו"סוכנת" (18),
-- "יועץ" (4) ו"יועצת" (3) היו אפשרויות נפרדות. מעכשיו: "סוכן/ת" ו"יועץ/ת".
--
-- 1. _csm_raw_kind_label - הנרמול, במקום אחד. רק ערך שהוא בדיוק אחת מארבע המילים; צירוף כמו
--    "בעלים/סוכנת" או "סוכן ומגשר" נשאר כמו שהוא.
-- 2. _csm_raw_extra (הניקוי שכל העלאה עוברת בו) מנרמל את "סוג", כך שגם קובץ הבא נכנס אחיד.
-- 3. גיבוי חד-פעמי לכרטיסים הקיימים, וגם לרישום ההשלמות (csm_raw_import_fills) - אחרת "ביטול ההעלאה"
--    לא היה מזהה את הכרטיסים (extra כבר אינו שווה ל-extra_after). כרטיס שהיו בו גם "סוכן" וגם
--    "סוכנת" נשאר עם ערך אחד. extra_text מחושבת ומתעדכנת מעצמה.
-- ============================================================================

create or replace function public._csm_raw_kind_label(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case btrim(p)
           when 'סוכן' then 'סוכן/ת' when 'סוכנת' then 'סוכן/ת'
           when 'יועץ' then 'יועץ/ת' when 'יועצת' then 'יועץ/ת'
           else p end;
$$;
revoke all on function public._csm_raw_kind_label(text) from public, anon, authenticated;
grant execute on function public._csm_raw_kind_label(text) to service_role;

-- ניקוי: עד 30 זוגות, כותרת עד 60 תווים וערך עד 500, בלי ריקים; "סוג" מנורמל, וזוג שחוזר נשמר פעם אחת
create or replace function public._csm_raw_extra(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select nullif(coalesce(jsonb_agg(jsonb_build_object('k', l.k, 'v', l.v) order by l.ord), '[]'::jsonb), '[]'::jsonb)
    from (select d.k, d.v, d.ord
            from (select distinct on (s.k, s.v) s.k, s.v, s.ord
                    from (select left(btrim(t.e->>'k'), 60) as k,
                                 case when btrim(t.e->>'k') = 'סוג'
                                      then public._csm_raw_kind_label(left(btrim(t.e->>'v'), 500))
                                      else left(btrim(t.e->>'v'), 500) end as v,
                                 t.ord
                            from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end)
                                 with ordinality as t(e, ord)
                           where jsonb_typeof(t.e) = 'object'
                             and btrim(coalesce(t.e->>'k', '')) <> '' and btrim(coalesce(t.e->>'v', '')) <> '') s
                   order by s.k, s.v, s.ord) d
           order by d.ord limit 30) l;
$$;
revoke all on function public._csm_raw_extra(jsonb) from public, anon, authenticated;
grant execute on function public._csm_raw_extra(jsonb) to service_role;

-- הגיבוי: רק שורות שהניקוי באמת משנה בהן משהו (ריצה חוזרת אינה נוגעת בכלום)
update public.csm_raw_contacts c
   set extra = public._csm_raw_extra(c.extra), updated_at = now()
 where c.extra is not null and public._csm_raw_extra(c.extra) is distinct from c.extra;

update public.csm_raw_import_fills f
   set extra_before = public._csm_raw_extra(f.extra_before),
       extra_after  = public._csm_raw_extra(f.extra_after)
 where public._csm_raw_extra(f.extra_before) is distinct from f.extra_before
    or public._csm_raw_extra(f.extra_after)  is distinct from f.extra_after;
