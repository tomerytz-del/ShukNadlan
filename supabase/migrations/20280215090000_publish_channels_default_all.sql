-- ברירת המחדל של יעד הפרסום: אתר + רשתות + יועצי נדל״ן (החלטת תומר, 8.12.2026).
--
-- עד היום נכס שלא נשאלה עליו שאלה נולד עם publish_channels = NULL ("לא נבחר"),
-- ולכן לא יצא לשת״פ אלא אם הסוכן/ת בחר/ה בכך. מעכשיו כל נכס **חדש** נולד עם
-- שלושת היעדים, אלא אם הסוכן/ת בחר/ה אחרת: בבורר שבטופס "נכס חדש", בשאלה של
-- גבריאלה, או אחר כך מכרטיס הנכס.
--
-- מה זה מפעיל בפועל:
--   * אתר - בלי שינוי. הסטטוס הוא שמעלה לאוויר, לא העמודה.
--   * רשתות - סימון בלבד. מערך מפורש עם social מחכה ל-gabriela_social_publish_enabled,
--     שהוא 0, ומתגי ה-autopost כבויים (הסקיל social-publish). לא מדליקים אותם כאן.
--   * יועצי נדל״ן - share_with_brokers נגזר בטריגר properties_b_publish_channels_sync,
--     וכשהנכס נעשה active הוא מוצע לעד gabriela_collab_fanout_cap משרדים, בלי טלפון.
--
-- נכסים קיימים עם NULL אינם מתעדכנים כאן. עדכון של 266 נכסים פעילים היה מפעיל
-- את properties_unpublished_collab_after על כל אחד, כלומר גל של התראות שת״פ
-- למשרדים אחרים. NULL בנכס קיים ממשיך להתנהג כמו קודם.

alter table public.properties
  alter column publish_channels set default array['site','social','brokers']::text[];

comment on column public.properties.publish_channels is
  'יעד הפרסום. נכס חדש נולד עם site,social,brokers (ברירת מחדל) אלא אם הסוכן/ת בחר/ה אחרת. NULL = נכס מלפני ברירת המחדל שלא נבחר לו יעד (התור האוטומטי נשאר). site / social / brokers, או save לבד.';

-- נכסים קיימים שכבר נבחר להם "אתר + יועצי נדל״ן" מקבלים גם רשתות (החלטת תומר,
-- 8.12.2026). share_with_brokers שלהם כבר true, ולכן properties_unpublished_collab_after
-- אינו מפיץ שוב ואין התראות; social הוא סימון שמחכה לדגל הכבוי. נכסים עם NULL
-- או עם בחירה אחרת (רק אתר, רק מאגר) אינם משתנים. הרצה חוזרת אינה מוצאת שורות.
-- לא עריכה של הסוכן/ת: השעון "לא עודכן מזמן" (updated_at) נשאר כמו שהוא.
-- המילוי מאושר בשם ב-check_notification_backfill.py (PUBLISH_CHANNELS_APPROVED).
set local app.keep_updated_at = '1';

update public.properties
   set publish_channels = array['site','social','brokers']::text[]
 where publish_channels = array['site','brokers']::text[];

select public.crm_update_propose(
  'publish-dest-default-all',
  'יעד הפרסום של נכס חדש נבחר מראש',
  E'מעכשיו יעד הפרסום של כל נכס חדש הוא "אתר + רשתות + יועצי נדל״ן", בלי שצריך לבחור.\n\n• רוצים אחרת? בטופס "נכס חדש" יש בורר "יעד פרסום" ליד כפתור הפרסום\n• אפשר לשנות בכל רגע גם מכרטיס הנכס, או בתשובה לגבריאלה בוואטסאפ\n• רשתות הוא סימון של הנכס לפרסום ברשתות, לא פוסט שעולה מיד\n• שת״פ ליועצי נדל״ן יוצא למספר מוגבל של משרדים, בלי מספר טלפון\n• נכס קיים שהיעד שלו היה "אתר + יועצי נדל״ן" קיבל גם רשתות. שאר הנכסים הקיימים לא השתנו',
  'all',
  'accProperties');
