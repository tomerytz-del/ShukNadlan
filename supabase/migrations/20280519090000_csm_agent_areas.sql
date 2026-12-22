-- אזורי הפעילות של כל סוכן/ת, לסינון באזור ההטמעה (docs/csm-adoption.md, "סינון לפי אזור פעילות").
--
-- הצוות ראה רק את עיר המשרד, ולכן משרד בעפולה שפועל גם בחיפה לא נמצא כשחיפשו "חיפה".
-- "פועל/ת באזור" הוא אותה הגדרה של agent_works_city, ברמת השוק (cities.market_slug):
-- עיר המשרד, האזורים שהמשרד או הסוכן/ת בחרו, והשכונות שבהעדפות הלידים.
--
-- פונקציה נפרדת ולא עמודה ב-csm_agents_overview: שם זה drop + create של פונקציה שגם גבריאלה
-- והמנטור קוראים, והדף סובל את היעדר הפונקציה הזו (האתר עולה לפני המיגרציה) - המסנן פשוט לא מוצג.
-- קריאה בלבד; אותה אוכלוסייה ואותה הרשאה של csm_agents_overview.
create or replace function public.csm_agent_areas()
 returns table(agent_id uuid, slug text, areas text[])
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not public.current_is_csm() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
  select m.id,
         m.slug,
         array(
           select distinct x.market
             from (
               select c.market_slug as market
                 from public.cities c where c.id = a.city_id
               union all
               select unnest(a.service_markets)
               union all
               select unnest(m.service_markets)
               union all
               select nc.market_slug
                 from public.agent_lead_preferences lp
                 join public.neighborhoods n on n.id = any (lp.preferred_neighborhoods)
                 join public.cities nc on nc.id = n.city_id
                where lp.agent_id = m.id and lp.active
             ) x
            where x.market is not null
            order by 1)
    from public.agency_members m
    left join public.agencies a on a.id = m.agency_id
   where m.active = true
     and m.closed_at is null
     and coalesce(m.is_platform_admin, false) = false;
end;
$function$;

revoke all on function public.csm_agent_areas() from public, anon, authenticated;
grant execute on function public.csm_agent_areas() to authenticated;
