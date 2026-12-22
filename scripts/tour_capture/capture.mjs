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
// שלב 4 (שדרוג ובקרה): אחרי captured העובד מבקש מ-tour-package לשדרג כל פנורמה ב-gpt-image-2 (upgrade,
// כמה במקביל), ומודד בכל תוצאה כמה מהקווים יושבים על קווי הרינדור (line-score.js, בדפדפן). מתחת ל-
// SCORE_MIN, נוף/פתח שהומצא על קיר חלק (view, באותו קובץ, מעל VIEW_MAX), או מרקם חדש בפתח לחלל סגור (door, מעל
// DOOR_MAX) - ניסיון שני (שניהם עם העובדות מהמודל);
// אם גם הוא נכשל, הנקודה ממתינה לבדיקה ידנית. המפתח של OpenAI
// נשאר בשרת: העובד אינו מדבר עם OpenAI.
//
// הרצה ב-CI:   node scripts/tour_capture/capture.mjs --job <uuid>        (TOUR_PACKAGE_URL, TOUR_WORKER_SECRET)
//              --skip-upgrade: רק צילום (שלבים 1-3); --skip-narration: בלי קריינות (שלב 5)
//              --narrate-only: רק קריינות לעבודה שכבר upgraded (בלי צילום, בלי OpenAI; העבודה אינה משתנה)
// הרצה מקומית: node scripts/tour_capture/capture.mjs --fixture <job.json> --out <dir> [--width 2048]
//   fixture = {model, settings, views, lights, shots} - בלי רשת ובלי העלאה. THREE_FILE טוען את three.min.js
//   מקובץ מקומי כשאין גישה ל-CDN (three@0.128.0, כמו THREE_SRC ב-assets/tour3d.js).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import os from "node:os";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.TOUR_PACKAGE_URL || "https://obookujgolazrwycsiyn.supabase.co/functions/v1/tour-package";
const SECRET = process.env.TOUR_WORKER_SECRET || "";
// כמו THREE_SRC ב-assets/tour3d.js
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? a.concat([[v.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]]) : a), []));
const WIDTH = Number(args.width) || 4096;
// הסף נקבע בניסוי על 14 חדרים (17-18.12.2026): נאמנים 83-89%, המצאות 53-67%, ובדפדפן עד 3 נקודות פחות
const SCORE_MIN = 0.7;
// הסף של בדיקת הנוף נקבע על 61 תמונות של דירה 19 (19.12.2026): כל עשר ההמצאות של נוף 128-1088 פיקסלים,
// תמונות נאמנות עד 102. גם מראה שנוספה על קיר ריק עוברת אותו, וגם היא המצאה. השרת מחזיק את אותו סף
const VIEW_MAX = 120;
// בדיקת הפתחים, על 69 תמונות של חמש הריצות של דירה 19 (19.12.2026): 12 ההמצאות בפתח (נוף אל מרפסת השירות, גם דרך
// שני פתחים, ומראה שהפכה לחלון שני חדרים הלאה) 80-904 בדפדפן, התמונות הנאמנות עד 13
const DOOR_MAX = 40;
const passed = (r) => r !== null && r.score >= SCORE_MIN && (r.view === null || r.view < VIEW_MAX) && r.door < DOOR_MAX;

// ניסיון שעבר את כל הבדיקות קודם לציון קווים גבוה יותר שהמציא נוף או פתח
const NO_CHECK = { score: null, view: null, door: null };
const flag = (v, max) => (v === null ? "לא נבדק" : `${v}${v >= max ? " (הומצא)" : ""}`);
const rank = (r) => (r === null ? -1 : (passed(r) ? 2 : 0) + r.score);
const UPGRADE_PARALLEL = 4;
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

// שלב 4. כישלון של המודל בנקודה אחת (openai_*) אינו מפיל את העבודה: הנקודה עוברת לניסיון השני ובסוף
// לבדיקה ידנית; כך גם תקלה זמנית (פונקציה שנהרגה בתקרת הזמן, רשת). רק שגיאה של העבודה עצמה (FATAL) מפילה.
// מה ממתין לבדיקה מחליט השרת (upgraded).
const FATAL = new Set(["unauthorized", "not_found", "missing_fields", "bad_shot", "job_not_upgrading", "openai_not_configured", "raw_missing", "shot_missing_openings"]);
// doors: לכל נקודה הפתחים לחללים עיוורים, מ-job_data (doorWindows ב-pano-upgrade.ts)
// rails: במרפסת, הרצועה שמעבר למעקה שבדיקת הקווים מדלגת עליה (railWindows ב-pano-upgrade.ts)
// noView: הנקודות שבדיקת הנוף אינה חלה עליהן (חדרים רטובים, viewChecked ב-pano-upgrade.ts); בהן view הוא null
async function upgradeAll(jobId, shots, raws, doors, noView = [], rails = {}) {
  const browser = await loadChromium().launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: path.join(ROOT, "scripts/tour_capture/line-score.js") });
    const dataUrl = (buf) => `data:image/jpeg;base64,${buf.toString("base64")}`;
    const tryOnce = async (shot, attempt) => {
      const t0 = Date.now();
      let check;
      try {
        const r = await call("upgrade", { job_id: jobId, shot, attempt });
        const res = await fetch(r.url);
        if (!res.ok) throw err("upgraded_fetch_failed", `${shot}: ${res.status}`);
        const out = Buffer.from(await res.arrayBuffer());
        // תמונה שהדפדפן אינו מצליח לפתוח (image_decode) היא כישלון של הנקודה, לא של העבודה
        check = await page.evaluate(([k, src]) => window.lineScore(k, src), [shot, dataUrl(out)]);
        if (noView.includes(shot)) check.view = null;
      } catch (e) {
        if (FATAL.has(e.code)) throw e;
        console.log(`  ${shot.padEnd(10)} ניסיון ${attempt}: ${e.code || e.message}`);
        return null;
      }
      console.log(`  ${shot.padEnd(10)} ניסיון ${attempt}: ${(check.score * 100).toFixed(0)}%, נוף ${flag(check.view, VIEW_MAX)}, פתח ${flag(check.door, DOOR_MAX)} (${Math.round((Date.now() - t0) / 1000)}s)`);
      return check;
    };
    const results = {};
    const queue = [...shots];
    await Promise.all(Array.from({ length: UPGRADE_PARALLEL }, async () => {
      for (let id; (id = queue.shift());) {
        // הבסיס של הגולמית נבנה פעם אחת, ומשמש את שני הניסיונות. גולמית שאינה נפתחת: בלי שדרוג (אין מול
        // מה למדוד, וחבל על הקריאה), והנקודה ממתינה לבדיקה
        try {
          await page.evaluate(([k, src, dw, rw]) => window.lineBase(k, src, dw, rw), [id, dataUrl(raws.get(id)), (doors || {})[id] || [], (rails || {})[id] || []]);
        } catch (e) {
          console.log(`  ${id.padEnd(10)} הגולמית לא נפתחה: ${e.message.slice(0, 120)}`);
          results[id] = { ...NO_CHECK, attempts: 1, pick: 0 };
          continue;
        } finally {
          raws.delete(id);
        }
        const s1 = await tryOnce(id, 1);
        const s2 = passed(s1) ? null : await tryOnce(id, 2);
        const [best, pick] = s2 !== null && rank(s2) >= rank(s1) ? [s2, 2] : s1 !== null ? [s1, 1] : [null, 0];
        results[id] = { ...(best || NO_CHECK), attempts: passed(s1) ? 1 : 2, pick };
        await page.evaluate((k) => window.lineDrop(k), id);
      }
    }));
    return results;
  } finally {
    await browser.close();
  }
}

async function put(url, buf, type = "image/jpeg") {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": type, "x-upsert": "true" }, body: buf });
      if (res.ok) return;
      console.log(`upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
    } catch (e) {
      console.log(`upload: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw err("upload_failed");
}

// שלב 5: קריינות. השרת מקליט את הקול (narrate, ElevenLabs, המפתח שם), והעובד מערבב עם מוזיקת הרקע ב-ffmpeg,
// כמו בפיילוט של דירה 19: הקול נכנס אחרי 1.2 שניות, המוזיקה ב-0.22 ומנקודה אחרת בכל חדר (כדי שמעבר חדר לא יתחיל
// תמיד באותו צליל), דעיכה בסוף, ועוצמה של ‎-16 LUFS. המוזיקה: music-bed.mp3 (Soundza, "Calm Felt Piano Bed 6",
// חופשי לשימוש מסחרי, נוצר ב-AI). כישלון בנקודה אינו מפיל כלום: הנקודה פשוט בלי קריינות, והעבודה כבר upgraded.
const NARR_FATAL = new Set(["unauthorized", "not_found", "job_not_upgrading", "tts_not_configured"]);
const BED = path.join(ROOT, "scripts/tour_capture/music-bed.mp3");
const BED_SECONDS = 90;
const run = (cmd, argv) => new Promise((ok, fail) => execFile(cmd, argv, { maxBuffer: 1 << 24 }, (e, out, errOut) => (e ? fail(Object.assign(e, { stderr: errOut })) : ok(out))));

/** הקול (mp3) ועוד המוזיקה -> mp3 אחד. offset: מאיזו שנייה במוזיקה להתחיל */
export async function mixNarration(voicePath, outPath, offset) {
  const dur = Number(await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", voicePath]));
  if (!(dur > 0)) throw err("narration_probe_failed");
  const total = dur + 1.2 + 2;
  await run("ffmpeg", ["-y", "-loglevel", "error", "-i", voicePath, "-stream_loop", "-1", "-i", BED, "-filter_complex",
    "[0:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=1200|1200,apad[v];" +
    `[1:a]atrim=start=${offset.toFixed(1)},asetpts=PTS-STARTPTS,volume=0.22[m];` +
    `[v][m]amix=inputs=2:duration=shortest:normalize=0,atrim=end=${total.toFixed(2)},afade=t=in:d=0.6,` +
    `afade=t=out:st=${(total - 1.5).toFixed(2)}:d=1.5,loudnorm=I=-16:TP=-1.5[o]`,
    "-map", "[o]", "-ar", "44100", "-ac", "2", "-b:a", "96k", outPath]);
  return total;
}

async function narrateAll(jobId, shots) {
  // בלי ffmpeg אין טעם לבקש (ולשלם על) קול שלא יעורבב
  try { await run("ffmpeg", ["-version"]); } catch { return { done: [], fatal: err("ffmpeg_missing") }; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "narr-"));
  const done = [];
  const queue = shots.map((id, i) => [id, i]);
  let fatal = null;
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let item; !fatal && (item = queue.shift());) {
      const [id, i] = item;
      try {
        const r = await call("narrate", { job_id: jobId, shot: id });
        const res = await fetch(r.voice);
        if (!res.ok) throw err("voice_fetch_failed", `${id}: ${res.status}`);
        const voice = path.join(dir, `${id}.voice.mp3`), out = path.join(dir, `${id}.mp3`);
        fs.writeFileSync(voice, Buffer.from(await res.arrayBuffer()));
        const secs = await mixNarration(voice, out, (i * 13) % (BED_SECONDS - 20));
        await put(r.upload, fs.readFileSync(out), "audio/mpeg");
        done.push(id);
        console.log(`  ${id.padEnd(10)} קריינות: ${secs.toFixed(1)}s, ${r.chars ? `${r.chars} תווים` : "קול קיים"} - ${r.text}`);
      } catch (e) {
        if (NARR_FATAL.has(e.code)) fatal = e;
        console.log(`  ${id.padEnd(10)} קריינות: ${e.code || e.message}${e.stderr ? ` ${String(e.stderr).slice(0, 200)}` : ""}`);
      }
    }
  }));
  fs.rmSync(dir, { recursive: true, force: true });
  return { done, fatal };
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
  if (args["narrate-only"]) {
    const { shots } = await call("narrate_shots", { job_id: args.job });
    const n = await narrateAll(args.job, shots);
    console.log(`${n.done.length === shots.length ? "✓" : "!"} קריינות: ${n.done.length} מתוך ${shots.length}${n.fatal ? ` (נעצרה: ${n.fatal.code})` : ""}`);
    if (n.fatal || !n.done.length) process.exitCode = 1;
    return;
  }
  const job = await call("job_data", { job_id: args.job });
  console.log(`עבודה ${args.job}: ${job.shots.length} נקודות${job.unreached.length ? `, בלי מעבר: ${job.unreached.join(", ")}` : ""}`);
  const beat = setInterval(() => call("heartbeat", { job_id: args.job }).catch((e) => console.log("heartbeat:", e.message)), 60000);
  // ההעלאה רצה ברקע בזמן שהפנורמה הבאה מתרנדרת; captured רק אחרי שכולן הסתיימו
  const uploads = [];
  const raws = new Map();
  try {
    await capture(job, async (name, buf) => {
      if (!job.uploads[name]) throw err("upload_failed", `no upload url for ${name}`);
      raws.set(name, buf);
      const p = put(job.uploads[name], buf);
      p.catch(() => {});
      uploads.push(p);
    });
    await Promise.all(uploads);
    await call("captured", { job_id: args.job, upgrade: !args["skip-upgrade"] });
    console.log(`✓ ${uploads.length} קבצים בדלי`);
    if (!args["skip-upgrade"]) {
      const results = await upgradeAll(args.job, job.shots.map((s) => s.id), raws, job.doors, job.noView, job.rails);
      const done = await call("upgraded", { job_id: args.job, results });
      console.log(`✓ שדרוג: ${job.shots.length - done.review.length} אוטומטית${done.review.length ? `, לבדיקה ידנית: ${done.review.join(", ")}` : ""}`);
      // הקריינות אחרי upgraded: כישלון בה אינו מפיל עבודה ששודרגה
      if (!args["skip-narration"]) {
        const n = await narrateAll(args.job, job.shots.map((s) => s.id));
        console.log(`${n.done.length === job.shots.length ? "✓" : "!"} קריינות: ${n.done.length} מתוך ${job.shots.length}${n.fatal ? ` (נעצרה: ${n.fatal.code})` : ""}`);
      }
    }
  } catch (e) {
    console.error(e);
    await call("fail", { job_id: args.job, error: e.code || "capture_failed" }).catch(() => {});
    process.exitCode = 1;
  } finally {
    clearInterval(beat);
  }
}

// רק כשמריצים את הקובץ: הבדיקה (tour_narration_mix_test.mjs) מייבאת את mixNarration
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exitCode = 1; });
