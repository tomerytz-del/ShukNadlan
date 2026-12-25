-- הבדיקה היומית של התבניות סופרת גם תזכורות לסוכנים שלא יצאו בוואטסאפ כי אין תבנית.
--
-- עד 24.12.2026 הן יצאו כטקסט חופשי ונרשמו כ-sent, ו-Meta דחתה אותן אחר כך (131047).
-- מעכשיו agent-reminders רושמת ב-last_error את שם הסוד, והגוף כאן הוא של 20280609090000
-- כמו שהוא ועוד הענף של agent_reminder_log. docs/agent-reminders.md.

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
  select m.id, 'system', n.title, array_to_string(n.lines, E'\n'), '/crm?goto=dashPanelOps', false
    from public.agency_members m
    cross join (values ('תבניות וואטסאפ שדורשות טיפול', v_new),
                       ('תבניות וואטסאפ שחזרו לעבוד', v_fixed)) as n(title, lines)
   where m.is_platform_admin and m.active and cardinality(n.lines) > 0;

  return jsonb_build_object('new', to_jsonb(v_new), 'fixed', to_jsonb(v_fixed));
end;
$$;
revoke all on function public.wa_template_check_apply(jsonb) from public, anon, authenticated;
grant execute on function public.wa_template_check_apply(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- "הפסק" בוואטסאפ עוצר גם את התזכורות
--
-- התזכורות יוצאות מעכשיו באותה תבנית כמו ההתראות. עד כאן "הפסק" כיבה רק את
-- ההתראות, ומי שקיבל/ה "ההתראות בוואטסאפ הופסקו" היה/הייתה ממשיך/ה לקבל תזכורות.
-- מי שנשאר/ה בלי ערוץ עובר/ת למייל, כמו ב-131050 ב-agent-reminders.
-- ---------------------------------------------------------------------------
create or replace function public.notification_push_opt_out(p_agent_id uuid)
returns void
language sql
security definer
set search_path to ''
as $$
  insert into public.agent_notification_preferences
    (agent_id, whatsapp_types, whatsapp_off_types, updated_at)
  values (p_agent_id, '{}'::text[], public.notification_known_types(), now())
  on conflict (agent_id) do update
     set whatsapp_types     = '{}'::text[],
         whatsapp_off_types = public.notification_known_types(),
         updated_at         = now();

  insert into public.agent_reminder_preferences as p (agent_id, channels, updated_at)
  values (p_agent_id, array['email']::text[], now())
  on conflict (agent_id) do update
     set channels   = case when p.channels = array['whatsapp']::text[] then array['email']::text[]
                           else array_remove(p.channels, 'whatsapp') end,
         updated_at = now()
   where 'whatsapp' = any (p.channels);
$$;
revoke all on function public.notification_push_opt_out(uuid) from public, anon, authenticated;
grant execute on function public.notification_push_opt_out(uuid) to service_role;
