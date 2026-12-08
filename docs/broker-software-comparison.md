# השוואת תוכנות תיווך (`/broker-software-comparison`)

דף סטטי שמשווה מערכות CRM, לוחות ופלטפורמות שיתוף פעולה למתווכים בישראל.
הנוסח אושר ב-7.12.2026. מילת המפתח היא "מתווכים" ו"תוכנת תיווך", ולכן
`check_yoetz_copy.py` מדלג על הקובץ ועל השורה ב-`llms.txt`.
`docs/yoetz-copy.md`.

| | |
| --- | --- |
| קובץ | `broker-software-comparison.html` |
| כתובת | `https://shuknadlan.co.il/broker-software-comparison` |
| הפניה | `/broker-software-comparison.html` → `/broker-software-comparison` ב-`_redirects` (`301!`) |
| תמונת שיתוף | `assets/og-compare-v3.png` (1200×630) |

הטבלאות הרחבות יושבות מחוץ לעמודת ה-820, במעטפת של 1180. ב-360 וב-390
כל ספק הוא כרטיס, שוק נדל״ן ראשון. הטבלה המלאה נשארת ב-HTML (בתוך
`<details>`), בלי `display: none`.

מחירי שוק נדל״ן בדף הם לפני מע״מ, כמו ב-`/pricing`: Pay&GO בלי דמי מנוי,
עשר פניות קונה/שוכר בחודש ואז ₪25, PROFESSIONAL ₪199, Elite ₪399.
ליד בעל-נכס: ₪50 בכל המסלולים, כמו ב-`/pricing` אחרי #1548. אין מחירי מתחרים.

טקסט ה-FAQ וה-`FAQPage` ב-JSON-LD זהים מילה במילה (תווית הקישור, בלי הכתובת).
אין בדף הבטחה לדירוג או לחשיפה בגוגל, ואין אזכור של אפליקציה.
