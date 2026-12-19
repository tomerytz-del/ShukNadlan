-- ============================================================================
-- תאריך אימות נפרד מתאריך פרסום (ב12, סעיפים 04/1 ו-04/2 במסמך הפערים)
-- ============================================================================
--
-- `created_at` הוא מתי המודעה נכנסה, `updated_at` מתי נערכה, `bumped_at` מתי
-- הוקפצה. "מתי בדקנו שהנכס עדיין זמין" לא נשמר בשום מקום: סוכן/ת שהתקשר/ה לבעלים
-- ושמע/ה שהנכס עדיין למכירה לא יכול/ה לסמן זאת, ותזכורת "מודעות שלא עודכנו מזמן"
-- יצאה על נכס שנבדק אתמול.
--
-- `properties.verified_at`: חותמת אחת, נקבעת בכפתור "אימתתי" בכרטיס הנכס.
--   * היא נכנסת לשעון "לא נגעו בו" (‏agent_reminder_findings, ‏propertyIsStale)
--     לצד `bumped_at` ו-`updated_at`.
--   * תאריך עתידי נחתך ל-now() בעדכון (בטריגר), כדי שלא ישתיק את התזכורת לתמיד.
--   * היא **אינה עריכה**: נוספה לעמודות המערכת של הטריגר, כך שסימון אימות לא
--     מזיז "עודכן לאחרונה" (אותו עיקרון של 20280203090000).
--   * היא לא מוצגת באתר ולא נשלחת ללקוחות: "אומת" בדף ציבורי הוא הבטחה לקונה, וזו
--     החלטה נפרדת. **אבל אין כאן הרשאה לפי עמודה:** כמו `updated_at` ו-`bumped_at`, מי
--     שקורא את `properties` ב-API יכול לקרוא אותה בנכס פעיל. זה כלל תצוגה, לא סוד.
--
-- שתי הפונקציות הן העתק מלא של מה שרץ (‏20280123090000 ו-20280203090000), פרט
-- לשינויים שלמעלה. אידמפוטנטית.
-- ============================================================================

alter table public.properties
  add column if not exists verified_at timestamptz;

comment on column public.properties.verified_at is
  'מתי הסוכן/ת אימת/ה שהנכס עדיין זמין (כפתור "אימתתי"). נכנס לשעון "לא נגעו בו", לא מזיז updated_at, ולא מוצג באתר ובלקוחות (אך קריא ב-API כמו שאר העמודות של נכס פעיל).';

create or replace function public.properties_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_system text[] := array[
    'updated_at',
    'geocode_attempted_at', 'geocode_attempts', 'geocode_error',
    'planning_attempted_at', 'planning_attempts', 'planning_error',
    'marketing_description_fingerprint', 'marketing_description_stale',
    'marketing_description_at', 'marketing_description_source',
    'street_key', 'building_project_id',
    'location_precision', 'location_radius_m',
    'video_poster_url', 'unpublished_origin', 'closure_archived_at',
    'license_hold_at', 'open_house_joined_at', 'verified_at'
  ];
begin
  -- אימות הוא "עכשיו או קודם": תאריך עתידי (דרך ה-API) היה משתיק את תזכורת
  -- "לא עודכנה" על הנכס לתמיד.
  if new.verified_at is not null and new.verified_at > pg_catalog.now() then
    new.verified_at := pg_catalog.now();
  end if;
  if pg_catalog.current_setting('app.keep_updated_at', true) = '1' then
    new.updated_at := old.updated_at;
    return new;
  end if;
  -- שכונה שהושלמה אוטומטית מריק אינה עריכה. שכונה שסוכן/ת בחר/ה בעצמו/ה היא עריכה,
  -- ולכן התנאי הוא הדגל של ההשלמה האוטומטית (כמו בטריגרי ההתראות) ולא רק "היה ריק".
  if old.neighborhood_id is null
     and pg_catalog.current_setting('app.neighborhood_autofill', true) = '1' then
    v_system := v_system || array['neighborhood_id'];
  end if;
  if (pg_catalog.to_jsonb(new) - v_system) = (pg_catalog.to_jsonb(old) - v_system) then
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
comment on function public.properties_touch_updated_at() is
  'טריגר על properties: מעדכן updated_at רק בעריכה. לא נוגע בה כש-app.keep_updated_at = 1, או כשרק עמודות שמערכת כותבת השתנו (גיאוקוד, תכנון, טביעת אצבע, מפתח רחוב, שכונה מריק, אימות). הסקיל new-migration.';
revoke all on function public.properties_touch_updated_at() from public, anon, authenticated;
grant execute on function public.properties_touch_updated_at() to service_role;

create or replace function public.agent_reminder_findings(p_agent_id uuid)
returns table (
  kind          text,
  title         text,
  body          text,
  action_acc    text,
  subject_count int,
  sort_order    int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with target as (
    -- סוכן/ת מחובר/ת רואה רק את עצמו/ה. current_agent_id ריק אצל
    -- משתמש/ת מחובר/ת שאינו/ה סוכן/ת מחזיר כלום: אחרת כל מזהה היה
    -- פותח את הספירות של כל הסוכנים. service_role הוא סבב התזכורות.
    -- מנהל/ת פלטפורמה בלי כרטיס סוכן/ת רשאי/ת לבקש מזהה. שאר המקרים
    -- יוצאים ריקים.
    select case
             when public.current_agent_id() = p_agent_id then p_agent_id
             when public.current_agent_id() is null
                  and coalesce(auth.role(), '') = 'service_role' then p_agent_id
             when public.current_agent_id() is null
                  and public.current_is_platform_admin() then p_agent_id
           end as id
  ),
  cfg as (
    select
      coalesce((select value::int from public.pricing_config
                 where key = 'agent_reminder_idle_days'), 7)    as idle_days,
      coalesce((select value::int from public.pricing_config
                 where key = 'agent_reminder_stale_days'), 60)   as stale_days,
      coalesce((select value::int from public.pricing_config
                 where key = 'agent_reminder_expiry_days'), 14)  as expiry_days,
      coalesce((select value::int from public.pricing_config
                 where key = 'agent_reminder_unpublished_days'), 7) as unpublished_days
  ),
  -- ספירה אחת על הנכסים הפעילים, ולא ארבע שאילתות נפרדות. אגרגט בלי
  -- ‏group by מחזיר תמיד שורה אחת, גם כשאין אף נכס — ולכן `agg` בטוחה
  -- לשימוש ישיר גם עבור סוכן/ת בלי נכסים בכלל.
  agg as (
    select
      count(*) filter (
        where coalesce(array_length(p.images, 1), 0) = 0
          and nullif(btrim(coalesce(p.marketing_image, '')), '') is null
      )::int as no_images,
      count(*) filter (
        where nullif(btrim(coalesce(p.video_url, '')), '') is null
          and nullif(btrim(coalesce(p.tour_3d_url, '')), '') is null
          and not p.has_virtual_tour
      )::int as no_video,
      count(*) filter (
        where greatest(coalesce(p.bumped_at, p.created_at),
                       coalesce(p.updated_at, p.created_at),
                       coalesce(p.verified_at, p.created_at))
              < now() - make_interval(days => (select stale_days from cfg))
      )::int as stale,
      count(*) filter (
        where p.listing_expires_at is not null
          and p.listing_expires_at >= current_date
          and p.listing_expires_at <= current_date + (select expiry_days from cfg)
      )::int as expiring,
      -- רחוב בלי מספר בית: בלי מספר אי אפשר לדעת את הנכס, והסיכה נשארת
      -- מקורבת - ולכן גם השכונה, והמודעה פחות נמצאת בחיפוש לפי אזור.
      count(*) filter (
        where nullif(btrim(coalesce(p.street, '')), '') is not null
          and nullif(btrim(coalesce(p.house_number, '')), '') is null
          -- קרקע אין לה מספר בית (אותו regex כמו LAND_TYPE_RE ב-crm.js)
          and coalesce(p.property_type, '') !~ 'מגרש|קרקע|נחל|משק|חקלא'
      )::int as no_house
      from public.properties p
     where p.agent_id = (select id from target)
       and p.status = 'active'
  ),
  -- לא בתוך agg: שם נספרים רק פעילים. הגיל הוא unpublished_at.
  -- license_hold_at הוא המתנה לרישיון. snooze ו-muted מוציאים נכס
  -- שהסוכן/ת ביקש/ה לא להזכיר עכשיו, או בכלל.
  waiting as (
    select count(*)::int as n,
           count(*) filter (where p.unpublished_origin = 'draft')::int as n_draft,
           count(*) filter (where p.unpublished_origin = 'taken_down')::int as n_down
      from public.properties p
     where p.agent_id = (select id from target)
       and p.status = 'unpublished'
       and p.license_hold_at is null
       and p.unpublished_at is not null
       and p.unpublished_at < now() - make_interval(days => (select unpublished_days from cfg))
       and not exists (
             select 1 from public.unpublished_reminder_snooze s
              where s.agent_id = p.agent_id
                and s.property_id = p.id
                and (s.muted or s.snooze_until > now())
           )
       and (
             p.unpublished_origin is distinct from 'taken_down'
             or not exists (
               select 1 from public.unpublished_nudge_log l
                where l.agent_id = p.agent_id
                  and not l.dry_run
                  and p.id = any(l.property_ids)
                  and l.created_at > now() - interval '30 days'
             )
           )
  ),
  -- מתי נכנס נכס בפעם האחרונה — בכל סטטוס, כי גם נכס שנכנס ונמכר מיד הוא
  -- עבודה שנעשתה, ולא היה נכון להזכיר "שבוע לא הכנסת נכסים" למי שהכניס/ה
  -- ומכר/ה באותו שבוע.
  activity as (
    select
      (select max(p.created_at) from public.properties p
        where p.agent_id = (select id from target))                      as last_property_at,
      (select m.created_at from public.agency_members m
        where m.id = (select id from target))                            as member_since
  ),
  ratio as (select public.video_uplift_ratio() as x)

  -- 5א. נכסים בלי תמונה. הראשון ברשימה כי הוא הכי יקר: מודעה בלי תמונה
  --     כמעט לא נפתחת, ולכן היא גם לא מייצרת ליד וגם תופסת מקום במדף.
  select 'missing_images'::text,
         'נכסים באוויר בלי תמונה'::text,
         case when g.no_images = 1
              then 'נכס פעיל אחד שלך עדיין בלי תמונה.'
              else g.no_images || ' נכסים פעילים שלך עדיין בלי תמונה.'
         end
         || ' מודעה בלי תמונה כמעט לא נפתחת - העלאת תמונה אחת מחזירה אותה למשחק.',
         'accProperties'::text,
         g.no_images,
         1
    from agg g
   where g.no_images > 0

  union all

  -- 5ב. תוקף ההתקשרות. שנייה בדחיפות, וזו התזכורת היחידה שיש לה תאריך קשה
  --     מבחוץ — ולכן גם היחידה שאי אפשר "לפצות עליה אחר כך".
  select 'expiring_listings'::text,
         'תוקף מודעה שעומד להיגמר'::text,
         case when g.expiring = 1
              then 'תוקף ההתקשרות על מודעה אחת שלך נגמר בתוך ' || c.expiry_days || ' ימים.'
              else 'תוקף ההתקשרות על ' || g.expiring || ' מהמודעות שלך נגמר בתוך ' || c.expiry_days || ' ימים.'
         end
         || ' מודעה שפג תוקפה יורדת מהמדפים - כדאי לחדש את ההתקשרות או לעדכן את התאריך.',
         'accProperties'::text,
         g.expiring,
         2
    from agg g cross join cfg c
   where g.expiring > 0

  union all

  -- 5ג. מודעות שלא נגעו בהן. ‏greatest על bumped_at, על updated_at ועל verified_at:
  --     הקפצה, עדכון תוכן ואימות שהנכס עדיין זמין הם כולם נגיעה, ואין טעם להזכיר
  --     על נכס שהוקפץ או אומת אתמול.
  select 'stale_listings'::text,
         'מודעות שלא עודכנו מזמן'::text,
         case when g.stale = 1
              then 'מודעה אחת שלך לא עודכנה, לא הוקפצה ולא אומתה מעל ' || c.stale_days || ' יום.'
              else g.stale || ' מהמודעות שלך לא עודכנו, לא הוקפצו ולא אומתו מעל ' || c.stale_days || ' יום.'
         end
         || ' עדכון מחיר, תמונה חדשה או הקפצה מחזירים אותן לראש המדף, וכפתור "אימתתי" מסמן שהנכס עדיין זמין.',
         'accProperties'::text,
         g.stale,
         3
    from agg g cross join cfg c
   where g.stale > 0

  union all

  -- 5ד. שתיקה. התזכורת היחידה שאינה על נכס מסוים אלא על היעדר פעילות, ולכן
  --     היא נמדדת מול **כל** נכס שנכנס אי פעם ולא רק מול הפעילים.
  --
  --     שני התנאים ולא אחד: גם הנכס האחרון וגם מועד ההצטרפות חייבים להיות
  --     מעבר לסף. בלי השני, חשבון שנפתח היום וקיבל נכסים בייבוא עם תאריך
  --     היסטורי היה מקבל תזכורת על שתיקה ביום הראשון שלו.
  select 'idle_listings'::text,
         'כבר זמן מה לא נכנס נכס חדש'::text,
         case
           when a.last_property_at is null
             then 'עדיין לא הכנסת נכס למערכת. הנכס הראשון הוא מה שמכניס אותך למדפים ולחיפוש באתר.'
           else 'הנכס האחרון שהכנסת נרשם לפני '
                || (extract(day from (now() - a.last_property_at)))::int || ' ימים. '
                || 'מדף הבית והחיפוש מציגים קודם את מה שטרי - מודעה חדשה מחזירה אותך לראש התור.'
         end,
         'accProperties'::text,
         null::int,
         4
    from activity a cross join cfg c
   where a.member_since is not null
     and a.member_since < now() - make_interval(days => c.idle_days)
     and coalesce(a.last_property_at, a.member_since) < now() - make_interval(days => c.idle_days)

  union all

  -- 5ה. סרטון וסיור. **תזכורת-תובנה ולא תזכורת-משימה**, ולכן היא חוזרת
  --     פעם בחודש בלבד (‏agent_reminder_kind_interval).
  --
  --     הנוסח נחתך לפי `video_uplift_ratio()`: יש מדגם — יוצא מספר; אין
  --     מדגם — יוצא משפט איכותני. אין כאן מספר ברירת מחדל שנשמע טוב.
  select 'video_opportunity'::text,
         'נכסים בלי סרטון או סיור'::text,
         'ל-' || g.no_video || ' מהנכסים הפעילים שלך אין סרטון ואין סיור וירטואלי. '
         || case
              when r.x is not null
                then 'בפלטפורמה, נכס עם סרטון או סיור מקבל פי ' || trim(to_char(r.x, 'FM999990.0'))
                     || ' צפיות מנכס בלעדיהם.'
              else 'סרטון מחזיק את הגולש/ת בדף זמן רב יותר, ומודעה עם סרטון מסומנת כך גם במדף וגם בשיתוף.'
            end,
         'accProperties'::text,
         g.no_video,
         5
    from agg g cross join ratio r
   where g.no_video > 0

  union all

  -- 5ו. לא באוויר מעבר לסף. כבוי עד gabriela_unpublished_digest_enabled,
  -- כדי שמיזוג לא יוסיף את זה לתזכורת הוואטסאפ הישנה. הפעמון הוא המסלול.
  select 'unpublished_listings'::text,
         'נכסים שלא באוויר'::text,
         case
           when w.n_draft = w.n and w.n = 1
             then 'טיוטה אחת שלך לא פורסמה כבר יותר מ-' || c.unpublished_days || ' ימים.'
           when w.n_draft = w.n
             then w.n || ' טיוטות שלך לא פורסמו כבר יותר מ-' || c.unpublished_days || ' ימים.'
           when w.n_down = w.n and w.n = 1
             then 'נכס אחד שלך ירד מפרסום לפני יותר מ-' || c.unpublished_days || ' ימים ועדיין לא חזר לאוויר.'
           when w.n_down = w.n
             then w.n || ' נכסים שלך ירדו מפרסום לפני יותר מ-' || c.unpublished_days || ' ימים ועדיין לא חזרו לאוויר.'
           when w.n_draft = 0 and w.n_down = 0
             then w.n || ' נכסים שלך לא באוויר כבר יותר מ-' || c.unpublished_days || ' ימים.'
           else w.n || ' נכסים שלך לא באוויר כבר יותר מ-' || c.unpublished_days
                || ' ימים. חלקם טיוטות שלא פורסמו, וחלקם ירדו מהמדף.'
         end
         || ' פרסום מחזיר אותם למדף ולחיפוש.',
         'accProperties'::text,
         w.n,
         6
    from waiting w cross join cfg c
   where w.n > 0
     and coalesce((select value::int from public.pricing_config
                    where key = 'gabriela_unpublished_digest_enabled'), 0) = 1

  union all

  -- 5ז. חסר מספר בית. נכס פעיל עם רחוב ובלי מספר: הסיכה על המפה מקורבת,
  --     והמערכת משייכת שכונה רק לסיכה מדויקת. השלמת המספר ממלאת את שניהם.
  select 'missing_house_number'::text,
         'נכסים בלי מספר בית'::text,
         case when g.no_house = 1
              then 'לנכס פעיל אחד שלך חסר מספר בית.'
              else 'ל-' || g.no_house || ' נכסים פעילים שלך חסר מספר בית.'
         end
         || ' עם מספר הבית הסיכה על המפה מדויקת והנכס נמצא גם בחיפוש לפי שכונה.',
         'accProperties'::text,
         g.no_house,
         7
    from agg g
   where g.no_house > 0;
$$;


alter function public.agent_reminder_findings(uuid) security definer;
alter function public.agent_reminder_findings(uuid) set search_path = '';
revoke all on function public.agent_reminder_findings(uuid) from public, anon;
grant execute on function public.agent_reminder_findings(uuid) to authenticated, service_role;

comment on function public.agent_reminder_findings(uuid) is
  'כל מה שיש להזכיר לסוכן/ת כרגע. unpublished_listings לפי unpublished_at, בלי רישיון ובלי snooze, ורק כש-gabriela_unpublished_digest_enabled=1. missing_house_number: נכס פעיל עם רחוב ובלי מספר בית.';


-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'property-verified',
  'כפתור "אימתתי" בכרטיס הנכס',
  E'התקשרתם לבעלים והנכס עדיין זמין? בכרטיס הנכס, בתפריט "עוד", לחצו "אימתתי". התאריך נשמר, והנכס לא ייספר כ"לא עודכן מזמן" בתזכורת.\n\n• הסימון אינו משנה את "עודכן לאחרונה"\n• התאריך לא מוצג באתר ולא ללקוחות',
  'all',
  'accProperties');
