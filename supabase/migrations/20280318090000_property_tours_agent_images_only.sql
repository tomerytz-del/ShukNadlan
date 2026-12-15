-- סוכנים מעלים לדלי property-tours תמונות בלבד (15.12.2026). docs/virtual-tour-360.md,
-- "אחסון החבילה".
--
-- 20280317090000 הוסיף לדלי mp3 ו-mp4 בשביל חבילת הסיורים (pkg/<property_id>/, שם כותב רק
-- service_role). סוגי הקבצים של דלי חלים על כל הדלי, והוא ציבורי, ולכן סוכן/ת זכאי/ת יכול/ה
-- היה/תה להעלות לתיקייה שלו/ה קול או סרטון עד 10MB, שהדף לא מציג ושרק יושבים באחסון.
--
-- כאן מדיניות ההעלאה והעדכון של הסוכנים דורשת גם סיומת של תמונה. ה-CRM מעלה פנורמות
-- כ-jpg או webp (imageBlobExt), ולפני המיגרציה לא היה בדלי אף קובץ של סוכן/ת בסיומת אחרת.
-- ההגבלה לפי שם: קובץ אחר בשם של תמונה עובר, אבל הוא גם אינו מוצג כפנורמה.
-- service_role אינו כפוף ל-RLS, ולכן העלאת החבילה אינה משתנה. delete ו-select כפי שהיו.

drop policy if exists "agent uploads own property tours" on storage.objects;
create policy "agent uploads own property tours"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'property-tours'
    and (storage.foldername(name))[1] = (public.current_agent_id())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'webp')
    and public.property_virtual_tour_eligible(public.current_agent_id())
  );

drop policy if exists "agent updates own property tours" on storage.objects;
create policy "agent updates own property tours"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'property-tours'
    and (storage.foldername(name))[1] = (public.current_agent_id())::text
    and public.property_virtual_tour_eligible(public.current_agent_id())
  )
  with check (
    bucket_id = 'property-tours'
    and (storage.foldername(name))[1] = (public.current_agent_id())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'webp')
    and public.property_virtual_tour_eligible(public.current_agent_id())
  );
