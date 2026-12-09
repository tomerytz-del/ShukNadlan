#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""embed של PostgREST בלי רמז, בין שתי טבלאות שיש ביניהן יותר מקשר אחד.

## למה הבדיקה הזו קיימת

‏`sb.from('properties').select('*, agencies(name)')` עובד כל עוד יש בין
`properties` ל-`agencies` קשר אחד. ברגע שמיגרציה מוסיפה קשר שני -
מפתח זר נוסף, או **טבלת קישור** כמו `property_share_exclusions
(property_id, agency_id, primary key (property_id, agency_id))` - כל embed
בלי רמז מחזיר `PGRST201` ("more than one relationship was found"). דף
הנכס הציג "הנכס לא נמצא" לכל נכס באתר (9.12.2026), כי המיגרציה עברה ירוק
והשליפה היא שנשברה, בקובץ שה-PR לא נגע בו.

## מה נבדק

1. ‏**מהמיגרציות** נבנה גרף של מפתחות זרים (‏`create table`, ‏`alter table
   ... add constraint / add column ... references`), ולכל זוג טבלאות נספרים
   הקשרים: מפתח זר מכל כיוון, וטבלת קישור (‏primary key שמכיל את שתי עמודות
   המפתח הזר - כך PostgREST מזהה many-to-many). זוג עם יותר מקשר אחד הוא דו-משמעי.
2. ‏**מהקוד** (‏`assets`, דפי HTML, פונקציות Edge) נמצא כל embed בלי `!hint`
   של טבלה דו-משמעית, והטבלה האב שלו נקבעת לפי `.from('x')` שלפניו או לפי
   ה-embed המקונן שבו הוא יושב.
3. ‏embed שאי אפשר לקבוע לו אב (מחרוזת שנבנית במקום אחד ונשלפת במקום אחר)
   נחסם אם **אחת** הטבלאות מכניסה אותו לדו-משמעות. מי שבדק שהאב בטוח
   מסמן `// embed-ok` באותה שורה.

התיקון: `agencies!properties_agency_id_fkey(name)` (שם המפתח הזר).

מגבלות: אין ניתוח של `drop constraint` / `drop table`, ואין מעקב אחרי
SQL דינמי בתוך `do $$`. הראשון נותן אזעקת שווא ולא החמצה.
"""
import os
import re
import sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC_DIRS = ['assets', 'supabase/functions', 'netlify']
SKIP_PARTS = ('node_modules', '_test.', '.test.', '/tests/')
MARK = 'embed-ok'

IDENT = r'"?(?:public"?\."?)?(\w+)"?'


def strip_sql_comments(sql):
    sql = re.sub(r'/\*.*?\*/', ' ', sql, flags=re.S)
    return re.sub(r'--[^\n]*', ' ', sql)


def split_top(body):
    """מפצל גוף של create table לפי פסיקים ברמה העליונה."""
    parts, depth, cur = [], 0, ''
    for ch in body:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(cur)
            cur = ''
        else:
            cur += ch
    parts.append(cur)
    return parts


def cols(s):
    return [c.strip().strip('"').lower() for c in s.split(',') if c.strip()]


# ‏הטבלאות שנוצרו לפני שהמיגרציות נכנסו לריפו (אין להן `create table` כאן), ולכן
# המפתחות הזרים שלהן אינם נראים בקבצים. ללא זה `properties` -> `agencies`
# (‏`properties_agency_id_fkey`) חסר, וה-embed שנשבר ב-9.12.2026 לא היה נתפס.
# נלקח מ-pg_constraint ב-9.12.2026; טבלה חדשה נראית במיגרציות ואינה צריכה לשבת כאן.
# (child, [cols], parent); כפילות עם מה שהמיגרציות מוסיפות נספרת פעם אחת.
BASELINE_FKS = [
    ('agencies', ['city_id'], 'cities'),
    ('agency_members', ['agency_id'], 'agencies'),
    ('agency_members', ['default_city_id'], 'cities'),
    ('agency_members', ['team_id'], 'agency_teams'),
    ('leads', ['agency_id'], 'agencies'),
    ('leads', ['agent_id'], 'agency_members'),
    ('leads', ['neighborhood_id'], 'neighborhoods'),
    ('leads', ['property_id'], 'properties'),
    ('leads', ['referred_by'], 'agency_members'),
    ('leads', ['unlocked_by'], 'agency_members'),
    ('neighborhoods', ['city_id'], 'cities'),
    ('neighborhoods', ['created_by'], 'agency_members'),
    ('notifications', ['agent_id'], 'agency_members'),
    ('notifications', ['related_property_id'], 'properties'),
    ('notifications', ['related_lead_id'], 'leads'),
    ('notifications', ['related_client_id'], 'agent_clients'),
    ('properties', ['agency_id'], 'agencies'),
    ('properties', ['agent_id'], 'agency_members'),
    ('properties', ['building_project_id'], 'building_projects'),
    ('properties', ['city_id'], 'cities'),
    ('properties', ['neighborhood_id'], 'neighborhoods'),
    ('properties', ['referred_by'], 'agency_members'),
    ('reviews', ['agency_id'], 'agencies'),
    ('reviews', ['agent_id'], 'agency_members'),
    ('reviews', ['invite_id'], 'review_invites'),
    ('reviews', ['linked_lead_id'], 'leads'),
    ('rss_leads', ['source_id'], 'rss_sources'),
]
BASELINE_TABLES = ['agencies', 'agency_members', 'leads', 'neighborhoods',
                   'notifications', 'properties', 'reviews', 'rss_leads']


class Graph:
    def __init__(self, baseline=True):
        self.fks = []            # (child, (cols), parent), בלי כפילויות
        self.pks = defaultdict(list)  # table -> [set(cols)]
        if baseline:
            for ch, c, pa in BASELINE_FKS:
                self.add_fk(ch, c, pa)
            for t in BASELINE_TABLES:
                self.pks[t].append({'id'})

    def add_fk(self, child, c, parent):
        edge = (child, tuple(c), parent)
        if edge not in self.fks:
            self.fks.append(edge)

    def pair_count(self, a, b):
        n = sum(1 for ch, _, pa in self.fks if (ch, pa) in ((a, b), (b, a)))
        # טבלת קישור: PK שמכיל את עמודות ה-FK לשני הצדדים
        by_table = defaultdict(list)
        for ch, c, pa in self.fks:
            by_table[ch].append((c, pa))
        for j, edges in by_table.items():
            if j in (a, b):
                continue
            ca = [c for c, pa in edges if pa == a]
            cb = [c for c, pa in edges if pa == b]
            if not ca or not cb:
                continue
            for pk in self.pks.get(j, []):
                if any(set(x) <= pk for x in ca) and any(set(x) <= pk for x in cb):
                    n += 1
                    break
        return n

    def tables(self):
        t = set()
        for ch, _, pa in self.fks:
            t.update((ch, pa))
        return t


def parse_migrations(mig_dir, baseline=True):
    g = Graph(baseline)
    for name in sorted(os.listdir(mig_dir)):
        if not name.endswith('.sql'):
            continue
        sql = strip_sql_comments(open(os.path.join(mig_dir, name), encoding='utf-8').read())
        for m in re.finditer(r'create\s+table\s+(?:if\s+not\s+exists\s+)?' + IDENT + r'\s*\(', sql, re.I):
            table = m.group(1).lower()
            start, depth, i = m.end(), 1, m.end()
            while i < len(sql) and depth:
                depth += (sql[i] == '(') - (sql[i] == ')')
                i += 1
            parse_columns(g, table, sql[start:i - 1])
        for m in re.finditer(r'alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?' + IDENT + r'([^;]*);', sql, re.I):
            table, rest = m.group(1).lower(), m.group(2)
            for fm in re.finditer(r'foreign\s+key\s*\(([^)]*)\)\s*references\s+' + IDENT, rest, re.I):
                g.add_fk(table, cols(fm.group(1)), fm.group(2).lower())
            for cm in re.finditer(r'add\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?[^,]*?references\s+' + IDENT, rest, re.I):
                g.add_fk(table, [cm.group(1).lower()], cm.group(2).lower())
            for pm in re.finditer(r'primary\s+key\s*\(([^)]*)\)', rest, re.I):
                g.pks[table].append(set(cols(pm.group(1))))
    return g


def parse_columns(g, table, body):
    for part in split_top(body):
        p = part.strip()
        fm = re.search(r'foreign\s+key\s*\(([^)]*)\)\s*references\s+' + IDENT, p, re.I)
        if fm:
            g.add_fk(table, cols(fm.group(1)), fm.group(2).lower())
            continue
        pm = re.match(r'(?:constraint\s+\S+\s+)?primary\s+key\s*\(([^)]*)\)', p, re.I)
        if pm:
            g.pks[table].append(set(cols(pm.group(1))))
            continue
        cm = re.match(r'"?(\w+)"?\s', p)
        if not cm or cm.group(1).lower() in ('constraint', 'unique', 'check', 'primary', 'foreign', 'exclude', 'like'):
            continue
        col = cm.group(1).lower()
        rm = re.search(r'references\s+' + IDENT, p, re.I)
        if rm:
            g.add_fk(table, [col], rm.group(1).lower())
        if re.search(r'primary\s+key', p, re.I):
            g.pks[table].append({col})


def ambiguous_pairs(g):
    ts = sorted(g.tables())
    pairs = {}
    for i, a in enumerate(ts):
        for b in ts[i + 1:]:
            n = g.pair_count(a, b)
            if n > 1:
                pairs[(a, b)] = n
    return pairs


def parent_of(text, pos):
    """הטבלה (או ה-embed) שבתוכה יושב ה-embed שב-pos; None אם לא ידוע."""
    depth, i = 0, pos - 1
    while i >= 0 and pos - i < 4000:
        ch = text[i]
        if ch == ')':
            depth += 1
        elif ch == '(':
            if depth == 0:
                before = text[max(0, i - 80):i]
                m = re.search(r'(\w+)(?:![\w]+)?$', before)
                if m:
                    name = m.group(1)
                    if name == 'select':
                        return from_table(text, i)
                    # embed מקונן: name הוא שם הטבלה אלא אם יש alias:name
                    return name.lower()
            else:
                depth -= 1
        elif ch in '`\n' and ch == '`':
            pass
        i -= 1
    return from_table(text, pos)


def from_table(text, pos):
    window = text[max(0, pos - 1500):pos]
    ms = list(re.finditer(r'\.from\(\s*[\'"`](\w+)[\'"`]\s*\)|/rest/v1/(\w+)\?', window))
    return (ms[-1].group(1) or ms[-1].group(2)).lower() if ms else None


def blank_comments(text):
    """מחליף הערות ברווחים (שומר על מספרי שורות): בהערות מדברים על embed ואינו קוד."""
    def blank(m):
        return re.sub(r'[^\n]', ' ', m.group(0))
    text = re.sub(r'/\*.*?\*/|<!--.*?-->', blank, text, flags=re.S)
    return re.sub(r'(?:(?<=\s)|^)//[^\n]*', blank, text, flags=re.M)


def scan(text, pairs):
    """מחזיר [(שורה, שם embed, אב|None, מספר קשרים)]."""
    related = defaultdict(dict)
    for (a, b), n in pairs.items():
        related[a][b] = n
        related[b][a] = n
    lines = text.split('\n')
    text = blank_comments(text)
    out = []
    for target in related:
        for m in re.finditer(r'(?<![\w!])' + re.escape(target) + r'\(', text):
            ln = text.count('\n', 0, m.start()) + 1
            if MARK in lines[ln - 1]:
                continue
            before = text[max(0, m.start() - 12):m.start()]
            # SQL ולא embed: מילת מפתח ורווח בלבד. בלי `(` אחריה, כדי שקריאה כמו
            # foo(sb.from('x').select('agencies(...)')) לא תדלג על ה-embed שבתוכה.
            if re.search(r'\b(from|into|table|join|update)\s+$', before, re.I):
                continue
            par = parent_of(text, m.start())
            if par is None:
                out.append((ln, target, None, max(related[target].values())))
            elif par in related[target]:
                out.append((ln, target, par, related[target][par]))
    return out


def source_files():
    for d in SRC_DIRS:
        for dp, _, fs in os.walk(os.path.join(ROOT, d)):
            for f in fs:
                p = os.path.join(dp, f)
                if f.endswith(('.js', '.ts', '.mjs', '.html')) and not any(s in p for s in SKIP_PARTS):
                    yield p
    for f in os.listdir(ROOT):
        if f.endswith('.html'):
            yield os.path.join(ROOT, f)


def main():
    g = parse_migrations(os.path.join(ROOT, 'supabase', 'migrations'))
    pairs = ambiguous_pairs(g)
    bad = []
    for p in source_files():
        text = open(p, encoding='utf-8', errors='replace').read()
        for ln, target, par, n in scan(text, pairs):
            bad.append((os.path.relpath(p, ROOT), ln, target, par, n))
    if not bad:
        print('embed: אין embed דו-משמעי (%d זוגות דו-משמעיים במיגרציות)' % len(pairs))
        return 0
    print('embed דו-משמעי - PostgREST יחזיר PGRST201 והדף ייראה שבור:\n')
    for f, ln, target, par, n in bad:
        print('  %s:%d  %s(...) מתוך %s, %d קשרים' % (f, ln, target, par or 'אב לא ידוע', n))
    print('\nהוסיפו רמז עם שם המפתח הזר, למשל  %s!<שם_המפתח_הזר>(...)' % bad[0][2])
    print('אם האב בטוח (לא ממשפחת הזוגות הדו-משמעיים), הוסיפו // %s באותה שורה.' % MARK)
    return 1


if __name__ == '__main__':
    sys.exit(main())
