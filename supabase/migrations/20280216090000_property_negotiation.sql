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
  v_negotiation := new.status = 'unpublished'
                   and new.unpublished_origin = 'negotiation'
                   and old.unpublished_origin is distinct from 'negotiation';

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
-- מעקב: כל 14 יום שואלים אם הנכס עדיין במשא ומתן (בקשת תומר, 9.12.2026).
-- negotiation_checked_at הוא השעון: נקבע בכניסה למצב, ומתקדם בכל שאלה.
-- ---------------------------------------------------------------------------
alter table public.properties
  add column if not exists negotiation_checked_at timestamptz;

comment on column public.properties.negotiation_checked_at is
  'נכס במשא ומתן: מתי נכנס למצב, או מתי נשאל/ה הסוכן/ת בפעם האחרונה אם הוא עדיין שם. null כשאינו במשא ומתן.';

insert into public.pricing_config (key, value, description) values
  ('negotiation_followup_days', 14,
   'כל כמה ימים שואלים סוכן/ת אם נכס שסומן "במשא ומתן" עדיין שם, או שאפשר להחזיר אותו לפרסום.')
on conflict (key) do nothing;

-- השם ממוין אחרי properties_stamp_unpublished_at: טריגרי BEFORE רצים לפי שם,
-- וזה צריך לראות את המקור אחרי שהוא הוכרע שם.
create or replace function public.properties_negotiation_clock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_now boolean := new.status = 'unpublished' and new.unpublished_origin = 'negotiation';
  v_was boolean := tg_op = 'UPDATE'
                   and old.status = 'unpublished' and old.unpublished_origin = 'negotiation';
begin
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
  before insert or update of status, unpublished_origin on public.properties
  for each row execute function public.properties_negotiation_clock();

-- הסבב היומי. התראה אחת לנכס (פעמון ווואטסאפ), עם קישור לכרטיס הנכס עצמו, ושם
-- תפריט הסטטוס. סוג 'system' הקיים, כדי לא לפתוח סוג התראה חדש.
create or replace function public.property_negotiation_followup_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days int;
  v_n int := 0;
  r record;
begin
  select coalesce(value::int, 14) into v_days
    from public.pricing_config where key = 'negotiation_followup_days';
  v_days := greatest(coalesce(v_days, 14), 1);
  -- קידום השעון אינו עריכה של המודעה
  perform set_config('app.keep_updated_at', '1', true);

  for r in
    select p.id, p.agent_id, p.title, p.city
      from public.properties p
      join public.agency_members m on m.id = p.agent_id and m.active
     where p.status = 'unpublished'
       and p.unpublished_origin = 'negotiation'
       and coalesce(p.negotiation_checked_at, p.unpublished_at, now())
           < now() - make_interval(days => v_days)
     order by coalesce(p.negotiation_checked_at, p.unpublished_at)
     limit 200
  loop
    insert into public.notifications
      (agent_id, type, title, body, related_property_id, suppress_push)
    values (
      r.agent_id,
      'system',
      'הנכס עדיין במשא ומתן?',
      left('"' || coalesce(nullif(btrim(r.title), ''), 'נכס')
        || case when nullif(btrim(r.city), '') is not null then ', ' || btrim(r.city) else '' end
        || '" מסומן במשא ומתן ואינו מופיע באתר. אם העסקה נסגרה אפשר לסמן נמכר או הושכר, '
        || 'ואם לא יצאה לפועל אפשר להחזיר את הנכס לפרסום. אם הוא עדיין במשא ומתן, אין צורך לעשות דבר.', 500),
      r.id,
      false);
    update public.properties set negotiation_checked_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

comment on function public.property_negotiation_followup_run() is
  'פעם ב-negotiation_followup_days (14) שואל את הסוכן/ת בהתראה אם נכס במשא ומתן עדיין שם. רץ מ-pg_cron.';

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
  'נכס במשא ומתן: יורד מהאתר בלי לסמן נמכר',
  E'נכס שנמצא לפני חתימה אפשר לסמן "במשא ומתן". המודעה יורדת מהאתר, הנכס נשאר ברשימה שלך, והוא לא נספר כנמכר.\n\n• בכרטיס הנכס: סטטוס, ואז "במשא ומתן"\n• בוואטסאפ: לכתוב לגבריאלה "תעבירי את הנכס למשא ומתן"\n• גבריאלה יודעת עכשיו גם "להוריד מפרסום" בלי להעביר לארכיון\n• כל 14 יום תגיע תזכורת לבדוק אם הנכס עדיין במשא ומתן\n• נסגרה העסקה? מסמנים נמכר. לא נסגרה? מחזירים לפרסום בלחיצה',
  'all',
  'accProperties');
