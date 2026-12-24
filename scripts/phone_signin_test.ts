// כניסה ל-CRM עם הנייד: הכתובת הפנימית, המכשיר מה-User-Agent, ה-regex של ההודעה
// והכפתורים, והחיבור בין הקבצים (‏_shared/phone-signin.ts, ‏phone-signin,
// ‏whatsapp-webhook, ‏join-agency, ‏platform-mail, והמיגרציה).
// node --experimental-strip-types scripts/phone_signin_test.ts
import { readFileSync, readdirSync } from "node:fs";
import { formEmail, invoiceEmailFor, loginEmail } from "../supabase/functions/_shared/contact-email.ts";

const {
  INTERNAL_EMAIL_DOMAIN, phoneSigninEmail, isInternalEmail, deviceLabel,
  phoneSigninCode, parsePhoneSigninButton, phoneSigninMessage,
  phoneSigninVerifyReply, phoneSigninAnswerReply,
} = await import("../supabase/functions/_shared/phone-signin.ts");

let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) console.log("✓ " + name); else { failed++; console.log("✗ " + name, extra ?? ""); }
}

// --- הכתובת הפנימית ---
const id = "8E1B2C3D-0000-4000-8000-000000000001";
check("כתובת פנימית לפי הכרטיס, באותיות קטנות",
  phoneSigninEmail(id) === `m-${id.toLowerCase()}@users.shuknadlan.co.il`);
check("isInternalEmail: הכתובת הפנימית, גם ברישיות ורווחים",
  isInternalEmail(phoneSigninEmail(id)) && isInternalEmail("  M-1@USERS.SHUKNADLAN.CO.IL "));
check("isInternalEmail: לא מייל רגיל, לא הדומיין הראשי, לא דומיין שמסתיים כמוהו",
  !isInternalEmail("dana@gmail.com") && !isInternalEmail("x@shuknadlan.co.il") &&
  !isInternalEmail("x@evilusers.shuknadlan.co.il") && !isInternalEmail(null) && !isInternalEmail(""));

// --- המכשיר: רק מהרשימה הסגורה שב-phone_signin_start ---
const mig = readdirSync("supabase/migrations").find((f) => f.endsWith("_phone_signin.sql"));
const sql = readFileSync(`supabase/migrations/${mig}`, "utf8");
const m = /p_device ~ '([^']+)'/.exec(sql);
check("המיגרציה מגבילה את המכשיר ב-regex", !!m);
const allowed = new RegExp(m ? m[1] : "^$");
const UAS: [string, string][] = [
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "Chrome במחשב"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0", "Edge במחשב"],
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Safari בטלפון"],
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1", "Chrome בטלפון"],
  ["Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36", "Samsung Internet בטלפון"],
  ["Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "Chrome בטאבלט"],
  ["Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", "Safari בטאבלט"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox במחשב"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 14_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", "Safari במחשב"],
  ["curl/8.5.0", "דפדפן במחשב"],
  ["", "דפדפן במחשב"],
];
for (const [ua, want] of UAS) {
  const got = deviceLabel(ua);
  check(`מכשיר: ${want}`, got === want && allowed.test(got), got);
}
check("מכשיר: User-Agent עם טקסט של תוקף נשאר ברשימה",
  allowed.test(deviceLabel("אישור עדכון חשבון Chrome")));

// --- ההודעה והכפתורים ---
check("ההודעה שהדפדפן שולח נתפסת", phoneSigninCode(phoneSigninMessage("482193")) === "482193");
check("וריאציות: בלי רווח, בלי מקף, אותיות קטנות, נקודתיים",
  phoneSigninCode("כניסה לCRM 482193") === "482193" && phoneSigninCode("כניסה ל crm: 482193") === "482193" &&
  phoneSigninCode("כניסה ל-CRM #482193") === "482193");
check("שאלה שמזכירה כניסה ל-CRM עם מספר טלפון אינה קוד",
  phoneSigninCode("יש לי בעיה בכניסה ל-CRM 0501234567") === null && phoneSigninCode("כניסה ל-CRM 4821934") === null);
check("רווח או תו כיוון לפני ההודעה עדיין נתפסים", phoneSigninCode("  \u200fכניסה ל-CRM 482193") === "482193");
check("לא תופסת את הודעת ה-MFA ולא את אישור ההצטרפות",
  phoneSigninCode("אימות כניסה 482193") === null && phoneSigninCode("אישור הצטרפות 482193") === null);
check("ה-regex של ה-MFA לא תופס את הודעת הכניסה",
  !/אימות\s*כניסה[\s‎‏:#-]*(\d{6})/.test(phoneSigninMessage("482193")));
check("כפתור כן/לא", JSON.stringify(parsePhoneSigninButton("psi:y:482193")) === '{"yes":true,"code":"482193"}' &&
  JSON.stringify(parsePhoneSigninButton("psi:n:000001")) === '{"yes":false,"code":"000001"}');
check("כפתורים אחרים לא נתפסים",
  parsePhoneSigninButton("cpv:y:482193") === null && parsePhoneSigninButton("psi:y:4821") === null &&
  parsePhoneSigninButton(null) === null);

const ask = phoneSigninVerifyReply({ ok: true, first_name: "דנה", agency_name: "משרד א", device: "Chrome במחשב", minutes_ago: 1 }, "482193");
check("שאלה עם שני כפתורים, השם, המשרד והמכשיר",
  ask.buttons?.length === 2 && ask.text.includes("דנה") && ask.text.includes("משרד א") && ask.text.includes("Chrome במחשב"));
check("כותרות כפתורים עד 20 תווים", (ask.buttons || []).every((b) => [...b.title].length <= 20));
check("מזהי הכפתורים נתפסים בחזרה", (ask.buttons || []).every((b) => parsePhoneSigninButton(b.id)?.code === "482193"));
check("ok:false - בלי כפתורים", !phoneSigninVerifyReply({ ok: false }, "1").buttons);
check("מגבלת קצב - הודעה משלה", phoneSigninVerifyReply({ ok: false, reason: "rate_limited" }, "1").text !==
  phoneSigninVerifyReply({ ok: false }, "1").text);
check("כשל במסד - בלי כפתורים", !phoneSigninVerifyReply(null, "1").buttons);
check("תשובות לכפתור שונות זו מזו",
  new Set([phoneSigninAnswerReply({ ok: true, answer: "yes" }), phoneSigninAnswerReply({ ok: true, answer: "no" }),
    phoneSigninAnswerReply({ ok: false }), phoneSigninAnswerReply(null)]).size === 4);
const all = [ask.text, phoneSigninVerifyReply({ ok: false }, "1").text, phoneSigninVerifyReply({ ok: false, reason: "rate_limited" }, "1").text,
  phoneSigninAnswerReply({ ok: true, answer: "yes" }), phoneSigninAnswerReply({ ok: true, answer: "no" }), phoneSigninAnswerReply(null)].join(" ");
check("בלי מקף ארוך ובלי \"מתווך\" בנוסח", !/[—–]/.test(all) && !/מתווכ/.test(all));

// --- החיבור בין הקבצים ---
const fn = readFileSync("supabase/functions/phone-signin/index.ts", "utf8");
const wh = readFileSync("supabase/functions/whatsapp-webhook/index.ts", "utf8");
const ja = readFileSync("supabase/functions/join-agency/index.ts", "utf8");
const pm = readFileSync("supabase/functions/platform-mail/index.ts", "utf8");
const cfg = readFileSync("supabase/config.toml", "utf8");
check("phone-signin: verify_jwt = false עם הסבר", /\[functions\.phone-signin\]\s*\nverify_jwt = false\s+#/.test(cfg));
check("phone-signin: המכשיר מה-User-Agent, לא מגוף הבקשה",
  /p_device:\s*deviceLabel\(req\.headers\.get\("user-agent"\)\)/.test(fn) && !/body\??\.device/.test(fn));
check("phone-signin: הסוד לא נשמר, רק ה-hash (32 בתים)",
  /newInviteToken\(32\)/.test(fn) && /p_secret_hash:\s*token_hash/.test(fn) &&
  /p_secret_hash:\s*await hashInviteToken\(secret\)/.test(fn));
check("phone-signin: חשבון קיים רק עם מייל מאומת", /email_confirmed_at/.test(fn));
check("phone-signin: מוזמן/ת - הכתובת הפנימית", /phoneSigninEmail\(/.test(fn));
check("phone-signin: חשבון שנמצא בכניסה חוזרת הוא החשבון של הכרטיס", /userId !== p\.user_id/.test(fn));
check("webhook: הענף לפני זיהוי הסוכן/ת (לפני 'אימות כניסה')",
  wh.indexOf("phoneSigninCode(") > 0 && wh.indexOf("phoneSigninCode(") < wh.indexOf("--- אימות כניסה ל-CRM"));
check("webhook: הכפתור לפני זיהוי הסוכן/ת",
  wh.indexOf("parsePhoneSigninButton(") > 0 && wh.indexOf("parsePhoneSigninButton(") < wh.indexOf("--- אימות כניסה ל-CRM"));
check("join-agency: כתובת פנימית = בלי מייל",
  /const phoneAccount = isInternalEmail\(user\.email\)/.test(ja) && /const userEmail = phoneAccount \? ""/.test(ja));
check("join-agency: הקריאה למסד רק לחשבון בכתובת פנימית",
  /if \(phoneAccount\) \{\s*const \{ data: ptRow/.test(ja));
check("join-agency: השיוך מהנייד עובר ב-classifyInvite עם ההוכחה",
  /classifyInvite\(invite, member, userEmail, new Date\(\), phoneTarget\.member_id\)/.test(ja));
check("join-agency: מסלול הנייד עובר באותו שיוך כמו הקישור (שער הרישיון, bind)",
  /bindInvite\(v, "phone_signin"\)/.test(ja) && /bindInvite\(verdict, "invite"\)/.test(ja) &&
  /async function bindInvite[\s\S]*?profileGateResponse\(v\.member_id, via\)[\s\S]*?await bind\(v\.member_id/.test(ja));
check("platform-mail: מסנן כתובות פנימיות לפני השליחה",
  /filter\(\(x: string\) => !isInternalEmail\(x\)\)/.test(pm) && pm.indexOf("isInternalEmail(x)") < pm.indexOf("await sendViaGmail(to"));
check("phone-signin: מוזמן/ת - חשבון קיים שהוא כבר כרטיס או עם אימות דו-שלבי נדחה",
  /p\.kind === "invite" && await accountInUse\(db, userId\)/.test(fn) && /listFactors/.test(fn) &&
  /from\("agent_wa_2fa"\)/.test(fn));
check("phone-signin: ההתראה על כניסה נשלחת גם לוואטסאפ", /suppress_push: false/.test(fn));
check("join-agency: בקשת שיוך לפי רישיון - לא לחשבון בלי מייל",
  /if \(action === "claim"\) \{[\s\S]{0,400}if \(!userEmail\) return json\(\{ error: "email_required" \}/.test(ja));
const mo = readFileSync("supabase/functions/_shared/morning.ts", "utf8");
check("חשבונית: שירות החשבוניות לא מקבל כתובת פנימית (שני המקומות)",
  mo.includes("const invoiceTo = req.saveCard && SAVE_CARD_FIELDS && req.renewEmail ? req.renewEmail : req.clientEmail;") &&
  mo.includes("invoiceEmail(invoiceTo) ? { emails: [invoiceTo] }") &&
  (mo.match(/invoiceEmail\(req\.clientEmail\) \? \{ emails/g) || []).length === 1 &&
  !/req\.clientEmail \? \{ emails/.test(mo) && /!isInternalEmail\(email\)/.test(mo));
check("סירוב: אותו נוסח לכל כשל, והוא אומר איך מנהלים נכנסים",
  phoneSigninVerifyReply({ ok: false }, "482193").text === phoneSigninAnswerReply({ ok: false }) &&
  /מנהלי משרדים .*Google/.test(phoneSigninAnswerReply({ ok: false })));
// --- האתר (PR 3) ---
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const fe = readFileSync("assets/friendly-error.js", "utf8");
check("האתר: אותו דומיין פנימי כמו בשרת",
  crm.includes("/@" + INTERNAL_EMAIL_DOMAIN.replace(/\./g, "\\.") + "$/i"));
check("האתר: כל מזהה של הכניסה בנייד קיים ב-crm.html",
  [...new Set(crm.match(/getElementById\('phoneSignin\w+'\)/g) || [])].every((m) =>
    html.includes(`id="${m.slice(16, -2)}"`)));
check("האתר: כל מצב סופי של phone_signin_poll מקבל נוסח",
  ["not_found", "used", "denied", "expired", "not_allowed"].every((s) =>
    new RegExp(`PHONE_SIGNIN_ENDS = \\{[\\s\\S]*?\\b${s}:`).test(crm)));
check("האתר: כל קוד שגיאה של phone-signin מקבל שורה ב-RULES",
  ["rate_limited", "busy", "no_account", "link_failed", "attach_failed", "account_mismatch", "account_in_use"]
    .every((c) => fe.includes(`'${c}'`)));
check("האתר: בקשה אחת בכל רגע ורק בלשונית גלויה (token_hash ניתן פעם אחת)",
  /if \(busy \|\| document\.visibilityState !== 'visible'\) return null;/.test(crm));
check("האתר: מייל החשבון לא מוצג ולא ממולא גולמי", (crm.match(/user\?\.email \|\| ''/g) || []).length === 2);   // isPhoneAccount, contactEmail

// --- מייל וסיסמה לחשבון שנפתח בוואטסאפ (account-email) ---
const ae = readFileSync("supabase/functions/account-email/index.ts", "utf8");
const aeSql = readFileSync(
  `supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.endsWith("_account_email.sql"))}`, "utf8");
check("account-email: רק לחשבון בכתובת פנימית, ולא לכתובת פנימית",
  /if \(!isInternalEmail\(user\.email\)\) return json/.test(ae) && /\|\| isInternalEmail\(email\)\)/.test(ae));
check("account-email: הקוד קשור לחשבון ולכתובת, ונבדק לפני העדכון",
  ae.includes("`${user.id}:${email}:${code}`") &&
  ae.indexOf('"account_email_check"') < ae.indexOf("updateUserById(user.id"));
check("account-email: כתובת תפוסה מתגלה רק אחרי הקוד",
  aeSql.indexOf("return 'email_in_use'") > aeSql.indexOf("return 'code_wrong'") &&
  ae.includes("{ p_email: email }"));
check("account-email: אותו דומיין פנימי במסד", aeSql.includes("'%@" + INTERNAL_EMAIL_DOMAIN + "'"));
check("account-email: השומר רץ אחרי trg_protect_agency_member_fields (סדר אלפביתי)",
  /create trigger zz_agency_members_phone_only_guard/.test(aeSql));
check("האתר: כל קוד שגיאה של account-email מקבל שורה ב-RULES",
  ["not_phone_account", "too_soon", "code_wrong", "code_expired", "code_locked", "email_in_use",
    "email_send_failed", "phone_only_account", "weak_password", "invalid_email"].every((c) => fe.includes(`'${c}'`)));

// ‏invoiceEmailFor: יעד החשבונית. ‏loginEmail: כל השאר
{
  let asked = 0;
  // deno-lint-ignore no-explicit-any
  const dbWith = (email: string | null, error: any = null): any => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => {
      asked++;
      return Promise.resolve({ data: email === null ? null : { email }, error });
    } }) }) }),
  });
  const phone = { id: "u1", email: phoneSigninEmail("AB") };
  const same = await invoiceEmailFor(dbWith("card@x.co"), { id: "u1", email: "real@x.co" });
  check("invoiceEmailFor: מייל אמיתי כמו שהוא, בלי שאילתה", same === "real@x.co" && asked === 0);
  check("invoiceEmailFor: חשבון וואטסאפ - המייל שבכרטיס", await invoiceEmailFor(dbWith(" card@x.co "), phone) === "card@x.co");
  check("invoiceEmailFor: בלי כרטיס, כרטיס בלי מייל או שגיאה - null",
    await invoiceEmailFor(dbWith(null), phone) === null && await invoiceEmailFor(dbWith(""), phone) === null &&
    await invoiceEmailFor(dbWith(null, { message: "x" }), phone) === null);
  check("invoiceEmailFor: לעולם לא הכתובת הפנימית", await invoiceEmailFor(dbWith(phone.email), phone) === null);
  check("loginEmail: מייל אמיתי, או null לכתובת פנימית",
    loginEmail({ email: "real@x.co" }) === "real@x.co" && loginEmail(phone) === null && loginEmail({}) === null);
  const rule = String.raw`/^[\w%+'-]+(\.[\w%+'-]+)*@([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/`;
  check("formEmail: אותו כלל בטופס ובשרת",
    readFileSync(new URL("../checkout.html", import.meta.url), "utf8").includes(`${rule}i.test(email)`) &&
    readFileSync(new URL("../supabase/functions/_shared/contact-email.ts", import.meta.url), "utf8").includes(`${rule}.test(email)`));
  check("formEmail: מה שהוקלד, מנורמל",
    formEmail({ client_email: " Books@Firma.co.il " }) === "books@firma.co.il");
  check("formEmail: סימני כיוון מהדבקה מוסרים",
    formEmail({ client_email: "\u200fa.b+x@mail.firma.co.il\u200e" }) === "a.b+x@mail.firma.co.il");
  check("formEmail: ריק, פגום, כמה כתובות או כתובת פנימית - null",
    [undefined, null, {}, { client_email: 5 }, { client_email: "" }, { client_email: "a@b" }, { client_email: "a@b..co" }, { client_email: "a..b@c.co" }, { client_email: "דנה@b.co" }, { client_email: "a@b.co,c@d.co" },
      { client_email: "a@b.co c@d.co" }, { client_email: `${"a".repeat(260)}@b.co` }, { client_email: phone.email }]
      .every((b) => formEmail(b) === null));
  for (const [f, n] of [["wallet-topup", 1], ["subscription-purchase", 1], ["project-manage", 2]] as [string, number][]) {
    const src = readFileSync(new URL(`../supabase/functions/${f}/index.ts`, import.meta.url), "utf8");
    check(`${f}: המייל שהוקלד בעמוד התשלום הוא יעד החשבונית`,
      src.split("clientEmail: formEmail(body) ??").length - 1 === n);
  }
  for (const f of ["subscription-purchase", "project-manage"]) {
    const src = readFileSync(new URL(`../supabase/functions/${f}/index.ts`, import.meta.url), "utf8");
    check(`${f}: חידוש אוטומטי רק עם מייל כניסה, ולא לפי המייל שבכרטיס`,
      src.includes("const renewEmail = loginEmail(userData.user);") && src.includes("contact_email: renewEmail }") &&
      /const autoRenew = [^;]*&& !!renewEmail/.test(src));
  }
  const page = readFileSync(new URL("../checkout.html", import.meta.url), "utf8");
  check("checkout: אותו דומיין פנימי", page.includes("@" + INTERNAL_EMAIL_DOMAIN.replaceAll(".", "\\.") + "$"));
}

check("הדומיין הפנימי אחד", INTERNAL_EMAIL_DOMAIN === "users.shuknadlan.co.il" && sql.includes(INTERNAL_EMAIL_DOMAIN));

console.log(failed ? `נכשלו ${failed}` : "✓ כניסה עם הנייד: כל הבדיקות עברו");
process.exit(failed ? 1 : 0);
