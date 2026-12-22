#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""פונקציה שהייתה security definer לא חוזרת בשקט ל-invoker.

‏`create or replace function` מחליף את כל ההגדרה, כולל `security definer`.
פונקציה שקיבלה definer בשורת `alter function ... security definer` נפרדת,
ואחר כך הועתקה כלשונה במיגרציה חדשה (גוף עם `security invoker`, או בלי
שום הצהרה, שהיא invoker), חוזרת ל-invoker. ה-md5 של הגוף תואם, המיגרציה
עוברת, והכשל מופיע רק אצל המשתמש/ת: 20280521090000 החזירה את
agent_reminder_findings ל-invoker, ו"תזכורות וטיפים" ב-CRM נפל ב-permission
denied לכל סוכן/ת עד 20280521120000 (22.12.2026).

הכלל: פונקציה שהייתה definer לפני קובץ מיגרציה, ונוצרה בו מחדש כ-invoker,
נחסמת - אלא אם מיגרציה מאוחרת יותר (או אותו קובץ) החזירה אותה ל-definer, כמו
‏20280521120000. מעבר מכוון ל-invoker מסומן בהערה באותו קובץ:

    -- function-security: public.<שם> invoker

הבדיקה קוראת קבצים בלבד. החתימה היא שם וסוגי הארגומנטים (בלי OUT),
ופונקציה בחתימה שאינה מזוהה נבדקת לפי השם כשיש רק אחת כזו.
"""
import os
import re
import sys

TYPE_ALIASES = {
    "int": "integer", "int4": "integer", "int8": "bigint", "int2": "smallint",
    "bool": "boolean", "float8": "double precision", "float4": "real",
    "timestamptz": "timestamp with time zone", "timetz": "time with time zone",
    "time": "time without time zone", "timestamp": "timestamp without time zone",
    "varchar": "character varying", "char": "character", "decimal": "numeric",
}
# מילה ראשונה שהיא תחילת סוג ולא שם פרמטר
TYPE_STARTS = {"double", "timestamp", "time", "character", "bit", "interval"}
MODES = {"in", "out", "inout", "variadic"}
OPT_OUT = re.compile(r"--\s*function-security:\s*(?:public\.)?([a-z_0-9]+)\s+invoker", re.I)


def strip_sql(src):
    """מסיר הערות, ומחליף גוף במרכאות דולר ומחרוזות ב-placeholder."""
    out, i, n = [], 0, len(src)
    while i < n:
        c = src[i]
        if src.startswith("--", i):
            j = src.find("\n", i)
            i = n if j < 0 else j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = n if j < 0 else j + 2
        elif c == "'":
            j = i + 1
            while j < n:
                if src[j] == "'" and src[j + 1:j + 2] == "'":
                    j += 2
                elif src[j] == "'":
                    break
                else:
                    j += 1
            out.append("''")
            i = j + 1
        elif c == "$":
            m = re.match(r"\$([A-Za-z_][A-Za-z_0-9]*)?\$", src[i:])
            if m:
                tag = m.group(0)
                j = src.find(tag, i + len(tag))
                out.append(" $BODY$ ")
                i = n if j < 0 else j + len(tag)
            else:
                out.append(c)
                i += 1
        else:
            out.append(c)
            i += 1
    return "".join(out)


def split_args(s):
    parts, depth, cur = [], 0, []
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    if "".join(cur).strip():
        parts.append("".join(cur))
    return parts


def norm_type(t):
    t = re.sub(r"\s+", " ", t.strip().lower()).replace("public.", "")
    t = re.sub(r"\(.*?\)", "", t).strip()
    arr = t.endswith("[]")
    t = t[:-2].strip() if arr else t
    t = TYPE_ALIASES.get(t, t)
    return t + ("[]" if arr else "")


def arg_types(argstr, named):
    types = []
    for a in split_args(argstr):
        a = re.split(r"\s+default\s+|\s*=\s*", a.strip(), maxsplit=1, flags=re.I)[0]
        toks = a.split()
        if not toks:
            continue
        mode = toks[0].lower() if toks[0].lower() in MODES else None
        if mode:
            toks = toks[1:]
        if mode == "out":
            continue
        if named and len(toks) >= 2 and toks[0].lower() not in TYPE_STARTS:
            toks = toks[1:]
        types.append(norm_type(" ".join(toks)))
    return tuple(types)


def paren_body(s, start):
    """s[start] == '('; מחזיר את מה שבין הסוגריים ואת המיקום שאחריהם."""
    depth = 0
    for j in range(start, len(s)):
        if s[j] == "(":
            depth += 1
        elif s[j] == ")":
            depth -= 1
            if depth == 0:
                return s[start + 1:j], j + 1
    return s[start + 1:], len(s)


CREATE = re.compile(r"\bcreate\s+(?:or\s+replace\s+)?function\s+(?:public\.)?\"?([a-z_0-9]+)\"?\s*\(", re.I)
ALTER = re.compile(r"\balter\s+function\s+(?:public\.)?\"?([a-z_0-9]+)\"?\s*\(", re.I)
SEC = re.compile(r"\bsecurity\s+(definer|invoker)\b", re.I)


def events(code):
    """(kind, name, types, definer) לכל create/alter function, בסדר הקובץ."""
    for stmt in code.split(";"):
        m = CREATE.search(stmt)
        if m and not re.search(r"\bcreate\s+(?:or\s+replace\s+)?function\s+(?!public\.)[a-z_]+\.", stmt[m.start():m.end()], re.I):
            args, _ = paren_body(stmt, m.end() - 1)
            sec = SEC.search(stmt[m.end():])
            yield "create", m.group(1).lower(), arg_types(args, True), bool(sec and sec.group(1).lower() == "definer")
            continue
        m = ALTER.search(stmt)
        if m:
            args, end = paren_body(stmt, m.end() - 1)
            sec = SEC.search(stmt[end:])
            if sec:
                yield "alter", m.group(1).lower(), arg_types(args, False), sec.group(1).lower() == "definer"


def main(root=None):
    root = root or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    mig = os.path.join(root, "supabase", "migrations")
    files = sorted(f for f in os.listdir(mig) if f.endswith(".sql"))
    state = {}      # (name, types) -> definer
    regressed = {}  # key -> הקובץ האחרון שהחזיר אותה ל-invoker
    for f in files:
        raw = open(os.path.join(mig, f), encoding="utf-8").read()
        allowed = {m.group(1).lower() for m in OPT_OUT.finditer(raw)}
        before = dict(state)
        created = set()
        for kind, name, types, definer in events(strip_sql(raw)):
            key = (name, types)
            if key not in state and kind == "alter":
                same = [k for k in state if k[0] == name]
                if len(same) == 1:
                    key = same[0]
            state[key] = definer
            if kind == "create":
                created.add(key)
        for key in sorted(created):
            if before.get(key) and not state[key] and key[0] not in allowed:
                regressed[key] = f
    problems = [(f, key) for key, f in regressed.items() if not state[key]]
    if problems:
        print("✗ פונקציה שהייתה security definer חזרה ל-invoker במיגרציה שהגדירה אותה מחדש")
        for f, (name, types) in problems:
            print(f"  {f}: public.{name}({', '.join(types)})")
        print("  ‏create or replace מחליף גם את security definer, שאינו בגוף אם נוסף ב-alter function.")
        print("  הוסיפו בסוף הקובץ: alter function public.<שם>(<סוגים>) security definer;")
        print("  ומעבר מכוון ל-invoker: -- function-security: public.<שם> invoker")
        return 1
    n_def = sum(1 for v in state.values() if v)
    print(f"✓ {len(files)} מיגרציות, {n_def} פונקציות security definer: אף פונקציה שהייתה security definer לא חזרה ל-invoker בלי סימון.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
