-- פעולות ששומרות משהו בשיחה חיה. docs/gabriela-live-crm-plan.md
-- ElevenLabs עונה על חצי משפט ואז שואלת שוב, ולכן כלי כתיבה אינו רץ כשהמודל קורא לו: הוא מחכה
-- כאן, גבריאלה מסכמת ושואלת, ו"כן" בתור הבא תופס את השורה פעם אחת בלבד.
create table if not exists public.gabriela_live_actions (
  id           bigint generated always as identity primary key,
  call_id      uuid not null references public.gabriela_live_calls(id) on delete cascade,
  turn         int not null,
  asked_at     timestamptz not null,
  tool         text not null,
  input        jsonb not null,
  status       text not null default 'pending' check (status in ('pending', 'running', 'done')),
  claimed_turn int,
  result       jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists gabriela_live_actions_call_idx on public.gabriela_live_actions (call_id, id);
comment on table public.gabriela_live_actions is
  'פעולות שממתינות ל"כן" או שבוצעו בשיחה חיה. יש בהן פרטי לקוחות, ולכן נמחקות בסוף השיחה.';

alter table public.gabriela_live_actions enable row level security;
revoke all on public.gabriela_live_actions from public, anon, authenticated;
grant select, insert, update, delete on public.gabriela_live_actions to service_role;

-- true = ממתין לאישור. false = השיחה נגמרה, או שכבר הגיע משפט חדש והתור הזה נזרק.
create or replace function public.gabriela_live_stage(p_call_id uuid, p_turn int, p_at timestamptz, p_tool text, p_input jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.gabriela_live_calls
   where id = p_call_id and ended_at is null and coalesce(last_turn_at, p_at) <= p_at for update;
  if not found then return false; end if;
  -- בקשה חדשה מחליפה את הקודמת. כמה פעולות מאותה בקשה מחכות יחד
  delete from public.gabriela_live_actions where call_id = p_call_id and status = 'pending' and asked_at <> p_at;
  -- אותו כלי על אותו פריט באותה בקשה הוא תיקון, ולא פעולה שנייה: פגישה אחת ולא שתיים
  update public.gabriela_live_actions a set input = a.input || p_input
   where a.call_id = p_call_id and a.status = 'pending' and a.tool = p_tool
     and coalesce(a.input->>'item_id', a.input->>'title', a.input->>'full_name', a.input->>'property_id', a.input->>'client_id', a.input::text)
       = coalesce(p_input->>'item_id', p_input->>'title', p_input->>'full_name', p_input->>'property_id', p_input->>'client_id', p_input::text);
  if found then return true; end if;
  insert into public.gabriela_live_actions (call_id, turn, asked_at, tool, input)
  values (p_call_id, p_turn, p_at, p_tool, p_input);
  return true;
end;
$$;

-- mine = השורה נתפסה עכשיו ויש לבצע אותה. אחרת "כן" שנשאל פעמיים: ממתינים לתוצאה של הראשון.
create or replace function public.gabriela_live_claim(p_call_id uuid, p_turn int, p_at timestamptz)
returns table (id bigint, tool text, input jsonb, mine boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform 1 from public.gabriela_live_calls c
   where c.id = p_call_id and c.ended_at is null and coalesce(c.last_turn_at, p_at) <= p_at for update;
  if not found then return; end if;
  return query
    with got as (
      update public.gabriela_live_actions a set status = 'running', claimed_turn = p_turn
       where a.call_id = p_call_id and a.status = 'pending' and a.turn = p_turn - 1
      returning a.id, a.tool, a.input
    )
    select g.id, g.tool, g.input, true from got g order by g.id;
  if found then return; end if;
  return query
    select a.id, a.tool, a.input, false from public.gabriela_live_actions a
     where a.call_id = p_call_id and a.claimed_turn = p_turn order by a.id;
end;
$$;

revoke all on function public.gabriela_live_stage(uuid, int, timestamptz, text, jsonb) from public, anon, authenticated;
revoke all on function public.gabriela_live_claim(uuid, int, timestamptz) from public, anon, authenticated;
grant execute on function public.gabriela_live_stage(uuid, int, timestamptz, text, jsonb) to service_role;
grant execute on function public.gabriela_live_claim(uuid, int, timestamptz) to service_role;

create or replace function public.gabriela_live_actions_purge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.gabriela_live_actions where call_id = new.id;
  return null;
end;
$$;
revoke all on function public.gabriela_live_actions_purge() from public, anon, authenticated;

drop trigger if exists gabriela_live_actions_purge on public.gabriela_live_calls;
create trigger gabriela_live_actions_purge after update of ended_at on public.gabriela_live_calls
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function public.gabriela_live_actions_purge();
