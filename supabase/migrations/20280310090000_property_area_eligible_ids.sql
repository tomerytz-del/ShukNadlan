-- ============================================================================
-- הסביבה בתלת-ממד: אילו מהנכסים הפעילים שלי זכאים (docs/area-3d.md)
--
-- ה-CRM מציג את הכפתור "סביבה בתלת-ממד" בכל נכס פעיל עם מיקום, והסוכן/ת גילה/תה
-- שהנכס אינו זכאי רק בתוך העורך. הפונקציה מחזירה בקריאה אחת את הנכסים הפעילים
-- שהקורא/ת יכול/ה לערוך וזכאים, והכפתור בשאר מוצג כבוי עם הסיבה.
-- מנהל/ת הפלטפורמה רואה את כל הנכסים שעורכ/ת (כמו property_area_can_edit).
-- הזכאות עצמה נשארת ב-property_area_eligible: אין כאן עותק של הכלל.
-- ============================================================================

create or replace function public.property_area_eligible_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.properties p
   where p.status = 'active'
     and p.lat is not null and p.lng is not null
     and (p.agent_id = public.current_agent_id()
          or coalesce(public.current_is_platform_admin(), false)
          or (p.agency_id = public.current_agency_id()
              and public.current_member_role() = 'manager'))
     -- הבדיקות הזולות על השורה קודם, ורק אז הזכאות (שמריצה כמה שאילתות לנכס)
     and coalesce(p.location_precision, 'exact') = 'exact'
     and public.property_area_eligible(p.id);
$$;

revoke all on function public.property_area_eligible_ids() from public, anon, authenticated;
grant execute on function public.property_area_eligible_ids() to authenticated, service_role;
