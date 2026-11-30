-- ===========================================================================
-- אינדקס לארבעה מפתחות זרים שאין להם
--
-- ארבעה ממצאי `unindexed_fk` של הסוכן התפעולי (‏6.11 עד 19.11.2026). כל אחד
-- מהמפתחות האלה הוא `on delete set null`, ולכן מחיקת שורה בטבלת האב סורקת את
-- טבלת הבן במלואה כדי למצוא את מי לאפס:
--
--   scraped_leads.lead_id            -> leads          (‏34 מחיקות עד היום)
--   scraped_leads.neighborhood_id    -> neighborhoods  (‏15)
--   listing_inventory.scraped_lead_id -> scraped_leads (‏42; ‏data_retention
--                                        מוחק פוסטים 30 יום אחרי הפרסום)
--   course_questions.chapter_id      -> course_chapters
--
-- הטבלאות קטנות היום (‏560, ‏2,054 ו-546 שורות), ולכן אין כאן האטה שמרגישים.
-- שתי הראשונות גדלות כל יום (סנכרון יד2 ומדלן פעמיים ביום), והאינדקס זול
-- עכשיו ויקר יותר אחר כך. אינדקס חלקי (`where ... is not null`): רוב השורות
-- ריקות בעמודה, ובדיקת המפתח הזר מחפשת ערך מסוים, לעולם לא null.
--
-- `create index` רגיל ולא `concurrently`: המיגרציות רצות בתוך טרנזקציה, ועל
-- טבלאות בגודל הזה הנעילה היא אלפיות שנייה. אידמפוטנטית.
-- ===========================================================================

create index if not exists scraped_leads_lead_id_idx
  on public.scraped_leads (lead_id)
  where lead_id is not null;

create index if not exists scraped_leads_neighborhood_id_idx
  on public.scraped_leads (neighborhood_id)
  where neighborhood_id is not null;

create index if not exists listing_inventory_scraped_lead_id_idx
  on public.listing_inventory (scraped_lead_id)
  where scraped_lead_id is not null;

create index if not exists course_questions_chapter_id_idx
  on public.course_questions (chapter_id)
  where chapter_id is not null;
