-- קובץ שהועלה בכפתור "קובץ" בשיחה החיה עם גבריאלה (docs/gabriela-live-crm-plan.md).
-- אותן טבלאות של הקבצים מוואטסאפ, עם מקור 'crm'. ‏note: מה שגבריאלה יודעת על קובץ שמחכה,
-- בכל משפט בשיחה. בוואטסאפ זה בא בתוך ההודעה עצמה, ולכן שם הוא נשאר ריק.
alter table public.property_import_jobs add column if not exists note text;
alter table public.lead_import_jobs add column if not exists note text;

alter table public.property_import_jobs drop constraint if exists property_import_jobs_source_check;
alter table public.property_import_jobs add constraint property_import_jobs_source_check
  check (source in ('whatsapp', 'email', 'crm'));
alter table public.lead_import_jobs drop constraint if exists lead_import_jobs_source_check;
alter table public.lead_import_jobs add constraint lead_import_jobs_source_check
  check (source in ('whatsapp', 'email', 'crm'));

comment on column public.property_import_jobs.note is 'קובץ מהשיחה החיה שעוד לא טופל: הסיכום לגבריאלה. null = אין מה לומר עליו.';
comment on column public.lead_import_jobs.note is 'קובץ מהשיחה החיה שעוד לא טופל: הסיכום לגבריאלה. null = אין מה לומר עליו.';
