# קליקים וייחוס ביקור ראשון

קישור שסוכן יצירת לידים מדביק בתגובה בקבוצת פייסבוק, ספירת הקליקים,
וכמה מהם הפכו לליד או להרשמה. GA4 (מכולה `GTM-NZHD7ZHT`) ממשיך לראות
את הביקור, כי ההפניה נושאת UTM. המסד סופר את אותו קליק בלי כתובת IP.

זה אינו פרסום ממומן ואינו נוגע בפרסום האורגני לוואטסאפ.

## הקישור

```
https://shuknadlan.co.il/go/seeker-e
https://shuknadlan.co.il/go/seeker-e?v=a1&sl=<uuid>
```

`v` הוא וריאנט אופציונלי. `sl` הוא מזהה אופציונלי של `scraped_leads`,
בלי מפתח זר: מזהה לא תקין או חסר לא מפיל את הרישום ולא עובר לכתובת
היעד.

כל GET מחזיר **302** אל:

```
https://shuknadlan.co.il/?utm_source=facebook&utm_medium=group_comment&utm_campaign=seeker_link&utm_content=seeker-e
```

היעד תמיד `https://shuknadlan.co.il/`. פרמטר בקישור אינו יכול להפנות
החוצה. קוד בפורמט slug (אותיות לטיניות קטנות, ספרות ומקף, עד 32 תווים)
שאינו במפה עדיין מפנה הביתה ונרשם. קוד שאינו slug מפנה הביתה בלי רישום.

| קוד | utm_campaign |
| --- | --- |
| `seeker-e` (במפה) וכל קוד שמתחיל ב-`seeker` | `seeker_link` |
| קוד שמתחיל ב-`office` או `broker` | `office_signup` |
| כל slug אחר | `group_comment` |

`utm_content` הוא תמיד הקוד. המפה יושבת ב-`CODE_UTM` ב-
`netlify/edge-functions/go-link.ts`.

ההפניה אינה מחכה למסד. כשל או timeout של 800ms לא משנים את ה-302.
התשובה היא `no-store` בשתי כותרות המטמון, כדי שקליק לא ייבלע ב-CDN.

תצוגה מקדימה וסורק (למשל `facebookexternalhit`) נרשמים עם `is_bot =
true`. מחרוזת ה-UA אינה נשמרת. בדוח הם יוצאים מ-`clicks` ונספרים ב-
`bot_clicks`.

`/go` חסום ב-`robots.txt`. זו הפניה, לא עמוד.

## מה נשמר

`link_clicks`: `code`, `created_at`, `variant`, `scraped_lead_id`,
`is_bot`. אין IP ואין מזהה דפדפן.

הכתיבה היא `record_link_click`. היא בודקת את השדות ומכניסה רק אותם.
הטבלה סגורה ב-RLS בלי policy. `anon` ו-`authenticated` לא קוראים ולא
כותבים אליה. `anon` רשאי **להריץ** את הפונקציה, כי ל-edge של Netlify
אין מפתח service role (אותו מפתח anon שכבר יושב ב-`short-link.ts`).
הפונקציה עוצרת הצפה: 60 קליקים לאותו קוד בדקה, ו-300 לכל הקודים.
מעבר לתקרה לא נרשם. אין דרך לקרוא ממנה שורות או לכתוב ליד.

## ייחוס על ליד והרשמה

`assets/visit-attr.js` נטען מדפי האתר. בדפי ההרשמה זו תגית רגילה.
בהחלקה (`swipe.html`), בדף הנכס (`property.html`, גם `/p/{n}`), בדף
הבית, במחירון, ב-`for-brokers.html`, ב-`brokers.html` ובדפי `join-*.html`
(הם מעתיקים את ראש `for-brokers.html`) זו תגית `defer` ב-HTML, לפני
הסקריפט ששולח את הליד או לפני `events.js`.
`defer` לא חוסם את ציור הדף (בדף הנכס, אחרי שהסקריפטים עברו ל-`defer`
בשביל ה-LCP), והסדר במסמך מריץ אותו לפני `swipe.js` ו-`property.js`.
כשל בטעינה לא שובר את הדף: אין לדף קוד שרץ רק אם הקובץ הגיע.

`events.js` עדיין מזריק את הקובץ בדף ציבורי שאין בו תגית. הוא לא מזריק
עותק שני כשהתגית כבר במסמך. בדף הנכס `events.js` עצמו הוא `defer`:
כשהוא רץ, `document.readyState` כבר אינו `loading`, ו-`document.write`
לא רץ. סקריפט שנוסף באותו רגע נטען באסינכרון ויכול לאחר את השליחה,
ולכן התגית במסמך היא מה שמבטיח את הסדר.

הוא אינו נטען ב-CRM, וגם אם נטען שם הוא לא שומר ולא מדביק `visit_attr`:
ה-UTM בדפדפן של סוכן/ת הוא של הקמפיין שלו/ה, לא של ליד שנוצר מבפנים.

שליחת ליד והתראה מההחלקה (`post` ב-`assets/swipe.js`) שמה `visit_attr`
גם במפורש, דרך `ShukVisitAttr.stamp`. הכתובות שההחלקה קוראת להן
(`property-inquiry-intake`, `saved-search-intake`, `mortgage-lead-intake`,
`owner-lead-intake`, `property-visualize`) כבר ברשימת העטיפה על `fetch`.
בלי הסקריפט הגוף נשלח כמו שהוא.

הקובץ שומר ב-`localStorage` ל-90 יום את
`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, ואת הקוד
(`utm_content`). **ביקור ראשון מנצח.** אין שליחה ל-`dataLayer`.

בשליחת טופס השדות נכנסים לגוף כ-`visit_attr`. השרת מעתיק רק slug תקין
(עד 40 תווים) אל העמודות. שדה אחר באובייקט נזרק.

| טבלה | kind בדוח |
| --- | --- |
| `leads` | `lead` |
| `mortgage_leads` | `mortgage_lead` |
| `saved_searches` | `saved_search` |
| `project_leads` | `project_lead` |
| `agencies` | `office_signup` |
| `developers` | `developer_signup` |
| `newsletter_subscribers` | `newsletter` |

העמודות nullable. אין מילוי לאחור. שורה ישנה נשארת בלי ייחוס.

`anon` אינו יכול לכתוב לטבלאות האלה (`revoke insert, update`).
`authenticated` (ה-CRM) נשאר כותב את השדות שהיו לו, וטריגר
`visit_attr_lock` מונע ממנו ומ-`anon` לשנות את חמש העמודות.
`service_role` בפונקציות הקליטה הקיימות הוא מי שכותב אותן. ניתוב,
התראות ווואטסאפ לא השתנו.

אם המיגרציה עוד לא רצה, ה-insert חוזר על אותה שורה בלי העמודות. ליד
והרשמה לא נופלים על עמודה חסרה.

לא מיוחס כאן: הצטרפות לכרטיס בעל מקצוע (`ad_placements`) והצטרפות
סוכן/ת למשרד קיים (`join-agency`).

`assets/bot-link.js` ממשיך לשמור `utm_source:utm_campaign` ל-session
של הודעת הפתיחה לגבריאלה. זה מסלול נפרד.

## דוחות

רק `service_role`. ב-SQL editor או ב-`execute_sql`:

```sql
select day, code, variant, clicks, bot_clicks
  from public.link_click_daily
 order by day desc, code;

select day, kind, attr_source, attr_medium, attr_campaign, attr_content, attr_code, conversions
  from public.visit_attribution_daily
 order by day desc, kind, attr_code;
```

שורה בלי אף שדה `attr_` אינה בדוח השני.

## מזהי לחיצה פרסומיים (`ad_click_ids`, 3.12.2026)

ה-UTM עונה על "מאיזה קמפיין". מזהה הלחיצה עונה על "איזו לחיצה", וזה מה שגוגל ומטא
צריכות כדי לייחס המרה למודעה.

| מה | איפה | כמה זמן |
| --- | --- | --- |
| `gclid`, `gbraid`, `wbraid` (גוגל), `fbclid` (מטא) מהכתובת | `localStorage`, המפתח `shukClickIds` | 90 יום |
| אותם ערכים, ועוד `_fbp` ו-`_fbc` מהעוגיות ו-`event_id` | הטבלה `public.ad_click_ids` | 90 יום |

**כאן הלחיצה האחרונה מנצחת**, בשונה מה-UTM (ביקור ראשון). לחיצת גוגל חדשה מחליפה את
שלושת ערכי גוגל יחד, ולחיצת מטא מחליפה את `fbclid`. ה-UTM אינו משתנה. כשאין עוגיית
`_fbc` ויש `fbclid` שמור, נבנה `fb.1.<זמן הלחיצה במילישניות>.<fbclid>`, בפורמט שמטא מגדירה.

בשליחה לאחד מהאינטייקים (‏`INTAKES` ב-`assets/visit-attr.js`) הגוף מקבל
`click_ids: { gclid, gbraid, wbraid, fbclid, fbc, fbp }` ו-`event_id`, גם כשאין UTM.
הערכים **אינם** נדחפים ל-`dataLayer` ואינם נרשמים בקונסול.

**בצד השרת** (‏`_shared/visit-attr.ts`): ‏`clickIdsFrom(body)` מאמת כל ערך מול תבנית וזורק
מה שאינו תואם, ו-`writeClickIds(supabase, kind, rowId, body)` כותב שורה אחת לכל
`(kind, row_id)`. כשל בכתיבה אינו משנה את התשובה לגולש/ת, והערכים אינם נרשמים בלוג.
פונקציה שעלתה לפני המיגרציה ממשיכה לעבוד: טבלה חסרה היא אזהרה בלבד.

| `kind` | השורה | הפונקציות |
| --- | --- | --- |
| `lead` | `leads.id` | `property-inquiry-intake`, `agent-direct-inquiry-intake`, `owner-lead-intake`, `property-visualize` |
| `mortgage_lead` | `mortgage_leads.id` | `mortgage-lead-intake` |
| `project_lead` | `project_leads.id` | `project-lead-intake` |
| `saved_search` | `saved_searches.id` | `saved-search-intake` (לא בכפילות) |
| `office_signup` | `agencies.id` | `agency-signup`, `create-own-agency` (בשני המסלולים, רק אחרי שהפתיחה הצליחה) |

**למה טבלה נפרדת ולא עמודות:** ל-`agencies` יש קריאה ציבורית, ו-`leads` נקראת דרך
`leads_masked`. עמודה כזו הייתה נחשפת. ‏`ad_click_ids` סגורה: ‏RLS בלי policy, בלי view,
והרשאות ל-`service_role` בלבד. אין בה שם, טלפון, מייל או כתובת.

**ב-`/crm`** הסקריפט אינו שומר דבר מהכתובת (זה הדפדפן של הסוכן/ת), ומסמן רק בקשה
ל-`create-own-agency`: שם הלחיצה היא של מי שנרשם/ה עכשיו. ה-CRM אינו טוען את הקובץ עם הדף
(רשימת סקריפטי האתחול שלו סגורה, ‏`crm_lazy_test.mjs`): הוא נטען דרך `crmNeed('visitattr')`
לפני שליחת טופס פתיחת המשרד, עם תקרה של שנייה וחצי.

**מה לא נעשה כאן:** אין העברה שרתית למטא (CAPI) או לגוגל, אין טוקן ואין משתנה סביבה.
נשמר רק מה שיאפשר אותה בעתיד. ואין Enhanced Conversions או UPD: לא נשלחים פרטים
מגובבים (‏[`analytics-user-data.md`](analytics-user-data.md)).

```sql
-- אימות אחרי פריסה, קריאה בלבד
select relrowsecurity from pg_class where oid = 'public.ad_click_ids'::regclass;  -- true
select kind, count(*), count(gclid) gclid, count(gbraid) gbraid, count(wbraid) wbraid,
       count(fbp) fbp, count(event_id) ev
  from public.ad_click_ids where created_at > now() - interval '1 day' group by 1;
```

## שמירה

`ad_click_ids_purge(90)` רצה פעם ביום (`ad-click-ids-purge`, 03:29 UTC) ומוחקת שורות
בנות יותר מ-90 יום, עם אותה רצפה של 30 יום.

אין בטבלה מידע אישי, ולכן היא לא נכנסה ל-`data_retention_run`.
`link_clicks_purge(400)` רצה פעם ביום (`link-clicks-purge`, 03:17 UTC).
רצפה של 30 יום. בלי `pg_cron` הפונקציה נשארת, בלי תזמון.

פחות מ-30 יום נדחה, כדי שקריאה עם 0 לא תרוקן את הטבלה.

## עליה לאוויר

לא להחיל את המיגרציה מהדשבורד ומ-`apply_migration`. המיזוג ל-`main`
מריץ אותה ב-Actions.

1. אישור נפרד לעליה לאוויר.
2. מיזוג. Netlify מפרסם את `/go` ואת `visit-attr.js` תוך שניות.
   המיגרציה ופונקציות הקליטה עולות דקות אחריו. בחלון הזה ההפניה עובדת
   גם אם הרישום נכשל, וטופס ליד נשמר גם אם העמודות עוד לא קיימות.
3. מבט ב-Actions: מיגרציות ירוקות, ופונקציות Supabase ירוקות.

אין סוד חדש.
