#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מודעות מסחריות מיד2 וממדלן: למלאי, בלי לידים ובלי התראות (20280323090000).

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
import cma_deal_pool_test as cdp  # noqa: E402

base = mb.base
DB = base.DB
NEW = ROOT / "supabase/migrations/20280323090000_listing_inventory_commercial.sql"
CITY = "עפולה-בדיקה"

# המסווגים האמיתיים, מהמיגרציה האחרונה שמגדירה כל אחד מהם (לא העתק ביד).
def type_funcs():
    return "".join(cdp.function_sql(cdp.latest_definition(n), n)
                   for n in ("property_type_class", "board_listing_kind"))


def item(ref, ptype, price, extra=""):
    return (
        "jsonb_build_object('url', 'https://www.yad2.co.il/realestate/item/%s', "
        "'deal_type', 'rent', 'property_type', '%s', 'price', %s, 'size_sqm', 400%s)"
        % (ref, ptype, price, extra)
    )


def arr(*items):
    return "jsonb_build_array(" + ", ".join(items) + ")"


def sync(array, city=CITY):
    return base.psql(DB, sql_text=f"""
      select (r->>'new_leads') || '|' || coalesce(r->>'commercial', '-')
        from (select public.listing_inventory_sync('yad2', '{city}', {array}, false) as r) s
    """)


def col(ref, expr):
    return f"select {expr} from public.listing_inventory where source = 'yad2' and url like '%/{ref}'"


def lead_of(ref):
    return base.psql(DB, sql_text=col(ref, "(scraped_lead_id is not null)::text"))


RESIDENTIAL = [item("r%d" % k, "דירה", 4000 + k * 100, ", 'rooms', 3") for k in range(4)]
SHOP = item("shop1", "חנויות/שטח מסחרי", 12000)
FACTORY = item("fac1", "מבני תעשייה", "null",
               ", 'segment', 'commercial', 'price_per_sqm', 45, 'price_vat', 'plus_vat'")
# אותה מודעה בסנכרון הבא: בלי segment, ועם ערך מע"מ שאינו מוכר.
FACTORY_AGAIN = item("fac1", "מחסן-לא-מוכר", "null", ", 'price_per_sqm', 45, 'price_vat', 'maybe'")


def scenario():
    """זריעה של מגורים, ואז הופעה ראשונה של מסחרי ושל דירה חדשה."""
    sync(arr(*RESIDENTIAL))                                   # זריעה
    return sync(arr(*RESIDENTIAL, SHOP, FACTORY,
                    item("r9", "דירה", 5000, ", 'rooms', 3")))  # עיר שכבר נזרעה


def main():
    # 1. הגוף הקודם: המודעה המסחרית פותחת ליד, אחרת הבדיקה אינה משחזרת דבר.
    mb.fresh_db(with_fix=True)
    base.psql(DB, sql_text=type_funcs())
    scenario()
    if lead_of("shop1") != "true":
        base.fail("הגוף הקודם לא פתח ליד למודעה מסחרית - הבדיקה אינה משחזרת את הבעיה")

    # 2. הגוף החדש, פעמיים (אידמפוטנטית).
    mb.fresh_db(with_fix=True)
    base.psql(DB, sql_text=type_funcs())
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

    base.eq(col("fac1", "concat_ws('|', is_commercial::text, (price is null)::text, price_per_sqm, price_vat)"),
            "true|true|45|plus_vat", "מחיר למ\"ר / מע\"מ / סימון כפי שנשלחו")
    # חנות בלי segment: מסחרית לפי הסוג.
    base.eq(col("shop1", "is_commercial::text"), "true", "חנות בלי segment לפי הסוג")

    # פריט בלי segment (וסוג שאינו מוכר) אינו מחזיר מודעה מסחרית ללידים, וערך מע"מ לא מוכר נזרק.
    sync(arr(*RESIDENTIAL, SHOP, FACTORY_AGAIN))
    base.eq(col("fac1", "concat_ws('|', is_commercial::text, price_vat)"), "true|plus_vat",
            "סימון מסחרי ומע\"מ אחרי סנכרון בלי segment")
    base.eq(col("fac1", "(scraped_lead_id is not null)::text"), "false", "מסחרית שהפכה לליד")

    # "סטודיו/ לופט" של יד2 הוא דירה ולא מסחרי.
    sync(arr(*RESIDENTIAL, SHOP, FACTORY, item("st1", "סטודיו/ לופט", 3500, ", 'rooms', 1")))
    base.eq(col("st1", "is_commercial::text"), "false", "סטודיו/ לופט סומן מסחרי")

    # segment בכתיב אחר נופל לסיווג לפי הסוג, ו"חנויות/ שטח מסחרי" (רווח אחרי הלוכסן, כמו ביד2) מוכר.
    sync(arr(*RESIDENTIAL, SHOP, FACTORY,
             item("big1", "מבני תעשייה", 30000, ", 'segment', 'Commercial'"),
             item("shop2", "חנויות/ שטח מסחרי", 9000)))
    for ref in ("big1", "shop2"):
        base.eq(col(ref, "concat_ws('|', is_commercial::text, (scraped_lead_id is not null)::text)"),
                "true|false", f"{ref} לא זוהתה מסחרית")

    base.eq(f"""select commercial::text from public.listing_inventory_sync_log
                 where city = '{CITY}' order by created_at desc, id desc limit 1""",
            "4", "מספר המסחריות ביומן")

    # מדור מסחרי שמתחיל להישלח יום אחרי הזריעה אינו "השלמה" שמשתיקה דירה חדשה:
    # 3 דירות בזריעה, ואז 3 + דירה חדשה + 10 מסחריות (פי 2 מהזריעה רק עם המסחריות).
    other = "בית שאן-בדיקה"
    flats = [item("b%d" % k, "דירה", 4000 + k * 100, ", 'rooms', 3") for k in range(3)]
    sync(arr(*flats), other)
    shops = [item("c%d" % k, "משרדים", 8000 + k, ", 'segment', 'commercial'") for k in range(10)]
    out = sync(arr(*flats, item("new1", "דירה", 4700, ", 'rooms', 3"), *shops), other)
    if out != "1|10" or lead_of("new1") != "true":
        base.fail(f"מסחריות הפכו את המנה להשלמה והשתיקו דירה חדשה: {out}")

    # אותו מקרה כשהקליטה מפצלת: המסחריות בחלק הראשון, והדירה החדשה באחרון. כל חלק
    # נושא את המנה המלאה (14), ובלי p_batch_commercial החלק האחרון נשפט כהשלמה.
    def chunked(city, ref, batch_commercial):
        bc = "null" if batch_commercial is None else str(batch_commercial)
        sync(arr(*flats), city)
        base.psql(DB, sql_text=f"""
          select public.listing_inventory_sync('yad2', '{city}', {arr(*shops)}, true, 14, {bc}) is not null""")
        return base.psql(DB, sql_text=f"""
          select (r->>'new_leads') from (select public.listing_inventory_sync('yad2', '{city}',
                   {arr(*flats, item(ref, "דירה", 4700, ", 'rooms', 3"))}, false, 14, {bc}) as r) s""")
    if chunked("גבע-בדיקה", "nA", None) != "0":
        base.fail("בלי p_batch_commercial המנה המפוצלת אמורה להישפט כהשלמה - הבדיקה אינה בודקת כלום")
    out = chunked("נוריה-בדיקה", "nB", 10)
    if out != "1":
        base.fail(f"מנה מפוצלת עם p_batch_commercial השתיקה דירה חדשה: {out}")

    print("✓ מודעות מסחריות נכנסות למלאי בלי ליד, ומחיר למ\"ר ומע\"מ נשמרים כפי שנשלחו")


if __name__ == "__main__":
    main()
