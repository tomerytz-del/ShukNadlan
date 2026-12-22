#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""שכונת מודעת לוח מהרחוב (listing_street_hood_id): מה שהפונקציה עצמה עושה.

    python3 scripts/listing_street_hood_test.py

הפונקציה נטענת מהמיגרציה כמו שהיא, מול טבלת עסקאות מינימלית ו-street_name_key קטנה.
ואחריה הטריגר listing_inventory_set_hood: אותה שכונה כמו קודם, בלי חישוב על insert שמתנגש.
בודקת: רוב מובהק מכריע, רחוב שחוצה שכונות או עם מעט עסקאות אינו מנחש, עסקה של כמה
שכונות אינה נספרת, מספר בית ועיר אחרת.
"""

import os
import subprocess
import sys
from pathlib import Path

MIG = Path(__file__).resolve().parents[1] / "supabase/migrations/20280225090000_listing_hood_from_street.sql"
# הגוף העדכני של listing_inventory_hood_id ושל הטריגר listing_inventory_set_hood
COST = MIG.with_name("20280521090000_listing_hood_trigger_cost.sql")
DB = os.environ.get("LISTING_STREET_HOOD_DB", "listing_street_hood_test")
A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"


def psql(sql_text):
    return subprocess.check_output(
        ["psql", "-X", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", DB, "-c", sql_text],
        env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
        text=True, stderr=subprocess.STDOUT,
    ).strip()


def expect(got, want, what):
    if got != want:
        sys.exit(f"{what}: {got!r} (ציפינו {want!r})")


def deals(city, street, hoods, n=1):
    arr = "array[" + ", ".join(f"'{h}'::uuid" for h in hoods) + "]"
    for _ in range(n):
        psql(f"insert into public.market_deals_official (city, street, neighborhood_ids) "
             f"values ('{city}', '{street}', {arr})")


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    psql("""
      create table public.market_deals_official (city text, street text, neighborhood_ids uuid[]);
      create function public.street_name_key(p text) returns text language sql immutable strict as $$ select btrim(p) $$;
      create table public.scraped_leads (id uuid primary key, neighborhood_id uuid);
      create function public.neighborhood_ids_for(p_city text, p_name text) returns uuid[] language sql stable as $$
        select case when p_name = 'שכונה בטקסט' then array['bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid]
                    when p_name = 'משותף' then array['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid]
                    else '{}'::uuid[] end $$;
    """)
    text = MIG.read_text(encoding="utf-8")
    a = text.index("create or replace function public.listing_street_hood_id")
    psql(text[a:text.index("revoke all on function public.listing_street_hood_id")])
    b = text.index("create or replace function public.listing_inventory_hood_id")
    psql(text[b:text.index("revoke all on function public.listing_inventory_hood_id")])

    deals("עפולה", "חורש", [A], 5)                 # כולן באותה שכונה
    deals("עפולה", "מעורב", [A], 3)
    deals("עפולה", "מעורב", [B], 2)                # 60%: אין רוב מובהק
    deals("עפולה", "קצר", [A], 2)                  # שתי עסקאות: מעט מדי
    deals("עפולה", "חוצה", [A, B], 6)              # עסקאות של כמה שכונות אינן נספרות
    deals("עפולה", "כמעט", [A], 4)
    deals("עפולה", "כמעט", [B], 1)                 # 80% בדיוק: עובר
    deals("חיפה", "חורש", [B], 5)

    def street(city, s):
        v = psql(f"select coalesce(public.listing_street_hood_id('{city}', {s})::text, 'null')")
        return {A: "A", B: "B"}.get(v, v)

    expect(street("עפולה", "'חורש'"), "A", "רחוב באותה שכונה")
    expect(street("עפולה", "'חורש 12'"), "A", "מספר בית אינו חלק מהרחוב")
    expect(street("עפולה", "'מעורב'"), "null", "רחוב שחוצה שכונות אינו מנחש")
    expect(street("עפולה", "'קצר'"), "null", "פחות משלוש עסקאות")
    expect(street("עפולה", "'חוצה'"), "null", "עסקה של כמה שכונות אינה נספרת")
    expect(street("עפולה", "'כמעט'"), "A", "80% עובר")
    expect(street("חיפה", "'חורש'"), "B", "עיר אחרת, אותו שם רחוב")
    expect(street("עפולה", "null"), "null", "בלי רחוב")
    expect(street("עפולה", "'  '"), "null", "רחוב ריק")
    expect(street("עפולה", "'לא קיים'"), "null", "רחוב בלי עסקאות")

    # הסדר: טקסט שהתפענח, ואז הליד, ואז הרחוב. שם משותף (כמה שכונות) אינו מכריע ונופל לרחוב.
    psql("insert into public.scraped_leads values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')")

    def hood(text_, lead, st):
        v = psql(f"select coalesce(public.listing_inventory_hood_id('עפולה', {text_}, {lead}, {st})::text, 'null')")
        return {A: "A", B: "B"}.get(v, v)

    expect(hood("'שכונה בטקסט'", "null", "'חורש'"), "B", "טקסט שהתפענח גובר על הרחוב")
    expect(hood("'דרום עפולה'", "null", "'חורש'"), "A", "אזור שלא התפענח: הרחוב מכריע")
    expect(hood("'משותף'", "null", "'חורש'"), "A", "שם משותף אינו מכריע, ונופל לרחוב")
    expect(hood("'דרום עפולה'", "'cccccccc-cccc-cccc-cccc-cccccccccccc'", "'חורש'"), "B", "הליד גובר על הרחוב")
    expect(hood("null", "null", "null"), "null", "בלי טקסט, ליד ורחוב")

    # הגוף ב-plpgsql (20280521090000) נותן אותה תשובה על כל הצירופים, כולל ליד בלי שכונה.
    psql("insert into public.scraped_leads values ('dddddddd-dddd-dddd-dddd-dddddddddddd', null)")
    cases = [(t, l, s)
             for t in ("'שכונה בטקסט'", "'משותף'", "'דרום עפולה'", "null")
             for l in ("null", "'cccccccc-cccc-cccc-cccc-cccccccccccc'", "'dddddddd-dddd-dddd-dddd-dddddddddddd'",
                       "'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'")
             for s in ("'חורש'", "'מעורב'", "null")]
    before = [hood(*c) for c in cases]

    def trigger_run(path):
        """מתקין את הטריגר מהמיגרציה ומריץ זריעה וסנכרון חוזר: השכונות, וכמה חישובים."""
        body = path.read_text(encoding="utf-8")
        c = body.index("create or replace function public.listing_inventory_set_hood")
        psql(body[c:body.index("revoke all on function public.listing_inventory_set_hood")])
        psql("""
          drop table if exists public.listing_inventory;
          create table public.listing_inventory (source text, external_ref text, city text,
            neighborhood text, street text, scraped_lead_id uuid, neighborhood_id uuid,
            unique (source, external_ref));
          create trigger t before insert or update on public.listing_inventory
            for each row execute function public.listing_inventory_set_hood();
        """)
        upsert = """insert into public.listing_inventory (source, external_ref, city, neighborhood, street) values %s
          on conflict (source, external_ref) do update set city = excluded.city,
            neighborhood = coalesce(excluded.neighborhood, public.listing_inventory.neighborhood),
            street = coalesce(excluded.street, public.listing_inventory.street)"""
        psql(upsert % "('yad2','1','עפולה','שכונה בטקסט',null), ('yad2','2','עפולה',null,'חורש'),"
                      "('yad2','3','עפולה',null,'קצר'), ('yad2','4','עפולה',null,'חורש')")
        psql("alter sequence public.hood_calls restart")
        # 1 זהה, 2 עבר עיר, 3 עדיין בלי שכונה, 4 קיבל טקסט, 5 חדש
        psql(upsert % "('yad2','1','עפולה','שכונה בטקסט',null), ('yad2','2','חיפה',null,'חורש'),"
                      "('yad2','3','עפולה',null,'קצר'), ('yad2','4','עפולה','שכונה בטקסט','חורש'),"
                      "('yad2','5','עפולה',null,'חורש')")
        rows = psql("select string_agg(coalesce(left(neighborhood_id::text, 1), '-'), '' order by external_ref) "
                    "from public.listing_inventory")
        return rows, int(psql("select case when is_called then last_value else 0 end from public.hood_calls"))

    # מונה קריאות: neighborhood_ids_for נקראת פעם אחת בכל חישוב שכונה
    psql("""
      create sequence public.hood_calls;
      alter function public.neighborhood_ids_for(text, text) rename to real_ids_for;
      create function public.neighborhood_ids_for(p_city text, p_name text) returns uuid[] language plpgsql volatile as $$
        begin perform nextval('public.hood_calls'); return public.real_ids_for(p_city, p_name); end $$;
    """)
    old_rows, old_calls = trigger_run(MIG)
    text = COST.read_text(encoding="utf-8")
    psql(text[text.index("create or replace function public.listing_inventory_hood_id"):
              text.index("revoke all on function public.listing_inventory_hood_id")])
    expect([hood(*c) for c in cases], before, "listing_inventory_hood_id ב-plpgsql מול הגוף הקודם")
    new_rows, new_calls = trigger_run(COST)
    expect(old_rows, "bb-ba", "השכונות אחרי סנכרון חוזר, הטריגר הקודם")
    expect(new_rows, old_rows, "השכונות אחרי סנכרון חוזר, הטריגר החדש")
    # הקודם: 5 הצעות ועוד 3 עדכונים. החדש: מודעה 5, ו-2, 3, 4 שהשתנו או בלי שכונה.
    expect((old_calls, new_calls), (8, 4), "חישובי שכונה בסנכרון חוזר (לפני, אחרי)")
    print("listing street hood: ok")


if __name__ == "__main__":
    main()
