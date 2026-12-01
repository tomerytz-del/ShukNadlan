-- מנהל/ת משרד עורך/ת את נכסי הסוכנים במשרד.
--
-- הקריאה כבר קיימת ("read active or own or agency properties"), וכך גם ניהול
-- פרטי הבעלים (property_owners). מה שחסר היה ה-update: עריכה של מנהל/ת על נכס
-- של סוכן/ת חזרה עם 0 שורות ובלי שגיאה (RLS חוסם בשקט), וה-CRM הציג "נשמר".
--
-- מה שלא נפתח כאן, בכוונה:
--   * מחיקה - נשארת של הסוכן/ת בלבד ("agent delete own properties").
--   * agent_id / agency_id / referred_by - נעולים בטריגר guard_ownership_columns,
--     ולכן מנהל/ת אינו/ה יכול/ה להעביר נכס בעריכה. העברה רק דרך refer_to_agent().
--   * ה-with check שומר שהשורה נשארת במשרד של המנהל/ת.
--
-- docs/office-referrals.md, "נכסי המשרד"

drop policy if exists "manager updates agency properties" on public.properties;
create policy "manager updates agency properties"
  on public.properties for update
  using (agency_id = public.current_agency_id() and public.current_member_role() = 'manager')
  with check (agency_id = public.current_agency_id() and public.current_member_role() = 'manager');

-- גוש וחלקה נשמרים מטופס העריכה (upsert). הקריאה למנהל/ת כבר קיימת
-- ("manager read agency property planning info"), ולכן רק insert ו-update, ולא
-- "for all" שהיה מוסיף עותק שני של אותה בדיקה לכל select.
drop policy if exists "manager inserts agency property planning info" on public.property_planning_info;
create policy "manager inserts agency property planning info"
  on public.property_planning_info for insert
  with check (exists (
    select 1 from public.properties p
     where p.id = property_planning_info.property_id
       and p.agency_id = public.current_agency_id()
       and public.current_member_role() = 'manager'));

drop policy if exists "manager updates agency property planning info" on public.property_planning_info;
create policy "manager updates agency property planning info"
  on public.property_planning_info for update
  using (exists (
    select 1 from public.properties p
     where p.id = property_planning_info.property_id
       and p.agency_id = public.current_agency_id()
       and public.current_member_role() = 'manager'))
  with check (exists (
    select 1 from public.properties p
     where p.id = property_planning_info.property_id
       and p.agency_id = public.current_agency_id()
       and public.current_member_role() = 'manager'));
