#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""כניסה עם טביעת אצבע: שינוי סיסמה מוחק מפתחות, והפעלה במכשיר חדש מתריעה.

    python3 scripts/passkey_guard_test.py

רץ על Postgres מקומי (PGHOST / PGPORT / PGUSER כרגיל). docs/passkey-login.md
"""
import os
import subprocess
import sys
from pathlib import Path

MIG = Path(__file__).resolve().parents[1] / "supabase/migrations/20280703090000_passkey_guard.sql"
DB = os.environ.get("PASSKEY_DB", "passkey_guard_test")
A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"
B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1"
C = "cccccccc-cccc-cccc-cccc-ccccccccccc1"   # בלי כרטיס סוכן/ת (יזם, בעל/ת מקצוע)

SETUP = f"""
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role','supabase_auth_admin'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
end $$;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table public.agency_members (id uuid primary key default gen_random_uuid(), user_id uuid);
create table public.notifications (id uuid primary key default gen_random_uuid(), agent_id uuid not null,
  type text not null, title text not null, body text, suppress_push boolean not null default false);
create table public.notif_cadence_group_map (notif_type text primary key, cadence_group text);
create table public.agent_notification_preferences (agent_id uuid primary key,
  muted_types text[] not null default '{{}}', whatsapp_off_types text[] not null default '{{}}');
grant all on public.agent_notification_preferences to authenticated;
create function public.notification_types_add(text[]) returns void language sql as 'select';
"""
AUTH = f"""
create schema auth;
create table auth.users (id uuid primary key, encrypted_password text, last_sign_in_at timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);
create table auth.webauthn_credentials (id uuid primary key default gen_random_uuid(), user_id uuid not null);
insert into auth.users values ('{A}', 'x'), ('{B}', 'x'), ('{C}', null);
insert into public.agency_members (user_id) values ('{A}'), ('{B}');
grant usage on schema auth to supabase_auth_admin;
grant all on all tables in schema auth to supabase_auth_admin;
"""


def psql(sql=None, file=None):
    cmd = ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", DB] + (["-f", str(file)] if file else ["-c", sql])
    return subprocess.check_output(cmd, text=True, stderr=subprocess.STDOUT).strip()


def as_auth(sql):
    """כמו GoTrue: התפקיד שלו, שאין לו הרשאות על public."""
    return psql(f"set role supabase_auth_admin; {sql}")


def check(name, got, want):
    if str(got) != str(want):
        print(f"✗ {name}: {got!r} ולא {want!r}")
        sys.exit(1)
    print("✓ " + name)


def keys(uid):
    return psql(f"select count(*) from auth.webauthn_credentials where user_id = '{uid}'")


def add(uid):
    as_auth(f"insert into auth.webauthn_credentials (user_id) values ('{uid}')")


def main():
    subprocess.run(["dropdb", "--if-exists", DB], check=True, stderr=subprocess.DEVNULL)
    subprocess.run(["createdb", DB], check=True)
    psql(SETUP)
    psql(file=MIG)
    print("✓ בלי סכימת auth המיגרציה עוברת ואינה יוצרת טריגרים")
    psql(AUTH)
    psql(file=MIG)
    psql(file=MIG)
    print("✓ הרצה חוזרת עוברת")

    add(A)
    add(A)
    add(B)
    add(C)
    check("התראה לכל מכשיר שהופעל, רק לבעל/ת החשבון, ונשלחת", psql(
        "select string_agg(n, ',' order by n) from (select left(m.user_id::text, 1) || count(*) || bool_or(suppress_push) n "
        "from notifications join agency_members m on m.id = agent_id where type = 'passkey_added' group by m.user_id) x"),
        "a2false,b1false")
    check("בלי כרטיס סוכן/ת: ההפעלה עוברת בלי התראה", keys(C), 1)

    as_auth(f"update auth.users set last_sign_in_at = now() where id = '{A}'")
    as_auth(f"update auth.users set encrypted_password = 'x' where id = '{A}'")
    check("כניסה, או אותה סיסמה בדיוק, אינן מוחקות", keys(A), 2)
    as_auth(f"insert into auth.sessions (user_id) values ('{A}'), ('{A}'); delete from auth.sessions where user_id = '{A}'")
    check("יציאה, גם מכל המכשירים, אינה מוחקת", keys(A), 2)
    as_auth(f"update auth.users set encrypted_password = 'y' where id = '{A}'")
    check("שינוי סיסמה מוחק את המפתחות", keys(A), 0)
    check("של אותו/ה משתמש/ת בלבד", keys(B), 1)

    psql("alter table notifications rename to n_x")
    add(B)
    check("התראה שנכשלה אינה עוצרת הפעלה", keys(B), 2)
    psql("alter table auth.webauthn_credentials rename to w_x")
    as_auth(f"update auth.users set encrypted_password = 'z' where id = '{B}'")
    check("מחיקה שנכשלה אינה עוצרת שינוי סיסמה",
          psql(f"select encrypted_password from auth.users where id = '{B}'"), "z")

    psql("set role authenticated; insert into agent_notification_preferences values "
         "(gen_random_uuid(), '{passkey_added,system}', '{passkey_added}')")
    check("ההשתקה אינה נשמרת, וסוג אחר כן",
          psql("select muted_types::text || whatsapp_off_types::text from agent_notification_preferences"), "{system}{}")
    psql("set role authenticated; update agent_notification_preferences set muted_types = '{passkey_added}', "
         "whatsapp_off_types = '{new_lead,passkey_added}'")
    check("גם לא בעדכון",
          psql("select muted_types::text || whatsapp_off_types::text from agent_notification_preferences"), "{}{new_lead}")

    for fn in ("notif_prefs_keep_passkey_alert()", "passkeys_on_password_change()", "passkey_added_notify()", "notif_cadence_group(text)"):
        for role in ("anon", "authenticated"):
            check(f"{fn} סגורה ל-{role}", psql(f"select has_function_privilege('{role}', 'public.{fn}', 'execute')"), "f")
    check("לא בתפריט הקצב", psql("select notif_cadence_group('passkey_added') is null"), "t")
    check("מוגנת מהסיכום ומהתקרה היומית", psql(
        "select 'passkey_added' = any(notification_push_less_kept_types()) "
        "and 'passkey_added' = any(notification_proactive_tier1_types())"), "t")
    subprocess.run(["dropdb", "--if-exists", DB], check=True)
    print("עבר")


if __name__ == "__main__":
    main()
