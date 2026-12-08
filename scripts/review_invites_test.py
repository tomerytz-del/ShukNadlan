#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""הזמנות לחוות דעת מלקוחות ומבעלי נכסים: האימות, החד-פעמיות והבעלות.

    python3 scripts/review_invites_test.py

דורש Postgres מקומי (psql בנתיב, חיבור ברירת מחדל).
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIG = ROOT / "supabase/migrations/20280102090000_review_invites.sql"
DB = os.environ.get("REVIEW_INVITES_DB", "review_invites_test")
A1 = "a1111111-1111-1111-1111-111111111111"
A2 = "a2222222-2222-2222-2222-222222222222"
U1 = "b1111111-1111-1111-1111-111111111111"
C1 = "c1111111-1111-1111-1111-111111111111"
C2 = "c2222222-2222-2222-2222-222222222222"
P1 = "d1111111-1111-1111-1111-111111111111"
P2 = "d2222222-2222-2222-2222-222222222222"
L1 = "e1111111-1111-1111-1111-111111111111"

SETUP = f"""
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create extension if not exists pgcrypto;

create table agencies (id uuid primary key default gen_random_uuid());
create table agency_members (id uuid primary key, user_id uuid, agency_id uuid, active boolean default true, role text, is_platform_admin boolean default false);
create table notifications (agent_id uuid, type text, title text, body text, related_lead_id uuid, related_review_id uuid);
create table agent_clients (id uuid primary key, agent_id uuid);
create table properties (id uuid primary key, agent_id uuid);
create table leads (id uuid primary key);
create table reviews (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid, agent_id uuid,
  linked_lead_id uuid not null,
  rating int not null, status text not null default 'pending'
);
create unique index reviews_one_per_lead on reviews (linked_lead_id);

insert into agencies (id) values ('99999999-9999-9999-9999-999999999999');
insert into agency_members (id, user_id, agency_id, role) values
  ('{A1}', '{U1}', '99999999-9999-9999-9999-999999999999', 'manager'),
  ('{A2}', null, '99999999-9999-9999-9999-999999999999', 'agent');
insert into agent_clients (id, agent_id) values ('{C1}', '{A1}'), ('{C2}', '{A2}');
insert into properties (id, agent_id) values ('{P1}', '{A1}'), ('{P2}', '{A2}');
insert into leads (id) values ('{L1}');
insert into reviews (agent_id, linked_lead_id, rating) values ('{A1}', '{L1}', 5);
"""


def psql(sql, db=DB, ok=True):
    r = subprocess.run(
        ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", db, "-c", sql],
        capture_output=True, text=True,
    )
    if ok and r.returncode != 0:
        sys.exit("psql failed: " + r.stderr)
    return r


failed = 0


def check(name, cond, detail=""):
    global failed
    print(("✓ " if cond else "✗ ") + name + ("" if cond else f" - {detail}"))
    if not cond:
        failed += 1


def val(sql):
    return psql(sql).stdout.strip()


subprocess.run(["dropdb", "--if-exists", DB], capture_output=True)
subprocess.run(["createdb", DB], check=True)
psql(SETUP)
# פעמיים: המיגרציה אידמפוטנטית
psql(MIG.read_text(encoding="utf8"))
psql(MIG.read_text(encoding="utf8"))
check("המיגרציה רצה פעמיים", True)

core = lambda a, k, s: val(f"select _review_invite_core('{a}','{k}','{s}')::text")
c = core(A1, "client", C1)
check("לקוח/ה של הסוכן/ת מקבל/ת הזמנה", '"status": "ok"' in c, c)
check("בקשה חוזרת מחזירה את אותו קישור", core(A1, "client", C1) == c)
check("לקוח/ה של סוכן/ת אחר/ת נדחה", '"not_found"' in core(A1, "client", C2))
o = core(A1, "owner", P1)
check("נכס של הסוכן/ת מקבל הזמנה", '"status": "ok"' in o, o)
check("נכס של סוכן/ת אחר/ת נדחה", '"not_found"' in core(A1, "owner", P2))
check("סוג לא מוכר נדחה", '"not_found"' in core(A1, "lead", L1))
check("מזהה שאינו קיים נדחה", '"not_found"' in core(A1, "client", "00000000-0000-0000-0000-000000000000"))

inv = val(f"select id from review_invites where client_id='{C1}'")
psql(f"insert into reviews (agent_id, invite_id, rating) values ('{A1}', '{inv}', 4)")
check("ביקורת על הזמנה נכנסת בלי ליד", val(f"select count(*) from reviews where invite_id='{inv}'") == "1")
check("הזמנה שנוצלה מדווחת already_reviewed", '"already_reviewed"' in core(A1, "client", C1))
dup = psql(f"insert into reviews (agent_id, invite_id, rating) values ('{A1}', '{inv}', 3)", ok=False)
check("אי אפשר לכתוב פעמיים על אותה הזמנה", dup.returncode != 0 and "reviews_one_per_invite" in dup.stderr, dup.stderr)
none = psql("insert into reviews (agent_id, rating) values (null, 3)", ok=False)
check("ביקורת בלי ליד ובלי הזמנה נדחית", none.returncode != 0 and "reviews_one_subject_check" in none.stderr, none.stderr)
both = psql(f"insert into reviews (agent_id, linked_lead_id, invite_id, rating) values (null, gen_random_uuid(), '{inv}', 3)", ok=False)
check("ליד והזמנה יחד נדחים", both.returncode != 0, both.stderr)

# אמינות: סימון, ואישור שלא על ידי הסוכן/ת
check("ביקורת על מנהל/ת יחיד/ה ממתינה לפלטפורמה",
      val(f"select needs_platform_review from reviews where invite_id='{inv}'") == "t")
rid = val(f"select id from reviews where invite_id='{inv}'")
selfok = psql(f"set test.uid='{U1}'; update reviews set status='published' where id='{rid}'", ok=False)
check("סוכן/ת לא מאשר/ת ביקורת הזמנה על עצמו/ה", selfok.returncode != 0 and "לא ניתן לאשר" in selfok.stderr, selfok.stderr)
psql(f"set test.uid='{U1}'; update reviews set status='rejected' where id='{rid}'")
check("דחייה מותרת", val(f"select status from reviews where id='{rid}'") == "rejected")
psql(f"update reviews set status='published' where id='{rid}'")
check("מנהל/ת פלטפורמה (בלי חברות על הסוכן/ת) מאשר/ת", val(f"select status from reviews where id='{rid}'") == "published")
core(A2, "owner", P2)
inv2 = val(f"select id from review_invites where property_id='{P2}'")
psql(f"insert into reviews (agency_id, agent_id, invite_id, source_kind, rating) values ('99999999-9999-9999-9999-999999999999','{A2}','{inv2}','owner',5)")
check("יש מנהל/ת אחר/ת: אין צורך בפלטפורמה",
      val(f"select needs_platform_review from reviews where invite_id='{inv2}'") == "f")
check("ביקורת ליד נשארת source_kind=lead", val(f"select source_kind from reviews where linked_lead_id='{L1}'") == "lead")

# נכס שעבר לסוכן/ת אחר/ת: ההזמנה שלא נוצלה עוברת איתו
psql(f"update properties set agent_id='{A2}' where id='{P1}'")
core(A2, "owner", P1)
check("הזמנה שלא נוצלה עוברת לסוכן/ת החדש/ה",
      val(f"select agent_id from review_invites where property_id='{P1}'") == A2)
psql(f"update properties set agent_id='{A1}' where id='{P1}'")

# עטיפת ה-CRM: לפי המשתמש/ת המחובר/ת
wrap = psql(f"set test.uid='{U1}'; select review_invite_create('client','{C2}')::text").stdout
check("העטיפה בודקת בעלות לפי המשתמש/ת", '"not_found"' in wrap, wrap)
wrap2 = psql(f"set test.uid='{U1}'; select review_invite_create('owner','{P1}')::text").stdout
check("העטיפה מחזירה הזמנה לנכס של המשתמש/ת", '"ok"' in wrap2, wrap2)
anon = psql("set test.uid=''; select review_invite_create('owner','" + P1 + "')::text").stdout
check("בלי משתמש/ת מחובר/ת: לא נמצא", '"not_found"' in anon, anon)

# הרשאות
priv = lambda role, obj, prv: val(f"select has_table_privilege('{role}','{obj}','{prv}')")
check("anon ו-authenticated לא נוגעים בטבלת ההזמנות",
      priv("anon", "review_invites", "select") == "f" and priv("authenticated", "review_invites", "select") == "f")
fn = lambda role, f: val(f"select has_function_privilege('{role}','{f}',  'execute')")
check("הליבה סגורה ל-authenticated ול-anon",
      fn("authenticated", "_review_invite_core(uuid,text,uuid)") == "f" and fn("anon", "_review_invite_core(uuid,text,uuid)") == "f")
check("העטיפה פתוחה ל-authenticated בלבד",
      fn("authenticated", "review_invite_create(text,uuid)") == "t" and fn("anon", "review_invite_create(text,uuid)") == "f")

subprocess.run(["dropdb", "--if-exists", DB], capture_output=True)
if failed:
    sys.exit(f"נכשלו {failed}")
print("\n✓ הזמנות לחוות דעת: כל הבדיקות עברו")
