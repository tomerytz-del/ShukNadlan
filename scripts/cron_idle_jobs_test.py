#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ארבעה jobs של "כל דקה" עוברים לכל 5 דקות (20280409090000).

    python3 scripts/cron_idle_jobs_test.py

שלושה חלקים:
1. סימולציה - על תמונת התזמונים הפעילים בפרודקשן (19.12.2026) סופרים כמה
   jobs מתחילים בכל דקה של השעה, לפני המיגרציה ואחריה.
2. share-digest - לכל ערך של share_digest_hhmm (כל דקה ביום), כל אחת משש
   המשבצות של 5 דקות מקבלת הרצה בתוך חלון 30 הדקות. זה התנאי שבלעדיו סוכן/ת
   מפסיד/ה את הסיכום של היום בשקט.
3. Postgres מקומי - סכימת cron מדומה, המיגרציה רצה פעמיים, job שהתזמון שלו
   כבר שונה ביד נשאר כמו שהוא, ו-job חסר אינו גורם ל-job אחר להשתנות.
"""

import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIG = ROOT / "supabase/migrations/20280409090000_cron_idle_jobs_every_5.sql"
DB = os.environ.get("CRON_IDLE_DB", "cron_idle_test")

# שדה הדקות של כל job פעיל שרץ לפחות פעם בשעה (cron.job, 19.12.2026).
HOURLY = {
    "agent-agenda-dispatch": "*", "client-match-digest": "*",
    "csm-gcal-sync": "*", "csm-notify": "*", "google-calendar-sync": "*",
    "meeting-client-dispatch": "*", "share-digest": "*",
    "showing-coord": "*", "showing-coord-briefs": "*",
    "plan-models-refund-stuck": "*/10", "property-offers": "*/10",
    "expire-promotions": "*/15", "saved-search-notify": "*/2",
    "agent-agenda-daily": "*/5", "board-price-drop": "*/5",
    "missed-call-sla-alerts": "*/5", "notification-push": "*/5",
    "email-intake": "1-59/2", "property-marketing-publish": "1-59/5",
    "showcase-wa": "1-59/5", "open-house-notify": "11-59/15",
    "agent-reminders": "15", "billing-renew": "17",
    "deal-sync-close-stale": "17", "market-snapshots-refresh": "17",
    "plan-posters-sweep": "17", "planning-backfill": "17",
    "saved-search-expire-alerts": "17", "geocode-backfill": "2-59/5",
    "property-description": "2-59/5", "ads-leads-sync": "20",
    "neighborhood-deal-stats": "22", "neighborhood-pages-refresh": "23",
    "scraped-leads-lifecycle": "29", "csm-mentor-tips": "3-59/10",
    "ai-cache-warm": "3-59/5", "property-video-reconcile": "3-59/5",
    "lead-response-escalations": "4-59/15",
    "visualization-backfill-drain": "4-59/5",
    "wallet-topup-reconcile": "4-59/5", "deal-city-stats-refresh": "41",
    "platform-budget-notify": "41", "property-publications-expire": "41",
    "city-price-table-refresh": "44", "property-descriptions-expire": "47",
    "scraped-lead-matching-rest": "6-59/10", "agent-agenda-auto": "7",
    "expire-open-house": "7-59/15", "building-developer-ask": "8-59/10",
    "admin-inbox-overdue": "9-59/15",
}

PEAK_BEFORE = 18
PEAK_MAX_AFTER = 14
# נשארים כל דקה בכוונה - הנימוק בראש המיגרציה.
STAY = {"csm-notify", "agent-agenda-dispatch", "meeting-client-dispatch",
        "google-calendar-sync", "client-match-digest"}

fails = []


def check(ok, msg):
    print(("  ✓ " if ok else "  ✗ ") + msg)
    if not ok:
        fails.append(msg)


def minutes(field):
    """שדה הדקות של cron -> קבוצת הדקות בשעה."""
    out = set()
    for part in field.split(","):
        step = 1
        if "/" in part:
            part, s = part.split("/")
            step = int(s)
        if part == "*":
            lo, hi = 0, 59
        elif "-" in part:
            lo, hi = (int(x) for x in part.split("-"))
        else:
            lo = hi = int(part)
        out.update(range(lo, hi + 1, step))
    return out


def peak(jobs):
    load = [0] * 60
    for field in jobs.values():
        for m in minutes(field):
            load[m] += 1
    return max(load), load


def mapping():
    rows = re.findall(
        r"\('([a-z0-9-]+)',\s*'([^']+)',\s*'([^']+)'\)", MIG.read_text(encoding="utf-8"))
    return {name: (old, new) for name, old, new in rows}


def simulate(mp):
    print("סימולציה")
    before, _ = peak(HOURLY)
    check(before == PEAK_BEFORE, "לפני: שיא של %d jobs בדקה (נמדד %d)" % (PEAK_BEFORE, before))
    after_jobs = dict(HOURLY)
    for name, (old, new) in mp.items():
        o, n = old.split()[0], new.split()[0]
        check(HOURLY.get(name) == o == "*",
              "%s: התזמון הישן במיגרציה הוא מה שבפרודקשן (כל דקה)" % name)
        check(old.split()[1:] == new.split()[1:] == ["*"] * 4,
              "%s: רק שדה הדקות משתנה" % name)
        check(len(minutes(n)) == 12, "%s: כל 5 דקות" % name)
        check(0 not in minutes(n), "%s: לא על הדקה העגולה" % name)
        after_jobs[name] = n
    check(not (STAY & set(mp)), "חמשת ה-jobs שנשארים כל דקה אינם במיגרציה")
    after, load = peak(after_jobs)
    check(after <= PEAK_MAX_AFTER,
          "אחרי: שיא של %d jobs בדקה (תקרה %d)" % (after, PEAK_MAX_AFTER))
    print("    הרצות בשעה: %d -> %d" % (sum(peak(HOURLY)[1]), sum(load)))


def share_digest_slots(mp):
    """משקף את share_digest_build: ‏delta = (עכשיו - hhmm) mod 1440, הרצה
    בונה רק כש-delta < 30, ומשבצת k נבנית בהרצה הראשונה שבה delta >= 5k."""
    print("share-digest: כל משבצת מקבלת הרצה בחלון")
    runs = sorted(minutes(mp["share-digest"][1].split()[0]))
    run_minutes = {h * 60 + m for h in range(24) for m in runs}
    missed = []
    for tgt in range(1440):
        deltas = {(t - tgt) % 1440 for t in run_minutes}
        for slot in range(6):
            if not any(slot * 5 <= d < 30 for d in deltas):
                missed.append("%02d:%02d משבצת %d" % (tgt // 60, tgt % 60, slot))
    check(not missed, "לכל share_digest_hhmm שש המשבצות נתפסות%s"
          % ("" if not missed else " - " + ", ".join(missed[:5])))


def psql(sql=None, file=None, db=DB):
    cmd = ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-At", "-d", db]
    cmd += ["-f", str(file)] if file else ["-c", sql]
    return subprocess.check_output(cmd, stderr=subprocess.STDOUT, text=True).strip()


STUB = """
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create function cron.alter_job(job_id bigint, schedule text default null) returns void
language sql as $$ update cron.job set schedule = $2 where jobid = $1 $$;
"""


def database(mp):
    print("Postgres מקומי")
    try:
        subprocess.run(["dropdb", "--if-exists", DB], check=True, capture_output=True)
        subprocess.run(["createdb", DB], check=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as err:
        if os.environ.get("CI"):
            check(False, "אין Postgres מקומי ב-CI: %s" % err)
        else:
            print("  - אין Postgres מקומי, החלק הזה מדולג")
        return
    try:
        psql(file=MIG)
        check(True, "בלי cron.job המיגרציה עוברת ואינה עושה דבר")

        psql(STUB)
        for name, field in HOURLY.items():
            psql("insert into cron.job (jobname, schedule, command) values ('%s', '%s * * * *', 'select 1 -- %s')"
                 % (name, field, name))
        # job שמישהו כבר שינה ביד נשאר; job שנמחק לפני job אחר ברשימה אינו
        # משאיר מזהה ישן שגורם לשינוי של job אחר.
        psql("update cron.job set schedule = '*/2 * * * *' where jobname = 'showing-coord'")
        psql("delete from cron.job where jobname = 'share-digest'")

        for run in (1, 2):
            psql(file=MIG)
            got = dict(line.split("|") for line in
                       psql("select jobname, schedule from cron.job").splitlines())
            bad = []
            for name, field in HOURLY.items():
                if name == "share-digest":
                    continue
                want = field + " * * * *"
                if name == "showing-coord":
                    want = "*/2 * * * *"
                elif name in mp:
                    want = mp[name][1]
                if got.get(name) != want:
                    bad.append("%s: %s במקום %s" % (name, got.get(name), want))
            check(not bad, "הרצה %d: כל תזמון הוא מה שציפינו%s"
                  % (run, "" if not bad else " - " + "; ".join(bad)))
        cmds = psql("select count(*) from cron.job where command <> 'select 1 -- ' || jobname")
        check(cmds == "0", "אף פקודה של job לא השתנתה")
    finally:
        subprocess.run(["dropdb", "--if-exists", DB], capture_output=True)


def main():
    mp = mapping()
    check(set(mp) == {"share-digest", "showing-coord", "showing-coord-briefs", "csm-gcal-sync"},
          "המיגרציה משנה בדיוק ארבעה jobs (נמצאו %s)" % sorted(mp))
    simulate(mp)
    share_digest_slots(mp)
    database(mp)
    if fails:
        print("\n%d בדיקות נכשלו" % len(fails))
        return 1
    print("\nהכול עבר")
    return 0


if __name__ == "__main__":
    sys.exit(main())
