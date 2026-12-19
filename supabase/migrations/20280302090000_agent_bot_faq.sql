-- ============================================================================
-- תשובות מוגדרות לכל סוכן/ת בגבריאלה הציבורית (ב14, סעיף 02/5)
--
-- גבריאלה הציבורית אחת לכל הפלטפורמה, ולכן שאלה שהתשובה עליה היא של הסוכן/ת
-- ("יש לך גמישות במחיר?", "איך מתאמים סיור?", "מה אתה גובה?") הייתה מגיעה אליו/ה
-- כפנייה. עכשיו סוכן/ת כותב/ת עד 15 זוגות שאלה-תשובה, וכשפונה שואל על נכס שלו/ה
-- (הכלי get_property) הזוגות הפעילים חוזרים עם הנכס, וגבריאלה עונה לפיהם.
--
-- הכתיבה ישירה לטבלה, ב-RLS של הסוכן/ת עצמו/ה. הקריאה של הבוט דרך service_role.
-- המגבלה (15, אורך) והניקוי נאכפים כאן, לא ב-JS. אידמפוטנטית.
-- ============================================================================

create table if not exists public.agent_bot_faq (
  id          uuid primary key default gen_random_uuid(),
  agent_id    uuid not null references public.agency_members(id) on delete cascade,
  question    text not null check (char_length(btrim(question)) between 3 and 200),
  answer      text not null check (char_length(btrim(answer)) between 3 and 600),
  active      boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists agent_bot_faq_agent_idx on public.agent_bot_faq (agent_id, sort_order, created_at);

alter table public.agent_bot_faq enable row level security;
revoke all on table public.agent_bot_faq from public, anon, authenticated;
grant select, insert, update, delete on table public.agent_bot_faq to authenticated;
grant all on table public.agent_bot_faq to service_role;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agent_bot_faq' and policyname = 'agent manages own bot faq') then
    create policy "agent manages own bot faq" on public.agent_bot_faq
      for all to authenticated
      using (agent_id = public.current_agent_id())
      with check (agent_id = public.current_agent_id());
  end if;
end $$;

-- עד 15 לסוכן/ת. בטריגר ולא ב-JS: הדפדפן אינו הגבול.
create or replace function public.agent_bot_faq_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- נעילה לסוכן/ת: שתי הוספות במקביל (לחיצה כפולה, שתי לשוניות) לא יעברו שתיהן ב-14
  perform pg_advisory_xact_lock(hashtextextended('agent_bot_faq:' || new.agent_id::text, 0));
  if (select count(*) from public.agent_bot_faq f where f.agent_id = new.agent_id) >= 15 then
    raise exception 'bot_faq_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists agent_bot_faq_limit_trg on public.agent_bot_faq;
create trigger agent_bot_faq_limit_trg before insert on public.agent_bot_faq
  for each row execute function public.agent_bot_faq_limit();

revoke all on function public.agent_bot_faq_limit() from public, anon, authenticated;

comment on table public.agent_bot_faq is
  'שאלות ותשובות שסוכן/ת הגדיר/ה לגבריאלה הציבורית. חוזרות עם נכס שלו/ה ב-get_property (public-agent.ts). טקסט של הסוכן/ת, לא הוראות למודל.';

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'bot-faq',
  'תשובות משלכם לגבריאלה',
  E'בתפריט, תחת "עוד", יש "תשובות לגבריאלה": כותבים עד 15 שאלות ותשובות משלכם ("יש גמישות במחיר?", "איך מתאמים סיור?"). כשפונה שואל/ת את גבריאלה על נכס שלכם, היא עונה לפי מה שכתבתם, במקום להעביר אליכם כל שאלה.\n\n• התשובות נראות לגולשים, אז לא לכתוב מה שלא מיועד להם\n• אפשר לכבות תשובה בלי למחוק אותה\n• זה חל על נכסים שלכם בלבד',
  'all');
