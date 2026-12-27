-- ============================================================================
-- "מה גבריאלה לא הצליחה" - סריקה יומית של השיחות, ורשימה אחת של נושאים לשיפור
--
-- תומר, 27.12.2026. כל בוקר gabriela-gaps קוראת את השיחות של אתמול (סוכנים,
-- גולשים, צוות ההטמעה, וסיכומי השיחות הקוליות), וכותבת כאן נושאים: יכולת חסרה,
-- תקלה, או תשובה שגויה. נושא שחוזר מצטרף לנושא הקיים ולא נפתח שוב.
--
--   gabriela_gaps       הנושא, ההמלצה והסטטוס שמנהל/ת הפלטפורמה קבע/ה
--   gabriela_gap_hits   כל מופע (הודעה אחת), בלי הטקסט שלה
--   gabriela_gap_scans  יום אחד = שורה אחת: נסרק, רץ או נכשל
--
-- ‏docs/gabriela-gaps.md. אידמפוטנטית.
-- ============================================================================

create table if not exists public.gabriela_gaps (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('missing', 'fault', 'wrong')),
  title          text not null,
  detail         text not null default '',
  recommendation text not null default '',
  -- "נראה שכבר קיים": מה ברשימת הכלים של היום עונה על זה. ריק = לא נמצא
  exists_today   text not null default '',
  status         text not null default 'open' check (status in ('open', 'planned', 'done', 'dismissed')),
  resolved_at    timestamptz,
  reopened_at    timestamptz,
  announced_at   timestamptz,
  created_at     timestamptz not null default now()
);
comment on table public.gabriela_gaps is
  'נושאים שגבריאלה לא הצליחה לבצע, מהסריקה היומית (gabriela-gaps). בלי שמות וטלפונים. docs/gabriela-gaps.md';

create table if not exists public.gabriela_gap_hits (
  gap_id   uuid not null references public.gabriela_gaps(id) on delete cascade,
  -- מזהה ההודעה ב-whatsapp_messages, או live:<md5> לשיחה קולית. בלי FK: הודעות נמחקות, והספירה נשארת
  ref      text not null,
  channel  text not null check (channel in ('agent', 'public', 'csm', 'live')),
  agent_id uuid references public.agency_members(id) on delete set null,
  -- מי פנה כשאין agent_id, לספירה בלבד: ההודעה הראשונה של הגולש/ת באותו יום. בלי מזהה של אדם
  person   text,
  at       timestamptz not null,
  primary key (gap_id, ref)
);
comment on table public.gabriela_gap_hits is
  'מופעים של נושא ב-gabriela_gaps, לספירה. בלי תוכן ההודעה. docs/gabriela-gaps.md';
create index if not exists gabriela_gap_hits_agent_idx on public.gabriela_gap_hits (agent_id);

create table if not exists public.gabriela_gap_scans (
  day           date primary key,
  -- partial: נגמר הזמן באמצע יום עמוס, וההרצה הבאה ממשיכה מ-chunks_done
  status        text not null check (status in ('running', 'partial', 'done', 'failed')),
  attempts      int not null default 1,
  chunks_done   int not null default 0,
  started_at    timestamptz not null default now(),
  messages      int not null default 0,
  -- סירוב מכוון (נכס שלא שותף, קוד כניסה): נספר ואינו נושא
  declined      int not null default 0,
  error         text
);
comment on table public.gabriela_gap_scans is
  'יום אחד של שיחות = שורה אחת. gabriela-gaps תופסת יום דרך gabriela_gap_claim. docs/gabriela-gaps.md';

alter table public.gabriela_gaps enable row level security;
alter table public.gabriela_gap_hits enable row level security;
alter table public.gabriela_gap_scans enable row level security;
revoke all on table public.gabriela_gaps, public.gabriela_gap_hits, public.gabriela_gap_scans from anon, authenticated;
grant select, insert, update, delete on table public.gabriela_gaps, public.gabriela_gap_hits, public.gabriela_gap_scans to service_role;

-- ---------------------------------------------------------------------------
-- 14 הימים שלפני היום ומצבם: waiting (אפשר לסרוק), resting (נכשל, חוזר אחרי חצי
-- שעה), failed (שש פעמים, הפסיקה לנסות), done. מקום אחד לחלון ולמספר הניסיונות.
-- ---------------------------------------------------------------------------
create or replace function public.gabriela_gap_days()
returns table (day date, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.day::date, case
           when s.day is null or s.status = 'partial' then 'waiting'
           when s.status = 'done' then 'done'
           when s.started_at >= now() - interval '30 minutes' then 'resting'
           when s.attempts >= 6 then 'failed'
           else 'waiting' end
    from generate_series(public.coach_today() - 14, public.coach_today() - 1, interval '1 day') as d(day)
    left join public.gabriela_gap_scans s on s.day = d.day::date;
$$;
revoke all on function public.gabriela_gap_days() from public, anon, authenticated;
grant execute on function public.gabriela_gap_days() to service_role;

-- מהישן לחדש
create or replace function public.gabriela_gap_next_day()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select min(day) from public.gabriela_gap_days() where state = 'waiting';
$$;
revoke all on function public.gabriela_gap_next_day() from public, anon, authenticated;
grant execute on function public.gabriela_gap_next_day() to service_role;

-- תפיסת יום. ה-cron והכפתור יכולים לרוץ יחד, ובלי נעילה שניהם היו פותחים אותם נושאים
create or replace function public.gabriela_gap_claim()
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
begin
  perform pg_advisory_xact_lock(hashtext('gabriela_gap_claim'));
  -- סריקה אחת בכל רגע, גם על ימים שונים: כל יום נשען על הנושאים שהיום שלפניו פתח
  if exists (select 1 from public.gabriela_gap_scans
              where status = 'running' and started_at > now() - interval '5 minutes') then
    return null;
  end if;
  v_day := public.gabriela_gap_next_day();
  if v_day is null then return null; end if;
  insert into public.gabriela_gap_scans as s (day, status) values (v_day, 'running')
  on conflict (day) do update set status = 'running', attempts = s.attempts + 1, started_at = now(), error = null;
  return v_day;
end;
$$;
revoke all on function public.gabriela_gap_claim() from public, anon, authenticated;
grant execute on function public.gabriela_gap_claim() to service_role;

-- ---------------------------------------------------------------------------
-- השיחות של יום אחד (שעון ישראל). הודעה יוצאת נכנסת רק אם יצאה עד 15 דקות אחרי
-- הודעה נכנסת מאותו מספר: כך התראות ותבניות יזומות אינן נקראות כתשובות. היום
-- נקבע לפי ההודעה הנכנסת, ותשובה של 00:00:05 נשארת עם השאלה שלה.
-- ‏names: שמות לקוחות, בעלים וסוכנים, שהפונקציה מוחקת מהטקסט לפני המודל.
-- ---------------------------------------------------------------------------
create or replace function public.gabriela_gap_day(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select p_day::timestamp at time zone 'Asia/Jerusalem' as a,
           (p_day + 1)::timestamp at time zone 'Asia/Jerusalem' as z
  ), raw as (
    select m.*,
           max(m.created_at) filter (where m.direction = 'in') over (w order by m.created_at, m.direction, m.id) as last_in,
           -- השורה הנכנסת נכתבת לפני הזיהוי, ולחיצה שנענית בקוד נשארת בלי agent_id: הסוכן/ת לפי כל השיחה
           (max(m.agent_id::text) over w)::uuid as who_id
      from b join public.whatsapp_messages m
        on m.created_at >= b.a - interval '15 minutes' and m.created_at < b.z + interval '15 minutes'
    -- לפי שני המספרים: סוכן/ת שכתב/ה למספר הציבורי הוא/היא גולש/ת שם
    window w as (partition by m.wa_phone, m.phone_number_id)
  ), demo as (
    select x.who_id from (select distinct who_id from raw where who_id is not null) x
     where public.agent_is_demo(x.who_id)
  ), msg as (
    select r.id, r.created_at, r.direction, r.msg_type, left(coalesce(r.body, ''), 2500) as body, r.who_id as agent_id,
           r.direction = 'out' and (r.error is not null or r.status is not distinct from 'failed') as lost,
           first_value(r.id) over (partition by r.wa_phone, r.phone_number_id order by r.created_at, r.direction, r.id) as conv,
           case when r.who_id is not null then 'agent'
                when exists (select 1 from public.csm_staff c where c.phone_e164 = r.wa_phone) then 'csm'
                else 'public' end as channel
      from raw r cross join b
     where r.last_in >= b.a and r.last_in < b.z
       and r.created_at <= r.last_in + interval '15 minutes'
       and r.msg_type is distinct from 'template'
       and not exists (select 1 from demo d where d.who_id = r.who_id)
  ), live as (
    select w.agent_id, h.value ->> 'content' as body
      from public.whatsapp_conversations w
      cross join lateral jsonb_array_elements(case when jsonb_typeof(w.history) = 'array' then w.history else '[]'::jsonb end) h
     where h.value ->> 'role' = 'user'
       and h.value ->> 'content' like '[סיכום שיחה קולית ב-CRM%הסתיימה ב-' || to_char(p_day, 'DD/MM') || ' %'
       and not public.agent_is_demo(w.agent_id)
  ), who as (
    select agent_id from msg where agent_id is not null union select agent_id from live
  )
  select jsonb_build_object(
    'messages', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'at', created_at, 'conv', conv, 'channel', channel, 'agent_id', agent_id,
        'dir', direction, 'type', msg_type, 'text', body, 'lost', lost) order by conv, created_at, direction, id) from msg), '[]'::jsonb),
    'live', coalesce((select jsonb_agg(jsonb_build_object(
        'ref', 'live:' || md5(body), 'agent_id', agent_id, 'text', left(body, 8000),
        'at', (p_day + substring(body from 'הסתיימה ב-\d\d/\d\d (\d\d:\d\d)')::time) at time zone 'Asia/Jerusalem')) from live), '[]'::jsonb),
    'names', coalesce((select jsonb_agg(distinct n) from (
        select c.full_name as n from public.agent_clients c join who using (agent_id)
        union all
        select o.owner_name from public.property_owners o
          join public.properties p on p.id = o.property_id join who on who.agent_id = p.agent_id
        union all
        select l.raw_name from public.leads l join who using (agent_id)
        union all
        select a.display_name from public.agency_members a
        union all
        select s.display_name from public.csm_staff s) q
       where nullif(btrim(n), '') is not null), '[]'::jsonb));
$$;
revoke all on function public.gabriela_gap_day(date) from public, anon, authenticated;
grant execute on function public.gabriela_gap_day(date) to service_role;

-- ---------------------------------------------------------------------------
-- שמירת מנה אחת של יום, בטרנזקציה אחת. יום עמוס נשמר מנה אחר מנה, וריצה שנעצרה
-- ממשיכה מהמנה הבאה. ‏p_chunk חייב להיות המנה הבאה בתור, ולכן מנה אינה נשמרת פעמיים.
-- p_items: [{gap_id|null, kind, title, detail, recommendation, exists_today, hits:[{ref,channel,agent_id,person,at}]}]
-- p_updates: [{gap_id, exists_today}] - נושאים ישנים שנבדקו מול רשימת הכלים של היום
-- ---------------------------------------------------------------------------
create or replace function public.gabriela_gap_save(
  p_day date, p_chunk int, p_last boolean, p_messages int, p_declined int, p_items jsonb, p_updates jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id   uuid;
  v_new  int := 0;
begin
  update public.gabriela_gap_scans
     set status = case when p_last then 'done' else 'running' end, chunks_done = p_chunk + 1,
         attempts = 1, messages = p_messages, declined = declined + greatest(0, p_declined), error = null
   where day = p_day and status = 'running' and chunks_done = p_chunk;
  if not found then
    raise exception 'gabriela_gap_save: chunk not claimed' using errcode = '55000';
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_id := nullif(v_item ->> 'gap_id', '')::uuid;
    if v_id is null then
      insert into public.gabriela_gaps (kind, title, detail, recommendation, exists_today)
      values (v_item ->> 'kind', v_item ->> 'title', coalesce(v_item ->> 'detail', ''),
              coalesce(v_item ->> 'recommendation', ''), coalesce(v_item ->> 'exists_today', ''))
      returning id into v_id;
      v_new := v_new + 1;
    end if;
    insert into public.gabriela_gap_hits (gap_id, ref, channel, agent_id, person, at)
    select v_id, h ->> 'ref', h ->> 'channel',
           (select a.id from public.agency_members a where a.id = nullif(h ->> 'agent_id', '')::uuid),
           h ->> 'person', (h ->> 'at')::timestamptz
      from jsonb_array_elements(v_item -> 'hits') h
    on conflict (gap_id, ref) do nothing;
    -- טופל וחזר אחרי הטיפול: נפתח שוב, ונכנס להתראה הבאה
    update public.gabriela_gaps g
       set status = 'open', reopened_at = now(), resolved_at = null, announced_at = null
     where g.id = v_id and g.status = 'done'
       and exists (select 1 from public.gabriela_gap_hits h where h.gap_id = g.id and h.at > g.resolved_at);
  end loop;

  update public.gabriela_gaps g
     set exists_today = u.exists_today
    from jsonb_to_recordset(coalesce(p_updates, '[]'::jsonb)) as u(gap_id uuid, exists_today text)
   where g.id = u.gap_id and u.exists_today is not null and g.exists_today is distinct from u.exists_today;
  return v_new;
end;
$$;
revoke all on function public.gabriela_gap_save(date, int, boolean, int, int, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.gabriela_gap_save(date, int, boolean, int, int, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- התראת הבוקר, למנהלי הפלטפורמה: רק על נושא חדש או נושא שחזר, ורק כשאין עוד
-- ימים שמחכים (14 הימים הראשונים הם הודעה אחת ולא ארבע-עשרה).
-- ---------------------------------------------------------------------------
create or replace function public.gabriela_gap_announce()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids   uuid[];
  v_lines text[];
  v_n     int;
begin
  if exists (select 1 from public.gabriela_gap_days() where state in ('waiting', 'resting')) then return 0; end if;
  with up as (
    update public.gabriela_gaps set announced_at = now()
     where status = 'open' and announced_at is null returning id, title
  )
  select array_agg(u.id), array_agg('- ' || u.title order by c.n desc, u.title)
    into v_ids, v_lines
    from up u cross join lateral (select count(*) n from public.gabriela_gap_hits h where h.gap_id = u.id) c;
  v_n := coalesce(cardinality(v_ids), 0);
  if v_n = 0 then return 0; end if;
  insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
  select m.id, 'system',
         case when v_n = 1 then 'גבריאלה: נושא חדש שהיא לא הצליחה בו' else 'גבריאלה: ' || v_n || ' נושאים שהיא לא הצליחה בהם' end,
         array_to_string(v_lines[1:3], E'\n') || case when v_n > 3 then E'\nועוד ' || (v_n - 3) else '' end,
         '/crm?goto=accGabGaps', false
    from public.agency_members m where m.is_platform_admin and m.active;
  return v_n;
end;
$$;
revoke all on function public.gabriela_gap_announce() from public, anon, authenticated;
grant execute on function public.gabriela_gap_announce() to service_role;

-- ---------------------------------------------------------------------------
-- המסך ב-CRM
-- ---------------------------------------------------------------------------
create or replace function public.admin_gabriela_gaps()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.current_is_platform_admin(), false) then
    raise exception 'admin_gabriela_gaps: not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pending', (select count(*) from public.gabriela_gap_days() where state in ('waiting', 'resting')),
    'failed',  (select coalesce(jsonb_agg(day order by day), '[]'::jsonb) from public.gabriela_gap_days() where state = 'failed'),
    'last',    (select jsonb_build_object('day', s.day, 'messages', s.messages, 'declined', s.declined)
                  from public.gabriela_gap_scans s where s.status = 'done' order by s.day desc limit 1),
    'gaps',    coalesce((select jsonb_agg(to_jsonb(x) order by x.times desc, x.last_at desc) from (
        select g.id, g.kind, g.title, g.detail, g.recommendation, g.exists_today, g.status, g.reopened_at,
               count(*) as times, count(distinct coalesce(h.agent_id::text, h.person, h.channel)) as people, max(h.at) as last_at,
               array_agg(distinct h.channel) as channels
          from public.gabriela_gaps g join public.gabriela_gap_hits h on h.gap_id = g.id
         group by g.id) x), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_gabriela_gaps() from public, anon, authenticated;
grant execute on function public.admin_gabriela_gaps() to authenticated;

create or replace function public.admin_gabriela_gap_set(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.current_is_platform_admin(), false) then
    raise exception 'admin_gabriela_gap_set: not allowed' using errcode = '42501';
  end if;
  update public.gabriela_gaps
     set status = p_status, resolved_at = case when p_status = 'done' then now() end
   where id = p_id;
  if not found then
    raise exception 'admin_gabriela_gap_set: not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.admin_gabriela_gap_set(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_gabriela_gap_set(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- כל בוקר, 04:03 עד 06:53 UTC, כל עשר דקות - ורק כשיש יום שמחכה. ביום רגיל
-- זו קריאה אחת; השאר בשביל ההרצה הראשונה (14 ימים) וניסיון חוזר.
-- ---------------------------------------------------------------------------
do $$
declare
  v_url text := 'https://obookujgolazrwycsiyn.supabase.co/functions/v1/gabriela-gaps';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - יש לתזמן את gabriela-gaps בדרך אחרת';
    return;
  end if;
  perform cron.unschedule('gabriela-gaps')
    where exists (select 1 from cron.job where jobname = 'gabriela-gaps');
  perform cron.schedule('gabriela-gaps', '3-53/10 4-6 * * *', format($cron$
    select net.http_post(
      url := %L,
      headers := jsonb_strip_nulls(jsonb_build_object(
        'Content-Type', 'application/json',
        'x-alert-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                                 where name = 'alert_cron_secret' limit 1))),
      timeout_milliseconds := 150000
    ) where public.gabriela_gap_next_day() is not null;
  $cron$, v_url));
end;
$$;
