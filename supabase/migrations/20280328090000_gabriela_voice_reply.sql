-- ---------------------------------------------------------------------------
-- גבריאלה עונה בהודעה קולית להודעה קולית של סוכן/ת (docs/voice-reply-spec.md)
--
-- סוכן/ת ששולח/ת לגבריאלה הודעה קולית מקבל/ת היום תשובה בכתב. מעכשיו, כשהמתג
-- GABRIELA_VOICE_REPLY=on בסודות של whatsapp-webhook (כבוי כברירת מחדל), התשובה
-- להודעה קולית יוצאת כהודעה קולית בקול של דלית (ElevenLabs). תשובה שאי אפשר
-- להקריא (קישור, טלפון, ארוכה מדי) או כל כשל - יוצאת בכתב, כמו היום.
--
-- 1. agent_notification_preferences.voice_replies - "רק טקסט". ברירת מחדל true;
--    הסוכן/ת מכבה בבקשה מגבריאלה (הכלי voice_replies). בלי שורה = דלוק.
-- 2. שתי תקרות יומיות (שעון ישראל), נספרות מהיומן (whatsapp_messages,
--    direction = 'out', msg_type = 'voice'): 30 לסוכן/ת ו-1,000 לכל הפלטפורמה.
--    מעל התקרה התשובה יוצאת בכתב - לעולם אין חסימה של התשובה עצמה.
-- 3. אינדקס חלקי לספירה. ההתראה למנהלי הפלטפורמה כשהתקרה הכללית נתפסת עוברת
--    במנגנון הקיים (notifyPlatformAdminsOnce, פעם ביום לפי כותרת), בלי טבלה.
--
-- whatsapp-webhook בלבד (service_role). הקוד סובל את היעדר המיגרציה: שגיאה
-- בקריאת ההעדפה או התקרה = תשובה בכתב. אידמפוטנטית.
-- ---------------------------------------------------------------------------

alter table public.agent_notification_preferences
  add column if not exists voice_replies boolean not null default true;

comment on column public.agent_notification_preferences.voice_replies is
  'false = גבריאלה עונה רק בכתב גם להודעה קולית. נכתב מהכלי voice_replies בבוט. docs/voice-reply-spec.md';

insert into public.pricing_config (key, value, description)
values ('gabriela_voice_daily_cap', 30,
        'תשובות קוליות של גבריאלה לסוכן/ת אחד/ת ביום (שעון ישראל). מעליה התשובה בכתב. ערך פנימי. whatsapp-webhook/voice-reply.ts')
on conflict (key) do update set description = excluded.description;

insert into public.pricing_config (key, value, description)
values ('gabriela_voice_daily_global_cap', 1000,
        'תשובות קוליות של גבריאלה לכל הפלטפורמה ביום (שעון ישראל). מעליה הכול בכתב, והתראה אחת למנהלי הפלטפורמה. whatsapp-webhook/voice-reply.ts')
on conflict (key) do update set description = excluded.description;

create index if not exists whatsapp_messages_voice_out_idx
  on public.whatsapp_messages (created_at)
  where direction = 'out' and msg_type = 'voice';

select public.crm_update_propose(
  'gabriela-voice-reply',
  'גבריאלה עונה בקול',
  E'שלחת לגבריאלה הודעה קולית? היא תענה לך בהודעה קולית.\n\n• תשובה עם קישור, טלפון או רשימה ארוכה תגיע בכתב, כמו היום\n• מעדיף/ה רק טקסט? לכתוב לה "תעני לי רק בכתב". אפשר לחזור לקול בכל זמן\n• היא פונה אלייך בלשון זכר או נקבה לפי הפרופיל, ואפשר לבקש ממנה לשנות',
  'all',
  null);
