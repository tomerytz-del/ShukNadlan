// כפתור "בקשת חוות דעת" בכרטיס לקוח/ה ובכרטיס נכס ב-CRM: ההתנהגות והחיווט.
//   node scripts/review_invite_crm_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};

const src = readFileSync("assets/crm.js", "utf8");
const start = src.indexOf("let reviewInviteBusy");
const end = src.indexOf("/* המחיר מחושב כאן", start);
if (start < 0 || end < 0) { console.error("✗ הפונקציה לא נמצאה ב-crm.js"); process.exit(1); }
const fnSrc = src.slice(src.indexOf("function reviewRequestText"), src.indexOf("function sendReviewLinkWhatsApp")) + src.slice(start, end);

async function run(rpcResult, phone, secure = true, blocked = false) {
  const calls = { rpc: [], open: [], toast: [], copied: [] };
  const sb = { rpc: async (n, a) => { calls.rpc.push([n, a]); return rpcResult; } };
  const waLink = (p) => (String(p || "").replace(/\D/g, "").length >= 9 ? "https://wa.me/972500000000" : null);
  const win = { closed: false, close() { this.closed = true; }, location: {} };
  calls.win = win;
  const window = { location: { origin: "https://shuknadlan.co.il" }, isSecureContext: secure, open: (...a) => { calls.open.push(a); return blocked ? null : win; } };
  const navigator = { clipboard: { writeText: async (t) => { calls.copied.push(t); } } };
  const showToast = (m) => calls.toast.push(m);
  const heErr = (e) => e.message;
  const fn = new Function("sb", "waLink", "window", "navigator", "showToast", "heErr",
    fnSrc + "; return requestReviewInvite;")(sb, waLink, window, navigator, showToast, heErr);
  await fn("client", "c1", "דנה", phone);
  return calls;
}

const ok = { data: { status: "ok", invite_id: "inv-1" }, error: null };
let c = await run(ok, "050-1234567");
check("הזמנה נוצרת במסד לפי סוג ומזהה", c.rpc[0][0] === "review_invite_create" && c.rpc[0][1].p_kind === "client" && c.rpc[0][1].p_subject === "c1");
const target = decodeURIComponent(c.win.location.href || "");
check("החלון נפתח בתוך הלחיצה ומופנה לוואטסאפ עם הקישור, בלי נוסח חוות דעת", c.open.length === 1 && target.includes("/review-request?invite=inv-1") && !/5 כוכבים/.test(target) && !c.win.closed);
c = await run(ok, "");
check("בלי מספר: אין חלון, והקישור מועתק", c.open.length === 0 && c.copied[0] === "https://shuknadlan.co.il/review-request?invite=inv-1");
c = await run(ok, "0501234567", true, true);
check("חלון חסום: הקישור מועתק", c.copied.length === 1 && c.toast[0].includes("חסם"));
c = await run(ok, "", false);
check("אין העתקה: הקישור מוצג", c.copied.length === 0 && c.toast[0].includes("review-request?invite=inv-1"));
c = await run({ data: { status: "already_reviewed" }, error: null }, "0501234567");
check("כבר נכתבה: החלון נסגר והודעה אחת", c.win.closed && c.toast.length === 1 && !c.win.location.href);
c = await run({ data: { status: "not_found" }, error: null }, "0501234567");
check("לא שלכם: החלון נסגר", c.win.closed && c.toast.length === 1);
c = await run({ data: null, error: { message: "boom" } }, "0501234567");
check("שגיאת מסד מוצגת והחלון נסגר", c.win.closed && c.toast[0].includes("boom"));

check("כפתור בכרטיס הלקוח/ה, רק בקובץ של הסוכן/ת", /c\.agent_id === currentAgent\.id\)\{\s*moreItems\.push\(\{ label:'⭐ בקשת חוות דעת'[\s\S]{0,160}requestReviewInvite\('client'/.test(src));
check("אריח בכרטיס הנכס, רק לנכס של הסוכן/ת ולא בתצוגת משרד", /p\.agent_id === agentId && !officeView\)\{\s*addQuickAction\(actions, \{\s*label:'חוות דעת', icon:'star'[\s\S]{0,300}requestReviewInvite\('owner'/.test(src));
check("האייקון קיים", /\n  star: +'<path/.test(src));
check("אין מקף ארוך בטקסט החדש", !/[—–]/.test(fnSrc.replace(/\/\*[\s\S]*?\*\//g, "")));

if (failed) { console.error(`\nנכשלו ${failed}`); process.exit(1); }
console.log("\n✓ כפתור חוות דעת ב-CRM: כל הבדיקות עברו");
