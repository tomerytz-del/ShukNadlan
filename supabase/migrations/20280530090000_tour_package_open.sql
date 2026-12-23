-- סיור תלת-ממדי וסיור 360 מתוכנית דירה: פתוח לכל המסלולים, ₪49 על שניהם (החלטת תומר, 23.12.2026).
-- docs/plan-3d-tour.md, docs/virtual-tour-360.md ("הפקה לסוכנים").
--
-- עד היום הדגם היה לסוכני Elite בלבד. מעכשיו כל יועץ/ת פעיל/ה קונה דגם ב-₪49 מהארנק, והמחיר כולל גם הפקה אחת של
-- סיור 360 לדף הנכס (ההפקה והמכסה ב-tour-package; אין עליה חיוב נוסף ואין שורת חיוב משלה).
-- סיור 360 מתמונות פנורמה שמעלים ב-CRM (property_virtual_tour_eligible) נשאר ב-Elite, ולכן הבדיקה כאן נפרדת ממנו.
--
-- start_plan_model ו-plan_model_quote זהות ל-20271202090000, בלי הנוסח "זמין במסלול Elite" ובלי required_tier.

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
      'detail', case when p_owner_kind = 'agent' then 'החשבון אינו פעיל.' else 'חשבון היזם אינו פעיל.' end);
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

create or replace function public.plan_model_quote(p_owner_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id       uuid;
  v_price    numeric;
  v_included integer;
  v_balance  numeric;
  v_free     boolean;
begin
  if p_owner_kind = 'agent' then
    v_id := public.current_agent_id();
    select credit_balance into v_balance from public.agency_members where id = v_id;
  elsif p_owner_kind = 'developer' then
    v_id := public.current_developer_id();
    select credit_balance into v_balance from public.developers where id = v_id;
  else
    return jsonb_build_object('error', 'bad_owner_kind');
  end if;
  if v_id is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  v_price    := coalesce((select value from public.pricing_config where key = 'plan_model_price'), 49);
  v_included := coalesce((select value from public.pricing_config where key = 'plan_model_included_renders'), 20);
  v_free     := public.plan_model_free_for(p_owner_kind, v_id);
  if v_free then v_price := 0; end if;

  return jsonb_build_object(
    'eligible', v_free or public.plan_model_eligible(p_owner_kind, v_id),
    'price', v_price,
    'renders_included', v_included,
    'balance', coalesce(v_balance, 0));
end;
$$;

revoke all on function public.plan_model_quote(text) from public, anon;
grant execute on function public.plan_model_quote(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- עבודות ההפקה: המכסה (הפקה אחת לדגם) נספרת מהן, ולכן הן לא נמחקות עם הנכס. property_id נשאר כשם התיקייה של
-- הקבצים, בלי מפתח זר; הנכס שאליו מפרסמים הוא זה שהדגם מקושר אליו עכשיו.
-- ---------------------------------------------------------------------------
alter table public.tour_package_jobs drop constraint if exists tour_package_jobs_property_id_fkey;
alter table public.tour_package_jobs add column if not exists published_property_id uuid references public.properties(id) on delete set null;
alter table public.tour_package_jobs add column if not exists approval jsonb;
comment on column public.tour_package_jobs.property_id is 'הנכס בזמן ההפקה, ושם התיקייה של הקבצים (pkg/<property_id>/). בלי מפתח זר: השורה נשארת גם אחרי מחיקת הנכס.';
comment on column public.tour_package_jobs.published_property_id is 'הנכס שבו החבילה מפורסמת. null = לא מפורסמת.';
comment on column public.tour_package_jobs.approval is 'מי אישר/ה את החדרים בפרסום האחרון: {by, at, rooms, flagged}. flagged = חדרים שסומנו לבדיקה ואושרו.';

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
