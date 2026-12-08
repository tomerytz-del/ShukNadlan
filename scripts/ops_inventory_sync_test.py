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


def run(rows, table=True):
    ctx = types.SimpleNamespace(db=_Db(rows, table), settings=Settings(),
                                count=lambda: None)
    return list(database._inventory_sync(ctx))


def row(source, hours):
    return {"source": source, "last_sync": "x", "silent_hours": hours}


check("יד2 שסונכרן לפני 9 שעות - אין ממצא", run([row("yad2", 9.0)]) == [])
check("יד2 ב-35 שעות - מתחת לסף", run([row("yad2", 35.0)]) == [])
f = run([row("yad2", 40.0)])
check("יד2 ב-40 שעות - ממצא", len(f) == 1 and f[0].code == "inventory_sync_silent"
      and f[0].subject == "yad2", f)
check("מדלן ב-40 שעות - עדיין תקין (קצב יומי)", run([row("madlan", 40.0)]) == [])
check("מדלן ב-80 שעות - ממצא", len(run([row("madlan", 80.0)])) == 1)
check("מקור שאינו ברשימה לא מדווח", run([row("other", 999.0)]) == [])
check("אין טבלה - דילוג שקט", run([row("yad2", 999.0)], table=False) == [])
check("אין שורות (מעולם לא סונכרן) - אין ממצא", run([]) == [])
if f:
    txt = f[0].title + f[0].detail + f[0].suggestion
    check("בלי מקף ארוך", "—" not in txt and "–" not in txt)
sys.exit(1 if failed else 0)
