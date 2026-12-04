#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""הטבת ההשקה פעם אחת לכל רישיון: מחיקה והרשמה מחדש.

    python3 scripts/promo_once_per_license_test.py

דורש Postgres מקומי (psql בנתיב, חיבור ברירת מחדל).
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIG = ROOT / "supabase/migrations/20280103090000_promo_once_per_license.sql"
DB = os.environ.get("PROMO_LICENSE_DB", "promo_license_test")

SETUP = """
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table agency_members (
  id uuid primary key default gen_random_uuid(), agency_id uuid,
  license_number text, tier text not null default 'free', tier_source text,
  tier_selected_at timestamptz, promo_tier text, promo_started_at timestamptz,
  promo_ends_at timestamptz, promo_ended_at timestamptz, promo_notice_1_at timestamptz, promo_notice_2_at timestamptz,
  closed_at timestamptz, erased_at timestamptz
);
create table tier_changes (member_id uuid, agency_id uuid, from_tier text, to_tier text, source text, note text);
"""


def psql(sql, ok=True):
    r = subprocess.run(["psql", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", DB, "-c", sql],
                       capture_output=True, text=True)
    if ok and r.returncode != 0:
        sys.exit("psql failed: " + r.stderr)
    return r


def val(sql):
    return psql(sql).stdout.strip()


failed = 0


def check(name, cond, detail=""):
    global failed
    print(("✓ " if cond else "✗ ") + name + ("" if cond else f" - {detail}"))
    if not cond:
        failed += 1


subprocess.run(["dropdb", "--if-exists", DB], capture_output=True)
subprocess.run(["createdb", DB], check=True)
psql(SETUP)
psql(MIG.read_text(encoding="utf8"))
psql(MIG.read_text(encoding="utf8"))
check("המיגרציה רצה פעמיים", True)


def new_member(lic):
    return val(f"insert into agency_members (license_number) values ({lic}) returning id")


def grant(mid):
    return val(f"select granted || '|' || coalesce(result_tier,'') from grant_launch_promo('{mid}','premium',2)")


def row(mid, col):
    return val(f"select {col} from agency_members where id='{mid}'")


# הרשמה ראשונה: הטבה מלאה
a = new_member("'12-345'")
check("הרשמה ראשונה מקבלת", grant(a) == "true|premium")
check("קריאה שנייה אידמפוטנטית", grant(a).startswith("false"))

# מחיקה באמצע התקופה: ההרשמה החדשה ממשיכה את מה שנותר
psql(f"update agency_members set promo_ends_at = now() + interval '20 days', closed_at = now(), erased_at = now(), tier='free' where id='{a}'")
psql(f"update agency_members set promo_notice_1_at = now() where id='{a}'")
b = new_member("'012345.'")  # אותו רישיון: אפס מוביל ונקודה
check("נמחק באמצע: ממשיך את התקופה", grant(b) == "true|premium")
check("הסיום זהה לשורה הקודמת", row(b, f"promo_ends_at = (select promo_ends_at from agency_members where id='{a}')") == "t")
check("תחילת התקופה נשמרת", row(b, f"promo_started_at = (select promo_started_at from agency_members where id='{a}')") == "t")
check("מסלול Elite בתוקף", row(b, "tier") == "premium" and row(b, "tier_source") == "launch_promo")

check("ההתראה שכבר נשלחה לא נשלחת שוב", row(b, "promo_notice_1_at") != "")

# רישיון אחר לא מושפע
c = new_member("'99999'")
check("רישיון אחר מקבל תקופה מלאה", grant(c) == "true|premium"
      and val(f"select promo_ends_at > now() + interval '50 days' from agency_members where id='{c}'") == "t")

# מחיקה אחרי שההטבה פגה: לא מקבל
psql(f"update agency_members set promo_ends_at = now() - interval '3 days', promo_ended_at = now() - interval '3 days', closed_at = now(), erased_at = now(), tier='free' where id='{a}'")
psql(f"update agency_members set promo_ends_at = now() - interval '3 days', closed_at = now(), erased_at = now(), tier='free' where id='{b}'")
d = new_member("'12 345'")
check("אחרי שההטבה פגה: לא מוענקת", grant(d).startswith("false"))
check("נרשם כהטבה שפגה ולא כ'טרם הצטרף'",
      row(d, "tier") == "free" and row(d, "tier_source") == "promo_expired" and row(d, "promo_ended_at") != "")
check("הקריאה החוזרת נשארת מסורבת", grant(d).startswith("false"))

# שורה פעילה אחרת עם אותו רישיון אינה שורה שנמחקה
psql("update agency_members set closed_at = null, erased_at = null where license_number in ('12-345','12345')")
e = new_member("'12345'")
check("שורה פעילה אחרת אינה חוסמת", grant(e) == "true|premium")

# בלי רישיון: מקבל (אין לפי מה לזהות)
f = new_member("null")
check("בלי רישיון מקבל תקופה מלאה", grant(f) == "true|premium")

fn = lambda role: val(f"select has_function_privilege('{role}','grant_launch_promo(uuid,text,int)','execute')")
check("רק service_role מריץ", fn("service_role") == "t" and fn("anon") == "f" and fn("authenticated") == "f")

subprocess.run(["dropdb", "--if-exists", DB], capture_output=True)
if failed:
    sys.exit(f"נכשלו {failed}")
print("\n✓ הטבה פעם אחת לכל רישיון: כל הבדיקות עברו")
