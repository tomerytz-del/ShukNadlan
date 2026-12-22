-- בריאות המערכת ממקור אחד: הסוכן התפעולי (ניהול הפלטפורמה 2.0, docs/admin-redesign/v2-plan.md).
--
-- מרכז הפיקוד חישב בעצמו כשלונות cron, טריות נתוני השווקים ומבזק אחרון, בספים
-- משלו, ומסך "בריאות המערכת" הציג את אותם דברים מהסוכן (ops_findings) בספים
-- אחרים - שני מסכים עם שתי תשובות. ומרכז הפיקוד לא בדק אם הסוכן עצמו רץ, ולכן
-- היה יכול להציג "הכל תקין" כשהסורק מת. מעכשיו:
--   1. ‏_ops_last_scan() - הסריקה האחרונה, פעם אחת, לשתי הפונקציות.
--   2. ‏platform_ops_report - ה-scan ממנה (התוצאה זהה), ו-search_path ריק כמו
--      שתי האחרות (השמות בגוף מלאים).
--   3. ‏admin_command_center - health = ממצאים, שלושת הדחופים והסריקה האחרונה.
--      בלי cron_failed_24h, markets_oldest_hours, markets_errors ו-news_last_at.
--      האתר עולה לפני המיגרציה ומסתדר גם עם הצורה הישנה (crm-command-center.js),
--      והמנטור קורא את הצורה החדשה (_shared/coach/payload.ts).

create or replace function public._ops_last_scan()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- null = הסוכן לא רץ אף פעם. "בדיקה שנפלה" אינה "אין ממצאים" - ולכן ברשימה
  select jsonb_build_object(
           'id',          s.id,
           'at',          s.finished_at,
           'ok',          s.ok,
           'age_minutes', round(extract(epoch from (now() - s.finished_at)) / 60),
           'probes',      s.probes,
           'failed_probes', (
             select coalesce(jsonb_agg(p->>'name'), '[]'::jsonb)
               from jsonb_array_elements(s.probes) p
              where (p->>'ok')::boolean is not true
           ))
    from public.ops_scans s
   where s.finished_at is not null
   order by s.finished_at desc
   limit 1;
$$;

comment on function public._ops_last_scan() is
  'הסריקה האחרונה של הסוכן התפעולי (ops_scans), למסך בריאות המערכת ולמרכז הפיקוד. null = לא רץ אף פעם. פנימית. docs/ops-agent.md';
revoke all on function public._ops_last_scan() from public, anon, authenticated;

create or replace function public.platform_ops_report(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_from timestamptz;
  v_out  jsonb;
begin
  if not public.current_is_platform_admin() then
    raise exception 'הדוח פתוח למנהל/ת פלטפורמה בלבד' using errcode = '42501';
  end if;

  v_days := greatest(1, least(365, coalesce(p_days, 30)));
  v_from := now() - make_interval(days => v_days);

  select jsonb_build_object(
    'generated_at', now(),
    'window_days',  v_days,

    -- ‏1. הסריקה האחרונה. הדשבורד פותח בזה בכוונה: סוכן שהפסיק לרוץ
    --    נראה בדיוק כמו מערכת בריאה, וזו הטעות שהכי קל ליפול בה.
    'scan', public._ops_last_scan(),

    -- ‏2. הספירות. ממצא מושתק אינו נספר — זו כל הנקודה בהשתקה.
    'counts', (
      select jsonb_build_object(
               'critical', count(*) filter (where severity = 'critical'),
               'high',     count(*) filter (where severity = 'high'),
               'medium',   count(*) filter (where severity = 'medium'),
               'low',      count(*) filter (where severity = 'low'),
               'info',     count(*) filter (where severity = 'info'),
               'open',     count(*),
               'new',      count(*) filter (where first_seen > now() - interval '48 hours'),
               'muted',    (select count(*) from public.ops_findings
                             where resolved_at is null
                               and muted_until is not null
                               and muted_until > now()))
        from public.ops_findings
       where resolved_at is null
         and (muted_until is null or muted_until <= now())
    ),

    -- ‏3. לפי תחום — זה מה שמצייר את ארבע הרצועות בראש הפאנל
    'areas', (
      select coalesce(jsonb_agg(x order by x.rank), '[]'::jsonb)
        from (
          select area,
                 count(*)                                          as open,
                 count(*) filter (where severity in ('critical','high')) as urgent,
                 min(case severity when 'critical' then 1 when 'high' then 2
                                   when 'medium'   then 3 when 'low'  then 4
                                   else 5 end)                     as rank
            from public.ops_findings
           where resolved_at is null
             and (muted_until is null or muted_until <= now())
           group by area
        ) x
    ),

    -- ‏4. הממצאים הפתוחים. ‏trend מחושב כאן ולא בדפדפן: הוא נגזר משתי
    --    עמודות שרק המסד רואה, ולוגיקה כזו בדפדפן מתפצלת מהאמת.
    'findings', (
      -- ‏src.f ולא f: לתת-שאילתה ולעמודה שבתוכה אותו שם, ו-`jsonb_agg(f)`
      -- הוא בדיוק סוג הביטוי שיתפרש יום אחד כשורה שלמה במקום כעמודה.
      select coalesce(jsonb_agg(src.f order by src.rank, src.last_seen desc),
                      '[]'::jsonb)
        from (
          select jsonb_build_object(
                   'key',        key,
                   'area',       area,
                   'code',       code,
                   'severity',   severity,
                   'subject',    subject,
                   'title',      title,
                   'detail',     detail,
                   'suggestion', suggestion,
                   'metric',     metric,
                   'metric_unit',metric_unit,
                   'prev_metric',prev_metric,
                   'evidence',   evidence,
                   'first_seen', first_seen,
                   'last_seen',  last_seen,
                   'age_days',   greatest(0, round(extract(epoch from (now() - first_seen)) / 86400)),
                   'is_new',     first_seen > now() - interval '48 hours',
                   'muted',      muted_until is not null and muted_until > now(),
                   'muted_until',muted_until,
                   'trend',      case
                                   when metric is null or prev_metric is null then null
                                   when metric > prev_metric then 'worse'
                                   when metric < prev_metric then 'better'
                                   else 'same'
                                 end
                 ) as f,
                 case severity when 'critical' then 1 when 'high' then 2
                               when 'medium'   then 3 when 'low'  then 4
                               else 5 end as rank,
                 last_seen
            from public.ops_findings
           where resolved_at is null
           order by rank, last_seen desc
           limit 200
        ) src
    ),

    -- ‏5. מה נסגר מאליו. בלי זה הדשבורד מראה רק חובות, ואף פעם לא
    --    תשלומים — ואז הוא מדכא ולא מועיל.
    'resolved', (
      select coalesce(jsonb_agg(src.r order by src.resolved_at desc), '[]'::jsonb)
        from (
          select jsonb_build_object(
                   'key', key, 'area', area, 'severity', severity,
                   'title', title, 'resolved_at', resolved_at,
                   'lasted_days', greatest(0, round(
                     extract(epoch from (resolved_at - first_seen)) / 86400))
                 ) as r, resolved_at
            from public.ops_findings
           where resolved_at is not null
             and resolved_at >= v_from
           order by resolved_at desc
           limit 25
        ) src
    ),

    -- ‏6. מגמה יומית: נפתחו מול נסגרו. שתי עקומות שמצטלבות הן התשובה
    --    לשאלה "האם אנחנו מדביקים את הקצב".
    'history', (
      select coalesce(jsonb_agg(d order by d.day), '[]'::jsonb)
        from (
          select to_char(day, 'YYYY-MM-DD') as day,
                 (select count(*) from public.ops_findings f
                   where date_trunc('day', f.first_seen) = day)   as opened,
                 (select count(*) from public.ops_findings f
                   where date_trunc('day', f.resolved_at) = day)  as resolved
            from generate_series(date_trunc('day', v_from),
                                 date_trunc('day', now()),
                                 interval '1 day') as day
        ) d
    )
  ) into v_out;

  return v_out;
end;
$$;


revoke all on function public.platform_ops_report(integer) from public, anon, authenticated;
grant execute on function public.platform_ops_report(integer) to authenticated;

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
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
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
    -- הבריאות מהסוכן התפעולי בלבד, כמו במסך "בריאות המערכת" (platform_ops_report):
    -- אותם ממצאים ואותה סריקה אחרונה. עד 20280520090000 חושבו כאן גם כשלונות
    -- cron, טריות השווקים והמבזקים בספים משלו - הסוכן בודק את שלושתם
    -- (cron_failing, market_snapshot_stale, engine_silent) בספים מכוילים.
    'health', jsonb_build_object(
      'findings_high',   (select count(*) from public.ops_findings f
                           where f.resolved_at is null and f.severity in ('high', 'critical')
                             and (f.muted_until is null or f.muted_until <= now())),
      'findings_medium', (select count(*) from public.ops_findings f
                           where f.resolved_at is null and f.severity = 'medium'
                             and (f.muted_until is null or f.muted_until <= now())),
      -- שלושת הדחופים, לשורה בתדריך. הכותרת היא טקסט של הסוכן ולא של משתמש/ת
      'top', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'area', t.area)
                                        order by t.rank, t.last_seen desc)
                         from (select f.title, f.area, f.last_seen,
                                      case f.severity when 'critical' then 1 else 2 end as rank
                                 from public.ops_findings f
                                where f.resolved_at is null and f.severity in ('high', 'critical')
                                  and (f.muted_until is null or f.muted_until <= now())
                                order by rank, f.last_seen desc
                                limit 3) t), '[]'::jsonb),
      'scan', public._ops_last_scan()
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


revoke all on function public.admin_command_center() from public, anon, authenticated;
grant execute on function public.admin_command_center() to authenticated;
