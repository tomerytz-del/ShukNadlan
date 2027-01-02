-- ============================================================================
-- סיכום יומי של לידים חדשים מ-scraped_leads, כבוי כברירת מחדל.
--
-- למה: בשבוע שלפני 1.1.2027 רוב הלידים מהלוחות ומהקבוצות נכנסו בין 16:00
-- ל-17:00, וכמעט אף אחד לא נתפס. התראה נפרדת על כל ליד פגעה בתקרת התבניות
-- של וואטסאפ (16 הודעות לא יצאו ב-31.12.2026). הסיכום הוא הודעה אחת לסוכן/ת
-- ביום, במקום רצף התראות.
--
-- מה נשאר כבוי עד שמנהל/ת הפלטפורמה מדליק/ה:
--   scraped_lead_daily_digest_enabled = 0
--     הסבב לא כותב התראה ולא מזיז חלון.
--   scraped_lead_daily_digest_suppress_individual = 0
--     התראת open_demand על ליד בודד ממשיכה כמו היום. 1, ורק כשהסיכום דלוק,
--     מדלג רק על התראה ש-scraped_lead_notify_demand כותבת, ורק לליד ולסוכן/ת
--     שהסיכום עצמו כולל. ליד שמוחרג מהסיכום (טבריה, כפילות, סוכן/ת מחוץ
--     לרשימה) ממשיך לקבל את ההתראה הבודדת. התראת open_demand ממקור אחר
--     אינה נוגעת. demand_notified_at עדיין נכתב.
--   scraped_lead_daily_digest_exclude_tiberias = 1
--     טבריה מחוץ לסיכום עד אישור נפרד. ההתראה הבודדת על ליד בטבריה נשארת.
--   app_config.scraped_lead_daily_digest_allowlist ריק = כל הסוכנים.
--     רשימת uuid מופרדת בפסיק מתחילה בקבוצה קטנה. מי שאינו ברשימה ממשיך
--     לקבל את ההתראה הבודדת.
--
-- העיר והסוג: agent_works_city ו-agent_handles_type, אותה הגדרה של הביקוש
-- הפתוח. שכונה רק מ-neighborhood_id, ורק אם יש לה שם. בלי ניחוש.
-- שישי מ-13:00 עד סוף שבת: אין שליחה, והחלון לא זז, ולכן ראשון ב-17:00
-- כולל את מה שנכנס בשישי ובשבת.
--
-- הבדיקה בלי שליחה: scraped_lead_daily_digest_preview().
-- אידמפוטנטית. docs/scraped-leads.md
-- ============================================================================

select public.notification_types_add(array['scraped_lead_digest']);

insert into public.notif_cadence_group_map (notif_type, cadence_group) values
  ('scraped_lead_digest', 'open_demand')
on conflict (notif_type) do nothing;

insert into public.pricing_config (key, value, description) values
  ('scraped_lead_daily_digest_enabled', 0,
   'סיכום יומי של לידים חדשים מ-scraped_leads לסוכנים. 0 כבוי: אין התראה ואין הזזת חלון. 1 שולח בחלון של scraped_lead_daily_digest_time.'),
  ('scraped_lead_daily_digest_time', 1700,
   'שעת הסיכום היומי של לידים מ-scraped_leads, שעון ישראל, שעה-ודקה (1700 = 17:00). נשלח בעשר הדקות שמתחילות בה.'),
  ('scraped_lead_daily_digest_lines', 8,
   'כמה שורות ליד מוצגות בסיכום היומי. השאר נספרים ב"ועוד".'),
  ('scraped_lead_daily_digest_exclude_tiberias', 1,
   '1 = טבריה מחוץ לסיכום היומי של לידים מ-scraped_leads, עד אישור נפרד. 0 = לכלול.'),
  ('scraped_lead_daily_digest_suppress_individual', 0,
   '1, ורק כשהסיכום דלוק: מדלג על התראת open_demand ש-scraped_lead_notify_demand כותבת, ורק לליד ולסוכן/ת שהסיכום כולל. ליד מוחרג, וסוכן/ת מחוץ לרשימה, ממשיכים לקבל את ההתראה הבודדת. 0 = כמו היום.')
on conflict (key) do update set description = excluded.description;

insert into public.app_config (key, value, description) values
  ('scraped_lead_daily_digest_allowlist', '',
   'ריק = הסיכום היומי לכל סוכן/ת פעיל/ה. כדי להתחיל בקטן: uuid של סוכנים, מופרדים בפסיק. מי שאינו ברשימה אינו מקבל סיכום, וההתראה הבודדת שלו/ה נשארת.'),
  ('scraped_lead_daily_digest_enabled_at', '',
   'מתי הסיכום הודלק. ריק כשהדגל כבוי. הסבב כותב את השעה בהדלקה, ומאפס בכיבוי, כדי שהדלקה מחדש לא תשפוך את מה שהצטבר. המבט לאחור חסום גם ב-48 שעות.')
on conflict (key) do update set description = excluded.description;

create table if not exists public.agent_scraped_lead_digest (
  agent_id uuid primary key references public.agency_members(id) on delete cascade,
  last_window_at timestamptz not null,
  last_sent_at timestamptz,
  last_lead_count integer not null default 0
);

comment on table public.agent_scraped_lead_digest is
  'חלון הסיכום היומי של לידים מ-scraped_leads. last_window_at זז גם כשלא נשלח דבר, חוץ משבת ובזמן שהדגל כבוי. service_role בלבד.';

alter table public.agent_scraped_lead_digest enable row level security;
revoke all on table public.agent_scraped_lead_digest from public, anon, authenticated;
grant select, insert, update, delete on table public.agent_scraped_lead_digest to service_role;

create or replace function public.scraped_lead_digest_cfg(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select c.value from public.pricing_config c where c.key = p_key),
    p_default);
$$;

create or replace function public.scraped_lead_digest_shabbat(p_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select extract(dow from (p_at at time zone 'Asia/Jerusalem')) = 6
      or (
        extract(dow from (p_at at time zone 'Asia/Jerusalem')) = 5
        and (
          extract(hour from (p_at at time zone 'Asia/Jerusalem')) > 13
          or (
            extract(hour from (p_at at time zone 'Asia/Jerusalem')) = 13
            and extract(minute from (p_at at time zone 'Asia/Jerusalem')) >= 0
          )
        )
      );
$$;

create or replace function public.scraped_lead_digest_line(
  p_property_type text,
  p_rooms numeric,
  p_city text,
  p_neighborhood text,
  p_budget numeric,
  p_deal_type text,
  p_lead_type text
) returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_place text;
  v_price text;
  v_deal text;
begin
  v_place := nullif(btrim(coalesce(p_city, '')), '');
  if v_place is not null and nullif(btrim(coalesce(p_neighborhood, '')), '') is not null then
    v_place := btrim(p_neighborhood) || ', ' || v_place;
  end if;
  if p_budget is not null then
    v_price := case when p_lead_type = 'seeker_inbound' then 'עד ' else '' end
      || '₪' || to_char(p_budget, 'FM999,999,999');
  end if;
  v_deal := case p_deal_type when 'rent' then 'השכרה' when 'sale' then 'מכירה' else null end;
  return concat_ws(' · ',
    nullif(btrim(coalesce(p_property_type, '')), ''),
    case when p_rooms is not null then trim_scale(p_rooms)::text || ' חדרים' end,
    v_place,
    v_price,
    v_deal);
end;
$$;

create or replace function public.scraped_lead_digest_rows(
  p_agent uuid,
  p_from timestamptz,
  p_to timestamptz
) returns table (
  lead_id uuid,
  created_at timestamptz,
  line text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
         s.created_at,
         public.scraped_lead_digest_line(
           s.property_type,
           s.rooms,
           coalesce(c.name, s.city),
           n.name,
           s.budget,
           s.deal_type,
           s.lead_type)
    from public.scraped_leads s
    left join public.cities c on c.id = s.city_id
    left join public.neighborhoods n on n.id = s.neighborhood_id
   where s.created_at > p_from
     and s.created_at <= p_to
     and s.city_id is not null
     and s.claimed_by is null
     and s.lead_id is null
     and s.status is distinct from 'consented'
     and not coalesce(s.is_duplicate, false)
     and s.duplicate_of is null
     and public.scraped_lead_is_demand(s.status, s.lead_type, s.no_broker, s.posted_at, s.city_id)
     and public.agent_works_city(p_agent, s.city_id)
     and public.agent_handles_type(p_agent, s.property_type, s.deal_type)
     and (
       public.scraped_lead_digest_cfg('scraped_lead_daily_digest_exclude_tiberias', 1) <> 1
       or coalesce(c.name, s.city) is distinct from 'טבריה'
     )
     and nullif(btrim(public.scraped_lead_digest_line(
           s.property_type, s.rooms, coalesce(c.name, s.city), n.name,
           s.budget, s.deal_type, s.lead_type)), '') is not null
   order by s.created_at desc, s.id;
$$;

create or replace function public.scraped_lead_digest_message(
  p_agent uuid,
  p_from timestamptz,
  p_to timestamptz
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cap int := greatest(1, least(public.scraped_lead_digest_cfg('scraped_lead_daily_digest_lines', 8), 20));
  v_n int := 0;
  v_lines text[] := '{}';
  v_title text;
  v_body text;
  r record;
begin
  for r in
    select line from public.scraped_lead_digest_rows(p_agent, p_from, p_to)
  loop
    v_n := v_n + 1;
    if v_n <= v_cap then
      v_lines := v_lines || r.line;
    end if;
  end loop;
  if v_n = 0 then
    return null;
  end if;
  v_title := case when v_n = 1
    then 'ליד חדש אחד בביקוש הפתוח'
    else v_n::text || ' לידים חדשים בביקוש הפתוח'
  end;
  v_body := array_to_string(v_lines, E'\n');
  if v_n > v_cap then
    v_body := v_body || E'\nועוד ' || (v_n - v_cap)::text;
  end if;
  v_body := v_body || E'\nאפשר ללחוץ אני פונה בלשונית ביקוש פתוח.';
  return jsonb_build_object(
    'lead_count', v_n,
    'title', v_title,
    'body', left(v_body, 900),
    'action_path', '/crm?goto=accLeads&tab=demand',
    'lines', to_jsonb(v_lines)
  );
end;
$$;


create or replace function public.scraped_lead_digest_agent_allowed(p_agent uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(coalesce(
           (select c.value from public.app_config c
             where c.key = 'scraped_lead_daily_digest_allowlist'), '')), ''), '') = ''
      or exists (
        select 1
          from unnest(string_to_array(
            (select c.value from public.app_config c
              where c.key = 'scraped_lead_daily_digest_allowlist'), ',')) as x(id)
         where btrim(x.id) = p_agent::text
      );
$$;

-- ליד שהסיכום אחראי עליו אצל הסוכן/ת הזו. בלי חלון זמן: ההתראה הבודדת
-- יוצאת ברגע הקליטה, והסיכום ב-17:00. ליד מוחרג נשאר עם ההתראה הבודדת.
create or replace function public.scraped_lead_digest_covers(p_agent uuid, p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.scraped_lead_digest_agent_allowed(p_agent)
     and exists (
       select 1
         from public.scraped_leads s
         left join public.cities c on c.id = s.city_id
        where s.id = p_lead
          and s.city_id is not null
          and s.claimed_by is null
          and s.lead_id is null
          and s.status is distinct from 'consented'
          and not coalesce(s.is_duplicate, false)
          and s.duplicate_of is null
          and public.scraped_lead_is_demand(s.status, s.lead_type, s.no_broker, s.posted_at, s.city_id)
          and public.agent_works_city(p_agent, s.city_id)
          and public.agent_handles_type(p_agent, s.property_type, s.deal_type)
          and (
            public.scraped_lead_digest_cfg('scraped_lead_daily_digest_exclude_tiberias', 1) <> 1
            or coalesce(c.name, s.city) is distinct from 'טבריה'
          )
     );
$$;

create or replace function public.scraped_lead_digest_from(
  p_last timestamptz,
  p_now timestamptz
) returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := coalesce(p_last, p_now - interval '24 hours');
  v_enabled_at timestamptz;
  v_raw text;
begin
  -- מבט לאחור של יותר מ-48 שעות לא נשפך בהדלקה מחדש אחרי הפסקה.
  if v_from < p_now - interval '48 hours' then
    v_from := p_now - interval '48 hours';
  end if;
  -- חותמת ההדלקה חותכת רק אחרי שכבר היה חלון. בריצה הראשונה נשארות 24 שעות,
  -- כדי שהדלקה ב-16:50 לא תמחק את הלידים של אחר הצהריים.
  v_raw := nullif(btrim(coalesce(
    (select c.value from public.app_config c
      where c.key = 'scraped_lead_daily_digest_enabled_at'), '')), '');
  if p_last is not null and v_raw is not null then
    begin
      v_enabled_at := v_raw::timestamptz;
    exception when others then
      v_enabled_at := null;
    end;
    if v_enabled_at is not null and p_last < v_enabled_at and v_from < v_enabled_at then
      v_from := v_enabled_at;
    end if;
  end if;
  return v_from;
end;
$$;

create or replace function public.scraped_lead_daily_digest_preview(
  p_now timestamptz default now()
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_enabled boolean := public.scraped_lead_digest_cfg('scraped_lead_daily_digest_enabled', 0) = 1;
  v_hhmm int := public.scraped_lead_digest_cfg('scraped_lead_daily_digest_time', 1700);
  v_il_min int;
  v_start int;
  v_reason text;
  v_agents jsonb := '[]'::jsonb;
  r record;
  v_from timestamptz;
  v_msg jsonb;
begin
  v_il_min := extract(hour from (p_now at time zone 'Asia/Jerusalem'))::int * 60
            + extract(minute from (p_now at time zone 'Asia/Jerusalem'))::int;
  v_start := (v_hhmm / 100) * 60 + (v_hhmm % 100);
  if not v_enabled then
    v_reason := 'flag_off';
  elsif public.scraped_lead_digest_shabbat(p_now) then
    v_reason := 'shabbat';
  elsif v_il_min < v_start or v_il_min >= v_start + 10 then
    v_reason := 'outside_window';
  end if;

  for r in
    select m.id, m.display_name, d.last_window_at
      from public.agency_members m
      left join public.agent_scraped_lead_digest d on d.agent_id = m.id
     where m.active
       and m.released_at is null
       and public.scraped_lead_digest_agent_allowed(m.id)
     order by m.id
  loop
    v_from := public.scraped_lead_digest_from(r.last_window_at, p_now);
    v_msg := public.scraped_lead_digest_message(r.id, v_from, p_now);
    if v_msg is null then
      continue;
    end if;
    v_agents := v_agents || jsonb_build_array(jsonb_build_object(
      'agent_id', r.id,
      'display_name', r.display_name,
      'from', v_from,
      'lead_count', v_msg -> 'lead_count',
      'title', v_msg ->> 'title',
      'body', v_msg ->> 'body',
      'action_path', v_msg ->> 'action_path',
      'lines', v_msg -> 'lines'
    ));
  end loop;

  return jsonb_build_object(
    'enabled', v_enabled,
    'would_send_now', v_reason is null,
    'blocked_reason', v_reason,
    'exclude_tiberias', public.scraped_lead_digest_cfg('scraped_lead_daily_digest_exclude_tiberias', 1) = 1,
    'suppress_individual', public.scraped_lead_digest_cfg('scraped_lead_daily_digest_suppress_individual', 0) = 1,
    'allowlist', coalesce((select c.value from public.app_config c
                            where c.key = 'scraped_lead_daily_digest_allowlist'), ''),
    'agents', v_agents
  );
end;
$$;

create or replace function public.scraped_lead_daily_digest_run(
  p_now timestamptz default now(),
  p_force boolean default false
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hhmm int;
  v_il_min int;
  v_start int;
  v_sent int := 0;
  v_slot int;
  r record;
  v_from timestamptz;
  v_msg jsonb;
begin
  if public.scraped_lead_digest_cfg('scraped_lead_daily_digest_enabled', 0) <> 1 then
    update public.app_config
       set value = ''
     where key = 'scraped_lead_daily_digest_enabled_at'
       and value is distinct from '';
    return 0;
  end if;

  -- ההדלקה נרשמת בפעם הראשונה שהדגל דלוק, גם לפני 17:00, כדי שהמבט
  -- לאחור לא יכלול לידים מלפני ההדלקה. כיבוי מאפס את החותמת.
  update public.app_config
     set value = p_now::text
   where key = 'scraped_lead_daily_digest_enabled_at'
     and btrim(value) = '';

  if public.scraped_lead_digest_shabbat(p_now) then
    return 0;
  end if;

  if not p_force then
    v_hhmm := public.scraped_lead_digest_cfg('scraped_lead_daily_digest_time', 1700);
    v_il_min := extract(hour from (p_now at time zone 'Asia/Jerusalem'))::int * 60
              + extract(minute from (p_now at time zone 'Asia/Jerusalem'))::int;
    v_start := (v_hhmm / 100) * 60 + (v_hhmm % 100);
    if v_il_min < v_start or v_il_min >= v_start + 10 then
      return 0;
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('scraped_lead_daily_digest'));

  for r in
    select m.id, d.last_window_at
      from public.agency_members m
      left join public.agent_scraped_lead_digest d on d.agent_id = m.id
     where m.active
       and m.released_at is null
       and public.scraped_lead_digest_agent_allowed(m.id)
  loop
    -- עשר דקות, סוכן/ת בכל דקה לפי המזהה. דקה שדולגה נשלחת בדקה הבאה
    -- בתוך החלון, כי התנאי הוא "הגיע התור", לא "רק בדקה הזו".
    if not p_force then
      v_slot := mod(abs(hashtext(r.id::text)), 10);
      if (v_il_min - v_start) < v_slot then
        continue;
      end if;
    end if;
    if r.last_window_at is not null
       and r.last_window_at > p_now - interval '20 minutes'
       and not p_force then
      continue;
    end if;
    v_from := public.scraped_lead_digest_from(r.last_window_at, p_now);
    v_msg := public.scraped_lead_digest_message(r.id, v_from, p_now);
    if v_msg is not null then
      insert into public.notifications (agent_id, type, title, body, suppress_push, action_path)
      values (
        r.id,
        'scraped_lead_digest',
        v_msg ->> 'title',
        v_msg ->> 'body',
        false,
        '/crm?goto=accLeads&tab=demand'
      );
      v_sent := v_sent + 1;
    end if;
    insert into public.agent_scraped_lead_digest (agent_id, last_window_at, last_sent_at, last_lead_count)
    values (
      r.id,
      p_now,
      case when v_msg is not null then p_now end,
      coalesce((v_msg ->> 'lead_count')::int, 0)
    )
    on conflict (agent_id) do update set
      last_window_at = excluded.last_window_at,
      last_sent_at = coalesce(excluded.last_sent_at, public.agent_scraped_lead_digest.last_sent_at),
      last_lead_count = excluded.last_lead_count;
  end loop;

  return v_sent;
end;
$$;

create or replace function public.scraped_lead_digest_suppress_one()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead uuid;
begin
  if new.type is distinct from 'open_demand' then
    return new;
  end if;
  if public.scraped_lead_digest_cfg('scraped_lead_daily_digest_enabled', 0) <> 1
     or public.scraped_lead_digest_cfg('scraped_lead_daily_digest_suppress_individual', 0) <> 1 then
    return new;
  end if;
  -- רק התראה שנכתבת מתוך scraped_lead_notify_demand. כותב אחר של open_demand
  -- אינו מסמן את המזהה, וההתראה נשארת.
  begin
    v_lead := nullif(current_setting('app.scraped_lead_notify_id', true), '')::uuid;
  exception when others then
    return new;
  end;
  if v_lead is null then
    return new;
  end if;
  if public.scraped_lead_digest_covers(new.agent_id, v_lead) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists scraped_lead_digest_suppress_one on public.notifications;
create trigger scraped_lead_digest_suppress_one
  before insert on public.notifications
  for each row
  execute function public.scraped_lead_digest_suppress_one();

-- הגוף מפרודקשן (md5(prosrc) = f589eefcc3912ae783d0cf0cc797d3cc), ועליו רק סימון הליד.
-- הבדיקה shared_fn_invariants דורשת שתקרת 15 תישאר בגוף האחרון.
CREATE OR REPLACE FUNCTION public.scraped_lead_notify_demand(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r        public.scraped_leads%rowtype;
  v_title  text;
  v_body   text;
  v_n      int := 0;
  v_days   int := greatest(1, coalesce(
             (select value::int from public.pricing_config
               where key = 'notif_burst_scraped_stale_days'), 14));
  v_site   boolean;
  v_on     boolean;
  v_cap    int;
  v_fanout int;
  v_look   int;
  v_suppress boolean := false;
  v_match  boolean;
  v_done   boolean := false;
  v_hits   int := 0;
  v_all    int := 0;
  v_prior  int := 0;
  v_rn     int := 0;
  v_nid    uuid;
  v_line   text;
  v_street text;
  v_prooms numeric;
  v_social boolean := false;
  v_tpl    boolean := false;
  v_link   text := null;
  v_supply jsonb;
  v_hood   text;
  v_place  text;
  v_size   text;
  v_floor  text;
  rec      record;
begin
  -- הסיכום היומי משתיק רק התראה שנכתבת מכאן, ורק לליד שהסיכום כולל.
  perform set_config('app.scraped_lead_notify_id', p_id::text, true);
  select * into r from public.scraped_leads where id = p_id for update;
  if not found or r.demand_notified_at is not null or r.claimed_by is not null
     or not public.scraped_lead_is_demand(r.status, r.lead_type, r.no_broker, r.posted_at, r.city_id) then
    perform set_config('app.scraped_lead_notify_id', '', true);

    return 0;
  end if;

  if pg_catalog.to_regprocedure('public.notifications_suppress_on()') is not null then
    execute 'select public.notifications_suppress_on()' into v_suppress;
  end if;
  v_site := coalesce(r.push_site_only, false)
    or (r.posted_at is not null and r.posted_at < now() - make_interval(days => v_days))
    or coalesce(v_suppress, false);
  -- מלאי בלי date_known, או שורה שסומנה לא לדחיפה: אין שורת התראה בכלל,
  -- לא בפעמון ולא בוואטסאפ. מודעה עם תאריך ידוע ובתוך התקרה ממשיכה כרגיל.
  if r.source in ('madlan', 'yad2') and (
    not coalesce(r.date_known, false) or coalesce(r.push_site_only, false)
  ) then
    perform set_config('app.scraped_lead_notify_id', '', true);

    return 0;
  end if;

  v_social := public.social_buyer_is_dm(r.source, r.lead_type);
  -- בלי יומן אי אפשר לחתוך ל-8. לא מסמנים כמופץ, והסבב ינסה שוב.
  if v_social and pg_catalog.to_regclass('public.open_demand_notify_log') is null then
    perform set_config('app.scraped_lead_notify_id', '', true);

    return 0;
  end if;
  if v_social and pg_catalog.to_regprocedure('public.whatsapp_template_cap_on()') is not null then
    execute 'select public.whatsapp_template_cap_on()' into v_tpl;
  end if;
  -- תקרת התבניות כבויה (notif_digest_enabled = 0): פעמון בלבד, בלי וואטסאפ.
  if v_social and not coalesce(v_tpl, false) then
    v_site := true;
  end if;

  v_on := coalesce((select value::int from public.pricing_config
                     where key = 'open_demand_notify_cap_enabled'), 0) = 1;
  v_match := coalesce((select value::int from public.pricing_config
                        where key = 'scraped_lead_matching_enabled'), 0) = 1;
  v_cap := greatest(1, least(coalesce(
             (select value::int from public.pricing_config
               where key = 'open_demand_notify_cap'), 8), 80));
  v_look := greatest(1, least(coalesce(
             (select value::int from public.pricing_config
               where key = 'open_demand_pull_lookback_days'), 14), 90));

  if r.source in ('madlan', 'yad2') then
    -- מודעת לוח: בלי טלפון, בלי חיוב ובלי פניה לבעלים.
    -- מיקום, חדרים, שטח, קומה ומחיר. הקישור ב-action_url, לא בטקסט.
    v_title := 'מודעה חדשה ב' || r.city;
    v_hood := null;
    if r.neighborhood_id is not null then
      select n.name into v_hood from public.neighborhoods n where n.id = r.neighborhood_id;
    end if;
    v_place := case
      when nullif(btrim(v_hood), '') is not null then btrim(v_hood) || ', ' || r.city
      else r.city
    end;
    -- מ"ר, מ״ר, מ׳ר, מר או מטר. "מרפסות" ו"מרתף" אינם שטח:
    -- אחרי היחידה חייב מפריד, לא אות.
    v_size := substring(
      coalesce(r.demand_summary, '') || ' '
      from '([0-9]{1,4})[[:space:]]*(מ["״׳]ר|מטר|מר)[[:space:],.]'
    );
    v_floor := substring(coalesce(r.demand_summary, '') from '(קומה[[:space:]]*[0-9]{1,2}|קרקע)');
    v_body := concat_ws(' · ',
      v_place,
      case when r.rooms is not null then trim_scale(r.rooms)::text || ' חדרים' end,
      case when v_size is not null then v_size || ' מ״ר' end,
      v_floor,
      case when r.budget is not null then '₪' || to_char(r.budget, 'FM999,999,999') end);
    v_link := null;
    if r.post_url ~* '^https://([a-z0-9-]+\.)*(madlan\.co\.il|yad2\.co\.il)/'
       and char_length(r.post_url) between 18 and 500
       and r.post_url !~ '[[:space:]@]' then
      v_link := r.post_url;
    end if;
  else
    v_title := 'ביקוש פתוח: '
      || case when r.lead_type = 'owner_inbound'
              then case r.deal_type when 'rent' then 'משכיר/ה' else 'מוכר/ת' end
              else case r.deal_type when 'rent' then 'מחפשים לשכור' else 'מחפשים לקנות' end end
      || ' ב' || r.city;
    v_body := concat_ws(' · ', r.property_type,
                        case when r.rooms is not null then trim_scale(r.rooms)::text || ' חדרים' end,
                        case when r.budget is not null
                             then case when r.lead_type = 'owner_inbound' then '₪' else 'עד ₪' end
                                  || to_char(r.budget, 'FM999,999,999') end,
                        case when r.move_in is not null then 'כניסה: ' || r.move_in end,
                        case when r.no_broker is not null then 'כתבו ללא תיווך' end)
      || case
           when v_social and public.social_post_host_ok(r.source_post_url)
             then '. בלי עלות. הסוכן הראשון שלוחץ "אני פונה" מקבל קישור לפוסט.'
           when v_social
             then '. בלי עלות. הסוכן הראשון שלוחץ "אני פונה" מקבל את פרטי הקשר.'
           else '. בלי עלות, למי שלוחץ ראשון על "אני פונה". '
                || 'אפשר להגיב רק בפוסט או בהודעת פייסבוק, לא ב-SMS ולא בוואטסאפ.'
         end;
    v_link := null;
  end if;


  -- מחפש/ת מפייסבוק: שורה על מלאי פעיל, רק כשהדגל הקיים דלוק.
  -- אין פניה לפונה. no_broker לא מגיע לכאן (scraped_lead_is_demand).
  if r.lead_type = 'seeker_inbound'
     and r.source = 'facebook_group'
     and r.no_broker is null
     and coalesce((select value::int from public.pricing_config
                    where key = 'scraped_lead_matching_enabled'), 0) = 1
     and pg_catalog.to_regprocedure('public.scraped_seeker_supply(uuid)') is not null then
    begin
      v_supply := public.scraped_seeker_supply(r.id);
      if coalesce((v_supply ->> 'properties')::int, 0)
         + coalesce((v_supply ->> 'listings')::int, 0) > 0 then
        v_body := left(v_body || E'\nיש התאמה במלאי הפעיל. בלי לפנות לבעלים.', 500);
      end if;
    exception when others then
      null;
    end;
  end if;

  -- התאמה רק כשהתקרה כבויה. תקרה דלוקה נשארת המסלול של 20271029220000.
  if v_match and not v_on and not v_social then
    v_fanout := coalesce(
      (select value::int from public.pricing_config
        where key = 'notif_burst_demand_fanout'), 15);

    if r.match_first_at is not null
       and r.match_first_at > now() - interval '30 minutes' then
      perform set_config('app.scraped_lead_notify_id', '', true);

      return 0;
    elsif r.match_first_at is not null then
      select count(*)::int into v_rn
        from public.scraped_lead_match_dispatch d
       where d.scraped_lead_id = p_id;
      for rec in
        select a.agent_id
          from public.scraped_lead_demand_audience(p_id) a
         where not exists (
           select 1 from public.scraped_lead_match_dispatch d
            where d.scraped_lead_id = p_id and d.agent_id = a.agent_id
         )
         order by a.base_rn
      loop
        v_rn := v_rn + 1;
        insert into public.notifications (agent_id, type, title, body, suppress_push, action_url)
        values (
          rec.agent_id, 'open_demand', v_title, left(v_body, 500),
          v_site or (v_fanout > 0 and v_rn > v_fanout),
          v_link
        )
        returning id into v_nid;
        insert into public.scraped_lead_match_dispatch
          (scraped_lead_id, agent_id, notification_id, wave, score)
        values (p_id, rec.agent_id, v_nid, 2, 0);
        v_n := v_n + 1;
      end loop;
      update public.scraped_leads set demand_notified_at = now() where id = p_id;
      perform set_config('app.scraped_lead_notify_id', '', true);

      return v_n;
    else
      select count(*)::int into v_all from public.scraped_lead_demand_audience(p_id);
      select count(*)::int into v_hits
        from public.scraped_lead_matches(p_id) h
        join public.scraped_lead_demand_audience(p_id) a on a.agent_id = h.agent_id;
      if v_hits > 0 then
        for rec in
          select h.agent_id, h.score, h.match_kind, h.matched_client_ids, h.matched_property_ids, h.exact
            from public.scraped_lead_matches(p_id) h
            join public.scraped_lead_demand_audience(p_id) a on a.agent_id = h.agent_id
           order by h.score desc, a.base_rn
        loop
          v_rn := v_rn + 1;
          v_street := null;
          v_prooms := null;
          if rec.match_kind = 'has_property' and rec.matched_property_ids[1] is not null then
            select p.street, p.rooms into v_street, v_prooms
              from public.properties p
             where p.id = rec.matched_property_ids[1];
          end if;
          v_line := public.scraped_lead_match_line(rec.match_kind, rec.exact, v_prooms, v_street);
          insert into public.notifications (
            agent_id, type, title, body, suppress_push, action_url,
            match_score, match_kind, matched_client_ids, matched_property_ids
          )
          values (
            rec.agent_id, 'open_demand', v_title,
            left(v_body || coalesce(E'\n' || v_line, ''), 500),
            v_site or (v_fanout > 0 and v_rn > v_fanout),
            v_link,
            rec.score, rec.match_kind, rec.matched_client_ids, rec.matched_property_ids
          )
          returning id into v_nid;
          insert into public.scraped_lead_match_dispatch (
            scraped_lead_id, agent_id, notification_id, wave, score, match_kind,
            matched_client_ids, matched_property_ids
          )
          values (
            p_id, rec.agent_id, v_nid, 1, rec.score, rec.match_kind,
            rec.matched_client_ids, rec.matched_property_ids
          );
          v_n := v_n + 1;
        end loop;
        if v_hits >= v_all then
          update public.scraped_leads
             set demand_notified_at = now(), match_first_at = now()
           where id = p_id;
        else
          update public.scraped_leads set match_first_at = now() where id = p_id;
        end if;
        perform set_config('app.scraped_lead_notify_id', '', true);

        return v_n;
      end if;
    end if;
  end if;

  -- מי שכבר קיבל בגל הראשון לא מקבל שוב, ונספר בתקרת 15.
  v_prior := coalesce((
    select count(*)::int from public.scraped_lead_match_dispatch d
     where d.scraped_lead_id = p_id
  ), 0);

  if not v_on and not v_social then
    v_fanout := coalesce(
      (select value::int from public.pricing_config
        where key = 'notif_burst_demand_fanout'), 15);
    insert into public.notifications (agent_id, type, title, body, suppress_push, action_url)
    select s.id, 'open_demand', v_title, left(v_body, 500),
           v_site or (v_fanout > 0 and (s.rn + v_prior) > v_fanout),
           v_link
      from (
        select m.id,
               row_number() over (
                 order by
                   case
                     when a.city_id = r.city_id then 0
                     when exists (
                       select 1
                         from public.agent_lead_preferences lp
                         join public.neighborhoods n
                           on n.id = any (lp.preferred_neighborhoods)
                        where lp.agent_id = m.id
                          and lp.active
                          and n.city_id = r.city_id
                     ) then 1
                     else 2
                   end,
                   w.last_message_at desc nulls last,
                   m.id
               ) as rn
          from public.agency_members m
          left join public.agencies a on a.id = m.agency_id
          left join public.whatsapp_conversations w on w.agent_id = m.id
         where m.active
           and public.agent_works_city(m.id, r.city_id)
           and public.agent_handles_type(m.id, r.property_type, r.deal_type)
           and not exists (
             select 1 from public.scraped_lead_match_dispatch d
              where d.scraped_lead_id = p_id and d.agent_id = m.id
           )
      ) s;
    get diagnostics v_n = row_count;
  else
    with eligible as (
      select m.id as agent_id, pulls.last_pull, noted.last_notified
        from public.agency_members m
        left join lateral (
          select max(x.at) as last_pull
            from (
              select l.unlocked_at as at
                from public.leads l
               where l.unlocked_by = m.id
                 and l.unlocked_at is not null
                 and l.unlocked_at >= now() - make_interval(days => v_look)
                 and l.unlocked_at > l.created_at + interval '1 second'
              union all
              select s.claimed_at
                from public.scraped_leads s
               where s.claimed_by = m.id
                 and s.claimed_at is not null
                 and s.claimed_at >= now() - make_interval(days => v_look)
            ) x
        ) pulls on true
        left join lateral (
          select max(n.created_at) as last_notified
            from public.notifications n
           where n.agent_id = m.id
             and n.type = 'open_demand'
        ) noted on true
       where m.active
         and m.released_at is null
         and coalesce(m.license_status, '') not in ('not_found', 'inactive')
         and public.notification_type_enabled(m.id, 'open_demand')
         and public.agent_works_city(m.id, r.city_id)
         and public.agent_handles_type(m.id, r.property_type, r.deal_type)
         and not exists (
           select 1 from public.scraped_lead_match_dispatch d
            where d.scraped_lead_id = p_id and d.agent_id = m.id
         )
    ),
    ranked as (
      select e.agent_id, e.last_pull, e.last_notified,
             row_number() over (
               order by e.last_pull asc nulls first,
                        e.last_notified asc nulls first,
                        random()
             ) as rk
        from eligible e
    ),
    picked as (
      select * from ranked where rk <= greatest(0, v_cap - v_prior)
    ),
    ins as (
      insert into public.notifications (agent_id, type, title, body, suppress_push, action_url)
      select p.agent_id, 'open_demand', v_title, left(v_body, 500), v_site, v_link
        from picked p
      returning agent_id
    ),
    logged as (
      insert into public.open_demand_notify_log
        (scraped_lead_id, agent_id, rank, reason, last_pull_at, last_notified_at, cap, lookback_days)
      select p_id, p.agent_id, p.rk,
             case when p.last_pull is null then 'no_pull' else 'recent_pull' end,
             p.last_pull, p.last_notified, v_cap, v_look
        from picked p
        join ins i on i.agent_id = p.agent_id
      returning agent_id
    )
    select count(*)::int into v_n
      from ins;
  end if;

  update public.scraped_leads set demand_notified_at = now() where id = p_id;
  perform set_config('app.scraped_lead_notify_id', '', true);

  return v_n;
end $function$;

revoke all on function public.scraped_lead_digest_cfg(text, integer) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_shabbat(timestamptz) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_line(text, numeric, text, text, numeric, text, text) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_rows(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_message(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_agent_allowed(uuid) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_covers(uuid, uuid) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_from(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.scraped_lead_daily_digest_preview(timestamptz) from public, anon, authenticated;
revoke all on function public.scraped_lead_daily_digest_run(timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.scraped_lead_digest_suppress_one() from public, anon, authenticated;
revoke all on function public.scraped_lead_notify_demand(uuid) from public, anon, authenticated;

grant execute on function public.scraped_lead_digest_cfg(text, integer) to service_role;
grant execute on function public.scraped_lead_digest_shabbat(timestamptz) to service_role;
grant execute on function public.scraped_lead_digest_line(text, numeric, text, text, numeric, text, text) to service_role;
grant execute on function public.scraped_lead_digest_rows(uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.scraped_lead_digest_message(uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.scraped_lead_digest_agent_allowed(uuid) to service_role;
grant execute on function public.scraped_lead_digest_covers(uuid, uuid) to service_role;
grant execute on function public.scraped_lead_digest_from(timestamptz, timestamptz) to service_role;
grant execute on function public.scraped_lead_daily_digest_preview(timestamptz) to service_role;
grant execute on function public.scraped_lead_daily_digest_run(timestamptz, boolean) to service_role;
grant execute on function public.scraped_lead_digest_suppress_one() to service_role;
grant execute on function public.scraped_lead_notify_demand(uuid) to service_role;

comment on function public.scraped_lead_daily_digest_preview(timestamptz) is
  'מה כל סוכן/ת היה/הייתה מקבל/ת בסיכום היומי של לידים מ-scraped_leads, בלי לכתוב התראה. עובד גם כשהדגל כבוי. service_role בלבד.';
comment on function public.scraped_lead_daily_digest_run(timestamptz, boolean) is
  'כותב scraped_lead_digest אחד לסוכן/ת עם לידים חדשים. כבוי כש-scraped_lead_daily_digest_enabled הוא 0. השליחה מפוזרת על עשר הדקות של החלון. בלי שליחה משישי 13:00 עד סוף שבת. service_role בלבד.';
comment on function public.scraped_lead_notify_demand(uuid) is
  'התראת ביקוש פתוח. מסמנת את הליד ל-scraped_lead_digest_suppress_one, כדי שהסיכום היומי ישתיק רק את ההתראה הזו.';

do $do$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - הסיכום היומי של לידים מ-scraped_leads לא תוזמן';
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'scraped-lead-daily-digest') then
    perform cron.unschedule('scraped-lead-daily-digest');
  end if;
  perform cron.schedule(
    'scraped-lead-daily-digest',
    '* * * * *',
    'select public.scraped_lead_daily_digest_run()');
end $do$;
