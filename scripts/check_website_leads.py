#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""בדיקות שקטות סביב לידים באתר.

1. ב-property.html, ילדי .sidebar אינם מתכווצים. בלי flex-shrink:0 כרטיס
   הפנייה במחשב (מ-980px, עמודה דביקה עם max-height) קורס לגובה של שורה
   והטופס נגזר. המובייל אינו flex, אז הכלל שם לא משנה פריסה.
2. for-brokers.html ו-brokers.html טוענים את visit-attr.js במסמך, לא רק
   דרך ההזרקה המאוחרת של events.js.
3. agency-signup.html דוחף sign_up רק אחרי הצלחה אמיתית, עם method ו-role,
   ובלי פרטים אישיים.
4. מיגרציית is_demo מסמנת את משרד ההדגמה ומוציאה אותו משלושת דוחות הפלטפורמה.
5. כל דף ששולח לאינטייק (ישירות או דרך קובץ ב-assets) טוען את visit-attr.js
   בתגית משלו, כדי שהבקשה תישא visit_attr, click_ids ו-event_id.

    python3 scripts/check_website_leads.py
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


# ‏5. כל דף ששולח לאינטייק טוען את visit-attr.js בתגית משלו. בלי הסקריפט הבקשה יוצאת
#    בלי visit_attr, בלי click_ids ובלי event_id: הטופס עובד, הליד נשמר, והייחוס
#    לקמפיין פשוט חסר. הרשימה נקראת מ-INTAKES שבקובץ עצמו ולא משוכפלת כאן.
VISIT_ATTR_TAG = re.compile(r"""<script\b[^>]*\bsrc=["']/?assets/visit-attr\.js["']""")
SCRIPT_SRC = re.compile(r"""<script\b[^>]*\bsrc=["']/?(assets/[\w.-]+\.js)["']""")
# ‏דף שאינו נושא תגית, והסיבה. privacy.html: העריכה שלו עוברת אישור נפרד, והוא מקבל
# את הסקריפט מ-events.js (document.write בזמן הניתוח), כמו כל דף ציבורי עד 3.12.2026.
VISIT_ATTR_EXEMPT = {
    "privacy.html": "עריכת הדף דורשת אישור נפרד; הסקריפט מגיע דרך events.js",
}


def visit_attr_problems() -> list[str]:
    out: list[str] = []
    src = (ROOT / "assets/visit-attr.js").read_text(encoding="utf-8")
    block = re.search(r"var INTAKES = \[(.*?)\];", src, re.S)
    intakes = re.findall(r"'/functions/v1/([\w-]+)'", block.group(1)) if block else []
    if len(intakes) < 5:
        return ["assets/visit-attr.js: רשימת INTAKES לא נמצאה."]
    # כתובת של פונקציה, לא אזכור של שם דף (agency-signup הוא גם דף וגם פונקציה)
    names = "|".join(re.escape(x) for x in intakes)
    # שלוש צורות: כתובת מלאה, נתיב שמסתיים במירכאות, ושם הפונקציה לבדו כארגומנט
    # (post('saved-search-intake', body) ב-fair-signup.js).
    needle = re.compile(r"functions/v1/(" + names + r")\b|/(" + names + r")['\"`]|\(\s*['\"](" + names + r")['\"]\s*,")
    inline_re = re.compile(r"functions/v1/(" + names + r")\b")
    posting_assets = {
        "assets/" + p.name for p in (ROOT / "assets").glob("*.js")
        if p.name != "visit-attr.js" and needle.search(p.read_text(encoding="utf-8"))
    }
    for page in sorted(ROOT.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        # קוד מוטבע ששולח בעצמו, או קובץ assets ששולח
        inline = inline_re.search(text)
        via = sorted(set(SCRIPT_SRC.findall(text)) & posting_assets)
        if not inline and not via:
            continue
        tag = VISIT_ATTR_TAG.search(text)
        if tag:
            # events.js (בלי defer) מזריק עותק שני ב-document.write אם התגית עוד לא במסמך
            # כשהוא רץ. לכן התגית יושבת לפניו.
            ev = re.search(r"""<script\s+src=["']/?assets/events\.js["']""", text)
            if ev and ev.start() < tag.start():
                out.append("%s: התגית של visit-attr.js יושבת אחרי events.js, והסקריפט נטען פעמיים. מעבירים אותה לפניו." % page.name)
            continue
        if page.name in VISIT_ATTR_EXEMPT:
            continue
        # ה-CRM טוען את הסקריפט בעצלות, רק כשפותחים משרד (crmNeed('visitattr'))
        if page.name == "crm.html":
            lazy = (ROOT / "assets/crm-lazy.js").read_text(encoding="utf-8")
            crm = (ROOT / "assets/crm.js").read_text(encoding="utf-8")
            if "visitattr: [['assets/visit-attr.js'" in lazy and "crmNeed('visitattr')" in crm:
                continue
        out.append(
            "%s שולח לאינטייק (%s) ואינו טוען assets/visit-attr.js. מוסיפים\n"
            "    <script defer src=\"assets/visit-attr.js\"></script> לפני הסקריפט ששולח."
            % (page.name, ", ".join(via) if via else "קוד מוטבע")
        )
    return out


def main() -> int:
    problems: list[str] = []

    prop = (ROOT / "property.html").read_text(encoding="utf-8")
    rule = re.search(r"\.sidebar > \*\{[^}]*\}", prop)
    if not rule or "flex-shrink:0" not in rule.group(0):
        problems.append(
            "property.html: חסר flex-shrink:0 על .sidebar > * "
            "(כרטיס הפנייה קורס במחשב)."
        )
    if "max-height:calc(100dvh-24px)" not in prop.replace(" ", ""):
        problems.append("property.html: חסר max-height הדביק של .sidebar מ-980px.")

    for name in ("for-brokers.html", "brokers.html"):
        text = (ROOT / name).read_text(encoding="utf-8")
        if 'src="assets/visit-attr.js"' not in text and "src='/assets/visit-attr.js'" not in text:
            problems.append(f"{name}: חסר assets/visit-attr.js.")

    problems.extend(visit_attr_problems())

    signup = (ROOT / "agency-signup.html").read_text(encoding="utf-8")
    if "if (res.ok && data.success) trackOfficeSignup();" not in signup:
        problems.append("agency-signup.html: sign_up אינו נדחף רק אחרי הצלחה.")
    if "eventCallback" not in signup or "eventTimeout = 800" not in signup or "setTimeout(finish, 800)" not in signup:
        problems.append("agency-signup.html: ההפניה ל-CRM אינה מחכה ל-eventCallback עם תקרת 800ms.")
    if "trackOfficeSignup(function(){ location.replace('/crm'); })" not in signup:
        problems.append("agency-signup.html: ההפניה ל-CRM אינה בתוך ה-callback של sign_up.")
    call = re.search(r"shukTrack\(\s*'sign_up'\s*,\s*\{([^}]*)\}\s*\)", signup)
    push = re.search(r"dataLayer\.push\(\s*\{([^}]*)\}\s*\)", signup)
    blob = " ".join(x.group(1) for x in (call, push) if x)
    if "method" not in blob or "role" not in blob:
        problems.append("agency-signup.html: ל-sign_up חסרים method ו-role.")
    if re.search(r"sign_up[\s\S]{0,240}(email|phone|name)\s*:", signup) and "method: 'email'" not in signup:
        problems.append("agency-signup.html: sign_up נושא פרט אישי.")
    # ‏הדחיפה עם ההפניה רצה רק אחרי כניסה, והכניסה רק אחרי הצלחה. עד 21.12.2026 נבדק כאן
    # שענף ה-403 (‏license_not_verified) קודם לדחיפה; ‏agency-signup אינו חוסם מאז
    # 20270216090000 (החשבון נפתח תמיד), והענף המת יצא מהדף (docs/onboarding-redesign.md).
    if "const signedIn = (res.ok && data.success) ?" not in signup:
        problems.append("agency-signup.html: הכניסה (ואיתה sign_up) אינה מותנית בהצלחת ההרשמה.")

    migs = sorted((ROOT / "supabase/migrations").glob("*demo_agencies_out_of_reports.sql"))
    if len(migs) != 1:
        problems.append("חסרה מיגרציה אחת בשם demo_agencies_out_of_reports.")
    else:
        sql = migs[0].read_text(encoding="utf-8")
        if "add column if not exists is_demo boolean not null default false" not in sql:
            problems.append(f"{migs[0].name}: חסרה עמודת is_demo.")
        if "cf863e10-c25d-41ed-8b22-d6899a56e95d" not in sql or "demo-office-play-review" not in sql:
            problems.append(f"{migs[0].name}: משרד ההדגמה לא מסומן.")
        for fn in ("platform_lead_report", "platform_admin_monthly_report", "platform_inventory_report"):
            if f"function public.{fn}(" not in sql or "agency_is_demo" not in sql:
                problems.append(f"{migs[0].name}: {fn} לא הוגדר מחדש בלי משרדי הדגמה.")
        if "is_platform_admin)," not in sql.replace(" ", ""):
            problems.append(f"{migs[0].name}: ספירת מנהלי הפלטפורמה השתנתה.")
        compact = re.sub(r"\s+", "", sql)
        if "beforeinsertorupdate" not in compact or "tg_op='INSERT'" not in compact or "new.is_demo:=false" not in compact:
            problems.append(f"{migs[0].name}: is_demo אינו נכפה ל-false בהכנסה של תפקיד שאינו service_role.")

    if problems:
        print("✗ לידים באתר")
        for p in problems:
            print("  - " + p)
        return 1
    print("✓ כרטיס הפנייה, ייחוס הביקור, sign_up ומשרדי ההדגמה בדוחות.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
