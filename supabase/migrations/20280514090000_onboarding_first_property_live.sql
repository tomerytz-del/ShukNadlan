-- ===========================================================================
-- "הנכס הראשון" במדריך ההתחלה = נכס שבאוויר, ולא כל נכס
-- ---------------------------------------------------------------------------
-- עד היום agent_onboarding_state() סגרה את הצעד על כל שורה ב-properties, גם
-- טיוטה שגבריאלה הכינה ("לפרסם?" - gabriela_ask_before_publish) ועוד לא
-- פורסמה. מאחר ש-onboarding_done_at הוא לתמיד, מדריך יכול היה להיסגר כשהנכס
-- היחיד עדיין טיוטה והדף ריק לגולשים - בדיוק הפך מדד העל של התכנון מחדש
-- (docs/onboarding-redesign.md: נכס שמוצג לגולשים תוך 7 ימים). כרטיס "הצעד
-- הבא" (#1734) כיסה על זה בדפדפן בצעד "פרסום הנכס הראשון"; כאן זה עובר למסד.
--
--   • property_done = נכס פעיל, נמכר/הושכר, או unpublished שממתין לרישיון
--     (license_hold_at - הוא יעלה מעצמו עם האישור).
--   • הכניסה למדריך לא משתנה: מי שיש לו/ה נכס כלשהו (גם טיוטה) או לקוח/ה
--     לפני שהמדריך נפתח - לא נכנס/ת אליו (v_prop_any).
--   • שום עמודה לא זזה; החתימה זהה, ולכן create or replace.
--
-- השפעה ב-21.12.2026: מ-27 סוכנים בתוך המדריך, לאחד/ת הצעד חוזר ל"לא בוצע"
-- (הנכס היחיד טיוטה). אף אחד/ת לא סיים/ה את המדריך ב-30 הימים האחרונים בלי
-- נכס באוויר. אין התראה שנשלחת מהשינוי: agent_onboarding_nudge אינה קוראת נכסים.
--
-- הגוף הועתק מ-20280510090000, שזהה לפרודקשן (md5 של prosrc נבדק,
-- d5a03854...). השינוי היחיד: v_prop ו-v_prop_any. המיגרציה אידמפוטנטית.
-- ===========================================================================

create or replace function public.agent_onboarding_state()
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
  skippable         text[],
  -- מכאן החדשות (20280510090000): "להופיע באתר" בלי המשפט. הכרטיס החדש
  -- (שלב 2, PR ג) מזהה את המסד החדש לפי areas_done !== undefined.
  areas_done        boolean,
  bio_text_done     boolean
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
  v_prop_any boolean;
  v_client   boolean;
  v_agr      boolean;
  v_lead     boolean;
  v_about    boolean;
  v_license  boolean;
  v_bio      boolean;
  v_areas    boolean;
  v_bio_text boolean;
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

  -- ‏v_prop_any: יש נכס כלשהו - מי שכבר עבד/ה לפני המדריך אינו נכנס אליו.
  -- ‏v_prop ("הנכס הראשון"): נכס שהיה או יהיה באוויר - פעיל, נמכר/הושכר, או
  -- ממתין לרישיון (יעלה מעצמו עם האישור). טיוטה שלא פורסמה אינה סוגרת את הצעד.
  v_prop_any := exists (select 1 from properties p where p.agent_id = v_id);
  v_prop   := exists (select 1 from properties p
                       where p.agent_id = v_id
                         and (p.status in ('active', 'sold', 'rented')
                              or (p.status = 'unpublished' and p.license_hold_at is not null)));
  v_client := exists (select 1 from agent_clients c where c.agent_id = v_id);

  if v_member.onboarding_started_at is null then
    if v_prop_any or v_client then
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
  v_areas    := cardinality(coalesce(v_member.service_markets, '{}'::text[])) > 0;
  v_bio_text := length(btrim(coalesce(v_member.bio, ''))) >= 20;
  -- ‏bio_done נשאר כמו שהיה (תמונה, משפט ואזורים): הכרטיס הישן מציג אותו
  -- כצעד אחד, ובחלון שבין המיגרציה לאתר הוא לא אמור לשנות משמעות.
  v_bio     := v_profile and v_bio_text and v_areas;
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
    -- "להופיע באתר" = רישיון, נכס, תמונה ואזורים. המשפט עליך הוא צעד רשות
    -- שאפשר לדלג עליו (bio_text), כמו הלקוח/ה הראשון/ה: הסיום מחכה לו או לדילוג.
    -- לא פשוט להוריד אותו: onboarding_done_at הוא לתמיד, ומי שהיה/תה מסיים/ת
    -- לפני הכרטיס החדש לא היה/תה רואה את הצעד לעולם.
    v_complete := v_license and v_profile and v_areas and v_prop
              and (v_bio_text or 'bio_text' = any(v_skip))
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
    v_license, v_bio, v_cal, v_prefs, v_cover, v_review, v_invite, v_wa_in, v_agent, v_skip, v_can_skip,
    v_areas, v_bio_text;
end;
$$;

revoke all on function public.agent_onboarding_state() from public, anon, authenticated;
grant execute on function public.agent_onboarding_state() to authenticated;

comment on function public.agent_onboarding_state() is
  'מדריך ההתחלה, מחושב מהמציאות בכל קריאה. "להופיע באתר" = רישיון, נכס באוויר (פעיל, נמכר/הושכר או ממתין לרישיון - לא טיוטה), תמונה ואזורים (areas_done); המשפט עליך (bio_text_done) הוא רשות. skipped = מה שסומן "אל תזכיר לי יותר". אפס שורות = אין מדריך. docs/agent-onboarding.md';
