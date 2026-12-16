// עובד הצילום של חבילת הסיורים (שלב 3). docs/virtual-tour-360.md, "עובד הצילום".
//
// מה הוא עושה: מקבל עבודה מ-tour-package (job_data), פותח את tour3d.html האמיתי מהריפו בכרום בלי ממשק
// (WebGL דרך SwiftShader), ומכל נקודה שהמתכנן בחר מצלם Plan3D.pano(x, y, 4096) - פנורמה גולמית
// equirect 2:1. בנוסף תמונה מלמעלה (poster). כל קובץ עולה לכתובת חתומה, ובסוף captured.
//
// למה הדף האמיתי ולא דף צילום נפרד: plan3d.js תלוי בכל ה-DOM של tour3d.html, ועותק שלו היה מתפצל.
// הדף מקבל לקוח Supabase מדומה שמחזיר את הדגם מהעבודה (כמו בפיילוט של דירה 19), ולכן אינו פונה למסד.
//
// הרצה ב-CI:   node scripts/tour_capture/capture.mjs --job <uuid>        (TOUR_PACKAGE_URL, TOUR_WORKER_SECRET)
// הרצה מקומית: node scripts/tour_capture/capture.mjs --fixture <job.json> --out <dir> [--width 2048]
//   fixture = {model, settings, views, lights, shots} - בלי רשת ובלי העלאה. THREE_FILE מגיש את three.min.js
//   מקובץ מקומי כשאין גישה ל-CDN (הקובץ חייב להיות זהה ל-three@0.128.0: הדף בודק SRI).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.TOUR_PACKAGE_URL || "https://obookujgolazrwycsiyn.supabase.co/functions/v1/tour-package";
const SECRET = process.env.TOUR_WORKER_SECRET || "";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? a.concat([[v.slice(2), all[i + 1]]]) : a), []));
const WIDTH = Number(args.width) || 4096;

async function call(action, body = {}) {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tour-worker-secret": SECRET },
    body: JSON.stringify({ action, ...body }),
  });
  let data = null;
  try { data = await res.json(); } catch { /* גוף ריק */ }
  if (!res.ok || !data || data.error) throw Object.assign(new Error(`${action}: ${res.status} ${data && data.error}`), { code: data && data.error });
  return data;
}

async function loadChromium() {
  // ESM אינו רואה חבילה גלובלית (NODE_PATH), ולכן גם require
  const req = createRequire(import.meta.url);
  for (const name of ["playwright", "playwright-core"]) {
    try { return (await import(name)).chromium; } catch { /* הבא */ }
    try { return req(name).chromium; } catch { /* הבא */ }
  }
  throw new Error("playwright is not installed");
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

// שרת סטטי מינימלי על הריפו: הדף והנכסים שלו כמו ב-Netlify, בלי לצאת מהתיקייה
function serve() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/" || p === "/tour3d") p = "/tour3d.html";
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// הלקוח המדומה: כל שאילתה מחזירה את שורת הדגם, אין סשן ואין RPC
function supabaseStub(row) {
  return `window.supabase={createClient:function(){var ROW=${JSON.stringify(row).replace(/</g, "\\u003c")};
var q=function(){var c={select:function(){return c},eq:function(){return c},order:function(){return c},in:function(){return c},
maybeSingle:function(){return Promise.resolve({data:ROW,error:null})},then:function(f){return f({data:[],error:null})}};return c};
return {auth:{getSession:async function(){return {data:{session:null}}}},rpc:async function(){return {data:null,error:null}},from:q}}}`;
}

async function capture(job, sink) {
  const chromium = await loadChromium();
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const row = {
      id: job.plan_model_id || "capture", name: "capture", status: "ready", published: true, project_id: null,
      model: job.model, settings: job.settings || {}, views: job.views || [], lights: job.lights || [],
      updated_at: "", tour_id: null, floor_no: 0, floor_label: null,
    };
    // הלקוח המדומה נכנס לפני הדף, ו-supabase-js האמיתי לא נטען (ממילא היה נכשל ב-SRI אילו הוחלף).
    // מדידה (GTM) לא נטענת: עמוד צילום אינו ביקור
    await page.addInitScript(supabaseStub(row));
    await page.route(/supabase-js|googletagmanager|google-analytics/, (r) => r.abort());
    if (process.env.THREE_FILE) {
      await page.route(/three(\.min)?\.js/, (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(process.env.THREE_FILE) }));
    }
    // Plan3D.start מחזיר את {pano, poster}; tour3d.js אינו שומר אותו בחלון, ולכן עוטפים את start
    await page.addInitScript(() => {
      let P;
      Object.defineProperty(window, "Plan3D", { get() { return P; }, set(v) { P = { ...v, start(o) { const r = v.start(o); window.__plan3d = r; return r; } }; } });
    });
    await page.goto(`${base}/tour3d.html?m=${encodeURIComponent(row.id)}`);
    await page.waitForFunction(() => window.__plan3d && window.__plan3d.pano, null, { timeout: 60000 });
    // טקסטורות הריצוף והנוף נטענות אחרי ההתחלה
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(4000);

    const grab = (fn, a) => page.evaluate(async ([fn, a]) => {
      const blob = await (fn === "pano" ? window.__plan3d.pano(a[0], a[1], a[2]) : window.__plan3d.poster());
      if (!blob) return null;
      const r = new FileReader();
      return await new Promise((ok) => { r.onload = () => ok(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
    }, [fn, a]);

    for (const s of job.shots) {
      const t0 = Date.now();
      const b64 = await grab("pano", [s.x, s.y, WIDTH]);
      if (!b64) throw Object.assign(new Error(`pano ${s.id} returned nothing`), { code: "pano_empty" });
      await sink(s.id, Buffer.from(b64, "base64"));
      console.log(`  ${s.id.padEnd(10)} ${Date.now() - t0}ms`);
    }
    const top = await grab("poster", []);
    if (!top) throw Object.assign(new Error("poster returned nothing"), { code: "poster_empty" });
    await sink("top", Buffer.from(top, "base64"));
    if (errors.length) console.log("page errors:", errors.slice(0, 5).join(" | "));
  } finally {
    await browser.close();
    server.close();
  }
}

async function put(url, buf) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "image/jpeg", "x-upsert": "true" }, body: buf });
      if (res.ok) return;
      console.log(`upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
    } catch (e) {
      console.log(`upload: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw Object.assign(new Error("upload failed"), { code: "upload_failed" });
}

async function main() {
  if (args.fixture) {
    const job = JSON.parse(fs.readFileSync(args.fixture, "utf8"));
    const out = args.out || "tour_capture_out";
    fs.mkdirSync(out, { recursive: true });
    await capture(job, async (name, buf) => fs.writeFileSync(path.join(out, `${name}.jpg`), buf));
    console.log(`✓ ${job.shots.length} פנורמות ותמונה מלמעלה ב-${out}`);
    return;
  }
  if (!args.job) throw new Error("--job or --fixture is required");
  if (SECRET.length < 32) throw new Error("TOUR_WORKER_SECRET is not configured");
  const job = await call("job_data", { job_id: args.job });
  console.log(`עבודה ${args.job}: ${job.shots.length} נקודות${job.unreached.length ? `, בלי מעבר: ${job.unreached.join(", ")}` : ""}`);
  const beat = setInterval(() => call("heartbeat", { job_id: args.job }).catch((e) => console.log("heartbeat:", e.message)), 60000);
  try {
    await capture(job, async (name, buf) => {
      if (!job.uploads[name]) throw Object.assign(new Error(`no upload url for ${name}`), { code: "upload_failed" });
      await put(job.uploads[name], buf);
    });
    const done = await call("captured", { job_id: args.job });
    console.log(`✓ ${Object.keys(done.files).length} קבצים בדלי`);
  } catch (e) {
    console.error(e);
    await call("fail", { job_id: args.job, error: /^[a-z0-9_]{1,40}$/.test(e.code || "") ? e.code : "capture_failed" }).catch(() => {});
    process.exitCode = 1;
  } finally {
    clearInterval(beat);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
