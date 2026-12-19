-- איך נסגרה המכירה: דרך המשרד, או בלעדיו (7.12.2026, סעיף א6 ברשימת הפערים).
--
-- "נמכר דרכנו" ו"נמכר בלי המשרד" היו אותו סטטוס (`sold`), והדאשבורד ספר את שניהם
-- כעסקה עם עמלה מוערכת. מנהל/ת שרצה/תה לדעת כמה מהמכירות באמת עברו דרך המשרד לא
-- הייתה/הייתה יכולה לענות.
--
-- מה נכנס: `properties.sale_closed_via`, שנכתבת בסימון "נמכר" (אותו `update` של
-- מחיר הסגירה), ו-`office_closing_split` שסופרת לפיה למנהל/ת המשרד. מה שלא נכנס,
-- בכוונה: **המספרים הקיימים של הדאשבורד אינם משתנים.** נכס שנמכר בלי המשרד עדיין
-- נספר ב"עסקאות" ובעמלה המוערכת (`_office_deal_rows`). האם להוציא אותו משם היא החלטה
-- של תומר, והיא דורשת עותק חדש של `_agent_period_stats`.
--
-- ריק = לא דווח: סימונים מגבריאלה, מיגרציות וכל מה שקדם למיגרציה הזו. הוא אינו
-- "דרך המשרד" ואינו "בלי המשרד", ולכן מוצג בנפרד.
alter table public.properties
  add column if not exists sale_closed_via text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'properties_sale_closed_via_check') then
    alter table public.properties
      add constraint properties_sale_closed_via_check
      check (sale_closed_via is null
             or sale_closed_via in ('office', 'other_agent', 'owner_direct', 'other'));
  end if;
end $$;

comment on column public.properties.sale_closed_via is
  'איך נסגרה המכירה, כפי שדווח בסימון "נמכר": office = דרך המשרד, other_agent = דרך יועץ/ת נדל״ן אחר/ת, owner_direct = הבעלים מכר/ה בעצמו/ה, other = אחר. ריק = לא דווח. מכירה שאינה office (ריק נשאר בספירה) אינה נספרת ב"עסקאות" ובעמלה המוערכת (_office_deal_rows, מ-20280209090000).';

-- ספירה למנהל/ת המשרד, באותו חלון זמן ואותה הגדרת "נסגר" של _office_deal_rows
-- (closed_at, ובגיבוי sale_closed_on). מכירות בלבד: השכרה אינה נספרת כאן.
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
             'sold',         count(*),
             'office',       count(*) filter (where p.sale_closed_via = 'office'),
             'other_agent',  count(*) filter (where p.sale_closed_via = 'other_agent'),
             'owner_direct', count(*) filter (where p.sale_closed_via = 'owner_direct'),
             'other',        count(*) filter (where p.sale_closed_via = 'other'),
             'unreported',   count(*) filter (where p.sale_closed_via is null))
      from public.properties p
     where p.agency_id = v_agency
       and p.status = 'sold'
       and coalesce(p.closed_at, p.sale_closed_on::timestamptz) >= p_from
       and coalesce(p.closed_at, p.sale_closed_on::timestamptz) <  p_to + 1);
end;
$$;
comment on function public.office_closing_split(date, date) is
  'מכירות שנסגרו בתקופה לפי איך נסגרו (sale_closed_via), למנהל/ת המשרד. לא משנה את office_dashboard. docs/office-dashboard.md';
revoke all on function public.office_closing_split(date, date) from public, anon, authenticated;
grant execute on function public.office_closing_split(date, date) to authenticated;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'sale-closed-via',
  'כשמסמנים נכס כנמכר, אומרים איך נמכר',
  E'בסימון "נמכר" נשאלת עכשיו שאלה אחת נוספת: איך נסגרה המכירה.\n\n• דרך המשרד, דרך יועץ/ת נדל״ן אחר/ת, הבעלים מכר/ה בעצמו/ה, או אחר\n• אפשר לדלג, והמכירה תירשם כ"לא דווח"\n• מנהלי משרד רואים בדאשבורד כמה מהמכירות בתקופה נסגרו דרך המשרד וכמה בלעדיו\n• המספרים הקיימים של העסקאות והעמלות לא משתנים',
  'all',
  'accProperties');
