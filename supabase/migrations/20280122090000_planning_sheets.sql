-- ============================================================================
-- דף מידע תכנוני של הוועדה: זכויות הבנייה שהסוכן/ת העלה/תה לדף /plan
--
-- ## למה
--
-- דף הבדיקה (/plan) יודע לומר איזו תוכנית חלה על חלקה, ולא כמה מותר לבנות
-- בה: האחוזים, התכסית וקווי הבניין כתובים בתקנון, ואין להם מקור פתוח שמכונה
-- קוראת. המקור היחיד שכן נושא אותם בשורות קבועות הוא "דף מידע תכנוני" שהוועדה
-- המקומית מפיקה לפי סעיף 119א. הסוכן/ת מפיק/ה אותו באתר העירייה ומעלה אותו
-- לדף; הדפדפן קורא את הטקסט (assets/planning-sheet-core.js) ושולח לכאן את
-- השדות שחולצו. הקובץ עצמו אינו עולה ואינו נשמר.
--
-- ## מה נשמר
--
-- שורה אחת לסוכן/ת ולחלקה (החלטת תומר, 7.12.2026: הדף נשמר לשימוש חוזר של
-- אותו/ה סוכן/ת). קישור חדש לאותה חלקה מציג את הזכויות בלי העלאה נוספת, ודף
-- חדש מחליף את הקודם. לצדן השטח הבנוי שהסוכן/ת הזין/ה מההיתר (עיקרי ושירות),
-- כדי שהחישוב "כמה נשאר" לא יתאפס בכל פתיחה. ריק אינו אפס: בלי שטח בנוי אין
-- "נשאר".
--
-- **אין כאן שמות או טלפונים של עובדי הוועדה.** הליבה חותכת את הדף לפני "פרטי
-- עורך המידע", ו-planning-link/sheet.ts מעבירה רק רשימה סגורה של שדות.
--
-- ## ההרשאות
--
-- כמו planning_links: הטבלה והפונקציות ל-service_role בלבד. הדף מדבר רק עם
-- planning-link, והקישור הוא ההרשאה. הפונקציה בודקת שהדף שייך לחלקה של
-- הקישור (גוש, ואחת מחלקות המגרש) - דף של חלקה אחרת אינו נשמר.
--
-- ## ומחיקת חשבון
--
-- erase_agent_account משאירה את שורת agency_members בלי פרטים, ולכן
-- on delete cascade לבדו אינו מספיק: המחיקה נוספת לפונקציה עצמה, בסוף הקובץ.
-- הדפים אינם תלויים בקישורים - קישור פג אחרי 7 ימים, והדף נשאר לקישור הבא.
-- ============================================================================

create table if not exists public.planning_sheets (
  id            uuid        primary key default gen_random_uuid(),
  agent_id      uuid        not null references public.agency_members(id) on delete cascade,
  gush          text        not null,
  helka         text        not null,
  sheet         jsonb       not null,
  built_main    numeric,
  built_service numeric,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.planning_sheets'::regclass
                    and conname = 'planning_sheets_parcel_chk') then
    alter table public.planning_sheets add constraint planning_sheets_parcel_chk
      check (gush ~ '^\d{1,7}$' and helka ~ '^\d{1,5}$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.planning_sheets'::regclass
                    and conname = 'planning_sheets_sheet_chk') then
    alter table public.planning_sheets add constraint planning_sheets_sheet_chk
      check (jsonb_typeof(sheet) = 'object' and length(sheet::text) < 20000);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.planning_sheets'::regclass
                    and conname = 'planning_sheets_built_chk') then
    alter table public.planning_sheets add constraint planning_sheets_built_chk
      check ((built_main is null or built_main between 0 and 1000000)
         and (built_service is null or built_service between 0 and 1000000));
  end if;
end $$;

create unique index if not exists planning_sheets_agent_parcel_uidx
  on public.planning_sheets (agent_id, gush, helka);

comment on table public.planning_sheets is
  'זכויות בנייה שחולצו מדף מידע תכנוני שסוכן/ת העלה/תה ל-/plan. שורה לסוכן/ת ולחלקה. רק דרך planning_link_sheet. docs/govmap.md.';

alter table public.planning_sheets enable row level security;
revoke all on table public.planning_sheets from public, anon, authenticated;
grant select, insert, update, delete on table public.planning_sheets to service_role;

-- ---------------------------------------------------------------------------
-- החלקה של קישור: מה שגבריאלה ביקשה (גוש וחלקה), או מה שהדף מצא לכתובת.
-- פנימית. ‏null בשני השדות = הקישור עוד לא יודע חלקה.
-- ‏result->>'gush' / 'helka' הם הסיכום ש-planning-link/summary.ts שומרת;
-- scripts/planning_link_test.ts מוודא שהם שם, במפתחות האלה וכספרות.
-- ---------------------------------------------------------------------------
create or replace function public._planning_link_parcel(p_link public.planning_links,
                                                        out gush text, out helka text)
language sql
immutable
set search_path to ''
as $$
  select case when g ~ '^\d{1,7}$' and h ~ '^\d{1,5}$' then g end,
         case when g ~ '^\d{1,7}$' and h ~ '^\d{1,5}$' then h end
    -- בלי אפסים מובילים: הקישור שומר את מה שהוקלד ("016658"), והדף שהועלה נושא
    -- מספר (16658). השוואת טקסט ביניהם הייתה דוחה את הדף הנכון כ"חלקה אחרת".
    from (select ltrim(coalesce(nullif(p_link.gush, ''), p_link.result->>'gush', ''), '0')  as g,
                 ltrim(coalesce(nullif(p_link.helka, ''), p_link.result->>'helka', ''), '0') as h) t;
$$;

revoke all on function public._planning_link_parcel(public.planning_links) from public, anon, authenticated;
grant execute on function public._planning_link_parcel(public.planning_links) to service_role;

-- ---------------------------------------------------------------------------
-- קריאה - הדף, בפתיחה ואחרי שהבדיקה הסתיימה. ‏null = אין קישור, אין חלקה,
-- או שהסוכן/ת עוד לא העלה/תה דף לחלקה הזו.
-- ---------------------------------------------------------------------------
create or replace function public.planning_link_sheet_get(p_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v public.planning_links;
  p record;
  s public.planning_sheets;
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into v from public.planning_links l where l.id = p_id and l.expires_at > now();
  if v.id is null then return null; end if;
  select * into p from public._planning_link_parcel(v);
  if p.gush is null then return null; end if;
  select * into s from public.planning_sheets t
   where t.agent_id = v.agent_id and t.gush = p.gush and t.helka = p.helka;
  if s.id is null then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'sheet', s.sheet, 'built_main', s.built_main, 'built_service', s.built_service,
    'saved_at', to_char(s.updated_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')));
end;
$$;

comment on function public.planning_link_sheet_get(text) is
  'הדף השמור של הסוכן/ת לחלקה של הקישור, או null. רק דרך planning-link.';

revoke all on function public.planning_link_sheet_get(text) from public, anon, authenticated;
grant execute on function public.planning_link_sheet_get(text) to service_role;

-- ---------------------------------------------------------------------------
-- שמירה - הדף, דרך planning-link. מחזירה { status }:
--   saved        נשמר (או הוחלף)
--   no_parcel    הקישור עוד לא יודע חלקה - הבדיקה לא הסתיימה או לא מצאה
--   mismatch     הדף של חלקה אחרת (מוחזרים גם הגוש והחלקות שבדף)
--   no_sheet     נשלח רק שטח בנוי, ואין דף שמור לעדכן
--   bad_sheet    הרשומה אינה במבנה שהליבה מפיקה
-- ‏null = אין קישור כזה או שפג.
--
-- ‏p_sheet null = מעדכנים רק את השטח הבנוי. ‏p_built הוא { main, service };
-- מפתח שחסר בו אינו נוגע בערך השמור, ו-null מפורש מוחק אותו.
-- ---------------------------------------------------------------------------
create or replace function public.planning_link_sheet(p_id text, p_sheet jsonb, p_built jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v        public.planning_links;
  p        record;
  v_land   jsonb;
  v_main   numeric;
  v_serv   numeric;
  v_set_m  boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'main';
  v_set_s  boolean := jsonb_typeof(p_built) = 'object' and p_built ? 'service';
  v_n      int;
begin
  if coalesce(p_id, '') !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into v from public.planning_links l where l.id = p_id and l.expires_at > now() for update;
  if v.id is null then return null; end if;
  select * into p from public._planning_link_parcel(v);
  if p.gush is null then return jsonb_build_object('status', 'no_parcel'); end if;

  if v_set_m and jsonb_typeof(p_built->'main') = 'number' then v_main := (p_built->>'main')::numeric; end if;
  if v_set_s and jsonb_typeof(p_built->'service') = 'number' then v_serv := (p_built->>'service')::numeric; end if;
  if v_main not between 0 and 1000000 or v_serv not between 0 and 1000000 then
    return jsonb_build_object('status', 'bad_sheet');
  end if;

  if p_sheet is null or jsonb_typeof(p_sheet) = 'null' then
    update public.planning_sheets t
       set built_main    = case when v_set_m then v_main else t.built_main end,
           built_service = case when v_set_s then v_serv else t.built_service end,
           updated_at = now()
     where t.agent_id = v.agent_id and t.gush = p.gush and t.helka = p.helka;
    get diagnostics v_n = row_count;
    return jsonb_build_object('status', case when v_n > 0 then 'saved' else 'no_sheet' end);
  end if;

  v_land := p_sheet->'land';
  -- ‏is distinct from ולא <>: מפתח שחסר נותן null, ו-null <> 'array' אינו true.
  if jsonb_typeof(p_sheet) <> 'object' or length(p_sheet::text) >= 20000
     or jsonb_typeof(v_land) is distinct from 'object'
     or jsonb_typeof(v_land->'parcels') is distinct from 'array'
     or jsonb_typeof(p_sheet->'rights') is distinct from 'object' then
    return jsonb_build_object('status', 'bad_sheet');
  end if;

  -- הדף שייך לחלקה? מגרש יכול לכלול כמה חלקות, ודי שאחת מהן היא שלנו.
  if coalesce(v_land->>'gush', '') <> p.gush
     or not exists (select 1 from jsonb_array_elements_text(v_land->'parcels') e where e = p.helka) then
    return jsonb_build_object('status', 'mismatch',
      'sheet_gush', left(v_land->>'gush', 7), 'sheet_parcels', v_land->'parcels');
  end if;

  insert into public.planning_sheets as t (agent_id, gush, helka, sheet, built_main, built_service)
  values (v.agent_id, p.gush, p.helka, p_sheet, v_main, v_serv)
  on conflict (agent_id, gush, helka) do update set
    sheet = excluded.sheet,
    built_main    = case when v_set_m then excluded.built_main else t.built_main end,
    built_service = case when v_set_s then excluded.built_service else t.built_service end,
    updated_at = now();
  return jsonb_build_object('status', 'saved');
end;
$$;

comment on function public.planning_link_sheet(text, jsonb, jsonb) is
  'שמירת זכויות בנייה מדף מידע תכנוני לחלקה של הקישור, אחרי בדיקה שהדף שייך לה. רק דרך planning-link.';

revoke all on function public.planning_link_sheet(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.planning_link_sheet(text, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- מחיקת חשבון: הדפים נמחקים עם שאר מה שנאסף בשביל הסוכן/ת.
--
-- הגוף הוא העתק מדויק של erase_agent_account מ-20271105160000 (ה-md5 של
-- prosrc בפרודקשן זהה לזה של הקובץ, נבדק ב-7.12.2026), ועוד שורה אחת:
-- המחיקה מ-planning_sheets, מיד אחרי planning_links.
-- ---------------------------------------------------------------------------
create or replace function public.erase_agent_account(p_agent_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
  v_lines  jsonb;
  v_clients int := 0;
begin
  select * into v_member from public.agency_members where id = p_agent_id for update;
  if not found then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  -- מוחקים רק אחרי סגירה: היא זו שפותחת את ההחזר ומורידה את המודעות.
  if v_member.closed_at is null then
    return jsonb_build_object('error', 'not_closed');
  end if;
  if v_member.erased_at is not null then
    return jsonb_build_object('success', true, 'already_erased', true, 'user_id', null, 'lines', '[]'::jsonb);
  end if;

  -- המספרים הווירטואליים: מסומנים כמשוחררים כאן, ו-close-account מוחק/ת
  -- אותם ב-Twilio לפי הרשימה. הסיומת מפנה את ה-unique (כמו lines-release).
  with rel as (
    update public.agent_phone_lines
       set status = 'released', active = false, released_at = now(),
           twilio_number = twilio_number || '#released-' || left(id::text, 8)
     where agent_id = p_agent_id and status <> 'released'
    returning id, twilio_sid
  )
  select coalesce(jsonb_agg(jsonb_build_object('line_id', id, 'twilio_sid', twilio_sid)), '[]'::jsonb)
    into v_lines from rel;

  -- החידוש בכרטיס: מבוטל, והאסימון של הכרטיס נמחק.
  update public.billing_subscriptions
     set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now()),
         card_token = null, contact_email = null, next_retry_at = null,
         last_error = 'account_deleted', updated_at = now()
   where agent_id = p_agent_id;

  -- הכרטיסים הפרטיים של הלקוחות. כרטיס ששותף עם המשרד או הרשת נשאר שם.
  with gone as (
    delete from public.agent_clients
     where agent_id = p_agent_id and coalesce(share_level, 'private') = 'private'
    returning 1
  )
  select count(*) into v_clients from gone;

  -- מה שנאסף בשביל הסוכן/ת עצמו/ה: יומן, יומן Google, השיחה עם גבריאלה,
  -- המנטור, קישורים ששלח/ה, מועדפים, יעדים והתראות.
  delete from public.client_showcases          where agent_id = p_agent_id;
  delete from public.agent_agenda_items        where agent_id = p_agent_id;
  delete from public.agent_calendar_secrets    where agent_id = p_agent_id;
  delete from public.agent_calendar_connections where agent_id = p_agent_id;
  delete from public.agent_email_intake        where agent_id = p_agent_id;
  delete from public.whatsapp_conversations    where agent_id = p_agent_id;
  delete from public.whatsapp_pending_actions  where agent_id = p_agent_id;
  delete from public.coach_preferences         where agent_id = p_agent_id;
  delete from public.coach_questions           where agent_id = p_agent_id;
  delete from public.agent_coach_summaries     where agent_id = p_agent_id;
  delete from public.property_bookmarks        where agent_id = p_agent_id;
  delete from public.agent_targets             where agent_id = p_agent_id;
  delete from public.agent_search_misses       where agent_id = p_agent_id;
  delete from public.wa_share_links            where agent_id = p_agent_id;
  delete from public.cma_links                 where agent_id = p_agent_id;
  delete from public.planning_links            where agent_id = p_agent_id;
  delete from public.planning_sheets           where agent_id = p_agent_id;
  delete from public.notifications             where agent_id = p_agent_id;

  -- הודעות הוואטסאפ: השורה נשארת לספירות (כמו whatsapp_bodies), התוכן לא.
  update public.whatsapp_messages set body = null, media_url = null
   where agent_id = p_agent_id and (body is not null or media_url is not null);

  if v_member.user_id is not null then
    delete from public.app_push_devices where user_id = v_member.user_id;
  end if;
  if v_member.email is not null and btrim(v_member.email) <> '' then
    delete from public.newsletter_subscribers where lower(email) = lower(btrim(v_member.email));
  end if;

  -- השורה עצמה נשארת (חיובים, חשבוניות והסכמים מפנים אליה), בלי פרט מזהה.
  update public.agency_members
     set display_name = 'חשבון שנמחק',
         slug = 'deleted-' || left(id::text, 8),
         user_id = null,
         email = null, phone = null,
         bio = null, photo_url = null, cover_url = null, gallery = '[]'::jsonb,
         credentials = null, service_area = null, specialties = null,
         years_experience = null, gender = null,
         id_number = null, id_number_enc = null, id_number_last4 = null,
         instagram_handle = null, facebook_url = null,
         social_tag_consent = false, social_tag_consent_at = null,
         payment_token_id = null, subscription_id = null,
         active = false,
         erased_at = now(),
         updated_at = now()
   where id = p_agent_id;

  return jsonb_build_object(
    'success', true,
    'user_id', v_member.user_id,
    'lines', v_lines,
    'private_clients_deleted', v_clients
  );
end;
$$;
revoke all on function public.erase_agent_account(uuid) from public, anon, authenticated;
grant execute on function public.erase_agent_account(uuid) to service_role;
