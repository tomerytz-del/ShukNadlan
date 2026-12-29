#!/usr/bin/env python3
"""בונה קובץ ייבוא ל-GTM: כל תגית נחסמת מחוץ ל-shuknadlan.co.il.

המכולה החיה אינה מתעדכנת מהריפו. אין workflow שדוחף את
gtm/container.json ל-GTM (gtm/README.md). הסקריפט כותב קובץ ייבוא
שתומר מייבא ב-Merge. הוא לא עורך את הייצוא שבריפו.

למה שלושה טריגרים חוסמים ולא אחד: חריג ב-GTM נבדק באותו אירוע שבו
הטריגר היורה נדלק. תגית ה-Google (Initialization), הפיקסל (All Pages)
ותגיות האירוע (CUSTOM_EVENT) לא נחסמות כולן מטריגר אחד מסוג אחר.
שלושתם נושאים את אותו תנאי מארח, ועל shuknadlan.co.il אף אחד מהם לא
נדלק, ולכן האתר החי לא משתנה.

    python3 scripts/gtm_production_host.py
    python3 scripts/gtm_production_host.py --input export.json --output out.json
    python3 scripts/gtm_production_host.py --check
"""

from __future__ import annotations

import argparse
import json
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_EXPORT = ROOT / "gtm" / "container.json"
DEFAULT_OUTPUT = ROOT / "docs" / "gtm-production-host-import.json"

# מארח מדויק, לא "מכיל": notshuknadlan.co.il ו-shuknadlan.co.il.evil.com נחסמים.
HOST_RE = r"^(www\.)?shuknadlan\.co\.il$"

# השם הראשון הוא הטריגר של אירועי dataLayer (כולל gtm.js ו-gtm.init, כי
# .* תופס גם אותם). השניים הנוספים מכסים את המקרה שבו חריג מסוג
# CUSTOM_EVENT לא נספר על Initialization או על All Pages.
BLOCK_SPECS = (
    ("BLOCK — not production host", "CUSTOM_EVENT"),
    ("BLOCK — not production host pageview", "PAGEVIEW"),
    ("BLOCK — not production host init", "INIT"),
)

ENGAGED_EVENT = "engaged_10s"
ENGAGED_TAG = "GA4 — engaged_10s"
ENGAGED_TRIGGER = "CE — engaged_10s"
ENGAGED_VAR = "DLV - page_path"


def host_filter() -> list[dict]:
    """הטריגר נדלק כש-Page Hostname אינו אחד משני המארחים של האתר החי."""
    return [{
        "type": "MATCH_REGEX",
        "parameter": [
            {"type": "TEMPLATE", "key": "arg0", "value": "{{Page Hostname}}"},
            {"type": "TEMPLATE", "key": "arg1", "value": HOST_RE},
            {"type": "BOOLEAN", "key": "negate", "value": "true"},
            {"type": "BOOLEAN", "key": "ignore_case", "value": "true"},
        ],
    }]


def same_filter(a: list[dict] | None, b: list[dict] | None) -> bool:
    """השוואה בלי סדר הפרמטרים: GTM מחזיר אותם בייצוא בסדר משלו."""
    def norm(filters):
        return [(f.get("type"), sorted(json.dumps(p, sort_keys=True) for p in f.get("parameter") or []))
                for f in filters or []]
    return norm(a) == norm(b)


def block_trigger(trigger_id: str, name: str, kind: str,
                  account_id: str, container_id: str) -> dict:
    item = {
        "accountId": account_id,
        "containerId": container_id,
        "triggerId": trigger_id,
        "name": name,
        "type": kind,
        "notes": (
            "חוסם את התגית כשהדף אינו על shuknadlan.co.il או www.shuknadlan.co.il "
            "(תצוגת Netlify, localhost). על האתר החי התנאי שקרי והתגית נורית כרגיל."
        ),
        "filter": host_filter(),
        "fingerprint": "0",
    }
    if kind == "CUSTOM_EVENT":
        item["customEventFilter"] = [{
            "type": "MATCH_REGEX",
            "parameter": [
                {"type": "TEMPLATE", "key": "arg0", "value": "{{_event}}"},
                {"type": "TEMPLATE", "key": "arg1", "value": ".*"},
            ],
        }]
    return item


def comparable_trigger(item: dict) -> dict:
    """מה שחייב להיות זהה בין קובץ הייבוא המלא לייבוא הקמפיינים."""
    out = {
        "name": item.get("name"),
        "type": item.get("type"),
        "filter": item.get("filter"),
    }
    if item.get("customEventFilter"):
        out["customEventFilter"] = item["customEventFilter"]
    return out


def _used_ids(cv: dict) -> set[int]:
    used = set()
    for kind, key in (("tag", "tagId"), ("trigger", "triggerId"), ("variable", "variableId")):
        for item in cv.get(kind) or []:
            raw = str(item.get(key) or "")
            if raw.isdigit():
                used.add(int(raw))
    return used


def _alloc(used: set[int]) -> str:
    n = 99001
    while n in used:
        n += 1
    used.add(n)
    return str(n)


def _by_name(items: list[dict]) -> dict[str, dict]:
    return {item.get("name"): item for item in items}


def _dlv(variable_id: str, account_id: str, container_id: str) -> dict:
    return {
        "accountId": account_id,
        "containerId": container_id,
        "variableId": variable_id,
        "name": ENGAGED_VAR,
        "type": "v",
        "parameter": [
            {"type": "INTEGER", "key": "dataLayerVersion", "value": "2"},
            {"type": "BOOLEAN", "key": "setDefaultValue", "value": "false"},
            {"type": "TEMPLATE", "key": "name", "value": "page_path"},
        ],
        "fingerprint": "0",
        "formatValue": {},
    }


def _engaged_trigger(trigger_id: str, account_id: str, container_id: str) -> dict:
    return {
        "accountId": account_id,
        "containerId": container_id,
        "triggerId": trigger_id,
        "name": ENGAGED_TRIGGER,
        "type": "CUSTOM_EVENT",
        "notes": "10 שניות מצטברות שהדף גלוי. הקוד דוחף רק מ-/agency-signup.",
        "customEventFilter": [{
            "type": "EQUALS",
            "parameter": [
                {"type": "TEMPLATE", "key": "arg0", "value": "{{_event}}"},
                {"type": "TEMPLATE", "key": "arg1", "value": ENGAGED_EVENT},
            ],
        }],
        "fingerprint": "0",
    }


def _engaged_tag(tag_id: str, firing_id: str, block_ids: list[str],
                 account_id: str, container_id: str) -> dict:
    return {
        "accountId": account_id,
        "containerId": container_id,
        "tagId": tag_id,
        "name": ENGAGED_TAG,
        "type": "gaawe",
        "notes": (
            "פעם אחת אחרי 10 שניות גלויות. פרמטר page_path בלבד, בלי שאילתה "
            "ובלי שם, טלפון או אימייל. נחסם מחוץ לאתר החי כמו שאר התגיות."
        ),
        "parameter": [
            {"type": "BOOLEAN", "key": "sendEcommerceData", "value": "false"},
            {
                "type": "LIST",
                "key": "eventSettingsTable",
                "list": [{
                    "type": "MAP",
                    "map": [
                        {"type": "TEMPLATE", "key": "parameter", "value": "page_path"},
                        {"type": "TEMPLATE", "key": "parameterValue", "value": "{{%s}}" % ENGAGED_VAR},
                    ],
                }],
            },
            {"type": "TEMPLATE", "key": "eventName", "value": ENGAGED_EVENT},
            {"type": "TEMPLATE", "key": "measurementIdOverride", "value": "G-40ZLLXSRFY"},
        ],
        "firingTriggerId": [firing_id],
        "blockingTriggerId": list(block_ids),
        "fingerprint": "0",
        "tagFiringOption": "ONCE_PER_EVENT",
        "monitoringMetadata": {"type": "MAP"},
        "consentSettings": {"consentStatus": "NOT_SET"},
    }


def _attach(tag: dict, block_ids: list[str]) -> None:
    current = [str(x) for x in (tag.get("blockingTriggerId") or [])]
    for bid in block_ids:
        if bid not in current:
            current.append(bid)
    tag["blockingTriggerId"] = current


def build(export: dict) -> dict:
    """עותק של הייצוא, בלי לשנות את קובץ המקור, עם החסימה ו-engaged_10s."""
    data = deepcopy(export)
    cv = data["containerVersion"]
    account = str((cv.get("container") or {}).get("accountId") or "0")
    container = str((cv.get("container") or {}).get("containerId") or "0")
    used = _used_ids(cv)
    triggers = cv.setdefault("trigger", [])
    tags = cv.setdefault("tag", [])
    variables = cv.setdefault("variable", [])
    by_trigger = _by_name(triggers)

    block_ids = []
    for name, kind in BLOCK_SPECS:
        existing = by_trigger.get(name)
        if existing is None:
            existing = block_trigger(_alloc(used), name, kind, account, container)
            triggers.append(existing)
            by_trigger[name] = existing
        elif existing.get("type") != kind or not same_filter(existing.get("filter"), host_filter()):
            raise SystemExit("טריגר קיים בשם %s אבל התנאי שלו שונה" % name)
        block_ids.append(str(existing["triggerId"]))

    by_var = _by_name(variables)
    if ENGAGED_VAR not in by_var:
        variables.append(_dlv(_alloc(used), account, container))

    engaged_tr = by_trigger.get(ENGAGED_TRIGGER)
    if engaged_tr is None:
        engaged_tr = _engaged_trigger(_alloc(used), account, container)
        triggers.append(engaged_tr)
    firing_id = str(engaged_tr["triggerId"])

    if ENGAGED_TAG not in _by_name(tags):
        tags.append(_engaged_tag(_alloc(used), firing_id, block_ids, account, container))

    for tag in tags:
        _attach(tag, block_ids)

    cv["name"] = "ייבוא: תגיות רק על shuknadlan.co.il, ו-engaged_10s"
    cv["description"] = (
        "מבוסס על הייצוא שבקובץ הקלט. "
        "מוסיף שלושה טריגרים חוסמים כשהמארח אינו shuknadlan.co.il או "
        "www.shuknadlan.co.il, על כל תגית, ואת GA4 engaged_10s. "
        "ייבוא: Workspace חדש, Merge, Overwrite בהתנגשות. "
        "אם הגרסה שפורסמה חדשה מהקלט, מייצאים אותה ומריצים את הסקריפט עליה, "
        "ולא מייבאים עותק ישן."
    )
    return data


def dumps(data: dict) -> str:
    return json.dumps(data, ensure_ascii=False, indent=4) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="קובץ ייבוא GTM לחסימת מארחים שאינם האתר החי")
    parser.add_argument("--input", type=Path, default=DEFAULT_EXPORT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--check", action="store_true",
                        help="יוצא 1 אם הקובץ שב-output אינו מה שהסקריפט בונה מה-input")
    args = parser.parse_args(argv)
    export = json.loads(args.input.read_text(encoding="utf-8"))
    text = dumps(build(export))
    if args.check:
        current = args.output.read_text(encoding="utf-8") if args.output.exists() else ""
        if current != text:
            print("✗ %s אינו תואם את הפלט של הסקריפט על %s" % (args.output, args.input))
            print("  מריצים: python3 scripts/gtm_production_host.py")
            return 1
        print("✓ %s תואם את הייצוא" % args.output)
        return 0
    args.output.write_text(text, encoding="utf-8")
    print("✓ נכתב %s" % args.output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
