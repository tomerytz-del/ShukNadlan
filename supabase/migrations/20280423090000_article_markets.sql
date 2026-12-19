-- ============================================================================
-- כתבות: שיוך לכמה שווקים, ו"כל השווקים"
--
-- 20280422090000 נתן לכתבה עמודה אחת, articles.market_slug, ולכן כתבה
-- כללית (דמי תיווך, הסכם בלעדיות) יכולה להופיע רק בשוק אחד. כדי להציג
-- אותה גם בטבריה היה צריך לשכפל אותה, כלומר תוכן כפול.
--
-- מה נכנס:
--   * articles.is_all_markets - כתבה של כל השווקים, גם של שוק שייפתח מחר,
--     בלי שורות ובלי עדכון ידני. דגל מפורש ולא רשימה ריקה: כתבה שנשמרה
--     בלי בחירה לעולם אינה מתפרשת בטעות כ"כל השווקים".
--   * article_markets (article_id, market_slug) - השווקים של הכתבה.
--     אין FK לשווקים, כי אין טבלת markets במסד: הרשימה ב-assets/markets.js,
--     כמו cities.market_slug ו-agencies.service_markets.
--   * articles.market_slug נשאר "השוק הראשי", לתאימות: קוד שמסנן לפיו
--     ממשיך לעבוד, וכתבה שנוצרת עם market_slug בלבד מקבלת שורת קשר
--     בטריגר AFTER INSERT. אין טריגר AFTER UPDATE, כדי שלא יהיו שני מקורות
--     אמת: אחרי היצירה השווקים משתנים רק ב-set_article_markets.
--   * articles_public: is_all_markets ו-market_slugs (text[]) בסוף.
--   * set_article_markets - שמירה אטומית מה-CRM.
--
-- כלל התצוגה (יופעל באתר ב-PR נפרד, אחרי #1695 שמרכז את הסינון ב-
-- assets/market-strips.js): כתבה מוצגת בשוק M אם is_all_markets או M נמצא
-- ב-market_slugs. ב-PostgREST: or=(is_all_markets.eq.true,market_slugs.cs.{M}).
--
-- אין כאן UPDATE או DELETE על articles. הטריגר articles_set_updated_at
-- מעדכן updated_at בכל UPDATE, ו-updated_at הוא dateModified של הכתבה.
-- עמודה עם default קבוע אינה כותבת מחדש שורות ואינה מפעילה טריגרים, וה-
-- backfill כותב רק ל-article_markets.
-- ============================================================================

alter table public.articles
  add column if not exists is_all_markets boolean not null default false;

comment on column public.articles.is_all_markets is
  'כתבה של כל השווקים, כולל שווקים שייפתחו בעתיד. כשהדגל דולק, article_markets אינו קובע איפה היא מוצגת (הוא שומר את הבחירה הקודמת לטופס).';

comment on column public.articles.market_slug is
  'השוק הראשי של הכתבה, לתאימות לאחור. השווקים עצמם ב-article_markets וב-is_all_markets, ומשתנים דרך set_article_markets.';

create table if not exists public.article_markets (
  article_id  uuid not null references public.articles(id) on delete cascade,
  market_slug text not null
    constraint article_markets_slug_check check (market_slug ~ '^[a-z0-9-]+$' and market_slug <> 'all'),
  created_at  timestamptz not null default now(),
  primary key (article_id, market_slug)
);

comment on table public.article_markets is
  'השווקים שכתבה מוצגת בהם (slug מ-assets/markets.js). כתבת כל השווקים מסומנת ב-articles.is_all_markets ולא כאן.';

create index if not exists article_markets_market_idx
  on public.article_markets (market_slug, article_id);

-- Backfill: כל כתבה לשוק שלה היום. כותב רק לטבלה החדשה.
insert into public.article_markets (article_id, market_slug)
select id, market_slug from public.articles
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- RLS והרשאות, באותו דפוס של articles
-- ---------------------------------------------------------------------------
alter table public.article_markets enable row level security;

drop policy if exists "public reads markets of published articles" on public.article_markets;
create policy "public reads markets of published articles"
  on public.article_markets for select
  using (exists (
    select 1 from public.articles a
    where a.id = article_markets.article_id
      and a.status = 'published'
      and (a.published_at is null or a.published_at <= now())
  ));

drop policy if exists "platform admin manage article markets" on public.article_markets;
create policy "platform admin manage article markets"
  on public.article_markets for all
  using (exists (
    select 1 from public.agency_members
    where user_id = (select auth.uid()) and is_platform_admin = true
  ))
  with check (exists (
    select 1 from public.agency_members
    where user_id = (select auth.uid()) and is_platform_admin = true
  ));

-- הכתיבה של authenticated נחסמת ב-RLS לכל מי שאינו מנהל/ת פלטפורמה.
revoke all on table public.article_markets from public, anon, authenticated;
grant select on table public.article_markets to anon;
grant select, insert, update, delete on table public.article_markets to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- כתבה חדשה עם market_slug בלבד (insert ישיר, קוד ישן) מקבלת שורת קשר
-- ---------------------------------------------------------------------------
create or replace function public.articles_seed_market()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.market_slug is not null
     and not exists (select 1 from public.article_markets where article_id = new.id) then
    insert into public.article_markets (article_id, market_slug)
    values (new.id, new.market_slug)
    on conflict do nothing;
  end if;
  return null;
end;
$$;

revoke all on function public.articles_seed_market() from public, anon, authenticated;

drop trigger if exists articles_seed_market on public.articles;
create trigger articles_seed_market
  after insert on public.articles
  for each row execute function public.articles_seed_market();

-- ---------------------------------------------------------------------------
-- articles_public: עמודות חדשות בסוף בלבד. security_invoker כמו קודם, ולכן
-- anon קורא את article_markets דרך ה-policy של כתבות מפורסמות.
-- ---------------------------------------------------------------------------
create or replace view public.articles_public
with (security_invoker = true) as
select a.id, a.slug, a.title, a.subtitle, a.category, a.cover_url, a.body, a.author_name,
       a.published_at, a.updated_at, a.market_slug,
       a.is_all_markets,
       coalesce((select array_agg(am.market_slug order by am.market_slug)
                 from public.article_markets am
                 where am.article_id = a.id), '{}'::text[]) as market_slugs
from public.articles a
where a.status = 'published'
  and (a.published_at is null or a.published_at <= now());

comment on view public.articles_public is
  'הכתבות המפורסמות, לפי מה שהאתר הציבורי קורא. הסדר נקבע בשאילתה - published_at desc. updated_at ל-dateModified. כתבה מוצגת בשוק M אם is_all_markets או M ב-market_slugs; market_slug הוא השוק הראשי לתאימות.';

grant select on public.articles_public to anon, authenticated, service_role;
revoke insert, update, delete, truncate, references, trigger
  on public.articles_public from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- set_article_markets: השווקים של כתבה בטרנזקציה אחת
--
-- p_market_slugs נשמרים גם כש-p_all דולק, כדי שביטול "כל השווקים" בטופס
-- יחזיר את הבחירה הקודמת. השוק הראשי הוא הראשון ברשימה, או afula-emek
-- כשהרשימה ריקה (רק עם p_all). שורת articles מתעדכנת רק כשמשהו בה באמת
-- משתנה, כדי שלא לקדם את updated_at (dateModified) על שמירה זהה.
-- security invoker: ה-RLS של מנהל/ת הפלטפורמה הוא מה שמגביל.
-- ---------------------------------------------------------------------------
create or replace function public.set_article_markets(
  p_article_id uuid,
  p_market_slugs text[],
  p_all boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_list    text[];
  v_primary text;
  v_bad     text;
begin
  if p_article_id is null then
    raise exception 'חסר מזהה כתבה';
  end if;

  -- ניקוי: בלי ריקים ובלי כפולים, בסדר שבו נבחרו.
  select coalesce(array_agg(s order by ord), '{}'::text[]) into v_list
  from (
    select distinct on (s) s, ord
    from unnest(coalesce(p_market_slugs, '{}'::text[])) with ordinality as t(raw, ord),
         lateral (select lower(btrim(raw)) as s) n
    where s is not null and s <> ''
    order by s, ord
  ) x;

  select s into v_bad from unnest(v_list) s
  where s !~ '^[a-z0-9-]+$' or s = 'all'
  limit 1;
  if v_bad is not null then
    raise exception 'שוק לא תקין: %', v_bad;
  end if;

  if not coalesce(p_all, false) and cardinality(v_list) = 0 then
    raise exception 'יש לבחור לפחות שוק אחד, או "כל השווקים"';
  end if;

  v_primary := coalesce(v_list[1], 'afula-emek');
  if cardinality(v_list) = 0 then
    v_list := array[v_primary];
  end if;

  perform 1 from public.articles where id = p_article_id;
  if not found then
    raise exception 'הכתבה לא נמצאה';
  end if;

  update public.articles
     set is_all_markets = coalesce(p_all, false),
         market_slug = v_primary
   where id = p_article_id
     and (is_all_markets is distinct from coalesce(p_all, false)
          or market_slug is distinct from v_primary);

  delete from public.article_markets
   where article_id = p_article_id
     and market_slug <> all (v_list);

  insert into public.article_markets (article_id, market_slug)
  select p_article_id, s from unnest(v_list) s
  on conflict do nothing;
end;
$$;

comment on function public.set_article_markets(uuid, text[], boolean) is
  'שומרת את השווקים של כתבה בטרנזקציה אחת: is_all_markets, השוק הראשי (market_slug) ושורות article_markets. נקראת מטופס הכתבות ב-CRM; ה-RLS מגביל למנהל/ת פלטפורמה.';

revoke all on function public.set_article_markets(uuid, text[], boolean) from public, anon, authenticated;
grant execute on function public.set_article_markets(uuid, text[], boolean) to authenticated, service_role;
