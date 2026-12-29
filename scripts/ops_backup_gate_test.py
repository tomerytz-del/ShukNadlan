#!/usr/bin/env python3
"""הבדיקה של הבדיקה: סריקת הגיבוי של GitHub רצה רק כשמחזור הוחמץ.

‏29.12.2026: הסריקה של pg_cron הסתיימה ב-06:41, וה-`schedule` של GitHub הגיע
ב-07:00. החלון של 19 דקות סגר את `slow_query` על `property_area_auto_due`
ואת `heavy_query` על `csm_notify_run`, ושניהם המשיכו לרוץ באותו קצב.

    python3 scripts/ops_backup_gate_test.py
"""

from __future__ import annotations

import sys
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ops_agent.backup import fresh_scan_hours  # noqa: E402

failed = 0


class _Db:
    def __init__(self, hours):
        self.hours = hours

    def one(self, sql, params=None):
        return {"hours": self.hours}


def check(name, hours, skips):
    global failed
    ok = (fresh_scan_hours(_Db(hours)) is not None) == skips
    print(("✓ " if ok else "✗ ") + name)
    failed += 0 if ok else 1


check("19 דקות אחרי סריקה מלאה - מדלג", Decimal("0.32"), True)
check("איחור של חמש שעות, רגע לפני המחזור הבא - מדלג", Decimal("5.3"), True)
check("המחזור הוחמץ - סורק", Decimal("6.6"), False)
check("יממה בלי סריקה - סורק", Decimal("24"), False)
check("אין אף סריקה מלאה - סורק", None, False)

# הדגל מגיע רק מה-schedule: הרצה ידנית ו-dispatch של pg_cron תמיד סורקות.
workflow = (ROOT / ".github/workflows/ops_agent.yml").read_text(encoding="utf-8")
wired = 'if [ "$EVENT" = "schedule" ]; then ARGS="$ARGS --backup"; fi' in workflow
print(("✓ " if wired else "✗ ") + "ה-workflow מעביר --backup רק ב-schedule")
failed += 0 if wired else 1

sys.exit(1 if failed else 0)
