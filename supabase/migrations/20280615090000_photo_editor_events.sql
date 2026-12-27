-- מדידת שימוש בעורך התמונות (docs/photo-editor.md).
--
-- מה חסר היום: שלושה שבועות אחרי ש"נקה ריהוט" ו"סדר את הבית" עלו, ב-photo_ai_edits
-- יש שלוש שורות, כולן של מנהל הפלטפורמה. אי אפשר לדעת אם הסוכנים פתחו את העורך
-- ולא לחצו, או שלא הגיעו אליו בכלל: פתיחת העורך לא נרשמת בשום מקום.
--
-- מה נכנס: טבלת אירועים קטנה, ופונקציה אחת שהדפדפן קורא לה בלי לחכות לתשובה.
--   open          - העורך נפתח
--   ai_declutter  - לחיצה על "נקה ריהוט" (גם כשנחסמה: מסלול, גלריה מלאה)
--   ai_tidy       - לחיצה על "סדר את הבית"
-- source: 'editor' (דרך "עריכה" והכפתור שבעורך) או 'menu' (השורה בתפריט ⋮ של התמונה).
--
-- מדידה בלבד: שום דבר במוצר אינו קורא מהטבלה. הזהות נקבעת מ-current_agent_id()
-- ולא מפרמטר, הערכים מרשימה סגורה, יש תקרה של 200 שורות לסוכן/ת ביממה, ושורות
-- של אותו/ה סוכן/ת שעברו 90 יום נמחקות בקריאה הבאה שלו/ה (כמו photo_ai_begin).

create table if not exists public.photo_editor_events (
  id         bigint generated always as identity primary key,
  agent_id   uuid not null references public.agency_members(id) on delete cascade,
  event      text not null check (event in ('open', 'ai_declutter', 'ai_tidy')),
  source     text not null check (source in ('editor', 'menu')),
  created_at timestamptz not null default now()
);

create index if not exists photo_editor_events_agent_created_idx
  on public.photo_editor_events (agent_id, created_at);

alter table public.photo_editor_events enable row level security;
-- בלי policy: הדפדפן אינו קורא ואינו כותב ישירות, רק דרך photo_editor_log
revoke all on table public.photo_editor_events from anon, authenticated;
grant select, insert, delete on table public.photo_editor_events to service_role;

create or replace function public.photo_editor_log(p_event text, p_source text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_agent uuid := public.current_agent_id();
begin
  if v_agent is null
     or p_event is null or p_event not in ('open', 'ai_declutter', 'ai_tidy')
     or p_source is null or p_source not in ('editor', 'menu') then
    return;
  end if;
  delete from public.photo_editor_events e
   where e.agent_id = v_agent and e.created_at < now() - interval '90 days';
  if (select count(*) from public.photo_editor_events e
       where e.agent_id = v_agent and e.created_at > now() - interval '1 day') >= 200 then
    return;
  end if;
  insert into public.photo_editor_events (agent_id, event, source)
  values (v_agent, p_event, p_source);
end;
$$;

revoke all on function public.photo_editor_log(text, text) from public, anon, authenticated;
grant execute on function public.photo_editor_log(text, text) to authenticated, service_role;

-- "מה חדש": טיוטה בלבד, תומר מפרסם (הסקיל whats-new)
select public.crm_update_propose(
  'photo-ai-from-image-menu',
  '"נקה ריהוט" ו"סדר את הבית" ישר מתפריט התמונה',
  E'בתפריט ⋮ שעל כל תמונה בטופס הנכס יש עכשיו שתי שורות חדשות: "נקה ריהוט" ו"סדר את הבית". לחיצה פותחת את התמונה ומריצה את הפעולה מיד, בלי לחפש אותה בתוך העורך.\n\n• התוצאה מוצגת מול התמונה שלפני, ונכנסת לגלריה רק אחרי "הוספה לגלריה"\n• התמונה המקורית לא משתנה\n• זמין במסלול Elite, עד 15 פעולות ביום',
  'all',
  'accProperties');
