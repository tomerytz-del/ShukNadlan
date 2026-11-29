-- ===========================================================================
-- יומן השיחות של צוות ההטמעה: כל שיחה, לא רק שיחה שיש לה הקלטה
--
-- עד כאן שורה ב-csm_calls נולדה רק כשהגיעה הקלטה, ולכן שיחה שלא נענתה (נכנסת
-- או יוצאת) לא הופיעה בשום מקום חוץ מהתראה. מעכשיו twilio-voice רושמת גם אותה.
--
-- מה בקובץ:
--   1. ‏csm_calls: direction (נכנסת / יוצאת), call_status (נענתה / לא נענתה / תפוס /
--      תא קולי / נכשלה), והמצב 'logged' - שיחה בלי הקלטה, שאין מה לתמלל בה.
--      ‏csm_calls_notify מגיבה רק ל-done/failed, ולכן 'logged' אינה כותבת התראה.
--      ‏returned_at / returned_by: סימון "חזרתי אליו/ה" על שיחה נכנסת שלא נענתה.
--   2. מילוי לאחור של הכיוון והסטטוס לשיחות הטלפון הקיימות (עד כאן הכיוון נגזר
--      מהכותרת "שיחה יוצאת ל-").
--   3. ‏csm_call_notes: הערות על שיחה. נכתבת רק ב-csm_call_note_add.
--
-- ההרשאה לכל אלה היא current_is_csm() - הצוות ומנהל/ת הפלטפורמה, שרואה את
-- אותו יומן בפיקוח ב-CRM. המיגרציה אידמפוטנטית. docs/csm-adoption.md
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. כיוון, סטטוס השיחה, והמצב 'logged'
-- ---------------------------------------------------------------------------
alter table public.csm_calls add column if not exists direction text;
alter table public.csm_calls add column if not exists call_status text;
-- "חזרתי אליו/ה": שיחה נכנסת שלא נענתה ממתינה לחזרה עד שמסמנים. נכתב ישירות מהאזור (RLS של הצוות)
alter table public.csm_calls add column if not exists returned_at timestamptz;
alter table public.csm_calls add column if not exists returned_by uuid references auth.users(id) on delete set null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'csm_calls_direction_check') then
    alter table public.csm_calls add constraint csm_calls_direction_check
      check (direction is null or direction in ('inbound', 'outbound'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'csm_calls_call_status_check') then
    alter table public.csm_calls add constraint csm_calls_call_status_check
      check (call_status is null or call_status in ('answered', 'no_answer', 'busy', 'voicemail', 'failed', 'ringing', 'abandoned'));
  end if;
  if exists (select 1 from pg_constraint where conname = 'csm_calls_status_check'
              and pg_get_constraintdef(oid) not like '%logged%') then
    alter table public.csm_calls drop constraint csm_calls_status_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'csm_calls_status_check') then
    alter table public.csm_calls add constraint csm_calls_status_check
      check (status in ('pending', 'processing', 'done', 'failed', 'logged'));
  end if;
end $$;

comment on column public.csm_calls.direction is
  'שיחת טלפון: inbound / outbound. null = הקלטה שהועלתה או הגיעה מוואטסאפ';
comment on column public.csm_calls.call_status is
  'מה קרה בשיחת הטלפון: answered / no_answer / busy / voicemail / failed; בנכנסת גם abandoned (נפתחה וטרם הגיעה ל-<Dial> - מי שנשאר/ה כך ניתק/ה בזמן ההודעה) ו-ringing (מצלצלת). null = לא שיחת טלפון';

-- ---------------------------------------------------------------------------
-- 2. מילוי לאחור: שיחות הטלפון שכבר נרשמו (לכולן יש הקלטה, כלומר נענו או תא קולי)
-- ---------------------------------------------------------------------------
update public.csm_calls
   set direction = case when title like 'שיחה יוצאת%' then 'outbound' else 'inbound' end
 where source = 'phone' and direction is null;

update public.csm_calls
   set call_status = case when voicemail then 'voicemail' else 'answered' end
 where source = 'phone' and call_status is null;

-- ---------------------------------------------------------------------------
-- 3. הערות על שיחה
-- ---------------------------------------------------------------------------
create table if not exists public.csm_call_notes (
  id          uuid primary key default gen_random_uuid(),
  call_id     uuid not null references public.csm_calls(id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  author_name text,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists csm_call_notes_call_idx
  on public.csm_call_notes (call_id, created_at desc);

comment on table public.csm_call_notes is
  'הערות של צוות ההטמעה (ומנהל/ת הפלטפורמה) על שיחה ביומן השיחות. נכתבת רק ב-csm_call_note_add. docs/csm-adoption.md';

alter table public.csm_call_notes enable row level security;
revoke all on table public.csm_call_notes from anon;
revoke all on table public.csm_call_notes from authenticated;
grant select, delete on table public.csm_call_notes to authenticated;
grant all on table public.csm_call_notes to service_role;

drop policy if exists "csm team reads call notes" on public.csm_call_notes;
create policy "csm team reads call notes" on public.csm_call_notes for select to authenticated
  using (public.current_is_csm());
drop policy if exists "csm team deletes call notes" on public.csm_call_notes;
create policy "csm team deletes call notes" on public.csm_call_notes for delete to authenticated
  using (public.current_is_csm());

create or replace function public.csm_call_note_add(p_call_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body   text := btrim(coalesce(p_body, ''));
  v_author text;
  v_id     uuid;
begin
  if not public.current_is_csm() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    return jsonb_build_object('error', 'invalid_note');
  end if;
  if not exists (select 1 from public.csm_calls c where c.id = p_call_id) then
    return jsonb_build_object('error', 'call_not_found');
  end if;
  select coalesce(nullif(s.display_name, ''), s.email) into v_author
    from public.csm_staff s where s.user_id = auth.uid();
  insert into public.csm_call_notes (call_id, body, author_name, created_by)
  values (p_call_id, v_body, coalesce(v_author, 'הנהלת הפלטפורמה'), auth.uid())
  returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

revoke all on function public.csm_call_note_add(uuid, text) from public, anon, authenticated;
grant execute on function public.csm_call_note_add(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. ההתראה על הקלטה שנכשלה מפנה ללשונית בשמה החדש ("שיחות", לא "הקלטות").
--    זהה ל-20270817100000_csm_phone_line.sql חוץ מהנוסח. 'logged' לא מגיעה לכאן:
--    התנאי הוא done/failed, ושורת logged נכתבת ב-insert והטריגר על update.
-- ---------------------------------------------------------------------------
create or replace function public.csm_calls_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source in ('upload', 'phone') and new.staff_id is not null
     and new.status in ('done','failed') and new.status is distinct from old.status then
    perform public._csm_notify(
      new.staff_id, 'call_ready',
      case when new.status = 'done' then
             case when new.source = 'phone' then 'סיכום: ' else 'ההקלטה מוכנה: ' end
           else 'ההקלטה נכשלה: ' end || coalesce(new.title, 'שיחה'),
      case when new.status = 'done' then left(coalesce(new.analysis->>'summary', ''), 600)
           else coalesce(new.error, '') || ' אפשר לנסות שוב בלשונית "שיחות".' end,
      new.agent_id, new.id, null, 'call:' || new.id || ':' || new.status);
  end if;
  return null;
end;
$$;

revoke all on function public.csm_calls_notify() from public, anon, authenticated;
