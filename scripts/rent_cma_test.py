#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""דוח CMA לשכירות (20280324090000): מחירים מבוקשים באתר ובלוחות.

    python3 scripts/rent_cma_test.py

מסד מקומי עם הטבלאות שהליבה קוראת, המסווגים האמיתיים מהמיגרציות
(property_type_class, board_listing_kind, listing_type_is_commercial), והמיגרציה
עצמה פעמיים (אידמפוטנטית). cma_report_core ו-cma_report_finish הן stubs: הבדיקה
מוודאת שמכירה עדיין הולכת לליבת המכר ושדוח שכירות אינו עובר בסיום של המכר.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
os.environ.setdefault("CMA_DEAL_POOL_DB", "rent_cma_test")
import cma_deal_pool_test as cdp  # noqa: E402

DB = cdp.DB
NEW = ROOT / "supabase/migrations/20280324090000_rent_cma.sql"
ADDR = ROOT / "supabase/migrations/20280327120000_rent_cma_address.sql"
CITY = ROOT / "supabase/migrations/20280331100000_rent_cma_whole_city.sql"
NEARBY = ROOT / "supabase/migrations/20280329090000_cma_nearby_towns.sql"
DAYS_TZ = ROOT / "supabase/migrations/20280331110000_rent_cma_days_listed_tz.sql"
fail = cdp.fail

AGENT = "a1000000-0000-0000-0000-000000000001"
BASIC = "a1000000-0000-0000-0000-000000000002"
ELITE = "a1000000-0000-0000-0000-000000000003"
AFULA = "c0000000-0000-0000-0000-000000000001"
GILBOA = "c0000000-0000-0000-0000-000000000002"  # אותו שוק מקומי כמו עפולה
HAIFA = "c0000000-0000-0000-0000-000000000003"   # שוק ואזור אחרים
HOOD = "d0000000-0000-0000-0000-000000000001"
HOOD2 = "d0000000-0000-0000-0000-000000000002"
TWIN = "f0000000-0000-0000-0000-000000000001"  # מודעה ביד2 שתאומתה במדלן מסומנת is_duplicate

SETUP = f"""
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create table public.pricing_config (key text primary key, value text, description text);
insert into public.pricing_config values ('cma_min_comparables', '5'), ('cma_city_comparables_limit', '12');
create table public.agency_members (id uuid primary key, tier text, active boolean, billing_status text default 'active');
insert into public.agency_members values ('{AGENT}', 'mid', true), ('{BASIC}', 'basic', true), ('{ELITE}', 'premium', true);
create table public.cities (id uuid primary key, name text, market_slug text, area_id uuid);
insert into public.cities values
  ('{AFULA}', 'עפולה', 'afula-emek', 'e0000000-0000-0000-0000-000000000001'),
  ('{GILBOA}', 'מבואות הגלבוע', 'afula-emek', 'e0000000-0000-0000-0000-000000000001'),
  ('{HAIFA}', 'חיפה', 'haifa', 'e0000000-0000-0000-0000-000000000002');
create table public.neighborhoods (id uuid primary key, name text, city_id uuid default '{AFULA}', is_planned boolean default false);
insert into public.neighborhoods values ('{HOOD}', 'גבעת המורה'), ('{HOOD2}', 'העיר העתיקה');
create table public.properties (
  id uuid primary key default gen_random_uuid(), agent_id uuid, agency_id uuid, title text,
  property_type text, deal_type text, status text default 'active',
  price numeric, price_unit text, price_includes_vat boolean,
  size_sqm numeric, built_size_sqm numeric, rooms numeric, floor integer,
  -- כמו בפרודקשן (20270827090000): המחיר להשוואה, ובמחיר למ"ר - כפול השטח הבנוי ואז הנטו
  price_total numeric generated always as (case when price_unit = 'sqm'
    then round(price * coalesce(nullif(built_size_sqm, 0), nullif(size_sqm, 0))) else price end) stored,
  city text, city_id uuid, neighborhood_id uuid, sales_area text, street text, address text,
  lat double precision, lng double precision, created_at timestamptz default now() - interval '10 days'
);
create table public.listing_inventory (
  id uuid primary key default gen_random_uuid(), source text, city text, city_id uuid,
  deal_type text default 'rent', property_type text, rooms numeric, price numeric,
  size_sqm numeric, floor integer, neighborhood text, neighborhood_id uuid,
  removed_at timestamptz, is_duplicate boolean default false, duplicate_match jsonb,
  first_seen_at timestamptz default now() - interval '20 days', last_seen_at timestamptz default now(),
  price_per_sqm numeric, price_vat text, is_commercial boolean
);
create table public.app_config (key text primary key, value text);
create table public.scraped_leads (id uuid primary key, status text);
create function public.city_id_for_name(text) returns uuid language sql
  as $f$ select id from public.cities where name = btrim($1) $f$;
create function public.cma_report_core(uuid, public.properties) returns jsonb language sql
  as $f$ select '{{"core": "sale"}}'::jsonb $f$;
create function public.cma_house_context(jsonb, numeric, text) returns jsonb language sql
  as $f$ select $1 $f$;
create function public.cma_report_finish(jsonb, text, text) returns jsonb language sql
  as $f$ select $1 || '{{"finished": true}}'::jsonb $f$;
create function public.crm_update_propose(text, text, text, text, text) returns void language sql
  as $f$ select $f$;
create table public.property_planning_info (property_id uuid, gush text, helka text);
create table public.parcels_open (gush int, helka int, gush_suffix int, legal_area numeric);
-- הכתובת: השכונה בשם, מהרחוב ומהנקודה (הפונקציות האמיתיות קוראות עסקאות וגבולות)
create function public.neighborhood_ids_for(text, text) returns uuid[] language sql
  as $f$ select array_agg(id) from public.neighborhoods where name = btrim($2) having count(*) > 0 $f$;
create function public.listing_street_hood_id(text, text) returns uuid language sql
  as $f$ select case when $2 = 'הנרקיס' then '{HOOD}'::uuid end $f$;
create function public.cma_locate_address(text, text, text) returns jsonb language sql
  as $f$ select '{{}}'::jsonb $f$;
create function public.neighborhood_for_city_point(uuid, text, double precision, double precision) returns uuid
  language sql as $f$ select null::uuid $f$;
create function public.current_agent_id() returns uuid language sql
  as $f$ select '{ELITE}'::uuid $f$;
create table public.cma_links (id text primary key, report jsonb, expires_at timestamptz default now() + interval '30 days');
create function public.cma_link_create(uuid, jsonb, uuid) returns text language sql
  as $f$ insert into public.cma_links (id, report) values (md5(random()::text), $2) returning id $f$;
create function public.land_parcel_num(text) returns int language sql as $f$ select $1::int $f$;
"""


def insert(table, **cols):
    cols = {"city": "עפולה", "city_id": AFULA, **cols}
    names = ", ".join(cols)
    vals = ", ".join(cdp.lit(v) for v in cols.values())
    return f"insert into public.{table} ({names}) values ({vals});\n"


def prop(pid, ptype, deal, price, **kw):
    return insert("properties", id=pid, agent_id=AGENT, property_type=ptype, deal_type=deal, price=price, **kw)


def board(source, ptype, price, **kw):
    return insert("listing_inventory", source=source, property_type=ptype, price=price, **kw)


def pid(n):
    return "b0000000-0000-0000-0000-%012d" % n


def report(n, agent=AGENT, fn="agent_cma_report_full"):
    out = cdp.psql(sql_text=f"select public.{fn}('{agent}', '{pid(n)}')::text")
    return json.loads(out)


def eq(got, want, what):
    if got != want:
        fail(f"{what}: צפוי {want!r}, התקבל {got!r}")


def fixtures():
    s = ""
    # 1. דירת 4 חדרים בגבעת המורה, 5,000 ₪
    s += prop(pid(1), "דירה", "rent", 5000, rooms=4, size_sqm=100, neighborhood_id=HOOD)
    # שכנות בשכונה: אתר + יד2 + מדלן, חדרים 3.5-4.5
    s += prop(pid(2), "דירה", "rent", 4000, rooms=4, size_sqm=95, neighborhood_id=HOOD)
    s += prop(pid(3), "דירה", "rent", 4400, rooms=4.5, neighborhood_id=HOOD)
    s += board("yad2", "דירה", 4200, rooms=4, size_sqm=98, neighborhood_id=HOOD, id=TWIN)
    s += board("yad2", "דירה", 4600, rooms=3.5, size_sqm=90, neighborhood_id=HOOD)
    s += board("madlan", "דירה", 4800, rooms=4, size_sqm=105, neighborhood_id=HOOD)
    # תאומה של pid(2) בלוח - אותו מחיר ושטח: נספרת פעם אחת
    s += board("yad2", "דירה", 4000, rooms=4, size_sqm=96, neighborhood_id=HOOD)
    # לא נספרים: 6 חדרים, דירת גן, מודעה שהוסרה, כפילות בלוח, מחיר מכירה בטעות, מסחרי
    s += board("yad2", "דירה", 9000, rooms=6, neighborhood_id=HOOD)
    s += board("yad2", "דירת גן", 5200, rooms=4, neighborhood_id=HOOD)
    s += board("yad2", "דירה", 3000, rooms=4, neighborhood_id=HOOD, removed_at="2026-12-01")
    s += board("madlan", "דירה", 4210, rooms=4, size_sqm=98, neighborhood_id=HOOD, is_duplicate=True,
               duplicate_match=json.dumps({"inventory_id": TWIN, "inventory_seen_at": "2000-01-01"}))
    s += board("facebook_group", "דירה", 4300, rooms=4, neighborhood_id=HOOD)
    s += board("yad2", "דירה", 1450000, rooms=4, neighborhood_id=HOOD)
    s += prop(pid(4), "דירה", "sale", 1500000, rooms=4, neighborhood_id=HOOD)
    s += board("yad2", "חנויות/ שטח מסחרי", 6000, size_sqm=60, neighborhood_id=HOOD)
    # המודעה של הנכס עצמו אינה בהשוואה - גם לא העותק שלו ביד2
    s += board("yad2", "דירה", 5000, rooms=4, size_sqm=100, neighborhood_id=HOOD)
    # מודעה בלי מספר חדרים אינה נכנסת לצעד עם רצועת חדרים
    s += prop(pid(5), "דירה", "rent", 4500, neighborhood_id=HOOD)
    # אותו מחיר ואותם חדרים כמו pid(10), בלי שטח ובלי שכונה - אינה "תאומה"
    s += board("yad2", "דירה", 3900, rooms=4)
    # 2. דירה בשכונה שאין בה די - יורדת לעיר
    s += prop(pid(10), "דירה", "rent", 3900, rooms=4, neighborhood_id=HOOD2)
    # 3. מפעל במבואות הגלבוע, ₪/מ"ר. בגלבוע אין, בעפולה (אותו שוק) יש תעשייה.
    s += prop(pid(20), "מבני תעשייה", "rent", 40, price_unit="sqm", size_sqm=800,
              city="מבואות הגלבוע", city_id=GILBOA, price_includes_vat=False)
    s += prop(pid(21), "מבני תעשייה", "rent", 45, price_unit="sqm", size_sqm=250)
    s += prop(pid(22), "מרלו״ג/מרכז לוגיסטי", "rent", 65, price_unit="sqm", built_size_sqm=1600)
    s += prop(pid(23), "מחסנים", "rent", 9000, size_sqm=300)              # חודשי → 30 למ"ר
    s += prop(pid(24), "מבני תעשייה", "rent", 26000, size_sqm=500)       # חודשי → 52 למ"ר
    s += board("yad2", "מחסן", 750, size_sqm=25)                          # 30 למ"ר
    s += board("yad2", "מבני תעשייה", None, size_sqm=400, price_per_sqm=48, price_vat="plus_vat")
    # לא באותה קבוצה / אזור אחר / בלי שטח
    s += prop(pid(25), "משרדים", "rent", 40, price_unit="sqm", size_sqm=300)
    s += prop(pid(26), "מבני תעשייה", "rent", 35, price_unit="sqm", size_sqm=900,
              city="חיפה", city_id=HAIFA)
    s += prop(pid(27), "מבני תעשייה", "rent", 20000)
    # 4. חנות בעפולה: רק 2 חנויות - פחות מהסף, בלי חציון, עם רשימה
    s += prop(pid(30), "חנויות/שטח מסחרי", "rent", 12000, size_sqm=100)
    s += prop(pid(31), "חנויות/שטח מסחרי", "rent", 80, price_unit="sqm", size_sqm=500)
    # 5. מגרש להשכרה, בניין שלם, ומחיר למ"ר בלי שטח
    s += prop(pid(40), "מגרשים", "rent", 20, price_unit="sqm", size_sqm=3000)
    s += prop(pid(41), "בנין", "rent", 40000)
    s += prop(pid(42), "מבני תעשייה", "rent", 45, price_unit="sqm", city="חיפה", city_id=HAIFA)
    return s


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    cdp.psql(sql_text=SETUP)
    funcs = "".join(cdp.function_sql(cdp.latest_definition(n), n)
                    for n in ("property_type_class", "board_listing_kind", "listing_type_is_commercial",
                              "board_dup_hidden"))
    cdp.psql(sql_text=funcs)
    cdp.psql(NEW)
    cdp.psql(NEW)  # אידמפוטנטית
    cdp.psql(ADDR)
    cdp.psql(ADDR)
    cdp.psql(CITY)
    cdp.psql(CITY)
    cdp.psql(sql_text=fixtures())
    # הסנכרון מסמן is_commercial; כאן לפי אותו מסווג
    cdp.psql(sql_text="update public.listing_inventory set is_commercial = "
                      "public.listing_type_is_commercial(coalesce(property_type, ''))")

    # 1. מגורים בשכונה
    r = report(1)
    eq((r["mode"], r["basis"], r["segment"], r["metric"]), ("rent", "asking", "residential", "monthly"), "סוג הדוח")
    cov = r["data_coverage"]
    eq((cov["status"], cov["scope"], cov["total"]), ("ok", "neighborhood", 5), "כיסוי בשכונה")
    eq(cov["sources"], {"site": 2, "yad2": 2, "madlan": 1}, "מקורות (התאומה בלוח נספרת פעם אחת)")
    eq(r["stats"]["median"], 4400, "חציון")
    eq(r["stats"]["subject_diff_pct"], 14, "פער הנכס מהחציון")
    eq(r["stats"]["subject_percentile"], 100, "אחוזון")
    # ימים באוויר נבדקים בסוף, מול 20280331110000: הגרסה הזו מחשבת "היום" לפי UTC
    if any(c.get("property_id") == pid(1) for c in r["comparables"]):
        fail("הנכס עצמו בהשוואה")
    if "finished" in r:
        fail("דוח שכירות עבר בסיום של המכר")

    # 2. שכונה בלי די - לעיר
    r = report(10)
    eq((r["data_coverage"]["scope"], r["data_coverage"]["status"]), ("city", "ok"), "ירידה לעיר")
    if not any(c["source"] == "yad2" and c["monthly_rent"] == 3900 for c in r["comparables"]):
        fail("מודעה בלוח בלי שטח ושכונה נזרקה כתאומה של מודעה באתר")

    # 3. המפעל: השוק המקומי, תעשייה, ₪/מ"ר
    r = report(20)
    cov = r["data_coverage"]
    eq((r["segment"], r["metric"], cov["scope"], cov["cities"], cov["group_relaxed"]),
       ("commercial", "per_sqm", "market", ["עפולה"], False), "מסחרי בשוק המקומי")
    eq(r["subject"]["group"], "industrial", "קבוצת הנכס")
    eq(cov["total"], 6, "מודעות תעשייה בשוק עם שטח")
    eq(r["stats"]["median"], 46.5, "חציון ₪/מ\"ר")
    eq(r["subject"]["rent_per_sqm"], 40, "₪/מ\"ר של הנכס")
    eq(r["subject"]["monthly_rent"], 32000, "שכ\"ד חודשי של הנכס")
    eq(cov["plus_vat"], 1, "מודעות + מע\"מ")
    types = sorted(c["property_type"] for c in r["comparables"])
    if "משרדים" in types:
        fail("משרד בהשוואה למפעל")

    # 4. מתחת לסף: בלי חציון, עם הרשימה (קבוצה ואז כל המסחרי בעיר)
    cdp.psql(sql_text="update public.pricing_config set value = '20' where key = 'cma_min_comparables'")
    r = report(30)
    cov = r["data_coverage"]
    eq((cov["status"], cov["has_statistics"], r["stats"]), ("insufficient", False, None), "מתחת לסף")
    if not r["comparables"]:
        fail("מתחת לסף - הרשימה צריכה להיות מוצגת")
    cdp.psql(sql_text="update public.pricing_config set value = '5' where key = 'cma_min_comparables'")

    # 5. מגרש, מכירה, מסלול
    eq(report(40).get("error"), "rent_type_not_supported", "מגרש להשכרה")
    eq(report(41).get("error"), "rent_type_not_supported", "בניין שלם אינו דירה")
    r = report(42)
    eq((r["subject"]["monthly_rent"], r["subject"]["rent_per_sqm"]), (None, 45), "מחיר למ\"ר בלי שטח אינו שכ\"ד חודשי")
    eq(report(4), {"core": "sale", "finished": True}, "מכירה הולכת לליבת המכר ולסיום")
    eq(report(1, agent=BASIC).get("error"), "upgrade_required", "גייט המסלול")

    # 6. לכתובת או לשכונה (20280327120000)
    def addr(agent=ELITE, **kw):
        req = json.dumps(kw, ensure_ascii=False).replace("'", "''")
        return json.loads(cdp.psql(sql_text=f"select public.agent_rent_cma_address('{agent}', '{req}'::jsonb)::text"))

    r = addr(city="עפולה", neighborhood="גבעת המורה", property_type="דירה", rooms=4, monthly_rent=5000)
    cov = r["data_coverage"]
    eq((r["mode"], r["subject"]["source"], cov["scope"], r["subject"]["neighborhood"]),
       ("rent", "address", "neighborhood", "גבעת המורה"), "דוח לשכונה")
    # pid(1) הוא עכשיו מודעה ככל האחרות, והעותק שלו ביד2 נספר פעם אחת
    eq(cov["sources"], {"site": 3, "yad2": 2, "madlan": 1}, "מקורות בדוח לשכונה")
    eq((r["stats"]["median"], r["stats"]["subject_diff_pct"]), (4500, 11), "פער מהחציון בדוח לשכונה")
    r = addr(city="עפולה", street="הנרקיס", house_number="12", property_type="דירה", rooms=4)
    eq((r["data_coverage"]["scope"], r["subject"]["address"], r["stats"].get("subject_diff_pct")),
       ("neighborhood", "הנרקיס 12", None), "שכונה מהרחוב, בלי מחיר - בלי פער")
    r = addr(city="עפולה", neighborhood="שכונה שאין", property_type="דירה")
    eq((r["error"], sorted(r["neighborhoods"])), ("neighborhood_not_found", ["גבעת המורה", "העיר העתיקה"]),
       "שכונה שלא זוהתה - הרשימה בעיר")
    eq(addr(city="עפולה", neighborhood="גבעת המורה").get("error"), "type_required", "בלי סוג לא מנחשים")
    # בלי רחוב ושכונה - לכל העיר (20280331100000); בלי עיר - עדיין address_required
    r = addr(city="עפולה", property_type="דירה", rooms=4)
    eq((r.get("error"), r["data_coverage"]["scope"], r["subject"]["neighborhood"]),
       (None, "city", None), "בלי רחוב ושכונה - דוח לכל העיר")
    eq(addr(property_type="דירה").get("error"), "address_required", "בלי עיר")
    eq(addr(city="עיר שאין", street="הרצל", property_type="דירה").get("error"), "city_not_found", "עיר לא מוכרת")
    eq(addr(agent=BASIC, city="עפולה", street="הרצל", property_type="דירה").get("error"),
       "tier_required", "לכתובת - רק במסלול בתשלום")
    eq(addr(agent=AGENT, city="עפולה", street="הרצל", property_type="דירה").get("error"),
       None, "לכתובת - גם ב-PROFESSIONAL (20280327120000)")
    # דוח המכר לכתובת: אותו גייט (סעיף 5 במיגרציה). סוג לא מוכר נבדק מיד אחרי
    # הגייט, ולכן הוא מראה שעברנו אותו בלי להריץ את הליבה.
    def sale_gate(agent):
        out = cdp.psql(sql_text=f"select (public.agent_cma_report_address('{agent}', 'עפולה', 'הרצל', '1', 'סוג-שאינו'))->>'error'")
        return out.strip()
    eq(sale_gate(BASIC), "tier_required", "מכירה לכתובת - רק במסלול בתשלום")
    eq(sale_gate(AGENT), "unknown_property_type", "מכירה לכתובת - גם ב-PROFESSIONAL")
    eq(sale_gate(ELITE), "unknown_property_type", "מכירה לכתובת - Elite")
    r = addr(city="מבואות הגלבוע", street="האלון", property_type="מבני תעשייה", size_sqm=800, rent_per_sqm=40)
    eq((r["segment"], r["data_coverage"]["scope"], r["subject"]["monthly_rent"], r["stats"]["median"]),
       ("commercial", "market", 32000, 45), "מפעל לפי כתובת (המפעל שבמערכת נספר כמודעה)")
    r = json.loads(cdp.psql(sql_text="""select public.rent_cma_report_address('{"city":"עפולה","neighborhood":"גבעת המורה","property_type":"דירה","rooms":4}')::text"""))
    eq(r["data_coverage"]["scope"], "neighborhood", "הטופס ב-CRM")

    # 7. יישוב קטן (20280329090000): במבואות הגלבוע אין דירות להשכרה. עד כאן הסולם
    # נגמר ביישוב בלי סטטיסטיקה; עכשיו אותו מספר חדרים בשוק המקומי (עפולה).
    # המיגרציה מחליפה גם את cma_report_core, ולכן היא אחרונה בבדיקה.
    def gilboa():
        return addr(city="מבואות הגלבוע", street="האלון", property_type="דירה", rooms=4, monthly_rent=4000)
    eq(gilboa()["data_coverage"]["scope"], "city", "לפני ההרחבה - נשאר ביישוב")
    cdp.psql(NEARBY)
    cdp.psql(NEARBY)  # אידמפוטנטית
    r = gilboa()
    cov = r["data_coverage"]
    eq((cov["status"], cov["scope"], cov["rooms_band"], cov["cities"], cov["own_city_count"]),
       ("ok", "market", 0.5, ["עפולה"], 0), "יישוב קטן - אותו מספר חדרים בשוק המקומי")
    if any(c["rooms"] is not None and abs(c["rooms"] - 4) > 0.5 for c in r["comparables"]):
        fail("דירה בגודל אחר בהשוואה ביישובים הסמוכים")
    # ובעיר שיש בה - שום דבר לא זז
    eq(report(10)["data_coverage"]["scope"], "city", "עפולה נשארת ביישוב")
    # ימים באוויר לפי שעון ישראל (20280331110000). הסשן כאן ב-UTC, כמו במסד, ולכן
    # בגרסה הקודמת זה יצא 19 בין 22:00 ל-24:00 UTC
    cdp.psql(DAYS_TZ)
    cdp.psql(DAYS_TZ)  # אידמפוטנטית
    eq(report(1)["stats"]["median_days_listed"], 20, "ימים באוויר")
    # יישוב בלי שוק מקומי: שלבי השוק מדולגים, ולא "הורחב ליישובים הסמוכים" על היישוב עצמו
    cdp.psql(sql_text=f"update public.cities set market_slug = null where id = '{GILBOA}'")
    cov = gilboa()["data_coverage"]
    eq((cov["scope"], cov["cities"]), ("city", None), "בלי שוק מקומי - נשאר ביישוב")
    out = cdp.psql(sql_text="""select public.cma_link_share(null, '{"deal_type":"rent","city":"עפולה","neighborhood":"גבעת המורה","property_type":"דירה","rooms":4}')::text""")
    link = json.loads(out)
    stored = json.loads(cdp.psql(sql_text=f"select report::text from public.cma_links where id = '{link['id']}'"))
    eq((stored["mode"], stored["subject"]["source"]), ("rent", "address"), "הקישור מחושב מחדש כדוח שכירות")

    # 7. יישוב שהסורק לא ראה בו מודעה מעל listing_supply_stale_days - בלי הלוחות
    cdp.psql(sql_text="update public.listing_inventory set last_seen_at = now() - interval '10 days'")
    eq(report(1)["data_coverage"]["sources"], {"site": 4}, "לוח שלא נסרק - לא נכנס (עד הצעד בלי חדרים)")

    print("✓ דוח CMA לשכירות: מחירים מבוקשים, שכונה/עיר/אזור, סף, ומכירה בלי שינוי")


if __name__ == "__main__":
    main()
