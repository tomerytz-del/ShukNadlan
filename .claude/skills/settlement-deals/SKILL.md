---
name: settlement-deals
description: עסקאות לפי יישוב בריפו של שוק נדל״ן - deal_settlements, סוכן הדפדפן ש"מעדכן עסקאות" מ-GovMap, מחזור העדכון (deal_sync_plan), upsert_deals ל-market_deals_official, deal_sync_runs, ודפי /deals/{slug} (deals-page.ts). Use when running or changing "עדכן עסקאות", when a sync adds duplicates or nothing, when ops shows deal_sync_stopped or deal_sync_overdue, when a /deals page shows no numbers or a house number, or when asked to build a deals scraper (don't).
---

# עסקאות לפי יישוב

התיעוד המלא: `docs/settlement-deals.md`. ההקשר של המאגר: `docs/market-deals-official.md`.

## ארבעה כללים שאסור לשבור

### 1. אין scraper ואין API של GovMap

‏GovMap דורש reCAPTCHA ו-nadlan.gov.il חוסם שליפה תוכניתית. את המשיכה
עושה סוכן דפדפן אצל מנהל/ת הפלטפורמה. בקשה "לבנות scraper" או "לקרוא
ל-API של GovMap" עונים בהפניה לזה, לא בקוד.

### 2. טבלה אחת: `market_deals_official`

לא טבלת עסקאות נוספת. ממנה קוראים דוח ה-CMA (‏`agent_cma_report`),
‏`/prices` (‏`city_price_table`) ו-`/deals`. טבלה שנייה מפצלת את המאגר,
והעסקאות שהסוכן מושך לא מגיעות לדוח שנמכר.

**ומי שקורא ממנה מסנן לפי `public.property_text_key(city)` - והאינדקס הוא על
הביטוי הזה בדיוק** (‏`20271104170000`, עיר + תאריך ועיר + רחוב). פונקציה חדשה
שמסננת ב-`city = ...` גולמי, או בנרמול אחר (`lower()`, ‏`city_name_key`), לא
תופסת אותו וסורקת ~80K שורות: כך `agent_market_deals_lookup` לקחה 5.3 שניות
בחציון עד 4.11.2026. לבדוק ב-`explain analyze` שיש Index Scan על
`market_deals_official_city_*_key_*`.

### 3. כפילויות: התאמה לפי ספירה, לא לפי `external_key`

**תת-החלקה ב-GovMap אינה יציבה, והתאריך זז לפעמים ביום.** לכן `upsert_deals`
(‏`20270401090000`) אינה סומכת על המפתח בלבד: כל שורה קיימת סופגת שורה נכנסת
**אחת** בהרצה - מפתח מדויק, או אותו גוש-חלקה-מחיר-שטח ±יום. **לא** "אותו
גוש-חלקה-מחיר-שטח = אותה עסקה": במאגר 2,526 זוגות כאלה שהם דירות זהות
אמיתיות בפרויקטים. מה שנספג - ב-`deal_sync_runs.claims`, כדי שיחזיק בין מנות.

ה-`external_key` עדיין זהה בשלושת המקומות, ושינוי בפורמט שלו משנה את שלושתם:

```
govmap:<גוש>-<חלקה>-<תת>:<YYYY-MM-DD>:<מחיר>:<מ"ר>
```

| איפה | מי |
| --- | --- |
| `dealsExternalKey` ב-`assets/crm.js` | ההדבקה הידנית (גיבוי) |
| `upsert_deals()` (‏`20270401090000`) | סוכן הדפדפן |
| `deals_engine/` | הסקרייפר המנותק |

‏`trim_scale` על מחיר ומ"ר: ‏`134.0` מ-JSON חייב לתת `134`. בדיקה לכל שינוי:
הרצה חוזרת על אותם נתונים (גם עם תת-חלקה אחרת) מחזירה `added: 0`.

### 4. הדף הציבורי בלי מספר בית, גוש וחלקה

‏`market_deals_official` סגורה ל-anon. הדף מקבל נתונים רק מ-
`deal_settlement_page()` (‏SECURITY DEFINER), שמחזירה רחוב ושכונה. שדה
חדש בדף נוסף **בפונקציה**, ולעולם לא כ-policy על הטבלה.

## ההרשאות

‏`upsert_deals`, ‏`deal_sync_plan`, ‏`deal_sync_fail` ו-`deal_sync_run_finish`
נשענות על `deal_sync_caller_ok()`: מנהל/ת מחובר/ת, service_role, **או חיבור
ישיר למסד** - הסוכן כותב דרך Supabase MCP ולא מתוך ה-CRM, ובלי זה הוא עבר
ל-INSERT ישיר ועקף את הרשימה, המחזור והסיכום. **לא** להעביר את הסוכן ל-service_role:
המפתח היה יושב בדפדפן ועוקף כל RLS באתר. ‏`deal_settlement_page` ו-
`deal_settlements_public` פתוחות ל-anon ורשומות ב-`PUBLIC_RPC` ב-
`ops_agent/config.py`.

## המחזור (מיגרציה `20270330090000`)

- **כל עיר פעילה בשוק ברשימה, אוטומטית** - ‏`deal_settlements_sync_cities()`
  מטריגר על `cities`. לא מוסיפים יישוב בשוק ביד; יישוב מחוץ לשוק - כן, במסך.
- **‏`deal_sync_plan(p_limit = 25)` מחזירה רק מי שהגיע תורו** (‏`last_synced_at`
  ישן מ-`sync_every_days`, ברירת מחדל 30), ו-`due_total`. הסדר: לא נוסה מעולם,
  ואז `last_attempt_at` הכי ישן, ובתוך זה אוכלוסייה. כישלון מוריד לסוף התור.
- **יישוב בלי עסקאות ב-GovMap נרשם ב-`upsert_deals(name, [])`.** בלי זה הוא
  נשאר "ממתין" לנצח וחוזר בראש כל מנה.
- **האכיפה היא ממצא, לא workflow** - הסוכן בדפדפן ואין לו תזמון בשרת.
  ‏`_deal_sync_cycle` (‏`ops_agent/probes/behavior.py`, ‏`scripts/ops_deal_sync_test.py`):
  ‏`deal_sync_stopped` כשאף יישוב לא עודכן 14 יום, `deal_sync_overdue` כשיישובים
  חורגים ב-14 יום **מהמחזור ש-`deal_sync_plan` מתכנן** (120 יום ליישוב בלי עסקאות
  במאגר: `DEAL_SYNC_EMPTY_DAYS` ב-probe חייב להיות זהה למספר שבפונקציה, ומי שמשנה
  אחד משנה את השני). יישוב שלא נמשך מעולם ונכשל **אינו פיגור**, והוא מתפצל לפי
  השגיאה: `deal_sync_name_mismatch` (נמוך - השם שגוי, לתקן), `deal_sync_other_city`
  ו-`deal_sync_no_data` (מידע). המיון ב-`_deal_fail_kind`, לפי הקידומת שהסקיל של
  הסוכן מבקש (`שם:` / `עיר אחרת:` / `אין נתונים:`) ולפי מילים בנוסח הישן. שינוי
  בקידומות - בשני המקומות ובבדיקה.
- **‏`fail_streak`** (‏`20271102120000`, הוחל קודם מחוץ לצינור): כישלונות רצופים,
  ומ-2 ומעלה `deal_sync_plan` משהה 14 ימים ואז כפול עד 90. שינוי ב-`deal_sync_plan`
  נכתב מהגרסה הזו, אחרת ההשהיה נמחקת. שני הקודים תחת `deal_sync_` ב-`PROBE_CODES` (‏`store.py`).
- **דף דל לא לגוגל:** ‏`deal_settlements_public()` רק עם עסקאות (אינדקס ו-sitemap),
  ופחות מ-5 עסקאות - `noindex` מ-`deals-page.ts`.

### ומה שמוצג למנהל/ת כסדר עדיפות - פונקציה אחרת

‏`deals_import_priorities()` (‏`20270327090000`, הרשימה "ערים לייבוא לפי עדיפות"
ב"ייבוא עסקאות רשמיות") היא **תצוגה להחלטה**, לא התור. הציון שלה מגיע
מתושבים, רשם, נכסים וחיפושים ריקים, והסוכן **אינו קורא אותו** - הוא עובד לפי
`deal_sync_plan`. מי שרוצה שהסוכן ימשוך לפי אותו סדר משנה את ה-`order by`
ב-`deal_sync_plan`, ולא מוסיף לסוכן קריאה שנייה. הלחיצה על עיר ברשימה ממלאת
את שדה ההדבקה הידנית - כלומר את מסלול הגיבוי.

## הסיכום (מיגרציה `20270331090000`)

- **נבנה ממה שהסוכן כבר עושה:** `upsert_deals` ו-`deal_sync_fail` קוראות ל-
  `deal_sync_log`, שרושמת את היישוב ב-`deal_sync_runs.items` (אובייקט לפי שם -
  יישוב בכמה מנות הוא שורה אחת). פונקציה חדשה שכותבת עסקאות **חייבת** לקרוא לה,
  אחרת היישוב חסר בסיכום בלי שום שגיאה.
- **נסגר פעם אחת:** ‏`deal_sync_run_finish()` מהסוכן, או `deal_sync_close_stale()`
  מ-pg_cron אחרי שעתיים בלי פעילות (‏`auto`). קריאה שנייה מחזירה את הסיכום
  הקיים ואינה שולחת שוב.
- **התראה `deal_sync_summary`** לכל מנהל/ת פלטפורמה פעיל/ה. סוג חדש עבר בארבעת
  המקומות (הסקיל `agent-notifications`): האילוץ, `NOTIF_TYPES`, ‏`ACC_BY_TYPE`, ובלי
  פריט - אין `itemPath`. הגוף בשורה אחת ועד 800 תווים - פרמטר של תבנית וואטסאפ.
- **שינוי באילוץ `notifications_type_check`** - מהגרסה בפרודקשן, לא מהקובץ: מיגרציה
  שמחליפה אותו מרשימה ישנה מוחקת סוג של מישהו אחר.

**ההדבקה הידנית היא גיבוי בלבד** (מקופלת ב"מצב העסקאות"). הודעה, ממצא או טקסט
חדש שאומר "להדביק שוב" - מפנה ל"עדכן עסקאות".

## שורות מופרדות ושווקים (‏`20270403090000`)

- ‏`upsert_deals_text(name, lines)` - ‏`gush|helka|...` שורה לעסקה, ומעבירה ל-
  `upsert_deals`. **לא** להוסיף גרסה `upsert_deals(text, text)`: היא הופכת כל
  קריאה עם מחרוזת ליטרלית (‏`'[]'`) לדו-משמעית.
- ‏`deal_sync_plan(p_limit, p_markets text[])` - סינון לפי `cities.market_slug`.
  שינוי חתימה נוסף: `drop` לגרסה הקודמת קודם, מאותה סיבה.
- ‏`#rows=N` בראש המנה (‏`20270410090000`) - הסוכן שולח 150 שורות מטאב
  ‏`blob`, והשרת דוחה מנה שמספר השורות בה שונה (‏`truncated`, בלי כתיבה).
  לא להסיר את הבדיקה ולא להפוך אותה ל"כתוב את מה שהגיע": מנה חתוכה היא
  עסקאות שנעלמות בלי סימן.

## ייבוא מקובץ - הדרך הראשית (‏`20280710090000`)

הסוכן מוריד קובץ מהעמוד של Govmap, ומנהל/ת מעלה אותו ב-CRM (‏`assets/crm-deals-file.js`):
‏`deal_import_existing` להשוואה, ‏`deal_price_fix` למחיר מעוגל/חצי/חלק, ‏`upsert_deals` לכתיבה.

- **שולחים ל-`upsert_deals` גם שורות קיימות.** סינון שלהן בדפדפן מעלים דירה זהה שנוספה בפרויקט.
- **‏`priceKind` ב-JS ו-`deal_price_fix` במסד - אותם תנאים.** בדיקה: ‏`node --test scripts/deals_file_test.mjs`.
- אזור העדיפות (‏`afula-emek`, ‏`nof-hagalil-migdal`, ‏`tiberias`, ‏`beit-shean`) הוא השורה הראשונה ב-`order by`
  של `deal_sync_plan`. מי שמחליף את הפונקציה שומר אותה, יחד עם `fail_streak` ו-120 הימים.

## ההוראות של הסוכן הן סקיל - ועותק שלו בריפו

הסקיל `govmap-deals-sync` בחשבון של מנהל/ת הפלטפורמה הוא מה שהסוכן מריץ.
העותק המעודכן: **`docs/agent-skills/govmap-deals-sync/`** (‏`SKILL.md` ו-`helpers.js`). שינוי בחתימה
או בהתנהגות של אחת הפונקציות שלמעלה - מעדכנים את הקובץ באותו PR, ואומרים
למנהל/ת להעלות אותו מחדש. סקיל ישן שכותב ב-INSERT ישיר הוא בדיוק הכשל של
9.10.2026.

## "עדכן עסקאות" - מה הסוכן עושה

ההוראות המלאות, מוכנות להדבקה אצל הסוכן: `docs/settlement-deals.md`, "הסוכן".
המשפט "עדכן עסקאות" לבדו אינו אומר לו דבר. בקצרה:

1. לשונית `https://shuknadlan.co.il/crm`, מחובר/ת כמנהל/ת. ‏`sb` גלובלי.
2. ‏`await sb.rpc('deal_sync_plan', { p_limit: 25 })` → ‏`[{name, sync_from, last_synced_at, due_total}]`.
3. לכל יישוב: GovMap → חיפוש היישוב → "עסקאות נדל״ן", מהחדשה עד `sync_from`.
4. ‏`await sb.rpc('upsert_deals', { p_settlement: name, p_rows })`, עד 500 שורות במנה.
   שדות: `address, neighborhood, gush, helka, tat_helka` (או `gush_helka`),
   `deal_date, property_type, rooms, floor, area_sqm, price` - כמו שהם
   בטבלה של GovMap. הנרמול במסד.
5. אין עסקאות: `p_rows: []`. כשל: `await sb.rpc('deal_sync_fail', { p_settlement: name, p_error })`, וממשיכים.
6. ‏`due_total` גדול ממה שעבר - מנה נוספת.
7. בסוף: `await sb.rpc('deal_sync_run_finish')` - מחזיר את `summary` ושולח אותו.

הרצה שנייה על אותו טווח חייבת להחזיר `added: 0`. אם לא - כלל 3.

**התקרה:** ‏GovMap מחזיר 1,500 עסקאות אחרונות ליישוב.

## יישוב חדש

עיר בשוק - נכנסת לבד. יישוב מחוץ לשווקים - במסך "יישובים לעסקאות" ב-CRM. ‏`name` הוא **השם ב-GovMap**, והוא נכתב ל-
`market_deals_official.city`. ‏`slug` נגזר בתעתיק (‏`dealSlugify` ב-JS ו-
`deal_slugify` במסד - **זהים**, ומי שמשנה אחד משנה את שניהם), אבל עדיף
ה-slug מ-`cities` כשיש. ‏`/prices` מצטרף ל-`cities` לפי שם מדויק, ולכן
"נהרייה" מול "נהריה" מופיעה ב-`/deals` ולא ב-`/prices`.

## הדפים

| חלק | קובץ |
| --- | --- |
| דף אחד לאינדקס ולכל היישובים | `deals.html` (+ `/deals/* /deals 200` ב-`_redirects`) |
| הבנייה - אותו קוד בשרת ובדפדפן | `assets/deals-render.js` |
| השרת | `netlify/edge-functions/deals-page.ts` |
| מילוי בדפדפן ומיון | `assets/deals.js` |
| הבדיקה | `scripts/deals_page_test.ts` (ב-`canonical.yml`) |

שתי מלכודות:

- **‏canonical של יישוב נקבע מהכתובת, לפני המסד.** ב-`deals.html` יש
  canonical סטטי `/deals`; אם ההחלפה תעבור לתלות בתשובת המסד, דקה של
  Supabase איטי מאחדת את כל היישובים לאינדקס. ‏`noindex` רק כשהמסד ענה
  `null`. הבדיקה מכסה את שלושת המצבים.
- **‏`<base href="/">` אחרי GTM.** הדף מוגש גם תחת `/deals/afula`, ושם
  `assets/x.js` יחסי נפתר ל-`/deals/assets/x.js` - הדף נטען בלי עיצוב
  ובלי JS, ובלי שגיאה ברורה. כתובת חדשה בדף - יחסית, כמו בשאר האתר.

**אין build.** הדף מתמלא בכל בקשה ונשמר במטמון שעה; "טריגר build אחרי
עדכון" אינו נדרש.

## לפני הדחיפה

```sh
node --experimental-strip-types scripts/deals_page_test.ts
python3 scripts/check_canonical.py
python3 scripts/check_function_grants.py
python3 scripts/check_migration_versions.py --base-ref origin/main
```

ושינוי ב-`upsert_deals` נבדק על Postgres מקומי (‏`/usr/lib/postgresql/16/bin`)
עם תחליפים ל-`auth.role()` ול-`current_is_platform_admin()` - לא על
הפרודקשן. ‏DDL רק דרך הצינור (הסקיל `new-migration`).
