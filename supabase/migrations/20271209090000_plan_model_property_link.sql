-- סיור תלת-ממדי בדף הנכס (30.11.2026): קישור בין דגם לנכס.
-- property_id ריק = סיור שאינו קשור לנכס. דגם שפורסם וקשור לנכס מוצג בדף הנכס במקום ההדמיות.
-- הדפדפן אינו כותב את העמודה (update מוענק לעמודות בשם בלבד, והיא מחוץ לרשימה). היא נקבעת רק דרך
-- plan_model_link_property, אחרי בדיקת בעלות על הדגם ועל הנכס. אידמפוטנטית.

alter table public.plan_models
  add column if not exists property_id uuid references public.properties(id) on delete set null;

create index if not exists plan_models_property_idx
  on public.plan_models (property_id) where property_id is not null;

comment on column public.plan_models.property_id is
  'הנכס שהסיור שייך לו. קריאה ציבורית (דגם מפורסם בלבד, ה-policy הקיים), כתיבה רק דרך plan_model_link_property.';

-- הצופה בדף הנכס שואל "איזה דגם מפורסם יש לנכס הזה"
grant select (property_id) on table public.plan_models to anon, authenticated;

-- קישור סיור לנכס: הסוכן/ת בעלי הדגם **והנכס** בלבד. null מנתק. סיור עם כמה קומות מקושר כולו (אותו tour_id).
-- SECURITY DEFINER: ל-authenticated אין update על העמודה. ה-guard של plan_models מדלג כשהכותב אינו authenticated/anon.
create or replace function public.plan_model_link_property(p_model_id uuid, p_property_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent uuid := (select public.current_agent_id());
  v_owner uuid;
  v_tour  uuid;
begin
  if v_agent is null then
    return jsonb_build_object('success', false, 'error', 'forbidden');
  end if;
  select agent_id, tour_id into v_owner, v_tour from public.plan_models where id = p_model_id;
  if not found or v_owner is distinct from v_agent then
    return jsonb_build_object('success', false, 'error', 'forbidden');
  end if;
  if p_property_id is not null and not exists (
       select 1 from public.properties where id = p_property_id and agent_id = v_agent) then
    return jsonb_build_object('success', false, 'error', 'not_your_property');
  end if;
  update public.plan_models set property_id = p_property_id
   where agent_id = v_agent and (id = p_model_id or (v_tour is not null and tour_id = v_tour));
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.plan_model_link_property(uuid, uuid) from public, anon, authenticated;
grant execute on function public.plan_model_link_property(uuid, uuid) to authenticated, service_role;
