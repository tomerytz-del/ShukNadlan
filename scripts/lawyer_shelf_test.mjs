/**
 * מדף עורכי הדין וחשבון בעל המקצוע: החיווט בין המסד, פונקציות ה-Edge והדפים.
 *
 * כל מה שנבדק כאן שקט כשהוא נשבר: חשבון שנפתח עם גישה למדף בלי אישור אינו שגיאה, וטבלת ארנק
 * שהדפדפן יכול לכתוב אליה מזכה כל אחד במה שירצה.
 *
 *     node --test scripts/lawyer_shelf_test.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const migDir = join(root, 'supabase/migrations');
const migrations = readdirSync(migDir).sort().map((f) => ({ f, text: readFileSync(join(migDir, f), 'utf8') }));
const accountsMig = migrations.find((m) => m.f.endsWith('_professional_accounts.sql'));
const purchaseFn = read('supabase/functions/lawyer-lead-purchase/index.ts');
const accountFn = read('supabase/functions/professional-account/index.ts');
const manageFn = read('supabase/functions/professional-manage/index.ts');
const manageHtml = read('professional-manage.html');
const crmJs = read('assets/professional-crm.js');
const crmHtml = read('professional-crm.html');
const config = read('supabase/config.toml');

test('מיגרציית החשבון קיימת, והארנק והאישור נכתבים רק מ-service_role', () => {
  assert.ok(accountsMig, 'אין מיגרציה professional_accounts');
  const t = accountsMig.text;
  assert.match(t, /revoke all on table public\.professional_accounts from public, anon, authenticated;\s*grant select on table public\.professional_accounts to authenticated;/);
  // אין policy של כתיבה ל-authenticated: shelf_enabled ו-credit_balance אינם ניתנים לעדכון מהדפדפן
  const policies = [...t.matchAll(/create policy "([^"]+)"\s+on public\.professional_accounts for (\w+)/g)];
  assert.ok(policies.length >= 1);
  for (const [, name, verb] of policies) assert.equal(verb, 'select', `policy "${name}" אינה קריאה בלבד`);
  assert.match(t, /revoke all on function public\.professional_credit_add\(uuid, numeric, text\) from public, anon, authenticated;/);
});

test('הטריגר של agency_members נועל את is_mortgage_advisor, ו-is_lawyer כבר אינו קיים', () => {
  let last = null;
  for (const m of migrations) {
    if (/create (or replace )?function public\.protect_sensitive_agency_member_fields/.test(m.text)) last = m;
  }
  assert.ok(last, 'אין הגדרה לטריגר');
  // מיגרציה מאוחרת שמעתיקה גוף ישן מוחקת נעילה בלי שגיאה, ולכן בודקים את האחרונה
  assert.match(last.text, /new\.is_mortgage_advisor := old\.is_mortgage_advisor/, `${last.f} אינה נועלת is_mortgage_advisor`);
  assert.equal(/new\.is_lawyer/.test(last.text.split(/create (or replace )?function public\.protect_sensitive_agency_member_fields/).pop()), false, 'is_lawyer הוסר');
  assert.match(accountsMig.text, /drop column if exists is_lawyer/);
});

test('יומני הכסף שורדים מחיקת חשבון (set null, לא cascade)', () => {
  const t = accountsMig.text;
  assert.match(t, /account_id uuid references public\.professional_accounts\(id\) on delete set null/);
  assert.match(t, /professional_id uuid references public\.professional_accounts\(id\) on delete set null/);
});

test('הרכישה במסד: סוג, אישור, עיר ויתרה אמיתית', () => {
  const t = accountsMig.text;
  assert.match(t, /v_acct\.kind <> 'real_estate_lawyer'[\s\S]{0,120}not_a_lawyer/);
  assert.match(t, /v_acct\.shelf_enabled is not true[\s\S]{0,120}shelf_not_approved/);
  assert.match(t, /v_lead\.city_id is not null and not exists/);
  assert.match(t, /returning credit_balance into v_balance/);
  assert.match(t, /revoke all on function public\.purchase_lawyer_lead\(uuid, uuid\) from public, anon, authenticated;/);
});

test('המדף נסגר לקהל ולעיר ב-view', () => {
  const view = accountsMig.text.match(/create or replace view public\.lawyer_leads_public as([\s\S]*?);/)[1];
  assert.match(view, /select public\.current_is_lawyer\(\)/);
  assert.match(view, /current_professional_works_city\(l\.city_id\)/);
  assert.match(view, /redact_contact_text\(l\.question, l\.full_name\)/);
  assert.match(view, /l\.status = 'new'/);
});

test('פונקציית הרכישה: JWT, MFA, חשבון בעל מקצוע, ופונקציית ה-DB היחידה', () => {
  assert.match(config, /\[functions\.lawyer-lead-purchase\]\s*verify_jwt = true/);
  assert.match(purchaseFn, /auth\.getUser\(\)/);
  assert.match(purchaseFn, /mfaGate/);
  assert.match(purchaseFn, /\.from\("professional_accounts"\)/);
  assert.match(purchaseFn, /rpc\("purchase_lawyer_lead"[\s\S]{0,80}p_account_id: account\.id/);
  assert.equal(/body\.(account_id|agent_id|p_account_id)/.test(purchaseFn), false, 'החשבון נגזר מה-JWT, לא מהגוף');
  assert.match(purchaseFn, /not_a_lawyer: 403/);
  assert.match(purchaseFn, /shelf_not_approved: 403/);
});

test('פתיחת חשבון: אסימון הכרטיסייה, בלי אישור מדף אוטומטי, וניקוי משתמש שנוצר חלקית', () => {
  assert.match(config, /\[functions\.professional-account\]\s*verify_jwt = false/);
  assert.match(accountFn, /from\("ad_placement_access"\)[\s\S]{0,80}eq\("manage_token", token\)/);
  // כתובת הכניסה היא זו שבכרטיסייה, לא כתובת מהגוף
  assert.match(accountFn, /card\.contact_email/);
  // האישור למדף אינו נקבע בפתיחה. הוא מופיע רק בהעברת ערך שמנהל/ת כבר קבע/ה בשליחה חוזרת (carried), ולעולם לא מהגוף
  const shelfLines = accountFn.replace(/\/\/.*$/gm, '').split('\n').filter((l) => /shelf_enabled/.test(l));
  assert.ok(shelfLines.length > 0 && shelfLines.every((l) => /existing\.shelf_enabled|carried|stale|keepErr|\.select\(|shelf_enabled: true/.test(l)), 'האישור למדף אינו נקבע בפתיחה: ' + shelfLines.join(' | '));
  assert.equal(/body\.shelf_enabled/.test(accountFn), false);
  assert.match(accountFn, /deleteUser\(authUser\.user\.id\)/);
  assert.match(accountFn, /terms_accepted !== true/);
  // אימות מייל: האסימון יוצא לטופס ההרשמה, ולכן המשתמש נוצר בהזמנה במייל ולא עם email_confirm וסיסמה מהגוף
  const accountCode = accountFn.replace(/\/\/.*$/gm, '');
  assert.match(accountCode, /auth\.admin\.inviteUserByEmail\(email,/);
  assert.match(accountCode, /redirectTo: `\$\{siteBaseUrl\}\/professional-crm`/);
  assert.equal(/email_confirm\s*:/.test(accountCode), false, 'משתמש שנוצר מאושר מראש מוותר על הוכחת הכתובת');
  assert.equal(/admin\.createUser/.test(accountCode), false);
  assert.equal(/body\.password/.test(accountCode), false, 'הסיסמה נקבעת אחרי הלחיצה על הקישור, לא בטופס');
  // משתמש שלא אישר לא תופס את הכתובת: בקשה חוזרת מוחקת אותו ושולחת הזמנה, לא לפני דקה, ולעולם לא משתמש מאושר
  assert.match(accountCode, /stale\.email_confirmed_at[\s\S]{0,200}account_exists/);
  assert.match(accountCode, /RESEND_AFTER_MS[\s\S]{0,200}resend_too_soon/);
  assert.match(accountCode, /deleteUser\(stale\.id\)/);
  // רק כרטיסיית בעל מקצוע חיה או ממתינה לאישור, ועיר רק בהתאמה יחידה
  assert.match(accountFn, /placement_type !== "professional_card"[\s\S]{0,120}"active", "pending_approval"/);
  assert.match(accountFn, /cities\.length === 1/);
  // manage_link: האסימון יוצא רק לפי JWT
  assert.match(accountFn, /action === "manage_link"[\s\S]{0,200}userFromRequest\(req\)/);
});

test('הדפים: הכרטיסייה מציעה חשבון לכל תחום, והאזור האישי קורא מה-view הסגור', () => {
  assert.match(manageFn, /has_account: !!acct && !accountPending/);
  assert.match(manageFn, /!au\.user\.email_confirmed_at/);
  assert.equal(/accPassword/.test(manageHtml), false, 'טופס פתיחת החשבון אינו מבקש סיסמה');
  assert.match(manageHtml, /account_pending/);
  // הנחיתה מהקישור שבמייל: type=invite נקרא לפני שה-hash נמחק, וטופס הסיסמה גובר על boot
  assert.match(crmJs, /let inviteOpen = \/\[#&\]type=invite/);
  assert.match(crmJs, /if \(inviteOpen\) \{[\s\S]{0,120}recovering = true;[\s\S]{0,160}show\('recoverCard', true\)/);
  assert.match(crmJs, /otp_expired/);
  // מ-10.11.2026 תיבת החשבון לכל תחום (לא רק עו"ד): אין סינון לפי advertiser_type לפני הצגתה
  const accountBoxCode = manageHtml.slice(manageHtml.indexOf('function renderAccountBox'), manageHtml.indexOf("el('accountForm').addEventListener"));
  assert.equal(/advertiser_type === 'real_estate_lawyer'/.test(accountBoxCode), false, 'תיבת החשבון מוגבלת לעו"ד');
  assert.match(accountBoxCode, /ACCOUNT_PITCH\[data\.card\.advertiser_type\]/);
  assert.match(crmJs, /\.from\('lawyer_leads_public'\)/);
  assert.match(crmJs, /'lawyer-lead-purchase'/);
  assert.match(crmJs, /\.eq\('sold_to_professional_id', account\.id\)/);
  // מנהל/ת פלטפורמה רואה את כל החשבונות (policy): בלי סינון לפי המשתמש maybeSingle נכשל
  assert.match(crmJs, /\.from\('professional_accounts'\)[\s\S]{0,160}\.eq\('user_id', userId\)/);
  // המדף מוצג רק לתחום שיש לו מדף (SHELF_COPY) ורק אחרי אישור
  assert.match(crmJs, /show\('shelfCard', hasShelf && account\.shelf_enabled\)/);
  assert.match(crmJs, /const SHELF_COPY = \{[\s\S]{0,80}real_estate_lawyer:[\s\S]{0,600}mortgage_advisor:/);
  // כרטיס המדף מציג את השאלה אחרי הסתרת פרטים (question_text), לא את השאלה הגולמית
  const shelfRender = crmJs.slice(crmJs.indexOf('async function loadShelf'), crmJs.indexOf('async function loadBought'));
  assert.ok(shelfRender.includes('question_text'));
  assert.equal(/\bl\.question\b(?!_)/.test(shelfRender), false);
  // אישור הרכישה מציג מחיר ותנאים לפני החיוב
  assert.match(crmHtml, /הרכישה כפופה לתנאי השימוש והתקנון/);
  assert.match(crmHtml, /<meta name="robots" content="noindex, nofollow">/);
  // מניפסט משלו: של הסוכנים נפתח על /crm (שם אין לעו"ד חשבון), והציבורי על דף הבית. גם הקישור האישי של הכרטיסייה
  assert.match(crmHtml, /<link rel="manifest" href="\/app-professional\.webmanifest">/);
  assert.match(manageHtml, /<link rel="manifest" href="\/app-professional\.webmanifest">/);
  assert.equal(/app-crm\.webmanifest/.test(crmHtml), false);
  const proManifest = JSON.parse(read('app-professional.webmanifest'));
  assert.equal(proManifest.id, '/professional-crm');
  assert.match(proManifest.start_url, /^\/professional-crm(\?|$)/);
  assert.equal('share_target' in proManifest, false);
  // אזור אישי: לא נמדד כפניות של גולשים (events.js)
  assert.equal(/assets\/events\.js/.test(crmHtml), false);
});

/* ---------- כל התחומים: מדף המשכנתאות לחשבון בעל מקצוע, ושחזור קישור העריכה (10.11.2026) ---------- */
const allKindsMig = migrations.find((m) => m.f.endsWith('_professional_accounts_all_kinds.sql'));
const mortgagePurchaseFn = read('supabase/functions/mortgage-lead-purchase/index.ts');
const signupFn = read('supabase/functions/professional-signup/index.ts');
const linkMail = read('supabase/functions/_shared/professional-link-mail.ts');

test('מדף המשכנתאות: חשבון בעל מקצוע מאושר רואה וקונה, והקונה נרשם ב-professional_id', () => {
  assert.ok(allKindsMig, 'אין מיגרציה professional_accounts_all_kinds');
  const t = allKindsMig.text;
  // השומר של ה-view (check_shelf_audience.py) מכיר גם חשבון בעל מקצוע, ורק עם shelf_enabled
  const gate = t.slice(t.indexOf('function public.current_is_mortgage_advisor'), t.indexOf('comment on function public.current_is_mortgage_advisor'));
  assert.match(gate, /from professional_accounts[\s\S]{0,200}shelf_enabled = true[\s\S]{0,80}kind = 'mortgage_advisor'/);
  assert.match(gate, /is_mortgage_advisor = true/, 'היועצים שסומנו ב-CRM ממשיכים לראות את המדף');
  // הרכישה: תחום, אישור, יתרה אמיתית, ו-service_role בלבד
  assert.match(t, /v_acct\.kind <> 'mortgage_advisor'[\s\S]{0,120}not_a_mortgage_advisor/);
  assert.match(t, /v_acct\.shelf_enabled is not true[\s\S]{0,120}shelf_not_approved/);
  assert.match(t, /insert into public\.mortgage_lead_purchases \(lead_id, professional_id, amount, status, payment_method\)/);
  assert.match(t, /revoke all on function public\.purchase_mortgage_lead_professional\(uuid, uuid\) from public, anon, authenticated;/);
  // agent_id כבר אינו not null, אבל קונה אחד חובה
  assert.match(t, /alter column agent_id drop not null/);
  assert.match(t, /check \(agent_id is not null or professional_id is not null\)/);
  // הפונקציה: בלי agency_members נופלים לחשבון בעל מקצוע, וגם שם ה-JWT ולא הגוף
  assert.match(mortgagePurchaseFn, /from\("professional_accounts"\)[\s\S]{0,600}"purchase_mortgage_lead_professional"[\s\S]{0,80}p_account_id: account\.id/);
  assert.equal(/body\.(account_id|agent_id|p_account_id)/.test(mortgagePurchaseFn), false);
  // חברות לא פעילה (או לא יועץ/ת) אינה חוסמת חשבון בעל מקצוע מאושר: הבחירה לפי כשירות, לא לפי קיום השורה
  assert.match(mortgagePurchaseFn, /agentRow\?\.active && agentRow\.is_mortgage_advisor/);
  assert.match(mortgagePurchaseFn, /account\?\.active && account\.kind === "mortgage_advisor" && account\.shelf_enabled/);
  // שחזור הקישור: בלי pending_payment (האסימון נמסר רק אחרי תשלום), ובלי * בכתובת (PostgREST מתרגם ל-%)
  assert.match(linkMail, /RECOVERABLE_STATUSES = \["active", "pending_approval", "paused"\]/);
  assert.match(linkMail, /\[\^@\\s\*%\]\+@/);
  // האזור האישי: מהארנק בלבד ליועץ/ת (אין lawyer_lead_orders למשכנתאות), וה-view הסגור
  assert.match(crmJs, /\.from\('mortgage_leads_public'\)/);
  assert.match(crmJs, /isLawyer\(\) \? 'lawyer-lead-purchase' : 'mortgage-lead-purchase'/);
  assert.match(crmJs, /mortgage_advisor: \{[\s\S]{0,300}card: false/);
  // גודל הקהל סופר גם חשבונות בעלי מקצוע, אחרת ליד משכנתאות נרשם unrouted כשיש יועץ/ת
  assert.match(t, /when 'mortgage_advisor' then \([\s\S]{0,300}from professional_accounts[\s\S]{0,120}kind = 'mortgage_advisor'/);
});

test('שחזור קישור העריכה: למייל שבכרטיסייה בלבד, עם בלם, ולמנהל/ת פלטפורמה מהפאנל', () => {
  // הקישור יוצא למייל ולא בתשובה: הדפדפן מקבל רק success/throttled
  assert.match(manageFn, /body\.action === "recover_link"[\s\S]{0,400}sendManageLinks\(supabase, email\)/);
  const recoverBlock = manageFn.slice(manageFn.indexOf('body.action === "recover_link"'), manageFn.indexOf('const token ='));
  assert.equal(/manage_token/.test(recoverBlock), false, 'האסימון יוצא בתשובה');
  assert.match(linkMail, /link_sent_at/);
  assert.match(linkMail, /RESEND_AFTER_MS = 10 \* 60_000/);
  // תבנית מילולית: "a_b@x.il" לא יקבל את המפתח של "aXb@x.il"
  assert.match(linkMail, /\.ilike\("contact_email", likeLiteral\(email\)\)/);
  assert.match(signupFn, /\.ilike\("contact_email", likeLiteral\(email\)\)/);
  assert.match(linkMail, /replace\(\/\[\\\\%_\]\/g/);
  assert.match(manageHtml, /action:'recover_link'/);
  // הרשמה חוזרת לאותו מייל: אין כרטיסייה כפולה, הקישור של הקיימת נשלח
  assert.match(signupFn, /\.in\("status", \["active", "pending_approval"\]\)[\s\S]{0,200}card_exists/);
  assert.match(read('professional-signup.html'), /card_exists/);
  // הפאנל: הקישור רק למנהל/ת פלטפורמה, ורק של כרטיסיית בעל מקצוע
  const t = allKindsMig.text;
  assert.match(t, /function public\.admin_professional_card_manage_link[\s\S]{0,400}current_is_platform_admin\(\)[\s\S]{0,400}placement_type = 'professional_card'/);
  assert.match(t, /revoke all on function public\.admin_professional_card_manage_link\(uuid\) from public, anon, authenticated;/);
  assert.match(read('assets/crm.js'), /rpc\('admin_professional_card_manage_link'/);
  // העמוד הציבורי אומר איך עורכים
  assert.match(read('professional.html'), /class="owner-note"[\s\S]{0,200}\/professional-crm[\s\S]{0,200}\/professional-manage/);
});

test('כניסה עם Google: חשבון לפי הכרטיסייה שבכתובת המאומתת, אחרי אישור תנאים, ולא מהגוף', () => {
  const claim = accountFn.slice(accountFn.indexOf('body.action === "claim_by_login"'), accountFn.indexOf('const token ='));
  assert.ok(claim.length > 200, 'אין claim_by_login');
  // הזהות מה-JWT, והכתובת חייבת להיות מאושרת (Google מאשרת; סיסמה אחרי מייל האישור)
  assert.match(claim, /userFromRequest\(req\)/);
  assert.match(accountFn, /async function userFromRequest[\s\S]{0,400}auth\.getUser\(\)/);
  assert.match(claim, /email_confirmed_at \|\| user\.confirmed_at/);
  assert.equal(/body\.email/.test(claim), false, 'הכתובת מה-JWT, לא מהגוף');
  // הכרטיסייה לפי הכתובת, מילולית, ורק חיה או ממתינה
  assert.match(claim, /\.ilike\("contact_email", likeLiteral\(email\)\)/);
  assert.match(claim, /\.in\("status", \["active", "pending_approval", "paused"\]\)/);
  // כשל במסד הוא 500 ולא "אין כרטיסייה" (no_card מוציא את המשתמש/ת ושולח להרשמה)
  assert.match(claim, /if \(mineErr\) return json\(\{ error: "db_error"/);
  assert.match(claim, /if \(cardsErr\) return json\(\{ error: "db_error"/);
  // תנאים לפני יצירה, אישור מדף לא נקבע כאן, חשבון מאושר של אחר/ת אינו מחובר שוב, והזמנה שלא נלחצה מפנה מקום
  assert.match(claim, /terms_accepted !== true[\s\S]{0,120}terms_not_accepted/);
  assert.equal(/terms_required/.test(claim), false, 'ענף דו-שלבי שאיש אינו קורא');
  // הזמנה שלא נלחצה: העיר והאישור שלה עוברים ואין התראה שנייה; כשל ב-Auth API הוא 500 ולא "תפוס"
  assert.match(claim, /stale\?\.city_id \?\? await cityIdForRegion/);
  assert.match(claim, /if \(stale\) \{[\s\S]{0,300}shelf_enabled: true[\s\S]{0,200}\} else \{\s*await announceProfessionalAccount/);
  assert.match(claim, /if \(auErr\) return json\(\{ error: "auth_error"/);
  assert.match(accountFn, /async function userFromRequest/);
  // האישור למדף אינו נקבע בכניסה: shelf_enabled נכתב רק מערך שהועבר מהזמנה שלא נלחצה (stale), לעולם לא מהגוף
  assert.equal(/body\.shelf_enabled/.test(claim), false);
  assert.ok(claim.split('\n').filter((l) => /shelf_enabled: true/.test(l)).every((l) => /update\(\{ shelf_enabled: true \}\)/.test(l)));
  assert.match(claim, /!au\.user\.email_confirmed_at[\s\S]{0,120}stale = \{ userId: au\.user\.id/);
  assert.match(claim, /sawTaken[\s\S]{0,120}card_has_account/);
  // עיר ושורת החשבון בעוזר אחד לשני המסלולים
  assert.match(accountFn, /async function cityIdForRegion/);
  assert.equal((accountFn.match(/accountRowFromCard\(card\)/g) || []).length, 2);
  // צעד אחד: הכניסה היא האישור (השורה "בכניסה אתם מאשרים את תנאי השימוש" במסך), ואין מסך ביניים.
  // מי שאין לו/ה כרטיסייה יוצא/ת מיד, ולא נשאר/ת מחובר/ת לכל האתר
  assert.match(crmHtml, /בכניסה אתם מאשרים את <a href="\/terms"/);
  assert.match(crmJs, /callAccount\(\{ terms_accepted: true \}, session\.access_token\)/);
  assert.equal(/claimCard|claimTerms|setSession/.test(crmJs), false, 'מסך ביניים לאישור תנאים');
  // סוכן/ת בלי כרטיסייה בכתובת שלו/ה לא מנותק/ת מה-CRM (אותו אחסון): מסבירים ומפנים, ורק מי שאין לו/ה פרופיל יוצא.
  // הבדיקה מבנית (סדר ותוכן) ולא חלון תווים: הבדיקה נעשית לפני היציאה, ושגיאת שאילתה היא "לא יודעים" ולא "לא סוכן/ת"
  const terminalBlock = crmJs.slice(crmJs.indexOf('if (terminal) {'));
  const iCheck = terminalBlock.indexOf('hasAgentProfile(session.user.id)');
  const iNote = terminalBlock.indexOf('showAgentNote(session, data.error)');
  const iNull = terminalBlock.indexOf('agent === null');
  const iSignOut = terminalBlock.indexOf("signOut({ scope: 'local' })");
  assert.ok(iCheck > 0 && iNote > iCheck && iNull > iNote && iSignOut > iNull, 'הבדיקה חייבת לבוא לפני היציאה, ו-null לא יוצא');
  const hasAgentFn = crmJs.slice(crmJs.indexOf('async function hasAgentProfile'), crmJs.indexOf('function showAgentNote'));
  assert.match(hasAgentFn, /\.eq\('active', true\)/, 'רק שורה פעילה');
  assert.match(hasAgentFn, /if \(error\) return null/, 'שגיאת שאילתה אינה "לא סוכן/ת"');
  assert.match(hasAgentFn, /catch \(e\) \{ return null; \}/);
  // הכרטיס נעלם כשמציגים כרטיס אחר, ויש ממנו דרך החוצה
  assert.match(crmJs, /if \(on && id !== 'agentCard'\) el\('agentCard'\)\.hidden = true/);
  assert.match(crmJs, /el\('agentSwitch'\)\.addEventListener\('click'/);
  assert.match(crmHtml, /id="agentSwitch"/);
  assert.match(crmHtml, /id="agentCard"[\s\S]{0,900}href="\/crm">חזרה ל-CRM/);
  // חזרה מקישור איפוס סיסמה נקראת מהכתובת (האירוע מגיע אחרי getSession), ושגיאת Google בעברית
  assert.match(crmJs, /let recovering = \/\[#&\]type=recovery/);
  assert.match(crmJs, /errText\(\{ message: oauthError\.description \|\| oauthError\.code \}\)/);
  // השער: שכחתי סיסמה, קישור העריכה שאבד, ותמיכה בוואטסאפ למספר של הפלטפורמה (data-site-contact)
  assert.match(crmHtml, /id="forgotBtn"/);
  assert.match(crmHtml, /href="\/professional-manage">איבדתם את קישור העריכה\?/);
  assert.match(crmHtml, /id="supportWa" data-site-contact href="https:\/\/wa\.me\/972546929991/);
  assert.match(read('professional-manage.html'), /wa\.me\/972546929991[^"]*" target="_blank" rel="noopener noreferrer" data-site-contact/);
  // כשל זמני אינו "אין כרטיסייה": רק no_card וחבריו מוציאים
  assert.match(crmJs, /const terminal = data\.error === 'no_card'/);
  assert.match(crmJs, /catch \(err\) \{\s*return \{ ok: false, data: \{ error: 'network' \} \}/);
  // קריאת השגיאה וניקוי הכתובת מהעותק המשותף ב-auth-return.js, לא עותק חמישי
  assert.match(crmJs, /AuthReturn\.readError\(\)/);
  assert.match(crmJs, /AuthReturn\.cleanUrl\(\)/);
  assert.match(read('assets/auth-return.js'), /readError: readError,\s*cleanUrl: cleanUrl,/);
  // הדף: כפתור Google כמו אצל הסוכנים (select_account, redirectTo בלי query, AuthReturn.remember לפני)
  assert.match(crmHtml, /id="googleLoginBtn"/);
  assert.match(crmHtml, /<script src="assets\/auth-return\.js"><\/script>\s*<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/);
  assert.match(crmJs, /AuthReturn\.remember\(\)[\s\S]{0,120}signInWithOAuth\(\{[\s\S]{0,200}prompt: 'select_account'/);
  assert.match(crmJs, /redirectTo: location\.origin \+ location\.pathname/);
  // בלי חשבון: הצעה לפתוח לפי הכרטיסייה, ולא יציאה שקטה; התשובה של Google יורדת מהכתובת
  assert.match(crmJs, /if \(!account\) \{[\s\S]{0,300}offerClaim\(session\)/);
  assert.match(crmJs, /action: 'claim_by_login'/);
  assert.match(crmJs, /cleanAuthParamsFromUrl\(\)/);
  assert.match(crmJs, /access_denied\|cancel/);
});

test('מדף עורכי הדין אינו יושב ב-CRM של הסוכנים', () => {
  // תוויות התור "לידים ללא יעד" (סוג, סיבה ומקור) הן תצוגת ניתוב של מנהל/ת הפלטפורמה, לא מדף: הן מותרות. כל השאר אסור.
  const crmNoRoutingLabels = read('assets/crm.js')
    .replace(/real_estate_lawyer:'עו״ד מקרקעין'/, '')
    .replace(/^\s*lawyer:\s*'שאלה לעו"ד',?$/gm, '')
    .replace(/^\s*no_lawyer_in_city:'[^']*',?$/gm, '')
    .replace(/^\s*property_page_lawyer_question:'[^']*',?$/gm, '');
  assert.equal(/lawyer/i.test(crmNoRoutingLabels), false, 'קוד של מדף עורכי הדין בתוך ה-CRM של הסוכנים');
  assert.equal(/lawyer/i.test(read('crm.html')), false);
});

/* ---------- חיוב ישיר בכרטיס (lawyer_lead_orders) ---------- */
const orderMig = migrations.find((m) => m.f.endsWith('_lawyer_lead_card_orders.sql'));
const checkoutFn = read('supabase/functions/lawyer-lead-checkout/index.ts');
const callbackFn = read('supabase/functions/wallet-topup-callback/index.ts');

test('הזמנות הכרטיס: הטבלה סגורה לכתיבה, והפונקציות service_role בלבד', () => {
  assert.ok(orderMig, 'אין מיגרציית lawyer_lead_card_orders');
  const t = orderMig.text;
  assert.match(t, /revoke all on table public\.lawyer_lead_orders from public, anon, authenticated;\s*grant select on table public\.lawyer_lead_orders to authenticated;/);
  const policies = [...t.matchAll(/create policy "([^"]+)"\s+on public\.lawyer_lead_orders for (\w+)/g)];
  assert.ok(policies.length >= 1);
  for (const [, name, verb] of policies) assert.equal(verb, 'select', `policy "${name}" אינה קריאה בלבד`);
  for (const sig of [
    'start_lawyer_lead_order\\(uuid, uuid\\)',
    'complete_lawyer_lead_order\\(uuid, numeric, text, text, text\\)',
    'fail_lawyer_lead_order\\(uuid, text\\)',
    'purchase_lawyer_lead\\(uuid, uuid\\)',
  ]) {
    assert.match(t.replace(/\s+/g, ' '), new RegExp(`revoke all on function public\\.${sig} from public, anon, authenticated; grant execute on function public\\.${sig} to service_role;`), sig);
  }
  // רשומת החיוב שורדת מחיקת ליד וחשבון
  assert.match(t, /lead_id\s+uuid references public\.lawyer_leads\(id\) on delete set null/);
  assert.match(t, /professional_id\s+uuid references public\.professional_accounts\(id\) on delete set null/);
});

test('הליד שמור לאחר/ת: start, הארנק וה-view מכבדים את השמירה', () => {
  const t = orderMig.text;
  // start ו-purchase דוחות ליד שמור לאחר/ת
  assert.equal((t.match(/'error', 'lead_reserved'/g) || []).length, 2, 'start_lawyer_lead_order ו-purchase_lawyer_lead חייבות לדחות ליד שמור');
  // חסם על שמירות פתוחות
  assert.match(t, /v_open >= 3/);
  // ה-view: העמודה בסוף, והשומרים נשארים (check_shelf_audience בודק את האחרונה)
  assert.match(t, /create or replace view public\.lawyer_leads_public as[\s\S]*reserved_by_other[\s\S]*current_is_lawyer\(\)[\s\S]*current_professional_works_city/);
  assert.match(t, /where l\.status = 'new'/);
});

test('complete_lawyer_lead_order: משווה סכום, ושולם-בלי-ליד הוא refund_needed ולא מכירה כפולה', () => {
  const body = orderMig.text.split('create or replace function public.complete_lawyer_lead_order')[1].split('create or replace function public.fail_lawyer_lead_order')[0];
  assert.match(body, /p_verified_amount <> v_order\.amount/);
  // אי-התאמת סכום אחרי גבייה היא refund_needed (הכסף נגבה), לא failed שקט
  assert.match(body.split('p_verified_amount <> v_order.amount')[1].split('התשלום אומת')[0], /status = 'refund_needed'/);
  assert.equal(/status = 'failed'/.test(body), false, 'complete לעולם אינה מסמנת failed אחרי גבייה');
  assert.match(body, /for update/);
  for (const reason of ['lead_sold_to_other', 'already_owned', 'lead_reserved_by_other', 'lead_not_available', 'lead_deleted', 'account_deleted']) {
    assert.ok(body.includes(`'${reason}'`), `חסרה סיבה ${reason}`);
  }
  // בשורת הרכישה נרשם המחיר הנקוב ולא הסכום כולל מע"מ, כמו ברכישה מהארנק
  assert.match(body, /v_order\.amount_before_vat, 'success', 'card', p_order_id/);
  // הארנק אינו נוגע: זה חיוב בכרטיס
  assert.equal(/credit_balance/.test(body), false);
});

test('lawyer-lead-checkout: JWT ו-MFA, החשבון מה-JWT, הסכום מהמסד, פרטי פונה רק אחרי success', () => {
  assert.match(config, /\[functions\.lawyer-lead-checkout\]\s*\nverify_jwt = true/);
  assert.match(checkoutFn, /auth\.getUser\(\)/);
  assert.match(checkoutFn, /mfaGate\(authHeader\)/);
  assert.match(checkoutFn, /\.eq\("user_id", userData\.user\.id\)/);
  // הסכום נקבע ב-start_lawyer_lead_order. אין קריאה של amount/price מה-body
  assert.equal(/body\??\.(amount|price)/.test(checkoutFn), false);
  assert.match(checkoutFn, /amount: Number\(started\.amount\)/);
  // כתובות ההחזרה נושאות order_id בלבד, בלי אסימון
  assert.match(checkoutFn, /lead_payment=success&order_id=\$\{orderId\}/);
  assert.equal(/successUrl:[^\n]*token/i.test(checkoutFn), false);
  // הזמנה של אחר/ת נראית כלא קיימת, והפרטים רק ממצב success
  assert.match(checkoutFn, /order\.professional_id !== account\.id/);
  assert.match(checkoutFn, /if \(order\.status !== "success"\)/);
  // כישלון בפתיחת הטופס משחרר את הליד
  assert.match(checkoutFn, /fail_lawyer_lead_order/);
  // הפונקציה אינה סוגרת תשלום בעצמה
  assert.equal(/complete_lawyer_lead_order/.test(checkoutFn), false);
});

test('start: הזמנה פתוחה בחלון התשלום נמשכת (גם אחרי פקיעת השמירה), והשמירה מתחדשת', () => {
  const body = orderMig.text.split('create or replace function public.start_lawyer_lead_order')[1].split('create or replace function public.complete_lawyer_lead_order')[0];
  assert.match(body, /status = 'pending' and created_at > now\(\) - interval '180 minutes'/);
  assert.match(body, /update public\.lawyer_lead_orders set reserved_until = v_until/);
});

test('התראת ההחזר נשלחת שוב עד שיצאה (refund_alerted_at), וה-reconcile סורק אותה', () => {
  assert.match(orderMig.text, /refund_alerted_at\s+timestamptz/);
  assert.match(callbackFn, /\.eq\("status", "refund_needed"\)\s*\.is\("refund_alerted_at", null\)/);
  const alertTs = read('supabase/functions/_shared/platform-signup-alert.ts');
  assert.match(alertTs, /if \(sent\) \{[\s\S]*refund_alerted_at/);
});

test('ה-cron של ה-reconcile מכיר את lawyer_lead_orders (אחרת תשלום שאבד לא יתיישב)', () => {
  // ההגדרה האחרונה של wallet-topup-reconcile היא הקובעת
  let last = null;
  for (const m of migrations) if (m.text.includes("cron.schedule('wallet-topup-reconcile'")) last = m;
  assert.ok(last, 'אין תזמון reconcile');
  assert.match(last.text, /exists \(select 1 from public\.lawyer_lead_orders\s+where status = 'pending'\)/, `${last.f} אינה סורקת lawyer_lead_orders`);
  assert.match(last.text, /lawyer_lead_orders\s+where status = 'refund_needed' and refund_alerted_at is null/, `${last.f} אינה מעירה את ה-reconcile על החזר שלא הותרע`);
});

test('wallet-topup-callback: lawyer_lead הוא סוג, ו-refund_needed מתריע למנהל/ת', () => {
  assert.match(callbackFn, /lawyer_lead: \{\s*table: "lawyer_lead_orders",\s*complete: "complete_lawyer_lead_order",\s*fail: "fail_lawyer_lead_order"/);
  assert.match(callbackFn, /ALL_KINDS: OrderKind\[\] = \[[^\]]*"lawyer_lead"/);
  assert.match(callbackFn, /result\?\.error === "refund_needed"[\s\S]*announceLawyerLeadRefundNeeded/);
});

test('הדף: תשלום בכרטיס דרך lawyer-lead-checkout, ליד שמור לאחר/ת מסומן "בטיפול", וחזרה מהתשלום נשאלת בשרת', () => {
  assert.match(crmJs, /functions\/v1\/lawyer-lead-checkout/);
  assert.match(crmJs, /reserved_by_other/);
  assert.match(crmJs, /action: 'status', order_id: orderId/);
  assert.match(crmHtml, /id="buyCard"/);
  // אין "התשלום הצליח" לפי כתובת החזרה: ההצלחה נקבעת רק מתשובת השרת
  assert.match(crmJs, /data\.status === 'success'/);
});

/* ---------- קליטת "שאלה לעו"ד" עם אימות וואטסאפ ---------- */
const intakeMig = migrations.find((m) => m.f.endsWith('_lawyer_lead_intake.sql'));
const intakeFn = read('supabase/functions/lawyer-lead-intake/index.ts');
const waFile = read('supabase/functions/_shared/lawyer-lead-wa.ts');
const webhook = read('supabase/functions/whatsapp-webhook/index.ts');
const opsConfig = read('ops_agent/config.py');
const propertyHtml = read('property.html');
const propertyJs = read('assets/property.js');

test('הקליטה במסד: נייד ישראלי בלבד, נכס פעיל, ליד נכנס pending, ופונקציות service_role בלבד', () => {
  assert.ok(intakeMig, 'אין מיגרציית lawyer_lead_intake');
  const t = intakeMig.text;
  const submit = t.split('create or replace function public.lawyer_lead_submit')[1].split('create or replace function public.lawyer_lead_wa_verify')[0];
  assert.match(submit, /\^9725\[0-9\]\{8\}\$/, 'חסר נייד ישראלי');
  assert.match(submit, /p\.status = 'active'/, 'חסר נכס פעיל');
  assert.match(submit, /'pending'/);
  assert.equal(/status\s*=\s*'new'\s*,?\s*\n?\s*wa_verify/.test(submit), false, 'קליטה לא מעלה למדף');
  // בלם הצפה
  assert.match(submit, /v_n >= 5/);
  assert.match(submit, /v_n >= 20/);
  assert.match(submit, /v_n >= 200/);
  for (const sig of [
    'lawyer_lead_submit\\(uuid, text, text, text, text, text\\)',
    'lawyer_lead_wa_verify\\(text, text\\)',
    'lawyer_lead_verified\\(uuid\\)',
  ]) {
    assert.match(t.replace(/\s+/g, ' '), new RegExp(`revoke all on function public\\.${sig} from public, anon, authenticated; grant execute on function public\\.${sig} to service_role;`), sig);
  }
});

test('האימות: המספר שממנו נשלחה ההודעה הוא ההוכחה, והליד עולה למדף רק אחריו', () => {
  const verify = intakeMig.text.split('create or replace function public.lawyer_lead_wa_verify')[1].split('create or replace function public.lawyer_lead_verified')[0];
  // התאמה לפי הנייד (from של Meta), לא רק לפי הקוד
  assert.match(verify, /phone_e164 = p_from/);
  assert.match(verify, /wa_verify_requested_at > now\(\) - interval '30 minutes'/);
  assert.match(verify, /set status = 'new', phone_verified_at = now\(\), wa_verify_nonce = null/);
  // רישום ניתוב: אין עו"ד בעיר = unrouted עם סיבה, שמתריע למנהל/ת
  assert.match(verify, /'lawyer', 'lawyer_leads'/);
  assert.match(verify, /'no_lawyer_in_city'/);
});

test('ההתראה לסוכן/ת הנכס: מקושרת לנכס, ובלי שם, טלפון או שאלה (הם המוצר)', () => {
  const verify = intakeMig.text.split('create or replace function public.lawyer_lead_wa_verify')[1].split('create or replace function public.lawyer_lead_verified')[0];
  const notif = verify.split('insert into public.notifications')[1].split('end if;')[0];
  assert.match(notif, /related_property_id/);
  assert.match(notif, /v_lead\.property_id/);
  for (const forbidden of ['v_lead.full_name', 'v_lead.phone', 'v_lead.question', 'v_lead.email']) {
    assert.equal(notif.includes(forbidden), false, `ההתראה לסוכן/ת חושפת ${forbidden}`);
  }
});

test('התראות חיות במיגרציה נושאות suppress_push = false (check_notification_backfill.py)', () => {
  const inserts = [...intakeMig.text.matchAll(/insert into (?:public\.)?notifications \(([^)]*)\)/g)];
  assert.ok(inserts.length >= 3);
  for (const [, cols] of inserts) assert.match(cols, /suppress_push/, `insert בלי suppress_push: (${cols})`);
});

test('data_retention_run מכסה את lawyer_leads, ולא כותבת לעמודה המחושבת', () => {
  const fn = intakeMig.text.split('create or replace function public.data_retention_run()')[1];
  assert.match(fn, /from public\.lawyer_leads/);
  const upd = fn.split('update public.lawyer_leads')[1].split(';')[0];
  assert.match(upd, /full_name = 'נמחק', phone = '', email = null/);
  assert.equal(/phone_e164/.test(upd), false, 'phone_e164 מחושבת (generated)');
  // question עם CHECK של 10 תווים: מוחלפת בטקסט ולא ב-null
  assert.match(upd, /question = '[^']{10,}'/);
  // ליד פתוח שנמחק יוצא מהמדף: lawyer_leads_public מסנן רק status = 'new', וליד מרוקן היה נמכר בלי טלפון
  assert.match(upd, /status = case when status in \('pending', 'new'\) then 'archived' else status end/);
});

test('ליד שלא אומת נמחק אחרי 7 ימים גם בלי תנועה (cron), ושליחה חוזרת מעדכנת את השאלה', () => {
  const t = intakeMig.text;
  assert.match(t, /create or replace function public\.lawyer_lead_purge_unverified\(\)/);
  assert.match(t, /status = 'pending' and created_at < now\(\) - interval '7 days'/);
  assert.match(t, /cron\.schedule\(\s*'lawyer-leads-purge-unverified'/);
  assert.match(t.replace(/\s+/g, ' '), /revoke all on function public\.lawyer_lead_purge_unverified\(\) from public, anon, authenticated; grant execute on function public\.lawyer_lead_purge_unverified\(\) to service_role;/);
  // שליחה חוזרת בתוך דקה: אותו nonce, אבל התוכן מתעדכן
  const submit = t.split('create or replace function public.lawyer_lead_submit')[1].split('create or replace function public.lawyer_lead_wa_verify')[0];
  assert.match(submit, /לחיצה כפולה או תיקון מהיר[\s\S]*update public\.lawyer_leads\s+set full_name = v_name, email = v_email, question = v_question/);
});

test('תור "לידים ללא יעד" סופר קהל לליד עו"ד לפי העיר שלו, והתוויות ב-CRM ובטיפוסים מכירות אותו', () => {
  assert.match(intakeMig.text, /create or replace view public\.lead_routing_open[\s\S]*when l\.lead_kind = 'lawyer'[\s\S]*ll\.city_id is null/);
  const crmJsSrc = read('assets/crm.js');
  assert.match(crmJsSrc, /UNROUTED_KIND_LABELS = \{[\s\S]*lawyer:/);
  assert.match(crmJsSrc, /no_lawyer_in_city:/);
  assert.match(crmJsSrc, /property_page_lawyer_question:/);
  assert.match(crmJsSrc, /LX_KINDS = \{[\s\S]*lawyer:/);
  const ts = read('supabase/functions/_shared/lead-routing.ts');
  assert.match(ts, /export type LeadKind = [^;]*"lawyer"/);
  assert.match(ts, /export type LeadTable = [^;]*"lawyer_leads"/);
});

test('הדף: פתיחה מחדש של המודאל מחזירה את כפתור השליחה', () => {
  const open = propertyJs.split('function lqOpen(){')[1].split('function lqClose')[0];
  assert.match(open, /lqBtn\.disabled = false/);
});

test('רישום הניתוב מכיר ליד עו"ד (lead_kind ו-lead_table)', () => {
  assert.match(intakeMig.text, /lead_kind in \('agent_owner','agent_buyer','mortgage_advisor','lawyer'\)/);
  assert.match(intakeMig.text, /lead_table in \('leads','saved_searches','mortgage_leads','lawyer_leads'\)/);
});

test('lawyer-lead-intake: ציבורית עם בלם, ומחזירה רק "אומת" ב-status', () => {
  assert.match(config, /\[functions\.lawyer-lead-intake\]\s*\nverify_jwt = false/);
  assert.match(opsConfig, /"lawyer-lead-intake"/, 'חייבת להיות מוצהרת פומבית ב-PUBLIC_EDGE_FUNCTIONS');
  assert.match(intakeFn, /hashIp\(clientIp\(req\)/);
  assert.match(intakeFn, /MAX_BODY/);
  // status: מחזיר {verified} בלבד
  const status = intakeFn.split('body?.action === "status"')[1].split('body?.action !== "submit"')[0];
  assert.match(status, /return json\(\{ verified: data === true \}\)/);
  assert.equal(/full_name|phone|question/.test(status), false);
  // שגיאת מסד אינה מחזירה את הטקסט שלה לגולש/ת
  assert.equal(/detail:\s*error\.message/.test(intakeFn), false);
});

test('whatsapp-webhook תופס "אימות שאלה" לפני זיהוי הסוכן/ת', () => {
  const call = webhook.indexOf('handleLawyerLeadVerify(supabase');
  // הזיהוי בתוך handleMessage, לא שאילתה אחרת לפי טלפון שיושבת מוקדם יותר בקובץ.
  const agentLookup = webhook.indexOf('.eq("phone_e164", from)', webhook.indexOf('async function handleMessage('));
  assert.ok(call > 0, 'הוובהוק אינו קורא ל-handleLawyerLeadVerify');
  assert.ok(agentLookup > 0 && call < agentLookup, 'הקריאה חייבת לבוא לפני השאילתה על agency_members, אחרת הפונה מקבל/ת "איני מזהה את מספר הטלפון שלך"');
  assert.match(waFile, /אימות\\s\*שאלה/);
  assert.match(waFile, /lawyer_lead_wa_verify/);
});

test('הדף: הקישור לוואטסאפ מסווג כמספר האתר, וההצלחה נקבעת רק מתשובת השרת', () => {
  assert.match(propertyHtml, /id="lqWaBtn" data-site-contact/);
  assert.match(propertyJs, /functions\/v1\/lawyer-lead-intake/);
  assert.match(propertyJs, /action:'status', lead_id: leadId/);
  assert.match(propertyJs, /data\.verified === true\) lqShowDone/);
  // הדיסקליימרים בטופס
  assert.match(propertyHtml, /אינה יוצרת יחסי עורך דין-לקוח/);
  assert.match(propertyHtml, /אל תשלחו סיסמאות, פרטי תשלום או מסמכי זהות/);
  assert.match(propertyHtml, /הסוכן\/ת של הנכס יקבל\/תקבל הודעה/);
});


/* ---------- מחיקת חשבון בעל מקצוע ---------- */
const closureMig = migrations.find((m) => m.f.endsWith('_professional_account_closure.sql'));
const closeAccountFn = read('supabase/functions/close-account/index.ts');
const erasureTs = read('supabase/functions/_shared/account-erasure.ts');

test('close_professional_account: השורה נשארת מאונונמת, user_id מתאפס לפני Auth, והכסף לא נעלם בשקט', () => {
  assert.ok(closureMig, 'אין מיגרציית professional_account_closure');
  const t = closureMig.text;
  // ‏user_id nullable: אחרת אי אפשר לנתק את השורה מהמשתמש לפני מחיקתו (cascade)
  assert.match(t, /alter column user_id drop not null/);
  const body = t.split('create or replace function public.close_professional_account')[1];
  assert.match(body, /user_id = null/);
  assert.match(body, /card_id = null/);
  assert.match(body, /erased_at = now\(\)/);
  // השורה לא נמחקת: חיובים ויומן זיכויים מפנים אליה
  assert.equal(/delete from public\.professional_accounts/.test(body), false);
  // יתרה: מאופסת ביומן ומתריעה למנהלים (suppress_push = false מפורש), לא נעלמת
  assert.match(body, /insert into public\.professional_credit_log/);
  assert.match(body, /insert into public\.notifications \([^)]*suppress_push\)/);
  // הזמנת תשלום פתוחה חוסמת
  assert.match(body, /status = 'pending'[\s\S]*'payment_pending'/);
  assert.match(t.replace(/\s+/g, ' '), /revoke all on function public\.close_professional_account\(uuid, text\) from public, anon, authenticated; grant execute on function public\.close_professional_account\(uuid, text\) to service_role;/);
});

test('close-account מכיר בעל/ת מקצוע, ו-otherLiveProfile לא מוחק משתמש שנשאר לו חשבון כזה', () => {
  assert.match(closeAccountFn, /from\("professional_accounts"\)\.select\([^)]*\)\.eq\("user_id", userId\)\.is\("erased_at", null\)/);
  assert.match(closeAccountFn, /wanted === "professional" && professional \? "professional"/);
  // בלי הענף הזה משתמש כזה נחשב "none" ומחיקת Auth מוחקת בשקט את החשבון והארנק
  assert.match(closeAccountFn, /professional \? "professional" : "none"/);
  assert.match(closeAccountFn, /close_professional_account/);
  assert.match(closeAccountFn, /summary\.blocker\) return json\(\{ error: summary\.blocker/);
  assert.match(closeAccountFn, /CONFIRM_PHRASES\.has\(String\(body\?\.confirm/);
  assert.match(erasureTs, /from\("professional_accounts"\)\.select\("id"\)\.eq\("user_id", userId\)\.is\("erased_at", null\)/);
  assert.match(erasureTs, /return !!\(agent \|\| dev \|\| pro\)/);
});

test('הדף: מחיקת חשבון באישור כפול, הסיכום מהשרת, ויציאה אחרי המחיקה', () => {
  assert.match(crmHtml, /id="deleteOpenBtn"/);
  assert.match(crmHtml, /מחיקת חשבון/);
  assert.match(crmJs, /account: 'professional'/);
  assert.match(crmJs, /action: 'preview'/);
  assert.match(crmJs, /action: 'request', confirm: DELETE_PHRASE/);
  assert.match(crmJs, /sb\.auth\.signOut\(\)/);
});

test('מחיקת חשבון: תשלום שמגיע אחרי המחיקה הוא refund_needed, והדחיפה נשמרת למי שיש לו פרופיל חי אחר', () => {
  const t = closureMig.text;
  // ‏complete_lawyer_lead_order מוגדרת מחדש כאן, ו-erased_at הופך את החשבון ל-account_deleted (השורה נשארת, ולכן professional_id אינו null)
  assert.match(t, /create or replace function public\.complete_lawyer_lead_order/);
  assert.match(t, /pa\.erased_at is not null\) then 'account_deleted'/);
  // מכשירי דחיפה וניוזלטר נמחקים רק כשאין פרופיל חי אחר (אותו כלל כמו Auth)
  const close = t.split('create or replace function public.close_professional_account')[1].split('create or replace function public.complete_lawyer_lead_order')[0];
  assert.match(close, /v_other :=[\s\S]*agency_members[\s\S]*developers/);
  assert.match(close, /if not v_other then[\s\S]*delete from public\.app_push_devices/);
});

test('הדף אומר מה קרה בפועל במחיקה: נכשלה מחיקת הכניסה, או שהיא נשארה בגלל חשבון נוסף', () => {
  assert.match(crmJs, /data\.deleted === false/);
  assert.match(crmJs, /data\.auth === 'kept'/);
  assert.match(closeAccountFn, /deleted: auth !== "failed", auth,/);
});
