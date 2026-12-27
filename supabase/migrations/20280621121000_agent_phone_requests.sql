-- ============================================================================
-- החלפת טלפון של סוכן/ת מהשיחה עם גבריאלה: בקשה, ואישור של מנהל/ת הפלטפורמה
--
-- תומר, 27.12.2026: הבקשה עוברת אלינו לאישור. המספר מוצג בכל המודעות והוא גם הזיהוי של הסוכן/ת בוואטסאפ,
-- ולכן גבריאלה אינה מחליפה אותו. (באזור האישי הסוכן/ת ממשיך/ה לשנות אותו לבד, כמו קודם.)
--
--   agent_phone_change_request  service_role: בקשה ממתינה אחת לסוכן/ת. מספר אחר = שורה חדשה (מזהה חדש),
--                               כדי שתיבה שכבר פתוחה לא תאשר מספר שלא הוצג בה. המספר הנוכחי = ביטול הבקשה
--   admin_phone_request_decide  מנהל/ת פלטפורמה: אישור כותב את המספר, ובכל מקרה הסוכן/ת מקבל/ת התראה
--   תיבת המשימות                הסוג phone_request, עם "אישור" ו"דחייה" בשורה (docs/admin-inbox.md)
-- אידמפוטנטית. גופי הפונקציות של התיבה מ-20280501090000, ונוספה רק השורה של הסוג.
-- ============================================================================
create table if not exists public.agent_phone_requests (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.agency_members(id) on delete cascade,
  new_phone  text not null,
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);
comment on table public.agent_phone_requests is
  'בקשות של סוכנים מגבריאלה להחליף את הטלפון בכרטיס. מאושרות בתיבת המשימות (admin_phone_request_decide).';
create unique index if not exists agent_phone_requests_pending_key on public.agent_phone_requests (member_id) where status = 'pending';
create index if not exists agent_phone_requests_member_idx on public.agent_phone_requests (member_id);
alter table public.agent_phone_requests enable row level security;
revoke all on table public.agent_phone_requests from anon, authenticated;
grant select, insert, update, delete on table public.agent_phone_requests to service_role;

-- למה אי אפשר להעביר את הסוכן/ת למספר הזה. null = אפשר. נבדק בבקשה, ושוב באישור
create or replace function public._agent_phone_problem(p_member uuid, p_phone text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when n.e164 is null or n.e164 !~ '^9725\d{8}$' then 'bad_phone'
    when me.active is not true then 'no_member'
    when me.phone_e164 = n.e164 then 'same_phone'
    when exists (select 1 from public.agency_members m where m.id <> p_member and m.phone_e164 = n.e164)
      or exists (select 1 from public.csm_staff s where s.phone_e164 = n.e164) then 'phone_taken'
    -- נכנסים רק עם וואטסאפ מהנייד: agency_members_phone_only_guard היה חוסם את האישור
    when public._is_phone_only_account(me.user_id)
     and not exists (select 1 from public.agent_verified_phones v where v.member_id = p_member and v.phone_e164 = n.e164)
      then 'phone_only'
  end
  from (select public.normalize_msisdn(p_phone) as e164) n
  left join public.agency_members me on me.id = p_member;
$$;
revoke all on function public._agent_phone_problem(uuid, text) from public, anon, authenticated;
grant execute on function public._agent_phone_problem(uuid, text) to service_role;

create or replace function public.agent_phone_change_request(p_member uuid, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_problem text := public._agent_phone_problem(p_member, p_phone);
  v_phone   text := '0' || substr(public.normalize_msisdn(p_phone), 4);
  v_old     text;
begin
  if v_problem = 'same_phone' then
    -- "בעצם תשאירי את המספר שלי": בלי זה הבקשה הקודמת הייתה נשארת וניתנת לאישור
    update public.agent_phone_requests set status = 'cancelled', decided_at = now()
     where member_id = p_member and status = 'pending';
    return jsonb_build_object('ok', false, 'reason', v_problem, 'cancelled', found);
  elsif v_problem is not null then
    return jsonb_build_object('ok', false, 'reason', v_problem);
  end if;
  perform 1 from public.agency_members where id = p_member for update;
  select new_phone into v_old from public.agent_phone_requests where member_id = p_member and status = 'pending';
  if v_old = v_phone then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  update public.agent_phone_requests set status = 'cancelled', decided_at = now()
   where member_id = p_member and status = 'pending';
  insert into public.agent_phone_requests (member_id, new_phone) values (p_member, v_phone);
  insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
  select a.id, 'system', 'בקשה להחלפת טלפון: ' || coalesce(nullif(btrim(m.display_name), ''), 'סוכן/ת'),
         'ביקש/ה מגבריאלה להחליף את הטלפון בכרטיס ובמודעות מ-' || coalesce(m.phone, '(אין)') || ' ל-' || v_phone ||
         '. לאישור או לדחייה: תיבת המשימות.', '/crm?goto=accAdminInbox', false
    from public.agency_members a cross join public.agency_members m
   where a.is_platform_admin and a.active and m.id = p_member;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.agent_phone_change_request(uuid, text) from public, anon, authenticated;
grant execute on function public.agent_phone_change_request(uuid, text) to service_role;

create or replace function public.admin_phone_request_decide(p_id uuid, p_approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req     public.agent_phone_requests%rowtype;
  v_problem text;
begin
  if not coalesce(public.current_is_platform_admin(), false) then
    raise exception 'admin_phone_request_decide: not allowed' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'admin_phone_request_decide: missing decision' using errcode = '22004';
  end if;
  select * into v_req from public.agent_phone_requests where id = p_id for update;
  if not found or v_req.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  if p_approve then
    v_problem := public._agent_phone_problem(v_req.member_id, v_req.new_phone);
    -- הסוכן/ת כבר החליף/ה לבד באזור האישי: הבקשה מולאה
    if v_problem is not null and v_problem <> 'same_phone' then
      return jsonb_build_object('ok', false, 'reason', v_problem);
    end if;
    update public.agency_members set phone = v_req.new_phone where id = v_req.member_id and v_problem is null;
    -- חלון 24 השעות נמדד לפי סוכן/ת, והשיחה הייתה מהמספר הישן. למספר החדש אין חלון, וטקסט חופשי נדחה
    -- (131047): ההודעה על האישור חייבת לצאת כתבנית.
    update public.whatsapp_conversations set last_message_at = now() - interval '24 hours'
     where agent_id = v_req.member_id and last_message_at > now() - interval '24 hours';
  end if;
  update public.agent_phone_requests
     set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(), decided_by = (select auth.uid())
   where id = p_id;
  insert into public.notifications (agent_id, type, title, body, suppress_push)
  values (v_req.member_id, 'system',
          case when p_approve then 'הטלפון שלך עודכן' else 'הטלפון שלך לא הוחלף' end,
          case when p_approve
               then 'המספר ' || v_req.new_phone || ' מופיע עכשיו בכרטיס ובמודעות שלך. גבריאלה מזהה אותך בוואטסאפ מהמספר הזה בלבד.'
               else 'הבקשה להחליף את הטלפון ל-' || v_req.new_phone || ' לא אושרה. לשאלות אפשר לפנות לתמיכה.' end,
          false);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_phone_request_decide(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_phone_request_decide(uuid, boolean) to authenticated;

-- מחיקת חשבון: גם המספרים שבבקשות. הגוף מ-20280122090000, ונוספה שורה אחת
create or replace function public.erase_agent_account(p_agent_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
  v_lines  jsonb;
  v_clients int := 0;
begin
  select * into v_member from public.agency_members where id = p_agent_id for update;
  if not found then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  -- מוחקים רק אחרי סגירה: היא זו שפותחת את ההחזר ומורידה את המודעות.
  if v_member.closed_at is null then
    return jsonb_build_object('error', 'not_closed');
  end if;
  if v_member.erased_at is not null then
    return jsonb_build_object('success', true, 'already_erased', true, 'user_id', null, 'lines', '[]'::jsonb);
  end if;

  -- המספרים הווירטואליים: מסומנים כמשוחררים כאן, ו-close-account מוחק/ת
  -- אותם ב-Twilio לפי הרשימה. הסיומת מפנה את ה-unique (כמו lines-release).
  with rel as (
    update public.agent_phone_lines
       set status = 'released', active = false, released_at = now(),
           twilio_number = twilio_number || '#released-' || left(id::text, 8)
     where agent_id = p_agent_id and status <> 'released'
    returning id, twilio_sid
  )
  select coalesce(jsonb_agg(jsonb_build_object('line_id', id, 'twilio_sid', twilio_sid)), '[]'::jsonb)
    into v_lines from rel;

  -- החידוש בכרטיס: מבוטל, והאסימון של הכרטיס נמחק.
  update public.billing_subscriptions
     set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now()),
         card_token = null, contact_email = null, next_retry_at = null,
         last_error = 'account_deleted', updated_at = now()
   where agent_id = p_agent_id;

  -- הכרטיסים הפרטיים של הלקוחות. כרטיס ששותף עם המשרד או הרשת נשאר שם.
  with gone as (
    delete from public.agent_clients
     where agent_id = p_agent_id and coalesce(share_level, 'private') = 'private'
    returning 1
  )
  select count(*) into v_clients from gone;

  -- מה שנאסף בשביל הסוכן/ת עצמו/ה: יומן, יומן Google, השיחה עם גבריאלה,
  -- המנטור, קישורים ששלח/ה, מועדפים, יעדים והתראות.
  delete from public.client_showcases          where agent_id = p_agent_id;
  delete from public.agent_agenda_items        where agent_id = p_agent_id;
  delete from public.agent_calendar_secrets    where agent_id = p_agent_id;
  delete from public.agent_calendar_connections where agent_id = p_agent_id;
  delete from public.agent_email_intake        where agent_id = p_agent_id;
  delete from public.whatsapp_conversations    where agent_id = p_agent_id;
  delete from public.whatsapp_pending_actions  where agent_id = p_agent_id;
  delete from public.coach_preferences         where agent_id = p_agent_id;
  delete from public.coach_questions           where agent_id = p_agent_id;
  delete from public.agent_coach_summaries     where agent_id = p_agent_id;
  delete from public.property_bookmarks        where agent_id = p_agent_id;
  delete from public.agent_targets             where agent_id = p_agent_id;
  delete from public.agent_search_misses       where agent_id = p_agent_id;
  delete from public.wa_share_links            where agent_id = p_agent_id;
  delete from public.cma_links                 where agent_id = p_agent_id;
  delete from public.planning_links            where agent_id = p_agent_id;
  delete from public.planning_sheets           where agent_id = p_agent_id;
  delete from public.agent_phone_requests      where member_id = p_agent_id;
  delete from public.notifications             where agent_id = p_agent_id;

  -- הודעות הוואטסאפ: השורה נשארת לספירות (כמו whatsapp_bodies), התוכן לא.
  update public.whatsapp_messages set body = null, media_url = null
   where agent_id = p_agent_id and (body is not null or media_url is not null);

  if v_member.user_id is not null then
    delete from public.app_push_devices where user_id = v_member.user_id;
  end if;
  if v_member.email is not null and btrim(v_member.email) <> '' then
    delete from public.newsletter_subscribers where lower(email) = lower(btrim(v_member.email));
  end if;

  -- השורה עצמה נשארת (חיובים, חשבוניות והסכמים מפנים אליה), בלי פרט מזהה.
  update public.agency_members
     set display_name = 'חשבון שנמחק',
         slug = 'deleted-' || left(id::text, 8),
         user_id = null,
         email = null, phone = null,
         bio = null, photo_url = null, cover_url = null, gallery = '[]'::jsonb,
         credentials = null, service_area = null, specialties = null,
         years_experience = null, gender = null,
         id_number = null, id_number_enc = null, id_number_last4 = null,
         instagram_handle = null, facebook_url = null,
         social_tag_consent = false, social_tag_consent_at = null,
         payment_token_id = null, subscription_id = null,
         active = false,
         erased_at = now(),
         updated_at = now()
   where id = p_agent_id;

  return jsonb_build_object(
    'success', true,
    'user_id', v_member.user_id,
    'lines', v_lines,
    'private_clients_deleted', v_clients
  );
end;
$$;
revoke all on function public.erase_agent_account(uuid) from public, anon, authenticated;
grant execute on function public.erase_agent_account(uuid) to service_role;

insert into public.admin_sla (kind, minutes) values ('phone_request', 1440) on conflict (kind) do nothing;

create or replace function public._admin_inbox_rows()
returns table (kind text, ref_id text, created_at timestamptz, meta jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select 'unrouted_lead', r.id::text, r.created_at,
         jsonb_build_object('lead_kind', r.lead_kind, 'reason', r.reason, 'city', r.city,
                            'deal_type', r.deal_type, 'source', r.source)
    from public.lead_routing_open r
  union all
  select 'refund', w.id::text, w.requested_at,
         jsonb_build_object('amount', coalesce(w.money_amount, w.amount),
                            'agent', (select m.display_name from public.agency_members m where m.id = w.agent_id))
    from public.wallet_refunds w
   where w.status = 'requested'
  union all
  select 'license_appeal', a.id::text, a.created_at,
         jsonb_build_object('name', a.applicant_name, 'license', a.license_number, 'source', a.source)
    from public.broker_license_appeals a
   where a.status = 'pending'
  union all
  select 'coach_gap', lower(btrim(q.gap_topic)), min(q.created_at),
         jsonb_build_object('topic', min(btrim(q.gap_topic)), 'asked', count(*))
    from public.coach_questions q
   where q.gap_topic is not null and q.gap_resolved_at is null
   group by lower(btrim(q.gap_topic))
  union all
  select 'hood_draft', d.id::text, d.created_at,
         jsonb_build_object('name', n.name, 'city', c.name)
    from public.neighborhood_descriptions d
    join public.neighborhoods n on n.id = d.neighborhood_id
    left join public.cities c on c.id = n.city_id
   where d.status = 'draft'
  union all
  select 'lead_report', r.id::text, r.created_at,
         jsonb_build_object('agent', (select m.display_name from public.agency_members m where m.id = r.agent_id),
                            'reason', r.reason, 'lead_type', l.lead_type, 'city', l.city)
    from public.lead_invalid_reports r
    join public.leads l on l.id = r.lead_id
   where r.status = 'pending_review'
  -- ===== ארבעת התורים החדשים (ניהול הפלטפורמה 2.0, PR 3) =====
  union all
  -- בלעדיות ממסמך חיצוני שהקריאה האוטומטית לא אישרה. failed מטופל כמו
  -- needs_review (כך גם ב-agreement-upload?action=pending)
  select 'ext_exclusivity', u.id::text, u.created_at,
         jsonb_build_object('agent', (select m.display_name from public.agency_members m where m.id = u.agent_id),
                            'city', p.city, 'failed', u.status = 'failed')
    from public.agreement_uploads u
    left join public.properties p on p.id = u.property_id
   where u.status in ('needs_review', 'failed')
  union all
  -- הצעה לשיפור שעוד לא טופלה. **בלי גוף ההצעה**: מה שכתבו נקרא במסך שלה
  select 'suggestion', s.id::text, s.created_at,
         jsonb_build_object('agent', (select m.display_name from public.agency_members m where m.id = s.agent_id),
                            'screen', s.screen)
    from public.improvement_suggestions s
   where s.status = 'new'
  union all
  -- בקשה לשינוי מסלול - אותו תנאי כמו pending_tier_requests(). המועד הוא
  -- pending_tier_change_at, עמודת date (join-agency כותבת את היום בלבד), ולכן
  -- היא נקראת כחצות **בישראל** ולא כחצות UTC: זמן היעד נמדד מתחילת יום הבקשה,
  -- כלומר ההתראה יוצאת 24 עד 48 שעות אחרי הבקשה ולא לפניה. בלי תאריך (שורה
  -- ישנה) - now(): הבקשה בתיבה ואינה חורגת לעולם. **לא** m.created_at, שהיה
  -- הופך בקשה של סוכן/ת ותיק/ה לחורגת ברגע שנוצרה.
  select 'tier_request', m.id::text,
         coalesce(m.pending_tier_change_at::timestamp at time zone 'Asia/Jerusalem', now()),
         jsonb_build_object('agent', m.display_name, 'from', m.tier, 'to', m.pending_tier_change)
    from public.agency_members m
   where m.pending_tier_change is not null and m.active
  union all
  -- שמות אזור שלא זוהו ב-30 הימים האחרונים (_area_miss_report, 32ms במסד
  -- החי ב-19.12.2026) - **שורה אחת** לכולם, ולא שורה לכל שם: הדוח מחזיר עד
  -- 100 שמות, רובם מחיפוש יחיד, והם היו דוחקים את כל השאר מראש התיבה. וה-
  -- ref_id קבוע, כי חלון שזז ורשימה שנחתכת ב-100 היו מוחקים ויוצרים מחדש
  -- את שורת ההתראה של כל שם, ושולחים עליו שוב. הפריט מחכה מהחיפוש הראשון
  -- בחלון, ונסגר כשאין אף שם פתוח (כולם אושרו ככינוי או יצאו מהחלון).
  -- הדוח נקרא פעם אחת: "המוביל" הוא השורה הראשונה שלו (with ordinality),
  -- כלומר אותו סדר בדיוק כמו בדוח - sessions, searches, last_seen.
  select 'area_miss', 'all', min(n.occurred_at),
         jsonb_build_object('count', count(distinct a.phrase_key || '|' || coalesce(a.city, '')),
                            'top', (array_agg(a.phrase order by a.ordinality))[1])
    from public._area_miss_report(30) with ordinality as a
    join public.area_name_misses n
      on n.phrase_key = a.phrase_key and coalesce(n.city, '') = coalesce(a.city, '')
     and n.occurred_at >= now() - interval '30 days'
  having count(*) > 0
  union all
  -- בקשה להחליף טלפון, מגבריאלה. כאן **כן** יש מספר: הוא של הסוכן/ת עצמו/ה, והוא מה שמאשרים
  select 'phone_request', q.id::text, q.created_at,
         jsonb_build_object('agent', m.display_name, 'from', m.phone, 'to', q.new_phone)
    from public.agent_phone_requests q
    join public.agency_members m on m.id = q.member_id
   where q.status = 'pending' and m.active
$$;
revoke all on function public._admin_inbox_rows() from public, anon, authenticated;

create or replace function public.admin_inbox_notify_overdue()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_new   integer;
  v_title text;
  v_body  text;
begin
  -- פריט שיצא מהתיבה (טופל) משחרר את השורה שלו
  delete from public.admin_inbox_alerts a
   where not exists (select 1 from public._admin_inbox_rows() r
                      where r.kind = a.kind and r.ref_id = a.ref_id);

  with overdue as (
    select r.kind, r.ref_id
      from public._admin_inbox_rows() r
      join public.admin_sla s on s.kind = r.kind
     where extract(epoch from now() - r.created_at) / 60 >= s.minutes
  ), fresh as (
    insert into public.admin_inbox_alerts (kind, ref_id)
    select o.kind, o.ref_id from overdue o
    on conflict (kind, ref_id) do nothing
    returning kind
  )
  select count(*),
         case when count(*) = 1 then
           case min(kind)
             when 'unrouted_lead'     then 'ליד ללא יעד'
             when 'refund'            then 'בקשת החזר'
             when 'license_appeal'    then 'ערעור על אימות רישיון'
             when 'coach_gap'         then 'שאלה שהמנטור לא ידע לענות'
             when 'hood_draft'        then 'טיוטת תיאור שכונה'
             when 'lead_report'       then 'דיווח על ליד לא תקין'
             when 'article'           then 'כתבה'
             when 'professional_card' then 'כרטיס בעל מקצוע'
             when 'flagged_review'    then 'ביקורת מסומנת'
             when 'ext_exclusivity'   then 'מסמך בלעדיות לאישור'
             when 'suggestion'        then 'הצעה לשיפור'
             when 'tier_request'      then 'בקשה לשינוי מסלול'
             when 'area_miss'         then 'שמות אזור שלא זוהו'
             when 'phone_request'     then 'בקשה להחלפת טלפון'
             else 'פריט'
           end || ' חרג/ה מזמן היעד'
         else count(*) || ' פריטים חרגו מזמן היעד' end
    into v_new, v_title
    from fresh;

  if v_new = 0 then
    return 0;
  end if;

  v_body := 'מחכים לך בתיבת המשימות, מהוותיק ביחס לזמן היעד שלו.';

  insert into public.notifications (agent_id, type, title, body, suppress_push)
  select m.id, 'admin_overdue', v_title, v_body, false
    from public.agency_members m
   where m.is_platform_admin and m.active;

  return v_new;
end $$;
revoke all on function public.admin_inbox_notify_overdue() from public, anon, authenticated;
grant execute on function public.admin_inbox_notify_overdue() to service_role;
