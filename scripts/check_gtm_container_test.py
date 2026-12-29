#!/usr/bin/env python3
"""
‏בדיקה של הבדיקה: ‎check_gtm_container.py‎ מול מכולות מסונתזות.

**למה זה קיים.** ‏`check_gtm_container.py` היא הבדיקה היחידה בריפו שאין לה
קלט אמיתי בזמן הכתיבה: הייצוא מגיע מ-GTM, ואין גישה אליו מכאן. בדיקה
שנכתבה בלי להריץ אותה על נתון אמיתי היא בדיוק הסוג שעובר תמיד ולא תופס
כלום — ושתי הבדיקות הקודמות בריפו הזה הוכיחו את זה: שתיים משבע התקלות
שנבדקו ב-‎check_events.py‎ נתפסו רק אחרי שהבדיקה עצמה תוקנה.

לכן כל כלל מקבל כאן מכולה שמפרה אותו בכוונה, ומוודאים שהוא נתפס. מכולת
הבסיס למטה היא גם התיעוד של הצורה שהבדיקה מצפה לה.

    python scripts/check_gtm_container_test.py
"""

from __future__ import annotations

import copy
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import check_gtm_container as chk  # noqa: E402
import gtm_production_host as host  # noqa: E402

PIXEL_HTML = (
    "<script>!function(f,b,e,v,n,t,s){...}"
    "(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');"
    "fbq('init','000');fbq('track','PageView');</script>"
)


def ga4_tag(tag_id: str, event: str, trigger_id: str, params: list[str] | None = None) -> dict:
    parameter = [
        {"type": "TEMPLATE", "key": "eventName", "value": event},
        {"type": "TEMPLATE", "key": "measurementIdOverride", "value": chk.MEASUREMENT_ID},
    ]
    if params:
        parameter.append({
            "type": "LIST",
            "key": "eventParameters",
            "list": [
                {"type": "MAP", "map": [
                    {"type": "TEMPLATE", "key": "name", "value": name},
                    {"type": "TEMPLATE", "key": "value", "value": "{{DLV - %s}}" % name},
                ]}
                for name in params
            ],
        })
    return {
        "tagId": tag_id,
        "name": "GA4 - %s" % event,
        "type": "gaawe",
        "parameter": parameter,
        "firingTriggerId": [trigger_id],
    }


def settings_table_tag(tag_id: str, event: str, trigger_id: str,
                       params: list[str]) -> dict:
    """‏אותה תגית, בצורה ש-GTM עצמו שומר: `eventSettingsTable` ו-`parameter`.

    ‏`ga4_tag` למעלה כותבת את הצורה שקובץ הייבוא שלנו כותב. ‏GTM מנרמל
    אותה בשמירה, ולכן בדיקה שנכתבה רק מול הצורה הראשונה מאמתת את מה
    שכתבנו במקום את מה שבאוויר.
    """
    tag = ga4_tag(tag_id, event, trigger_id)
    tag["name"] = "GA4 - %s (settings table)" % event
    tag["parameter"].append({
        "type": "LIST",
        "key": "eventSettingsTable",
        "list": [
            {"type": "MAP", "map": [
                {"type": "TEMPLATE", "key": "parameter", "value": name},
                {"type": "TEMPLATE", "key": "parameterValue", "value": "{{DLV - %s}}" % name},
            ]}
            for name in params
        ],
    })
    return tag


def ce_trigger(trigger_id: str, event: str) -> dict:
    return {
        "triggerId": trigger_id,
        "name": "CE - %s" % event,
        "type": "CUSTOM_EVENT",
        "customEventFilter": [{
            "type": "EQUALS",
            "parameter": [
                {"type": "TEMPLATE", "key": "arg0", "value": "{{_event}}"},
                {"type": "TEMPLATE", "key": "arg1", "value": event},
            ],
        }],
    }


def baseline() -> dict:
    """‏מכולה שאמורה לעבור: כל אירוע בקוד, פיקסל מוצהר, מזהה אחד."""
    events = sorted(chk.site_events())
    tags, triggers = [], []
    for i, event in enumerate(events):
        tid, tag_id = str(200 + i), str(300 + i)
        triggers.append(ce_trigger(tid, event))
        tags.append(ga4_tag(tag_id, event, tid))

    triggers.append({"triggerId": "1", "name": "All Pages", "type": "PAGEVIEW"})
    tags.append({
        "tagId": "100", "name": "Google tag", "type": "googtag",
        "parameter": [{"type": "TEMPLATE", "key": "tagId", "value": chk.MEASUREMENT_ID}],
        "firingTriggerId": ["1"],
    })
    # ‏privacy.html מצהיר על Google Ads (מ-9.11.2026), ולכן מכולת הבסיס נושאת Conversion Linker.
    tags.append({"tagId": "102", "name": "Conversion Linker", "type": "gclidw",
                 "parameter": [], "firingTriggerId": ["1"]})
    tags.append({
        "tagId": "101", "name": "Meta Pixel", "type": "html",
        "parameter": [{"type": "TEMPLATE", "key": "html", "value": PIXEL_HTML}],
        "firingTriggerId": ["1"],
    })

    return {
        "exportFormatVersion": 2,
        "exportTime": "2026-09-21 13:00:00",
        "containerVersion": {
            "containerVersionId": "7",
            "container": {
                "name": "shuknadlan.co.il",
                "publicId": chk.CONTAINER_ID,
                "usageContext": ["WEB"],
            },
            "tag": tags,
            "trigger": triggers,
            "variable": [],
        },
    }


def run(container: dict) -> tuple[list[str], list[str]]:
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "container.json"
        path.write_text(json.dumps(container, ensure_ascii=False), encoding="utf-8")
        return chk.check(path)


def drop_event(container: dict, event: str, what: str) -> dict:
    """‏מסירה מהמכולה את הטריגר ו/או התגית של אירוע."""
    cv = container["containerVersion"]
    tids = {t["triggerId"] for t in cv["trigger"]
            if t.get("type") == "CUSTOM_EVENT" and chk.ce_event_name(t) == event}
    if what in ("trigger", "both"):
        cv["trigger"] = [t for t in cv["trigger"] if t.get("triggerId") not in tids]
    if what in ("tag", "both"):
        cv["tag"] = [t for t in cv["tag"]
                     if not (set(t.get("firingTriggerId") or []) & tids)]
    return container


def main() -> int:
    # ‏שם התגית של הפיקסל אינו ידוע עד לייצוא הראשון, ולכן הוא נשתל כאן
    # ‏ולא ברשימה שבסקריפט. ראו gtm/README.md.
    chk.REVIEWED_HTML_TAGS["Meta Pixel"] = "פרסום ושיווק מחדש"

    cases: list[tuple[str, dict, str | None]] = []

    def case(label: str, mutate, expect: str | None) -> None:
        c = copy.deepcopy(baseline())
        mutate(c)
        cases.append((label, c, expect))

    case("מכולת הבסיס עוברת", lambda c: None, None)

    case("אירוע בלי טריגר",
         lambda c: drop_event(c, "contact_site", "both"),
         "ואין לו טריגר CUSTOM_EVENT")

    # מאז גרסה 25 שלושתם בייצוא, ולכן היעלמות שלהם היא ממצא.
    for ev in ("sign_up", "engaged_10s", "onboarding_step"):
        case("%s בלי טריגר" % ev,
             lambda c, ev=ev: drop_event(c, ev, "both"),
             "`%s` נדחף" % ev)

    case("טריגר בלי תגית שנורית ממנו",
         lambda c: drop_event(c, "generate_lead", "tag"),
         "ואין תגית שנורית ממנו")

    case("טריגר לאירוע שהקוד אינו דוחף",
         lambda c: c["containerVersion"]["trigger"].append(ce_trigger("999", "contact_whatsapp")),
         "ואין בקוד מי שדוחף אותו")

    def hand_edit(c):
        # ‏תגית שנכתבה ביד: fingerprint חודש אחרי exportTime (2026-09-21).
        c["containerVersion"]["tag"][0]["fingerprint"] = "1792000000000"
    case("פריט שנכתב ביד (fingerprint אחרי הייצוא)", hand_edit, "נכתבו ביד")

    case("fingerprint אמיתי (לפני הייצוא) אינו ממצא",
         lambda c: c["containerVersion"]["tag"][0].update({"fingerprint": "1789000000000"}),
         None)

    case("privacy.html מצהיר על Google Ads ואין לו תגית",
         lambda c: c["containerVersion"].update(
             {"tag": [t for t in c["containerVersion"]["tag"] if t.get("type") != "gclidw"]}),
         "מצהיר על Google Ads")

    case("מכולה אחרת",
         lambda c: c["containerVersion"]["container"].update({"publicId": "GTM-XXXXXXX"}),
         "ולא מ-GTM-NZHD7ZHT")

    # ‏מפתח כפול **באותה תגית** אינו מסלול הגילוי: param() מחזיר את
    # הראשון, וזו הצורה ש-GTM מייצא בה. המקרה האמיתי — תגית נפרדת עם
    # מזהה אחר — נבדק בנפרד בסוף.
    case("מפתח כפול באותה תגית אינו ממצא (מתועד)",
         lambda c: c["containerVersion"]["tag"][0]["parameter"].append(
             {"type": "TEMPLATE", "key": "measurementIdOverride", "value": "G-OTHER12345"}),
         None)

    # ‏המקרה של גרסה 10: init הוחלף, ה-noscript נשאר על המזהה הישן.
    def pixel_html(c, html):
        for t in c["containerVersion"]["tag"]:
            if t.get("type") == "html":
                t["parameter"] = [{"type": "TEMPLATE", "key": "html", "value": html}]

    case("מזהה פיקסל שונה ב-noscript",
         lambda c: pixel_html(c, PIXEL_HTML.replace("'000'", "'222'") +
                              '<noscript><img src="https://www.facebook.com/tr?id=111&ev=PageView&noscript=1"/></noscript>'),
         "מזהי פיקסל שונים")

    case("מזהה פיקסל זהה ב-noscript עובר",
         lambda c: pixel_html(c, PIXEL_HTML +
                              '<noscript><img src="https://www.facebook.com/tr?id=000&ev=PageView&noscript=1"/></noscript>'),
         None)

    case("‏UPD חזר לפעול",
         lambda c: c["containerVersion"]["variable"].append(
             {"name": "UPD", "type": "awup",
              "parameter": [{"key": "userProvidedData", "value": "auto"}]}),
         "איסוף פרטים שהמשתמשים מספקים")

    case("אימייל כפרמטר אירוע",
         lambda c: c["containerVersion"]["tag"].append(
             ga4_tag("400", "generate_lead", "200", params=["em", "form_id"])),
         "‏GA4 אוסר פרטים")

    # ‏שתי הצורות שהכלל הקודם **לא** ראה, וזו לא היפותזה: הוא קרא רק
    # ‏`eventParameters`, ו-GTM שומר `eventSettingsTable`. כלומר על
    # המכולה האמיתית הוא החזיר רשימה ריקה מכל 15 התגיות ועבר ירוק.
    # שני המקרים האלה נכתבו מהצורה שבייצוא האמיתי, לא מהקובץ שלנו.
    case("אימייל בצורה ש-GTM שומר בה (eventSettingsTable)",
         lambda c: c["containerVersion"]["tag"].append(
             settings_table_tag("401", "generate_lead", "200", ["ph", "form_id"])),
         "‏GA4 אוסר פרטים")

    case("אימייל במשתנה Google Tag Event Settings נפרד",
         lambda c: c["containerVersion"].setdefault("variable", []).append(
             {"variableId": "900", "name": "Google Tag Event Settings",
              "type": "gtes",
              "parameter": [{
                  "type": "LIST", "key": "eventSettingsTable",
                  "list": [{"type": "MAP", "map": [
                      {"type": "TEMPLATE", "key": "parameter", "value": "user_email"},
                      {"type": "TEMPLATE", "key": "parameterValue", "value": "{{DLV - x}}"},
                  ]}],
              }]}),
         "‏GA4 אוסר פרטים")

    # ‏גרסה 6 האמיתית: הייבוא הוסיף "GA4 — contact_developer" ליד התגית
    # הקיימת ("Google Analytics GA4 Event"), שתיהן על אותו טריגר — וכל
    # לחיצה נשלחה ל-GA4 פעמיים.
    def dup_tag(c):
        trig = next(t for t in c["containerVersion"]["trigger"]
                    if t.get("type") == "CUSTOM_EVENT"
                    and chk.ce_event_name(t) == "contact_developer")
        c["containerVersion"]["tag"].append(
            ga4_tag("402", "contact_developer", trig["triggerId"]))
    case("שתי תגיות GA4 על אותו טריגר", dup_tag, "תגיות GA4 על אותו טריגר")

    case("הפיקסל נעלם מהמכולה והמדיניות מצהירה עליו",
         lambda c: c["containerVersion"]["tag"].pop(
             next(i for i, t in enumerate(c["containerVersion"]["tag"])
                  if t["name"] == "Meta Pixel")),
         "מצהיר על הפיקסל של Meta, ואין לו תגית")

    case("‏Custom HTML לא מוכר",
         lambda c: c["containerVersion"]["tag"].append(
             {"tagId": "500", "name": "Hotjar", "type": "html",
              "parameter": [{"type": "TEMPLATE", "key": "html", "value": "<script>hj()</script>"}],
              "firingTriggerId": ["1"]}),
         "שאינה ב-REVIEWED_HTML_TAGS")

    def awct_tag(paused: bool, conv: str = "<<GOOGLE_ADS_CONVERSION_ID>>", ec: str = "false") -> dict:
        t = {"tagId": "600", "name": "Ads — conversion sign_up", "type": "awct",
             "parameter": [{"type": "TEMPLATE", "key": "conversionId", "value": conv},
                           {"type": "TEMPLATE", "key": "conversionLabel", "value": "abc"},
                           {"type": "BOOLEAN", "key": "enableEnhancedConversion", "value": ec}],
             "firingTriggerId": ["1"]}
        if paused:
            t["paused"] = True
        return t

    case("תגית המרה של Ads מושהית עם סימון מקום עוברת",
         lambda c: c["containerVersion"]["tag"].append(awct_tag(True)),
         None)

    case("תגית המרה של Ads פעילה עם סימון מקום",
         lambda c: c["containerVersion"]["tag"].append(awct_tag(False)),
         "נשאר סימון מקום")

    case("תגית המרה של Ads פעילה ומלאה עוברת",
         lambda c: c["containerVersion"]["tag"].append(awct_tag(False, "AW-123456789")),
         None)

    case("‏Enhanced Conversions בתגית המרה",
         lambda c: c["containerVersion"]["tag"].append(awct_tag(False, "AW-123456789", "true")),
         "דולק Enhanced Conversions")

    def block_trigger(c):
        c["containerVersion"]["trigger"].append({
            "triggerId": "998", "name": "BLOCK — is_duplicate", "type": "CUSTOM_EVENT",
            "customEventFilter": [{"type": "MATCH_REGEX", "parameter": [
                {"type": "TEMPLATE", "key": "arg0", "value": "{{_event}}"},
                {"type": "TEMPLATE", "key": "arg1", "value": ".*"}]}]})

    case("טריגר חוסם (regex) אינו אירוע שחסר לו דוחף",
         block_trigger, None)

    def pixel_events(c):
        chk.REVIEWED_HTML_TAGS.setdefault("meta pixel lead", "x")
        for name in ("meta pixel lead", "meta pixel completeregistration"):
            c["containerVersion"]["tag"].append(
                {"tagId": "7" + str(len(name)), "name": name, "type": "html",
                 "parameter": [{"type": "TEMPLATE", "key": "html",
                                "value": "<script>if (window.fbq) fbq('track','Lead',{},{eventID:'{{DLV - event_id}}'})</script>"}],
                 "firingTriggerId": ["1"]})

    case("תגיות Lead ו-CompleteRegistration של הפיקסל מוכרות בשמן",
         pixel_events, None)

    case("סוג תגית לא מוכר",
         lambda c: c["containerVersion"]["tag"].append(
             {"tagId": "501", "name": "Something", "type": "flc", "firingTriggerId": ["1"]}),
         "שאינו מוכר לבדיקה")

    failures = 0
    for label, container, expect in cases:
        problems, _ = run(container)
        joined = "\n".join(problems)
        if expect is None:
            ok = not problems
            detail = "" if ok else problems[0].splitlines()[0]
        else:
            ok = expect in joined
            detail = "" if ok else (problems[0].splitlines()[0] if problems else "(לא נמצא ממצא)")
        print("[%s] %s%s" % ("תפס " if ok else "החמיץ", label,
                             "\n        " + detail if detail else ""))
        failures += 0 if ok else 1

    # ‏docs/gtm-ads-meta-import.json: מה שהקובץ מבטיח נבדק עליו עצמו, לפני שמישהו מייבא.
    ads = json.loads((chk.ROOT / "docs/gtm-ads-meta-import.json").read_text(encoding="utf-8"))["containerVersion"]
    ads_tags = {t["name"]: t for t in ads["tag"]}
    ads_trig = {t["name"]: str(t["triggerId"]) for t in ads["trigger"]}
    ads_raw = json.dumps(ads, ensure_ascii=False)
    block_id = ads_trig.get("BLOCK — is_duplicate")
    prod_block_ids = [ads_trig[name] for name, _kind in host.BLOCK_SPECS]
    lead_html = chk.param(ads_tags["meta pixel lead"], "html") or ""
    reg_html = chk.param(ads_tags["meta pixel completeregistration"], "html") or ""
    ads_checks = (
        ("שתי תגיות ה-awct מושהות",
         all(t.get("paused") is True for t in ads["tag"] if t["type"] == "awct")
         and sum(t["type"] == "awct" for t in ads["tag"]) == 2),
        ("אין סימון מקום בתגית פעילה", not chk.placeholder_problems(ads["tag"])),
        ("אין Enhanced Conversions", not chk.enhanced_conversion_problems(ads["tag"])),
        ("אין UPD", not any(sig in ads_raw for sig in chk.UPD_SIGNATURES)),
        ("Lead נורה מ-generate_lead וחסום ב-is_duplicate",
         ads_tags["meta pixel lead"]["firingTriggerId"] == [ads_trig["CE — generate_lead"]]
         and ads_tags["meta pixel lead"].get("blockingTriggerId") == [block_id] + prod_block_ids),
        ("תגית ה-Ads ללידים חסומה ב-is_duplicate",
         ads_tags["Ads — conversion generate_lead"].get("blockingTriggerId") == [block_id] + prod_block_ids),
        ("כל תגית בייבוא הקמפיינים חסומה מחוץ לאתר החי",
         all(all(pid in (t.get("blockingTriggerId") or []) for pid in prod_block_ids) for t in ads["tag"])),
        ("CompleteRegistration נורה רק מ-sign_up",
         ads_tags["meta pixel completeregistration"]["firingTriggerId"] == [ads_trig["CE — sign_up"]]),
        ("אין Lead על sign_up",
         ads_trig["CE — sign_up"] not in ads_tags["meta pixel lead"]["firingTriggerId"]),
        ("eventID הוא event_id בשתי תגיות הפיקסל",
         "= '{{DLV - event_id}}'" in lead_html and "{ eventID: shukLeadId }" in lead_html
         and "= '{{DLV - event_id}}'" in reg_html and "{ eventID: shukRegId }" in reg_html),
        ("בלי event_id הפיקסל נשלח בלי eventID, לא עם המחרוזת undefined",
         "!== 'undefined'" in lead_html and "!== 'undefined'" in reg_html),
        ("בפיקסל אין value ואין init",
         "value" not in lead_html + reg_html and "init" not in lead_html + reg_html),
        ("content_name של ההרשמה הוא broker_signup", "content_name: 'broker_signup'" in reg_html),
        ("orderId של תגית ההרשמה הוא event_id",
         chk.param(ads_tags["Ads — conversion sign_up"], "orderId") == "{{DLV - event_id}}"),
        ("תגית GA4 אחת ל-sign_up, עם ארבעת הפרמטרים",
         sorted(chk.event_param_names(ads_tags["GA4 — sign_up"])) == ["method", "page_type", "role", "signup_path"]),
        ("אין פרמטר PII", not any(chk.is_pii(n) for t in ads["tag"] for n in chk.event_param_names(t))),
        ("כל תגית Custom HTML מוכרת בשמה",
         all(t["name"] in chk.REVIEWED_HTML_TAGS for t in ads["tag"] if t["type"] == "html")),
        ("אין קישור ל-pro_signup_complete", "pro_signup_complete" not in json.dumps(ads["trigger"])),
    )
    for label, ok in ads_checks:
        print("[%s] gtm-ads-meta-import: %s" % ("תפס " if ok else "החמיץ", label))
        failures += 0 if ok else 1

    for name, kind in host.BLOCK_SPECS:
        got = host.comparable_trigger(next(t for t in ads["trigger"] if t["name"] == name))
        expect = host.comparable_trigger(host.block_trigger("0", name, kind, "0", "0"))
        ok = got == expect
        print("[%s] gtm-ads-meta-import: טריגר `%s` זהה לייבוא המארח" % ("תפס " if ok else "החמיץ", name))
        failures += 0 if ok else 1

    # ‏קובצי הייבוא שבריפו: מכולה בלי האירוע שלהם נכשלת, ואחרי מיזוג
    # שלהם היא עוברת. זה מה שמוכיח שהקובץ באמת מחבר את האירוע ולא רק
    # נראה כמו JSON של GTM.
    imports = (
        ("docs/gtm-events-import.json", "contact_site"),
        ("docs/gtm-events-import.json", "view_item"),
        ("docs/gtm-events-import.json", "contact_agent"),
        # ‏contact_developer הוא האירוע שנוסף לקוד אחרי גרסה 4 של המכולה,
        # כלומר היחיד שהצלבה מול הייצוא האמיתי מסמנת כחסר. המקרה הזה
        # מוכיח שקובץ הייבוא באמת מחבר אותו, לפני שמישהו מייבא אותו.
        ("docs/gtm-events-import.json", "contact_developer"),
        # ‏contact_professional — המחזור השלישי, אותה צורה בדיוק
        ("docs/gtm-events-import.json", "contact_professional"),
        ("docs/gtm-pwa-import.json", "pwa_banner_shown"),
    )
    for rel, event in imports:
        imported = json.loads((ROOT / rel).read_text(encoding="utf-8"))["containerVersion"]

        without = drop_event(copy.deepcopy(baseline()), event, "both")
        problems, _ = run(without)
        missing_caught = any("ואין לו טריגר CUSTOM_EVENT" in p and event in p for p in problems)

        # ‏GTM נותן מזהים חדשים לכל מה שמיובא, ולכן גם המיזוג כאן מחליף
        # אותם: קובץ הייבוא ומכולת הבסיס של הבדיקה משתמשים שניהם ב-200+,
        # ובלי ההחלפה הכלל "תגית אחת לכל טריגר" היה רואה התנגשות שלא
        # קורית במכולה אמיתית.
        imported = copy.deepcopy(imported)
        for t in imported.get("trigger") or []:
            t["triggerId"] = "imp" + str(t["triggerId"])
        for t in imported.get("tag") or []:
            t["tagId"] = "imp" + str(t.get("tagId"))
            t["firingTriggerId"] = ["imp" + str(x) for x in t.get("firingTriggerId") or []]

        merged = without
        for key in ("tag", "trigger", "variable"):
            merged["containerVersion"][key].extend(imported.get(key) or [])
        problems, _ = run(merged)

        ok = missing_caught and not problems
        detail = ""
        if not missing_caught:
            detail = "החוסר עצמו לא נתפס"
        elif problems:
            detail = problems[0].splitlines()[0]
        print("[%s] %s מחבר את `%s`%s"
              % ("תפס " if ok else "החמיץ", rel, event,
                 "\n        " + detail if detail else ""))
        failures += 0 if ok else 1

    # ‏מזהה מדידה שני — נבדק בנפרד, כי param() מחזיר את הראשון בתגית
    c = copy.deepcopy(baseline())
    c["containerVersion"]["tag"].append(ga4_tag("600", "search", "200"))
    c["containerVersion"]["tag"][-1]["parameter"][1]["value"] = "G-OTHER12345"
    problems, _ = run(c)
    ok = any("מזהה מדידה שאינו" in p for p in problems)
    print("[%s] מזהה מדידה שני בתגית נפרדת" % ("תפס " if ok else "החמיץ"))
    failures += 0 if ok else 1

    # הרשימה הממתינה ריקה היום, והמנגנון שלה עדיין נבדק.
    c = copy.deepcopy(baseline())
    drop_event(c, "sign_up", "both")
    saved, chk.PENDING_GTM_EVENTS = chk.PENDING_GTM_EVENTS, {"sign_up"}
    problems, _ = run(c)
    chk.PENDING_GTM_EVENTS = saved
    print("[%s] אירוע ברשימה הממתינה אינו ממצא" % ("תפס " if not problems else "החמיץ"))
    failures += 0 if not problems else 1

    marked = [{"name": "Ads", "type": "awct", "parameter": [{"key": "conversionLabel", "value": "REPLACE_ME"}]}]
    ok = bool(chk.placeholder_problems(marked)) and not chk.placeholder_problems([{**marked[0], "paused": True}])
    print("[%s] REPLACE_ME בתגית פעילה הוא ממצא, ובמושהית לא" % ("תפס " if ok else "החמיץ"))
    failures += 0 if ok else 1

    # ייבוא המארח: כל תגית בייצוא חסומה, engaged_10s מחובר, וההצלבה על הקובץ ירוקה.
    # הקובץ עצמו נבדק מול הסקריפט ב-workflow (`gtm_production_host.py --check`).
    prod_path = ROOT / "docs" / "gtm-production-host-import.json"
    if not prod_path.exists():
        print("[החמיץ] אין docs/gtm-production-host-import.json")
        failures += 1
    else:
        prod = json.loads(prod_path.read_text(encoding="utf-8"))
        built = host.build(json.loads((ROOT / "gtm" / "container.json").read_text(encoding="utf-8")))
        same_file = prod == built
        print("[%s] קובץ הייבוא הוא מה שהסקריפט בונה מהייצוא" % ("תפס " if same_file else "החמיץ"))
        failures += 0 if same_file else 1

        cv = prod["containerVersion"]
        block_ids = [str(next(t["triggerId"] for t in cv["trigger"] if t["name"] == name))
                     for name, _kind in host.BLOCK_SPECS]
        covered = all(all(bid in [str(x) for x in (tag.get("blockingTriggerId") or [])] for bid in block_ids)
                      for tag in cv["tag"])
        export_names = {t["name"] for t in json.loads((ROOT / "gtm" / "container.json").read_text(encoding="utf-8"))["containerVersion"]["tag"]}
        import_names = {t["name"] for t in cv["tag"]}
        kept = export_names <= import_names and import_names - export_names <= {host.ENGAGED_TAG}
        engaged = next(t for t in cv["tag"] if t["name"] == host.ENGAGED_TAG)
        params = chk.event_param_names(engaged)
        fired = any(str(engaged.get("firingTriggerId", [None])[0]) == str(t["triggerId"])
                    and chk.ce_event_name(t) == "engaged_10s"
                    for t in cv["trigger"])
        host_ok = all(host.same_filter(t.get("filter"), host.host_filter()) for t in cv["trigger"] if t["name"].startswith("BLOCK — not production host"))
        problems, _info = run(prod)
        clean = not problems
        print("[%s] כל תגית בייבוא חסומה מחוץ לאתר החי" % ("תפס " if covered else "החמיץ"))
        print("[%s] לא נשמטה תגית מהייצוא, ולא נוספה תגית מלבד engaged_10s" % ("תפס " if kept else "החמיץ"))
        print("[%s] engaged_10s שולח page_path בלבד ונורה מהטריגר שלו" % (
            "תפס " if params == ["page_path"] and fired and not any(chk.is_pii(n) for n in params) else "החמיץ"))
        print("[%s] תנאי המארח הוא התאמה שלילית ומדויקת" % ("תפס " if host_ok else "החמיץ"))
        print("[%s] ההצלבה על קובץ הייבוא ירוקה%s" % (
            "תפס " if clean else "החמיץ",
            "" if clean else "\n        " + problems[0].splitlines()[0]))
        failures += 0 if covered and kept and params == ["page_path"] and fired and host_ok and clean else 1

        import re as _re
        pat = _re.compile(host.HOST_RE, _re.IGNORECASE)
        samples = (
            ("shuknadlan.co.il", True),
            ("www.shuknadlan.co.il", True),
            ("WWW.ShukNadlan.co.il", True),
            ("deploy-preview-12--shuknadlan.netlify.app", False),
            ("shuknadlan.netlify.app", False),
            ("localhost", False),
            ("notshuknadlan.co.il", False),
            ("shuknadlan.co.il.evil.com", False),
            ("evil.shuknadlan.co.il", False),
        )
        hosts_ok = all(bool(pat.fullmatch(h)) is want for h, want in samples)
        print("[%s] הרשימה הסגורה של המארחים" % ("תפס " if hosts_ok else "החמיץ"))
        failures += 0 if hosts_ok else 1

    print()
    if failures:
        print("✗ %d מקרים לא נתפסו." % failures)
        return 1
    print("✓ כל %d המקרים התנהגו כצפוי." % (len(cases) + len(imports) + 1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
