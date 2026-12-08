-- תקציר המדריכים הוא שדה ה-subtitle, והוא גם תגית ה-meta של הכתבה.
-- שני המדריכים מקבלים נוסח מאושר, קצר מ-155 תווים. הרצה חוזרת אינה משנה
-- שורה שכבר שווה לנוסח. כותרת הכתבה (ה-H1) אינה נוגעת.
-- gender בסוף ה-view הציבורי, כדי שתגית ה-meta של דף היועץ/ת תבחר יועץ או
-- יועצת. הרשאות ה-view נשמרות ב-create or replace. האתר סובל עמודה חסרה
-- (שאילתה בלי gender) עד שהמיגרציה רצה.

update public.articles
   set subtitle = $c1$מדריך לשכונת לב העמק C1 בעפולה, שכונת הרכבת: אופי השכונה, פארק, תחבורה, חינוך ומחירי עסקאות, עם מעבר לנכסים בשכונה.$c1$
 where slug = 'מדריך-שכונת-לב-העמק-C1-בעפולה-שכונת-הרכבת-החדשה-301685'
   and subtitle is distinct from $c1$מדריך לשכונת לב העמק C1 בעפולה, שכונת הרכבת: אופי השכונה, פארק, תחבורה, חינוך ומחירי עסקאות, עם מעבר לנכסים בשכונה.$c1$;

update public.articles
   set subtitle = $barak$מדריך לאחוזת ברק, יישוב קהילתי כקילומטר מעפולה עילית: קהילה, חינוך, תנועות נוער ומה לבדוק לפני שקונים בית ביישוב.$barak$
 where slug = 'מדריך-אחוזת-ברק-בעמק-יזרעאל-יישוב-קהילתי-ליד-עפולה-3b0af1'
   and subtitle is distinct from $barak$מדריך לאחוזת ברק, יישוב קהילתי כקילומטר מעפולה עילית: קהילה, חינוך, תנועות נוער ומה לבדוק לפני שקונים בית ביישוב.$barak$;

create or replace view public.agency_members_public as
 select id,
    agency_id,
    slug,
    display_name,
    bio,
    photo_url,
    role,
    active,
    phone_e164,
    cover_url,
    license_number,
    ((ethics_code_accepted_at is not null) and (ethics_badge_revoked_at is null)) as has_ethics_badge,
    years_experience,
    specialties,
    credentials,
    service_area,
    photo_position,
    gallery,
    page_bg,
    service_markets,
    is_active_agent,
    (coalesce(license_status, ''::text) in ('verified'::text, 'manual'::text)) as license_verified,
    gender
   from agency_members
  where ((active = true) and (license_number is not null)
         and (coalesce(license_status, ''::text) <> all (array['not_found'::text, 'inactive'::text])));
