-- נכס "במשא ומתן": ירד מהאתר לפני חתימה, ועוד לא נמכר (9.12.2026).
--
-- סוכן ביקש מגבריאלה להעביר דירה ל"משא ומתן" ונענה שאין סטטוס כזה; כשביקש
-- להוריד מפרסום היא העבירה לארכיון, כי הכלי שלה לא הכיר unpublished.
--
-- זה אינו ערך חדש ב-properties.status אלא מקור שלישי של unpublished:
-- unpublished_origin = 'negotiation'. כל מה שקורא status (ה-RLS של האתר, המדפים,
-- הדשבורדים, חסימת הכפילות, השיתופים) ממשיך לראות נכס שאינו באוויר, ושום רשימה
-- של סטטוסים אינה צריכה להתעדכן. מי שרוצה להציג "במשא ומתן" קורא את המקור.
--
-- תזכורות: נכס במשא ומתן ירד בכוונה, ולכן אינו מקבל "נכס מחכה לפרסום". במקום
-- לשכתב את שלוש הפונקציות של התזכורות הוא נכנס ל-unpublished_reminder_snooze
-- כ-muted, שהן כבר קוראות, ויוצא משם כשהסימון יורד.

alter table public.properties drop constraint if exists properties_unpublished_origin_chk;
alter table public.properties
  add constraint properties_unpublished_origin_chk
  check (unpublished_origin is null
         or unpublished_origin in ('draft', 'taken_down', 'negotiation'));

comment on column public.properties.unpublished_origin is
  'draft = נוצר unpublished. taken_down = היה active וירד. negotiation = במשא ומתן: ירד עד לחתימה, נכתב במפורש בידי הסוכן/ת. null = שורה ישנה בלי היסטוריה.';

-- הגרסה של 20271029190000, ועוד: 'negotiation' שנכתב באותו update נשמר, ונמחק
-- כשהנכס יוצא מ-unpublished (אחרת נמכר שחוזר למדף היה חוזר "במשא ומתן").
create or replace function public.properties_stamp_unpublished_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_negotiation boolean;
begin
  if tg_op = 'INSERT' then
    if new.status = 'active' then
      new.unpublished_at := null;
      new.unpublished_origin := null;
    elsif new.status = 'unpublished' then
      new.unpublished_at := coalesce(new.unpublished_at, now());
      if new.unpublished_origin is null then
        new.unpublished_origin := 'draft';
      end if;
    elsif new.unpublished_origin = 'negotiation' then
      new.unpublished_origin := null;
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- נכתב עכשיו, לא נשאר מהשורה הישנה
  -- coalesce: מקור null נותן null, ו-"not null" היה מדלג על taken_down ועל draft
  v_negotiation := coalesce(new.status = 'unpublished'
                   and new.unpublished_origin = 'negotiation'
                   and old.unpublished_origin is distinct from 'negotiation', false);

  if old.status = 'active' and new.status is distinct from 'active' then
    new.unpublished_at := now();
    if new.status = 'unpublished' and not v_negotiation then
      new.unpublished_origin := 'taken_down';
    end if;
  elsif new.status = 'active' then
    new.unpublished_at := null;
    new.unpublished_origin := null;
  -- sold/archived שיצאו מ-active כבר חתמו unpublished_at. מעבר אחר כך
  -- ל-unpublished מתחיל את השעון מחדש, אחרת תזכורת יוצאת על יום המכירה.
  elsif new.status = 'unpublished'
        and old.status in ('sold', 'rented', 'archived') then
    new.unpublished_at := now();
    if not v_negotiation then
      new.unpublished_origin := 'draft';
    end if;
  elsif new.status = 'unpublished' and new.unpublished_at is null then
    new.unpublished_at := now();
    if new.unpublished_origin is null then
      new.unpublished_origin := 'draft';
    end if;
  end if;

  if new.status <> 'unpublished' and new.unpublished_origin = 'negotiation' then
    new.unpublished_origin := null;
  end if;
  return new;
end $$;

revoke all on function public.properties_stamp_unpublished_at() from public, anon, authenticated;

-- ההשתקה של התזכורות. SECURITY DEFINER: לטבלה אין הרשאה ל-authenticated.
-- היציאה מוחקת את השורה, גם אם הסוכן/ת השתיק/ה את הנכס קודם בעצמו/ה: נכס
-- שחזר מהמשא ומתן בלי עסקה הוא בדיוק מה שכדאי להזכיר.
create or replace function public.properties_negotiation_snooze()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now boolean := new.status = 'unpublished' and new.unpublished_origin = 'negotiation';
  v_was boolean := tg_op = 'UPDATE'
                   and old.status = 'unpublished' and old.unpublished_origin = 'negotiation';
begin
  if v_now and not v_was and new.agent_id is not null then
    insert into public.unpublished_reminder_snooze (agent_id, property_id, muted, updated_at)
    values (new.agent_id, new.id, true, now())
    on conflict (agent_id, property_id) do update
      set muted = true, updated_at = now();
  elsif v_was and not v_now then
    delete from public.unpublished_reminder_snooze where property_id = new.id;
  end if;
  return null;
exception when others then
  raise warning 'properties_negotiation_snooze נכשל לנכס %: %', new.id, sqlerrm;
  return null;
end $$;

comment on function public.properties_negotiation_snooze() is
  'נכס במשא ומתן (unpublished + unpublished_origin = negotiation) מושתק בתזכורות "מחכה לפרסום", והיציאה מהמצב מחזירה אותן.';

revoke all on function public.properties_negotiation_snooze() from public, anon, authenticated;

drop trigger if exists properties_negotiation_snooze on public.properties;
create trigger properties_negotiation_snooze
  after insert or update of status, unpublished_origin on public.properties
  for each row execute function public.properties_negotiation_snooze();

-- ---------------------------------------------------------------------------
-- "נשאר באתר עם תווית": המצב השני של משא ומתן. הנכס נשאר active, והדגל מוצג
-- לגולשים כתווית "במשא ומתן". העמודה ציבורית בכוונה (היא התווית), ולכן פרטי
-- ההצעה אינם יושבים על properties אלא ב-property_negotiations למטה.
-- ---------------------------------------------------------------------------
alter table public.properties
  add column if not exists negotiation_on_site boolean not null default false;

comment on column public.properties.negotiation_on_site is
  'נכס במשא ומתן שנשאר באתר: status = active והמודעה מוצגת עם התווית "במשא ומתן". מתאפס כשהנכס אינו active.';

-- ---------------------------------------------------------------------------
-- מעקב: כל 14 יום שואלים אם הנכס עדיין במשא ומתן (בקשת תומר, 9.12.2026).
-- negotiation_checked_at הוא השעון: נקבע בכניסה למצב, ומתקדם בכל שאלה.
-- ---------------------------------------------------------------------------
alter table public.properties
  add column if not exists negotiation_checked_at timestamptz;

comment on column public.properties.negotiation_checked_at is
  'נכס במשא ומתן: מתי נכנס למצב, או מתי נשאל/ה הסוכן/ת בפעם האחרונה אם הוא עדיין שם. null כשאינו במשא ומתן.';

insert into public.pricing_config (key, value, description) values
  ('negotiation_followup_days', 14,
   'כל כמה ימים שואלים סוכן/ת אם נכס שסומן "במשא ומתן" עדיין שם, או שאפשר להחזיר אותו לפרסום.'),
  ('negotiation_manager_alert_days', 45,
   'אחרי כמה ימים במשא ומתן מנהל/ת המשרד מקבל/ת התראה אחת על הנכס.')
on conflict (key) do nothing;

-- ההגדרה האחת של "במשא ומתן", לשני המצבים. כל מי ששואל במסד קורא לה.
create or replace function public.property_in_negotiation(
  p_status text, p_origin text, p_on_site boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce((p_status = 'unpublished' and p_origin = 'negotiation')
               or (p_status = 'active' and p_on_site), false);
$$;

revoke all on function public.property_in_negotiation(text, text, boolean) from public, anon, authenticated;
grant execute on function public.property_in_negotiation(text, text, boolean) to authenticated, service_role;

-- השם ממוין אחרי properties_stamp_unpublished_at: טריגרי BEFORE רצים לפי שם,
-- וזה צריך לראות את המקור אחרי שהוא הוכרע שם.
create or replace function public.properties_negotiation_clock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_now boolean;
  v_was boolean := tg_op = 'UPDATE'
    and public.property_in_negotiation(old.status, old.unpublished_origin, old.negotiation_on_site);
begin
  if new.status is distinct from 'active' then
    new.negotiation_on_site := false;
  end if;
  v_now := public.property_in_negotiation(new.status, new.unpublished_origin, new.negotiation_on_site);
  if v_now and not v_was then
    new.negotiation_checked_at := now();
  elsif not v_now then
    new.negotiation_checked_at := null;
  end if;
  return new;
end $$;

revoke all on function public.properties_negotiation_clock() from public, anon, authenticated;

drop trigger if exists properties_stamp_z_negotiation_clock on public.properties;
create trigger properties_stamp_z_negotiation_clock
  before insert or update of status, unpublished_origin, negotiation_on_site on public.properties
  for each row execute function public.properties_negotiation_clock();

-- ---------------------------------------------------------------------------
-- יומן המשא ומתן: שורה לכל פעם שנכס נכנס למצב. ממנו הדשבורדים (מי במשא ומתן
-- וכמה ימים), "כמה ימים לקח עד שנסגר", ההתראה למנהל/ת, ופרטי ההצעה. פרטי
-- ההצעה כאן ולא על properties: שורת נכס פעיל נקראת בידי כל גולש.
-- ---------------------------------------------------------------------------
create table if not exists public.property_negotiations (
  id                 uuid primary key default gen_random_uuid(),
  property_id        uuid not null references public.properties(id) on delete cascade,
  agent_id           uuid references public.agency_members(id) on delete set null,
  agency_id          uuid references public.agencies(id) on delete cascade,
  on_site            boolean not null default false,
  started_at         timestamptz not null default now(),
  ended_at           timestamptz,
  outcome            text,
  offer_price        numeric,
  buyer_name         text,
  manager_alerted_at timestamptz,
  constraint property_negotiations_outcome_chk
    check (outcome is null or outcome in ('sold', 'rented', 'returned', 'other')),
  constraint property_negotiations_offer_chk
    check (offer_price is null or offer_price > 0)
);

comment on table public.property_negotiations is
  'יומן משא ומתן לנכס: שורה פתוחה אחת לכל היותר (ended_at is null). נכתבת רק מהטריגר על properties ומ-property_negotiation_details.';

create unique index if not exists property_negotiations_open_uniq
  on public.property_negotiations (property_id) where ended_at is null;
create index if not exists property_negotiations_agency_idx
  on public.property_negotiations (agency_id, ended_at);
create index if not exists property_negotiations_agent_idx
  on public.property_negotiations (agent_id, ended_at);

alter table public.property_negotiations enable row level security;

revoke all on table public.property_negotiations from public, anon, authenticated;
grant select on table public.property_negotiations to authenticated;
grant all on table public.property_negotiations to service_role;

drop policy if exists property_negotiations_read on public.property_negotiations;
create policy property_negotiations_read on public.property_negotiations
  for select to authenticated
  using (agent_id = (select public.current_agent_id())
         or (agency_id = (select public.current_agency_id())
             and (select public.current_member_role()) = 'manager'));

-- פותח וסוגר את השורה ביומן, ומודיע למשרדים שהנכס שותף איתם. SECURITY DEFINER:
-- אין הרשאת כתיבה ל-authenticated. כשל כאן אינו עוצר את שינוי הסטטוס.
create or replace function public.properties_negotiation_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now boolean := public.property_in_negotiation(new.status, new.unpublished_origin, new.negotiation_on_site);
  v_was boolean := tg_op = 'UPDATE'
    and public.property_in_negotiation(old.status, old.unpublished_origin, old.negotiation_on_site);
  v_on_site boolean := new.status = 'active';
  v_new_row uuid;
begin
  if v_now and not v_was then
    insert into public.property_negotiations (property_id, agent_id, agency_id, on_site)
    values (new.id, new.agent_id, new.agency_id, v_on_site)
    on conflict (property_id) where ended_at is null do nothing
    returning id into v_new_row;

    -- משרדים שהנכס שותף איתם: בפעמון בלבד, למנהלים, בלי פרטי ההצעה
    if v_new_row is not null then
      begin
        insert into public.notifications
          (agent_id, type, title, body, related_property_id, suppress_push)
        select m.id, 'system', 'נכס ששותף איתך נכנס למשא ומתן',
               left('"' || coalesce(nullif(btrim(new.title), ''), 'נכס')
                 || case when nullif(btrim(new.city), '') is not null then ', ' || btrim(new.city) else '' end
                 || '" נמצא עכשיו במשא ומתן. כדאי לעדכן לקוחות שהתעניינו בו. '
                 || 'אם הנכס יחזור לשוק, הוא יופיע שוב ב"שותפו איתי".', 500),
               new.id, true
          from public.property_shares s
          join public.agency_members m
            on m.agency_id = s.shared_with_agency_id and m.active and m.role = 'manager'
         where s.property_id = new.id
           and s.shared_with_agency_id is distinct from new.agency_id;
      exception when others then
        raise warning 'התראת משא ומתן למשרדי השת"פ נכשלה לנכס %: %', new.id, sqlerrm;
      end;
    end if;
  elsif v_now and v_was then
    update public.property_negotiations
       set on_site = v_on_site
     where property_id = new.id and ended_at is null and on_site is distinct from v_on_site;
  elsif v_was and not v_now then
    update public.property_negotiations
       set ended_at = now(),
           outcome = case new.status when 'sold' then 'sold' when 'rented' then 'rented'
                                     when 'active' then 'returned' else 'other' end
     where property_id = new.id and ended_at is null;
  end if;
  return null;
exception when others then
  raise warning 'properties_negotiation_log נכשל לנכס %: %', new.id, sqlerrm;
  return null;
end $$;

comment on function public.properties_negotiation_log() is
  'כותב את property_negotiations כשנכס נכנס למשא ומתן, מחליף מצב או יוצא ממנו, ומודיע בפעמון למנהלי המשרדים שהנכס שותף איתם.';

revoke all on function public.properties_negotiation_log() from public, anon, authenticated;

drop trigger if exists properties_negotiation_log on public.properties;
create trigger properties_negotiation_log
  after insert or update of status, unpublished_origin, negotiation_on_site on public.properties
  for each row execute function public.properties_negotiation_log();

-- פרטי ההצעה (רשות): מחיר ושם הקונה/השוכר. הסוכן/ת של הנכס או מנהל/ת המשרד שלו.
create or replace function public.property_negotiation_details(
  p_property_id uuid, p_offer_price numeric, p_buyer_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_agent_id();
  v_row public.property_negotiations%rowtype;
begin
  if v_me is null then
    raise exception 'נדרשת כניסה' using errcode = '42501';
  end if;
  select * into v_row from public.property_negotiations
   where property_id = p_property_id and ended_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_in_negotiation');
  end if;
  if v_row.agent_id is distinct from v_me
     and not (v_row.agency_id = public.current_agency_id()
              and public.current_member_role() = 'manager') then
    raise exception 'אין הרשאה לנכס הזה' using errcode = '42501';
  end if;
  update public.property_negotiations
     set offer_price = case when p_offer_price > 0 then p_offer_price else null end,
         buyer_name  = nullif(left(btrim(coalesce(p_buyer_name, '')), 120), '')
   where id = v_row.id;
  return jsonb_build_object('ok', true);
end $$;

comment on function public.property_negotiation_details(uuid, numeric, text) is
  'שומר מחיר הצעה ושם קונה/שוכר על המשא ומתן הפתוח של נכס. גלוי לסוכן/ת ולמנהל/ת המשרד בלבד.';

revoke all on function public.property_negotiation_details(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.property_negotiation_details(uuid, numeric, text) to authenticated;

-- הנתונים לשני הדשבורדים ולכרטיס הנכס. p_office: כל המשרד (מנהל/ת בלבד),
-- אחרת רק של מי שמחובר/ת. closed = 90 הימים האחרונים.
create or replace function public.property_negotiations_overview(p_office boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_agent_id();
  v_agency uuid := public.current_agency_id();
  v_office boolean := coalesce(p_office, false);
  v_stuck int;
begin
  if v_me is null then
    raise exception 'נדרשת כניסה' using errcode = '42501';
  end if;
  if v_office and (public.current_member_role() is distinct from 'manager' or v_agency is null) then
    raise exception 'התמונה של כל המשרד פתוחה למנהל/ת משרד בלבד' using errcode = '42501';
  end if;
  select coalesce(value::int, 45) into v_stuck
    from public.pricing_config where key = 'negotiation_manager_alert_days';

  return jsonb_build_object(
    'office', v_office,
    'stuck_days', coalesce(v_stuck, 45),
    'open', coalesce((
      select jsonb_agg(jsonb_build_object(
               'property_id', n.property_id,
               'property', coalesce(nullif(btrim(p.title), ''), 'נכס'),
               'city', p.city,
               'deal_type', p.deal_type,
               'asking_price', p.price,
               'agent_id', n.agent_id,
               'agent', m.display_name,
               'on_site', n.on_site,
               'started_at', n.started_at,
               'days', greatest(0, (now()::date - n.started_at::date)),
               'offer_price', n.offer_price,
               'buyer_name', n.buyer_name)
             order by n.started_at)
        from public.property_negotiations n
        join public.properties p on p.id = n.property_id
        left join public.agency_members m on m.id = n.agent_id
       where n.ended_at is null
         and case when v_office then n.agency_id = v_agency else n.agent_id = v_me end), '[]'::jsonb),
    'closed', (
      select jsonb_build_object(
               'deals', count(*) filter (where n.outcome in ('sold', 'rented')),
               'returned', count(*) filter (where n.outcome = 'returned'),
               'avg_days_to_deal', round(avg(extract(epoch from n.ended_at - n.started_at) / 86400.0)
                                         filter (where n.outcome in ('sold', 'rented'))))
        from public.property_negotiations n
       where n.ended_at >= now() - interval '90 days'
         and case when v_office then n.agency_id = v_agency else n.agent_id = v_me end));
end $$;

comment on function public.property_negotiations_overview(boolean) is
  'נכסים במשא ומתן (פתוחים, עם ימים ופרטי הצעה) וסיכום 90 יום של מה שנסגר. שלי, או כל המשרד למנהל/ת.';

revoke all on function public.property_negotiations_overview(boolean) from public, anon, authenticated;
grant execute on function public.property_negotiations_overview(boolean) to authenticated;

-- סוג התראה משלו לשאלה של 14 הימים: כך notification-push מצרף לה שלושה כפתורים.
select public.notification_types_add(array['negotiation_check']);

-- קבוצת הקצב של הסוג החדש, כמו unpublished_nudge (notif-cadence.ts, crm-settings.js)
insert into public.notif_cadence_group_map (notif_type, cadence_group) values
  ('negotiation_check', 'system_mentor')
on conflict (notif_type) do update set cadence_group = excluded.cadence_group;

-- הסבב היומי. (1) שאלה לסוכן/ת כל 14 יום, בפעמון ובוואטסאפ עם כפתורים, וקישור
-- לכרטיס הנכס. (2) פעם אחת למשא ומתן, אחרי 45 יום: התראה למנהלי המשרד.
create or replace function public.property_negotiation_followup_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days int;
  v_stuck int;
  v_n int := 0;
  r record;
begin
  select coalesce(value::int, 14) into v_days
    from public.pricing_config where key = 'negotiation_followup_days';
  v_days := greatest(coalesce(v_days, 14), 1);
  select coalesce(value::int, 45) into v_stuck
    from public.pricing_config where key = 'negotiation_manager_alert_days';
  v_stuck := greatest(coalesce(v_stuck, 45), 1);
  -- קידום השעון אינו עריכה של המודעה
  perform set_config('app.keep_updated_at', '1', true);

  for r in
    -- מהיומן ולא מסריקה של properties: השורות הפתוחות הן מעטות ומכוסות באינדקס
    select p.id, p.agent_id, p.title, p.city, p.status
      from public.property_negotiations n
      join public.properties p on p.id = n.property_id
      join public.agency_members m on m.id = p.agent_id and m.active
     where n.ended_at is null
       and public.property_in_negotiation(p.status, p.unpublished_origin, p.negotiation_on_site)
       and coalesce(p.negotiation_checked_at, p.unpublished_at, now())
           < now() - make_interval(days => v_days)
     order by coalesce(p.negotiation_checked_at, p.unpublished_at)
     limit 200
  loop
    insert into public.notifications
      (agent_id, type, title, body, related_property_id, suppress_push)
    values (
      r.agent_id,
      'negotiation_check',
      'הנכס עדיין במשא ומתן?',
      left('"' || coalesce(nullif(btrim(r.title), ''), 'נכס')
        || case when nullif(btrim(r.city), '') is not null then ', ' || btrim(r.city) else '' end
        || case when r.status = 'active'
                then '" מסומן במשא ומתן ומוצג באתר עם התווית. '
                else '" מסומן במשא ומתן ואינו מופיע באתר. ' end
        || 'אם העסקה נסגרה אפשר לסמן נמכר או הושכר, ואם לא יצאה לפועל אפשר להחזיר את הנכס לפרסום רגיל. '
        || 'אם הוא עדיין במשא ומתן, אין צורך לעשות דבר.', 500),
      r.id,
      false);
    update public.properties set negotiation_checked_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;

  for r in
    select n.id, n.property_id, n.agent_id, n.agency_id, n.started_at,
           p.title, p.city, m.display_name
      from public.property_negotiations n
      join public.properties p on p.id = n.property_id
      left join public.agency_members m on m.id = n.agent_id
     where n.ended_at is null
       and n.manager_alerted_at is null
       and n.agency_id is not null
       and n.started_at < now() - make_interval(days => v_stuck)
     order by n.started_at
     limit 200
  loop
    insert into public.notifications
      (agent_id, type, title, body, related_property_id, suppress_push)
    select mg.id, 'system', 'משא ומתן שנמשך ' || v_stuck || ' יום ויותר',
           left('"' || coalesce(nullif(btrim(r.title), ''), 'נכס')
             || case when nullif(btrim(r.city), '') is not null then ', ' || btrim(r.city) else '' end
             || '"' || case when nullif(btrim(r.display_name), '') is not null
                            then ' של ' || btrim(r.display_name) else '' end
             || ' נמצא במשא ומתן ' || (now()::date - r.started_at::date) || ' ימים. '
             || 'כדאי לבדוק עם הסוכן/ת מה מעכב, ואם העסקה לא מתקדמת להחזיר את הנכס לפרסום.', 500),
           r.property_id, false
      from public.agency_members mg
     where mg.agency_id = r.agency_id and mg.active and mg.role = 'manager'
       and mg.id is distinct from r.agent_id;
    update public.property_negotiations set manager_alerted_at = now() where id = r.id;
  end loop;
  return v_n;
end $$;

comment on function public.property_negotiation_followup_run() is
  'פעם ב-negotiation_followup_days (14) שואל את הסוכן/ת אם נכס במשא ומתן עדיין שם, ופעם אחת אחרי negotiation_manager_alert_days (45) מודיע למנהלי המשרד. רץ מ-pg_cron.';

revoke all on function public.property_negotiation_followup_run() from public, anon, authenticated;
grant execute on function public.property_negotiation_followup_run() to service_role;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - יש לתזמן את property_negotiation_followup_run בדרך אחרת';
    return;
  end if;
  perform cron.unschedule('property-negotiation-followup')
    where exists (select 1 from cron.job where jobname = 'property-negotiation-followup');
  -- 07:40 UTC, א'-ה': בוקר בישראל, לא בסוף השבוע
  perform cron.schedule('property-negotiation-followup', '40 7 * * 0-4',
    'select public.property_negotiation_followup_run()');
end $$;

-- הדירה שבגללה זה נכתב (משה שרת 51, עפולה): הסוכן ביקש "משא ומתן", והיא הועברה
-- לארכיון. חוזרת למה שביקש, רק אם היא עדיין בארכיון (אולי כבר סומנה נמכרה).
-- לא עריכה של המודעה, ולכן השעון "לא עודכן מזמן" נשאר.
set local app.keep_updated_at = '1';
update public.properties
   set status = 'unpublished', unpublished_origin = 'negotiation'
 where id = 'ecc7d7a1-9782-4499-94d4-a2097d191d5a'
   and status = 'archived';

select public.crm_update_propose(
  'property-negotiation-status',
  'נכס במשא ומתן: סימון, מעקב ותמונה בדשבורד',
  E'נכס שנמצא לפני חתימה אפשר לסמן "במשא ומתן", בלי לסמן אותו כנמכר.\n\n• בכרטיס הנכס: סטטוס, ואז "במשא ומתן" (המודעה יורדת מהאתר) או "במשא ומתן, נשאר באתר" (המודעה נשארת עם תווית)\n• בוואטסאפ: לכתוב לגבריאלה "תעבירי את הנכס למשא ומתן", או "אילו נכסים במשא ומתן"\n• אפשר לרשום את מחיר ההצעה ואת שם הקונה. רק את/ה ומנהל/ת המשרד רואים אותם\n• כל 14 יום תגיע שאלה עם שלושה כפתורים: עדיין במשא ומתן, להחזיר לפרסום, העסקה נסגרה\n• בדשבורד האישי ובדאשבורד המשרד: כרטיס "נכסים במשא ומתן" עם מספר הימים, ולמנהל/ת כל הצוות לפי סוכן/ת\n• ב"הנכסים שלי" אפשר לסנן לפי "במשא ומתן", ולהפריד בין פרטי למסחרי\n• משא ומתן שנמשך 45 יום ויותר מגיע גם למנהל/ת המשרד\n• גבריאלה יודעת עכשיו גם "להוריד מפרסום" בלי להעביר לארכיון',
  'all',
  'accProperties');
