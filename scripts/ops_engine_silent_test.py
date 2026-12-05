#!/usr/bin/env python3
"""הבדיקה של הבדיקה: ‏`engine_silent`.

‏30.11.2026: ממצא בינוני "מנוע ששתק: מנוע מבזקי הנדל"ן" אחרי 58.4 שעות
בלי מבזק חדש (שישי בצהריים עד הלילה שבין ראשון לשני) - בזמן שה-workflow
רץ שש פעמים בהצלחה וקרא את כל שבעת הפידים. המדד היה גיל השורה האחרונה,
והכותרת טענה שהמנוע שתק. המנוע רושם כל קריאת פיד בטבלת המקורות שלו, ולכן
ה-probe שואל אותה לפני שהוא מדווח.

    python3 scripts/ops_engine_silent_test.py
"""

from __future__ import annotations

import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ops_agent.config import ENGINES, Settings  # noqa: E402
from ops_agent.probes import database  # noqa: E402

failed = 0


def check(name, ok, detail=""):
    global failed
    print(("✓ " if ok else "✗ ") + name + (("\n    " + str(detail)) if not ok and detail else ""))
    failed += 0 if ok else 1


class _Db:
    """מסד מדומה: שעות שקט לכל טבלת מנוע, ומצב לכל טבלת מקורות."""

    def __init__(self, silent, sources, *, columns=True, boom=False):
        self.silent, self.sources = silent, sources
        self.columns, self.boom = columns, boom

    def has_table(self, name):
        return name in self.silent or name in self.sources

    def has_column(self, table, column):
        return self.columns

    def one(self, sql, params=None):
        for table, hours in self.silent.items():
            if "public.%s\n" % table in sql and "silent_hours" in sql:
                return {"last_row": "2026-11-27 13:52", "silent_hours": hours}
        for table, ok in self.sources.items():
            if "public.%s\n" % table in sql:
                if self.boom:
                    raise RuntimeError("permission denied")
                return {"fetched_ok": ok,
                        "last_ok_fetch": "2026-11-30 00:17" if ok else None}
        return None


def run(silent, sources, **kw):
    ctx = types.SimpleNamespace(
        settings=Settings(), db=_Db(silent, sources, **kw), count=lambda: None)
    return list(database._engines(ctx))


t = Settings().thresholds

check("לכל מנוע יש טבלת מקורות ב-ENGINES",
      all(len(e) == 6 and e[5] for e in ENGINES), ENGINES)
check("הסף של מנוע שרץ ארוך מהסף הרגיל של כל מנוע",
      all(t.engine_fed_silence_hours > e[4] for e in ENGINES))

check("מתחת לסף - שקט", run({"news_items": 30}, {"news_sources": 0}) == [])

got = run({"news_items": 58.4}, {"news_sources": 7})
check("סוף השבוע של 30.11.2026: 58.4 שעות, שבעה פידים נקראו - שקט", got == [], got)

got = run({"news_items": 58.4}, {"news_sources": 0})
check("אותו שקט בלי אף פיד שנקרא - ממצא", len(got) == 1)
f = got[0]
check("הקוד, הדרגה והנושא לא השתנו",
      (f.code, f.severity, f.subject) == ("engine_silent", "medium", "news_items"))
check("בלי ראיה לקריאת פידים, הראיות כמו קודם",
      "sources_fetched_ok" not in f.evidence and f.evidence["workflow"] == "news_ticker.yml")

got = run({"news_items": float(t.engine_fed_silence_hours) + 1}, {"news_sources": 7})
check("שקט ארוך גם כשהפידים נקראים - ממצא", len(got) == 1)
f = got[0]
check("הפירוט אומר שהמנוע רץ, והמדד הוא שעות השקט",
      "7" in f.detail and f.metric == t.engine_fed_silence_hours + 1)
check("הראיות נושאות את קריאת הפידים",
      f.evidence.get("sources_fetched_ok") == 7 and f.evidence.get("last_ok_fetch"))
check("אותו מפתח בשתי הצורות - ממצא אחד שנפתח ונסגר",
      f.key == run({"news_items": 58.4}, {"news_sources": 0})[0].key)

check("אין טבלת מקורות - מדווח כמו קודם",
      len(run({"news_items": 58.4}, {})) == 1)
check("חסרות עמודות בטבלת המקורות - מדווח כמו קודם",
      len(run({"news_items": 58.4}, {"news_sources": 7}, columns=False)) == 1)
check("השאילתה על המקורות נכשלה - מדווח כמו קודם",
      len(run({"news_items": 58.4}, {"news_sources": 7}, boom=True)) == 1)

got = run({"rss_leads": 300}, {"rss_sources": 0})
check("מנוע הלידים: כל המקורות כבויים - מדווח כמו קודם",
      len(got) == 1 and got[0].subject == "rss_leads")

print("\n" + ("✗ %d נכשלו" % failed if failed else "✓ engine_silent מבדיל בין מנוע שלא רץ למנוע שאין לו מה לשמור"))
sys.exit(1 if failed else 0)
