#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ההיצע בלוחות (listing_supply_stats): סיווג, סף, רבעונים, אחוזון וירידות מחיר.

    python3 scripts/listing_supply_test.py
"""

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIG = ROOT / "supabase/migrations/20271120110000_cma_board_supply.sql"
# מקור פייסבוק (#1338) נכנס למלאי אחרי הבריכה המקורית, והבריכה מוחלפת כאן.
POOL_FIX = ROOT / "supabase/migrations/20271121120000_facebook_listing_inventory.sql"
HOOD_MIG = ROOT / "supabase/migrations/20271225090000_listing_inventory_neighborhood.sql"
DB = os.environ.get("LISTING_SUPPLY_DB", "listing_supply_test")
CITY_ID = "11111111-1111-1111-1111-111111111111"

SETUP = f"""
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table public.app_config (key text primary key, value text not null);
create table public.listing_inventory (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  external_ref text not null,
  city text not null,
  city_id uuid,
  deal_type text,
  property_type text,
  rooms numeric,
  price numeric,
  neighborhood text,
  scraped_lead_id uuid,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  removed_at timestamptz
);
create table public.listing_inventory_price_history (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listing_inventory(id) on delete cascade,
  old_price numeric not null,
  new_price numeric not null,
  changed_at timestamptz not null default now()
);
create function public.board_dup_hidden(p_dup boolean, p_id uuid, p_seen timestamptz, p_match jsonb)
returns boolean language sql immutable as $$ select coalesce(p_dup, false) $$;
create table public.neighborhoods (id uuid primary key, name text not null);
create table public.scraped_leads (id uuid primary key, neighborhood_id uuid);
create table public.properties (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid, agency_id uuid, status text, city text, deal_type text,
  property_type text, rooms numeric, price numeric, price_unit text, price_total numeric,
  neighborhood_id uuid
);
-- המפענח האמיתי (שמות וכינויים) נבדק בנפרד; כאן שם מדויק בלבד, וכפל שמות = null.
create function public.neighborhood_ids_for(p_city text, p_name text) returns uuid[] language sql stable as $$
  select case when count(*) = 0 then null else array_agg(id) end
    from public.neighborhoods where name = replace(btrim(p_name), 'שכונת ', '')
$$;
-- הקורא/ת נקבע בהגדרת סשן, כדי לבדוק את ההרשאה בלי auth.
create function public.current_agent_id() returns uuid language sql stable as $$
  select nullif(current_setting('test.agent', true), '')::uuid $$;
create function public.current_agency_id() returns uuid language sql stable as $$
  select nullif(current_setting('test.agency', true), '')::uuid $$;
create function public.current_member_role() returns text language sql stable as $$
  select nullif(current_setting('test.role', true), '') $$;
create function public.city_id_for_name(p_name text) returns uuid language sql stable as $$
  select case when btrim(p_name) = 'עפולה' then '{CITY_ID}'::uuid end
$$;
"""


def psql(sql_text=None, db=DB):
    return subprocess.check_output(
        ["psql", "-X", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", db, "-c", sql_text],
        env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
        text=True, stderr=subprocess.STDOUT,
    ).strip()


def fail(msg):
    sys.exit(msg)


def expect(got, want, what):
    if got != want:
        fail(f"{what}: {got} (ציפינו {want})")


def add(n, ptype, rooms, price, deal="sale", source="yad2", city="עפולה", removed=False):
    ptype = ptype.replace("'", "''")
    psql(f"""
      insert into public.listing_inventory
        (source, external_ref, city, city_id, deal_type, property_type, rooms, price, removed_at)
      select '{source}', 'ref-' || gen_random_uuid(), '{city}', public.city_id_for_name('{city}'),
             '{deal}', '{ptype}', {rooms}, {price} + g * 0, {"now()" if removed else "null"}
        from generate_series(1, {n}) g
    """)


def stats(ptype, rooms, price, deal="sale", city="עפולה"):
    return f"public.listing_supply_stats('{city}', '{deal}', '{ptype}', {rooms}, {price})"


A1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"
A2 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2"
OFFICE = "33333333-3333-3333-3333-333333333333"


def as_caller(agent, agency, role, sql):
    return psql(f"""
      set test.agent = '{agent}'; set test.agency = '{agency}'; set test.role = '{role}';
      {sql}
    """)


def rpc_for_the_agent_only():
    """properties_board_supply: רק נכס פעיל, ורק של הסוכן/ת או של המשרד שמנהלים."""
    psql(f"""
      insert into public.properties (id, agent_id, agency_id, status, city, deal_type, property_type, rooms, price) values
        ('00000000-0000-0000-0000-000000000001', '{A1}', '{OFFICE}', 'active',      'עפולה', 'sale', 'דירה', 4, 1200000),
        ('00000000-0000-0000-0000-000000000002', '{A1}', '{OFFICE}', 'unpublished', 'עפולה', 'sale', 'דירה', 4, 1200000),
        ('00000000-0000-0000-0000-000000000003', '{A2}', '{OFFICE}', 'active',      'עפולה', 'sale', 'דירה', 4, 1300000),
        ('00000000-0000-0000-0000-000000000004', '{A1}', '{OFFICE}', 'active',      'עפולה', 'sale', 'משרדים', 4, 900000);
      -- מחיר למ"ר בלי מחיר כולל: יש רבעונים, אין אחוזון.
      insert into public.properties (id, agent_id, agency_id, status, city, deal_type, property_type, rooms, price, price_unit) values
        ('00000000-0000-0000-0000-000000000005', '{A1}', '{OFFICE}', 'active', 'עפולה', 'sale', 'דירה', 4, 2500, 'sqm');
    """)
    ids = "array(select id from public.properties)"
    keys = "(select coalesce(string_agg(right(k, 1), ',' order by k), '') from jsonb_object_keys(r) k)"
    own = as_caller(A1, OFFICE, "agent",
                    f"select {keys} || '|' || (r->'00000000-0000-0000-0000-000000000001'->>'subject_percentile') "
                    f"from (select public.properties_board_supply({ids}) as r) s")
    # הנכס שלו/ה הפעיל בלבד: לא הטיוטה, לא של הקולגה, ולא המשרד (אין לו השוואה).
    expect(own, "1,5|71", "סוכן/ת רואה רק את הנכסים הפעילים שלו/ה")
    sqm = as_caller(A1, OFFICE, "agent",
                    f"select (r->'00000000-0000-0000-0000-000000000005'->>'status') || '|' || "
                    f"(r->'00000000-0000-0000-0000-000000000005'->>'subject_percentile' is null)::text "
                    f"from (select public.properties_board_supply({ids}) as r) s")
    expect(sqm, "ok|true", "נכס שמחירו למ״ר")
    mgr = as_caller(A2, OFFICE, "manager",
                    f"select {keys} from (select public.properties_board_supply({ids}) as r) s")
    expect(mgr, "1,3,5", "מנהל/ת רואה את נכסי המשרד")
    other = as_caller(A2, "44444444-4444-4444-4444-444444444444", "manager",
                      f"select {keys} from (select public.properties_board_supply({ids}) as r) s")
    expect(other, "3", "מנהל/ת של משרד אחר רואה רק את שלו/ה")
    # בלי קורא/ת מזוהה, ועם תפקיד וסוכנות ריקים: לא נפתח כלום (null-safe).
    nobody = psql(f"select public.properties_board_supply({ids})::text")
    expect(nobody, "{}", "בלי קורא/ת")
    grants = psql("""
      select has_function_privilege('anon', 'public.properties_board_supply(uuid[])', 'execute')::text
          || '|' || has_function_privilege('authenticated', 'public.properties_board_supply(uuid[])', 'execute')::text
    """)
    expect(grants, "false|true", "הרשאת properties_board_supply")


def neighborhood_scope():
    """שכונה (20271225090000): עמודה מפוענחת, וההיצע יורד לשכונה רק כשיש בה מספיק מודעות."""
    H1, H2, LEAD = ("aaaaaaaa-0000-0000-0000-00000000000%d" % n for n in (1, 2, 3))
    psql(f"""
      insert into public.neighborhoods values ('{H1}', 'גבעת המורה'), ('{H2}', 'נווה אחר');
      insert into public.scraped_leads values ('{LEAD}', '{H1}');
    """)

    def put(n, hood, price, source="yad2"):
        text = f"'{hood}'" if hood else "null"
        psql(f"""
          insert into public.listing_inventory
            (source, external_ref, city, deal_type, property_type, rooms, price, neighborhood)
          select '{source}', 'h-' || gen_random_uuid(), 'מגדל העמק', 'sale', 'דירה', 4, {price}, {text}
            from generate_series(1, {n})
        """)

    put(9, "שכונת גבעת המורה", 1000000)   # מתפענח לפי השם, גם עם "שכונת"
    put(6, "נווה אחר", 2000000)            # מתחת לסף
    put(3, "אזור לא מוכר", 3000000)        # לא מתפענח: נשאר בטקסט
    resolved = psql("""
      select string_agg(k, ',' order by k)
        from (select distinct coalesce(neighborhood_id::text, 'null') || ':' || neighborhood as k
                from public.listing_inventory where city = 'מגדל העמק' and source = 'yad2') x
    """)
    expect(resolved, f"{H1}:שכונת גבעת המורה,{H2}:נווה אחר,null:אזור לא מוכר", "פענוח השכונה בטריגר")

    # פוסט פייסבוק בלי טקסט שכונה לוקח אותה מהליד.
    psql(f"""
      insert into public.listing_inventory (source, external_ref, city, deal_type, property_type, rooms, price, scraped_lead_id)
      values ('facebook', 'fb-1', 'מגדל העמק', 'sale', 'דירה', 4, 1000000, '{LEAD}')
    """)
    expect(psql("select neighborhood_id::text from public.listing_inventory where external_ref = 'fb-1'"), H1,
           "שכונה מהליד בפוסט פייסבוק")

    def hood_stats(hood):
        h = f"'{hood}'::uuid" if hood else "null"
        return psql(f"""
          select concat_ws('|', r->>'scope', r->>'neighborhood', r->>'hood_sample', r->>'sample', r->>'median_price')
            from (select public.listing_supply_stats('מגדל העמק', 'sale', 'דירה', 4, 1000000, {h}) as r) s
        """)

    expect(hood_stats(H1), "neighborhood|גבעת המורה|9|9|1000000", "ההיצע בשכונה (מעל הסף, בלי פייסבוק)")
    expect(hood_stats(H2), "city|נווה אחר|6|18|1500000", "שכונה מתחת לסף חוזרת לעיר ואומרת כמה היו")
    expect(hood_stats(None), "18|1500000", "עיר בלי שכונה")
    expect(psql("""
      select (r ? 'scope')::text from (select public.listing_supply_stats('מגדל העמק', 'sale', 'דירה', 4, 1000000) as r) s
    """), "false", "בלי שכונה אין scope")


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    psql(SETUP)
    # רק שתי הפונקציות של ההיצע. cma_report_finish צריכה את כל סכימת הדוח,
    # והיא נבדקת בהחלת המיגרציות על העתק הפרודקשן.
    src = MIG.read_text(encoding="utf-8")
    part = src[src.index("create or replace function public.board_listing_kind"):
               src.index("create or replace function public.cma_report_finish")]
    part += src[src.index("create or replace function public.properties_board_supply"):]
    for _ in range(2):  # אידמפוטנטית
        psql(part)
    # (המיגרציה של השכונה נטענת אחרי תיקון הבריכה של פייסבוק, כמו בצינור.)
    fix = POOL_FIX.read_text(encoding="utf-8")
    start = fix.index("create or replace function public._listing_supply_pool")
    pool_fix = fix[start:fix.index("revoke all on function public._listing_supply_pool", start)]
    for _ in range(2):
        psql(pool_fix)

    hood = HOOD_MIG.read_text(encoding="utf-8")
    hood_part = hood[:hood.index("-- cma_report_finish: העתק מלא")]
    hood_part = hood_part[:hood_part.rindex("-- ----")]
    for _ in range(2):  # אידמפוטנטית
        psql(hood_part)

    # הכתיב של יד2 (רווח אחרי הלוכסן) והכתיב של האתר מסווגים זהה.
    kinds = psql("""
      select string_agg(coalesce(public.board_listing_kind(t), '-'), ',' order by ord)
        from unnest(array['דירה', 'בית פרטי/ קוטג''', 'בית פרטי/קוטג''', 'גג/ פנטהאוז',
                          'גג/פנטהאוז', 'מיני פנטהאוז', 'דירת גן', 'דו משפחתי', 'מגרשים',
                          'קוטג'' טורי', 'סטודיו/ לופט', 'יחידת דיור', 'משרדים',
                          'משק חקלאי/ נחלה', 'בניין מגורים', '', null,
                          'מגרש לבית פרטי', 'דירת גג', 'מחסן עם גג']) with ordinality as u(t, ord)
    """)
    expect(kinds, "unit,house,house,roof,roof,roof,garden,house,land,house,unit,unit,-,-,-,-,-,land,roof,-",
           "סיווג סוגי הנכס")

    leaked = psql("""
      select has_function_privilege('anon', 'public.listing_supply_stats(text,text,text,numeric,numeric,uuid)', 'execute')::text
          || '|' || has_function_privilege('authenticated', 'public.listing_supply_stats(text,text,text,numeric,numeric,uuid)', 'execute')::text
          || '|' || has_function_privilege('service_role', 'public.listing_supply_stats(text,text,text,numeric,numeric,uuid)', 'execute')::text
    """)
    expect(leaked, "false|false|true", "הרשאת listing_supply_stats")

    # מתחת לסף: אין מספרים, רק status ו-sample.
    add(7, "דירה", 4, 1000000)
    few = psql(f"""
      select (r->>'status') || '|' || (r->>'sample') || '|' || (r ? 'median_price')::text
        from (select {stats('דירה', 4, 1200000)} as r) s
    """)
    expect(few, "too_few|7|false", "מתחת לסף")
    expect(psql(f"select {stats('דירה', 4, 1200000)} -> 'boards' ->> 0"), "yad2", "הלוחות שמכסים את העיר")

    # עיר שהמלאי אינו מכסה אינה "0 מודעות": אין השוואה בכלל.
    expect(psql(f"select ({stats('דירה', 4, 1200000, city='נתניה')} is null)::text"), "true",
           "עיר שלא נסרקת")
    # צילום שהפסיק להגיע (5 ימים) אינו "כרגע".
    add(9, "דירה", 3, 700000, city="בית שאן")
    psql("update public.listing_inventory set last_seen_at = now() - interval '5 days' where city = 'בית שאן'")
    expect(psql(f"select ({stats('דירה', 3, 700000, city='בית שאן')} is null)::text"), "true", "צילום ישן")
    psql("update public.listing_inventory set last_seen_at = now() - interval '2 days' where city = 'בית שאן'")
    expect(psql(f"select {stats('דירה', 3, 700000, city='בית שאן')} ->> 'status'"), "ok", "צילום מלפני יומיים")

    # 11 דירות 4 חדרים: 7 ב-1,000,000, ועוד 1.1 / 1.2 / 1.3 / 1.4 מיליון.
    for price in (1100000, 1200000, 1300000, 1400000):
        add(1, "דירה", 4, price)
    # מה שלא נספר: חדרים רחוקים, שכירות, עיר אחרת, סוג אחר, מודעה שירדה,
    # ומחירים שאינם סבירים.
    add(5, "דירה", 5, 1500000)
    add(5, "דירה", 4, 4000, deal="rent")
    add(5, "דירה", 4, 900000, city="חיפה")
    add(5, "גג/ פנטהאוז", 4, 2500000)
    add(5, "דירה", 4, 800000, removed=True)
    add(2, "דירה", 4, 5000)
    add(1, "דירה", 4, "'NaN'::numeric")
    # 4.5 חדרים בתוך הטווח.
    add(1, "דירה", 4.5, 1500000)

    # תחילת מעקב ירידות המחיר מוצמדת להיום: בלי זה ברירת המחדל של הפונקציה (19.11.2026, 17:00)
    # הייתה מגיעה לשבוע, ובדיקה שמצפה ל"אין חלון ירידות" נכשלה מאותה שעה על כל ריצה, גם על main.
    psql("insert into public.app_config (key, value) values ('listing_price_history_since', now()::text) "
         "on conflict (key) do update set value = excluded.value")
    ok = psql(f"""
      select concat_ws('|', r->>'status', r->>'sample', r->>'median_price', r->>'p25_price',
                       r->>'p75_price', r->>'min_price', r->>'max_price',
                       r->>'subject_percentile', r->>'cheaper_count',
                       r->'sources'->>'yad2', r->'sources'->>'madlan',
                       (r->'price_drops' is null or jsonb_typeof(r->'price_drops') = 'null')::text)
        from (select {stats('דירה', 4, 1200000)} as r) s
    """)
    # 12 מודעות: 7x1.0, 1.1, 1.2, 1.3, 1.4, 1.5. זולות מ-1.2: 8, שוויון: 1 -> (8+0.5)/12 = 71%.
    expect(ok, "ok|12|1000000|1000000|1225000|1000000|1500000|71|8|12|0|true", "מעל הסף")

    # הנכס עצמו בכתיב של האתר, המודעות בכתיב של יד2.
    add(8, "בית פרטי/ קוטג'", 5, 2000000)
    house = psql(f"""
      select (r->>'status') || '|' || (r->>'sample') || '|' || (r->>'kind')
        from (select {stats("בית פרטי/קוטג''", 5, 2100000)} as r) s
    """)
    expect(house, "ok|8|house", "בית בשני הכתיבים")

    # בלי חדרים, סוג מסחרי, או בלי עיר: אין השוואה.
    nulls = psql(f"""
      select ({stats('דירה', 'null', 1200000)} is null)::text
          || '|' || ({stats('משרדים', 4, 1200000)} is null)::text
          || '|' || (public.listing_supply_stats(null, 'sale', 'דירה', 4, 1) is null)::text
          || '|' || (public.listing_supply_stats('עפולה', 'lease', 'דירה', 4, 1) is null)::text
    """)
    expect(nulls, "true|true|true|true", "קלט שאין לו השוואה")

    # בלי מחיר לנכס: יש רבעונים, אין אחוזון.
    nopr = psql(f"""
      select (r->>'median_price') || '|' || (r->>'subject_percentile' is null)::text
        from (select {stats('דירה', 4, 'null')} as r) s
    """)
    expect(nopr, "1000000|true", "בלי מחיר לנכס")
    # מחיר למ"ר (2,500) אינו מחיר כולל: רבעונים כן, אחוזון לא.
    expect(psql(f"""
      select (r->>'status') || '|' || (r->>'subject_percentile' is null)::text
        from (select {stats('דירה', 4, 2500)} as r) s
    """), "ok|true", "מחיר למ״ר בלי אחוזון")

    # ירידות מחיר נטו: שתי מודעות ירדו (5% ו-10%), אחת עלתה, אחת "ירדה" ב-90%
    # (טעות), ואחת ירדה ואז עלתה מעל המחיר שהיה בתחילת החלון.
    psql("""
      with l as (
        select id, row_number() over (order by price, id) rn
          from public.listing_inventory
         where city = 'עפולה' and deal_type = 'sale' and property_type = 'דירה'
           and rooms = 4 and removed_at is null and price = 1000000
      )
      insert into public.listing_inventory_price_history (listing_id, old_price, new_price)
      select id, case rn when 1 then 1052632 when 2 then 1111111 when 3 then 900000 else 10000000 end,
             1000000
        from l where rn <= 4;
      with l as (
        select id, row_number() over (order by price, id) rn
          from public.listing_inventory
         where city = 'עפולה' and deal_type = 'sale' and property_type = 'דירה'
           and rooms = 4 and removed_at is null and price = 1000000
      )
      insert into public.listing_inventory_price_history (listing_id, old_price, new_price, changed_at)
      select id, 990000, 950000, now() - interval '2 days' from l where rn = 5
      union all
      select id, 950000, 1000000, now() - interval '1 day' from l where rn = 5;
    """)
    # ירידות מוצגות רק אחרי 7 ימי מעקב: שלושה ימים - אין, עשרה - יש.
    psql("insert into public.app_config (key, value) values "
         "('listing_price_history_since', (now() - interval '3 days')::text) "
         "on conflict (key) do update set value = excluded.value")
    expect(psql(f"""
      select coalesce((r->'price_drops'->>'listings'), 'none')
        from (select {stats('דירה', 4, 1200000)} as r) s
    """), "none", "ירידות לפני שבוע של מעקב")
    psql("update public.app_config set value = (now() - interval '10 days')::text "
         "where key = 'listing_price_history_since'")
    drops = psql(f"""
      select concat_ws('|', r->'price_drops'->>'listings', r->'price_drops'->>'share_pct',
                       r->'price_drops'->>'median_drop_pct', r->'price_drops'->>'window_days')
        from (select {stats('דירה', 4, 1200000)} as r) s
    """)
    # 2 מתוך 12 = 17%. הירידות 5% ו-10%, חציון 7.5.
    expect(drops, "2|17|7.5|10", "ירידות מחיר")

    rpc_for_the_agent_only()

    # פוסט מפייסבוק במלאי אינו מודעת לוח: לא נספר בהיצע ולא ברשימת הלוחות.
    add(6, "דירה", 4, 1000000, source="facebook")
    expect(psql(f"select ({stats('דירה', 4, 1200000)} ->> 'sample') || '|' || ({stats('דירה', 4, 1200000)} -> 'boards')::text"),
           '12|["yad2"]', "פוסט פייסבוק לא נספר בהיצע בלוחות")

    # מודעה שסומנה כאותו נכס בלוח השני נספרת פעם אחת, כשהעמודה קיימת (#1330).
    psql("""
      alter table public.listing_inventory add column is_duplicate boolean not null default false;
      alter table public.listing_inventory add column duplicate_match jsonb;
      update public.listing_inventory set is_duplicate = true
       where id in (select id from public.listing_inventory
                     where city = 'עפולה' and deal_type = 'sale' and property_type = 'דירה'
                       and rooms = 4 and removed_at is null and price = 1000000 limit 2);
    """)
    expect(psql(f"select {stats('דירה', 4, 1200000)} ->> 'sample'"), "10", "is_duplicate לא נספר")

    neighborhood_scope()

    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    print("listing supply: ok")


if __name__ == "__main__":
    main()
