/* ============================================================================
   איזו כתובת מותרת באינדקס - אותו כלל לדף ול-sitemap
   ----------------------------------------------------------------------------
   שכונה ועסקאות לפי יישוב נשארות 200 לגולש/ת גם כשאין מה לאנדקס. הכלל כאן
   הוא רק ה-noindex וההשמטה מה-sitemap, והוא אחד לשניהם:

     · אפס מודעות פעילות - לא לאינדקס, אלא אם לשכונה יש תיאור מאושר
       או מדריך שכונה מפורסם. יישוב נמדד במודעות הפעילות בעיר.
     · עיר שאינה בשוק חי (‏assets/markets.js, ‏live) - לא לאינדקס.
     · יישוב עם פחות מ-5 עסקאות בחלון שהדף עצמו מציג - לא לאינדקס.
       זה הסף שהיה, והוא נשאר.
     · דף נחיתה (‏/haifa/בתים-פרטיים, ‏/haifa/מתווכים) של שוק שאינו חי -
       לא לאינדקס, גם כשיש בו מודעות.

   כשל מסד אינו החלטה. הקורא לא קורא לכאן כשהמספר לא ידוע.
   ========================================================================== */

import { registry } from "./markets.ts";

export const THIN_DEALS = 5;

/* null = קובץ השווקים לא נטען. אז לא מחליטים "מחוץ לאזור" על כולם. */
export function liveMarketSlugs(): Set<string> | null {
  const reg = registry();
  if (!reg) return null;
  const live = new Set<string>();
  for (const market of reg.list) {
    if (market.live && market.slug) live.add(market.slug);
  }
  return live;
}

/* ‏דף נחיתה /{city}/{סוג} ו-/{city}/מתווכים: רק בשוק חי. המלאי נבדק בדף
   עצמו (רשימה ריקה = noindex) וב-sitemap (‏landingMatches). */
export function landingIndexable(
  marketSlug: string | null | undefined,
  live: Set<string> | null,
): boolean {
  if (!live) return true;
  const slug = String(marketSlug || "").trim();
  return slug.length > 0 && live.has(slug);
}

/* תוכן ממשי: תיאור מאושר עם פסקת פתיחה, מדריך שפורסם, או הדגל
   שהמסד כבר חישב (‏content). דף בלי אף אחד מאלה נשאר דל. */
export function neighborhoodHasContent(input: {
  content?: unknown;
  about?: unknown;
  guide?: unknown;
} | null | undefined): boolean {
  if (!input || typeof input !== "object") return false;
  if (input.content === true) return true;
  const about = input.about;
  if (about && typeof about === "object" && !Array.isArray(about)) {
    const intro = String((about as { intro?: unknown }).intro || "").trim();
    if (intro) return true;
  }
  const guide = input.guide;
  if (guide && typeof guide === "object" && !Array.isArray(guide)) {
    if (String((guide as { slug?: unknown }).slug || "").trim()) return true;
  }
  return false;
}

export function neighborhoodIndexable(
  propsActive: number,
  marketSlug: string | null | undefined,
  live: Set<string> | null,
  content = false,
): boolean {
  if (!(Number(propsActive) > 0) && !content) return false;
  if (!live) return true;
  const slug = String(marketSlug || "").trim();
  return slug.length > 0 && live.has(slug);
}

export function settlementIndexable(
  deals: number,
  activeListings: number,
  marketSlug: string | null | undefined,
  live: Set<string> | null,
): boolean {
  if (!(Number(deals) >= THIN_DEALS)) return false;
  if (!(Number(activeListings) > 0)) return false;
  if (!live) return true;
  const slug = String(marketSlug || "").trim();
  return slug.length > 0 && live.has(slug);
}
