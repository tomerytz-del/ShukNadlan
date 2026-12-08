-- ============================================================================
-- "מה חדש" ב-CRM: יומן העדכונים של המערכת לסוכנים ולמנהלי המשרדים
--
-- בקשה של תומר (5.12.2026; docs/whats-new.md, הסקיל whats-new).
--
-- שלושה כללים, וכולם נאכפים כאן ולא בדפדפן:
--
-- 1. **שום עדכון אינו עולה לסוכנים בלי אישור של מנהל/ת הפלטפורמה.** PR מציע
--    עדכון כטיוטה (crm_update_propose, מתוך מיגרציה בלבד), והטיוטה מוצגת רק
--    למנהל/ת הפלטפורמה. רק crm_update_save(..., p_publish => true) - שבודקת
--    current_is_platform_admin() - מעבירה אותה ל-published. אין דרך אחרת:
--    crm_update_propose אינה מקבלת סטטוס, והטבלה סגורה לכתיבה מהדפדפן.
-- 2. **קהל:** 'all' לכל הסוכנים, 'managers' למנהלי משרד בלבד (role = 'manager').
--    הסינון ב-crm_updates_feed, ולכן עדכון למנהלים אינו יורד לדפדפן של סוכן/ת.
-- 3. **"חדש" נספר מרגע ההצטרפות:** מי שלא פתח/ה את החלון מעולם רואה כחדש רק
--    מה שפורסם אחרי שהחשבון נפתח - אחרת סוכן/ת חדש/ה היה/תה מקבל/ת בכניסה
--    הראשונה את כל ההיסטוריה, מעל מדריך ההתחלה.
--
-- זה אינו admin_broadcast (20270722090000): שם הודעה נשלחת מיד לפעמון
-- ולוואטסאפ של כולם. כאן אין התראה ואין וואטסאפ - רק רשימה שנפתחת בכניסה.
-- ============================================================================

create table if not exists public.crm_updates (
  id            uuid primary key default gen_random_uuid(),
  -- מפתח יציב לעדכון שהוצע ממיגרציה: הרצה חוזרת אינה יוצרת טיוטה שנייה ואינה
  -- דורסת נוסח שכבר נערך או נדחה. null לעדכון שנכתב ב-CRM.
  slug          text unique,
  title         text not null check (char_length(title) between 2 and 80),
  body          text not null check (char_length(body) between 2 and 1500),
  audience      text not null default 'all' check (audience in ('all', 'managers')),
  -- יעד בתוך ה-CRM (מה שבא אחרי ?goto=): קטגוריה (accLeads) או פעולה (cma)
  goto          text check (goto is null or goto ~ '^[A-Za-z][A-Za-z0-9]{1,40}$'),
  status        text not null default 'draft' check (status in ('draft', 'published', 'rejected')),
  published_at  timestamptz,
  approved_by   uuid,
  created_at    timestamptz not null default now()
);

comment on table public.crm_updates is
  '"מה חדש" ב-CRM. עדכון נולד draft (crm_update_propose ממיגרציה, או מנהל/ת הפלטפורמה ב-CRM) ועולה לסוכנים רק ב-crm_update_save עם p_publish. docs/whats-new.md.';

create index if not exists crm_updates_published_idx
  on public.crm_updates (published_at desc) where status = 'published';

-- מצב לכל משתמש/ת: מתי נפתח החלון לאחרונה, והאם להציג אותו בכל כניסה
create table if not exists public.crm_updates_state (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  seen_at        timestamptz,
  show_on_login  boolean not null default false,
  updated_at     timestamptz not null default now()
);

comment on table public.crm_updates_state is
  'מצב "מה חדש" למשתמש/ת: seen_at (הפתיחה האחרונה) ו-show_on_login (המתג "הצג תמיד בכניסה למערכת"). נכתב רק דרך crm_updates_mark.';

alter table public.crm_updates enable row level security;
alter table public.crm_updates_state enable row level security;

-- אין policy ואין גישה ישירה: הכל דרך הפונקציות שלמטה (security definer).
revoke all on table public.crm_updates from anon, authenticated;
grant all on table public.crm_updates to service_role;
revoke all on table public.crm_updates_state from anon, authenticated;
grant all on table public.crm_updates_state to service_role;

-- ---------------------------------------------------------------------------
-- הצעת עדכון מתוך מיגרציה. תמיד טיוטה.
-- ---------------------------------------------------------------------------
create or replace function public.crm_update_propose(
  p_slug text, p_title text, p_body text, p_audience text default 'all', p_goto text default null)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  -- מקף ארוך אינו מוצג באתר (CLAUDE.md). on conflict do nothing: נוסח שתומר
  -- ערך, אישר או דחה אינו נדרס בהרצה חוזרת.
  insert into public.crm_updates (slug, title, body, audience, goto)
  values (p_slug,
          btrim(translate(p_title, '—–', '--')),
          btrim(translate(p_body, '—–', '--')),
          coalesce(p_audience, 'all'),
          nullif(btrim(coalesce(p_goto, '')), ''))
  on conflict (slug) do nothing;
$$;

comment on function public.crm_update_propose(text, text, text, text, text) is
  'מציעה עדכון ל"מה חדש" כטיוטה שממתינה לאישור מנהל/ת הפלטפורמה. נקראת רק ממיגרציות (הסקיל whats-new).';

revoke all on function public.crm_update_propose(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_update_propose(text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- מה שהחלון מציג. קריאה אחת: העדכונים, המצב, ולמנהל/ת הפלטפורמה - הטיוטות.
-- ---------------------------------------------------------------------------
create or replace function public.crm_updates_feed()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_since  timestamptz;
  v_mgr    boolean;
  v_admin  boolean := coalesce(public.current_is_platform_admin(), false);
  v_seen   timestamptz;
  v_show   boolean;
begin
  select min(m.created_at), bool_or(m.role = 'manager')
    into v_since, v_mgr
    from public.agency_members m
   where m.user_id = v_uid and m.active and m.released_at is null;
  -- לא סוכן/ת פעיל/ה (בעל/ת מקצוע, יזם, חשבון ששוחרר): אין מה להציג
  if v_since is null then return null; end if;

  select s.seen_at, s.show_on_login into v_seen, v_show
    from public.crm_updates_state s where s.user_id = v_uid;

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', u.id, 'title', u.title, 'body', u.body, 'audience', u.audience,
               'goto', u.goto, 'published_at', u.published_at) order by u.published_at desc)
        from (select * from public.crm_updates c
               where c.status = 'published' and (c.audience = 'all' or v_mgr or v_admin)
               order by c.published_at desc limit 30) u), '[]'::jsonb),
    'drafts', case when v_admin then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'title', d.title, 'body', d.body, 'audience', d.audience,
               'goto', d.goto, 'created_at', d.created_at) order by d.created_at desc)
        from public.crm_updates d where d.status = 'draft'), '[]'::jsonb) else '[]'::jsonb end,
    'seen_at', coalesce(v_seen, v_since),
    'show_on_login', coalesce(v_show, false),
    'can_approve', v_admin
  );
end $$;

comment on function public.crm_updates_feed() is
  '"מה חדש": העדכונים שפורסמו (לפי קהל), מצב המשתמש/ת, והטיוטות למנהל/ת הפלטפורמה בלבד. null למי שאינו/ה סוכן/ת פעיל/ה.';

revoke all on function public.crm_updates_feed() from public, anon, authenticated;
grant execute on function public.crm_updates_feed() to authenticated;

-- ---------------------------------------------------------------------------
-- "ראיתי", והמתג "הצג תמיד בכניסה למערכת"
-- ---------------------------------------------------------------------------
create or replace function public.crm_updates_mark(p_seen boolean default false, p_show_on_login boolean default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return; end if;
  insert into public.crm_updates_state as s (user_id, seen_at, show_on_login)
  values (v_uid, case when p_seen then now() end, coalesce(p_show_on_login, false))
  on conflict (user_id) do update
    set seen_at       = case when p_seen then now() else s.seen_at end,
        show_on_login = coalesce(p_show_on_login, s.show_on_login),
        updated_at    = now();
end $$;

revoke all on function public.crm_updates_mark(boolean, boolean) from public, anon, authenticated;
grant execute on function public.crm_updates_mark(boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- מנהל/ת הפלטפורמה: עריכה, אישור ופרסום, ועדכון חדש
-- ---------------------------------------------------------------------------
create or replace function public.crm_update_save(
  p_id uuid, p_title text, p_body text, p_audience text default 'all',
  p_goto text default null, p_publish boolean default false)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_title text := btrim(regexp_replace(translate(coalesce(p_title, ''), '—–', '--'), '\s+', ' ', 'g'));
  -- הגוף שומר על מעברי השורה (רשימת נקודות), ולכן רק קיצוץ הקצוות
  v_body  text := btrim(translate(coalesce(p_body, ''), '—–', '--'));
  v_goto  text := nullif(btrim(coalesce(p_goto, '')), '');
  v_id    uuid := p_id;
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;
  if char_length(v_title) < 2 or char_length(v_title) > 80
     or char_length(v_body) < 2 or char_length(v_body) > 1500
     or coalesce(p_audience, '') not in ('all', 'managers')
     or (v_goto is not null and v_goto !~ '^[A-Za-z][A-Za-z0-9]{1,40}$') then
    raise exception 'crm_update_invalid' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.crm_updates (title, body, audience, goto)
    values (v_title, v_body, p_audience, v_goto)
    returning id into v_id;
  else
    update public.crm_updates
       set title = v_title, body = v_body, audience = p_audience, goto = v_goto
     where id = v_id;
    if not found then raise exception 'crm_update_not_found' using errcode = 'P0002'; end if;
  end if;

  if p_publish then
    -- published_at נקבע בפרסום הראשון בלבד: תיקון נוסח של עדכון שכבר באוויר
    -- אינו מקפיץ אותו שוב כ"חדש" אצל כל הסוכנים
    update public.crm_updates
       set status = 'published',
           published_at = coalesce(published_at, now()),
           -- מי שאישר/ה בפרסום הראשון נשאר/ת רשום/ה גם אחרי שמירה חוזרת
           approved_by = case when published_at is null then auth.uid() else approved_by end
     where id = v_id;
  end if;
  return v_id;
end $$;

comment on function public.crm_update_save(uuid, text, text, text, text, boolean) is
  'מנהל/ת הפלטפורמה בלבד: שומר/ת נוסח של עדכון ל"מה חדש" (p_id null = חדש), ועם p_publish מאשר/ת ומפרסם/ת. הדרך היחידה שבה עדכון עולה לסוכנים.';

revoke all on function public.crm_update_save(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.crm_update_save(uuid, text, text, text, text, boolean) to authenticated;

-- דחיית טיוטה, או הורדה של עדכון שכבר פורסם. השורה נשארת (rejected), כדי
-- שהצעה חוזרת מאותה מיגרציה לא תחזיר אותה.
create or replace function public.crm_update_reject(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;
  update public.crm_updates set status = 'rejected' where id = p_id;
end $$;

revoke all on function public.crm_update_reject(uuid) from public, anon, authenticated;
grant execute on function public.crm_update_reject(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- הטיוטה הראשונה: הכרטיסייה עצמה. ממתינה לאישור כמו כל עדכון.
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'whats-new-tab',
  'כרטיסיית "מה חדש"',
  E'מעכשיו כל יכולת חדשה במערכת מופיעה כאן, עם הסבר קצר ותאריך.\n\n• נקודה צהובה מסמנת עדכון שעוד לא ראית.\n• הכרטיסייה נפתחת מ"מה חדש" בתחתית התפריט, או מתפריט הפרופיל.\n• רוצה לראות אותה בכל כניסה? מדליקים את המתג "הצג תמיד בכניסה למערכת" בתחתית החלון.',
  'all', null);
