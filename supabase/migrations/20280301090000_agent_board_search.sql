-- ============================================================================
-- חיפוש חופשי במלאי הלוחות (יד2 / מדלן) ב-CRM (ב1, סעיף 01/1)
--
-- עד היום הלוחות נראו רק דרך גבריאלה ומגירת ההתאמות של כרטיס לקוח/ה. סוכן/ת שרוצה
-- לבדוק "מה יש בעפולה עד 1.5 מיליון" בלי לפתוח כרטיס לא יכול/ה.
--
-- agent_board_search בונה כרטיס לקוח/ה זמני (לא נשמר) מהסינון ומריצה עליו את
-- client_board_matches, ולכן הדירוג והכללים זהים למגירה: מאפיין שהמודעה לא ציינה
-- הוא "לא צוין" ולא "אין" (features_unverified), אזור שלא זוהה אינו התאמה, ומגרש
-- רק כשביקשו מגרש. אין כאן חישוב ואין עותק של המנוע.
--
-- רק מפתחות מהרשימה הסגורה נקראים מהסינון. שום דבר אינו נכתב. עד 5 ערים, ו-20 תוצאות.
-- אידמפוטנטית.
-- ============================================================================

create or replace function public.agent_board_search(p_filters jsonb, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agent  uuid := public.current_agent_id();
  v_f      jsonb := coalesce(p_filters, '{}'::jsonb);
  v_obj    jsonb;
  v_client public.agent_clients;
begin
  if v_agent is null then
    return null;
  end if;
  if jsonb_typeof(v_f) <> 'object' or coalesce(v_f ->> 'deal_type', '') not in ('sale', 'rent') then
    return jsonb_build_object('error', 'invalid_filters');
  end if;

  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_obj
    from jsonb_each(v_f) e
   where e.key = any (array[
     'deal_type', 'cities', 'neighborhood_id', 'min_price', 'max_price',
     'min_rooms', 'max_rooms', 'min_size_sqm', 'max_size_sqm', 'max_floor',
     'property_types', 'required_features', 'preferred_features'
   ]);

  begin
    v_client := jsonb_populate_record(null::public.agent_clients, v_obj || jsonb_build_object(
      'id', '00000000-0000-0000-0000-000000000001',
      'agent_id', v_agent,
      'client_kind', 'seeker',
      'category', 'residential'));
  exception when others then
    return jsonb_build_object('error', 'invalid_filters');
  end;

  if cardinality(coalesce(v_client.cities, '{}'::text[])) > 5 then
    return jsonb_build_object('error', 'too_many_cities');
  end if;

  return public.client_board_matches(v_client, p_limit, '{}'::text[]);
end $$;

comment on function public.agent_board_search(jsonb, int) is
  'חיפוש חופשי במלאי הלוחות יד2/מדלן ל-CRM: כרטיס לקוח/ה זמני מהסינון, ואותו client_board_matches של מגירת ההתאמות. קריאה בלבד, רק לסוכן/ת מחובר/ת.';
revoke all on function public.agent_board_search(jsonb, int) from public, anon, authenticated;
grant execute on function public.agent_board_search(jsonb, int) to authenticated, service_role;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'board-search',
  'חיפוש חופשי בלוחות יד 2 ומדלן',
  E'בתפריט, תחת "עוד", יש "חיפוש בלוחות": בוחרים עיר, מחיר, חדרים וסוג נכס ורואים מודעות מיד 2 ומדלן בלי לפתוח כרטיס לקוח/ה.\n\n• אותו דירוג של מגירת ההתאמות בכרטיס לקוח/ה\n• מאפיין שהמודעה לא ציינה מסומן "לוודא במודעה", לא נפסל\n• אלה מודעות ציבוריות, לא נכסים שלכם או של המשרד, והקישור פותח את המודעה במקור',
  'all',
  'accClients');
