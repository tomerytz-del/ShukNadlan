-- ============================================================================
-- בלעדיות מסמך חיצוני: הסכם בלעדיות שנחתם מחוץ למערכת (6.12.2026, בקשת תומר).
--
-- סוכן/ת מעלה מסמך (CRM או וואטסאפ). פונקציית Edge בודקת אותו עם Claude (תאריכים,
-- כתובת, חתימות), ומאשרת אוטומטית **רק** כשהכול תקין, עד 6 חודשים, ובלי מודעה או
-- בלעדיות של משרד אחר על אותו נכס. כל מקרה אחר ממתין לאישור ידני של מנהל/ת הפלטפורמה.
--
-- אישור = שורה ב-`agreements` (kind בלעדיות, status signed, source external).
-- כל מי שקורא בלעדיות היום (agreements_register_exclusivity, claim_property_exclusivity,
-- property_listing_context, דשבורד המשרד) ממשיך לעבוד בלי שינוי.
--
-- הקובץ עצמו נשמר בדלי פרטי (external-agreements), ללא policy: רק service_role.
-- הטבלאות והפונקציות נכתבות רק מפונקציית Edge ומה-RPC-ים כאן (service_role).
-- מיגרציה בלבד: הקוד שקורא את העמודה והטבלה עולה ב-PR נפרד אחריה (deploy-path).
-- אידמפוטנטית.
-- ============================================================================

-- 1. מקור ההסכם
alter table public.agreements
  add column if not exists source text not null default 'system';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'agreements_source_check') then
    alter table public.agreements
      add constraint agreements_source_check check (source in ('system', 'external'));
  end if;
end $$;
comment on column public.agreements.source is
  'system: נחתם במערכת. external: מסמך בלעדיות שהועלה (agreement_uploads) ואושר אוטומטית או ידנית; אין לו חותמים ולא document_html.';

-- 2. הדלי
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('external-agreements', 'external-agreements', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. ההעלאות
create table if not exists public.agreement_uploads (
  id            uuid primary key default gen_random_uuid(),
  agent_id      uuid not null references public.agency_members(id) on delete cascade,
  agency_id     uuid          references public.agencies(id)       on delete set null,
  property_id   uuid not null references public.properties(id)     on delete cascade,
  channel       text not null default 'crm' check (channel in ('crm', 'whatsapp')),

  storage_path  text not null,
  mime_type     text not null,
  file_name     text,
  file_bytes    integer,
  file_sha256   text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),

  -- analyzing: ממתין לקריאה. auto_approved/approved: בתוקף. needs_review: ממתין לאישור ידני.
  -- rejected: נדחה. revoked: בוטל אחרי אישור. failed: הקריאה נכשלה (מטופל כמו needs_review בפאנל).
  status        text not null default 'analyzing'
                check (status in ('analyzing', 'auto_approved', 'approved', 'needs_review', 'rejected', 'revoked', 'failed')),
  ai            jsonb not null default '{}'::jsonb,
  review_reasons text[] not null default '{}',

  doc_from      date,
  doc_until     date,
  agreement_id  uuid references public.agreements(id) on delete set null,

  reviewed_by   uuid references public.agency_members(id) on delete set null,
  reviewed_at   timestamptz,
  review_note   text check (review_note is null or char_length(review_note) <= 500),

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- אותו קובץ על אותו נכס פעם אחת, כל עוד הוא חי
create unique index if not exists agreement_uploads_live_file_key
  on public.agreement_uploads (property_id, file_sha256)
  where status in ('analyzing', 'auto_approved', 'approved', 'needs_review');
create index if not exists agreement_uploads_status_idx
  on public.agreement_uploads (status, created_at desc);
create index if not exists agreement_uploads_agent_idx
  on public.agreement_uploads (agent_id, created_at desc);

drop trigger if exists agreement_uploads_set_updated_at on public.agreement_uploads;
create trigger agreement_uploads_set_updated_at
  before update on public.agreement_uploads
  for each row execute function public.set_updated_at();

alter table public.agreement_uploads enable row level security;
-- הסוכן/ת קורא/ת את ההעלאות שלו/ה בלבד (הסטטוס והסיבות). כתיבה רק דרך service_role.
drop policy if exists "agent reads own agreement uploads" on public.agreement_uploads;
create policy "agent reads own agreement uploads" on public.agreement_uploads
  for select to authenticated
  using (agent_id = public.current_agent_id());

revoke all on public.agreement_uploads from public, anon, authenticated;
grant select on public.agreement_uploads to authenticated;
grant all on public.agreement_uploads to service_role;

comment on table public.agreement_uploads is
  'הסכמי בלעדיות שהועלו מחוץ למערכת: הקובץ בדלי external-agreements, תוצאת הקריאה ב-ai, והסטטוס. אישור יוצר שורה ב-agreements עם source external.';

-- 4. סוג התראה
select public.notification_types_add(array['external_exclusivity']);

-- 5. אישור. p_auto = true: אישור אוטומטי, ואז נבדקים התנאים גם כאן (הגנה כפולה, לא רק בקוד).
--    p_auto = false: אישור ידני של מנהל/ת הפלטפורמה, בלי הגבלת משך.
create or replace function public.agreement_upload_approve(
  p_upload uuid, p_auto boolean, p_by uuid default null, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u        record;
  v_prop   record;
  v_key    text;
  v_kind   text;
  v_agr    uuid;
  v_status text;
begin
  select * into u from public.agreement_uploads where id = p_upload for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'upload_not_found');
  end if;
  if u.status not in ('analyzing', 'needs_review', 'failed') then
    return jsonb_build_object('ok', false, 'error', 'bad_status', 'status', u.status);
  end if;
  if u.doc_until is null or u.doc_until < current_date then
    return jsonb_build_object('ok', false, 'error', 'expired_or_missing_end');
  end if;
  if u.doc_from is not null and u.doc_from > u.doc_until then
    return jsonb_build_object('ok', false, 'error', 'bad_range');
  end if;
  -- אוטומטי: עד 6 חודשים (פלוס יום, כי "6 חודשים" נכתב לעתים עד היום שלפני)
  if p_auto and u.doc_from is not null and u.doc_until > (u.doc_from + interval '6 months' + interval '1 day')::date then
    return jsonb_build_object('ok', false, 'error', 'too_long_for_auto');
  end if;
  if p_auto and u.doc_from is null then
    return jsonb_build_object('ok', false, 'error', 'no_start_date');
  end if;

  select p.* into v_prop from public.properties p where p.id = u.property_id;
  if not found or v_prop.agent_id <> u.agent_id then
    return jsonb_build_object('ok', false, 'error', 'property_not_agents');
  end if;

  -- הטריגר agreements_register_exclusivity מדלג בשקט כשיש על הנכס בלעדיות שלא שוחררה,
  -- ולכן אנחנו מסדרים את המצב לפני ההכנסה, והאישור לעולם לא "מאושר" בלי בלעדיות בפועל.
  v_key := public.property_dedupe_key(
    v_prop.city, v_prop.street, v_prop.house_number, v_prop.rooms, v_prop.floor, v_prop.deal_type);
  if v_key is null then
    return jsonb_build_object('ok', false, 'error', 'address_incomplete');
  end if;
  -- בלעדיות חיה של סוכן/ת אחר/ת שלא פגה: חוסם גם באישור ידני. מי שרוצה להחליף
  -- משחרר/ת אותה קודם (ויתור, או החלפה דרך claim_property_exclusivity שמטפלת גם במודעות).
  if exists (select 1 from public.property_exclusivities e
              where e.dedupe_key = v_key and e.released_at is null
                and e.ends_on >= current_date and e.agent_id <> u.agent_id) then
    return jsonb_build_object('ok', false, 'error', 'conflict_exclusivity');
  end if;
  if p_auto then
    if exists (select 1 from public.properties p2
                where p2.status = 'active' and p2.id <> v_prop.id
                  and p2.agency_id is distinct from v_prop.agency_id
                  and public.property_dedupe_key(p2.city, p2.street, p2.house_number, p2.rooms, p2.floor, p2.deal_type) = v_key) then
      return jsonb_build_object('ok', false, 'error', 'conflict_listing');
    end if;
  end if;
  -- בלעדיות שפגה בלי שחרור, או קודמת של אותו/ה סוכן/ת (חידוש): משוחררת ומוחלפת בחדשה
  update public.property_exclusivities
     set released_at = now(),
         released_reason = case when ends_on < current_date then 'expired' else 'superseded_by_external' end
   where dedupe_key = v_key and released_at is null
     and (ends_on < current_date or agent_id = u.agent_id);

  v_kind := case when v_prop.deal_type = 'rent' then 'exclusive_landlord' else 'exclusive_sell' end;

  insert into public.agreements (
    agent_id, agency_id, kind, status, title, snapshot, source,
    exclusive_from, exclusive_until, property_ids, signed_at)
  values (
    u.agent_id, v_prop.agency_id, v_kind, 'signed',
    'הסכם בלעדיות (הועלה מחוץ למערכת)',
    jsonb_build_object('source', 'external', 'upload_id', u.id, 'approved_by',
                       case when p_auto then 'auto' else 'admin' end),
    'external',
    u.doc_from, u.doc_until, array[u.property_id], now())
  returning id into v_agr;

  if not exists (select 1 from public.property_exclusivities where agreement_id = v_agr) then
    raise exception 'exclusivity_not_registered' using errcode = 'P0001';
  end if;

  v_status := case when p_auto then 'auto_approved' else 'approved' end;
  update public.agreement_uploads
     set status = v_status, agreement_id = v_agr,
         reviewed_by = case when p_auto then null else p_by end,
         reviewed_at = now(),
         review_note = left(p_note, 500)
   where id = u.id;

  return jsonb_build_object('ok', true, 'status', v_status, 'agreement_id', v_agr,
                            'ends_on', u.doc_until);
end;
$$;
revoke all on function public.agreement_upload_approve(uuid, boolean, uuid, text) from public, anon, authenticated;
grant execute on function public.agreement_upload_approve(uuid, boolean, uuid, text) to service_role;

-- 6. דחייה
create or replace function public.agreement_upload_reject(p_upload uuid, p_by uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agreement_uploads
     set status = 'rejected', reviewed_by = p_by, reviewed_at = now(), review_note = left(p_note, 500)
   where id = p_upload and status in ('analyzing', 'needs_review', 'failed');
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_status');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.agreement_upload_reject(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.agreement_upload_reject(uuid, uuid, text) to service_role;

-- 7. ביטול אחרי אישור: ההסכם מבוטל והבלעדיות המסומנת משתחררת
create or replace function public.agreement_upload_revoke(p_upload uuid, p_by uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u record;
begin
  select * into u from public.agreement_uploads where id = p_upload for update;
  if not found or u.status not in ('auto_approved', 'approved') then
    return jsonb_build_object('ok', false, 'error', 'bad_status');
  end if;
  update public.agreements
     set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now())
   where id = u.agreement_id and source = 'external';
  update public.property_exclusivities
     set released_at = now(), released_reason = 'revoked'
   where agreement_id = u.agreement_id and released_at is null;
  update public.agreement_uploads
     set status = 'revoked', reviewed_by = p_by, reviewed_at = now(), review_note = left(p_note, 500)
   where id = u.id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.agreement_upload_revoke(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.agreement_upload_revoke(uuid, uuid, text) to service_role;
