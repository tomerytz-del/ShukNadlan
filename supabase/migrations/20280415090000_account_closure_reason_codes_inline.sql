-- סיבות המחיקה נשמרות באותה כתיבה כמו הבקשה, וההתראה נבנית מהנוסח המאושר. ובחירת סיבות גם לחברות
-- יזמיות ולבעלי מקצוע.
--
-- מה היה (20280412090000): close-account רשם את הבקשה, הטריגר כתב ליומן ושלח את ההתראה, ורק אחר כך קריאה
-- שנייה (account_closure_set_codes) חיפשה את שורת היומן האחרונה והוסיפה לה קודים. ההתראה יצאה לפני שהיו
-- קודים, ונבנתה מהטקסט שהדפדפן הרכיב מהתיבות שסומנו - כך שהנוסח והפורמט חיו בשני מקומות.
--
-- מה נכנס:
--   1. closure_reason_codes על agency_members, developers ו-professional_accounts. close-account כותב אותה
--      יחד עם closure_reason (יועץ/ת), או לפני קריאת הסגירה (חברה יזמית, בעל/ת מקצוע).
--   2. closure_reason_codes_guard: עדכון ישיר מהדפדפן אינו משנה את העמודה (כמו closure_reason
--      ב-protect_sensitive_agency_member_fields), בשלוש הטבלאות.
--   3. _account_closure_notice מקבלת p_codes, מסננת לקודים פעילים, ובונה את "סיבות: ... | פירוט: ..."
--      מהנוסח המאושר. closure_reason נושא מעכשיו רק את הפירוט החופשי.
--   4. שלושת הקוראים מעבירים את הקודים. הגופים הועתקו מ-20280408090000 (md5 זהה לפרודקשן, 19.12.2026),
--      ושונו רק בשורת הקריאה.
--
-- account_closure_set_codes (הכתיבה השנייה) יורדת. close-account הישן קורא לה עד שהחדש נפרס - ופריסה
-- של אותו קומיט ממתינה למיגרציה הזו, כך שהחלון הוא דקות, וכשל בה ממילא נרשם בלבד ואינו עוצר מחיקה.
-- docs/account-closure.md

alter table public.agency_members        add column if not exists closure_reason_codes text[];
alter table public.developers            add column if not exists closure_reason_codes text[];
alter table public.professional_accounts add column if not exists closure_reason_codes text[];

-- ‏נועלת את העמודה לעדכון מהדפדפן. close-account (service_role) ופונקציות SECURITY DEFINER שנקראות ממנו
-- כותבות; current_setting('role') ולא current_user, מאותה סיבה כמו בטריגרים של 20280408090000.
create or replace function public.closure_reason_codes_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') then
    new.closure_reason_codes := old.closure_reason_codes;
  end if;
  return new;
end;
$$;

revoke all on function public.closure_reason_codes_guard() from public, anon, authenticated;

drop trigger if exists closure_reason_codes_guard on public.agency_members;
create trigger closure_reason_codes_guard
  before update of closure_reason_codes on public.agency_members
  for each row execute function public.closure_reason_codes_guard();
drop trigger if exists closure_reason_codes_guard on public.developers;
create trigger closure_reason_codes_guard
  before update of closure_reason_codes on public.developers
  for each row execute function public.closure_reason_codes_guard();
drop trigger if exists closure_reason_codes_guard on public.professional_accounts;
create trigger closure_reason_codes_guard
  before update of closure_reason_codes on public.professional_accounts
  for each row execute function public.closure_reason_codes_guard();

drop function if exists public.account_closure_set_codes(text, uuid, text[]);

-- ‏הגרסה בלי הקודים יורדת: קריאה עם תשעה ארגומנטים נפתרת מעכשיו לחדשה (p_codes עם ברירת מחדל)
drop function if exists public._account_closure_notice(text, uuid, text, text, text, timestamptz, timestamptz, jsonb, text);

create or replace function public._account_closure_notice(
  p_kind text, p_subject uuid, p_label text, p_reason text, p_tier text,
  p_created timestamptz, p_effective timestamptz, p_snapshot jsonb, p_facts text,
  p_codes text[] default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenure integer := case when p_created is null then null
                           else greatest(0, (now()::date - p_created::date)) end;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_codes  text[];
  v_labels text;
  v_title  text;
  v_when   text;
begin
  -- ‏יומן והתראה לעולם אינם עוצרים מחיקה: שגיאה כאן הייתה מגלגלת אחורה את בקשת המשתמש/ת
  begin
  -- ‏הסיבות שסומנו: רק קודים פעילים, בסדר של הטופס ובנוסח המאושר. הנוסח נבנה כאן ולא בדפדפן,
  -- ולכן ההתראה והיומן אומרים את אותו הדבר, והשורה נשמרת באותה צורה שהפאנל קורא:
  -- "סיבות: א; ב | פירוט: ...". בלי קודים (חברה ישנה בדפדפן, קריאה ישנה) - הטקסט כמו שהגיע.
  select array_agg(r.code order by r.sort, r.code), string_agg(r.label, '; ' order by r.sort, r.code)
    into v_codes, v_labels
    from public.account_closure_reasons r
   where r.code = any(coalesce(p_codes, '{}')) and r.status = 'active' and r.label is not null;
  if v_labels is not null then
    v_reason := 'סיבות: ' || v_labels || coalesce(' | פירוט: ' || v_reason, '');
  end if;

  insert into public.account_closure_events
    (account_kind, subject_id, effective_at, reason, reason_codes, tier, tenure_days, snapshot)
  values (p_kind, p_subject, p_effective, left(v_reason, 500), v_codes, p_tier, v_tenure, p_snapshot);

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

revoke all on function public._account_closure_notice(text, uuid, text, text, text, timestamptz, timestamptz, jsonb, text, text[])
  from public, anon, authenticated, service_role;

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
      || case when new.role = 'manager' then ', מנהל/ת משרד (נשארים במשרד: ' || v_team || ')' else '' end,
    new.closure_reason_codes
  );
  exception when others then
    raise warning 'agency_members_closure_notice failed (%): %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.agency_members_closure_notice() from public, anon, authenticated;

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
    'פרויקטים: ' || v_projects,
    new.closure_reason_codes
  );
  exception when others then
    raise warning 'developers_closure_notice failed (%): %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.developers_closure_notice() from public, anon, authenticated;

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

  -- יומן "למה מוחקים" והתראה למנהלי הפלטפורמה (20280408090000). בלי השם, שנמחק כאן מיד אחר כך.
  -- הקודים (closure_reason_codes) נכתבים בשורה ב-close-account לפני הקריאה (20280415090000).
  perform public._account_closure_notice(
    'professional', p_account_id, 'תחום: ' || coalesce(v_acct.kind, 'לא ידוע'), v_reason, null, v_acct.created_at, now(),
    jsonb_build_object('kind', v_acct.kind, 'city_id', v_acct.city_id, 'shelf_enabled', v_acct.shelf_enabled,
                       'credit_balance', v_acct.credit_balance),
    null,
    v_acct.closure_reason_codes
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
