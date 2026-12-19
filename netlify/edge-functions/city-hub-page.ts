/* ============================================================================
   דף העיר
   ----------------------------------------------------------------------------
   afula.html הוא המעטפת. Netlify מגיש אותה ב-/afula (בלי rewrite של
   /afula/*, כדי לא לבלוע את /afula/מתווכים). טבריה: /tiberias הוא דף
   השוק, ולכן דף העיר הוא /n/tiberias, ו-_redirects מגיש את אותה מעטפת
   (לפני /n/*, כדי לא ליפול לדף השכונה). הפונקציה ממלאת בשרת, כמו
   silo-page.ts.

   canonical מהכתובת, לפני הקריאה למסד. כשל בשליפת המודעות (timeout,
   !ok, זריקה, גוף שאינו מערך) מגיש את הדף המלא האחרון ב-200 אם נשמר.
   בלי עותק הוא 503 בלי noindex, עם Retry-After ושתי כותרות no-store.
   שליפה משנית שנכשלת (שכונות, עסקאות, מדריכים, משרדים) משמיטה את הבלוק
   או משאירה רק את הכפתור. אין noindex: זה ראש הסילו, גם כשרשימת המודעות ריקה.

   הסקיל seo-edge: סטטוס בכשל (1), מילוי ה-HTML הראשון ב-#hubBody (2),
   שורה סטטית ב-sitemap ולא בלוק שנשמט (3), ותמונת הכרטיס הראשון ב-HTML
   עם preload (5). docs/afula-hub.md.
   ========================================================================== */

import type { Config, Context } from "https://edge.netlify.com/v1/index.ts";
import "../../assets/listing-media.js";
import "../../assets/markets.js";
import "../../assets/broker-areas.js";
import "../../assets/city-hub-render.js";
import { applyMarketCopy } from "./lib/market-copy.ts";
import { marketHint, registry } from "./lib/markets.ts";
import { lastGoodKey, recall, remember, waitUntilOf } from "./lib/last-good.ts";

const SITE = "https://shuknadlan.co.il";
const ANON = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
const FETCH_TIMEOUT_MS = 4000;

type Spec = {
  key: string;
  url: string;
  shape: "array" | "object";
  method?: string;
  body?: string;
  count?: boolean;
};

type Hub = {
  path: string;
  city: string;
  marketSlug: string;
  home: string;
  saleHref: string;
  rentHref: string;
  h1: string;
  title: string;
  description: string;
  requests: () => Spec[];
  taken: (spec: Spec, ok: boolean, body: unknown, contentRange: string) => unknown;
  model: (raw: Record<string, unknown>) => Record<string, unknown> | null;
  statsText: (data: Record<string, unknown>) => string;
  render: (data: Record<string, unknown>) => string;
  jsonLd: (data: Record<string, unknown>, site: string) => string;
  preload: (data: Record<string, unknown>) => string;
};

type HubApi = {
  forPath: (pathname: string) => Hub | null;
  knownPath?: (pathname: string) => boolean;
};

function api(): HubApi | null {
  return (globalThis as unknown as { ShukCityHub?: HubApi }).ShukCityHub || null;
}

export function normalizeHubPath(pathname: string): string {
  let path = pathname;
  try { path = decodeURIComponent(path); } catch { /* נשאר */ }
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path;
}

function hubFor(pathname: string): Hub | null {
  const lib = api();
  return lib ? lib.forPath(normalizeHubPath(pathname)) : null;
}

function authHeaders(spec: Spec): HeadersInit {
  const headers: Record<string, string> = {
    apikey: ANON,
    Authorization: `Bearer ${ANON}`,
    Accept: "application/json",
  };
  if (spec.count) headers.Prefer = "count=exact";
  if (spec.method === "POST") headers["Content-Type"] = "application/json";
  return headers;
}

async function one(spec: Spec, taken: Hub["taken"]): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(spec.url, {
      method: spec.method || "GET",
      headers: authHeaders(spec),
      body: spec.body,
      signal: ctrl.signal,
    });
    if (!res.ok) return taken(spec, false, null, "");
    const body = await res.json();
    return taken(spec, true, body, res.headers.get("content-range") || "");
  } catch {
    return taken(spec, false, null, "");
  } finally {
    clearTimeout(timer);
  }
}

function attr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function text(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function isHub(pathname: string): boolean {
  return hubFor(pathname) !== null;
}

export function withUrl(html: string, H: Hub): string {
  const url = SITE + H.path;
  return html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${text(H.title)}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(H.title)}${b}`)
    .replace(/(<meta property="og:description" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(H.description)}${b}`)
    .replace(/(<meta name="description" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(H.description)}${b}`)
    .replace(/(<meta property="og:url" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(url)}${b}`)
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, "")
    .replace(/<\/head>/i, () => `<link rel="canonical" href="${attr(url)}">\n</head>`);
}

/* כותרת, פירור ושם השוק לפני הקריאה למסד, כדי ש-503 לא יישאר על עפולה.
   /afula לא עובר ב-applyMarketCopy: הטקסט הקבוע שלו נשאר כמו בקובץ. */
export function paintShell(html: string, H: Hub): string {
  let out = html
    .replace(/(<h1 id="hubH1">)[\s\S]*?(<\/h1>)/, (_m, a, b) => `${a}${text(H.h1)}${b}`)
    .replace(/(<li aria-current="page"><span>)[\s\S]*?(<\/span><\/li>)/, (_m, a, b) => `${a}${text(H.city)}${b}`);
  if (H.marketSlug) {
    const market = registry()?.bySlug(H.marketSlug);
    if (market) out = applyMarketCopy(out, market);
    const hint = marketHint(H.path, H.marketSlug);
    const anchor = /<script\s+[^>]*src="assets\/markets\.js"[^>]*><\/script>/i;
    if (hint && anchor.test(out) && !out.includes("window.SHUK_MARKET")) {
      out = out.replace(anchor, (tag) => `${hint}${tag}`);
    }
    /* מעטפת /afula עדיין מצביעה ל-/agency-signup. שאר הדפים הציבוריים
       מצביעים ל-/for-brokers. /afula עצמו לא עובר כאן. */
    out = out.replace(/href="\/agency-signup"/g, 'href="/for-brokers"');
    if (market?.ogImage) {
      const img = SITE + market.ogImage;
      out = out.replace(/(<meta property="og:image" content=")[^"]*(")/, (_m, a, b) => `${a}${attr(img)}${b}`);
    }
    if (H.home) out = pointHome(out, H.home, H.saleHref || `${H.home}#allProps-sale`, H.rentHref || `${H.home}#allProps-rent`);
    /* הצ'יפים בשורה אחת חלים רק על המחלקה הזו. /afula לא מקבל אותה. */
    out = out.replace(/<body class="land-page hub-page">/, '<body class="land-page hub-page hub-market">');
  }
  return out;
}

/* הלוגו, "דף הבית" והפוטר של המעטפת מצביעים ל-/. בשוק אחר הם מצביעים
   לדף השוק. למכירה: דף נחיתה חי אם יש. להשכרה: העוגן בדף השוק. */
function pointHome(html: string, home: string, sale: string, rent: string): string {
  return html
    .replace(/<a href="\/" class="logo"/, `<a href="${attr(home)}" class="logo"`)
    .replace(/<a href="\/" class="back-link"/, `<a href="${attr(home)}" class="back-link"`)
    .replace(/<a href="\/" class="footer-logo"/, `<a href="${attr(home)}" class="footer-logo"`)
    .replace(/<li><a href="\/">דף הבית<\/a><\/li>/, `<li><a href="${attr(home)}">דף הבית</a></li>`)
    .replace(/href="\/#allProps-sale"/g, `href="${attr(sale)}"`)
    .replace(/href="\/#allProps-rent"/g, `href="${attr(rent)}"`);
}

export function inject(html: string, data: Record<string, unknown>, H: Hub): string {
  const box = /<div id="hubBody"[^>]*>[\s\S]*?<!--\/hub-->/;
  if (!box.test(html)) return html;
  const stats = H.statsText(data);
  let out = html
    .replace(box, () => `<div id="hubBody" data-ssr="1">\n${H.render(data)}\n<!--/hub-->`)
    .replace(/(<h1 id="hubH1">)[\s\S]*?(<\/h1>)/, (_m, a, b) => `${a}${text(H.h1)}${b}`)
    .replace(/(<p class="land-benefit" id="hubStats">)[\s\S]*?(<\/p>)/, (_m, a, b) => `${a}${text(stats)}${b}`);
  const head = `${H.preload(data)}\n${H.jsonLd(data, SITE)}\n`;
  return out.replace(/<\/head>/i, () => `${head}</head>`);
}

function failureHeaders(base: Headers, status: number): Headers {
  const headers = new Headers(base);
  headers.delete("content-length");
  headers.set("Cache-Control", "no-store");
  headers.set("Netlify-CDN-Cache-Control", "no-store");
  if (status === 503) headers.set("Retry-After", "60");
  return headers;
}

export default async function handler(request: Request, context: Context) {
  const res = await context.next();
  const pathname = new URL(request.url).pathname;
  const H = hubFor(pathname);
  if (!H) {
    /* נתיב של דף עיר שהשוק שלו אינו חי: 404 כמו כתובת שכונה שאינה קיימת,
       לא 200 של מעטפת עפולה. נתיב אחר עובר כמו שהוא. */
    if (!api()?.knownPath?.(normalizeHubPath(pathname))) return res;
    const type = res.headers.get("content-type") || "";
    const html = type.includes("text/html") ? await res.text() : "";
    const out = html && !/noindex/i.test(html)
      ? html.replace(/<\/head>/i, `<meta name="robots" content="noindex,follow">\n</head>`)
      : html;
    const headers = failureHeaders(res.headers, 404);
    headers.set("X-Robots-Tag", "noindex, follow");
    return new Response(out, { status: 404, headers });
  }
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("text/html")) return res;
  const html = await res.text();
  let out = paintShell(withUrl(html, H), H);
  let cache = false;
  let degraded = false;
  let status = 200;

  try {
    const specs = H.requests();
    const raw: Record<string, unknown> = {};
    await Promise.all(specs.map(async (spec) => {
      raw[spec.key] = await one(spec, H.taken);
    }));
    const data = H.model(raw);
    if (!data) {
      status = 503;
    } else {
      const filled = inject(out, data, H);
      /* רצועת המשרדים חסרה כי ההצהרות לא נענו. 200 בלי noindex,
         אבל לא נשמר ולא הופך לעותק האחרון. */
      degraded = data.officesDegraded === true;
      cache = !degraded && filled !== out;
      out = filled;
    }
  } catch {
    status = 503;
    cache = false;
  }

  if (status === 503) {
    const prev = await recall(lastGoodKey(request.url));
    if (prev) return prev;
    return new Response(out, { status, headers: failureHeaders(res.headers, status) });
  }

  const headers = new Headers(res.headers);
  headers.delete("content-length");
  if (degraded) {
    headers.set("Cache-Control", "no-store");
    headers.set("Netlify-CDN-Cache-Control", "no-store");
    return new Response(out, { status: 200, headers });
  }
  if (cache) {
    headers.set("Netlify-CDN-Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  }
  const response = new Response(out, { status: res.status, headers });
  if (cache) await remember(lastGoodKey(request.url), response, waitUntilOf(context));
  return response;
}

export const config: Config = {
  /* ‏/afula בלבד מתוך /afula/* (השאר ל-silo ול-brokers). /n/tiberias הוא
     דף העיר, כי /tiberias תפוס לדף השוק. /n/* האחר נשאר ל-neighborhood-page,
     שמדלג על הנתיב הזה. */
  path: ["/afula", "/n/tiberias"],
  cache: "manual",
};
