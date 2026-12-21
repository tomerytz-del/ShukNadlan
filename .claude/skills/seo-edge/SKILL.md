---
name: seo-edge
description: רינדור ל-SEO ב-edge של שוק נדל״ן - סטטוס בכשל (404 מול 503, בלי noindex על כשל זמני), מילוי HTML ראשון באותם id שה-JS כותב, שמירה על בלוק ב-sitemap, דף נחיתה עם מודעות (canonical ממסנן, noindex רק על רשימה ריקה), וכללי LCP/CLS (תמונת שער ב-HTML, מקום שמור, כרטיס ראשון, מפה עצלה). Use when changing anything under netlify/edge-functions/ that renders or fills a page (neighborhood-page, deals-page, prices-page, brokers-page, index-jsonld, projects-page, market-pages, og-tags, sitemap.ts, silo-page, search-pages), a detail page's initial HTML, the property hero, or the homepage map and neighborhood load.
---

# רינדור ל-SEO ב-edge

האתר הוא HTML סטטי, ופונקציות edge ממלאות אותו לפני שהסורק רואה אותו.
הכשל כאן שקט: הדף נטען, נראה תקין, וגוגל מקבלת 200 בלי התוכן או עם
כותרת גנרית. אין שגיאה בקונסול.

ארבעה כללים. כל אחד מהם נשבר בלי סימן.

## 1. סטטוס בכשל - 404, 503, או 200

החוזה של `neighborhood-page.ts` ו-`deals-page.ts`: `undefined` הוא כשל
זמני (timeout, `!res.ok`, זריקה). `null` הוא "המסד אמר שאין". אובייקט
הוא רשומה. **אין `noindex` על `undefined`.** ה-canonical נכתב מהכתובת
לפני הקריאה למסד, כדי שסופאבייס איטי לא יאחד דפים.

| מצב | סטטוס | `noindex` | מטמון |
| --- | --- | --- | --- |
| נתיב או slug לא תקין, או שהמסד אמר שאין (`null`) | 404 | כן | `no-store` בשתי הכותרות, בלי `Retry-After` |
| timeout, סטטוס שאינו 200, זריקה, או גוף שאינו אובייקט (כולל מערך), ואין עותק של 200 שמולא | 503 | **לא** | `no-store` בשתי הכותרות, `Retry-After: 60` |
| אותו כשל, ויש עותק (`lib/last-good.ts`, זיכרון ה-isolate ו-Blobs של הדיפלוי) | 200 | כמו בעותק | הגוף והכותרות של ההצלחה האחרונה, בלי `Retry-After` |
| דף שאינו לאינדקס: שכונה בלי מודעה פעילה ובלי תוכן ממשי (תיאור מאושר או מדריך), או מחוץ לשוק חי; יישוב עם פחות מ-5 עסקאות, בלי מודעה פעילה, או מחוץ לשוק חי (`lib/indexability.ts`, אותו כלל ב-sitemap) | 200 | כן | מטמון ההצלחה |
| מערך ריק (`prices`, אינדקס `/deals`, בלוק העסקאות ב-sitemap) | 200 | לא | מטמון ההצלחה |
| דף נחיתה או מדור מתווכים: המסד ענה במערך ריק | 200 | כן | `no-store` בשתי הכותרות, בלי `Retry-After` |
| אותו דף, כשל מסד (`undefined`), ואין עותק שמולא | 503 | **לא** | `no-store` בשתי הכותרות, `Retry-After: 60` |

שתי כותרות המטמון, תמיד ביחד: `Cache-Control` ו-`Netlify-CDN-Cache-Control`.
אחת בלי השנייה משאירה את התשובה ב-CDN. `Retry-After` רק על 503.

**פונקציה ששואלת את המסד ולא מגדירה מטמון משלמת סיבוב ל-Supabase בכל בקשה.**
כך `index-jsonld.ts` ו-`projects-page.ts`, שרק מוסיפים JSON-LD, הביאו את
`/agencies` ל-1.5 שניות עד הבייט הראשון (`slow_ttfb`, 25.10.2026). גם תשובה
שהשינוי בה הוא לסורק בלבד מקבלת את "מטמון ההצלחה", וכשל מסד - בלי מטמון.
הבדיקה שלה כותבת את שני המקרים (`scripts/index_jsonld_test.ts`).

**והכותרת לבדה אינה מטמון.** ‏`Netlify-CDN-Cache-Control` חלה רק כשב-`config` של
הפונקציה כתוב `cache: "manual"`. בלי זה Netlify מריצה את הפונקציה בכל בקשה, הכותרת
יוצאת, והדף נראה "שמור לדקה" בקוד ובתיעוד. כך `og-tags.ts` עד 25.11.2026, ו-
`index-jsonld.ts` עד 6.12.2026 (`/agencies`: חמש קריאות למסד בכל בקשה, 485-1,150ms).
הבדיקה: אותה כתובת פעמיים על אותו חיבור, ו-`cache-status` צריך לומר `hit`.
**ועם `cache: "manual"` כל יציאה בלי מילוי (או במילוי חלקי) נושאת `Netlify-CDN-Cache-Control: no-store`**,
אחרת היא תלויה בכותרות של הקובץ הסטטי. נכון ל-6.12.2026 חסר `cache: "manual"` גם
ב-`brokers-page`, `projects-page`, `neighborhood-page`, `prices-page`, `silo-page`
ו-`sitemap.ts`: הכותרת נכתבת שם והפונקציה רצה בכל בקשה. מוסיפים פונקציה אחת בכל
פעם, אחרי מעבר על כל נתיב יציאה שלה.

גוף ה-503 הוא מעטפת ה-HTML, כדי שה-JS בדפדפן עדיין יוכל למלא. לא דף
שגיאה חלופי, ולא `noindex`.

**דף נכס בלבד** (`og-tags.ts`, הנתיב נגמר ב-`/property`): חסר הוא 404
עם `noindex` ו-`no-store`; כשל מסד מגיש עותק מלא קודם ב-200, ובלי עותק
הוא 503 בלי `noindex`. שאר דפי
הפירוט (משרד, סוכן/ת, כתבה, פרויקט, יזם, בעל מקצוע) נשארים כמו שהם -
חסר הוא 200 עם `noindex`, וכשל מחזיר את התשובה המקורית. שאילתת
הסוכן/ת היא שאילתה שנייה, וכישלון שלה אינו מפיל את דף הנכס.
‏**ולכן `/property` בלי `?id=` הוא 404 תקין** - ובדיקה חיה שמודדת אותו מקבלת
"חמור" על דף שעובד (‏`page_error` של הסוכן התפעולי, 24-25.10.2026). ‏`_live_pages`
ב-`ops_agent/probes/frontend.py` שולף נכס פעיל מהמסד; כך גם כל בדיקה חדשה
מול דף פירוט - עם מפתח אמיתי, לא בלעדיו.

‏**דף הנכס נשלף בסבב אחד** (‏`property_page_bundle`, מ-25.11.2026), ושני הסבבים
הישנים הם הגיבוי כשהתשובה אינה בצורה שלה. ‏404 על הפונקציה אינו "אין נכס" - רק
‏`{"found": false}`. עמודה חדשה לדף נכנסת **גם** ל-`cols` וגם לפונקציה במסד, ו-
‏`Server-Timing` עם `desc="legacy"` בפרודקשן הוא הסימן היחיד שהפונקציה נכשלת
(‏`docs/social-preview.md`).

מערך ריק אינו "אין רשומה". גוף שאינו אובייקט אינו 404.

## 2. מילוי ה-HTML הראשון

מה שהסורק צריך לראות נכתב לתוך **אותם `id`** שה-JS כותב אחר כך
(`fillText` / `fillInner` / `unhide` ב-`og-tags.ts`). `fillText` נוגע
רק באלמנט שאין בתוכו תגיות. `fillInner` ממלא רק אלמנט ריק. תווית,
סדר גלולות וסדר הדגשות מועתקים מהדף, עם הערה שמצביעה על הקובץ
(‏`assets/property.js` אינו מודול). בלי אייקונים: ה-JS דורס את
ה-`innerHTML`, והסורק צריך את הטקסט.

**הסמן שבו הבלוק נגמר הוא הערה של מילה אחת בלי רווח** (‏`<!--/deals-->`,
‏`<!--area-links-->`). מ-2.11.2026 הפריסה מוחקת כל הערת HTML אחרת
(‏`scripts/build_minify.mjs`), ולכן סמן חדש עם רווח או עם טקסט לצדו
(‏`<!-- סוף הבלוק -->`) נעלם באוויר, ה-regex לא מוצא אותו, והדף יוצא בלי התוכן
מהשרת - בלי שגיאה. בדיקה: להריץ את הבנייה על עותק (הסקיל `perf-measure`) ולוודא
שהסמן שם.

‏H1 אחד. בלוק "לא נמצא" אינו כותרת, ואינו ב-DOM של דף שהצליח. הוא
נוצר כפסקה רק ב-404 או כשהדפדפן לא מצא את הרשומה.

## 3. בלוק ב-sitemap שלא נשמט בשקט

מקור GET שנכשל חוזר כרשימה ריקה. sitemap חלקי אינו מוחק מהאינדקס, ולכן
במקורות הרגילים חלקי עדיף על 500. כישלון של **כל** המקורות נופל אל
`sitemap.xml` הסטטי, ב-200.

בלוק "עסקאות לפי יישוב" הוא היוצא מן הכלל (`sitemap.ts`):

- POST אל `deal_settlements_public`, כמו `deals-page.ts`, עם timeout
  של 8 שניות. ה-GET ב-2.5 שניות נכשל בשקט.
- `200 []` הוא תשובה לגיטימית ונשאר 200, עם אפס בשורת הספירה.
- כשל (timeout, סטטוס שאינו 200, גוף שאינו מערך) **ויש כתובות ממקור
  אחר**: עותק של sitemap מלא שהצליח יוצא 200, אותו גוף. בלי עותק יוצא
  503, `Retry-After: 60`, ושתי כותרות `no-store`. לא מפרסמים 200 חדש
  שבלוק העסקאות ריק בו והשאר מלא. נפילת כל המקורות אינה דורסת את העותק.
- הבדיקה שנופלת על ההשמטה השקטה: `scripts/sitemap_test.ts`.

## 4. וידאו ה-hero ו-LCP

תמונת השער היא ה-LCP: `<img class="bento-video-bg">` עם
`fetchpriority="high"`, בלי הפילטר של המחלקה עד שהנגן רץ. אין
`autoplay`. `preload="none"`. אין `src` בזמן הרינדור, ואין `play()`.

ה-`src` נקבע בלחיצה, או ב-idle **אחרי** `window` `load`
(‏`requestIdleCallback` עם timeout של כ-4000, ואחרת `setTimeout` של
כ-2000). ה-idle רק קובע `src` ואינו מנגן. הלחיצה הראשונה מנגנת
מושתק; לחיצה שאחריה משאירה את מתג ההשתקה. `prefers-reduced-motion`,
‏Save-Data ו-2G נשארים בלי קובץ (`heroVideoSource` מחזיר `null`).

## 5. CLS ו-LCP של תמונה

הכשלים כאן שקטים. הדף נראה תקין, והמספר מתגלה רק ב-Lighthouse.

### מקום שמור לפני שהתוכן נכנס

`#propertyContent{display:none}` עד שה-JS מצייר שם את `footer.site` במסך הראשון. כשהגוף נפתח הפוטר קופץ (נמדד סביב 0.9). `body.has-sticky-bar` שנוסף אחר כך מוסיף עוד 78px. בדף נכס **שנמצא**, `og-tags` מוסיף `property-ready` ו-`has-sticky-bar` כבר ב-HTML הראשון. 404 ו-503 לא מקבלים את המחלקות, כדי לא להציג שלד ריק.

קבוצות הפוטר הן `<details open>`. `site-footer.js` סוגר אותן אחרי הטעינה, וזה בעצמו הזזה. במובייל הן מוסתרות מהציור הראשון (`html.fold-cols` עד 559px, `html.fold-seo` עד 759px). לחיצה במסך הצר פותחת עם `is-open` בלי להוריד את `open`, כדי שבלי JS הכל נשאר פרוש.

### תמונת ה-LCP ב-HTML הראשון, לא אחרי ה-JS

תמונה שנוצרת ב-JS משלמת את השהיית הטעינה (נמדד כ-80% מ-LCP של 12 שניות). בדף נכס התמונה נכתבת ל-`#bentoGrid` עם `data-lcp` ו-`fetchpriority="high"`, ו-`<link rel="preload" as="image">` **לאותה כתובת**, בלי `crossorigin`. `preconnect` ל-Supabase פעמיים: בלי `crossorigin` לתמונה, ועם `crossorigin` ל-REST. אין `<video>` ואין `src` של סרטון ב-HTML הזה.

ה-`preload` של תמונת שער אמיתית, ושני ה-`preconnect` ל-Supabase, נכתבים **מיד אחרי `charset`**. בסוף ה-`head` הדפדפן מגלה אותם רק אחרי עשרות KB של CSS, וזה זמן טעינה של ה-LCP. הפלייסהולדר נשאר מיד אחרי `charset` בלי ה-`preconnect` ביניהם. `data-count` זהה לזה ש-`renderGallery` יכתוב. ה-JS שומר את **אותו צומת** `img` רק אם ה-`src`, ה-`data-count` **וגם** פריסת הסרטון (`bento-video`) תואמים. `data-count` של שער עם סרטון ושל גלריה רגילה מתלכד כשיש שתי תמונות ומעלה. reduced-motion, Save-Data ו-2G לא ידועים לשרת, ולכן אי-התאמה של המחלקה בונה את הגלריה מחדש.

בלי תמונה ובלי פוסטר, כולל סרטון בלי פוסטר, השער הוא `<img class="hero-placeholder" data-lcp fetchpriority="high">` של `/assets/property-placeholder.jpg`, עם `width="1600"` ו-`height="1000"` (16/10, כמו `.bento[data-count="1"] .bento-main`). ה-`preload` שלו נכנס מיד אחרי `charset`, ורק אז. נכס עם תמונה או עם פוסטר לא מקבל את הקובץ הזה. `renderGallery` לא מוחק את הצומת כל עוד מחלקת הסרטון תואמת את `heroVideoSource` (`!!videoSrc === paintedVideo`). אי-התאמה בונה מחדש: סרטון שהדפדפן לא ינגן (reduced-motion, Save-Data, 2G) הופך ל-`bento-empty` עם הלוגו וההודעה, ו-HTML ישן של תא ריק לא מקבל סרטון מעל הלוגו. בסרטון בלי פוסטר שהמחלקה תואמת, ה-`<video>` נשאר `visibility:hidden` עד אירוע `playing`, וה-`img` נשאר ב-DOM גם אחריו, כדי שה-LCP לא יעבור אל `#planningSummary`. `z-index` על הווידאו חל רק כשיש `.hero-placeholder`, לא על סרטון עם פוסטר.

תמונה מ-`/storage/v1/object/public/` יורדת ב-`render/image`, לא כקובץ המלא. הנוסחה ב-`assets/listing-media.js`: `?width=W&quality=70` (בלי גובה). `src` ו-`preload` הם אותה כתובת, רוחב 800. `srcset` הוא 400, 800, 1200 ו-1600. `sizes` הוא `(min-width:640px) 640px, 100vw`. `posterForHero` ב-`assets/property.js` מחזיר את מחרוזת ה-800 הזו בדיוק. מחרוזת אחרת מוחקת את הצומת, והדפדפן מוריד שוב. `data-full` וה-`onerror` חוזרים למקור. הלייטבוקס הוא רוחב 1600, לא הקובץ המלא. `og:image` וה-JSON-LD נשארים על קובץ ה-JPEG המלא. כתובת שאינה מהאחסון לא משתנה. הטרנספורם הראשון של כתובת חדשה איטי (נמדד כ-679ms מול 38ms אחרי שהתוצאה נשמרה). גם האגודל העצל בגלריה יורד ב-`render/image` (רוחב 800, ‏`srcset` 400/800/1200), לא כקובץ המלא.

### כרטיס ראשון בדף שכונה

התמונה הראשונה מהאחסון שלנו (`IMG_HOST`) היא `fetchpriority="high"` ובלי `loading="lazy"`. השאר `loading="lazy"`. הקובץ המלא (מאות KB) מוחלף ב-`render/image`: רוחבים 400, 800 ו-1200, איכות 70, עם `srcset`. `src` הוא רוחב 800. `onerror` מוריד את ה-`srcset` וחוזר לכתובת המקורית. `preload` מצביע על כתובת ה-800, אותה כתובת כמו `src`. תמונה שאינה מהאחסון שלנו לא נכנסת ל-`src`. `alt` הוא סוג, חדרים, עסקה ומקום (`ListingMedia.alt`), לא כותרת המודעה.

### מפת דף הבית

`heroMap` נוצר בטעינה. עשרות פונקציות בודקות `if (heroMap)`, ואתחול שנדחה משנה את הסדר שלהן. מה שנדחה הוא `MapLibre`: `MapTiles.addTo` מוריד כ-280KB גם כש-`#hero-map` הוא `display:none`. `armMapTiles` נקרא בפתיחת המפה, וגם מ-`IntersectionObserver` (מרווח 240px) אם המפה גלויה.

`neighborhoods` בטעינה בלי `boundary` (המצולע הוא רוב המשקל). העמודות שנשארות: `id,name,city,city_id,lat,lng,radius_m,is_planned`. בלי `is_planned` אזור בתכנון בלי נכסים חוזר לרשימה. `boundary` נטען ב-`drawHoodShapes` רק לשכונות שנבחרו; כשל מסמן `null` ומצייר עיגול.

סקריפטים שחסמו את הציור (Leaflet, supabase, כרטיסים) יושבים בסוף ה-`body`, עדיין בלי `defer`, מיד לפני `home.js`. `defer` היה מריץ את `home.js` לפניהם, או את גבריאלה לפני `home.js`.

תמונת ה-LCP של דף הבית היא רקע CSS על `#heroSection`: `hero-valley-800.webp` עד 759px, ו-`hero-valley.webp` משם. `preload` בלי `fetchpriority="high"` לא הקדים את ההורדה. מדידה ישנה: כ-420ms פחות ב-LCP וכ-320ms יותר ב-FCP. `media` על התג לא מספיק: ב-Lighthouse לנייד ירד גם `hero-valley.webp` (כ-260KB).

`city-context.js` ו-`bot-link.js` נשארים ב-`head`. `markets.js` יושב אחרי ה-CSS של התמונה ומיד לפני `CityContext.label()`: ההכרעה הראשונה נשמרת, ו-`market-pages` מזריק `SHUK_MARKET` לפני התג `src="assets/markets.js"`. סוף הדף היה נועל עיר לא נכונה. `auth-return.js` לפני `supabase.js`. `leaflet.css` עם `media="print"` ו-`onload` ל-`all` אינו חוסם את הציור הראשון.

גופן שנטען מראש צריך `crossorigin` גם מאותו דומיין, אחרת ההורדה כפולה. Heebo בדף הבית הוא קובץ משתנה אחד לכל `unicode-range`, והעברית היא מה שנטען מראש. `font-display` נשאר `swap`. אחסון מקומי לא שיפר את ה-FCP במדידה: חמשת הקבצים יורדים מאותו מקור כמו תמונת ה-LCP.

## 6. דף נחיתה עם המודעות

עמוד תוצאות ב-`search-pages.ts` רק מחליף כותרת, תיאור, canonical ו-H1 בתוך `index.html`. המודעות נשארות ב-JS. דף שגוגל כבר מדרגת דרך מסנן (`/?deal=sale&rooms=3` וחבריו) וצריך לאנדקס את המודעות עצמן הוא דף נפרד, באותו דפוס של דף שכונה.

- **הכתובת הציבורית נקובה, וההתאמה ב-Netlify מקודדת.** שורה עברית ב-`_redirects` וב-`config.path` לא נתפסת: הבקשה (`%D7...`) חוזרת 404 של הפלטפורמה, בלי שהפונקציה רצה. ב-`_redirects` יש שורה מקודדת אל המעטפת (`/silo` 200), בלי `/afula/*` שם, כי rewrite כזה היה מגיש גם את דף המתווכים מאותו קובץ. ב-`config.path` יש `/afula/*` (כמו `/n/*`). נתיב שאינו של הפונקציה חוזר מ-`context.next()` כמו שהוא, בלי 404: אחרת הפונקציה הראשונה בשרשרת בולעת את הדף השני. `/silo` בלי סוג נשאר 404 עם `noindex`.
- **ה-canonical של המסנן מצביע על הדף**, כולל שתי הצורות של גרש בסוג הנכס (`'` ו-`%27`, וגם גרש עברי). `matchKey` מנרמל אותן לאותו מפתח. שורה ב-`SEARCH_PAGES` עם `landing` כותבת את ה-canonical אל הדף ולא אל `/?query`. סינון `deal=sale` בלי דף משלו מצביע על `/afula/דירות-למכירה`, כמו `/?deal=sale`. `deal=commercial` ו-`ptype` שלו מצביעים על `/afula/נדלן-מסחרי` (הנתיב המקודד) רק כשיש מלאי פעיל בעפולה. כתובת `?deal=` אינה ב-sitemap.
- **הרשימה ב-HTML הראשון**, מאותו קובץ render שהדפדפן מריץ כשאין `data-ssr`. כרטיס ראשון עם מידות ו-`render/image`, כמו דף שכונה.
- **סרגל החיפוש נכתב בשרת** (`assets/listing-explorer.js`, `toolbarHtml` מתוך `render()`), עם הערכים של הדף, ו-`silo-page.ts` מייבא את `search-core.js` ואת הסרגל לפני `silo-render.js`. הסינון בדפדפן נכתב לכתובת, וה-canonical נשאר בלי query. המצב ההתחלתי חייב להחזיר את הנכסים של `queryOf` באותו סדר, אחרת ההידרציה מחליפה כרטיסים וקופצת (`scripts/listing_explorer_test.mjs`).
- **רשימה ריקה אינה כשל.** מערך ריק הוא 200 עם `noindex` ו-`no-store`, בלי `Retry-After`. זה שונה במכוון משורת `prices` בטבלה למעלה: שם דף ריק הוא הדף. כאן אין מה לאנדקס. `undefined` בלי עותק שמולא נשאר 503 בלי `noindex`, עם ה-canonical של הכתובת כבר כתוב. יש עותק - הוא יוצא 200.
- **שלושה בלוקי JSON-LD**, לא אחד במקום השני: `WebPage`, `BreadcrumbList`, `ItemList`. `<` בתוך JSON הוא `\u003c`. הבדיקה מפרסרת את שלושתם. `FAQPage` הוא בלוק רביעי, והשאלות זהות ל-`<details>` שבעמוד. הוא אינו מחליף אף אחד מהשלושה.
- **תמונת הגיבור** לפי סוג (`HEROES` ב-`silo-render.js`), `fetchpriority="high"`, עם `srcset` ו-`preload` שמצביע עליה. בטלפון בלי מתאר `w`. סוג לא מוכר ודף המתווכים נשארים על תמונת העמק. הגובה בטלפון צר הוא `min(56svh, 460px)`, ומ-760px `min(460px, 100svh - 67px)` (שולחן נשאר 460px, טלפון לרוחב מתכווץ). לכרטיסים יש `width` ו-`height`, והם `loading="lazy"`. שורת הנתונים בגיבור קופצת כש-Heebo מחליף גופן רחב יותר. המספרים חיים, אז אין `size-adjust` אחד, והגיבוי המקומי אינו באנדרואיד. עד 759px ל-`.land-chips` יש `min-height` של שתי שורות ב-`landing-hero-v10.css`. בלי זה דף על גבול השורה (בתים ומגרשים בעמק, רוחב 412) זז, ודף שהגיבוי שלו צר יותר (מגדל העמק ב-360, בתים בעפולה ב-412) זז לכיוון ההפוך.
- **`/projects` הוא חריג לרשימה ריקה.** אין עליו `noindex`, והוא נשאר ב-sitemap גם בלי פרויקט. `ItemList` רק כשיש פרויקט. המדריך ב-HTML. `projects-page.ts`, לא `index-jsonld.ts`.
- **עפולה נשארת שורה סטטית** ב-`sitemap.xml` (`changefreq`, `priority`). ‏`sitemap.ts` אינו מוסיף אותה שוב: `polish` מזהה `loc` קיים, שם או מקודד, ומכניס רק `lastmod`. עיר אחרת מ-`CITIES` נכנסת ל-sitemap החי רק אם `landingIndexable` והדף אינו רשימה ריקה, בלי `changefreq` ובלי `priority`. אין לה שורה ב-`SOURCES`. ‏`check_canonical.py` עדיין דורש את שורת השוק החי בקובץ הסטטי (נפילה לקובץ) ואוסר שורה של שוק שאינו חי. דף עם `names` מכסה כמה יישובים באותו סינון; בלי השדה נשאר `cityName` האחד. עיר עם `types` אינה מקבלת את שלושת הסוגים. `CollectionPage` ב-`@graph` רק כש-`ld` הוא `collection`.

מדור מתווכים (`/afula/מתווכים`) יושב על אותו חוזה סטטוס. ה-`ItemList` שלו הוא `LocalBusiness` + `RealEstateAgent`, ועוד `BreadcrumbList`. הוא אינו מחליף את `/about`.

## 7. תמונה עם שם, ורשימה שקיימת גם בלי JS

שני כשלים שקטים שביקורת ה-SEO של 5.11.2026 מצאה (`docs/seo-audits/2026-11-05.md`), ושניהם נראו תקינים לחלוטין בדפדפן.

- **כל תמונה שהשרת כותב נושאת `alt` עם תוכן, אלא אם היא דקורטיבית בכוונה.** תמונת נכס: סוג, חדרים, עסקה (למכירה/להשכרה) ושכונה או עיר, ובגלריה גם "תמונה N מתוך M". אותו נוסח בשרת (`heroPaint` ב-`og-tags.ts`) ובדפדפן (`galleryAlt` ב-`assets/property.js`), שניהם מ-`ListingMedia.alt`, כדי ששמירת הצומת לא תחליף alt באחר. רק שדות שקיימים על המודעה. בלי כותרת חופשית ובלי ספירת מודעות. לוגו משרד: שם המשרד (`logo` ב-`assets/brokers-render.js`). תמונת הנושא של משרד: "תמונת הנושא של {שם}". פוסטר של סרטון נשאר `alt=""` כי התא `aria-hidden`. ממלא מקום, אווטאר ליד שם גלוי ולוגו כפול נשארים `alt=""`. ‏`alt=""` על תמונת ה-LCP מחק את כל תמונות הנכסים מחיפוש התמונות, ושום בדיקה לא צעקה.
- **דף רשימה (`/agents`, `/agencies`, `/articles`, `/professionals`) כותב את הקישורים לפריטים ב-HTML הראשון**, לתוך אותה רשת ריקה שה-JS ממלא (`fillGrid` ב-`index-jsonld.ts`, עד 120 קישורים, `prosGrid` מאבד את `hidden`). ה-JS מחליף את ה-`innerHTML` ואת `hidden` לפי התוצאות, כמו קודם. ‏`ItemList` עם 51 פריטים ו-HTML עם קישור אחד היו סתירה שסורק בלי JS רואה כ"אין כאן יועצי נדל״ן עדיין". רשת שאינה ריקה אינה מתמלאת, ו-HTML בלי הרשת (הבדיקה) יוצא כמו שהוא.

## מה לא לערבב לכאן

מדיניות "שכונה דקה ב-sitemap" ודף עיר `/n/{עיר}` - החלטות נפרדות. שינוי שלהן אינו תיקון של הכללים למעלה. כללי ה-LCP של דף הבית יושבים בסעיף 5, לא כתוספת אגבית לתיקון סטטוס. הכרטיסים המלאים של דפי הרשימה נשארים בדפדפן; סעיף 7 מכניס לשרת את הקישורים בלבד.

מיגרציה שמקצרת שאילתה של דף edge (טבלה מוכנה מראש) נכנסת רק כקובץ
ב-`supabase/migrations/`, עם version גדול מהאחרון ב-`main`, ואינה
מוחלת מהדשבורד. הסקיל `new-migration`.

## בדיקה

```sh
node --experimental-strip-types scripts/neighborhood_page_test.ts
node --experimental-strip-types scripts/deals_page_test.ts
node --experimental-strip-types scripts/prices_page_test.ts
node --experimental-strip-types scripts/og_tags_test.ts
node --experimental-strip-types scripts/sitemap_test.ts
node --experimental-strip-types scripts/property_hero_video_test.ts
node --experimental-strip-types scripts/silo_page_test.ts
node --experimental-strip-types scripts/projects_page_test.ts
node --experimental-strip-types scripts/search_pages_test.ts
```

התיעוד: `docs/neighborhood-pages.md`, `docs/settlement-deals.md`,
`docs/city-prices.md`, `docs/social-preview.md`, `docs/sitemap.md`,
`docs/property-marketing-video.md`, `docs/search-map-experience.md`,
`docs/search-landing-pages.md`.
