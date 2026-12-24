-- הבדיקה היומית של תבניות הוואטסאפ מול Meta (‏wa-template-check).
--
-- תבנית שחסרה נכשלת בשקט: ההזמנות לצוות נכשלו ב-#132001 עד 1.12.2026, והודעות הפגישה
-- ללקוחות (61 עד 24.12.2026) כי שלוש התבניות שלהן לא הוגדרו.
--
-- ‏wa_template_status: המצב האחרון של כל תבנית. התראה נכתבת רק כשהמצב השתנה.
-- "הסוד לא מוגדר" הוא בעיה רק כשהודעות נכשלו בגללו ב-30 הימים האחרונים: חלק מהתבניות
-- הן רשות, והקוד עובד בלעדיהן.
-- docs/whatsapp-setup.md, "הבדיקה היומית של התבניות".

create table if not exists public.wa_template_status (
  key        text primary key,
  label      text not null,
  problem    text,
  detail     text,
  since      timestamptz not null default now(),
  checked_at timestamptz not null default now()
);
comment on table public.wa_template_status is
  'המצב האחרון של כל תבנית וואטסאפ מול Meta. problem ריק = תקין. נכתבת רק ב-wa_template_check_apply.';

alter table public.wa_template_status enable row level security;
revoke all on table public.wa_template_status from public, anon, authenticated;
grant select on table public.wa_template_status to service_role;

-- שורת הבדיקה נולדת כאן: אם הפונקציה לא תצליח לרוץ אפילו פעם אחת, checked_at מתיישן
-- והסוכן התפעולי מדווח אחרי יומיים, במקום טבלה ריקה שנראית תקינה.
insert into public.wa_template_status (key, label, detail)
values ('_check', 'הבדיקה היומית של התבניות', 'עוד לא רצה')
on conflict (key) do nothing;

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

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - יש לתזמן את wa-template-check בדרך אחרת';
    return;
  end if;
  perform cron.unschedule('wa-template-check')
    where exists (select 1 from cron.job where jobname = 'wa-template-check');
  perform cron.schedule('wa-template-check', '37 6 * * *', $cron$
    select net.http_post(
      url := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/wa-template-check',
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $cron$);
end;
$$;
