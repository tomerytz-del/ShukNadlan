---
name: planning-page
description: מידע תכנוני דרך גבריאלה בריפו של שוק נדל״ן - כפתור "📄 מידע תכנוני" לדף הבדיקה /plan?k= ותו לא (planning_lookup, planning_info, planningButton), planning_links ו-planning-link, הדף (plan.html, assets/plan.js) עם השיתוף וההורדה, וסוג הבעלות מהטאבו. Use when changing what Gabriela answers about gush/helka, land use, plans, 77-78 notices or ownership, when someone wants the bot to write planning info as text or send the result as a WhatsApp message, when touching plan.html / plan.js / planning-link / planning_links, when adding a field or a share option to the planning page, or when a planning link "expired" or "did nothing".
---

# מידע תכנוני דרך גבריאלה - כפתור לדף, ותו לא

המסמך המלא: `docs/govmap.md`, "דף הבדיקה". הרקע על המקורות: הסקיל `govmap`.

## ‏1. הכלל (תומר, 22.10.2026)

**כל מידע תכנוני שגבריאלה נותנת יוצא ככפתור לדף הבדיקה, ולא כטקסט.** גוש,
חלקה, ייעוד, תוכניות, הודעות 77-78 וסוג הבעלות - הכול בדף. לא בתשובה, ולא
בהודעה שנשלחת אחרי שהבדיקה רצה.

| מה | איך |
| --- | --- |
| השאלה | `planning_lookup` (כתובת או גוש+חלקה) או `planning_info` (נכס של הסוכן/ת) |
| מה הכלי עושה | `planningButton` ← `planning_link_create` ← כפתור `cta` ב-outbox (‏`crmButton`) |
| מה גבריאלה כותבת | שורה אחת: הכתובת ו-👇. בלי קישור, בלי מידע, בלי התנצלות |
| הכפתור | גוף "לצפייה במידע תכנוני לנכס המבוקש:", תווית "📄 מידע תכנוני" |
| בתור מייל (אין כפתורים) | `planning_url` כטקסט, עם אותו גוף |

**למה לא טקסט:** הדף נוח לצפייה ולשיתוף, והוא מציג את אותו דבר בכל פעם. תשובה
בטקסט הייתה נשענת על מקורות שונים לפי עיר (שכבת העירייה בעפולה, מטמון, השכבה
הפתוחה ו-XPlan) - ונראית אחרת בכל פעם.

**מי שמבקש/ת "שגבריאלה תכתוב את הייעוד"** - זו החלטה שהתקבלה במפורש. לא לשנות
בלי תומר.

**החריג היחיד (תומר, 16.12.2026): דף מידע שנשלח כקובץ, עם שאלה בכיתוב.** "כמה
זכויות נשאר לבנות פה?" על PDF של דף מידע - גבריאלה עונה בכמה שורות מעל אותו כפתור
(‏`planning-sheet-answer.ts`): מותר (אחוז ומ"ר), בנוי - רק אם נכתב בכיתוב - ונשאר,
ושורת הסתייגות. החריג נשען על הדף שהוועדה הפיקה, ולא על המקורות שהכלל למעלה מדבר
עליהם. ולכן הוא **אינו** מרחיב את `planning_lookup` / `planning_info`: שאלה על כתובת
או גוש בלי דף נשארת כפתור.

### התווית: 20 תווים

‏Meta דוחה כפתור `cta_url` שהתווית שלו מעל 20 תווים - **את ההודעה כולה**, בשקט
מבחינת הסוכן/ת. "לצפייה במידע תכנוני לנכס המבוקש" הוא 31, ולכן הוא גוף ההודעה,
והתווית "📄 מידע תכנוני". שינוי תווית נספר ביחידות UTF-16 (אימוג'י = 2). הסקיל
`whatsapp-bots`, "הודעות כפתורים".

## ‏2. הדף

`plan.html` + `assets/plan.js`, נפתח מ-`/plan?k=<32 תווים>`:

1. ‏GovMap מתחיל להיטען מיד, במקביל ל-`planning-link` (‏`open`)
2. ‏`GovmapLookup.addressRecord` - **אותה** רשומה של ההשלמה ב-CRM
3. מוצג, ונשלח ל-`planning-link` (‏`complete`): נשמר דרך `_govmap_address_store`
   (אותן בדיקות כמו `govmap_address_save`), ומקבל את סוג הבעלות מהטאבו
   (‏`land_ownership_of`) - הדף מוצג מחדש איתו
4. קישור שכבר נענה מציג את התוצאה השמורה, בלי GovMap

**"לא נמצא" נושא סיבה.** הדף קורא ל-`GovmapLookup.addressRecordWhy` ומקבל
`{ record, reason }` - `no_address`, ‏`no_parcel`, ‏`no_parcel_at_point` או `ambiguous_parcel`
(הכתובת נמצאה, אבל אין בנקודה חלקה, או שיש שתיים). בקישור של גוש/חלקה נבחרת החלקה
**שביקשו** מתוך מה שבנקודה (‏`pickParcel`), ולא "היחידה"; ואם היא רק בטווח ולא בנקודה
עצמה (‏`offPoint`), הרשומה חוזרת בלי ייעוד ותוכניות - הם של החלקה השכנה. לכל סיבה נוסח משלה ב-`notFoundText`, והיא נשמרת בקישור
(‏`result = { not_found, reason }`, רשימה סגורה ב-`planning-link`). סיבה חדשה נכנסת
לשלושתם: ‏`addressRecordWhy`, ‏`NOT_FOUND_REASONS` ו-`notFoundText`. **לא להחזיר נוסח
אחד לכולם** - "GovMap לא מצא את הכתובת" על כתובת שנמצאה שולח את הסוכן/ת לחפש שגיאת כתיב.

**שיתוף והורדה:** וואטסאפ, שיתוף של הטלפון, העתקה, מייל, PDF (חלון ההדפסה) וקובץ
טקסט. **הטקסט המשותף בלי הקישור לדף** - הוא אישי לסוכן/ת. שם הקובץ באנגלית
(‏`planning-<גוש>-<חלקה>.txt`): שם עברי נמחק בהורדת blob ויוצא "download".

**שדה חדש בדף** עובר ב: ‏`addressRecord` (אם הוא מ-GovMap), `summarize` ב-
`supabase/functions/planning-link/summary.ts` **וגם** `summarize` ב-`plan.js`
(אחרת קישור שנפתח שוב לא יציג אותו), `render`, ו-`shareText`.

## ‏3. הקישור הוא ההרשאה

‏`planning_links` ל-service_role בלבד; הדף מדבר רק עם `planning-link`
(‏`verify_jwt = false`). 32 תווים אקראיים, 7 ימים, **תוצאה אחת**, עד 40 קישורים
ביום לסוכן/ת, ואותה שאלה בשעה האחרונה מקבלת את אותו קישור. הרשומה מהדפדפן היא
קלט זר: המסד מאמת כל שדה, ו-`summarize` מנקה (קישור רק למבא"ת).

## ‏4. מה **לא** בשימוש בבוט, ולמה זה עדיין קיים

(‏`parcels_open` כן משמש את **הדף**: נקודת הגיבוי לגוש/חלקה, סעיף "זכויות בנייה" למטה.)
‏`parcels_open`, ‏`address_parcel_from_deals`, ‏`netlify/functions/xplan.mjs` ומטמון
הכתובות (‏`govmap_address_planning_get`) - הבוט כבר לא קורא אותם מאז שהמידע
עבר לדף. הם נשארים כנכסי נתונים (‏`docs/parcels-open.md`). מי שרוצה להחזיר
תשובה בטקסט - סעיף 1.

## בדיקות

```sh
node --experimental-strip-types scripts/planning_link_test.ts   # הסיכום
node scripts/govmap_parcel_pick_test.cjs                         # בחירת החלקה והסיבות
python3 scripts/check_edge_types.py
python3 scripts/check_long_dash.py
```

ובדפדפן: Playwright עם GovMap ו-`planning-link` מדומים (‏GovMap נעול לדומיין
האתר) - שהדף נטען, ששתי הקריאות יוצאות, ושהזרקת HTML מוצגת כטקסט.

## זכויות בנייה מדף מידע תכנוני

הדף `/plan` מקבל "דף מידע תכנוני" של הוועדה שהסוכן/ת מעלה, ומציג ממנו זכויות
בנייה ומחשבון "כמה נשאר לבנות". אותו רכיב (`assets/planning-sheet-ui.js`) מוצג גם בכלי
"מידע תכנוני על נכס" ב-CRM, עם שמירה לפי הכניסה (`agent_sheet`) ולאותה שורה במסד.
דף שנשלח לגבריאלה כ-PDF נקרא בשרת באותה ליבה (`whatsapp-webhook/planning-sheet-intake.ts`,
עותק `_shared/planning-sheet-core.js` שנבדק ב-`check_planning_sheet_core.py`), נשמר לחלקה,
והתשובה היא הכפתור. כשהכיתוב שואל על זכויות או על מה שנשאר (‏`asksRights`) - כמה שורות
מעליו (‏`rightsAnswer`, החריג בסעיף 1; השלבים ב-`docs/govmap.md`). מי שנוגע/ת בזה:

- **התשובה בטקסט מאותו חישוב של הדף** (‏`PS.compute`), לא חישוב שני. ערך שהתוכניות
  חלוקות בו או שכפוף לתשריט אינו הופך למ"ר; "נשאר" רק מבנוי שנכתב בכיתוב
  (‏`builtFromCaption`, שאינו קורא "2 קומות", "3 דירות" או "1,200" כ-1.2); בלי שטח מגרש בדף,
  או מגרש של כמה חלקות - הכפתור לבד.
  ‏`scripts/planning_link_test.ts`.

- החלק מוצג רק אחרי שהשרת החזיר `sheet` (`takeSheet`): קוד חדש בדף אינו מניח
  שהפעולה קיימת, ואינו מציג את הכפתור לפני `complete`.
- **הזכויות אינן תלויות ב-GovMap:** "לא נמצא" עם דף שמור לגוש ולחלקה של הקישור מציג
  אותן מתחת להודעה (‏`notFoundParcel`), כי חיפוש הגוש/חלקה של GovMap מפספס חלקות קיימות
  (16712/155). ולצד זה גיבוי: `open` מצרפת לקישור גוש/חלקה את מרכז החלקה מ-`parcels_open`
  (‏`parcel_point`), ו-`addressRecordWhy` שואלת בו ב-`strict` כשהחיפוש לא מצא. לא לפתור את
  זה בכתובת מהדף בקישור: חלקה שכנה ומטמון הכתובות (‏`docs/govmap.md`).
- שינוי בתצוגה, בהעלאה או במחשבון נעשה ברכיב, ונבדק בשני המקומות; `plan.js` ו-`crm.js`
  מחזיקים רק את `save`. לוגיקת השמירה במסד ב-`planning_sheet_agent_put`, ולא בעטיפה של הקישור.
- אחרי כל שינוי בליבה: `python scripts/check_planning_sheet_core.py --fix`.
- שם לשדה חדש נכנס ל-`LABELS` בליבה (הבדיקה משווה ל-`FIELDS`), והתצוגה
  עוברת ב-`describe` / `lotArea` / `textFromItems` שבליבה ולא בעותק בדף.
- שטח בנוי ריק נשלח `null` (מחיקה), ושטח המגרש אינו נשמר.

- שדה חדש נכנס ל-`FIELDS` ב-`assets/planning-sheet-core.js` **וגם** ל-`RIGHT_UNITS`
  ב-`planning-link/sheet.ts`; אחרת הוא מחולץ בדפדפן ונעלם בשמירה
  (‏`planning_link_test.ts` משווה).
- ערך רק משורה מתויגת, ו"לא חולץ" במקום ניחוש. ערך עם `perTashrit` מוצג לאימות.
- הקובץ אינו עולה לשרת, ושמות וטלפונים של עובדי הוועדה אינם נשמרים.
- גם זה מוצג **רק בדף**: גבריאלה אינה כותבת זכויות בנייה בטקסט.
- אין שליפה של הדף מהשרת בלי הסכמת העירייה.
