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

from datetime import datetime, timedelta, timezone

# התזמון של pg_cron ב-20280521130000: ‏:40, כל שש שעות מחצות UTC.
_CYCLE = timedelta(hours=6)
_CYCLE_OFFSET = timedelta(minutes=40)
# ‏pg_cron מוותר כשסריקה מלאה הסתיימה ב-35 הדקות שלפני המועד: גם היא של המחזור.
_EARLY = timedelta(minutes=35)
# הזמן שלוקח ל-dispatch להפעיל את ה-workflow ולסיים, לפני שאומרים "הוחמץ".
_GRACE = timedelta(minutes=10)

# "מלאה" = הצליחה, ורצו בה לפחות כמו בסריקה הגדולה בשבוע האחרון - אותה הגדרה
# כמו ב-20280521130000. סריקה חלקית (‏only=) או כזו ש-probe נפלה בה אינה תחליף.
_LAST_FULL_SCAN_SQL = """
    select now() as now, max(s.finished_at) as last
      from public.ops_scans s
     where s.ok
       and jsonb_array_length(s.probes) >= (
             select coalesce(max(jsonb_array_length(w.probes)), 0)
               from public.ops_scans w
              where w.finished_at > now() - interval '7 days')
"""


def cycle_covered(now: datetime, last: datetime | None) -> bool:
    """האם הסריקה המלאה האחרונה שייכת למחזור הנוכחי.

    לפי מועד המחזור ולא לפי גיל: ב-07:00, סריקה מ-00:41 היא בת 6.3 שעות
    והמחזור של 06:40 הוחמץ; ב-05:55 סריקה מאותה שעה היא של המחזור הנוכחי.
    """
    if last is None:
        return False
    epoch = datetime(1970, 1, 1, tzinfo=timezone.utc) + _CYCLE_OFFSET
    due = epoch + (now - _GRACE - epoch) // _CYCLE * _CYCLE
    return last >= due - _EARLY


def already_scanned(db) -> bool:
    row = db.one(_LAST_FULL_SCAN_SQL)
    return cycle_covered(row["now"], row["last"])
