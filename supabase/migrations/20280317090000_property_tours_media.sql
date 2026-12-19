-- חבילת הסיורים בדלי (שלב 1 בהפקה האוטומטית, 15.12.2026). docs/virtual-tour-360.md,
-- "אחסון החבילה".
--
-- עד היום קבצי החבילה (פנורמות, קריינות, פתיח, תוכנית) ישבו באתר ב-/assets/tour-pano/,
-- כלומר כל חבילה הייתה קומיט ודיפלוי. מעכשיו הם בדלי property-tours תחת
-- pkg/<property_id>/, והדלי מקבל גם את הקריינות (mp3) ואת הפתיח (mp4).
--
-- pkg/ אינו מזהה של סוכן/ת, ולכן מדיניות ההעלאה הקיימת (התיקייה הראשונה = current_agent_id)
-- אינה מאפשרת לאף סוכן/ת לכתוב שם: רק service_role (העובד שמפיק את החבילה).
-- התקרה (10MB) נשארת: הפתיח של דירה 19 הוא 2.1MB.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/webp', 'audio/mpeg', 'video/mp4']
 where id = 'property-tours';
