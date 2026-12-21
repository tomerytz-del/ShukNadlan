/* ==========================================================================
   מדריך ההתחלה - עד שבעה צעדים בשני שלבים, לפי דחיפות
   --------------------------------------------------------------------------
   שלב 7 בשדרוג ה-CRM (docs/handoff/crm-redesign/HANDOFF.md, סעיף 7;
   docs/agent-onboarding.md). העיצוב: design/Onboarding-Desktop.dc.html,
   design/Onboarding-Mobile.dc.html.

     להופיע באתר     1. אימות רישיון   2. תמונה, משפט ואזורים   3. הנכס הראשון
     להתחיל לעבוד    4. גבריאלה   5. הלקוח/ה הראשון/ה   6. יומן Google   7. העדפות לידים
     להתבלט (רשות)   תמונת נושא וניסיון · ביקורת ראשונה · (מנהל/ת) המשרד · הזמנת סוכנים

   קודם להופיע באתר: עד שהרישיון מאושר, דף הסוכן/ת, דף המשרד והמודעות שמורים
   במערכת ולא מוצגים לגולשים (license_hold_at, docs/broker-registry.md).

   **המצב אינו נשמר כאן ואינו צ'קליסט.** ‏agent_onboarding_state() מחשבת אותו
   במסד מהמציאות בכל קריאה (20270602100000), ולכן נכס או לקוח/ה שנפתחו דרך
   גבריאלה סוגרים צעד בדיוק כמו מהטופס. ‏done נקרא מהשורה שהמסד החזיר ולא
   מחושב כאן שוב: תנאי משוכפל בין שרת לדפדפן מתפצל.

   **הצעדים אינם נעולים זה בזה.** הסדר הוא המלצה, ו"הצעד הבא" הוא הראשון
   שפתוח. גבריאלה והיומן מגודרים ל-mid/premium (‏whatsapp_included): במסלול
   אחר הצעד מוצג "במסלול PROFESSIONAL ומעלה" ואינו נספר.

   מנהל/ת שאינו/ה סוכן/ת פעיל/ה (‏agent_steps = false) רואה רק את צעדי המשרד.

   **"אל תזכיר לי יותר"** (20280311090000): צעד שהסוכן/ת לא מעוניין/ת בו.
   ‏s.skipped ו-s.skippable מגיעים מהמסד, וצעד שדולג נחשב סגור כמו צעד נעול: לא נספר, לא
   "הצעד הבא", והמדריך יכול להסתיים בגללו. ‏"להחזיר" מבטל.

   הקובץ נטען לפני assets/crm.js. הפונקציות כאן נקראות רק אחרי שהוא רץ
   (loadDashboard), ולכן הגלובלים שלו (gotoSection, openInlineForm, esc,
   currentAgent...) זמינים בזמן הקריאה.
   ========================================================================== */

/* הצעדים. ‏min - הזמן המשוער בדקות. ‏acc - הקטגוריה שהכפתור פותח, כדי
   לא להציע כפתור לקטגוריה שמוסתרת לקורא/ת (navAccVisible).
   אילו צעדים אפשר לסמן "אל תזכיר לי יותר" - לא כאן: s.skippable מהמסד
   (agent_onboarding_skippable, 20280311090000). */
const ONB_STEP_DEFS = {
  license: {
    title: 'אימות רישיון תיווך', min: 1,
    hint: 'בלי אימות, הדף שלך והמודעות לא מוצגים לגולשים',
    why: 'זה הצעד שמעלה אותך לאוויר. עד שהרישיון מאומת, דף הסוכן/ת והמודעות שלך שמורים במערכת אבל גולשים לא רואים אותם. מספיק צילום של תעודת הרישיון.',
    cta: 'העלאת אישור רישיון', run: () => onbLicenseAppeal(),
    alt: 'תיקון מספר הרישיון', altRun: () => onbLicenseFix(),
    done: s => s.license_done },
  bio: {
    title: 'תמונה, משפט עליך ואזורי שירות', min: 3, acc: 'accProfile',
    hint: 'מה שגולש/ת רואה לפני שמחליט/ה להתקשר',
    why: 'פרופיל עם תמונה ותיאור קצר נראה אמין, ואזורי השירות קובעים באילו ערים ושכונות הדף והמודעות שלך יופיעו.',
    cta: 'השלמת הפרופיל', run: () => gotoSection('accProfile', onbBioFocus()),
    done: s => s.bio_done },
  property: {
    title: 'העלאת הנכס הראשון', min: 4, acc: 'accProperties',
    hint: 'מהטופס, או בהודעה לגבריאלה בוואטסאפ',
    why: 'הנכס הראשון הופך את הדף שלך מכרטיס ביקור למקום שאפשר לפנות ממנו. אפשר גם לשלוח לגבריאלה פרטים ותמונות, והיא תכין טיוטה.',
    cta: 'העלאת נכס', run: () => openInlineForm('accProperties', 'addPropertyForm', 'toggleAddProperty'),
    alt: 'לשלוח לגבריאלה', altWhen: s => s.whatsapp_included,
    altRun: () => onbOpenGabriela('רוצה להעלות נכס חדש'),
    done: s => s.property_done },
  /* גבריאלה היא העוזרת האישית: מעלה נכסים ולקוחות, קובעת פגישות ועונה על
     שאלות (החלטה 6). המספר כבר נשמר בהרשמה, ולכן "בלחיצה". */
  whatsapp: {
    title: 'חיבור גבריאלה, העוזרת האישית בוואטסאפ', min: 10 / 60,
    hint: 'מעלה נכסים ולקוחות מהוואטסאפ, קובעת פגישות ועונה על שאלות',
    why: 'שולחים לגבריאלה הודעה, תמונות או הקלטה, והיא פותחת נכס או לקוח/ה במערכת, מוסיפה פגישה ליומן או עונה על שאלה מהמידע שלך. כך עובדים מהשטח בלי לפתוח את המחשב.',
    cta: 'חיבור בלחיצה', run: () => onbOpenGabriela(ASSISTANT_WA_HELLO),
    locked: s => !s.whatsapp_included,
    lockedHint: 'גבריאלה כלולה במסלול PROFESSIONAL ומעלה',
    done: s => s.whatsapp_done },
  client: {
    title: 'הוספת הלקוח/ה הראשון/ה', min: 2, acc: 'accClients',
    hint: 'קונה, שוכר/ת או בעל/ת נכס - מהטופס או דרך גבריאלה',
    why: 'מרגע שיש לקוח/ה עם דרישות, ההתאמות החכמות מתחילות לעבוד: כל נכס חדש שמתאים, שלך או של שותפים, יגיע אליך כהתאמה.',
    cta: 'הוספת לקוח/ה', run: () => openInlineForm('accClients', 'addClientForm', 'toggleAddClient'),
    alt: 'ייבוא אנשי קשר', altRun: () => openContactImport(),
    done: s => s.client_done },
  /* יומן Google חזר להיות צעד - החלטה 5 של תומר. מי שדילג/ה עדיין מקבל/ת
     את ההצעה אחרי הפגישה הראשונה (offerGcalAfterMeeting). */
  calendar: {
    title: 'חיבור יומן Google', min: 0.5, acc: 'accAgenda',
    hint: 'פגישות וסיורים מהמערכת מופיעים ביומן שלך',
    why: 'כל פגישה, סיור ותזכורת שנקבעים במערכת או דרך גבריאלה נכנסים ליומן שבטלפון, כך ששום פגישה לא נשכחת.',
    cta: 'חיבור היומן', run: btn => startGcalConnect(btn),
    // היומן מגודר כמו גבריאלה (agent_agenda_enabled, docs/google-calendar.md)
    locked: s => !s.whatsapp_included,
    lockedHint: 'היומן כלול במסלול PROFESSIONAL ומעלה',
    done: s => s.calendar_done },
  prefs: {
    title: 'העדפות לידים', min: 2, acc: 'accPrefs',
    hint: 'אזורים וסוגי נכסים, כדי לקבל לידי בעלים שמתאימים לך',
    why: 'לפי ההעדפות המערכת מחליטה אילו לידי בעלים להציע לך. ליד בעלים בלעדי לך 12 שעות, וההתראה עליו מגיעה מיד.',
    cta: 'הגדרת העדפות', run: () => gotoSection('accPrefs'),
    done: s => s.prefs_done },
  cover: {
    title: 'תמונת נושא, ניסיון והתמחויות', min: 3, acc: 'accProfile',
    hint: 'מוסיף אמינות לדף שלך',
    cta: 'הוספה', run: () => gotoSection('accProfile'),
    done: s => s.cover_done },
  review: {
    title: 'חוות דעת ראשונה מלקוח/ה', min: 1, acc: 'accLeads',
    hint: 'מכרטיס הליד: "בקשת חוות דעת" שולח ללקוח/ה קישור בוואטסאפ',
    cta: 'ללידים', run: () => gotoSection('accLeads'),
    done: s => s.review_done },
  office: {
    title: 'לוגו המשרד ו"על המשרד"', min: 4, acc: 'accBranding',
    hint: 'הטקסט שבראש דף המשרד, ומה שגוגל ומנועי AI קוראים עליו',
    why: 'דף המשרד בלי לוגו ובלי תיאור הוא שם ורשימת נכסים. כמה משפטים על הניסיון, האזורים וסוגי הנכסים מוצגים בראש הדף.',
    cta: 'מיתוג המשרד', run: () => gotoSection('accBranding', onbState().agency_done ? 'brDescription' : undefined),
    when: s => s.is_manager,
    done: s => s.agency_done && s.about_done },
  invite: {
    title: 'הזמנת הסוכנים למשרד', min: 2, acc: 'accTeam',
    hint: 'קישור הזמנה במייל או בוואטסאפ',
    why: 'כל סוכן/ת שמצטרף/ת מקבל/ת דף משלו/ה תחת המשרד, והנכסים שלו/ה נכנסים לדאשבורד המשרד.',
    cta: 'הזמנה', run: () => gotoSection('accTeam'),
    when: s => s.is_manager,
    done: s => s.invite_done },
};

/* הצעדים של כרטיס "הצעד הבא" (21.12.2026, למטה): "תמונה, משפט ואזורים" נחצה
   לשלושה, כי המשפט כבר אינו תנאי להופיע באתר (20280510090000). המזהה
   bio_text הוא גם המזהה של "אל תזכיר לי יותר" במסד. */
Object.assign(ONB_STEP_DEFS, {
  photo: {
    title: 'תמונת פרופיל', min: 1, acc: 'accProfile',
    hint: 'גולשים פונים למי שהם רואים',
    why: 'הדף שלך עולה לאתר עם תמונה. פרופיל עם פנים נראה אמין, וזה מה שגולש/ת רואה לפני שמחליט/ה להתקשר.',
    cta: 'העלאת תמונה', run: () => gotoSection('accProfile', undefined, { scrollTo: '#pfPhotoHero' }),
    done: s => s.profile_done },
  areas: {
    title: 'אזורי שירות', min: 1, acc: 'accProfile',
    hint: 'באילו ערים ושכונות הדף והמודעות שלך יופיעו',
    why: 'אזורי השירות קובעים באילו ערים ושכונות הדף והמודעות שלך מוצגים לגולשים.',
    cta: 'בחירת אזורים', run: () => gotoSection('accProfile', undefined, { scrollTo: '#pfAreas' }),
    done: s => s.areas_done },
  bio_text: {
    title: 'משפט קצר עליך', min: 2, acc: 'accProfile',
    hint: 'כמה מילים בראש הדף שלך',
    why: 'משפט אחד על הניסיון והאזורים שלך, בראש הדף. הוא מה שגוגל ומנועי AI קוראים עליך.',
    cta: 'כתיבת המשפט', run: () => gotoSection('accProfile', 'pfBio'),
    done: s => s.bio_text_done },
});

const ONB_STAGES_NEXT = [
  { key:'live',  title:'להופיע באתר',  tag:'דחוף',  steps:['license', 'photo', 'areas', 'property'] },
  { key:'work',  title:'להתחיל לעבוד', tag:'השבוע', steps:['bio_text', 'whatsapp', 'client', 'calendar', 'prefs'] },
  { key:'extra', title:'להתבלט',       tag:'רשות',  optional:true, steps:['cover', 'review', 'office', 'invite'] },
];

const ONB_STAGES = [
  { key:'live',  title:'להופיע באתר',  tag:'דחוף',  steps:['license', 'bio', 'property'] },
  { key:'work',  title:'להתחיל לעבוד', tag:'השבוע', steps:['whatsapp', 'client', 'calendar', 'prefs'] },
  { key:'extra', title:'להתבלט',       tag:'רשות',  optional:true, steps:['cover', 'review', 'office', 'invite'] },
];
/* מנהל/ת שאינו/ה סוכן/ת פעיל/ה: רק המשרד */
const ONB_STAGES_OFFICE = [
  { key:'office', title:'המשרד שלך', tag:'דחוף', steps:['office', 'invite'] },
];

const ONB_COMPACT_KEY = 'shuknadlan.onb_compact';

/* השורה שהמסד החזיר, או null כשאין מדריך. ‏onboardingLive משמש גם את
   NOTIF_TYPES: תיבת הסימון של התראת הדרבון מוצגת רק כל עוד המדריך חי. */
let onboardState = null;
let onboardLastLoad = 0;
function onbState(){ return onboardState || {}; }
function onboardingLive(){ return !!onboardState; }

/* המסד של שלב 2 (20280510090000) מחזיר areas_done. בלעדיו - המדריך הישן. */
function onbIsV2(s){ return s.areas_done !== undefined; }

/* כרטיס "הצעד הבא" ולא המדריך המלא: סוכן/ת, במסד החדש. מנהל/ת שאינו/ה
   סוכן/ת פעיל/ה נשאר/ת במדריך של המשרד. */
function onbNextCardOn(){
  const s = onboardState;
  return !!s && !s.just_finished && onbIsV2(s) && s.agent_steps !== false;
}

async function loadOnboarding(){
  const box = document.getElementById('onbGuide');
  try{
    if (!box) return;
    onboardLastLoad = Date.now();
    try{
      const { data, error } = await sb.rpc('agent_onboarding_state');
      if (error) throw error;
      const row = (Array.isArray(data) ? data[0] : data) || null;
      // ‏Netlify מפרסם את ה-HTML תוך שניות, והמיגרציה רצה ב-Actions. בחלון של
      // הדקות שבינתיים השורה היא עוד של המדריך הקודם (בלי license_done), והמדריך
      // פשוט לא מוצג - עדיף מכרטיס עם צעדים שאי אפשר לסגור.
      onboardState = row && row.license_done !== undefined ? row : null;
    } catch(err){
      console.warn('מדריך ההתחלה אינו זמין:', err);
      onboardState = null;
    }
    onbWelcomeSettle();
    renderOnboarding();
    /* גיליון אחד במובייל על הפריט החסר הבא (הוא עצמו שותק כשכרטיס "הצעד הבא" מוצג) */
    if (typeof profileNudgeSchedule === 'function') profileNudgeSchedule();
  } finally {
    // בכל יציאה, גם בלי הכרטיס: הברכה מוצגת פעם אחת, בכרטיס או בחלון
    onbWelcomeSettle();
  }
}

/* "ברוכים הבאים" למי שהרגע פתח/ה משרד (maybeShowWelcome ב-crm.js): כשיש
   כרטיס "הצעד הבא" הברכה נכתבת בראשו, ורק בלעדיו נפתח החלון - שכבה אחת.
   ‏welcomeTake מחזיר true פעם אחת בלבד, ולכן קריאה נוספת אינה עושה דבר. */
let onbWelcome = false;
function onbWelcomeSettle(){
  if (typeof welcomeTake !== 'function' || !welcomeTake()) return;
  if (onbNextCardOn()) onbWelcome = true;
  else if (typeof showWelcomeModal === 'function') showWelcomeModal();
}

/* מה ש-crm.js קורא כשנתון שהכרטיס מציג השתנה (נכסים, מצב הרישיון). בעלייה
   שלוש טעינות מסתיימות כמעט יחד, ולכן ציור אחד לפריים. */
let onbRaf = 0;
function onbRefreshCard(){
  if (!onbNextCardOn() || onbRaf) return;
  onbRaf = requestAnimationFrame(() => { onbRaf = 0; renderOnboarding(); });
}

/* מה שנקרא אחרי שמירה שעשויה לסגור צעד: המצב, והפעמון - הדרבון על הצעד
   הבא נולד בטריגר במסד באותה שמירה. שתיהן רק בזמן המדריך. */
function refreshOnboarding(){
  if (!onboardingLive()) return;
  loadOnboarding();
  if (currentAgent) loadNotifications(currentAgent.id);
}

/* ---------- עזרי הכפתורים ---------- */
function onbOpenGabriela(text){
  if (currentAgent && String(currentAgent.phone || '').trim()){
    // אנדרואיד - וואטסאפ ביזנס ישירות (assistantWaUrl), אחרת wa.me בלשונית חדשה
    if (IS_ANDROID) location.href = assistantWaUrl(text);
    else window.open(assistantWaUrl(text), '_blank', 'noopener');
  } else {
    gotoSection('accWhatsapp', 'waPhone');
  }
}

/* הרישיון: אותה זרימה של כרטיס הרישיון שבראש הדשבורד (‏openLicenseAppeal) */
function onbLicenseAppeal(){
  openLicenseAppeal({
    license: (typeof licenseState !== 'undefined' && licenseState && licenseState.license_number)
      || (currentAgent && currentAgent.license_number) || '',
    name:   (currentAgent && currentAgent.display_name) || '',
    email:  (currentAgent && currentAgent.email) || '',
    source: 'crm',
  });
}
function onbLicenseFix(){
  const card = document.getElementById('licenseHoldCard');
  const fix = document.getElementById('lhFixBtn');
  if (!card || card.hidden || !fix){ onbLicenseAppeal(); return; }
  if (typeof revealLicenseCard === 'function') revealLicenseCard();
  card.classList.remove('is-compact');
  const row = document.getElementById('lhFixRow');
  if (row && row.hidden) fix.click();
  card.scrollIntoView({ behavior:'smooth', block:'start' });
}

/* בפרופיל: לשדה הראשון שחסר */
function onbBioFocus(){
  const a = currentAgent || {};
  if (!String(a.photo_url || '').trim()) return undefined;
  if (String(a.bio || '').trim().length < 20) return 'pfBio';
  return 'pfMarkets';
}

/* ---------- החישוב ---------- */
function onbModel(s){
  // ‏skippable חסר בחלון שבין עליית האתר למיגרציה: אז אין דילוג בכלל
  const skippable = Array.isArray(s.skippable) ? s.skippable : [];
  const skipped = Array.isArray(s.skipped) ? s.skipped : [];
  const defs = s.agent_steps === false ? ONB_STAGES_OFFICE
    : onbIsV2(s) ? ONB_STAGES_NEXT : ONB_STAGES;
  const stages = defs.map(st => {
    const steps = st.steps
      .map(key => Object.assign({ key }, ONB_STEP_DEFS[key]))
      .filter(d => !d.when || d.when(s))
      .map(d => {
        const isDone = !!d.done(s);
        const isLocked = !!(d.locked && d.locked(s));
        const canSkip = skippable.includes(d.key) && !isDone && !isLocked;
        return Object.assign(d, {
          isDone, isLocked, canSkip,
          isSkipped: canSkip && skipped.includes(d.key),
          canRun: !d.acc || typeof navAccVisible !== 'function' || navAccVisible(d.acc),
        });
      });
    // ‏left: מה שנשאר לעשות בשלב. הטבעת, "הצעד הבא" והמשפט בכותרת קוראים ממנו
    const left = steps.filter(x => !x.isDone && !x.isLocked && !x.isSkipped).length;
    return Object.assign({}, st, { steps, left, allDone: left === 0 });
  }).filter(st => st.steps.length);
  // הצעדים שנספרים: לא רשות, לא נעולים במסלול ולא כאלה שדולגו
  const required = stages.filter(st => !st.optional).flatMap(st => st.steps).filter(x => !x.isLocked && !x.isSkipped);
  const done = required.filter(x => x.isDone).length;
  const next = required.find(x => !x.isDone)
    || stages.filter(st => st.optional).flatMap(st => st.steps).find(x => !x.isDone && !x.isLocked && !x.isSkipped) || null;
  const minutes = required.filter(x => !x.isDone).reduce((t, x) => t + (x.min || 0), 0);
  const nextStage = next ? stages.find(st => st.steps.includes(next)) : null;
  return { stages, required, done, total: required.length, next, nextStage, minutes };
}

function onbTime(min){
  if (!min) return '';
  return min < 1 ? Math.round(min * 60) + ' שנ׳' : Math.round(min) + ' דק׳';
}

/* ---------- הציור ---------- */
function onbRing(done, total){
  const C = 2 * Math.PI * 30;
  const p = total ? done / total : 0;
  return `<div class="onb2-ring" aria-hidden="true"><svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="30" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="7"/>
    <circle cx="36" cy="36" r="30" fill="none" stroke="#6E9BFF" stroke-width="7" stroke-linecap="round" transform="rotate(-90 36 36)"
      stroke-dasharray="${(p * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
    <span><b>${done}/${total}</b><small>צעדים</small></span></div>`;
}

function onbHeroText(m, s){
  if (s.agent_steps === false){
    return { title: m.done >= m.total ? 'המשרד מוכן' : 'בוא/י נכין את המשרד',
             sub: 'מנהל/ת שאינו/ה סוכן/ת פעיל/ה: רק מה שהמשרד צריך כדי להופיע ולגדול.' };
  }
  // הספירות מהמודל ולא קבועות: צעד שדולג או ננעל במסלול יורד גם מהמשפט, כמו מהטבעת
  const left = key => (m.stages.find(st => st.key === key) || {}).left || 0;
  const nLive = left('live'), nWork = left('work');
  const work = ' כדי שהמערכת תעבוד בשבילך.';
  if (m.done >= m.total) return { title:'מוכנים! את/ה באוויר והמערכת עובדת בשבילך', sub:'מכאן אפשר להתבלט עם הצעדים שבסוף הרשימה.' };
  if (!nLive) return { title:'את/ה באתר. עכשיו נכין את המערכת לעבודה', sub:'עוד ' + onbCount(nWork) + work };
  return { title:'בוא/י נעלה אותך לאוויר',
    sub: onbCount(nLive) + ' כדי שגולשים יראו אותך ואת הנכסים שלך' + (nWork ? ', ועוד ' + onbNum(nWork) + work : '.') };
}

/* "צעד" זכר: שלושה צעדים, ועוד ארבעה */
function onbNum(n){
  return ['', 'אחד', 'שניים', 'שלושה', 'ארבעה', 'חמישה', 'שישה', 'שבעה'][n] || String(n);
}
function onbCount(n){
  return n === 2 ? 'שני צעדים' : plural(n, 'צעד אחד', 'צעדים', onbNum(n));
}

function onbStepButtons(step, main){
  const wrap = document.createElement('div');
  wrap.className = 'onb2-acts';
  if (step.isSkipped){
    wrap.appendChild(onbSkipButton(step, false));
    return wrap;
  }
  if (step.isLocked){
    if (typeof navAccVisible !== 'function' || navAccVisible('accSubscriptions')){
      const b = document.createElement('button');
      b.type = 'button';
      b.className = main ? 'onb2-go' : 'onb2-link';
      b.textContent = 'למסלולים';
      b.addEventListener('click', () => gotoSection('accSubscriptions'));
      wrap.appendChild(b);
    }
    return wrap;
  }
  if (!step.canRun){
    if (step.canSkip) wrap.appendChild(onbSkipButton(step, true));
    return wrap;
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.className = main ? 'onb2-go' : 'onb2-link';
  b.textContent = main ? step.cta : step.cta + ' ←';
  b.addEventListener('click', () => step.run(b));
  wrap.appendChild(b);
  if (main && step.alt && (!step.altWhen || step.altWhen(onbState()))){
    const a = document.createElement('button');
    a.type = 'button';
    a.className = 'onb2-alt';
    a.textContent = step.alt;
    a.addEventListener('click', () => step.altRun());
    wrap.appendChild(a);
  }
  if (step.canSkip) wrap.appendChild(onbSkipButton(step, true));
  return wrap;
}

/* "אל תזכיר לי יותר" / "להחזיר". ‏data-onb-skip נתפס במאזין של הכרטיס. */
function onbSkipButton(step, skip){
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'onb2-skip';
  b.dataset.onbSkip = step.key;
  b.dataset.onbSkipOn = skip ? '1' : '0';
  b.textContent = skip ? 'אל תזכיר לי יותר' : 'להחזיר';
  return b;
}

/* "כך רואים אותך באתר": רק מה שכבר בזיכרון (currentAgent, myPropertyRows),
   בלי שאילתה. כל חלק חסר במסגרת מקווקוות. */
function onbPreviewHtml(s){
  const a = currentAgent || {};
  const props = (typeof myPropertyRows !== 'undefined' ? myPropertyRows : []).filter(p => p.agent_id === a.id);
  const first = props.find(p => p.status === 'active') || props[0];
  const photo = String(a.photo_url || '').trim();
  const bio = String(a.bio || '').trim();
  const initials = String(a.display_name || '').trim().split(/\s+/).map(w => w[0] || '').join('').slice(0, 2);
  return `<div class="onb2-prev">
    <div class="onb2-prev-h"><b>כך רואים אותך באתר</b>${s.license_done && typeof miniSiteUrl === 'function'
      ? `<a href="${escapeHtml(miniSiteUrl())}" target="_blank" rel="noopener">לדף המלא ↗</a>` : ''}</div>
    <div class="onb2-prev-card">
      <div class="onb2-prev-cover${String(a.cover_url || '').trim() ? '' : ' is-missing'}">${String(a.cover_url || '').trim()
        ? `<img src="${escapeHtml(a.cover_url)}" alt="">` : 'תמונת נושא (רשות)'}</div>
      <div class="onb2-prev-who">
        <span class="onb2-prev-photo${photo ? '' : ' is-missing'}">${photo ? `<img src="${escapeHtml(photo)}" alt="">` : escapeHtml(initials || 'תמונה')}</span>
        <div><b>${escapeHtml(a.display_name || 'השם שלך')}</b>
          <span class="${s.license_done ? 'is-ok' : 'is-wait'}">${s.license_done ? 'רישיון תיווך מאומת' : 'ממתין לאימות רישיון'}</span></div>
      </div>
      <p class="onb2-prev-bio${bio.length >= 20 ? '' : ' is-missing'}">${bio ? escapeHtml(bio.length > 120 ? bio.slice(0, 118) + '…' : bio) : 'משפט קצר עליך'}</p>
      <div class="onb2-prev-prop${first ? '' : ' is-missing'}">${first
        ? escapeHtml(first.title || first.address || 'הנכס הראשון') + (props.length > 1 ? ` <small>ועוד ${props.length - 1}</small>` : '')
        : 'הנכס הראשון שלך'}</div>
    </div>
    <p class="onb2-prev-note">מסגרת מקווקוות = חסר. כל צעד ממלא חלק מהדף.</p>
  </div>`;
}

function renderOnboarding(){
  const box = document.getElementById('onbGuide');
  if (!box) return;
  const s = onboardState;
  // כרטיס הרישיון מוסתר מתחת לכרטיס הבא (syncLicenseCard ב-crm.js)
  if (typeof syncLicenseCard === 'function') syncLicenseCard();
  if (!s){ box.hidden = true; return; }
  box.hidden = false;

  // ‏just_finished מגיע רק מהקריאה שסגרה את המדריך - בקריאה הבאה הפונקציה כבר
  // מחזירה אפס שורות. זה בדיוק אורך החיים הנכון של "סיימת".
  if (s.just_finished){
    box.innerHTML = `<div class="onb2-hero is-done"><div class="onb2-hero-main">
      <h2 id="onbTitle">סיימת את מדריך ההתחלה</h2>
      <p>${s.agent_steps === false ? 'המשרד ממותג והסוכנים הוזמנו.' : 'את/ה באוויר, והמערכת מוכנה לעבוד בשבילך.'} מכאן זה המסך הרגיל שלך - והמדריך לא יחזור.</p>
    </div></div>`;
    return;
  }

  const m = onbModel(s);
  let compact = false;
  try { compact = sessionStorage.getItem(ONB_COMPACT_KEY) === '1'; } catch(_){ }
  box.classList.toggle('is-compact', compact);
  if (onbNextCardOn()){ renderNextCard(box, s, m, compact); return; }
  const hero = onbHeroText(m, s);

  const chip = s.agent_steps === false ? '' : `<span class="onb2-live${s.license_done ? ' is-on' : ''}"><i></i>${
    s.license_done ? 'הדף שלך מוצג לגולשים' : 'הדף שלך עוד לא מוצג לגולשים'}</span>`;
  box.innerHTML = `
    <div class="onb2-hero">
      ${onbRing(m.done, m.total)}
      <div class="onb2-hero-main">
        <h2 id="onbTitle">${escapeHtml(hero.title)}</h2>
        <p class="onb2-sub">${escapeHtml(hero.sub)}</p>
        <div class="onb2-meta">${chip}${m.minutes ? `<span>כ-${Math.max(1, Math.round(m.minutes))} דקות בסך הכל</span>` : ''}</div>
      </div>
      <div class="onb2-hero-acts">
        <button type="button" class="onb2-later" data-onb-compact="${compact ? '0' : '1'}">${compact ? 'פתיחת המדריך' : 'אחר כך'}</button>
        <button type="button" class="onb2-x" id="onbDismiss" aria-label="הסתרת מדריך ההתחלה" title="הסתרת המדריך">✕</button>
      </div>
      <div class="onb2-bars" aria-hidden="true">${m.required.map(x => `<i class="${x.isDone ? 'is-done' : ''}"></i>`).join('')}</div>
    </div>
    ${compact ? '' : `<div class="onb2-grid">
      <div class="onb2-next" id="onbNext"></div>
      ${s.agent_steps === false ? '' : onbPreviewHtml(s)}
    </div>
    <div class="onb2-stages" id="onbStages"></div>`}`;

  if (compact) return;

  // הצעד הבא: כרטיס גדול עם כפתור ראשי ומשני
  const nextBox = box.querySelector('#onbNext');
  if (m.next){
    nextBox.innerHTML = `<div class="onb2-next-top"><span>הצעד הבא · ${escapeHtml(m.nextStage ? m.nextStage.title : '')}</span>
        ${m.next.min ? `<span class="onb2-time">${escapeHtml(onbTime(m.next.min))}</span>` : ''}</div>
      <h3>${escapeHtml(m.next.title)}</h3>
      <p>${escapeHtml(m.next.why || m.next.hint || '')}</p>`;
    nextBox.appendChild(onbStepButtons(m.next, true));
  } else {
    nextBox.innerHTML = '<div class="onb2-next-top"><span>הכל מוכן</span></div><h3>סיימת את כל הצעדים</h3><p>המדריך ייסגר בטעינה הבאה.</p>';
  }

  // כל הצעדים, לפי שלבים
  const list = box.querySelector('#onbStages');
  m.stages.forEach(st => {
    const sec = document.createElement('section');
    sec.className = 'onb2-stage' + (st.optional ? ' is-optional' : '');
    const tag = st.allDone && !st.optional ? 'הושלם' : st.tag;
    sec.innerHTML = `<div class="onb2-stage-h"><h3>${escapeHtml(st.title)}</h3>
      <span class="onb2-tag is-${st.allDone && !st.optional ? 'done' : st.key}">${escapeHtml(tag)}</span></div>`;
    const ol = document.createElement('ol');
    st.steps.forEach(step => {
      const isNext = step === m.next;
      const li = document.createElement('li');
      li.className = 'onb2-step' + (step.isDone ? ' is-done' : '') + (isNext ? ' is-now' : '')
        + (step.isLocked ? ' is-locked' : '') + (step.isSkipped ? ' is-skipped' : '');
      const n = st.optional ? '+' : String(m.required.indexOf(step) + 1 || '•');
      const hint = step.isLocked ? step.lockedHint : step.isSkipped ? 'דילגת - לא נזכיר לך את הצעד הזה' : step.hint;
      li.innerHTML = `<span class="onb2-mark" aria-hidden="true">${step.isDone ? '✓' : step.isSkipped ? '↷' : escapeHtml(n)}</span>
        <div class="onb2-step-body"><b>${escapeHtml(step.title)}</b>
          <span>${escapeHtml(hint)}</span></div>
        ${step.isDone || step.isLocked || step.isSkipped || !step.min ? '' : `<span class="onb2-time">${escapeHtml(onbTime(step.min))}</span>`}`;
      if (!step.isDone && !isNext) li.appendChild(onbStepButtons(step, false));
      ol.appendChild(li);
    });
    sec.appendChild(ol);
    list.appendChild(sec);
  });
}

/* ==========================================================================
   כרטיס "הצעד הבא" (21.12.2026, שלב 2 בתכנון מחדש - docs/onboarding-redesign.md)
   --------------------------------------------------------------------------
   צעד אחד גלוי במקום המדריך המלא, חלון "ברוכים הבאים", כרטיס הרישיון
   והגיליון במובייל - אותו רכיב בדסקטופ ובטלפון. המודל, הצעדים והדילוג הם
   של המדריך (onbModel), והמסד הוא שקובע מה נעשה.

   **קודם הפרסום:** נכס שנשמר ועוד לא באתר (טיוטה מגבריאלה, או "שמירה בלי
   פרסום") סוגר במסד את "הנכס הראשון", אבל הדף עדיין ריק לגולשים. כל עוד אין
   לסוכן/ת נכס פעיל, הכפתור הראשי הוא פרסום הנכס הזה, לפני כל צעד אחר.
   ========================================================================== */

/* הנכסים של הסוכן/ת שבזיכרון (loadProperties): טיוטה שמחכה לפרסום כשאין
   נכס פעיל, והנכס הראשון באוויר לשורת השיתוף. ממתין לרישיון אינו טיוטה (הוא
   יעלה מעצמו), וגם לא נכס שירד בכוונה. */
function onbMyProperties(){
  const a = currentAgent;
  const mine = a && typeof myPropertyRows !== 'undefined' ? myPropertyRows.filter(p => p.agent_id === a.id) : [];
  const live = mine.find(p => p.status === 'active') || null;
  // רק מה שנשמר ולא פורסם מעולם (unpublished_origin = 'draft'). נכס שהסוכן/ת
  // הוריד/ה בכוונה (taken_down) אינו "הנכס הראשון" ואין להציע להחזיר אותו לאוויר
  const draft = live ? null : mine.find(p => p.status === 'unpublished' && p.unpublished_origin === 'draft'
    && !propertyHeldForLicense(p)) || null;
  return { draft, live };
}

function onbOpenProperty(id){
  gotoSection('accProperties');
  if (typeof openPropertyFromParam === 'function') openPropertyFromParam(id);
}

/* הצעד שהכרטיס מציג: פרסום טיוטה קודם, אחר כך "הצעד הבא" של המודל.
   בנכס הראשון, למי שגבריאלה כבר מחוברת אצלו/ה, היא ההצעה הראשית. */
function onbCardStep(s, m, draft){
  if (draft){
    const name = String(draft.title || draft.address || '').trim();
    return { key:'publish', canRun:true,
      title: 'פרסום הנכס הראשון',
      why: (name ? '"' + name + '"' : 'הנכס שלך') + ' שמור במערכת ועוד לא מוצג באתר. פרסום מעלה אותו לחיפוש ולדף שלך.'
        + (s.license_done ? '' : ' עד שהרישיון מאומת הוא ימתין, ויעלה מעצמו עם האישור.'),
      cta: 'פרסום הנכס', run: btn => setPropertyStatus(draft, 'active', btn, currentAgent.id),
      alt: 'לכרטיס הנכס', altRun: () => onbOpenProperty(draft.id) };
  }
  const step = m.next;
  if (step && step.key === 'property' && s.whatsapp_included && s.whatsapp_done){
    return Object.assign({}, step, {
      why: 'שולחים לגבריאלה בוואטסאפ תמונות והקלטה קצרה על הנכס, והיא מכינה את המודעה. אפשר גם למלא טופס.',
      cta: 'לשלוח לגבריאלה', run: () => onbOpenGabriela('רוצה להעלות נכס חדש'),
      alt: 'העלאה מהטופס', altWhen: null,
      altRun: () => openInlineForm('accProperties', 'addPropertyForm', 'toggleAddProperty') });
  }
  // מצב הערעור (licenseState, מ-refreshLicenseHold): כרטיס הרישיון מוסתר מתחת
  // לכרטיס הזה, ולכן מה שהוא היה אומר נאמר כאן - כולל הסיבה לדחייה
  const appeal = step && step.key === 'license' && typeof licenseState !== 'undefined'
    && licenseState && licenseState.appeal;
  if (appeal && appeal.status === 'pending'){
    return Object.assign({}, step, {
      why: 'האישור ששלחת בבדיקה, בדרך כלל תוך יום עסקים. בינתיים אפשר להמשיך: הדף והמודעות יעלו לאוויר עם האישור.' });
  }
  if (appeal && appeal.status === 'rejected'){
    return Object.assign({}, step, {
      why: 'האישור שנשלח לא התקבל' + (appeal.decision_note ? ': ' + appeal.decision_note : '.')
        + ' אפשר לתקן את מספר הרישיון או להעלות אישור חדש.' });
  }
  return step;
}

/* השורה הקטנה מעל שם הצעד */
function onbKicker(step, stage, liveDone, liveTotal){
  if (!step) return 'הכל מוכן';
  // טיוטה כשכל הצעדים סגורים במסד: "4 מתוך 4" היה אומר "באוויר", והדף עוד ריק
  if (step.key === 'publish' && liveDone === liveTotal) return 'להופיע באתר · נשאר רק לפרסם';
  if (!stage) return '';
  if (stage.key === 'live') return 'להופיע באתר · ' + liveDone + ' מתוך ' + liveTotal;
  return stage.title + (stage.optional ? ' · רשות' : ' · עוד ' + onbCount(stage.left));
}

function renderNextCard(box, s, m, compact){
  const live = m.stages.find(st => st.key === 'live');
  const liveSteps = live ? live.steps.filter(x => !x.isLocked) : [];
  const liveDone = liveSteps.filter(x => x.isDone).length;
  const props = onbMyProperties();
  const step = onbCardStep(s, m, props.draft);
  const stage = step && step.key === 'publish' ? live : m.nextStage;
  const welcome = onbWelcome ? 'ברוכים הבאים! המשרד שלך הוקם · ' : '';
  const kicker = onbKicker(step, stage, liveDone, liveSteps.length);

  if (compact){
    box.innerHTML = `<div class="onb2-next onbn">
      <span class="onbn-line"><b>הצעד הבא:</b> ${escapeHtml(step ? step.title : 'הכל מוכן')}</span>
      <button type="button" class="onbn-open" data-onb-compact="0">פתיחה</button>
    </div>`;
    return;
  }

  const bar = stage && stage.key === 'live'
    ? `<div class="onbn-bar" aria-hidden="true">${liveSteps.map(x => `<i class="${x.isDone ? 'is-done' : ''}"></i>`).join('')}</div>` : '';
  const first = !live || live.allDone ? props.live : null;
  box.innerHTML = `<div class="onb2-next onbn">
      <div class="onbn-top">
        <span class="onbn-kicker">${escapeHtml(welcome + kicker)}</span>
        <span class="onbn-tools">
          <button type="button" class="onbn-later" data-onb-compact="1">אחר כך</button>
          <button type="button" class="onbn-x" id="onbDismiss" aria-label="הסתרת מדריך ההתחלה" title="הסתרת המדריך">✕</button>
        </span>
      </div>
      ${bar}
      <h2 id="onbTitle">${escapeHtml(step ? step.title : 'סיימת את כל הצעדים')}</h2>
      <p class="onbn-why">${escapeHtml(step ? (step.why || step.hint || '') : 'המדריך ייסגר בטעינה הבאה.')}</p>
      <div id="onbNextActs"></div>
      ${first ? `<div class="onbn-first"><span>🎉 הנכס הראשון שלך באוויר</span>
        <button type="button" class="onb2-link" id="onbShareFirst">שיתוף הנכס ←</button></div>` : ''}
    </div>`;
  if (step) box.querySelector('#onbNextActs').replaceWith(onbStepButtons(step, true));
  else box.querySelector('#onbNextActs').remove();
  const share = box.querySelector('#onbShareFirst');
  if (share) share.addEventListener('click', () => shareProperty(first, share, currentAgent.id));
}

/* ---------- "אל תזכיר לי יותר" ----------
   גם הגיליון במובייל קורא לזה (crm-profile-nudge.js). הסימון במסד, והמצב
   נטען מחדש ממנו - לא מסמנים כאן מקומית, כי המסד הוא שמחליט אם המדריך הסתיים. */
async function onbSetSkip(key, skip, btn){
  if (skip){
    // הצעד האחרון שנשאר: הדילוג סוגר את המדריך, ואחרי זה אין "להחזיר"
    const m = onbModel(onbState());
    const left = m.required.filter(x => !x.isDone);
    if (left.length === 1 && left[0].key === key
        && !confirm('זה הצעד האחרון שנשאר. אחרי הדילוג מדריך ההתחלה ייסגר ולא יחזור. להמשיך?')) return false;
  }
  if (btn) btn.disabled = true;
  try{
    const { error } = await sb.rpc('agent_onboarding_skip', { p_step: key, p_skip: !!skip });
    if (error) throw error;
  } catch(err){
    if (btn) btn.disabled = false;
    showToast('השמירה נכשלה: ' + heErr(err));
    return false;
  }
  await loadOnboarding();
  return true;
}

/* ---------- אירועים ---------- */
(function wireOnboarding(){
  const box = document.getElementById('onbGuide');
  if (!box) return;
  box.addEventListener('click', async e => {
    const c = e.target.closest('[data-onb-compact]');
    if (c){
      try {
        if (c.dataset.onbCompact === '1') sessionStorage.setItem(ONB_COMPACT_KEY, '1');
        else sessionStorage.removeItem(ONB_COMPACT_KEY);
      } catch(_){ }
      renderOnboarding();
      return;
    }
    const sk = e.target.closest('[data-onb-skip]');
    if (sk){
      onbSetSkip(sk.dataset.onbSkip, sk.dataset.onbSkipOn === '1', sk);
      return;
    }
    /* הסתרה היא בקשה להפסיק, ולא רק להעלים כרטיס: אותה חותמת במסד סוגרת
       גם את התראת הדרבון. לכן היא נאמרת במפורש בשאלה. */
    if (e.target.closest('#onbDismiss')){
      if (!confirm('להסתיר את מדריך ההתחלה? גם ההתראות שמזכירות את הצעדים הבאים ייפסקו.')) return;
      try{
        const { error } = await sb.rpc('agent_onboarding_dismiss');
        if (error) throw error;
      } catch(err){
        console.warn('הסתרת מדריך ההתחלה נכשלה:', err);
      }
      onboardState = null;
      renderOnboarding();
    }
  });

  /* גבריאלה, היומן והרישיון נסגרים **מחוץ לדף הזה** (בוואטסאפ, אצל Google,
     אצל מי שבודק/ת את הרישיון), ולכן החזרה ללשונית היא הרגע לשאול שוב.
     החניקה ל-15 שניות - שמעבר בין לשוניות לא יהפוך לקריאה בכל החלפה. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!onboardingLive() || !currentAgent) return;
    if (Date.now() - onboardLastLoad < 15000) return;
    loadOnboarding();
  });
})();
