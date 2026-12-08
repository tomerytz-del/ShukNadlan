#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""socialParseFacebook זהה ב-assets/crm.js וב-agency-signup.html.

הפונקציה מפענחת את שדה הפייסבוק לתיוג (docs/social-tagging.md) ודוחה קישור
שיתוף, קבוצה ודף הבית. היא משוכפלת בכוונה: דף ההרשמה אינו טוען את crm.js.
עותק שנשכח מאחור אינו שובר כלום - ההרשמה פשוט מקבלת קישור שה-CRM דוחה,
או להפך.

    python3 scripts/check_social_parser.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BEGIN = "function socialParseFacebook(v){"
END = "return { url: 'https://www.facebook.com/' + name };"
FILES = ("assets/crm.js", "agency-signup.html")


def block(name):
    text = open(os.path.join(ROOT, name), encoding="utf-8").read()
    a = text.find(BEGIN)
    b = text.find(END, a)
    if a < 0 or b < 0 or text.count(BEGIN) != 1:
        return None
    return text[a:b]


def main():
    one, two = (block(f) for f in FILES)
    for name, got in zip(FILES, (one, two)):
        if got is None:
            print("✗ לא נמצאה socialParseFacebook (פעם אחת בדיוק) ב-%s." % name)
            return 1
    if one != two:
        a, b = one.splitlines(), two.splitlines()
        i = next((n for n, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
        print("✗ socialParseFacebook שונה בין שני הקבצים (שורה %d בפונקציה):" % (i + 1))
        for name, lines in zip(FILES, (a, b)):
            print("  %s: %s" % (name, lines[i] if i < len(lines) else "(סוף)"))
        print("  שינוי בפונקציה נעשה בשני העותקים, באותו PR.")
        return 1
    print("✓ socialParseFacebook זהה ב-%s וב-%s." % FILES)
    return 0


if __name__ == "__main__":
    sys.exit(main())
