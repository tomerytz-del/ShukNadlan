#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""רענון תמונות השווקים סופר את העסקאות הרשמיות פעם אחת, ונותן אותה תוצאה.

הבדיקה מריצה את 20270629090000 (הגרסה שלפני), שומרת את התמונות, מריצה את
20271205090000 פעמיים, ומשווה: אותו JSON לכל שוק, ו-city_id_for_name נקראת
פעם לכל שם עיר של עסקה - לא פעם לכל שם בכל שוק."""

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BEFORE = ROOT / "supabase/migrations/20270629090000_market_snapshots.sql"
MIGRATION = ROOT / "supabase/migrations/20271205090000_market_snapshots_deals_once.sql"

SETUP = r"""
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

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  market_slug text,
  is_live boolean not null default false
);
create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text, slug text, city_id uuid, created_at timestamptz default '2026-01-01'
);
create table public.agency_members (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid, active boolean default true, released_at timestamptz,
  service_markets text[] default '{}'
);
create table public.properties (
  id uuid primary key default gen_random_uuid(),
  title text, city text, city_id uuid, price numeric, deal_type text,
  status text default 'active', created_at timestamptz default '2026-01-01',
  agency_id uuid, lat float8, lng float8
);
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  city text, property_id uuid, created_at timestamptz default '2026-01-01',
  unlocked_at timestamptz
);
create table public.neighborhoods (
  id uuid primary key default gen_random_uuid(),
  city_id uuid, boundary jsonb
);
create table public.market_deals_official (
  id uuid primary key default gen_random_uuid(),
  city text
);

create or replace function public.current_is_platform_admin()
returns boolean language sql stable as $$ select false $$;

-- מונה קריאות: כך הבדיקה רואה כמה פעמים שם עיר תורגם, ולא רק כמה זמן עבר.
create sequence public.city_lookup_calls;
create or replace function public.city_id_for_name(p_name text)
returns uuid language plpgsql stable as $$
declare
  v uuid;
  n bigint := nextval('public.city_lookup_calls');
begin
  -- ‏test.fail_first: הקריאה הראשונה אחרי איפוס המונה נכשלת. ברענון זו הספירה
  -- המשותפת, ולכן כך בודקים שכשל בה אינו עוצר את השווקים.
  if n = 1 and current_setting('test.fail_first', true) = 'on' then
    raise exception 'boom';
  end if;
  select c.id into v from public.cities c where c.name = btrim(p_name);
  return v;
end $$;

-- שלושה שווקים (אחד בלי אף עסקה), ועיר בלי שוק.
insert into public.cities (name, market_slug) values
  ('עפולה', 'afula-emek'), ('מגדל העמק', 'afula-emek'),
  ('חיפה', 'haifa'), ('נשר', 'haifa'),
  ('אילת', 'eilat'),
  ('מצפה רמון', null);

insert into public.market_deals_official (city)
select 'עפולה' from generate_series(1, 40);
insert into public.market_deals_official (city)
select 'מגדל העמק' from generate_series(1, 7);
insert into public.market_deals_official (city)
select 'חיפה' from generate_series(1, 25);
-- שם שלא מזוהה ועיר בלי שוק: לא נספרים באף שוק.
insert into public.market_deals_official (city)
select 'עיר שאינה קיימת' from generate_series(1, 9);
insert into public.market_deals_official (city)
select 'מצפה רמון' from generate_series(1, 3);
-- שמות רבים שאינם של אף שוק, כמו במאגר האמיתי (591 שמות, 37 שווקים).
insert into public.market_deals_official (city)
select 'יישוב ' || g from generate_series(1, 30) g;

insert into public.agencies (name, slug, city_id)
select 'משרד בעפולה', 'afula-office', id from public.cities where name = 'עפולה';
insert into public.agency_members (agency_id) select id from public.agencies;
insert into public.properties (title, city, city_id, price, deal_type, agency_id, lat, lng)
select 'דירה ' || g, 'עפולה', c.id, 1000000 + g, 'sale', a.id, 32.6, 35.3
  from generate_series(1, 5) g, public.cities c, public.agencies a
 where c.name = 'עפולה';
insert into public.leads (city) values ('עפולה'), ('חיפה'), ('חיפה');
insert into public.neighborhoods (city_id, boundary)
select id, '[[1,2],[3,4],[5,6]]'::jsonb from public.cities where name = 'חיפה';
"""

SNAPSHOTS = """
select coalesce(jsonb_object_agg(market_slug, data - 'generated_at'), '{}'::jsonb)
  from public.market_snapshots
"""


def psql(db, *files, sql_text=None):
    cmd = ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-tA", db]
    if sql_text is not None:
        cmd.extend(["-c", sql_text])
    for path in files:
        cmd.extend(["-f", str(path)])
    return subprocess.check_output(
        cmd,
        env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
        text=True,
    ).strip()


def fail(msg):
    sys.exit("✗ " + msg)


def refresh_calls(db):
    """מריצה רענון ומחזירה (כמה שווקים חושבו, כמה קריאות ל-city_id_for_name)."""
    out = psql(db, sql_text="""
      select setval('public.city_lookup_calls', 1, false);
      select public.market_snapshots_refresh();
      select nextval('public.city_lookup_calls') - 1;
    """).splitlines()
    return int(out[-2]), int(out[-1])


def main():
    db = os.environ.get("MARKET_SNAPSHOTS_DB", "market_snapshots_deals_once_test")
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", db])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", db])
    psql(db, sql_text=SETUP)

    # לפני: הגרסה שבפרודקשן.
    psql(db, BEFORE)
    done_before, calls_before = refresh_calls(db)
    before = json.loads(psql(db, sql_text=SNAPSHOTS))
    if done_before != 3 or set(before) != {"afula-emek", "haifa", "eilat"}:
        fail(f"הגרסה שלפני חישבה {done_before} שווקים: {sorted(before)}")

    # אחרי: המיגרציה, פעמיים (היא עלולה לרוץ שוב).
    psql(db, MIGRATION)
    psql(db, MIGRATION)
    done_after, calls_after = refresh_calls(db)
    after = json.loads(psql(db, sql_text=SNAPSHOTS))
    if done_after != 3:
        fail(f"הרענון החדש חישב {done_after} שווקים ולא 3")
    if after != before:
        diff = [m for m in before if before[m] != after.get(m)]
        fail(f"התמונה השתנתה בשווקים: {diff}")

    expected = {"afula-emek": 47, "haifa": 25, "eilat": 0}
    got = {m: after[m]["totals"]["deals_official"] for m in after}
    if got != expected:
        fail(f"deals_official: {got}, מצופה {expected}")

    # 35 שמות ערים בעסקאות ושני שמות בלידים. לפני: (35 + 2) לכל אחד משלושת
    # השווקים. אחרי: 35 פעם אחת, ועוד 2 לכל שוק.
    names = int(psql(db, sql_text="select count(distinct city) from public.market_deals_official"))
    lead_names = int(psql(db, sql_text="select count(distinct city) from public.leads"))
    if calls_before != (names + lead_names) * 3:
        fail(f"הגרסה שלפני קראה ל-city_id_for_name {calls_before} פעמים, "
             f"מצופה {(names + lead_names) * 3}")
    if calls_after != names + lead_names * 3:
        fail(f"הרענון החדש קרא ל-city_id_for_name {calls_after} פעמים, "
             f"מצופה {names + lead_names * 3}")

    # החישוב החי (שוק אחד, בלי ספירה מבחוץ) נותן אותו דוח, וגם ספירה שניתנה
    # מבחוץ נכנסת כמו שהיא ואינה מחושבת מחדש.
    for slug in expected:
        live = json.loads(psql(db, sql_text=f"""
          select public._platform_market_report_core('{slug}') - 'generated_at'
        """))
        if live != after[slug]:
            fail(f"החישוב החי של {slug} שונה מהתמונה")
    given = json.loads(psql(db, sql_text="""
      select setval('public.city_lookup_calls', 1, false);
      select public._platform_market_report_core('haifa', 12345) -> 'totals';
    """).splitlines()[-1])
    if given["deals_official"] != 12345:
        fail(f"ספירה שניתנה מבחוץ לא נכנסה לדוח: {given['deals_official']}")
    calls_given = int(psql(db, sql_text="select nextval('public.city_lookup_calls') - 1"))
    if calls_given != lead_names:
        fail(f"דוח עם ספירה מבחוץ קרא ל-city_id_for_name {calls_given} פעמים, "
             f"מצופה {lead_names} (שמות הלידים בלבד)")

    # כשל בספירה המשותפת אינו עוצר את הרענון: כל שוק סופר לעצמו.
    out = psql(db, sql_text="""
      set test.fail_first = 'on';
      select setval('public.city_lookup_calls', 1, false);
      update public.market_snapshots set last_error = null, last_error_at = null;
      select public.market_snapshots_refresh();
      select count(*) filter (where last_error is not null) from public.market_snapshots;
    """).splitlines()
    if int(out[-2]) != 3 or int(out[-1]) != 0:
        fail(f"כשל בספירה המשותפת: חושבו {out[-2]} שווקים, {out[-1]} שגיאות")
    # קריאה אחת שנכשלה, ואז כל שוק סופר לעצמו כמו בגרסה שלפני.
    calls_fallback = int(psql(db, sql_text="select nextval('public.city_lookup_calls') - 1"))
    if calls_fallback != 1 + (names + lead_names) * 3:
        fail(f"אחרי כשל בספירה המשותפת: {calls_fallback} קריאות, "
             f"מצופה {1 + (names + lead_names) * 3}")
    fallback = json.loads(psql(db, sql_text=SNAPSHOTS))
    if fallback != before:
        fail("אחרי כשל בספירה המשותפת התמונה שונה")

    # סגור לדפדפן: שלוש הפונקציות.
    open_fns = psql(db, sql_text="""
      select string_agg(p.oid::regprocedure::text || ':' || r.rolname, ', ')
        from pg_proc p cross join (values ('anon'), ('authenticated')) r(rolname)
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('_platform_market_report_core', 'market_snapshots_refresh')
         and has_function_privilege(r.rolname, p.oid, 'execute')
    """)
    if open_fns:
        fail(f"פתוח לדפדפן: {open_fns}")
    n_core = int(psql(db, sql_text="""
      select count(*) from pg_proc
       where pronamespace = 'public'::regnamespace and proname = '_platform_market_report_core'
    """))
    if n_core != 2:
        fail(f"מצופות שתי חתימות ל-_platform_market_report_core, יש {n_core}")

    print(f"✓ רענון תמונות השווקים: אותה תמונה ב-3 שווקים, city_id_for_name "
          f"{calls_before} → {calls_after} קריאות ({names} שמות ערים), "
          f"וכשל בספירה המשותפת חוזר לחישוב לכל שוק.")


if __name__ == "__main__":
    main()
