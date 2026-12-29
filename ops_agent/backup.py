"""הגיבוי של GitHub Actions: סורק רק כשמחזור באמת הוחמץ.

הסריקה מופעלת מ-pg_cron (‏`ops-scan-dispatch`, ‏:40 כל שש שעות), וה-`schedule`
של GitHub נשאר כגיבוי. הוא מגיע באיחור של דקות עד חמש שעות, ולכן כמעט תמיד
**אחרי** סריקה תקינה של אותו מחזור - וסריקה כפולה כן מזיקה:

* הממצאים על קצב (‏`slow_query`, ‏`heavy_query`) נמדדים מול הסריקה הקודמת.
  בחלון של 19 דקות פקודת cron של כל עשר דקות נספרת פעמיים, ‏`calls_per_day`
  יוצא 48 במקום 144, והממצא **נסגר בלי שדבר תוקן** (29.12.2026).
* ‏`prev_metric` נדרס בערך של לפני רגע, ולכן שום החמרה אינה נראית.

המודול אינו מייבא את psycopg2, כדי שהבדיקה שלו תרוץ בלי תלויות.
"""

from __future__ import annotations

# שש שעות בין מחזורים, ועוד חצי שעה לסריקה ולהפעלה. מעבר לזה מחזור הוחמץ.
MISSED_CYCLE_HOURS = 6.5

# "מלאה" = הצליחה, ורצו בה לפחות כמו בסריקה הגדולה בשבוע האחרון - אותה הגדרה
# כמו ב-20280521130000. סריקה חלקית (‏only=) או כזו ש-probe נפלה בה אינה תחליף.
_LAST_FULL_SCAN_SQL = """
    select extract(epoch from (now() - max(s.finished_at))) / 3600.0 as hours
      from public.ops_scans s
     where s.ok
       and jsonb_array_length(s.probes) >= (
             select coalesce(max(jsonb_array_length(w.probes)), 0)
               from public.ops_scans w
              where w.finished_at > now() - interval '7 days')
"""


def fresh_scan_hours(db) -> float | None:
    """לפני כמה שעות הסתיימה סריקה מלאה, אם הגיבוי מיותר. ‏`None` = לסרוק."""
    found = db.one(_LAST_FULL_SCAN_SQL)
    hours = found["hours"] if found else None
    if hours is None or float(hours) >= MISSED_CYCLE_HOURS:
        return None
    return float(hours)
