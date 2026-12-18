#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מאגר המודעות שירדו (20280327090000): ליד חוזר, שמירה לשנתיים וחיפוש ב-CRM.

18.12.2026, עפולה: 25-29 לידים יצאו על מודעות שהיו באוויר מאמצע נובמבר. הליד
הראשון נמחק אחרי 30 יום, scraped_lead_id התאפס, והתנאי "30 יום מ-lead_offered_at"
פתח את המודעה שוב. הבדיקה מריצה את אותו רצף פעם מול הגוף הקודם (שם הליד השני
חייב לצאת, אחרת הבדיקה אינה בודקת כלום) ופעם מול המיגרציה החדשה, ובודקת:
  - מודעה שנשארה באוויר אינה מקבלת ליד שני;
  - מודעה שירדה וחזרה מקבלת ליד שוב, וחזרה שקדמה לליד אינה פותחת אותו;
  - הניקוי מוחק רק מה שירד לפני יותר משנתיים, ושומר מקור של עותק חי;
  - agent_board_removed_search מחזירה רק מודעות שירדו, בטווח, עם מספר החזרות.

    python3 scripts/listing_inventory_archive_test.py

התשתית מגיעה מ-listing_sync_multi_batch_test.py (שמשתמש ב-board_cross_source_test.py).
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
os.environ.setdefault("BOARD_CROSS_SOURCE_DB", "listing_inventory_archive_test")
import listing_sync_multi_batch_test as mb  # noqa: E402
import cma_deal_pool_test as cdp  # noqa: E402

base = mb.base
DB = base.DB
MIGS = ROOT / "supabase/migrations"
RELISTS = MIGS / "20280205090000_listing_inventory_relists.sql"
COMMERCIAL = MIGS / "20280323090000_listing_inventory_commercial.sql"
NEW = MIGS / "20280327090000_listing_inventory_archive.sql"
CITY = mb.CITY
AGENT = "00000000-0000-0000-0000-0000000000aa"

# מה שהמיגרציה קוראת לו ואינו בתשתית: המסווגים האמיתיים, ותחליפים פשוטים לשאר.
STUBS = f"""
create or replace function public.current_agent_id() returns uuid language sql stable
  as $f$ select nullif(current_setting('test.agent', true), '')::uuid $f$;
create or replace function public.city_ids_for_name(p text) returns uuid[] language sql stable
  as $f$ select array(select c.id from public.cities c where c.name = p) $f$;
create or replace function public.crm_update_propose(text, text, text, text, text) returns void
  language sql as $f$ select $f$;
"""


def setup(with_new):
    mb.fresh_db(with_fix=True)
    base.psql(DB, sql_text="".join(cdp.function_sql(cdp.latest_definition(n), n)
                                   for n in ("property_type_class", "board_listing_kind",
                                             "board_listing_site_type")))
    base.psql(DB, sql_text=STUBS)
    base.psql(DB, RELISTS)
    base.psql(DB, COMMERCIAL)
    if with_new:
        base.psql(DB, NEW)
        base.psql(DB, NEW)  # אידמפוטנטית


def q(sql):
    return base.psql(DB, sql_text=sql)


def ref(k):
    return f"url like '%/item/a{k}'"


def lifecycle(k, backdate_offer=True):
    """מה שקורה אחרי 30 יום: הליד נמחק, הניסיון ישן. lead_offered_at נשאר."""
    q(f"""
      delete from public.scraped_leads s using public.listing_inventory i
       where i.scraped_lead_id = s.id and i.{ref(k)};
      update public.listing_inventory
         set scraped_lead_id = null,
             lead_attempted_at = now() - interval '31 days'
             {", lead_offered_at = now() - interval '31 days'" if backdate_offer else ''}
       where {ref(k)};
    """)


def lead_of(k):
    return q(f"select (scraped_lead_id is not null)::text from public.listing_inventory where {ref(k)}")


def flow():
    """זריעה של 6, מודעה חדשה (a6) עם ליד, ואז 31 יום אחרי באותו צילום."""
    mb.sync(CITY, mb.items("a", 6), False)
    mb.sync(CITY, mb.items("a", 7), False)
    if lead_of(6) != "true":
        base.fail("מודעה חדשה אחרי הזריעה לא פתחה ליד - התשתית אינה תקינה")
    lifecycle(6)
    return mb.sync(CITY, mb.items("a", 7), False).split("|")[0]


def main():
    # 1. הגוף הקודם: אותה מודעה שבאוויר מקבלת ליד שני.
    setup(with_new=False)
    if flow() != "1":
        base.fail("הגוף הקודם לא פתח ליד שני למודעה שבאוויר - הבדיקה אינה משחזרת את הבעיה")

    # 2. הגוף החדש.
    setup(with_new=True)
    if flow() != "0" or lead_of(6) != "false":
        base.fail("מודעה שנשארה באוויר קיבלה ליד שני")

    # ירדה (צילום בלי a6) וחזרה: ליד שוב. מנה סופית אינה מסמנת הסרה למודעה שנראתה
    # ב-6 השעות האחרונות (v_protect_from), ולכן a6 "נראתה" לפני 7 שעות.
    q(f"update public.listing_inventory set last_seen_at = now() - interval '7 hours' where {ref(6)}")
    mb.sync(CITY, mb.items("a", 6), False)
    base.eq(f"select (removed_at is not null)::text from public.listing_inventory where {ref(6)}",
            "true", "a6 לא סומנה שירדה")
    if mb.sync(CITY, mb.items("a", 7), False).split("|")[0] != "1" or lead_of(6) != "true":
        base.fail("מודעה שירדה וחזרה לא קיבלה ליד")
    base.eq(f"""select count(*) from public.listing_inventory_relists r
                  join public.listing_inventory i on i.id = r.listing_id where i.{ref(6)}""",
            "1", "החזרה לא נרשמה")

    # החזרה הזו קדמה לליד שיצא ממנה: אחרי מחיקת הליד היא אינה פותחת עוד אחד.
    lifecycle(6, backdate_offer=False)
    if mb.sync(CITY, mb.items("a", 7), False).split("|")[0] != "0":
        base.fail("חזרה שקדמה לליד פתחה ליד נוסף")

    # "קפיצה" בזמן שהליד פתוח: הליד הוצע לפני 10 ימים, המודעה ירדה וחזרה, והליד
    # נמחק. היא לא יצאה מהשוק, ולכן אין ליד שני (החזרה לפני תום 30 ימי הליד).
    q(f"""update public.listing_inventory
             set lead_offered_at = now() - interval '10 days', last_seen_at = now() - interval '7 hours'
           where {ref(6)}""")
    mb.sync(CITY, mb.items("a", 6), False)
    mb.sync(CITY, mb.items("a", 7), False)
    lifecycle(6, backdate_offer=False)
    if mb.sync(CITY, mb.items("a", 7), False).split("|")[0] != "0":
        base.fail("מודעה שקפצה בזמן שהליד היה פתוח קיבלה ליד שני")

    # 3. הניקוי: מה שירד לפני יותר משנתיים נמחק, עם ההיסטוריה; מקור של עותק חי נשאר.
    q(f"""
      update public.listing_inventory set removed_at = now() - interval '2 years 1 day' where {ref(0)};
      update public.listing_inventory set removed_at = now() - interval '2 years 1 day' where {ref(1)};
      update public.listing_inventory set removed_at = now() - interval '700 days' where {ref(2)};
      update public.listing_inventory d set is_duplicate = true, duplicate_of = o.id, duplicate_match = '{{}}'::jsonb
        from public.listing_inventory o where o.{ref(1)} and d.{ref(3)};
      insert into public.listing_inventory_price_history (listing_id, source, city, deal_type, old_price, new_price)
        select id, source, city, deal_type, price + 1, price from public.listing_inventory where {ref(0)};
    """)
    base.eq("select public.listing_inventory_purge_removed()", "1", "מספר השורות שנמחקו")
    base.eq(f"select count(*) from public.listing_inventory where {ref(0)}", "0", "a0 (שנתיים ויום) לא נמחקה")
    base.eq(f"select count(*) from public.listing_inventory where {ref(1)}", "1", "מקור של עותק חי נמחק")
    base.eq(f"select count(*) from public.listing_inventory where {ref(2)}", "1", "a2 (700 יום) נמחקה")
    base.eq("select count(*) from public.listing_inventory_price_history h where not exists "
            "(select 1 from public.listing_inventory i where i.id = h.listing_id)", "0", "היסטוריה יתומה")

    # 4. החיפוש: רק מודעות שירדו, בטווח, וסינון מחיר. העיר נמצאת לפי city_id, כמו
    # בחיפוש של מה שבאוויר, ובתשתית אין לטבריה שורה ב-cities.
    q(f"""
      insert into public.cities (id, name) values ('33333333-3333-3333-3333-333333333333', '{CITY}');
      update public.listing_inventory set city_id = '33333333-3333-3333-3333-333333333333' where city = '{CITY}';
      update public.listing_inventory set removed_at = now() - interval '5 days' where {ref(4)};
      update public.listing_inventory set removed_at = now() - interval '3 days' where {ref(6)};
      -- a3 עותק של a1, שירדה לפני יותר משנתיים: כאן a3 היא הנכס עצמו
      update public.listing_inventory set removed_at = now() - interval '10 days' where {ref(3)};
      -- חניה אינה מגורים ואינה מוצגת
      update public.listing_inventory set property_type = 'חניה', removed_at = now() - interval '2 days' where {ref(5)};
    """)
    def rpc_sql(f, agent=AGENT, pick="r::text"):
        return f"""set test.agent = '{agent}';
                   select {pick} from (select public.agent_board_removed_search('{f}'::jsonb, 50) as r) s"""
    def search(f):
        return q(rpc_sql(f))
    def found(f):  # SQL ל-base.eq: "מודעה:חזרות", לפי הסדר
        return rpc_sql(f, pick="(select string_agg(substring(x->>'url' from '[^/]+$') || ':' || (x->>'relists'), ',' "
                               "order by x->>'url') from jsonb_array_elements(r->'items') x)")
    base.eq(found(f'{{"deal_type":"sale","cities":["{CITY}"]}}'), "a3:0,a4:0,a6:2", "30 יום: a3 (עותק בלי מקור בטווח), a4, ו-a6 עם החזרות")
    base.eq(found(f'{{"deal_type":"sale","cities":["{CITY}"],"removed_within_days":730}}'),
            "a2:0,a3:0,a4:0,a6:2", "730 יום (a1 ירדה לפני שנתיים ויום, a5 חניה)")
    base.eq(found(f'{{"deal_type":"sale","cities":["{CITY}"],"removed_within_days":730,"max_price":1503000}}'),
            "a2:0,a3:0", "מחיר עד")
    base.eq(found(f'{{"deal_type":"rent","cities":["{CITY}"],"removed_within_days":730}}'), "", "עסקה אחרת")
    # ירידת מחיר: a2 נשלחה במחיר גבוה ב-1 (old_price) ואז ירדה; a4 בלי היסטוריה.
    q(f"""insert into public.listing_inventory_price_history (listing_id, source, city, deal_type, old_price, new_price)
          select id, source, city, deal_type, price + 1000, price from public.listing_inventory where {ref(2)}""")
    base.eq(rpc_sql(f'{{"deal_type":"sale","cities":["{CITY}"],"removed_within_days":730}}',
                    pick="(select string_agg(coalesce(x->>'price_was', '-'), ',' order by x->>'url') "
                         "from jsonb_array_elements(r->'items') x) || '|' || (r->>'total')"),
            "1503000,-,-,-|4", "price_was ו-total")
    if '"too_many_cities"' not in search('{"deal_type":"sale","cities":["a","b","c","d","e","f"]}'):
        base.fail("יותר מ-5 ערים לא נדחו")
    if '"invalid_filters"' not in search(f'{{"deal_type":"sale","cities":["{CITY}"],"min_price":"x"}}'):
        base.fail("מחיר לא תקין לא נדחה")
    base.eq(rpc_sql(f'{{"deal_type":"sale","cities":["{CITY}"]}}', agent="", pick="coalesce(r::text, 'null')"),
            "null", "בלי סוכן/ת מחובר/ת")

    print("✓ ליד חוזר רק אחרי ירידה וחזרה, שמירה לשנתיים, וחיפוש מודעות שירדו")


if __name__ == "__main__":
    main()
