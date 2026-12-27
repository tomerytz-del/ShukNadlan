#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""שורה מובחנת בטבלת המחירים חייבת גייט במסד.

**הכשל שהבדיקה הזו חוסמת, והוא כבר קרה:** ‏`pricing.html` הבטיח ב-✓ לשלושת
המסלולים "שיתוף נכסים עם כל המתווכים (Co-Broke)", בזמן שהמנוע לא הבחין בין
מסלולים כלל. טבלה בדף מכירה **אינה גייטינג** — היא טקסט — ושתי הטעויות
ההפוכות שקטות שתיהן:

* שורה מובחנת בלי גייט במסד = האתר **מבטיח מה שאינו אוכף**. מי שמשלם על
  המסלול הגבוה מקבל בדיוק את מה שמקבל מי שאינו משלם, ואיש לא יתלונן.
* גייט במסד בלי שורה בטבלה = יכולת שנמכרת ואיש אינו יודע עליה.

אין דרך לראות את שתיהן בקריאת קוד, כי שני הצדדים חיים בקבצים שונים ואף
אחד מהם אינו שובר כשהשני משתנה.

**מה שנבדק:**

1. כל שורה ב-`COMPARE` שערכיה אינם זהים בשלושת המסלולים חייבת להופיע
   ב-`GATES` למטה, עם שם פונקציית הגייט — או עם `None` ונימוק מפורש.
2. שם גייט שנרשם חייב להיות מוגדר באמת תחת `supabase/migrations/`.
3. כל גייט ב-`GATES` חייב להופיע בטבלת "איפה כל יכולת נאכפת" ב-
   `docs/pricing-and-tiers.md`.

**מה שאינו נבדק, ובמפורש:** שהגייט באמת בודק את המסלול הנכון. זו קריאת
קוד, ולא משהו שסקריפט יכול לקבוע. הבדיקה מוודאת שהשלישייה קיימת ומחוברת,
ולא שהיא נכונה.

הרצה:
    python scripts/check_tier_gates.py
"""
import os, re, sys, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------------------------------------------------------------- המיפוי
# שורה ב-COMPARE -> הפונקציה במסד שאוכפת אותה.
#
# ‏`None` הוא הצהרה מודעת ש"אין גייט ואין צורך בו", עם נימוק. הוא **לא**
# דרך לשתק את הבדיקה: מי שכותב None מצהיר בכתב, וזה נקרא ב-PR.
GATES = {
    'גבריאלה, עוזרת אישית בוואטסאפ - נכסים, לקוחות והתאמות בהודעה, תמונה או הקלטה':
        'TIER_ALLOWED',
    'תיאור שיווקי אוטומטי ב-AI':                  'property_description_tier_ok',
    # מחיר משרד (20271112125000): המחיר נגזר במסד ב-subscription_price (שמחילה אותה על premium בלבד),
    # לא בגייט של יכולת. מה שנגבה נקבע שם, והדף רק מציג.
    'מחיר משרד ב-Elite: ₪359 לכל סוכן מ-3 סוכנים, ₪339 מ-6, ₪299 מ-11': 'subscription_price',
    'סרטון שיווקי אוטומטי מהתמונות':               'property_video_tier',
    'הפקת סיור וירטואלי 360° בתוך דף הנכס':        'property_virtual_tour_eligible',
    'הדמיות AI לנכס פרטי - 4 סגנונות עיצוב':       'property_visualizations_enabled',
    'הדמיות AI לנכסים מסחריים':                    'property_visualizations_enabled',
    # ניקוי ריהוט (20280113090000): Elite פעיל ותקרה יומית, נבדקים ב-photo_ai_begin שנקראת מ-property-photo-ai.
    'ניקוי ריהוט מתמונת נכס ב-AI - חדר ריק בלחיצה': 'photo_ai_begin',
    # סידור הבית (20280114090000): אותו גייט, ותקרה יומית משותפת לשתי הפעולות.
    'סידור הבית בתמונת נכס ב-AI - בלי כביסה, כלים וחפצים': 'photo_ai_begin',
    'מפת מיקום מדויקת בדף הנכס':                   'property_map_enabled',
    'הסביבה בתלת-ממד בדף הנכס':                    'property_area_eligible',  # דרך property_map_enabled, docs/area-3d.md
    # ‏`claim_lead` חיה בפרודקשן ואין לה קובץ מיגרציה בריפו: היא נוצרה
    # ב"מיגרציה 013", מסדרת מספור שקדמה לתיקייה הזו. זה ממצא בפני עצמו
    # ונרשם כאן ולא מוסתר — ראו LEGACY_GATES.
    'דוח CMA למכירה ולהשכרה - ניתוח שוק והשוואת מחירים לנכס שלך':          'agent_cma_report',
    'מידע תכנוני - גוש, חלקה וייעוד קרקע':         'agent_property_planning',
    'חיפוש עסקאות שנסגרו לפי כתובת':               'agent_market_deals_lookup',
    # הדוח לכתובת (20270819090000), למכירה ולהשכרה. מ-20280327120000 PROFESSIONAL
    # ו-Elite, כמו הדוח על נכס במערכת; שורה נפרדת כי הגייט אחר (ולשכירות -
    # agent_rent_cma_address, אותו תנאי).
    'דוח CMA לכל כתובת או שכונה, למכירה ולהשכרה, גם לנכס שאינו במערכת - באתר ובגבריאלה':
        'agent_cma_report_address',
    'לידי קונה/שוכר, פניות מהבאנרים ומהמחשבונים - מכסה אחת משותפת':
        'claim_lead',
    'לידי בעל-נכס מהפלטפורמה (מוכר/משכיר)':        'claim_lead',
    # שני הכלים שבדף המשרד ובדף הסוכן/ת. עד מיגרציה 20261230 הליד שלהם נכנס
    # ‏`unlocked` לכל המסלולים, כלומר השורה בטבלה הייתה ✓ בלי גייט — ובדיוק
    # לכיוון המסוכן יותר: Pay&GO קיבל/ה משם פניות ללא הגבלה וללא עלות.
    'פניות ממחשבון התשואה בדף הסוכן/ת ובדף המשרד': 'claim_lead',
    'פניות מהערכת השווי בדף הסוכן/ת ובדף המשרד':   'claim_lead',
    # הניתוב עצמו ב-Edge: קודם mid/premium, ו-free רק כשאין מנוי/ה מתאים/ה
    # (9.11.2026). lead_audience_size רק סופרת את קהל המנויים לדוח הניתוב.
    'הפניה אוטומטית של לידי בעל-נכס אליך':         'findCandidateAgentIds',
    # אותו שם גייט של העוזר: קבוע נפרד בשם זהה ב-whatsapp-webhook/email-intake.ts,
    # עם בדיקת billing_status לפני הקריאה למודל (docs/email-intake.md).
    'העברת מייל לגבריאלה - היא מטפלת בו ועונה לך בוואטסאפ': 'TIER_ALLOWED',
    # המנטור בקול: הגייט ב-coach-voice לפני התמלול, המודל וההקראה. גבריאלה בקול
    # בוואטסאפ עוברת ממילא את TIER_ALLOWED של העוזרת (docs/voice-reply-spec.md).
    'המנטור וגבריאלה בקול - שואלים את המנטור בקול ב-CRM, וגבריאלה עונה בהודעה קולית להודעה קולית':
        'paidSubscriptionOk',
    # אפס דקות למי שאינו במנוי בתשלום. לפניה גם paidSubscriptionOk ב-gabriela-live-session.
    'שיחה קולית חיה עם גבריאלה ב-CRM - מדברים איתה, והיא עונה, מחפשת ושומרת (לפי זמינות)': 'gabriela_live_quota',
    'התראות הפעמון גם בוואטסאפ':                   'notification_push_due_agents',
    # הגייט נאכף בטריגר ‏agent_agenda_items_before על כל הוספה (גם מהבוט,
    # שעוקף RLS), ושוב ב-agent_agenda_dispatch לפני כל התראה.
    # החיבור ל-Google נבדק באותו גייט ב-google-calendar-connect וב-callback,
    # ושוב בכל סבב של google_calendar_sync_claim.
    'יומן פגישות ומשימות עם תזכורות בוואטסאפ ובפעמון, וחיבור ליומן Google': 'agent_agenda_enabled',
    # הפולואפ ללקוח/ה נשלח רק על פריט ביומן, וכל פריט עובר את
    # ‏agent_agenda_items_before - כלומר אותו גייט של היומן.
    'אישור פגישה ללקוח/ה בוואטסאפ עם הוספה ליומן, תזכורות ומשוב אחרי סיור':
        'agent_agenda_enabled',
    # ‏agent_showing_coord_start מסרבת (tier_required) מחוץ למסלול, וגם
    # ההצעה של גבריאלה (showing_coord_offer_claim) בודקת את אותו גייט.
    'תיאום ביקור עם בעלי הנכסים ויועצי הנדל״ן בוואטסאפ, בלחיצה אחת':
        'agent_agenda_enabled',
    # ההגבלה ההפוכה מכל השאר: מה ש-Pay&GO **אינו** רשאי לכתוב. הכלל חי
    # בטריגר על properties ועל agency_members, ולא בבדיקה בדפדפן.
    'מספר טלפון בתיאור המודעה ובביו האישי':        'paygo_text_rules_apply',
    # הכפתורים שאחרי סיכום השיחה נוחתים אצל גבריאלה כהודעה, ולכן הם עוברים
    # את אותו גייט של העוזר. הסיכום עצמו יוצא מ-twilio-voice לכל מסלול.
    'פעולה מהסיכום בוואטסאפ בלחיצה - עדכון הכרטיס, קביעת פגישה, שליחת חומר ותזכורת לחזור':
        'TIER_ALLOWED',
}

# המספר הווירטואלי: בין 19.10.2026 ל-9.11.2026 Elite הציג ✓ (המספר הראשון כלול)
# ושני האחרים WITH_LINE, והשורות היו רשומות כאן תחת phone_line_included_eligible.
# מ-9.11.2026 המספר עולה אותו דבר בכל מסלול ואינו כלול באף אחד, ולכן כל שורות
# המספר זהות בשלוש העמודות - שורות לא מובחנות, בלי גייט (docs/call-tracking.md).
# מי שמחזיר/ה הבדל בין מסלולים במספר מחזיר/ה גם את הרשומות כאן.

# גייטים שאינם פונקציה במסד אלא בדיקה ב-Edge Function. הם עדיין חייבים
# להופיע בטבלת התיעוד, ולכן הם כאן ולא מחוץ לבדיקה.
EDGE_GATES = {
    'TIER_ALLOWED': 'supabase/functions/whatsapp-webhook/index.ts',
    'findCandidateAgentIds': 'supabase/functions/owner-lead-intake/index.ts',
    'paidSubscriptionOk': 'supabase/functions/coach-voice/index.ts',
}

# פונקציות שקיימות בפרודקשן ואין להן קובץ תחת supabase/migrations/, מפני
# שהן נוצרו לפני שהתיקייה הזו הייתה. הבדיקה מקבלת אותן ולא מחפשת קובץ.
#
# **זו רשימה שאמורה להתכווץ ולא לגדול.** שם חדש כאן פירושו DDL שהוחל מחוץ
# לצינור, וזה הכלל שאסור להפר (CLAUDE.md).
# ‏`claim_lead` יצאה מכאן: מיגרציה `20261230090000_lead_quota_pool_own_channel_25.sql`
# כותבת אותה במלואה, ולכן יש לה סוף-סוף קובץ מקומי. הרשימה התכווצה לריקה,
# וזה הכיוון היחיד שמותר לה.
LEGACY_GATES: set[str] = set()


# ------------------------------------------------------------- COMPARE
def _scan(text, on_open, on_close):
    """סורק תו-תו ומכבד מחרוזות JS. ‏regex על מערך עם גרשים בעברית
       (`סוכן/ת`, `ז'בוטינסקי`) מסווג הפוך, וזה בדיוק סוג הכשל שהריפו
       כבר שילם עליו ב-check_long_dash."""
    depth, q, esc = 0, None, False
    for i, c in enumerate(text):
        if q:
            if esc: esc = False
            elif c == '\\': esc = True
            elif c == q: q = None
            continue
        if c in '"\'`': q = c; continue
        if c == '[':
            depth += 1; on_open(depth, i)
        elif c == ']':
            on_close(depth, i); depth -= 1
            if depth == 0: return i
    return -1


def compare_block(src):
    i = src.index('const COMPARE = [')
    i = src.index('[', i)
    end = _scan(src[i:], lambda d, j: None, lambda d, j: None)
    if end < 0: sys.exit('✗ מערך COMPARE אינו נסגר ב-pricing.html')
    return src[i:i + end + 1]


def compare_rows(block):
    """[(label, [free, mid, premium])] — שורה היא מערך שנפתח בעומק 4."""
    spans, start = [], {}
    def op(d, i):
        if d == 4: start['i'] = i
    def cl(d, i):
        if d == 4 and 'i' in start: spans.append(block[start.pop('i'):i + 1])
    _scan(block, op, cl)

    rows = []
    for raw in spans:
        parts, d, q, esc, buf = [], 0, None, False, ''
        for c in raw[1:-1]:
            if q:
                buf += c
                if esc: esc = False
                elif c == '\\': esc = True
                elif c == q: q = None
                continue
            if c in '"\'`': q = c; buf += c; continue
            if c in '[{(': d += 1
            if c in ']})': d -= 1
            if c == ',' and d == 0: parts.append(buf.strip()); buf = ''
            else: buf += c
        if buf.strip(): parts.append(buf.strip())
        if len(parts) < 4: continue
        unq = lambda p: p[1:-1] if p[:1] in '"\'' else p
        rows.append((unq(parts[0]), [unq(p) for p in parts[1:4]]))
    return rows


# --------------------------------------------------------------- driver
def main():
    src = open(os.path.join(ROOT, 'pricing.html'), encoding='utf-8').read()
    rows = compare_rows(compare_block(src))
    if not rows:
        print('✗ לא זוהתה אף שורה ב-COMPARE. בדיקה שאינה רואה כלום אינה בדיקה.')
        return 1

    sql = ''
    for f in sorted(glob.glob(os.path.join(ROOT, 'supabase', 'migrations', '*.sql'))):
        sql += open(f, encoding='utf-8').read()
    docs = open(os.path.join(ROOT, 'docs', 'pricing-and-tiers.md'), encoding='utf-8').read()

    problems = []

    # 1. שורה מובחנת בלי רישום
    for label, vals in rows:
        if len(set(vals)) == 1: continue
        if label not in GATES:
            problems.append(
                f'שורה מובחנת ב-COMPARE בלי גייט רשום: {label!r}\n'
                f'        ערכים: {vals}\n'
                f'        הוסיפו אותה ל-GATES ב-scripts/check_tier_gates.py, עם שם\n'
                f'        פונקציית הגייט או None ונימוק.')

    # 2. גייט שנרשם וקיים באמת
    for label, gate in GATES.items():
        if gate is None: continue
        if gate in LEGACY_GATES: continue
        if gate in EDGE_GATES:
            path = os.path.join(ROOT, EDGE_GATES[gate])
            if not os.path.exists(path):
                problems.append(f'הגייט {gate!r} ({label!r}) מצביע על קובץ שאינו קיים: {EDGE_GATES[gate]}')
            elif gate not in open(path, encoding='utf-8').read():
                problems.append(f'הגייט {gate!r} ({label!r}) אינו מופיע ב-{EDGE_GATES[gate]}')
            continue
        if not re.search(r'function\s+public\.' + re.escape(gate) + r'\s*\(', sql):
            problems.append(
                f'הגייט {gate!r} ({label!r}) אינו מוגדר תחת supabase/migrations/.')

    # 3. הגייט מתועד
    for label, gate in GATES.items():
        if gate is None: continue
        if gate not in docs:
            problems.append(
                f'הגייט {gate!r} ({label!r}) אינו מופיע בטבלת האכיפה ב-\n'
                f'        docs/pricing-and-tiers.md.')

    if problems:
        print(f'✗ {len(problems)} בעיות בגייטינג של המסלולים:\n')
        for p in problems: print('  · ' + p + '\n')
        print('הרקע המלא: .claude/skills/new-tier-capability/SKILL.md')
        return 1

    diff = sum(1 for _, v in rows if len(set(v)) > 1)
    print(f'✓ {diff} שורות מובחנות ב-COMPARE, לכולן גייט רשום, קיים ומתועד '
          f'(מתוך {len(rows)} שורות).')
    return 0


if __name__ == '__main__':
    sys.exit(main())
