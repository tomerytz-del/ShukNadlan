# שוק נדל״ן לטלפון

שלד Android ו-iOS תחת `mobile/`. האתר עצמו לא ארוז לתוך החנות: האפליקציה
טוענת את [https://shuknadlan.co.il](https://shuknadlan.co.il) בתוך WebView,
ומסך "אין רשת" מקומי נשאר בחבילה. שינוי באתר מגיע לאפליקציה בלי גרסה חדשה.

מזהה האפליקציה: `il.co.shuknadlan.app`, היפוך של הדומיין
shuknadlan.co.il. השם shuknadlan.co אינו דומיין ואינו נפתר. האתר, קישורי
העומק, מדיניות הפרטיות וטיוטת החנות מצביעים כולם על
https://shuknadlan.co.il. השם: שוק נדל״ן. כיוון: RTL.

## הפשרה

האתר הוא דפי HTML סטטיים ש-Netlify מפרסם, וחלק גדול מהדפים (שווקים, עסקאות,
שכונות, מחירים, תגיות שיתוף) נבנה ב-Edge Functions. אריזת ה-HTML לתוך
האפליקציה הייתה משאירה אותה על גרסה ישנה בכל מיזוג, וכל שינוי באתר היה
מתנגש עם עץ של Capacitor.

לכן השלד מבודד ב-`mobile/`. מהאתר נגענו רק במה שחייב לעלות איתו:
חסימת `/mobile/` כדי שהקוד לא יוגש, סיווג התיקייה כלא-אתר, קובצי
`.well-known` לקישורים, ופסקה במדיניות הפרטיות. הגשר (`native-bridge.js`)
מוזרק ל-WebView ולא נערך לתוך `crm.js` או לדפי ה-HTML.

המחיר: בלי רשת אין קטלוג, רק מסך שמסביר את זה ומציע לנסות שוב. הנחיה 4.2
של אפל (אפליקציה שהיא אתר עטוף) מכוסה ביכולות נייטיב אמיתיות, אבל הביקורת
נשארת שיפוטית. כניסת Google וקישורים אוניברסליים לא עובדים בפרודקשן עד
שמגדירים אותם בחשבונות, כמפורט למטה.

## מה עובד בלי חשבונות מפתחים

- פתיחה של האתר החי, עם סוכן משתמש `ShukNadlanApp/1.0`.
- מסך פתיחה ואייקון מהמותג (`assets/icon-512.png`), רקע `#0e2a6b`.
- מסך אין-רשת בעברית, וחזרה אחורה ב-Android שלא נופלת ללולאה על מסך האתחול.
- שיתוף מודעה דרך גיליון השיתוף של מערכת ההפעלה (האתר כבר קורא ל-`navigator.share`).
- וואטסאפ, טלפון, מייל ומפות נפתחים באפליקציה שלהם, לא בתוך ה-WebView.
  כפתור "אימות בוואטסאפ" הוא `https://wa.me` עם `target="_blank"`, וגם
  `window.open` אחרי קריאה אסינכרונית. ב-WebView של Android ניווט כזה לא
  מגיע ל-`shouldOverrideUrlLoading` ונזרק, והדף נשאר במקום בלי לפתוח כלום.
  השלד תופס את החלון, פותח `whatsapp://send` (ביזנס אם הקישור ביקש
  `com.whatsapp.w4b`, אחרת הרגיל), ואם אין וואטסאפ - את הדפדפן או את החנות.
  ה-WebView לא מוחלף, והמסך ממשיך לבדוק שההודעה הגיעה. אותו מסלול ל-`tel:`.
  ב-iOS הסכמה `whatsapp` רשומה ב-`LSApplicationQueriesSchemes`.
- כניסה במייל וסיסמה נשארת בתוך האפליקציה. כניסת Google נפתחת ב-Chrome
  Custom Tabs / `ASWebAuthenticationSession`, כי גוגל חוסמת WebView
  (`disallowed_useragent`). האתר עצמו משתמש ב-flow מסוג implicit (בלי
  `code_challenge`), והאסימונים חוזרים ב-fragment. Android מוריד fragment
  מ-Intent, והדף שממנו יצאו לא נטען מחדש - לכן הכפתור נשאר על
  "מעבירים ל-Google…". השלד מוסיף PKCE בעצמו, מחליף את ה-`code` באסימונים,
  וטוען את הדף עם `#access_token` שהלקוח הקיים באתר כבר קורא. ביטול או כשל
  טוענים את אותו דף עם `error`, ומאפסים את הכפתור עם הסבר בעברית.
- קישורי עומק מוכנים לנתיבים `/property`, `/p/`, `/crm`, `/agent`,
  `/agency`, `/project`, `/n/`, `/deals`, `/articles`, `/prices`, `/brokers`.
- צינור התראות: רישום מכשיר, תור, ושליחה ל-FCM (Android) ול-APNs (iOS).
  בלי מפתחות אין שליחה, והאתר לא נחסם: הטריגרים בולעים כשל.
- סגירת חשבון מתווך/ת שכבר קיימת ב-CRM (תמונת הפרופיל, סגירת החשבון)
  מוחקת גם את אסימוני ההתראות של אותו משתמש. מדיניות הפרטיות:
  [https://shuknadlan.co.il/privacy#delete-account](https://shuknadlan.co.il/privacy#delete-account).
- ‏CI: `.github/workflows/native_apps.yml` בונה APK לדיבוג, AAB, ובניית
  iOS. **לא** לסמן אותו כבדיקת חובה.

## מה מחכה לחשבונות

| דבר | איפה מגדירים |
| --- | --- |
| חתימת Android | סודות ה-keystore למטה. בלי זה ה-AAB לא חתום. |
| ‏Play App Signing | טביעת SHA-256 מחליפה את `REPLACE_WITH_PLAY_APP_SIGNING_SHA256` ב-`.well-known/assetlinks.json`. |
| חשבון Firebase | קובץ `google-services.json` אמיתי במקום הקובץ הממלא בריפו. בלי קובץ בכלל ספריית ההתראות מפילה את האפליקציה בהפעלה, ולכן יושב שם ממלא. |
| ‏APNs | מפתח `.p8` בפורטל של אפל. ‏iOS כאן שולח ישירות ל-APNs, לא דרך FCM. |
| צוות אפל | ‏`TEAMID` במקום המילה `TEAMID` ב-`.well-known/apple-app-site-association`, ויכולת Associated Domains. |
| התראות בפרודקשן | אחרי המיגרציה על `main`, להריץ את workflow `שליחת התראות לאפליקציה`. בלי לוח זמנים התור מחכה. |
| כניסת Google מהאפליקציה | ב-Supabase Auth, ב-Redirect URLs, להוסיף בדיוק `il.co.shuknadlan.app://auth-callback`. בלי השורה הזו GoTrue מחזיר ל-Site URL וה-`code` נשאר בדפדפן, לא ב-WebView. |
| חנות | Google Play Console ו-Apple Developer Program. |

קישור מייל עם `#access_token` בסוף הכתובת לא ישרוד כניסה דרך App Link
ב-Android: מערכת ההפעלה מורידה את ה-fragment. כניסה במייל וסיסמה בתוך
האפליקציה לא תלויה בזה. כניסת Google כן הייתה תלויה ב-fragment, ולכן
השלד מחליף אותה ב-PKCE לפני שה-Intent נוצר. קישור אימות שנפתח בדפדפן
ממשיך לעבוד כרגיל.

מחיקת חשבון מתוך האפליקציה (Apple 5.1.1(v)): סוכן/ת מה-CRM וחברה יזמית
מ-`developer-crm`, עם אישור כפול, החזר ארנק, מחיקת הפרטים והכניסה. בעלי
מקצוע (אין להם כניסה) מבקשים במייל. ‏`docs/account-closure.md`, ‏`/delete-account`.

## הרצה מקומית

```sh
cd mobile
npm ci
python3 scripts/generate_icons.py
npx cap sync
cd android && ./gradlew assembleDebug
```

ה-APK: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

‏iOS נבנה על Mac, אחרי `npx cap sync ios` (זה גם `pod install`):

```sh
cd mobile/ios/App
xcodebuild -workspace App.xcworkspace -scheme App -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 16' \
  CODE_SIGNING_ALLOWED=NO build
```

בדיקות הגשר והחתימות של ההתראות: `cd mobile && npm test`.

אין להגדיר `server.url` ב-`capacitor.config.js`. הגדרה כזו טוענת את האתר
החי ומדלגת על `www/`, ומסך אין-הרשת נעלם.

## סודות ב-GitHub

חתימת Android, ל-`bundleRelease` חתום:

| סוד | מה זה |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | קובץ ה-keystore ב-base64 |
| `ANDROID_KEYSTORE_PASSWORD` | סיסמת הקובץ |
| `ANDROID_KEY_ALIAS` | alias של המפתח |
| `ANDROID_KEY_PASSWORD` | סיסמת המפתח |
| `GOOGLE_SERVICES_JSON` | תוכן `google-services.json` מ-Firebase, כטקסט |

אפל, לארכיון חתום (הבנייה בלי חתימה רצה גם בלעדיהם):

| סוד | מה זה |
| --- | --- |
| `APPLE_TEAM_ID` | מזהה הצוות |
| `APPLE_API_KEY_ID` | מזהה מפתח App Store Connect |
| `APPLE_API_ISSUER_ID` | Issuer של המפתח |
| `APPLE_API_KEY_P8_BASE64` | קובץ ה-`.p8` ב-base64 |

שליחת התראות (`native_push.yml`). בלי הזוג הראשון, או בלי מפתח FCM וגם
בלי מפתח APNs, הסקריפט יוצא בהצלחה:

| סוד | מה זה |
| --- | --- |
| `SUPABASE_URL` | `https://obookujgolazrwycsiyn.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | מפתח service role. לא לשים אותו באפליקציה. |
| `FCM_SERVICE_ACCOUNT_JSON` | JSON של חשבון שירות Firebase (Android) |
| `FCM_PROJECT_ID` | אופציונלי אם המזהה כבר בתוך ה-JSON |
| `APNS_KEY_P8` | תוכן מפתח ההתראות של אפל |
| `APNS_KEY_ID` | מזהה המפתח |
| `APNS_TEAM_ID` | צוות אפל |
| `APNS_BUNDLE_ID` | אופציונלי. ברירת המחדל `il.co.shuknadlan.app` |
| `APNS_PRODUCTION` | `1` לשליחה לשרת הייצור של אפל. בלי זה נשלח ל-sandbox. |

‏`GoogleService-Info.plist` לא נדרש: ב-iOS האסימון הוא APNs והשליחה
ישירה. אם בעתיד עוברים ל-FCM גם ב-iOS, מוסיפים את הקובץ לפרויקט ב-Xcode.

‏`aps-environment` ו-Associated Domains יושבים ב-`App.entitlements`. בנייה
בלי חתימה (ה-CI בלי סודות) מתעלמת מהם. בבנייה חתומה ה-App ID חייב להחזיק את
שתי היכולות (Push Notifications, Associated Domains), אחרת הפרופיל נדחה.
הערך `development` הופך ל-`production` בייצוא ל-App Store.

‏`AppDelegate.swift` מעביר את האסימון של APNs ל-Capacitor
(`didRegisterForRemoteNotificationsWithDeviceToken` ו-`didFailToRegister…`).
בלי שתי הפונקציות האלה ההרשאה להתראות מתקבלת, אבל האסימון לא מגיע לגשר
ו-`register_app_push_device` לא נקרא לעולם.

## טיוטה לחנויות

הטקסט כאן הוא מה שהגולש רואה בחנות, ולכן הוא במקף רגיל.

- **שם:** שוק נדל״ן
- **כותרת משנה (אפל):** דירות למכירה ולהשכרה
- **תיאור קצר (עד 80, כאן 69):** לוח נדל״ן בעברית: דירות למכירה ולהשכרה, חיפוש שמור והתראה על נכס חדש.
- **קטגוריה:** אפל Lifestyle. גוגל House & Home.
- **מילות מפתח:** נדלן,דירות,עפולה,תיווך,מכירה,השכרה,מפה,חיפוש,משרד
- **מדיניות פרטיות:** https://shuknadlan.co.il/privacy
- **מחיקת חשבון:** https://shuknadlan.co.il/delete-account

**תיאור מלא:**

שוק נדל״ן הוא לוח הנדל״ן בעברית. מחפשים דירה למכירה או להשכרה, שומרים חיפוש ומקבלים עדכון כשעולה נכס שמתאים, ופונים למתווך בוואטסאפ או בשיחה.

באפליקציה: דפדוף בנכסים ובמפה, שיתוף מודעה, פתיחת וואטסאפ ושיחה באפליקציות של הטלפון, והתראות על פנייה חדשה למתווכים ועל נכס חדש לחיפוש שמור.

את החשבון מוחקים מתוך האפליקציה: יועץ/ת נדל״ן מתמונת הפרופיל, חברה יזמית מדף החברה. בעלי מקצוע ובקשות אחרות: shuknadlan@gmail.com. הפירוט: https://shuknadlan.co.il/delete-account מדיניות הפרטיות: https://shuknadlan.co.il/privacy

### Data safety / תווית הפרטיות

לפי מה שהאתר והאפליקציה באמת אוספים (`privacy.html`):

| נתון | מתי | נשמר אצלנו? |
| --- | --- | --- |
| שם, טלפון, אימייל | טפסים וחשבון | כן, כמתואר במדיניות |
| אסימון התראה ומזהה מכשיר | אחרי אישור להתראות | כן, ב-`app_push_devices`, עד סגירת החשבון או כיבוי |
| מיקום | רק אחרי לחיצה על "הפעלה", או על "קרוב אלי" / "אתרו את האזור שלי". משוער, במכשיר, לבחירת האזור | לא בשרת |
| מזהי פרסום / אנליטיקה | ‏GA4 ופיקסל של Meta דרך GTM, כמו באתר. ב-iOS רק אחרי אישור מעקב, ב-Android רק אם המשתמש לא ביטל | אצל גוגל ומטא, לא כרשומת לקוח אצלנו. האפליקציה לא שולחת את מזהה הפרסום עצמו, רק `true`/`false` |
| כרטיס אשראי | תשלום באתר | לא. הפרטים לא עוברים דרך האפליקציה |
| תמונות וקבצים | העלאה ב-CRM, אם המשתמש בוחר | כמו באתר |

**מעקב: כן.** הפיקסל של Meta הוא מעקב במובן של אפל, ולכן בתווית של אפל
"Used to Track You" מסומן על Product Interaction, ו-`PrivacyInfo.xcprivacy`
מצהיר `NSPrivacyTracking = true` עם הדומיינים של מטא. ב-Play: האפליקציה
משתמשת בהרשאת `AD_ID` רק לקריאת דגל ה-opt-out, ולכן בשאלה על Advertising
ID עונים "כן", למטרה Analytics/Advertising. אין מכירת מידע. ההתראות אינן
חובה כדי לדפדף.

הטבלה הזו, `PrivacyInfo.xcprivacy` והתווית בחנויות הם אותה הצהרה. שינוי
באחד מהם - בשלושתם.

## תשלומים בתוך האפליקציה

בחנות אסור למכור מנוי, ליד או קידום דרך אתר חיצוני (Apple 3.1.1, ומדיניות
התשלומים של Play). לכן **רק בתוך האפליקציה** (סוכן המשתמש `ShukNadlanApp`,
או הגשר שמוזרק ל-WebView) מוסתרים:

- `/pricing` ו-`/checkout`, כולל הסיומת `.html`
- קישורים לעמודי הסליקה של מורנינג (`greeninvoice.co.il`, `morning.co`, `morning.dev`)
- טעינת ארנק, שדרוג מסלול, רכישת ליד וקידום בתשלום

במקומם מופיע המשפט **ניהול המנוי מתבצע באתר**, בלי קישור ובלי כפתור קנייה.
הקפצה חינמית, פתיחת ליד בלי חיוב, ומסלול שכבר פעיל נשארים. בדפדפן אין את
הגשר, ודפי התשלום נשארים כמו שהיו.

ניווט לכתובת רכישה נעצר גם בשכבה הנייטיב, כדי שחלון תשלום לא ייפתח בכרום
אם האתר ינווט אליו ישירות.

### קורס ההכנה למבחן המתווכים

הקורס הוא תוכן דיגיטלי, ולכן באפליקציה אסור להציג לו מחיר, תשלום או
כפתור רכישה, ואסור להפנות לקנות אותו באתר (Apple 3.1.1, מדיניות התשלומים
של Play). הזיהוי הוא סוכן המשתמש `ShukNadlanApp` (או הגשר). בדפדפן אין
את הסימן, ו-`/course` נשאר דף המכירה כמו שהוא, כולל ₪450.

באפליקציה `assets/native-app.js` (נטען מ-`pwa-install.js` רק שם):

- מסתיר בדף הקורס את תיבת המחיר, את ההצעה, את הרצועה הדביקה, את שאלות
  התשלום על רכישת הקורס (מחלקה `lp-pay`, גם ב-CSS), ואת הקישורים ל-`/pricing`
  ול-`/checkout`. אין סריקה של כל סימן ₪: שאלת בחינה, "תקציב (₪)" בטופס
  וקישור כמו "עד 1.5 מיליון ₪" נשארים. תגית "חינם" על שיעור פתוח ברשימת
  הפרקים מוסתרת; שאלת בחינה שמזכירה את המילה נשארת. ב-`/learn` מוסתרים
  רק כפתורי הרכישה.
- ב-`/learn` אין מסך תשלום ואין כפתור "לפתיחת הקורס". מי שכבר רשום/ה
  רואה את המסלול. מי שלא, רואה את השיעורים הפתוחים ואת מסך הכניסה בלי מחיר.
- אין משפט שמפנה לקנות באתר.

קישור `target="_blank"` לאותו אתר (`/course`, `/learn`, `/terms`, וסמל
הבית מה-CRM) נשאר ב-WebView. `allowNavigation` כבר כולל את
`shuknadlan.co.il`. וואטסאפ, טלפון ומפות יוצאים החוצה כמו קודם.

## הסרגל התחתון באפליקציה

אין לשלד סרגל משלו: האתר נטען ב-WebView, ול-CRM יש סרגל משלו (בית, לידים,
יצירה, חיפוש, התראות). כדי שהקורס לא יישאר קישור ב"עוד" של תפריט האתר,
`native-app.js` מוסיף סרגל רק באפליקציה, ורק בדפים שאין בהם סרגל אחר:

| לשונית | לאן | מה זה |
| --- | --- | --- |
| בית | `/` | נכסים, חיפוש ומפה. מסומנת גם בדף נכס |
| לידים | `/crm?goto=accLeads` | לידים. לקוחות נפתחים מאותו CRM |
| משימות | `/crm?goto=accAgenda` | היומן |
| משכנתא | `/#calc` | מחשבון המשכנתא בדף הבית |
| קורס | `/course` | קורס ההכנה. השם המלא ב-`aria-label` |

הדשבורד של הסוכן/ת הוא ה-CRM עצמו, עם הסרגל שלו. שם לא שמים סרגל שני.
במקום זה מופיע בכותרת קישור **קורס**. נגן הלמידה (`/learn`) וההחתמה
נשארים בלי הסרגל, כדי שלא יכסה כפתור. בדפדפן אין סרגל ואין קישור כותרת.

## התחברות עם Apple

הכפתור "התחברות עם Apple" יושב ב-`assets/apple-signin.js` ונטען בדפי
הכניסה (`crm`, `developer-crm`, `developer-signup`, `csm`, `professional-crm`), ובדף
פתיחת המשרד (`agency-signup`) כקישור "הצטרפות מהירה עם Apple" שמוביל ל-`/crm?new_agency=1`,
בדיוק כמו הקישור של Google. הרשמה והתחברות הן אותו כפתור: חשבון Apple חדש
נוחת ב-CRM על "פתיחת משרד", כמו חשבון Google חדש (`docs/google-login.md`). הוא **דלוק מ-22.12.2026**:

```js
window.SHUK_APPLE_SIGNIN = true;
```

‏`false` מסתיר שוב את הכפתור ואת הקישור, בלי שום שינוי אחר - הדרך המהירה
אם הכניסה עם Apple נשברת (למשל סוד שפג, למטה). באפליקציה אותו
כפתור עובר במסלול PKCE שכבר קיים ל-Google: `ASWebAuthenticationSession`
ב-iOS ו-Chrome Custom Tabs ב-Android, והחזרה ל-`il.co.shuknadlan.app://auth-callback`.

המפתחות `APPLE_API_KEY_*` בטבלה למעלה הם מפתח API של App Store Connect
לבניית החנות. **הם לא** מפתח Sign in with Apple. צריך מפתח נפרד.

### מה בעל החשבון מגדיר, אחרי שיש Apple Developer Program

1. **App ID** `il.co.shuknadlan.app` עם היכולת Sign in with Apple.
2. **Services ID** (מזהה נפרד, למשל `il.co.shuknadlan.signin`). בתוכו:
   - Primary App ID: `il.co.shuknadlan.app`
   - Domain: `obookujgolazrwycsiyn.supabase.co`
   - Return URL, במדויק: `https://obookujgolazrwycsiyn.supabase.co/auth/v1/callback`
3. **Key** מסוג Sign in with Apple. מורידים את קובץ ה-`.p8` פעם אחת (אפל
   לא נותנת להוריד שוב), ורושמים את **Key ID**.
4. **Team ID** ממסך Membership.
5. ב-Supabase: Authentication, Providers, Apple. מפעילים וממלאים:
   - Client IDs: ה-Services ID מהסעיף 2 (אם מוסיפים אחר כך כניסה נייטיב
     ישירה, גם את `il.co.shuknadlan.app`)
   - Secret Key: ה-JWT ש-Supabase בונה מ-Team ID, Key ID, Services ID
     וקובץ ה-`.p8`. תוקף הסוד הזה הוא שישה חודשים, ואז מפיקים חדש.
6. ב-Supabase, Redirect URLs, לוודא שקיימות:
   - `il.co.shuknadlan.app://auth-callback` (כבר נדרש ל-Google)
   - `https://shuknadlan.co.il/crm`
   - `https://shuknadlan.co.il/developer-crm`
   - `https://shuknadlan.co.il/csm`
   - `https://shuknadlan.co.il/professional-crm`
7. רק אחרי כניסה מוצלחת בדפדפן: `window.SHUK_APPLE_SIGNIN = true`
   ב-`assets/apple-signin.js` (נעשה ב-22.12.2026).

בדיקה מהירה שהספק דולק (קריאה בלבד, המפתח הציבורי): ‏`GET /auth/v1/settings`
של הפרויקט מחזיר `"apple": true`.

### מה הוגדר בפועל (22.12.2026)

| | |
| --- | --- |
| חשבון | Apple Developer Program, **אישי** (עוסק מורשה, לא חברה), Team ID `BTCDBXVD56` |
| App ID | `il.co.shuknadlan.app` (Sign in with Apple, Push Notifications, Associated Domains) |
| Services ID | `il.co.shuknadlan.signin`, שמוצג בחלון של אפל כ-"Shuk Nadlan Web" |
| מפתח | "ShukNadlan Sign in", Key ID `CG88H4U6F9`. קובץ ה-`.p8` אצל תומר, לא בריפו |
| Supabase | Client IDs `il.co.shuknadlan.signin,il.co.shuknadlan.app`, ו-"Allow users without an email" כבוי |

**הסוד ב-Supabase פג ב-22.6.2027 בערך** (שישה חודשים מההפקה). כשהוא פג, Apple
מחזירה `invalid_client` והכניסה נשברת בלי שום סימן באתר. מחדשים לפני כן: הכלי
בעמוד [Login with Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple)
של Supabase (רץ בדפדפן, הקובץ לא יוצא ממנו) עם Team ID, ‏Services ID, ‏Key ID
וה-`.p8`, ומדביקים ב-Authentication ← Providers ← Apple ← Secret Key.

**`invalid_client` מיד אחרי ההגדרה** (לפני מסך הכניסה של אפל) פירושו שה-Services
ID עוד לא שמור כמאופשר: ב-Configure צריך Next, ‏Done, ואז Continue ו-**Save**
בעמוד עצמו. אחרי השמירה זה עבר תוך דקות.

**בדיקה בלי הכפתור:** ‏`/auth/v1/authorize?provider=apple&redirect_to=https://shuknadlan.co.il/crm`
של הפרויקט מתחיל את הזרימה ישירות. כך נבדקה הכניסה לפני שהדגל הודלק.

**"הסתר את האימייל שלי".** ‏Apple מאפשרת לתת כתובת ממסר
(`...@privaterelay.appleid.com`). כניסה כזו עובדת ופותחת משרד, אבל **אינה
מתאימה להזמנה לצוות**: השיוך לכרטיס ב-`join-agency` נעשה לפי האימייל שמנהל/ת
המשרד רשם/ה, וכתובת הממסר אינה אותה כתובת. סוכן/ת מוזמן/ת נכנס/ת עם Google
או עם אימייל וסיסמה, או עם Apple ובשיתוף האימייל האמיתי.

מה המסך אומר על זה (‏`assets/crm.js`, מ-23.12.2026):
- **באנר ההזמנה** (‏`#inviteBanner`) מונה את Apple לצד וואטסאפ ו-Google, ומוסיף
  `APPLE_INVITE_TIP`: לבחור "שיתוף הדוא״ל שלי" ולהיכנס עם חשבון Apple שרשום
  באימייל שבהזמנה. גם הנוסח של "פתיחת משרד" אומר "Google או Apple". הכל לפי
  `appleSigninOn()` (הדגל `SHUK_APPLE_SIGNIN`): כבוי, ואין אזכור של Apple.
- **מסך "מי את/ה?"** (‏`showIdentifyScreen`): מי שנכנס/ה עם כתובת ממסר
  (‏`isAppleRelayEmail`) מקבל/ת הסבר שלכן לא נמצא חשבון או הזמנה, ואיך לחזור:
  לצאת ולהיכנס בדרך הקודמת, או להפסיק בהגדרות Apple ID את הכניסה עם Apple לאתר
  ולבחור שוב עם שיתוף האימייל. ההסבר אינו תלוי בדגל: מי שכבר נכנס/ה כך צריך/ה
  אותו גם אם הכפתור כובה.

הודעת החזרה עם שגיאה ב-CRM אומרת "Apple" ולא "Google" לפי
`sessionStorage.shuk_oauth_provider`, ש-`apple-signin.js` רושם לפני היציאה.

## מעקב ומדידה (הפיקסל רק אחרי הסכמה)

באפליקציה הפיקסל של Meta נטען **רק אחרי הסכמה** (Apple 5.1.2 ו-ATT). זה
נעשה בגשר ולא ב-GTM: קטע הפיקסל ב-GTM מתחיל ב-`if(f.fbq)return;`, והגשר,
שרץ בתחילת המסמך, מגדיר `fbq` מדומה באותו מבנה של Meta (תור). הקריאות
`init` ו-`PageView` נאספות בתור ו-`fbevents.js` לא נטען.

| תשובה | מה קורה |
| --- | --- |
| עוד אין | התור נאסף, שום בקשה לא יוצאת למטא |
| מותר | `fbevents.js` נטען פעם אחת ומעבד את התור. ההחלטה נשמרת (`localStorage`, `shuk_app_tracking = 1`), ובדף הבא הפיקסל נטען כרגיל מ-GTM |
| אסור | התור נזרק, והחסימה נשארת גם בדפים הבאים (`shuk_app_tracking = 0`) |

בדפדפן אין גשר, והאתר לא משתנה. GA4 אינו חסום (אינו "מעקב" בין אפליקציות).
**מי שמשנה את קטע הפיקסל ב-GTM חייב לשמור את `if(f.fbq)return;`** -
`mobile/test/pixel-gate.test.mjs` מריץ את הקטע מ-`gtm/container.json`
מול הגשר ונכשל אם השורה נעלמה.

ב-iOS מוצגת בקשת App Tracking Transparency
(`NSUserTrackingUsageDescription` בעברית). ב-Android הקריאה היא רק לדגל
ה-opt-out של מזהה הפרסום (`isLimitAdTrackingEnabled`), לא למזהה עצמו.
אם הקריאה נכשלת, ב-Android מניחים שהמעקב מותר.

### החוזה כלפי הדף

האובייקט קיים רק בתוך האפליקציה, מרגע שהגשר רץ (תחילת המסמך):

```js
window.ShukNadlanApp.trackingAllowed
```

| ערך | מתי |
| --- | --- |
| `undefined` | עוד אין תשובה (לפני שהמשתמש ענה ב-iOS, או לפני שהבדיקה ב-Android חזרה) |
| `true` | iOS: Authorized. Android: המשתמש לא ביטל מעקב פרסומי |
| `false` | iOS: Denied או Restricted. Android: המשתמש ביטל מעקב פרסומי |

כשהערך הופך ל-`true` או ל-`false` (לא כשהוא עדיין `undefined`) קורים שני
דברים, פעם אחת לכל טעינת מסמך:

```js
window.dispatchEvent(new CustomEvent('shuknadlan:tracking', {
  detail: { trackingAllowed: true } // או false
}));

window.dataLayer = window.dataLayer || [];
window.dataLayer.push({
  event: 'app_tracking_status',
  tracking_allowed: true // או false, בוליאני
});
```

`dataLayer` נשמר גם אם GTM עוד לא נטען. האירוע יכול להגיע **אחרי**
ש-GTM כבר רץ, ולכן הטריגר ב-GTM צריך להאזין ל-`app_tracking_status` ולא
להניח שהערך קיים ב-`gtm.js`. בדפדפן אין `window.ShukNadlanApp`, ואין
דחיפה של האירוע.

אפשר גם לקרוא ידנית, אחרי שהגשר עלה:

```js
window.ShukNadlanApp.setTrackingAllowed(true);
```

השכבה הנייטיב קוראת לזה בעצמה. אין לקרוא לזה מדף כדי לזייף אישור.

## תיקוני חנות נוספים

- ‏Android: ‏`compileSdk` ו-`targetSdk` 36 (‏Android 16), חובה לאפליקציה חדשה
  ב-Play מ-31.8.2026. ‏AGP 8.10.1, ‏Gradle 8.11.1. מ-36 אי אפשר לצאת
  מ-edge-to-edge, ולכן `adjustMarginsForEdgeToEdge: 'auto'` ב-`capacitor.config.js`
  מרחיק את ה-WebView מפסי המערכת, ושטח הפסים בכחול של המותג (`styles.xml`).
  **בדיקה במכשיר Android 15/16:** הכותרת של האתר לא מתחת לשעון, והסרגל התחתון
  של ה-CRM לא מתחת לפס הניווט.
- ‏Android: `allowBackup="false"` ו-`data_extraction_rules.xml` - העוגיות
  וה-session לא מגובים לענן ולא עוברים למכשיר חדש.
- ‏iOS: `UIRequiredDeviceCapabilities` הוא `arm64` (‏`armv7` הוא 32 ביט, ואפל
  דוחה בנייה שמצהירה עליו).

- רצועת "הוספה למסך הבית" לא עולה בתוך האפליקציה (`assets/pwa-install.js`).
- ב-iOS יש הסברי שימוש בעברית למיקרופון ולזיהוי דיבור (חיפוש קולי),
  למצלמה ולבחירת תמונות (העלאה), ולבקשת המעקב.
- ב-Android מבוקש רק מיקום משוער (`ACCESS_COARSE_LOCATION`). מיקום מדויק הוסר.
  ב-iOS הבקשה היא בזמן השימוש, וברירת הדיוק היא משוערת
  (`NSLocationDefaultAccuracyReduced`).

## בחירת אזור לפי מיקום

בפתיחה הראשונה של האפליקציה עולה מסך מלא: "באיזה אזור אתם מחפשים?",
כפתור "הפעלה", ומתחתיו תמיד "אולי אחר כך". ההסבר "איך אתם משתמשים במיקום
שלי?" נפתח בלחיצה ומקשר למדיניות הפרטיות. המסך הוא שכבה של הגשר
(`native-bridge.js`), ולכן הוא מופיע רק ב-WebView. בדפדפן אין גשר ואין מסך.

ההסבר במסך אומר שהמיקום המשוער משמש להצגת השוק המקומי ונכסים קרובים,
בלי דוגמה של יישוב. ההרשאה של מערכת ההפעלה נבקשת רק אחרי "הפעלה". דילוג,
סירוב, או נקודה שמחוץ לכל שוק חי משאירים את עפולה והעמק, והמסך לא עולה
שוב מעצמו. בחירה נזכרת במכשיר (`localStorage`, המפתח `shuk_loc_onboard`).

אחרי אישור, אותה `ShukMarkets.locate` של האתר רצה עם שווקים חיים בלבד
(`onlyLive`). שוק חי נשמר כמו בחירה מהאתר: `CityContext.choose(m, 'gps')`,
עוגיית `shuk_market`, ואם הדף הנוכחי הוא דף שוק אחר - מעבר לכתובת שלו.
מחוץ לשוק חי לא נכתבת עוגייה של שוק "בקרוב", ופס "נפתחים בקרוב" לא עולה
בגלל המסך הזה. "אתרו את האזור שלי" בבורר האזור פותח את אותו מסך שוב.

כותרת המסך לבנה על הכחול (`#fff` על `#0e2a6b`), גם כשכלל `h1` של האתר
צובע כותרות בכחול כהה, וגם כש-WebView של אנדרואיד מנסה מצב כהה מאולץ
(`FORCE_DARK_OFF`, וב-API 33 גם `setAlgorithmicDarkeningAllowed(false)`).

## מסך כשהאתר לא נטען

מסך לבן עם `Error - Request ID: 01…` הוא תשובת טקסט של Netlify כשהמסמך
הראשי נכשל (מזהה ULID). זה לא עמוד של האתר ולא תשובת Supabase.

בשלד, כשל של המסמך הראשי בלבד (רשת, או HTTP מ-400 ומעלה) טוען את
`offline.html`. אין רשת: "אין חיבור לאינטרנט כרגע…", וכשהרשת חוזרת הניסיון
הבא רץ לבד. שגיאת HTTP: "האתר לא נטען כרגע. אפשר לנסות שוב." בלי ניסיון
אוטומטי, כדי שתקלה שנשארת לא תיכנס ללולאה. כתובת "נסו שוב" מתקבלת רק אם
היא `https` על `shuknadlan.co.il`. מתחת לכפתור יש "פנייה לתמיכה", שפותח
וואטסאפ. מתווך/ת שמחובר/ת (סשן באתר, וגם `crmAgencyId` של אותו חשבון,
שה-CRM כותב אחרי שנטענה שורת `agency_members`) מגיע/ה לעוזרת של
הסוכנים. כל השאר, כולל מי שהתפקיד לא ידוע, מגיעים לעוזרת הציבורית.
המספרים לא כתובים כאן: הציבורי הוא `NUMBER` ב-`assets/bot-link.js`,
ושל הסוכנים הוא `ASSISTANT_WA_NUMBER` ב-`assets/crm.js`. העותק במסך
המקומי (`mobile/www/support-link.js`) נבדק מולם, כי בלי רשת אי אפשר
לטעון את קובצי האתר. הדגל נשמר במכשיר כל עוד האתר טעון
(`setSupportAudience`), והמסך קורא אותו מהפרמטר `aud=broker`. בלי
הפרמטר הקישור הוא של העוזרת הציבורית. משאבים משניים (תמונה, סקריפט)
לא נתפסים.

## מסלולים בתוך האפליקציה

לחיצה על תגית המסלול, על המתנה או על השוואת המסלולים פותחת גיליון
(`showPlanSheet`) מתוך `Tiers.list()` וטקסט ההטבה שכבר על המסך, אותו
קטלוג של דף המסלולים. בנייד זה קרוסלה: כרטיס לכל מסלול, נקודות, והכרטיס
הבא מציץ. המסלול של ההטבה מסומן "מומלץ" עם מסגרת זהב. בראש הכרטיס השם
ושורת "למי זה" (`tagline`). אחר כך "מה כלול", ובמסלול הבא "מה נוסף לעומת"
המסלול שלפניו, עד שש שורות ו"הצג הכול". ההטבה היא פס זהב על כחול. המסלול
הנוכחי מסומן "המסלול שלך". שורות עם מחיר, כפתורי רכישה, מכסה וקישור לדף
המחירים לא נכנסים. הכפתור היחיד מחוץ לכרטיס הוא "סגירה". באתר בדפדפן אין
גיליון כזה.

תגית Elite נשארת בשורה אחת (`★ Elite`). המשפט "ניהול המנוי מתבצע באתר"
לא יושב בכותרת; עותק אחד שלו, בצבע מעומעם, נמצא בראש אזור המנוי.

## האתר לא נשבר

`mobile/` חסום ב-`_redirects` (`404!`) ומסווג כלא-אתר ב-
`scripts/netlify_ignore.sh`, כך שקומיט שנוגע רק באפליקציה לא מדליק
דיפלוי. `.well-known` הוא אתר, כי בלי הקבצים שם הקישורים האוניברסליים
לא מאומתים. מיזוג שכולל גם את `privacy.html` או את `_redirects` כן
מפרסם את האתר - פעם אחת.
