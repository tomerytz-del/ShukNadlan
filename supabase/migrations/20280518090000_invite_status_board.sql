-- לוח סטטוס ההזמנות למנהל/ת (שלב 3 של docs/onboarding-redesign.md):
-- נשלח / נמסר / נפתח / הצטרף, לכל הזמנה פתוחה או שנענתה בשבועיים האחרונים.
--
-- ‏"נשלח" כבר נרשם (‏sent_at, wa_sent_at). חסרו שניים:
--   נמסר - מזהה הודעת הוואטסאפ (‏wa_message_id) נשמר בשליחה, והסטטוס של Meta
--          נכתב ב-record_whatsapp_status, כמו ביומן ההודעות ובהתראות.
--   נפתח - agency_invite_preview, שרצה כשדף ההזמנה נטען (לפני הכניסה).
-- למייל אין "נמסר": אין לנו אירועי מסירה מהספק, ולכן הלוח אינו מנחש.

alter table public.agency_invitations add column if not exists opened_at    timestamptz;
alter table public.agency_invitations add column if not exists wa_message_id text;
alter table public.agency_invitations add column if not exists wa_status    text;
alter table public.agency_invitations add column if not exists wa_status_at timestamptz;

create index if not exists agency_invitations_wa_message_id_idx
  on public.agency_invitations (wa_message_id)
  where wa_message_id is not null;

comment on column public.agency_invitations.opened_at is
  'הפעם הראשונה שדף ההזמנה נטען עם הקישור (agency_invite_preview). null = לא נפתח.';
comment on column public.agency_invitations.wa_status is
  'סטטוס המסירה של הודעת ההזמנה בוואטסאפ לפי Meta: sent < delivered < read, או failed. נכתב רק ב-record_whatsapp_status.';


-- ‏record_whatsapp_status: הגוף של 20270720090000 כמו שהוא (‏md5 זהה לפרודקשן
-- ב-22.12.2026), ועוד עדכון מקביל ב-agency_invitations.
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
  return v_updated + v_push + v_invite > 0;
end;
$$;

revoke all on function public.record_whatsapp_status(text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.record_whatsapp_status(text, text, timestamptz, text)
  to service_role;


-- ‏agency_invite_preview: הגוף של 20280515090000 (‏md5 זהה לפרודקשן), ועוד
-- רישום "נפתח". ‏volatile ולא stable, כי היא כותבת עכשיו.
create or replace function public.agency_invite_preview(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_inv    public.agency_invitations%rowtype;
  v_member record;
  v_agency record;
  v_email  text;
begin
  if p_token is null or length(btrim(p_token)) < 16 or length(p_token) > 200 then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_inv from public.agency_invitations
   where token_hash = encode(sha256(convert_to(btrim(p_token), 'UTF8')), 'hex')
   limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  -- ‏**אותו סדר בדיוק כמו `classifyInvite`** (‏`_shared/invite-token.ts`): פג
  -- לפני הכרטיס. סדר אחר נותן לאותו קישור תשובה אחת כאן ואחרת ב-join-agency.
  if v_inv.status = 'accepted' then return jsonb_build_object('status', 'used'); end if;
  if v_inv.status <> 'pending' then return jsonb_build_object('status', 'revoked'); end if;

  -- "נפתח" בלוח ההזמנות (‏20280518090000): הפעם הראשונה שהדף רץ עם הקישור.
  -- כאן ולא ב-join-agency, כי זה קורה לפני הכניסה - ומי שנתקע/ה במסך הכניסה
  -- הוא בדיוק המקרה שהמנהל/ת צריך/ה לראות. נרשם גם לקישור שפג.
  update public.agency_invitations set opened_at = now()
   where id = v_inv.id and opened_at is null;

  select nullif(btrim(a.name), '') as name, nullif(btrim(a.logo_url), '') as logo
    into v_agency from public.agencies a where a.id = v_inv.agency_id;

  if v_inv.expires_at is not null and v_inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired', 'agency_name', v_agency.name);
  end if;

  select m.display_name, m.user_id, m.released_at, m.agency_id into v_member
    from public.agency_members m where m.id = v_inv.member_id;
  if not found or v_member.agency_id is distinct from v_inv.agency_id then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_member.user_id is not null then return jsonb_build_object('status', 'used'); end if;
  if v_member.released_at is not null then return jsonb_build_object('status', 'revoked'); end if;

  v_email := lower(btrim(coalesce(v_inv.contact, '')));
  return jsonb_build_object(
    'status',      'valid',
    'first_name',  nullif(split_part(btrim(coalesce(v_member.display_name, '')), ' ', 1), ''),
    'agency_name', v_agency.name,
    'agency_logo', v_agency.logo,
    'email_hint',  case when position('@' in v_email) > 1
                        then left(v_email, 1) || '***' || substr(v_email, position('@' in v_email))
                   end);
end;
$$;

revoke all on function public.agency_invite_preview(text) from public, anon, authenticated;
grant execute on function public.agency_invite_preview(text) to anon, authenticated, service_role;


-- ‏הלוח. שורה לכל כרטיס במשרד של הקורא/ת (מנהל/ת פעיל/ה בלבד) שממתין להזמנה,
-- או שהצטרף דרך הזמנה ב-14 הימים האחרונים. כמה הזמנות פתוחות לאותו כרטיס
-- (שליחה מחדש מבטלת את הקודמת, "העתקת קישור" לא) מתאחדות: נשלח/נפתח אם
-- באחת מהן, והוואטסאפ מההזמנה האחרונה שיצאה בו. בלי אסימון ובלי hash.
create or replace function public.agency_invite_board()
returns table (
  member_id     uuid,
  invited_at    timestamptz,
  expires_at    timestamptz,
  sent_at       timestamptz,
  send_error    text,
  wa_sent_at    timestamptz,
  wa_error      text,
  wa_status     text,
  wa_status_at  timestamptz,
  opened_at     timestamptz,
  joined_at     timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select agency_id from public.agency_members
     where user_id = (select auth.uid())
       and released_at is null and active and role = 'manager'
  )
  select i.member_id,
         min(i.created_at),
         max(i.expires_at) filter (where i.status = 'pending'),
         max(i.sent_at),
         (array_agg(i.send_error order by i.created_at desc)
            filter (where i.sent_at is not null or i.send_error is not null))[1],
         max(i.wa_sent_at),
         (array_agg(i.wa_error order by i.created_at desc)
            filter (where i.wa_sent_at is not null or i.wa_error is not null))[1],
         (array_agg(i.wa_status order by i.created_at desc)
            filter (where i.wa_message_id is not null))[1],
         (array_agg(i.wa_status_at order by i.created_at desc)
            filter (where i.wa_message_id is not null))[1],
         min(i.opened_at),
         max(i.accepted_at) filter (where m.user_id is not null)
    from public.agency_invitations i
    join public.agency_members m on m.id = i.member_id and m.agency_id = i.agency_id
   where i.agency_id in (select agency_id from me)
     and m.released_at is null
     and (
       (m.user_id is null and i.status = 'pending')
       or (m.user_id is not null and i.status = 'accepted'
           and i.accepted_at > now() - interval '14 days')
     )
   group by i.member_id
$$;

revoke all on function public.agency_invite_board() from public, anon, authenticated;
grant execute on function public.agency_invite_board() to authenticated, service_role;

comment on function public.agency_invite_board() is
  'לוח ההזמנות בפאנל הצוות: לכל כרטיס ממתין, או שהצטרף בהזמנה ב-14 הימים האחרונים - מתי הוזמן, נשלח (מייל/וואטסאפ), נמסר (וואטסאפ), נפתח, הצטרף. מנהל/ת פעיל/ה בלבד, בלי אסימון.';


select public.crm_update_propose(
  'invite-status-board',
  'הזמנות לצוות: רואים אם ההזמנה נמסרה ונפתחה',
  E'ברשימת הצוות יש עכשיו לוח הזמנות: לכל סוכן/ת שהוזמן/ה רואים אם ההזמנה נשלחה, אם הוואטסאפ נמסר, אם הקישור נפתח ומתי הצטרף/ה.\n\n'
  || E'• הזמנה שנשלחה ולא נפתחה כמה ימים - כדאי להתקשר או לשלוח שוב\n'
  || E'• קישור שנפתח ולא הסתיים בהצטרפות - כנראה נתקע/ה בכניסה, וזה הזמן לעזור\n'
  || E'• "העתקת קישור" נותנת קישור לשליחה ידנית, בלי לבטל את ההזמנה שכבר נשלחה',
  'managers',
  'accTeam');
