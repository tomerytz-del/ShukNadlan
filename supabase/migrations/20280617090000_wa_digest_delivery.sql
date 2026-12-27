-- מעקב מסירה לתקצירי ההתראות בוואטסאפ, והתראת התבניות כהודעה נפרדת.
--
-- 1. התקציר נרשם ביומן כ-sent בלי wa_message_id, ולכן record_whatsapp_status לא מצאה את
--    השורה ודיווחי המסירה של Meta אבדו. החתימה הישנה נמחקת ולא נשארת לצד החדשה: שתיהן
--    היו מתאימות לקריאה בלי המזהה, ו-PostgREST מחזיר על זה שגיאה. קריאה בלי המזהה
--    (הפונקציה שלפני הפריסה) ממשיכה לעבוד בזכות ברירת המחדל.
-- 2. התראת התבניות נכתבה כ-system, שנאסף לתקציר היומי בלי הפירוט. ops_alert יוצא
--    בהודעה משלו, למנהל/ת הפלטפורמה בלבד. שאר הגוף הוא של 20280611090000.
-- 3. מעכשיו דחיית 131049 של תקציר נרשמת, ועוצרת תבניות לסוכן/ת ל-72 שעות כמו כל תבנית
--    אחרת. לכן גם התקציר עצמו מכבד את העצירה ונשאר בפעמון (הגוף הוא של 20271205140000).
-- docs/whatsapp-setup.md.

drop function if exists public.notif_cadence_digest_finish(uuid, text, text, uuid[], text);

create or replace function public.notif_cadence_digest_finish(
  p_agent uuid,
  p_slot text,
  p_outcome text,
  p_ids uuid[],
  p_mode text,
  p_wa_message_id text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ordinal int;
  v_mode text := p_mode;
begin
  if p_outcome not in ('sent', 'bell') then
    return;
  end if;
  select count(*)::int into v_ordinal
    from public.notif_cadence_digest d
   where d.agent_id = p_agent
     and d.slot_key like to_char(now() at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') || '%'
     and split_part(d.slot_key, ':', 2) = split_part(p_slot, ':', 2)
     and d.outcome in ('pending', 'sent', 'bell');
  -- הסיכום השלישי ביום אינו נרשם כתבנית.
  if coalesce(v_ordinal, 1) >= 3 or split_part(p_slot, ':', 2) = 'system_mentor' then
    v_mode := 'text';
  end if;
  update public.notif_cadence_digest d
     set outcome = p_outcome
   where d.agent_id = p_agent
     and d.slot_key = p_slot;
  if p_outcome = 'sent' and coalesce(array_length(p_ids, 1), 0) > 0 then
    insert into public.notification_push_log
      (agent_id, notification_ids, types, channel_mode, whatsapp_status, sent_at, wa_message_id)
    values (
      p_agent,
      p_ids,
      array['lead_digest'],
      case when v_mode = 'template' then 'template' else 'text' end,
      'sent',
      now(),
      nullif(p_wa_message_id, '')
    );
  end if;
end;
$$;
revoke all on function public.notif_cadence_digest_finish(uuid, text, text, uuid[], text, text) from public, anon, authenticated;
grant execute on function public.notif_cadence_digest_finish(uuid, text, text, uuid[], text, text) to service_role;

create or replace function public.wa_template_check_apply(p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  r         record;
  v_old     text;
  v_problem text;
  v_detail  text;
  v_failed  int;
  v_failures jsonb;
  v_new     text[] := '{}';
  v_fixed   text[] := '{}';
begin
  -- שתי הרצות חופפות היו מתריעות פעמיים
  perform pg_advisory_xact_lock(hashtext('wa_template_check_apply'));

  -- הודעות שלא נשלחו כי התבנית לא מוגדרת, לפי שם הסוד. חלק מהשולחים כותבים אותו בשגיאה,
  -- ותיאום ביקור והזמנה לצוות רושמים כישלון בלעדיו. תזכורת לפגישה נוצרת כשהפגישה נקבעת
  -- ונכשלת חודש אחר כך, ולכן sent_at (מועד הניסיון) קודם ל-created_at.
  select jsonb_object_agg(x.env, x.n) into v_failures
    from (select e.env, count(*) as n
            from (select substring(m.error from 'WHATSAPP_[A-Z_]+_TEMPLATE'), coalesce(m.sent_at, m.created_at)
                    from public.agent_agenda_client_messages m
                  union all
                  select substring(w.error from 'WHATSAPP_[A-Z_]+_TEMPLATE'), w.created_at
                    from public.whatsapp_messages w
                  union all
                  -- תזכורת לסוכן/ת שיצאה במייל כי אין תבנית
                  select substring(g.last_error from 'WHATSAPP_[A-Z_]+_TEMPLATE'), g.created_at
                    from public.agent_reminder_log g
                  union all
                  select substring(c.wa_last_error from 'WHATSAPP_[A-Z_]+_TEMPLATE'), c.updated_at
                    from public.client_showcases c
                  union all
                  -- תזכורת (nudged_at) שלא יצאה כבר נספרה ב-whatsapp_messages
                  select 'WHATSAPP_SHOWING_COORD_TEMPLATE', q.created_at
                    from public.showing_coord_requests q
                   where q.status = 'no_channel' and q.nudged_at is null
                  union all
                  select 'WHATSAPP_INVITE_TEMPLATE', i.created_at
                    from public.agency_invitations i
                   where i.wa_status = 'failed' or coalesce(i.wa_error, 'no_mobile') <> 'no_mobile') e(env, at)
           where e.at > now() - interval '30 days' and e.env is not null
           group by 1) x;

  for r in
    select x.key, x.label, x.problem, x.detail
      from jsonb_to_recordset(p_results) as x(key text, label text, problem text, detail text)
  loop
    v_problem := r.problem;
    v_detail := r.detail;
    if r.problem = 'unset' then
      v_failed := coalesce((v_failures ->> r.key)::int, 0);
      if v_failed > 0 then
        v_detail := r.detail || ', ו-' || v_failed || ' הודעות לא נשלחו ב-30 הימים האחרונים';
      else
        v_problem := null;
      end if;
    end if;

    select s.problem into v_old from public.wa_template_status s where s.key = r.key;

    insert into public.wa_template_status as s (key, label, problem, detail)
    values (r.key, r.label, v_problem, v_detail)
    on conflict (key) do update
       set label = excluded.label, problem = excluded.problem, detail = excluded.detail, checked_at = now(),
           since = case when s.problem is distinct from excluded.problem then now() else s.since end;

    if v_problem is not null and v_problem is distinct from v_old then
      v_new := v_new || (r.label || ': ' || v_detail);
    elsif v_old is not null and r.problem is null then
      -- "תוקן" רק כש-Meta אישרה, ולא כשתבנית שלא הוגדרה פשוט הפסיקה להיכשל
      v_fixed := v_fixed || (r.label || ': ' || v_detail);
    end if;
  end loop;

  -- תבנית שירדה מהרשימה בקוד. רק כשהבדיקה הצליחה: בכשל p_results נושא את _check לבדו
  if p_results @> '[{"key": "_check", "problem": null}]' then
    delete from public.wa_template_status s
     where not exists (select 1 from jsonb_array_elements(p_results) e where e ->> 'key' = s.key);
  end if;

  insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
  select m.id, 'ops_alert', n.title, array_to_string(n.lines, E'\n'), '/crm?goto=dashPanelOps', false
    from public.agency_members m
    cross join (values ('תבניות וואטסאפ שדורשות טיפול', v_new),
                       ('תבניות וואטסאפ שחזרו לעבוד', v_fixed)) as n(title, lines)
   where m.is_platform_admin and m.active and cardinality(n.lines) > 0;

  return jsonb_build_object('new', to_jsonb(v_new), 'fixed', to_jsonb(v_fixed));
end;
$$;
revoke all on function public.wa_template_check_apply(jsonb) from public, anon, authenticated;
grant execute on function public.wa_template_check_apply(jsonb) to service_role;

create or replace function public.lead_wa_digest_cap_allows(
  p_agent uuid,
  p_except uuid default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
  v_last timestamptz;
  v_hours numeric;
  v_daily int := 1;
  v_hard int := 2;
  v_gap numeric := 8;
begin
  -- Meta הגבילה תבניות לסוכן/ת הזה/ו: אותה עצירה של notification_push_due_agents.
  -- בלעדיה התקציר היה ממשיך כתבנית, נדחה, ומחדש את העצירה כל יום.
  if coalesce((select value::int from public.pricing_config where key = 'notif_stop_131049'), 0) = 1
     and exists (
       select 1
         from public.notification_push_log l
        where l.agent_id = p_agent
          and l.created_at > now() - make_interval(hours => greatest(1, least(
                coalesce((select value::int from public.pricing_config
                           where key = 'notif_131049_hold_hours'), 72), 24 * 30)))
          and public.notification_log_hit_131049(l.last_error, l.delivery_detail)
     )
  then
    return false;
  end if;

  -- החריץ השמור כבר אושר ב-whatsapp_template_cap_allow. בלי זה השליחה
  -- מסרבת, רושמת template_cap, וה-claim חוזר כל 5 דקות באותו חלון.
  if p_except is not null
     and exists (
       select 1
         from public.notification_push_log l
        where l.id = p_except
          and l.agent_id = p_agent
          and 'template_cap_digest_reserved' = any(coalesce(l.types, '{}'::text[]))
     )
     and public.whatsapp_template_cap_digest_allow_reserved(p_agent, p_except)
  then
    return true;
  end if;

  if to_regprocedure('public.whatsapp_template_cap_usage(uuid,uuid)') is not null then
    execute 'select n, last_at from public.whatsapp_template_cap_usage($1, $2)'
      into v_count, v_last
      using p_agent, p_except;
  else
    select count(*)::int, max(l.created_at)
      into v_count, v_last
      from public.notification_push_log l
     where l.agent_id = p_agent
       and l.id is distinct from p_except
       and l.created_at > now() - interval '2 days'
       and l.channel_mode = 'template'
       and l.whatsapp_status in ('sent', 'pending')
       and (l.created_at at time zone 'Asia/Jerusalem')::date
           = (now() at time zone 'Asia/Jerusalem')::date;
  end if;
  if v_last is not null then
    v_hours := extract(epoch from (now() - v_last)) / 3600.0;
  end if;
  if to_regprocedure('public.whatsapp_template_cap_decide(integer,numeric,boolean,integer,integer,numeric)') is not null then
    return public.whatsapp_template_cap_decide(v_count, v_hours, false, v_daily, v_hard, v_gap);
  end if;
  if coalesce(v_count, 0) < v_daily then
    return true;
  end if;
  if coalesce(v_count, 0) >= v_hard then
    return false;
  end if;
  return v_hours is not null and v_hours >= v_gap;
end;
$$;
revoke all on function public.lead_wa_digest_cap_allows(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lead_wa_digest_cap_allows(uuid, uuid) to service_role;
