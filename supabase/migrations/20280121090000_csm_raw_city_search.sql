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
-- 3. csm_raw_cities() - הערים שבמאגר וכמה מספרים בכל אחת, לתפריט הסינון.
-- docs/csm-adoption.md, "מאגר טלפונים ותור חיוג".
-- ============================================================================

update public.csm_raw_contacts c
   set city = left(a.v, 80),
       extra = nullif(a.rest, '[]'::jsonb),
       updated_at = now()
  from (select x.id,
               (array_agg(btrim(t.e->>'v') order by t.ord) filter (where t.e->>'k' in ('אזור', 'איזור')))[1] as v,
               coalesce(jsonb_agg(t.e order by t.ord) filter (where t.e->>'k' not in ('אזור', 'איזור')), '[]'::jsonb) as rest
          from public.csm_raw_contacts x
         cross join lateral jsonb_array_elements(x.extra) with ordinality as t(e, ord)
         where x.city is null and jsonb_typeof(x.extra) = 'array'
         group by x.id) a
 where c.id = a.id and a.v is not null and a.v <> '';

alter table public.csm_raw_contacts
  add column if not exists extra_text text
  generated always as (jsonb_path_query_array(extra, '$[*].v')::text) stored;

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
