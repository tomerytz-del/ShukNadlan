-- האם התזכורת בוואטסאפ הגיעה: מזהה ההודעה והסטטוס של Meta ביומן התזכורות.
--
-- ‏whatsapp_status = 'sent' אומר רק ש-Meta קיבלה את ההודעה. תבנית שנחסמה
-- אחר כך (‏131049, 131050) נראתה ביומן בדיוק כמו תזכורת שנקראה, ולכן אי אפשר
-- היה לדעת אם הצעד הבא במדריך (‏onboarding_next) לא עזר או לא הגיע.
-- אותו מבנה כמו notification_push_log (‏20270720090000).
-- זו מדידה בלבד: כשל מסירה אינו משנה את הקצב ואינו שולח שוב.

alter table public.agent_reminder_log add column if not exists wa_message_id   text;
alter table public.agent_reminder_log add column if not exists delivery_status text;
alter table public.agent_reminder_log add column if not exists delivery_at     timestamptz;
alter table public.agent_reminder_log add column if not exists delivery_detail text;

create index if not exists agent_reminder_log_wa_message_id_idx
  on public.agent_reminder_log (wa_message_id)
  where wa_message_id is not null;

comment on column public.agent_reminder_log.delivery_status is
  'סטטוס המסירה בוואטסאפ לפי Meta: sent < delivered < read, או failed. null = לא דווח (או שורה מלפני 24.12.2026). נכתב רק ב-record_whatsapp_status.';


-- ‏record_whatsapp_status: הגוף של 20280518090000 כמו שהוא, ועוד עדכון מקביל
-- ב-agent_reminder_log.
create or replace function public.record_whatsapp_status(
  p_wa_message_id text,
  p_status        text,
  p_at            timestamptz default null,
  p_detail        text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rank    int;
  v_updated int;
  v_push    int;
  v_invite  int;
  v_remind  int;
begin
  if p_wa_message_id is null or p_status is null then
    return false;
  end if;

  v_rank := case p_status
              when 'sent'      then 1
              when 'delivered' then 2
              when 'read'      then 3
              when 'failed'    then 9
              else 0
            end;
  -- סטטוס שאיננו מכירים (מטא מוסיפה סוגים מדי פעם) לא כותב כלום, כדי שלא
  -- ידרוס מצב אמיתי בערך שאיננו יודעים לדרג
  if v_rank = 0 then
    return false;
  end if;

  update public.whatsapp_messages m
     set status        = p_status,
         status_at     = coalesce(p_at, now()),
         status_detail = coalesce(p_detail, m.status_detail)
   where m.wa_message_id = p_wa_message_id
     and (
       m.status is null
       or case m.status
            when 'sent'      then 1
            when 'delivered' then 2
            when 'read'      then 3
            when 'failed'    then 9
            else 0
          end < v_rank
     );

  get diagnostics v_updated = row_count;

  -- הודעות ההתראות לסוכנים (‏notification-push) אינן ב-whatsapp_messages
  update public.notification_push_log l
     set delivery_status = p_status,
         delivery_at     = coalesce(p_at, now()),
         delivery_detail = coalesce(p_detail, l.delivery_detail)
   where l.wa_message_id = p_wa_message_id
     and (
       l.delivery_status is null
       or case l.delivery_status
            when 'sent'      then 1
            when 'delivered' then 2
            when 'read'      then 3
            when 'failed'    then 9
            else 0
          end < v_rank
     );

  get diagnostics v_push = row_count;

  -- הזמנה לצוות (‏_shared/whatsapp-invite.ts) - גם היא אינה ב-whatsapp_messages.
  -- זה ה"נמסר" של לוח ההזמנות (‏20280518090000).
  update public.agency_invitations i
     set wa_status    = p_status,
         wa_status_at = coalesce(p_at, now())
   where i.wa_message_id = p_wa_message_id
     and (
       i.wa_status is null
       or case i.wa_status
            when 'sent'      then 1
            when 'delivered' then 2
            when 'read'      then 3
            when 'failed'    then 9
            else 0
          end < v_rank
     );

  get diagnostics v_invite = row_count;

  -- התזכורות לסוכנים (‏agent-reminders) - גם הן אינן ב-whatsapp_messages
  update public.agent_reminder_log r
     set delivery_status = p_status,
         delivery_at     = coalesce(p_at, now()),
         delivery_detail = coalesce(p_detail, r.delivery_detail)
   where r.wa_message_id = p_wa_message_id
     and (
       r.delivery_status is null
       or case r.delivery_status
            when 'sent'      then 1
            when 'delivered' then 2
            when 'read'      then 3
            when 'failed'    then 9
            else 0
          end < v_rank
     );

  get diagnostics v_remind = row_count;
  return v_updated + v_push + v_invite + v_remind > 0;
end;
$$;

revoke all on function public.record_whatsapp_status(text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.record_whatsapp_status(text, text, timestamptz, text)
  to service_role;
