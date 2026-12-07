-- supabase/migrations/20280123090000_reminder_missing_house_number.sql
-- תזכורת "חסר מספר בית": נכס פעיל עם רחוב ובלי מספר. הסיכה נשארת מקורבת
-- (ולכן אין שכונה, ‏`properties_set_neighborhood` מושך רק סיכה מדויקת).
-- הגוף הוא של 20271029190000 עם בלוק אחד נוסף, ואחריו ההגדרות של
-- 20271031180100 (‏security definer), כי create or replace מחזיר invoker.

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
                       coalesce(p.updated_at, p.created_at))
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

  -- 5ג. מודעות שלא נגעו בהן. ‏greatest על bumped_at ועל updated_at: גם
  --     הקפצה וגם עדכון תוכן הם נגיעה, ואין טעם להזכיר על נכס שהוקפץ אתמול.
  select 'stale_listings'::text,
         'מודעות שלא עודכנו מזמן'::text,
         case when g.stale = 1
              then 'מודעה אחת שלך לא עודכנה ולא הוקפצה מעל ' || c.stale_days || ' יום.'
              else g.stale || ' מהמודעות שלך לא עודכנו ולא הוקפצו מעל ' || c.stale_days || ' יום.'
         end
         || ' עדכון מחיר, תמונה חדשה או הקפצה מחזירים אותן לראש המדף.',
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

create or replace function public.agent_reminder_kind_interval(p_kind text)
returns interval
language sql
immutable
set search_path = ''
as $f$
  select case p_kind
           when 'missing_images'    then interval '7 days'
           when 'idle_listings'     then interval '7 days'
           when 'stale_listings'    then interval '14 days'
           when 'expiring_listings' then interval '7 days'
           when 'video_opportunity' then interval '30 days'
           when 'unpublished_listings' then interval '7 days'
           when 'missing_house_number' then interval '14 days'
           else interval '14 days'
         end;
$f$;

-- "מה חדש": טיוטה בלבד, עולה לסוכנים רק באישור של תומר (הסקיל whats-new).
select public.crm_update_propose(
  'reminder-missing-house-number',
  'תזכורת: נכסים בלי מספר בית',
  E'נכס עם רחוב ובלי מספר בית נשאר עם סיכה מקורבת על המפה, ולכן גם בלי שכונה. מעכשיו תקבל/י תזכורת על נכסים כאלה, עם קישור ל"הנכסים שלי" מסונן אליהם.\n\nהשלמת מספר הבית מדייקת את הסיכה ומשייכת את הנכס לשכונה, וכך הוא נמצא גם בחיפוש לפי שכונה. אפשר גם לסנן ב"הנכסים שלי" ← "בלי מספר בית".',
  'all',
  'accProperties');
