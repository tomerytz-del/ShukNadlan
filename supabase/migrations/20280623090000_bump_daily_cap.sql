-- תקרה יומית להקפצות: עד 5 ביום לסוכן/ת.
--
-- מ-25.12.2026 ההקפצה באמת מזיזה נכס ברשימות באתר (listed_at), וגבריאלה מקפיצה כמה נכסים
-- בבקשה אחת. ב-27.12.2026 שני סוכנים הקפיצו "את כל הנכסים" (69 ו-15), 84 מתוך 393 המודעות
-- הפעילות, ודחקו את כל השאר. מגבלת 24 השעות היא לנכס, ולכן לא עצרה את זה. החלטת תומר.
--
-- התקרה במנוע המשותף (bump_property_for_agent), ולכן היא אחת לוואטסאפ, לשיחה החיה ולכפתור
-- ב-CRM. היום הוא יום קלנדרי בשעון ישראל. נכס מוקפץ לכל היותר פעם ב-24 שעות, ולכן מספר
-- הנכסים שהוקפצו היום הוא מספר ההקפצות, ואין צורך בטבלת יומן.

insert into public.pricing_config (key, value, description)
values ('bump_daily_cap', 5, 'כמה הקפצות חינמיות סוכן/ת יכול/ה לעשות ביום, לפי שעון ישראל. מוצג ב-pricing.html וב-for-brokers.html')
on conflict (key) do nothing;

create or replace function public.bump_quota_for_agent(p_agent_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with d as (
    select date_trunc('day', now() at time zone 'Asia/Jerusalem') as today,
           coalesce((select value from public.pricing_config where key = 'bump_daily_cap'), 5)::int as cap
  ), u as (
    select count(*)::int as used
      from public.properties p, d
     where p.agent_id = p_agent_id
       and p.last_free_bump_at >= d.today at time zone 'Asia/Jerusalem'
  )
  select jsonb_build_object(
    'cap', d.cap,
    'remaining', greatest(d.cap - u.used, 0),
    'next_at', (d.today + interval '1 day') at time zone 'Asia/Jerusalem')
    from d, u;
$$;

comment on function public.bump_quota_for_agent(uuid) is
  'כמה הקפצות חינמיות נשארו היום לסוכן/ת: cap, remaining, ו-next_at (חצות בשעון ישראל).';

revoke all on function public.bump_quota_for_agent(uuid) from public, anon, authenticated;
grant execute on function public.bump_quota_for_agent(uuid) to service_role;

-- הגוף מ-20280612090000 (md5 זהה לפרודקשן ב-27.12.2026), עם התקרה.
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
  v_last  timestamptz;
  v_quota jsonb;
begin
  -- הנעילה על הסוכן/ת: בלעדיה כמה הקפצות במקביל היו סופרות אותו מספר ועוברות את התקרה
  perform 1 from public.agency_members
    where id = p_agent_id and active = true and released_at is null
    for no key update;
  if not found then
    return jsonb_build_object('error', 'agent_not_found');
  end if;

  select last_free_bump_at into v_last
    from public.properties where id = p_property_id and agent_id = p_agent_id;
  if not found then
    return jsonb_build_object('error', 'not_your_property');
  end if;
  if v_last >= now() - interval '24 hours' then
    return jsonb_build_object('error', 'cooldown_active', 'next_at', v_last + interval '24 hours');
  end if;

  v_quota := public.bump_quota_for_agent(p_agent_id);
  if (v_quota->>'remaining')::int <= 0 then
    return jsonb_build_object('error', 'daily_cap_reached') || v_quota;
  end if;

  update public.properties
     set bumped_at = now(), last_free_bump_at = now()
   where id = p_property_id and agent_id = p_agent_id;
  return jsonb_build_object('success', true) || v_quota
    || jsonb_build_object('remaining', (v_quota->>'remaining')::int - 1);
end;
$$;

comment on function public.bump_property_for_agent(uuid, uuid) is
  'מקפיץ נכס לראש התוצאות: פעם ב-24 שעות לנכס, ועד bump_daily_cap ביום לסוכן/ת. לפי מזהה סוכן/ת מפורש. המנוע של bump_property, לשרת שאין לו JWT.';

revoke all on function public.bump_property_for_agent(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bump_property_for_agent(uuid, uuid) to service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר ומפרסם (docs/whats-new.md)
select public.crm_update_propose(
  'bump-daily-cap',
  'הקפצת נכסים: עד 5 ביום',
  E'כדי שלכל היועצים יהיה מקום בראש הרשימות, אפשר להקפיץ עד 5 נכסים ביום.\n\n• ההקפצה נשארת חינם, וכל נכס פעם ב-24 שעות\n• הספירה משותפת לכפתור "הקפצה" ולגבריאלה, ומתאפסת בחצות\n• ביקשתם מגבריאלה להקפיץ יותר? היא תשאל אילו נכסים לבחור',
  'all',
  'accProperties');
