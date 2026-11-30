#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""בדיקת הטריגר properties_guard_duplicate מול בעלים (20271211140000), על Postgres מקומי.

    python3 scripts/duplicate_guard_owner_test.py

הפונקציות העוזרות נטענות מהמיגרציות עצמן, והטבלאות הן stub מינימלי.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIG = ROOT / "supabase/migrations"
DB = os.environ.get("DUP_OWNER_DB", "dup_owner_test")
A1, A2 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1", "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2"
M1, M2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2"


def psql(sql, check=True):
    p = subprocess.run(
        ["psql", "-X", "-q", "-tA", "-v", "ON_ERROR_STOP=1", "-d", DB, "-c", sql],
        env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
        text=True, capture_output=True,
    )
    if check and p.returncode:
        sys.exit(p.stderr)
    return p.returncode, (p.stdout + p.stderr).strip()


def func(file, name):
    t = (MIG / file).read_text(encoding="utf-8")
    i = t.index(f"create or replace function public.{name}(")
    j = t.index("$$;", i) + 3
    return t[i:j]


SETUP = """
create table public.agencies (id uuid primary key, name text);
create table public.agency_members (id uuid primary key, display_name text);
create table public.properties (
  id uuid primary key default gen_random_uuid(), status text, agency_id uuid, agent_id uuid,
  city text, street text, house_number text, rooms numeric, floor int, deal_type text,
  unit_label text, size_sqm numeric, category text, listing_number serial, created_at timestamptz default now());
create table public.property_owners (property_id uuid primary key, owner_name text, owner_phone text);
create table public.property_exclusivities (
  id uuid primary key default gen_random_uuid(), dedupe_key text, property_id uuid, agency_id uuid,
  agent_id uuid, released_at timestamptz, ends_on date);
insert into public.agencies values ('%s','משרד א'), ('%s','משרד ב');
insert into public.agency_members values ('%s','סוכן א'), ('%s','סוכן ב');
""" % (A1, A2, M1, M2)


def prop(agency, agent, status="unpublished", unit="null", size=60):
    return psql(
        "insert into public.properties (status, agency_id, agent_id, city, street, house_number, floor, deal_type,"
        f" unit_label, size_sqm, category) values ('{status}', '{agency}', '{agent}', 'עפולה', 'המלאכה', '25', 3, 'rent',"
        f" {unit}, {size}, 'commercial') returning id")[1]


def owner(pid, name=None, phone=None):
    psql(f"insert into public.property_owners values ('{pid}', {repr(name) if name else 'null'}, {repr(phone) if phone else 'null'})"
         .replace("'None'", "null"))


def activate(pid):
    return psql(f"update public.properties set status = 'active' where id = '{pid}'", check=False)


def unit(pid, label):
    psql(f"update public.properties set unit_label = '{label}' where id = '{pid}'")


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    psql("do $$ begin create role anon nologin; exception when others then null; end $$;"
         " do $$ begin create role authenticated nologin; exception when others then null; end $$;"
         " do $$ begin create role service_role nologin; exception when others then null; end $$;")
    psql(SETUP)
    base = "20261126090000_property_status_dedupe_exclusivity.sql"
    for n in ("property_text_key", "property_dedupe_key", "property_owner_key"):
        psql(func(base, n))
    psql(func("20271116133000_property_unit_label.sql", "property_units_conflict"))
    psql((MIG / "20271211140000_duplicate_guard_owner_aware.sql").read_text(encoding="utf-8"))
    psql("create trigger properties_guard_duplicate before insert or update on public.properties"
         " for each row execute function public.properties_guard_duplicate()")

    # אותם זוגות שמות כמו ב-address_unit_test.ts (sameOwnerName): שני המימושים חייבים להסכים
    pairs = [("כהן דוד", "דוד כהן", True), ('ד"ר דוד-כהן', "דוד כהן", True), ("דוד כהן", "דוד משה כהן", True),
             ("דוד", "דוד כהן", False), ("דוד לוי", "דוד כהן", False)]
    for a, b, want in pairs:
        got = psql("select public.owner_names_match(%s, %s)" % ("'" + a.replace("'", "''") + "'", "'" + b.replace("'", "''") + "'"))[1]
        if got != ("t" if want else "f"):
            sys.exit("owner_names_match(%r, %r) = %s" % (a, b, got))
    print("✓ owner_names_match מסכימה עם sameOwnerName")

    existing = prop(A1, M1, "active")
    owner(existing, "דוד כהן")

    def new_unit(owner_name=None, phone=None, unit_label="null", size=60):
        psql("delete from public.property_owners where property_id in (select id from public.properties where agency_id = '%s');"
             " delete from public.properties where agency_id = '%s'" % (A2, A2))
        pid = prop(A2, M2, "unpublished", unit_label, size)
        if owner_name or phone:
            owner(pid, owner_name, phone)
        return pid

    def blocked(pid):
        rc, out = activate(pid)
        return rc != 0 and any(h in out for h in ("duplicate_elsewhere", "unit_required", "duplicate_same_agency"))

    ok = True

    def check(name, cond):
        nonlocal ok
        print(("✓ " if cond else "✗ ") + name)
        ok = ok and cond

    check("בלי בעלים: נשאר חסום", blocked(new_unit()))
    check("בעלים אחר: יחידה אחרת", not blocked(new_unit("משה לוי")))
    check("אותו בעלים בלי מספר: חסום", blocked(new_unit("דוד כהן")))
    check("אותו בעלים (סדר מילים אחר) בלי מספר: חסום", blocked(new_unit("כהן דוד")))
    check("אותו בעלים עם מספר משרד שונה: מותר", not blocked(new_unit("דוד כהן", unit_label="'7'")))
    psql("delete from public.property_owners where property_id in (select id from public.properties where agency_id = '%s');"
         " delete from public.properties where agency_id = '%s'" % (A2, A2))
    unit(existing, "7")
    check("אותו בעלים, אותו מספר משרד: חסום", blocked(new_unit("דוד כהן", unit_label="'7'")))
    check("אותו בעלים, מספר אחר: מותר", not blocked(new_unit("דוד כהן", unit_label="'8'")))
    psql("delete from public.property_owners where property_id in (select id from public.properties where agency_id = '%s');"
         " delete from public.properties where agency_id = '%s'" % (A2, A2))
    psql("update public.properties set unit_label = null where id = '%s'" % existing)
    psql("update public.property_owners set owner_phone = '050-1234567' where property_id = '%s'" % existing)
    psql("delete from public.property_owners where property_id in (select id from public.properties where agency_id = '%s');"
         " delete from public.properties where agency_id = '%s'" % (A2, A2))
    same_office = prop(A1, M2, "unpublished")
    owner(same_office, "אדם אחר לגמרי")
    check("אותו משרד, שם בעלים שונה: עדיין כפילות (שם שונה מפריד רק מול משרד אחר)", blocked(same_office))
    psql("delete from public.property_owners where property_id = '%s'; delete from public.properties where id = '%s'" % (same_office, same_office))
    check("טלפון שונה: יחידה אחרת, גם אם השם זהה", not blocked(new_unit("דוד כהן", "052-9999999")))
    check("אותו טלפון בלי מספר: חסום", blocked(new_unit("מישהו", "0501234567")))
    check("אותו טלפון עם מספר: מותר", not blocked(new_unit("מישהו", "0501234567", unit_label="'9'")))
    sys.exit(0 if ok else 1)


main()
