-- ============================================================================
-- דלי ציבורי article-covers לשערי כתבות המגזין
--
-- עד כאן שער של כתבה נשמר באחד משני מקומות: קובץ סטטי ב-assets/articles/
-- שנכנס ב-PR, או העלאה מה-CRM לדלי property-images תחת <agent_id>/articles/.
-- הדלי החדש מפריד את שערי המגזין ממאגר תמונות הנכסים, כדי שאפשר יהיה
-- להעלות שער בלי לפתוח PR על קובץ באתר.
--
-- * ציבורי: דף הכתבה, הארכיון, רצועת דף הבית ותגיות השיתוף מציגים את
--   הכתובת /object/public/article-covers/... לכל גולש.
-- * כתובת ציבורית נפתחת בלי מדיניות SELECT. מדיניות SELECT בלי TO הייתה
--   נותנת לכל אחד לרשום את קבצי הדלי. לכן אין כאן קריאה ציבורית על
--   storage.objects, כמו בדלי neighborhood-covers.
-- * SELECT למנהל פלטפורמה מחובר: remove() צריך גם SELECT. בלי זה המחיקה
--   שקטה, והקובץ נשאר בדלי.
-- * כתיבה (INSERT, UPDATE, DELETE) רק למנהל פלטפורמה, דרך
--   current_is_platform_admin(). סוכן רגיל ו-anon אינם כותבים. service_role
--   עוקף RLS ממילא.
-- * "mfa required for storage" היא RESTRICTIVE, ולכן אין מדיניות אחרת
--   שפותחת את הדלי.
-- * 5MB, ותמונות בלבד: WebP, PNG, JPEG. שערי הכתבות ב-CRM מוקטנים בדפדפן
--   לפני ההעלאה, ו-5MB נשאר מעל תקרת 3MB של property-images.
--
-- המיגרציה אינה מעבירה קבצים קיימים ואינה משנה את cover_url. הקוד שמעלה
-- לכאן עולה ב-PR נפרד, אחרי שהדלי קיים.
--
-- הקובץ אידמפוטנטי. לא הוחל על המסד החי מחוץ לצינור.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'article-covers', 'article-covers', true, 5242880,
  array['image/webp', 'image/png', 'image/jpeg']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- כתובת /object/public/ אינה צריכה SELECT. אם מדיניות קריאה ציבורית
-- נוצרה ידנית, היא יורדת כאן כדי שלא תפתח רישום של הקבצים.
drop policy if exists "article covers public read" on storage.objects;

drop policy if exists "article covers admin select" on storage.objects;
create policy "article covers admin select"
  on storage.objects for select to authenticated
  using (bucket_id = 'article-covers' and public.current_is_platform_admin());

drop policy if exists "article covers admin insert" on storage.objects;
create policy "article covers admin insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'article-covers' and public.current_is_platform_admin());

drop policy if exists "article covers admin update" on storage.objects;
create policy "article covers admin update"
  on storage.objects for update to authenticated
  using (bucket_id = 'article-covers' and public.current_is_platform_admin())
  with check (bucket_id = 'article-covers' and public.current_is_platform_admin());

drop policy if exists "article covers admin delete" on storage.objects;
create policy "article covers admin delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'article-covers' and public.current_is_platform_admin());
