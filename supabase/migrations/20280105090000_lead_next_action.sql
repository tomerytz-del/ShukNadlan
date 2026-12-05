-- ---------------------------------------------------------------------------
-- ‏lead_work: מתי לחזור לליד, וכמה ניסיונות לא נענו (שלב 2 בסקירת העיצוב של
-- "הלידים שלי", docs/lead-card.md)
--
-- עד כאן "לחזור ביום שלישי" היה טקסט חופשי בהערה: בלי תור, בלי "באיחור",
-- והליד נבלע בלשונית "בטיפול" ביום שבו היה צריך לחזור אליו. ב-5.12.2026 היו
-- 34 לידים ב"נוצר קשר" ו-4 ב"פגישה", ומשימה ידנית אחת בלבד ביומן שמקושרת לליד.
--
-- החלטת תומר (5.12.2026): המועד לכל המסלולים, והתזכורת בתשלום.
--   * ‏next_action_at - העמודה שהתור, "באיחור" והלשונית "מתוזמנים" קוראים ממנה.
--     ב-Pay&GO ‏lead_set_next כותבת אותה ישירות, כי היומן חסום בו
--     (agent_agenda_enabled בטריגר agent_agenda_items_before).
--   * ‏PROFESSIONAL ו-Elite כותבים משימה ביומן עם lead_id, והתזכורת (פעמון,
--     וואטסאפ) מגיעה ממנו. הטריגר למטה מעתיק את המועד מהיומן ל-lead_work, כך
--     שגם הזזה או סיום של המשימה ביומן, בוואטסאפ או ב-Google מגיעים לליד -
--     ומקור האמת למשימות הוא היומן, לא עותק שני שמתיישן.
--   * ‏attempts / last_attempt_at - "לא ענה" ב"תוצאה". אינו זמן תגובה ואינו
--     נוגע ב-first_response_at (הסקיל lead-card, כלל 2).
--
-- המשימה האוטומטית "לחזור לליד חדש" (auto_kind = 'lead_followup') אינה נספרת:
-- היא מכסה את השעה הראשונה של ליד חדש, ולליד חדש יש לשונית ודחיפות משלו.
-- ‏"מתוזמן" הוא מה שהסוכן/ת קבע/ה.
-- ---------------------------------------------------------------------------

alter table public.lead_work add column if not exists next_action_at  timestamptz;
alter table public.lead_work add column if not exists attempts        smallint not null default 0;
alter table public.lead_work add column if not exists last_attempt_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'lead_work_attempts_range') then
    alter table public.lead_work add constraint lead_work_attempts_range check (attempts between 0 and 99);
  end if;
end $$;

comment on column public.lead_work.next_action_at is
  'מתי לחזור לליד (התור, "באיחור" והלשונית "מתוזמנים" ב-CRM). במסלולים עם יומן - מועד המשימה הפתוחה הקרובה ביומן שמקושרת לליד (lead_work_sync_next_action); ב-Pay&GO - lead_set_next. null = לא נקבע, ותמיד null בשלב סופי (won, not_relevant).';
comment on column public.lead_work.attempts is
  'כמה פעמים סומן "לא ענה" ב"תוצאה". דיווח עצמי; אינו זמן התגובה.';

create index if not exists lead_work_next_action_idx
  on public.lead_work (agent_id, next_action_at) where next_action_at is not null;

-- המועד הקרוב מהיומן ל-lead_work של אותו/ה סוכן/ת. update ואז insert ולא
-- insert ... on conflict: טריגר ה-before insert של lead_work_guard_archived נורה
-- על השורה המוצעת לפני בדיקת ההתנגשות, וליד בארכיון היה מפיל את שמירת המשימה.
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

create or replace function public.agenda_lead_next_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- הזוג הישן רק כשהפריט עזב אותו (מחיקה, או ליד/סוכן/ת אחרים); אחרת החישוב
  -- של הזוג החדש מכסה אותו. ‏lead_work_sync_next_action כותבת רק כשהערך השתנה.
  if old.lead_id is not null and old.auto_kind is null
     and (tg_op = 'DELETE' or old.lead_id is distinct from new.lead_id or old.agent_id is distinct from new.agent_id) then
    perform public.lead_work_sync_next_action(old.lead_id, old.agent_id);
  end if;
  if tg_op <> 'DELETE' and new.lead_id is not null and new.auto_kind is null then
    perform public.lead_work_sync_next_action(new.lead_id, new.agent_id);
  end if;
  return null;
end;
$$;

revoke all on function public.agenda_lead_next_action() from public, anon, authenticated;

drop trigger if exists agenda_lead_next_action on public.agent_agenda_items;
create trigger agenda_lead_next_action
  after insert or update of due_at, status, lead_id or delete on public.agent_agenda_items
  for each row execute function public.agenda_lead_next_action();

-- המשימות הידניות שכבר פתוחות ומקושרות לליד (אחת ב-5.12.2026). לפי זוגות,
-- וההרצה השנייה לא משנה דבר (update רק כשהערך שונה).
select public.lead_work_sync_next_action(x.lead_id, x.agent_id)
  from (select distinct a.lead_id, a.agent_id
          from public.agent_agenda_items a
         where a.lead_id is not null and a.auto_kind is null and a.status = 'open') x;

-- ---------------------------------------------------------------------------
-- הכתיבה מהכרטיס: שתי פונקציות ולא כמה קריאות מהדפדפן. כל אחת עושה את מה
-- שהיא צריכה בטרנזקציה אחת, ומחזירה את שורת lead_work אחרי כל הטריגרים -
-- כך שהדפדפן לא בונה מחדש את כללי המסד (איזה מסלול כותב ליומן, מה נחשב
-- "משימה", ספירת הניסיונות) ולא קורא את השורה שוב.
--
-- ההרשאה: שורה של הסוכן/ת המחובר/ת בלבד (current_agent_id()), כמו ה-RLS של
-- lead_work ושל היומן - אותה הרשאה שהייתה לדפדפן בכתיבה הישירה, לא רחבה ממנה.
-- ---------------------------------------------------------------------------

-- סוגי המשימות ש"לחזור" מחליף ו"דיברנו" מסיים. פגישה, סיור וחתימה נשארים.
-- ‏p_status: 'done' כשהשיחה קרתה ("דיברנו", "לקוח/ה", "נסגר"), 'canceled' כשהמשימה
-- הוחלפה במועד חדש או שהליד נסגר בלעדיה - כדי שהיומן לא יספור שיחות שלא היו.
create or replace function public.lead_close_callbacks(p_lead_id uuid, p_agent_id uuid, p_status text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.agent_agenda_items
     set status = p_status
   where agent_id = p_agent_id and lead_id = p_lead_id
     and auto_kind is null and kind in ('call', 'task') and status = 'open'
     and p_status in ('done', 'canceled');
$$;

revoke all on function public.lead_close_callbacks(uuid, uuid, text) from public, anon, authenticated;

-- שלב סופי, מכל פתח (בורר השלב ב"פרטים", "תוצאה", הארכוב ב-lead_archive_finalize):
-- משימות ה"שיחה" של הליד מבוטלות, כדי שלא יישלחו תזכורות על ליד סגור, והמועד
-- מתאפס. טריגר נפרד ולא שינוי ב-lead_archive_finalize, שמוחלפת גם בענפים אחרים.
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
    perform public.lead_work_sync_next_action(new.lead_id, new.agent_id);
  end if;
  return null;
end;
$$;

revoke all on function public.lead_work_final_stage() from public, anon, authenticated;

drop trigger if exists lead_work_final_stage on public.lead_work;
create trigger lead_work_final_stage
  after insert or update of stage on public.lead_work
  for each row execute function public.lead_work_final_stage();

/* "תוצאה" בכרטיס. השלב רק קדימה, ההערה מתווספת עם התאריך (שעון ישראל),
   ‏"לא ענה" מוסיף ניסיון, ו"דיברנו" / "לקוח/ה" / "נסגר" מסיימים את מה שנקבע:
   במסלול עם יומן - את משימות ה"שיחה" של הליד (והטריגר מחשב את המועד מחדש,
   כך שפגישה פתוחה נשארת המועד הבא); ב-Pay&GO - מוחקים את המועד, אלא אם
   הליד בשלב "פגישה" והמועד הוא הפגישה. דיווח עצמי: לא first_response_at. */
create or replace function public.lead_apply_outcome(p_lead_id uuid, p_kind text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent uuid := public.current_agent_id();
  v_order text[] := array['new', 'contacted', 'meeting', 'won'];
  v_target text;
  v_cur public.lead_work%rowtype;
  v_stage text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_agenda boolean;
begin
  if v_agent is null then
    raise exception 'not_agent' using errcode = '42501';
  end if;
  if p_kind not in ('contacted', 'no_answer', 'callback', 'meeting', 'client', 'won') then
    raise exception 'bad_outcome' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leads l where l.id = p_lead_id) then
    raise exception 'lead_not_found' using errcode = 'P0002';
  end if;
  v_target := case p_kind when 'meeting' then 'meeting' when 'won' then 'won'
                          when 'no_answer' then null else 'contacted' end;
  v_agenda := public.agent_agenda_enabled(v_agent);

  select * into v_cur from public.lead_work where lead_id = p_lead_id and agent_id = v_agent for update;
  v_stage := coalesce(v_cur.stage, 'new');
  if v_target is not null
     and coalesce(array_position(v_order, v_target), 0) > coalesce(array_position(v_order, v_stage), 0) then
    v_stage := v_target;
  end if;
  if v_note is not null then
    v_note := to_char(now() at time zone 'Asia/Jerusalem', 'FMDD.FMMM') || ': ' || left(v_note, 500);
    v_note := right(coalesce(v_cur.note || chr(10), '') || v_note, 2000);
  else
    v_note := v_cur.note;
  end if;

  -- "בוצע" לפני כתיבת השלב: "נסגר" מפעיל את lead_work_final_stage, שהיה מבטל את
  -- אותן משימות קודם, והיומן היה סופר את השיחה שקרתה כ"בוטל"
  if p_kind in ('contacted', 'client', 'won') and v_agenda then
    perform public.lead_close_callbacks(p_lead_id, v_agent, 'done');
  end if;

  insert into public.lead_work as w (lead_id, agent_id, stage, note, attempts, last_attempt_at, next_action_at, updated_at)
  values (p_lead_id, v_agent, v_stage, v_note,
          case when p_kind = 'no_answer' then 1 else 0 end,
          case when p_kind = 'no_answer' then now() end,
          null, now())
  on conflict (lead_id, agent_id) do update
     set stage = excluded.stage,
         note = excluded.note,
         attempts = case when p_kind = 'no_answer' then least(w.attempts + 1, 99) else w.attempts end,
         last_attempt_at = case when p_kind = 'no_answer' then now() else w.last_attempt_at end,
         next_action_at = case when p_kind in ('contacted', 'client', 'won') and not v_agenda
                                    and not (w.stage = 'meeting' and p_kind = 'contacted')
                               then null else w.next_action_at end,
         updated_at = now();

  if p_kind in ('contacted', 'client', 'won') and v_agenda then
    -- גם כשלא נסגרה משימה: מועד שנכתב ישירות (לפני שדרוג מסלול) מתיישר ליומן
    perform public.lead_work_sync_next_action(p_lead_id, v_agent);
  end if;

  -- ‏agenda: הדפדפן בוחר לפיו בין טופס היומן לבורר המועד ב"פגישה" - אותו גייט, לא tier
  return (select to_jsonb(w) || jsonb_build_object('was', coalesce(v_cur.stage, 'new'), 'agenda', v_agenda)
            from public.lead_work w where w.lead_id = p_lead_id and w.agent_id = v_agent);
end;
$$;

revoke all on function public.lead_apply_outcome(uuid, text, text) from public, anon, authenticated;
grant execute on function public.lead_apply_outcome(uuid, text, text) to authenticated;

/* "מתי לחזור". במסלול עם יומן (agent_agenda_enabled - אותו גייט של
   agent_agenda_items_before) - המשימות הקודמות של הליד מסתיימות ונוספת משימת
   "שיחה" עם התזכורות שלה, והטריגר מעתיק את המועד; ב-Pay&GO - המועד ישירות, בלי
   תזכורת (החלטת תומר, 5.12.2026). מחזיר את השורה ו-mode: 'agenda' / 'lead'. */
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
