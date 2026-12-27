-- עצירה זמנית של רכישת סיור מתוכנית דירה לסוכנים (החלטת תומר, 24.12.2026). docs/plan-3d-tour.md, "עצירה זמנית".
--
-- הקריאה האוטומטית של תמונת תוכנית אינה מדויקת מספיק למכירה: בדירת 4 חדרים (scripts/plan_set/apt4.jpg) היא תאמה 32%
-- מהקירות, בלי דלת כניסה ובלי רוב החלונות. מנהל/ת פלטפורמה ממשיך/ה ליצור (plan_model_free_for), ויזמים לא משתנים.
-- דגמים קיימים, הפקת סיור 360 מהם ופרסום שלהם אינם תלויים בזכאות הזו. מאז הפתיחה (20280530090000) לא נקנה אף דגם.
--
-- פתיחה מחדש: מיגרציה שמעדכנת plan_model_agents_open ל-1, יחד עם השורות ב-pricing.html וב-CRM.

insert into public.pricing_config (key, value, description)
values ('plan_model_agents_open', 0, 'רכישת סיור מתוכנית דירה לסוכנים: 1 פתוחה, 0 מושהית. מנהל/ת פלטפורמה ויזמים אינם תלויים בזה')
on conflict (key) do update set value = excluded.value, description = excluded.description;

create or replace function public.plan_model_eligible(p_owner_kind text, p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_owner_kind = 'agent' then
      coalesce((select value from public.pricing_config where key = 'plan_model_agents_open'), 0) = 1
      and exists (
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

-- זהה ל-20280530090000, רק הנוסח של "אינו זכאי" נכון גם בזמן העצירה
create or replace function public.start_plan_model(
  p_owner_kind text,
  p_owner_id   uuid,
  p_name       text,
  p_project_id uuid default null,
  p_mirror_of  uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent    uuid := case when p_owner_kind = 'agent' then p_owner_id end;
  v_dev      uuid := case when p_owner_kind = 'developer' then p_owner_id end;
  v_price    numeric;
  v_included integer;
  v_balance  numeric;
  v_rows     integer;
  v_id       uuid;
  v_free     boolean;
begin
  if p_owner_kind is null or p_owner_kind not in ('agent', 'developer') then
    return jsonb_build_object('error', 'bad_owner_kind');
  end if;
  if p_name is null or char_length(btrim(p_name)) = 0 then
    return jsonb_build_object('error', 'name_required');
  end if;

  v_free := public.plan_model_free_for(p_owner_kind, p_owner_id);

  if not v_free and not public.plan_model_eligible(p_owner_kind, p_owner_id) then
    return jsonb_build_object(
      'error', 'tier_required',
      'detail', case when p_owner_kind = 'agent' then 'יצירת סיור חדש מתוכנית אינה זמינה כרגע בחשבון הזה.' else 'חשבון היזם אינו פעיל.' end);
  end if;

  -- הפרויקט והדגם המקורי חייבים להיות של אותו בעלים
  if p_project_id is not null then
    if p_owner_kind <> 'developer' or not exists (
      select 1 from public.projects where id = p_project_id and developer_id = p_owner_id) then
      return jsonb_build_object('error', 'not_your_project');
    end if;
  end if;
  if p_mirror_of is not null and not exists (
    select 1 from public.plan_models
     where id = p_mirror_of and status = 'ready'
       and agent_id is not distinct from v_agent
       and developer_id is not distinct from v_dev) then
    return jsonb_build_object('error', 'mirror_source_invalid');
  end if;

  v_price    := coalesce((select value from public.pricing_config where key = 'plan_model_price'), 49);
  v_included := coalesce((select value from public.pricing_config where key = 'plan_model_included_renders'), 20);

  -- מנהל/ת הפלטפורמה: בלי חיוב ובלי שורת חיוב. היתרה נקראת כדי שהקבלה תציג אותה, ולא משתנה
  if v_free then
    v_price := 0;
    select credit_balance into v_balance from public.agency_members where id = p_owner_id;
  -- הניכוי עצמו הוא התנאי (credit_balance >= מחיר), לא רק בדיקה לפניו
  elsif p_owner_kind = 'agent' then
    update public.agency_members
       set credit_balance = credit_balance - v_price
     where id = p_owner_id and credit_balance >= v_price
    returning credit_balance into v_balance;
    get diagnostics v_rows = row_count;
  else
    update public.developers
       set credit_balance = credit_balance - v_price
     where id = p_owner_id and credit_balance >= v_price
    returning credit_balance into v_balance;
    get diagnostics v_rows = row_count;
  end if;
  if not v_free and v_rows = 0 then
    return jsonb_build_object('error', 'insufficient_balance', 'required', v_price);
  end if;

  insert into public.plan_models (
    owner_kind, agent_id, developer_id, project_id, name, mirrored_from,
    renders_included, amount_charged
  ) values (
    p_owner_kind, v_agent, v_dev,
    p_project_id, btrim(p_name), p_mirror_of, v_included, v_price
  ) returning id into v_id;

  -- plan_model_charges.amount > 0: דגם בלי חיוב אינו מקבל שורה, ו-fail_plan_model בלי שורה אינה מחזירה דבר
  if v_price > 0 then
    insert into public.plan_model_charges (model_id, owner_kind, agent_id, developer_id, amount)
    values (v_id, p_owner_kind, v_agent, v_dev, v_price);
  end if;

  return jsonb_build_object(
    'success', true, 'model_id', v_id, 'amount_charged', v_price,
    'renders_included', v_included, 'balance', v_balance);
end;
$$;

revoke all on function public.start_plan_model(text, uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_plan_model(text, uuid, text, uuid, uuid) to service_role;
