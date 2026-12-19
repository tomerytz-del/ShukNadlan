-- העסקה נסגרה בזכות שוק נדל״ן, או מחוץ למערכת? (בקשת תומר, 9.12.2026)
--
-- נשאלת בסימון "נמכר" וגם "הושכר", ונכתבת באותו update. זו שאלה אחרת מ-
-- sale_closed_via (מי סגר: המשרד, יועץ/ת אחר/ת, הבעלים): כאן שואלים אם הקונה או
-- השוכר/ת הגיע/ה דרך הפלטפורמה (ליד מהאתר, התאמה, שת״פ, גבריאלה). null = לא דווח,
-- ואין ברירת מחדל: תשובה שמסומנת מראש הייתה מנפחת את המספר שהשאלה באה למדוד.

alter table public.properties
  add column if not exists closed_via_platform boolean;

comment on column public.properties.closed_via_platform is
  'נמכר/הושכר: true = העסקה נסגרה בזכות שוק נדל״ן (ליד, התאמה, שת״פ, גבריאלה). false = מחוץ למערכת. null = לא דווח.';

-- הגרסה של 20280204090000, ועוד המפתח platform: נמכר והושכר שנסגרו בתקופה, לפי
-- התשובה. המפתחות הקיימים לא משתנים.
create or replace function public.office_closing_split(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agency uuid := public.current_agency_id();
begin
  if public.current_member_role() is distinct from 'manager' or v_agency is null then
    raise exception 'דוח המכירות פתוח למנהל/ת משרד בלבד' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
             'sold',         count(*) filter (where p.status = 'sold'),
             'office',       count(*) filter (where p.status = 'sold' and p.sale_closed_via = 'office'),
             'other_agent',  count(*) filter (where p.status = 'sold' and p.sale_closed_via = 'other_agent'),
             'owner_direct', count(*) filter (where p.status = 'sold' and p.sale_closed_via = 'owner_direct'),
             'other',        count(*) filter (where p.status = 'sold' and p.sale_closed_via = 'other'),
             'unreported',   count(*) filter (where p.status = 'sold' and p.sale_closed_via is null),
             'platform', jsonb_build_object(
               'closed',     count(*),
               'yes',        count(*) filter (where p.closed_via_platform),
               'no',         count(*) filter (where p.closed_via_platform = false),
               'unreported', count(*) filter (where p.closed_via_platform is null)))
      from public.properties p
     where p.agency_id = v_agency
       and p.status in ('sold', 'rented')
       and coalesce(p.closed_at, p.sale_closed_on::timestamptz) >= p_from
       and coalesce(p.closed_at, p.sale_closed_on::timestamptz) <  p_to + 1);
end;
$$;

comment on function public.office_closing_split(date, date) is
  'מכירות שנסגרו בתקופה לפי איך נסגרו (sale_closed_via), ונמכר/הושכר לפי closed_via_platform (המפתח platform), למנהל/ת המשרד. docs/office-dashboard.md';

revoke all on function public.office_closing_split(date, date) from public, anon, authenticated;
grant execute on function public.office_closing_split(date, date) to authenticated;

select public.crm_update_propose(
  'deal-closed-via-platform',
  'נמכר או הושכר: האם העסקה נסגרה בזכות שוק נדל״ן?',
  E'כשמסמנים נכס כנמכר או כהושכר נשאלת שאלה קצרה: האם העסקה נסגרה בזכות שוק נדל״ן, או מחוץ למערכת.\n\n• בזכות שוק נדל״ן: ליד מהאתר, התאמה ללקוח/ה, שת״פ עם משרד אחר, או גבריאלה\n• אפשר לדלג, והעסקה תירשם כ"לא דווח"\n• גם גבריאלה שואלת כשמסמנים דרכה\n• מנהלי משרד רואים בדאשבורד כמה מהעסקאות בתקופה נסגרו בזכות המערכת',
  'all',
  'accProperties');
