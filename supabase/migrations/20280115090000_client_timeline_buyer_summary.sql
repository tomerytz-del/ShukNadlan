-- ============================================================================
-- היסטוריית הקשר: סיכום השיחה בעמוד גם למחפשי דירה (תומר, 5.12.2026)
--
-- client_timeline (20280111090000) חיברה את סיכום השיחה (social_leads.payload.conversation_summary)
-- לליד רק דרך social_leads.lead_id. אצל מחפש/ת (kind = buyer) זה מזהה החיפוש ולא הליד, ולכן הסיכום
-- נשמר ולא הוצג. כאן - גם הליד שנולד מ"אני פונה" בביקוש הפתוח (external_ref + ערוץ) וגם ליד
-- שנקנה בחנות (store, origin_id). בביקוש הפתוח עצמו (scraped_leads, אנונימי) הסיכום לא מוצג:
-- רק אחרי שהליד אצל הסוכן/ת. שאר הפונקציה - העתק מלא, בלי שינוי.
-- docs/client-matching.md, "היסטוריית הקשר"; docs/social-leads.md.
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
    -- social-lead-intake שומרת את כל מה שנשלח ב-payload. כמה שורות יכולות להוביל לאותו ליד (הודעה
    -- ותגובה של אותו אדם) - האחרונה בלבד, אחרת הליד היה מוכפל ברשימה.
    -- שלוש דרכים מהפנייה בעמוד לליד: נכס ובעלים - social_leads.lead_id הוא הליד. מחפש/ת - שם
    -- lead_id הוא החיפוש (saved_searches.id), והליד נולד אחר כך: "אני פונה" בביקוש הפתוח יוצר ליד
    -- עם external_ref = zernio_id ואותו ערוץ (social_buyer_handover), וקנייה בחנות יוצרת ליד store
    -- עם origin_id = החיפוש (store_purchase_to_lead).
    left join lateral (
      select x.payload ->> 'conversation_summary' as summary from public.social_leads x
      where (x.lead_id = l.id
             or (l.lead_type = 'store' and x.lead_id = l.origin_id)
             or (x.zernio_id = l.external_ref and x.channel = l.source))
        and coalesce(x.payload ->> 'conversation_summary', '') <> ''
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

revoke all on function public.client_timeline(uuid) from public, anon, authenticated;
grant execute on function public.client_timeline(uuid) to authenticated;
