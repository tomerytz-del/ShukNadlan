-- מצב ההפצה של נכס מול רשימת השת"פ העדכנית (docs/agent-dashboard.md, "עדכון הפצה").
-- אותם תנאים בדיוק כמו share_property_for_agent: missing = משרדים שהפצה חוזרת תוסיף, stale = משרדים שהיא תסיר.
-- הספירה במסד ולא בדפדפן: PostgREST חותך ב-1,000 שורות בשקט, ולסוכן/ת עם הרבה נכסים יש אלפי שורות הפצה.
-- רק נכסים של הסוכן/ת המחובר/ת. קריאה בלבד.
create or replace function public.property_share_status(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select p.id, p.status, p.shared_with_partners, m.id as agent_id, m.agency_id
      from public.properties p
      join public.agency_members m
        on m.id = p.agent_id and m.active = true and m.agency_id is not null
     where p.id = any (p_ids)
       and p.agent_id = public.current_agent_id()
  ),
  blocked as (
    select mine.id, a.id as agency_id
      from mine
      cross join public.agencies a
     where a.id = mine.agency_id
        or exists (select 1 from public.agent_share_exclusions ex
                    where ex.agent_id = mine.agent_id and ex.agency_id = a.id)
        or exists (select 1 from public.property_share_exclusions pe
                    where pe.property_id = mine.id and pe.agency_id = a.id)
  ),
  shares as (
    select ps.property_id as id, count(*) as shared,
           count(*) filter (where b.agency_id is not null) as stale
      from public.property_shares ps
      join mine on mine.id = ps.property_id
      left join blocked b on b.id = ps.property_id and b.agency_id = ps.shared_with_agency_id
     group by ps.property_id
  ),
  allowed as (
    select mine.id, (select count(*) from public.agencies) - count(b.agency_id) as total
      from mine left join blocked b on b.id = mine.id
     group by mine.id
  )
  select coalesce(jsonb_object_agg(mine.id, jsonb_build_object(
           'shared', coalesce(s.shared, 0),
           'missing', case when mine.status = 'active' and mine.shared_with_partners
                           then greatest(al.total - (coalesce(s.shared, 0) - coalesce(s.stale, 0)), 0) else 0 end,
           'stale', coalesce(s.stale, 0))), '{}'::jsonb)
    from mine
    join allowed al on al.id = mine.id
    left join shares s on s.id = mine.id;
$$;

comment on function public.property_share_status(uuid[]) is
  'לכל נכס של הסוכן/ת המחובר/ת: כמה משרדים קיבלו אותו, כמה חסרים וכמה מיותרים מול רשימת השת"פ. קריאה בלבד.';

revoke all on function public.property_share_status(uuid[]) from public, anon, authenticated;
grant execute on function public.property_share_status(uuid[]) to authenticated;

-- טיוטה ל"מה חדש". הפרסום אחרי אישור של תומר.
select public.crm_update_propose(
  'share-status-mark',
  'רואים מתי כדאי לעדכן הפצה בשת״פ',
  E'בכרטיס הנכס, תחת "שת״פ וצוות", "עדכון הפצה" מסומן עכשיו כשיש מה לעדכן: כמה משרדים עוד לא קיבלו את הנכס, או כמה הוסרו מהרשימה ועדיין רואים אותו.\n\nכשהכול מסונכרן כתוב "מעודכן", ואין צורך ללחוץ.',
  'all',
  'accProperties');
