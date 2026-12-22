-- אזורי פעילות: עד 100 במקום 12 לסוכן/ת ו-40 למשרד.
--
-- יש 37 שווקים. בחירה של יותר מ-12 ("כל המרכז" הוא 18) נדחתה כאן, וה-CRM הציג
-- "נשמר" בלי לשמור. "כל הארץ" (22.12.2026) הוא כל 37 השווקים. התקרה נשארת רק
-- כהגנה מפני ערך חריג. docs/area-scope.md

alter table public.agency_members drop constraint if exists agency_members_service_markets_check;
alter table public.agency_members add constraint agency_members_service_markets_check
  check (cardinality(service_markets) <= 100
    and array_to_string(service_markets, ',') ~ '^([a-z0-9-]{2,40}(,[a-z0-9-]{2,40})*)?$');

alter table public.agencies drop constraint if exists agencies_service_markets_chk;
alter table public.agencies add constraint agencies_service_markets_chk
  check (cardinality(service_markets) <= 100
    and array_to_string(service_markets, ',') ~ '^([a-z0-9-]{2,40}(,[a-z0-9-]{2,40})*)?$');

-- "מה חדש": טיוטה בלבד, עולה רק באישור
select public.crm_update_propose(
  'areas-whole-country',
  'אזורי פעילות: "כל הארץ" וניקוי בלחיצה',
  E'בוחרים את כל הארץ, או את כל הצפון, המרכז או הדרום, בלחיצה אחת - ומנקים בלחיצה אחת.\n\n• איפה: "הדף שלי", בכרטיס "תחום ואזורי פעילות"\n• הדף שלך מופיע באתר בכל אזור שבחרת',
  'all',
  'accProfile');
