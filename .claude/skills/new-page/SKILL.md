---
name: new-page
description: יצירת דף HTML חדש בשורש האתר (שוק נדל״ן) — GTM, בלוק PWA, אימות Search Console, canonical, sitemap, מדידת אירועים, בריחת HTML, פוטר ו-robots. Use when adding a new page to the site, creating a new .html file in the repo root, or when a page was added and something about it is not measured / not indexed / not escaped.
---

# דף חדש באתר

לאתר **אין תבנית משותפת**. כל דף הוא קובץ HTML עצמאי ש-Netlify מפרסם כמו
שהוא, ולכן כל מה שדף צריך — נמצא בתוכו. דף שנוצר בהעתקה חלקית נטען,
נראה תקין, ומתנהג כרגיל — והפער מתגלה חודש אחרי.

**הדרך הבטוחה: להעתיק דף קיים דומה ולשנות אותו**, ולא לכתוב head מאפס.
לדף תוכן — `about.html`. לדף עם נתונים מ-Supabase — `agents.html`.

## סדר הפעולות

### 1. מאיזה סוג הדף

| סוג | דוגמאות | טוען `events.js`? |
| --- | --- | --- |
| ציבורי | נכס, משרד, כתבה, מחירון | **כן** |
| אזור אישי | `crm`, `developer-crm`, `professional-manage` | **לא** |
| קשר אישי סוכן/ת-לקוח/ה עם טוקן | `showcase`, `cma`, `plan`, `owner-report` | **לא** - לקוח/ה או בעל/ת נכס קיימ/ת, לא ליד חדש. ב-`PRIVATE_PAGES` של `check_events.py`, וב-`PRIVATE` של `check_canonical.py` ו-`Disallow` ב-`robots.txt` |
| קישור הסרה או ניהול מהודעה, עם טוקן ב-fragment | `reminders-off`, `manage-alerts` | **לא** - ב-`PRIVATE_PAGES` וב-`PRIVATE` וב-`robots.txt` כמו הקודם, **ובנוסף** הטוקן יוצא מהכתובת עם `history.replaceState` מיד אחרי הקריאה, והדף נרשם ברשימה שב-GTM (ראו למטה) |

**דף פרטי עם טוקן בכתובת נרשם גם ב-GTM, וזו הרשימה השלישית שנשכחת.** המשתנה `Page URL - private pages without query` (נכנס בגרסה 21)
שולח ל-GA4 כתובת בלי query ובלי fragment, אבל רק לעמודים שה-regex שלו מונה. עמוד פרטי שאינו ברשימה שולח את הכתובת המלאה, עם הטוקן.
`check_gtm_container.py` אינו בודק את הרשימה הזו. הוספה: עורכים את המשתנה ב-GTM, מפרסמים ומייצאים מחדש (`gtm/README.md`).
`reminders-off` ו-`manage-alerts` נוספו לרשימה בגרסה 23 של המכולה (22.11.2026), והקוד מוציא את ה-fragment בעצמו כשכבה שנייה.

הכלל הזה אינו סגנוני. `events.js` סופר כל לחיצת `wa.me` ו-`tel:` בדף
כפניית גולש/ת לסוכן/ת. באזור האישי סוכנים מתקשרים ללקוחות של **עצמם**,
וטעינת הקובץ שם הייתה מזהמת את המדד. פרטים: `docs/analytics-events.md`.

**ובדף ציבורי — כל קישור קשר בו חייב להיות מסווג.** המאזין מואצל וסופר
כל `wa.me` וכל `tel:` בדף, ולא כל אחד מהם הוא ליד:

| הקישור בדף | הסימון |
| --- | --- |
| מספר של סוכן/ת | (ללא) |
| העוזר הציבורי בוואטסאפ | `data-bot` |
| "שתפו בוואטסאפ" (`wa.me/?text=`, בלי מספר) | `data-share` |
| המספר או המייל של שוק נדל״ן בבלוק הקשר | `data-site-contact` |
| חברה יזמית, ומשרד המכירות של פרויקט שלה | `data-developer` |

**‏`data-site-contact` היא המלכודת:** בלוק הקשר מועתק לכל דף חדש, ובלי
הסימון כל לחיצה על המספר שלנו נספרת כפנייה למתווך/ת.

**ו-`data-developer` היא זו שדורשת מחשבה ולא העתקה:** היא אינה מתקנת
קישור שנספר בטעות אלא מפרידה משפך. קונה מיזם ישירות אינו פנייה
למתווך/ת — אין עמלה ואין בלעדיות — ולכן גם "חיוג למשרד המכירות" בדף
פרויקט נושא אותה, ולא רק דף החברה.

**ואסור לשלוח פרטים אישיים ל-GA4** — לא אימייל, לא טלפון, לא שם ולא
כתובת. `scripts/check_events.py` חוסם את שני הכללים ב-CI.

### 2. ה-`<head>` — לפי הסדר הזה

```html
<meta charset="UTF-8">
<!-- Google Tag Manager -->  ← מיד אחרי charset, מועתק מ-index.html כלשונו
<script src="assets/esc.js"></script>        ← אם הדף מכניס ערכים ל-innerHTML
<script src="assets/events.js"></script>     ← דף ציבורי בלבד
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>… | שוק נדל״ן</title>
<link rel="icon" href="/assets/favicon-192.png" type="image/png" sizes="192x192">
<link rel="icon" href="/assets/favicon-96.png" type="image/png" sizes="96x96">
<link rel="icon" href="/assets/favicon-48.png" type="image/png" sizes="48x48">
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" type="image/x-icon">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" sizes="any">
← כאן בלוק ה-PWA, מועתק מ-index.html כלשונו (ראו סעיף 3)
← ומיד אחריו תגית האימות של Search Console (ראו סעיף 4)
← ואחריה canonical — בדף ציבורי סטטי בלבד (ראו סעיף 7)
<meta name="description" content="…">
<link rel="stylesheet" href="assets/design-system.css">
<link rel="stylesheet" href="assets/site-footer.css">
<script defer src="assets/site-footer.js"></script>
```

`<meta charset>` נשאר **ראשון**. דחיפת ה-GTM לפניו גורמת לדפדפן לנחש
קידוד, והעברית מוצגת כג'יבריש.

ומיד אחרי `<body>` — קטע ה-`noscript` של GTM. גם הוא מועתק כלשונו, וגם
הוא חייב להיות **מיד** אחרי `<body>`: iframe שנדחק אחרי תוכן הדף נטען
מאוחר, ובדפים ארוכים עלול לא להיטען כלל.

### 3. בלוק ה-PWA — האתר ניתן להתקנה, וגם הדף הזה

מיד אחרי קישורי ה-favicon, מועתק מ-`index.html` כלשונו:

```html
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#0e2a6b">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="שוק נדל״ן">
<script defer src="assets/pwa-install.js"></script>
```

| סוג הדף | מה משתנה |
| --- | --- |
| ציבורי | כלשונו |
| אזור אישי | `href="/app-crm.webmanifest"`, הכותרת `content="אזור אישי"`, ו-`<script … data-first-visit="show">` |
| אזור אישי של בעלי מקצוע (`professional-crm`, `professional-manage`) | `href="/app-professional.webmanifest"` ו-`data-first-visit="show"`; ב-`check_pwa.py` הם ב-`PAGE_MANIFEST` |
| תהליך (תשלום, חתימה) | `<script … data-no-auto>` — בלי רצועה אוטומטית |
| סרגל קבוע בתחתית | `<script … data-bottom="124px">` (‏ה-CRM) |

**‏`data-first-visit="show"` באזור האישי, ולא בדף ציבורי.** מאוקטובר 2026
הרצועה עולה בדף ציבורי רק **מהביקור השני** - המדידה הראתה שחשיפה רחבה
לקהל קר מייצרת ביקורים ולא התקנות (‏185 הצגות → 4 לחיצות → התקנה אחת).
באזור האישי זה לא חל: כדי להגיע לשם צריך להתחבר, כלומר כבר יש חשבון וכבר
הייתה היכרות, ושם גם נמדד יחס הלחיצה הגבוה באתר. שלושת הדפים -
‏`crm`, `developer-crm`, `professional-manage` - נושאים את המאפיין.

דף בלי הבלוק נטען ונראה תקין; מה שחסר הוא ההצעה להתקין, ומי שכבר התקין/ה
עלול/ה לצאת מהאפליקציה לדפדפן כשיגיע אליו. `scripts/check_pwa.py` חוסם
זאת ב-CI. הפרטים: `docs/pwa-install.md`.

### 4. תגית האימות של Search Console

מיד אחרי בלוק ה-PWA, זהה בכל דף ובכל סוג דף:

```html
<meta name="google-site-verification" content="_ALC1h51UGYFz3-d53Q9wYeB88QS5ow5DbJ-ZgV1PDA">
```

היא מוכיחה לגוגל שהאתר שלנו. בלי אימות אין גישה לדוחות החיפוש, אין הגשת
`sitemap` ואין בקשת אינדוקס — וגוגל בודקת את התגית שוב גם אחרי שהאימות
עבר. `scripts/check_search_console.py` חוסם דף חסר ב-CI, ו-`--fix` שותל
אותה. הפרטים: `docs/security-headers.md`.

### 5. ערכים מהמסד → תמיד דרך `escapeHtml`

הדף טוען `assets/esc.js` ומשתמש ב-`escapeHtml` הגלובלית. **אין להגדיר
בריחה משלך בדף** — זה בדיוק מה שיצר את ההזרקה שתוקנה ב-`buildSearchRow`.

```js
row.innerHTML = `<div class="t">${escapeHtml(p.title)}</div>`;
```

כתובת תמונה בתוך `url('…')` שבתוך `style="…"` היא מקרה אחר — שם צריך
`cssUrl` (ראו `index.html`), כי `escapeHtml` אינה מגינה על גרש בודד
בתוך CSS.

### ‏5א. הודעת שגיאה - בעברית, לא `error.message`

שגיאה מ-Supabase, מהדפדפן או מפונקציית Edge היא אנגלית (`Failed to fetch`,
‏`Load failed` בספארי, `db_error`). **לא מציגים אותה כמו שהיא.**

- דף שטוען `assets/friendly-error.js` (‏`<script src>` אחרי `esc.js`):
  `FriendlyError.text(err)`. מתחת לאלמנט השגיאה אפשר להוסיף
  `FriendlyError.attachHelp(el, el.textContent)` - קישור "לעזרה בוואטסאפ"
  עם `data-site-contact`, ולכן `check_events.py` מקבל אותו.
- דף ציבורי שלא רוצים להוסיף לו בקשה: מציגים `err.message` רק כשיש בו
  עברית (`/[֐-׿]/.test(err.message || '')`), ואחרת הודעה קבועה
  בעברית. **לא** `err.message !== 'Failed to fetch'` - ספארי אומר
  `Load failed` והוא עובר.

הפרטים: `docs/friendly-errors.md`.

### 6. פרטיות כתובת

דף שמציג נכס מציג **רחוב ושכונה, לא מספר בית**. יש `maskHouseNumber`
ו-`publicAddressText` ב-`property.html`. הכלל והנימוק:
`docs/property-address-privacy.md`.

### ‏6א. דף שמוגש גם תחת נתיב (`/deals/afula`)

שורת `200` ב-`_redirects` שמגישה את הדף תחת תת-נתיב שוברת כל כתובת
יחסית בו: ‏`assets/x.js` נפתר ל-`/deals/assets/x.js`, והדף נטען בלי
עיצוב ובלי JS. ‏`<base href="/">` מיד אחרי קטע ה-GTM, לפני כל כתובת
יחסית, ושאר הדף נשאר כמו בכל האתר. ה-canonical של כל נתיב מוזרק מה-
Edge Function **מהכתובת עצמה**, לא מתשובת המסד. הדוגמה: `deals.html`
(הסקיל `settlement-deals`).

### 7. האם הדף צריך להיסרק

**דף פרטי** (אזור אישי, חתימה, קישור עם טוקן) נוסף ל-`robots.txt` **בשתי
הצורות** — עם `.html` ובלעדיה, כי Netlify מגיש את שתיהן:

```
Disallow: /my-page
Disallow: /my-page.html
```

**דף ציבורי סטטי** צריך שלושה דברים, וכולם ידניים:

1. שורה ב-`sitemap.xml` — הקובץ הוא מקור האמת לדפים הסטטיים.
2. תגית `canonical` ב-`<head>`, מיד אחרי תגית האימות:

```html
<link rel="canonical" href="https://shuknadlan.co.il/my-page">
```

3. שורת 301 ב-`_redirects`, ליד שאר הדפים הסטטיים:

```
/my-page.html    /my-page    301!
```

‏Netlify **אינה** מפנה `.html` לחסרת הסיומת מעצמה - `/about.html` ו-`/about`
החזירו שניהם 200 עד 5.11.2026, וה-canonical רק כיסה את הכפילות. סימן
הקריאה חובה, כי הקובץ קיים והכלל צריך לגבור עליו. דף פירוט שעובר דרך
`og-tags.ts` (נכס, משרד, סוכן/ת, כתבה, בעל/ת מקצוע, פרויקט, יזם) **לא**
נכנס לשם: הפונקציה רצה לפני ההפניה, והיא זו שמחזירה 301 (ראו `/agency.html`).

הכתובת היא **בלי הסיומת**, כי Netlify מגיש כל דף גם כ-`/my-page` וגם
כ-`/my-page.html` — שתי כתובות לאותו תוכן, וגוגל בוחרת לבד איזו לאנדקס
אם לא נאמר לה. לדף הבית זו `https://shuknadlan.co.il/`.

**דף פירוט** (קובץ אחד שמגיש רשומות מהמסד לפי `?id=` או `?slug=`) הוא
המקרה ההפוך, ובשלושה מקומות:

| מה | איפה | למה |
| --- | --- | --- |
| הכתובות | `SOURCES` ב-`netlify/edge-functions/sitemap.ts` | הקישורים אליו נבנים ב-JS, וסורק אינו יכול לעקוב אחריהם |
| `canonical` ו-`og:` | `config.path` ב-`netlify/edge-functions/og-tags.ts` | מוזרקות בשרת מהמסד |
| `canonical` סטטית | **אין.** אסור | ראו למטה |

**הקוד של פונקציות ה-edge עצמן** (סטטוס בכשל, מילוי ה-HTML הראשון, מטמון): הסקיל `seo-edge`. כאן רק הרישום של דף חדש בהן.

**ואסור לתת לדף פירוט תגית `canonical` סטטית.** היא יכולה להצהיר רק על
`/my-page` בלי הפרמטר, ו-`og-tags.ts` נופלת בחזרה לדף כמו שהוא בכל כשל
(Supabase איטי, רשומה שאינה פעילה) — כלומר תקלה של דקה בשרת הייתה מאחדת
את **כל** הרשומות לכתובת אחת ומוחקת אותן מהאינדקס. במסלול הזה היא
מזריקה `noindex,follow` במקום, אבל **רק** כשהמסד ענה במפורש שאין רשומה:
`docs/social-preview.md`.

**ודף פירוט צריך גם תוכן מהשרת, לא רק תגיות.** מנועי AI (ChatGPT,
Perplexity, Claude) **אינם מריצים JS**: דף שה-H1 שלו הוא `-` והגוף נבנה
ב-JS נראה להם ריק, גם כשהתגיות מושלמות. בדיקת ה-SEO של 9.10.2026 מצאה
כך את דף הנכס, הכתבה והמשרד. ב-`og-tags.ts` לכל `…Meta` יש שלושה שדות
לזה:

| שדה | מה | דוגמה |
| --- | --- | --- |
| `fills` | טקסט לאלמנט פשוט לפי id | ‏H1 ‏`propTitle`, ‏`articleTitle`, ‏`brandName` |
| `inner` | מבנה (‏HTML מוברח) לאלמנט **ריק** | גוף הכתבה, "על המשרד" |
| `reveal` | הסרת `hidden` ממקטע שמולא | `descSection`, ‏`aboutSec` |

**מבנה שגם ה-JS בונה יושב בקובץ משותף ב-`assets/`**, שנטען בדף כ-`<script src>`
**ומיובא** ב-edge לתופעת הלוואי שלו, בלי `export` (‏`article-body.js`,
‏`agency-about.js`, ‏`prices-render.js`, ‏`markets.js`). שני מימושים של אותו
כלל מתפצלים, והדף קופץ בטעינה. בכתבה שני הצדדים מכניסים את
`ShukArticleBody.html()` (טקסט מוברח וקישורי http(s)), ולא בונים את ה-HTML
כל אחד לבד. בשאר הקבצים הקובץ מחזיר נתונים: השרת בונה בבריחה, הדפדפן
ב-`textContent`. בדיקה ב-`scripts/og_tags_test.ts` מריצה את
הפונקציה על **הדף האמיתי** (`serve(...)`), כי ה-id-ים בו הם החוזה.

**וכל קישור לדף החדש — ואליו — נכתב בלי הסיומת:**

```html
<a href="/my-page">…</a>     <!-- ולא my-page.html -->
<a href="/">…</a>            <!-- דף הבית -->
```

זה חל גם על כתובת שנבנית ב-JS (`'/property?id=' + id`) ועל קישור
ש-Edge Function שולחת בוואטסאפ או במייל. `href="my-page.html"` עובד,
נראה תקין ומשלם הפניה 301 בכל לחיצה - ובשביל גוגל זו כתובת שכל מה שיש
בה הוא הפניה, כלומר הדוח "הדף מפנה לכתובת אתר אחרת". הבדיקה למטה חוסמת
את זה.

```sh
python scripts/check_canonical.py        # בודקת את כל הסעיף הזה
python scripts/check_canonical.py --fix  # שותלת canonical בדף סטטי
```

הבדיקה מחזיקה את שלוש המחלקות בשמן, ולכן **דף חדש שאינה מכירה נחשב דף
סטטי ציבורי** — ואז היא דורשת ממנו canonical ושורה ב-sitemap. זו הכוונה:
דף חדש מכריח החלטה במקום להישמט. הפרטים: `docs/security-headers.md`,
`docs/sitemap.md`.

### 8. לפני הדחיפה

```sh
python scripts/check_gtm.py             # תגיות GTM בכל דף
python scripts/check_escapers.py        # בריחה אחת, מלאה
python scripts/check_pwa.py             # בלוק ה-PWA בכל דף
python scripts/check_search_console.py  # תגית האימות בכל דף
python scripts/check_canonical.py       # canonical, sitemap ו-robots
python scripts/check_events.py          # סיווג קישורי קשר, ואין PII
```

שישתן חוסמות ב-CI. הפלט שלהן מראה בדיוק מה להדביק ואיפה.

## מה שנשכח הכי הרבה

1. **קטע ה-`noscript`** — קל לזכור את ה-`<script>` ולשכוח אותו.
2. **`events.js` בדף ציבורי** — הדף עובד, פשוט לא נמדד. וגרוע מזה:
   **`data-site-contact` על המספר שלנו** בבלוק הקשר שהועתק לדף — שם
   המדידה כן עובדת, והיא מנפחת את המדד העסקי המרכזי בלי שום סימן.
3. **בלוק ה-PWA** — הדף נטען, פשוט לא ניתן להתקנה.
4. **תגית האימות** — הדף נטען, פשוט לא ניתן לאמת אותו מול גוגל.
5. **הדף לא נוסף ל-`sitemap.xml`/`robots.txt`, או בלי `canonical`** — הדף
   נטען, פשוט אינו מופיע בגוגל. `developer.html` היה כך עד שנתפס.
6. **תיעוד** — יכולת חדשה מקבלת מסמך ב-`docs/`, באותו PR.
7. **עמוד פרטי עם טוקן שאינו ברשימת GTM, או שנשאר עם הטוקן בכתובת** — הדף עובד, והטוקן נשמר ב-GA4. ראו "דף פרטי עם טוקן" בסעיף 1.
8. **הודעת העוגיות בדף ציבורי שאינו טוען את `events.js`** — `events.js` מזריק את `assets/cookie-notice.js`
   בביקור הראשון, ולכן דף ציבורי שבכוונה לא טוען אותו (כמו `agency-signup.html`) נושא תגית ישירה משלו.
   בלעדיה הדף נטען תקין, ומי שנכנס/ה לאתר דרכו לא רואה את ההודעה ש-`privacy.html` מבטיחה. דף אזור אישי
   ודף טוקן פרטי - בלי ההודעה. `docs/analytics-user-data.md`, "הודעת העוגיות".
9. **כפתור או סרגל צף חדש בתחתית המסך** — מצטרף לרשימת הבוררים בסוף ה-CSS של `assets/cookie-notice.js`
   (`margin-bottom:var(--shuk-cookie-h)`). אחרת רצועת העוגיות מכסה אותו בביקור הראשון, בלי שום שגיאה.

## עיצוב: פינות מעוגלות, וסגנון שלא חל

- **פינות מעוגלות** - ההעדפה של האתר (אוקטובר 2026). הסולם ב-`design-system.css`
  סעיף 3 ובטוקנים `--radius-*`; רכיב חדש לוקח משם, ולא `border-radius:0`.
- **‏`design-system.css` נטען אחרי ה-`<style>` של הדף.** כלל בדף בספציפיות שווה
  לכלל שם מפסיד - גם `!important` מול `!important` - בלי שום סימן. כשמשהו "לא
  חל", לבדוק ב-DevTools, ולהוסיף מזהה או `html body` לבורר. הפרטים: הסקיל
  `home-page`.
- **משפט לא נשבר באמצע** - הכותרות מאוזנות (`text-wrap:balance`) והפסקאות
  `pretty` מ-design-system; צירוף שחייב להישאר יחד עוטפים ב-`<span class="nw">`.
  ‏`balance` לבדו **אינו מספיק לכותרת ארוכה בטלפון**: הוא מאזן אורכים ולא
  יודע מה צירוף, ולכן השאיר "של" בסוף שורה ו"העסקה" בתחילת הבאה. כותרת ראשית
  של יותר משש מילים - כל צירוף ב-`nw` משלו, והשורה נשברת רק ביניהם:
  `<h1><span class="nw">כל בעלי המקצוע</span> <span class="nw">בנדל״ן</span> …</h1>`
  (‏`professionals.html`). בודקים בצילום ב-360 וב-390, לא בעין על הקוד.
- **שם העיר בטקסט גלוי מסומן לשוק** - "בעפולה" נכתב
  `ב<span data-market-city>עפולה</span>`, ו"עפולה והעמק"
  `<span data-market-label>עפולה והעמק</span>`; הדף טוען `assets/market-text.js`.
  בלי הסימון, אותה כותרת יוצאת "בעפולה" גם ב-`/haifa` ובכל שוק שייפתח אחריו.
  הטבלה המלאה בראש `assets/market-text.js`.
