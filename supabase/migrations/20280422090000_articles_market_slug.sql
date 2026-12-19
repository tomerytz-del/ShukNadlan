-- ============================================================================
-- כתבות: שיוך לשוק
--
-- רצועת "כתבות ובלוגים" בדף הבית קראה את articles_public בלי שוק, ולכן
-- /tiberias הציג את כתבות עפולה והעמק (גבעת המורה, גן נר, מגזין הבלוק,
-- לב העמק, אחוזת ברק, מחירי עפולה, דמי תיווך). market_slug הוא slug
-- מ-assets/markets.js, אותו ערך כמו cities.market_slug ו-service_markets.
--
-- ברירת המחדל afula-emek מסווגת את כל השורות שכבר קיימות בלי UPDATE.
-- ב-Postgres 11 ומעלה עמודה חדשה עם default קבוע אינה כותבת מחדש את
-- השורות ואינה מפעילה את articles_set_updated_at, ולכן dateModified
-- של הכתבות אינו זז. אין כאן backfill בשורת update.
--
-- נכון ל-17.12.2026 כל הכתבות שפורסמו הן של עפולה והעמק. אין כתבת
-- טבריה. שורה חדשה בלי market_slug נשמרת גם היא כ-afula-emek, עד
-- שמנהל/ת הפלטפורמה בוחר/ת שוק בטופס הכתבות.
--
-- האתר עולה לפני המיגרציה: דף הבית של שוק שאינו ברירת המחדל, אם העמודה
-- עוד אינה ב-view, מסתיר את הרצועה ואינו נופל לכתבות עפולה.
-- ============================================================================

alter table public.articles
  add column if not exists market_slug text not null default 'afula-emek';

comment on column public.articles.market_slug is
  'השוק שהכתבה שייכת אליו, slug מ-assets/markets.js. רצועת דף הבית של שוק שאינו ברירת המחדל מציגה רק את הכתבות שלו. ברירת המחדל afula-emek מסווגת את הכתבות שהיו לפני העמודה.';

create index if not exists articles_market_published_idx
  on public.articles (market_slug, published_at desc)
  where status = 'published';

-- עמודה חדשה בסוף בלבד. security_invoker נשאר כמו ב-20260829180000.
create or replace view public.articles_public
with (security_invoker = true) as
select id, slug, title, subtitle, category, cover_url, body, author_name, published_at, updated_at, market_slug
from public.articles
where status = 'published'
  and (published_at is null or published_at <= now());

comment on view public.articles_public is
  'הכתבות המפורסמות, לפי מה שהאתר הציבורי קורא. הסדר נקבע בשאילתה - published_at desc. updated_at ל-dateModified. market_slug לשיוך לשוק.';

grant select on public.articles_public to anon, authenticated, service_role;
revoke insert, update, delete, truncate, references, trigger
  on public.articles_public from public, anon, authenticated;
