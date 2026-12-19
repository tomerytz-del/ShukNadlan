-- כל מחיקת חשבון מודיעה למנהלי הפלטפורמה, ונשמרת ליומן "למה מוחקים".
--
-- מה היה עד היום:
--   * יועץ/ת נדל״ן שמחק/ה את החשבון - אף אחד לא ידע. אין התראה, והסיבה (closure_reason) נשארת על שורה
--     שמתאונמת במחיקה, בלי מסלול, ותק או מה היה בחשבון באותו רגע.
--   * חברה יזמית ובעל/ת מקצוע - התראה רק כשנשארה יתרה בארנק (שאלת החזר), לא על עצם המחיקה.
--   * בעל/ת מקצוע - הסיבה (p_reason) לא נשמרת בכלל: close_professional_account מחזירה אותה ושוכחת.
--
-- מה נכנס:
--   1. account_closure_events - שורה לכל בקשת מחיקה: סוג החשבון, הסיבה כפי שנמסרה, מסלול, ותק בימים,
--      ותמונת מצב (snapshot) של החשבון ברגע הבקשה. בלי שם, טלפון או מייל - היא שורדת את המחיקה
--      ומשמשת ללמידה (פאנל "למה מוחקים" - בשלב הבא). ביטול בקשה מתוזמנת ממלא cancelled_at.
--   2. התראה לכל מנהל/ת פלטפורמה פעיל/ה על כל בקשה, עם הסיבות והמספרים. suppress_push = false
--      מפורש: היא אמורה לצאת גם בוואטסאפ (scripts/check_notification_backfill.py).
--      **בלי שם פרטי** - ההתראה נשארת אצל המנהלים (ובוואטסאפ) גם אחרי המחיקה, ו-privacy.html מבטיח
--      שהשם נמחק. יועץ/ת מזוהה לפי המשרד, חברה יזמית לפי שם החברה (נשמר במחיקה, רק contact_name נמחק),
--      ובעל/ת מקצוע לפי התחום.
--   3. כשל ביומן או בהתראה אינו עוצר מחיקה: הכול עטוף ב-exception ונרשם כ-warning.
--
-- איפה זה נורה:
--   * יועץ/ת - טריגר על agency_members.closure_requested_at (close-account כותב אותו יחד עם closure_reason
--     באותו update, ומבטל אותו ב-cancel). גם מחיקה מיידית עוברת שם לפני close_agent_account, ולכן
--     המספרים הם של החשבון לפני הסגירה.
--   * חברה יזמית - טריגר על developers.closed_at (close_developer_account כותבת אותו עם closure_reason).
--   * בעל/ת מקצוע - קריאה מתוך close_professional_account, לפני שהשם נמחק. אין לטבלה עמודת סיבה.
--     הגוף הועתק מ-20271109090000 (md5 של prosrc בפרודקשן זהה: 3c2212658013bf70966df793e21d215c),
--     והשינוי היחיד הוא שורת ה-perform.
--
-- הטריגרים אינם פועלים על עדכון ישיר מהדפדפן: current_setting('role') הוא התפקיד ש-PostgREST קבע
-- (authenticated/anon), והוא נשאר כזה גם בתוך פונקציית SECURITY DEFINER - שבה current_user הוא הבעלים,
-- ולכן אינו מבחין. close-account קורא כ-service_role. ב-agency_members העמודות גם מוחזרות לערכן
-- (protect_sensitive_agency_member_fields), וב-developers זה מה שמונע מחברה לשלוח למנהלים התראות
-- בעדכון ישיר של closed_at.

create table if not exists public.account_closure_events (
  id            bigint generated always as identity primary key,
  account_kind  text not null check (account_kind in ('agent', 'developer', 'professional')),
  subject_id    uuid not null,
  requested_at  timestamptz not null default now(),
  effective_at  timestamptz,
  cancelled_at  timestamptz,
  reason        text,
  tier          text,
  tenure_days   integer,
  snapshot      jsonb not null default '{}'::jsonb
);

create index if not exists account_closure_events_requested_idx
  on public.account_closure_events (requested_at desc);
create index if not exists account_closure_events_subject_idx
  on public.account_closure_events (account_kind, subject_id);

alter table public.account_closure_events enable row level security;

-- כתיבה רק מתוך פונקציות SECURITY DEFINER (בעלי הטבלה); קריאה למנהלי פלטפורמה דרך RLS
revoke all on table public.account_closure_events from anon, authenticated;
grant select on table public.account_closure_events to authenticated, service_role;

drop policy if exists account_closure_events_admin_read on public.account_closure_events;
create policy account_closure_events_admin_read on public.account_closure_events
  for select to authenticated using (public.current_is_platform_admin());

comment on table public.account_closure_events is
  'יומן בקשות מחיקת חשבון (יועצים, חברות יזמיות, בעלי מקצוע): סיבה, מסלול, ותק ותמונת מצב, בלי פרטים אישיים. נכתב רק בטריגרים ובפונקציות הסגירה; קריאה למנהלי פלטפורמה. docs/account-closure.md';

-- ‏התראה לכל מנהל/ת פלטפורמה פעיל/ה (חוץ מבעל/ת החשבון עצמו/ה), שיוצאת גם בוואטסאפ
create or replace function public._account_closure_notify_admins(p_title text, p_body text, p_except uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
  select m.id, 'system', p_title, p_body, '/crm?goto=accSuggestions', false
    from public.agency_members m
   where m.is_platform_admin and m.active and m.id is distinct from p_except;
$$;

revoke all on function public._account_closure_notify_admins(text, text, uuid)
  from public, anon, authenticated, service_role;

-- ‏רושמת את האירוע ומתריעה למנהלי הפלטפורמה. נקראת רק מטריגרים ומפונקציות הסגירה.
create or replace function public._account_closure_notice(
  p_kind text, p_subject uuid, p_label text, p_reason text, p_tier text,
  p_created timestamptz, p_effective timestamptz, p_snapshot jsonb, p_facts text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenure integer := case when p_created is null then null
                           else greatest(0, (now()::date - p_created::date)) end;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_title  text;
  v_when   text;
begin
  -- ‏יומן והתראה לעולם אינם עוצרים מחיקה: שגיאה כאן הייתה מגלגלת אחורה את בקשת המשתמש/ת
  begin
  insert into public.account_closure_events
    (account_kind, subject_id, effective_at, reason, tier, tenure_days, snapshot)
  values (p_kind, p_subject, p_effective, left(v_reason, 500), p_tier, v_tenure, p_snapshot);

  v_title := case p_kind
    when 'agent' then 'יועץ/ת נדל״ן ביקש/ה למחוק את החשבון'
    when 'developer' then 'חברה יזמית מחקה את החשבון'
    else 'בעל/ת מקצוע מחק/ה את החשבון' end;
  v_when := case when p_effective is null or p_effective <= now() + interval '1 minute' then 'מחיקה מיידית'
                 else 'המחיקה ב-' || to_char(p_effective at time zone 'Asia/Jerusalem', 'DD.MM.YYYY') end;

  perform public._account_closure_notify_admins(v_title,
         p_label
           || coalesce(', מסלול ' || nullif(p_tier, ''), '')
           || coalesce(', ותק ' || v_tenure::text || ' ימים', '')
           || '. ' || v_when || '.'
           || E'\n' || coalesce('למה: ' || left(v_reason, 400), 'לא נמסרה סיבה') || '.'
           || coalesce(E'\n' || nullif(p_facts, ''), ''),
         p_subject);
  exception when others then
    raise warning 'account closure notice failed (%, %): %', p_kind, p_subject, sqlerrm;
  end;
end;
$$;

revoke all on function public._account_closure_notice(text, uuid, text, text, text, timestamptz, timestamptz, jsonb, text)
  from public, anon, authenticated, service_role;

-- ‏יועץ/ת נדל״ן: בקשה (null -> ערך) וביטול (ערך -> null)
create or replace function public.agency_members_closure_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snap    jsonb;
  v_office  text;
  v_props   integer;
  v_leads   integer;
  v_clients integer;
  v_team    integer;
  v_gab     boolean;
begin
  if current_setting('role', true) in ('authenticated', 'anon') then
    return null;
  end if;

  -- ‏בלי שם פרטי: ההתראות נשארות אצל המנהלים גם אחרי המחיקה, ומדיניות הפרטיות מבטיחה שהשם נמחק
  select 'יועץ/ת ממשרד ' || nullif(btrim(a.name), '') into v_office
    from public.agencies a where a.id = new.agency_id;
  v_office := coalesce(v_office, 'יועץ/ת ללא משרד');

  begin
  if new.closure_requested_at is null then  -- ביטול בקשה מתוזמנת
    update public.account_closure_events
       set cancelled_at = now()
     where account_kind = 'agent' and subject_id = new.id and cancelled_at is null;
    perform public._account_closure_notify_admins('יועץ/ת נדל״ן ביטל/ה את מחיקת החשבון',
      v_office || ' ביטל/ה את בקשת המחיקה, והחשבון נשאר פעיל.',
      new.id);
    return null;
  end if;

  select count(*) into v_props from public.properties p where p.agent_id = new.id and p.status = 'active';
  select count(*) into v_leads from public.leads l where l.agent_id = new.id and l.created_at > now() - interval '30 days';
  select count(*) into v_clients from public.agent_clients c where c.agent_id = new.id;
  select count(*) into v_team from public.agency_members x
   where x.agency_id = new.agency_id and x.active and x.erased_at is null and x.closure_requested_at is null;
  v_gab := exists (select 1 from public.whatsapp_conversations w where w.agent_id = new.id);

  v_snap := jsonb_build_object(
    'agency_id', new.agency_id,
    'role', new.role,
    'paid_tier', new.paid_tier,
    'tier_source', new.tier_source,
    'office_agents_left', v_team,
    'active_listings', v_props,
    'leads_30d', v_leads,
    'clients', v_clients,
    'gabriela_used', v_gab,
    'onboarding_done', new.onboarding_done_at is not null
  );

  perform public._account_closure_notice(
    'agent', new.id,
    v_office,
    new.closure_reason, new.tier, new.created_at, new.closure_effective_at, v_snap,
    'נכסים פעילים: ' || v_props || ', לידים ב-30 יום: ' || v_leads || ', לקוחות: ' || v_clients
      || ', גבריאלה: ' || case when v_gab then 'בשימוש' else 'לא בשימוש' end
      || case when new.role = 'manager' then ', מנהל/ת משרד (נשארים במשרד: ' || v_team || ')' else '' end
  );
  exception when others then
    raise warning 'agency_members_closure_notice failed (%): %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.agency_members_closure_notice() from public, anon, authenticated;

drop trigger if exists agency_members_closure_notice on public.agency_members;
create trigger agency_members_closure_notice
  after update of closure_requested_at on public.agency_members
  for each row
  when ((old.closure_requested_at is null) <> (new.closure_requested_at is null))
  execute function public.agency_members_closure_notice();

-- ‏חברה יזמית: closed_at מתמלא בתוך close_developer_account
create or replace function public.developers_closure_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_projects integer;
begin
  if current_setting('role', true) in ('authenticated', 'anon') then
    return null;
  end if;
  -- ‏כשל כאן אינו עוצר את המחיקה (כמו ב-_account_closure_notice)
  begin
  select count(*) into v_projects from public.projects p where p.developer_id = new.id;
  perform public._account_closure_notice(
    'developer', new.id, coalesce(nullif(btrim(new.name), ''), 'ללא שם חברה'), new.closure_reason,
    case when new.plan_paid_until > now() then 'מסלול בתשלום' else null end,
    new.created_at, now(),
    jsonb_build_object('kind', new.kind, 'projects', v_projects,
                       'plan_paid_until', new.plan_paid_until, 'free_until', new.free_until),
    'פרויקטים: ' || v_projects
  );
  exception when others then
    raise warning 'developers_closure_notice failed (%): %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.developers_closure_notice() from public, anon, authenticated;

drop trigger if exists developers_closure_notice on public.developers;
create trigger developers_closure_notice
  after update of closed_at on public.developers
  for each row
  when (old.closed_at is null and new.closed_at is not null)
  execute function public.developers_closure_notice();

-- ‏בעל/ת מקצוע: העתק של 20271109090000, ושורת perform אחת לפני שהשם נמחק
create or replace function public.close_professional_account(p_account_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acct    public.professional_accounts%rowtype;
  v_email   text;
  v_balance numeric;
  v_reason  text := left(btrim(coalesce(p_reason, '')), 500);
  v_other   boolean := false;
begin
  select * into v_acct from public.professional_accounts where id = p_account_id for update;
  if not found then
    return jsonb_build_object('error', 'account_not_found');
  end if;
  if v_acct.erased_at is not null then
    return jsonb_build_object('error', 'already_closed');
  end if;

  -- תשלום שעוד בדרך: מחיקה עכשיו הייתה משאירה כסף שנגבה בלי חשבון למסור לו את הליד
  if exists (select 1 from public.lawyer_lead_orders where professional_id = p_account_id and status = 'pending') then
    return jsonb_build_object('error', 'payment_pending');
  end if;

  -- יומן "למה מוחקים" והתראה למנהלי הפלטפורמה (20280406090000). בלי השם, שנמחק כאן מיד אחר כך.
  perform public._account_closure_notice(
    'professional', p_account_id, 'תחום: ' || coalesce(v_acct.kind, 'לא ידוע'), v_reason, null, v_acct.created_at, now(),
    jsonb_build_object('kind', v_acct.kind, 'city_id', v_acct.city_id, 'shelf_enabled', v_acct.shelf_enabled,
                       'credit_balance', v_acct.credit_balance),
    null
  );

  -- שמירות על לידים משתחררות (הזמנות סגורות, אבל ליד שמור לא אמור להישאר תפוס)
  update public.lawyer_leads
     set reserved_by_professional_id = null, reserved_until = null
   where reserved_by_professional_id = p_account_id;

  v_balance := v_acct.credit_balance;
  if v_balance > 0 then
    insert into public.professional_credit_log (account_id, amount, reason, balance_after)
    values (p_account_id, -v_balance, 'סגירת חשבון: היתרה אופסה', 0);
  end if;

  -- מכשירי הדחיפה וההרשמה לניוזלטר שייכים למשתמש, לא לפרופיל: מי שהוא/היא גם סוכן/ת או חברה יזמית ממשיך/ה לקבל אותם.
  -- אותו כלל כמו מחיקת המשתמש ב-Auth (otherLiveProfile ב-account-erasure.ts).
  if v_acct.user_id is not null then
    v_other := exists (select 1 from public.agency_members where user_id = v_acct.user_id and erased_at is null)
            or exists (select 1 from public.developers where user_id = v_acct.user_id and erased_at is null);
    if not v_other then
      select u.email into v_email from auth.users u where u.id = v_acct.user_id;
      delete from public.app_push_devices where user_id = v_acct.user_id;
    end if;
  end if;
  if v_email is not null and btrim(v_email) <> '' then
    delete from public.newsletter_subscribers where lower(email) = lower(btrim(v_email));
  end if;

  -- display_name הוא not null ובאורך 2 לפחות. user_id מתאפס לפני מחיקת המשתמש ב-Auth (cascade).
  update public.professional_accounts
     set display_name = 'חשבון שנמחק',
         phone = null,
         card_id = null,
         user_id = null,
         active = false,
         shelf_enabled = false,
         credit_balance = 0,
         erased_at = now(),
         updated_at = now()
   where id = p_account_id;

  -- יתרה לא מאופסת בשקט: מנהלי הפלטפורמה בודקים אם נטענה בתשלום. suppress_push = false מפורש:
  -- התראה חיה שצריכה לצאת בוואטסאפ (scripts/check_notification_backfill.py).
  if v_balance > 0 then
    insert into public.notifications (agent_id, type, title, body, suppress_push)
    select m.id, 'system',
           'בעל/ת מקצוע מחק/ה את החשבון ויש יתרה בארנק',
           coalesce(nullif(btrim(v_acct.display_name), ''), 'בעל/ת מקצוע') || ' מחק/ה את החשבון. היתרה שאופסה: '
             || v_balance::text || ' ₪. אם היא נטענה בתשלום, יש להחזיר ידנית דרך חברת הסליקה '
             || '(professional_credit_log, חשבון ' || p_account_id::text || ').',
           false
      from public.agency_members m
     where m.is_platform_admin and m.active;
  end if;

  return jsonb_build_object(
    'success', true,
    'account_id', p_account_id,
    'user_id', v_acct.user_id,
    'balance_cleared', v_balance,
    'reason', nullif(v_reason, '')
  );
end;
$$;

revoke all on function public.close_professional_account(uuid, text) from public, anon, authenticated;
grant execute on function public.close_professional_account(uuid, text) to service_role;
