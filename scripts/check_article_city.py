#!/usr/bin/env python3
"""כל קורא של articles_public מחליף את {עיר} - או שהוא ברשימת הפטורים, עם הסיבה.

כתבה כללית נשמרת עם {עיר} במקום שם העיר, וכל שוק מציג אותה עם שם העיר שלו
(‏ShukMarkets.cityText ב-assets/markets.js, ‏docs/articles.md). קורא חדש של
הכתבות - דף, רצועה, פונקציית edge - שמציג את הכותרת בלי ההחלפה נראה תקין לגמרי
בכל כתבה רגילה, ומציג "{עיר}" כמו שהוא בכתבה הכללית הראשונה שתגיע אליו. לכן
הבדיקה כאן ולא בזיכרון.

מה נחשב "מחליף": קריאה ל-cityArticle (השורה) או ל-cityText (שדה בודד). התבנית {עיר} לבדה אינה מספיקה - היא מופיעה
גם בהערות, וכך קובץ שאינו מחליף כלום עבר את הגרסה הראשונה של הבדיקה.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# קבצים שקוראים את articles_public ואינם מציגים טקסט של כתבה.
EXEMPT = {
    "assets/market-strips.js": "סינון לפי שוק בלבד; המציגים (home.js, articles.html) מחליפים",
    "assets/neighborhood.js": "הכותרת משמשת רק להתאמת מדריך לשכונה, ולא מוצגת",
    "netlify/edge-functions/neighborhood-page.ts": "אותה התאמה בשרת, בלי הכותרת בדף",
    "netlify/edge-functions/sitemap.ts": "כתובות ותאריכים בלבד",
}

HANDLES = re.compile(r"\bcity(?:Text|Article)\(")


def candidates() -> list[Path]:
    files = list(ROOT.glob("*.html")) + list((ROOT / "assets").glob("*.js"))
    files += list((ROOT / "netlify" / "edge-functions").rglob("*.ts"))
    return sorted(files)


def main() -> int:
    problems: list[str] = []
    seen_exempt: set[str] = set()
    for f in candidates():
        rel = f.relative_to(ROOT).as_posix()
        text = f.read_text(encoding="utf-8", errors="replace")
        if "articles_public" not in text:
            continue
        if rel in EXEMPT:
            seen_exempt.add(rel)
            continue
        if not HANDLES.search(text):
            problems.append(rel)
    stale = sorted(set(EXEMPT) - seen_exempt)

    if problems:
        print("✗ קוראים את articles_public בלי להחליף את {עיר}:")
        for p in problems:
            print("  - " + p)
        print("  הטקסט של כתבה כללית יוצג שם כ-\"{עיר}\". העבירו את הכותרת, כותרת המשנה")
        print("  והגוף דרך ShukMarkets.cityText(text, market) (assets/markets.js), או -")
        print("  אם הקובץ אינו מציג טקסט של כתבה - הוסיפו אותו ל-EXEMPT עם הסיבה.")
    if stale:
        print("✗ ברשימת הפטורים ואינם קוראים עוד את articles_public (או שאינם קיימים):")
        for p in stale:
            print("  - " + p)
    if problems or stale:
        return 1
    print("✓ כל מי שמציג כתבות מחליף את {עיר} בשם העיר של השוק.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
