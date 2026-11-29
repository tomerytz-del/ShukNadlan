#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""תקרת יום יזומה, ופרץ match_digest שנעצר אחרי חניה אחת בחלון.

דפוסים אנונימיים מ-23.11 (פרץ חניות של אותו סיכום) ומ-24.11
(ליד, יומן, שני סיכומים וארבע הצעות שת"פ). בלי שמות ובלי טלפונים.

    python3 scripts/proactive_daily_cap_test.py
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MIG = ROOT / "supabase/migrations/20271205140000_proactive_wa_daily_cap.sql"
DB = os.environ.get("PROACTIVE_CAP_TEST_DB", "proactive_daily_cap_test")
AGENT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"
TIER1 = {"new_lead", "showcase_meeting", "agenda_reminder", "ops_alert"}


def fail(msg: str) -> None:
    print(f"✗ {msg}")
    sys.exit(1)


def psql(sql: str) -> str:
    proc = subprocess.run(
        ["psql", "-v", "ON_ERROR_STOP=1", "-d", DB, "-At", "-c", sql],
        text=True, capture_output=True,
    )
    if proc.returncode != 0:
        fail(f"psql נכשל:\n{proc.stderr}\n{sql[:800]}")
    return proc.stdout.strip()


def at(local: str) -> str:
    return f"(timestamp '{local}' at time zone 'Asia/Jerusalem')"


def extract(src: str, name: str) -> str:
    marker = f"create or replace function public.{name}"
    start = src.find(marker)
    if start < 0:
        fail(f"אין {name}")
    rest = src[start:]
    q = rest.find("$$")
    if q < 0:
        fail(f"אין גוף ל-{name}")
    end = rest.find("$$", q + 2)
    if end < 0:
        fail(f"גוף {name} לא נסגר")
    return rest[: end + 2] + ";"


def source_checks(src: str) -> None:
    if "('notif_proactive_daily_cap', 12," not in src:
        fail("התקרה לא נולדת 12")
    if "on conflict (key) do nothing" not in src:
        fail("ריצה חוזרת עלולה לדרוס ערך שכבר הוגדר")
    if "function public.notification_push_has_backlog" in src:
        fail("המיגרציה נוגעת ב-has_backlog")
    for needle in ("1306", "1307", "1315", "1316"):
        if needle in src:
            fail(f"המיגרציה מזכירה נכס {needle}")
    due = extract(src, "notification_push_due_agents")
    if due.count("whatsapp_template_cap_on()") != 1:
        fail("due_agents קורא ל-whatsapp_template_cap_on יותר מפעם אחת")
    for needle in (
        "not c.cap_on",
        "cross join cfg c",
        "coalesce(pro.n, 0) >= cfg.proactive_cap",
        "t = any(cfg.tier1)",
        "notification_digest_sent_this_window",
        "not public.notification_wa_digest_type(t)",
        "notification_agent_send_quiet",
        "window_on",
        "agent_backlog_waiting",
    ):
        if needle not in due:
            fail(f"due_agents בלי {needle}")
    window = extract(src, "notification_digest_sent_in_window")
    if "skipped_template_cap" not in window:
        fail("חניה בחלון לא סוגרת ניסיון שני")
    if "whatsapp_status in ('sent', 'pending')" not in window:
        fail("שליחה בחלון הפסיקה להיספר")
    lead = extract(src, "lead_wa_digest_cap_allows")
    if "template_cap_digest_reserved" not in lead or "whatsapp_template_cap_digest_allow_reserved" not in lead:
        fail("חריץ שמור עדיין נדחה ב-lead_wa_digest_cap_allows")
    offers = extract(src, "property_offers_claim")
    if "r.sent_24h + r.rn <= 4" not in offers or "r.rn <= 2" not in offers:
        fail("תקרת 4/24 שעות או 2 בסבב ירדה מהצעות הנכס")
    if "r.proactive_n + r.rn - 1 < public.notification_proactive_daily_cap()" not in offers:
        fail("הצעת נכס לא נכנסת לתקרה המשותפת")
    reminders = extract(src, "agent_reminder_due_agents")
    if "r.tier in ('mid', 'premium')" not in reminders:
        fail("מסלול חינם חזר לקבל וואטסאפ")
    if "array_remove(ch.channels, 'whatsapp')" not in reminders:
        fail("מעל התקרה הוואטסאפ של התזכורת לא יורד")
    if "array['email']" not in reminders:
        fail("נפילת מסלול חינם למייל נעלמה")
    tier = extract(src, "notification_proactive_tier1_types")
    for kind in ("new_lead", "showcase_meeting", "agenda_reminder", "ops_alert"):
        if kind not in tier:
            fail(f"שורה 1 בלי {kind}")
    if "showcase_activity" in tier:
        fail("showcase_activity נספר כשורה 1")


def allows(tier1: bool, local: str) -> bool:
    return psql(
        "select public.notification_proactive_allows("
        f"'{AGENT}', {'true' if tier1 else 'false'}, {at(local)})"
    ) == "t"


def window_blocked(local: str) -> bool:
    return psql(
        f"select public.notification_digest_sent_in_window('{AGENT}', {at(local)})"
    ) == "t"


def sent_today(local: str) -> int:
    return int(psql(
        f"select public.notification_proactive_sent_today('{AGENT}', {at(local)})"
    ))


def insert_push(local: str, types: list[str], status: str) -> None:
    arr = "array[" + ",".join(f"'{t}'" for t in types) + "]::text[]"
    psql(
        "insert into public.notification_push_log "
        "(agent_id, types, whatsapp_status, channel_mode, created_at) values ("
        f"'{AGENT}', {arr}, '{status}', 'template', {at(local)})"
    )


def insert_offer(local: str) -> None:
    psql(
        "insert into public.agent_property_offers (agent_id, kind, created_at) values ("
        f"'{AGENT}', 'share', {at(local)})"
    )


def reset_agent() -> None:
    psql(f"delete from public.notification_push_log where agent_id = '{AGENT}'")
    psql(f"delete from public.agent_property_offers where agent_id = '{AGENT}'")
    psql(f"delete from public.agent_reminder_log where agent_id = '{AGENT}'")


def decide(local: str, types: list[str]) -> str:
    """אותו סדר כמו due_agents: חלון תקציר שכבר נוסה, ואז התקרה. שורה 1 יוצאת."""
    digest = set(psql("select unnest(public.notification_wa_digest_types())").split())
    digestish = [t for t in types if t in digest]
    tier = [t for t in types if t in TIER1]
    rest = [t for t in types if t not in digest and t not in TIER1]
    if digestish and window_blocked(local):
        rest = []
        digestish = []
        if not tier:
            return "wait_window"
    pending = digestish + rest
    if pending and not allows(False, local):
        if tier:
            return "send_tier1"
        return "wait_cap"
    if tier and not pending:
        return "send_tier1"
    return "send"


def record_send(local: str, types: list[str], kind: str) -> None:
    if kind == "offer":
        insert_offer(local)
    else:
        insert_push(local, types, "sent")


def replay(events: list[tuple[str, list[str], str]]) -> tuple[list[str], list[str]]:
    sent: list[str] = []
    waited: list[str] = []
    for local, types, kind in events:
        if kind == "offer":
            choice = "send" if allows(False, local) else "wait_cap"
        else:
            choice = decide(local, types)
        label = "+".join(types) if types else kind
        if choice.startswith("send"):
            record_send(local, types, kind)
            sent.append(label)
        else:
            waited.append(f"{choice}:{label}")
    return sent, waited


def setup(src: str) -> None:
    subprocess.run(["dropdb", "--if-exists", DB], check=False)
    subprocess.run(["createdb", DB], check=True)
    psql("""
create table public.pricing_config (key text primary key, value int, description text);
insert into public.pricing_config (key, value) values
  ('notif_digest_window_minutes', 15),
  ('notif_proactive_daily_cap', 12);
create table public.notification_push_log (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid,
  types text[],
  channel_mode text,
  whatsapp_status text,
  created_at timestamptz default now()
);
create table public.agent_reminder_log (
  agent_id uuid,
  email_status text,
  whatsapp_status text,
  created_at timestamptz default now()
);
create table public.agent_property_offers (
  agent_id uuid,
  kind text,
  created_at timestamptz default now()
);
create function public.whatsapp_template_local_day(p_at timestamptz)
returns date language sql immutable as $$
  select (p_at at time zone 'Asia/Jerusalem')::date $$;
create function public.notification_push_log_holds(p_status text, p_created timestamptz)
returns boolean language sql stable as $$
  select p_status in ('sent', 'skipped')
      or (p_status = 'pending' and p_created > now() - interval '30 minutes') $$;
create function public.agent_reminder_log_holds(p_email text, p_whatsapp text, p_created timestamptz)
returns boolean language sql stable as $$
  select p_email = 'sent' or p_whatsapp = 'sent'
      or ((p_email = 'pending' or p_whatsapp = 'pending')
          and p_created > now() - interval '30 minutes') $$;
create function public.whatsapp_template_cap_digest_open_at(p_now timestamptz)
returns boolean language sql stable as $$
  with clock as (
    select extract(hour from (p_now at time zone 'Asia/Jerusalem'))::int * 60
         + extract(minute from (p_now at time zone 'Asia/Jerusalem'))::int as minute
  )
  select exists (
    select 1 from clock, (values (510), (780), (1050)) w(m)
     where abs(clock.minute - w.m) <= 15
  ) $$;
create function public.notification_wa_digest_types()
returns text[] language sql immutable as $$
  select array['open_demand','match_digest','client_match','listing_match',
    'share_digest','system','platform_signup','leads_digest','digest',
    'burst_digest','deal_sync_summary']::text[] $$;
""")
    for name in (
        "notification_proactive_tier1_types",
        "notification_proactive_daily_cap",
        "notification_proactive_counts",
        "notification_proactive_sent_today",
        "notification_proactive_allows",
        "notification_digest_sent_in_window",
    ):
        psql(extract(src, name))


def gilad_pattern() -> None:
    """23.11: סיכום אחד בבוקר, תזכורת יומן, ואז חניה אחת ב-17:15 שלא חוזרת."""
    psql("update public.pricing_config set value = 6 where key = 'notif_proactive_daily_cap'")
    reset_agent()
    sent, waited = replay([
        ("2026-11-23 08:30", ["match_digest"], "push"),
        ("2026-11-23 10:00", ["agenda_reminder"], "push"),
    ])
    if sent != ["match_digest", "agenda_reminder"]:
        fail(f"בוקר 23.11: {sent}")
    if sent_today("2026-11-23 16:00") != 1:
        fail("תזכורת יומן נספרה בתקרה")
    insert_push("2026-11-23 17:15", ["match_digest"], "skipped_template_cap")
    burst = [
        "2026-11-23 17:20", "2026-11-23 17:25", "2026-11-23 17:30",
        "2026-11-23 17:35", "2026-11-23 17:40", "2026-11-23 17:45",
    ]
    for local in burst:
        choice = decide(local, ["match_digest"])
        if choice != "wait_window":
            fail(f"{local} חזר על הסיכום: {choice}")
    if decide("2026-11-23 17:25", ["agenda_reminder"]) != "send_tier1":
        fail("תזכורת יומן נחסמה באמצע הפרץ")
    if decide("2026-11-23 17:25", ["new_lead"]) != "send_tier1":
        fail("ליד חדש נחסם באמצע הפרץ")
    if decide("2026-11-23 17:25", ["ops_alert"]) != "send_tier1":
        fail("ops_alert נחסם באמצע הפרץ")
    if window_blocked("2026-11-24 08:20"):
        fail("חלון הבוקר שלמחרת נשאר סגור בגלל החניה של אתמול")
    rows = int(psql(
        "select count(*) from public.notification_push_log "
        f"where agent_id = '{AGENT}' and whatsapp_status = 'skipped_template_cap'"
    ))
    if rows != 1:
        fail(f"נוספו חניות מעבר לראשונה: {rows}")
    nontier = int(psql(
        "select count(*) from public.notification_push_log "
        f"where agent_id = '{AGENT}' and whatsapp_status = 'sent' "
        "and not (types && public.notification_proactive_tier1_types())"
    ))
    if nontier != 1:
        fail(f"יזומות שאינן שורה 1 ב-23.11: {nontier}")


def nissim_pattern(cap: int) -> tuple[list[str], list[str]]:
    """24.11: lead_digest, יומן, סיכום כפול, סיכום, וארבע הצעות שת"פ."""
    psql(f"update public.pricing_config set value = {cap} where key = 'notif_proactive_daily_cap'")
    reset_agent()
    return replay([
        ("2026-11-24 09:00", ["lead_digest"], "push"),
        ("2026-11-24 09:09", ["agenda_reminder"], "push"),
        ("2026-11-24 12:45", ["match_digest", "share_digest"], "push"),
        ("2026-11-24 14:00", ["offer:share"], "offer"),
        ("2026-11-24 17:20", ["match_digest"], "push"),
        ("2026-11-24 18:20", ["offer:share"], "offer"),
        ("2026-11-24 19:00", ["offer:share"], "offer"),
        ("2026-11-24 19:10", ["offer:share"], "offer"),
    ])


def nissim_checks() -> None:
    sent, waited = nissim_pattern(6)
    nontier = [s for s in sent if s != "agenda_reminder"]
    if "agenda_reminder" not in sent:
        fail("היומן לא יצא כשהתקרה 6")
    if len(nontier) != 6:
        fail(f"בתקרה 6 יצאו {len(nontier)} יזומות: {sent}")
    if waited != ["wait_cap:offer:share"]:
        fail(f"ההצעה הרביעית לא חיכתה: {waited}")
    if sent_today("2026-11-24 20:00") != 6:
        fail("המונה אחרי 24.11 אינו 6")
    sent12, waited12 = nissim_pattern(12)
    if waited12:
        fail(f"ברירת המחדל 12 חסמה: {waited12} מתוך {sent12}")
    if len([s for s in sent12 if s != "agenda_reminder"]) != 7:
        fail(f"ב-12 לא יצאו כל היזומות: {sent12}")


def reminder_counts() -> None:
    psql("update public.pricing_config set value = 6 where key = 'notif_proactive_daily_cap'")
    reset_agent()
    psql(
        "insert into public.agent_reminder_log (agent_id, whatsapp_status, created_at) values ("
        f"'{AGENT}', 'sent', {at('2026-11-24 08:00')})"
    )
    if sent_today("2026-11-24 08:05") != 1:
        fail("תזכורת וואטסאפ לא נספרת")
    psql(
        "insert into public.agent_reminder_log (agent_id, email_status, whatsapp_status, created_at) values ("
        f"'{AGENT}', 'sent', null, {at('2026-11-24 08:10')})"
    )
    if sent_today("2026-11-24 08:15") != 1:
        fail("מייל בלי וואטסאפ נספר בתקרה")
    psql("delete from public.pricing_config where key = 'notif_proactive_daily_cap'")
    if psql("select public.notification_proactive_daily_cap()") != "12":
        fail("חסר מפתח לא חוזר ל-12")


def main() -> int:
    src = MIG.read_text(encoding="utf-8")
    source_checks(src)
    setup(src)
    gilad_pattern()
    nissim_checks()
    reminder_counts()
    print("✓ תקרה 6 עוצרת יזומות, שורה 1 יוצאת, ופרץ החניות לא נכתב שוב.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
