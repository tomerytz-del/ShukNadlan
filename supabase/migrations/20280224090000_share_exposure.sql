-- ============================================================================
-- שיתוף חלקי של נכס (ב6, סעיף 05/1 במסמך הפערים)
-- ============================================================================
--
-- `share_level` קובע **מי** רואה את הנכס. כאן נקבע **מה**: לנכס בשת"פ יש עכשיו
-- רמת חשיפה. `full` (ברירת המחדל, כמו היום) מעביר לשותפים את מספר הבית ואת
-- התמונות. `partial` מעביר רחוב, שכונה, מחיר ומפרט, **בלי מספר בית ובלי
-- תמונות**: מי ששומר/ת על הלקוח/ה שלו/ה עד שיש קונה רציני לא מוסר/ת את מה
-- שמאפשר לעקוף אותו/ה.
--
-- מה נחתך: `shared_properties_for_me` ("נכסים ששותפו איתי" ב-CRM), שתי פונקציות
-- ההתאמות ללקוח/ה (`match_properties_for_client`, `agent_client_matches`), ותוצאות
-- החיפוש של גבריאלה בנכס מקור `shared` (בקוד, `agent.ts`). מה שלא נחתך, בכוונה:
-- המיניסייט של הלקוח/ה, שגם כך אינו מציג מספר בית ומסנן תמונות עם לוגו.
-- **זה כלל תצוגה בין סוכנים, לא הרשאת גישה:** נכס פעיל גלוי לכל סוכן/ת ולציבור
-- (תמונות בדף הנכס), ו-RLS על `properties` לא משתנה. מספר בית בכותרת או בתיאור
-- נשאר; בחיפוש של גבריאלה הוא נמחק מהכותרת של נכס חלקי. הרמה נשמרת גם אחרי
-- "ביטול שת״פ" והפצה חוזרת.
-- פרטי הקשר של הסוכן/ת האחראי/ת נשארים, וההתאמות ללקוחות לא תלויות בחשיפה.
--
-- ה-view: שתי העמודות הקיימות (`house_number`, `images`) מוחלפות ב-`case` על
-- אותו שם וטיפוס, ועמודה חדשה `share_exposure` **בסוף** (create or replace
-- view לא מקבל עמודה באמצע). שאר ההגדרה כפי שהיא בפרודקשן
-- (‏pg_get_viewdef, 9.12.2026; ‏20270721090000). ההרשאות נשמרות. אידמפוטנטית.
-- ============================================================================

alter table public.properties
  add column if not exists share_exposure text not null default 'full';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'properties_share_exposure_check'
       and conrelid = 'public.properties'::regclass
  ) then
    alter table public.properties
      add constraint properties_share_exposure_check
      check (share_exposure in ('full', 'partial'));
  end if;
end $$;

comment on column public.properties.share_exposure is
  'מה שותפי השת"פ רואים: full = גם מספר בית ותמונות (ברירת מחדל), partial = בלעדיהם. נחתך ב-shared_properties_for_me ובחיפוש של גבריאלה (source = shared). המיניסייט של הלקוח/ה לא תלוי בו.';

create or replace view public.shared_properties_for_me as
 select ps.id as share_id,
    ps.created_at as shared_at,
    ps.owner_agency_id,
    oa.name as owner_agency_name,
    oa.logo_url as owner_agency_logo,
    ps.owner_agent_id,
    om.display_name as owner_agent_name,
    om.phone as owner_agent_phone,
    p.id as property_id,
    p.title,
    p.price,
    p.deal_type,
    p.category,
    p.property_type,
    p.rooms,
    p.floor,
    p.size_sqm,
    p.city,
    p.street,
    case when p.share_exposure = 'partial' then null else p.house_number end as house_number,
    p.features,
    p.condition,
    case when p.share_exposure = 'partial' then '{}'::text[] else p.images end as images,
    p.created_at as property_created_at,
    public.agent_share_fit(public.current_agent_id(), p.category, p.city_id) as fits_me,
    p.neighborhood_id,
    p.sales_area,
    p.mamad_location,
    p.share_exposure
   from public.property_shares ps
     join public.properties p on p.id = ps.property_id
     join public.agencies oa on oa.id = ps.owner_agency_id
     left join public.agency_members om on om.id = ps.owner_agent_id
  where ps.shared_with_agency_id = public.current_agency_id() and p.status = 'active';

-- ============================================================================
-- שתי הפונקציות שמחזירות לסוכן/ת את ההתאמות ללקוח/ה (מגירת ההתאמות ב-CRM וגבריאלה)
-- ============================================================================
-- שתיהן קוראות נכסי שת"פ מ-`property_shares` ב-`security definer`, ולכן ה-view
-- לא מכסה אותן. כל אחת מוחקת מספר בית (והראשונה גם תמונות) בשורה שמקורה
-- `shared` ושחשיפתה `partial`. נכס של הסוכן/ת או של המשרד לא נחתך. ההגדרה היא
-- העתק מלא של מה שרץ בפרודקשן (‏pg_get_functiondef, 9.12.2026), פרט לשתי
-- העמודות. החתימות והטיפוסים לא השתנו, ולכן ההרשאות נשמרות.

create or replace function public.agent_client_matches(p_agent_id uuid, p_client_id uuid, p_limit integer default 10, p_waive_features text[] default '{}'::text[])
 returns table(property_id uuid, source text, score integer, reasons text[], missing_features text[], title text, price numeric, deal_type text, property_type text, rooms numeric, floor integer, size_sqm numeric, city text, street text, house_number text, listing_agent_name text, listing_agent_phone text)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_agent  public.agency_members%rowtype;
  v_client public.agent_clients%rowtype;
  v_cap    int := least(greatest(coalesce(p_limit, 10), 1), 30);
begin
  select * into v_agent from public.agency_members
   where id = p_agent_id and active = true;
  if not found or v_agent.agency_id is null then
    return;
  end if;

  -- הלקוח/ה חייב/ת להיות של הסוכן/ת. זה השער שמחליף כאן את ה-RLS.
  select * into v_client from public.agent_clients
   where id = p_client_id and agent_id = v_agent.id;
  if not found then
    return;
  end if;

  return query
  with pool as (
    select p.id as pid,
           case when p.agent_id = v_agent.id then 'own' else 'agency' end as src
      from public.properties p
     where p.agency_id = v_agent.agency_id
    union all
    select ps.property_id, 'shared'
      from public.property_shares ps
     where ps.shared_with_agency_id = v_agent.agency_id
  )
  select
    p.id, pool.src, m.score, m.reasons, m.missing_features,
    p.title, p.price, p.deal_type, p.property_type,
    p.rooms::numeric, p.floor::int, p.size_sqm::numeric,
    p.city, p.street,
    case when pool.src = 'shared' and p.share_exposure = 'partial' then null else p.house_number end,
    case when p.agent_id = v_agent.id then null else mem.display_name end,
    case when p.agent_id = v_agent.id then null else mem.phone end
    from pool
    join public.properties p on p.id = pool.pid
    cross join lateral public.client_property_match(v_client, p, coalesce(p_waive_features, '{}')) m
    left join public.agency_members mem on mem.id = p.agent_id
   where m.score >= 50
   order by m.score desc, p.is_promoted desc, p.created_at desc
   limit v_cap;
end;
$function$;

create or replace function public.match_properties_for_client(p_client_id uuid)
 returns table(property_id uuid, source text, score integer, reasons text[], missing_features text[], title text, price numeric, deal_type text, property_type text, rooms numeric, floor integer, size_sqm numeric, city text, street text, house_number text, images text[], is_promoted boolean, listing_agency_id uuid, listing_agency_name text, listing_agent_name text, listing_agent_phone text, created_at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_agent  public.agency_members%rowtype;
  v_client public.agent_clients%rowtype;
begin
  select * into v_agent from public.agency_members
   where user_id = (select auth.uid()) and active = true;
  if not found or v_agent.agency_id is null then
    return;
  end if;

  select * into v_client from public.agent_clients
   where id = p_client_id and agent_id = v_agent.id;
  if not found then
    return;
  end if;

  return query
  with pool as (
    select p.id as pid,
           case when p.agent_id = v_agent.id then 'own' else 'agency' end as src
      from public.properties p
     where p.agency_id = v_agent.agency_id
    union all
    select ps.property_id, 'shared'
      from public.property_shares ps
     where ps.shared_with_agency_id = v_agent.agency_id
  )
  select
    p.id, pool.src, m.score, m.reasons, m.missing_features,
    p.title, p.price, p.deal_type, p.property_type,
    p.rooms::numeric, p.floor::int, p.size_sqm::numeric,
    p.city, p.street,
    case when pool.src = 'shared' and p.share_exposure = 'partial' then null else p.house_number end,
    case when pool.src = 'shared' and p.share_exposure = 'partial' then '{}'::text[] else p.images end,
    p.is_promoted,
    p.agency_id, a.name, mem.display_name, mem.phone, p.created_at
    from pool
    join public.properties p on p.id = pool.pid
    cross join lateral public.client_property_match(v_client, p) m
    left join public.agencies a         on a.id = p.agency_id
    left join public.agency_members mem on mem.id = p.agent_id
   where m.score >= 50
   order by m.score desc, p.is_promoted desc, p.created_at desc
   limit 60;
end;
$function$;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'share-exposure',
  'שת״פ בלי מספר בית ותמונות',
  E'בנכס שפתוח לשת״פ יש עכשיו כפתור "חשיפה בשת״פ". בחשיפה חלקית השותפים רואים רחוב, שכונה, מחיר ומפרט, בלי מספר בית ובלי תמונות.\n\n• ברירת המחדל לא השתנתה: חשיפה מלאה\n• החשיפה החלקית חלה גם בחיפוש של גבריאלה אצל השותפים\n• אפשר לחזור לחשיפה מלאה בכל רגע',
  'all',
  'accProperties');
