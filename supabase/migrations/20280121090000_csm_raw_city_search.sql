-- ============================================================================
-- מאגר הטלפונים של ההטמעה: עיר, סינון, מיון וחיפוש בכל פרט
--
-- ב-7.12.2026 המנהלת העלתה שוב את הקובץ, ו-287 הכרטיסים קיבלו את הפרטים הנוספים - אבל העיר נשארה
-- ריקה: בקובץ אין עמודת "עיר" אלא "אזור" (עפולה, חדרה, קריות), והיא נכנסה ל-extra ולא לשדה.
--
-- 1. גיבוי חד-פעמי: "אזור" / "איזור" ב-extra עובר לשדה city כשהוא ריק, ויוצא מ-extra (שלא יוצג פעמיים).
--    אין טריגרים על הטבלה. ריצה חוזרת אינה מוצאת מה להעביר. (מעכשיו הכותרת מזוהה כעיר בהעלאה.)
-- 2. extra_text - עמודה מחושבת (הערכים בלבד, בלי הכותרות - אחרת "כתובת" הייתה מוצאת כל שורה),
--    כדי שהחיפוש במסך ימצא גם כתובת, סוג או מקור מתוך הקובץ
--    (PostgREST אינו מסנן על extra::text בתוך or).
-- 3. csm_raw_cities() ו-csm_raw_kinds() - הערים והסוגים שבמאגר וכמה מספרים בכל אחד, לתפריטי הסינון.
-- docs/csm-adoption.md, "מאגר טלפונים ותור חיוג".
-- ============================================================================

-- הפרטים הנוספים בלי זוג ה"אזור"
create or replace function public._csm_raw_extra_no_area(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select nullif(coalesce(jsonb_agg(t.e order by t.ord)
           filter (where coalesce(t.e->>'k', '') not in ('אזור', 'איזור')), '[]'::jsonb), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as t(e, ord);
$$;
revoke all on function public._csm_raw_extra_no_area(jsonb) from public, anon, authenticated;
grant execute on function public._csm_raw_extra_no_area(jsonb) to service_role;

-- גם הרישום של ההשלמה (csm_raw_import_fills) מתעדכן, אחרת "ביטול ההעלאה" של 7.12 לא היה מזהה את
-- הכרטיסים (extra כבר אינו שווה ל-extra_after) ולא מחזיר בהם כלום. העיר עצמה נשארת גם אחרי ביטול.
with moved as (
  update public.csm_raw_contacts c
     set city = left(a.v, 80),
         extra = public._csm_raw_extra_no_area(c.extra),
         updated_at = now()
    from (select x.id,
                 (array_agg(btrim(t.e->>'v') order by t.ord))[1] as v
            from public.csm_raw_contacts x
           cross join lateral jsonb_array_elements(x.extra) with ordinality as t(e, ord)
           where x.city is null and jsonb_typeof(x.extra) = 'array'
             and t.e->>'k' in ('אזור', 'איזור') and btrim(coalesce(t.e->>'v', '')) <> ''
           group by x.id) a
   where c.id = a.id
  returning c.id)
update public.csm_raw_import_fills f
   set extra_before = public._csm_raw_extra_no_area(f.extra_before),
       extra_after  = public._csm_raw_extra_no_area(f.extra_after)
  from moved m
 where f.raw_id = m.id;

-- טקסט פשוט של הערכים (לא ::text של jsonb: שם מירכאות בתוך ערך נשמרות כ-\" והחיפוש מפספס)
create or replace function public._csm_raw_extra_text(p jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(t.e->>'v', ' | ' order by t.ord)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as t(e, ord);
$$;
revoke all on function public._csm_raw_extra_text(jsonb) from public, anon, authenticated;
grant execute on function public._csm_raw_extra_text(jsonb) to service_role;

alter table public.csm_raw_contacts
  add column if not exists extra_text text generated always as (public._csm_raw_extra_text(extra)) stored;

create or replace function public.csm_raw_cities()
returns table (city text, n bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  -- security invoker: ה-RLS של הטבלה (current_is_csm) הוא ההרשאה
  select c.city, count(*) from public.csm_raw_contacts c where c.city is not null group by c.city order by c.city;
$$;
revoke all on function public.csm_raw_cities() from public, anon, authenticated;
grant execute on function public.csm_raw_cities() to authenticated, service_role;

-- הערכים של "סוג" (משרד / סוכן / בעלים) מתוך extra, לתפריט הסינון. הסינון עצמו בדפדפן: extra @> [{k, v}].
create or replace function public.csm_raw_kinds()
returns table (kind text, n bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.e->>'v', count(distinct c.id)
    from public.csm_raw_contacts c
   cross join lateral jsonb_array_elements(c.extra) as t(e)
   where jsonb_typeof(c.extra) = 'array' and t.e->>'k' = 'סוג' and btrim(coalesce(t.e->>'v', '')) <> ''
   group by 1 order by 2 desc, 1;
$$;
revoke all on function public.csm_raw_kinds() from public, anon, authenticated;
grant execute on function public.csm_raw_kinds() to authenticated, service_role;
