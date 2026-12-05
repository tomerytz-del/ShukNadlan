-- ============================================================================
-- היסטוריית הקשר בכרטיס הלקוח/ה: כל הפניות והמגע, מכל הערוצים, ברשימה אחת
--
-- השיחות נטענות בדפדפן כמו היום (loadClientCalls, עם ההקלטה, התמלול והמנטור). הפונקציה הזו
-- מחזירה את **כל השאר**, עם המקור של כל פריט:
--   lead      - פנייה (אתר, פייסבוק/אינסטגרם דרך social-lead-intake, מודעות מטא, יד2/מדלן,
--               קבוצות פייסבוק, הזנה ידנית). לפי הטלפון, כי ל-leads אין client_id. בפנייה
--               מהעמוד - גם סיכום השיחה (social_leads.payload.conversation_summary).
--               ליד שיחה (lead_type = 'call') לא כאן - הוא כבר מוצג כשיחה.
--   agenda    - פגישה או משימה ביומן עם הלקוח/ה (לא משימות אוטומטיות).
--   wa_out    - הודעה שיצאה ללקוח/ה בוואטסאפ מהמערכת (אישור פגישה, תזכורת, משוב).
--   showcase  - מיניסייט שנשלח, והודעות בו (מהלקוח/ה או מהסוכן/ת).
--
-- **מה שהסוכן/ת רואה, ולא יותר:** רק כרטיס שלו/ה (או שהופנה אליו/ה), ורק המגע **שלו/ה** עם
-- הלקוח/ה (agent_id = current_agent_id(), כמו loadClientCalls). הטלפון עצמו לא יוצא; ההודעה של
-- ליד נעול יוצאת null, כמו ב-leads_masked (הסקיל lead-card, כלל 1).
-- docs/client-matching.md, "היסטוריית הקשר".
-- ============================================================================
create or replace function public.client_timeline(p_client_id uuid)
returns table (at timestamptz, kind text, source text, title text, detail text, ref_id uuid, extra jsonb)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select public.current_agent_id() as id
  ), c as (
    select ac.id, right(regexp_replace(coalesce(ac.phone, ''), '\D', '', 'g'), 9) as tail
    from public.agent_clients ac, me
    where ac.id = p_client_id and me.id is not null
      and (ac.agent_id = me.id or ac.referred_by = me.id)
  )
  select t.* from (
    select l.created_at as at, 'lead'::text as kind, coalesce(l.source, l.lead_type) as source,
           l.lead_type as title,
           case when l.status = 'unlocked' then left(l.raw_message, 1600) end as detail,
           l.id as ref_id,
           jsonb_build_object('property_id', l.property_id, 'locked', l.status <> 'unlocked', 'deal_type', l.deal_type,
             'summary', case when l.status = 'unlocked'
               then nullif(translate(left(sl.payload ->> 'conversation_summary', 600), '–—', '--'), '') end) as extra
    from public.leads l
    -- סיכום השיחה בעמוד (פייסבוק/אינסטגרם) - Grok שולח אותו ב-conversation_summary, ו-
    -- social-lead-intake שומרת את כל מה שנשלח ב-payload. גלוי רק בליד פתוח, כמו ההודעה.
    left join public.social_leads sl on sl.lead_id = l.id
    cross join c cross join me
    where (l.agent_id = me.id or l.referred_by = me.id)
      and length(c.tail) = 9
      and l.lead_type <> 'call'
      and right(regexp_replace(coalesce(l.phone_e164, l.raw_phone, ''), '\D', '', 'g'), 9) = c.tail

    union all
    select coalesce(i.due_at, i.created_at), 'agenda', i.kind, i.title, left(i.notes, 300), i.id,
           jsonb_build_object('status', i.status, 'client_response', i.client_response, 'feedback', left(i.client_feedback, 300))
    from public.agent_agenda_items i, c, me
    where i.client_id = c.id and i.agent_id = me.id and i.auto_kind is null

    union all
    select coalesce(m.sent_at, m.created_at), 'wa_out', m.kind, i.title, null, i.id, jsonb_build_object('mode', m.mode)
    from public.agent_agenda_client_messages m
    join public.agent_agenda_items i on i.id = m.item_id, c, me
    where i.client_id = c.id and i.agent_id = me.id and m.status = 'sent'

    union all
    select s.created_at, 'showcase', 'sent', null, null, s.id, jsonb_build_object('views', s.view_count)
    from public.client_showcases s, c, me
    where s.client_id = c.id and s.agent_id = me.id

    union all
    select sm.created_at, 'showcase', sm.author, null, left(sm.body, 600), s.id, null
    from public.client_showcase_messages sm
    join public.client_showcases s on s.id = sm.showcase_id, c, me
    where s.client_id = c.id and s.agent_id = me.id
  ) t
  order by t.at desc
  limit 150
$$;

revoke all on function public.client_timeline(uuid) from public, anon, authenticated;
grant execute on function public.client_timeline(uuid) to authenticated;

comment on function public.client_timeline(uuid) is
  'היסטוריית הקשר של הסוכן/ת הנוכחי/ת עם לקוח/ה: פניות מכל המקורות (לפי טלפון), יומן, הודעות שיצאו ומיניסייט. בלי השיחות (נטענות בדפדפן). ליד נעול - בלי ההודעה.';
