-- ההתראה על מחיקת חשבון פותחת את הפאנל "למה מוחקים" (accClosures, assets/crm-closures.js),
-- ולא את "הצעות לשיפור" כמו ב-20280408090000, כשעוד לא היה פאנל משלה.
-- העתק של הפונקציה מ-20280408090000, והשינוי היחיד הוא ה-action_path.
-- האתר עולה לפני המיגרציה, ולכן הפאנל כבר קיים כשהקישור מתחלף.

create or replace function public._account_closure_notify_admins(p_title text, p_body text, p_except uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (agent_id, type, title, body, action_path, suppress_push)
  select m.id, 'system', p_title, p_body, '/crm?goto=accClosures', false
    from public.agency_members m
   where m.is_platform_admin and m.active and m.id is distinct from p_except;
$$;

revoke all on function public._account_closure_notify_admins(text, text, uuid)
  from public, anon, authenticated, service_role;
