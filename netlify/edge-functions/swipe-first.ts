/* ============================================================================
   ‏/swipe: מועמדים לכרטיס הראשון, בתוך ה-HTML הראשון
   ----------------------------------------------------------------------------
   בלי זה הכרטיס הראשון חיכה לשלושה סבבים בטור: ה-HTML, ‏swipe.js, ורשימת
   הנכסים מהמסד. כאן הדף מגיע עם כמה נכסים, ו-assets/swipe-first.js בוחר מהם
   אחד שהגולש/ת עוד לא ראה/תה, מתחיל את התמונה מיד ומצייר אותו. ‏swipe.js
   מאמץ אותו כשהרשימה המלאה מגיעה.

   כמה מועמדים ולא אחד: התשובה נשמרת ב-CDN לכולם, ומה שכבר נראה או נשמר ידוע
   רק לדפדפן.

   רק /swipe בלי סינון. כל יציאה בלי מילוי (סינון, כשל, רשימה ריקה) מגישה את
   הדף הסטטי כמו שהוא, עם no-store - והדף עובד כמו לפני הקובץ הזה.
   ‏docs/swipe-mode.md, "הכרטיס הראשון מהשרת".
   ========================================================================== */

import type { Config, Context } from "https://edge.netlify.com/v1/index.ts";
import { cityFilter } from "./lib/default-cities.ts";
import "../../assets/swipe-card.js";

const SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
const FETCH_TIMEOUT_MS = 900;
const OWN_IMAGES = SUPABASE_URL + "/storage/v1/object/public/";

/* הטקסט של הכרטיס ופרמטרי הסינון: אותו קובץ שהדפדפן מריץ */
type Shared = {
  PARAMS: string[];
  residential: (p: Row) => boolean;
} & Record<"fmtPrice" | "area" | "facts" | "title" | "where" | "tag", (p: Row) => string>;
const shared = (globalThis as unknown as { SwipeCard: Shared }).SwipeCard;

/* כל פרמטר שמשנה איזה כרטיס ראשון. utm ו-fbclid לא כאן: הם לא משנים את
   ה-HTML, ולכן גם לא פותחים עותק נפרד במטמון. */
export const FILTER_PARAMS = [...shared.PARAMS, "region", "beta", "debug", "seqdebug", "advice"];
const VARY = "query=" + FILTER_PARAMS.join("|");

const COLS = "id,price,price_unit,title,rooms,size_sqm,floor,city,street,address,house_number,property_type," +
  "deal_type,category,price_includes_vat,created_at,images,sales_area,video_url,open_house,neighborhoods(name,is_planned)";

export type Row = {
  id?: string;
  price?: unknown;
  price_unit?: string | null;
  title?: string | null;
  rooms?: unknown;
  size_sqm?: unknown;
  floor?: unknown;
  city?: string | null;
  street?: string | null;
  address?: string | null;
  house_number?: unknown;
  property_type?: string | null;
  deal_type?: string | null;
  category?: string | null;
  price_includes_vat?: boolean | null;
  created_at?: string | null;
  images?: unknown;
  video_url?: string | null;
  open_house?: boolean | null;
  sales_area?: string | null;
  neighborhoods?: { name?: string | null; is_planned?: boolean | null } | null;
};

/* מה שהדפדפן מקבל. ‏fresh: מהנכסים האחרונים שעלו - נבחר רק למי שחוזר/ת ולא
   ראה/תה אותו (‏R8: קודם חדשים). בלי מספר בית: הוא מוסתר גם בכרטיס. */
export type Card = {
  id: string; ph: string[]; n: number; price: string; area: string; facts: string; title: string;
  where: string; type: string; deal: string; res: boolean; tag: string; at: number; fresh: boolean;
};
export function toCard(p: Row, fresh: boolean): Card | null {
  const images = Array.isArray(p.images) ? p.images.filter((u) => typeof u === "string" && /^https?:\/\//i.test(u.trim())) as string[] : [];
  /* שלוש תמונות להקשות שלפני swipe.js, ורק הרצופות מהאחסון שלנו: הסדר זהה לזה שבכרטיס המלא */
  const foreign = images.findIndex((u) => !u.startsWith(OWN_IMAGES));
  const ph = images.slice(0, foreign < 0 ? 3 : Math.min(foreign, 3));
  if (!p.id || !ph.length) return null;
  return {
    id: String(p.id), ph, n: images.length,
    price: shared.fmtPrice(p), area: shared.area(p), facts: shared.facts(p), title: shared.title(p), where: shared.where(p),
    type: p.property_type || "", deal: p.deal_type || "", res: shared.residential(p), tag: shared.tag(p),
    at: Date.parse(p.created_at || "") || 0, fresh,
  };
}

/* ---------- השאילתות ---------- */
async function query(extra: string, signal: AbortSignal): Promise<Row[] | undefined> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/properties?select=${COLS}&status=eq.active&images=neq.%7B%7D` +
      `&${cityFilter()}&${extra}`,
    { headers: { apikey: SUPABASE_ANON_KEY, Accept: "application/json" }, signal, cache: "manual" },
  );
  if (!res.ok) return undefined;
  const data = await res.json();
  return Array.isArray(data) ? data as Row[] : undefined;
}

/* נקודה אקראית ברצף המזהים: מדגם אחר בכל רענון של המטמון, בלי להוריד את כל
   הרשימה. עד 0xe0, כדי שיישארו שורות אחריה. */
function pivot(): string {
  return Math.floor(Math.random() * 0xe0).toString(16).padStart(2, "0") + "000000-0000-0000-0000-000000000000";
}

/* בלי סרטון (הרילס הוא שקופית משלו) ובלי היריד (תגית שתלויה בשעה) */
const PLAIN = "&video_url=is.null&open_house=not.is.true";

async function candidates(signal: AbortSignal): Promise<Card[] | undefined> {
  const [promoted, mixed, sale, fresh] = await Promise.all([
    query("is_promoted=is.true&order=listed_at.desc&limit=8", signal),
    query(`id=gte.${pivot()}&order=id&limit=6${PLAIN}`, signal),
    /* ממודעה ממומנת הסינון הוא מגורים למכירה, וצריך שיהיו כאלה בין המועמדים */
    query(`id=gte.${pivot()}&category=neq.commercial&deal_type=eq.sale&order=id&limit=4${PLAIN}`, signal),
    query(`order=created_at.desc&limit=3${PLAIN}`, signal),
  ]);
  if (!promoted || !mixed || !sale || !fresh) return undefined;
  const seen = new Set<string>();
  const out: Card[] = [];
  const add = (rows: Row[], isFresh: boolean) => {
    for (const row of rows) {
      const card = toCard(row, isFresh);
      if (!card || seen.has(card.id)) continue;
      seen.add(card.id);
      out.push(card);
    }
  };
  /* מקודמים קודם לכל השאר גם בחפיסה עצמה, ולכן כשיש כאלה - רק הם. מקודם עם סרטון או ביריד
     לא מוצג מכאן, אבל גם אז אף נכס רגיל לא תופס את מקומו */
  add(promoted.length ? promoted.filter((p) => !p.video_url && !p.open_house) : [...mixed, ...sale], false);
  add(fresh, true);
  return out;
}

export function inject(html: string, cards: Card[]): string | null {
  const at = /<meta charset="UTF-8">/i;
  if (!cards.length || !at.test(html)) return null;
  const json = JSON.stringify(cards).replace(/</g, "\\u003c");
  return html.replace(at, (m) => `${m}\n<script type="application/json" id="swFirstData">${json}</script>`);
}

function noStore(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set("Netlify-Vary", VARY);
  headers.set("Netlify-CDN-Cache-Control", "no-store");
  headers.delete("content-length");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default async function handler(request: Request, context: Context) {
  const params = new URL(request.url).searchParams;
  if (request.method !== "GET" || FILTER_PARAMS.some((k) => params.has(k))) return noStore(await context.next());

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  const cardsP = candidates(ctrl.signal).catch(() => undefined);
  try {
    const res = await context.next();
    if (res.status !== 200 || !(res.headers.get("content-type") || "").includes("text/html")) return noStore(res);
    const cards = await cardsP;
    if (!cards || !cards.length) return noStore(res);
    const html = await res.text();
    const out = inject(html, cards);
    if (!out) return noStore(new Response(html, res));
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    headers.set("Netlify-Vary", VARY);
    /* ה-ETag הוא של הקובץ הסטטי: אימות מולו היה מחזיר 304, והדפדפן היה נשאר עם
       אותם מועמדים ישנים עד הדיפלוי הבא */
    headers.delete("etag");
    headers.delete("last-modified");
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    /* שתי דקות, כדי שהמדגם יתחלף; עד שעה מגישים את הישן בזמן שהחדש נבנה.
       נכס שירד בינתיים מתחלף בדפדפן כשהרשימה מגיעה */
    headers.set("Netlify-CDN-Cache-Control", "public, s-maxage=120, stale-while-revalidate=3600");
    return new Response(out, { status: 200, headers });
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
}

export const config: Config = { cache: "manual", path: ["/swipe"] };
