#!/usr/bin/env python3
"""הבדיקה של הבדיקה: סריקת הגיבוי של GitHub רצה רק כשמחזור הוחמץ.

‏29.12.2026: הסריקה של pg_cron הסתיימה ב-06:41, וה-`schedule` של GitHub הגיע
ב-07:00. החלון של 19 דקות סגר את `slow_query` על `property_area_auto_due`
ואת `heavy_query` על `csm_notify_run`, ושניהם המשיכו לרוץ באותו קצב.

    python3 scripts/ops_backup_gate_test.py
"""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ops_agent.backup import cycle_covered  # noqa: E402

failed = 0


def at(day, hour, minute):
    return datetime(2026, 12, day, hour, minute, tzinfo=timezone.utc)


def check(name, now, last, skips):
    global failed
    ok = cycle_covered(now, last) == skips
    print(("✓ " if ok else "✗ ") + name)
    failed += 0 if ok else 1


check("19 דקות אחרי סריקת המחזור - מדלג", at(29, 7, 0), at(29, 6, 41), True)
check("איחור של חמש שעות, לפני המחזור הבא - מדלג", at(29, 5, 55), at(29, 0, 41), True)
check("בזמן (‏:10), והמחזור הבא עוד לא הגיע - מדלג", at(29, 6, 10), at(29, 0, 41), True)
check("המחזור של 06:40 הוחמץ והגיבוי ב-07:00 - סורק", at(29, 7, 0), at(29, 0, 41), False)
check("‏dispatch עוד רץ ב-06:41 - לא מקדימים אותו", at(29, 6, 41), at(29, 0, 41), True)
check("סריקה ב-06:20 שבגללה pg_cron ויתר - מדלג", at(29, 7, 0), at(29, 6, 20), True)
check("אחרי חצות, המחזור של 18:40 - מדלג", at(29, 0, 20), at(28, 18, 41), True)
check("אחרי חצות, המחזור של 18:40 הוחמץ - סורק", at(29, 0, 20), at(28, 12, 41), False)
check("אין אף סריקה מלאה - סורק", at(29, 7, 0), None, False)

# הדגל מגיע רק מה-schedule: הרצה ידנית ו-dispatch של pg_cron תמיד סורקות.
workflow = (ROOT / ".github/workflows/ops_agent.yml").read_text(encoding="utf-8")
wired = 'if [ "$EVENT" = "schedule" ]; then ARGS="$ARGS --backup"; fi' in workflow
print(("✓ " if wired else "✗ ") + "ה-workflow מעביר --backup רק ב-schedule")
failed += 0 if wired else 1

sys.exit(1 if failed else 0)
