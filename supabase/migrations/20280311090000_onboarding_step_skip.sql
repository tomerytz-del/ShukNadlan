-- ===========================================================================
-- מדריך ההתחלה: "אל תזכיר לי יותר" לצעד בודד
-- ---------------------------------------------------------------------------
-- עד היום הייתה רק הסתרה של כל המדריך (✕ → agent_onboarding_dismiss), ו-
-- docs/agent-onboarding.md אמר במפורש "אין דילוג על צעד בודד". החלטת תומר
-- (14.12.2026): סוכן/ת שאינו/ה מעוניין/ת בצעד מסמן/ת אותו, והוא מפסיק להזכיר.
--
-- הכללים:
--   • **אין דילוג על "להופיע באתר"** (license, bio, property): בלעדיהם הדף
--     והמודעות לא מוצגים לגולשים. גם אצל מנהל/ת שאינו/ה סוכן/ת פעיל/ה
--     (agent_steps = false) המשרד והזמנת הסוכנים הם כל המדריך, ואין דילוג.
--   • צעד שדולג נחשב **סגור** לסיום המדריך - כמו צעד נעול במסלול. אם הוא
--     היה האחרון, המדריך מסתיים (just_finished) ואינו חוזר.
--   • הדרבון בפעמון על צעד שדולג (onboarding_client) לא נשלח.
--   • ביטול: אותה פונקציה עם p_skip = false.
--
-- הרשימה הסגורה נמצאת כאן פעם אחת (agent_onboarding_skippable). פונקציית
-- המצב מחזירה אותה (skippable) והכרטיס קורא ממנה - אין עותק ב-JS - ומסננת
-- דרכה את skipped, כך שערך שנכתב לעמודה בדרך אחרת אינו סוגר צעד חובה.
--
-- המיגרציה אידמפוטנטית.
-- ===========================================================================

alter table public.agency_members
  add column if not exists onboarding_skipped text[] not null default '{}'::text[];

comment on column public.agency_members.onboarding_skipped is
  'צעדי מדריך ההתחלה שהסוכן/ת ביקש/ה לא להזכיר (agent_onboarding_skip). docs/agent-onboarding.md';

-- ---------------------------------------------------------------------------
-- 1. הרשימה הסגורה - מקום אחד
-- ---------------------------------------------------------------------------
-- הצעדים עצמם (agent_onboarding_skip_steps), ומי רשאי/ת (agent_onboarding_skippable).
-- גם הסימון וגם המצב קוראים מכאן; הכרטיס קורא את skippable שהמצב מחזיר.
create or replace function public.agent_onboarding_skip_steps(p_agent_steps boolean)
returns text[]
language sql
immutable
set search_path = ''
as $$
  -- מנהל/ת שאינו/ה סוכן/ת פעיל/ה: המשרד והזמנת הסוכנים הם כל המדריך, ואין דילוג
  select case when coalesce(p_agent_steps, true)
              then array['whatsapp', 'client', 'calendar', 'prefs', 'cover', 'review', 'office', 'invite']
              else '{}'::text[] end;
$$;

revoke all on function public.agent_onboarding_skip_steps(boolean) from public, anon, authenticated;
comment on function public.agent_onboarding_skip_steps(boolean) is
  'הצעדים במדריך ההתחלה שאפשר לסמן "אל תזכיר לי יותר" - הרשימה היחידה. docs/agent-onboarding.md';

create or replace function public.agent_onboarding_skippable(p_step text, p_agent_steps boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_step is not null and p_step = any(public.agent_onboarding_skip_steps(p_agent_steps));
$$;

revoke all on function public.agent_onboarding_skippable(text, boolean) from public, anon, authenticated;
comment on function public.agent_onboarding_skippable(text, boolean) is
  'האם צעד במדריך ההתחלה ניתן לסימון "אל תזכיר לי יותר" (agent_onboarding_skip_steps). הכרטיס קורא את agent_onboarding_state().skippable. docs/agent-onboarding.md';

-- ---------------------------------------------------------------------------
-- 2. הסימון והביטול
-- ---------------------------------------------------------------------------
create or replace function public.agent_onboarding_skip(p_step text, p_skip boolean default true)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id    uuid := public.current_agent_id();
  v_agent boolean;
begin
  if v_id is null then
    raise exception 'not_agent';
  end if;
  select coalesce(m.is_active_agent, true) into v_agent
    from agency_members m where m.id = v_id;
  if not public.agent_onboarding_skippable(p_step, v_agent) then
    raise exception 'step_not_skippable';
  end if;

  update agency_members
     set onboarding_skipped = array_remove(onboarding_skipped, p_step)
                           || case when coalesce(p_skip, true) then array[p_step] else '{}'::text[] end
   where id = v_id;
end;
$$;

revoke all on function public.agent_onboarding_skip(text, boolean) from public, anon, authenticated;
grant execute on function public.agent_onboarding_skip(text, boolean) to authenticated;
comment on function public.agent_onboarding_skip(text, boolean) is
  'מדריך ההתחלה: "אל תזכיר לי יותר" לצעד (p_skip = true) או החזרתו (false). רק צעדים מ-agent_onboarding_skippable. docs/agent-onboarding.md';

-- ---------------------------------------------------------------------------
-- 3. המצב: הגוף מ-20270602100000, ועמודה חדשה skipped בסוף
-- ---------------------------------------------------------------------------
drop function if exists public.agent_onboarding_state();

create function public.agent_onboarding_state()
returns table (
  is_manager        boolean,
  whatsapp_done     boolean,
  profile_done      boolean,
  agency_done       boolean,
  property_done     boolean,
  client_done       boolean,
  agreement_done    boolean,
  lead_done         boolean,
  just_finished     boolean,
  about_done        boolean,
  license_done      boolean,
  bio_done          boolean,
  calendar_done     boolean,
  prefs_done        boolean,
  cover_done        boolean,
  review_done       boolean,
  invite_done       boolean,
  whatsapp_included boolean,
  agent_steps       boolean,
  -- מכאן החדשות (20280311090000): הצעדים שסומנו "אל תזכיר לי יותר", ואלה
  -- שמותר לסמן (agent_onboarding_skippable - הכרטיס קורא מכאן ולא מרשימה משלו)
  skipped           text[],
  skippable         text[]
)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id       uuid := public.current_agent_id();
  v_member   record;
  v_mgr      boolean;
  v_wa       boolean;
  v_wa_in    boolean;
  v_profile  boolean;
  v_agency   boolean;
  v_prop     boolean;
  v_client   boolean;
  v_agr      boolean;
  v_lead     boolean;
  v_about    boolean;
  v_license  boolean;
  v_bio      boolean;
  v_cal      boolean;
  v_prefs    boolean;
  v_cover    boolean;
  v_review   boolean;
  v_invite   boolean;
  v_agent    boolean;
  v_skip     text[];
  v_can_skip text[];
  v_complete boolean;
  v_just     boolean := false;
  v_rows     integer;
begin
  if v_id is null then
    return;
  end if;

  select m.id, m.role, m.tier, m.active, m.agency_id, m.photo_url, m.cover_url, m.bio,
         m.service_markets, m.years_experience, m.specialties, m.is_active_agent,
         m.license_number, m.license_status, m.onboarding_skipped,
         m.onboarding_started_at, m.onboarding_done_at
    into v_member
    from agency_members m
   where m.id = v_id;

  if not found or v_member.active is not true then
    return;
  end if;

  if v_member.onboarding_done_at is not null then
    return;                       -- הושלם או הוסתר - ולתמיד
  end if;

  v_prop   := exists (select 1 from properties    p where p.agent_id = v_id);
  v_client := exists (select 1 from agent_clients c where c.agent_id = v_id);

  if v_member.onboarding_started_at is null then
    if v_prop or v_client then
      return;
    end if;
    update agency_members
       set onboarding_started_at = now()
     where id = v_id
       and onboarding_started_at is null;
  end if;

  v_mgr     := coalesce(v_member.role, '') = 'manager';
  v_agent   := coalesce(v_member.is_active_agent, true);
  v_can_skip := public.agent_onboarding_skip_steps(v_agent);
  -- רק מה שברשימה הסגורה: ערך שנכתב לעמודה בדרך אחרת אינו סוגר צעד חובה
  v_skip    := array(select x from unnest(coalesce(v_member.onboarding_skipped, '{}'::text[])) x
                      where x = any(v_can_skip));
  v_wa_in   := coalesce(v_member.tier, '') in ('mid', 'premium');
  v_wa      := exists (select 1 from whatsapp_conversations w where w.agent_id = v_id);
  v_agr     := exists (select 1 from agreements a where a.agent_id = v_id);
  v_lead    := public.agent_onboarding_lead_done(v_id);
  v_profile := btrim(coalesce(v_member.photo_url, '')) <> '';
  v_agency  := case when v_mgr
                    then coalesce((select btrim(coalesce(a.logo_url, '')) <> ''
                                     from agencies a where a.id = v_member.agency_id), false)
                    else true end;
  v_about   := case when v_mgr
                    then coalesce((select btrim(coalesce(a.description, '')) <> ''
                                     from agencies a where a.id = v_member.agency_id), false)
                    else true end;

  v_license := public.agent_license_ok(v_member.license_number, v_member.license_status);
  v_bio     := v_profile
           and length(btrim(coalesce(v_member.bio, ''))) >= 20
           and cardinality(coalesce(v_member.service_markets, '{}'::text[])) > 0;
  v_cal     := exists (select 1 from agent_calendar_connections c
                        where c.agent_id = v_id and c.status = 'active');
  v_prefs   := exists (select 1 from agent_lead_preferences p
                        where p.agent_id = v_id and p.active);
  v_cover   := btrim(coalesce(v_member.cover_url, '')) <> ''
           and (v_member.years_experience is not null
                or cardinality(coalesce(v_member.specialties, '{}'::text[])) > 0);
  v_review  := exists (select 1 from reviews r where r.agent_id = v_id);
  v_invite  := case when v_mgr
                    then exists (select 1 from agency_invitations i where i.agency_id = v_member.agency_id)
                    else true end;

  -- צעד שדולג נחשב סגור, כמו צעד נעול במסלול. הדגלים *_done עצמם נשארים
  -- המציאות: הכרטיס מציג "דילגת" ולא "✓".
  if v_agent then
    v_complete := v_license and v_bio and v_prop
              and (v_wa  or not v_wa_in or 'whatsapp' = any(v_skip))
              and (v_client or 'client' = any(v_skip))
              and (v_cal or not v_wa_in or 'calendar' = any(v_skip))
              and (v_prefs or 'prefs' = any(v_skip));
  else
    v_complete := v_agency and v_about and v_invite;
  end if;

  if v_complete then
    update agency_members
       set onboarding_done_at = now()
     where id = v_id
       and onboarding_done_at is null;
    get diagnostics v_rows = row_count;
    v_just := v_rows > 0;
  end if;

  return query select
    v_mgr, v_wa, v_profile, v_agency, v_prop, v_client, v_agr, v_lead, v_just, v_about,
    v_license, v_bio, v_cal, v_prefs, v_cover, v_review, v_invite, v_wa_in, v_agent, v_skip, v_can_skip;
end;
$$;

revoke all on function public.agent_onboarding_state() from public, anon, authenticated;
grant execute on function public.agent_onboarding_state() to authenticated;
comment on function public.agent_onboarding_state() is
  'מדריך ההתחלה: שבעה צעדים בשני שלבים ועוד צעדי רשות, מחושבים מהמציאות בכל קריאה; skipped = מה שסומן "אל תזכיר לי יותר". אפס שורות = אין מדריך. docs/agent-onboarding.md';

-- ---------------------------------------------------------------------------
-- 4. הדרבון: לא על צעד שדולג
-- ---------------------------------------------------------------------------
-- הגוף מ-20261123090000, ועוד בדיקה אחת: הסוג onboarding_<צעד> שהצעד שלו דולג
-- (ונמצא ברשימה הסגורה). היום זה רק onboarding_client - property הוא "להופיע
-- באתר", והסכם/ליד כבר אינם צעדים - אבל דרבון חדש על צעד אחר נתפס מעצמו.
create or replace function public.agent_onboarding_nudge(p_agent_id uuid, p_type text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_body  text;
begin
  if p_agent_id is null
     or p_type not in ('onboarding_property', 'onboarding_client',
                       'onboarding_agreement', 'onboarding_lead') then
    return;
  end if;
  if not public.agent_onboarding_active(p_agent_id) then
    return;
  end if;
  if exists (select 1 from agency_members m
              where m.id = p_agent_id
                and substr(p_type, 12) = any(m.onboarding_skipped)
                and public.agent_onboarding_skippable(substr(p_type, 12), m.is_active_agent)) then
    return;                       -- "אל תזכיר לי יותר"
  end if;
  if exists (select 1 from notifications n
              where n.agent_id = p_agent_id and n.type = p_type) then
    return;
  end if;

  if p_type = 'onboarding_property' then
    v_title := 'הנכס הראשון שלך';
    v_body  := 'הפרופיל שלך מוכן ומוצג ללקוחות. עכשיו הנכס הראשון - מהדשבורד, '
            || 'או בהודעה לעוזר בוואטסאפ ("תעלה נכס חדש ב…").';
  elsif p_type = 'onboarding_client' then
    v_title := 'הלקוח/ה הראשון/ה בקובץ';
    v_body  := 'הנכס הראשון באוויר. קובץ הלקוחות הוא מה שמפעיל את ההתאמות: '
            || 'כל לקוח/ה שנכנס/ת מוצלב/ת אוטומטית מול הנכסים החדשים.';
  elsif p_type = 'onboarding_agreement' then
    v_title := 'ההסכם הראשון';
    v_body  := 'יש נכס ויש לקוח/ה - וזה כל מה שצריך להזמנת שירותי תיווך. '
            || 'האשף ממלא את המסמך מהפרטים שכבר במערכת, והחתימה נשלחת בקישור.';
  else
    v_title := 'הליד הראשון מחנות הלידים';
    v_body  := 'ההסכם הראשון נוצר. חנות הלידים היא מאיפה מגיע הלקוח/ה הבא/ה: '
            || 'לידי בעל-נכס, מחפשי דירה ולידי משכנתא, לפי אזורי הפעילות שלך.';
  end if;

  begin
    -- ‏suppress_push = false במפורש: זה דרבון חי על פעולה של הסוכן/ת עצמו/ה
    -- (ולא מילוי), ונשלח גם בוואטסאפ למי שבחר/ה בכך (check_notification_backfill.py)
    insert into notifications (agent_id, type, title, body, suppress_push)
    values (p_agent_id, p_type, v_title, v_body, false);
  exception when others then
    raise warning 'agent_onboarding_nudge failed for % (%): %', p_agent_id, p_type, sqlerrm;
  end;
end;
$$;

revoke all on function public.agent_onboarding_nudge(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. "מה חדש" - טיוטה לאישור של תומר
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'onboarding-step-skip',
  'מדריך ההתחלה: "אל תזכיר לי יותר"',
  E'צעד במדריך ההתחלה שלא מתאים לך? אפשר לסמן אותו, והמדריך יפסיק להזכיר אותו.\n\n• בכל צעד ברשימה: "אל תזכיר לי יותר"\n• התחרטת? "להחזיר" ליד הצעד\n• הצעדים שמעלים אותך לאתר (רישיון, פרופיל ונכס ראשון) נשארים',
  'all',
  null);
