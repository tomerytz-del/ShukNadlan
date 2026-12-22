-- ============================================================================
-- הודעה יומית מגבריאלה על הצעד הבא במדריך ההתחלה
-- (docs/onboarding-redesign.md, "החלטות שכבר התקבלו": "הודעת וואטסאפ אחת
-- מגבריאלה ביום לכל היותר, רק על הצעד הבא, עם אל תזכירי לי").
--
-- החלטות תומר (22.12.2026):
--   • קצב יורד: ימים 1, 2, 4, 7 ו-14 מתחילת המדריך, ורק כשנשאר צעד פתוח.
--   • בתוך התזכורות הקיימות (agent-reminders), כסוג חדש onboarding_next:
--     התבנית המאושרת, שעות וימי השקט, התקרה היומית לוואטסאפ יזום, הביטול
--     על 131050, ו"אל תזכירי לי" = השתקת הסוג ב"התראות והודעות".
--
-- ארבעה חלקים:
--   1. שתי חדשות: agent_onboarding_next_step(agent) - הצעד הפתוח הראשון,
--      ו-agent_onboarding_nudge_day(agent) - האם היום יוצאת הודעה (זולה,
--      לסבב השעתי). לא agent_onboarding_nudge: השם הזה תפוס (uuid, text).
--   2. agent_reminder_findings - הועתקה מ-20280227090000 (md5 f18ff18a...),
--      ובלוק אחד נוסף בסוף ה-union.
--   3. agent_reminder_kind_interval - הועתקה מ-20280123090000 (md5 41c5a9ae...),
--      שורה אחת נוספה.
--   4. agent_reminder_due_agents - הועתקה מ-20271205140000 (md5 0161f2c6...):
--      ביום של הצעד הבא הקצב הוא יומי גם למי שבחר/ה שבועי.
--
-- התקרה ל-30 יום (6 כברירת מחדל) נשארת כמו שהיא: חמש הודעות מדריך נכנסות בה.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. הצעד הפתוח הראשון, בסדר של ONB_STAGES_NEXT ב-assets/crm-onboarding.js
--    (‏check_onboarding_nudge.py משווה סדר ויעד) ובתנאים של
--    agent_onboarding_state (20280514090000). תנאי שמשתנה שם משתנה גם כאן.
--    הרישיון אינו כאן: יש לו תזכורת משלו (license-reminder, 48 שעות ושבוע),
--    שגם שותקת כשצילום ממתין לבדיקה שלנו.
-- ---------------------------------------------------------------------------
create or replace function public.agent_onboarding_next_step(p_agent_id uuid)
returns table (
  step       text,
  title      text,
  body       text,
  action_acc text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m        record;
  v_wa_in  boolean;
  v_skip   text[];
  v_step   text;
begin
  if not (auth.uid() is null
          or public.current_agent_id() is not distinct from p_agent_id
          or (public.current_agent_id() is null and public.current_is_platform_admin())) then
    return;
  end if;

  select a.tier, a.onboarding_skipped, a.photo_url, a.bio, a.service_markets
    into m
    from public.agency_members a
   where a.id = p_agent_id;
  if not found then
    return;
  end if;

  v_wa_in := coalesce(m.tier, '') in ('mid', 'premium');
  v_skip  := array(select x from unnest(coalesce(m.onboarding_skipped, '{}'::text[])) x
                    where x = any(public.agent_onboarding_skip_steps(true)));

  -- ‏case עוצר בתנאי הראשון שמתקיים, ולכן שאילתות ה-exists רצות רק עד הצעד הפתוח
  v_step := case
    when btrim(coalesce(m.photo_url, '')) = '' then 'photo'
    when cardinality(coalesce(m.service_markets, '{}'::text[])) = 0 then 'areas'
    when not exists (select 1 from public.properties p
                      where p.agent_id = p_agent_id
                        and (p.status in ('active', 'sold', 'rented')
                             or (p.status = 'unpublished' and p.license_hold_at is not null))) then 'property'
    when length(btrim(coalesce(m.bio, ''))) < 20 and not ('bio_text' = any(v_skip)) then 'bio_text'
    when v_wa_in and not ('whatsapp' = any(v_skip))
         and not exists (select 1 from public.whatsapp_conversations w where w.agent_id = p_agent_id) then 'whatsapp'
    when not ('client' = any(v_skip))
         and not exists (select 1 from public.agent_clients c where c.agent_id = p_agent_id) then 'client'
    when v_wa_in and not ('calendar' = any(v_skip))
         and not exists (select 1 from public.agent_calendar_connections c
                          where c.agent_id = p_agent_id and c.status = 'active') then 'calendar'
    when not ('prefs' = any(v_skip))
         and not exists (select 1 from public.agent_lead_preferences p
                          where p.agent_id = p_agent_id and p.active) then 'prefs'
  end;

  return query
    select t.step, 'הצעד הבא: ' || t.title, t.body, t.acc
      from (values
        ('photo', 'תמונת פרופיל',
         'הדף שלך עולה לאתר עם תמונה. גולשים פונים למי שהם רואים.', 'accProfile'),
        ('areas', 'אזורי שירות',
         'האזורים קובעים באילו ערים ושכונות הדף והמודעות שלך מוצגים לגולשים.', 'accProfile'),
        ('property', 'הנכס הראשון',
         'הנכס הראשון הופך את הדף שלך למקום שאפשר לפנות ממנו.'
         || case when v_wa_in then ' אפשר גם לשלוח לגבריאלה בוואטסאפ פרטים ותמונות, והיא תכין טיוטה.' else '' end,
         'accProperties'),
        ('bio_text', 'משפט קצר עליך',
         'משפט אחד על הניסיון והאזורים שלך, בראש הדף. גבריאלה מנסחת אותו בלחיצה, ונשאר רק לאשר.', 'accProfile'),
        ('whatsapp', 'חיבור גבריאלה בוואטסאפ',
         'שולחים לגבריאלה הודעה אחת, והיא מעלה נכסים ולקוחות, קובעת פגישות ועונה על שאלות מהשטח.', 'accWhatsapp'),
        ('client', 'הלקוח/ה הראשון/ה',
         'מרגע שיש לקוח/ה עם דרישות, כל נכס חדש שמתאים, שלך או של שותפים, מגיע אליך כהתאמה.', 'accClients'),
        ('calendar', 'חיבור יומן Google',
         'כל פגישה וסיור שנקבעים במערכת או דרך גבריאלה נכנסים ליומן שבטלפון.', 'accAgenda'),
        ('prefs', 'העדפות לידים',
         'לפי האזורים וסוגי הנכסים שתבחר/י, המערכת מחליטה אילו לידי בעלים להציע לך.', 'accPrefs')
      ) t(step, title, body, acc)
     where t.step = v_step;
end;
$$;

revoke all on function public.agent_onboarding_next_step(uuid) from public, anon, authenticated;
grant execute on function public.agent_onboarding_next_step(uuid) to authenticated, service_role;

comment on function public.agent_onboarding_next_step(uuid) is
  'הצעד הפתוח הראשון במדריך ההתחלה, בסדר של ONB_STAGES_NEXT (check_onboarding_nudge.py), בלי הרישיון (license-reminder). לתזכורת onboarding_next. docs/agent-reminders.md';

-- ---------------------------------------------------------------------------
-- 1א. האם היום יום של הודעה. זולה בכוונה: ‏agent_reminder_due_agents קוראת לה
--     בכל סבב שעתי, ולכן מפתח ראשי ותאריך קודם, ובחירת הצעד רק בסוף.
-- ---------------------------------------------------------------------------
create or replace function public.agent_onboarding_nudge_day(p_agent_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m        record;
  v_start  date;
  v_day    int;
  v_slot   int;
begin
  -- סוכן/ת מחובר/ת שואל/ת רק על עצמו/ה. בלי משתמש/ת מחובר/ת - סבב
  -- התזכורות (service_role) או ה-cron (agent_reminders_ready).
  if not (auth.uid() is null
          or public.current_agent_id() is not distinct from p_agent_id
          or (public.current_agent_id() is null and public.current_is_platform_admin())) then
    return false;
  end if;

  select a.active, a.closed_at, a.released_at, a.is_active_agent,
         a.onboarding_started_at, a.onboarding_done_at
    into m
    from public.agency_members a
   where a.id = p_agent_id;

  -- רק סוכן/ת פעיל/ה באמצע המדריך (כמו agent_onboarding_active, ועוד סגור,
  -- משוחרר/ת, ומנהל/ת שאינו/ה סוכן/ת - שלהם המשרד וההזמנות, לא כאן)
  if not found or m.active is not true or m.closed_at is not null or m.released_at is not null
     or m.onboarding_started_at is null or m.onboarding_done_at is not null
     or not coalesce(m.is_active_agent, true) then
    return false;
  end if;

  -- ימים 1, 2, 4, 7 ו-14 מתחילת המדריך, בשעון ישראל. יום שנפל על יום או
  -- שעות שקט נתפס עד יומיים אחריו, ושני ימים שהוחמצו הם הודעה אחת.
  v_start := (m.onboarding_started_at at time zone 'Asia/Jerusalem')::date;
  v_day   := (pg_catalog.now() at time zone 'Asia/Jerusalem')::date - v_start;
  v_slot  := case when v_day >= 14 then 14 when v_day >= 7 then 7
                  when v_day >= 4 then 4 when v_day >= 2 then 2
                  when v_day >= 1 then 1 end;
  if v_slot is null or v_day - v_slot > 2 then
    return false;
  end if;

  -- כבר יצאה הודעה מתחילת היום הזה? (שליחה שנכשלה אינה נחשבת)
  if exists (select 1 from public.agent_reminder_log l
              where l.agent_id = p_agent_id
                and l.created_at >= ((v_start + v_slot)::timestamp at time zone 'Asia/Jerusalem')
                and 'onboarding_next' = any(l.kinds)
                and public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)) then
    return false;
  end if;

  -- ויש צעד פתוח - אחרת לא מעירים את הסבב בשביל הודעה ריקה
  return exists (select 1 from public.agent_onboarding_next_step(p_agent_id));
end;
$$;

revoke all on function public.agent_onboarding_nudge_day(uuid) from public, anon, authenticated;
grant execute on function public.agent_onboarding_nudge_day(uuid) to authenticated, service_role;

comment on function public.agent_onboarding_nudge_day(uuid) is
  'האם היום יוצאת תזכורת onboarding_next: ימים 1, 2, 4, 7 ו-14 מתחילת המדריך (נתפס עד יומיים אחרי, פעם אחת לכל יום), כשנשאר צעד פתוח. docs/agent-reminders.md';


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
           -- היום עצמו נקבע ב-agent_onboarding_nudge_day; המרווח רק מונע שתי הודעות באותו יום
           when 'onboarding_next'   then interval '20 hours'
           else interval '14 days'
         end;
$f$;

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
   where g.no_house > 0

  union all

  -- 0. הצעד הבא במדריך ההתחלה (20280521090000, docs/onboarding-redesign.md):
  --    רק בימים 1, 2, 4, 7 ו-14 מתחילת המדריך, ורק כשנשאר צעד פתוח.
  --    היום ב-agent_onboarding_nudge_day, הצעד ב-agent_onboarding_next_step. sort_order 0:
  --    בהודעה שמקבצת כמה תזכורות, הצעד הבא הוא השורה הראשונה.
  select 'onboarding_next'::text,
         n.title,
         n.body,
         n.action_acc,
         null::int,
         0
    from public.agent_onboarding_next_step((select id from target)) n
   where public.agent_onboarding_nudge_day((select id from target));
$$;

revoke all on function public.agent_reminder_findings(uuid) from public, anon;
grant execute on function public.agent_reminder_findings(uuid) to authenticated, service_role;

create or replace function public.agent_reminder_due_agents()
returns table (
  agent_id        uuid,
  display_name    text,
  email           text,
  phone_e164      text,
  channels        text[],
  muted_kinds     text[],
  cadence         text,
  last_sent_at    timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with dflt as (
    select coalesce((select value::int from public.pricing_config
                      where key = 'agent_reminder_default_cap'), 6) as cap,
           coalesce((select value::int from public.pricing_config
                      where key = 'reminder_max_failures_24h'), 3)  as max_fail
  ),
  raw as (
    select
      m.id, m.display_name, m.tier,
      nullif(btrim(coalesce(m.email, '')), '')      as email,
      nullif(btrim(coalesce(m.phone_e164, '')), '') as phone_e164,
      coalesce(p.channels,        array['whatsapp']::text[]) as channels,
      coalesce(p.muted_kinds,     '{}'::text[])              as muted_kinds,
      coalesce(p.cadence,         'weekly')                  as cadence,
      coalesce(p.max_per_30_days, d.cap)                     as cap,
      coalesce(p.quiet_from_hour, 21)                        as quiet_from,
      coalesce(p.quiet_to_hour,   8)                         as quiet_to,
      coalesce(p.quiet_days,      '{5,6}'::smallint[])          as quiet_days
      from public.agency_members m
      cross join dflt d
      left join public.agent_reminder_preferences p on p.agent_id = m.id
     where m.active
       and m.closed_at is null
       and m.closure_requested_at is null
  ),
  ch as (
    select r.id,
           case
             when r.tier in ('mid', 'premium') then
               case
                 when 'whatsapp' = any(r.channels)
                  and r.phone_e164 is null
                  and r.email is not null
                  and not ('email' = any(r.channels))
                 then r.channels || array['email']::text[]
                 else r.channels
               end
             else array_remove(r.channels, 'whatsapp')
                  || case
                       when r.email is not null
                        and 'whatsapp' = any(r.channels)
                        and not ('email' = any(r.channels))
                       then array['email']::text[]
                       else '{}'::text[]
                     end
           end as channels
      from raw r
  ),
  agents as (
    select r.id, r.display_name, r.email, r.phone_e164,
           case
             when coalesce(pc.n, 0) >= public.notification_proactive_daily_cap()
             then array_remove(ch.channels, 'whatsapp')
             else ch.channels
           end as channels,
           r.muted_kinds, r.cadence, r.cap, r.quiet_from, r.quiet_to, r.quiet_days
      from raw r
      join ch on ch.id = r.id
      left join public.notification_proactive_counts(pg_catalog.now()) pc
        on pc.agent_id = r.id
  ),
  recent as (
    select l.agent_id,
           max(l.created_at) filter (
             where public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)
           ) as last_at,
           count(*) filter (
             where public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)
               and l.created_at > now() - interval '30 days'
           ) as n30,
           count(*) filter (
             where not public.agent_reminder_log_holds(l.email_status, l.whatsapp_status, l.created_at)
               and l.created_at > now() - interval '24 hours'
           ) as fails24
      from public.agent_reminder_log l
     group by l.agent_id
  )
  select a.id, a.display_name, a.email, a.phone_e164,
         a.channels, a.muted_kinds, a.cadence, r.last_at
    from agents a
    cross join dflt d
    left join recent r on r.agent_id = a.id
   where a.cadence <> 'off'
     and a.cap > 0
     and coalesce(array_length(a.channels, 1), 0) > 0
     and (('email'    = any(a.channels) and a.email      is not null)
       or ('whatsapp' = any(a.channels) and a.phone_e164 is not null))
     and not public.agent_reminder_quiet_now(a.quiet_from, a.quiet_to, a.quiet_days)
     and coalesce(r.n30, 0) < a.cap
     and coalesce(r.fails24, 0) < d.max_fail
     and (r.last_at is null
          or r.last_at < now() - case
                                   -- יום של הצעד הבא במדריך (20280521090000): יומי
                                   -- גם למי שבחר/ה שבועי, אלא אם השתיק/ה את הסוג.
                                   -- אותה פונקציה שמזינה את הממצא, ולכן לא מעירים
                                   -- את השרת בשביל הודעה ריקה.
                                   when a.cadence = 'daily'
                                     or (not ('onboarding_next' = any(a.muted_kinds))
                                         and public.agent_onboarding_nudge_day(a.id))
                                     then interval '20 hours'
                                   else interval '6 days'
                                 end);
$$;

revoke all on function public.agent_reminder_due_agents() from public, anon, authenticated;
grant execute on function public.agent_reminder_due_agents() to service_role;

-- "מה חדש": טיוטה בלבד, עולה לסוכנים רק באישור של תומר (הסקיל whats-new).
select public.crm_update_propose(
  'onboarding-daily-nudge',
  'גבריאלה מזכירה את הצעד הבא',
  E'בשבועיים הראשונים גבריאלה שולחת הודעה קצרה על הצעד הבא בכרטיס "הצעד הבא" - תמונה, אזורים, הנכס הראשון וכן הלאה - בימים 1, 2, 4, 7 ו-14, ורק כשנשאר צעד פתוח.\n\n'
  || E'• ההודעה מגיעה עם התזכורות הרגילות, באותן שעות וימי שקט\n'
  || E'• לא רוצה? ב"התראות והודעות" ← "סיכום תזכורות" אפשר לכבות את "הצעד הבא במדריך"',
  'all',
  'accNotifPrefs');
