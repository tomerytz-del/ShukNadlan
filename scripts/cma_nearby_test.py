#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""דוח ה-CMA ביישוב קטן: אותו מספר חדרים ביישובים הסמוכים (20280329090000).

    python3 scripts/cma_nearby_test.py

מסד מקומי עם הטבלאות ש-cma_report_core קוראת, cma_deal_pool ופונקציות העזר
האמיתיות מהמיגרציות, והמיגרציה עצמה פעמיים (אידמפוטנטית). השכבות שאינן קשורות
(שכונה, מאפיינים, תכנון) הן stubs.

  A. ביישוב אין 4 חדרים, ב-10 ק"מ יש     → nearby_rooms, 15,000 מ', היישוב השכן
  B. 2 ביישוב ועוד 6 ב-10 ק"מ             → nearby_rooms, שני היישובים, 2 מקומיות
  C. אזור צפוף (מעל 100 עסקאות) בלי 4 חדרים → לא מרחיבים, no_similar_rooms
  D. 5 עסקאות של 4 חדרים ביישוב             → exact, בלי הרחבה
  E. פרויקט של 20 עסקאות באותה חלקה          → נספרות 3 (cma_nearby_parcel_cap)
"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
os.environ.setdefault("CMA_DEAL_POOL_DB", "cma_nearby_test")
import cma_deal_pool_test as cdp  # noqa: E402

NEW = ROOT / "supabase/migrations/20280329090000_cma_nearby_towns.sql"
POOL = ROOT / "supabase/migrations/20280212120000_cma_deal_pool_classify_once.sql"
LAT, LNG = 32.6977, 35.5090  # יבנאל
SUBJECT = "a0000000-0000-0000-0000-000000000001"

SETUP = cdp.SETUP.replace(
    "  floor text, total_floors numeric\n);",
    """  floor text, total_floors numeric,
  agent_id uuid, title text, address text, city text, deal_type text, status text,
  price numeric, features text[], neighborhood_id uuid, location_precision text, city_id uuid
);""").replace(
    "sale_price numeric, sold_at date, related_property_id uuid\n);",
    "sale_price numeric, sold_at date, related_property_id uuid, city text\n);").replace(
    "size_sqm numeric, floor text, gush text, helka text\n);",
    "size_sqm numeric, floor text, gush text, helka text, city text, neighborhood_ids uuid[]\n);") + """
create table public.pricing_config (key text primary key, value numeric, description text);
insert into public.pricing_config (key, value) values
  ('cma_default_radius_meters', 750), ('cma_similar_radius_meters', 1000),
  ('cma_min_comparables', 5), ('cma_rare_type_radius_meters', 2000);
create table public.neighborhoods (id uuid primary key, name text);
create table public.property_planning_info (property_id uuid primary key);
create function public.neighborhood_for_point(text, double precision, double precision)
  returns uuid language sql as 'select null::uuid';
create function public.cma_price_features() returns text[] language sql as $$select '{}'::text[]$$;
create function public.cma_feature_similarity(text[], text[]) returns numeric language sql as 'select 0';
create function public.crm_update_propose(text, text, text, text, text) returns void language sql as '';
-- היישוב בשמו הקנוני; רשות המיסים כותבת "יבנאל" והאתר "יבניאל" (city_id_for_name האמיתית
-- נשענת על city_aliases ו-city_name_key - כאן stub עם כינוי אחד)
create table public.cities (id uuid primary key, name text, market_slug text, area_id uuid);
insert into public.cities values ('c0000000-0000-0000-0000-000000000001', 'יבניאל', 'tiberias', null),
                                 ('c0000000-0000-0000-0000-000000000002', 'טבריה', 'tiberias', null);
create function public.city_id_for_name(p_name text) returns uuid language sql as $$
  select id from public.cities where name = case p_name when 'יבנאל' then 'יבניאל' else p_name end$$;
"""


def fail(msg):
    sys.exit("✗ " + msg)


n_deal = 0


def deal(meters, rooms, city, bearing=0, parcel=None, price=None):
    global n_deal
    n_deal += 1
    lat, lng = cdp.offset(LAT, LNG, meters, bearing + n_deal * 7)
    return ("insert into public.market_deals_official (id, source, property_type, rooms, sale_price, "
            f"sold_at, lat, lng, size_sqm, city, gush, helka) values ('b0000000-0000-0000-0000-{n_deal:012d}', "
            f"'tax_authority', 'דירה', {rooms}, {price or rooms * 300000}, current_date - 30, {lat}, {lng}, "
            f"{rooms * 25}, {cdp.lit(city)}, {cdp.lit(parcel and '17000')}, {cdp.lit(parcel)});\n")


def report():
    out = cdp.psql(sql_text=f"""
      select public.cma_report_core(null, p)::text from public.properties p where p.id = '{SUBJECT}'""")
    return json.loads(out)


def check(name, want):
    r = report()
    cov = r["data_coverage"]
    got = {k: cov.get(k) for k in want}
    if got != want:
        fail(f"{name}: {got}\n  צפוי {want}")
    print(f"✓ {name}")
    return r


def main():
    import subprocess
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", cdp.DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", cdp.DB])
    try:
        cdp.psql(sql_text=SETUP)
        cdp.psql(sql_text="".join(cdp.function_sql(cdp.latest_definition(n), n) for n in cdp.HELPERS))
        cdp.psql(sql_text=cdp.function_sql(POOL, "cma_deal_pool"))
        cdp.psql(NEW)
        cdp.psql(NEW)  # אידמפוטנטית
        if cdp.psql(sql_text="select value from public.pricing_config where key = 'cma_nearby_radius_meters'") != "15000":
            fail("cma_nearby_radius_meters לא נוסף")
        cdp.psql(sql_text=f"""insert into public.properties (id, lat, lng, property_type, rooms, size_sqm,
            city, deal_type, status, price) values
            ('{SUBJECT}', {LAT}, {LNG}, 'דירה', 4, 100, 'יבניאל', 'sale', 'active', 1200000);""")

        # A. ביישוב: 2 ו-6 חדרים בלבד; 6 עסקאות של 4 חדרים ב-10 ק"מ
        cdp.psql(sql_text="".join(deal(1000, r, "יבנאל") for r in (2, 2, 2, 6, 6, 6))
                 + "".join(deal(10000, 4, "טבריה") for _ in range(6)))
        r = check("A. היישוב השכן", {
            "rooms_band_reason": "nearby_rooms", "rooms_band": 0, "nearby_used": True,
            "nearby_cities": ["טבריה"], "own_city_count": 0, "comparables_found": 6,
            "status": "ok", "max_radius_meters": 15000})
        if r["radius_meters_used"] != 15000:
            fail(f"A. radius_meters_used = {r['radius_meters_used']}")
        st = r["stats"]
        # 6 עסקאות של 4 חדרים: 1,200,000 ₪ ו-100 מ"ר כל אחת
        if (st["p25_price"], st["p75_price"], st["median_price_per_sqm"], st["p25_price_per_sqm"]) != (1200000, 1200000, 12000, 12000):
            fail(f"A. רבעונים: {st}")

        # B. שתי עסקאות של 4 חדרים ביישוב - עדיין מתחת לסף בסביבה, ונכנסות להשוואה
        cdp.psql(sql_text="".join(deal(1500, 4, "יבנאל") for _ in range(2)))
        check("B. שני יישובים", {
            "rooms_band_reason": "nearby_rooms", "nearby_cities": ["טבריה", "יבניאל"],
            "own_city_count": 2, "comparables_found": 8, "excluded_other_rooms": None})

        # D לפני C: 5 עסקאות של 4 חדרים עד 750 מ' - הסולם הרגיל, בלי הרחבה
        cdp.psql(sql_text="".join(deal(500, 4, "יבנאל") for _ in range(5)))
        check("D. די עסקאות ביישוב", {
            "rooms_band_reason": "exact", "nearby_used": False, "nearby_cities": None})
        cdp.psql(sql_text="delete from public.market_deals_official where rooms = 4 and city = 'יבנאל'")

        # E. פרויקט: 20 עסקאות של 4 חדרים באותה חלקה ב-6 ק"מ, בזול. נספרות רק 3,
        # ולכן 7,500 מ' אינו מספיק והשלב ממשיך ל-15,000 (עוד 6 בטבריה)
        cdp.psql(sql_text="".join(deal(6000, 4, "פוריה עילית", parcel="55", price=400000) for _ in range(20)))
        r = check("E. תקרה לחלקה", {
            "rooms_band_reason": "nearby_rooms", "comparables_found": 9, "excluded_parcel_cap": 17,
            "parcel_cap": 3, "excluded_other_rooms": None, "nearby_cities": ["טבריה", "פוריה עילית"]})
        if len(r["comparables"]) != 9 or not all(c["in_stats"] for c in r["comparables"]):
            fail(f"E. comparables בהרחבה - רק מה שבסטטיסטיקה: {len(r['comparables'])}")
        if r["radius_meters_used"] != 15000:
            fail(f"E. radius_meters_used = {r['radius_meters_used']}")
        cdp.psql(sql_text="delete from public.market_deals_official where helka = '55'")

        # C. אזור צפוף: 120 עסקאות של 2 חדרים - נכס חריג, לא מחסור. לא מרחיבים.
        cdp.psql(sql_text="".join(deal(2000, 2, "יבנאל") for _ in range(120)))
        check("C. אזור צפוף", {
            "rooms_band_reason": "no_similar_rooms", "nearby_used": False, "rooms_band": None})
    finally:
        if not os.environ.get("KEEP_DB"):
            subprocess.run(["dropdb", "--if-exists", "--maintenance-db=postgres", cdp.DB], check=False)


if __name__ == "__main__":
    main()
