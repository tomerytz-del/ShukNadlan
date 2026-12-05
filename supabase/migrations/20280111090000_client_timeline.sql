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
--   showcase  - נכסים שנשלחו במיניסייט (כל שליחה), והודעות בו (מהלקוח/ה או מהסוכן/ת).
--   פגישה ביומן מתוארכת לפי מתי נקבעה (המועד ב-extra.due_at), כדי שפגישה עתידית לא תעמוד בראש.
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
               then nullif(translate(left(sl.summary, 600), '–—', '--'), '') end) as extra
    from public.leads l
    -- סיכום השיחה בעמוד (פייסבוק/אינסטגרם) - Grok שולח אותו ב-conversation_summary, ו-
    -- social-lead-intake שומרת את כל מה שנשלח ב-payload. גלוי רק בליד פתוח, כמו ההודעה.
    -- lead_id אינו ייחודי שם (הודעה ותגובה של אותו אדם מגיעות לאותו ליד) - האחרון בלבד, אחרת
    -- הליד היה מוכפל ברשימה.
    left join lateral (
      select x.payload ->> 'conversation_summary' as summary from public.social_leads x
      where x.lead_id = l.id and coalesce(x.payload ->> 'conversation_summary', '') <> ''
      order by x.received_at desc limit 1
    ) sl on true
    cross join c cross join me
    where (l.agent_id = me.id or l.referred_by = me.id)
      and length(c.tail) = 9
      and l.lead_type <> 'call'
      and right(regexp_replace(coalesce(l.phone_e164, l.raw_phone, ''), '\D', '', 'g'), 9) = c.tail

    -- לפי מתי נקבע, לא לפי המועד: פגישה בחודש הבא אינה "הקשר האחרון". המועד ב-extra.
    union all
    select i.created_at, 'agenda', i.kind, i.title, left(i.notes, 300), i.id,
           jsonb_build_object('status', i.status, 'due_at', i.due_at, 'client_response', i.client_response, 'feedback', i.client_feedback)
    from public.agent_agenda_items i, c, me
    where i.client_id = c.id and i.agent_id = me.id and i.auto_kind is null

    union all
    select coalesce(m.sent_at, m.created_at), 'wa_out', m.kind, i.title, null, i.id, jsonb_build_object('mode', m.mode)
    from public.agent_agenda_client_messages m
    join public.agent_agenda_items i on i.id = m.item_id, c, me
    -- noreply היא בדיקה פנימית שמתריעה לסוכן/ת, ולא הודעה ללקוח/ה
    where i.client_id = c.id and i.agent_id = me.id and m.status = 'sent' and m.kind <> 'noreply'

    -- כל שליחה של נכסים למיניסייט (אותו מיניסייט מקבל נכסים שוב ושוב), מקובצת לפי דקה
    union all
    select min(it.created_at), 'showcase', 'items', null, null, s.id,
           jsonb_build_object('count', count(*), 'views', max(s.view_count))
    from public.client_showcase_items it
    join public.client_showcases s on s.id = it.showcase_id, c, me
    where s.client_id = c.id and s.agent_id = me.id
    group by s.id, date_trunc('minute', it.created_at)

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
