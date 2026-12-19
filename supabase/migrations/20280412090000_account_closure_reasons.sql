-- סיבות המחיקה כקודים קבועים, ורשימה שמתעדכנת מה-CRM באישור של מנהל/ת הפלטפורמה.
--
-- מה היה: רשימת הסיבות ישבה קשיחה ב-crm.html, וה-value של כל תיבה היה הנוסח העברי. היומן
-- (account_closure_events, 20280408090000) שמר את הנוסח בטקסט חופשי ("סיבות: א; ב | פירוט: ..."),
-- והפאנל "למה מוחקים" ספר לפי הנוסח. שינוי של מילה בתיבה פיצל אותה סיבה לשתי שורות בספירה.
--
-- מה נכנס:
--   1. account_closure_reasons - קוד קבוע (באנגלית, לא משתנה לעולם), נוסח, סדר וסטטוס.
--      draft  - הוצע (מהפאנל או ממיגרציה) ועוד לא אושר. לא מוצג ליועצים.
--      active - מוצג בטופס המחיקה.
--      retired - הוצא מהטופס. נשאר בטבלה, כדי שבקשות ישנות ימשיכו להיספר תחת שמו.
--      שינוי נוסח של סיבה פעילה נשמר ב-draft_label ומוצג ליועצים רק אחרי אישור.
--   2. account_closure_events.reason_codes - הקודים שסומנו. נכתבים דרך account_closure_set_codes
--      מ-close-account (service_role), שמסננת לקודים פעילים בלבד.
--   3. ארבע פונקציות למנהלי פלטפורמה: הצעה (closure_reason_propose), אישור (closure_reason_approve),
--      דחיית טיוטה (closure_reason_discard) והוצאה מהטופס (closure_reason_retire).
--      "באישור שלי" (תומר, 19.12.2026): שום סיבה חדשה ושום נוסח חדש אינם מגיעים ליועצים בלי לחיצה
--      על "אישור" - גם כשהם מגיעים ממיגרציה. מיגרציה שמוסיפה סיבה קוראת ל-closure_reason_propose
--      עם p_system = true, והסיבה נכנסת כטיוטה.
--   4. backfill: בקשות שכבר ביומן מקבלות קודים לפי הנוסח של ששת הסיבות המקוריות.

create table if not exists public.account_closure_reasons (
  code         text primary key check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  label        text check (label is null or char_length(btrim(label)) between 2 and 80),
  draft_label  text check (draft_label is null or char_length(btrim(draft_label)) between 2 and 80),
  sort         integer not null default 100,
  status       text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  created_at   timestamptz not null default now(),
  approved_at  timestamptz,
  check (status = 'draft' or label is not null)
);

alter table public.account_closure_reasons enable row level security;

revoke all on table public.account_closure_reasons from anon;
revoke all on table public.account_closure_reasons from authenticated;
grant select on table public.account_closure_reasons to authenticated, service_role;

-- יועצים רואים את הפעילות (הטופס), מנהלי פלטפורמה את הכול (הפאנל). כתיבה רק דרך הפונקציות.
drop policy if exists account_closure_reasons_read on public.account_closure_reasons;
create policy account_closure_reasons_read on public.account_closure_reasons
  for select to authenticated using (status = 'active' or public.current_is_platform_admin());

comment on table public.account_closure_reasons is
  'סיבות המחיקה בטופס מחיקת החשבון: קוד קבוע, נוסח, סטטוס. חדש ושינוי נוסח נכנסים כטיוטה ומגיעים ליועצים רק אחרי אישור של מנהל/ת פלטפורמה. docs/account-closure.md';

-- ששת הסיבות שהיו בטופס, פעילות מהיום הראשון (הן כבר אושרו ב-#1672). on conflict: הרצה שנייה לא נוגעת.
insert into public.account_closure_reasons (code, label, sort, status, approved_at) values
  ('not_helpful',     'המערכת לא עוזרת לי או לא מביאה פניות', 10, 'active', now()),
  ('other_system',    'אני עובר/ת למערכת או לאפליקציה אחרת',  20, 'active', now()),
  ('too_expensive',   'יקר לי',                                30, 'active', now()),
  ('too_complex',     'מסובך או לא נוח לשימוש',                40, 'active', now()),
  ('leaving_field',   'אני מפסיק/ה לעבוד בתחום הנדל״ן',        50, 'active', now()),
  ('duplicate_test',  'חשבון כפול או חשבון בדיקה',             60, 'active', now())
on conflict (code) do nothing;

alter table public.account_closure_events add column if not exists reason_codes text[];

-- בקשות שכבר ביומן: הנוסח הקצר שהטופס שמר עד היום (ה-value של התיבות) -> קוד
update public.account_closure_events e
   set reason_codes = m.codes
  from (
    select ev.id, array_agg(distinct x.code order by x.code) as codes
      from public.account_closure_events ev
      cross join lateral unnest(string_to_array(
        split_part(regexp_replace(ev.reason, '^סיבות: ', ''), ' | פירוט: ', 1), '; ')) as part(txt)
      -- הערכים הקצרים של הטופס הישן, וגם הנוסח המלא: בקשה שנשלחה בין עליית האתר למיגרציה
      -- נושאת את הנוסח, והקודים שלה לא נשמרו כי account_closure_set_codes עוד לא הייתה
      join (values ('המערכת לא עוזרת לי', 'not_helpful'), ('עובר/ת למערכת אחרת', 'other_system'),
                   ('יקר', 'too_expensive'), ('מסובך לשימוש', 'too_complex'),
                   ('מפסיק/ה לעבוד בתחום', 'leaving_field'), ('חשבון כפול או בדיקה', 'duplicate_test')
            union all
            select label, code from public.account_closure_reasons where label is not null)
           as x(txt, code) on x.txt = btrim(part.txt)
     where ev.reason like 'סיבות: %' and ev.reason_codes is null
     group by ev.id
  ) m
 where e.id = m.id and e.reason_codes is null;

-- ‏close-account קורא אחרי שהבקשה נרשמה. הקודים מסוננים לפעילים בלבד; כשל כאן אינו עוצר מחיקה
-- (הקריאה בפונקציה אינה חוסמת), ולכן היא בלי exception משלה.
create or replace function public.account_closure_set_codes(p_kind text, p_subject uuid, p_codes text[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with ok as (
    select array_agg(r.code order by r.sort, r.code) as codes
      from public.account_closure_reasons r
     where r.status = 'active' and r.code = any(coalesce(p_codes, '{}'))
  ), upd as (
    update public.account_closure_events e
       set reason_codes = (select codes from ok)
     where e.id = (select id from public.account_closure_events
                    where account_kind = p_kind and subject_id = p_subject and cancelled_at is null
                    order by requested_at desc limit 1)
       and (select codes from ok) is not null
    returning 1
  )
  select count(*)::integer from upd;
$$;

revoke all on function public.account_closure_set_codes(text, uuid, text[]) from public, anon, authenticated;
grant execute on function public.account_closure_set_codes(text, uuid, text[]) to service_role;

-- ‏הצעה: סיבה חדשה (p_code ריק - קוד נוצר מהשעה) או נוסח חדש לסיבה קיימת. תמיד טיוטה.
-- p_system: מיגרציה שמציעה סיבה (רצה כבעלים, בלי משתמש/ת מחובר/ת).
create or replace function public.closure_reason_propose(
  p_label text, p_code text default null, p_sort integer default null, p_system boolean default false
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_code  text := lower(btrim(coalesce(p_code, '')));
begin
  if not (public.current_is_platform_admin()
          or (p_system and current_setting('role', true) not in ('authenticated', 'anon'))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if char_length(v_label) not between 2 and 80 then
    raise exception 'label_length' using errcode = '22023';
  end if;
  if v_code = '' then
    v_code := 'r' || to_char(clock_timestamp() at time zone 'Asia/Jerusalem', 'YYMMDDHH24MISSMS');
  end if;

  insert into public.account_closure_reasons (code, label, draft_label, sort, status)
  values (v_code, null, v_label,
          coalesce(p_sort, (select coalesce(max(sort), 0) + 10 from public.account_closure_reasons)), 'draft')
  on conflict (code) do update
     set draft_label = excluded.draft_label,
         sort = coalesce(p_sort, public.account_closure_reasons.sort);
  return v_code;
end;
$$;

revoke all on function public.closure_reason_propose(text, text, integer, boolean) from public, anon;
grant execute on function public.closure_reason_propose(text, text, integer, boolean) to authenticated;

-- ‏אישור: הנוסח בטיוטה עולה לטופס. גם מחזיר לטופס סיבה שהוצאה.
create or replace function public.closure_reason_approve(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.account_closure_reasons
     set label = coalesce(draft_label, label),
         draft_label = null,
         status = 'active',
         approved_at = now()
   where code = p_code and coalesce(draft_label, label) is not null;
  if not found then
    raise exception 'reason_not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.closure_reason_approve(text) from public, anon;
grant execute on function public.closure_reason_approve(text) to authenticated;

-- ‏דחיית טיוטה: סיבה חדשה שלא אושרה נמחקת; נוסח מוצע לסיבה קיימת מתבטל.
create or replace function public.closure_reason_discard(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.account_closure_reasons where code = p_code and label is null;
  update public.account_closure_reasons set draft_label = null where code = p_code;
end;
$$;

revoke all on function public.closure_reason_discard(text) from public, anon;
grant execute on function public.closure_reason_discard(text) to authenticated;

-- ‏הוצאה מהטופס. הסיבה נשארת, כדי שבקשות שסימנו אותה ימשיכו להיספר תחת שמה.
create or replace function public.closure_reason_retire(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.account_closure_reasons set status = 'retired', draft_label = null
   where code = p_code and label is not null;
  if not found then
    raise exception 'reason_not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.closure_reason_retire(text) from public, anon;
grant execute on function public.closure_reason_retire(text) to authenticated;
