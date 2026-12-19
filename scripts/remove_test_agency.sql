-- הסרת משרד בדיקה (נפתח כדי לבדוק את ההרשמה) - הסקיל office-team, "הסרת משרד בדיקה".
-- DML בלבד (לא DDL), ולכן מותר דרך execute_sql. מחליפים את TEST-SLUG בשני השלבים,
-- מריצים את שלב 1, ורק כשכל עמודות הכסף 0 מריצים את שלב 2.
-- הרשימות כאן נשלפו מ-pg_constraint ב-18.12.2026. לפני ריצה אחרי זמן רב -
-- להריץ שוב את שאילתת ה-FK שבסקיל ולוודא שלא נוספה טבלה עם no action / restrict.

-- ============ שלב 1: תצוגה מקדימה (קריאה בלבד) ============
with a as (select id, slug, name, created_at from public.agencies where slug = 'TEST-SLUG'),
     m as (select id, user_id from public.agency_members where agency_id in (select id from a))
select
  (select count(*) from a)                                                        as agencies,
  (select min(created_at) from a)                                                 as agency_created,
  (select count(*) from m)                                                        as members,
  (select count(*) from public.properties where agency_id in (select id from a))  as properties,
  -- כסף ורשומות חשבונאיות: צריכים להיות 0. אחרת עוצרים - זה לא משרד בדיקה נקי.
  (select count(*) from public.wallet_topups      where agent_id in (select id from m)) as topups,
  (select count(*) from public.wallet_refunds     where agent_id in (select id from m)) as refunds,
  (select count(*) from public.invoices           where agent_id in (select id from m)) as invoices,
  (select count(*) from public.lead_charges       where agent_id in (select id from m) or agency_id in (select id from a)) as lead_charges,
  (select count(*) from public.contracts          where agent_id in (select id from m) or agency_id in (select id from a)) as contracts,
  (select count(*) from public.subscription_orders where agent_id in (select id from m)) as sub_orders,
  (select count(*) from public.promotion_charges  where agent_id in (select id from m)) as promo_charges,
  (select count(*) from public.plan_model_charges where agent_id in (select id from m)) as plan_charges,
  (select count(*) from public.leads              where unlocked_by in (select id from m)) as leads_unlocked,
  (select count(*) from public.agent_phone_lines  where agent_id in (select id from m)) as phone_lines;

-- ============ שלב 2: ההסרה, בעסקה אחת ============
do $$
declare
  v_slug  text := 'TEST-SLUG';
  v_ag    uuid;
  v_mem   uuid[];
  v_users uuid[];
begin
  select id into v_ag from public.agencies where slug = v_slug;
  if v_ag is null then raise exception 'agency % not found', v_slug; end if;

  -- שמירות: משרד צעיר, חבר/ה אחד/ת, ובלי שום רשומה כספית
  if (select created_at from public.agencies where id = v_ag) < now() - interval '7 days' then
    raise exception 'agency older than 7 days - not a fresh test office';
  end if;
  select array_agg(id), array_agg(user_id) into v_mem, v_users
    from public.agency_members where agency_id = v_ag;
  if coalesce(array_length(v_mem, 1), 0) <> 1 then
    raise exception 'expected exactly one member, found %', coalesce(array_length(v_mem, 1), 0);
  end if;
  if exists (select 1 from public.wallet_topups where agent_id = any(v_mem))
     or exists (select 1 from public.wallet_refunds where agent_id = any(v_mem))
     or exists (select 1 from public.invoices where agent_id = any(v_mem))
     or exists (select 1 from public.lead_charges where agent_id = any(v_mem) or agency_id = v_ag)
     or exists (select 1 from public.contracts where agent_id = any(v_mem) or agency_id = v_ag)
     or exists (select 1 from public.subscription_orders where agent_id = any(v_mem))
     or exists (select 1 from public.promotion_charges where agent_id = any(v_mem))
     or exists (select 1 from public.plan_model_charges where agent_id = any(v_mem))
     or exists (select 1 from public.agent_phone_lines where agent_id = any(v_mem)) then
    raise exception 'money/phone-line rows exist - stop and check by hand';
  end if;

  -- מצביעים בלי cascade (no action) שאינם כסף
  update public.lead_distribution_rotation set last_agent_id = null where last_agent_id = any(v_mem);
  update public.priority_rotation_state   set last_agent_id = null where last_agent_id = any(v_mem);
  update public.leads                     set unlocked_by   = null where unlocked_by   = any(v_mem);
  delete from public.premium_exclusive_slots where agent_id = any(v_mem);
  delete from public.agency_invitations      where invited_by = any(v_mem) or agency_id = v_ag;

  -- עמודות בלי FK: לא נמחקות מעצמן
  delete from public.agency_member_claims       where agency_id = v_ag or member_id = any(v_mem);
  delete from public.open_demand_notify_log     where agent_id = any(v_mem);
  delete from public.scraped_lead_match_dispatch where agent_id = any(v_mem);
  delete from public.board_listing_presentations where agent_id = any(v_mem);
  delete from public.gabriela_turn_timings      where agent_id = any(v_mem);
  delete from public.deeplink_timing_calls      where agent_id = any(v_mem);
  delete from public.deeplink_timings           where agent_id = any(v_mem);
  delete from public.app_push_devices           where user_id = any(v_users);

  -- קודם המשרד (cascade: נכסים, שיתופים שקיבל מ-agencies_share_backfill, דירוג, צוותים...),
  -- ורק אחריו החבר/ה: properties.agent_id הוא restrict, ולכן הסדר ההפוך נכשל.
  delete from public.agencies       where id = v_ag;
  delete from public.agency_members where id = any(v_mem);

  raise notice 'removed agency % and member %; auth user(s) to delete in the dashboard: %', v_slug, v_mem, v_users;
end $$;
