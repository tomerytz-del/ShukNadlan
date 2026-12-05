// שחזור סיסמה ב-/crm: "שכחתי סיסמה" שולח קישור, וקישור האיפוס מציג מסך סיסמה חדשה ולא את הדשבורד.
//   node scripts/password_recovery_test.mjs   (דורש playwright; supabase-js מוחלף ב-stub, בלי רשת)
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const PORT = 8765;
const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { stdio: "ignore" });
await sleep(800);

// ה-client המדומה רושם קריאות ומאפשר לשלוח אירועי auth. בלי session בברירת המחדל.
const STUB = `
window.__calls = [];
window.__listeners = [];
window.__session = window.__initSession || null;
const chain = () => new Proxy(function(){}, { get: (t, k) => k === 'then' ? undefined : chain(), apply: () => chain() });
window.supabase = { createClient: () => ({
  auth: {
    getSession: async () => ({ data: { session: window.__session } }),
    onAuthStateChange: (cb) => { window.__listeners.push(cb); setTimeout(() => cb('INITIAL_SESSION', window.__session), 0); return { data: { subscription: { unsubscribe(){} } } }; },
    resetPasswordForEmail: async (email, opts) => { window.__calls.push(['reset', email, opts && opts.redirectTo]); return { error: null }; },
    updateUser: async (u) => { window.__calls.push(['update', u.password]); return { error: null }; },
    signInWithPassword: async () => ({ error: { message: 'Invalid login credentials' } }),
    signOut: async () => ({}),
  },
  from: () => chain(), rpc: () => chain(), channel: () => chain(), removeChannel(){},
}) };`;

let failed = 0;
const check = (name, ok, d) => { console.log((ok ? "✓ " : "✗ ") + name + (ok || d === undefined ? "" : " - " + JSON.stringify(d))); if (!ok) failed++; };

const browser = await chromium.launch();
try {
  const open = async (hash, session) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (/supabase-js|@supabase/.test(url)) return route.fulfill({ contentType: "application/javascript", body: STUB });
      // ה-stub מחליף קובץ עם SRI, ולכן ה-HTML מוגש בלי integrity (רק בבדיקה)
      if (/\/crm\.html(\?|#|$)/.test(url)) {
        return route.fetch().then(async (res) => route.fulfill({ response: res, body: (await res.text()).replace(/\sintegrity="[^"]*"/g, "") }));
      }
      if (url.startsWith(`http://127.0.0.1:${PORT}`)) return route.continue();
      return route.abort();
    });
    await page.addInitScript((s) => { window.__initSession = s; }, session);
    await page.goto(`http://127.0.0.1:${PORT}/crm.html${hash}`, { waitUntil: "domcontentloaded" });
    return page;
  };

  // 1. שכחתי סיסמה
  let page = await open("", null);
  await page.waitForSelector("#loginCardMain", { state: "visible", timeout: 8000 });
  await page.click("#forgotPasswordBtn");
  check("בלי אימייל: הודעה ולא שליחה",
    (await page.textContent("#loginError")).includes("כתבו את כתובת האימייל") &&
    !(await page.evaluate(() => window.__calls)).length);
  await page.fill("#email", "agent@example.com");
  await page.click("#forgotPasswordBtn");
  await page.waitForFunction(() => window.__calls.length > 0);
  const [kind, email, redirect] = (await page.evaluate(() => window.__calls))[0];
  check("resetPasswordForEmail עם הכתובת וה-redirect ל-/crm.html", kind === "reset" && email === "agent@example.com" && redirect === `http://127.0.0.1:${PORT}/crm.html`, [kind, email, redirect]);
  check("התשובה זהה בכל מקרה ואינה חושפת אם הכתובת רשומה", (await page.textContent("#loginError")).startsWith("אם הכתובת רשומה"));

  // 2. קישור האיפוס: type=recovery בכתובת
  const session = { access_token: "a", user: { id: "u1", email: "agent@example.com" } };
  page = await open("#access_token=abc&refresh_token=r&type=recovery", session);
  await page.waitForSelector("#recoverCardMain", { state: "visible", timeout: 8000 });
  check("מסך סיסמה חדשה מוצג, והדשבורד לא", (await page.isVisible("#recoverCardMain")) && !(await page.isVisible("#dashboard")));
  await page.fill("#recoverPassword", "short");
  await page.fill("#recoverPassword2", "short");
  await page.click("#recoverBtn");
  check("סיסמה קצרה נדחית בדפדפן (minlength) בלי קריאה לשרת",
    (await page.evaluate(() => document.getElementById("recoverPassword").validity.tooShort)) && !(await page.evaluate(() => window.__calls)).length);
  await page.fill("#recoverPassword", "longenough1");
  await page.fill("#recoverPassword2", "different12");
  await page.click("#recoverBtn");
  check("שתי סיסמאות שונות נדחות", (await page.textContent("#recoverError")).includes("אינן זהות") && !(await page.evaluate(() => window.__calls)).length);
  await page.fill("#recoverPassword2", "longenough1");
  await page.click("#recoverBtn");
  await page.waitForFunction(() => window.__calls.length > 0);
  check("updateUser נקרא עם הסיסמה החדשה", JSON.stringify((await page.evaluate(() => window.__calls))[0]) === JSON.stringify(["update", "longenough1"]));
  check("ה-hash של האיפוס ירד מהכתובת", !(await page.evaluate(() => location.hash)).includes("type=recovery"));

  // 3. קישור שפג תוקף: type=recovery בלי session
  page = await open("#error=access_denied&type=recovery", null);
  await page.waitForSelector("#loginCardMain", { state: "visible", timeout: 8000 });
  check("קישור שפג תוקף: חוזרים לכניסה עם הסבר", (await page.textContent("#loginError")).includes("פג תוקף") && !(await page.isVisible("#recoverCardMain")));
} finally {
  await browser.close();
  srv.kill();
}
console.log(failed ? `נכשלו ${failed}` : "✓ שחזור סיסמה: כל הבדיקות עברו");
process.exit(failed ? 1 : 0);
