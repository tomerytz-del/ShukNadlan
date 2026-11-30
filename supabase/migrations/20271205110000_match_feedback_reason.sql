-- =============================================================================
-- סיבה ל"לא רלוונטי" על ריכוז ההתאמות (docs/client-matching.md, "משוב מהוואטסאפ").
--
-- ‏למה: כפתורי רלוונטי / לא רלוונטי (20271204100000) מעדכנים את
-- client_match_alerts, אבל בלי סיבה אי אפשר לכייל את המנוע. ב-29.11.2026
-- כל 385 ההתראות של 14 הימים האחרונים עדיין status = 'new', כי רוב הסיכומים
-- יוצאים כתבנית (מחוץ לחלון 24 השעות) ושם אין כפתורי תשובה.
--
-- ‏מה כאן, ומה אין:
--   1. client_match_feedback.reason: budget / area / timing / other, רק כש
--      feedback = 'not_relevant'. אין מילוי לאחור ואין עדכון של התראות קיימות.
--   2. match_feedback_set בארבעה ארגומנטים כותבת את הסיבה. השלושה נשארת
--      וקוראת לה עם סיבה ריקה, כדי שלחיצה שכבר יצאה תמשיך לעבוד גם לפני
--      שהפונקציה החדשה נפרסת, ובלי למחוק סיבה שכבר נשמרה.
--   3. אין הודעת וואטסאפ במיגרציה. הסיבה נשאלת רק אחרי לחיצה על "לא רלוונטי",
--      ברשימה אחת (ארבע סיבות לא נכנסות לשלושה כפתורי תשובה). הסיכום עצמו
--      נשאר הודעה אחת.
-- =============================================================================

alter table public.client_match_feedback
  add column if not exists reason text;

comment on column public.client_match_feedback.reason is
  'למה ההתאמה לא רלוונטית, מכפתור בוואטסאפ: budget תקציב, area אזור, timing זמן, other אחר. ריק ב"רלוונטי" וב"לא רלוונטי" שעוד לא נבחרה לו סיבה.';

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'client_match_feedback_reason_chk'
  ) then
    alter table public.client_match_feedback
      add constraint client_match_feedback_reason_chk
      check (
        reason is null
        or (feedback = 'not_relevant' and reason in ('budget', 'area', 'timing', 'other'))
      );
  end if;
end $$;

-- הסיבה נשמרת רק בערכים הסגורים. ערך אחר נזרק ל-null ולא נשמר כטקסט חופשי.
-- לחיצה חוזרת על "לא רלוונטי" בלי סיבה אינה מוחקת סיבה שכבר נבחרה.
-- "רלוונטי" מנקה את הסיבה, כי ההתאמה חזרה.
create or replace function public.match_feedback_set(
  p_agent    uuid,
  p_alert    uuid,
  p_feedback text,
  p_reason   text
)
returns table (
  client_name    text,
  property_title text
)
language sql
security definer
set search_path = ''
as $$
  with a as (
    update public.client_match_alerts a
       set status  = case when p_feedback = 'not_relevant' then 'dismissed' else 'seen' end,
           seen_at = coalesce(a.seen_at, now())
      from public.agent_clients c, public.properties p
     where a.id = p_alert
       and a.agent_id = p_agent
       and c.id = a.client_id and c.status = 'active'
       and p.id = a.property_id and p.status = 'active'
    returning a.client_id, a.property_id, c.full_name, p.title
  ),
  f as (
    insert into public.client_match_feedback (client_id, property_id, agent_id, feedback, reason)
    select a.client_id, a.property_id, p_agent, p_feedback,
           case
             when p_feedback = 'not_relevant'
              and p_reason in ('budget', 'area', 'timing', 'other') then p_reason
             else null
           end
      from a
    on conflict (client_id, property_id) do update
      set feedback   = excluded.feedback,
          agent_id   = excluded.agent_id,
          reason     = case
                         when excluded.feedback <> 'not_relevant' then null
                         when excluded.reason is not null then excluded.reason
                         else client_match_feedback.reason
                       end,
          updated_at = now()
  )
  select a.full_name, a.title from a;
$$;

revoke all on function public.match_feedback_set(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.match_feedback_set(uuid, uuid, text, text) to service_role;

comment on function public.match_feedback_set(uuid, uuid, text, text) is
  'משוב רלוונטי / לא רלוונטי על התאמה, עם סיבה אופציונלית ללא-רלוונטי. service_role בלבד; הסינון לפי סוכן/ת בפונקציה.';

create or replace function public.match_feedback_set(
  p_agent    uuid,
  p_alert    uuid,
  p_feedback text
)
returns table (
  client_name    text,
  property_title text
)
language sql
security definer
set search_path = ''
as $$
  select * from public.match_feedback_set(p_agent, p_alert, p_feedback, null::text);
$$;

revoke all on function public.match_feedback_set(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.match_feedback_set(uuid, uuid, text) to service_role;

comment on function public.match_feedback_set(uuid, uuid, text) is
  'משוב רלוונטי / לא רלוונטי בלי סיבה. קוראת לארבעה הארגומנטים ואינה מוחקת סיבה שכבר נשמרה.';
