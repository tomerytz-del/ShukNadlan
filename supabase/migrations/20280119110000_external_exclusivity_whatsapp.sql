-- בלעדיות חיצונית בוואטסאפ (PR 3): הקובץ מגיע לפני שנבחר הנכס, ולכן שורת 'staged' בלי property_id.
-- שורה כזו אינה חיה: אינה נספרת ככפילות ואינה בתור של מנהל/ת הפלטפורמה, ואינה נבחרת לצירוף אחרי יום.
-- היא נמחקת (עם הקובץ) כשהסוכן/ת שולח/ת קובץ נוסף אחרי יום (stageExternalFile ב-_shared/external-agreement-run.ts); אין ניקוי מתוזמן. אידמפוטנטית.

alter table public.agreement_uploads alter column property_id drop not null;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'agreement_uploads_status_check'
               and conrelid = 'public.agreement_uploads'::regclass
               and pg_get_constraintdef(oid) not like '%staged%') then
    alter table public.agreement_uploads drop constraint agreement_uploads_status_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agreement_uploads_status_check'
                   and conrelid = 'public.agreement_uploads'::regclass) then
    alter table public.agreement_uploads
      add constraint agreement_uploads_status_check
      check (status in ('staged', 'analyzing', 'auto_approved', 'approved', 'needs_review', 'rejected', 'revoked', 'failed'));
  end if;
  -- רק 'staged' רשאית להיות בלי נכס
  if not exists (select 1 from pg_constraint where conname = 'agreement_uploads_property_required') then
    alter table public.agreement_uploads
      add constraint agreement_uploads_property_required check (status = 'staged' or property_id is not null);
  end if;
end $$;

create index if not exists agreement_uploads_staged_idx
  on public.agreement_uploads (agent_id, created_at desc) where status = 'staged';

-- סוג ההתראה external_exclusivity (נוסף ב-20280119090000) במחזור ההתראות: קבוצת "מערכת ומנטור",
-- כמו exclusivity_taken. notif_cadence_test.mjs דורש את זה גם ב-_shared/notif-cadence.ts וב-crm-settings.js.
insert into public.notif_cadence_group_map (notif_type, cadence_group) values
  ('external_exclusivity', 'system_mentor')
on conflict (notif_type) do nothing;
