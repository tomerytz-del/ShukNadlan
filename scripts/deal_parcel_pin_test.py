#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""פין לעסקה רשמית ממרכז החלקה (20280622090000, 20280629120000): מה מקבל פין, ומה לא.

מריצה את המיגרציה פעמיים על Postgres מקומי, עם עסקאות שהיו לפניה ועסקאות
שנכנסות אחריה, ובודקת את הטריגר, את המשימה הלילית ואת התור של הכפתור."""

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "supabase/migrations/20280622090000_deal_pin_from_parcel.sql"
FOLLOWUP = ROOT / "supabase/migrations/20280629120000_deal_pin_30_dunam_city_majority.sql"
CITY_11KM = ROOT / "supabase/migrations/20280702090000_deal_pin_city_11km.sql"
DB = os.environ.get("DEAL_PARCEL_PIN_DB", "deal_parcel_pin_test")

PINNED = {"ok", "mid", "addr", "afgave", "afnoadr", "newtown"}

SETUP = r"""
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
end $$;
create table public.city_geocode_sources (city_key text, active boolean);
create table public.parcels_open (
  gush int, gush_suffix int default 0, helka int, legal_area numeric, lat numeric, lng numeric,
  locality_name text, status_text text,
  primary key (gush, helka, gush_suffix));
create table public.market_deals_official (
  id uuid primary key default gen_random_uuid(), tag text,
  city text, street text, house_number text, gush text, helka text,
  lat float8, lng float8, geocode_attempted_at timestamptz,
  geocode_attempts smallint not null default 0, geocode_error text);
create function public.street_name_key(t text) returns text language sql immutable strict as $$ select btrim(t) $$;
create function public.geo_distance_meters(a float8, b float8, c float8, d float8) returns float8
  language sql immutable as $$ select 111200 * sqrt(power(a - c, 2) + power((b - d) * cos(radians(a)), 2)) $$;
create function public.city_name_key(t text) returns text language sql immutable as $$ select btrim(t) $$;
create function public.current_is_platform_admin() returns boolean language sql stable as $$ select true $$;

insert into public.city_geocode_sources values ('עפולה', true);
insert into public.parcels_open (gush, helka, legal_area, lat, lng) values
  (100, 1, 800, 32.801, 35.001),      -- רגילה
  (100, 2, 90000, 32.802, 35.002),    -- גדולה
  (100, 3, null, 32.803, 35.003),     -- שטח לא ידוע
  (100, 4, 5539, 32.804, 35.004),     -- קטנה על הנייר, מאות עסקאות
  (100, 5, 700, null, null),          -- בלי נקודה
  (200, 1, 600, 32.611, 35.291),      -- עפולה
  (300, 1, 600, 31.998, 34.904),      -- רחוקה מאפרת
  (100, 7, 25000, 32.806, 35.006),    -- 25 דונם
  (6705, 1, 600, 31.9978, 34.9045),   -- גוש שגוי שכבר יש בו פינים
  (100, 6, 900, 32.805, 35.005);      -- ש-GovMap סימן ארוכה מדי
insert into public.parcels_open (gush, helka, legal_area, lat, lng, locality_name) values
  (400, 1, 600, 31.10, 34.80, 'יישוב חדש'), (400, 2, 600, 32.90, 35.40, 'צפת');
update public.parcels_open set locality_name = 'עפולה' where gush = 200;
"""

ROWS = """
insert into public.market_deals_official (tag, city, street, house_number, gush, helka, lat, lng, geocode_attempts, geocode_error) values
  ('{p}ok',      'חיפה', null, null, '100', '1', null, null, 0, null),
  ('{p}addr',    'חיפה', 'הרצל', '5', '100', '1', null, null, 0, null),
  ('{p}pinned',  'חיפה', null, null, '100', '1', 32.79, 35.01, 0, null),
  ('{p}big',     'חיפה', null, null, '100', '2', null, null, 0, null),
  ('{p}noarea',  'חיפה', null, null, '100', '3', null, null, 0, null),
  ('{p}nopoint', 'חיפה', null, null, '100', '5', null, null, 0, null),
  ('{p}missing', 'חיפה', null, null, '999', '9', null, null, 0, null),
  ('{p}junk',    'חיפה', null, null, '12א', '', null, null, 0, null),
  ('{p}null',    'חיפה', 'הרצל', '7', null, null, null, null, 0, null),
  ('{p}afaddr',  'עפולה', 'הגליל', '3', '200', '1', null, null, 0, null),
  ('{p}afgave',  'עפולה', 'הגליל', '4', '200', '1', null, null, 3, 'address_not_found'),
  ('{p}afnoadr', 'עפולה', null, null, '200', '1', null, null, 0, null),
  ('{p}long',    'חיפה', null, null, '100', '6', null, null, 0, 'govmap:parcel_too_large'),
  ('{p}newtown', 'יישוב חדש', null, null, '400', '1', null, null, 0, null),
  ('{p}newbad',  'יישוב חדש', null, null, '400', '2', null, null, 0, null),
  ('{p}house',   'חיפה', 'הנביאים', '9', '100', '1', 32.795, 35.009, 0, null),
  ('{p}same',    'חיפה', 'הנביאים', '9', '100', '1', null, null, 0, null),
  ('{p}mid',     'חיפה', null, null, '100', '7', null, null, 0, null),
  ('{p}far',     'אפרת', null, null, '300', '1', null, null, 0, null),
  ('{p}efrat',   'אפרת', 'הדקל', '1', null, null, 31.65, 35.15, 0, null);
"""


def psql(sql=None, path=None):
    cmd = ["psql", "-v", "ON_ERROR_STOP=1", "-qtA", DB]
    cmd += ["-c", sql] if sql is not None else ["-f", str(path)]
    return subprocess.check_output(
        cmd, text=True, env={**os.environ, "PGOPTIONS": "-c client_min_messages=warning"}).strip()


def check(name, got, want):
    if got != want:
        sys.exit(f"✗ {name}: התקבל {got!r}, מצופה {want!r}")
    print("✓", name)


def pinned(prefix):
    out = psql(f"select tag from public.market_deals_official where geocode_source = 'parcels_open' "
               f"and lat is not null and tag like '{prefix}%'")
    return {t[len(prefix):] for t in out.splitlines()}


def main():
    subprocess.check_call(["dropdb", "--if-exists", "--maintenance-db=postgres", DB])
    subprocess.check_call(["createdb", "--maintenance-db=postgres", DB])
    psql(SETUP)
    psql(ROWS.format(p="old_"))
    psql("insert into public.market_deals_official (tag, city, gush, helka) "
         "select 'crowd', 'חיפה', '100', '4' from generate_series(1, 400)")
    psql("""insert into public.market_deals_official (tag, city, street, gush, helka, lat, lng) values
      ('town', 'אפרת', 'הגפן', '63650', '1', 31.66, 35.15), ('town', 'אפרת', 'התמר', '63650', '2', 31.67, 35.16),
      ('town', 'אפרת', 'הרימון', '63650', '3', 31.65, 35.15),
      ('town', 'אפרת', 'התאנה', '63650', '4', 31.65, 35.16),
      ('lod', 'אפרת', null, '6705', '1', 31.9975, 34.9046), ('lod', 'אפרת', null, '6705', '1', 31.9975, 34.9046),
      ('net', 'נתיבות', null, '3992', '8', 31.9737, 34.9016), ('net', 'לוד', null, '3992', '8', 31.9737, 34.9016)""")
    psql(path=MIGRATION)
    psql(path=MIGRATION)
    psql("insert into public.market_deals_official (tag, city, gush, helka) values ('lod', 'אפרת', '6705', '1')")
    check("הכלל הישן: פינים שגויים מאשרים עוד אחד",
          psql("select count(lat) from public.market_deals_official where tag = 'lod'"), "3")
    psql(path=FOLLOWUP)
    psql(path=FOLLOWUP)
    # ‏גוש שגוי ~12.5 ק"מ מהיישוב: עבר ב-15, נפסל ב-11
    psql("""insert into public.parcels_open (gush, helka, legal_area, lat, lng) values (4922, 16, 28900, 31.899, 34.729);
      insert into public.market_deals_official (tag, city, street, house_number, lat, lng)
        select 'ayish', 'בני עי"ש', 'א', n::text, 31.79, 34.757 from generate_series(1, 5) n;
      insert into public.market_deals_official (tag, city, gush, helka) values ('yavne', 'בני עי"ש', '4922', '16')""")
    yavne = "select count(lat) from public.market_deals_official where tag = 'yavne'"
    check("הגבול הישן: יבנה מתקבלת לבני עי\"ש", psql(yavne), "1")
    psql(path=CITY_11KM)
    psql(path=CITY_11KM)
    check("הגבול החדש: המיגרציה מנקה", psql(yavne), "0")
    check("אפרת: הפינים השגויים ירדו, של היישוב נשארו",
          psql("select string_agg(tag || n, ',' order by tag) from (select tag, count(lat) n from "
               "public.market_deals_official where tag in ('lod', 'town') group by tag) x"), "lod0,town4")
    psql("""insert into public.market_deals_official (tag, city, gush, helka, lat, lng) values
      ('lod', 'אפרת', '6705', '1', 31.9975, 34.9046), ('lod', 'אפרת', '6705', '1', null, null)""")
    check("נתיבות נוקתה, ועיר אחרת על אותה חלקה לא",
          psql("select string_agg(city, ',') from public.market_deals_official where tag = 'net' and lat is not null"), "לוד")
    check("הכלל החדש: מיעוט שגוי אינו מאשר",
          psql("select count(lat) from public.market_deals_official where tag = 'lod'"), "1")
    check("המיגרציה עצמה אינה ממלאת (נעילה)", pinned("old_"), set())
    psql("""update public.market_deals_official set lat = 31.899, lng = 34.729, geocode_source = 'parcels_open'
      where tag = 'yavne'""")
    check("הלילה מנקה פין שלנו שנפסל, ולא מחזיר אותו",
          psql("select public.deal_parcel_pins_fill()->>'cleared'") + psql(yavne), "10")

    check("מילוי חד-פעמי", pinned("old_"), PINNED)
    check("400 עסקאות בחלקה - בלי פין",
          psql("select count(*) from public.market_deals_official where tag = 'crowd' and lat is not null"), "0")

    psql(ROWS.format(p="new_"))
    check("עסקה חדשה נולדת עם פין", pinned("new_"), PINNED)
    check("הקואורדינטות הן של החלקה",
          psql("select lat || ',' || lng from public.market_deals_official where tag = 'new_ok'"), "32.801,35.001")
    check("פין קיים לא זז",
          psql("select distinct lat || ',' || lng from public.market_deals_official where tag like '%pinned'"), "32.79,35.01")
    check("כל העסקאות נקלטו",
          psql("select count(*) from public.market_deals_official where tag like 'new_%'"), "20")

    check("אותה כתובת - אותו פין, ולא מרכז החלקה",
          psql("select string_agg(distinct geocode_source || ':' || lat, ',') from public.market_deals_official "
               "where tag like '%same'"), "address_copy:32.795")

    # ‏כתובת שהגיעה אחרי הפין
    psql("update public.market_deals_official set street = 'הגליל', house_number = '8' where tag = 'new_afnoadr'")
    check("עפולה: כתובת שהושלמה חוזרת לשכבה העירונית",
          psql("select lat is null and geocode_source is null from public.market_deals_official where tag = 'new_afnoadr'"), "t")
    psql("update public.market_deals_official set street = 'הנביאים', house_number = '9' where tag = 'new_ok'")
    check("כתובת שהושלמה מקבלת את נקודת הבית",
          psql("select geocode_source || lat from public.market_deals_official where tag = 'new_ok'"), "address_copy32.795")
    psql("update public.market_deals_official set street = 'אחר' where tag = 'new_pinned'")
    check("פין של כתובת לא נמחק בעדכון",
          psql("select lat from public.market_deals_official where tag = 'new_pinned'"), "32.79")

    # ‏גבריאלה
    check("מרכז חלקה אינו ראיה לכתובת",
          psql("select string_agg(a->>'street', ',') from jsonb_array_elements("
               "public.location_point_candidates(32.801, 35.001)->'addresses') a where a->>'street' = 'הרצל'"), "")

    # ‏החלקה חוצה את התקרה אחרי שקיבלה פינים
    psql("insert into public.market_deals_official (tag, city, gush, helka) "
         "select 'late', 'חיפה', '100', '1' from generate_series(1, 400)")
    psql("select public.deal_parcel_pins_fill()")
    check("חלקה שהגיעה לתקרה מאבדת את הפינים שלנו",
          psql("select count(*) from public.market_deals_official where gush = '100' and helka = '1' "
               "and geocode_source = 'parcels_open'"), "0")
    check("ופין של כתובת באותה חלקה נשאר",
          psql("select count(*) from public.market_deals_official where tag like '%house' and lat is not null"), "2")
    check("הרצה שנייה לא משנה דבר",
          psql("select public.deal_parcel_pins_fill()"), '{"filled": 0, "cleared": 0}')

    # ‏תקלה בכלל אינה מפילה קליטה
    psql("alter table public.parcels_open rename to parcels_gone")
    psql("insert into public.market_deals_official (tag, city, gush, helka) values ('safe', 'חיפה', '100', '1')")
    check("תקלה בפין לא מפילה את הקליטה",
          psql("select count(*) from public.market_deals_official where tag = 'safe' and lat is null"), "1")

    # ‏התור של הכפתור
    psql("delete from public.market_deals_official")
    psql("""insert into public.market_deals_official (tag, city, street, house_number, geocode_attempted_at, geocode_error) values
      ('a', 'חיפה', 'א', '1', now() - interval '10 days', 'govmap:not_found'),
      ('b', 'חיפה', 'ב', '1', now() - interval '91 days', 'govmap:not_found'),
      ('c', 'חיפה', 'ג', '1', now() - interval '10 days', null),
      ('d', 'חיפה', 'ד', '1', null, null)""")
    check("כישלון של GovMap ממתין 90 יום",
          psql("select string_agg(street, '' order by street) from public.govmap_deal_locations(150)"), "בגד")

    # ‏עסקה עם כתובת על מרכז חלקה: בתור, אחרי מי שבלי פין, ו-GovMap מחליף
    psql("alter table public.parcels_gone rename to parcels_open")
    psql("delete from public.market_deals_official")
    psql("""insert into public.market_deals_official (tag, city, street, house_number, gush, helka) values
      ('x', 'יישוב חדש', 'א', '1', '400', '1'), ('y', 'יישוב חדש', 'ב', '1', null, null)""")
    check("כתובת על מרכז חלקה נשארת בתור, אחרונה",
          psql("select string_agg(street, '') from public.govmap_deal_locations(150)"), "בא")
    psql("select public.govmap_deal_save('יישוב חדש', 'א', '1', '400', '1', null, null, 'not_found')")
    check("GovMap לא מצא: הפין נשאר והמיקום יוצא מהתור",
          psql("select (select lat from public.market_deals_official where tag = 'x') || "
               "(select string_agg(street, '') from public.govmap_deal_locations(150))"), "31.1ב")
    psql("select public.govmap_deal_save('יישוב חדש', 'א', '1', '400', '1', 31.2, 34.9, null)")
    check("GovMap מצא: נקודת הבית מחליפה",
          psql("select lat || coalesce(geocode_source, '-') from public.market_deals_official where tag = 'x'"), "31.2-")

    # ‏GovMap מחזיר נקודה בעיר אחרת
    psql("""insert into public.market_deals_official (tag, city, street, house_number, gush, helka, lat, lng) values
      ('t', 'אפרת', 'הגפן', '1', '63650', '1', 31.66, 35.15), ('t', 'אפרת', 'הגפן', '2', '63650', '1', 31.66, 35.15),
      ('t', 'אפרת', 'הגפן', '3', '63650', '1', 31.66, 35.15), ('t', 'אפרת', 'הגפן', '4', '63650', '1', 31.66, 35.15),
      ('t', 'אפרת', 'הגפן', '5', '63650', '1', 31.66, 35.15), ('bad', 'צפת', 'א', '1', null, null, 31.99, 34.90),
      ('l1', 'חיפה', 'ד', '4', '100', '7', null, null), ('l2', 'חיפה', null, null, '100', '7', null, null),
      ('hf', 'חיפה', 'ה', '5', null, null, 32.80, 35.00), ('g', 'אפרת', null, null, '6705', '1', null, null),
      ('s', 'אפרת', 'הדקל', '2', null, null, null, null)""")
    check("נקודה שנדחתה אינה נספרת כהצלחה",
          psql("select public.govmap_deal_save('אפרת', null, null, '6705', '1', 31.9975, 34.9046, null)"), "0")
    check("GovMap לפי גוש, רחוק מהעיר: נדחה ויוצא מהתור",
          psql("select (lat is null) || geocode_error || (select count(*) from public.govmap_deal_locations(150) "
               "where gush = '6705') from public.market_deals_official where tag = 'g'"), "truegovmap:far_from_city0")
    psql("select public.govmap_deal_save('אפרת', 'הדקל', '2', null, null, 31.9975, 34.9046, null)")
    check("גם עם כתובת: נקודה רחוקה נדחית",
          psql("select geocode_error from public.market_deals_official where tag = 's' and lat is null"), "govmap:far_from_city")
    psql("select public.govmap_deal_save('אפרת', 'הדקל', '2', null, null, 31.67, 35.16, null)")
    check("ונקודה בעיר נשמרת",
          psql("select lat from public.market_deals_official where tag = 's'"), "31.67")

    psql("insert into public.market_deals_official (tag, city, gush, helka) values ('sf', 'צפת', '400', '2')")
    check("פין שגוי יחיד בעיר אינו חוסם חלקה שרשומה בה",
          psql("select lat from public.market_deals_official where tag = 'sf'"), "32.9")

    psql("insert into public.market_deals_official (tag, city, gush, helka) values ('l2', 'חיפה', '100', '7')")
    check("לפני הסימון החלקה מקבלת פין",
          psql("select count(lat) from public.market_deals_official where tag = 'l2'"), "1")
    psql("select public.govmap_deal_save('חיפה', 'ד', '4', '100', '7', 32.81, 35.01, 'parcel_too_large')")
    check("נקודה תקינה עם סיבה מיותרת אינה מוחקת את השכנות",
          psql("select count(lat) from public.market_deals_official where tag in ('l1', 'l2')"), "2")
    psql("update public.market_deals_official set lat = null, lng = null where tag = 'l1'")
    psql("select public.govmap_deal_save('חיפה', 'ד', '4', '100', '7', null, null, 'parcel_too_large')")
    check("חלקה ארוכה מדי: הפינים שלנו יורדים מכל העסקאות בה",
          psql("select count(lat) from public.market_deals_official where tag in ('l1', 'l2')"), "0")

    check("הרשאות", psql("""select bool_or(has_function_privilege(r, f, 'execute'))
      from unnest(array['anon', 'authenticated']) r,
           unnest(array['public.deal_parcel_point(text,text,text)', 'public.deal_parcel_pins_fill()',
                        'public.deal_point_in_city(text,double precision,double precision)',
                        'public.deal_pin_for(text,text,text,text,text,integer)',
                        'public.market_deals_official_parcel_pin()']) f"""), "f")
    subprocess.check_call(["dropdb", "--maintenance-db=postgres", DB])


if __name__ == "__main__":
    main()
