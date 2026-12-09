-- ============================================================================
-- הסתרת נכס בודד ממשרד מסוים, וסיבה לחסימת משרד (ב7, סעיפים 05/3 ו-05/4)
-- ============================================================================
--
-- ההחרגה היום היא לכל נכסי הסוכן/ת: `agent_share_exclusions` (agent_id, agency_id).
-- סוכן/ת שרוצה לפתוח נכס לשת"פ **חוץ ממשרד אחד** (מתחרה ישיר, לקוח שכבר שייך
-- למשרד אחר) צריך/ה להסיר את המשרד מכל הנכסים. מעכשיו:
--
--   * `property_share_exclusions (property_id, agency_id, reason)`: החרגה לנכס
--     אחד. שורה = "אל תפיץ את הנכס הזה למשרד הזה".
--   * `agent_share_exclusions.reason`: סיבה לחסימת המשרד כולו.
--   * הסיבה היא **של הסוכן/ת בלבד**. המשרד המוחרג לא רואה אותה ולא מקבל הודעה.
--
-- הכתיבה רק דרך `set_property_share_exclusion` (בעלות על הנכס מה-JWT; הסרת
-- ההפצה הקיימת באותה טרנזקציה). הסרת החרגה **לא** מפיצה מחדש: זה "עדכון הפצה".
--
-- המנועים שמפיצים: `share_property_for_agent` ו-`unpublished_collab_fanout`
-- (העתק מלא של מה שרץ, ‏md5 של הגוף זהה לפרודקשן ב-9.12.2026, פרט להחרגה).
-- `share_backfill_for_agency` לא נוגע: משרד חדש לא יכול להיות מוחרג מראש.
-- אידמפוטנטית.
-- ============================================================================

create table if not exists public.property_share_exclusions (
  property_id uuid not null references public.properties(id) on delete cascade,
  agency_id   uuid not null references public.agencies(id)   on delete cascade,
  reason      text check (reason is null or char_length(reason) <= 200),
  created_at  timestamptz not null default now(),
  primary key (property_id, agency_id)
);

comment on table public.property_share_exclusions is
  'משרדים שהסוכן/ת בחר/ה לא להפיץ אליהם נכס מסוים. הכתיבה רק דרך set_property_share_exclusion. הסיבה נראית לבעל/ת הנכס בלבד, לא למשרד המוחרג.';

create index if not exists property_share_exclusions_agency_idx
  on public.property_share_exclusions (agency_id);

alter table public.property_share_exclusions enable row level security;
revoke all on table public.property_share_exclusions from public, anon, authenticated;
grant select on table public.property_share_exclusions to authenticated;
grant all on table public.property_share_exclusions to service_role;

drop policy if exists "owner reads property share exclusions" on public.property_share_exclusions;
create policy "owner reads property share exclusions"
  on public.property_share_exclusions for select
  using (exists (select 1 from public.properties p
                  where p.id = property_id and p.agent_id = public.current_agent_id()));

alter table public.agent_share_exclusions
  add column if not exists reason text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'agent_share_exclusions_reason_check'
                    and conrelid = 'public.agent_share_exclusions'::regclass) then
    alter table public.agent_share_exclusions
      add constraint agent_share_exclusions_reason_check
      check (reason is null or char_length(reason) <= 200);
  end if;
end $$;

comment on column public.agent_share_exclusions.reason is
  'למה הסוכן/ת חסם/ה את המשרד. של הסוכן/ת בלבד: לא נראית למשרד המוחרג.';

create or replace function public.set_property_share_exclusion(
  p_property_id uuid,
  p_agency_id   uuid,
  p_excluded    boolean,
  p_reason      text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.agency_members%rowtype;
  v_prop  public.properties%rowtype;
  v_total int;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_agent from public.agency_members
   where id = public.current_agent_id() and active = true;
  if not found then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  select * into v_prop from public.properties where id = p_property_id for update;
  if not found then
    return jsonb_build_object('error', 'property_not_found');
  end if;
  if v_prop.agent_id is distinct from v_agent.id then
    return jsonb_build_object('error', 'not_your_property');
  end if;
  if p_agency_id is null or p_agency_id is not distinct from v_agent.agency_id
     or not exists (select 1 from public.agencies where id = p_agency_id) then
    return jsonb_build_object('error', 'invalid_agency');
  end if;
  if v_reason is not null and char_length(v_reason) > 200 then
    v_reason := left(v_reason, 200);
  end if;

  if p_excluded then
    insert into public.property_share_exclusions (property_id, agency_id, reason)
    values (p_property_id, p_agency_id, v_reason)
    on conflict (property_id, agency_id) do update set reason = excluded.reason;
    -- ההפצה הקיימת למשרד הזה יורדת באותה טרנזקציה
    delete from public.property_shares
     where property_id = p_property_id and shared_with_agency_id = p_agency_id;
    select count(*) into v_total from public.property_shares where property_id = p_property_id;
    if v_prop.shared_with_partners and v_total = 0 then
      update public.properties set shared_with_partners = false, shared_at = null
       where id = p_property_id;
    end if;
  else
    delete from public.property_share_exclusions
     where property_id = p_property_id and agency_id = p_agency_id;
    select count(*) into v_total from public.property_shares where property_id = p_property_id;
  end if;

  return jsonb_build_object('success', true, 'excluded', p_excluded, 'shared_count', v_total);
end;
$$;

comment on function public.set_property_share_exclusion(uuid, uuid, boolean, text) is
  'מחריג או מחזיר משרד לנכס אחד של הסוכן/ת המחובר/ת. החרגה מורידה את ההפצה הקיימת; החזרה לא מפיצה מחדש (עדכון הפצה). הסקיל new-migration.';
revoke all on function public.set_property_share_exclusion(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.set_property_share_exclusion(uuid, uuid, boolean, text) to authenticated, service_role;

create or replace function public.share_property_for_agent(
  p_agent_id    uuid,
  p_property_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent       public.agency_members%rowtype;
  v_prop        public.properties%rowtype;
  v_agency_name text;
  v_added       int := 0;
  v_revoked     int := 0;
  v_total       int := 0;
begin
  select * into v_agent from public.agency_members
   where id = p_agent_id and active = true;
  if not found then
    return jsonb_build_object('error', 'agent_not_found');
  end if;
  if v_agent.agency_id is null then
    return jsonb_build_object('error', 'agent_without_agency');
  end if;

  -- ‏for update מסדר שתי בקשות מקבילות בטור, כך שהספירה המוחזרת לא תשקר
  select * into v_prop from public.properties where id = p_property_id for update;
  if not found then
    return jsonb_build_object('error', 'property_not_found');
  end if;
  if v_prop.agent_id <> v_agent.id then
    return jsonb_build_object('error', 'not_your_property');
  end if;
  if v_prop.status <> 'active' then
    return jsonb_build_object('error', 'property_not_active');
  end if;

  select name into v_agency_name from public.agencies where id = v_agent.agency_id;

  -- ביטול הפצות למשרדים שהוסרו מרשימת השת"פ מאז ההפצה הקודמת
  -- (וגם למשרד של הסוכן/ת עצמו/ה, אם השתנה שיוך המשרד מאז)
  delete from public.property_shares ps
   where ps.property_id = p_property_id
     and (ps.shared_with_agency_id = v_agent.agency_id
          or exists (select 1 from public.agent_share_exclusions ex
                      where ex.agent_id = v_agent.id
                        and ex.agency_id = ps.shared_with_agency_id)
          or exists (select 1 from public.property_share_exclusions pe
                      where pe.property_id = ps.property_id
                        and pe.agency_id = ps.shared_with_agency_id));
  get diagnostics v_revoked = row_count;

  -- ההפצה עצמה + ההתראות, בהצהרה אחת. ה-CTE של ההתראות נשען על ה-returning
  -- של ההוספה, ולכן מי שכבר קיבל את הנכס בעבר (on conflict do nothing) לא
  -- מקבל התראה שנייה על אותו נכס.
  with targets as (
    select a.id
      from public.agencies a
     where a.id is distinct from v_agent.agency_id
       and not exists (select 1 from public.agent_share_exclusions ex
                        where ex.agent_id = v_agent.id and ex.agency_id = a.id)
       and not exists (select 1 from public.property_share_exclusions pe
                        where pe.property_id = p_property_id and pe.agency_id = a.id)
  ),
  ins as (
    insert into public.property_shares
      (property_id, owner_agent_id, owner_agency_id, shared_with_agency_id)
    select p_property_id, v_agent.id, v_agent.agency_id, t.id from targets t
    on conflict (property_id, shared_with_agency_id) do nothing
    returning shared_with_agency_id
  ),
  notified as (
    insert into public.notifications (agent_id, type, title, body, related_property_id, suppress_push)
    select m.id,
           'system',
           'נכס חדש שותף איתך',
           coalesce(v_agency_name, 'משרד שותף') || ' שיתף/ה איתך נכס: ' || v_prop.title,
           p_property_id,
           false
      from ins
      join public.agency_members m
        on m.agency_id = ins.shared_with_agency_id
       and m.active = true
     -- תחום ואזורי הפעילות (20270711090000): השיתוף לכולם, הצלצול רק למי שמתאים
     where public.agent_share_fit(m.id, v_prop.category, v_prop.city_id)
    returning 1
  )
  select count(*) into v_added from ins;

  select count(*) into v_total from public.property_shares where property_id = p_property_id;

  -- ‏0 משרדים = הוסרו כולם מרשימת השת"פ (או שאין עדיין משרד נוסף בפלטפורמה).
  -- במקרה כזה הדגל נשאר כבוי, כדי שלא תופיע תגית "משותף" על נכס שאיש לא קיבל.
  update public.properties
     set shared_with_partners = (v_total > 0),
         shared_at            = case when v_total > 0 then now() else null end,
         updated_at           = now()
   where id = p_property_id;

  return jsonb_build_object(
    'success',      true,
    'shared_count', v_total,
    'newly_shared', v_added,
    'revoked',      v_revoked,
    'title',        v_prop.title
  );
end;
$$;

create or replace function public.unpublished_collab_fanout(p_property_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prop public.properties%rowtype;
  v_agent public.agency_members%rowtype;
  v_on int;
  v_cap int;
  v_agency_name text;
  v_n int := 0;
begin
  select coalesce(value::int, 0) into v_on
    from public.pricing_config where key = 'gabriela_collab_share_enabled';
  if coalesce(v_on, 0) <> 1 then
    return jsonb_build_object('ok', true, 'shared', false, 'reason', 'flag_off');
  end if;
  -- מול בקשה מהכרטיס וסבב שמרוקן בקשות שנרשמו כשהדגל היה כבוי.
  perform pg_advisory_xact_lock(281900002);

  select * into v_prop from public.properties where id = p_property_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'property_not_found');
  end if;
  if v_prop.status is distinct from 'active' then
    return jsonb_build_object('ok', true, 'shared', false, 'reason', 'waiting_for_publish');
  end if;
  if not exists (
    select 1 from public.unpublished_collab_opt_in o
     where o.property_id = p_property_id and o.agent_id = v_prop.agent_id
  ) then
    return jsonb_build_object('ok', true, 'shared', false, 'reason', 'no_opt_in');
  end if;
  if exists (
    select 1 from public.unpublished_collab_opt_in o
     where o.property_id = p_property_id and o.fanout_at is not null
  ) then
    return jsonb_build_object('ok', true, 'shared', false, 'reason', 'already_sent');
  end if;

  select * into v_agent from public.agency_members where id = v_prop.agent_id and active;
  if not found or v_agent.agency_id is null then
    return jsonb_build_object('ok', false, 'error', 'agent_not_found');
  end if;

  select coalesce(value::int, 5) into v_cap
    from public.pricing_config where key = 'gabriela_collab_fanout_cap';
  v_cap := least(greatest(coalesce(v_cap, 5), 1), 20);
  select name into v_agency_name from public.agencies where id = v_agent.agency_id;

  -- לא agent_share_fit: שם משרד בלי שווקים מתאים לכל עיר, והסדר
  -- לפי uuid נתן תמיד לאותם משרדים. כאן חובה שוק של העיר, ואז מי
  -- שקיבל הכי מזמן, ואז הגרלה. בתוך משרד נבחרת סוכן/ת אחת בהגרלה.
  with eligible as (
    select m.id as agent_id,
           m.agency_id,
           coalesce(off.last_offer, '-infinity'::timestamptz) as last_offer
      from public.agency_members m
      join public.agencies g on g.id = m.agency_id
      left join lateral (
        select max(ps.created_at) as last_offer
          from public.property_shares ps
         where ps.shared_with_agency_id = m.agency_id
      ) off on true
     where m.agency_id is distinct from v_agent.agency_id
       and m.active
       and m.license_status in ('verified', 'manual')
       and v_prop.city_id is not null
       and exists (
             select 1
               from public.cities c
              where c.id = v_prop.city_id
                and c.market_slug is not null
                and c.market_slug = any (
                  coalesce(m.service_markets, '{}'::text[])
                  || coalesce(g.service_markets, '{}'::text[])
                )
           )
       and (
             coalesce(m.property_scope, g.property_scope, 'all') = 'all'
             or (
               coalesce(m.property_scope, g.property_scope, 'all') = 'private'
               and v_prop.category is distinct from 'commercial'
             )
             or (
               coalesce(m.property_scope, g.property_scope, 'all') = 'commercial'
               and v_prop.category = 'commercial'
             )
           )
       and not exists (
             select 1 from public.agent_share_exclusions ex
              where ex.agent_id = v_agent.id and ex.agency_id = m.agency_id
           )
       and not exists (
             select 1 from public.property_share_exclusions pe
              where pe.property_id = p_property_id and pe.agency_id = m.agency_id
           )
  ),
  ranked as (
    select agent_id, agency_id, last_offer,
           row_number() over (partition by agency_id order by random()) as rn
      from eligible
  ),
  picked as materialized (
    select agent_id, agency_id
      from ranked
     where rn = 1
     order by last_offer, random()
     limit v_cap
  ),
  ins as (
    insert into public.property_shares
      (property_id, owner_agent_id, owner_agency_id, shared_with_agency_id)
    select p_property_id, v_agent.id, v_agent.agency_id, p.agency_id from picked p
    on conflict (property_id, shared_with_agency_id) do nothing
    returning shared_with_agency_id
  ),
  noted as (
    -- ההתראה רק למשרד שהשורה שלו נכתבה עכשיו. בלי ה-join ה-insert
    -- של השיתוף אינו חלק מהשאילתה, ושיתוף קיים לא מקבל הודעה שנייה.
    insert into public.notifications (agent_id, type, title, body, related_property_id, suppress_push)
    select p.agent_id,
           'collab_offer',
           'נכס נפתח לשת״פ',
           left(coalesce(v_agency_name, 'משרד')
             || ' פתח/ה נכס לשת״פ: '
             || coalesce(nullif(btrim(v_prop.title), ''), 'נכס')
             || case when nullif(btrim(v_prop.city), '') is not null
                     then ' ב' || btrim(v_prop.city) else '' end
             || '. הפרטים בכרטיס המשותף, בלי מספר טלפון בהודעה.', 500),
           p_property_id,
           false
      from picked p
      join ins i on i.shared_with_agency_id = p.agency_id
    returning 1
  )
  select count(*) into v_n from noted;

  update public.properties
     set shared_with_partners = true,
         shared_at = coalesce(shared_at, now()),
         updated_at = now()
   where id = p_property_id
     and v_n > 0;

  update public.unpublished_collab_opt_in
     set fanout_at = case when v_n > 0 then now() else fanout_at end,
         fanout_count = v_n
   where property_id = p_property_id;

  return jsonb_build_object('ok', true, 'shared', v_n > 0, 'notified', v_n);
end $$;

-- "מה חדש": טיוטה בלבד, תומר מאשר/ת ומפרסם/ת (הסקיל whats-new).
select public.crm_update_propose(
  'property-share-exclusion',
  'שת״פ על נכס, בלי משרד מסוים',
  E'בנכס שפתוח לשת״פ יש כפתור חדש: "הסתרה ממשרד". בוחרים משרד, אפשר לרשום סיבה, והנכס הזה יוסר ממנו ולא יופץ אליו שוב, בלי לגעת בשאר הנכסים שלכם.\n\n• הסיבה נראית רק לכם, המשרד לא מקבל הודעה\n• גם חסימה של משרד כולו, ברשימת "משרדי שיתוף פעולה", מקבלת עכשיו שדה סיבה\n• הסרת ההחרגה לא מפיצה מחדש לבד: לחצו "עדכון הפצה"',
  'all',
  'accProperties');
