/* ‏P1-U1: ‏dm_spec / dm_area / dm_tab כפי שהגיעו בכתובת, לפני שמשהו כותב אותה מחדש */
const DM_URL0 = new URLSearchParams(location.search);
/* ============================================================
   Live Supabase connection — shuknadlan-marketplace project.
   IMPORTANT STRUCTURE NOTE: all core UI wiring (menu, toggles,
   calculator, owner-lead form submit) is set up FIRST, with zero
   dependency on external scripts loading successfully. Supabase/
   Leaflet-dependent code runs after, wrapped in try/catch, so a
   blocked CDN (ad-blocker, corporate proxy, file:// restrictions)
   degrades to fallback content instead of breaking the whole page.
   ============================================================ */
/* גובה הכותרת הדביקה, ל-‎--header-h‎ שממנו נגזר ה-scroll-margin-top של כל
   סקציה (ראו את הכלל שליד header.site ב-CSS). נמדד ולא מקובע: הכותרת היא
   67px בנייד ו-75px מ-1024px ומעלה, ולכן ערך קבוע היה נכון ברוחב אחד
   ושגוי בשני. יושב כאן, בראש החיווט, כי הוא לא תלוי בשום CDN — גם דף
   ש-Supabase ו-Leaflet לא עלו בו עדיין גולל נכון. */
/* נמדדת *שורת* הכותרת ולא הכותרת כולה: תפריט ההמבורגר יושב בתוך
   ‎header.site‎, ולכן מדידה של הכותרת השלמה הייתה גדלה בגובה התפריט ברגע
   שהוא נפתח — ואיתה גם ה-‎scroll-margin-top‎ של כל סקציה (עוגן שנוחת
   מאות פיקסלים מתחת ליעד) וגם ה-‎max-height‎ של התפריט עצמו, שנגזר ממנה
   ומכווץ אותו עד שלא נשאר ממנו דבר. השורה היא מה שבאמת מכסה את היעד
   אחרי שהתפריט נסגר, וגובהה אינו תלוי בו. */
function syncHeaderHeight(){
  const header = document.querySelector('header.site');
  if (!header) return;
  const bar = header.querySelector('.header-inner') || header;
  // ‎+1‎: הגבול התחתון של הכותרת, שאינו חלק מגובה השורה
  document.documentElement.style.setProperty(
    '--header-h', (Math.round(bar.getBoundingClientRect().height) + 1) + 'px');
}
syncHeaderHeight();
/* ‏ResizeObserver ולא אירוע resize: גובה הכותרת משתנה גם בלי שהחלון זז —
   הגדלת הגופן בתפריט הנגישות שוברת את שם האתר לשתי שורות, והלוגו נטען
   אחרי ה-HTML. מדידה שמחוברת לאלמנט עצמו תופסת את כל המקרים האלה מבלי
   שכל אחד מהם יצטרך לזכור לקרוא לה. */
if (window.ResizeObserver){
  const bar = document.querySelector('header.site .header-inner');
  if (bar) new ResizeObserver(syncHeaderHeight).observe(bar);
} else {
  addEventListener('resize', syncHeaderHeight);
  addEventListener('load', syncHeaderHeight);
}

const SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
// ‏P2-6: מקור אחד לווידג'ט של גבריאלה (‏assets/gabriela-widget.js, ‏sbConf)
window.SHUK_SB = { url: SUPABASE_URL, key: SUPABASE_ANON_KEY };


const FALLBACK_PROPERTIES = [
  {id:'m1', price:1180000, title:'דירת 4 חדרים, שכונת רמת דוד', rooms:4, property_type:'דירה', deal_type:'sale', category:'residential', lat:32.6078, lng:35.2897, agency_name:'משרד תיווך העמק', is_promoted:true},
  {id:'m2', price:4200, title:'דירת 3 חדרים להשכרה, מרכז העיר', rooms:3, property_type:'דירה', deal_type:'rent', category:'residential', lat:32.6100, lng:35.2950, agency_name:'נדל״ן גלבוע', is_promoted:false},
  {id:'m3', price:2350000, title:'בית פרטי, שכונת גבעת המורה', rooms:6, property_type:'בית פרטי', deal_type:'sale', category:'residential', lat:32.6020, lng:35.2830, agency_name:'בית ונחלה', is_promoted:true},
];
/* מבזקי ברירת המחדל — מה שהרצועה מציגה בשנייה הראשונה, לפני שהתשובה
   מ-Supabase חוזרת, וגם אם היא לא חוזרת בכלל. השדות זהים לאלה שמגיעים
   מ-news_items_public, כדי שהרצועה והמודאל לא יצטרכו להבחין ביניהם.
   בלי published_at בכוונה: אלה לא ידיעות מתוארכות, והמודאל מדלג על חותמת
   הזמן כשאין. */
const FALLBACK_TICKER = [
  {headline:'חם מהשטח: דירת 4 חדרים בעפולה נמכרה ב-1,350,000 ₪', category:'עסקאות ומחירים', is_local:true},
  {headline:'עדכון: ריבית הפריים נותרה יציבה לחודש השני ברציפות', category:'משכנתאות וריבית', is_local:false},
];
/* גרדיאנטים לכיסויי כתבות שאין להן תמונה (הנכסים עברו לממלא מקום ממותג) */
const CARD_GRADIENTS = ['linear-gradient(155deg,#0e2a6b,#0d1b3d)','linear-gradient(155deg,#0d1b3d,#1c3f8e)','linear-gradient(155deg,#08194a,#0e2a6b)','linear-gradient(155deg,#0e2a6b,#3a4f86)','linear-gradient(155deg,#0d1b3d,#0e2a6b)','linear-gradient(155deg,#1c3f8e,#08194a)'];

/* ניקוי ערך שמגיע מה-DB לפני הזרקה ל-innerHTML (גם בתוך מאפיין src/alt).
   מוגדר כאן, למעלה, כי הוא משמש גם את קרוסלת המשרדים, גם את בלון המפה
   וגם את ממלא המקום של נכס בלי תמונות. */
/* ‏escAttr הוא שם מקומי היסטורי ל-escapeHtml שב-assets/esc.js. ההגדרה
   הקודמת כאן טיפלה ב-‎& " <‎ בלבד — בלי גרש בודד ובלי ‎>‎ — ולכן ערך
   בתוך מאפיין בגרש בודד היה יוצא ממנו החוצה. */
function escAttr(s){ return escapeHtml(s); }

/* יש לנכס תמונה ראשית אמיתית? (מערך ריק, null או מחרוזת ריקה — אין) */
function hasPhoto(p){
  const img = p && p.images && p.images[0];
  return typeof img === 'string' && img.trim() !== '';
}

/* לוגו הפלטפורמה משמש כברירת מחדל אחרונה בממלא המקום — כשלנכס אין תמונות
   וגם למשרד שלו אין לוגו או שם. */
const SITE_LOGO = 'assets/logo-shuknadlan.svg';
const NO_PHOTOS_NOTE = 'תמונות של הנכס יעלו בקרוב';

/* תמונת כרטיס מוקטנת (‏docs/image-sizes.md). התמונות נשמרות בגודל מלא (עד
   כמה MB), ובטלפון דף התוצאות הוריד כ-25MB. ‏render/image של Supabase מקטין
   לרוחב הכרטיס ומגיש WebP לדפדפן שמקבל אותו - אותה נקודה שתמונת השער בדף
   הנכס כבר עוברת בה (‏heroRenderUrl). כתובת שאינה מהאחסון שלנו - כמו שהיא. */
function cardImgUrl(url, w){
  if (typeof ListingMedia !== 'undefined') return ListingMedia.renderUrl(url, w || 640);
  const s = String(url || '');
  const marker = '/storage/v1/object/public/';
  const at = s.indexOf(marker);
  if (at < 0) return s;
  const path = s.slice(at + marker.length).split(/[?#]/)[0];
  if (!path) return s;
  return s.slice(0, at) + '/storage/v1/render/image/public/' + path + '?width=' + (w || 640) + '&resize=contain&quality=70';
}

/* ‏resize=contain ולא cardImgUrl: ‏width לבדו ב-render/image הוא cover, כלומר
   רצועה מהמרכז בגובה המקור (לוגו 512x512 חזר 200x512, חתוך). אותה המרה
   כמו PropertyCard.imageUrl בלי גובה. */
function fitImgUrl(url, w){ return PropertyCard.imageUrl(url, w); }
/* תמונה מוקטנת לאלמנט שנבנה ב-DOM (לוגו, תמונת נושא, פנים של הצוות):
   קודם העותק המוקטן, ואם render/image נכשל (למשל SVG, שהוא אינו ממיר) -
   פעם אחת הקובץ המקורי, ורק אז onFail. בלי זה דף הבית הוריד כ-5MB של
   תמונות מקור לאריחים של עשרות פיקסלים (‏docs/image-sizes.md). */
function setSizedImg(img, url, w, onFail){
  const small = fitImgUrl(url, w);
  let tried = small === url;
  img.addEventListener('error', ()=>{
    if (!tried){ tried = true; img.src = url; return; }
    onFail();
  });
  img.src = small;
}
/* אותו דבר ל-img שנכתב כמחרוזת HTML: ‏src מוקטן, ו-data-full לניסיון השני */
const IMG_RETRY_FULL = "if(!this.dataset.tried&&this.dataset.full){this.dataset.tried='1';this.src=this.dataset.full;return}this.remove()";

/* התמונה הראשית של נכס היא images[0], כ-<img> עם alt. נכס בלי תמונות מקבל את
   thumbFallback: לוגו המשרד שהנכס שייך אליו + "תמונות של הנכס יעלו בקרוב",
   במקום הגרדיאנט האדום שנראה כמו תמונה שבורה. */
function thumbFallback(p){
  if (hasPhoto(p)) return '';
  // v10 (סבב 4 חלק 3): שורת תוצאה בלי תמונות - אווטאר ותג "אין תמונות" (assets/no-photo.js)
  if (window.NoPhoto && NoPhoto.on()) return NoPhoto.html(p, {}, 'row');
  const name = (p && p.agency_name) || '';
  const logo = (p && p.agency_logo) || (name ? '' : SITE_LOGO);
  const mark = logo
    ? `<img class="tf-logo" src="${escAttr(logo)}" alt="${escAttr(name)}" loading="lazy" onerror="this.remove()">`
    : `<span class="tf-logo tf-initial" aria-hidden="true">${escAttr(name.trim()[0] || '?')}</span>`;
  return `<div class="thumb-fallback">
      ${mark}
      ${name ? `<span class="tf-agency">${escAttr(name)}</span>` : ''}
      <span class="tf-note">${NO_PHOTOS_NOTE}</span>
    </div>`;
}
/* מחיר מסחרי נמסר כמעט תמיד לפני מע"מ, ולכן "+ מע״מ" מוצג ליד המחיר
   אלא אם הסוכן/ת סימן/ה במפורש שהמחיר כולל (‏price_includes_vat = true).
   אותו כלל ב-property-card.js, property.js, home.js ו-open-house.html. */
/* יחידת המחיר (‏price_unit, docs/price-unit.md): 'sqm' הוא מחיר למ״ר - בהשכרה
   למ״ר לחודש. ריק = לפי סוג העסקה, כמו שהיה: השכרה לחודש, מכירה סה״כ.
   אותו כלל ב-property-card.js, property.js, home.js, crm.js, open-house.html,
   instagram.html, showcase.js, og-tags.ts ו-marketing-copy.ts. */
function priceUnitOf(p){
  return p.price_unit || (p.deal_type === 'rent' ? 'month' : 'total');
}
function priceLabel(p){
  const vat = p.category === 'commercial' && p.price_includes_vat !== true ? ' + מע״מ' : '';
  const unit = priceUnitOf(p);
  const per = unit === 'sqm' ? (p.deal_type === 'rent' ? ' למ״ר לחודש' : ' למ״ר') : unit === 'month' ? '/חוד׳' : '';
  return '₪' + Number(p.price).toLocaleString('he-IL') + per + vat;
}

/* ============================================================
   PART 1 — core UI. No external dependency. Always works.
   ============================================================ */

/* ---------- הרקע הזורם של הדף ----------
   השכבות, האנימציות וההיסט לפי הגלילה יושבים כולם ב-assets/page-bg.js, שכבר
   רשם לעצמו מאזיני scroll ו-resize כשהרכיב את הרקע. מה שנשאר כאן הוא נקודת
   הכניסה היחידה שהדף צריך: ‏applyA11y() קורא ל-requestPageBgFlow() כדי
   לעצור או להחזיר את התנועה ב"עצירת אנימציות", והמעטפת מעבירה את זה הלאה. */
function requestPageBgFlow(){
  if (window.PageBg) window.PageBg.refresh();
}


/* ---------- Accessibility panel ----------
   חלק מ-PART 1 בכוונה: ההגדרות חייבות לעבוד גם כשה-CDN של Supabase/Leaflet
   נכשל. ההעדפה נשמרת ב-localStorage ומוחלת מיד בטעינה הבאה.            */
const A11Y_MODES = ['a11y-contrast', 'a11y-links', 'a11y-readable', 'a11y-nomotion'];
const A11Y_KEY = 'shuknadlan_a11y';
const A11Y_FONT_MIN = 90, A11Y_FONT_MAX = 160, A11Y_FONT_STEP = 10;

function readA11y(){
  try{
    const raw = localStorage.getItem(A11Y_KEY);
    const saved = raw ? JSON.parse(raw) : {};
    return { fontPct: Number(saved.fontPct) || 100, modes: Array.isArray(saved.modes) ? saved.modes : [] };
  } catch(e){ return { fontPct:100, modes:[] }; }
}

function applyA11y(prefs){
  document.documentElement.style.fontSize = prefs.fontPct === 100 ? '' : prefs.fontPct + '%';
  A11Y_MODES.forEach(m => document.documentElement.classList.toggle(m, prefs.modes.includes(m)));

  const label = document.getElementById('a11yFontReset');
  if (label) label.textContent = prefs.fontPct + '%';
  document.querySelectorAll('.a11y-panel .opt').forEach(btn=>{
    const on = prefs.modes.includes(btn.dataset.a11y);
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('.state').textContent = on ? 'פועל' : 'כבוי';
  });

  // "עצירת אנימציות" נכנס/יוצא כאן, ולכן זה גם הרגע לעצור או להחזיר את
  // ההיסט של הרקע הזורם (אנימציות ה-CSS שלו נעצרות מהמחלקה עצמה)
  requestPageBgFlow();

  try{ localStorage.setItem(A11Y_KEY, JSON.stringify(prefs)); } catch(e){}
}

let a11yPrefs = readA11y();
applyA11y(a11yPrefs);

const a11yFab = document.getElementById('a11yFab');
const a11yPanel = document.getElementById('a11yPanel');

function setA11yPanel(open){
  a11yPanel.dataset.open = String(open);
  a11yFab.setAttribute('aria-expanded', String(open));
  if (open) a11yPanel.querySelector('button').focus();
}

a11yFab.addEventListener('click', (e)=>{
  e.stopPropagation();
  setA11yPanel(a11yPanel.dataset.open !== 'true');
});
a11yPanel.addEventListener('click', e => e.stopPropagation());
document.addEventListener('click', ()=>{ if (a11yPanel.dataset.open === 'true') setA11yPanel(false); });
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && a11yPanel.dataset.open === 'true'){ setA11yPanel(false); a11yFab.focus(); }
});

document.querySelectorAll('.a11y-panel .opt').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const mode = btn.dataset.a11y;
    a11yPrefs.modes = a11yPrefs.modes.includes(mode)
      ? a11yPrefs.modes.filter(m => m !== mode)
      : a11yPrefs.modes.concat(mode);
    applyA11y(a11yPrefs);
  });
});

function stepA11yFont(delta){
  a11yPrefs.fontPct = Math.min(A11Y_FONT_MAX, Math.max(A11Y_FONT_MIN, a11yPrefs.fontPct + delta));
  applyA11y(a11yPrefs);
}
document.getElementById('a11yFontUp').addEventListener('click', ()=> stepA11yFont(A11Y_FONT_STEP));
document.getElementById('a11yFontDown').addEventListener('click', ()=> stepA11yFont(-A11Y_FONT_STEP));
document.getElementById('a11yFontReset').addEventListener('click', ()=>{
  a11yPrefs.fontPct = 100; applyA11y(a11yPrefs);
});
document.getElementById('a11yReset').addEventListener('click', ()=>{
  a11yPrefs = { fontPct:100, modes:[] };
  applyA11y(a11yPrefs);
});

/* ---------- Mobile menu ---------- */
const menuToggle = document.getElementById('menuToggle');
const mobileMenu = document.getElementById('mobileMenu');
menuToggle.addEventListener('click', () => {
  const open = mobileMenu.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', open);
});
function closeMobileMenu(){
  mobileMenu.classList.remove('open');
  menuToggle.setAttribute('aria-expanded', false);
}

/* כל לחיצה על פריט בתפריט סוגרת אותו. רוב היעדים הם עוגנים באותו עמוד,
   ועוגן אינו טעינה מחדש — התפריט היה נשאר פתוח מעל היעד שאליו בדיוק
   גללנו, ודוחף אותו בגובהו מחוץ למסך. */
mobileMenu.addEventListener('click', (e)=>{
  if (e.target.closest('a')) closeMobileMenu();
});
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && mobileMenu.classList.contains('open')) closeMobileMenu();
});

/* ---------- "איך עובד הדירוג?" ----------
   ‏P1-T2: נפתח מה-(i) שליד "משרדים מובילים" (‏v10), ובלי הדגל - מהקישור "איך נקבע
   הדירוג?" שליד "צפייה בכל". ה-(i) של "האנשים מאחורי העסקאות" הוא בועה רגילה. */
const ratingInfoModal = document.getElementById('ratingInfoModal');
function ratingInfoClose(){ ratingInfoModal.classList.remove('open'); }
[['ratingInfoLink', 'dm_top_title'], ['ratingInfoLink2', 'dm_link']].forEach(([id, from]) => {
  document.getElementById(id)?.addEventListener('click', (e)=>{
    e.preventDefault();
    closeMobileMenu();
    ratingInfoModal.classList.add('open');
    if (window.shukTrack) window.shukTrack('rating_info_open', { from });
  });
});
document.getElementById('ratingInfoClose').addEventListener('click', ratingInfoClose);
document.getElementById('ratingInfoDone').addEventListener('click', ratingInfoClose);
ratingInfoModal.addEventListener('click', (e)=>{ if (e.target === ratingInfoModal) ratingInfoClose(); });
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && ratingInfoModal.classList.contains('open')) ratingInfoClose();
});

/* ---------- Deal toggle (hero search) ---------- */
document.querySelectorAll('.deal-toggle button').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    btn.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
  });
});


/* ---------- Newsflash ticker rotation (starts with fallback text immediately) ----------
   הרצועה מתחילה לרוץ מיד עם מבזקי ברירת המחדל, ו-initTicker() ב-PART 2
   מחליף אותם במה שנאסף מהפידים ברגע שהתשובה מ-Supabase חוזרת. כך אין
   רצועה ריקה בטעינה, ואין תלות ב-DB לתצוגה הראשונה. */
const TICKER_MAX = 10;   // כמה מבזקים נשמרים לרוטציה ולמודאל
/* ‏tickerFallback() ולא FALLBACK_TICKER ישירות: בשוק שאינו ברירת המחדל
   מבזקי הדמו של עפולה אינם מוצגים (ראו loadTicker). */
function tickerFallback(){
  return marketText(FALLBACK_TICKER, () => FALLBACK_TICKER.filter(i => !i.is_local));
}
let TICKER_ITEMS = tickerFallback();
let tickerIndex = 0;
const tickerText = document.getElementById('tickerText');
const newsModal = document.getElementById('newsModal');
const newsModalList = document.getElementById('newsModalList');

function renderTicker(){
  if (!TICKER_ITEMS.length) return;
  const item = TICKER_ITEMS[tickerIndex];
  tickerText.textContent = item.headline || '';
  tickerIndex = (tickerIndex + 1) % TICKER_ITEMS.length;
  // הפעלה מחדש של אנימציית ההחלפה: הסרת המחלקה, קריאה שמאלצת reflow,
  // והחזרתה. בלי הקריאה הזו הדפדפן מאחד את שני השינויים ולא מריץ כלום.
  tickerText.classList.remove('swap');
  void tickerText.offsetWidth;
  tickerText.classList.add('swap');
}

/* מציב רשימת מבזקים חדשה ומתחיל אותה מההתחלה. נקרא גם מ-PART 2. */
function setTickerItems(items){
  if (!items || !items.length) return;
  TICKER_ITEMS = items.slice(0, TICKER_MAX);
  tickerIndex = 0;
  renderTicker();
  renderNewsModal();
}

renderTicker();
// הרוטציה נעצרת בזמן שהמודאל פתוח: הרשימה שם מציגה את אותם מבזקים, ושורה
// שמתחלפת מאחורי החלון רק גונבת תשומת לב.
setInterval(()=>{ if (!newsModal.classList.contains('open')) renderTicker(); }, 5000);

/* ---------- "כל העדכונים" — עשרת המבזקים האחרונים ---------- */

/* חותמת זמן יחסית. מבזק הוא לפי הגדרתו טרי, ולכן "לפני 3 שעות" אומר יותר
   מתאריך מלא; מעל שבוע חוזרים לתאריך, כי "לפני 11 ימים" כבר לא נקרא.
   היחיד והזוגי מנוסחים בנפרד — "לפני 1 שעות" הוא בדיוק סוג הטקסט שמסגיר
   שהמספר הודבק לתבנית. */
function newsTimeLabel(stamp){
  if (!stamp) return '';
  const when = new Date(stamp);
  if (isNaN(when)) return '';
  const minutes = Math.round((Date.now() - when.getTime()) / 60000);
  if (minutes < 1) return 'עכשיו';
  if (minutes === 1) return 'לפני דקה';
  if (minutes < 60) return `לפני ${minutes} דק׳`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return 'לפני שעה';
  if (hours === 2) return 'לפני שעתיים';
  if (hours < 24) return `לפני ${hours} שעות`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'אתמול';
  if (days === 2) return 'לפני יומיים';
  if (days < 8) return `לפני ${days} ימים`;
  return when.toLocaleDateString('he-IL', { day:'numeric', month:'long' });
}

/* הרשימה נבנית ב-createElement ובלי innerHTML: הכותרות והתקצירים מגיעים
   מפידים חיצוניים, ו-textContent מסלק את שאלת ההזרקה מהשורש. */
function renderNewsModal(){
  newsModalList.textContent = '';
  if (!TICKER_ITEMS.length){
    const empty = document.createElement('p');
    empty.className = 'news-empty';
    empty.textContent = 'אין מבזקים להצגה כרגע.';
    newsModalList.appendChild(empty);
    return;
  }

  TICKER_ITEMS.forEach(item => {
    const href = safeExternalUrl(item.url || '');
    const card = document.createElement(href ? 'a' : 'div');
    card.className = 'news-item';
    if (href){
      card.href = href;
      // מבזק הוא תוכן חיצוני — הוא נפתח בלשונית חדשה כדי לא לגרור את
      // הגולש/ת מחוץ לאתר באמצע גלישה.
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
    }

    const top = document.createElement('div');
    top.className = 'news-item-top';
    const badge = document.createElement('span');
    badge.className = 'news-badge' + (item.is_local ? ' local' : '');
    badge.textContent = item.category || (item.is_local ? 'עפולה והעמק' : 'נדל״ן ארצי');
    top.appendChild(badge);
    const stamp = newsTimeLabel(item.published_at);
    if (stamp){
      const time = document.createElement('span');
      time.className = 'news-time';
      time.textContent = stamp;
      top.appendChild(time);
    }
    card.appendChild(top);

    const title = document.createElement('h4');
    title.textContent = item.headline || '';
    card.appendChild(title);

    if (item.summary){
      const body = document.createElement('p');
      body.textContent = item.summary;
      card.appendChild(body);
    }
    if (item.source_name){
      const source = document.createElement('span');
      source.className = 'news-source';
      source.textContent = 'מקור: ' + item.source_name;
      card.appendChild(source);
    }
    newsModalList.appendChild(card);
  });
}

function newsModalOpen(){
  renderNewsModal();
  newsModal.classList.add('open');
  document.getElementById('newsModalClose').focus();
}
function newsModalClose(){ newsModal.classList.remove('open'); }

/* ---------- נקודות המידע ----------
   שורות המשנה של הסקציות הפכו לנקודת "i". בעכבר היא נפתחת בריחוף ובמקלדת
   בפוקוס — שניהם ב-CSS; כאן רק מסך המגע, שבו אין ריחוף: לחיצה פותחת,
   לחיצה נוספת (או בכל מקום אחר בעמוד, או Escape) סוגרת.

   החותמות שבשורת המספרים (‏‎.hero-mark[data-info]‎) נושאות את אותה בועה
   ואת אותה התנהגות, ולכן הן נכנסות לאותו סלקטור ולא לזוג מאזינים שני
   שיתפצל ממנו בעריכה הבאה. זה גם מה שנתן לחותמות הרביעית והחמישית
   (שיתופי פעולה, הדמיות) את ההתנהגות שלהן בלי שורת JS אחת. */
const INFO_TRIGGER_SEL = '.info-dot,.hero-mark[data-info]';
document.addEventListener('click', (e)=>{
  const dot = e.target.closest ? e.target.closest(INFO_TRIGGER_SEL) : null;
  document.querySelectorAll(INFO_TRIGGER_SEL).forEach(d=>{ if (d !== dot) d.classList.remove('is-open'); });
  if (dot) dot.classList.toggle('is-open');
});
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape') document.querySelectorAll(INFO_TRIGGER_SEL).forEach(d=> d.classList.remove('is-open'));
});

document.getElementById('tickerMore').addEventListener('click', newsModalOpen);
document.getElementById('tickerText').addEventListener('click', newsModalOpen);
document.getElementById('newsModalClose').addEventListener('click', newsModalClose);
document.getElementById('newsModalDone').addEventListener('click', newsModalClose);
newsModal.addEventListener('click', (e)=>{ if (e.target === newsModal) newsModalClose(); });
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && newsModal.classList.contains('open')) newsModalClose();
});

/* ---------- Mortgage calculator (pure JS, live, amortization formula) ---------- */
/* שני המחשבונים ירדו מזרימת דף הבית ועברו למודאלים שנפתחים מתפריט
   ההמבורגר. ‏"מחשבון משכנתא" בפוטר ובכל עמודי המשנה הוא קישור אל
   ‎#calc‎ (ו-‎#yield‎ לתשואה), ולכן ה-hash הוא מה שפותח את המודאל — אף
   קישור קיים באתר לא נשבר.

   ‏bindCalcModal מחזיר פותח/סוגר, ולא נשען על openModal/closeModal
   שמוגדרות בהמשך הקובץ: כמו המחשבון עצמו, המודאל חייב לעבוד גם כשה-CDN
   של supabase-js/leaflet חסום. */
function bindCalcModal({ id, closeBtn, hash, focusEl, onOpen }){
  const modal = document.getElementById(id);
  if (!modal) return { open(){}, close(){} };

  function close(){
    modal.classList.remove('open');
    // ניקוי ה-hash בסגירה: בלעדיו לחיצה חוזרת על אותו קישור בתפריט לא
    // מייצרת hashchange, והמודאל לא נפתח שוב.
    if (location.hash === hash) history.replaceState(null, '', location.pathname + location.search);
  }
  function open(){
    closeMobileMenu();
    modal.classList.add('open');
    if (onOpen) onOpen();
    const focus = focusEl && document.getElementById(focusEl);
    (focus || document.getElementById(closeBtn))?.focus({ preventScroll:true });
  }

  document.getElementById(closeBtn)?.addEventListener('click', close);
  modal.addEventListener('click', (e)=>{ if (e.target === modal) close(); });
  document.addEventListener('keydown', (e)=>{
    if (e.key === 'Escape' && modal.classList.contains('open')) close();
  });

  function fromHash(){ if (location.hash === hash) open(); }
  window.addEventListener('hashchange', fromHash);
  fromHash();

  return { open, close };
}

const calcModal = bindCalcModal({
  id:'calcModal', closeBtn:'calcModalClose', hash:'#calc',
  // הסליידרים נמדדים רק אחרי הפתיחה — לפניה הם היו במודאל מוסתר, ומילוי
  // המסלול שלהם היה מחושב על רוחב 0
  onOpen(){ ['calcPrice','calcEquity'].forEach(id => paintRange(document.getElementById(id))); },
});

/* גיליון הכניסה לפי תפקיד (6.11.2026): "כניסה" בכותרת ובתפריט פותחים אותו
   כשאין סשן. עם סשן (‏.is-in, נקבע בסקריפט המוטבע בכותרת לפני הציור) הקישור
   מוביל ישר ל-CRM, כמו קודם - מתווך/ת נכנס/ת עשר פעמים ביום ולא צריך/ה
   לבחור תפקיד בכל פעם. בלי JS הקישור נשאר /crm. */
const loginSheet = bindCalcModal({ id:'loginSheet', closeBtn:'loginSheetClose', hash:'#login' });
['hdrLogin', 'menuLogin'].forEach(id => {
  const a = document.getElementById(id);
  if (!a) return;
  a.addEventListener('click', (e)=>{
    if (document.getElementById('hdrLogin')?.classList.contains('is-in')) return;
    e.preventDefault();
    loginSheet.open();
  });
});

const LTV_THRESHOLDS = { single:0.75, replacement:0.70, investment:0.50 }; // מודול 2 §5.5 — קונפיגורבילי
const nis = n => Math.round(n).toLocaleString('he-IL');

/* מילוי המסלול של סליידר: --p הוא האחוז שהגרדיאנט ב-CSS נעצר בו. */
function paintRange(el){
  const min = parseFloat(el.min) || 0, max = parseFloat(el.max) || 100;
  const pct = max > min ? ((parseFloat(el.value) - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--p', pct.toFixed(2) + '%');
}

function updateCalculator(){
  const priceEl = document.getElementById('calcPrice');
  const equityEl = document.getElementById('calcEquity');
  const price = parseFloat(priceEl.value) || 0;
  const equity = parseFloat(equityEl.value) || 0;
  const annualRate = parseFloat(document.getElementById('calcRate').value) || 0;
  const years = parseFloat(document.getElementById('calcYears').value) || 1;

  [priceEl, equityEl].forEach(paintRange);
  document.getElementById('calcPriceOut').textContent = nis(price);
  document.getElementById('calcEquityOut').textContent = nis(equity);

  const loan = Math.max(price - equity, 0);
  const monthlyRate = (annualRate/100)/12;
  const n = years*12;
  let monthly = 0;
  if (loan > 0 && monthlyRate > 0){
    monthly = loan * (monthlyRate*Math.pow(1+monthlyRate,n)) / (Math.pow(1+monthlyRate,n)-1);
  }
  document.getElementById('calcMonthly').textContent = monthly ? (nis(monthly) + ' ₪') : '-';

  const ltv = price > 0 ? loan/price : 0;
  // ההשוואה על הערך המעוגל — אותו מספר שמוצג. עם ההשוואה על הערך הגולמי,
  // מימון של 75.1% הציג "אחוז המימון הנדרש (75%) חורג מהתקרה (75%)".
  const ltvPct = Math.round(ltv*100);
  document.getElementById('calcLtvPct').textContent = ltvPct + '%';
  document.getElementById('calcLtvFill').style.width = Math.min(ltv*100, 100) + '%';

  // התקרה לפי מה שנבחר ב"כמה מזומן": דירה יחידה 75%, דירה נוספת 50%
  const extra = calcBuyer === 'extra';
  const cap = LTV_THRESHOLDS[extra ? 'investment' : 'single'];
  const capPct = Math.round(cap*100);
  const warn = document.getElementById('calcLtvWarning');
  const minBtn = document.getElementById('calcMinEquity');
  if (ltvPct > capPct){
    warn.textContent = `אחוז המימון הנדרש (${ltvPct}%) חורג מהתקרה המקובלת ל${extra ? 'דירה נוספת' : 'דירה יחידה'} (${capPct}%) - כדאי לבדוק מול יועץ משכנתאות`;
    // ההון העצמי הנמוך ביותר שעומד בתקרה, מעוגל למעלה לצעד הסליידר (עיגול למטה היה נשאר מתחת לתקרה)
    const step = parseFloat(equityEl.step) || 1, max = parseFloat(equityEl.max) || Infinity;
    // בלי assets/purchase-costs.js אין חישוב הון מינימלי: האזהרה נשארת והכפתור מוסתר, והמחשבון ממשיך
    calcMinEquityValue = window.PurchaseCosts ? Math.min(Math.ceil(PurchaseCosts.minEquity(price, cap) / step) * step, max) : 0;
    minBtn.textContent = `הצבת הון עצמי מינימלי: ${nis(calcMinEquityValue)} ₪`;
    minBtn.hidden = !(calcMinEquityValue > equity);
  } else {
    warn.textContent = '';
    minBtn.hidden = true;
  }
  updateCashNeeded(price, equity);
}

/* ---------- "כמה מזומן צריך להביא" (7.11.2026) ----------
   הון עצמי + מס רכישה + עו״ד + תיווך + פתיחת תיק. החישוב והמדרגות ב-
   assets/purchase-costs.js (‏PurchaseCosts), משותפים למחשבון של דף הנכס. נטען כ-
   <script> רגיל לפני הקובץ הזה; אם לא נטען, הבלוק מוסתר והמחשבון נשאר עובד. */
let calcBuyer = 'single';
let calcMinEquityValue = 0;
function updateCashNeeded(price, equity){
  const box = document.getElementById('calcCash');
  if (!box) return;
  if (!window.PurchaseCosts || !(price > 0)){ box.hidden = true; return; }
  box.hidden = false;
  const c = PurchaseCosts.breakdown({ price, equity, buyer: calcBuyer });
  document.getElementById('calcCashTotal').textContent = nis(c.total);
  document.getElementById('cashEquity').textContent = nis(c.equity) + ' ₪';
  document.getElementById('cashTax').textContent = c.tax ? nis(c.tax) + ' ₪' : '0 ₪ (פטור במדרגה הראשונה)';
  document.getElementById('cashLawyer').textContent = nis(c.lawyer) + ' ₪';
  document.getElementById('cashBroker').textContent = nis(c.broker) + ' ₪';
  document.getElementById('cashBankRow').hidden = !c.bank;
  document.getElementById('cashBank').textContent = nis(c.bank) + ' ₪';
  document.getElementById('calcCashFine').textContent =
    `מס רכישה לפי מדרגות ${PurchaseCosts.TAX_AS_OF} ל${calcBuyer === 'single' ? 'דירה יחידה' : 'דירה נוספת'}; עו״ד ותיווך לפי שיעורים מקובלים, ובפועל לפי ההסכם. הערכה בלבד, לא ייעוץ מס.`;
}
document.querySelectorAll('.calc-buyer button[data-buyer]').forEach(b => {
  b.addEventListener('click', ()=>{
    calcBuyer = b.dataset.buyer;
    document.querySelectorAll('.calc-buyer button[data-buyer]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    updateCalculator();
  });
});
document.getElementById('calcMinEquity').addEventListener('click', ()=>{
  const equityEl = document.getElementById('calcEquity');
  equityEl.value = String(calcMinEquityValue);
  updateCalculator();
  equityEl.focus({ preventScroll:true });
});
['calcPrice','calcEquity','calcRate','calcYears'].forEach(id=>{
  document.getElementById(id).addEventListener('input', updateCalculator);
});
/* כפתורי ‎−/+‎ של הריבית והתקופה. clamp ל-min/max של השדה, ועיגול לפי ה-step
   כדי שלא ייווצרו שאריות float כמו 4.800000000000001. */
document.querySelectorAll('.calc-step-ctl button[data-step]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const input = document.getElementById(btn.dataset.step);
    const step = parseFloat(input.step) || 1;
    const min = parseFloat(input.min), max = parseFloat(input.max);
    const decimals = (String(step).split('.')[1] || '').length;
    let next = (parseFloat(input.value) || 0) + step * Number(btn.dataset.dir);
    next = Math.min(Math.max(next, min), max);
    input.value = next.toFixed(decimals);
    updateCalculator();
  });
});
updateCalculator();

/* ---------- Yield calculator (מחשבון תשואה למשקיעים) ----------
   הרכיב של דף המשרד (agency.html), באותו באנר מתקפל של שאר הכלים כאן.
   כמו מחשבון המשכנתא — חישוב טהור בדפדפן, בלי תלות ב-SDK ובלי שליחה: מה
   שנשלח הוא רק מה שהגולש/ת בוחר/ת לשלוח דרך ה-CTA.

   ההבדל היחיד מגרסת דף המשרד הוא ערכי הפתיחה: שם הם נגזרים מחציון הנכסים
   של אותו משרד, וכאן אין "אותו משרד" — ולכן נשארים ערכי ברירת המחדל. */
const yieldState = { price:1250000, rent:4200, costs:6000, vacancy:0.5 };
const pctText = v => v == null ? '-' : v.toFixed(1).replace(/\.0$/, '') + '%';

function updateYield(){
  const { price, rent, costs, vacancy } = yieldState;

  document.getElementById('yieldPriceOut').textContent = nis(price);
  document.getElementById('yieldRentOut').textContent = nis(rent);

  const gross = price > 0 ? (rent * 12) / price * 100 : null;
  // חודשי אי-אכלוס יורדים מההכנסה לפני ההוצאות — נכס ריק לא מפסיק לעלות כסף
  const netAnnual = rent * Math.max(12 - vacancy, 0) - costs;
  const net = price > 0 ? netAnnual / price * 100 : null;
  // החזר ההשקעה מוגדר רק כשההכנסה חיובית: הוצאות שגבוהות מהשכירות אינן
  // "אינסוף שנים" אלא הפסד, ומספר במקום הזה היה משקר
  const payback = (price > 0 && netAnnual > 0) ? price / netAnnual : null;

  document.getElementById('yieldNet').textContent = pctText(net);
  document.getElementById('yieldGross').textContent = pctText(gross);
  document.getElementById('yieldAnnual').textContent = netAnnual > 0 ? '₪' + nis(netAnnual) : '-';
  document.getElementById('yieldPayback').textContent = payback == null ? '-' : nis(payback);

  document.getElementById('yieldGrossPct').textContent = pctText(gross);
  // הפס נמדד מול 8% — התקרה המעשית של תשואה ברוטו בשוק המקומי, כך שהמילוי
  // אומר משהו במקום להיתקע תמיד ברבע הראשון
  document.getElementById('yieldGrossFill').style.width =
    Math.min(Math.max((gross || 0) / 8 * 100, 0), 100).toFixed(1) + '%';

  document.getElementById('yieldWarn').textContent = netAnnual <= 0
    ? 'ההוצאות והחודשים הריקים גבוהים מההכנסה משכירות - בתנאים האלה אין תשואה.'
    : '';
}

const yieldModal = bindCalcModal({
  id:'yieldModal', closeBtn:'yieldModalClose', hash:'#yield',
  // הסליידרים נמדדים רק אחרי הפתיחה — לפניה הם היו במודאל מוסתר, ומילוי
  // המסלול שלהם היה מחושב על רוחב 0
  onOpen(){ ['yieldPrice','yieldRent'].forEach(id => paintRange(document.getElementById(id))); },
});

[['yieldPrice','price'], ['yieldRent','rent']].forEach(([id, key])=>{
  const el = document.getElementById(id);
  el.addEventListener('input', ()=>{
    yieldState[key] = Number(el.value) || 0;
    paintRange(el);
    updateYield();
  });
  paintRange(el);
});

/* שדות ה-‎−/+‎. ‏clamp ל-min/max של השדה ועיגול לפי ה-step, כדי שלא ייווצרו
   שאריות float כמו 1.5000000000000002 בחודשי אי-האכלוס. */
const YIELD_STEP_KEYS = { yieldCosts:'costs', yieldVacancy:'vacancy' };
document.querySelectorAll('.calc-step-ctl button[data-ystep]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const input = document.getElementById(btn.dataset.ystep);
    const step = parseFloat(input.step) || 1;
    const decimals = (String(step).split('.')[1] || '').length;
    let next = (parseFloat(input.value) || 0) + step * Number(btn.dataset.dir);
    next = Math.min(Math.max(next, parseFloat(input.min)), parseFloat(input.max));
    input.value = next.toFixed(decimals);
    yieldState[YIELD_STEP_KEYS[input.id]] = Number(input.value);
    updateYield();
  });
});
Object.keys(YIELD_STEP_KEYS).forEach(id=>{
  const input = document.getElementById(id);
  input.addEventListener('input', ()=>{
    yieldState[YIELD_STEP_KEYS[id]] = Math.max(Number(input.value) || 0, 0);
    updateYield();
  });
});

// ‏CTA: מי שסיים/ה לחשב תשואה מחפש/ת נכס להשקעה, וזה בדיוק החיפוש השמור
// שבאנר מחפשי הנכס פותח — ולכן אין כאן טופס שני אלא הפניה אליו.
document.getElementById('yieldLeadOpen').addEventListener('click', ()=>{
  // המודאל נסגר לפני שהבאנר נפתח: אחרת הליד נפתח מאחורי שכבה כהה
  yieldModal.close();
  openBuyerSearch();
});

updateYield();

/* ---------- בלון ליד ייעוץ משכנתאות ----------
   נמצא כאן ולא ליד שאר המודאלים בכוונה: כמו המחשבון עצמו, הוא חייב לעבוד גם
   כשה-CDN של supabase-js/leaflet חסום. לכן הוא לא נשען על openModal/closeModal
   שמוגדרות בהמשך הקובץ, ולא על ה-SDK — השליחה היא fetch() טהור אל
   mortgage-lead-intake, בדיוק כמו אשף בעלי הנכסים.

   הליד שנוצר נכנס ל-mortgage_leads ונמכר ליועצ/ת משכנתאות אחד/ת ב-₪50
   דרך מדף הלידים ב-CRM (מיגרציה 20260826120000_mortgage_leads.sql).      */
const MORTGAGE_LEAD_FUNCTION_URL = SUPABASE_URL + '/functions/v1/mortgage-lead-intake';

const mleadModal  = document.getElementById('mleadModal');
const mleadForm   = document.getElementById('mleadForm');
const mleadDone   = document.getElementById('mleadDone');
const mleadErrorEl= document.getElementById('mleadError');

// צילום של מצב המחשבון ברגע פתיחת הבלון. נלכד בפתיחה ולא בשליחה, כדי
// שהסיכום שהמשתמש/ת רואה בטופס יהיה בדיוק מה שיישלח.
let mleadSnapshot = {};

// "יש ברשותי דירה" מתחיל ממה שנבחר במחשבון (דירה יחידה / נוספת), עד שהגולש/ת נגע/ה בו
let mleadOwnsTouched = false;
document.getElementById('mleadOwns').addEventListener('change', ()=>{ mleadOwnsTouched = true; });

function mleadCaptureSnapshot(){
  if (!mleadOwnsTouched) document.getElementById('mleadOwns').checked = calcBuyer === 'extra';
  const price  = parseFloat(document.getElementById('calcPrice').value) || 0;
  const equity = parseFloat(document.getElementById('calcEquity').value) || 0;
  const loan   = Math.max(price - equity, 0);
  mleadSnapshot = {
    property_price: price,
    equity: equity,
    interest_rate: parseFloat(document.getElementById('calcRate').value) || null,
    years: parseInt(document.getElementById('calcYears').value, 10) || null,
    monthly_payment: mleadMonthlyFromDisplay(),
  };
  const ltv = price > 0 ? Math.round((loan/price)*100) : 0;
  document.getElementById('mleadRecap').textContent =
    `מהמחשבון: נכס ${nis(price)} ₪ · הון עצמי ${nis(equity)} ₪ · ${ltv}% מימון · ` +
    `${mleadSnapshot.years} שנים בריבית ${mleadSnapshot.interest_rate}%`;
}

// ההחזר כבר חושב ומוצג; קריאה חוזרת לנוסחה כאן רק תפתח פתח לסטייה בין
// המספר שעל המסך למספר שנשלח.
function mleadMonthlyFromDisplay(){
  const digits = document.getElementById('calcMonthly').textContent.replace(/[^\d]/g, '');
  return digits ? Number(digits) : null;
}

function mleadOpen(){
  mleadCaptureSnapshot();
  mleadErrorEl.textContent = '';
  mleadModal.classList.add('open');
  document.getElementById('mleadName').focus();
}
function mleadClose(){ mleadModal.classList.remove('open'); }

document.getElementById('mleadOpenBtn').addEventListener('click', mleadOpen);
document.getElementById('mleadCloseBtn').addEventListener('click', mleadClose);
mleadModal.addEventListener('click', (e)=>{ if (e.target === mleadModal) mleadClose(); });
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && mleadModal.classList.contains('open')) mleadClose();
});

mleadForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const nameEl  = document.getElementById('mleadName');
  const phoneEl = document.getElementById('mleadPhone');
  const emailEl = document.getElementById('mleadEmail');
  const full_name = nameEl.value.trim();
  const phone     = phoneEl.value.trim();
  const email     = emailEl.value.trim();

  // אותן בדיקות רצות שוב ב-Edge Function — כאן הן רק כדי לחסוך למשתמש/ת
  // הלוך-ושוב לשרת.
  const bad = {
    name:  full_name.length < 2,
    phone: phone.replace(/\D/g, '').length < 9,
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
  };
  nameEl.classList.toggle('invalid', bad.name);
  phoneEl.classList.toggle('invalid', bad.phone);
  emailEl.classList.toggle('invalid', bad.email);
  if (bad.name)  { mleadErrorEl.textContent = 'נא להזין שם מלא'; nameEl.focus(); return; }
  if (bad.phone) { mleadErrorEl.textContent = 'נא להזין מספר טלפון תקין'; phoneEl.focus(); return; }
  if (bad.email) { mleadErrorEl.textContent = 'נא להזין כתובת אימייל תקינה'; emailEl.focus(); return; }
  mleadErrorEl.textContent = '';

  const btn = document.getElementById('mleadSubmitBtn');
  const originalLabel = btn.textContent;
  btn.textContent = 'שולח…';
  btn.disabled = true;
  try{
    const res = await fetch(MORTGAGE_LEAD_FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({
        full_name, phone, email,
        owns_property: document.getElementById('mleadOwns').checked,
        ...mleadSnapshot,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'שגיאה');
    mleadForm.hidden = true;
    mleadDone.hidden = false;
    if (window.shukTrack) shukTrack('generate_lead', { form_id:'mortgage', is_duplicate: !!data.duplicate });
  } catch(err){
    console.error('mortgage-lead-intake failed:', err);
    mleadErrorEl.textContent = 'השליחה נכשלה - בדקו חיבור לאינטרנט ונסו שוב';
    btn.textContent = originalLabel;
    btn.disabled = false;
  }
});

/* ---------- Owner-lead wizard (3 steps) ----------
   הסימון והקוד ב-assets/owner-wizard.js - רכיב אחד לדף הבית ולדף /sell (‏PR 1010,
   חלק 7 §B). כאן רק החיבור לבאנר: עפולה, ומקור homepage_owner_wizard כמו תמיד. */
const ownerWizard = window.OwnerWizard
  ? OwnerWizard.mount(document.getElementById('ownerWizard'), { source:'homepage_owner_wizard', city:'עפולה' })
  : null;

/* פתיחה וסגירה של באנר ליד — משותף לבאנר בעלי הנכסים ולבאנר מחפשי הנכס.
   שניהם נטענים סגורים: שורת ההזמנה לבדה, בכחצי מגובה הבאנר הפתוח. הלחיצה
   היא הסכמה לתת פרטים, ולכן היא גם מה שפורס את האשף — ולא ההפך. */
function bindLeadBanner({ banner, teaser, panel, onOpen }){
  const bannerEl = document.getElementById(banner);
  const teaserEl = document.getElementById(teaser);
  const panelEl  = document.getElementById(panel);
  if (!bannerEl || !teaserEl || !panelEl) return ()=>{};

  function setOpen(open){
    if (panelEl.hidden !== open) return;   // כבר במצב המבוקש
    panelEl.hidden = !open;
    bannerEl.classList.toggle('is-open', open);
    teaserEl.setAttribute('aria-expanded', String(open));
    if (open && onOpen) onOpen();
  }
  teaserEl.addEventListener('click', ()=> setOpen(panelEl.hidden));
  return setOpen;
}

bindLeadBanner({
  banner:'ownerBanner', teaser:'ownerStartBtn', panel:'ownerPanel',
  onOpen(){
    if (!ownerWizard) return;
    ownerWizard.goToStep(1);
    // ‏preventScroll: הפוקוס נועד לחסוך הקלקה, לא לקפוץ מעל שורת ההזמנה
    // שהמשתמש/ת בדיוק לחץ/ה עליה
    ownerWizard.focus();
  },
});

/* ============================================================
   PART 2 — Supabase-backed content (map, live listings, live
   ticker). Everything here is wrapped so a failure never
   touches Part 1 above.
   ============================================================ */
let sb = null;
/* החיפוש במשפט (‏assets/sentence-search.js). מוצהר כאן, למעלה, כי המקרא
   והמפה קוראים אותו מפונקציות שמוגדרות לפני שהוא מורכב (בסוף הקובץ).
   ‏null = הסקריפט לא נטען, והדף חוזר להתנהגות שלפניו. */
let sentence = null;
try {
  if (window.supabase) {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    // v10: נכס בלי תמונות משלים את תמונת הסוכן/ת מ-agency_members_public (assets/no-photo.js)
    if (window.NoPhoto && NoPhoto.on()) NoPhoto.useClient(sb);
  } else {
    console.warn('supabase-js לא נטען (CDN חסום/נכשל) - עובד במצב fallback בלבד.');
  }
} catch(e){ console.warn('יצירת Supabase client נכשלה:', e); }

/* ============================================================
   מונה החיפושים - כתיבה ל-search_events, לצד ה-dataLayer
   ------------------------------------------------------------
   כל `shukTrack('search', …)` בקובץ הזה נכתב **גם** לטבלה במסד, שמזינה
   את הבלוק "מה מחפשים באתר" בדשבורד של מנהל/ת הפלטפורמה.

   למה שניים ולא רק GA4: חוסם פרסומות מפיל את GTM ואיתו את האירוע;
   המכולה יכולה להיות לא מחוברת (וזה כבר קרה - 13 אירועים בקוד מול 0
   טריגרים); והמספר הזה שייך לאותו מסך שבו נמצא כל השאר.

   **הניקוי אינו קוסמטיקה.** הטקסט בתיבת החיפוש הוא מה שאדם הקליד, ולכן
   הוא היחיד בכל המונה שעלול להכיל פרט אישי. מי שמדביק אימייל או טלפון
   לתיבת חיפוש - וזה קורה - לא יישמר. אותן שלוש ההגנות קיימות גם כ-
   ‏check constraint במסד, כי לקוח אינו אמין: ‏80 תווים, בלי `@`, ובלי
   רצף של תשע ספרות ומעלה. **תשע ולא שש:** מחיר כמו 1500000 הוא שבע
   ספרות וחייב לעבור, אחרת נאבד בדיוק את החיפושים המעניינים.

   הפרטים: docs/search-analytics.md
   ============================================================ */
const SEARCH_EVENTS_URL = SUPABASE_URL + '/rest/v1/search_events';

/* ‏typed הוא טקסט שהוקלד כלשונו, ולכן מחמיר מ-term: גם טלפון עם מקפים או רווחים
   ("050-123-4567"), שרצף של תשע ספרות אינו תופס. ‏term הוא המשפט שהחיפוש בנה, ומספרים
   בו הם מחירים וחדרים - שם ההחמרה הייתה מאבדת שורות תקינות. */
function cleanTypedSearch(raw){
  const t = cleanSearchTerm(raw);
  return t && !/(?:[0-9][\s\-.]?){9,}/.test(t) ? t : null;
}

function cleanSearchTerm(raw){
  try{
    const t = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ').toLowerCase();
    if (!t) return null;
    if (t.length > 80) return null;          // טקסט ארוך מדי אינו מונח חיפוש
    if (t.indexOf('@') !== -1) return null;  // אימייל
    if (/[0-9]{9,}/.test(t)) return null;    // טלפון או ת"ז
    return t;
  } catch(e){ return null; }
}

/* אותו מזהה סשן שכבר מזין את property_views, כדי שחיפוש וצפייה באותו
   ביקור ייקראו כאותו אדם. חי עד סגירת הלשונית, ואינו עובר בין מכשירים. */
function visitorSessionId(){
  try{
    let id = sessionStorage.getItem('shuknadlan_session_id');
    if (!id){
      id = 'sess_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem('shuknadlan_session_id', id);
    }
    return /^sess_[a-z0-9]{1,48}$/.test(id) ? id : null;
  } catch(e){ return null; }   // גלישה פרטית: המונה ממשיך בלי מזהה
}

function logSearchToDb(row){
  try{
    const body = {
      source:       row.source,
      term:         cleanSearchTerm(row.term),
      /* ‏typed: מה שהוקלד בפועל. ‏term הוא המשפט שהחיפוש בנה, ומה שלא זוהה נעלם
         ממנו ("חנות החשמל" ← "חנות"). אותו ניקוי, ואותן הגנות גם במסד. */
      typed:        cleanTypedSearch(row.typed),
      deal_type:    row.dealType || 'all',
      category:     row.category || 'all',
      filter_count: Math.max(0, Math.min(50, Number(row.filterCount) || 0)),
      result_count: Math.max(0, Math.min(100000, Number(row.resultCount) || 0)),
      /* ‏false = המשפט התייצב על אפס ואיש לא ביקש לראות. ברירת המחדל
         היא true, כדי ששדה שנשכח ייספר כחיפוש רגיל ולא כמצב שהוסק. */
      submitted:    row.submitted !== false,
      session_id:   visitorSessionId()
      /* occurred_at נקבע בשרת. הלקוח אינו שולח זמן. */
    };
    const send = (b) => fetch(SEARCH_EVENTS_URL, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
        /* ‏**return=minimal אינו אופטימיזציה - הכתיבה תלויה בו.** לתפקיד
           anon יש insert על הטבלה ותו לא; return=representation היה
           מוסיף returning, שדורש select, וכל הכתיבה הייתה נכשלת ב-401. */
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(b),
      keepalive: true
    });
    /* האתר עולה לפני המיגרציה: בלי העמודה typed כל השורה נדחית, ולכן שולחים
       שוב בלעדיה. מונה שמאבד חיפוש בגלל שדה חדש גרוע מהשדה החסר. */
    send(body).then(function(r){
      if (r && r.status === 400 && body.typed != null){ delete body.typed; return send(body); }
    })['catch'](function(){ /* אין רשת, או שהמיגרציה טרם רצה - מונה, לא תקלה */ });
  } catch(e){ /* מדידה לא שוברת אתר */ }
}

/* ---------- שם מקום שלא זוהה ----------
   ‏"דירה ביוקה פארק": השם אינו שכונה, כינוי או יישוב שאנחנו מכירים, והחיפוש
   ממשיך בלעדיו. הוא נרשם ל-area_name_misses, ומשם מנהל/ת הפלטפורמה רואה
   אותו בדשבורד ("שמות שלא זוהו") ומאשר/ת אותו ככינוי של שכונה - ומאותו רגע
   האתר והבוטים מזהים אותו (‏docs/search-core.md, "הלולאה"). אותן הגנות של
   מונה החיפושים: עד 60 תווים, בלי @ ובלי רצף ספרות, insert בלבד. */
const AREA_MISSES_URL = SUPABASE_URL + '/rest/v1/area_name_misses';
function logAreaMiss(phrase, resultCount, city){
  try{
    const t = String(phrase || '').trim().replace(/\s+/g, ' ');
    if (t.length < 2 || t.length > 60 || t.indexOf('@') !== -1 || /[0-9]{9,}/.test(t)) return;
    fetch(AREA_MISSES_URL, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
        // ‏insert בלבד ל-anon - בלי returning (ראו logSearchToDb)
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        phrase: t,
        city: String(city || '').slice(0, 60) || null,
        source: 'site',
        result_count: Math.max(0, Math.min(100000, Number(resultCount) || 0)),
        session_id: visitorSessionId()
      }),
      keepalive: true
    })['catch'](function(){ /* מדידה, לא תקלה */ });
  } catch(e){ /* מדידה לא שוברת אתר */ }
}

/* ---------- מילה שלא זוהתה ----------
   ‏"דירה עם גינה": אין מאפיין כזה, והחיפוש ממשיך בלעדיו. נרשם ל-
   search_word_misses (‏kind = 'feature'), ומשם מנהל/ת הפלטפורמה רואה מה מבקשים
   ואין לו מילה ("מילים שלא זוהו" בדשבורד). אותן הגנות, עד 40 תווים. */
const WORD_MISSES_URL = SUPABASE_URL + '/rest/v1/search_word_misses';
function logWordMiss(kind, phrase, city){
  try{
    const t = String(phrase || '').trim().replace(/\s+/g, ' ');
    if (t.length < 2 || t.length > 40 || t.indexOf('@') !== -1 || /[0-9]{9,}/.test(t)) return;
    fetch(WORD_MISSES_URL, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
        // ‏insert בלבד ל-anon - בלי returning (ראו logSearchToDb)
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        kind: kind === 'type' ? 'type' : 'feature',
        phrase: t,
        city: String(city || '').slice(0, 60) || null,
        source: 'site',
        visitor: visitorSessionId()
      }),
      keepalive: true
    })['catch'](function(){ /* מדידה, לא תקלה */ });
  } catch(e){ /* מדידה לא שוברת אתר */ }
}

/* קידום נמכר לחלון של 72 שעות. ‏expire_promotions ב-DB מכבה את is_promoted
   כל רבע שעה, והבדיקה מול promoted_until כאן סוגרת גם את הפער הזה, כדי
   שנכס לא יישאר עם סרט "מקודם" אחרי שהחלון נגמר. ‏promoted_until ריק =
   קידום ידני/היסטורי בלי מועד סיום.                                     */
const isPromoted = p => !!p.is_promoted && (!p.promoted_until || new Date(p.promoted_until) > new Date());

/* העמודות שכל תצוגות הנכסים בעמוד הבית נשענות עליהן — המפה, מדפי
   הנכסים ושורות התוצאות. loadProperties ו-runSearch חייבות למשוך בדיוק את
   אותה רשימה, אחרת תוצאות חיפוש יורדות לברירות מחדל (גרדיאנט במקום תמונה,
   "עפולה והעמק" במקום הכתובת) ברגע שהמשתמש חיפש. */
/* created_at נטען אף שהמיון מה-DB כבר עושה בו שימוש: הרשימה חוזרת
   ממוינת מקודמים-קודם, ומדפי הנכסים (‏newestFirst ב-assets/prop-shelf.js)
   צריכים את התאריך עצמו כדי למיין מחדש לפי סדר ההעלאה, בלי הקידום. */
/* ‏floor, features, video_url ו-tour_3d_url נוספו כדי שאריח הנכס יוכל
   להציג את שורת המאפיינים (חדרים · מ״ר · קומה · חניה), את תגיות הבלעדיות
   והמדיה, ולתת עדיפות בתצוגה לנכסים שיש להם וידאו או סיור. כולן עמודות
   ותיקות שדף הסוכן/ת ודף המשרד כבר שולפים. */
const PROPERTY_SELECT =
  'id, price, price_unit, price_total, title, rooms, size_sqm, floor, city, city_id, street, address, property_type, deal_type, category, price_includes_vat, mamad_location, ' +
  'created_at, lat, lng, is_promoted, promoted_until, images, features, video_url, tour_3d_url, has_virtual_tour, neighborhood_id, ' +
  /* יריד הבתים הפתוחים: שלוש העמודות נשלפות יחד כי התצוגה בודקת את החלון
     ולא את הדגל לבדו (ראו assets/open-house.js). בלעדיהן הפין על המפה,
     התגית על האריח והבאנר שמעל תיבת הנכסים לא היו יודעים על היריד דבר. */
  'open_house, open_house_start, open_house_end, ' +
  /* הסינון המתקדם של החיפוש במשפט רץ בדפדפן, על אותה רשימה - ולכן העמודות
     שהוא מסנן לפיהן נטענות כאן (‏applyAdvancedFilters). */
  'condition, project_status, move_in_soon, move_in_date, restrooms_location, storage_location, ' +
  /* ‏sales_area - השכונה של נכס שאין לו neighborhood_id, דרך המפענח המשותף
     (‏SearchCore.propertyAreas). לנכס עם שכונה הוא אינו נקרא. */
  'sales_area, ' +
  /* מיקום משוער (אזור תעשייה, חלקה גדולה): הפין מסומן ככזה במפה, עם הבועית
     של assets/approx-location.js. docs/property-map.md */
  'location_precision, location_radius_m, ' +
  /* ‏P1-U1: מי מפרסם את הנכס - לסינון משרדים ויועצי נדל״ן לפי התמחות ואזור */
  'agent_id, agency_id, ' +
  'video_poster_url, agencies!properties_agency_id_fkey(name, logo_url, cover_url), neighborhoods(name,is_planned)';

const shapeProperty = p => ({
  ...p,
  agency_name: p.agencies?.name || '',
  // הלוגו נטען כדי שנכס בלי תמונות יציג את מיתוג המשרד שלו במקום אריח ריק
  agency_logo: p.agencies?.logo_url || '',
  // v10: תמונת השער של המשרד - רמה A של נכס בלי תמונות (assets/no-photo.js)
  agency_cover: p.agencies?.cover_url || '',
  neighborhood_name: (p.neighborhoods && !p.neighborhoods.is_planned && p.neighborhoods.name) || '',
});

/* ---------- MARKET_FILTER: הנכסים של השוק שהדף מציג ----------
   docs/regional-pages.md, שלב 2. ‏check_markets.py מחפש את השם הזה: כל עוד
   הוא אינו כאן, שוק שאינו ברירת המחדל אינו יכול להידלק - אחרת
   ‏/haifa היה מציג את נכסי עפולה תחת השם "חיפה והקריות".

   הנכסים, המלאי המסחרי, יריד הבתים הפתוחים, החיפוש, השכונות וכרטיסי
   המשרדים והמתווכים - כולם עוברים כאן. */
/* הכלל עצמו - include לשוק רגיל, exclude לשוק ברירת המחדל, והנפילה בכשל -
   יושב ב-assets/market-scope.js, כדי שדף הבית, ‏/agencies, ‏/agents ו-
   ‏/projects לא יוכלו להיפרד. כאן רק העטיפות, עם נפילה ל"אין סינון" אם
   הקובץ לא נטען (חוסם, רשת): בדיוק ההתנהגות שהייתה לפני השווקים.

   ‏window.CityContext ולא CityCtx בתוך MarketScope: המלאי המסחרי ויריד הבתים
   הפתוחים נטענים ב-IIFE שרץ בזמן טעינת הסקריפט, מאות שורות לפני שה-const
   ‏CityCtx מאותחל - גישה אליו היא TDZ שנבלע ב-catch, והמדף נופל בשקט
   לנתוני ה-fallback. */
/* טקסט שתלוי בשוק. בשוק ברירת המחדל - המחרוזת המקורית, מילה במילה, כך
   שדף הבית של עפולה אינו משתנה באות אחת; בשוק אחר - מה ש-other מחזירה.
   ‏function ולא const, ו-window.CityContext ולא CityCtx: חלק מהקוראים רצים
   בזמן טעינת הסקריפט, לפני ש-CityCtx מאותחל (ראו למטה). */
function marketText(afula, other){
  const ctx = window.CityContext;
  const m = ctx && typeof ctx.market === 'function' ? ctx.market() : null;
  return (!m || m.isDefault) ? afula : other(m);
}

const MS = window.MarketScope || null;
function marketFilterSpec(){ return MS ? MS.spec(sb) : Promise.resolve(null); }
function marketOrFilter(spec){ return MS ? MS.orFilter(spec) : null; }
function inMarket(spec, cityId, slugs){ return MS ? MS.inMarket(spec, cityId, slugs) : true; }
/* אזורי הפעילות של הסוכנים (agency_members.service_markets) - ריק בכשל */
function marketMembers(){ return MS && MS.memberMarkets ? MS.memberMarkets(sb) : Promise.resolve({ byAgent:new Map(), byAgency:new Map() }); }
function applyMarketFilter(query, spec){ return MS ? MS.apply(query, spec) : query; }
/* סבב 5 §1: ‏market_slug במסד מחזיר null לגולש/ת אנונימי/ת, ולכן הסינון בשרת מעביר הכול -
   כולל נכסים משדה נחום ומנוף הגליל. כל שליפה עם סינון שוק עוברת גם כאן, באתר החי */
function keepMarketRows(rows, spec){ return MS && MS.keepRows ? MS.keepRows(rows, spec) : rows; }

/* כל הנכסים הפעילים במאגר, ולא רק 12: המפה בעמוד הבית אמורה להראות את
   התמונה המלאה של השוק לפני שהגולש בכלל חיפש. המקודמים ראשונים, ואחריהם
   הנכסים החדשים — הסדר קובע גם את הקרוסלה וגם את הגריד שלמטה. */
/* ‏1,000 הוא התקרה של PostgREST (‏max-rows). ‏300 חתך נכסים ותיקים מהמפה ומהחיפוש
   כבר ב-26.11.2026: 342 פעילים, ו-42 הוותיקים לא נטענו (נכס 1038, חנות להשכרה).
   המסחרי נשלף בנפרד (‏loadCommercialProperties) ולכן לא נפגע, אבל מגורים ותיקים כן.
   מעבר ל-1,000 צריך עימוד או facets במסד (docs/sentence-search.md, סעיף 2). */
const PROPERTY_LIMIT = 1000;

/* מזהי הנכסים שיש להם גינה (‏has_own_garden, עמודה מחושבת: שטח גינה בקומה 3 ומטה, או "גינה" בתיאור
   שאינה משותפת). נשלף בנפרד ולא ב-PROPERTY_SELECT: **עמודה שאינה קיימת במסד מפילה את שליפת
   הנכסים כולה והדף נופל לנתוני הדמו**, והאתר עולה לפני המיגרציה. כאן כישלון = אין נכסים נוספים. */
async function loadGardenIds(){
  if (!sb) return new Set();
  try{
    const { data, error } = await sb.from('properties').select('id').eq('status', 'active').eq('has_own_garden', true).limit(1000);
    if (error || !Array.isArray(data)) return new Set();
    return new Set(data.map(r => r.id));
  } catch(e){ return new Set(); }
}

async function loadProperties(){
  if (!sb) return FALLBACK_PROPERTIES;
  try{
    const spec = await marketFilterSpec();
    const { data, error } = await applyMarketFilter(sb
      .from('properties')
      .select(PROPERTY_SELECT)
      .eq('status', 'active'), spec)
      .order('is_promoted', { ascending:false })
      .order('created_at', { ascending:false })
      .limit(PROPERTY_LIMIT);
    /* ‏בשוק שאינו ברירת המחדל, "אין נכסים" היא תשובה אמיתית ולא תקלה: נתוני
       ה-fallback הם נכסי דמו של עפולה, ודף חיפה שמציג אותם משקר. */
    if (!error && Array.isArray(data) && data.length === 0 && marketText(false, () => true)) return [];
    if (error || !data || data.length === 0) throw error || new Error('empty');
    return keepMarketRows(data, spec).map(shapeProperty);
  } catch(e){
    if (marketText(false, () => true)) return [];
    console.warn('נכשל טעינת נכסים מה-DB, משתמש בנתוני fallback:', e);
    return FALLBACK_PROPERTIES;
  }
}

/* המבזקים שהרצועה מציגה, משני מקורות:

   1. ‏news_items_public — מה שמנוע המבזקים אסף אוטומטית מפרסומי עיריית
      עפולה ומאתרי הנדל"ן המובילים (news_scraper.py, רץ ב-GitHub Actions
      כל שעתיים). ראו docs/news-ticker.md.
   2. ‏market_deals — עסקאות שנסגרו בפלטפורמה עצמה. זה המבזק שאף אתר חדשות
      לא יכול לתת, ולכן הוא נשאר גם כשיש שפע ידיעות חיצוניות.

   שני המקורות מתמזגים לרשימה אחת ממוינת לפי זמן, ונחתכים לעשרה — בדיוק
   מה שהרוטציה והמודאל מציגים. ‏limit גבוה מ-TICKER_MAX בכוונה: המיזוג הוא
   שקובע מי נכנס לעשירייה, ולא הסדר שבו חזרו השאילתות.

   שתי השאילתות רצות במקביל, וכישלון של אחת (טבלה שטרם נוצרה בסביבה הזו)
   אינו מפיל את השנייה — ‎allSettled‎ ולא ‎all‎. */
/* ‏מבזק מקומי (‏is_local) הוא של עפולה והעמק - מנוע המבזקים אוסף מפרסומי
   העירייה ומאתרים אזוריים (news_engine/). בשוק אחר הוא אינו מקומי אלא זר,
   ולכן שם מוצגים רק המבזקים הארציים, בלי עסקאות הפלטפורמה (שרובן בעפולה)
   ובלי מבזק הדמו של עפולה. היקף מבזקים לכל שוק - שלב 4 ב-regional-pages. */
async function loadTicker(){
  const otherMarket = marketText(false, () => true);
  if (!sb) return tickerFallback();
  try{
    const [newsRes, dealsRes] = await Promise.allSettled([
      sb.from('news_items_public')
        .select('headline, summary, url, category, is_local, source_name, published_at')
        .order('published_at', { ascending:false })
        .limit(TICKER_MAX),
      sb.from('market_deals')
        .select('property_type, rooms, city, sale_price, sold_at, price_basis')
        .order('sold_at', { ascending:false })
        .limit(3),
    ]);

    const allNews = newsRes.status === 'fulfilled' ? (newsRes.value.data || []) : [];
    const news = otherMarket ? allNews.filter(n => !n.is_local) : allNews;
    const deals = (!otherMarket && dealsRes.status === 'fulfilled') ? (dealsRes.value.data || []) : [];

    const items = [
      ...news.map(n => ({
        headline: n.headline,
        summary: n.summary || '',
        url: n.url || '',
        category: n.category || '',
        is_local: !!n.is_local,
        source_name: n.source_name || '',
        published_at: n.published_at,
      })),
      /* ‏price_basis: המבזק אומר "נמכרה ב-₪X", וזו הצהרה על מחיר עסקה.
         שורה שנרשמה לפי המחיר המבוקש (`asking`) אינה יכולה לשאת אותה —
         היא פשוט אינה מופיעה ברצועה. */
      ...deals.filter(d => d.rooms && d.city && d.sale_price
                        && (d.price_basis === 'reported' || d.price_basis === 'official')).map(d => ({
        headline: `חם מהשטח: דירת ${d.rooms} חדרים ב${d.city} נמכרה ב-${Number(d.sale_price).toLocaleString('he-IL')} ₪`,
        summary: 'עסקה שנסגרה דרך הפלטפורמה.',
        url: '',
        category: 'עסקה בפלטפורמה',
        is_local: true,
        source_name: '',
        published_at: d.sold_at,
      })),
    ]
      .filter(i => i.headline)
      .sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0));

    return items.length ? items : tickerFallback();
  } catch(e){
    console.warn('נכשל טעינת מבזק מה-DB, משתמש בנתוני fallback:', e);
    return tickerFallback();
  }
}

/* ‏loadTicker() הוגדרה מזמן אבל מעולם לא נקראה — הרצועה הציגה תמיד את
   מבזקי ברירת המחדל. הקריאה כאן היא מה שמחבר אותה למנוע האיסוף. */
(async function initTicker(){
  setTickerItems(await loadTicker());
})();
/* ============================================================
   מאתר משרדי התיווך — תחומי התמחות ואזורי פעילות
   ------------------------------------------------------------
   הפלטפורמה לא שואלת משרד "במה אתה מתמחה", ועמודת specialties ריקה כמעט
   אצל כולם. לכן ההתמחות נגזרת מהמלאי הפעיל בפועל: משרד "מתמחה" בתחום אם
   יש לו בו לפחות נכס פעיל אחד — וזה גם מה שהופך את הסינון לשימושי, כי
   הוא מסנן לפי מה שבאמת אפשר למצוא אצל המשרד היום. ההגדרות זהות לאלה
   שב-agencies.html במכוון: אותה גלולה חייבת להחזיר את אותם משרדים בשני
   המסכים.
   ============================================================ */
/* תווית לכל מפתח התמחות, לשורת התגיות בכרטיס ולבורר המהיר.

   ‏**ההגדרה מה נכנס לכל מפתח אינה כאן** — היא ב-‎homepage_agent_cards‎
   ו-‎homepage_agency_cards‎ במסד, שמחזירות את המפתחות מוכנים (ראו
   ‏supabase/migrations/…_homepage_cards_aggregate.sql). קודם היא הייתה
   בשני המקומות: פרדיקט ב-JS שרץ על כל הנכסים, ואותו כלל ב-SQL — ושתי
   הגדרות של אותו דבר נפרדות זו מזו בשקט ברגע שאחת מהן משתנה. */
const AGENCY_SPECS = [
  { key:'all',         label:'הכל' },
  { key:'residential', label:'דירות מגורים' },
  { key:'commercial',  label:'נדל״ן מסחרי' },
  { key:'land',        label:'קרקעות ומשקים' },
  // פרויקט חדש = נכס שנושא סטטוס פרויקט כלשהו (בתכנון/בבנייה/אכלוס)
  { key:'projects',    label:'פרויקטים חדשים' },
];

/* הקרוסלה מציגה את *כל* משרדי התיווך שבפלטפורמה, ולא רק את אלה שכבר יש
   להם שורה ב-agency_rankings. קודם נטענו הדירוגים בלבד, ומכיוון שיש בהם
   שלוש שורות בדיוק — בדיוק מספר הכרטיסים שנראים בבת אחת — למסלול לא היה
   בכלל עודף רוחב והוא לא נגלל, ומשרדים חדשים שטרם דורגו פשוט לא הופיעו.
   כאן הדירוג קובע רק את הסדר: המדורגים ראשונים (השלושה הראשונים נושאים
   תג #1..#3), ואחריהם שאר המשרדים לפי מספר הנכסים הפעילים ואז לפי שם. */
/* מספר טלפון שנכנס ל-href של wa.me: ספרות בלבד, 9-15 — אותה בדיקה של
   ‏hasPhone ב-agency.html. היא גם שער אבטחה, כי הערך מגיע מהמסד. */
const DM_PHONE_RE = /^\d{9,15}$/;

async function loadLeadingAgencies(){
  try{
    if (!sb) return [];
    const [agenciesRes, rankingsRes, ratingsRes, activeRes, membersRes] = await Promise.all([
      // התקרות כאן הן רק גבול בטיחות לגודל התשובה, לא מכסת תצוגה.
      sb.from('agencies').select('id, name, slug, logo_url, cover_url, specialty_areas, ethics_code_accepted_at, ethics_badge_revoked_at, city_id, service_markets').limit(200),
      sb.from('agency_rankings').select('agency_id, composite_score, active_properties_count').limit(200),
      // הדירוג נלקח מה-view ולא מ-agency_rankings.bayesian_rating: הטבלה
      // מתרעננת אחת לשבועיים, וה-view מחושב מהביקורות המפורסמות ברגע הטעינה,
      // כך שביקורת שאושרה הבוקר משפיעה על הכרטיס היום. אותו נימוק בדיוק
      // שבגללו כרטיסי המתווכים סופרים את הביקורות עצמם.
      sb.from('agency_ratings_public').select('agency_id, score, review_count').limit(200),
      // שורה אחת לכל משרד — מספר הנכסים, ההתמחות ואזורי הפעילות — במקום
      // כל הנכסים הפעילים לדפדפן. קודם נשלפה כאן טבלת הנכסים כולה רק כדי
      // שהדפדפן יספור אותה, ו-‎limit(2000)‎ היה הופך בשקט ממגן לחיתוך
      // ברגע שיש יותר נכסים מזה — ואז הספירה בכרטיס פשוט שגויה.
      sb.rpc('homepage_agency_cards'),
      // מי מאויש. ‏agency_members_public מחזיר/ה שורות active בלבד, ולכן
      // משרד שאינו כאן הוא משרד שכל חבריו סגרו חשבון או הושעו — שלט בלי
      // איש מאחוריו, שאין למי לפנות בו.
      // ‏role ו-phone_e164 בשביל כפתור הוואטסאפ שבכרטיס: ל-agencies אין
      // טלפון, והפנייה הולכת למנהל/ת המשרד — בדיוק כמו בדף המשרד
      // (‏renderAgencyContact ב-agency.html).
      sb.from('agency_members_public').select('agency_id, active, role, phone_e164').limit(1000),
    ]);
    const allAgencies = agenciesRes.data;
    if (agenciesRes.error || !allAgencies) throw agenciesRes.error || new Error('empty');

    // הסינון חל רק על רשימה מלאה ותקינה: שליפה שנכשלה או נחתכה בתקרה אינה
    // תמונה מלאה של מי פעיל/ה, ועדיף להציג משרד ריק מלהעלים משרד חי.
    const members = membersRes.data || [];
    const staffed = new Set(members.filter(m => m.active !== false).map(m => m.agency_id));
    const staffedAgencies = (!membersRes.error && members.length && members.length < 1000)
      ? allAgencies.filter(a => staffed.has(a.id))
      : allAgencies;
    // ‏המשרדים של השוק (MARKET_FILTER): לפי העיר של המשרד (agencies.city_id,
    // מהכתובת הרשומה), או אזור פעילות שאחד/ת מהסוכנים בו בחר/ה. משרד בלי
    // עיר נספר בשוק ברירת המחדל - כמו נכס בלי עיר.
    const [marketSpec, svc] = await Promise.all([marketFilterSpec(), marketMembers()]);
    const agencies = staffedAgencies.filter(a => inMarket(marketSpec, a.city_id, MS && MS.withOffice ? MS.withOffice(svc.byAgency.get(a.id), a.service_markets) : svc.byAgency.get(a.id)));

    // מספר הוואטסאפ של כל משרד: מנהל/ת עם מספר תקין, ואם אין — החבר/ה
    // הראשון/ה שיש לו/ה. ‏phone_e164 נכנס ל-href, ולכן הוא עובר את אותה
    // בדיקת ספרות-בלבד של דף המשרד.
    const waByAgency = new Map();
    members.filter(m => m.active !== false && DM_PHONE_RE.test(String(m.phone_e164 || '')))
      .sort((x, y) => (y.role === 'manager') - (x.role === 'manager'))
      .forEach(m => { if (!waByAgency.has(m.agency_id)) waByAgency.set(m.agency_id, m.phone_e164); });

    const rankByAgency = {};
    (rankingsRes.data || []).forEach(r => { rankByAgency[r.agency_id] = r; });

    const ratingByAgency = {};
    (ratingsRes.data || []).forEach(r => { ratingByAgency[r.agency_id] = r; });

    // מספר הנכסים הפעילים מגיע מהספירה במסד ולא מ-active_properties_count
    // שבטבלת הדירוגים: זה שדה מחושב שמתעדכן מדי פעם, ומספיק שמשרד יעלה
    // נכס אחד כדי שהכרטיס יציג מספר ישן. הדירוגים נשארים נפילה־לאחור.
    const cardByAgency = new Map();
    (activeRes.data || []).forEach(c => {
      if (c && c.agency_id) cardByAgency.set(c.agency_id, c);
    });

    return agencies
      .map(a => {
        const ranking = rankByAgency[a.id];
        const rated = ratingByAgency[a.id];
        const card = cardByAgency.get(a.id);
        return {
          ...a,
          score: ranking ? Number(ranking.composite_score) : null,
          // ‏score ב-view הוא null למשרד בלי ביקורות — משרד חדש לא מקבל
          // "0 כוכבים" אלא פשוט לא מוצג עם דירוג, כמו בכרטיסי המתווכים.
          rating: rated?.score != null ? Number(rated.score) : null,
          reviews_count: Number(rated?.review_count) || 0,
          active_properties_count: card?.active_count ?? (ranking?.active_properties_count ?? 0),
          wa_phone: waByAgency.get(a.id) || null,
          // שני השדות האלה משרתים רק את מאתר המשרדים שמתחת לקרוסלה
          specs: card?.specs || [],
          // ‏specialty_areas שהוקלד ב-CRM נשאר הגיבוי למשרד בלי נכסים ממופים
          areas: (card?.areas && card.areas.length)
            ? card.areas
            : (Array.isArray(a.specialty_areas) ? a.specialty_areas.slice(0, 3) : []),
        };
      })
      .sort((x, y)=>{
        if (x.score !== null && y.score === null) return -1;
        if (x.score === null && y.score !== null) return 1;
        if (x.score !== null && y.score !== null && y.score !== x.score) return y.score - x.score;
        if (y.active_properties_count !== x.active_properties_count){
          return y.active_properties_count - x.active_properties_count;
        }
        return String(x.name || '').localeCompare(String(y.name || ''), 'he');
      });
  } catch(e){
    console.warn('טעינת משרדי תיווך נכשלה:', e);
    return [];
  }
}

/* הרשימה נטענת פעם אחת ומשמשת גם את סקציית "האנשים מאחורי העסקאות"
   וגם את מונה המשרדים שב-hero. ‏Promise ולא קריאה כפולה: שתי שאילתות
   לאותם משרדים היו מסתכנות בשתי תשובות שונות באותו עמוד. */
const agenciesReady = loadLeadingAgencies();

/* כמו בקרוסלת משרדי התיווך, הרצועה מציגה את *כל* המתווכים הפעילים
   שבפלטפורמה ולא רק את אלה שכבר יש להם שורה ב-agent_rankings (שלוש שורות
   בלבד היום — בדיוק מספר הכרטיסים שנראים בבת אחת, כך שלמסלול לא היה עודף
   רוחב והוא לא נגלל כלל). הדירוג קובע כאן רק את הסדר: קודם דירוג הביקורות
   הממוצע, ואחריו מספר הנכסים הפעילים.
   הערה: "באזורך" בהנחיה המקורית מרמז על התאמה גיאוגרפית לפי מיקום הגולש —
   עדיין אין זיהוי מיקום בדף הבית, אז מוצגים כאן המובילים בכל האזור
   (עפולה + סביבה), לא מסוננים לפי שכונה ספציפית. */
async function loadLeadingAgents(){
  try{
    if (!sb) return [];
    const [membersRes, rankingsRes, reviewsRes, activeRes] = await Promise.all([
      // התקרות כאן הן רק גבול בטיחות לגודל התשובה, לא מכסת תצוגה.
      // license_verified: התג "✓ רישיון מאומת" בכרטיס. אם העמודה עוד לא במסד - חוזרים לשאילתה הישנה.
      (async () => {
        const cols = 'id, display_name, slug, photo_url, photo_position, phone_e164, agency_id, has_ethics_badge';
        const r = await sb.from('agency_members_public').select(cols + ', license_verified').limit(200);
        return r.error && /license_verified/.test(String(r.error.message || '')) ? sb.from('agency_members_public').select(cols).limit(200) : r;
      })(),
      sb.from('agent_rankings').select('agent_id, composite_score, active_properties_count').limit(200),
      // הממוצע ומספר הביקורות מחושבים ב-view ולא בדפדפן. קודם נשלפו כאן
      // כל הביקורות המפורסמות באתר (‏limit(2000)) רק כדי לחלק סכום במספר —
      // אותו דפוס בדיוק שהיה בספירת הנכסים. זהו גם המקור שכרטיסי המשרדים
      // כבר משתמשים בו (‎agency_ratings_public‎), כך ששני סוגי הכרטיסים
      // נשענים עכשיו על אותה שכבה.
      sb.from('agent_ratings_public').select('agent_id, avg_rating, review_count').limit(200),
      // שורה אחת לכל סוכן/ת — מספר הנכסים והתחומים שהבורר המהיר שבתיבת
      // החיפוש גוזר מהם — במקום כל הנכסים הפעילים לדפדפן. ההגדרה של
      // התחומים יושבת ב-‎homepage_agent_cards‎ ומעתיקה את AGENCY_SPECS
      // אחד לאחד, כך ששני המקומות ממשיכים להסכים.
      sb.rpc('homepage_agent_cards'),
    ]);
    const members = membersRes.data;
    if (membersRes.error || !members) throw membersRes.error || new Error('empty');

    // שם המשרד נטען בשאילתה נפרדת ולא ב-embed: מאז ש-property_shares מחזיקה
    // שני מפתחות זרים ל-agencies, embed מ-agency_members ל-agencies מחזיר
    // PGRST201 (HTTP 300) במקום את השורה.
    const agencyIds = [...new Set(members.map(m => m.agency_id).filter(Boolean))];
    const agencyById = {};
    if (agencyIds.length){
      // ‏cover_url של המשרד — תמונת הנושא של כל סוכני המשרד, כמו בראש
      // agent.html (אין תמונת נושא אישית)
      const { data: agencies } = await sb.from('agencies').select('id, name, cover_url, city_id').in('id', agencyIds);
      (agencies||[]).forEach(a => agencyById[a.id] = a);
    }
    // ‏המתווכים של השוק: לפי העיר של המשרד שלהם, או אזור פעילות שבחרו
    const [marketSpec, svc] = await Promise.all([marketFilterSpec(), marketMembers()]);
    const inThisMarket = m => inMarket(marketSpec, agencyById[m.agency_id]?.city_id || null, svc.byAgent.get(m.id));

    const rankByAgent = {};
    (rankingsRes.data || []).forEach(r => { rankByAgent[r.agent_id] = r; });

    // ‏avg_rating ב-view מחושב מהביקורות המפורסמות עצמן ולא מ-
    // bayesian_rating שבטבלת הדירוגים: זה שדה מחושב שמתעדכן מדי פעם, ובלי
    // הביקורות שמאחוריו הכרטיס היה מציג כוכבים בלי אף ביקורת שתגבה אותם.
    // כך גם הסדר וגם התצוגה נשענים על אותו מקור אחד.
    const reviewAgg = {};
    (reviewsRes.data || []).forEach(r => {
      if (r && r.agent_id) reviewAgg[r.agent_id] = r;
    });

    // אותו נימוק כמו במשרדים: מספר הנכסים הפעילים נספר במסד ולא נלקח
    // מ-active_properties_count, כדי שהכרטיס לא יציג מספר ישן.
    const cardByAgent = {};
    (activeRes.data || []).forEach(c => {
      if (c && c.agent_id) cardByAgent[c.agent_id] = c;
    });

    return members
      .filter(inThisMarket)
      .map(m => {
        const agg = reviewAgg[m.id];
        const ranking = rankByAgent[m.id];
        return {
          ...m,
          agency_name: agencyById[m.agency_id]?.name || '',
          agency_cover: agencyById[m.agency_id]?.cover_url || null,
          // ‏avg_rating הוא null למי שאין לו/ה ביקורות — סוכן/ת חדש/ה לא
          // מקבל/ת "0 כוכבים" אלא פשוט לא מוצג/ת עם דירוג, כמו במשרדים.
          rating: agg?.avg_rating != null ? Number(agg.avg_rating) : null,
          composite_score: ranking?.composite_score ?? null,
          reviews_count: Number(agg?.review_count) || 0,
          active_properties_count: cardByAgent[m.id]?.active_count ?? (ranking?.active_properties_count ?? 0),
          specs: cardByAgent[m.id]?.specs || [],
        };
      })
      .sort((x, y)=>{
        /* ‏P1-T2 (ד-4): כמו המשרדים - לפי composite_score מ-agent_rankings (מלאי הנכסים
           הפעילים, ביקורות ועסקאות - ranking_composite), ורק בלעדיו לפי הדירוג הגולמי */
        const cx = Number(x.composite_score), cy = Number(y.composite_score);
        const hx = x.composite_score != null && isFinite(cx), hy = y.composite_score != null && isFinite(cy);
        if (hx && !hy) return -1;
        if (!hx && hy) return 1;
        if (hx && hy && cy !== cx) return cy - cx;
        if (x.rating !== null && y.rating === null) return -1;
        if (x.rating === null && y.rating !== null) return 1;
        if (x.rating !== null && y.rating !== null && y.rating !== x.rating) return y.rating - x.rating;
        if (y.active_properties_count !== x.active_properties_count){
          return y.active_properties_count - x.active_properties_count;
        }
        return String(x.display_name || '').localeCompare(String(y.display_name || ''), 'he');
      });
  } catch(e){
    console.warn('טעינת יועצי נדל״ן מובילים נכשלה:', e);
    return [];
  }
}


/* הרשימה נטענת פעם אחת ומשמשת את לשונית "מתווכים" בסקציית האנשים מאחורי
   העסקאות. ‏Promise ולא קריאה כפולה, מאותו נימוק כמו במשרדים. */
const agentsReady = loadLeadingAgents();

/* ---------- נכסים מסחריים ---------- */
/* אותה מדיניות כמו FALLBACK_PROPERTIES: תוכן הדגמה נכנס רק כשה-DB לא זמין
   או מחזיר ריק, כדי שהעמוד לא ייראה שבור בהדגמה/במצב לא מקוון.          */
const FALLBACK_COMMERCIAL = [
  {id:'c1', price:8500, title:'משרד 85 מ״ר במרכז העסקים, עפולה', rooms:3, size_sqm:85, city:'עפולה', property_type:'משרדים', deal_type:'rent', category:'commercial', agency_name:'נדל״ן גלבוע'},
  {id:'c2', price:1750000, title:'חנות ברחוב הראשי, חזית לרחוב', rooms:null, size_sqm:64, city:'עפולה', property_type:'חנויות/שטח מסחרי', deal_type:'sale', category:'commercial', agency_name:'משרד תיווך העמק'},
  {id:'c3', price:12000, title:'מבנה תעשייה באזור התעסוקה', rooms:null, size_sqm:320, city:'עפולה עילית', property_type:'מבני תעשייה', deal_type:'rent', category:'commercial', agency_name:'בית ונחלה'},
  {id:'c4', price:640000, title:'קליניקה מרווחת עם חניה צמודה', rooms:2, size_sqm:52, city:'עפולה', property_type:'קליניקות', deal_type:'sale', category:'commercial', agency_name:'נדל״ן גלבוע'},
];

/* כמה נכסים מסחריים נשלפים לתיבה. הרצועה שקדמה לה הציגה עשרה מתוך
   שלושים, והתיבה מציגה את כולם בעימוד — ולכן הבריכה גדלה למשהו שהוא כל
   המלאי המסחרי בפועל ולא מדגם ממנו. */
const COMMERCIAL_POOL = 120;
const COMMERCIAL_WAIT_MS = 1200;

/* נטענת פעם אחת: גם תיבת הנכסים וגם החיפוש במשפט ממתינים לאותה תשובה. */
let commercialLoad = null;
function commercialLoadOnce(){ return commercialLoad || (commercialLoad = loadCommercialProperties()); }

async function loadCommercialProperties(){
  if (!sb) return FALLBACK_COMMERCIAL;
  try{
    /* ‏PROPERTY_SELECT ולא רשימת עמודות משלו: מאז שסינון התגיות שבמדף מגיע
       גם למפה (‏ppShelfToMap), נכס מכאן חייב להיות זהה בצורתו לנכס
       מהרשימה הראשית — אחרת הוא מגיע בלי lat/lng ובלי שם שכונה, כלומר
       נספר בתוצאות ולא מקבל פין. */
    const spec = await marketFilterSpec();
    const { data, error } = await applyMarketFilter(sb
      .from('properties')
      .select(PROPERTY_SELECT)
      .eq('status', 'active')
      .eq('category', 'commercial'), spec)
      // בלי סדר מפורש ה-DB מחזיר שורות בסדר לא מוגדר, ואז גם הבריכה שממנה
      // בוחרים משתנה מטעינה לטעינה. החדשים קודם, כמו בשתי הרצועות האחרות.
      .order('created_at', { ascending: false })
      .limit(COMMERCIAL_POOL);
    // ‏כמו בטעינה הראשית: בשוק אחר, מלאי מסחרי ריק הוא ריק ולא נכסי דמו של עפולה
    if (!error && Array.isArray(data) && data.length === 0 && marketText(false, () => true)) return [];
    if (error || !data || data.length === 0) throw error || new Error('empty');
    // הסידור נעשה במדף עצמו (assets/prop-shelf.js → ordered), כמו בתצוגה
    // הפרטית: מקודמים, עדיפות למדיה וסדר ההעלאה במקום אחד.
    return keepMarketRows(data, spec).map(shapeProperty);
  } catch(e){
    if (marketText(false, () => true)) return [];
    console.warn('טעינת נכסים מסחריים נכשלה, משתמש בנתוני fallback:', e);
    return FALLBACK_COMMERCIAL;
  }
}

/* המלאי המסחרי הוא החלק היחיד בתיבה ששולף לעצמו: הרשימה הראשית מוגבלת
   ל-300 נכסים פעילים והמסחריים הם מיעוט קטן בתוכה, כך שהם היו נחתכים
   ממנה בדיוק כשיש הרבה מלאי למגורים. ‏FALLBACK_COMMERCIAL הוא גם הסיבה
   השנייה: בלי DB זמין אין ולו נכס מסחרי אחד ברשימה הראשית.

   שלושת קישורי "כל הנכסים…" (‏seeAllByDeal) ירדו יחד עם שלוש הרצועות:
   הם קפצו חזרה לסרגל החיפוש שבראש העמוד והריצו חיפוש, כלומר הוציאו את
   המשתמש מהתצוגה שבה היה. בתיבה הסינון הוא התגיות שמעל הגריד, והעימוד
   מגיע עד סוף המלאי. */
(async function initCommercialProperties(){
  if (!document.getElementById('allProps')) return;
  /* שתי שורות ולא ‎ppSync(await …)‎: ב-JS צד שמאל של הקריאה מוערך *לפני*
     הארגומנט, כלומר השם נקרא עוד לפני ה-await — והוא מוגדר מאות שורות
     מתחת. שם זה נפל ב-TDZ, והמלאי המסחרי נשאר בחוץ. */
  const items = await commercialLoadOnce();
  ppCommercial = items;
  ppSync();
  /* החיפוש במשפט צריך גם אותם: ראו searchPool. הרשימה הראשית עשויה להגיע אחרי
     (אז היא כבר תכלול אותם) או לפני (אז מרעננים כאן). */
  if (sentence && sentence.loaded() && items !== FALLBACK_COMMERCIAL){
    sentence.setProperties(searchPool(allActiveProperties), { aliases: hoodAliases, groups: cityGroups, cityAliases });
  }
})();

/* ---------- יריד הבתים הפתוחים: הרצועה שמעל תיבת הנכסים ----------
   הספירה היא שאילתת ‎count‎ בלבד (‏head:true — אפס שורות על החוט), ולא
   סינון של הרשימה הראשית: זו מוגבלת ל-300 נכסים פעילים וממוינת
   מקודמים-קודם, כך שנכס ותיק שנכנס ליריד היה נופל ממנה בדיוק ביום שבו יש
   הרבה מלאי — והבאנר היה נעלם בזמן שהיריד פעיל.

   החלון נבדק בשאילתה עצמה ולא רק בדגל, מאותה סיבה שהוא נבדק ב-JS בכל שאר
   המקומות: ‏expire_open_house() רצה כל רבע שעה, ורבע שעה של פיגור היא רבע
   שעה שבה הבאנר מבטיח ללא עמלה על נכס שכבר יצא מהיריד.

   כישלון שאילתה (‏DB לא זמין) משאיר את הרצועה מוסתרת, כמו שהיא נולדה. */
async function loadOpenHouseCount(){
  if (!sb) return 0;
  try{
    const nowIso = new Date().toISOString();
    const spec = await marketFilterSpec();
    // שורות ולא head:true - עד שהמיגרציה של market_slug תוחל אי אפשר לסנן ספירה בשרת (סבב 5 §1)
    const { data, error } = await applyMarketFilter(sb
      .from('properties')
      .select('id, city_id, lat, lng')
      .eq('status', 'active'), spec)
      .eq('open_house', true)
      .lte('open_house_start', nowIso)
      .gt('open_house_end', nowIso);
    if (error) throw error;
    return keepMarketRows(data || [], spec).length;
  } catch(e){
    console.warn('ספירת נכסי יריד הבתים הפתוחים נכשלה:', e);
    return 0;
  }
}

/* הבאנר לפי המוקאפ: כהה עם מסגרת זהב, "0%" עם שעון עצר ובניין, והכותרת
   "יריד דירות ללא עמלת תיווך לזמן מוגבל!". בדסקטופ הוא רצועה אחת
   (כותרת · איור · הסבר · כפתור), ובטלפון כרטיס מרובע שבו ההסבר יורד —
   ראו ‎.oh-promo‎ ב-assets/open-house.css.

   ‏count עדיין קובע אם הבאנר קיים בכלל (אפס → hidden), אבל כבר לא נכתב
   בו: המוקאפ לא נושא מספר, והמספר מחכה בעמוד היריד עצמו. האיור הוא
   ‏OpenHouse.zeroArt() — אותו איור בראש דף היריד. */

function renderOpenHouseBanner(count){
  const host = document.getElementById('openHouseBanner');
  if (!host) return;
  if (!count){ host.hidden = true; host.innerHTML = ''; return; }

  /* ‏**אוקטובר 2026:** כרטיס כהה עם תמונה - הטקסט מימין, ונוף העמק משמאל
     שנמוג אל הכהה (בטלפון: התמונה למעלה). אותם משפטים, אותו יעד. ‏.oh-feature
     ב-index.html; ‏.oh-promo נשאר לבאנר בעלי המקצוע ולדף היריד.

     ‏**אוקטובר 2026, גרסה 2 של דף היריד:** אותו נוסח בדיוק של ראש הדף -
     שם היריד ב-kicker, והעיר בכותרת (שם השוק הפעיל, כמו ב-data-market-label
     של הדף). הבאנר והדף חייבים לדבר באותה שפה. */
  let label = 'עפולה והעמק';
  try {
    const m = window.CityContext && CityContext.market && CityContext.market();
    if (m && m.label) label = m.label;
  } catch(e){ /* נשאר שוק ברירת המחדל */ }
  if (v10On()){ v10Fair.count = count; v10Fair.label = label; renderV10Fair(); return; }
  host.innerHTML =
    `<a class="oh-feature" href="/open-house">` +
      `<span class="oh-feature-copy">` +
        `<span class="oh-feature-kicker">יריד הבתים הפתוחים · אל תחמיצו!</span>` +
        `<h2 class="oh-feature-title">דירות ב${escapeHtml(label)} ${OpenHouse.NO_FEE}<br>- לזמן מוגבל!</h2>` +
        `<span class="oh-feature-text">מגוון דירות אטרקטיביות ישירות מיועצי נדל״ן, ללא דמי תיווך. המבצע בתוקף לתקופה קצובה בלבד!</span>` +
        `<span class="oh-feature-cta">לצפייה בדירות ביריד ←</span>` +
      `</span>` +
      `<span class="oh-feature-img" aria-hidden="true"></span>` +
    `</a>`;
  host.hidden = false;
}

(async function initOpenHouseBanner(){
  if (!document.getElementById('openHouseBanner')) return;
  renderOpenHouseBanner(await loadOpenHouseCount());
})();

/* ---------- תיבת הנכסים ----------
   **תצוגה אחת לכל המלאי** — פרטי ומסחרי, מכירה והשכרה — מיד מתחת
   למבזק: גריד לפי סדר ההעלאה, עד שני נכסים מקודמים בראש, שורת תגיות
   מובנות שנבנית מהמלאי עצמו, בורר מיון וכפתור "עוד נכסים".

   כאן ישבו עד כה **שני** מדפים — "נכסים פרטיים" ומתחתיו "נכסים מסחריים"
   — שהיו זהים בכל דבר חוץ מ-‎category‎ של המלאי שהוזן לכל אחד מהם. זו
   בדיוק הטעות שהם עצמם באו לתקן: הם החליפו שלושה מסלולי גלילה אופקיים
   (‎.featured-scroll‎) שרק ‎deal_type‎ הבדיל בין שניים מהם, וסוג העסקה חזר
   להיות תגית על הנכס במקום מבנה של העמוד — ואז הקטגוריה נשארה מבנה של
   העמוד. היום גם היא תגית (‏categoryTags: פרטי · מסחרי), והמלאי כולו
   בתיבה אחת (‏box) שנפתחת על שתי שורות (‏rows).

   כל ההיגיון יושב ב-assets/prop-shelf.js — ‏PropShelf.create() בונה את
   המדף לתוך המעטפת שנמסרת לו ומחזיר ‎set(list)‎: מי שקורא לה מביא את
   הנכסים. אותו קובץ מצייר גם את הנכסים בדף המשרד ובדף הסוכן/ת, ושם הם
   עדיין שני מדפים — המלאי של משרד אחד קטן, ושניהם נכנסים למסך ממילא. */
const propsShelf = PropShelf.create({
  mount:'allProps', titleId:'allPropsTitle', title:marketText('נכסים בעפולה והעמק', m => 'נכסים ב' + m.label),
  infoId:'props_shelf',
  info:'פרטי ומסחרי, מכירה והשכרה - כל הנכסים הפעילים של משרדי התיווך באזור, מהחדש לישן. נכסים מקודמים, כשיש, מופיעים ראשונים.',
  // מסגרת אחת סביב הכול, ושתי שורות נכסים בפתיחה: זה מה שנשאר משתי
  // הסקציות שהתמזגו — תצוגה אחת שנקראת כתצוגה אחת, בלי לוותר על כמות
  // הנכסים שהן הציגו יחד.
  box:true, rows:2,
  categoryTags:true,
  saleResidential: v10On(),   // ‏F4 / C4
  // "דירה" מתפצלת לתגיות לפי מספר חדרים. ‏roomsLabel נכתב במפורש ולא
  // נגזר מ-roomsType — "דירה" + "ות" הוא "דירהות". במסחרי אין פיצול כזה
  // ממילא: "משרד 3 חדרים" הוא לא הנתון שמחפשים בו נכס מסחרי.
  roomsType:'דירה', roomsLabel:'דירות',
  // v10: תגית "✨ עם הדמיה" בשורת התגיות, והתגית "הדמיית AI" גם בשורה הדחוסה בטלפון (‏F/V2-V3)
  vizTag: v10On(), rowViz: v10On(),
  // v10 (חלק 4 §3): כרטיס ההזמנה להחלקה כפריט הראשון - לא נכס, לא נספר ולא נכנס לחישובי "עוד"
  invite: v10On() ? () => v10InviteCard() : null,
  // בטלפון: רצועת הרילס במקום ויטרינה אחת שהרילס ישב בה עם פסים שחורים (‏docs/home-property-shelves.md)
  reels: true,
  // שני המלאים חולקים היום שורת תגיות אחת, ובתקרה של שמונה סוגי הנכס
  // המסחריים — המיעוט — נדחקו כולם אחרי תגיות החדרים ונחתכו.
  // ‏R5-3C (v10): בלי תגיות חדרים וסוגים - הן כפולות לחלון הסינון
  kindTagsMax: v10On() ? 0 : 14,
  sortId:'ppSort',
  // באנר ההדמיות כבר לא בתוך התיבה (‏afterGrid): מאוקטובר 2026 הוא סקציה
  // עצמאית מתחת למבזק, ב-index.html. ‏docs/home-property-shelves.md.
  countText: (shown, total) => (shown === total)
    ? `${total.toLocaleString('he-IL')} ${marketText('נכסים בעפולה והעמק', m => 'נכסים ב' + m.label)} - פרטיים ומסחריים`
    : `${shown.toLocaleString('he-IL')} מתוך ${total.toLocaleString('he-IL')} נכסים · מסומנים על המפה שלמעלה`,
  /* תגית שנבחרת כאן היא חיפוש לכל דבר, ולכן היא מגיעה גם למפה ולשורות
     התוצאות שמתחתיה. עד כה היא סיננה את הגריד הזה בלבד: מי שסינן/ה
     ל"דירות 3 חדרים" ראה/תה מעל זה מפה שעדיין מלאה בכל המלאי, ולא היה
     שום מקום שבו הסינון והמפה הסכימו ביניהם. ‏ppShelfToMap עושה את החיבור
     — ראו שם למה שחרור התגיות לא סתם מצייר את הכול מחדש. */
  onFilter: (items, filtered) => ppShelfToMap(items, filtered),
});

/* הסינון שבמדף → המפה ושורות התוצאות שמעליו.

   שחרור התגיות (‏filtered=false) לא מצייר את הרשימה המלאה כ"תוצאות חיפוש":
   הוא מחזיר את המפה למה שהיה לפניה. עם החיפוש במשפט (‏sentence.loaded())
   מציירים שוב את ‏sentence.results() עם ‏resultsMode, בלי שאילתה - אותו ציור
   של onSentenceChange, וכשלא רץ חיפוש זה בדיוק מצב הטעינה. בלי המשפט (הסקריפט
   נחסם או עוד לא נטען): חיפוש אמיתי שכבר רץ מורץ שוב דרך runSearch(), ואחרת
   חוזרים לכל המלאי הפעיל.

   בכוונה בלי גלילה אל המפה: התגיות יושבות בתחתית העמוד, ולחיצה שמושכת את
   המסך למעלה הייתה מרחיקה את שורת התגיות עצמה — כלומר מענישה בדיוק את מי
   שרוצה לסמן תגית שנייה. מה שאומר שהמפה התעדכנה הוא שורת המונה שמעל
   הגריד ("מסומנים על המפה שלמעלה"), והיא כאן ממילא. */
let ppShelfFiltered = false;
async function ppShelfToMap(items, filtered){
  if (filtered){
    ppShelfFiltered = true;
    renderPropertyGrid(items, true);
    return;
  }
  if (!ppShelfFiltered) return;
  ppShelfFiltered = false;
  /* עם החיפוש במשפט הוא מקור האמת למפה: מציירים שוב את מה שהוא מחזיר, בדיוק
     כמו ב-onSentenceChange. הקריאה הקודמת ל-runSearch() שאלה את ה-DB לפי
     searchState, כלומר עקפה את המשפט (כינויים, אזורים וקבוצות יישובים) ויכלה
     להחזיר רשימה אחרת ממה שהמשפט מציג. */
  if (sentence && sentence.loaded()){
    const results = sentence.results();
    renderPropertyGrid(results, resultsMode, { sentenceList:true });
    renderSentenceMapTag(results, sentence.state());
    return;
  }
  if (searchHasRun) await runSearch();
  else renderPropertyGrid(allActiveProperties);
}

/* ---------- שני מקורות, תיבה אחת ----------
   הנכסים הפרטיים מגיעים מהרשימה הראשית (אותה רשימה שמזינה את המפה ואת
   שורות התוצאות), והמסחריים משאילתה משלהם — הרשימה הראשית מוגבלת ל-300
   נכסים פעילים, והמסחריים הם מיעוט קטן בתוכה שהיה נחתך ממנה בדיוק כשיש
   הרבה מלאי למגורים.

   שתי הטעינות אינן מסונכרנות, ולכן כל אחת מהן מעדכנת את הצד שלה וקוראת
   ל-ppSync(): מי שמגיע/ה ראשון/ה מצייר/ת את מה שיש, והשני/ה מצטרף/ת.
   ‏null (ולא מערך ריק) הוא "עוד לא נטען" — הוא מבדיל בין מלאי שטרם הגיע
   לבין מלאי שהגיע וריק, ומונע הסתרה של התיבה בין שתי הטעינות. */
let ppPrivate = null, ppCommercial = null;
function ppSync(){
  if (ppPrivate === null && ppCommercial === null) return;
  const all = (ppPrivate || []).concat(ppCommercial || []);
  propsShelf.set(all);
  // ‏A-SEO-1: המקום ששמור לתיבה (‏index.html) משתחרר רק כששתי הטעינות חזרו ריקות
  document.getElementById('allProps')?.classList.toggle('pp-none', !all.length && ppPrivate !== null && ppCommercial !== null);
  /* העוגן מנוסה בכל סנכרון עד שהוא תופס, ולא פעם אחת אחרי הטעינה
     הראשונה: ‏#allProps-commercial שמגיע בזמן שרק המלאי הפרטי נטען מחפש
     תגית שעוד לא נבנתה — ‏selectTag מחזירה אז false, וכשהמסחרי מגיע כבר
     אין מי שינסה שוב. שתי הטעינות אינן מסונכרנות, ולכן זה נפל פעם כן
     ופעם לא, תלוי מי הקדים. */
  if (!ppHashApplied) ppHashApplied = ppApplyHash();
}

/* המאגר של החיפוש במשפט: הרשימה הראשית (עד PROPERTY_LIMIT הפעילים החדשים) ועוד המלאי
   המסחרי מהשאילתה הייעודית שלו (‏loadCommercialProperties). בלי זה חנות ותיקה
   נחתכה מהרשימה הראשית כשיש הרבה מלאי חדש, והחיפוש "חנות החשמל" ענה "לא נמצא"
   על נכס שמוצג בתיבה למטה (‏נכס 1038, 26.11.2026). נתוני ה-fallback אינם
   נכנסים, כדי שנכסי דמו לא יופיעו בחיפוש. */
function searchPool(main){
  const list = main || [];
  if (!ppCommercial || ppCommercial === FALLBACK_COMMERCIAL) return list;
  const seen = new Set(list.map(p => p.id));
  return list.concat(ppCommercial.filter(p => !seen.has(p.id)));
}

function renderHomeProps(properties){
  // המסחריים מגיעים מהשאילתה הייעודית ולא מכאן: שני העותקים היו נכנסים
  // לגריד כשני אריחים של אותו נכס.
  ppPrivate = properties.filter(p => dealKind(p) !== 'commercial');
  ppSync();
}

/* ---------- עוגן עם תגית ----------
   הפוטר בכל דפי האתר מקשר ל"למכירה בעפולה", ל"להשכרה בעפולה"
   ול"נכסים מסחריים", ושלוש הכתובות האלה הובילו לתצוגות שהתאחדו. היום
   כולן מגיעות לאותה תיבה — עם התגית המתאימה כבר דלוקה — ולכן הן עדיין
   קישורים שונים ולא אותו עוגן שלוש פעמים.

   הגלילה נעשית כאן ולא בדפדפן: אין אלמנט שה-id שלו הוא ‎allProps-sale‎.
   העוגנים הישנים (‏#privateProps, ‏#commercialProps ומה שאחריהם) נשארים
   במפה כי הם מפוזרים בסימניות, בקישורים חיצוניים ובכל דף שטרם עודכן —
   עוגן שהפסיק לעבוד אינו קישור. */
const PP_HASH_TAGS = {
  'allProps':              '',
  'allProps-sale':         'sale',
  'allProps-rent':         'rent',
  'allProps-private':      'cat:private',
  'allProps-commercial':   'cat:commercial',
  // עוגנים משתי הסקציות שהתאחדו
  'privateProps':          '',
  'privateProps-sale':     'sale',
  'privateProps-rent':     'rent',
  'commercialProps':       'cat:commercial',
};
let ppHashApplied = false;
/* מחזירה האם העוגן טופל — זה מה שאומר ל-ppSync() אם יש טעם לנסות שוב
   בסנכרון הבא. */
function ppApplyHash(){
  const key = (window.location.hash || '').replace(/^#/, '');
  if (!Object.prototype.hasOwnProperty.call(PP_HASH_TAGS, key)) return false;
  if (!propsShelf.selectTag(PP_HASH_TAGS[key])) return false;
  document.getElementById('allProps')?.scrollIntoView({ behavior:'smooth', block:'start' });
  return true;
}
window.addEventListener('hashchange', ppApplyHash);

/* ---------- כתבות ובלוגים ---------- */
const FALLBACK_ARTICLES = [
  {title:'מדריך: כמה הון עצמי באמת צריך לדירה ראשונה בעפולה', kicker:'מדריכים', excerpt:'הכללים של בנק ישראל, העלויות הנלוות שאף אחד לא מספר עליהן, ואיך מחשבים נכון.'},
  {title:'שכונת גבעת המורה - לאן הולכים המחירים ב-2026', kicker:'ניתוח שוק', excerpt:'שלוש שנים של עסקאות, פרויקטים בבנייה והשפעת הרכבת על הביקוש.'},
  {title:'בלעדיות מול פרסום פתוח: מה באמת משתלם למוכרים', kicker:'הבלוג של יועצי הנדל״ן', excerpt:'מה אומרים הנתונים על זמן מכירה ועל הפער בין מחיר מבוקש למחיר בפועל.'},
  {title:'חמישה דברים לבדוק לפני שחותמים על חוזה שכירות', kicker:'שוכרים', excerpt:'ערבויות, תיקונים, מדד וצמדות - הסעיפים ששווה לקרוא פעמיים.'},
];

/* כותרות ותקצירים נכתבים בעורך של ה-CRM ונכנסים כאן ל-innerHTML —
   גרשיים בכותרת ("דירת 4 חד׳") הם המקרה השכיח, הזרקה היא המקרה שאסור. */
/* שם מקומי היסטורי ל-escapeHtml שב-assets/esc.js. */
function escapeArticleText(s){ return escapeHtml(s); }

/* כתבות הדמו, בלי אלה שכותרתן על עפולה - בשוק אחר הן לא שייכות */
function articlesFallback(){
  return marketText(FALLBACK_ARTICLES, () => FALLBACK_ARTICLES.filter(a => !/עפולה/.test(a.title || '')));
}

/* MARKET_STRIPS_START
   שיוך רצועת הכתבות ורצועת בעלי המקצוע לשוק. פונקציות טהורות:
   scripts/market_home_strips_test.mjs מריץ את הבלוק הזה כמו שהוא.
   market.other = שוק שאינו ברירת המחדל. בלי שדה market_slug בשורות,
   שוק כזה אינו מציג כתבות (העמודה עוד לא במסד - לא נופלים לעפולה). */
function articleMarketOf(ctx){
  const m = ctx && typeof ctx.market === 'function' ? ctx.market() : null;
  return {
    slug: (m && m.slug) || 'afula-emek',
    label: (m && m.label) || '',
    city: (m && m.city) || '',
    places: (m && m.places) || [],
    other: !!(m && !m.isDefault),
  };
}

function keepArticles(rows, market){
  const list = Array.isArray(rows) ? rows : [];
  if (!market || !market.other){
    if (!list.length || !Object.prototype.hasOwnProperty.call(list[0], 'market_slug')) return list;
    return list.filter(a => a && (!a.market_slug || a.market_slug === market.slug));
  }
  return list.filter(a => a && a.market_slug === market.slug);
}

/* אזור שירות של בעל מקצוע הוא טקסט חופשי, לא slug של שוק.
   התאמה רק לטוקן שלם (פסיק או |), לשם מקום של השוק, או ל"כל הארץ".
   "מגדל העמק" אינו "מגדל". רשימה ריקה אינה אומרת שהאדם משרת את השוק. */
function proServiceTokens(areas){
  if (!Array.isArray(areas)) return [];
  const out = [];
  areas.forEach(raw => {
    String(raw || '').split(/[,|]/).forEach(part => {
      const t = part.replace(/\s+/g, ' ').trim().replace(/^[.\s]+|[.\s]+$/g, '');
      if (t) out.push(t);
    });
  });
  return out;
}

function professionalServesMarket(areas, market){
  if (!market || !market.other) return true;
  const tokens = proServiceTokens(areas);
  if (!tokens.length) return false;
  const names = new Set();
  const add = (s) => {
    const n = String(s || '').replace(/\s+/g, ' ').trim();
    if (n) names.add(n);
  };
  (market.places || []).forEach(add);
  add(market.city);
  add(market.label);
  const nationwide = new Set(['כל הארץ', 'בכל הארץ', 'ארצי']);
  return tokens.some(t => nationwide.has(t) || names.has(t));
}

function proWaLine(market){
  if (!market || !market.other) return 'הגעתי דרך שוק הנדל״ן של עפולה והסביבה ואשמח לשמוע פרטים.';
  return 'הגעתי דרך שוק הנדל״ן של ' + (market.label || '') + ' ואשמח לשמוע פרטים.';
}
/* MARKET_STRIPS_END */

function mapMagazineArticle(a){
  return {
    title: a.title || 'כתבה',
    // הקטגוריה במסד "בלוג המתווכים" מוצגת כ"הבלוג של יועצי הנדל״ן"
    kicker: (a.category === 'בלוג המתווכים' ? 'הבלוג של יועצי הנדל״ן' : a.category) || 'מגזין שוק נדל״ן',
    excerpt: a.subtitle || '',
    url: '/article?slug=' + encodeURIComponent(a.slug || a.id),
    image: a.cover_url || '',
    published_at: a.published_at,
    internal: true,
  };
}

/* null = אין מגזין לשוק ברירת המחדל, וממשיכים למבזק. [] = שוק אחר בלי
   כתבות משלו: הרצועה מוסתרת, בלי מבזק ארצי ובלי כותרות הדמו של עפולה. */
async function loadMagazine(market){
  const base = 'id, slug, title, subtitle, category, cover_url, published_at';
  try{
    const { data, error } = await sb
      .from('articles_public')
      .select(base + ', market_slug')
      .eq('market_slug', market.slug)
      .order('published_at', { ascending:false })
      .limit(8);
    if (error) throw error;
    const rows = keepArticles(data || [], market);
    if (rows.length) return rows.map(mapMagazineArticle);
    return market.other ? [] : null;
  } catch(e){
    // עמודה שעוד אין ב-view (האתר עלה לפני המיגרציה) או טבלה חסרה.
    // בשוק אחר לא שולפים בלי הסינון: התשובה הייתה כתבות עפולה.
    if (market.other){
      console.warn('טעינת כתבות המגזין נכשלה:', e);
      return [];
    }
    try{
      const { data, error } = await sb
        .from('articles_public')
        .select(base)
        .order('published_at', { ascending:false })
        .limit(8);
      if (!error && data && data.length) return data.map(mapMagazineArticle);
      console.warn('טעינת כתבות המגזין נכשלה:', error || e);
      return null;
    } catch(e2){
      console.warn('טעינת כתבות המגזין בלי שוק נכשלה:', e2);
      return null;
    }
  }
}

async function loadArticles(){
  const market = articleMarketOf(window.CityContext);
  if (!sb) return market.other ? [] : articlesFallback();

  const magazine = await loadMagazine(market);
  // [] הוא תשובה: בשוק אחר אין כתבות, והרצועה מוסתרת. null ממשיך למבזק.
  if (magazine !== null) return magazine;
  if (market.other) return [];

  // 2. מבזק החדשות החיצוני, אם קיים בסביבה הזו. אותו מקור שמזין את רצועת
  //    ה"מבזק" — הקריאה עוברת ב-view הציבורי, בלי הכתובת הגולמית ובלי
  //    שדות התחקור של המנוע.
  try{
    // ‏בשוק אחר - הארציים בלבד, מאותה סיבה שבמבזק (loadTicker)
    let newsQuery = sb
      .from('news_items_public')
      .select('headline, summary, url, image_url, category, source_name, published_at');
    if (marketText(false, () => true)) newsQuery = newsQuery.eq('is_local', false);
    const { data, error } = await newsQuery
      .order('published_at', { ascending:false })
      .limit(8);
    if (error || !data || data.length === 0) throw error || new Error('empty');
    return data.map(n => ({
      title: n.headline || 'כתבה',
      kicker: n.category || n.source_name || 'חדשות הנדל״ן',
      excerpt: n.summary || '',
      // המבזק נאסף ממקורות חיצוניים, והכתובת נכנסת ישירות ל-href של הכרטיס
      url: safeExternalUrl(n.url || ''),
      image: n.image_url || '',
      published_at: n.published_at,
    }));
  } catch(e){
    console.warn('טעינת כתבות נכשלה, משתמש בנתוני fallback:', e);
    return articlesFallback();
  }
}

function setArticlesVisible(on){
  const section = document.getElementById('articles');
  if (section) section.hidden = !on;
  document.querySelectorAll('a[href="#articles"]').forEach(a => {
    a.hidden = !on;
    if (!on) a.style.display = 'none';
    else a.style.removeProperty('display');
  });
}

(async function initArticles(){
  const el = document.getElementById('articlesScroll');
  if (!el) return;
  const market = articleMarketOf(window.CityContext);
  // בשוק אחר הכותרת לא מחכה לכתבות של עפולה. אם יש כתבות, היא חוזרת.
  if (market.other) setArticlesVisible(false);
  // המעטפת נקשרת לפני הטעינה, והמדידה נעשית אחריה: הכרטיסים מגיעים
  // מהמסד, וברגע הקשירה השורה עדיין ריקה — כלומר "אין לאן לגלול".
  const refreshScroll = bindRowScroller(el);
  const articles = await loadArticles();
  if (!articles.length){
    setArticlesVisible(false);
    return;
  }
  setArticlesVisible(true);
  articles.forEach((a, i)=>{
    const card = document.createElement(a.url ? 'a' : 'article');
    card.className = 'article-card';
    if (a.url){
      card.href = a.url;
      // כתבה של המגזין נפתחת באותה לשונית — היא חלק מהאתר. קישור חיצוני
      // (מבזק) ממשיך להיפתח בלשונית חדשה כדי לא לגרור את הגולש החוצה.
      if (!a.internal){ card.target = '_blank'; card.rel = 'noopener'; }
    }
    const cover = a.image
      ? `background-image:url('${encodeURI(a.image).replace(/'/g, '%27')}')`
      : `background:${CARD_GRADIENTS[i % CARD_GRADIENTS.length]}`;
    const stamp = a.published_at
      ? new Date(a.published_at).toLocaleDateString('he-IL', { day:'numeric', month:'long', year:'numeric' })
      : 'מגזין שוק נדל״ן';
    card.innerHTML = `
      <div class="cover" style="${cover}"></div>
      <div class="body">
        <span class="kicker">${escapeArticleText(a.kicker)}</span>
        <h3>${escapeArticleText(a.title)}</h3>
        ${a.excerpt ? `<p>${escapeArticleText(a.excerpt)}</p>` : ''}
        <span class="stamp">${escapeArticleText(stamp)}</span>
        <span class="read" aria-hidden="true">לקריאה ←</span>
      </div>`;
    el.appendChild(card);
  });
  refreshScroll();
})();


/* פעמון בקו - במקום האימוג'י 🔔 שהיה בכפתורי ההתראה (אימוג'י נראה אחרת
   בכל מערכת, ואינו בשפה של הממשק). אותו SVG שב-index.html. */
const BELL_SVG = '<svg class="ico-bell" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';

/* קישורי תמונה שמגיעים מטופס הרשמה פתוח נכנסים ישירות ל-href/src, ולכן
   מסוננים לפרוטוקול בטוח בלבד: ‎javascript:‎ בשדה הקישור היה הופך לכתובת
   שהכרטיס כולו מפעיל בלחיצה. */
function safeExternalUrl(u){
  if (!u) return '';
  try{
    const url = new URL(String(u), location.href);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch(e){ return ''; }
}
/* יחיד ובלי לוכסן - אותן תוויות של professionals.html ו-professional.html */
const TYPE_LABELS = {
  mortgage_advisor:'יועץ משכנתאות', appraiser:'שמאי מקרקעין', architect:'אדריכל',
  interior_designer:'מעצב פנים', cleaning:'חברת ניקיון', real_estate_lawyer:'עו״ד מקרקעין', contractor:'קבלן בנייה ושיפוצים', planning_consultant:'יועץ תכנון ובנייה', surveyor:'מודד מוסמך', electrician:'חשמלאי', plumber:'אינסטלטור', general:'בעל מקצוע',
};

/* ‏professional_cards_public הוא ה-view הציבורי: הוא כבר מסנן לכרטיסיות
   פעילות שבתוך חלון הפרסום (status לבדו לא מספיק — כרטיסייה שתקופתה
   הסתיימה נשארת active בטבלה), והוא לא כולל את כתובת החיוב של המפרסם.
   מוחזרות רק הכרטיסיות החיות: אין כאן נפילה ל"מקומות פנויים", כי לשונית
   של אנשים אמיתיים לא מציגה מצייני מקום כאילו הם נרשמו. */
const professionalsReady = (async function loadProfessionals(){
  try{
    if (!sb) return [];
    const { data, error } = await sb
      .from('professional_cards_public')
      .select('id, slug, advertiser_name, business_name, advertiser_type, target_region, service_areas, creative_url, cover_url, click_url, services, phone_e164, years_experience')
      .limit(50);
    if (error) throw error;
    return data || [];
  } catch(e){
    console.warn('טעינת בעלי מקצוע נכשלה:', e);
    return [];
  }
})();

/* ============================================================
   באנר "בואו להתייעץ עם מומחה אמיתי"
   ------------------------------------------------------------
   בעלי המקצוע יצאו מסקציית האנשים (שם ישבו כלשונית שלישית) לבאנר משלהם,
   באותה שפה של באנר היריד (‏.oh-promo ב-assets/open-house.css), שמוביל
   ל-/professionals — שם מסננים לפי תחום ואזור ופונים ישירות.

   שני כללים, שניהם מאותו מקום של באנר היריד:
     1. אין אף בעל/ת מקצוע פעיל/ה → הבאנר נשאר hidden.
     2. רשימת התחומים נגזרת ממי שקיים/ת בפועל, ולא מרשימה קבועה: "עורכי
        דין" בבאנר כשאין אף אחד היה נשבר בדיוק בדף שאליו הוא שולח.
   כל הטקסט כאן מקבועים בקובץ — שום ערך מהמסד לא נכנס ל-innerHTML.
   ============================================================ */
/* שמות קצרים בכוונה: השורה היא ‎nowrap‎ (משפט לא נשבר), ו"עורכי דין
   למקרקעין" לצד שני תחומים נוספים דחף אותה אל הכפתור. */
const EXPERT_PLURAL = {
  appraiser:'שמאים', real_estate_lawyer:'עורכי דין', architect:'אדריכלים',
  mortgage_advisor:'יועצי משכנתאות', interior_designer:'מעצבי פנים',
};
/* התחום עצמו, לגלולות שבבאנר ("שמאות", לא "שמאים") */
const EXPERT_FIELD = {
  appraiser:'שמאות', real_estate_lawyer:'עריכת דין', architect:'אדריכלות',
  mortgage_advisor:'ייעוץ משכנתאות', interior_designer:'עיצוב פנים',
};
/* הסדר כאן הוא סדר ההצגה: קודם מה שהכי קרוב לעסקה עצמה */
const EXPERT_ORDER = ['appraiser', 'real_estate_lawyer', 'architect', 'mortgage_advisor', 'interior_designer'];

/* איש/אשה עם בועת שיחה ו-✓ — "מומחה שמדברים איתו", בזהב של באנר היריד.
   ‏SVG מוטבע כמו ‎OpenHouse.zeroArt()‎, עם מזהה גרדיאנט משלו. */
function expertArt(){
  const gold = 'url(#exGold)';
  return `<svg class="oh-promo-art" viewBox="0 0 170 104" aria-hidden="true" focusable="false">` +
    `<defs><linearGradient id="exGold" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="#fbe7a1"/><stop offset=".45" stop-color="#e0b54a"/>` +
      `<stop offset=".75" stop-color="#b8862a"/><stop offset="1" stop-color="#f1d27a"/>` +
    `</linearGradient></defs>` +
    // האיש/ה: ראש וכתפיים, ועניבה כהה
    `<circle cx="48" cy="34" r="18" fill="${gold}"/>` +
    `<path d="M14 102c0-22 15-38 34-38s34 16 34 38z" fill="${gold}"/>` +
    `<path d="M48 66l-6 9 6 22 6-22z" fill="#0f1a3d"/>` +
    // בועת השיחה עם ‎✓‎
    `<path d="M96 8h56a12 12 0 0 1 12 12v30a12 12 0 0 1-12 12h-30l-16 14 3-14h-13a12 12 0 0 1-12-12V20a12 12 0 0 1 12-12z" ` +
      `fill="none" stroke="${gold}" stroke-width="5" stroke-linejoin="round"/>` +
    `<path d="M112 35l9 9 19-19" fill="none" stroke="${gold}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` +
  `</svg>`;
}

async function renderExpertBanner(){
  const host = document.getElementById('expertBanner');
  if (!host) return;
  const pros = await professionalsReady;
  // ההזמנה לבעלי מקצוע: הפרסום בחינם (‏20270701090000). קישור נפרד מתחת
  // לבאנר ולא בתוכו - הבאנר כולו הוא <a>, וקישור בתוך קישור אינו HTML תקין.
  const join = `<a class="expert-join" href="/professional-signup">בעלי מקצוע? <b>הפרסום באתר בחינם</b> - הצטרפו עכשיו ←</a>`;
  // אין עדיין אף בעל/ת מקצוע: אין לאן לשלוח מחפשים, אבל ההזמנה נשארת.
  if (!pros.length){ host.innerHTML = join; host.hidden = false; return; }

  const present = new Set(pros.map(p => p.advertiser_type));
  const fields = EXPERT_ORDER.filter(t => present.has(t)).map(t => EXPERT_PLURAL[t]);
  // "שמאים, עורכי דין ואדריכלים מהאזור - במקום אחד." — ומעל שלושה תחומים
  // "שמאים, עורכי דין, אדריכלים ועוד מהאזור."
  const shown = fields.slice(0, 3);
  let line;
  if (fields.length > 3) line = shown.join(', ') + ' ועוד מהאזור.';
  else {
    const list = shown.length > 1
      ? shown.slice(0, -1).join(', ') + ' ו' + shown[shown.length - 1]
      : (shown[0] || 'בעלי מקצוע');
    line = list + ' מהאזור - במקום אחד.';
  }

  host.innerHTML =
    `<a class="oh-promo is-expert" href="/professionals">` +
      `<h2 class="oh-promo-title">בואו להתייעץ<br>עם מומחה אמיתי</h2>` +
      expertArt() +
      `<span class="oh-promo-body">` +
        `<span class="oh-promo-kicker">לפני שחותמים על עסקה</span>` +
        `<span class="oh-promo-text">` +
          `<span>${line}</span>` +
          `<span>מצאו את המומחה שלכם וצרו קשר להתייעצות אישית.</span>` +
        `</span>` +
        // גלולה לכל תחום שקיים בפועל - מאותה רשימה של המשפט שמעל
        `<span class="oh-promo-pills">` +
          EXPERT_ORDER.filter(t => present.has(t)).map(t => `<span>${escAttr(EXPERT_FIELD[t])}</span>`).join('') +
        `</span>` +
      `</span>` +
      `<span class="oh-promo-cta">למציאת מומחה ←</span>` +
    `</a>` + join;
  host.hidden = false;
}
renderExpertBanner();

/* ============================================================
   "בעלי מקצוע נבחרים" - כרטיסים אופקיים מתחת לבאנר המומחה
   ------------------------------------------------------------
   עד ארבעה, אחד מכל תחום, בסדר אקראי בכל טעינה - כדי שאף תחום לא
   יחזיק את הראש קבוע. רק בעלי מקצוע אמיתיים: בלי אף אחד הרצועה hidden
   (ההזמנה להצטרף כבר יושבת מתחת לבאנר). docs/professional-cards.md.
   ============================================================ */
function proInitials(name){
  return String(name || '').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('') || 'ב';
}
function proStripCard(p){
  const name = String(p.advertiser_name || '').trim();
  const title = String(p.business_name || '').trim() || name || 'בעל מקצוע';
  const key = p.slug || p.id;
  const href = '/professional?slug=' + encodeURIComponent(key);
  const photo = safeExternalUrl(p.creative_url);
  const years = Number(p.years_experience) || 0;
  const region = String(p.target_region || '').trim();
  const pill = [TYPE_LABELS[p.advertiser_type] || TYPE_LABELS.general, years > 0 ? years + ' שנות ניסיון' : region]
    .filter(Boolean).join(' · ');
  // שורת המשנה: שלושה שירותים והאזור; בלי שירותים - שם האדם, אם שונה מהכותרת
  const services = (Array.isArray(p.services) ? p.services : []).map(v => String(v || '').trim()).filter(Boolean).slice(0, 3);
  const sub = services.length
    ? services.join(', ') + (region ? ' · ' + region : '')
    : (name && name !== title ? name : region);
  const phone = DM_PHONE_RE.test(String(p.phone_e164 || '')) ? p.phone_e164 : '';
  const waText = ['היי' + (name ? ' ' + name : '') + ',',
    proWaLine(articleMarketOf(window.CityContext)),
    location.origin + href].join('\n');
  // ‏data-professional: פנייה לבעל מקצוע, לא למתווך/ת (contact_professional)
  const wa = phone
    ? `<a class="ps-wa" data-professional href="${escAttr('https://wa.me/' + phone + '?text=' + encodeURIComponent(waText))}" target="_blank" rel="noopener" aria-label="${escAttr('וואטסאפ ל' + title)}">` +
        `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 9.2c.2 2.9 2.7 5.4 5.8 5.8l1-1.6-2-.9-.9.8a4 4 0 0 1-1.9-1.9l.8-.9-.9-2z"/></svg>וואטסאפ</a>`
    : '';
  return `<article class="ps-item">` +
    `<div class="ps-media"><span class="ps-initials" aria-hidden="true">${escAttr(proInitials(name || title))}</span>` +
      (photo ? `<img src="${escAttr(fitImgUrl(photo, 400))}" alt="" loading="lazy" data-full="${escAttr(photo)}" onerror="${IMG_RETRY_FULL}">` : '') + `</div>` +
    `<div class="ps-body">` +
      `<span class="ps-pill">${escAttr(pill)}</span>` +
      `<h3>${escAttr(title)}</h3>` +
      (sub ? `<p class="ps-sub">${escAttr(sub)}</p>` : '') +
      `<div class="ps-actions"><a class="ps-go" href="${escAttr(href)}">לעמוד המלא</a>${wa}</div>` +
    `</div></article>`;
}
async function renderProStrip(){
  const host = document.getElementById('proStrip');
  if (!host) return;
  /* בשוק אחר: רק מי ש-service_areas אומר שהוא משרת את השוק. target_region
     הוא תווית המיקום ("· עפולה") ולא אזור השירות, ולכן הוא אינו מסנן.
     בלי התאמה הרצועה נשארת hidden. בעפולה אין סינון. */
  const market = articleMarketOf(window.CityContext);
  const pros = (await professionalsReady).filter(p => (p.slug || p.id) && professionalServesMarket(p.service_areas, market));
  if (!pros.length) return;
  const shuffled = pros.slice().sort(() => Math.random() - .5);
  const picked = [], seen = new Set();
  shuffled.forEach(p => {
    const t = p.advertiser_type || 'general';
    if (!seen.has(t) && picked.length < 4){ seen.add(t); picked.push(p); }
  });
  host.innerHTML =
    `<div class="ps-head"><h2 id="proStripTitle">בעלי מקצוע נבחרים</h2><a href="/professionals">לכל בעלי המקצוע ←</a></div>` +
    `<div class="ps-grid">${picked.map(proStripCard).join('')}</div>`;
  host.hidden = false;
}
renderProStrip();

/* ============================================================
   האנשים מאחורי העסקאות
   ------------------------------------------------------------
   סקציה אחת שהחליפה את קרוסלת משרדי התיווך ואת באנר "איזה משרד תיווך
   מתאים לכם" שישב מתחתיה: שלוש לשוניות (משרדים, מתווכים, בעלי מקצוע)
   על שורת כרטיסים אחת, ובראשה תיבת חיפוש שמוצמדת לימין ומסננת בתוך
   הלשונית הפעילה.

   שלושת המקורות כבר נטענים בעמוד בשביל רצועות אחרות, והסקציה חיה על
   אותם Promise-ים בדיוק (agenciesReady / agentsReady / professionalsReady)
   ולא על שאילתות משלה: שתי שאילתות לאותם נתונים היו מסתכנות בשתי תשובות
   שונות באותו עמוד. לכן גם המעבר בין הלשוניות והסינון הם מקומיים לגמרי,
   בלי פנייה לשרת בכל הקלדה — בדיוק כפי שהיה במאתר המשרדים שהוחלף.
   ============================================================ */
const DM_TABS = {
  agencies: {
    placeholder:'שם משרד או שכונה…',
    href:'/agencies',
    // "צפייה בכל 14 משרדי התיווך" — המספר הוא כל המשרדים, לא רק מה שבגריד
    seeAll: n => `צפייה בכל ${n} משרדי התיווך ←`,
    cta:'פרופיל משרד ונכסים ←',
    empty:'לא נמצא משרד שמתאים לחיפוש. נסו שם אחר או נקו את התיבה.',
    quick:{ label:'התמחות', all:'כל ההתמחויות',
            empty:'אין משרד עם נכסים פעילים בהתמחות הזו. בחרו התמחות אחרת.' },
  },
  agents: {
    placeholder:'שם יועץ נדל״ן או משרד…',
    href:'/agents',
    seeAll: n => `צפייה בכל ${n} יועצי הנדל״ן ←`,
    cta:'לפרופיל ולנכסים ←',
    empty:'לא נמצאו יועצי נדל״ן שמתאימים לחיפוש. נסו שם אחר או נקו את התיבה.',
    quick:{ label:'התמחות', all:'כל ההתמחויות',
            empty:'אין יועצי נדל״ן עם נכסים פעילים בהתמחות הזו. בחרו התמחות אחרת.' },
  },
};

/* שלושת סוגי הרשומות נורמלו לאותו כרטיס פרופיל: תמונת נושא, לוגו או
   תמונה צפה, שם, תגיות, צוות, דירוג ושני כפתורים. כך המסלול הוא markup
   אחד ולא שלושה, והלשוניות באמת מחליפות רק נתונים. ‏search הוא הטקסט
   שהחיפוש רץ עליו.

   כל שדה כאן נשען על נתון אמיתי, ובלעדיו החלק פשוט לא מוצג: תג "#1
   בדירוג" לשלושת המובילים בדירוג בלבד (אין לנו סימון "מומלץ" עריכתי),
   שורת צוות רק כשיש מתווכים פעילים, וכפתור וואטסאפ רק כשיש מספר. */
const dmCount = n => n === 1 ? 'נכס פעיל אחד' : `${n} נכסים פעילים`;

/* חיפוש חופשי במשרדים וביועצים: גרשיים, גרש, מקף ורווחים לא קובעים, וכל
   מילה בכל סדר - "נדלן עפולה" מוצא את "נדל"ן עפולה" (assets/text-match.js,
   משותף עם agencies.html ו-agents.html). בלי הקובץ - includes כמו קודם. */
function dmTextMatch(text, q){
  if (window.TextMatch) return TextMatch.matches(text, q);
  return !q || String(text || '').toLowerCase().includes(String(q).trim().toLowerCase());
}

function dmFromAgency(a, i, team){
  const name = a.name || 'משרד תיווך';
  const areas = a.areas || [];
  const specs = AGENCY_SPECS.filter(sp => sp.key !== 'all' && (a.specs || []).includes(sp.key)).map(sp => sp.label);
  return {
    id: a.id, name, kind:'agency',
    href: a.slug ? '/agency?slug=' + encodeURIComponent(a.slug) : null,
    cover: a.cover_url,
    photo: a.logo_url, contain: true,
    initial: name.trim()[0] || 'מ',
    tags: areas,
    countNum: a.active_properties_count || 0,
    rating: a.rating, reviews: a.reviews_count,
    // התג הוא סימן דירוג ולא מספר סידורי, ולכן הוא שמור לשלושה המדורגים
    // הראשונים בלבד; לשאר האריחים אין תג
    rank: (i < 3 && a.score !== null) ? i + 1 : 0,
    verified: !!(a.ethics_code_accepted_at && !a.ethics_badge_revoked_at),
    team: team || [],
    wa: a.wa_phone || null,
    waText: `היי, הגעתי אל ${name} דרך ${marketText('שוק הנדל״ן של עפולה והסביבה', m => 'שוק הנדל״ן של ' + m.label)} ואשמח לקבל פרטים.`,
    specs: a.specs || [],
    search: [name, ...areas, ...specs].join(' '),
  };
}

function dmFromAgent(m, i){
  const name = m.display_name || 'יועץ נדל״ן';
  return {
    id: m.id, name, kind:'agent',
    href: (m.slug || m.id) ? '/agent?slug=' + encodeURIComponent(m.slug || m.id) : null,
    // תמונת הנושא של המשרד - היא הרצועה בראש דפי כל סוכניו, כמו ב-agent.html
    cover: m.agency_cover,
    photo: m.photo_url, contain: false, photoPos: m.photo_position, person: true,
    initial: name.trim()[0] || 'מ',
    tags: m.agency_name ? [m.agency_name] : [],
    countNum: m.active_properties_count || 0,
    rating: m.rating, reviews: m.reviews_count,
    rank: (i < 3 && m.rating !== null) ? i + 1 : 0,
    verified: !!m.has_ethics_badge,
    team: [],
    wa: DM_PHONE_RE.test(String(m.phone_e164 || '')) ? m.phone_e164 : null,
    waText: `היי ${name}, הגעתי אלייך דרך ${marketText('שוק הנדל״ן של עפולה והסביבה', m => 'שוק הנדל״ן של ' + m.label)} ואשמח לקבל פרטים.`,
    specs: m.specs || [],
    search: [name, m.agency_name].join(' '),
    raw: m,
  };
}

/* ---------- גלילת שורה אופקית ----------
   אחד לשתי הרצועות של הדף — מסלול האנשים וקרוסלת הכתבות. אותו מנגנון של
   שורת התגיות במדף הנכסים (‏bindTagsScroller ב-assets/prop-shelf.js), על
   אותם ‎data-can-start/‎data-can-end: החצים והדהייה נדלקים רק כשיש באמת
   לאן לגלול.

   ‏refresh מוחזר לקורא כי התוכן מתחלף אחרי האתחול — לשונית, חיפוש ובורר
   בסקציית האנשים, וטעינת הכתבות מהמסד בקרוסלה. מצב הגלילה אחרי החלפה
   אינו מה שהיה לפניה, ובלי הקריאה הזאת החץ של המצב הקודם היה נשאר על
   המסך בתוכן שכולו נכנס בו. */
function bindRowScroller(row){
  const wrap = row.closest('.row-scroller');
  if (!wrap) return ()=>{};

  // ב-RTL הדפדפנים מודדים ‎scrollLeft‎ כשלילי ככל שגוללים אל הקצה.
  // ‏sign הופך את שני המקרים למרחק *מההתחלה*, שהוא מה שנמדד כאן.
  const sign = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
  const pos = ()=> row.scrollLeft * sign;
  const max = ()=> row.scrollWidth - row.clientWidth;

  function refresh(){
    const overflow = max() > 1;
    wrap.toggleAttribute('data-can-start', overflow && pos() > 1);
    wrap.toggleAttribute('data-can-end', overflow && pos() < max() - 1);
    // ‏hidden ולא רק CSS: כפתור שאין לאן לגלול איתו לא צריך להיות ב-DOM
    // הנגיש. הוא ממילא ‎tabindex="-1"‎ — הגלילה אינה תחנת מקלדת, והאריחים
    // עצמם (קישורים) כן.
    wrap.querySelector('.row-prev').hidden = !wrap.hasAttribute('data-can-start');
    wrap.querySelector('.row-next').hidden = !wrap.hasAttribute('data-can-end');
  }

  wrap.querySelectorAll('.row-nav').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      // כ-‎80%‎ מהרוחב הנראה: מספיק כדי להתקדם, ומעט מכדי לדלג על כרטיס.
      // מסלול שמסומן ‎data-page="full"‎ (סקציית האנשים) מדפדף עמוד שלם —
      // רוחב המסך ועוד המרווח — כך שכל לחיצה מביאה ארבעה משרדים חדשים
      // בדיוק ולא שלושה וחצי.
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const step = row.dataset.page === 'full'
        ? row.clientWidth + gap
        : Math.max(row.clientWidth * 0.8, 200);
      row.scrollBy({ left: sign * step * (btn.dataset.rowDir === 'end' ? 1 : -1), behavior:'smooth' });
    });
  });

  row.addEventListener('scroll', refresh, { passive:true });
  window.addEventListener('resize', refresh);
  // רוחב המסלול משתנה גם בלי ‎resize‎ של החלון — גופן שנטען ומזיז את
  // הלשוניות, גלגלת אנכית שמופיעה, מעבר בין שתי העמודות ל-760px
  if ('ResizeObserver' in window) new ResizeObserver(refresh).observe(row);

  refresh();
  return refresh;
}

(async function initDealmakers(){
  const section = document.getElementById('dealmakers');
  const row = document.getElementById('dmRow');
  if (!section || !row) return;

  // בעלי המקצוע יצאו מכאן לבאנר משלהם (‏renderExpertBanner)
  const [agencies, agents] = await Promise.all([agenciesReady, agentsReady]);
  // הצוות של כל משרד — מאותה רשימת מתווכים שמזינה את לשונית המתווכים,
  // ולא משאילתה נוספת. המדורגים ראשונים, כך שהפנים בשורה הן של המובילים.
  const teamByAgency = new Map();
  agents.forEach(m => {
    if (!m.agency_id) return;
    if (!teamByAgency.has(m.agency_id)) teamByAgency.set(m.agency_id, []);
    teamByAgency.get(m.agency_id).push(m);
  });
  const data = {
    agencies: agencies.map((a, i)=> dmFromAgency(a, i, teamByAgency.get(a.id))),
    agents: agents.map((m, i)=> dmFromAgent(m, i)),
  };

  // אותה רשימה מזינה גם את מונה המשרדים שב-hero
  heroStatsState.agencies = agencies.length;
  renderHeroStats();

  // אין אף אחד להציג בשום לשונית — הסקציה יורדת, בדיוק כמו שהקרוסלה
  // שקדמה לה ירדה כשהרשימה חזרה ריקה
  if (!agencies.length && !agents.length){
    section.style.display = 'none';
    return;
  }

  const refreshScroll = bindRowScroller(row);
  const tabs = [...section.querySelectorAll('.dm-tabs button')];
  const searchEl = document.getElementById('dmSearch');
  const quickEl = document.getElementById('dmQuick');
  const specEl = document.getElementById('dmSpec');
  const state = { tab:'agencies', query:'', spec:'all' };
  const dmF = initDmFilters(state, data, () => render());

  // המונה שעל כל לשונית נספר מול כל הרשימה ולא מול החיפוש הפעיל: הוא
  // אומר כמה יש בפלטפורמה, וזה לא משתנה תוך כדי הקלדה
  tabs.forEach(btn=>{
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = data[btn.dataset.tab].length;
    btn.append(' ', n);
    // לשונית ריקה מנוטרלת במקום להוביל למסך ריק
    btn.disabled = data[btn.dataset.tab].length === 0;
  });

  /* ---------- כרטיס הפרופיל ----------
     שמות, שמות משרדים וכתובות תמונה מגיעים מקלט של משרדים, סוכנים
     ומפרסמים — ולכן הטקסט נכנס דרך ‎textContent‎, וכתובות התמונה עוברות
     סינון פרוטוקול (‏safeExternalUrl) לפני שהן נוגעות ב-src. מספר הוואטסאפ
     עבר את DM_PHONE_RE כבר בנרמול. */
  const mk = (tag, cls, text)=>{
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.8 14.03c-.25.69-1.44 1.32-2 1.36-.51.04-1 .24-3.37-.7-2.84-1.12-4.63-4.03-4.77-4.22-.14-.19-1.14-1.52-1.14-2.9s.72-2.06.98-2.34c.25-.28.55-.35.74-.35l.53.01c.17.01.4-.06.62.48.24.56.8 1.94.87 2.08.07.14.12.3.02.49-.09.19-.14.3-.28.46-.14.16-.29.36-.42.49-.14.14-.28.29-.12.57.16.28.72 1.19 1.55 1.93 1.06.95 1.96 1.24 2.24 1.38.28.14.44.12.6-.07.16-.19.7-.81.88-1.09.19-.28.37-.23.62-.14.25.09 1.62.76 1.9.9.28.14.46.21.53.33.07.12.07.69-.18 1.38z"/></svg>';

  function card(item){
    /* ‏P1-V (v10): יועץ/ת נדל״ן בכרטיס המשותף (‏assets/agent-card.js), כמו ב-/sell ובדף הנכס.
       הכפתור מוביל לפרופיל, הוואטסאפ מ-phone_e164; המקום בדירוג נשאר כתגית */
    if (item.kind === 'agent' && item.raw && v10On() && window.AgentCard){
      const box = mk('article', 'dm-item is-agc');
      // ‏N2: מה שהכרטיס הקודם הציג - הנכסים הפעילים (או מה שבסינון) והביקורות
      const facts = [];
      const listings = item.countText || (item.countNum > 0 ? dmCount(item.countNum) : '');
      if (listings) facts.push(['נכסים', listings]);
      if (item.rating !== undefined) facts.push(['דירוג', item.rating !== null
        ? '★ ' + item.rating.toFixed(1).replace(/\.0$/, '') + ' ' + (item.reviews === 1 ? '(חוות דעת אחת)' : `(${item.reviews} חוות דעת)`)
        : 'עדיין אין ביקורות']);
      box.innerHTML = AgentCard.html(item.raw, { agency: item.raw.agency_name || '',
        ctaHref: item.href || undefined, actions: item.href ? undefined : false,
        extraTags: item.rank ? ['★ #' + item.rank + ' בדירוג'] : [], facts });
      return box;
    }
    const el = mk('article', 'dm-item');

    // תמונת הנושא. היא קישור לפרופיל גם היא (לשם לוחצים), אבל מחוץ לסדר
    // הטאב ולעץ הנגישות — הקישור "האמיתי" הוא השם והכפתור.
    const cover = mk(item.href ? 'a' : 'div', 'dm-cover');
    if (item.href){ cover.href = item.href; cover.tabIndex = -1; cover.setAttribute('aria-hidden', 'true'); }
    const coverUrl = safeExternalUrl(item.cover);
    const logoUrl = safeExternalUrl(item.photo);
    // אין תמונת נושא → הלוגו (או תמונת הפרופיל) עצמו, מטושטש ומוגדל, על
    // גרדיאנט המותג. כך גם מי שלא העלה/תה תמונת נושא מקבל/ת ראש בצבעים
    // שלו/ה ולא רצועה אחידה.
    const bgUrl = coverUrl || logoUrl;
    if (bgUrl){
      const img = mk('img', coverUrl ? '' : 'is-blur');
      img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      // תמונת נושא ברוחב האריח; הלוגו המטושטש שמחליף אותה אינו צריך יותר מ-200
      setSizedImg(img, bgUrl, coverUrl ? 800 : 200, ()=> img.remove());
      cover.appendChild(img);
    }
    if (item.rank){
      // תג בלבד (הכרטיס כולו קישור) - ההסבר ב"איך נקבע הדירוג" (‏P1-T2)
      const flag = mk('span', 'dm-flag is-rank', `★ #${item.rank} בדירוג`);
      flag.title = "לפי דירוג הלקוחות - הסבר ב'איך נקבע הדירוג'";
      cover.appendChild(flag);
    }
    if (item.countText) cover.appendChild(mk('span', 'dm-flag is-count', item.countText));
    else if (item.countNum > 0) cover.appendChild(mk('span', 'dm-flag is-count', dmCount(item.countNum)));
    el.appendChild(cover);

    // הלוגו (או תמונת הפרופיל) שצף על קו התפר
    const face = mk('div', 'dm-face' + (item.person ? ' is-person' : ''));
    face.appendChild(mk('span', 'dm-initial', item.initial));
    if (logoUrl){
      const img = mk('img', item.contain ? 'is-logo' : '');
      img.alt = item.contain ? 'הלוגו של ' + item.name : item.name;
      img.loading = 'lazy'; img.decoding = 'async';
      if (item.photoPos && /^\d{1,3}% \d{1,3}%$/.test(item.photoPos)) img.style.setProperty('--photo-pos', item.photoPos);
      setSizedImg(img, logoUrl, 200, ()=> img.remove());
      face.appendChild(img);
    }
    el.appendChild(face);

    const info = mk('div', 'dm-info');

    const name = mk('h3', 'dm-name');
    const nameLink = mk(item.href ? 'a' : 'span', '', item.name);
    if (item.href) nameLink.href = item.href;
    name.appendChild(nameLink);
    if (item.verified){
      const v = mk('img', 'dm-verified');
      v.src = 'assets/badge-ethics-96.webp'; v.width = 40; v.height = 40; v.loading = 'lazy';
      v.alt = 'עומד בתקן האתי';
      v.title = marketText('עומד בתקן האתי של שוק הנדל״ן של עפולה', () => 'עומד בתקן האתי של שוק הנדל״ן');
      name.appendChild(v);
    }
    info.appendChild(name);

    // אזורי פעילות: שניים הראשונים, והשאר כ"+N"
    if (item.tags.length){
      const tags = mk('div', 'dm-tags');
      item.tags.slice(0, 2).forEach(t => tags.appendChild(mk('span', 'dm-tag', t)));
      if (item.tags.length > 2){
        const more = mk('span', 'dm-tag is-more', '+' + (item.tags.length - 2));
        more.title = item.tags.slice(2).join(' · ');
        tags.appendChild(more);
      }
      info.appendChild(tags);
    }

    // הצוות — "האנשים מאחורי העסקאות" בכרטיס המשרד עצמו
    if (item.team.length){
      const team = mk('div', 'dm-team');
      const faces = mk('span', 'dm-faces');
      faces.setAttribute('aria-hidden', 'true');
      item.team.slice(0, 4).forEach(m => {
        const f = mk('span');
        const url = safeExternalUrl(m.photo_url);
        if (url){
          const img = mk('img');
          img.alt = ''; img.loading = 'lazy';
          setSizedImg(img, url, 96, ()=>{ img.remove(); f.textContent = (m.display_name || '?').trim()[0]; });
          f.appendChild(img);
        } else {
          f.textContent = (m.display_name || '?').trim()[0];
        }
        faces.appendChild(f);
      });
      team.appendChild(faces);
      const n = item.team.length;
      // v10: ניסוח ניטרלי, בלי "/ת" (‏C7)
      team.appendChild(mk('span', '', v10On()
        ? (n === 1 ? 'צוות של 1' : `צוות של ${n} יועצי נדל״ן`)
        : (n === 1 ? 'יועץ נדל״ן אחד בצוות' : `צוות של ${n} יועצי נדל״ן`)));
      info.appendChild(team);
    }

    // דירוג: כוכב, ציון ומספר חוות הדעת. מי שאין לו ביקורות לא מקבל
    // "0 כוכבים" — הוא מקבל "עדיין אין ביקורות", כדי שהכרטיסים יישארו
    // באותו גובה. בעלי מקצוע אינם מדורגים, ואצלם השורה לא נכתבת.
    if (item.rating !== undefined){
      if (item.rating !== null){
        const rate = mk('div', 'dm-rate');
        rate.appendChild(mk('span', 'star', '★'));
        rate.appendChild(mk('b', '', item.rating.toFixed(1).replace(/\.0$/, '')));
        rate.appendChild(mk('span', '', item.reviews === 1 ? '(חוות דעת אחת)' : `(${item.reviews} חוות דעת)`));
        info.appendChild(rate);
      } else {
        info.appendChild(mk('div', 'dm-rate is-new', 'עדיין אין ביקורות'));
      }
    }

    const actions = mk('div', 'dm-actions');
    if (item.href){
      const go = mk('a', 'dm-go', DM_TABS[state.tab].cta);
      go.href = item.href;
      actions.appendChild(go);
    }
    if (item.wa){
      // קישור קשר למתווך/ת או למשרד — ‏contact_agent, בלי סימון (ראו
      // CLAUDE.md, "וכל קישור קשר בדף נמדד חייב להיות מסווג")
      const wa = mk('a', 'dm-wa');
      wa.href = 'https://wa.me/' + item.wa + '?text=' + encodeURIComponent(item.waText);
      wa.target = '_blank'; wa.rel = 'noopener noreferrer';
      wa.setAttribute('aria-label', 'וואטסאפ ל' + item.name);
      wa.innerHTML = WA_ICON;
      actions.appendChild(wa);
    }
    if (actions.childNodes.length) info.appendChild(actions);

    el.appendChild(info);
    return el;
  }

  /* ---------- כמה כרטיסים מוצגים ----------
     כולם, בשורה אחת שמדפדפים בה בחצים (ובטלפון גם בהחלקה). מ-760px
     שלושה במסך ומ-1100px ארבעה — זה ב-CSS; כאן רק שאלת הנקודות, שמוצגות
     בטלפון בלבד. */
  const dmMqGrid = window.matchMedia('(min-width:760px)');
  const dmMqWide = window.matchMedia('(min-width:1100px)');

  /* שתי שורות מ-760px, בעמודים של (טורים × 2) — השורה העליונה מתמלאת
     לפני התחתונה בכל עמוד. בטלפון (שורה אחת) הסגנון המוטבע מנוקה. */
  function dmPlace(){
    const items = [...row.querySelectorAll('.dm-item')];
    if (!dmMqGrid.matches){
      items.forEach(el => { el.style.gridColumn = ''; el.style.gridRow = ''; });
      return;
    }
    const cols = dmMqWide.matches ? 4 : 3;
    const perPage = cols * 2;
    // מעט פריטים (עד טור אחד מלא) — שורה אחת, בלי חורים בשורה התחתונה
    const rows = items.length > cols ? 2 : 1;
    row.classList.toggle('is-one-row', rows === 1);
    items.forEach((el, j) => {
      if (rows === 1){ el.style.gridColumn = String(j + 1); el.style.gridRow = '1'; return; }
      const page = Math.floor(j / perPage), i = j % perPage;
      el.style.gridColumn = String(page * cols + (i % cols) + 1);
      el.style.gridRow = String(Math.floor(i / cols) + 1);
    });
  }

  /* ---------- נקודות הקרוסלה ----------
     נקודה לכל כרטיס, והפעילה נמתחת — עד DM_MAX_DOTS; מעבר לזה (‏19
     מתווכים) הנקודות הן מפה יחסית של המיקום ולא כרטיס-כרטיס, אחרת השורה
     רחבה מהמסך. המיקום נגזר מהגלילה עצמה, ולכן הוא נכון גם אחרי החלקה, חץ
     או מקלדת. ב-RTL ‏scrollLeft שלילי — ‏Math.abs. */
  const DM_MAX_DOTS = 10;
  const dotsEl = document.getElementById('dmDots');
  let dotsCount = 0;
  function paintDots(){
    if (!dotsEl || dmMqGrid.matches || !dotsEl.children.length) return;
    const first = row.querySelector('.dm-item');
    const step = first ? first.getBoundingClientRect().width + 14 : 1;
    const idx = Math.min(dotsCount - 1, Math.round(Math.abs(row.scrollLeft) / step));
    const n = dotsEl.children.length;
    const on = dotsCount > n ? Math.round(idx * (n - 1) / (dotsCount - 1)) : idx;
    [...dotsEl.children].forEach((d, i)=> d.classList.toggle('is-on', i === on));
  }
  function buildDots(count){
    if (!dotsEl) return;
    dotsEl.innerHTML = '';
    dotsCount = count;
    if (dmMqGrid.matches || count < 2) return;
    for (let i = 0; i < Math.min(count, DM_MAX_DOTS); i++) dotsEl.appendChild(document.createElement('span'));
    paintDots();
  }
  row.addEventListener('scroll', ()=> requestAnimationFrame(paintDots), { passive:true });

  /* הבורר המהיר נבנה מהמלאי של הלשונית עצמה: התמחות שאין בה אף אחד לא
     מוצעת מלכתחילה, כדי שבחירה מתוך הרשימה תמיד תחזיר תוצאות. */
  function fillQuick(){
    const conf = DM_TABS[state.tab];
    quickEl.classList.toggle('is-empty', !conf.quick);
    specEl.disabled = !conf.quick;
    specEl.innerHTML = '';
    if (!conf.quick) return;

    document.querySelector('.dm-quick-label').textContent = conf.quick.label;
    specEl.setAttribute('aria-label', 'סינון מהיר לפי ' + conf.quick.label);
    const opts = [{ key:'all', label:conf.quick.all }].concat(
      AGENCY_SPECS
        .filter(sp => sp.key !== 'all' && data[state.tab].some(it => it.specs.includes(sp.key)))
        .map(sp => ({ key:sp.key, label:sp.label })));
    opts.forEach(o=>{
      const opt = document.createElement('option');
      opt.value = o.key;
      opt.textContent = o.label;
      specEl.appendChild(opt);
    });
    specEl.value = state.spec;
  }

  function render(){
    const conf = DM_TABS[state.tab];
    const topT = document.getElementById('dmTopTitleT');
    if (topT) topT.textContent = dmF.title() || (state.tab === 'agents' ? 'יועצי נדל״ן מובילים' : 'משרדים מובילים');
    const q = state.query.trim().toLowerCase();
    let list = data[state.tab].filter(it =>
      dmTextMatch(it.search, q) &&
      (state.spec === 'all' || it.specs.includes(state.spec)));
    // ‏P1-U1: התמחות ואזור (v10) - חיתוך על אותו נכס, ומיון לפי מספר הנכסים שבסינון
    list = dmF.apply(list);

    row.innerHTML = '';
    // ריק → ההודעה ברוחב מלא ולא בטור אחד של הגריד
    row.classList.toggle('is-empty', !list.length);
    if (!list.length){
      const empty = document.createElement('p');
      empty.className = 'dm-empty';
      // כשמסננים לפי התמחות והחיפוש ריק, ההסבר "נסו שם אחר" מפספס את
      // הסיבה האמיתית שהשורה ריקה
      empty.textContent = dmF.active() ? dmF.emptyText() : (!q && state.spec !== 'all' && conf.quick) ? conf.quick.empty : conf.empty;
      row.appendChild(empty);
      if (dmF.active()) row.appendChild(dmF.emptyActions());
    } else {
      list.forEach(it => row.appendChild(card(it)));
      dmPlace();
    }
    buildDots(list.length);
    dmF.after(list);

    // ‏R8 (v10): החיפוש מוצא גם התמחות ושכונה (‏_dmWords)
    searchEl.placeholder = v10On() ? 'שם, התמחות או שכונה…' : conf.placeholder;
    const seeAll = document.getElementById('dmSeeAll');
    // ‏P1-U1: הסינון עובר ל-/agencies ול-/agents באותם פרמטרים (‏assets/dm-filters.js)
    seeAll.href = conf.href + (dmF.active() && /^\/(agencies|agents)$/.test(conf.href)
      ? '?' + new URLSearchParams(dmF.query()).toString()
      : '');
    seeAll.textContent = conf.seeAll(data[state.tab].length);
    row.setAttribute('aria-labelledby', 'dmTab' + state.tab.charAt(0).toUpperCase() + state.tab.slice(1));
    // מעבר לשונית מחזיר את השורה לתחילתה, אחרת הלשונית החדשה נפתחת
    // באמצע הגלילה של הקודמת
    row.scrollLeft = 0;
    // ...ומיד אחריו מצב החצים נמדד מחדש: מספר האריחים השתנה, ולפעמים גם
    // התשובה לשאלה אם יש בכלל לאן לגלול
    refreshScroll();
  }

  /* פריטי הניווט "משרדי תיווך" / "מתווכים" / "בעלי מקצוע" הובילו קודם
     לשלוש סקציות נפרדות; היום הם שלוש לשוניות של אותה סקציה, ולכן כל אחד
     מהם בוחר את הלשונית שלו בדרך אליה. העוגן עצמו נשאר ‎#dealmakers‎ ועושה
     את הגלילה — כאן רק נבחרת הלשונית. */
  document.querySelectorAll('a[href="#dealmakers"][data-dm-tab]').forEach(link=>{
    link.addEventListener('click', ()=>{
      const target = tabs.find(b => b.dataset.tab === link.dataset.dmTab);
      if (target && !target.disabled) target.click();
    });
  });

  tabs.forEach(btn=>{
    btn.addEventListener('click', ()=>{
      if (btn.disabled) return;
      state.tab = btn.dataset.tab;
      // מעבר לשונית מנקה את החיפוש: מילה שסיננה משרדים כמעט תמיד תחזיר
      // אפס מתווכים, והלשונית החדשה הייתה נפתחת ריקה בלי סיבה גלויה
      state.query = '';
      searchEl.value = '';
      // אותו נימוק חל על הבורר: התמחות שנבחרה בלשונית אחת אינה בהכרח
      // קיימת באחרת, והלשונית החדשה הייתה נפתחת מסוננת בלי שנראה במה
      state.spec = 'all';
      tabs.forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      fillQuick();
      dmF.fill();
      render();
    });
  });

  searchEl.addEventListener('input', (e)=>{
    state.query = e.target.value;
    render();
  });

  specEl.addEventListener('change', (e)=>{
    state.spec = e.target.value;
    render();
  });

  // אם אין משרדים בכלל, הלשונית הראשונה שנפתחת היא הראשונה שיש בה תוכן
  const firstFull = tabs.find(b => !b.disabled);
  if (firstFull && firstFull.dataset.tab !== state.tab){
    state.tab = firstFull.dataset.tab;
    tabs.forEach(b => b.setAttribute('aria-selected', String(b === firstFull)));
  }
  fillQuick();
  render();

  // חציית 760px או 1100px משנה כמה כרטיסים מוצגים ואם יש נקודות — ציור
  // מחדש, כמו במדף הנכסים. ‏addListener הוא הנפילה-לאחור ל-Safari ישן.
  [dmMqGrid, dmMqWide].forEach(mq=>{
    if (mq.addEventListener) mq.addEventListener('change', render);
    else if (mq.addListener) mq.addListener(render);
  });
})();


/* המפה היא שכבה אופציונלית ולא תנאי להצגת הנכסים.
   קודם כל רינדור הנכסים ישב בתוך אותו try של המפה, ולכן ברגע ש-Leaflet
   לא נטען — נעלמו איתו גם גריד הנכסים, הנכסים המקודמים ורצועת המפה,
   והמבקר ראה עמוד בית כמעט ריק. עכשיו כישלון של המפה מוריד רק את המפה. */
let heroMap = null;
/* כלי הסימון (assets/map-draw.js). מוצהר כאן ולא לצד initMapDraw שמאתחל
   אותו, כי applyDealFilter — שרץ בכל רינדור של המפה — קורא ל-inDrawnArea
   שמסתכל עליו, והצהרה מאוחרת יותר בקובץ הייתה משאירה אותו ב-TDZ. */
let mapDraw = null;

/* "הזזת המפה היא חיפוש" — המצב עצמו. מוצהר כאן ולא לצד updateMapViewRows
   מאותה סיבה בדיוק שבגללה mapDraw מוצהר כאן: המאזינים שקוראים אותו נקשרים
   כבר באתחול המפה, כמה מאות שורות מעל ההגדרה, והצהרה מאוחרת הייתה משאירה
   אותו ב-TDZ אם Leaflet יורה moveend תוך כדי האתחול. */
let mapViewOn = false;
let mapViewTimer = null;
let mapNavAt = 0;

/* המספרים שבראש ה-hero. שלושה טוענים שונים ממלאים אותו במועדים שונים,
   ו-renderHeroStats מצייר בכל פעם את מה שכבר יש — ראו שם.

   ‏initLeadingAgencies יושב מוקדם יותר בקובץ מהשורה הזאת, וכותב לכאן —
   אבל רק *אחרי* ה-await שלו, כלומר במיקרו־משימה שרצה כשכל הסקריפט כבר
   הורץ. אין TDZ, וגם לא תלות בסדר הכתיבה בקובץ. */
const heroStatsState = { props:null, agencies:null, today:null };

/* שלושת הסגנונות נגזרים כולם מאותם אריחים בעזרת פילטרים ב-CSS (ראו
   ‏body[data-map-style="…"] למעלה), ולכן מעבר בין סגנונות לא עולה ולו בקשת
   רשת אחת, והם עובדים מול כל ספק אריחים.

   הספק עצמו יושב ב-assets/map-tiles.js, יחד עם ארבע המפות האחרות באתר.
   קודם הוא היה כתוב כאן, וכשספק האריחים שינה תנאים באוגוסט 2026 תוקן כאן
   בלבד — ושלוש מפות אחרות נשארו שבורות. */

const MAP_STYLES = ['nature','classic','light'];
const DEFAULT_MAP_STYLE = 'classic';

/* התצוגה ההתחלתית של המפה — מרכז **העיר הפעילה**. מוגדרת פעם אחת ומשמשת
   גם באתחול המפה וגם בכפתור המירכוז שבפינה השמאלית התחתונה, כדי ששניהם
   לא יוכלו להיפרד זה מזה.

   מקור האמת הוא assets/city-context.js, שהחליף שלושה עותקים של הקבוע הזה
   (כאן, ב-agencies.html וב-neighborhood-boundary.html). ההכרעה שם
   סינכרונית לחלוטין, ולכן המפה נפתחת על המרכז הנכון ואינה זזה אחרי הציור.

   **העותק המקומי אינו כפילות אלא רשת ביטחון.** city-context.js הוא
   ‎<script src>‎ רגיל, וקובץ שלא נטען (חוסם, רשת גרועה) היה מפיל כאן את
   כל אתחול המפה ומשאיר את דף הבית בלי מפה בכלל. במקרה כזה נופלים לעפולה
   — בדיוק מה שהיה כאן קודם. */
const CityCtx = window.CityContext || {
  center: function(){ return [32.6078, 35.2897]; },
  zoom:   function(){ return 13; },
  label:  function(){ return 'עפולה והעמק'; },
  name:   function(){ return 'עפולה'; },
  active: function(){ return { slug:'afula' }; },
  isDefault: function(){ return true; },
  hydrate: function(){ return Promise.resolve(false); }
};
const CITY_ZOOM = CityCtx.zoom();
// הרף שממנו הכותרת והחיפוש יורדים לעמודה בצד המפה. חייב להתאים ל-@media
// בגיליון הסגנונות, ומוצהר כאן — לפני אתחול המפה — כי horizontalMapPadding
// נקראת כבר בתצוגה הראשונה, בזמן ריצת הסקריפט עצמו.
const MAP_COLUMN_MIN_WIDTH = 1024;

/* מרכז עפולה, מוזז אל החצי הפנוי של המפה.
   ------------------------------------------------------------
   בדסקטופ העמודה של הכותרת והחיפוש שוכבת על צד אחד של המפה, ומרכז
   הקונטיינר — שבו setView מניח את מרכז העיר — נופל בדיוק מתחתיה, כך שהדף
   נפתח עם עפולה מוסתרת. הפונקציה מחזירה את *מרכז התצוגה* שבו העיר עצמה
   נוחתת במרכז השטח הפנוי (משמאל לעמודה ב-RTL), באותו זום בדיוק ובלי לגעת
   בחיפוש או בפילטרים.

   אותו חישוב חל גם על הציר האנכי, ומאותה סיבה: בטלפון סרגל החיפוש חוסם את
   ראש המפה וסרגל הפקדים את תחתיתה, והעיר צריכה לנחות במרכז מה שנשאר. זו גם
   בדיוק הנוסחה של fitMapToMarkers, כדי שהתצוגה שאיתה הדף נפתח והתצוגה שאחרי
   טעינת הנכסים לא ייפרדו זו מזו. */
function cityViewCenter(zoom){
  const center = CityCtx.center();
  if (!heroMap) return center;
  try{
    const pad = visibleMapPadding();
    const dx = (pad.left - pad.right) / 2;
    const dy = (pad.top - pad.bottom) / 2;
    if (!dx && !dy) return center;
    const pt = heroMap.project(center, zoom).subtract([dx, dy]);
    return heroMap.unproject(pt, zoom);
  } catch(e){ return center; }
}

function applyMapStyle(style){
  if (!MAP_STYLES.includes(style)) style = DEFAULT_MAP_STYLE;
  document.body.dataset.mapStyle = style;
  const select = document.getElementById('mapStyleSelect');
  if (select) select.value = style;
  try { localStorage.setItem('shuk_map_style', style); } catch(e){ /* מצב פרטי/חסום */ }
}

let savedMapStyle = DEFAULT_MAP_STYLE;
try { savedMapStyle = localStorage.getItem('shuk_map_style') || DEFAULT_MAP_STYLE; } catch(e){ /* מצב פרטי/חסום */ }
if (!MAP_STYLES.includes(savedMapStyle)) savedMapStyle = DEFAULT_MAP_STYLE;

try {
  if (!window.L) throw new Error('Leaflet לא נטען (CDN חסום/נכשל)');

  heroMap = L.map('hero-map', { scrollWheelZoom:false, zoomControl:false }).setView(CityCtx.center(), CITY_ZOOM);
  // ההזזה אל השטח הפנוי נמדדת מה-DOM, ולכן היא באה אחרי שהמפה כבר קיימת
  // ויודעת את גודלה — לא כארגומנט ל-setView שלמעלה
  heroMap.setView(cityViewCenter(CITY_ZOOM), CITY_ZOOM, { animate:false });
  /* MapLibre (כ-280KB) לא יורד כל עוד המפה display:none. הפתיחה וגם
     התקרבות לחלון (אם המפה גלויה) מורידים אותו. Leaflet עצמו כבר חי. */
  armMapTilesWhenNeeded();
  // כל החלק העליון של המפה מוסתר ע"י סרגל החיפוש הצף, ולכן פקדי הזום יורדים
  // לתחתית: הזום בצד אחד, הקרדיטים בשני, ו-.map-toolbar במרכז ביניהם
  L.control.zoom({ position:'bottomright' }).addTo(heroMap);
  heroMap.attributionControl.setPosition('bottomleft');

  /* מחוות משתפות פעולה, במגע ובגלגלת גם יחד. המפה כאן פותחת את הדף וגובהה
     כמעט מסך שלם, ולכן היא הייתה המלכודת הגדולה מכולן — בשני הכיוונים:
     אצבע שנחתה עליה בדרך למטה הזיזה את המפה במקום להמשיך בדף, ובעכבר
     ‏`on('focus', … scrollWheelZoom.enable())` שהיה כאן הדליק את זום הגלגלת
     בכל *לחיצה* על המפה (כך Leaflet מגדיר focus) — ומאותו רגע גלילה מעל
     המפה קירבה אותה במקום לגלול את הדף, עד לחיצה במקום אחר.

     עכשיו: אצבע אחת ובגלגלת לבדה — הדף גולל; שתי אצבעות או ‏Ctrl/⌘ + גלגלת
     — המפה זזה ומתקרבת. שתיהן ממשיכות לירות moveend/zoomend, ולכן הפאנל
     המפוצל וסינון התחום הנראה לא מושפעים.
     ‏MapGestures לא נטען (קובץ חסר/נכשל) — המפה פשוט נשארת כשהייתה, ובלי
     זום גלגלת כלל (‏scrollWheelZoom:false למעלה). */
  if (window.MapGestures) MapGestures.apply(heroMap);

  const tintPane = heroMap.createPane('tintPane');
  tintPane.classList.add('map-tint');
  const recenterMapTint = ()=> L.DomUtil.setPosition(tintPane, heroMap.containerPointToLayerPoint([0,0]));
  heroMap.on('moveend zoomend viewreset resize', recenterMapTint);
  recenterMapTint();

  // מה שנחתך בזום נמוך מתפרש יפה אחרי התקרבות, ולהפך — הפריסה מחושבת מחדש
  // בכל שינוי תצוגה ולא רק בעת רינדור הפינים
  heroMap.on('zoomend moveend resize', ()=> relayoutMapPins());

  // ליבת התצוגה המפוצלת: גרירה או זום של המפה הם עצמם פעולת חיפוש — הרשימה
  // שלצדה מצטמצמת למה שנמצא בתחום הנראה. moveend/zoomend נורים פעם אחת בסוף
  // המחווה, ולכן אין כאן צורך ב-debounce.
  heroMap.on('moveend zoomend resize', ()=> updateSplitPanel());

  /* אותו רעיון בדיוק, אבל לרשימה שמתחת למפה — וגם בטלפון, שם אין תצוגה
     מפוצלת. ‏markMapUserNav נקשר למחוות ולא ל-moveend: רק גרירה, זום גלגלת,
     צביטה או כפתורי הזום הם "הגולש/ת מחפש/ת על המפה"; תזוזה שהקוד יזם
     (‏fitMapToMarkers אחרי חיפוש, מירכוז, פתיחה מוגדלת) אינה.
     ‏dragstart/zoomstart של Leaflet מכסים גרירה וצביטה; הגלגלת ממומשת
     ב-assets/map-gestures.js ולכן היא נתפסת מה-container, וכפתורי הזום הם
     קישורים ב-.leaflet-control-zoom. ראו updateMapViewRows. */
  heroMap.on('dragstart', markMapUserNav);
  const mapContainer = heroMap.getContainer();
  // גלגלת והקלקה כפולה — זום ביוזמת המשתמש/ת
  mapContainer.addEventListener('wheel', markMapUserNav, { passive:true });
  mapContainer.addEventListener('dblclick', markMapUserNav, { passive:true });
  /* צביטה. שתי אצבעות ולא אחת, בדיוק כמו ההפרדה ב-map-gestures.js: אצבע
     אחת גוללת את הדף ואינה נוגעת במפה, ואילו touchstart גורף היה מסמן
     "חיפוש על המפה" בכל גלילה שעברה מעליה. */
  mapContainer.addEventListener('touchstart', (e)=>{
    if (e.touches && e.touches.length >= 2) markMapUserNav();
  }, { passive:true });
  // כפתורי ה-+/− של Leaflet. לחיצה על פין לא נכללת כאן בכוונה: הבלון שנפתח
  // מזיז את המפה (autoPan), וזו לא מחוות חיפוש.
  mapContainer.addEventListener('click', (e)=>{
    if (e.target.closest && e.target.closest('.leaflet-control-zoom')) markMapUserNav();
  }, { passive:true });
  heroMap.on('moveend zoomend', scheduleMapViewRows);
  // נכסים מחוץ לשוק - רק במפה הפתוחה, ורק אחרי מחווה של הגולש/ת (ראו awayLayer)
  heroMap.on('moveend zoomend', scheduleAwayLayer);

  /* השטח הפנוי משתנה רק כשהפריסה משתנה — שינוי גודל חלון, פתיחת התצוגה
     המפוצלת, הגדלת המפה — וכל אלה מגיעים ל-Leaflet כאירוע resize (המצבים
     קוראים ל-invalidateSize). ‏moveend/zoomend לא נכללים כאן בכוונה: הם
     נורים בכל גרירה, והפריסה לא זזה איתם. */
  heroMap.on('resize', syncMapFreeArea);
  syncMapFreeArea();
} catch(e){
  console.warn('אתחול המפה נכשל, ממשיכים בלי המפה:', e);
  const hero = document.getElementById('heroSection');
  if (hero) hero.classList.add('map-failed');
  const mapEl = document.getElementById('hero-map');
  if (mapEl) mapEl.innerHTML = '';
  const note = document.getElementById('mapFallbackNote');
  if (note) note.hidden = false;
}

applyMapStyle(savedMapStyle);
const mapStyleSelect = document.getElementById('mapStyleSelect');
if (mapStyleSelect){
  mapStyleSelect.addEventListener('change', ()=> applyMapStyle(mapStyleSelect.value));
}

const mapMarkers = {};
// הנכסים שמהם נבנו הפינים הנוכחיים, בסדר שבו הם התקבלו (מקודמים ואז חדשים).
// מקור האמת של הפאנל המפוצל — ראו renderMap ו-updateSplitPanel.
let mapProperties = [];

/* ---------- נכסים מחוץ לשוק: על המפה בלבד (6.11.2026) ----------
   הרשימה, המונים, המדפים והפאנל המפוצל נשארים של השוק (MARKET_FILTER). המפה
   הפתוחה לא: ברגע שהגולש/ת גורר/ת או מתרחק/ת בה (מחווה, לא התאמה של הקוד),
   נטענים פעם אחת כל הנכסים הפעילים שאינם בשוק ומצוירים כפינים דהויים; מתחת
   לזום AWAY_CLUSTER_ZOOM הם מקובצים לאשכול אחד לעיר ("נתניה · 10") שלחיצה
   עליו מתקרבת. הם אינם נכנסים ל-mapMarkers ולא ל-mapProperties, ולכן לא
   למקרא, לא לרשימה ולא ל"הצג N נכסים". הדגם הוא המפה של מדלן: השבב נשאר
   "עפולה" והמפה חופשית. גולש מעפולה שמרחיק את המפה רואה שיש נכסים בנתניה.
   ‏docs/regional-pages.md, "המפה לפי המסך". */
const AWAY_CLUSTER_ZOOM = 11;
const AWAY_LIMIT = 600;
const awayLayer = { status:'idle', props:[], markers:[], mode:'' };

/* "מחוץ לשוק" לפי אותו כלל של MarketScope, רק הפוך: בשוק רגיל - עיר שאינה
   ברשימה; בשוק ברירת המחדל - עיר של שוק אחר, ובלי עיר - מחוץ לתיבה. */
function isAwayRow(r, spec){
  if (!spec || !MS) return false;
  if (spec.mode === 'include') return !r.city_id || spec.ids.indexOf(r.city_id) === -1;
  if (!r.city_id) return !(MS._inBox && MS._box && MS._inBox(r, MS._box()));
  return spec.ids.indexOf(r.city_id) !== -1;
}

async function loadAwayProperties(){
  if (awayLayer.status !== 'idle' || !sb) return;
  awayLayer.status = 'loading';
  try {
    const spec = await marketFilterSpec();
    // בלי סינון שוק (המיפוי לא נטען) אין "מחוץ לשוק" - הכול כבר על המפה.
    // ובשוק רגיל שהמיפוי שלו נכשל (‏include עם NO_CITY בלבד) הכול היה "מחוץ",
    // כולל הנכסים של השוק עצמו - אז גם כאן אין מה לצייר.
    const failed = spec && spec.mode === 'include' && spec.ids.length === 1 && spec.ids[0] === MS.NO_CITY;
    if (!spec || failed){ awayLayer.status = 'done'; return; }
    const { data, error } = await sb.from('properties')
      .select(PROPERTY_SELECT)
      .eq('status', 'active')
      .not('lat', 'is', null).not('lng', 'is', null)
      .order('created_at', { ascending:false })
      .limit(AWAY_LIMIT);
    if (error) throw error;
    const here = new Set(mapProperties.map(p => p.id));
    awayLayer.props = (data || []).filter(r => !here.has(r.id) && isAwayRow(r, spec)).map(shapeProperty);
    awayLayer.status = 'done';
    drawAwayLayer();
  } catch(e){
    awayLayer.status = 'idle';   // ניסיון חוזר במחווה הבאה
    console.warn('נכסים מחוץ לשוק לא נטענו למפה:', e);
  }
}

function clearAwayLayer(){
  awayLayer.markers.forEach(m => { if (heroMap) heroMap.removeLayer(m); });
  awayLayer.markers = [];
  awayLayer.mode = '';
}

/* אותם שני מסננים של פיני השוק (‏applyDealFilter): המקרא והאזור שסומן */
function awayVisible(p){ return activeDealKinds.has(dealKind(p)) && inDrawnArea(p); }

function drawAwayLayer(){
  if (!heroMap || awayLayer.status !== 'done' || !awayLayer.props.length) return;
  if (!mapViewIsOpen()){ clearAwayLayer(); return; }
  const mode = heroMap.getZoom() < AWAY_CLUSTER_ZOOM ? 'clusters' : 'pins';
  // אשכולות מצוירים פעם אחת לזום; פינים - רק מה שבתחום התצוגה (עם שוליים),
  // ולכן מחדש בכל תזוזה, אחרת 600 סמנים על מפה של טלפון
  if (mode === 'clusters' && mode === awayLayer.mode) return;
  clearAwayLayer();
  awayLayer.mode = mode;
  if (mode === 'pins'){
    const bounds = heroMap.getBounds().pad(0.5);
    awayLayer.props.forEach(p => {
      if (!awayVisible(p) || !bounds.contains([Number(p.lat), Number(p.lng)])) return;
      const kind = dealKind(p);
      const icon = L.divIcon({ className:'', iconSize:[0,0],
        html:`<div class="map-pin is-away" style="background:${DEAL_COLORS[kind]}">${priceLabel(p)}</div>` });
      // מתחת לפינים של השוק: פין של השוק תמיד גובר על פין דהוי כשהם נחתכים
      const m = L.marker([p.lat, p.lng], { icon, zIndexOffset:-100 });
      m.bindPopup(mapPopupHtml(p, kind));
      m.addTo(heroMap);
      awayLayer.markers.push(m);
    });
    return;
  }
  const groups = new Map();
  awayLayer.props.forEach(p => {
    if (!awayVisible(p)) return;
    const key = p.city || 'אזור אחר';
    const g = groups.get(key) || { n:0, lat:0, lng:0 };
    g.n++; g.lat += Number(p.lat); g.lng += Number(p.lng);
    groups.set(key, g);
  });
  groups.forEach((g, city) => {
    const at = [g.lat / g.n, g.lng / g.n];
    const icon = L.divIcon({ className:'', iconSize:[0,0],
      html:`<div class="map-cluster" role="button" tabindex="0">${escAttr(city)} · ${g.n}</div>` });
    const m = L.marker(at, { icon, keyboard:true, title: city + ': ' + g.n + ' נכסים' });
    m.on('click', ()=>{ markMapUserNav(); heroMap.setView(at, AWAY_CLUSTER_ZOOM + 1, { animate:true }); });
    m.addTo(heroMap);
    awayLayer.markers.push(m);
  });
}

/* נקרא מכל moveend/zoomend. הטעינה הראשונה דורשת מחווה טרייה של הגולש/ת
   (‏markMapUserNav), כדי ש-fitMapToMarkers אחרי חיפוש לא יטען אותה לבד. */
function scheduleAwayLayer(){
  if (!heroMap || !mapViewIsOpen()) return;
  if (awayLayer.status === 'idle'){
    if (Date.now() - mapNavAt > MAP_NAV_WINDOW) return;
    loadAwayProperties();
    return;
  }
  drawAwayLayer();
}

/* המקרא שמתחת למפה הוא גם מסנן: כל סוג עסקה שכבוי כאן — הפינים שלו יורדים
   מהמפה. הסינון הזה חי רק בשכבת התצוגה ולא נוגע ברשימת הנכסים עצמה, ולכן
   הוא לא מתנגש עם החיפוש: חיפוש קובע *אילו* נכסים יש, והמקרא קובע אילו מהם
   מצוירים כרגע. mapMarkers מחזיק תמיד את כולם, ו-applyDealFilter מוסיף
   ומוריד מהמפה בהתאם. */
const MAP_DEAL_KINDS = ['sale','rent','commercial'];
const activeDealKinds = new Set(MAP_DEAL_KINDS);
const visibleMarkers = ()=> Object.values(mapMarkers).filter(m => activeDealKinds.has(m.options.dealKind));

// טעינת הנכסים הראשונית היא אסינכרונית, ולכן משתמש שהספיק ללחוץ "חיפוש"
// לפני שהיא חזרה ראה את תוצאות החיפוש נדרסות שנייה אחר כך ע"י הרשימה
// המלאה — נכסים שאין להם קשר למה שביקש, גם על המפה וגם ברשימה
let searchHasRun = false;

// כמה מהמפה באמת פנוי לפינים: החלק העליון חסום ע"י סרגל החיפוש הצף והחלק
// התחתון ע"י סרגל הפקדים. נמדד מה-DOM ולא מקובע במספרים, כי הגובה משתנה בין
// מובייל לדסקטופ, במצב "הגדל מפה" וכשהכותרת נשברת לשתי שורות.
// הריפוד הוא החסימה בפועל — כמה שסרגל החיפוש וסרגל הפקדים מכסים — בלי
// תקרות מלאכותיות. התקרות שהיו כאן קודם (45%/25%) קיצצו אותו, וכתוצאה מכך
// הפין העליון נחת מתחת לסרגל החיפוש. את הריסון של הזום עושה עכשיו
// fitMapToMarkers עצמו, שלא נותן לריפוד לגנוב יותר מרמת זום אחת.
function visibleMapPadding(){
  const fallback = { top:150, bottom:70, left:0, right:0 };
  if (!heroMap) return fallback;
  const hero = document.getElementById('heroSection');
  // ה-shell ולא ה-card: ההילה המטושטשת של ה-shell גולשת מתחת לכרטיס,
  // ומדידה עד תחתית ה-card בלבד הייתה מניחה פינים בתוכה
  const shell = document.querySelector('.search-shell');
  const bar = document.querySelector('.map-toolbar');
  if (!hero || !shell || !bar) return fallback;
  /* במצב המצומצם (טלפון, ‏.map-peek) שום דבר לא יושב על המפה: הסרגל והרצועה
     נערמים מעליה בזרימה, וסרגל הפקדים מוסתר. מדידה של "עד תחתית סרגל
     החיפוש" הייתה מחזירה כאן חסימה גבוהה מהפס עצמו, וכל הפינים היו נדחסים
     לרצועה של פיקסלים בודדים. */
  if (hero.classList.contains('map-peek')) return { top:12, bottom:12, left:0, right:0 };
  const heroRect = hero.getBoundingClientRect();
  const shellRect = shell.getBoundingClientRect();
  const height = heroMap.getSize().y || heroRect.height;
  const side = horizontalMapPadding(shellRect);
  /* ספירה כפולה שדחפה את המפה למטה: בדסקטופ העמודה יושבת *בצד* המפה,
     וההזזה האופקית כבר מוציאה את הנכסים מתחתיה — אבל הגובה שלה נספר כאן
     שוב כחסימה עליונה (עד תחתית סרגל החיפוש, מאות פיקסלים), ו-fitMapToMarkers
     הוריד את האשכול בחצי ממנו. התוצאה היא מה שנראה בדף: עפולה והפינים
     נמוכים מדי, חלקם מתחת לסרגל הפקדים.

     כשההזזה האופקית פעילה, מה שבאמת חוסם בשטח הפנוי הוא רק כלי הסימון
     שבפינה העליונה שלו — וגם הם רק כשהם מוצגים (דסקטופ, ולא במפה שנפלה). */
  const tools = document.getElementById('mapTools');
  const toolsRect = tools && !tools.hidden && tools.offsetParent ? tools.getBoundingClientRect() : null;
  const top = (side.left || side.right)
    ? (toolsRect ? toolsRect.bottom - heroRect.top + 16 : 0)
    : shellRect.bottom - heroRect.top + 16;
  const bottom = heroRect.bottom - bar.getBoundingClientRect().top + 16;
  // רשת ביטחון בלבד, למקרה קיצון שבו החסימות גבוהות מהמפה עצמה
  const cap = height * 0.8;
  const total = top + bottom;
  const scale = total > cap && total > 0 ? cap / total : 1;
  return {
    top: Math.max(0, Math.round(top * scale)),
    bottom: Math.max(0, Math.round(bottom * scale)),
    ...side,
  };
}

/* אותו שטח פנוי, הפעם כמשתני CSS על קונטיינר המפה.
   ------------------------------------------------------------
   הבועיות שיושבות *על* המפה — הרמז של המחוות (‏assets/map-gestures.js) ושורת
   ההוראות של סימון האזור (‏assets/map-draw.js) — ממרכזות את עצמן בין
   ‎--map-free-start‎ ל-‎--map-free-end‎ ולא בין קצות הקונטיינר. בלי זה הן נחתו
   במרכז המפה, כלומר מתחת לעמודת הכותרת והחיפוש שמכסה את חציה בדסקטופ,
   ונעלמו מהעין בדיוק ברגע שנועדו להסביר משהו.

   שני המודולים גנריים ואינם יודעים דבר על הפריסה של הדף הזה; מה שהם יודעים
   הוא לקרוא ארבעה משתנים, ומי שמכיר את הפריסה — הדף — כותב אותם. בדף בלי
   חסימות (דף הנכס, ה-CRM) הם פשוט לא מוגדרים והמרכוז נשאר כשהיה. */
function syncMapFreeArea(){
  if (!heroMap) return;
  const el = heroMap.getContainer();
  if (!el) return;
  const pad = visibleMapPadding();
  el.style.setProperty('--map-free-start', pad.left + 'px');
  el.style.setProperty('--map-free-end', pad.right + 'px');
  el.style.setProperty('--map-free-top', pad.top + 'px');
  el.style.setProperty('--map-free-bottom', pad.bottom + 'px');
}

/* החסימה האופקית — בדסקטופ בלבד.
   ------------------------------------------------------------
   מ-1024px ומעלה הכותרת וסרגל החיפוש יושבים בעמודה מעל צד אחד של המפה
   (ימין ב-RTL), ומרכז המפה — כלומר מרכז עפולה — נחת בדיוק מתחתיה. הריפוד
   כאן הוא רוחב העמודה, וממנו נגזרת ההזזה שמביאה את העיר אל החצי הפנוי.

   מתחת ל-1024px זה מוחזר אפס בכוונה: בטלפון ובטאבלט העמודה ממורכזת ברוחב
   מלא, אין "צד פנוי" להזיז אליו, והמפה נשארת בדיוק כפי שהייתה.

   הצד נמדד מה-DOM ולא מכיוון הכתיבה: כך גם ‎html[dir=ltr]‎ וגם המצב המפוצל
   (שבו העמודה ממורכזת מעל מפה מצומצמת, ושני הצדדים יוצאים שווים) נופלים
   נכון מאליהם, בלי רשימת מקרים. */
function horizontalMapPadding(shellRect){
  const none = { left:0, right:0 };
  const mapEl = document.getElementById('hero-map');
  if (!mapEl || !heroMap || !window.matchMedia(`(min-width:${MAP_COLUMN_MIN_WIDTH}px)`).matches) return none;
  const mapRect = mapEl.getBoundingClientRect();
  const width = heroMap.getSize().x || mapRect.width;
  if (!width) return none;
  const freeStart = shellRect.left - mapRect.left;   // פנוי משמאל לעמודה
  const freeEnd = mapRect.right - shellRect.right;   // פנוי מימין לעמודה
  // הפרש קטן בין הצדדים = עמודה ממורכזת, ואין כאן צד מוסתר להתחשב בו.
  // הסף השני מוודא שנשאר שטח אמיתי לעבוד בו אחרי ההזזה.
  const MIN_GAP = 120, MIN_FREE = 260;
  const cap = width * 0.7;
  if (freeStart - freeEnd > MIN_GAP && freeStart > MIN_FREE){
    return { left:0, right: Math.min(cap, Math.round(mapRect.right - shellRect.left)) };
  }
  if (freeEnd - freeStart > MIN_GAP && freeEnd > MIN_FREE){
    return { left: Math.min(cap, Math.round(shellRect.right - mapRect.left)), right:0 };
  }
  return none;
}

// ממרכזת את המפה על הפינים המוצגים כרגע בתוך החלק הנראה שלה. נקראת גם אחרי
// הגדלה/הקטנה של המפה, כי החלון הנראה משתנה ואיתו הריפוד הנכון.
const MAP_FIT_MAX_ZOOM = 16;
/* רשת ביטחון (P0-A): נקודה מחוץ לישראל, או רחוקה יותר מ-25 ק"מ מהחציון,
   אינה מושכת את ההתאמה למפת הארץ - אותו כלל כמו במפת ההחלקה (swipe.js) */
function mapFitPoints(points){
  let pts = points.filter(q => q.lat > 29 && q.lat < 33.6 && q.lng > 34 && q.lng < 36);
  if (pts.length > 2){
    const med = k => { const v = pts.map(q => q[k]).sort((a, b)=> a - b); return v[v.length >> 1]; };
    const mLat = med('lat'), mLng = med('lng');
    const near = pts.filter(q => heroMap.distance([mLat, mLng], q) <= 25000);
    if (near.length) pts = near;
  }
  return pts;
}

/* בלי אזור, שכונה, צורה מסומנת או חיפוש חופשי - אין "תוצאות" להתאים אליהן,
   והמפה נפתחת על העיר ולא על כל הנכסים (‏P0-A, גם בלי הדגל) */
function mapNoSelection(){
  if (mapDraw && mapDraw.hasShape && mapDraw.hasShape()) return false;
  if (hoodState.selected.size) return false;
  if (searchState.freeText) return false;
  const st = sentence && sentence.state ? sentence.state() : null;
  return !st || ((!st.area || st.area === 'all') && !st.city);
}

/* התצוגה של המפה הפתוחה, לכל מקור (גלולה, תפריט, כפתור צף, כותרת התוצאות,
   מפת השכונות): מרכז העיר בזום אחד קרוב יותר מזום העיר, או התאמה לתוצאות */
function mapInitialView(){
  if (!heroMap) return;
  // התאמה מונפשת מהטעינה (‏fitMapToMarkers, ‏animate:true) שעוד רצה הייתה נגמרת אחרי ה-setView ודורסת אותו
  heroMap.stop();
  if (heroMap._animatingZoom){ heroMap.once('zoomend', mapInitialView); return; }
  if (!mapNoSelection()){ fitMapToMarkers(); return; }
  const z = CITY_ZOOM + 1;
  // בטלפון הריפוד של visibleMapPadding הוא של המפה הסגורה ודוחף את העיר לראש המסך
  const narrow = window.innerWidth < MAP_COLUMN_MIN_WIDTH;
  heroMap.setView(narrow ? CityCtx.center() : cityViewCenter(z), z, { animate:false });
}
function fitMapToMarkers(){
  if (!heroMap) return;
  const points = mapFitPoints(visibleMarkers().map(m => m.getLatLng()));
  // סימון השכונה הנבחרת נספר כחלק ממה שצריך להיכנס לתצוגה: בלעדיו הוא היה
  // נחתך כשהנכסים מרוכזים בפינה אחת שלו, ובשכונה שהחיפוש לא החזיר בה כלום
  // לא היה למפה בכלל לאן לעוף
  const hoodBounds = hoodShapes.length
    ? hoodShapes.reduce((acc, s)=> acc ? acc.extend(s.getBounds()) : L.latLngBounds(s.getBounds()), null)
    : null;
  if (!points.length && !hoodBounds) return;
  try {
    const pad = visibleMapPadding();
    const bounds = points.length
      ? (hoodBounds ? L.latLngBounds(points).extend(hoodBounds) : L.latLngBounds(points))
      : hoodBounds;

    // fitBounds רגיל היה מרחיק את הזום עד שכל הגבולות נכנסים לחלון הפנוי
    // בין סרגל החיפוש לסרגל הפקדים — ובמפה נמוכה זה אומר שאשכול נכסים של
    // 1.5 ק"מ בעפולה נדחס לכתם אחד שכל תוויות המחיר בו נערמות. הכלל כאן:
    // החסימות מותר להן לעלות רמת זום אחת לכל היותר. גבולות שבאמת רחבים
    // (חיפוש על פני כל העמק) עדיין מתרחקים כרגיל, אבל אשכול צפוף נשאר קריא
    // וגולש קלות אל מתחת לסרגלים במקום להתכווץ.
    const withChrome = heroMap.getBoundsZoom(bounds, false, L.point(48 + pad.left + pad.right, pad.top + pad.bottom));
    const withoutChrome = heroMap.getBoundsZoom(bounds, false, L.point(48, 48));
    const zoom = Math.min(MAP_FIT_MAX_ZOOM, Math.max(withChrome, withoutChrome - 1));

    // מרכוז על מרכז החלון הפנוי ולא על מרכז הקונטיינר, אחרת האשכול יושב
    // גבוה מדי ונחתך ע"י סרגל החיפוש — ובדסקטופ גם נבלע מתחת לעמודת
    // הכותרת והחיפוש שבצד (ראו horizontalMapPadding)
    const center = heroMap.project(bounds.getCenter(), zoom)
      .subtract([(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2]);
    heroMap.setView(heroMap.unproject(center, zoom), zoom, { animate:true });
  } catch(e){ /* גבולות לא תקינים — משאירים את התצוגה הנוכחית */ }
}

/* תוויות מחיר שנחתכות זו בזו יורדות לנקודה קטנה (.is-dot), והמחיר נשאר
   זמין בלחיצה. סדר העדיפויות קובע מי נשאר עם תווית מלאה: קודם נכסים
   מקודמים, ואחריהם המחיר הגבוה — כלומר מה שנשאר קריא הוא גם מה שהכי
   שווה להציג. נקרא מחדש בכל שינוי זום, כי מה שנחתך בזום 14 מתפרש יפה
   בזום 16. */
function relayoutMapPins(){
  if (!heroMap) return;
  const items = Object.values(mapMarkers)
    .map(m => ({ m, pin: m.getElement() && m.getElement().querySelector('.map-pin') }))
    .filter(x => x.pin);
  items.sort((a, b) => b.m.options.pinRank - a.m.options.pinRank);

  const placed = [];
  items.forEach(({ m, pin })=>{
    pin.classList.remove('is-dot');
    const pt = heroMap.latLngToContainerPoint(m.getLatLng());
    // התווית ממורכזת על הנקודה (ראו .map-pin ב-CSS), ולכן חצי רוחב/גובה לכל צד
    const halfW = pin.offsetWidth / 2 + 3;
    const halfH = pin.offsetHeight / 2 + 3;
    const box = { l:pt.x - halfW, r:pt.x + halfW, t:pt.y - halfH, b:pt.y + halfH };
    const collides = placed.some(o => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t);
    if (collides) pin.classList.add('is-dot');
    else placed.push(box);
  });
}

/* שלוש קטגוריות עסקה = שלושה צבעי פין. מסחרי גובר על deal_type בכוונה:
   "חנות להשכרה" היא קודם כל נכס מסחרי, וזה מה שמבדיל אותה במבט על המפה
   מדירה להשכרה. אותם שלושה צבעים חוזרים במקרא שמתחת למפה, בתגיות שבשורות
   התוצאות ובבורר סוג העסקה בסרגל החיפוש. */
function dealKind(p){
  return p.category === 'commercial' ? 'commercial' : (p.deal_type === 'rent' ? 'rent' : 'sale');
}
const DEAL_COLORS = {
  sale:      'var(--deal-sale)',
  rent:      'var(--deal-rent)',
  commercial:'var(--deal-commercial)',
};
const DEAL_LABELS = { sale:'מכירה', rent:'השכרה', commercial:'מסחרי' };

// כתובת להצגה: מה שהכי ספציפי שקיים על הנכס, ובלית ברירה שם העיר
function locationLabel(p){
  return p.address || p.street || p.neighborhood_name || p.city || marketText('עפולה והעמק', m => m.label);
}

/* בלון המידע של הפין. הבלון כולו <a> לדף הנכס: קודם הוא היה טקסט מת, ולחיצה
   עליו לא הובילה לשום מקום — הדרך היחידה להגיע לנכס מהמפה הייתה לאתר אותו
   שוב ברשימה שמתחת. התמונה מוצגת רק כשיש כזו, ומידותיה קבועות ב-CSS כדי
   שהיא לא תמתח את הבלון (ראו .map-pop). */
function mapPopupHtml(p, kind){
  const img = p.images && p.images[0];
  const meta = [locationLabel(p), p.agency_name].filter(Boolean).join(' · ');
  // בלי תמונה מוצג לוגו המשרד באותה מסגרת (object-fit:contain כדי שהלוגו לא
  // ייחתך) — כך הבלון שומר על אותו מבנה גם למודעה שהתמונות שלה עוד לא הועלו.
  const logo = !img && p.agency_logo ? p.agency_logo : '';
  return `<a class="map-pop" href="/property?id=${encodeURIComponent(p.id)}">` +
    (img ? `<img class="map-pop-thumb" src="${escAttr(cardImgUrl(img, 400))}" alt="${escAttr(typeof ListingMedia !== 'undefined' ? ListingMedia.alt(p) : '')}" width="400" height="250" loading="lazy" data-full="${escAttr(img)}" onerror="if(!this.dataset.tried&&this.dataset.full){this.dataset.tried='1';this.src=this.dataset.full;return}if(!v10ImgFail(this,'map-pop-thumb'))this.remove()">` : '') +
    (logo ? `<img class="map-pop-thumb is-logo" src="${escAttr(logo)}" alt="" loading="lazy" onerror="if(!v10ImgFail(this,'map-pop-thumb'))this.remove()">` : '') +
    (!img && !logo && v10On() ? v10ImgFb('map-pop-thumb is-inline') : '') +
    `<span class="map-pop-body">` +
      `<span class="map-pop-title">${escAttr(p.title)}</span>` +
      `<span class="map-pop-price"><i class="map-pop-dot" style="background:${DEAL_COLORS[kind]}"></i>` +
        `${DEAL_LABELS[kind]} · ${priceLabel(p)}</span>` +
      `<span class="map-pop-meta">${escAttr(meta)}</span>` +
      // הסימן על המפה אומר "יש כאן משהו"; הבלון הוא המקום שבו נאמר מה —
      // ההבטחה עצמה ומתי היא נגמרת
      (OpenHouse.live(p)
        // ‏align-self: ‎.map-pop-body‎ הוא עמודת flex, ותגית שנמתחת לכל
        // רוחב הבלון נראית כרצועה ולא כתגית
        ? `<span class="oh-chip" style="margin-top:5px;align-self:flex-start">${OpenHouse.NO_FEE} · ${OpenHouse.endLabel(p)}</span>`
        : '') +
      // פין משוער (אזור תעשייה, חלקה גדולה): הבלון אומר שהנקודה אינה הכתובת
      (window.ApproxLocation && ApproxLocation.isApprox(p)
        ? `<span style="margin-top:5px;align-self:flex-start">${ApproxLocation.badgeHtml(p)}</span>`
        : '') +
      `<span class="map-pop-cta">לצפייה בנכס ←</span>` +
    `</span></a>`;
}

// המפה תמיד משקפת בדיוק את מה שמוצג ברשימת הנכסים למטה בעמוד — הפונקציה
// הזו נקראת מתוך renderPropertyGrid() עצמה (לא רק מהטעינה הראשונית), כך
// ש-runSearch() מסנכרן אליה אוטומטית בלי צורך לזכור לעדכן את המפה בנפרד
// בכל מקום שמרנדר את הרשימה.
function renderMap(properties){
  Object.values(mapMarkers).forEach(m => heroMap && heroMap.removeLayer(m));
  Object.keys(mapMarkers).forEach(id => delete mapMarkers[id]);
  // הרשימה שמזינה את הפינים היא גם זו שמזינה את הפאנל המפוצל, שמצמצם אותה
  // לתחום הנראה של המפה. נשמרת כאן ולא נטענת מחדש, כדי ששתי התצוגות לא
  // יוכלו להיפרד זו מזו.
  mapProperties = properties.slice();

  if (heroMap){
    properties.forEach((p) => {
      if (!p.lat || !p.lng) return;
      // צבע הפין לפי סוג העסקה — מכירה/השכרה/מסחרי, בדיוק כמו במקרא שמתחת
      // למפה ובבורר סוג העסקה בסרגל החיפוש, כדי לזהות סוג נכס במבט חטוף
      // בלי לפתוח פופאפ
      const kind = dealKind(p);
      /* הילה פועמת סביב פין של נכס מקודם, ורק שלו. פעימה על כל פין הייתה
         הופכת מפה עם ארבעים נכסים לשדה מהבהב שאי אפשר לקרוא בו כלום —
         תנועה מסמנת משהו רק כשהיא נדירה. */
      const promoted = isPromoted(p);
      /* נכס ביריד הבתים הפתוחים מקבל את הסימן שלו *מעל* תווית המחיר, ולא
         במקומה: המחיר הוא עדיין מה שסורקים על המפה, והסימן הוא מה שאומר
         שאין עליו עמלת תיווך. המסגרת האדומה סביב התווית היא מה שמחזיק את
         הקשר בין השניים כשהן נחתכות (‏relayoutMapPins מקטין תוויות
         שמתנגשות לנקודה, והסימן נשאר). */
      const openHouse = OpenHouse.live(p);
      const approx = !!(window.ApproxLocation && ApproxLocation.isApprox(p));
      const icon = L.divIcon({
        className:'',
        html:(promoted ? '<span class="map-pin-halo" aria-hidden="true"></span>' : '') +
             (openHouse ? OpenHouse.mapPinHtml(p) : '') +
             `<div class="map-pin${openHouse ? ' is-openhouse' : ''}${approx ? ' is-approx' : ''}" style="background:${DEAL_COLORS[kind]}"` +
             (approx ? ` title="${escAttr(ApproxLocation.label(p))}"` : '') + `>${priceLabel(p)}</div>`,
        iconSize:[0,0]
      });
      // pinRank מכריע מי שומר על תווית מלאה כשפינים נחתכים (relayoutMapPins):
      // נכס מקודם תמיד גובר, אחריו נכס ביריד (הסימן שלו כבר תופס את המקום
      // שמעל התווית, ותווית שנחתכת לנקודה מתחתיו נראית כתקלה), ובין השאר
      // מנצח המחיר הגבוה
      const m = L.marker([p.lat, p.lng], {
        icon,
        dealKind: kind,
        pinRank: (isPromoted(p) ? 1e12 : 0) + (openHouse ? 5e11 : 0) + (Number(p.price) || 0),
      });
      m.bindPopup(mapPopupHtml(p, kind));
      // לחיצה על פין מדגישה וגוללת אל השורה שלו בפאנל המפוצל — הכיוון השני
      // של הקישור שריחוף על שורה יוצר (ראו hotSplitRow)
      m.on('popupopen', ()=> revealSplitRow(p.id));
      m.on('popupclose', ()=> hotSplitRow(p.id, false));
      mapMarkers[p.id] = m;
    });
  }
  // מצב מבלבל: חיפוש החזיר נכסים, אבל כולם מסוג עסקה שכבוי במקרא — המפה
  // הייתה נראית ריקה כאילו החיפוש נכשל. רשימה חדשה שאין לה ולו פין אחד
  // להציג פותחת מחדש את המסנן.
  if (Object.keys(mapMarkers).length && !visibleMarkers().length) resetDealFilter();
  // ההוספה בפועל למפה נעשית כאן ולא ב-forEach: כך מסנן המקרא נאכף גם על
  // רשימה חדשה, ולא רק על לחיצה על המקרא עצמו
  applyDealFilter({ fit:true });
}

function syncLegendButtons(){
  document.querySelectorAll('.map-legend button').forEach(b =>
    b.setAttribute('aria-pressed', String(activeDealKinds.has(b.dataset.dealKind))));
}

function resetDealFilter(){
  MAP_DEAL_KINDS.forEach(k => activeDealKinds.add(k));
  syncLegendButtons();
}

/* מוסיף ומוריד פינים מהמפה לפי מצב המקרא. fit רק כשהתצוגה באמת השתנתה
   (רשימה חדשה או לחיצה על המקרא) — הפונקציה נקראת גם ממקומות שרק צריכים
   לרענן את המונה. */
function applyDealFilter({ fit = false } = {}){
  if (heroMap){
    Object.values(mapMarkers).forEach(m => {
      // שני מסננים על אותו פין: המקרא (סוג העסקה) והאזור שסומן. שניהם
      // חיים בשכבת התצוגה בלבד ואינם נוגעים ברשימת הנכסים עצמה.
      const at = m.getLatLng();
      const on = activeDealKinds.has(m.options.dealKind) && inDrawnArea({ lat:at.lat, lng:at.lng });
      if (on && !heroMap.hasLayer(m)) m.addTo(heroMap);
      else if (!on && heroMap.hasLayer(m)) heroMap.removeLayer(m);
    });
    if (fit) fitMapToMarkers();
    relayoutMapPins();
    // גם הפינים שמחוץ לשוק מכבדים את המקרא ואת האזור שסומן
    awayLayer.mode = '';
    drawAwayLayer();
  }
  updateLegendCounts();
  // המפה הפתוחה: "סינון" שבה מחיל חיפוש חדש, והשורה העליונה משקפת אותו (P0-B)
  const openSummary = mapViewIsOpen() && document.getElementById('mapOpenSummary');
  if (openSummary) openSummary.textContent = mapOpenSummaryText();
  // המקרא מסתיר פינים, והפאנל המפוצל מציג רק את מה שמצויר על המפה — ולכן
  // כיבוי "השכרה" חייב להוריד את אותם נכסים גם מהרשימה שלצדה
  updateSplitPanel();
}

/* המונה שבסוגריים לצד כל סוג עסקה במקרא. הוא סופר תמיד את כל הפינים מאותו
   סוג ברשימה הנוכחית — גם כשהסוג כבוי — כי זו בדיוק המשמעות של הכפתור:
   "יש כאן N נכסים כאלה, לחצו כדי להסתיר/להציג אותם". */
function updateLegendCounts(){
  /* עם החיפוש במשפט המקרא הוא בורר ולא מסנן תצוגה: "מכירה (25)" הוא כמה
     נכסים יהיו אם המשפט יעבור ל"לקנות", כששאר המשפט נשאר כמו שהוא. */
  if (sentence && sentence.loaded()){
    const st = sentence.state();
    const t = sentence.Core.typeDef(st.type);
    const counts = {
      sale: sentence.count({ deal:'sale', type: t.commercial ? 'any' : st.type }),
      rent: sentence.count({ deal:'rent', type: t.commercial ? 'any' : st.type }),
      commercial: sentence.count({ type:'commercial' }),
    };
    document.querySelectorAll('[data-legend-count]').forEach(el => {
      el.textContent = `(${counts[el.dataset.legendCount] || 0})`;
    });
    document.querySelectorAll('.map-legend button').forEach(b => {
      const k = b.dataset.dealKind;
      const on = k === 'commercial' ? !!t.commercial : (!t.commercial && st.deal === k);
      b.setAttribute('aria-pressed', String(on));
    });
    return;
  }
  const counts = Object.fromEntries(MAP_DEAL_KINDS.map(k => [k, 0]));
  Object.values(mapMarkers).forEach(m => { counts[m.options.dealKind]++; });
  document.querySelectorAll('[data-legend-count]').forEach(el => {
    el.textContent = `(${counts[el.dataset.legendCount] || 0})`;
  });
}

document.querySelectorAll('.map-legend button').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const kind = btn.dataset.dealKind;
    // ‏"מכירה"/"השכרה" במקרא מחליפים את העסקה במשפט, ו"מסחרי" את סוג הנכס
    if (sentence && sentence.loaded()){
      // לחיצה על הבחירה הנוכחית מבטלת אותה - חזרה ל"לקנות או לשכור" / "נכס"
      const pressed = btn.getAttribute('aria-pressed') === 'true';
      if (kind === 'commercial') sentence.setType(pressed ? 'any' : 'commercial');
      else sentence.setDeal(pressed ? null : kind);
      return;
    }
    if (activeDealKinds.has(kind)) activeDealKinds.delete(kind);
    else activeDealKinds.add(kind);
    syncLegendButtons();
    applyDealFilter({ fit:true });
  });
});


function dealBadge(p){ return DEAL_LABELS[dealKind(p)]; }

/* מירכוז המפה חזרה לעפולה. פעולה של תצוגה בלבד: היא לא נוגעת ברשימת
   הנכסים, בפילטרים או בשורת החיפוש — מי שחיפש "3 חדרים להשכרה" ולחץ כאן
   מקבל את אותן תוצאות בדיוק, רק ממורכזות מחדש על העיר. */
function recenterHeroMap(){
  if (!heroMap) return;
  heroMap.closePopup();
  // אותה תצוגה בדיוק שאיתה הדף נפתח, כולל ההזזה אל הצד הפנוי בדסקטופ:
  // כפתור שמחזיר את העיר אל מתחת לעמודת הכותרת הוא לא "מירכוז"
  const center = cityViewCenter(CITY_ZOOM);
  if (heroMap.flyTo) heroMap.flyTo(center, CITY_ZOOM, { duration:.7 });
  else heroMap.setView(center, CITY_ZOOM, { animate:true });
}
const mapRecenterBtn = document.getElementById('mapRecenterBtn');
if (mapRecenterBtn) mapRecenterBtn.addEventListener('click', recenterHeroMap);

const mapExpandBtn = document.getElementById('mapExpandBtn');

/* הגדלה/הקטנה של המפה במקום אחד. היא נקראת משלושה מקומות — הכפתור עצמו,
   פתיחת המפה מהמצב המצומצם ("חיפוש במפה"), וכפתור הסגירה — ולכן התווית,
   ה-aria וה-invalidateSize אינם יכולים לשבת בתוך מאזין הכפתור. */
function setMapExpanded(on){
  const hero = document.getElementById('heroSection');
  if (!hero) return;
  const expanded = !!on;
  if (hero.classList.contains('map-expanded') === expanded) return;
  hero.classList.toggle('map-expanded', expanded);
  if (mapExpandBtn){
    // רק התווית מתחלפת — האייקון (חיצי הפינות) נשאר, ולכן אסור להחליף כאן
    // את כל תוכן הכפתור כמו קודם
    const label = mapExpandBtn.querySelector('.map-expand-label');
    if (label) label.textContent = expanded ? 'הקטן' : 'הגדל';
    mapExpandBtn.setAttribute('aria-label', expanded ? 'הקטנת המפה' : 'הגדלת המפה');
    mapExpandBtn.setAttribute('aria-expanded', String(expanded));
  }
  // גובה ה-hero (ואיתו המפה שממלאת אותו) משתנה ע"י מעבר קלאס עם transition;
  // Leaflet לא מזהה שינוי גודל של ה-container לבד, ובלי invalidateSize()
  // האריחים נשארים חתוכים בגודל הישן עד לפעולת משתמש נוספת (כמו גרירה)
  if (heroMap) setTimeout(()=>{ heroMap.invalidateSize({ pan:false }); if (!mapNoSelection()) fitMapToMarkers(); }, 320);
}

if (mapExpandBtn){
  mapExpandBtn.addEventListener('click', ()=>{
    const hero = document.getElementById('heroSection');
    if (hero.classList.contains('map-expanded')){
      /* "הקטן" מחזיר למצב שאיתו הדף נטען, ולא לגובה ביניים. בדסקטופ אלה
         אותם שני דברים — שם מצב הטעינה הוא ה-hero הרגיל. בטלפון מצב
         הטעינה הוא הפס המצומצם (‏.map-peek), ובלי התנאי הזה "הקטן" היה
         עוצר בגובה מסך מלא שאיש לא ביקש, ודורש לחיצה שנייה על "סגירת
         המפה" כדי לחזור למקום שממנו יצאנו. */
      if (hero.classList.contains('can-peek')) setMapPeek(true);
      else setMapExpanded(false);
      return;
    }
    setMapExpanded(true);
  });
}

/* ============================================================
   תצוגה מפוצלת: מפה לצד רשימה (דסקטופ)
   ------------------------------------------------------------
   חצי מסך מפה וחצי רשימת נכסים שמתעדכנת בזמן אמת בגרירה ובזום. הרעיון:
   הזזת המפה היא עצמה פעולת חיפוש — הרשימה עונה תמיד על "מה יש כאן, במקום
   שאני מסתכל עליו עכשיו", ולא על "מה החזירה השאילתה האחרונה".
   הרשימה נגזרת מ-mapProperties (הנכסים שמהם נבנו הפינים) ומצטמצמת לתחום
   הנראה, ולכן היא לא יכולה להיפרד מהמפה שלצדה גם אחרי חיפוש חדש.
   ============================================================ */
const SPLIT_MIN_WIDTH = 1024;   // חייב להתאים ל-@media בגיליון הסגנונות
const SPLIT_MAX_ROWS = 60;      // מעבר לזה הגלילה ארוכה מלהיות שימושית

/* מסך רחב מספיק לשתי עמודות — *ומפה שנטענה*. בלי תנאי המפה, העדפה שנשמרה
   מביקור קודם הייתה פותחת פאנל "נכסים בתחום המפה" ריק לצד מפה שלא עלתה
   (‏Leaflet חסום/נכשל), כי אין תחום נראה לסנן לפיו. */
const splitSupported = ()=> !!heroMap && mapViewIsOpen() && window.matchMedia(`(min-width:${SPLIT_MIN_WIDTH}px)`).matches;

/* המפה פתוחה (‏.map-open, ‏openMapView). מאז שהמפה יצאה מה-hero היא מוצגת רק
   כך, ולכן גם התצוגה המפוצלת - שלא נדלקת עוד מעצמה אחרי חיפוש - חיה רק
   בתוכה. ובצרים מ-1024px: ‏#splitRows הוא רצועה אופקית בתחתית המפה. */
function mapViewIsOpen(){ return !!document.getElementById('heroSection')?.classList.contains('map-open'); }
function mapStripOn(){ return !!heroMap && mapViewIsOpen() && !window.matchMedia(`(min-width:${SPLIT_MIN_WIDTH}px)`).matches; }

let splitOn = false;
// האם הגולש/ת כבר הביע/ה העדפה. בלי ההבחנה הזו אי אפשר להבדיל בין "כיבה
// במפורש" לבין "עוד לא נתקל בזה" — ורק במקרה השני מותר לפתוח אוטומטית
// אחרי החיפוש הראשון.
let splitPrefSet = false;
try {
  const stored = localStorage.getItem('shuk_split_view');
  splitPrefSet = stored !== null;
  splitOn = stored === '1';
} catch(e){ /* מצב פרטי/חסום */ }

function setSplitView(on, { remember = true } = {}){
  splitOn = !!on;
  const hero = document.getElementById('heroSection');
  const btn = document.getElementById('splitToggleBtn');
  if (hero) hero.classList.toggle('split-on', splitOn);
  if (btn){
    btn.setAttribute('aria-pressed', String(splitOn));
    btn.setAttribute('aria-label', splitOn ? 'סגירת הרשימה והצגת המפה בלבד' : 'הצגת רשימת הנכסים לצד המפה');
    const label = btn.querySelector('.split-toggle-label');
    if (label) label.textContent = splitOn ? 'מפה בלבד' : 'מפה + רשימה';
  }
  if (remember){
    splitPrefSet = true;
    try { localStorage.setItem('shuk_split_view', splitOn ? '1' : '0'); } catch(e){ /* מצב פרטי/חסום */ }
  }
  // רוחב הקונטיינר של המפה משתנה במעבר, ו-Leaflet לא מזהה שינוי גודל בעצמו:
  // בלי invalidateSize האריחים נשארים חתוכים ברוחב הישן. ההמתנה היא לאורך
  // מעבר הגובה של ה-hero (‎transition:height .3s‎), כמו בכפתור ההגדלה.
  // בלי בחירה נשאר המרכז: ה-setView של העיר (‏mapInitialView, ‏60ms) רץ לפני הטיימר הזה ונדרס בו
  if (heroMap) setTimeout(()=>{ heroMap.invalidateSize({ pan:false }); if (!mapNoSelection()) fitMapToMarkers(); updateSplitPanel(); }, 320);
  else updateSplitPanel();
}

/* הנכסים שנמצאים כרגע בתוך התחום הנראה של המפה, בסדר המקורי של הרשימה
   (מקודמים ואז החדשים). מסנן המקרא נאכף גם כאן: סוג עסקה שכבוי לא מצויר
   על המפה, ולכן אסור לו להופיע ברשימה שלצדה. */
function propertiesInView(){
  if (!heroMap) return [];
  let bounds;
  try { bounds = heroMap.getBounds(); } catch(e){ return []; }
  return mapProperties.filter(p =>
    p.lat && p.lng &&
    activeDealKinds.has(dealKind(p)) &&
    inDrawnArea(p) &&
    bounds.contains([Number(p.lat), Number(p.lng)]));
}

/* הנכסים שבתוך האזור שסומן, בלי קשר לתחום התצוגה. זו הרשימה שהמונה שעל
   המפה מציג ושכפתור "הצגת התוצאות" שולח לרשימה — הסימון הוא חיפוש שנשאר
   נכון גם כשגוררים את המפה הצידה, בשונה מתחום התצוגה שהוא ההפך מזה. */
function propertiesInDrawnArea(){
  if (!mapDraw || !mapDraw.hasShape()) return [];
  return mapProperties.filter(p =>
    p.lat && p.lng && activeDealKinds.has(dealKind(p)) && inDrawnArea(p));
}

function splitRowFor(id){
  const rows = document.getElementById('splitRows');
  if (!rows) return null;
  return Array.from(rows.children).find(el => el.dataset && el.dataset.propId === String(id)) || null;
}

/* הדגשה דו-כיוונית בין שורה לפין — הקישור הזה הוא כל מה שהופך שתי עמודות
   נפרדות לתצוגה אחת. המזהה המודגש נשמר ב-hotSplitId כדי שתמיד יהיה אפשר
   לכבות אותו, גם כשהשורה עצמה כבר לא קיימת. */
let hotSplitId = null;
function hotSplitRow(id, on){
  const marker = mapMarkers[id];
  if (marker){
    const el = marker.getElement();
    const pin = el && el.querySelector('.map-pin');
    if (pin) pin.classList.toggle('is-hot', !!on);
    // הרמה מעל הפינים השכנים כל עוד ההדגשה פעילה; באשכול צפוף הפין המודגש
    // היה מוסתר מתחת לשכניו
    if (marker.setZIndexOffset) marker.setZIndexOffset(on ? 1000 : 0);
  }
  const row = splitRowFor(id);
  if (row) row.classList.toggle('is-hot', !!on);
  if (on) hotSplitId = id;
  else if (hotSplitId === id) hotSplitId = null;
}

// לחיצה על פין → גלילה אל השורה שלו בפאנל והדגשתה
function revealSplitRow(id){
  const strip = mapStripOn();
  if (!strip && (!splitOn || !splitSupported())) return;
  if (hotSplitId && hotSplitId !== id) hotSplitRow(hotSplitId, false);
  const row = splitRowFor(id);
  if (!row) return;
  hotSplitRow(id, true);
  // block:'nearest' — גלילה בתוך הפאנל בלבד, בלי לגרור איתה את העמוד.
  // ברצועה של הנייד הכרטיס נגלל למרכז (‏inline:'center')
  row.scrollIntoView({ behavior:'smooth', block:'nearest', inline: strip ? 'center' : 'nearest' });
}

function updateSplitPanel(){
  const rows = document.getElementById('splitRows');
  const countEl = document.getElementById('splitCount');
  const note = document.getElementById('splitNote');
  if (!rows) return;
  // כשהתצוגה כבויה אין מה לצייר; ההדלקה קוראת לפונקציה הזו בעצמה.
  // הרצועה של הנייד (המפה הפתוחה מתחת ל-1024px) היא אותה רשימה בדיוק.
  const strip = mapStripOn();
  if (!strip && (!splitOn || !splitSupported())) return;

  const inView = propertiesInView();
  const shown = inView.slice(0, SPLIT_MAX_ROWS);
  // שורה שנמחקת תוך כדי ריחוף לא מפעילה mouseleave, והפין שלה היה נשאר
  // מודגש ומורם לנצח. חריג אחד: פין שהבלון שלו פתוח - הבלון מזיז את המפה
  // (‏autoPan → moveend → כאן), והבחירה צריכה לשרוד את הציור מחדש.
  const keepHot = hotSplitId && mapMarkers[hotSplitId]?.isPopupOpen?.() ? hotSplitId : null;
  if (hotSplitId) hotSplitRow(hotSplitId, false);

  if (countEl){
    countEl.textContent = inView.length
      ? (inView.length === 1 ? 'נכס אחד בתחום התצוגה' : `${inView.length} נכסים בתחום התצוגה`)
      : 'אין נכסים בתחום התצוגה';
  }

  rows.innerHTML = '';
  if (!shown.length){
    rows.innerHTML = '<div class="sr-empty">אין נכסים בתחום התצוגה הנוכחי. הזיזו את המפה או התרחקו כדי לראות עוד.</div>';
  } else {
    shown.forEach((p, i)=>{
      const row = buildSearchRow(p, i);
      row.addEventListener('mouseenter', ()=> hotSplitRow(p.id, true));
      row.addEventListener('mouseleave', ()=> hotSplitRow(p.id, false));
      // הפוקוס על הקישור שבתוך השורה (‏A-SEO-2), ולכן focusin/focusout
      row.addEventListener('focusin', ()=> hotSplitRow(p.id, true));
      row.addEventListener('focusout', ()=> hotSplitRow(p.id, false));
      rows.appendChild(row);
    });
  }
  // בכרטיס האחרון: גבריאלה תעדכן על נכס חדש באזור (‏renderGabrielaCta)
  const gabRow = gabrielaSplitRow();
  if (gabRow) rows.appendChild(gabRow);
  // התוכן התחלף — גלילה שנשארה מהתצוגה הקודמת הייתה נוחתת באמצע רשימה אחרת
  rows.scrollTop = 0;
  rows.scrollLeft = 0;
  if (keepHot && splitRowFor(keepHot)) revealSplitRow(keepHot);

  if (note){
    const overflow = inView.length - shown.length;
    note.hidden = overflow <= 0;
    if (overflow > 0) note.textContent = `מוצגים ${shown.length} מתוך ${inView.length} - התקרבו במפה כדי לצמצם`;
  }
}

/* ============================================================
   הזזת המפה היא חיפוש — והרשימה שלה יושבת מיד מתחת למפה
   ------------------------------------------------------------
   עד כה "תחום המפה מסנן את הרשימה" היה קיים בתצוגה המפוצלת בלבד, כלומר
   מ-1024px ומעלה ורק למי שהדליק/ה אותה. בטלפון — ששם רוב הגולשים — גלגלת
   או שתי אצבעות הזיזו את הפינים ולא שינו שום רשימה, והרשימה היחידה שהייתה
   על המסך הייתה תיבת הנכסים שישבה אז **אחרי** הבאנרים (המבזק, רצועת
   ההדמיות, באנר היריד). כלומר מי שצמצם/ה את המפה לרחוב אחד לא ראה/תה את
   התוצאה בלי לגלול דרך שלושה באנרים — ובפועל פשוט לא ראה/תה אותה. (היום
   התיבה יושבת מיד מתחת למבזק, אבל היא עדיין הוויטרינה ולא התוצאה.)

   ‏#searchResults היא הסקציה היחידה בדף שיושבת בין ה-hero לבאנרים, ולכן
   זו הסקציה שמתמלאת כאן. הרשימה נגזרת מ-mapProperties — מה שהמפה מציגה
   כרגע — ולכן גרירה *אחרי* חיפוש מצמצמת בתוך תוצאות החיפוש ולא מבטלת אותן.

   הכניסה למצב הזה היא מחווה על המפה בלבד (‏mapViewOn), ולא כל moveend:
   ‏fitMapToMarkers, מירכוז והגדלה מזיזים את המפה בעצמם, וכל אחד מהם היה
   הופך רשימת תוצאות טרייה ל"תחום המפה" מבלי שאיש נגע בה. ‏renderPropertyGrid
   מכבה את המצב מאותה סיבה: רשימה חדשה מתחילה מהרשימה, לא מהמסגרת.
   ============================================================ */
// ‏mapViewOn, mapViewTimer ו-mapNavAt מוצהרים למעלה, לצד heroMap — שם גם
// ההסבר למה.

// המחווה, ולא התזוזה: ‏Leaflet יורה moveend גם על תזוזות שהקוד יזם, ולכן
// נקודת האמת היא האירוע שהגיע מהאצבע/העכבר על גוף המפה.
function markMapUserNav(){ mapNavAt = Date.now(); }

/* כמה זמן אחרי המחווה עוד נחשב ה-moveend שלה. גרירה וצביטה יורות אותו
   כמעט מיד; החלון הרחב מכסה זום עם אנימציה. */
const MAP_NAV_WINDOW = 1500;

/* ‏moveend נורה פעם אחת בסוף גרירה, אבל זום גלגלת יורה סדרה שלמה — ובלי
   ההשהיה הקצרה הזו כל נקישת גלגלת מציירת עשרות שורות מחדש.

   הכניסה למצב דורשת מחווה טרייה; היציאה ממנו היא renderPropertyGrid בלבד.
   מרגע שנכנסנו, כל תזוזה מעדכנת — גם הגדלת המפה וגם מירכוז — כי במצב הזה
   הרשימה *אמורה* לעקוב אחרי המפה. */
function scheduleMapViewRows(){
  if (!mapViewOn){
    if (Date.now() - mapNavAt > MAP_NAV_WINDOW) return;
    mapViewOn = true;
  }
  clearTimeout(mapViewTimer);
  mapViewTimer = setTimeout(updateMapViewRows, 160);
}

function updateMapViewRows(){
  if (!mapViewOn || !heroMap) return;
  renderSearchRows(propertiesInView(), true, { mapView:true });
}

/* יציאה מהמצב בלי לגעת ברשימה — מי שקורא לזה מצייר בעצמו מה שיבוא במקומה.
   ‏mapNavAt מתאפס גם הוא: בלעדיו מחווה שקדמה לחיפוש בשנייה האחרונה הייתה
   מדליקה את המצב מחדש דרך ה-moveend של fitMapToMarkers. */
function exitMapViewRows(){
  mapViewOn = false;
  mapNavAt = 0;
  clearTimeout(mapViewTimer);
}

const splitToggleBtn = document.getElementById('splitToggleBtn');
if (splitToggleBtn) splitToggleBtn.addEventListener('click', ()=> setSplitView(!splitOn));
const splitCloseBtn = document.getElementById('splitCloseBtn');
if (splitCloseBtn) splitCloseBtn.addEventListener('click', ()=> setSplitView(false));
// המצב נזכר בין ביקורים, אבל רק במסך שיש בו מקום לשתי עמודות. remember:false
// כדי שפתיחה במסך צר לא תמחק את ההעדפה שנשמרה בדסקטופ.
setSplitView(splitOn && splitSupported(), { remember:false });

/* ============================================================
   סימון אזור ורדיוס על המפה
   ------------------------------------------------------------
   הכלי עצמו יושב ב-assets/map-draw.js ולא יודע מה זה נכס; כאן מחברים אותו
   לחיפוש: הצורה מסננת את הפינים, את הרשימה שלצד המפה ואת רשימת התוצאות.

   **דסקטופ בלבד, במכוון.** ציור מצולע הוא סדרת לחיצות מדויקות, וגרירת ידית
   היא מחווה של עכבר. במסך מגע אותה אצבע כבר עושה דבר אחר — היא גוללת את
   הדף, וזו הייתה החלטה מפורשת (ראו assets/map-gestures.js: אצבע אחת גוללת,
   שתיים מזיזות את המפה). כלי ציור שם היה או חוטף את הגלילה חזרה או פשוט לא
   עובד. בנייד נשארים סינון השכונות והסינונים המלאים, ששניהם עונים על אותה
   שאלה בלי לדרוש יד יציבה.

   הרף הוא 1024px — אותו רף בדיוק של התצוגה המפוצלת (SPLIT_MIN_WIDTH), כי
   שניהם נשענים על אותה הנחה: יש כאן מסך רחב ומצביע מדויק.
   ============================================================ */

/* הבדיקה נקראת מ-propertiesInView שרץ בכל גרירה של המפה, ולכן היא חייבת
   להיות זולה כשאין סימון — וזה המצב הרגיל. */
function inDrawnArea(p){
  if (!mapDraw || !mapDraw.hasShape()) return true;
  return mapDraw.contains(p.lat, p.lng);
}

const MAP_DRAW_COPY = {
  live: 'פתחו את המפה עם רשימת הנכסים שלצדה',
  // בטלפון אין כלי סימון, ולכן הרצועה מתארת את מה שכן אפשר לעשות שם:
  // גרירת המפה היא עצמה חיפוש (ראו updateSplitPanel)
  touch: 'גררו את המפה - הרשימה שמתחתיה מתעדכנת לפי מה שרואים',
};

/* נקראת בטעינה ושוב בכל מעבר מעל/מתחת לרף הדסקטופ (סיבוב טאבלט, שינוי
   גודל חלון). ההרכבה עצמה קורית פעם אחת — mapDraw שכבר קיים לא נבנה שוב
   ולא מאבד את הצורה שסומנה בו. */
function initMapDraw(){
  const tools = document.getElementById('mapTools');
  const areaBtn = document.getElementById('drawAreaBtn');
  const radiusBtn = document.getElementById('drawRadiusBtn');
  const clearBtn = document.getElementById('drawClearBtn');
  const mapCta = document.getElementById('heroMapCta');
  const ctaText = document.getElementById('heroMapCtaText');
  const ctaGo = mapCta && mapCta.querySelector('.hero-mapcta-go');

  const canDraw = !!heroMap && !!window.MapDraw && splitSupported();

  if (mapCta){
    mapCta.classList.toggle('is-static', !canDraw);
    if (canDraw) mapCta.removeAttribute('aria-disabled');
    else mapCta.setAttribute('aria-disabled', 'true');
    if (ctaText) ctaText.textContent = canDraw ? MAP_DRAW_COPY.live : MAP_DRAW_COPY.touch;
    if (ctaGo) ctaGo.hidden = !canDraw;
  }

  if (!canDraw){
    if (tools) tools.hidden = true;
    return;
  }
  tools.hidden = false;
  // כלי הסימון הם חלק מהחסימות של השטח הפנוי (ראו visibleMapPadding), ולכן
  // הופעתם והיעלמותם מזיזה את הבועיות שיושבות על המפה
  syncMapFreeArea();
  // הכלי כבר מורכב — נשאר רק להחזיר את הסרגל למסך
  if (mapDraw) return;

  mapDraw = MapDraw.attach(heroMap, {
    onChange: onDrawnAreaChange,
    onModeChange: (mode)=>{
      areaBtn.setAttribute('aria-pressed', String(mode === 'area'));
      radiusBtn.setAttribute('aria-pressed', String(mode === 'radius'));
    }
  });

  areaBtn.addEventListener('click', ()=>{
    if (mapDraw.mode() === 'area') mapDraw.cancel();
    else mapDraw.startArea();
  });
  radiusBtn.addEventListener('click', ()=>{
    if (mapDraw.mode() === 'radius') mapDraw.cancel();
    else mapDraw.startRadius();
  });
  clearBtn.addEventListener('click', ()=> mapDraw.clear());

  /* ‏**הרצועה פותחת מפה ורשימה — ולא מתחילה לצייר.**
     קודם היא קראה גם ל-‎mapDraw.startArea()‎, כלומר לחיצה אחת על "חיפוש
     במפה" הכניסה את מי שלחץ/ה ישר למצב סימון מצולע — סרגל שאומר "לחצו על
     המפה כדי לסמן את פינות האזור, לפחות שלוש", עם "ביטול" ו"סיום". מי
     שביקש/ה לראות את המפה קיבל/ה מטלה, ובלי שביקש/ה.

     מה שנשאר הוא שתי הפעולות שהרצועה באמת מבטיחה: התצוגה המפוצלת (מפה
     ורשימה זו לצד זו) והגדלת המפה. כלי הסימון והרדיוס ממשיכים לשבת על המפה
     עצמה (‎.map-tools‎), וכשמישהו/י באמת רוצה לסמן — הם שם, במרחק לחיצה,
     ביוזמתו/ה.

     הסדר אינו מקרי: ‏setSplitView משנה את רוחב הקונטיינר של המפה וקוראת
     ל-invalidateSize, ולכן היא קודמת להגדלה. מי שכבר במצב מפוצל לא מושפע/ת
     — הקריאה מגודרת ב-‎if (!splitOn)‎. */
  mapCta?.addEventListener('click', ()=>{
    if (!splitOn) setSplitView(true);
    setMapExpanded(true);
    document.getElementById('heroSection')?.scrollIntoView({ behavior:'smooth', block:'start' });
  });
}

/* התוצאה של הסימון בשלושה מקומות: הפינים שמחוץ לאזור יורדים מהמפה, הרשימה
   שלצדה מצטמצמת, והמונה שבפינה מודיע כמה נשארו. */
function onDrawnAreaChange(shape){
  const clearBtn = document.getElementById('drawClearBtn');
  const result = document.getElementById('areaResult');
  const countEl = document.getElementById('areaResultCount');

  if (clearBtn) clearBtn.hidden = !shape;

  /* האזור שסומן הוא ה-slot "איפה" של המשפט: "ב[האזור שסימנתי]". מכאן
     והלאה המשפט הוא שמסנן - ובאותה התאמה שמזינה גם את המונים. */
  if (sentence && sentence.loaded()){
    sentence.setDrawn(!!shape, p => !!p.lat && !!p.lng && mapDraw.contains(+p.lat, +p.lng));
  }

  // אותה לוגיקה של המקרא: פין שאינו רלוונטי יורד מהמפה במקום להתעמעם
  Object.values(mapMarkers).forEach(m => {
    const on = activeDealKinds.has(m.options.dealKind) && (!shape || mapDraw.contains(m.getLatLng().lat, m.getLatLng().lng));
    if (on && !heroMap.hasLayer(m)) m.addTo(heroMap);
    else if (!on && heroMap.hasLayer(m)) heroMap.removeLayer(m);
  });
  relayoutMapPins();
  updateSplitPanel();

  if (!shape){
    if (result) result.hidden = true;
    return;
  }

  const found = propertiesInDrawnArea();
  if (countEl){
    countEl.textContent = found.length === 0 ? 'אין נכסים באזור שסימנתם'
      : found.length === 1 ? 'נכס אחד באזור שסימנתם'
      : `${found.length} נכסים באזור שסימנתם`;
  }
  if (result){
    result.hidden = false;
    // אזור ריק הוא תשובה, אבל אין מה להציג ברשימה מתחת
    result.querySelector('.area-result-go').hidden = !found.length;
  }
  // מתקרבים למה שסומן: הצורה עצמה היא עכשיו החיפוש
  const b = mapDraw.bounds();
  if (b) heroMap.fitBounds(b, { padding:[60,60], maxZoom:16 });
}

/* "הצגת התוצאות" — הסימון הוא חיפוש, והמקום שבו קוראים תוצאות הוא רשימת
   התוצאות שמתחת למפה, לא הפינים. */
document.getElementById('areaResult')?.addEventListener('click', ()=>{
  const found = propertiesInDrawnArea();
  if (!found.length) return;
  renderSearchRows(found, true);
  document.getElementById('searchResults')?.scrollIntoView({ behavior:'smooth', block:'start' });
});

initMapDraw();
// סיבוב טאבלט או שינוי גודל חלון חוצה את הרף — הכלים נכנסים ויוצאים איתו,
// והצורה שכבר סומנה שורדת את המעבר
window.matchMedia(`(min-width:${SPLIT_MIN_WIDTH}px)`).addEventListener('change', initMapDraw);

/* ============================================================
   טלפון: המפה נטענת מצומצמת ונפתחת בלחיצה
   ------------------------------------------------------------
   ‏hero בגובה מסך כמעט מלא שמתוכו נראה פס מפה אחד הוא המחיר הכבד ביותר
   שדף הבית שילם בטלפון: כל מה שמתחתיו — ההדמיות, הנכסים, משרדי התיווך —
   התחיל מתחת לקו הקיפול. במצב המצומצם (‏.map-peek) התוכן נערם מעל המפה
   במקום עליה, והמפה היא רצועה של ‎--peek-h‎ בתחתית ה-hero. ראו ה-CSS.

   המפה **נטענת** במצב הזה ולא נדחית: Leaflet כבר אותחל, האריחים והפינים
   שלו על המסך, ולכן הפתיחה היא שינוי גובה ו-invalidateSize ולא אתחול —
   אין המתנה ואין קפיצה.

   דרך אחת פנימה ואחת החוצה: לחיצה על הפס עצמו (הוא לחיץ לכל רוחבו, עם
   גלולה שאומרת מה קורה בלחיצה), ולחיצה על כפתור הסגירה שבסרגל הפקדים בדרך
   חזרה. קודם הייתה כאן דרך שנייה — רצועת ה-CTA שמתחת לסרגל החיפוש — והיא
   ירדה: היא חזרה על מה שכתוב על הפס עצמו, בשורה נפרדת מעל הקיפול. ראו
   ‎.hero.map-peek .hero-mapcta‎ ב-CSS.
   ============================================================ */
const MAP_PEEK_MQ = window.matchMedia('(max-width:759px)');

function heroEl(){ return document.getElementById('heroSection'); }
function mapPeekOn(){ return !!heroEl()?.classList.contains('map-peek'); }

function setMapPeek(on){
  const hero = heroEl();
  // מפה שנפלה היא כבר בלוק תוכן רגיל (‏.map-failed) ואין בה מה לצמצם
  if (!hero || hero.classList.contains('map-failed')) return;
  if (hero.classList.contains('map-peek') === !!on) return;

  hero.classList.toggle('map-peek', !!on);
  // הצמצום מבטל גם את ההגדלה: ‎.map-peek‎ גובר ממילא על ‎.map-expanded‎
  // בגיליון הסגנונות, אבל קלאס שנשאר תלוי על ה-hero היה חוזר לחיים בפתיחה
  // הבאה — ומחזיר גובה שכבר בוטל. גם מעבר רוחב (סיבוב מכשיר) עובר כאן.
  if (on) setMapExpanded(false);
  document.getElementById('mapPeekOpen')?.setAttribute('aria-expanded', String(!on));
  // הרצועה מוסתרת כל עוד המפה מצומצמת (ראו ה-CSS), ולכן אין מה לסנכרן
  // בכניסה למצב; ביציאה ממנו היא חוזרת וצריכה את הנוסח של המפה הפתוחה.
  if (!on) initMapDraw();

  // Leaflet לא מזהה שינוי גובה של ה-container לבד; ההמתנה קצרה כי אין כאן
  // אנימציית גובה (‏height:auto לא עובר transition) — היא רק נותנת לדפדפן
  // לסיים את הפריסה החדשה לפני המדידה.
  if (heroMap) setTimeout(()=>{
    heroMap.invalidateSize({ pan:false });
    fitMapToMarkers();
    updateSplitPanel();
  }, 60);
}

function openMapFromPeek(){
  if (!mapPeekOn()) return false;
  setMapPeek(false);
  /* המפה נפתחת *מוגדלת*, ולא בגובה ה-hero הרגיל. מי שלוחץ/ת "חיפוש במפה"
     ביקש/ה בדיוק דבר אחד — לראות את המפה — ובגובה הרגיל היא נפתחת עם
     סרגל החיפוש, הכותרת והשבבים צפים עליה, כלומר שוב פס מפה עם תוכן מעליו.
     "הקטן" בסרגל שעל המפה מחזיר לגובה הרגיל, ו"סגירת המפה" חוזר בבת אחת
     למצב שאיתו דף הבית נטען. */
  setMapExpanded(true);
  // בלי הגלילה הזו המפה נפתחת מחוץ למסך: הפס שנלחץ יושב בתחתית התצוגה,
  // והגובה החדש נפרס כולו *מעליו*.
  heroEl()?.scrollIntoView({ behavior:'smooth', block:'start' });
  return true;
}

document.getElementById('mapPeekOpen')?.addEventListener('click', openMapFromPeek);
document.getElementById('mapCollapseBtn')?.addEventListener('click', ()=>{
  // ‏setMapPeek(true) מורידה איתה גם את ההגדלה, ולכן "סגירת המפה" מחזירה
  // בלחיצה אחת בדיוק את מצב הטעינה של דף הבית.
  setMapPeek(true);
  heroEl()?.scrollIntoView({ behavior:'smooth', block:'start' });
});

/* ‏.can-peek מסמן שההתנהגות בכלל רלוונטית לרוחב הנוכחי — הוא מה שמדליק את
   כפתור הסגירה כשהמפה פתוחה, בלי שהוא יופיע בדסקטופ. */
function applyMapPeekMode(){
  const hero = heroEl();
  if (!hero) return;
  /* ‏**כבוי מאז שהמפה יצאה מה-hero** (‏.map-closed / ‏.map-open למטה): הפס
     המצומצם היה הפתרון למפה שתופסת את כל המסך בטלפון, ועכשיו המפה נפתחת
     רק בלחיצה על "הצג במפה" - ואז היא ממילא מסך מלא. הקוד נשאר, כבוי, כדי
     שהחזרה (אם תידרש) תהיה מחיקה של התנאי הזה ולא כתיבה מחדש. */
  if (hero.classList.contains('map-closed') || hero.classList.contains('map-open')){
    hero.classList.remove('can-peek');
    setMapPeek(false);
    return;
  }
  const narrow = MAP_PEEK_MQ.matches && !hero.classList.contains('map-failed');
  hero.classList.toggle('can-peek', narrow);
  setMapPeek(narrow);
}
applyMapPeekMode();
if (MAP_PEEK_MQ.addEventListener) MAP_PEEK_MQ.addEventListener('change', applyMapPeekMode);
else if (MAP_PEEK_MQ.addListener) MAP_PEEK_MQ.addListener(applyMapPeekMode);

/* ============================================================
   המפה יוצאת מה-hero, ונפתחת בכפתור "הצג במפה"
   ------------------------------------------------------------
   דף הבית נטען בלי מפה (‏#heroSection.map-closed ב-HTML): במקומה כרטיס
   גבריאלה. המפה לא נמחקה - Leaflet מאותחל כמו קודם, הפינים מתעדכנים בכל
   חיפוש, וכל הלוגיקה (שכונות, סימון אזור, תצוגה מפוצלת, "הזזת המפה היא
   חיפוש") ממשיכה לרוץ. מה שהשתנה הוא רק מתי רואים אותה.

   ‏openMapView מחליף את ‎.map-closed‎ ב-‎.map-open‎: המפה ממלאת את המסך, עם
   פס עליון (חזרה, תקציר החיפוש, סינון). מ-1024px - מפה + רשימה בצד
   (‏setSplitView בלי לזכור העדפה); מתחת - ‏#splitRows כרצועה בתחתית.

   ‏Leaflet לא מצייר נכון ב-container מוסתר (גודל 0), ולכן הפתיחה קוראת
   ‏invalidateSize + fitMapToMarkers - אותו דפוס של setMapExpanded. ובזכות
   הגודל 0 המפה גם לא מורידה אריחים בטעינה, רק בפתיחה הראשונה.
   ‏MapLibre עצמו (הקובץ, לא האריחים) יורד רק אז, או כשהמפה מתקרבת
   לחלון אם היא גלויה: armMapTiles. Leaflet נשאר מאותחל בטעינה.

   סגירה: "חזרה לרשימה", ‏Escape, וכפתור "חזרה" של הדפדפן (‏pushState בפתיחה,
   ‏popstate סוגר). אחרי סגירה חוזרים לאותה נקודת גלילה, והפוקוס חוזר לכפתור
   שפתח. ‏docs/search-map-experience.md.
   ============================================================ */
let mapOpenReturn = null;
let mapOpenPushed = false;

function mapOpenSummaryText(){
  const q = document.getElementById('ssQuery');
  const typed = q && q.value.trim();
  if (typed) return typed;
  // המשפט כמו שהוא נקרא, ולא textContent שלו - בתוכו יושבות גם המילים
  // המתחלפות המוסתרות (‏.ss-roll), והן היו נדבקות זו לזו
  try { if (sentence && sentence.describe) return sentence.describe(); } catch(e){ /* נופלים לכותרת */ }
  return '';
}

let mapTilesArmed = false;
function armMapTiles(){
  if (mapTilesArmed || !heroMap || !window.MapTiles) return;
  mapTilesArmed = true;
  MapTiles.addTo(heroMap);
}
function armMapTilesWhenNeeded(){
  const el = document.getElementById('hero-map');
  if (!el || !('IntersectionObserver' in window)){ armMapTiles(); return; }
  const io = new IntersectionObserver((entries)=>{
    if (!entries.some(entry => entry.isIntersecting)) return;
    armMapTiles();
    io.disconnect();
  }, { rootMargin: '240px' });
  io.observe(el);
}

function openMapView(source, opener){
  const hero = heroEl();
  if (!hero || mapViewIsOpen()) return;
  armMapTiles();
  mapOpenReturn = { y: window.scrollY, focus: opener || document.activeElement };
  hero.classList.remove('map-closed');
  hero.classList.add('map-open');
  document.body.classList.add('map-is-open');
  const summary = document.getElementById('mapOpenSummary');
  if (summary) summary.textContent = mapOpenSummaryText();
  try { history.pushState({ map:1 }, ''); mapOpenPushed = true; } catch(e){ mapOpenPushed = false; }
  // בתוך המפה הפתוחה אצבע אחת וגלגלת מזיזות את המפה - אין דף לגלול מתחתיה
  if (heroMap && window.MapGestures && MapGestures.setFree) MapGestures.setFree(heroMap, true);
  if (window.matchMedia(`(min-width:${SPLIT_MIN_WIDTH}px)`).matches) setSplitView(true, { remember:false });
  initMapDraw();
  if (heroMap) setTimeout(()=>{
    heroMap.invalidateSize({ pan:false });
    /* כשלא נבחר אזור - מרכז העיר ולא כל הנכסים: כמה מודעות רחוקות (נתניה,
       ירושלים) הרחיקו את ההתאמה עד מפת הארץ. לכל המקורות, ולא לפי רשימה */
    mapInitialView();
    updateSplitPanel();
  }, 60);
  document.getElementById('mapCloseBtn')?.focus({ preventScroll:true });
  /* מדידה: ‏map_open עם המקור (‏results_header / fab / menu). אירוע חדש, ולכן
     לפי CLAUDE.md הוא צריך טריגר ותגית ב-GTM וייצוא מחדש של
     ‏gtm/container.json - עד אז ‏check_gtm_container.py חוסם אותו, והדחיפה
     נשארת בהערה. מי שמגדיר/ה את התגית מסיר/ה את ההערה באותו PR של הייצוא.
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event:'map_open', source: source || 'results_header' });
  */
  // v10 מאחורי הדגל בלבד: עכשיו יש טריגר ותגית (‏gtm/container.json); בלי הדגל ה-dataLayer כמו ב-main
  if (v10On() && window.shukTrack) window.shukTrack('map_open', { source: source || 'results_header' });
}

function closeMapViewNow(){
  const hero = heroEl();
  if (!hero || !mapViewIsOpen()) return;
  hero.classList.remove('map-open');
  hero.classList.add('map-closed');
  document.body.classList.remove('map-is-open');
  if (splitOn) setSplitView(false, { remember:false });
  if (hotSplitId) hotSplitRow(hotSplitId, false);
  if (heroMap){
    if (window.MapGestures && MapGestures.setFree) MapGestures.setFree(heroMap, false);
    try { heroMap.closePopup(); } catch(e){ /* אין בלון פתוח */ }
    // המפה הסגורה היא של השוק בלבד; מה שנטען נשאר בזיכרון לפתיחה הבאה
    clearAwayLayer();
  }
  const back = mapOpenReturn;
  mapOpenReturn = null;
  if (back){
    window.scrollTo({ top: back.y, behavior:'instant' });
    /* הפוקוס חוזר לכפתור שפתח. הגלולה הצפה מוסתרת בזמן שהמפה פתוחה, וחוזרת
       רק כשה-IntersectionObserver שלה רץ שוב - ולכן הניסיון חוזר במסגרת
       הבאה, ואם היא עדיין מוסתרת הפוקוס עובר לכפתור שבכותרת התוצאות. */
    const tryFocus = (el)=> {
      if (!el || !el.isConnected || typeof el.focus !== 'function' || el.hidden) return false;
      el.focus({ preventScroll:true });
      return document.activeElement === el;
    };
    if (!tryFocus(back.focus)){
      requestAnimationFrame(()=> requestAnimationFrame(()=>{
        if (!tryFocus(back.focus)){
          const head = document.getElementById('searchResults')?.hidden ? 'allPropsMapBtn' : 'mapOpenBtn';
          tryFocus(document.getElementById(head));
        }
      }));
    }
  }
}

/* הסגירה עוברת דרך ההיסטוריה כשהפתיחה דחפה רשומה - אחרת "חזרה" אחרי
   סגירה בכפתור הייתה נוחתת על רשומה יתומה ולא עושה כלום */
function closeMapView(){
  if (!mapViewIsOpen()) return;
  if (mapOpenPushed && history.state && history.state.map){
    mapOpenPushed = false;
    history.back();
    return;
  }
  closeMapViewNow();
}

window.addEventListener('popstate', ()=>{
  if (mapViewIsOpen()){ mapOpenPushed = false; closeMapViewNow(); }
});
document.addEventListener('keydown', (e)=>{
  if (e.key !== 'Escape' || !mapViewIsOpen()) return;
  // ‏Escape בתוך חלון סינון שנפתח מעל המפה סוגר את החלון, לא את המפה
  if (document.querySelector('.filter-modal-overlay.open, .filter-modal-overlay.active, dialog[open]')) return;
  closeMapView();
});
document.getElementById('mapCloseBtn')?.addEventListener('click', closeMapView);
document.getElementById('mapListBtn')?.addEventListener('click', closeMapView);
// ‏"סינון" בפס העליון וב"סינון מתקדם" שבכותרת התוצאות פותחים את אותו חלון
// של "סינון מתקדם" שבכרטיס החיפוש (המוסתר בדף הבית, ‏.ss-free-only)
['mapOpenFilter', 'srFilterBtn'].forEach(id=>{
  document.getElementById(id)?.addEventListener('click', ()=>{
    document.getElementById('ssAdvancedBtn')?.click();
  });
});

/* כל מה שפותח את המפה נושא ‎data-map-open="<מקור>"‎: הכפתור שבכותרת
   התוצאות, הגלולה הצפה, ו"חיפוש על המפה" בתפריטים ובפוטר (שהיה עוגן
   ל-‎#heroSection‎ וגלל אל מפה שכבר לא שם). */
document.addEventListener('click', (e)=>{
  const t = e.target.closest && e.target.closest('[data-map-open]');
  if (!t) return;
  e.preventDefault();
  openMapView(t.getAttribute('data-map-open'), t);
});
/* מדף אחר מגיעים ל-‎/#heroSection‎ (הקישור בפוטר של כל הדפים) - שם הכוונה
   היא בדיוק "חיפוש על המפה" */
if (location.hash === '#heroSection'){
  try { history.replaceState(null, '', location.pathname + location.search); } catch(e){ /* כתובת נשארת */ }
  setTimeout(()=> openMapView('menu'), 0);
}

/* "הצג במפה" גם מעל תיבת הנכסים, כשאין חיפוש פעיל: ‏PropShelf בונה את
   הכותרת שלה בעצמו (‏assets/prop-shelf.js לא משתנה), ולכן הכפתור נשתל אחרי. */
function mountAllPropsMapBtn(){
  const head = document.querySelector('#allProps .pp-head');
  if (!head || head.querySelector('.map-open-btn')) return;
  const tpl = document.getElementById('mapOpenBtn');
  if (!tpl) return;
  const btn = tpl.cloneNode(true);
  btn.id = 'allPropsMapBtn';
  btn.setAttribute('data-map-open', 'results_header');
  head.appendChild(btn);
}

/* הגלולה הצפה: רק כשהתוצאות (או תיבת הנכסים) על המסך, והכפתור שבכותרת
   שלהן כבר גלל החוצה. שני IntersectionObserver, בלי מאזין גלילה. */
function bindMapOpenFab(){
  const fab = document.getElementById('mapOpenFab');
  if (!fab || !('IntersectionObserver' in window)) return;
  const seen = new Map();
  const sync = ()=>{
    let listOn = false, headOn = false;
    seen.forEach((on, el)=>{
      if (!on) return;
      if (el.matches('.map-open-btn, .hero-map-btn')) headOn = true;
      else listOn = true;
    });
    fab.hidden = !listOn || headOn;
  };
  const io = new IntersectionObserver((entries)=>{
    entries.forEach(en => seen.set(en.target, en.isIntersecting));
    sync();
  });
  ['searchResults', 'allProps', 'mapOpenBtn'].forEach(id=>{
    const el = document.getElementById(id);
    if (el) io.observe(el);
  });
  // v10: "חיפוש במפה" שב-hero הוא אותו כפתור - הגלולה לא עולה עליו
  if (v10On()) document.querySelectorAll('.hero-map-btn').forEach(el => io.observe(el));
  const watchShelfBtn = ()=>{
    mountAllPropsMapBtn();
    const b = document.getElementById('allPropsMapBtn');
    if (b && !seen.has(b)){ seen.set(b, false); io.observe(b); }
  };
  watchShelfBtn();
  const shelf = document.getElementById('allProps');
  if (shelf && 'MutationObserver' in window){
    new MutationObserver(watchShelfBtn).observe(shelf, { childList:true });
  }
}
bindMapOpenFab();

/* ============================================================
   גבריאלה: הכפתור לפי מצב העוזרת
   ------------------------------------------------------------
   ‏ShukBot.enabled() אמת → קישור wa.me שנבנה ב-ShukBot.anchorHtml, ולכן נושא
   ‎data-bot‎ ונספר כ-contact_bot ולא כפנייה למתווך/ת.
   שקר (או bot-link.js לא נטען) → אף קישור wa.me: אותו כפתור, בנוסח אחר,
   פותח את הסוכן החכם (‏#buyerBanner) עם ‎source=homepage_gabriela‎.
   ‏docs/whatsapp-public-bot.md.
   ============================================================ */
const GAB_HELLO = 'היי גבריאלה, הגעתי מדף הבית ואשמח שתחפשי לי נכס';
const GAB_WA_ICON = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.7-.3-1.4-.7-2-1.3-.5-.5-1-1.1-1.3-1.7-.1-.2 0-.4.1-.5l.4-.5.3-.5v-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.6.6-.9 1.4-.9 2.2.1.9.4 1.8 1 2.6 1.1 1.6 2.5 2.9 4.2 3.7.5.2.9.4 1.4.5.5.2 1 .2 1.5.1.6-.1 1.1-.5 1.4-1 .2-.3.2-.7.1-1-.1-.1-.3-.2-.5-.3z"/></svg>';
const GAB_BELL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';
const GAB_AVATAR = '/assets/gabriela-avatar.webp';

function gabrielaBotOn(){ return !!(window.ShukBot && ShukBot.enabled && ShukBot.enabled()); }

function openGabrielaAgent(){
  buyState.source = 'homepage_gabriela';
  buyState.keepCity = false;
  openBuyerPanel(true);
  document.getElementById('buyerBanner')?.scrollIntoView({ behavior:'smooth', block:'start' });
}

/* כפתור במקום ‎wrap‎: הקישור כשהעוזרת דולקת, וכפתור הסוכן כשהיא כבויה */
function drawGabrielaCta(wrap, entry){
  if (!wrap) return;
  if (gabrielaBotOn()){
    wrap.innerHTML = ShukBot.anchorHtml(GAB_HELLO, GAB_WA_ICON + '<span>ספרו לגבריאלה מה אתם מחפשים</span>', 'gab-cta');
    const a = wrap.querySelector('a');
    if (a) a.setAttribute('data-bot-entry', entry);
    // ב-hero בלבד: נקודת "הודעה חדשה" על אייקון הוואטסאפ, שנעלמת בלחיצה
    const svg = a && entry === 'homepage_hero' && a.querySelector('svg');
    if (svg){
      const ic = document.createElement('span');
      ic.className = 'gab-cta-ic';
      svg.replaceWith(ic);
      ic.appendChild(svg);
      ic.insertAdjacentHTML('beforeend', '<span class="gab-cta-badge" aria-hidden="true">1</span>');
      a.addEventListener('click', ()=>{ ic.querySelector('.gab-cta-badge')?.remove(); });
    }
    return;
  }
  wrap.innerHTML = '';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'gab-cta is-agent';
  b.innerHTML = GAB_BELL_ICON + '<span>עדכנו אותי על נכסים מתאימים</span>';
  b.addEventListener('click', openGabrielaAgent);
  wrap.appendChild(b);
}

/* שורה קטנה עם האווטאר - בתחתית התפריט הנייד ובסוף הרשימה שליד המפה */
function gabrielaMiniHtml(cls, title, sub){
  // ‏D3 (תומר 29.10, מקומות 5 ו-6, רק עם הדגל): גבריאלה בגזירה ולא בעיגול - בתפריט הנייד וברשימה שליד המפה
  const cut = v10On() && (cls === 'menu-gab-link' || cls === 'split-gab');
  return (cut ? '<img src="/assets/gabriela-cutout-400.webp" width="400" height="695" alt="" loading="lazy" decoding="async">'
    : '<img src="' + GAB_AVATAR + '" width="40" height="40" alt="" loading="lazy" decoding="async">') +
    '<span><b>' + escapeHtml(title) + '</b>' + (sub ? '<span>' + escapeHtml(sub) + '</span>' : '') + '</span>';
}
function gabrielaMiniLink(cls, title, sub, entry){
  if (gabrielaBotOn()){
    const href = ShukBot.link(GAB_HELLO);
    const a = document.createElement('a');
    a.className = cls;
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('data-bot', '1');
    a.setAttribute('data-bot-entry', entry);
    a.innerHTML = gabrielaMiniHtml(cls, title, sub);
    return a;
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.innerHTML = gabrielaMiniHtml(cls, title, sub);
  b.addEventListener('click', ()=>{
    if (mapViewIsOpen()) closeMapViewNow();
    closeMobileMenu();
    openGabrielaAgent();
  });
  return b;
}
function gabrielaSplitRow(){
  return gabrielaMiniLink('split-gab', 'גבריאלה תעדכן אתכם על נכס חדש באזור', '', 'map_list');
}

function renderGabrielaCta(){
  drawGabrielaCta(document.getElementById('gabCtaWrap'), 'homepage_hero');
  placeGabHand();
  if (!gabrielaBotOn()){
    // הכפתור פותח את הסוכן החכם ולא את וואטסאפ - הצעד הראשון בבועה בהתאם
    const step = document.querySelector('#gabHowTip [data-how-step="1"]');
    if (step) step.textContent = 'משאירים פרטים: מה מחפשים ואיפה';
  }
  // באנר מחפשי הנכס בפוטר: "או כתבו לגבריאלה" רק כשהעוזרת דולקת
  const buyerGab = document.getElementById('buyerGab');
  if (buyerGab){
    buyerGab.innerHTML = '';
    if (gabrielaBotOn()) buyerGab.appendChild(gabrielaMiniLink('buyer-gab-link', 'או כתבו לגבריאלה', '', 'footer_buyer'));
    buyerGab.hidden = !gabrielaBotOn();
  }
  const menu = document.getElementById('menuGab');
  if (menu){
    menu.innerHTML = '';
    menu.appendChild(gabrielaMiniLink('menu-gab-link', 'גבריאלה תחפש בשבילכם', 'עוזרת AI בוואטסאפ, 24/7', 'menu'));
  }
  // שם העיר בבועות הדוגמה הולך אחרי השוק, לא מקובע לעפולה
  try {
    const m = window.CityContext && CityContext.market && CityContext.market();
    if (m && m.city) document.querySelectorAll('[data-gab-city]').forEach(el => { el.textContent = m.city; });
  } catch(e){ /* נשאר הכיתוב שב-HTML */ }
}
renderGabrielaCta();

/* שיחת הדוגמה בכרטיס גבריאלה: תרחישים מתחלפים - ההודעה של הגולש/ת, "מקלידה",
   והתשובה שלה. **כל תרחיש הוא דבר שהבוט הציבורי באמת יודע לעשות** (הכלים ב-
   public-agent.ts: search_properties, find_agencies, save_search_alert,
   search_projects, mortgage_estimate, owner_lead, find_professionals) - זו
   הבטחה לגולש/ת, לא קישוט. מי שמוסיף/ה תרחיש בודק/ת שיש לו כלי.

   רץ רק כשהכרטיס במסך והלשונית גלויה, ולא רץ בכלל עם prefers-reduced-motion
   (נשארת השיחה הקבועה שב-HTML). textContent בלבד - אין כאן HTML מבחוץ. */
function initGabChat(){
  const chat = document.getElementById('gabChat');
  if (!chat) return;
  const city = (document.querySelector('[data-gab-city]')?.textContent || 'עפולה').trim();
  const SCENES = [
    ['היי גבריאלה, אני מחפש 4 חדרים ב' + city + ' עד 1.6 מיליון ₪', 'מצאתי 4 נכסים שמתאימים בדיוק. שולחת לך עכשיו.'],
    ['תמצאי לי יועץ נדל״ן שמתמחה בנכסים מסחריים ב' + city, 'יש כמה משרדים שמתמחים במסחרי באזור. הנה הפרטים שלהם.'],
    ['דירה להשכרה עם מרפסת וחניה, עד 5,000 ₪', 'מצאתי כמה דירות. רוצה שאעדכן אותך כשתעלה עוד אחת?'],
    ['יש פרויקטים חדשים מקבלן ב' + city + '?', 'כן, יש פרויקטים בשיווק עכשיו. שולחת לך את הפרטים.'],
    ['כמה יהיה ההחזר החודשי על משכנתא של מיליון ₪?', 'חישבתי לך הערכה. רוצה שיועץ משכנתאות יחזור אליך?'],
    ['אני רוצה למכור את הדירה שלי', 'בשמחה. אחבר אותך למשרד תיווך מהאזור להערכת שווי.'],
    ['צריך שמאי מקרקעין ב' + city, 'הנה שמאים מוסמכים שעובדים באזור, עם הטלפון שלהם.'],
  ];
  const TICKS = '<svg viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 6l3 3 6-7M6 9l1 1 6-8"/></svg>';
  const now = () => new Date().toLocaleTimeString('he-IL', { hour:'2-digit', minute:'2-digit', hour12:false });
  const bubble = (who, text) => {
    const b = document.createElement('div');
    b.className = 'gab-bubble ' + who + ' is-in';
    b.textContent = text;
    const meta = document.createElement('span');
    meta.className = 'gab-meta';
    meta.textContent = now();
    if (who === 'me') meta.insertAdjacentHTML('beforeend', TICKS);
    b.appendChild(meta);
    return b;
  };
  // השיחה הקבועה שב-HTML מקבלת שעה ווי, כמו כל השאר
  chat.querySelectorAll('.gab-bubble').forEach(b => {
    const meta = document.createElement('span');
    meta.className = 'gab-meta';
    meta.textContent = now();
    if (b.classList.contains('me')) meta.insertAdjacentHTML('beforeend', TICKS);
    b.appendChild(meta);
  });
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let visible = false, running = false, i = 1;   // 0 כבר מוצג ב-HTML
  async function cycle(){
    if (running) return;
    running = true;
    while (visible && !document.hidden){
      await wait(3600);
      if (!visible || document.hidden) break;
      chat.classList.add('is-out');
      await wait(300);
      chat.classList.remove('is-out');
      chat.textContent = '';
      const [q, a] = SCENES[i % SCENES.length]; i++;
      chat.appendChild(bubble('me', q));
      await wait(900);
      const typing = document.createElement('div');
      typing.className = 'gab-bubble her is-in';
      typing.innerHTML = '<span class="gab-typing"><i></i><i></i><i></i></span>';
      chat.appendChild(typing);
      await wait(1300);
      typing.replaceWith(bubble('her', a));
    }
    running = false;
  }
  new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) cycle(); }, { threshold:.4 }).observe(chat);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && visible) cycle(); });
}
initGabChat();

/* חיפוש קולי בטלפון: הנקודה הזהובה על המיקרופון היא ב-CSS. כאן הבועה
   "אפשר לחפש בקול: לוחצים ומדברים" - **אחרי כמה שניות באתר** (‏MIC_HINT_DELAY), לא
   בטעינה: בטעינה העין עוד סורקת את הכותרת וגבריאלה.
   ‏R8 (28.10.2026, במקום "נשארת עד שלוחצים על המיקרופון"): נסגרת בכל לחיצה, פוקוס או
   גלילה, ומעצמה אחרי 6 שניות; לכל היותר 3 פעמים (‏shuk_mic_hint_n), ולחיצה על
   המיקרופון מסיימת אותה לתמיד. לחיצה על הבועה רק סוגרת - לא מתחילה הקלטה. ב-v10 היא
   מעל כרטיס החיפוש ולא על השדה. לא מוצגת אם הגולש/ת כבר בשדה, כתב/ה בו, או שהשדה
   יצא מהמסך. ‏aria-hidden: לקורא מסך המיקרופון כבר אומר "חיפוש קולי". */
const MIC_HINT_DELAY = 3500;
const MIC_HINT_SHOW = 6000;
const MIC_HINT_MAX = 3;
function showMicHint(){
  const mic = document.getElementById('ssMic');
  if (!mic || mic.hidden || !mic.closest('.ss-free-only')) return;
  if (!window.matchMedia('(max-width:759px)').matches) return;
  const shownN = () => Number(localStorage.getItem('shuk_mic_hint_n')) || 0;
  try { if (shownN() >= MIC_HINT_MAX) return; }
  catch(e){ return; /* אחסון חסום - בלי בועה, כדי שלא תופיע בכל טעינה */ }
  let tip = null, tHide = 0;
  // לחיצה על הבועה עצמה נסגרת ב-click שלה (אחרת ה-click היה נוחת על המיקרופון)
  const onAny = e => { if (tip && e.target && tip.contains(e.target)) return; dismiss(); };
  const dismiss = () => {
    if (!tip) return;
    const t = tip; tip = null;
    clearTimeout(tHide);
    ['pointerdown', 'focusin', 'scroll'].forEach(ev => window.removeEventListener(ev, onAny, true));
    document.documentElement.classList.remove('mic-hint-on');
    t.classList.add('is-leaving');
    setTimeout(()=> t.remove(), 250);
  };
  mic.addEventListener('click', ()=>{
    try { localStorage.setItem('shuk_mic_hint_n', String(MIC_HINT_MAX)); } catch(e){}
    dismiss();
  }, { once:true });
  setTimeout(()=>{
    const input = document.getElementById('ssQuery');
    if (document.hidden || !input || document.activeElement === input || input.value || mic.hidden) return;
    const r = mic.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;   // השדה כבר לא במסך
    try { if (shownN() >= MIC_HINT_MAX) return; localStorage.setItem('shuk_mic_hint_n', String(shownN() + 1)); } catch(e){ return; }
    tip = document.createElement('span');
    tip.className = 'ss-mic-hint';
    tip.setAttribute('aria-hidden', 'true');
    tip.textContent = 'אפשר לחפש בקול: לוחצים ומדברים';
    // הבועה בתוך הכפתור (מחוץ ל-v10): לחיצה עליה לא מגיעה למיקרופון
    tip.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); dismiss(); });
    const card = v10On() && mic.closest('.ss-card');
    if (card){
      /* ‏P2-7 (v10): מעל כרטיס החיפוש ולא על השדה - ה-placeholder נשאר גלוי. החץ למטה, מול
         המיקרופון; הבועה בתוך רוחב הכרטיס */
      tip.classList.add('is-above');
      card.appendChild(tip);
      const cr = card.getBoundingClientRect(), mr = mic.getBoundingClientRect(), w = tip.offsetWidth;
      const mx = mr.left + mr.width / 2 - cr.left;
      const left = Math.max(0, Math.min(cr.width - w, mx - w / 2));
      tip.style.left = left + 'px';
      tip.style.setProperty('--mh-arrow', (mx - left) + 'px');
    } else
    mic.appendChild(tip);
    // הבועה יושבת על התווית "מה אתם מחפשים" - מסתירים אותה בלי להזיז דבר
    document.documentElement.classList.add('mic-hint-on');
    tHide = setTimeout(dismiss, MIC_HINT_SHOW);
    // הלחיצה/הגלילה הבאה - אחרי שהבועה כבר על המסך
    setTimeout(()=> { if (tip) ['pointerdown', 'focusin', 'scroll'].forEach(ev => window.addEventListener(ev, onAny, true)); }, 50);
  }, MIC_HINT_DELAY);
}

/* לחיצה על שיחת הדוגמה = לחיצה על הכפתור הירוק שמעליה: אותה שיחה עם
   גבריאלה (או הסוכן החכם כשהעוזרת כבויה). ‏click() על הקישור עצמו - כך
   ‏events.js סופר אותה כ-contact_bot עם data-bot-entry של ה-hero, ונקודת
   "הודעה חדשה" נעלמת כמו בלחיצה על הכפתור. */
/* היד שמדגימה לחיצה (‏.gab-hand) - קצה האצבע מול מרכז אייקון הוואטסאפ.
   המיקום של האייקון תלוי ברוחב הכפתור ובגופן, ולכן נמדד ולא קבוע ב-CSS
   (בלי JS נשאר ה-right שב-CSS). */
function placeGabHand(){
  const hand = document.getElementById('gabHand');
  const ic = document.querySelector('#gabCtaWrap .gab-cta-ic svg');
  const box = hand && hand.offsetParent;
  if (!hand || !ic || !box) return;
  const r = ic.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (!r.width) return;
  hand.style.right = 'auto';
  hand.style.left = Math.round(r.left + r.width / 2 - b.left - 10) + 'px';
}
window.addEventListener('resize', placeGabHand, { passive:true });
document.fonts?.ready?.then(placeGabHand);

(function bindGabConvo(){
  const chat = document.getElementById('gabChat');
  if (!chat) return;
  chat.addEventListener('click', ()=>{ document.querySelector('#gabCtaWrap .gab-cta')?.click(); });
})();

/* ‏"איך זה עובד?" - תגית על הקצה התחתון של שיחת הדוגמה, ובלחיצה עולה ממנה
   בועה עם שלושה צעדים. נסגרת בלחיצה נוספת, בלחיצה מחוץ לה וב-Escape
   (שמחזיר את הפוקוס לתגית). ‏aria-expanded הוא מקור האמת. */
(function bindGabHow(){
  const btn = document.getElementById('gabHowBtn');
  const tip = document.getElementById('gabHowTip');
  if (!btn || !tip) return;
  const isOpen = () => btn.getAttribute('aria-expanded') === 'true';
  const set = open => { btn.setAttribute('aria-expanded', String(open)); tip.classList.toggle('is-open', open); };
  btn.addEventListener('click', e => { e.stopPropagation(); set(!isOpen()); });
  document.addEventListener('click', e => { if (isOpen() && !tip.contains(e.target)) set(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isOpen()){ set(false); btn.focus({ preventScroll:true }); }
  });
})();

/* ============================================================
   "נכסים" בניווט של הדסקטופ: רשימה נפתחת
   ------------------------------------------------------------
   לחיצה פותחת וסוגרת, ריחוף עכבר פותח, ‏Escape סוגר ומחזיר את הפוקוס
   לכפתור, לחיצה מחוץ לרשימה או מעבר פוקוס החוצה סוגרים. ‏aria-expanded
   הוא מקור האמת - ה-CSS מסובב את החץ לפיו.
   ============================================================ */
(function bindNavDrop(){
  const wrap = document.getElementById('navDropProps');
  if (!wrap) return;
  const btn = wrap.querySelector('.nav-drop-btn');
  const menu = wrap.querySelector('.nav-drop-menu');
  if (!btn || !menu) return;
  let leaveTimer = 0;
  const set = (on)=>{
    clearTimeout(leaveTimer);
    btn.setAttribute('aria-expanded', String(on));
    menu.hidden = !on;
  };
  const isOpen = ()=> btn.getAttribute('aria-expanded') === 'true';
  btn.addEventListener('click', ()=> set(!isOpen()));
  const hoverMq = window.matchMedia('(hover:hover) and (pointer:fine)');
  wrap.addEventListener('mouseenter', ()=>{ if (hoverMq.matches) set(true); });
  wrap.addEventListener('mouseleave', ()=>{
    if (!hoverMq.matches) return;
    leaveTimer = setTimeout(()=> set(false), 180);
  });
  wrap.addEventListener('keydown', (e)=>{
    if (e.key === 'Escape' && isOpen()){ set(false); btn.focus(); }
    if (e.key === 'ArrowDown' && e.target === btn){
      e.preventDefault(); set(true); menu.querySelector('a')?.focus();
    }
  });
  wrap.addEventListener('focusout', (e)=>{ if (!wrap.contains(e.relatedTarget)) set(false); });
  document.addEventListener('click', (e)=>{ if (isOpen() && !wrap.contains(e.target)) set(false); });
  menu.addEventListener('click', (e)=>{ if (e.target.closest('a')) set(false); });
})();

/* ============================================================
   שורת המספרים והתגיות שמעל הכותרת
   ------------------------------------------------------------
   כל מספר כאן נספר מהנתונים שכבר נטענו לעמוד — ולא נכתב בטקסט. תגית
   שמבטיחה "340 נכסים עם הדמיה" מעל מלאי של שלושה היא הדרך המהירה ביותר
   לאבד את מי שהגיע/ה, ולכן כל אלמנט כאן נשאר hidden עד שיש לו מה להראות.
   ‏hidden ולא "0": שורת מספרים שכולה אפסים גרועה מהיעדרה.

   ‏heroStatsState עצמו מוצהר למעלה, לצד heroMap — שם גם ההסבר למה.
   ============================================================ */
function renderHeroStats(){
  const box = document.getElementById('heroStats');
  /* "0 משרדי תיווך" הוא לא נתון אלא הודעת תקלה שמתחזה לנתון — שאילתה
     שנכשלה ומאגר ריק נראים אותו דבר. מספר שהוא אפס מוריד את הפריט שלו,
     ואיתו את הקו המפריד שלפניו. */
  const setNum = (id, v)=>{
    const el = document.getElementById(id);
    if (!el) return;
    const stat = el.closest('.hero-stat');
    if (!v){ if (stat) stat.hidden = true; return; }
    el.textContent = v.toLocaleString('he-IL');
    if (stat) stat.hidden = false;
  };
  setNum('heroStatProps', heroStatsState.props);
  setNum('heroStatAgencies', heroStatsState.agencies);
  if (box && (heroStatsState.props || heroStatsState.agencies)) box.hidden = false;
  renderDmStats();

  const todayBadge = document.getElementById('heroTodayBadge');
  const todayCount = document.getElementById('heroTodayCount');
  if (todayBadge && todayCount && heroStatsState.today){
    todayCount.textContent = heroStatsState.today === 1
      ? 'נכס אחד נוסף היום'
      : `${heroStatsState.today} נכסים נוספו היום`;
    todayBadge.hidden = false;
  }
}

/* "נוסף היום" נמדד מול חצות המקומית ולא מול "לפני 24 שעות": מי שקורא/ת
   "נוספו היום" מתכוון/ת ליום קלנדרי. */
function countAddedToday(properties){
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return properties.filter(p => p.created_at && new Date(p.created_at) >= midnight).length;
}

// התגית היא הדרך הקצרה ביותר למסנן ההדמיות, שעד היום הגיעו אליו רק דרך ‎?ai=1‎
// הוסרה מה-hero (11.12.2026). המאזין נשאר עד ייצוא GTM בלי הטריגר שלו (check_gtm_container).
document.getElementById('heroAiBadge')?.addEventListener('click', ()=>{
  if (v10On() && window.shukTrack) shukTrack('ai_hero_chip_click', {});
  ShukSearch.applyAiFilter();
});

/* ============================================================
   באנר ההדמיות — בסוף תיבת הנכסים
   ------------------------------------------------------------
   כאן ישבה רצועת "לפני ואחרי" גדולה, מיד מתחת למבזק: שתי הדמיות, לוח
   סגנונות ו-CTA — מסך שלם שדחף את הנכסים עצמם למטה. מה שנשאר ממנה הוא
   באנר בגובה שורה אחת בתוך התיבה (‏cfg.afterGrid של המדף), עם אותם שני
   פתחים: מסנן ההדמיות ואשף הערכת השווי.

   המספר נכתב רק כשהוא ידוע — מ-visualizedIds, אחרי שהנכסים נטענו — ולכן
   הבאנר נולד hidden ונחשף ב-showAiPromo(). אין אף נכס פעיל עם הדמיה →
   הוא לא נחשף: הבטחה בלי תוצר מאחוריה היא בדיוק מה שהרצועה הכללית שלפניה
   נכשלה בו. התמונון נטען בנפרד ואינו תנאי — באנר בלי תמונון הוא באנר שלם.
   ============================================================ */
function showAiPromo(count){
  const box = document.getElementById('aiPromo');
  if (!box || !count) return;
  const n = count.toLocaleString('he-IL');
  document.getElementById('aiPromoCount').textContent = n;
  /* שני נוסחים לאותו כפתור: בדסקטופ כפתור זהב ("הצגת N הנכסים"), ובטלפון
     קישור קטן שאומר גם מה מסונן ("לכל N הנכסים עם הדמיה") — הכותרת שמעליו
     כבר לא נושאת את משפט ההסבר. ה-CSS מציג אחד מהם. */
  const go = document.getElementById('aiPromoGo');
  go.replaceChildren();
  [['ai-promo-go-long', count === 1 ? 'לצפייה בנכס ←' : `לצפייה ב-${n} הנכסים ←`],
   ['ai-promo-go-short', count === 1 ? 'לנכס עם ההדמיה ←' : `לכל ${n} הנכסים עם הדמיה ←`]]
    .forEach(([cls, text])=>{
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      go.appendChild(span);
    });
  box.hidden = false;
  // v10: שורת ההעתק המדויקת (המספר מהנתונים)
  const line = document.getElementById('aiV10Line');
  // בלי מספר שמשתנה מיום ליום (P1-12)
  if (line && v10On()) line.textContent = 'חלק מהנכסים כבר כוללים הדמיית AI, ולכל נכס אחר אפשר ליצור הדמיה בלחיצה.';
}

async function initAiPromoThumb(){
  const thumb = document.getElementById('aiPromoThumb');
  if (!thumb || !sb) return;
  let rows = [];
  try{
    const { data, error } = await sb.from('property_visualizations_public')
      .select('kind, target, source_image_url, result_url')
      .order('created_at', { ascending:false })
      .limit(30);
    if (error) throw error;
    rows = (data || []).filter(r => r.source_image_url && r.result_url);
  } catch(e){
    console.warn('טעינת ההדמיה לבאנר נכשלה, הבאנר יוצג בלי תמונון:', e);
    return;
  }
  /* הסלון הוא ההדמיה שהכי קל לקרוא במבט אחד, ובתמונון בגודל הזה זה
     ההבדל בין "רואים את השינוי" לבין שני כתמים. */
  const row = rows.find(r => r.target === 'living_room') || rows[0];
  if (!row) return;
  // ‏escAttr על הכתובות — הן מגיעות מהמסד
  thumb.innerHTML =
    `<img src="${escAttr(fitImgUrl(row.source_image_url, 800))}" alt="" loading="lazy" decoding="async" data-full="${escAttr(row.source_image_url)}" onerror="${IMG_RETRY_FULL}">` +
    `<div class="ai-promo-after"><img src="${escAttr(fitImgUrl(row.result_url, 800))}" alt="" loading="lazy" decoding="async" data-full="${escAttr(row.result_url)}" onerror="${IMG_RETRY_FULL}"></div>` +
    `<div class="ai-promo-handle"></div>`;
  thumb.hidden = false;
  if (v10On()) v10AiSlider(thumb, row);
}

document.getElementById('aiPromoGo')?.addEventListener('click', ()=> ShukSearch.applyAiFilter());

/* ה-CTA פותח את אשף הערכת השווי שכבר בעמוד במקום טופס שני משלו: שני
   טפסים שמבקשים את אותם פרטים ומנתבים לאותו מקום הם שני מקורות אמת
   לאותו ליד. הכפתור פותח את הבאנר אם הוא סגור, וגולל אליו בכל מקרה. */
document.getElementById('aiPromoCta')?.addEventListener('click', ()=>{
  // הבאנר מוסתר בדף הבית; ה-CTA חושף אותו רק למי שביקש/ה
  const wrap = document.getElementById('ownerBannerWrap');
  if (wrap) wrap.hidden = false;
  const start = document.getElementById('ownerStartBtn');
  if (start && start.getAttribute('aria-expanded') !== 'true') start.click();
  document.getElementById('ownerBanner')?.scrollIntoView({ behavior:'smooth', block:'center' });
});

initAiPromoThumb();

/* ============================================================
   שכונות: סינון לפי שכונות וסימון על המפה
   ------------------------------------------------------------
   בעפולה ובעמק המיקום שקובע נקרא ברמת השכונה — "רובע יזרעאל", "גבעת המורה",
   "לב העמק C1" — ולא ברמת העיר; מי שמחפש כאן כבר יודע באיזו עיר. רשימת
   הבחירה נבנית מהנכסים הפעילים עצמם, ולכן מוצגות בה רק שכונות שיש בהן מה
   למצוא, והמונה שליד כל שכונה הוא מספר הנכסים שבאמת ימתינו מעבר לבחירה.

   הבחירה היא *קבוצה*: אפשר לסמן כמה שכונות ולראות את כולן יחד על המפה.
   מי שמתלבט/ת בין שתי שכונות שכנות משווה ביניהן במבט אחד במקום לעבור
   ביניהן ולזכור מה היה בשנייה.
   ============================================================ */
const HOOD_MIN_RADIUS_M = 450;   // רדיוס מינימלי, שלא ייווצר עיגול זעיר סביב נכס בודד
const HOOD_RADIUS_PAD_M = 220;   // שוליים סביב הנכס הרחוק ביותר בשכונה

const hoodState = {
  rows: [],                // כל השכונות מה-DB
  byId: new Map(),
  centers: new Map(),      // מזהה שכונה → { center:[lat,lng], radius }
  selected: new Set(),     // מזהי השכונות שנבחרו; ריק = כל השכונות
};
// הסימונים של השכונות הנבחרות: מצולע כשיש boundary, ואחרת עיגול (ראו drawHoodShapes)
let hoodShapes = [];

/* בלי boundary בטעינה: המצולע הוא רוב המשקל (מעל מגה של JSON).
   הוא נטען רק לשכונה שנבחרה, ב-drawHoodShapes. */
// ‏neighborhood_aliases של השוק - נטענים עם השכונות ועוברים לחיפוש במשפט
let hoodAliases = [];
let cityGroups = [];
let cityAliases = [];   // ‏city_aliases_public: "יבניאל" ← יבנאל, לערים בשוק (‏deriveAreas) ומשוק אחר (‏findPlace)
async function loadNeighborhoods(){
  if (!sb) return [];
  try{
  const [{ data, error }, spec, aliasRes, groupRes, cityAliasRes] = await Promise.all([
      /* PostgREST חותך ב-1,000 שורות ובטבלה יותר: קוראים בעמודים */
      (async () => {
        const all = [];
        for (let from = 0; ; from += 1000){
          const r = await sb.from('neighborhoods').select('id,name,city,city_id,lat,lng,radius_m,is_planned').order('id').range(from, from + 999);
          if (r.error){
            // עמוד מאוחר שנכשל לא מפיל את מה שכבר נטען (רשימה חלקית עדיפה על ריקה)
            if (!all.length) return { data: null, error: r.error };
            console.warn('neighborhoods: עמוד נכשל, הרשימה חלקית', r.error);
            break;
          }
          all.push(...(r.data || []));
          if (!r.data || r.data.length < 1000) break;
        }
        return { data: all, error: null };
      })(),
      marketFilterSpec(),
      /* הכינויים ("סי 1", "גבעה", "מרכז") - אותה טבלה שהבוטים קוראים, כדי
         ששם שגולש/ת מקליד/ה יזוהה כאן ושם אותו דבר (‏docs/search-core.md).
         כשל כאן אינו מפיל את השכונות: בלי כינויים, רק השמות עצמם. */
      sb.from('neighborhood_aliases').select('neighborhood_id, alias')
        .then(r => r, () => ({ data: [] })),
      /* קבוצות יישובים (חבל תענך). בלי הפונקציה, לפני המיגרציה, החיפוש
         נשאר על שמות הערים עצמן. */
      sb.rpc('city_groups_public').then(r => r, () => ({ data: [] })),
      /* כינויי ערים. האתר עולה לפני המיגרציה: בלי הפונקציה נשארים שמות הערים עצמם. */
      sb.rpc('city_aliases_public').then(r => r, () => ({ data: [] })),
    ]);
    if (error) throw error;
    // ‏השכונות של השוק בלבד - אותו כלל של הנכסים (MARKET_FILTER), על city_id
    // של השכונה. בלעדיו גלולות השכונה של חיפה היו מופיעות בדף הבית של עפולה.
    const rows = (data || []).filter(n => inMarket(spec, n.city_id));
    const ids = new Set(rows.map(n => n.id));
    hoodAliases = ((aliasRes && aliasRes.data) || []).filter(a => ids.has(a.neighborhood_id));
    cityGroups = (groupRes && !groupRes.error && groupRes.data) || [];
    cityAliases = (cityAliasRes && !cityAliasRes.error && cityAliasRes.data) || [];
    return rows;
  } catch(e){
    console.warn('טעינת השכונות נכשלה, ממשיכים בלי גלולות השכונה:', e);
    return [];
  }
}

/* כל הנכסים הפעילים במאגר, כפי שנטענו לעמוד. מקור המונים והמרכזים של
   השכונות — ולכן נשמר בנפרד מ-mapProperties, שמתחלף עם כל חיפוש. */
let allActiveProperties = [];
// ‏P1-U1: מסנני המשרדים ויועצי הנדל״ן נגזרים מהנכסים, ונבנים כשהם מגיעים
let dmPropsHook = null;

/* מרכז ורדיוס לכל שכונה — רק בשביל עיגול ברירת המחדל, לשכונה שאין לה עדיין
   ‏boundary. סימון ידני ב-DB (lat/lng/radius_m) גובר; בהיעדרו הם נגזרים
   מהנכסים עצמם — ממוצע הקואורדינטות, ורדיוס עד הנכס הרחוק ביותר ממנו.
   שני החישובים האלה מתארים את מיקום *המודעות* ולא את גבולות השכונה, ולכן
   הם ברירת מחדל ולא היעד: היעד הוא המצולע (ראו drawHoodShapes).
   נגזר מכל הנכסים הפעילים ולא מהמסוננים: מרכז השכונה אינו תלוי בסוג העסקה
   שנבחר, ויותר נקודות = מרכז מדויק יותר. */
function computeHoodGeometry(properties){
  hoodState.centers = new Map();
  const points = new Map();

  properties.forEach(p=>{
    const id = p.neighborhood_id;
    if (!id || !p.lat || !p.lng) return;
    if (!points.has(id)) points.set(id, []);
    points.get(id).push([Number(p.lat), Number(p.lng)]);
  });

  hoodState.rows.forEach(h=>{
    const list = points.get(h.id) || [];
    const manualLat = Number(h.lat), manualLng = Number(h.lng);
    let center = (h.lat != null && h.lng != null && Number.isFinite(manualLat) && Number.isFinite(manualLng))
      ? [manualLat, manualLng]
      : null;
    if (!center && list.length){
      center = [
        list.reduce((sum, pt)=> sum + pt[0], 0) / list.length,
        list.reduce((sum, pt)=> sum + pt[1], 0) / list.length,
      ];
    }
    if (!center) return;

    let radius = Number(h.radius_m) || 0;
    if (!radius && list.length && window.L){
      const c = L.latLng(center);
      radius = list.reduce((max, pt)=> Math.max(max, c.distanceTo(L.latLng(pt))), 0) + HOOD_RADIUS_PAD_M;
    }
    hoodState.centers.set(h.id, { center, radius: Math.max(HOOD_MIN_RADIUS_M, Math.round(radius)) });
  });
}

/* הסימון של השכונה הנבחרת על המפה.

   שכונה אינה עיגול. גבעת המורה נפרסת על מדרון, רובע יזרעאל הוא מרובע כלוא
   בין שדרות רבין לנחל חרוד, ומרכז העיר צר וארוך — עיגול סביב מרכז המסה שלהן
   או גולש הרחק אל השכונות השכנות או קוטע להן חצי. לכן הצורה הראשית היא
   *מצולע* מ-neighborhoods.boundary, והעיגול נשאר רק כברירת מחדל לשכונה
   שעדיין לא סומנה — שם הוא לפחות אומר "בערך כאן" ולא מתיימר לתחום.

   הקו מקווקו בשני המקרים: זהו סימון של אזור, לא גבול מוניציפלי מדויק.
   שכבת overlayPane יושבת מתחת לפינים ולכן הסימון לא מסתיר אותם.
   הצבע קבוע ולא ‎var(--gold)‎: ‏Leaflet כותב אותו כ-presentation attribute על
   ה-path, ושם ‎var()‎ אינו נתמך. */
const HOOD_SHAPE_STYLE = {
  interactive:false,
  color:'#0e2a6b', weight:2, opacity:.85, dashArray:'6 5',
  fillColor:'#0e2a6b', fillOpacity:.06,
};

/* boundary לא מגיע עם שאר השכונות: הוא רוב המשקל. נטען רק לשכונה
   שנבחרה, ואז paintHoodShapes מציירת. כשל (או עמודה שעוד אין) מסמן
   null כדי לא לנסות שוב, והציור נופל לעיגול. */
function drawHoodShapes(){
  if (!heroMap) return;
  const missing = [];
  hoodState.selected.forEach(id => {
    const h = hoodState.byId.get(id);
    if (h && !Object.prototype.hasOwnProperty.call(h, 'boundary')) missing.push(id);
  });
  if (missing.length && sb){
    sb.from('neighborhoods').select('id,boundary').in('id', missing).then(res => {
      if (!res || res.error){
        missing.forEach(id => {
          const h = hoodState.byId.get(id);
          if (h && !Object.prototype.hasOwnProperty.call(h, 'boundary')) h.boundary = null;
        });
        paintHoodShapes();
        return;
      }
      const rows = res.data || [];
      const got = new Set(rows.map(row => row.id));
      rows.forEach(row => {
        const h = hoodState.byId.get(row.id);
        if (h) h.boundary = row.boundary;
      });
      missing.forEach(id => {
        const h = hoodState.byId.get(id);
        if (h && !got.has(id)) h.boundary = null;
      });
      paintHoodShapes();
    }, () => {
      missing.forEach(id => {
        const h = hoodState.byId.get(id);
        if (h && !Object.prototype.hasOwnProperty.call(h, 'boundary')) h.boundary = null;
      });
      paintHoodShapes();
    });
    return;
  }
  paintHoodShapes();
}

/* מצייר סימון לכל אחת מהשכונות הנבחרות. כשנבחרו כמה, כל אחת מקבלת מצולע
   משלה ולא מעטפת אחת סביב כולן: מעטפת משותפת הייתה בולעת את השטח שביניהן
   ומבטיחה נכסים שאינם שם. */
function paintHoodShapes(){
  if (!heroMap) return;
  hoodShapes.forEach(shape => heroMap.removeLayer(shape));
  hoodShapes = [];

  hoodState.selected.forEach(id=>{
    const hood = hoodState.byId.get(id);
    const ring = parseBoundary(hood && hood.boundary);
    if (ring){
      hoodShapes.push(L.polygon(ring, HOOD_SHAPE_STYLE).addTo(heroMap));
      return;
    }
    const geo = hoodState.centers.get(id);
    if (geo) hoodShapes.push(L.circle(geo.center, { radius:geo.radius, ...HOOD_SHAPE_STYLE }).addTo(heroMap));
  });
}

/* ‏boundary הוא מערך של זוגות [lat,lng] ב-jsonb. הוא נערך ידנית ב-DB, ולכן
   נבדק כאן ולא מונח: טבלה עם מצולע פגום צריכה להוריד את הסימון לעיגול
   ברירת המחדל, לא לשבור את המפה. */
function parseBoundary(raw){
  if (!raw) return null;
  let ring = raw;
  if (typeof ring === 'string'){
    try { ring = JSON.parse(ring); } catch(e){ return null; }
  }
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const pts = ring
    .filter(p => Array.isArray(p) && p.length >= 2)
    .map(p => [Number(p[0]), Number(p[1])])
    .filter(([lat, lng]) =>
      Number.isFinite(lat) && Number.isFinite(lng) &&
      Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
  return pts.length >= 3 ? pts : null;
}

try {
  (async function initPropertyUI(){
    // שתי הטעינות בלתי תלויות זו בזו — הרשימה מספקת את המרכזים,
    // והטבלה מספקת את השמות והסימון הידני
    const [properties, hoods, gardenIds] = await Promise.all([loadProperties(), loadNeighborhoods(), loadGardenIds()]);
    // ‏"דירה עם גינה" מוצאת גם דירה רגילה שיש לה גינה (‏sentence-search, typeMatches)
    properties.forEach(p => { p.has_own_garden = gardenIds.has(p.id); });
    /* המסחרי נשלף במקביל ובדרך כלל כבר הגיע. ממתינים לו עד COMMERCIAL_WAIT_MS כדי שהחיפוש
       יקבל את המאגר השלם בטעינה אחת (‏?q=חנות החשמל מקישור, ‏sentenceDeepLink, נצרך בה).
       אם איחר - searchPool משלים אותו בטעינה שנייה. */
    await Promise.race([commercialLoadOnce(), new Promise(r => setTimeout(r, COMMERCIAL_WAIT_MS))]);
    hoodState.rows = hoods;
    hoodState.byId = new Map(hoods.map(h => [h.id, h]));
    // תמיד מהרשימה המלאה של הנכסים הפעילים, ולא מתוצאות חיפוש: היא מזינה את
    // המרכזים, את החיפוש במשפט ואת נתוני ה-hero, וכולם מדברים על כל המלאי
    allActiveProperties = properties;
    if (typeof dmPropsHook === 'function') dmPropsHook(properties);
    heroStatsState.props = properties.length;
    heroStatsState.today = countAddedToday(properties);
    renderHeroStats();
    computeHoodGeometry(properties);
    initHoodMapSec(properties);
    v10Fair.props = properties;
    renderV10Fair();
    // אותה רשימת שכונות מזינה גם את הבחירה המרובה בבאנר מחפשי הנכס
    renderBuyerHoods();

    // תיבת הנכסים מוזנת מהרשימה המלאה ולא מתוצאות חיפוש: היא ויטרינה
    // קבועה של המלאי בעמוד הבית, ותוצאות החיפוש מוצגות בשורות שמתחת
    // למפה.
    renderHomeProps(properties);

    // החיפוש במשפט מסנן מכאן והלאה את המפה (ראו onSentenceChange)
    if (sentence) sentence.setProperties(searchPool(properties), { aliases: hoodAliases, groups: cityGroups, cityAliases });
    else if (!searchHasRun) renderPropertyGrid(properties);
    renderQuickSearch(properties);
    v10DefaultAll();

    /* תגית "הדמיית AI" מגיעה בשאילתה שנייה. היא לא מעכבת את הצגת האריחים —
       אריח בלי התגית הוא אריח שלם — ולכן היא נטענת אחריהם, ומציירת מחדש
       רק את מה שכבר על המסך. */
    /* v10 (‏F/V7): כל הנכסים עם הדמיה (שאילתה אחת, בלי חיתוך ל-200 מזהים) מצטלבים
       עם הנכסים הפעילים שנטענו לשוק - אותו מספר ל-hero, לבאנר, לתגית ולגבריאלה */
    (v10On()
      ? PropertyCard.allVisualizedIds(sb).then(all => new Set(properties.map(p => p.id).filter(id => all.has(id))))
      : PropertyCard.visualizedIds(sb, properties.map(p => p.id))).then(ids=>{
      if (v10On()) window.ShukViz = { n: ids.size, total: properties.length, coverage: properties.length ? ids.size / properties.length : 0 };
      // גם קבוצה ריקה: ‎?ai=1‎ בלי אף נכס עם הדמיה הוא אפס תוצאות, לא "הכול"
      if (sentence && !ids.size) sentence.setAiIds(ids);
      if (!ids.size) return;
      // התיבה מחזיקה עותק משלה של הקבוצה (היא מציירת את האריח), ולכן
      // היא מקבלת אותה במפורש במקום לקרוא את המשתנה של העמוד
      propsShelf.setVisualized(ids);
      showAiPromo(ids.size);
      if (sentence) sentence.setAiIds(ids);
      else if (!searchHasRun) renderPropertyGrid(properties);
    });
  })();
} catch(e){
  console.warn('טעינת הנכסים נכשלה:', e);
}

/* ============================================================
   Advanced search: property types, features, filter modals,
   and the actual Supabase query that powers "חיפוש נכסים".
   ============================================================ */
const RESIDENTIAL_PTYPES = {
  apt: ['דירה','דירת גן','גג/פנטהאוז','מיני פנטהאוז','דופלקס','מרתף/פרטר','טריפלקס','יחידת דיור','סטודיו/לופט'],
  house: ['בית פרטי/קוטג\'','דו משפחתי','משק חקלאי/נחלה','משק עזר'],
  other: ['מגרש','בניין מגורים','מחסן','חניה','קב\' רכישה/זכות לנכס'],
};
const COMMERCIAL_PTYPES = ['משרדים','חנויות/שטח מסחרי','מבני תעשייה','אולמות','חלל עבודה משותף','בניין משרדים','מגרשים','מחסנים','סטודיו','כללי','מרתף','חניון','בית מלון','קליניקות','מרלו״ג/מרכז לוגיסטי'];
const LISTING_FEATURES = [
  ['has_photo','עם תמונה'], ['moshav_kibbutz_only','רק מושבים וקיבוצים'],
  ['has_price','עם מחיר'], ['price_dropped','נכסים שמחירם ירד'], ['tour_3d','סיור 3D'],
];
/* שלושה מהמסננים האלה אינם דגלים במערך ‎features‎ אלא עובדה שכבר קיימת
   בעמודה של הנכס. כשהם היו דגלים ידניים בטופס הנכס הם פשוט שיקרו — סוכן/ת
   שהעלה/תה תמונות ולא סימן/ה "עם תמונה" נעלם/ה מהסינון — ולכן הם מתורגמים
   כאן לתנאי על העמודה עצמה. הצ׳קבוקסים בטופס הנכס הוסרו בהתאם.            */
const DERIVED_LISTING_FILTERS = {
  has_photo: q => q.neq('images', '{}').not('images', 'is', null),
  has_price: q => q.not('price', 'is', null),
  /* שני מסלולים לאותה שאלה: קישור לספק חיצוני, או סיור 360° שמתנגן אצלנו
     (‏has_virtual_tour, שנכתב בטריגר על property_virtual_tours). ‏or אחד
     במקום שני מסננים, כי מבחינת מי שמסמן/ת את התיבה זו יכולת אחת.
     ‎ilike.http*‎ ולא ‎not.is.null‎: הוא שולל בבת אחת גם null וגם מחרוזת
     ריקה (שקיימת בנכסים שיובאו), וה-check במסד מחייב ממילא כתובת http. */
  tour_3d:   q => q.or('tour_3d_url.ilike.http*,has_virtual_tour.is.true'),
};
const RESIDENTIAL_PROPERTY_FEATURES = [
  ['parking','חניה'],['elevator','מעלית'],['balcony','מרפסת'],['sun_balcony','מרפסת שמש'],['ac','מיזוג'],['bars','סורגים'],
  ['accessible','גישה לנכים'],['renovated_feature','משופצת'],['furnished','מרוהטת'],['mamad','ממ״ד'],
  ['exclusive','בבלעדיות'],['building_shelter','מקלט בבניין'],['mamak','ממ״ק'],['storage','מחסן'],
  ['ev_charger','עמדת טעינה לרכב חשמלי'],
];
const COMMERCIAL_PROPERTY_FEATURES = [
  ['parking','נכס עם חניה'],['elevator','מעלית'],['balcony','מרפסת'],['ac','מזגן'],['high_ceiling','תקרה גבוהה'],
  ['cameras','מצלמות'],['kitchenette','מטבחון'],['alarm','אזעקה'],['meeting_room','חדר ישיבות'],
  ['loading_ramp','רמפת העמסה'],['comms','תקשורת'],['cold_room','חדר קירור'],
  ['ev_charger','עמדת טעינה לרכב חשמלי'],
];
const ROOM_OPTIONS = ['1','1.5','2','2.5','3','3.5','4','4.5','5','5.5','+6'];
/* ‏R5-4 (v10): צ'יפים שלמים, ו-N כולל את N.5. בחירה מרובה נשלחת כ-roomsIn ולא כטווח */
const ROOM_OPTIONS_V10 = ['2','3','4','5','+6'];

const searchState = {
  activeTab: 'sale', // 'sale' | 'rent' | 'commercial'
  freeText: '',
  /* מסנן ההדמיות יושב מחוץ ל-r/c ולא בתוכם: הוא לא תלוי בסוג העסקה — נכס
     מסחרי עם הדמיה ודירה עם הדמיה עונים על אותה שאלה — ולכן מעבר בין
     הטאבים לא מאפס אותו. */
  hasAi: false,
  r: { priceMin:null, priceMax:null, rooms:new Set(), ptypes:new Set(), listingFeatures:new Set(), propertyFeatures:new Set(), condition:'', projectStatus:'', floorMin:null, floorMax:null, sizeMin:null, sizeMax:null, moveInDate:'', moveInSoon:false, freeText:'', ppsqmMin:null, ppsqmMax:null, newOnly:false },
  // deal:'' = שני סוגי העסקה המסחריים יחד (ראו ההערה ליד הבורר ב-HTML)
  c: { deal:'', priceMin:null, priceMax:null, rooms:new Set(), ptypes:new Set(), listingFeatures:new Set(), propertyFeatures:new Set(), projectStatus:'', floorMin:null, floorMax:null, sizeMin:null, sizeMax:null, restrooms:'', storage:'', mamad:'', moveInDate:'', moveInSoon:false, freeText:'', ppsqmMin:null, ppsqmMax:null },
};

function renderPills(container, options, selectedSet, labelFn){
  container.innerHTML = '';
  options.forEach(opt=>{
    const value = Array.isArray(opt) ? opt[0] : opt;
    const label = Array.isArray(opt) ? opt[1] : opt;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.className = selectedSet.has(value) ? 'active' : '';
    btn.addEventListener('click', ()=>{
      if (selectedSet.has(value)) selectedSet.delete(value); else selectedSet.add(value);
      btn.classList.toggle('active');
    });
    container.appendChild(btn);
  });
}
function renderCheckboxes(container, items, selectedSet){
  container.innerHTML = '';
  items.forEach(([value, label])=>{
    const wrap = document.createElement('label');
    wrap.className = 'checkbox-item';
    wrap.innerHTML = `<input type="checkbox" value="${escAttr(value)}" ${selectedSet.has(value)?'checked':''}> ${escapeHtml(label)}`;
    wrap.querySelector('input').addEventListener('change', (e)=>{
      if (e.target.checked) selectedSet.add(value); else selectedSet.delete(value);
    });
    container.appendChild(wrap);
  });
}

function syncCommercialDealToggle(){
  document.querySelectorAll('.deal-toggle[aria-label="סוג עסקה מסחרי"] button').forEach(b=>
    b.classList.toggle('active', b.dataset.cdeal === searchState.c.deal));
}

const COMMERCIAL_PTYPE_LABELS = { 'סטודיו': 'סטודיו (מסחרי)', 'מרתף': 'מרתף מסחרי' };
function commercialPtypeOptions(){
  const n = new Map();
  (allActiveProperties || []).forEach(p => {
    if (p.category !== 'commercial' || !p.property_type || p.property_type === 'כללי') return;
    if (searchState.c.deal && p.deal_type !== searchState.c.deal) return;
    n.set(p.property_type, (n.get(p.property_type) || 0) + 1);
  });
  const list = COMMERCIAL_PTYPES.filter(t => t !== 'כללי' && (n.get(t) || searchState.c.ptypes.has(t)));
  // סוג שנמצא במלאי ואינו ברשימה הקבועה - גם הוא מוצג
  n.forEach((c, t) => { if (!list.includes(t)) list.push(t); });
  return list.sort((a, b) => (n.get(b) || 0) - (n.get(a) || 0))
    .map(t => [t, (COMMERCIAL_PTYPE_LABELS[t] || t) + ' · ' + (n.get(t) || 0)]);
}
function initFilterModals(){
  renderPills(document.getElementById('rRoomsPills'), ROOM_OPTIONS, searchState.r.rooms);
  Object.entries(RESIDENTIAL_PTYPES).forEach(([cat, list])=>{
    renderPills(document.querySelector(`[data-ptype-cat="${cat}"]`), list, searchState.r.ptypes);
  });
  renderCheckboxes(document.getElementById('rListingFeatures'), LISTING_FEATURES, searchState.r.listingFeatures);
  renderCheckboxes(document.getElementById('rPropertyFeatures'), RESIDENTIAL_PROPERTY_FEATURES, searchState.r.propertyFeatures);

  // ‏P1-N1: סוגים מסחריים מהנתונים, עם מונה; "כללי" לעולם לא, ו"רק מושבים וקיבוצים" לא במסחרי
  renderPills(document.getElementById('cPtypePills'), commercialPtypeOptions(), searchState.c.ptypes);
  renderCheckboxes(document.getElementById('cListingFeatures'), LISTING_FEATURES.filter(([k]) => k !== 'moshav_kibbutz_only'), searchState.c.listingFeatures);
  // סטטוס הפרויקט רק במכירה
  const rps = document.getElementById('rProjectStatusSec');
  if (rps) rps.hidden = searchState.activeTab === 'rent';
  renderCheckboxes(document.getElementById('cPropertyFeatures'), COMMERCIAL_PROPERTY_FEATURES, searchState.c.propertyFeatures);

  document.querySelectorAll('.tri-toggle').forEach(group=>{
    const key = group.dataset.tri.replace('c','').toLowerCase(); // cRestrooms -> restrooms
    group.querySelectorAll('button').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        group.querySelectorAll('button').forEach(b=>b.classList.remove('active'));
        btn.classList.add('active');
        searchState.c[key] = btn.dataset.val;
      });
    });
    // הכפתור המסומן נגזר מהמצב - גם כשהוא הגיע מהכתובת (‏?mamadAt=unit)
    (group.querySelector(`button[data-val="${searchState.c[key] || ''}"]`) || group.querySelector('button[data-val=""]'))?.classList.add('active');
  });

  // הסימון נגזר מהמצב ולא נשאר מה-HTML: "איפוס" מחזיר את searchState.c.deal
  // ל"הכול" וקורא ל-initFilterModals, וכך גם הכפתור המסומן חוזר איתו.
  syncCommercialDealToggle();
  document.querySelectorAll('.deal-toggle[aria-label="סוג עסקה מסחרי"] button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      searchState.c.deal = btn.dataset.cdeal;
      syncCommercialDealToggle();
      // המונים של סוגי הנכס תלויים בעסקה
      renderPills(document.getElementById('cPtypePills'), commercialPtypeOptions(), searchState.c.ptypes);
      advV10Layout();
    });
  });
  advV10Layout();
}

/* ---------- ‏P1-N1 (v10): חלון סינון לכל עסקה, מהנתונים ----------
   מאפיין עם מונה לפי העסקה, ובלי מאפיין שאין לו נכס (חוץ ממה שכבר נבחר).
   בראש החלון השדות הנפוצים, והשאר תחת "עוד מאפיינים" שנפתח מעצמו כשיש בו
   בחירה. מכירה: מחיר למ"ר ו"פרויקטים חדשים" (סטטוס הפרויקט רק אחריו).
   שכירות: בלי סטטוס פרויקט, בלי "בבלעדיות" ובלי התיבה המתה של מ"ר בנוי. */
const ADV_TOP = {
  r: ['parking','mamad','balcony','elevator','ac','storage','accessible','sun_balcony'],
  c: ['parking','ac','high_ceiling','kitchenette','elevator','loading_ramp','meeting_room','comms'],
};
function advPool(commercial){
  const deal = searchState.activeTab;
  return (allActiveProperties || []).filter(p => commercial
    ? p.category === 'commercial' && (!searchState.c.deal || p.deal_type === searchState.c.deal)
    : p.category !== 'commercial' && p.deal_type === deal);
}
function advMoreBox(modalId){
  const body = document.querySelector('#' + modalId + ' .filter-modal-body');
  let box = body.querySelector('.adv-more');
  if (box) return box;
  box = document.createElement('details');
  box.className = 'adv-more';
  box.innerHTML = '<summary>עוד מאפיינים</summary><div class="adv-more-body"></div>';
  box.addEventListener('toggle', () => {
    if (box.open && !box.dataset.auto && window.shukTrack) window.shukTrack('adv_filter_more_open', { deal: advDeal(), surface: 'home_modal' });
    delete box.dataset.auto;
  });
  body.appendChild(box);
  return box;
}
const advDeal = () => searchState.activeTab;
function advV10Layout(){
  if (!v10On()) return;
  const commercial = searchState.activeTab === 'commercial';
  const pre = commercial ? 'c' : 'r', s = commercial ? searchState.c : searchState.r;
  const sale = !commercial && searchState.activeTab === 'sale';
  const sec = id => document.getElementById(id)?.closest('.filter-section');
  // מכירה בלבד; מעבר לשכירות מנקה את מה שנבחר שם (‏R5-8)
  if (!commercial && !sale){
    s.ppsqmMin = s.ppsqmMax = null; s.newOnly = false;
    ['rPpsqmMin', 'rPpsqmMax'].forEach(id => { document.getElementById(id).value = ''; });
    document.getElementById('rNewOnly').checked = false;
  }
  if (!commercial){
    document.getElementById('rPpsqmSec').hidden = !sale;
    document.getElementById('rNewOnlySec').hidden = !sale;
    const nb = document.getElementById('rNewOnly');
    if (!nb.dataset.bound){
      nb.dataset.bound = '1';
      nb.addEventListener('change', () => { document.getElementById('rProjectStatusSec').hidden = !nb.checked; });
    }
    document.getElementById('rProjectStatusSec').hidden = !(sale && (nb.checked || s.projectStatus));
    sec('rBuiltSizeToggle') && (document.getElementById('rBuiltSizeToggle').closest('label').hidden = true);
  } else {
    document.getElementById('cPpsqmSec').hidden = false;
  }
  // מאפיינים עם מונה; אפס לא מוצג
  const pool = advPool(commercial);
  // ‏R5-4: חדרים שלמים (‏N כולל N.5), בחירה מרובה
  if (!commercial) renderPills(document.getElementById('rRoomsPills'), ROOM_OPTIONS_V10, s.rooms);
  // ‏R5-4: שכונות, בחירה מרובה, עם מונה - רק שכונות עם נכסים בעסקה (או שנבחרו)
  if (!s.hoods) s.hoods = new Set();
  const modal = document.getElementById(commercial ? 'commercialFilterModal' : 'residentialFilterModal');
  let hoodSec = modal.querySelector('[data-adv-hoods]');
  if (!hoodSec){
    hoodSec = document.createElement('div');
    hoodSec.className = 'filter-section';
    hoodSec.dataset.advHoods = '';
    hoodSec.innerHTML = '<h4>שכונות <span class="filter-hint">(ניתן לבחור כמה)</span></h4><div class="checkbox-grid"></div>';
    const typeSec = commercial ? document.getElementById('cPtypePills').closest('.filter-section')
      : modal.querySelector('[data-ptype-cat]').closest('.filter-section');
    typeSec.after(hoodSec);
  }
  const hn = new Map(), hname = new Map();
  pool.forEach(p => { if (!p.neighborhood_id) return; const k = 'hood:' + p.neighborhood_id;
    hn.set(k, (hn.get(k) || 0) + 1); if (!hname.has(k)) hname.set(k, p.neighborhood_name || ''); });
  const hoodItems = [...new Set([...hn.keys(), ...s.hoods])].filter(k => hname.get(k) || hn.get(k))
    .sort((a, b) => (hn.get(b) || 0) - (hn.get(a) || 0)).map(k => [k, (hname.get(k) || 'שכונה') + ' (' + (hn.get(k) || 0) + ')']);
  hoodSec.hidden = !hoodItems.length;
  renderCheckboxes(hoodSec.querySelector('.checkbox-grid'), hoodItems, s.hoods);
  // סוגי מגורים: רק עם נכס בעסקה, עם מונה; קבוצה ריקה יורדת
  if (!commercial){
    const tn = new Map();
    pool.forEach(p => { if (p.property_type) tn.set(p.property_type, (tn.get(p.property_type) || 0) + 1); });
    Object.entries(RESIDENTIAL_PTYPES).forEach(([cat, list]) => {
      const box = document.querySelector(`[data-ptype-cat="${cat}"]`);
      const opts = list.filter(t => tn.get(t) || s.ptypes.has(t)).map(t => [t, t + ' · ' + (tn.get(t) || 0)]);
      renderPills(box, opts, s.ptypes);
      box.closest('.ptype-group').hidden = !opts.length;
    });
  }
  const all = commercial ? COMMERCIAL_PROPERTY_FEATURES : RESIDENTIAL_PROPERTY_FEATURES;
  const n = code => pool.filter(p => SearchCore.hasFeatures(p, [code])).length;
  const shown = all.filter(([k]) => (searchState.activeTab !== 'rent' || k !== 'exclusive') && (n(k) > 0 || s.propertyFeatures.has(k)))
    .map(([k, l]) => [k, l + ' (' + n(k) + ')']);
  const top = shown.filter(([k]) => ADV_TOP[pre].includes(k)), more = shown.filter(([k]) => !ADV_TOP[pre].includes(k));
  renderCheckboxes(document.getElementById(pre + 'PropertyFeatures'), top, s.propertyFeatures);
  const box = advMoreBox(commercial ? 'commercialFilterModal' : 'residentialFilterModal');
  const inner = box.querySelector('.adv-more-body');
  let moreGrid = document.getElementById(pre + 'PropertyFeaturesMore');
  if (!moreGrid){
    const wrap = document.createElement('div');
    wrap.className = 'filter-section';
    wrap.innerHTML = '<h4>מאפיינים נוספים</h4><div class="checkbox-grid" id="' + pre + 'PropertyFeaturesMore"></div>';
    inner.appendChild(wrap);
    moreGrid = wrap.querySelector('.checkbox-grid');
    // השדות המשניים עוברים לתוך "עוד מאפיינים"
    (commercial ? ['cFloorMin', 'cMoveInSoon', 'cFreeText'] : ['rFloorMin', 'rSizeMin', 'rMoveInDate', 'rFreeText'])
      .map(sec).filter(Boolean).forEach(el => inner.appendChild(el));
    if (commercial) document.querySelectorAll('#commercialFilterModal .tri-toggle').forEach(t => inner.appendChild(t.closest('.filter-section')));
  }
  moreGrid.closest('.filter-section').hidden = !more.length;
  renderCheckboxes(moreGrid, more, s.propertyFeatures);
  // מודעה: "רק מושבים וקיבוצים" רק כשיש נכס כזה
  const moshav = pool.filter(p => (p.features || []).includes('moshav_kibbutz_only')).length;
  renderCheckboxes(document.getElementById(pre + 'ListingFeatures'),
    LISTING_FEATURES.filter(([k]) => k !== 'moshav_kibbutz_only' || (!commercial && (moshav || s.listingFeatures.has(k)))), s.listingFeatures);
  // נפתח מעצמו כשיש בו בחירה
  const picked = more.some(([k]) => s.propertyFeatures.has(k)) || s.floorMin || s.floorMax || s.freeText || s.moveInSoon ||
    (!commercial && (s.sizeMin || s.sizeMax || s.moveInDate)) || (commercial && (s.restrooms || s.storage || s.mamad));
  if (picked && !box.open){ box.dataset.auto = '1'; box.open = true; }
}

/* הטקסט החופשי של החיפוש. מאז החיפוש במשפט אין שדה "עיר, שכונה או רחוב":
   מה שהיה נכתב בו הוא היום האזור שבמשפט - שם שכונה, יישוב, או טקסט
   שהשדה החכם זיהה ככתובת. חיפוש שמור (‏ssaCapture) ו-runSearch קוראים אותו
   מכאן. */
function mainFreeText(){
  const field = document.getElementById('searchFreeText');
  if (field) return (field.value || '').trim();
  if (!sentence) return '';
  const area = sentence.state().area || '';
  if (/^(hood|city|text):/.test(area)) return sentence.Core.areaLabel(area, sentence.areas(), {});
  return '';
}

function openModal(id, trigger){
  // ‏A3-2: עם הדגל, שני חלונות הסינון הם FilterSheet (‏openHomeFilterSheet)
  if (/^(residential|commercial)FilterModal$/.test(id) && v10On() && window.FilterSheet && sentence && sentence.loaded()){
    openHomeFilterSheet(trigger || document.activeElement);
    return;
  }
  const el = document.getElementById(id);
  if (/FilterModal$/.test(id) && v10On() && window.shukTrack) window.shukTrack('adv_filter_open', { deal: advDeal(), surface: 'home_modal' });
  // ‏P1-L: חלון סינון שנפתח שוב מתחיל בראש הגולל, לא במקום שבו נסגר
  const body = el.querySelector('.filter-modal-body');
  el.classList.add('open');
  // אחרי ההצגה: בגוף מוסתר (‏display:none) האיפוס לא נקלט
  if (body) body.scrollTop = 0;
}
function closeModal(id){ document.getElementById(id).classList.remove('open'); }
document.querySelectorAll('[data-close-modal]').forEach(el=>{
  el.addEventListener('click', ()=> closeModal(el.dataset.closeModal));
});
document.querySelectorAll('.filter-modal-overlay').forEach(overlay=>{
  overlay.addEventListener('click', (e)=>{ if (e.target === overlay) overlay.classList.remove('open'); });
});
/* ‏Escape סוגר את מודאל הסינון הפתוח, כמו בכל שאר המודאלים בעמוד (תפריט
   הנגישות, המבזקים, הסוכן החכם). שלושת מודאלי החיפוש היו היחידים שלא
   נסגרו כך — ובמקלדת זו הדרך שמנסים ראשונה. הסגירה בלבד ובלי חיפוש:
   ‏Escape הוא "התחרטתי", וזה בדיוק ההבדל בינו לבין "הצגת תוצאות". */
document.addEventListener('keydown', (e)=>{
  if (e.key !== 'Escape') return;
  const open = document.querySelector('.filter-modal-overlay.open');
  if (open) open.classList.remove('open');
});

/* "הצגת תוצאות" בשני מודאלי הסינון = הרצת חיפוש.
   עד כאן הכפתור היה ‎data-close-modal‎ בלבד: הוא סגר את המודאל ותו לא, והמצב
   שנבחר בו (חדרים, סוג נכס, מחיר) נכנס לתוקף רק בלחיצה *נוספת* על כפתור
   החיפוש שבסרגל. מי שסימן/ה "3 חדרים · גג/פנטהאוז" ולחץ/ה "הצגת תוצאות"
   ראה/תה את המודאל נסגר ואת אותה תצוגה בדיוק — כלומר "כלום לא קרה" —
   ולמד/ה לחפש פעמיים. ‏runSearch() סוגרת בעצמה כל מודאל סינון פתוח, ולכן
   הלחיצה הזו עושה את שתי הפעולות. */
document.getElementById('rApplyFilters')?.addEventListener('click', ()=>{
  if (sentence && sentence.loaded()) applyAdvancedFilters(); else runSearch();
});
document.getElementById('cApplyFilters')?.addEventListener('click', ()=>{
  if (sentence && sentence.loaded()) applyAdvancedFilters(); else runSearch();
});

document.querySelectorAll('#rClearFilters, #cClearFilters').forEach(b => b.addEventListener('click', e => {
  if (e.isTrusted && v10On() && window.shukTrack) window.shukTrack('adv_filter_clear', { deal: advDeal(), surface: 'home_modal' });
}));
document.getElementById('rClearFilters').addEventListener('click', ()=>{
  searchState.r = { priceMin:null, priceMax:null, rooms:new Set(), ptypes:new Set(), listingFeatures:new Set(), propertyFeatures:new Set(), condition:'', projectStatus:'', floorMin:null, floorMax:null, sizeMin:null, sizeMax:null, moveInDate:'', moveInSoon:false, freeText:'', ppsqmMin:null, ppsqmMax:null, newOnly:false };
  document.getElementById('rNewOnly').checked = false;
  ['rPriceMin','rPriceMax','rFloorMin','rFloorMax','rSizeMin','rSizeMax','rMoveInDate','rFreeText','rPpsqmMin','rPpsqmMax'].forEach(id=> document.getElementById(id).value='');
  document.getElementById('rCondition').value=''; document.getElementById('rProjectStatus').value='';
  document.getElementById('rMoveInSoon').checked=false; document.getElementById('rBuiltSizeToggle').checked=false;
  initFilterModals();
});
document.getElementById('cClearFilters').addEventListener('click', ()=>{
  searchState.c = { deal:'', priceMin:null, priceMax:null, rooms:new Set(), ptypes:new Set(), listingFeatures:new Set(), propertyFeatures:new Set(), projectStatus:'', floorMin:null, floorMax:null, sizeMin:null, sizeMax:null, restrooms:'', storage:'', mamad:'', moveInDate:'', moveInSoon:false, freeText:'', ppsqmMin:null, ppsqmMax:null };
  ['cPriceMin','cPriceMax','cFloorMin','cFloorMax','cSizeMin','cSizeMax','cMoveInDate','cFreeText','cPpsqmMin','cPpsqmMax'].forEach(id=> document.getElementById(id).value='');
  document.getElementById('cProjectStatus').value='';
  document.getElementById('cMoveInSoon').checked=false;
  initFilterModals();
});

function collectFormValues(){
  searchState.r.priceMin = document.getElementById('rPriceMin').value || null;
  searchState.r.priceMax = document.getElementById('rPriceMax').value || null;
  searchState.r.condition = document.getElementById('rCondition').value;
  searchState.r.projectStatus = document.getElementById('rProjectStatus').value;
  searchState.r.floorMin = document.getElementById('rFloorMin').value || null;
  searchState.r.floorMax = document.getElementById('rFloorMax').value || null;
  searchState.r.sizeMin = document.getElementById('rSizeMin').value || null;
  searchState.r.sizeMax = document.getElementById('rSizeMax').value || null;
  searchState.r.moveInDate = document.getElementById('rMoveInDate').value;
  searchState.r.moveInSoon = document.getElementById('rMoveInSoon').checked;
  searchState.r.freeText = document.getElementById('rFreeText').value;
  searchState.r.ppsqmMin = document.getElementById('rPpsqmMin').value || null;
  searchState.r.ppsqmMax = document.getElementById('rPpsqmMax').value || null;
  searchState.r.newOnly = document.getElementById('rNewOnly').checked;

  searchState.c.priceMin = document.getElementById('cPriceMin').value || null;
  searchState.c.priceMax = document.getElementById('cPriceMax').value || null;
  searchState.c.projectStatus = document.getElementById('cProjectStatus').value;
  searchState.c.floorMin = document.getElementById('cFloorMin').value || null;
  searchState.c.floorMax = document.getElementById('cFloorMax').value || null;
  searchState.c.sizeMin = document.getElementById('cSizeMin').value || null;
  searchState.c.sizeMax = document.getElementById('cSizeMax').value || null;
  searchState.c.moveInDate = document.getElementById('cMoveInDate').value;
  searchState.c.moveInSoon = document.getElementById('cMoveInSoon').checked;
  searchState.c.freeText = document.getElementById('cFreeText').value;
  searchState.c.ppsqmMin = document.getElementById('cPpsqmMin').value || null;
  searchState.c.ppsqmMax = document.getElementById('cPpsqmMax').value || null;
}

function countActiveFilters(){
  const s = searchState.activeTab === 'commercial' ? searchState.c : searchState.r;
  let n = 0;
  if (searchState.hasAi) n++;
  if (s.priceMin || s.priceMax) n++;
  if (s.rooms.size) n++;
  if (s.ptypes.size) n++;
  if (s.listingFeatures.size) n++;
  if (s.propertyFeatures.size) n++;
  if (s.floorMin || s.floorMax) n++;
  if (s.sizeMin || s.sizeMax) n++;
  if (s.moveInDate || s.moveInSoon) n++;
  if ('condition' in s && s.condition) n++;
  if (s.projectStatus) n++;
  if (s.freeText) n++;
  // במסחרי "מכירה"/"השכרה" הוא סינון לכל דבר מאז ש"הכול" הוא ברירת המחדל
  if (s.deal) n++;
  return n;
}

/* שמות שכונות יושבים בטבלה נפרדת (properties.neighborhood_id → neighborhoods),
   ולכן "גבעת המורה" לא ניתן לפתרון בשאילתה אחת על properties בלבד: קודם
   מתרגמים את הטקסט לרשימת מזהי שכונות, ואז מצרפים אותה לאותו or של המיקום.
   כישלון כאן לא מפיל את החיפוש — פשוט מוותרים על התאמת השכונה. */
async function matchingNeighborhoodIds(text){
  if (!sb) return [];
  try{
    const [{ data, error }, spec] = await Promise.all([
      sb.from('neighborhoods').select('id, city_id').ilike('name', `%${text}%`).limit(20),
      marketFilterSpec(),
    ]);
    if (error) throw error;
    return (data || []).filter(n => inMarket(spec, n.city_id)).map(n => n.id);
  } catch(e){
    console.warn('התאמת שכונה לחיפוש נכשלה:', e);
    return [];
  }
}

/* תיבת החיפוש הראשית מבקשת "עיר, שכונה או רחוב", אבל השאילתה חיפשה את
   הטקסט ב-title בלבד. התוצאה: נכס שכתובתו היא בדיוק מה שהוקלד לא נמצא,
   בעוד נכס שבמקרה יש את המילה בכותרתו — ואין לו קשר למקום — כן הוצג,
   על המפה ובתוצאות. כאן הטקסט נפרש על שדות המיקום האמיתיים (עיר, רחוב,
   כתובת, שכונה) לצד הכותרת והתיאור.
   הניקוי חובה: הפסיק, הסוגריים והמרכאות הם תחביר של or/ilike ב-PostgREST,
   וטקסט חופשי שמכיל אותם היה שובר את השאילתה כולה (ואז "שגיאה בחיפוש"). */
async function locationOrFilter(rawText){
  const safe = rawText.replace(/[,()"'\\*%.]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!safe) return '';
  const like = `*${safe}*`;
  const ors = [
    `title.ilike.${like}`,
    `description.ilike.${like}`,
    `city.ilike.${like}`,
    `street.ilike.${like}`,
    `address.ilike.${like}`,
  ];
  /* ‏street_key (‏20271031230000, ‏docs/street-registry.md): "העלייה", "העליה"
     ו"רחוב העלייה" מוצאים את הרחוב ששמור כ"עלייה". מפתח של הביטוי כולו, ובביטוי
     של כמה מילים גם של כל מילה ארוכה משלוש אותיות - עד שלושה נוספים, כדי
     שהכתובת תישאר קצרה. ‏streetKeyTerms מנקה את מה ש-PostgREST קורא כתחביר. */
  if (!streetKeyMissing) streetKeyTerms(safe).forEach(k => ors.push(`street_key.eq.${k}`));
  const hoodIds = await matchingNeighborhoodIds(safe);
  if (hoodIds.length) ors.push(`neighborhood_id.in.(${hoodIds.join(',')})`);
  return ors.join(',');
}

/* האתר עולה תוך שניות והמיגרציה דקות אחריו (‏docs/netlify-usage.md): עד
   שהעמודה קיימת PostgREST מחזיר 42703, ואז מחפשים שוב בלי המפתח - כמו
   עד היום - ולא נכשלים. */
let streetKeyMissing = false;
const isStreetKeyMissing = err => !!err && (err.code === '42703' || /street_key/.test(String(err.message || '')));

function streetKeyTerms(safe){
  const SC = window.SearchCore;
  if (!SC || !SC.streetNameKey) return [];
  const clean = k => String(k || '').replace(/[,()"'\\*%.:]/g, '').trim();
  const keys = [clean(SC.streetNameKey(safe))];
  const words = safe.split(' ');
  if (words.length > 1){
    words.filter(w => w.length > 3 && !/^(רחוב|שדרות|שדרת)$/.test(w)).slice(0, 3)
      .forEach(w => keys.push(clean(SC.streetNameKey(w))));
  }
  return [...new Set(keys.filter(Boolean))].slice(0, 4);
}

/* התאמה מדויקת קודם: נכס שהטקסט כמו שהוקלד מופיע בכותרת, ברחוב או בכתובת
   שלו, לפני נכס שנמצא רק דרך מפתח הרחוב. ‏sort יציב - בתוך כל קבוצה נשאר
   הסדר של השרת (מקודמים, ואז החדשים). */
function exactTextFirst(rows, rawText){
  const q = String(rawText || '').trim().toLowerCase();
  if (!q) return rows;
  const exact = p => [p.title, p.street, p.address].some(v => String(v || '').toLowerCase().includes(q));
  return rows.slice().sort((a, b) => Number(exact(b)) - Number(exact(a)));
}

/* חיפוש שכבר רץ. שתי לחיצות רצופות (או "הצגת תוצאות" ומיד אנטר בשדה) שלחו
   שתי שאילתות במקביל, ומי שחזרה שנייה — לא בהכרח האחרונה שנשלחה — היא זו
   שציירה את המפה. הדגל חוסם את השנייה במקום לנצח בה. */
let searchRunning = false;

/* סימון חזותי לכך שהחיפוש בדרך. בלעדיו הלחיצה על כפתור החיפוש (או על
   "הצגת תוצאות") היא פעולה בלי שום משוב עד שהתוצאות חוזרות — וברשת איטית
   זה נקרא "כלום לא קרה". */
function setSearchBusy(on){
  document.querySelectorAll('#rApplyFilters, #cApplyFilters').forEach(btn=>{
    btn.classList.toggle('is-busy', !!on);
    btn.setAttribute('aria-busy', String(!!on));
    btn.disabled = !!on;
  });
}

async function runSearch(){
  if (searchRunning) return;
  searchRunning = true;
  setSearchBusy(true);
  try { await runSearchInner(); }
  finally { searchRunning = false; setSearchBusy(false); }
}

async function runSearchInner(){
  searchHasRun = true;
  collectFormValues();
  const badge = document.getElementById('filterCountBadge');
  const count = countActiveFilters();
  if (badge){
    badge.style.display = count ? 'inline-flex' : 'none';
    badge.textContent = count;
  }

  document.querySelectorAll('.filter-modal-overlay').forEach(m=>m.classList.remove('open'));

  const freeTextMain = mainFreeText();
  const isCommercial = searchState.activeTab === 'commercial';
  const s = isCommercial ? searchState.c : searchState.r;
  const dealType = isCommercial ? s.deal : searchState.activeTab;

  try{
    if (!sb) throw new Error('no supabase client');
    // אותן עמודות כמו loadProperties: תוצאות חיפוש מרונדרות באותם כרטיסים
    // (שורות + קרוסלה + מפה), וכשחסרו כאן images/size_sqm/city הן ירדו
    // לגרדיאנט ולטקסט ברירת המחדל ברגע שהמשתמש חיפש
    const marketSpec = await marketFilterSpec();
    let query = sb.from('properties').select(PROPERTY_SELECT)
      .eq('status', 'active')
      .eq('category', isCommercial ? 'commercial' : 'residential');
    // ‏"include" הוא in רגיל; "exclude" הוא or, ומתאחד עם החיפוש החופשי למטה
    if (marketSpec && marketSpec.mode === 'include') query = applyMarketFilter(query, marketSpec);
    const marketOr = marketOrFilter(marketSpec);
    // במסחרי מותר ש-dealType יהיה ריק ("הכול"), ואז לא מסננים לפי סוג
    // העסקה כלל. בלי התנאי הזה הבחירה ב"מסחרי" הייתה תמיד מוסיפה
    // deal_type='sale' ומחזירה רק את נכסי המכירה מתוך המלאי המסחרי.
    if (dealType) query = query.eq('deal_type', dealType);

    // סינון השכונות הוא סינון מלא לכל דבר, ולא קיצור דרך לחיפוש חופשי:
    // "מרכז העיר" מזוהה כאן לפי מזהה ולא לפי טקסט, ולכן הוא לא סוחף איתו
    // נכסים שהמילים האלה מופיעות בכותרת שלהם. כמה שכונות = ‏in ולא eq.
    if (hoodState.selected.size) query = query.in('neighborhood_id', [...hoodState.selected]);
    // ‏price_total: מחיר למ״ר כפול השטח, כדי שחנות ב-140 ₪ למ״ר לא תעבור "עד 5,000" (docs/price-unit.md)
    if (s.priceMin) query = query.gte('price_total', s.priceMin);
    if (s.priceMax) query = query.lte('price_total', s.priceMax);
    if (s.rooms.size) query = query.in('rooms', Array.from(s.rooms).map(r=>r === '+6' ? 6 : parseFloat(r)));
    if (s.ptypes.size) query = query.in('property_type', Array.from(s.ptypes));
    if (s.floorMin) query = query.gte('floor', s.floorMin);
    if (s.floorMax) query = query.lte('floor', s.floorMax);
    if (s.sizeMin) query = query.gte('size_sqm', s.sizeMin);
    if (s.sizeMax) query = query.lte('size_sqm', s.sizeMax);
    if (!isCommercial && s.condition) query = query.eq('condition', s.condition);
    if (s.projectStatus) query = query.eq('project_status', s.projectStatus);
    if (s.moveInSoon) query = query.eq('move_in_soon', true);
    if (s.moveInDate) query = query.gte('move_in_date', s.moveInDate);
    if (isCommercial){
      if (s.restrooms) query = query.eq('restrooms_location', s.restrooms);
      if (s.storage) query = query.eq('storage_location', s.storage);
      if (s.mamad) query = query.eq('mamad_location', s.mamad);
    }
    // המסננים הנגזרים הופכים לתנאי על העמודה; מה שנשאר הוא דגל אמיתי
    // במערך ‎features‎ ונבדק ב-contains אחד, כמו קודם.
    [...s.listingFeatures].forEach(code=>{
      const apply = DERIVED_LISTING_FILTERS[code];
      if (apply) query = apply(query);
    });
    const allFeatures = [
      ...[...s.listingFeatures].filter(code => !DERIVED_LISTING_FILTERS[code]),
      ...s.propertyFeatures,
    ];
    if (allFeatures.length) query = query.contains('features', allFeatures);
    const freeText = (s.freeText || freeTextMain).trim();
    const textOr = freeText ? await locationOrFilter(freeText) : null;
    if (textOr && marketOr) query = query.or(`and(or(${marketOr}),or(${textOr}))`);
    else if (textOr)        query = query.or(textOr);
    else if (marketOr)      query = query.or(marketOr);

    /* מסנן ההדמיות הוא היחיד שלא יושב על עמודה ב-properties: ההדמיות הן
       טבלה נפרדת, ולכן הוא מתורגם לרשימת מזהים ומצורף כ-in. הרשימה קטנה
       מטבעה (הדמיות נוצרות לנכסי Premium בלבד) והיא נשלפת פעם אחת לעמוד.
       ‏in על מערך ריק היה מחזיר שגיאה, ולכן אפס נכסים עם הדמיה נענה כאן
       ברשימה ריקה — שהיא התשובה הנכונה, ולא שגיאת חיפוש. */
    let aiIds = null;
    if (searchState.hasAi){
      aiIds = [...await PropertyCard.allVisualizedIds(sb)];
      if (!aiIds.length){ renderPropertyGrid([], true); revealSearchResults(); return; }
      query = query.in('id', aiIds);
    }

    const { data, error } = await query
      .order('is_promoted', { ascending:false })
      .order('created_at', { ascending:false })
      .limit(PROPERTY_LIMIT);
    if (error && textOr && !streetKeyMissing && isStreetKeyMissing(error)){
      streetKeyMissing = true;
      return runSearchInner();
    }
    if (error) throw error;
    const results = exactTextFirst(keepMarketRows(data || [], marketSpec), freeText).map(shapeProperty);
    renderPropertyGrid(results, true);
    /* חיפוש מהסרגל גובר על תגיות המדף ומכבה אותן. מאז שגם הן מסננות את
       המפה יש שני מסננים שמתחרים על אותם פינים, ותגית שנשארה דלוקה הייתה
       אומרת "מסומנים על המפה שלמעלה" מעל מפה שמציגה משהו אחר לגמרי.
       הכיבוי מגיע בחזרה לכאן דרך ppShelfToMap, ושם הוא נעצר ב-searchRunning
       — החיפוש הזה עדיין רץ, ואין מה להריץ שוב. */
    ppShelfFiltered = false;
    propsShelf.selectTag('');
    /* אחרי שהתוצאות חזרו ולא ברגע הלחיצה: חיפוש שהחזיר אפס הוא הממצא
       המעניין כאן — הוא מראה מה מחפשים אצלנו ולא מוצאים. */
    if (window.shukTrack) shukTrack('search', {
      search_term: freeTextMain,
      deal_type: dealType || 'all',
      category: isCommercial ? 'commercial' : 'residential',
      filter_count: count,
      result_count: results.length,
    });
    /* ‏ואותו אירוע גם למסד, שמזין את הדשבורד. מחוץ ל-if: ‏shukTrack חסר
       פירושו שחוסם פרסומות מנע את events.js, וזה בדיוק המקרה שבגללו
       המונה הזה קיים.

       **‏`fallback` ולא `bar`.** השם הקודם נקרא בדשבורד "סרגל החיפוש",
       ואין סרגל חיפוש: מאז החיפוש במשפט אין ב-`index.html` לא
       ‏`#searchFreeText`, לא `#searchBtn` ולא `#dealTypeSelect`.
       ‏`runSearch()` היא המסלול שרץ כש-`SentenceSearch` **נחסם** ונופלים
       ל-`applyDeepLinkFilters()`, ולכן שורה כאן אומרת "הסקריפט של המשפט
       לא נטען אצל מישהו" - מידע שימושי בפני עצמו, בשם נכון. */
    logSearchToDb({
      source: 'fallback',
      term: freeTextMain,
      dealType: dealType || 'all',
      category: isCommercial ? 'commercial' : 'residential',
      filterCount: count,
      resultCount: results.length,
    });
    // רגע הכניסה הטבעי לתצוגה המפוצלת: מהחיפוש הראשון ואילך יש תוצאות
    // להשוות מול המפה. נפתחת פעם אחת בלבד ורק למי שעוד לא בחר/ה בעצמו/ה —
    // מי שסגר/ה את הפאנל לא ימצא אותו פתוח שוב.
    if (!splitPrefSet && splitSupported()) setSplitView(true);
    revealSearchResults();
  } catch(e){
    console.warn('חיפוש נכשל:', e);
    showSearchError();
  }
}

// גלילה לתוצאות רק כשהן באמת מתחת לקפל — במסך רגיל השורות מציצות מתחת
// למפה מיד, וגלילה אוטומטית הייתה דוחפת את המפה עצמה אל מחוץ למסך
function revealSearchResults(explicit){
  const section = document.getElementById('searchResults');
  if (!section || section.hidden) return;
  /* ‏home-scroll ב (1.11): לחיצה מפורשת על "הצג X נכסים" כשהתוצאות כבר נראות הייתה no-op שקט (בדיקת
     הגלילה שלמטה החליטה שאין צורך). עכשיו תמיד: הכותרת לראש המסך, ואם היא כבר שם - הבהוב קצר שלה.
     והפוקוס עובר אליה, בשביל קוראי מסך */
  if (explicit){
    requestAnimationFrame(()=>{
      const title = document.getElementById('searchResultsTitle');
      const header = document.querySelector('header.site');
      const hb = header && getComputedStyle(header).position !== 'static' ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
      const top = (title || section).getBoundingClientRect().top;
      if (splitOn && splitSupported()){ /* התוצאות בפאנל שליד המפה - רק ההבהוב */ }
      else if (Math.abs(top - hb) > 24) scrollToSearchResults();
      if (title){
        title.classList.remove('is-flash'); void title.offsetWidth; title.classList.add('is-flash');
        setTimeout(()=> title.classList.remove('is-flash'), 700);
        if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
        title.focus({ preventScroll:true });
      }
    });
    return;
  }
  // בתצוגה המפוצלת התוצאות כבר מול העיניים, בפאנל שלצד המפה — גלילה אל
  // העותק שמתחת הייתה דוחפת את שתיהן אל מחוץ למסך בדיוק ברגע החיפוש
  if (splitOn && splitSupported()) return;
  /* גוללים כשהשורה הראשונה לא כולה במסך. עד 29.10 הבדיקה הייתה על הכותרת בלבד (מתחת ל-90%
     מהגובה): במחשב הכותרת "תוצאות החיפוש" הציצה בתחתית המסך, ולכן לא חיפוש קולי ולא "הצג N
     נכסים" גללו - והגולש/ת ראה/תה רק את הכותרת (דיווח של תומר מהפריוויו) */
  requestAnimationFrame(()=>{
    const first = document.querySelector('#searchResultsRows > *');
    const bottom = (first || section).getBoundingClientRect().bottom;
    if (section.getBoundingClientRect().top < 0 && bottom > 0) return;   // כבר בתוך התוצאות
    if (bottom > window.innerHeight || section.getBoundingClientRect().top > window.innerHeight * 0.6) scrollToSearchResults();
  });
}

function showSearchError(){
  // בלי איפוס התצוגות, הודעת השגיאה מופיעה מעל המפה והשורות של החיפוש
  // הקודם — כלומר מעל נכסים שאין להם קשר למה שהמשתמש ביקש עכשיו
  renderMap([]);
  const section = document.getElementById('searchResults');
  const rows = document.getElementById('searchResultsRows');
  const countEl = document.getElementById('searchResultsCount');
  const titleEl = document.getElementById('searchResultsTitle');
  if (section && rows){
    // הכותרת חוזרת מ"הנכסים שבתחום המפה" אם החיפוש נכשל בזמן שהמצב ההוא פעיל.
    // הטקסט נכתב לפני שהסקציה נחשפת, כדי שלא יהבהב "תוצאות החיפוש" ואז כותרת אחרת.
    if (titleEl) titleEl.textContent = 'תוצאות החיפוש';
    section.hidden = false;
    if (countEl) countEl.textContent = '';
    rows.innerHTML = '<div class="sr-empty">שגיאה בחיפוש - נסו שוב</div>';
  }
}

/* שורת נכס אחת. משותפת לשתי הרשימות שמציגות תוצאות — השורות שמתחת למפה
   והפאנל המפוצל שלצדה — כדי ששתיהן יציגו בדיוק את אותו מידע ויגיבו באותה
   דרך. data-prop-id הוא מה שמקשר שורה לפין שלה (ראו hotSplitRow). */
/* כותרת ומחיר כטקסט הקישור, לא רק aria-label. מחיר חסר אינו "₪0". */
function pcLinkText(p){
  const title = String(p.title || p.property_type || 'נכס').replace(/\s+/g, ' ').trim() || 'נכס';
  const n = Number(p.price);
  const price = Number.isFinite(n) && n > 0
    ? '₪' + n.toLocaleString('he-IL') + (p.deal_type === 'rent' ? ' לחודש' : '')
    : '';
  return price ? title + ' · ' + price : title;
}
/* המחיר בשורת תוצאה: המספר בשורה, והיחידה ("למ״ר לחודש + מע״מ") מתחתיו בקטן.
   ‏priceLabel נשארת מילה אחת לפינים ולבלונים; כאן יש רוחב לשני חלקים. */
function srPriceHtml(p){
  const vat = p.category === 'commercial' && p.price_includes_vat !== true ? ' + מע״מ' : '';
  const unit = priceUnitOf(p);
  const per = unit === 'sqm' ? (p.deal_type === 'rent' ? 'למ״ר לחודש' : 'למ״ר') : unit === 'month' ? 'לחודש' : '';
  const tail = (per + vat).trim();
  return '₪' + Number(p.price).toLocaleString('he-IL') + (tail ? `<span class="sr-unit">${escAttr(tail)}</span>` : '');
}

function buildSearchRow(p, i){
  const row = document.createElement('article');
  row.className = 'sr-row';
  row.dataset.propId = p.id;
  row.innerHTML = `
    <a class="pc-link" href="/property?id=${encodeURIComponent(p.id)}"><span class="pc-link-text">${escAttr(pcLinkText(p))}</span></a>
    <div class="sr-thumb">${(hasPhoto(p) && typeof ListingMedia !== 'undefined')
      ? ListingMedia.imgTag(p.images[0], p, {
          className: 'pc-photo', widths: [400, 800, 1200], srcWidth: 800,
          sizes: '(min-width:760px) 152px, 104px', width: 800, height: 500, lazy: true,
        })
      : (hasPhoto(p) ? `<img class="pc-photo" src="${escAttr(cardImgUrl(p.images[0], 800))}" alt="" width="800" height="500" loading="lazy">` : '')}${thumbFallback(p)}${isPromoted(p) ? '<span class="ribbon">מקודם</span>' : ''}</div>
    <div class="sr-body">
      <div class="sr-title">${escAttr(p.title)}</div>
      <div class="sr-meta"><span>${escAttr(locationLabel(p))}</span>${p.property_type ? `<span>${escAttr(p.property_type)}</span>` : ''}${p.agency_name ? `<span>${escAttr(p.agency_name)}</span>` : ''}</div>
      ${PropertyCard.factsHtml(p)}
    </div>
    <div class="sr-side">
      <span class="sr-deal" data-deal="${dealKind(p)}">${dealBadge(p)}</span>
      <span class="sr-price">${srPriceHtml(p)}</span>
    </div>`;
  /* ‏A-SEO-2: ‏<a> אמיתי שנמתח על השורה (‏.pc-link), במקום ‏role="link"‎ וניווט ב-JS -
     גוגל רואה את הקישור, ולשונית חדשה ותפריט הקשר עובדים. ‏P1-M: המקור נרשם לפני הניווט */
  row.querySelector('.pc-link').addEventListener('click', ()=>{
    const box = row.closest('[data-browse]');
    if (box && window.shukBrowseMark) shukBrowseMark(box.getAttribute('data-browse'), p.id);
  });
  return row;
}

/* שורות התוצאות שמיד מתחת למפה. אותה רשימה שמזינה את הפינים, ולכן כל שורה
   כאן היא פין על המפה שמעליה — כולל אותה תגית צבע לסוג העסקה.

   שני מצבים לאותה סקציה, ובכוונה אותה סקציה: היא היחידה בדף שיושבת בין
   ה-hero לבין המבזק ותיבת הנכסים, ולכן היא המקום
   היחיד שבו "מיד מתחת למפה" נכון.
     ‏1. תוצאות חיפוש — מה שהשאילתה החזירה.
     ‏2. תחום המפה (‏mapView) — מה שנמצא כרגע בתוך המסגרת הנראית, אחרי
        שהגולש/ת הזיז/ה או הגדיל/ה את המפה. ראו updateMapViewRows. */
const MAP_VIEW_MAX_ROWS = 60;   // מעבר לזה הגלילה ארוכה מלהיות שימושית

/* ‏הכתובת שבה נטען הדף. עמודי התוצאות מוגשים מ-index.html לפי
   הפרמטרים, ולכן הכותרת שמוזרקת להם תקפה רק כל עוד הפרמטרים לא השתנו:
   מי שהגיע/ה ל-"דירות 4 חדרים למכירה" ואז שינה/תה את המסננים מקבל/ת שוב
   "תוצאות החיפוש", ולא כותרת שמתארת חיפוש אחר. */
/* ‏var ולא const, מאותה סיבה שכתובה ב-CLAUDE.md על כינויי הבריחה: ‎const‎
   אינו מורם, וקריאה שתקדים את השורה הזו הייתה **זורקת** ומפילה את רשימת
   התוצאות. עם ‎var‎ היא מקבלת ‎undefined‎, והכותרת נופלת ל"תוצאות החיפוש". */
var LANDING_SEARCH = location.search;

/* ‏הכותרת של עמוד התוצאות, כפי ש-netlify/edge-functions/search-pages.ts
   הזריקה אותה. **הדף אינו מחזיק עותק של הרשימה** — הוא קורא את מה שנכתב
   לו. שתי רשימות שצריכות להסכים הן רשימה אחת שמתיישנת. */
/* ‏סוג הנכס שעמוד התוצאות נפתח עליו (‏shuk-search-type מ-search-pages.ts):
   "דירות למכירה" נפתח על "דירות" ולא על כל המלאי. ריק = אין. */
function landingSearchType(){
  const el = document.querySelector('meta[name="shuk-search-type"]');
  const v = el ? (el.content || '').trim() : '';
  return v === 'flats' ? v : '';
}

function searchLandingHeading(){
  if (location.search !== LANDING_SEARCH) return '';
  // ‏"הכול" בשורת סוג הנכס מחזיר את אותה כתובת, אבל כבר לא "דירות"
  const lt = landingSearchType();
  if (lt && sentence && sentence.state().type !== lt) return '';
  const el = document.querySelector('meta[name="shuk-search-heading"]');
  return el ? (el.content || '').trim().slice(0, 80) : '';
}

// השורות נטענות במנות (‏renderSearchRows, docs/image-sizes.md)
const SR_PAGE_SIZE = 20;

/* ---------- מיון השורות ----------
   ‏"מומלצים" הוא הסדר שהרשימה הגיעה בו (מקודמים ומדיה קודם). המחיר הוא
   SearchCore.comparablePrice - מחיר למ״ר כפול השטח, כמו בסינון התקציב -
   ונכס בלי מחיר יורד לסוף בשני הכיוונים. הבחירה נשמרת לביקור (‏sessionStorage),
   כדי שחזרה מדף נכס לא תאפס אותה. */
const SR_SORTS = ['default', 'new', 'price-asc', 'price-desc'];
const SR_SORT_KEY = 'srSort';
let srSort = 'default';
try { const v = sessionStorage.getItem(SR_SORT_KEY); if (SR_SORTS.includes(v)) srSort = v; } catch(e){ /* בלי אחסון - ברירת המחדל */ }
let srLastRender = null;

function sortSearchRows(list){
  /* v10 (סבב 4 חלק 3 §8): נכס עם תמונה לפני נכס בלי - רק כשובר שוויון. במיון ברירת
     המחדל מיד אחרי המקודמים; במיון מפורש (מחיר, חדש) רק כשהמפתח שווה */
  const ph = v10On() ? (p => hasPhoto(p) || !!p.video_poster_url ? 1 : 0) : (() => 0);
  if (srSort === 'new'){
    const t = p => Date.parse(p.created_at) || 0;
    return list.slice().sort((a, b) => (t(b) - t(a)) || (ph(b) - ph(a)));
  }
  if (srSort === 'price-asc' || srSort === 'price-desc'){
    const dir = srSort === 'price-asc' ? 1 : -1;
    const val = p => { const n = SearchCore.comparablePrice(p); return n !== null && isFinite(n) && n > 0 ? n : null; };
    return list.slice().sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return ((x === null) - (y === null)) || (ph(b) - ph(a));
      return ((x - y) * dir) || (ph(b) - ph(a));
    });
  }
  if (v10On()) return list.slice().sort((a, b) => (!!isPromoted(b) - !!isPromoted(a)) || (ph(b) - ph(a)));
  return list;
}

(function wireSearchSort(){
  const el = document.getElementById('srSort');
  if (!el) return;
  el.value = srSort;
  el.addEventListener('change', ()=>{
    srSort = SR_SORTS.includes(el.value) ? el.value : 'default';
    try { sessionStorage.setItem(SR_SORT_KEY, srSort); } catch(e){ /* רק לביקור הזה */ }
    if (srLastRender) renderSearchRows(...srLastRender);
  });
})();
/* עיר של שוק אחר ("טבריה" באתר של עפולה): ההודעה והכפתור לאתר שלה יושבים
   מעל התוצאות. השורה "הבנתי" שמתחת לשדה החיפוש נשארת מאחור ברגע שהדף
   נגלל לתוצאות, וגולשים לא ראו אותה (דיווח של תומר, 19.12.2026). */
function renderAwayBanner(on){
  const box = document.getElementById('srAway');
  if (!box) return;
  // רק מעל הרשימה של המשפט עצמו: תגית במדף ואזור מצויר מציגים רשימה אחרת
  const away = on && sentence && sentence.away ? sentence.away() : null;
  box.hidden = !away;
  if (!away) return;
  box.querySelector('.sr-away-text').textContent = away.text;
  const a = box.querySelector('.sr-away-go');
  a.hidden = !away.link;
  if (away.link){ a.href = away.link.href; a.querySelector('span').textContent = away.link.text; }
}

function renderSearchRows(properties, isSearchResult, { mapView = false, sentenceList = false } = {}){
  const section = document.getElementById('searchResults');
  const rows = document.getElementById('searchResultsRows');
  const countEl = document.getElementById('searchResultsCount');
  const titleEl = document.getElementById('searchResultsTitle');
  if (!section || !rows) return;

  if (!isSearchResult){
    section.hidden = true;
    rows.innerHTML = '';
    return;
  }

  // הכותרת אומרת מאיפה הרשימה הגיעה. "תוצאות החיפוש" מעל רשימה שנוצרה
  // מגרירה של המפה — ובלי שאיש חיפש דבר — היא כותרת שמשקרת.
  // זו כותרת h2. ה-H1 של עמוד התוצאות מוזרק בשרת (search-pages.ts) ואינו
  // נכתב כאן, כדי שלא יופיעו שתי כותרות ראשיות ולא יהבהב הטקסט הגנרי.
  if (titleEl) titleEl.textContent = mapView ? 'הנכסים שבתחום המפה'
                                             : (searchLandingHeading() || 'תוצאות החיפוש');
  section.hidden = false;
  renderAwayBanner(sentenceList && !mapView);

  srLastRender = [properties, isSearchResult, { mapView, sentenceList }];
  // בתחום המפה מוצג רק מה שנכנס לרשימה שימושית; השאר נשאר על המפה, וההודעה
  // אומרת איך לצמצם אותו (להתקרב) במקום להעמיס מאות שורות על הטלפון.
  const sorted = sortSearchRows(properties);
  const shown = mapView ? sorted.slice(0, MAP_VIEW_MAX_ROWS) : sorted;

  if (countEl){
    if (mapView){
      const overflow = properties.length - shown.length;
      countEl.textContent = !properties.length
        ? ''
        : overflow > 0
          ? `${shown.length} מתוך ${properties.length} נכסים בתחום המפה - התקרבו כדי לצמצם`
          : properties.length === 1
            ? 'נכס אחד בתחום המפה'
            : `${properties.length} נכסים בתחום המפה`;
    } else {
      // נכס בלי קואורדינטות לא יכול לקבל פין, ולכן ההבטחה "מסומנים על המפה"
      // נכונה רק כשלכולם יש מיקום. אחרת נאמר במפורש כמה מהם על המפה, אחרת
      // המספר כאן מבטיח יותר פינים ממה שבאמת מצויר.
      const pinned = properties.filter(p => p.lat && p.lng).length;
      countEl.textContent = !properties.length ? ''
        : pinned === properties.length
          ? `${properties.length} נכסים תואמים · מסומנים על המפה שמעל`
          : `${properties.length} נכסים תואמים · ${pinned} מהם מסומנים על המפה`;
    }
  }
  rows.innerHTML = '';
  if (!shown.length){
    /* בתחום המפה "אין כאן כלום" הוא הוראה ולא מבוי סתום — מספיק להתרחק.
       בחיפוש זה ההפך: אפס תוצאות הוא רגע הכוונה הגבוה ביותר בכל המסך, כי מי
       שחיפש/ה בדיוק את זה ולא מצא/ה הוא/היא מי שכדאי לעדכן כשזה יעלה. */
    if (mapView){
      rows.innerHTML = '<div class="sr-empty">אין נכסים בתחום המפה הנוכחי. הזיזו את המפה או התרחקו כדי לראות עוד.</div>';
      return;
    }
    rows.innerHTML =
      '<div class="sr-empty">לא נמצאו נכסים התואמים את החיפוש. נסו להרחיב את הסינון או לחפש שכונה אחרת.' +
      '<div class="ssa-empty"><button type="button" class="ssa-cta" id="ssaEmptyBtn">' +
      BELL_SVG + ' עדכנו אותי כשיעלה נכס כזה</button>' +
      '<div class="bot-alt" id="botEmptyWrap"></div></div></div>';
    document.getElementById('ssaEmptyBtn').addEventListener('click', ssaOpen);
    renderEmptyBotLink();
    v10GabAlert(rows, 0);
    return;
  }

  /* ‏20 בכל פעם (‏docs/image-sizes.md): כל שורה מורידה תמונה, ו"דירות למכירה"
     הציג את כולן בבת אחת - בטלפון כ-25MB לפני שהגולש/ת גלל/ה. המפה
     והמונה עדיין מציגים את כל ההתאמות; רק השורות נטענות במנות. */
  let next = 0;
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'sr-more';
  const page = ()=>{
    const end = Math.min(shown.length, next + SR_PAGE_SIZE);
    for (let i = next; i < end; i++){
      rows.insertBefore(buildSearchRow(shown[i], i), more.parentNode ? more : null);
      // אותה פרסומת in-feed שקיימת בגריד — התוצאות עברו לכאן, וגם היא איתן
      if (i === 1 && shown.length > 2){
        const ad = document.createElement('div');
        ad.className = 'infeed-ad';
        ad.textContent = 'פרסומת - באנר רוחבי בין תוצאות החיפוש';
        rows.insertBefore(ad, more.parentNode ? more : null);
      }
    }
    next = end;
    const left = shown.length - next;
    if (left > 0){
      more.textContent = `הצגת עוד ${Math.min(left, SR_PAGE_SIZE)} נכסים (נשארו ${left})`;
      if (!more.parentNode) rows.appendChild(more);
    } else {
      if (more.parentNode) more.remove();
      if (!mapView) v10GabAlert(rows, shown.length);
    }
  };
  more.addEventListener('click', ()=>{
    const first = next;
    page();
    // הפוקוס עובר לשורה הראשונה שנוספה, ולא נשאר על כפתור שנעלם
    const row = rows.querySelectorAll('.sr-row > .pc-link')[first];
    if (row) row.focus({ preventScroll: true });
  });
  page();
}

/* ============================================================================
   הסוכן החכם — שמירת חיפוש והתראה על נכס מתאים

   הקריטריונים נלכדים מ-searchState בדיוק כפי ש-runSearch() קורא אותו, כדי
   שמה שנשמר יהיה מה שחיפשו. שני הבדלים מכוונים מול החיפוש החד-פעמי:

     ‏1. גלולות החדרים והמחיר הופכות לטווח שאפשר לערוך. "4 חדרים" הוא בחירה
        לרגע אחד; חיפוש שחי חודשיים כמעט תמיד מתכוון "4 עד 5".
     ‏2. מסנני המודעה (עם תמונה, מחיר שירד, סיור 3D) לא נשמרים. הם דרך לסנן
        מלאי קיים, לא דרישה מנכס שעוד לא פורסם — ונכס חדש בלי תמונה עדיין
        הנכס שחיכו לו.

   ‏הטקסט החופשי מתורגם כאן למזהי שכונות ולעיר, ולא נשמר כטקסט לחיפוש:
   ההתאמה בשרת היא על שדות מובנים בלבד. ראו docs/smart-search-agent.md.
   ========================================================================== */
const SAVED_SEARCH_FUNCTION_URL = SUPABASE_URL + '/functions/v1/saved-search-intake';

const ssaModal = document.getElementById('ssaModal');
const ssaForm  = document.getElementById('ssaForm');
const ssaDone  = document.getElementById('ssaDone');
const ssaErrorEl = document.getElementById('ssaError');

// צילום הקריטריונים ברגע פתיחת הבלון — לא בשליחה. מה שמסוכם על המסך הוא
// מה שיישמר, גם אם המשתמש/ת ישנה את הסינון מאחורי הבלון.
let ssaSnapshot = null;
let ssaChannel = 'whatsapp';

const SSA_DEAL_LABELS = { sale:'למכירה', rent:'להשכרה' };

/* רשימת הערים מגיעה מטבלת השכונות שכבר נטענה, ולכן אין כאן קריאה נוספת.
   טקסט חופשי שהוא שם עיר נשמר כעיר; טקסט שהוא שם שכונה תורגם כבר למזהה. */
function ssaCityFromText(text){
  if (!text) return null;
  const needle = text.trim();
  const cities = [...new Set(hoodState.rows.map(h => h.city).filter(Boolean))];
  return cities.find(c => c === needle || c.includes(needle) || needle.includes(c)) || null;
}

async function ssaCapture(){
  collectFormValues();
  const isCommercial = searchState.activeTab === 'commercial';
  const s = isCommercial ? searchState.c : searchState.r;
  const dealType = isCommercial ? s.deal : searchState.activeTab;
  const freeText = (s.freeText || mainFreeText() || '').trim();

  // סינון השכונות מנצח את הטקסט: זו בחירה מפורשת לפי מזהה, ולא ניחוש.
  let hoodIds = [];
  if (hoodState.selected.size) hoodIds = [...hoodState.selected];
  else if (freeText) hoodIds = await matchingNeighborhoodIds(freeText);

  // עיר נשמרת רק כשלא זוהתה שכונה — אחרת החיפוש היה מתרחב מ"רובע יזרעאל"
  // ל"כל עפולה" בלי שמישהו ביקש.
  const city = hoodIds.length ? null : ssaCityFromText(freeText);

  // '+6' פירושו "6 ומעלה", כלומר מינימום בלי מקסימום
  const roomVals = [...s.rooms].map(r => r === '+6' ? 6 : parseFloat(r)).filter(n => !isNaN(n));
  const openEnded = s.rooms.has('+6');

  ssaSnapshot = {
    // ‏saved_searches.deal_type מוגבל ב-check ל-'sale'/'rent' ומנוע ההתאמה
    // משווה אותו לנכס בשוויון פשוט, כלומר חיפוש שמור לא יכול לעקוב אחרי
    // שני סוגי העסקה יחד. חיפוש מסחרי במצב "הכול" נשמר לכן כ-'sale' —
    // אותה ברירת מחדל שה-RPC מחיל ממילא — והסיכום בבלון מציג אותה
    // במפורש ("למכירה"), כדי שמה שנשמר יהיה מה שרואים לפני השמירה.
    deal_type: dealType || 'sale',
    category: isCommercial ? 'commercial' : 'residential',
    cities: city ? [city] : [],
    neighborhood_ids: hoodIds,
    property_types: [...s.ptypes],
    // רק מאפייני הנכס עצמו. מסנני המודעה נשארים בחיפוש החד-פעמי.
    required_features: [...s.propertyFeatures],
    min_size_sqm: s.sizeMin ? Number(s.sizeMin) : null,
    max_size_sqm: s.sizeMax ? Number(s.sizeMax) : null,
    min_floor: s.floorMin !== null && s.floorMin !== '' ? Number(s.floorMin) : null,
    max_floor: s.floorMax !== null && s.floorMax !== '' ? Number(s.floorMax) : null,
    condition: (!isCommercial && s.condition) ? s.condition : null,
    free_text: freeText || null,
    _hoodNames: hoodIds.map(id => hoodState.byId.get(id)?.name).filter(Boolean),
    _roomsMin: roomVals.length ? Math.min(...roomVals) : null,
    _roomsMax: (roomVals.length && !openEnded) ? Math.max(...roomVals) : null,
  };

  // הטווחים הניתנים לעריכה מוזנים מהסינון, ומכאן והלאה הם של המשתמש/ת
  document.getElementById('ssaRoomsMin').value = ssaSnapshot._roomsMin ?? '';
  document.getElementById('ssaRoomsMax').value = ssaSnapshot._roomsMax ?? '';
  document.getElementById('ssaPriceMin').value = s.priceMin || '';
  document.getElementById('ssaPriceMax').value = s.priceMax || '';

  ssaRenderRecap();
}

/* הסיכום מציג את מה שאי אפשר לערוך בבלון. החדרים והמחיר לא מופיעים כאן
   בכוונה — הם יושבים בשדות שמעליו, ושכפול שלהם היה מייצר שני מקורות אמת
   שנפרדים ברגע שמישהו עורך אחד מהם. */
function ssaRenderRecap(){
  const s = ssaSnapshot;
  const parts = [
    SSA_DEAL_LABELS[s.deal_type] || '',
    s.category === 'commercial' ? 'נכס מסחרי' : null,
    s._hoodNames.length ? '📍 ' + s._hoodNames.join(', ') : (s.cities.length ? '📍 ' + s.cities.join(', ') : '📍 כל האזורים'),
    s.property_types.length ? '🏠 ' + s.property_types.join(', ') : null,
    s.min_size_sqm || s.max_size_sqm
      ? `📐 ${s.min_size_sqm || ''}${s.min_size_sqm && s.max_size_sqm ? '-' : ''}${s.max_size_sqm || ''} מ״ר` : null,
    s.required_features.length ? '✓ ' + s.required_features.length + ' מאפיינים' : null,
  ].filter(Boolean);
  document.getElementById('ssaRecap').textContent = parts.join(' · ');
}

/* כותרת החיפוש, כפי שתופיע בהתראה עצמה ובכרטיס הליד. נבנית בעברית מהחלקים
   ולא מהטקסט החופשי — היא צריכה להיקרא כמשפט גם למי שהקליד/ה שלוש מילים. */
function ssaBuildLabel(roomsMin, roomsMax, priceMax){
  const s = ssaSnapshot;
  const rooms = roomsMin && roomsMax && roomsMin !== roomsMax ? `${roomsMin}-${roomsMax} חדרים`
              : roomsMin ? `${roomsMin} חדרים${!roomsMax ? ' ומעלה' : ''}`
              : roomsMax ? `עד ${roomsMax} חדרים` : null;
  const place = s._hoodNames.length ? s._hoodNames.join(', ')
              : s.cities.length ? s.cities.join(', ') : null;
  return [
    rooms || (s.property_types[0] || (s.category === 'commercial' ? 'נכס מסחרי' : 'נכס')),
    place ? 'ב' + place : null,
    SSA_DEAL_LABELS[s.deal_type],
    priceMax ? 'עד ' + nis(priceMax) + ' ₪' : null,
  ].filter(Boolean).join(' ').slice(0, 200);
}

/* ---------- הכפתור המשני לעוזר בוואטסאפ, במסך אפס התוצאות ----------
   הטופס נשאר הראשי. זה כאן בשביל מי שמעדיף/ה לשאול במילים במקום למלא —
   ולמי שהחיפוש שלו/ה דורש ניואנס שהסינון לא יודע לבטא.

   **מה שהופך את זה לשונה מקישור רגיל:** הודעת הפתיחה נושאת את החיפוש
   שהרגע נכשל. הפונה נוחת/ת בצ'אט כשכתוב שם כבר "חיפשתי 4 חדרים בעפולה עד
   1.4 מיליון ולא מצאתי", והעוזר עונה על זה מיד במקום לשאול מה מחפשים.
   זה גם מה שהופך את whatsapp_messages למקור ייחוס: גוף ההודעה מספר מאיזו
   נקודה באתר הגיע הפונה, בלי תלות ב-GA4.

   הקישור נבנה **בשני שלבים** בכוונה: קודם גרסה גנרית שעובדת מיד, ואז —
   כש-ssaCapture מסיימת (היא מריצה שאילתת התאמת שכונות למסד) — גרסה שנושאת
   את החיפוש עצמו. מי שילחץ בשנייה הראשונה מקבל קישור עובד ולא כפתור מת.

   ‏ssaBuildLabel ולא ניסוח משלנו: הוא כבר מנסח את החיפוש כמשפט עברי עבור
   כותרת ההתראה. שני מנסחים היו נפרדים זה מזה ברגע שאחד מהם ישתנה.        */
async function renderEmptyBotLink(){
  const wrap = document.getElementById('botEmptyWrap');
  // ‏ShukBot נטען מ-assets ולכן עלול להיחסם; העוזר עצמו כבוי עד שהסוד
  // בשרת נדלק. בשני המקרים פשוט אין כפתור, והטופס ממשיך לעבוד.
  if (!wrap || !window.ShukBot || !ShukBot.enabled()) return;

  const LABEL = '💬 או שאלו את גבריאלה בוואטסאפ';
  const draw = (hello) => {
    wrap.innerHTML = ShukBot.anchorHtml(hello, LABEL, 'ssa-cta bot-cta');
    const a = wrap.querySelector('a');
    if (a) a.setAttribute('data-bot-entry', 'search_empty');
  };

  draw('שלום, חיפשתי באתר ולא מצאתי נכס שמתאים. אפשר עזרה?');

  try{
    await ssaCapture();
    const what = ssaBuildLabel(
      ssaSnapshot._roomsMin,
      ssaSnapshot._roomsMax,
      Number(document.getElementById('ssaPriceMax').value) || null,
    );
    // ‏wrap עדיין בדף? חיפוש חדש שרץ בינתיים החליף את ה-DOM, ואז אין למי
    // לכתוב — ומה שהיה נכתב היה מתאר את החיפוש הקודם.
    if (what && document.getElementById('botEmptyWrap') === wrap){
      draw('שלום, חיפשתי באתר ' + what + ' ולא מצאתי. אפשר עזרה?');
    }
  } catch(e){
    // הגרסה הגנרית כבר מצוירת — אין מה לתקן, ואין מה להפיל
    console.warn('bot link enrich failed:', e);
  }
}

async function ssaOpen(){
  ssaErrorEl.textContent = '';
  ssaForm.hidden = false;
  ssaDone.hidden = true;
  const btn = document.getElementById('ssaSubmitBtn');
  btn.disabled = false;
  btn.textContent = 'שמירת החיפוש';
  await ssaCapture();
  ssaModal.classList.add('open');
  document.getElementById('ssaName').focus();
}
function ssaClose(){ ssaModal.classList.remove('open'); }

document.getElementById('ssaOpenBtn').addEventListener('click', ssaOpen);
document.getElementById('ssaCloseBtn').addEventListener('click', ssaClose);
ssaModal.addEventListener('click', (e)=>{ if (e.target === ssaModal) ssaClose(); });
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && ssaModal.classList.contains('open')) ssaClose();
});

// בחירת הערוץ מחליפה את השדות המוצגים — אין טעם לבקש אימייל ממי שביקש/ה
// וואטסאפ, וכל שדה מיותר בטופס הוא נטישה.
document.getElementById('ssaChannels').addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-channel]');
  if (!btn) return;
  ssaChannel = btn.dataset.channel;
  document.querySelectorAll('#ssaChannels button').forEach(b => b.classList.toggle('active', b === btn));
  document.getElementById('ssaPhoneField').hidden = ssaChannel === 'email';
  document.getElementById('ssaEmailField').hidden = ssaChannel === 'whatsapp';
});

ssaForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  if (!ssaSnapshot) return;

  const nameEl  = document.getElementById('ssaName');
  const phoneEl = document.getElementById('ssaPhone');
  const emailEl = document.getElementById('ssaEmail');
  const full_name = nameEl.value.trim();
  const phone = ssaChannel === 'email' ? '' : phoneEl.value.trim();
  const email = ssaChannel === 'whatsapp' ? '' : emailEl.value.trim();

  // אותן בדיקות רצות שוב ב-Edge Function — כאן הן רק כדי לחסוך הלוך-ושוב
  const badName  = full_name.length < 2;
  const badPhone = ssaChannel !== 'email' && phone.replace(/\D/g, '').length < 9;
  const badEmail = ssaChannel !== 'whatsapp' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  nameEl.classList.toggle('invalid', badName);
  phoneEl.classList.toggle('invalid', badPhone);
  emailEl.classList.toggle('invalid', badEmail);
  if (badName)  { ssaErrorEl.textContent = 'נא להזין שם מלא'; nameEl.focus(); return; }
  if (badPhone) { ssaErrorEl.textContent = 'נא להזין מספר טלפון תקין'; phoneEl.focus(); return; }
  if (badEmail) { ssaErrorEl.textContent = 'נא להזין כתובת אימייל תקינה'; emailEl.focus(); return; }

  const numOrNull = (id)=>{ const v = document.getElementById(id).value; return v === '' ? null : Number(v); };
  const roomsMin = numOrNull('ssaRoomsMin'), roomsMax = numOrNull('ssaRoomsMax');
  const priceMin = numOrNull('ssaPriceMin'), priceMax = numOrNull('ssaPriceMax');

  // חיפוש בלי שום קריטריון הוא מנוי לכל נכס באתר. השרת דוחה אותו ממילא;
  // כאן ההודעה נאמרת בשפה שאפשר לפעול לפיה.
  const s = ssaSnapshot;
  const hasCriteria = roomsMin !== null || roomsMax !== null || priceMin !== null || priceMax !== null ||
    s.cities.length || s.neighborhood_ids.length || s.property_types.length ||
    s.required_features.length || s.min_size_sqm !== null || s.max_size_sqm !== null ||
    s.min_floor !== null || s.max_floor !== null;
  if (!hasCriteria){
    ssaErrorEl.textContent = 'הוסיפו לפחות תנאי אחד - אזור, תקציב או מספר חדרים';
    return;
  }
  ssaErrorEl.textContent = '';

  const btn = document.getElementById('ssaSubmitBtn');
  const originalLabel = btn.textContent;
  btn.textContent = 'שומר…';
  btn.disabled = true;

  const payload = {
    full_name, phone, email,
    contact_channel: ssaChannel,
    label: ssaBuildLabel(roomsMin, roomsMax, priceMax),
    deal_type: s.deal_type,
    category: s.category,
    cities: s.cities,
    neighborhood_ids: s.neighborhood_ids,
    property_types: s.property_types,
    required_features: s.required_features,
    min_rooms: roomsMin, max_rooms: roomsMax,
    min_price: priceMin, max_price: priceMax,
    min_size_sqm: s.min_size_sqm, max_size_sqm: s.max_size_sqm,
    min_floor: s.min_floor, max_floor: s.max_floor,
    condition: s.condition,
    free_text: s.free_text,
    consent_agent_contact: document.getElementById('ssaConsent').checked,
    source: 'homepage_search_agent',
  };

  try{
    const res = await fetch(SAVED_SEARCH_FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || data.error){
      const messages = {
        too_many_searches: `הגעתם למקסימום החיפושים השמורים (${data.limit || 5}). אפשר להפסיק חיפוש קיים מהקישור שבהתראה.`,
        no_criteria: 'הוסיפו לפחות תנאי אחד - אזור, תקציב או מספר חדרים',
        invalid_phone: 'נא להזין מספר טלפון תקין',
        invalid_email: 'נא להזין כתובת אימייל תקינה',
        invalid_name: 'נא להזין שם מלא',
      };
      throw new Error(messages[data.error] || 'השמירה נכשלה - נסו שוב');
    }
    // ‏duplicate=true פירושו שהחיפוש הזה כבר שמור. מבחינת המחפש/ת זו הצלחה,
    // ולכן אותו מסך — רק הטקסט מדויק יותר.
    document.getElementById('ssaDoneText').textContent = data.duplicate
      ? 'החיפוש הזה כבר שמור אצלנו - נעדכן אתכם ברגע שיעלה נכס מתאים.'
      : 'נעדכן אתכם ברגע שיעלה נכס שמתאים לחיפוש.';
    ssaForm.hidden = true;
    ssaDone.hidden = false;
    if (window.shukTrack) shukTrack('generate_lead', {
      form_id: 'search_agent',
      is_duplicate: !!data.duplicate,
    });
  } catch(err){
    console.warn('saved-search-intake failed:', err);
    ssaErrorEl.textContent = /[\u0590-\u05FF]/.test(err.message || '')
      ? err.message : 'השמירה נכשלה - בדקו חיבור לאינטרנט ונסו שוב. לעזרה בוואטסאפ: 054-6929991';
    btn.textContent = originalLabel;
    btn.disabled = false;
  }
});

/* ==========================================================================
   באנר מחפשי הנכס — אשף שלושת השלבים שבתחתית רצועות הנכסים הפרטיים
   --------------------------------------------------------------------------
   אותו יעד של הסוכן החכם (‏saved-search-intake), במסלול כניסה שני: שם
   ההרשמה יוצאת *מתוך חיפוש שכבר רץ*, וכאן היא נבנית מאפס בשלושה שלבים —
   מה מחפשים ואיפה, פרטי הנכס, ולאן לחזור. מי שגלל/ה את רצועות הנכסים בלי
   למצוא הוא/היא בדיוק מי שכדאי להציע לו/ה שהנכס הבא יגיע אליו/ה.

   שני הבדלים מהותיים מהבלון של הסוכן החכם:
     ‏1. השכונות נבחרות כאן ישירות מרשימת השכונות (בחירה מרובה) ולא נגזרות
        מסינון המפה — הבאנר חי בתחתית העמוד, הרחק מהמפה, ואי אפשר להניח
        שרץ שם חיפוש בכלל.
     ‏2. "מסחרי" הוא בחירה בשורה הראשונה. ‏saved_searches מפריד קטגוריה
        (‎residential/commercial‎) מסוג עסקה (‎sale/rent‎), ולכן הבחירה בו
        פותחת שאלה משלימה במקום לנחש.
   ========================================================================== */
const buyState = {
  deal:'sale',            // 'sale' | 'rent'  — מה שנשמר ב-deal_type
  category:'residential', // 'residential' | 'commercial'
  city:'',                // העיר שהשכונות שלה מוצגות - ראו renderBuyerHoods
  keepCity:false,         // סבב 5 §5: יישוב מהמילוי המוקדם נשמר גם בלי שכונות (‏v10BuyPrefill)
  hoods:new Set(),
  rooms:new Set(),
  ptypes:new Set(),
  channel:'whatsapp',
  source:'homepage_buyer_wizard',   // מתחלף כשהבאנר נפתח ממחשבון התשואה
};

const buyerForm = document.getElementById('buyerWizardForm');
const buyDoneEl = document.getElementById('buyDone');

const openBuyerPanel = bindLeadBanner({
  banner:'buyerBanner', teaser:'buyerStartBtn', panel:'buyerPanel',
  onOpen(){ buyGoToStep(1); },
});

/* פתיחת הבאנר מבחוץ — ה-CTA של מחשבון התשואה מפנה לכאן: ליד של מחפש/ת
   נכס להשקעה הוא אותו חיפוש שמור בדיוק, ולכן אין טופס נוסף. הבאנר יושב
   הרבה מעל המחשבון בעמוד, ולכן הפתיחה מלווה בגלילה אליו — אחרת שום דבר
   לא נראה קורה בלחיצה. */
function openBuyerSearch(){
  buyState.source = 'homepage_yield_calc';
  buyState.keepCity = false;
  openBuyerPanel(true);
  document.getElementById('buyerBanner').scrollIntoView({ behavior:'smooth', block:'start' });
}

function buyGoToStep(n){
  buyerForm.querySelectorAll('.wiz-panel').forEach(p=>{
    p.classList.toggle('active', Number(p.dataset.panel) === n);
  });
  document.querySelectorAll('#buySteps li').forEach(li=>{
    const step = Number(li.dataset.step);
    li.classList.toggle('active', step === n);
    li.classList.toggle('done', step < n);
  });
  if (n === 3) buyRenderRecap();
}
function buySetError(step, message){
  document.getElementById('buyErr' + step).textContent = message || '';
}

/* --- שלב 1: סוג החיפוש --- */
/* רשימת השכונות נבנית מאותה טבלה שמזינה את סינון המפה, ולכן היא נבנית
   מחדש כשהיא מגיעה (‏initPropertyUI קורא לכאן). ‏textContent ולא innerHTML:
   שמות שכונות מוזנים על ידי משתמשי הפלטפורמה. */
/* **עיר קודם, ואז השכונות שלה.** עד כאן נפתחו כאן השכונות של כל הערים
   בפלטפורמה, ממוינות לפי א״ב - "רמת טבעון א'" של חיפה ליד "אבוקדו" של
   עפולה, בלי שום דרך לדעת מה שייך לאיפה. בורר העיר יושב מעל, נפתח על
   העיר של הדף, ומציג רק את השכונות שלה. הוא נבנה בקוד ולא ב-HTML, כמו
   ב-assets/buyer-banner.js.

   ‏**ומה נשמר:** החיפוש מתאים נכס לפי עיר **או** שכונה
   ‏(saved_search_matches), ולכן העיר נשלחת רק כשלא נבחרה שכונה - אחרת
   היא הייתה מרחיבה את החיפוש לכל העיר. ראו buyCriteria. */
function buyHoodCities(){
  return [...new Set(hoodState.rows.map(h => h.city).filter(Boolean))]
    .sort((a,b)=> a.localeCompare(b, 'he'));
}
function buyCitySelect(){
  let sel = document.getElementById('buyCity');
  if (sel) return sel;
  const label = document.getElementById('buyHoodLabel');
  if (!label) return null;
  const lbl = document.createElement('label');
  lbl.className = 'wiz-label';
  lbl.id = 'buyCityLabel';
  lbl.htmlFor = 'buyCity';
  lbl.textContent = 'באיזו עיר?';
  sel = document.createElement('select');
  sel.id = 'buyCity';
  sel.className = 'wiz-input buy-city';
  sel.addEventListener('change', ()=>{
    buyState.city = sel.value;
    buyState.hoods.clear();   // שכונה מעיר אחרת אינה חלק מהחיפוש בעיר הזו
    renderBuyerHoods();
    buySetError(1, '');
  });
  label.before(lbl, sel);
  return sel;
}

function renderBuyerHoods(){
  const wrap = document.getElementById('buyHoodChips');
  const fallback = document.getElementById('buyAreaFallback');
  const label = document.getElementById('buyHoodLabel');
  if (!wrap) return;
  wrap.textContent = '';
  const sel = buyCitySelect();
  const cities = buyHoodCities();

  // בלי רשימת שכונות (מסד לא זמין) נשארת תיבת טקסט חופשי — שלב בלי שום
  // דרך לציין אזור הוא שלב מיותר. השאלה "באילו שכונות?" יורדת איתה, כדי
  // שלא תישאל שאלה שאין מתחתיה מה לענות.
  if (!cities.length){
    if (fallback) fallback.hidden = false;
    if (label) label.hidden = true;
    if (sel){ sel.hidden = true; document.getElementById('buyCityLabel').hidden = true; }
    return;
  }
  if (fallback) fallback.hidden = true;
  if (sel){ sel.hidden = false; document.getElementById('buyCityLabel').hidden = false; }

  // ‏סבב 5 §5: מילוי מראש מהחיפוש (‏v10BuyPrefill) שומר את היישוב שחיפשו גם כשאין לו
  // שכונות, ו"כל השוק" / "יישובי הסביבה" משאירים את הבחירה ריקה - לעולם לא עיר מומצאת
  const keep = buyState.keepCity;
  if (!cities.includes(buyState.city) && !keep){
    const want = window.CityContext?.active()?.market?.city || '';
    buyState.city = cities.includes(want) ? want : cities[0];
  }
  if (sel){
    sel.textContent = '';
    const extra = keep && !cities.includes(buyState.city) ? [buyState.city] : [];
    extra.forEach(c=>{
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c || 'בחרו יישוב';
      sel.appendChild(o);
    });
    cities.forEach(c=>{
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c;
      sel.appendChild(o);
    });
    sel.value = buyState.city;
  }

  const list = hoodState.rows.filter(h => h.city === buyState.city
      // אזור בתכנון אינו מוצג, גם אם יש בו נכס.
      && (!h.is_planned || buyState.hoods.has(h.id)));
  if (label) label.hidden = !list.length;
  list.slice()
    .sort((a,b)=> String(a.name).localeCompare(String(b.name), 'he'))
    .forEach(h=>{
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.hoodId = h.id;
      chip.setAttribute('aria-pressed', buyState.hoods.has(h.id) ? 'true' : 'false');
      chip.textContent = h.name;
      chip.addEventListener('click', ()=>{
        const on = chip.getAttribute('aria-pressed') === 'true';
        chip.setAttribute('aria-pressed', String(!on));
        if (on) buyState.hoods.delete(h.id); else buyState.hoods.add(h.id);
        buySetError(1, '');
      });
      wrap.appendChild(chip);
    });
}

/* סוגי הנכס תלויים בקטגוריה, ולכן נבנים מחדש בכל החלפה שלה. הבחירה
   הקודמת נמחקת ולא "נשמרת ליתר ביטחון": משרד שנבחר ואז עברו למגורים היה
   נשלח עם חיפוש דירות ומסנן אותו לאפס תוצאות. */
function renderBuyPtypes(){
  const wrap = document.getElementById('buyPtypeChips');
  if (!wrap) return;
  const list = buyState.category === 'commercial'
    ? COMMERCIAL_PTYPES
    : [...RESIDENTIAL_PTYPES.apt, ...RESIDENTIAL_PTYPES.house, ...RESIDENTIAL_PTYPES.other];
  wrap.innerHTML = '';
  list.forEach(name=>{
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.setAttribute('aria-pressed', buyState.ptypes.has(name) ? 'true' : 'false');
    chip.textContent = name;
    chip.addEventListener('click', ()=>{
      const on = chip.getAttribute('aria-pressed') === 'true';
      chip.setAttribute('aria-pressed', String(!on));
      if (on) buyState.ptypes.delete(name); else buyState.ptypes.add(name);
      buySetError(2, '');
    });
    wrap.appendChild(chip);
  });
}

/* מה שמשתנה עם סוג העסקה: הצעות סוג הנכס, החדרים מול הגודל, והתקציב
   שבהשכרה הוא חודשי ובמכירה חד-פעמי. */
function buyApplyDealChoice(){
  const commercial = buyState.category === 'commercial';
  document.getElementById('buyCommercialDeal').hidden = !commercial;
  document.getElementById('buyRoomsBlock').hidden = commercial;
  document.getElementById('buySizeBlock').hidden = !commercial;
  document.getElementById('buyBudgetHint').textContent =
    buyState.deal === 'rent' ? '(₪ לחודש)' : '(₪)';
  renderBuyPtypes();
}

document.getElementById('buyDealToggle').addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-buy-deal]');
  if (!btn) return;
  document.querySelectorAll('#buyDealToggle button').forEach(b=> b.classList.toggle('active', b === btn));
  const choice = btn.dataset.buyDeal;
  buyState.category = choice === 'commercial' ? 'commercial' : 'residential';
  if (choice !== 'commercial') buyState.deal = choice;
  else buyState.deal = document.querySelector('#buyCommercialToggle button.active')?.dataset.buyCdeal || 'sale';
  buyState.ptypes.clear();
  if (buyState.category === 'commercial') buyState.rooms.clear();
  buyApplyDealChoice();
  buySetError(1, '');
});

document.getElementById('buyCommercialToggle').addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-buy-cdeal]');
  if (!btn) return;
  document.querySelectorAll('#buyCommercialToggle button').forEach(b=> b.classList.toggle('active', b === btn));
  buyState.deal = btn.dataset.buyCdeal;
  buyApplyDealChoice();
});

/* --- שלב 2: חדרים (בחירה מרובה) --- */
/* בחירה מרובה ולא טווח: "3 או 4 חדרים" היא הדרך שבה אנשים מחפשים, והיא
   מתורגמת בשליחה לטווח מינימום–מקסימום שהוא מה ש-saved_searches שומר. */
document.getElementById('buyRoomsChips').addEventListener('click', (e)=>{
  const chip = e.target.closest('.chip[data-buy-rooms]');
  if (!chip) return;
  const on = chip.getAttribute('aria-pressed') === 'true';
  chip.setAttribute('aria-pressed', String(!on));
  const val = chip.dataset.buyRooms;
  if (on) buyState.rooms.delete(val); else buyState.rooms.add(val);
  buySetError(2, '');
});

['buyPriceMin','buyPriceMax','buySizeMin','buySizeMax'].forEach(id=>{
  document.getElementById(id).addEventListener('input', ()=> buySetError(2, ''));
});
[['buyName',3], ['buyPhone',3], ['buyEmail',3], ['buyArea',1]].forEach(([id, step])=>{
  document.getElementById(id).addEventListener('input', (e)=>{
    e.target.classList.remove('invalid');
    buySetError(step, '');
  });
});

/* --- שלב 3: ערוץ העדכון --- */
document.getElementById('buyChannels').addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-buy-channel]');
  if (!btn) return;
  document.querySelectorAll('#buyChannels button').forEach(b=> b.classList.toggle('active', b === btn));
  buyState.channel = btn.dataset.buyChannel;
  document.getElementById('buyPhoneField').hidden = buyState.channel === 'email';
  document.getElementById('buyEmailField').hidden = buyState.channel === 'whatsapp';
  buySetError(3, '');
});

/* --- ניווט בין השלבים --- */
buyerForm.querySelectorAll('[data-buy-next]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const from = Number(btn.closest('.wiz-panel').dataset.panel);
    if (!buyValidateStep(from)) return;
    buyGoToStep(Number(btn.dataset.buyNext));
  });
});
buyerForm.querySelectorAll('[data-buy-back]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    buySetError(Number(btn.closest('.wiz-panel').dataset.panel), '');
    buyGoToStep(Number(btn.dataset.buyBack));
  });
});

const buyNum = (id)=>{ const v = document.getElementById(id).value.trim(); return v === '' ? null : Number(v); };
function buyAreaText(){ return document.getElementById('buyArea').value.trim(); }

/* מה שנשמר בפועל. ‏'+6' פירושו "6 ומעלה", כלומר מינימום בלי מקסימום. */
function buyCriteria(){
  const roomVals = [...buyState.rooms].map(r => r === '+6' ? 6 : parseFloat(r)).filter(n => !isNaN(n));
  const openEnded = buyState.rooms.has('+6');
  const commercial = buyState.category === 'commercial';
  // עיר רק כשלא נבחרה שכונה: ההתאמה היא עיר **או** שכונה, ועיר לצד
  // שכונות הייתה מרחיבה את החיפוש לכל העיר
  const area = hoodState.rows.length ? (buyState.hoods.size ? '' : buyState.city) : buyAreaText();
  return {
    deal_type: buyState.deal,
    category: buyState.category,
    cities: area ? [area] : [],
    neighborhood_ids: [...buyState.hoods],
    property_types: [...buyState.ptypes],
    min_rooms: roomVals.length ? Math.min(...roomVals) : null,
    max_rooms: (roomVals.length && !openEnded) ? Math.max(...roomVals) : null,
    min_price: buyNum('buyPriceMin'),
    max_price: buyNum('buyPriceMax'),
    min_size_sqm: commercial ? buyNum('buySizeMin') : null,
    max_size_sqm: commercial ? buyNum('buySizeMax') : null,
  };
}
function buyHasCriteria(c){
  return !!(c.cities.length || c.neighborhood_ids.length || c.property_types.length ||
    c.min_rooms !== null || c.max_rooms !== null || c.min_price !== null || c.max_price !== null ||
    c.min_size_sqm !== null || c.max_size_sqm !== null);
}

function buyValidateStep(step){
  if (step === 1){
    // שכונה אינה חובה — "כל האזורים" הוא חיפוש לגיטימי כל עוד יש תנאי אחר,
    // וזה נבדק בשלב הבא שבו התנאים האלה נבחרים
    buySetError(1, '');
    return true;
  }
  if (step === 2){
    if (!buyHasCriteria(buyCriteria())){
      buySetError(2, 'בחרו לפחות תנאי אחד - שכונה, סוג נכס, חדרים או תקציב');
      return false;
    }
    buySetError(2, '');
    return true;
  }
  if (step === 3){
    const nameEl  = document.getElementById('buyName');
    const phoneEl = document.getElementById('buyPhone');
    const emailEl = document.getElementById('buyEmail');
    const name  = nameEl.value.trim();
    const phone = buyState.channel === 'email' ? '' : phoneEl.value.trim();
    const email = buyState.channel === 'whatsapp' ? '' : emailEl.value.trim();
    const badName  = name.length < 2;
    const badPhone = buyState.channel !== 'email' && phone.replace(/\D/g, '').length < 9;
    const badEmail = buyState.channel !== 'whatsapp' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    nameEl.classList.toggle('invalid', badName);
    phoneEl.classList.toggle('invalid', badPhone);
    emailEl.classList.toggle('invalid', badEmail);
    if (badName)  { buySetError(3, 'נא להזין שם מלא'); nameEl.focus(); return false; }
    if (badPhone) { buySetError(3, 'נא להזין מספר טלפון תקין'); phoneEl.focus(); return false; }
    if (badEmail) { buySetError(3, 'נא להזין כתובת אימייל תקינה'); emailEl.focus(); return false; }
    buySetError(3, '');
    return true;
  }
  return true;
}

const BUY_DEAL_LABELS = { sale:'לקנייה', rent:'להשכרה' };

/* הסיכום שמעל שדות הקשר: מה בדיוק יישמר ברגע שנמסר טלפון. */
function buyRenderRecap(){
  const c = buyCriteria();
  const hoodNames = c.neighborhood_ids.map(id => hoodState.byId.get(id)?.name).filter(Boolean);
  const rooms = c.min_rooms && c.max_rooms && c.min_rooms !== c.max_rooms ? `${c.min_rooms}-${c.max_rooms} חדרים`
              : c.min_rooms ? `${c.min_rooms} חדרים${!c.max_rooms ? ' ומעלה' : ''}`
              : c.max_rooms ? `עד ${c.max_rooms} חדרים` : null;
  const budget = c.min_price && c.max_price ? `${nis(c.min_price)}-${nis(c.max_price)} ₪`
               : c.max_price ? `עד ${nis(c.max_price)} ₪`
               : c.min_price ? `מ-${nis(c.min_price)} ₪` : null;
  const parts = [
    BUY_DEAL_LABELS[c.deal_type],
    c.category === 'commercial' ? 'נכס מסחרי' : null,
    hoodNames.length ? '📍 ' + hoodNames.join(', ') : (c.cities.length ? '📍 ' + c.cities.join(', ') : '📍 כל האזורים'),
    c.property_types.length ? '🏠 ' + c.property_types.join(', ') : null,
    rooms,
    budget ? '💰 ' + budget : null,
    c.min_size_sqm || c.max_size_sqm
      ? `📐 ${c.min_size_sqm || ''}${c.min_size_sqm && c.max_size_sqm ? '-' : ''}${c.max_size_sqm || ''} מ״ר` : null,
  ].filter(Boolean);
  document.getElementById('buyRecap').textContent = parts.join(' · ');
}

/* כותרת החיפוש, כפי שתופיע בהתראה ובכרטיס הליד — נבנית בעברית מהחלקים,
   בדיוק כמו ssaBuildLabel של הבלון. */
function buyBuildLabel(c){
  const hoodNames = c.neighborhood_ids.map(id => hoodState.byId.get(id)?.name).filter(Boolean);
  const rooms = c.min_rooms && c.max_rooms && c.min_rooms !== c.max_rooms ? `${c.min_rooms}-${c.max_rooms} חדרים`
              : c.min_rooms ? `${c.min_rooms} חדרים${!c.max_rooms ? ' ומעלה' : ''}`
              : c.max_rooms ? `עד ${c.max_rooms} חדרים` : null;
  const place = hoodNames.length ? hoodNames.join(', ') : (c.cities.length ? c.cities.join(', ') : null);
  return [
    rooms || c.property_types[0] || (c.category === 'commercial' ? 'נכס מסחרי' : 'נכס'),
    place ? 'ב' + place : null,
    BUY_DEAL_LABELS[c.deal_type],
    c.max_price ? 'עד ' + nis(c.max_price) + ' ₪' : null,
  ].filter(Boolean).join(' ').slice(0, 200);
}

buyerForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  if (!buyValidateStep(3)) return;
  const c = buyCriteria();
  if (!buyHasCriteria(c)){
    buySetError(3, 'הוסיפו לפחות תנאי אחד - שכונה, סוג נכס, חדרים או תקציב');
    buyGoToStep(2);
    return;
  }

  const btn = document.getElementById('buySubmitBtn');
  const originalLabel = btn.textContent;
  btn.textContent = 'שולח…';
  btn.disabled = true;

  const payload = {
    ...c,
    full_name: document.getElementById('buyName').value.trim(),
    phone: buyState.channel === 'email' ? '' : document.getElementById('buyPhone').value.trim(),
    email: buyState.channel === 'whatsapp' ? '' : document.getElementById('buyEmail').value.trim(),
    contact_channel: buyState.channel,
    label: buyBuildLabel(c),
    required_features: [],
    consent_agent_contact: document.getElementById('buyConsent').checked,
    // מי שהגיע/ה לכאן ממחשבון התשואה מחפש/ת נכס להשקעה, וזה מה שיירשם
    // ביומן הניתוב — אותו טופס, שני מקורות שונים
    source: buyState.source,
  };

  try{
    const res = await fetch(SAVED_SEARCH_FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || data.error){
      const messages = {
        too_many_searches: `הגעתם למקסימום החיפושים השמורים (${data.limit || 5}). אפשר להפסיק חיפוש קיים מהקישור שבהתראה.`,
        no_criteria: 'הוסיפו לפחות תנאי אחד - שכונה, סוג נכס, חדרים או תקציב',
        invalid_phone: 'נא להזין מספר טלפון תקין',
        invalid_email: 'נא להזין כתובת אימייל תקינה',
        invalid_name: 'נא להזין שם מלא',
      };
      throw new Error(messages[data.error] || 'השמירה נכשלה - נסו שוב');
    }
    // ‏duplicate=true פירושו שהחיפוש הזה כבר שמור. מבחינת המחפש/ת זו הצלחה.
    document.getElementById('buyDoneText').textContent = data.duplicate
      ? 'החיפוש הזה כבר שמור אצלנו - נעדכן אתכם ברגע שיעלה נכס מתאים.'
      : 'נעדכן אתכם ברגע שיעלה נכס שמתאים למה שביקשתם.';
    buyerForm.hidden = true;
    document.getElementById('buySteps').hidden = true;
    buyDoneEl.hidden = false;
    if (window.shukTrack) shukTrack('generate_lead', {
      form_id: 'buyer_banner',
      is_duplicate: !!data.duplicate,
    });
  } catch(err){
    console.warn('saved-search-intake (buyer banner) failed:', err);
    buySetError(3, /[\u0590-\u05FF]/.test(err.message || '')
      ? err.message : 'השמירה נכשלה - בדקו חיבור לאינטרנט ונסו שוב. לעזרה בוואטסאפ: 054-6929991');
    btn.textContent = originalLabel;
    btn.disabled = false;
  }
});

document.getElementById('buyRestart').addEventListener('click', ()=>{
  buyerForm.reset();
  buyState.source = 'homepage_buyer_wizard';
  buyState.hoods.clear();
  buyState.rooms.clear();
  buyState.ptypes.clear();
  buyState.city = '';
  buyState.keepCity = false;
  renderBuyerHoods();
  buyerForm.querySelectorAll('.chip').forEach(c=> c.setAttribute('aria-pressed','false'));
  buyerForm.querySelectorAll('.wiz-input').forEach(i=> i.classList.remove('invalid'));
  [1,2,3].forEach(s => buySetError(s, ''));
  const btn = document.getElementById('buySubmitBtn');
  btn.textContent = 'קבלת עדכונים';
  btn.disabled = false;
  buyDoneEl.hidden = true;
  buyerForm.hidden = false;
  document.getElementById('buySteps').hidden = false;
  buyGoToStep(1);
});

// מצב פתיחה: סוגי הנכס למגורים, ותיבת האזור החופשית עד שרשימת השכונות
// מגיעה מהמסד (‏initPropertyUI קורא ל-renderBuyerHoods שוב אחרי הטעינה)
renderBuyPtypes();
renderBuyerHoods();

/* נקודת הסנכרון היחידה בין המפה לשורות התוצאות: כל קריאה — טעינה
   ראשונית או runSearch() — מעדכנת את שתיהן לאותם נכסים בדיוק.

   עד כה ישבה כאן גם רשימת "כל הנכסים הפעילים" שבתחתית העמוד, והיא ירדה:
   אותו מלאי כבר מוצג פעמיים באותו עמוד — על המפה ובשני מדפי הנכסים, שם
   הוא ממוין, מסונן בתגיות ונפתח ב"עוד נכסים" — ורשימה שלישית שגוללת
   לאורך מסכים שלמים רק דחפה את סוף העמוד רחוק יותר. */
function renderPropertyGrid(properties, isSearchResult, { sentenceList = false } = {}){
  /* רשימה חדשה מתחילה מהרשימה ולא מהמסגרת: החיפוש (או שחרור התגיות, או
     הטעינה הראשונית) הוא שקובע מה מוצג, ו-fitMapToMarkers שבא אחריו מזיז
     את המפה — כלומר יורה moveend. בלי הכיבוי כאן אותו moveend היה מחליף
     מיד את "40 נכסים תואמים" ב"40 נכסים בתחום המפה", בלי שאיש נגע במפה.
     מחווה הבאה על המפה מדליקה את המצב מחדש. */
  exitMapViewRows();
  renderMap(properties);
  renderSearchRows(properties, isSearchResult, { sentenceList });
}

/* ‏newestFirst, אריח הנכס (‏propCard) והשורה הדחוסה (‏propRow) עברו
   ל-assets/prop-shelf.js: שלוש התצוגות שהשתמשו בהם — תיבת הנכסים כאן,
   הנכסים בדף המשרד והנכסים בדף הסוכן/ת — מצוירות היום מאותו מנוע.
   ‏thumbFallback נשאר כאן לנכס בלי תמונה. שורת תוצאה ובלון המפה מציירים
   <img> עם alt דרך ListingMedia, לא רקע CSS. */

/* חזרה מתוצאות החיפוש אל כל הנכסים שבמאגר. בלי כפתור כזה אין דרך לבטל
   חיפוש חוץ מרענון העמוד: חיפוש ריק הוא עדיין חיפוש (הוא מסונן לפי סוג
   העסקה שנבחר) ולא מחזיר את התצוגה המלאה. */
/* ============================================================
   מסנן ההדמיות
   ------------------------------------------------------------
   נקודות הכניסה: התגית ב-hero, באנר ההדמיות שבסוף תיבת הנכסים, והכתובת
   עצמה — ‎?ai=1‎ מדליק את המסנן דרך applyDeepLinkFilters. ‏window.ShukSearch
   נשאר חשוף כדי שרכיב חיצוני יוכל להדליק אותו בלי לגעת במנוע החיפוש.

   הכתובת מתעדכנת ולא רק המצב הפנימי: תוצאות צריכות להיות ניתנות לשיתוף
   ולאינדוקס, וזו הסיבה שגם applyDeepLinkFilters יודע לקרוא אותו.
   ============================================================ */
function setAiFilter(on){
  searchState.hasAi = !!on;
  const chip = document.getElementById('aiFilterChip');
  if (chip) chip.hidden = !on;
}

/* מדליק את המסנן, מריץ חיפוש, וגולל לתוצאות. נקרא מהקישור העמוק
   ומ-window.ShukSearch, ולכן הוא זה שמחזיק את ההתנהגות במקום אחד.

   שלושת ה-replaceState בקטע הזה מעבירים את history.state הקיים ולא null:
   הרשומה שהם כותבים עליה היא הזקיף של assets/exit-guard.js, וסימון שנמחק
   ממנה היה מבלבל את השאלה שלפני היציאה מהאתר. */
async function applyAiFilter(){
  if (sentence && sentence.loaded()){
    sentence.setAi(true);
    showSentenceResults();
    document.getElementById('searchResults')
      ?.scrollIntoView({ behavior:'smooth', block:'start' });
    return;
  }
  setAiFilter(true);
  try{
    const url = new URL(location.href);
    url.searchParams.set('ai', '1');
    history.replaceState(history.state, '', url);
  } catch(e){ /* דפדפן שחוסם היסטוריה — המסנן עדיין עובד */ }
  await runSearch();
  document.getElementById('searchResults')
    ?.scrollIntoView({ behavior:'smooth', block:'start' });
}

window.ShukSearch = { applyAiFilter };

/* כיבוי מהצ׳יפ: מוריד את המסנן ואת הפרמטר מהכתובת, ומריץ מחדש את אותו
   חיפוש בלי לגעת בשאר הסינון — בשונה מ"ניקוי החיפוש" שמאפס הכול. */
document.getElementById('aiFilterChip')?.addEventListener('click', async ()=>{
  if (sentence && sentence.loaded()){ sentence.setAi(false); return; }
  setAiFilter(false);
  try{
    const url = new URL(location.href);
    url.searchParams.delete('ai');
    history.replaceState(history.state, '', url);
  } catch(e){ /* כנ"ל */ }
  await runSearch();
});

async function clearSearch(){
  const field = document.getElementById('searchFreeText');
  if (field) field.value = '';
  setAiFilter(false);
  hoodState.selected = new Set();
  drawHoodShapes();
  document.getElementById(searchState.activeTab === 'commercial' ? 'cClearFilters' : 'rClearFilters').click();
  const badge = document.getElementById('filterCountBadge');
  if (badge){
    badge.style.display = 'none';
    badge.textContent = '0';
  }

  try{
    const url = new URL(location.href);
    url.searchParams.delete('ai');
    history.replaceState(history.state, '', url);
  } catch(e){ /* דפדפן שחוסם היסטוריה */ }

  /* גם התגיות שבמדף יורדות: מאז שהן מסננות את המפה, "ניקוי החיפוש" שמשאיר
     אותן דלוקות מחזיר מפה מלאה מעל מדף שעדיין מסונן — שני מספרים סותרים
     באותו מסך. ‏ppShelfFiltered מתאפס *לפני* selectTag כדי ש-ppShelfToMap
     לא תצייר את המפה מחדש בדרך: השורה שאחריה עושה זאת ממילא. */
  ppShelfFiltered = false;
  propsShelf.selectTag('');

  /* "ניקוי החיפוש" הוא גם היציאה ממצב "תחום המפה": הסקציה חוזרת להיות
     מוסתרת, והדף חוזר בדיוק לסדר שאיתו נטען — מפה, מבזק, הדמיות, יריד,
     תיבת הנכסים. ‏renderPropertyGrid בשורה שאחריה מכבה את המצב ממילא;
     הכיבוי המפורש כאן הוא כדי ש-moveend של ה-fit לא ידליק אותו בחזרה. */
  exitMapViewRows();

  if (sentence && sentence.loaded()){
    // האיפוס מחזיר את המשפט לברירת המחדל, והוא שמצייר את המפה מחדש
    resultsMode = false;
    mapDraw?.clear();
    sentence.reset();
  } else {
    searchHasRun = false;
    renderPropertyGrid(await loadProperties());
  }
  document.getElementById('heroSection').scrollIntoView({ behavior:'smooth', block:'start' });
}

initFilterModals();
document.getElementById('clearSearchBtn').addEventListener('click', clearSearch);

/* ============================================================
   גלריית הפרויקטים החדשים
   ------------------------------------------------------------
   שני האריחים הראשונים שמורים לפרויקטים מקודמים — זה מה שהיזם קונה
   ב-50 ₪ לשבוע, וזו הסיבה ששורת ההסבר מתחת לגלריה אומרת זאת במפורש
   ומשתנה לפי מה שבאמת מוצג: כשאין אף מקודם היא לא מבטיחה מקודמים.

   הקידום כבר חושב מול השעון ב-projects_public (‏is_promoted שם הוא
   ביטוי ולא עמודה), ולכן כאן זה דגל ותו לא — ואין סיכון להציג פרויקט
   שחלון הקידום שלו נסגר אתמול.

   כישלון בטעינה משאיר את הסקציה מוסתרת ולא מציג הודעת שגיאה: מודול
   שנפל אינו סיבה לקלקל את דף הבית.
   ============================================================ */
(async function renderNewProjects(){
  const section = document.getElementById('newProjects');
  const gallery = document.getElementById('projectsGallery');
  if (!section || !gallery || !window.ProjectCard || !sb) return;

  try{
    const { data, error } = await sb.from('projects_public')
      .select('*').order('published_at', { ascending:false }).limit(24);
    if (error) throw error;
    const list = ProjectCard.sortForGallery(data || []);
    if (!list.length) return;

    const PROMOTED_SLOTS = 2;
    const shown = list.slice(0, 8);
    shown.forEach((p, i)=>{
      const card = ProjectCard.render(p);
      // ‏.lead רק כשהאריח באמת מקודם. פרויקט רגיל שנחת במקום הראשון
      // בגלל שאין מקודמים לא צריך לקבל את הבמה שנמכרת בכסף.
      if (i < PROMOTED_SLOTS && p.is_promoted) card.classList.add('lead');
      gallery.appendChild(card);
    });

    const promotedShown = shown.slice(0, PROMOTED_SLOTS).filter(p => p.is_promoted).length;
    document.getElementById('projectsNote').textContent = promotedShown
      ? (promotedShown === 1
          ? 'הפרויקט הראשון בגלריה הוא תוכן שיווקי בתשלום של היזם. השאר לפי מועד פרסום.'
          : 'שני הפרויקטים הראשונים בגלריה הם תוכן שיווקי בתשלום של היזמים. השאר לפי מועד פרסום.')
      : 'הפרויקטים מסודרים לפי מועד פרסום - החדשים ביותר בראש.';

    section.hidden = false;
  } catch(e){
    console.warn('טעינת הפרויקטים החדשים נכשלה:', e);
  }
})();

/* ============================================================
   קישורי חיפוש עמוקים (‎?deal=…&rooms=…‎)
   ------------------------------------------------------------
   "דירות 3 חדרים למכירה בעפולה" בפוטר, וכל קישור חיצוני שמפנה לחיפוש
   מסוים, נוחתים על דף הבית עם פרמטרים ב-URL. בלי זה הם היו מגיעים לדף
   הבית הכללי, והמבקר/ת היה/תה צריך/ה להרכיב את הסינון שוב ידנית.

   הפרמטרים מסוננים מול אותן רשימות שמזינות את הטופס (‎ROOM_OPTIONS‎,
   ‎RESIDENTIAL_PTYPES‎, ‎COMMERCIAL_PTYPES‎), ולכן ערך מומצא ב-URL לא נכנס
   ל-searchState ולא מגיע לשאילתה — הוא פשוט מתעלם.
   ============================================================ */
/* רענון של הדף (F5, משיכה למטה בטלפון). ‏performance.navigation הישן
   הוא הגיבוי לדפדפנים שאין בהם Navigation Timing 2. */
function isReload(){
  try {
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav) return nav.type === 'reload';
    return !!(performance.navigation && performance.navigation.type === 1);
  } catch(e){ return false; }
}

function applyDeepLinkFilters(){
  // עם החיפוש במשפט הכתובת נקראת שם (ראו initSentenceSearch למטה)
  if (sentence) return;
  const params = new URLSearchParams(location.search);
  if (![...params.keys()].length) return;
  // רענון נפתח נקי - אותו כלל כמו ב-initSentenceSearch
  if (isReload()){
    try {
      const url = new URL(location.href);
      ['deal', 'rooms', 'ptype', 'minPrice', 'maxPrice', 'q', 'hoods', 'city', 'ai', ...ADV_URL_PARAMS.map(a => a[0])].forEach(k => url.searchParams.delete(k));
      history.replaceState(history.state, '', url);
    } catch(e){ /* דפדפן שחוסם היסטוריה */ }
    return;
  }

  const deal = params.get('deal');
  const isCommercial = deal === 'commercial';
  if (deal === 'sale' || deal === 'rent' || deal === 'commercial'){
    searchState.activeTab = deal;
  }
  const s = isCommercial ? searchState.c : searchState.r;

  const rooms = (params.get('rooms') || '').split(',').map(v=>v.trim()).filter(Boolean);
  rooms.forEach(r=>{ if (ROOM_OPTIONS.includes(r)) s.rooms.add(r); });

  const allPtypes = isCommercial
    ? COMMERCIAL_PTYPES
    : [...RESIDENTIAL_PTYPES.apt, ...RESIDENTIAL_PTYPES.house, ...RESIDENTIAL_PTYPES.other];
  const ptype = params.get('ptype');
  if (ptype && allPtypes.includes(ptype)) s.ptypes.add(ptype);
  advancedFromParams(params, isCommercial);

  // המחירים נכתבים גם לשדות המודאל ולא רק ל-searchState: ‏collectFormValues()
  // קורא מהשדות בכל חיפוש, וערך שהיה רק ב-state היה נמחק בחיפוש הבא
  const priceField = (key, id)=>{
    const raw = params.get(key);
    const n = Number(raw);
    if (!raw || !Number.isFinite(n) || n <= 0) return;
    const el = document.getElementById(id);
    if (el) el.value = String(Math.round(n));
  };
  priceField('minPrice', isCommercial ? 'cPriceMin' : 'rPriceMin');
  priceField('maxPrice', isCommercial ? 'cPriceMax' : 'rPriceMax');

  const q = (params.get('q') || '').trim();
  // ‏השדה אינו קיים בדף הנוכחי (החיפוש הוא המשפט): בלי הבדיקה ?q= זרק שגיאה
  const freeTextField = document.getElementById('searchFreeText');
  if (q && freeTextField) freeTextField.value = q.slice(0, 80);

  // ‏?ai=1 — נכסים שיש להם לפחות הדמיה אחת. זה מה שנשלח כששולחים את
  // התוצאות לחבר/ה, וזו נקודת הכניסה היחידה למסנן מאז שהרצועה ירדה.
  setAiFilter(params.get('ai') === '1');

  // הטופס נבנה מחדש כדי שהצ׳יפים של החדרים וסוגי הנכס ייראו מסומנים כשמי
  // שהגיע/ה מהקישור יפתח/תפתח את המסננים
  initFilterModals();
  runSearch();
}

/* ============================================================
   החיפוש במשפט
   ------------------------------------------------------------
   ‏assets/sentence-search.js מחזיק את המצב, הבורר, המונים והפירוש; כאן
   רק החיבור לדף: כל שינוי במשפט מצייר מחדש את המפה (ואת שורות התוצאות,
   מרגע שהוצגו), את המקרא ואת התגית שעל המפה. ‏docs/sentence-search.md.

   הסינון עצמו נעשה בדפדפן, על ‎allActiveProperties‎ - אותה רשימה שהמפה
   כבר טוענת - ולכן המונה שבכפתור "הצג N נכסים" הוא בדיוק מספר הפינים.
   ‏searchState מתעדכן גם הוא, כדי שהחיפוש השמור (‏ssaCapture) והעוזר
   בוואטסאפ יקבלו את מה שכתוב במשפט.
   ============================================================ */

/* שורות התוצאות שמתחת למפה נפתחות רק כשמבקשים אותן ("הצג N נכסים", Enter,
   או כתובת שמגיעה עם חיפוש). עד אז כל שינוי במשפט מזיז את המפה בלבד -
   אחרת כל לחיצה בבורר הייתה פותחת רשימה ארוכה ודוחפת את הדף. */
let resultsMode = false;

function sentenceRoomsSet(r, roomsIn){
  if (v10On()){
    if (roomsIn && roomsIn.length) return new Set(roomsIn.map(n => n >= 6 ? '+6' : String(n)));
    if (!r) return new Set();
    return new Set(ROOM_OPTIONS_V10.filter(o => { const n = o === '+6' ? 6 : Number(o); return n >= Math.floor(r[0]) && n <= r[1]; }));
  }
  if (!r) return new Set();
  return new Set(ROOM_OPTIONS.filter(o => {
    const n = o === '+6' ? 6 : parseFloat(o);
    return n >= r[0] && n <= r[1];
  }));
}

function syncSearchStateFromSentence(st){
  const Core = sentence.Core;
  const t = Core.typeDef(st.type);
  const commercial = !!t.commercial;
  searchState.activeTab = commercial ? 'commercial' : (st.deal || 'sale');
  const s = commercial ? searchState.c : searchState.r;
  if (commercial) searchState.c.deal = st.deal || '';
  // ‏R5-4: כמה סוגים / שכונות מהמשפט
  s.ptypes = st.types && st.types.length
    ? new Set(st.types.flatMap(k => Core.typeDef(k).ptypes || []))
    : new Set(t.ptypes || []);
  s.rooms = sentenceRoomsSet(st.rooms, st.roomsIn);
  s.hoods = new Set(st.hoods && st.hoods.length ? st.hoods : (/^hood:/.test(st.area || '') ? [st.area] : []));
  searchState.hasAi = !!st.ai;
  /* ‏collectFormValues() קורא את המחיר משדות המודאל, ולכן הוא נכתב גם לשם */
  const setVal = (id, v)=>{ const el = document.getElementById(id); if (el) el.value = v ? String(v) : ''; };
  const pre = commercial ? 'c' : 'r';
  setVal(pre + 'PriceMax', st.priceMax);
  setVal(pre + 'PriceMin', st.priceMin);

  /* שכונה שנבחרה במשפט היא גם הסימון שלה על המפה (‏drawHoodShapes), ו-
     fitMapToMarkers מתמקד בה - כולל שכונה שאין בה כרגע אף פין. */
  const hood = /^hood:/.test(st.area || '') ? st.area.slice(5) : null;
  const hoodProp = hood && allActiveProperties.find(p => String(p.neighborhood_id) === hood);
  hoodState.selected = hoodProp ? new Set([hoodProp.neighborhood_id]) : new Set();
  drawHoodShapes();
}

function renderSentenceMapTag(results, st){
  const tag = document.getElementById('ssMapTag');
  if (!tag) return;
  const n = results.length;
  const label = sentence.Core.areaLabel(st.area, sentence.areas(), { marketLabel: CityCtx.label() });
  tag.textContent = `${n === 1 ? 'נכס אחד' : n.toLocaleString('he-IL') + ' נכסים'} באזור · ${label}`;
  tag.hidden = false;
}

let sentenceDeepLink = false;

/* ============================================================
   הסינון המתקדם, מתוך הכרטיס
   ------------------------------------------------------------
   אותם שני מודאלים של החיפוש הקודם (מגורים / מסחרי). מה שיש לו מקום
   במשפט - חדרים, מחיר, סוג נכס ועסקה מסחרית - נכנס למשפט ומופיע בו; כל
   השאר (קומה, מ״ר, מאפיינים, מצב, כניסה…) הופך לפרדיקט אחד ש-Core מחיל
   על כל מונה. לכן גם עם סינון מתקדם "הצג N נכסים" הוא מספר הפינים.
   ============================================================ */
let advancedCount = 0;
// הסינון המתקדם שהוחל, כמחרוזת כתובת - נכתב לכתובת (‏urlExtra), כדי שחזרה מדף נכס תשמור עליו
let appliedAdvancedQs = '';
// הפרמטרים של קישור עם סינון מתקדם: מוחלים כשהנכסים נטענים (ראו onSentenceChange)
let deepLinkParams = null;
// מונע ציור כפול כשהסינון מהכתובת מוחל בתוך הטעינה
let sentenceQuiet = false;

/* ---------- הסינון המתקדם בכתובת ----------
   מה שאינו במשפט (מאפיינים, קומה, מ״ר, מצב, כניסה…) הוא פרדיקט, והמשפט אינו
   יודע לכתוב אותו. עד 21.10.2026 הוא לא נכתב, וחזרה מדף נכס פתחה את החיפוש
   בלעדיו - "3 חדרים עם ממ״ד" החזיר דירות בלי ממ״ד (‏#874). טבלה אחת לכתיבה
   ולקריאה: [פרמטר, שדה ב-searchState, סוג, סיומת השדה במודאל, רק ל-].
   שדה שנקרא ב-collectFormValues נכתב גם למודאל - משם הוא נקרא בכל החלה. */
const ADV_URL_PARAMS = [
  ['features',  'propertyFeatures', 'set'],
  ['listing',   'listingFeatures',  'set'],
  ['floorMin',  'floorMin',  'num',  'FloorMin'],
  ['floorMax',  'floorMax',  'num',  'FloorMax'],
  ['sizeMin',   'sizeMin',   'num',  'SizeMin'],
  ['sizeMax',   'sizeMax',   'num',  'SizeMax'],
  ['condition', 'condition', 'enum', 'Condition', 'r'],
  ['status',    'projectStatus', 'enum', 'ProjectStatus'],
  ['moveIn',    'moveInDate', 'date', 'MoveInDate'],
  ['soon',      'moveInSoon', 'bool', 'MoveInSoon'],
  ['text',      'freeText',  'text', 'FreeText'],
  ['restrooms', 'restrooms', 'loc',  null, 'c'],
  ['storageAt', 'storage',   'loc',  null, 'c'],
  ['mamadAt',   'mamad',     'loc',  null, 'c'],
  // ‏P1-N1: מחיר למ"ר (מחושב בדפדפן) ופרויקטים חדשים (מכירה)
  ['ppsqmMin',  'ppsqmMin',  'num',  'PpsqmMin'],
  ['ppsqmMax',  'ppsqmMax',  'num',  'PpsqmMax'],
  ['newOnly',   'newOnly',   'bool', 'NewOnly', 'r'],
];

function advancedToParams(s, commercial){
  const out = [];
  ADV_URL_PARAMS.forEach(([param, key, kind, , only])=>{
    if (only && only !== (commercial ? 'c' : 'r')) return;
    const v = s[key];
    let str = '';
    if (kind === 'set') str = [...(v || [])].join(',');
    else if (kind === 'bool') str = v ? '1' : '';
    else if (kind === 'text') str = String(v || '').trim().slice(0, 80);
    else str = v === null || v === undefined ? '' : String(v);
    if (str) out.push(param + '=' + encodeURIComponent(str));
  });
  return out.join('&');
}

/* מחזיר true אם משהו הוחל. כל ערך נבדק: קוד שאינו ברשימה, מספר שאינו מספר
   או ערך שאין לו אפשרות בבורר - נזרק, כמו שאר הכתובת. */
function advancedFromParams(params, commercial){
  const s = commercial ? searchState.c : searchState.r;
  const pre = commercial ? 'c' : 'r';
  const knownSet = {
    propertyFeatures: new Set((commercial ? COMMERCIAL_PROPERTY_FEATURES : RESIDENTIAL_PROPERTY_FEATURES).map(f => f[0])),
    listingFeatures: new Set(LISTING_FEATURES.map(f => f[0])),
  };
  let any = false;
  ADV_URL_PARAMS.forEach(([param, key, kind, field, only])=>{
    if (only && only !== pre) return;
    const raw = (params.get(param) || '').trim();
    if (!raw) return;
    const el = field ? document.getElementById(pre + field) : null;
    let val = null;
    if (kind === 'set'){
      const codes = raw.split(',').map(v => v.trim()).filter(v => knownSet[key].has(v));
      if (!codes.length) return;
      codes.forEach(c => s[key].add(c));
      any = true;
      return;
    }
    if (kind === 'num'){ const n = Number(raw); if (!Number.isFinite(n)) return; val = String(n); }
    else if (kind === 'enum'){ if (!el || ![...el.options].some(o => o.value === raw)) return; val = raw; }
    else if (kind === 'date'){ if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return; val = raw; }
    else if (kind === 'bool'){ if (raw !== '1') return; val = true; }
    else if (kind === 'text') val = raw.slice(0, 80);
    else if (kind === 'loc'){ if (raw !== 'building' && raw !== 'unit') return; val = raw; }
    s[key] = val;
    if (el){ if (kind === 'bool') el.checked = true; else el.value = val; }
    any = true;
  });
  return any;
}

function renderAdvancedBadge(){
  const el = document.getElementById('ssAdvancedCount');
  if (!el) return;
  const n = sentence && sentence.hasExtra() ? advancedCount : 0;
  el.hidden = !n;
  el.textContent = n || '';
  // אותו מונה על "סינון" בסרגל הנכסים (‏R5-3C) ועל המשפך שבראש התוצאות
  document.querySelectorAll('#allProps .pp-filter-n, #srFilterBtn .pp-filter-n')
    .forEach(b => { b.hidden = !n; b.textContent = n || ''; });
}

/* ---------- ‏A2-6: התמונות הקבועות של הכניסות להחלקה (תומר 22:00) ----------
   ארבע תמונות AI (לא נכסים אמיתיים, ולכן alt ריק ובלי קישור לנכס): ‏ext-1 בית אבן, ‏ext-2
   בניין בוטיק, ‏ext-3 פרגולה עם נוף, ‏ext-4 מטבח. ‏ext-N.webp ‏(96x128) לכפתור שבסרגל,
   ‏ext-N-card.webp ‏(240x320) לכרטיס ההזמנה, ב-assets/swipe-thumbs/ (‏29.10). ‏SWIPE_THUMBS_READY
   דלוק מאז שהתמונות נכנסו לריפו. כשהוא כבוי, הכפתור הוא האייקון של שני הכרטיסים והכרטיס מציג
   את תמונות הנכסים */
const SWIPE_THUMBS_READY = true;
const SWIPE_THUMBS = [1, 2, 3, 4];
const swipeThumb = (n, card) => '/assets/swipe-thumbs/ext-' + n + (card ? '-card' : '') + '.webp';
// בערימה של שלוש מתוך ארבע: התמונה שנכנסת מלמטה היא זו שאינה מוצגת עכשיו (‏data-n)
const swipeThumbMissing = stack => SWIPE_THUMBS.find(n => !stack.querySelector('img[data-n="' + n + '"]'));
/* ‏C7: הכפתור והכרטיס לא מציגים את אותה תמונה למעלה באותו רגע - החלפה שהייתה מביאה למעלה את
   התמונה העליונה של השני מדלגת על הסבב הזה */
const swipeThumbClash = (stack, otherSel) => {
  const next = stack.children[stack.children.length - 2], other = document.querySelector(otherSel);
  return !!(next && other && next.dataset.n === other.dataset.n);
};
/* ‏C8 (ד), ‏F7: התגית "חדש באתר" עד 30 יום אחרי העלייה לאוויר - תאריך, לא מונה.
   **ביום המיזוג: INVITE_GO_LIVE = תאריך המיזוג** (שורה ב-"Merge impact" של PR 1010) */
const INVITE_GO_LIVE = '2026-10-29';
const INVITE_NEW_TAG_UNTIL = Date.parse(INVITE_GO_LIVE + 'T00:00:00+02:00') + 30 * 864e5;
const SWIPE_ICON = '<svg class="ppv-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="11" height="15" rx="2"/><rect x="9" y="3" width="11" height="15" rx="2"/></svg>';

/* ‏A2-7 (תומר 20:21, התווית של גבריאלה 20:31): הכפתור שבסרגל - שלוש תמונות מהסט הקבוע
   שמוחלקות כל 3.6 שניות, פעם ימינה ופעם שמאלה, עד 6 החלקות ורק כש-60% ממנו על המסך.
   ‏reduced-motion - סטטי. ‏C7 (2): מתחיל מתמונה אחרת מכרטיס ההזמנה, כדי שאותה תמונה לא
   תופיע פעמיים זו לצד זו. תמונה שלא נטענה - חוזר האייקון. רוחב קבוע לכל רוחב מסך, בלי CLS */
function v10MiniSwipe(btn){
  btn.dataset.noTitle = '';
  btn.setAttribute('aria-label', 'גלישה בהחלקה');
  const labels = '<span class="ppv-l ppv-long">גלישה בהחלקה</span><span class="ppv-l ppv-short">החלקה</span>';
  if (!SWIPE_THUMBS_READY){ btn.innerHTML = SWIPE_ICON + labels; return; }
  // מלמטה למעלה; העליונה ext-3 - בכרטיס ההזמנה העליונה ext-1 (‏C7)
  btn.innerHTML = '<span class="ppv-stack" aria-hidden="true">' +
    [2, 4, 3].map(n => '<img src="' + swipeThumb(n) + '" alt="" width="24" height="32" decoding="async" data-n="' + n + '">').join('') +
    '</span>' + SWIPE_ICON + labels;
  btn.classList.add('has-thumbs');
  // תמונה שלא נטענה - חוזר האייקון באותו מקום ובאותו רוחב
  btn.querySelectorAll('.ppv-stack img').forEach(img => img.addEventListener('error', () => btn.classList.remove('has-thumbs'), { once:true }));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  let swipes = 0, timer = 0, onScreen = false, busy = false;
  const stack = btn.querySelector('.ppv-stack');
  // ההחלפה רק אחרי שהתמונה הבאה נטענה - בלי ריבוע ריק באמצע התנועה
  const step = () => {
    const top = stack.lastElementChild;
    if (busy || !top || swipes >= 6 || !btn.classList.contains('has-thumbs')){ if (swipes >= 6) stop(); return; }
    if (swipeThumbClash(stack, '#allProps .psi-stack img:last-child')) return;
    busy = true;
    const n = swipeThumbMissing(stack);
    const pre = new Image();
    pre.onload = () => {
      top.classList.add(swipes % 2 ? 'is-out-l' : 'is-out-r');
      swipes++;
      setTimeout(() => {
        top.classList.remove('is-out-l', 'is-out-r');
        top.dataset.n = n; top.src = pre.src;
        stack.prepend(top);
        busy = false;
      }, 420);
    };
    pre.onerror = () => { busy = false; };
    pre.src = swipeThumb(n);
  };
  const stop = () => { clearInterval(timer); timer = 0; };
  // רץ רק כש-60% מהכפתור על המסך והלשונית גלויה; ממשיך מאותה ספירה כשחוזרים
  const sync = () => { stop(); if (onScreen && !document.hidden && swipes < 6) timer = setInterval(step, 3600); };
  new IntersectionObserver(es => es.forEach(en => { onScreen = en.intersectionRatio >= 0.6; sync(); }), { threshold: [0, 0.6] }).observe(btn);
  document.addEventListener('visibilitychange', sync);
  // ריחוף בעכבר - החלקה אחת
  btn.addEventListener('mouseenter', () => { if (swipes < 6) step(); });
}

/* ‏R5-3C (v10): בסרגל "נכסים בעפולה והעמק" - "סינון" (אותו חלון כמו בחיפוש), המיון,
   ואייקון החלקה עם הסינון הנוכחי (‏R5-5). שלושתם בשורה אחת גם בטלפון */
(function v10ShelfToolbar(){
  if (!v10On()) return;
  const controls = document.querySelector('#allProps .pp-controls');
  if (!controls || controls.querySelector('.pp-filter-btn')) return;
  const filter = document.createElement('button');
  filter.type = 'button';
  filter.className = 'pp-filter-btn';
  filter.innerHTML = 'סינון <b class="pp-filter-n" hidden></b>';
  filter.addEventListener('click', () => document.getElementById('ssAdvancedBtn')?.click());
  const view = document.createElement('a');
  view.className = 'pp-view-btn';
  view.href = '/swipe';
  view.dataset.swipeVia = 'results_toolbar';
  v10MiniSwipe(view);
  controls.prepend(filter);
  controls.appendChild(view);
})();

/* הלשונית של חלון הסינון: 'all' כשבמשפט אין עסקה (‏"כל הנכסים"). ‏searchState.activeTab אינו
   מכיר 'all' (בלי עסקה הוא 'sale'), ולכן buildAdvanced עם סוגים מהחלון היה כופה מכירה. */
function advSheetTab(){
  const r = searchState.r;
  // סינון שחל רק במכירה (מחיר למ"ר, פרויקטים חדשים) נשאר על "מכירה": ב"הכול" הוא מוסתר ואינו חל
  const saleOnly = r.ppsqmMin || r.ppsqmMax || r.newOnly || r.projectStatus;
  return searchState.activeTab !== 'commercial' && !saleOnly && sentence && sentence.loaded() && !sentence.state().deal ? 'all' : searchState.activeTab;
}
function applyAdvancedFilters(tabOver){
  collectFormValues();
  document.querySelectorAll('.filter-modal-overlay').forEach(m => m.classList.remove('open'));
  const tab = tabOver || (Array.isArray(searchState.r.types) ? advSheetTab() : searchState.activeTab);
  const b = buildAdvanced(tab);
  const { s, commercial, propFeats, pt, rooms } = b;
  advancedCount = b.checks;
  appliedAdvancedQs = b.checks ? advancedToParams(s, commercial) : '';
  sentence.applyAdvanced(b.patch, b.pred, b.label);
  if (v10On() && window.shukTrack){
    // שמות השדות בלבד, בלי ערכים
    const fields = [...propFeats, ...s.listingFeatures];
    [['price', s.priceMin || s.priceMax], ['ppsqm', s.ppsqmMin || s.ppsqmMax], ['type', pt.length || (s.types && s.types.length)], ['rooms', rooms.length],
     ['floor', s.floorMin || s.floorMax], ['size', s.sizeMin || s.sizeMax], ['condition', !commercial && s.condition],
     ['status', s.projectStatus], ['newOnly', s.newOnly], ['soon', s.moveInSoon], ['moveIn', s.moveInDate], ['text', s.freeText],
     ['restrooms', commercial && s.restrooms], ['storageAt', commercial && s.storage], ['mamadAt', commercial && s.mamad],
     ['hoods', s.hoods && s.hoods.size]]
      .forEach(([k, v]) => { if (v) fields.push(k); });
    let results = null;
    try { results = sentence.count(); } catch (e) {}
    window.shukTrack('adv_filter_apply', { deal: tab, surface: 'home_modal', fields: fields.join(',').slice(0, 100),
      field_count: fields.length, result_count: results, missing_shown: 0 });
  }
}

/* המשפט והפרדיקט של הסינון המתקדם, מתוך searchState (‏r או c לפי tab). ‏applyAdvancedFilters
   מחילה אותם, ו-FilterSheet (‏A3-2) סופרת איתם את הטיוטה - כך המונה בחלון שווה לתוצאה.
   ‏s.types (מערך מפתחות של FilterConfig) קיים רק כשהבחירה הגיעה מ-FilterSheet: אז הסוג,
   העסקה וההדמיה הם המצב המלא של החלון, ולא תוספת למשפט. */
function buildAdvanced(tab){
  const Core = sentence.Core;
  const commercial = tab === 'commercial';
  const s = commercial ? searchState.c : searchState.r;
  const cur = sentence.state();
  const fromSheet = Array.isArray(s.types);

  const patch = {};
  // במסחרי אין חדרים (החלון אינו מציג אותם) - ושארית מחיפוש מגורים לא מסננת
  if (commercial) s.rooms = new Set();
  const rooms = [...s.rooms].map(r => r === '+6' ? 6 : parseFloat(r)).filter(Number.isFinite);
  if (v10On()){
    /* ‏R5-2/R5-4: ‏3 ו-5 הם 3 או 5, לא 3-5. אחד → הטווח שלו (‏N עד N.5) */
    const ints = [...new Set(rooms.map(n => Math.min(6, Math.floor(n))))].sort((a, b) => a - b);
    patch.rooms = ints.length === 1 ? (ints[0] >= 6 ? [6, 99] : [ints[0], ints[0] + 0.5]) : null;
    patch.roomsIn = ints.length > 1 ? ints : null;
  } else
  patch.rooms = rooms.length ? [Math.min(...rooms), s.rooms.has('+6') ? 99 : Math.max(...rooms)] : null;
  patch.priceMax = s.priceMax ? Number(s.priceMax) : null;
  patch.priceMin = s.priceMin ? Number(s.priceMin) : null;
  if (commercial) patch.deal = s.deal || null;
  else if (fromSheet) patch.deal = tab === 'all' ? null : tab;
  if (fromSheet) patch.ai = !!searchState.hasAi;

  const checks = [];
  const pt = [...s.ptypes];
  if (fromSheet){
    // ‏FilterConfig.TYPES: אחד ← הסוג במשפט, כמה ← types, אף אחד ← "הכול" של העסקה
    if (s.types.length > 1) patch.types = s.types.slice();
    else patch.type = s.types[0] || (commercial ? 'commercial' : 'any');
  } else {
  /* סוג הנכס: קבוצה שלמה ← הסוג במשפט; ערך אחד ← הסוג "הגולמי"; כמה ערכים
     שאינם קבוצה ← פרדיקט, והמשפט אומר "נכס" / "נכס מסחרי". */
  const same = (a, b)=> a.length === b.length && a.every(x => b.includes(x));
  const group = Core.TYPES.find(t => t.ptypes && same(t.ptypes, pt) && !!t.commercial === commercial);
  if (!pt.length) patch.type = commercial ? 'commercial' : (Core.typeDef(cur.type).commercial ? 'any' : cur.type);
  else if (group) patch.type = group.key;
  else if (pt.length === 1) patch.type = 'raw:' + pt[0];
  // ‏R5-4 (v10): כמה סוגים נכנסים למשפט ולכתובת (‏ptype=a,b), לא רק כפרדיקט
  else if (v10On()){
    // הקבוצות שנבחרו (‏"דירה" = דירה, דופלקס…) נשארות קבוצות, ולא נפרשות לערכים גולמיים
    const curPt = (cur.types || []).flatMap(k => Core.typeDef(k).ptypes || []);
    patch.types = cur.types && cur.types.length && same([...new Set(curPt)], pt) ? cur.types : pt.map(x => 'raw:' + x);
  }
  else { patch.type = commercial ? 'commercial' : 'any'; checks.push(p => pt.includes(p.property_type)); }
  }
  if (v10On()){
    const hs = [...(s.hoods || [])];
    if (hs.length > 1) patch.hoods = hs;
    else if (hs.length === 1) patch.area = hs[0];
    else if (/^hood:/.test(cur.area || '') || (cur.hoods && cur.hoods.length)) patch.area = 'all';
  }
  const feats = p => Array.isArray(p.features) ? p.features : [];
  [...s.listingFeatures].forEach(code => {
    if (code === 'has_photo') checks.push(p => Array.isArray(p.images) && p.images.length > 0);
    else if (code === 'has_price') checks.push(p => p.price !== null && p.price !== undefined);
    else if (code === 'tour_3d') checks.push(p => /^http/i.test(p.tour_3d_url || '') || p.has_virtual_tour === true);
    else checks.push(p => feats(p).includes(code));
  });
  const propFeats = [...s.propertyFeatures];
  /* מה נחשב "יש בנכס" (מרפסת ← גם מרפסת שמש, ממ״ד ← גם ממ״ד בנכס מסחרי) -
     כלל אחד לאתר ולבוטים, ב-assets/search-core.js. */
  if (propFeats.length) checks.push(p => SearchCore.hasFeatures(p, propFeats));
  const featChecks = checks.length;
  const num = v => (v === null || v === undefined || v === '') ? null : Number(v);
  const range = (field, lo, hi)=>{
    lo = num(lo); hi = num(hi);
    if (lo === null && hi === null) return;
    checks.push(p => {
      const v = num(p[field]);
      return v !== null && (lo === null || v >= lo) && (hi === null || v <= hi);
    });
  };
  range('floor', s.floorMin, s.floorMax);
  range('size_sqm', s.sizeMin, s.sizeMax);
  /* מחיר למ"ר: price_per_sqm במסד מתעלם מ-price_unit (‏docs/proposals/filters_per_deal.sql),
     ולכן כאן - מחיר שכבר למ"ר נשאר, ואחרת מחיר חלקי שטח */
  // ‏R5-8: מחיר למ"ר ו"פרויקטים חדשים" רק במכירה (ומחיר למ"ר גם במסחרי), גם אם נשארו מבחירה קודמת
  const saleTab = tab === 'sale';
  const lo = commercial || saleTab ? num(s.ppsqmMin) : null, hi = commercial || saleTab ? num(s.ppsqmMax) : null;
  if (lo !== null || hi !== null) checks.push(p => {
    const v = pricePerSqm(p);
    return v !== null && (lo === null || v >= lo) && (hi === null || v <= hi);
  });
  if (!commercial && saleTab && s.newOnly) checks.push(p => !!p.project_status || p.condition === 'new_from_contractor');
  if (!commercial && s.condition) checks.push(p => p.condition === s.condition);
  // סטטוס הפרויקט רק במכירה (‏P1-N1); מוסתר בשכירות ובמסחרי ולכן לא חל שם
  if (s.projectStatus && (!v10On() || (!commercial && tab === 'sale'))) checks.push(p => p.project_status === s.projectStatus);
  if (s.moveInSoon) checks.push(p => p.move_in_soon === true);
  if (s.moveInDate) checks.push(p => !!p.move_in_date && p.move_in_date >= s.moveInDate);
  if (commercial){
    if (s.restrooms) checks.push(p => p.restrooms_location === s.restrooms);
    if (s.storage) checks.push(p => p.storage_location === s.storage);
    if (s.mamad) checks.push(p => p.mamad_location === s.mamad);
  }
  const q = Core.norm(s.freeText || '');
  // ‏SearchCore.textHas: מה שהתאים כתת-מחרוזת עדיין מתאים, ובנוסף כתיב מלא
  // וחסר - "העליה" מוצא את "עלייה" (‏docs/street-registry.md)
  if (q) checks.push(p => window.SearchCore.textHas([p.title, p.street, p.address, p.city, p.neighborhood_name].join(' '), s.freeText));

  /* כשהסינון הוא רק מאפיינים, ההודעה על חיפוש ריק אומרת על מה מוותרים
     ("בלי ממ״ד יש 12 נכסים") - ולא "בלי הסינון המתקדם". */
  let label = null;
  if (propFeats.length && checks.length === featChecks && featChecks === 1){
    const names = new Map([...(commercial ? COMMERCIAL_PROPERTY_FEATURES : RESIDENTIAL_PROPERTY_FEATURES)]);
    const list = propFeats.map(f => names.get(f) || f);
    label = list.length > 1 ? list.slice(0, -1).join(', ') + ' ו' + list[list.length - 1] : list[0];
  }
  return { patch, pred: checks.length ? (p => checks.every(c => c(p))) : null, checks: checks.length, label, s, commercial, propFeats, pt, rooms };
}

/* ---------- ‏A3-2 / A3-3: תיבת הסינון האחידה בדף הבית (‏assets/filter-sheet.js) ----------
   עם הדגל, כל מקום שפתח את "סינון מתקדם" (המשפט, ראש התוצאות, "סינון" במדף, הפאנל שב-hero
   והחלון המסחרי) פותח את FilterSheet. הסעיפים בסדר המשותף 1-13 (‏docs/filter-sheet.md), הסוגים
   מ-FilterConfig.TYPES (‏C3), הטיוטה היא עותק של searchState, והמונה בחלון מחושב ב-buildAdvanced
   של אותה טיוטה - כמו ההחלה. ההחלה עוברת ב-applyAdvancedFilters, ושורות התוצאות נשארות
   התצוגה (‏R0/R1) באותה נקודה על המסך. */
const FS_BLANK = {
  r: () => ({ priceMin:null, priceMax:null, rooms:new Set(), ptypes:new Set(), listingFeatures:new Set(), propertyFeatures:new Set(), condition:'', projectStatus:'', floorMin:null, floorMax:null, sizeMin:null, sizeMax:null, moveInDate:'', moveInSoon:false, freeText:'', ppsqmMin:null, ppsqmMax:null, newOnly:false, hoods:new Set(), types:[] }),
  c: () => ({ deal:'', priceMin:null, priceMax:null, rooms:new Set(), ptypes:new Set(), listingFeatures:new Set(), propertyFeatures:new Set(), projectStatus:'', floorMin:null, floorMax:null, sizeMin:null, sizeMax:null, restrooms:'', storage:'', mamad:'', moveInDate:'', moveInSoon:false, freeText:'', ppsqmMin:null, ppsqmMax:null, hoods:new Set(), types:[] }),
};
function fsClone(o){
  const c = {};
  Object.keys(o).forEach(k => { const v = o[k]; c[k] = v instanceof Set ? new Set(v) : Array.isArray(v) ? v.slice() : v; });
  return c;
}
// הסוגים שבמשפט, כמפתחות של FilterConfig (‏"הכול" של העסקה = אף אחד)
function fsTypesFromSentence(commercial){
  const st = sentence.state();
  const keys = st.types && st.types.length ? st.types : (st.type && st.type !== 'any' && st.type !== 'commercial' ? [st.type] : []);
  const allowed = new Set((FC_TYPES[commercial ? 'comm' : 'res'] || []).map(t => t.key));
  return keys.filter(k => allowed.has(k) && k !== 'any' && k !== 'commercial');
}
// המונה של הטיוטה: אותו buildAdvanced על עותק של searchState, ואותו filter של התוצאות
function fsCount(d, patchOver){
  const keep = { r: searchState.r, c: searchState.c, ai: searchState.hasAi };
  try {
    searchState.r = fsClone(d.r); searchState.c = fsClone(d.c); searchState.hasAi = d.ai;
    const k = d.tab === 'commercial' ? 'c' : 'r';
    if (patchOver) Object.assign(searchState[k], patchOver);
    const b = buildAdvanced(d.tab);
    return sentence.countWith(b.patch, b.pred);
  } catch (e){ return 0; }
  finally { searchState.r = keep.r; searchState.c = keep.c; searchState.hasAi = keep.ai; }
}
// השדות ש-collectFormValues קוראת מהחלון הישן - כדי שההחלה תקרא בדיוק את הטיוטה
function fsWriteDom(d){
  const put = (id, v) => { const el = document.getElementById(id); if (el) el.value = v == null ? '' : String(v); };
  const chk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };
  ['r', 'c'].forEach(pre => {
    const x = d[pre];
    put(pre + 'PriceMin', x.priceMin); put(pre + 'PriceMax', x.priceMax);
    put(pre + 'FloorMin', x.floorMin); put(pre + 'FloorMax', x.floorMax);
    put(pre + 'SizeMin', x.sizeMin); put(pre + 'SizeMax', x.sizeMax);
    put(pre + 'MoveInDate', x.moveInDate); chk(pre + 'MoveInSoon', x.moveInSoon);
    put(pre + 'FreeText', x.freeText); put(pre + 'PpsqmMin', x.ppsqmMin); put(pre + 'PpsqmMax', x.ppsqmMax);
    put(pre + 'ProjectStatus', x.projectStatus);
  });
  put('rCondition', d.r.condition); chk('rNewOnly', d.r.newOnly);
}
function fsSelectOpts(id){
  const el = document.getElementById(id);
  return el ? [...el.options].filter(o => o.value).map(o => ({ value: o.value, label: o.textContent.replace(/\s*\(.*\)\s*$/, '').trim() })) : [];
}
function openHomeFilterSheet(trigger){
  const tab0 = advSheetTab();
  const d = { tab: tab0, r: fsClone(searchState.r), c: fsClone(searchState.c), ai: !!searchState.hasAi };
  d.r.hoods = new Set(searchState.r.hoods || []); d.c.hoods = new Set(searchState.c.hoods || []);
  d.r.types = tab0 !== 'commercial' ? fsTypesFromSentence(false) : [];
  d.c.types = tab0 === 'commercial' ? fsTypesFromSentence(true) : [];
  d.r.ptypes = new Set(); d.c.ptypes = new Set();
  const X = () => d.tab === 'commercial' ? d.c : d.r;
  const comm = () => d.tab === 'commercial';
  // מונה לאפשרות: הטיוטה עם השינוי הזה בלבד
  const cnt = over => fsCount(d, over);
  const set = (k, v) => { X()[k] = v; };
  const setOf = k => [...(X()[k] || [])];
  const pool = () => (allActiveProperties || []).filter(p => comm()
    ? p.category === 'commercial' && (!d.c.deal || p.deal_type === d.c.deal)
    : p.category !== 'commercial' && (d.tab === 'all' || p.deal_type === d.tab));
  const sections = [
    { key: 'deal', title: 'סוג עסקה', kind: 'seg', wide: true,
      options: () => [{ value: 'all', label: 'הכול' }, { value: 'sale', label: 'מכירה' }, { value: 'rent', label: 'השכרה' }, { value: 'commercial', label: 'מסחרי' }],
      get: () => d.tab, set: (_, v) => { d.tab = v; } },
    { key: 'cdeal', title: 'מסחרי למכירה או להשכרה', kind: 'seg', wide: true, hidden: () => !comm(),
      options: () => [{ value: '', label: 'הכול' }, { value: 'sale', label: 'מכירה' }, { value: 'rent', label: 'השכרה' }],
      get: () => d.c.deal || '', set: (_, v) => { d.c.deal = v; } },
    { key: 'type', title: 'סוג נכס', kind: 'chips', multi: true, wide: true,
      options: () => (FC_TYPES[comm() ? 'comm' : 'res'] || []).filter(t => t.key !== 'any' && t.key !== 'commercial')
        .map(t => ({ value: t.key, label: t.label, count: cnt({ types: [t.key] }) })),
      get: () => X().types, set: (_, v) => set('types', v) },
    { key: 'hoods', title: 'אזור ושכונות', kind: 'chips', multi: true, wide: true,
      options: () => {
        const names = new Map();
        pool().forEach(p => { if (p.neighborhood_id && !names.has('hood:' + p.neighborhood_id)) names.set('hood:' + p.neighborhood_id, p.neighborhood_name || ''); });
        return [...names.entries()].filter(([, n]) => n).map(([k, n]) => ({ value: k, label: n, count: cnt({ hoods: new Set([k]) }) }))
          .sort((a, b) => b.count - a.count);
      },
      get: () => setOf('hoods'), set: (_, v) => set('hoods', new Set(v)) },
    { key: 'rooms', title: 'חדרים', kind: 'chips', multi: true,
      hidden: () => comm() || (d.r.types.length > 0 && d.r.types.every(k => k === 'land')),
      options: () => ROOM_OPTIONS_V10.map(r => ({ value: r, label: r === '+6' ? '6+' : r, count: cnt({ rooms: new Set([r]) }) })),
      get: () => setOf('rooms'), set: (_, v) => set('rooms', new Set(v)) },
    { key: 'price', title: 'מחיר', kind: 'range', placeholders: ['מ-₪', 'עד ₪'],
      get: () => [X().priceMin, X().priceMax], set: (_, v) => { X().priceMin = v[0]; X().priceMax = v[1]; } },
    { key: 'ppsqm', title: 'מחיר למ"ר', kind: 'range', placeholders: ['מ-₪ למ״ר', 'עד ₪ למ״ר'], hidden: () => d.tab === 'rent' || d.tab === 'all',
      get: () => [X().ppsqmMin, X().ppsqmMax], set: (_, v) => { X().ppsqmMin = v[0]; X().ppsqmMax = v[1]; } },
    { key: 'listing', title: 'מאפייני מודעה', kind: 'chips', multi: true, wide: true,
      options: () => {
        const moshav = pool().some(p => (p.features || []).includes('moshav_kibbutz_only'));
        const list = LISTING_FEATURES.filter(([k]) => k !== 'moshav_kibbutz_only' || (!comm() && (moshav || X().listingFeatures.has(k))))
          .map(([k, l]) => ({ value: k, label: l, count: cnt({ listingFeatures: new Set([...X().listingFeatures, k]) }) }));
        // ‏✨ הדמיה - דגל מחוץ ל-r/c (‏searchState.hasAi), באותו סעיף
        const ai = { value: '__ai', label: '✨ עם הדמיה', count: (() => { const k = d.ai; d.ai = true; const n = cnt(); d.ai = k; return n; })() };
        return [ai].concat(list);
      },
      get: () => (d.ai ? ['__ai'] : []).concat(setOf('listingFeatures')),
      set: (_, v) => { d.ai = v.includes('__ai'); X().listingFeatures = new Set(v.filter(x => x !== '__ai')); } },
    { key: 'features', title: 'מאפייני הנכס', kind: 'chips', multi: true, wide: true,
      options: () => (comm() ? COMMERCIAL_PROPERTY_FEATURES : RESIDENTIAL_PROPERTY_FEATURES)
        .filter(([k]) => d.tab !== 'rent' || k !== 'exclusive')
        .map(([k, l]) => ({ value: k, label: l, count: cnt({ propertyFeatures: new Set([...X().propertyFeatures, k]) }) })),
      get: () => setOf('propertyFeatures'), set: (_, v) => set('propertyFeatures', new Set(v)) },
    { key: 'floor', title: 'קומה', kind: 'range', more: true, placeholders: ['מקומה', 'עד קומה'],
      get: () => [X().floorMin, X().floorMax], set: (_, v) => { X().floorMin = v[0]; X().floorMax = v[1]; } },
    { key: 'size', title: () => comm() ? 'גודל (במ"ר)' : 'גודל דירה (במ"ר)', kind: 'range', more: true, placeholders: ['מ-מ״ר', 'עד מ״ר'],
      get: () => [X().sizeMin, X().sizeMax], set: (_, v) => { X().sizeMin = v[0]; X().sizeMax = v[1]; } },
    { key: 'condition', title: 'מצב הנכס', kind: 'chips', more: true, hidden: () => comm(),
      options: () => fsSelectOpts('rCondition').map(o => Object.assign(o, { count: cnt({ condition: o.value }) })),
      get: () => d.r.condition || null, set: (_, v) => { d.r.condition = v || ''; } },
    { key: 'newOnly', title: 'פרויקטים חדשים', kind: 'chips', more: true, hidden: () => d.tab !== 'sale',
      options: () => [{ value: '1', label: 'פרויקטים חדשים ונכסים חדשים מקבלן', count: cnt({ newOnly: true }) }],
      get: () => d.r.newOnly ? '1' : null, set: (_, v) => { d.r.newOnly = !!v; } },
    { key: 'status', title: 'סטטוס הפרויקט', kind: 'chips', more: true, hidden: () => d.tab !== 'sale' || !(d.r.newOnly || d.r.projectStatus),
      options: () => fsSelectOpts('rProjectStatus').map(o => Object.assign(o, { count: cnt({ projectStatus: o.value }) })),
      get: () => d.r.projectStatus || null, set: (_, v) => { d.r.projectStatus = v || ''; } },
    { key: 'entry', title: () => comm() ? 'כניסה' : 'תאריך כניסה', kind: 'chips', more: true,
      options: () => [{ value: '1', label: comm() ? 'פנוי לכניסה מיידית' : 'כניסה קרובה (מיידית עד שנה)', count: cnt({ moveInSoon: true }) }],
      get: () => X().moveInSoon ? '1' : null, set: (_, v) => { X().moveInSoon = !!v; } },
  ].concat(['restrooms:שירותים', 'storage:מחסן', 'mamad:ממ"ד'].map(x => {
    const [k, t] = x.split(':');
    return { key: k, title: t, kind: 'seg', more: true, hidden: () => !comm(),
      options: () => [{ value: '', label: 'הכל' }, { value: 'building', label: 'בבניין' }, { value: 'unit', label: 'בנכס' }],
      get: () => d.c[k] || '', set: (_, v) => { d.c[k] = v; } };
  })).concat([
    { key: 'text', title: 'חיפוש חופשי', kind: 'text', more: true, wide: true, placeholder: 'מילות חיפוש נוספות',
      get: () => X().freeText || '', set: (_, v) => { X().freeText = v; } },
  ]);
  if (window.shukTrack) window.shukTrack('adv_filter_open', { deal: d.tab, surface: 'home_modal' });
  FilterSheet.open({
    // ‏A4 (גבריאלה 20:30): "סינון נכסים" / "סינון נדל״ן מסחרי"
    title: dd => dd.tab === 'commercial' ? 'סינון נדל״ן מסחרי' : 'סינון נכסים',
    surface: 'home', trigger: trigger || null, draft: d,
    sections,
    count: dd => fsCount(dd),
    onReset: dd => {
      dd.r = FS_BLANK.r(); dd.c = FS_BLANK.c(); dd.ai = false;
      if (window.shukTrack) window.shukTrack('adv_filter_clear', { deal: dd.tab, surface: 'home_modal' });
    },
    onApply: dd => {
      const title = document.getElementById('searchResultsTitle');
      const anchor = resultsMode && title ? title.getBoundingClientRect().top : null;
      // ‏"הכול": מה שחל רק במכירה (מחיר למ"ר, פרויקטים חדשים) יורד, כדי שלא יחזור מהכתובת
      if (dd.tab === 'all'){ dd.r.ppsqmMin = dd.r.ppsqmMax = null; dd.r.newOnly = false; dd.r.projectStatus = ''; }
      searchState.activeTab = dd.tab === 'all' ? 'sale' : dd.tab;
      searchState.r = fsClone(dd.r); searchState.c = fsClone(dd.c); searchState.hasAi = dd.ai;
      fsWriteDom(dd);
      applyAdvancedFilters(dd.tab);
      // ‏R0/R1: השורות הן התצוגה אחרי החלה, מכל מקום שהחלון נפתח ממנו
      if (!resultsMode) showSentenceResults({ track: false });
      else if (anchor != null && title){ const dlt = title.getBoundingClientRect().top - anchor; if (Math.abs(dlt) >= 1) window.scrollBy(0, dlt); }
    },
  });
}

function pricePerSqm(p){
  const price = Number(p.price), size = Number(p.size_sqm);
  if (!Number.isFinite(price) || price <= 0) return null;
  if (p.price_unit === 'sqm') return price;
  return Number.isFinite(size) && size > 0 ? Math.round(price / size) : null;
}

function clearAdvancedFilters(){
  document.getElementById('rClearFilters')?.click();
  document.getElementById('cClearFilters')?.click();
  advancedCount = 0;
  sentence.setExtra(null);
}

document.getElementById('ssAdvancedBtn')?.addEventListener('click', ()=>{
  // המודאל נבנה מחדש מהמצב הנוכחי של המשפט (חדרים, סוג, מחיר) - הקבוצות
  // שב-searchState מתחלפות עם כל שינוי במשפט, והכפתורים חייבים את החדשות
  // ‏R5-1: רשת ביטחון - העסקה של החלון היא תמיד זו שבמשפט, מכל מקום שפתח אותו
  if (sentence && sentence.loaded()) syncSearchStateFromSentence(sentence.state());
  initFilterModals();
  openModal(searchState.activeTab === 'commercial' ? 'commercialFilterModal' : 'residentialFilterModal');
});

function renderClearButton(){
  const btn = document.getElementById('ssClearBtn');
  if (!btn || !sentence) return;
  btn.classList.toggle('is-idle', sentence.isClean());
}

/* ‏"ניקוי החיפוש" שבכרטיס: אותו איפוס של הכפתור שבראש התוצאות (clearSearch)
   - המשפט, הסינון המתקדם, הסימון על המפה, השכונה והכתובת - בלי לגלול. */
document.getElementById('ssClearBtn')?.addEventListener('click', ()=>{
  if (!sentence || !sentence.loaded()) return;
  document.getElementById('rClearFilters')?.click();
  document.getElementById('cClearFilters')?.click();
  advancedCount = 0;
  resultsMode = false;
  mapDraw?.clear();
  sentence.reset();
});
document.getElementById('ssQuery')?.addEventListener('input', renderClearButton);

/* ---------- סוג הנכס מעל התוצאות ----------
   ‏"דירות למכירה" (‏?deal=sale) הציג גם מגרשים ומשרדים, כי הסוג במשפט הוא
   "נכס". כל כפתור כאן הוא סוג במשפט (‏sentence.patch), ולכן המונה, המפה,
   הכתובת והשורות זזים יחד. ‏flats - כל הדירות (רגילה, גן, גג), ‏chipOnly
   ב-sentence-search.js. סוג אחר שנבחר במשפט (‏"דירת גן", "משרד") - אף כפתור
   אינו מסומן. */
/* ‏A3-1 (תומר 20:12): הסוגים, התוויות והסדר מ-FilterConfig.TYPES (‏assets/filter-config.js) -
   אותה מפה של גיליון הסינון ושל /swipe, כולל "משקים ונחלות" (‏C3). כל צ'יפ עם מונה; סוג
   שאין בו נכס יורד, חוץ מ"הכול" ומהסוג שנבחר. ‏R3: לחיצה מסננת במקום - הצ'יפ נשאר באותה
   נקודה על המסך (‏≤1px), והשורות שומרות את הגובה שלהן בזמן הציור */
const FC_TYPES = (window.FilterConfig && FilterConfig.TYPES) || { res: [], comm: [] };
const KIND_CHIPS = [...new Set(FC_TYPES.res.concat(FC_TYPES.comm).map(t => t.key))];
let kindRowMode = '';
let kindChipsWired = false;
function renderKindChips(st){
  const box = document.getElementById('srKinds');
  if (!box) return;
  if (!kindChipsWired){
    kindChipsWired = true;
    box.addEventListener('click', (e)=>{
      const btn = e.target.closest('button[data-kind]');
      if (!btn || !sentence || !sentence.loaded()) return;
      const kind = btn.dataset.kind;
      if (!KIND_CHIPS.includes(kind)) return;
      const before = btn.getBoundingClientRect().top;
      const rows = document.getElementById('searchResultsRows');
      if (rows) rows.style.minHeight = rows.offsetHeight + 'px';
      sentence.patch({ type: kind, types: null });
      const after = box.querySelector('button[data-kind="' + kind + '"]');
      if (after){
        const d = after.getBoundingClientRect().top - before;
        if (Math.abs(d) >= 1) window.scrollBy(0, d);
      }
      // הגובה השמור משתחרר אחרי שהתמונות של השורות קיבלו מקום
      if (rows) requestAnimationFrame(() => requestAnimationFrame(() => { rows.style.minHeight = ''; }));
      // shukTrack ישירות: check_gtm_container מוצא אירועים לפי השם הזה
      if (window.shukTrack) shukTrack('search_slot_select', { slot: 'type', option: kind });
    });
  }
  const type = (st && st.types && st.types.length > 1) ? '' : ((st && st.type) || 'any');
  const comm = !!(sentence && sentence.Core && st && sentence.Core.typeDef(st.type).commercial);
  const mode = comm ? 'comm' : 'res';
  // בלי הדגל - השורה של היום: בלי "משקים ונחלות" ובלי מונים במגורים
  const defs = v10On() ? FC_TYPES[mode] : FC_TYPES[mode].filter(t => t.key !== 'farm');
  if (mode !== kindRowMode){
    kindRowMode = mode;
    box.innerHTML = defs.map(t => '<button type="button" data-kind="' + t.key + '" aria-pressed="false">' + escapeHtml(t.label) + '<span class="sr-kind-n"></span></button>').join('');
  }
  // המונים: הסוג במשפט מוחלף, כל השאר (עסקה, אזור, חדרים, מחיר, מתקדם) נשאר
  const loaded = sentence && sentence.loaded();
  defs.forEach(t => {
    const b = box.querySelector('button[data-kind="' + t.key + '"]');
    if (!b) return;
    const all = t.key === 'any' || (mode === 'comm' && t.key === 'commercial');
    const n = loaded ? sentence.count({ type: t.key, types: null }) : null;
    const showN = n != null && !(t.key === 'commercial' && mode === 'res') && (v10On() || mode === 'comm');
    b.querySelector('.sr-kind-n').textContent = showN ? ' · ' + n.toLocaleString('he-IL') : '';
    b.hidden = (v10On() || mode === 'comm') && !all && t.key !== type && n === 0 && t.key !== 'commercial';
    b.setAttribute('aria-pressed', t.key === type ? 'true' : 'false');
  });
}

// החיפוש המהיר (‏P0-F, ליד ה-handler שלו): מוצהרים כאן כי initSentenceSearch רצה מיד
const QUICK_NAV_KEY = 'sk_qs_nav';
let quickApplying = false;
let quickNavArrived = false;
var homePanelSync = null;   // נקבע ב-initHomeFilterPanel; ‏var כי onSentenceChange יכולה לרוץ לפניו
function onSentenceChange(results, st, reason){
  syncV10Tabs(st);
  if (homePanelSync) homePanelSync(st);
  v10SyncSwipe(results);
  renderAdvancedBadge();
  renderClearButton();
  renderKindChips(st);
  if (sentenceQuiet) return;
  if (reason === 'load' && sentenceDeepLink){
    sentenceDeepLink = false;
    syncSearchStateFromSentence(st);
    /* ‏"3 חדרים עם ממ״ד" שחזר מהכתובת: בלי זה החיפוש נפתח בלי הממ״ד,
       והוצגו דירות בלעדיו (‏21.10.2026). אותו דבר לקומה, מ״ר, מצב וכניסה. */
    if (deepLinkParams && advancedFromParams(deepLinkParams, searchState.activeTab === 'commercial')){
      sentenceQuiet = true;
      try { applyAdvancedFilters(); } finally { sentenceQuiet = false; }
      results = sentence.results();
      st = sentence.state();
      renderAdvancedBadge();
    }
    deepLinkParams = null;
    setAiFilter(!!st.ai);
    MAP_DEAL_KINDS.forEach(k => activeDealKinds.add(k));
    /* ‏home-scroll א2 (1.11): ב"חזרה" (back_forward) לא גוללים לתוצאות - המקום נשמר ב-homeScrollMemory.
       הגלילה של שניהם יחד הנחיתה את הדף על מקטע אחר, בהחלקה של כ-4000px בלי מגע */
    let backNav = false;
    try { backNav = performance.getEntriesByType('navigation')[0]?.type === 'back_forward'; } catch(e){ /* דפדפן ישן */ }
    showSentenceResults({ track:false, reveal:!backNav });
    renderSentenceMapTag(results, st);
    if (quickNavArrived){ quickNavArrived = false; requestAnimationFrame(scrollToSearchResults); }
    return;
  }
  if (!quickApplying) clearQuickPressed();
  if (reason !== 'load') searchHasRun = true;
  syncSearchStateFromSentence(st);
  setAiFilter(!!st.ai);
  // המקרא אינו מסנן יותר (ראו updateLegendCounts): כל הפינים של הרשימה מוצגים
  MAP_DEAL_KINDS.forEach(k => activeDealKinds.add(k));
  /* המדף מתחת למפה מסונן בתגיות משלו; שינוי במשפט גובר עליהן, כמו שחיפוש
     מהסרגל עשה (ראו runSearchInner). */
  if (reason !== 'load' && ppShelfFiltered){ ppShelfFiltered = false; propsShelf.selectTag(''); }
  renderPropertyGrid(results, resultsMode, { sentenceList:true });
  renderSentenceMapTag(results, st);
  if (reason !== 'load') noteSentenceZero(results, st);
}

/* ---------- החיפוש שחזר ריק ----------
   **הטור שבגללו `search_events` נבנתה לא יכול היה להתמלא.** שלושה ימים
   אחרי שהמונה עלה היו בו 21 חיפושים ואפס מהם ריקים — ולא מפני שכולם
   מצאו. חיפוש נרשם רק ב-`showSentenceResults()`, כלומר בלחיצה על "הצג N
   נכסים"; וכשהמשפט מגיע לאפס, מה שעולה במסך הוא "אין כרגע התאמה
   מדויקת" עם כפתור הרחבה, ומי שרואה את זה לוחץ על ההרחבה. הרגע שבו אדם
   חיפש ולא מצא נראה בממשק ולא הגיע למסד.

   לכן המצב הזה נרשם מכאן, ועם שלוש מגבלות שהן כל ההבדל בין מדידה
   לזיהום:

   ‏1. **השהיה.** `onSentenceChange` נורית על כל נגיעה בבורר, ובדרך
      לצירוף אחד עוברים כמה. רק משפט שנשאר על אפס במשך
      ‏`ZERO_SETTLE_MS` נרשם — כלומר מצב שמישהו ראה, לא שלב בדרך.
   ‏2. **פעם אחת לכל נוסח.** אותו צירוף שחוזר אחרי שינוי והחזרה לא
      נרשם שוב, כי זה אדם אחד עם צורך אחד.
   ‏3. **‏`submitted:false`.** השורות האלה **אינן** נספרות ב-
      ‏`totals.searches`: חיפוש הוא כוונה שאושרה בלחיצה, וזו כוונה
      שהוסקה. ערבוב של השניים היה משנה את משמעות המספר באמצע.

   **מה עדיין לא נתפס:** מי שלוחץ על כפתור ההרחבה לפני שההשהיה נגמרה.
   זה בסדר — ההרחבה עצמה מדווחת כ-`search_empty_widen` ל-GA4. */
var ZERO_SETTLE_MS = 2000;
var zeroSettleTimer = 0;
var zeroSettleSeen = Object.create(null);

function noteSentenceZero(results, st){
  clearTimeout(zeroSettleTimer);
  if (!sentence || (results && results.length)) return;
  zeroSettleTimer = setTimeout(function(){
    try{
      var term = sentence.describe();
      if (!term || zeroSettleSeen[term]) return;
      zeroSettleSeen[term] = true;
      var t = sentence.Core.typeDef(st.type);
      logSearchToDb({
        source: 'sentence',
        submitted: false,
        term: term,
        typed: sentence.typed(),
        dealType: st.deal || 'all',
        category: t.commercial ? 'commercial' : (t.key === 'any' ? 'all' : 'residential'),
        filterCount: countActiveFilters(),
        resultCount: 0,
      });
    } catch(e){ /* מדידה לא שוברת אתר */ }
  }, ZERO_SETTLE_MS);
}

/* ‏"הצג N נכסים": השורות נפתחות, התצוגה המפוצלת נדלקת בפעם הראשונה (כמו
   בחיפוש מהסרגל), והדף גולל אליהן אם הן מתחת לקפל. */
function showSentenceResults({ track = true, reveal = true, explicit = false } = {}){
  if (!sentence) return;
  resultsMode = true;
  searchHasRun = true;
  const st = sentence.state();
  const results = sentence.results();
  renderPropertyGrid(results, true, { sentenceList:true });
  /* ‏track נשאר התנאי החיצוני: קורא שמבקש track:false מבקש לא לספור את
     החיפוש הזה בכלל, בשני היעדים. ‏window.shukTrack ירד לתנאי הפנימי
     בלבד - חסימה של events.js אינה סיבה לאבד גם את המונה במסד. */
  if (track){
    const t = sentence.Core.typeDef(st.type);
    const category = t.commercial ? 'commercial' : (t.key === 'any' ? 'all' : 'residential');
    if (window.shukTrack) shukTrack('search', {
      // המשפט עצמו ולא טקסט חופשי: הוא מורכב מאפשרויות שלנו, בלי פרטים אישיים
      search_term: sentence.describe(),
      search_source: 'sentence',
      deal_type: st.deal || 'all',
      category: category,
      filter_count: countActiveFilters(),
      result_count: results.length,
    });
    logSearchToDb({
      source: 'sentence',
      term: sentence.describe(),
      typed: sentence.typed(),
      dealType: st.deal || 'all',
      category: category,
      filterCount: countActiveFilters(),
      resultCount: results.length,
    });
  }
  if (!splitPrefSet && splitSupported()) setSplitView(true);
  if (reveal) revealSearchResults(explicit);
}

/* הפאנל התחתון בטלפון מוצג רק כל עוד ה-hero במסך: מתחתיו הוא היה מכסה
   את המבזק, את המדפים ואת הפוטר בשביל חיפוש שכבר מאחורי הגולש/ת. */
function initSentenceDock(){
  const dock = document.getElementById('ssDock');
  const hero = document.getElementById('heroSection');
  if (!dock || !hero) return;
  const mq = window.matchMedia('(max-width:759px)');
  let heroVisible = true;
  // בלי המשפט (‏.ss-free-only) הכפתור יושב בתוך שורת החיפוש, ואין צורך בפאנל
  const freeOnly = !!document.getElementById('ssCard')?.classList.contains('ss-free-only');
  const sync = ()=>{
    const on = !freeOnly && mq.matches && heroVisible && !hero.classList.contains('map-failed');
    dock.hidden = !on;
    document.body.classList.toggle('ss-dock-on', on);
    if (on) document.documentElement.style.setProperty('--ss-dock-h', dock.offsetHeight + 'px');
  };
  if ('IntersectionObserver' in window){
    new IntersectionObserver(entries => {
      heroVisible = entries[0].isIntersecting;
      sync();
    }, { rootMargin:'0px 0px -120px 0px' }).observe(hero);
  }
  mq.addEventListener('change', sync);
  // הבורר נפתח ונסגר בתוך הפאנל ומשנה את גובהו
  if ('ResizeObserver' in window) new ResizeObserver(sync).observe(dock);
  sync();

  /* ‏9b: המפה ממלאת את מה שנשאר מהמסך בין השדה החכם לפאנל. ה-CSS נותן
     הערכה (‏--peek-h ב-‎.has-sentence‎); כאן היא נמדדת, פעם אחת בטעינה ובכל
     שינוי גודל - ולא בכל פתיחה של הבורר, שהייתה מקפיצה את המפה. */
  const fitPeekMap = ()=>{
    const mapEl = document.getElementById('hero-map');
    const actions = dock.querySelector('.ss-dock-actions');
    if (!mq.matches || !mapPeekOn() || !mapEl || !actions) { hero.style.removeProperty('--peek-h'); return; }
    const top = mapEl.getBoundingClientRect().top + window.scrollY;
    const dockH = actions.offsetHeight + 28;   // הריפוד של הפאנל, בלי הבורר
    const h = Math.round(Math.min(Math.max(window.innerHeight - dockH - top, 180), 520));
    hero.style.setProperty('--peek-h', h + 'px');
    heroMap?.invalidateSize();
  };
  fitPeekMap();
  window.addEventListener('resize', fitPeekMap);

  // ‏"הצג N נכסים" בטלפון פותח את המפה המלאה עם הפינים; "רשימה" - את השורות
  dock.querySelector('[data-ss-dock-go]')?.addEventListener('click', ()=>{
    if (mapPeekOn()) openMapFromPeek();
    /* מאז שהמפה יצאה מה-hero (‏.map-closed) אין מפה לגלול אליה: "הצג N
       נכסים" מוביל לתוצאות, ומשם "הצג במפה" פותח אותה. ההמתנה למסגרת היא
       לחיפוש עצמו (‏data-ss-go → showSentenceResults), שמציג את הסקציה. */
    const target = mapViewIsOpen() || document.getElementById('heroSection')?.classList.contains('map-closed')
      ? 'searchResults' : 'heroSection';
    requestAnimationFrame(()=> document.getElementById(target)?.scrollIntoView({ behavior:'smooth', block:'start' }));
  });
  document.getElementById('ssDockList')?.addEventListener('click', ()=>{
    showSentenceResults();
    document.getElementById('searchResults')?.scrollIntoView({ behavior:'smooth', block:'start' });
  });
}

// המאפיינים שהשדה החכם הוסיף לסינון (‏onFeatures) - כדי להחליף רק אותם
let freeTextFeatures = new Set();
(function initSentenceSearch(){
  if (!window.SentenceSearch) return;   // הסקריפט נחסם - נשארים עם applyDeepLinkFilters
  sentence = SentenceSearch.mount({
    marketLabel: CityCtx.label(),
    // ‏C4: "למכירה"/"להשכרה" בלי סוג הם מגורים בלבד; ‏R5: ‏type= בכתובת במקום ptype= (שניהם עם הדגל)
    saleResidential: v10On(),
    typeParam: v10On(),
    farmSplit: v10On(),   // ‏C3: "בתים" בלי משקים ונחלות
    // ‏"דירה בנוף הגליל" - ערים שהשדה החכם מזהה גם בלי נכסים כאן (‏places ב-markets.js)
    places: (window.ShukMarkets?.list || []).flatMap(m => (m.places || []).map(name => ({
      name, market: { label: m.label, live: m.live, path: m.path }, here: m.label === CityCtx.label(), main: name === m.city,
    }))),
    /* ‏"דירה עם מעלית", "מרוהטת": מאפיין מהשדה החכם עובר דרך אותו סינון של
       "סינון מתקדם" (‏propertyFeatures ← applyAdvancedFilters). רק מה שהשדה
       הוסיף מוחלף בחיפוש הבא - מה שנבחר בפאנל נשאר. */
    onFeatures: (feats) => {
      const s = searchState.activeTab === 'commercial' ? searchState.c : searchState.r;
      const prev = freeTextFeatures;
      freeTextFeatures = new Set(feats);
      if (!prev.size && !feats.length) return;
      prev.forEach(f => s.propertyFeatures.delete(f));
      feats.forEach(f => s.propertyFeatures.add(f));
      applyAdvancedFilters();
    },
    /* ‏"דירה במגדל העמק": הנכסים הפעילים של עיר משוק אחר, בלי MARKET_FILTER -
       זה החריג היחיד לכלל, והוא נפתח רק כשהגולש/ת כתב/ה את שם העיר.
       ‏ilike ולא eq: "מעלות" היא "מעלות-תרשיחא" במסד, "קדימה" היא "קדימה-צורן".
       המשפט מסמן אותם ‏_away, והם אינם נכנסים ל"כל <השוק>" (docs/sentence-search.md). */
    loadPlace: async (place) => {
      if (!sb) return [];
      const { data, error } = await sb.from('properties')
        .select(PROPERTY_SELECT)
        .eq('status', 'active')
        .ilike('city', '%' + String(place.name).replace(/[%_\\]/g, '') + '%')
        .order('is_promoted', { ascending:false })
        .order('created_at', { ascending:false })
        .limit(60);
      if (error) throw error;
      return (data || []).map(shapeProperty);
    },
    onChange: onSentenceChange,
    // ‏home-scroll ב: לחיצה על "הצג X נכסים" תמיד מביאה את התוצאות לראש המסך (או מהבהבת את הכותרת)
    onSubmit: ()=> showSentenceResults({ explicit:true }),
    // ‏R8: החיפוש הקולי עובר באותו מסלול כמו Enter (מספר מודעה, בעלי מקצוע)
    onQuery: (t, source)=> window.ShukHomeQuery ? window.ShukHomeQuery(t, source) : false,
    surface: 'home',
    onAreaMiss: logAreaMiss,
    onWordMiss: logWordMiss,
    urlExtra: ()=> appliedAdvancedQs,
    // אם המשתמש/ת בחר/ה אזור אחר, הצורה שסומנה על המפה יורדת איתו
    onLeaveDrawn: ()=> mapDraw?.clear(),
    onClearExtra: clearAdvancedFilters,
    // כל שם נכתב מפורש: check_gtm_container מצליב את השמות שבקוד מול
    // הטריגרים במכולה, ומזהה רק shukTrack('<שם>'). ‏docs/sentence-search.md §8.
    track(name, p){
      if (!window.shukTrack) return;
      switch (name){
        case 'search_slot_open':       shukTrack('search_slot_open', p); break;
        case 'search_slot_select':     shukTrack('search_slot_select', p); break;
        case 'search_freetext_submit': shukTrack('search_freetext_submit', p); break;
        // v10 (‏F/V3): ‏viz:1 כשהחיפוש מוגבל לנכסים עם הדמיה
        case 'search_submit':          shukTrack('search_submit', (v10On() && sentence && sentence.state().ai) ? Object.assign({ viz: 1 }, p) : p); break;
        case 'search_empty_widen':     shukTrack('search_empty_widen', p); break;
        // ‏R8: החיפוש הקולי - בלי התמלול עצמו
        case 'voice_start':            shukTrack('voice_start', p); break;
        case 'voice_listening':        shukTrack('voice_listening', p); break;
        case 'voice_result':           shukTrack('voice_result', p); break;
        case 'voice_cancel':           shukTrack('voice_cancel', p); break;
        case 'voice_no_speech':        shukTrack('voice_no_speech', p); break;
        case 'voice_error':            shukTrack('voice_error', p); break;
      }
    },
  });
  if (!sentence) return;
  // אחרי mount: הוא זה שמחליט אם המיקרופון מוצג (‏Web Speech API)
  showMicHint();

  // ‏?deal=sale&rooms=4 וחבריו - עמודי החיפוש הפופולרי וכל קישור ששותף
  const params = new URLSearchParams(location.search);
  // city= מסנן ליישוב (sentence-search) בלי להיות עמוד חדש ברשימה הסגורה
  const known = ['deal', 'ptype', 'type', 'rooms', 'minPrice', 'maxPrice', 'q', 'hoods', 'city', 'ai', ...ADV_URL_PARAMS.map(a => a[0])];
  /* ‏**טעינה ראשונה עם פרמטרי חיפוש מחילה אותם.**

     קישור כמו ‎/?city=עפולה&maxPrice=3800‎ שנפתח ישירות (וואטסאפ, בלי
     referrer) הוא חיפוש: ‏setFromParams מקבל כל פרמטר מוכר (‏maxPrice,
     minPrice, rooms, type, city ועוד). עמוד חיפוש פופולרי נשאר כמו שהיה -
     ‏search-pages.ts מזריקה ‎<meta name="shuk-search-heading">‎ רק לרשימה
     הסגורה, והסוג (‏landingSearchType) נכנס למשפט כשהכתובת לא בחרה סוג.
     הרשימה וה-canonical לא משתנים כאן: צירוף שאינו ברשימה אינו מקבל
     canonical עצמי.

     **רענון נפתח נקי.** הדפדפן שומר את ה-referrer המקורי ברענון, ולכן
     רענון אינו "הגעה דרך קישור". הפרמטרים המוכרים יורדים מהכתובת.
     ‏viaLink (referrer, ‏src=link, סימון הצ'יפ) מסווג את ההגעה ואינו
     השער להחלה. */
  const landing = !isReload() && !!document.querySelector('meta[name="shuk-search-heading"]');
  let viaLink = false;
  try {
    if (document.referrer && !isReload()){
      const ref = new URL(document.referrer);
      viaLink = ref.origin !== location.origin || !/^\/(index(\.html)?)?$/.test(ref.pathname);
    }
  } catch(e){ /* referrer לא תקין - כאילו אין */ }
  /* צ'יפ של החיפוש המהיר שנפתח בלשונית חדשה (או לפני שהנכסים נטענו): סימון
     חד-פעמי בן פחות מ-15 שניות לאותה כתובת בדיוק גולל לתוצאות
     (‏quickNavArrived). המסננים חלים מהכתובת גם בלי הסימון. רענון נפתח נקי
     (‏P0-F) */
  try {
    const mark = JSON.parse(localStorage.getItem(QUICK_NAV_KEY) || 'null');
    if (mark){
      localStorage.removeItem(QUICK_NAV_KEY);
      const dec = x => { try { return decodeURIComponent(x); } catch(e){ return x; } };
      if (!isReload() && Date.now() - mark.t < 15000 && dec(mark.href) === dec(location.pathname + location.search)){
        viaLink = true;
        quickNavArrived = true;
      }
    }
  } catch(e){ /* אחסון חסום - כמו בלי סימון */ }
  /* ‏?src=link - a filtered link we distribute ourselves (FB/Messenger/IG/WhatsApp/QR).
     The marker is stored for attribution and removed from the address bar.
     Search params apply on any first load, with or without the marker.
     A reload still opens clean. */
  if (!isReload() && params.get('src') === 'link'){
    viaLink = true;
    /* events.js קורא את src מהכתובת רק באירוע, אחרי שהשורה הזו כבר מחקה אותו.
       שומרים את הייחוס לפני המחיקה, ו-entrySource מוצא אותו ב-sessionStorage. */
    try { sessionStorage.setItem('shukSrc', 'link'); } catch(e){ /* מצב פרטי */ }
    try { const u = new URL(location.href); u.searchParams.delete('src'); history.replaceState(history.state, '', u); } catch(e){}
  }
  const hasSearch = known.some(k => params.has(k));
  if (isReload() && hasSearch){
    try {
      const url = new URL(location.href);
      known.forEach(k => url.searchParams.delete(k));
      history.replaceState(history.state, '', url);
    } catch(e){ /* דפדפן שחוסם היסטוריה - הדף עדיין נפתח נקי */ }
  } else if (hasSearch){
    /* עמוד "דירות…" (‏landingSearchType) נפתח על "דירות", אלא אם הכתובת
       כבר בוחרת סוג. ‏params הוא עותק - הכתובת עצמה לא משתנה. */
    const lt = landing ? landingSearchType() : '';
    if (lt && !params.has('ptype') && !params.has('type')) params.set('type', lt);
    sentence.setFromParams(params);
    deepLinkParams = params;
    /* הרשימה המסוננת מגיעה כשהנכסים נטענים (‏setProperties → onChange עם
       'load'), ואז נפתחות גם השורות והתצוגה המפוצלת - כמו בחיפוש */
    sentenceDeepLink = true;
    searchHasRun = true;
  }
  initSentenceDock();
})();

/* ============================================================
   "מה אתם מחפשים": שלוש גלולות ופאנל הסינון שמתחת לשורת החיפוש
   ------------------------------------------------------------
   הפאנל נפתח רק בלחיצה על גלולה, ומתמלא מהמצב הנוכחי של החיפוש בכל
   פתיחה. "הצג נכסים מתאימים" לא ממציא סינון משלו - הוא מזין את שני
   המנגנונים שכבר קיימים:
     1. ‏sentence.patch - עסקה, אזור וסוג (מה שהמשפט יודע לבטא).
     2. ‏applyAdvancedFilters - חדרים, מחיר, מאפיינים וקומה, דרך אותו
        ‏searchState ואותם שדות של חלון "סינון מתקדם" (שנשאר נגיש מ"עוד
        אפשרויות סינון").
   ‏"להשקעה" הוא קנייה - אין במלאי סוג עסקה כזה. ‏docs/home-page-sections.md.
   ============================================================ */
(function initHomeFilterPanel(){
  const panel = document.getElementById('hsPanel');
  if (!panel || !sentence) return;
  const pills = [...document.querySelectorAll('.hs-deal')];
  const $ = id => document.getElementById(id);
  const digits = v => { const n = String(v || '').replace(/[^\d]/g, ''); return n ? Number(n) : null; };
  const fmt = n => n ? Number(n).toLocaleString('he-IL') : '';
  let mode = null;
  /* העסקה של הפאנל. ‏'all' הוא המצב של הלשונית "כל הנכסים" (v10): שתי העסקאות יחד. עד 19.12.2026
     הפאנל נפתח שם על "למכירה", ו"הצג" צמצם למכירה חיפוש שלא ביקש עסקה */
  const panelDeal = () => mode === 'commercial' ? ($('hsCommDeal').value || null) : (mode === 'all' ? null : mode);

  function fillSelect(sel, opts, value){
    sel.innerHTML = opts.map(([v, l]) => `<option value="${escAttr(v)}">${escAttr(l)}</option>`).join('');
    if (value !== undefined && opts.some(o => o[0] === value)) sel.value = value;
  }

  // העיר והשכונה נגזרות מהאזורים שבמלאי (אותם אזורים של המשפט)
  function fillAreas(st){
    const areas = sentence.areas() || [];
    const main = areas.mainCity || CityCtx.label();
    const towns = areas.filter(a => a.key.indexOf('city:') === 0);
    const hoods = areas.filter(a => a.key.indexOf('hood:') === 0);
    /* מקום שהוקלד ואינו ברשימה ("טבריה" באתר של עפולה, או רחוב) נשאר אפשרות נבחרת:
       בלעדיו הפאנל נפתח על השוק כולו, ו"הצג" החליף את החיפוש בטבריה ב-140 נכסים בעפולה */
    const typed = (st.area || '').indexOf('text:') === 0 ? [[st.area, st.area.slice(5)]] : [];
    const cityVal = typed.length || (st.area || '').indexOf('city:') === 0 ? st.area : 'all';
    fillSelect($('hsCity'), [['all', main]].concat(typed, towns.map(a => [a.key, a.label])), cityVal);
    const hoodVal = (st.area || '').indexOf('hood:') === 0 ? st.area : '';
    fillSelect($('hsHood'), [['', 'כל השכונות']].concat(hoods.map(a => [a.key, a.label])), hoodVal);
    $('hsHood').disabled = $('hsCity').value !== 'all' || !hoods.length;
  }

  // "מסחרי" מציג רק את הסוגים המסחריים, ו"להשכרה"/"למכירה" - רק את שאינם
  function fillTypes(st, commercial){
    const types = commercial
      ? sentence.Core.TYPES.filter(t => t.commercial).sort((x, y) => (y.key === 'commercial') - (x.key === 'commercial'))
      // סוג chipOnly ("כל סוגי הדירות", מהקלדת "דירה") מוצע רק כשהוא הנבחר - אחרת הפאנל מאפס אותו ל"כל הנכסים"
      : sentence.Core.TYPES.filter(t => t.key === 'any' || (!t.commercial && (!t.chipOnly || t.key === st.type)));
    const opts = types.map(t => [t.key, t.key === 'any' ? 'כל הנכסים' : t.key === 'commercial' ? 'כל הסוגים' : (t.chipOnly && t.optionLabel) || t.label]);
    fillSelect($('hsType'), opts, types.some(t => t.key === st.type) ? st.type : opts[0][0]);
  }

  // מה שכבר נבחר בחיפוש - חוזר לפאנל, ולא פאנל ריק בכל פתיחה
  function fillFromState(){
    const st = sentence.state();
    fillAreas(st);
    const commercial = mode === 'commercial';
    fillTypes(st, commercial);
    $('hsCommDeal').value = commercial && (st.deal === 'rent' || st.deal === 'sale') ? st.deal : '';
    const r = st.rooms;
    $('hsRooms').value = !r ? '' : (r[0] >= 5 ? '5' : String(Math.floor(r[0])));
    $('hsPriceMax').value = fmt(st.priceMax);
    $('hsPriceMin').value = fmt(st.priceMin);
    const feats = (commercial ? searchState.c : searchState.r).propertyFeatures;
    panel.querySelectorAll('.hs-check input').forEach(cb => { cb.checked = feats.has(cb.value); });
    $('hsStorage').value = feats.has('storage') ? '1' : '';
    const fl = (commercial ? searchState.c : searchState.r).floorMin;
    $('hsFloor').value = fl != null && fl !== '' ? String(fl) : '';
    if (v10On()) fillMulti(st, commercial);
  }

  /* ‏R5-4 (v10): חדרים, סוג ושכונות - בחירה מרובה בצ'יפים במקום select אחד.
     ‏OR בתוך קבוצה, ‏AND בין קבוצות; אפשרות בלי נכסים לא מוצגת (חוץ ממה שנבחר) */
  const sel = { rooms: new Set(), types: new Set(), hoods: new Set() };
  function multiBox(id, label){
    const field = $(id).closest('.hs-field');
    let box = field.querySelector('.hs-multi');
    if (!box){
      box = document.createElement('div');
      box.className = 'hs-multi';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', label);
      field.appendChild(box);
      field.classList.add('has-multi');
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        const set = sel[box.dataset.kind];
        if (set.has(b.dataset.v)) set.delete(b.dataset.v); else set.add(b.dataset.v);
        b.setAttribute('aria-pressed', String(set.has(b.dataset.v)));
        if (box.dataset.kind === 'hoods') syncHoodBtn();
        refreshCounts();
      });
    }
    return box;
  }
  const chipHtml = (kind, v, l, n) => `<button type="button" class="hs-mchip" data-v="${escAttr(v)}" aria-pressed="${sel[kind].has(v)}">${escAttr(l)}${n != null ? ` <span class="hs-mn">${n}</span>` : ''}</button>`;
  /* ‏P2-1/P2-2: המונים בצ'יפים ובכפתור "הצג" לפי מה שנבחר בפאנל (faceted): כל צ'יפ סופר את
     הקבוצה שלו כאילו רק הוא נבחר בה, עם כל שאר הבחירות. אותו sentence.count של המשפט.
     מה שהפאנל מעביר דרך הסינון המתקדם (מאפיינים, קומה) אינו בספירה */
  function panelPatch(){
    const commercial = mode === 'commercial';
    const types = [...sel.types], hoods = [...sel.hoods];
    const num = id => { const v = digits($(id).value); return v ? Number(v) : null; };
    const p = { deal: panelDeal(), priceMax: num('hsPriceMax'), priceMin: num('hsPriceMin') };
    if (types.length) p.types = types; else { p.type = commercial ? 'commercial' : 'any'; p.types = null; }
    if (hoods.length) p.hoods = hoods; else { p.area = $('hsCity').value || 'all'; p.hoods = null; }
    p.rooms = null; p.roomsIn = !commercial && sel.rooms.size ? [...sel.rooms].map(Number) : [];
    return p;
  }
  function refreshCounts(){
    if (!v10On() || !mode || !sentence || !sentence.loaded()) return;
    const base = panelPatch();
    panel.querySelectorAll('.hs-multi[data-kind] .hs-mchip').forEach(b => {
      const kind = b.closest('.hs-multi').dataset.kind, v = b.dataset.v;
      const patch = Object.assign({}, base,
        kind === 'rooms' ? { roomsIn: [Number(v)] }
        : kind === 'types' ? { types: [v] }
        : { hoods: [v] });
      const n = sentence.count(patch);
      let c = b.querySelector('.hs-mn');
      if (!c){ c = document.createElement('span'); c.className = 'hs-mn'; b.append(' ', c); }
      c.textContent = n;
      b.disabled = n === 0 && b.getAttribute('aria-pressed') !== 'true';
    });
    const go = panel.querySelector('.hs-go'), n = sentence.count(base);
    if (go){
      go.lastChild.textContent = n ? `הצג ${n.toLocaleString('he-IL')} נכסים` : 'אין נכסים מתאימים';
      go.disabled = !n;
    }
  }
  function syncHoodBtn(){
    const b = document.getElementById('hsHoodsBtn');
    if (b) b.firstChild.textContent = sel.hoods.size ? `שכונות (${sel.hoods.size}) ` : 'כל השכונות ';
  }
  function fillMulti(st, commercial){
    // חדרים
    sel.rooms = new Set(st.roomsIn && st.roomsIn.length ? st.roomsIn.map(n => n >= 6 ? '6' : String(n))
      : st.rooms ? [String(Math.min(6, Math.floor(st.rooms[0])))] : []);
    const rb = multiBox('hsRooms', 'חדרים'); rb.dataset.kind = 'rooms';
    rb.innerHTML = ['2', '3', '4', '5', '6'].map(n => chipHtml('rooms', n, n === '6' ? '6+' : n)).join('');
    // סוג נכס, עם מונה
    const types = commercial ? sentence.Core.TYPES.filter(t => t.commercial && t.key !== 'commercial')
      : sentence.Core.TYPES.filter(t => !t.commercial && !t.chipOnly && t.key !== 'any');
    // "כל סוגי הדירות" (flats) אינו צ'יפ כאן: מסומנים שלושת הסוגים שהוא כולל, וזה אותו סינון
    const one = st.type === 'flats' ? ['apt', 'garden', 'penthouse'] : [st.type];
    sel.types = new Set(st.types && st.types.length ? st.types : (st.type && st.type !== 'any' && st.type !== 'commercial' ? one : []));
    const tb = multiBox('hsType', 'סוג נכס'); tb.dataset.kind = 'types';
    tb.innerHTML = types.map(t => [t, sentence.count({ type: t.key, types: null })])
      .filter(([t, n]) => n > 0 || sel.types.has(t.key))
      .map(([t, n]) => chipHtml('types', t.key, t.label, n)).join('');
    // שכונות: כפתור שפותח רשימה, ממוינת לפי מספר הנכסים
    const areas = (sentence.areas() || []).filter(a => a.key.indexOf('hood:') === 0);
    sel.hoods = new Set(st.hoods && st.hoods.length ? st.hoods : (/^hood:/.test(st.area || '') ? [st.area] : []));
    const hb = multiBox('hsHood', 'שכונות'); hb.dataset.kind = 'hoods';
    const list = areas.map(a => [a, sentence.count({ area: a.key, hoods: null })])
      .filter(([a, n]) => n > 0 || sel.hoods.has(a.key)).sort((x, y) => y[1] - x[1]);
    hb.innerHTML = `<button type="button" class="hs-hoods-btn" id="hsHoodsBtn" aria-expanded="false">כל השכונות <span aria-hidden="true">▾</span></button>` +
      `<div class="hs-hoods-list" hidden>${list.map(([a, n]) => chipHtml('hoods', a.key, a.label, n)).join('')}</div>`;
    const btn = hb.querySelector('.hs-hoods-btn'), lst = hb.querySelector('.hs-hoods-list');
    btn.addEventListener('click', () => { lst.hidden = !lst.hidden; btn.setAttribute('aria-expanded', String(!lst.hidden)); });
    syncHoodBtn();
    refreshCounts();
  }

  /* פאנל פתוח עוקב אחרי החיפוש: הקלדה ("דירה להשכרה טבריה") או לשונית משנות את המשפט, והפאנל
     מתמלא ממנו שוב - אחרת "הצג" מחזיר את העיר והעסקה שהיו בו כשנפתח. לא בזמן שהפאנל עצמו
     מחיל (‏busy): מילוי באמצע היה מוחק את השדות שעוד לא נקראו */
  let busy = false;
  homePanelSync = (st) => {
    if (busy || !mode || panel.hidden) return;
    if (v10On()){
      const commercial = !!sentence.Core.typeDef(st.type).commercial;
      mode = commercial ? 'commercial' : (st.deal || 'all');
      panel.dataset.mode = mode;
    }
    fillFromState();
  };

  function setMode(next){
    mode = (mode === next) ? null : next;           // לחיצה שנייה על אותה גלולה סוגרת
    pills.forEach(b => {
      const on = b.dataset.hsDeal === mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-expanded', String(on));
    });
    panel.hidden = !mode;
    panel.dataset.mode = mode || '';
    if (mode) fillFromState();
  }
  pills.forEach(b => b.addEventListener('click', () => setMode(b.dataset.hsDeal)));

  // "סינון מתקדם" (מחשב בלבד - בטלפון הכפתור מוסתר והגלולות גלויות): הגלולות
  // והפאנל מקופלים בטעינה; הכפתור פותח את שניהם (על "למכירה", או על מה שכבר
  // נבחר) וסוגר את הכל
  const wrap = document.getElementById('hsFilter');
  const toggle = document.getElementById('hsToggle');
  toggle?.addEventListener('click', () => {
    const open = wrap.classList.contains('is-collapsed');
    wrap.classList.toggle('is-collapsed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open){
      // ‏v10: לפי הלשונית שנבחרה (כולל מסחרי), כי שורת העסקה מוסתרת
      const tab = v10On() && document.querySelector('[data-v10-deal][aria-selected="true"]');
      if (tab) { if (mode !== tab.dataset.v10Deal) setMode(tab.dataset.v10Deal); }
      else if (!mode) setMode(sentence.state?.().deal === 'rent' ? 'rent' : 'sale');
      pills.find(b => b.dataset.hsDeal === mode)?.focus({ preventScroll:true });
    } else if (mode) setMode(mode);
  });

  $('hsCity').addEventListener('change', () => {
    $('hsHood').disabled = $('hsCity').value !== 'all';
    if ($('hsHood').disabled) $('hsHood').value = '';
  });
  ['hsPriceMax', 'hsPriceMin'].forEach(id => $(id).addEventListener('blur', e => { e.target.value = fmt(digits(e.target.value)); }));
  // מחיר, עיר ו"השכרה או מכירה" משנים גם הם את המונים
  let rcT = 0;
  ['hsPriceMax', 'hsPriceMin', 'hsCity', 'hsCommDeal'].forEach(id => ['input', 'change'].forEach(ev =>
    $(id).addEventListener(ev, () => { clearTimeout(rcT); rcT = setTimeout(refreshCounts, 150); })));

  // הצ'קבוקסים והשדות של הפאנל → searchState ושדות המודאל, ואז אותו applyAdvancedFilters
  function applyPanel(){
    if (!sentence.loaded()) return;
    busy = true;
    try { applyPanelNow(); } finally { busy = false; }
  }
  function applyPanelNow(){
    /* מסחרי = שתי העסקאות יחד (deal ריק), כמו ‎?deal=commercial‎ - אלא אם
       נבחרה עסקה בשדה "השכרה או מכירה", שמופיע רק במסחרי. עד אוקטובר 2026
       הבחירה הזו הייתה רק בחלון הסינון המתקדם. */
    const commercial = mode === 'commercial';
    const deal = panelDeal();
    const area = $('hsHood').value || $('hsCity').value || 'all';
    if (v10On()){
      const types = [...sel.types], hoods = [...sel.hoods];
      const patch = { deal };
      if (types.length > 1) patch.types = types; else { patch.type = types[0] || (commercial ? 'commercial' : 'any'); }
      if (hoods.length > 1) patch.hoods = hoods; else patch.area = hoods[0] || $('hsCity').value || 'all';
      sentence.patch(patch);
    } else
    sentence.patch({ deal, area, type: $('hsType').value || (commercial ? 'commercial' : 'any') });

    const st = sentence.state();
    syncSearchStateFromSentence(st);
    /* הסוגים שנשארו מחלון הסינון (‏FilterSheet) אינם של הפאנל: איתם buildAdvanced כופה את העסקה
       של הלשונית ואת הסוג הישן, ודורס את מה שהפאנל קבע זה עתה */
    delete searchState.r.types; delete searchState.c.types;
    const s = searchState.activeTab === 'commercial' ? searchState.c : searchState.r;
    const pre = searchState.activeTab === 'commercial' ? 'c' : 'r';
    const rooms = commercial ? '' : $('hsRooms').value;
    if (v10On()) s.rooms = new Set(commercial ? [] : [...sel.rooms].map(n => n === '6' ? '+6' : n));
    else
    s.rooms = new Set(!rooms ? [] : ROOM_OPTIONS.filter(o => {
      const n = o === '+6' ? 6 : parseFloat(o);
      return rooms === '5' ? n >= 5 : (n >= Number(rooms) && n < Number(rooms) + 1);
    }));
    const set = (id, v) => { const el = $(id); if (el) el.value = v == null ? '' : String(v); };
    set(pre + 'PriceMax', digits($('hsPriceMax').value));
    set(pre + 'PriceMin', digits($('hsPriceMin').value));
    set(pre + 'FloorMin', $('hsFloor').value);
    // ממ״ד ומחסן הם מאפיינים של מגורים; במסחרי הם שדות מיקום אחרים, והפאנל מסתיר אותם
    const feats = new Set([...panel.querySelectorAll('.hs-check input:checked')]
      .filter(cb => !(commercial && cb.closest('.hs-res-only'))).map(cb => cb.value));
    if (!commercial && $('hsStorage').value) feats.add('storage');
    s.propertyFeatures = feats;
    applyAdvancedFilters();
    showSentenceResults();
    document.getElementById('searchResults')?.scrollIntoView({ behavior:'smooth', block:'start' });
  }
  panel.addEventListener('submit', e => { e.preventDefault(); applyPanel(); });
  // כל שאר האפשרויות (מצב הנכס, מ״ר, תאריך כניסה…) - בחלון הקיים
  // ‏R5-1: העסקה של הפאנל עוברת למשפט **לפני** שהחלון נפתח - אחרת נפתח חלון של העסקה הקודמת
  function syncPanelDeal(){
    if (!sentence || !sentence.loaded() || !mode) return;
    const commercial = mode === 'commercial';
    const deal = panelDeal();
    busy = true;
    try { sentence.patch({ deal, type: $('hsType').value || (commercial ? 'commercial' : 'any') }); } finally { busy = false; }
    syncSearchStateFromSentence(sentence.state());
  }
  $('hsMore').addEventListener('click', () => { syncPanelDeal(); document.getElementById('ssAdvancedBtn')?.click(); });
})();

/* ---------- "איזו שכונה מתאימה לי?" (7.11.2026) ----------
   ‏#hoodQuizModal: שלוש שאלות (קנייה/השכרה, תקציב, חדרים) ומאפיינים שחייבים להיות, והדירוג מתעדכן
   בזמן אמת. החישוב ב-assets/hood-quiz-core.js (טהור ונבדק); כאן רק הממשק והחיבור לחיפוש.
   הנתונים הם הנכסים הפעילים שכבר נטענו לדף (‏allActiveProperties): בלי קריאה למסד, חוץ מקישורי
   "על השכונה" (‏neighborhood_pages_public, פעם אחת, ורק שכונה שיש לה דף).
   נמצא כאן, אחרי הכול, ולא ליד שאר המודאלים: ‏bindCalcModal קורא ל-onOpen מיד כשהכתובת היא
   ‎#hood-quiz‎, ו-allActiveProperties עוד לא מאותחל (TDZ) בראש הקובץ. docs/home-page-sections.md */
(function initHoodQuiz(){
  const Quiz = window.HoodQuiz;
  const modalEl = document.getElementById('hoodQuizModal');
  if (!Quiz || !modalEl) return;
  const $ = id => document.getElementById(id);
  const quiz = { deal:'sale', budget:null, rooms:'any', feats:new Set() };
  let hoodLinks = null;          // 'עיר|שכונה' → /n/{עיר}/{שכונה}; null = עוד לא נטען, Map ריק = אין
  let linksP = null;
  let readyTimer = 0;
  let statusTimer = 0;
  let resultsTimer = 0;
  let openSource = 'hash';        // button | menu | hash: מאיפה נפתח, לאירוע hood_quiz_open

  /* מדידה (‏docs/analytics-events.md): רק מה שבחרו ומה שהוצג - מספרים וקודים, בלי טקסט חופשי. אותו
     שם אירוע ב-gtm/container.json ובטריגר שלו. */
  const shukTrack = (name, params) => { try { window.shukTrack && window.shukTrack(name, params); } catch (e) {} };
  const trackBase = () => ({ deal: quiz.deal, rooms: quiz.rooms, filters_n: quiz.feats.size, budget: quiz.budget });

  const hoodNameOf = id => String((hoodState.byId && hoodState.byId.get(id) && hoodState.byId.get(id).name) || id || '').slice(0, 60);
  const budgetText = (deal, v) => '₪' + nis(v) + (deal === 'rent' ? ' לחודש' : '');

  function loadHoodLinks(){
    if (linksP || !sb) return linksP;
    linksP = Promise.resolve(sb.rpc('neighborhood_pages_public')).then(res => {
      const map = new Map();
      ((res && !res.error && res.data) || []).forEach(r => {
        if (r.city_slug && r.slug) map.set(r.city + '|' + r.name, '/n/' + encodeURIComponent(r.city_slug) + '/' + encodeURIComponent(r.slug));
      });
      hoodLinks = map;
      render();
    }, () => { hoodLinks = new Map(); });
    return linksP;
  }

  function setBudget(deal, value){
    const b = Quiz.BUDGET[deal], el = $('hqBudget');
    el.min = b.min; el.max = b.max; el.step = b.step;
    quiz.budget = Quiz.clampBudget(deal, value);
    el.value = String(quiz.budget);
    paintRange(el);
    $('hqBudgetOut').textContent = budgetText(deal, quiz.budget);
  }

  function resultCard(r){
    const h = hoodState.byId && hoodState.byId.get(r.id);
    const link = hoodLinks && h ? hoodLinks.get(h.city + '|' + h.name) : null;
    const range = r.min === r.max ? budgetText(quiz.deal, r.min) : budgetText(quiz.deal, r.min).replace(' לחודש', '') + ' עד ' + budgetText(quiz.deal, r.max);
    return `<article class="hq-card">
      <div class="hq-card-top"><h4>${escapeHtml(r.name)}</h4><span class="hq-count">${r.matches === 1 ? 'נכס אחד' : r.matches + ' נכסים'}</span></div>
      <p class="hq-line">${range}</p>
      ${r.typical ? `<p class="hq-note">מחיר חציוני לנכס כזה בשכונה: ${budgetText(quiz.deal, r.typical)} (${r.poolCount} מודעות)</p>` : ''}
      <div class="hq-actions"><button type="button" class="hq-show" data-hq-show="${escapeHtml(r.id)}">הצגת הנכסים</button>${link ? `<a class="hq-about" href="${escapeHtml(link)}">על השכונה ←</a>` : ''}</div>
    </article>`;
  }

  /* אותו דירוג להצגה ולמדידה: ‏names מ-hoodState, אחרת שכונה בלי שם במודעה נופלת במדידה בלבד */
  function rankNow(){
    const names = new Map((hoodState.rows || []).map(h => [h.id, h.name]));
    return Quiz.rank(allActiveProperties, { deal:quiz.deal, budget:quiz.budget, rooms:quiz.rooms, feats:[...quiz.feats] }, { names });
  }

  /* הקראה אחת אחרי שהגרירה נעצרת, ולא רשימה שלמה בכל צעד של הסליידר */
  function announce(text){
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { $('hqStatus').textContent = text; }, 700);
  }

  function render(){
    const box = $('hqResults');
    if (quiz.budget == null) return;
    if (!allActiveProperties.length){ box.innerHTML = '<p class="hq-empty">טוענים את הנכסים…</p>'; return; }
    const out = rankNow();
    if (out.results.length){
      const n = out.results.length;
      const sum = `${out.matching === 1 ? 'נכס אחד מתאים' : out.matching + ' נכסים מתאימים'} ב${n === 1 ? 'שכונה אחת' : n + ' שכונות'}`;
      announce(sum);
      box.innerHTML = `<p class="hq-sum">${sum}</p>
        <p class="hq-sub">איפה יש כרגע הכי הרבה נכסים שמתאימים:</p>` + out.results.slice(0, 6).map(resultCard).join('');
      return;
    }
    if (!out.eligible){
      announce('אין נכסים');
      box.innerHTML = `<p class="hq-empty">אין כרגע ${quiz.deal === 'rent' ? 'נכסים להשכרה' : 'נכסים למכירה'} עם שכונה מוגדרת באתר.</p>`;
      return;
    }
    if (!out.nearest.length){
      box.innerHTML = '<p class="hq-empty">אין כרגע נכס עם החדרים והמאפיינים האלה. אפשר לוותר על אחד מהם.</p>';
      return;
    }
    announce('אין נכס שמתאים בתקציב הזה');
    box.innerHTML = '<p class="hq-empty">אין כרגע נכס שמתאים בתקציב הזה. הכי קרוב אליו:</p>' + out.nearest.map(x => {
      const up = Quiz.raiseTo(quiz.deal, x.cheapest);
      return `<article class="hq-card">
      <div class="hq-card-top"><h4>${escapeHtml(x.name)}</h4></div>
      <p class="hq-line">הנכס הזול ביותר: ${budgetText(quiz.deal, x.cheapest)}${x.overPct != null ? ` (${x.overPct}% מעל התקציב)` : ''}</p>
      ${up ? `<div class="hq-actions"><button type="button" class="hq-raise" data-hq-raise="${up}">העלאת התקציב ל-${budgetText(quiz.deal, up)}</button></div>` : ''}
    </article>`;
    }).join('');
  }

  /* "הצגת הנכסים": אותו מסלול כמו הפאנל "מה אתם מחפשים" - המשפט (עסקה, שכונה, חדרים, תקציב) ואחריו
     המאפיינים דרך searchState. בלי המשפט (‏supabase-js חסום) - קישור עם אותם פרמטרים */
  function showHood(hoodId){
    modal.close();
    clearTimeout(resultsTimer);   // בלי אירוע תוצאות אחרי שהשאלון נסגר
    if (!sentence || !sentence.loaded()){
      const q = new URLSearchParams({ deal: quiz.deal, maxPrice: String(quiz.budget), hoods: hoodId });
      if (quiz.rooms !== 'any') q.set('rooms', quiz.rooms === '5' ? '5+' : quiz.rooms);
      if (quiz.feats.size) q.set('features', [...quiz.feats].join(','));
      location.href = '/?' + q.toString();
      return;
    }
    /* מתחילים מחיפוש נקי (אותו איפוס של "ניקוי החיפוש"): מחיר מינימום, חדרים מרובים וסינון מתקדם
       מחיפוש קודם היו מציגים פחות ממה שהכרטיס הבטיח */
    document.getElementById('rClearFilters')?.click();
    document.getElementById('cClearFilters')?.click();
    advancedCount = 0;
    resultsMode = false;
    mapDraw?.clear();
    sentence.reset();
    /* מגורים בלבד, כמו הספירה: בלי מגרשים ובלי משקים ונחלות */
    sentence.patch({
      deal: quiz.deal, type: 'any', types: ['apt', 'garden', 'penthouse', 'house'], area: 'hood:' + hoodId,
      priceMax: quiz.budget, priceMin: null, roomsIn: null,
      rooms: quiz.rooms === 'any' ? null : sentence.Core.parseRooms(quiz.rooms === '5' ? '5+' : quiz.rooms),
    });
    syncSearchStateFromSentence(sentence.state());
    searchState.r.propertyFeatures = new Set(quiz.feats);
    applyAdvancedFilters();
    showSentenceResults();
    document.getElementById('searchResults')?.scrollIntoView({ behavior:'smooth', block:'start' });
  }

  /* "מה יצא לו": אחרי שהבחירה נעצרה (לא בכל צעד של הסליידר), כדי לדעת כמה פעמים השאלון נגמר בלי
     אף נכס. נשלח גם על התצוגה הראשונה בפתיחה, כי מי שרואה אותה ויוצא הוא בדיוק מי שמעניין */
  function trackResults(){
    clearTimeout(resultsTimer);
    resultsTimer = setTimeout(() => {
      if (!allActiveProperties.length || quiz.budget == null) return;
      const out = rankNow();
      shukTrack('hood_quiz_results', Object.assign(trackBase(), { results: out.matching, area_n: out.results.length }));
    }, 1500);
  }

  function pick(group, btn){
    group.querySelectorAll('.hq-chip').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  }

  const modal = bindCalcModal({
    id:'hoodQuizModal', closeBtn:'hoodQuizClose', hash:'#hood-quiz',
    onOpen(){
      shukTrack('hood_quiz_open', { source: openSource });
      openSource = 'hash';
      loadHoodLinks();
      // תקציב הפתיחה נגזר מהנכסים - מחכים להם אם עוד לא הגיעו, אחרת הסליידר מתחיל במקום שאין בו כלום.
      // מתזמן אחד: פתיחה חוזרת אינה מערימה עוד, ובלי נכסים התקציב נשאר ריק עד שהם מגיעים
      clearTimeout(readyTimer);
      let tries = 0;
      (function ready(){
        if (!allActiveProperties.length){
          $('hqResults').innerHTML = tries < 80
            ? '<p class="hq-empty">טוענים את הנכסים…</p>'
            : '<p class="hq-empty">הנכסים עדיין לא נטענו. אפשר לסגור ולנסות שוב בעוד רגע.</p>';
          if (tries++ < 80) readyTimer = setTimeout(ready, 250);
          return;
        }
        if (quiz.budget == null) setBudget(quiz.deal, Quiz.defaultBudget(allActiveProperties, quiz.deal));
        render(); trackResults();
      })();
    },
  });

  document.querySelectorAll('[data-hood-quiz]').forEach(b => b.addEventListener('click', () => { openSource = 'button'; modal.open(); setTimeout(() => { openSource = 'hash'; }, 1000); }));
  document.querySelectorAll('a[href="#hood-quiz"]').forEach(a => a.addEventListener('click', () => { openSource = 'menu'; setTimeout(() => { openSource = 'hash'; }, 1000); }));
  document.querySelectorAll('[data-hq-deal]').forEach(b => b.addEventListener('click', () => {
    pick(b.parentElement, b);
    quiz.deal = b.dataset.hqDeal;
    setBudget(quiz.deal, Quiz.defaultBudget(allActiveProperties, quiz.deal));
    render(); trackResults();
  }));
  document.querySelectorAll('[data-hq-rooms]').forEach(b => b.addEventListener('click', () => {
    pick(b.parentElement, b);
    quiz.rooms = b.dataset.hqRooms;
    render(); trackResults();
  }));
  document.querySelectorAll('[data-hq-feat]').forEach(b => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    on ? quiz.feats.add(b.dataset.hqFeat) : quiz.feats.delete(b.dataset.hqFeat);
    render(); trackResults();
  }));
  $('hqBudget').addEventListener('input', e => {
    quiz.budget = Number(e.target.value);
    $('hqBudgetOut').textContent = budgetText(quiz.deal, quiz.budget);
    paintRange(e.target);
    render(); trackResults();
  });
  $('hqResults').addEventListener('click', e => {
    const show = e.target.closest('[data-hq-show]');
    if (show){ shukTrack('hood_quiz_show', Object.assign(trackBase(), { area: hoodNameOf(show.dataset.hqShow) })); showHood(show.dataset.hqShow); return; }
    if (e.target.closest('.hq-about')){ shukTrack('hood_quiz_about', { area: hoodNameOf(e.target.closest('.hq-card')?.querySelector('h4')?.textContent) }); return; }
    const raise = e.target.closest('[data-hq-raise]');
    if (raise){ setBudget(quiz.deal, Number(raise.dataset.hqRaise)); render(); trackResults(); }
  });
})();

applyDeepLinkFilters();

/* ============================================================
   v10 מאחורי הדגל (‏html.beta-hero - ברירת המחדל מ-31.10.2026, ‏?beta=0 מכבה). בלי הדגל אף אחת מהפונקציות
   כאן אינה עושה דבר, וה-dataLayer זהה ל-main. ‏docs/home-page-sections.md,
   "v10 מאחורי דגל".
   ============================================================ */
function v10On(){ return document.documentElement.classList.contains('beta-hero'); }

/* הלשוניות למכירה · להשכרה · מסחרי: אותו מנגנון של המשפט (‏setDeal / patch),
   ולכן המונה על הכפתור הזהב (‏renderCount) והיעד שלו מתעדכנים מעצמם */
function syncV10Tabs(st){
  if (!v10On() || !sentence) return;
  const s = st || sentence.state();
  const commercial = !!sentence.Core.TYPES.find(t => t.key === s.type)?.commercial;
  // בלי עסקה - "כל הנכסים" (ברירת המחדל בטעינה, ‏v10DefaultAll)
  const on = commercial ? 'commercial' : (s.deal || 'all');
  document.querySelectorAll('.v10-tab').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.v10Deal === on));
  });
}
document.querySelectorAll('.v10-tab').forEach(b => b.addEventListener('click', () => {
  if (!v10On() || !sentence || !sentence.loaded()) return;
  const deal = b.dataset.v10Deal, st = sentence.state();
  const wasCommercial = !!sentence.Core.TYPES.find(t => t.key === st.type)?.commercial;
  if (deal === 'commercial') sentence.patch({ deal: null, type: 'commercial' });
  else if (deal === 'all') sentence.patch(wasCommercial ? { deal: null, type: 'any', types: null } : { deal: null });
  else sentence.setDeal(deal);
  syncV10Tabs();
}));
// חיצים בין הלשוניות (‏role="tablist")
document.querySelector('.v10-tabs')?.addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const tabs = [...document.querySelectorAll('.v10-tab')], i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  // RTL: שמאלה = הלשונית הבאה
  const next = tabs[(i + (e.key === 'ArrowLeft' ? 1 : -1) + tabs.length) % tabs.length];
  next.focus(); next.click();
});

/* ---------- v10 (חלק 4 §2-§3): כפתורי התצוגה וכרטיס ההזמנה להחלקה ----------
   כתובת אחת ל-/swipe מהמשפט: עסקה, יישוב, חדרים ותקציב (אינדקס ב-BUDGETS של swipe.js),
   בלי ערכי ברירת מחדל. ‏swipe.js קורא אותם (‏readUrl). */
function v10Deal(st){
  if (sentence && sentence.Core.TYPES.find(t => t.key === st.type)?.commercial) return 'commercial';
  // בלי עסקה ("כל הנכסים") - ‏/swipe במצב המעורבב (‏deal=all, ברירת המחדל שלו)
  return st.deal || 'all';
}
/* ‏R5-5: הכניסה להחלקה נושאת את כל הסינון - המשפט (כמה סוגים, שכונות, חדרים, מחיר מדויק,
   הדמיה) והסינון המתקדם - כפרמטר אחד ‏hf=<הכתובת של דף הבית>. ‏/swipe מחיל אותו באותה ליבה
   (‏SentenceSearch.Core.fromParams / advancedFromParams) ומציג אותו כצ'יפים "מדף הבית".
   ‏deal נשאר פרמטר של /swipe עצמו (הגיליון), ולכן הוא לא בתוך hf. */
function v10FilterParams(){
  if (!sentence || !sentence.loaded()) return '';
  const st = Object.assign({}, sentence.state(), { deal: null });
  const Core = sentence.Core;
  const base = Core.toParams(st, sentence.areas(), { marketLabel: CityCtx.label ? CityCtx.label() : '' })
    .split('&').filter(kv => kv && !/^deal=/.test(kv));
  if (appliedAdvancedQs && sentence.hasExtra()) base.push(appliedAdvancedQs);
  return base.join('&');
}
function v10FilterCount(){
  const qs = v10FilterParams();
  if (!qs) return 0;
  const p = new URLSearchParams(qs);
  let n = 0;
  p.forEach((v, k) => { n += k === 'features' || k === 'listing' ? v.split(',').filter(Boolean).length : (k === 'maxPrice' && p.has('minPrice') ? 0 : 1); });
  return n;
}
function v10SwipeHref(src){
  const st = sentence ? sentence.state() : {};
  const deal = v10Deal(st), q = new URLSearchParams();
  if (deal !== 'all') q.set('deal', deal);
  // מסחרי להשכרה / למכירה - הבחירה של /swipe עצמו (‏cdeal)
  if (deal === 'commercial' && (st.deal === 'rent' || st.deal === 'sale')) q.set('cdeal', st.deal);
  const hf = v10FilterParams();
  if (hf) q.set('hf', hf);
  if (src) q.set('src', src);
  const qs = q.toString();
  return '/swipe' + (qs ? '?' + qs : '');
}
let v10InviteSeen = false;
/* ‏C7 (1) (תומר 22:32): "גלישה בהחלקה · N" שליד כותרת התוצאות יורד כשהכפתור המונפש שבסרגל
   על המסך - שתי כניסות להחלקה זו לצד זו. ‏visibility ולא hidden, כדי שהשורה לא תזוז */
(function(){
  if (!v10On() || !('IntersectionObserver' in window)) return;
  const watch = () => {
    const mini = document.querySelector('#allProps .pp-view-btn');
    if (!mini) return false;
    new IntersectionObserver(es => es.forEach(en => {
      document.getElementById('srSwipe')?.classList.toggle('is-dup', en.isIntersecting);
    })).observe(mini);
    return true;
  };
  if (!watch()){ const t = setInterval(() => { if (watch()) clearInterval(t); }, 800); setTimeout(() => clearInterval(t), 15000); }
})();
function v10SyncSwipe(results){
  if (!v10On()) return;
  document.querySelectorAll('[data-swipe-via="hero_views"]').forEach(a => { a.href = v10SwipeHref('home_views'); });
  const shelfSwipe = document.querySelector('#allProps .pp-view-btn');
  if (shelfSwipe) shelfSwipe.href = v10SwipeHref('results_toolbar');
  // ‏R5-5: "גלישה בהחלקה · N" ליד כותרת התוצאות - רק כשיש סינון ולפחות 3 נכסים עם תמונה.
  // בטלפון (29.11.2026) הכפתור שם תמיד, גם בלי סינון; ‏no-filter מסתיר אותו רק במחשב (ב-CSS)
  const srSwipe = document.getElementById('srSwipe');
  if (srSwipe){
    const n = v10Swipeable(results).length;
    srSwipe.hidden = n < 3;
    srSwipe.classList.toggle('no-filter', !v10FilterCount());
    srSwipe.href = v10SwipeHref('results_button');
    srSwipe.dataset.count = String(n);
    /* ‏R8 (החלטת תומר): למי שכבר החליק/ה - כמה עוד לא ראה/תה בסינון הזה, לכל גולש/ת ובזמן אמת.
       אפס, ביקור ראשון או אחסון חסום - המספר הכולל כמו קודם */
    const fresh = v10SwipeUnseen(v10Swipeable(results));
    srSwipe.querySelector('b').textContent = fresh == null || fresh < 1 ? n.toLocaleString('he-IL')
      : fresh === 1 ? 'חדש אחד' : `${fresh.toLocaleString('he-IL')} חדשים`;
  }
  const inv = document.querySelector('#allProps .pc-swipe-invite');
  if (inv) v10FillInvite(inv, results);
}
/* כמה מהרשימה עוד לא נראו ב-/swipe (‏sk_swipe_seen_v1, ‏assets/swipe.js) ואינם ב"אהבתי".
   ‏null כשאין היסטוריה - ואז לא מציגים "חדשים" */
function v10SwipeUnseen(list){
  try {
    const st = JSON.parse(localStorage.getItem('sk_swipe_seen_v1') || 'null');
    const items = st && st.v === 1 && st.items;
    if (!items || !Object.keys(items).length) return null;
    const liked = new Set(JSON.parse(localStorage.getItem('sk_swipe_likes') || '[]') || []);
    return list.filter(p => !items[p.id] && !liked.has(p.id)).length;
  } catch(e){ return null; }
}
/* הנכסים שאפשר להחליק עליהם במשפט הנוכחי: עם תמונה, כמו ברירת המחדל של /swipe */
function v10Swipeable(results){
  const list = results || (sentence && sentence.loaded() ? sentence.results() : []);
  return list.filter(p => hasPhoto(p));
}
/* ‏A2-8 (תומר 21:10, הנוסח של גבריאלה 21:24, ‏C8): כרטיס ההזמנה בתיבת הנכסים. ‏aria-label אחד,
   על הקישור; כל מה שבתוכו ‏aria-hidden. מוסתר מתחת ל-3 נכסים או כשיש סינון (‏R5-5: אז
   "גלישה בהחלקה · N" שליד הכותרת). ימינה = שמירה, כמו ב-swipe.js (‏dx > 100 → like) */
function v10FillInvite(el, results){
  const list = v10Swipeable(results), n = list.length;
  el.hidden = n < 3 || v10FilterCount() > 0;
  const place = CityCtx.label();
  el.setAttribute('aria-label', n === 1
    ? `גלישה בהחלקה על נכס אחד ב${place}. מחליקים ימינה כדי לשמור ושמאלה כדי לדלג.`
    : `גלישה בהחלקה על ${n.toLocaleString('he-IL')} נכסים ב${place}. מחליקים ימינה כדי לשמור ושמאלה כדי לדלג.`);
  el.href = v10SwipeHref('home_invite');
  el.dataset.count = String(n);
  el.querySelector('.psi-sub').textContent = n === 1 ? 'נכס אחד מחכה לכם' : `${n.toLocaleString('he-IL')} נכסים מחכים לכם`;
  if (SWIPE_THUMBS_READY && !el.classList.contains('psi-ai-off')) return;
  const pics = list.slice(0, 3).map(p => cardImgUrl(p.images[0]));
  el.querySelectorAll('.psi-stack img').forEach((img, i) => {
    if (pics[i]) { if (img.getAttribute('src') !== pics[i]) img.src = pics[i]; img.hidden = false; } else img.hidden = true;
  });
}
/* ‏swipe-all §2 (1.11.2026, תומר 02:08): החלקה אמיתית בכרטיס ההזמנה, במקום ההחלפה כל 4 שניות.
   רצף אחד של כ-1.2 שניות, כל 3.5 שניות, רק כשהכרטיס על המסך (ה-IntersectionObserver שב-v10InviteCard):
     1. גרירה (12px, ‏250ms) ואז עפיפה לאותו כיוון (‏±140%, ‏450ms) - כאילו אצבע.
     2. ימינה ושמאלה לסירוגין, ימינה קודם. ימינה = שמירה, כמו ב-swipe.js: הלב (‏.psi-save, הראשון בשורה
        ולכן בצד ימין ב-RTL) מתנפח, ולב קטן קופץ מעל התמונה; שמאלה - ה-X באדום.
     3. הערימה מתקדמת בקפיצה רכה (המעבר של ‎.psi-stack img‎), והתמונה שעפה חוזרת לתחתית ב-fade -
        בלי רגע ריק. ההחלפה (סט התמונות) רק אחרי שהתמונה הבאה נטענה, ו-swipeThumbClash נשמר.
     4. בהחלקה הראשונה בכל ביקור - אצבע שזזה עם הגרירה (‏sk_invite_hand בסשן).
     5. פעם בביקור, כשהכרטיס נכנס למסך - פס אור על "להתחיל להחליק", ורק אחריו ההחלקה הראשונה.
   ‏setTimeout ו-Web Animations עם finished, לא setInterval - לשונית שחוזרת מרקע לא צוברת אנימציות.
   רק transform ו-opacity. ‏reduced-motion - ערימה סטטית, בלי אצבע ובלי פס אור. גם ב-psi-ai-off
   (תמונות הנכסים): אותה תנועה, בלי החלפת תמונה */
const INVITE_HAND_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="#fff" stroke="#0d1b3d" stroke-width="1.1" stroke-linejoin="round" d="M9 11.5V5a1.6 1.6 0 0 1 3.2 0v5h.3V8.6a1.6 1.6 0 0 1 3.2 0V10h.3v-.4a1.6 1.6 0 0 1 3.2 0v5.2A6.2 6.2 0 0 1 13 21h-.8a6.2 6.2 0 0 1-4.8-2.3l-3-3.7a1.6 1.6 0 0 1 2.4-2.1L9 15z"/></svg>';
const INVITE_BURST = {
  save: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.9 4.5c2.1 0 3.6 1.1 5.1 3 1.5-1.9 3-3 5.1-3 3.9 0 6 3.9 4.5 7.3C19.5 16.4 12 21 12 21z"/></svg>',
  skip: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};
function v10InviteRotate(a){
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stack = a.querySelector('.psi-stack'), deck = a.querySelector('.psi-deck');
  if (!stack || !deck || !stack.animate) return;
  const ssGet = k => { try { return sessionStorage.getItem(k); } catch(e){ return '1'; } };
  const ssSet = k => { try { sessionStorage.setItem(k, '1'); } catch(e){ /* מצב פרטי */ } };
  let timer = 0, on = false, busy = false, dir = 1, sheening = false, retry = false;
  const schedule = ms => { clearTimeout(timer); timer = on && !document.hidden ? setTimeout(cycle, ms) : 0; };
  // הלב או ה-X בצד מתנפחים (‏.is-pop, ‏CSS), ולב קטן או X קופצים מעל התמונה
  function pop(d){
    const side = a.querySelector(d > 0 ? '.psi-save i' : '.psi-skip i');
    if (side){ side.classList.remove('is-pop'); void side.offsetWidth; side.classList.add('is-pop'); setTimeout(() => side.classList.remove('is-pop'), 800); }
    const b = document.createElement('span');
    b.className = 'psi-burst ' + (d > 0 ? 'is-save' : 'is-skip');
    b.innerHTML = INVITE_BURST[d > 0 ? 'save' : 'skip'];
    deck.appendChild(b);
    b.animate([
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' },
      { opacity: 1, transform: 'translate(-50%,-85%) scale(1.15)', offset: .35 },
      { opacity: 0, transform: 'translate(-50%,-125%) scale(1)' },
    ], { duration: 650, easing: 'ease-out' }).finished.then(() => b.remove(), () => b.remove());
  }
  /* ‏swipe-1117-fix: שרשרת טיימרים אחת בלבד - כל קביעה עוברת ב-schedule, שמנקה את הקודמת. ומחזור שמגיע
     באמצע החלקה (לשונית שחזרה, גלילה חזרה, תמונה שנטענת יותר מ-3.5 שניות) לא נוטש את השרשרת - הבא
     נקבע כשההחלקה נגמרת, 1.8 שניות אחריה (בלי שתי החלקות צמודות). קודם הוא חזר בלי לקבוע את הבא,
     וההחלקה נעצרה עד סוף הביקור */
  function cycle(){
    timer = 0;
    if (!on || document.hidden || a.hidden) return;   // ‏_rotate וה-visibilitychange מתחילים שוב
    // באמצע החלקה (או בטעינת התמונה הבאה) - המחזור הבא נקבע כשהיא נגמרת (‏finally), עם רווח
    // ‏10 שניות - רשת ביטחון אם התמונה הבאה לא נטענת ולא נכשלת; ‏finally מחליף אותה
    if (busy){ retry = true; schedule(10000); return; }
    const top = stack.lastElementChild;
    if (!top || top.hidden){ schedule(3500); return; }
    schedule(3500);
    const ai = SWIPE_THUMBS_READY && !a.classList.contains('psi-ai-off');
    /* ‏C7: אותה תמונה לא עולה למעלה גם כאן וגם בכפתור שבסרגל. קודם המחזור פשוט דילג - אבל הכפתור נעצר
       אחרי 6 החלקות, ואז הדילוג חזר בכל מחזור עד סוף הביקור (‏swipe-1117-fix). עכשיו שתי התמונות שמתחת
       מחליפות מקום, והבאה בתור היא אחרת */
    if (ai && swipeThumbClash(stack, '#allProps .ppv-stack img:last-child')) {
      stack.insertBefore(stack.children[stack.children.length - 2], stack.firstElementChild);
      if (swipeThumbClash(stack, '#allProps .ppv-stack img:last-child')) return;
    }
    busy = true;
    if (!ai){ run(top, '', ''); return; }
    const n = swipeThumbMissing(stack), pre = new Image();
    pre.onload = () => run(top, pre.src, n);
    pre.onerror = () => { busy = false; if (retry){ retry = false; schedule(1800); } };
    pre.src = swipeThumb(n, true);
  }
  function run(top, src, n){
    const d = dir; dir = -dir;
    const grab = 'translateX(' + 12 * d + 'px) rotate(' + 5 * d + 'deg)';
    let hand = null;
    if (!ssGet('sk_invite_hand')){
      ssSet('sk_invite_hand');
      hand = document.createElement('span');
      hand.className = 'psi-hand';
      hand.innerHTML = INVITE_HAND_SVG;
      deck.appendChild(hand);
      hand.animate([{ opacity: 0, transform: 'translate(-50%,0)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 200, fill: 'forwards' });
    }
    // האצבע מופיעה קודם (‏200ms), ורק אז הגרירה - שתיהן באותו מסלול
    const wait = hand ? 250 : 0;
    const handTo = (px, op, ms, ease, delay) => hand && hand.animate([{ transform: 'translate(calc(-50% + ' + px + 'px),0)', opacity: op }], { duration: ms, easing: ease, fill: 'forwards', delay: delay || 0 });
    const drag = top.animate([{ transform: 'none' }, { transform: grab }], { duration: 250, easing: 'ease-out', fill: 'forwards', delay: wait });
    handTo(12 * d, 1, 250, 'ease-out', wait);
    let fling = null;
    drag.finished.then(() => {
      // לתחתית הערימה עוד לפני העפיפה: השתיים האחרות קופצות קדימה (המעבר של ה-CSS) בזמן שהיא עפה
      top.style.zIndex = '3';
      stack.prepend(top);
      pop(d);
      handTo(60 * d, 0, 450, 'ease-in');
      fling = top.animate([
        { transform: grab, opacity: 1 },
        { transform: 'translateX(' + 140 * d + '%) rotate(' + 18 * d + 'deg)', opacity: 0 },
      ], { duration: 450, easing: 'ease-in', fill: 'forwards' });
      return fling.finished;
    }).then(() => {
      // בתחתית, מוסתרת, עם התמונה הבאה - ואז fade במקום החדש
      top.style.transition = 'none';
      top.style.opacity = '0';
      // ‏swipe-1117-fix: אחרי מעבר לתמונות הנכסים (‏psi-ai-off) תמונה מהסט שכבר הייתה בדרך לא חוזרת
      if (src && !a.classList.contains('psi-ai-off')){ top.dataset.n = n; top.src = src; }
      drag.cancel(); fling.cancel();
      void top.offsetWidth;
      top.style.transition = ''; top.style.zIndex = ''; top.style.opacity = '';
      top.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    }).catch(() => {
      top.style.zIndex = ''; top.style.opacity = ''; top.style.transition = '';
      drag.cancel(); if (fling) fling.cancel();
    }).finally(() => {
      busy = false;
      if (hand) hand.remove();
      if (retry){ retry = false; schedule(1800); }
    });
  }
  // ‏§2.5: פס האור על "להתחיל להחליק" - פעם בביקור, כשהכרטיס נכנס למסך, ורק אחריו ההחלקה הראשונה
  function sheen(then){
    const btn = a.querySelector('.psi-btn');
    if (!btn || ssGet('sk_invite_sheen')){ then(); return; }
    ssSet('sk_invite_sheen');
    sheening = true;
    btn.classList.add('is-sheen');
    const end = () => { if (!sheening) return; sheening = false; btn.classList.remove('is-sheen'); then(); };
    btn.addEventListener('animationend', end, { once: true });
    setTimeout(end, 1400);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); timer = 0; } else if (on && !timer && !sheening) schedule(800); });
  a._rotate = vis => {
    if (vis === on) return;
    on = vis;
    if (!on){ clearTimeout(timer); timer = 0; return; }
    if (!sheening) sheen(() => schedule(600));
  };
}
function v10InviteCard(){
  if (!v10On() || !sentence || !sentence.loaded()) return null;
  const a = document.createElement('a');
  a.className = 'pc-swipe-invite';
  a.dataset.swipeVia = 'home_invite_card';
  const isNew = Date.now() < INVITE_NEW_TAG_UNTIL;
  const imgs = SWIPE_THUMBS_READY
    ? [3, 2, 1].map(n => '<img src="' + swipeThumb(n, true) + '" alt="" width="240" height="320" loading="lazy" decoding="async" data-n="' + n + '">').join('')
    : '<img alt="" loading="lazy"><img alt="" loading="lazy"><img alt="" loading="lazy">';
  a.innerHTML = (isNew ? '<span class="psi-tag" aria-hidden="true">חדש באתר</span>' : '') +
    '<span class="psi-deck" aria-hidden="true">' +
      '<span class="psi-side psi-save"><i><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.9 4.5c2.1 0 3.6 1.1 5.1 3 1.5-1.9 3-3 5.1-3 3.9 0 6 3.9 4.5 7.3C19.5 16.4 12 21 12 21z"/></svg></i>' +
        '<small><span class="psi-long">ימינה לשמירה</span><span class="psi-short">שמירה</span></small></span>' +
      '<span class="psi-stack">' + imgs + '</span>' +
      '<span class="psi-side psi-skip"><i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></i>' +
        '<small><span class="psi-long">שמאלה לדילוג</span><span class="psi-short">דילוג</span></small></span>' +
    '</span>' +
    '<span class="psi-title" aria-hidden="true">מצאו את הנכס שלכם <b>בהחלקה</b></span>' +
    '<span class="psi-sub" aria-hidden="true"></span>' +
    '<span class="psi-btn" aria-hidden="true">להתחיל להחליק</span>';
  if (SWIPE_THUMBS_READY) a.querySelectorAll('.psi-stack img').forEach(img => img.addEventListener('error', () => {
    // תמונה מהסט שלא נטענה - חוזרים לתמונות הנכסים, כמו לפני A2-6
    if (a.classList.contains('psi-ai-off')) return;
    a.classList.add('psi-ai-off');   // ההחלקה ממשיכה, עם תמונות הנכסים (‏swipe-all §2)
    v10FillInvite(a);
  }, { once:true }));
  v10InviteRotate(a);
  v10FillInvite(a);
  // האנימציה רק כשהכרטיס על המסך; ‏swipe_invite_view פעם אחת לצפייה בדף, כשחציו גלוי
  if ('IntersectionObserver' in window){
    new IntersectionObserver(es => es.forEach(en => {
      a.classList.toggle('is-off', !en.isIntersecting);
      if (a._rotate) a._rotate(en.isIntersecting);
      if (en.intersectionRatio >= 0.5 && !v10InviteSeen && !a.hidden){
        v10InviteSeen = true;
        if (window.shukTrack) shukTrack('swipe_invite_view', { count: Number(a.dataset.count) || 0 });
      }
    }), { threshold: [0, 0.5] }).observe(a);
  }
  return a;
}
// כפתורי התצוגה (‏.v10-views): מדידה בלבד - כל כפתור הוא קישור או פותח את המפה בעצמו
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-view-mode]');
  if (!b || !v10On()) return;
  const mode = b.dataset.viewMode, st = sentence ? sentence.state() : {};
  if (window.shukTrack) shukTrack('home_view_mode', { mode, deal: v10Deal(st), region: (CityCtx.market && CityCtx.market()?.slug) || 'afula-emek' });
});
// ‏§H1: בטלפון הכותרת בשורה אחת - אם היא רחבה מהמסך, מקטינים את הגופן עד 13px; רק אם גם אז היא
// גולשת (שם שוק ארוך) - שתי שורות מאוזנות. במחשב (‏white-space:normal) אין מה להקטין
(function(){
  const h = document.querySelector('.gabv8-band h1');
  if (!h || !v10On()) return;
  const fit = () => {
    h.classList.remove('h1-wrap'); h.style.fontSize = '';
    if (getComputedStyle(h).whiteSpace !== 'nowrap') return;
    let fs = parseFloat(getComputedStyle(h).fontSize);
    while (h.scrollWidth > h.clientWidth + 1 && fs > 13){ fs -= 0.5; h.style.fontSize = fs + 'px'; }
    if (h.scrollWidth > h.clientWidth + 1){ h.style.fontSize = ''; h.classList.add('h1-wrap'); }
  };
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(fit);
  window.addEventListener('resize', fit);
})();
// נצנוץ אחד על "גלישה בהחלקה", פעם במכשיר
(function(){
  const b = document.querySelector('.v10-view.is-swipe');
  if (!b || !v10On() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try { if (localStorage.getItem('sk_swipe_btn_shimmer')) return; localStorage.setItem('sk_swipe_btn_shimmer', '1'); } catch(e){ return; }
  /* ‏swipe-all §1: אנימציה אחת בכל רגע - ההחלקה באייקון (‏swipeNudge) מחכה ל-is-shimmering */
  b.classList.add('is-shimmering');
  const end = () => { b.classList.remove('is-shimmering'); b.dispatchEvent(new Event('shimmerdone')); };
  b.addEventListener('animationend', e => { if (e.animationName === 'v10Shim') end(); });
  setTimeout(() => b.classList.add('is-shimmer'), 1200);
  setTimeout(() => { if (b.classList.contains('is-shimmering')) end(); }, 3000);   // בלי animationend (לשונית ברקע)
})();

/* כרטיס גבריאלה וה-hero: החלונית הצפה (‏GabWidget), ואם העוזרת כבויה - אותו
   כפתור שהכרטיס הישן מפעיל (‏renderGabrielaCta: הסוכן החכם). לעולם לא לבד. */
function v10OpenGabriela(source){
  if (window.GabWidget && window.GabWidget.open(source)) return;
  document.querySelector('#gabCtaWrap .gab-cta')?.click();
}
document.getElementById('gabV8Go')?.addEventListener('click', () => { if (v10On()) v10OpenGabriela('hero_cta'); });
document.getElementById('gabV8Fig')?.addEventListener('click', () => { if (v10On()) v10OpenGabriela('hero_figure'); });

/* ---------- מפת השכונות (‏#hoodMapSec) ----------
   מופע Leaflet שני ולא אינטראקטיבי, שנוצר רק כשהסקשן נכנס למסך. המונים
   מהנכסים שכבר נטענו (‏allActiveProperties) והמרכזים מ-computeHoodGeometry -
   בלי שאילתה חדשה. פינים קרובים מ-46px מתאחדים לעיגול ‎+N‎, ושני עיגולים
   קרובים מ-50px מתאחדים שוב. לחיצה על עיגול מקרבת שתי רמות. */
const HM_MERGE_PX = 46, HM_MERGE2_PX = 50, HM_NAMES_ZOOM = 15;
function hoodMapData(properties){
  const counts = new Map();
  let located = 0;
  properties.forEach(p => {
    if (p.lat && p.lng) located++;
    if (p.neighborhood_id) counts.set(p.neighborhood_id, (counts.get(p.neighborhood_id) || 0) + 1);
  });
  const hoods = hoodState.rows
    .filter(h => counts.get(h.id) && hoodState.centers.get(h.id))
    .map(h => ({ id: h.id, name: h.name, n: counts.get(h.id), center: hoodState.centers.get(h.id).center }));
  return { hoods, located };
}

function initHoodMapSec(properties){
  const sec = document.getElementById('hoodMapSec');
  if (!v10On() || !sec) return;
  const { hoods, located } = hoodMapData(properties);
  const sub = document.getElementById('hoodMapSub');
  if (sub) sub.textContent = `${hoods.length} שכונות · ${located} נכסים פעילים עם מיקום במפה. המספר על כל שכונה הוא מספר הנכסים הפעילים בה.`;
  if (!hoods.length){ sec.hidden = true; return; }
  const box = document.getElementById('hoodMap');
  if (!window.L || !box){ hoodMapChips(hoods); return; }
  const start = () => { try { buildHoodMap(box, hoods); } catch(e){ console.warn('מפת השכונות:', e); hoodMapChips(hoods); } };
  if (!('IntersectionObserver' in window)) return start();
  const io = new IntersectionObserver(en => {
    if (!en.some(x => x.isIntersecting)) return;
    io.disconnect();
    start();
  }, { rootMargin: '200px' });
  io.observe(box);
}

// בלי Leaflet: השכונות כצ'יפים, כל אחד קישור אמיתי לתוצאות (‏?q= נפתר לשכונה במשפט)
function hoodMapChips(hoods){
  const wrap = document.getElementById('hoodMapChips');
  const box = document.querySelector('#hoodMapSec .hood-map-box');
  if (!wrap) return;
  if (box) box.hidden = true;
  wrap.innerHTML = hoods.slice().sort((a, b) => b.n - a.n)
    .map(h => `<a href="/?q=${encodeURIComponent(h.name)}">${escapeHtml(h.name)} <b>${h.n}</b></a>`).join('');
  wrap.hidden = false;
}

function hmPinIcon(h){
  return L.divIcon({
    className: '', iconSize: [27, 32], iconAnchor: [13, 32],
    html: `<span class="hm-pin"><span class="hm-pin-n">${h.n}</span>` +
      '<img class="hm-pin-logo" src="/assets/logo-shuknadlan.svg" alt="" width="27" height="32">' +
      `<span class="hm-pin-name">${escapeHtml(h.name)}</span></span>`,
  });
}

function hmClusters(map, hoods){
  const merge = (items, px) => {
    const out = [];
    items.forEach(it => {
      const hit = out.find(c => c.pt.distanceTo(it.pt) < px);
      if (!hit){ out.push({ ...it, members: it.members.slice() }); return; }
      const w = hit.n + it.n;
      hit.pt = L.point((hit.pt.x * hit.n + it.pt.x * it.n) / w, (hit.pt.y * hit.n + it.pt.y * it.n) / w);
      hit.n = w;
      hit.members = hit.members.concat(it.members);
    });
    return out;
  };
  const first = hoods.slice().sort((a, b) => b.n - a.n)
    .map(h => ({ n: h.n, pt: map.latLngToContainerPoint(h.center), members: [h] }));
  return merge(merge(first, HM_MERGE_PX), HM_MERGE2_PX);
}

function buildHoodMap(box, hoods){
  const map = L.map(box, {
    zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
    boxZoom: false, keyboard: false, touchZoom: false, tap: false,
  });
  map.fitBounds(L.latLngBounds(hoods.map(h => h.center)), { animate: false, maxZoom: 14, paddingTopLeft: [36, 64], paddingBottomRight: [36, 28] });
  map.attributionControl.setPosition('bottomleft');
  const layer = L.layerGroup().addTo(map);
  const touch = window.matchMedia('(hover:none)').matches;

  const tilesFailed = () => {
    if (box.classList.contains('tiles-off')) return;
    box.classList.add('tiles-off');
    const chip = document.getElementById('hoodMapChip');
    if (chip && !chip.dataset.closed) chip.hidden = false;
  };
  document.getElementById('hoodMapChipX')?.addEventListener('click', e => {
    e.stopPropagation();
    const chip = document.getElementById('hoodMapChip');
    chip.hidden = true;
    chip.dataset.closed = '1';
  });
  if (window.MapTiles){
    MapTiles.addTo(map).then(tl => {
      if (!tl) return;
      if (tl.on) tl.on('tileerror', tilesFailed);
      const gl = tl.getMaplibreMap && tl.getMaplibreMap();
      if (gl && gl.on) gl.on('error', tilesFailed);
    }, tilesFailed);
  } else tilesFailed();

  const open = (e) => openMapView('hood_section', e && e.target);
  map.on('click', () => open());

  function draw(){
    layer.clearLayers();
    box.classList.toggle('is-close', map.getZoom() >= HM_NAMES_ZOOM);
    hmClusters(map, hoods).forEach(c => {
      const at = map.containerPointToLatLng(c.pt);
      if (c.members.length === 1){
        const h = c.members[0];
        const m = L.marker(h.center, { icon: hmPinIcon(h), keyboard: true, title: '' }).addTo(layer);
        const el = m.getElement();
        if (el) el.setAttribute('aria-label', `${h.name}: ${h.n} נכסים`);
        m.on('click', ev => {
          L.DomEvent.stopPropagation(ev);
          const pin = el && el.querySelector('.hm-pin');
          // במגע: הקשה ראשונה מציגה את השם, השנייה פותחת את המפה
          if (touch && pin && !pin.classList.contains('is-named')){
            box.querySelectorAll('.hm-pin.is-named').forEach(p => p.classList.remove('is-named'));
            pin.classList.add('is-named');
            return;
          }
          open(ev.originalEvent);
        });
        return;
      }
      const label = `+${c.n}`;
      const m = L.marker(at, {
        keyboard: true,
        icon: L.divIcon({ className: '', iconSize: [46, 46], iconAnchor: [23, 23],
          html: `<span class="hm-cluster${c.n > 99 ? ' is-wide' : ''}">${label}</span>` }),
      }).addTo(layer);
      const el = m.getElement();
      if (el) el.setAttribute('aria-label', `${c.members.map(h => h.name).join(', ')}: ${c.n} נכסים. לחיצה מקרבת`);
      m.on('click', ev => {
        L.DomEvent.stopPropagation(ev);
        map.setView(at, map.getZoom() + 2);
      });
    });
  }
  map.on('zoomend', draw);
  draw();
}

/* ---------- המונים (‏#dmStats, ‏7b) ----------
   עד שהטבלאות site_stats / site_stats_platform קיימות (‏docs/proposals/site_stats.sql,
   TODO-ASK 11) - נפילה לצד הלקוח: נכסים ומשרדים ממה שהדף כבר טען, ואריחי
   העסקאות ויועצי הנדל״ן מוסתרים. בלי שאילתה חדשה ובלי שגיאה בקונסול: הדגל
   הזה נדלק רק אחרי שהמיגרציה רצה. אף אריח אינו מציג 0 או מספר קבוע. */
const SITE_STATS_READY = false;
// ‏P1-T3: מונה "מאומתים" מוסתר עד שמחברים אותו ל-license_verified (ב-agency_members_public מ-14.11.2026); הכיבוי הוא החלטה, לא היעדר נתון
const LICENSE_GATE_LIVE = false;
const dmStatsState = { source: 'client', cache: null, viewed: false, asked: false };
function dmStatsMarket(){
  const m = CityCtx.market ? CityCtx.market() : null;
  return (m && m.slug) || 'afula-emek';
}
function loadDmStatsCache(){
  if (!SITE_STATS_READY || !sb || dmStatsState.asked) return;
  dmStatsState.asked = true;
  Promise.all([
    sb.from('site_stats').select('props_active, agencies_active, deals_12m').eq('market_slug', dmStatsMarket()).maybeSingle(),
    sb.from('site_stats_platform').select('agents_active').maybeSingle(),
  ]).then(([a, b]) => {
    if (a.error || b.error || !a.data) return;
    dmStatsState.cache = { props: a.data.props_active, agencies: a.data.agencies_active, deals: a.data.deals_12m, agents: b.data && b.data.agents_active };
    dmStatsState.source = 'cache';
    renderDmStats();
  }, () => { /* נשארים בנפילה */ });
}
function renderDmStats(){
  const wrap = document.getElementById('dmStatsWrap');
  if (!v10On() || !wrap) return;
  loadDmStatsCache();
  const c = dmStatsState.cache || {};
  const vals = {
    deals: c.deals || null,
    agencies: c.agencies || heroStatsState.agencies || null,
    agents: c.agents || null,
    props: c.props || heroStatsState.props || null,
    // ‏P1-T3: רק אחרי השער - בלעדיו אין דרך אמיתית לומר "כל", וגם לא מונה של מאומתים
    license: LICENSE_GATE_LIVE ? true : null,
  };
  let any = false, visible = 0;
  wrap.querySelectorAll('.dm-stat').forEach(tile => {
    const v = vals[tile.dataset.stat];
    tile.hidden = !v;
    if (!v) return;
    visible++;
    any = true;
    // בחותם האייקון הוא התוכן - לא כותבים מספר מעליו
    if (!tile.classList.contains('is-seal')) tile.querySelector('.dm-stat-n').textContent = Number(v).toLocaleString('he-IL');
  });
  const grid = document.getElementById('dmStats');
  if (grid){ grid.style.setProperty('--dm-n', Math.min(visible, 3)); grid.style.setProperty('--dm-n-d', visible || 1); }
  wrap.hidden = !any;
  /* ‏P1-T1: שורת המקור לפי הקוביות שמוצגות בפועל - הנכסים והמשרדים מנתוני האתר, ורשות
     המיסים או משרד המשפטים רק כשהקובייה שלהם גלויה */
  const note = document.getElementById('dmStatsNote');
  if (note){
    const shown = k => { const t = wrap.querySelector('[data-stat="' + k + '"]'); return !!t && !t.hidden; };
    note.textContent = ['מנתוני האתר, מתעדכן בכל כניסה', shown('deals') ? 'עסקאות: רשות המיסים' : '', shown('license') ? 'רישיונות: משרד המשפטים' : '']
      .filter(Boolean).join(' · ');
  }
  if (any && !dmStatsState.io && 'IntersectionObserver' in window){
    dmStatsState.io = new IntersectionObserver(en => {
      if (!en.some(x => x.isIntersecting) || dmStatsState.viewed) return;
      dmStatsState.viewed = true;
      dmStatsState.io.disconnect();
      if (window.shukTrack) window.shukTrack('site_stats_view', { source: dmStatsState.source, deals_shown: vals.deals && !document.querySelector('#dmStats [data-stat="deals"]').hidden ? 1 : 0, license_shown: vals.license ? 1 : 0 });
    });
    dmStatsState.io.observe(wrap);
  }
}

/* ---------- באנר ההדמיות: ידית לפני/אחרי שגוררים, והכיתוב <חלל> · <סגנון> ---------- */
const V10_VIZ_TARGETS = { living_room:'סלון', kitchen:'מטבח', bedroom:'חדר שינה', exterior:'חזית', interior_main:'חלל העסק' };
const V10_VIZ_STYLES = { modern_clean:'מודרני נקי', mediterranean_white:'ים תיכוני לבן', warm_scandi:'סקנדינבי חמים', modern_luxury:'יוקרה מודרנית' };
function v10AiSlider(thumb, row){
  thumb.insertAdjacentHTML('afterbegin',
    '<span class="ai-v10-tag is-before">לפני</span><span class="ai-v10-tag is-after">אחרי · ✦ הדמיה</span>');
  const cap = document.getElementById('aiV10Cap');
  const parts = [V10_VIZ_TARGETS[row.target], V10_VIZ_STYLES[row.kind]].filter(Boolean);
  if (cap) cap.textContent = parts.concat('גררו את הידית').join(' · ');
  const setPos = x => {
    const r = thumb.getBoundingClientRect();
    if (!r.width) return;
    const pct = Math.max(4, Math.min(96, (x - r.left) / r.width * 100));
    thumb.style.setProperty('--ai-pos', pct.toFixed(1) + '%');
  };
  let drag = false;
  thumb.addEventListener('pointerdown', e => { drag = true; thumb.setPointerCapture(e.pointerId); setPos(e.clientX); });
  thumb.addEventListener('pointermove', e => { if (drag) setPos(e.clientX); });
  ['pointerup', 'pointercancel'].forEach(t => thumb.addEventListener(t, () => { drag = false; }));
}

/* ---------- חיפוש מהיר (‏#quickSearchSec) ----------
   כל צ'יפ הוא קישור אמיתי לעמוד התוצאות (גוגל רואה אותו), והמונה מאותו
   מסנן של המשפט (‏sentence.count) על הנכסים שכבר נטענו - בלי שאילתה. */
const V10_ICO = {
  sale: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.6 9.8V20h12.8V9.8"/>',
  rent: '<circle cx="8" cy="15" r="4"/><path d="M11 12 20 3M16 7l3 3"/>',
  comm: '<path d="M3 9.5 4.8 4h14.4L21 9.5"/><path d="M5 12.2V20h14v-7.8"/>',
  rooms: '<path d="M3 18V6M3 13h18v5M21 13a3 3 0 0 0-3-3h-7v3"/>',
  office: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M11 21v-4h2v4"/>',
  house: '<path d="M3 11 12 4l9 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
};
function v10Chip(href, label, n, group, tag, ico, labelDesktop){
  const icon = ico ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${V10_ICO[ico]}</svg>` : '';
  const l = labelDesktop
    ? `<span class="v10-chip-l"><span class="v10-m-l">${escapeHtml(label)}</span><span class="v10-d-l">${escapeHtml(labelDesktop)}</span></span>`
    : `<span class="v10-chip-l">${escapeHtml(label)}</span>`;
  return `<a class="v10-chip" href="${escapeHtml(href)}" data-q-group="${group}" data-q-tag="${escapeHtml(tag)}">${icon}${l}<span class="v10-chip-n">${n}</span></a>`;
}
/* v10: בטעינה מסומנת "כל הנכסים" והמשפט נשאר נקי - הכפתור הזהב סופר את כל הנכסים
   בכל הקטגוריות עד שהגולש/ת בוחר/ת עסקה (תומר 1.11.2026: "הצג 123 נכסים" נקרא כמספר
   הכולל ולא כמספר למכירה). לשונית מסומנת עדיין תמיד תואמת את מה שנספר. */
function v10DefaultAll(){
  if (!v10On() || !sentence || !sentence.loaded()) return;
  syncV10Tabs();
}
function renderQuickSearch(properties){
  const sec = document.getElementById('quickSearchSec');
  if (!v10On() || !sec || !sentence || !sentence.loaded()) return;
  const base = { area: 'all', rooms: null, priceMax: null, priceMin: null, ai: false, city: null };
  const cnt = patch => sentence.count(Object.assign({}, base, patch));
  const enc = encodeURIComponent;
  const sub = document.getElementById('quickSearchSub');
  if (sub) sub.textContent = `${properties.length.toLocaleString('he-IL')} נכסים פעילים ב${CityCtx.label()}`;

  const hoods = hoodMapData(properties).hoods.sort((a, b) => b.n - a.n);
  const hoodBox = document.getElementById('quickHoods');
  hoodBox.innerHTML = hoods.map(h => v10Chip(`/?q=${enc(h.name)}`, h.name, h.n, 'hood', h.name, 'pin')).join('');
  hoodBox.closest('.quick-group').hidden = !hoods.length;
  const more = document.getElementById('quickHoodsMore');
  if (hoods.length > 10){
    hoodBox.classList.add('is-collapsed');
    more.hidden = false;
    more.textContent = `כל ${hoods.length} השכונות ▾`;
    more.onclick = () => {
      const open = hoodBox.classList.toggle('is-collapsed') === false;
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'פחות שכונות ▴' : `כל ${hoods.length} השכונות ▾`;
    };
  }

  const r = n => [n, n + 0.5];
  const types = [
    ['/?deal=sale', 'למכירה', null, cnt({ deal: 'sale', type: 'any' }), 'sale', 'sale'],
    ['/?deal=rent', 'להשכרה', null, cnt({ deal: 'rent', type: 'any' }), 'rent', 'rent'],
    ['/?deal=commercial', 'מסחרי', null, cnt({ deal: null, type: 'commercial' }), 'commercial', 'comm'],
    ['/?deal=sale&rooms=3', '3 חד׳', 'דירות 3 חד׳', cnt({ deal: 'sale', type: 'any', rooms: r(3) }), 'rooms3', 'rooms'],
    ['/?deal=sale&rooms=4', '4 חד׳', 'דירות 4 חד׳', cnt({ deal: 'sale', type: 'any', rooms: r(4) }), 'rooms4', 'rooms'],
    ['/?deal=sale&rooms=5', '5 חד׳', 'דירות 5 חד׳', cnt({ deal: 'sale', type: 'any', rooms: [5, 99] }), 'rooms5', 'rooms'],
  ];
  const types2 = [
    [`/?deal=commercial&ptype=${enc('משרדים')}`, 'משרדים', null, cnt({ deal: null, type: 'office' }), 'office', 'office'],
    [`/?deal=sale&ptype=${enc("בית פרטי/קוטג'")}`, 'בתים פרטיים', null, cnt({ deal: 'sale', type: 'house' }), 'house', 'house'],
  ];
  const typeHtml = list => list.filter(t => t[3] > 0).map(t => v10Chip(t[0], t[1], t[3], 'type', t[4], t[5], t[2])).join('');
  document.getElementById('quickTypes').innerHTML = typeHtml(types);
  document.getElementById('quickTypes2').innerHTML = typeHtml(types2);

  // לפי אזור: היישוב הראשי ואז שאר היישובים, לפי מספר הנכסים. רק יישובים שיש בהם נכסים
  const byCity = new Map();
  // רק שורות שכבר סוננו לשוק (keepMarketRows), ובלי שורות בלי city_id - אין שבב ליישוב שלא שויך (סבב 5 §1)
  properties.forEach(p => { if (p.city && p.city_id) byCity.set(p.city, (byCity.get(p.city) || 0) + 1); });
  const main = (sentence.areas() || {}).mainCity || CityCtx.name();
  const areas = [...byCity.entries()].sort((a, b) => (b[0] === main) - (a[0] === main) || b[1] - a[1]).slice(0, 8);
  document.getElementById('quickAreas').innerHTML = areas
    .map(([name, n]) => v10Chip(name === main ? `/?city=${enc(name)}` : `/?q=${enc(name)}`, name, n, 'area', name, 'pin')).join('');
  document.getElementById('quickAreas').closest('.quick-group').hidden = !areas.length;
  sec.hidden = false;
}
/* ‏P0-F: צ'יפ של החיפוש המהיר הוא קישור אמיתי (‏/?q=…), וגוגל ממשיכה לראות אותו.
   לחיצה רגילה מוחלת על המשפט הטעון, בלי טעינה. לשונית חדשה, או לחיצה לפני
   שהנכסים נטענו, מסמנות את הניווט ל-15 שניות (‏sk_qs_nav) כדי לגלול לתוצאות.
   פרמטרי החיפוש עצמם חלים בכל טעינה ראשונה (‏initSentenceSearch). רענון נקי. */
function quickNavMark(a){
  try { localStorage.setItem(QUICK_NAV_KEY, JSON.stringify({ href: a.getAttribute('href'), t: Date.now() })); } catch(e){ /* מצב פרטי */ }
}
function scrollToSearchResults(){
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sec = document.getElementById('searchResults');
  const target = sec && !sec.hidden && sec.offsetParent !== null ? sec : document.getElementById('heroSection');
  if (!target) return;
  // מתחת לכותרת הדביקה כפי שהיא נמדדת עכשיו (‏scroll-margin-top נשען על --header-h, שמפגר אחרי שינויי גובה)
  const header = document.querySelector('header.site');
  const hb = header && getComputedStyle(header).position !== 'static' ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - hb - 4), behavior: reduce ? 'auto' : 'smooth' });
}
function clearQuickPressed(){
  document.querySelectorAll('#quickSearchSec a[data-q-group][aria-pressed]').forEach(x => x.removeAttribute('aria-pressed'));
}
document.getElementById('quickSearchSec')?.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[data-q-group]');
  if (!a) return;
  if (v10On() && window.shukTrack) window.shukTrack('quick_search_tag_click', { group: a.dataset.qGroup, tag: a.dataset.qTag });
  // ‏Ctrl/Cmd/Shift: לשונית חדשה, והקישור עובד כרגיל
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey){ quickNavMark(a); return; }
  if (!sentence || !sentence.loaded()){ quickNavMark(a); return; }
  e.preventDefault();
  const C = sentence.Core;
  // אותו פירוש כמו קישור עמוק: fromParams מתחיל מ-defaultState, ולכן הצ'יפ מחליף את המשפט ולא מצטרף אליו
  const next = C.resolveArea(C.fromParams(new URL(a.href, location.href).searchParams), sentence.areas());
  quickApplying = true;
  try {
    if (sentence.hasExtra()) clearAdvancedFilters();   // סינון מתקדם ישן לא נשאר "תקוע" מתחת לצ'יפ
    sentence.applyAdvanced(next, null);                // touched רק למה שאינו ברירת מחדל, והכתובת נכתבת
  } finally { quickApplying = false; }
  showSentenceResults();
  scrollToSearchResults();
  clearQuickPressed();
  a.setAttribute('aria-pressed', 'true');
});
// לחצן אמצעי - לשונית חדשה, בלי click
document.getElementById('quickSearchSec')?.addEventListener('auxclick', e => {
  const a = e.target.closest && e.target.closest('a[data-q-group]');
  if (a && e.button === 1) quickNavMark(a);
});
document.getElementById('quickNearBtn')?.addEventListener('click', () => {
  // אותו מנגנון של "הצג נכסים לידי" (‏near-me.js): המיקום נשאל רק עכשיו, בלחיצה
  document.getElementById('heroNearBtn')?.click();
});

/* ---------- באנר היריד (v10) ----------
   כחול עם מסגרת זהב, לוח שנה עם תאריך הסיום **מהנתונים** (החלון הפעיל
   המאוחר ביותר), חותמת, שני תמונונים מנכסי היריד, וכפתור זהב אחד. כל
   הכרטיס הוא קישור אחד לדף היריד. נצבע כשגם הספירה וגם הנכסים כבר כאן. */
const v10Fair = { count: null, label: '', props: null };
function v10FairNow(p, now){
  const s = p.open_house_start ? Date.parse(p.open_house_start) : NaN;
  const e = p.open_house_end ? Date.parse(p.open_house_end) : NaN;
  return p.open_house && s <= now && e > now;
}
function v10ImgFb(extra, alt){
  return `<span class="img-fb${extra ? ' ' + extra : ''}" role="img" aria-label="${escapeHtml(alt || '')}"><img src="/assets/logo-shuknadlan.svg" alt=""></span>`;
}
function renderV10Fair(){
  const host = document.getElementById('openHouseBanner');
  if (!v10On() || !host || !v10Fair.count || !v10Fair.props) return;
  const now = Date.now();
  const live = v10Fair.props.filter(p => v10FairNow(p, now));
  const end = live.reduce((m, p) => Math.max(m, Date.parse(p.open_house_end)), 0);
  if (!end){ host.hidden = true; return; }
  const d = new Date(end - 1000);   // חלון שנגמר בחצות נקרא כיום שלפניו
  const day = d.toLocaleDateString('he-IL', { day: 'numeric' });
  const month = d.toLocaleDateString('he-IL', { month: 'long' });
  const fairId = 'open_house_' + d.toISOString().slice(0, 10);
  // ‏C9: תמיד שתי תמונות - קודם נכסים עם תמונה, ונכס בלי תמונה (או שאין שני) מקבל את הרקע עם הסיכה
  const thumbs = live.filter(p => p.images && p.images[0]).slice(0, 2);
  while (thumbs.length < 2) thumbs.push({});
  const thumbHtml = thumbs.map(p => p.images
    ? `<span class="v10-fair-th"><img src="${escapeHtml(cardImgUrl(p.images[0], 400))}" alt="${escapeHtml(typeof ListingMedia !== 'undefined' ? ListingMedia.alt(p) : '')}" width="400" height="250" loading="lazy" decoding="async" data-full="${escapeHtml(p.images[0])}" onerror="if(!this.dataset.tried&&this.dataset.full){this.dataset.tried='1';this.src=this.dataset.full;return}v10ImgFail(this)"></span>`
    : `<span class="v10-fair-th">${v10ImgFb()}</span>`).join('');
  host.innerHTML =
    `<a class="v10-fair" href="/open-house" data-fair-id="${escapeHtml(fairId)}">` +
      `<span class="v10-fair-top">` +
        `<span class="v10-cal"><span class="v10-cal-k">פתוח עד</span><b>${escapeHtml(day)}</b><span>ב${escapeHtml(month)}</span></span>` +
        `<span class="v10-fair-k"><b>יריד הבתים הפתוחים</b><span>פתוח עכשיו, לזמן מוגבל</span></span>` +
      `</span>` +
      `<h2 class="v10-fair-title">דירות ב${escapeHtml(v10Fair.label)} ${OpenHouse.NO_FEE}</h2>` +
      `<span class="v10-fair-row"><span class="v10-fair-thumbs">${thumbHtml}</span>` +
        `<span class="v10-fair-cta">לדירות היריד <span aria-hidden="true">←</span></span></span>` +
      `<span class="v10-fair-seal" aria-hidden="true"><img src="/assets/logo-shuknadlan.svg" alt=""><span>יריד דירות</span></span>` +
    `</a>`;
  host.hidden = false;
}
document.getElementById('openHouseBanner')?.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a.v10-fair');
  if (a && v10On() && window.shukTrack) window.shukTrack('fair_banner_click', { fair_id: a.dataset.fairId });
});
// תמונה שנכשלה (רק עם הדגל): הרקע הכחול עם סיכת הלוגו, אף פעם לא מסגרת ריקה
function v10ImgFail(img, cls){
  if (!v10On() || !img || !img.parentNode) return false;
  img.insertAdjacentHTML('afterend', v10ImgFb(cls ? cls + ' is-inline' : '', img.alt));
  img.remove();
  return true;
}

/* ---------- שורת ההתראה בתוצאות (‏#gabAlert, v10) ----------
   פעם אחת לכל מצב תוצאות, ברשימה בלבד (לא במפה ולא ב-hero): עד 5 תוצאות -
   מיד אחרי הרשימה הקצרה (או ההודעה הריקה), יותר מ-5 - בסוף הרשימה, אחרי
   שכל המנות נטענו. הכפתור פותח את אשף החיפוש השמור הקיים. */
function v10GabAlert(rows, n){
  if (!v10On() || !rows) return;
  document.getElementById('gabAlert')?.remove();
  const box = document.createElement('div');
  box.className = 'gab-alert';
  box.id = 'gabAlert';
  box.setAttribute('role', 'note');
  box.innerHTML =
    '<img class="gab-alert-img" src="/assets/gabriela-cutout-400.webp" alt="" width="400" height="695" loading="lazy" decoding="async">' +
    '<div class="gab-alert-copy">' +
      `<p class="gab-alert-title">${n <= 5 ? 'לא מצאתם? גבריאלה תעדכן כשייכנס נכס מתאים' : 'עברתם על הכול? גבריאלה תעדכן כשייכנס נכס מתאים'}</p>` +
      '<p class="gab-alert-sub">נשמור את החיפוש הזה ונשלח הודעה כשיעלה נכס חדש שמתאים לו.</p>' +
    '</div>' +
    '<button type="button" class="gab-alert-go">עדכנו אותי</button>';
  rows.appendChild(box);
  box.querySelector('.gab-alert-go').addEventListener('click', () => {
    buyState.source = 'homepage_buyer_wizard';
    openBuyerPanel(true);
    v10BuyPrefill(sentence && sentence.loaded() ? sentence.state() : null);
    document.getElementById('buyerBanner')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
/* ‏"עדכנו אותי": האשף נפתח ממולא מהחיפוש שעל המסך - סוג עסקה, עיר או שכונה,
   חדרים ותקציב. **בלי שמירה שקטה:** שום דבר לא נשלח עד הכפתור של האשף עצמו,
   כי הגולש/ת עוד לא מסר/ה פרטי קשר ולא אישר/ה. רק UI מקומי (לחיצה על
   הלשוניות של האשף מפעילה את אותו קוד של לחיצה ידנית). */
function v10BuyPrefill(st){
  if (!st) return;
  const commercial = !!sentence.Core.TYPES.find(t => t.key === st.type)?.commercial;
  const dealBtn = document.querySelector(`#buyDealToggle button[data-buy-deal="${commercial ? 'commercial' : (st.deal === 'rent' ? 'rent' : 'sale')}"]`);
  dealBtn?.click();
  if (commercial && st.deal){
    document.querySelector(`#buyCommercialToggle button[data-buy-cdeal="${st.deal === 'rent' ? 'rent' : 'sale'}"]`)?.click();
  }
  // אזור: שכונה (‏hood:<id>) - העיר שלה והשכונה מסומנת; יישוב (‏city:<שם>) - היישוב
  buyState.hoods.clear();
  const area = String(st.area || '');
  buyState.keepCity = true;
  if (area.indexOf('hood:') === 0){
    const h = hoodState.byId?.get(area.slice(5)) || hoodState.rows.find(r => String(r.id) === area.slice(5));
    if (h){ buyState.city = h.city; buyState.hoods.add(h.id); } else buyState.city = '';
  } else if (area.indexOf('city:') === 0){
    buyState.city = area.slice(5);
  } else if (area === 'main'){
    buyState.city = window.CityContext?.active()?.market?.city || '';
  } else {
    // ‏all (כל השוק) או around (יישובי הסביבה): האשף בוחר יישוב אחד, ולכן הבחירה נשארת לגולש/ת
    buyState.city = '';
  }
  renderBuyerHoods();
  // חדרים: הטווח של המשפט (‏[מינימום, מקסימום]) על הצ'יפים של האשף
  buyState.rooms.clear();
  if (st.rooms && !commercial){
    const [lo, hi] = st.rooms;
    document.querySelectorAll('#buyRoomsChips .chip[data-buy-rooms]').forEach(chip => {
      const v = chip.dataset.buyRooms;
      const on = v === '+6' ? hi >= 6 : (Number(v) >= lo && Number(v) <= hi);
      chip.setAttribute('aria-pressed', String(on));
      if (on) buyState.rooms.add(v);
    });
  } else {
    document.querySelectorAll('#buyRoomsChips .chip[data-buy-rooms]').forEach(chip => chip.setAttribute('aria-pressed', 'false'));
  }
  const setNum = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ? String(v) : ''; };
  setNum('buyPriceMin', st.priceMin);
  setNum('buyPriceMax', st.priceMax);
}

/* ---------- כפתור הנגישות (v10) ----------
   חובה בכל דף (תקנות הנגישות) - לעולם לא נמחק. עם הדגל: בצד ימין (מול
   גבריאלה), אייקון SVG, וחץ קטן/פריט בתפריט שמקפלים אותו ללשונית צרה בקצה
   המסך (נשמר לסשן, ‏sk_a11y_min). ליד הפוטר הוא מתקפל מעצמו, ואז לחיצה על
   הלשונית פותחת את התפריט; בקיפול ידני - לחיצה מחזירה את הכפתור. */
(function initV10A11y(){
  if (!v10On() || !a11yFab || !a11yPanel) return;
  const h = document.documentElement;
  a11yFab.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4.2" r="2.2"/><path d="M10.2 7.6h3.4l-.4 4.6h4.3l2.6 5.6-1.9.9-2-4.4h-5.1a1.6 1.6 0 0 1-1.6-1.8z"/><path d="M8.1 10.3l.3 2.1a4.6 4.6 0 1 0 6.1 5.3l1.8.9a6.6 6.6 0 1 1-8.2-8.3z"/></svg>';
  a11yFab.setAttribute('aria-label', 'תפריט נגישות');
  const hide = document.createElement('button');
  hide.type = 'button';
  hide.className = 'a11y-hide';
  hide.setAttribute('aria-label', 'הסתרת כפתור הנגישות');
  hide.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  a11yFab.after(hide);
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'a11y-hide-opt';
  item.textContent = 'הסתרת הכפתור';
  a11yPanel.appendChild(item);

  let manual = false, nearFooter = false;
  try { manual = sessionStorage.getItem('sk_a11y_min') === '1'; } catch(e){}
  const sync = () => h.classList.toggle('a11y-min', manual || nearFooter);
  const minimize = () => {
    manual = true;
    try { sessionStorage.setItem('sk_a11y_min', '1'); } catch(e){}
    setA11yPanel(false);
    sync();
    a11yFab.focus();
  };
  hide.addEventListener('click', e => { e.stopPropagation(); minimize(); });
  item.addEventListener('click', e => { e.stopPropagation(); minimize(); });
  // בקיפול ידני הלחיצה על הלשונית מחזירה את הכפתור (לפני המאזין שפותח את התפריט)
  a11yFab.addEventListener('click', e => {
    if (!manual) return;
    e.stopImmediatePropagation();
    manual = false;
    try { sessionStorage.removeItem('sk_a11y_min'); } catch(err){}
    sync();
  }, true);
  const foot = document.querySelector('footer.site') || [...document.querySelectorAll('footer')].pop();
  if (foot && 'IntersectionObserver' in window){
    new IntersectionObserver(en => { nearFooter = en[0].isIntersecting; sync(); }, { threshold: 0 }).observe(foot);
  }
  sync();
})();

/* ---------- פוטר ה-SEO (v10): 8 ראשונים בכל רשימה, והשאר נשארים <a href> אמיתיים ב-DOM ---------- */
(function initV10FooterSeo(){
  if (!v10On()) return;
  document.querySelectorAll('.footer-seo-links').forEach(list => {
    const n = list.querySelectorAll(':scope > a').length - 8;
    if (n <= 0) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'footer-seo-more';
    btn.setAttribute('aria-expanded', 'false');
    btn.textContent = `הצג עוד (${n}) ▾`;
    btn.addEventListener('click', () => {
      const open = list.classList.toggle('is-all');
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'הצג פחות ▴' : `הצג עוד (${n}) ▾`;
    });
    list.after(btn);
  });
})();

/* תמונת רקע (‏style="background-image") אינה יורה onerror, ולכן עם הדגל
   בודקים כל כתובת פעם אחת: כשהיא נכשלת האריח מקבל ‎.img-fb-bg‎ - הכחול עם
   סיכת הלוגו במקום מסגרת ריקה. רק בתיבת הנכסים ובשורות התוצאות. */
(function initV10BgFallback(){
  if (!v10On() || !('MutationObserver' in window)) return;
  const seen = new Map();   // כתובת → true (נטענה) / false (נכשלה) / [אלמנטים ממתינים]
  const URL_RE = /background-image:\s*url\(['"]?([^'")]+)/;
  function check(el){
    const m = URL_RE.exec(el.getAttribute('style') || '');
    if (!m) return;
    const url = m[1], st = seen.get(url);
    if (st === false){ el.classList.add('img-fb-bg'); return; }
    if (st === true) return;
    if (Array.isArray(st)){ st.push(el); return; }
    seen.set(url, [el]);
    const im = new Image();
    im.onload = () => seen.set(url, true);
    im.onerror = () => { const list = seen.get(url); seen.set(url, false); (list || []).forEach(x => x.classList.add('img-fb-bg')); };
    im.src = url;
  }
  const scan = root => root.querySelectorAll && root.querySelectorAll('.thumb[style], .pr-thumb[style], .sr-thumb[style]').forEach(check);
  ['allProps', 'searchResultsRows'].forEach(id => {
    const host = document.getElementById(id);
    if (!host) return;
    scan(host);
    new MutationObserver(() => scan(host)).observe(host, { childList: true, subtree: true });
  });
})();

/* בורר האזור (v10, ‏assets/city-menu.js): כמה נכסים פעילים בכל יישוב, בכל
   השווקים - עמודת העיר בלבד, פעם אחת, רק כשהתפריט נפתח. */
let v10CityCountsP = null;
window.v10MarketCityCounts = function(){
  if (!v10On() || !sb) return Promise.reject(new Error('off'));
  if (!v10CityCountsP){
    v10CityCountsP = sb.from('properties').select('city').eq('status', 'active').limit(5000).then(({ data, error }) => {
      if (error) throw error;
      const m = new Map();
      (data || []).forEach(r => { if (r.city) m.set(r.city, (m.get(r.city) || 0) + 1); });
      return m;
    });
    v10CityCountsP.catch(() => { v10CityCountsP = null; });
  }
  return v10CityCountsP;
};

// כניסות לגלישה בהחלקה (‏/swipe): הקישור ב-hero ובבאנר ההדמיות - רק עם הדגל.
// כל a[data-swipe-via] בדף, כולל הכפתור של גבריאלה - ולכן הווידג'ט אינו סופר בעצמו כשהדגל הזה דלוק
window.__homeSwipeStart = true;
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[data-swipe-via]');
  if (!a || !v10On() || !window.shukTrack || !sentence) return;
  const st = sentence.state();
  const sp = { deal: st.deal || (sentence.Core.TYPES.find(t => t.key === st.type)?.commercial ? 'commercial' : 'all'),
    region: (CityCtx.market && CityCtx.market()?.slug) || 'afula-emek', via: a.dataset.swipeVia };
  if (a.dataset.count) sp.count = Number(a.dataset.count);
  // ‏R5-5: כמה מסננים עברו להחלקה (בלי ערכים)
  sp.filters_n = v10FilterCount();
  window.shukTrack('swipe_start', sp);
});

/* ---------- v10 (‏F/V2): לחיצה על "הדמיית AI" באריח או בשורה - דף הנכס, ישר להדמיה ----------
   שאר האריח פותח את דף הנכס כרגיל. ‏#viz נקרא ב-assets/property.js כשההדמיה נחשפת. */
document.addEventListener('click', e => {
  if (!v10On()) return;
  const badge = e.target.closest && e.target.closest('#allProps [data-viz-jump], #allProps .pc-badge.is-ai');
  if (!badge) return;
  const host = badge.closest('a.prop-row, [data-pid]');
  const id = host && (host.dataset.pid || new URL(host.href, location.href).searchParams.get('id'));
  if (!id) return;
  e.preventDefault();
  e.stopPropagation();
  location.href = '/property?id=' + encodeURIComponent(id) + '#viz';
}, true);

/* ---------- חזרה מדף נכס לאותו מקום ברשימה (‏P1-L) ----------
   בלי זה "אחורה" מדף נכס נחת אלפי פיקסלים מתחת (‏1187 ← 5631 בטלפון): הדפדפן משחזר
   פיקסלים לפני שהנכסים נטענו, והרשימה גדלה מתחתיו. נשמר עוגן - הקישור העליון לדף
   נכס שנראה מתחת לכותרת - וההיסט שלו, ובחזרה גוללים אליו כשהוא מופיע. */
(function homeScrollMemory(){
  const KEY = 'sk_home_scroll';
  const here = () => location.pathname + location.search;
  const sameHref = href => [...document.querySelectorAll('a[href]')].filter(a => a.getAttribute('href') === href && a.getBoundingClientRect().height);
  const headerBottom = () => Math.max(0, document.querySelector('header.site')?.getBoundingClientRect().bottom || 0);
  window.addEventListener('pagehide', () => {
    const hb = headerBottom();
    const links = document.querySelectorAll('main a[href*="/property?id="], #searchResults a[href*="/property?id="], a.prop-card[href*="/property?id="]');
    let anchor = null;
    for (const a of links){
      const r = a.getBoundingClientRect();
      if (r.height && r.bottom > hb + 10){ anchor = a; break; }
    }
    // אותו נכס יכול להופיע בכמה מקומות (מדף, תוצאות, מפה) - נשמר גם המופע
    const href = anchor ? anchor.getAttribute('href') : null;
    const nth = anchor ? sameHref(href).indexOf(anchor) : -1;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ key: here(), y: window.scrollY,
        href, nth, off: anchor ? Math.round(anchor.getBoundingClientRect().top) : 0 }));
    } catch(e){ /* אחסון חסום */ }
  });
  let back = false;
  try { const nav = performance.getEntriesByType('navigation')[0]; back = !!nav && nav.type === 'back_forward'; } catch(e){ /* דפדפן ישן */ }
  if (!back) return;
  let m = null;
  try { m = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch(e){ m = null; }
  if (!m || !m.y) return;
  try { history.scrollRestoration = 'manual'; } catch(e){ /* דפדפן ישן */ }
  let tries = 0, stable = 0, lastY = -1;
  const timer = setInterval(() => {
    tries++;
    let el = null;
    if (m.href){
      const all = sameHref(m.href);
      el = all[m.nth] || null;
    }
    const y = el ? el.getBoundingClientRect().top + window.scrollY - m.off : (document.documentElement.scrollHeight > m.y + innerHeight / 2 ? m.y : -1);
    if (y >= 0){
      // ‏home-scroll א3: מיידי - ‏html{scroll-behavior:smooth} הפך כל תיקון כאן להחלקה
      window.scrollTo({ top: y, behavior: 'instant' });
      stable = Math.abs(y - lastY) < 2 ? stable + 1 : 0;
      lastY = y;
    }
    // נעצרים כשהמיקום התייצב, אחרי 5 שניות, או ברגע שהגולש/ת גולל/ת בעצמו/ה
    if (stable >= 3 || tries > 33) clearInterval(timer);
  }, 150);
  const stop = () => { clearInterval(timer); };
  ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown'].forEach(t => window.addEventListener(t, stop, { once:true, passive:true }));
})();

(function(){
  /* ‏P1-H: לכל כפתור שהוא אייקון בלבד - title זהה ל-aria-label (מקור אחד), כדי שבמחשב
     יופיע הסבר בריחוף. רק כשאין טקסט גלוי בכפתור; מתעדכן כשה-aria-label משתנה */
  function iconTitles(root) {
    (root || document).querySelectorAll('button[aria-label], a[aria-label], [role=button][aria-label]').forEach(function (b) {
      // ‏A2-7: ‏data-no-title - בלי בועת title (הכפתור המונפש שבסרגל, שהתווית שלו גלויה במחשב)
      if (b.hasAttribute('data-no-title')) return;
      var l = b.getAttribute('aria-label');
      if (l && !(b.innerText || '').trim() && b.title !== l) b.title = l;
    });
  }
  iconTitles();
  if (window.MutationObserver) {
    var titleQueued = false;
    new MutationObserver(function () {
      if (titleQueued) return;
      titleQueued = true;
      requestAnimationFrame(function () { titleQueued = false; iconTitles(); });
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label'] });
  }
})();

/* ---------- ‏P1-E: "המועדפים" בכותרת ----------
   מוצג רק כשיש נכס שמור, מתעדכן מ-storage (שמירה בלשונית ההחלקה), ופותח את אותו
   פאנל של הבועה (‏assets/likes-bubble.js, נטען לפי הצורך) */
/* הלב בכותרת (‏#hdrLikes, ‏[data-likes-open]): המונה, ההסתרה והפתיחה - ב-assets/likes-bubble.js,
   אותו קוד של דף הנכס. אין כפתור צף (תומר 31.10). */

/* ---------- ‏P1-S, ‏swipe-all §1 (1.11.2026): החלקה באייקון "גלישה בהחלקה" ----------
   שלוש פעמים, שנייה אחרי שהכפתור על המסך (ה-CSS), פעם בכל ביקור (‏sk_swipe_nudge_done בסשן).
   כבר לא נעלם לצמיתות למי שנכנס/ה ל-/swipe (‏sk_swipe_used) - זה הסתיר אותו בדיוק ממי שחוזר/ת.
   יציאה מהמסך עוצרת אותו לסשן; הנצנוץ של הכפתור (פעם במכשיר) רץ קודם. רק transform - בלי CLS */
(function swipeNudge(){
  if (!v10On() || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  try {
    if (sessionStorage.getItem('sk_swipe_nudge_done')) return;
  } catch(e){ return; }
  const done = () => { try { sessionStorage.setItem('sk_swipe_nudge_done', '1'); } catch(e){ /* מצב פרטי */ } };
  function arm(el){
    if (!el) return;
    let started = false, left = false, seen = false;
    const go = () => { if (!left && seen && !el.classList.contains('is-shimmering')){ started = true; el.classList.add('is-nudge'); } };
    el.addEventListener('shimmerdone', go);
    new IntersectionObserver((es, io) => es.forEach(en => {
      if (en.isIntersecting && !left){ seen = true; go(); }
      else if (started && !en.isIntersecting){ left = true; el.classList.remove('is-nudge'); io.disconnect(); done(); }
    }), { threshold: 0.6 }).observe(el);
    el.addEventListener('animationend', e => { if (e.animationName === 'v10SwipeTop'){ el.classList.remove('is-nudge'); done(); } });
  }
  // ‏A2-8: כרטיס ההזמנה כבר לא מתנענע - הוא מונפש בעצמו (‏v10InviteRotate)
  arm(document.querySelector('.v10-view.is-swipe'));
})();

/* ---------- ‏P1-T1: ‏info_open - פתיחה ראשונה של כל (i) בטעינה ----------
   ‏data-info-id על הכפתור; בועה שנפתחת שוב באותה טעינה אינה נספרת */
(function infoOpen(){
  const seen = new Set();
  const fire = el => {
    const id = el && el.dataset.infoId;
    if (!id || seen.has(id) || !v10On()) return;
    seen.add(id);
    if (window.shukTrack) window.shukTrack('info_open', { info_id: id, surface: 'home' });
  };
  document.addEventListener('click', e => fire(e.target.closest && e.target.closest('[data-info-id]')));
  document.addEventListener('mouseover', e => fire(e.target.closest && e.target.closest('.info-dot[data-info-id]')));
})();

/* ---------- ‏P1-U1 / R8: משרדים ויועצי נדל״ן לפי התמחות ואזור (v10) ----------
   הרכיב המשותף ל-/agents ול-/agencies (‏assets/dm-filters.js) - אותו כלל, אותה כתובת
   ואותו מראה. כאן רק המתאם לשורה של דף הבית (שתי לשוניות, "צפייה בכל…", החיפוש החופשי). */
function initDmFilters(state, data, rerender){
  const noop = { apply: l => l, active: () => false, title: () => '', after(){}, fill(){}, emptyText: () => '', emptyActions: () => document.createTextNode(''), query: () => ({}) };
  const box = document.getElementById('dmFilters');
  if (!v10On() || !box) return noop;
  const mainCity = (() => { try { return CityCtx.name ? CityCtx.name() : 'עפולה'; } catch(e){ return 'עפולה'; } })();
  // הכתובת מהטעינה: החיפוש במשפט כותב את הכתובת מחדש (‏commitUrl) לפני שהמסננים מוכנים
  const wantTab = DM_URL0.get('dm_tab');
  let api = null;
  function build(props){
    if (!window.DmFilters) return;
    if (api){ api.setProps(props); rerender(); return; }
    box.innerHTML = '';
    api = window.DmFilters.mount({
      host: box, tab: state.tab, props, surface: 'home', mainCity, countLine: true, tabParam: true,
      tabs: {
        agencies: { items: data.agencies.map(it => ({ id: it.id, declared: it.specs })), idKey: 'agency_id' },
        agents:   { items: data.agents.map(it => ({ id: it.id, declared: it.specs })), idKey: 'agent_id' },
      },
      onChange: () => rerender(),
    });
    if (!api) return;
    box.hidden = false;
    // חיפוש חופשי: גם מילות ההתמחות ושמות האזורים של הנכסים
    ['agencies', 'agents'].forEach(t => data[t].forEach(it => {
      if (it._dmWords) return;
      it._dmWords = api.words(it.id, t);
      if (it._dmWords) it.search += ' ' + it._dmWords;
    }));
    if (wantTab && wantTab !== state.tab) document.getElementById(wantTab === 'agents' ? 'dmTabAgents' : 'dmTabAgencies')?.click();
    else rerender();
  }
  // ‏dm_search: ‏800ms אחרי ההקלדה האחרונה, בלי הטקסט
  let searchT = 0;
  document.getElementById('dmSearch')?.addEventListener('input', e => {
    clearTimeout(searchT);
    const q = e.target.value.trim();
    if (!q) return;
    searchT = setTimeout(() => {
      const list = data[state.tab].filter(it => dmTextMatch(it.search, q));
      const specs = (window.DmFilters && DmFilters.SPECS) || [];
      const matched = !list.length ? 'none' : list.some(it => dmTextMatch(it.name, q)) ? 'name'
        : specs.some(x => x.words.includes(q)) ? 'spec' : 'area';
      if (window.shukTrack) window.shukTrack('dm_search', { tab: state.tab, q_len: q.length, results: list.length, matched });
    }, 800);
  });
  dmPropsHook = build;
  // אחרי שהקורא קיבל את האובייקט (‏render נשען עליו); dm-filters.js נטען defer
  const kick = () => { if (allActiveProperties.length) build(allActiveProperties); };
  if (window.DmFilters) setTimeout(kick, 0); else document.addEventListener('DOMContentLoaded', kick, { once: true });

  return {
    active: () => !!api && api.active(),
    fill: () => { if (api) api.setTab(state.tab); },
    query: () => api ? api.query() : {},
    apply(list){
      if (!api) return list;
      return api.apply(list).map(it => it.dmText ? { ...it, rank: 0, countText: it.dmText } : it);
    },
    title: () => api ? api.title() : '',
    after: list => { if (api) api.after(list); },
    emptyText: () => api ? api.emptyHead() : '',
    emptyActions(){
      const w = document.createElement('div');
      w.innerHTML = api ? api.emptyActionsHtml() : '';
      w.addEventListener('click', e => {
        const b = e.target.closest('[data-dm-clear]');
        if (b && api) api.clear(b.dataset.dmClear);
      });
      return w;
    },
  };
}

/* ---------- ‏P1-P: בעלי מקצוע ומספר מודעה בשורת החיפוש ----------
   "עורך דין" / "שמאי" מציעים את דף בעלי המקצוע מעל הפירוש הרגיל, בלי מעבר אוטומטי; Enter
   כשאין בטקסט שום דבר על נכס - מעבר. "מודעה 1316" / "#1316" עוברים לנכס; מספר לבדו
   (יכול להיות מחיר) רק מוצע. הבדיקה במסד רק ב-Enter, לא בכל הקלדה. */
const PRO_INTENTS = [
  { type:'real_estate_lawyer', re:/עו["״׳']?ד|עורך דין|עורכת דין|עורכי דין/, label:'עורכי הדין למקרקעין', one:'עורך דין מקרקעין' },
  { type:'appraiser',          re:/שמאי|שמאית|שמאות/,                    label:'שמאי המקרקעין', one:'שמאי מקרקעין' },
  { type:'architect',          re:/אדריכל/,                               label:'האדריכלים', one:'אדריכל' },
  { type:'interior_designer',  re:/מעצב(?:ת)? פנים|עיצוב פנים/,          label:'מעצבי הפנים', one:'מעצב פנים' },
  /* ‏19.11.2026: חמשת התחומים שנוספו אחרי. "הנדימן" הוא אותו תחום כמו קבלן שיפוצים (אין תחום נפרד במסד).
     "קבלן" רק כ"קבלן שיפוצים" (תומר): "קבלן" לבדו הוא גם היזם
     ש"דירה מקבלן" מגיעה ממנו. "מ" לפניו ("מקבלן שיפוצים") ו"פרויקט" פוסלים. בלי lookbehind: ב-Safari ישן הוא שובר את כל הקובץ בטעינה */
  { type:'contractor',         re:/(?:(?:^|\s)(?:קבלן|קבלנית|קבלני|קבלנים)\s+(?:שיפוצים|שיפוץ)|הנדי\s?מן)(?![א-ת])/, label:'קבלני השיפוצים', one:'קבלן שיפוצים', not:/פרויקט/ },
  { type:'planning_consultant', re:/יוע(?:ץ|צת|צי|צות)\s+תכנון/,        label:'יועצי התכנון והבנייה', one:'יועץ תכנון ובנייה' },
  { type:'surveyor',           re:/מודד(?:ת|ים|ות)?(?:\s|$)/,            label:'המודדים המוסמכים', one:'מודד מוסמך' },
  { type:'electrician',        re:/חשמלא(?:י|ית|ים|יות)/,                label:'החשמלאים', one:'חשמלאי' },
  { type:'plumber',            re:/אינסטלטור|שרברב/,                      label:'האינסטלטורים', one:'אינסטלטור' },
  { type:'cleaning',           re:/(?:חברת|חברות|שירותי)\s+ני?קיון/,       label:'חברות הניקיון', one:'חברת ניקיון', bare:true },
  // משכנתא רק כשאין בטקסט נכס ("דירה עם משכנתא" נשאר חיפוש נכס)
  { type:'mortgage_advisor',   re:/יועצ(?:ת)? משכנתא|משכנתא/,            label:'יועצי המשכנתאות', one:'יועץ משכנתאות', bare:true },
];
const PROPERTY_WORDS = /דיר|בית|חדר|מגרש|חנות|משרד|פנטהאוז|קוטג|מכירה|למכור|לקנות|השכרה|להשכרה|שכירות|מיליון|אלף|₪|\d/;
(function searchExtras(){
  const input = document.getElementById('ssQuery'), box = document.getElementById('ssSuggest');
  if (!input || !box) return;
  // בשם shukTrack: check_gtm_container.py מוצא את האירועים לפי השם הזה
  const shukTrack = (n, p) => { if (window.shukTrack) window.shukTrack(n, p); };
  let proShown = '';
  function proOf(t){
    // הכללים (not, bare) נבדקים לפני הבחירה, כדי שהצעה שנפסלה לא תחסום תחום אחר באותו טקסט
    return PRO_INTENTS.find(x => x.re.test(t) && !(x.not && x.not.test(t))
      && !(x.bare && PROPERTY_WORDS.test(t.replace(x.re, '')))) || null;
  }
  function show(html){ box.innerHTML = html; box.hidden = !html; }
  /* ‏P0-2: תחום בלי אף בעל/ת מקצוע פעיל/ה (היום: שמאים) - לא לדף ריק אלא לכל בעלי המקצוע.
     אותו מקור כמו professionals.html וכמו prosTypes() בווידג'ט. כשל - הכל ל"כל בעלי המקצוע" */
  let activeP = null;
  function activePros(){
    if (activeP) return activeP;
    activeP = fetch(SUPABASE_URL + '/rest/v1/professional_cards_public?select=advertiser_type&limit=500',
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } })
      .then(r => r.ok ? r.json() : []).then(rows => new Set((rows || []).map(x => x && x.advertiser_type).filter(Boolean)))
      .catch(() => new Set());
    return activeP;
  }
  const proHref = (hit, active) => active.has(hit.type) ? '/professionals?type=' + hit.type : '/professionals';
  async function renderPro(){
    const t = input.value.trim(), hit = t ? proOf(t) : null;
    if (!hit){ if (proShown) show(''); proShown = ''; return; }
    const active = await activePros();
    if (input.value.trim() !== t) return;
    const ok = active.has(hit.type);
    show(ok
      ? '<a href="/professionals?type=' + hit.type + '" data-pro="' + hit.type + '">מחפשים ' + escapeHtml(hit.one) + '? לרשימת ' + escapeHtml(hit.label) + ' ←</a>'
      : '<a href="/professionals" data-pro="all">מחפשים ' + escapeHtml(hit.one) + '? לכל בעלי המקצוע ←</a>');
    if (proShown !== hit.type){
      proShown = hit.type;
      const p = { type: hit.type, surface: 'home' };
      if (!ok) p.fallback = true;
      shukTrack('search_pro_suggest', p);
    }
  }
  /* ‏R8: "יועץ נדל״ן למסחרי בעפולה עלית" - הצעה ל-/agents מסונן (‏dm_spec, ‏dm_area), כמו בעלי
     המקצוע: בלי מעבר אוטומטי, ו-Enter עובר רק כשזו כל הבקשה. המילים "סוכן"/"מתווך" נקלטות
     מהגולש/ת בלבד - הממשק לא כותב אותן. "יועץ משכנתא" נשאר בעלי מקצוע (נבדק קודם). v10 בלבד */
  const ADV_AGENTS = /יוע(?:ץ|צת|צי|צות)\s+(?:ה)?נדל["״']?ן|סוכ(?:ן|נת|ני|נות)\s+(?:ה)?נדל["״']?ן|מתוו(?:ך|כת|כים|כות)/;
  const ADV_AGENCIES = /משרד(?:י)?\s+(?:ה)?תיווך/;
  const ADV_SPEC_PHRASE = { sale: 'למכירה', rent: 'להשכרה', commercial: 'למסחרי', projects: 'לפרויקטים חדשים', houses: 'לבתים פרטיים', land: 'לקרקעות' };
  function advisorOf(t){
    if (!v10On() || !sentence || !sentence.loaded() || proOf(t)) return null;
    const tab = ADV_AGENCIES.test(t) ? 'agencies' : ADV_AGENTS.test(t) ? 'agents' : null;
    if (!tab) return null;
    const C = sentence.Core, rest = t.replace(ADV_AGENCIES, ' ').replace(ADV_AGENTS, ' ');
    const r = C.parse(rest, C.defaultState(), sentence.areas() || []);
    let spec = '';
    if (/פרויקט|מקבלן/.test(rest)) spec = 'projects';
    else if (r.patch.type && C.typeDef(r.patch.type).commercial) spec = 'commercial';
    else if (r.patch.type === 'house') spec = 'houses';
    else if (r.patch.type === 'land') spec = 'land';
    else if (r.patch.deal === 'rent' || r.patch.deal === 'sale') spec = r.patch.deal;
    let area = '', areaLabel = '', areaKind = 'none';
    const a = r.patch.area || '';
    if (/^hood:/.test(a)){
      area = a; areaKind = 'hood';
      areaLabel = ((sentence.areas() || []).find(x => x.key === a) || {}).label || '';
    } else if (/^city:/.test(a)){
      // שם העיר → ‏city_id מהנכסים שכבר נטענו (‏dm_area עובד לפי מזהה)
      const name = a.slice(5), hit = allActiveProperties.find(p => p.city === name && p.city_id);
      if (hit){ area = 'city:' + hit.city_id; areaLabel = name; areaKind = 'city'; }
    }
    const q = new URLSearchParams();
    if (spec) q.set('dm_spec', spec);
    if (area) q.set('dm_area', area);
    const noun = tab === 'agents' ? 'יועצי נדל״ן' : 'משרדי תיווך';
    const label = [noun, spec ? ADV_SPEC_PHRASE[spec] : '', areaLabel ? 'ב' + areaLabel : ''].filter(Boolean).join(' ');
    return { tab, spec, areaKind, label, href: '/' + tab + (q.toString() ? '?' + q : '') };
  }
  let advShown = '';
  function renderAdvisor(){
    const t = input.value.trim(), hit = t ? advisorOf(t) : null;
    if (!hit){ if (advShown){ show(''); advShown = ''; } return false; }
    show('<a class="ss-advisor" href="' + escapeHtml(hit.href) + '" data-advisor="' + hit.tab + '" data-spec="' + escapeHtml(hit.spec) + '" data-area-kind="' + hit.areaKind + '">' +
      '<span>' + (hit.tab === 'agents' ? 'מחפשים יועצי נדל״ן?' : 'מחפשים משרד תיווך?') + '</span> ' + escapeHtml(hit.label) + ' ←</a>');
    if (advShown !== hit.href){
      advShown = hit.href;
      shukTrack('search_advisor_suggest', { tab: hit.tab, spec: hit.spec || 'all', area_kind: hit.areaKind, surface: 'home' });
    }
    return true;
  }
  box.addEventListener('click', e => {
    const a = e.target.closest('a[data-advisor]');
    if (a) shukTrack('search_advisor_click', { tab: a.dataset.advisor, spec: a.dataset.spec || 'all', area_kind: a.dataset.areaKind, surface: 'home' });
  });
  let t0 = 0;
  input.addEventListener('input', () => { clearTimeout(t0); t0 = setTimeout(() => { if (!renderAdvisor()) renderPro(); }, 250); });
  box.addEventListener('click', e => {
    const a = e.target.closest('a[data-pro]');
    if (a) shukTrack('search_pro_click', { type: a.dataset.pro, surface: 'home' });
  });
  async function lookup(n){
    if (!sb) return null;
    try {
      const { data } = await sb.from('properties').select('id, listing_number, city, property_type, price, deal_type')
        .eq('listing_number', n).eq('status', 'active').limit(1);
      return (data && data[0]) || null;
    } catch(e){ return null; }
  }
  const listingHref = p => '/property?id=' + encodeURIComponent(p.id);
  // Enter שעצרנו ממשיך לפירוש הרגיל של המשפט
  let passing = false;
  function passOn(){
    passing = true;
    // כמו Enter אמיתי: הדגל של המשפט, ואז שליחת הטופס (אירוע סינתטי אינו שולח טופס בעצמו)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    passing = false;
    if (input.form) { if (input.form.requestSubmit) input.form.requestSubmit(); else input.form.dispatchEvent(new Event('submit', { cancelable: true })); }
  }
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-as-price]')) return;
    show('');
    passOn();
  });
  /* ‏R8: מסלול אחד ל-Enter ולחיפוש הקולי (‏onQuery ב-sentence-search.js): מספר מודעה,
     בעלי מקצוע ומספר לבדו. ‏true = טופל כאן (מעבר, או הצעה בתיבה); ‏false = לפירוש הרגיל */
  const LISTING_RE = /^(?:(?:מודעה|נכס)\s*(?:מספר\s*)?#?\s*|מספר\s*|#)(\d{3,7})$/;
  const routes = t => LISTING_RE.test(t) || /^(\d{3,7})$/.test(t) || (proOf(t) && !PROPERTY_WORDS.test(t.replace(proOf(t).re, ''))) || !!advisorOf(t);
  async function homeQuery(t, source){
    t = String(t || '').trim();
    const pre = t.match(LISTING_RE);
    if (pre){
      const p = await lookup(Number(pre[1]));
      shukTrack('search_listing_number', { found: p ? 1 : 0, surface: 'home' });
      if (p){ location.href = listingHref(p); return true; }
      show('<p>לא מצאנו מודעה פעילה עם המספר הזה.</p>');
      return true;
    }
    const hit = proOf(t);
    if (hit && !PROPERTY_WORDS.test(t.replace(hit.re, ''))){
      const href = proHref(hit, await activePros());
      shukTrack('search_pro_click', { type: href === '/professionals' ? 'all' : hit.type, surface: 'home' });
      location.href = href;
      return true;
    }
    const adv = advisorOf(t);
    if (adv){
      shukTrack('search_advisor_click', { tab: adv.tab, spec: adv.spec || 'all', area_kind: adv.areaKind, surface: 'home' });
      location.href = adv.href;
      return true;
    }
    const bare = t.match(/^(\d{3,7})$/);
    if (bare){
      /* ‏R5-7: רק אם אין מודעה כזו - הפירוש כמחיר ממשיך. אם יש: ההצעה, וקישור שני שמפעיל את הפירוש */
      const p = await lookup(Number(bare[1]));
      shukTrack('search_listing_number', { found: p ? 1 : 0, surface: 'home' });
      if (!p) return false;
      const bits = [p.property_type, p.city, p.price ? '₪' + Number(p.price).toLocaleString('he-IL') : ''].filter(Boolean).join(' · ');
      show('<a href="' + escapeHtml(listingHref(p)) + '">מעבר למודעה #' + escapeHtml(String(p.listing_number)) + (bits ? ' (' + escapeHtml(bits) + ')' : '') + ' ←</a>' +
        '<button type="button" class="ss-suggest-alt" data-as-price>או: חיפוש נכסים עד ₪' + escapeHtml(Number(bare[1]).toLocaleString('en-US')) + '</button>');
      return true;
    }
    return false;
  }
  window.ShukHomeQuery = homeQuery;
  // ‏capture במסמך: לפני שהמשפט מפרש את הטקסט כמחיר ולפני שהטופס נשלח
  document.addEventListener('keydown', async e => {
    if (e.key !== 'Enter' || e.target !== input || passing) return;
    const t = input.value.trim();
    if (!routes(t)) return;
    // עוצרים לפני ה-await (אחריו כבר מאוחר); מה שלא טופל ממשיך לפירוש הרגיל
    e.preventDefault(); e.stopPropagation();
    if (!(await homeQuery(t, 'typed'))) passOn();
  }, true);
})();

// ‏P1-M: חשיפות ברשימת התוצאות בדף הבית (‏list_impression, v10)
if (window.shukObserveList) shukObserveList(document.getElementById('searchResults'), 'home_list');

/* ---------- §2: "אחורה" שיוצא מהאתר - גיליון במקום confirm() (v10 בלבד, תומר 29.10) ----------
   ההיסטוריה עצמה ב-assets/exit-guard.js (אותו זקיף כמו היום): כאן רק השאלה.
   פעם אחת בביקור (‏sk_exit_guard_shown), והזקיף נדחף אחרי המחווה הראשונה
   (‏data-gesture-when="beta-hero" ב-index.html). המפה הפתוחה דוחפת רשומה מעל
   הזקיף, ולכן "אחורה" בה סוגר רק את המפה. */
(function exitSheet(){
  if (!v10On() || !window.ExitGuard) return;
  // בלי זה הדפדפן מחזיר את הגלילה לנקודה שבה הזקיף נדחף, ו"להמשיך לגלוש" קופץ לראש הדף
  try { history.scrollRestoration = 'manual'; } catch(e){}
  const css = document.createElement('style');
  css.textContent =
    '.sk-xg{position:fixed;inset:0;z-index:2000;display:flex;align-items:flex-end;justify-content:center;background:rgba(13,27,61,.45)}' +
    '.sk-xg-box{width:100%;max-width:520px;box-sizing:border-box;padding:22px 20px calc(18px + env(safe-area-inset-bottom));border-radius:20px 20px 0 0;' +
    '  background:#fff;color:#0d1b3d;font-family:Heebo,system-ui,sans-serif;text-align:center;box-shadow:0 -10px 30px rgba(13,27,61,.18)}' +
    '.sk-xg-box h2{margin:0 0 8px;font-size:1.2rem;font-weight:800}' +
    '.sk-xg-box p{margin:0 0 18px;font-size:.98rem;line-height:1.55;color:#3b4560}' +
    '.sk-xg-box button{display:block;width:100%;min-height:48px;margin-top:10px;border-radius:12px;font:inherit;font-size:1rem;font-weight:800;cursor:pointer}' +
    '.sk-xg-stay{border:0;background:#c9a227;color:#0d1b3d}' +
    '.sk-xg-leave{border:1.5px solid #0e2a6b;background:#fff;color:#0e2a6b}' +
    '.sk-xg-box button:focus-visible{outline:2px solid #0e2a6b;outline-offset:2px}' +
    '@media(min-width:1024px){.sk-xg{align-items:center}.sk-xg-box{max-width:420px;border-radius:20px;padding-bottom:22px}}';
  document.head.appendChild(css);

  function ask(){
    return new Promise(resolve => {
      const opener = document.activeElement;
      const sheet = document.createElement('div');
      sheet.className = 'sk-xg';
      sheet.innerHTML = '<div class="sk-xg-box" role="dialog" aria-modal="true" aria-labelledby="skXgT" aria-describedby="skXgB">' +
        '<h2 id="skXgT">רגע לפני שיוצאים</h2>' +
        '<p id="skXgB">יש עוד נכסים באזור שמחכים לכם. אפשר להמשיך לגלוש, לשמור נכסים במועדפים או לבקש התראה על נכס חדש.</p>' +
        '<button type="button" class="sk-xg-stay">להמשיך לגלוש</button>' +
        '<button type="button" class="sk-xg-leave">יציאה מהאתר</button></div>';
      const btns = sheet.querySelectorAll('button');
      function done(leave){
        document.removeEventListener('keydown', onKey, true);
        sheet.remove();
        if (window.shukTrack){ if (leave) shukTrack('exit_guard_leave', {}); else shukTrack('exit_guard_stay', {}); }
        if (!leave && opener && opener.focus) try { opener.focus(); } catch(e){}
        resolve(leave);
      }
      function onKey(e){
        if (e.key === 'Escape'){ e.preventDefault(); done(false); return; }
        if (e.key !== 'Tab') return;
        if (e.shiftKey && document.activeElement === btns[0]){ e.preventDefault(); btns[1].focus(); }
        else if (!e.shiftKey && document.activeElement === btns[1]){ e.preventDefault(); btns[0].focus(); }
      }
      btns[0].addEventListener('click', ()=> done(false));
      btns[1].addEventListener('click', ()=> done(true));
      sheet.addEventListener('click', e => { if (e.target === sheet) done(false); });
      document.body.appendChild(sheet);
      document.addEventListener('keydown', onKey, true);
      btns[0].focus();
      if (window.shukTrack) shukTrack('exit_guard_view', {});
    });
  }
  ExitGuard.configure({ ask, once:'sk_exit_guard_shown' });
})();

/* ‏תמונת הרקע של באנר בעלי הנכסים בטלפון יושבת כ-1,900px מתחת לקיפול, ורקע
   CSS אינו יודע לחכות (loading="lazy" קיים רק ל-img). בלי המחלקה bg-in היא ירדה
   בטעינה - 56KB שהתחרו ב-home.js על רוחב הפס. ‏rootMargin רחב כדי שתגיע לפני
   שהבאנר על המסך; בלי IntersectionObserver - מיד, כמו קודם. */
(function(){
  const wrap = document.getElementById('ownerBannerWrap');
  if (!wrap) return;
  if (!('IntersectionObserver' in window)){ wrap.classList.add('bg-in'); return; }
  const io = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)){ wrap.classList.add('bg-in'); io.disconnect(); }
  }, { rootMargin: '900px 0px' });
  io.observe(wrap);
})();
