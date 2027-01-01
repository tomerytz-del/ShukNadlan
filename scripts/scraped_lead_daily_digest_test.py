#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""סיכום יומי של לידים מ-scraped_leads: כבוי כברירת מחדל, בלי שליחה בשבת, טבריה בחוץ."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "supabase/migrations/20280713090000_scraped_lead_daily_digest.sql"

A1 = "00000000-0000-0000-0000-0000000000a1"
A2 = "00000000-0000-0000-0000-0000000000a2"
CITY = "00000000-0000-0000-0000-0000000000c1"
TIB = "00000000-0000-0000-0000-0000000000c2"
HOOD = "00000000-0000-0000-0000-0000000000d1"
AGENCY = "00000000-0000-0000-0000-0000000000e1"
AGENCY2 = "00000000-0000-0000-0000-0000000000e2"


def fail(msg):
    print("✗", msg)
    sys.exit(1)


def psql(db, sql=None, sql_text=None):
    cmd = ["psql", "-d", db, "-v", "ON_ERROR_STOP=1", "-q", "-t", "-A"]
    if sql:
        cmd += ["-f", str(sql)]
        r = subprocess.run(cmd, capture_output=True, text=True)
    else:
        r = subprocess.run(cmd, input=sql_text, capture_output=True, text=True)
    if r.returncode != 0:
        fail((r.stderr or r.stdout or "psql failed").strip())
    return (r.stdout or "").strip()


SETUP = f"""
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table public.pricing_config (
  key text primary key,
  value int not null,
  description text
);

create table public.app_config (
  key text primary key,
  value text not null,
  description text not null default ''
);

create table public.cities (
  id uuid primary key,
  name text not null
);
insert into public.cities (id, name) values
  ('{CITY}', 'עפולה'),
  ('{TIB}', 'טבריה');

create table public.neighborhoods (
  id uuid primary key,
  city_id uuid,
  name text
);
insert into public.neighborhoods (id, city_id, name) values ('{HOOD}', '{CITY}', 'גבעת המורה');

create table public.agencies (
  id uuid primary key,
  city_id uuid
);
insert into public.agencies (id, city_id) values ('{AGENCY}', '{CITY}'), ('{AGENCY2}', '{TIB}');

create table public.agency_members (
  id uuid primary key,
  agency_id uuid references public.agencies(id),
  active boolean not null default true,
  released_at timestamptz,
  display_name text
);
insert into public.agency_members (id, agency_id, display_name) values
  ('{A1}', '{AGENCY}', 'דנה'),
  ('{A2}', '{AGENCY2}', 'יוסי');

create table public.agent_lead_preferences (
  agent_id uuid,
  active boolean,
  preferred_neighborhoods uuid[],
  preferred_property_types text[],
  preferred_deal_types text[]
);

create table public.scraped_leads (
  id uuid primary key default gen_random_uuid(),
  lead_type text not null,
  status text not null,
  source text not null,
  city text not null,
  city_id uuid,
  neighborhood_id uuid,
  deal_type text,
  property_type text,
  rooms numeric,
  budget numeric,
  posted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  no_broker text,
  claimed_by uuid,
  lead_id uuid,
  is_duplicate boolean not null default false,
  duplicate_of uuid
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null,
  type text not null,
  title text not null,
  body text,
  read boolean not null default false,
  created_at timestamptz not null default now(),
  suppress_push boolean not null default false,
  action_path text
);

create table public.notif_cadence_group_map (
  notif_type text primary key,
  cadence_group text not null
);

create or replace function public.notification_types_add(p_types text[])
returns void language sql as $$ select $$;

create or replace function public.scraped_lead_notify_demand(p_id uuid)
returns integer language sql as $$ select 1 $$;

create or replace function public.agent_works_city(p_agent uuid, p_city_id uuid)
returns boolean language sql stable as $$
  select p_city_id is not null and exists (
    select 1 from public.agency_members m
    join public.agencies a on a.id = m.agency_id
    where m.id = p_agent and m.active and a.city_id = p_city_id
  );
$$;

create or replace function public.agent_handles_type(p_agent uuid, p_property_type text, p_deal_type text)
returns boolean language sql stable as $$ select true $$;

create or replace function public.scraped_lead_is_demand(
  p_status text, p_lead_type text, p_no_broker text, p_posted_at timestamptz, p_city_id uuid
) returns boolean language sql stable as $$
  select p_city_id is not null
     and p_posted_at > now() - interval '30 days'
     and p_status in ('pending_consent', 'open_demand');
$$;
"""


def lead(city_id, city, **kw):
    cols = {
        "lead_type": "owner_inbound",
        "status": "pending_consent",
        "source": "yad2",
        "city": city,
        "city_id": city_id,
        "deal_type": "sale",
        "property_type": "דירה",
        "rooms": "4",
        "budget": "1500000",
        "created_at": "timestamptz '2027-01-03 15:00+02'",
        "posted_at": "timestamptz '2027-01-03 15:00+02'",
    }
    cols.update(kw)
    fields = []
    values = []
    for k, v in cols.items():
        fields.append(k)
        if v is None:
            values.append("null")
        elif k in ("rooms", "budget") or str(v).startswith("now()") or str(v).startswith("timestamptz") or str(v) in ("true", "false"):
            values.append(str(v))
        elif k.endswith("_id") or k in ("claimed_by", "lead_id", "duplicate_of", "neighborhood_id"):
            values.append(f"'{v}'")
        else:
            values.append("'" + str(v).replace("'", "''") + "'")
    return f"insert into public.scraped_leads ({', '.join(fields)}) values ({', '.join(values)});"


def main():
    db = "scraped_lead_daily_digest_test"
    subprocess.run(["dropdb", "--if-exists", db], check=False, capture_output=True)
    r = subprocess.run(["createdb", db], capture_output=True, text=True)
    if r.returncode != 0:
        fail(r.stderr)
    psql(db, sql_text=SETUP)
    psql(db, sql=MIGRATION)
    psql(db, sql=MIGRATION)
    wrapped = psql(db, sql_text="select public.scraped_lead_notify_demand('00000000-0000-0000-0000-000000000099')")
    inner = psql(db, sql_text="select count(*) from pg_proc where proname = 'scraped_lead_notify_demand_inner'")
    if wrapped != "1" or inner != "1":
        fail(f"העטיפה של scraped_lead_notify_demand לא נשמרה: {wrapped} {inner}")

    enabled = psql(db, sql_text="select value from pricing_config where key = 'scraped_lead_daily_digest_enabled'")
    tiberias = psql(db, sql_text="select value from pricing_config where key = 'scraped_lead_daily_digest_exclude_tiberias'")
    suppress = psql(db, sql_text="select value from pricing_config where key = 'scraped_lead_daily_digest_suppress_individual'")
    if enabled != "0" or tiberias != "1" or suppress != "0":
        fail(f"ברירות המחדל השתנו: enabled={enabled} tiberias={tiberias} suppress={suppress}")

    # שישי 13:00 ושבת סגורים. ראשון 17:00 פתוח. חמישי 17:00 פתוח.
    shabbat = psql(db, sql_text="""
      select public.scraped_lead_digest_shabbat('2027-01-01 13:00+02')::text
          || ',' || public.scraped_lead_digest_shabbat('2027-01-02 12:00+02')::text
          || ',' || public.scraped_lead_digest_shabbat('2027-01-03 17:00+02')::text
          || ',' || public.scraped_lead_digest_shabbat('2026-12-31 17:00+02')::text
          || ',' || public.scraped_lead_digest_shabbat('2027-01-01 12:59+02')::text
    """)
    if shabbat != "true,true,false,false,false":
        fail(f"חלון השבת שגוי: {shabbat}")

    line = psql(db, sql_text="""
      select public.scraped_lead_digest_line('דירה', 4, 'עפולה', null, 1500000, 'sale', 'owner_inbound')
    """)
    if "גבעת" in line or "שכונה" in line:
        fail(f"שכונה נוחשה: {line}")
    if line != "דירה · 4 חדרים · עפולה · ₪1,500,000 · מכירה":
        fail(f"שורת ליד: {line}")
    line2 = psql(db, sql_text="""
      select public.scraped_lead_digest_line('דירה', 4, 'עפולה', 'גבעת המורה', 1500000, 'sale', 'owner_inbound')
    """)
    if "גבעת המורה, עפולה" not in line2:
        fail(f"שכונה ידועה חסרה: {line2}")

    psql(db, sql_text=lead(CITY, "עפולה", neighborhood_id=HOOD))
    psql(db, sql_text=lead(CITY, "עפולה", source="madlan", property_type="בית פרטי", rooms="5"))
    psql(db, sql_text=lead(CITY, "עפולה", source="facebook_group", is_duplicate="true"))
    psql(db, sql_text=lead(CITY, "עפולה", claimed_by=A1))
    psql(db, sql_text=lead(CITY, "עפולה", lead_id="00000000-0000-0000-0000-0000000000f1", status="consented"))
    psql(db, sql_text=lead(TIB, "טבריה"))
    psql(db, sql_text=lead(CITY, "עפולה", created_at="timestamptz '2027-01-02 10:00+02'", posted_at="timestamptz '2027-01-02 10:00+02'"))

    sunday = "timestamptz '2027-01-03 17:00+02'"
    preview = psql(db, sql_text=f"select public.scraped_lead_daily_digest_preview({sunday})")
    if '"enabled": false' not in preview and '"enabled":false' not in preview:
        fail(f"התצוגה לא אומרת שהדגל כבוי: {preview}")
    if A1 not in preview:
        fail(f"הסוכנת בעפולה חסרה בתצוגה: {preview}")
    if "טבריה" in preview:
        fail(f"טבריה נכנסה לסיכום כברירת מחדל: {preview}")
    if A2 in preview:
        fail(f"סוכן טבריה קיבל שורה כשהעיר מוחרגת: {preview}")
    if "גבעת המורה" not in preview:
        fail(f"שכונה ידועה לא הופיעה: {preview}")

    sent = psql(db, sql_text=f"select public.scraped_lead_daily_digest_run({sunday}, true)")
    n = psql(db, sql_text="select count(*) from notifications")
    if sent != "0" or n != "0":
        fail(f"הדגל הכבוי שלח: sent={sent} notifications={n}")

    psql(db, sql_text="update pricing_config set value = 1 where key = 'scraped_lead_daily_digest_enabled'")
    # שישי 14:00: גם עם force אין שליחה, והחלון לא זז.
    friday = psql(db, sql_text="select public.scraped_lead_daily_digest_run('2027-01-01 14:00+02', true)")
    windows = psql(db, sql_text="select count(*) from agent_scraped_lead_digest")
    if friday != "0" or windows != "0":
        fail(f"שישי אחרי 13:00 שלח או הזיז חלון: {friday} {windows}")

    # 17:09: כל המשבצות של עשר הדקות כבר הגיעו.
    sent = psql(db, sql_text="select public.scraped_lead_daily_digest_run(timestamptz '2027-01-03 17:09+02', false)")
    rows = psql(db, sql_text="select agent_id::text || '|' || title || '|' || body || '|' || coalesce(action_path,'') from notifications")
    if sent != "1":
        fail(f"נשלח ליותר מסוכנת אחת או לאף אחת: {sent} {rows}")
    if A1 not in rows or "tab=demand" not in rows:
        fail(f"ההתראה לא נפתחת לביקוש הפתוח: {rows}")
    if "http" in rows or "05" in rows:
        fail(f"כתובת או טלפון בגוף: {rows}")
    if "בית פרטי" not in rows or "גבעת המורה" not in rows:
        fail(f"חסר ליד פתוח: {rows}")
    if rows.count("דירה") < 1:
        fail(f"חסרה שורת דירה: {rows}")

    again = psql(db, sql_text="select public.scraped_lead_daily_digest_run(timestamptz '2027-01-03 17:09+02', false)")
    n2 = psql(db, sql_text="select count(*) from notifications")
    if again != "0" or n2 != "1":
        fail(f"הרצה שנייה שלחה שוב: {again} {n2}")

    # דגל ההשתקה כבוי: התראת open_demand נכתבת.
    psql(db, sql_text="insert into notifications (agent_id, type, title, body) values ('%s', 'open_demand', 'ביקוש', 'גוף')" % A1)
    kept = psql(db, sql_text="select count(*) from notifications where type = 'open_demand'")
    if kept != "1":
        fail("התראה בודדת נחסמה כשדגל ההשתקה כבוי")

    psql(db, sql_text="update pricing_config set value = 1 where key = 'scraped_lead_daily_digest_suppress_individual'")
    # בלי סימון של scraped_lead_notify_demand ההתראה נשארת, גם כששני הדגלים דלוקים.
    psql(db, sql_text="insert into notifications (agent_id, type, title, body) values ('%s', 'open_demand', 'תזכורת', 'גוף')" % A1)
    kept = psql(db, sql_text="select count(*) from notifications where type = 'open_demand'")
    if kept != "2":
        fail(f"התראת open_demand ממקור אחר נמחקה: {kept}")

    afula = psql(db, sql_text="select id from scraped_leads where city = 'עפולה' and neighborhood_id is not null limit 1")
    tiberias = psql(db, sql_text="select id from scraped_leads where city = 'טבריה' limit 1")
    psql(db, sql_text=f"""
      begin;
      select set_config('app.scraped_lead_notify_id', '{afula}', true);
      insert into notifications (agent_id, type, title, body) values ('{A1}', 'open_demand', 'ביקוש', 'גוף');
      commit;
    """)
    kept = psql(db, sql_text="select count(*) from notifications where type = 'open_demand'")
    if kept != "2":
        fail(f"התראה על ליד שהסיכום כולל לא הושתקה: {kept}")

    psql(db, sql_text=f"""
      begin;
      select set_config('app.scraped_lead_notify_id', '{tiberias}', true);
      insert into notifications (agent_id, type, title, body) values ('{A2}', 'open_demand', 'ביקוש', 'גוף');
      commit;
    """)
    tib = psql(db, sql_text=f"select count(*) from notifications where agent_id = '{A2}' and type = 'open_demand'")
    if tib != "1":
        fail("ליד בטבריה הושתק למרות שהסיכום מחריג את העיר")

    # רשימה עם סוכן/ת אחר/ת: הסוכנת בעפולה לא בסיכום, וההתראה הבודדת נשארת.
    psql(db, sql_text=f"update app_config set value = '{A2}' where key = 'scraped_lead_daily_digest_allowlist'")
    psql(db, sql_text=f"""
      begin;
      select set_config('app.scraped_lead_notify_id', '{afula}', true);
      insert into notifications (agent_id, type, title, body) values ('{A1}', 'open_demand', 'מחוץ לרשימה', 'גוף');
      commit;
    """)
    kept = psql(db, sql_text=f"select count(*) from notifications where agent_id = '{A1}' and type = 'open_demand' and title = 'מחוץ לרשימה'")
    if kept != "1":
        fail("סוכן/ת מחוץ לרשימה איבד/ה את ההתראה הבודדת")

    print("scraped lead daily digest: ok")


if __name__ == "__main__":
    main()
