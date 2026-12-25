-- הקפצת נכס מגבריאלה.
--
-- עד היום ההקפצה הייתה רק בכפתור ב-CRM: bump_property מזהה את הסוכן/ת לפי auth.uid(),
-- ולשרת של וואטסאפ אין JWT. ב-23.12.2026 סוכן ביקש בקול להקפיץ נכס, וגבריאלה לא יכלה.
--
-- אותו דפוס כמו unshare_property / unshare_property_for_agent (20261119090000): מנוע אחד
-- עם מזהה סוכן/ת מפורש, והפונקציה של הדפדפן היא עטיפה. כך מגבלת 24 השעות היא מגבלה אחת:
-- הקפצה מוואטסאפ חוסמת הקפצה מה-CRM, ולהפך.

create or replace function public.bump_property_for_agent(
  p_agent_id    uuid,
  p_property_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last timestamptz;
  v_rows int;
begin
  if p_agent_id is null or not exists (
    select 1 from public.agency_members where id = p_agent_id and active = true and released_at is null
  ) then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  if not exists (
    select 1 from public.properties where id = p_property_id and agent_id = p_agent_id
  ) then
    return jsonb_build_object('error', 'not_your_property');
  end if;

  -- התנאי בתוך ה-update ולא לפניו: שתי לחיצות במקביל מקפיצות פעם אחת
  update public.properties
     set bumped_at = now(), last_free_bump_at = now()
   where id = p_property_id and agent_id = p_agent_id
     and (last_free_bump_at is null or last_free_bump_at < now() - interval '24 hours');
  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    select last_free_bump_at into v_last from public.properties where id = p_property_id;
    return jsonb_build_object('error', 'cooldown_active', 'next_at', v_last + interval '24 hours');
  end if;
  return jsonb_build_object('success', true);
end;
$$;

comment on function public.bump_property_for_agent(uuid, uuid) is
  'מקפיץ נכס לראש התוצאות, פעם ב-24 שעות, לפי מזהה סוכן/ת מפורש. המנוע של bump_property, לשרת שאין לו JWT.';

revoke all on function public.bump_property_for_agent(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bump_property_for_agent(uuid, uuid) to service_role;

-- הפונקציה של הדפדפן: אותה חתימה ואותם קודי שגיאה. definer כי המנוע סגור ל-authenticated,
-- והזהות נקבעת כאן מ-current_agent_id() ולא מפרמטר. אותה פונקציה שבתנאי ה-RLS
-- ("agent update own properties") שחל כאן עד עכשיו, ולכן מי שעזב/ה משרד עדיין חסום/ה.
create or replace function public.bump_property(p_property_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent_id uuid := public.current_agent_id();
begin
  if v_agent_id is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;
  return public.bump_property_for_agent(v_agent_id, p_property_id);
end;
$$;

revoke all on function public.bump_property(uuid) from public, anon, authenticated;
grant execute on function public.bump_property(uuid) to authenticated, service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר ומפרסם (docs/whats-new.md)
select public.crm_update_propose(
  'gabriela-bump-listing',
  'גבריאלה מקפיצה נכסים לראש התוצאות',
  E'אפשר לבקש מגבריאלה בוואטסאפ להקפיץ נכס לראש תוצאות החיפוש, גם בהודעה קולית.\n\n• "תקפיצי את הדירה בהרצל 12", או "תקפיצי את כל הנכסים שלי"\n• ההקפצה חינם, פעם ב-24 שעות לכל נכס, כמו הכפתור "הקפצה" בכרטיס הנכס\n• אם נכס כבר הוקפץ, היא תגיד ממתי אפשר שוב',
  'all',
  'accProperties');
