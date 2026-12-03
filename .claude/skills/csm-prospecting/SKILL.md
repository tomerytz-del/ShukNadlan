---
name: csm-prospecting
description: גיוס באזור ההטמעה של שוק נדל״ן - מאגר הטלפונים הגולמי (csm_raw_contacts, העלאה מקובץ, מהדבקה ומגבריאלה), רשימת "לא לפנות" (csm_suppression), תור החיוג ותוצאת שיחה שקובעת את הצעד הבא (csm_raw_outcome), העברה לצנרת (csm_raw_promote), חיוג מוקלט למספר מהמאגר (twilio-voice, raw_id) ודוח המשפך (csm_funnel). Use when touching assets/csm-prospecting.js, any csm_raw_* / csm_suppression / csm_funnel function, csm-raw-file.ts, the csm_raw tools in csm-tools.ts, when a number "did not enter" the database or entered twice, when someone asks to send a marketing message or blast to the database, when the queue shows a number it should not (or misses one), or when adding a call outcome or a source of numbers.
---

# גיוס: מאגר טלפונים, "לא לפנות", תור חיוג ומשפך

המסמך: `docs/csm-adoption.md`, "מאגר טלפונים ותור חיוג". הכללים כאן הם מה שנשבר בשקט.

## 1. שלוש רשימות, ולא אחת

| טבלה | מי שם | נכנס דרך |
| --- | --- | --- |
| `csm_raw_contacts` | מספרים שרוצים לפנות אליהם ועוד לא דיברו | `csm_raw_save`, `csm_raw_import` |
| `csm_prospects` ("מתעניינים") | מי שהביע/ה עניין | `csm_prospect_save`, `csm_raw_promote` |
| `agency_members` | מי שכבר במערכת | ההרשמה |

**מספר נמצא במקום אחד.** `_csm_raw_classify` דוחה למאגר מספר של יועץ/ת קיים/ת, של הצוות, של מתעניין/ת
או מספר שכבר במאגר. אל תכתבו למאגר ישירות (`insert`): אין לדפדפן הרשאת כתיבה, והבדיקות יושבות בפונקציות.

## 2. "לא לפנות" גובר על הכל

`csm_suppression` נבדקת בהוספה, בהעלאה (גם חוזרת של אותו קובץ), בהעברה לצנרת ובחיוג (`twilio-voice`,
`csmSuppressed` - לכל יעד שאינו יועץ/ת קיים/ת). מספר נכנס אליה מתוצאת שיחה `do_not_contact` או מ-`csm_suppress`.
**הסרה רק מהאזור** (`csm_unsuppress`, לא מגבריאלה). מי שמוסיף/ה פתח פנייה חדש (הודעה, מייל) - בודק/ת אותה.
"לא לפנות" על מספר שכבר עבר לצנרת **סוגר גם את המתעניין/ת** (`status = 'dropped'` עם הערה) - גם ב-
`csm_raw_outcome` וגם ב-`csm_suppress`. אחרת הוא נשאר פעיל בצנרת והחיוג נחסם בלי הסבר.

## 3. אין הודעות המוניות למאגר

חוק הספאם (סעיף 30א לחוק התקשורת) אוסר הודעה שיווקית (וואטסאפ, SMS, מייל) בלי הסכמה מראש, ו-Meta חוסמת
מספר שפונה למי שלא פנה אליו. **המאגר הוא לטלפון.** מי שהסכים/ה בשיחה (המוקלטת) מקבל/ת הודעה אחת עם קישור
(`csm_send_to_agent` עם `phone`, שנפתחת בוואטסאפ שלה). בקשה ל"שלחי לכל המאגר" - לא בונים; מפנים לעורך דין.

## 4. המקור חובה

לכל שורה `source` ("מאיפה הגיע המספר") - חוק הגנת הפרטיות (תיקון 13) דורש לדעת את המקור, והדוח לפי מקור
הוא מה שמראה איזו רשימה שווה משהו. העלאה בלי מקור נדחית (`source_required`), וגבריאלה שואלת עליו.

## 5. תור החיוג ותוצאת השיחה

- **בתור:** `status = 'new'`, או `no_answer` / `callback` ש-`next_action_at` שלהם הגיע. "אין מענה" 3 פעמים
  נשאר בלי מועד, ולכן **מחוץ לתור** - לא `next_action_at is null` (זה היה הבאג הראשון).
- **הצעד הבא נקבע במסד** (`csm_raw_outcome`), לא בדפדפן: אין מענה - יומיים, תפוס - שעתיים, עד 3; לחזור - במועד
  (חובה, עתידי); מעוניין/ת - `csm_raw_promote`. תוצאה חדשה נכנסת ל-`csm_raw_outcome`, ל-`CSM_RAW_OUTCOMES`
  ב-`assets/csm-prospecting.js` ולסכמת `csm_raw` ב-`csm-tools.ts`.
- **חיוג מוקלט למספר מהמאגר** - `raw_id` (‏`csm_calls.raw_id`) ולא `phone`: `phone` הופך מספר חופשי לליד
  (`_csm_prospect_for_phone`), ומספר מהמאגר צריך להישאר במאגר. בהעברה לצנרת השיחות עוברות איתו (`prospect_id`).

## 6. העלאה: דוח לפני כתיבה

`csm_raw_import(..., p_commit => false)` מחזיר את הספירות (ייכנסו, כפולים בקובץ, לא תקין, "לא לפנות", כבר
יועצים, כבר מתעניינים, כבר במאגר) ועד 60 שורות בעייתיות - **ואז** `true`. כל העלאה היא אצווה
(`csm_raw_imports`), וביטול מוחק רק שורות שלא נגעו בהן (`new`, בלי ניסיונות). עד 5,000 שורות.
- **מיפוי עמודות** - `CSM_RAW_GUESS` (דפדפן) ו-`GUESS` ב-`csm-raw-file.ts` (גבריאלה) מקבילים: כותרת חדשה נכנסת לשניהם.
- **מגבריאלה:** הקובץ נקרא בשרת, הדוח נשלח, והשורות נשמרות ב-`csm-calls/raw-imports/<staff>/`; הכתיבה רק ב-
  `csm_raw_import_confirm` אחרי "כן" ומקור. המפתח נבדק מול `staff.id` - לא מאשרים קובץ של מישהי אחרת.

## 7. גבריאלה כותבת בשמה

הפונקציות מקבלות `p_staff_id` ל-`service_role` (`_csm_actor`), כדי ש-`created_by` יהיה שלה. כלי חדש שכותב
למאגר - עם `p_staff_id`, לא בלעדיו.

## 8. הכרטיסים במסך (לוח 5 בסקירת העיצוב, PR ‎#1497)

- **שתי פעולות בכרטיס, לא יותר:** התקשרות ו"תוצאה / סטטוס" (`.csm-raw-acts`, חצי רוחב, עד 220px בדסקטופ).
  "העברה לצנרת" היא **תוצאה** (`interested`) בתוך "תוצאה / סטטוס" - לא כפתור נוסף בכרטיס, ועריכה היא אייקון
  (`.csm-icon-btn`, 44px, `aria-label`). פעולה חדשה נכנסת לתוצאה או לעריכה, לא כשלישית בשורה.
- **התגית היא הסטטוס בלבד.** המועד והניסיונות בשורת הפרטים (`csmRawAttempts`: "ניסיון אחד", לא "1 ניסיונות").
- **באיחור** - `csmRawOverdue`: "לחזור" שמועדו עבר לפני יותר מחצי שעה. תגית `miss` ומסגרת `is-late`, בתור ובמאגר.
  הסף מוגדר במקום אחד בלבד, בפונקציה הזו.
- **מספר בלי שם** - אייקון טלפון (`CSM_PHONE_SVG`, מ-`crm-csm.js`) במקום ראשי תיבות, והמספר `dir="ltr"`.
- **אריחי המשפך** - `csm-kpis-2` (שניים בשורה בטלפון) ו-`csm-kpis-3` (שלושה בטלפון, חמישה בדסקטופ). ה-`csm-kpis`
  הרגיל (ארבעה בשורה) שייך למסך "היום". אל תשנו אותו לטובת המשפך.

## בדיקה

```sh
node --experimental-strip-types scripts/office_coach_test.ts   # קריאת הקובץ, הדוח, וההיכרות לכל כלי
python3 scripts/check_function_grants.py && python3 scripts/check_table_grants.py
python3 scripts/check_edge_types.py whatsapp-webhook twilio-voice
```
