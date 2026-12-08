-- ============================================================================
-- נכס בלי מחיר נשמר כטיוטה, ואינו עולה לאוויר עד שיש מחיר (6.12.2026).
--
-- גבריאלה (create_property) סירבה לפתוח נכס בלי מחיר, וסוכנים נתקעו באמצע קליטה
-- ("בלי מחיר אני לא יכולה לפתוח אותו"). properties.price הוא not null, ושינוי
-- ל-nullable נוגע בכל קורא של מחיר (חיפוש, CMA, אתר, ייבוא). לכן טיוטה נשמרת עם
-- price = 0 כמציין מקום, והטריגר הזה חוסם העלאה לאוויר כל עוד price <= 0.
--
-- נבדק במסד ב-6.12.2026: אין אף נכס עם price <= 0, ולכן הטריגר אינו פוגע בקיימים.
-- הוא נורה רק במעבר ל-active או בשינוי מחיר של נכס פעיל, ולא בכל עדכון.
-- שם הטריגר מתחיל ב-properties_0_ כדי לרוץ לפני טריגרי ההעלאה (כפילות, בעלות),
-- ולא להתחיל בדיקות יקרות על נכס שלא יעלה ממילא.
-- אידמפוטנטית.
-- ============================================================================

create or replace function public.properties_price_required_to_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active'
     and coalesce(new.price, 0) <= 0
     and (tg_op = 'INSERT'
          or old.status is distinct from 'active'
          or old.price is distinct from new.price)
  then
    raise exception 'כדי לפרסם יש להזין מחיר'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.properties_price_required_to_publish() from public, anon, authenticated;
grant execute on function public.properties_price_required_to_publish() to service_role;

drop trigger if exists properties_0_price_required_to_publish on public.properties;
create trigger properties_0_price_required_to_publish
  before insert or update of status, price on public.properties
  for each row execute function public.properties_price_required_to_publish();

comment on function public.properties_price_required_to_publish() is
  'נכס עם price <= 0 (טיוטה בלי מחיר מגבריאלה) אינו עולה ל-active. הודעת השגיאה נקראת ב-publishErrorText.';
