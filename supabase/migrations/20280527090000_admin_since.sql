-- "מאז הביקור הקודם" במרכז הפיקוד: מה **קרה** מאז, ולא רק איך המספרים זזו
-- (docs/admin-command-center.md, docs/admin-redesign/v2-plan.md סעיף 3).
--
-- עד היום השורה הציגה הפרש של ארבעה מספרי מצב מתמונה שבדפדפן. הפרש אינו
-- אומר מה קרה: "+1 סוכנים פעילים" יכול להיות שלושה שהצטרפו ושניים שעזבו.
-- admin_since(p_since) מחזירה את האירועים עצמם בחלון:
--   * משרדים חדשים (לא הדגמה) - עד 6 עם שם ועיר, והמספר הכולל;
--   * סוכנים שהצטרפו, לפי metric_member_active (מילון המדדים);
--   * לידים, לפי metric_lead_counted;
--   * בקשות מחיקת חשבון שלא בוטלו, לפי סוג החשבון.
-- שווקים שעברו את הסף מחושבים בדפדפן מתמונת המצב (admin_command_center
-- מחזירה את המוכנות של כל שוק, ובמסד אין היסטוריה שלה).
--
-- החלון חסום ל-30 יום: ביקור אחרי הפסקה ארוכה הוא תקציר, לא יומן.
-- ‏p_since ריק - 24 השעות האחרונות (דפדפן חדש, בלי תמונה קודמת).

create or replace function public.admin_since(p_since timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := greatest(coalesce(p_since, now() - interval '24 hours'),
                                  now() - interval '30 days');
begin
  if not public.current_is_platform_admin() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  return (
  with na as (
    select a.id, a.name, c.name as city, a.created_at,
           row_number() over (order by a.created_at desc) as rn,
           count(*) over () as n
      from public.agencies a
      left join public.cities c on c.id = a.city_id
     where a.created_at > v_since and not public.agency_is_demo(a.id)
  )
  select jsonb_build_object(
    'since', v_since,
    -- המשרדים החדשים בקריאה אחת: המספר הכולל, והשישה האחרונים בשמם
    'agencies_count', coalesce((select max(x.n) from na x), 0),
    'agencies', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'city', x.city) order by x.created_at desc)
        from na x where x.rn <= 6), '[]'::jsonb),
    'agents_joined', (
      select count(*) from public.agency_members m
       where m.created_at > v_since
         and public.metric_member_active(m.active, m.released_at, m.agency_id)),
    'leads', (
      select count(*) from public.leads l
       where l.created_at > v_since
         and public.metric_lead_counted(l.agency_id, l.agent_id, l.property_id)),
    'closures', coalesce((
      select jsonb_object_agg(k.account_kind, k.n)
        from (select e.account_kind, count(*) as n
                from public.account_closure_events e
               where e.requested_at > v_since and e.cancelled_at is null
               group by e.account_kind) k), '{}'::jsonb)
  ));
end;
$$;

revoke all on function public.admin_since(timestamptz) from public, anon, authenticated;
grant execute on function public.admin_since(timestamptz) to authenticated;
