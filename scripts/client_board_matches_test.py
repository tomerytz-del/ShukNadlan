#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""התאמות ללקוח/ה מהלוחות (client_board_matches): מה שהפונקציה עצמה עושה.

    python3 scripts/client_board_matches_test.py

הציון מגיע מ-client_property_match, והבדיקה כאן אינה בודקת אותו: המנוע מוחלף
ב-stub קטן, כדי לבדוק את מה שהמיגרציה הזו מוסיפה - הכתיב של סוג הנכס, שורת
הנכס שנבנית מהמודעה, השכונה, הסדר בתוך אותו ציון, הסטטוסים, הקישור וההרשאה.
"""

import os
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SUPPLY = ROOT / "supabase/migrations/20271120110000_cma_board_supply.sql"
MIG = ROOT / "supabase/migrations/20271120130000_client_board_matches.sql"
IGNORE = ROOT / "supabase/migrations/20271211130000_board_matches_ignore_required_features.sql"
# המאפיינים שהמודעה ציינה נכנסים לדירוג. העמודות עצמן מגיעות ב-20271214090000.
FEATS = ROOT / "supabase/migrations/20271215090000_board_matches_use_listing_features.sql"
# שכונה מהמלאי, ואזור שלא זוהה אינו התאמה.
# ההתראות על מודעת לוח (ירידת מחיר, ליד מודעה): אותה פונקציה לפני ואחרי.
ALERTS = ROOT / "supabase/migrations/20280122100000_board_alerts_agenda_daily.sql"
AREA = ROOT / "supabase/migrations/20280223090000_board_matches_area_state.sql"
# המנוע עובר ל-_board_matches_core עם p_opts, וחיפוש חופשי אחד ל-CRM ולגבריאלה.
# כל הבדיקות של הכרטיס למעלה רצות אחריה: הכרטיס לא משתנה.
SEARCH = ROOT / "supabase/migrations/20280411090000_board_search_core.sql"
WIDEN = ROOT / "supabase/migrations/20280419090000_board_search_widen.sql"
DB = os.environ.get("CLIENT_BOARD_DB", "client_board_matches_test")
CITY = "11111111-1111-1111-1111-111111111111"
HOOD = "22222222-2222-2222-2222-222222222222"
HOOD2 = "33333333-3333-3333-3333-333333333333"
A1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"
A2 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2"

SETUP = f"""
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table public.agent_clients (
  id uuid primary key default gen_random_uuid(), agent_id uuid, client_kind text default 'seeker',
  status text default 'active', deal_type text, category text default 'residential',
  property_types text[] default '{{}}', cities text[] default '{{}}', min_price numeric, max_price numeric,
  full_name text, min_rooms numeric, required_features text[] default '{{}}', neighborhood_id uuid,
  preferred_features text[] default '{{}}'
);
create table public.properties (
  id uuid, status text, deal_type text, category text, property_type text, price numeric,
  rooms numeric, size_sqm numeric, floor int, city text, city_id uuid, neighborhood_id uuid, features text[]
);
create table public.listing_inventory (
  id uuid primary key default gen_random_uuid(), source text not null, city text not null, city_id uuid,
  deal_type text, property_type text, rooms numeric, price numeric, size_sqm numeric, floor int,
  neighborhood text, neighborhood_id uuid, url text, no_broker boolean, first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(), removed_at timestamptz,
  features text[] not null default '{{}}', condition text, duplicate_of uuid
);
create table public.listing_inventory_price_history (
  id uuid primary key default gen_random_uuid(), listing_id uuid not null, old_price numeric not null,
  new_price numeric not null, changed_at timestamptz not null default now()
);
create function public.current_agent_id() returns uuid language sql stable as $$
  select nullif(current_setting('test.agent', true), '')::uuid $$;
create function public.city_ids_for_name(p_name text) returns uuid[] language sql stable as $$
  select case when btrim(p_name) = 'עפולה' then array['{CITY}'::uuid] else '{{}}'::uuid[] end $$;
create function public.crm_update_propose(text, text, text, text, text) returns void language sql as $$ select $$;
create table public.agency_members (id uuid primary key, active boolean default true);
insert into public.agency_members (id) values ('{A1}'), ('{A2}');
create table public.neighborhoods (id uuid primary key, city text, city_id uuid, name text);
insert into public.neighborhoods values ('{HOOD}', 'עפולה', '{CITY}', 'גבעת המורה'),
  ('{HOOD2}', 'עפולה', '{CITY}', 'לב העמק');
create function public.city_id_for_name(p_name text) returns uuid language sql stable as $$
  select case when btrim(p_name) in ('עפולה', 'אומן') then '{CITY}'::uuid end $$;
create function public.neighborhood_ids_for(p_city text, p_name text) returns uuid[] language sql stable as $$
  select case when p_name = 'גבעת המורה' then array['{HOOD}'::uuid] else '{{}}'::uuid[] end $$;
-- המנוע האמיתי אינו נבדק כאן. ה-stub שומר על החוזה שלו: שורת לקוח/ה ושורת נכס,
-- ושורה אחת עם ציון רק כשהשער עובר. המאפיינים כמו במנוע: חובה שחסרה חייבת
-- להיות בוויתור ומורידה 8, והעדפה שקיימת מוסיפה 4.
create function public.client_property_match(p_client public.agent_clients, p_property public.properties,
                                             p_waive_features text[])
returns table (score int, reasons text[], missing_features text[]) language sql stable as $$
  select 100 - case when p_property.size_sqm is null then 10 else 0 end
             - case when p_client.neighborhood_id is not null
                     and p_property.neighborhood_id is distinct from p_client.neighborhood_id then 30 else 0 end
             - 8 * cardinality(array(select unnest(p_client.required_features)
                                     except select unnest(coalesce(p_property.features, '{{}}'))))
             + 4 * (select count(*)::int from unnest(p_client.preferred_features) f
                     where f = any (coalesce(p_property.features, '{{}}'))),
         array['stub'], '{{}}'::text[]
   where p_property.status = 'active'
     and p_property.deal_type = p_client.deal_type
     and p_property.category = p_client.category
     and (cardinality(p_client.property_types) = 0 or p_property.property_type = any (p_client.property_types))
     and (p_client.min_rooms is null or p_property.rooms >= p_client.min_rooms)
     and array(select unnest(p_client.required_features)
               except select unnest(coalesce(p_property.features, '{{}}'))) <@ coalesce(p_waive_features, '{{}}')
$$;
"""


def psql(sql_text, db=DB):
    return subprocess.check_output(
        ["psql", "-X", "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-d", db, "-c", sql_text],
        env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"},
        text=True, stderr=subprocess.STDOUT,
    ).strip()


def expect(got, want, what):
    if got != want:
        sys.exit(f"{what}: {got} (ציפינו {want})")


def listing(ref, ptype, rooms, price, size="null", floor="null", hood="null", source="yad2",
            city="עפולה", url=None, removed=False):
    ptype = ptype.replace("'", "''")
    url = url or f"https://www.{source}.co.il/item/{ref}"
    psql(f"""
      insert into public.listing_inventory
        (source, city, city_id, deal_type, property_type, rooms, price, size_sqm, floor, neighborhood, url, removed_at)
      values ('{source}', '{city}', (public.city_ids_for_name('{city}'))[1], 'sale', '{ptype}', {rooms}, {price},
              {size}, {floor}, {hood}, '{url}', {"now()" if removed else "null"})
    """)


def client(cid, agent=A1, **cols):
    names = ", ".join(["id", "agent_id", "deal_type"] + list(cols))
    vals = ", ".join([f"'{cid}'", f"'{agent}'", "'sale'"] + list(cols.values()))
    psql(f"insert into public.agent_clients ({names}) values ({vals})")


def board(cid, limit=5, agent=A1):
    return f"(select public.agent_client_board_matches('{cid}', {limit}))"


def as_agent(agent, sql):
    return psql(f"set test.agent = '{agent}'; {sql}")


def listing_features_rank(bot):
    """מודעה שציינה את מה שהלקוח/ה ביקש/ה עולה לראש, ומה שלא צוין אינו פוסל."""
    # 8 חדרים: אף מודעה אחרת בבדיקה אינה מגיעה לשם.
    for ref, price in (("f-none", 1000000), ("f-part", 1100000), ("f-all", 1200000), ("f-other", 1300000)):
        listing(ref, "דירה", 8, price, size="100")
    psql("""
      update public.listing_inventory set features = array['balcony', 'elevator', 'mamad'],
             condition = 'חדש מקבלן' where url like '%/item/f-all';
      update public.listing_inventory set features = array['mamad'] where url like '%/item/f-part';
      update public.listing_inventory set features = array['ac', 'parking', 'storage']
       where url like '%/item/f-other';
    """)
    cid = "c0000000-0000-0000-0000-0000000000f1"
    client(cid, cities="array['עפולה']", min_rooms="8", required_features="array['mamad', 'elevator']",
           preferred_features="array['balcony', 'mamad']")
    row = ("(i->>'url') || ':' || (i->>'score') || ':' || (i->'features_matched')::text"
           " || ':' || (i->'features_unverified')::text")
    expect(psql(f"""
      select string_agg(regexp_replace({row}, '^.*/item/', ''), ' ' order by ord)
             || ' # ' || (r->'features_ignored')::text || ' # ' || (r->>'total')
             || ' # ' || coalesce(r->'items'->0->>'condition', '-')
        from (select {bot}('{A1}', '{cid}', 5, '{{}}') as r) s,
             jsonb_array_elements(r->'items') with ordinality as t(i, ord)
       group by r
    """), 'f-all:108:["balcony", "elevator", "mamad"]:[] f-part:96:["mamad"]:["elevator"] '
          'f-none:84:[]:["elevator", "mamad"] f-other:84:[]:["elevator", "mamad"]'
          ' # ["elevator", "mamad"] # 4 # חדש מקבלן',
           "מאפיינים שהמודעה ציינה מדרגים, ומה שלא צוין נשאר עם סימון")
    # אותו נכס בלוח השני, מוסתר ככפילות: מה שהוא ציין עובר לשורה שמוצגת.
    listing("f-dup", "דירה", 8, 1000000, size="100", source="madlan")
    psql("""
      alter table public.listing_inventory add column if not exists is_duplicate boolean not null default false;
      update public.listing_inventory d
         set is_duplicate = true, features = array['elevator', 'mamad'], condition = 'משופץ',
             duplicate_of = (select id from public.listing_inventory where url like '%/item/f-none')
       where d.url like '%/item/f-dup';
    """)
    expect(psql(f"""
      select (i->>'score') || ':' || (i->'features_unverified')::text || ':' || (i->>'condition')
             || ':' || (r->>'total')
        from (select {bot}('{A1}', '{cid}', 5, '{{}}') as r) s, jsonb_array_elements(r->'items') i
       where i->>'url' like '%/item/f-none'
    """), '104:[]:משופץ:4', "כפילות מוסתרת תורמת את המאפיינים שלה")
    psql("update public.listing_inventory set duplicate_of = null, removed_at = now() where url like '%/item/f-dup'")
    # כשכל המוצגות ציינו את הדרישות אין מה לוודא; וויתור של הסוכן/ת אינו "לא אומת".
    expect(psql(f"""
      select concat_ws(' # ',
        ({bot}('{A1}', '{cid}', 1, '{{}}') -> 'features_ignored')::text,
        ({bot}('{A1}', '{cid}', 5, array['elevator']) -> 'features_ignored')::text,
        ({bot}('{A1}', '{cid}', 5, array['elevator']) -> 'items' -> 1 -> 'features_unverified')::text)
    """), '[] # ["mamad"] # []', "features_ignored רק על מה שהמוצגות לא ציינו")


def free_search():
    """_board_search_core: החיפוש החופשי של ה-CRM ושל גבריאלה (20280411090000)."""
    def ids(*refs):
        return "[" + ",".join(
            f'"{psql(f"select id from public.listing_inventory where url like '%/item/{r}'")}"' for r in refs) + "]"
    acd = ids("a", "c", "d")
    psql("""
      update public.listing_inventory set first_seen_at = now() - interval '3 days' where url like '%/item/a';
      update public.listing_inventory set first_seen_at = now() - interval '1 day' where url like '%/item/c';
      update public.listing_inventory set first_seen_at = now(), street = 'יפה ירקוני' where url like '%/item/d';
    """)
    def urls(filters, limit=5, agent=A1):
        f = filters.replace("'", "''")
        return psql(f"""
          select coalesce(r ->> 'error', '') || coalesce((select string_agg(substring(x ->> 'url' from '[^/]+$'), ',' order by o)
                   from jsonb_array_elements(r -> 'items') with ordinality t(x, o)), '')
            from (select public._board_search_core('{agent}', '{f}'::jsonb, {limit}) as r) s""")
    base = '"cities":["עפולה"],"property_types":["דירה"]'
    # c ו-a מלאות (100), d חדשה יותר אבל חלקית (90, בלי שטח): המלאות קודם, ובתוכן החדשה
    expect(urls(f'{{{base},"deal_type":"sale","listing_ids":{acd}}}'), "c,a,d",
           "התאמה מלאה קודם, ובתוכה החדשה ראשונה")
    expect(urls(f'{{{base},"listing_ids":{acd}}}'), "c,a,d", "בלי סוג עסקה: מכירה והשכרה יחד")
    expect(urls(f'{{{base},"deal_type":"sale","neighborhood_text":"גבעת המורה"}}'), "a", "שכונה לפי הטקסט במודעה")
    expect(urls(f'{{{base},"deal_type":"sale","street_words":["ירקוני","יפה"]}}'), "d", "רחוב בכל סדר")
    # בלי סוג נכס (ב-CRM: "הכול (מגורים)") - עד 20280411090000 תמיד "אין"
    expect(urls('{"cities":["עפולה"],"deal_type":"sale","sources":["madlan"]}'), "p", "מקור אחד, בלי סוג נכס")
    expect(urls(f'{{"city_ids":["{CITY}"],"deal_type":"sale","sources":["madlan"]}}'), "p", "רק city_ids, בלי שם עיר")
    expect(urls(f'{{"city_ids":["{CITY}"],"deal_type":"sale","property_types":["דירה"],"listing_ids":{acd}}}'),
           "c,a,d", "עיר מפוענחת בלי שם")
    expect(psql(f"""select (r ->> 'status') || '|' || (r ->> 'stock') from (select public._board_search_core('{A1}',
             '{{"cities":["עפולה"],"deal_type":"sale","property_types":["דירה"],"max_price":10}}'::jsonb, 5) as r) s"""),
           "none|" + psql("select count(*) from public.listing_inventory where removed_at is null and deal_type = 'sale' "
                          f"and city_id = '{CITY}'"), "אין: עם מלאי העיר, כדי להציע להרחיב")
    expect(psql(f"""select public._board_search_core('{A1}',
             '{{"cities":["עפולה"],"deal_type":"sale","property_types":["דירה"],"max_price":10,"sources":["madlan"]}}'::jsonb, 5) ->> 'stock'"""),
           psql("select count(*) from public.listing_inventory where removed_at is null and deal_type = 'sale' "
                f"and city_id = '{CITY}' and source = 'madlan'"), "המלאי לפי המקורות שנשאלו")
    expect(psql(f"""select (public._board_search_core('{A1}', '{{"cities":["עפולה"],"deal_type":"sale"}}'::jsonb, 5) ? 'top_count')::text"""),
           "false", "בלי top_count: ההסבר על סדר לפי ציון אינו נכון כאן")
    expect(urls('{"cities":["עפולה"],"deal_type":"x"}'), "invalid_filters", "סוג עסקה לא תקין")
    expect(urls('{"cities":["עפולה"],"deal_type":"sale","listing_ids":["x"]}'), "invalid_filters", "מזהה לא תקין")
    # ה-CRM עובר דרך אותה ליבה, ובלי סף: גם d (90) מוצגת
    expect(as_agent(A1, f"""select (select string_agg(substring(x ->> 'url' from '[^/]+$'), ',' order by o)
             from jsonb_array_elements(public.agent_board_search('{{{base},"deal_type":"sale","listing_ids":{acd}}}'::jsonb) -> 'items')
                  with ordinality t(x, o))"""), "c,a,d", "ה-CRM באותה ליבה")
    expect(as_agent(A1, "select public.agent_board_search('{\"cities\":[\"עפולה\"]}'::jsonb) ->> 'error'"),
           "invalid_filters", "ב-CRM סוג עסקה חובה")
    expect(psql("""select has_function_privilege('authenticated', 'public._board_search_core(uuid,jsonb,int)', 'execute')::text
                     || '|' || has_function_privilege('authenticated',
                        'public._board_matches_core(public.agent_clients,int,text[],jsonb)', 'execute')::text"""),
           "false|false", "הליבות סגורות לדפדפן")


def widen():
    """במקום "אין": ההרחבות במסד, אחת ל-CRM ולגבריאלה (20280419090000)."""
    def changes(f):
        return psql(f"select string_agg(x ->> 'change', '|' order by o) from "
                    f"jsonb_array_elements(public._board_widen_variants('{f}'::jsonb)) with ordinality t(x, o)")
    # אותם כללים של boardWidenOptions (board_listings_test.ts), שנשארה רק למסחרי
    expect(changes('{"deal_type":"sale","max_price":1500000,"min_rooms":4,"property_types":["דירה"],"neighborhood_text":"גבעת המורה"}'),
           "בכל העיר ולא רק בשכונה או ברחוב|מחיר עד 1,730,000 ₪|מ-3 חדרים|כל סוגי המגורים", "ההרחבות: דבר אחד בכל אחת")
    expect(changes('{"deal_type":"rent","max_price":5000,"max_rooms":3}'), "מחיר עד 5,800 ₪ לחודש|עד 4 חדרים",
           "שכירות: לחודש, מעוגל ל-100, ועד חדר נוסף")
    expect(changes('{"deal_type":"sale","min_rooms":3.5}'), "מ-2.5 חדרים", "חצי חדר")
    expect(changes('{"deal_type":"sale","cities":["עפולה"]}'), "", "בלי סינון אין מה להרחיב")
    expect(changes('[1]'), "", "סינון שאינו אובייקט")

    a_rooms, a_price = psql("select rooms || '|' || price from public.listing_inventory where url like '%/item/a'").split("|")
    f = ('{"cities":["עפולה"],"deal_type":"sale","property_types":["דירה"],"neighborhood_text":"גבעת המורה",'
         f'"min_rooms":{float(a_rooms) + 1},"max_price":{round(float(a_price) / 1.3)}' + '}')
    got = psql(f"select public._board_search_core('{A1}', '{f}'::jsonb || '{{\"widen\":true}}', 5)")
    r = json.loads(got)
    expect(r["status"], "none", "החיפוש עצמו אינו מוצא")
    # כל הרחבה נספרת על המודעות של ההרחבה המלאה: אותו מספר כמו חיפוש מלא שלה
    brute = []
    for v in json.loads(psql(f"select public._board_widen_variants('{f}'::jsonb)")):
        n = json.loads(psql(f"select public._board_search_core('{A1}', '{json.dumps(v['filters'], ensure_ascii=False)}'::jsonb, 1)"))
        if n.get("status") == "ok" and n["total"] > 0:
            brute.append((v["change"], n["total"]))
    brute.sort(key=lambda x: -x[1])
    expect(json.dumps([(w["change"], w["count"]) for w in r["widen"]], ensure_ascii=False),
           json.dumps(brute, ensure_ascii=False), "הספירה כמו חיפוש מלא של כל הרחבה")
    expect(str(bool(brute)), "True", "לפחות הרחבה אחת מוצאת (הבדיקה אינה ריקה)")
    expect(psql(f"select public._board_search_widen('{A1}', '{f}'::jsonb, interval '4 seconds')::text"), "[]",
           "תקציב שנגמר: בלי הרחבות, וה\"אין\" חוזר במקום timeout")
    expect(psql(f"select jsonb_array_length(public._board_search_widen('{A1}', '{f}'::jsonb, interval '3.9 seconds'))::text"), "0",
           "הצפי הוא הריצה הארוכה, כולל החיפוש עצמו: 3.9 + 3.9 אינו נכנס")
    expect(psql(f"select (public._board_search_core('{A1}', '{f}'::jsonb, 5) ? 'widen')::text"), "false", "בלי widen - בלי הרחבות")
    expect(psql(f"""select (public._board_search_core('{A1}', '{{"cities":["עפולה"],"deal_type":"sale","widen":true}}'::jsonb, 5) ? 'widen')::text"""),
           "false", "יש מודעות - אין הרחבות")
    expect(as_agent(A1, f"select jsonb_array_length(public.agent_board_search('{f}'::jsonb || '{{\"widen\":true}}') -> 'widen')::text"),
           str(len(brute)), "ה-CRM מקבל את אותן הרחבות")
    expect(psql("""select string_agg(has_function_privilege('authenticated', f, 'execute')::text, '|') from unnest(array[
                     'public._board_search_base(uuid,jsonb,int)', 'public._board_search_widen(uuid,jsonb,interval)',
                     'public._board_widen_variants(jsonb)']) f"""), "false|false|false", "ההרחבות סגורות לדפדפן")


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    psql(SETUP)
    supply = SUPPLY.read_text(encoding="utf-8")
    kind = supply[supply.index("create or replace function public.board_listing_kind"):
                  supply.index("-- הבריכה: המודעות שנספרות")]
    psql(kind[:kind.rindex("-- ----")])
    for _ in range(2):  # אידמפוטנטית
        psql(MIG.read_text(encoding="utf-8"))
        psql(IGNORE.read_text(encoding="utf-8"))
        psql(FEATS.read_text(encoding="utf-8"))
        if not _:  # הפונקציה של ההתראות כפי שהיא בפרודקשן, לפני המיגרציה הזו
            alerts = ALERTS.read_text(encoding="utf-8")
            a = alerts.index("create or replace function public.board_listing_client_fit(")
            psql(alerts[a:alerts.index("comment on function public.board_listing_client_fit")])
        psql(AREA.read_text(encoding="utf-8"))
        psql("alter table public.listing_inventory add column if not exists street text")
        psql(SEARCH.read_text(encoding="utf-8"))
        psql(WIDEN.read_text(encoding="utf-8"))

    expect(psql("""
      select string_agg(coalesce(public.board_listing_site_type(t), '-'), '|' order by ord)
        from unnest(array['בית פרטי/ קוטג''', 'בית פרטי', 'קוטג'' טורי', 'גג/ פנטהאוז', 'פנטהאוז',
                          'מיני פנטהאוז', 'דירת גג', 'סטודיו/ לופט', 'דירה', 'דו משפחתי', '', null])
             with ordinality as u(t, ord)
    """), "בית פרטי/קוטג'|בית פרטי/קוטג'|בית פרטי/קוטג'|גג/פנטהאוז|גג/פנטהאוז|גג/פנטהאוז|גג/פנטהאוז|סטודיו/לופט|דירה|דו משפחתי|-|-",
           "סוג הנכס בכתיב של האתר")

    # מלאי: ארבע דירות 4 חדרים (אחת בלי שטח), בית בכתיב של יד2, פנטהאוז של
    # מדלן, מגרש, מודעה שירדה מהאוויר, ועיר אחרת.
    listing("a", "דירה", 4, 1400000, 100, 3, "'גבעת המורה'")          # 14,000 למ"ר
    listing("b", "דירה", 4, 1200000, 100, 1, "'מרכז העיר'")           # 12,000 למ"ר
    listing("c", "דירה", 4, 1300000, 100, 2, "'מרכז העיר'")           # 13,000, ירדה במחיר
    listing("d", "דירה", 4, 1100000)                                   # בלי שטח: ציון 90
    listing("h", "בית פרטי/ קוטג'", 5, 2500000, 180)
    listing("p", "פנטהאוז", 5, 2400000, 150, source="madlan")
    listing("l", "מגרשים", "null", 900000, 500)
    listing("x", "דירה", 4, 1000000, 100, removed=True)
    listing("y", "דירה", 4, 1000000, 100, city="חיפה")
    listing("bad", "דירה", 4, 1250000, 100, url="http://evil.example/x")  # לא קישור של לוח
    listing("shop", "חנויות/שטח מסחרי", "null", 400000, 60)              # אין לו סיווג
    psql("""
      insert into public.listing_inventory_price_history (listing_id, old_price, new_price)
      select id, 1380000, 1300000 from public.listing_inventory where url like '%/item/c'
    """)

    client("c0000000-0000-0000-0000-000000000001", property_types="array['דירה']", cities="array['עפולה']",
           max_price="1500000")
    r1 = board("c0000000-0000-0000-0000-000000000001", 3)
    got = as_agent(A1, f"""
      select concat_ws('|', r->>'status', r->>'total', r->>'top_score', r->>'top_count',
               (select string_agg(coalesce(right(split_part(i->>'url', '/item/', 2), 3), 'nourl') || ':' || (i->>'score'), ',' order by ord)
                  from jsonb_array_elements(r->'items') with ordinality as t(i, ord)),
               r->'items'->0->>'price_was')
        from (select {r1} as r) s
    """)
    # 4 דירות חיות עם קישור של לוח. שלוש ב-100: קודם זו שירדה (c), אז מחיר למ"ר
    # (b 12,000, a 14,000). bad בלי קישור של לוח אינה נספרת ואינה תופסת מקום.
    expect(got, "ok|4|100|3|c:100,b:100,a:100|1380000", "דירוג, סדר בתוך אותו ציון ומחיר קודם")

    # כרטיס בלי סוג נכס מחפש בית: לא מגרש, ולא סוג בלי סיווג (חנות).
    client("c0000000-0000-0000-0000-00000000000b", cities="array['עפולה']")
    expect(as_agent(A1, f"""
      select (r->>'total') || '|' || (select bool_or(i->>'property_type' in ('מגרשים', 'חנויות/שטח מסחרי'))::text
                                       from jsonb_array_elements(r->'items') i)
        from (select {board('c0000000-0000-0000-0000-00000000000b', 20)} as r) s
    """), "6|false", "מגרש וחנות לא נכנסים לכרטיס בלי סוג נכס")
    # לקוח/ה מסחרי/ת שאינו/ה מחפש/ת מגרש: לא נבדק, ולא "אין מודעות".
    client("c0000000-0000-0000-0000-00000000000c", cities="array['עפולה']", category="'commercial'",
           property_types="array['משרדים']")
    expect(as_agent(A1, f"select {board('c0000000-0000-0000-0000-00000000000c')} ->> 'status'"),
           "unsupported", "לקוח/ה מסחרי/ת")
    expect(as_agent(A1, f"select jsonb_array_length({r1} -> 'items')::text"), "3", "החיתוך ל-limit")

    # בית: הכרטיס בכתיב של האתר, המודעה בכתיב של יד2.
    client("c0000000-0000-0000-0000-000000000002", property_types="array['בית פרטי/קוטג''']",
           cities="array['עפולה']")
    expect(as_agent(A1, f"select ({board('c0000000-0000-0000-0000-000000000002')} ->> 'total')"), "1",
           "בית בכתיב של יד2")
    # פנטהאוז של מדלן מול "גג/פנטהאוז" בכרטיס.
    client("c0000000-0000-0000-0000-000000000003", property_types="array['גג/פנטהאוז']", cities="array['עפולה']")
    expect(as_agent(A1, f"select {board('c0000000-0000-0000-0000-000000000003')} -> 'items' -> 0 ->> 'source'"),
           "madlan", "פנטהאוז של מדלן")
    # מגרש: כרטיס מסחרי שמבקש "מגרשים" מקבל את מודעת המגרש.
    client("c0000000-0000-0000-0000-000000000004", property_types="array['מגרשים']", cities="array['עפולה']",
           category="'commercial'")
    expect(as_agent(A1, f"select ({board('c0000000-0000-0000-0000-000000000004')} ->> 'total')"), "1",
           "מגרש בכרטיס מסחרי")
    # שכונה: המודעה בגבעת המורה ראשונה, כי המנוע מוריד ציון לשאר.
    client("c0000000-0000-0000-0000-000000000005", property_types="array['דירה']", cities="array['עפולה']",
           neighborhood_id=f"'{HOOD}'")
    expect(as_agent(A1, f"""
      select (r->'items'->0->>'neighborhood') || '|' || (r->'items'->0->>'score') || '|' || (r->>'top_count')
        from (select {board('c0000000-0000-0000-0000-000000000005')} as r) s
    """), "גבעת המורה|100|1", "שכונה מהמודעה")

    # אזור שלא זוהה ("מרכז העיר" אינו שכונה שהמפענח מכיר) אינו התאמה: נספר ונאמר, לא מדורג.
    # מודעה בלי שכונה נשארת (ציון מופחת): היא "לא ידוע", לא "אחר".
    hood_client = "c0000000-0000-0000-0000-000000000005"
    summary = f"""
      select concat_ws('|', r->>'total', r->>'area_unverified', r->'area_unverified_names',
               (select string_agg(i->>'neighborhood', ',' order by ord)
                  from jsonb_array_elements(r->'items') with ordinality t(i, ord)))
        from (select {board(hood_client, 20)} as r) s
    """
    expect(as_agent(A1, summary), '2|2|["מרכז העיר"]|גבעת המורה', "אזור שלא זוהה לא מדורג, ושכונה ריקה נשארת")
    # השכונה המפוענחת במלאי נקראת ישירות: מודעה שטקסטה לא מוכר אבל נשמר לה מזהה אינה "אזור".
    psql(f"update public.listing_inventory set neighborhood_id = '{HOOD2}' where url like '%/item/b'")
    expect(as_agent(A1, summary), '3|1|["מרכז העיר"]|גבעת המורה,מרכז העיר', "neighborhood_id השמור נקרא")
    # שם יישוב בשדה השכונה הוא "לא ידוע": אינו אזור ואינו נספר.
    listing("u", "דירה", 4, 1000000, 100, hood="'אומן'")
    expect(as_agent(A1, summary), '4|1|["מרכז העיר"]|גבעת המורה,אומן,מרכז העיר', "שם יישוב אינו אזור")
    # כל מה שנשאר הוא אזור שלא זוהה: status none, והמספר נאמר.
    listing("z", "דירה", 7, 3000000, 100, hood="'דרום עפולה'")
    client("c0000000-0000-0000-0000-0000000000a1", property_types="array['דירה']", cities="array['עפולה']",
           min_rooms="7", neighborhood_id=f"'{HOOD}'")
    expect(as_agent(A1, f"""
      select concat_ws('|', r->>'status', r->>'total', r->>'area_unverified', r->'area_unverified_names')
        from (select {board('c0000000-0000-0000-0000-0000000000a1')} as r) s
    """), 'none|0|1|["דרום עפולה"]', "אזור שלא זוהה בלבד: אין התאמות, והסוכן/ת שומע/ת שיש מה לבדוק")
    # כרטיס בלי שכונה לא מושפע: אותו אזור כן מוצג.
    client("c0000000-0000-0000-0000-0000000000a2", property_types="array['דירה']", cities="array['עפולה']",
           min_rooms="7")
    expect(as_agent(A1, f"""
      select concat_ws('|', r->>'total', r->>'area_unverified')
        from (select {board('c0000000-0000-0000-0000-0000000000a2')} as r) s
    """), "1|0", "בלי שכונה בכרטיס אין סינון אזור")
    # אותו כלל בהתראות (board_listing_client_fit): אזור שלא זוהה אינו התאמה ללקוח עם שכונה.
    def fit(hood, hood_id="null"):
        h = "null" if hood is None else "'" + hood + "'"
        return as_agent(A1, f"""
          select count(*)::text from public.board_listing_client_fit('{A1}', 'sale', 'עפולה', '{CITY}', 'דירה',
                 4, 1000000, 100, 3, {h}, {hood_id}, '{{}}', 50) where client_id = '{hood_client}'
        """)
    expect(fit("דרום עפולה"), "0", "התראה: אזור שלא זוהה אינו התאמה")
    expect(fit("גבעת המורה"), "1", "התראה: שכונה שהתפענחה")
    expect(fit(None), "1", "התראה: בלי שכונה נשארת")
    expect(fit("אומן"), "1", "התראה: שם יישוב אינו אזור")
    expect(fit("דרום עפולה", f"'{HOOD}'"), "1", "התראה: מזהה שמור גובר על הטקסט")
    psql("""
      update public.listing_inventory set neighborhood_id = null where url like '%/item/b';
      update public.listing_inventory set removed_at = now() where url like '%/item/u' or url like '%/item/z';
    """)

    # סטטוסים שאינם "אין התאמות".
    client("c0000000-0000-0000-0000-000000000006", cities="array['עפולה']", required_features="array['mamad']")
    client("c0000000-0000-0000-0000-000000000007")
    client("c0000000-0000-0000-0000-000000000008", cities="array['נתניה']")
    client("c0000000-0000-0000-0000-000000000009", cities="array['עפולה']", property_types="array['דירה']",
           min_rooms="9")
    client("c0000000-0000-0000-0000-00000000000a", cities="array['עפולה']", client_kind="'owner'")
    statuses = as_agent(A1, "select concat_ws('|', " + ", ".join(
        f"coalesce({board('c0000000-0000-0000-0000-00000000000' + n)} ->> 'status', 'null')"
        for n in "6789a") + ")")
    expect(statuses, "ok|no_city|unavailable|none|null", "סטטוסים")

    # העטיפה של גבריאלה: אותה תשובה כמו של הדפדפן, והוויתור של הסוכן/ת פותח
    # כרטיס עם מאפיין חובה. ויתור על מאפיין אחר אינו פותח.
    bot = "public.agent_client_board_matches_for_agent"
    expect(psql(f"""
      select (r->>'status') || '|' || (r->>'total') || '|' || jsonb_array_length(r->'items')::text
        from (select {bot}('{A1}', 'c0000000-0000-0000-0000-000000000001', 3, '{{}}') as r) s
    """), "ok|4|3", "העטיפה של גבריאלה מחזירה את אותו מדגם")
    expect(psql(f"""
      select concat_ws('|',
        {bot}('{A1}', 'c0000000-0000-0000-0000-000000000006', 5, '{{}}') ->> 'status',
        {bot}('{A1}', 'c0000000-0000-0000-0000-000000000006', 5, array['elevator']) ->> 'status',
        {bot}('{A1}', 'c0000000-0000-0000-0000-000000000006', 5, array['mamad']) ->> 'status',
        coalesce({bot}('{A2}', 'c0000000-0000-0000-0000-000000000006', 5, array['mamad']) ->> 'status', 'null'))
    """), "ok|ok|ok|null", "דרישת חובה אינה חוסמת את הלוחות (20271211130000)")
    expect(psql(f"""
      select concat_ws('|',
        {bot}('{A1}', 'c0000000-0000-0000-0000-000000000006', 5, '{{}}') -> 'features_ignored',
        {bot}('{A1}', 'c0000000-0000-0000-0000-000000000006', 5, array['mamad']) -> 'features_ignored',
        ({bot}('{A1}', 'c0000000-0000-0000-0000-000000000006', 5, '{{}}') ->> 'total'))
    """), '["mamad"]|[]|6', "מה שנוותר עליו נאמר, ומה שוויתרו עליו במפורש לא")
    expect(psql(f"""
      select has_function_privilege('authenticated', '{bot}(uuid,uuid,int,text[])', 'execute')::text
          || '|' || has_function_privilege('anon', '{bot}(uuid,uuid,int,text[])', 'execute')::text
    """), "false|false", "העטיפה של גבריאלה סגורה לדפדפן")

    # הרשאה: רק הלקוח/ה של הסוכן/ת המחובר/ת.
    expect(as_agent(A2, f"select ({r1} is null)::text"), "true", "לקוח/ה של סוכן/ת אחר/ת")
    expect(psql(f"select ({r1} is null)::text"), "true", "בלי קורא/ת")
    expect(psql("""
      select has_function_privilege('anon', 'public.agent_client_board_matches(uuid,int)', 'execute')::text
          || '|' || has_function_privilege('authenticated', 'public.agent_client_board_matches(uuid,int)', 'execute')::text
          || '|' || has_function_privilege('authenticated', 'public.client_board_matches(public.agent_clients,int,text[])', 'execute')::text
    """), "false|true|false", "הרשאות")

    # מודעה שסומנה כאותו נכס בלוח השני אינה חוזרת (העמודה מגיעה עם #1330).
    psql("""
      alter table public.listing_inventory add column is_duplicate boolean not null default false;
      update public.listing_inventory set is_duplicate = true where url like '%/item/b';
    """)
    expect(as_agent(A1, f"select ({r1} ->> 'total')"), "3", "is_duplicate לא חוזר")

    listing_features_rank(bot)
    free_search()
    widen()

    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    print("client board matches: ok")


if __name__ == "__main__":
    main()
