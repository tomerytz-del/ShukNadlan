-- ============================================================================
-- יותר מטלפון אחד ללקוח/ה, והערה לכל טלפון (ב9, סעיף 05/7) - שלב ראשון: לקוחות
--
-- agent_clients.phone נשאר הטלפון הראשי והוא **מקור האמת היחיד** לכפילויות, לקיבוץ
-- לידים ולהתאמות (phone_tail9 בכ-20 מקומות). הטלפונים הנוספים הם מידע לסוכן/ת בלבד:
-- הם אינם משתתפים בזיהוי כפילות, ולכן אין בהם סיכון לשבור כללים קיימים.
--   phone_note    - הערה לטלפון הראשי ("בעל", "אחרי 18:00")
--   extra_phones  - עד 3 אובייקטים {phone, note}
-- הטריגר מנקה: מוריד ריקים וטלפון קצר מ-9 ספרות או זהה לראשי או כפול, חותך הערה ל-40
-- תווים, וחוסם יותר משלושה. אידמפוטנטי.
-- ============================================================================

alter table public.agent_clients
  add column if not exists phone_note text,
  add column if not exists extra_phones jsonb not null default '[]'::jsonb;

create or replace function public.agent_clients_extra_phones_guard()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_seen text[] := array[right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9)];
  e jsonb;
  v_digits text;
  v_key text;
begin
  new.phone_note := nullif(left(btrim(coalesce(new.phone_note, '')), 40), '');
  if new.extra_phones is null or jsonb_typeof(new.extra_phones) <> 'array' then
    new.extra_phones := '[]'::jsonb;
    return new;
  end if;
  for e in select * from jsonb_array_elements(new.extra_phones) loop
    if jsonb_typeof(e) <> 'object' then continue; end if;
    v_digits := regexp_replace(coalesce(e->>'phone', ''), '[^0-9+]', '', 'g');
    v_key := right(regexp_replace(v_digits, '\D', '', 'g'), 9);
    if length(v_key) < 9 or length(v_digits) > 20 or v_key = any (v_seen) then continue; end if;
    v_seen := v_seen || v_key;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'phone', v_digits, 'note', left(btrim(coalesce(e->>'note', '')), 40)));
  end loop;
  if jsonb_array_length(v_out) > 3 then
    raise exception 'client_phones_limit' using errcode = 'P0001';
  end if;
  new.extra_phones := v_out;
  return new;
end $$;

drop trigger if exists agent_clients_extra_phones_guard_trg on public.agent_clients;
create trigger agent_clients_extra_phones_guard_trg
  before insert or update of phone, phone_note, extra_phones on public.agent_clients
  for each row execute function public.agent_clients_extra_phones_guard();

revoke all on function public.agent_clients_extra_phones_guard() from public, anon, authenticated;
grant execute on function public.agent_clients_extra_phones_guard() to service_role;

select public.crm_update_propose('client-extra-phones', 'כמה טלפונים בכרטיס לקוח/ה',
  'בכרטיס לקוח/ה אפשר להוסיף עד שלושה טלפונים נוספים, ולכתוב הערה לכל טלפון ("בעל", "אחרי 18:00"). הטלפון הראשי נשאר זה שמזהה כפילויות והתאמות.',
  'all');
