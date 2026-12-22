-- סיור תלת-ממדי וסיור 360 מתוכנית דירה: פתוח לכל המסלולים, ₪49 על שניהם (החלטת תומר, 23.12.2026).
-- docs/plan-3d-tour.md, docs/virtual-tour-360.md ("הפקה לסוכנים").
--
-- עד היום הדגם היה לסוכני Elite בלבד. מעכשיו כל יועץ/ת פעיל/ה קונה דגם ב-₪49 מהארנק, והמחיר כולל גם הפקה אחת של
-- סיור 360 לדף הנכס (ההפקה והמכסה ב-tour-package; אין עליה חיוב נוסף ואין שורת חיוב משלה).
-- סיור 360 מתמונות פנורמה שמעלים ב-CRM (property_virtual_tour_eligible) נשאר ב-Elite, ולכן הבדיקה כאן נפרדת ממנו.
--
-- start_plan_model ו-plan_model_quote קוראות לפונקציה הזו ואינן משתנות.

create or replace function public.plan_model_eligible(p_owner_kind text, p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_owner_kind = 'agent' then exists (
      select 1 from public.agency_members m
       where m.id = p_owner_id and m.active = true and m.released_at is null)
    when p_owner_kind = 'developer' then exists (
      select 1 from public.developers d
       where d.id = p_owner_id and d.status = 'active')
    else false
  end;
$$;

revoke all on function public.plan_model_eligible(text, uuid) from public, anon, authenticated;
grant execute on function public.plan_model_eligible(text, uuid) to service_role;

update public.pricing_config
   set description = 'דגם דירה מתוכנית: סיור תלת-ממדי והפקה אחת של סיור 360 לדף הנכס. בשקלים, לפני מע"מ, מהארנק. כל המסלולים, ויזם/משווק. דגם מהופך מראה הוא דגם נוסף'
 where key = 'plan_model_price';

-- "מה חדש": טיוטה בלבד, עולה רק באישור
select public.crm_update_propose(
  'plan-tour-360',
  'סיור תלת-ממדי וסיור 360 מתוכנית הדירה, בכל המסלולים',
  E'מעלים תוכנית של דירה, ומקבלים סיור תלת-ממדי וסיור 360 עם קריינות לדף הנכס. ₪49 לדגם דירה מהארנק, לפני מע״מ, על שניהם יחד.\n\n• בתפריט "כלים": סיור מתוכנית דירה\n• מעלים תוכנית, בודקים את המודל ומקשרים לנכס\n• לוחצים "סיור 360". ההפקה נמשכת כרבע שעה\n• עוברים על החדרים, מאשרים שהם תואמים לתוכנית ומפרסמים\n• בדף הנכס מופיע שזו הדמיה להמחשה',
  'all',
  'planTour');
