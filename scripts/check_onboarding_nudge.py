#!/usr/bin/env python3
"""
‏הודעת "הצעד הבא" (onboarding_next) ממשיכה את הכרטיס, ולא ממציאה סדר משלו.

‏agent_onboarding_nudge במסד בוחרת את הצעד הבא בסדר של ONB_STAGES_NEXT ב-
assets/crm-onboarding.js (השלבים "להופיע באתר" ו"להתחיל לעבוד", בלי הרישיון,
שיש לו תזכורת משלו). סדר שונה לא שובר כלום - הכרטיס אומר "תמונה" והוואטסאפ
אומר "לקוח/ה", והסוכן/ת לא יודע/ת למי להאמין. הבדיקה משווה את שני הסדרים,
מול הגרסה האחרונה של הפונקציה במיגרציות. docs/agent-reminders.md.
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
JS = ROOT / "assets/crm-onboarding.js"
MIG = ROOT / "supabase/migrations"
SKIP = {"license"}   # license-reminder, לא כאן


def js_order():
    src = JS.read_text(encoding="utf-8")
    m = re.search(r"const ONB_STAGES_NEXT = \[(.*?)\];", src, re.S)
    if not m:
        sys.exit("✗ לא נמצא ONB_STAGES_NEXT ב-assets/crm-onboarding.js")
    out = []
    for key in ("live", "work"):
        st = re.search(r"key:'" + key + r"'.*?steps:\[([^\]]*)\]", m.group(1), re.S)
        if not st:
            sys.exit(f"✗ השלב {key} חסר ב-ONB_STAGES_NEXT")
        out += [s for s in re.findall(r"'([a-z_]+)'", st.group(1)) if s not in SKIP]
    return out


def sql_order():
    files = sorted(p for p in MIG.glob("*.sql")
                   if "create or replace function public.agent_onboarding_nudge(" in p.read_text(encoding="utf-8"))
    if not files:
        sys.exit("✗ agent_onboarding_nudge לא מוגדרת באף מיגרציה")
    src = files[-1].read_text(encoding="utf-8")
    body = src[src.index("create or replace function public.agent_onboarding_nudge("):]
    body = body[:body.index("\n$$;")]
    return files[-1].name, re.findall(r"return query select '([a-z_]+)'::text", body)


def main():
    js = js_order()
    name, sql = sql_order()
    if js != sql:
        print("✗ סדר הצעדים בהודעה היומית שונה מהכרטיס")
        print(f"  assets/crm-onboarding.js (ONB_STAGES_NEXT): {js}")
        print(f"  {name} (agent_onboarding_nudge):     {sql}")
        print("  צעד חדש בכרטיס נכנס גם לפונקציה במסד, באותו מקום (מיגרציה חדשה).")
        return 1
    print(f"✓ ההודעה היומית והכרטיס באותו סדר: {', '.join(js)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
