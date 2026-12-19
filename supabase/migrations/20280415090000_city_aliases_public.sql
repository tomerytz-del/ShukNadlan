-- ============================================================================
-- city_aliases_public: כינויי הערים לאתר ("יבניאל" הוא יבנאל)
--
-- באתר של עפולה, "בית ביבנאל" מזוהה כעיר משוק אחר (places ב-markets.js)
-- והנכסים שלה נטענים לדף. "בית ביבניאל" - הכתיב השכיח - לא זוהה, והחיפוש
-- הציג את כל הבתים בעפולה. הכינוי קיים ב-city_aliases, אבל הטבלה סגורה
-- לגולשים (קריאה רק למנהל/ת הפלטפורמה), וגבריאלה קוראת אותה מהשרת.
--
-- הפונקציה מחזירה רק שם עיר וכינוי, לערים פעילות. האתר טוען אותה יחד עם
-- city_groups_public, וסובל את היעדרה (הוא עולה לפני המיגרציה).
-- ============================================================================

create or replace function public.city_aliases_public()
returns table (city text, alias text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.name, a.alias
    from public.city_aliases a
    join public.cities c on c.id = a.city_id and c.active
   order by c.name, a.alias;
$$;

comment on function public.city_aliases_public() is
  'כינויי ערים פעילות: שם העיר והכינוי. לקריאה מהאתר (findPlace ב-sentence-search.js). docs/search-core.md';

revoke all on function public.city_aliases_public() from public, anon, authenticated;
grant execute on function public.city_aliases_public() to anon, authenticated, service_role;
