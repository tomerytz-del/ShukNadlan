#!/usr/bin/env python3
"""
‏בדיקה של מכולת ה-GTM מול הקוד ומול מדיניות הפרטיות.

## הפער שהבדיקה הזו סוגרת

עד היום **התגיות עצמן היו מחוץ להישג יד של הריפו.** ‏GA4, הפיקסל של Meta
והגדרת ה-UPD מוגדרים במסך של GTM, ומי שמשנה אותם שם אינו עובר ב-PR ואינו
עובר ב-CI. הריפו ידע לוודא שה**מכולה** נטענת בכל דף (‏`check_gtm.py`), אבל
לא מה יש בתוכה.

שלוש תוצאות היו לזה, וכולן אמיתיות:

  ‏1. ‏`privacy.html` **מצהיר** שהפיקסל של Meta פועל באתר, ובריפו אין לו
     שורה אחת. כלומר הצהרה משפטית לגולשים שאי אפשר לאמת מהקוד.
  ‏2. ‏איסוף UPD נדלק בנכס GA4 בלי שורת קוד אחת, והתגלה רק מהתראה.
  ‏3. ‏`docs/analytics-events.md` אומר במפורש ש"דחיפה ל-dataLayer לבדה
     אינה מגיעה ל-GA4 — לכל אירוע צריך טריגר Custom Event מקביל ב-GTM".
     **לא הייתה שום דרך לבדוק את זה.** אירוע שנוסף ל-`events.js` בלי
     טריגר ב-GTM נדחף לשום מקום, והדף עובד בדיוק כרגיל.

הבדיקה כאן קוראת ייצוא של המכולה שמחויב לריפו, ומצליבה אותו מול הקוד.

## מה נבדק

  ‏1. **המכולה היא שלנו** — ‏`publicId` בייצוא זהה ל-GTM-NZHD7ZHT שמוטבע
     בכל 32 הדפים. ייצוא ממכולה אחרת אינו מוכיח דבר.
  ‏2. **לכל אירוע שהאתר דוחף יש מסלול ל-GA4** — טריגר ‎CUSTOM_EVENT‎ בשם
     המדויק, **וגם** תגית שנורית ממנו. זו הבדיקה שלא הייתה קיימת.
  ‏3. **אין טריגר מיותר** — טריגר לאירוע שהאתר אינו דוחף יותר הוא שארית
     משינוי שם, והוא מסתיר את זה שהאירוע החדש אינו נמדד.
  ‏4. **כל אירוע מתועד** ב-‎docs/analytics-events.md‎.
  ‏5. **מזהה מדידה אחד** — ‎G-40ZLLXSRFY‎ בכל התגיות. מזהה שני מפצל את
     הנתונים לשני נכסים בשקט, וחצי מהתנועה נעלמת מהדוח.
  ‏6. **אין UPD ואין PII במכולה** — לא ‎userProvidedData‎, לא ‎sha256_‎, ולא
     פרמטר אירוע שהוא אימייל, טלפון, שם או כתובת. זו האכיפה של ההחלטה
     ב-‎docs/analytics-user-data.md‎: מי שידליק את זה מחדש **בתוך GTM**,
     ייתפס כאן.
  ‏7. **מה שמדיניות הפרטיות מבטיחה נמצא, ומה שנמצא מובטח** — בשני
     הכיוונים. תגית שמזוהה כפרסומית ואינה מוזכרת ב-‎privacy.html‎ היא
     איסוף לא מוצהר; הצהרה ב-‎privacy.html‎ שאין לה תגית בייצוא היא
     הצהרה שגויה. הראשון גרוע יותר, והשני כבר קרה.
  ‏8. **כל תגית Custom HTML מוכרת בשמה.** ‏Custom HTML הוא JS חופשי בכל
     דף באתר, כלומר הדרך הקלה להכניס איסוף חדש בלי שאף אחד יראה. תגית
     כזו שאינה ברשימה למטה מפילה את הבדיקה, כדי שמישהו ייעצר ויסתכל.

## מה הבדיקה **אינה** יכולה לעשות, וזה חייב להיות ברור

**היא בודקת את הייצוא, לא את המכולה החיה.** אין לה גישה ל-GTM, ולכן אם
מישהו שינה משהו ב-GTM ולא ייצא מחדש — הבדיקה תעבור על תמונת מצב ישנה
ותוכיח בדיוק כלום.

זה לא פתור כאן, וזה גם לא ניתן לפתירה בלי מפתח ל-GTM API. מה שכן נעשה:
הבדיקה **מדפיסה בכל הרצה את תאריך הייצוא**, כדי שמי שקורא את הפלט יראה
בעיניים שהתמונה מלפני חצי שנה. והכלל שמצמצם את החלון כתוב ב-‎gtm/README.md‎:
**פרסום גרסה ב-GTM וייצוא מחדש הם אותה פעולה.**

## הרצה

    python scripts/check_gtm_container.py [נתיב לייצוא]

יציאה 0 = הכול מצטלב. יציאה 1 = יש ממצא, והפלט מראה מה לתקן ואיפה.

התיעוד: ‎gtm/README.md‎, ‎docs/analytics-gtm.md‎, ‎docs/analytics-user-data.md‎.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

# ‏רשימת ה-PII מגיעה מ-check_events.py ולא משוכפלת: שני הכיוונים —
# ‏מה שהקוד דוחף ומה ש-GTM שולח — חייבים לפסול בדיוק אותם שמות.
from check_events import is_pii, track_calls  # noqa: E402

EXPORT = ROOT / "gtm" / "container.json"

CONTAINER_ID = "GTM-NZHD7ZHT"
MEASUREMENT_ID = "G-40ZLLXSRFY"

# ‏סוגי תגיות שאין בהם JS חופשי, ולכן הם מתועדים בסוג שלהם ולא בשמם.
BENIGN_TYPES = {
    "gaawe": "אירוע GA4",
    "gaawc": "הגדרת GA4 (ישן)",
    "googtag": "תגית Google / הגדרת GA4",
    # ‏Conversion Linker של Google Ads: שומר את מזהה הלחיצה (gclid) בעוגייה של האתר.
    # אין בו JS חופשי, אבל הוא איסוף פרסומי, ולכן הוא גם יכולת ב-CAPABILITIES ומחייב
    # הצהרה ב-privacy.html (9.11.2026, גרסה 17).
    "gclidw": "Conversion Linker של Google Ads",
    # ‏תגית המרה של Google Ads (docs/gtm-ads-meta-import.json, 3.12.2026). אין בה JS חופשי;
    # היא שולחת מזהה המרה, תווית ו-orderId (ה-event_id האקראי). מכוסה ב-CAPABILITIES
    # תחת Google Ads. ‏Enhanced Conversions בתגית כזו נפסל בכלל 6א.
    "awct": "תגית המרה של Google Ads",
}

# ‏תגיות Custom HTML שמישהו הסתכל עליהן. השם חייב להיות מדויק כפי שהוא
# בייצוא. תגית חדשה כאן היא **החלטה**, לא עדכון רשימה: היא מריצה JS
# חופשי בכל דף, ו-privacy.html צריך לדעת עליה.
REVIEWED_HTML_TAGS: dict[str, str] = {
    # ‏הפיקסל של Meta, מזהה 2269705306930561, נורה מהטריגר המובנה All Pages.
    # ‏מוצהר ב-privacy.html בסעיף נפרד ("פרסום ומיקוד מחדש") ולא בסעיף
    # העוגיות, כי מיקוד מחדש אינו מדידה — ראו docs/analytics-gtm.md.
    "meta pixel pageview": "פרסום ושיווק מחדש - privacy.html, 'פרסום ומיקוד מחדש'",
    # ‏Purchase ו-InitiateCheckout של קורס ההכנה (docs/gtm-course-purchase-import.json): אותו פיקסל, בלי פרטים אישיים.
    "meta pixel purchase": "פרסום ושיווק מחדש - privacy.html, 'פרסום ומיקוד מחדש'",
    "meta pixel initiatecheckout": "פרסום ושיווק מחדש - privacy.html, 'פרסום ומיקוד מחדש'",
    # ‏Lead על generate_lead (חסום ב-is_duplicate) ו-CompleteRegistration על sign_up
    # (docs/gtm-ads-meta-import.json): אותו פיקסל, content_name ו-eventID אקראי בלבד,
    # בלי value ובלי פרטים אישיים.
    "meta pixel lead": "פרסום ושיווק מחדש - privacy.html, 'פרסום ומיקוד מחדש'",
    "meta pixel completeregistration": "פרסום ושיווק מחדש - privacy.html, 'פרסום ומיקוד מחדש'",
}

# ‏חתימות שמזהות מה תגית **עושה**, ולא איך היא נקראת. שם מתחלף, קריאה
# ל-fbq לא. כל אחת ממופה לביטוי שחייב להופיע ב-privacy.html.
CAPABILITIES = [
    {
        "key": "meta_pixel",
        "name": "הפיקסל של Meta",
        "signatures": ("connect.facebook.net", "fbq(", "fbevents.js"),
        "privacy_phrase": "הפיקסל של Meta",
        "why": "פרסום ושיווק מחדש — סוג איסוף אחר ממדידה סטטיסטית",
    },
    {
        "key": "google_ads",
        "name": "Google Ads",
        # ‏הסוג בייצוא, במירכאות: "gclidw" (Conversion Linker) ו-"awct" (תגית המרה).
        "signatures": ('"gclidw"', '"awct"'),
        "privacy_phrase": "Google Ads",
        "why": "ייחוס המרות של מודעות גוגל - עוגייה פרסומית, לא מדידה סטטיסטית",
    },
    {
        "key": "ga4",
        "name": "Google Analytics",
        "signatures": ("gaawe", "gaawc", "googtag"),
        "privacy_phrase": "Google Analytics",
        "why": "מדידה סטטיסטית",
    },
]

# ‏חתימות של איסוף פרטים שהמשתמשים מספקים. כל אחת מהן במכולה אומרת
# ש-UPD חזר לפעול — ראו ההחלטה ב-docs/analytics-user-data.md.
UPD_SIGNATURES = (
    "userProvidedData",
    "user_data",
    "sha256_email_address",
    "sha256_phone_number",
    "enhanced_conversions",
    "enableUserProvidedData",
)

CE_EVENT_KEY = "arg1"


# ---------- קריאת הייצוא ----------


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def param(item: dict, key: str) -> str | None:
    for p in item.get("parameter") or []:
        if p.get("key") == key:
            return p.get("value")
    return None


def ce_event_name(trigger: dict) -> str | None:
    """‏שם האירוע שטריגר CUSTOM_EVENT מאזין לו. טריגר שאינו השוואה מדויקת
    (למשל הטריגר החוסם `BLOCK — is_duplicate`, שמאזין ל-`.*`) אינו אירוע."""
    for f in trigger.get("customEventFilter") or []:
        if f.get("type") not in (None, "EQUALS"):
            continue
        for p in f.get("parameter") or []:
            if p.get("key") == CE_EVENT_KEY:
                return str(p.get("value") or "").strip()
    return None


# ‏המפתחות שמחזיקים **שם** של פרמטר אירוע, ולא את ערכו. שלוש צורות
# שמסבירות למה זו רשימה ולא מפתח אחד:
#
#   ‏`eventParameters` + `name`  — הצורה שקובץ הייבוא שלנו כותב
#   ‏`eventSettingsTable` + `parameter` — הצורה ש-GTM **שומר** בה
#   משתנה `Google Tag Event Settings` — אותה טבלה, באובייקט נפרד
#
# ‏השנייה היא הסיבה שהכלל הזה נכתב מחדש: הוא קרא רק `eventParameters`,
# ולכן על המכולה האמיתית הוא החזיר **רשימה ריקה מכל 15 התגיות** ועבר
# ירוק בלי לבדוק דבר. ‏GTM מנרמל את הייבוא לצורה שלו בשמירה, ולכן
# הבדיקה הצליבה את מה שכתבנו ולא את מה שנשמר.
PARAM_NAME_KEYS = ("name", "parameter")


def event_param_names(item: dict) -> list[str]:
    """‏שמות פרמטרי האירוע של תגית או משתנה, בכל שלוש הצורות.

    ‏סורק רקורסיבית ולא לפי מפתח ידוע, כי הצורה הרביעית תגיע — וכשהיא
    תגיע, כלל שנשען על שם מפתח יחזור לעבור ירוק בשקט.
    """
    names: list[str] = []

    def walk(node) -> None:
        if isinstance(node, dict):
            if node.get("type") == "MAP":
                for m in node.get("map") or []:
                    if m.get("key") in PARAM_NAME_KEYS and m.get("type") == "TEMPLATE":
                        names.append(str(m.get("value") or ""))
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(item.get("parameter") or [])
    return names


# ---------- מה הקוד דוחף ----------

# ‏assets/pwa-install.js עוטף את shukTrack ב-track(), ולכן שמות האירועים
# שלו אינם נראים בחיפוש אחר shukTrack. הוא הקובץ היחיד כזה, והעוטף
# מתועד שם בשמו.
# ‏assets/learn.js (דף הלמידה, פרטי ובלי events.js) דוחף begin_checkout ו-purchase ישירות
# ל-dataLayer דרך pushEcom, בפורמט המסחר האלקטרוני של GA4 (15.11.2026).
# ‏onboarding_step (משפך ההצטרפות, docs/onboarding-redesign.md): אירוע אחד עם `step`, שנדחף
# ישירות ל-dataLayer מתוך onbStep() בשני הקבצים - דף ההרשמה ו-CRM אינם טוענים את events.js.
WRAPPED = {
    "assets/pwa-install.js": r"\btrack\(\s*'([a-z_]+)'",
    "assets/learn.js": r"\bpushEcom\(\s*'([a-z_]+)'",
    "agency-signup.html": r"event:\s*'(onboarding_step)'",
    "assets/crm.js": r"event:\s*'(onboarding_step)'",
}

# אירועים שהקוד דוחף והתגית שלהם עדיין לא בייצוא שבריפו.
# sign_up: הטריגר, תגית ה-GA4, ‏CompleteRegistration של Meta ותגית ההמרה של Ads יושבים
# ב-docs/gtm-ads-meta-import.json וממתינים לייבוא ולפרסום (גם המשתנה DLV - event_id,
# שהוא פרמטר ולא אירוע ולכן אינו ברשימה הזו).
# engaged_10s: הטריגר והתגית ב-docs/gtm-production-host-import.json, עם החסימה
# למארח האתר החי. אותו כלל: אחרי פרסום וייצוא מחדש מוחקים את השם מכאן.
# ברגע שהטריגר נכנס לייצוא, מוחקים את השם מכאן כדי שהבדיקה תחזור לשמור עליו.
# onboarding_step: הטריגר והתגית ב-docs/gtm-onboarding-funnel-import.json (21.12.2026).
PENDING_GTM_EVENTS = {"sign_up", "engaged_10s", "onboarding_step"}

# ההפך: אירועים שהקוד הפסיק לדחוף, והטריגר והתגית שלהם עדיין בייצוא עד שימחקו
# ב-GTM (פרסום וייצוא מחדש - container.json לא נערך ביד). אחרי הייצוא מוחקים
# את השם מכאן. profile_nudge_*: גיליון ההשלמה במובייל הוסר (21.12.2026,
# docs/onboarding-redesign.md - שכבת הכוונה אחת).
RETIRED_GTM_EVENTS = {"profile_nudge_shown", "profile_nudge_completed_click",
                      "profile_nudge_later", "profile_nudge_dismissed"}

# ‏סימון מקום בקובץ ייבוא, למשל <<GOOGLE_ADS_CONVERSION_ID>>. תגית מושהית רשאית לשאת
# אותו; תגית פעילה שנושאת אותו שולחת המרה למזהה שאינו קיים, בלי שגיאה בשום מקום.
PLACEHOLDER = "<<"


def placeholder_problems(tags: list[dict]) -> list[str]:
    out = []
    for tag in tags:
        if tag.get("paused") in (True, "true"):
            continue
        if PLACEHOLDER in json.dumps(tag, ensure_ascii=False):
            out.append(
                "בתגית הפעילה \"%s\" נשאר סימון מקום (`<<...>>`) שלא מולא.\n"
                "        ממלאים את הערך האמיתי ב-GTM, או משאירים את התגית מושהית."
                % tag.get("name", "?")
            )
    return out


def enhanced_conversion_problems(tags: list[dict]) -> list[str]:
    """‏6א. ‏Enhanced Conversions בתגית המרה של Ads הוא UPD בשם אחר."""
    out = []
    for tag in tags:
        if tag.get("type") == "awct" and str(param(tag, "enableEnhancedConversion")).lower() == "true":
            out.append(
                "בתגית \"%s\" דולק Enhanced Conversions - שליחת פרטים מגובבים לגוגל.\n"
                "        ההחלטה שזה כבוי: docs/analytics-user-data.md." % tag.get("name", "?")
            )
    return out


def site_events() -> dict[str, set[str]]:
    """‏שם אירוע → הקבצים שדוחפים אותו."""
    events: dict[str, set[str]] = {}

    def add(name: str, where: str) -> None:
        events.setdefault(name, set()).add(where)

    for pattern in ("*.html", "assets/*.js"):
        for path in sorted(ROOT.glob(pattern)):
            text = path.read_text(encoding="utf-8")
            for args in track_calls(text):
                # ספרות מותרות בשם (engaged_10s). בלי זה האירוע נדחף והבדיקה לא רואה אותו.
                m = re.match(r"\s*'([a-z0-9_]+)'", args)
                if m:
                    add(m.group(1), path.name)

    for rel, regex in WRAPPED.items():
        text = (ROOT / rel).read_text(encoding="utf-8")
        for name in re.findall(regex, text):
            add(name, Path(rel).name)

    return events


def documented_events() -> set[str]:
    text = (ROOT / "docs/analytics-events.md").read_text(encoding="utf-8")
    table = re.findall(r"^\|\s*`([a-z0-9_]+)`\s*\|", text, re.MULTILINE)
    return set(table)


# ---------- הבדיקה ----------


def check(path: Path) -> tuple[list[str], list[str]]:
    """‏מחזירה (ממצאים, שורות מידע)."""
    problems: list[str] = []
    info: list[str] = []

    data = load(path)
    version = data.get("containerVersion") or {}
    container = version.get("container") or {}
    tags = version.get("tag") or []
    triggers = version.get("trigger") or []
    raw = json.dumps(data, ensure_ascii=False)

    # ‏0. הייצוא אמיתי ולא נערך ביד. ‏fingerprint של כל פריט הוא חותמת הזמן (ms) של
    # העריכה האחרונה שלו ב-GTM, ולכן פריט אמיתי לעולם אינו חדש מהייצוא עצמו. עד
    # 9.11.2026 נכתבו כאן ביד 118 טריגרים ותגיות עם fingerprint "עתידי", ו-118
    # האירועים שלהם לא הגיעו ל-GA4 חודשים, בעוד הבדיקה ירוקה (gtm/README.md,
    # "המחזור החמישי"). יום שלם של מרווח לשעון ולאזור הזמן.
    export_ms = None
    try:
        from datetime import datetime, timezone
        export_ms = int(datetime.strptime(str(data.get("exportTime", "")), "%Y-%m-%d %H:%M:%S")
                        .replace(tzinfo=timezone.utc).timestamp() * 1000)
    except ValueError:
        problems.append("‏exportTime חסר או בפורמט לא צפוי (%r) - ייצוא אמיתי מ-GTM תמיד נושא אותו,\n"
                        "        ובלעדיו אי אפשר לבדוק שהעותק לא נערך ביד." % data.get("exportTime"))
    if export_ms is not None:
        hand = []
        for kind in ("tag", "trigger", "variable"):
            for item in version.get(kind) or []:
                fp = str(item.get("fingerprint") or "")
                if fp.isdigit() and int(fp) > export_ms + 86_400_000:
                    hand.append("%s \"%s\"" % (kind, item.get("name")))
        if hand:
            problems.append(
                "%d פריטים חדשים מהייצוא עצמו (fingerprint אחרי exportTime) - הם נכתבו ביד\n"
                "        ב-container.json ולא נוצרו ב-GTM: %s%s\n"
                "        הבדיקה הייתה ירוקה עליהם בעוד שהאירועים אינם מגיעים ל-GA4. מייבאים\n"
                "        ל-GTM (קובץ ייבוא ב-docs/), מפרסמים ומייצאים מחדש - לא עורכים את הייצוא."
                % (len(hand), ", ".join(hand[:5]), " ..." if len(hand) > 5 else ""))

    info.append("ייצוא מ-%s, גרסת מכולה %s"
                % (data.get("exportTime", "(אין תאריך)"),
                   version.get("containerVersionId", "?")))

    # ‏1. המכולה שלנו
    public_id = container.get("publicId")
    if public_id != CONTAINER_ID:
        problems.append(
            "הייצוא הוא ממכולה %s ולא מ-%s — זו שמוטבעת בכל 32 הדפים.\n"
            "        ייצוא ממכולה אחרת אינו מוכיח דבר על האתר."
            % (public_id or "(ללא publicId)", CONTAINER_ID)
        )

    # ‏2+3. אירועים מול טריגרים ותגיות
    pushed = site_events()
    by_event: dict[str, str] = {}   # שם אירוע → triggerId
    for t in triggers:
        if t.get("type") != "CUSTOM_EVENT":
            continue
        name = ce_event_name(t)
        if name:
            by_event[name] = str(t.get("triggerId"))

    fired = set()
    for tag in tags:
        for tid in tag.get("firingTriggerId") or []:
            fired.add(str(tid))

    for name in sorted(pushed):
        where = ", ".join(sorted(pushed[name]))
        tid = by_event.get(name)
        if tid is None and name in PENDING_GTM_EVENTS:
            info.append(
                "האירוע `%s` נדחף ב-%s וממתין לתגית ב-GTM (לא בייצוא שבריפו)."
                % (name, where)
            )
        elif tid is None:
            problems.append(
                "האירוע `%s` נדחף ב-%s ואין לו טריגר CUSTOM_EVENT ב-GTM.\n"
                "        הוא נדחף ל-dataLayer ואינו מגיע ל-GA4 — הדף עובד,\n"
                "        והאירוע פשוט אינו קיים בשום דוח." % (name, where)
            )
        elif tid not in fired:
            problems.append(
                "לאירוע `%s` יש טריגר ב-GTM (‏%s) ואין תגית שנורית ממנו.\n"
                "        הטריגר נדלק לריק." % (name, tid)
            )

    # ‏2א. תגית אחת לכל טריגר. שתי תגיות GA4 על אותו טריגר שולחות כל
    # אירוע פעמיים, והדוח מראה פי שניים — בלי שגיאה ובלי סימן. כך קרה
    # בגרסה 6: הייבוא של contact_professional הוסיף "GA4 — contact_developer"
    # ליד התגית הקיימת, שנקראה "Google Analytics GA4 Event", כי השמות
    # לא תאמו וה-Overwrite לא זיהה אותה.
    tags_by_trigger: dict[str, list[str]] = {}
    for tag in tags:
        if tag.get("type") != "gaawe":
            continue
        for tid in tag.get("firingTriggerId") or []:
            tags_by_trigger.setdefault(str(tid), []).append(tag.get("name", "?"))
    event_by_tid = {tid: name for name, tid in by_event.items()}
    for tid, names in sorted(tags_by_trigger.items()):
        if len(names) > 1 and tid in event_by_tid:
            problems.append(
                "לאירוע `%s` יש %d תגיות GA4 על אותו טריגר (%s):\n"
                "        %s\n"
                "        כל לחיצה נשלחת ל-GA4 %d פעמים. מוחקים את כולן חוץ\n"
                "        מאחת ב-GTM, מפרסמים ומייצאים מחדש."
                % (event_by_tid[tid], len(names), tid, " · ".join(names), len(names))
            )

    for name in sorted(RETIRED_GTM_EVENTS - set(by_event)):
        info.append("`%s` כבר אינו בייצוא - אפשר להוריד אותו מ-RETIRED_GTM_EVENTS." % name)

    for name in sorted(set(by_event) - set(pushed)):
        if name in RETIRED_GTM_EVENTS:
            info.append("הטריגר של `%s` ממתין למחיקה ב-GTM (הקוד כבר לא דוחף אותו)." % name)
            continue
        problems.append(
            "טריגר ל-`%s`, ואין בקוד מי שדוחף אותו. שארית משינוי שם —\n"
            "        והיא מסתירה את זה שהשם החדש אינו נמדד." % name
        )

    # ‏4. תיעוד
    documented = documented_events()
    for name in sorted(set(pushed) - documented):
        problems.append(
            "האירוע `%s` אינו בטבלה שב-docs/analytics-events.md." % name
        )

    # ‏5. מזהה מדידה אחד
    ids = {param(t, "measurementIdOverride") for t in tags}
    ids.discard(None)
    extra = {i for i in ids if i != MEASUREMENT_ID}
    if extra:
        problems.append(
            "יש במכולה מזהה מדידה שאינו %s: %s.\n"
            "        מזהה שני מפצל את הנתונים לשני נכסים בשקט."
            % (MEASUREMENT_ID, ", ".join(sorted(extra)))
        )

    # ‏6. ‏UPD ו-PII
    for sig in UPD_SIGNATURES:
        if sig in raw:
            problems.append(
                "נמצא `%s` במכולה — כלומר איסוף פרטים שהמשתמשים מספקים\n"
                "        חזר לפעול. ההחלטה שהוא כבוי, והנימוקים:\n"
                "        docs/analytics-user-data.md. אם ההחלטה השתנתה,\n"
                "        היא משתנה **שם** ולא כאן." % sig
            )
    # ‏תגיות **ומשתנים**: מגרסה 5 הפרמטרים יכולים לשבת במשתנה
    # ‏`Google Tag Event Settings` נפרד, ולא בתוך התגית. סריקת תגיות
    # לבדה הייתה מפספסת אותם, וזה בדיוק הפתח שהכלל הזה סוגר.
    for item in list(tags) + list(version.get("variable") or []):
        for name in event_param_names(item):
            if is_pii(name):
                problems.append(
                    "\"%s\" שולח פרמטר `%s` ל-GA4. ‏GA4 אוסר פרטים\n"
                    "        אישיים, והחשבון מסתכן במחיקת הנתונים."
                    % (item.get("name", "?"), name)
                )

    # ‏7. מה שמוצהר מול מה שקיים
    privacy = (ROOT / "privacy.html").read_text(encoding="utf-8")
    for cap in CAPABILITIES:
        present = any(sig in raw for sig in cap["signatures"])
        declared = cap["privacy_phrase"] in privacy
        if present and not declared:
            problems.append(
                "%s נמצא במכולה ואינו מוזכר ב-privacy.html (%s).\n"
                "        זה איסוף שלא הוצהר לגולשים."
                % (cap["name"], cap["why"])
            )
        elif declared and not present:
            problems.append(
                "‏privacy.html מצהיר על %s, ואין לו תגית בייצוא.\n"
                "        או שהתגית הוסרה מ-GTM והמדיניות לא עודכנה, או\n"
                "        שהייצוא ישן. שניהם דורשים החלטה." % cap["name"]
            )
        else:
            info.append("%s: %s" % (cap["name"], "מוצהר ונמצא" if present else "אינו במכולה ואינו מוצהר"))

    problems.extend(enhanced_conversion_problems(tags))

    # ‏8ב. אין סימון מקום בתגית פעילה
    problems.extend(placeholder_problems(tags))

    # ‏8. ‏Custom HTML מוכר בשמו
    for tag in tags:
        kind, name = tag.get("type"), tag.get("name", "?")
        if kind in BENIGN_TYPES:
            continue
        if kind == "html":
            if name not in REVIEWED_HTML_TAGS:
                problems.append(
                    "תגית Custom HTML \"%s\" שאינה ב-REVIEWED_HTML_TAGS.\n"
                    "        ‏Custom HTML הוא JS חופשי בכל דף באתר, כלומר\n"
                    "        הדרך הקלה להכניס איסוף חדש בלי שאף אחד יראה.\n"
                    "        מי שמוסיף אותה מוסיף שורה בסקריפט ומוודא\n"
                    "        ש-privacy.html מכסה אותה." % name
                )
        else:
            problems.append(
                "תגית \"%s\" מסוג `%s`, שאינו מוכר לבדיקה.\n"
                "        אם הוא תקין — להוסיף אותו ל-BENIGN_TYPES עם הסבר."
                % (name, kind)
            )

    # ‏8א. מזהה פיקסל אחד בתגית. קטע הפיקסל של מטא נושא את המזהה פעמיים:
    # ב-`fbq('init', …)` וב-`tr?id=…` של ה-<noscript>, שנשלח מדפדפן בלי JS.
    # בגרסה 10 הוחלף המזהה ב-init בלבד, וה-noscript המשיך לשלוח לישן עד
    # גרסה 12 - שני מזהים באותה תגית, בלי שגיאה ובלי סימן בשום מקום.
    for tag in tags:
        if tag.get("type") != "html":
            continue
        html = param(tag, "html") or ""
        ids = set(re.findall(r"fbq\(\s*['\"]init['\"]\s*,\s*['\"](\d+)['\"]", html))
        ids |= set(re.findall(r"facebook\.com/tr\?id=(\d+)", html))
        if len(ids) > 1:
            problems.append(
                "בתגית \"%s\" יש %d מזהי פיקסל שונים: %s.\n"
                "        ‏fbq('init') וה-<noscript> (‏tr?id=) חייבים לשלוח לאותו\n"
                "        פיקסל, אחרת חלק מהביקורים נרשמים בערכת נתונים אחרת."
                % (tag.get("name", "?"), len(ids), ", ".join(sorted(ids)))
            )

    # ‏הטריגרים המובנים (‏All Pages, Initialization) אינם ב-trigger של
    # הייצוא אלא רק כמזהה ב-firingTriggerId, ולכן "0 טריגרים" לצד שתי
    # תגיות שכן נורות הוא נכון ומבלבל. מפורש כאן.
    info.append("%d תגיות, %d טריגרים משלנו (מובנים אינם בייצוא), %d אירועים בקוד"
                % (len(tags), len(triggers), len(pushed)))
    return problems, info


def main(argv: list[str]) -> int:
    path = Path(argv[0]) if argv else EXPORT

    if not path.exists():
        print("✗ אין ייצוא של מכולת ה-GTM ב-%s" % path)
        print(
            "\nהתגיות שבתוך GTM הן היום הפינה היחידה בפלטפורמה שאינה עוברת\n"
            "ב-PR: אפשר להתחיל לאסוף סוג נתונים חדש לגמרי בלי לגעת בקוד.\n"
            "הייצוא הוא מה שמחזיר אותן לריפו.\n\n"
            "איך מייצאים (‏פעולה של דקה, ב-GTM):\n"
            "  ‏1. ‏GTM ← Admin ← Export Container\n"
            "  ‏2. לבחור את הגרסה שפורסמה (‏Published), לא Workspace\n"
            "  ‏3. לשמור את ה-JSON כ-gtm/container.json\n\n"
            "הפרטים, כולל למה דווקא הגרסה שפורסמה: gtm/README.md"
        )
        return 1

    try:
        problems, info = check(path)
    except (json.JSONDecodeError, KeyError, TypeError) as err:
        print("✗ הייצוא ב-%s אינו נקרא: %s" % (path, err))
        print("\nזהו ייצוא של GTM? הצורה הצפויה מתועדת ב-gtm/README.md.")
        return 1

    for line in info:
        print("  ‏%s" % line)
    print()

    for problem in problems:
        print("✗ %s" % problem)

    if problems:
        print(
            "\nכל ממצא כאן הוא דבר שהדפדפן אינו מגלה: הדף נטען, המדידה\n"
            "נראית עובדת, והנתון פשוט אינו מגיע — או שמגיע נתון שלא הוצהר.\n"
            "התיעוד: gtm/README.md, docs/analytics-user-data.md"
        )
        return 1

    print("✓ המכולה מצטלבת עם הקוד, עם התיעוד ועם מדיניות הפרטיות.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
