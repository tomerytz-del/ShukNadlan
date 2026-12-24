#!/usr/bin/env python3
"""חוסם קריאה גולמית של `user.email` ב-Edge Functions ככתובת קשר.

`user.email` הוא מזהה כניסה: בחשבון שנפתח עם וואטסאפ זו כתובת פנימית בלי תיבת
דואר (docs/phone-login-proposal.md). חשבונית או הודעת חיוב אליה פשוט לא יגיעו,
בלי שגיאה. הדרך הנכונה: `loginEmail(user)`, ולחשבונית `invoiceEmailFor(db, user)`,
שתיהן מ-_shared/contact-email.ts.

קובץ שבאמת צריך את מזהה הכניסה נרשם ב-IDENTITY עם הסיבה.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "supabase" / "functions"

IDENTITY = {
    "_shared/sole-manager.ts": "רמז לכתובת הכניסה של החשבון הקיים",
    "_shared/contact-email.ts": "העזר עצמו",
    "account-email/index.ts": "בודקת אם הכתובת פנימית",
    "create-own-agency/index.ts": "עוצרת חשבון עם כתובת פנימית לפני השימוש",
    "join-agency/index.ts": "מזהה הזמנה לפי מייל הכניסה, וכתובת פנימית מסוננת",
    "professional-account/index.ts": "מזהה כרטיסייה לפי מייל כניסה מאומת",
}

RAW = re.compile(r"\buser\)?[?!]?\.email\b")
COMMENT = re.compile(r"^\s*(//|\*|/\*)")


def raw_lines(text: str) -> list[int]:
    return [i for i, line in enumerate(text.splitlines(), 1)
            if RAW.search(line) and not COMMENT.match(line)]


def main() -> int:
    # הבדיקה בודקת את עצמה: תבנית שהפסיקה להתאים הייתה עוברת ירוק לתמיד
    assert raw_lines("a: userData.user.email ?? null,\nb: user?.email\n// user.email\nc: agent.email") == [1, 2]

    bad, seen = [], set()
    for f in sorted(ROOT.rglob("*.ts")):
        rel = f.relative_to(ROOT).as_posix()
        lines = raw_lines(f.read_text(encoding="utf-8"))
        if not lines:
            continue
        if rel in IDENTITY:
            seen.add(rel)
            continue
        bad += [f"supabase/functions/{rel}:{n}" for n in lines]
    if bad:
        print("✗ user.email נקרא ככתובת קשר:")
        print("\n".join("  " + b for b in bad))
        print("  כתבו loginEmail(user), ולחשבונית await invoiceEmailFor(supabase, user) (_shared/contact-email.ts),")
        print("  או הוסיפו את הקובץ ל-IDENTITY אם הוא באמת צריך את מזהה הכניסה.")
        return 1
    stale = set(IDENTITY) - seen
    if stale:
        print("✗ ב-IDENTITY קובץ שכבר אינו קורא את user.email: " + ", ".join(sorted(stale)))
        return 1
    print("✓ user.email נקרא רק כמזהה כניסה")
    return 0


if __name__ == "__main__":
    sys.exit(main())
