# דף העיר /afula

ראש הסילו של עפולה. הדף מקשר לכל קטגוריות העיר (`/afula/דירות-למכירה`,
חדרים, בתים, דירות גן, מסחרי, יועצי נדל״ן), לכל דפי `/n/afula`, ל-`/deals/afula`,
למדריכי המגזין ולמשרדים. בלי הדף, גוגל ראתה את הקטגוריות בלי עמוד אב.

`afula.html` הוא המעטפת. Netlify מגיש אותה ב-`/afula` (pretty URL).
`/afula.html` מפנה 301. אין ב-`_redirects` שורת `/afula/*`: rewrite כזה
היה מגיש גם את `/afula/מתווכים` מאותו קובץ.

## מילוי בשרת

`netlify/edge-functions/city-hub-page.ts` רצה רק על `/afula`. הסקיל
`seo-edge`:

| מצב | סטטוס | `noindex` |
| --- | --- | --- |
| המודעות נטענו, גם אם הרשימה ריקה | 200 | לא. זה ראש הסילו |
| שליפת המודעות נכשלה, ויש עותק שמולא | 200 של העותק | כמו בעותק |
| אותו כשל, בלי עותק | 503, `Retry-After: 60`, שתי כותרות `no-store` | לא |
| שכונות, עסקאות, מדריכים או משרדים נכשלו | 200 | הבלוק מוסתר, או נשאר רק הכפתור |

ה-H1, הקישורים והבלוקים נכתבים ל-`#hubBody` לפני `<!--/hub-->`.
ה-canonical נכתב מהכתובת לפני הקריאה למסד. `cache: "manual"`, ומטמון
ההצלחה הוא שעה עם `stale-while-revalidate` של יממה. השורה ב-`sitemap.xml`
מופיעה גם ב-`llms.txt`, תחת «דפי נחיתה».

תמונת הכרטיס הראשון היא ה-LCP של הבלוק: `fetchpriority="high"`, בלי
`loading="lazy"`, ו-`preload` לאותה כתובת `render/image` (רוחב 800).
שאר הכרטיסים `loading="lazy"`.

## מה בדף, ומאיפה המספר

אין מספר שנכתב בקוד. בלוק בלי נתון לא מוצג.

| בלוק | מקור |
| --- | --- |
| שורת הנתונים: מודעות, משרדים, שכונות | ספירת המודעות הפעילות בעיר, ספירת המשרדים, ומספר דפי השכונה |
| מודעות אחרונות, 6 ב-HTML לכולם. בטלפון כרטיסים 5 ו-6 מוסתרים | `properties` פעילות, `city=עפולה`, לפי `created_at`. השכרה עם «לחודש», או «למ״ר לחודש» כש-`price_unit` הוא `sqm`. תגית: למכירה, להשכרה, או מסחרי |
| צ'יפים | אותם מסננים של דפי הקטגוריה. 0 או ספירה שלא הושלמה: הצ'יפ בלי מספר |
| שכונות | `neighborhood_pages_public` (אילו דפים יש) והספירה החיה `properties(count)` עם `status=active` על `neighborhood_id`. זו אותה ספירה ש-`neighborhood_page` מחזיר ב-`props_active`. בלי הספירה החיה נשאר המספר שבאינדקס. 0: בלי מספר. התווית: «נכסים פעילים» |
| עסקאות | `deal_settlement_page('afula')`: עסקאות ב-12 חודשים, חציון, למ״ר. בלי נתון נשאר הכפתור ל-`/deals/afula` |
| משרדים | משרדים שפועלים בעפולה והעמק, עד 12 לוגואים, וכפתור «יועצי נדל״ן שפועלים בעפולה והעמק» |
| מדריכים | שלוש כתבות published: השכונות של עפולה, גבעת המורה, לב העמק C1. חסרה אחת: לא מוצגת |
| חיפושים נוספים | `<details>`, פתוח בדסקטופ וסגור בטלפון. הקישורים ב-HTML |
| התראה | `data-land-alert` פותח את באנר החיפוש השמור שכבר באתר. אין פס `land-bar` |

## פירור «עפולה»

הצומת ששמו עפולה מוביל ל-`/afula`, גלוי וב-JSON-LD:

| דף | היה |
| --- | --- |
| קטגוריות הסילו, כולל מסחרי ויועצי נדל״ן | `/` או `/afula/דירות-למכירה` |
| דף שכונה בעפולה | `/deals/afula` |
| דף נכס בעפולה, כל סוג עסקה | `/afula/דירות-למכירה` במכירה, ו-`/` בהשכרה ובמסחרי |

דפי 4 ו-5 חדרים נשארים עם פירור «דירות למכירה בעפולה» אל הקטגוריה.
שאר הערים לא זזו. `home` של עפולה נשאר `/`: החיפוש ו«גם מעניין» הם דף הבית.
השדה החדש הוא `hub`.

## בדיקה

```sh
node --experimental-strip-types scripts/city_hub_page_test.ts
node --experimental-strip-types scripts/silo_page_test.ts
node --experimental-strip-types scripts/neighborhood_page_test.ts
node --experimental-strip-types scripts/og_tags_test.ts
node --experimental-strip-types scripts/brokers_page_test.ts
python scripts/check_canonical.py
python scripts/check_yoetz_copy.py
python scripts/check_long_dash.py
```
