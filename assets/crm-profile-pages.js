/* ==========================================================================
   הפרופיל שלי ודף המשרד - מה שנוסף מעל הטפסים הקיימים
   --------------------------------------------------------------------------
   שלב 3ב בעיצוב מחדש (סעיפים 3.4 ו-3.5; docs/crm-profile-pages.md). הטפסים
   עצמם - העלאת התמונות, נקודת המיקוד, בדיקת הרישיון והשמירה - נשארו ב-
   assets/crm.js בלי שינוי. כאן רק מה שהעיצוב הוסיף:

     · הבאנר "חסרה לשון פנייה" / "חסר תיאור 'על המשרד'", והמסגרת הזהובה
     · נושאים: רשימה, ונושא אחד בכל פעם (PG_TOPICS, data-pg-topic על הכרטיסים)
     · "הפרופיל מלא ב-X%" - שבע הבדיקות של profileChecks (crm-settings.js),
       מהערכים שעל המסך ולא מהשמור, כדי שהאחוז יעלה בזמן ההקלדה
     · "יוצג כ: 15+ שנות ניסיון", ו"2 מתוך 24" בגלריה
     · פס השמירה הצמוד: "יש שינויים שלא נשמרו", "ביטול שינויים", "נשמר"

   ‏crm.js קורא ל-pgProfileSync בסוף renderProfilePreview, ל-pgBrandingSync בסוף
   renderBrandPreview, ול-pgMarkClean אחרי שמירה שהצליחה.

   הקובץ נטען לפני assets/crm.js; הפונקציות נקראות רק אחרי שהוא רץ.
   ========================================================================== */

const PG_GALLERY_MAX = 24;

/* ---------- פס השמירה: מצב "יש שינויים" ----------
   הטפסים כאן נשמרים בקוד הקיים (submit / brSaveBtn), ולכן אין read/apply
   כמו ב-uiSaveBar: "יש שינויים" נדלק מכל נגיעה, ונכבה אחרי שמירה שהצליחה
   או "ביטול שינויים", שטוען מחדש מהמסד. */
const PG_BARS = {
  pf: { page:'pfPage', bar:'pfSavebar', text:'pfFeedback', reset:'pfResetBtn' },
  br: { page:'brPage', bar:'brSavebar', text:'brFeedback', reset:'brResetBtn' },
};
const pgDirty = { pf:false, br:false };
const pgDirtyTopics = { pf:new Set(), br:new Set() };

function pgMarkDirty(key, el){
  const c = PG_BARS[key];
  const card = el && el.closest && el.closest('[data-pg-topic]');
  if (card && !pgDirtyTopics[key].has(card.dataset.pgTopic)){
    pgDirtyTopics[key].add(card.dataset.pgTopic);
    pgPaintTopics(key);
  }
  if (pgDirty[key]) return;
  pgDirty[key] = true;
  pgDirtyFor[key] = currentAgent && currentAgent.id;
  pgLastAcc = navActive;   // הקובץ נטען בעצלתיים, אחרי המעבר למסך
  document.getElementById(c.bar).classList.add('is-dirty');
  document.getElementById(c.bar).classList.remove('is-saved');
  const t = document.getElementById(c.text);
  t.style.color = '';
  t.textContent = 'יש שינויים שלא נשמרו';
  document.getElementById(c.reset).hidden = false;
}

/* אחרי שמירה שהצליחה (saved = true) או "ביטול שינויים". הטקסט של השמירה
   עצמה (למשל "הפרטים נשמרו" או הערת הרישיון) נשאר כמו שהקוד הקיים כתב */
function pgMarkClean(key, saved){
  const c = PG_BARS[key];
  pgDirty[key] = false;
  pgDirtyTopics[key].clear();
  pgPaintTopics(key);
  const bar = document.getElementById(c.bar);
  if (!bar) return;
  bar.classList.remove('is-dirty');
  bar.classList.toggle('is-saved', !!saved);
  document.getElementById(c.reset).hidden = true;
  if (!saved) document.getElementById(c.text).textContent = '';
}

/* לשאלה ביציאה (crmUnsavedInput): דף המשרד אינו form, ולכן הבדיקה הישנה לא
   רואה אותו */
function pgAnyDirty(){ return pgDirty.br; }

/* מעבר למסך אחר ב-CRM עם שינויים שלא נשמרו (מ-applyNavFilter, שכל מעבר עובר בו).
   הודעה עם "חזרה" ולא שאלה שחוסמת: מה שהוקלד נשאר על המסך, והקוראים של
   gotoSection ממשיכים לפעול אחריו (פתיחת טופס או כרטיס) גם אילו המעבר בוטל. */
const PG_ACCS = { accProfile:'הדף שלי', accBranding:'דף המשרד' };
let pgLastAcc = null;
function pgNavChanged(accId){
  const from = pgLastAcc;
  pgLastAcc = accId;
  if (PG_ACCS[accId] && !PG_ACCS[from] && toastEl.classList.contains('is-undo')) hideToast();   // לא לכסות את השמירה
  if (!PG_ACCS[from] || PG_ACCS[accId] || !(pgDirty.pf || pgDirty.br)) return;
  const back = pgDirty[from === 'accProfile' ? 'pf' : 'br'] ? from : pgDirty.pf ? 'accProfile' : 'accBranding';
  showUndoToast('השינויים ב"' + PG_ACCS[back] + '" עוד לא נשמרו', () => gotoSection(back), 7000, 'חזרה');
}

/* טעינה חוזרת של הדשבורד: true = יש שינויים של אותו/ה סוכן/ת, לא דורסים אותם */
const pgDirtyFor = {};
function pgKeepDraft(key, agentId){
  if (pgDirty[key] && pgDirtyFor[key] === agentId) return true;
  pgMarkClean(key);
  return false;
}

/* בזמן שמירה השדות נעולים: השמירה כותבת בסופה את מה שנשלח, ושינוי שנעשה
   באמצע היה נמחק או מסומן כשמור */
function pgLock(key, on){
  document.querySelectorAll('#' + PG_BARS[key].page + ' .pg-card').forEach(c => { c.inert = on; });
}

(function wirePgBars(){
  const pf = document.getElementById('pfPage');
  if (pf){
    const dirty = e => { if (!e.target.closest('#pfSavebar')) pgMarkDirty('pf', e.target); };
    // לשון הפנייה, הרישיון והוותק אינם מציירים את התצוגה המקדימה - לכן גם כאן
    pf.addEventListener('input', () => pgProfileSync());
    pf.addEventListener('change', () => pgProfileSync());
    pf.addEventListener('input', dirty);
    pf.addEventListener('change', dirty);
    // מחיקה וסידור של תמונות ונקודת המיקוד הם לחיצות ולא שדות. ‏capture: המחיקה
    // מציירת מחדש, והכפתור כבר אינו בדף כשהאירוע מגיע לכאן
    pf.addEventListener('click', e => {
      if (e.target.closest('#pfPhotoPreview button, #pfGalleryGrid button, #pfPhotoFocus')) pgMarkDirty('pf', e.target);
    }, true);
    document.getElementById('pfResetBtn').addEventListener('click', () => {
      if (typeof loadProfileSettings === 'function' && currentAgent) loadProfileSettings(currentAgent);
      document.getElementById('profileForm').dataset.touched = '';
      pgMarkClean('pf');
    });
  }
  const br = document.getElementById('brPage');
  if (br){
    br.addEventListener('input', e => { if (!e.target.closest('#brSavebar')) pgMarkDirty('br', e.target); pgPaintTopics('br'); });
    br.addEventListener('change', e => { if (!e.target.closest('#brSavebar')) pgMarkDirty('br', e.target); });
    // ערכת הצבעים, הרקע, תחומי ההתמחות והסרת תמונות הם כפתורים ולא שדות
    br.addEventListener('click', e => {
      if (e.target.closest('#brSavebar, .pg-side, [data-pg-back], a, .ui-fold-head, [data-area-fold]')) return;
      if (e.target.closest('button, [role="radio"], [role="button"]')) pgMarkDirty('br', e.target);
    }, true);
    document.getElementById('brResetBtn').addEventListener('click', () => {
      if (typeof loadBranding === 'function' && currentAgent) loadBranding(currentAgent.agency_id);
      pgMarkClean('br');
    });
  }
})();

/* ---------- הפרופיל ---------- */
/* ---------- נושאים ----------
   רשימה, ונושא אחד בכל פעם. הטופס והשמירה נשארו אחד לכל הדף: הכרטיסים רק
   מוסתרים, ולכן שינוי בשני נושאים נשמר יחד. הסדר כאן הוא סדר הרשימה.
   sub - מה שמוצג מתחת לשם; checks - מפתחות מ-profileChecks, ומה שחסר מהם גובר. */
const pgJoin = list => list.filter(Boolean).join(' · ');
const pgVal = id => ((document.getElementById(id) || {}).value || '').trim();
const pgPhotos = n => n === 1 ? 'תמונה אחת בגלריה' : n ? n + ' תמונות בגלריה' : '';
const pgSocial = key => pgJoin([pgVal(key + 'Instagram') && 'אינסטגרם', pgVal(key + 'Facebook') && 'פייסבוק']) || 'לא מחובר';
const PG_TOPICS = {
  pf: [
    { key:'details', name:'פרטים ורישיון', checks:['license', 'gender'], sub: () => pgJoin([pgVal('pfName'), pgVal('pfLicense') && 'רישיון ' + pgVal('pfLicense')]) },
    { key:'areas', name:'אזורי פעילות', checks:['markets'], sub: () => pfAreaPicker ? pfAreaPicker.summary() : '' },
    { key:'photos', name:'תמונות', checks:['photo', 'gallery'], sub: () => pgJoin(['תמונת פרופיל', pgPhotos(profileState ? profileState.gallery.length : 0)]) },
    { key:'about', name:'על עצמי', checks:['bio', 'specialties'], sub: () => pgVal('pfBio').replace(/\s+/g, ' ').slice(0, 60) },
    { key:'social', name:'רשתות חברתיות', sub: () => pgSocial('pf') },
  ],
  br: [
    { key:'content', name:'תוכן הדף', missing: () => pgVal('brDescription') ? '' : 'על המשרד', sub: () => pgVal('brDescription').replace(/\s+/g, ' ').slice(0, 60) },
    { key:'areas', name:'אזורי פעילות', sub: () => brAreaPicker ? brAreaPicker.summary() : '' },
    { key:'photos', name:'לוגו ותמונות', missing: () => brandingState && !brandingState.logo ? 'לוגו' : '',
      sub: () => brandingState ? pgJoin(['לוגו', brandingState.cover && 'תמונת נושא', pgPhotos(brandingState.gallery.length)]) : '' },
    { key:'design', name:'צבעים ורקע', sub: () => 'חל גם על הדפים של כל הסוכנים' },
    { key:'social', name:'רשתות חברתיות', sub: () => pgSocial('br') },
  ],
};
const PG_KEY_OF = { accProfile:'pf', accBranding:'br' };
const pgTopicNow = { pf:null, br:null };   // null = הרשימה (בנייד), והראשון (במחשב)
const PG_WIDE = matchMedia('(min-width:1024px)');
const pgPainted = {};
let pgHistoryEntry = false;                // "אחורה" בנושא חוזר לרשימה ולא יוצא מה-CRM

function pgCards(key, topic){
  return [...document.querySelectorAll('#' + PG_BARS[key].page + ' [data-pg-topic="' + topic + '"]')].filter(c => !c.hidden);
}

function pgPaintTopics(key){
  const box = document.getElementById(key + 'Topics');
  if (!box) return;
  const checks = key === 'pf' && typeof profileChecks === 'function' ? profileChecks(pgProfileDraft()) : [];
  const now = pgShownTopic(key);
  let html = '';
  if (checks.length){
    const done = checks.filter(c => c.done).length;
    const pct = Math.round(done / checks.length * 100);
    html = `<div class="pg-topics-head"><span class="ui-h3">הפרופיל מלא ב-${pct}%</span>`
      + `<span class="set-bar" role="progressbar" aria-label="מילוי הפרופיל" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></span></div>`;
  }
  PG_TOPICS[key].filter(t => pgCards(key, t.key).length).forEach(t => {
    const gaps = checks.filter(c => !c.done && (t.checks || []).includes(c.key)).map(c => c.label);
    const missing = gaps.length ? gaps.join(', ') : t.missing ? t.missing() : '';
    const sub = missing ? 'חסר: ' + missing : t.sub();
    const on = now === t.key;
    html += '<button type="button" class="pg-topic' + (on ? ' is-on' : '') + '" data-pg-open="' + t.key + '"' + (on ? ' aria-current="true"' : '') + '>'
      + '<span class="pg-topic-text"><span class="pg-topic-name">' + escapeHtml(t.name) + '</span>'
      + '<span class="pg-topic-sub' + (missing ? ' is-missing' : '') + '">' + escapeHtml(sub) + '</span></span>'
      + (pgDirtyTopics[key].has(t.key) ? '<span class="ui-tag ui-tag--warn">לא נשמר</span>' : '')
      + '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>';
  });
  if (pgPainted[key] !== html){   // לא מול innerHTML: הדפדפן כותב את ה-SVG אחרת, וציור בין mousedown ל-click בולע לחיצה
    pgPainted[key] = html;
    const focused = box.contains(document.activeElement) ? document.activeElement.dataset.pgOpen : null;
    box.innerHTML = html;
    if (focused) box.querySelector('[data-pg-open="' + focused + '"]')?.focus({ preventScroll:true });
  }
}

function pgShownTopic(key){
  return pgTopicNow[key] || (PG_WIDE.matches ? PG_TOPICS[key][0].key : null);
}

function pgShow(key, topic){
  pgTopicNow[key] = topic;
  const page = document.getElementById(PG_BARS[key].page);
  const shown = pgShownTopic(key);
  page.dataset.view = topic ? 'topic' : 'list';
  page.querySelectorAll('[data-pg-topic]').forEach(c => c.classList.toggle('is-topic', c.dataset.pgTopic === shown));
  pgPaintTopics(key);
  if (topic && !PG_WIDE.matches && !pgHistoryEntry && PG_KEY_OF[navActive] === key){
    try { history.pushState({ pgTopic:true }, ''); pgHistoryEntry = true; } catch (e) {}
  }
}

/* אלמנט שצריך להיראות (קישור, מדריך ההתחלה, שגיאה בשמירה): פותח את הנושא שלו */
function pgReveal(el){
  const card = el && el.closest('[data-pg-topic]');
  const page = card && card.closest('.pg');
  if (page) pgShow(page.id === 'pfPage' ? 'pf' : 'br', card.dataset.pgTopic);
}

/* מ-gotoSection: יעד בתוך הדף פותח את הנושא שלו, ובלי יעד - הרשימה */
function pgRoute(accId, selector){
  const el = selector && document.querySelector(selector);
  if (el && el.closest('[data-pg-topic]')) pgReveal(el);
  else pgShow(PG_KEY_OF[accId], null);
}

function pgBackToList(key){
  const from = pgTopicNow[key];
  pgShow(key, null);
  const page = document.getElementById(PG_BARS[key].page);
  scrollToTopOf(page);
  page.querySelector('[data-pg-open="' + from + '"]')?.focus({ preventScroll:true });
}

document.addEventListener('click', e => {
  const open = e.target.closest('[data-pg-open]');
  const back = !open && e.target.closest('[data-pg-back]');
  if (!open && !back) return;
  const page = e.target.closest('.pg');
  const key = page.id === 'pfPage' ? 'pf' : 'br';
  if (back){
    if (pgHistoryEntry && history.state && history.state.pgTopic) history.back();   // popstate סוגר
    else pgBackToList(key);
    return;
  }
  pgShow(key, open.dataset.pgOpen);
  if (PG_WIDE.matches) return;
  scrollToTopOf(page);
  page.querySelector('[data-pg-back]').focus({ preventScroll:true });
});
window.addEventListener('popstate', e => {
  // נחיתה על הרשומה שלנו: נסגר חלון שמעליה (טופס נכס), והיא עדיין כאן
  if (!pgHistoryEntry || (e.state && e.state.pgTopic)) return;
  pgHistoryEntry = false;
  const key = PG_KEY_OF[navActive];
  if (key && pgTopicNow[key]) pgBackToList(key);
  else history.back();   // יצאו מהנושא דרך התפריט: "אחורה" ממשיך ולא נבלע
});
PG_WIDE.addEventListener('change', () => ['pf', 'br'].forEach(k => pgShow(k, pgTopicNow[k])));
// כרטיס הרשתות נחשף רק אחרי קריאה מהמסד (pfSocialInit, brSocialInit)
['pf', 'br'].forEach(k => new MutationObserver(() => pgPaintTopics(k))
  .observe(document.querySelector('.' + k + '-social'), { attributes:true, attributeFilter:['hidden'] }));

/* הפרופיל כפי שהוא על המסך עכשיו, באותה צורה ש-profileChecks מצפה לה */
function pgProfileDraft(){
  const val = id => (document.getElementById(id) || {}).value || '';
  const own = typeof selectedMarkets === 'function' ? selectedMarkets() : [];
  const office = typeof agencyAreaDefaults !== 'undefined' ? agencyAreaDefaults.markets : [];
  return {
    photo_url: profileState && profileState.photo ? (profileState.photo.url || profileState.photo.previewUrl) : '',
    license_number: val('pfLicense'),
    bio: val('pfBio'),
    service_markets: own.concat(office),
    specialties: typeof selectedSpecialties === 'function' ? selectedSpecialties() : [],
    gallery: profileState ? profileState.gallery : [],
    gender: val('pfGender'),
  };
}

function pgProfileSync(){
  const genderEl = document.getElementById('pfGender');
  if (!genderEl) return;
  const noGender = !genderEl.value;
  document.getElementById('pfGenderTag').hidden = !noGender;
  genderEl.classList.toggle('ui-missing', noGender);

  const years = parseInt(document.getElementById('pfYears').value, 10);
  document.getElementById('pfYearsShow').textContent =
    Number.isFinite(years) && years > 0 ? `יוצג כ: ${years}+ שנות ניסיון` : '';

  const n = profileState ? profileState.gallery.length : 0;
  document.getElementById('pfGalleryCount').textContent = n ? `${n} מתוך ${PG_GALLERY_MAX}` : '';

  pgPaintTopics('pf');
}

/* ---------- דף המשרד ---------- */
function pgBrandingSync(){
  const desc = document.getElementById('brDescription');
  if (!desc) return;
  const missing = !desc.value.trim();
  document.getElementById('brAboutTag').hidden = !missing;
  desc.classList.toggle('ui-missing', missing);
  const preview = document.getElementById('brandPreview');
  if (preview) preview.classList.toggle('is-missing-about', missing);
  pgPaintTopics('br');
}
document.getElementById('brDescription').addEventListener('input', pgBrandingSync);

// הקובץ נטען אחרי gotoSection: הנושא שביקשו מחכה ב-pgPendingRoute (crm.js)
['accProfile', 'accBranding'].forEach(acc => {
  const want = window.pgPendingRoute && window.pgPendingRoute.acc === acc ? window.pgPendingRoute.sel : null;
  pgRoute(acc, want);
});
