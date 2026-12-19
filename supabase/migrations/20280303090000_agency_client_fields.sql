-- ============================================================================
-- שדות מותאמים למשרד בכרטיס לקוח/ה (ב11, סעיף 05/6)
--
-- משרד שרוצה שדה משלו ("מקור ההפניה", "יועץ משכנתאות", "בן/ת זוג מחליט/ה") כתב אותו
-- בהערות, ואי אפשר היה לסנן או לראות אותו במבט. עכשיו מנהל/ת המשרד מגדיר/ה עד 10 שדות
-- ללקוחות המשרד (טקסט, מספר או בחירה), הם מופיעים בטופס הלקוח/ה ובכרטיס, וההערכים
-- נכללים בחיפוש בקובץ הלקוחות.
--
--   * agency_client_fields: ההגדרה. כל חבר/ת משרד קורא/ת, רק מנהל/ת כותב/ת.
--   * agent_clients.custom_fields: jsonb {<מזהה שדה>: ערך}. טריגר מנקה ומאמת: מפתח של
--     שדה שאינו של המשרד נמחק, ערך לא תקין נדחה (custom_field_invalid).
--
-- לא נוגע בהתאמות (client_property_match): שדה מותאם אינו קריטריון חיפוש. אידמפוטנטית.
-- ============================================================================

create table if not exists public.agency_client_fields (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 40),
  kind        text not null check (kind in ('text', 'number', 'select')),
  options     text[] not null default '{}',
  active      boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  constraint agency_client_fields_select_options check (
    kind <> 'select' or (cardinality(options) between 2 and 20)
  )
);
create index if not exists agency_client_fields_agency_idx on public.agency_client_fields (agency_id, sort_order, created_at);

alter table public.agency_client_fields enable row level security;
revoke all on table public.agency_client_fields from public, anon, authenticated;
grant select, insert, update, delete on table public.agency_client_fields to authenticated;
grant all on table public.agency_client_fields to service_role;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agency_client_fields' and policyname = 'members read agency client fields') then
    create policy "members read agency client fields" on public.agency_client_fields
      for select to authenticated
      using (agency_id = public.current_agency_id());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agency_client_fields' and policyname = 'managers write agency client fields') then
    create policy "managers write agency client fields" on public.agency_client_fields
      for all to authenticated
      using (agency_id = public.current_agency_id() and public.current_member_role() = 'manager')
      with check (agency_id = public.current_agency_id() and public.current_member_role() = 'manager');
  end if;
end $$;

-- עד 10 שדות למשרד, ואפשרויות תקינות. בטריגר ולא ב-JS.
create or replace function public.agency_client_fields_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('agency_client_fields:' || new.agency_id::text, 0));
    if (select count(*) from public.agency_client_fields f where f.agency_id = new.agency_id) >= 10 then
      raise exception 'client_fields_limit' using errcode = 'P0001';
    end if;
  end if;
  if new.kind = 'select' and exists (
    select 1 from unnest(new.options) o where char_length(btrim(o)) not between 1 and 40
  ) then
    raise exception 'client_field_option_invalid' using errcode = 'P0001';
  end if;
  if new.kind <> 'select' then
    new.options := '{}';
  end if;
  return new;
end $$;

drop trigger if exists agency_client_fields_guard_trg on public.agency_client_fields;
create trigger agency_client_fields_guard_trg before insert or update on public.agency_client_fields
  for each row execute function public.agency_client_fields_guard();
revoke all on function public.agency_client_fields_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- הערכים בכרטיס הלקוח/ה
-- ---------------------------------------------------------------------------
alter table public.agent_clients add column if not exists custom_fields jsonb not null default '{}'::jsonb;

create or replace function public.agent_clients_custom_fields_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_in    jsonb := coalesce(new.custom_fields, '{}'::jsonb);
  v_out   jsonb := '{}'::jsonb;
  v_old   jsonb := case when tg_op = 'UPDATE' then coalesce(old.custom_fields, '{}'::jsonb) else '{}'::jsonb end;
  e       record;
  f       public.agency_client_fields;
  v_txt   text;
begin
  if jsonb_typeof(v_in) <> 'object' then
    raise exception 'custom_field_invalid' using errcode = 'P0001';
  end if;
  for e in select key, value from jsonb_each(v_in) loop
    if e.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      continue;
    end if;
    select * into f from public.agency_client_fields x
     where x.id = e.key::uuid and x.agency_id is not distinct from new.agency_id;
    -- שדה שאינו של המשרד נמחק. שדה שכובה נשמר רק אם הערך כבר היה בכרטיס.
    if not found or (not f.active and not (v_old ? e.key)) then
      continue;
    end if;
    if jsonb_typeof(e.value) = 'null' or btrim(e.value #>> '{}') = '' then
      continue;
    end if;
    v_txt := btrim(e.value #>> '{}');
    if f.kind = 'text' then
      if char_length(v_txt) > 200 then raise exception 'custom_field_invalid' using errcode = 'P0001'; end if;
      v_out := v_out || jsonb_build_object(e.key, v_txt);
    elsif f.kind = 'number' then
      begin
        v_out := v_out || jsonb_build_object(e.key, v_txt::numeric);
      exception when others then
        raise exception 'custom_field_invalid' using errcode = 'P0001';
      end;
    else
      if not (v_txt = any (f.options)) then raise exception 'custom_field_invalid' using errcode = 'P0001'; end if;
      v_out := v_out || jsonb_build_object(e.key, v_txt);
    end if;
  end loop;
  new.custom_fields := v_out;
  return new;
end $$;

drop trigger if exists agent_clients_custom_fields_guard_trg on public.agent_clients;
create trigger agent_clients_custom_fields_guard_trg before insert or update of custom_fields on public.agent_clients
  for each row execute function public.agent_clients_custom_fields_guard();
revoke all on function public.agent_clients_custom_fields_guard() from public, anon, authenticated;

comment on table public.agency_client_fields is
  'שדות שמנהל/ת משרד מגדיר/ה ללקוחות המשרד (ב11). הערכים ב-agent_clients.custom_fields, ומנוקים בטריגר.';

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'client-custom-fields',
  'שדות משלכם בכרטיס לקוח/ה',
  E'מנהל/ת המשרד יכול/ה להגדיר עד 10 שדות ללקוחות המשרד (טקסט, מספר או בחירה), למשל "מקור ההפניה" או "יועץ משכנתאות". בתפריט, תחת "עוד", "שדות לקוחות המשרד".\n\n• השדות מופיעים בטופס הלקוח/ה ובכרטיס, וההערכים נכללים בחיפוש בקובץ הלקוחות\n• שדה שכבו נשאר בכרטיסים שכבר מילאו אותו\n• זה לא משפיע על התאמת הנכסים',
  'all');
