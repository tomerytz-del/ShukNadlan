-- שלב 4 בהפקת חבילת הסיורים: שדרוג ובקרה (18.12.2026). docs/virtual-tour-360.md, "שדרוג ובקרה".
--
-- אחרי הצילום (captured) העובד מבקש מ-tour-package לשדרג כל פנורמה ב-gpt-image-2 (upgrading), מודד
-- בכל תוצאה כמה מהקווים יושבים על קווי הרינדור, מנסה פעם נוספת עם עובדות מהמודל כשהציון נמוך, ומדווח
-- (upgraded). לכל נקודה נשמר ב-upgrade: הציון, כמה ניסיונות, איזה ניסיון נבחר, והאם היא ממתינה לבדיקה
-- ידנית. שום פנורמה אינה עולה לסיור בלי בדיקה (שלב 7).
--
-- הקבצים המשודרגים ב-pkg/<property_id>/up/<job_id>/<shot>.jpg (ניסיון ראשון) ו-<shot>-2.jpg (שני).

alter table public.tour_package_jobs add column if not exists upgrade jsonb;
alter table public.tour_package_jobs add column if not exists upgraded_at timestamptz;
-- העיר שממנה Plan3D צייר את הנוף בגולמיות (job_data), כדי שהשדרוג יבקש אותו נוף בלי לחפש שוב
alter table public.tour_package_jobs add column if not exists city text;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'tour_package_jobs_status_check'
             and pg_get_constraintdef(oid) not like '%upgraded%') then
    alter table public.tour_package_jobs drop constraint tour_package_jobs_status_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tour_package_jobs_status_check') then
    alter table public.tour_package_jobs add constraint tour_package_jobs_status_check
      check (status in ('queued', 'capturing', 'captured', 'upgrading', 'upgraded', 'failed'));
  end if;
end $$;

-- עבודה פעילה אחת לדגם, גם בזמן השדרוג: עבודה חדשה לא תצלם מעל עבודה שעוד משדרגת
do $$
begin
  if exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'tour_package_jobs_one_active'
             and indexdef not like '%upgrading%') then
    drop index public.tour_package_jobs_one_active;
  end if;
end $$;
create unique index if not exists tour_package_jobs_one_active
  on public.tour_package_jobs (plan_model_id) where status in ('queued', 'capturing', 'upgrading');

comment on column public.tour_package_jobs.upgrade is
  'שלב 4: לכל נקודה {score, attempts, pick, review}. pick 0 = אין תמונה. נכתב רק מ-tour-package (upgraded).';
