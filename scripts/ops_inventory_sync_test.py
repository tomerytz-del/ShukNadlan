#!/usr/bin/env python3
"""הבדיקה של הבדיקה: ‏`inventory_sync_silent` (א8).

    python3 scripts/ops_inventory_sync_test.py
"""

from __future__ import annotations

import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ops_agent.config import Settings  # noqa: E402
from ops_agent.probes import database  # noqa: E402

failed = 0


def check(name, ok, detail=""):
    global failed
    print(("✓ " if ok else "✗ ") + name + (("\n    " + str(detail)) if not ok and detail else ""))
    failed += 0 if ok else 1


class _Db:
    def __init__(self, rows, table=True):
        self._rows, self._table = rows, table

    def has_table(self, name):
        return self._table

    def rows(self, sql, params=None):
        return self._rows


from datetime import datetime, timedelta, timezone  # noqa: E402

# שבת 19.12.2026 12:00 UTC - רגע הבדיקה. מדלן רץ אחרון בחמישי 17.12.
NOW = datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc)


def run(rows, table=True, now=NOW):
    ctx = types.SimpleNamespace(db=_Db(rows, table), settings=Settings(),
                                count=lambda: None, now=now)
    return list(database._inventory_sync(ctx))


def row(source, last):
    return {"source": source, "last_sync": last}


def ago(hours):
    return NOW - timedelta(hours=hours)


def utc(y, mo, d, h, mi):
    return datetime(y, mo, d, h, mi, tzinfo=timezone.utc)


hours = database._hours_outside_days
FRI_SAT = (4, 5)

# החישוב עצמו, על הפערים האמיתיים של מדלן (45 יום עד 19.12.2026).
check("שעון רגיל: בלי ימי חופש = ההפרש",
      abs(hours(utc(2026, 12, 17, 10, 21), NOW, ()) - 49.65) < 0.01)
check("חמישי 10:30 עד ראשון 10:30 (72 בשעון) - 24 שעות",
      abs(hours(utc(2026, 12, 10, 10, 29), utc(2026, 12, 13, 10, 26), FRI_SAT) - 23.9) < 0.1)
check("התקלה של 25-30.11 (126.8 בשעון) - 78.8",
      abs(hours(utc(2026, 11, 25, 12, 50), utc(2026, 11, 30, 19, 41), FRI_SAT) - 78.8) < 0.1)
check("פער באמצע השבוע לא משתנה (25.3)",
      abs(hours(utc(2026, 12, 15, 10, 30), utc(2026, 12, 16, 11, 46), FRI_SAT) - 25.3) < 0.1)
check("כולו בתוך שבת - אפס", hours(utc(2026, 12, 19, 6, 0), NOW, FRI_SAT) == 0)
check("שישי ושבת בשעון ישראל ולא UTC: חמישי 23:00 UTC הוא כבר שישי",
      hours(utc(2026, 12, 17, 23, 0), utc(2026, 12, 18, 1, 0), FRI_SAT) == 0)
# שישי 27.3.2026 (מעבר לשעון קיץ) ארוך 23 שעות בלבד: 96 בשעון פחות 47.
check("מעבר לשעון קיץ - היום הקצר מנוכה לפי אורכו האמיתי",
      abs(hours(utc(2026, 3, 25, 12, 0), utc(2026, 3, 29, 12, 0), FRI_SAT) - 49.0) < 0.01)

check("יד2 שסונכרן לפני 9 שעות - אין ממצא", run([row("yad2", ago(9))]) == [])
check("יד2 ב-35 שעות - מתחת לסף", run([row("yad2", ago(35))]) == [])
f = run([row("yad2", ago(40))])
check("יד2 ב-40 שעות - ממצא", len(f) == 1 and f[0].code == "inventory_sync_silent"
      and f[0].subject == "yad2", f)
check("יד2 נספר בשעון רגיל גם בסוף שבוע", len(run([row("yad2", utc(2026, 12, 17, 10, 0))])) == 1)
# מדלן רץ רק בימים א'-ה'.
check("מדלן היום (שבת, אחרון בחמישי) - אין ממצא",
      run([row("madlan", utc(2026, 12, 17, 10, 21))]) == [])
m = run([row("madlan", utc(2026, 12, 15, 10, 30))])
# שלישי 12:30 בישראל עד תחילת שישי: 59.5 שעות של ימי חול.
check("מדלן משלישי עד שבת - ממצא, 59.5 שעות", len(m) == 1 and m[0].metric == 59.5, m)
if m:
    check("הפירוט אומר ששישי ושבת אינם נספרים", "שישי ושבת" in m[0].detail, m[0].detail)
check("מקור שאינו ברשימה לא מדווח", run([row("other", ago(999))]) == [])
check("אין טבלה - דילוג שקט", run([row("yad2", ago(999))], table=False) == [])
check("אין שורות (מעולם לא סונכרן) - אין ממצא", run([]) == [])
if f:
    txt = f[0].title + f[0].detail + f[0].suggestion
    check("בלי מקף ארוך", "—" not in txt and "–" not in txt)
sys.exit(1 if failed else 0)
