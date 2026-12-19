#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""זריעה של עיר חדשה בכמה מנות נשארת שקטה עד המנה הסופית.

16.12.2026: הסנכרון הראשון של טבריה ביד2 נשלח במנות חלקיות (157, 400, ואז
מנות של 100), וכל מנה של 100 פתחה לידים - 800 בסך הכל. הבדיקה מריצה את אותו
רצף על Postgres מקומי, פעם מול הגוף הקודם (שם הבאג חייב להופיע, אחרת הבדיקה
אינה בודקת כלום) ופעם מול המיגרציה החדשה.

    python3 scripts/listing_sync_multi_batch_test.py

התשתית (תפקידים, טבלאות, scraped_lead_add) מגיעה מ-board_cross_source_test.py,
ושרשרת המיגרציות של הפונקציה מוחלת עליה לפי הסדר.
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
os.environ.setdefault("BOARD_CROSS_SOURCE_DB", "listing_sync_multi_batch_test")
import board_cross_source_test as base  # noqa: E402

DB = base.DB
MIGS = ROOT / "supabase/migrations"
CHAIN = [
    MIGS / "20280118100000_listing_inventory_street.sql",
    MIGS / "20280226090000_listing_sync_partial.sql",
    MIGS / "20280229090000_listing_sync_partial_union.sql",
]
NEW = MIGS / "20280321090000_listing_sync_multi_batch_seed.sql"
# ההשלמה נשפטת מול המנה המלאה כשהקליטה מפצלת אותה (p_batch_total).
TOTAL = MIGS / "20280322090000_listing_sync_batch_total.sql"
CITY = "טבריה"


def fresh_db(with_fix: bool):
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    base.psql(DB, sql_text=base.SETUP)
    base.psql(DB, sql_text=base.FIXTURES)
    base.psql(DB, base.HISTORY)
    base.psql(DB, sql_text=base.facebook_helpers())
    base.psql(DB, sql_text="""
      create function public._listing_supply_pool() returns text language sql as
        $f$ select ' and not coalesce(i.is_duplicate, false)' $f$;
      create function public.client_board_matches() returns text language sql as
        $f$ select $q$not coalesce((to_jsonb(i) ->> 'is_duplicate')::boolean, false)$q$ $f$;
    """)
    base.psql(DB, base.MIG)
    base.psql(DB, base.FEATURES)
    base.psql(DB, base.MADLAN_LEAD)
    for path in CHAIN:
        base.psql(DB, path)
    if with_fix:
        base.psql(DB, NEW)
        base.psql(DB, NEW)  # אידמפוטנטית
        base.psql(DB, TOTAL)
        base.psql(DB, TOTAL)


def items(prefix, n, start=0):
    parts = []
    for k in range(start, start + n):
        parts.append(
            "jsonb_build_object('url', 'https://www.yad2.co.il/realestate/item/%s%d', "
            "'deal_type', 'sale', 'rooms', 4, 'price', %d, 'property_type', 'דירה', "
            "'phone', '05%08d')" % (prefix, k, 1500000 + k * 1000, 20000000 + k)
        )
    return "jsonb_build_array(" + ", ".join(parts) + ")"


def sync(city, array, partial, total=None):
    """new_leads|seeded"""
    extra = f", {total}" if total is not None else ""
    return base.psql(DB, sql_text=f"""
      select (r->>'new_leads') || '|' || (r->>'seeded')
        from (select public.listing_inventory_sync('yad2', '{city}', {array}, {str(partial).lower()}{extra}) as r) s
    """)


def split_after_closed_seed(city, prefix, with_total):
    """זריעה סגורה של 3, ואז מנה של 12 שהקליטה מפצלת לחלקים של 4 (כמו 157 ואז
    1,357 בחלקים של 100). בקריאה אחת זו השלמה שקטה (פי 2 ומעלה מהזריעה)."""
    sync(city, items(prefix, 3), False)
    total = 12 if with_total else None
    out = []
    for start in (0, 4, 8):
        out.append(sync(city, items(prefix, 4, start), start != 8, total))
    return out


def leads(city):
    return int(base.psql(DB, sql_text=f"""
      select count(*) from public.listing_inventory
       where source = 'yad2' and city = '{city}' and scraped_lead_id is not null
    """))


def tiberias_sequence():
    """הרצף של 16.12: זריעה, השלמה, ואז מנות קטנות עם מודעות חדשות."""
    out = []
    out.append(sync(CITY, items("a", 3), True))          # זריעה
    out.append(sync(CITY, items("a", 7, 3), True))       # השלמה, פי 2 ומעלה
    out.append(sync(CITY, items("a", 2, 10), True))      # מנה קטנה, מודעות חדשות
    out.append(sync(CITY, items("a", 2, 12), True))
    out.append(sync(CITY, items("a", 2, 14), False))     # המנה הסופית
    return out


def main():
    # 1. הגוף הקודם: הבאג חייב להופיע, אחרת הבדיקה אינה מכסה אותו.
    fresh_db(with_fix=False)
    tiberias_sequence()
    if leads(CITY) == 0:
        base.fail("הגוף הקודם לא פתח לידים במנות הקטנות - הבדיקה אינה משחזרת את הבאג")

    # 2. הגוף החדש.
    fresh_db(with_fix=True)
    seq = tiberias_sequence()
    if leads(CITY) != 0:
        base.fail(f"זריעה בכמה מנות פתחה {leads(CITY)} לידים: {seq}")
    if any(not s.endswith("|true") for s in seq):
        base.fail(f"מנה בזריעה לא סומנה seeded: {seq}")
    if base.psql(DB, sql_text=f"""
      select count(*) from public.listing_inventory
       where source = 'yad2' and city = '{CITY}' and not from_seed
    """) != "0":
        base.fail("מודעה מהזריעה נשארה בלי from_seed")

    # אחרי המנה הסופית הזריעה סגורה: מודעה חדשה פותחת ליד. 13 פריטים - פחות
    # מפי 2 מההשלמה האחרונה (7), כדי שכלל ההשלמה הקיים (v_catchup) לא יחול.
    after = sync(CITY, items("a", 12) + " || " + items("a", 1, 16), False)
    if not after.startswith("1|") or leads(CITY) != 1:
        base.fail(f"אחרי הזריעה מודעה חדשה לא פתחה ליד: {after}, {leads(CITY)}")

    # זריעה בקריאה אחת נסגרת מיד.
    other = "יבנאל"
    sync(other, items("b", 3), False)
    nxt = sync(other, items("b", 4), False)
    if not nxt.startswith("1|") or leads(other) != 1:
        base.fail(f"זריעה בקריאה אחת לא נסגרה: {nxt}")

    # זריעה חלקית שלא נסגרה פתוחה שש שעות לכל היותר.
    stale = "מגדל"
    sync(stale, items("c", 3), True)
    base.psql(DB, sql_text=f"""
      update public.listing_inventory_seeds set seeded_at = now() - interval '7 hours'
       where source = 'yad2' and city = '{stale}';
      update public.listing_inventory_sync_log set created_at = now() - interval '7 hours'
       where source = 'yad2' and city = '{stale}';
    """)
    late = sync(stale, items("c", 1, 3), True)
    if not late.startswith("1|") or leads(stale) != 1:
        base.fail(f"זריעה חלקית ישנה (7 שעות) עדיין שקטה: {late}")

    # מנה גדולה שהקליטה פיצלה אחרי זריעה סגורה (ביקורת #1654). בלי גודל המנה
    # המלאה כל חלק נשפט לבד ופותח לידים - כך הבדיקה מוכיחה שהיא מכסה משהו.
    control = "פוריה"
    split_after_closed_seed(control, "d", with_total=False)
    if leads(control) == 0:
        base.fail("פיצול בלי p_batch_total לא פתח לידים - הבדיקה אינה משחזרת את הבאג")
    big = "כנרת"
    parts = split_after_closed_seed(big, "e", with_total=True)
    if leads(big) != 0:
        base.fail(f"מנה מפוצלת אחרי זריעה סגורה פתחה {leads(big)} לידים: {parts}")
    if base.psql(DB, sql_text=f"""
      select item_count from public.listing_inventory_seeds where source = 'yad2' and city = '{big}'
    """) != "12":
        base.fail("ההשלמה לא רשמה את גודל המנה המלאה")
    # זריעה ראשונה שהקליטה פיצלה נרשמת בגודל המנה המלאה, לא של החלק הראשון -
    # אחרת סריקה מלאה רגילה תוך יומיים נראית כהשלמה ומודעות חדשות בה שותקות.
    # (כשכל חלק נושא p_batch_total גם החלק השני מתקן את הרישום, כהשלמה; הבדיקה
    # שומרת על התוצאה, לא על השורה שכותבת אותה.)
    first = "רביד"
    for start in (0, 4, 8):
        sync(first, items("f", 4, start), start != 8, 12)
    if base.psql(DB, sql_text=f"""
      select item_count from public.listing_inventory_seeds where source = 'yad2' and city = '{first}'
    """) != "12":
        base.fail("זריעה מפוצלת נרשמה בגודל החלק הראשון")
    # 17 = פחות מפי 2 מ-12, ופי 2 ומעלה מ-4 (גודל החלק): רק הרישום הנכון פותח לידים.
    fresh = sync(first, items("f", 12) + " || " + items("f", 5, 12), False, 17)
    if not fresh.startswith("5|"):
        base.fail(f"סריקה כפולה בגודלה אחרי זריעה מפוצלת לא פתחה לידים: {fresh}")

    # והזריעה נסגרת במנה הסופית: הסריקה הבאה, עם מודעה חדשה אחת, פותחת ליד.
    again = sync(big, items("e", 13), False, 13)
    if not again.startswith("1|") or leads(big) != 1:
        base.fail(f"אחרי מנה מפוצלת מודעה חדשה לא פתחה ליד: {again}")

    print("✓ זריעה בכמה מנות שקטה עד המנה הסופית, ונסגרת אחריה או אחרי שש שעות")
    print("✓ מנה שהקליטה פיצלה נשפטת כהשלמה לפי גודלה המלא")


if __name__ == "__main__":
    main()
