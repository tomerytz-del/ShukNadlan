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

-- העטיפה מסמנת את הליד לטריגר, בלי להעתיק את גוף scraped_lead_notify_demand.
do $wrap$
begin
  if to_regprocedure('public.scraped_lead_notify_demand_inner(uuid)') is null
     and to_regprocedure('public.scraped_lead_notify_demand(uuid)') is not null then
    alter function public.scraped_lead_notify_demand(uuid)
      rename to scraped_lead_notify_demand_inner;
  end if;
end
$wrap$;

create or replace function public.scraped_lead_notify_demand(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if to_regprocedure('public.scraped_lead_notify_demand_inner(uuid)') is null then
    return 0;
  end if;
  perform set_config('app.scraped_lead_notify_id', p_id::text, true);
  begin
    v_n := public.scraped_lead_notify_demand_inner(p_id);
  exception when others then
    perform set_config('app.scraped_lead_notify_id', '', true);
    raise;
  end;
  perform set_config('app.scraped_lead_notify_id', '', true);
  return coalesce(v_n, 0);
end;
$$;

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

do $inner$
begin
  if to_regprocedure('public.scraped_lead_notify_demand_inner(uuid)') is not null then
    revoke all on function public.scraped_lead_notify_demand_inner(uuid) from public, anon, authenticated;
    grant execute on function public.scraped_lead_notify_demand_inner(uuid) to service_role;
  end if;
end
$inner$;

comment on function public.scraped_lead_daily_digest_preview(timestamptz) is
  'מה כל סוכן/ת היה/הייתה מקבל/ת בסיכום היומי של לידים מ-scraped_leads, בלי לכתוב התראה. עובד גם כשהדגל כבוי. service_role בלבד.';
comment on function public.scraped_lead_daily_digest_run(timestamptz, boolean) is
  'כותב scraped_lead_digest אחד לסוכן/ת עם לידים חדשים. כבוי כש-scraped_lead_daily_digest_enabled הוא 0. השליחה מפוזרת על עשר הדקות של החלון. בלי שליחה משישי 13:00 עד סוף שבת. service_role בלבד.';
comment on function public.scraped_lead_notify_demand(uuid) is
  'עוטפת את scraped_lead_notify_demand_inner ומסמנת את הליד, כדי שהסיכום היומי יוכל להשתיק רק את ההתראה הזו.';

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
