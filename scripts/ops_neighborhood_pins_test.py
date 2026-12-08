#!/usr/bin/env python3
"""הבדיקה של הבדיקה: ‏`neighborhood_pin_*`.

‏probe שאמור לשתוק כמעט תמיד הוא בדיוק זה שבאג בו אינו מתגלה לעולם. בעפולה
6 מ-7 נכסים מדויקים נשארו בלי שכונה בגלל פוליגונים חופפים, ואיש לא ראה.

    python3 scripts/ops_neighborhood_pins_test.py
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ops_agent.probes.behavior import _neighborhood_pins  # noqa: E402


class _Db:
    def __init__(self, rows, has=True):
        self._rows, self._has = rows, has

    def has_table(self, name):
        return self._has

    def rows(self, sql, params=None):
        return self._rows


class _Ctx:
    def __init__(self, rows, has=True):
        self.db = _Db(rows, has)
        self.root = ROOT
        self.checks = 0

    def count(self):
        self.checks += 1


failed = 0


def check(name, ok):
    global failed
    print(("✓ " if ok else "✗ ") + name)
    if not ok:
        failed += 1


def run(rows, has=True):
    return list(_neighborhood_pins(_Ctx(rows, has)))


def row(city, polys, inside):
    return {"id": "x-" + city, "city": city, "polys": polys,
            "k": len(inside), "inside": inside}


check("אין נכסים בלי שכונה - שקט", run([]) == [])
check("אין טבלאות - שקט", run([row("עפולה", 5, [])], has=False) == [])

afula = [row("עפולה", 22, ["דרום העיר", "אזור התעשייה"]) for _ in range(6)]
got = run(afula)
check("חפיפה בעפולה - ממצא אחד", len(got) == 1)
f = got[0]
check("הקוד, הדרגה והמדד", f.code == "neighborhood_pin_overlap"
      and f.severity == "medium" and f.metric == 6)
check("הערים בפירוט", "עפולה" in f.detail)
check("הפוליגונים החופפים בראיות",
      f.evidence["properties"][0]["inside"] == ["דרום העיר", "אזור התעשייה"])

check("מחוץ לכולם - low", run([row("עפולה", 22, [])])[0].code == "neighborhood_pin_outside"
      and run([row("עפולה", 22, [])])[0].severity == "low")
check("עיר בלי פוליגונים - low, וזה לא 'מחוץ לכולם'",
      [f.code for f in run([row("כנות", 0, [])])] == ["neighborhood_pin_no_polygons"])

mixed = afula[:1] + [row("עפולה", 22, [])] + [row("כנות", 0, [])]
check("שלוש הסיבות - שלושה ממצאים נפרדים עם נושא קבוע",
      sorted(f.subject for f in run(mixed)) ==
      ["neighborhood_pin_no_polygons", "neighborhood_pin_outside", "neighborhood_pin_overlap"])
check("הנושא קבוע - הממצא נסגר כשהכל משויך",
      run(afula)[0].key == run(afula + afula)[0].key and run([]) == [])

many = [row("עיר %d" % i, 0, []) for i in range(12)]
f = run(many)[0]
check("מעל שמונה ערים - הפירוט נחתך, והמדד מלא", f.detail.endswith("…") and f.metric == 12)

# ה-SQL עצמו אינו רץ כאן, ולכן שני הפרטים שאם ייעלמו הדוח ישקר נבדקים בטקסט.
src = (ROOT / "ops_agent" / "probes" / "behavior.py").read_text(encoding="utf-8")
body = src.split("def _neighborhood_pins", 1)[1].split("\ndef ", 1)[0]
check("חפיפה שהכלל התעשייתי פותר אינה ממצא",
      "neighborhood_for_city_point(city_id, city, lat, lng) is null" in body)
check("ספירת הפוליגונים כמו הפונקציה: גם לפי שם עיר כש-city_id ריק",
      body.count("n.city = p.city") == 2)

print("\n" + ("✗ %d נכשלו" % failed if failed else "✓ neighborhood_pin_* מדווחת בדיוק מתי שצריך"))
sys.exit(1 if failed else 0)
