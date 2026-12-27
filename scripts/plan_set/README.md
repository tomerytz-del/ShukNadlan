# סט תוכניות לבדיקת קריאת התוכנית

תוכניות דירה אמיתיות, בשני סגנונות שרטוט (קירות אפורים, קירות כהים), שעליהן
מודדים את חילוץ הקירות מהפיקסלים לסיור התלת-ממדי. הפרטים: `docs/plan-3d-tour.md`.

```sh
for f in scripts/plan_set/*.jpg; do
  python3 scripts/plan_cv_walls.py "$f" && python3 scripts/plan_cv_filter.py "$f" && python3 scripts/plan_cv_rooms.py "$f"
done
```

הפלט (JSON ותמונת בדיקה לכל תוכנית) נכתב ל-`/tmp/plan_cv`, או ל-`PLAN_OUT`.
זה אב-טיפוס: אותם ספים לכל התוכניות, בלי כיוונון לתוכנית בודדת. תוכנית חדשה
נוספת לכאן כקובץ, ואם היא נשברת מתקנים את הכלל ולא את הסף שלה.

## נקודת ייחוס

`apt4.truth.json` הוא מודל שנבנה ביד מ-`apt4.jpg` ונבדק מול המידות הכתובות, ו-`apt4.auto.json` הוא הקריאה האוטומטית של אותה תוכנית
ב-28.11.2026, על סריקה אחרת של אותו דף (1080x745, מוסטת 8 פיקסלים), ולכן אינה נמדדת מול הקובץ שכאן. 87% התאמה: `python3 scripts/plan_wall_audit.py scripts/plan_set/apt4.jpg scripts/plan_set/apt4.truth.json --scale 2.035`

`apt4.pixels.json` הוא המדידה של `assets/plan-pixels.js` על `apt4.jpg` בכרום (`PlanPixels.fromBlob`), והיא הקלט של בדיקות "קירות מהפיקסלים" ב-
`scripts/plan_model_test.ts`. שינוי במדידה מחייב להפיק אותה מחדש בדפדפן: פענוח ה-JPEG ב-node או ב-Pillow נותן פסים אחרים.
