"""מה שהגולש/ת מרגיש/ה: משקל הדף, זמן התגובה, והמטמון.

שני מקורות: הקבצים בריפו (משקל, מבנה) והאתר החי (זמנים, כותרות). אף
אחד מהם אינו מספיק לבד — קובץ של 600KB שמוגש דחוס הוא 90KB ברשת, וזמן
תגובה מצוין על דף שמוריד 40 תמונות אינו אומר דבר.

**אין כאן GA4.** שיעור היציאה מדף, זמן שהייה ומסלול הגלישה יושבים שם,
ואין לנו גישת API אליהם — ראו `docs/ops-agent.md` על מה שנמדד במקום.
"""

from __future__ import annotations

import gzip
import re
import time
from pathlib import Path
from typing import Iterator

from ..config import APP_PAGES, LIVE_PAGES
from ..models import Finding

_SCRIPT_SRC = re.compile(r"<script\b[^>]*\bsrc\s*=", re.I)
_IMG = re.compile(r"<img\b[^>]*>", re.I)
_LAZY = re.compile(r"loading\s*=\s*[\"']lazy[\"']", re.I)
_SRC = re.compile(r"(?<![-\w])src\s*=\s*[\"']([^\"']+)[\"']", re.I)


def run(ctx) -> Iterator[Finding]:
    yield from _page_weight(ctx)
    yield from _assets(ctx)
    yield from _lazy_images(ctx)
    yield from _cache_rules(ctx)
    yield from _live(ctx)


# ‏Netlify מגיש HTML דחוס — brotli למי שתומך, ‏gzip לשאר. ‏gzip הוא
# הקירוב השמרני מבין השניים (‏brotli קטן ממנו בעוד 15–20%), ולכן
# המדידה כאן מטה כלפי **יותר** דיווח ולא פחות. רמה 6 ולא 9: ההפרש
# ביניהן הוא כאחוז, וזו הרמה שמגישים בפועל.
_GZIP_LEVEL = 6


def _page_weight(ctx) -> Iterator[Finding]:
    """משקל הדף — **מה שעובר ברשת**, לא מה שיושב בדיסק.

    ההערה שבראש הקובץ הזה אומרת את זה בעצמה: "קובץ של 600KB שמוגש דחוס
    הוא 90KB ברשת". הבדיקה בכל זאת מדדה שנים את `stat().st_size`, כלומר
    את הקובץ הלא-דחוס, מול ספים שנוסחו בלשון של זמן הורדה ("שניות של
    מסך לבן"). התוצאה הייתה שלושה ממצאים פתוחים ב-19.9.2026:

    * ‏`property.html` ‏— 250.6KB מול סף של 250. על הרשת: **72KB**.
    * ‏`index.html` ‏— 596.5KB, דרגת "גבוה". על הרשת: **160KB**.
    * ‏`crm.html` ‏— 1,515KB. על הרשת: **401KB**.

    השלישי אמיתי, השני שנוי במחלוקת, והראשון הוא רעש טהור — ממצא
    שנפתח על 0.6KB מעל הסף, על מספר שאף גולש/ת אינו/ה פוגש/ת. ‏**דוח
    שרובו רעש הוא דוח שמפסיקים לפתוח.**

    המשקל הלא-דחוס לא נעלם מהדיווח, כי הוא כן מודד משהו אחר: את מה
    שהדפדפן חייב **לפענח ולהריץ**, ודחיסה אינה מקצרת את זה. הוא מופיע
    ב-`detail` וב-`evidence` לצד מספר הרשת.

    דף האזור האישי נמדד מול סף אחר — הוא אפליקציה שנטענת פעם אחת ביום
    עבודה, לא דף נחיתה שמגיעים אליו מגוגל.
    """
    t = ctx.settings.thresholds
    for path in sorted(ctx.root.glob("*.html")):
        ctx.count()
        try:
            raw = path.read_bytes()
        except OSError:
            continue
        raw_kb = len(raw) / 1024
        wire_kb = len(gzip.compress(raw, _GZIP_LEVEL)) / 1024
        is_app = path.name in APP_PAGES
        warn = t.app_page_wire_kb_warn if is_app else t.page_wire_kb_warn
        high = t.app_page_wire_kb_high if is_app else t.page_wire_kb_high
        if wire_kb < warn:
            continue
        yield Finding(
            area="frontend", code="page_transfer",
            severity="high" if wire_kb >= high else "medium",
            subject=path.name,
            title="דף כבד: %s — %.0f KB ברשת" % (path.name, wire_kb),
            detail="‏%.0f KB דחוסים עוברים ברשת (‏%.0f KB בקובץ עצמו), לפני "
                   "תמונות ולפני assets. הסף לדף %s הוא %d KB."
                   % (wire_kb, raw_kb, "אפליקציה" if is_app else "ציבורי", warn),
            suggestion="הדף אינו מצייר דבר עד שהקובץ ירד במלואו, ואת %.0f ה-KB "
                       "הלא-דחוסים הדפדפן גם חייב לפענח — דחיסה אינה מקצרת את "
                       "זה. רוב המשקל כאן הוא CSS ו-JS מוטבעים, והוצאה שלהם "
                       "ל-assets נותנת גם מטמון בין דפים. ‏**לא** להוציא את "
                       "קטעי ה-GTM וה-PWA: הם חייבים להיות בדף עצמו "
                       "(CLAUDE.md)." % raw_kb,
            metric=round(wire_kb, 1), metric_unit="KB ברשת",
            evidence={"raw_kb": round(raw_kb, 1),
                      "compression": "gzip-%d" % _GZIP_LEVEL,
                      "ratio": round(wire_kb / raw_kb, 3) if raw_kb else None},
        )


def _pages_loading(ctx) -> dict[str, int]:
    """כמה דפים בשורש מצהירים על כל קובץ ב-`assets/`.

    בלי זה הממצא על קובץ כבד מניח שהוא משותף ("נטען בכל דף שמצהיר עליו")
    — וזה פשוט לא נכון ל-`crm.js`, ל-`home.js` ול-`property.js`, שכל אחד
    מהם נטען בדף **אחד**. הנחה שגויה בהצעה לתיקון שולחת את מי שקורא
    אותה לחפש דפים שאינם קיימים.
    """
    counts: dict[str, int] = {}
    for page in ctx.root.glob("*.html"):
        text = _read(page)
        if text is None:
            continue
        for name in set(re.findall(r'assets/([\w.-]+\.(?:js|css))', text)):
            counts[name] = counts.get(name, 0) + 1
    return counts


# איפה האתר יכול להצהיר על תמונה: דפי השורש, הקוד ב-`assets/`, ופונקציות
# ה-edge שממלאות HTML או שולחות קישור.
_IMAGE_REF_GLOBS = (
    "*.html", "*.webmanifest", "assets/**/*.js", "assets/**/*.css",
    "netlify/**/*.ts", "netlify/**/*.mjs", "supabase/functions/**/*.ts",
)


def _image_refs(ctx) -> str:
    """כל הטקסט שבו האתר יכול להזכיר שם של תמונה, כמחרוזת אחת.

    ‏**תמונה שאף דף אינו מצהיר עליה אינה "כבדה" - איש אינו מוריד אותה.**
    ‏30.11.2026: ‏22 מתוך 23 ממצאי `heavy_image` היו קריאייטיבים של קמפיינים
    ב-`assets/ads/` (‏560 עד 680KB כל אחד), שמועלים למטא ואינם מוזכרים
    בשום דף, קובץ JS או פונקציה. ההצעה "להמיר ל-WebP" הייתה שוברת אותם
    (מטא מקבלת PNG ו-JPEG), והממצאים לא היו יכולים להיסגר.
    """
    texts = (_read(path) for pattern in _IMAGE_REF_GLOBS
             for path in ctx.root.glob(pattern))
    return "\n".join(t for t in texts if t)


def _assets(ctx) -> Iterator[Finding]:
    """קבצי assets ותמונות כבדות."""
    t = ctx.settings.thresholds
    assets = ctx.root / "assets"
    if not assets.is_dir():
        return
    loaded_by = _pages_loading(ctx)
    image_refs = _image_refs(ctx)
    for path in sorted(assets.rglob("*")):
        if not path.is_file():
            continue
        ctx.count()
        kb = path.stat().st_size / 1024
        suffix = path.suffix.lower()
        if suffix in (".png", ".jpg", ".jpeg", ".webp"):
            if kb < t.image_kb_warn:
                continue
            # הנתיב המלא ולא שם הקובץ לבדו: ‏`1.png` או `hero.png` היו
            # נמצאים במקרה בתוך 14MB של קוד. ותמונה בתת-תיקייה נשארת
            # גם כשרק התיקייה שלה מוזכרת - כתובת שנבנית בזמן ריצה
            # (‏`'assets/covers/' + slug + '.webp'`) אינה נושאת את שם הקובץ.
            rel = path.relative_to(ctx.root).as_posix()
            folder = rel.rsplit("/", 1)[0] + "/"
            if rel not in image_refs and (
                    folder == "assets/" or folder not in image_refs):
                continue
            yield Finding(
                area="frontend", code="heavy_image", severity="low",
                subject=str(path.relative_to(ctx.root)),
                title="תמונה כבדה: %s — %.0f KB" % (path.name, kb),
                detail="קובץ תמונה בתיקיית assets.",
                suggestion="המרה ל-WebP ודחיסה חוסכות בדרך כלל 60–80% בלי הבדל "
                           "נראה לעין.",
                metric=round(kb, 1), metric_unit="KB",
            )
        elif suffix in (".js", ".css"):
            wire_kb = len(gzip.compress(path.read_bytes(), _GZIP_LEVEL)) / 1024
            if wire_kb < t.asset_wire_kb_warn:
                continue
            pages = loaded_by.get(path.name, 0)
            yield Finding(
                area="frontend", code="asset_transfer", severity="low",
                subject=str(path.relative_to(ctx.root)),
                title="קובץ assets כבד: %s — %.0f KB ברשת" % (path.name, wire_kb),
                detail="‏%.0f KB דחוסים עוברים ברשת (‏%.0f KB בקובץ עצמו), %s."
                       % (wire_kb, kb,
                          "ונטען בדף אחד" if pages == 1 else
                          "ואינו נטען באף דף" if pages == 0 else
                          "ונטען ב-%d דפים" % pages),
                suggestion=("באנדל של דף אחד. הוא אינו נטען לחינם בשום מקום, "
                            "ולכן השאלה אינה 'מי צריך אותו' אלא האם אפשר לפצל "
                            "ממנו את מה שאינו נדרש בטעינה הראשונה."
                            if pages <= 1 else
                            "נטען ב-%d דפים. לבדוק אם כולם באמת צריכים את "
                            "כולו." % pages),
                metric=round(wire_kb, 1), metric_unit="KB ברשת",
                evidence={"raw_kb": round(kb, 1), "pages": pages,
                          "compression": "gzip-%d" % _GZIP_LEVEL},
            )


def _lazy_images(ctx) -> Iterator[Finding]:
    """תמונות בלי loading=lazy בדפי רשימה.

    דף רשימה מוריד עשרות תמונות; בלי lazy כולן יורדות מיד, כולל אלה
    שמתחת לקיפול שאיש לא יראה.
    """
    for path in sorted(ctx.root.glob("*.html")):
        text = _read(path)
        if text is None:
            continue
        ctx.count()
        # ‏**סופרים הורדות, לא תגיות.** ‏12 תגיות של אותו לוגו הן הורדה אחת,
        # ותגית בלי `src` (תמונה שה-JS ממלא אחר כך) אינה מורידה כלום. ב-
        # ‏`crm.html` זה היה "17 מתוך 22 בלי lazy": ‏12 עותקים של לוגו SVG,
        # שלוש תגיות ריקות ואווטאר של 40 פיקסלים - שתי הורדות בפועל.
        imgs, eager = set(), set()
        for tag in _IMG.findall(text):
            src = _SRC.search(tag)
            if not src:
                continue
            imgs.add(src.group(1))
            if not _LAZY.search(tag):
                eager.add(src.group(1))
        if len(imgs) < 12 or len(eager) < 8:
            continue
        yield Finding(
            area="frontend", code="eager_images", severity="low",
            subject=path.name,
            title="תמונות בלי טעינה עצלה: %s" % path.name,
            detail="%d מתוך %d תמונות שונות ללא loading=\"lazy\"."
                   % (len(eager), len(imgs)),
            suggestion="התמונה הראשונה שנראית במסך צריכה להישאר eager (היא ה-LCP), "
                       "כל השאר lazy.",
            metric=float(len(eager)), metric_unit="תמונות",
        )


def _cache_rules(ctx) -> Iterator[Finding]:
    """האם ל-assets יש כלל מטמון ארוך ב-_headers."""
    text = _read(ctx.root / "_headers")
    if text is None:
        return
    ctx.count()
    if "/assets/" in text and "max-age" in text:
        return
    yield Finding(
        area="frontend", code="assets_no_cache", severity="medium",
        subject="_headers",
        title="אין כלל מטמון ל-assets",
        detail="לא נמצא בלוק /assets/* עם Cache-Control ב-_headers.",
        suggestion="בלי max-age ארוך, כל דף מוריד מחדש את ה-CSS וה-JS המשותפים. "
                   "זו ההוצאה הגדולה ביותר על ביקור שני, והזולה ביותר לתיקון.",
    )


# ---------------------------------------------------------------- חי

def _live_pages(ctx) -> list[tuple[str, str]]:
    """‏LIVE_PAGES, כשדף הנכס מקבל מזהה של נכס פעיל.

    ‏‎/property‎ בלי ‎?id=‎ מחזיר 404 בכוונה מאז #933 (‏og-tags.ts: דף פירוט בלי
    המפתח שלו הוא "missing" ודאי). המדידה שלו הייתה "חמור" בכל סריקה על דף
    שעובד - והחמיצה את מה שכן חשוב: דף נכס אמיתי, שעובר במסד וב-edge.
    בלי חיבור למסד, או בלי נכס פעיל, הדף לא נמדד - עדיף מממצא שקרי.
    """
    db = getattr(ctx, "db", None)
    prop_id = None
    if db is not None:
        try:
            row = db.one(
                "select id from public.properties where status = 'active' "
                "order by updated_at desc nulls last limit 1"
            )
            prop_id = row and row.get("id")
        except Exception:  # noqa: BLE001
            prop_id = None
    out = []
    for path, label in LIVE_PAGES:
        if path == "/property":
            if not prop_id:
                continue
            path = "/property?id=%s" % prop_id
        out.append((path, label))
    return out


def _live(ctx) -> Iterator[Finding]:
    """מדידת זמן אמת מול האתר.

    נמדד רק מה שבאמת משתנה בין סריקות: זמן עד הבייט הראשון, זמן ההורדה
    המלא, והאם התשובה דחוסה. שש בקשות בסריקה, לא שלושים — הסוכן לא
    אמור להיות חלק מהעומס שהוא מודד.
    """
    try:
        import requests
    except ImportError:
        return

    base = ctx.settings.site_base_url
    t = ctx.settings.thresholds
    session = requests.Session()
    session.headers["User-Agent"] = "ShukNadlanOpsAgent/1.0 (+ops_agent)"

    # ‏**בקשת חימום, מחוץ למדידה.** ה-session ממחזר חיבור, ולכן הדף
    # הראשון ברשימה שילם לבדו על DNS, ‏TCP ו-TLS מה-runner בארה"ב, וכל
    # השאר נמדדו על חיבור חם. כך דף הבית - הראשון - היה "תגובה איטית"
    # ‏(1,745-1,968ms) בכל סריקה, ואף דף אחר לא, גם לא דף הנכס שעובר
    # ב-edge function משלו. זו הייתה עלות החיבור, לא זמן התגובה של הדף.
    # ‏robots.txt: קטן, סטטי, ואינו עובר באף edge function.
    try:
        session.get(base + "/robots.txt", timeout=ctx.settings.http_timeout_s)
    except Exception:  # noqa: BLE001
        pass  # ‏כשל כאן יתגלה בבקשה הראשונה, שם הוא נספר כראוי

    for path, label in _live_pages(ctx):
        url = base + path
        ctx.count()

        # ניסיון שני לפני שמכריזים על אתר מת. ‏**זה לא פינוק:** ממצא
        # בדרגת "חמור" פותח Issue, ותקלת רשת חולפת אצל ה-runner נראית
        # בדיוק כמו אתר שנפל. התראת שווא אחת מלמדת להתעלם מהבאות.
        #
        # ‏**ואותו כלל חל על 5xx, לא רק על חריגה** (25.11.2026). הניסיון השני
        # יצא רק כשהבקשה זרקה, ולכן 502 בודד מ-Netlify נכתב מיד כ"דף שבור
        # בפרודקשן" - ונשאר פתוח עד הסריקה הבאה, שבפועל יוצאת פעמיים ביום.
        # שלושת אירועי ה-5xx עד היום נראו כל אחד בסריקה אחת בלבד. ‏4xx אינו
        # מנוסה שוב: הוא תשובה של הדף, לא של רגע.
        resp = None
        last_err: Exception | None = None
        tries: list[dict] = []   # מה קרה בכל ניסיון - נכנס ל-evidence
        for attempt in (1, 2):
            try:
                started = time.perf_counter()
                resp = session.get(url, timeout=ctx.settings.http_timeout_s,
                                   stream=True)
                ttfb_ms = (time.perf_counter() - started) * 1000
                body = resp.content
                total_ms = (time.perf_counter() - started) * 1000
                tries.append({"status": resp.status_code, "ms": round(ttfb_ms)})
                if resp.status_code < 500:
                    break
            except Exception as err:  # noqa: BLE001
                last_err = err
                resp = None
                tries.append({"error": type(err).__name__})
            if attempt == 1:
                time.sleep(3)

        if resp is None:
            yield Finding(
                area="health", code="page_unreachable", severity="critical",
                subject=path.split("?", 1)[0],
                title="הדף אינו נטען: %s" % label,
                detail="שתי בקשות ל-%s נכשלו: %s" % (url, last_err),
                suggestion="שני ניסיונות שנכשלו אינם תקלת רשת חולפת. לבדוק את "
                           "‏Netlify ואת ה-DNS.",
                evidence={"attempts": tries},
            )
            continue

        if resp.status_code >= 400:
            # "גם בבקשה שנייה" רק כשגם הראשונה ענתה 5xx; אם היא זרקה חריגה,
            # הניסוח הכללי, והפירוט ב-evidence.
            twice = len(tries) == 2 and tries[0].get("status", 0) >= 500
            yield Finding(
                area="health", code="page_error", severity="critical",
                subject=path.split("?", 1)[0],
                title="הדף מחזיר %d: %s" % (resp.status_code, label),
                detail=("‏%s החזיר %d גם בבקשה שנייה, שלוש שניות אחרי הראשונה."
                        if twice else "‏%s החזיר %d.") % (url, resp.status_code),
                suggestion="דף שבור בפרודקשן. לבדוק את הפריסה האחרונה ב-Netlify.",
                metric=float(resp.status_code), metric_unit="סטטוס",
                # בלי זה אי אפשר לדעת בדיעבד מה נפל: ‏502 של edge function
                # שקרסה ו-502 של Netlify עצמה נראים אותו דבר בכותרת.
                evidence={"url": url, "attempts": tries,
                          "request_id": resp.headers.get("x-nf-request-id"),
                          "body": body[:200].decode("utf-8", "replace")},
            )
            continue

        # ‏5xx אחד ואחריו תשובה תקינה: לא "דף שבור", אבל גם לא כלום. ממצא
        # נמוך, כדי שדף שנופל פעם בכל סריקה ייראה כדפוס ולא ייעלם.
        failed_first = [x for x in tries[:-1] if x.get("status", 0) >= 500]
        if failed_first:
            yield Finding(
                area="health", code="page_error_once", severity="low",
                subject=path.split("?", 1)[0],
                title="%s החזיר %d פעם אחת, ונטען בבקשה השנייה"
                      % (label, failed_first[0]["status"]),
                detail="‏%s החזיר %d, ושלוש שניות אחר כך %d. גולש/ת שהגיע/ה באותו "
                       "רגע ראה/תה דף שגיאה." % (url, failed_first[0]["status"],
                                                 resp.status_code),
                suggestion="אירוע בודד הוא רגע אצל Netlify. אם הממצא חוזר על אותו "
                           "דף בסריקות רצופות - לבדוק את ה-edge function שמגישה "
                           "אותו ואת יומן הפונקציות ב-Netlify.",
                metric=float(failed_first[0]["status"]), metric_unit="סטטוס",
                evidence={"url": url, "attempts": tries},
            )

        kb = len(body) / 1024
        encoding = (resp.headers.get("content-encoding") or "").lower()

        # ‏**דגימה אחת איטית אינה דף איטי.** הבקשה הראשונה לכל כתובת מה-runner
        # בארה"ב פוגשת צומת edge קר: ‏23.11.2026, שבע בקשות רצופות ל-/agencies
        # נתנו 1,438ms ואז 492-841ms, ולדף הנכס 899ms ואז 330-555ms. כך ארבעה
        # מששת ממצאי slow_ttfb נסגרו לבד בסריקה שאחריהם, בכל פעם על דף אחר.
        # לכן דף שחצה את הסף נמדד שוב, והמספר הוא החציון - דף שבאמת איטי
        # נשאר איטי גם בבקשה השנייה והשלישית. הבקשות הנוספות יוצאות רק
        # כשהראשונה חצתה את הסף, כך שסריקה רגילה נשארת בשש בקשות.
        samples = [ttfb_ms]
        if ttfb_ms >= t.ttfb_warn_ms:
            for _ in range(t.ttfb_resamples):
                try:
                    again = time.perf_counter()
                    r2 = session.get(url, timeout=ctx.settings.http_timeout_s,
                                     stream=True)
                    samples.append((time.perf_counter() - again) * 1000)
                    r2.content  # ‏מרוקן את הגוף, כדי שהחיבור יחזור למאגר
                except Exception:  # noqa: BLE001
                    break  # ‏דגימה שנכשלה אינה מדידה; נשארים עם מה שיש
            ttfb_ms = sorted(samples)[len(samples) // 2]

        if ttfb_ms >= t.ttfb_warn_ms:
            yield Finding(
                area="frontend", code="slow_ttfb",
                severity="high" if ttfb_ms >= t.ttfb_high_ms else "medium",
                subject=path.split("?", 1)[0],
                title="תגובה איטית: %s — %.0fms" % (label, ttfb_ms),
                detail="זמן עד הבייט הראשון %.0fms (חציון של %d בקשות), הורדה "
                       "מלאה של הראשונה %.0fms, %.0f KB בקובץ (לפני דחיסה)."
                       % (ttfb_ms, len(samples), total_ms, kb),
                suggestion="‏TTFB גבוה על דף סטטי פירושו שה-CDN לא הגיש מהמטמון. "
                           "לבדוק את כללי המטמון ואת אזור ההגשה.",
                metric=round(ttfb_ms), metric_unit="ms",
                evidence={"url": url, "total_ms": round(total_ms),
                          "kb": round(kb, 1), "encoding": encoding,
                          "samples_ms": [round(x) for x in samples]},
            )
        elif total_ms >= t.page_ms_warn:
            yield Finding(
                area="frontend", code="slow_page",
                severity="high" if total_ms >= t.page_ms_high else "medium",
                subject=path.split("?", 1)[0],
                title="טעינה איטית: %s — %.1f שניות" % (label, total_ms / 1000),
                detail="‏%.0f KB ברשת, זמן עד הבייט הראשון %.0fms." % (kb, ttfb_ms),
                suggestion="הזמן הולך להורדה ולא להמתנה — כלומר לגודל הדף.",
                metric=round(total_ms), metric_unit="ms",
                evidence={"url": url, "kb": round(kb, 1)},
            )

        if encoding not in ("br", "gzip", "deflate", "zstd") and kb > 30:
            yield Finding(
                area="frontend", code="no_compression", severity="medium",
                subject=path.split("?", 1)[0],
                title="תשובה לא דחוסה: %s" % label,
                detail="‏Content-Encoding ריק, %.0f KB עוברים ברשת." % kb,
                suggestion="דחיסה חוסכת 70–85% על HTML. אם Netlify אמור לדחוס "
                           "והוא לא — לבדוק כותרת Content-Type חריגה.",
                metric=round(kb, 1), metric_unit="KB",
            )


def _read(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
