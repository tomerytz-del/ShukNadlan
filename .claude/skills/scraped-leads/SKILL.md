---
name: scraped-leads
description: לידים מפוסטים בקבוצות פייסבוק ובמרקטפלייס בריפו של שוק נדל״ן - scraped_leads (pending_consent → consented / open_demand, וסירוב שנמחק), scraped_lead_add / scraped_lead_set_consent / scraped_leads_lifecycle, seeker_inbound ב-leads, הביקוש הפתוח שמופץ חינם לכל הסוכנים בעיר ובסוג הנכס (open_demand), agent_works_city / agent_handles_type, והלשונית "ביקוש פתוח". Use when the scraping agent adds posts, when a consented post did not become a lead or went to the wrong agent, when adding a source (another site, Instagram, Yad2 groups), when changing the 7/30 day windows, when an open demand reached agents in another city or none, or when anyone proposes inserting scraped posts directly into leads.
---

# לידים מפוסטים בפייסבוק

המסמך המלא: `docs/scraped-leads.md`. המיגרציות: `20270812090000_scraped_leads.sql`, ותקופת
ההשקה, "אני פונה" ו"ללא תיווך" ב-`20270823090000_scraped_leads_launch.sql`. ההוראות
לסוכן הסורק (גרוק): `docs/agent-skills/facebook-leads-scanner.md` - **שינוי בקריאות
או בשדות מעדכן גם אותו**, כי הסורק קורא אותו מ-`main` בתחילת כל סריקה.
כאן מה שנשבר בשקט.

## 1. פוסט אינו ליד, ולכן לא נכנס ל-`leads` ישירות

האדם לא השאיר פרטים אצלנו. **insert ישיר ל-`leads` הוא הטעות שכולם יציעו**,
והיא שוברת שלושה דברים בשקט:

- ליד בלי `agent_id` מוסתר מכל הסוכנים (ה-RLS של `leads` הוא "שלי או של
  המשרד שלי"), והטריגר `notify_agent_on_new_lead` מדלג עליו. הליד פשוט נעלם.
- אין שיוך אוטומטי לפי עיר במסד. הרוטציה של `owner-lead-intake` היא קוד TS,
  ואינה מסננת לפי עיר כשאין `neighborhood_id`.
- כל דוח, מכסה וספירה סופרים את `leads`. פוסט בלי הסכמה היה נספר כליד.

לכן הסורק קורא רק ל-`scraped_lead_add` (ול-`scraped_lead_enrich` כדי להשלים
שדות אנונימיים בפוסט קיים - לא `update` ישיר), ול-`leads` נכנס רק מה ש-
`scraped_lead_set_consent(id, 'consented')` כותבת. מקור חדש (אתר אחר,
אינסטגרם) עובר באותו מסלול: ערך ב-`v_source not in (...)` של `scraped_lead_add`,
ב-`LEAD_SOCIAL_SOURCES` (`assets/crm-leads.js`), ב-`SOURCE_LABEL` וב-`POST_SOURCES`
(`notification-push/lead-alert.ts`), ובשתי רשימות המקורות בניתוב
(`l.source in (...)` בבחירת הסוכן/ת, ו-`source_detail`). ו-`lead_source_channel()`
אם הוא לא מתחיל ב-`facebook_` - אחרת הוא נספר `other` בבקרת הלידים.
`madlan` ו-`yad2` כבר ברשימות האלה (מודעות בעלים פרטיים, `docs/scraped-leads.md`,
`docs/listing-inventory.md`). מקור חדש אחריהם נכנס לאותן רשימות, וגם ל-
`listing_inventory_sync` אם הוא מלאי ולא פוסט. בעל/ת מ-`facebook_group`
נכתב/ת ל-`listing_inventory` עם `source = facebook` מטריגר, לא מהסנכרון:
הפוסט אינו צילום עיר, וצילום יד2 לא מוחק אותו. מחפש/ת לא נכתב/ת למלאי.
ההתאמה שלו/ה למלאי ולנכסים פעילים יוצאת בשורת הביקוש הפתוח רק כש-
`scraped_lead_matching_enabled` דלוק. אין קריאה שנייה של הסוכן הסורק.

## 2. ביקוש פתוח: בלי פרטים מזהים, וזה נאכף במסד

בביקוש הפתוח מוצג `demand_summary` (‏`summary` מהסורק), **לא `property_details`**,
שמגיע בפועל עם כתובת. עמודה חדשה ב-`open_demand_list` או בהתראה - רק מה שאינו
מזהה.

`scraped_leads_anon` (check) מסרב לשם, טלפון או טקסט בכל מצב חוץ מ-
`pending_consent`. **אל תוסיפו עמודה מזהה** (מייל, שם פרופיל, תמונה) בלי
להכניס אותה לאילוץ ולשני ה-`update` שמאפסים (`scraped_lead_set_consent`,
`scraped_leads_lifecycle`). הקישור לפוסט נשאר בכוונה - דרכו מגיבים - ולכן
`open_demand_list()` היא הדרך היחידה לקרוא, בלי גישה לטבלה מהדפדפן.

בליד שנוצר מהסכמה הקישור יושב ב-`raw_message` (נחשף בפתיחה) ולא ב-
`property_details` (גלוי בליד נעול): הוא מזהה את האדם.

מחפש/ת מפייסבוק או מאינסטגרם (`kind=buyer`) נכנס/ת לביקוש הפתוח רק אחרי
insert חדש ל-`saved_searches`, כש-`social_buyer_open_demand_enabled` הוא 1
ו-`social_buyer_caps_ready()` (יומן `open_demand_notify_log` קיים). אין
מילוי לאחור. הטריגר לא קורא ל-`scraped_lead_notify_demand`. ההתראה יוצאת
אחר כך מ-`scraped_leads_lifecycle`, עד התקרה, ובלי וואטסאפ כל עוד
`whatsapp_template_cap_on()` כבויה. "אני פונה" על הודעה פרטית בלי פוסט
קורא ל-`social_buyer_handover`. תור `seeker_handoffs` נכתב רק כש-
`social_buyer_handoff_enabled` הוא 1, והוא נשאר 0. אין שליחה לפונה.

## 2א. פוסט פתוח כהתאמה ללקוח/ה: הלחיצה היא "אני פונה"

`client_demand_matches` מצליבה לקוח/ה מול פוסטים פתוחים של בעלי נכס, באותו
`client_property_match`. מה שחוזר אנונימי: **אין קישור, טלפון או
`property_details`**, והקישור נחשף רק אחרי התפיסה. פוסט "ללא תיווך" **נכנס**,
עם תגית וההנחיה של `OPEN_DEMAND_NO_BROKER` (הצעת שיווק, לא "יש לי קונה"). הלחיצה (CRM: `claimOpenDemand`; גבריאלה: כפתור שפותח
`/demand?k=`) היא `open_demand_claim_core`: אותה תקרה יומית ובלעדיות שאינה
משתחררת. **התפיסה ב-POST מ-JS, לא ב-GET**, כדי שתצוגה מקדימה לא תתפוס, ובחירה
בשורת רשימה אינה תפיסה. אל תהפכו את הדף ל-GET שתופס, ואל תוסיפו קישור לפוסט
לתשובה של `client_demand_matches`. `docs/scraped-leads.md`.

## 3. "עובד/ת בעיר" ו"מתעסק/ת בסוג" - שתי פונקציות, שלושה צרכנים

`agent_works_city` ו-`agent_handles_type` קובעות את הסוכן/ת שמקבל/ת ליד אחרי
הסכמה, את מי שמקבל/ת התראת `open_demand`, ואת מי שרואה את הלשונית. שינוי
בהגדרה משנה את שלושתם, וזו הכוונה - אל תכתבו תנאי עיר מקומי באחד מהם.
סוכן/ת **בלי** העדפות פעילות מתעסק/ת בכל סוג. ליד בעלים נשלח רק ל-`mid`/
`premium`, כי `claim_lead` חוסמת `free` על `owner_inbound` - **חוץ מתקופת
ההשקה**, שבה הליד נולד `unlocked` בלי `claim_lead`, ולכן גם `free` מקבל/ת
אותו (‏`v_launch` בשלושת התנאים ב-`scraped_lead_set_consent`).

עיר שאינה ב-`cities` (`city_id_for_name` מחזירה `null`) נשמרת, ואינה מנותבת
ואינה מוצגת. `scraped_lead_add` מחזירה `city_known: false` - הסורק צריך
לתקן את השם, לא המסד לנחש.

## 4. ההפצה: התראה, וכפתור בוואטסאפ

`open_demand_notify_cap_enabled` נולד 0. כבוי: `open_demand` נכתבת **לכל**
סוכן/ת מתאים/ה. נמדדו 51 עד 54 סוכנים לפוסט. דלוק: עד `open_demand_notify_cap`
(8), קודם מי שלא תפס/ה ליד ב-`open_demand_pull_lookback_days` (14). האות הוא
`claim_lead` (פתיחה אחרי `created_at`) ו-"אני פונה", לא שיוך ולא
`agent_clients`. שובר שוויון: ההתראה האחרונה הישנה, ואז `random()`.
מנותק/ת, `license_status` של `not_found`/`inactive`, והשתקת פעמון יוצאים
מהתקרה רק כשהדגל דלוק. שעות שקט ושמירת ההתפרצות נשארות ב-`notification-push`,
כי `demand_notified_at` נכתב פעם אחת. הלשונית לא נחתכת. היומן:
`open_demand_notify_log`. היא **לא** בעדיפות
(`notification_push_priority_types`) ולא צריכה להיות: אף אחד לא מחכה בצד
השני, והתקרה היומית היא מה שמגן על המספר מול Meta (הסקיל
`agent-notifications`, סעיף 8). וואטסאפ על פוסט אחד יוצא רק ל-
`notif_burst_demand_fanout` הראשונים (ברירת מחדל 15, `0` מבטל), לפי עיר
המשרד ואז פעילות. השאר נשארים בפעמון (`suppress_push`). אין למחוק אותם
מההפצה ואין לדלג עליהם: `demand_notified_at` נכתב פעם אחת לכולם.

אין לה מזהה, ו-`itemPath` מחזיר לכולן `/crm?goto=accLeads&tab=demand`, ולכן
הודעה של כמה ביקושים היא יעד אחד ויוצאת **ככפתור** (`cta_url`, "📣 לביקוש
הפתוח"). **אל תוסיפו מזהה ביקוש לנתיב**: שני ביקושים יהפכו לשני יעדים,
וההודעה תחזור לקישורים. הפעמון (`openNotificationTarget`) ו-`handleGotoParam`
(‏`tab=demand`) פותחים את אותה לשונית.

## 5. כפילויות - שלוש שכבות, ולא אינדקס על טלפון

`(source, external_ref)` ייחודי, ו-`external_ref` קנוני (`scraped_lead_ref`:
בלי `www.`/`m.`, בלי פרמטרי מעקב, ו-hash כשהכתובת מחוץ ל-
`leads_external_ref_format`). פוסט שבעליו סירב/ה - `scraped_lead_blocks`
(hash בלבד, נמחק 30 יום אחרי הפוסט). אותו אדם - `phone_hash`, מזהה
פסאודונימי (sha256 של `phone_tail9` עם מלח קבוע) ב-`scraped_leads`. הוא
נשאר אחרי שהטלפון נמחק ביום 7 או בהסכמה, ונמחק עם השורה 30 יום אחרי
הפוסט. פונקציה ש-`anon` או `authenticated` יכולים לקרוא לא מחזירה אותו.
ב-`leads` נשאר `phone_tail9`. בלי ה-hash, פוסט חוזר מהיום
השמיני נקלט שוב. **לא אינדקס ייחודי על טלפון**: אותו אדם יכול להיות מחפש/ת
היום ובעלים בעוד חודש. מילוי כותב רק `phone_hash` ולא נוגע ב-`demand_notified_at`.
מספר מרכזיה של מדלן (`073`, `083`, `093`, `033`, גם עם `972`) הוא
`madlan_switchboard_phone`: `phone_hash` נשאר ריק, ושתי מודעות עם אותו
מספר לא מתאחדות. מספר נייד אמיתי כן. ביד2 אותן קידומות נשארות מספר אמיתי.
מודעת יד2 בלי טלפון נקלטת. מודעת מדלן בלי טלפון שמתנרמל ל-E.164 לא פותחת ליד בסנכרון המלאי (השורה במלאי נשמרת, `20280106090000`); קריאה ישירה ל-`scraped_lead_add` עדיין מקבלת מדלן בלי טלפון. שאר המקורות נדחים ב-`missing_phone`.
המודעה נפתחת מכרטיס ב-CRM, בכפתור נפרד מ-"אני פונה". פתיחת המודעה לא
תופסת את הביקוש ולא נספרת בתקרה. `board_listing_url` לא נכתב להתראה,
לוואטסאפ או למייל. דחיות `missing_phone` ישנות נכנסו עם `push_site_only`,
בלי דחיפה. אין חסימת סירוב לצמיתות: אחרי 30 יום מותר לקלוט שוב.

שכבה רביעית היא **סימון ולא חסימה**. `board_cross_source_match` מסמנת
`is_duplicate` כשמודעת יד2 ומודעת מדלן חולקות עיר, `deal_type`, `rooms`
ומחיר בתוך הרצועה (2% מהמחיר הגבוה, ורצפה של 10000 במכירה או 100
בשכירות). השורה נכנסת, תשובת ה-RPC לא משתנה, ו-`scraped_lead_notify_demand`
עדיין נקראת. מי שמחליף את `scraped_lead_add` או את `listing_inventory_sync`
מעתיק את הקריאה לסימון, ואת קליטת המאפיינים (`v_feats` -> `features`, ‏`v_cond` -> `condition`, ‏`20271214090000`): מפתחות בוליאניים של הסורק הופכים לקודים של `properties.features`, רק `true` נכנס, והסנכרון מאחד ולא מחליף. קוד שחסר במערך הוא "לא צוין", לא "אין". הסימון סימטרי (שני הצדדים), והצרכנים מסתירים רק את הצד החדש דרך `board_dup_hidden`, לא לפי `is_duplicate` לבדו. פייסבוק ומודעה מאותו לוח לא נספרים.
מועמד מ-`scraped_leads` רק ב-`pending_consent`, `consented` או `open_demand`.
`docs/listing-inventory.md`.

## 6. תקופת ההשקה - בהגדרה, לא בקוד

`pricing_config.scraped_leads_launch_until` (‏`yyyymmdd`, ‏`0` = כבוי) ו-
`scraped_leads_launch_active()`. בהשקה: ביקוש פתוח מרגע הקליטה (גם
`pending_consent`), וליד אחרי הסכמה נולד `unlocked` עם `quota_source =
'launch_free'`. **אל תכתבו תאריך בפונקציה**, ואל תפתחו בהשקה ליד דרך
`claim_lead` - היא מחייבת. בביקוש הפתוח מוצג `demand_summary` ולא
`property_details` (שמגיע עם כתובת). התראה אחת לפוסט (`demand_notified_at`).

**מה נחשב ביקוש פתוח - `scraped_lead_is_demand`, הגדרה אחת** לרשימה, לתפיסה
ולהתראה. ‏`no_broker` (`post`/`group`): בעלים מוצגים עם הנחיה, מחפשים לא.
"אני פונה" (`open_demand_claim`) - סוכן/ת אחד/ת לביקוש, לא משתחרר, עד
`open_demand_claims_daily` ביום; ואם האדם מסכים/ה הליד הולך למי שתפס/ה, אם
הוא/היא רשאי/ת לסוג.

## 7. החלונות: 72 שעות, 7 ימים, 30 יום

- `scraped_lead_add` דוחה פוסט פייסבוק מלפני יותר מ-72 שעות (`post_too_old`).
  במדלן וביד2 אין פניה לבעלים. `first_seen_at` בלי `date_known` לא נדחף -
  אבל עובר לביקוש פתוח אחרי 7 ימים כמו כל שורה. לכן סורק **לא** שולח מודעות
  יד2/מדלן ל-`scraped_lead_add`; הן נכנסות רק דרך `listing-inventory-intake`,
  שזורעת עיר חדשה בשקט ופותחת ליד רק למודעה חדשה (64 לידים שגויים בטבריה,
  15.12.2026, `docs/scraped-leads.md` "מדלן").
  עד `madlan_notify_daily_cap` מודעות מדלן ביום, ועד `yad2_notify_daily_cap`
  מודעות יד2 ביום. כל מקור סופר רק את השורות שלו (`push_site_only = false`,
  מאז חצות בישראל). הספירה ננעלת ב-`pg_advisory_xact_lock` במפתח של המקור
  לפני ה-`count` (מדלן 881151301, יד2 881151302). בחירת הסוכן/ת
  (`scraped_lead_pick_agent`) נעולה ב-881151303 יחד עם ה-insert **רק**
  כש-`board_rr_enabled = 1`. כבוי אין נעילה נוספת: סנכרון עיר מחזיק את
  העסקה עד הסוף, ומנעול גם כשהדגל כבוי היה עוצר סנכרון מקביל.
  `board_rr_enabled` נולד 0: כבוי, הציון הגבוה ואז ה-uuid הנמוך, כמו
  היום. דלוק: רצועת ציון (מרחק 0 עד N), תקרה יומית לסוכן/ת, והשיוך
  הישן קודם; אם לא נשאר אף אחד/ת זה ביקוש פתוח. `board_rr_noresp_gate`
  הוא 5 (לידים ב-14 יום), ורץ רק כשהסיבוב דלוק. מענה הוא
  `first_response_at` או שלב/הערה ב-`lead_work` או `agent_calls.lead_id`,
  לא יומן הוואטסאפ. אין החרגה של מנהל/ת הפלטפורמה. אין תזכורת ואין
  התראה חדשה. בלשונית "ביקוש פתוח": לא נתפס קודם, אחר כך `facebook*`,
  ובתוך הרביעייה הסדר של `open_demand_rows`. פוסט שנתפס לא עולה מעל
  ביקוש פתוח ממקור אחר.
  הליד חינם
  (`madlan_free` / `yad2_free`) נרשם `assigned` ב-`lead_routing_log`
  (בלי טלפון; לא `unrouted`, כי זה מעיר את כל מנהלי הפלטפורמה). הליד הזה **אינו
  נספר במענה הראשון** ולא פותח משימת "לחזור לליד חדש" (`lead_is_board()`,
  ‏`20271203120000`, ובדפדפן `leadIsBoard`). מקור לוח שלישי נכנס לשתיהן, ולא
  מסמנים לידים כאלה מטופלים בכניסה (`docs/scraped-leads.md`, "לידים מהלוח
  ומענה"). מודעת יד2 בלי טלפון נקלטת. מודעת מדלן בלי טלפון שמתנרמל ל-E.164 לא פותחת ליד בסנכרון, ופרסום חוזר לא נפתח אם יש ליד לאותו מזהה מודעה או לאותו טלפון ב-30 הימים האחרונים (`20280106090000`). פייסבוק בלי טלפון
  נדחה. מלאי חי: `listing_inventory_sync`, הסנכרון
  הראשון של עיר זורע בלי לידים, השלמה גדולה פי 2 בתוך יומיים זורעת שוב,
  דחייה לא מנוסה עד 30 יום או עד שינוי טלפון או מחיר, ותמונה ריקה לא מוחקת
  (`docs/listing-inventory.md`).
- 7 ימים מ-`consent_requested_at` (או מהקליטה) - ביקוש פתוח.
- 30 יום מ-`posted_at` - מחיקה, בכל מצב. **לא `created_at`**: זה מה שהובטח.

`created_at` של הליד ב-`leads` הוא רגע ההסכמה ולא רגע הפוסט, בכוונה: אחרת 12
שעות הבלעדיות של ליד בעלים נגמרות לפני שהוא נולד, וזמן התגובה בדאשבורד
המשרד מתנפח. תאריך הפוסט נכתב ב-`raw_message`.

`scraped_leads_lifecycle` ו-`scraped_lead_matching_rest` חולקות מנעול ייעוץ
`scraped_leads_dispatch` כפקודה הראשונה. מחזור החיים מחכה. הגל השני מוותר
ומחזיר 0. מי שמגדיר/ה אותן מחדש מעתיק/ה את הנעילה: מחזור החיים נועל קודם
את הפוסטים הישנים ואז עובר לפי id, והגל השני עובר לפי id, ושניהם יכולים
לחכות זה לזה. `scraped_lead_matching_enabled` נשאר 0.

## לפני הדחיפה

בדיקה של ממש: Postgres 16 מקומי (`/usr/lib/postgresql/16/bin`, כמשתמש
`nobody`), stub של הטבלאות שהמיגרציה נוגעת בהן, המיגרציה **פעמיים**, ותרחיש
שעובר על כל מצב: הסכמה, סירוב וחסימה, ביקוש פתוח ומי קיבל/ה, סוכן/ת מעיר
אחרת שלא רואה, ומחיקה אחרי 30 יום.

```sh
python3 scripts/check_migration_versions.py --base-ref origin/main
python3 scripts/check_function_grants.py
python3 scripts/check_table_grants.py
python3 scripts/check_notif_links.py
python3 scripts/check_long_dash.py
node --check assets/crm-leads.js
```
