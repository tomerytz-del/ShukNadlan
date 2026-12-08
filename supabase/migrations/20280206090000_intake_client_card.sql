-- ב2: טופס הדרישות בדף הסוכן/ת הופך לכרטיס לקוח/ה.
-- עד היום האשף "מחפשים נכס" בדף הסוכן/ת שמר חיפוש ושייך אותו לסוכן/ת (saved_searches,
-- sold_to_agent_id), אבל בקובץ הלקוחות שלו/ה לא היה כלום: לא כרטיס, לא התאמות ולא התראה.
-- saved-search-intake קורא עכשיו ל-client_from_saved_search אחרי השמירה.

-- מקור חדש לכרטיס. ה-check נוצר מחדש עם הרשימה המלאה (הוספת ערך בלבד).
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'agent_clients_lead_source_check') then
    alter table public.agent_clients drop constraint agent_clients_lead_source_check;
  end if;
  alter table public.agent_clients add constraint agent_clients_lead_source_check
    check (lead_source is null or lead_source in ('social','yad2','sign','referral','other','intake_form'));
end $$;

comment on column public.agent_clients.lead_source is
  'מקור הגעה: social = פייסבוק/אינסטגרם · yad2 = יד 2 · sign = שלט על נכס · referral = המלצה/לקוח חוזר · intake_form = טופס דרישות בדף הסוכן/ת · other = אחר. null = לא ידוע.';

-- כרטיס לקוח/ה מחיפוש ששויך לסוכן/ת. נקראת רק מ-saved-search-intake (service_role).
-- שלושה כללים שאי אפשר לוותר עליהם:
--   1. רק בהסכמה מפורשת ליצירת קשר (אותו תנאי ששייך את החיפוש לסוכן/ת).
--   2. אותו טלפון אצל אותו/ה סוכן/ת (כרטיס שאינו סגור) אינו כרטיס שני: מחזירים את הקיים.
--      ההתראה נכתבת רק על כרטיס חדש.
--   3. שכונה נכנסת לכרטיס רק כשנבחרה אחת: כרטיס מסנן לפי שכונה אחת, ובחירה של
--      כמה שכונות הייתה מצמצמת התאמות בשקט.
-- כרטיס עם דרישות בלבד: האשף דוחה חיפוש בלי קריטריון, ולכן הכרטיס לא "מתאים לכל נכס".
create or replace function public.client_from_saved_search(p_search_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s        public.saved_searches%rowtype;
  v_agent  public.agency_members%rowtype;
  v_exist  uuid;
  v_client uuid;
  v_hood   uuid;
  v_what   text;
begin
  select * into s from public.saved_searches where id = p_search_id;
  if not found then
    return jsonb_build_object('created', false, 'reason', 'not_found');
  end if;
  if s.sold_to_agent_id is null or coalesce(s.consent_agent_contact, false) is not true then
    return jsonb_build_object('created', false, 'reason', 'not_assigned');
  end if;

  select * into v_agent from public.agency_members m where m.id = s.sold_to_agent_id;
  if not found then
    return jsonb_build_object('created', false, 'reason', 'no_agent');
  end if;

  if s.phone_e164 is not null then
    select c.id into v_exist
      from public.agent_clients c
     where c.agent_id = v_agent.id
       and c.status <> 'closed'
       and public.normalize_msisdn(c.phone) = s.phone_e164
     order by c.created_at
     limit 1;
    if v_exist is not null then
      -- לקוח/ה שחזר/ה וממלא/ת שוב: הכרטיס הקיים לא נערך (הדרישות שלו/ה הן של הסוכן/ת),
      -- אבל הסוכן/ת חייב/ת לדעת שהוא/היא חזר/ה, והחיפוש החדש נשמר לצד הליד.
      insert into public.notifications (agent_id, type, title, body, related_client_id, suppress_push)
      values (
        v_agent.id, 'new_lead',
        'לקוח/ה קיים/ת מילא/ה שוב את הטופס: ' || s.full_name,
        'הדרישות החדשות נשמרו בחיפוש. הכרטיס הקיים לא שונה, כדאי לעדכן אותו אם משהו השתנה',
        v_exist, false);
      return jsonb_build_object('created', false, 'reason', 'existing', 'client_id', v_exist);
    end if;
  end if;

  if coalesce(array_length(s.neighborhood_ids, 1), 0) = 1 then
    v_hood := s.neighborhood_ids[1];
  end if;

  insert into public.agent_clients (
    agent_id, agency_id, full_name, phone, email, notes,
    deal_type, category, property_types, cities,
    min_price, max_price, min_rooms, max_rooms, min_size_sqm, max_size_sqm, max_floor,
    required_features, neighborhood_id, lead_source, client_kind, status
  ) values (
    v_agent.id, v_agent.agency_id, s.full_name, s.phone, s.email,
    nullif(btrim(concat_ws(E'\n', s.label, s.free_text)), ''),
    s.deal_type, s.category, coalesce(s.property_types, '{}'), coalesce(s.cities, '{}'),
    s.min_price, s.max_price, s.min_rooms, s.max_rooms, s.min_size_sqm, s.max_size_sqm, s.max_floor,
    coalesce(s.required_features, '{}'), v_hood, 'intake_form', 'seeker', 'active'
  )
  returning id into v_client;

  v_what := concat_ws(' · ',
    case s.deal_type when 'rent' then 'להשכרה' else 'למכירה' end,
    nullif(s.cities[1], ''),
    case when s.max_price is not null then 'עד ₪' || to_char(s.max_price, 'FM999,999,999') end);

  -- new_lead ולא סוג חדש: אדם מחכה לתשובה, וזה כבר סוג עדיפות בוואטסאפ ובפעמון.
  -- הקישור הוא ללקוח/ה (related_client_id), לא לרשימת הלידים.
  insert into public.notifications (agent_id, type, title, body, related_client_id, suppress_push)
  values (
    v_agent.id, 'new_lead',
    'מחפש/ת חדש/ה מהטופס שלך: ' || s.full_name,
    v_what || ' · נפתח כרטיס לקוח/ה עם הדרישות',
    v_client, false
  );

  return jsonb_build_object('created', true, 'client_id', v_client);
end $$;
comment on function public.client_from_saved_search(uuid) is
  'כרטיס לקוח/ה (lead_source = intake_form) והתראה new_lead עם related_client_id, מחיפוש ששויך לסוכן/ת בטופס שבדף שלו/ה. כפילות לפי טלפון מחזירה את הקיים. docs/client-matching.md';
revoke all on function public.client_from_saved_search(uuid) from public, anon, authenticated;
grant execute on function public.client_from_saved_search(uuid) to service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'intake-form-client-card',
  'מי שממלא את טופס "מחפשים נכס" בדף שלך נכנס/ת לקובץ הלקוחות',
  E'עד היום מי שמילא את הטופס בדף הסוכן/ת שלך ונתן/ה הסכמה לקשר נשמר/ה כחיפוש, ולא כלקוח/ה.\n\nמעכשיו נפתח לו/ה כרטיס לקוח/ה עם הדרישות (עיר, תקציב, חדרים, מאפיינים), מקור "טופס דרישות", ומתחילות ההתאמות. תקבלו התראה שמובילה ישר לכרטיס.\n\n• אותו טלפון שכבר אצלכם בקובץ לא נפתח פעם שנייה\n• בכרטיס הלקוחות יש כפתור "קישור לטופס דרישות" להעתקה ושליחה בוואטסאפ',
  'all',
  'accClients');
