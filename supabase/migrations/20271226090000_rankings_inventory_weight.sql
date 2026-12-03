-- ---------------------------------------------------------------------------
-- דירוג הסוכנים והמשרדים: משקל למלאי הנכסים, וציון שאפשר להשוות
--
-- הבדיקה של 3.12.2026 מצאה ארבע בעיות ב-composite_score, כולן על הנתונים החיים:
--
--   1. percent_rank נותן 1.0 למי שמוביל ציר, בלי קשר לגודל הפער. למשרד אחד
--      נרשמה עסקה אחת בחצי שנה, ולכן הוא קיבל את מלוא שליש העסקאות ועלה
--      למקום הראשון (55.56) עם נכס פעיל אחד - מעל משרד עם 82 נכסים (33.33).
--      שליש הביקורות היה 0 לכולם (אין עדיין ביקורת מפורסמת אחת), כך שהמלאי
--      שקל בפועל לכל היותר שליש.
--   2. אצל הסוכנים ה-percent_rank חושב בתוך שכונה (השכונה שבה רוב הנכסים).
--      ציון בתוך שכונה אינו בר-השוואה בין שכונות, אבל האתר ממיין את כולם
--      ברשימה אחת: סוכן/ת עם 2 נכסים שמוביל/ה שכונה קטנה קיבל/ה 33.33, בדיוק
--      כמו מי שמחזיק/ה 69 נכסים. ומי שלבד בשכונה (או משרד שלבד בעיר) קיבל 0
--      תמיד - כך יצאו 0.00 סוכנים עם 19, 16 ו-11 נכסים.
--   3. maybe_recompute_rankings רצה בימי ראשון ומדלגת אם עברו "פחות מ-14 יום".
--      שבועיים אחרי חישוב עוברים 14 יום פחות כמה אלפיות שנייה, ולכן המחזור
--      בפועל היה שלושה שבועות. בינתיים 5 משרדים ו-8 סוכנים חדשים לא קיבלו
--      שורה (אחד מהם עם 23 נכסים) והוצגו אחרי כל המדורגים, ומשרד שעלה מנכס
--      אחד ל-19 נשאר מדורג לפי אחד.
--   4. שורה של סוכן/ת שהפסיק/ה להיות פעיל/ה נשארה בטבלה עם הציון האחרון.
--
-- הנוסחה החדשה (אותה נוסחה לסוכנים ולמשרדים, ranking_composite):
--
--   מלאי    = n / (n + k)            n = נכסים פעילים באתר
--   עסקאות  = d / (d + k_deals)      d = עסקאות בחצי השנה האחרונה
--   ביקורות = (דירוג בייסיאני - 1) / 4
--   ציון    = 100 * (w_מלאי*מלאי + w_ביקורות*ביקורות + w_עסקאות*עסקאות) / Σw
--
-- שלוש החלטות:
--   * ערכים מוחלטים ולא percent_rank. הציון של סוכן/ת אינו תלוי במי עוד נמצא/ת
--     באותה שכונה, ולכן אפשר למיין לפיו רשימה אחת של כל השוק.
--   * n/(n+k) ולא n: כל נכס נוסף מעלה את הציון, אבל בתשואה פוחתת - 80 נכסים
--     אינם שווים פי ארבעה מ-20, ועסקה בודדת שווה רבע מהציר ולא את כולו.
--   * המלאי הוא חצי מהציון. הבקשה של תומר (3.12.2026) היא לתת משקל למי שמחזיק
--     יותר נכסים באתר; החצי הוא נקודת הפתיחה, והוא מפתח ב-pricing_config. מי שאין עליו/ה ביקורות מקבל/ת את הפריור הניטרלי, כמו קודם,
--     כך שחדשים אינם נענשים.
--
-- המשקלות וה-k ב-pricing_config, כמו שאר פרמטרי הדירוג, כדי שכיול לא ידרוש קוד.
-- ---------------------------------------------------------------------------

insert into public.pricing_config (key, value, description) values
  ('ranking_weight_props', 0.5,
   'משקל מלאי הנכסים הפעילים בציון הדירוג של סוכנים ומשרדים (מנורמל מול שני המשקלות האחרים)'),
  ('ranking_weight_rating', 0.3,
   'משקל דירוג הביקורות (בייסיאני) בציון הדירוג של סוכנים ומשרדים'),
  ('ranking_weight_deals', 0.2,
   'משקל העסקאות בחצי השנה האחרונה בציון הדירוג של סוכנים ומשרדים'),
  ('ranking_props_k_agent', 10,
   'כמה נכסים פעילים נותנים לסוכן/ת חצי מציר המלאי בדירוג (n/(n+k))'),
  ('ranking_props_k_agency', 20,
   'כמה נכסים פעילים נותנים למשרד חצי מציר המלאי בדירוג (n/(n+k))'),
  ('ranking_deals_k', 3,
   'כמה עסקאות בחצי שנה נותנות חצי מציר העסקאות בדירוג (d/(d+k))')
on conflict (key) do nothing;

-- הטבלה מתרעננת מעכשיו כל יום (הסעיף האחרון), והמפתח הזה סוף סוף נקרא.
update public.pricing_config set value = 1 where key = 'rankings_recompute_days';
insert into public.pricing_config (key, value, description) values
  ('rankings_recompute_days', 1, 'כל כמה ימים מחושבים מחדש agent_rankings ו-agency_rankings')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 1. הנוסחה, במקום אחד
--
-- ‏SECURITY INVOKER: נקראת רק מתוך שתי compute_*_rankings (שהן DEFINER), ואין
-- לה מה לעשות אצל הדפדפן - ולכן סגורה לשלושת התפקידים.
-- ---------------------------------------------------------------------------
create or replace function public.ranking_composite(
  p_kind   text,      -- 'agent' או 'agency': קובע רק את k של המלאי
  p_props  integer,
  p_deals  integer,
  p_rating numeric    -- דירוג בייסיאני, 1 עד 5
)
returns numeric
language sql
stable
set search_path = public
as $$
  with cfg as (
    select
      greatest(coalesce((select value from pricing_config where key = 'ranking_weight_props'), 0.5), 0)  as w_props,
      greatest(coalesce((select value from pricing_config where key = 'ranking_weight_rating'), 0.3), 0) as w_rating,
      greatest(coalesce((select value from pricing_config where key = 'ranking_weight_deals'), 0.2), 0)  as w_deals,
      greatest(coalesce((select value from pricing_config
                          where key = case when p_kind = 'agency' then 'ranking_props_k_agency'
                                           else 'ranking_props_k_agent' end),
                        case when p_kind = 'agency' then 20 else 10 end), 0.01) as k_props,
      greatest(coalesce((select value from pricing_config where key = 'ranking_deals_k'), 3), 0.01)      as k_deals
  ),
  parts as (
    select
      greatest(coalesce(p_props, 0), 0)::numeric as n,
      greatest(coalesce(p_deals, 0), 0)::numeric as d,
      (least(greatest(coalesce(p_rating, 1), 1), 5) - 1) / 4.0 as rating_part
  )
  select round((100 * (
           cfg.w_props  * (parts.n / (parts.n + cfg.k_props))
         + cfg.w_rating * parts.rating_part
         + cfg.w_deals  * (parts.d / (parts.d + cfg.k_deals))
         ) / nullif(cfg.w_props + cfg.w_rating + cfg.w_deals, 0))::numeric, 2)
  from cfg, parts;
$$;

comment on function public.ranking_composite(text, integer, integer, numeric) is
  'ציון הדירוג (0-100) של סוכן/ת או משרד: מלאי פעיל, ביקורות ועסקאות, בערכים מוחלטים. המשקלות ב-pricing_config (ranking_*).';

revoke all on function public.ranking_composite(text, integer, integer, numeric) from public, anon, authenticated;
grant execute on function public.ranking_composite(text, integer, integer, numeric) to service_role;

-- ---------------------------------------------------------------------------
-- 2. משרדים
--
-- הגוף מ-20260907090000_agency_rating.sql. מה שהשתנה: composite_score יוצא
-- מ-ranking_composite במקום משלושת ה-percent_rank. ‏city_region_key נשאר
-- כמידע בלבד - הוא כבר אינו מחלק את החישוב.
-- ---------------------------------------------------------------------------
create or replace function public.compute_agency_rankings()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prior numeric;
begin
  v_prior := platform_prior_rating();

  with city_mode as (
    select agency_id, city from (
      select agency_id, city, count(*) as cnt,
        row_number() over (partition by agency_id order by count(*) desc) as rn
      from properties group by agency_id, city
    ) t where rn = 1
  ),
  stats as (
    select
      a.id as agency_id,
      coalesce(cm.city, 'עפולה') as city_region_key,
      (select count(*) from properties p where p.agency_id = a.id and p.status = 'active')::integer as active_properties_count,
      (select count(*) from market_deals md where md.agency_id = a.id and md.sold_at >= (current_date - interval '6 months'))::integer as deal_count_6mo,
      coalesce(ratings.score, v_prior) as bayesian_rating
    from agencies a
    left join city_mode cm on cm.agency_id = a.id
    left join agency_rating_scores ratings on ratings.agency_id = a.id
  )
  insert into agency_rankings (agency_id, city_region_key, active_properties_count, deal_count_6mo, bayesian_rating, composite_score, computed_at)
  select agency_id, city_region_key, active_properties_count, deal_count_6mo,
    round(bayesian_rating::numeric, 2),
    ranking_composite('agency', active_properties_count, deal_count_6mo, bayesian_rating), now()
  from stats
  on conflict (agency_id) do update set
    city_region_key = excluded.city_region_key,
    active_properties_count = excluded.active_properties_count,
    deal_count_6mo = excluded.deal_count_6mo,
    bayesian_rating = excluded.bayesian_rating,
    composite_score = excluded.composite_score,
    computed_at = excluded.computed_at;
end;
$$;

comment on function public.compute_agency_rankings() is
  'מרעננת את agency_rankings. הדירוג מ-agency_rating_scores, והציון המשוקלל מ-ranking_composite (חצי ממנו מלאי הנכסים הפעילים).';

-- ---------------------------------------------------------------------------
-- 3. סוכנים
--
-- אותו שינוי, ועוד אחד: שורה של מי שכבר אינו/ה פעיל/ה נמחקת, כדי שציון ישן
-- לא ימשיך לסדר מועמדים ב-order_lead_candidates.
-- ---------------------------------------------------------------------------
create or replace function public.compute_agent_rankings()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m numeric;
  v_platform_avg numeric;
begin
  select value into v_m from pricing_config where key = 'bayesian_rating_m';
  v_m := coalesce(v_m, 3);
  v_platform_avg := platform_prior_rating();

  delete from agent_rankings r
   where not exists (select 1 from agency_members am where am.id = r.agent_id and am.active = true);

  with nbhd_mode as (
    select agent_id, neighborhood_id from (
      select agent_id, neighborhood_id, count(*) as cnt,
        row_number() over (partition by agent_id order by count(*) desc) as rn
      from properties where neighborhood_id is not null group by agent_id, neighborhood_id
    ) t where rn = 1
  ),
  stats as (
    select
      am.id as agent_id,
      coalesce(n.city || ':' || n.name, 'עפולה:כללי') as neighborhood_region_key,
      (select count(*) from properties p where p.agent_id = am.id and p.status = 'active')::integer as active_properties_count,
      (select count(*) from market_deals md where md.agent_id = am.id and md.sold_at >= (current_date - interval '6 months'))::integer as deal_count_6mo,
      (select count(*) from reviews r where r.agent_id = am.id and r.status = 'published') as review_count,
      (select coalesce(avg(rating),0) from reviews r where r.agent_id = am.id and r.status = 'published') as raw_avg_rating
    from agency_members am
    left join nbhd_mode nm on nm.agent_id = am.id
    left join neighborhoods n on n.id = nm.neighborhood_id
    where am.active = true
  ),
  scored as (
    select *,
      (review_count::numeric / nullif(review_count + v_m, 0)) * raw_avg_rating
        + (v_m / nullif(review_count + v_m, 0)) * v_platform_avg as bayesian_rating
    from stats
  )
  insert into agent_rankings (agent_id, neighborhood_region_key, active_properties_count, deal_count_6mo, bayesian_rating, composite_score, computed_at)
  select agent_id, neighborhood_region_key, active_properties_count, deal_count_6mo,
    round(coalesce(bayesian_rating, v_platform_avg)::numeric, 2),
    ranking_composite('agent', active_properties_count, deal_count_6mo, coalesce(bayesian_rating, v_platform_avg)), now()
  from scored
  on conflict (agent_id) do update set
    neighborhood_region_key = excluded.neighborhood_region_key,
    active_properties_count = excluded.active_properties_count,
    deal_count_6mo = excluded.deal_count_6mo,
    bayesian_rating = excluded.bayesian_rating,
    composite_score = excluded.composite_score,
    computed_at = excluded.computed_at;
end;
$$;

comment on function public.compute_agent_rankings() is
  'מרעננת את agent_rankings לכל סוכן/ת פעיל/ה. הציון המשוקלל מ-ranking_composite (חצי ממנו מלאי הנכסים הפעילים), בר-השוואה בין שכונות.';

-- שורת ה-revoke של שתיהן לא הייתה בריפו (נסגרו במסד ביד, 8.10.2026).
revoke all on function public.compute_agency_rankings() from public, anon, authenticated;
revoke all on function public.compute_agent_rankings() from public, anon, authenticated;
grant execute on function public.compute_agency_rankings() to service_role;
grant execute on function public.compute_agent_rankings() to service_role;

-- ---------------------------------------------------------------------------
-- 4. הרענון
--
-- הפונקציה הייתה קיימת רק במסד. הסף נקרא מ-pricing_config, עם שעה של מרווח:
-- "עברו N ימים" נבדק מול ריצה שהתחילה N ימים פחות שברירי שנייה קודם, וזה מה
-- שהפך שבועיים לשלושה שבועות.
-- ---------------------------------------------------------------------------
create or replace function public.maybe_recompute_rankings()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
  v_days numeric;
begin
  select value into v_days from pricing_config where key = 'rankings_recompute_days';
  v_days := greatest(coalesce(v_days, 1), 1);
  select max(computed_at) into v_last from agency_rankings;
  if v_last is null or v_last < now() - (v_days * interval '1 day') + interval '1 hour' then
    perform compute_agency_rankings();
    perform compute_agent_rankings();
  end if;
end;
$$;

revoke all on function public.maybe_recompute_rankings() from public, anon, authenticated;
grant execute on function public.maybe_recompute_rankings() to service_role;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron אינו מותקן - המשימה rankings-daily לא תוזמנה';
    return;
  end if;
  perform cron.unschedule('weekly-rankings-check')
    where exists (select 1 from cron.job where jobname = 'weekly-rankings-check');
  perform cron.unschedule('rankings-daily')
    where exists (select 1 from cron.job where jobname = 'rankings-daily');
  -- פעם ביום, 03:07 UTC. החישוב סופר כמה מאות שורות.
  perform cron.schedule('rankings-daily', '7 3 * * *',
                        $cron$select public.maybe_recompute_rankings()$cron$);
end $$;

-- ---------------------------------------------------------------------------
-- 5. ריענון מיידי, כדי שהסדר החדש לא יחכה ללילה
-- ---------------------------------------------------------------------------
select public.compute_agency_rankings();
select public.compute_agent_rankings();
