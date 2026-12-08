-- מכירה חיצונית יוצאת ממספרי העסקאות ומהעמלה המוערכת (8.12.2026, החלטת תומר, המשך א6).
--
-- `properties.sale_closed_via` (20280204090000) מפרידה בין מכירה דרך המשרד לבין מכירה
-- דרך יועץ/ת נדל״ן אחר/ת, בידי הבעלים או באופן אחר. המשרד לא קיבל עמלה על האחרונות,
-- ולכן הן אינן "עסקה" שלו ואינן נכנסות לעמלה המוערכת.
--
-- כל הצרכנים עוברים דרך `_office_deal_rows` (דאשבורד המשרד, הדשבורד האישי, הצוות והמאמנים),
-- ולכן זה שינוי אחד: העתק מלא של הפונקציה מ-20270404090000 עם תנאי אחד נוסף.
-- נשארות בספירה: `office`, וגם ריק (לא דווח - סימון מגבריאלה, מיגרציות וכל מה שקדם לשאלה),
-- כי אין לדעת שהן חיצוניות והסרתן הייתה מורידה בשקט עסקאות אמיתיות.
-- `office_closing_split` ממשיכה לספור את כולן, והחיצוניות מוצגות שם כשורה נפרדת.
create or replace function public._office_deal_rows(p_agency uuid, p_from date, p_to date)
returns table (property_id uuid, agent_id uuid, closed_ts timestamptz, deal_type text, commission numeric)
language sql
stable
set search_path = ''
as $$
  select p.id, p.agent_id, coalesce(p.closed_at, p.sale_closed_on::timestamptz), p.deal_type,
         coalesce(
           -- הסכם חתום על הנכס גובר על ההערכה
           (select max(coalesce(
                     g.commission_amount,
                     case when p.deal_type = 'sale'
                          then g.commission_pct / 100.0 * coalesce(p.sale_closed_price, p.price) end))
              from public.agreements g
             where g.status = 'signed'
               and g.agency_id = p_agency
               -- ‏@> ולא ‎= any()‎: רק הצורה הזו משתמשת באינדקס ה-GIN על property_ids
               and g.property_ids @> array[p.id]),
           -- ‏0.02 = COMMISSION_SALE_RATE ב-assets/crm.js; השכרה = חודש שכירות
           case when p.deal_type = 'rent'
                then coalesce(p.sale_closed_price, p.price)
                else coalesce(p.sale_closed_price, p.price) * 0.02 end,
           0)
    from public.properties p
   where p.agency_id = p_agency
     and p.status in ('sold', 'rented')
     -- מכירה שנסגרה בלי המשרד אינה עסקה שלו (ריק = לא דווח, נשאר בספירה)
     and (p.sale_closed_via is null or p.sale_closed_via = 'office')
     and coalesce(p.closed_at, p.sale_closed_on::timestamptz) >= p_from
     and coalesce(p.closed_at, p.sale_closed_on::timestamptz) <  p_to + 1;
$$;
revoke all on function public._office_deal_rows(uuid, date, date) from public, anon, authenticated;

select public.crm_update_propose(
  'external-sales-out-of-deals',
  'מכירה שנסגרה בלי המשרד לא נספרת בעסקאות ובעמלה',
  E'נכס שסומן כנמכר דרך יועץ/ת נדל״ן אחר/ת, בידי הבעלים או "אחר" כבר לא נספר בדאשבורד כעסקה ולא בעמלה המוערכת, גם במשרד וגם בדשבורד האישי.\n\n• מכירה שסומנה "דרך המשרד" או "לא דווח" נספרת כמו קודם\n• בדאשבורד המשרד מופיעה עדיין שורת "איך נסגרו המכירות" עם כל החלוקה\n• אפשר לתקן את הסימון בנכס, והמספרים יתעדכנו',
  'all',
  'accProperties');
