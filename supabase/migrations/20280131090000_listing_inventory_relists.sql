-- א9: יומן מחזורים של מודעה שחזרה לשוק (יד2/מדלן).
-- listing_inventory_sync מאפסת removed_at כשמודעה חוזרת לתמונה, וההסרה הקודמת
-- נדרסת: אי אפשר לדעת שמודעה ירדה ועלתה שלוש פעמים (סימן לבעלים שמתקשה למכור,
-- או למתווך שמרענן מודעה). שורה אחת לכל חזרה, בלי טלפון ובלי שם.

create table if not exists public.listing_inventory_relists (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.listing_inventory(id) on delete cascade,
  source       text not null check (source in ('yad2', 'madlan')),
  city         text not null check (char_length(city) between 1 and 80),
  deal_type    text check (deal_type is null or deal_type in ('sale', 'rent')),
  removed_at   timestamptz not null,
  returned_at  timestamptz not null default now(),
  price        numeric check (price is null or price > 0)
);
comment on table public.listing_inventory_relists is
  'חזרה של מודעה במלאי יד2/מדלן אחרי שהוסרה: מתי ירדה, מתי חזרה ובאיזה מחיר. שורה לכל חזרה. בלי טלפון ובלי שם. docs/listing-inventory.md';

create index if not exists listing_inventory_relists_listing_idx
  on public.listing_inventory_relists (listing_id, returned_at);
create index if not exists listing_inventory_relists_city_idx
  on public.listing_inventory_relists (source, city, returned_at desc);

alter table public.listing_inventory_relists enable row level security;
revoke all on table public.listing_inventory_relists from public, anon, authenticated;
grant select, insert, update, delete on table public.listing_inventory_relists to service_role;

-- טריגר ולא גוף listing_inventory_sync, מאותה סיבה כמו היסטוריית המחירים:
-- הפונקציה מוחלפת כולה בכל מיגרציה שנוגעת בה.
create or replace function public.listing_inventory_relist_log()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.listing_inventory_relists (
    listing_id, source, city, deal_type, removed_at, price
  ) values (
    new.id, new.source, new.city, new.deal_type, old.removed_at, new.price
  );
  return null;
end $$;
comment on function public.listing_inventory_relist_log() is
  'טריגר: שורה ב-listing_inventory_relists כשמודעה שהוסרה חוזרת. docs/listing-inventory.md';
revoke all on function public.listing_inventory_relist_log() from public, anon, authenticated;
grant execute on function public.listing_inventory_relist_log() to service_role;

drop trigger if exists listing_inventory_relist_trg on public.listing_inventory;
create trigger listing_inventory_relist_trg
  after update of removed_at on public.listing_inventory
  for each row
  -- UPDATE OF נורה גם כשהערך לא השתנה, ולכן התנאי: רק מ"הוסרה" ל"חיה".
  when (old.removed_at is not null and new.removed_at is null)
  execute function public.listing_inventory_relist_log();
