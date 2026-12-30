#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""כניסה בטביעת אצבע פוטרת מאימות הכניסה רק כשהמפתח אומת פעם אחת.

    python3 scripts/passkey_trust_test.py

רץ על Postgres מקומי (PGHOST / PGPORT / PGUSER כרגיל). docs/passkey-login.md
"""
import os
import subprocess
import uuid

import mfa_trusted_devices_test as base

MIG = base.ROOT / "supabase/migrations/20280707090000_passkey_counts_as_mfa.sql"
DB = os.environ.get("PASSKEY_TRUST_DB", "passkey_trust_test")
A, B = base.USER_A, base.USER_B

AUTH = """
create table auth.webauthn_credentials (id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(), last_used_at timestamptz,
  transports jsonb not null default '["hybrid", "internal"]');
create table auth.mfa_amr_claims (id uuid primary key default gen_random_uuid(),
  session_id uuid not null references auth.sessions(id) on delete cascade, authentication_method text not null);
alter table auth.sessions add created_at timestamptz not null default now();
do $$ begin if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
  create role supabase_auth_admin nologin; end if; end $$;
grant usage on schema auth to supabase_auth_admin;
grant all on all tables in schema auth to supabase_auth_admin;
"""


def psql(sql=None, file=None):
    return base.psql(sql, db=DB, file=file)


def as_auth(sql):
    """כמו GoTrue: התפקיד שלו, הכול בטרנזקציה אחת."""
    return psql(f"begin; set local role supabase_auth_admin; {sql}; commit")


def check(name, got, want):
    assert str(got) == str(want), f"✗ {name}: {got!r} ולא {want!r}"
    print("✓ " + name)


def key(uid):
    cid = str(uuid.uuid4())
    as_auth(f"insert into auth.webauthn_credentials (id, user_id) values ('{cid}', '{uid}')")
    return cid


def login(uid, cid=None, extra=""):
    """כניסה עם מפתח, או עם סיסמה כשאין cid. מחזיר את ה-session."""
    sid = str(uuid.uuid4())
    use = f"update auth.webauthn_credentials set last_used_at = now() where id = '{cid}';" if cid else ""
    as_auth(f"{use}{extra} insert into auth.sessions (id, user_id) values ('{sid}', '{uid}'); "
            f"insert into auth.mfa_amr_claims (session_id, authentication_method) values ('{sid}', '{'passkey' if cid else 'password'}')")
    return sid


def verified(sid):
    return psql(f"select count(*) from wa_login_verifications where session_id = '{sid}' and verified_at is not null")


def verify(uid, sid, nonce="123456"):
    """כמו wa_login_verify: השורה נוצרת ממתינה, ואז מאומתת."""
    psql(f"insert into wa_login_verifications (user_id, session_id, nonce) values ('{uid}', '{sid}', '{nonce}')")
    psql(f"update wa_login_verifications set verified_at = now() where session_id = '{sid}' and nonce = '{nonce}'")


def call(uid, sid, sql, aal="aal1"):
    claims = f'{{"sub":"{uid}","session_id":"{sid}","aal":"{aal}","role":"authenticated"}}'
    return psql(f"begin; set local role authenticated; set local request.jwt.claims = '{claims}'; {sql}; commit")


def trust(uid, sid, cid, aal="aal1"):
    return call(uid, sid, f"select passkey_trust('{cid}')", aal)


def main():
    subprocess.run(["dropdb", "--if-exists", DB], check=True, stderr=subprocess.DEVNULL)
    subprocess.run(["createdb", DB], check=True)
    psql(base.SETUP)
    psql(file=base.MIG)
    psql(file=MIG)
    print("✓ בלי טבלאות auth המיגרציה עוברת")
    psql(AUTH)
    # לפני המיגרציה: א' נכנס/ה עם מפתח ואימת/ה; ב' רק נכנס/ה
    old_a, old_b = key(A), key(B)
    verify(A, login(A, old_a))
    login(B, old_b)
    psql(file=MIG)
    psql(file=MIG)
    print("✓ הרצה חוזרת עוברת")
    check("מפתח קיים שאומת בעבר פוטר", verified(login(A, old_a)), 1)
    check("מפתח קיים שלא אומת אינו פוטר", verified(login(B, old_b)), 0)

    # מי שיש בידיו/ה סיסמה גנובה: session ממתין, מפתח משלו/ה
    pending = login(A)
    evil = key(A)
    check("הפעלה מ-session לא מאומת אינה מאושרת", trust(A, pending, evil), "f")
    evil_s = login(A, evil)
    check("וכניסה איתו מבקשת אימות, גם כשיש מפתח מאושר אחר", verified(evil_s), 0)
    check("המפתח המאושר ממשיך לפטור", verified(login(A, old_a)), 1)
    check("ולא מאשר את השני", verified(login(A, evil)), 0)
    verify(A, login(A, evil), "device:abc")
    check("מכשיר זכור אינו מאשר מפתח", verified(login(A, evil)), 0)
    dev_s = login(A)
    verify(A, dev_s, "device:abc")
    check("גם לא בהפעלה", trust(A, dev_s, evil), "f")

    man = login(A, evil)
    verify(A, man, "manual")
    check("שחרור ידני של התמיכה אינו מאשר מפתח", verified(login(A, evil)) + trust(A, man, evil), "0f")

    sid = login(B, old_b)
    verify(B, sid)
    check("אימות אחד בוואטסאפ מאשר את המפתח", verified(login(B, old_b)), 1)

    ok = login(A)
    verify(A, ok)
    new = key(A)
    check("הפעלה מ-session מאומת מאושרת", trust(A, ok, new), "t")
    check("והכניסה הראשונה כבר פטורה", verified(login(A, new)), 1)
    check("aal2 (אפליקציית אימות) מספיק", trust(A, login(A), key(A), "aal2"), "t")
    check("לא מפתח של אחר/ת", trust(A, ok, key(B)), "f")
    usb = key(A)
    psql(f"update auth.webauthn_credentials set transports = '[\"usb\"]' where id = '{usb}'")
    trust(A, ok, usb)
    check("מפתח USB אינו פוטר, גם כשאושר", verified(login(A, usb)), 0)
    old = key(A)
    psql(f"update auth.webauthn_credentials set created_at = now() - interval '1 hour' where id = '{old}'")
    check("לא מפתח ישן", trust(A, ok, old), "f")

    psql("update pricing_config set value = 0 where key = 'mfa_device_trust_days'")
    check("מתג 0 מכבה גם את הפטור הזה", verified(login(A, new)), 0)
    psql("update pricing_config set value = 30 where key = 'mfa_device_trust_days'")
    both = login(A, new, extra=f"update auth.webauthn_credentials set last_used_at = now() where id = '{evil}';")
    check("שני מפתחות באותה טרנזקציה: אין פטור", verified(both), 0)
    pk = login(A, new)
    check("כניסה באצבע אינה מאפשרת לזכור את המכשיר",
          call(A, pk, "select mfa_device_remember()->>'reason'"), "not_verified")
    check("ואימות בוואטסאפ כן", call(A, ok, "select mfa_device_remember()->>'token' is not null"), "t")
    check("כניסה עם סיסמה אינה נפטרת", verified(login(A)), 0)
    call(B, login(B, old_b), "select mfa_devices_forget()")
    check("לשכוח את כל המכשירים מבטל את האישור", verified(login(B, old_b)), 0)
    check("רק של אותו חשבון", verified(login(A, new)), 1)
    verify(B, login(B, old_b))
    psql(f"insert into agent_wa_2fa values ('{B}'); delete from agent_wa_2fa where user_id = '{B}'")
    check("וכך גם כיבוי האימות בוואטסאפ", verified(login(B, old_b)), 0)
    as_auth(f"delete from auth.webauthn_credentials where id = '{new}'")
    check("מפתח שהוסר אינו מאושר שוב", trust(A, ok, new), "f")

    for role in ("anon", "authenticated"):
        check(f"הטבלה סגורה ל-{role}", psql(
            f"select has_table_privilege('{role}', 'passkey_trust', 'select,insert,update,delete')"), "f")
        for fn in ("passkey_login_verified()", "passkey_trust_on_verified()"):
            check(f"{fn} סגורה ל-{role}", psql(f"select has_function_privilege('{role}', 'public.{fn}', 'execute')"), "f")
    check("passkey_trust סגורה לאורחים", psql("select has_function_privilege('anon', 'passkey_trust(uuid)', 'execute')"), "f")

    psql("alter table passkey_trust rename to pt_x")
    s = login(A, old_a)
    check("כשל אינו עוצר כניסה, ואינו פוטר",
          psql(f"select count(*) from auth.sessions where id = '{s}'") + verified(s), "10")
    verify(A, s)
    check("וגם לא את האימות", verified(s), 1)
    subprocess.run(["dropdb", "--if-exists", DB], check=True)
    print("עבר")


if __name__ == "__main__":
    main()
