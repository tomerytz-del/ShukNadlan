#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""הבדיקה של check_function_security.py נבדקת בעצמה.

בלי זה רגרסיה בפענוח הייתה עוברת ירוק על הריפו: אחרי 20280524090000 אין
בהיסטוריה אף הפרה, ולכן הרצה על הריפו עוברת גם כשהבדיקה שבורה.
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_function_security as chk  # noqa: E402

DEF = ("create or replace function public.f(p_a uuid, p_b text default null)\n"
       "returns int language sql stable security definer set search_path = '' as $$\n"
       "  select 1 -- security invoker בתוך הגוף אינו נספר\n$$;\n")
INV = ("create or replace function public.f(p_a uuid, p_b text default null)\n"
       "returns int language sql stable security invoker set search_path = '' as $$ select 1 $$;\n")
PLAIN = ("create or replace function public.f(p_a uuid, p_b text)\n"
         "returns int as $f$ select 1 $f$ language sql;\n")
TRAILER = ("create or replace function public.f(p_a uuid, p_b text)\n"
           "returns int as $$ begin return 1; end $$ language plpgsql security definer;\n")
ALTER_DEF = "alter function public.f(uuid, text) security definer;\n"
ALTER_INV = "alter function public.f(uuid, text) security invoker;\n"
OTHER = ("create or replace function public.f(p_a integer)\n"
         "returns int language sql as $$ select 1 $$;\n")
OPT = "-- function-security: public.f invoker\n"

CASES = [
    ("definer ואז העתקה עם invoker נחסם", 1, [INV + ALTER_DEF, INV]),
    ("בלי שום הצהרה הוא invoker, ונחסם", 1, [DEF, PLAIN]),
    ("definer שנשמר בהעתקה עובר", 0, [INV + ALTER_DEF, DEF]),
    ("alter definer באותו קובץ אחרי ההעתקה עובר", 0, [DEF, INV + ALTER_DEF]),
    ("תיקון במיגרציה מאוחרת יותר עובר", 0, [DEF, INV, ALTER_DEF]),
    ("security definer אחרי הגוף נספר", 1, [TRAILER, PLAIN]),
    ("invoker מלכתחילה עובר", 0, [INV, PLAIN]),
    ("מעבר מסומן ל-invoker עובר", 0, [DEF, OPT + INV]),
    ("alter invoker מפורש בלי create אינו נחסם", 0, [DEF, ALTER_INV]),
    ("overload אחר אינו נוגע", 0, [DEF, OTHER]),
    ("security invoker בהערה אינו נספר", 1, [DEF, "-- security definer\n" + PLAIN]),
]


def run(files):
    with tempfile.TemporaryDirectory() as root:
        mig = os.path.join(root, "supabase", "migrations")
        os.makedirs(mig)
        for i, sql in enumerate(files):
            open(os.path.join(mig, f"2028010{i}000000_x.sql"), "w", encoding="utf-8").write(sql)
        devnull = open(os.devnull, "w")
        old, sys.stdout = sys.stdout, devnull
        try:
            return chk.main(root)
        finally:
            sys.stdout = old
            devnull.close()


def main():
    bad = 0
    for name, want, files in CASES:
        got = run(files)
        ok = got == want
        bad += not ok
        print(("✓ " if ok else "✗ ") + name + ("" if ok else f" (קיבלנו {got}, ציפינו {want})"))
    print("נכשלו %d" % bad if bad else "כל %d המקרים עברו" % len(CASES))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
