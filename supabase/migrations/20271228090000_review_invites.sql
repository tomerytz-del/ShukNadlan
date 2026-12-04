-- חוות דעת מלקוחות מקובץ הלקוחות ומבעלי נכסים, לא רק מלידים (4.12.2026).
--
-- עד היום ביקורת נשענה על ליד: `reviews.linked_lead_id` היה NOT NULL ובעל
-- אילוץ ייחודי, וזה מנגנון האימות (הוכחה שהיה קשר אמיתי עם הסוכן/ת). לקוח/ה
-- מהקובץ ובעל/ת נכס אין להם ליד, ולכן אין להם דרך לכתוב.
--
-- מה שנוסף הוא הזמנה אחת לנושא: `review_invites`. הסוכן/ת בלבד יוצר/ת אותה
-- (דרך `review_invite_create`, שבודקת שהלקוח/ה או הנכס שלו/ה), והמזהה שלה הוא
-- הטוקן בקישור. ההזמנה היא האימות, כמו הליד: אי אפשר לנחש אותה, ואי אפשר
-- להשתמש בה פעמיים (`reviews.invite_id` ייחודי). הנוסח נכתב רק בטופס של
-- הלקוח/ה, והביקורת עדיין ממתינה לאישור המשרד.

create table if not exists public.review_invites (
  id           uuid primary key default gen_random_uuid(),
  agent_id     uuid not null references public.agency_members(id) on delete cascade,
  agency_id    uuid references public.agencies(id) on delete set null,
  subject_kind text not null,
  client_id    uuid references public.agent_clients(id) on delete set null,
  property_id  uuid references public.properties(id) on delete set null,
  created_at   timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'review_invites_kind_check') then
    alter table public.review_invites
      add constraint review_invites_kind_check
      check (
        (subject_kind = 'client' and property_id is null)
        or (subject_kind = 'owner' and client_id is null)
      );
  end if;
end $$;

-- הזמנה אחת ללקוח/ה ואחת לנכס: בקשה חוזרת מחזירה את אותו קישור.
create unique index if not exists review_invites_one_per_client
  on public.review_invites (client_id) where client_id is not null;
create unique index if not exists review_invites_one_per_property
  on public.review_invites (property_id) where property_id is not null;

alter table public.review_invites enable row level security;
revoke all on public.review_invites from public, anon, authenticated;
grant all on public.review_invites to service_role;

-- ביקורת נושאת ליד או הזמנה, אחד מהם בדיוק.
alter table public.reviews alter column linked_lead_id drop not null;
alter table public.reviews add column if not exists invite_id uuid
  references public.review_invites(id);

create unique index if not exists reviews_one_per_invite
  on public.reviews (invite_id) where invite_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_one_subject_check') then
    alter table public.reviews
      add constraint reviews_one_subject_check
      check (num_nonnulls(linked_lead_id, invite_id) = 1);
  end if;
end $$;

-- הליבה: לפי מזהה סוכן/ת ולא לפי auth.uid(), כדי שגבריאלה (service_role) וה-CRM
-- ישתמשו באותה בדיקה. מחזירה {status, invite_id}: ok, already_reviewed או not_found.
create or replace function public._review_invite_core(p_agent uuid, p_kind text, p_subject uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_invite uuid;
begin
  select agency_id into v_agency from agency_members where id = p_agent and active = true;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_kind = 'client' then
    if not exists (select 1 from agent_clients where id = p_subject and agent_id = p_agent) then
      return jsonb_build_object('status', 'not_found');
    end if;
    select id into v_invite from review_invites where client_id = p_subject;
  elsif p_kind = 'owner' then
    if not exists (select 1 from properties where id = p_subject and agent_id = p_agent) then
      return jsonb_build_object('status', 'not_found');
    end if;
    select id into v_invite from review_invites where property_id = p_subject;
  else
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_invite is null then
    begin
      insert into review_invites (agent_id, agency_id, subject_kind, client_id, property_id)
      values (
        p_agent, v_agency, p_kind,
        case when p_kind = 'client' then p_subject end,
        case when p_kind = 'owner' then p_subject end
      )
      returning id into v_invite;
    exception when unique_violation then
      select id into v_invite from review_invites
       where (p_kind = 'client' and client_id = p_subject)
          or (p_kind = 'owner' and property_id = p_subject);
    end;
  end if;

  if exists (select 1 from reviews where invite_id = v_invite) then
    return jsonb_build_object('status', 'already_reviewed', 'invite_id', v_invite);
  end if;
  -- הלקוח/ה או הנכס עברו לסוכן/ת אחר/ת מאז שההזמנה נוצרה: הביקורת שעוד לא נכתבה
  -- שייכת למי שמבקש/ת עכשיו, לא למי שיצר/ה את הקישור.
  update review_invites set agent_id = p_agent, agency_id = v_agency
   where id = v_invite and (agent_id, agency_id) is distinct from (p_agent, v_agency);
  return jsonb_build_object('status', 'ok', 'invite_id', v_invite);
end;
$$;

revoke all on function public._review_invite_core(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public._review_invite_core(uuid, text, uuid) to service_role;

-- הפתח של ה-CRM: הסוכן/ת המחובר/ת בלבד, על הלקוח/ה או הנכס שלו/ה.
create or replace function public.review_invite_create(p_kind text, p_subject uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agent uuid;
begin
  -- למשתמש/ת יכולות להיות כמה חברויות פעילות (משרדים שונים): נבחרת זו שהלקוח/ה או הנכס שייכים לה.
  select am.id into v_agent from agency_members am
   where am.user_id = (select auth.uid()) and am.active = true
     and am.id = case p_kind
       when 'client' then (select agent_id from agent_clients where id = p_subject)
       when 'owner' then (select agent_id from properties where id = p_subject)
     end
   limit 1;
  if v_agent is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  return _review_invite_core(v_agent, p_kind, p_subject);
end;
$$;

revoke all on function public.review_invite_create(text, uuid) from public, anon, authenticated;
grant execute on function public.review_invite_create(text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- אמינות: ביקורת דרך הזמנה אינה נשענת על ליד פתוח, ולכן היא מסומנת, ואת האישור
-- שלה לא נותן הסוכן/ת שעליו/ה היא נכתבה (גם לא כשהוא/היא מנהל/ת המשרד).
-- במשרד שאין בו מנהל/ת אחר/ת היא ממתינה למנהל/ת הפלטפורמה.
-- ---------------------------------------------------------------------------
alter table public.reviews add column if not exists source_kind text not null default 'lead';
alter table public.reviews add column if not exists needs_platform_review boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_source_kind_check') then
    alter table public.reviews
      add constraint reviews_source_kind_check check (source_kind in ('lead', 'client', 'owner'));
  end if;
end $$;

create or replace function public.reviews_flag_invite_review()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.invite_id is not null then
    new.needs_platform_review := not exists (
      select 1 from agency_members
       where agency_id = new.agency_id and role = 'manager' and active = true
         and id is distinct from new.agent_id
    );
  end if;
  return new;
end;
$$;
revoke all on function public.reviews_flag_invite_review() from public, anon, authenticated;

drop trigger if exists reviews_flag_invite_review on public.reviews;
create trigger reviews_flag_invite_review
  before insert on public.reviews
  for each row execute function public.reviews_flag_invite_review();

create or replace function public.reviews_block_self_approval()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'published' and old.status is distinct from 'published'
     and old.invite_id is not null
     and exists (
       select 1 from agency_members
        where id = old.agent_id and user_id = (select auth.uid())
     ) then
    raise exception 'לא ניתן לאשר ביקורת שנכתבה על עצמך. האישור שייך למנהל/ת אחר/ת.';
  end if;
  return new;
end;
$$;
revoke all on function public.reviews_block_self_approval() from public, anon, authenticated;

drop trigger if exists reviews_block_self_approval on public.reviews;
create trigger reviews_block_self_approval
  before update of status on public.reviews
  for each row execute function public.reviews_block_self_approval();

-- מנהל/ת הפלטפורמה מאשר/ת ביקורת שאין במשרד מי שיאשר אותה.
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'reviews' and policyname = 'platform admin moderates reviews') then
    create policy "platform admin moderates reviews" on public.reviews
      for update
      using (exists (select 1 from agency_members
                      where user_id = (select auth.uid()) and is_platform_admin = true and active = true))
      with check (exists (select 1 from agency_members
                           where user_id = (select auth.uid()) and is_platform_admin = true and active = true));
  end if;
end $$;

-- ההתראות כאן חיות (טריגר), לא מילוי: suppress_push = false במפורש.
-- ההתראה למנהלי המשרד כבר קיימת; נוספת התראה למנהל/ת הפלטפורמה כשאין מי שיאשר.
create or replace function public.notify_on_new_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agent_name text;
  v_reviewer   text;
  v_stars      text;
  v_excerpt    text;
  v_mgr        uuid;
begin
  select display_name into v_agent_name from agency_members where id = new.agent_id;

  v_reviewer := coalesce(nullif(btrim(new.reviewer_display_name), ''), 'לקוח/ה מאומת/ת');
  v_stars    := repeat('★', greatest(coalesce(new.rating, 0), 0))
             || repeat('☆', greatest(5 - coalesce(new.rating, 0), 0));

  -- הציטוט נחתך: הפעמון הוא כותרת, לא מסך קריאה. הביקורת המלאה יושבת
  -- בקטגוריית הביקורות ובדף הסוכן/ת.
  v_excerpt := nullif(btrim(coalesce(new.text, '')), '');
  if v_excerpt is not null and length(v_excerpt) > 90 then
    v_excerpt := left(v_excerpt, 88) || '…';
  end if;

  if new.agent_id is not null then
    insert into notifications (agent_id, type, title, body, related_lead_id, related_review_id, suppress_push)
    values (
      new.agent_id,
      'review_new',
      'התקבלה עליך ביקורת חדשה',
      v_stars || ' · ' || v_reviewer
        || case new.status when 'published' then ' · פורסמה' else ' · ממתינה לאישור המשרד' end
        || coalesce(' · "' || v_excerpt || '"', ''),
      new.linked_lead_id,
      new.id,
      false
    );
  end if;

  -- ביקורת שכבר נולדה מפורסמת או דחויה אינה משימה לאיש
  if new.status = 'pending' then
    for v_mgr in
      select id from agency_members
       where agency_id = new.agency_id
         and role = 'manager'
         and active = true
         and id is distinct from new.agent_id
    loop
      insert into notifications (agent_id, type, title, body, related_lead_id, related_review_id, suppress_push)
      values (
        v_mgr,
        'review_new',
        'ביקורת חדשה ממתינה לאישור',
        coalesce(v_agent_name, 'סוכן/ת') || ' · ' || v_stars || ' · ' || v_reviewer
          || coalesce(' · "' || v_excerpt || '"', ''),
        new.linked_lead_id,
        new.id,
        false
      );
    end loop;

    -- אין במשרד מנהל/ת אחר/ת: הביקורת לא נשארת בידי מי שנכתבה עליו/ה
    if new.needs_platform_review then
      for v_mgr in
        select id from agency_members where is_platform_admin = true and active = true
      loop
        insert into notifications (agent_id, type, title, body, related_lead_id, related_review_id, suppress_push)
        values (
          v_mgr,
          'review_new',
          'ביקורת ממתינה לאישור הפלטפורמה',
          coalesce(v_agent_name, 'סוכן/ת') || ' · ' || v_stars || ' · ' || v_reviewer
            || coalesce(' · "' || v_excerpt || '"', ''),
          new.linked_lead_id,
          new.id,
          false
        );
      end loop;
    end if;
  end if;

  return new;
end;
$$;
