-- כמה זמן מחכים למנטור: עד המילה הראשונה ועד סוף התשובה (askCoach, docs/coaches.md).
-- מספרים בלבד. null = שאלה מלפני המדידה.
alter table public.coach_questions add column if not exists first_ms integer;
alter table public.coach_questions add column if not exists total_ms integer;

comment on column public.coach_questions.first_ms is
  'מהשאלה ועד הטקסט הראשון של התשובה, במילישניות';
comment on column public.coach_questions.total_ms is
  'מהשאלה ועד סוף התשובה, במילישניות';
