#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""הבדיקה של check_embed_ambiguity.py נבדקת בעצמה, על מיגרציות וקוד מדומים.

בלי זה, ההרצה על הריפו עוברת ירוק גם אם ה-regex שבור: היום כל ה-embed-ים
בקוד כבר עם רמז, ולכן אין מה לתפוס.
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_embed_ambiguity as c  # noqa: E402

BASE = '''
create table public.agencies (id uuid primary key);
create table public.properties (
  id uuid primary key,
  agency_id uuid references public.agencies(id)
);
'''
JUNCTION = '''
create table if not exists public.property_share_exclusions (
  property_id uuid not null references public.properties(id),
  agency_id uuid not null references public.agencies(id),
  primary key (property_id, agency_id)
);
'''
JUNCTION_NO_PK = '''
create table public.logs (
  id uuid primary key,
  property_id uuid references public.properties(id),
  agency_id uuid references public.agencies(id)
);
'''
SECOND_FK = "alter table public.properties add column owner_agency_id uuid references public.agencies(id);"
ALTER_FK = ("alter table public.properties add constraint p2 foreign key (owner_agency_id) "
            "references public.agencies(id);")

CODE_BAD = "sb.from('properties').select('*, agencies(name)')"
CODE_HINT = "sb.from('properties').select('*, agencies!properties_agency_id_fkey(name)')"
CODE_OTHER = "sb.from('improvement_suggestions').select('id, agencies(name)')"
CODE_NESTED = "sb.from('properties').select('id, owners(name, agencies(name))')"
CODE_URL = "url + '/rest/v1/properties?select=id,agencies(name)'"
CODE_CONST = "const SEL = 'id, agencies(name)';"
CODE_MARKED = "const SEL = 'id, agencies(name)'; // embed-ok"
CODE_COMMENT = "// ‏(agencies(name)) לא ב-embed\nsb.from('properties').select('id')"
CODE_IN_CALL = "run(sb.from('properties').select('*, agencies(name)'))"
CODE_SQL = "create table x as select * from agencies(1)"

CASES = [
    # (שם, מיגרציות, קוד, מספר ממצאים צפוי)
    ('קשר יחיד - embed בלי רמז מותר', [BASE], CODE_BAD, 0),
    ('טבלת קישור עם PK מורכב הופכת את ה-embed לדו-משמעי', [BASE, JUNCTION], CODE_BAD, 1),
    ('טבלה עם שני FK ובלי PK מורכב אינה טבלת קישור', [BASE, JUNCTION_NO_PK], CODE_BAD, 0),
    ('עמודה שנייה מ-properties ל-agencies', [BASE, SECOND_FK], CODE_BAD, 1),
    ('add constraint foreign key נספר', [BASE, ALTER_FK], CODE_BAD, 1),
    ('embed עם רמז עובר', [BASE, JUNCTION], CODE_HINT, 0),
    ('אב אחר שאינו דו-משמעי עובר', [BASE, JUNCTION], CODE_OTHER, 0),
    ('embed מקונן נבדק מול האב המקונן', [BASE, JUNCTION], CODE_NESTED, 0),
    ('כתובת REST נבדקת לפי הטבלה שב-URL', [BASE, JUNCTION], CODE_URL, 1),
    ('מחרוזת בלי אב ידוע נחסמת', [BASE, JUNCTION], CODE_CONST, 1),
    ('embed-ok על השורה מתיר', [BASE, JUNCTION], CODE_MARKED, 0),
    ('הערה שמזכירה embed אינה נספרת', [BASE, JUNCTION], CODE_COMMENT, 0),
    ('embed בתוך קריאה לפונקציה נבדק', [BASE, JUNCTION], CODE_IN_CALL, 1),
    ('קריאת SQL אינה embed', [BASE, JUNCTION], CODE_SQL, 0),
]


def run():
    fails = 0
    for name, migs, code, want in CASES:
        with tempfile.TemporaryDirectory() as d:
            for i, sql in enumerate(migs):
                open(os.path.join(d, '2%03d.sql' % i), 'w', encoding='utf-8').write(sql)
            pairs = c.ambiguous_pairs(c.parse_migrations(d, baseline=False))
            got = len(c.scan(code, pairs))
        ok = got == want
        fails += not ok
        print('%s %s (צפוי %d, התקבל %d)' % ('✓' if ok else '✗', name, want, got))
    return fails


def baseline_ok():
    """הריפו האמיתי: properties-agencies חייב להיספר דו-משמעי (המקרה של 9.12.2026)."""
    mig = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'supabase', 'migrations')
    pairs = c.ambiguous_pairs(c.parse_migrations(mig))
    ok = ('agencies', 'properties') in pairs
    print('%s properties-agencies דו-משמעי בריפו האמיתי' % ('✓' if ok else '✗'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(1 if (run() + baseline_ok()) else 0)
