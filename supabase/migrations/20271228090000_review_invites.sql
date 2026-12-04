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
  select id into v_agent from agency_members
   where user_id = (select auth.uid()) and active = true
   limit 1;
  if v_agent is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  return _review_invite_core(v_agent, p_kind, p_subject);
end;
$$;

revoke all on function public.review_invite_create(text, uuid) from public, anon, authenticated;
grant execute on function public.review_invite_create(text, uuid) to authenticated, service_role;
