"""בריאות המסד, הביצועים שלו, והמשאבים שנשרפים בו לחינם.

שלוש שאלות, כולן על אותו חיבור קריאה־בלבד:

1. **האם זה עובד** — תורים תקועים, ‏pg_cron שנופל, מנוע ששתק.
2. **כמה זה עולה** — שאילתות איטיות, סריקות טבלה, מטמון.
3. **מה נשרף לחינם** — אינדקסים מתים, שורות מתות, job ריק שרץ כל 5 דקות.

‏**כל בדיקה כאן בודקת קודם שהאובייקט קיים.** הסכימה משתנה, והסוכן אינו
אמור להפיל סריקה שלמה בגלל טבלה שקיבלה שם חדש.
"""

from __future__ import annotations

import re
from typing import Iterator

from ..config import ENGINES, QUEUES
from ..models import Finding


# ‏שורות תור שיש להן כבר ממצא משלהן, במקום אחר ובמונחים של הסיבה ולא של
# התור. ‏28.9.2026: ‏"ממתין לתנאי מקדים: פרסום לרשתות" (בינוני) ספר שלוש
# שורות - ושלושתן היו מודעות בלי תמונה, שכבר נספרו ב-`listings_no_image`
# ‏(בינוני, `blocked_publications: 3`). אותה בעיה, פעמיים, באותה דרגה.
# ההגדרה של "בלי תמונה" זהה לזו שב-`behavior._listings_without_images`.
QUEUE_EXPLAINED_ELSEWHERE = {
    "property_publications": """
               and not exists (
                     select 1 from public.properties p
                      where p.id = q.property_id
                        and coalesce(array_length(p.images, 1), 0) = 0
                        and p.marketing_image is null)""",
    # ‏11.11.2026: ‏"ממתין לתנאי מקדים: התראות הסוכן החכם" (בינוני) ספר שלוש
    # שורות של חיפוש אחד - שכבר קיבל באותה יממה את חמש ההתראות שהתקרה
    # היומית מתירה (`saved_search_daily_cap` ב-`pricing_config`). ‏
    # `saved_search_pending_alerts` מדלגת עליהן בכוונה, והן יוצאות מעצמן
    # כשהיממה מתגלגלת. אותה הגדרה בדיוק של "נשלח היממה": ‏`status = 'sent'`
    # ו-`sent_at` ב-24 השעות האחרונות, לאותו `search_id`.
    "saved_search_alerts": """
               and not exists (
                     select 1 from public.saved_search_alerts t
                      where t.search_id = q.search_id
                        and t.status = 'sent'
                        and t.sent_at > now() - interval '24 hours'
                     having count(*) >= coalesce(
                       (select value::int from public.pricing_config
                         where key = 'saved_search_daily_cap'), 5))""",
}

def run(ctx) -> Iterator[Finding]:
    yield from _cron(ctx)
    yield from _queues(ctx)
    yield from _engines(ctx)
    yield from _inventory_sync(ctx)
    yield from _slow_queries(ctx)
    yield from _seq_scans(ctx)
    yield from _bloat(ctx)
    yield from _cache_hit(ctx)
    yield from _unused_indexes(ctx)
    yield from _missing_fk_indexes(ctx)
    yield from _connections(ctx)


# ---------------------------------------------------------------- pg_cron

def _cron(ctx) -> Iterator[Finding]:
    """‏pg_cron הוא איך שרוב האוטומציה כאן רצה — 24 jobs נכון להיום.

    ‏job שנכשל אינו מדווח לאיש: אין מייל, אין לוג באתר, והתוצאה היא
    שקט שנראה בדיוק כמו הצלחה. זו הבדיקה היחידה שמפרידה ביניהם.
    """
    t = ctx.settings.thresholds
    ctx.count()
    try:
        rows = ctx.db.rows(
            """
            select j.jobname,
                   j.schedule,
                   j.active,
                   count(*) filter (where d.status <> 'succeeded') as failed,
                   count(*)                                        as runs,
                   max(d.start_time)                               as last_run,
                   (array_agg(d.return_message
                              order by d.start_time desc)
                    filter (where d.status <> 'succeeded'))[1]     as last_error
              from cron.job j
              left join cron.job_run_details d
                     on d.jobid = j.jobid
                    and d.start_time > now() - make_interval(hours => %s)
             group by j.jobname, j.schedule, j.active
            """,
            (t.cron_window_hours,),
        )
    except Exception as err:
        # אין הרשאה ל-cron, או שה-extension ירד. זה עצמו ממצא.
        yield Finding(
            area="health", code="cron_unreadable", severity="medium",
            subject="pg_cron",
            title="לא ניתן לקרוא את מצב ה-cron",
            detail="השאילתה על cron.job נכשלה: %s" % err,
            suggestion="בלי הבדיקה הזו, job שנופל אינו מדווח לאיש. לבדוק הרשאות "
                       "על סכימת cron עבור המשתמש שבסוד SUPABASE_DB_URL.",
        )
        return

    for row in rows:
        name = row["jobname"]
        failed = int(row["failed"] or 0)
        runs = int(row["runs"] or 0)

        if not row["active"]:
            yield Finding(
                area="health", code="cron_disabled", severity="medium",
                subject=name,
                title="‏job מכובה ב-cron: %s" % name,
                detail="ה-job רשום בתזמון %s אבל active=false — הוא אינו רץ."
                       % row["schedule"],
                suggestion="אם זה בכוונה, למחוק אותו. job כבוי שנשאר ברשימה הוא "
                           "מה שגורם להנחה שגויה שמשהו רץ.",
                evidence={"schedule": row["schedule"]},
            )
            continue

        if failed >= t.cron_fail_min:
            rate = failed / runs if runs else 1.0
            severity = "critical" if rate >= 0.5 else "high"
            # כשל בודד מתוך 12 הרצות ומעלה הוא ניתוק רגעי של החיבור
            # (8.11.2026: חמישה jobs נפלו באותה דקה, 1 מתוך 288 כל אחד,
            # והמשיכו לרוץ). זה לא "האוטומציה שבורה". job יומי שנכשל פעם
            # אחת (runs קטן) נשאר high.
            if failed == 1 and runs >= 12:
                severity = "low"
            yield Finding(
                area="health", code="cron_failing", severity=severity,
                subject=name,
                title="‏job נכשל ב-cron: %s" % name,
                detail="%d מתוך %d הרצות נכשלו ב-%d השעות האחרונות."
                       % (failed, runs, t.cron_window_hours),
                suggestion="השגיאה האחרונה: %s" % (row["last_error"] or "—"),
                metric=float(failed), metric_unit="כשלונות",
                evidence={"schedule": row["schedule"], "runs": runs,
                          "last_error": row["last_error"]},
            )
            continue

        # ‏job פעיל שלא רץ בכלל בחלון — לא נכשל, פשוט לא קרה. הסף גמיש
        # כי job יומי לא אמור לרוץ ב-24 שעות יותר מפעם אחת.
        if runs == 0 and _is_frequent(row["schedule"]):
            yield Finding(
                area="health", code="cron_silent", severity="high",
                subject=name,
                title="‏job תדיר שלא רץ כלל: %s" % name,
                detail="התזמון הוא %s, ובחלון של %d שעות לא נרשמה אף הרצה."
                       % (row["schedule"], t.cron_window_hours),
                suggestion="לבדוק את cron.job_run_details ואת מצב ה-worker. "
                           "‏job תדיר ששותק פירושו שהתכונה שתלויה בו מתה.",
                evidence={"schedule": row["schedule"]},
            )


def _is_frequent(schedule: str) -> bool:
    """האם התזמון הוא לפחות שעתי. ‏job יומי ששתק 24 שעות אינו בהכרח תקול."""
    s = (schedule or "").strip()
    if s.startswith("*/") or "-" in s.split(" ")[0]:
        return True
    parts = s.split()
    # דקה קבועה + כל שעה => '17 * * * *'
    return len(parts) == 5 and parts[1] == "*"


# ---------------------------------------------------------------- תורים

def _queues(ctx) -> Iterator[Finding]:
    """תור עם שורה ישנה — אבל **לא כל המתנה היא תקלה**.

    כל תור כאן מתאר תכונה שהמשתמש/ת מחכה לה. לכן ההודעה נושאת גם את
    השם הטכני וגם **מה שבור מבחינתו/ה** — "ההדמיה לא נוצרת" ולא
    "‏visualization_jobs pending".

    ## ‏`attempts` הוא ההבדל בין תקלה להמתנה מתוכננת

    הגרסה הראשונה דיווחה על שורה בתור הפרסום לפייסבוק שהמתינה 51 שעות,
    והיא **לא הייתה תקועה**: ‏`pending_property_publications` מסננת
    נכס בלי תמונה, הנכס ההוא היה בלי תמונה, ולכן הפונקציה מעולם לא
    בחרה אותו. זו המתנה מכוונת — המודעה תפורסם ברגע שתעלה תמונה
    (`20261025090000_publish_when_image_arrives`).

    ‏**`attempts = 0` ובלי `last_error` פירושו שאיש לא ניסה.** זו חסימה
    מקדימה, והמקום לחפש בו הוא השאילתה שבוחרת שורות — לא העובד.
    ‏`attempts > 0` עם שגיאה הוא ההפך: מישהו ניסה, וזה נכשל.

    ההבחנה חשובה כי שתיהן נראות זהה בדוח, ורק אחת מהן דורשת תיקון
    בקוד. שורה חסומה שמדווחת כ"תור תקוע" כל שש שעות היא הדרך להפוך את
    הדוח לרעש — וזה קרה כאן בפועל.
    """
    t = ctx.settings.thresholds
    for table, status_col, pending, time_col, label, breaks in QUEUES:
        if not ctx.db.has_table(table):
            continue
        ctx.count()
        explained = QUEUE_EXPLAINED_ELSEWHERE.get(table, "")

        # לא לכל תור יש `attempts`. בלי העמודה אין דרך להבחין, ואז
        # ההתנהגות נשארת כשהייתה — עדיף לדווח מדי מאשר לבלוע.
        has_attempts = ctx.db.has_column(table, "attempts")
        attempts_cols = (
            """,
                   count(*) filter (where coalesce(attempts, 0) > 0) as tried,
                   count(*) filter (where coalesce(attempts, 0) = 0) as untouched"""
            if has_attempts else """,
                   count(*) as tried,
                   0        as untouched"""
        )

        row = ctx.db.one(
            """
            select count(*) as stuck,
                   min({time_col}) as oldest,
                   round(extract(epoch from (now() - min({time_col}))) / 3600.0, 1)
                     as age_hours{attempts_cols}
              from public.{table} q
             where {status_col} = any(%s)
               and {time_col} < now() - make_interval(hours => %s){explained}
            """.format(table=table, status_col=status_col, time_col=time_col,
                       attempts_cols=attempts_cols, explained=explained),
            (list(pending), t.queue_stuck_hours),
        )
        stuck = int((row or {}).get("stuck") or 0)
        if not stuck:
            continue

        untouched = int((row or {}).get("untouched") or 0)
        tried = int((row or {}).get("tried") or 0)

        # שורות שאיש לא נגע בהן — חסימה מקדימה, לא תור שבור
        if has_attempts and untouched:
            yield Finding(
                area="health", code="queue_blocked",
                severity="medium" if untouched >= t.queue_stuck_critical_min_rows
                         else "low",
                subject=table + ":blocked",
                title="ממתין לתנאי מקדים: %s" % label,
                detail="%d שורות שאיש לא ניסה לעבד (attempts=0), הוותיקה כבר "
                       "%.1f שעות." % (untouched, float(row.get("age_hours") or 0)),
                suggestion="‏attempts=0 פירושו שהעובד **לא בחר** את השורות האלה, "
                           "ולא שהוא נכשל עליהן. לחפש בשאילתה שבוחרת מה לעבד: "
                           "בתור הפרסום לפייסבוק, למשל, "
                           "‏pending_property_publications מסננת נכס בלי תמונה, "
                           "והמודעה תצא מעצמה ברגע שתעלה אחת. זו לרוב התנהגות "
                           "תקינה — מה שצריך בדיקה הוא התנאי שלא מתקיים.",
                metric=float(untouched), metric_unit="שורות",
                evidence={"oldest": (row or {}).get("oldest"),
                          "attempts": 0, "blocked": True},
            )

        # מכאן והלאה: רק מה שבאמת נוסה ונכשל
        if has_attempts:
            stuck = tried
            if not stuck:
                continue

        age = float((row or {}).get("age_hours") or 0)

        # ‏**גיל לבדו אינו מסלים ל"חמור", וזה תוקן אחרי הסריקה הראשונה.**
        # שם הכלל היה `גיל >= 24 או שורות >= 25`, ושורה בודדת שנתקעה
        # יומיים פתחה Issue בדרגת "חמור" — בזמן ש"חמור" הוגדר כ"אתר
        # נפל / נתונים חשופים / הצינור שבור". פרסום אחד שלא יצא לפייסבוק
        # אינו זה.
        #
        # עכשיו נדרשים **גם** ותק וגם נפח, או נפח גדול לבדו: תור שמצטבר
        # הוא תקלה מערכתית, שורה אחת תקועה היא כנראה שורה אחת רעה.
        severity = "high"
        if stuck >= t.queue_stuck_critical_rows or (
                age >= t.queue_stuck_critical_hours
                and stuck >= t.queue_stuck_critical_min_rows):
            severity = "critical"
        elif stuck < t.queue_stuck_critical_min_rows:
            # שורה בודדת שנתקעה היא מטרד, לא תקלה
            severity = "medium"

        yield Finding(
            area="health", code="queue_stuck", severity=severity,
            subject=table,
            title="תור תקוע: %s" % label,
            detail="%d שורות ממתינות, הוותיקה כבר %.1f שעות." % (stuck, age),
            suggestion="מה שבור בפועל: %s. לבדוק את ה-cron job ואת הפונקציה "
                       "שמרוקנת את התור, ואת last_error בשורות עצמן." % breaks,
            metric=float(stuck), metric_unit="שורות",
            evidence={"oldest": (row or {}).get("oldest"), "age_hours": age,
                      "pending_values": list(pending)},
        )


# ---------------------------------------------------------------- מנועים

def _engine_fetched_ok(ctx, sources: str | None, fresh_hours: int) -> dict | None:
    """האם המנוע קרא לאחרונה פיד אחד לפחות בהצלחה, לפי טבלת המקורות שלו.

    מחזיר `None` כשאין דרך לדעת (אין טבלה, אין העמודות, השאילתה נכשלה) -
    ואז הממצא מדווח כמו קודם. שתיקה על מנוע שבור גרועה מממצא מיותר.
    """
    if not sources or not ctx.db.has_table(sources):
        return None
    if not all(ctx.db.has_column(sources, c)
               for c in ("active", "last_fetched_at", "last_status")):
        return None
    ctx.count()
    try:
        row = ctx.db.one(
            """
            select count(*) filter (
                     where last_status = 'ok'
                       and last_fetched_at > now() - make_interval(hours => %s)
                   ) as fetched_ok,
                   max(last_fetched_at) filter (where last_status = 'ok')
                     as last_ok_fetch
              from public.{sources}
             where active
            """.format(sources=sources),
            (int(fresh_hours),),
        )
    except Exception:
        return None
    return row or None


def _engines(ctx) -> Iterator[Finding]:
    """מנוע ששתק. שלוש סיבות אפשריות, וכולן נראות זהה מבחוץ."""
    t = ctx.settings.thresholds
    for table, time_col, label, workflow, silence_hours, sources in ENGINES:
        if not ctx.db.has_table(table):
            continue
        ctx.count()
        row = ctx.db.one(
            """
            select max({time_col}) as last_row,
                   round(extract(epoch from (now() - max({time_col}))) / 3600.0, 1)
                     as silent_hours
              from public.{table}
            """.format(table=table, time_col=time_col)
        )
        silent = (row or {}).get("silent_hours")
        if silent is None:
            continue
        silent = float(silent)
        if silent < (silence_hours or t.engine_silence_hours):
            continue

        # ‏**שורה שלא נכנסה אינה מנוע שלא רץ.** המנוע רושם כל קריאת פיד
        # בטבלת המקורות שלו; אם קרא לאחרונה בהצלחה, השקט הוא "לא היה מה
        # לשמור" (סוף שבוע, חג), והוא מדווח רק כשהוא ארוך מכדי להיות זה.
        fed = _engine_fetched_ok(ctx, sources, t.engine_fetch_fresh_hours)
        fetched_ok = int((fed or {}).get("fetched_ok") or 0)
        evidence = {"last_row": (row or {}).get("last_row"), "workflow": workflow}
        if fetched_ok:
            evidence["sources_fetched_ok"] = fetched_ok
            evidence["last_ok_fetch"] = fed.get("last_ok_fetch")
            if silent < t.engine_fed_silence_hours:
                continue
            yield Finding(
                area="health", code="engine_silent", severity="medium",
                subject=table,
                title="מנוע ששתק: %s" % label,
                detail="לא נכנסה שורה חדשה כבר %.0f שעות, אף שהמנוע רץ: %d "
                       "מקורות נקראו בהצלחה ב-%d השעות האחרונות."
                       % (silent, fetched_ok, t.engine_fetch_fresh_hours),
                suggestion="הפידים נקראים ו-%s ירוק, ולכן זה אינו פיד שבור או "
                           "סוד שפג. נשארו שתי סיבות: הסינון דוחה את כל מה "
                           "שמגיע, או שהשמירה נכשלת. לפתוח את הלוג של ההרצה "
                           "האחרונה ולראות כמה פריטים נקראו, כמה עברו סינון "
                           "וכמה נשמרו." % workflow,
                metric=silent, metric_unit="שעות",
                evidence=evidence,
            )
            continue

        yield Finding(
            area="health", code="engine_silent", severity="medium",
            subject=table,
            title="מנוע ששתק: %s" % label,
            detail="לא נכנסה שורה חדשה כבר %.0f שעות." % silent,
            suggestion="ארבע סיבות אפשריות, וכולן נראות זהה מכאן: הפיד נשבר, "
                       "הסוד פג, ‏%s כבוי — **או שהוא רץ בהצלחה ופשוט לא היה "
                       "מה לשמור.** שתי הראשונות מופיעות כ-workflow_failing "
                       "והשלישית כ-workflow_silent; אם שתיהן שקטות, זו "
                       "הרביעית. להתחיל מלשונית Actions." % workflow,
            metric=silent, metric_unit="שעות",
            evidence=evidence,
        )


def _inventory_sync(ctx) -> Iterator[Finding]:
    """סורק יד2/מדלן שנדם: אף עיר של המקור לא סונכרנה מעבר לסף.

    הסף ברמת המקור (`inventory_sync_silence_hours`), כי לעיר בודדת יש
    פערים ארוכים רגילים. ‏`listing_inventory_sync_log` נכתב גם בצילום ריק,
    ולכן שקט כאן הוא שהסוכן החיצוני לא שלח, לא שלא היה מה לשלוח.
    מקור שמעולם לא סונכרן אינו ממצא (עוד לא הופעל).
    """
    table = "listing_inventory_sync_log"
    if not ctx.db.has_table(table):
        return
    limits = ctx.settings.thresholds.inventory_sync_silence_hours
    skip_weekend = ctx.settings.thresholds.inventory_sync_skip_weekend
    ctx.count()
    # ‏`silent_workday_hours`: אותו שקט בלי שישי ושבת בשעון ישראל, לכל יום
    # בטווח החפיפה שלו עם החלון. בשעון מקומי, ולכן מעבר לשעון קיץ מזיז
    # שעה אחת לכל היותר.
    rows = ctx.db.rows(
        """
        with s as (
          select source, max(created_at) as last_sync
            from public.listing_inventory_sync_log
           group by source
        ), t as (
          select source, last_sync,
                 last_sync at time zone 'Asia/Jerusalem' as lo,
                 now() at time zone 'Asia/Jerusalem' as hi
            from s
        )
        select source, last_sync,
               round(extract(epoch from (now() - last_sync)) / 3600.0, 1)
                 as silent_hours,
               round((extract(epoch from (now() - last_sync))
                      - coalesce((
                          select sum(extract(epoch from (
                                   least(d + interval '1 day', t.hi) - greatest(d, t.lo))))
                            from generate_series(date_trunc('day', t.lo), t.hi,
                                                 interval '1 day') d
                           where extract(dow from d) in (5, 6)), 0)) / 3600.0, 1)
                 as silent_workday_hours
          from t
        """
    )
    for r in rows or []:
        limit = limits.get(r["source"])
        weekdays = r["source"] in skip_weekend
        silent = r.get("silent_workday_hours" if weekdays else "silent_hours")
        if limit is None or silent is None or float(silent) < limit:
            continue
        name = {"yad2": "יד2", "madlan": "מדלן"}.get(r["source"], r["source"])
        yield Finding(
            area="health", code="inventory_sync_silent", severity="medium",
            subject=r["source"],
            title="סורק המלאי של %s נדם" % name,
            detail="אף עיר של %s לא סונכרנה כבר %.0f שעות%s (הסף: %d)."
                   % (name, float(silent),
                      " בימים א'-ה' (שישי ושבת אינם נספרים)" if weekdays else "",
                      limit),
            suggestion="הסוכן החיצוני שמזין את `listing-inventory-intake` לא "
                       "שלח צילום. לבדוק שהוא רץ ושהסוד `LISTING_INTAKE_SECRET` "
                       "בתוקף; בלי סנכרון המודעות שהוסרו נשארות פעילות והלידים "
                       "החדשים לא נכנסים. docs/listing-inventory.md",
            metric=float(silent), metric_unit="שעות",
            evidence={"last_sync": r.get("last_sync"), "limit_hours": limit,
                      "clock_hours": r.get("silent_hours"),
                      "skip_weekend": weekdays},
        )


# ---------------------------------------------------------------- שאילתות

# חלון מינימלי לחישוב קצב. שתי סריקות במרווח של דקה אינן ראיה לשום
# "שניות ליום", ולכן חלון קצר יותר מחולק **כאילו** היה שעה. ההטיה
# מכוונת כלפי מטה: דיווח חסר בסריקה אחת עדיף על ממצא מנופח שנעלם
# בסריקה הבאה.
_RATE_FLOOR_SEC = 3_600.0

# כמה שאילתות נשלפות כמועמדות. המיון ב-SQL הוא לפי הזמן המצטבר — המדד
# ה**שגוי** — ולכן הרשימה רחבה בכוונה, והדירוג האמיתי נעשה בפייתון לפי
# הקצב. ‏200 מתוך ~5,000 רשומות מכסות כל מה שצרך יותר משבריר שנייה.
_QUERY_CANDIDATES = 200

# רצפה מכנית, לא סף כיול: שאילתה שרצה פחות מ-10 פעמים **אי פעם** אין
# ממנה קצב להסיק. הכיול עצמו (`slow_query_min_calls_per_day`) יושב
# ב-config.py כמו כל סף אחר.
_MIN_LIFETIME_CALLS = 10

# ‏הדגימה שמוצגת בממצא. קריאת RPC דרך PostgREST נראית כך:
#   WITH pgrst_source AS (SELECT ... json_to_record(...) AS _("p_limit" integer)
#   LIMIT $4) pgrst_body , LATERAL "public"."notification_push_claim"(...)
# ושם הפונקציה יושב אחרי התו ה-200. חיתוך עיוור השאיר רק את העטיפה, ולכן
# כל RPC עם `p_limit` נראתה זהה והממצא "שאילתה איטית" לא אמר איזו פונקציה
# לבדוק (20.11.2026, notification_push_claim ב-2.5 שניות). מוציאים את השם
# מהטקסט המלא ומקדימים אותו, והשאר נחתך כמו קודם.
_SAMPLE_SQL = r"""(
    case
      when query like 'WITH pgrst_source%%'
       and query like '%%pgrst_call%%'
       and substring(query from '"public"\."([a-z_0-9]+)"\(') is not null
      then 'rpc: ' || substring(query from '"public"\."([a-z_0-9]+)"\(')
           || ' | ' || left(regexp_replace(query, '\s+', ' ', 'g'), 150)
      when query like '%%net.http_post%%'
       and substring(query from 'public\.([a-z_0-9]+)\(') is not null
      then 'cron: ' || substring(query from 'public\.([a-z_0-9]+)\(')
           || ' | ' || left(regexp_replace(query, '\s+', ' ', 'g'), 150)
      else left(regexp_replace(query, '\s+', ' ', 'g'), 200)
    end)"""


def _rpc_name(sample: str | None) -> str | None:
    """שם הפונקציה מדגימה שנבנתה ב-`_SAMPLE_SQL`, או None לשאילתה רגילה.

    ‏`cron: ` היא פקודת `net.http_post ... where public.<שער>()`. כל הפקודות
    האלה מתחילות באותם 200 תווים, ושם השער - מה שבאמת עולה זמן - יושב
    אחריהם (26.11.2026: ממצא על `notification_push_ready` בלי השם שלה).
    """
    if sample and sample.startswith(("rpc: ", "cron: ")):
        return sample.split(": ", 1)[1].split(" | ", 1)[0].strip() or None
    return None


def _is_cron(m: dict, cron_commands: tuple[str, ...] = ()) -> bool:
    """פקודת cron: `net.http_post`, או משפט שיושב בפקודה של job ב-pg_cron.

    ‏pg_stat_statements רושם כל משפט בפקודה מרובת משפטים בנפרד, ולכן
    ‏`select public.csm_notify_run()` - המשפט הראשון של ה-job ‏`csm-notify`,
    שרץ כל דקה - נראה כמו שאילתה רגילה וקיבל את ההנחיה "האם צריך לקרוא לה
    כל כך הרבה" במקום את זו של החיבור הקר (6.12.2026: ‏42ms לקריאה על
    טבלאות של עשרות שורות, כשכל משפט בה רץ ב-0.1ms בחיבור חם).
    """
    sample = (m["sample"] or "").strip()
    if "net.http_post" in sample:
        return True
    # לפי שם הפונקציה ולא לפי הטקסט: pg_stat_statements מחליף קבועים ב-$1,
    # ולכן `select public.x_run(50)` שבפקודה נרשם כ-`select public.x_run($1)`.
    # רק משפט ש**מתחיל** בקריאה, כך ש-RPC של PostgREST לאותה פונקציה אינו cron.
    found = re.match(r"select\s+(public\.[a-z_0-9]+\()", sample, re.IGNORECASE)
    if not found:
        return False
    call = found.group(1).lower()
    return any(call in command.lower() for command in cron_commands)


def _cron_commands(ctx) -> tuple[str, ...]:
    """הפקודות של ה-jobs הפעילים, ברווח אחד - כמו הדגימה ב-`_SAMPLE_SQL`."""
    try:
        rows = ctx.db.rows(
            """
            select regexp_replace(command, '[[:space:]]+', ' ', 'g') as command
              from cron.job
             where active
            """
        )
    except Exception:  # noqa: BLE001
        return ()  # ‏בלי הרשימה נשארים עם הזיהוי לפי net.http_post
    return tuple(str(row["command"]) for row in rows if row["command"])


# פקודת cron (‏`net.http_post ... where <gate>()`) נמדדת בחיבור **קר**:
# ‏pg_cron פותח חיבור חדש לכל הרצה, וזמן הטעינה של הקטלוג נספר לשאילתה.
# נמדד ב-12.10.2026 על `showing_coord_ready()`: ‏11ms בקריאה הראשונה
# בחיבור, ‏0.02ms בחיבור חם - והממצא הראה 49ms ממוצע על 0 שורות בטבלה.
# אינדקס או שכתוב של הבדיקה לא יזיזו את המספר; רק פחות הרצות.
_CRON_COLD_START_HINT = (
    "זו פקודת cron, והזמן הוא בעיקר פתיחת חיבור קר: pg_cron פותח חיבור "
    "חדש בכל הרצה, וטעינת הקטלוג נספרת לשאילתה (הבדיקה עצמה לוקחת שבריר "
    "מילישנייה בחיבור חם). אינדקס לא יעזור כאן. מה שמוריד את המספר הוא "
    "פחות הרצות - תדירות נמוכה יותר, או איחוד כמה משימות של כל דקה "
    "לפקודה אחת שרצה בחיבור אחד."
)

# פקודת cron שחצתה את סף ה"איטית" אינה חיבור קר (עשרות מילישניות): הזמן
# הוא בפונקציית השער עצמה. ואיש אינו מחכה לה, ולכן השאלה היא זמן מסד.
_CRON_GATE_HINT = (
    "זו פקודת cron, והזמן הוא בפונקציית השער שבכותרת ולא בבקשת ה-HTTP. "
    "להריץ explain analyze על גוף הפונקציה כשאילתה (לא על הקריאה לה, "
    "שמסתירה את התוכנית), ולחפש פונקציה שרצה לכל שורה לפני הצמצום. "
    "כמה נמדד בכל שעה: cron.job_run_details של ה-job. מחזור יומי שם "
    "אינו החמרה, גם כש-prev_metric נמוך יותר - שתי סריקות מודדות שעות שונות."
)

# ‏`subject` של הממצא הוא טביעת האצבע של טקסט השאילתה, אבל
# ‏pg_stat_statements מפצל את אותו טקסט לשורה לכל role. ‏173 טביעות
# במסד הזה מופיעות ביותר משורה אחת — בעיקר קריאות PostgREST שמגיעות גם
# מ-`anon` וגם מ-`authenticated`. בלי `group by md5(query)` כל שורה
# הייתה מקבלת את אותו מפתח ודורסת את חברתה, והדלתא של הסריקה הבאה
# הייתה מחושבת מול הבסיס של ה-role השני.


def _previous_samples(ctx) -> dict[str, dict]:
    """הדגימה הגולמית של הסריקה הקודמת, לפי `subject`.

    ‏`pg_stat_statements` הוא מונה מצטבר, והממצאים כאן הם על **קצב**.
    כדי לגזור קצב צריך שתי נקודות בזמן, והשנייה חייבת לשרוד בין ריצות
    של תהליך שרץ פעם בשש שעות ומת.

    המקום שבו היא שורדת הוא `ops_findings.evidence` — אותה טבלה שהממצא
    נכתב אליה ממילא. **אין כאן טבלה חדשה וגם לא יכולה להיות:** חיבור
    הסריקה הוא `read_only` ברמת Postgres (ראו `db.py`), ולכן probe אינה
    יכולה לדגום ולשמור בעצמה. היא יכולה רק לקרוא את מה שה-`Writer` כתב
    בסוף הסריקה הקודמת.

    שורה שנסגרה (`resolved_at`) נקראת גם היא: הדגימה שבה עדיין תקפה
    כנקודת בסיס, ו-`last_seen` אומר מתי בדיוק היא נלקחה.
    """
    if not ctx.db.has_table("ops_findings"):
        return {}
    try:
        rows = ctx.db.rows(
            """
            select subject,
                   (evidence->>'calls')::bigint            as calls,
                   (evidence->>'total_ms')::float8         as total_ms,
                   extract(epoch from (now() - last_seen)) as age_sec
              from public.ops_findings
             where code in ('slow_query', 'heavy_query')
               and subject is not null
               and evidence ? 'total_ms'
             order by last_seen desc
            """
        )
    except Exception:  # noqa: BLE001
        # בסיס חסר אינו סיבה להפיל probe שלמה. הנפילה לאחור אינה שקטה:
        # ‏`window_source` בממצא יגיד "lifetime" במקום "delta".
        return {}

    out: dict[str, dict] = {}
    for row in rows:
        # אותה שאילתה יכולה להופיע גם כ-slow_query וגם כ-heavy_query, עם
        # אותו subject ואותה דגימה. הראשונה (החדשה ביותר) מנצחת.
        out.setdefault(str(row["subject"]), row)
    return out


def _window_start(ctx) -> str:
    """הביטוי שאומר מתי החל החלון של הרשומה — לנפילה לאחור בלבד.

    ‏PG17 נותן `stats_since` **לכל רשומה**, וזה המדויק: רשומה שנוצרה
    אתמול לא תיראה כאילו היא צוברת מאז האיפוס הגלובלי. בגרסה ישנה יותר
    העמודה אינה קיימת, ואז אין ברירה אלא `stats_reset` הגלובלי — שמותח
    את החלון ומקטין את הקצב, כלומר שוב שוגה לכיוון הבטוח.
    """
    try:
        found = ctx.db.one(
            """
            select 1 as ok
              from pg_attribute
             where attrelid = 'extensions.pg_stat_statements'::regclass
               and attname  = 'stats_since'
               and attnum > 0
            """
        )
    except Exception:  # noqa: BLE001
        found = None
    if found:
        return "stats_since"
    return "(select stats_reset from extensions.pg_stat_statements_info)"


def _slow_queries(ctx) -> Iterator[Finding]:
    """‏pg_stat_statements — מי באמת אוכל את המסד.

    שני ממצאים שונים מאותו מקור, ובכוונה:

    * **איטית** — ממוצע גבוה. זה מה שהמשתמש/ת מרגיש/ה.
    * **כבדה** — הרבה זמן מסד ליום. זו מה שמייקרת את החשבון, גם אם כל
      קריאה בודדת נראית סבירה. שאילתה של 10ms שרצה 200 אלף פעם היא
      הבעיה הגדולה יותר, והיא זו שלא מופיעה בשום דוח "שאילתות איטיות".

    ## למה **ליום** ולא "מאז איפוס הסטטיסטיקה"

    המונים ב-`pg_stat_statements` מצטברים ולעולם אינם יורדים. בדיקה
    שמשווה את הסכום המצטבר לסף קבוע נשברת בשלוש דרכים בבת אחת:

    * **הממצא אינו יכול להיסגר.** ברגע שעברה את הסף היא מעליו לנצח, גם
      אחרי שהשאילתה הפסיקה לרוץ לגמרי. הסגירה האוטומטית (`store.py`) —
      הדבר היחיד שמראה שמשהו תוקן — אינה יכולה לפעול עליה.
    * **‏`prev_metric` חסר משמעות.** מונה שרק עולה יכול להחמיר או לעמוד
      במקום, לעולם לא להשתפר. מנגנון המגמה מת.
    * **הסף אומר דבר אחר בכל יום.** ‏120 שניות הן הרבה ביום שאחרי
      איפוס, ואפס אחרי שנה.

    ‏**זה לא תיאורטי — זה קרה.** ב-19.9.2026 הממצא הכבד ביותר בדשבורד
    היה `net.http_post` של ה-cron: ‏173 שניות על פני 17,204 קריאות.
    השאילתה הזו לא רצה אפילו פעם אחת מאז 13.9 — ארבע מיגרציות
    (‏`20261020`, ‏`20261021`, ‏`20261029`) החליפו את פקודות ה-cron
    בגרסה מותנית, וה-17,204 הן מאובן של 29.8–13.9. שתי סריקות רצופות
    במרחק עשר שעות דיווחו **בדיוק** 173.2 שניות, ואיש לא יכול היה
    לראות מהמספר שהבעיה כבר נפתרה.

    ## איך נמדד החלון

    קודם כול דלתא מול הדגימה של הסריקה הקודמת (`_previous_samples`) —
    זה המדויק, ושאילתה שהפסיקה לרוץ צונחת לאפס תוך סריקה אחת. אם אין
    בסיס (סריקה ראשונה, או שאילתה שלא דווחה מעולם) נופלים לחלון החיים
    של הרשומה. מונה שירד — איפוס של `pg_stat_statements` — מזוהה בכך
    שהוא נמוך מהבסיס או שהרשומה צעירה מהדגימה, ואז גם הוא נופל לחלון
    החיים במקום לייצר דלתא שלילית.
    """
    t = ctx.settings.thresholds
    ctx.count()
    samples = _previous_samples(ctx)
    try:
        rows = ctx.db.rows(
            """
            select sum(calls)::bigint                          as calls,
                   sum(total_exec_time)                        as total_ms,
                   extract(epoch from (now() - min({window}))) as age_sec,
                   min({sample})                               as sample,
                   md5(query)                                  as fingerprint
              from extensions.pg_stat_statements
             where query not ilike '%%pg_stat_statements%%'
               and query not ilike '%%ops_agent%%'
               -- ‏LOCK TABLE הוא pg_dump (הסכימה ש-migration_apply.yml מושך
               -- בכל PR). הזמן שנרשם לו הוא המתנה לנעילה ולא עבודה של המסד:
               -- 3-8ms בקריאה רגילה, ו-50 שניות בקריאה אחת שחיכתה לנעילה.
               -- והטקסט מונה את כל הטבלאות, ולכן כל טבלה חדשה היא טביעת
               -- אצבע חדשה וממצא "חדש" (1.12.2026).
               and query not ilike 'lock table %%'
             group by md5(query)
            having sum(calls) >= %s
             order by sum(total_exec_time) desc
             limit {limit}
            """.format(window=_window_start(ctx), limit=_QUERY_CANDIDATES,
                       sample=_SAMPLE_SQL),
            (_MIN_LIFETIME_CALLS,),
        )
    except Exception as err:
        yield Finding(
            area="performance", code="stat_statements_unreadable", severity="low",
            subject="pg_stat_statements",
            title="לא ניתן לקרוא את סטטיסטיקת השאילתות",
            detail=str(err),
            suggestion="בלי זה אין דרך לדעת מה מעמיס על המסד. לוודא שה-extension "
                       "‏pg_stat_statements מותקן ושיש הרשאת קריאה.",
        )
        return

    measured = [_measure(row, samples) for row in rows]
    measured.sort(key=lambda m: m["sec_per_day"], reverse=True)
    cron_commands = _cron_commands(ctx)

    for m in measured[:10]:
        evidence = {
            "query": m["sample"],
            "mean_ms": round(m["mean_ms"], 1),
            "calls_per_day": round(m["calls_per_day"]),
            "sec_per_day": round(m["sec_per_day"], 1),
            "window_hours": round(m["window_sec"] / 3_600, 1),
            "window_source": m["source"],
            # הדגימה הגולמית. **זה הבסיס של הסריקה הבאה** — מפתח שיישמט
            # כאן יחזיר את הבדיקה כולה למדידה מצטברת, בשקט.
            "calls": m["calls"],
            "total_ms": round(m["total_ms"], 1),
        }
        # ‏`calls_per_day` חוסם רק את "איטית", וזו לא קפדנות יתר: ממוצע
        # גבוה על שאילתה שרצה פעמיים ביום אינו בעיה. ל"כבדה" אין גישה
        # כזו — היא נמדדת בזמן המסד שהיא צורכת, וחמש קריאות ביום של
        # שלוש שניות כל אחת הן בדיוק אותה בעיה.
        if (m["mean_ms"] >= t.slow_query_mean_ms
                and m["calls_per_day"] >= t.slow_query_min_calls_per_day):
            yield Finding(
                area="performance", code="slow_query",
                severity="high" if m["mean_ms"] >= t.slow_query_mean_ms * 5
                         else "medium",
                subject="query_" + m["fingerprint"],
                title="שאילתה איטית%s - ממוצע %.0fms"
                      % (_label(m), m["mean_ms"]),
                detail="%d קריאות ביום, ממוצע %.1fms, %.0f שניות מסד ליום. %s"
                       % (m["calls_per_day"], m["mean_ms"], m["sec_per_day"],
                          _window_text(m)),
                suggestion=_CRON_GATE_HINT if _is_cron(m) else
                           "להריץ explain analyze על השאילתה. ממוצע גבוה עם הרבה "
                           "קריאות הוא בדרך כלל אינדקס חסר או policy של RLS "
                           "שמחושב לכל שורה.",
                metric=round(m["mean_ms"], 1), metric_unit="ms",
                evidence=evidence,
            )
        elif m["sec_per_day"] >= t.heavy_query_sec_per_day:
            yield Finding(
                area="cost", code="heavy_query", severity="medium",
                subject="query_" + m["fingerprint"],
                title="שאילתה שצורכת את רוב זמן המסד%s" % _label(m),
                detail="%.0f שניות מסד ליום — %d קריאות ביום, ממוצע %.1fms "
                       "בלבד. %s"
                       % (m["sec_per_day"], m["calls_per_day"], m["mean_ms"],
                          _window_text(m)),
                suggestion=_CRON_COLD_START_HINT if _is_cron(m, cron_commands) else
                           "כל קריאה נראית זולה, ולכן היא לא מופיעה בשום דוח "
                           "'שאילתות איטיות'. השאלה כאן אינה כמה היא לוקחת אלא "
                           "האם צריך לקרוא לה כל כך הרבה.",
                metric=round(m["sec_per_day"], 1), metric_unit="שניות/יום",
                evidence=evidence,
            )


def _measure(row: dict, samples: dict[str, dict]) -> dict:
    """ממירה מונה מצטבר לקצב, מול הדגימה הקודמת אם יש כזו."""
    calls = int(row["calls"] or 0)
    total_ms = float(row["total_ms"] or 0.0)
    age_sec = float(row["age_sec"] or 0.0)
    fingerprint = str(row["fingerprint"])[:12]

    d_calls, d_ms, window_sec, source = calls, total_ms, age_sec, "lifetime"
    prev = samples.get("query_" + fingerprint)
    if prev is not None:
        prev_calls = prev["calls"]
        prev_ms = prev["total_ms"]
        prev_age = float(prev["age_sec"] or 0.0)
        # ‏calls שירד, total שירד, או רשומה צעירה מהדגימה — כל אחד מהם
        # פירושו איפוס של pg_stat_statements בין הסריקות, והדלתא הייתה
        # יוצאת שלילית או מנופחת.
        if (prev_calls is not None and prev_ms is not None and prev_age > 0
                and calls >= int(prev_calls) and total_ms >= float(prev_ms)
                and age_sec >= prev_age):
            d_calls = calls - int(prev_calls)
            d_ms = total_ms - float(prev_ms)
            window_sec = prev_age
            source = "delta"

    days = max(window_sec, _RATE_FLOOR_SEC) / 86_400.0
    return {
        "calls": calls,
        "total_ms": total_ms,
        "fingerprint": fingerprint,
        "sample": row["sample"],
        "window_sec": window_sec,
        "source": source,
        "calls_per_day": d_calls / days,
        "sec_per_day": (d_ms / 1_000.0) / days,
        "mean_ms": (d_ms / d_calls) if d_calls else 0.0,
    }


def _label(m: dict) -> str:
    """` (שם_פונקציה)` לכותרת, כדי שהכרטיס יגיד מה לבדוק."""
    name = _rpc_name(m["sample"])
    return " (%s)" % name if name else ""


def _window_text(m: dict) -> str:
    hours = m["window_sec"] / 3_600.0
    span = ("%.0f שעות" % hours) if hours < 48 else ("%.0f ימים" % (hours / 24))
    if m["source"] == "delta":
        return "נמדד על פני %s מאז הסריקה הקודמת." % span
    return "נמדד על פני %s — אין עדיין דגימה קודמת להשוות אליה." % span


def _seq_rate(seq_scan: int, reset_age_sec: float, prev: dict | None) -> dict:
    """סריקות רצף **ליום**, מול הדגימה הקודמת אם יש כזו.

    ‏`pg_stat_user_tables.seq_scan` הוא מונה מצטבר מאז איפוס הסטטיסטיקה,
    בדיוק כמו `pg_stat_statements` - ואותו לקח (`_slow_queries`): ממצא שנשען
    על הסכום אינו יכול להיסגר, והסף אומר דבר אחר בכל יום. ‏6.12.2026:
    ‏`pwa_install_events` דווחה על 1,255 סריקות - שנצברו ב-135 יום, כלומר 9
    ביום, והממצא נפתח רק כי הטבלה חצתה 2,000 שורות.

    קודם כול דלתא מול הדגימה שנשמרה ב-`evidence` של הסריקה הקודמת; בלי בסיס
    (טבלה שלא דווחה מעולם), או כשהמונה ירד (איפוס), נופלים לממוצע מאז
    האיפוס - שמותח את החלון ושוגה לכיוון הבטוח.
    """
    scans, window_sec, source = seq_scan, reset_age_sec, "lifetime"
    if prev is not None:
        prev_scans = prev.get("seq_scan")
        prev_age = float(prev.get("age_sec") or 0.0)
        if (prev_scans is not None and prev_age > 0
                and seq_scan >= int(prev_scans)
                and (reset_age_sec <= 0 or reset_age_sec >= prev_age)):
            scans = seq_scan - int(prev_scans)
            window_sec = prev_age
            source = "delta"
    if window_sec <= 0:
        # אין דגימה קודמת וגם אין תאריך איפוס: אין חלון, ולכן אין קצב. שקט
        # עדיף על חלוקה ברצפת השעה, שהייתה מנפחת מונה של חודשים פי אלף.
        return {"per_day": 0.0, "window_sec": 0.0, "source": source}
    days = max(window_sec, _RATE_FLOOR_SEC) / 86_400.0
    return {"per_day": scans / days, "window_sec": window_sec, "source": source}


def _seq_scans(ctx) -> Iterator[Finding]:
    """סריקת טבלה מלאה על טבלה גדולה = אינדקס חסר שממתין לקרות.

    הסף הוא על **קצב** (סריקות ליום, `_seq_rate`) ולא על המונה המצטבר.
    """
    t = ctx.settings.thresholds
    ctx.count()
    rows = ctx.db.rows(
        """
        select relname                        as table_name,
               seq_scan,
               idx_scan,
               n_live_tup                     as live_rows,
               seq_tup_read / greatest(seq_scan, 1) as rows_per_scan,
               (select extract(epoch from (now() - stats_reset))
                  from pg_stat_database
                 where datname = current_database()) as reset_age_sec
          from pg_stat_user_tables
         where schemaname = 'public'
           and n_live_tup >= %s
           and seq_scan > coalesce(idx_scan, 0)
         order by seq_tup_read desc
         limit 50
        """,
        (t.seq_scan_min_rows,),
    )
    samples: dict[str, dict] = {}
    if rows and ctx.db.has_table("ops_findings"):
        try:
            for prev in ctx.db.rows(
                """
                select subject,
                       (evidence->>'seq_scan')::bigint         as seq_scan,
                       extract(epoch from (now() - last_seen)) as age_sec
                  from public.ops_findings
                 where code = 'seq_scan'
                   and subject is not null
                   and evidence ? 'seq_scan'
                 order by last_seen desc
                """
            ):
                samples.setdefault(str(prev["subject"]), prev)
        except Exception:  # noqa: BLE001
            samples = {}  # ‏בלי בסיס נופלים לממוצע מאז האיפוס, לא מפילים את ה-probe

    for row in rows:
        rate = _seq_rate(int(row["seq_scan"] or 0),
                         float(row["reset_age_sec"] or 0.0),
                         samples.get(str(row["table_name"])))
        if rate["per_day"] < t.seq_scan_min_per_day:
            continue
        yield Finding(
            area="performance", code="seq_scan", severity="medium",
            subject=row["table_name"],
            title="סריקה מלאה על %s" % row["table_name"],
            detail="%.0f סריקות רצף ביום, כ-%d שורות בכל סריקה, %d שורות "
                   "בטבלה. %s מאז איפוס הסטטיסטיקה: %d סריקות רצף מול %d "
                   "שימושי אינדקס."
                   % (rate["per_day"], row["rows_per_scan"] or 0,
                      row["live_rows"], _window_text(rate),
                      row["seq_scan"], row["idx_scan"] or 0),
            suggestion="לזהות את השאילתה (ראו 'שאילתה איטית' באותו דוח) ולהוסיף "
                       "אינדקס במיגרציה. ‏**לא** להריץ create index ידנית — "
                       "זה מפיל את צינור המיגרציות (CLAUDE.md).",
            metric=round(rate["per_day"], 1), metric_unit="סריקות/יום",
            evidence={"live_rows": row["live_rows"],
                      "rows_per_scan": float(row["rows_per_scan"] or 0),
                      "window_hours": round(rate["window_sec"] / 3_600.0, 1),
                      "window_source": rate["source"],
                      # הדגימה הגולמית - **הבסיס של הסריקה הבאה**. בלי המפתח
                      # הזה הבדיקה חוזרת בשקט לממוצע מאז האיפוס.
                      "seq_scan": int(row["seq_scan"] or 0)},
        )


def _bloat(ctx) -> Iterator[Finding]:
    """שורות מתות שה-autovacuum לא מדביק."""
    t = ctx.settings.thresholds
    ctx.count()
    rows = ctx.db.rows(
        """
        select relname as table_name,
               n_live_tup as live_rows,
               n_dead_tup as dead_rows,
               round(n_dead_tup::numeric / greatest(n_live_tup, 1), 3) as ratio,
               last_autovacuum
          from pg_stat_user_tables
         where schemaname = 'public'
           and n_dead_tup > %s
           and n_dead_tup::numeric / greatest(n_live_tup, 1) > %s
         order by n_dead_tup desc
         limit 8
        """,
        (t.dead_tuple_min_rows, t.dead_tuple_ratio),
    )
    for row in rows:
        yield Finding(
            area="cost", code="table_bloat", severity="low",
            subject=row["table_name"],
            title="שורות מתות ב-%s" % row["table_name"],
            detail="%d שורות מתות מול %d חיות (יחס %.0f%%)."
                   % (row["dead_rows"], row["live_rows"], float(row["ratio"]) * 100),
            suggestion="הטבלה תופסת מקום ונסרקת לאט יותר ממה שצריך. בדרך כלל זו "
                       "טבלת תור שנמחקת ממנה הרבה. ‏autovacuum אגרסיבי יותר עליה "
                       "נקבע במיגרציה (alter table … set (autovacuum_…)).",
            metric=float(row["ratio"]) * 100, metric_unit="%",
            evidence={"dead_rows": row["dead_rows"], "live_rows": row["live_rows"],
                      "last_autovacuum": row["last_autovacuum"]},
        )


def _cache_hit(ctx) -> Iterator[Finding]:
    """יחס פגיעה במטמון. מתחת לסף — המסד קורא מהדיסק יותר מדי."""
    t = ctx.settings.thresholds
    ctx.count()
    row = ctx.db.one(
        """
        select sum(heap_blks_hit)  as hits,
               sum(heap_blks_read) as reads
          from pg_statio_user_tables
        """
    )
    hits = float((row or {}).get("hits") or 0)
    reads = float((row or {}).get("reads") or 0)
    total = hits + reads
    if total < t.cache_hit_min_blocks:
        return
    ratio = hits / total
    if ratio >= t.cache_hit_min:
        return
    yield Finding(
        area="performance", code="cache_hit_low", severity="medium",
        subject="buffer_cache",
        title="יחס המטמון של המסד ירד ל-%.1f%%" % (ratio * 100),
        detail="%.0f קריאות מהדיסק מול %.0f מהזיכרון." % (reads, hits),
        suggestion="בדרך כלל אחד משניים: המסד גדל מעבר לזיכרון שיש לו, או "
                   "ששאילתה סורקת טבלה גדולה ודוחפת החוצה את השאר.",
        metric=ratio * 100, metric_unit="%",
    )


def _unused_indexes(ctx) -> Iterator[Finding]:
    """אינדקס שלא נקרא אף פעם — עולה בכל כתיבה ולא מחזיר דבר.

    הסינון על גיל האינדקס חשוב: אינדקס שנוצר אתמול "לא בשימוש" בהגדרה,
    וממצא עליו הוא רעש שמלמד להתעלם מהדוח.

    ‏**אבל Postgres אינו שומר מתי אינדקס נוצר.** התנאי ב-SQL בודק את גיל
    ה**סטטיסטיקה** (‏`stats_reset`), וזה דבר אחר: ב-22.11.2026 נפתח ממצא על
    ‏`whatsapp_messages_phone_number_created_idx` ביום שבו המיגרציה שיצרה
    אותו מוזגה, כי הסטטיסטיקה של המסד היא מיולי. לכן הגיל נמדד גם ממה
    שהסוכן עצמו ראה: עד ש-`unused_index_min_age_days` עברו מ-`first_seen`,
    הממצא הוא `info` (נרשם, לא נספר ולא נכנס לסבב היומי), ורק אחר כך `low`.
    התנאי על `stats_reset` נשאר, ותפקידו אחר: מיד אחרי איפוס סטטיסטיקה
    ‏`idx_scan` הוא 0 לכל האינדקסים, ובלעדיו כולם היו נפתחים יחד.
    """
    t = ctx.settings.thresholds
    ctx.count()
    watched = _unused_index_watch_days(ctx)
    rows = ctx.db.rows(
        """
        select s.indexrelname as index_name,
               s.relname      as table_name,
               pg_relation_size(s.indexrelid) / 1024 as kb,
               s.idx_scan
          from pg_stat_user_indexes s
          join pg_index i on i.indexrelid = s.indexrelid
         where s.schemaname = 'public'
           and s.idx_scan = 0
           and not i.indisunique
           and not i.indisprimary
           and pg_relation_size(s.indexrelid) / 1024 >= %s
           and (select greatest(coalesce(stats_reset, '-infinity'::timestamptz),
                                '-infinity'::timestamptz)
                  from pg_stat_database
                 where datname = current_database())
               < now() - make_interval(days => %s)
         order by pg_relation_size(s.indexrelid) desc
         limit 12
        """,
        (t.unused_index_min_kb, t.unused_index_min_age_days),
    )
    for row in rows:
        subject = "%s.%s" % (row["table_name"], row["index_name"])
        days = watched.get(subject) if watched is not None else None
        # ‏`watched is None` = הקריאה עצמה נכשלה. אז לא יודעים כלום על הגיל,
        # וחוזרים להתנהגות הישנה (‏low) במקום להוריד בשקט ממצאים ותיקים ל-info.
        settled = (watched is None
                   or _unused_index_settled(days, t.unused_index_min_age_days))
        yield Finding(
            area="cost", code="unused_index",
            severity="low" if settled else "info",
            subject=subject,
            title="אינדקס שלא נקרא: %s" % row["index_name"],
            detail="על %s, תופס %d KB, אפס שימושים מאז איפוס הסטטיסטיקה.%s"
                   % (row["table_name"], row["kb"],
                      "" if settled else
                      " נצפה לראשונה לפני %d ימים - ייתכן שהוא פשוט חדש, "
                      "ולכן עדיין לא נספר (%d ימים)."
                      % (int(days or 0), t.unused_index_min_age_days)),
            suggestion="אינדקס לא בשימוש מאט כל INSERT ו-UPDATE בטבלה. לפני "
                       "מחיקה — לוודא שהוא לא נועד לשאילתה עונתית (דוח חודשי, "
                       "מיגרציה). המחיקה נעשית במיגרציה, לא ידנית.",
            metric=float(row["kb"]), metric_unit="KB",
            evidence={"table": row["table_name"]},
        )


def _unused_index_settled(days: float | None, min_days: int) -> bool:
    """האם האינדקס נצפה לא-בשימוש מספיק זמן כדי שזה יגיד משהו.

    ‏`None` = הסריקה הראשונה שרואה אותו. אין דרך להבדיל אז בין אינדקס
    חדש לבין ישן שרק עכשיו חצה את סף הגודל, ולכן מחכים בשני המקרים.
    """
    return days is not None and days >= min_days


def _unused_index_watch_days(ctx) -> dict[str, float] | None:
    """כמה ימים כל אינדקס כבר מדווח ברצף, לפי `first_seen` של הממצא הפתוח.

    ממצא שנסגר (האינדקס נקרא, או נמחק) ונפתח מחדש מקבל `first_seen` חדש
    ב-`store.py`, ולכן הספירה מתחילה מחדש - וזה הכיוון הנכון.

    ‏`None` (ולא מילון ריק) כשהקריאה נכשלה: מילון ריק אומר "אף אינדקס לא
    נצפה עדיין", וזה היה הופך כל ממצא ותיק ל-info בסריקה אחת.
    """
    if not ctx.db.has_table("ops_findings"):
        return {}
    try:
        rows = ctx.db.rows(
            """
            select subject,
                   extract(epoch from (now() - first_seen)) / 86400.0 as days
              from public.ops_findings
             where code = 'unused_index'
               and resolved_at is null
               and subject is not null
            """
        )
    except Exception:  # noqa: BLE001
        return None
    return {str(r["subject"]): float(r["days"] or 0.0) for r in rows}


def _missing_fk_indexes(ctx) -> Iterator[Finding]:
    """מפתח זר בלי אינדקס — מחיקה בטבלת האב סורקת את כל טבלת הבן."""
    ctx.count()
    rows = ctx.db.rows(
        """
        select c.conrelid::regclass::text as table_name,
               c.conname                  as constraint_name,
               a.attname                  as column_name,
               pg_relation_size(c.conrelid) / 1024 as table_kb
          from pg_constraint c
          join pg_attribute a
            on a.attrelid = c.conrelid
           and a.attnum = c.conkey[1]
          join pg_class t on t.oid = c.conrelid
          join pg_namespace n on n.oid = t.relnamespace
         where c.contype = 'f'
           and n.nspname = 'public'
           and array_length(c.conkey, 1) = 1
           and not exists (
                 select 1 from pg_index i
                  where i.indrelid = c.conrelid
                    and i.indkey[0] = c.conkey[1]
               )
           and pg_relation_size(c.conrelid) > 200 * 1024
         order by pg_relation_size(c.conrelid) desc
         limit 10
        """
    )
    for row in rows:
        yield Finding(
            area="performance", code="unindexed_fk", severity="low",
            subject="%s.%s" % (row["table_name"], row["column_name"]),
            title="מפתח זר בלי אינדקס: %s.%s"
                  % (row["table_name"], row["column_name"]),
            detail="הטבלה תופסת %d KB. מחיקה או עדכון בטבלת האב סורקת אותה במלואה."
                   % row["table_kb"],
            suggestion="להוסיף אינדקס על העמודה במיגרציה. רלוונטי במיוחד לטבלאות "
                       "שנמחקות מהן שורות (סגירת חשבון, ניקוי תור).",
            metric=float(row["table_kb"]), metric_unit="KB",
            evidence={"constraint": row["constraint_name"]},
        )


def _connections(ctx) -> Iterator[Finding]:
    """חיבורים פתוחים מול התקרה, וחיבורים שנתקעו ב-idle in transaction.

    ‏`idle in transaction` הוא הרוצח השקט: החיבור מחזיק נעילות ומונע
    מ-autovacuum לנקות, והאתר מאט בלי שאף שאילתה תיראה איטית.
    """
    ctx.count()
    row = ctx.db.one(
        """
        select count(*)                                                   as total,
               count(*) filter (where state = 'active')                   as active,
               count(*) filter (where state = 'idle in transaction')      as idle_tx,
               (select setting::int from pg_settings where name = 'max_connections')
                                                                          as max_conn,
               coalesce(max(extract(epoch from (now() - state_change)))
                        filter (where state = 'idle in transaction'), 0)  as idle_tx_sec
          from pg_stat_activity
         where datname = current_database()
        """
    )
    if not row:
        return

    total = int(row["total"] or 0)
    max_conn = int(row["max_conn"] or 1)
    if total / max_conn >= 0.8:
        yield Finding(
            area="health", code="connections_high", severity="high",
            subject="connections",
            title="החיבורים למסד מתקרבים לתקרה",
            detail="%d חיבורים פתוחים מתוך %d." % (total, max_conn),
            suggestion="מעל התקרה, בקשות מהאתר נדחות בשגיאת חיבור. לבדוק אם יש "
                       "תהליך שפותח חיבורים ולא סוגר.",
            metric=float(total), metric_unit="חיבורים",
            evidence={"max_connections": max_conn},
        )

    idle_sec = float(row["idle_tx_sec"] or 0)
    if int(row["idle_tx"] or 0) and idle_sec > 300:
        yield Finding(
            area="performance", code="idle_in_transaction", severity="medium",
            subject="idle_in_transaction",
            title="חיבור תקוע בתוך טרנזקציה",
            detail="%d חיבורים במצב idle in transaction, הוותיק כבר %.0f דקות."
                   % (int(row["idle_tx"]), idle_sec / 60),
            suggestion="חיבור כזה מחזיק נעילות ומונע מ-autovacuum לנקות. האתר "
                       "מאט בלי ששום שאילתה תיראה איטית.",
            metric=idle_sec / 60, metric_unit="דקות",
        )
