#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מחיר שמוצג לגולשים חייב להיות המחיר שהמסד גובה.

**הכשל שהבדיקה הזו חוסמת:** מחיר אחד כתוב בשישה מקומות לפחות -
‏`pricing_config` במסד (מה שנגבה), טבלת ההשוואה והשאלות הנפוצות ב-
‏`pricing.html`, הכרטיסים ב-`assets/tiers.js`, ‏`TIER_PRICES` ב-
‏`_shared/launch-promo.ts`, ותגית ה-`description` של הדף. אף אחד מהם אינו
שובר כשאחר משתנה: מיגרציה שמעלה את המספר הווירטואלי ל-99 ₪ עוברת ירוק,
הדף ממשיך להבטיח 89, והסוכן/ת מגלה את ההפרש בארנק. זו בדיוק משפחת
הכשלים של `check_tier_gates.py` - שני צדדים בקבצים שונים - רק על מספרים.

**איך:**

1. ‏`PRICES` למטה הוא ההצהרה: המפתח ב-`pricing_config` והערך שלו. חלק
   מהמפתחות נקבעו לפני שתיקיית המיגרציות הייתה (‏`ppl_price_*`,
   ‏`free_lead_quota_monthly`), ולכן הערך כתוב כאן ולא נגזר רק מהקבצים.
2. כל מיגרציה שכותבת מפתח מהרשימה (‏insert ... values או update ... set
   value) נקראת לפי הסדר, והערך האחרון חייב להיות שווה ל-`PRICES`. מיגרציה
   שמשנה מחיר בלי לעדכן כאן - נכשלת.
3. כל מקום תצוגה ב-`DISPLAY` נבדק: כל התאמה של התבנית חייבת לשאת את הערך,
   ולפחות התאמה אחת חייבת להימצא. תבנית שלא מוצאת כלום היא כשל, לא הצלחה -
   אחרת ניסוח מחדש של שורה היה מנתק את הבדיקה בשקט.

**מה שאינו נבדק:** שהמסד בפרודקשן מחזיק את מה שבמיגרציות (זה הצינור,
‏`docs/supabase-migrations.md`), ושאלת המע״מ על חיובים מהארנק
(‏`docs/wallet-payments.md`, הסקיל `wallet-charges`).

הרצה:
    python scripts/check_pricing.py
"""
import glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------------------------------------------------------------- ההצהרה
# המפתח ב-pricing_config -> הערך. שינוי מחיר מתחיל במיגרציה, וממשיך כאן.
PRICES = {
    'tier_mid_monthly_price':            199,
    'tier_premium_monthly_price':        399,
    'phone_line_monthly_price':          89,
    'phone_line_included_minutes':       150,
    'phone_line_overage_per_min':        0.5,
    # שיחה יוצאת נספרת דקה וחצי (20270311090000). עוד אין שיחות יוצאות, ולכן
    # אין מקום תצוגה ב-DISPLAY - מי שבונה אותן מוסיף אחד.
    'phone_line_outbound_minute_weight': 1.5,
    'promote_price':                     20,
    'bump_daily_cap':                    5,
    'promote_duration_hours':            72,
    'property_video_price_mid':          25,
    'property_video_premium_monthly_cap': 8,
    'ppl_price_buyer_renter':            25,
    'ppl_price_owner_mid':               50,
    # ליד בעלים של הפלטפורמה לסוכן/ת Pay&GO (20271109142000, ₪50 מ-20280121110000).
    # הנוסח בדף "ליד ב-₪N", להבדיל מ-"₪N לליד" של המסלולים בתשלום.
    'ppl_price_owner_free':              50,
    'free_lead_quota_monthly':           10,
    # יזמים, קבלנים ומשווקי פרויקטים (20271122090000): 6 חודשי פרסום חינם לכל חשבון, ואחריהם מסלול
    # ברמת החשבון לפי מספר הפרויקטים. לפני מע"מ. **החיוב בפועל של המסלולים עוד לא נבנה**
    # (project_activate_page מחזירה plan_required); הדף מציג אותם, ולכן הם כאן. docs/new-projects.md
    'project_free_months':               6,
    'project_plan_tier1_max':            10,
    'project_plan_tier1_price':          199,
    'project_plan_tier2_max':            20,
    'project_plan_tier2_price':          278,
    'project_plan_tier3_price':          397,
    # הארנק נטען לפני מע"מ (20270304090000): checkout.html מציג את הסכום לגבייה.
    'vat_rate':                          0.18,
    # קורס ההכנה למבחן המתווכים (20271116110000): מחיר לצרכן/ית, **כולל** מע"מ,
    # בניגוד לשאר המחירון. ₪450 לארבעה חודשים, עד 3 תשלומים שווים. docs/exam-course.md
    'course_price_gross':                450,
    'course_access_months':              4,
    # הארכה (20271115180000): ₪99 כולל מע"מ, 4 חודשים, פעם אחת למי שרכש/ה את הקורס המלא.
    'course_extension_price_gross':      99,
    'course_extension_months':           4,
    # מחיר משרד ב-Elite (20271112125000): מחיר לכל סוכן/ת לפי גודל המשרד, בדף ב-#office, ב-tiers.js,
    # בשאלות ובתקנון. המחיר ל-1 עד 2 סוכנים הוא מחיר המחירון, ונבדק ב-derived() למטה.
    'office_price_tier1_min_agents':     3,
    'office_price_tier1':                359,
    'office_price_tier2_min_agents':     6,
    'office_price_tier2':                339,
    'office_price_tier3_min_agents':     11,
    'office_price_tier3':                299,
    # סיור תלת-ממדי (20271129090000): ₪49 לדגם דירה לפני מע"מ, מהארנק, כולל סיור 360 אחד (20280530090000). הרכישה לסוכנים מושהית (20280606090000), ולכן אין לו תצוגה;
    # בפתיחה מחדש חוזרות השורות ב-COMPARE וב-CRM ושתי שורות ה-DISPLAY ("₪49 לדגם דירה").
    # plan_model_included_renders (20) נשאר במסד ובהצהרה, אבל **אינו מוצג באף דף**: ההדמיות (שלב ג') לא נבנו, והבטחה עליהן הוסרה
    # מהדף ב-26.11.2026. כשיבנו - שורת DISPLAY חוזרת עם הנוסח שיוצג.
    'plan_model_price':                  49,
    'plan_model_included_renders':       20,
    'plan_model_agents_open':            0,
    'plan_model_developers_open':        0,
}

# ------------------------------------------------------------- התצוגה
# (קובץ, תבנית עם קבוצת לכידה אחת למספר, המפתח). כל התאמה נבדקת.
N = r'(\d+(?:\.\d+)?)'
DISPLAY = [
    # תקרת ההקפצות היומית
    ('pricing.html', r'חינם · עד ' + N + r' ביום',                      'bump_daily_cap'),
    ('pricing.html', r'לראש התוצאות של עד ' + N + r' נכסים ביום',       'bump_daily_cap'),
    ('for-brokers.html', r'לראש התוצאות, עד ' + N + r' נכסים ביום',     'bump_daily_cap'),
    ('supabase/functions/_shared/coach/tools.ts', r'לכל נכס ועד ' + N + r' נכסים ביום', 'bump_daily_cap'),
    ('supabase/functions/_shared/coach/prompts.ts', r'לנכס, עד ' + N + r' נכסים ביום', 'bump_daily_cap'),
    ('supabase/functions/whatsapp-webhook/agent.ts', r'לכל נכס, ועד ' + N + r' ביום',  'bump_daily_cap'),
    ('assets/crm.js', r"priceOf\('bump_daily_cap', " + N,             'bump_daily_cap'),
    ('supabase/functions/whatsapp-webhook/agent.ts', r'ההקפצה חינם, עד ' + N + r' נכסים ביום', 'bump_daily_cap'),
    # המסלולים
    ('assets/tiers.js', r"id: 'mid',[\s\S]*?priceMonthly: " + N,      'tier_mid_monthly_price'),
    ('assets/tiers.js', r"id: 'premium',[\s\S]*?priceMonthly: " + N,  'tier_premium_monthly_price'),
    ('supabase/functions/_shared/launch-promo.ts', r'mid: ' + N,       'tier_mid_monthly_price'),
    ('supabase/functions/_shared/launch-promo.ts', r'premium: ' + N,   'tier_premium_monthly_price'),
    ('pricing.html', r'PROFESSIONAL ב-₪' + N,                          'tier_mid_monthly_price'),
    # "Elite ב-₪0" הוא נוסח ההטבה (כפתורים ותגית), לא מחיר המסלול
    ('pricing.html', r'Elite ב-₪(?!0(?!\d))' + N,                  'tier_premium_monthly_price'),
    # בוחר המסלול ושורת הערך של Elite (PICK_PRICES)
    ('pricing.html', r'PICK_PRICES = \{ video: ' + N,                 'property_video_price_mid'),
    ('pricing.html', r'PICK_PRICES = \{[^}]*ownerLead: ' + N,         'ppl_price_owner_mid'),
    ('pricing.html', r'PICK_PRICES = \{[^}]*ownerLeadFree: ' + N,     'ppl_price_owner_free'),
    ('pricing.html', r'PICK_PRICES = \{[^}]*videoCap: ' + N,          'property_video_premium_monthly_cap'),
    ('pricing.html', r'לפני מע״מ: ₪' + N + ' ו-₪',                     'tier_mid_monthly_price'),
    ('pricing.html', r'ו-₪' + N + ' לחודש, וכך',                       'tier_premium_monthly_price'),
    # עמוד התשלום של המנוי (20270307090000)
    ('checkout.html', r"mid: \{ name: 'PROFESSIONAL', price: " + N,  'tier_mid_monthly_price'),
    ('checkout.html', r"premium: \{ name: 'Elite', price: " + N,     'tier_premium_monthly_price'),
    # המע״מ בעמוד התשלום
    ('checkout.html', r'const VAT_RATE = ' + N,                        'vat_rate'),
    # המספר הווירטואלי
    ('pricing.html', r'₪' + N + r' לחודש \+ מע״מ',                     'phone_line_monthly_price'),
    # ‏WITH_LINE - התא של היכולות שמגיעות עם המספר (במקום "עם המספר")
    ('pricing.html', r'בתוספת מספר וירטואלי \(₪' + N + r'\)',          'phone_line_monthly_price'),
    ('assets/tiers.js', r'₪' + N + r' לחודש \+ מע״מ',                  'phone_line_monthly_price'),
    # call-tracking.html: דף היכולת (הקלטה, תמלול, סיכום), עם אותם מחירי מספר וירטואלי
    ('call-tracking.html', r'₪' + N + r' לחודש \+ מע״מ',                 'phone_line_monthly_price'),
    ('call-tracking.html', r'כולל ' + N + r' דקות שיחה',                  'phone_line_included_minutes'),
    ('call-tracking.html', r'ומעבר\s+לזה ₪' + N + r' לדקה',               'phone_line_overage_per_min'),
    ('pricing.html', r"'" + N + r' בחודש, ואז ₪[\d.]+ לדקה',          'phone_line_included_minutes'),
    ('pricing.html', r'כולל ' + N + r' דקות שיחה',                     'phone_line_included_minutes'),
    ('pricing.html', r'ואז ₪' + N + r' לדקה',                          'phone_line_overage_per_min'),
    ('pricing.html', r'ומעבר\s+לזה ₪' + N + r' לדקה',                  'phone_line_overage_per_min'),
    # שיווק
    ('pricing.html', r"'₪" + N + r' ל-\d+ שעות',                       'promote_price'),
    ('pricing.html', r"'₪\d+ ל-" + N + r' שעות',                       'promote_duration_hours'),
    ('pricing.html', r'₪' + N + r' להפקה',                             'property_video_price_mid'),
    ('assets/tiers.js', r'₪' + N + r' להפקה',                          'property_video_price_mid'),
    ('pricing.html', r"'" + N + r' בחודש · ללא חיוב',                  'property_video_premium_monthly_cap'),
    ('assets/tiers.js', r"'" + N + r' סרטונים שיווקיים בחודש',         'property_video_premium_monthly_cap'),
    # לידים
    ('pricing.html', r"'" + N + r" בחודש, ואז ₪\d+'",                 'free_lead_quota_monthly'),
    ('pricing.html', r"'\d+ בחודש, ואז ₪" + N + "'",                   'ppl_price_buyer_renter'),
    ('pricing.html', r"נכלל במכסה, ואז ₪" + N,                         'ppl_price_buyer_renter'),
    # השאלה הנפוצה "מה זה ליד" - הבטיחה ₪20 כשנגבו ₪25, כי לא הייתה כאן
    ('pricing.html', r'ומעבר\s+לזה ₪' + N + r' לפנייה',                'ppl_price_buyer_renter'),
    ('assets/tiers.js', r'₪' + N + r' לפנייה',                         'ppl_price_buyer_renter'),
    ('assets/tiers.js', r"'" + N + r' פניות בחינם בחודש',              'free_lead_quota_monthly'),
    # ‏quotaLine של Pay&GO - שורת המכסה בתחתית הכרטיס
    ('assets/tiers.js', r"'" + N + r' פניות בחודש כלולות',             'free_lead_quota_monthly'),
    ('pricing.html', r'₪' + N + r' לליד',                              'ppl_price_owner_mid'),
    ('assets/tiers.js', r'₪' + N + r' לליד',                           'ppl_price_owner_mid'),
    ('pricing.html', r'ליד ב-₪' + N,                                   'ppl_price_owner_free'),
    ('assets/tiers.js', r'ליד ב-₪' + N,                                'ppl_price_owner_free'),
    # קורס ההכנה למבחן המתווכים - דף המכירה ואזור הלמידה
    # מחיר Elite בתיבת המתנה (399 לחודש): הערך 1,197 הוא 3 כפול הערך הזה, ומקודד ביד.
    ('course.html', r'(?<![\d,])' + N + r' ₪ לחודש</span>, לפני מע״מ', 'tier_premium_monthly_price'),
    ('course.html', r'הסכום הכולל נשאר ' + N + r' ₪',                    'course_price_gross'),
    ('course.html', r'בעוד ארבעה חודשים ב-' + N + r' ₪ כולל מע״מ',        'course_extension_price_gross'),
    ('course.html', r'<b>' + N + r' ₪</b> כולל מע״מ',                   'course_price_gross'),
    ('course.html', r'<div class="amount">' + N + r' <small>',          'course_price_gross'),
    ('course.html', r'"price":"' + N + '"',                            'course_price_gross'),
    ('course.html', r'וסימולציות\. ' + N + r' ₪ כולל מע״מ לארבעה חודשים', 'course_price_gross'),
    ('course.html', r'' + N + r' ₪ כולל מע״מ, גישה לארבעה חודשים',       'course_price_gross'),
    ('course.html', r'font-size:34px">' + N + r' ₪</b> כולל מע״מ',       'course_price_gross'),
    ('course.html', r'<b>' + N + r' ₪</b><small>4 חודשים, כולל מע״מ',    'course_price_gross'),
    ('assets/learn.js', r'id="payAmount">' + N + '<',                  'course_price_gross'),
    ('assets/learn.js', r'id="payMonths">' + N + '<',                  'course_access_months'),
    ('assets/learn.js', r'ב-' + N + r' ₪ כולל מע״מ',                    'course_price_gross'),
    ('assets/learn.js', r'הסכום הכולל נשאר ' + N + r' ₪ כולל מע״מ',       'course_price_gross'),
    # מחיר משרד: הטבלה ב-#office, השאלה הנפוצה (HTML ו-JSON-LD), שורת ההשוואה, הכרטיס ב-tiers.js והתקנון
    ('pricing.html', r'data-office="min1">' + N,                        'office_price_tier1_min_agents'),
    ('pricing.html', r'data-office="min2">' + N,                        'office_price_tier2_min_agents'),
    ('pricing.html', r'data-office="min3">' + N,                        'office_price_tier3_min_agents'),
    ('pricing.html', r'data-office="price1">' + N,                      'office_price_tier1'),
    ('pricing.html', r'data-office="price2">' + N,                      'office_price_tier2'),
    ('pricing.html', r'data-office="price3">' + N,                      'office_price_tier3'),
    ('pricing.html', r'מחיר משרד לכל סוכן: ₪' + N + r' מ-\d+ סוכנים',       'office_price_tier1'),
    ('pricing.html', r'מחיר משרד לכל סוכן: ₪\d+ מ-' + N + r' סוכנים',       'office_price_tier1_min_agents'),
    ('pricing.html', r'סוכנים, ₪' + N + r' מ-\d+ סוכנים, ו-₪',             'office_price_tier2'),
    ('pricing.html', r'סוכנים, ₪\d+ מ-' + N + r' סוכנים, ו-₪',             'office_price_tier2_min_agents'),
    ('pricing.html', r'מ-\d+ סוכנים, ו-₪' + N + r' מ-\d+ סוכנים\.',        'office_price_tier3'),
    ('pricing.html', r'ו-₪\d+ מ-' + N + r' סוכנים\.',                      'office_price_tier3_min_agents'),
    ('pricing.html', r'מחיר משרד ב-Elite: ₪' + N + r' לכל סוכן',            'office_price_tier1'),
    ('pricing.html', r'₪\d+ לכל סוכן מ-' + N + r' סוכנים, ₪',               'office_price_tier1_min_agents'),
    ('pricing.html', r"סוכנים, ₪" + N + r" מ-\d+, ₪",                        'office_price_tier2'),
    ('pricing.html', r"סוכנים, ₪\d+ מ-" + N + r", ₪",                        'office_price_tier2_min_agents'),
    ('pricing.html', r"מ-\d+, ₪" + N + r" מ-\d+'",                          'office_price_tier3'),
    ('pricing.html', r"₪\d+ מ-" + N + r"'",                                 'office_price_tier3_min_agents'),
    ('assets/tiers.js', r'מחיר משרד: ₪' + N + r' לכל סוכן במשרד',          'office_price_tier1'),
    ('assets/tiers.js', r'לכל סוכן במשרד עם ' + N + r' עד 5',               'office_price_tier1_min_agents'),
    ('assets/tiers.js', r'ב-Elite, ₪' + N + r' מ-\d+ סוכנים, ו-₪',          'office_price_tier2'),
    ('assets/tiers.js', r'ב-Elite, ₪\d+ מ-' + N + r' סוכנים, ו-₪',          'office_price_tier2_min_agents'),
    ('assets/tiers.js', r'מ-\d+ סוכנים, ו-₪' + N + r' מ-\d+ סוכנים\'',      'office_price_tier3'),
    ('assets/tiers.js', r'ו-₪\d+ מ-' + N + r' סוכנים\'',                    'office_price_tier3_min_agents'),
    ('assets/tiers.js', r"text: ': ₪" + N + r" לכל סוכן מ-\d+ סוכנים ב-Elite", 'office_price_tier1'),
    ('assets/tiers.js', r"לכל סוכן מ-" + N + r" סוכנים ב-Elite, ₪",           'office_price_tier1_min_agents'),
    ('assets/tiers.js', r"ב-Elite, ₪" + N + r" מ-\d+, ₪",                    'office_price_tier2'),
    ('assets/tiers.js', r"ב-Elite, ₪\d+ מ-" + N + r", ₪",                    'office_price_tier2_min_agents'),
    ('assets/tiers.js', r"מ-\d+, ₪" + N + r" מ-\d+'",                       'office_price_tier3'),
    ('assets/tiers.js', r"₪\d+ מ-" + N + r"'",                              'office_price_tier3_min_agents'),
    ('for-brokers.html', r'מחיר משרד לכל סוכן: ₪' + N + r' מ-\d+ סוכנים',   'office_price_tier1'),
    ('for-brokers.html', r'מחיר משרד לכל סוכן: ₪\d+ מ-' + N + r' סוכנים',   'office_price_tier1_min_agents'),
    ('for-brokers.html', r'סוכנים, ₪' + N + r' מ-\d+ סוכנים, ו-₪',          'office_price_tier2'),
    ('for-brokers.html', r'סוכנים, ₪\d+ מ-' + N + r' סוכנים, ו-₪',          'office_price_tier2_min_agents'),
    ('for-brokers.html', r'מ-\d+ סוכנים, ו-₪' + N + r' מ-\d+ סוכנים\.',     'office_price_tier3'),
    ('for-brokers.html', r'ו-₪\d+ מ-' + N + r' סוכנים\.',                   'office_price_tier3_min_agents'),
    # יזמים, קבלנים ומשווקי פרויקטים: חלון החינם והמסלולים בדף ההרשמה, והחלון בדף הפרויקטים
    ('developer-signup.html', r'data-free-months>' + N + '<',               'project_free_months'),
    ('developer-signup.html', r'data-plan="tier1">₪' + N + '<',              'project_plan_tier1_price'),
    ('developer-signup.html', r'data-plan="tier2">₪' + N + '<',              'project_plan_tier2_price'),
    ('developer-signup.html', r'data-plan="tier3">₪' + N + '<',              'project_plan_tier3_price'),
    ('developer-signup.html', r'data-plan-max="tier1">' + N + '<',           'project_plan_tier1_max'),
    ('developer-signup.html', r'data-plan-max="tier2">' + N + '<',           'project_plan_tier2_max'),
    ('projects.html', r'data-free-months>' + N + '<',                        'project_free_months'),
    ('terms.html', r'<strong>₪' + N + r'</strong> כשיש במשרד שלושה',        'office_price_tier1'),
    ('terms.html', r'<strong>₪' + N + r'</strong> כשיש שישה',               'office_price_tier2'),
    ('terms.html', r'<strong>₪' + N + r'</strong> כשיש אחד עשר',            'office_price_tier3'),
]


def course_installments(problems):
    """תשלום שווה בקורס הוא course_price_gross / 3, וכתוב בדף (לא רק מחושב במסך התשלום)."""
    gross = PRICES['course_price_gross']
    each = gross / 3
    if each != int(each):
        problems.append(f'course_price_gross {gross} אינו מתחלק ל-3 תשלומים שלמים.')
        return
    each = int(each)
    pat = re.compile(r'3 תשלומים שווים של (\d+) ₪')
    for path in ('course.html', 'assets/learn.js'):
        text = open(os.path.join(ROOT, path), encoding='utf-8').read()
        found = [int(v) for v in pat.findall(text)]
        if not found:
            problems.append(f'{path}: לא נמצא "3 תשלומים שווים של {each} ₪" (course_price_gross / 3).')
        for v in found:
            if v != each:
                problems.append(f'{path}: תשלום שווה מוצג {v} ₪, ו-course_price_gross / 3 הוא {each}.')


def derived_projects(problems):
    """מסלול 3 הוא "מעל תקרת מסלול 2": ‏21 כתוב בדף כמספר, והוא תקרת מסלול 2 ועוד אחד."""
    text = open(os.path.join(ROOT, 'developer-signup.html'), encoding='utf-8').read()
    m = re.search(r'data-plan-min="tier3">' + N + '<', text)
    want = PRICES['project_plan_tier2_max'] + 1
    if not m:
        problems.append('developer-signup.html: data-plan-min="tier3" לא נמצא.')
    elif num(m.group(1)) != want:
        problems.append(f'developer-signup.html: מסלול 3 מתחיל ב-{num(m.group(1))}, ותקרת מסלול 2 היא {PRICES["project_plan_tier2_max"]} (צריך {want}).')


def derived(problems):
    """שורת "1 עד 2" בטבלת המשרד היא מחיר המחירון של Elite (אין מחיר משרד מתחת לשלושה סוכנים).
    היא כתובה בדף כמספר, ולכן נבדקת כאן: מי שמשנה את מחיר Elite חייב לעדכן אותה."""
    elite = PRICES['tier_premium_monthly_price']
    text = open(os.path.join(ROOT, 'pricing.html'), encoding='utf-8').read()
    m = re.search(r'<th scope="row">1 עד 2</th><td>₪' + N + r'</td>', text)
    if not m:
        problems.append('pricing.html: שורת "1 עד 2" בטבלת המשרד לא נמצאה.')
    elif num(m.group(1)) != elite:
        problems.append(f'pricing.html: מחיר "1 עד 2" בטבלת המשרד הוא {num(m.group(1))}, ומחיר Elite הוא {elite}.')


def num(s):
    v = float(s)
    return int(v) if v.is_integer() else v


def migration_values():
    """{key: (value, file)} - הערך האחרון שמיגרציה כותבת לכל מפתח.
       ‏insert ... on conflict do nothing אינו דורס ערך שכבר נקבע."""
    out = {}
    keys = '|'.join(map(re.escape, PRICES))
    for f in sorted(glob.glob(os.path.join(ROOT, 'supabase', 'migrations', '*.sql'))):
        sql = re.sub(r'--[^\n]*', '', open(f, encoding='utf-8').read())
        for stmt in sql.split(';'):
            if 'pricing_config' not in stmt:
                continue
            name = os.path.basename(f)
            low = stmt.lower()
            m = re.search(r'update\s+public\.pricing_config\s+set\s+value\s*=\s*' + N +
                          r"[\s\S]*?where\s+key\s*=\s*'(" + keys + ")'", stmt, re.I)
            if m:
                out[m.group(2)] = (num(m.group(1)), name)
                continue
            if not re.search(r'insert\s+into\s+public\.pricing_config', stmt, re.I):
                continue
            keep = 'do nothing' in low
            for k, v in re.findall(r"\(\s*'(" + keys + r")'\s*,\s*" + N, stmt):
                if keep and k in out:
                    continue
                out[k] = (num(v), name)
    return out


def main():
    problems = []

    for k, (v, name) in migration_values().items():
        if v != PRICES[k]:
            problems.append(f'{k}: המיגרציה {name} קובעת {v}, ו-PRICES אומר {PRICES[k]}.\n'
                            f'        מחיר שהשתנה במסד משנה גם את PRICES ואת כל מקומות התצוגה.')

    for path, pat, key in DISPLAY:
        full = os.path.join(ROOT, path)
        if not os.path.exists(full):
            problems.append(f'{path} אינו קיים (התבנית של {key}).')
            continue
        text = open(full, encoding='utf-8').read()
        found = re.findall(pat, text)
        if not found:
            problems.append(f'{path}: התבנית של {key} לא מצאה דבר ({pat!r}).\n'
                            f'        אם הנוסח השתנה - עדכנו את התבנית ב-DISPLAY. בדיקה שלא\n'
                            f'        רואה את המחיר אינה בודקת אותו.')
            continue
        for v in found:
            if num(v) != PRICES[key]:
                problems.append(f'{path}: {key} מוצג {num(v)}, והמסד גובה {PRICES[key]}.')

    derived(problems)
    derived_projects(problems)
    course_installments(problems)

    if problems:
        print(f'✗ {len(problems)} פערים בין המחירים שמוצגים למחירים שנגבים:\n')
        for p in problems:
            print('  · ' + p + '\n')
        print('הרקע: .claude/skills/pricing-change/SKILL.md')
        return 1

    print(f'✓ {len(PRICES)} מחירים, {len(DISPLAY)} מקומות תצוגה - כולם תואמים את pricing_config.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
