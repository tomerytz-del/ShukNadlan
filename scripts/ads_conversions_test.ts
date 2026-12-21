/* ============================================================================
   מדידת המרות לקמפיינים: מזהי לחיצה, event_id, sign_up ו-generate_lead
   ----------------------------------------------------------------------------
   1. visit-attr.js: gclid / gbraid / wbraid / fbclid נשמרים ונשלחים ב-click_ids,
      הלחיצה האחרונה מנצחת, _fbp ו-_fbc מהעוגיות, ו-event_id חדש לכל בקשה.
   2. ה-event_id שנדחף ל-dataLayer זהה לזה שבגוף הבקשה.
   3. sign_up: פעם אחת, רק אחרי הצלחה, בשני המסלולים. לא ב-403, לא ב-
      already_has_agency, לא ב-!res.ok ולא ב-catch. ב-adopted:true הוא נדחף עם
      signup_path='crm_adopted_agency'.
   4. generate_lead אינו נדחף כשהבקשה נכשלה.
   5. clickIdsFrom בשרת: ערכים פגומים, ארוכים, מערכים וניסיון לכתוב לעמודה אחרת.

   הבדיקה אינה שולחת שום בקשה ואינה מבצעת הרשמה: fetch מוחלף בתחליף מקומי.

       node --experimental-strip-types scripts/ads_conversions_test.ts
   ========================================================================== */

import { readFileSync } from "node:fs";
import vm from "node:vm";
import { clickIdsFrom, writeClickIds } from "../supabase/functions/_shared/visit-attr.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const read = (rel: string) => readFileSync(ROOT + rel, "utf8");

let failed = 0;
function ok(name: string, cond: boolean, detail?: unknown) {
  if (cond) { console.log("ok  " + name); return; }
  failed++;
  console.log("FAIL " + name + (detail !== undefined ? "  " + JSON.stringify(detail) : ""));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SB = "https://x.supabase.co/functions/v1/";
const GCLID = "Cj0KCQjw_example-GCLID_1234567890";
const GBRAID = "0AAAAAoExample_gbraid-12345";
const WBRAID = "CjgKEAjwExample_wbraid-1234567890abcdef";
const FBCLID = "IwAR0example_fbclid-ABCDEFGH123456";

/* ---------- דפדפן מדומה ---------- */

type Sent = { url: string; body: any };
function browser(opts: { path?: string; search?: string; cookie?: string; store?: Record<string, string> } = {}) {
  const store: Record<string, string> = { ...(opts.store || {}) };
  const sent: Sent[] = [];
  const logs: string[] = [];
  const sandbox: any = {
    location: { pathname: opts.path || "/", search: opts.search || "", href: "https://shuknadlan.co.il" + (opts.path || "/") + (opts.search || "") },
    document: { cookie: opts.cookie || "" },
    localStorage: {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => { store[k] = String(v); },
      removeItem: (k: string) => { delete store[k]; },
    },
    crypto: globalThis.crypto,
    URLSearchParams, JSON, Date, Math, Object, String, Uint8Array,
    console: { log: (...a: unknown[]) => logs.push(a.join(" ")), warn: (...a: unknown[]) => logs.push(a.join(" ")), error: (...a: unknown[]) => logs.push(a.join(" ")) },
    dataLayer: [] as any[],
    fetch: (url: string, init: any) => {
      let body: any = null;
      try { body = JSON.parse(init.body); } catch { body = init && init.body; }
      sent.push({ url, body });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("assets/visit-attr.js"), sandbox);
  return { sandbox, store, sent, logs, api: sandbox.ShukVisitAttr };
}
const post = (b: ReturnType<typeof browser>, fn: string, body: object = { name: "x" }) =>
  b.sandbox.fetch(SB + fn, { method: "POST", body: JSON.stringify(body) });

/* ---------- 1. מזהי לחיצה ---------- */

for (const [key, value] of [["gclid", GCLID], ["gbraid", GBRAID], ["wbraid", WBRAID], ["fbclid", FBCLID]] as const) {
  const b = browser({ search: "?" + key + "=" + value });
  await post(b, "property-inquiry-intake");
  const body = b.sent[0].body;
  ok(key + " בכתובת נשמר ב-shukClickIds", (b.store.shukClickIds || "").includes(value));
  ok(key + " נשלח ב-click_ids", body.click_ids && body.click_ids[key] === value, body.click_ids);
  ok(key + ": הבקשה נושאת event_id גם בלי UTM", UUID.test(body.event_id) && !body.visit_attr, body);
  ok(key + " אינו ב-dataLayer ואינו בקונסול",
    !JSON.stringify(b.sandbox.dataLayer).includes(value) && !b.logs.join("\n").includes(value));
}

{
  const b = browser({ search: "?fbclid=" + FBCLID });
  await post(b, "owner-lead-intake");
  const c = b.sent[0].body.click_ids;
  ok("בלי עוגיית _fbc נבנה fbc מה-fbclid ומזמן הלחיצה", /^fb\.1\.\d{13}\./.test(c.fbc) && c.fbc.endsWith("." + FBCLID), c);
}
{
  const b = browser({ cookie: "a=1; _fbp=fb.1.1700000000000.1234567890; _fbc=fb.1.1700000000001.AbCdEfGhIjKlMnOp" });
  await post(b, "mortgage-lead-intake");
  const c = b.sent[0].body.click_ids;
  ok("_fbp ו-_fbc נקראים מהעוגיות", c.fbp === "fb.1.1700000000000.1234567890" && c.fbc === "fb.1.1700000000001.AbCdEfGhIjKlMnOp", c);
}
{
  const b = browser({ cookie: "_fbp=<script>; _fbc=fb.9.x.y" });
  await post(b, "mortgage-lead-intake");
  ok("עוגיה בפורמט שגוי אינה נשלחת", !b.sent[0].body.click_ids, b.sent[0].body);
}
{
  const b = browser({ search: "?gclid=short&fbclid=<bad>" });
  ok("ערך שאינו בתבנית אינו נשמר", !b.store.shukClickIds, b.store);
}
{
  const api = browser().api;
  const t0 = 1_800_000_000_000;
  const first = api.decideClicks(null, "?gclid=" + GCLID + "&fbclid=" + FBCLID, t0);
  const second = api.decideClicks(first, "?gbraid=" + GBRAID, t0 + 1000);
  ok("לחיצת גוגל חדשה מחליפה את שלושת ערכי גוגל", second.g.gbraid === GBRAID && !second.g.gclid && second.g.ts === t0 + 1000, second);
  ok("לחיצת גוגל אינה נוגעת ב-fbclid", second.fb.fbclid === FBCLID && second.fb.ts === t0, second);
  const third = api.decideClicks(second, "?fbclid=" + FBCLID + "ZZ", t0 + 2000);
  ok("לחיצת מטא מחליפה את fbclid בלבד", third.fb.fbclid === FBCLID + "ZZ" && third.g.gbraid === GBRAID, third);
  const day = 24 * 60 * 60 * 1000;
  ok("אחרי 90 יום המזהים נמחקים", api.decideClicks(first, "", t0 + 91 * day) === null);
  ok("לפני 90 יום הם נשארים", api.decideClicks(first, "", t0 + 89 * day).g.gclid === GCLID);
}
{
  const utm = "?utm_source=meta&utm_medium=paid&utm_campaign=brokers";
  const b = browser({ search: utm + "&gclid=" + GCLID });
  const before = b.store.shukVisitAttr;
  const b2 = browser({ search: "?gclid=" + GCLID + "NEW", store: b.store });
  ok("לחיצה חדשה אינה משנה את ה-UTM של הביקור הראשון", b2.store.shukVisitAttr === before && b2.store.shukClickIds.includes(GCLID + "NEW"));
  await post(b2, "saved-search-intake");
  ok("UTM ומזהי לחיצה יוצאים יחד", b2.sent[0].body.visit_attr.attr_source === "meta" && b2.sent[0].body.click_ids.gclid === GCLID + "NEW");
}
{
  const b = browser({ search: "?gclid=" + GCLID });
  await b.sandbox.fetch("https://x.supabase.co/rest/v1/properties", { method: "POST", body: "{}" });
  ok("בקשה שאינה לאינטייק יוצאת כמו שהיא", b.sent[0].body && !b.sent[0].body.click_ids && !b.sent[0].body.event_id, b.sent[0].body);
}

/* ---------- 2. event_id: גוף הבקשה מול dataLayer ---------- */

{
  const b = browser();
  await post(b, "property-inquiry-intake");
  await post(b, "property-inquiry-intake");
  ok("event_id חדש לכל בקשה", b.sent[0].body.event_id !== b.sent[1].body.event_id);
  ok("takeEventId מחזיר את האחרון", b.api.takeEventId() === b.sent[1].body.event_id);
  ok("takeEventId מתאפס אחרי קריאה", b.api.takeEventId() === "");
  await post(b, "property-inquiry-intake");
  ok("event_id בן יותר משתי דקות אינו מוחזר", b.api.takeEventId(Date.now() + 121_000) === "");
}
{
  /* shukTrack האמיתי מ-events.js, בלי שאר הקובץ */
  const b = browser();
  const src = read("assets/events.js");
  const start = src.indexOf("  function shukEventId(){");
  const end = src.indexOf("  window.shukTrack = shukTrack;");
  ok("shukEventId ו-shukTrack נמצאו ב-events.js", start > 0 && end > start);
  vm.runInContext("function pageContext(){ return { page_type: 'property' }; }\n" + src.slice(start, end) + "\nwindow.shukTrack = shukTrack;", b.sandbox);
  await post(b, "property-inquiry-intake");
  b.sandbox.shukTrack("generate_lead", { form_id: "property_inquiry" });
  const pushed = b.sandbox.dataLayer.at(-1);
  ok("ה-event_id שנדחף זהה לזה שבגוף הבקשה", pushed.event_id === b.sent[0].body.event_id, pushed);
  b.sandbox.shukTrack("generate_lead", { form_id: "x" });
  const second = b.sandbox.dataLayer.at(-1);
  ok("בלי בקשה קודמת נוצר UUID חדש", UUID.test(second.event_id) && second.event_id !== pushed.event_id, second);
  ok("generate_lead נושא is_duplicate=false גם כשלא הועבר", second.is_duplicate === false);
  b.sandbox.shukTrack("generate_lead", { form_id: "x", is_duplicate: true });
  b.sandbox.shukTrack("generate_lead", { form_id: "y" });
  ok("ליד אחרי כפילות אינו יורש is_duplicate=true", b.sandbox.dataLayer.at(-2).is_duplicate === true && b.sandbox.dataLayer.at(-1).is_duplicate === false);
  b.sandbox.shukTrack("view_item", {});
  ok("אירוע אחר אינו מקבל event_id", !("event_id" in b.sandbox.dataLayer.at(-1)));
  b.sandbox.shukTrack("sign_up", { event_id: "given" });
  ok("event_id שהועבר במפורש נשמר", b.sandbox.dataLayer.at(-1).event_id === "given");
  delete b.sandbox.ShukVisitAttr;
  b.sandbox.crypto = undefined;
  ok("shukTrack אינו זורק גם בלי visit-attr ובלי crypto", b.sandbox.shukTrack("generate_lead", {}) === true);
}

{
  /* המזהה נדרך כשהתשובה חוזרת בהצלחה: שתי בקשות במקביל אינן מחליפות מזהים */
  const gates: Array<(ok: boolean) => void> = [];
  const taken: string[] = [];
  const baseSent: any[] = [];
  // fetch מקורי שממתין לשחרור ידני, מותקן לפני העטיפה
  const sandbox: any = {
    location: { pathname: "/swipe", search: "" }, document: { cookie: "" },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    crypto: globalThis.crypto, URLSearchParams, JSON, Date, Math, Object, String, Uint8Array, console,
    fetch: (_u: string, init: any) => { baseSent.push(JSON.parse(init.body)); return new Promise((res) => gates.push((ok) => res({ ok, status: ok ? 200 : 500 }))); },
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("assets/visit-attr.js"), sandbox);
  const api = sandbox.ShukVisitAttr;
  const p1 = sandbox.fetch(SB + "property-visualize", { method: "POST", body: "{}" }).then(() => taken.push(api.takeEventId()));
  const p2 = sandbox.fetch(SB + "property-inquiry-intake", { method: "POST", body: "{}" }).then(() => taken.push(api.takeEventId()));
  ok("לפני שהשרת ענה אין מזהה לקחת", api.takeEventId() === "");
  gates[1](true); await p2;
  gates[0](true); await p1;
  ok("שתי בקשות במקביל: כל תשובה לוקחת את המזהה של עצמה", taken[0] === baseSent[1].event_id && taken[1] === baseSent[0].event_id, { taken, baseSent });
  const p3 = sandbox.fetch(SB + "owner-lead-intake", { method: "POST", body: "{}" });
  gates[2](false); await p3;
  ok("בקשה שנכשלה אינה משאירה מזהה", api.takeEventId() === "");
  const p4 = sandbox.fetch(SB + "newsletter-subscribe", { method: "POST", body: "{}" });
  gates[3](true); await p4;
  ok("ניוזלטר מקבל event_id בגוף אבל אינו נדרך", UUID.test(baseSent[3].event_id) && api.takeEventId() === "");
  ok("eventId() מחזיר UUID חדש כשאין מה לקחת", UUID.test(api.eventId()));

  /* כותרות A, כותרות B, ורק אז הגוף של A: הקורא של A עדיין מקבל את המזהה של A */
  const bodies: Array<() => void> = [];
  sandbox.fetch = undefined;
  const sb2: any = { ...sandbox, fetch: (_u: string, init: any) => {
    baseSent.push(JSON.parse(init.body));
    return Promise.resolve({ ok: true, status: 200, json: () => new Promise((r) => bodies.push(() => r({ success: true }))) });
  } };
  sb2.window = sb2; sb2.globalThis = sb2; delete sb2.ShukVisitAttr;
  vm.createContext(sb2);
  vm.runInContext(read("assets/visit-attr.js"), sb2);
  const n = baseSent.length, got: string[] = [];
  const ra = await sb2.fetch(SB + "property-visualize", { method: "POST", body: "{}" });
  const rb = await sb2.fetch(SB + "property-inquiry-intake", { method: "POST", body: "{}" });
  const ja = ra.json().then(() => got.push(sb2.ShukVisitAttr.takeEventId()));
  const jb = rb.json().then(() => got.push(sb2.ShukVisitAttr.takeEventId()));
  bodies[0](); await ja;
  bodies[1](); await jb;
  ok("תשובה שנייה בין הכותרות לגוף אינה מחליפה מזהים", got[0] === baseSent[n].event_id && got[1] === baseSent[n + 1].event_id, { got });
}

{
  /* טעינה כפולה של visit-attr.js (תגית ועוד הזרקה מ-events.js) אינה מנתקת את takeEventId מהעטיפה */
  const b = browser();
  const first = b.api;
  vm.runInContext(read("assets/visit-attr.js"), b.sandbox);
  ok("טעינה שנייה אינה מחליפה את ShukVisitAttr", b.sandbox.ShukVisitAttr === first);
  await post(b, "property-inquiry-intake");
  ok("אחרי טעינה כפולה takeEventId עדיין רואה את הבקשה", b.sandbox.ShukVisitAttr.takeEventId() === b.sent[0].body.event_id);
}

/* ---------- 3א. sign_up במסלול create-own-agency (assets/crm.js) ---------- */

const crmSrc = read("assets/crm.js");
const segStart = crmSrc.indexOf("    const res = await fetch(SUPABASE_URL + '/functions/v1/create-own-agency'");
const segEnd = crmSrc.indexOf("    const wasAdopted = !!data.adopted;");
ok("קטע פתיחת המשרד נמצא ב-crm.js", segStart > 0 && segEnd > segStart);
const segment = crmSrc.slice(segStart, segEnd);
ok("sign_up מופיע בקטע פעם אחת", segment.split("event: 'sign_up'").length === 2);
ok("ב-crm.js כולו יש דחיפת sign_up אחת", crmSrc.split("event: 'sign_up'").length === 2);
ok("אין fbq בקוד שנוסף", !/fbq\(/.test(segment));

async function runCrm(reply: { status?: number; data?: any; throws?: boolean }, crmBrowser = browser({ path: "/crm", search: "?new_agency=1" })) {
  const s = crmBrowser.sandbox;
  s.fetch = ((orig) => (url: string, init: any) => {
    return orig(url, init).then(() => {
      if (reply.throws) throw new Error("network");
      const status = reply.status ?? 200;
      return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(reply.data ?? {}) };
    });
  })(s.fetch);
  Object.assign(s, {
    SUPABASE_URL: "https://x.supabase.co",
    edgeHeaders: () => ({}),
    session: { user: {} },
    agencyName: "משרד", managerName: "מנהל", license: "1234567", phone: "0500000000", serviceMarkets: ["afula"],
    btn: {}, feedback: { style: {} },
    heErr: (x: unknown) => String(x),
    sb: { auth: { getUser: () => Promise.resolve({ data: { user: { email: "" } } }) } },
    openLicenseAppeal: () => {}, showAppealPendingScreen: () => {},
  });
  // ‏העוזרים שהקטע קורא להם מוגדרים במקום אחר ב-crm.js; נטענים כמו שהם, כדי
  // שהבדיקה תרוץ על ההגדרה האמיתית (בלעדיהם ה-push נבלע ב-catch של המדידה).
  const helpers = crmSrc.indexOf("function caSignupPath(");
  const helpersEnd = crmSrc.indexOf("\n}\n", crmSrc.indexOf("function onbStep(", helpers));
  if (helpers < 0 || helpersEnd < 0) throw new Error("crm.js: לא נמצאו caSignupPath / onbStep");
  vm.runInContext(crmSrc.slice(helpers, helpersEnd + 2), s);
  s.dataLayer.length = 0;
  let outcome = "success";
  try {
    await vm.runInContext("(async () => {\n" + segment + "\n})()", s);
  } catch { outcome = "catch"; }
  return { outcome, pushes: s.dataLayer.filter((e: any) => e.event === "sign_up"), sent: crmBrowser.sent };
}

{
  const r = await runCrm({ data: { success: true } });
  ok("משרד חדש: sign_up פעם אחת", r.pushes.length === 1, r.pushes);
  const p = r.pushes[0] || {};
  ok("משרד חדש: signup_path=crm_new_agency", p.signup_path === "crm_new_agency" && p.method === "google_or_crm" && p.role === "manager" && p.page_type === "crm", p);
  ok("משרד חדש: event_id זהה לגוף הבקשה", UUID.test(p.event_id) && p.event_id === r.sent.at(-1)!.body.event_id, [p.event_id, r.sent.at(-1)!.body.event_id]);
  ok("משרד חדש: אין פרטים אישיים בדחיפה",
    Object.keys(p).sort().join() === "event,event_id,method,page_type,role,signup_path", Object.keys(p));
}
{
  const r = await runCrm({ data: { success: true, adopted: true, moved: { properties: 2 } } });
  ok("adopted: sign_up פעם אחת עם signup_path=crm_adopted_agency", r.pushes.length === 1 && r.pushes[0].signup_path === "crm_adopted_agency", r.pushes);
}
ok("403 license_not_verified: אין sign_up", (await runCrm({ status: 403, data: { error: "license_not_verified" } })).pushes.length === 0);
ok("already_has_agency: אין sign_up", (await runCrm({ status: 409, data: { error: "already_has_agency" } })).pushes.length === 0);
ok("!res.ok: אין sign_up", (await runCrm({ status: 500, data: {} })).pushes.length === 0);
ok("200 עם data.error: אין sign_up", (await runCrm({ data: { error: "db_error" } })).pushes.length === 0);
{
  const r = await runCrm({ throws: true });
  ok("catch (כשל רשת): אין sign_up", r.outcome === "catch" && r.pushes.length === 0, r);
}
{
  const b = browser({ path: "/crm", search: "?new_agency=1&gclid=" + GCLID, store: { shukClickIds: JSON.stringify({ g: { ts: Date.now(), gclid: GCLID + "OLD" } }) } });
  ok("ב-/crm לא שומרים מזהה מהכתובת", b.store.shukClickIds.includes("OLD"));
  await post(b, "create-own-agency");
  await post(b, "owner-lead-intake");
  ok("ב-/crm רק create-own-agency מסומן", b.sent[0].body.click_ids?.gclid === GCLID + "OLD" && UUID.test(b.sent[0].body.event_id), b.sent[0].body);
  ok("ב-/crm אינטייק אחר יוצא בלי תוספת", !b.sent[1].body.click_ids && !b.sent[1].body.event_id && !b.sent[1].body.visit_attr, b.sent[1].body);
}

/* ---------- 3ב. sign_up במסלול agency-signup.html ---------- */

{
  const html = read("agency-signup.html");
  const start = html.indexOf("let officeSignupTracked = false;");
  const end = html.indexOf("async function signInAfterSignup");
  ok("trackOfficeSignup נמצא", start > 0 && end > start);
  const b = browser({ path: "/agency-signup" });
  await post(b, "agency-signup");
  vm.runInContext(html.slice(start, end) + "\nwindow.trackOfficeSignup = trackOfficeSignup;", b.sandbox);
  b.sandbox.setTimeout = () => 0;
  let redirects = 0;
  b.sandbox.trackOfficeSignup(() => { redirects++; });
  b.sandbox.trackOfficeSignup(() => { redirects++; });
  const pushes = b.sandbox.dataLayer.filter((e: any) => e.event === "sign_up");
  ok("agency-signup: sign_up פעם אחת גם בשתי קריאות", pushes.length === 1, pushes.length);
  const p = pushes[0] || {};
  ok("agency-signup: signup_path ו-event_id של הבקשה", p.signup_path === "agency_signup" && p.event_id === b.sent[0].body.event_id, p);
  ok("agency-signup: eventCallback ו-eventTimeout נשארו", typeof p.eventCallback === "function" && p.eventTimeout === 800);
  ok("agency-signup: אין פרטים אישיים בדחיפה",
    Object.keys(p).sort().join() === "event,eventCallback,eventTimeout,event_id,method,page_type,role,signup_path", Object.keys(p));
  ok("agency-signup: הדחיפה רק אחרי res.ok && data.success",
    html.includes("if (res.ok && data.success) trackOfficeSignup();") &&
    html.includes("const signedIn = (res.ok && data.success) ? await signInAfterSignup"));
}

/* ---------- 4. generate_lead רק אחרי הצלחת השרת ---------- */

/* בכל טופס: הדחיפה באה אחרי בדיקת הכישלון הקרובה שלפניה, ובלי return/throw ביניהן שמדלג עליה. */
const SITES: Array<[string, string, RegExp]> = [
  ["agent.html", "form_id: 'agent_inquiry'", /if \(!res\.ok \|\| data\.error\) throw/],
  ["agent.html", "form_id: 'agent_owner_lead'", /if \(!res\.ok \|\| data\.error\) throw/],
  ["agent.html", "form_id: 'agent_saved_search'", /if \(!res\.ok \|\| data\.error\)\{/],
  ["assets/agency.js", "form_id: 'agency_owner_lead'", /if \(!res\.ok \|\| data\.error\) throw/],
  ["assets/agency.js", "form_id: 'agency_saved_search'", /if \(!res\.ok \|\| data\.error\)\{/],
  ["assets/buyer-banner.js", "form_id: 'buyer_banner'", /if \(!res\.ok \|\| data\.error\) \{/],
  ["project.html", "form_id: 'project_inquiry'", /if \(!res\.ok \|\| data\.error\)\{/],
  ["projects.html", "form_id: 'projects_interest'", /if \(!res\.ok \|\| data\.error\)\{/],
  ["assets/property.js", "form_id: 'property_owner_lead'", /if \(!res\.ok \|\| data\.error\) throw/],
  ["assets/property.js", "form_id: 'visualize'", /if \(!res\.ok \|\| out\.error\)\{/],
  ["assets/property.js", "form_id: 'mortgage'", /if \(!res\.ok \|\| data\.error\) throw/],
  ["assets/swipe.js", "form_id: 'visualize'", /if \(!x\.ok \|\| d\.error\) \{/],
];
for (const [file, marker, guard] of SITES) {
  const src = read(file);
  const at = src.indexOf(marker);
  const before = src.slice(Math.max(0, at - 4000), at);
  const m = [...before.matchAll(new RegExp(guard.source, "g"))].at(-1);
  ok(`${file} ${marker}: אחרי בדיקת הכישלון`, at > 0 && !!m, { at });
  ok(`${file} ${marker}: מופיע פעם אחת`, src.split(marker).length === 2);
}
ok("הדמיה: ליד רק כשהשרת החזיר lead_id, והדמיה חוזרת באותו נכס מסומנת is_duplicate",
  read("assets/property.js").includes("if (out.lead_id && window.shukTrack){") &&
  read("assets/property.js").includes("is_duplicate: vizLeadTracked") &&
  read("assets/swipe.js").includes("if (d.lead_id) { shukTrack('generate_lead', { form_id: 'visualize', is_duplicate: !!vizLeadSeen[p.id] });"));
ok("הדף המסחרי קורא את התשובה ומעביר is_duplicate",
  read("assets/silo-commercial.js").includes("is_duplicate: !!(d && d.duplicate)"));

/* והתנהגות: sendAgentLead האמיתי, עם שרת שנכשל ועם שרת שהצליח */
{
  const html = read("agent.html");
  const start = html.indexOf("async function sendAgentLead(payload){");
  const end = html.indexOf("\n}\n", start) + 3;
  async function run(status: number, data: any) {
    const b = browser({ path: "/agent" });
    const es = read("assets/events.js");
    vm.runInContext("function pageContext(){ return {}; }\n" + es.slice(es.indexOf("  function shukEventId(){"), es.indexOf("  window.shukTrack = shukTrack;")) + "\nwindow.shukTrack = shukTrack;", b.sandbox);
    b.sandbox.fetch = ((orig) => (u: string, i: any) => orig(u, i).then(() => ({ ok: status < 300, status, json: () => Promise.resolve(data) })))(b.sandbox.fetch);
    Object.assign(b.sandbox, { OWNER_LEAD_FUNCTION_URL: SB + "owner-lead-intake", SUPABASE_ANON_KEY: "k", leadContext: { agentSlug: "a", agencySlug: "b", city: "עפולה" } });
    vm.runInContext(html.slice(start, end) + "\nwindow.sendAgentLead = sendAgentLead;", b.sandbox);
    let threw = false;
    try { await b.sandbox.sendAgentLead({ name: "x", phone: "0500000000" }); } catch { threw = true; }
    return { threw, leads: b.sandbox.dataLayer.filter((e: any) => e.event === "generate_lead"), sent: b.sent };
  }
  const fail = await run(500, {});
  ok("בקשה שנכשלה (500): אין generate_lead", fail.threw && fail.leads.length === 0, fail.leads);
  const err = await run(200, { error: "rate_limited" });
  ok("200 עם data.error: אין generate_lead", err.threw && err.leads.length === 0, err.leads);
  const good = await run(200, { success: true });
  ok("הצלחה: generate_lead אחד, עם event_id של הבקשה",
    good.leads.length === 1 && good.leads[0].event_id === good.sent[0].body.event_id && good.leads[0].is_duplicate === false, good.leads);
  const dup = await run(200, { success: true, duplicate: true });
  ok("כפילות: is_duplicate=true", dup.leads.length === 1 && dup.leads[0].is_duplicate === true, dup.leads);
  ok("אין פרטים אישיים ב-generate_lead", !/0500000000/.test(JSON.stringify(good.leads)));
}

/* ---------- 5. clickIdsFrom בשרת ---------- */

const EV = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";
{
  const full = clickIdsFrom({ event_id: EV, click_ids: { gclid: GCLID, gbraid: GBRAID, wbraid: WBRAID, fbclid: FBCLID, fbc: "fb.1.1700000000000." + FBCLID, fbp: "fb.1.1700000000000.1234567890" } });
  ok("כל ששת הערכים וה-event_id עוברים", Object.keys(full).sort().join() === "event_id,fbc,fbclid,fbp,gbraid,gclid,wbraid", full);
  /* דוגמאות בצורה של ערכים אמיתיים: base64url, כולל מקף ותחתון */
  for (const v of ["0AAAAAoE3mQG1x2y3z4-_AbCdEfGhIjKlMnOp", "CjgKEAjw4f6zBhDRy_abc-DEF_1234567890GhIjKlMnOpQrStUvWxYz0123456789", "Cj0KCQjwhb60BhClARIsABGGtw8"]) {
    ok("תבנית המזהה אינה דוחה ערך תקין (" + v.length + " תווים)", clickIdsFrom({ click_ids: { gbraid: v, wbraid: v, gclid: v } }).gbraid === v);
  }
  const bad = clickIdsFrom({ event_id: "not-a-uuid", click_ids: { gclid: "short", gbraid: "has space in it!!", wbraid: "<script>alert(1)</script>", fbclid: "a".repeat(201), fbc: "fb.9.1.x", fbp: "fb.1.abc.def" } });
  ok("ערכים פגומים וארוכים נזרקים", Object.keys(bad).length === 0, bad);
  ok("ערך באורך המרבי עובר, אחד יותר נזרק",
    clickIdsFrom({ click_ids: { gclid: "a".repeat(200) } }).gclid?.length === 200 && !clickIdsFrom({ click_ids: { gclid: "a".repeat(201) } }).gclid);
  ok("מערכים ואובייקטים במקום מחרוזת נזרקים",
    Object.keys(clickIdsFrom({ event_id: [EV], click_ids: { gclid: [GCLID], fbclid: { a: FBCLID }, fbp: 12345678901 } })).length === 0);
  ok("click_ids שהוא מערך נזרק", Object.keys(clickIdsFrom({ click_ids: [GCLID] })).length === 0);
  ok("גוף שאינו אובייקט", Object.keys(clickIdsFrom(null)).length === 0 && Object.keys(clickIdsFrom("x")).length === 0 && Object.keys(clickIdsFrom([])).length === 0);
  const sneaky = clickIdsFrom({ event_id: EV, kind: "office_signup", row_id: EV, click_ids: { gclid: GCLID, kind: "lead", row_id: EV, id: EV, created_at: "2020-01-01", agent_id: EV, phone: "0500000000", __proto__: { fbp: "fb.1.1700000000000.1234567890" } } });
  ok("אי אפשר לכתוב לעמודה אחרת דרך click_ids", Object.keys(sneaky).sort().join() === "event_id,gclid", sneaky);
  ok("event_id מנורמל לאותיות קטנות", clickIdsFrom({ event_id: EV.toUpperCase() }).event_id === EV);
}
{
  const calls: any[] = [];
  const logs: string[] = [];
  const realWarn = console.warn;
  console.warn = (...a: unknown[]) => { logs.push(a.join(" ")); };
  const client = (result: any) => ({ from: (table: string) => ({ upsert: (row: any, opts: any) => { calls.push({ table, row, opts }); if (result === "throw") throw new Error("boom " + GCLID); return Promise.resolve(result); } }) });
  const body = { event_id: EV, click_ids: { gclid: GCLID } };
  await writeClickIds(client({ error: null }), "lead", EV, body);
  ok("writeClickIds כותב ל-ad_click_ids עם on conflict do nothing",
    calls[0].table === "ad_click_ids" && calls[0].opts.onConflict === "kind,row_id" && calls[0].opts.ignoreDuplicates === true &&
    Object.keys(calls[0].row).sort().join() === "event_id,gclid,kind,row_id", calls[0]);
  await writeClickIds(client({ error: { code: "42P01", message: "relation does not exist " + GCLID } }), "lead", EV, body);
  await writeClickIds(client("throw"), "lead", EV, body);
  ok("טבלה חסרה או חריגה אינן זורקות", true);
  ok("הערכים אינם נרשמים בלוג", !logs.join("\n").includes(GCLID) && !logs.join("\n").includes(EV), logs);
  const n = calls.length;
  await writeClickIds(client({ error: null }), "lead", EV, {});
  await writeClickIds(client({ error: null }), "lead", null, body);
  await writeClickIds(client({ error: null }), "lead", "not-uuid", body);
  ok("בלי ערכים או בלי מזהה שורה אין כתיבה", calls.length === n);
  console.warn = realWarn;
}

/* ---------- 6. מה שאסור שייכנס ---------- */

{
  const files = ["assets/visit-attr.js", "assets/events.js", "assets/crm.js", "agency-signup.html", "docs/gtm-ads-meta-import.json", "supabase/functions/_shared/visit-attr.ts"];
  for (const f of files) {
    const src = read(f);
    ok(f + ": אין userProvidedData / sha256", !/userProvidedData|sha256|enhanced_conversions/i.test(src));
  }
  const fbq = ["assets/visit-attr.js", "assets/events.js", "assets/crm.js", "agency-signup.html", "agent.html", "assets/agency.js", "assets/buyer-banner.js", "project.html", "projects.html", "assets/property.js", "assets/swipe.js"];
  ok("אין fbq בקוד האתר שנגענו בו", fbq.every((f) => !/\bfbq\s*\(/.test(read(f))));
  const mig = read("supabase/migrations/20271224100000_ad_click_ids.sql");
  ok("המיגרציה אינה נוגעת ב-leads או ב-agencies", !/alter table public\.(leads|agencies|leads_masked)\b/.test(mig) && !/create policy|create (or replace )?view/i.test(mig));
  ok("המיגרציה: RLS, revoke לשלושת התפקידים, grant ל-service_role בלבד",
    mig.includes("enable row level security") && mig.includes("revoke all on public.ad_click_ids from public, anon, authenticated") &&
    mig.includes("grant select, insert, update, delete on public.ad_click_ids to service_role") && !/grant[^;]*ad_click_ids[^;]*to (anon|authenticated)/.test(mig));
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
