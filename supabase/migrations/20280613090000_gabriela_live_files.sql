-- תמונות שהסוכן/ת מעלה ב-+ באמצע שיחה קולית (docs/gabriela-live-crm-plan.md).
-- לא ב-whatsapp_conversations.pending_images: תמונות שמחכות בוואטסאפ שייכות לנכס אחר.
-- הסכם בלעדיות אינו כאן: הוא ב-agreement_uploads (staged), בדלי הפרטי.
create table if not exists public.gabriela_live_files (
  id         bigint generated always as identity primary key,
  call_id    uuid not null references public.gabriela_live_calls(id) on delete cascade,
  agent_id   uuid not null references public.agency_members(id) on delete cascade,
  path       text not null unique,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists gabriela_live_files_call_idx on public.gabriela_live_files (call_id) where used_at is null;
create index if not exists gabriela_live_files_agent_idx on public.gabriela_live_files (agent_id, created_at) where used_at is null;
comment on table public.gabriela_live_files is
  'תמונות מהשיחה החיה, נתיב ב-property-images. used_at = צורפו לנכס (או שנאמר שאינן שייכות). מה שלא נלקח נמחק מהדלי אחרי יום, בהעלאה הבאה של הסוכן/ת.';

alter table public.gabriela_live_files enable row level security;
revoke all on public.gabriela_live_files from public, anon, authenticated;
grant select, insert, update, delete on public.gabriela_live_files to service_role;

-- אותה פעולה נשאלה שוב אחרי שהשאלה כבר נשמעה פעם אחת עד הסוף: "כן" שקוטע את השאלה השנייה הוא אישור.
alter table public.gabriela_live_actions add column if not exists heard boolean not null default false;
