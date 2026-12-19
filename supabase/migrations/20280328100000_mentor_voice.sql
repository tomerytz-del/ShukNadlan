-- ---------------------------------------------------------------------------
-- המנטור בקול ב-CRM (docs/mentor-voice-plan.md, docs/coaches.md)
--
-- סוכן/ת לוחץ/ת 🎤 ליד "שליחה" בכרטיס המנטור, שואל/ת בקול, ומקבל/ת את התשובה
-- בטקסט ובקול של ארז (ElevenLabs). ה-Edge Function ‏coach-voice עוברת דרך askCoach
-- כמו coach-ask - אותה הרשאה, אותה מכסה יומית ואותו יומן (coach_questions).
-- רק מנוי חודשי בתשלום (PROFESSIONAL ו-Elite, billing_status = 'active'); הגייט
-- ב-coach-voice (paidSubscriptionOk). המנטור בטקסט נשאר לכל המסלולים.
--
-- 1. coach_questions.channel - 'text' או 'voice'. ‏coach-ask לא כותבת את העמודה
--    (ברירת המחדל), ולכן שאלה מוקלדת לא תלויה בסדר בין המיגרציה לפונקציה.
-- 2. coach_questions.tts_chars - כמה תווים נשלחו להקראה. נכתב **לפני** הקריאה
--    ל-ElevenLabs, ולכן גם ניסיון שנכשל נספר בתקרה - שם הכסף כבר שולם.
-- 3. coach_questions.audio_skipped - למה לא הוקרא (muted, link, too_long,
--    global_cap, voice_failed:tts:<status> ...). null = הוקרא.
-- 4. תקרה יומית לכל הפלטפורמה (שעון ישראל): 500 הקראות (החלטת תומר). מעליה
--    התשובה בטקסט בלבד, והתראה אחת למנהלי הפלטפורמה.
-- 5. טיוטה ל"מה חדש" - תומר מפרסם אחרי ההדלקה (MENTOR_VOICE=on).
--
-- אידמפוטנטית.
-- ---------------------------------------------------------------------------

alter table public.coach_questions
  add column if not exists channel text not null default 'text';
alter table public.coach_questions
  add column if not exists tts_chars int;
alter table public.coach_questions
  add column if not exists audio_skipped text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_questions_channel_check') then
    alter table public.coach_questions
      add constraint coach_questions_channel_check check (channel in ('text', 'voice'));
  end if;
end $$;

comment on column public.coach_questions.channel is
  'text = שאלה מוקלדת (coach-ask, ask_mentor בוואטסאפ); voice = שאלה בקול מה-CRM (coach-voice). docs/mentor-voice-plan.md';
comment on column public.coach_questions.tts_chars is
  'תווים שנשלחו להקראה ב-ElevenLabs. נכתב לפני הקריאה, ולכן נספר בתקרה גם כשנכשל. null = לא נשלח.';
comment on column public.coach_questions.audio_skipped is
  'למה התשובה לא הוקראה (muted, link, too_long, global_cap, voice_failed:<שלב>:<סטטוס>). null = הוקראה או שאלה בטקסט.';

-- הספירה של התקרה הכללית: הקראות של היום
create index if not exists coach_questions_voice_tts_idx
  on public.coach_questions (created_at)
  where channel = 'voice' and tts_chars is not null;

insert into public.pricing_config (key, value, description)
values ('mentor_voice_daily_global_cap', 500,
        'הקראות של המנטור בקול לכל הפלטפורמה ביום (שעון ישראל). מעליה התשובה בטקסט בלבד, והתראה אחת למנהלי הפלטפורמה. coach-voice')
on conflict (key) do update set description = excluded.description;

select public.crm_update_propose(
  'mentor-voice',
  'שואלים את המנטור בקול',
  E'בכרטיס "המנטור שלי" יש עכשיו כפתור 🎤 ליד "שליחה". לוחצים, שואלים בקול, והמנטור עונה בכתב ובקול.\n\n• השאלה נשלחת לבד אחרי רגע של שקט. לחיצה נוספת שולחת מיד, ו-✕ מבטל\n• מעדיפים רק לקרוא? "🔇 בלי קול" ליד התשובה\n• זמין ב-PROFESSIONAL וב-Elite. השאלה בכתב נשארת בכל המסלולים',
  'all',
  null);
