-- ===========================================================================
-- ניהול הפלטפורמה 2.0, PR 3: ארבעת התורים שחסרו בתיבת המשימות
-- (docs/admin-redesign/v2-plan.md, docs/admin-inbox.md)
-- ---------------------------------------------------------------------------
-- ארבעה דברים מחכים למנהל/ת הפלטפורמה ולא הופיעו בתיבה (admin_inbox): מי שלא
-- פתח/ה את המסך שלהם לא ידע/ה שהם שם, ולא היה להם זמן יעד:
--   ext_exclusivity  מסמך בלעדיות חיצוני שממתין לאישור ידני (accExtExcl)
--   suggestion       הצעה לשיפור שעוד לא טופלה (accSuggestions)
--   tier_request     בקשה לשינוי מסלול (accSubscriptions)
--   area_miss        שמות אזור שלא זוהו בחיפוש - שורה אחת לכולם (הדוח החודשי, "שמות שלא זוהו")
--
-- כמו בשאר התורים: השורה אומרת מה מחכה ולמי, **בלי טלפון, מייל או תוכן**, וההחלטה
-- נעשית במסך הקיים של כל תור (docs/admin-inbox.md).
--
-- זמני היעד: בלעדיות ובקשת מסלול - יום (שניהם עוצרים סוכן/ת), הצעה ושם אזור -
-- שלושה ימים. ניתנים לשינוי ב"כללי זמן תגובה" (admin_sla_set).
--
-- הגופים הועתקו מהפרודקשן (md5 נבדק ב-19.12.2026: _admin_inbox_rows 46a9eed1...,
-- admin_inbox_notify_overdue 862debf9...), ונוספו רק ארבעת ה-union וארבע שורות when.
-- ===========================================================================

insert into public.admin_sla (kind, minutes) values
  ('ext_exclusivity', 1440),
  ('suggestion',      4320),
  ('tier_request',    1440),
  ('area_miss',       4320)
on conflict (kind) do nothing;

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

-- מה שכבר חרג ביום המיגרציה אינו "חדש" (כמו ב-20270719090000): בלי זה הסבב
-- הראשון היה שולח התראה על כל מה שהצטבר בארבעת התורים לפני שהם בתיבה.
insert into public.admin_inbox_alerts (kind, ref_id)
select r.kind, r.ref_id
  from public._admin_inbox_rows() r
  join public.admin_sla s on s.kind = r.kind
 where r.kind in ('ext_exclusivity', 'suggestion', 'tier_request', 'area_miss')
   and extract(epoch from now() - r.created_at) / 60 >= s.minutes
on conflict (kind, ref_id) do nothing;
