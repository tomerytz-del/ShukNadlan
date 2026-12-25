-- הקפצה מזיזה את הנכס ברשימות באתר.
--
-- דף המחירים, הדף ליועצים והתקנון הבטיחו שהקפצה מעלה את המודעה לראש התוצאות, אבל אף
-- רשימה באתר לא קראה את bumped_at: כולן מוינו לפי created_at. רק הבוט הציבורי התחשב בה.
-- נמצא ב-25.12.2026, בסקירת כלי ההקפצה של גבריאלה.
--
-- listed_at הוא שדה מחושב של PostgREST (פונקציה על שורת properties): אפשר לבקש אותו
-- ב-select ולמיין לפיו כמו עמודה. בכוונה לא עמודה:
--   * עמודה רגילה דורשת backfill, ו-update על כל הנכסים מפעיל את הטריגרים שלהם.
--   * עמודה מחושבת (generated) ריקה בטריגרים מסוג before, ו-properties_touch_updated_at
--     משווה שם את השורה כולה: כל עדכון טכני היה נספר כעריכה.
-- ‏"ימים בשוק" והתגית "חדש" נשארים לפי created_at: הקפצה אינה נכס חדש.

create or replace function public.listed_at(public.properties)
returns timestamptz
language sql
stable
set search_path = ''
as $$ select greatest($1.created_at, $1.bumped_at) $$;

comment on function public.listed_at(public.properties) is
  'שדה מחושב למיון ברשימות: המאוחר מבין פרסום הנכס וההקפצה האחרונה. נקרא מ-PostgREST כ-order=listed_at.desc.';

revoke all on function public.listed_at(public.properties) from public, anon, authenticated;
grant execute on function public.listed_at(public.properties) to anon, authenticated, service_role;

-- מועדי ההקפצה נכתבים רק ב-bump_property_for_agent. ה-policy מתיר לסוכן/ת לעדכן כל עמודה
-- בנכס שלו/ה, ולכן כתיבה ישירה ל-API עקפה את מגבלת 24 השעות. כל עוד איש לא מיין לפי
-- העמודה זה לא שינה דבר; מעכשיו תאריך עתידי היה מקבע נכס בראש כל רשימה.
-- הערך מוחזר בשקט ולא נזרקת שגיאה: טופס ששולח את השורה כולה חייב להמשיך להישמר.
create or replace function public.properties_guard_bump_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.bumped_at := null;
    new.last_free_bump_at := null;
  else
    new.bumped_at := old.bumped_at;
    new.last_free_bump_at := old.last_free_bump_at;
  end if;
  return new;
end;
$$;

revoke all on function public.properties_guard_bump_columns() from public, anon, authenticated;

drop trigger if exists properties_0_guard_bump_columns on public.properties;
create trigger properties_0_guard_bump_columns
  before insert or update on public.properties
  for each row execute function public.properties_guard_bump_columns();
