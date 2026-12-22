#!/usr/bin/env python3
"""
‏הודעת "הצעד הבא" (onboarding_next) ממשיכה את הכרטיס, ולא ממציאה סדר משלו.

‏agent_onboarding_next_step במסד בוחרת את הצעד הבא בסדר של ONB_STAGES_NEXT ב-
assets/crm-onboarding.js (השלבים "להופיע באתר" ו"להתחיל לעבוד", בלי הרישיון,
שיש לו תזכורת משלו). סדר שונה לא שובר כלום - הכרטיס אומר "תמונה" והוואטסאפ
אומר "לקוח/ה", והסוכן/ת לא יודע/ת למי להאמין. הבדיקה משווה את הסדר, ואת
הקטגוריה שהקישור פותח לכל צעד שיש לו acc בכרטיס, מול הגרסה האחרונה של
הפונקציה במיגרציות. התנאים עצמם אינם נבדקים כאן. docs/agent-reminders.md.
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
JS = ROOT / "assets/crm-onboarding.js"
MIG = ROOT / "supabase/migrations"
SKIP = {"license"}   # license-reminder, לא כאן
FN = "create or replace function public.agent_onboarding_next_step("


def js_accs(src):
    """step → acc מתוך ONB_STEP_DEFS (רק לצעדים שיש להם acc)."""
    return dict(re.findall(r"\n\s+([a-z_]+): \{\s*\n\s*title: '[^']*', min: [^,]+, acc: '(acc[A-Za-z]+)'", src))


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
    return out, js_accs(src)


def sql_order():
    last = None
    for p in sorted(MIG.glob("*.sql")):
        src = p.read_text(encoding="utf-8")
        if FN in src:
            last = (p.name, src)
    if not last:
        sys.exit("✗ agent_onboarding_next_step לא מוגדרת באף מיגרציה")
    name, src = last
    body = src[src.index(FN):]
    body = body[:body.index("\n$$;")]
    case = body[body.index("v_step := case"):body.index("return query")]
    values = body[body.index("from (values"):]
    accs = dict(re.findall(r"\('([a-z_]+)', '[^']*',.*?'(acc[A-Za-z]+)'\)", values, re.S))
    return name, re.findall(r"then '([a-z_]+)'", case), accs


def main():
    js, js_acc = js_order()
    name, sql, sql_acc = sql_order()
    bad = [f"{k}: בכרטיס {v}, במסד {sql_acc.get(k)}" for k, v in js_acc.items()
           if k in js and sql_acc.get(k) != v]
    if bad:
        print("✗ הקישור בהודעה היומית פותח קטגוריה אחרת מהכרטיס")
        for b in bad:
            print("  " + b)
        return 1
    if js != sql:
        print("✗ סדר הצעדים בהודעה היומית שונה מהכרטיס")
        print(f"  assets/crm-onboarding.js (ONB_STAGES_NEXT): {js}")
        print(f"  {name} (agent_onboarding_next_step): {sql}")
        print("  צעד חדש בכרטיס נכנס גם לפונקציה במסד, באותו מקום (מיגרציה חדשה).")
        return 1
    print(f"✓ ההודעה היומית והכרטיס באותו סדר: {', '.join(js)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
