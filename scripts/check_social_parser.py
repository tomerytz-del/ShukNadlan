#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""socialParseFacebook זהה בכל הקבצים שמחזיקים עותק שלה (FILES).

הפונקציה מפענחת את שדה הפייסבוק לתיוג (docs/social-tagging.md) ודוחה קישור
שיתוף, קבוצה ודף הבית. עד 14.12.2026 היה לה עותק גם ב-agency-signup.html;
שדות הרשתות ירדו מההרשמה, ועכשיו היא רק ב-assets/crm.js. הבדיקה נשארת כדי
שעותק חדש (דף שאינו טוען את crm.js) ייכנס ל-FILES ולא יתפצל בשקט: עותק
שנשכח מאחור אינו שובר כלום - דף אחד פשוט מקבל קישור שהשני דוחה.

    python3 scripts/check_social_parser.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BEGIN = "function socialParseFacebook(v){"
END = "return { url: 'https://www.facebook.com/' + name };"
FILES = ("assets/crm.js",)


def block(name):
    text = open(os.path.join(ROOT, name), encoding="utf-8").read()
    a = text.find(BEGIN)
    b = text.find(END, a)
    if a < 0 or b < 0 or text.count(BEGIN) != 1:
        return None
    return text[a:b]


def main():
    blocks = [block(f) for f in FILES]
    for name, got in zip(FILES, blocks):
        if got is None:
            print("✗ לא נמצאה socialParseFacebook (פעם אחת בדיוק) ב-%s." % name)
            return 1
    # עותק בקובץ שאינו ב-FILES: דף HTML בשורש או מודול ב-assets
    for d in (ROOT, os.path.join(ROOT, "assets")):
        for f in sorted(os.listdir(d)):
            rel = os.path.relpath(os.path.join(d, f), ROOT)
            if rel in FILES or not f.endswith((".html", ".js")):
                continue
            if BEGIN in open(os.path.join(d, f), encoding="utf-8").read():
                print("✗ עותק של socialParseFacebook ב-%s, שאינו ב-FILES. הוסיפו אותו ל-FILES." % rel)
                return 1
    first = blocks[0]
    for name, got in zip(FILES[1:], blocks[1:]):
        if got != first:
            a, b = first.splitlines(), got.splitlines()
            i = next((n for n, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
            print("✗ socialParseFacebook שונה בין %s ל-%s (שורה %d בפונקציה):" % (FILES[0], name, i + 1))
            for fn, lines in ((FILES[0], a), (name, b)):
                print("  %s: %s" % (fn, lines[i] if i < len(lines) else "(סוף)"))
            print("  שינוי בפונקציה נעשה בכל העותקים, באותו PR.")
            return 1
    print("✓ socialParseFacebook: %s." % ", ".join(FILES))
    return 0


if __name__ == "__main__":
    sys.exit(main())
