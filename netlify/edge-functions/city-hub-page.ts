/* ============================================================================
   דף העיר /afula
   ----------------------------------------------------------------------------
   afula.html הוא דף אחד. Netlify מגיש אותו ב-/afula (בלי rewrite של
   /afula/*, כדי לא לבלוע את /afula/מתווכים). הפונקציה ממלאת אותו בשרת,
   כמו silo-page.ts.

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
import "../../assets/city-hub-render.js";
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
  h1: string;
  title: string;
  description: string;
  requests: () => Spec[];
  taken: (spec: Spec, ok: boolean, body: unknown, contentRange: string) => unknown;
  model: (raw: Record<string, unknown>) => Record<string, unknown> | null;
  listingLimitOf: (hint: { mobile?: string; width?: string; ua?: string }) => number;
  statsText: (data: Record<string, unknown>) => string;
  render: (data: Record<string, unknown>) => string;
  jsonLd: (data: Record<string, unknown>, site: string) => string;
  preload: (data: Record<string, unknown>) => string;
};

function hub(): Hub {
  return (globalThis as unknown as { ShukCityHub: Hub }).ShukCityHub;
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

async function one(spec: Spec): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(spec.url, {
      method: spec.method || "GET",
      headers: authHeaders(spec),
      body: spec.body,
      signal: ctrl.signal,
    });
    if (!res.ok) return hub().taken(spec, false, null, "");
    const body = await res.json();
    return hub().taken(spec, true, body, res.headers.get("content-range") || "");
  } catch {
    return hub().taken(spec, false, null, "");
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
  let path = pathname;
  try { path = decodeURIComponent(path); } catch { /* נשאר */ }
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "/afula";
}

export function withUrl(html: string): string {
  const url = SITE + "/afula";
  const H = hub();
  return html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${text(H.title)}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(H.title)}${b}`)
    .replace(/(<meta property="og:description" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(H.description)}${b}`)
    .replace(/(<meta name="description" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(H.description)}${b}`)
    .replace(/(<meta property="og:url" content=")[^"]*(">)/, (_m, a, b) => `${a}${attr(url)}${b}`)
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, "")
    .replace(/<\/head>/i, () => `<link rel="canonical" href="${attr(url)}">\n</head>`);
}

export function inject(html: string, data: Record<string, unknown>): string {
  const H = hub();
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
  if (!isHub(pathname)) return res;
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("text/html")) return res;
  const html = await res.text();
  let out = withUrl(html);
  let cache = false;
  let status = 200;

  try {
    const specs = hub().requests();
    const raw: Record<string, unknown> = {};
    await Promise.all(specs.map(async (spec) => {
      raw[spec.key] = await one(spec);
    }));
    const data = hub().model(raw);
    if (!data) {
      status = 503;
    } else {
      const hint = {
        mobile: request.headers.get("sec-ch-ua-mobile") || "",
        width: request.headers.get("sec-ch-viewport-width") || "",
        ua: request.headers.get("user-agent") || "",
      };
      data.listingLimit = hub().listingLimitOf(hint);
      /* בלי רמז הדפדפן המספר תלוי ב-User-Agent, ואין לשתף אותו במטמון. */
      cache = !hint.mobile.includes("?") && !(Number(hint.width) > 0) && data.listingLimit === 4
        ? false
        : true;
      const filled = inject(out, data);
      if (filled === out) cache = false;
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
  if (cache) {
    headers.set("Netlify-Vary", "header=sec-ch-ua-mobile");
    headers.set("Netlify-CDN-Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  } else if (status === 200) {
    headers.set("Cache-Control", "no-store");
    headers.set("Netlify-CDN-Cache-Control", "no-store");
  }
  const response = new Response(out, { status: res.status, headers });
  if (cache) await remember(lastGoodKey(request.url), response, waitUntilOf(context));
  return response;
}

export const config: Config = {
  /* ‏/afula בלבד. /afula/* נשאר ל-silo-page ול-brokers-page. */
  path: ["/afula"],
  cache: "manual",
};
