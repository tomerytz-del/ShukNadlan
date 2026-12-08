-- ============================================================================
-- שער מענה לסיבוב לידי הלוח: 5 לידים ב-14 יום בלי מענה
--
-- ## ההחלטה (תומר, 4.12.2026)
-- כש-board_rr_enabled דלוק, לדלג על סוכן/ת שקיבל/ה 5 לידי יד2 או מדלן
-- ב-14 הימים האחרונים ולא הגיב/ה על אף אחד מהם. מנהל/ת הפלטפורמה
-- נשאר/ת בסיבוב, בלי החרגה.
-- board_rr_enabled נשאר 0. השער נקרא רק בענף הדלוק של
-- scraped_lead_pick_agent, ולכן הערך 5 אינו משנה בחירה כל עוד הסיבוב כבוי.
--
-- ## מה נחשב מענה
-- first_response_at לבדו נכתב מלחיצה על חיוג או וואטסאפ בכרטיס, ומשיחה
-- שמסומנת כנענתה. סוכן/ת שסימן/ה שלב, כתב/ה הערה, או ששיחה נקשרה לליד
-- בלי שהחותמת נכתבה היה נחשב/ת "בלי מענה" ונזרק/ת מהסבב. לכן מענה הוא
-- אחד מאלה, על אותו ליד ואותו/ה סוכן/ת:
--   * leads.first_response_at
--   * lead_work.stage שאינו new, או הערה לא ריקה
--   * agent_calls עם lead_id של הליד
-- יומן whatsapp_messages אינו מקושר לליד, ולכן אינו אות. לחיצת הוואטסאפ
-- בכרטיס כן, כי היא כותבת first_response_at. leads.status של ליד לוח
-- נולד unlocked, ולכן שינוי סטטוס שם אינו האות.
-- חלון 14 הימים קבוע בפונקציה, כמו קודם. המפתח board_rr_noresp_gate
-- הוא מספר הלידים (5), לא הימים.
--
-- אין תזכורת ואין סוג התראה חדש. אידמפוטנטית. service_role בלבד.
-- docs/scraped-leads.md
-- ============================================================================

insert into public.pricing_config (key, value, description) values
  ('board_rr_noresp_gate', 5,
   'כשהסיבוב דלוק: לדלג על סוכן/ת עם לפחות כך וכך לידי יד2 או מדלן ב-14 הימים האחרונים ובלי מענה על אף אחד מהם. מענה הוא first_response_at, שלב טיפול שאינו חדש, הערה, או שיחה שמשויכת לליד. 0 כבוי. לא פועל כש-board_rr_enabled כבוי.')
on conflict (key) do update
  set value = excluded.value,
      description = excluded.description
  where public.pricing_config.value is distinct from excluded.value
     or public.pricing_config.description is distinct from excluded.description;

create or replace function public.scraped_lead_pick_agent(
  p_id uuid,
  p_city_id uuid,
  p_deal text,
  p_type text
)
returns table (agent_id uuid, agency_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rr   int;
  v_cap  int;
  v_band int;
  v_gate int;
  v_day  timestamptz;
begin
  v_rr := coalesce((select c.value::int from public.pricing_config c
                     where c.key = 'board_rr_enabled'), 0);
  -- רק 1 מדליק. 0, וכל ערך אחר, הוא העתק של הבחירה שהייתה בתוך scraped_lead_add.
  if v_rr is distinct from 1 then
    return query
    select h.agent_id, m.agency_id
      from public.scraped_lead_matches(p_id) h
      join public.agency_members m on m.id = h.agent_id
     where m.active
       and public.agent_works_city(m.id, p_city_id)
       and public.agent_handles_type(m.id, p_type, p_deal)
     order by h.score desc, m.id
     limit 1;
    return;
  end if;

  v_cap := coalesce((select c.value::int from public.pricing_config c
                      where c.key = 'board_rr_agent_daily_cap'), 1);
  if v_cap < 0 then
    v_cap := 1;
  end if;
  v_band := coalesce((select c.value::int from public.pricing_config c
                       where c.key = 'board_rr_score_band'), 0);
  if v_band < 0 then
    v_band := 0;
  end if;
  -- מענה לליד לוח (4.12.2026): first_response_at לבדו מפספס שלב
  -- והערה בכרטיס, ושיחה שמשויכת לליד. הודעת וואטסאפ מהכפתור בכרטיס
  -- כותבת first_response_at. יומן הוואטסאפ אינו מקושר לליד, ולכן אינו
  -- נספר. leads.status של ליד לוח נולד unlocked, ולכן אינו מענה.
  -- השער רץ רק בענף של board_rr_enabled = 1.
  v_gate := coalesce((select c.value::int from public.pricing_config c
                       where c.key = 'board_rr_noresp_gate'), 0);
  if v_gate < 0 then
    v_gate := 0;
  end if;
  v_day := date_trunc('day', pg_catalog.now() at time zone 'Asia/Jerusalem')
           at time zone 'Asia/Jerusalem';

  return query
  with cand as (
    select h.agent_id, m.agency_id, h.score,
           max(h.score) over () as top_score
      from public.scraped_lead_matches(p_id) h
      join public.agency_members m on m.id = h.agent_id
     where m.active
       and public.agent_works_city(m.id, p_city_id)
       and public.agent_handles_type(m.id, p_type, p_deal)
  ),
  banded as (
    select c.agent_id, c.agency_id, c.score,
           case
             -- רוחב 0: כל ציון הוא רצועה. רוחב N: מרחק 0..N מהגבוה הוא
             -- רצועה 0, ואחר כך N+1..2N+1. החלוקה ב-(N+1): הנוסח
             -- (top - score - 1) / N נותן ברוחב 1 את -1 לגבוה ו-0 לבא
             -- אחריו, והרצועה הראשונה נשארת שוויון מדויק.
             when v_band = 0
               then dense_rank() over (order by c.score desc) - 1
             else (c.top_score - c.score) / (v_band + 1)
           end as band
      from cand c
  ),
  hist as (
    select l.agent_id,
           count(*) filter (where l.created_at >= v_day)::int as n_today,
           max(l.created_at) as last_at,
           count(*) filter (
             where l.created_at >= pg_catalog.now() - interval '14 days')::int as n_14,
           count(*) filter (
             where l.created_at >= pg_catalog.now() - interval '14 days'
               and (
                 l.first_response_at is not null
                 or exists (
                   select 1 from public.lead_work w
                    where w.lead_id = l.id
                      and w.agent_id = l.agent_id
                      and (
                        w.stage is distinct from 'new'
                        or nullif(btrim(w.note), '') is not null
                      )
                 )
                 or exists (
                   select 1 from public.agent_calls c
                    where c.lead_id = l.id
                      and c.agent_id = l.agent_id
                 )
               ))::int as n_resp
      from public.leads l
     where l.source in ('yad2', 'madlan')
       and l.agent_id in (select b.agent_id from banded b)
     group by l.agent_id
  ),
  kept as (
    select b.agent_id, b.agency_id, b.band, h.last_at
      from banded b
      left join hist h on h.agent_id = b.agent_id
     where coalesce(h.n_today, 0) < v_cap
       and (
         v_gate = 0
         or coalesce(h.n_14, 0) < v_gate
         or coalesce(h.n_resp, 0) > 0
       )
  )
  select k.agent_id, k.agency_id
    from kept k
   where k.band = (select min(k2.band) from kept k2)
   order by k.last_at asc nulls first, k.agent_id
   limit 1;
end $$;


comment on function public.scraped_lead_pick_agent(uuid, uuid, text, text) is
  'בחירת סוכן/ת לליד מודעה מיד2 או ממדלן. board_rr_enabled אינו 1: הציון הגבוה, ואז ה-uuid הנמוך. דלוק: רצועת ציון, תקרה יומית, ושער מענה (board_rr_noresp_gate לידים ב-14 יום בלי first_response_at, בלי שלב או הערה, ובלי שיחה על הליד). בלי מועמד/ת לא מוחזרת שורה. docs/scraped-leads.md';

revoke all on function public.scraped_lead_pick_agent(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.scraped_lead_pick_agent(uuid, uuid, text, text) to service_role;
