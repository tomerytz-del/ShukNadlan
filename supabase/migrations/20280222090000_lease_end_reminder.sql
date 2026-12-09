-- תזכורת סיום שכירות (סעיף ב3 ברשימת הפערים מול מתחרים, 9.12.2026).
--
-- בעל/ת דירה ששכירותה נגמרת הוא/היא הליד הטוב ביותר של יועץ/ת, ואין שדה שאומר מתי.
-- `properties.lease_ends_on` נכתבת בסימון "הושכר" (ובעריכת הנכס), והסריקה השעתית של היומן
-- (`agent_agenda_generate_auto`) פותחת משימה אוטומטית 60 יום לפני הסיום.
--
-- סוג חדש `lease_end` נכבה כמו כל סוג ב-agent_agenda_preferences. ה-check של `auto_kind`
-- הוא הרשימה המלאה מ-20270319090000 ועוד אחד. הפונקציה היא העתק מלא של הגרסה היחידה
-- שהוגדרה (20270125090000) עם לולאה אחת נוספת.
alter table public.properties add column if not exists lease_ends_on date;
comment on column public.properties.lease_ends_on is
  'מתי נגמר חוזה השכירות של נכס שהושכר. ריק = לא דווח. הסריקה השעתית של היומן פותחת משימה lease_end 60 יום לפני. docs/agent-agenda.md';

-- נכס שיוצא מ"הושכר" (חזר לשוק, נמכר, ירד מפרסום) מאבד את התאריך. הטבלה קריאה למבקרים באתר, ותאריך
-- של חוזה שנגמר אינו צריך להישאר שם. הניקוי במסד ולא ב-CRM, כי הסטטוס משתנה גם מהבוט ומהייבוא.
create or replace function public.properties_clear_lease_end()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.lease_ends_on := null;
  return new;
end;
$$;
revoke all on function public.properties_clear_lease_end() from public, anon, authenticated;

drop trigger if exists properties_clear_lease_end on public.properties;
create trigger properties_clear_lease_end
  before update of status on public.properties
  for each row when (old.status = 'rented' and new.status is distinct from 'rented')
  execute function public.properties_clear_lease_end();

alter table public.agent_agenda_items drop constraint if exists agent_agenda_items_auto_kind_check;
alter table public.agent_agenda_items add constraint agent_agenda_items_auto_kind_check
  check (auto_kind is null or auto_kind in
    ('lead_followup','agreement_followup','exclusivity_end','listing_expiry','showing_feedback','lease_end'));

create or replace function public.agent_agenda_generate_auto()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r   record;
  v_n int := 0;
begin
  for r in
    select a.id, a.agent_id, a.title, a.exclusive_until,
           a.client_ids[1] as client_id, a.property_ids[1] as property_id,
           nullif(btrim(coalesce(a.snapshot->>'property_line', '')), '') as property_line
      from public.agreements a
     where a.status = 'signed'
       and a.exclusive_until between current_date and current_date + 14
       and public.agent_agenda_enabled(a.agent_id)
  loop
    if public.agent_agenda_add_auto(
         r.agent_id, 'exclusivity_end',
         'excl:' || r.id::text || ':' || r.exclusive_until::text,
         'task',
         'בלעדיות מסתיימת ב-' || to_char(r.exclusive_until, 'DD/MM') || ': ' || coalesce(r.title, 'הסכם'),
         coalesce(r.property_line, 'לחדש את ההתקשרות או לסכם עם הלקוח/ה'),
         public.agent_agenda_business_time(greatest(now(),
           ((r.exclusive_until - 7)::timestamp + interval '10 hours') at time zone 'Asia/Jerusalem')),
         'high', r.client_id, r.property_id, null) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  for r in
    select p.id, p.agent_id, p.title, p.listing_expires_at
      from public.properties p
     where p.status = 'active'
       and p.listing_expires_at between current_date and current_date + 14
       and public.agent_agenda_enabled(p.agent_id)
  loop
    if public.agent_agenda_add_auto(
         r.agent_id, 'listing_expiry',
         'listing:' || r.id::text || ':' || r.listing_expires_at::text,
         'task',
         'תוקף המודעה נגמר ב-' || to_char(r.listing_expires_at, 'DD/MM') || ': ' || coalesce(r.title, 'נכס'),
         'מודעה שפג תוקפה יורדת מהמדפים. לחדש את ההתקשרות עם הבעלים ולעדכן את התאריך.',
         public.agent_agenda_business_time(greatest(now(),
           ((r.listing_expires_at - 7)::timestamp + interval '10 hours') at time zone 'Asia/Jerusalem')),
         'high', null, r.id, null) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  -- שכירות שמסתיימת: בעל/ת הדירה צריך/ה דייר/ת חדש/ה (או מוכר/ת), וזה הרגע הטוב ביותר לפנות.
  -- 60 יום לפני הסיום, כדי שיהיה זמן למצוא דייר/ת. המפתח כולל את התאריך: חוזה שהוארך
  -- מקבל משימה חדשה, ואותו תאריך לא מייצר שתיים.
  for r in
    select p.id, p.agent_id, p.title, p.lease_ends_on
      from public.properties p
     where p.status = 'rented'
       and p.lease_ends_on between current_date and current_date + 60
       and public.agent_agenda_enabled(p.agent_id)
  loop
    if public.agent_agenda_add_auto(
         r.agent_id, 'lease_end',
         'lease:' || r.id::text || ':' || r.lease_ends_on::text,
         'task',
         'שכירות מסתיימת ב-' || to_char(r.lease_ends_on, 'DD/MM') || ': ' || coalesce(r.title, 'נכס'),
         'הדייר/ת מסיים/ת. לפנות לבעלים: להציע שכירות חדשה, למצוא דייר/ת, או לבדוק אם הוא/היא שוקל/ת למכור.',
         public.agent_agenda_business_time(greatest(now(),
           ((r.lease_ends_on - 60)::timestamp + interval '10 hours') at time zone 'Asia/Jerusalem')),
         'high', null, r.id, null) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  return v_n;
end;
$$;

comment on function public.agent_agenda_generate_auto() is
  'יוצרת משימות אוטומטיות על בלעדיות ותוקף מודעה שנגמרים בתוך 14 יום, ושכירות שנגמרת בתוך 60 יום. אידמפוטנטית: המפתח כולל את התאריך.';

revoke all on function public.agent_agenda_generate_auto() from public, anon, authenticated;
grant execute on function public.agent_agenda_generate_auto() to service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'lease-end-reminder',
  'תזכורת כשחוזה שכירות מסתיים',
  E'בסימון "הושכר" נשאלת עכשיו שאלה נוספת: עד מתי החוזה. אפשר גם לעדכן בכרטיס הנכס.\n\n• 60 יום לפני הסיום נפתחת ביומן משימה לפנות לבעלים: שכירות חדשה, דייר/ת חדש/ה, או מכירה\n• אפשר לכבות את סוג המשימה בהגדרות היומן\n• בלי תאריך אין משימה',
  'all',
  'accProperties');
