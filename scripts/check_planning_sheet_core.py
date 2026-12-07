#!/usr/bin/env python3
"""
‏ליבת "דף מידע תכנוני" - קוד אחד לדפדפן ולשרת, בשני עותקים זהים.

הדף /plan וה-CRM קוראים את ה-PDF בדפדפן, וגבריאלה קוראת קובץ שנשלח אליה
בוואטסאפ בשרת (‏docs/govmap.md, "זכויות בנייה מדף מידע תכנוני"). שניהם מריצים
את אותו מפענח, והוא קיים פעמיים כי פונקציית Edge אינה יכולה לייבא קובץ מחוץ
ל-‎supabase/functions‎ ו-Netlify אינו מגיש את ‎supabase/‎:

  ‏• ‎assets/planning-sheet-core.js‎ - נטען בדפדפן (זה העותק שעורכים)
  ‏• ‎supabase/functions/_shared/planning-sheet-core.js‎ - העתק שלו

עותק שנשכח מאחור אינו שובר כלום ואינו נראה: אותו דף נותן זכויות אחרות בדף
ובוואטסאפ. לכן הבדיקה חוסמת שני עותקים שאינם זהים בבית.

    python scripts/check_planning_sheet_core.py          # בדיקה
    python scripts/check_planning_sheet_core.py --fix    # העתקה מ-assets לשרת
"""
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "planning-sheet-core.js"
DST = ROOT / "supabase" / "functions" / "_shared" / "planning-sheet-core.js"


def main() -> int:
    if "--fix" in sys.argv:
        shutil.copyfile(SRC, DST)
        print(f"הועתק: {SRC.relative_to(ROOT)} → {DST.relative_to(ROOT)}")
    if not DST.exists() or SRC.read_bytes() != DST.read_bytes():
        print(
            "✗ שני העותקים של ליבת דף המידע התכנוני אינם זהים.\n"
            f"  עורכים את {SRC.relative_to(ROOT)} ומעתיקים:\n"
            "    python scripts/check_planning_sheet_core.py --fix"
        )
        return 1
    print("✓ שני העותקים של ליבת דף המידע התכנוני זהים")
    return 0


if __name__ == "__main__":
    sys.exit(main())
