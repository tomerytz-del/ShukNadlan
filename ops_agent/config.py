"""ההגדרות והספים של הסוכן התפעולי.

**כל סף מספרי במערכת יושב כאן ולא בתוך ה-probe.** לא מטעמי סדר: סף
שמפוזר בקוד הוא סף שאיש אינו יודע מהו, וממצא שמופיע כל יום בלי שאיש
מתקן אותו הוא ממצא שהסף שלו שגוי. כשכולם במקום אחד, כיול הוא עריכה של
שורה אחת, והוויכוח על "האם 800ms זה איטי" נעשה פעם אחת.

הסביבה שהסוכן צריך:

* ‏`SUPABASE_DB_URL` — **חובה.** קריאה בלבד (ראו `db.py`). אותו סוד
  שכבר משמש את `supabase_migrations.yml` ואת בדיקת הוואטסאפ.
* ‏`SITE_BASE_URL` — לאן לשלוח את בדיקות הזמן החי. ברירת המחדל היא
  הפרודקשן.
* ‏`GITHUB_TOKEN` + `GITHUB_REPOSITORY` — לבדיקת בריאות ה-workflows.
  בלעדיהם ה-probe מדלג ומדווח על כך.
* ‏`MAKE_API_TOKEN` — טוקן API של Make עם ‏`scenarios:read`, לבדיקה שתרחישי
  הפרסום לפייסבוק ולאינסטגרם פעילים. בלעדיו הבדיקה נשענת על התור בלבד
  ומדווחת שהיא חלקית.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field


def _int(name: str, default: int) -> int:
    raw = (os.environ.get(name) or "").strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    raw = (os.environ.get(name) or "").strip()
    try:
        return float(raw) if raw else default
    except ValueError:
        return default


@dataclass
class Thresholds:
    # ---------------------------------------------------------------- מסד

    # שאילתה שממוצע הריצה שלה מעל זה, והיא נקראת הרבה, היא מה שמייקר את
    # המסד. ‏200ms נבחר כי מתחתיו המשתמש/ת אינו/ה מרגיש/ה, ומעליו כל
    # קריאה נוספת מצטברת.
    slow_query_mean_ms: float = 200.0
    # שאילתה איטית שנקראת פעמיים ביום אינה בעיה. הסף הזה מפריד בין
    # "איטית" ל"איטית ומשמעותית". **ליום ולא "אי פעם"**, כי המונים ב-
    # ‏pg_stat_statements מצטברים ו"50 קריאות" מתקיים בסוף גם על שאילתה
    # שרצה פעם בחודש.
    slow_query_min_calls_per_day: int = 50
    # כמה זמן מסד השאילתה צורכת **ליום**. זה המדד ל"שואב משאבים באופן
    # לא פרופורציונלי" — לא הממוצע, וגם לא הסכום מאז איפוס הסטטיסטיקה:
    # סכום מצטבר רק עולה, ולכן ממצא שנשען עליו אינו יכול להיסגר לעולם
    # (ההסבר המלא ב-`probes/database.py`, ‏`_slow_queries`).
    #
    # דקה של זמן מסד ביום על שאילתה אחת. הכיול: ב-19.9.2026 הצרכנית
    # הגדולה בפרודקשן הייתה `notification_push_ready()` עם 11.6
    # שניות/יום, כלומר הסף יורה בערך פי חמישה מעל הגרוע של היום.
    heavy_query_sec_per_day: float = 60.0

    # טבלה שגדולה מזה ונסרקת ברצף היא אינדקס חסר שממתין לקרות. מתחת לזה
    # ‏Postgres בוחר seq scan בכוונה והוא צודק.
    seq_scan_min_rows: int = 2_000
    seq_scan_min_scans: int = 500

    # אינדקס שלא נקרא אף פעם ותופס מקום — עולה בכל INSERT ולא מחזיר דבר.
    unused_index_min_kb: int = 64
    # ...אבל רק אם המסד אסף מספיק סטטיסטיקה. אינדקס שנוצר אתמול "לא
    # בשימוש" בהגדרה, וממצא עליו הוא רעש.
    unused_index_min_age_days: int = 14

    # שורות מתות ביחס לחיות. מעל זה autovacuum לא מדביק את הקצב.
    dead_tuple_ratio: float = 0.25
    dead_tuple_min_rows: int = 1_000

    # יחס הפגיעה במטמון. מתחת ל-95% המסד קורא מהדיסק יותר מדי.
    cache_hit_min: float = 0.95
    cache_hit_min_blocks: int = 100_000

    # ---------------------------------------------------------------- בריאות

    # תור שיש בו שורה ממתינה יותר מזה — משהו בצד השני לא רץ.
    queue_stuck_hours: int = 6
    queue_stuck_critical_hours: int = 24
    # כמה שורות תקועות הופכות תקלה נקודתית לתקלת מערכת.
    queue_stuck_critical_rows: int = 25
    # הרצפה שמתחתיה תור תקוע הוא מטרד ולא תקלה. שורה אחת שנתקעה היא
    # כנראה שורה אחת רעה (נכס שירד מפרסום, קלט שגוי) — לא מנגנון שבור.
    # בלי הרצפה הזו שורה בודדת בת יומיים פתחה Issue בדרגת "חמור".
    queue_stuck_critical_min_rows: int = 3

    # ‏job של pg_cron שנכשל בחלון הזה. ‏cron הוא איך שרוב האוטומציה כאן
    # רצה — job שנופל בשקט הוא בדיוק סוג התקלה שאין לה שום סימן אחר.
    cron_window_hours: int = 24
    cron_fail_min: int = 1
    # ‏job שאמור לרוץ כל חמש דקות ולא רץ שעה — הוא כבוי או תקוע.
    cron_silent_factor: float = 12.0

    # ברירת מחדל לשקט של מנוע. **הסף האמיתי יושב לכל מנוע בנפרד**
    # ב-`ENGINES` למטה, כי לכל פיד קצב משלו — ראו שם.
    engine_silence_hours: int = 12
    # מנוע ש**קרא את הפידים שלו בהצלחה** בתוך `engine_fetch_fresh_hours`
    # אינו "שותק" - הוא רץ ולא מצא מה לשמור. השקט שלו מדווח רק מעבר ל-
    # `engine_fed_silence_hours`. ‏120 שעות: פי שניים מהפער הגדול ביותר של
    # `news_items` ב-90 יום (59 שעות, סוף שבוע), כלומר סוף שבוע ארוך וחג
    # עוברים בשקט, ושבוע בלי מבזק אחד - לא. ‏24 שעות לרעננות: ה-workflow
    # מתוזמן לכל שעתיים, ובפועל GitHub מריץ אותו כל 7 עד 13 שעות.
    engine_fetch_fresh_hours: int = 24
    engine_fed_silence_hours: int = 120

    # ---------------------------------------------------------------- צינור

    # יומן הגישה למידע (תקנה 10) שלא התעדכן. ‏`access_log.yml` מתוזמן כל
    # שעה, אבל **GitHub אינו מריץ אותו כל שעה**: ב-20.10-11.11.2026, על
    # 96 מרווחים בין הרצות מתוזמנות, החציון היה 5.4 שעות, אחוזון 90 היה
    # 8.0 והמקסימום 10.8. הסף הקודם (6 שעות) ישב מתחת לחציון של השבועיים
    # האחרונים (6.5), ולכן יותר ממחצית המרווחים חצו אותו, והממצא נפתח
    # בדרגה גבוהה על צינור תקין (11.11.2026). ‏12 שעות הוא מעל המרווח
    # הארוך ביותר שנמדד, ומשאיר שישה ימים וחצי מתוך שבעת הימים ש-Supabase
    # שומרת. ‏96 שעות הוא "חמור": נשארים פחות משלושה ימים עד שהתיעוד
    # נמחק אצל Supabase ואובד. ‏docs/data-access-log.md
    access_log_stale_hours_high: int = 12
    access_log_stale_hours_critical: int = 96

    # ---------------------------------------------------------------- חזית

    # משקל ה-HTML **אחרי דחיסה** — מה שבאמת עובר ברשת, כי זה מה שקובע
    # את זמן ההורדה. הסף על הקובץ הלא-דחוס היה שגוי ביחידה בדיוק כמו
    # ‏`heavy_query`: ‏250KB בדיסק הם 72KB ברשת, וממצא שנפתח עליהם הוא
    # רעש (ההסבר ב-`probes/frontend.py`, ‏`_page_weight`).
    #
    # הכיול: החציון של דף ציבורי באתר הוא 13.8KB דחוסים. ‏60 הוא בערך
    # פי ארבעה מזה — חריג אמיתי ולא שונות רגילה — ו-120 הוא הגודל שבו
    # ההורדה עצמה נמדדת בשניות ברשת סלולרית איטית.
    page_wire_kb_warn: int = 60
    page_wire_kb_high: int = 120
    # דף האזור האישי הוא אפליקציה ולא דף תוכן, ולכן מודדים אותו אחרת:
    # נטען פעם אחת ביום עבודה, ומיד אחר כך יושב במטמון.
    app_page_wire_kb_warn: int = 200
    app_page_wire_kb_high: int = 350

    # קובץ js/css ב-`assets/` **אחרי דחיסה**, מאותה סיבה בדיוק כמו
    # `page_wire_kb_*`: ‏Netlify מגיש אותו דחוס, ומדידת הקובץ מהדיסק
    # מודדת מה שאיש אינו מוריד. ‏`crm.js` הוא 1,122KB בדיסק ו-310KB
    # ברשת — ההפרש הוא בין "חריג מפלצתי" ל"חריג".
    #
    # הכיול מהאתר עצמו: 30 קובצי js/css, חציון 5.5KB דחוסים, אחוזון 90
    # על 40.8KB. ‏100KB הוא בערך פי 18 מהחציון, ומבודד את החריג האמיתי
    # היחיד (`crm.js`) בלי לסמן את `home.js` (‏81KB) — באנדל של דף אחד
    # שעושה בדיוק את עבודתו.
    asset_wire_kb_warn: int = 100
    # תמונה נמדדת **בדיסק** ולא דחוסה, וזה הנכון: ‏PNG ו-JPEG כבר דחוסים,
    # ‏Netlify אינו מוסיף עליהם gzip, והקובץ הוא מה שעובר.
    image_kb_warn: int = 200

    # זמן עד הבייט הראשון. מעל זה השרת (או ה-CDN) הוא הצוואר, לא הדף.
    ttfb_warn_ms: int = 800
    ttfb_high_ms: int = 2_000
    # דף שחצה את הסף נמדד עוד פעמיים, והממצא נשען על החציון של השלוש:
    # הבקשה הראשונה לכתובת פוגשת צומת edge קר ואיטית פי 2-3 מהבאות.
    ttfb_resamples: int = 2
    # זמן ההורדה המלא של המסמך.
    page_ms_warn: int = 2_500
    page_ms_high: int = 5_000

    # ---------------------------------------------------------------- התנהגות

    # נכס שנצפה הרבה ואיש לא פנה לגביו. זו הצורה שבה "יציאה מדף" נראית
    # במסד שלנו — ראו docs/ops-agent.md על מה שחסר כאן ומה GA4 כן יודע.
    zero_lead_min_views: int = 40
    # שיעור הפנייה הממוצע שמתחתיו הדף נחשב חלש ביחס לעצמו.
    contact_rate_floor: float = 0.01

    # משפך ההתקנה: כמה מאלה שראו את ההצעה לחצו.
    pwa_click_rate_floor: float = 0.03
    pwa_min_impressions: int = 200

    # התראה שנשלחה ונכשלה. מעל האחוז הזה הערוץ שבור ולא "נדיר".
    alert_fail_rate: float = 0.15
    alert_min_attempts: int = 20

    # ---------------------------------------------------------------- אבטחה

    # פונקציית SECURITY DEFINER שאנונימי/ת יכול/ה להריץ. ‏PostgREST חושף
    # כל פונקציה ב-/rest/v1/rpc/ — זו נקודת קצה פתוחה, לא פרט פנימי.
    # אין כאן סף: כל מופע הוא ממצא.

    # ---------------------------------------------------------------- workflows

    workflow_window_runs: int = 20
    workflow_fail_rate: float = 0.25
    # ‏workflow שההרצה האחרונה שלו עברה מדווח כ"לסירוגין" רק מעל מספר
    # הרצות כזה. מתחת לו, כישלון שתוקן הוא אירוע ולא דפוס: ב-workflow
    # חודשי שתי הרצות הן חודשיים.
    workflow_flaky_min_runs: int = 8
    # ‏workflow מתוזמן שלא רץ פי כמה מהתדירות שלו — כבוי או תקוע.
    workflow_silent_days: int = 3

    # ---------------------------------------------------------------- קמפיינים (probes/ads.py)

    # הסנכרון הלילי רץ פעם ביום (00:10 UTC). ‏36 שעות = לילה אחד שהוחמץ
    # ועוד מרווח, ולא "לא רץ היום עדיין".
    ads_sync_silent_hours: int = 36
    # קמפיין לידים שהוציא את זה בחמשת הימים המלאים האחרונים ולא הביא ליד
    # אחד. **חמישה ימים מלאים**, בלי היום ואתמול: מטא מעדכנת לידים באיחור
    # של עד 48 שעות, ושני הימים האחרונים היו נראים "בלי לידים" תמיד.
    # ‏₪100 = שלושה-ארבעה ימים בתקציב ההתחלה שהסקיל ממליץ עליו (₪30-50
    # ליום) - מתחת לזה אפס לידים הוא עוד לא סימן.
    ads_no_leads_days: int = 5
    ads_no_leads_min_spend: float = 100.0
    # ליד ממטא שנכשל ולא נכנס לפלטפורמה. ‏attempts >= 5 = הנעילה כבר לא
    # תיקח אותו (ads_lead_claim), כלומר הוא אבוד עד שמישהו לוחץ "נסו שוב".
    ads_lead_max_attempts: int = 5
    ads_lead_failed_hours: int = 6
    # ליד שממתין לשיוך טופס. יום שלם = מישהו פתח טופס חדש ושכח לשייך.
    ads_lead_unmapped_hours: int = 24
    # יצירת קמפיין שנעצרה באמצע משאירה אובייקטים בחשבון.
    ads_campaign_partial_hours: int = 1


@dataclass
class Settings:
    db_url: str = ""
    site_base_url: str = "https://shuknadlan.co.il"
    # ענף ברירת המחדל. בריאות ה-workflows נמדדת עליו בלבד — הרצה על ענף
    # ‏PR שנכשלה היא הבדיקה עובדת, לא האוטומציה שבורה.
    default_branch: str = "main"
    github_token: str = ""
    github_repo: str = ""
    make_api_token: str = ""
    make_api_base: str = "https://eu1.make.com/api/v2"
    # פרויקט Supabase — לקישורים בדוח בלבד, לא לגישה.
    project_ref: str = "obookujgolazrwycsiyn"

    dry_run: bool = False
    only: tuple[str, ...] = ()
    # שנייה אחת לשאילתת ניטור היא הרבה. הסוכן רץ על מסד הפרודקשן, והוא
    # האחרון שמותר לו להיות הסיבה לעומס.
    statement_timeout_ms: int = 15_000
    http_timeout_s: float = 20.0

    thresholds: Thresholds = field(default_factory=Thresholds)

    @classmethod
    def from_env(cls) -> "Settings":
        only_raw = (os.environ.get("OPS_ONLY") or "").strip()
        return cls(
            db_url=(os.environ.get("SUPABASE_DB_URL") or "").strip(),
            site_base_url=(os.environ.get("SITE_BASE_URL")
                           or "https://shuknadlan.co.il").strip().rstrip("/"),
            github_token=(os.environ.get("GITHUB_TOKEN") or "").strip(),
            github_repo=(os.environ.get("GITHUB_REPOSITORY") or "").strip(),
            make_api_token=(os.environ.get("MAKE_API_TOKEN") or "").strip(),
            make_api_base=(os.environ.get("MAKE_API_BASE")
                           or "https://eu1.make.com/api/v2").strip().rstrip("/"),
            dry_run=(os.environ.get("OPS_DRY_RUN") or "").strip().lower()
            in ("1", "true", "yes"),
            only=tuple(p.strip() for p in only_raw.split(",") if p.strip()),
            statement_timeout_ms=_int("OPS_STATEMENT_TIMEOUT_MS", 15_000),
            http_timeout_s=_float("OPS_HTTP_TIMEOUT_S", 20.0),
        )


# הדפים הציבוריים שנמדדים חי. לא כל דף — מדידה של 30 דפים בכל סריקה היא
# 30 בקשות לאתר הפרודקשן כל שש שעות, בלי שהתשובה תשתנה בין רובם. אלה
# הדפים שכל מסע באתר עובר בהם.
# ‏בלי `.html`: ‏Netlify מפנה את הצורה עם הסיומת (‏301), ומדידה שלה מודדת
# את ההפניה ועוד בקשה, ולא את הדף. זו גם הצורה שכל קישור באתר משתמש בה
# ‏(CLAUDE.md). הסדר אינו משנה עוד - בקשת חימום פותחת את החיבור לפני כולם.
LIVE_PAGES = (
    ("/", "דף הבית"),
    ("/property", "דף נכס"),
    ("/agencies", "מדריך המשרדים"),
    ("/projects", "פרויקטים חדשים"),
    ("/articles", "כתבות"),
    ("/pricing", "מסלולים"),
)

# דפים שהם אפליקציה ולא דף תוכן — נמדדים מול סף אחר.
APP_PAGES = ("crm.html", "developer-crm.html", "professional-manage.html", "professional-crm.html")

# התורים שהסוכן בודק. ‏(טבלה, עמודת סטטוס, הערכים שנחשבים "ממתין",
# עמודת הזמן, שם קריא, מה שבור כשזה נתקע).
QUEUES = (
    ("property_description_jobs", "status", ("pending", "queued"), "created_at",
     "תיאורים שיווקיים", "נכס מתפרסם בלי תיאור"),
    ("property_publications", "status", ("pending", "queued"), "created_at",
     "פרסום לרשתות", "המודעה לא יוצאת לפייסבוק או לאינסטגרם"),
    ("visualization_jobs", "status", ("pending", "queued", "running"), "created_at",
     "הדמיות נכס", "ההדמיה לא נוצרת והסוכן/ת ממתין/ה"),
    # ‏הסטטוסים של ההפקה עצמה, לא של תור גנרי: עד 8.10.2026 נבדקו כאן
    # pending/queued/running, שאינם קיימים בטבלה, ובקשה ששולמה ונתקעה לא
    # הופיעה בדשבורד לעולם. ‏pending_reel / rendering: רילס בתבנית D שממתין
    # למפיק או אצלו (‏docs/property-marketing-video.md).
    ("property_video_jobs", "status", ("pending_reel", "rendering", "generating_clips", "merging", "uploading"), "created_at",
     "סרטוני שיווק", "שולם וסרטון לא הופק"),
    ("media_processing_queue", "status", ("pending", "queued"), "created_at",
     "עיבוד מדיה", "תמונות שהועלו לא נכנסות לנכס"),
    ("saved_search_alerts", "status", ("pending", "queued"), "created_at",
     "התראות הסוכן החכם", "מחפש/ת דירה לא מקבל/ת התראה"),
)

# ---------------------------------------------------------------------------
# נקודות קצה שנועדו להיות פומביות, במוצהר
#
# ‏Edge Function עם `verify_jwt = false` שאינה מאמתת דבר היא **לא בהכרח
# חור**: טופס ציבורי חייב להיות נגיש למי שאינו מחובר/ת, וזו כל מטרתו.
# הבדיקה אינה יכולה להסיק את זה מהקוד, ולכן הרשימה מוצהרת כאן.
#
# **למה רשימה ולא היוריסטיקה:** ברירת המחדל היא חשד. פונקציה חדשה בלי
# אימות תדווח כ-`high` עד שמישהו/י **יחליט/תחליט במודע** להוסיף אותה
# לכאן. היוריסטיקה לפי שם ("כל מה שנגמר ב-intake") הייתה מכסה גם את
# הפונקציה הבאה שתיקרא כך בטעות.
#
# מה שכן נשאר פתוח לגבי כולן: הגבלת קצב. טופס ציבורי בלי rate limit הוא
# הזמנה להצפה, וזה תקף גם כשהוא "אמור" להיות פומבי.
PUBLIC_EDGE_FUNCTIONS = frozenset({
    # טפסי קליטה — הגולש/ת אינו/ה מחובר/ת בהגדרה
    "owner-lead-intake",
    "mortgage-lead-intake",
    # שאלה לעו"ד מדף הנכס. הגולש אינו מחובר. הליד pending עד אימות טלפון בוואטסאפ; בלם ההצפה ב-lawyer_lead_submit:
    # 5 לשעה לכתובת, 20 לנכס, 200 לאתר.
    "lawyer-lead-intake",
    "property-inquiry-intake",
    # לחיצה על וואטסאפ או חיוג בנכס ביריד. הגולש אינו מחובר. אין שם ואין
    # טלפון. ההצפה נעצרת ב-fair_contact_click: כפילות של אותו דפדפן ל-15
    # דקות. 200 לשעה לגיבוב על נכס, 500 לנכס מכל הכתובות, 2,000 לגיבוב,
    # 3,000 לאתר. IPv6 לפי /64. מנעול לננכס בלי המתנה. תקרה מלאה היא ממצא.
    "fair-contact-log",
    "agent-direct-inquiry-intake",
    "saved-search-intake",
    "project-lead-intake",
    "newsletter-subscribe",
    "open-house-subscribe",
    "submit-review",
    # הרשמות — נקודת הכניסה הראשונה, לפני שיש חשבון
    "agency-signup",
    "developer-signup",
    "professional-signup",
    # פתיחת חשבון כניסה לבעל מקצוע שכבר נרשם: מוגנת באסימון הכרטיסייה (UUID בגוף הבקשה)
    "professional-account",
    # שליפות ממרשמים ציבוריים. אין בהן נתון שלנו
    "company-registry-lookup",
    "broker-license-lookup",
    # דיווחי הפרה של ה-CSP (‏report-uri ב-_headers). הדפדפן שולח אותם בעצמו,
    # בלי שום כותרת שלנו, ולכן אין מה לאמת. נשמרת ספירה יומית בלבד, בלי IP
    # ובלי user-agent; ‏csp_report_add נעולה ל-service_role, ותקרה של 2,000
    # שורות חדשות ליום במסד היא ההגנה מהצפה. docs/security-headers.md.
    "csp-report",
})

# דפוסים שמעידים שהפונקציה **כן** מאמתת. הרשימה נבנתה מקריאה בקוד
# בפועל, אחרי שהגרסה הראשונה דיווחה על 31 פונקציות שרובן מוגנות:
# ‏`authorizeInternalCaller` מ-_shared/cron-auth.ts, אסימון ניהול בגוף
# הבקשה, ודחייה מפורשת ב-401/403/429 — כל אחת מהן הייתה "לא מאומת"
# בבדיקה הראשונה.
EDGE_AUTH_PATTERNS = (
    r"authorizeInternalCaller", r"CRON_SECRET", r"WEBHOOK_SECRET",
    r"createHmac", r"\bhmac\b", r"x-hub-signature", r"timingSafeEqual",
    r"manage_token", r"webhook_token", r"view_token", r"verify_code",
    r"unsubscribe_token", r"p_token", r"requirePlatformAdmin",
    r"broker-license-gate",
    # דחייה מפורשת: הפונקציה בודקת משהו ומסרבת
    r"\b401\b", r"\b403\b", r"\b429\b",
)

# מנועים שצריכים להכניס שורות. ‏(טבלה, עמודת זמן, שם קריא, מי מזין).
# המנועים שהסוכן בודק: ‏(טבלה, עמודת זמן, שם קריא, ה-workflow, שעות שקט).
#
# **שעות השקט הן לכל מנוע בנפרד, ומכוילות מהנתונים שלו.** סף אחיד של 12
# שעות ירה על `news_items` ב-20.9.2026 בדרגה גבוהה, בזמן שה-workflow רץ
# והצליח פעמיים באותו חלון — פשוט לא היה מבזק חדש לשמור. הפערים בפועל
# ב-60 יום: חציון 0 שעות (הפריטים נכנסים באצוות), אחוזון 95 על 29.5,
# מקסימום 59, **ו-11 פערים חצו 12 שעות**. כלומר הסף ירה כל כמה ימים על
# מנוע בריא לחלוטין.
#
# ‏48 שעות ל-news_items: מעל אחוזון 95 בבירור, ומתחת למקסימום — כלומר
# שקט חריג באמת ידווח, אבל לא לילה שקט. ‏`rss_leads` נשאר על 12 (ראו
# למטה למה זה לא משנה היום).
#
# **מה שהבדיקה הזו אינה צריכה לתפוס:** ‏workflow כבוי או נכשל. שניהם
# מכוסים ב-`probes/pipeline.py` (`workflow_silent`, `workflow_failing`)
# מהמקור הנכון — ‏GitHub ולא המסד. מה שנשאר לכאן הוא המקרה היחיד ששם
# אינו נראה: ה-workflow ירוק והמנוע בכל זאת אינו כותב.
#
# **האיבר השישי: טבלת המקורות של המנוע, והיא מה שמבדיל "לא רץ" מ"אין מה
# לשמור".** ב-30.11.2026 הסף של 48 שעות ירה על סוף שבוע: 58.4 שעות בלי
# מבזק (שישי 13:52 עד שני 00:16 UTC), בזמן שה-workflow רץ שש פעמים בהצלחה
# וקרא את כל שבעת הפידים. שני המנועים כותבים בכל ריצה `last_fetched_at` ו-
# `last_status` לטבלת המקורות (`record_source_run`), ולכן המסד כן יודע
# שהמנוע רץ. מנוע שקרא פיד אחד לפחות בהצלחה לאחרונה מדווח רק מעבר ל-
# `engine_fed_silence_hours`; מנוע שלא קרא - כמו קודם, לפי שעות השקט שלו.
ENGINES = (
    ("rss_leads", "created_at", "מנוע הלידים מ-RSS", "rss_scraper.yml", 12,
     "rss_sources"),
    ("news_items", "created_at", "מנוע מבזקי הנדל\"ן", "news_ticker.yml", 48,
     "news_sources"),
)

# ‏workflows שהתזמון שלהם נותק בכוונה. ‏`workflow_silent` מחפש workflow
# מתוזמן שהפסיק לרוץ — וזה בדיוק מה שקורה כאן, ובכוונה. בלי הרשימה הזו
# הסוכן היה פותח ממצא בדרגה גבוהה שלושה ימים אחרי כל ניתוק, על משהו
# שמישהו עשה במתכוון ותיעד.
#
# **הדרגה של הרשימה הזו: להסיר ממנה, לא להוסיף לה.** שורה כאן היא חוב —
# מנוע שאינו עובד — ולכן היא נושאת את הסיבה ואת התנאי לחזרה. ‏workflow
# שנכשל בהרצה ידנית עדיין מדווח (`workflow_failing`), כי כישלון אינו
# שקט.
# תרחישי Make שמפרסמים לרשתות: ‏(ערוץ בתור, מזהה התרחיש, המתג שלו ב-
# ‏pricing_config, ברירת המחדל של המתג, שם קריא). המזהה גלוי בכתובת התרחיש
# ‏(‏/scenarios/<id>/edit) ואינו סוד; אותם מזהים יושבים כברירת מחדל גם ב-
# ‏property-marketing-publish.
#
# ‏אינסטגרם יצאה מכאן ב-14.10.2026: היא מתפרסמת ב-Graph API ישיר (‏#753),
# ותרחיש Make שלה (‏7641885) כובה בכוונה. השורה שלה הייתה מדווחת על התרחיש
# הכבוי כ-critical בכל סריקה. ערוץ שחוזר ל-Make (‏MAKE_INSTAGRAM_WEBHOOK_URL)
# חוזר גם לכאן.
MAKE_SCENARIOS = (
    ("facebook_page", "7218015", "facebook_autopost_enabled", 1, "פייסבוק"),
)

# פונקציות SECURITY DEFINER שפתוחות ל-anon **בכוונה**, ומי קורא/ת להן.
# בלי הרשימה הזו כל אחת מהן הייתה ממצא `anon_secdef_unguarded` בדרגה
# בינונית לנצח, והדרך היחידה לסגור אותו הייתה לשבור את דף הנכס.
#
# ההצהרה חלה על **קריאה בלבד**: פונקציה ברשימה שמתחילה לכתוב למסד מדווחת
# כרגיל, בדרגה גבוהה. ופונקציה שנסגרה ל-anon פשוט אינה נבדקת - השורה כאן
# הופכת ללא רלוונטית, לא לשגויה.
#
# ‏**הדרגה של הרשימה: להסיר ממנה כשקורא/ת נעלם/ת.** שורה בלי קורא/ת היא
# נקודת קצה פומבית שאיש אינו צריך. ‏28.9.2026: מתוך תשע שדווחו, שש נכנסו
# לכאן ושלוש נסגרו (`20270119090000_revoke_anon_private_flags.sql`).
PUBLIC_RPC = {
    "course_catalog": "דף המכירה של קורס ההכנה (course.html) - שמות פרקים ושיעורים "
                      "וספירות בלבד, בלי גוף ובלי שאלות; docs/exam-course.md",
    "course_has_access": "ה-policy של course_lessons - האם למשתמש/ת המחובר/ת גישה "
                         "פעילה לקורס; ל-anon תמיד false; docs/exam-course.md",
    "property_map_enabled": "דף הנכס (property.js) - האם להציג מפה מדויקת",
    "property_planning_public": "דף הנכס - נתוני תכנון של נכס פעיל",
    "agency_project_ids": "דף המשרד (assets/agency.js) - מזהי הפרויקטים החיים של חברות שמנהל/ת המשרד הוא/היא "
                          "גם המשתמש/ת שלהן; קריאה בלבד; 20271126090000, docs/new-projects.md",
    "property_recent_deals": "דף הנכס (property.js) - עד 5 עסקאות רשמיות מאותו סוג ברדיוס "
                             "2,000 מ', רחוב בלבד, לנכס פעיל למכירה; 20271106130000, docs/cma.md",
    "property_visualizations_enabled": "דף הנכס - האם להציג הדמיות AI",
    "visualization_job_status": "דף הנכס - מעקב אחרי הדמיה לפי מזהה משימה (uuid)",
    "platform_prior_rating": "ה-view agency_rating_scores - ממוצע ביקורות שפורסמו; "
                             "פונקציה ב-view נבדקת מול מי שקורא/ת אותו",
    "city_id_for_name": "מזהה עיר לפי שם - נתון פומבי; check_function_grants.py",
    "city_price_table": "הדף /prices - מחיר חציוני לפי עיר וחדרים, צבירה בלבד ותא "
                        "מתחת ל-5 עסקאות מושתק; docs/city-prices.md",
    "city_asking_price_table": "הדף /prices - מחיר חציוני מבוקש (מודעות יד2 ומדלן, דירות "
                               "למכירה) לפי עיר וחדרים, צבירה בלבד ותא מתחת ל-5 מודעות "
                               "מושתק; 20271127120000, docs/city-prices.md",
    "deal_settlement_page": "הדף /deals/{slug} - סיכום וחציון לפי חדרים, עסקאות בלי "
                            "מספר בית, גוש וחלקה; docs/settlement-deals.md",
    "deal_settlements_public": "האינדקס /deals וה-sitemap - יישובים פעילים ומספר "
                               "עסקאות; docs/settlement-deals.md",
    "neighborhood_page": "הדף /n/{city}/{slug} (neighborhood-page.ts, neighborhood.js) - "
                         "נכסים פעילים ועסקאות בצבירה בלבד, בלי רחוב, מספר בית, גוש "
                         "וחלקה; docs/neighborhood-pages.md",
    "neighborhood_pages_public": "ה-sitemap, דפי השווקים והמתווכים ודף הנכס - שם, עיר, "
                                 "נתיב ומספר נכסים לכל שכונה; docs/neighborhood-pages.md",
    "agency_is_live": "ה-policy \"public read agencies\" - דף המשרד לגולש/ת אנונימי/ת; "
                      "true/false בלבד (20270216090000_license_hold.sql)",
    "instagram_feed": "הדף /instagram - נכסים פעילים שעלו לאינסטגרם, אותם פרטים "
                      "שבמודעה הציבורית",
    "wa_share_link_get": "הקישור הקצר /wa/<code> (netlify/edge-functions/wa-share.ts) - "
                         "הודעה אחת לפי קוד אקראי של 62^10, בלי רשימה וחיפוש, וקישור "
                         "בן 90 יום אינו נפתח; docs/client-showcase.md",
    "city_ids_for_name": "מזהי עיר או קבוצת יישובים לפי שם - נתון פומבי, אחות של "
                         "city_id_for_name; property-search.ts "
                         "(20271101100000_city_groups_taanach.sql)",
    "city_groups_public": "החיפוש בדף הבית (home.js) וב-CRM - שמות קבוצות היישובים "
                          "והערים שבהן; docs/search-core.md",
}

# פונקציות SECURITY DEFINER שפתוחות ל-anon **וכותבות** בכוונה. הרף כאן גבוה
# מזה של `PUBLIC_RPC`: לכל אחת רשומות הטבלאות היחידות שמותר לה לכתוב אליהן,
# והבדיקה מחלצת מהגוף את יעדי ה-insert/update/delete. יעד שאינו ברשימה,
# או ‏grant/revoke/truncate/set_config בגוף, מחזירים את הממצא בדרגה גבוהה -
# כך שהרחבה של הפונקציה אינה עוברת בשקט בחסות ההצהרה.
#
# מה שמצדיק שורה כאן: הקורא/ת הוא קוד שרת שמחזיק רק את המפתח הציבורי, הקלט
# מאומת בגוף, ויש תקרה נגד הצפה. בלי שלושתם - ‏revoke ולא הצהרה.
PUBLIC_RPC_WRITES = {
    "record_link_click": (
        "הקישור /go/<code> (netlify/edge-functions/go-link.ts, מפתח ציבורי) - "
        "קוד ו-variant מאומתים ב-regex, תקרה של 60 לקוד ו-300 לכולם בדקה; "
        "docs/click-tracking.md",
        ("link_clicks",),
    ),
}

PAUSED_WORKFLOWS = {
    "rss_scraper.yml": "מושבת מ-25.8.2026; המקורות כבויים — rss-leads-setup.md",
    "deals_scraper.yml": "nadlan.gov.il חוסם; ממתין למקור מורשה — market-deals-official.md",
}

# פינים זמניים: מודעות שמוצגות על כתובת צמודה כי הרחוב שלהן אינו בשכבת
# הכתובות של העירייה. **החוב נרשם כאן כדי שיהיה מי שיזכיר לסגור אותו.**
#
# ## למה רשימה מוצהרת ולא גלאי אוטומטי
#
# הניסיון הראשון כאן היה **גלאי כללי**: מודעה פעילה שהפין שלה זהה בדיוק
# לפין של מודעה בכתובת אחרת. הוא נבדק מול המסד לפני שנכתב, והוא נפל —
# מתוך חמש קבוצות שהוא מצא, **שלוש היו חיוביות-שווא**, וביניהן
# ‏`המלאכה` עצמו: הוא המקור של הפין ולא הלווה, ונתפס רק מפני שמישהו
# השאיל ממנו.
#
# **הגלאי סימטרי ואי אפשר לתקן זאת מהנתונים:** "מי השאיל ממי" אינו רשום
# בשום מקום, ו-`geocode_attempts` אינו מבדיל (הוא מתאפס בכל תיקון ידני).
# ממצא שיורה על המקור התקין הוא בדיוק ה"מדד שמודד משהו אחר ממה שהכותרת
# טוענת" שהסעיף *מדידה* ב-CLAUDE.md מתאר — והמחיר שלו גרוע מכלום, כי
# ממצא שיורה לשווא מלמד להתעלם מהפאנל.
#
# לכן ההשאלה **מוצהרת בכתב באותו PR שיוצר אותה**, כמו `PAUSED_WORKFLOWS`
# למעלה: שורה כאן היא חוב, והיא נושאת את הסיבה ואת התנאי לסגירה.
#
# ## מתי זה נסגר
#
# הסימן הוא שורת `street_registry`: כשסנכרון ה-GIS ימצא את הרחוב היא
# תהפוך ל-`source = 'gis'` עם `active = true`. אז הבדיקה
# `listings_stand_in_pin` פותחת ממצא, וההחזרה היא מחיקת הפין
# (`lat = null`) — התור פותר מחדש מהכתובת האמיתית.
#
# ‏`lat`/`lng` הם הערך **המדויק** שהמיגרציה כתבה, והם מה שמזהה את
# המודעות שעדיין נושאות את ההשאלה. מודעה שקיבלה בינתיים פין אחר אינה
# נספרת, וזה רצוי.
STAND_IN_PINS = (
    # (עיר, רחוב, lat, lng, מאיפה הושאל, המיגרציה)
    ("עפולה", "היצירה", 32.6018463, 35.29445, "המלאכה 25",
     "20261225090000_hayetzira_stand_in_pin.sql"),
)
