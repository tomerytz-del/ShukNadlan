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

const SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
const FETCH_TIMEOUT_MS = 900;
const OWN_IMAGES = SUPABASE_URL + "/storage/v1/object/public/";

/* כל פרמטר שמשנה איזה כרטיס ראשון (‏readUrl ב-assets/swipe.js). utm ו-fbclid
   לא כאן: הם לא משנים את ה-HTML, ולכן גם לא פותחים עותק נפרד במטמון. */
export const FILTER_PARAMS = [
  "deal", "cdeal", "area", "rooms", "budget", "pmin", "pmax", "type", "photos",
  "fair", "sort", "view", "hf", "pid", "region", "beta", "debug",
];
const VARY = "query=" + FILTER_PARAMS.join("|");

const COLS = "id,price,price_unit,title,rooms,size_sqm,floor,city,street,address,house_number,property_type," +
  "deal_type,category,price_includes_vat,created_at,images,sales_area,neighborhoods(name,is_planned)";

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
  sales_area?: string | null;
  neighborhoods?: { name?: string | null; is_planned?: boolean | null } | null;
};

/* ---------- הטקסט של הכרטיס ----------
   אותן נוסחאות כמו ב-assets/swipe.js (אותם שמות), אחרת הטקסט מתחלף מול העיניים
   כשהכרטיס המלא מגיע. ‏scripts/swipe_first_test.ts מריץ את שתיהן על אותן שורות. */
function isComm(p: Row): boolean { return p.category === "commercial"; }
export function fmtPrice(p: Row): string {
  const n = Number(p.price);
  if (!isFinite(n) || n <= 0) return "לפי בקשה";
  const unit = p.price_unit || (p.deal_type === "rent" ? "month" : "total");
  let s = "₪" + n.toLocaleString("he-IL");
  if (unit === "sqm") s += p.deal_type === "rent" ? " למ״ר לחודש" : " למ״ר";
  else if (unit === "month") s += " לחודש";
  if (isComm(p) && p.price_includes_vat !== true) s += " + מע״מ";
  return s;
}
function maskHouse(text: unknown, house: unknown): string {
  const t = String(text || "");
  const hn = String(house == null ? "" : house).trim();
  if (!t || !hn) return t;
  const re = new RegExp("(^|[^\\d])" + hn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?!\\d)", "g");
  return t.replace(re, "$1").replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/^[\s,·-]+|[\s,·-]+$/g, "").trim();
}
function street(p: Row): string { return maskHouse(p.street || p.address || "", p.house_number).replace(/^רחוב\s+/, ""); }
function hood(p: Row): string {
  const n = p.neighborhoods;
  if (n && n.is_planned) return p.sales_area || "";
  return (n && n.name) || p.sales_area || "";
}
export function where(p: Row): string {
  const h = hood(p);
  return [street(p), h && h !== p.city ? h : "", p.city].filter(Boolean).join(", ");
}
export function area(p: Row): string {
  const h = hood(p);
  return [h && h !== p.city ? h : "", p.city].filter(Boolean).join(", ");
}
export function title(p: Row): string { return maskHouse(p.title || "", p.house_number) || p.property_type || "נכס"; }
function rooms(p: Row): string {
  const r = Number(p.rooms);
  return isFinite(r) && r > 0 ? String(Number(r.toFixed(1))) : "";
}
function facts(p: Row): string {
  return [
    rooms(p) ? rooms(p) + " חד׳" : "",
    p.size_sqm ? p.size_sqm + " מ״ר" : "",
    p.floor != null && p.floor !== "" ? "קומה " + p.floor : "",
  ].filter(Boolean).join(" · ");
}

/* מה שהדפדפן מקבל. ‏fresh: מהנכסים האחרונים שעלו - נבחר רק למי שחוזר/ת ולא
   ראה/תה אותו (‏R8: קודם חדשים). בלי מספר בית: הוא מוסתר גם בכרטיס. */
export type Card = {
  id: string; ph: string[]; n: number; price: string; area: string; facts: string; title: string;
  where: string; type: string; deal: string; tag: string; at: number; fresh: boolean;
};
export function toCard(p: Row, fresh: boolean): Card | null {
  const images = Array.isArray(p.images) ? p.images.filter((u) => typeof u === "string" && /^https?:\/\//i.test(u.trim())) as string[] : [];
  if (!p.id || !images.length || !images[0].startsWith(OWN_IMAGES)) return null;
  const comm = isComm(p);
  return {
    id: String(p.id), ph: images.slice(0, 4), n: images.length,
    price: fmtPrice(p), area: area(p), facts: facts(p), title: title(p), where: where(p),
    type: p.property_type || "", deal: comm ? "commercial" : p.deal_type || "",
    tag: comm ? "מסחרי" : p.deal_type === "rent" ? "להשכרה" : "למכירה",
    at: Date.parse(p.created_at || "") || 0, fresh,
  };
}

/* ---------- השאילתות ---------- */
async function query(extra: string, signal: AbortSignal): Promise<Row[] | undefined> {
  /* בלי סרטון (הרילס הוא שקופית משלו) ובלי היריד (תגית שתלויה בשעה) */
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/properties?select=${COLS}&status=eq.active&images=neq.%7B%7D&video_url=is.null` +
      `&open_house=not.is.true&${cityFilter()}&${extra}`,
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

async function candidates(signal: AbortSignal): Promise<Card[] | undefined> {
  const [promoted, mixed, sale, fresh] = await Promise.all([
    query("is_promoted=is.true&order=listed_at.desc&limit=8", signal),
    query(`id=gte.${pivot()}&order=id&limit=6`, signal),
    /* ממודעה ממומנת הסינון הוא מגורים למכירה, וצריך שיהיו כאלה בין המועמדים */
    query(`id=gte.${pivot()}&category=neq.commercial&deal_type=eq.sale&order=id&limit=4`, signal),
    query("order=created_at.desc&limit=3", signal),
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
  /* מקודמים קודם לכל השאר גם בחפיסה עצמה, ולכן כשיש כאלה - רק הם */
  add(promoted.length ? promoted : [...mixed, ...sale], false);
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
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    headers.set("Netlify-Vary", VARY);
    if (!out) {
      headers.set("Netlify-CDN-Cache-Control", "no-store");
      return new Response(html, { status: 200, headers });
    }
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
