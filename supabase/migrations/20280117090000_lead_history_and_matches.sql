-- ============================================================================
-- "הלידים שלי" שלב 5: היסטוריה ומה שמתאים, בפרטי הליד (docs/lead-card.md)
--
-- החלטות תומר (5.12.2026):
--   * היסטוריה = יומן תוצאות + כל הקשר. כל לחיצה על "תוצאה" ו"מתי לחזור" נרשמת
--     (lead_outcomes), ולצדה - כמו בהיסטוריית הקשר של הלקוח/ה (client_timeline) -
--     פניות קודמות של אותו/ה פונה, היומן, הוואטסאפ שיצא והמיניסייט. השיחות נטענות
--     בדפדפן, כמו בכרטיס הלקוח/ה.
--   * מה שמתאים: בליד של מחפש/ת (או פנייה על נכס) - נכסים מתאימים משלושת המאגרים
--     (שלי, של המשרד ומה ששותף, ויד2/מדלן). בליד בעלים - לקוחות שמחפשים נכס כזה.
--
-- 1. lead_outcomes - יומן. נכתב רק ב-lead_apply_outcome וב-lead_set_next (העתק מלא
--    של lead_apply_outcome מ-20280105090000 ושל lead_set_next מ-20280108090000, ושורה נוספת בכל אחת). אין קריאה ישירה מהדפדפן:
--    הקריאה דרך הפונקציות למטה.
-- 2. _contact_timeline - הליבה המשותפת ל-client_timeline ול-lead_timeline, כדי
--    שלא יהיו שתי הגדרות של "מה גלוי": ליד נעול לא נכנס (הסקיל lead-card, כלל 1).
--    client_timeline מקבלת מכאן גם את התוצאות ואת משימות היומן של הלידים של אותו/ה
--    פונה (עד היום - רק היומן של הכרטיס).
-- 3. lead_timeline(lead) - רק ליד פתוח שהסוכן/ת רואה (agent_id או referred_by).
-- 4. lead_matches(lead) - client_property_match, מקור האמת לציון (הסקיל
--    client-matching), על כרטיס לקוח/ה שנבנה בזיכרון מהליד, ו-client_board_matches
--    ללוחות. בלי עיר וסוג עסקה - אין התאמות, אלא מה חסר: כרטיס בלי דרישות מתאים לכל
--    המאגר (שם, סעיף 1).
--    בליד בעלים - ההפך: נכס שנבנה בזיכרון מהליד, ואותו client_property_match מול
--    הלקוחות הפעילים. מה שהליד לא אמר אינו "אין": בלי תקציב בליד המחיר של הלקוח/ה
--    לא נבדק, ומאפייני החובה מוותרים (כמו במודעות הלוחות, client_board_matches).
--    כרטיס בלי עיר לא נספר כ"מחפש/ת כזה".
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. יומן התוצאות
-- ---------------------------------------------------------------------------
create table if not exists public.lead_outcomes (
  id         bigint generated always as identity primary key,
  lead_id    uuid not null references public.leads(id) on delete cascade,
  agent_id   uuid not null references public.agency_members(id) on delete cascade,
  kind       text not null check (kind in ('contacted', 'no_answer', 'callback', 'meeting', 'client', 'won', 'scheduled')),
  due_at     timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists lead_outcomes_lead_idx on public.lead_outcomes (lead_id, agent_id, created_at desc);

comment on table public.lead_outcomes is
  'יומן "תוצאה" ו"מתי לחזור" בליד (lead_apply_outcome, lead_set_next). דיווח עצמי, לא זמן תגובה. נקרא דרך lead_timeline / client_timeline בלבד. docs/lead-card.md, "היסטוריה".';

alter table public.lead_outcomes enable row level security;
revoke all on table public.lead_outcomes from anon, authenticated;
grant select, insert, update, delete on table public.lead_outcomes to service_role;

-- ---------------------------------------------------------------------------
-- 1א. הכתיבה ליומן - העתק מלא של שתי הפונקציות, עם שורת היומן
-- ---------------------------------------------------------------------------
create or replace function public.lead_apply_outcome(p_lead_id uuid, p_kind text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent uuid := public.current_agent_id();
  v_order text[] := array['new', 'contacted', 'meeting', 'won'];
  v_target text;
  v_cur public.lead_work%rowtype;
  v_stage text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_agenda boolean;
begin
  if v_agent is null then
    raise exception 'not_agent' using errcode = '42501';
  end if;
  if p_kind not in ('contacted', 'no_answer', 'callback', 'meeting', 'client', 'won') then
    raise exception 'bad_outcome' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leads l where l.id = p_lead_id) then
    raise exception 'lead_not_found' using errcode = 'P0002';
  end if;
  v_target := case p_kind when 'meeting' then 'meeting' when 'won' then 'won'
                          when 'no_answer' then null else 'contacted' end;
  v_agenda := public.agent_agenda_enabled(v_agent);

  select * into v_cur from public.lead_work where lead_id = p_lead_id and agent_id = v_agent for update;
  v_stage := coalesce(v_cur.stage, 'new');
  if v_target is not null
     and coalesce(array_position(v_order, v_target), 0) > coalesce(array_position(v_order, v_stage), 0) then
    v_stage := v_target;
  end if;
  if v_note is not null then
    v_note := to_char(now() at time zone 'Asia/Jerusalem', 'FMDD.FMMM') || ': ' || left(v_note, 500);
    v_note := right(coalesce(v_cur.note || chr(10), '') || v_note, 2000);
  else
    v_note := v_cur.note;
  end if;

  -- "בוצע" לפני כתיבת השלב: "נסגר" מפעיל את lead_work_final_stage, שהיה מבטל את
  -- אותן משימות קודם, והיומן היה סופר את השיחה שקרתה כ"בוטל"
  if p_kind in ('contacted', 'client', 'won') and v_agenda then
    perform public.lead_close_callbacks(p_lead_id, v_agent, 'done');
  end if;

  insert into public.lead_work as w (lead_id, agent_id, stage, note, attempts, last_attempt_at, next_action_at, updated_at)
  values (p_lead_id, v_agent, v_stage, v_note,
          case when p_kind = 'no_answer' then 1 else 0 end,
          case when p_kind = 'no_answer' then now() end,
          null, now())
  on conflict (lead_id, agent_id) do update
     set stage = excluded.stage,
         note = excluded.note,
         attempts = case when p_kind = 'no_answer' then least(w.attempts + 1, 99) else w.attempts end,
         last_attempt_at = case when p_kind = 'no_answer' then now() else w.last_attempt_at end,
         next_action_at = case when p_kind in ('contacted', 'client', 'won') and not v_agenda
                                    and not (w.stage = 'meeting' and p_kind = 'contacted')
                               then null else w.next_action_at end,
         updated_at = now();

  if p_kind in ('contacted', 'client', 'won') and v_agenda then
    -- גם כשלא נסגרה משימה: מועד שנכתב ישירות (לפני שדרוג מסלול) מתיישר ליומן
    perform public.lead_work_sync_next_action(p_lead_id, v_agent);
  end if;

  -- יומן התוצאות (היסטוריה בפרטי הליד, 20280117090000)
  insert into public.lead_outcomes (lead_id, agent_id, kind) values (p_lead_id, v_agent, p_kind);

  -- ‏agenda: הדפדפן בוחר לפיו בין טופס היומן לבורר המועד ב"פגישה" - אותו גייט, לא tier
  return (select to_jsonb(w) || jsonb_build_object('was', coalesce(v_cur.stage, 'new'), 'agenda', v_agenda)
            from public.lead_work w where w.lead_id = p_lead_id and w.agent_id = v_agent);
end;
$$;

revoke all on function public.lead_apply_outcome(uuid, text, text) from public, anon, authenticated;
grant execute on function public.lead_apply_outcome(uuid, text, text) to authenticated;

create or replace function public.lead_set_next(p_lead_id uuid, p_at timestamptz, p_title text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent uuid := public.current_agent_id();
  v_mode text;
begin
  if v_agent is null then
    raise exception 'not_agent' using errcode = '42501';
  end if;
  if p_at is null or p_at < now() - interval '5 minutes' or p_at > now() + interval '366 days' then
    raise exception 'bad_time' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leads l where l.id = p_lead_id) then
    raise exception 'lead_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.lead_work w
              where w.lead_id = p_lead_id and w.agent_id = v_agent
                and w.stage in ('won', 'not_relevant')) then
    raise exception 'final_stage' using errcode = '22023';
  end if;

  if public.agent_agenda_enabled(v_agent) then
    perform public.lead_close_callbacks(p_lead_id, v_agent, 'canceled');
    insert into public.agent_agenda_items (agent_id, lead_id, kind, source, priority, title, due_at)
    values (v_agent, p_lead_id, 'call', 'crm', 'normal',
            coalesce(nullif(left(btrim(coalesce(p_title, '')), 200), ''), 'לחזור לליד'), p_at);
    v_mode := 'agenda';
  else
    insert into public.lead_work as w (lead_id, agent_id, next_action_at)
    values (p_lead_id, v_agent, p_at)
    on conflict (lead_id, agent_id) do update set next_action_at = excluded.next_action_at, updated_at = now();
    v_mode := 'lead';
  end if;

  -- יומן התוצאות: התוצאה שנרשמה הרגע ופתחה את בורר המועד ("לחזור במועד", "לא ענה", ופגישה
  -- בלי יומן - applyLeadOutcome) מקבלת את המועד, ולא שורה שנייה
  update public.lead_outcomes o set due_at = p_at
   where o.id = (select x.id from public.lead_outcomes x
                  where x.lead_id = p_lead_id and x.agent_id = v_agent and x.kind in ('callback', 'no_answer', 'meeting')
                    and x.due_at is null and x.created_at > now() - interval '10 minutes'
                  order by x.created_at desc limit 1);
  if not found then
    insert into public.lead_outcomes (lead_id, agent_id, kind, due_at) values (p_lead_id, v_agent, 'scheduled', p_at);
  end if;

  return (select to_jsonb(w) || jsonb_build_object('mode', v_mode)
            from public.lead_work w where w.lead_id = p_lead_id and w.agent_id = v_agent);
end;
$$;

revoke all on function public.lead_set_next(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.lead_set_next(uuid, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. הליבה: כל המגע של סוכן/ת עם אדם, לפי הטלפון (client_phone_key), כרטיס
--    הלקוח/ה (אם יש) והליד (אם יש). פנימית בלבד - שתי העטיפות בודקות הרשאה.
-- ---------------------------------------------------------------------------
create or replace function public._contact_timeline(p_agent uuid, p_tail text, p_client_id uuid, p_lead_id uuid)
returns table (at timestamptz, kind text, source text, title text, detail text, extra jsonb)
language sql
stable
security definer
set search_path = public
as $$
  -- הלידים של אותו/ה פונה אצל הסוכן/ת: פתוחים בלבד (נעול היה אומר מי פנה בלי לשלם),
  -- בלי ליד שיחה (השיחות נטענות בדפדפן), והליד עצמו כשההיסטוריה היא שלו
  with lids as (
    select l.id from public.leads l
     where coalesce(p_tail, '') <> ''
       and (l.agent_id = p_agent or l.referred_by = p_agent)
       and l.status = 'unlocked'
       and l.lead_type <> 'call'
       and public.client_phone_key(coalesce(l.phone_e164, l.raw_phone)) = p_tail
    union
    select p_lead_id where p_lead_id is not null
  ), items as (
    -- היומן: של הכרטיס ושל הלידים (המשימה "לחזור לליד"), בלי המשימות האוטומטיות
    select i.id from public.agent_agenda_items i
     where i.agent_id = p_agent and i.auto_kind is null
       and (i.client_id = p_client_id or i.lead_id in (select id from lids))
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
    join lids on lids.id = l.id
    -- הליד שההיסטוריה שלו מוצגת אינו פריט בה
    where l.id is distinct from p_lead_id

    -- מה שהסוכן/ת סימן/ה ב"תוצאה" ו"מתי לחזור" (lead_outcomes)
    union all
    select o.created_at, 'outcome', o.kind, null, null, jsonb_build_object('due_at', o.due_at)
    from public.lead_outcomes o
    join lids on lids.id = o.lead_id
    where o.agent_id = p_agent

    -- לפי מתי נקבע, לא לפי המועד: פגישה בחודש הבא אינה "הקשר האחרון". המועד ב-extra.
    union all
    select i.created_at, 'agenda', i.kind, i.title, left(i.notes, 300),
           jsonb_build_object('due_at', i.due_at, 'client_response', i.client_response, 'feedback', i.client_feedback)
    from public.agent_agenda_items i
    where i.id in (select id from items)

    union all
    select coalesce(m.sent_at, m.created_at), 'wa_out', m.kind, i.title, null, null
    from public.agent_agenda_client_messages m
    join public.agent_agenda_items i on i.id = m.item_id
    -- noreply היא בדיקה פנימית שמתריעה לסוכן/ת, ולא הודעה ללקוח/ה
    where i.id in (select id from items) and m.status = 'sent' and m.kind <> 'noreply'

    -- כל שליחה של נכסים למיניסייט (אותו מיניסייט מקבל נכסים שוב ושוב), מקובצת לפי דקה
    union all
    select min(it.created_at), 'showcase', 'items', null, null, jsonb_build_object('count', count(*))
    from public.client_showcase_items it
    join public.client_showcases s on s.id = it.showcase_id
    where s.client_id = p_client_id and s.agent_id = p_agent
    group by s.id, date_trunc('minute', it.created_at)

    union all
    select sm.created_at, 'showcase', sm.author, null, left(sm.body, 600), null
    from public.client_showcase_messages sm
    join public.client_showcases s on s.id = sm.showcase_id
    where s.client_id = p_client_id and s.agent_id = p_agent
  ) t

  order by t.at desc
  limit 150
$$;

revoke all on function public._contact_timeline(uuid, text, uuid, uuid) from public, anon, authenticated;

comment on function public._contact_timeline(uuid, text, uuid, uuid) is
  'הליבה של client_timeline ו-lead_timeline: פניות (פתוחות), תוצאות, יומן, וואטסאפ שיצא ומיניסייט. בלי בדיקת הרשאה - רק דרך העטיפות.';

-- ---------------------------------------------------------------------------
-- 3. שתי העטיפות
-- ---------------------------------------------------------------------------
create or replace function public.client_timeline(p_client_id uuid)
returns table (at timestamptz, kind text, source text, title text, detail text, extra jsonb)
language sql
stable
security definer
set search_path = public
as $$
  -- רק כרטיס של הסוכן/ת (או שהופנה אליו/ה), ורק המגע שלו/ה
  select t.*
    from public.agent_clients ac
    cross join (select public.current_agent_id() as id) me
    cross join lateral public._contact_timeline(me.id, public.client_phone_key(ac.phone), ac.id, null) t
   where ac.id = p_client_id and me.id is not null
     and (ac.agent_id = me.id or ac.referred_by = me.id)
$$;

revoke all on function public.client_timeline(uuid) from public, anon, authenticated;
grant execute on function public.client_timeline(uuid) to authenticated;

-- כרטיס הלקוח/ה של אותו/ה פונה, אם כבר בקובץ (הטלפון לפי client_phone_key). אחד לשתי
-- הפונקציות, כדי שיהיה כלל אחד ל"אותו אדם".
create or replace function public._agent_client_by_phone(p_agent uuid, p_tail text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ac.id from public.agent_clients ac
   where p_tail <> '' and (ac.agent_id = p_agent or ac.referred_by = p_agent)
     and public.client_phone_key(ac.phone) = p_tail
   order by ac.updated_at desc limit 1
$$;

revoke all on function public._agent_client_by_phone(uuid, text) from public, anon, authenticated;

create or replace function public.lead_timeline(p_lead_id uuid)
returns table (at timestamptz, kind text, source text, title text, detail text, extra jsonb)
language sql
stable
security definer
set search_path = public
as $$
  with l as (
    select l.id, me.id as agent, public.client_phone_key(coalesce(l.phone_e164, l.raw_phone)) as tail
      from public.leads l, (select public.current_agent_id() as id) me
     where l.id = p_lead_id and me.id is not null
       and (l.agent_id = me.id or l.referred_by = me.id)
       and l.status = 'unlocked'
  )
  select t.*
    from l
    -- היומן והמיניסייט של הכרטיס, אם הפונה כבר בקובץ
    cross join lateral public._contact_timeline(l.agent, l.tail, public._agent_client_by_phone(l.agent, l.tail), l.id) t
$$;

revoke all on function public.lead_timeline(uuid) from public, anon, authenticated;
grant execute on function public.lead_timeline(uuid) to authenticated;

comment on function public.lead_timeline(uuid) is
  'היסטוריה בפרטי הליד: התוצאות שסומנו, פניות קודמות של אותו/ה פונה, היומן, הוואטסאפ והמיניסייט. רק ליד פתוח של הסוכן/ת. השיחות - בדפדפן.';

-- ---------------------------------------------------------------------------
-- 4. מה שמתאים לליד. סוג הנכס בכתיב של האתר - board_listing_site_type
--    (20271120130000), אותה המרה של מודעות הלוחות ("בית פרטי" -> "בית פרטי/קוטג'").
-- ---------------------------------------------------------------------------
create or replace function public.lead_matches(p_lead_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agent   public.agency_members%rowtype;
  l         public.leads%rowtype;
  v_owner   boolean;
  v_client  uuid;
  v_city    text;
  v_deal    text;
  v_type    text;
  v_cat     text;
  v_min_r   numeric;
  v_max_r   numeric;
  v_min_p   numeric;
  v_max_p   numeric;
  v_hood    uuid;
  v_excl    uuid;
  v_from    text := 'lead';
  v_missing text[] := '{}';
  v_cities  text[];
  v_types   text[];
  v_c       public.agent_clients;
  v_p       public.properties;
  v_total   int;
  v_items   jsonb;
  v_office  int;
  ss        record;
  pr        record;
begin
  select * into v_agent from public.agency_members where id = public.current_agent_id();
  if not found then
    return null;
  end if;
  select * into l from public.leads
   where id = p_lead_id and (agent_id = v_agent.id or referred_by = v_agent.id) and status = 'unlocked';
  if not found then
    return null;   -- לא הליד שלך, או נעול: אותה תשובה
  end if;

  v_owner  := l.lead_type = 'owner_inbound';
  v_client := public._agent_client_by_phone(v_agent.id, public.client_phone_key(coalesce(l.phone_e164, l.raw_phone)));
  v_city   := nullif(btrim(coalesce(l.city, '')), '');
  v_deal   := case when l.deal_type in ('sale', 'rent') then l.deal_type end;
  v_type   := public.board_listing_site_type(l.property_type);
  v_hood   := l.neighborhood_id;
  v_min_r  := l.rooms;
  v_max_p  := l.budget;

  if l.lead_type = 'store' and l.origin_id is null then
    return null;   -- ליד מהחנות בלי חיפוש שמור: אין לפי מה להתאים
  end if;
  if not v_owner then
    -- נקנה בחנות: הקריטריונים של החיפוש
    if l.lead_type = 'store' and l.origin_id is not null then
      select s.* into ss from public.saved_searches s where s.id = l.origin_id;
      if found then
        v_from := 'search';
        -- כל הערים והסוגים שבחיפוש, לא רק הראשון
        v_cities := array(select distinct btrim(c) from unnest(ss.cities) c where btrim(coalesce(c, '')) <> '');
        v_types := array(select distinct t from (select public.board_listing_site_type(x) as t from unnest(ss.property_types) x) y
                          where t is not null);
        v_city := coalesce(v_cities[1], v_city);
        v_deal := coalesce(case when ss.deal_type in ('sale', 'rent') then ss.deal_type end, v_deal);
        v_type := coalesce(v_types[1], v_type);
        v_min_r := coalesce(ss.min_rooms, v_min_r);
        v_max_r := ss.max_rooms;
        v_min_p := ss.min_price;
        v_max_p := coalesce(ss.max_price, v_max_p);
        v_cat := nullif(ss.category, '');
      else
        return null;   -- נקנה ממאגר אחר (משכנתאות, RSS): אין כאן חיפוש של נכס
      end if;
    -- פנייה על נכס: נכסים דומים לו (אותה עיר, עסקה וסוג, חדר אחד לכל כיוון, עד מחירו)
    elsif l.property_id is not null then
      select p.* into pr from public.properties p where p.id = l.property_id;
      if found then
        v_from := 'property';
        v_excl := pr.id;
        v_city := coalesce(nullif(btrim(coalesce(pr.city, '')), ''), v_city);
        v_deal := coalesce(case when pr.deal_type in ('sale', 'rent') then pr.deal_type end, v_deal);
        v_type := coalesce(pr.property_type, v_type);
        v_cat := pr.category;
        v_min_r := case when pr.rooms is not null then greatest(pr.rooms - 1, 1) end;
        v_max_r := case when pr.rooms is not null then pr.rooms + 1 end;
        v_max_p := coalesce(pr.price_total, pr.price);
        v_hood := coalesce(pr.neighborhood_id, v_hood);
      end if;
    end if;
  end if;

  -- בלי עיר או עסקה אין התאמות, אלא מה חסר: כרטיס בלי דרישות מתאים לכל המאגר
  if v_city is null then v_missing := v_missing || 'city'::text; end if;
  if v_deal is null then v_missing := v_missing || 'deal_type'::text; end if;
  if cardinality(v_missing) > 0 then
    return jsonb_build_object('kind', case when v_owner then 'clients' else 'properties' end,
      'missing', to_jsonb(v_missing), 'client_id', v_client, 'from', v_from);
  end if;
  -- הקטגוריה: מה שידוע, ואחרת הנפוצה לסוג הזה באתר
  v_cat := coalesce(v_cat, (select p.category from public.properties p where p.property_type = v_type and p.status = 'active'
                             group by 1 order by count(*) desc limit 1), 'residential');

  -- ---------- ליד בעלים: לקוחות שמחפשים נכס כזה ----------
  if v_owner then
    -- הנכס בזיכרון, בשביל client_property_match. לא נשמר ולא נכתב.
    v_p := jsonb_populate_record(null::public.properties, jsonb_build_object(
      'agent_id', v_agent.id, 'agency_id', v_agent.agency_id, 'status', 'active', 'share_level', 'office',
      'deal_type', v_deal, 'category', v_cat, 'city', v_city, 'property_type', v_type,
      'rooms', l.rooms, 'price', l.budget, 'neighborhood_id', v_hood));

    with fit as (
      select ac.id, ac.agent_id, ac.share_level, ac.full_name, ac.property_types, ac.min_rooms, ac.max_rooms,
             ac.max_price, ac.updated_at
        from public.agent_clients ac
        -- בלי תקציב בליד, המחיר של הלקוח/ה לא נבדק (נכס בלי מחיר נפסל במנוע)
        -- וכך גם הסוג: ליד בלי סוג נכס אינו "סוג אחר"
        cross join lateral public.client_property_match(
          jsonb_populate_record(ac,
            case when l.budget is null then '{"min_price": null, "max_price": null}'::jsonb else '{}'::jsonb end
            || case when v_type is null then '{"property_types": []}'::jsonb else '{}'::jsonb end),
          v_p, coalesce(ac.required_features, '{}'::text[])) m
       where ac.status = 'active' and ac.client_kind = 'seeker'
         and ac.id is distinct from v_client   -- הפונה עצמו/ה, אם כבר בקובץ
         and (ac.agent_id = v_agent.id or (v_agent.agency_id is not null and ac.agency_id = v_agent.agency_id))
         -- כרטיס בלי עיר מתאים לכל נכס - לא נספר כ"מחפש/ת כזה"
         and cardinality(ac.cities) > 0
         and m.score >= 50
    )
    select count(*) filter (where f.agent_id = v_agent.id),
           count(*) filter (where f.agent_id <> v_agent.id and f.share_level in ('office', 'network')),
           (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.full_name, 'property_types', t.property_types,
                      'min_rooms', t.min_rooms, 'max_rooms', t.max_rooms, 'max_price', t.max_price)), '[]'::jsonb)
              from (select * from fit where fit.agent_id = v_agent.id order by fit.updated_at desc limit 5) t)
      into v_total, v_office, v_items
      from fit f;

    return jsonb_build_object('kind', 'clients', 'missing', '[]'::jsonb, 'client_id', v_client,
      'criteria', jsonb_build_object('city', v_city, 'deal_type', v_deal, 'property_type', v_type,
                                     'rooms', l.rooms, 'price', l.budget),
      'total', v_total, 'office_total', v_office, 'items', v_items);
  end if;

  -- ---------- ליד של מחפש/ת: נכסים מתאימים ----------
  -- כרטיס לקוח/ה בזיכרון, בשביל client_property_match. id = הליד: לא נשמר ולא נכתב.
  v_c := jsonb_populate_record(null::public.agent_clients, jsonb_build_object(
    'id', l.id, 'agent_id', v_agent.id, 'agency_id', v_agent.agency_id,
    'client_kind', 'seeker', 'status', 'active', 'share_level', 'office',
    'deal_type', v_deal, 'category', v_cat,
    'cities', to_jsonb(coalesce(nullif(v_cities, '{}'), array[v_city])),
    'property_types', to_jsonb(coalesce(nullif(v_types, '{}'), case when v_type is null then '{}'::text[] else array[v_type] end)),
    'min_rooms', v_min_r, 'max_rooms', v_max_r, 'min_price', v_min_p, 'max_price', v_max_p,
    'neighborhood_id', v_hood,
    'required_features', '[]'::jsonb, 'preferred_features', '[]'::jsonb, 'required_directions', '[]'::jsonb));

  -- המאגרים: שלי ושל המשרד, ומה ששותף עם המשרד - כמו match_properties_for_client.
  -- הסטטוס (רק פעיל) נבדק במנוע.
  with pool as (
    select p.id as pid, case when p.agent_id = v_agent.id then 'own' else 'agency' end as src
      from public.properties p
     where p.agent_id = v_agent.id or (v_agent.agency_id is not null and p.agency_id = v_agent.agency_id)
    union all
    select ps.property_id, 'shared'
      from public.property_shares ps
     where v_agent.agency_id is not null and ps.shared_with_agency_id = v_agent.agency_id
  ), scored as (
    select p.id, pool.src, m.score, m.reasons, p.title, coalesce(p.price_total, p.price) as price, p.rooms,
           p.city, p.street, p.property_type, p.images[1] as image, p.is_promoted, p.created_at
      from pool
      join public.properties p on p.id = pool.pid
      cross join lateral public.client_property_match(v_c, p) m
     where m.score >= 50 and p.id is distinct from v_excl
  )
  select count(*),
         coalesce((select jsonb_agg(to_jsonb(s2) - 'is_promoted' - 'created_at')
                     from (select * from scored order by score desc, is_promoted desc, created_at desc limit 5) s2), '[]'::jsonb)
    into v_total, v_items
    from scored;

  return jsonb_build_object('kind', 'properties', 'missing', '[]'::jsonb, 'client_id', v_client, 'from', v_from,
    'criteria', jsonb_build_object('city', array_to_string(v_c.cities, ', '), 'deal_type', v_deal,
                                   'property_type', nullif(array_to_string(v_c.property_types, ', '), ''),
                                   'min_rooms', v_min_r, 'max_rooms', v_max_r, 'max_price', v_max_p),
    'total', v_total, 'items', v_items,
    -- המאגר השלישי (יד2 / מדלן): אותו מנוע, אותו כרטיס
    'board', public.client_board_matches(v_c, 3, '{}'::text[]));
end;
$$;

revoke all on function public.lead_matches(uuid) from public, anon, authenticated;
grant execute on function public.lead_matches(uuid) to authenticated;

comment on function public.lead_matches(uuid) is
  'מה שמתאים לליד פתוח של הסוכן/ת: בליד מחפש/ת או פנייה על נכס - נכסים (שלי, משרד, שותפו, ויד2/מדלן) דרך client_property_match על כרטיס בזיכרון; בליד בעלים - לקוחות שמחפשים, דרך אותו מנוע על נכס בזיכרון. בלי עיר או עסקה - missing. קריאה בלבד.';

-- ---------------------------------------------------------------------------
-- 5. "מה חדש": טיוטה בלבד, עולה לסוכנים רק באישור של תומר (הסקיל whats-new)
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'lead-history-matches',
  'היסטוריה והתאמות בפרטי הליד',
  E'בפרטי ליד שפתחת יש עכשיו שני חלקים חדשים:\n\n• היסטוריה: כל מה שקרה עם הפונה - התוצאות שסימנת ב"תוצאה", פניות קודמות מאותו טלפון, שיחות, פגישות ווואטסאפ\n• נכסים שמתאימים: לליד של מחפש/ת - נכסים שלך, של המשרד, בשת״פ ומודעות מיד 2 ומדלן\n• לקוחות שמחפשים נכס כזה: לליד של בעלים - מי מהלקוחות שלך מתאים/ה, וכמה עוד יש במשרד\n\nאיפה: "הלידים שלי" ← ליד ← "פרטים"',
  'all',
  'accLeads');
