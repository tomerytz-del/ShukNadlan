-- ניקוי ריהוט מתמונת נכס ב-AI (עורך התמונות ב-CRM, כפתור "נקה ריהוט").
--
-- מה חסר היום: עורך התמונות (docs/photo-editor.md) עושה רק מה שהדפדפן יודע -
-- תאורה, חיתוך, טשטוש. הסרת רהיטים דורשת מודל תמונה (Gemini, אותו מודל של
-- ההדמיות), וכל קריאה כזו עולה כסף. לכן היא צריכה שני דברים שהדפדפן אינו
-- יכול לאכוף: מסלול (Elite בלבד, בחינם - החלטת תומר, 5.12.2026) ותקרה יומית.
--
-- מה נכנס:
--   1. photo_ai_edits - שורה לכל בקשה. ממנה נספרת התקרה היומית. אין בה תמונה,
--      כתובת או נכס: התמונה עוברת מהדפדפן לפונקציה וחוזרת, ונשמרת בגלריה רק
--      אם הסוכן/ת אישר/ה אותה ושמר/ה את הנכס.
--   2. photo_ai_declutter_daily_cap ב-pricing_config.
--   3. photo_ai_begin - הגייט. נקרא רק מפונקציית ה-Edge property-photo-ai
--      (service_role), בודק Elite פעיל (אותה הגדרה של הסיור הווירטואלי) ואת
--      התקרה, ורושם שורה ממתינה. מחזיר tier_required / rate_limited ולא חריגה.
--   4. photo_ai_finish - סוגר את השורה. בקשה שנכשלה אינה נספרת בתקרה,
--      אבל לכישלונות יש תקרה משלהם (פי 3): כל כישלון הוא עד שלוש קריאות
--      למודל, ובלי זה לולאה של בקשות שנכשלות אינה מוגבלת בכלום.
--
-- הטבלה נקראת רק להיום, ולכן photo_ai_begin מוחקת את השורות של אותו/ה
-- סוכן/ת שעברו שבוע.
--
-- שורה ממתינה שלא נסגרה (הפונקציה נפלה באמצע) נספרת 5 דקות בלבד, כדי שתקלה
-- לא תאכל למישהו את המכסה של היום.

create table if not exists public.photo_ai_edits (
  id         uuid primary key default gen_random_uuid(),
  agent_id   uuid not null references public.agency_members(id) on delete cascade,
  kind       text not null,
  status     text not null default 'pending',
  created_at timestamptz not null default now()
);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'photo_ai_edits_status_check') then
    alter table public.photo_ai_edits
      add constraint photo_ai_edits_status_check check (status in ('pending', 'done', 'failed'));
  end if;
end $$;

create index if not exists photo_ai_edits_agent_created_idx
  on public.photo_ai_edits (agent_id, created_at desc);

-- אין policy: הדפדפן אינו קורא ואינו כותב לטבלה. רק הפונקציות שלמטה.
alter table public.photo_ai_edits enable row level security;
revoke all on table public.photo_ai_edits from public, anon, authenticated;
grant select, insert, update, delete on table public.photo_ai_edits to service_role;

comment on table public.photo_ai_edits is
  'בקשות עריכת תמונה ב-AI (ניקוי ריהוט). משמשת לתקרה היומית בלבד; התמונה עצמה אינה נשמרת כאן.';

insert into public.pricing_config (key, value, description) values
  ('photo_ai_declutter_daily_cap', 10,
   'מקסימום ניקויי ריהוט ב-AI ליום לסוכן/ת (Elite, בחינם) - בלם עלות')
on conflict (key) do nothing;

create or replace function public.photo_ai_begin(p_agent_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap   integer;
  v_used  integer;
  v_failed integer;
  v_id    uuid;
  v_day   timestamptz := date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem';
begin
  if p_agent_id is null or p_kind is distinct from 'declutter' then
    return jsonb_build_object('error', 'missing_fields');
  end if;

  if not public.property_virtual_tour_eligible(p_agent_id) then
    return jsonb_build_object(
      'error', 'tier_required',
      'required_tier', 'premium',
      'detail', 'ניקוי ריהוט מתמונה זמין במסלול Elite.');
  end if;

  -- שתי לחיצות במקביל לא עוברות יחד את התקרה
  perform pg_advisory_xact_lock(hashtextextended('photo_ai:' || p_agent_id::text, 0));

  v_cap := coalesce(
    (select value::integer from public.pricing_config where key = 'photo_ai_declutter_daily_cap'), 10);

  delete from public.photo_ai_edits e
   where e.agent_id = p_agent_id
     and e.created_at < now() - interval '7 days';

  select count(*) filter (where e.status = 'done'
                             or (e.status = 'pending' and e.created_at > now() - interval '5 minutes')),
         count(*) filter (where e.status = 'failed')
    into v_used, v_failed
    from public.photo_ai_edits e
   where e.agent_id = p_agent_id
     and e.kind = p_kind
     and e.created_at >= v_day;

  if v_failed >= v_cap * 3 then
    return jsonb_build_object(
      'error', 'rate_limited',
      'detail', 'יותר מדי ניסיונות שנכשלו היום. אפשר להמשיך מחר, או לפנות אלינו.');
  end if;

  if v_used >= v_cap then
    return jsonb_build_object(
      'error', 'rate_limited',
      'detail', 'הגעת למכסה היומית של ניקוי ריהוט (' || v_cap || ' תמונות). אפשר להמשיך מחר.');
  end if;

  insert into public.photo_ai_edits (agent_id, kind)
  values (p_agent_id, p_kind)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

comment on function public.photo_ai_begin(uuid, text) is
  'הגייט של ניקוי ריהוט ב-AI: Elite פעיל ותקרה יומית. נקרא רק מ-property-photo-ai.';

create or replace function public.photo_ai_finish(p_id uuid, p_ok boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.photo_ai_edits
     set status = case when p_ok then 'done' else 'failed' end
   where id = p_id
     and status = 'pending';
$$;

comment on function public.photo_ai_finish(uuid, boolean) is
  'סוגר בקשת עריכת תמונה ב-AI. בקשה שנכשלה אינה נספרת בתקרה היומית.';

revoke all on function public.photo_ai_begin(uuid, text) from public, anon, authenticated;
grant execute on function public.photo_ai_begin(uuid, text) to service_role;
revoke all on function public.photo_ai_finish(uuid, boolean) from public, anon, authenticated;
grant execute on function public.photo_ai_finish(uuid, boolean) to service_role;
