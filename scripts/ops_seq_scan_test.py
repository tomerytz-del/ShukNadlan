#!/usr/bin/env python3
"""הבדיקה של הבדיקה: `seq_scan` נמדד בסריקות ליום, ופקודת cron מזוהה.

שני ממצאים של 6.12.2026:

* ‏`seq_scan` על `pwa_install_events`: ‏1,255 סריקות רצף שנצברו ב-135 יום
  (9 ביום) דווחו כי הסף היה על המונה המצטבר, והממצא נפתח ביום שהטבלה חצתה
  2,000 שורות. מונה מצטבר אינו יורד, ולכן הממצא גם לא היה נסגר.
* ‏`heavy_query` על `select public.csm_notify_run()`: משפט מתוך פקודת cron
  של כל דקה, שקיבל את ההנחיה של שאילתה רגילה ולא את זו של החיבור הקר.

    python3 scripts/ops_seq_scan_test.py
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = (ROOT / "ops_agent" / "probes" / "database.py").read_text(encoding="utf-8")
CONFIG = (ROOT / "ops_agent" / "config.py").read_text(encoding="utf-8")
failed = 0


def check(name, ok, detail=""):
    global failed
    print(("✓ " if ok else "✗ ") + name + (("\n    " + detail) if detail and not ok else ""))
    failed += 0 if ok else 1


# הפונקציות הטהורות, בלי לייבא את המודול (הוא מושך psycopg2).
import re  # noqa: E402

ns: dict = {"re": re}
for node in ast.parse(SRC).body:
    # הרצפה נקראת מהמקור, כדי שהבדיקה לא תעבור על ערך ישן.
    if (isinstance(node, ast.Assign) and len(node.targets) == 1
            and getattr(node.targets[0], "id", "") == "_RATE_FLOOR_SEC"):
        ns["_RATE_FLOOR_SEC"] = ast.literal_eval(node.value)
    if isinstance(node, ast.FunctionDef) and node.name in ("_seq_rate", "_is_cron"):
        exec(compile(ast.Module([node], []), "database.py", "exec"), ns)
seq_rate, is_cron = ns["_seq_rate"], ns["_is_cron"]

DAY = 86_400.0
THRESHOLD = 50.0

# --- המקרה כלשונו: 1,255 סריקות ב-135 יום, בלי דגימה קודמת
pwa = seq_rate(1255, 135 * DAY, None)
check("pwa_install_events: 9 סריקות ביום, מתחת לסף",
      9.0 < pwa["per_day"] < 9.6 and pwa["per_day"] < THRESHOLD and pwa["source"] == "lifetime",
      str(pwa))

# --- טבלה שבאמת נסרקת: 600 ביום מאז האיפוס
hot = seq_rate(81_000, 135 * DAY, None)
check("600 סריקות ביום - ממצא", hot["per_day"] >= THRESHOLD, str(hot))

# --- עם דגימה קודמת: הדלתא קובעת, לא הסכום
fixed = seq_rate(81_010, 135 * DAY, {"seq_scan": 81_000, "age_sec": 6 * 3_600})
check("אינדקס שנוסף: 10 סריקות בשש שעות - נסגר בסריקה אחת",
      fixed["source"] == "delta" and fixed["per_day"] < THRESHOLD, str(fixed))
still = seq_rate(81_200, 135 * DAY, {"seq_scan": 81_000, "age_sec": 6 * 3_600})
check("200 סריקות בשש שעות - נשאר פתוח",
      still["source"] == "delta" and still["per_day"] >= THRESHOLD, str(still))
new_load = seq_rate(1_500, 135 * DAY, {"seq_scan": 1_255, "age_sec": 6 * 3_600})
check("עומס חדש על טבלה שקטה נראה מהדלתא, גם כשהממוצע מאז האיפוס נמוך",
      new_load["per_day"] >= THRESHOLD, str(new_load))

# --- איפוס סטטיסטיקה בין הסריקות: לא דלתא שלילית ולא דלתא מנופחת
reset_lower = seq_rate(40, 2 * 3_600, {"seq_scan": 81_000, "age_sec": 6 * 3_600})
check("מונה שירד - חוזרים לחלון מאז האיפוס", reset_lower["source"] == "lifetime", str(reset_lower))
reset_young = seq_rate(90_000, 2 * 3_600, {"seq_scan": 81_000, "age_sec": 6 * 3_600})
check("איפוס צעיר מהדגימה - חוזרים לחלון מאז האיפוס", reset_young["source"] == "lifetime", str(reset_young))

# --- חלון קצר וחלון חסר
burst = seq_rate(30, 60.0, None)
check("דקה אחרי איפוס: מחולק כאילו עברה שעה", abs(burst["per_day"] - 30 * 24) < 0.01, str(burst))
unknown = seq_rate(1255, 0.0, None)
check("בלי תאריך איפוס ובלי דגימה - שקט, לא ניפוח", unknown["per_day"] == 0.0, str(unknown))
no_key = seq_rate(1255, 135 * DAY, {"seq_scan": None, "age_sec": 3_600})
check("ממצא ישן בלי seq_scan ב-evidence אינו בסיס", no_key["source"] == "lifetime", str(no_key))

# --- החיווט
check("הסף בתצורה הוא לסריקות ליום",
      "seq_scan_min_per_day" in CONFIG and "seq_scan_min_scans" not in CONFIG + SRC)
check("הדגימה הגולמית נשמרת ב-evidence לסריקה הבאה",
      '"seq_scan": int(row["seq_scan"] or 0)' in SRC and "evidence ? 'seq_scan'" in SRC)
check("המדד הוא הקצב ולא המונה", 'metric=round(rate["per_day"], 1)' in SRC)

# --- פקודת cron
COMMANDS = ("select public.csm_notify_run(); select net.http_post( url := 'https://x' ) "
            "where public.csm_notify_wa_ready();",)
check("משפט מתוך פקודת cron מזוהה",
      is_cron({"sample": "select public.csm_notify_run()"}, COMMANDS))
check("גם עם נקודה-פסיק ורווח בסוף",
      is_cron({"sample": "select public.csm_notify_run(); "}, COMMANDS))
check("קבוע בפקודה שנרשם כ-$1 עדיין מזוהה",
      is_cron({"sample": "SELECT public.some_run($1)"},
              ("select public.some_run(50); select net.http_post(url := 'x');",)))
check("RPC של PostgREST לאותה פונקציה אינו cron",
      not is_cron({"sample": "rpc: csm_notify_run | WITH pgrst_source AS (SELECT"}, COMMANDS))
check("net.http_post מזוהה גם בלי רשימת הפקודות",
      is_cron({"sample": "cron: x_ready | select net.http_post( url"}))
check("שאילתה רגילה אינה cron",
      not is_cron({"sample": "select public.client_match_top($1, $2)"}, COMMANDS))
check("משפט קצר אינו מתאים לכל פקודה",
      not is_cron({"sample": "select"}, COMMANDS) and not is_cron({"sample": None}, COMMANDS))
check("ההנחיה של החיבור הקר מקבלת את רשימת הפקודות",
      "suggestion=_CRON_COLD_START_HINT if _is_cron(m, cron_commands)" in SRC)

if failed:
    print("\n%d בדיקות נכשלו" % failed)
    sys.exit(1)
print("\n✓ seq_scan ופקודת cron")
