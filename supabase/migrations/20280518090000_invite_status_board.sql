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
  if v_inv.opened_at is null then
    update public.agency_invitations set opened_at = now()
     where id = v_inv.id and opened_at is null;
  end if;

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


-- ‏platform_admin_monthly_report: הגוף של 20280504090000 (‏md5 זהה לפרודקשן
-- ב-22.12.2026), ושינוי אחד: "הזמנות סוכנים פתוחות" סופר **אנשים**
-- (‏distinct member_id) ולא שורות. "העתקת קישור" יוצרת הזמנה פתוחה נוספת לאותו
-- כרטיס, ובלי זה כל העתקה הייתה נספרת כסוכן/ת נוסף/ת שהוזמן/ה.
create or replace function public.platform_admin_monthly_report(p_months integer default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_months  integer := least(greatest(coalesce(p_months, 6), 2), 24);
  v_first   date    := (date_trunc('month', now())::date - ((v_months - 1) || ' months')::interval)::date;
  v_result  jsonb;
begin
  -- הבדיקה קודמת לכל שאילתה. ‏42501 = insufficient_privilege, כדי שהדפדפן
  -- יוכל להבחין בין "אין לך הרשאה" לבין תקלה אמיתית.
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  with months as (
    select gs::date as m
      from generate_series(v_first, date_trunc('month', now())::date, interval '1 month') gs
  ),
  -- ---- הצטרפויות ----
  new_agencies as (
    select date_trunc('month', created_at)::date m, count(*) n
      from agencies where not is_demo and created_at >= v_first group by 1
  ),
  new_agents as (
    select date_trunc('month', created_at)::date m,
           count(*) n,
           count(*) filter (where role = 'manager') managers,
           -- "בתשלום" לפי המילון: הטבת ההשקה אינה תשלום
           count(*) filter (where public.metric_member_paying(paid_tier, paid_tier_until)) paid
      from agency_members where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  -- ---- לידים לפי סוג ----
  site_leads as (
    select date_trunc('month', created_at)::date m,
           count(*) filter (where lead_type = 'property_inquiry')     property_inquiry,
           count(*) filter (where lead_type = 'owner_inbound')        owner_inbound,
           count(*) filter (where lead_type = 'agent_direct_inquiry') agent_direct_inquiry,
           count(*) filter (where lead_type = 'visualization')        visualization
      from leads l where not public.lead_is_demo(l.agency_id, l.agent_id, l.property_id) and l.created_at >= v_first group by 1
  ),
  mortgage_new as (
    select date_trunc('month', created_at)::date m, count(*) n
      from mortgage_leads where created_at >= v_first group by 1
  ),
  rss_new as (
    select date_trunc('month', created_at)::date m, count(*) n
      from rss_leads where is_lead and created_at >= v_first group by 1
  ),
  buyer_new as (
    select date_trunc('month', created_at)::date m, count(*) n
      from saved_searches where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  -- ---- הכנסות לפי מקור ----
  rev_site as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from lead_charges where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_rss as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from rss_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_mortgage as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from mortgage_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_buyer as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from saved_search_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  rev_promo as (
    select date_trunc('month', created_at)::date m, count(*) n, coalesce(sum(amount), 0) v
      from promotion_charges where status in ('active', 'expired') and not public.agent_is_demo(agent_id) and not public.property_is_demo(property_id) and created_at >= v_first group by 1
  ),
  topups as (
    select date_trunc('month', created_at)::date m, coalesce(sum(amount), 0) v
      from wallet_topups where status = 'success' and not public.agent_is_demo(agent_id) and created_at >= v_first group by 1
  ),
  -- ---- פעילות נלווית ----
  new_props as (
    select date_trunc('month', created_at)::date m, count(*) n
      from properties where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  deals as (
    select date_trunc('month', sold_at)::date m, count(*) n, coalesce(sum(sale_price), 0) v
      from market_deals where sold_at >= v_first group by 1
  ),
  new_reviews as (
    select date_trunc('month', created_at)::date m, count(*) n
      from reviews where not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
  ),
  new_subs as (
    select date_trunc('month', created_at)::date m, count(*) n
      from newsletter_subscribers where created_at >= v_first group by 1
  ),
  monthly as (
    select
      to_char(mo.m, 'YYYY-MM')                     as month,
      coalesce(ag.n, 0)                            as agencies_new,
      coalesce(am.n, 0)                            as agents_new,
      coalesce(am.managers, 0)                     as managers_new,
      coalesce(am.paid, 0)                         as paid_agents_new,
      jsonb_build_object(
        'property_inquiry',     coalesce(sl.property_inquiry, 0),
        'owner_inbound',        coalesce(sl.owner_inbound, 0),
        'agent_direct_inquiry', coalesce(sl.agent_direct_inquiry, 0),
        'visualization',        coalesce(sl.visualization, 0),
        'mortgage',             coalesce(ml.n, 0),
        'rss',                  coalesce(rn.n, 0),
        'saved_search',         coalesce(bn.n, 0)
      )                                            as leads,
      coalesce(sl.property_inquiry, 0) + coalesce(sl.owner_inbound, 0)
        + coalesce(sl.agent_direct_inquiry, 0) + coalesce(sl.visualization, 0)
        + coalesce(ml.n, 0) + coalesce(rn.n, 0) + coalesce(bn.n, 0)
                                                   as leads_total,
      jsonb_build_object(
        'site_leads',   jsonb_build_object('amount', coalesce(rs.v, 0), 'count', coalesce(rs.n, 0)),
        'rss_leads',    jsonb_build_object('amount', coalesce(rr.v, 0), 'count', coalesce(rr.n, 0)),
        'mortgage',     jsonb_build_object('amount', coalesce(rm.v, 0), 'count', coalesce(rm.n, 0)),
        'saved_search', jsonb_build_object('amount', coalesce(rb.v, 0), 'count', coalesce(rb.n, 0)),
        'promotions',   jsonb_build_object('amount', coalesce(rp.v, 0), 'count', coalesce(rp.n, 0))
      )                                            as revenue,
      coalesce(rs.v, 0) + coalesce(rr.v, 0) + coalesce(rm.v, 0)
        + coalesce(rb.v, 0) + coalesce(rp.v, 0)    as revenue_total,
      coalesce(tu.v, 0)                            as topups,
      coalesce(np.n, 0)                            as properties_new,
      coalesce(dl.n, 0)                            as deals_closed,
      coalesce(dl.v, 0)                            as deals_volume,
      coalesce(nr.n, 0)                            as reviews_new,
      coalesce(ns.n, 0)                            as newsletter_new
    from months mo
    left join new_agencies ag on ag.m = mo.m
    left join new_agents   am on am.m = mo.m
    left join site_leads   sl on sl.m = mo.m
    left join mortgage_new ml on ml.m = mo.m
    left join rss_new      rn on rn.m = mo.m
    left join buyer_new    bn on bn.m = mo.m
    left join rev_site     rs on rs.m = mo.m
    left join rev_rss      rr on rr.m = mo.m
    left join rev_mortgage rm on rm.m = mo.m
    left join rev_buyer    rb on rb.m = mo.m
    left join rev_promo    rp on rp.m = mo.m
    left join topups       tu on tu.m = mo.m
    left join new_props    np on np.m = mo.m
    left join deals        dl on dl.m = mo.m
    left join new_reviews  nr on nr.m = mo.m
    left join new_subs     ns on ns.m = mo.m
    order by mo.m
  ),
  -- ---- פירוט לפי משרד בתוך החלון ----
  -- ‏agencies קריא לכולם ממילא (policy "public read agencies"), ולכן שם
  -- המשרד כאן אינו חשיפה חדשה. מה שחדש הוא הסכום לצידו.
  agency_rev as (
    select agency_id, sum(v) v, sum(n) n from (
      select agency_id, coalesce(sum(amount), 0) v, count(*) n
        from lead_charges where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
      union all
      select agency_id, coalesce(sum(amount), 0), count(*)
        from rss_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
      union all
      select agency_id, coalesce(sum(amount), 0), count(*)
        from mortgage_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
      union all
      select agency_id, coalesce(sum(amount), 0), count(*)
        from saved_search_lead_purchases where status = 'success' and not public.agency_is_demo(agency_id) and created_at >= v_first group by 1
    ) u where agency_id is not null group by 1
  ),
  agency_rows as (
    select a.id, a.name, a.created_at,
           (select count(*) from agency_members m where m.agency_id = a.id
              and public.metric_member_active(m.active, m.released_at, m.agency_id)) members,
           -- "בתשלום" = paid_tier בתוקף. עד מילון המדדים tier <> 'free', כלומר גם
           -- הטבת ההשקה נספרה כתשלום
           (select count(*) from agency_members m where m.agency_id = a.id
              and public.metric_member_active(m.active, m.released_at, m.agency_id)
              and public.metric_member_paying(m.paid_tier, m.paid_tier_until)) paid_members,
           (select count(*) from properties p where p.agency_id = a.id and p.status = 'active') active_properties,
           coalesce(ar.v, 0) revenue,
           coalesce(ar.n, 0) purchases
      from agencies a
      left join agency_rev ar on ar.agency_id = a.id
     where not a.is_demo
  )
  select jsonb_build_object(
    'generated_at', now(),
    'months_back',  v_months,
    'from_month',   to_char(v_first, 'YYYY-MM'),

    -- ‏order by בתוך ה-jsonb_agg ולא ב-CTE: סדר של CTE אינו מובטח לאגרגציה
    -- שמעליו, ו-'YYYY-MM' לקסיקוגרפי הוא ממילא הסדר הכרונולוגי
    'months', (select coalesce(jsonb_agg(to_jsonb(m) order by m.month), '[]'::jsonb) from monthly m),

    -- תמונת "עכשיו", לא חודשית: כמה יש בסך הכל ברגע זה
    'totals', jsonb_build_object(
      'agencies',            (select count(*) from agencies where not is_demo),
      'agents',              (select count(*) from agency_members where not public.agency_is_demo(agency_id)),
      'agents_active',       (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)),
      'managers',            (select count(*) from agency_members where active and role = 'manager' and not public.agency_is_demo(agency_id)),
      'mortgage_advisors',   (select count(*) from agency_members where active and is_mortgage_advisor and not public.agency_is_demo(agency_id)),
      'tier_free',           (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id) and tier = 'free'),
      'tier_mid',            (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id) and tier = 'mid'),
      'paying',              (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)
                                and public.metric_member_paying(paid_tier, paid_tier_until)),
      'on_promo',            (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id)
                                and public.metric_member_on_promo(promo_tier, promo_ends_at, promo_ended_at)),
      'tier_premium',        (select count(*) from agency_members where public.metric_member_active(active, released_at, agency_id) and tier = 'premium'),
      'pending_invitations', (select count(distinct member_id) from agency_invitations where status = 'pending' and not public.agency_is_demo(agency_id)),
      'properties_active',   (select count(*) from properties where status = 'active' and not public.agency_is_demo(agency_id)),
      'properties_total',    (select count(*) from properties where not public.agency_is_demo(agency_id)),
      'properties_promoted', (select count(*) from properties where is_promoted and coalesce(promoted_until, now()) >= now() and not public.agency_is_demo(agency_id)),
      'wallet_balance',      (select coalesce(sum(credit_balance), 0) from agency_members where active and not public.agency_is_demo(agency_id)),
      'newsletter',          (select count(*) from newsletter_subscribers where unsubscribed_at is null),
      'saved_searches',      (select count(*) from saved_searches where status = 'active' and not public.agency_is_demo(agency_id))
    ),

    -- התור הפתוח: מה יושב עכשיו בלי שאיש נגע בו, וכמה ימים הישן ביותר
    'untreated', jsonb_build_object(
      'site_leads',      (select count(*) from leads where status = 'masked' and not public.lead_is_demo(agency_id, agent_id, property_id)),
      'site_unassigned', (select count(*) from leads where agent_id is null and not public.lead_is_demo(agency_id, agent_id, property_id)),
      'rss_leads',       (select count(*) from rss_leads where is_lead and status = 'new'),
      'mortgage_leads',  (select count(*) from mortgage_leads where status = 'new'),
      'saved_searches',  (select count(*) from saved_searches where lead_status = 'new' and not public.agency_is_demo(agency_id)),
      'unrouted',        (select count(*) from lead_routing_log where routing = 'unrouted' and resolved_at is null),
      'reviews_pending', (select count(*) from reviews where status = 'pending'),
      'oldest_days',     (select coalesce(max(extract(day from now() - created_at))::int, 0)
                            from leads where status = 'masked' and not public.lead_is_demo(agency_id, agent_id, property_id))
    ),

    'agencies', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.revenue desc, r.members desc), '[]'::jsonb)
        from agency_rows r
    )
  ) into v_result;

  return v_result;
end;
$$;

-- ‏ההרשאות כמו שהיו (בודקת current_is_platform_admin בפנים)
revoke all on function public.platform_admin_monthly_report(integer) from public, anon;
grant execute on function public.platform_admin_monthly_report(integer) to authenticated;


select public.crm_update_propose(
  'invite-status-board',
  'הזמנות לצוות: רואים אם ההזמנה נמסרה ונפתחה',
  E'ברשימת הצוות יש עכשיו לוח הזמנות: לכל סוכן/ת שהוזמן/ה רואים אם ההזמנה נשלחה, אם הוואטסאפ נמסר, אם הקישור נפתח ומתי הצטרף/ה.\n\n'
  || E'• הזמנה שנשלחה ולא נפתחה כמה ימים - כדאי להתקשר או לשלוח שוב\n'
  || E'• קישור שנפתח ולא הסתיים בהצטרפות - כנראה נתקע/ה בכניסה, וזה הזמן לעזור\n'
  || E'• "העתקת קישור" נותנת קישור לשליחה ידנית, בלי לבטל את ההזמנה שכבר נשלחה',
  'managers',
  'accTeam');
