-- עצירה זמנית של רכישת סיור מתוכנית דירה גם ליזמים (החלטת תומר, 24.12.2026), המשך ל-20280606090000.
-- אותה קריאה אוטומטית ואותו מחיר, ולכן אותה סיבה. ליזמים אין אף דגם. docs/plan-3d-tour.md, "עצירה זמנית".
--
-- מתג נפרד לכל סוג בעלים: אפשר לפתוח לסוכנים ולא ליזמים, ולהפך.

insert into public.pricing_config (key, value, description)
values ('plan_model_developers_open', 0, 'רכישת סיור מתוכנית דירה ליזמים ומשווקים: 1 פתוחה, 0 מושהית')
on conflict (key) do update set value = excluded.value, description = excluded.description;

update public.pricing_config
   set description = 'רכישת סיור מתוכנית דירה לסוכנים: 1 פתוחה, 0 מושהית. מנהל/ת פלטפורמה אינו/ה תלוי/ה בזה'
 where key = 'plan_model_agents_open';

create or replace function public.plan_model_eligible(p_owner_kind text, p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_owner_kind not in ('agent', 'developer') then false
    when coalesce((select value from public.pricing_config where key = 'plan_model_' || p_owner_kind || 's_open'), 0) <> 1 then false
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
