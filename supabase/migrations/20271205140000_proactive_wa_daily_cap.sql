-- ---------------------------------------------------------------------------
-- תקרת הודעות יזומות לסוכן/ת, ותיקון פרץ ה-match_digest.
--
-- 1. הפרץ. ב-23.11 וב-25.11 סוכן/ת קיבל/ה שורת יומן match_digest כל 5 דקות
--    בתוך חלון 17:30 (17:20, 17:25, ... 17:45). כולן אותו זוג התראות.
--    הראשונה בחלון נרשמה skipped_template_cap על ידי whatsapp_template_cap_allow
--    (גג 2 התבניות מלא). חמש הדקות שאחריה ה-claim ראה שהחריץ השמור פנוי,
--    החזיר את השורה, ו-lead_wa_digest_cap_allows (שלא מכיר את החריץ) סירב
--    וכתב last_error = template_cap. skipped_template_cap אינו "מחזיק"
--    (notification_push_log_holds), ולכן הסבב הבא חזר על אותו דבר כל עוד
--    החלון פתוח. אלה לא היו שש הודעות וואטסאפ. אלה שש שורות חניה על אותו
--    סיכום. הסיכום עצמו יצא בחלון שלמחרת.
--
--    התיקון, בלי קשר למספר התקרה: ניסיון אחד לסוגי התקציר בחלון. שורה
--    skipped_template_cap בתוך החלון נספרת כמו sent, ו-due_agents מוריד
--    את סוגי התקציר עד החלון הבא. ההתראה נשארת בפעמון. אם הניסיון הראשון
--    בחלון הוא החריץ השמור, lead_wa_digest_cap_allows מאשר אותו פעם אחת
--    והשורה יוצאת. אחריה היא sent ומחזיקה, ואין סבב נוסף.
--
-- 2. התקרה החדשה. notif_proactive_daily_cap ב-pricing_config, ברירת מחדל
--    12 (כמו notif_push_max_per_day). יום הוא שעון ישראל, לא 24 שעות
--    אחורה. נספרות רק הודעות שיצאו או שעדיין בדרך:
--      * notification_push_log ב-sent/pending שמחזיק, בלי שורה 1
--      * agent_reminder_log עם וואטסאפ sent/pending שמחזיק
--      * agent_property_offers (כל שורה היא הצעה שנשלחה)
--    שורת חניה אינה נספרת. שורה 1 אינה נספרת ואינה נחסמת כאן:
--    new_lead, showcase_meeting, agenda_reminder, ops_alert.
--    תזכורת יומן לבדה יכולה לעבור את 6. זה צפוי.
--    כשהמונה מלא, שאר הסוגים יורדים מ-whatsapp_types. אין שורת יומן חדשה
--    ואין skipped. הם נשארים בפעמון ויוצאים כשהיום מתחלף (ובחלון, לסוגי
--    התקציר). השקט, שישי מ-13:00, השבת, 131049 ופער 10 הדקות נשארים
--    לפני הענף הזה.
--
--    להדליק את היעד: update pricing_config set value = 6
--    where key = 'notif_proactive_daily_cap'. חזרה ל-12 מחזירה את ההתנהגות.
--    התקרה הישנה (12 מתגלגל, ו-4 כשהתקציר דלוק), פער 10 הדקות, פער
--    התבנית וחלון 12/72 השעות לא הוחלפו.
--
-- 3. הצעות נכס. property_offers_claim כבר מגבילה 4 ב-24 שעות מתגלגלות
--    ולכל היותר 2 בסבב (rn <= 2). אין לה תקרת יום-ישראל, והיא לא רואה
--    את שאר ההודעות. מעכשיו היא גם נעצרת כשהתקרה המשותפת מלאה, בלי
--    לרשום שורה, ולכן הנכס נשאר מועמד לסבב הבא. מסלול חינם לא מקבל
--    וואטסאפ מתזכורות, כמו קודם. כשהתקרה מלאה יורד רק ערוץ הוואטסאפ,
--    ומייל שכבר היה בערוצים נשאר.
--
-- לא נוגעים ב-notification_push_has_backlog (PR שמחליף אותה בנפרד).
-- השער קורא ל-due_agents, ולכן סוגי תקציר שירדו שם לא מעירים את הקרון.
-- אידמפוטנטית.
-- ---------------------------------------------------------------------------

insert into public.pricing_config (key, value, description) values
  ('notif_proactive_daily_cap', 12,
   'תקרת הודעות וואטסאפ יזומות לסוכן/ת ביום לפי שעון ישראל. 12 כמו היום. 6 הוא היעד אחרי בדיקה. שורה 1 לא נספרת ולא נחסמת.')
on conflict (key) do nothing;

create or replace function public.notification_proactive_tier1_types()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['new_lead', 'showcase_meeting', 'agenda_reminder', 'ops_alert']::text[];
$$;

comment on function public.notification_proactive_tier1_types() is
  'שורה 1 בוואטסאפ לסוכן/ת: יוצאת גם מעל תקרת היום, ולא נספרת בה. showcase_activity אינו כאן.';

revoke all on function public.notification_proactive_tier1_types() from public, anon, authenticated;
grant execute on function public.notification_proactive_tier1_types() to service_role;

create or replace function public.notification_proactive_daily_cap()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select c.value
       from public.pricing_config c
      where c.key = 'notif_proactive_daily_cap'
        and c.value >= 0),
    12);
$$;

comment on function public.notification_proactive_daily_cap() is
  'notif_proactive_daily_cap. חסר או שלילי: 12. 0 חוסם כל מה שאינו שורה 1.';

revoke all on function public.notification_proactive_daily_cap() from public, anon, authenticated;
grant execute on function public.notification_proactive_daily_cap() to service_role;

-- מונה אחד לשלושת היומנים. חלון 30 שעות רק כדי שלא לסרוק את כל היומן;
-- היום הישראלי קצר ממנו. p_now מיועד לבדיקה. בשליחה קוראים עם now().
create or replace function public.notification_proactive_counts(p_now timestamptz default now())
returns table (agent_id uuid, n int)
language sql
stable
security definer
set search_path = ''
as $$
  select s.agent_id, count(*)::int
    from (
      select l.agent_id
        from public.notification_push_log l
       where l.created_at > p_now - interval '30 hours'
         and l.created_at <= p_now
         and public.whatsapp_template_local_day(l.created_at)
             = public.whatsapp_template_local_day(p_now)
         and l.whatsapp_status in ('sent', 'pending')
         and public.notification_push_log_holds(l.whatsapp_status, l.created_at)
         and not (coalesce(l.types, '{}'::text[]) && public.notification_proactive_tier1_types())
      union all
      select r.agent_id
        from public.agent_reminder_log r
       where r.created_at > p_now - interval '30 hours'
         and r.created_at <= p_now
         and r.whatsapp_status in ('sent', 'pending')
         and public.agent_reminder_log_holds(r.email_status, r.whatsapp_status, r.created_at)
         and public.whatsapp_template_local_day(r.created_at)
             = public.whatsapp_template_local_day(p_now)
      union all
      select o.agent_id
        from public.agent_property_offers o
       where o.created_at > p_now - interval '30 hours'
         and o.created_at <= p_now
         and public.whatsapp_template_local_day(o.created_at)
             = public.whatsapp_template_local_day(p_now)
    ) s
   where s.agent_id is not null
   group by s.agent_id;
$$;

comment on function public.notification_proactive_counts(timestamptz) is
  'כמה הודעות יזומות יצאו לסוכן/ת ביום הישראלי של p_now. בלי שורה 1 ובלי שורת חניה.';

revoke all on function public.notification_proactive_counts(timestamptz) from public, anon, authenticated;
grant execute on function public.notification_proactive_counts(timestamptz) to service_role;

create or replace function public.notification_proactive_sent_today(
  p_agent uuid,
  p_now timestamptz default now()
) returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select c.n
       from public.notification_proactive_counts(p_now) c
      where c.agent_id = p_agent),
    0);
$$;

comment on function public.notification_proactive_sent_today(uuid, timestamptz) is
  'המונה של סוכן/ת אחד/ת. 0 אם אין עדיין שורה ביום.';

revoke all on function public.notification_proactive_sent_today(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.notification_proactive_sent_today(uuid, timestamptz) to service_role;

create or replace function public.notification_proactive_allows(
  p_agent uuid,
  p_tier1 boolean,
  p_now timestamptz default now()
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_tier1, false)
      or public.notification_proactive_sent_today(p_agent, p_now)
         < public.notification_proactive_daily_cap();
$$;

comment on function public.notification_proactive_allows(uuid, boolean, timestamptz) is
  'שורה 1 תמיד. כל השאר רק מתחת ל-notif_proactive_daily_cap.';

revoke all on function public.notification_proactive_allows(uuid, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.notification_proactive_allows(uuid, boolean, timestamptz) to service_role;

-- אותו תנאי כמו notification_digest_sent_this_window, עם שעון מפורש,
-- ושורת skipped_template_cap נספרת גם היא: ניסיון אחד בחלון.
create or replace function public.notification_digest_sent_in_window(
  p_agent uuid,
  p_now timestamptz
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.whatsapp_template_cap_digest_open_at(p_now)
     and exists (
       select 1
         from public.notification_push_log l
        where l.agent_id = p_agent
          and l.created_at <= p_now
          and l.created_at > p_now - make_interval(mins =>
                greatest(0, least(coalesce(
                  (select value::int from public.pricing_config
                    where key = 'notif_digest_window_minutes'), 15), 120)) * 2 + 5)
          and (
            (
              l.whatsapp_status in ('sent', 'pending')
              and public.notification_push_log_holds(l.whatsapp_status, l.created_at)
            )
            or l.whatsapp_status = 'skipped_template_cap'
          )
          and public.whatsapp_template_cap_digest_open_at(l.created_at)
          and l.types && public.notification_wa_digest_types()
     );
$$;

comment on function public.notification_digest_sent_in_window(uuid, timestamptz) is
  'כבר היה ניסיון תקציר לסוכן/ת בחלון שמכיל את p_now, כולל חניה בתקרת התבניות.';

revoke all on function public.notification_digest_sent_in_window(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.notification_digest_sent_in_window(uuid, timestamptz) to service_role;

create or replace function public.notification_digest_sent_this_window(p_agent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.notification_digest_sent_in_window(p_agent, pg_catalog.now());
$$;

comment on function public.notification_digest_sent_this_window(uuid) is
  'כבר יצא תקציר, או שנרשמה לו חניה, בחלון הפתוח. לא יוצא עוד אחד עד החלון הבא.';

revoke all on function public.notification_digest_sent_this_window(uuid) from public, anon, authenticated;
grant execute on function public.notification_digest_sent_this_window(uuid) to service_role;

create or replace function public.lead_wa_digest_cap_allows(
  p_agent uuid,
  p_except uuid default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
  v_last timestamptz;
  v_hours numeric;
  v_daily int := 1;
  v_hard int := 2;
  v_gap numeric := 8;
begin
  -- החריץ השמור כבר אושר ב-whatsapp_template_cap_allow. בלי זה השליחה
  -- מסרבת, רושמת template_cap, וה-claim חוזר כל 5 דקות באותו חלון.
  if p_except is not null
     and exists (
       select 1
         from public.notification_push_log l
        where l.id = p_except
          and l.agent_id = p_agent
          and 'template_cap_digest_reserved' = any(coalesce(l.types, '{}'::text[]))
     )
     and public.whatsapp_template_cap_digest_allow_reserved(p_agent, p_except)
  then
    return true;
  end if;

  if to_regprocedure('public.whatsapp_template_cap_usage(uuid,uuid)') is not null then
    execute 'select n, last_at from public.whatsapp_template_cap_usage($1, $2)'
      into v_count, v_last
      using p_agent, p_except;
  else
    select count(*)::int, max(l.created_at)
      into v_count, v_last
      from public.notification_push_log l
     where l.agent_id = p_agent
       and l.id is distinct from p_except
       and l.created_at > now() - interval '2 days'
       and l.channel_mode = 'template'
       and l.whatsapp_status in ('sent', 'pending')
       and (l.created_at at time zone 'Asia/Jerusalem')::date
           = (now() at time zone 'Asia/Jerusalem')::date;
  end if;
  if v_last is not null then
    v_hours := extract(epoch from (now() - v_last)) / 3600.0;
  end if;
  if to_regprocedure('public.whatsapp_template_cap_decide(integer,numeric,boolean,integer,integer,numeric)') is not null then
    return public.whatsapp_template_cap_decide(v_count, v_hours, false, v_daily, v_hard, v_gap);
  end if;
  if coalesce(v_count, 0) < v_daily then
    return true;
  end if;
  if coalesce(v_count, 0) >= v_hard then
    return false;
  end if;
  return v_hours is not null and v_hours >= v_gap;
end;
$$;

comment on function public.lead_wa_digest_cap_allows(uuid, uuid) is
  'תקרת התבניות לקצב. חריץ תקציר שמור שאושר כבר חוזר true, כדי שלא ייכתב template_cap כל 5 דקות.';

revoke all on function public.lead_wa_digest_cap_allows(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lead_wa_digest_cap_allows(uuid, uuid) to service_role;

create or replace function public.notification_push_due_agents()
returns table (agent_id uuid, display_name text, phone_e164 text,
               whatsapp_types text[], in_service_window boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with cfg0 as (
    select coalesce((select value::int from public.pricing_config
                      where key = 'notif_push_gap_minutes'), 10)      as gap_min,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_push_max_per_day'), 12)      as cap,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_push_max_failures_24h'), 3)  as max_fail,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_push_template_gap_minutes'), 240) as tpl_gap,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_digest_enabled'), 0)         as digest_on,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_digest_daily_cap'), 4)       as digest_cap,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_digest_window_minutes'), 15) as digest_win,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_stop_131049'), 0)            as stop_131049,
           coalesce((select value::int from public.pricing_config
                      where key = 'notif_send_window_friday_enabled'), 0) as window_on,
           greatest(1, least(
             coalesce((select value::int from public.pricing_config
                        where key = 'notif_131049_hold_hours'), 72),
             24 * 30))                                                as hold_hours,
           array['agenda_reminder']::text[]                            as urgent,
           public.notification_push_priority_types()                  as priority,
           public.whatsapp_template_cap_on()                          as cap_on,
           public.notification_known_types()                          as known,
           -- 20271201130000: שני ערכים שאינם תלויים בסוכן/ת, פעם אחת במקום
           -- פעם לכל סוכן/ת ולכל סוג התראה.
           public.notification_push_less_kept_types()                 as less_kept,
           public.notification_proactive_tier1_types()                 as tier1,
           public.notification_proactive_daily_cap()                   as proactive_cap,
           public.whatsapp_template_cap_digest_open_at(pg_catalog.now()) as tpl_open
  ),
  cfg as (
    select cfg0.*,
           public.notif_il_digest_open(cfg0.digest_win) as digest_open
      from cfg0
  ),
  agents as (
    select m.id, m.display_name,
           nullif(btrim(coalesce(m.phone_e164, '')), '') as phone_e164,
           array(
             select t from unnest((select known from cfg)) t
              where t <> all (coalesce(np.whatsapp_off_types, '{}'::text[]))
           )                                             as whatsapp_types,
           array(
             select less.notif_type
               from public.agent_notif_less less
              where less.agent_id = m.id
                and less.expires_at > now()
                and not (less.notif_type = any((select less_kept from cfg)::text[]))
           )                                             as less_types,
           coalesce(rp.quiet_from_hour, 21)              as quiet_from,
           coalesce(rp.quiet_to_hour,   8)               as quiet_to,
           coalesce(rp.quiet_days, '{5,6}'::smallint[])     as quiet_days,
           coalesce(
             (select c.last_message_at > now() - interval '23 hours'
                from public.whatsapp_conversations c
               where c.agent_id = m.id),
             false)                                      as in_window
      from public.agency_members m
      left join public.agent_notification_preferences np on np.agent_id = m.id
      left join public.agent_reminder_preferences     rp on rp.agent_id = m.id
     where m.active
       and m.closed_at is null
       and m.closure_requested_at is null
       and m.tier in ('mid', 'premium')
       and m.billing_status = 'active'
  ),
  recent as (
    select l.agent_id,
           max(l.created_at) filter (
             where not c.cap_on
                or l.whatsapp_status not in ('skipped', 'skipped_template_cap')
           ) as last_at,
           max(l.created_at) filter (
             where l.channel_mode = 'template'
               and public.notification_push_log_holds(l.whatsapp_status, l.created_at)
               and (
                 not c.cap_on
                 or l.whatsapp_status in ('sent', 'pending')
               )
           ) as last_tpl_at,
           count(*) filter (
             where public.notification_push_log_holds(l.whatsapp_status, l.created_at)
               and l.created_at > now() - interval '24 hours'
               and (
                 not c.cap_on
                 or l.whatsapp_status in ('sent', 'pending')
               )
           ) as n24,
           count(*) filter (
             where l.whatsapp_status = 'failed'
               and l.created_at > now() - interval '24 hours'
           ) as fails24,
           bool_or(
             public.notification_log_hit_131049(l.last_error, l.delivery_detail)
             and l.created_at > now() - make_interval(hours => (select hold_hours from cfg))
           ) as hit_131049
      from public.notification_push_log l
     cross join cfg c
     -- 20271109130000: רק השורות שמישהו למטה קורא. החלון רחב מכל השוואה
     -- (מרווח, תקציר, מרווח תבנית, 24 שעות, 131049), ולכן התוצאה זהה.
     where l.created_at > pg_catalog.now() - greatest(
             make_interval(hours => greatest(c.hold_hours, 24)),
             make_interval(mins => greatest(c.tpl_gap, c.gap_min,
                                            greatest(c.digest_win, 1) * 2)))
     group by l.agent_id
  ),
  shaped as (
    select a.id, a.display_name, a.phone_e164, a.in_window,
           case
             when public.notification_agent_send_quiet(
                    a.quiet_from, a.quiet_to, a.quiet_days, now(), cfg.window_on)
             then array(select t from unnest(a.whatsapp_types) t where t = any(cfg.urgent))
             when coalesce((select value::int from public.pricing_config
                             where key = 'agent_holiday_window_enabled'), 0) = 1
              and public.agent_backlog_waiting(a.id, pg_catalog.now())
             then array(
               select t from unnest(a.whatsapp_types) t
                where t = any(cfg.priority)
             )
             when cfg.stop_131049 = 1
              and not a.in_window
              and coalesce(r.hit_131049, false)
             -- 20271130100000: אין תבנית למי שמטא חסמה. ההתראות נשארות בפעמון.
             -- בתוך חלון 24 השעות הענף הזה לא חל, והשליחה היא טקסט שיחה.
             then '{}'::text[]
             when coalesce(pro.n, 0) >= cfg.proactive_cap
             -- מעל תקרת היום נשארת רק שורה 1. אין שורת יומן ואין מחיקה.
             then array(
               select t from unnest(a.whatsapp_types) t
                where t = any(cfg.tier1)
             )
             when cfg.digest_on = 1
              and not cfg.digest_open
             then array(
               select t from unnest(a.whatsapp_types) t
                where t = any(cfg.priority)
                   or t = any(cfg.less_kept)
             )
             when (r.last_at is not null
                   and r.last_at >= now() - make_interval(mins => cfg.gap_min))
               or coalesce(r.n24, 0) >= case
                    when cfg.digest_on = 1 then least(cfg.digest_cap, cfg.cap)
                    else cfg.cap
                  end
               or (not a.in_window
                   and r.last_tpl_at is not null
                   and r.last_tpl_at >= now() - make_interval(mins => cfg.tpl_gap))
             then array(
               select t from unnest(a.whatsapp_types) t
                where t = any(cfg.priority)
                   or t = any(cfg.tier1)
                   or (cfg.digest_on = 1 and t = any(cfg.less_kept))
             )
             else a.whatsapp_types
           end as raw_types,
           a.less_types,
           cfg.digest_open,
           cfg.digest_win,
           cfg.tpl_open,
           r.last_at,
           r.fails24, cfg.max_fail
      from agents a
      cross join cfg
      left join recent r on r.agent_id = a.id
      left join public.notification_proactive_counts(pg_catalog.now()) pro
        on pro.agent_id = a.id
  ),
  gated as (
    select s.id, s.display_name, s.phone_e164, s.in_window, s.fails24, s.max_fail,
           s.tpl_open,
           case
             when s.digest_open
              and (s.last_at is null
                   or s.last_at < now() - make_interval(mins => greatest(s.digest_win, 1) * 2))
             then s.raw_types
             else array(
               select t from unnest(s.raw_types) t
                where t <> all (coalesce(s.less_types, '{}'::text[]))
             )
           end as types
      from shaped s
  )
  select s.id, s.display_name, s.phone_e164, s.types, s.in_window
    from (
      select g.id, g.display_name, g.phone_e164, g.in_window, g.fails24, g.max_fail,
             case
               -- notification_digest_sent_this_window מתחילה באותה בדיקת שעון.
               -- מחוץ לחלון התקציר היא false לכל סוכן/ת, ולכן לא קוראים לה.
               when not g.tpl_open then g.types
               when public.notification_digest_sent_this_window(g.id)
               then array(
                 select t from unnest(g.types) t
                  where not public.notification_wa_digest_type(t)
               )
               else g.types
             end as types
        from gated g
    ) s
   where coalesce(array_length(s.types, 1), 0) > 0
     and s.phone_e164 is not null
     and coalesce(s.fails24, 0) < s.max_fail;
$$;

comment on function public.notification_push_due_agents() is
  'גוף 20271201130000. 20271205140000: מעל notif_proactive_daily_cap נשארת רק שורה 1. שורה 1 גם בענף התקרה הישנה. סוגי תקציר אחרי ניסיון בחלון יורדים ב-notification_digest_sent_this_window.';

revoke all on function public.notification_push_due_agents() from public, anon, authenticated;
grant execute on function public.notification_push_due_agents() to service_role;


-- הצעת שת"פ/סרטון. התקרה המתגלגלת של 4 והמכסה של 2 בסבב נשארות.
-- התקרה המשותפת נבדקת לפני הרישום, כדי שנכס שלא יצא יישאר מועמד.
create or replace function public.property_offers_claim(p_limit int default 20)
returns table (
  offer_id      uuid,
  agent_id      uuid,
  wa_phone      text,
  display_name  text,
  property_id   uuid,
  title         text,
  property_type text,
  kind          text
)
language plpgsql
security definer
set search_path = ''
as $$
-- עמודות ההחזרה (agent_id, kind...) הן גם שמות עמודות בטבלאות שבשאילתה
#variable_conflict use_column
declare
  v_cap      int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_min_clips int := coalesce((select value::int from public.pricing_config
                                where key = 'property_video_min_clips'), 2);
begin
  return query
  with cand as (
    select p.id as pid, p.title, p.property_type, p.created_at,
           m.id as aid, m.display_name, c.wa_phone, k.kind
      from public.properties p
      join public.agency_members m
        on m.id = p.agent_id and m.active = true
      join public.whatsapp_conversations c
        on c.agent_id = m.id
       and c.last_message_at > now() - interval '23 hours'
      cross join (values ('share'), ('video')) as k(kind)
     where p.status = 'active'
       and p.created_at > now() - interval '14 days'
       and p.created_at < now() - interval '10 minutes'
       and coalesce(array_length(p.images, 1), 0) >= 1
       and coalesce(nullif(btrim(p.marketing_description), ''),
                    nullif(btrim(p.description), '')) is not null
       and not exists (select 1 from public.agent_property_offers o
                        where o.property_id = p.id and o.kind = k.kind)
       and (
         (k.kind = 'share'
          and not coalesce(p.shared_with_partners, false)
          and m.agency_id is not null)
         or
         (k.kind = 'video'
          and p.property_type ~ '(פנטהאוז|גג|בית פרטי|קוטג|דו.?משפחתי|דירת גן)'
          and nullif(btrim(coalesce(p.video_url, '')), '') is null
          and nullif(btrim(coalesce(p.tour_3d_url, '')), '') is null
          and not coalesce(p.has_virtual_tour, false)
          and coalesce(array_length(p.images, 1), 0) >= v_min_clips)
       )
  ),
  ranked as (
    select cand.*,
           row_number() over (partition by cand.aid
                              order by cand.created_at desc, cand.kind) as rn,
           (select count(*) from public.agent_property_offers o
             where o.agent_id = cand.aid
               and o.created_at > now() - interval '24 hours') as sent_24h,
           coalesce(pc.n, 0) as proactive_n
      from cand
      left join public.notification_proactive_counts(pg_catalog.now()) pc
        on pc.agent_id = cand.aid
  ),
  ins as (
    insert into public.agent_property_offers (property_id, agent_id, kind)
    select r.pid, r.aid, r.kind
      from ranked r
     where r.rn <= 2
       and r.sent_24h + r.rn <= 4
       and r.proactive_n + r.rn - 1 < public.notification_proactive_daily_cap()
     order by r.created_at
     limit v_cap
    on conflict (property_id, kind) do nothing
    returning id, agent_property_offers.property_id, agent_property_offers.agent_id,
              agent_property_offers.kind
  )
  select ins.id, ins.agent_id, r.wa_phone, r.display_name, ins.property_id,
         r.title, r.property_type, ins.kind
    from ins
    join ranked r on r.pid = ins.property_id and r.kind = ins.kind
   order by ins.agent_id, ins.kind;
end;
$$;

comment on function public.property_offers_claim(int) is
  'בוחרת נכסים להצעת שת"פ/סרטון. עד 4 ב-24 שעות מתגלגלות ועד 2 בסבב, וגם לא מעל notif_proactive_daily_cap. בלי רישום כשהתקרה מלאה, כדי שהנכס יישאר מועמד.';

revoke all on function public.property_offers_claim(int) from public, anon, authenticated;
grant execute on function public.property_offers_claim(int) to service_role;

-- תזכורות. מסלול שאינו mid/premium נשאר בלי וואטסאפ, עם מייל אם יש כתובת.
-- מעל התקרה המשותפת יורד רק הוואטסאפ. מייל שכבר בערוצים לא מתווסף ולא נמחק.
create or replace function public.agent_reminder_due_agents()
returns table (
  agent_id        uuid,
  display_name    text,
  email           text,
  phone_e164      text,
  channels        text[],
  muted_kinds     text[],
  cadence         text,
  last_sent_at    timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with dflt as (
    select coalesce((select value::int from public.pricing_config
                      where key = 'agent_reminder_default_cap'), 6) as cap,
           coalesce((select value::int from public.pricing_config
                      where key = 'reminder_max_failures_24h'), 3)  as max_fail
  ),
  raw as (
    select
      m.id, m.display_name, m.tier,
      nullif(btrim(coalesce(m.email, '')), '')      as email,
      nullif(btrim(coalesce(m.phone_e164, '')), '') as phone_e164,
      coalesce(p.channels,        array['whatsapp']::text[]) as channels,
      coalesce(p.muted_kinds,     '{}'::text[])              as muted_kinds,
      coalesce(p.cadence,         'weekly')                  as cadence,
      coalesce(p.max_per_30_days, d.cap)                     as cap,
      coalesce(p.quiet_from_hour, 21)                        as quiet_from,
      coalesce(p.quiet_to_hour,   8)                         as quiet_to,
      coalesce(p.quiet_days,      '{5,6}'::smallint[])          as quiet_days
      from public.agency_members m
      cross join dflt d
      left join public.agent_reminder_preferences p on p.agent_id = m.id
     where m.active
       and m.closed_at is null
       and m.closure_requested_at is null
  ),
  ch as (
    select r.id,
           case
             when r.tier in ('mid', 'premium') then
               case
                 when 'whatsapp' = any(r.channels)
                  and r.phone_e164 is null
                  and r.email is not null
                  and not ('email' = any(r.channels))
                 then r.channels || array['email']::text[]
                 else r.channels
               end
             else array_remove(r.channels, 'whatsapp')
                  || case
                       when r.email is not null
                        and 'whatsapp' = any(r.channels)
                        and not ('email' = any(r.channels))
                       then array['email']::text[]
                       else '{}'::text[]
                     end
           end as channels
      from raw r
  ),
  agents as (
    select r.id, r.display_name, r.email, r.phone_e164,
           case
             when coalesce(pc.n, 0) >= public.notification_proactive_daily_cap()
             then array_remove(ch.channels, 'whatsapp')
             else ch.channels
           end as channels,
           r.muted_kinds, r.cadence, r.cap, r.quiet_from, r.quiet_to, r.quiet_days
      from raw r
      join ch on ch.id = r.id
      left join public.notification_proactive_counts(pg_catalog.now()) pc
        on pc.agent_id = r.id
  ),
  recent as (
    select l.agent_id,
           max(l.created_at) filter (
             where public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)
           ) as last_at,
           count(*) filter (
             where public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)
               and l.created_at > now() - interval '30 days'
           ) as n30,
           count(*) filter (
             where not public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)
               and l.created_at > now() - interval '24 hours'
           ) as fails24
      from public.agent_reminder_log l
     group by l.agent_id
  )
  select a.id, a.display_name, a.email, a.phone_e164,
         a.channels, a.muted_kinds, a.cadence, r.last_at
    from agents a
    cross join dflt d
    left join recent r on r.agent_id = a.id
   where a.cadence <> 'off'
     and a.cap > 0
     and coalesce(array_length(a.channels, 1), 0) > 0
     and (('email'    = any(a.channels) and a.email      is not null)
       or ('whatsapp' = any(a.channels) and a.phone_e164 is not null))
     and not public.agent_reminder_quiet_now(a.quiet_from, a.quiet_to, a.quiet_days)
     and coalesce(r.n30, 0) < a.cap
     and coalesce(r.fails24, 0) < d.max_fail
     and (r.last_at is null
          or r.last_at < now() - case a.cadence
                                   when 'daily' then interval '20 hours'
                                   else              interval '6 days'
                                 end);
$$;

comment on function public.agent_reminder_due_agents() is
  'תזכורת עכשיו. וואטסאפ רק ב-mid וב-premium, ורק מתחת ל-notif_proactive_daily_cap. במסלול אחר וואטסאפ הופך למייל אם יש כתובת. מעל התקרה יורד הוואטסאפ בלי להוסיף מייל.';

revoke all on function public.agent_reminder_due_agents() from public, anon, authenticated;
grant execute on function public.agent_reminder_due_agents() to service_role;
