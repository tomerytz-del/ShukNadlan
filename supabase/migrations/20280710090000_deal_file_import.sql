-- ייבוא עסקאות מקובץ (Govmap), ועדיפות קבועה לעפולה, טבריה, בית שאן והסביבה.
-- docs/settlement-deals.md, "ייבוא מקובץ".
--
--   1. deal_import_existing - העסקאות שכבר במאגר ליישוב, כדי שהמסך ב-CRM ישווה
--      את הקובץ מולן לפני כתיבה. קריאה בלבד. market_deals_official סגורה גם
--      ל-authenticated, ולכן זו פונקציה ולא select.
--   2. deal_price_fix - תיקון מחיר של עסקה קיימת, רק בשלושה מקרים שהמסד בודק בעצמו:
--      מחיר שנחתך לאלפים, חצי מהמחיר, או חלק אחד ממכירה בחלקים. Govmap מאחד מ-12.2026
--      מכירה בחלקים למחיר המלא, ובלי התיקון אותה עסקה הייתה נכנסת פעם שנייה.
--   3. deal_sync_plan - הגוף שבפרודקשן (29.12.2026) בתוספת הסדר: אזור העדיפות ראשון.
--   4. מחזור של 6 ימים לערים ולישובים הגדולים באזור, כדי שייכנסו לכל סריקה שבועית.

create or replace function public.deal_import_existing(p_settlement text, p_from date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.deal_sync_caller_ok() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select s.name into v_name from public.deal_settlements s
   where s.name = btrim(coalesce(p_settlement, ''));
  if v_name is null then
    return jsonb_build_object('error', 'unknown_settlement', 'settlement', p_settlement);
  end if;
  return jsonb_build_object(
    'settlement', v_name,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_array(o.id, o.gush, o.helka, o.raw->>'tat_helka',
                                         o.sold_at, o.sale_price, o.size_sqm)
                       order by o.sold_at desc, o.id)
        from public.market_deals_official o
       where o.city = v_name and o.sold_at >= p_from), '[]'::jsonb),
    'gushim', coalesce((
      select jsonb_agg(distinct o.gush) from public.market_deals_official o
       where o.city = v_name and o.gush is not null), '[]'::jsonb));
end $$;

comment on function public.deal_import_existing(text, date) is
  'העסקאות במאגר ליישוב מתאריך, להשוואה מול קובץ Govmap ב-CRM. מנהל/ת פלטפורמה בלבד. docs/settlement-deals.md';
revoke all on function public.deal_import_existing(text, date) from public, anon, authenticated;
grant execute on function public.deal_import_existing(text, date) to authenticated, service_role;

-- p_fixes: [{id, old, new, parts: [מחיר, ...]}]
-- לא קוראת ל-deal_sync_log: המסך קורא מיד אחריה ל-upsert_deals על אותו יישוב, והיא רושמת אותו.
create or replace function public.deal_price_fix(p_settlement text, p_fixes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name    text;
  v_fix     jsonb;
  v_row     public.market_deals_official%rowtype;
  v_old     numeric;
  v_new     numeric;
  v_parts   numeric[];
  v_kind    text;
  v_key     text;
  v_fixed   int := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if not public.deal_sync_caller_ok() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select s.name into v_name from public.deal_settlements s
   where s.name = btrim(coalesce(p_settlement, ''));
  if v_name is null then
    return jsonb_build_object('error', 'unknown_settlement', 'settlement', p_settlement);
  end if;
  if p_fixes is null or jsonb_typeof(p_fixes) <> 'array' then
    return jsonb_build_object('error', 'invalid_payload');
  end if;

  for v_fix in select * from jsonb_array_elements(p_fixes) loop
    v_old := (v_fix->>'old')::numeric;
    v_new := (v_fix->>'new')::numeric;
    v_parts := case when jsonb_typeof(v_fix->'parts') = 'array'
                    then array(select x::numeric from jsonb_array_elements_text(v_fix->'parts') x)
                    else '{}'::numeric[] end;

    select * into v_row from public.market_deals_official o
     where o.id = (v_fix->>'id')::uuid and o.city = v_name and o.sale_price = v_old
     for update;
    if not found then
      v_skipped := v_skipped || jsonb_build_object('id', v_fix->>'id', 'reason', 'changed');
      continue;
    end if;

    v_kind := case
      when v_new is null or v_new <= v_old or v_new > 500000000 then null
      when v_old % 1000 = 0 and floor(v_new / 1000) * 1000 = v_old then 'rounded'
      when v_old * 2 = v_new or floor(v_new / 2000) * 1000 = v_old then 'half'
      when cardinality(v_parts) > 1
           and abs((select sum(p) from unnest(v_parts) p) - v_new) <= cardinality(v_parts)
           and exists (select 1 from unnest(v_parts) p
                        where p = v_old or floor(p / 1000) * 1000 = v_old) then 'part'
      else null end;
    if v_kind is null then
      v_skipped := v_skipped || jsonb_build_object('id', v_fix->>'id', 'reason', 'not_clear');
      continue;
    end if;

    -- אותו מפתח כמו ב-upsert_deals. הוא כולל את המחיר, ולכן משתנה יחד איתו.
    v_key := 'govmap:' || v_row.gush || '-' || v_row.helka || '-' || coalesce(v_row.raw->>'tat_helka', '') || ':'
          || to_char(v_row.sold_at, 'YYYY-MM-DD') || ':'
          || trim_scale(v_new)::text || ':'
          || coalesce(trim_scale(v_row.size_sqm)::text, '');
    if exists (select 1 from public.market_deals_official o where o.external_key = v_key and o.id <> v_row.id) then
      v_skipped := v_skipped || jsonb_build_object('id', v_fix->>'id', 'reason', 'exists');
      continue;
    end if;

    update public.market_deals_official o
       set sale_price   = v_new,
           external_key = v_key,
           raw          = coalesce(o.raw, '{}'::jsonb)
                          || jsonb_build_object('price_before', v_old, 'price_fix', v_kind, 'price_fixed_at', now())
     where o.id = v_row.id;
    v_fixed := v_fixed + 1;
  end loop;

  return jsonb_build_object('fixed', v_fixed, 'skipped', v_skipped);
end $$;

comment on function public.deal_price_fix(text, jsonb) is
  'תיקון מחיר של עסקה קיימת מול Govmap, רק כשהמחיר הישן הוא עיגול לאלפים, חצי או חלק מהחדש. מנהל/ת פלטפורמה בלבד. docs/settlement-deals.md';
revoke all on function public.deal_price_fix(text, jsonb) from public, anon, authenticated;
grant execute on function public.deal_price_fix(text, jsonb) to authenticated, service_role;

-- העתק של הגוף שבפרודקשן (כולל fail_streak ו-120 הימים) בתוספת שורת הסדר הראשונה.
create or replace function public.deal_sync_plan(p_limit integer default 25, p_markets text[] default null::text[])
returns table(name text, sync_from date, last_synced_at timestamp with time zone, due_total integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.deal_sync_caller_ok() then
    raise exception 'not_platform_admin' using errcode = '42501';
  end if;

  -- 5.11.2026: יישובים בלי אף עסקה במאגר - פעם ב-120 יום (נמדד מהניסיון האחרון),
  -- כי כמעט תמיד אין להם נתונים ב-Govmap. יישוב שקיבל עסקה חוזר אוטומטית ל-sync_every_days.
  return query
  with base as (
    select s.*, c.population, c.market_slug,
           exists (select 1 from public.market_deals_official o where o.city = s.name) as has_deals
      from public.deal_settlements s
      left join public.cities c on c.id = s.city_id
     where s.active
  ), due as (
    select b.* from base b
     where (case when b.has_deals then
              (b.last_synced_at is null
               or b.last_synced_at < now() - make_interval(days => b.sync_every_days))
            else
              (coalesce(b.last_synced_at, b.last_attempt_at) is null
               or coalesce(b.last_synced_at, b.last_attempt_at) < now() - make_interval(days => 120))
            end)
       and (b.fail_streak < 2 or b.last_attempt_at is null
            or b.last_attempt_at < now() - make_interval(days =>
                 least(90, 14 * power(2, b.fail_streak - 2)::int)))
       and (coalesce(cardinality(p_markets), 0) = 0 or b.market_slug = any(p_markets))
  )
  select d.name,
         coalesce(
           (select max(o.sold_at) from public.market_deals_official o where o.city = d.name) - 90,
           (current_date - make_interval(months => d.months_back))::date),
         d.last_synced_at,
         (select count(*) from due)::int
    from due d
   -- 29.12.2026 (תומר): עפולה, טבריה, בית שאן, נוף הגליל, מגדל העמק והסביבה ראשונים בכל סריקה.
   order by coalesce(d.market_slug = any(array['afula-emek', 'nof-hagalil-migdal', 'tiberias', 'beit-shean']), false) desc,
            (d.sync_every_days < 30) desc,
            d.has_deals desc,
            d.fail_streak asc,
            d.last_attempt_at asc nulls first,
            d.population desc nulls last, d.name
   limit greatest(1, least(coalesce(p_limit, 25), 500));
end $$;

revoke all on function public.deal_sync_plan(integer, text[]) from public, anon, authenticated;
grant execute on function public.deal_sync_plan(integer, text[]) to authenticated, service_role;

-- הערים, וכל יישוב באזור עם 10 עסקאות ומעלה: 6 ימים, כך שסריקה שבועית תמיד כוללת אותם.
-- שאר היישובים באזור שיש להם עסקאות: 14.
update public.deal_settlements s
   set sync_every_days = x.days
  from (select s2.id, case when count(o.id) >= 10 then 6 else 14 end as days
          from public.deal_settlements s2
          join public.cities c on c.id = s2.city_id
          join public.market_deals_official o on o.city = s2.name
         where c.market_slug in ('afula-emek', 'nof-hagalil-migdal', 'tiberias', 'beit-shean')
         group by s2.id) x
 where s.id = x.id and s.sync_every_days > x.days;
