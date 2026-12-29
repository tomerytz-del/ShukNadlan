-- ---------------------------------------------------------------------------
-- גבריאלה ב-Elite: תקרות יומיות (תומר, 29.12.2026). docs/whatsapp-setup.md, "שימוש הוגן".
--
-- 150 הודעות טקסט וקול ביום, נגד תקלה או שימוש לרעה (המקסימום בפועל ב-60 הימים
-- שלפני כן: 64), ו-50 תשובות קוליות ביום. PROFESSIONAL ללא שינוי: 200/250 הודעות
-- בחודש ו-30 תשובות קוליות ביום. ערכים פנימיים - לא מוצגים באתר ולא בהודעה.
-- בלי השורות הקוד נופל לאותם ערכים, ולכן הסדר מול הפונקציה אינו משנה.
-- on conflict אינו דורס ערך שכבר שונה. אידמפוטנטית.
-- ---------------------------------------------------------------------------

insert into public.pricing_config (key, value, description) values
  ('gabriela_fair_use_daily_premium', 150,
   'שימוש הוגן בעוזרת בוואטסאפ במסלול Elite: הודעות טקסט וקול ליום (שעון ישראל). ערך פנימי - לא מוצג באתר ולא בהודעה. whatsapp-webhook/index.ts'),
  ('gabriela_voice_daily_cap_premium', 50,
   'תשובות קוליות של גבריאלה לסוכן/ת ב-Elite ביום (שעון ישראל). מעליה התשובה בכתב. ערך פנימי. whatsapp-webhook/voice-reply.ts')
on conflict (key) do update set description = excluded.description;

update public.pricing_config
   set description = 'תשובות קוליות של גבריאלה לסוכן/ת ב-PROFESSIONAL ביום (שעון ישראל). מעליה התשובה בכתב. ערך פנימי. ב-Elite: gabriela_voice_daily_cap_premium. whatsapp-webhook/voice-reply.ts'
 where key = 'gabriela_voice_daily_cap';
