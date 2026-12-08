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
  E'נכס שנמצא לפני חתימה אפשר לסמן "במשא ומתן". המודעה יורדת מהאתר, הנכס נשאר ברשימה שלך, והוא לא נספר כנמכר.\n\n• בכרטיס הנכס: סטטוס, ואז "במשא ומתן"\n• בוואטסאפ: לכתוב לגבריאלה "תעבירי את הנכס למשא ומתן"\n• גבריאלה יודעת עכשיו גם "להוריד מפרסום" בלי להעביר לארכיון\n• נסגרה העסקה? מסמנים נמכר. לא נסגרה? מחזירים לפרסום בלחיצה',
  'all',
  'accProperties');
