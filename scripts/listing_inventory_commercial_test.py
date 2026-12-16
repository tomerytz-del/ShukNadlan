#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מודעות מסחריות מיד2 וממדלן: למלאי, בלי לידים ובלי התראות (20280322090000).

הסנכרון הראשון שקט לפי מקור ועיר, לא לפי סוג נכס. בעיר שכבר נזרעה, מודעה
מסחרית שמופיעה לראשונה הייתה "מודעה חדשה" ופותחת ליד. הבדיקה מריצה את אותו
רצף פעם מול הגוף הקודם (שם הליד חייב להיפתח, אחרת הבדיקה אינה בודקת כלום)
ופעם מול המיגרציה החדשה, וגם: מחיר למ"ר ומע"מ נשמרים כפי שנשלחו, מסחרי נשאר
מסחרי, ומודעת מגורים חדשה עדיין פותחת ליד.

    python3 scripts/listing_inventory_commercial_test.py

התשתית מגיעה מ-listing_sync_multi_batch_test.py (שמשתמש ב-board_cross_source_test.py).
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
os.environ.setdefault("BOARD_CROSS_SOURCE_DB", "listing_inventory_commercial_test")
import listing_sync_multi_batch_test as mb  # noqa: E402

base = mb.base
DB = base.DB
NEW = ROOT / "supabase/migrations/20280322090000_listing_inventory_commercial.sql"
CITY = "עפולה-בדיקה"

# העתק מהפרודקשן (16.12.2026). הבדיקה אינה בודקת אותן, רק נשענת עליהן.
TYPE_FUNCS = r"""
create or replace function public.board_listing_kind(p_type text)
returns text language sql immutable set search_path = '' as $f$
  select case
    when t is null then null
    when t ~ '^מגרש' then 'land'
    when t ~ '(פנטהאוז|^גג|דירת גג)' then 'roof'
    when t ~ 'דירת גן' then 'garden'
    when t ~ '(קוטג|^בית פרטי|^דו משפחתי|^דו-משפחתי|^וילה)' then 'house'
    when t ~ '^(דירה|דופלקס|טריפלקס|יחידת דיור|סטודיו)' then 'unit'
  end
  from (select nullif(regexp_replace(btrim(coalesce(p_type, '')), '\s*/\s*', '/', 'g'), '') as t) s
$f$;
create or replace function public.property_type_class(p_type text)
returns text language sql immutable set search_path = '' as $f$
  select case
    when nullif(btrim(coalesce(p_type, '')), '') is null then null
    when btrim(p_type) in ('דירה', 'סטודיו/לופט') then 'dwelling'
    when btrim(p_type) in ('חנויות/שטח מסחרי', 'משרדים', 'מבני תעשייה', 'מחסן', 'סטודיו')
      then 'commercial'
    else null
  end
$f$;
"""


def item(ref, ptype, price, extra=""):
    return (
        "jsonb_build_object('url', 'https://www.yad2.co.il/realestate/item/%s', "
        "'deal_type', 'rent', 'property_type', '%s', 'price', %s, 'size_sqm', 400%s)"
        % (ref, ptype, price, extra)
    )


def arr(*items):
    return "jsonb_build_array(" + ", ".join(items) + ")"


def sync(array):
    return base.psql(DB, sql_text=f"""
      select (r->>'new_leads') || '|' || coalesce(r->>'commercial', '-')
        from (select public.listing_inventory_sync('yad2', '{CITY}', {array}, false) as r) s
    """)


def lead_of(ref):
    return base.psql(DB, sql_text=f"""
      select (scraped_lead_id is not null)::text from public.listing_inventory
       where source = 'yad2' and url like '%/{ref}'
    """)


RESIDENTIAL = [item("r%d" % k, "דירה", 4000 + k * 100, ", 'rooms', 3") for k in range(4)]
SHOP = item("shop1", "חנויות/שטח מסחרי", 12000)
FACTORY = item("fac1", "מבני תעשייה", "null",
               ", 'segment', 'commercial', 'price_per_sqm', 45, 'price_vat', 'plus_vat'")


def scenario():
    """זריעה של מגורים, ואז הופעה ראשונה של מסחרי ושל דירה חדשה."""
    sync(arr(*RESIDENTIAL))                                   # זריעה
    return sync(arr(*RESIDENTIAL, SHOP, FACTORY,
                    item("r9", "דירה", 5000, ", 'rooms', 3")))  # עיר שכבר נזרעה


def main():
    # 1. הגוף הקודם: המודעה המסחרית פותחת ליד, אחרת הבדיקה אינה משחזרת דבר.
    mb.fresh_db(with_fix=True)
    base.psql(DB, sql_text=TYPE_FUNCS)
    scenario()
    if lead_of("shop1") != "true":
        base.fail("הגוף הקודם לא פתח ליד למודעה מסחרית - הבדיקה אינה משחזרת את הבעיה")

    # 2. הגוף החדש, פעמיים (אידמפוטנטית).
    mb.fresh_db(with_fix=True)
    base.psql(DB, sql_text=TYPE_FUNCS)
    base.psql(DB, NEW)
    base.psql(DB, NEW)
    out = scenario()
    if out != "1|2":
        base.fail(f"צפוי ליד אחד (הדירה) ו-2 מסחריות: {out}")
    for ref in ("shop1", "fac1"):
        if lead_of(ref) != "false":
            base.fail(f"מודעה מסחרית {ref} פתחה ליד")
    if lead_of("r9") != "true":
        base.fail("מודעת מגורים חדשה לא פתחה ליד")

    got = base.psql(DB, sql_text="""
      select concat_ws('|', is_commercial::text, (price is null)::text, price_per_sqm, price_vat)
        from public.listing_inventory where url like '%/fac1'
    """)
    if got != "true|true|45|plus_vat":
        base.fail(f"מחיר למ\"ר / מע\"מ / סימון לא נשמרו כפי שנשלחו: {got}")

    # פריט בלי segment אינו מחזיר מודעה מסחרית ללידים, וערך מע"מ לא מוכר נזרק.
    sync(arr(*RESIDENTIAL, SHOP, FACTORY.replace("'segment', 'commercial', ", "")
             .replace("'plus_vat'", "'maybe'")))
    if base.psql(DB, sql_text="""
      select concat_ws('|', is_commercial::text, price_vat) from public.listing_inventory
       where url like '%/fac1'""") != "true|plus_vat":
        base.fail("סימון מסחרי או מע\"מ נדרסו בסנכרון הבא")

    # "סטודיו/ לופט" של יד2 הוא דירה ולא מסחרי.
    sync(arr(*RESIDENTIAL, SHOP, FACTORY, item("st1", "סטודיו/ לופט", 3500, ", 'rooms', 1")))
    if base.psql(DB, sql_text="""
      select is_commercial::text from public.listing_inventory where url like '%/st1'""") != "false":
        base.fail("סטודיו/ לופט סומן מסחרי")

    if base.psql(DB, sql_text=f"""
      select commercial::text from public.listing_inventory_sync_log
       where city = '{CITY}' order by created_at desc, id desc limit 1""") != "2":
        base.fail("היומן לא רשם את מספר המודעות המסחריות")

    print("✓ מודעות מסחריות נכנסות למלאי בלי ליד, ומחיר למ\"ר ומע\"מ נשמרים כפי שנשלחו")


if __name__ == "__main__":
    main()
