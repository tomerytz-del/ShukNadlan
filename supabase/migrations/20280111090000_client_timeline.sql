-- ============================================================================
-- היסטוריית הקשר בכרטיס הלקוח/ה: כל הפניות והמגע, מכל הערוצים, ברשימה אחת
--
-- השיחות נטענות בדפדפן כמו היום (loadClientCalls, עם ההקלטה, התמלול והמנטור). הפונקציה הזו
-- מחזירה את **כל השאר**, עם המקור של כל פריט:
--   lead      - פנייה (אתר, פייסבוק/אינסטגרם דרך social-lead-intake, מודעות מטא, יד2/מדלן,
--               קבוצות פייסבוק, הזנה ידנית). לפי הטלפון, כי ל-leads אין client_id. בפנייה
--               מהעמוד - גם סיכום השיחה (social_leads.payload.conversation_summary).
--               רק ליד פתוח (נעול היה אומר מי פנה בלי לשלם). ליד שיחה (lead_type = 'call') לא
--               כאן - השיחות נטענות בדפדפן תמיד, עם ההקלטה.
--   agenda    - פגישה או משימה ביומן עם הלקוח/ה (לא משימות אוטומטיות).
--   wa_out    - הודעה שיצאה ללקוח/ה בוואטסאפ מהמערכת (אישור פגישה, תזכורת, משוב).
--   showcase  - נכסים שנשלחו במיניסייט (כל שליחה), והודעות בו (מהלקוח/ה או מהסוכן/ת).
--   פגישה ביומן מתוארכת לפי מתי נקבעה (המועד ב-extra.due_at), כדי שפגישה עתידית לא תעמוד בראש.
--
-- **מה שהסוכן/ת רואה, ולא יותר:** רק כרטיס שלו/ה (או שהופנה אליו/ה), ורק המגע **שלו/ה** עם
-- הלקוח/ה (agent_id = current_agent_id(), כמו loadClientCalls). הטלפון עצמו לא יוצא, וההודעה
-- נלקחת מ-leads_masked (הסקיל lead-card, כלל 1).
-- docs/client-matching.md, "היסטוריית הקשר".
-- ============================================================================
create or replace function public.client_timeline(p_client_id uuid)
returns table (at timestamptz, kind text, source text, title text, detail text, extra jsonb)
language sql
stable
security definer
set search_path = public
as $$
  -- הטלפון לפי client_phone_key, כמו בדיקת הכפילות של הלקוחות (972, 0 חסר). '' כשהמספר קצר.
  with c as (
    select ac.id, me.id as agent_id, public.client_phone_key(ac.phone) as tail
    from public.agent_clients ac, (select public.current_agent_id() as id) me
    where ac.id = p_client_id and me.id is not null
      and (ac.agent_id = me.id or ac.referred_by = me.id)
  )
  select t.* from (
    -- רק ליד פתוח: ליד נעול בהיסטוריה של לקוח/ה מוכר/ת היה אומר מי פנה, בלי לשלם עליו (הסקיל
    -- lead-card, כלל 1). ההודעה מ-leads_masked, שם מוגדר מה גלוי בליד.
    select l.created_at as at, 'lead'::text as kind, coalesce(l.source, l.lead_type) as source,
           null::text as title, left(lm.display_message, 1600) as detail,
           jsonb_build_object('summary', nullif(translate(left(sl.summary, 600), '–—', '--'), '')) as extra
    from public.leads l
    join public.leads_masked lm on lm.id = l.id
    -- סיכום השיחה בעמוד (פייסבוק/אינסטגרם) - Grok שולח אותו ב-conversation_summary, ו-
    -- social-lead-intake שומרת את כל מה שנשלח ב-payload.
    -- lead_id אינו ייחודי שם (הודעה ותגובה של אותו אדם מגיעות לאותו ליד) - האחרון בלבד, אחרת
    -- הליד היה מוכפל ברשימה.
    left join lateral (
      select x.payload ->> 'conversation_summary' as summary from public.social_leads x
      where x.lead_id = l.id and coalesce(x.payload ->> 'conversation_summary', '') <> ''
      order by x.received_at desc limit 1
    ) sl on true
    cross join c
    where (l.agent_id = c.agent_id or l.referred_by = c.agent_id)
      and l.status = 'unlocked'
      and c.tail <> ''
      and l.lead_type <> 'call'
      and public.client_phone_key(coalesce(l.phone_e164, l.raw_phone)) = c.tail

    -- לפי מתי נקבע, לא לפי המועד: פגישה בחודש הבא אינה "הקשר האחרון". המועד ב-extra.
    union all
    select i.created_at, 'agenda', i.kind, i.title, left(i.notes, 300),
           jsonb_build_object('due_at', i.due_at, 'client_response', i.client_response, 'feedback', i.client_feedback)
    from public.agent_agenda_items i, c
    where i.client_id = c.id and i.agent_id = c.agent_id and i.auto_kind is null

    union all
    select coalesce(m.sent_at, m.created_at), 'wa_out', m.kind, i.title, null, null
    from public.agent_agenda_client_messages m
    join public.agent_agenda_items i on i.id = m.item_id, c
    -- noreply היא בדיקה פנימית שמתריעה לסוכן/ת, ולא הודעה ללקוח/ה
    where i.client_id = c.id and i.agent_id = c.agent_id and m.status = 'sent' and m.kind <> 'noreply'

    -- כל שליחה של נכסים למיניסייט (אותו מיניסייט מקבל נכסים שוב ושוב), מקובצת לפי דקה
    union all
    select min(it.created_at), 'showcase', 'items', null, null, jsonb_build_object('count', count(*))
    from public.client_showcase_items it
    join public.client_showcases s on s.id = it.showcase_id, c
    where s.client_id = c.id and s.agent_id = c.agent_id
    group by s.id, date_trunc('minute', it.created_at)

    union all
    select sm.created_at, 'showcase', sm.author, null, left(sm.body, 600), null
    from public.client_showcase_messages sm
    join public.client_showcases s on s.id = sm.showcase_id, c
    where s.client_id = c.id and s.agent_id = c.agent_id
  ) t
  order by t.at desc
  limit 150
$$;

-- הסיכום לפי הליד: בלי האינדקס כל ליד בהיסטוריה סורק את כל social_leads
create index if not exists social_leads_lead_id_idx
  on public.social_leads (lead_id, received_at desc) where lead_id is not null;

revoke all on function public.client_timeline(uuid) from public, anon, authenticated;
grant execute on function public.client_timeline(uuid) to authenticated;

comment on function public.client_timeline(uuid) is
  'היסטוריית הקשר של הסוכן/ת הנוכחי/ת עם לקוח/ה: פניות מכל המקורות (לפי טלפון), יומן, הודעות שיצאו ומיניסייט. בלי השיחות (נטענות בדפדפן). ליד נעול - בלי ההודעה.';
