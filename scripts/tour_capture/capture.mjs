// עובד הצילום של חבילת הסיורים (שלב 3). docs/virtual-tour-360.md, "עובד הצילום".
//
// מה הוא עושה: מקבל עבודה מ-tour-package (job_data), פותח את tour3d.html מהריפו בכרום בלי ממשק
// (WebGL דרך SwiftShader), ומכל נקודה שהמתכנן בחר מצלם Plan3D.pano(x, y, 4096) - פנורמה גולמית
// equirect 2:1. בנוסף תמונה מלמעלה (poster). כל קובץ עולה לכתובת חתומה, ובסוף captured.
//
// למה הדף האמיתי ולא דף צילום נפרד: plan3d.js תלוי בכל ה-DOM של tour3d.html, ועותק שלו היה מתפצל.
// אבל רק ה-DOM: tour3d.js (המסד, ההרשאות, העורך) ו-supabase-js לא נטענים, והעובד קורא בעצמו ל-
// Plan3D.start עם הדגם מהעבודה - אותה קריאה ש-tour3d.js עושה לצופה. כך אין תלות בשאילתות של הדף.
//
// הרצה ב-CI:   node scripts/tour_capture/capture.mjs --job <uuid>        (TOUR_PACKAGE_URL, TOUR_WORKER_SECRET)
// הרצה מקומית: node scripts/tour_capture/capture.mjs --fixture <job.json> --out <dir> [--width 2048]
//   fixture = {model, settings, views, lights, shots} - בלי רשת ובלי העלאה. THREE_FILE טוען את three.min.js
//   מקובץ מקומי כשאין גישה ל-CDN (three@0.128.0, כמו THREE_SRC ב-assets/tour3d.js).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.TOUR_PACKAGE_URL || "https://obookujgolazrwycsiyn.supabase.co/functions/v1/tour-package";
const SECRET = process.env.TOUR_WORKER_SECRET || "";
// כמו THREE_SRC ב-assets/tour3d.js
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? a.concat([[v.slice(2), all[i + 1]]]) : a), []));
const WIDTH = Number(args.width) || 4096;
const err = (code, msg) => Object.assign(new Error(msg || code), { code });

async function call(action, body = {}) {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tour-worker-secret": SECRET },
    body: JSON.stringify({ action, ...body }),
  });
  let data = null;
  try { data = await res.json(); } catch { /* גוף ריק */ }
  if (!res.ok || !data || data.error) throw err(data && data.error, `${action}: ${res.status} ${data && data.error}`);
  return data;
}

// ב-CI מותקן playwright-core; בסביבה מקומית לפעמים playwright גלובלי, ש-ESM אינו רואה (NODE_PATH)
function loadChromium() {
  const req = createRequire(import.meta.url);
  for (const name of ["playwright-core", "playwright"]) {
    try { return req(name).chromium; } catch { /* הבא */ }
  }
  throw new Error("playwright-core is not installed");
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

async function capture(job, sink) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await loadChromium().launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // רק ה-DOM של הדף: בלי הלוגיקה שלו, בלי המסד, ובלי מדידה (עמוד צילום אינו ביקור)
    await page.route(/assets\/tour3d\.js|supabase-js|googletagmanager|google-analytics/, (r) => r.abort());
    await page.goto(`${base}/tour3d.html`);
    await page.addScriptTag(process.env.THREE_FILE ? { content: fs.readFileSync(process.env.THREE_FILE, "utf8") } : { url: THREE_URL });
    await page.evaluate((j) => {
      // כל הטקסטורות (ריצוף, חיפוי, הנוף מהחלון) נטענות ב-TextureLoader דרך מנהל הטעינה של Three.
      // סופרים התחלות וסיומים, כדי לצלם רק כשהכול הגיע: פנורמה בלי ריצוף נראית תקינה ועוברת הלאה
      const M = window.THREE.DefaultLoadingManager, tex = window.__tex = { started: 0, ended: 0, failed: 0, last: Date.now() };
      const start = M.itemStart.bind(M), end = M.itemEnd.bind(M), error = M.itemError.bind(M);
      M.itemStart = (u) => { tex.started++; tex.last = Date.now(); start(u); };
      M.itemEnd = (u) => { tex.ended++; tex.last = Date.now(); end(u); };
      M.itemError = (u) => { tex.failed++; error(u); };
      document.getElementById("home").hidden = true;
      document.getElementById("app").hidden = false;
      window.__plan3d = window.Plan3D.start({ title: "", model: j.model, settings: j.settings || {}, views: j.views || [], lights: j.lights || [], editable: false });
    }, job);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    // הכול הסתיים ושקט שתי שניות (הבנייה מחדש אחרי הגופנים עלולה לבקש עוד)
    try {
      await page.waitForFunction(() => window.__tex.ended >= window.__tex.started && Date.now() - window.__tex.last > 2000, null, { timeout: 90000, polling: 250 });
    } catch {
      throw err("textures_timeout");
    }
    const tex = await page.evaluate(() => window.__tex);
    if (tex.failed) throw err("textures_failed", `${tex.failed} of ${tex.started} textures failed`);
    console.log(`  טקסטורות: ${tex.ended}`);

    // הקובץ חוזר מהדף כ-base64 (‏page.evaluate מעביר רק JSON)
    const jpeg = (fn, a) => page.evaluate(async ([fn, a]) => {
      const blob = await (fn === "pano" ? window.__plan3d.pano(a[0], a[1], a[2]) : window.__plan3d.poster());
      if (!blob) return null;
      return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.readAsDataURL(blob); });
    }, [fn, a]);

    for (const s of job.shots) {
      const t0 = Date.now();
      const b64 = await jpeg("pano", [s.x, s.y, WIDTH]);
      if (!b64) throw err("pano_empty", `pano ${s.id} returned nothing`);
      await sink(s.id, Buffer.from(b64, "base64"));
      console.log(`  ${s.id.padEnd(10)} ${Date.now() - t0}ms`);
    }
    const top = await jpeg("poster", []);
    if (!top) throw err("poster_empty");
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
  throw err("upload_failed");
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
  // ההעלאה רצה ברקע בזמן שהפנורמה הבאה מתרנדרת; captured רק אחרי שכולן הסתיימו
  const uploads = [];
  try {
    await capture(job, async (name, buf) => {
      if (!job.uploads[name]) throw err("upload_failed", `no upload url for ${name}`);
      const p = put(job.uploads[name], buf);
      p.catch(() => {});
      uploads.push(p);
    });
    await Promise.all(uploads);
    await call("captured", { job_id: args.job });
    console.log(`✓ ${uploads.length} קבצים בדלי`);
  } catch (e) {
    console.error(e);
    await call("fail", { job_id: args.job, error: e.code || "capture_failed" }).catch(() => {});
    process.exitCode = 1;
  } finally {
    clearInterval(beat);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
