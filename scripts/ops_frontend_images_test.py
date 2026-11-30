#!/usr/bin/env python3
"""הבדיקה של הבדיקה: ‏`heavy_image` ו-`eager_images`.

‏30.11.2026, ‏24 ממצאים שמדדו דבר אחר ממה שהכותרת טוענת:

1. **‏"תמונה כבדה"** על 22 קריאייטיבים של קמפיינים ב-`assets/ads/`, שאף דף
   אינו מצהיר עליהם - איש אינו מוריד אותם.
2. **‏"תמונות בלי טעינה עצלה: crm.html"**, ‏17 מתוך 22: ‏12 עותקים של אותו
   לוגו, שלוש תגיות בלי `src` ואווטאר. הבדיקה ספרה תגיות ולא הורדות.

    python3 scripts/ops_frontend_images_test.py
"""

from __future__ import annotations

import sys
import tempfile
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ops_agent.config import Settings  # noqa: E402
from ops_agent.probes import frontend  # noqa: E402

failed = 0


def check(name, ok, detail=""):
    global failed
    print(("✓ " if ok else "✗ ") + name + (("\n    " + str(detail)) if not ok and detail else ""))
    failed += 0 if ok else 1


def site(files: dict) -> types.SimpleNamespace:
    root = Path(tempfile.mkdtemp())
    for name, body in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(body, int):
            path.write_bytes(b"\0" * body * 1024)
        else:
            path.write_text(body, encoding="utf-8")
    return types.SimpleNamespace(root=root, settings=Settings(), count=lambda: None)


def heavy(files):
    return sorted(f.subject for f in frontend._assets(site(files))
                  if f.code == "heavy_image")


def eager(html):
    return list(frontend._lazy_images(site({"page.html": html})))


# ---------------------------------------------------------------- heavy_image

BIG = Settings().thresholds.image_kb_warn + 50

check("תמונה כבדה שדף מצהיר עליה - ממצא",
      heavy({"assets/hero.webp": BIG,
             "index.html": '<img src="/assets/hero.webp">'}) == ["assets/hero.webp"])
check("תמונה כבדה שרק קובץ JS מצהיר עליה - ממצא",
      heavy({"assets/hero.webp": BIG,
             "assets/home.js": 'var h = "assets/hero.webp";'}) == ["assets/hero.webp"])
check("תמונה כבדה שרק פונקציית edge מצהירה עליה - ממצא",
      heavy({"assets/og.png": BIG,
             "netlify/edge-functions/og-tags.ts": 'const d = "/assets/og.png";'})
      == ["assets/og.png"])
check("קריאייטיב של קמפיין שאיש אינו מצהיר עליו - שקט",
      heavy({"assets/ads/2026-10/concept_k_4x5.png": BIG,
             "index.html": "<p>שלום</p>"}) == [])
check("אותו שם קובץ בתיקייה אחרת אינו הצהרה - שקט",
      heavy({"assets/ads/2026-10/hero.png": BIG,
             "index.html": '<img src="/assets/hero.png">'}) == [])
check("כתובת שנבנית בזמן ריצה: התיקייה מוזכרת, שם הקובץ לא - ממצא",
      heavy({"assets/covers/haifa.webp": BIG,
             "assets/home.js": "img.src = '/assets/covers/' + slug + '.webp';"})
      == ["assets/covers/haifa.webp"])
check("תמונה בשורש assets שאיש אינו מצהיר עליה - שקט",
      heavy({"assets/old-hero.png": BIG,
             "index.html": '<img src="/assets/my-old-hero.png.bak">'}) == [])
check("תמונה קלה - שקט גם כשהיא בדף",
      heavy({"assets/small.png": 20,
             "index.html": '<img src="/assets/small.png">'}) == [])

# ---------------------------------------------------------------- eager_images

logo = '<img class="logo-img" src="assets/logo.svg" alt="">'
crm = logo * 12 + '<img id="a" alt="" hidden>' * 3 \
    + '<img src="/assets/avatar.webp" width="40">' * 2 \
    + '<img src="assets/badge.png" loading="lazy">' * 2
check("crm.html של 30.11.2026: ‏12 עותקי לוגו ותגיות בלי src - שקט",
      eager(crm) == [], eager(crm))

check("data-src אינו src: תמונה שה-JS ממלא אינה הורדה",
      eager("".join('<img data-src="/p/%d.jpg">' % i for i in range(14))) == [])

listing = "".join('<img src="/p/%d.jpg">' % i for i in range(14))
got = eager(listing)
check("דף רשימה עם 14 תמונות שונות בלי lazy - ממצא", len(got) == 1)
check("המדד והפירוט סופרים תמונות שונות",
      got and got[0].metric == 14 and "14 מתוך 14" in got[0].detail)

lazy = "".join('<img src="/p/%d.jpg" loading="lazy">' % i for i in range(14))
check("אותו דף עם lazy - שקט", eager(lazy) == [])

mixed = '<img src="/p/x.jpg" loading="lazy">' + '<img src="/p/x.jpg">' \
    + "".join('<img src="/p/%d.jpg">' % i for i in range(12))
got = eager(mixed)
check("אותה תמונה פעם עם lazy ופעם בלי - נספרת כלא עצלה",
      got and got[0].metric == 13, got and got[0].metric)

print("\n" + ("✗ %d נכשלו" % failed if failed else "✓ heavy_image ו-eager_images סופרות הורדות"))
sys.exit(1 if failed else 0)
