-- סימן מוקדם לעזיבה: יועצים שהיו פעילים ונעצרו, בפאנל "למה מוחקים".
--
-- היומן (account_closure_events) מספר מה היה בחשבון ברגע המחיקה - אבל אז כבר מאוחר. כאן אותם
-- נתונים לפני הבקשה: מי שעבד/ה במערכת ונעצר/ה, כדי שמנהל/ת הפלטפורמה יפנה בזמן.
--
-- מה נחשב "פעולה": הודעה לגבריאלה, נכס שנוצר או עודכן, לקוח/ה שנוסף/ה, עבודה על ליד (lead_work)
-- והסכם שנוצר. בלקוחות ובהסכמים created_at ולא updated_at: הסכם מתעדכן כשהלקוח/ה צופה או חותמ/ת,
-- וכרטיס לקוח/ה מתעדכן מהתאמות ומהעברות של המערכת - פעולות שאינן של היועץ/ת.
-- לא last_sign_in_at: הוא מתעדכן רק בכניסה מחדש, והסשן נשמר - ב-19.12.2026 היו 52 מתוך 72 יועצים
-- "בלי כניסה 21 יום", רובם פעילים. ולא properties.updated_at של המערכת: מ-20280203090000 הטריגר
-- משאיר אותו כשרק עמודות מערכת השתנו.
--
-- ההגדרה: פעולות ב-3 ימים שונים לפחות (לפי תאריך בישראל) בימים 21-90 שלפני היום, ואף פעולה ב-21
-- הימים האחרונים. ימים ולא פעולות: ייבוא קובץ הוא מאות "פעולות" ביום אחד, ובמדידה הראשונה הוא
-- הוביל את הרשימה. "מעולם לא התחיל/ה" אינו כאן - זה תפקיד אזור ההטמעה (_csm_risk_agents, 5 ימים
-- בלי גבריאלה). נמדד ב-19.12.2026 על 72 יועצים: 23 בלי פעולה ב-21 יום שהיו פעילים קודם, 14 מהם
-- ב-3 ימים ומעלה, 6 ב-5 ומעלה.
--
-- רק למנהלי פלטפורמה (current_is_platform_admin), כי יש בה שם וטלפון - כדי לפנות.
-- docs/account-closure.md

create or replace function public.closure_risk_agents()
returns table (
  agent_id uuid, display_name text, agency_name text, phone text, tier text, role text,
  joined_at timestamptz, last_action_at timestamptz, active_days_before integer,
  active_listings integer, leads_30d integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- ‏קודם המועמדים - בלי אף פעולה ב-21 הימים האחרונים (not exists נעצר בפעולה הראשונה, לפי האינדקסים
  -- על agent_id). רק להם נספרים הימים, וכל ענף מחזיר תאריכים ולא שורות: יועץ/ת פעיל/ה עם אלפי
  -- הודעות לגבריאלה אינו/ה נסרק/ת בכלל.
  return query
  with c as (
    select m.id
      from public.agency_members m
     where m.active and m.closed_at is null and m.closure_requested_at is null
       and not coalesce(m.is_platform_admin, false)
       and not exists (select 1 from public.whatsapp_messages x
                        where x.agent_id = m.id and x.direction = 'in' and x.created_at > now() - interval '21 days')
       and not exists (select 1 from public.properties p
                        where p.agent_id = m.id and (p.created_at > now() - interval '21 days' or p.updated_at > now() - interval '21 days'))
       and not exists (select 1 from public.agent_clients k
                        where k.agent_id = m.id and k.created_at > now() - interval '21 days')
       and not exists (select 1 from public.lead_work w
                        where w.agent_id = m.id and w.updated_at > now() - interval '21 days')
       and not exists (select 1 from public.agreements g
                        where g.agent_id = m.id and g.created_at > now() - interval '21 days')
  ), s as (
    select c.id as agent_id, count(distinct d.day)::integer as days_n, max(d.last_at) as last_at
      from c
      cross join lateral (
        select (x.created_at at time zone 'Asia/Jerusalem')::date as day, max(x.created_at) as last_at
          from public.whatsapp_messages x
         where x.agent_id = c.id and x.direction = 'in' and x.created_at > now() - interval '90 days'
         group by 1
        union all
        select (greatest(p.created_at, p.updated_at) at time zone 'Asia/Jerusalem')::date, max(greatest(p.created_at, p.updated_at))
          from public.properties p
         where p.agent_id = c.id and (p.created_at > now() - interval '90 days' or p.updated_at > now() - interval '90 days')
         group by 1
        union all
        select (k.created_at at time zone 'Asia/Jerusalem')::date, max(k.created_at)
          from public.agent_clients k
         where k.agent_id = c.id and k.created_at > now() - interval '90 days'
         group by 1
        union all
        select (w.updated_at at time zone 'Asia/Jerusalem')::date, max(w.updated_at)
          from public.lead_work w
         where w.agent_id = c.id and w.updated_at > now() - interval '90 days'
         group by 1
        union all
        select (g.created_at at time zone 'Asia/Jerusalem')::date, max(g.created_at)
          from public.agreements g
         where g.agent_id = c.id and g.created_at > now() - interval '90 days'
         group by 1
      ) d
     group by c.id
    having count(distinct d.day) >= 3
  )
  select m.id, m.display_name, ag.name, coalesce(m.phone, m.phone_e164), m.tier, m.role,
         m.created_at, s.last_at, s.days_n,
         (select count(*)::integer from public.properties p where p.agent_id = m.id and p.status = 'active'),
         (select count(*)::integer from public.leads l
           where l.agent_id = m.id and l.created_at > now() - interval '30 days')
    from s
    join public.agency_members m on m.id = s.agent_id
    left join public.agencies ag on ag.id = m.agency_id
   order by s.days_n desc, s.last_at desc;
end;
$$;

revoke all on function public.closure_risk_agents() from public, anon;
grant execute on function public.closure_risk_agents() to authenticated;

comment on function public.closure_risk_agents() is
  'יועצים שהיו פעילים (פעולות ב-3 ימים ומעלה בימים 21-90) ובלי פעולה ב-21 הימים האחרונים. למנהלי פלטפורמה. docs/account-closure.md';
