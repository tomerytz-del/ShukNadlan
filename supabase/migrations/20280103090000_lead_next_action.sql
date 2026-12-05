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
--     ‏Pay&GO כותב/ת אותה ישירות (saveLeadWork), כי היומן חסום בו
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
  'מתי לחזור לליד (התור, "באיחור" והלשונית "מתוזמנים" ב-CRM). במסלולים עם יומן - מועד המשימה הפתוחה הקרובה ביומן שמקושרת לליד (lead_work_sync_next_action); ב-Pay&GO - נכתב ישירות. null = לא נקבע.';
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

  update public.lead_work w
     set next_action_at = v_next
   where w.lead_id = p_lead_id and w.agent_id = p_agent_id
     and w.next_action_at is distinct from v_next;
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
  if tg_op in ('UPDATE', 'DELETE') and old.lead_id is not null and old.auto_kind is null then
    perform public.lead_work_sync_next_action(old.lead_id, old.agent_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.lead_id is not null and new.auto_kind is null
     and (tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id
          or new.due_at is distinct from old.due_at or new.status is distinct from old.status) then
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
