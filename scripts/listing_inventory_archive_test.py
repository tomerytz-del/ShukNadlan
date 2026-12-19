#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מאגר המודעות שירדו (20280406090000): ליד חוזר, שמירה לשנתיים וחיפוש ב-CRM.

18.12.2026, עפולה: 25-29 לידים יצאו על מודעות שהיו באוויר מאמצע נובמבר. הליד
הראשון נמחק אחרי 30 יום, scraped_lead_id התאפס, והתנאי "30 יום מ-lead_offered_at"
פתח את המודעה שוב. הבדיקה מריצה את אותו רצף פעם מול הגוף הקודם (שם הליד השני
חייב לצאת, אחרת הבדיקה אינה בודקת כלום) ופעם מול המיגרציה החדשה, ובודקת:
  - מודעה שנשארה באוויר אינה מקבלת ליד שני;
  - מודעה שירדה וחזרה מקבלת ליד שוב, וחזרה שקדמה לליד אינה פותחת אותו;
  - הניקוי מוחק רק מה שירד לפני יותר משנתיים, ושומר מקור של עותק חי;
  - agent_board_removed_search מחזירה רק מודעות שירדו, בטווח, עם מספר החזרות;
  - הליבה המשותפת לגבריאלה (20280409090000): שכונה, רחוב, מסחרי רק כשביקשו,
    וסוג בכתיב של האתר משני הצדדים.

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
NEW = MIGS / "20280406090000_listing_inventory_archive.sql"
CORE = MIGS / "20280409090000_board_removed_search_core.sql"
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
    # עמודות שקיימות בפרודקשן (שכונה מפוענחת, רחוב, ללא תיווך) ואינן בתשתית
    base.psql(DB, sql_text="""
      alter table public.listing_inventory add column if not exists neighborhood_id uuid;
      alter table public.listing_inventory add column if not exists street text;
      alter table public.listing_inventory add column if not exists no_broker text;
    """)
    base.psql(DB, RELISTS)
    base.psql(DB, COMMERCIAL)
    if with_new:
        base.psql(DB, NEW)
        base.psql(DB, NEW)  # אידמפוטנטית
        base.psql(DB, CORE)
        base.psql(DB, CORE)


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

    # 5. הליבה המשותפת לגבריאלה (service_role, בלי סוכן/ת מחובר/ת).
    HOOD = "44444444-4444-4444-4444-444444444444"
    q(f"""
      update public.listing_inventory set neighborhood = 'שכונת גבעת המורה', street = 'יפה ירקוני' where {ref(4)};
      update public.listing_inventory set neighborhood_id = '{HOOD}', street = 'הרצל' where {ref(6)};
      update public.listing_inventory set property_type = 'משרדים', is_commercial = true where {ref(2)};
      update public.listing_inventory set property_type = 'גג/ פנטהאוז' where {ref(3)};
    """)
    def core(f, pick=None):
        pick = pick or ("coalesce((select string_agg(substring(x->>'url' from '[^/]+$'), ',' order by x->>'url') "
                        "from jsonb_array_elements(r->'items') x), '') || coalesce(r->>'error', '')")
        return f"""set test.agent = '';
                   select {pick} from (select public._board_removed_search_core('{f}'::jsonb, 5) as r) s"""
    W = f'"cities":["{CITY}"],"removed_within_days":730'
    base.eq(core(f'{{{W}}}'), "a3,a4,a6", "בלי סוג: מגורים בלבד (a2 משרד), ובלי סוג עסקה - שניהם")
    base.eq(core(f'{{{W},"property_types":["משרדים"]}}'), "a2", "ביקשו משרדים: גם מסחרי")
    base.eq(core(f'{{{W},"property_types":["מסחרי"]}}'), "a2", "ביקשו 'מסחרי': כל מסחרי")
    base.eq(core(f'{{{W},"property_types":["מיני פנטהאוז"]}}'), "a3", "מיני פנטהאוז הוא גג/פנטהאוז במודעה")
    base.eq(core(f'{{{W},"neighborhood_text":"גבעת*המורה"}}'), "a4", "שכונה לפי הטקסט במודעה")
    base.eq(core(f'{{{W},"neighborhood_ids":["{HOOD}"]}}'), "a6", "שכונה מפוענחת")
    base.eq(core(f'{{{W},"neighborhood_ids":["{HOOD}"],"neighborhood_text":"גבעת המורה"}}'), "a4,a6", "שכונה: מזהה או טקסט")
    base.eq(core(f'{{{W},"street_words":["ירקוני","יפה"]}}'), "a4", "רחוב: כל המילים, בכל סדר")
    base.eq(core(f'{{{W},"street_words":["יפה","בן"]}}'), "", "רחוב: מילה שאינה ברחוב")
    base.eq(core(f'{{"city_ids":["33333333-3333-3333-3333-333333333333"],"removed_within_days":730,"deal_type":"sale"}}'),
            "a3,a4,a6", "עיר מפוענחת (city_ids)")
    base.eq(core('{"removed_within_days":730}'), "invalid_filters", "בלי עיר אין סריקה של כל הארץ")
    base.eq(core('{"cities":["לא קיימת"],"removed_within_days":730}', pick="(r->>'status') || (r->>'total')"),
            "ok0", "עיר שאינה ידועה: אפס ולא שגיאה")
    q(f"update public.cities set name = 'שם אחר' where name = '{CITY}'")
    base.eq(core(f'{{{W}}}'), "a3,a4,a6", "עיר שאינה בטבלת הערים: לפי השם במודעות")
    q(f"update public.cities set name = '{CITY}' where name = 'שם אחר'")
    ids = ",".join(f'"{i:08d}-0000-4000-8000-000000000000"' for i in range(80)) + ',"33333333-3333-3333-3333-333333333333"'
    base.eq(core(f'{{"city_ids":[{ids}],"removed_within_days":730}}'), "a3,a4,a6", "שוק של 81 ערים")
    q(f"update public.listing_inventory set property_type = 'דו-משפחתי' where {ref(6)}")
    base.eq(core(f'{{{W},"property_types":["דו משפחתי"]}}'), "a6", "סוג: מקף ורווח הם אותו סוג")
    q(f"update public.listing_inventory set property_type = 'דירה', is_commercial = true where {ref(6)}")
    base.eq(core(f'{{{W},"property_types":["דירה"]}}'), "a4", "ביקשו דירה: לא מודעה מהמדור המסחרי")
    base.eq(core(f'{{{W},"property_types":["דירה","משרדים"]}}'), "a2,a4",
            "דירה ומשרדים יחד: המשרד כן, מודעה מסחרית מסוג דירה לא")
    q(f"update public.listing_inventory set is_commercial = false where {ref(6)}")
    base.eq(core(f'{{{W}}}', pick="(select string_agg(k, ',' order by k) from jsonb_object_keys(r->'items'->0) k "
                                  "where k in ('id', 'no_broker', 'relists', 'price_was'))"),
            "id,no_broker,price_was,relists", "השדות שגבריאלה צריכה")
    if '"invalid_filters"' not in search(f'{{"cities":["{CITY}"]}}'):
        base.fail("העטיפה ל-CRM קיבלה חיפוש בלי סוג עסקה")
    base.eq(found(f'{{"deal_type":"sale","cities":["{CITY}"],"removed_within_days":730,"property_types":["משרדים"]}}'),
            "a2:0", "ה-CRM עובר באותה ליבה")
    if q("select count(*) from pg_roles where rolname = 'authenticated'") == "1":
        base.eq("select has_function_privilege('authenticated', 'public._board_removed_search_core(jsonb, int)', 'execute')::text",
                "false", "הליבה פתוחה לדפדפן")

    print("✓ ליד חוזר רק אחרי ירידה וחזרה, שמירה לשנתיים, וחיפוש מודעות שירדו (CRM וגבריאלה)")


if __name__ == "__main__":
    main()
