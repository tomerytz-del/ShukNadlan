-- שיחה חיה עם גבריאלה: 50 דקות ביום לכל הפלטפורמה במקום 200 (החלטת תומר, 27.12.2026).
-- הקרדיטים ב-ElevenLabs הם התקרה האמיתית: 600,000 בחודש ב-Pro הם כ-1,360 דקות, כ-45 ביום, והקול
-- בוואטסאפ והמנטור על אותו חשבון. 200 ביום היו מסיימים אותם תוך שבוע. docs/gabriela-live-crm-plan.md
-- ‏where value = 200: הרצה חוזרת אינה דורסת תקרה שהועלתה בינתיים.
update public.pricing_config set value = 50
 where key = 'gabriela_live_daily_global_minutes' and value = 200;
