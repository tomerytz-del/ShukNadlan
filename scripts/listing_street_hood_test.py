#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""שכונת מודעת לוח מהרחוב (listing_street_hood_id): מה שהפונקציה עצמה עושה.

    python3 scripts/listing_street_hood_test.py

הפונקציה נטענת מהמיגרציה כמו שהיא, מול טבלת עסקאות מינימלית ו-street_name_key קטנה.
בודקת: רוב מובהק מכריע, רחוב שחוצה שכונות או עם מעט עסקאות אינו מנחש, עסקה של כמה
שכונות אינה נספרת, מספר בית ועיר אחרת.
"""

import os
import subprocess
import sys
from pathlib import Path

MIG = Path(__file__).resolve().parents[1] / "supabase/migrations/20280224090000_listing_hood_from_street.sql"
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
    print("listing street hood: ok")


if __name__ == "__main__":
    main()
