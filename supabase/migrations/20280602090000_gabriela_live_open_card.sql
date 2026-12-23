-- שיחה חיה: "תפתחי לי את הנכס" פותח כרטיס במסך (docs/gabriela-live-crm-plan.md).
-- הדפדפן קורא את הכרטיסים בכל תשובה, ופותח את זה שזמן הפתיחה שלו חדש.
alter table public.gabriela_live_items add column if not exists open_at timestamptz;
comment on column public.gabriela_live_items.open_at is 'מתי גבריאלה פתחה את הכרטיס במסך. null = מוצג בלבד.';
