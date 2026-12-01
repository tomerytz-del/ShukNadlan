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

-- ---------------------------------------------------------------------------
-- מה שנעשה בשם הסוכן/ת נשאר של הסוכן/ת: קידום, הקפצה, רמת שיתוף, שת"פ ויעד פרסום.
--
-- ה-policy למעלה בודקת איזו שורה, לא אילו עמודות. ל-authenticated יש update על
-- כל העמודות האלה, ובלי הטריגר הזה מנהל/ת היה/הייתה יכול/ה, בקריאה ישירה שעוקפת
-- את ה-CRM, לסמן נכס של סוכן/ת כמקודם בלי תשלום או לשנות את רמת השיתוף ואת
-- ערוצי הפרסום שלו. ב-CRM האריחים האלה רק מוסתרים, וזו אינה הרשאה.
--
-- מי שעובר: הסוכן/ת של הנכס (bump_property היא security invoker ורצה בשמו/ה),
-- וכל מה שאינו משתמש/ת מחובר/ת - service_role ופונקציות SECURITY DEFINER
-- (promote_property, set_share_level, share_property_with_partners, unshare_property),
-- כמו ב-guard_ownership_columns. חל גם על נכס שמנהל/ת מסר/ה בהפנייה.
--
-- השם מתחיל ב-0 בכוונה: טריגרי BEFORE רצים לפי שם, והוא חייב לראות את מה שהלקוח
-- שלח, לפני properties_b_publish_channels_sync ו-properties_share_level_sync
-- שגוזרים share_with_brokers ו-share_level - אחרת שינוי סטטוס רגיל של מנהל/ת
-- על שורה ישנה היה נראה כשינוי של עמודה נעולה.
create or replace function public.properties_guard_agent_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if (new.is_promoted          is distinct from old.is_promoted
   or new.promoted_until       is distinct from old.promoted_until
   or new.bumped_at            is distinct from old.bumped_at
   or new.last_free_bump_at    is distinct from old.last_free_bump_at
   or new.share_level          is distinct from old.share_level
   or new.shared_with_partners is distinct from old.shared_with_partners
   or new.shared_at            is distinct from old.shared_at
   or new.share_with_brokers   is distinct from old.share_with_brokers
   or new.publish_channels     is distinct from old.publish_channels)
  and old.agent_id is distinct from public.current_agent_id() then
    raise exception 'קידום, הקפצה, שיתוף ויעד פרסום משתנים רק בידי הסוכן/ת של הנכס'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
comment on function public.properties_guard_agent_columns() is
  'קידום, הקפצה, רמת שיתוף, שת"פ ויעד פרסום: update ישיר רק בידי הסוכן/ת של הנכס. מנהל/ת משרד עורך/ת את שאר השדות.';

revoke all on function public.properties_guard_agent_columns() from public, anon, authenticated;

drop trigger if exists properties_0_guard_agent_columns on public.properties;
create trigger properties_0_guard_agent_columns
  before update on public.properties
  for each row execute function public.properties_guard_agent_columns();
