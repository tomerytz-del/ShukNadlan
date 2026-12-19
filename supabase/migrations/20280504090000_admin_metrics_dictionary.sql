-- ניהול הפלטפורמה 2.0, PR 2: מילון המדדים (docs/admin-redesign/v2-plan.md,
-- docs/admin-metrics.md).
--
-- אותו מספר חושב אחרת בכל מסך: סוכנים פעילים 73 מול 71 (משרדי הדגמה),
-- מנויים בתשלום 0 מול 65 (הטבת ההשקה נספרה כתשלום במקום אחד), לידים ב-30 יום
-- 150 מול 120. כל הגדרה נכתבת כאן פעם אחת, וכל הדוחות של הניהול קוראים לה.
-- ההגדרות (החלטת תומר, 19.12.2026):
--
--   סוכן/ת פעיל/ה  active, לא שוחרר/ה (released_at), ולא במשרד הדגמה
--   מנוי בתשלום    paid_tier בתוקף. הטבת ההשקה אינה תשלום, ונספרת לצדו (on_promo)
--   ליד            כל ליד שאינו של משרד הדגמה (lead_is_demo). לידים מהלוחות
--                  (lead_is_board) נספרים, ומוצגים כפירוק "מתוכם מהלוחות"
--
-- פונקציות sql קטנות ולא view: הן תנאי על שורה, והמתכנן מטמיע אותן בשאילתה,
-- כך שהמחיר זהה לביטוי שהחליפו. הן קוראות ל-agency_is_demo / lead_is_demo,
-- שפתוחות ל-service_role בלבד, ולכן גם הן: הקוראים הם פונקציות security
-- definer שרצות כבעלים.
--
-- מחוץ למיגרציה, ובכוונה: דוח הלידים (platform_lead_report) והגרף החודשי
-- סופרים "פניות" מכל הערוצים (משכנתאות, חיפושים שמורים, RSS) - מדד אחר. ותמונות
-- השווקים (market_snapshots) - שם יושב הסף של פתיחת שוק, ושינוי בו הוא החלטה
-- של market-go-live.

create or replace function public.metric_member_active(
  p_active boolean, p_released_at timestamptz, p_agency uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(p_active, false) and p_released_at is null
     and not public.agency_is_demo(p_agency)
$$;

create or replace function public.metric_member_paying(
  p_paid_tier text, p_paid_tier_until timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  -- 'free' ו-'' אינם תשלום: ל-paid_tier אין CHECK, ו-promo_tier מתיר 'free'
  -- (בסקירה של 19.12.2026; במסד החי אין כרגע ערך כזה)
  select coalesce(p_paid_tier, '') not in ('', 'free')
     and (p_paid_tier_until is null or p_paid_tier_until > now())
$$;

create or replace function public.metric_member_on_promo(
  p_promo_tier text, p_promo_ends_at timestamptz, p_promo_ended_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(p_promo_tier, '') not in ('', 'free')
     and p_promo_ended_at is null and p_promo_ends_at > now()
$$;

create or replace function public.metric_lead_counted(
  p_agency uuid, p_agent uuid, p_property uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not public.lead_is_demo(p_agency, p_agent, p_property)
$$;

revoke all on function public.metric_member_active(boolean, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.metric_member_paying(text, timestamptz) from public, anon, authenticated;
revoke all on function public.metric_member_on_promo(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.metric_lead_counted(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.metric_member_active(boolean, timestamptz, uuid) to service_role;
grant execute on function public.metric_member_paying(text, timestamptz) to service_role;
grant execute on function public.metric_member_on_promo(text, timestamptz, timestamptz) to service_role;
grant execute on function public.metric_lead_counted(uuid, uuid, uuid) to service_role;

-- הדוחות. גוף כל פונקציה הוא העותק האחרון שלה במיגרציות, ורק ביטויי המדדים
-- הוחלפו בקריאה לפונקציות שלמעלה. ההרשאות הקיימות נשמרות (create or replace
-- אינו נוגע בהן).

-- מרכז הפיקוד: בלי משרדי הדגמה, ופירוק הלוחות (leads_30d_board)
create or replace function public.admin_command_center()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agents     int;
  v_props_new  int;
  v_leads      int;
  v_leads_prev int;
  v_paying     int;
  v_supply     numeric;
  v_demand     numeric;
  v_out        jsonb;
  v_run_max    bigint;
  v_run_span   bigint := 40000;
  v_bound_at   timestamptz;
  v_i          int;
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  -- חלון ה-runid נמדד מהקצב, לא קבוע: שורת ה-PK בגבול חייבת להסתיים
  -- לפני 24 השעות, אחרת חלון צר מהקצב האמיתי מפיל כשלונות בשקט.
  -- שמונה הכפלות מ-40000 מכסות גם קצב של מאות אלפי הרצות ביום.
  select max(d.runid) into v_run_max from cron.job_run_details d;
  if v_run_max is not null then
    for v_i in 1..8 loop
      select coalesce(d.end_time, d.start_time) into v_bound_at
        from cron.job_run_details d
       where d.runid = v_run_max - v_run_span;
      exit when v_bound_at is null or v_bound_at <= now() - interval '24 hours';
      v_run_span := v_run_span * 2;
    end loop;
  end if;

  select count(*) into v_agents
    from public.agency_members m where public.metric_member_active(m.active, m.released_at, m.agency_id);
  select count(*) into v_props_new
    from public.properties p where p.created_at > now() - interval '30 days'
     and not public.agency_is_demo(p.agency_id);
  select count(*) filter (where l.created_at > now() - interval '30 days'),
         count(*) filter (where l.created_at <= now() - interval '30 days')
    into v_leads, v_leads_prev
    from public.leads l where l.created_at > now() - interval '60 days'
     and public.metric_lead_counted(l.agency_id, l.agent_id, l.property_id);
  -- מנוי בתשלום = paid_tier בתוקף. הטבת ההשקה (promo_tier) אינה תשלום.
  select count(*) into v_paying
    from public.agency_members m
   where public.metric_member_active(m.active, m.released_at, m.agency_id)
     and public.metric_member_paying(m.paid_tier, m.paid_tier_until);

  v_supply := case when v_agents > 0 then round(v_props_new::numeric / v_agents, 2) end;
  v_demand := case when v_agents > 0 then round(v_leads::numeric / v_agents, 2) end;

  with resp as (
    select l.created_at, l.first_response_at
      from public.leads l where l.created_at > now() - interval '30 days'
       and not public.lead_is_board(l.quota_source)
       and public.metric_lead_counted(l.agency_id, l.agent_id, l.property_id)
  )
  select jsonb_build_object(
    'generated_at', now(),
    'marketplace', jsonb_build_object(
      'agents_active',  v_agents,
      'agencies',       (select count(*) from public.agencies a where not a.is_demo),
      'props_active',   (select count(*) from public.properties p where p.status = 'active' and not public.agency_is_demo(p.agency_id)),
      'props_new_7d',   (select count(*) from public.properties p where p.created_at > now() - interval '7 days'
                                                                  and not public.agency_is_demo(p.agency_id)),
      'props_new_30d',  v_props_new,
      'leads_30d',      v_leads,
      'leads_prev_30d', v_leads_prev,
      -- מתוכם לידים מהלוחות (יד2/מדלן, lead_is_board) - פירוק, לא מדד נפרד
      'leads_30d_board', (select count(*) from public.leads l
                           where l.created_at > now() - interval '30 days'
                             and public.lead_is_board(l.quota_source)
                             and public.metric_lead_counted(l.agency_id, l.agent_id, l.property_id)),
      'paying',         v_paying,
      'on_promo',       (select count(*) from public.agency_members m
                          where public.metric_member_active(m.active, m.released_at, m.agency_id)
                            and public.metric_member_on_promo(m.promo_tier, m.promo_ends_at, m.promo_ended_at)),
      'supply_per_agent', v_supply,
      'demand_per_agent', v_demand,
      'supply_tag', case when v_agents < 10 then 'early'
                         when v_supply >= 1 then 'growing'
                         when v_supply >= 0.3 then 'stable' else 'weak' end,
      'demand_tag', case when v_agents < 10 then 'early'
                         when v_demand >= 3 or (v_leads_prev > 0 and v_leads >= v_leads_prev * 1.2) then 'growing'
                         when v_demand >= 1 then 'stable' else 'weak' end,
      'money_early', v_paying < 10,
      -- זמן התגובה עם המדגם שלו: כמה לידים בכלל סומנו כנענו
      'response', jsonb_build_object(
        'total',       (select count(*) from resp),
        'measured',    (select count(*) from resp where first_response_at is not null),
        'within_12h',  (select count(*) from resp where first_response_at - created_at <= interval '12 hours'),
        'median_hours',(select round((extract(epoch from percentile_cont(0.5) within group
                                     (order by first_response_at - created_at)) / 3600.0)::numeric, 1)
                          from resp where first_response_at is not null))
    ),
    'health', jsonb_build_object(
      'findings_high',   (select count(*) from public.ops_findings f
                           where f.resolved_at is null and f.severity in ('high', 'critical')
                             and (f.muted_until is null or f.muted_until < now())),
      'findings_medium', (select count(*) from public.ops_findings f
                           where f.resolved_at is null and f.severity = 'medium'
                             and (f.muted_until is null or f.muted_until < now())),
      -- אין אינדקס על end_time: הטבלה בבעלות supabase_admin.
      -- v_run_span מחושב למעלה כך שהגבול ישן מ-24 שעות, ו-end_time
      -- חותך את מה שבתוך החלון לכשלונות שהסתיימו ב-24 השעות האלה.
      'cron_failed_24h', coalesce((select jsonb_agg(distinct j.jobname)
                                     from cron.job_run_details d
                                     join cron.job j on j.jobid = d.jobid
                                    where d.runid > v_run_max - v_run_span
                                      and d.status = 'failed'
                                      and d.end_time >= now() - interval '24 hours'), '[]'::jsonb),
      'markets_oldest_hours', (select round((extract(epoch from now() - min(s.computed_at)) / 3600.0)::numeric, 1)
                                 from public.market_snapshots s),
      'markets_errors',  (select count(*) from public.market_snapshots s
                           where s.last_error_at is not null and (s.computed_at is null or s.last_error_at > s.computed_at)),
      'news_last_at',    (select max(n.created_at) from public.news_items n)
    ),
    -- מוכנות השווקים: המספרים שהסף בודק, מהתמונה השמורה (20270629090000).
    -- הסף עצמו ו"חי באתר" - בדפדפן (MARKET_GATE, assets/markets.js).
    'markets', coalesce((select jsonb_agg(jsonb_build_object(
                 'slug', s.market_slug,
                 'agencies', coalesce((s.data->'totals'->>'agencies')::int, 0),
                 'props_active', coalesce((s.data->'totals'->>'props_active')::int, 0),
                 'leads_30d', coalesce((s.data->'totals'->>'leads_30d')::int, 0),
                 'agents', coalesce((s.data->'totals'->>'agents')::int, 0)) order by s.market_slug)
               from public.market_snapshots s where s.data is not null), '[]'::jsonb),
    'broadcasts', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'recipients', b.recipients,
                                                                 'created_at', b.created_at) order by b.created_at desc)
                              from (select * from public.admin_broadcasts order by created_at desc limit 3) b), '[]'::jsonb)
  ) into v_out;

  return v_out;
end $$;


-- מצבת המערכת: paying / on_promo, ופירוק הלוחות (leads_new_board)
create or replace function public.platform_inventory_report(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer;
  v_from timestamptz;
  v_out  jsonb;
begin
  if not current_is_platform_admin() then
    raise exception 'הדוח פתוח למנהל/ת פלטפורמה בלבד' using errcode = '42501';
  end if;

  v_days := greatest(1, least(365, coalesce(p_days, 30)));
  v_from := now() - make_interval(days => v_days);

  select jsonb_build_object(
    'generated_at', now(),
    'window_days',  v_days,

    -- ================================================== אנשים ועסקים
    'people', jsonb_build_object(
      'agencies',           (select count(*) from agencies where not is_demo),
      'agencies_new',       (select count(*) from agencies where not is_demo and created_at >= v_from),
      'agents',             (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)),
      'agents_total',       (select count(*) from agency_members where not public.agency_is_demo(agency_id)),
      'agents_new',         (select count(*) from agency_members where not public.agency_is_demo(agency_id) and created_at >= v_from),
      'agents_closed',      (select count(*) from agency_members where not public.agency_is_demo(agency_id) and closed_at is not null),
      'agents_onboarded',   (select count(*) from agency_members where not public.agency_is_demo(agency_id) and onboarding_done_at is not null),
      'platform_admins',    (select count(*) from agency_members where is_platform_admin),
      'mortgage_advisors',  (select count(*) from agency_members where not public.agency_is_demo(agency_id) and is_mortgage_advisor and active),
      'developers',         (select count(*) from developers),
      'developers_new',     (select count(*) from developers where created_at >= v_from),
      -- לפי מסלול: זו התשובה ל"כמה מהם משלמים"
      'by_tier', (
        select coalesce(jsonb_object_agg(tier, n), '{}'::jsonb)
          from (select coalesce(tier, 'ללא') as tier, count(*) as n
                  from agency_members where public.metric_member_active(active, released_at, agency_id) group by 1) t
      ),
      'paying', (select count(*) from agency_members
                  where public.metric_member_active(active, released_at, agency_id)
                    and public.metric_member_paying(paid_tier, paid_tier_until)),
      'on_promo', (select count(*) from agency_members
                    where public.metric_member_active(active, released_at, agency_id)
                      and public.metric_member_on_promo(promo_tier, promo_ends_at, promo_ended_at)),
      'license_verified', (select count(*) from agency_members
                            where active and license_status = 'verified'
                              and not public.agency_is_demo(agency_id))
    ),

    -- ================================================== נכסים
    'properties', jsonb_build_object(
      'total',        (select count(*) from properties where not public.agency_is_demo(agency_id)),
      'active',       (select count(*) from properties where not public.agency_is_demo(agency_id) and status = 'active'),
      'new',          (select count(*) from properties where not public.agency_is_demo(agency_id) and created_at >= v_from),
      'promoted',     (select count(*) from properties
                        where not public.agency_is_demo(agency_id) and is_promoted and (promoted_until is null or promoted_until > now())),
      'open_house',   (select count(*) from properties where not public.agency_is_demo(agency_id) and open_house),
      'with_images',  (select count(*) from properties
                        where not public.agency_is_demo(agency_id) and status = 'active' and coalesce(array_length(images, 1), 0) > 0),
      'with_video',   (select count(*) from properties
                        where not public.agency_is_demo(agency_id) and status = 'active' and video_url is not null),
      'with_tour',    (select count(*) from properties
                        where not public.agency_is_demo(agency_id) and status = 'active' and has_virtual_tour),
      'with_text',    (select count(*) from properties
                        where not public.agency_is_demo(agency_id) and status = 'active' and marketing_description is not null),
      'geocoded',     (select count(*) from properties
                        where not public.agency_is_demo(agency_id) and status = 'active' and lat is not null and lng is not null),
      'avg_price',    (select round(avg(price)) from properties
                        where not public.agency_is_demo(agency_id) and status = 'active' and price > 0),
      'median_price', (select round(percentile_cont(0.5) within group (order by price))
                         from properties where not public.agency_is_demo(agency_id) and status = 'active' and price > 0),
      'by_status', (
        select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
          from (select coalesce(status, '—') as status, count(*) as n
                  from properties where not public.agency_is_demo(agency_id) group by 1) t
      ),
      'by_deal', (
        select coalesce(jsonb_object_agg(deal_type, n), '{}'::jsonb)
          from (select coalesce(deal_type, '—') as deal_type, count(*) as n
                  from properties where not public.agency_is_demo(agency_id) and status = 'active' group by 1) t
      ),
      'by_category', (
        select coalesce(jsonb_object_agg(category, n), '{}'::jsonb)
          from (select coalesce(category, '—') as category, count(*) as n
                  from properties where not public.agency_is_demo(agency_id) and status = 'active' group by 1) t
      ),
      'top_cities', (
        select coalesce(jsonb_agg(x.c order by x.n desc), '[]'::jsonb)
          from (select jsonb_build_object('city', coalesce(city, '—'), 'n', count(*)) as c,
                       count(*) as n
                  from properties where not public.agency_is_demo(agency_id) and status = 'active'
                 group by city order by count(*) desc limit 8) x
      )
    ),

    -- ================================================== שיתופי פעולה
    -- זו השאלה שהפלטפורמה כולה נבנתה סביבה, ולכן היא קבוצה משלה ולא
    -- שורה בתוך "נכסים".
    'collaboration', jsonb_build_object(
      'shares',            (select count(*) from property_shares where not public.agency_is_demo(owner_agency_id) and not public.agency_is_demo(shared_with_agency_id) and not public.property_is_demo(property_id)),
      'shares_new',        (select count(*) from property_shares where not public.agency_is_demo(owner_agency_id) and not public.agency_is_demo(shared_with_agency_id) and not public.property_is_demo(property_id) and created_at >= v_from),
      'properties_shared', (select count(distinct property_id) from property_shares where not public.agency_is_demo(owner_agency_id) and not public.agency_is_demo(shared_with_agency_id) and not public.property_is_demo(property_id)),
      'agencies_sharing',  (select count(distinct owner_agency_id) from property_shares where not public.agency_is_demo(owner_agency_id) and not public.agency_is_demo(shared_with_agency_id) and not public.property_is_demo(property_id)),
      'agencies_receiving',(select count(distinct shared_with_agency_id) from property_shares where not public.agency_is_demo(owner_agency_id) and not public.agency_is_demo(shared_with_agency_id) and not public.property_is_demo(property_id)),
      'opted_in',          (select count(*) from properties
                             where not public.agency_is_demo(agency_id) and status = 'active' and shared_with_partners),
      'opted_out_agents',  (select count(*) from agent_share_exclusions where not public.agency_is_demo(agency_id)),
      -- הסכמים: הצורה המשפטית של שיתוף הפעולה
      'agreements',        (select count(*) from agreements where not public.agency_is_demo(agency_id)),
      'agreements_signed', (select count(*) from agreements where not public.agency_is_demo(agency_id) and status = 'signed'),
      'agreements_new',    (select count(*) from agreements where not public.agency_is_demo(agency_id) and created_at >= v_from),
      'agreements_by_kind', (
        select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
          from (select coalesce(kind, '—') as kind, count(*) as n
                  from agreements where not public.agency_is_demo(agency_id) group by 1) t
      ),
      'agreements_by_status', (
        select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
          from (select coalesce(status, '—') as status, count(*) as n
                  from agreements where not public.agency_is_demo(agency_id) group by 1) t
      ),
      'exclusivities_active', (select count(*) from property_exclusivities
                                where released_at is null
                                  and (ends_on is null or ends_on >= current_date)
                                  and not public.agency_is_demo(agency_id) and not public.property_is_demo(property_id)),
      'contracts',         (select count(*) from contracts where not public.agency_is_demo(agency_id) and not public.property_is_demo(property_id)),
      'contracts_signed',  (select count(*) from contracts where not public.agency_is_demo(agency_id) and not public.property_is_demo(property_id) and status = 'signed')
    ),

    -- ================================================== לקוחות המתווכים
    'clients', jsonb_build_object(
      'total',      (select count(*) from agent_clients where not public.agency_is_demo(agency_id)),
      'active',     (select count(*) from agent_clients where not public.agency_is_demo(agency_id) and status = 'active'),
      'new',        (select count(*) from agent_clients where not public.agency_is_demo(agency_id) and created_at >= v_from),
      'with_agent', (select count(distinct agent_id) from agent_clients where not public.agency_is_demo(agency_id)),
      'per_agent',  (select round(count(*)::numeric
                                  / greatest(count(distinct agent_id), 1), 1)
                       from agent_clients where not public.agency_is_demo(agency_id)),
      'by_deal', (
        select coalesce(jsonb_object_agg(deal_type, n), '{}'::jsonb)
          from (select coalesce(deal_type, '—') as deal_type, count(*) as n
                  from agent_clients where not public.agency_is_demo(agency_id) group by 1) t
      ),
      -- התאמות שהמערכת מצאה ללקוחות האלה — זו התמורה שהם מקבלים
      'matches',      (select count(*) from client_match_alerts where not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id)),
      'matches_new',  (select count(*) from client_match_alerts where not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id) and created_at >= v_from),
      'matches_seen', (select count(*) from client_match_alerts where not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id) and seen_at is not null)
    ),

    -- ================================================== מדיה והדמיות
    'media', jsonb_build_object(
      'visualizations',       (select count(*) from property_visualizations where not public.property_is_demo(property_id)),
      'visualizations_done',  (select count(*) from property_visualizations
                                where not public.property_is_demo(property_id) and status = 'done'),
      'visualizations_new',   (select count(*) from property_visualizations
                                where not public.property_is_demo(property_id) and created_at >= v_from),
      'visualizations_by_kind', (
        select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
          from (select coalesce(kind, '—') as kind, count(*) as n
                  from property_visualizations where not public.property_is_demo(property_id) group by 1) t
      ),
      'visualization_jobs', (
        select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
          from (select coalesce(status, '—') as status, count(*) as n
                  from visualization_jobs where not public.property_is_demo(property_id) group by 1) t
      ),
      'videos',        (select count(*) from property_video_jobs where not public.property_is_demo(property_id) and result_url is not null),
      'videos_new',    (select count(*) from property_video_jobs
                         where not public.property_is_demo(property_id) and result_url is not null and created_at >= v_from),
      'video_jobs', (
        select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
          from (select coalesce(status, '—') as status, count(*) as n
                  from property_video_jobs where not public.property_is_demo(property_id) group by 1) t
      ),
      'virtual_tours', (select count(*) from property_virtual_tours where not public.property_is_demo(property_id)),
      'image_tags',    (select count(*) from property_image_tags where not public.property_is_demo(property_id)),
      'project_media', (select count(*) from project_media)
    ),

    -- ================================================== לידים וביקוש
    'demand', jsonb_build_object(
      'leads',        (select count(*) from leads where not public.lead_is_demo(agency_id, agent_id, property_id)),
      'leads_new',    (select count(*) from leads where public.metric_lead_counted(agency_id, agent_id, property_id) and created_at >= v_from),
      'leads_new_board', (select count(*) from leads where public.metric_lead_counted(agency_id, agent_id, property_id)
                            and public.lead_is_board(quota_source) and created_at >= v_from),
      'leads_open',   (select count(*) from leads where not public.lead_is_demo(agency_id, agent_id, property_id) and unlocked_at is null),
      'leads_by_type', (
        select coalesce(jsonb_object_agg(lead_type, n), '{}'::jsonb)
          from (select coalesce(lead_type, '—') as lead_type, count(*) as n
                  from leads where not public.lead_is_demo(agency_id, agent_id, property_id) group by 1) t
      ),
      'leads_by_status', (
        select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
          from (select coalesce(status, '—') as status, count(*) as n
                  from leads where not public.lead_is_demo(agency_id, agent_id, property_id) group by 1) t
      ),
      'mortgage_leads',  (select count(*) from mortgage_leads),
      'project_leads',   (select count(*) from project_leads),
      'rss_leads',       (select count(*) from rss_leads where is_lead),
      'rss_leads_sold',  (select count(*) from rss_leads where sold_at is not null),
      'saved_searches',  (select count(*) from saved_searches where status = 'active' and not public.agency_is_demo(agency_id)),
      'saved_alerts_sent', (select coalesce(sum(alerts_sent), 0) from saved_searches where not public.agency_is_demo(agency_id)),
      'reviews',         (select count(*) from reviews where status = 'published' and not public.agency_is_demo(agency_id)),
      'avg_rating',      (select round(avg(rating)::numeric, 2) from reviews
                           where status = 'published' and not public.agency_is_demo(agency_id))
    ),

    -- ================================================== כסף
    -- כל שורה כאן היא סכום של עסקאות שהצליחו בלבד, וכל טבלה נמדדת לפי
    -- **ערך הסטטוס שלה עצמה**: ‏`success` בטעינות ובמנויים, ‏`charged`
    -- בחיובי הסרטונים והפרויקטים, ‏`paid` בטעינות של יזמים, ו-
    -- ‏`active`/`expired` בקידומים (שם 'expired' פירושו חודש שהסתיים,
    -- כלומר כסף שכן נגבה). ערך אחיד אחד לכל הטבלאות היה מחזיר אפס
    -- בשקט בחצי מהשורות — וזו בדיוק הצורה של מספר ניהולי שגוי.
    --
    -- ‏test_mode מוחרג: טעינת בדיקה שנספרת כהכנסה היא איך שמספר הופך
    -- לחסר ערך.
    'money', jsonb_build_object(
      'topups',        (select coalesce(sum(amount), 0) from wallet_topups
                         where status = 'success' and not coalesce(test_mode, false)
                           and not public.agent_is_demo(agent_id)),
      'topups_window', (select coalesce(sum(amount), 0) from wallet_topups
                         where status = 'success' and not coalesce(test_mode, false)
                           and not public.agent_is_demo(agent_id)
                           and created_at >= v_from),
      'refunds',       (select coalesce(sum(amount), 0) from wallet_refunds
                         where status = 'completed' and not public.agent_is_demo(agent_id)),
      'lead_charges',  (select coalesce(sum(amount), 0) from lead_charges
                         where status = 'success' and not public.agency_is_demo(agency_id)),
      'rss_purchases', (select coalesce(sum(amount), 0) from rss_lead_purchases
                         where status = 'success' and not public.agency_is_demo(agency_id)),
      'mortgage_purchases', (select coalesce(sum(amount), 0) from mortgage_lead_purchases
                              where status = 'success' and not public.agency_is_demo(agency_id)),
      'search_purchases',   (select coalesce(sum(amount), 0) from saved_search_lead_purchases
                              where status = 'success' and not public.agency_is_demo(agency_id)),
      'promotions',    (select coalesce(sum(amount), 0) from promotion_charges
                         where status in ('active', 'expired') and not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id)),
      'videos',        (select coalesce(sum(amount), 0) from property_video_charges
                         where status = 'charged' and not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id)),
      'subscriptions', (select coalesce(sum(amount), 0) from subscription_orders
                         where status = 'success' and not coalesce(test_mode, false) and not public.agent_is_demo(agent_id)),
      'ads',           (select coalesce(sum(amount), 0) from ad_orders
                         where status = 'success' and not coalesce(test_mode, false)),
      'project_charges', (select coalesce(sum(amount), 0) from project_charges
                           where status = 'charged'),
      'developer_topups', (select coalesce(sum(amount), 0) from developer_topups
                            where status = 'paid' and not coalesce(test_mode, false)),
      'wallet_balance', (select coalesce(sum(credit_balance), 0) from agency_members
                          where active and not public.agency_is_demo(agency_id)),
      'invoices',      (select count(*) from invoices),
      -- טעינות בדיקה — מוצגות בנפרד כדי שיהיה ברור שהן קיימות ולא נספרות
      'test_topups',   (select count(*) from wallet_topups where coalesce(test_mode, false) and not public.agent_is_demo(agent_id))
    ),

    -- ================================================== פרויקטים חדשים
    'projects', jsonb_build_object(
      'total',      (select count(*) from projects),
      'published',  (select count(*) from projects where status = 'active'),
      'new',        (select count(*) from projects where created_at >= v_from),
      'units',      (select coalesce(sum(total_units), 0) from projects
                      where status = 'active'),
      'units_free', (select coalesce(sum(available_units), 0) from projects
                      where status = 'active'),
      'views',      (select count(*) from project_views where viewed_at >= v_from)
    ),

    -- ================================================== קהל ותנועה
    'audience', jsonb_build_object(
      'property_views',   (select count(*) from property_views where not public.property_is_demo(property_id) and viewed_at >= v_from),
      'unique_visitors',  (select count(distinct visitor_session_id)
                             from property_views where not public.property_is_demo(property_id) and viewed_at >= v_from),
      'newsletter',       (select count(*) from newsletter_subscribers
                            where unsubscribed_at is null),
      'newsletter_new',   (select count(*) from newsletter_subscribers
                            where created_at >= v_from and unsubscribed_at is null),
      'open_house_subs',  (select count(*) from open_house_subscribers
                            where unsubscribed_at is null),
      'whatsapp_chats',   (select count(*) from whatsapp_conversations),
      'whatsapp_public',  (select count(*) from whatsapp_public_conversations),
      'whatsapp_in',      (select count(*) from whatsapp_messages
                            where direction = 'in' and created_at >= v_from),
      'pwa_installs',     (select count(*) from pwa_install_events
                            where event = 'installed'),
      'notifications',    (select count(*) from notifications where created_at >= v_from),
      'notifications_unread', (select count(*) from notifications where not read)
    ),

    -- ================================================== תוכן ומאגרים
    'content', jsonb_build_object(
      'articles',      (select count(*) from articles),
      'news_items',    (select count(*) from news_items where status = 'published'),
      'news_new',      (select count(*) from news_items where created_at >= v_from),
      'neighborhoods', (select count(*) from neighborhoods),
      'streets',       (select count(*) from street_registry),
      'market_deals',  (select count(*) from market_deals),
      'planning_info', (select count(*) from property_planning_info)
    )
  ) into v_out;

  return v_out;
end;
$$;


-- הדוח החודשי: 'בתשלום' לפי paid_tier, ו-paying / on_promo בסיכום
create or replace function public.platform_admin_monthly_report(p_months integer default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_months  integer := least(greatest(coalesce(p_months, 6), 2), 24);
  v_first   date    := (date_trunc('month', now())::date - ((v_months - 1) || ' months')::interval)::date;
  v_result  jsonb;
begin
  -- הבדיקה קודמת לכל שאילתה. ‏42501 = insufficient_privilege, כדי שהדפדפן
  -- יוכל להבחין בין "אין לך הרשאה" לבין תקלה אמיתית.
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  with months as (
    select gs::date as m
      from generate_series(v_first, date_trunc('month', now())::date, interval '1 month') gs
  ),
  -- ---- הצטרפויות ----
  new_agencies as (
    select date_trunc('month', created_at)::date m, count(*) n
      from agencies where not is_demo and created_at >= v_first group by 1
  ),
  new_agents as (
    select date_trunc('month', created_at)::date m,
           count(*) n,
           count(*) filter (where role = 'manager') managers,
           -- "בתשלום" לפי המילון: הטבת ההשקה אינה תשלום
           count(*) filter (where public.metric_member_paying(paid_tier, paid_tier_until)) paid
      from agency_members where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  -- ---- לידים לפי סוג ----
  site_leads as (
    select date_trunc('month', created_at)::date m,
           count(*) filter (where lead_type = 'property_inquiry')     property_inquiry,
           count(*) filter (where lead_type = 'owner_inbound')        owner_inbound,
           count(*) filter (where lead_type = 'agent_direct_inquiry') agent_direct_inquiry,
           count(*) filter (where lead_type = 'visualization')        visualization
      from leads l where not public.lead_is_demo(l.agency_id, l.agent_id, l.property_id) and l.created_at >= v_first group by 1
  ),
  mortgage_new as (
    select date_trunc('month', created_at)::date m, count(*) n
      from mortgage_leads where created_at >= v_first group by 1
  ),
  rss_new as (
    select date_trunc('month', created_at)::date m, count(*) n
      from rss_leads where is_lead and created_at >= v_first group by 1
  ),
  buyer_new as (
    select date_trunc('month', created_at)::date m, count(*) n
      from saved_searches where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  -- ---- הכנסות לפי מקור ----
  rev_site as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from lead_charges where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_rss as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from rss_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_mortgage as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from mortgage_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_buyer as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from saved_search_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_promo as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from promotion_charges where status in ('active', 'expired') and not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id) and created_at >= v_first group by 1
  ),
  topups as (
    select date_trunc('month', created_at)::date m, coalesce(sum(amount), 0) v
      from wallet_topups where status = 'success' and not public.agent_is_demo(agent_id) and created_at >= v_first group by 1
  ),
  -- ---- פעילות נלווית ----
  new_props as (
    select date_trunc('month', created_at)::date m, count(*) n
      from properties where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  deals as (
    select date_trunc('month', sold_at)::date m, count(*) n, coalesce(sum(sale_price), 0) v
      from market_deals where sold_at >= v_first group by 1
  ),
  new_reviews as (
    select date_trunc('month', created_at)::date m, count(*) n
      from reviews where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  new_subs as (
    select date_trunc('month', created_at)::date m, count(*) n
      from newsletter_subscribers where created_at >= v_first group by 1
  ),
  monthly as (
    select
      to_char(mo.m, 'YYYY-MM')                     as month,
      coalesce(ag.n, 0)                            as agencies_new,
      coalesce(am.n, 0)                            as agents_new,
      coalesce(am.managers, 0)                     as managers_new,
      coalesce(am.paid, 0)                         as paid_agents_new,
      jsonb_build_object(
        'property_inquiry',     coalesce(sl.property_inquiry, 0),
        'owner_inbound',        coalesce(sl.owner_inbound, 0),
        'agent_direct_inquiry', coalesce(sl.agent_direct_inquiry, 0),
        'visualization',        coalesce(sl.visualization, 0),
        'mortgage',             coalesce(ml.n, 0),
        'rss',                  coalesce(rn.n, 0),
        'saved_search',         coalesce(bn.n, 0)
      )                                            as leads,
      coalesce(sl.property_inquiry, 0) + coalesce(sl.owner_inbound, 0)
        + coalesce(sl.agent_direct_inquiry, 0) + coalesce(sl.visualization, 0)
        + coalesce(ml.n, 0) + coalesce(rn.n, 0) + coalesce(bn.n, 0)
                                                   as leads_total,
      jsonb_build_object(
        'site_leads',   jsonb_build_object('amount', coalesce(rs.v, 0), 'count', coalesce(rs.n, 0)),
        'rss_leads',    jsonb_build_object('amount', coalesce(rr.v, 0), 'count', coalesce(rr.n, 0)),
        'mortgage',     jsonb_build_object('amount', coalesce(rm.v, 0), 'count', coalesce(rm.n, 0)),
        'saved_search', jsonb_build_object('amount', coalesce(rb.v, 0), 'count', coalesce(rb.n, 0)),
        'promotions',   jsonb_build_object('amount', coalesce(rp.v, 0), 'count', coalesce(rp.n, 0))
      )                                            as revenue,
      coalesce(rs.v, 0) + coalesce(rr.v, 0) + coalesce(rm.v, 0)
        + coalesce(rb.v, 0) + coalesce(rp.v, 0)    as revenue_total,
      coalesce(tu.v, 0)                            as topups,
      coalesce(np.n, 0)                            as properties_new,
      coalesce(dl.n, 0)                            as deals_closed,
      coalesce(dl.v, 0)                            as deals_volume,
      coalesce(nr.n, 0)                            as reviews_new,
      coalesce(ns.n, 0)                            as newsletter_new
    from months mo
    left join new_agencies ag on ag.m = mo.m
    left join new_agents   am on am.m = mo.m
    left join site_leads   sl on sl.m = mo.m
    left join mortgage_new ml on ml.m = mo.m
    left join rss_new      rn on rn.m = mo.m
    left join buyer_new    bn on bn.m = mo.m
    left join rev_site     rs on rs.m = mo.m
    left join rev_rss      rr on rr.m = mo.m
    left join rev_mortgage rm on rm.m = mo.m
    left join rev_buyer    rb on rb.m = mo.m
    left join rev_promo    rp on rp.m = mo.m
    left join topups       tu on tu.m = mo.m
    left join new_props    np on np.m = mo.m
    left join deals        dl on dl.m = mo.m
    left join new_reviews  nr on nr.m = mo.m
    left join new_subs     ns on ns.m = mo.m
    order by mo.m
  ),
  -- ---- פירוט לפי משרד בתוך החלון ----
  -- ‏agencies קריא לכולם ממילא (policy "public read agencies"), ולכן שם
  -- המשרד כאן אינו חשיפה חדשה. מה שחדש הוא הסכום לצידו.
  agency_rev as (
    select agency_id, sum(v) v, sum(n) n from (
      select agency_id, coalesce(sum(amount), 0) v, count(*) n
        from lead_charges where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
      union all
      select agency_id, coalesce(sum(amount), 0), count(*)
        from rss_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
      union all
      select agency_id, coalesce(sum(amount), 0), count(*)
        from mortgage_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
      union all
      select agency_id, coalesce(sum(amount), 0), count(*)
        from saved_search_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
    ) u where agency_id is not null group by 1
  ),
  agency_rows as (
    select a.id, a.name, a.created_at,
           (select count(*) from agency_members m where m.agency_id = a.id
              and public.metric_member_active(m.active, m.released_at, m.agency_id)) members,
           -- "בתשלום" = paid_tier בתוקף. עד מילון המדדים tier <> 'free', כלומר גם
           -- הטבת ההשקה נספרה כתשלום
           (select count(*) from agency_members m where m.agency_id = a.id
              and public.metric_member_active(m.active, m.released_at, m.agency_id)
              and public.metric_member_paying(m.paid_tier, m.paid_tier_until)) paid_members,
           (select count(*) from properties p where p.agency_id = a.id and p.status = 'active') active_properties,
           coalesce(ar.v, 0) revenue,
           coalesce(ar.n, 0) purchases
      from agencies a
      left join agency_rev ar on ar.agency_id = a.id
     where not a.is_demo
  )
  select jsonb_build_object(
    'generated_at', now(),
    'months_back',  v_months,
    'from_month',   to_char(v_first, 'YYYY-MM'),

    -- ‏order by בתוך ה-jsonb_agg ולא ב-CTE: סדר של CTE אינו מובטח לאגרגציה
    -- שמעליו, ו-'YYYY-MM' לקסיקוגרפי הוא ממילא הסדר הכרונולוגי
    'months', (select coalesce(jsonb_agg(to_jsonb(m) order by m.month), '[]'::jsonb) from monthly m),

    -- תמונת "עכשיו", לא חודשית: כמה יש בסך הכל ברגע זה
    'totals', jsonb_build_object(
      'agencies',            (select count(*) from agencies where not is_demo),
      'agents',              (select count(*) from agency_members where not public.agency_is_demo(agency_id)),
      'agents_active',       (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)),
      'managers',            (select count(*) from agency_members where active and role = 'manager' and not public.agency_is_demo(agency_id)),
      'mortgage_advisors',   (select count(*) from agency_members where active and is_mortgage_advisor and not public.agency_is_demo(agency_id)),
      'tier_free',           (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id) and tier = 'free'),
      'tier_mid',            (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id) and tier = 'mid'),
      'paying',              (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)
                                and public.metric_member_paying(paid_tier, paid_tier_until)),
      'on_promo',            (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)
                                and public.metric_member_on_promo(promo_tier, promo_ends_at, promo_ended_at)),
      'tier_premium',        (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id) and tier = 'premium'),
      'pending_invitations', (select count(*) from agency_invitations where status = 'pending' and not public.agency_is_demo(agency_id)),
      'properties_active',   (select count(*) from properties where status = 'active' and not public.agency_is_demo(agency_id)),
      'properties_total',    (select count(*) from properties where not public.agency_is_demo(agency_id)),
      'properties_promoted', (select count(*) from properties where is_promoted and coalesce(promoted_until, now()) >= now() and not public.agency_is_demo(agency_id)),
      'wallet_balance',      (select coalesce(sum(credit_balance), 0) from agency_members where active and not public.agency_is_demo(agency_id)),
      'newsletter',          (select count(*) from newsletter_subscribers where unsubscribed_at is null),
      'saved_searches',      (select count(*) from saved_searches where status = 'active' and not public.agency_is_demo(agency_id))
    ),

    -- התור הפתוח: מה יושב עכשיו בלי שאיש נגע בו, וכמה ימים הישן ביותר
    'untreated', jsonb_build_object(
      'site_leads',      (select count(*) from leads where status = 'masked' and not public.lead_is_demo(agency_id, agent_id, property_id)),
      'site_unassigned', (select count(*) from leads where agent_id is null and not public.lead_is_demo(agency_id, agent_id, property_id)),
      'rss_leads',       (select count(*) from rss_leads where is_lead and status = 'new'),
      'mortgage_leads',  (select count(*) from mortgage_leads where status = 'new'),
      'saved_searches',  (select count(*) from saved_searches where lead_status = 'new' and not public.agency_is_demo(agency_id)),
      'unrouted',        (select count(*) from lead_routing_log where routing = 'unrouted' and resolved_at is null),
      'reviews_pending', (select count(*) from reviews where status = 'pending'),
      'oldest_days',     (select coalesce(max(extract(day from now() - created_at))::int, 0)
                            from leads where status = 'masked' and not public.lead_is_demo(agency_id, agent_id, property_id))
    ),

    'agencies', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.revenue desc, r.members desc), '[]'::jsonb)
        from agency_rows r
    )
  ) into v_result;

  return v_result;
end;
$$;


-- מנויים: בלי משרדי הדגמה, ו-paying לצד המסלולים
create or replace function public.subscription_overview()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.current_is_platform_admin() then jsonb_build_object(
    'free',            count(*) filter (where tier = 'free'),
    'mid',             count(*) filter (where tier = 'mid'),
    'premium',         count(*) filter (where tier = 'premium'),
    'promo_active',    count(*) filter (where public.metric_member_on_promo(promo_tier, promo_ends_at, promo_ended_at)),
    'promo_ending_30', count(*) filter (where public.metric_member_on_promo(promo_tier, promo_ends_at, promo_ended_at)
                                          and promo_ends_at <= now() + interval '30 days'),
    'pending',         count(*) filter (where pending_tier_change is not null),
    'paying',          count(*) filter (where public.metric_member_paying(paid_tier, paid_tier_until))
  ) else '{}'::jsonb end
    from public.agency_members
   where public.metric_member_active(active, released_at, agency_id);
$$;


-- משפך הגיוס
create or replace function public.admin_growth()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  with office as materialized (
    select a.id, a.name, a.slug, a.created_at,
           public.agency_is_live(a.id) as licensed,
           exists (select 1 from public.properties p where p.agency_id = a.id) as has_property,
           -- מנוי בתשלום = paid_tier בתוקף; הטבת ההשקה אינה תשלום (כמו במרכז הפיקוד)
           exists (select 1 from public.agency_members m
                    where m.agency_id = a.id
                      and public.metric_member_active(m.active, m.released_at, m.agency_id)
                      and public.metric_member_paying(m.paid_tier, m.paid_tier_until)) as paying
      from public.agencies a
     where not a.is_demo
  ),
  funnel as (
    select w.win,
           count(*)                                  as signed,
           count(*) filter (where o.licensed)        as licensed,
           count(*) filter (where o.licensed and o.has_property) as first_property,
           count(*) filter (where o.licensed and o.has_property and o.paying) as paying
      from (values ('all', null::interval), ('30d', interval '30 days')) w(win, span)
      join office o on w.span is null or o.created_at > now() - w.span
     group by w.win
  ),
  camp_stats as (
    select i.campaign_id,
           sum(i.spend) as spend, sum(i.leads) as leads,
           sum(coalesce(i.link_clicks, i.clicks)) as clicks
      from public.ads_insights_daily i
     where i.level = 'campaign' and i.day > current_date - 30
     group by i.campaign_id
  )
  select jsonb_build_object(
    'markets', coalesce((select jsonb_agg(jsonb_build_object(
                 'slug', s.market_slug,
                 'agencies', coalesce((s.data->'totals'->>'agencies')::int, 0),
                 'agents', coalesce((s.data->'totals'->>'agents')::int, 0),
                 'props_active', coalesce((s.data->'totals'->>'props_active')::int, 0),
                 'props_new_30d', coalesce((s.data->'totals'->>'props_new_30d')::int, 0),
                 'leads_30d', coalesce((s.data->'totals'->>'leads_30d')::int, 0),
                 'computed_at', s.computed_at,
                 'nudged_at', (select max(n.created_at) from public.admin_market_nudges n
                                where n.market_slug = s.market_slug)))
               from public.market_snapshots s where s.data is not null), '[]'::jsonb),
    'funnel', coalesce((select jsonb_object_agg(f.win, jsonb_build_object(
                 'signed', f.signed, 'licensed', f.licensed,
                 'first_property', f.first_property, 'paying', f.paying))
               from funnel f), '{}'::jsonb),
    -- המשרדים שנתקעו ברישיון: השלב שבו הדף לא מוצג באתר (docs/broker-registry.md)
    'stuck_license', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', o.id, 'name', o.name, 'slug', o.slug, 'created_at', o.created_at)
                 order by o.created_at desc)
               from (select * from office where not licensed order by created_at desc limit 10) o), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', c.id, 'name', c.name, 'status', c.status, 'format', c.format,
                 'daily_budget', c.daily_budget, 'created_at', c.created_at,
                 'spend_30d', coalesce(cs.spend, 0), 'leads_30d', coalesce(cs.leads, 0),
                 'clicks_30d', coalesce(cs.clicks, 0)) order by c.created_at desc)
               from public.ads_campaigns c
               left join camp_stats cs on cs.campaign_id = c.meta_campaign_id), '[]'::jsonb)
  ) into v_out;

  return v_out;
end $$;

-- הרשימה שנפתחת מכל מספר במסך המנויים: אותו סינון בדיוק כמו subscription_overview
-- (כך נכתב ב-20261121090000), ולכן גם היא עוברת למילון, ויש לה גם 'paying'
create or replace function public.subscription_members(p_bucket text)
returns table (
  member         uuid,
  member_name    text,
  member_email   text,
  member_slug    text,
  agency_name    text,
  now_tier       text,
  source_now     text,
  wanted_tier    text,
  asked_on       date,
  promo_ends     timestamptz,
  wallet_balance numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select m.id,
         m.display_name,
         m.email,
         coalesce(nullif(m.slug, ''), m.id::text),
         a.name,
         m.tier,
         m.tier_source,
         m.pending_tier_change,
         m.pending_tier_change_at,
         m.promo_ends_at,
         m.credit_balance
    from public.agency_members m
    left join public.agencies a on a.id = m.agency_id
   where public.current_is_platform_admin()
     and public.metric_member_active(m.active, m.released_at, m.agency_id)
     and case p_bucket
           when 'free'    then m.tier = 'free'
           when 'mid'     then m.tier = 'mid'
           when 'premium' then m.tier = 'premium'
           when 'paying'  then public.metric_member_paying(m.paid_tier, m.paid_tier_until)
           when 'promo_active' then
             public.metric_member_on_promo(m.promo_tier, m.promo_ends_at, m.promo_ended_at)
           when 'promo_ending_30' then
             public.metric_member_on_promo(m.promo_tier, m.promo_ends_at, m.promo_ended_at)
             and m.promo_ends_at <= now() + interval '30 days'
           when 'pending' then m.pending_tier_change is not null
           -- קטגוריה שאינה מוכרת מחזירה ריק ולא שגיאה: הקורא היחיד הוא
           -- כפתור במסך, ושם טעות כתיב לא צריכה להפיל את הקטגוריה כולה.
           else false
         end
   -- הסדר הוא סדר השימוש: בקטגוריות ההטבה השאלה היא מי ראשון/ה בתור לגמור,
   -- בתור הבקשות מי ממתין/ה הכי הרבה זמן, ובשאר פשוט לפי שם.
   order by case when p_bucket in ('promo_active', 'promo_ending_30')
                 then m.promo_ends_at end asc nulls last,
            case when p_bucket = 'pending'
                 then m.pending_tier_change_at end asc nulls last,
            m.display_name;
$$;

