-- ============================================================================
-- שלוש השלמות להתראות של הסוכן/ת: שם הלקוח/ה והציון בליד מודעת לוח, התראה על
-- ירידת מחיר במודעת לוח שמתאימה ללקוח/ה, וסדר היום בבוקר
--
-- ## מה חסר היום (בדיקת פערים מול מתחרים, 7.12.2026)
--
-- 1. מודעה חדשה מיד2 או ממדלן שנולדת כליד לסוכן/ת (scraped_lead_add) יוצאת
--    בהתראת new_lead שגופה "עפולה · דירה · מכירה · פתוח". הסוכן/ת נבחר/ה כי
--    יש לו/ה לקוח/ה שמחפש/ת כזה, אבל ההודעה אינה אומרת מי ולא כמה ההתאמה
--    טובה: מגלים את זה רק אחרי פתיחת הליד (lead_matches).
-- 2. listing_inventory_price_history נכתבת מ-19.11.2026 ומשמשת רק לדירוג
--    ולתווית "ירד מ-" במגירת ההתאמות ולדוח ה-CMA. שום דבר אינו מודיע לסוכן/ת
--    שמודעה שמתאימה ללקוח/ה שלו/ה ירדה במחיר.
-- 3. היומן מתריע על כל פריט במועדו, ו"מה יש לי היום" עונה רק כששואלים. אין
--    הודעה אחת בבוקר עם מה שמחכה היום (קיים רק לצוות ההטמעה: daily_digest).
--
-- ## מה נכנס
--
-- א. board_listing_client_fit: הלקוחות שמודעת לוח אחת מתאימה להם, דרך
--    client_property_match (מקור האמת לציון, הסקיל client-matching) על נכס
--    בזיכרון. אותו מיפוי של client_board_matches (20271215090000): סוג הנכס
--    בכתיב של האתר, מגרש רק למי שביקש מגרש, ודרישות החובה מוותרות למנוע כי
--    מאפיין שלא צוין במודעה הוא "לא צוין" ולא "אין".
-- ב. notify_agent_on_new_lead: הגוף שבפרודקשן (md5(prosrc) =
--    a249911377e5da0118be39746a134f45, נבדק 7.12.2026, זהה ל-20271117150000)
--    ועוד בלוק אחד: בליד מודעת לוח הגוף מקבל "מתאים ל<שם> (NN%)". רק לקוחות
--    של אותו/ה סוכן/ת. כל כשל בבלוק נבלע: התראה בלי השורה עדיפה על ליד
--    שלא נקלט.
-- ג. board_price_drop_alerts + board_price_drop_run: פעם ביום (board_price_drop_time,
--    שעון ישראל) נאספות המודעות שירדו במחיר ב-48 השעות האחרונות, ולכל סוכן/ת
--    יוצאת התראת board_price_drop אחת לכל היותר. הטבלה היא מה שמונע התראה
--    שנייה על אותה ירידה. סוכן/ת בשקט מדולג/ת, והשורות מחכות לו/ה עד 7 ימים.
--    כללי המלאי נשמרים: אין ליד, אין חיוב, אין פנייה לבעלים, והסוכן/ת מגיע/ה
--    למודעה מכפתור במגירת ההתאמות של הלקוח/ה.
-- ד. agent_agenda_daily_run: בבוקר (agenda_daily_time, ועד שלוש שעות אחריו, כדי
--    שסוכן/ת ששעות השקט שלו/ה נגמרות מאוחר יותר יקבל/תקבל גם כן), פעם ביום,
--    רק למי שהיומן פתוח לו/ה (agent_agenda_enabled) ורק ביום שיש בו פריט.
-- ה. שני סוגי התראה דרך notification_types_add (הסקיל agent-notifications,
--    סעיף 4): הפעמון (NOTIF_TYPES) ו-ACC_BY_TYPE באותו PR.
--
-- שני הסוגים הם "כל השאר" בוואטסאפ: לא עדיפות ולא רקע. הם נספרים בתקרה
-- היומית, ושעות וימי השקט נבדקים גם כאן וגם בשליחה. שתי הפונקציות כותבות
-- שורה אחת לסוכן/ת ביום לכל היותר.
--
-- אידמפוטנטית. service_role בלבד. docs/listing-inventory.md, docs/agent-agenda.md
-- ============================================================================

select public.notification_types_add(array['board_price_drop', 'agenda_daily']);

-- במחזור ההתראות: סדר היום עם הפגישות, וירידת מחיר עם ההתאמות.
-- notif_cadence_test.mjs דורש את זה גם ב-_shared/notif-cadence.ts וב-crm-settings.js.
insert into public.notif_cadence_group_map (notif_type, cadence_group) values
  ('agenda_daily', 'meetings'),
  ('board_price_drop', 'matches')
on conflict (notif_type) do nothing;

insert into public.pricing_config (key, value, description) values
  ('board_price_drop_enabled', 1,
   'התראה לסוכן/ת על מודעת לוח (יד2 / מדלן) שירדה במחיר ומתאימה ללקוח/ה שלו/ה. 0 מכבה. אחת ביום לכל היותר.'),
  ('board_price_drop_time', 1437,
   'שעת ההתראה על ירידות מחיר בלוחות, שעון ישראל, שעה-ודקה (1437 = 14:37). נשלחת בעשר הדקות שמתחילות בה.'),
  ('board_price_drop_min_pct', 3,
   'ירידת מחיר קטנה מהאחוז הזה אינה מתריעה. תיקון של כמה מאות שקלים אינו ירידה.'),
  ('board_price_drop_min_score', 70,
   'ציון ההתאמה (client_property_match) שממנו ירידת מחיר במודעת לוח מתריעה. המגירה מציגה מ-50; התראה דורשת יותר.'),
  ('agenda_daily_enabled', 1,
   'סדר היום בבוקר: הודעה אחת עם הפגישות והמשימות של היום, למי שהיומן פתוח לו/ה. 0 מכבה.'),
  ('agenda_daily_time', 800,
   'שעת סדר היום, שעון ישראל, שעה-ודקה (800 = 08:00). נשלח עד שלוש שעות אחריה למי ששעות השקט שלו/ה נגמרות מאוחר יותר.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- א. הלקוחות שמודעת לוח אחת מתאימה להם
-- ---------------------------------------------------------------------------
create or replace function public.board_listing_client_fit(
  p_agent     uuid,      -- null: כל הסוכנים הפעילים
  p_deal      text,
  p_city      text,
  p_city_id   uuid,
  p_type      text,      -- סוג הנכס כפי שכתוב בלוח
  p_rooms     numeric,
  p_price     numeric,
  p_size      numeric,
  p_floor     int,
  p_hood      text,      -- שם השכונה שבמודעה, אם יש
  p_hood_id   uuid,
  p_features  text[],
  p_min_score int default 50
)
returns table (client_id uuid, agent_id uuid, full_name text, score int)
language sql
stable
security definer
set search_path = ''
as $$
  with l as (
    select public.board_listing_kind(p_type) as kind,
           public.board_listing_site_type(p_type) as site_type,
           case when p_price is not null and p_price > 0 and p_price <> 'NaN'::numeric
                then p_price end as price
  )
  select ac.id, ac.agent_id, ac.full_name, m.score
    from l
    join public.agent_clients ac
      on ac.status = 'active'
     and ac.client_kind = 'seeker'
     and ac.deal_type = p_deal
     -- כרטיס בלי עיר מתאים לכל נכס, ולכן אינו "מחפש/ת כזה"
     and cardinality(coalesce(ac.cities, '{}'::text[])) > 0
    join public.agency_members am on am.id = ac.agent_id and am.active
    cross join lateral public.client_property_match(
      -- בלי מחיר במודעה, התקציב של הלקוח/ה לא נבדק (נכס בלי מחיר נפסל
      -- במנוע), ובלי סוג, הסוג לא נבדק. כמו lead_matches בליד בעלים.
      jsonb_populate_record(ac,
        case when l.price is null then '{"min_price": null, "max_price": null}'::jsonb else '{}'::jsonb end
        || case when l.site_type is null then '{"property_types": []}'::jsonb else '{}'::jsonb end),
      jsonb_populate_record(null::public.properties, jsonb_build_object(
        'status', 'active',
        'deal_type', p_deal,
        -- מגרש אינו "מגורים" או "מסחרי" במודעת לוח: הוא מקבל את הקטגוריה ואת
        -- שם הסוג שבכרטיס, אם הכרטיס מבקש מגרש (client_board_matches).
        'category', case when l.kind = 'land' then ac.category else 'residential' end,
        'property_type', case
            when l.kind = 'land' then coalesce(
              (select t from unnest(coalesce(ac.property_types, '{}'::text[])) t
                where t in ('מגרש', 'מגרשים') limit 1), l.site_type)
            else l.site_type end,
        'price', l.price,
        'rooms', p_rooms,
        'size_sqm', p_size,
        'floor', p_floor,
        'city', p_city,
        'city_id', p_city_id,
        'neighborhood_id', case
            when ac.neighborhood_id is not null and p_hood is not null
                 and ac.neighborhood_id = any (public.neighborhood_ids_for(p_city, p_hood))
              then ac.neighborhood_id
            else p_hood_id end,
        'features', coalesce(p_features, '{}'::text[]))),
      -- מאפיין שלא צוין במודעה אינו "אין": דרישות החובה מוותרות למנוע
      coalesce(ac.required_features, '{}'::text[])
    ) m
   where p_deal in ('sale', 'rent')
     and (p_agent is null or ac.agent_id = p_agent)
     -- סוג בלי סיווג (משק, בניין, מסחרי) אינו נכס מגורים ואינו מגרש
     and (l.kind is not null or l.site_type is null and p_type is null)
     and (l.kind is distinct from 'land'
          or coalesce(ac.property_types, '{}'::text[]) && array['מגרש', 'מגרשים'])
     and (l.kind = 'land' or ac.category = 'residential')
     and (
       exists (select 1 from unnest(ac.cities) cn(name) where btrim(cn.name) = btrim(p_city))
       or (p_city_id is not null and exists (
             select 1 from unnest(ac.cities) cn(name)
              where p_city_id = any (public.city_ids_for_name(cn.name))))
     )
     -- סינון זול לפני המנוע, אותם גבולות של השער שלו
     and (l.price is null or ac.max_price is null or l.price <= ac.max_price * 1.10)
     and (l.price is null or ac.min_price is null or l.price >= ac.min_price * 0.85)
     and m.score >= greatest(coalesce(p_min_score, 50), 1)
$$;

comment on function public.board_listing_client_fit(uuid, text, text, uuid, text, numeric, numeric, numeric, int, text, uuid, text[], int) is
  'הלקוחות (מחפשים פעילים) שמודעת לוח אחת מתאימה להם, דרך client_property_match על נכס בזיכרון. אותו מיפוי של client_board_matches: סוג בכתיב האתר, מגרש רק למי שביקש, ודרישות החובה מוותרות (לא צוין אינו אין). p_agent null: כל הסוכנים הפעילים. קריאה בלבד. docs/listing-inventory.md';

revoke all on function public.board_listing_client_fit(uuid, text, text, uuid, text, numeric, numeric, numeric, int, text, uuid, text[], int) from public, anon, authenticated;
grant execute on function public.board_listing_client_fit(uuid, text, text, uuid, text, numeric, numeric, numeric, int, text, uuid, text[], int) to service_role;

-- ---------------------------------------------------------------------------
-- ב. ליד מודעת לוח: שם הלקוח/ה והציון בגוף ההתראה
-- ---------------------------------------------------------------------------
create or replace function public.notify_agent_on_new_lead()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_body  text;
  v_where text;
  v_fit_name  text;
  v_fit_score int;
  v_fit_n     int;
begin
  if new.agent_id is null then
    return new;
  end if;
  -- 20270712090000: על שיחה כבר יוצא סיכום בוואטסאפ, ורכישה נעשתה הרגע בלחיצה
  if new.lead_type in ('call', 'store') then
    return new;
  end if;
  -- 20271117150000: הסוכן/ת הזין/ה את הליד בעצמו/ה. אישור הפעמון נכתב מתוך
  -- agent_lead_add (סוג lead_entered), לא כאן: new_lead פותח משימת יומן.
  if new.source = 'agent_entered' then
    return new;
  end if;

  v_title := case new.lead_type
    when 'owner_inbound'         then 'ליד חדש: בעל נכס'
    when 'property_inquiry'      then 'ליד חדש: התעניינות בנכס'
    when 'agent_direct_inquiry'  then 'ליד חדש: פנייה ישירה אליך'
    -- 20270812090000: פוסט בפייסבוק של מי שמחפש/ת, אחרי שהסכים/ה שנחזור
    when 'seeker_inbound'        then 'ליד חדש: מחפש/ת נכס'
    else 'ליד חדש'
  end;

  v_where := coalesce(nullif(new.city, ''), 'עפולה');
  v_body := v_where
    || coalesce(' · ' || nullif(new.property_type, ''), '')
    || case new.deal_type when 'sale' then ' · מכירה' when 'rent' then ' · השכרה' else '' end
    || case when new.status = 'unlocked' then ' · פתוח' else ' · ממתין לפתיחה' end;

  -- 20280122100000: מודעה מיד2 או ממדלן. הסוכן/ת נבחר/ה כי יש לו/ה מי שמחפש/ת
  -- כזה; ההודעה אומרת מי, ובאיזה ציון. פרטי המודעה (חדרים, מחיר, שכונה) אינם
  -- על הליד אלא על השורה ב-scraped_leads, שנכתבה לפני ה-insert הזה באותה
  -- עסקה ומזוהה לפי (source, external_ref). רק לקוחות של הסוכן/ת עצמו/ה.
  -- כשל כאן נבלע: הליד וההתראה חשובים מהשורה הנוספת.
  if new.source in ('yad2', 'madlan') and new.lead_type = 'owner_inbound'
     and new.external_ref is not null then
    begin
      select f.full_name, f.score, f.total
        into v_fit_name, v_fit_score, v_fit_n
        from (
          select x.full_name, x.score, count(*) over () as total
            from public.scraped_leads s
            cross join lateral public.board_listing_client_fit(
              new.agent_id, s.deal_type, s.city, s.city_id, s.property_type,
              s.rooms, s.budget, s.size_sqm, s.floor, null, s.neighborhood_id,
              '{}'::text[], 50) x
           where s.source = new.source and s.external_ref = new.external_ref
           order by x.score desc, x.full_name
           limit 1) f;
      if v_fit_name is not null then
        v_body := v_body || ' · מתאים ל' || btrim(v_fit_name) || ' (' || v_fit_score || '%)'
          || case
               when v_fit_n = 2 then ' ולעוד לקוח/ה'
               when v_fit_n > 2 then ' ולעוד ' || (v_fit_n - 1) || ' לקוחות'
               else '' end;
      end if;
    exception when others then
      null;
    end;
  end if;

  -- suppress_push מפורש (false): ליד מבחוץ חייב להגיע לוואטסאפ, וזה מה
  -- ש-check_notification_backfill דורש מכל insert להצהיר עליו
  insert into public.notifications (agent_id, type, title, body, related_lead_id, suppress_push)
  values (new.agent_id, 'new_lead', v_title, v_body, new.id, false);

  return new;
end;
$$;

revoke all on function public.notify_agent_on_new_lead() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- ג. ירידת מחיר במודעת לוח שמתאימה ללקוח/ה
-- ---------------------------------------------------------------------------
create table if not exists public.board_price_drop_alerts (
  id          uuid primary key default gen_random_uuid(),
  history_id  uuid not null,
  listing_id  uuid not null,
  client_id   uuid not null references public.agent_clients(id) on delete cascade,
  old_price   numeric not null,
  new_price   numeric not null,
  score       int not null,
  created_at  timestamptz not null default now(),
  notified_at timestamptz,
  constraint board_price_drop_alerts_once unique (history_id, client_id)
);

comment on table public.board_price_drop_alerts is
  'ירידת מחיר במודעת לוח (יד2 / מדלן) שהתאימה ללקוח/ה. שורה לכל (שינוי מחיר, לקוח/ה): היא מה שמונע התראה שנייה על אותה ירידה. notified_at ריק = ממתינה להתראת board_price_drop של הסוכן/ת. בלי טלפון ובלי פרטי בעלים. נכתבת רק מ-board_price_drop_run. docs/listing-inventory.md';

create index if not exists board_price_drop_alerts_pending_idx
  on public.board_price_drop_alerts (client_id) where notified_at is null;
create index if not exists board_price_drop_alerts_created_idx
  on public.board_price_drop_alerts (created_at);

alter table public.board_price_drop_alerts enable row level security;
revoke all on table public.board_price_drop_alerts from anon, authenticated;
grant select, insert, update, delete on table public.board_price_drop_alerts to service_role;

create or replace function public.board_price_drop_run()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now      timestamptz := pg_catalog.now();
  v_il_min   int;
  v_hhmm     int;
  v_min_pct  numeric;
  v_min_score int;
  v_sent     int := 0;
  r          record;
  t          record;
  v_title    text;
  v_body     text;
  v_from     int;
begin
  if coalesce((select c.value::int from public.pricing_config c
                where c.key = 'board_price_drop_enabled'), 0) <> 1 then
    return 0;
  end if;
  -- ה-cron רץ כל חמש דקות; עובדים רק בעשר הדקות שמתחילות בשעה שבהגדרה,
  -- בשעון ישראל (קיץ וחורף). כמו client_match_digest_run.
  v_hhmm := coalesce((select c.value::int from public.pricing_config c
                       where c.key = 'board_price_drop_time'), 1437);
  v_il_min := extract(hour   from (v_now at time zone 'Asia/Jerusalem'))::int * 60
            + extract(minute from (v_now at time zone 'Asia/Jerusalem'))::int;
  v_from   := (v_hhmm / 100) * 60 + v_hhmm % 100;
  if v_il_min < v_from or v_il_min >= v_from + 10 then
    return 0;
  end if;
  -- שתי הרצות באותו חלון לא אוספות ולא שולחות במקביל
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('board_price_drop_run'));

  v_min_pct := greatest(coalesce((select c.value from public.pricing_config c
                                   where c.key = 'board_price_drop_min_pct'), 3), 0);
  v_min_score := greatest(coalesce((select c.value::int from public.pricing_config c
                                     where c.key = 'board_price_drop_min_score'), 70), 50);

  delete from public.board_price_drop_alerts a
   where a.created_at < v_now - interval '30 days';

  -- 1. איסוף: הירידה האחרונה של כל מודעה ב-48 השעות האחרונות, רק מודעה
  --    שעדיין באוויר ובמחיר שאליו ירדה. ירידה ליותר מחצי היא תיקון הקלדה
  --    ולא ירידה (אותו גבול של client_board_matches).
  insert into public.board_price_drop_alerts
    (history_id, listing_id, client_id, old_price, new_price, score)
  select d.history_id, i.id, f.client_id, d.old_price, d.new_price, f.score
    from (
      select distinct on (h.listing_id)
             h.id as history_id, h.listing_id, h.old_price, h.new_price
        from public.listing_inventory_price_history h
       where h.changed_at > v_now - interval '48 hours'
       order by h.listing_id, h.changed_at desc, h.id desc
    ) d
    join public.listing_inventory i on i.id = d.listing_id
    cross join lateral public.board_listing_client_fit(
      null, i.deal_type, i.city, i.city_id, i.property_type, i.rooms, i.price,
      i.size_sqm, i.floor, i.neighborhood, i.neighborhood_id,
      -- כמו client_board_matches: מה שהעותק הכפול בלוח השני ציין נכון גם לשורה הזו
      coalesce(i.features, '{}'::text[]) || coalesce((
        select array_agg(distinct x)
          from public.listing_inventory dup, unnest(dup.features) x
         where dup.duplicate_of = i.id and dup.removed_at is null), '{}'::text[]),
      v_min_score) f
   where d.new_price < d.old_price
     and d.new_price >= d.old_price * 0.5
     and (d.old_price - d.new_price) * 100 >= d.old_price * v_min_pct
     and i.removed_at is null
     and i.price = d.new_price
     and not coalesce(i.is_duplicate, false)
     and i.source in ('yad2', 'madlan')
     and i.url ~ '^https://(www\.)?(yad2|madlan)\.co\.il/'
  on conflict (history_id, client_id) do nothing;

  -- 2. התראה אחת לסוכן/ת, על מה שממתין לו/ה ועדיין נכון. סוכן/ת בשקט
  --    מדולג/ת והשורות מחכות (עד 7 ימים), כמו בסיכום ההתאמות.
  for r in
    select c.agent_id,
           count(*)::int                    as n_pairs,
           count(distinct a.listing_id)::int as n_listings,
           case when count(distinct a.client_id) = 1 then (array_agg(a.client_id))[1] end as one_client
      from public.board_price_drop_alerts a
      join public.agent_clients c on c.id = a.client_id and c.status = 'active'
      join public.agency_members m on m.id = c.agent_id and m.active
      join public.listing_inventory i
        on i.id = a.listing_id and i.removed_at is null and i.price = a.new_price
      left join public.agent_reminder_preferences rp on rp.agent_id = c.agent_id
     where a.notified_at is null
       and a.created_at > v_now - interval '7 days'
       and not public.agent_reminder_quiet_now(
             coalesce(rp.quiet_from_hour, 21),
             coalesce(rp.quiet_to_hour, 8),
             coalesce(rp.quiet_days, '{5,6}'::smallint[]))
       -- אחת ביום: גם אם השעה בהגדרה הוזזה באמצע היום
       and not exists (
             select 1 from public.notifications n
              where n.agent_id = c.agent_id and n.type = 'board_price_drop'
                and n.created_at > v_now - interval '20 hours')
     group by c.agent_id
  loop
    -- השורה המובילה: הציון הגבוה, ואחריו הירידה הגדולה
    select c.id as client_id, btrim(c.full_name) as client_name, a.score,
           a.old_price, a.new_price, i.deal_type,
           concat_ws(' ',
             coalesce(public.board_listing_site_type(i.property_type), 'נכס'),
             case when i.rooms is not null then (i.rooms::float8)::text || ' חד׳' end) as what,
           concat_ws(', ', nullif(btrim(coalesce(i.neighborhood, '')), ''),
                     nullif(btrim(coalesce(i.city, '')), '')) as place
      into t
      from public.board_price_drop_alerts a
      join public.agent_clients c on c.id = a.client_id and c.status = 'active'
      join public.listing_inventory i
        on i.id = a.listing_id and i.removed_at is null and i.price = a.new_price
     where c.agent_id = r.agent_id
       and a.notified_at is null
       and a.created_at > v_now - interval '7 days'
     order by a.score desc, (a.old_price - a.new_price) / a.old_price desc, a.created_at desc
     limit 1;
    if not found then
      continue;
    end if;

    v_title := case
      when r.n_listings > 1 then 'ירידת מחיר ב-' || r.n_listings || ' מודעות שמתאימות ללקוחות שלך'
      when r.one_client is not null then 'ירידת מחיר במודעה שמתאימה ל' || t.client_name
      else 'ירידת מחיר במודעה שמתאימה ללקוחות שלך' end;
    v_body := t.what || coalesce(' ב' || nullif(t.place, ''), '')
      || ': ירדה מ-₪' || pg_catalog.to_char(t.old_price, 'FM999,999,999')
      || ' ל-₪' || pg_catalog.to_char(t.new_price, 'FM999,999,999')
      || case when t.deal_type = 'rent' then ' לחודש' else '' end
      || ' · מתאימה ל' || t.client_name || ' (' || t.score || '%)'
      || case
           when r.n_pairs = 2 then ' · ועוד התאמה אחת למודעה שירדה במחיר'
           when r.n_pairs > 2 then ' · ועוד ' || (r.n_pairs - 1) || ' התאמות למודעות שירדו במחיר'
           else '' end
      || '. המודעה במגירת ההתאמות של הלקוח/ה.';

    -- עם לקוח/ה אחד/ת ההתראה נפתחת על ההתאמות שלו/ה (הסקיל agent-notifications,
    -- סעיף 1). עם כמה אין פריט אחד, והיעד הוא רשימת הלקוחות.
    insert into public.notifications
      (agent_id, type, title, body, related_client_id, action_path, suppress_push)
    values
      (r.agent_id, 'board_price_drop', v_title, v_body, r.one_client,
       case when r.one_client is not null
            then '/crm?goto=accClients&client=' || r.one_client || '&focus=matches' end,
       false);

    -- גם כשהסוכן/ת כיבה/תה את הסוג (ההתראה לא נכתבה): לא חוזרים על אותה ירידה
    update public.board_price_drop_alerts a
       set notified_at = v_now
      from public.agent_clients c
     where c.id = a.client_id and c.agent_id = r.agent_id and a.notified_at is null;

    v_sent := v_sent + 1;
  end loop;

  return v_sent;
end $$;

comment on function public.board_price_drop_run() is
  'ירידות מחיר בלוחות (יד2 / מדלן): פעם ביום ב-board_price_drop_time שעון ישראל אוספת את המודעות שירדו במחיר ב-48 השעות האחרונות ומתאימות ללקוחות (board_listing_client_fit), ושולחת לכל סוכן/ת התראת board_price_drop אחת לכל היותר. סוכן/ת בשקט מדולג/ת והשורות מחכות עד 7 ימים. בלי ליד, חיוב או פנייה לבעלים. pg_cron כל חמש דקות; מחוץ לחלון מחזירה 0.';

revoke all on function public.board_price_drop_run() from public, anon, authenticated;
grant execute on function public.board_price_drop_run() to service_role;

-- ---------------------------------------------------------------------------
-- ד. סדר היום בבוקר
-- ---------------------------------------------------------------------------
create or replace function public.agent_agenda_daily_run()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local  timestamp   := pg_catalog.now() at time zone 'Asia/Jerusalem';
  v_today  date;
  v_start  timestamptz;
  v_end    timestamptz;
  v_hhmm   int;
  v_il_min int;
  v_from   int;
  v_sent   int := 0;
  r        record;
  v_n      int;
  v_lines  text;
  v_late   int;
  v_body   text;
begin
  if coalesce((select c.value::int from public.pricing_config c
                where c.key = 'agenda_daily_enabled'), 0) <> 1 then
    return 0;
  end if;
  v_hhmm := coalesce((select c.value::int from public.pricing_config c
                       where c.key = 'agenda_daily_time'), 800);
  v_from := (v_hhmm / 100) * 60 + v_hhmm % 100;
  v_il_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  -- עד שלוש שעות אחרי השעה: מי ששעות השקט שלו/ה נגמרות ב-9 מקבל/ת ב-9,
  -- ופריסה בצהריים לא שולחת "בוקר טוב" בערב.
  if v_il_min < v_from or v_il_min >= v_from + 180 then
    return 0;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('agent_agenda_daily_run'));

  v_today := v_local::date;
  v_start := v_today::timestamp at time zone 'Asia/Jerusalem';
  v_end   := (v_today + 1)::timestamp at time zone 'Asia/Jerusalem';

  for r in
    select m.id,
           nullif(split_part(btrim(coalesce(m.display_name, '')), ' ', 1), '') as first_name
      from public.agency_members m
      left join public.agent_reminder_preferences rp on rp.agent_id = m.id
     where public.agent_agenda_enabled(m.id)
       -- רק מה שעוד לפנינו היום (הודעה שמגיעה אחרי שעות השקט אינה מונה פגישה שכבר עברה)
       and exists (
             select 1 from public.agent_agenda_items g
              where g.agent_id = m.id and g.status = 'open'
                and g.due_at >= greatest(v_start, pg_catalog.now()) and g.due_at < v_end)
       -- פעם ביום
       and not exists (
             select 1 from public.notifications n
              where n.agent_id = m.id and n.type = 'agenda_daily'
                and n.created_at >= v_start)
       -- מי שכיבה/תה את הסוג: ההתראה ממילא לא נכתבת (notifications_apply_preferences),
       -- ובלי הבדיקה הלולאה הייתה חוזרת אליו/ה בכל הרצה בחלון
       and public.notification_type_enabled(m.id, 'agenda_daily')
       and not public.agent_reminder_quiet_now(
             coalesce(rp.quiet_from_hour, 21),
             coalesce(rp.quiet_to_hour, 8),
             coalesce(rp.quiet_days, '{5,6}'::smallint[]))
  loop
    -- חמשת הראשונים לפי שעה, בשורה אחת: בתבנית של וואטסאפ אין ירידת שורה
    select count(*)::int,
           string_agg(x.line, ' · ' order by x.due_at) filter (where x.rn <= 5)
      into v_n, v_lines
      from (
        select g.due_at,
               pg_catalog.to_char(g.due_at at time zone 'Asia/Jerusalem', 'HH24:MI')
                 || ' ' || left(btrim(g.title), 60) as line,
               row_number() over (order by g.due_at, g.id) as rn
          from public.agent_agenda_items g
         where g.agent_id = r.id and g.status = 'open'
           and g.due_at >= greatest(v_start, pg_catalog.now()) and g.due_at < v_end
      ) x;
    if coalesce(v_n, 0) = 0 then
      continue;
    end if;

    -- מה שנשאר פתוח מהימים הקודמים (עד 30 יום אחורה: ישן יותר אינו "באיחור")
    select count(*)::int into v_late
      from public.agent_agenda_items g
     where g.agent_id = r.id and g.status = 'open'
       and g.due_at < v_start and g.due_at >= v_start - interval '30 days';

    v_body := 'בוקר טוב' || coalesce(' ' || r.first_name, '') || ', היום ביומן: ' || v_lines
      || case
           when v_n = 6 then ' · ועוד פריט אחד'
           when v_n > 6 then ' · ועוד ' || (v_n - 5) || ' פריטים'
           else '' end
      || '.'
      || case
           when v_late = 1 then ' נשאר פתוח מהימים הקודמים: פריט אחד.'
           when v_late > 1 then ' נשארו פתוחים מהימים הקודמים: ' || v_late || ' פריטים.'
           else '' end;

    insert into public.notifications (agent_id, type, title, body, suppress_push)
    values (r.id, 'agenda_daily',
            case when v_n = 1 then 'סדר היום: פריט אחד ביומן'
                 else 'סדר היום: ' || v_n || ' פריטים ביומן' end,
            v_body, false);
    v_sent := v_sent + 1;
  end loop;

  return v_sent;
end $$;

comment on function public.agent_agenda_daily_run() is
  'סדר היום בבוקר: התראת agenda_daily אחת לסוכן/ת עם הפגישות והמשימות של היום (שעון ישראל) ומה שנשאר פתוח מהימים הקודמים. רק למי שהיומן פתוח לו/ה (agent_agenda_enabled), רק ביום שיש בו פריט, פעם ביום, ולא בשעות או בימים שקטים. מ-agenda_daily_time ועד שלוש שעות אחריה. pg_cron כל חמש דקות. docs/agent-agenda.md';

revoke all on function public.agent_agenda_daily_run() from public, anon, authenticated;
grant execute on function public.agent_agenda_daily_run() to service_role;

-- ---------------------------------------------------------------------------
-- ה. התזמון. כל חמש דקות: שתי הפונקציות יוצאות בבדיקה אחת מחוץ לחלון שלהן,
--    והשעה עצמה בשעון ישראל נקבעת ב-pricing_config ולא ב-cron (UTC).
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - board_price_drop_run ו-agent_agenda_daily_run לא תוזמנו';
    return;
  end if;
  perform cron.unschedule('board-price-drop')
    where exists (select 1 from cron.job where jobname = 'board-price-drop');
  perform cron.schedule('board-price-drop', '*/5 * * * *',
                        'select public.board_price_drop_run()');
  perform cron.unschedule('agent-agenda-daily')
    where exists (select 1 from cron.job where jobname = 'agent-agenda-daily');
  perform cron.schedule('agent-agenda-daily', '*/5 * * * *',
                        'select public.agent_agenda_daily_run()');
end $$;

-- ---------------------------------------------------------------------------
-- ו. "מה חדש": טיוטות בלבד, עולות לסוכנים רק באישור של תומר (הסקיל whats-new)
-- ---------------------------------------------------------------------------
select public.crm_update_propose(
  'board-price-drop-alert',
  'התראה כשמודעה מהלוחות יורדת במחיר',
  E'מודעה ביד2 או במדלן שמתאימה ללקוח/ה בקובץ שלך ירדה במחיר? תגיע התראה, לכל היותר פעם ביום.\n\n• בהתראה: שם הלקוח/ה, המחיר הקודם והחדש וציון ההתאמה\n• לחיצה פותחת את ההתאמות של הלקוח/ה, ושם הכפתור למודעה\n• גם ליד חדש מהלוחות אומר עכשיו לאיזה לקוח/ה הוא מתאים ובאיזה ציון\n• אפשר לכבות ב"התראות והודעות"',
  'all',
  'accClients');

select public.crm_update_propose(
  'agenda-daily-morning',
  'סדר היום שלך בוואטסאפ, כל בוקר',
  E'במסלולי הביניים והפרימיום: בבוקר של יום שיש בו פגישות או משימות ביומן תגיע הודעה אחת עם מה שמחכה היום, לפי שעה, ומה שנשאר פתוח מהימים הקודמים.\n\n• רק ביום שיש בו משהו ביומן, ולא בשעות או בימים השקטים שהגדרת\n• התזכורת לפני כל פגישה ממשיכה להגיע כרגיל\n• אפשר לכבות ב"התראות והודעות"',
  'all',
  'accAgenda');

select public.crm_update_propose(
  'crm-waze-save-contact',
  'ניווט לנכס ושמירת לקוח/ה באנשי הקשר',
  E'שני קיצורים לעבודה מהטלפון:\n\n• בכרטיס הנכס: אריח "ניווט" פותח את הכתובת ב-Waze\n• בכרטיס הלקוח/ה: "עוד" ואז "שמירה באנשי הקשר" מוסיף את הלקוח/ה לטלפון\n• במגירת ההתאמות, כל מודעה מהלוחות מציגה עכשיו גם למה הציון שלה אינו 100%',
  'all',
  'accProperties');
