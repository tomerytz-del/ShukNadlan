-- ============================================================================
-- סוכן/ת שנותק/ה מהמשרד לא נשאר/ת "חבר/ת" בעיני ה-RLS (ב16, סעיף 06/5)
--
-- current_agency_id / current_agent_id / current_member_role שלפו את השורה לפי
-- user_id בלבד. ניתוק (release-team-member) מעדכן released_at, active ו-role אבל
-- משאיר agency_id ו-user_id, ולכן מנותק/ת המשיך/ה לעבור כל מדיניות שנשענת על
-- agency_id = current_agency_id() בלי תנאי תפקיד (property_exclusivities,
-- property_shares ועוד). מדיניות המנהלים כבר נסגרה בגלל איפוס התפקיד.
--
-- התיקון בעזרים: שורה מנותקת אינה נחשבת. מסך "הושעית" אינו נשען עליהם: שורת
-- הסוכן/ת נקראת במדיניות "own row" (user_id = auth.uid()), ופתיחת משרד חדש או
-- הצטרפות רצות ב-Edge Function עם service role. לא נוגעים ב-active: ה-CRM אינו
-- חוסם אותו, ושימושים אחרים בו (הסתרה מהאתר) לא אמורים לשלול גישה.
-- create or replace שומר על ההרשאות הקיימות.
-- ============================================================================

create or replace function public.current_agency_id()
returns uuid language sql stable security definer set search_path to 'public' as $$
  select agency_id from agency_members
   where user_id = (select auth.uid()) and released_at is null limit 1;
$$;

create or replace function public.current_agent_id()
returns uuid language sql stable security definer set search_path to 'public' as $$
  select id from agency_members
   where user_id = (select auth.uid()) and released_at is null limit 1;
$$;

create or replace function public.current_member_role()
returns text language sql stable security definer set search_path to 'public' as $$
  select role from agency_members
   where user_id = (select auth.uid()) and released_at is null limit 1;
$$;

-- נקראות מתוך מדיניות RLS בהרשאת הקורא/ת, ולכן חייבות להישאר פתוחות לשלושת
-- התפקידים (כך הן במסד כבר היום). מצהירים במפורש במקום לסמוך על ההרשאה הקיימת.
revoke all on function public.current_agency_id()  from public, anon, authenticated;
revoke all on function public.current_agent_id()   from public, anon, authenticated;
revoke all on function public.current_member_role() from public, anon, authenticated;
grant execute on function public.current_agency_id()  to anon, authenticated, service_role;
grant execute on function public.current_agent_id()   to anon, authenticated, service_role;
grant execute on function public.current_member_role() to anon, authenticated, service_role;
