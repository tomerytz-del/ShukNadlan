"""מה שהמשתמשים עושים — ואיפה הם נושרים.

## למה אין כאן "שיעור יציאה מדף"

שיעור היציאה, זמן השהייה ומסלול הגלישה יושבים ב-GA4, ואין לנו גישת API
אליו. מה שכן יש הוא **המשפכים שנגמרים במסד**, והם עונים על אותה שאלה
בצורה ישירה יותר: לא "כמה אחוז יצאו מדף הנכס" אלא "כמה נכסים נצפו
עשרות פעמים ואיש לא פנה לגביהם". השני הוא מספר שאפשר לפעול לפיו.

הפער המדויק, ומה כן כדאי לפתוח ב-GA4: `docs/ops-agent.md`.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import re

from typing import Iterator

from ..config import STAND_IN_PINS
from ..models import Finding


def run(ctx) -> Iterator[Finding]:
    yield from _views_without_leads(ctx)
    yield from _pwa_funnel(ctx)
    yield from _alert_failures(ctx)
    yield from _wa_template_delivery(ctx)
    yield from _wa_template_status(ctx)
    yield from _untouched_leads(ctx)
    yield from _listings_without_images(ctx)
    yield from _saved_search_silence(ctx)
    yield from _search_rules_drift(ctx)
    yield from _area_names_unrecognized(ctx)
    yield from _search_words_unrecognized(ctx)
    yield from _stand_in_pins(ctx)
    yield from _market_gate(ctx)
    yield from _market_data(ctx)
    yield from _deal_sync_cycle(ctx)
    yield from _agencies_no_city(ctx)
    yield from _neighborhood_pins(ctx)
    yield from _market_snapshots(ctx)


def _views_without_leads(ctx) -> Iterator[Finding]:
    """נכסים שנצפו הרבה ואיש לא פנה לגביהם.

    זו הצורה שבה "נשירה מדף" נראית במסד שלנו. הסיבה כמעט תמיד אחת
    משלוש: מחיר שלא מתאים לשוק, תמונות חלשות, או שהמודעה עלתה בלי
    תיאור. שלושתן ניתנות לתיקון בדקה, אם יודעים על מי.
    """
    t = ctx.settings.thresholds
    if not (ctx.db.has_table("property_views") and ctx.db.has_table("leads")):
        return
    ctx.count()
    rows = ctx.db.rows(
        """
        with v as (
          select property_id, count(*) as views,
                 count(distinct visitor_session_id) as visitors
            from public.property_views
           where viewed_at > now() - interval '30 days'
           group by property_id
        )
        select v.property_id, v.views, v.visitors,
               p.title, p.city, p.price, p.status,
               coalesce(array_length(p.images, 1), 0) as image_count,
               (p.marketing_description is null
                and p.description is null)           as no_text,
               (select count(*) from public.leads l
                 where l.property_id = v.property_id
                   and l.created_at > now() - interval '30 days') as leads
          from v
          join public.properties p on p.id = v.property_id
         where v.views >= %s
         order by v.views desc
         limit 40
        """,
        (t.zero_lead_min_views,),
    )
    dead = [r for r in rows if not int(r["leads"] or 0)]
    if not dead:
        return

    worst = dead[:8]
    total_views = sum(int(r["views"]) for r in dead)
    yield Finding(
        area="behavior", code="views_without_leads", severity="medium",
        subject="properties",
        title="%d נכסים נצפו ולא הניבו אף פנייה" % len(dead),
        detail="סך %d צפיות ב-30 הימים האחרונים, אפס לידים. המוביל: %s (%d צפיות)."
               % (total_views, (worst[0]["title"] or worst[0]["property_id"]),
                  int(worst[0]["views"])),
        suggestion="שלוש סיבות נפוצות, וכולן ניתנות לתיקון בדקה: מחיר שלא תואם "
                   "לשוק, פחות מ-5 תמונות, או מודעה בלי תיאור. הרשימה כוללת את "
                   "שתי האחרונות לכל נכס.",
        metric=float(len(dead)), metric_unit="נכסים",
        evidence={"properties": [
            {"id": str(r["property_id"]), "title": r["title"], "city": r["city"],
             "views": int(r["views"]), "visitors": int(r["visitors"] or 0),
             "images": int(r["image_count"] or 0), "no_text": bool(r["no_text"])}
            for r in worst]},
    )


def _pwa_funnel(ctx) -> Iterator[Finding]:
    """משפך ההתקנה. ‏banner שעולה ואיש לא לוחץ = רצועה שמפריעה בלי תמורה."""
    t = ctx.settings.thresholds
    if not ctx.db.has_table("pwa_install_events"):
        return
    ctx.count()
    row = ctx.db.one(
        """
        select count(*) filter (where event = 'banner_shown')  as shown,
               count(*) filter (where event = 'install_click') as clicked,
               count(*) filter (where event = 'banner_close')  as closed
          from public.pwa_install_events
         where occurred_at > now() - interval '30 days'
        """
    )
    shown = int((row or {}).get("shown") or 0)
    if shown < t.pwa_min_impressions:
        return
    clicked = int(row["clicked"] or 0)
    rate = clicked / shown
    if rate >= t.pwa_click_rate_floor:
        return
    yield Finding(
        area="behavior", code="pwa_banner_ignored", severity="low",
        subject="pwa_banner",
        title="רצועת ההתקנה כמעט ולא נלחצת — %.1f%%" % (rate * 100),
        detail="עלתה %d פעמים ב-30 ימים, %d לחיצות, %d סגירות."
               % (shown, clicked, int(row["closed"] or 0)),
        suggestion="רצועה שמוצגת ולא נלחצת היא הפרעה בלי תמורה. שתי אפשרויות: "
                   "להציג אותה מאוחר יותר במסע (אחרי צפייה שנייה בנכס), או לנסח "
                   "מחדש את ההבטחה שבה.",
        metric=round(rate * 100, 2), metric_unit="%",
        evidence={"shown": shown, "clicked": clicked},
    )


def _alert_failures(ctx) -> Iterator[Finding]:
    """התראות שנשלחו ונכשלו. ערוץ שבור שותק בדיוק כמו ערוץ ריק."""
    t = ctx.settings.thresholds
    if not ctx.db.has_table("saved_search_alerts"):
        return
    ctx.count()
    row = ctx.db.one(
        """
        select count(*)                                            as attempts,
               count(*) filter (where status = 'failed')           as failed,
               count(*) filter (where whatsapp_status = 'failed')  as wa_failed,
               count(*) filter (where email_status = 'failed')     as mail_failed,
               (array_agg(last_error order by created_at desc)
                 filter (where last_error is not null))[1]         as sample
          from public.saved_search_alerts
         where created_at > now() - interval '7 days'
        """
    )
    attempts = int((row or {}).get("attempts") or 0)
    if attempts < t.alert_min_attempts:
        return
    failed = int(row["failed"] or 0)
    rate = failed / attempts
    if rate < t.alert_fail_rate:
        return
    yield Finding(
        area="health", code="alerts_failing", severity="high",
        subject="saved_search_alerts",
        title="התראות הסוכן החכם נכשלות — %.0f%%" % (rate * 100),
        detail="%d מתוך %d ניסיונות בשבוע האחרון נכשלו (וואטסאפ %d, מייל %d)."
               % (failed, attempts, int(row["wa_failed"] or 0),
                  int(row["mail_failed"] or 0)),
        suggestion="השגיאה האחרונה: %s. הסיבה השכיחה היא תבנית וואטסאפ לא מאושרת "
                   "— טקסט חופשי נדחה על ידי מטא למי שלא כתב/ה לנו ב-24 השעות "
                   "האחרונות." % ((row["sample"] or "—")[:200]),
        metric=round(rate * 100, 1), metric_unit="%",
        evidence={"attempts": attempts, "failed": failed},
    )


def _wa_template_delivery(ctx) -> Iterator[Finding]:
    """הודעות התבנית לסוכנים בוואטסאפ: מי חסם/ה אותן, וכמה לא הגיעו.

    ‏**למה זה צריך בדיקה:** התבנית היא Marketing (‏Meta סירבה ל-Utility
    שלוש פעמים, ‏docs/whatsapp-setup.md). סוכן/ת שבחר/ה בוואטסאפ "הפסק
    לקבל הודעות קידום מכירות" לא מקבל/ת יותר אף התראה מחוץ לחלון 24
    השעות - ו-Meta מודיעה על כך (‏131050) רק בעדכון סטטוס, אחרי ש-"sent"
    כבר נרשם. עד 20270720090000 לא נשמר מזהה ההודעה, ולכן זה לא נראה.

    ‏**מה נספר:** לכל סוכן/ת - הדיווח האחרון של Meta על הודעת תבנית ב-30
    ימים. ‏failed עם 131050 = חסום/ה עכשיו. מסירה מאוחרת יותר (ביטל/ה את
    החסימה) מוציאה אותו/ה מהרשימה, ולכן הממצא נסגר מעצמו.
    """
    t = ctx.settings.thresholds
    if not ctx.db.has_column("notification_push_log", "delivery_status"):
        return
    ctx.count()
    blocked = ctx.db.rows(
        """
        select m.display_name as name, x.delivery_at as since
          from (select distinct on (l.agent_id) l.agent_id, l.delivery_status,
                       l.delivery_detail, l.delivery_at
                  from public.notification_push_log l
                 where l.channel_mode = 'template'
                   and l.delivery_status in ('delivered', 'read', 'failed')
                   and l.created_at > now() - interval '30 days'
                 order by l.agent_id, l.created_at desc, l.delivery_at desc nulls last) x
          join public.agency_members m on m.id = x.agent_id
         where x.delivery_status = 'failed'
           and split_part(coalesce(x.delivery_detail, ''), ' · ', 1) = '131050'
         order by x.delivery_at desc
        """
    )
    if blocked:
        names = ", ".join((r["name"] or "ללא שם") for r in blocked[:15])
        yield Finding(
            area="health", code="wa_marketing_blocked", severity="medium",
            subject="whatsapp_template",
            title=("סוכן/ת אחד/ת חסם/ה את ההתראות בוואטסאפ" if len(blocked) == 1
                   else "%d סוכנים חסמו את ההתראות בוואטסאפ" % len(blocked)),
            detail="בחרו בוואטסאפ \"הפסק לקבל הודעות קידום מכירות\", ולכן לא מקבלים "
                   "אף התראה מחוץ לחלון 24 השעות (התבנית מסווגת כשיווק): %s." % names,
            suggestion="לפנות אליהם ולבקש לבטל את החסימה: בשיחה עם המספר שלנו בוואטסאפ, "
                       "בפרטי העסק - \"קבלת הודעות קידום מכירות\". בתוך 24 שעות מהודעה "
                       "שלהם לגבריאלה ההתראות ממשיכות להגיע כרגיל. docs/whatsapp-setup.md",
            metric=len(blocked), metric_unit="סוכנים",
            evidence={"agents": [r["name"] for r in blocked]},
        )

    row = ctx.db.one(
        """
        select count(*) filter (where delivery_status is not null)          as reported,
               count(*) filter (where delivery_status = 'failed')           as failed,
               (array_agg(delivery_detail order by created_at desc)
                 filter (where delivery_status = 'failed'))[1]              as sample
          from public.notification_push_log
         where channel_mode = 'template'
           and created_at > now() - interval '7 days'
        """
    )
    reported = int((row or {}).get("reported") or 0)
    if reported < t.alert_min_attempts:
        return
    failed = int(row["failed"] or 0)
    rate = failed / reported
    if rate < t.alert_fail_rate:
        return
    yield Finding(
        area="health", code="wa_template_undelivered", severity="high",
        subject="whatsapp_template",
        title="הודעות התבנית לסוכנים לא מגיעות - %.0f%%" % (rate * 100),
        detail="%d מתוך %d הודעות שעליהן Meta דיווחה בשבוע האחרון נכשלו במסירה."
               % (failed, reported),
        suggestion="השגיאה האחרונה: %s. 131050 - הנמען/ת חסם/ה הודעות שיווק; 131049 - "
                   "Meta הגבילה הודעות שיווק לאותו אדם (לרוב זמני); 132xxx - התבנית "
                   "עצמה (שם, שפה או פרמטרים)." % ((row["sample"] or "-")[:200]),
        metric=round(rate * 100, 1), metric_unit="%",
        evidence={"reported": reported, "failed": failed},
    )


def _wa_template_status(ctx) -> Iterator[Finding]:
    """תבניות וואטסאפ שאינן מאושרות ב-Meta, מהבדיקה היומית (wa-template-check).

    ההתראה למנהל/ת הפלטפורמה יוצאת פעם אחת, כשהמצב משתנה. הממצא כאן נשאר פתוח
    עד שהתבנית תוקנה, ומכסה גם את המקרה שהבדיקה עצמה הפסיקה לרוץ.
    """
    if not ctx.db.has_table("wa_template_status"):
        return
    ctx.count()
    last = ctx.db.one(
        """
        select max(checked_at) as at,
               max(checked_at) < now() - interval '2 days' as stale
          from public.wa_template_status
        """
    )
    if not last or last["at"] is None:
        return   # עוד לא רצה מאז המיגרציה
    if last["stale"]:
        yield Finding(
            area="health", code="wa_template_check_silent", severity="medium",
            subject="wa-template-check",
            title="הבדיקה היומית של תבניות הוואטסאפ לא רצה יותר מיומיים",
            detail="הבדיקה האחרונה: %s. עד שתרוץ, תבנית שנדחתה או נמחקה ב-Meta לא תתגלה."
                   % last["at"],
            suggestion="לבדוק את ה-job wa-template-check ב-pg_cron ואת יומן הפונקציה.",
        )
        return
    for r in ctx.db.rows(
        """
        select key, label, detail, since from public.wa_template_status
         where problem is not null
         order by since
        """
    ):
        if r["key"] == "_check":
            yield Finding(
                area="health", code="wa_template_check_failed", severity="medium",
                subject="wa-template-check",
                title="הבדיקה היומית של תבניות הוואטסאפ נכשלת",
                detail="%s. מאז %s." % (r["detail"], r["since"]),
                suggestion="#190 - הטוקן WHATSAPP_TOKEN פג. אחרת - יומן הפונקציה wa-template-check.",
            )
            continue
        yield Finding(
            area="health", code="wa_template_problem", severity="high",
            subject=r["key"],
            title="תבנית וואטסאפ לא פעילה: %s" % r["label"],
            detail="%s. מאז %s." % (r["detail"], r["since"]),
            suggestion="WhatsApp Manager - תבניות הודעה, והסוד של התבנית ב-Supabase. "
                       "docs/whatsapp-setup.md, \"הבדיקה היומית של התבניות\".",
        )


def _untouched_leads(ctx) -> Iterator[Finding]:
    """לידים ששולמו ולא נפתחו, ולידים שממתינים בלי בעלים.

    ליד שיושב הוא ההפסד היקר ביותר בפלטפורמה: כבר שילמנו על הרכישה שלו
    בתשומת לב של הגולש/ת, והוא מתקרר בכל שעה.
    """
    if not ctx.db.has_table("leads"):
        return
    ctx.count()
    row = ctx.db.one(
        """
        select count(*) filter (where agent_id is null
                                  and created_at < now() - interval '24 hours'
                                  and created_at > now() - interval '30 days')
                 as unassigned,
               count(*) filter (where agent_id is not null
                                  and unlocked_at is null
                                  and created_at < now() - interval '48 hours'
                                  and created_at > now() - interval '30 days')
                 as unopened
          from public.leads
        """
    )
    unassigned = int((row or {}).get("unassigned") or 0)
    unopened = int((row or {}).get("unopened") or 0)

    if unassigned:
        yield Finding(
            area="behavior", code="leads_unassigned", severity="high",
            subject="leads_unassigned",
            title="%d לידים ממתינים בלי סוכן/ת" % unassigned,
            detail="נוצרו לפני יותר מ-24 שעות ולא שויכו לאיש.",
            suggestion="לבדוק את הניתוב (docs/lead-routing.md): או שאין סוכן/ת "
                       "מתאים/ה באזור, או שהרוטציה נתקעה. ליד שיושב מתקרר.",
            metric=float(unassigned), metric_unit="לידים",
        )
    if unopened:
        yield Finding(
            area="behavior", code="leads_unopened", severity="medium",
            subject="leads_unopened",
            title="%d לידים שויכו ולא נפתחו" % unopened,
            detail="שויכו לסוכן/ת לפני יותר מ-48 שעות ולא נפתחו.",
            suggestion="זו נקודת הנשירה היקרה ביותר: הפנייה הגיעה, שולמה בתשומת "
                       "לב של הגולש/ת, ואיש לא חזר אליה. שווה תזכורת אוטומטית "
                       "(docs/agent-reminders.md כבר עושה זאת — לבדוק שהיא רצה).",
            metric=float(unopened), metric_unit="לידים",
        )


def _listings_without_images(ctx) -> Iterator[Finding]:
    """מודעות פעילות עם מעט מדי תמונות או בלי תיאור."""
    if not ctx.db.has_table("properties"):
        return
    ctx.count()
    row = ctx.db.one(
        """
        select count(*) filter (where coalesce(array_length(images, 1), 0) = 0
                                  and marketing_image is null)
                 as no_image,
               -- ‏1..2 ולא `< 3`: מודעה בלי אף תמונה מדווחת בנפרד למעלה,
               -- ושני ממצאים שסופרים את אותן שורות הם דוח שמכפיל את עצמו.
               count(*) filter (where coalesce(array_length(images, 1), 0)
                                      between 1 and 2)
                 as few_images,
               count(*) filter (where marketing_description is null
                                  and (description is null or description = ''))
                 as no_text,
               count(*) filter (where lat is null or lng is null)
                 as no_geo,
               count(*) as active
          from public.properties
         where status = 'active'
        """
    )
    active = int((row or {}).get("active") or 0)
    if not active:
        return

    # ---- מודעה בלי אף תמונה: ממצא נפרד, ובדרגה גבוהה יותר ----
    # זה לא "פחות תמונות" — זו מודעה שאינה יכולה להתפרסם בפייסבוק בכלל
    # (‏pending_property_publications מסננת אותה), וגם באתר היא כמעט
    # אינה נצפית. הפרדתי אותה מ-`few_images` אחרי שהתברר ששורה שהמתינה
    # בתור הפרסום 51 שעות הייתה למעשה מודעה בלי תמונה — והממצא שהיה
    # צריך לצעוק הוא לא השורה בתור אלא המודעות עצמן.
    no_image = int((row or {}).get("no_image") or 0)
    if no_image:
        blocked = 0
        if ctx.db.has_table("property_publications"):
            ctx.count()
            blocked_row = ctx.db.one(
                """
                select count(*) as n
                  from public.property_publications pub
                  join public.properties p on p.id = pub.property_id
                 where pub.status = 'pending'
                   and coalesce(array_length(p.images, 1), 0) = 0
                   and p.marketing_image is null
                """
            )
            blocked = int((blocked_row or {}).get("n") or 0)

        share = no_image / active * 100
        yield Finding(
            area="behavior", code="listings_no_image",
            severity="high" if share >= 20 else "medium",
            subject="listings_no_image",
            title="%d מודעות פעילות בלי אף תמונה" % no_image,
            detail="מתוך %d מודעות פעילות (%.0f%%)%s."
                   % (active, share,
                      ", ו-%d מהן תקועות בתור הפרסום לפייסבוק בגלל זה" % blocked
                      if blocked else ""),
            suggestion="מודעה בלי תמונה אינה מתפרסמת בפייסבוק כלל — "
                       "‏pending_property_publications מסננת אותה, והשורה שלה "
                       "ממתינה בתור עד שתעלה תמונה. באתר עצמו היא כמעט אינה "
                       "נצפית. זו נקודת הנשירה הזולה ביותר לתיקון בכל הפלטפורמה: "
                       "תמונה אחת מחזירה את המודעה למשפך.",
            metric=round(share, 1), metric_unit="%",
            evidence={"count": no_image, "active": active,
                      "blocked_publications": blocked},
        )

    for code, label, value, why in (
        ("listings_few_images", "עם תמונה אחת או שתיים",
         int(row["few_images"] or 0),
         "מודעה עם פחות מ-3 תמונות נצפית פחות ומניבה פחות פניות מכל גורם אחר. "
         "(מודעה בלי אף תמונה נספרת בממצא נפרד ולא כאן.)"),
        ("listings_no_text", "בלי תיאור", int(row["no_text"] or 0),
         "מנוע התיאורים (property-description) אמור לכתוב לכל נכס. אם המספר "
         "גבוה — התור תקוע או שהמפתח אינו מוגדר."),
        ("listings_no_geo", "בלי מיקום על המפה", int(row["no_geo"] or 0),
         "נכס בלי lat/lng אינו מופיע בחיפוש על המפה כלל."),
    ):
        if not value or value / active < 0.1:
            continue
        yield Finding(
            area="behavior", code=code, severity="medium",
            subject=code,
            title="%d מודעות פעילות %s" % (value, label),
            detail="מתוך %d מודעות פעילות (%.0f%%)." % (active, value / active * 100),
            suggestion=why,
            metric=round(value / active * 100, 1), metric_unit="%",
            evidence={"count": value, "active": active},
        )


def _saved_search_silence(ctx) -> Iterator[Finding]:
    """מחפשי דירה שנרשמו להתראות ולא קיבלו אף אחת.

    זו הבטחה שלא קוימה: מישהו/י השאיר/ה פרטים כדי לקבל עדכון, וקיבל/ה
    שקט. או שהקריטריונים צרים מדי, או שאין מלאי מתאים — ושתיהן מידע
    ניהולי.
    """
    if not ctx.db.has_table("saved_searches"):
        return
    ctx.count()
    row = ctx.db.one(
        """
        select count(*)                                       as total,
               count(*) filter (where coalesce(alerts_sent, 0) = 0
                                  and created_at < now() - interval '14 days')
                                                              as silent
          from public.saved_searches
         where status = 'active'
        """
    )
    total = int((row or {}).get("total") or 0)
    silent = int((row or {}).get("silent") or 0)
    if not total or silent < 3 or silent / total < 0.3:
        return
    yield Finding(
        area="behavior", code="saved_search_silent", severity="medium",
        subject="saved_searches",
        title="%d חיפושים שמורים לא קיבלו אף התראה" % silent,
        detail="מתוך %d חיפושים פעילים (%.0f%%), ותיקים משבועיים."
               % (total, silent / total * 100),
        suggestion="שתי אפשרויות, ושתיהן מידע ניהולי: הקריטריונים צרים מדי "
                   "(שווה להציע הרחבה), או שאין מלאי מתאים באזור — כלומר יש שם "
                   "ביקוש שאיש אינו מספק.",
        metric=round(silent / total * 100, 1), metric_unit="%",
        evidence={"silent": silent, "total": total},
    )


# כל דוגמה מ-search_feature_cases.json הופכת לחיפוש שמור ולכרטיס לקוח/ה
# מינימליים (רק הדרישה למאפיינים) ולנכס פעיל, ונבדקת בשתי פונקציות המסד.
# ‏jsonb_populate_record - בלי לכתוב שורה: הסריקה היא קריאה בלבד.
SEARCH_RULES_SQL = """
with c as (
  select x->>'name' as name,
         (x->>'match')::boolean as expect,
         x->'property' || jsonb_build_object(
           'status', 'active', 'deal_type', 'sale',
           'category', coalesce(x->'property'->>'category', 'residential')) as prop,
         coalesce(x->'property'->>'category', 'residential') as cat,
         array(select jsonb_array_elements_text(x->'require')) as req
    from jsonb_array_elements(%s::jsonb) x
)
select name, expect,
       public.saved_search_matches(
         jsonb_populate_record(null::public.saved_searches, jsonb_build_object(
           'deal_type', 'sale', 'category', cat, 'cities', '[]'::jsonb,
           'neighborhood_ids', '[]'::jsonb, 'property_types', '[]'::jsonb,
           'required_features', to_jsonb(req))),
         jsonb_populate_record(null::public.properties, prop)) as saved,
       exists(select 1 from public.client_property_match(
         jsonb_populate_record(null::public.agent_clients, jsonb_build_object(
           'client_kind', 'seeker', 'deal_type', 'sale', 'category', cat,
           'cities', '[]'::jsonb, 'property_types', '[]'::jsonb,
           'required_features', to_jsonb(req))),
         jsonb_populate_record(null::public.properties, prop))) as client
  from c
"""


def _search_rules_drift(ctx) -> Iterator[Finding]:
    """ההתראות וההתאמות במסד חלוקות עם האתר והבוטים על "מה יש בנכס".

    ארבעה מנגנונים מחליטים אם נכס מתאים לבקשה; שניים מהם ב-SQL, שאינו
    יכול להריץ את assets/search-core.js. לכן ‏scripts/search_feature_cases.json
    הוא החוזה: ב-CI הדוגמאות רצות מול הליבה, וכאן - מול
    ‏saved_search_matches ו-client_property_match. ממצא אומר שאותה בקשה
    מקבלת באתר תשובה אחת ובהתראה (או בקובץ הלקוחות) תשובה אחרת - כך
    חיפוש שמור עם "מרפסת" לא התריע על 15 נכסים עם מרפסת שמש
    (‏20270716090000). ‏docs/search-core.md.
    """
    path = ctx.root / "scripts" / "search_feature_cases.json"
    if not path.exists() or not ctx.db.has_table("saved_searches") \
            or not ctx.db.has_table("agent_clients"):
        return
    cases = json.loads(path.read_text(encoding="utf-8")).get("cases") or []
    if not cases:
        return
    ctx.count()
    rows = ctx.db.rows(SEARCH_RULES_SQL, (json.dumps(cases, ensure_ascii=False),))
    wrong = []
    for r in rows:
        where = [label for label, got in (("התראות", r.get("saved")), ("קובץ הלקוחות", r.get("client")))
                 if bool(got) != bool(r.get("expect"))]
        if where:
            wrong.append({"case": r.get("name"), "expect": bool(r.get("expect")), "in": where})
    if not wrong:
        return
    yield Finding(
        area="behavior", code="search_rules_drift", severity="high",
        subject="search_feature_cases",
        title="ההתראות או קובץ הלקוחות מסננים מאפיינים אחרת מהאתר",
        detail="%d מתוך %d דוגמאות: %s." % (
            len(wrong), len(rows),
            "; ".join("%s (%s)" % (w["case"], ", ".join(w["in"])) for w in wrong[:5])),
        suggestion="הכלל מוגדר ב-FEATURES שב-assets/search-core.js. פונקציית המסד "
                   "שחלוקה צריכה מיגרציה שמיישרת אותה לאותו ביטוי (ראו "
                   "20270716090000_saved_search_feature_rules.sql), או שהדוגמה "
                   "ב-search_feature_cases.json שגויה.",
        metric=len(wrong), metric_unit="דוגמאות",
        evidence={"wrong": wrong},
    )


def _area_names_unrecognized(ctx) -> Iterator[Finding]:
    """שמות מקום שאנשים חיפשו ולא זוהו - באתר או אצל גבריאלה.

    זה הצד המדווח של הלולאה (‏docs/search-core.md, "הלולאה"): שם שאינו
    שכונה, כינוי או יישוב נזרק בשקט באתר ונגמר ב"לא הבנתי איפה" בבוט.
    ‏_area_miss_report() מסננת מה שכבר מזוהה ומה שנדחה, ומציעה שכונה. כאן
    נספר רק מה שחיפשו לפחות שני מבקרים - שם של אדם אחד הוא עדיין לא דפוס.
    הממצא נסגר מעצמו כשכל השמות אושרו או נדחו ב-CRM.
    """
    if not ctx.db.has_table("area_name_misses"):
        return
    ctx.count()
    rows = ctx.db.rows(
        """
        select phrase, city, searches::int as searches, sessions::int as sessions,
               suggestion_name
          from public._area_miss_report(30)
         where sessions >= 2
         limit 20
        """
    )
    if not rows:
        return

    def label(r):
        where = (" ב" + r["city"]) if r.get("city") else ""
        hint = (" - אולי " + r["suggestion_name"]) if r.get("suggestion_name") else ""
        return "%s%s (%d מבקרים%s)" % (r["phrase"], where, r["sessions"], hint)

    yield Finding(
        area="behavior", code="area_names_unrecognized", severity="low",
        subject="area_name_misses",
        title="%d שמות מקום שחיפשו ולא זוהו" % len(rows),
        detail="; ".join(label(r) for r in rows[:5]) + ".",
        suggestion="ב-CRM, בדשבורד של מנהל/ת הפלטפורמה, בבלוק \"שמות שלא זוהו\": "
                   "לאשר כל שם ככינוי של שכונה (ואז האתר וגבריאלה מזהים אותו), "
                   "או לדחות אותו (רחוב, טעות הקלדה, לא מקום).",
        metric=len(rows), metric_unit="שמות",
        evidence={"names": [{k: r.get(k) for k in ("phrase", "city", "searches", "sessions", "suggestion_name")}
                            for r in rows]},
    )


def _search_words_unrecognized(ctx) -> Iterator[Finding]:
    """מילים של מאפיין או סוג נכס שאנשים ביקשו ולא זוהו - באתר או אצל גבריאלה.

    אחות של `_area_names_unrecognized` (‏docs/search-core.md, "גבריאלה לומדת
    מהחיפושים"): "דירה עם גינה" באתר, או קוד מאפיין שהמודל המציא, חיפשו בלי
    המילה. ‏_search_word_miss_report() מסננת מה שהוסר ב-CRM. כאן רק מה שביקשו
    לפחות שני אנשים. **ההוספה היא קוד** (‏FEATURE_WORDS / typeIn בליבה), ולכן
    ההצעה מפנה לשם ולא לכפתור. הממצא נסגר כשהרשימה מתרוקנת.
    """
    if not ctx.db.has_table("search_word_misses"):
        return
    ctx.count()
    rows = ctx.db.rows(
        """
        select kind, phrase, searches::int as searches, people::int as people
          from public._search_word_miss_report(30)
         where people >= 2
         limit 20
        """
    )
    if not rows:
        return
    kinds = {"feature": "מאפיין", "type": "סוג נכס"}

    def label(r):
        return "%s \"%s\" (%d אנשים)" % (kinds.get(r["kind"], r["kind"]), r["phrase"], r["people"])

    yield Finding(
        area="behavior", code="search_words_unrecognized", severity="low",
        subject="search_word_misses",
        title="%d מילים שחיפשו ואין לנו איך לסנן לפיהן" % len(rows),
        detail="; ".join(label(r) for r in rows[:5]) + ".",
        suggestion="מאפיין שקיים בטופס הנכס - מילה ב-FEATURE_WORDS שב-assets/search-core.js "
                   "ודוגמה ב-search_feature_cases.json; סוג נכס - ב-typeIn באותו קובץ; "
                   "מאפיין שאינו קיים בכלל - הסקיל new-property-feature. אחרי ההוספה, "
                   "או כשהמילה אינה בקשה: \"הסרה\" בבלוק \"מילים שלא זוהו\" ב-CRM.",
        metric=len(rows), metric_unit="מילים",
        evidence={"words": [{k: r.get(k) for k in ("kind", "phrase", "searches", "people")} for r in rows]},
    )


def _stand_in_pins(ctx) -> Iterator[Finding]:
    """פין זמני שאפשר להחזיר: הרחוב נכנס לשכבת הכתובות של העירייה.

    מודעה ברחוב שאינו בשכבה מוצגת על פין של כתובת צמודה — זו הדרך
    היחידה שהיא תופיע על המפה בכלל, וההשאלה מוצהרת ב-`STAND_IN_PINS`.
    ברגע שסנכרון ה-GIS מוצא את הרחוב, ההשאלה מיותרת: מוחקים את הפין,
    והתור פותר מחדש מהכתובת האמיתית.

    **בלי הבדיקה הזו אין שום סימן.** המודעה נראית תקינה, יש לה פין,
    והוא פשוט 60 מטר מהמקום הנכון — לנצח, כי `geocode_backfill_queue`
    בוחרת רק שורות עם `lat is null` ולכן לעולם אינה חוזרת אליה.

    ‏`STAND_IN_PINS` מוצהר ואינו מנוחש, והנימוק המלא — כולל הגלאי
    האוטומטי שנוסה ונפל — יושב לצד ההגדרה ב-`config.py`.
    """
    if not STAND_IN_PINS:
        return
    if not (ctx.db.has_table("properties") and ctx.db.has_table("street_registry")):
        return

    for city, street, lat, lng, borrowed_from, migration in STAND_IN_PINS:
        ctx.count()
        row = ctx.db.one(
            """
            select (select source::text from public.street_registry
                     where city = %s and name = %s)            as src,
                   (select active from public.street_registry
                     where city = %s and name = %s)            as is_active,
                   (select count(*) from public.properties
                     where status = 'active' and city = %s and street = %s
                       and lat = %s and lng = %s)              as still_borrowed
            """,
            (city, street, city, street, city, street, lat, lng),
        )
        if not row:
            continue

        borrowed = int(row.get("still_borrowed") or 0)
        # אף מודעה אינה נושאת עוד את הפין המושאל — ההשאלה נגמרה מעצמה,
        # ואין על מה לדווח. השורה ב-`STAND_IN_PINS` היא שצריכה לרדת,
        # וזה לא משהו שהסוכן יכול לעשות.
        if not borrowed:
            continue

        # הרחוב עדיין אינו בשכבה: זה המצב הרגיל, וההשאלה עדיין נחוצה.
        if (row.get("src") or "") != "gis" or not row.get("is_active"):
            continue

        yield Finding(
            area="behavior", code="listings_stand_in_pin", severity="medium",
            subject="stand_in_pin:%s" % _slug_ascii(street),
            title="‏%d מודעות ברחוב %s עדיין על פין זמני, והרחוב כבר במרשם"
                  % (borrowed, street),
            detail="הפין שלהן הושאל מ%s כי הרחוב לא היה בשכבת הכתובות של "
                   "העירייה (%s). סנכרון ה-GIS מצא אותו מאז, כלומר אפשר "
                   "להחזיר אותן לכתובת האמיתית שלהן."
                   % (borrowed_from, migration),
            suggestion="מיגרציה שמאפסת להן את הפין: "
                       "‏update public.properties set lat = null, lng = null, "
                       "geocode_attempts = 0, geocode_attempted_at = null, "
                       "geocode_error = null where city = '%s' and street = '%s' "
                       "and lat = %s and lng = %s. "
                       "התנאי על הקואורדינטה המדויקת הוא מה ששומר על התיקון "
                       "ממוקד: מודעה שקיבלה בינתיים פין משלה אינה נדרסת. "
                       "אחרי המיזוג יש למחוק את השורה מ-STAND_IN_PINS."
                       % (city, street, lat, lng),
            metric=borrowed, metric_unit="מודעות",
            evidence={"city": city, "street": street, "lat": lat, "lng": lng,
                      "borrowed_from": borrowed_from, "migration": migration,
                      "registry_source": row.get("src")},
        )


# ‏הסף להדלקת שוק - אותו מספר של docs/cities-and-regions.md (`is_live`) ושל
# ‏MARKET_GATE בפאנל השווקים ב-CRM. דף שוק עם פחות מזה מלמד את גוגל שהאתר דק,
# ואת המבקר/ת הראשון/ה שהאתר ריק.
MARKET_GATE_AGENCIES = 1
MARKET_GATE_PROPERTIES = 10
# ‏"מתקרב לסף" - 70% מהנכסים. שוק סגור שעבר את זה מקבל ממצא info, וההתראה
# למנהל/ת הפלטפורמה (‏market_alert, מיגרציה 20270705090000) יוצאת כשהוא נפתח -
# כלומר פעם אחת בדרך לסף, ופעם נוספת כשהסף עצמו נחצה (‏market_ready).
MARKET_NEAR_PROPERTIES = 7


def _load_markets(root) -> list[dict]:
    """‏השווקים מ-assets/markets.js, דרך המפרש של scripts/check_markets.py.

    מפרש אחד ולא שניים: אם הסוכן והבדיקה ב-CI היו קוראים את הקובץ אחרת,
    שוק אחד היה יכול להיות "חי" באחד ו"סגור" בשני.
    """
    path = root / "scripts" / "check_markets.py"
    if not path.exists() or not (root / "assets" / "markets.js").exists():
        return []
    spec = importlib.util.spec_from_file_location("check_markets", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # type: ignore[union-attr]
    mod.MARKETS_JS = root / "assets" / "markets.js"
    return mod.parse_markets()


def _market_gate(ctx) -> Iterator[Finding]:
    """שוק מקומי ביחס לסף: חי ומתחת לו, או סגור וכבר מעליו.

    ‏**שני הכיוונים שקטים בלי הבדיקה.** שוק חי שירד מתחת לסף נראה תקין -
    הדף נטען, יש בו שלושה נכסים - ומה שיש בו הוא דף דל. ושוק שעבר את הסף
    ממשיך להגיש "נפתחים בקרוב" עד שמישהו נזכר לבדוק. ‏docs/regional-pages.md,
    והסקיל market-go-live.

    ובנוסף: נכסים פעילים שאינם שייכים לאף שוק - עיר שלא הוכרה, או עיר בלי
    שוק. הם נשמרים ומופיעים בדף הבית של ברירת המחדל, אבל לא בשוק שלהם.
    """
    markets = _load_markets(ctx.root)
    if not markets:
        return
    if not (ctx.db.has_table("cities") and ctx.db.has_table("properties")):
        return

    rows = ctx.db.rows(
        """
        select c.market_slug,
               count(distinct p.id) filter (where p.status = 'active') as props,
               count(distinct p.id) filter (where p.status = 'active'
                                              and p.lat is not null
                                              and p.lng is not null)   as pinned,
               count(distinct a.id)                                    as agencies
          from public.cities c
          left join public.properties p on p.city_id = c.id
          left join public.agencies   a on a.city_id = c.id
         where c.market_slug is not null
         group by c.market_slug
        """
    ) or []
    by_slug = {r.get("market_slug"): r for r in rows}

    for m in markets:
        ctx.count()
        r = by_slug.get(m["slug"]) or {}
        props = int(r.get("props") or 0)
        agencies = int(r.get("agencies") or 0)
        pinned = int(r.get("pinned") or 0)
        ready = agencies >= MARKET_GATE_AGENCIES and props >= MARKET_GATE_PROPERTIES
        evidence = {"market": m["slug"], "live": m["live"], "active_properties": props,
                    "pinned": pinned, "agencies": agencies,
                    "gate": [MARKET_GATE_AGENCIES, MARKET_GATE_PROPERTIES]}
        # ‏נכס בלי פין אינו על המפה של דף השוק - שוק שעבר את הסף בנכסים שאין
        # להם מיקום נפתח על מפה ריקה. הסקיל market-go-live, סעיף 1.
        unpinned = props - pinned
        # ‏השם ולא ה-slug: הכותרת יוצאת גם בוואטסאפ (‏market_alert).
        name = m.get("label") or m["slug"]
        pin_note = (" %d מהם בלי פין ולא יופיעו על המפה - צריך כתובת מלאה "
                    "(רחוב ומספר) בכרטיס הנכס ב-CRM." % unpinned) if unpinned else ""

        # ‏שוק ברירת המחדל הוא דף הבית של כל האתר - הוא לא נסגר, ולכן אין
        # על מה לדווח אם הוא מתחת לסף (הוא יהיה שם גם כשהמסד ריק לגמרי).
        if m["live"] and not ready and not m["default"]:
            yield Finding(
                area="health", code="market_below_gate", severity="high",
                subject="market:%s" % m["slug"],
                title="השוק %s חי עם %d נכסים פעילים ו-%d משרדים - מתחת לסף"
                      % (name, props, agencies),
                detail="שוק חי הוא דף הבית של כל מי שנמצא/ת באזור, והסף הוא "
                       "משרד אחד ו-10 נכסים פעילים. מתחתיו הדף דל: גוגל לומדת "
                       "שהאתר דק, והמבקר/ת הראשון/ה רואה אתר ריק.",
                suggestion="לגייס מלאי באזור, או לכבות את השוק (live: false ב-"
                           "assets/markets.js ו-market-soon ב-_redirects) - הסקיל "
                           "market-go-live, סעיף 'כיבוי'.",
                metric=props, metric_unit="נכסים", evidence=evidence,
            )
        elif not m["live"] and ready:
            yield Finding(
                area="health", code="market_ready", severity="info",
                subject="market:%s" % m["slug"],
                title="השוק %s עבר את הסף: %d נכסים פעילים ו-%d משרדים"
                      % (name, props, agencies),
                detail="הכתובת שלו עדיין מגישה 'נפתחים בקרוב'. אפשר להדליק "
                       "אותו לגולשים." + pin_note,
                suggestion="לבקש מ-Claude לפתוח את השוק (הסקיל market-go-live: "
                           "live: true, ‏_redirects ל-/index ושורה ב-sitemap.xml, "
                           "ב-PR אחד).",
                metric=props, metric_unit="נכסים", evidence=evidence,
            )
        elif not m["live"] and not ready and props >= MARKET_NEAR_PROPERTIES:
            missing = []
            if props < MARKET_GATE_PROPERTIES:
                missing.append("%d נכסים" % (MARKET_GATE_PROPERTIES - props))
            if agencies < MARKET_GATE_AGENCIES:
                missing.append("משרד")
            yield Finding(
                area="health", code="market_near", severity="info",
                subject="market:%s" % m["slug"],
                title="השוק %s מתקרב לסף: %d נכסים פעילים ו-%d משרדים"
                      % (name, props, agencies),
                detail="חסרים עד הפתיחה: %s. הסף הוא משרד אחד ו-10 נכסים פעילים."
                       % " ו-".join(missing) + pin_note,
                suggestion="לגייס עוד מלאי באזור. כשהשוק יעבור את הסף תגיע "
                           "התראה נוספת.",
                metric=props, metric_unit="נכסים", evidence=evidence,
            )

    ctx.count()
    loose = ctx.db.one(
        """
        select count(*) as n
          from public.properties p
          left join public.cities c on c.id = p.city_id
         where p.status = 'active' and c.market_slug is null
        """
    ) or {}
    n = int(loose.get("n") or 0)
    if n:
        yield Finding(
            area="behavior", code="listings_no_market", severity="low",
            subject="properties_no_market",
            title="‏%d נכסים פעילים אינם שייכים לאף שוק מקומי" % n,
            detail="עיר שלא הוכרה (כתיב אחר, יישוב שאינו ברישום) או עיר שלא "
                   "שויכה לשוק. הם מופיעים בדף הבית של שוק ברירת המחדל, ולא "
                   "בדף של האזור שלהם. הרשימה המלאה: פאנל 'שווקים מקומיים' "
                   "ב-CRM, בתחתיתו.",
            suggestion="כינוי ב-city_aliases לכתיב חלופי, או שורה במיגרציה "
                       "ששייכת את העיר לשוק (הסקיל new-market). לא לשכתב את "
                       "properties.city.",
            metric=n, metric_unit="נכסים",
        )


# ‏הנתונים של כל שוק - עסקאות רשמיות, פינים ושכונות. הספים נגזרו מהמאגר עצמו
# ב-26.9.2026 (docs/ops-agent.md, "השווקים המקומיים"), ולא מהראש:
#
# - ‏GovMap מחזיר לכל עיר את 1,500 העסקאות האחרונות, ובפועל כל עיר שהודבקה
#   במלואה ישבה בין 1,253 ל-1,512. קריית ביאליק ישבה על 42 - הדבקה של חיפוש
#   אחד מצומצם. 20% מהחציון של ערי השוק תופס אותה בלי לגעת באף עיר אחרת.
# - ‏"עיר" לעומת "יישוב": קריית ביאליק ועין שמר נבדלות בגודל, ולנו אין עמודת
#   אוכלוסייה. שלוש שכונות לפחות הן המבחן: ליישובי העמק אין אף אחת, ולכן
#   ‏13 עסקאות בגדיש אינן "הדבקה חלקית" אלא גדיש.
# - ‏150 יום מהעסקה האחרונה: רשות המיסים מפרסמת עסקה חודשיים-שלושה אחרי
#   שנסגרה, ולכן 45 יום (המצב היום) הוא טרי לגמרי, וחמישה חודשים הם הדבקה
#   שלא חודשה - **אלא אם הסנכרון כן רץ**, ואז זה פשוט יישוב שאין בו עסקאות
#   (ראו `MARKET_DEALS_SYNC_OK_DAYS`).
# - ‏25% עסקאות בלי פין, ולפחות 100: בקריית מוצקין 0%, בחיפה 31%, בקריית
#   אתא 35%. מתחת ל-100 זה רעש של יישוב קטן.
# - ‏20 עסקאות לשם שכונה שלא הותאם: "קריית ים ב" היה 411, "משכנות אמנים"
#   ‏428. מתחת ל-20 זה שם נדיר, לא כינוי חסר.
MARKET_DEALS_THIN_RATIO = 0.2
MARKET_DEALS_THIN_MEDIAN_MIN = 500
MARKET_CITY_MIN_HOODS = 3
# - ‏**"מעט" נמדד מול עיר באותו גודל, לא מול העיר הגדולה בשוק** (23.11.2026).
#   מאז נכתבה ההערה למעלה נוספה `cities.population`, ושלוש שכונות חדלו להיות
#   מבחן: ייבוא השכונות מ-GovMap נתן לכפר תבור (4,896 תושבים) 17 שכונות,
#   ו-87 העסקאות שלה - 26 בשנה על 39 רחובות, אחרי סנכרון מלא ומוצלח - הושוו
#   ל-1,656 של עפולה (74,024). לאלף תושבים זה 17.8 מול 22.4: אותו שוק.
#   לכן הציפייה מעיר היא האוכלוסייה שלה כפול חציון העסקאות לאלף תושבים בערי
#   השוק, ולא יותר מחציון העסקאות (המגבלה של GovMap חותכת עיר גדולה). כל תשעת
#   הממצאים שהיו פתוחים באותו יום היו יישובים קטנים שסונכרנו בהצלחה 2-34
#   ימים קודם (שוהם 90, אזור 76, קיסריה 42), כלומר ההצעה "להריץ עדכן עסקאות"
#   כבר בוצעה והממצא לא היה יכול להיסגר. קריית ביאליק (52 אלף תושבים, 42
#   עסקאות) נשארת ממצא.
# - ‏20 עסקאות צפויות לפחות: מתחת לזה (קיבוץ של 900 תושבים) אין ממה לשפוט.
MARKET_DEALS_THIN_EXPECTED_MIN = 20
MARKET_DEALS_STALE_DAYS = 150
# - ‏45 יום מהסנכרון המוצלח האחרון, ביישוב (פחות מ-500 עסקאות במאגר):
#   "עסקאות ישנות" הוא ממצא רק כשהעדכון **לא רץ**. ‏12.11.2026: כל 392 ממצאי
#   `market_city_deals_stale` היו על יישובים שסוכן הדפדפן סנכרן בהצלחה
#   בימים שלפני (מלאה: 27 עסקאות, האחרונה ב-2018 - זה כל מה שיש ב-GovMap על
#   מושב של 400 תושבים; הגדול שבהם, גן נר, 349). ‏`sync_every_days` הארוך
#   ביותר הוא 30, ועוד 15 יום לשני שבועות שבהם "עדכן עסקאות" לא הורץ בכרום.
#   עיר של ממש (500+ עסקאות, אותו קו של `MARKET_DEALS_THIN_MEDIAN_MIN`)
#   נשארת ממצא גם אחרי סנכרון תקין: חמישה חודשים בלי עסקה בעיר הם מקור
#   שמחזיר רשימה ריקה, לא עיר שלא נמכר בה דבר. שלוש שכונות אינן המבחן כאן:
#   לאשלים יש 4 שכונות ו-2 עסקאות.
MARKET_DEALS_SYNC_OK_DAYS = 45
MARKET_UNPINNED_RATIO = 0.25
MARKET_UNPINNED_MIN = 100
MARKET_HOOD_ALIAS_MIN = 20


# ‏מחזור העדכון של העסקאות (‏docs/settlement-deals.md). יישוב שחרג מהמחזור
# שלו ביותר מ-DEAL_SYNC_GRACE_DAYS ימים נספר כפיגור. החסד מכסה שבוע שבו
# "עדכן עסקאות" לא הורץ, ולא יותר: מחזור של 30 יום + 14 = כמעט חודש וחצי
# בלי עסקאות חדשות בדוח ה-CMA.
DEAL_SYNC_GRACE_DAYS = 14
# ‏יישוב שאין לו אף עסקה ב-market_deals_official חוזר לתור של deal_sync_plan
# פעם ב-120 יום ולא ב-sync_every_days (‏5.11.2026: כמעט תמיד אין לו נתונים
# ב-GovMap). ‏**המספר חייב להיות זהה לזה שבפונקציה במסד.** ‏2.12.2026: הממצא
# מדד את כולם לפי 30 יום, ו-41 מתוך 43 ה"חורגים" היו יישובים כאלה שהמחזור
# כלל לא אמור להגיע אליהם עדיין - ממצא שאף הרצה של הסוכן לא יכלה לסגור,
# ושהיה גדל ל-252 תוך יומיים (‏docs/settlement-deals.md).
DEAL_SYNC_EMPTY_DAYS = 120


def _deal_sync_cycle(ctx) -> Iterator[Finding]:
    """האם "עדכן עסקאות" באמת רץ - הסוכן בדפדפן ואין לו תזמון בשרת.

    ‏**זה המקום היחיד שבו מחזור שנעצר נראה.** הסוכן רץ בדפדפן של מנהל/ת
    הפלטפורמה, ולכן אין workflow שיאדים. בלי הבדיקה הזו, חודשיים בלי
    עדכון נראים בדיוק כמו חודשיים שבהם לא נמכר כלום.

    שני ממצאים, לפי מה שקרה:
      ‏· deal_sync_stopped - אף יישוב לא עודכן בהצלחה DEAL_SYNC_GRACE_DAYS
        ימים, ויש ממתינים. המחזור כולו עומד.
      ‏· deal_sync_overdue - המחזור רץ, אבל יישובים חורגים ממנו: הסוכן לא
        מגיע אליהם (מנה קטנה מדי) או נכשל בהם שוב ושוב.
    יישוב שנוסף לרשימה לפני פחות מ-DEAL_SYNC_GRACE_DAYS ימים אינו נספר,
    כדי שהעיר החדשה בשוק לא תצעק ביום הראשון.
    """
    if not (ctx.db.has_table("deal_settlements")
            and ctx.db.has_column("deal_settlements", "last_attempt_at")
            and ctx.db.has_column("deal_settlements", "fail_streak")):
        return
    rows = ctx.db.rows(
        """
        -- deal_sync:cycle
        with s as (
          select x.*,
                 not (x.last_synced_at is null and x.last_status like 'שגיאה:%%') as in_cycle,
                 -- אותו מחזור ש-deal_sync_plan מתכנן לפיו: יישוב בלי אף עסקה
                 -- במאגר חוזר לתור פעם ב-DEAL_SYNC_EMPTY_DAYS, לא ב-sync_every_days.
                 case when exists (select 1 from public.market_deals_official o
                                    where o.city = x.name)
                      then x.sync_every_days else %s end                 as cycle_days
            from public.deal_settlements x
        ), o as (
          select s.*,
                 s.active and s.in_cycle and (
                   (s.last_synced_at is null and s.created_at < now() - make_interval(days => %s))
                   or s.last_synced_at < now() - make_interval(days => s.cycle_days + %s))
                                                                         as is_overdue
            from s
        )
        select count(*) filter (where s.is_overdue)                      as overdue,
               count(*) filter (where s.is_overdue
                                  and s.last_status like 'שגיאה:%%')  as overdue_failing,
               count(*) filter (where s.active and s.last_synced_at is not null
                                  and s.last_status like 'שגיאה:%%')  as failing,
               count(*) filter (where s.active and s.last_synced_at is null
                                  and s.last_status like 'שגיאה:%%')  as no_data,
               count(*) filter (where s.active and s.last_synced_at is null
                                  and s.last_status like 'שגיאה:%%'
                                  and s.fail_streak >= 2)                as no_data_paused,
               (select coalesce(jsonb_agg(e order by e.n desc), '[]'::jsonb) from (
                  select x.last_status as status, count(*) as n,
                         array_agg(x.name order by x.name) as names
                    from public.deal_settlements x
                   where x.active and x.last_synced_at is null
                     and x.last_status like 'שגיאה:%%'
                   group by 1) e)                                       as no_data_top,
               count(*) filter (where s.active)                          as active,
               max(s.last_synced_at)                                     as last_ok,
               extract(day from now() - max(s.last_synced_at))::int      as last_ok_days,
               (array_agg(s.name order by coalesce(s.last_synced_at, s.created_at))
                  filter (where s.is_overdue))[1:5]                      as oldest
          from o s
        """,
        (DEAL_SYNC_EMPTY_DAYS, DEAL_SYNC_GRACE_DAYS, DEAL_SYNC_GRACE_DAYS),
    ) or []
    if not rows:
        return
    r = rows[0]
    ctx.count()
    yield from _deal_sync_no_data(r)
    overdue = int(r.get("overdue") or 0)
    if not overdue:
        return
    # ‏"מהם נכשלים" נספר בתוך החורגים. ‏`failing` הוא כל מי שעודכן בעבר ונכשל
    # עכשיו, גם אם עוד לא חרג - ולכן הכותרת אמרה "43 חורגים - 18 מהם" על
    # קבוצה שאינה תת-קבוצה.
    failing = int(r.get("overdue_failing") or 0)
    days = r.get("last_ok_days")
    stopped = days is None or int(days) > DEAL_SYNC_GRACE_DAYS
    evidence = {"overdue": overdue, "active": int(r.get("active") or 0),
                "failing": failing, "failing_all": int(r.get("failing") or 0),
                "last_ok": str(r.get("last_ok")),
                "oldest": list(r.get("oldest") or [])}
    if stopped:
        yield Finding(
            area="health", code="deal_sync_stopped", severity="medium",
            subject="deals:sync",
            title=("\"עדכן עסקאות\" לא רץ מעולם - %d יישובים ממתינים" % overdue
                   if days is None else
                   "\"עדכן עסקאות\" לא רץ %d ימים - %d יישובים ממתינים" % (int(days), overdue)),
            detail="העסקאות נכנסות רק מסוכן הדפדפן, ואין לו תזמון בשרת. בלי הרצה, "
                   "דוח ה-CMA ודפי /deals משווים למחירים שהולכים ומתיישנים, והעסקאות "
                   "של ערים שעוד לא נמשכו פשוט חסרות.",
            suggestion="לכתוב לסוכן \"עדכן עסקאות\" (הכפתור \"העתק פקודת עדכון\" ב-CRM, "
                       "יישובים לעסקאות), ולחזור עד ש-due_total מגיע ל-0. ‏"
                       "docs/settlement-deals.md, \"מחזור העדכון\".",
            metric=overdue, metric_unit="יישובים", evidence=evidence,
        )
        return
    yield Finding(
        area="health", code="deal_sync_overdue", severity="low",
        subject="deals:sync",
        title="‏%d יישובים חורגים ממחזור העדכון של העסקאות%s"
              % (overdue, " - %d מהם נכשלים" % failing if failing else ""),
        detail="המחזור רץ, אבל לא מגיע לכולם: המנה של deal_sync_plan קטנה מכמות "
               "הממתינים, או שיישובים שכבר עודכנו בעבר התחילו להיכשל. (יישוב שלא "
               "נמשך מעולם ונכשל אינו נספר כאן - הוא בממצא deal_sync_no_data.)",
        suggestion="ב-CRM, יישובים לעסקאות: לסנן \"רק ממתינים\" ולבדוק את עמודת המצב. "
                   "שגיאה שחוזרת - שם היישוב ב-GovMap שונה מהשם ברשימה, או יישוב "
                   "שאינו קיים שם (לכבות אותו). אחרת - להריץ שוב עד ש-due_total מגיע ל-0.",
        metric=overdue, metric_unit="יישובים", evidence=evidence,
    )


# ‏הסוכן מדווח כישלון בטקסט חופשי (‏`deal_sync_fail(name, error)`), ולכן
# הסיווג לפי מילים. סדר הבדיקה הוא חלק מהכלל: "בחיפוש ... מופיע רק X -
# יישוב אחר" הוא שם, לא עיר אחרת. הקידומות `שם:` / `עיר אחרת:` / `אין נתונים:`
# הן מה שהסקיל של הסוכן מבקש מעכשיו (‏docs/agent-skills/govmap-deals-sync),
# והמילים הן לדיווחים שנכתבו לפני כן. נבדק על 33 הנוסחים האמיתיים של
# ‏2.11.2026 ב-scripts/ops_deal_sync_test.py.
_FAIL_NAME = re.compile(r"שגיאה:\s*שם:|לא נמצא בחיפוש|בחיפוש של|מופיע כ")
_FAIL_OTHER_CITY = re.compile(
    r"שגיאה:\s*עיר אחרת:|עסקאות של|עיר אחרת|שייכת לרשימה של|מציגה עסקאות|"
    r"מציגות רחובות של|לא ניתן לשייך|מכל הארץ|הרשימה הכללית|דלי כללי")


def _deal_fail_kind(status: str) -> str:
    """‏'name' (השם שגוי), ‏'other_city' (הגיעו עסקאות של מקום אחר), או 'no_data'."""
    status = status or ""
    if _FAIL_NAME.search(status):
        return "name"
    if _FAIL_OTHER_CITY.search(status):
        return "other_city"
    return "no_data"


_DEAL_FAIL_KINDS = (
    # (סוג, code, severity, subject, כותרת, מה לעשות)
    ("name", "deal_sync_name_mismatch", "low", "deals:name_mismatch",
     "‏%d יישובים שהשם שלהם לא נמצא בחיפוש של GovMap",
     "השם ברשימה שונה מהשם ב-GovMap (כתיב, \"כפר\" בראש השם, שם ישן). ב-CRM, "
     "יישובים לעסקאות: לתקן את השם לשם שמופיע בחיפוש של GovMap - הוא נכתב גם "
     "ל-market_deals_official.city. יישוב שאינו קיים שם - לכבות. אחרי התיקון "
     "הוא חוזר לתור ב\"עדכן עסקאות\" הבא."),
    ("other_city", "deal_sync_other_city", "info", "deals:other_city",
     "‏%d יישובים ש-GovMap החזיר להם עסקאות של מקום אחר",
     "הסוכן צדק שלא כתב: החלקה שבתחום היישוב שייכת ברשימה של GovMap ליישוב "
     "אחר, או שחזרה הרשימה הכללית של 1,500 עסקאות מכל הארץ. אין מה לתקן כאן - "
     "העסקאות שלהם, אם יש, נספרות ביישוב השכן. אפשר לכבות אותם."),
    ("no_data", "deal_sync_no_data", "info", "deals:no_data",
     "‏%d יישובים שאין להם עסקאות ביישוב ב-GovMap",
     "ל-GovMap אין להם פוליגון, חלקות עם עסקאות או לשונית \"עסקאות ביישוב\" - "
     "בדרך כלל כפרים, קיבוצים ויישובים קטנים. ניסיון חוזר מחזיר אותה תשובה, "
     "ו-deal_sync_plan כבר משהה אותם. אפשר לכבות אותם ב-CRM, יישובים לעסקאות, "
     "או להשאיר להשהיה."),
)


def _deal_sync_no_data(r) -> Iterator[Finding]:
    """יישובים שלא נמשכו מעולם, והסוכן דיווח עליהם כישלון - לפי סוג השגיאה.

    ‏**זה אינו "המחזור לא מגיע אליהם".** ‏2.11.2026: ‏249 יישובים נספרו
    ב-`deal_sync_overdue` כ"חורגים ממחזור העדכון - 249 מהם נכשלים", וכולם
    היו יישובים שהסוכן **הגיע** אליהם. הממצא הישן לא היה יכול להיסגר בשום
    פעולה של הסוכן - בדיוק "המדד שמודד משהו אחר ממה שהכותרת טוענת"
    (CLAUDE.md, *מדידה*). ‏`deal_sync_plan` כבר משהה אותם לבד (‏`fail_streak`).

    ‏**ושלוש שגיאות, שלוש פעולות שונות - ולכן שלושה ממצאים:**
      ‏· deal_sync_name_mismatch (נמוך) - השם לא נמצא בחיפוש. היחיד שיש בו
        תיקון: לשנות את השם ברשימה. ממצא שמתערבב עם 230 כפרים בלי נתונים
        הוא ממצא שאיש לא יקרא עד השורה החמש-עשרה.
      ‏· deal_sync_other_city (מידע) - GovMap החזיר עסקאות של מקום אחר, והסוכן
        צדק שלא כתב.
      ‏· deal_sync_no_data (מידע) - ל-GovMap אין נתונים ליישוב.
    יישוב שכבר עודכן בעבר והתחיל להיכשל נשאר ב-`deal_sync_overdue`, כי שם
    משהו **השתנה** - וזה גם מה שייראה כש-GovMap ישנה ממשק.
    """
    if not int(r.get("no_data") or 0):
        return
    paused = int(r.get("no_data_paused") or 0)
    groups: dict[str, dict] = {}
    for t in r.get("no_data_top") or []:
        g = groups.setdefault(_deal_fail_kind(t.get("status")),
                              {"n": 0, "names": [], "statuses": []})
        n = int(t.get("n") or 0)
        g["n"] += n
        g["names"] += list(t.get("names") or [])
        g["statuses"].append({"status": (t.get("status") or "")[:120], "n": n})
    for kind, code, severity, subject, title, suggestion in _DEAL_FAIL_KINDS:
        g = groups.get(kind)
        if not g or not g["n"]:
            continue
        names = sorted(g["names"])
        detail = "הסוכן הגיע אליהם ודיווח כישלון, ואף אחד מהם לא נמשך מעולם. "
        if kind == "name":
            detail += "היישובים: %s." % ", ".join(names[:30])
        else:
            detail += "הסיבה הנפוצה: %s (%d)." % (
                g["statuses"][0]["status"], g["statuses"][0]["n"])
        yield Finding(
            area="health", code=code, severity=severity, subject=subject,
            title=title % g["n"],
            detail=detail,
            suggestion=suggestion + " ‏docs/settlement-deals.md.",
            metric=float(g["n"]), metric_unit="יישובים",
            evidence={"count": g["n"], "names": names[:60],
                      "statuses": g["statuses"][:8],
                      "paused_all_kinds": paused},
        )


def _market_data(ctx) -> Iterator[Finding]:
    """הנתונים של כל שוק מקומי: עסקאות רשמיות, פינים, גבולות ושמות שכונות.

    ‏**בדיקה אחת שרצה בלולאה על השווקים, ולא סוכן לכל שוק.** הבדיקות זהות
    בכל אזור; שוק חדש נכנס לסריקה ברגע שהוא ב-assets/markets.js ובמסד.
    כל ממצא נושא את השוק ב-subject וב-evidence, כך שהדשבורד יכול להפריד.

    כל אחד מחמשת הממצאים כאן היה שקט בלעדיה: דוח CMA שנשען על 42 עסקאות
    בעיר של 40 אלף תושבים נראה כמו דוח, עסקה בלי פין פשוט לא נכנסת לממוצע,
    ושכונה בלי גבול מוצגת כעיגול בלי שאיש יודע שחסר מצולע.
    """
    markets = {m["slug"]: m for m in _load_markets(ctx.root)}
    if not markets:
        return
    if not (ctx.db.has_table("cities") and ctx.db.has_table("market_deals_official")
            and ctx.db.has_table("neighborhoods")):
        return

    # מתי סוכן הדפדפן סנכרן את היישוב בהצלחה בפעם האחרונה. ‏`last_synced_at`
    # נכתב רק בסיום מוצלח (`deal_sync_summary`); כישלון נוגע ב-`last_status`
    # בלבד, ולכן אין לסנן לפיו - הוא היה מוחק הצלחה שלפני כישלון אחד. בלי
    # הטבלה (מסד ישן, בדיקה) - לא ידוע, והממצא על עסקאות ישנות נשאר כפי שהיה.
    sync_col = "null::int"
    if ctx.db.has_table("deal_settlements"):
        sync_col = (
            "(select current_date - max(s.last_synced_at)::date"
            "   from public.deal_settlements s where s.city_id = c.id)"
        )
    cities = ctx.db.rows(
        """
        -- market_data:cities
        select c.market_slug, c.name, c.population,
               (select count(*) from public.neighborhoods n where n.city_id = c.id) as hoods,
               (select count(*) from public.neighborhoods n
                 where n.city_id = c.id
                   and (n.boundary is null or jsonb_typeof(n.boundary) <> 'array'
                        or jsonb_array_length(n.boundary) < 3))                     as hoods_no_boundary,
               count(o.id)                                   as deals,
               count(o.id) filter (where o.lat is null)      as unpinned,
               max(o.sold_at)                                as last_sold,
               (current_date - max(o.sold_at))               as last_sold_days,
               """ + sync_col + """                   as last_ok_sync_days
          from public.cities c
          left join public.market_deals_official o
            on public.city_name_key(o.city) = c.name_key
         where c.market_slug is not null
         group by c.id, c.market_slug, c.name
        """
    ) or []

    by_market: dict[str, list[dict]] = {}
    for r in cities:
        by_market.setdefault(r.get("market_slug"), []).append(r)

    for slug, rows in by_market.items():
        if slug not in markets:
            continue
        label = markets[slug].get("label") or slug

        # ---- עיר עם מעט עסקאות לעומת שאר ערי השוק ----
        big = [r for r in rows if int(r.get("hoods") or 0) >= MARKET_CITY_MIN_HOODS]
        counts = sorted(int(r.get("deals") or 0) for r in big)
        median = counts[len(counts) // 2] if counts else 0
        # עסקאות לאלף תושבים בערי השוק. בלי אוכלוסייה (מסד ישן, עיר שלא
        # מולאה) הציפייה נשארת חציון העסקאות, כמו שהיה.
        rates = sorted(1000.0 * int(r.get("deals") or 0) / int(r["population"])
                       for r in big if int(r.get("population") or 0) > 0)
        median_rate = rates[len(rates) // 2] if rates else 0
        for r in big:
            ctx.count()
            deals = int(r.get("deals") or 0)
            population = int(r.get("population") or 0)
            expected = median
            if population and median_rate:
                expected = min(median, round(population * median_rate / 1000.0))
            if (median >= MARKET_DEALS_THIN_MEDIAN_MIN
                    and expected >= MARKET_DEALS_THIN_EXPECTED_MIN
                    and deals < expected * MARKET_DEALS_THIN_RATIO):
                city = r.get("name") or ""
                yield Finding(
                    area="health", code="market_city_deals_thin", severity="medium",
                    subject="market:%s:city:%s" % (slug, _slug_ascii(city)),
                    title="ב%s (%s) רק %d עסקאות רשמיות, מול כ-%d שצפויות לעיר בגודלה"
                          % (city, label, deals, expected),
                    detail="דוח ה-CMA של כל נכס בעיר נשען על המאגר הזה. עיר שהודבקה "
                           "במלואה מחזיקה עד 1,500 עסקאות (המגבלה של GovMap), ומספר "
                           "נמוך בהרבה הוא כמעט תמיד הדבקה של חיפוש מצומצם - רחוב, "
                           "גוש או שכונה אחת - ולא עיר שאין בה עסקאות.",
                    suggestion="להריץ \"עדכן עסקאות\" לסוכן הדפדפן על העיר (ב-CRM, "
                               "יישובים לעסקאות: לאפס את העדכון האחרון כדי שתחזור לתור), "
                               "בלי סינון לשכונה או לרחוב. ‏docs/settlement-deals.md.",
                    metric=deals, metric_unit="עסקאות",
                    evidence={"market": slug, "city": city, "deals": deals,
                              "market_median": median, "expected": expected,
                              "population": population or None,
                              "hoods": int(r.get("hoods") or 0)},
                )

        for r in rows:
            city = r.get("name") or ""
            deals = int(r.get("deals") or 0)
            unpinned = int(r.get("unpinned") or 0)
            subject_city = "market:%s:city:%s" % (slug, _slug_ascii(city))

            # ---- עסקאות ישנות ----
            # הממצא טוען "העדכון לא רץ", ולכן הוא נבדק מול העדכון עצמו ולא
            # רק מול תאריך העסקה: יישוב שסונכרן בהצלחה לאחרונה והעסקה
            # האחרונה בו ישנה הוא יישוב שאין בו עסקאות חדשות ב-GovMap, לא
            # מאגר שלא עודכן (12.11.2026, 392 ממצאים כאלה). עיר של ממש (500+
            # עסקאות) נשארת ממצא גם אז - שם הסיבה הסבירה היא מקור שמחזיר
            # רשימה ריקה.
            ctx.count()
            days = r.get("last_sold_days")
            synced = r.get("last_ok_sync_days")
            village = deals < MARKET_DEALS_THIN_MEDIAN_MIN
            synced_recently = (village and synced is not None
                               and int(synced) <= MARKET_DEALS_SYNC_OK_DAYS)
            if (deals and days is not None and int(days) > MARKET_DEALS_STALE_DAYS
                    and not synced_recently):
                yield Finding(
                    area="health", code="market_city_deals_stale", severity="low",
                    subject=subject_city,
                    title="העסקה האחרונה במאגר של %s (%s) היא מלפני %d ימים"
                          % (city, label, int(days)),
                    detail="המאגר מתעדכן מסוכן הדפדפן (\"עדכן עסקאות\"). רשות המיסים מפרסמת "
                           "עסקה חודשיים-שלושה אחרי שנסגרה, ולכן פער של יותר מחמישה "
                           "חודשים הוא עדכון שלא רץ - ודוח CMA שמשווה למחירים ישנים. "
                           + ("הסנכרון המוצלח האחרון של היישוב היה לפני %d ימים%s"
                              % (int(synced),
                                 " - ועדיין אין עסקה חדשה: לבדוק שהרשימה שהמקור "
                                 "מחזיר לעיר אינה ריקה." if int(synced) <= MARKET_DEALS_SYNC_OK_DAYS
                                 else ".")
                              if synced is not None
                              else "ליישוב אין אף סנכרון מוצלח."),
                    suggestion="לבדוק ב-CRM, יישובים לעסקאות, את המצב של העיר: שגיאה "
                               "אחרונה, או יישוב כבוי. העדכון אידמפוטנטי: עסקה שכבר "
                               "קיימת מתעדכנת ואינה נכפלת. ‏docs/settlement-deals.md.",
                    metric=int(days), metric_unit="ימים",
                    evidence={"market": slug, "city": city, "deals": deals,
                              "last_sold": str(r.get("last_sold")),
                              "last_ok_sync_days": synced},
                )

            # ---- עסקאות בלי פין ----
            ctx.count()
            if unpinned >= MARKET_UNPINNED_MIN and deals and unpinned / deals >= MARKET_UNPINNED_RATIO:
                yield Finding(
                    area="behavior", code="market_deals_unpinned", severity="low",
                    subject=subject_city,
                    title="‏%d מ-%d העסקאות ב%s (%s) בלי פין - %d%%"
                          % (unpinned, deals, city, label, round(100 * unpinned / deals)),
                    detail="עסקה בלי פין אינה נכנסת לממוצע הרדיוס בדוח ה-CMA. מאז "
                           "20270114091000 היא כן נכנסת להשוואה לפי שכונה - אם יש לה "
                           "שם שכונה שהותאם. לרוב אין לה שם רחוב, רק גוש/חלקה, והחלקה "
                           "גדולה מכדי שמרכזה יהיה פין (govmap:parcel_too_large).",
                    suggestion="לבדוק את geocode_error של העסקאות בעיר. קבוצה באותו "
                               "רחוב שכולה address_not_found היא כמעט תמיד שם רחוב "
                               "(docs/market-deals-official.md). אסור לנחש כתובת.",
                    metric=unpinned, metric_unit="עסקאות",
                    evidence={"market": slug, "city": city, "deals": deals,
                              "unpinned": unpinned},
                )

        # ---- שכונות בלי גבול ----
        ctx.count()
        no_b = [(r.get("name") or "", int(r.get("hoods_no_boundary") or 0))
                for r in rows if int(r.get("hoods_no_boundary") or 0)]
        total_no_b = sum(n for _, n in no_b)
        if total_no_b:
            yield Finding(
                area="behavior", code="market_hoods_no_boundary", severity="low",
                subject="market:%s:hoods" % slug,
                title="‏%d שכונות ב%s בלי גבול" % (total_no_b, label),
                detail="שכונה בלי מצולע מוצגת במפת החיפוש כעיגול, ונכס בה אינו "
                       "משויך אליה אוטומטית מהפין שלו (neighborhood_for_point). גם "
                       "שכבת השכונה בדוח ה-CMA נשענת על השיוך הזה.",
                suggestion="CRM ← ניהול שכונות ← ייבוא מ-GovMap לשוק, ומה שנשאר - "
                           "'סימון על המפה' ליד כל שכונה (docs/regional-pages.md).",
                metric=total_no_b, metric_unit="שכונות",
                evidence={"market": slug, "by_city": dict(no_b)},
            )

    # ---- שמות שכונה בעסקאות שלא הותאמו לשום שכונה ----
    if not ctx.db.has_column("market_deals_official", "neighborhood_ids"):
        return
    unmatched = ctx.db.rows(
        """
        -- market_data:unmatched
        select c.market_slug, o.city, o.neighborhood, count(*) as n
          from public.market_deals_official o
          join public.cities c on c.name_key = public.city_name_key(o.city)
         where c.market_slug is not null
           and coalesce(o.neighborhood, '') <> ''
           and o.neighborhood_ids is null
         group by 1, 2, 3
        having count(*) >= %s
         order by n desc
        """ % int(MARKET_HOOD_ALIAS_MIN)
    ) or []
    per_market: dict[str, list[dict]] = {}
    for r in unmatched:
        per_market.setdefault(r.get("market_slug"), []).append(r)
    for slug, rows in per_market.items():
        ctx.count()
        if slug not in markets:
            continue
        label = markets[slug].get("label") or slug
        total = sum(int(r.get("n") or 0) for r in rows)
        yield Finding(
            area="behavior", code="market_deal_hoods_unmatched", severity="low",
            subject="market:%s:deal_hoods" % slug,
            title="‏%d עסקאות ב%s נושאות שם שכונה שלא הותאם לשום שכונה (%d שמות)"
                  % (total, label, len(rows)),
            detail="השם מגיע ממאגר רשות המיסים, ולפעמים הוא נכתב אחרת מהשכונה אצלנו. "
                   "עסקה כזו אינה נכנסת להשוואה לפי שכונה בדוח ה-CMA. שם שאינו "
                   "ודאי נשאר כאן בכוונה - לא מנחשים; מנהל/ת מכריע/ה.",
            suggestion="כשהזהות ודאית - שורה ב-neighborhood_aliases במיגרציה, והעסקאות "
                       "מתחברות לבד (טריגר). שם שמכסה כמה שכונות - שורה לכל אחת "
                       "עם shared (כמו \"הדר\" בחיפה). כשהשכונה חסרה אצלנו - להוסיף אותה. "
                       "‏docs/market-deals-official.md, 'שכונה לעסקה'.",
            metric=total, metric_unit="עסקאות",
            evidence={"market": slug,
                      "names": [{"city": r.get("city"), "name": r.get("neighborhood"),
                                 "deals": int(r.get("n") or 0)} for r in rows[:15]]},
        )


def _slug_ascii(value: str) -> str:
    """מפתח יציב לשם רחוב בעברית.

    ‏`Finding.key` מנקה אותיות שאינן ASCII, ולכן שני רחובות היו מתכנסים
    לאותו מפתח ודורסים זה את הממצא של זה. ‏hash קצר של השם שומר על
    ההפרדה **ועל היציבות בין הרצות** — `hashlib` ולא `hash()` המובנית,
    שהיא מלוחה מחדש בכל תהליך.
    """
    return hashlib.sha1(value.encode("utf-8")).hexdigest()[:8]


def _agencies_no_city(ctx) -> Iterator[Finding]:
    """משרדים בלי עיר - לא נספרים באף שוק מקומי.

    ‏**למה זה שקט בלי הבדיקה:** באתר הפומבי משרד בלי עיר מופיע בשוק ברירת
    המחדל (market-scope.js), ולכן הוא נראה "בעפולה" ואיש לא שם לב. אבל בסף
    ההדלקה (‏_market_gate) ובפאנל השווקים הוא נספר רק לפי העיר, ושוק נראה עם
    פחות משרדים ממה שיש לו. ומשרד מנתניה בלי עיר מופיע באתר של עפולה.

    עד 27.9.2026 כל משרד נולד כך (שני מסלולי הפתיחה לא שאלו על עיר), וחמישה
    משרדים מעפולה ישבו בלי עיר. מאז הטופס שואל, והנכס הראשון משלים
    (20270115101000) - ולכן ממצא כאן הוא משרד שחמק משתי השכבות.

    ‏**מ-21.12.2026 הטופס כבר לא שואל על כתובת** (docs/onboarding-redesign.md),
    וכל משרד חדש נולד בלי עיר עד הנכס הראשון - זה המצב התקין, לא תקלה. לכן
    נספר רק משרד שיש לו נכס ועדיין אין לו עיר: שם השכבה של הנכס הראשון נכשלה.
    משרד בלי נכס הוא שאלה של משפך ההצטרפות, לא של חלוקת השווקים.
    """
    if not ctx.db.has_table("agencies"):
        return
    ctx.count()
    rows = ctx.db.rows(
        """
        select a.name, a.created_at::date::text as joined,
               (select count(*) from public.properties p where p.agency_id = a.id) as props
          from public.agencies a
         where a.city_id is null
           and exists (select 1 from public.properties p where p.agency_id = a.id)
         order by a.created_at
        """
    ) or []
    if not rows:
        return
    names = [str(r.get("name") or "") for r in rows]
    yield Finding(
        area="behavior", code="agency_no_city", severity="medium",
        subject="agencies_no_city",
        title="‏%d משרדים בלי עיר - לא נספרים באף שוק מקומי" % len(rows),
        detail="באתר הם מופיעים בשוק ברירת המחדל, גם אם הם באזור אחר, "
               "ובספירת השווקים (סף ההדלקה, פאנל השווקים ב-CRM) הם חסרים. "
               "המשרדים: " + ", ".join(names[:10]) + ("…" if len(names) > 10 else ""),
        suggestion="כתובת בהגדרות המשרד ממלאת את העיר (טריגר agencies_set_city_id). "
                   "משרד שנפתח לפני החלוקה לשווקים הוא מעפולה. ‏docs/regional-pages.md, "
                   "'משרד בלי עיר'.",
        metric=len(rows), metric_unit="משרדים",
        evidence={"agencies": [{"name": r.get("name"), "joined": r.get("joined"),
                                "props": int(r.get("props") or 0)} for r in rows[:20]]},
    )


def _neighborhood_pins(ctx) -> Iterator[Finding]:
    """נכס פעיל עם סיכה מדויקת שנשאר בלי שכונה - ולמה.

    ‏**למה זה שקט בלי הבדיקה:** `neighborhood_for_city_point` מחזירה שכונה רק
    כשהנקודה נמצאת בפוליגון **אחד**, ובכל מקרה אחר היא מחזירה null. הנכס
    נראה תקין, הדף נטען, ופשוט אינו מופיע בחיפוש לפי שכונה ובדף השכונה.
    בעפולה 22 פוליגונים חפפו עד 90% (כפילויות ופוליגונים מפורטים שנוספו
    ליד הישנים), ו-6 מ-7 הנכסים המדויקים נשארו בלי שכונה (20280124090000).

    שלוש סיבות, וכל אחת עם תיקון אחר, ולכן שלושה ממצאים:
    חפיפה (נתוני הפוליגונים), מחוץ לכולם (פער בגבול), ועיר בלי פוליגונים
    (חסרה כיסוי). הבדיקה על נכסים אמיתיים ולא על כל זוגות הפוליגונים:
    בלי PostGIS החישוב הכולל עובר את 60 השניות.

    ‏**שם העיר הוא של העיר שהפוליגונים שלה נספרו** (`cities.name` לפי
    `city_id`), ולא הטקסט החופשי שבנכס: בסריקה הראשונה (8.12.2026) הממצא
    שלח להוסיף פוליגונים ל"אזור השרון" ול"צומת כנות", שאינן ערים - הנכסים
    משויכים לנתניה ולגדרה. הטקסט נשמר ב-`listed_as` כשהוא שונה, כי נכס
    שמשויך לעיר הלא נכונה נראה בדיוק כמו סיכה מחוץ לכל הפוליגונים.
    ו"עיר בלי פוליגונים" נספר בערים: אותה כותרת אמרה "11 ערים" על 11 נכסים
    בארבע ערים.
    """
    if not (ctx.db.has_table("properties") and ctx.db.has_table("neighborhoods")):
        return
    ctx.count()
    rows = ctx.db.rows(
        """
        with p as (
          select id, city, city_id, lat, lng,
                 (select ci.name from public.cities ci where ci.id = properties.city_id) as city_name
            from public.properties
           where status = 'active' and neighborhood_id is null
             and lat is not null and lng is not null
             and public.location_pin_is_exact(location_precision)
             -- חפיפה שהכלל "אזור תעשייה גובר" פותר אינה ממצא
             and public.neighborhood_for_city_point(city_id, city, lat, lng) is null),
        c as (
          select p.id, coalesce(p.city_name, p.city) as city, p.city as city_text,
                 (select count(*) from public.neighborhoods n
                   where (case when p.city_id is not null then n.city_id = p.city_id
                                else n.city = p.city end)
                     and n.boundary is not null
                     and not coalesce(n.is_planned, false)) as polys,
                 (select array_agg(n.name order by n.name) from public.neighborhoods n
                   where (case when p.city_id is not null then n.city_id = p.city_id
                                else n.city = p.city end)
                     and n.boundary is not null
                     and not coalesce(n.is_planned, false)
                     and public.point_in_ring(n.boundary, p.lat, p.lng)) as inside
            from p)
        select id::text, city, city_text, polys::int as polys,
               coalesce(array_length(inside, 1), 0) as k, inside
          from c
        """
    ) or []
    if not rows:
        return

    def pick(pred):
        return [r for r in rows if pred(r)]

    groups = (
        ("neighborhood_pin_overlap", "medium", "neighborhood_pin_overlap",
         pick(lambda r: int(r.get("k") or 0) > 1),
         "נכסים עם סיכה מדויקת בתוך כמה פוליגונים של שכונות",
         "הנקודה בכמה שכונות בבת אחת, ולכן אין שיוך אוטומטי. כמעט תמיד כפילות או "
         "פוליגון מפורט שנוסף ליד הישן.",
         "לאחד או לחתוך את הפוליגונים החופפים (מדגם הנקודות בשמות ב-evidence). "
         "‏docs/neighborhood-pages.md, 'פוליגונים חופפים'."),
        ("neighborhood_pin_outside", "low", "neighborhood_pin_outside",
         pick(lambda r: int(r.get("polys") or 0) > 0 and int(r.get("k") or 0) == 0),
         "נכסים עם סיכה מדויקת מחוץ לכל פוליגוני השכונות של העיר",
         "לעיר יש פוליגונים אבל הנקודה אינה בהם, בדרך כלל פער בגבול העיר, "
         "סיכה שזזה, או נכס שמשויך לעיר אחרת מזו שהוא נמצא בה.",
         "לבדוק את הסיכה ואת העיר בנכס (‏listed_as ב-evidence הוא העיר כפי שנכתבה "
         "במודעה, כשהיא שונה מהעיר המשויכת). אם שתיהן נכונות - להרחיב את "
         "הפוליגון הקרוב."),
        ("neighborhood_pin_no_polygons", "low", "neighborhood_pin_no_polygons",
         pick(lambda r: int(r.get("polys") or 0) == 0),
         "ערים עם נכסים מדויקים ובלי פוליגוני שכונות",
         "אין לעיר גבולות שכונות, ולכן אף נכס בה לא ישויך לשכונה.",
         "להוסיף גבולות שכונות לעיר, או להשאיר אם אין בה חלוקה לשכונות."),
    )
    for code, severity, subject, group, title, detail, suggestion in groups:
        if not group:
            continue
        cities = sorted({str(r.get("city") or "") for r in group})
        # "עיר בלי פוליגונים" נסגר עיר-עיר, ולכן נספר בערים ולא בנכסים שבהן
        by_city = code == "neighborhood_pin_no_polygons"
        count = len(cities) if by_city else len(group)
        if by_city:
            detail += " ‏%d נכסים." % len(group)
        yield Finding(
            area="behavior", code=code, severity=severity, subject=subject,
            title="‏%d %s" % (count, title),
            detail=detail + " ערים: " + ", ".join(cities[:8]) + ("…" if len(cities) > 8 else ""),
            suggestion=suggestion,
            metric=count, metric_unit="ערים" if by_city else "נכסים",
            evidence={"properties": [_pin_evidence(r) for r in group[:20]]},
        )


def _pin_evidence(r: dict) -> dict:
    """שורת ראיה לנכס. `listed_as` רק כשהעיר שבמודעה אינה העיר המשויכת."""
    out = {"id": r.get("id"), "city": r.get("city"), "inside": r.get("inside")}
    text = str(r.get("city_text") or "").strip()
    if text and text != str(r.get("city") or "").strip():
        out["listed_as"] = text
    return out


# ‏התמונה השמורה מתעדכנת כל שעה (בדקה 17); שלוש שעות = שני סבבים שהוחמצו,
# ולא סבב אחד שרץ באיחור או תפס את הטעינה הראשונה של שוק חדש.
MARKET_SNAPSHOT_STALE_HOURS = 3


def _market_snapshots(ctx) -> Iterator[Finding]:
    """פאנל "שווקים מקומיים" מציג את market_snapshots - ומה אם היא נעצרה.

    ‏**למה זה שקט בלי הבדיקה:** הפאנל מציג את התמונה השמורה עם השעה שלה,
    ולכן גם תמונה בת שבוע נראית תקינה לגמרי. עד 20270629090000 הוא חישב
    בכל טעינה, וכשהחישוב עבר את 8 השניות של authenticated המסך היה ריק -
    גלוי, אבל גם שבור. עכשיו הוא אף פעם לא ריק, ולכן מי שאומר שהנתונים
    נעצרו הוא הממצא הזה.

    שני מקרים: הרענון השעתי לא רץ (pg_cron כבוי, הפונקציה נכשלה כולה), או
    שהוא רץ ונכשל על שוק מסוים - ‏last_error אחרי computed_at.
    """
    if not ctx.db.has_table("market_snapshots"):
        return
    ctx.count()
    rows = ctx.db.rows(
        """
        select market_slug,
               extract(epoch from now() - computed_at) / 3600.0 as age_hours,
               last_error,
               (last_error_at is not null
                and (computed_at is null or last_error_at > computed_at)) as failing
          from public.market_snapshots
         order by market_slug
        """
    ) or []
    if not rows:
        return
    failing = [r for r in rows if r.get("failing")]
    if failing:
        slugs = [str(r.get("market_slug")) for r in failing]
        yield Finding(
            area="behavior", code="market_snapshot_error", severity="medium",
            subject="market_snapshots",
            title="‏%d שווקים שהרענון השעתי שלהם נכשל" % len(failing),
            detail="פאנל השווקים מציג להם את הנתונים מהחישוב האחרון שהצליח. "
                   "השווקים: " + ", ".join(slugs[:10]) + ("…" if len(slugs) > 10 else "")
                   + ". השגיאה: " + str(failing[0].get("last_error") or "")[:200],
            suggestion="market_snapshots_refresh() רושמת את השגיאה ב-last_error. "
                       "‏explain analyze על _platform_market_report_core(<השוק>). "
                       "‏docs/regional-pages.md, 'התמונה השמורה'.",
            metric=len(failing), metric_unit="שווקים",
            evidence={"markets": [{"slug": r.get("market_slug"),
                                   "error": str(r.get("last_error") or "")[:200]}
                                  for r in failing[:20]]},
        )
    ages = [float(r["age_hours"]) for r in rows if r.get("age_hours") is not None]
    oldest = max(ages) if ages else None
    if oldest is not None and oldest > MARKET_SNAPSHOT_STALE_HOURS:
        yield Finding(
            area="behavior", code="market_snapshot_stale", severity="medium",
            subject="market_snapshots",
            title="תמונת השווקים לא התעדכנה %d שעות" % int(oldest),
            detail="הרענון רץ כל שעה. פאנל השווקים מציג את מה שנשמר עם השעה שלו, "
                   "ולכן נתונים ישנים נראים בו תקינים.",
            suggestion="לבדוק ב-cron.job_run_details את market-snapshots-refresh. "
                       "‏docs/regional-pages.md, 'התמונה השמורה'.",
            metric=round(oldest, 1), metric_unit="שעות",
            evidence={"oldest_hours": round(oldest, 1)},
        )
