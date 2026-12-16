-- עבודות ההפקה של חבילת הסיורים (שלב 3, עובד הצילום, 16.12.2026). docs/virtual-tour-360.md,
-- "עובד הצילום".
--
-- עבודה אחת = הפקה אחת מדגם דירה (plan_models) שקשור לנכס. בשלב הזה העבודה מצלמת בלבד:
-- המתכנן (planShots) בוחר נקודות, ו-GitHub Actions מרנדר מכל נקודה פנורמה גולמית בכרום בלי ממשק
-- ומעלה אותה לדלי property-tours תחת pkg/<property_id>/raw/<job_id>/. תיקייה לכל עבודה, כדי
-- שהפקה חדשה לא תדרוס קבצים של חבילה שכבר באוויר. שדרוג (שלב 4) וקריינות (שלב 5) יוסיפו סטטוסים.
--
-- אין חיוב בשלב הזה (רק מנהל/ת פלטפורמה מתחיל/ה עבודה), ולכן אין עמודת סכום.
-- הטבלה פנימית: רק service_role (פונקציית tour-package). הדפדפן אינו קורא ממנה ישירות.

create table if not exists public.tour_package_jobs (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  plan_model_id uuid not null references public.plan_models(id) on delete cascade,
  status text not null default 'queued',
  -- מה המתכנן החזיר בתחילת הצילום: נקודות, תגיות, ושמות חללים שאין אליהם מעבר
  shots jsonb,
  unreached text[],
  -- shot id -> נתיב בדלי, ו-"top" לתוכנית מלמעלה
  files jsonb,
  -- קוד בלבד (raw_capture_failed, no_shots...), לא טקסט שגיאה גולמי: הוא עלול לחשוף כתובות וסודות
  error text,
  attempts integer not null default 0,
  created_by uuid references public.agency_members(id) on delete set null,
  heartbeat_at timestamptz,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tour_package_jobs_status_check') then
    alter table public.tour_package_jobs
      add constraint tour_package_jobs_status_check check (status in ('queued', 'capturing', 'captured', 'failed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tour_package_jobs_error_code') then
    alter table public.tour_package_jobs
      add constraint tour_package_jobs_error_code check (error is null or error ~ '^[a-z0-9_]{1,40}$');
  end if;
end $$;

-- עבודה פעילה אחת לדגם: לחיצה כפולה אינה מפעילה שני עובדים על אותה תיקייה
create unique index if not exists tour_package_jobs_one_active
  on public.tour_package_jobs (plan_model_id) where status in ('queued', 'capturing');
create index if not exists tour_package_jobs_property_idx on public.tour_package_jobs (property_id, created_at desc);

alter table public.tour_package_jobs enable row level security;
revoke all on table public.tour_package_jobs from anon, authenticated;
grant select, insert, update, delete on table public.tour_package_jobs to service_role;

comment on table public.tour_package_jobs is
  'הפקת חבילת סיורים מדגם דירה (docs/virtual-tour-360.md, "עובד הצילום"). נכתבת רק מ-tour-package.';
