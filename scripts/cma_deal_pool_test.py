#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""cma_deal_pool אחרי 20271223120000 מחזירה בדיוק את מה שהחזירה לפני.

    python3 scripts/cma_deal_pool_test.py

המיגרציה משנה **איך** הבריכה מחושבת ולא **מה**: הסיווג פעם אחת לכל (סוג,
חדרים) ולא לכל עסקה, ומסגרת סביב הרדיוס כדי שהאינדקס (lat, lng) יעבוד. לכן
הבדיקה מתקינה את שתי הגרסאות זו לצד זו - הקודמת (20271110120000) בשם
cma_deal_pool_old - עם פונקציות העזר האמיתיות מהמיגרציות, וממלאת מאגר שיש בו
כל מה שהבריכה מבחינה בו: סוג ריק, "-" ו"בנין", חדרים 0, 4 ו-4.0, קומות בטקסט
חופשי, חלקה עם עסקה אחת (בית לפי החלקה), בניין עם קומה עליונה גדולה (פנטהאוז),
עסקת פלטפורמה, ונקודות שנמצאות ממש על קצה הרדיוס בכל כיוון (הקצה של המסגרת).

לכל נכס (דירה, יחידת דיור, גן, פנטהאוז, בית, מסחרי, מגרש, סוג לא מוכר) ושלושה
רדיוסים - except all לשני הכיוונים חייב להיות ריק.
"""
import math
import os
import random
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGS = ROOT / "supabase/migrations"
OLD = MIGS / "20271110120000_cma_untyped_deals_street_pin.sql"
NEW = MIGS / "20271223120000_cma_deal_pool_classify_once.sql"
# פונקציות העזר - כל אחת מהמיגרציה האחרונה שמגדירה אותה, נמצאת בזמן ריצה,
# כדי שהגדרה חדשה שלהן תיבדק בלי לעדכן את הקובץ הזה
HELPERS = ["geo_distance_meters", "land_parcel_num", "floor_group", "floor_num",
           "property_type_class", "property_kind", "deal_type_class", "deal_property_kind"]
EDGE_SOLD = "2026-07-07"  # מסמן את נקודות הקצה של הרדיוס
DB = os.environ.get("CMA_DEAL_POOL_DB", "cma_deal_pool_test")
LAT, LNG = 32.6075, 35.2890  # עפולה

SETUP = r"""
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;

create table public.properties (
  id uuid primary key, lat double precision, lng double precision,
  property_type text, rooms numeric,
  built_size_sqm numeric, size_sqm numeric, area_sqm numeric,
  floor text, total_floors numeric
);
create index properties_lat_lng_idx on public.properties (lat, lng);
create table public.market_deals (
  id uuid primary key, source text, price_basis text, property_type text, rooms numeric,
  sale_price numeric, sold_at date, related_property_id uuid
);
create table public.market_deals_official (
  id uuid primary key, source text, property_type text, rooms numeric,
  sale_price numeric, sold_at date, lat double precision, lng double precision,
  size_sqm numeric, floor text, gush text, helka text
);
create index market_deals_official_geo_idx on public.market_deals_official (lat, lng)
  where lat is not null and lng is not null;
create index market_deals_official_parcel_idx on public.market_deals_official (gush, helka)
  where gush is not null and helka is not null;
create table public.parcels_open (
  gush integer not null, gush_suffix integer not null default 0, helka integer not null,
  legal_area numeric, primary key (gush, helka, gush_suffix)
);
"""

TYPES = ["דירה", "דירה", "דירה", "דירת גן", "גג/פנטהאוז", "מיני פנטהאוז", "בית פרטי",
         "קוטג'", "דו משפחתי", "-", "", None, "בנין", "חנות", "משרדים", "מגרש", "יחידת דיור"]
ROOMS = [None, 0, 2, 3, 3.5, 4, "4.0", 4.5, 5, 6]
FLOORS = [None, "", "קרקע", "1", "2", "3", "4", "5", "גג", "שלישית", "מרתף", "קומה 4", "-1"]

SUBJECTS = [
    ("a0000000-0000-0000-0000-000000000001", "דירה", 4),
    ("a0000000-0000-0000-0000-000000000002", "יחידת דיור", 2),
    ("a0000000-0000-0000-0000-000000000003", "דירת גן", 4),
    ("a0000000-0000-0000-0000-000000000004", "גג/פנטהאוז", 5),
    ("a0000000-0000-0000-0000-000000000005", "בית פרטי", 6),
    ("a0000000-0000-0000-0000-000000000006", "חנות", None),
    ("a0000000-0000-0000-0000-000000000007", "מגרש", None),
    ("a0000000-0000-0000-0000-000000000008", "סוג שלא קיים", 3),
]
RADII = [600, 2000, 4500]


def fail(msg):
    sys.exit("✗ " + msg)


def psql(*files, sql_text=None, db=DB):
    # הטקסט ב-stdin ולא ב-c-: הנתונים ארוכים מדי לשורת פקודה
    cmd = ["psql", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", db]
    for path in files:
        cmd.extend(["-f", str(path)])
    if sql_text is not None:
        cmd.extend(["-f", "-"])
    try:
        return subprocess.check_output(
            cmd, env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
            input=sql_text, text=True, stderr=subprocess.STDOUT).strip()
    except subprocess.CalledProcessError as err:
        fail(err.output.strip() or str(err))


def function_sql(path, name):
    """ה-create or replace של הפונקציה מתוך קובץ מיגרציה, עד סוף גוף ה-$$."""
    text = path.read_text(encoding="utf-8")
    starts = [m.start() for m in re.finditer(
        rf"create or replace function public\.{name}\(", text, re.I)]
    if not starts:
        fail(f"{name} לא נמצאה ב-{path.name}")
    start = starts[-1]
    tag = re.search(r"\$[A-Za-z_]*\$", text[start:])
    body_start = start + tag.end()
    end = text.index(tag.group(0), body_start) + len(tag.group(0))
    return text[start:end] + ";\n"


def latest_definition(name):
    pattern = re.compile(rf"create or replace function public\.{name}\(", re.I)
    for path in sorted(MIGS.glob("*.sql"), reverse=True):
        if path != NEW and pattern.search(path.read_text(encoding="utf-8")):
            return path
    fail(f"אין מיגרציה שמגדירה את {name}")


def lit(v):
    if v is None:
        return "null"
    if isinstance(v, str):
        return "'" + v.replace("'", "''") + "'"
    return repr(v)


def offset(lat, lng, meters, bearing_deg):
    """נקודה במרחק ובכיוון נתונים (קירוב מקומי, מספיק לבדיקה)."""
    dlat = meters * math.cos(math.radians(bearing_deg)) / 111195.0
    dlng = meters * math.sin(math.radians(bearing_deg)) / (111195.0 * math.cos(math.radians(lat)))
    return lat + dlat, lng + dlng


def fixtures():
    rnd = random.Random(20271223)
    rows = []
    n = 0

    def deal(lat, lng, ptype, rooms, floor, gush, helka, size, sold="2026-06-01"):
        nonlocal n
        n += 1
        rows.append(
            f"('{n:08d}-0000-0000-0000-000000000000', 'tax', {lit(ptype)}, {lit(rooms)}, "
            f"{rnd.randint(500, 4000) * 1000}, '{sold}', {lat!r}, {lng!r}, {lit(size)}, "
            f"{lit(floor)}, {lit(gush)}, {lit(helka)})")

    # מאגר אקראי עד 6 ק"מ
    for _ in range(1500):
        lat, lng = offset(LAT, LNG, rnd.uniform(0, 6000), rnd.uniform(0, 360))
        gush = rnd.choice([None, str(rnd.randint(16700, 16710))])
        helka = None if gush is None else str(rnd.randint(1, 40))
        deal(lat, lng, rnd.choice(TYPES), rnd.choice(ROOMS), rnd.choice(FLOORS), gush, helka,
             rnd.choice([None, 0, rnd.randint(40, 220)]),
             rnd.choice(["2022-01-01", "2025-03-01", "2026-06-01"]))
    # על קצה הרדיוס, בכל כיוון: מטר בפנים ומטר בחוץ (בודק את המסגרת)
    for r in RADII:
        for bearing in range(0, 360, 15):
            for d in (r - 1, r + 1):
                lat, lng = offset(LAT, LNG, d, bearing)
                deal(lat, lng, "דירה", 4, "3", None, None, 100, EDGE_SOLD)
    # בניין עם קומה עליונה גדולה (פנטהאוז לפי גודל), ועסקה יחידה בחלקה (בית)
    for floor, size in (("1", 100), ("2", 105), ("3", 110), ("4", 108), ("5", 170)):
        deal(LAT + 0.001, LNG, "דירה", 4, floor, "16800", "5", size)
    deal(LAT - 0.002, LNG, "דירה", 6, None, "16801", "9", 180)
    deal(LAT - 0.0025, LNG, "דירה", 5, "", "16801", "10", 160)

    props = []
    for pid, ptype, rooms in SUBJECTS:
        props.append(f"('{pid}', {LAT!r}, {LNG!r}, {lit(ptype)}, {lit(rooms)}, 100, null, null, '3', 5)")
    # עסקת פלטפורמה: נכס עם מיקום, וקומה עליונה רשומה בנכס
    props.append(f"('b0000000-0000-0000-0000-000000000001', {LAT + 0.003!r}, {LNG!r}, 'דירה', 5, 150, null, null, '6', 6)")
    md = ("insert into public.market_deals values "
          "('c0000000-0000-0000-0000-000000000001', 'platform', 'agent', 'דירה', 5, 2100000, '2026-05-01', "
          "'b0000000-0000-0000-0000-000000000001'), "
          "('c0000000-0000-0000-0000-000000000002', 'platform', 'agent', 'דירה', 4, 1500000, '2026-05-01', "
          "'a0000000-0000-0000-0000-000000000001');")
    parcels = ("insert into public.parcels_open (gush, helka, legal_area) values "
               "(16801, 9, 600), (16801, 10, 2400), (16700, 3, 900);")
    return ("insert into public.market_deals_official values " + ",\n".join(rows) + ";\n"
            + "insert into public.properties values " + ",\n".join(props) + ";\n"
            + md + "\n" + parcels + "\nanalyze;")


COMPARE = """
with s as (
  select p.id, p.lat, p.lng, p.property_type, p.rooms, r.r::numeric as rad
    from public.properties p cross join unnest(array[{radii}]) r(r)
   where p.id::text like 'a0000000%'
), o as materialized (
  select s.id as sid, s.rad, z.* from s cross join lateral
    public.cma_deal_pool_old(s.lat, s.lng, '2024-01-01', s.rad, s.id, s.property_type, s.rooms) z
), n as materialized (
  select s.id as sid, s.rad, z.* from s cross join lateral
    public.cma_deal_pool(s.lat, s.lng, '2024-01-01', s.rad, s.id, s.property_type, s.rooms) z
)
select (select count(*) from o) || '|'
    || (select count(*) from (select * from o except all select * from n) x) || '|'
    || (select count(*) from (select * from n except all select * from o) y) || '|'
    || (select count(distinct kind) from o) || '|'
    || (select count(*) from o where kind = 'roof') || '|'
    || (select count(*) from o where kind = 'house_parcel') || '|'
    || (select count(*) from o where same_type) || '|'
    || (select count(*) from o where floor_group is not null)
"""


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    try:
        psql(sql_text=SETUP)
        psql(sql_text="".join(function_sql(latest_definition(n), n) for n in HELPERS))
        old = function_sql(OLD, "cma_deal_pool").replace(
            "public.cma_deal_pool(", "public.cma_deal_pool_old(", 1)
        psql(sql_text=old)
        psql(NEW)
        psql(sql_text=fixtures())

        got = psql(sql_text=COMPARE.format(radii=", ".join(map(str, RADII))))
        total, only_old, only_new, kinds, roof, house_parcel, same, fg = map(int, got.split("|"))
        if only_old or only_new:
            fail(f"הבריכה השתנתה: {only_old} שורות רק בישנה, {only_new} רק בחדשה (מתוך {total})")
        # הבדיקה בודקת משהו רק אם המאגר באמת מפעיל את כל הענפים
        for label, value in (("שורות", total), ("סוגי kind", kinds - 1), ("פנטהאוז", roof),
                             ("בית לפי החלקה", house_parcel), ("same_type", same),
                             ("קבוצת קומה", fg)):
            if value <= 0:
                fail(f"המאגר אינו מפעיל את הענף: {label} = {value}")

        # המסגרת: בכל רדיוס, נקודה מטר בפנים נכנסת ומטר בחוץ לא, בכל 24 הכיוונים.
        # רק נקודות הקצה (EDGE_SOLD), כדי שעסקה אקראית לא תשלים ספירה חסרה.
        edge = psql(sql_text="""
          select string_agg(n::text, ',' order by r) from (
            select r, (select count(*) from public.cma_deal_pool(%r, %r, '2024-01-01', r,
                       null, 'דירה', 4) z
                        where z.sold_at = '%s' and z.distance_meters <= r) n
              from unnest(array[%s]::numeric[]) r) x
        """ % (LAT, LNG, EDGE_SOLD, ", ".join(map(str, RADII))))
        # רדיוס גדול כולל גם את נקודות הקצה של הקטנים ממנו (בפנים ובחוץ)
        expected = ",".join(str(24 + 48 * i) for i in range(len(RADII)))
        if edge != expected:
            fail(f"נקודות בקצה הרדיוס: {edge}, צפוי {expected}")

        print(f"✓ cma_deal_pool זהה לגרסה הקודמת: {total} שורות, {len(SUBJECTS)} נכסים, "
              f"{len(RADII)} רדיוסים (פנטהאוז {roof}, בית לפי החלקה {house_parcel}, "
              f"קבוצת קומה {fg}); נקודות הקצה בכל רדיוס: {edge}.")
    finally:
        if not os.environ.get("KEEP_DB"):
            subprocess.run(["dropdb", "--if-exists", "--maintenance-db=postgres", DB], check=False)


if __name__ == "__main__":
    main()
