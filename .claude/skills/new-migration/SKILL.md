---
name: new-migration
description: כתיבת מיגרציה ל-Supabase בריפו של שוק נדל״ן - שם קובץ, אידמפוטנטיות, ואיסור החלת DDL מחוץ לצינור. Use when changing the database schema, adding a table/column/index/policy/function/trigger, writing a file under supabase/migrations, or when db push fails with "Remote migration versions not found". Also when adding a second foreign key to the same target (e.g. agency_members), which breaks PostgREST embeds with PGRST201.
---

# מיגרציה חדשה

## הכלל היחיד שאסור להפר

**שינוי סכימה נכנס רק כקובץ ב-`supabase/migrations/`.**

אסור להחיל DDL דרך `apply_migration` של Supabase MCP, דרך הדשבורד, או דרך
`psql` ידני — גם לא "רק כדי לבדוק", וגם לא כשזה נראה כמו הדרך המהירה.

**למה זה שובר:** כל כלי כזה רושם את ההחלה ב-
`supabase_migrations.schema_migrations` תחת `version` של **רגע ההרצה**,
ולא תחת ה-version שבשם הקובץ. נוצרת רשומה שאין לה קובץ מקומי, ו-`db push`
מסרב לרוץ בגללה — ל**כל** המיגרציות שאחריה, גם החדשות לגמרי:

```
Remote migration versions not found in local migrations directory.
```

הכשל ערמומי כי הסכימה עצמה **נכונה**: העמודה נמצאת שם, האתר עובד, ורק
הצינור מת. כך זה קרה ב-2.9.2026 (PR #137), וההרצה הבאה נפלה.

**קריאה מותרת ומומלצת** — `execute_sql` עם `select`, בדיקת סכימה, שמות
עמודות, ספירת שורות. הגבול הוא בכתיבת DDL בלבד.

זו גם הדרך הנכונה לאמת מיגרציה לפני שדוחפים: להריץ את גוף ה-`select`
שבתוכה כשאילתה רגילה ולראות שהתוצאה נכונה.

## שם הקובץ

```
supabase/migrations/YYYYMMDDHHMMSS_שם_קצר.sql
```

ה-version חייב להיות **ייחודי וגדול מהאחרון**. version כפול — קורה בין
שני PR-ים מקבילים — מפיל את כל ה-job **בצעד השלישי, לפני שהוא נוגע
במסד**, ולכן גם המיגרציות התקינות של אותו מיזוג דולגות וכל push עתידי
ל-main נכשל עד שזה נפתר. זה קרה כאן ארבע פעמים.

```sh
ls supabase/migrations | tail -3     # ממה להמשיך
python3 scripts/check_migration_versions.py --base-ref origin/main
```

הבדיקה חוסמת ב-CI. **מה שהיא אינה תופסת** - ‏PR אחר שמוזג אחרי שה-PR
שלכם עבר ירוק ולוקח את אותו מספר - ואיך ממספרים מחדש בלי לשבור הפניות של
המיגרציה של `main`: הסקיל `deploy-path`, סעיף 3. שם גם מיזוג `main` לענף
של מישהו אחר בלי לאבד דבר.

## עשרה כללי כתיבה

### 1. אידמפוטנטית — היא עלולה לרוץ שוב

```sql
alter table x add column if not exists y text;
create or replace function …
create index if not exists …

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'my_check') then
    alter table x add constraint my_check check (…);
  end if;
end $$;
```

### 2. `create or replace view` — עמודה חדשה **בסוף** בלבד

הכנסת עמודה באמצע מפילה את ההחלפה.

### 3. הקוד והמיגרציה נכנסים יחד - או המיגרציה קודם

קוד בלי המיגרציה שלו הוא HTML באוויר בלי סכימה. אבל גם באותו PR יש חלון:
‏Netlify מפרסם תוך שניות, והמיגרציה רצה דקות אחריו. קוד שקורא עמודה חדשה
סובל את היעדרה, או שהמיגרציה נכנסת קודם ב-PR משלה (חינם - PR של מיגרציה
בלבד אינו עולה דיפלוי). ‏`drop`/`rename` - בסדר ההפוך. הטבלה המלאה:
הסקיל `deploy-path`, סעיף 2.

### 4. פונקציה חדשה — להחליט על ההרשאות במפורש

ברירת המחדל של Postgres היא `EXECUTE` ל-`PUBLIC`, ו-PostgREST חושף כל
פונקציה ב-`/rest/v1/rpc/<שם>`. פונקציה `SECURITY DEFINER` שכותבת למסד
ואין בה בדיקת הרשאה היא **נקודת קצה פתוחה לכל אנונימי/ת**:

```sql
-- פונקציה שנקראת רק מ-Edge Function או מ-cron
revoke all on function public.my_fn(uuid) from public, anon, authenticated;
grant execute on function public.my_fn(uuid) to service_role;
```

**‏`from public` לבדו אינו מספיק, וזו המלכודת.** ‏Supabase מגדירה הרשאות
ברירת מחדל שמעניקות `EXECUTE` ל-`anon`, ל-`authenticated` ול-`service_role`
על כל פונקציה חדשה בסכימה `public` — כהרשאות **ישירות**, לא דרך `PUBLIC`.
לכן `revoke ... from public` מוריד את הרשאת ה-`PUBLIC` של Postgres ומשאיר
את שלושתן כפי שהיו, וה-`grant` שאחריו **מוסיף** ואינו מחליף. חייבים למנות
את התפקידים בשם — **את כולם**.

זה קרה שלוש פעמים:

| מיגרציה | מה נשאר פתוח |
| --- | --- |
| ‏`20261112090000` | חמש פונקציות **כתיבה** ל-`anon` |
| ‏`20261226090000` | ‏`city_id_from_address` ועוד ארבע ל-`anon`, חודש אחרי הראשונה |
| ‏`20261227090000` | ‏`order_lead_candidates` ל-**`authenticated`**, כי הסגירה הקודמת מנתה `public` ו-`anon` בלבד |

השורה הבטוחה מונה את שלושתם, וגם כשזה נראה מיותר:

```sh
python3 scripts/check_function_grants.py
```

הבדיקה חוסמת ב-CI `grant` שמדיר `anon` או `authenticated` בלי `revoke`
שמוציא אותו בפועל, **וגם `SECURITY DEFINER` שאין עליה שום החלטה** - לא
‏`grant` ולא `revoke` שמונה את שני התפקידים.

**המקרה השני הוא השקט מבין השניים.** הבדיקה נדלקה פעם רק מ-`grant`, ולכן
פונקציה שנכתבה בלי שום שורת הרשאות לא נראתה לה כלל:
‏`saved_search_quiet_now()` (‏`20260830090000`) ישבה פתוחה ל-`anon` ול-
‏`authenticated` עד `20270322090000`. היא נמצאה בהשוואת סקירות קוד, לא
בבדיקה ולא בסוכן התפעולי - שסורק רק `SECURITY DEFINER`, והיא `INVOKER`.
‏INVOKER חסומה ב-RLS ולכן אינה נחסמת ב-CI, אבל הכלל כאן עדיין חל עליה:
**כל פונקציה חדשה נולדת עם שורת הרשאות.** חמש הוותיקות שנשארו בלי החלטה
רשומות ב-`UNDECIDED_DEFINER_OK` בראש הסקריפט, כל אחת עם הסיבה שלה.

ואם היא כן נועדה לדפדפן — עדיף `SECURITY INVOKER` (ברירת המחדל), כדי
ש-RLS ימשיך לחול. `SECURITY DEFINER` רק כשצריך לעקוף אותו במכוון, ואז
עם בדיקת קורא/ת בפנים (`current_is_platform_admin()`, `auth.uid()`).

התקדים: חמש פונקציות כאלה היו פתוחות ל-`anon`, ואחת מהן אפשרה לשנות את
המסלול של כל מנוי/ה בשתי בקשות HTTP בלי התחברות.

**ופונקציה שנועדה ל-`anon` בכוונה נרשמת אצל הסוכן התפעולי באותו PR**, אחרת
היא ממצא `anon_secdef_unguarded` לנצח: קריאה בלבד ב-`PUBLIC_RPC`, וכתיבה ב-
‏`PUBLIC_RPC_WRITES` (‏`ops_agent/config.py`) עם **הטבלאות** שמותר לה לכתוב
אליהן - רק כשהקורא/ת מחזיק/ה את המפתח הציבורי בלבד, הקלט מאומת בגוף ויש תקרה
נגד הצפה (‏`record_link_click`, 2.11.2026). יעד כתיבה שלא הוצהר, או
‏`grant`/`revoke`/`truncate` בגוף, מחזירים אותה ל-`high`.

#### ‏4א. טבלה או view חדשים - `grant` מפורש, לא רק `revoke`

**מ-30.10.2026 Supabase אינה מעניקה הרשאות לטבלה חדשה ב-`public`**, גם
בפרויקט הקיים. עד אז כל טבלה נולדה עם `select, insert, update, delete`
ל-`anon`, ל-`authenticated` ול-`service_role`, ולכן המיגרציות כאן רק
**הורידו** מה שלא רצו (‏`revoke all on table ... from anon`) ונשענו על השאר.
אותו קובץ יוצר מאותו יום טבלה שאיש אינו ניגש אליה: ה-CRM מקבל
‏`permission denied`, וגם פונקציות ה-Edge - ‏`service_role` עוקף RLS, לא
הרשאות טבלה. הטבלאות הקיימות שומרות את מה שיש להן.

```sql
create table if not exists public.my_table (...);
alter table public.my_table enable row level security;
-- להחליט על כל אחד משלושת התפקידים בשם, לפי מי שבאמת ניגש:
grant select, insert, update, delete on table public.my_table to authenticated, service_role;
revoke all on table public.my_table from anon;
```

‏`revoke` הוא החלטה תקפה ("לתפקיד הזה אין גישה"). ‏`grant` לא מחליף RLS:
טבלה שהדפדפן ניגש אליה נשארת עם RLS ו-policy, וה-`grant` רק פותח את
הדלת ש-RLS שומר עליה. אותו כלל חל על **view חדש** (‏`alter default
privileges ... on tables` חל ב-Postgres גם על views); החלפת view קיים
ב-`create or replace` שומרת את ההרשאות שלו.

```sh
python3 scripts/check_table_grants.py
```

הבדיקה חוסמת ב-CI, באותו job `הרשאות פונקציות`, טבלה או view שנוצרו
אחרי `CUTOFF` בלי `grant`/`revoke` שמונה כל אחד משלושת התפקידים.

### 5. גרש בתוך מחרוזת מוכפל, ולא מוברח בבקסלאש

```sql
-- שבור: הגרש סוגר את המחרוזת, וכל מה שאחריו הוא SQL שבור
comment on function f() is 'ג\'ת אינה גת';

-- נכון: הכפלה
comment on function f() is 'ג''ת אינה גת';
```

ב-PostgreSQL עם `standard_conforming_strings = on` — ברירת המחדל, ונבדק
בפרודקשן — **בקסלאש אינו תו בריחה**.

**זה כבר הפיל את הפרודקשן.** ‏`20261210090000` נפלה על התו הראשון של
ההערה הראשונה שלה (`syntax error at or near "ת"`), ומכיוון ש-`db push`
מריץ לפי סדר — **שבע המיגרציות של אותו מיזוג נעצרו יחד**. הסכימה לא
השתנתה כלל, וה-HTML כבר היה באוויר.

הטעות שקטה לגמרי בכתיבה: הקובץ נראה תקין ושום עורך לא מתלונן.

```sh
python3 scripts/check_migration_quotes.py
```

הבדיקה חוסמת ב-CI מחרוזת שלא נסגרה ובקסלאש לפני גרש. בתוך גוף
מצוטט ב-`$$` היא אינה מתלוננת, כי שם יושבים regex-ים עם גרשים בכוונה.

### 6. מפתח זר **שני** לאותה טבלה שובר כל embed קיים שלה

עמודה חדשה שמפנה לטבלה שכבר יש אליה מפתח זר — `referred_by` לצד
`agent_id`, שניהם ל-`agency_members` — הופכת כל `agency_members(…)` בלי
שם מפתח לדו-משמעי. ‏PostgREST מסרב לבחור (‏**PGRST201**), **השאילתה כולה**
נכשלת, ו-supabase-js מחזיר `data: null`. קוד שבודק רק `if (!data)` עונה
"לא נמצא".

**זה קרה ב-#508** (‏30.9.2026): המיגרציה עצמה תקינה, הסכימה נכונה, ה-CI
ירוק — ומאותו רגע `property-visualize` ו-`property-inquiry-intake` ענו
‏404 על כל נכס. אף הדמיה לפי דרישה ואף פנייה מדף נכס לא נרשמו שלושה ימים,
ומה שהגולש/ת ראה/תה היה "לא הצלחנו ליצור את ההדמיה כרגע".

לכן מיגרציה שמוסיפה מפתח זר:

```sh
# 1. האם כבר יש מפתח זר מהטבלה הזו לאותו יעד?
grep -rnE "\.from\(['\"]<הטבלה>['\"]\)" supabase/functions assets *.html \
  | head   # ואז לחפש בשרשרת embed של היעד בלי '!'
```

2. כל embed כזה מקבל שם מפתח באותו PR:
   `agency_members!properties_agent_id_fkey(tier)`.
3. הטבלה נכנסת ל-`MULTI_FK_TABLES` ב-`scripts/check_agency_embed.py` (אם
   היעד הוא `agency_members`), כדי שגם embed עתידי ייחסם ב-CI.

**וטבלת קישור היא קשר שני גם בלי מפתח זר נוסף.** טבלה עם `primary key
(property_id, agency_id)` ושני מפתחות זרים (‏`property_share_exclusions`,
‏#1589) הופכת כל `agencies(...)` מ-`properties` ל-PGRST201 - וב-9.12.2026
דף הנכס הציג "הנכס לא נמצא" לכל נכס. ‏`scripts/check_embed_ambiguity.py`
(באותו job `הרשאות פונקציות`) בונה את גרף הקשרים מהמיגרציות ומחסום
**כל** embed בלי `!hint` בין זוג דו-משמעי, בלי רשימה ידנית. טבלה שנוצרה
לפני המיגרציות (‏`properties`, `agencies`...) יושבת ב-`BASELINE_FKS` בראש
הסקריפט. embed מחרוזת שאין לו אב ידוע ושבטוח: `// embed-ok` באותה שורה.

### 7. ‏policy שפותח שורה לצד שני - `with check` לא נועל את עמודות הבעלות

‏policy של `update` נבדק על השורה **החדשה** רק במה שכתוב ב-`with check`.
אם כתוב שם רק `referred_by = current_agent_id()`, אז `agent_id` ו-
‏`agency_id` פתוחים לכל ערך - ומי שקיבל/ה גישה ב-policy יכול/ה להעביר את
השורה למשרד אחר ב-`update` רגיל, בלי הפונקציה שאמורה לבדוק את זה.

**זה קרה ב-`20270128090000`** (הפניות מהמשרד), ונמצא בסקירה רק ב-8.10.2026:
ההערה בקובץ הבטיחה "ההעברה רק דרך `refer_to_agent()`", ושלושה policies
השאירו את `agent_id`/`agency_id`/`referred_by` פתוחים. התיקון -
‏`20270323090000_guard_ownership_columns.sql`.

לכן עמודה שקובעת **מי רואה את השורה** (בעלים, משרד, מי שהפנה/תה) ננעלת
בטריגר `before update` שמאפשר שינוי רק כש-`current_user` אינו
‏`authenticated`/`anon` - כלומר מפונקציית `SECURITY DEFINER` או מ-
‏`service_role`. טריגר ולא עוד תנאי ב-policy, כי policies מתחברים ב-OR:
כל אחד צריך לנעול בנפרד, וה-policy הבא שייכתב פותח מחדש. ‏policy חדש
על `properties` או `agent_clients` כבר מכוסה ב-`guard_ownership_columns()`;
טבלה אחרת עם אותו מבנה צריכה טריגר משלה.

### 8. רשימה סגורה שגם PR אחר מוסיף לה - מוסיפים, לא כותבים מחדש

אילוץ `check (x in (...))` או פונקציה שמוחלפת ב-`create or replace` נכתבים
**כולם מחדש** בכל מיגרציה. כשיש שני PR-ים פתוחים, כל אחד העתיק את הגרסה מ-
`main`, ומי שממוזג שני מוחק את מה שהראשון הוסיף - בלי שגיאה, כי כל קובץ
תקין לבדו. ואם כבר נכתבו שורות עם הערך שנמחק, ה-`add constraint` נכשל
וכל צינור המיגרציות נעצר.

**זה כמעט קרה ב-10.2026:** ‏#702 הוסיף ל-`notifications_type_check` את
‏`security_alert`, ו-#711 את `showcase_meeting`, ושניהם כתבו רשימה מלאה.

- **סוג התראה:** ‏`select public.notification_types_add(array['הסוג'])`,
  שמוסיפה למה שקיים ברגע הריצה. ‏`check_notif_type_constraint.py` חוסם ב-CI
  רשימה קשיחה במיגרציה מ-`20270420090000` והלאה.
- **רשימה סגורה אחרת:** אותו דפוס - לקרוא את מה שקיים ב-`pg_constraint`
  ולהוסיף, או לכתוב פונקציה כמו `notification_types_add`.
- **פונקציה שמוחלפת:** לפני המיזוג, ‏`git fetch origin main` ולבדוק שאין
  מיגרציה חדשה שמגדירה אותה מחדש (הפקודה בסקיל `agent-notifications`,
  סעיף 3), ושאין PR פתוח שנוגע בה. ו-`md5(prosrc)` בפרודקשן מול הגוף
  שהעתקת - כך מוכיחים שהבסיס הוא מה שרץ.

**ולמה ההשוואה לפרודקשן ולא לקובץ האחרון: יש בפרודקשן מה שאין בריפו.**
‏2.11.2026: ‏`deal_settlements.fail_streak`, הטריגר שלו וההשהיה בתוך
‏`deal_sync_plan` נמצאו בפרודקשן בלי שום קובץ - הוחלו מחוץ לצינור, **ובלי
רשומה ב-`schema_migrations`**, ולכן `db push` לא נשבר ואיש לא שם לב. מיגרציה
שהייתה מעתיקה את `deal_sync_plan` מ-`20270403090000` הייתה מוחקת את ההשהיה
בשקט. מי שמוצא/ת פער כזה כותב/ת אותו לקובץ כ**העתק מדויק** (מ-`pg_get_functiondef`
ו-`pg_get_triggerdef`), באותו PR ולפני כל שינוי - כך נעשה ב-`20271102120000`.

### 9. אובייקט ב-`private` שנוצר במיגרציה קודמת אינו קיים ב-CI

‏"החלת מיגרציות על Postgres" משחזרת את הסכימה מ-`pg_dump --schema=public`
של הפרודקשן, ויוצרת את `private` **ריקה** (`scripts/apply_pending_migrations.py`).
כל מה שישב ב-`private` - ‏`private.city_price_table_mv`, ופונקציות העזר
שלה - קיים בפרודקשן ואינו קיים שם. מיגרציה **ממתינה** שנוגעת בו בהצהרה
סטטית (‏`comment on materialized view`, ‏`alter`, ‏`grant`, ‏`create index on`)
נופלת ב-CI עם `relation "private.…" does not exist`, וממשיכה לעבור
בפרודקשן: בדיוק הכשל שבדיקה נדרשת אדומה ואין בו שום תקלה אמיתית (‏#1253,
12.11.2026, ההערה על התמונה).

- **אובייקט שהמיגרציה עצמה יוצרת** (למשל `private.city_price_table_state`)
  - בסדר, הוא נוצר לפני שמשתמשים בו.
- **אובייקט מקודמת** - עוטפים ב-`do $$ ... if to_regclass('private.x') is not
  null then ... end if; end $$;`. גוף פונקציה ב-plpgsql אינו נפתר ביצירה,
  ולכן שם אין צורך.
- **לא** מוסיפים stub של האובייקט ל-`apply_pending_migrations.py` כדי
  "שהבדיקה תעבור": הבדיקה צריכה להוכיח שהמיגרציה סובלת את מה שהיא אינה
  מכירה, ולא לשקר לה שהוא שם.
- לבדוק מקומית פעמיים, בלי האובייקט ואיתו, ושהרצה שנייה אידמפוטנטית.

### 10. מעתיקים פונקציה קיימת - גם את `security definer` ואת `search_path`, לא רק את הגוף

`create or replace` מחליף את **כל** ההגדרה, ולכן `security invoker` שבגוף
המועתק דורס `alter function ... security definer` שנוסף במיגרציה מאוחרת יותר
בשורה נפרדת. ‏md5 של הגוף תואם, והבדיקות עוברות - כך `20280521090000` החזירה את
`agent_reminder_findings` ל-invoker, ו"תזכורות וטיפים" ב-CRM נפל ב-
`permission denied` עד `20280521120000`. לפני ההעתקה:

```sql
select prosecdef, proconfig, md5(prosrc) from pg_proc
 where oid = 'public.agent_reminder_findings(uuid)'::regprocedure;
```

ומחפשים `alter function public.<שם>(` בכל המיגרציות, לא רק את ה-`create` האחרון.

## שלוש הבדיקות של המשפחה, ואיך לדרוש אותן

שלושתן קוראות קבצים בלבד, רצות על **כל** PR, ונושאות שם job מובחן כדי
שאפשר יהיה לדרוש אותן בהגנת הענף:

| שם ה-job | מה הוא תופס |
| --- | --- |
| `גרסאות מיגרציה` | ‏version כפול, שם פסול, version שאינו גדול מהאחרון |
| `הרשאות פונקציות` | ‏`grant` שמדיר תפקיד בלי `revoke` שמוציא אותו, וטבלה או view חדשים בלי החלטה מפורשת לשלושת התפקידים |
| `מיתרים במיגרציות` | מחרוזת שלא נסגרה, וגרש מוברח בבקסלאש |

**למה הן רצות על כל PR ולא רק על PR שנוגע במיגרציות:** בדיקה נדרשת
שמדולגת נשארת `Expected - waiting for status`, וה-PR אינו ניתן למיזוג
לנצח. הפרטים: `docs/supabase-migrations.md`.

## `update` במיגרציה מפעיל טריגרים, גם כשהערך לא השתנה

מיגרציה שמעדכנת שורות קיימות (backfill) רצה על המסד החי עם כל הטריגרים של הטבלה. **טריגר `UPDATE OF
<עמודה>` נורה לכל שורה שהעמודה מופיעה ב-`SET` שלה, גם אם הערך זהה.** ב-`properties` זה אומר, למשל, ש-
`set condition = ...` על 14 נכסים שולח את שאלת היזם של גבריאלה (`properties_building_developer_ask`) על כל
ה-14, גם על ה-11 שהמצב שלהם לא השתנה (2.12.2026, `20271221090000`). לפני backfill:

- `pg_get_triggerdef` לכל הטריגרים של הטבלה (קריאה בלבד), ולבדוק אילו נורים על העמודות שב-`SET`.
- עמודה שהערך שלה משתנה רק בחלק מהשורות מקבלת `update` נפרד, עם תנאי שמשאיר רק את השורות האלה.
- backfill **לפי מזהים**, עם תנאי אחרון שהופך הרצה שנייה לאפס שורות.
- לומר למשתמש/ת מראש אילו הודעות או התראות ייצאו (שאלה לסוכן/ת, "כדאי לרענן תיאור", חיפושים שמורים).
- **`properties.updated_at` הוא שעון "לא עודכן מזמן"** (`stale_listings`), וכל `update` היה מאפס אותו
  (43 נכסים קיבלו אותו תאריך ב-10.11.2026). מ-`20280203090000` הטריגר משאיר אותו כש-
  `set local app.keep_updated_at = '1'` בטרנזקציה, וכשרק עמודות מערכת השתנו. backfill של נכסים:
  `set local app.keep_updated_at = '1';` בראש הקובץ (המיגרציה רצה בטרנזקציה אחת).

## כתיבת ההערה בראש הקובץ

מיגרציות בריפו הזה נפתחות בהסבר — מה שבור היום, למה זה שובר, ומה נכנס.
המסמך הזה הוא מה שקוראים בעוד חצי שנה. `20261109090000_street_registry.sql`
הוא דוגמה טובה.

## אחרי המיזוג

**מבט אחד ב-Actions.** workflow אדום שם הוא **תקלת פרודקשן ולא רעש CI**:
ה-HTML כבר באוויר, והסכימה לא. מה ה-workflow מיישר בעצמו ומתי הוא נכשל:
הסקיל `deploy-path`, סעיף 2. הסיפור המלא: `docs/supabase-migrations.md`.
