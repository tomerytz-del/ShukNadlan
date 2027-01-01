-- ============================================================================
-- המטמון של גבריאלה (הסוכנים): חימום עד 12 שעות אחרי קריאה אמיתית, גם בלילה,
-- וניתוב Sonnet כבוי.
--
-- מה נמדד (2-31.12.2026, ai_usage_log): הקידומת היא כ-70 אלף טוקנים. חימום
-- שקורא אותה מהמטמון עולה כ-$0.014, וכתיבה שלה מחדש כ-$0.56. חלון של 3 שעות
-- ושעות 07:00-22:00 השאירו כתיבה מלאה כמעט בכל בוקר ואחרי כל הפסקה ארוכה.
-- סימולציה על זמני הקריאות האמיתיים, במודל אחד: 45 כתיבות ו-178 חימומים
-- (כ-$28) בחלון הישן, מול 16 כתיבות ו-520 חימומים (כ-$16) ב-12 שעות בלי
-- הגבלת שעה. ההערכה אינה כוללת כתיבה אחרי פריסה ששינתה את הקידומת.
--
-- מה נשאר: רק קריאה אמיתית (לא חימום) מחזיקה את החלון פתוח, ולכן החימום אינו
-- מזין את עצמו (20271108130000). הבוט הציבורי נשאר על 3 שעות ושעות היום: לא
-- נמדד שם.
--
-- הניתוב: כובה במסד ב-1.1.2027 באישור תומר, ונרשם כאן כדי שהריפו יתאר את
-- הפרודקשן. ב-302 קריאות Sonnet חסך כ-$5, והמטמון הנפרד שלו עלה כ-$16. השעון
-- כאן משותף לשני המודלים: מי שמדליק שוב את הניתוב מפריד קודם שעון לכל מודל.
-- docs/platform-costs.md, "המטמון של גבריאלה". אידמפוטנטית.
-- ============================================================================

create or replace function public.ai_cache_warm_targets()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(t.bot), '{}'::text[])
    from (values
      ('gabriela_agent',  interval '12 hours', true),
      ('gabriela_public', interval '3 hours',  false)
    ) as t(bot, warm_window, all_night)
   where (t.all_night
          or extract(hour from now() at time zone 'Asia/Jerusalem') between 7 and 21)
     and (select max(l.created_at) from public.ai_usage_log l
           where l.feature in (t.bot, t.bot || '_warm'))
         between now() - interval '58 minutes' and now() - interval '50 minutes'
     and (select max(l.created_at) from public.ai_usage_log l
           where l.feature = t.bot) > now() - t.warm_window;
$$;

revoke all on function public.ai_cache_warm_targets() from public, anon, authenticated;
grant execute on function public.ai_cache_warm_targets() to service_role;

comment on function public.ai_cache_warm_targets() is
  'הבוטים שהמטמון שלהם עומד לפוג, לפי קריאה אמיתית אחרונה (לא חימום): הסוכנים עד 12 שעות וגם בלילה, הציבורי עד 3 שעות ובשעות היום - התנאי של ה-cron ai-cache-warm. docs/platform-costs.md';

update public.pricing_config set value = 0
 where key = 'gabriela_sonnet_simple' and value is distinct from 0;
