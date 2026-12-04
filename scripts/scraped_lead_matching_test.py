#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""התאמת ליד מפוסט: דגל כבוי כמו היום, התאמה קודם, גל שני אחרי 30 דקות."""

import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "supabase/migrations/20271030210000_scraped_lead_matching.sql"
FOLLOW = ROOT / "supabase/migrations/20271030221500_scraped_match_cap_lock.sql"
PHONE_HASH = ROOT / "supabase/migrations/20271031250000_scraped_leads_phone_hash.sql"
MADLAN = ROOT / "supabase/migrations/20271111150000_scraped_lead_madlan.sql"
BOARD_ROUTING = ROOT / "supabase/migrations/20271115210000_board_lead_routing_log.sql"
BOARD_RR = ROOT / "supabase/migrations/20271227090000_board_lead_round_robin.sql"
BOARD_GATE = ROOT / "supabase/migrations/20271229090000_board_rr_noresp_gate.sql"
REF_SQL = ROOT / "supabase/migrations/20270812090000_scraped_leads.sql"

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

-- כמו Supabase: EXECUTE ישיר ל-anon ול-authenticated על פונקציה חדשה,
-- בלי קשר ל-PUBLIC. revoke מ-public לבדו לא סוגר אותם.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table public.pricing_config (
  key text primary key,
  value int not null,
  description text
);
insert into public.pricing_config (key, value) values
  ('scraped_lead_matching_enabled', 0),
  ('open_demand_notify_cap_enabled', 0),
  ('notif_burst_demand_fanout', 15),
  ('notif_burst_scraped_stale_days', 14),
  ('open_demand_notify_cap', 8),
  ('open_demand_pull_lookback_days', 14);

create table public.agencies (
  id uuid primary key,
  city_id uuid
);
create table public.agency_members (
  id uuid primary key,
  agency_id uuid references public.agencies(id),
  active boolean not null default true,
  tier text not null default 'mid',
  released_at timestamptz,
  license_status text
);
create table public.neighborhoods (
  id uuid primary key,
  city_id uuid
);
create table public.agent_lead_preferences (
  agent_id uuid,
  active boolean,
  preferred_neighborhoods uuid[]
);
create table public.whatsapp_conversations (
  agent_id uuid,
  last_message_at timestamptz
);
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  lead_type text,
  agent_id uuid,
  agency_id uuid,
  status text,
  quota_source text,
  unlocked_at timestamptz,
  unlocked_by uuid,
  raw_name text,
  raw_phone text,
  raw_message text,
  city text,
  neighborhood_id uuid,
  deal_type text,
  property_type text,
  property_details text,
  source text,
  source_detail text,
  external_ref text,
  created_at timestamptz not null default now()
);
create unique index leads_source_ref on public.leads (source, external_ref)
  where external_ref is not null;

create table public.scraped_leads (
  id uuid primary key,
  lead_type text not null,
  status text not null default 'pending_consent',
  source text not null,
  source_detail text,
  post_url text not null,
  external_ref text not null,
  posted_at timestamptz not null default now(),
  raw_name text,
  raw_phone text,
  raw_message text,
  city text not null,
  city_id uuid,
  neighborhood_id uuid,
  deal_type text,
  property_type text,
  rooms numeric,
  budget numeric,
  move_in text,
  property_details text,
  consent_requested_at timestamptz,
  consent_answered_at timestamptz,
  open_demand_at timestamptz,
  lead_id uuid,
  demand_notified_at timestamptz,
  claimed_by uuid,
  claimed_at timestamptz,
  no_broker text,
  push_site_only boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.scraped_lead_blocks (
  ref_hash text primary key,
  expires_at timestamptz not null
);
create table public.open_demand_notify_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  scraped_lead_id uuid not null,
  agent_id uuid not null,
  rank int not null,
  reason text not null,
  last_pull_at timestamptz,
  last_notified_at timestamptz,
  cap int not null,
  lookback_days int not null
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid,
  type text,
  title text,
  body text,
  suppress_push boolean,
  related_lead_id uuid,
  created_at timestamptz not null default now()
);
create table public.agent_clients (
  id uuid primary key,
  agent_id uuid not null,
  client_kind text not null default 'seeker',
  status text not null default 'active',
  deal_type text not null default 'sale',
  cities text[] not null default '{}',
  min_rooms numeric,
  max_rooms numeric,
  min_price numeric,
  max_price numeric,
  full_name text not null default 'לקוח'
);
create table public.saved_searches (
  id uuid primary key,
  sold_to_agent_id uuid,
  status text not null default 'active',
  lead_status text not null default 'sold',
  deal_type text not null default 'sale',
  cities text[] not null default '{}',
  neighborhood_ids uuid[] not null default '{}',
  min_rooms numeric,
  max_rooms numeric,
  min_price numeric,
  max_price numeric
);
create table public.properties (
  id uuid primary key,
  agent_id uuid,
  status text,
  listing_expires_at date,
  city_id uuid,
  city text,
  neighborhood_id uuid,
  deal_type text,
  rooms numeric,
  price numeric,
  street text
);

create function public.agent_works_city(p_agent uuid, p_city uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.agency_members m
    join public.agencies a on a.id = m.agency_id
    where m.id = p_agent and a.city_id = p_city
  );
$$;
create function public.agent_handles_type(p_agent uuid, p_type text, p_deal text)
returns boolean language sql stable as $$ select true $$;
create function public.scraped_lead_is_demand(
  p_status text, p_lead_type text, p_no_broker text, p_posted_at timestamptz, p_city_id uuid
) returns boolean language sql stable as $$
  select p_city_id is not null and p_status in ('pending_consent', 'open_demand');
$$;
create function public.notifications_suppress_on()
returns boolean language sql stable as $$ select false $$;
create function public.scraped_leads_launch_active()
returns boolean language sql stable as $$ select false $$;
create table public.lead_routing_log (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  lead_kind text not null,
  lead_table text not null,
  lead_id uuid not null,
  routing text not null,
  recipients int not null default 0,
  reason text,
  summary text,
  city text,
  neighborhood_id uuid,
  deal_type text,
  property_type text,
  assigned_agent_id uuid,
  created_at timestamptz not null default now(),
  unique (lead_table, lead_id)
);
-- כמו בפרודקשן: רק unrouted מעיר את מנהלי הפלטפורמה. assigned לא כותב התראה.
create function public.alert_platform_admin_on_unrouted_lead()
returns trigger language plpgsql as $$
begin
  if new.routing = 'unrouted' then
    insert into public.notifications (agent_id, type, title, body, related_lead_id)
    values (
      new.assigned_agent_id, 'lead_unrouted', 'ליד חדש שאין למי להפנות',
      coalesce(new.summary, ''), new.lead_id
    );
  end if;
  return new;
end $$;
create trigger lead_routing_alert_platform_admin
  after insert on public.lead_routing_log
  for each row execute function public.alert_platform_admin_on_unrouted_lead();
create function public.log_lead_routing(p jsonb)
returns jsonb language plpgsql as $$
begin
  insert into public.lead_routing_log (
    source, lead_kind, lead_table, lead_id, routing, recipients, reason, summary,
    city, neighborhood_id, deal_type, property_type, assigned_agent_id
  )
  values (
    coalesce(nullif(btrim(p->>'source'), ''), 'unknown'),
    coalesce(nullif(btrim(p->>'lead_kind'), ''), 'agent_owner'),
    coalesce(nullif(btrim(p->>'lead_table'), ''), 'leads'),
    (p->>'lead_id')::uuid,
    coalesce(nullif(btrim(p->>'routing'), ''), 'assigned'),
    coalesce((p->>'recipients')::int, 0),
    nullif(btrim(p->>'reason'), ''),
    left(nullif(btrim(p->>'summary'), ''), 300),
    nullif(btrim(p->>'city'), ''),
    nullif(p->>'neighborhood_id', '')::uuid,
    nullif(btrim(p->>'deal_type'), ''),
    nullif(btrim(p->>'property_type'), ''),
    nullif(p->>'assigned_agent_id', '')::uuid
  )
  on conflict (lead_table, lead_id) do nothing;
  return jsonb_build_object('success', true);
end $$;
create function public.notification_type_enabled(p_agent uuid, p_type text)
returns boolean language sql stable as $$ select true $$;

create function public.notify_agent_on_new_lead()
returns trigger language plpgsql as $$
begin
  if new.agent_id is null then
    return new;
  end if;
  insert into public.notifications (agent_id, type, title, body, related_lead_id)
  values (new.agent_id, 'new_lead', 'ליד', coalesce(new.city, ''), new.id);
  return new;
end $$;
create trigger leads_notify after insert on public.leads
  for each row execute function public.notify_agent_on_new_lead();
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
    sys.exit(msg)


def phone_hash_source_check() -> None:
    """phone_hash הוא PII פסאודונימי. ההרשאה נבדקת ב-has_function_privilege."""
    mig_dir = ROOT / "supabase/migrations"
    latest_comment = ""
    for path in sorted(mig_dir.glob("*.sql")):
        text = path.read_text(encoding="utf-8")
        if "comment on column public.scraped_leads.phone_hash" in text:
            latest_comment = text
    if "never cleared" in latest_comment.split("comment on column public.scraped_leads.phone_hash", 1)[-1][:500]:
        fail("הערת phone_hash עדיין אומרת never cleared")
    if "30 days after posted_at" not in latest_comment:
        fail("הערת phone_hash לא אומרת שהשורה נמחקת אחרי 30 יום")
    if "Pseudonymous PII" not in latest_comment:
        fail("הערת phone_hash לא מסמנת PII פסאודונימי")
    if "revoke select (phone_hash)" not in latest_comment:
        fail("אין revoke על עמודת phone_hash מ-anon ו-authenticated")
    docs = (ROOT / "docs/scraped-leads.md").read_text(encoding="utf-8")
    if "מזהה פסאודונימי" not in docs:
        fail("docs/scraped-leads.md לא מתעד את phone_hash כ-PII פסאודונימי")


def phone_hash_privilege_check(db: str) -> None:
    """הרשאה בפועל על כל הפונקציות שבמסד הזה.
    המסד החלקי של הבדיקה הזו אינו כל הסכימה. הסריקה המלאה רצה
    ב-notif_cadence_prefs_test אחרי השחזור של הפרודקשן."""
    leaked = psql(db, sql_text="""
      select coalesce(string_agg(
        p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
        ', ' order by p.proname), '')
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and position('phone_hash' in p.prosrc) > 0
        and (
          has_function_privilege('anon', p.oid, 'EXECUTE')
          or has_function_privilege('authenticated', p.oid, 'EXECUTE')
        )
    """)
    if leaked:
        fail("phone_hash בפונקציה ש-anon או authenticated יכולים להריץ: " + leaked)


def main():
    phone_hash_source_check()
    db = os.environ.get("SCRAPED_MATCH_DB", "scraped_match_test")
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", db])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", db])
    psql(db, sql_text=SETUP)
    psql(db, MIGRATION)
    psql(db, MIGRATION)
    psql(db, FOLLOW)
    psql(db, FOLLOW)
    follow = FOLLOW.read_text(encoding="utf-8")
    if "rk <= greatest(0, v_cap - v_prior)" not in follow:
        fail("התקרה לא מפחיתה את גל 1")
    if "order by s.id" not in follow or "order by id" not in follow:
        fail("הלולאות לא נועלות לפי id")

    flag = psql(db, sql_text="select value::text from public.pricing_config where key = 'scraped_lead_matching_enabled'")
    if flag != "0":
        fail(f"הדגל לא נולד כבוי: {flag}")

    city = "11111111-1111-1111-1111-111111111111"
    hood = "22222222-2222-2222-2222-222222222222"
    agency = "33333333-3333-3333-3333-333333333333"
    a1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"
    a2 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2"
    c1 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1"
    c2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2"
    post = "cccccccc-cccc-cccc-cccc-ccccccccccc1"
    prop_ok = "dddddddd-dddd-dddd-dddd-ddddddddddd1"
    prop_old = "dddddddd-dddd-dddd-dddd-ddddddddddd2"
    prop_off = "dddddddd-dddd-dddd-dddd-ddddddddddd3"

    psql(db, sql_text=f"""
      insert into public.neighborhoods (id, city_id) values ('{hood}', '{city}');
      insert into public.agencies (id, city_id) values ('{agency}', '{city}');
      insert into public.agency_members (id, agency_id, tier) values
        ('{a1}', '{agency}', 'free'),
        ('{a2}', '{agency}', 'mid');
      insert into public.agent_clients
        (id, agent_id, client_kind, status, deal_type, cities, min_rooms, max_rooms, max_price, full_name)
      values
        ('{c1}', '{a1}', 'seeker', 'active', 'sale', array['עפולה'], 3, 4, 1500000, 'דנה כהן'),
        ('{c2}', '{a2}', 'seeker', 'active', 'sale', array['עפולה'], 3, 4, 1500000, 'יוסי לוי');
      insert into public.properties
        (id, agent_id, status, listing_expires_at, city_id, city, neighborhood_id, deal_type, rooms, price, street)
      values
        ('{prop_ok}', '{a1}', 'active', current_date + 30, '{city}', 'עפולה', '{hood}', 'sale', 4, 1400000, 'הנשיא'),
        ('{prop_old}', '{a1}', 'active', current_date - 1, '{city}', 'עפולה', null, 'sale', 4, 1400000, 'ישן'),
        ('{prop_off}', '{a2}', 'unpublished', null, '{city}', 'עפולה', null, 'sale', 4, 1400000, 'טיוטה');
    """)

    def reset_post(kind, rooms="4", budget="1600000", deal="'sale'"):
        rooms_sql = "null" if rooms is None else rooms
        budget_sql = "null" if budget is None else budget
        psql(db, sql_text=f"""
          delete from public.scraped_lead_match_dispatch;
          delete from public.notifications;
          delete from public.leads;
          delete from public.scraped_leads;
          insert into public.scraped_leads (
            id, lead_type, status, source, post_url, external_ref, city, city_id,
            neighborhood_id, deal_type, property_type, rooms, budget, posted_at
          ) values (
            '{post}', '{kind}', 'open_demand', 'facebook_group', 'https://facebook.com/groups/1/posts/1',
            'fb:{kind}', 'עפולה', '{city}', '{hood}', {deal}, 'דירה', {rooms_sql}, {budget_sql}, now()
          );
        """)

    reset_post("owner_inbound")
    n = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if n != "2":
        fail(f"דגל כבוי היה צריך להודיע לשניהם: {n}")
    bodies = psql(db, sql_text="select count(*) from public.notifications where body like '%יש לך לקוח%'")
    if bodies != "0":
        fail("דגל כבוי הוסיף שורת התאמה")
    marked = psql(db, sql_text=f"select demand_notified_at is not null from public.scraped_leads where id = '{post}'")
    if marked != "t":
        fail("דגל כבוי לא סימן שההפצה הסתיימה")
    scores = psql(db, sql_text="select count(*) from public.notifications where match_score is not null")
    if scores != "0":
        fail("דגל כבוי כתב ציון")

    psql(db, sql_text="update public.pricing_config set value = 1 where key = 'scraped_lead_matching_enabled'")
    reset_post("owner_inbound")
    rows = psql(db, sql_text=f"""
      select agent_id::text || '|' || score::text || '|' || match_kind
             || '|' || matched_client_ids::text
        from public.scraped_lead_matches('{post}')
       order by score desc, agent_id
    """)
    lines = [ln for ln in rows.splitlines() if ln]
    if len(lines) != 2:
        fail(f"שתי התאמות לבעלים: {rows}")
    if c2 in lines[0] or c1 not in lines[0] and c1 not in rows:
        fail(f"מזהה לקוח דלף או חסר: {rows}")
    for ln in lines:
        agent, rest = ln.split("|", 1)
        ids = ln.split("|")[-1]
        if agent == a1 and c2 in ids:
            fail("לקוח של סוכן אחר הופיע אצל הראשון")
        if agent == a2 and c1 in ids:
            fail("לקוח פרטי של סוכן אחר הופיע")
    n = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if n != "2":
        fail(f"שניהם מתאימים ולכן יוצאים יחד: {n}")
    line_n = psql(db, sql_text="select count(*) from public.notifications where body like '%יש לך לקוח שמחפש בדיוק כזה%'")
    if line_n != "2":
        fail(f"חסרה שורת הסיבה: {line_n}")
    phone = psql(db, sql_text="select count(*) from public.notifications where body ~ '[0-9]{9}'")
    if phone != "0":
        fail("ההתראה נושאת מספר")

    # רק הראשון מתאים. השני מחכה.
    psql(db, sql_text=f"update public.agent_clients set cities = array['חיפה'] where id = '{c2}'")
    reset_post("owner_inbound")
    n = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if n != "1":
        fail(f"גל ראשון היה צריך נמען אחד: {n}")
    who = psql(db, sql_text="select agent_id::text from public.notifications where type = 'open_demand'")
    if who != a1:
        fail(f"הגל הראשון לא הלך למתאים: {who}")
    again = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if again != "0":
        fail(f"לפני 30 דקות לא אמור לצאת גל שני: {again}")
    still = psql(db, sql_text="select count(*) from public.notifications")
    if still != "1":
        fail("הגל השני יצא מוקדם")
    psql(db, sql_text=f"update public.scraped_leads set match_first_at = now() - interval '31 minutes' where id = '{post}'")
    later = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if later != "1":
        fail(f"אחרי 30 דקות השני היה צריך לקבל: {later}")
    second = psql(db, sql_text=f"select body from public.notifications where agent_id = '{a2}'")
    if "יש לך לקוח" in second:
        fail("למי שאין התאמה נוספה שורת התאמה")
    done = psql(db, sql_text=f"select demand_notified_at is not null from public.scraped_leads where id = '{post}'")
    if done != "t":
        fail("אחרי הגל השני ההפצה לא נסגרה")

    # נתפס: אין גל שני.
    reset_post("owner_inbound")
    psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    psql(db, sql_text=f"""
      update public.scraped_leads
         set claimed_by = '{a1}', match_first_at = now() - interval '31 minutes'
       where id = '{post}'
    """)
    claimed = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if claimed != "0":
        fail(f"ביקוש שנתפס לא אמור להמשיך: {claimed}")
    if psql(db, sql_text="select count(*) from public.notifications") != "1":
        fail("אחרי תפיסה יצאה התראה נוספת")

    # כיבוי הדגל בין הגלים לא שולח שוב למי שכבר קיבל, וסופר אותו בתקרת 15.
    psql(db, sql_text="update public.pricing_config set value = 1 where key = 'notif_burst_demand_fanout'")
    reset_post("owner_inbound")
    if psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')") != "1":
        fail("גל ראשון לפני כיבוי הדגל")
    first_push = psql(db, sql_text=f"select suppress_push from public.notifications where agent_id = '{a1}'")
    if first_push != "f":
        fail(f"הראשון בתקרה היה צריך וואטסאפ: {first_push}")
    psql(db, sql_text="update public.pricing_config set value = 0 where key = 'scraped_lead_matching_enabled'")
    second_n = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if second_n != "1":
        fail(f"אחרי כיבוי הדגל רק מי שנשאר היה צריך לקבל: {second_n}")
    if psql(db, sql_text=f"select count(*) from public.notifications where agent_id = '{a1}'") != "1":
        fail("כיבוי הדגל שלח שוב למי שכבר קיבל")
    second_push = psql(db, sql_text=f"select suppress_push from public.notifications where agent_id = '{a2}'")
    if second_push != "t":
        fail(f"הגל הקודם לא נספר בתקרת 15: {second_push}")
    psql(db, sql_text="""
      update public.pricing_config set value = 15 where key = 'notif_burst_demand_fanout';
      update public.pricing_config set value = 1 where key = 'scraped_lead_matching_enabled';
    """)

    # תקרה שנדלקת בין הגלים סופרת את מי שכבר קיבל. נשארו שניים, המכסה 2, יוצא אחד.
    a3 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3"
    psql(db, sql_text=f"""
      insert into public.agency_members (id, agency_id, tier)
      values ('{a3}', '{agency}', 'mid')
      on conflict (id) do nothing;
    """)
    reset_post("owner_inbound")
    if psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')") != "1":
        fail("גל ראשון לפני הדלקת התקרה")
    psql(db, sql_text="""
      update public.pricing_config set value = 1 where key = 'open_demand_notify_cap_enabled';
      update public.pricing_config set value = 2 where key = 'open_demand_notify_cap';
    """)
    capped = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    if capped != "1":
        fail(f"התקרה לא הורידה את גל 1: {capped}")
    if psql(db, sql_text=f"select count(*) from public.notifications where agent_id = '{a1}'") != "1":
        fail("התקרה שלחה שוב לגל הראשון")
    if psql(db, sql_text="select count(*) from public.notifications") != "2":
        fail("התקרה שלחה יותר מהמקום שנשאר")
    psql(db, sql_text="""
      update public.pricing_config set value = 0 where key = 'open_demand_notify_cap_enabled';
      update public.pricing_config set value = 8 where key = 'open_demand_notify_cap';
    """)

    # שדות חסרים: עדיין התאמה, ציון נמוך יותר מפוסט מלא.
    reset_post("owner_inbound", rooms=None, budget=None)
    low = psql(db, sql_text=f"select score::text from public.scraped_lead_matches('{post}') where agent_id = '{a1}'")
    reset_post("owner_inbound")
    high = psql(db, sql_text=f"select score::text from public.scraped_lead_matches('{post}') where agent_id = '{a1}'")
    if not low or not high or int(low) >= int(high):
        fail(f"שדה חסר לא נשאר ציון נמוך: {low} מול {high}")
    reset_post("owner_inbound", rooms="4", budget=None)
    psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    soft = psql(db, sql_text=f"select body from public.notifications where agent_id = '{a1}'")
    if "בעיר הזו" not in soft or "בדיוק כזה" in soft:
        fail(f"בלי מחיר לא אומרים בדיוק כזה: {soft}")
    if psql(db, sql_text=f"select match_kind from public.scraped_lead_matches('{post}') where agent_id = '{a1}'") != "has_seeker":
        fail("ליד בעלים לא סומן has_seeker")

    # מחפש/ת: נכס פעיל נספר, פג תוקף וטיוטה לא.
    reset_post("seeker_inbound", rooms="4", budget="1600000")
    props = psql(db, sql_text=f"""
      select agent_id::text || '|' || matched_property_ids::text || '|' || score::text
        from public.scraped_lead_matches('{post}')
       order by agent_id
    """)
    if a2 in props:
        fail(f"נכס שלא באוויר נספר: {props}")
    if prop_old in props or prop_off in props:
        fail(f"נכס שפג או טיוטה נכנסו: {props}")
    if prop_ok not in props or "has_property" not in psql(
        db, sql_text=f"select match_kind from public.scraped_lead_matches('{post}')"
    ):
        fail(f"הנכס הפעיל לא בהתאמה: {props}")
    psql(db, sql_text="update public.pricing_config set value = 1 where key = 'scraped_lead_matching_enabled'")
    psql(db, sql_text=f"select public.scraped_lead_notify_demand('{post}')")
    body = psql(db, sql_text=f"select body from public.notifications where agent_id = '{a1}'")
    if "הנשיא" not in body or "4 חד" not in body:
        fail(f"שורת הנכס חסרה: {body}")
    if "ישן" in body or "טיוטה" in body:
        fail("רחוב של נכס לא כשיר נכנס להודעה")

    # הסכמה: ליד בעלים לא הולך ל-free. a1 עולה ל-mid, ורק לו יש לקוח בעיר.
    psql(db, sql_text=f"update public.agency_members set tier = 'mid' where id = '{a1}'")
    psql(db, sql_text=f"""
      delete from public.notifications;
      delete from public.leads;
      delete from public.scraped_lead_match_dispatch;
      delete from public.scraped_leads;
      insert into public.scraped_leads (
        id, lead_type, status, source, post_url, external_ref, city, city_id,
        deal_type, property_type, rooms, budget, move_in, posted_at, raw_name
      ) values (
        '{post}', 'owner_inbound', 'pending_consent', 'facebook_group',
        'https://facebook.com/groups/1/posts/9', 'fb:consent', 'עפולה', '{city}',
        'sale', 'דירה', 4, 1400000, 'מיידי', now(), 'דנה'
      );
    """)
    # a2's client is in Haifa, so only a1 matches. Give a2 a tighter client in Afula with a lower score
    # by leaving cities as Haifa. a1 should win.
    assigned = psql(db, sql_text=f"select public.scraped_lead_set_consent('{post}', 'consented') ->> 'assigned_by'")
    agent = psql(db, sql_text=f"select agent_id::text from public.leads")
    if assigned != "match" or agent != a1:
        fail(f"ההסכמה לא הלכה לציון הגבוה: {assigned} {agent}")
    copied = psql(db, sql_text="select budget::text || '|' || rooms::text || '|' || move_in || '|' || budget_source || '|' || rooms_source || '|' || move_in_source from public.leads")
    if copied != "1400000|4|מיידי|scraped_lead|scraped_lead|scraped_lead":
        fail(f"השדות לא הועתקו: {copied}")
    note = psql(db, sql_text="select body from public.notifications where type = 'new_lead'")
    if "יש לך לקוח" not in note:
        fail(f"התראת הליד בלי שורת ההתאמה: {note}")

    # דגל כבוי: הסבב לפי id, לא לפי ציון. רק ל-a2 יש לקוח בעיר, ועדיין a1 קודם.
    psql(db, sql_text="update public.pricing_config set value = 0 where key = 'scraped_lead_matching_enabled'")
    psql(db, sql_text=f"""
      update public.agent_clients set cities = array['חיפה'] where id = '{c1}';
      update public.agent_clients set cities = array['עפולה'] where id = '{c2}';
    """)
    psql(db, sql_text=f"""
      delete from public.notifications;
      delete from public.leads;
      delete from public.scraped_leads;
      insert into public.scraped_leads (
        id, lead_type, status, source, post_url, external_ref, city, city_id,
        deal_type, property_type, posted_at
      ) values (
        '{post}', 'owner_inbound', 'pending_consent', 'facebook_group',
        'https://facebook.com/groups/1/posts/8', 'fb:rot', 'עפולה', '{city}',
        'sale', 'דירה', now()
      );
    """)
    off = psql(db, sql_text=f"select public.scraped_lead_set_consent('{post}', 'consented') ->> 'assigned_by'")
    who = psql(db, sql_text="select agent_id::text from public.leads")
    if off != "rotation" or who != a1:
        fail(f"דגל כבוי לא נשאר בסבב: {off} {who}")
    if psql(db, sql_text="select count(*) from public.notifications where match_score is not null") != "0":
        fail("דגל כבוי כתב ציון על ליד")

    rest = psql(db, sql_text="select public.scraped_lead_matching_rest()")
    if rest != "0":
        fail(f"גל שני כשהדגל כבוי: {rest}")

    # phone_hash: פוסט חוזר ביום 8, אחרי ש-raw_phone נמחק ביום 7.
    # המספר נבנה במסד (עשר אפסים) ולא מודפס.
    upd = PHONE_HASH.read_text(encoding="utf-8").lower().split("update public.scraped_leads", 1)[1].split(";", 1)[0]
    if "demand_notified_at" in upd or "notify" in upd or "status" in upd:
        fail("המילוי נוגע בעמודה שאינה phone_hash")
    psql(db, sql_text="""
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
      create schema if not exists extensions;
      create extension if not exists pgcrypto with schema extensions;
      create or replace function public.phone_tail9(p text)
      returns text language sql immutable set search_path = '' as $$
        select case when length(regexp_replace(coalesce(p, ''), '\\D', '', 'g')) >= 9
                    then right(regexp_replace(p, '\\D', '', 'g'), 9) end;
      $$;
      create or replace function public.scraped_lead_ref(p_url text)
      returns text language sql immutable as $$ select p_url $$;
      create or replace function public.city_id_for_name(p text)
      returns uuid language sql stable as $$ select null::uuid $$;
      create or replace function public.scraped_lead_no_broker(p text)
      returns boolean language sql immutable as $$ select false $$;
      create temp table phone_fixture (phone text);
      insert into phone_fixture values (repeat('0', 10));
      alter table public.scraped_leads add column if not exists demand_summary text;
      delete from public.notifications;
      delete from public.scraped_leads;
      create unique index if not exists scraped_leads_source_ref_uq
        on public.scraped_leads (source, external_ref);
      insert into public.scraped_leads (
        id, lead_type, status, source, post_url, external_ref, city, city_id,
        posted_at, created_at, raw_phone, demand_notified_at
      ) values (
        'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'seeker_inbound', 'open_demand',
        'facebook_group', 'https://facebook.com/groups/1/posts/1', 'fb:day8',
        'עפולה', '11111111-1111-1111-1111-111111111111',
        now() - interval '8 days', now() - interval '8 days',
        (select phone from phone_fixture), timestamptz '2026-10-01 00:00:00+00'
      );
    """)
    before_n = psql(db, sql_text="select count(*) from public.notifications")
    psql(db, PHONE_HASH)
    psql(db, PHONE_HASH)
    kept = psql(db, sql_text="""
      select (
        phone_hash = encode(extensions.digest(public.phone_tail9(raw_phone) || '|shuk-scraped-v1', 'sha256'), 'hex')
        and demand_notified_at = timestamptz '2026-10-01 00:00:00+00'
        and raw_phone is not null
        and status = 'open_demand'
      )::text
      from public.scraped_leads
      where id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'
    """)
    if kept != "true":
        fail(f"המילוי לא השאיר hash בלי לגעת בשאר: {kept}")
    if psql(db, sql_text="select count(*) from public.notifications") != before_n:
        fail("המילוי כתב התראה")
    phone_hash_privilege_check(db)
    # הפרודקשן שומר את האילוץ כמילול '{a,b}', לא כ-ARRAY['a'::text].
    # שורות עם הערכים שכבר קיימים חייבות לשרוד, וגם ערך שמופיע רק בטקסט
    # (אין לו שורה) חייב להישאר. אחרת האילוץ מצטמצם ל-madlan_free.
    prod_def = "{free_quota,launch_free,paid_10,paid_50,paid_69,premium_free,subscription_unlimited}"
    row_vals = ("subscription_unlimited", "premium_free", "paid_50", "launch_free")
    text_only = ("free_quota", "paid_10", "paid_69")
    psql(db, sql_text=f"""
      alter table public.leads drop constraint if exists leads_quota_source_check;
      alter table public.leads add constraint leads_quota_source_check
        check ((quota_source = any ('{prod_def}'::text[])));
      insert into public.leads (lead_type, status, source, quota_source) values
        {", ".join(f"('owner_inbound', 'unlocked', 'quota_fixture', '{v}')" for v in row_vals)},
        ('owner_inbound', 'masked', 'quota_fixture', null);
    """)
    shown = psql(db, sql_text="""
      select pg_get_constraintdef(oid) from pg_constraint
       where conname = 'leads_quota_source_check' and conrelid = 'public.leads'::regclass
    """)
    if shown != f"CHECK ((quota_source = ANY ('{prod_def}'::text[])))":
        fail(f"האילוץ בבדיקה אינו בצורת הפרודקשן: {shown}")

    def quota_check_values() -> str:
        return psql(db, sql_text=r"""
          select coalesce(string_agg(v, ',' order by v), '')
            from (
              select m[1] as v
                from pg_constraint c
                cross join lateral regexp_matches(
                  pg_get_constraintdef(c.oid), '''([a-z_0-9]+)''', 'g') as m
               where c.conname = 'leads_quota_source_check'
                 and c.conrelid = 'public.leads'::regclass
              union
              select trim(x)
                from pg_constraint c
                cross join lateral regexp_split_to_table(
                  coalesce((regexp_match(pg_get_constraintdef(c.oid), '''\{([^}'']*)\}'''))[1], ''),
                  ',') as x
               where c.conname = 'leads_quota_source_check'
                 and c.conrelid = 'public.leads'::regclass
                 and trim(x) <> ''
            ) s
        """)

    expected = ",".join(sorted((*text_only, *row_vals, "madlan_free")))
    psql(db, MADLAN)
    if quota_check_values() != expected:
        fail(f"אחרי המיגרציה האילוץ איבד ערך: {quota_check_values()}")
    kept_rows = psql(db, sql_text="""
      select (count(*) filter (where quota_source is null))::text
             || '|' ||
             (count(*) filter (where quota_source is not null))::text
        from public.leads where source = 'quota_fixture'
    """)
    if kept_rows != f"1|{len(row_vals)}":
        fail(f"שורות quota_source קיימות נפגעו: {kept_rows}")
    # בלי שורות לערך: רק האיחוד עם מה שכבר בטבלה שומר אותו.
    psql(db, sql_text="""
      alter table public.leads drop constraint leads_quota_source_check;
      alter table public.leads add constraint leads_quota_source_check
        check ((quota_source = any ('{paid_10}'::text[]))) not valid;
    """)
    psql(db, MADLAN)
    after_union = set(quota_check_values().split(","))
    if not {*row_vals, "paid_10", "madlan_free"} <= after_union:
        fail(f"איחוד הערכים מהטבלה נשמט: {sorted(after_union)}")
    # הצורה השנייה: ARRAY['a'::text, ...]. free_quota מופיע רק בה, לא בשורה.
    psql(db, sql_text="""
      alter table public.leads drop constraint leads_quota_source_check;
      alter table public.leads add constraint leads_quota_source_check
        check (quota_source = any (array[
          'subscription_unlimited'::text, 'premium_free'::text,
          'paid_50'::text, 'launch_free'::text, 'free_quota'::text
        ]));
    """)
    shown_array = psql(db, sql_text="""
      select pg_get_constraintdef(oid) from pg_constraint
       where conname = 'leads_quota_source_check' and conrelid = 'public.leads'::regclass
    """)
    if "ARRAY[" not in shown_array:
        fail(f"האילוץ לא נשמר כ-ARRAY: {shown_array}")
    psql(db, MADLAN)
    after_array = set(quota_check_values().split(","))
    if not {*row_vals, "free_quota", "madlan_free"} <= after_array:
        fail(f"פענוח ARRAY איבד ערך: {sorted(after_array)}")
    psql(db, sql_text="""
      update public.scraped_leads
         set raw_phone = null
       where id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'
    """)
    dup = psql(db, sql_text="""
      select public.scraped_lead_add(jsonb_build_object(
        'lead_type', 'seeker_inbound',
        'source', 'facebook_group',
        'external_ref', 'https://facebook.com/groups/1/posts/8001',
        'posted_at', now(),
        'city', 'עפולה',
        'raw_phone', repeat('0', 10)
      )) ->> 'duplicate'
    """)
    if dup != "phone":
        fail(f"פוסט חוזר ביום 8 לא זוהה ככפילות טלפון: {dup}")
    if psql(db, sql_text="select count(*) from public.scraped_leads") != "1":
        fail("הכפילות יצרה שורה חדשה")
    if psql(db, sql_text="select count(*) from public.notifications") != before_n:
        fail("הכפילות כתבה התראה")
    if psql(db, sql_text="""
      select (demand_notified_at = timestamptz '2026-10-01 00:00:00+00'
              and raw_phone is null and phone_hash is not null)::text
        from public.scraped_leads
       where id = 'cccccccc-cccc-cccc-cccc-ccccccccccc1'
    """) != "true":
        fail("הכפילות או המחיקה נגעו ב-demand_notified_at או ב-hash")

    # מדלן: בלי תאריך פרסום, כתובת המודעה היא המזהה, ו-073 לא מאחד מודעות.
    ref_sql = REF_SQL.read_text(encoding="utf-8")
    ref_start = ref_sql.index("create or replace function public.scraped_lead_ref")
    ref_end = ref_sql.index("revoke all on function public.scraped_lead_ref", ref_start)
    psql(db, sql_text=ref_sql[ref_start:ref_end] + """
      alter table public.neighborhoods add column if not exists name text;
      alter table public.scraped_leads alter column id set default gen_random_uuid();
    """)
    canon = psql(db, sql_text="""
      select public.scraped_lead_ref('https://www.madlan.co.il/listings/abc123')
             || '|' ||
             public.scraped_lead_ref('https://m.madlan.co.il/listings/abc123/?utm_source=x')
    """)
    if canon != "madlan.co.il/listings/abc123|madlan.co.il/listings/abc123":
        fail(f"המזהה הקנוני של מדלן: {canon}")

    def add_lead(fields: str) -> str:
        return psql(db, sql_text=f"select public.scraped_lead_add({fields}::jsonb)::text")

    old_fb = add_lead("""jsonb_build_object(
      'lead_type', 'seeker_inbound', 'source', 'facebook_group',
      'external_ref', 'https://facebook.com/groups/1/posts/9001',
      'posted_at', now() - interval '4 days', 'city', 'עפולה', 'raw_phone', '0501111111')""")
    if "post_too_old" not in old_fb:
        fail(f"פייסבוק ישן לא נדחה: {old_fb}")
    missing_at = add_lead("""jsonb_build_object(
      'lead_type', 'seeker_inbound', 'source', 'facebook_group',
      'external_ref', 'https://facebook.com/groups/1/posts/9002',
      'city', 'עפולה', 'raw_phone', '0501111112')""")
    if "missing_posted_at" not in missing_at:
        fail(f"פייסבוק בלי תאריך לא נדחה: {missing_at}")
    bad_source = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'yad2',
      'external_ref', 'https://www.yad2.co.il/item/1',
      'city', 'עפולה', 'raw_phone', '0501111113')""")
    if "invalid_source" not in bad_source:
        fail(f"מקור לא מוכר התקבל: {bad_source}")

    first = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://www.madlan.co.il/listings/aaa111',
      'posted_at', now() - interval '40 days',
      'city', 'עפולה', 'raw_phone', '073-123-4567', 'source_detail', 'עפולה')""")
    if '"success": true' not in first and '"success":true' not in first.replace(" ", ""):
        fail(f"מדלן בלי תאריך אמיתי נדחה: {first}")
    row = psql(db, sql_text="""
      select external_ref || '|' || (phone_hash is null)::text
             || '|' || (posted_at > now() - interval '2 minutes')::text
             || '|' || push_site_only::text
             || '|' || (consent_requested_at is null)::text
        from public.scraped_leads
       where source = 'madlan' and post_url like '%aaa111%'
    """)
    if row != "madlan.co.il/listings/aaa111|true|true|true|true":
        fail(f"מודעת מדלן לא נשמרה לפי הכתובת ובלי hash: {row}")
    second = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://madlan.co.il/listings/bbb222',
      'city', 'עפולה', 'raw_phone', '+972-73-1234567')""")
    if "success" not in second:
        fail(f"מודעה שנייה עם אותו 073 נחסמה: {second}")
    same = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://m.madlan.co.il/listings/aaa111?utm_campaign=a',
      'city', 'עפולה', 'raw_phone', '0502222222')""")
    if '"duplicate": "post"' not in same and '"duplicate":"post"' not in same.replace(" ", ""):
        fail(f"אותה מודעה לא זוהתה ככפילות: {same}")
    real = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://www.madlan.co.il/listings/ccc333',
      'city', 'עפולה', 'raw_phone', '052-333-3333')""")
    if "success" not in real:
        fail(f"מדלן עם נייד אמיתי נדחה: {real}")
    real_dup = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://www.madlan.co.il/listings/ddd444',
      'city', 'עפולה', 'raw_phone', '0523333333')""")
    if "duplicate" not in real_dup or "phone" not in real_dup:
        fail(f"נייד אמיתי במדלן לא אוחד: {real_dup}")
    fb_virtual = add_lead("""jsonb_build_object(
      'lead_type', 'seeker_inbound', 'source', 'facebook_group',
      'external_ref', 'https://facebook.com/groups/1/posts/9003',
      'posted_at', now(), 'city', 'עפולה', 'raw_phone', '0731234567')""")
    if "success" not in fb_virtual:
        fail(f"פוסט פייסבוק עם 073 של מדלן נחסם: {fb_virtual}")
    channels = psql(db, sql_text="""
      select public.lead_source_channel('madlan') || '|' ||
             public.lead_source_channel('facebook_group') || '|' ||
             public.lead_source_channel('homepage_owner_wizard') || '|' ||
             public.lead_source_channel('yad2')
    """)
    if channels != "social|social|homepage|other":
        fail(f"ערוץ המקור השתנה: {channels}")

    named = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://www.madlan.co.il/listings/eee555',
      'city', 'עפולה', 'raw_phone', '054-444-4444', 'source_detail', 'עפולה',
      'consent_requested', true)""")
    if "success" not in named or "consent_deferred" in named:
        fail(f"מודעת מדלן לא נקלטה בלי פניה לבעלים: {named}")
    if psql(db, sql_text="""
      select (consent_requested_at is null)::text from public.scraped_leads
       where external_ref = 'madlan.co.il/listings/eee555'
    """) != "true":
        fail("נרשמה בקשת הסכמה למדלן")
    no_contact = psql(db, sql_text="""
      select public.scraped_lead_set_consent(
        (select id from public.scraped_leads where external_ref = 'madlan.co.il/listings/eee555'),
        'consented') ->> 'error'
    """)
    if no_contact != "no_owner_contact":
        fail(f"הסכמה על מדלן לא נחסמה: {no_contact}")

    psql(db, sql_text=f"""
      update public.scraped_leads set city_id = '{city}'
       where external_ref = 'madlan.co.il/listings/bbb222'
    """)
    bbb = psql(db, sql_text="""
      select id::text from public.scraped_leads
       where external_ref = 'madlan.co.il/listings/bbb222'
    """)
    psql(db, sql_text="""
      update public.pricing_config set value = 0
       where key in ('scraped_lead_matching_enabled', 'open_demand_notify_cap_enabled');
      delete from public.notifications where type = 'open_demand';
    """)
    n_dem = psql(db, sql_text=f"select public.scraped_lead_notify_demand('{bbb}')")
    n_rows = psql(db, sql_text="select count(*) from public.notifications")
    if n_dem != "0" or n_rows != "0":
        fail(f"מדלן בלי תאריך יצר התראה: notify={n_dem} rows={n_rows}")

    # תאריך ידוע וטרי: עד התקרה היומית נדחף, והבאה נשארת באתר.
    psql(db, sql_text="update public.app_config set value = '2' where key = 'madlan_notify_daily_cap'")
    fresh_ids = []
    for n, phone in ((1, "0501000001"), (2, "0501000002"), (3, "0501000003")):
        got = add_lead(f"""jsonb_build_object(
          'lead_type', 'owner_inbound', 'source', 'madlan',
          'external_ref', 'https://www.madlan.co.il/listings/fresh{n}',
          'first_seen_at', now(), 'date_known', true,
          'city', 'עפולה', 'raw_phone', '{phone}')""")
        if "success" not in got:
            fail(f"מודעה טרייה {n} נדחתה: {got}")
    caps = psql(db, sql_text="""
      select (count(*) filter (where not push_site_only))::text || '|' ||
             (count(*) filter (where push_site_only))::text
        from public.scraped_leads
       where external_ref like 'madlan.co.il/listings/fresh%'
    """)
    if caps != "2|1":
        fail(f"תקרת הדחיפה של מדלן: {caps}")
    psql(db, sql_text=f"""
      update public.scraped_leads set city_id = '{city}'
       where external_ref = 'madlan.co.il/listings/fresh1';
      delete from public.notifications;
    """)
    n_fresh = psql(db, sql_text="""
      select public.scraped_lead_notify_demand(
        (select id from public.scraped_leads
          where external_ref = 'madlan.co.il/listings/fresh1'))
    """)
    fresh_note = psql(db, sql_text="""
      select count(*)::text || '|' ||
             (bool_and(not suppress_push))::text || '|' ||
             (bool_and(body like '%073%' and body like '%מעביר את השיחה%'
                       and body like '%חינם, למי שלוחץ ראשון על "אני פונה".%'))::text
        from public.notifications
       where type = 'open_demand'
    """)
    if n_fresh == "0" or fresh_note != f"{n_fresh}|true|true":
        fail(f"מודעת מדלן עם תאריך לא הודיעה: {n_fresh} {fresh_note}")
    before_over = psql(db, sql_text="select count(*) from public.notifications")
    psql(db, sql_text=f"""
      update public.scraped_leads set city_id = '{city}'
       where external_ref = 'madlan.co.il/listings/fresh3'
    """)
    n_over = psql(db, sql_text="""
      select public.scraped_lead_notify_demand(
        (select id from public.scraped_leads
          where external_ref = 'madlan.co.il/listings/fresh3'))
    """)
    after_over = psql(db, sql_text="select count(*) from public.notifications")
    if n_over != "0" or after_over != before_over:
        fail(f"מודעת מדלן מעל התקרה יצרה התראה: {n_over} {before_over}->{after_over}")

    # אחרי 30 יום מותר לקלוט שוב. אין חסימה לצמיתות.
    blocked = psql(db, sql_text="""
      select public.scraped_lead_set_consent(
        (select id from public.scraped_leads where external_ref = 'madlan.co.il/listings/fresh3'),
        'declined') ->> 'status'
    """)
    if blocked != "deleted":
        fail(f"סירוב לא מחק את המודעה: {blocked}")
    psql(db, sql_text="""
      update public.scraped_lead_blocks set expires_at = now() - interval '1 day';
      delete from public.scraped_lead_blocks where expires_at < now();
    """)
    again = add_lead("""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'madlan',
      'external_ref', 'https://www.madlan.co.il/listings/fresh3',
      'city', 'עפולה', 'raw_phone', '0501000009')""")
    if "success" not in again:
        fail(f"קליטה חוזרת אחרי 30 יום נחסמה: {again}")

    psql(db, sql_text="""
      alter table public.agency_members add column if not exists credit_balance numeric default 100;
      update public.agency_members set credit_balance = 100;
      insert into public.leads (lead_type, agent_id, status, source, raw_phone, city)
      values ('owner_inbound', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'masked', 'madlan', '0520000000', 'עפולה');
    """)
    price = psql(db, sql_text="""
      select public.claim_lead(
               (select id from public.leads where source = 'madlan' and status = 'masked' limit 1),
               'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1') ->> 'price_charged'
    """)
    charged = psql(db, sql_text="""
      select (select credit_balance::int::text from public.agency_members
               where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1')
             || '|' ||
             (select quota_source from public.leads where source = 'madlan' and status = 'unlocked' limit 1)
    """)
    if price != "0" or charged != "100|madlan_free":
        fail(f"ליד מדלן חויב: {price} {charged}")

    # ענף הלוח רושם שורת assigned אחת, והמילוי לאחור רץ פעמיים בלי כפילות
    # ובלי התראה. push_site_only לא משתנה.
    psql(db, sql_text=f"""
      create or replace function public.city_id_for_name(p text)
      returns uuid language sql stable as $$
        select '{city}'::uuid where btrim(p) = 'עפולה';
      $$;
      create or replace function public.madlan_switchboard_phone(p_phone text)
      returns boolean language sql immutable as $$
        select regexp_replace(coalesce(p_phone, ''), '\\D', '', 'g')
               ~ '^(972)?0?(73|83|93|33)[0-9]{{7}}$';
      $$;
      alter table public.leads drop constraint if exists leads_quota_source_check;
      update public.pricing_config set value = 1 where key = 'scraped_lead_matching_enabled';
      update public.app_config set value = '50' where key = 'madlan_notify_daily_cap';
    """)
    before_routes = psql(db, sql_text="select count(*) from public.lead_routing_log")
    before_free = psql(db, sql_text="""
      select count(*) from public.leads
       where quota_source in ('yad2_free', 'madlan_free')
    """)
    before_unrouted = psql(db, sql_text="""
      select count(*) from public.notifications where type = 'lead_unrouted'
    """)
    psql(db, BOARD_ROUTING)
    psql(db, BOARD_ROUTING)
    filled = psql(db, sql_text="select count(*) from public.lead_routing_log")
    if int(filled) != int(before_routes) + int(before_free):
        fail(f"המילוי לא כיסה כל ליד לוח בלי שורה: {before_routes}+{before_free} -> {filled}")
    if psql(db, sql_text="select count(*) from public.notifications where type = 'lead_unrouted'") != before_unrouted:
        fail("המילוי עורר התראה")
    leaked = psql(db, sql_text="""
      select count(*) from public.lead_routing_log
       where summary like '%0520000000%'
          or coalesce(city, '') like '%0520000000%'
          or coalesce(property_type, '') like '%0520000000%'
    """)
    if leaked != "0":
        fail("המילוי העתיק טלפון")
    kept_at = psql(db, sql_text="""
      select (r.created_at = l.created_at and r.routing = 'assigned'
              and r.lead_kind = 'agent_owner' and r.recipients = 1)::text
        from public.lead_routing_log r
        join public.leads l on l.id = r.lead_id
       where l.quota_source = 'madlan_free' and l.status = 'unlocked'
       limit 1
    """)
    if kept_at != "true":
        fail(f"המילוי לא שמר את זמן הליד או את השיוך: {kept_at}")
    body = BOARD_ROUTING.read_text(encoding="utf-8")
    lock_at = body.index("pg_advisory_xact_lock")
    count_at = body.index("select count(*)::int into v_used", lock_at)
    if lock_at > count_at:
        fail("המנעול אינו לפני ספירת התקרה")
    if "v_routed := public.log_lead_routing" not in body:
        fail("הרישום אינו בהשמה")
    if "perform public.log_lead_routing" in body or "perform public.scraped_lead_notify_demand" in body:
        fail("perform של מחולל או של היומן")
    phone = "0581000091"
    got = add_lead(f"""jsonb_build_object(
      'lead_type', 'owner_inbound', 'source', 'yad2',
      'external_ref', 'https://www.yad2.co.il/item/route1',
      'first_seen_at', now(), 'date_known', true,
      'city', 'עפולה', 'deal_type', 'sale', 'property_type', 'דירה',
      'rooms', 4, 'budget', 1400000,
      'summary', 'דירת 4 חדרים בעפולה',
      'raw_phone', '{phone}', 'raw_name', 'לא-ביומן')""")
    if "success" not in got or "consented" not in got:
        fail(f"ענף הלוח לא שייך ליד: {got}")
    routed = psql(db, sql_text=f"""
      select count(*)::text || '|' ||
             min(r.routing) || '|' || min(r.lead_kind) || '|' ||
             min(r.recipients)::text || '|' || min(r.assigned_agent_id::text) || '|' ||
             min(r.source) || '|' ||
             (bool_or(r.summary like '%{phone}%'
                      or coalesce(r.city, '') like '%{phone}%'
                      or coalesce(r.property_type, '') like '%{phone}%'
                      or coalesce(r.summary, '') like '%לא-ביומן%'))::text || '|' ||
             (bool_or(r.summary like '%דירה%' and r.property_type = 'דירה'
                      and r.deal_type = 'sale' and r.city = 'עפולה'))::text || '|' ||
             (bool_and(s.push_site_only = false and l.quota_source = 'yad2_free'))::text
        from public.leads l
        join public.lead_routing_log r on r.lead_table = 'leads' and r.lead_id = l.id
        join public.scraped_leads s on s.lead_id = l.id
       where l.source = 'yad2' and l.external_ref = 'yad2.co.il/item/route1'
    """)
    if routed != f"1|assigned|agent_owner|1|{a2}|yad2|false|true|true":
        fail(f"ענף הלוח לא רשם שיוך אחד: {routed}")
    if psql(db, sql_text="select count(*) from public.notifications where type = 'lead_unrouted'") != before_unrouted:
        fail("שיוך הלוח עורר התראה למנהלים")
    wave = psql(db, sql_text="""
      select count(*)::text || '|' ||
             count(*) filter (where type = 'open_demand')::text || '|' ||
             count(*) filter (where type = 'new_lead')::text
        from public.notifications n
        join public.leads l on l.id = n.related_lead_id
       where l.external_ref = 'yad2.co.il/item/route1'
    """)
    if wave != "1|0|1":
        fail(f"הליד החדש לא נשאר עם התראת הליד הקיימת בלבד: {wave}")
    # מילוי על ליד שכבר יש לו שורה, ועל ליד ישן בלי שורה. פעמיים.
    psql(db, sql_text=f"""
      insert into public.leads (
        id, lead_type, agent_id, status, quota_source, source, city,
        deal_type, property_type, created_at
      ) values (
        'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', 'owner_inbound', '{a2}',
        'unlocked', 'yad2_free', 'yad2', 'עפולה', 'rent', 'דירת גן',
        timestamptz '2026-11-15 14:07:38+00'
      );
    """)
    notes_before = psql(db, sql_text="select count(*) from public.notifications")
    psql(db, BOARD_ROUTING)
    psql(db, BOARD_ROUTING)
    again = psql(db, sql_text="""
      select count(*)::text || '|' || min(routing) || '|' ||
             min(lead_kind) || '|' || min(recipients)::text || '|' ||
             (min(created_at) = timestamptz '2026-11-15 14:07:38+00')::text || '|' ||
             (bool_or(summary like '%052%' or summary like '%058%'))::text
        from public.lead_routing_log
       where lead_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1'
    """)
    if again != "1|assigned|agent_owner|1|true|false":
        fail(f"המילוי אינו אידמפוטנטי: {again}")
    still_one = psql(db, sql_text="""
      select count(*) from public.lead_routing_log r
        join public.leads l on l.id = r.lead_id
       where l.external_ref = 'yad2.co.il/item/route1'
    """)
    if still_one != "1":
        fail(f"הרצה שנייה כפלה את שורת הלוח: {still_one}")
    if psql(db, sql_text="select count(*) from public.notifications") != notes_before:
        fail("הרצת המילוי שוב כתבה התראה")
    if psql(db, sql_text="select count(*) from public.notifications where type = 'lead_unrouted'") != before_unrouted:
        fail("המילוי השני עורר התראה")

    # סיבוב לידי לוח. הדגל כבוי חייב לבחור כמו היום, גם כשההיסטוריה
    # הייתה שולחת לסוכן/ת השני/ה.
    psql(db, BOARD_RR)
    psql(db, BOARD_RR)
    psql(db, sql_text=f"""
      alter table public.scraped_leads add column if not exists size_sqm numeric;
      alter table public.scraped_leads add column if not exists floor int;
      alter table public.scraped_leads add column if not exists area_text text;
      alter table public.scraped_leads add column if not exists broker_block boolean not null default false;
      alter table public.scraped_leads add column if not exists is_duplicate boolean not null default false;
      alter table public.scraped_leads add column if not exists duplicate_of uuid;
      alter table public.scraped_leads add column if not exists duplicate_match jsonb;
      alter table public.leads add column if not exists first_response_at timestamptz;
      create table if not exists public.lead_work (
        lead_id uuid not null,
        agent_id uuid not null,
        stage text not null default 'new',
        note text,
        updated_at timestamptz not null default now(),
        primary key (lead_id, agent_id)
      );
      create table if not exists public.agent_calls (
        id uuid primary key default gen_random_uuid(),
        agent_id uuid not null,
        lead_id uuid,
        status text not null default 'answered',
        created_at timestamptz not null default now()
      );
      create or replace function public.scraped_lead_broker_block(p text)
      returns boolean language sql immutable as $$ select false $$;
      create or replace function public.listing_area_text(p text)
      returns text language sql immutable as $$ select nullif(btrim(p), '') $$;
      create or replace function public.board_cross_source_match(
        p_source text, p_city text, p_city_id uuid, p_deal text,
        p_rooms numeric, p_price numeric, p_exclude_lead uuid, p_exclude_inventory uuid
      ) returns jsonb language sql stable as $$ select null::jsonb $$;
      insert into public.app_config (key, value, description) values
        ('yad2_notify_daily_cap', '500', ''),
        ('madlan_notify_daily_cap', '500', '')
      on conflict (key) do update set value = excluded.value;
      update public.pricing_config set value = 1 where key = 'scraped_lead_matching_enabled';
      update public.agent_clients
         set cities = array['עפולה'], deal_type = 'sale', status = 'active',
             client_kind = 'seeker', min_rooms = 3, max_rooms = 4, max_price = 1500000
       where id in ('{c1}', '{c2}');
      update public.leads set source = 'parked_board'
       where source in ('yad2', 'madlan');
    """)
    flags = psql(db, sql_text="""
      select string_agg(key || '=' || value::text, ',' order by key)
        from public.pricing_config where key like 'board_rr%'
    """)
    if flags != "board_rr_agent_daily_cap=1,board_rr_enabled=0,board_rr_noresp_gate=0,board_rr_score_band=0":
        fail(f"הדגלים לא נולדו כבויים: {flags}")
    psql(db, sql_text="update public.pricing_config set value = 7 where key = 'board_rr_enabled'")
    psql(db, BOARD_RR)
    if psql(db, sql_text="select value::text from public.pricing_config where key = 'board_rr_enabled'") != "7":
        fail("הרצה שנייה דרסה את הדגל")
    psql(db, sql_text="update public.pricing_config set value = 0 where key = 'board_rr_enabled'")
    psql(db, BOARD_GATE)
    psql(db, BOARD_GATE)
    if psql(db, sql_text="select value::text from public.pricing_config where key = 'board_rr_enabled'") != "0":
        fail("שער המענה הדליק את הסיבוב")
    if psql(db, sql_text="select value::text from public.pricing_config where key = 'board_rr_noresp_gate'") != "5":
        fail("השער לא נקבע ל-5 לידים")
    psql(db, sql_text="update public.pricing_config set value = 9 where key = 'board_rr_noresp_gate'")
    psql(db, BOARD_GATE)
    if psql(db, sql_text="select value::text from public.pricing_config where key = 'board_rr_noresp_gate'") != "5":
        fail("הרצה שנייה לא החזירה את השער ל-5")
    if psql(db, sql_text="select value::text from public.pricing_config where key = 'board_rr_enabled'") != "0":
        fail("הרצה שנייה של השער הדליקה את הסיבוב")
    idx = psql(db, sql_text="""
      select count(*)::text from pg_indexes
       where schemaname = 'public' and tablename = 'leads'
         and indexdef like '%(agent_id, created_at)%'
    """)
    if idx != "1":
        fail(f"אין אינדקס leads(agent_id, created_at): {idx}")
    priv = psql(db, sql_text="""
      select has_function_privilege('anon', 'public.scraped_lead_pick_agent(uuid,uuid,text,text)', 'execute')::text
             || '|' ||
             has_function_privilege('authenticated', 'public.scraped_lead_pick_agent(uuid,uuid,text,text)', 'execute')::text
             || '|' ||
             has_function_privilege('service_role', 'public.scraped_lead_pick_agent(uuid,uuid,text,text)', 'execute')::text
    """)
    if priv != "false|false|true":
        fail(f"הרשאות scraped_lead_pick_agent: {priv}")

    rr_n = {"n": 0}

    def board_add(source="yad2"):
        rr_n["n"] += 1
        n = rr_n["n"]
        phone = f"059{n:07d}"
        if source == "yad2":
            ref = f"https://www.yad2.co.il/item/rr{n}"
        else:
            ref = f"https://www.madlan.co.il/listings/rr{n}"
        return psql(db, sql_text=f"""
          select (r->>'status') || '|' || coalesce(r->>'agent_id', '')
            from public.scraped_lead_add(jsonb_build_object(
              'lead_type', 'owner_inbound',
              'source', '{source}',
              'external_ref', '{ref}',
              'first_seen_at', now(),
              'date_known', true,
              'city', 'עפולה',
              'deal_type', 'sale',
              'property_type', 'דירה',
              'rooms', 4,
              'budget', 1400000,
              'summary', 'דירת 4 חדרים',
              'raw_phone', '{phone}'
            )) r
        """)

    def plant(agent, age, responded=False):
        stamp = f"now() - interval '{age}'"
        resp = "now()" if responded else "null"
        psql(db, sql_text=f"""
          insert into public.leads (
            lead_type, agent_id, agency_id, status, quota_source, source, city,
            created_at, first_response_at
          ) values (
            'owner_inbound', '{agent}', '{agency}', 'unlocked', 'yad2_free', 'yad2', 'עפולה',
            {stamp}, {resp}
          );
        """)

    def clear_board():
        psql(db, sql_text="""
          update public.leads set source = 'parked_board'
           where source in ('yad2', 'madlan');
        """)

    # a1 קיבל/ה עכשיו, a2 לפני שלושה ימים. סיבוב היה הולך ל-a2.
    # הדגל כבוי: uuid נמוך, a1.
    plant(a1, "0 minutes")
    plant(a2, "3 days")
    off = board_add()
    if off != f"consented|{a1}":
        fail(f"דגל כבוי לא שמר את שובר השוויון: {off}")
    same = psql(db, sql_text=f"""
      with s as (
        select id from public.scraped_leads
         where external_ref = 'yad2.co.il/item/rr1'
      )
      select (
        (select agent_id::text from public.scraped_lead_pick_agent(
           (select id from s), '{city}', 'sale', 'דירה'))
        =
        (select h.agent_id::text
           from public.scraped_lead_matches((select id from s)) h
           join public.agency_members m on m.id = h.agent_id
          where m.active
            and public.agent_works_city(m.id, '{city}')
            and public.agent_handles_type(m.id, 'דירה', 'sale')
          order by h.score desc, m.id
          limit 1)
      )::text
    """)
    if same != "true":
        fail("דגל כבוי סוטה מ-ORDER BY score DESC, agent_id")

    psql(db, sql_text="""
      update public.pricing_config set value = 1 where key = 'board_rr_enabled';
      update public.pricing_config set value = 5 where key = 'board_rr_agent_daily_cap';
      update public.pricing_config set value = 0 where key = 'board_rr_score_band';
      update public.pricing_config set value = 0 where key = 'board_rr_noresp_gate';
    """)
    # a2 ישן יותר. הסיבוב הולך אליו/ה, לא אל uuid הנמוך.
    rotated = board_add()
    if rotated != f"consented|{a2}":
        fail(f"שוויון לא הסתובב אל השיוך הישן: {rotated}")
    # עכשיו a2 הוא/היא החדש/ה. הבא/ה חוזר/ת ל-a1.
    back = board_add()
    if back != f"consented|{a1}":
        fail(f"הסיבוב לא חזר למי שהשיוך שלו/ה ישן יותר: {back}")

    psql(db, sql_text="update public.pricing_config set value = 1 where key = 'board_rr_agent_daily_cap'")
    capped = board_add()
    if capped != "pending_consent|":
        fail(f"תקרה יומית לא החזירה לביקוש הפתוח: {capped}")
    if psql(db, sql_text="""
      select (status = 'pending_consent' and lead_id is null)::text
        from public.scraped_leads
       where external_ref = 'yad2.co.il/item/rr4'
    """) != "true":
        fail("מודעה מעל התקרה לא נשארה ביקוש פתוח")

    # רצועה 0: a3 בציון נמוך נכנס/ת רק אחרי שרצועת ה-70 התרוקנה.
    psql(db, sql_text=f"""
      insert into public.agent_clients
        (id, agent_id, client_kind, status, deal_type, cities, full_name)
      values (
        'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', '{a3}', 'seeker', 'active', 'sale',
        array['עפולה'], 'לקוח חלש'
      );
    """)
    widened = board_add()
    if widened != f"consented|{a3}":
        fail(f"רצועה ריקה לא נפתחה לציון הבא: {widened}")
    exhausted = board_add()
    if exhausted != "pending_consent|":
        fail(f"אחרי שכל הרצועות מלאות לא חזרנו לביקוש הפתוח: {exhausted}")

    # רוחב הרצועה: 0 משאיר את a3 בחוץ, 50 מכניס/ה אותו/ה כי אין לו/ה שיוך.
    clear_board()
    plant(a1, "1 hour")
    plant(a2, "2 hours")
    psql(db, sql_text="""
      update public.pricing_config set value = 5 where key = 'board_rr_agent_daily_cap';
      update public.pricing_config set value = 0 where key = 'board_rr_score_band';
    """)
    narrow = board_add()
    if narrow != f"consented|{a2}":
        fail(f"רצועה 0 כללה ציון נמוך או דילגה על השיוך הישן: {narrow}")
    clear_board()
    plant(a1, "1 hour")
    plant(a2, "2 hours")
    psql(db, sql_text="update public.pricing_config set value = 50 where key = 'board_rr_score_band'")
    wide = board_add()
    if wide != f"consented|{a3}":
        fail(f"רצועה רחבה לא כללה את הציון הנמוך בלי שיוך: {wide}")

    # שער מענה: a1 ישן/ה יותר אבל בלי מענה. a2 חדש/ה וענה/תה.
    clear_board()
    psql(db, sql_text="""
      update public.pricing_config set value = 0 where key = 'board_rr_score_band';
      update public.pricing_config set value = 0 where key = 'board_rr_noresp_gate';
    """)
    plant(a1, "2 days")
    plant(a1, "2 days")
    plant(a2, "1 hour", responded=True)
    gate_off = board_add()
    if gate_off != f"consented|{a1}":
        fail(f"שער כבוי דילג על מי שישן/ה יותר: {gate_off}")
    clear_board()
    plant(a1, "2 days")
    plant(a1, "2 days")
    plant(a2, "1 hour", responded=True)
    psql(db, sql_text="update public.pricing_config set value = 2 where key = 'board_rr_noresp_gate'")
    gated = board_add()
    if gated != f"consented|{a2}":
        fail(f"שער המענה לא דילג על מי שלא ענה/תה: {gated}")
    psql(db, sql_text=f"""
      update public.leads set first_response_at = now()
       where agent_id = '{a1}' and source = 'yad2' and first_response_at is null;
    """)
    answered = board_add()
    if answered != f"consented|{a1}":
        fail(f"מענה אחד לא החזיר את הסוכן/ת לסבב: {answered}")

    # 5 לידים ב-14 יום בלי מענה מדלגים. 4 לא. שלב, הערה ושיחה הם מענה
    # גם בלי first_response_at. מחוץ ל-14 יום לא נספר. דגל כבוי מתעלם.
    def tune_gate(gate, enabled=1):
        psql(db, sql_text=f"""
          update public.pricing_config set value = {enabled} where key = 'board_rr_enabled';
          update public.pricing_config set value = 50 where key = 'board_rr_agent_daily_cap';
          update public.pricing_config set value = 0 where key = 'board_rr_score_band';
          update public.pricing_config set value = {gate} where key = 'board_rr_noresp_gate';
        """)

    probe = psql(db, sql_text=f"""
      insert into public.scraped_leads (
        id, lead_type, status, source, post_url, external_ref, city, city_id,
        deal_type, property_type, rooms, budget, posted_at
      ) values (
        'cccccccc-cccc-cccc-cccc-cccccccccc99', 'owner_inbound', 'pending_consent', 'yad2',
        'https://www.yad2.co.il/item/gate-probe', 'yad2.co.il/item/gate-probe',
        'עפולה', '{city}', 'sale', 'דירה', 4, 1400000, now()
      )
      on conflict (source, external_ref) do update set rooms = 4
      returning id::text
    """)

    def who():
        return psql(db, sql_text=f"""
          select coalesce(agent_id::text, '')
            from public.scraped_lead_pick_agent('{probe}', '{city}', 'sale', 'דירה')
        """)

    clear_board()
    psql(db, sql_text="delete from public.lead_work; delete from public.agent_calls;")
    tune_gate(5)
    for _ in range(4):
        plant(a1, "3 days")
    plant(a2, "1 hour", responded=True)
    if who() != a1:
        fail("4 לידים בלי מענה דילגו על הסוכן/ת")
    plant(a1, "3 days")
    if who() != a2:
        fail("5 לידים בלי מענה לא דילגו")
    lead_id = psql(db, sql_text=f"""
      select id::text from public.leads
       where agent_id = '{a1}' and source = 'yad2' and first_response_at is null
       order by created_at limit 1
    """)
    psql(db, sql_text=f"""
      insert into public.lead_work (lead_id, agent_id, stage)
      values ('{lead_id}', '{a1}', 'contacted');
    """)
    if who() != a1:
        fail("שלב טיפול לא נחשב מענה")
    psql(db, sql_text=f"""
      update public.lead_work set stage = 'new', note = 'חזרתי אליו'
       where lead_id = '{lead_id}' and agent_id = '{a1}';
    """)
    if who() != a1:
        fail("הערה בכרטיס לא נחשבה מענה")
    psql(db, sql_text=f"""
      update public.lead_work set stage = 'new', note = null
       where lead_id = '{lead_id}' and agent_id = '{a1}';
    """)
    if who() != a2:
        fail("שלב חדש בלי הערה נחשב מענה")
    psql(db, sql_text=f"""
      insert into public.agent_calls (agent_id, lead_id, status)
      values ('{a1}', '{lead_id}', 'missed');
    """)
    if who() != a1:
        fail("שיחה על הליד לא נחשבה מענה")
    psql(db, sql_text="delete from public.agent_calls;")
    clear_board()
    for _ in range(5):
        plant(a1, "15 days")
    plant(a2, "1 hour", responded=True)
    if who() != a1:
        fail("לידים מלפני 15 יום נכנסו לחלון של 14")
    psql(db, sql_text="update public.pricing_config set value = 0 where key = 'board_rr_enabled'")
    clear_board()
    for _ in range(5):
        plant(a1, "3 days")
    plant(a2, "1 hour", responded=True)
    off_gate = who()
    if off_gate != a1:
        fail(f"דגל כבוי הפעיל את שער המענה: {off_gate}")
    psql(db, sql_text="""
      update public.pricing_config set value = 1 where key = 'board_rr_enabled';
      update public.pricing_config set value = 5 where key = 'board_rr_agent_daily_cap';
      update public.pricing_config set value = 0 where key = 'board_rr_score_band';
      update public.pricing_config set value = 0 where key = 'board_rr_noresp_gate';
    """)

    # שתי קליטות במקביל, מקורות שונים, בלי מנעול משותף של התקרה.
    clear_board()
    psql(db, sql_text=f"""
      update public.agent_clients set cities = array['חיפה']
       where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3';
      update public.pricing_config set value = 5 where key = 'board_rr_agent_daily_cap';
      update public.pricing_config set value = 0 where key = 'board_rr_score_band';
      update public.pricing_config set value = 0 where key = 'board_rr_noresp_gate';
    """)
    pair = []
    procs = []
    for source in ("yad2", "madlan"):
        rr_n["n"] += 1
        n = rr_n["n"]
        phone = f"059{n:07d}"
        if source == "yad2":
            ref = f"https://www.yad2.co.il/item/rr{n}"
        else:
            ref = f"https://www.madlan.co.il/listings/rr{n}"
        sql = f"""
          select (r->>'agent_id')
            from public.scraped_lead_add(jsonb_build_object(
              'lead_type', 'owner_inbound',
              'source', '{source}',
              'external_ref', '{ref}',
              'first_seen_at', now(),
              'date_known', true,
              'city', 'עפולה',
              'deal_type', 'sale',
              'property_type', 'דירה',
              'rooms', 4,
              'budget', 1400000,
              'raw_phone', '{phone}'
            )) r
        """
        procs.append(subprocess.Popen(
            ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", db, "-c", sql],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
        ))
    for proc in procs:
        out, err = proc.communicate(timeout=30)
        if proc.returncode != 0:
            fail(f"קליטה מקבילה נכשלה: {err or out}")
        pair.append(out.strip())
    if sorted(pair) != sorted([a1, a2]):
        fail(f"שתי קליטות במקביל בחרו אותו סוכן/ת: {pair}")

    # אחרי הניקוי שניהם בלי שיוך, אז המחכה למנעול חייב ליפול על ה-uuid הנמוך.
    clear_board()
    holder = subprocess.Popen(
        ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-d", db, "-c",
         "begin; select pg_advisory_xact_lock(881151303); select pg_sleep(5); commit;"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    seen = False
    for _ in range(60):
        held = psql(db, sql_text="""
          select count(*)::text from pg_locks
           where locktype = 'advisory' and granted
             and classid = 0 and objid = 881151303
        """)
        if held != "0":
            seen = True
            break
        time.sleep(0.05)
    if not seen:
        holder.kill()
        fail("המנעול 881151303 לא נתפס")
    t0 = time.monotonic()
    locked = board_add()
    waited = time.monotonic() - t0
    holder.wait(timeout=15)
    if locked != f"consented|{a1}":
        fail(f"אחרי המנעול השיוך השתבש: {locked}")
    if waited < 1.5:
        fail(f"הבחירה לא חיכתה למנעול 881151303: {waited:.2f}s")

    # דגל כבוי: אותה קליטה לא נוגעת ב-881151303, גם כשמישהו מחזיק אותו.
    psql(db, sql_text="update public.pricing_config set value = 0 where key = 'board_rr_enabled'")
    holder_off = subprocess.Popen(
        ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-d", db, "-c",
         "begin; select pg_advisory_xact_lock(881151303); select pg_sleep(3); commit;"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    seen_off = False
    for _ in range(60):
        held_off = psql(db, sql_text="""
          select count(*)::text from pg_locks
           where locktype = 'advisory' and granted
             and classid = 0 and objid = 881151303
        """)
        if held_off != "0":
            seen_off = True
            break
        time.sleep(0.05)
    if not seen_off:
        holder_off.kill()
        fail("מנעול הבדיקה לדגל כבוי לא נתפס")
    t0 = time.monotonic()
    unlocked = board_add()
    waited_off = time.monotonic() - t0
    still_held = psql(db, sql_text="""
      select count(*)::text from pg_locks
       where locktype = 'advisory' and granted
         and classid = 0 and objid = 881151303
    """)
    holder_off.wait(timeout=10)
    if unlocked != f"consented|{a1}":
        fail(f"דגל כבוי תחת מנעול תפוס לא שמר את הבחירה: {unlocked}")
    if waited_off >= 1.0 or still_held == "0":
        fail(f"דגל כבוי נעל 881151303: {waited_off:.2f}s, המנעול אחרי הקליטה {still_held}")

    # סולם הניקוד האמיתי קופץ ב-10 לפחות. כדי לבדוק רוחב 1 ו-2
    # מחליפים את ההתאמה בציונים 70, 69 ו-68.
    psql(db, sql_text=f"""
      create or replace function public.scraped_lead_matches(p_id uuid)
      returns table (
        agent_id uuid, score int, match_kind text,
        matched_client_ids uuid[], matched_property_ids uuid[], exact boolean
      )
      language sql stable security definer set search_path = ''
      as $$
        select v.agent_id, v.score, 'has_seeker'::text,
               '{{}}'::uuid[], '{{}}'::uuid[], false
          from (values
            ('{a1}'::uuid, 70),
            ('{a2}'::uuid, 69),
            ('{a3}'::uuid, 68)
          ) as v(agent_id, score);
      $$;
      update public.pricing_config set value = 1 where key = 'board_rr_enabled';
      update public.pricing_config set value = 5 where key = 'board_rr_agent_daily_cap';
      update public.pricing_config set value = 0 where key = 'board_rr_noresp_gate';
      update public.agency_members set active = true where id in ('{a1}', '{a2}', '{a3}');
    """)

    def picked():
        return psql(db, sql_text=f"""
          select coalesce(agent_id::text, '')
            from public.scraped_lead_pick_agent(
              '00000000-0000-0000-0000-000000000099', '{city}', 'sale', 'דירה')
        """)

    clear_board()
    plant(a1, "0 minutes")
    psql(db, sql_text="update public.pricing_config set value = 1 where key = 'board_rr_score_band'")
    band1 = picked()
    if band1 != a2:
        fail(f"רוחב 1 לא כלל ציון במרחק 1 (69 מול 70): {band1}")
    psql(db, sql_text=f"update public.agency_members set active = false where id = '{a2}'")
    band1_far = picked()
    psql(db, sql_text=f"update public.agency_members set active = true where id = '{a2}'")
    if band1_far != a1:
        fail(f"רוחב 1 כלל ציון במרחק 2: {band1_far}")

    clear_board()
    plant(a1, "0 minutes")
    plant(a2, "0 minutes")
    psql(db, sql_text="update public.pricing_config set value = 2 where key = 'board_rr_score_band'")
    band2 = picked()
    if band2 != a3:
        fail(f"רוחב 2 לא כלל ציון במרחק 2 (68 מול 70): {band2}")

    psql(db, sql_text="update public.pricing_config set value = 0 where key = 'board_rr_enabled'")
    phone_hash_privilege_check(db)
    print("scraped lead matching: ok")


if __name__ == "__main__":
    main()
