-- ============================================================================
-- המנטור עובר על שיחה של סוכן/ת: התנגדויות ועצות לשיחה הבאה
--
-- אחרי הסיכום (twilio-voice, analyzeCall) המנטור קורא את התמלול שוב עם השיטה של הסוכנים
-- (_shared/call-review.ts) ושומר כאן את הניתוח. נכתב רק בשרת (service_role); הסוכן/ת ומנהל/ת
-- המשרד קוראים אותו דרך ה-RLS הקיים של agent_calls. אין טריגר שנורה מהעמודות האלה
-- (a_agent_calls_to_lead מאזין ל-summary, extracted ו-status בלבד).
-- docs/call-tracking.md, "המנטור עובר על השיחה".
-- ============================================================================
alter table public.agent_calls add column if not exists review       jsonb;
alter table public.agent_calls add column if not exists reviewed_at  timestamptz;
alter table public.agent_calls add column if not exists review_error text;
-- תפיסה: מי שהתחיל ניתוח (אוטומטי או "ניתוח חוזר") כותב כאן בתנאי, כדי ששתי ריצות לא ישלמו על אותה
-- שיחה. ריצה שנקטעה (זמן הריצה של הפונקציה) משתחררת אחרי 5 דקות.
alter table public.agent_calls add column if not exists review_started_at timestamptz;

comment on column public.agent_calls.review is
  'ניתוח המנטור לשיחה: verdict, objections (quote, type, handled, how_handled, suggested_reply), notes (stage, note, suggestion), tips, knowledge_gaps. נכתב ב-_shared/call-review.ts.';
comment on column public.agent_calls.review_error is
  'למה ניתוח המנטור נכשל (בעברית, מוצג בכרטיס עם "ניתוח חוזר"). null כשהניתוח הצליח או לא נוסה.';
