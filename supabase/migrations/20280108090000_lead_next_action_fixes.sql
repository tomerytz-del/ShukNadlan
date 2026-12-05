-- הלידים שלי, שלב 2 - תיקונים אחרי סקירת קוד (docs/lead-card.md, "מתי לחזור").
-- ‏20280105090000 כבר רץ, ולכן התיקונים כאן ולא שם. כל הפונקציות create or replace,
-- באותה חתימה ובאותן הרשאות.
--
-- 1. ‏lead_close_callbacks סוגרת רק משימות "שיחה" (kind = 'call'), שאותן lead_set_next יוצרת.
--    "משימה" שמקושרת לליד ("לשלוח הסכם בלעדיות") אינה "לחזור", ו"לא ענה" או "דיברנו" לא
--    מבטלים או מסמנים אותה כבוצעה.
-- 2. ‏lead_work_sync_next_action אינה מעתיקה מועד מהיומן כשהיומן כבוי לסוכן/ת (Pay&GO,
--    או אחרי ירידה ממסלול): שם lead_set_next כותבת את המועד ישירות, ומשימה ישנה ביומן
--    שמתעדכנת (Google, וואטסאפ) הייתה דורסת אותו. בשלב סופי היא עדיין מאפסת.
-- 3. ‏lead_set_next דוחה ליד בשלב סופי (final_stage): ביומן הייתה נוצרת משימה עם תזכורות,
--    והמועד היה מתאפס מיד - "נוסף ליומן" על ליד סגור שלא מופיע ב"מתוזמנים".
-- 4. ‏lead_work_final_stage: ב"לא רלוונטי" (וארכוב) מתבטלות גם "משימות" פתוחות שמקושרות לליד,
--    כי אחרי סעיף 1 הן כבר לא נסגרות עם השיחות, והתזכורות שלהן היו ממשיכות על ליד שירד.
--    ב"נסגר בהצלחה" הן נשארות: "לשלוח הסכם" אחרי עסקה הוא עבודה אמיתית. פגישה, סיור וחתימה
--    נשארים בשניהם, כמו בכלל הארכיון.

create or replace function public.lead_close_callbacks(p_lead_id uuid, p_agent_id uuid, p_status text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.agent_agenda_items
     set status = p_status
   where agent_id = p_agent_id and lead_id = p_lead_id
     and auto_kind is null and kind = 'call' and status = 'open'
     and p_status in ('done', 'canceled');
$$;

revoke all on function public.lead_close_callbacks(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.lead_work_sync_next_action(p_lead_id uuid, p_agent_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next timestamptz;
begin
  if p_lead_id is null or p_agent_id is null then
    return;
  end if;

  -- בלי יומן המועד נכתב ישירות (lead_set_next) ואינו נגזר מהיומן; רק שלב סופי מאפס
  if not coalesce(public.agent_agenda_enabled(p_agent_id), false) then
    update public.lead_work w
       set next_action_at = null
     where w.lead_id = p_lead_id and w.agent_id = p_agent_id
       and w.stage in ('won', 'not_relevant') and w.next_action_at is not null;
    return;
  end if;

  select min(a.due_at) into v_next
    from public.agent_agenda_items a
   where a.lead_id = p_lead_id
     and a.agent_id = p_agent_id
     and a.status = 'open'
     and a.auto_kind is null
     and a.due_at is not null;

  -- ליד בשלב סופי (נסגר, לא רלוונטי, ארכיון) - בלי מועד, גם אם נשארה פגישה ביומן
  update public.lead_work w
     set next_action_at = case when w.stage in ('won', 'not_relevant') then null else v_next end
   where w.lead_id = p_lead_id and w.agent_id = p_agent_id
     and w.next_action_at is distinct from (case when w.stage in ('won', 'not_relevant') then null else v_next end);
  if found or v_next is null then
    return;
  end if;
  -- אין עדיין שורה: רק לליד קיים (יש FK) שאינו בארכיון של הסוכן/ת
  insert into public.lead_work (lead_id, agent_id, next_action_at)
  select p_lead_id, p_agent_id, v_next
   where exists (select 1 from public.leads l where l.id = p_lead_id)
     and not exists (select 1 from public.lead_archives x
                      where x.lead_id = p_lead_id and x.agent_id = p_agent_id)
  on conflict (lead_id, agent_id) do nothing;
end;
$$;

revoke all on function public.lead_work_sync_next_action(uuid, uuid) from public, anon, authenticated;

create or replace function public.lead_set_next(p_lead_id uuid, p_at timestamptz, p_title text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent uuid := public.current_agent_id();
  v_mode text;
begin
  if v_agent is null then
    raise exception 'not_agent' using errcode = '42501';
  end if;
  if p_at is null or p_at < now() - interval '5 minutes' or p_at > now() + interval '366 days' then
    raise exception 'bad_time' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leads l where l.id = p_lead_id) then
    raise exception 'lead_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.lead_work w
              where w.lead_id = p_lead_id and w.agent_id = v_agent
                and w.stage in ('won', 'not_relevant')) then
    raise exception 'final_stage' using errcode = '22023';
  end if;

  if public.agent_agenda_enabled(v_agent) then
    perform public.lead_close_callbacks(p_lead_id, v_agent, 'canceled');
    insert into public.agent_agenda_items (agent_id, lead_id, kind, source, priority, title, due_at)
    values (v_agent, p_lead_id, 'call', 'crm', 'normal',
            coalesce(nullif(left(btrim(coalesce(p_title, '')), 200), ''), 'לחזור לליד'), p_at);
    v_mode := 'agenda';
  else
    insert into public.lead_work as w (lead_id, agent_id, next_action_at)
    values (p_lead_id, v_agent, p_at)
    on conflict (lead_id, agent_id) do update set next_action_at = excluded.next_action_at, updated_at = now();
    v_mode := 'lead';
  end if;

  return (select to_jsonb(w) || jsonb_build_object('mode', v_mode)
            from public.lead_work w where w.lead_id = p_lead_id and w.agent_id = v_agent);
end;
$$;

revoke all on function public.lead_set_next(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.lead_set_next(uuid, timestamptz, text) to authenticated;

create or replace function public.lead_work_final_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage in ('won', 'not_relevant')
     and (tg_op = 'INSERT' or old.stage is distinct from new.stage) then
    perform public.lead_close_callbacks(new.lead_id, new.agent_id, 'canceled');
    if new.stage = 'not_relevant' then
      update public.agent_agenda_items
         set status = 'canceled'
       where agent_id = new.agent_id and lead_id = new.lead_id
         and auto_kind is null and kind = 'task' and status = 'open';
    end if;
    perform public.lead_work_sync_next_action(new.lead_id, new.agent_id);
  end if;
  return null;
end;
$$;

revoke all on function public.lead_work_final_stage() from public, anon, authenticated;
