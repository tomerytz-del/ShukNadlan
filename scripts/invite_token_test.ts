// אסימון ההזמנה לצוות: hash בלבד במסד, 7 ימים, התאמת כתובת קשיחה.
// ‏_shared/invite-token.ts, ומה ש-team-invite ו-join-agency עושים איתו.
// חמשת התרחישים: משתמש/ת חדש/ה, משתמש/ת קיים/ת, טוקן שפג, מייל לא תואם, טוקן שבוטל.
// node --experimental-strip-types scripts/invite_token_test.ts
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const {
  INVITE_TTL_DAYS, inviteExpiresAt, hashInviteToken, newInviteToken, classifyInvite,
} = await import("../supabase/functions/_shared/invite-token.ts");

let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) console.log("✓ " + name); else { failed++; console.log("✗ " + name, extra ?? ""); }
}

// --- hash ---
check("sha256 hex זהה ל-extensions.digest במסד", await hashInviteToken("abc")
  === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
const t1 = await newInviteToken(), t2 = await newInviteToken();
check("אסימון חדש: 48 תווי hex, ו-hash שלו", /^[0-9a-f]{48}$/.test(t1.token)
  && t1.token_hash === createHash("sha256").update(t1.token).digest("hex"));
check("שני אסימונים שונים", t1.token !== t2.token);

// --- תוקף ---
const now = new Date("2026-12-19T10:00:00Z");
check("תוקף 7 ימים", INVITE_TTL_DAYS === 7 && inviteExpiresAt(now) === "2026-12-26T10:00:00.000Z");

// --- classifyInvite ---
const inv = (o: Record<string, unknown> = {}) => ({
  id: "inv-1", agency_id: "ag-1", member_id: "m-1", contact: "Dana@Gmail.com",
  status: "pending", expires_at: "2026-12-26T10:00:00Z", ...o,
});
const mem = (o: Record<string, unknown> = {}) => ({
  id: "m-1", agency_id: "ag-1", user_id: null, released_at: null, ...o,
});

// משתמש/ת חדש/ה - חשבון שנפתח עכשיו, עם הכתובת שהוזמנה
let v: any = classifyInvite(inv(), mem(), "dana@gmail.com", now);
check("משתמש/ת חדש/ה עם הכתובת שהוזמנה: משייכים", v.kind === "bind" && v.member_id === "m-1" && v.invite_id === "inv-1", v);
// משתמש/ת קיים/ת - חשבון ותיק, אותה כתובת ברישיות אחרות ורווחים
v = classifyInvite(inv(), mem(), "  DANA@gmail.COM ", now);
check("משתמש/ת קיים/ת, אותה כתובת ברישיות אחרת: משייכים", v.kind === "bind", v);
// טוקן שפג
v = classifyInvite(inv({ expires_at: "2026-12-19T09:59:59Z" }), mem(), "dana@gmail.com", now);
check("טוקן שפג: expired, והכרטיס עדיין ממתין", v.kind === "invalid" && v.reason === "expired" && v.card_waiting === true, v);
v = classifyInvite(inv({ expires_at: now.toISOString() }), mem(), "dana@gmail.com", now);
check("פג בדיוק עכשיו = פג", v.kind === "invalid" && v.reason === "expired", v);
// מייל לא תואם
v = classifyInvite(inv(), mem(), "someone.else@gmail.com", now);
check("מייל לא תואם: לא משייכים, בקשת שיוך", v.kind === "mismatch" && v.member_id === "m-1" && v.agency_id === "ag-1", v);
v = classifyInvite(inv(), mem(), "", now);
check("חשבון בלי מייל = לא תואם", v.kind === "mismatch", v);
v = classifyInvite(inv({ contact: "dana@gmail.co" }), mem(), "dana@gmail.com", now);
check("קרוב אינו תואם (gmail.co)", v.kind === "mismatch", v);
// כניסה עם הנייד (‏phone_signin_join_target): ההוכחה מהנייד מחליפה את השוואת הכתובת, ורק אותה
v = classifyInvite(inv(), mem(), "", now, "m-1");
check("נייד מוכח לכרטיס, חשבון בלי מייל: משייכים", v.kind === "bind" && v.member_id === "m-1" && v.invite_id === "inv-1", v);
v = classifyInvite(inv(), mem(), "", now, "m-2");
check("נייד מוכח לכרטיס אחר: לא משייכים", v.kind === "mismatch", v);
v = classifyInvite(inv({ expires_at: "2026-12-19T09:59:59Z" }), mem(), "", now, "m-1");
check("נייד מוכח, הזמנה שפגה: expired", v.kind === "invalid" && v.reason === "expired", v);
v = classifyInvite(inv({ status: "revoked" }), mem(), "", now, "m-1");
check("נייד מוכח, הזמנה שבוטלה: revoked", v.kind === "invalid" && v.reason === "revoked", v);
v = classifyInvite(inv(), mem({ user_id: "u-9" }), "", now, "m-1");
check("נייד מוכח, הכרטיס כבר מחובר: used", v.kind === "invalid" && v.reason === "used", v);
v = classifyInvite(inv({ agency_id: "ag-2" }), mem(), "", now, "m-1");
check("נייד מוכח, הזמנה ממשרד אחר: not_found", v.kind === "invalid" && v.reason === "not_found", v);
// טוקן שבוטל
v = classifyInvite(inv({ status: "revoked" }), null, "dana@gmail.com", now);
check("טוקן שבוטל (והכרטיס נמחק): revoked, אין כרטיס ממתין", v.kind === "invalid" && v.reason === "revoked" && v.card_waiting === false, v);
v = classifyInvite(inv({ status: "revoked" }), mem(), "dana@gmail.com", now);
check("טוקן ישן אחרי שליחה חוזרת: revoked, הכרטיס ממתין", v.kind === "invalid" && v.reason === "revoked" && v.card_waiting === true, v);
// חד-פעמי
v = classifyInvite(inv({ status: "accepted" }), mem({ user_id: "u-1" }), "dana@gmail.com", now);
check("טוקן שנוצל: used", v.kind === "invalid" && v.reason === "used", v);
v = classifyInvite(inv(), mem({ user_id: "u-2" }), "dana@gmail.com", now);
check("כרטיס שכבר שויך: used", v.kind === "invalid" && v.reason === "used", v);
v = classifyInvite(null, null, "dana@gmail.com", now);
check("טוקן שלא נמצא: not_found", v.kind === "invalid" && v.reason === "not_found" && !v.card_waiting, v);
// משרד אחר
v = classifyInvite(inv({ agency_id: "ag-evil" }), mem(), "dana@gmail.com", now);
check("הזמנה ממשרד אחר מהכרטיס: not_found ולא שיוך", v.kind === "invalid" && v.reason === "not_found" && v.card_waiting === false, v);

// --- הקוד שמשתמש בזה: רק אינווריאנטים, לא נוסח ---
const ti = readFileSync("supabase/functions/_shared/team-invite.ts", "utf8");
check("team-invite: הזמנה חדשה נכתבת עם token_hash ובלי אסימון גלוי",
  /token:\s*null/.test(ti) && /token_hash/.test(ti) && /inviteExpiresAt\(\)/.test(ti));
check("team-invite: אין חיפוש או קריאה לפי token", !/\.eq\("token"/.test(ti) && !/select\("token"\)/.test(ti));
check("מכתב ההזמנה: לא 30 יום", !ti.includes("30 יום"));

const ja = readFileSync("supabase/functions/join-agency/index.ts", "utf8");
check("join-agency: חיפוש לפי token_hash ולא לפי token", /\.eq\("token_hash"/.test(ja) && !/\.eq\("token"/.test(ja));
check("join-agency: ההחלטה ב-classifyInvite", /classifyInvite\(/.test(ja));
const mm = ja.slice(ja.indexOf('verdict?.kind === "mismatch"'), ja.indexOf('verdict?.kind === "invalid"'));
check("אי-התאמה: בקשת שיוך, לא שיוך ולא כתיבה על הכרטיס",
  mm.length > 0 && /openClaim\(/.test(mm) && !/bind\(|fillMissingProfile\(|from\("agency_members"\)\.update/.test(mm));
check("אי-התאמה: דחייה קודמת אינה פותחת בקשה חדשה",
  mm.indexOf("mismatch_rejected") > 0 && mm.indexOf("mismatch_rejected") < mm.indexOf("openClaim("));
const decide = ja.slice(ja.indexOf('if (action === "decide")'), ja.indexOf('if (action === "set_tier")'));
// האישור עצמו ב-approveClaim / bindClaim, משותף למנהל/ת (decide) ולנייד (approveByPhone).
const approveFn = ja.slice(ja.indexOf("async function approveClaim("), ja.indexOf("async function bindClaim("));
const bindClaimFn = ja.slice(ja.indexOf("async function bindClaim("), ja.indexOf("async function claimPhoneHint("));
const byPhoneFn = ja.slice(ja.indexOf("async function approveByPhone("), ja.indexOf("try {", ja.indexOf("async function approveByPhone(")));
check("decide ואישור מהנייד עוברים דרך approveClaim",
  /approveClaim\(claim, caller\.id\)/.test(decide) && /approveClaim\(claim, null\)/.test(byPhoneFn));
check("approveClaim תופסת את הבקשה בעדכון מותנה ומחזירה ל-pending בכשל",
  /\.eq\("status", "pending"\)\.select\("id"\)/.test(approveFn) && /status: "pending"/.test(approveFn));
check("decide: רישיון מהבקשה נבדק לפי כתובת המבקש/ת ונכתב באותו update עם user_id",
  /claim\.claim_email\)/.test(bindClaimFn) && !/fillMissingProfile\(/.test(bindClaimFn)
  && /\.update\(\{ \.\.\.patchLicense, user_id: claim\.user_id/.test(bindClaimFn));
check("decide: כרטיס עם רישיון אחר - license_mismatch", /license_mismatch/.test(bindClaimFn));
check("אישור מהנייד משייך רק כרטיס ממתין, בעדכון עצמו",
  /pendingCardOnly: decidedBy === null/.test(approveFn)
  && /if \(pendingCardOnly\) upd = upd\.is\("user_id", null\)\.is\("released_at", null\)/.test(bindClaimFn));
check("אי-התאמה: רישיון אחר מזה שעל הכרטיס נדחה", /license_mismatch/.test(mm));
check("אי-התאמה: ביטול עצמי אינו נחשב דחייה", /\.neq\("decided_by", user\.id\)/.test(mm));
check("אי-התאמה: 23505 עונה 'ממתין' רק כשיש בקשה ממתינה", /23505/.test(mm) && /if \(!existing\)/.test(mm));
check("decide: אישור סוגר את שאר הבקשות לכרטיס", /\.neq\("id", claim\.id\)/.test(bindClaimFn));
check("חשבון בלי מייל: invite_invalid עם הסבר, לא שגיאה שה-CRM לא מכיר",
  /reason: "email_required"/.test(mm) && /email_required:\s*'/.test(readFileSync("assets/crm.js", "utf8")));
const bindFn = ja.slice(ja.indexOf("async function bind("), ja.indexOf("function openClaim("));
check("bind סוגר בקשות שיוך ממתינות לכרטיס", /from\("agency_member_claims"\)[\s\S]*\.eq\("member_id", memberId\)\.eq\("status", "pending"\)/.test(bindFn));

const crm = readFileSync("assets/crm.js", "utf8");
const gate = crm.slice(crm.indexOf("if (gateMode.needsLicense){"), crm.indexOf("const saved = await acceptEthicsFor(memberId)"));
check("CRM: מסך הרישיון עובר ל'ממתין לאישור' על claim_pending", gate.includes("'claim_pending'") && gate.includes("showClaimPendingScreen("));
check("CRM: טקסט ל-mismatch_rejected", /mismatch_rejected:\s*'/.test(crm));

// --- שלב 4: מקור הבקשה נשמר עליה, ותוקף הקישור בפאנל הצוות ---
check("openClaim: כל קריאה אומרת מאיזה פתח (via)",
  (ja.match(/openClaim\(\{/g) || []).length === 2
  && /openClaim\(\{[^}]*via: "invite_mismatch"/.test(ja) && /openClaim\(\{[^}]*via: "license"/.test(ja));
check("אי-התאמה: בלי שם מ-Google השער שואל שם (claim_name לא ריק)",
  /via: "invite_mismatch", agency_name[^}]*display_name: user\.user_metadata\?\.full_name/.test(ja)
  && /needsName: !data\.display_name,/.test(crm));
check("openClaim: נפתחת גם לפני המיגרציה של via (PGRST204)", /PGRST204/.test(ja));
const step3 = ja.slice(ja.indexOf("// --- 3. בקשת שיוך שכבר הוגשה"), ja.indexOf("// --- 3א."));
check("בקשה ממתינה: via חוזר בכל טעינה, ובלי רשימת עמודות שנשברת בלי העמודה",
  /select\("\*"\)/.test(step3) && /via: claim\.via/.test(step3));
const claimsUi = crm.slice(crm.indexOf("async function loadClaimRequests("), crm.indexOf("async function loadClaimRequests(") + 3000);
check("CRM: הסבר 'נפתח בכתובת אחרת' רק לבקשה שבאה מקישור (c.via), לא לפי מצב הכרטיס",
  /c\.via === 'invite_mismatch'/.test(claimsUi) && /select\('\*'\)/.test(claimsUi));
check("CRM: מסך ההמתנה לפי via מהשרת, לא קבוע",
  !/showClaimPendingScreen\([^)]*inviteMismatch: true/.test(crm));
check("CRM: תוקף הקישור מ-agency_pending_invites, ולא מהטבלה הסגורה",
  /rpc\('agency_pending_invites'\)/.test(crm) && !/from\('agency_invitations'\)/.test(crm));

const mig = readFileSync("supabase/migrations/20280429090000_agency_invites_status_and_token_cleanup.sql", "utf8");
check("מיגרציה: agency_pending_invites מחזירה רק member_id ו-expires_at (בלי אסימון)",
  /returns table \(\s*member_id\s+uuid,\s*expires_at\s+timestamptz\s*\)/.test(mig) && !/token/.test(mig.slice(mig.indexOf("create or replace function"), mig.indexOf("$$;"))));
check("מיגרציה: רק מנהל/ת פעיל/ה ולא מנותק/ת",
  /released_at is null and active and role = 'manager'/.test(mig));
check("מיגרציה: האסימון הגלוי מתרוקן וברירת המחדל שלו יורדת",
  /set token = null/.test(mig) && /alter column token drop default/.test(mig));
check("מיגרציה: ברירת מחדל של 7 ימים כמו INVITE_TTL_DAYS",
  mig.includes(`interval '${INVITE_TTL_DAYS} days'`));

console.log(failed ? `נכשלו ${failed}` : "✓ אסימון ההזמנה: כל הבדיקות עברו");
process.exit(failed ? 1 : 0);
