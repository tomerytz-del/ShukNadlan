const SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
/* לקוח אחד לכל הדף: כל createClient יוצר GoTrueClient משלו, ושמונה כאלה על אותו
   אחסון הפיקו בקונסול "Multiple GoTrueClient instances" (P2) */
let sbShared = null;
function sbClient(){ return sbShared || (sbShared = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)); }
const INQUIRY_FUNCTION_URL = SUPABASE_URL + '/functions/v1/property-inquiry-intake';
const SITE_LOGO = 'assets/logo-shuknadlan.svg';
const NO_PHOTOS_NOTE = 'תמונות של הנכס יעלו בקרוב';
/* אותה כתובת ש-og-tags שם ב-src וב-preload כשאין תמונה ואין פוסטר.
   מחיקת הצומת מחזירה את ה-LCP לטקסט שנכתב אחרי השאילתה. */
const HERO_PLACEHOLDER = '/assets/property-placeholder.jpg';
const LTV_THRESHOLDS = { single:0.75, investment:0.5 }; // מודול 2 §5.5; דירה נוספת - 50%

/* ---------- ספריית אייקונים ----------
   אייקוני קו במשקל אחיד (stroke 1.9, 24×24) בסגנון Lucide, מוטמעים כדי לא
   להוסיף עוד בקשת רשת לדף שכבר טוען Supabase, Leaflet ופונטים.            */
const S = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICON = {
  expand:  S('<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>'),
  ruler:   S('<path d="M21.3 8.7 8.7 21.3a1 1 0 0 1-1.4 0l-4.6-4.6a1 1 0 0 1 0-1.4L15.3 2.7a1 1 0 0 1 1.4 0l4.6 4.6a1 1 0 0 1 0 1.4Z"/><path d="m7.5 10.5 2 2M10.5 7.5l2 2M13.5 4.5l2 2M4.5 13.5l2 2"/>'),
  bed:     S('<path d="M2 20v-8h20v8M2 12V6M22 12v-2a2 2 0 0 0-2-2h-6v4M2 20h20"/><circle cx="7" cy="10" r="2"/>'),
  stairs:  S('<path d="M3 20h4v-4h4v-4h4V8h4V4"/><path d="M3 20V4"/>'),
  shekel:  S('<path d="M6 5v9a4 4 0 0 0 4 4h1"/><path d="M18 19v-9a4 4 0 0 0-4-4h-1"/><path d="M6 5h12"/>'),
  pin:     S('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
  building:S('<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20"/><path d="M8 7h2M8 11h2M8 15h2"/>'),
  area:    S('<path d="M3 3h18v18H3z"/><path d="M9 3v18M3 9h18"/>'),
  check:   S('<path d="M20 6 9 17l-5-5"/>'),
  car:     S('<path d="M5 17h14M6.5 17v2M17.5 17v2"/><path d="M4 17v-4l2-5a2 2 0 0 1 1.9-1.4h8.2A2 2 0 0 1 18 8l2 5v4"/><path d="M6.5 13.5h.01M17.5 13.5h.01"/>'),
  elevator:S('<rect x="4" y="3" width="16" height="18" rx="0"/><path d="M12 3v18M8 9l1.5-2L11 9M13 15l1.5 2 1.5-2"/>'),
  sun:     S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  balcony: S('<path d="M4 21V10h16v11M2 21h20M8 10v11M12 10v11M16 10v11"/><path d="M12 3v4M8 6l4-3 4 3"/>'),
  snow:    S('<path d="M12 2v20M4.2 7l15.6 10M19.8 7 4.2 17"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2"/>'),
  shield:  S('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>'),
  truck:   S('<path d="M2 17V6h11v11M13 9h4l4 4v4h-2"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
  sofa:    S('<path d="M4 12V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M2 14a2 2 0 0 1 4 0v3h12v-3a2 2 0 0 1 4 0v5H2Z"/>'),
  sparkle: S('<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M18 16.5 18.7 18l1.5.7-1.5.7L18 21l-.7-1.6-1.5-.7 1.5-.7Z"/>'),
  box:     S('<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
  camera:  S('<path d="M3 8h3l2-3h8l2 3h3v11H3Z"/><circle cx="12" cy="13" r="3.5"/>'),
  bell:    S('<path d="M18 8a6 6 0 1 0-12 0c0 6-3 7-3 7h18s-3-1-3-7"/><path d="M10.5 20a2 2 0 0 0 3 0"/>'),
  users:   S('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/>'),
  wifi:    S('<path d="M2 8.8a16 16 0 0 1 20 0M5 12.5a11 11 0 0 1 14 0M8.5 16.2a6 6 0 0 1 7 0"/><path d="M12 20h.01"/>'),
  thermo:  S('<path d="M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0Z"/>'),
  plug:    S('<path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0Z"/><path d="M12 17v5"/>'),
  access:  S('<circle cx="12" cy="4.5" r="1.8"/><path d="M6 8.5h12M12 8.5V15M12 15l-3 5M12 15l3 5"/>'),
  arrowUp: S('<path d="M12 20V4M6 10l6-6 6 6"/>'),
  utensils:S('<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10"/><path d="M17 3c-1.5 1.5-2 3-2 5s.7 3 2 3v10"/>'),
  star:    S('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>'),
  // תוכנית דירה שנפתחת לסיור תלת-ממדי (הדגם של הנכס). ‎cube‎ נשאר לסיור החיצוני, ו-‎pano‎ ל-360
  plan3d:  S('<path d="M3 6.5 12 3l9 3.5v11L12 21l-9-3.5Z"/><path d="M12 3v18M3 6.5l9 4 9-4M8 12.5v4M16 12.5v4"/>'),
  cube:    S('<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="M3 8l9 5 9-5M12 13v8"/><path d="M7.5 5.5 16.5 10.7"/>'),
  play:    S('<circle cx="12" cy="12" r="9.5"/><path d="M10 8.5v7l6-3.5Z"/>'),
  // כדור ולא קובייה: ‎cube‎ שייך לסיור החיצוני, וזה סיור שמסתובבים בתוכו
  pano:    S('<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.2" ry="9.5"/><path d="M2.5 12h19"/>'),
  soundOff:S('<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="m16.5 9.5 5 5M21.5 9.5l-5 5"/>'),
  soundOn: S('<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.5 8.8a4.5 4.5 0 0 1 0 6.4M18.6 5.7a9 9 0 0 1 0 12.6"/>'),
  key:     S('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 8-8M17 6l2 2M14.5 8.5l2 2"/>'),
  window:  S('<rect x="3" y="3" width="18" height="18" rx="0"/><path d="M12 3v18M3 12h18"/>'),
  image:   S('<rect x="3" y="3" width="18" height="18" rx="0"/><circle cx="8.5" cy="9" r="1.8"/><path d="m21 15-5-5L5 21"/>'),
  trend:   S('<path d="M22 7 13.5 15.5l-4-4L2 19"/><path d="M16 7h6v6"/>'),
  call:    S('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.5 2.1L8.1 9.6a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.7 2Z"/>'),
};

/* תוויות המאפיינים — עותק של הרשימות ב-crm.html וב-index.html. שלושת הקבצים
   סטטיים ובלי מודול משותף, ולכן הסנכרון ידני (כמו שכבר מתועד שם).          */
/* ‏has_photo ו-tour_3d הוסרו מהאוצר: הראשון מעולם לא הוצג כאן (תמונות רואים
   בגלריה), והשני היה הצהרה שהכתובת ב-‎tour_3d_url‎ כבר אומרת טוב ממנה. קוד
   בלי תווית פשוט לא מצטרף לרשימת היתרונות, ולכן נכסים ישנים שהדגל עוד יושב
   עליהם לא יציגו שורה מיותרת.                                              */
const FEATURE_LABELS = {
  moshav_kibbutz_only:'במושב/קיבוץ', price_dropped:'המחיר ירד לאחרונה',
  parking:'חניה', elevator:'מעלית', balcony:'מרפסת', sun_balcony:'מרפסת שמש', ac:'מיזוג', bars:'סורגים',
  accessible:'גישה לנכים', renovated_feature:'משופצת', furnished:'מרוהטת', mamad:'ממ״ד', exclusive:'בבלעדיות',
  building_shelter:'מקלט בבניין', mamak:'ממ״ק', storage:'מחסן', high_ceiling:'תקרה גבוהה', cameras:'מצלמות',
  kitchenette:'מטבחון', alarm:'אזעקה', meeting_room:'חדר ישיבות', loading_ramp:'רמפת העמסה',
  comms:'תקשורת', cold_room:'חדר קירור', ev_charger:'עמדת טעינה לרכב חשמלי',
};
/* אייקון לכל מאפיין — מה שאין לו אייקון ייעודי מקבל וי, כדי שרשימת היתרונות
   תישאר קו אחד ולא תערבב אייקונים לחלק מהשורות ונקודות לשאר. */
const FEATURE_ICONS = {
  parking:'car', elevator:'elevator', balcony:'balcony', sun_balcony:'sun', ac:'snow', bars:'window',
  accessible:'access', renovated_feature:'sparkle', furnished:'sofa', mamad:'shield', mamak:'shield',
  building_shelter:'shield', storage:'box', high_ceiling:'arrowUp', cameras:'camera', kitchenette:'utensils',
  alarm:'bell', meeting_room:'users', loading_ramp:'truck', comms:'wifi', cold_room:'thermo', ev_charger:'plug',
  exclusive:'star', price_dropped:'trend', moshav_kibbutz_only:'pin',
};
const CONDITION_LABELS = {
  new_from_contractor:'חדש מקבלן', new:'חדש', renovated:'משופץ',
  maintained:'שמור', needs_renovation:'דרוש שיפוץ',
};
// אותם ערכים של בורר "סטטוס הפרויקט" בטופס הנכס ב-crm.html
const PROJECT_STATUS_LABELS = {
  planning:'תכנון ראשוני', permit_requested:'הוגשה בקשה להיתר',
  permit_issued:'ניתן היתר בנייה', construction_complete:'הבנייה הסתיימה',
};
/* מצב הנכס מוצג גם כיתרון מאויר — "חדש מקבלן" הוא טיעון מכירה, לא שורה
   בטבלה. רק המצבים החיוביים; "דרוש שיפוץ" נשאר בטבלת הפרטים בלבד. */
const CONDITION_HIGHLIGHTS = {
  new_from_contractor:{ icon:'key',     label:'חדש מקבלן' },
  new:                {  icon:'sparkle', label:'נכס חדש' },
  renovated:          {  icon:'sparkle', label:'משופץ' },
  maintained:         {  icon:'check',   label:'במצב שמור' },
};

function showToast(msg){
  const t = document.getElementById('toast');
  // טוסט חדש באמצע יציאה מבטל אותה: הטוסט נשאר על המסך ומקבל את הנוסח החדש. הורדת is-leaving
  // מחליפה את האנימציה בכניסה (dsRiseIn) והייתה מנגנת אותה מחדש מאפס, ולכן animation:none עד היציאה הבאה
  if (t.classList.contains('is-leaving')) t.style.animation = 'none';
  clearTimeout(t._leaveT); t.classList.remove('is-leaving');
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(showToast._t);
  showToast._t = setTimeout(()=>{
    t.style.animation = '';
    t.classList.add('is-leaving');
    t._leaveT = setTimeout(()=>{ t.classList.remove('is-leaving'); t.style.display='none'; }, 200);
  }, 3500);
}

/* מחיר מסחרי נמסר כמעט תמיד לפני מע"מ, ולכן "+ מע״מ" מוצג ליד המחיר
   אלא אם הסוכן/ת סימן/ה במפורש שהמחיר כולל (‏price_includes_vat = true).
   אותו כלל ב-property-card.js, property.js, home.js ו-open-house.html. */
function vatSuffix(p){
  return p.category === 'commercial' && p.price_includes_vat !== true ? ' + מע״מ' : '';
}
/* יחידת המחיר (‏price_unit, docs/price-unit.md): 'sqm' הוא מחיר למ״ר - בהשכרה
   למ״ר לחודש. ריק = לפי סוג העסקה, כמו שהיה: השכרה לחודש, מכירה סה״כ.
   אותו כלל ב-property-card.js, property.js, home.js, crm.js, open-house.html,
   instagram.html, showcase.js, og-tags.ts ו-marketing-copy.ts. */
function priceUnitOf(p){
  return p.price_unit || (p.deal_type === 'rent' ? 'month' : 'total');
}
// ‏מחיר למ״ר כפי שהוא מוצג בגלולות: המחיר עצמו כשהוא כבר למ״ר, אחרת price_per_sqm.
function ppsqmOf(p){
  return p.price_unit === 'sqm' ? Number(p.price) : Number(p.price_per_sqm);
}
function priceLabel(p){
  const unit = priceUnitOf(p);
  const per = unit === 'sqm' ? (p.deal_type === 'rent' ? ' למ״ר לחודש' : ' למ״ר') : unit === 'month' ? '/חוד׳' : '';
  return '₪' + Number(p.price).toLocaleString('he-IL') + per + vatSuffix(p);
}
/* המחיר בתצוגה הגדולה: מספר גדול + סיומת קטנה, כדי שהעין תתפוס קודם את
   הסכום ורק אחריו את "לחודש". */
function priceParts(p){
  const num = Number(p.price).toLocaleString('he-IL') + ' ₪';
  const unit = priceUnitOf(p);
  const per = unit === 'sqm' ? (p.deal_type === 'rent' ? ' למ״ר / חודש' : ' למ״ר') : unit === 'month' ? ' / חודש' : '';
  return { num, suffix: per + vatSuffix(p) };
}
function priceFlat(p){
  const parts = priceParts(p);
  return parts.num + parts.suffix;
}

/* התמונה הראשית של נכס היא images[0]; נכס בלי תמונות מקבל ממלא מקום עם לוגו
   המשרד שהנכס שייך אליו והבטחה שהתמונות בדרך — בדיוק כמו ב-index.html. */
/* תמונת כרטיס מוקטנת (‏docs/image-sizes.md). התמונות נשמרות בגודל מלא (עד
   כמה MB), ובטלפון דף התוצאות הוריד כ-25MB. ‏render/image של Supabase מקטין
   לרוחב הכרטיס ומגיש WebP לדפדפן שמקבל אותו - אותה נקודה שתמונת השער בדף
   הנכס כבר עוברת בה (‏heroRenderUrl, למטה). כתובת שאינה מהאחסון שלנו - כמו שהיא. */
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
// שם המשרד והלוגו שלו מגיעים ב-embed‏ agencies(...) על הנכס
function agencyLogoOf(p){ return (p && (p.agency_logo || (p.agencies && p.agencies.logo_url))) || ''; }
function agencyNameOf(p){ return (p && (p.agency_name || (p.agencies && p.agencies.name))) || ''; }

function thumbFallback(p){
  if (p && p.images && p.images[0]) return '';
  // v10 (סבב 4 חלק 3): אווטאר, הסבר וקישור "בקשו תמונות מהמפרסם" - assets/no-photo.js
  if (window.NoPhoto && NoPhoto.on()) return NoPhoto.html(p, {}, 'card');
  const name = agencyNameOf(p);
  const logo = agencyLogoOf(p) || (name ? '' : SITE_LOGO);
  const mark = logo
    ? `<img class="tf-logo" src="${escapeAttr(logo)}" alt="${escapeAttr(name)}" loading="lazy" onerror="this.remove()">`
    : `<span class="tf-logo tf-initial" aria-hidden="true">${escapeHtml(name.trim()[0] || '?')}</span>`;
  return `<div class="thumb-fallback">
      ${mark}
      ${name ? `<span class="tf-agency">${escapeHtml(name)}</span>` : ''}
      <span class="tf-note">${NO_PHOTOS_NOTE}</span>
    </div>`;
}
// הקידום נמכר לחלון של 72 שעות (כמו renderProperty למטה) — אותה בדיקה
// כאן כדי שסרט "מקודם" לא יישאר על כרטיס בקרוסלה אחרי שהחלון נגמר.
const isPromoted = p => !!p.is_promoted && (!p.promoted_until || new Date(p.promoted_until) > new Date());

function getPropertyIdFromUrl(){
  // ‏ה-UUID הראשון בערך: קישור שנדבק אליו טקסט (‏‎<uuid>שוק‎) עדיין נפתח.
  // ה-edge (‏og-tags.ts) כבר מפנה 301 לכתובת הנקייה; זה הגיבוי בדפדפן.
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('id') || '';
  const m = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (!m) return null;
  const id = m[0].toLowerCase();
  if (id !== raw && window.history && history.replaceState){
    params.set('id', id);
    history.replaceState(history.state, '', location.pathname + '?' + params.toString() + location.hash);
  }
  return id;
}

/* ---------- Lightweight view logging (module 4 §2.5) — fire and forget, never blocks rendering ---------- */
function logPropertyView(propertyId){
  try{
    if (!window.supabase) return;
    let sessionId = sessionStorage.getItem('shuknadlan_session_id');
    if (!sessionId){
      sessionId = 'sess_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem('shuknadlan_session_id', sessionId);
    }
    const sb = sbClient();
    sb.from('property_views').insert({ property_id: propertyId, visitor_session_id: sessionId })
      .then(({ error }) => { if (error) console.warn('view logging failed:', error); });
  } catch(e){ console.warn('view logging failed:', e); }
}

let currentProperty = null;

/* ‏הבלוק אינו ב-HTML של הצלחה, כדי שלא יהיו שני H1. נוצר רק כשצריך,
   ופסקה ולא כותרת: ה-H1 היחיד נשאר #propTitle. אם ה-edge כבר שתל אותו
   (‏404), משתמשים בו. */
function showNotFound(){
  document.getElementById('loadingState').style.display = 'none';
  let box = document.getElementById('notFoundState');
  if (!box){
    box = document.createElement('div');
    box.id = 'notFoundState';
    box.className = 'wrap';
    box.innerHTML =
      '<p class="prop-missing" style="font-size:1.3rem;font-weight:700">הנכס לא נמצא</p>' +
      '<p style="color:var(--ink-soft)">ייתכן שהמודעה הוסרה או שהקישור שגוי.</p>' +
      '<a href="/" class="btn btn-gold" style="margin-top:16px">חזרה לדף הבית</a>';
    document.getElementById('loadingState').insertAdjacentElement('afterend', box);
  }
  box.style.display = 'block';
}

async function loadProperty(){
  const id = getPropertyIdFromUrl();
  if (!id){
    showNotFound();
    return;
  }
  try{
    if (!window.supabase) throw new Error('supabase-js לא נטען');
    const sb = sbClient();
    const { data, error } = await sb
      .from('properties')
      .select('*, agencies!properties_agency_id_fkey(name, slug, logo_url, colors, cover_url), neighborhoods(name,is_planned)')
      .eq('id', id)
      .eq('status', 'active')
      .single();
    if (error || !data) throw error || new Error('not found');
    // הסיור נשאל במקביל לסוכן/ת: נכס עם הפתיח המלא מקבל את דף התצוגה (mountLux), וההחלטה חייבת
    // לקדום לרינדור, אחרת הדף מצויר פעם רגילה ופעם בעיצוב אחר. רוב הנכסים אינם שואלים בכלל
    const tourP = data.has_virtual_tour ? fetchTourRow(sb, data.id) : null;
    const luxCandidate = !!tourP && data.condition === 'new_from_contractor';

    // agent_id -> agency_members_public בשאילתה נפרדת, מאותה סיבה שכבר תועדה
    // ב-index.html: embed חוצה-שם (properties -> agency_members_public) לא מובטח.
    // ‏photo_url ו-license_number מזינים את כרטיס ההמרה: פנים ורישיון הופכים
    // טופס אנונימי לפנייה לאדם ספציפי.
    if (data.agent_id){
      // license_verified: התג "✓ רישיון מאומת". אם העמודה עוד לא במסד - חוזרים לשאילתה הישנה.
      const agentCols = 'id, display_name, slug, phone_e164, photo_url, photo_position, cover_url, license_number, has_ethics_badge, years_experience, specialties, service_area';
      let agentRes = await sb.from('agency_members_public').select(agentCols + ', license_verified').eq('id', data.agent_id).maybeSingle();
      if (agentRes.error && /license_verified/.test(String(agentRes.error.message || ''))) agentRes = await sb.from('agency_members_public').select(agentCols).eq('id', data.agent_id).maybeSingle();
      const agentRow = agentRes.data;
      data.agency_members = agentRow || null;
    }

    currentProperty = data;
    // דף התצוגה: דירה חדשה מקבלן עם הפתיח המלא (החלטת תומר, 11.12.2026). רק נכס כזה מחכה לסיור,
    // ועד שנייה וחצי: סיור איטי לא מעכב את הדף, והוא פשוט מוצג בפריסה הרגילה
    const tourRow = luxCandidate ? await Promise.race([tourP, new Promise(res => setTimeout(()=> res(undefined), 1500))]) : null;
    const luxIntro = tourRow ? safeTourIntro(tourRow.intro) : null;
    if (luxIntro) document.body.classList.add('lux');
    initSave(data.id);
    if (window.NoPhoto && NoPhoto.on()) NoPhoto.useClient(sb);
    renderProperty(data);
    if (luxIntro){ try{ mountLux(data, luxIntro, tourRow); }catch(e){ console.warn('דף התצוגה:', e); } }
    // ‏og-tags הסתיר את הגלריה עד ההחלטה (lux-wait): עכשיו היא ידועה, בשני הכיוונים
    document.body.classList.remove('lux-wait');
    // ‏#contact&ask=photos - "בקשו תמונות" מאריח של נכס בלי תמונות (v10): הטופס, עם ההודעה המלאה
    if (window.NoPhoto && NoPhoto.on() && /ask=photos/.test(location.hash)) openInquiry(true);
    logPropertyView(id);
    /* ‏property_views במסד סופר צפיות לצורך הדוחות של המשרד; זה אותו רגע,
       ל-GA4, עם הפילוח שהמסד לא נותן — מאיזה קמפיין או חיפוש הגיעה הצפייה. */
    if (window.shukTrack) shukTrack('view_item', {
      item_name: data.title || '',
      item_category: data.property_type || '',
      deal_type: data.deal_type || '',
      city: data.city || '',
      value: Number(data.price) || 0,
      currency: 'ILS',
    });
    // לא חוסם את רינדור הנכס: הקרוסלה נטענת ומתמלאת ברקע, ותופיע ברגע
    // שהיא מוכנה.
    loadAndRenderSimilar(data);
    // גם ההדמיות נטענות ברקע: הן דורשות קריאת RPC נוספת ואין סיבה שהן
    // יעכבו את רינדור הנכס עצמו.
    //
    // קרקע לא מקבלת הדמיה. מידע תכנוני עולה לכל נכס (מ-22.10.2026 גם לדירות:
    // התוכניות החלות והודעות 77-78 נוגעות לקונה דירה בדיוק כמו לקונה מגרש,
    // docs/land-planning.md), והסקציה נעלמת מעצמה כשאין מה להציג.
    loadPlanningInfo(data);
    // סיור תלת-ממדי של הנכס (docs/plan-3d-tour.md): נכס שיש לו סיור מפורסם מקבל אותו במקום ההדמיות,
    // גם בתיבה וגם בשלט שעל התמונה. loadVisualizations ממתינה לתשובה, אחרי הקריאה שלה עצמה, ולכן אין עיכוב.
    if (!isLandProperty(data)) loadVisualizations(data, loadTour3d(data));
    // הסיור 360° נטען ברקע גם הוא, ורק לנכס שהדגל שלו דולק — כך שרוב
    // הנכסים אינם משלמים אפילו על השאילתה
    if (tourP) loadVirtualTour(data, tourP);
  } catch(e){
    console.warn('טעינת נכס נכשלה:', e);
    document.body.classList.remove('lux-wait');
    showNotFound();
  }
}

/* ---------- גלריית Bento + לייטבוקס ----------
   מוצגות עד שלוש תמונות: ראשית ושתי משנה. יש יותר — התמונה השלישית מקבלת
   שכבת "+N" ופותחת את הלייטבוקס בתמונה הרביעית. רוב המודעות במערכת הן בעלות
   תמונה אחת או שתיים, ולכן ה-data-count קובע את פריסת הרשת: תמונה בודדת
   פורשת לרוחב מלא במקום להשאיר עמודה ריקה.                                 */
let galleryImages = [];
// הווידאו שתפס את תמונת השער, כשיש כזה. גם ‎renderVideoPanel‎ מסתכל עליו,
// כדי ששני הנגנים של אותו סרטון לא ישמיעו קול בו-זמנית.
let heroVideoEl = null;

/* ---------- מתי הסרטון תופס את תמונת השער ----------
   רק קובץ מדיה שלנו. ‏iframe של יוטיוב בתא הראשי היה גורר לשם נגן של צד
   שלישי — עם הפקדים, הלוגו והמלצות ההמשך שלו — בדיוק למקום שבו יושבים
   המחיר והתגיות, ובלי דרך להשתיק או לעצור אותו משם.

   ושלושה מצבים שבהם הוא מוותר על המקום וחוזר להיות תמונה. סרטון הנכס שוקל
   עד 50MB, ואת החשבון על ההורדה הזו משלם מי שגולל לעמוד ולא מי שבנה אותו:

     • ‏prefers-reduced-motion — בקשה מפורשת של המשתמש/ת לוותר על תנועה.
     • ‏Save-Data — הצהרה מפורשת "אני על חבילה מדודה".
     • חיבור 2G — שם הסרטון לא באמת יתחיל לנגן, הוא רק יחנוק את שאר העמוד.

   בכל שלושת המקרים לא נעלם כלום: התמונה הראשית חוזרת למקומה, והסרטון
   נשאר בנגן המלא שבהמשך העמוד עם הכפתור שמוביל אליו.

   כשהסרטון כן תופס את השער, התמונה (הפוסטר) היא מה שנצבע ראשון. הכתובת
   של הקובץ לא נכנסת ל-src לפני לחיצה או לפני שהדף סיים להיטען והדפדפן
   פנוי, ו-preload=none כדי שהקובץ (עד 50MB) לא יתחרה בתמונה. ניגון רק
   בלחיצה, לא בזמן הציור.                                                    */
/* וידאו שמתנגן מעצמו: לא ב-reduced-motion, לא ב-Save-Data ולא ב-2G (גם פתיח הסיור) */
function autoVideoOk(){
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const conn = navigator.connection;
  return !(conn && (conn.saveData || /^(slow-)?2g$/.test(conn.effectiveType || '')));
}
function heroVideoSource(p){
  const embed = videoEmbed(p.video_url);
  if (!embed || embed.type !== 'video') return null;
  return autoVideoOk() ? embed.src : null;
}

/* ילד לפי מחלקה. בלי querySelector של מחלקה, כי בדיקת הסרטון מחקה
   DOM שמכיר רק img[data-lcp]. */
function elWithClass(parent, cls){
  const kids = parent && parent.children || [];
  for (let i = 0; i < kids.length; i++){
    if (kids[i].classList && kids[i].classList.contains(cls)) return kids[i];
  }
  return null;
}

/* אותה נוסחה כמו heroImg ב-og-tags.ts (ListingMedia.renderUrl). src של
   השער ו-preload הם רוחב 800. סטייה מוחקת את צומת ה-SSR והדפדפן מוריד
   את הקובץ פעמיים. כתובת שאינה מהאחסון נשארת כמו שהיא. */
function heroRenderUrl(url, w){
  var out = (typeof ListingMedia !== 'undefined') ? ListingMedia.renderUrl(url, w) : '';
  return out && out.indexOf('/storage/v1/render/image/') >= 0 ? out : '';
}
function posterForHero(url){
  return heroRenderUrl(url, 800) || url || '';
}
function isPlaceholderHero(img){
  if (!img || !img.getAttribute) return false;
  const src = img.getAttribute('src') || '';
  return src === HERO_PLACEHOLDER;
}
/* tagName הוא ה-DOM בדפדפן ("VIDEO"). nodeName אותו דבר.
   tag קיים רק ב-mock של הבדיקה, שאין לו tagName, ו-querySelector
   שם מזהה רק img[data-lcp]. */
function hasChildTag(parent, tag){
  const kids = parent && parent.children || [];
  const want = String(tag || '').toUpperCase();
  for (let i = 0; i < kids.length; i++){
    const el = kids[i];
    const name = (el && (el.tagName || el.nodeName || el.tag)) || '';
    if (String(name).toUpperCase() === want) return true;
  }
  return false;
}
function heroSrcset(url){
  if (typeof ListingMedia === 'undefined') return '';
  return ListingMedia.srcset(url, ListingMedia.HERO_WIDTHS);
}
function heroImgExtra(original){
  var set = heroSrcset(original);
  if (!set) return '';
  return ' srcset="' + escapeAttr(set) + '" sizes="(min-width:640px) 640px, 100vw"'
    + ' data-full="' + escapeAttr(original) + '"'
    + ' onerror="this.onerror=null;this.removeAttribute(\'srcset\');this.src=this.getAttribute(\'data-full\')"';
}
function paintHeroImg(img, original){
  img.src = posterForHero(original);
  var set = heroSrcset(original);
  if (!set) return;
  img.setAttribute('srcset', set);
  img.setAttribute('sizes', '(min-width:640px) 640px, 100vw');
  img.setAttribute('data-full', original);
  img.setAttribute('onerror', "this.onerror=null;this.removeAttribute('srcset');this.src=this.getAttribute('data-full')");
}

/* הווידאו בלי src. תמונת data-lcp שכבר ב-HTML נשארת אותו צומת, כדי
   שה-LCP לא יתחיל מחדש אחרי שה-JS בונה את הגלריה. */
function attachHeroVideo(main, videoSrc, poster){
  if (document.body?.classList?.contains('lux')) return;   // דף התצוגה: הגלריה מוסתרת, ואין טעם להוריד סרטון שלא נראה
  main.classList.add('bento-video');
  const v = document.createElement('video');
  v.preload = 'none';
  v.autoplay = false;
  v.muted = true;
  // סרטון לרוחב של המערכת מתנגן פעם אחת, מושתק ומעצמו (setupHeroSound), ובזמן הניגון התגיות
  // של הדף יורדות ממנו (‏vid-on). בסופו הן חוזרות, ולכן אין לולאה: לולאה הייתה מסתירה אותן לתמיד.
  const wide = isWideVideo(videoSrc);
  if (wide) main.classList.add('is-wide');
  // בטלפון ובטאבלט: הגרסה הקלה (‏…-m.mp4, ‏720p, כעשירית מהגודל), כי הסרטון יורד בלי לחיצה.
  // סרטון שהופק לפני שהיא נוספה אין לו אחת: השגיאה מחזירה למלאה וממשיכה לנגן.
  const light = wide && matchMedia('(max-width: 1024px)').matches ? lightVideoSrc(videoSrc) : '';
  v.dataset.pendingSrc = light || videoSrc;
  if (light) v.dataset.fullSrc = videoSrc;   // setupHeroSound חוזר אליה כשהקלה חסרה
  v.loop = !wide;
  v.playsInline = true;
  v.setAttribute('aria-label', 'סרטון הנכס');
  v.style.visibility = 'hidden';
  let img = main.querySelector && main.querySelector('img[data-lcp]');
  if (!img){
    const kids = main.children || [];
    for (let i = 0; i < kids.length; i++){
      if (kids[i].dataset && kids[i].dataset.lcp){ img = kids[i]; break; }
    }
  }
  if (!img && poster){
    img = document.createElement('img');
    img.className = 'bento-video-bg';
    img.dataset.lcp = '1';
    paintHeroImg(img, poster);
    img.alt = '';
    img.style.filter = 'none';
    img.style.transform = 'none';
    img.setAttribute('fetchpriority', 'high');
    img.setAttribute('aria-hidden', 'true');
    main.appendChild(img);
  }
  main.appendChild(v);
  const portrait = ()=>{
    if (main.classList.contains('is-portrait')) return;
    main.classList.add('is-portrait');
  };
  if (isReelVideo(videoSrc)) portrait();
  v.addEventListener('loadedmetadata', ()=>{ if (v.videoHeight > v.videoWidth) portrait(); });
  if (wide){
    const off = ()=> main.classList.remove('vid-on');
    v.addEventListener('pause', off);
    v.addEventListener('ended', off);
  }
  v.addEventListener('playing', ()=>{
    if (wide) main.classList.add('vid-on');
    /* פריים אמיתי: הווידאו מכסה את הפלייסהולדר. ה-img נשאר ב-DOM.
       הסרה שלו לפני הפריים מוסרת את מועמד ה-LCP, והפסקה
       #planningSummary (שנכתבת אחר כך) תופסת את מקומו. */
    v.style.visibility = '';
    const shot = (main.querySelector && main.querySelector('img[data-lcp]')) || img;
    // סרטון שנכנס שלם (רילס או סרטון לרוחב): השער שמאחוריו הופך לרקע מטושטש במקום רצועות.
    if (shot && (main.classList.contains('is-portrait') || wide)){
      shot.classList.add('bento-video-bg');
      shot.style.filter = '';
      shot.style.transform = '';
    }
  });
  heroVideoEl = v;
}

/* ‏alt לתמונת נכס: סוג, חדרים, עסקה ומקום, ואז אינדקס בגלריה. אותו נוסח
   ש-heroPaint ב-og-tags.ts כותב, מ-ListingMedia.alt. בלי כותרת חופשית
   ובלי מה שרואים בתמונה. */
function galleryAlt(p, index){
  const total = galleryImages.length || (p && p.images && p.images.length) || 0;
  if (typeof ListingMedia !== 'undefined') return ListingMedia.alt(p, { index: index, total: total });
  return '';
}

// ‏הקשת תא ממוזער פותחת את הלייטבוקס על התמונה שלו; התא האחרון נושא את מונה "עוד N"
// ופותח את התמונה הראשונה שמעבר לרשת.
function bindThumbClicks(grid, thumbStart, thumbEnd){
  let n = 0;
  const kids = grid.children || [];
  const restBuilt = galleryImages.length - thumbEnd;
  for (let i = 0; i < kids.length; i++){
    if (!kids[i].classList || !kids[i].classList.contains('bento-thumb')) continue;
    const index = thumbStart + n;
    const isLast = index === thumbEnd - 1;
    const opensAt = (isLast && restBuilt > 0) ? thumbEnd : index;
    kids[i].addEventListener('click', ()=> lbOpen(opensAt));
    n++;
  }
}

function renderGallery(p){
  const grid = document.getElementById('bentoGrid');
  heroVideoEl = null;
  galleryImages = Array.isArray(p.images) ? p.images.filter(Boolean) : [];

  // כשהסרטון תופס את התא הראשי, התמונות המשניות מתחילות לרוץ מהראשונה ולא
  // מהשנייה — אחרת תמונת השער הייתה נעלמת מהרשת בלי סיבה.
  const videoSrc = heroVideoSource(p);
  const thumbStart = videoSrc ? 0 : 1;
  const thumbEnd = Math.max(thumbStart, Math.min(galleryImages.length, thumbStart + 2));
  const count = String(1 + thumbEnd - thumbStart);
  const poster = videoSrc ? (p.video_poster_url || galleryImages[0] || '') : (galleryImages[0] || '');
  const heroSrc = posterForHero(poster);
  const kept = grid.querySelector && grid.querySelector('img[data-lcp]');
  /* data-count של סרטון ושל גלריה בלי סרטון מתלכד כשיש לפחות שתי תמונות.
     reduced-motion / Save-Data / 2G מכבים את הסרטון רק בדפדפן, והשרת
     לא יודע את זה. בלי בדיקת המחלקה היינו משאירים את פריסת הסרטון.
     ההשוואה היא לכתובת ה-render, אותה כתובת שה-edge שם ב-src. */
  const mainNow = elWithClass(grid, 'bento-main');
  const paintedVideo = !!(mainNow && mainNow.classList && mainNow.classList.contains('bento-video'));
  const ssr = !!(kept && heroSrc && kept.getAttribute('src') === heroSrc
    && grid.getAttribute('data-count') === count
    && !!videoSrc === paintedVideo);
  /* בלי תמונה ובלי פוסטר ה-edge כבר שם img של הפלייסהולדר. מחיקת
     הרשת הייתה מבקשת את הקובץ רק אחרי שאילתת הנכס. שומרים את הצומת
     רק כשפריסת הסרטון תואמת את מה שהדפדפן ינגן: סרטון בלי פוסטר
     שהשרת צייר כ-bento-video, ו-reduced-motion / Save-Data / 2G
     מכבים אותו, נבנה מחדש כ-bento-empty (לוגו והודעה). HTML ישן
     של bento-empty שאחריו נוסף סרטון גם הוא לא נשמר, אחרת
     attachHeroVideo מוסיף את המחלקה והלוגו נשאר מתחת לסרטון. */
  const keepPlaceholder = !!(kept && isPlaceholderHero(kept) && !heroSrc && !galleryImages.length
    && !!videoSrc === paintedVideo);
  if (keepPlaceholder){
    grid.setAttribute('data-count', count);
    const main = elWithClass(grid, 'bento-main');
    if (videoSrc && main && !hasChildTag(main, 'video')) attachHeroVideo(main, videoSrc, '');
  } else if (!ssr){
    grid.innerHTML = '';
    // נכס בלי תמונות מקבל תא ראשי ברוחב מלא (data-count=1) עם גרדיאנט המותג,
    // כדי שהתגיות המרחפות יישארו במקומן ולא ייפלו על רשת ריקה
    grid.setAttribute('data-count', count);

    // כל תא הוא ‎div‎ עם כפתור פרוש בתוכו ולא ‎button‎ בעצמו, כדי שיוכל לשאת
    // תגיות מרחפות — כפתור בתוך כפתור אינו HTML חוקי.
    const makeCell = (cls, index, opensAt, hero)=>{
      const cell = document.createElement('div');
      cell.className = 'bento-cell ' + cls;
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'cell-open';
      open.setAttribute('aria-label', `תמונה ${index+1} מתוך ${galleryImages.length} - פתיחה בגלריה`);
      const raw = galleryImages[index];
      // פוסטר של סרטון נשאר בלי alt: התא הוא aria-hidden.
      const imgAlt = videoSrc && hero ? '' : galleryAlt(p, index);
      open.innerHTML = hero
        ? `<img data-lcp="1" src="${escapeAttr(posterForHero(raw))}" alt="${escapeAttr(imgAlt)}" width="800" height="500" ${document.body?.classList?.contains('lux') ? 'loading="lazy"' : 'fetchpriority="high"'}${heroImgExtra(raw)}>`
        : (typeof ListingMedia !== 'undefined'
          ? ListingMedia.imgTag(raw, p, {
              index: index, total: galleryImages.length, className: '',
              widths: ListingMedia.CARD_WIDTHS, srcWidth: 800,
              sizes: '(min-width:1024px) 340px, (min-width:640px) 36vw, 46vw', width: 800, height: 500, lazy: true,
            })
          : `<img src="${escapeAttr(cardImgUrl(raw, 800))}" alt="${escapeAttr(imgAlt)}" loading="lazy" width="800" height="500" data-full="${escapeAttr(raw)}" onerror="this.onerror=null;this.src=this.getAttribute('data-full')">`);
      open.addEventListener('click', ()=> lbOpen(opensAt));
      cell.appendChild(open);
      return cell;
    };

    const main = document.createElement('div');
    main.className = 'bento-cell bento-main';
    if (videoSrc){
      // ה-src נשמר בצד. הוא נכנס לאלמנט רק בלחיצה או אחרי הטעינה, ב-setupHeroSound.
      // הפוסטר הוא <img> ולא poster של הווידאו, כדי שהתמונה תהיה מועמדת ה-LCP.
      attachHeroVideo(main, videoSrc, poster);
      grid.appendChild(main);
    } else if (!galleryImages.length && window.NoPhoto && NoPhoto.on()){
      // v10 (סבב 4 חלק 3): התא הראשי מסביר שאין תמונות ומציע לבקש אותן מהמפרסם
      main.classList.add('bento-empty', 'np-host');
      const facts = [p.rooms ? p.rooms + ' חד׳' : '', p.size_sqm ? p.size_sqm + ' מ״ר' : '', p.floor != null && p.floor !== '' ? 'קומה ' + p.floor : ''].filter(Boolean).join(' · ');
      const where = [publicNeighborhoodName(p) || p.sales_area || '', p.city || ''].filter(Boolean).join(', ');
      main.innerHTML = NoPhoto.html(p, { agent: p.agency_members || null, agency: p.agencies || null, private: !p.agent_id && !agencyNameOf(p) }, 'hero', { facts, where, title: p.title || '' });
      main.addEventListener('click', (e)=>{
        const ask = e.target.closest('[data-np-cta]');
        if (!ask) return;
        if (window.shukTrack) shukTrack('photo_request', { property_id: p.id, level: ask.dataset.level || 'c', surface: 'hero' });
        openInquiry(true);
      });
      grid.appendChild(main);
    } else if (!galleryImages.length){
      main.classList.add('bento-empty');
      // לוגו המשרד שהנכס שייך אליו + הודעה שהתמונות בדרך, במקום מלבן צבעוני
      // ריק שנקרא כמו תמונה שבורה
      const name = agencyNameOf(p);
      const logo = agencyLogoOf(p) || (name ? '' : SITE_LOGO);
      main.innerHTML = `<div class="empty-inner">
          ${logo
            ? `<img class="empty-logo" src="${escapeAttr(logo)}" alt="${escapeAttr(name)}" onerror="this.remove()">`
            : `<span class="empty-logo empty-initial" aria-hidden="true">${escapeHtml(name.trim()[0] || '?')}</span>`}
          ${name ? `<div class="empty-agency">${escapeHtml(name)}</div>` : ''}
          <div class="empty-note">${NO_PHOTOS_NOTE}</div>
        </div>`;
      grid.appendChild(main);
    } else {
      grid.appendChild(makeCell('bento-main', 0, 0, true));
    }

    const restBuilt = galleryImages.length - thumbEnd;
    for (let i = thumbStart; i < thumbEnd; i++){
      // התמונה האחרונה שמוצגת נושאת את שאר התמונות: לחיצה עליה פותחת את
      // הלייטבוקס בתמונה הראשונה שלא נראית ברשת.
      const isLast = i === thumbEnd - 1;
      const cell = makeCell('bento-thumb', i, (isLast && restBuilt > 0) ? thumbEnd : i);
      if (isLast) cell.classList.add('carries-count');
      grid.appendChild(cell);
    }
  } else if (videoSrc){
    const main = elWithClass(grid, 'bento-main');
    if (main) attachHeroVideo(main, videoSrc, poster);
    bindThumbClicks(grid, thumbStart, thumbEnd);
  } else {
    const main = elWithClass(grid, 'bento-main');
    // בנכס עם תמונה אחת התא הראשי כולו פותח את הלייטבוקס, וכפתורי הפעולה (הדמיות, סיור, 360) יושבים בתוכו:
    // לחיצה עליהם אינה לחיצה על התמונה. בלי זה כל שלט פתח גם את התמונה מעל מה שהוא אמור להראות
    if (main) main.addEventListener('click', e=>{ if (!e.target.closest('#heroActions')) lbOpen(0); });
    bindThumbClicks(grid, thumbStart, thumbEnd);
  }

  // התגיות המרחפות עוברות לתוך התא הראשי — כך הן תמיד על התמונה הגדולה
  const mainCell = grid.firstElementChild;
  ['heroBadges','heroTools','heroPrice','heroActions'].forEach(id=>{
    const el = document.getElementById(id);
    if (el) mainCell.appendChild(el);
  });

  const rest = galleryImages.length - thumbEnd;
  // מונה התמונות יורד אל התמונה המשנית האחרונה במקום לשבת על הראשית: שם הוא
  // מפנה מקום לתמונה עצמה, והוא ממילא מדבר על כל הגלריה ולא על תמונת השער.
  const countHost = grid.querySelector('.bento-thumb.carries-count');
  const btn = document.getElementById('photoCountBtn');
  if (galleryImages.length > 1 && countHost){
    btn.innerHTML = `${ICON.image}<span>כל התמונות (${galleryImages.length})</span>`;
    btn.addEventListener('click', ()=> lbOpen(rest > 0 ? thumbEnd : 0));
    btn.hidden = false;
    countHost.appendChild(btn);
  } else {
    btn.hidden = true;
  }

  setupHeroSound();
}

/* ---------- מתג הקול של תמונת השער ----------
   הלחיצה הראשונה על התמונה מנגנת מושתק. אחר כך הלחיצה היא מתג הקול, כמו
   קודם. הכפתור מצייר את עצמו מ-‎volumechange‎ ולא מהלחיצה, כדי שגם השתקה
   שנעשתה במקום אחר (התחלת הנגן שבהמשך העמוד) תשתקף בו.

   ה-src לא נקבע כאן בזמן הרינדור. אחרי שהחלון נטען: requestIdleCallback
   (תקרה של 4 שניות), ובלי זה setTimeout של 2 שניות. זה רק מכניס את הכתובת.
   preload=none נשאר, והקובץ יורד כשמנגנים.                              */
function setupHeroSound(){
  const btn = document.getElementById('heroSoundBtn');
  if (!btn) return;
  if (!heroVideoEl){ btn.hidden = true; const fs0 = document.getElementById('heroFullscreenBtn'); if (fs0) fs0.hidden = true; return; }
  const video = heroVideoEl;
  const pending = video.dataset.pendingSrc || '';
  let started = false;
  // inView מתעדכן ב-observer שבסוף. בלי IntersectionObserver אין מי שעוצר מחוץ למסך, ולכן השער נחשב גלוי
  const hasIO = 'IntersectionObserver' in window;
  let inView = false, armed = false;
  const onScreen = ()=> inView || !hasIO;
  // גרסה קלה שחסרה (סרטון שהופק לפניה): עוברים למלאה. ממשיכים לנגן רק אם הניגון התחיל וה-observer
  // היה משאיר אותו רץ (עם קול, או במסך ובלשונית גלויה); אחרת רק ה-src מוחלף וההתחלה הבאה מנגנת
  // את המלאה - 404 שהגיע אחרי שגללו לא מתחיל ניגון מחוץ למסך. (לא video.paused: ב-Chrome הוא
  // כבר true בתוך ה-error.) ה-error נורה לפני הדחייה של play(), ולכן handedOff מעודכן כש-begin
  // תופס אותה. בלי מחווה ניגון עם קול נחסם - ואז מושתק, ואם גם זה נחסם, חוזרים ל"לא התחיל".
  const full = video.dataset.fullSrc || '';
  let handedOff = false;   // ה-error לקח את הניגון לידיו
  if (full){
    video.addEventListener('error', ()=>{
      handedOff = started && (!video.muted || (onScreen() && !document.hidden));
      const at = video.currentTime || 0;   // שגיאת רשת באמצע: ממשיכים מאותו רגע ולא מההתחלה
      video.src = full;
      if (at > 0) video.addEventListener('loadedmetadata', ()=>{ video.currentTime = at; }, { once: true });
      if (!handedOff) return;
      video.play().catch(()=>{
        video.muted = true;
        video.play().catch(()=>{ started = false; paint(); });
      });
    }, { once: true });
  }

  const ensureSrc = ()=>{
    if (pending && !video.getAttribute('src')) video.src = pending;
  };
  const paint = ()=>{
    if (!started){
      btn.innerHTML = ICON.play;
      btn.setAttribute('aria-label', 'ניגון הסרטון');
      btn.setAttribute('aria-pressed', 'false');
      btn.title = 'ניגון';
      return;
    }
    btn.innerHTML = video.muted ? ICON.soundOff : ICON.soundOn;
    btn.setAttribute('aria-label', video.muted ? 'השמעת הקול של הסרטון' : 'השתקת הסרטון');
    btn.setAttribute('aria-pressed', String(!video.muted));
    btn.title = video.muted ? 'השמעת הקול' : 'השתקה';
  };
  // auto: התחלה בלי לחיצה (סרטון לרוחב). אם הדפדפן חוסם אותה (מצב חיסכון באייפון), חוזרים
  // בשקט למצב "לא התחיל", והלחיצה הראשונה מתחילה כרגיל - בלי פקדי נגן מעל פריים ריק.
  const begin = (auto)=>{
    if (started) return;
    ensureSrc();
    started = true;
    video.muted = true;
    video.setAttribute('aria-label', 'סרטון הנכס - מנגן מושתק');
    paint();
    const played = video.play();
    if (!played || !played.catch) return;
    played.catch(()=>{
      if (handedOff) return;   // הגרסה הקלה חסרה, וה-error שלמעלה כבר עבר למלאה
      if (auto === true){ started = false; paint(); return; }
      video.controls = true; video.style.visibility = '';
    });
  };

  const toggle = ()=>{
    ensureSrc();
    started = true;
    video.muted = !video.muted;
    // ביטול השתקה על סרטון שנעצר הוא בקשה לנגן אותו, לא רק להוסיף לו קול
    if (!video.muted){
      if (panelVideoEl) panelVideoEl.pause();
      video.play().catch(()=>{});
    }
    paint();
  };
  // לחיצה ראשונה (כפתור, תמונה או סרטון): ניגון מושתק. אחר כך מתג הקול.
  // הכפתור נשאר כי הקשה על ‎<video>‎ אינה נגישה למקלדת ולקורא מסך.
  const onSurface = ()=>{
    if (document.fullscreenElement === video || document.webkitFullscreenElement === video) return;
    if (!started) begin(); else toggle();
  };
  btn.addEventListener('click', onSurface);
  video.addEventListener('click', onSurface);
  const shot = video.parentElement && video.parentElement.querySelector('img[data-lcp]');
  if (shot) shot.addEventListener('click', onSurface);
  video.addEventListener('volumechange', paint);
  paint();
  btn.hidden = false;

  /* מסך מלא: לחיצה מתחילה את הסרטון עם קול ופותחת אותו במסך מלא, עם פקדי
     הנגן של הדפדפן. אייפון מצלם בנגן שלו (webkitEnterFullscreen). */
  const fsBtn = document.getElementById('heroFullscreenBtn');
  if (fsBtn){
    const reqFs = video.requestFullscreen || video.webkitRequestFullscreen;
    if (reqFs || video.webkitEnterFullscreen){
      fsBtn.innerHTML = ICON.expand;
      // בלי controls דפדפן במסך מלא לא מציג פקדים. מדליקים אותם רק בזמן המסך המלא.
      const isFs = ()=> document.fullscreenElement === video || document.webkitFullscreenElement === video;
      const onFsChange = ()=>{ video.controls = isFs(); };
      document.addEventListener('fullscreenchange', onFsChange);
      document.addEventListener('webkitfullscreenchange', onFsChange);
      const enter = ()=>{
        video.controls = true;
        if (reqFs){
          const r = reqFs.call(video);
          if (r && r.catch) r.catch(()=>{ video.controls = false; });
        } else {
          // iOS: רק אחרי שיש מטא-דאטה, אחרת הקריאה נזרקת
          try { video.webkitEnterFullscreen(); } catch (e) { video.controls = false; }
        }
      };
      fsBtn.addEventListener('click', ()=>{
        ensureSrc();
        started = true;
        video.muted = false;
        if (panelVideoEl) panelVideoEl.pause();
        video.play().catch(()=>{ video.muted = true; video.play().catch(()=>{}); });
        paint();
        if (!reqFs && video.readyState < 1) video.addEventListener('loadedmetadata', enter, { once: true });
        else enter();
      });
      video.addEventListener('webkitendfullscreen', ()=>{ video.controls = false; });
      fsBtn.hidden = false;
    }
  }

  // סרטון לרוחב של המערכת מתחיל מעצמו, מושתק (החלטת תומר, 14.12.2026). heroVideoSource כבר
  // החזיר null ב-reduced-motion, ב-Save-Data וב-2G, ולכן כאן אין סרטון בכלל במקרים האלה.
  // רק כשהשער במסך ובלשונית גלויה: אחרת הקובץ יורד בשביל מי שכבר גלל, וה-observer
  // (שמתעלם עד שהניגון התחיל) לא היה עוצר אותו. אחרת - מתחיל בכניסה הראשונה למסך.
  const autoStart = ()=>{
    if (armed && inView && !document.hidden && isWideVideo(pending)) begin(true);
  };
  /* בלי תמונות ובלי שער, מה שנראה בתא הוא האיור הכללי, והסרטון נקרא כאילו לא עלה (27.12.2026).
     לכן נטען הפריים הראשון בלבד (metadata ו-#t, שבלעדיו אייפון לא מצייר פריים), ועליו סימן ניגון. */
  const showFirstFrame = ()=>{
    if (started || !pending || isWideVideo(pending) || (shot && !isPlaceholderHero(shot))) return;
    const cell = video.parentElement;
    cell.classList.add('vid-cue');
    video.addEventListener('playing', ()=> cell.classList.remove('vid-cue'), { once: true });
    // יש דפדפנים שעוצרים ב-metadata. וידאו בלי פריים שקוף, ולכן אין מה לחכות ל-loadeddata
    video.addEventListener('loadedmetadata', ()=>{ video.style.visibility = ''; }, { once: true });
    video.preload = 'metadata';
    video.src = pending + '#t=0.1';
  };
  const arm = ()=>{ armed = true; showFirstFrame(); ensureSrc(); autoStart(); };
  document.addEventListener('visibilitychange', autoStart);
  const schedule = ()=>{
    if (window.requestIdleCallback) window.requestIdleCallback(arm, { timeout: 4000 });
    else setTimeout(arm, 2000);
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });

  /* סרטון שממשיך לרוץ אחרי שגללו ממנו הוא סוללה וגלישה שנשרפות על משהו
     שאיש לא רואה. רק אחרי שהניגון התחיל, ורק כשהוא מושתק. לפני ההתחלה הוא
     מתחיל מעצמו רק סרטון לרוחב של המערכת (autoStart); כל סרטון אחר מחכה ללחיצה. */
  if (!hasIO) return;
  new IntersectionObserver((entries)=>{
    for (const entry of entries){
      inView = entry.isIntersecting;
      if (!started){ autoStart(); continue; }
      if (!video.muted) continue;
      if (!inView) video.pause();
      else if (!video.ended) video.play().catch(()=>{});
    }
  }, { threshold: 0.15 }).observe(video);
}

/* ---------- סיור וירטואלי וסרטון ----------
   ‏tour_3d_url נשארת כפתור שנפתח בלשונית חדשה: לכל ספק סיור יש נגן משלו,
   ואין דרך אחת להטמיע את כולם.

   ‏video_url לעומתה מגיעה משני מקורות — קובץ שהועלה מה-CRM לדלי
   ‎property-videos‎, או קישור חיצוני שהודבק. את שניהם אפשר לנגן בעמוד עצמו:
   קובץ מדיה מקבל ‎<video>‎, ויוטיוב/וימאו מקבלים iframe אל דומיין הנגן שלהם.
   כתובת שאינה אחד מאלה נשארת כפתור חיצוני — ‏iframe לכתובת שרירותית הוא
   בקשה לצרות. אין כתובת = אין כפתור: כפתור נגן שלא מנגן כלום גרוע מהיעדרו. */
function videoEmbed(raw){
  if (!raw) return null;
  let u;
  try{ u = new URL(raw); } catch(e){ return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '');

  if (host === 'youtu.be'){
    const id = u.pathname.slice(1);
    return id ? { type:'iframe', src:'https://www.youtube.com/embed/' + encodeURIComponent(id) } : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com'){
    const id = u.searchParams.get('v') || u.pathname.match(/\/(?:embed|shorts|v)\/([^/?#]+)/)?.[1];
    return id ? { type:'iframe', src:'https://www.youtube.com/embed/' + encodeURIComponent(id) } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com'){
    const id = u.pathname.match(/(\d+)/)?.[1];
    return id ? { type:'iframe', src:'https://player.vimeo.com/video/' + encodeURIComponent(id) } : null;
  }
  // ‏mov נכלל כי זה מה שאייפון מוסר, ו-CRM מעלה אותו כמו שהוא
  if (/\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(u.pathname)) return { type:'video', src:u.href };
  return null;
}

// הנגן המלא שבהמשך העמוד, כשהוא קובץ מדיה. נשמר כדי לתאם בינו לבין תמונת
// השער: אותו סרטון בשני מקומות בעמוד אחד, ואם שניהם משמיעים קול הצופה שומע
// את אותו סיור פעמיים בהפרש של כמה שניות.
let panelVideoEl = null;

// רילס בתבנית D (1080x1920) - הקבצים שהמערכת שומרת בשם ‎marketing-reel-…‎.
function isReelVideo(src){
  return /\/marketing-reel-[^/?#]*\.mp4(?:[?#]|$)/i.test(String(src || ''));
}
// סרטון לרוחב של המערכת (תבנית HyperFrames, 1920x1080) - ‎marketing-wide-…‎. כמו הרילס, הוא
// נושא בתוך הפריים מחיר, כיתובים ופס סוכן/ת, ולכן נכנס שלם ולא נחתך (docs/property-marketing-video.md).
function isWideVideo(src){
  return /\/marketing-wide-[^/?#]*\.mp4(?:[?#]|$)/i.test(String(src || ''));
}
// הגרסה הקלה של סרטון לרוחב יושבת ליד המלאה (‏reel-producer, ‏reelPaths): ‎…-m.mp4‎.
function lightVideoSrc(src){
  return String(src || '').replace(/\.mp4(?=[?#]|$)/i, '-m.mp4');
}

function renderVideoPanel(embed, poster){
  const frame = document.getElementById('videoFrame');
  frame.innerHTML = embed.type === 'iframe'
    ? `<iframe src="${escapeAttr(embed.src)}" title="סרטון הנכס" loading="lazy" ` +
      `allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen></iframe>`
    : `<video src="${escapeAttr(embed.src)}" controls preload="metadata" playsinline` +
      `${poster ? ` poster="${escapeAttr(poster)}"` : ''}></video>`;
  panelVideoEl = frame.querySelector('video');
  frame.classList.toggle('is-portrait', embed.type === 'video' && isReelVideo(embed.src));
  if (panelVideoEl) panelVideoEl.addEventListener('loadedmetadata', ()=>{
    if (panelVideoEl.videoHeight > panelVideoEl.videoWidth) frame.classList.add('is-portrait');
  });
  // מי שלחץ/ה נגן כאן ביקש/ה לצפות כאן. תמונת השער חוזרת להיות מושתקת,
  // וה-‏IntersectionObserver שלה ממילא יעצור אותה ברגע שיגללו לכאן.
  if (panelVideoEl) panelVideoEl.addEventListener('play', ()=>{
    if (heroVideoEl) heroVideoEl.muted = true;
  });
  document.getElementById('videoSection').hidden = false;
}

function renderMediaButtons(p){
  const link = (id, url, icon, label)=>{
    if (!url) return;
    const el = document.getElementById(id);
    el.href = url;
    el.innerHTML = `${icon}<span>${label}</span>`;
    el.hidden = false;
  };
  link('tourBtn', p.tour_3d_url, ICON.cube, 'סיור וירטואלי');

  const embed = videoEmbed(p.video_url);
  if (!embed){ link('videoBtn', p.video_url, ICON.play, 'סרטון הנכס'); return; }

  /* הסרטון יושב בתמונה הראשית (גם לפני שלחצו לנגן) — נגן שני של אותו קובץ
     בהמשך העמוד היה מוריד אותו פעמיים, וכפתור שמוביל אליו הוא קיצור דרך
     למקום שהצופה כבר נמצא בו. שניהם יורדים.

     הסקציה נשארת בקוד ולא נמחקה, כי היא עדיין המסלול היחיד בכל מקרה
     שבו השער ויתר על הסרטון: יוטיוב ווימאו (שלא נכנסים לשער כ-iframe),
     ‏reduced-motion, ‏Save-Data וחיבור 2G. */
  if (heroVideoEl) return;

  // כשהסרטון מנוגן בעמוד, הכפתור בהירו הוא קיצור דרך אליו ולא יציאה מהעמוד
  renderVideoPanel(embed, p.video_poster_url || null);
  const btn = document.getElementById('videoBtn');
  btn.href = '#videoSection';
  btn.removeAttribute('target');
  btn.removeAttribute('rel');
  btn.innerHTML = `${ICON.play}<span>סרטון הנכס</span>`;
  btn.hidden = false;
  btn.addEventListener('click', (e)=>{
    e.preventDefault();
    document.getElementById('videoSection').scrollIntoView({ behavior:'smooth', block:'start' });
  });
}

/* ---------- הסיור 360° של הנכס ----------
   הסיור העצמאי (‏property_virtual_tours): פנורמות שהסוכן/ת העלה/תה ב-CRM,
   ונקודות מעבר שמחברות ביניהן. הוא מתנגן כאן בעמוד, בניגוד ל-‎tour_3d_url‎
   שנשאר כפתור אל אתר הספק.

   שלוש החלטות:

   **טעינה בלחיצה ולא אוטומטית** (‏autoLoad:false). פנורמה אחת שוקלת 1-3MB,
   ורוב הגולשים לא יגיעו לסקציה הזו בכלל. ‏Pannellum מציגה במקומה תמונת
   רקע (‏preview — התמונה הראשית של הנכס) וכפתור הפעלה, והבייטים יורדים רק
   ממי שביקש/ה. זה גם מה שמונע מהנגן לחטוף את מחוות הגלילה בטלפון לפני
   שהחליטו להיכנס אליו.

   **מה שמגיע מהמסד עובר סינון לפני שהוא מגיע לנגן.** ‏scenes הוא JSON
   שנכתב מהדפדפן של הסוכן/ת, ולכן הוא נתון ולא קוד: כל כתובת פנורמה חייבת
   להיות קובץ בדלי ‎property-tours‎ שלנו (כתובת שרירותית כאן הייתה מטעינה
   תמונה מאתר זר לתוך העמוד), כל מספר חייב להיות בטווח, וכל ‎sceneId‎ של
   נקודת מעבר חייב להצביע על חלל שקיים — אחרת הנגן זורק שגיאה והסיור כולו
   נעצר על מעבר אחד שבור.

   **‏Pannellum נטענת רק כשיש סיור.** הבדיקה הזולה היא ‎has_virtual_tour‎
   שכבר הגיעה עם הנכס; רק אם היא דולקת נשלחת השאילתה, ורק אם חזר ממנה
   חלל תקין אחד נטענת הספרייה מה-CDN.                                      */
const TOUR_PUBLIC_PREFIX = SUPABASE_URL + '/storage/v1/object/public/property-tours/';
const PANNELLUM_CSS_URLS = [
  'https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum.css',
  'https://cdnjs.cloudflare.com/ajax/libs/pannellum/2.5.6/pannellum.min.css',
];
const PANNELLUM_JS_URLS = [
  'https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pannellum/2.5.6/pannellum.min.js',
];

let pannellumPromise = null;
function loadPannellum(){
  if (window.pannellum) return Promise.resolve(window.pannellum);
  if (pannellumPromise) return pannellumPromise;
  pannellumPromise = new Promise((resolve, reject)=>{
    // ה-CSS אינו חוסם: בלעדיו הנגן עדיין מנגן, רק הפקדים שלו עירומים
    (function cssNext(i){
      if (i >= PANNELLUM_CSS_URLS.length) return;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = PANNELLUM_CSS_URLS[i];
      link.onerror = ()=>{ link.remove(); cssNext(i + 1); };
      document.head.appendChild(link);
    })(0);

    (function jsNext(i){
      if (i >= PANNELLUM_JS_URLS.length){
        pannellumPromise = null;
        reject(new Error('pannellum load failed'));
        return;
      }
      const s = document.createElement('script');
      s.src = PANNELLUM_JS_URLS[i];
      s.onload = ()=> window.pannellum ? resolve(window.pannellum) : jsNext(i + 1);
      s.onerror = ()=>{ s.remove(); jsNext(i + 1); };
      document.head.appendChild(s);
    })(0);
  });
  return pannellumPromise;
}

/* פנורמה מורשית: קובץ בדלי ‎property-tours‎ (שהסוכן/ת העלה/תה), או קובץ של חבילת סיורים
   שהופקה מהמודל התלת-ממדי: בדלי תחת ‎pkg/<property_id>/‎ (שם כותב רק service_role).
   docs/virtual-tour-360.md */
function tourPanoFile(url, ext){
  return url.startsWith(TOUR_PUBLIC_PREFIX) &&
    new RegExp('^pkg/[0-9a-f-]{36}/[\\w.-]+\\.' + ext + '$').test(url.slice(TOUR_PUBLIC_PREFIX.length));
}
function tourAssetOk(url){
  return url.startsWith(TOUR_PUBLIC_PREFIX) || tourPanoFile(url, 'jpg');
}
/* כרטיס החדר: שטח (מהמודל), עד ארבעה מאפיינים ושורה שיווקית - שלושתם טקסט בלבד */
function tourSafeInfo(raw){
  if (!raw || typeof raw !== 'object') return null;
  const area = tourSafeNum(raw.area, 1, 500, null);
  const features = Array.isArray(raw.features) ? raw.features.map(f => tourSafeText(f, 30)).filter(Boolean).slice(0, 4) : [];
  const line = tourSafeText(raw.line, 120);
  return (area || features.length || line) ? { area, features, line } : null;
}
function tourSafeText(raw, max){
  return String(raw == null ? '' : raw).replace(/[<>]/g, '').trim().slice(0, max);
}
function tourSafeNum(value, min, max, fallback){
  const n = Number(value);
  return (Number.isFinite(n) && n >= min && n <= max) ? n : fallback;
}

/* מחזירה מערך חללים מסודר ונקי, או מערך ריק כשאין מה להציג. ‎order‎ הוא
   שומר הסדר — ‏jsonb ממיין מפתחות מחדש, ולכן סדר החדרים אינו סדר המפתחות. */
function sanitizeTourScenes(raw){
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const scenes = Object.keys(raw)
    .filter(id => /^[\w-]{1,64}$/.test(id))
    .map((id, i)=>{
      const s = raw[id] || {};
      return {
        id,
        order: Number.isFinite(s.order) ? s.order : i,
        title: tourSafeText(s.title, 60) || 'חלל',
        panorama: String(s.panorama || ''),
        // קריינות היא קובץ אודיו שלנו בלבד, ובלעדיו החלל פשוט שקט
        audio: tourPanoFile(String(s.audio || ''), 'mp3') ? s.audio : '',
        pitch: tourSafeNum(s.pitch, -90, 90, 0),
        yaw:   tourSafeNum(s.yaw, -360, 360, 0),
        hfov:  tourSafeNum(s.hfov, 50, 120, 110),
        hotSpots: Array.isArray(s.hotSpots) ? s.hotSpots.slice(0, 20) : [],
        info: tourSafeInfo(s.info),
      };
    })
    // הגבול היחיד שאינו טכני: פנורמה היא קובץ שהועלה אלינו, ולא כתובת כלשהי
    .filter(s => tourAssetOk(s.panorama))
    .sort((a, b) => a.order - b.order)
    .slice(0, 20);

  const known = new Set(scenes.map(s => s.id));
  scenes.forEach(s=>{
    s.hotSpots = s.hotSpots.map(h => ({
      pitch: tourSafeNum(h && h.pitch, -90, 90, null),
      yaw:   tourSafeNum(h && h.yaw, -360, 360, null),
      targetYaw: tourSafeNum(h && h.targetYaw, -360, 360, null),
      text:  tourSafeText(h && h.text, 60) || 'מעבר',
      sceneId: String((h && h.sceneId) || ''),
    })).filter(h => h.pitch !== null && h.yaw !== null && h.sceneId !== s.id && known.has(h.sceneId));
  });
  return scenes;
}

/* הסיור כפי שנבנה ל-#tourViewer, כדי שהפתיח יפתח חדר בתוך הבמה שלו מאותה הגדרה. null עד שהסיור נטען */
let TOUR_SHARED = null;
/* הפתיח במסך מלא ({ open(sceneId) }), מ-mountTourIntro. דף התצוגה פותח דרכו את הסיור מהתמונה הראשית ומגלריית החדרים */
let TI_FULL = null;

// ‏null כשאין סיור או כשהשאילתה נכשלה: הדף ממשיך בלי הסיור
async function fetchTourRow(sb, propertyId){
  try{
    const { data, error } = await sb
      .from('property_virtual_tours')
      .select('*')   // ‏* ולא רשימה: intro נוסף במיגרציה, והאתר עולה לפניה
      .eq('property_id', propertyId)
      .maybeSingle();
    return error ? null : data;
  }catch(e){ return null; }
}
function safeTourIntro(raw){
  try{ return sanitizeTourIntro(raw); }catch(e){ console.warn('פתיח הסיור:', e); return null; }
}

async function loadVirtualTour(p, rowP){
  if (!window.supabase) return;
  try{
    const data = await rowP;
    if (!data) return;

    const intro = safeTourIntro(data.intro);
    try{ mountTourIntro(intro); }catch(e){ console.warn('פתיח הסיור:', e); }   // תקלה בפתיח לא מפילה את הסיור
    const scenes = sanitizeTourScenes(data.scenes);
    if (!scenes.length) return;

    await loadPannellum();

    const firstScene = scenes.some(s => s.id === data.initial_scene) ? data.initial_scene : scenes[0].id;
    // בדף התצוגה: תמונת החדר עצמו מאחורי כפתור ההפעלה, ולא תמונת המודעה
    const preview = (intro && intro.stills[firstScene]) || (Array.isArray(p.images) ? p.images.filter(Boolean)[0] : null) || null;

    const cfg = {
      default: {
        firstScene,
        autoLoad: false,
        showControls: true,
        sceneFadeDuration: 400,
        // ברירת המחדל של הספרייה אנגלית, והעמוד הזה עברי
        strings: {
          loadButtonLabel: 'לחצו להתחלת הסיור',
          loadingLabel: 'טוען…',
          bylineLabel: '',
          noPanoramaError: 'לא נמצאה תמונת פנורמה',
          fileAccessError: 'לא ניתן לטעון את התמונה',
          malformedURLError: 'כתובת התמונה שגויה',
          genericWebGLError: 'הדפדפן הזה לא תומך בהצגת סיור 360°',
          textureSizeError: 'התמונה גדולה מדי למכשיר הזה',
          unknownError: 'שגיאה בטעינת הסיור',
        },
      },
      scenes: {},
    };

    scenes.forEach(s=>{
      cfg.scenes[s.id] = {
        title: s.title,
        type: 'equirectangular',
        panorama: s.panorama,
        pitch: s.pitch, yaw: s.yaw, hfov: s.hfov,
        hotSpots: s.hotSpots.map(h=>{
          // תגית גלויה עם שם החדר הבא, ולא החץ של הספרייה שהשם שלו מופיע רק במעבר עכבר
          const hs = { pitch:h.pitch, yaw:h.yaw, type:'scene', text:h.text, sceneId:h.sceneId,
                       cssClass:'tour-tag', createTooltipFunc:tourTagTip, createTooltipArgs:h.text };
          if (h.targetYaw !== null) hs.targetYaw = h.targetYaw;
          return hs;
        }),
      };
      // תמונת הרקע שמאחורי כפתור ההפעלה. רק בחלל הפתיחה: זה החלל היחיד
      // שנראה לפני שהסיור התחיל, ובשאר החללים היא הייתה תמונה של חדר אחר.
      if (s.id === firstScene && preview) cfg.scenes[s.id].preview = preview;
    });

    // פנורמה מתיקיית החבילה היא הדמיה מהתוכנית ולא צילום של הנכס, והגולש/ת צריך/ה לדעת את זה
    const rendered = scenes.some(s => tourPanoFile(s.panorama, 'jpg'));
    document.getElementById('tourNote').textContent = (scenes.length > 1
      ? `${scenes.length} חללים · גוררים כדי להסתכל מסביב, ולוחצים על שם החדר כדי לעבור אליו`
      : 'גוררים כדי להסתכל מסביב · אפשר להגדיל למסך מלא') + (rendered ? ' · הדמיה להמחשה בלבד' : '');
    // הסקציה נפתחת **לפני** יצירת הנגן: ‏Pannellum מודדת את המיכל שלה
    // ברגע האתחול, ומיכל שיושב בתוך ‎display:none‎ נמדד 0×0 ולא מתאושש
    // מזה כשהוא נחשף אחר כך.
    document.getElementById('tourSection').hidden = false;
    // התוכנית נשמרת רק עם החדרים שיש להם חלל בסיור, ועם קובץ אחד לפי המסך: הבמה והמפות הקטנות טוענות אותו קובץ
    const plan = intro && intro.plan, planRooms = plan ? plan.rooms.filter(r => cfg.scenes[r.scene]) : [];
    const narrow = !!(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
    const tv = pannellum.viewer('tourViewer', cfg);
    TOUR_SHARED = { cfg, scenes, tv, plan: planRooms.length ? { src: narrow ? plan.imageSm : plan.image, rooms: planRooms } : null };
    wireTourSound(tv, scenes, firstScene);   // לפני האירוע: החדר שהמסך המלא פותח בו צריך את TOUR_NARR
    window.dispatchEvent(new Event('shuk:tourready'));   // הפתיח במסך מלא מחכה לזה כשנפתח לפני שהסיור נטען
    wireTourCard(tv, scenes, firstScene);
    wireTourMinimap(tv, TOUR_SHARED.plan);
    revealTourJumpButton();
  } catch(e){
    console.warn('טעינת הסיור נכשלה:', e);
  }
}

/* פתיח הסיור: intro ב-property_virtual_tours. רק קבצים של חבילה (tourPanoFile), והיעד
   באחוזים מתמונת החזית (x, y לפינה, w, h לגודל), כי התמונה נפרסת באותו יחס 16:9 של הבמה */
function sanitizeTourIntro(raw){
  if (!raw || typeof raw !== 'object') return null;
  const file = (v, ext)=> tourPanoFile(String(v || ''), ext) ? v : '';
  const still = file(raw.still, 'jpg');
  const t = raw.target || {};
  const n = (v, lo)=> (v === null || v === '' || v === undefined) ? null : tourSafeNum(v, lo, 100, null);
  const target = { x: n(t.x, 0), y: n(t.y, 0), w: n(t.w, 1), h: n(t.h, 1) };
  if (!still || Object.values(target).some(v => v === null) || target.x + target.w > 100 || target.y + target.h > 100) return null;
  return {
    still, stillSm: file(raw.still_sm, 'jpg') || still,
    video: file(raw.video, 'mp4'), videoSm: file(raw.video_sm, 'mp4'),
    target, label: tourSafeText(raw.label, 60),
    plan: sanitizeIntroPlan(raw.plan),
    // דף התצוגה: תמונת חדר לכל חלל בגלריה, ומה יש בסביבה (שורה של שם ומרחק)
    stills: Object.fromEntries(Object.entries(raw.stills && typeof raw.stills === 'object' ? raw.stills : {})
      .filter(([k, v]) => /^[\w-]{1,64}$/.test(k) && file(v, 'jpg')).slice(0, 24)),
    nearby: (Array.isArray(raw.nearby) ? raw.nearby : []).slice(0, 8)
      .map(n => ({ t: tourSafeText(n && n.t, 60), d: tourSafeText(n && n.d, 60) })).filter(n => n.t),
  };
}

/* התוכנית מלמעלה: תמונה 16:9 ומצולע רצפה לכל חדר, באחוזים מהתמונה, עם החלל ב-360 שהוא פותח.
   המצולעים נגזרים מאותה מצלמה שצילמה את התמונה, ולכן הם יושבים על הרצפה בדיוק */
function sanitizeIntroPlan(raw){
  if (!raw || typeof raw !== 'object' || !tourPanoFile(String(raw.image || ''), 'jpg')) return null;
  const pt = q => Array.isArray(q) && q.length === 2 ? q.map(v => tourSafeNum(v, -5, 105, null)) : null;
  const rooms = (Array.isArray(raw.rooms) ? raw.rooms : []).slice(0, 60).map(r => ({
    scene: String((r && r.scene) || ''),
    pts: (Array.isArray(r && r.pts) ? r.pts : []).slice(0, 12).map(pt),
  })).filter(r => /^[\w-]{1,64}$/.test(r.scene) && r.pts.length >= 3 && r.pts.every(q => q && q.every(v => v !== null)));
  if (!rooms.length) return null;
  return { image: raw.image, imageSm: tourPanoFile(String(raw.image_sm || ''), 'jpg') ? raw.image_sm : raw.image, rooms };
}

function mountTourIntro(intro){
  const sec = document.getElementById('tourIntro');
  if (!intro || !sec) return;
  const $ = id => document.getElementById(id);
  const stage = $('tiStage'), world = $('tiWorld'), still = $('tiStill'), video = $('tiVideo'), frame = $('tiFrame'), cta = $('tiCta');
  const { x, y, w, h } = intro.target;
  Object.assign(frame.style, { left: x + '%', top: y + '%', width: w + '%', height: h + '%' });
  $('tiLabel').textContent = intro.label || 'הדירה';
  $('tiNextLabel').textContent = intro.label || '';
  const small = !!(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);   // אותו גבול של הפריסה ב-CSS
  const calm = t3Calm();
  const isEnded = ()=> stage.classList.contains('ti-ended'), isZoomed = ()=> sec.classList.contains('ti-zoomed');
  const ended = ()=>{
    if (isEnded()) return;
    stage.classList.add('ti-ended');
    cta.hidden = false;
    video.pause();
    setTimeout(()=>{ video.removeAttribute('src'); video.load(); }, 600);   // אחרי הדעיכה: לא מחזיקים וידאו מפוענח
  };
  const zoom = ()=>{
    if (!isEnded() || isZoomed()) return;
    cta.hidden = true;
    // מרכז היעד עובר למרכז הבמה, והיעד ממלא כמחצית מהרוחב. יעד ליד הקצה לא נמשך עד
    // למרכז, כדי שהתמונה המוגדלת תמשיך לכסות את כל הבמה
    const k = Math.min(4, 50 / w, 60 / h), edge = 50 / k;
    const clamp = v => Math.min(100 - edge, Math.max(edge, v));
    const cx = clamp(x + w / 2), cy = clamp(y + h / 2);
    world.style.transformOrigin = `${cx}% ${cy}%`;
    world.style.setProperty('--k', k);
    world.style.transform = `translate(${50 - cx}%, ${50 - cy}%) scale(${k})`;
    // לפי הסקציה ולא לפי tour3dStart: הכפתור יורד מהדף כשהסיור נטען, והכפתור כאן צריך לחזור גם אחרי זה
    $('tiPlan').hidden = $('tour3dSection').hidden;
    $('ti360').hidden = $('tourSection').hidden;
    $('tiNext').hidden = false;
    requestAnimationFrame(()=> sec.classList.add('ti-zoomed'));
    // התוכנית מחליפה את הבניין כשהזום נגמר. התמונה יורדת כבר עכשיו, כדי שתהיה מוכנה
    if (buildPlan()) planTimer = setTimeout(showPlan, calm ? 0 : 1300);
  };
  const back = ()=>{
    clearTimeout(planTimer);
    closeRoom();
    if (pv){ pv.destroy(); pv = null; $('tiPano').replaceChildren(); }
    sec.classList.remove('ti-zoomed', 'ti-planon');
    $('tiPlanView').hidden = true;
    world.style.transform = '';
    world.style.removeProperty('--k');
    $('tiNext').hidden = true;
    cta.hidden = false;
  };

  /* ---- התוכנית מלמעלה, וחדר ב-360 בתוך הבמה ---- */
  let planTimer = 0, planBuilt = false, pv = null;
  const buildPlan = ()=>{
    if (planBuilt) return true;
    // הסיור נטען אחרי הפתיח, ולכן התוכנית נבדקת בזום ולא בהרכבה
    const plan = TOUR_SHARED && TOUR_SHARED.plan;
    if (!plan) return false;
    planBuilt = true;
    const rooms = plan.rooms, titleOf = id => TOUR_SHARED.cfg.scenes[id].title;
    $('tiPlanImg').src = plan.src;
    // התווית יושבת במרכז המצולע הגדול של החדר. חדר קטן (שירותים, כביסה) מקבל תווית רק במעבר עכבר
    const areaOf = pts => Math.abs(pts.reduce((a, q, i)=>{ const n = pts[(i + 1) % pts.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
    const best = {};
    rooms.forEach(r=>{ const a = areaOf(r.pts); if (!best[r.scene] || a > best[r.scene].a) best[r.scene] = { a, pts: r.pts }; });
    const svg = $('tiPlanSvg'), tags = $('tiPlanTags'), groups = drawPlanRooms(svg, rooms);
    Object.keys(best).forEach(id=>{
      const b = best[id], cx = b.pts.reduce((a, q)=> a + q[0], 0) / b.pts.length, cy = b.pts.reduce((a, q)=> a + q[1], 0) / b.pts.length;
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'ti-room' + (b.a < 60 ? ' ti-room-sm' : b.a < 130 ? ' ti-room-md' : '');   // שטח באחוזים רבועים מהבמה (100x100)
      tag.dataset.scene = id;
      tag.textContent = titleOf(id);
      tag.setAttribute('aria-label', 'כניסה אל ' + titleOf(id) + ' בסיור 360°');
      Object.assign(tag.style, { left: cx + '%', top: cy + '%' });
      tags.appendChild(tag);
    });
    // מעבר עכבר על החדר מדליק גם את התווית, ומעבר על התווית מדליק את החדר
    const hl = (id, on)=>{ groups[id]?.classList.toggle('on', on); tags.querySelector(`[data-scene="${id}"]`)?.classList.toggle('on', on); };
    const sceneAt = e => e.target.closest('[data-scene]')?.dataset.scene;
    [svg, tags].forEach(el=>{
      el.addEventListener('pointerover', e=>{ const id = sceneAt(e); if (id) hl(id, true); });
      el.addEventListener('pointerout', e=>{ const id = sceneAt(e); if (id) hl(id, false); });
      el.addEventListener('click', e=>{ const id = sceneAt(e); if (id){ e.stopPropagation(); openRoom(id); } });
    });
    return true;
  };
  const showPlan = ()=>{
    if (!isZoomed()) return;
    $('tiPlanView').hidden = false;
    requestAnimationFrame(()=> sec.classList.add('ti-planon'));
  };
  // הגדרת הסיור של #tourViewer, עם החדר שנבחר כחלל הפתיחה. נגן נפרד, כדי שהסיור שבהמשך הדף לא יזוז
  const openRoom = id=>{
    if (!TOUR_SHARED || !window.pannellum) return;
    sec.classList.add('ti-inroom');
    $('tiPano').hidden = false;
    $('tiToPlan').hidden = false;
    if (TOUR_NARR) TOUR_NARR.at(id);
    if (pv){ pv.loadScene(id); return; }
    const { cfg, scenes } = TOUR_SHARED;
    // מיכל חדש לכל נגן: wireTourCard מוסיף מאזינים ומחלקות למיכל, ומיכל שנשאר אחרי destroy היה צובר אותם
    const host = document.createElement('div');
    host.className = 'tour-pano';
    host.style.cssText = 'position:absolute;inset:0';
    $('tiPano').replaceChildren(host);
    // ‏Pannellum כותבת על כל hotSpot את ה-div שלו (hs.div) ומוחקת אותו בהחלפת חלל. שני נגנים על אותם
    // אובייקטים מזיזים ומוחקים את התגיות זה של זה, ולכן לנגן הזה עותק משלו של החללים והתגיות
    const ownScenes = Object.fromEntries(Object.entries(cfg.scenes).map(([k, sc]) => [k, { ...sc, hotSpots: (sc.hotSpots || []).map(h => ({ ...h })) }]));
    pv = pannellum.viewer(host, { ...cfg, scenes: ownScenes, default: { ...cfg.default, firstScene: id, autoLoad: true } });
    pv.on('scenechange', sid=> TOUR_NARR && TOUR_NARR.at(sid));
    const card = $('tourCard').cloneNode(true);
    card.removeAttribute('id');
    wireTourCard(pv, scenes, id, card);
    wireTourMinimap(pv, TOUR_SHARED.plan);
  };
  // חזרה לתוכנית רק מסתירה את הנגן, והחדר הבא נטען בו. הוא נהרס ב"חזרה לבניין" (back)
  const closeRoom = ()=>{
    if (TOUR_NARR) TOUR_NARR.stop();
    $('tiPano').hidden = true;
    $('tiToPlan').hidden = true;
    sec.classList.remove('ti-inroom');
  };
  stage.addEventListener('click', e=>{
    if (e.target.closest('.ti-skip')) return;
    if (isEnded()) zoom(); else ended();
  });
  $('tiSkip').addEventListener('click', ended);
  $('tiBack').addEventListener('click', back);
  const goTo = id => $(id).scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  // ‏tour3dStart יורד מהדף אחרי שהסיור נטען, ולכן הלחיצה רק כשהוא עוד שם
  // במסך מלא: הסיור התלת-ממדי נפתח גם הוא במסך מלא, במקום הפתיח
  $('tiPlan').addEventListener('click', ()=>{
    if (isFull()){ exit(true); t3Expand(true, { replace: true }); return; }   // הרשומה של הפתיח הופכת לרשומה של התלת-ממד
    goTo('tour3dSection'); $('tour3dStart')?.click();
  });
  // כשהתוכנית בבמה, הסיור נפתח בה בחלל הראשון; בלעדיה - גלילה לסיור שבהמשך הדף
  // במסך מלא תמיד בבמה: גלילה לסיור שבדף הייתה מתרחשת מאחורי השכבה
  $('ti360').addEventListener('click', ()=> (planBuilt || (isFull() && TOUR_SHARED)) ? openRoom(TOUR_SHARED.cfg.default.firstScene) : goTo('tourSection'));
  $('tiToPlan').addEventListener('click', e=>{ e.stopPropagation(); closeRoom(); });
  video.addEventListener('ended', ended);
  video.addEventListener('error', ended);

  /* ---- מסך מלא: הבמה על כל המסך, בלי המעוף (הוא כבר התנגן בתמונה הראשית), ישר לזום, לתוכנית או לחדר ---- */
  const isFull = ()=> sec.classList.contains('ti-full');
  const planView = $('tiPlanView');
  const fitFull = ()=>{
    const vv = window.visualViewport;
    sec.style.setProperty('--tih', Math.round(vv ? vv.height : window.innerHeight) + 'px');
    sec.style.top = Math.round(vv ? vv.offsetTop : 0) + 'px';
    const W = stage.clientWidth, H = stage.clientHeight;
    const box = (el, k)=> Object.assign(el.style, { inset: 'auto', left: (W - 16 * k) / 2 + 'px', top: (H - 9 * k) / 2 + 'px', width: 16 * k + 'px', height: 9 * k + 'px' });
    box(world, Math.max(W / 16, H / 9));   // הבניין מכסה את המסך, כמו הווידאו (object-fit:cover)
    box(planView, Math.min(W / 16, H / 9)); // התוכנית כולה גלויה
    if (pv && pv.resize) pv.resize();   // הנגן של החדר מודד את המיכל מחדש (בלי resize לחלון: הוא היה קורא לכאן שוב)
  };
  const vvOn = on =>{ const vv = window.visualViewport, m = on ? 'addEventListener' : 'removeEventListener'; (vv || window)[m]('resize', fitFull); if (vv) vv[m]('scroll', fitFull); };
  const enter = sceneId =>{
    if (isFull()) return;
    sec.hidden = false;
    sec.classList.add('ti-full');
    document.body.classList.add('t3-lock');
    if (!still.getAttribute('src')) still.src = small ? intro.stillSm : intro.still;
    fitFull();
    vvOn(true);
    try{ history.pushState({ tiFull: 1 }, ''); }catch(_){}
    // מסך מלא אמיתי היכן שאפשר (אנדרואיד, מחשב). באייפון אין לזה תמיכה, והשכבה הקבועה ממלאת את החלון
    try{ const r = sec.requestFullscreen ? sec.requestFullscreen() : sec.webkitRequestFullscreen && sec.webkitRequestFullscreen(); if (r && r.catch) r.catch(()=>{}); }catch(_){}
    $('tiClose').focus({ preventScroll: true });
    if (TOUR_NARR) TOUR_NARR.unlock();   // עדיין בתוך הלחיצה שפתחה: הקריינות תתנגן כשהחדר ייפתח
    ended();   // מיד, לפני שהסקציה נחשפת: אחרת המשקיפים שלמטה מורידים ומנגנים את המעוף שוב
    // הזום מחכה לסיור כדי שהתוכנית תעלה אחריו. סיור שלא נטען תוך 4 שניות - הזום בלי התוכנית, והתוכנית
    // (והחדר שנבחר) עולים כשהסיור מגיע. כל זה נשמר ב-pending ומבוטל ב-exit
    const run = ()=>{
      if (!isFull()) return;
      if (isZoomed()){ if (buildPlan()) showPlan(); }
      else zoom();
      if (sceneId) openRoom(sceneId);
    };
    if (TOUR_SHARED){ if (sceneId) run(); else pending.timer = setTimeout(run, calm ? 0 : 450); }
    else {
      pending.ready = ()=>{ pending.ready = null; run(); };
      window.addEventListener('shuk:tourready', pending.ready, { once: true });
      pending.timer = setTimeout(()=>{ if (isFull()) zoom(); }, 4000);
    }
  };
  const pending = { ready: null, timer: 0 };
  const fsEl = ()=> document.fullscreenElement || document.webkitFullscreenElement;
  const exit = fromHistory =>{
    if (!isFull()) return;
    clearTimeout(pending.timer);
    if (pending.ready){ window.removeEventListener('shuk:tourready', pending.ready); pending.ready = null; }
    back();
    sec.classList.remove('ti-full');
    document.body.classList.remove('t3-lock');
    vvOn(false);
    ['--tih', 'top'].forEach(k => sec.style.removeProperty(k));
    [world, planView].forEach(el => ['inset', 'left', 'top', 'width', 'height'].forEach(k => el.style.removeProperty(k)));
    if (fsEl()){ try{ const r = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen(); if (r && r.catch) r.catch(()=>{}); }catch(_){} }
    if (!fromHistory && history.state && history.state.tiFull) history.back();
  };
  $('tiClose').addEventListener('click', ()=> exit(false));
  // "אחורה" בטלפון סוגר את הסיור ולא יוצא מהדף. "קדימה" אל הרשומה של סיור שכבר נסגר - חוזרים ממנה
  window.addEventListener('popstate', e=>{
    if (isFull()) exit(true);
    else if (e.state && e.state.tiFull) history.back();
  });
  const onFs = ()=>{ if (!fsEl() && isFull()) exit(false); };
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);
  document.addEventListener('keydown', e=>{ if (e.key === 'Escape' && isFull()) exit(false); });
  TI_FULL = { open: enter };
  document.body.classList.add('ti-ready');   // דף התצוגה מסתיר את הסיור שבעמוד רק כשיש לו דרך אחרת להיפתח

  // הקבצים יורדים רק כשהפתיח מתקרב, והמעוף מתחיל כשרובו גלוי. בלי וידאו, או ב-reduced-motion - ישר לחזית
  const load = ()=>{
    still.src = small ? intro.stillSm : intro.still;
    const src = (small && intro.videoSm) || intro.video;
    // ‏isEnded: במסך מלא המעוף כבר דולג (הוא התנגן בתמונה הראשית), ואין להוריד אותו כשהסקציה נחשפת
    if (!src || isEnded() || !autoVideoOk()){ ended(); return; }
    video.src = src;
  };
  const play = ()=>{
    if (isEnded() || !video.src) return;
    const p = video.play();
    if (p && p.catch) p.catch(ended);   // ניגון אוטומטי שנחסם (חיסכון בסוללה) - החזית במקום
  };
  sec.hidden = false;
  if ('IntersectionObserver' in window){
    const near = new IntersectionObserver(es=>{ if (es.some(e=> e.isIntersecting)){ near.disconnect(); load(); } }, { rootMargin: '500px' });
    near.observe(sec);
    const seen = new IntersectionObserver(es=>{ if (es.some(e=> e.intersectionRatio >= .6)){ seen.disconnect(); play(); } }, { threshold: [.6] });
    seen.observe(sec);
  } else { load(); play(); }
}

function tourSpan(cls, text){
  const b = document.createElement('span');
  if (cls) b.className = cls;
  b.textContent = text;
  return b;
}
function tourTagTip(div, text){ div.appendChild(tourSpan('tour-tag-label', text)); }

/* ---------- דף התצוגה (docs/virtual-tour-360.md, "דף התצוגה") ----------
   נכס עם הפתיח המלא (intro תקין) מקבל body.lux: תמונת הבניין על כל המסך עם הכותרת, המחיר והנתונים,
   סרגל פרקים, גלריית חדרים מהסיור ו"מה יש בסביבה". הכותרת והכתובת עוברות לכאן כצמתים (appendChild),
   ולכן ה-H1 שהשרת מילא (og-tags.ts) וכל קוד שכותב אליהן נשארים כמו שהם */
function mountLux(p, intro, row){
  const $ = id => document.getElementById(id);
  const hero = $('luxHero');
  if (!hero) return;
  // הגופן (Frank Ruhl Libre 500) כבר נטען ב-<head> של הדף
  const go = (id, block = 'start') => $(id)?.scrollIntoView({ behavior: t3Calm() ? 'auto' : 'smooth', block });
  const kv = (v, k)=>{
    const d = document.createElement('div'), b = document.createElement('b'), sp = document.createElement('span');
    b.textContent = v; sp.textContent = k; d.append(b, sp);
    return d;
  };
  // אותו גבול כמו הפריסה של דף התצוגה ב-CSS
  const small = !!(window.matchMedia && window.matchMedia('(max-width: 760px)').matches);
  $('lxBg').src = small ? intro.stillSm : intro.still;
  $('lxBadge').textContent = [p.city, intro.label].filter(Boolean).join(' · ');
  $('lxMain').insertBefore($('propAddress'), $('lxCtas'));
  $('lxMain').insertBefore($('propTitle'), $('propAddress'));
  const pp = priceParts(p);
  $('lxPrice').textContent = pp.num;
  $('lxPriceSub').textContent = pp.suffix.trim() || 'חדש מקבלן';
  const n = v => Number(v).toLocaleString('he-IL');
  const facts = [
    p.rooms && [n(p.rooms), 'חדרים'],
    p.size_sqm && [n(p.size_sqm), 'מ״ר'],
    (p.floor || p.floor === 0) && (p.floor === 0 ? ['קרקע', 'קומה'] : [String(p.floor), 'קומה']),
    p.price_unit !== 'sqm' && p.price_per_sqm && ['₪' + n(p.price_per_sqm), p.deal_type === 'rent' ? 'למ״ר לחודש' : 'למ״ר'],
    p.no_broker_fee && ['ללא', 'דמי תיווך'],
  ].filter(Boolean);
  $('lxFacts').replaceChildren(...facts.map(([v, k])=> kv(v, k)));
  $('lxTour').addEventListener('click', ()=> TI_FULL ? TI_FULL.open() : go('tourSection', 'center'));
  $('lx3d').addEventListener('click', ()=> t3Expand(true));
  // מעוף הרחפן מעל התמונה: פעם אחת, ובסופו התמונה (הפריים האחרון). בלי ניגון אוטומטי (חיסכון בנתונים, reduced-motion) - התמונה לבד
  const vid = $('lxVid'), vsrc = (small && intro.videoSm) || intro.video;
  if (vid && vsrc && autoVideoOk()){
    vid.addEventListener('playing', ()=> vid.classList.add('on'), { once: true });
    const done = ()=>{ vid.classList.remove('on'); setTimeout(()=>{ vid.removeAttribute('src'); vid.load(); }, 700); };
    vid.addEventListener('ended', done);
    vid.addEventListener('error', done);
    // אחרי load: הווידאו אינו מתחרה בתמונה הראשית (LCP), כמו המדיניות של סרטון הנכס
    const start = ()=>{ vid.src = vsrc; const pl = vid.play(); if (pl && pl.catch) pl.catch(done); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
  }
  $('lxVisit').addEventListener('click', ()=> openInquiry(false));
  // השיתוף, הסרטון, הסיור החיצוני וכל התמונות יושבים על הגלריה שמוסתרת כאן, ולכן עוברים לתמונה הראשית כצמתים.
  // הקוד שמדליק אותם (לפעמים מאוחר יותר) כותב אליהם לפי id וממשיך לעבוד
  const photos = $('photoCountBtn');
  if (photos && !photos.hidden) $('heroActions')?.appendChild(photos);
  ['heroTools', 'heroActions'].forEach(id=>{ const el = $(id); if (el) hero.appendChild(el); });
  hero.hidden = false;
  // הסרגל התחתון מחכה עד שהתמונה הראשית יוצאת מהמסך: בה כבר יש מחיר וכפתור תיאום ביקור
  if ('IntersectionObserver' in window){
    new IntersectionObserver(([e])=> document.body.classList.toggle('lx-onhero', e.isIntersecting), { threshold: 0.25 }).observe(hero);
  }

  // גלריית החדרים: תמונה לכל חלל שיש לו אחת, לפי סדר הסיור. לחיצה פותחת את החלל בסיור שבהמשך הדף
  const allScenes = sanitizeTourScenes(row.scenes);
  const scenes = allScenes.filter(sc => intro.stills[sc.id]);
  if (scenes.length >= 3){
    $('lxRoomsTitle').textContent = `${allScenes.length} חללים, כל אחד ב-360°`;
    const shown = scenes.slice(0, 5), grid = $('lxRoomGrid');
    grid.classList.toggle('few', shown.length < 5);
    grid.style.setProperty('--n', shown.length);
    grid.replaceChildren(...shown.map(sc=>{
      const b = document.createElement('button'), img = document.createElement('img'), cap = document.createElement('span');
      b.type = 'button';
      b.className = 'lx-room';
      b.setAttribute('aria-label', 'כניסה אל ' + sc.title + ' בסיור 360°');
      img.src = intro.stills[sc.id];
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      const t = document.createElement('b'), a = document.createElement('small'), tag = document.createElement('i');
      t.textContent = sc.title;
      a.textContent = sc.info && sc.info.area ? 'כ-' + sc.info.area + ' מ״ר' : '';
      tag.textContent = '360°';
      cap.append(t, a);
      b.append(img, cap, tag);
      b.addEventListener('click', ()=>{
        if (TI_FULL){ TI_FULL.open(sc.id); return; }
        go('tourSection', 'center');
        const open = ()=>{
          const tv = TOUR_SHARED.tv;
          if (tv.isLoaded && tv.isLoaded()){ tv.loadScene(sc.id); return; }
          const once = ()=>{ tv.off('load', once); if (tv.getScene() !== sc.id) tv.loadScene(sc.id); };
          tv.on('load', once);
        };
        // בלי הפתיח (intro פגום) ולפני שהסיור נטען: החלל שנבחר נפתח כשהסיור מוכן
        if (TOUR_SHARED) open(); else window.addEventListener('shuk:tourready', open, { once: true });
      });
      return b;
    }));
    $('lxRooms').hidden = false;
  }

  if (intro.nearby.length){
    $('lxNearList').replaceChildren(...intro.nearby.map(x=> kv(x.t, x.d)));
    $('lxNear').hidden = false;
  }

  // סרגל הפרקים: קישור רק לפרק שמוצג כרגע, והפרק שבמסך מסומן
  const nav = $('lxChap'), links = nav.querySelector('.lx-links');
  // שני הסיורים אינם בעמוד (הם נפתחים מהתמונה הראשית, property.html), ולכן הפרק שלהם פותח אותם במסך מלא
  const OPEN = {
    tourSection: ()=> TI_FULL ? TI_FULL.open() : go('tourSection', 'center'),
    tour3dSection: ()=> t3Expand(true),
  };
  const CHAPTERS = [['הדירה', 'descSection'], ['הסיור', 'tourSection'], ['החדרים', 'lxRooms'], ['תלת-ממד', 'tour3dSection'],
                    ['מפה', 'mapSection'], ['הסביבה', 'lxNear'], ['יועץ הנכס', 'inquiryForm'], ['עסקאות', 'dealsSection']];
  /* בסדר של העמוד: המפה לפני "הסביבה", והעסקאות אחרי עמודת הצד (המחשבון) - 13.12.2026, property.html */
  const items = CHAPTERS.map(([label, id])=>{
    const a = document.createElement('a');
    a.href = '#' + id;
    a.textContent = label;
    a.addEventListener('click', e=>{ e.preventDefault(); OPEN[id] ? OPEN[id]() : go(id, id === 'inquiryForm' ? 'center' : 'start'); });
    links.appendChild(a);
    return { a, id };
  });
  // משנים רק כשהערך שונה: השמה של אותו hidden היא מוטציה בעצמה, והמשקיף שלמטה היה רץ בלולאה
  const sync = ()=>{
    items.forEach(({ a, id })=>{ const el = $(id), off = !el || !!el.closest('[hidden]'); if (a.hidden !== off) a.hidden = off; });
    const no3d = $('tour3dSection').hidden;   // כפתור התלת-ממד בתמונה הראשית: רק כשיש דגם
    if ($('lx3d').hidden !== no3d) $('lx3d').hidden = no3d;
  };
  sync();
  // הפרקים נחשפים כשהטעינה שלהם מסתיימת (עסקאות, מפה, תלת-ממד): מסנכרנים על כל שינוי של hidden
  new MutationObserver(sync).observe($('propertyContent') || document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  $('lxChapPrice').textContent = pp.num;
  $('lxChapVisit').addEventListener('click', ()=> openInquiry(false));
  nav.hidden = false;
  if ('IntersectionObserver' in window){
    const io = new IntersectionObserver(es=>{
      es.forEach(e=>{ if (e.isIntersecting) items.forEach(({ a, id })=> a.classList.toggle('on', id === e.target.id)); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    // שני הסיורים קבועים בראש המסך (בלתי נראים), והמשקיף היה מסמן אותם תמיד
    items.forEach(({ id })=>{ const el = $(id); if (el && !OPEN[id]) io.observe(el); });
  }
}

/* כרטיס החדר שעל התמונה: מתחלף עם החלל, ודועך בזמן גרירה כדי לא להסתיר את מה שמסתכלים עליו */
const SVG_NS = 'http://www.w3.org/2000/svg';
/* מצולעי החדרים של intro.plan בתוך svg של 0-100. קבוצה אחת לכל חלל, כי לחדר יכולים להיות כמה מלבנים */
function drawPlanRooms(svg, rooms){
  const groups = {};
  rooms.forEach(r=>{
    let g = groups[r.scene];
    if (!g){ g = groups[r.scene] = document.createElementNS(SVG_NS, 'g'); g.dataset.scene = r.scene; svg.appendChild(g); }
    const poly = document.createElementNS(SVG_NS, 'polygon');
    poly.setAttribute('points', r.pts.map(q => q.join(',')).join(' '));
    g.appendChild(poly);
  });
  return groups;
}

/* מפה קטנה בפינה של הצופה: החדר הנוכחי מסומן, ולחיצה על חדר אחר עוברת אליו. אותה תוכנית של הפתיח,
   חתוכה סביב הדירה. מוסתרת עד שהפנורמה נטענה, כדי שלא תפעיל מעבר חלל לפני שהסיור התחיל */
function wireTourMinimap(viewer, plan){
  if (!plan) return;
  const rooms = plan.rooms;
  const xs = rooms.flatMap(r => r.pts.map(q => q[0])), ys = rooms.flatMap(r => r.pts.map(q => q[1]));
  const x0 = Math.max(0, Math.min(...xs) - 2), x1 = Math.min(100, Math.max(...xs) + 2);
  const y0 = Math.max(0, Math.min(...ys) - 2), y1 = Math.min(100, Math.max(...ys) + 2);
  const bw = x1 - x0, bh = y1 - y0;
  const box = document.createElement('div'), inner = document.createElement('div'), img = document.createElement('img');
  const svg = document.createElementNS(SVG_NS, 'svg');
  box.className = 'tour-mini';
  box.hidden = true;
  box.style.aspectRatio = `${bw * 16} / ${bh * 9}`;
  inner.className = 'tm-inner';
  Object.assign(inner.style, { width: 1e4 / bw + '%', height: 1e4 / bh + '%', left: -x0 * 100 / bw + '%', top: -y0 * 100 / bh + '%' });
  img.src = plan.src;
  img.alt = '';
  img.loading = 'lazy';
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  inner.append(img, svg);
  box.append(inner);
  viewer.getContainer().appendChild(box);
  const groups = drawPlanRooms(svg, rooms);
  const show = id => Object.keys(groups).forEach(k => groups[k].classList.toggle('cur', k === id));
  viewer.on('load', ()=>{ box.hidden = false; show(viewer.getScene()); });
  viewer.on('scenechange', show);
  // גרירה על המפה אינה גרירה של הפנורמה
  ['pointerdown', 'mousedown', 'touchstart', 'wheel'].forEach(t => box.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  svg.addEventListener('click', e=>{
    const id = e.target.closest('[data-scene]')?.dataset.scene;
    if (id && id !== viewer.getScene()) viewer.loadScene(id);
  });
}

function wireTourCard(viewer, scenes, firstScene, card = document.getElementById('tourCard')){
  const infoOf = {};
  scenes.forEach(s=>{ if (s.info) infoOf[s.id] = { title: s.title, ...s.info }; });
  if (!card || !Object.keys(infoOf).length) return;
  /* בתוך מכל הצופה, כדי שיישאר גלוי גם במסך מלא */
  const stage = viewer.getContainer();
  stage.appendChild(card);
  const [title, area, line, chips] = ['.tc-title', '.tc-area', '.tc-line', '.tc-chips'].map(q=> card.querySelector(q));
  const show = id=>{
    const info = infoOf[id];
    card.hidden = !info;
    stage.classList.toggle('tc-on', !!info);
    if (!info) return;
    title.textContent = info.title;
    area.textContent = info.area ? `כ-${info.area.toLocaleString('he-IL', { maximumFractionDigits:1 })} מ״ר` : '';
    line.textContent = info.line || '';
    chips.replaceChildren(...info.features.map(f=> tourSpan('', f)));
  };
  show(firstScene);
  viewer.on('scenechange', show);
  const undim = ()=> card.classList.remove('tc-dim');
  stage.addEventListener('pointerdown', e=>{ if (!e.target.closest('.pnlm-controls-container, .pnlm-hotspot-base, .tour-mini')) card.classList.add('tc-dim'); });
  stage.addEventListener('pointerup', undim);
  stage.addEventListener('pointercancel', undim);
  stage.addEventListener('pointerleave', undim);
}

/* קריינות לחלל: **מושתקת כברירת מחדל** ומתחילה רק בלחיצה על הרמקול (דפדפנים
   חוסמים ניגון אוטומטי, וגולש/ת שלא ביקש/ה קול לא צריך/ה לקבל אותו). הקובץ
   נבנה מראש - קריינות ומוזיקת רקע - והוא יורד רק אחרי הלחיצה הראשונה. בכל
   מעבר חלל הקריינות הקודמת נעצרת והחדשה מתחילה, אם יש לחלל קובץ. */
/* הקריינות: אלמנט אחד לכל הדף, שמשרת גם את הסיור שבדף וגם את החדר במסך המלא (TOUR_NARR).
   ‏at(id) - החלל שעל המסך עכשיו; stop() - אין חלל על המסך. בדף התצוגה (body.lux) היא דלוקה
   כברירת מחדל, ובשאר הדפים מושתקת עד הלחיצה. דפדפן אינו מנגן קול לפני מחווה של הגולש/ת, ולכן
   האלמנט נוצר ונפתח (unlock) בלחיצה - בכפתור, או בלחיצה שפותחת את הסיור במסך מלא. ב-iOS אלמנט
   חדש שמנגן בלי מחווה נחסם, ולכן במעבר חלל רק מחליפים לו מקור */
let TOUR_NARR = null;
function wireTourSound(viewer, scenes, firstScene){
  const btns = [document.getElementById('tourSoundBtn'), document.getElementById('tiSound')].filter(Boolean);
  const audioOf = {};
  scenes.forEach(s=>{ if (s.audio) audioOf[s.id] = s.audio; });
  if (!Object.keys(audioOf).length) return;
  const lux = document.body.classList.contains('lux');
  let el = null, on = lux, cur = null;
  const unlock = ()=>{
    if (el) return;
    el = new Audio();
    // קובץ שקט בתוך המחווה: מכאן האלמנט רשאי לנגן גם כשהחדר נפתח אחרי האנימציה
    el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    el.play().catch(()=>{});
  };
  const play = ()=>{
    if (el) el.pause();
    if (!on || !cur || !audioOf[cur]) return;
    if (!el) el = new Audio();   // בלי מחווה קודמת הניגון נחסם, והכפתור חוזר למושתק
    el.src = audioOf[cur];
    // ‏AbortError הוא רק חלל שהוחלף באמצע הטעינה (גם at כפול: openRoom ו-scenechange) - לא חסימה
    el.play().catch(e=>{ if (e && e.name === 'AbortError') return; on = false; paint(); });
  };
  const paint = ()=> btns.forEach(btn=>{
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.querySelector('i').textContent = on ? '🔊' : '🔇';
  });
  TOUR_NARR = {
    unlock,
    at(id){ if (id === cur && el && !el.paused) return; cur = id; play(); },
    // יציאה מהחדר במסך המלא: בדף רגיל הקריינות חוזרת לסיור שבדף (אותו חלל - לא מתחילה מחדש)
    stop(){
      const back = lux ? null : (viewer.getScene && viewer.getScene()) || null;
      if (back === cur) return;
      cur = back; play();
    },
  };
  btns.forEach(btn=>{
    btn.addEventListener('click', e=>{ e.stopPropagation(); on = !on; unlock(); paint(); play(); });
    btn.hidden = false;
  });
  // הסיור שבדף: החלל שלו נחשב "על המסך" מהטעינה. בדף התצוגה הסקציה מוסתרת, והקריינות שייכת לחדר במסך המלא
  if (!lux){
    cur = firstScene;
    viewer.on('scenechange', id=> TOUR_NARR.at(id));
  }
  window.addEventListener('pagehide', ()=>{ if (el) el.pause(); });
  paint();
  document.getElementById('tourActions').hidden = false;
}

// אותו דפוס של כפתור ההדמיות: הוא רק מוביל לסקציה שכבר קיימת בעמוד
function revealTourJumpButton(){
  const btn = document.getElementById('tour360Btn');
  if (!btn || !btn.hidden) return;
  btn.innerHTML = `${ICON.pano}<span>סיור 360°</span>`;
  btn.addEventListener('click', ()=>{
    const section = document.getElementById('tourSection');
    if (!section || section.hidden) return;
    section.scrollIntoView({ behavior:'smooth', block:'start' });
  });
  btn.hidden = false;
}

/* ---------- קיצור הדרך להדמיות ----------
   שלט על התמונה הראשית ולא הכלי עצמו: כלי שצף על תמונת הנכס מכסה את מה
   שבאו לראות. הכפתור רק מוביל לסקציה, בלחיצה אחת ובלי לחפש אותה.
   נדלק רק אחרי ש-loadVisualizations אישרה שיש מה להראות.

   **הוא אומר מה יקרה, ולא איך קוראים לכלי.** "הדמיית AI לנכס" היה שם של
   פיצ'ר; מי שלא ידע/ה מה זה לא הבין/ה שהלחיצה מראה את *הבית הזה* אחרי
   שיפוץ, ולכן הגיע/ה לווילון רק אם גלל/ה עד אליו. עכשיו הכותרת היא
   ההבטחה, והשורה שמתחתיה אומרת שזו הדמיה, לא צילום.

   ‏**ושתי תמונונות - לפני ואחרי - כשיש.** הן מסבירות בשנייה מה שהטקסט
   מסביר בשורה, והן לקוחות מהנכס עצמו: מקור ותוצאה של אותה הדמיה, באותו
   סגנון שהווילון ייפתח עליו. נכס שעוד אין לו הדמיה מקבל את השלט בלי
   תמונונות - אין תמונה אמיתית להראות, ותמונה של נכס אחר הייתה מטעה. */
/* שתי השורות נקראות כמשפט אחד: "לחצו וראו איך הבית יכול להיראות / בהדמיית
   עיצוב AI לפני ואחרי". "עיצוב" ולא "שיפוץ" גם במכירה - הוא נכון גם להשכרה,
   שבה ההדמיה היא הלבשת בית ולא שיפוץ, ולכן נוסח אחד לשתיהן. */
function vizJumpCopy(){
  // במסחרי ובהשכרה שורה אחת בלבד: המחיר שם ארוך ("/ חודש"), הכרטיס יורד
  // לשורה משלו, וכל מילה נוספת כיסתה עוד רצועה מהתמונה של החנות. הווילון
  // שליד הטקסט כבר מראה מה זה.
  if (!vizState.isPrivate || vizState.staging) return { title:'הדמיית לפני ואחרי', sub:'' };
  return { title:'לחצו וראו איך הבית יכול להיראות', sub:'בהדמיית עיצוב AI לפני ואחרי' };
}

/* זוג לפני/אחרי לתמונונות: מהסגנון שהווילון פתוח עליו, ובו החזית קודם -
   היא מה שרואים בתמונה הראשית, ולכן ההשוואה נקראת בלי הסבר. */
function vizJumpPair(){
  const pools = [vizState.byStyle.get(vizState.current) || []];
  vizState.byStyle.forEach(list=> pools.push(list || []));
  const rank = t => (t === 'exterior' ? 0 : 1);
  for (const list of pools){
    const ok = list.filter(it=> it && it.source_image_url && it.result_url);
    if (ok.length) return ok.slice().sort((a, b)=> rank(a.target) - rank(b.target))[0];
  }
  return null;
}

/* במובייל הכרטיס צר והטקסט נשבר. הזנב שמועבר כאן נשאר בשורה אחת: בכותרת
   המילה האחרונה, ובשורת המשנה "לפני ואחרי" - "לפני" בסוף שורה ו"ואחרי"
   בתחילת הבאה קוראים כשתי מילים נפרדות ולא כצמד. */
function vjKeepTail(text, after, n = 1){
  const words = String(text).split(' ');
  const tail = words.splice(-n).join(' ');
  // ‏"AI" נצמד למילה שלפניו (רווח לא-שביר): שורה שמתחילה ב-"AI" לבד נקראת כשבר
  const head = words.length ? escapeHtml(words.join(' ').replace(/ AI$/, '\u00a0AI')) + ' ' : '';
  return `${head}<span class="vj-nw">${escapeHtml(tail)}${after}</span>`;
}

function renderVizJumpButton(){
  const btn = document.getElementById('vizJumpBtn');
  if (!btn || btn.hidden || btn.dataset.kind === 'tour3d') return;
  const { title, sub } = vizJumpCopy();
  const pair = vizJumpPair();
  const key = pair ? pair.source_image_url + '|' + pair.result_url : '';
  if (btn.dataset.rendered === title + '|' + key) return;
  btn.dataset.rendered = title + '|' + key;
  /* וילון ולא שתי תמונונות זו לצד זו: אותה מסגרת, הצילום מתחת וההדמיה
     מעליו, וידית זהב שעוברת ביניהם הלוך ושוב. זו אותה מחווה כמו הווילון
     שבתיבה עצמה, ולכן הכרטיס מראה בקטן בדיוק את מה שהלחיצה פותחת. */
  /* ‏viz-speed: התמונונות מוקטנות (‏render/image, רוחב 240) - קודם ירדו כאן שני
     קובצי ה-JPEG המלאים (כ-640KB כל אחד) בכל טעינה של נכס עם הדמיה. */
  const thumbs = pair
    ? `<span class="vj-thumbs vj-curtain" aria-hidden="true">
         <img class="vj-before" src="${escapeAttr(cardImgUrl(pair.source_image_url, 240))}" data-full="${escapeAttr(pair.source_image_url)}" onerror="this.onerror=null;this.src=this.getAttribute('data-full')" alt="" loading="lazy" decoding="async">
         <img class="vj-after" src="${escapeAttr(cardImgUrl(pair.result_url, 240))}" data-full="${escapeAttr(pair.result_url)}" onerror="this.onerror=null;this.src=this.getAttribute('data-full')" alt="" loading="lazy" decoding="async">
         <span class="vj-handle"><span class="vj-knob"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6-6 6 6 6M15 6l6 6-6 6"/></svg></span></span>
       </span>`
    : '';
  btn.classList.toggle('has-thumbs', !!pair);
  btn.classList.toggle('vj-one-line', !sub);
  btn.setAttribute('aria-label', sub ? `${title} - ${sub}` : title);
  btn.innerHTML = `
    <span class="vj-text">
      <span class="vj-title">${ICON.sparkle} ${sub ? vjKeepTail(title, '') : `<span class="vj-nw">${escapeHtml(title)}</span>`}</span>
      ${sub ? `<span class="vj-sub">${vjKeepTail(sub, '', 2)}</span>` : ''}
    </span>${thumbs}`;
}

/* רוחב תגית המחיר, אל ‎--price-w‎ על התא הראשי. במובייל הכרטיס יושב לצדה
   באותה שורה ומקבל את שאר הרוחב, ורוחב המחיר תלוי בסכום ובשורת המ"ר. */
/* ‏**וכשהמחיר ארוך מדי - הכרטיס עובר לשורה משלו.** מחיר של שכירות מסחרית
   ("2,966 ₪ / חודש + מע"מ") השאיר לכרטיס פחות מ-120px בטלפון, והכותרת נשברה
   לחמש שורות. כשהמקום שנשאר קטן מהווילון ועוד עמודת טקסט מינימלית, הכרטיס
   מקבל את כל הרוחב (‏.vj-stack), והמחיר עולה מעליו בגובה הכרטיס שנמדד
   (‏--vj-h). עמודת הטקסט המינימלית שונה בין טלפון למחשב, כי הגופן שונה:
   ‏80px הם כותרת בשלוש שורות בטלפון, ו-180px בשתיים במחשב. */
// בשורה אחת (‏.vj-one-line) הכותרת לא נשברת בכלל, ולכן העמודה צריכה את כל רוחבה
const vjTextMin = (btn)=> btn.classList.contains('vj-one-line')
  ? (window.innerWidth >= 640 ? 180 : 130)
  : (window.innerWidth >= 640 ? 180 : 80);
function watchHeroPriceWidth(){
  const price = document.getElementById('heroPrice');
  const btn = document.getElementById('vizJumpBtn');
  const cell = price && price.parentElement;
  if (!cell || !btn || !window.ResizeObserver || price.dataset.watched) return;
  price.dataset.watched = '1';
  const sync = ()=>{
    const pw = price.hidden ? 0 : price.offsetWidth;
    cell.style.setProperty('--price-w', pw + 'px');
    const curtain = btn.querySelector('.vj-curtain');
    const need = (curtain ? curtain.offsetWidth : 0) + vjTextMin(btn) + 30;
    cell.classList.toggle('vj-stack', !!pw && cell.clientWidth - pw - 40 < need);
    cell.style.setProperty('--vj-h', btn.offsetHeight + 'px');
  };
  const ro = new ResizeObserver(sync);
  ro.observe(price); ro.observe(cell); ro.observe(btn);
  sync();
}

function revealVizJumpButton(){
  const btn = document.getElementById('vizJumpBtn');
  if (!btn || !btn.hidden || btn.dataset.kind === 'tour3d') return;
  btn.addEventListener('click', ()=>{
    // ישר לווילון עצמו, לא לראש הסקציה
    const target = document.getElementById('aiShowcase') || document.getElementById('vizSection');
    const section = document.getElementById('vizSection');
    if (!target || !section || section.hidden) return;
    /* ‏preview עונה על השאלה שבשבילה נוספו התמונונות: האם הן מגדילות את
       הלחיצות. ‏item_id מגיע ממילא מ-pageContext() ב-events.js. */
    if (window.shukTrack) shukTrack('viz_jump_click', {
      preview: btn.classList.contains('has-thumbs') ? 'thumbs' : 'text',
      viz_mode: !vizState.isPrivate ? 'commercial' : (vizState.staging ? 'staging' : 'renovation'),
    });
    target.scrollIntoView({ behavior:'smooth', block:'start' });
  });
  btn.hidden = false;
  watchHeroPriceWidth();
  renderVizJumpButton();
}

const lb = document.getElementById('lightbox');
let lbIndex = 0;

/* הגדלה והקטנה של התמונה בלייטבוקס: כפתורים, גלגלת, צביטה, גרירה והקשה כפולה.
   תוכניות דירה ותמונות עם פרטים קטנים לא קריאות בלי זה. */
const lbZ = { s:1, x:0, y:0, MAX:5 };
const lbPtrs = new Map();
let lbPinch = 0;
function lbZoomApply(){
  const img = document.getElementById('lbImage');
  const stage = img.parentElement;
  const maxX = stage.clientWidth * (lbZ.s - 1) / 2;
  const maxY = stage.clientHeight * (lbZ.s - 1) / 2;
  lbZ.x = Math.max(-maxX, Math.min(maxX, lbZ.x));
  lbZ.y = Math.max(-maxY, Math.min(maxY, lbZ.y));
  img.style.transform = lbZ.s === 1 ? '' : `translate(${lbZ.x}px,${lbZ.y}px) scale(${lbZ.s})`;
  img.classList.toggle('zoomed', lbZ.s > 1);
  document.getElementById('lbZoomReset').textContent = Math.round(lbZ.s * 100) + '%';
  if (lbZ.s > 1.4){
    // מעל הרזולוציה של הלייטבוקס עוברים לקובץ המקורי, כדי שהפרטים יישארו חדים
    const raw = img.getAttribute('data-full');
    if (raw && img.src !== raw && img.getAttribute('data-hi') !== '1'){ img.setAttribute('data-hi','1'); img.src = raw; }
  }
}
function lbZoomTo(s, cx, cy){
  const img = document.getElementById('lbImage');
  const r = img.parentElement.getBoundingClientRect();
  const ns = Math.max(1, Math.min(lbZ.MAX, s));
  // שומרים את הנקודה שמתחת לאצבע/סמן במקומה
  const px = (cx == null ? r.left + r.width/2 : cx) - (r.left + r.width/2);
  const py = (cy == null ? r.top + r.height/2 : cy) - (r.top + r.height/2);
  const k = ns / lbZ.s;
  lbZ.x = px - (px - lbZ.x) * k;
  lbZ.y = py - (py - lbZ.y) * k;
  lbZ.s = ns;
  if (ns === 1){ lbZ.x = 0; lbZ.y = 0; }
  lbZoomApply();
}
function lbZoomReset(){ lbZ.s = 1; lbZ.x = 0; lbZ.y = 0; lbZoomApply(); }
(function(){
  const img = document.getElementById('lbImage');
  document.getElementById('lbZoomIn').addEventListener('click', ()=> lbZoomTo(lbZ.s * 1.5));
  document.getElementById('lbZoomOut').addEventListener('click', ()=> lbZoomTo(lbZ.s / 1.5));
  document.getElementById('lbZoomReset').addEventListener('click', lbZoomReset);
  img.addEventListener('wheel', (e)=>{ e.preventDefault(); lbZoomTo(lbZ.s * (e.deltaY < 0 ? 1.2 : 1/1.2), e.clientX, e.clientY); }, { passive:false });
  img.addEventListener('dblclick', (e)=>{ if (lbZ.s > 1) lbZoomReset(); else lbZoomTo(2.5, e.clientX, e.clientY); });
  img.addEventListener('pointerdown', (e)=>{
    img.setPointerCapture(e.pointerId);
    lbPtrs.set(e.pointerId, { x:e.clientX, y:e.clientY });
    if (lbPtrs.size === 2){ const [a,b] = [...lbPtrs.values()]; lbPinch = Math.hypot(a.x-b.x, a.y-b.y); }
    if (lbZ.s > 1) img.classList.add('panning');
  });
  img.addEventListener('pointermove', (e)=>{
    const p = lbPtrs.get(e.pointerId);
    if (!p) return;
    if (lbPtrs.size === 2){
      p.x = e.clientX; p.y = e.clientY;
      const [a,b] = [...lbPtrs.values()];
      const d = Math.hypot(a.x-b.x, a.y-b.y);
      if (lbPinch) lbZoomTo(lbZ.s * d / lbPinch, (a.x+b.x)/2, (a.y+b.y)/2);
      lbPinch = d;
      return;
    }
    if (lbZ.s > 1){
      lbZ.x += e.clientX - p.x; lbZ.y += e.clientY - p.y;
      lbZoomApply();
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = (e)=>{ lbPtrs.delete(e.pointerId); lbPinch = 0; if (!lbPtrs.size) img.classList.remove('panning'); };
  img.addEventListener('pointerup', up);
  img.addEventListener('pointercancel', up);
})();

function lbRender(){
  const img = document.getElementById('lbImage');
  lbZoomReset();
  img.removeAttribute('data-hi');
  const raw = galleryImages[lbIndex] || '';
  let src = raw;
  if (raw && typeof ListingMedia !== 'undefined'){
    const big = ListingMedia.renderUrl(raw, 1600);
    if (big && big.indexOf('/storage/v1/render/image/') >= 0) src = big;
  }
  img.alt = galleryAlt(currentProperty, lbIndex);
  img.setAttribute('data-full', raw);
  img.onerror = function(){
    this.onerror = null;
    const full = this.getAttribute('data-full');
    if (full) this.src = full;
  };
  img.src = src;
  document.getElementById('lbCount').textContent = `${lbIndex+1} / ${galleryImages.length}`;
  const strip = document.getElementById('lbStrip');
  strip.querySelectorAll('button').forEach((b, i)=> b.classList.toggle('active', i === lbIndex));
  const active = strip.children[lbIndex];
  if (active) active.scrollIntoView({ block:'nearest', inline:'center', behavior:'smooth' });
}
function lbOpen(index){
  if (!galleryImages.length) return;
  lbIndex = Math.min(Math.max(index, 0), galleryImages.length - 1);
  const strip = document.getElementById('lbStrip');
  if (strip.children.length !== galleryImages.length){
    strip.innerHTML = '';
    galleryImages.forEach((url, i)=>{
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `מעבר לתמונה ${i+1}`);
      const thumb = (typeof ListingMedia !== 'undefined') ? ListingMedia.renderUrl(url, 400) : url;
      b.innerHTML = `<img src="${escapeAttr(thumb)}" alt="${escapeAttr(galleryAlt(currentProperty, i))}" loading="lazy" width="96" height="64" data-full="${escapeAttr(url)}" onerror="this.onerror=null;this.src=this.getAttribute('data-full')">`;
      b.addEventListener('click', ()=>{ lbIndex = i; lbRender(); });
      strip.appendChild(b);
    });
  }
  const single = galleryImages.length < 2;
  document.getElementById('lbPrev').hidden = single;
  document.getElementById('lbNext').hidden = single;
  strip.hidden = single;
  lb.classList.add('open');
  document.body.style.overflow = 'hidden';
  lbRender();
  document.getElementById('lbClose').focus();
}
function lbClose(){ lb.classList.remove('open'); document.body.style.overflow = ''; }
function lbStep(delta){
  if (!galleryImages.length) return;
  lbIndex = (lbIndex + delta + galleryImages.length) % galleryImages.length;
  lbRender();
}
document.getElementById('lbClose').addEventListener('click', lbClose);
document.getElementById('lbPrev').addEventListener('click', ()=> lbStep(-1));
document.getElementById('lbNext').addEventListener('click', ()=> lbStep(1));
lb.addEventListener('click', (e)=>{ if (e.target === lb || e.target.classList.contains('lb-stage')) lbClose(); });
document.addEventListener('keydown', (e)=>{
  if (!lb.classList.contains('open')) return;
  if (e.key === 'Escape') lbClose();
  if (e.key === '+' || e.key === '=') lbZoomTo(lbZ.s * 1.5);
  if (e.key === '-') lbZoomTo(lbZ.s / 1.5);
  if (e.key === '0') lbZoomReset();
  // ב-RTL החץ הימני הוא "הקודם" מבחינת סדר הקריאה
  if (e.key === 'ArrowRight') lbStep(-1);
  if (e.key === 'ArrowLeft') lbStep(1);
});

/* ---------- מפת הנכס ----------
   סקציית "מיקום וסביבה" היא יכולת של מסלול בתשלום, ולא כל נכס מקבל אותה:

   ‏1. ‏מסלול — Mid ופרימיום בלבד.
   ‏2. ‏כתובת מדויקת — נכס שנרשם עם עיר בלבד מקבל מהגאוקודינג את מרכז העיר,
      ופין על מרכז עפולה במודעה שכתובתה "עפולה" הוא מידע שנראה מדויק ואינו
      כזה.

   שני התנאים נבדקים ב-property_map_enabled ב-DB ולא כאן, כדי שיהיה מקור אמת
   יחיד לכללי המסלולים — בדיוק כמו ההדמיות. הצד הזה רק שואל, ואם התשובה
   שלילית (או שהמפה לא עלתה) הסקציה פשוט לא מוצגת: אין תווית "שדרגו כדי
   לראות", כי חסם כזה מוצג לגולש/ת שלא אשמ/ה בו.

   שני מופעי Leaflet נפרדים: המוטמע נוצר עם טעינת הנכס, ומופע המסך המלא נוצר
   בפתיחה הראשונה בלבד. אי אפשר להזיז קונטיינר של מפה בין שני מקומות ב-DOM
   בלי לאתחל אותה מחדש, ושכפול פשוט יותר מלנהל העברה.                     */

/* ספק האריחים יושב ב-assets/map-tiles.js, משותף לכל המפות באתר.
   Leaflet הוא ה-API (פין, עיגול, מחוות, מסך מלא). MapLibre נטען מתוך
   MapTiles.addTo ורק אז, בשביל האריחים הווקטוריים והשמות בעברית.
   אריחי ראסטר של OSM הם רשת הביטחון שם, לא התצוגה: הם מאבדים את הסגנון
   ואת סדר השמות, והשרת הציבורי של OSM אינו היעד. לכן שניהם נשארים,
   ושניהם יורדים רק כשהסקציה מתקרבת למסך. */
const PROP_MAP_ZOOM = 16;
const PROP_MAP_FULL_ZOOM = 17;
// עיגול של עד ק"מ צריך להיכנס כולו למסגרת של 230px
const PROP_MAP_APPROX_ZOOM = 14;

let propMapReady = false;      // המפה המוטמעת עלתה — כלומר הנכס זכאי
let propMapFull = null;        // מופע המסך המלא, נוצר בפתיחה הראשונה

/* מיקום משוער (אזור תעשייה, חלקה גדולה): עיגול על האזור ולא נקודה - פין
   על נקודה אקראית נראה מדויק ואינו. docs/property-map.md, "מיקום משוער". */
function propMapApprox(p){
  return !!(window.ApproxLocation && ApproxLocation.isApprox(p));
}
function propMapMarker(p){
  if (propMapApprox(p)){
    return L.circle([p.lat, p.lng], {
      radius: ApproxLocation.radius(p),
      color: '#b8902f', weight: 2, dashArray: '6 6',
      fillColor: '#b8902f', fillOpacity: .15,
      interactive: false,
    });
  }
  return L.marker([p.lat, p.lng], {
    icon: L.divIcon({ className:'', html:'<div class="map-marker"></div>', iconSize:[0,0] }),
    keyboard: false,
    zIndexOffset: 2000,   /* מעל סיכות נקודות העניין, גם מעל הנבחרת */
  });
}
function propMapTiles(map){
  MapTiles.addTo(map);
}

async function propertyMapEnabled(id){
  try{
    const sb = sbClient();
    const { data, error } = await sb.rpc('property_map_enabled', { p_property_id: id });
    if (error) throw error;
    return data === true;
  } catch(e){
    // ה-RPC עדיין לא הותקן, או שהקריאה נכשלה — נופלים לצד הבטוח ולא מציגים
    console.warn('בדיקת הזכאות למפת הנכס נכשלה:', e);
    return false;
  }
}

/* Leaflet וה-CSS שלו אינם ב-<head>: הם חוסמים את הציור בשביל מפה
   שמתחת לקיפול. אותם כתובת ו-integrity שהיו בתגית. */
const LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS_SRI = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
const LEAFLET_JS_SRI = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
let leafletLoading = null;

const MAP_LOAD_MS = 8000;

function withTimeout(promise, ms, label){
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); }, err => { clearTimeout(timer); reject(err); });
  });
}

function loadTagged(tag, attrs){
  const urlKey = attrs.src ? 'src' : 'href';
  const loading = new Promise((resolve, reject) => {
    const el = document.createElement(tag);
    /* src/href אחרונים: בקשת ה-SRI יוצאת ברגע שהכתובת נקבעת, ו-crossorigin
       חייב להיות עליה לפני כן אחרת הדפדפן דוחה את הקובץ. */
    Object.keys(attrs).forEach(k => { if (k !== urlKey) el[k] = attrs[k]; });
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('לא נטען: ' + attrs[urlKey]));
    el[urlKey] = attrs[urlKey];
    document.head.appendChild(el);
  });
  /* בלי onerror (חיבור שנתקע) ההבטחה לא נגמרת, והסקציה נשארת מוסתרת. */
  return withTimeout(loading, MAP_LOAD_MS, 'לא נטען בזמן: ' + attrs[urlKey]);
}

function loadLeaflet(){
  if (window.L && window.L.map) return Promise.resolve();
  if (leafletLoading) return leafletLoading;
  leafletLoading = Promise.all([
    loadTagged('link', {
      rel: 'stylesheet', href: LEAFLET_CSS, integrity: LEAFLET_CSS_SRI,
      crossOrigin: 'anonymous', referrerPolicy: 'no-referrer',
    }),
    loadTagged('script', {
      src: LEAFLET_JS, integrity: LEAFLET_JS_SRI,
      crossOrigin: 'anonymous', referrerPolicy: 'no-referrer',
    }),
  ]).then(() => {
    if (!window.L || !window.L.map) throw new Error('Leaflet לא נרשם');
  });
  leafletLoading.catch(() => {});
  return leafletLoading;
}

/* #mapSection מוסתר עד שהמפה עולה, ואלמנט hidden אינו נחתך עם המסך.
   #mapNear יושב במקומו בזרימה. 300px כדי שההורדה תתחיל לפני שהסקציה נכנסת. */
function mapHashRequested(){
  const hash = (location.hash || '').replace(/^#/, '');
  return hash === 'mapSection' || hash === 'propMap' || hash === 'mapNear';
}

function whenNearMap(){
  /* #mapSection על דף ארוך: האלמנט עדיין hidden, וה-observer לא ייחתך
     איתו עד שהמפה כבר עלתה. מתחילים מיד. */
  if (mapHashRequested()) return Promise.resolve();
  const el = document.getElementById('mapNear') || document.getElementById('mapSection');
  if (!el || !('IntersectionObserver' in window)) return Promise.resolve();
  /* בלי מדידה סינכרונית: הורה עם display:none מחזיר מלבן 0,0, וזה נראה
     כאילו הסקציה כבר על המסך. ה-observer מחכה לפריים שאחרי שהתוכן נפתח. */
  return new Promise(resolve => {
    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      resolve();
    }, { rootMargin: '300px' });
    io.observe(el);
  });
}

async function initPropertyMap(p, addressText){
  const section = document.getElementById('mapSection');
  // אין קואורדינטות, או ש-supabase-js לא עלה — אין מה להציג
  if (!window.supabase || !p.lat || !p.lng) return;
  await whenNearMap();
  if (!await propertyMapEnabled(p.id)) return;
  try { await loadLeaflet(); }
  catch (e) {
    console.warn('מפת הנכס לא נטענה:', e);
    return;
  }
  if (!window.L) return;

  // חשיפת הסקציה לפני יצירת המפה: Leaflet מודד את גודל הקונטיינר ברגע
  // היצירה, ובתוך section[hidden] הוא היה מקבל 0×0 ומצייר אריחים אפורים
  section.hidden = false;
  try{
    const approx = propMapApprox(p);
    const map = L.map('propMap', { scrollWheelZoom:false, zoomControl:false })
      .setView([p.lat, p.lng], approx ? PROP_MAP_APPROX_ZOOM : PROP_MAP_ZOOM);
    propMapTiles(map);
    propMapMarker(p).addTo(map);
    /* מחוות משתפות פעולה בשתי דרכי הקלט. המפה יושבת באמצע דף ארוך, ובלעדיהן
       אצבע שנחתה עליה בדרך לפרטי הנכס הזיזה את המפה במקום להמשיך לגלול.
       ‏MapGestures משאיר את הגלילה לדף — אצבע אחת וגלגלת לבדה — ומחזיר את
       המפה בשתי אצבעות או ב-Ctrl/⌘ + גלגלת. במסך המלא (propMapFull) לא
       קוראים לזה בכוונה: שם אין דף מתחת לגלול, והמפה היא כל המסך. */
    if (window.MapGestures) MapGestures.apply(map);

    document.getElementById('mapFullTitle').textContent = addressText || p.title || '';
    const note = document.getElementById('mapNote');
    if (approx){
      /* בלי קישורי ניווט: Waze לנקודה אקראית שולח גולש/ת למקום שאין בו
         כלום. במקומם - הבועית שאומרת שהמיקום מוערך. */
      const actions = document.querySelector('.map-full-actions');
      if (actions) actions.hidden = true;
      note.innerHTML = (addressText ? escapeHtml(addressText) + ' ' : '') + ApproxLocation.badgeHtml(p);
    } else {
      const google = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
      const waze = `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;
      const dir = document.getElementById('mapDirections');
      dir.href = google;
      dir.hidden = false;
      document.getElementById('mapFullGoogle').href = google;
      document.getElementById('mapFullWaze').href = waze;
      note.textContent = addressText || '';
    }
    propMapReady = true;
    mountArea3d(p, map);
  } catch(e){
    console.warn('מפת הנכס לא נטענה:', e);
    section.hidden = true;
  }
}

/* הסביבה בתלת-ממד (docs/area-3d.md): לנכס שיש לו נקודות עניין מפורסמות (property_area_get מחזירה null
   לכל השאר, ושגיאה לפני שהמיגרציה רצה - ואז נשארת המפה הרגילה) המסגרת נפתחת בהדמיה, והכפתור מחליף למפה.
   ההדמיה (ספריית 3D ואריחים) נטענת רק כאן, כלומר כשהמפה עצמה נטענת - קרוב לסקציה.

   השמות אינם על ההדמיה אלא ברשימה שכאן: בהדמיה יש סיכות, ובחירה (בשורה או בסיכה) מציגה כרטיס אחד.
   הרשימה היא HTML של הדף, ולכן היא קריאה גם לפני שההדמיה נטענה וגם אם היא נכשלה.
   AREA_CATS זהה ל-CATS ב-assets/area3d.js, ו-areaWalkMin ל-walkMin שם. */
const AREA_CATS = {
  edu:['חינוך','🎓','#2563eb'], bus:['תחבורה','🚆','#7c3aed'], park:['פארק','🌳','#16a34a'],
  sport:['פנאי וספורט','🏀','#ea580c'], shop:['קניות','🛒','#db2777'], worship:['בית כנסת','🕍','#a16207'],
  health:['בריאות','🩺','#0891b2']
};
const AREA_TOP = 5;
function areaWalkMin(d){ return Math.max(1, Math.round(d * 1.3 / 80)); }
/* מכשיר או חיבור שההדמיה כבדה להם: נפתחים במפה הרגילה, וההדמיה (Three.js, אריחים, סצנה עם צללים) נטענת
   רק בלחיצה על הכפתור. הדפדפן אינו חושף "חוזק", רק רמזים, ורובם קיימים רק בכרום באנדרואיד: באייפון ישן
   מגן רק שעון העצר שב-mountArea3d. הספים הם הערכה ולא מדידה. קריאת ערכים בלבד, בלי רשת ובלי המתנה */
const AREA3D_WAIT_MS = 12000;
function area3dTooHeavy(){
  const n = navigator, c = n.connection || {};
  return n.deviceMemory <= 2
    /* ליבות רק יחד עם זיכרון ידוע: ספארי באייפון מדווח על מעט ליבות בכל מכשיר, גם בחדש ביותר,
       ואינו מדווח על זיכרון - תנאי על ליבות לבדן היה מכבה את ההדמיה בכל האייפונים */
    || (n.deviceMemory <= 4 && n.hardwareConcurrency <= 4)
    || c.saveData === true || /^(slow-2g|2g|3g)$/.test(c.effectiveType || '');
}
/* מה מוצג לפני "הצגת הכול": הקרוב מכל קטגוריה, ובחינוך בית ספר לפני גן */
function areaTopPois(list){
  const best = {};
  list.forEach(q=>{
    const cur = best[q.k];
    if (!cur || (q.k === 'edu' && /^גן(?:\s|$)/.test(cur.n) && !/^גן(?:\s|$)/.test(q.n))) best[q.k] = q;
  });
  return Object.values(best).sort((a, b)=> a.d - b.d).slice(0, AREA_TOP);
}
/* נקודות העניין כסיכות על מפת Leaflet (המפה הרגילה והמפה במסך מלא). pick(i) נקראת בלחיצה על סיכה */
let areaPois = null;
function areaPins(map, pick){
  const out = {};
  (areaPois || []).forEach(q=>{
    const c = AREA_CATS[q.k];
    const m = L.marker([q.lat, q.lng], {
      icon: L.divIcon({ className:'', iconSize:[0,0], html:'<div class="map-pin" style="--c:' + c[2] + '">' + c[1] + '</div>' }),
      keyboard:false
    }).bindTooltip(escapeHtml(q.n) + ' · כ-' + areaWalkMin(q.d) + ' דק\'', { direction:'top', offset:[0, -16] }).addTo(map);
    if (pick) m.on('click', ()=> pick(q.i));
    out[q.i] = m;
  });
  return out;
}
async function mountArea3d(p, map){
  let data;
  try{
    const r = await sbClient().rpc('property_area_get', { p_property_id: p.id });
    data = r.data;
    if (r.error || !data || !data.published || !(data.pois || []).length) return;
  } catch(_){ return; }
  const frame = document.querySelector('#mapSection .map-frame');
  if (!frame || frame.querySelector('.map-area3d')) return;
  const mlng = 111320 * Math.cos(p.lat * Math.PI / 180);
  const pois = areaPois = data.pois.map((q, i)=> ({ i, k:q.k, n:q.n, lat:+q.lat, lng:+q.lng, d:Math.hypot((q.lng - p.lng) * mlng, (q.lat - p.lat) * 111320) }))
    .filter(q=> AREA_CATS[q.k]).sort((a, b)=> a.d - b.d);

  const f = document.createElement('iframe');
  f.className = 'map-3d'; f.title = 'הסביבה בתלת-ממד';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'map-area3d';
  /* ההדמיה נטענת בפעם הראשונה שמציגים אותה, ומאותו רגע רץ שעון העצר */
  let timer = 0, sel = -1, ready = false;
  const show3d = on => {
    if (on && !f.src){
      f.src = '/area3d?p=' + encodeURIComponent(p.id) + '&embed=1&inline=1';
      timer = setTimeout(toMap, AREA3D_WAIT_MS);
    }
    frame.classList.toggle('is-3d', on);
    btn.textContent = on ? '🗺️ מפה רגילה' : '🏙️ הסביבה בתלת-ממד';
    if (on) send(); else showPin();
  };
  btn.addEventListener('click', ()=> show3d(!frame.classList.contains('is-3d')));

  /* הרשימה מתחת למפה: טור אחד בטלפון, שני טורים עם כל הנקודות כשיש רוחב (container query) */
  const box = document.createElement('div'); box.className = 'map-pois';
  const top = new Set(areaTopPois(pois).map(q=> q.i));
  box.innerHTML = '<h3>מה יש ליד, בהליכה</h3><div class="map-pois-list">' + pois.map(q=>{
    const c = AREA_CATS[q.k];
    return '<button type="button" class="map-poi' + (top.has(q.i) ? '' : ' more') + '" data-i="' + q.i + '" aria-pressed="false" style="--c:' + c[2] + '">'
      + '<span class="ic" aria-hidden="true">' + c[1] + '</span>'
      + '<span class="nm"><b>' + escapeHtml(q.n) + '</b><small>' + c[0] + '</small></span>'
      + '<span class="mn">כ-' + areaWalkMin(q.d) + ' דק\'</span></button>';
  }).join('') + '</div>'
    + (pois.length > top.size ? '<button type="button" class="map-pois-more"></button>' : '')
    + '<p class="map-pois-src">זמני ההליכה משוערים. מקורות: OpenStreetMap' + (data.pois.some(q=> q.src === 'moe') ? ', משרד החינוך' : '') + '</p>';
  /* אחרי שורת הכתובת, שנשארת צמודה למפה */
  (document.getElementById('mapNote') || frame).after(box);
  frame.append(f, btn);
  /* המפה במסך מלא נפתחה לפני שהנקודות הגיעו: היא נוצרת פעם אחת, ולכן מוסיפים לה עכשיו */
  if (propMapFull) areaPins(propMapFull);

  const more = box.querySelector('.map-pois-more');
  const showAll = on => { box.classList.toggle('all', on); if (more){ more.setAttribute('aria-expanded', String(on)); more.textContent = on ? 'הצגת הקרוב מכל קטגוריה' : 'הצגת כל ' + pois.length + ' המקומות'; } };
  if (more){ showAll(false); more.addEventListener('click', ()=> showAll(!box.classList.contains('all'))); }
  const mark = i => {
    sel = i;
    box.querySelectorAll('.map-poi').forEach(b=>{
      const on = +b.dataset.i === i; b.setAttribute('aria-pressed', String(on));
      if (on && b.classList.contains('more')) showAll(true);
    });
  };
  /* הבחירה מוצגת במה שפתוח עכשיו: כרטיס בהדמיה, או הסיכה והשם שלה במפה הרגילה (גם במכשיר חלש
     וכשההדמיה נכשלה, ולכן הרשימה פעילה תמיד) */
  const pins = areaPins(map, i=> pick(i));
  /* התווית של הסיכה הנבחרת נשארת פתוחה גם אחרי שהעכבר עבר מעליה ויצא (Leaflet סוגר אותה ב-mouseout) */
  Object.keys(pins).forEach(i=> pins[i].on('tooltipclose', ()=> { if (+i === sel && !frame.classList.contains('is-3d')) setTimeout(()=> { if (+i === sel) pins[i].openTooltip(); }); }));
  function send(){ if (ready) f.contentWindow.postMessage({ a3:'sel', i:sel }, location.origin); }
  function showPin(){
    Object.keys(pins).forEach(i=>{
      const on = +i === sel, el = pins[i].getElement();
      if (el) el.firstChild.classList.toggle('sel', on);
      pins[i].setZIndexOffset(on ? 1000 : 0);
      if (on){
        const ll = pins[i].getLatLng();
        if (!map.getBounds().pad(-0.12).contains(ll)) map.fitBounds(L.latLngBounds([[p.lat, p.lng], ll]).pad(0.35), { maxZoom:PROP_MAP_ZOOM });
        pins[i].openTooltip();
      } else pins[i].closeTooltip();
    });
  }
  function pick(i){
    mark(i === sel ? -1 : i);
    if (frame.classList.contains('is-3d')) send(); else showPin();
  }
  box.addEventListener('click', e=>{ const b = e.target.closest('.map-poi'); if (b) pick(+b.dataset.i); });
  /* ההדמיה נכשלה (אין WebGL, האריחים לא נטענו) או לא עלתה בזמן: חוזרים למפה הרגילה שכבר טעונה
     מתחת, במקום להשאיר הודעת שגיאה במסגרת. הרשימה והבחירה ממשיכות לעבוד מול הסיכות שבמפה */
  function toMap(){ show3d(false); btn.hidden = true; }
  window.addEventListener('message', e=>{
    const m = e.data;
    if (e.origin !== location.origin || e.source !== f.contentWindow || !m) return;
    if (m.a3 === 'sel') mark(m.i | 0);
    else if (m.a3 === 'fail'){ clearTimeout(timer); toMap(); }
    /* שורה שנבחרה לפני שההדמיה עלתה: ההודעה ההיא אבדה, ולכן הבחירה נשלחת שוב */
    else if (m.a3 === 'ready'){ clearTimeout(timer); ready = true; if (sel >= 0) send(); }
  });
  show3d(!area3dTooHeavy());
}
function openArea3d(id){
  let ov = document.getElementById('area3dOverlay');
  if (!ov){
    ov = document.createElement('div'); ov.id = 'area3dOverlay'; ov.className = 'a3-overlay';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'הסביבה בתלת-ממד');
    const f = document.createElement('iframe'); f.title = 'הסביבה בתלת-ממד';
    ov.appendChild(f); document.body.appendChild(ov);
  }
  ov.querySelector('iframe').src = '/area3d?p=' + encodeURIComponent(id) + '&embed=1';
  ov.hidden = false; document.body.style.overflow = 'hidden';
  ov.querySelector('iframe').focus();
}
function closeArea3d(){
  const ov = document.getElementById('area3dOverlay');
  if (!ov || ov.hidden) return;
  ov.hidden = true; ov.querySelector('iframe').src = 'about:blank'; document.body.style.overflow = '';
  document.querySelector('.map-area3d')?.focus({ preventScroll:true });
}
window.addEventListener('message', e=>{ if (e.origin === location.origin && e.data === 'a3-close') closeArea3d(); });
document.addEventListener('keydown', e=>{ if (e.key === 'Escape') closeArea3d(); });

function mapFullOpen(){
  const p = currentProperty;
  if (!propMapReady || !p) return;
  const overlay = document.getElementById('mapFull');
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';
  if (!propMapFull){
    propMapFull = L.map('propMapFull').setView([p.lat, p.lng], propMapApprox(p) ? PROP_MAP_APPROX_ZOOM : PROP_MAP_FULL_ZOOM);
    propMapTiles(propMapFull);
    propMapMarker(p).addTo(propMapFull);
    areaPins(propMapFull);
  }
  // הקונטיינר היה display:none עד לפני רגע, ולכן המידות שנמדדו בו (בפתיחה
  // הראשונה) או שנשמרו מפתיחה קודמת אינן נכונות
  propMapFull.invalidateSize();
  propMapFull.setView([p.lat, p.lng], propMapApprox(p) ? PROP_MAP_APPROX_ZOOM : PROP_MAP_FULL_ZOOM);
  document.getElementById('mapFullClose').focus();
}
function mapFullClose(){
  document.getElementById('mapFull').classList.remove('open');
  document.body.style.overflow = '';
  const btn = document.getElementById('mapExpandBtn');
  if (btn) btn.focus();
}
/* במצב התלת-ממד ההגדלה פותחת את ההדמיה במסך מלא, ובמפה הרגילה את המפה */
document.getElementById('mapExpandBtn').addEventListener('click', ()=>{
  const p = currentProperty;
  if (p && document.querySelector('#mapSection .map-frame.is-3d')) openArea3d(p.id); else mapFullOpen();
});
document.getElementById('mapFullClose').addEventListener('click', mapFullClose);
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && document.getElementById('mapFull').classList.contains('open')) mapFullClose();
});

/* ---------- מידע תכנוני (לכל נכס), וקרקע: בלי הדמיה ----------
   סוג הנכס גובר על ה-category, בדיוק כמו בגזירת תחומי ההתמחות
   (assets/specialties.js): מגרש שסומן "מסחרי" הוא עדיין קרקע, ומגרש שסומן
   "מגורים" הוא עדיין לא דירה. הביטוי כאן הוא עותק של TYPE_RULES שם, וכמו
   שאר האוצרות בשלושת הקבצים הסטטיים — הסנכרון ידני.

   מה שהסקציה מציגה מגיע כולו מ-property_planning_public, ‏RPC שכבר מסנן
   בעצמו גוש, חלקה, שטח חלקה וקואורדינטות. הצד הזה לא מחזיק רשימת שדות
   אסורים משלו, כי שתי רשימות כאלה נפרדות תמיד מתפצלות בסוף.               */
const LAND_TYPE_RE = /מגרש|קרקע|נחל|משק|חקלא/;

function isLandProperty(p){
  return LAND_TYPE_RE.test(p?.property_type || '');
}

// ‏גלולות מפרט ומידע תכנוני: אותו מבנה, מרשימת {icon, v, k, accent, wide}.
function pillsHtml(list){
  return list.map(c => `
    <div class="spec-pill${c.accent ? ' accent' : ''}${c.wide ? ' wide' : ''}">
      <span class="ic" aria-hidden="true">${ICON[c.icon]}</span>
      <span class="txt"><span class="v">${escapeHtml(String(c.v))}</span><span class="k">${escapeHtml(c.k)}</span></span>
    </div>`).join('');
}

async function loadPlanningInfo(p){
  if (!window.supabase) return;
  try{
    const sb = sbClient();
    const { data, error } = await sb.rpc('property_planning_public', { p_property_id: p.id });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (row) renderPlanningInfo(row, isLandProperty(p));
  } catch(e){
    console.warn('טעינת מידע תכנוני נכשלה:', e);
  }
}

function renderPlanningInfo(row, isLandRow){
  const num = v => Number(v).toLocaleString('he-IL');
  // שטח המגרש עצמו לא חוזר כאן — הוא כבר קפסולה בסרגל הנתונים שמעל.
  const facts = [
    row.land_zoning         ? { icon:'area',     v:row.land_zoning,                 k:'ייעוד קרקע' } : null,
    row.building_rights_pct ? { icon:'building', v:num(row.building_rights_pct) + '%',
                                k:'אחוזי בנייה', accent:true } : null,
    row.max_units           ? { icon:'bed',      v:num(row.max_units) + ' יח״ד',    k:'יחידות דיור מותרות' } : null,
    row.max_floors          ? { icon:'stairs',   v:num(row.max_floors) + ' קומות',  k:'קומות מותרות' } : null,
    row.parcel_status       ? { icon:'check',    v:row.parcel_status,               k:'סטטוס רישום' } : null,
    row.planning_notes      ? { icon:'sparkle',  v:row.planning_notes, k:'הערה תכנונית', wide:true } : null,
  ].filter(Boolean);

  const plans = Array.isArray(row.plans) ? row.plans.filter(pl => pl && pl.number) : [];

  // סקציה עם כותרת ובלי תוכן גרועה מסקציה שלא עלתה: היא מבטיחה מידע תכנוני
  // ומראה מסגרת ריקה.
  if (!facts.length && !plans.length) return;

  document.getElementById('planningFacts').innerHTML = pillsHtml(facts);

  const plansEl = document.getElementById('planningPlans');
  if (plans.length){
    plansEl.innerHTML =
      `<p class="plan-list-title">תוכניות תכנון החלות על ${isLandRow ? 'הקרקע' : 'המקום'} (${plans.length})</p>` +
      plans.map(pl => {
        // ‏kind / notice / url / designation מגיעים משכבות 203/14 של GovMap
        // (planning_plans_merged, מיגרציה 20270724090000); לתוכנית של העירייה
        // אין אותם, והשורה נשארת כמו שהייתה
        const detail = [pl.description, pl.notice ? null : pl.kind,
          pl.designation ? 'ייעוד: ' + pl.designation : null, pl.year].filter(Boolean).join(' · ');
        const url = /^https:\/\/mavat\.iplan\.gov\.il\//.test(pl.url || '') ? pl.url : null;
        const num = url
          ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(pl.number)}</a>`
          : escapeHtml(pl.number);
        return `<div class="plan-row${pl.notice ? ' is-notice' : ''}">` +
               (pl.notice ? '<span class="flag">הודעה על הכנת תוכנית (סעיף 77-78) - ייתכנו מגבלות על היתרי בנייה</span>' : '') +
               `<span class="num">${num}</span>` +
               (detail ? `<span class="desc">${escapeHtml(detail)}</span>` : '') + `</div>`;
      }).join('') +
      (plans.some(pl => pl.kind || pl.url)
        ? '<p class="plan-src">מקור התוכניות הארציות וההודעות: GovMap, המרכז למיפוי ישראל, ומבא"ת.</p>' : '');
    plansEl.hidden = false;
  }

  // מקופל בכל נכס, גם בקרקע (ההערה ב-property.html). שורת הסיכום אומרת
  // מה מחכה מאחורי הכפתור, והודעת 77-78 נקראת בשמה כי היא מגבלה ולא רקע.
  const notices = plans.filter(pl => pl.notice).length;
  // בלי תוכניות הסיכום הוא שמות הנתונים, כדי שהסקציה המקופלת לא תהיה כותרת ריקה
  const where = isLandRow ? 'הקרקע' : 'המקום';
  document.getElementById('planningSummary').textContent = [
    plans.length === 1 ? `תוכנית אחת החלה על ${where}`
      : plans.length ? `${plans.length} תוכניות החלות על ${where}`
      : facts.map(f => f.k).slice(0, 3).join(', '),
    notices ? (notices === 1 ? 'הודעה אחת על הכנת תוכנית (77-78)' : `${notices} הודעות על הכנת תוכנית (77-78)`) : null,
  ].filter(Boolean).join(' · ');

  const body = document.getElementById('planningBody');
  const toggle = document.getElementById('planningToggle');
  const setOpen = open => {
    body.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'הסתרת המידע התכנוני' : 'הצגת המידע התכנוני');
  };
  setOpen(false);
  if (!toggle.dataset.wired){
    toggle.dataset.wired = '1';
    // המאזין על כל הכותרת; לחיצה על הכפתור עצמו מבעבעת לכאן, ולכן אין לו מאזין משלו
    document.getElementById('planningHead').addEventListener('click', ()=> setOpen(body.hidden));
  }

  document.getElementById('planningSection').hidden = false;
}

/* ---------- הדמיות AI ----------
   נכסי קרקע לא מגיעים לכאן בכלל — ראו loadProperty ו-isLandProperty למעלה.

   הסקציה עובדת בשני מצבים לפי category:

   ‏residential — ארבעה סגנונות קבועים. סגנון אחד (סט הבסיס) כבר קיים ומוצג
   לכל מבקר/ת; שאר הסגנונות נוצרים לפי דרישה תמורת שם וטלפון, וכל בקשה כזו
   היא ליד לסוכן/ת.

   ‏commercial — אין סגנונות: מדמים עסק, ולכן הקלט הוא סוג העסק בטקסט חופשי.
   אין סט בסיס, כי "משרד" ו"חנות בגדים" באותו נכס נראים אחרת לגמרי.

   כל הדמיה שנוצרה — סט בסיס או לפי דרישה, פרטית או מסחרית — נשמרת על הנכס
   ומוצגת גם למבקרים הבאים (‏property_visualizations_recent). במסחרי כל עסק
   שהודמה מקבל שבב משלו; ראו bizKey. */
const VIZ_FUNCTION_URL = SUPABASE_URL + '/functions/v1/property-visualize';
let vizLeadTracked = false;   // generate_lead של הדמיה כבר נדחף בדף הזה

const VIZ_STYLES = [
  { key:'modern_clean',        label:'מודרני נקי',   tag:'לבן, אפור בהיר ואלון' },
  { key:'mediterranean_white', label:'ים תיכוני לבן', tag:'טיח, אבן טבעית וצמחייה' },
  { key:'warm_scandi',         label:'סקנדינבי חמים', tag:'עץ אלון, בז\' רך ו-Japandi' },
  { key:'modern_luxury',       label:'יוקרה מודרנית', tag:'שיש, פליז ותאורה דרמטית' },
];

const VIZ_TARGET_LABELS = {
  exterior:'חזית הבית והחצר', living_room:'הסלון', kitchen:'המטבח',
  bedroom:'חדר השינה', interior_main:'חלל העסק',
};

/* בנכס להשכרה ההדמיה של החוץ נגזרת מתמונת החצר ולא מהחזית (החזית אינה
   משתנה שם בכלל), ולכן היא נקראת בשמה. ‏חדר השינה הוא יחידת ההורים כשיש
   תמונה שלה, ולכן התווית נשארת "חדר השינה" ולא מבטיחה איזה חדר בדיוק. */
const VIZ_TARGET_LABELS_STAGING = { exterior:'החצר והגינה' };

/* בנכס מסחרי אין בית ואין חצר — יש עסק. שורת ההמתנה ("יוצרים את…") ורצועת
   ההדמיות חייבות להגיד את אותו שם על אותה תמונה, ולכן שתיהן נגזרות
   מקטגוריית הנכס ולא ממפה קבועה אחת. */
const VIZ_TARGET_LABELS_COMMERCIAL = { exterior:'חזית העסק' };

function vizTargetLabel(target){
  if (!vizState.isPrivate && VIZ_TARGET_LABELS_COMMERCIAL[target]){
    return VIZ_TARGET_LABELS_COMMERCIAL[target];
  }
  if (vizState.staging && VIZ_TARGET_LABELS_STAGING[target]){
    return VIZ_TARGET_LABELS_STAGING[target];
  }
  return VIZ_TARGET_LABELS[target] || target;
}

const vizState = {
  propertyId:null, isPrivate:true, byStyle:new Map(), current:null, busy:false,
  /* נכס פרטי להשכרה מקבל הלבשת בית ולא הדמיית שיפוץ — הפרומפט נקבע בצד
     השרת לפי ‎deal_type‎ (ראו RenderMode ב-_shared/visualization.ts), והדגל
     הזה רק דואג שהטקסט על המסך יגיד את אותו דבר. שוכר/ת לא קונה ולא
     משפץ/ת, ו"הנכס המשופץ / לפני שאתם קונים" הוא בדיוק ההבטחה שאסור לתת
     לו/ה. */
  staging:false,
  /* ‏result_url של ההדמיה שנבחרה ידנית ברצועה. בלעדיו לחיצה על תמונון של
     סגנון אחר הייתה מחליפה סגנון ואז פותחת את הסלון שלו — כלומר מראה
     תמונה אחרת מזו שנלחצה. */
  leadPick:null,
  /* הודעת השגיאה האחרונה. היא יושבת כאן ולא בטקסט של ‎#vizError‎ מפני
     שהפסקה עצמה נודדת אל תוך הרצועה, ו-‎role="alert"‎ מכריז על *שינוי
     טקסט* באזור חי: טקסט שנכתב ומיד אחריו הצומת שלו נעקר ונשתל מחדש עלול
     לא להישמע כלל. הסדר כאן הפוך — קודם הצומת מגיע למקומו, ורק אז נכתב
     לתוכו. */
  error:'',
  /* נכס מסחרי: מפתח העסק (bizKey) ← השם כפי שנכתב, מהחדש לישן. העסקים
     הם ה"סגנונות" של הנכס המסחרי — כל אחד שבב, וכל שבב מציג את ההדמיות
     שלו. עד כאן כל ההדמיות המסחריות ישבו תחת מפתח אחד ודוללו לפי מטרה,
     ולכן רק העסק האחרון שמישהו ביקש נראה בדף: מי שחזר/ה לבית הקפה שלו/ה
     מצא/ה משרד, וביקש/ה את בית הקפה שוב. */
  bizLabels:new Map(),
};

/* סוג עסק הוא טקסט חופשי, ו"בית קפה" ו"בית  קפה." הם אותו עסק. זהה ל-
   businessKey() ב-property-visualize, שלפיו השרת מחזיר הדמיה קיימת במקום
   לייצר אותה מחדש. */
function bizKey(s){
  const k = String(s == null ? '' : s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/["'`\u05F3\u05F4.,!?()\-\u2013\u2014]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return k ? 'biz:' + k : '_';
}

/* השבבים של נכס מסחרי: שישה העסקים האחרונים שיש להם הדמיה, ועוד העסק
   שמתבקש ברגע זה אם הוא חדש. ‏'_' הוא הדמיה בלי סוג עסק (שורה ישנה). */
const VIZ_BIZ_CHIPS = 6;
function vizBusinessChips(){
  const out = [];
  vizState.bizLabels.forEach((label, key)=>{
    const has = (vizState.byStyle.get(key) || []).length;
    if (!has && key !== vizState.current) return;
    if (out.length >= VIZ_BIZ_CHIPS && key !== vizState.current) return;
    out.push({ key, label: label.length > 40 ? label.slice(0, 39) + '…' : label });
  });
  return out;
}

async function loadVisualizations(p, tourP){
  if (!window.supabase) return;
  /* נכס בלי תמונות אין ממה לדמות: המנוע הוא img2img, והפונקציה מחזירה
     ‏no_images לכל בקשה. תיבה שמציעה "יצירת הדמיה" כאן היא כפתור שתמיד
     נכשל, ולכן היא לא עולה בכלל — וגם לא קיצור הדרך אליה. */
  if (!(Array.isArray(p.images) && p.images.some(Boolean))) return;
  const section = document.getElementById('vizSection');
  try{
    const sb = sbClient();

    // הזכאות נשאלת מה-DB ולא נגזרת בצד הלקוח, כדי שתהיה הגדרה אחת בלבד
    // ל"מי זכאי" — אותה פונקציה שה-Edge Function נשען עליה.
    // ‏P1-K1: אותו עזר של ההחלקה (‏assets/viz-eligibility.js) - והכלל עצמו רק ב-RPC
    const enabled = window.canVisualize ? await window.canVisualize(p, sb)
      : (await sb.rpc('property_visualizations_enabled', { p_property_id: p.id })).data;
    if (!enabled) return;
    // יש סיור תלת-ממדי: הוא תופס את מקום התיבה והשלט, ואין מה להציג מההדמיות
    if (tourP && await tourP) return;

    vizState.propertyId = p.id;
    vizState.isPrivate = p.category === 'residential';
    vizState.staging = vizState.isPrivate && p.deal_type === 'rent';

    /* ‏property_visualizations_recent ולא ‎_public‎: השני מסנן ‎is_base = true‎,
       כלומר רק סט הבסיס שנוצר אוטומטית עם פרסום הנכס. כל הדמיה שהופקה לפי
       דרישה נעלמה ממנו — ולכן הרשת כאן הייתה ריקה בנכסים שכבר היו להם
       הדמיות מוכנות, והגולש/ת ראה/תה טופס בלי שום ראיה שהכלי עובד.
       ‏recent מחזיר את שתיהן, מסונן לנכס הזה בלבד. */
    /* ‏business_type נוסף ל-view במיגרציה ‎20270111090000‎. עד שהיא רצה
       השאילתה עם העמודה נכשלת, ואז נופלים לשאילתה בלעדיה — הדף מציג את
       מה שהציג קודם, ולא תיבה ריקה. */
    const COLS = 'target, style_key, source_image_url, result_url, created_at';
    const fetchRecent = cols => sb
      .from('property_visualizations_recent')
      .select(cols)
      .eq('property_id', p.id)
      .order('created_at', { ascending:false });
    let { data: base, error: baseErr } = await fetchRecent(COLS + ', business_type');
    if (baseErr) ({ data: base } = await fetchRecent(COLS));

    /* דילול לפי סגנון+מטרה, החדש ביותר מנצח. אותו נכס יכול לצבור כמה
       הדמיות של אותו מטבח באותו סגנון — כל גולש/ת שביקש/ה מוסיף/ה אחת —
       והרשת שמעל אמורה להראות "המטבח בסגנון הזה", לא ארבע גרסאות שלו.
       השאילתה ממוינת מהחדש לישן, ולכן הראשון שנתקלים בו הוא הנכון.
       זהו גם הכלל של mergeVizRows() כשמגיעה תוצאה חדשה בזמן אמת. */
    const seenViz = new Set();
    (base || []).forEach(r=>{
      const key = vizState.isPrivate ? (r.style_key || '_') : bizKey(r.business_type);
      if (!vizState.isPrivate && !vizState.bizLabels.has(key)){
        vizState.bizLabels.set(key, key === '_' ? 'הדמיה' : String(r.business_type).trim());
      }
      const dedupeKey = key + '|' + r.target;
      if (seenViz.has(dedupeKey)) return;
      seenViz.add(dedupeKey);
      if (!vizState.byStyle.has(key)) vizState.byStyle.set(key, []);
      vizState.byStyle.get(key).push({
        target:r.target, result_url:r.result_url, source_image_url:r.source_image_url || null,
      });
    });

    // נכס בלי הדמיה קיימת עדיין שווה הצגה: התיבה היא הכלי שמייצר אותה,
    // ובנכס מסחרי שם ההצעה עצמה ("איך ייראה כאן העסק שלך") היא המוצר.
    section.hidden = false;
    revealVizJumpButton();
    // ‏#viz: התגית "הדמיית AI" בדף הבית (v10) - ישר לבלוק ההדמיה
    if (location.hash === '#viz') setTimeout(() => (document.getElementById('aiShowcase') || section).scrollIntoView({ block:'start' }), 300);

    if (vizState.isPrivate){
      // פותחים על הסגנון שכבר קיים כדי שהמבקר/ת יראה תמונה מיד; אם אין סט
      // בסיס בכלל, נופלים לסגנון הראשון וכל הארבעה זמינים לפי דרישה.
      const first = vizState.byStyle.keys().next();
      vizState.current = first.done ? VIZ_STYLES[0].key : first.value;
      /* ‏?viz_style=<key> (מההזמנה ב-/swipe): נפתחים על הסגנון שביקשו, גם בלי הדמיה בו -
         ואז "עדיין אין הדמיה בסגנון X" והכפתור ברצועה. בלי יצירה אוטומטית. מפתח לא מוכר - מתעלמים.
         הפרמטר יורד מהכתובת, כדי שקישור משותף יישאר נקי */
      const want = new URLSearchParams(location.search).get('viz_style');
      if (want && VIZ_STYLES.some(s => s.key === want)){
        vizState.current = want;
        if (window.shukTrack) shukTrack('viz_deeplink_land', { style: want, source: 'swipe' });
      }
      if (want){
        try { const u = new URL(location.href); u.searchParams.delete('viz_style'); history.replaceState(history.state, '', u); } catch(e){}
      }
    } else {
      // במסחרי ה"סגנונות" הם העסקים שכבר הודמו בנכס, והתיבה נפתחת על
      // האחרון שבהם. הבלוק נפתח מיד ולא אחרי לחיצה: בלעדיו הכפתור שברצועה
      // לא יודע מה ליצור.
      const first = vizState.bizLabels.keys().next();
      vizState.current = first.done ? '_' : first.value;
      document.getElementById('vizCta').hidden = false;
      applyVizContactFields();
    }

    renderPropertyShowcase();
  } catch(e){
    console.warn('טעינת הדמיות נכשלה:', e);
  }
}

/* ---------- סיור תלת-ממדי של הנכס ----------
   דגם מפורסם שקשור לנכס (plan_models.property_id) מחליף את תיבת ההדמיות ואת השלט שעל התמונה הראשית.
   נכס בלי דגם נשאר כמו שהיה. הצופה (/tour3d) לא נטען עד לחיצה: הוא ספריית 3D שלמה, ורוב הגולשים לא יכנסו.
   השאילתה נכשלת בשקט (עמודה שעוד לא קיימת, רשת): אז הנכס מציג את ההדמיות כרגיל. */
/* תמונת השער של הסיור: צילום של הדגם עצמו במקום איור הקופסה. הצופה שומר אותו בדלי plan-posters כשהבעלים
   מפרסם/ת או שומר/ת (assets/tour3d.js, sendPoster), ו-updated_at בכתובת מרענן את המטמון אחרי עריכה.
   דגם שעוד אין לו צילום נשאר עם האיור. אין תמונת ברירת מחדל: צילום של דירה אחת אינו מוצג בנכס אחר. */
const TOUR3D_POSTER_PREFIX = SUPABASE_URL + '/storage/v1/object/public/plan-posters/';
/* מחזירה { id, floors } או null. הקישור אל הצופה נבנה כאן פעם אחת, וה-iframe מוסיף embed */
async function loadTour3d(p){
  try{
    if (!window.supabase) return null;
    const { data, error } = await sbClient().from('plan_models')
      .select('id,updated_at')
      .eq('property_id', p.id).eq('published', true).eq('status', 'ready')
      .order('floor_no', { ascending:true }).limit(10);
    if (error || !data || !data.length) return null;
    const tour = { href: '/tour3d?m=' + encodeURIComponent(data[0].id), floors: data.length, poster: TOUR3D_POSTER_PREFIX + encodeURIComponent(data[0].id) + '.jpg?v=' + encodeURIComponent(data[0].updated_at || '') };
    mountTour3d(tour);
    return tour;
  }catch(e){ console.warn('טעינת סיור תלת-ממדי נכשלה:', e); return null; }
}
/* מעברים: הפוסטר דועך ומתנפח כשהצופה מוכן, הצופה עולה בהדרגה, והרחבה למסך מלא היא clip-path שנפתח מהמלבן שהיה לו
   (ה-iframe אינו עובר ב-DOM כי זה טוען אותו מחדש, והוא משנה גודל פעם אחת). כל זה כבוי ב-prefers-reduced-motion */
const t3Calm = ()=> !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function startTour3d(tour){
  const stage = document.getElementById('tour3dStage');
  if (!stage || stage.querySelector('iframe')) return;
  const poster = document.getElementById('tour3dStart');
  const ring = document.createElement('div'); ring.className = 't3-load'; ring.setAttribute('aria-hidden', 'true');
  const f = document.createElement('iframe');
  f.src = tour.href + '&embed=1';
  f.title = 'סיור תלת-ממדי בנכס';
  f.allow = 'fullscreen';
  f.setAttribute('allowfullscreen', '');
  f.referrerPolicy = 'same-origin';
  const reveal = ()=>{
    if (f.classList.contains('t3-ready')) return;
    f.classList.add('t3-ready'); ring.classList.add('t3-done');
    if (poster) poster.classList.add('t3-leave');
    setTimeout(()=>{ if (poster) poster.remove(); ring.remove(); }, t3Calm() ? 0 : 800);
  };
  f.addEventListener('load', reveal);
  setTimeout(reveal, 9000);   // אם load לא הגיע (רשת איטית), לא משאירים את הפוסטר לתמיד
  if (poster) poster.disabled = true;
  stage.append(ring, f);
  const close = document.createElement('button');
  close.type = 'button'; close.className = 't3-close'; close.textContent = 'סגירה ×';
  close.addEventListener('click', ()=> t3Expand(false));
  stage.append(close);
}
let t3Fit = ()=>{};
/* ‏history: במסך מלא נוספת רשומה, ו"אחורה" בטלפון סוגר את הסיור ולא יוצא מהדף (כמו TI_FULL).
   replace: כשהסיור נפתח מתוך הפתיח במסך מלא, הרשומה שלו מוחלפת ולא נוספת. fromHistory: הסגירה באה מ"אחורה" */
function t3Expand(on, { replace = false, fromHistory = false } = {}){
  const stage = document.getElementById('tour3dStage'), slot = document.getElementById('tour3dSlot');
  if (!stage || !slot || stage.classList.contains('t3-full') === on) return;
  // הסגירה מונפשת, והמחלקה יורדת רק בסופה: "אחורה" שמגיע באמצע (גם זה שהסגירה עצמה שלחה) אינו סוגר שוב
  if (!on && stage.dataset.closing) return;
  // בדף התצוגה הסקציה מחוץ למסך, ואין ממנה מה להרחיב: בלי האנימציה
  const calm = t3Calm() || document.body.classList.contains('lux'), W = window.innerWidth, H = window.innerHeight;
  const clip = r => `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px round 18px)`;
  const full = 'inset(0px 0px 0px 0px round 0px)', ease = 'cubic-bezier(.2,.85,.2,1)';
  if (on){
    // הכניסה בגלילה (t3-in) מסירה את ה-transform של הסקציה. מסך מלא שנפתח לפני שגללו אליה (מהתמונה הראשית)
    // היה נשאר כלוא בתוכה: ‏position:fixed בתוך אב עם transform נמדד ביחס אליו
    document.getElementById('tour3dSection').classList.add('t3-in');
    try{ replace ? history.replaceState({ t3Full: 1 }, '') : history.pushState({ t3Full: 1 }, ''); }catch(_){}
    if (!stage.querySelector('iframe')) document.getElementById('tour3dStart').click();
    const r = stage.getBoundingClientRect();
    slot.style.height = r.height + 'px';   // המקום נשמר בעמוד כשהסטייג' יוצא ממנו
    document.body.classList.add('t3-lock');
    /* גובה אמיתי של האזור הנראה: בדפדפן נייד 100dvh כולל לעיתים את סרגל הדפדפן, והסרגל התחתון של הסיור נחתך */
    const vv = window.visualViewport;
    t3Fit = ()=>{ stage.style.setProperty('--t3h', Math.round(vv ? vv.height : window.innerHeight) + 'px'); stage.style.top = Math.round(vv ? vv.offsetTop : 0) + 'px'; };
    t3Fit(); (vv || window).addEventListener('resize', t3Fit); if (vv) vv.addEventListener('scroll', t3Fit);
    stage.classList.add('t3-full');
    if (!calm) stage.animate([{ clipPath: clip(r) }, { clipPath: full }], { duration: 560, easing: ease });
    const c = stage.querySelector('.t3-close'); if (c) c.focus({ preventScroll:true });
  } else {
    if (!fromHistory && history.state && history.state.t3Full) history.back();
    stage.dataset.closing = '1';
    const done = ()=>{ delete stage.dataset.closing; { const vv = window.visualViewport; (vv || window).removeEventListener('resize', t3Fit); if (vv) vv.removeEventListener('scroll', t3Fit); stage.style.removeProperty('--t3h'); stage.style.removeProperty('top'); } try{ stage.getAnimations().forEach(x=>x.cancel()); }catch(_){} stage.classList.remove('t3-full'); document.body.classList.remove('t3-lock'); slot.style.height = ''; (document.body.classList.contains('lux') ? document.getElementById('lx3d') : document.getElementById('tour3dExpand')).focus({ preventScroll:true }); };
    if (calm){ done(); return; }
    const a = stage.animate([{ clipPath: full }, { clipPath: clip(slot.getBoundingClientRect()) }], { duration: 440, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
    a.onfinish = done; a.oncancel = done;
  }
}
document.addEventListener('keydown', e=>{ if (e.key === 'Escape' && document.getElementById('tour3dStage')?.classList.contains('t3-full')) t3Expand(false); });
window.addEventListener('popstate', e=>{
  if (document.getElementById('tour3dStage')?.classList.contains('t3-full')) t3Expand(false, { fromHistory: true });
  else if (e.state && e.state.t3Full) history.back();   // "קדימה" אל סיור שכבר נסגר
});
/* המקלדת בתוך ה-iframe לא מגיעה ל-document של העמוד, ולכן הסיור שולח הודעה */
window.addEventListener('message', e=>{ if (e.origin === location.origin && e.data === 't3-esc' && document.getElementById('tour3dStage')?.classList.contains('t3-full')) t3Expand(false); });
function mountTour3d(tour){
  const section = document.getElementById('tour3dSection');
  if (!section) return;
  document.getElementById('tour3dStart').addEventListener('click', ()=> startTour3d(tour));
  document.getElementById('tour3dExpand').addEventListener('click', ()=> t3Expand(true));
  document.getElementById('tour3dFull').href = tour.href;
  // התמונה מחליפה את האיור רק אחרי שנטענה (אין צילום: האיור נשאר), ונטענת רק כשהתיבה מתקרבת למסך
  const start = document.getElementById('tour3dStart');
  const loadPoster = ()=>{
    const img = new Image();
    img.className = 't3-img'; img.alt = ''; img.decoding = 'async';
    img.onload = ()=>{ const house = start.querySelector('.t3-house'); if (house) house.replaceWith(img); start.classList.add('has-img'); };
    img.src = tour.poster;
  };
  if ('IntersectionObserver' in window){
    const io = new IntersectionObserver(es=>{ if (es.some(e=> e.isIntersecting)){ io.disconnect(); loadPoster(); } }, { rootMargin:'600px' });
    io.observe(section);
  } else loadPoster();
  section.hidden = false;
  // מסיור 360° אל סיור ההליכה באותה דירה
  const walk = document.getElementById('tourWalkBtn');
  if (walk){
    if (!walk.dataset.bound){
      walk.dataset.bound = '1';
      walk.addEventListener('click', ()=>{ section.scrollIntoView({ behavior:'smooth', block:'start' }); startTour3d(tour); });
    }
    walk.hidden = false;
    document.getElementById('tourActions').hidden = false;
  }
  // כניסה בגלילה: הכרטיס עולה ונעצר במקומו כשהוא מתקרב למסך (בלי IntersectionObserver הוא מופיע מיד)
  if ('IntersectionObserver' in window && !t3Calm()){
    const rv = new IntersectionObserver(es=>{ if (es.some(e=> e.isIntersecting)){ rv.disconnect(); section.classList.add('t3-in'); } }, { threshold:.12 });
    rv.observe(section);
  } else section.classList.add('t3-in');
  // השלט שעל התמונה: אותו כפתור ואותו מיקום של שלט ההדמיה, בנוסח אחר
  const btn = document.getElementById('vizJumpBtn');
  if (btn){
    btn.dataset.kind = 'tour3d';   // renderVizJumpButton ו-revealVizJumpButton לא נוגעות בו
    btn.classList.remove('vj-one-line');
    btn.classList.add('has-thumbs');
    btn.setAttribute('aria-label', 'סיירו בנכס בתלת-ממד - סיור אינטראקטיבי בין החדרים');
    btn.innerHTML = `
      <span class="vj-text">
        <span class="vj-title">${ICON.plan3d} ${vjKeepTail('סיירו בנכס בתלת-ממד', '')}</span>
        <span class="vj-sub">${vjKeepTail('סיור אינטראקטיבי בין החדרים', '', 2)}</span>
      </span>
      <span class="vj-thumbs vj-curtain vj-tour3d-thumb" aria-hidden="true">${ICON.plan3d}</span>`;
    btn.addEventListener('click', e=>{
      // בנכס עם תמונה אחת התא הראשי כולו פותח את הלייטבוקס (lbOpen(0)), והשלט יושב בתוכו
      e.stopPropagation();
      section.scrollIntoView({ behavior:'smooth', block:'start' });
      startTour3d(tour);
    });
    btn.hidden = false;
    watchHeroPriceWidth();
  }
  // ‏#viz (התגית "הדמיית AI" בדף הבית) ו-#tour3d: ישר לסיור
  // בדף התצוגה הסקציה אינה בעמוד: הכפתור "סיור תלת-ממד" כבר במסך הראשון
  if ((location.hash === '#viz' || location.hash === '#tour3d') && !document.body.classList.contains('lux')) setTimeout(()=> section.scrollIntoView({ block:'start' }), 300);
}

/* ---------- רצועת ההדמיות של הנכס ----------
   הרצועה שבתחתית העמוד הציגה עד היום נכס *אחר* שיש לו הדמיה — כלומר
   ענתה על שאלה שאיש לא שאל בדף של נכס מסוים. עכשיו היא מציגה את הנכס
   שבעמוד: וילון שמשווה את הצילום האמיתי שלו להדמיה שלו, ומתחתיו כל שאר
   הכיוונים העיצוביים שכבר הופקו לו.

   הנתונים לא נשלפים שוב — הם כבר יושבים ב-vizState, וזו הסיבה שהרצועה
   מתעדכנת מיד אחרי כל הדמיה חדשה בלי לרענן את הדף.

   מה שלא מוצג כאן חשוב כמו מה שכן: אין מונה, אין תאריכים ואין סימון של
   "מי ביקש". זו היסטוריה תפעולית שלנו, לא מידע על הנכס. */
function vizItemsFlat(){
  const out = [];
  vizState.byStyle.forEach((list, key)=>{
    (list || []).forEach(it=>{
      /* במסחרי המפתח הוא העסק, והוא נשמר גם כשהוא '_': הרכיב מסנן את
         התמונות לפי ‎activeStyle‎, ו-null לא היה תואם לשום שבב. */
      if (it && it.result_url){
        out.push({ ...it, style_key: (key === '_' && vizState.isPrivate) ? null : key });
      }
    });
  });
  return out;
}

/* הכפתור משנה משמעות לפי מה שכבר קיים לסגנון הנבחר:

     סגנון שטרם נוצר — הזמנה ליצור אותו, וזו הלחיצה שמפעילה את ה-API.
     סגנון שכבר קיים — אין כפתור בכלל. כל החדרים שלו כבר על המסך, ולחיצה
       שהייתה מייצרת אותם מחדש היא הבטחה ריקה. השבבים הם הדרך לייצר עוד,
       והם כבר שם.

   בנכס מסחרי אין סגנונות והשאלה היא איזה עסק — הכפתור שם תמיד פעיל. */
function vizBandCta(){
  const has = (vizState.byStyle.get(vizState.current) || []).length;
  if (!vizState.isPrivate){
    return { label:'יצירת הדמיה לעסק שלכם', busy:vizState.busy,
             since:vizState.busySince, before: vizState.busy ? vizBusyBefore() : '' };
  }
  if (has && !vizState.busy) return { label:null };
  const styleLabel = (VIZ_STYLES.find(x => x.key === vizState.current) || {}).label || '';
  return {
    label: styleLabel ? `יצירת הדמיה בסגנון ${styleLabel}` : 'יצירת הדמיה לנכס',
    busy: vizState.busy,
    since: vizState.busySince,
    before: vizState.busy ? vizBusyBefore() : '',
  };
}

/* ‏viz-speed: הצילום שמתחת למסך ההמתנה - המקור של חדר מוביל (סלון, ואם אין
   אז חזית, מטבח...) מהדמיה קיימת בסגנון אחר, כי הצינור בוחר אותו צילום לכל
   סגנון. נכס בלי אף הדמיה - בלי צילום, כמו קודם. */
const VIZ_BEFORE_ORDER = ['living_room', 'interior_main', 'exterior', 'kitchen', 'bedroom'];
function vizBusyBefore(){
  let best = '', rank = 99;
  vizState.byStyle.forEach(list=>{
    (list || []).forEach(it=>{
      const r = VIZ_BEFORE_ORDER.indexOf(it && it.target);
      if (it && it.source_image_url && r >= 0 && r < rank){ rank = r; best = it.source_image_url; }
    });
  });
  return best;
}

function onVizBandCta(){
  /* נכס פרטי: לחיצה אחת מייצרת. סגנון שכבר קיים לא נוצר מחדש — הצד השרת
     מחזיר אותו מיד — ולכן אין כאן שני מסלולים.

     נכס מסחרי: הבקשה זקוקה לסוג העסק. השדה יושב עכשיו ישירות מעל הכפתור,
     ולכן לחיצה על כפתור ריק רק מחזירה אליו את המיקוד — ‏scrollIntoView
     שהיה כאן גלל את העמוד למקום שכבר על המסך. */
  if (vizState.isPrivate){ requestVisualization(); return; }
  const business = document.getElementById('vizBusiness');
  if (business && !business.value.trim()){
    business.focus();
    return;
  }
  requestVisualization();
}

/* ‏ai-showcase.js נטען עם defer, ו-loadVisualizations יכול לסיים לפניו
   כשהתשובות מגיעות מהקאש. אז ‎window.AiShowcase‎ עדיין לא קיים, והרצועה
   הייתה נשארת ריקה בלי שום סימן לתקלה. סקריפט defer רץ *לפני*
   ‏DOMContentLoaded, ולכן ההמתנה לאירוע הזה היא ההמתנה הנכונה. */
let showcasePending = false;
function renderPropertyShowcase(){
  const el = document.getElementById('aiShowcase');
  if (!el || !vizState.propertyId) return;
  // השלט שעל התמונה הראשית מתעדכן יחד עם הווילון: הדמיה ראשונה שנוצרה
  // עכשיו מוסיפה לו את התמונונות, ושינוי סגנון מחליף אותן.
  renderVizJumpButton();
  if (!window.AiShowcase){
    if (!showcasePending && document.readyState === 'loading'){
      showcasePending = true;
      document.addEventListener('DOMContentLoaded', ()=>{
        showcasePending = false;
        renderPropertyShowcase();
      }, { once:true });
    }
    return;
  }

  /* גם רשימה ריקה נכנסת: התיבה היא כלי ההדמיה של הנכס, ובנכס זכאי שטרם
     הופקה לו הדמיה היא מציגה כותרת, שבבים וכפתור בלי וילון. */
  withAskPreserved(el, ()=>{
    window.AiShowcase.mountProperty(el, {
      items: vizItemsFlat(),
      /* ארבעת הסגנונות. בנכס מסחרי אין סגנונות — מדמים עסק, לא עיצוב. */
      /* ארבעת הסגנונות בנכס פרטי; בנכס מסחרי — העסקים שכבר הודמו בו. */
      styles: vizState.isPrivate
        ? VIZ_STYLES.map(x=>({ key:x.key, label:x.label }))
        : vizBusinessChips(),
      activeStyle: vizState.isPrivate || vizState.bizLabels.size ? vizState.current : null,
      /* הרצועה מכנה את החזית "חזית הבית" בנכס פרטי ו"חזית העסק" במסחרי.
         הדגל נשלח מכאן ולא נגזר שם מ-‎styles.length‎: היעדר סגנונות הוא
         *תוצאה* של היות הנכס מסחרי, לא ההגדרה שלו. */
      commercial: !vizState.isPrivate,
      /* נכס להשכרה: הרצועה מדברת על ריהוט ועיצוב ולא על שיפוץ, בדיוק כמו
         הפרומפט שבצד השרת. שני הצדדים נגזרים מ-‎deal_type‎ ולא זה מזה, כי
         הרכיב מציג ואינו יודע מה נשלח ל-Gemini. */
      staging: vizState.staging,
      leadPick: vizState.leadPick,
      cta: vizBandCta(),
      onCta: onVizBandCta,
      /* ההזמנה לפגישה. הטקסט יושב כאן ולא ברכיב כי הרכיב לא יודע למי
         הליד הולך — הדף כן. */
      lead: {
        lines: ['חושבים למכור/להשכיר', 'ורוצים לראות את הנכס שלכם גם בהדמיות?'],
        label: 'השאירו פרטים לתאום פגישה',
      },
      onLead: onVizLeadCta,
      onSelectStyle: (key, resultUrl)=>{ vizState.leadPick = resultUrl || null; selectVizStyle(key); },
    });
  });
}

const INQUIRY_AUTO_PREFIX = 'שלום, ראיתי בשוק הנדל״ן את מודעה מספר ';

/* ============================================================================
   "חושבים למכור/להשכיר?" — הפנייה של בעל/ת נכס
   ----------------------------------------------------------------------------
   מי שראה/תה מה AI עושה לנכס של מישהו אחר שואל/ת מיד מה זה היה עושה לשלו/ה,
   וזו הפנייה שהכפתור שבתיבה קולט.

   **זו לא פניית "תיאום ביקור".** הטופס שבעמודת הצד שואל על *הנכס שבעמוד*
   בשם מי שרוצה לקנות אותו (‏lead_type='property_inquiry'); כאן מדובר על
   *נכס אחר לגמרי* בשם מי שרוצה למכור או להשכיר אותו (‏'owner_inbound').
   שתי פניות הפוכות בכיוונן, ושתי תיבות שונות ב-CRM — ולכן שני מסלולים.

   המסלול הזה אינו חדש: זו בדיוק ‎owner-lead-intake‎, אותה Edge Function
   שקולטת את אשף בעלי הנכסים בדף הסוכן/ת ובדף המשרד. מה שהיא עושה עם
   ‎agent_slug‎ הוא כל העניין — הליד **עוקף את הרוטציה של הפלטפורמה** ומשויך
   ישירות לסוכן/ת שהנכס שלו/ה, בלי תור ובלי מכסה. ‏agency_slug נשלח לצדו
   כרשת ביטחון: סוכן/ת בלי slug עדיין שייך/ת למשרד, ועדיף שהפנייה תגיע
   למנהל/ת המשרד מאשר שתיפול לרוטציה.

   ‏fetch טהור ולא דרך ה-SDK, כמו בשאר הכלים באתר: הקליטה חייבת לעבוד גם
   כשה-CDN של supabase-js נכשל בטעינה.
   ========================================================================== */
const OWNER_LEAD_FUNCTION_URL = SUPABASE_URL + '/functions/v1/owner-lead-intake';
let ownerLeadDeal = 'sale';
let ownerLeadKind = 'residential';   // 'residential' | 'commercial'

function onVizLeadCta(){
  const panel = document.getElementById('ownerLeadPanel');
  if (!panel) return;
  panel.hidden = false;

  // מי שכבר מסר/ה שם וטלפון באתר לא מקליד/ה אותם שוב
  const saved = savedContact();
  if (saved){
    const nameEl = document.getElementById('olName');
    const phoneEl = document.getElementById('olPhone');
    if (nameEl && !nameEl.value.trim()) nameEl.value = saved.name;
    if (phoneEl && !phoneEl.value.trim()) phoneEl.value = saved.phone;
  }

  panel.scrollIntoView({ behavior:'smooth', block:'center' });
  // אחרי הגלילה ולא לפניה: מיקוד קופץ לשדה בעצמו, ושתי קפיצות באותו רגע
  // נראות כמו תקלה. ‏preventScroll כדי שהמיקוד לא יבטל את הגלילה החלקה.
  setTimeout(()=>{
    const el = document.getElementById('olAddress');
    if (el) el.focus({ preventScroll:true });
  }, 420);
}

/* שם הסוכן/ת נכנס לכותרות הטופס ברגע שהנכס נטען. הפנייה הזאת הולכת
   לאדם ספציפי, ו"נחזור אליכם" בגוף רבים סתמי מסתיר בדיוק את מי שעומד
   מאחוריה. */
function applyOwnerLeadAgent(p){
  const who = p?.agency_members?.display_name;
  if (!who) return;
  const sub = document.getElementById('olSub');
  const done = document.getElementById('olDoneNote');
  if (sub) sub.textContent =
    `השאירו פרטים. הם יועברו ל־${who} להמשך טיפול - כולל הדמיות AI לנכס שלכם.`;
  if (done) done.textContent = `הפרטים הועברו ל־${who} להמשך טיפול.`;
}

/* הסגירה מחזירה את המיקוד לכפתור שפתח את הפאנל, ולא משאירה אותו על צומת
   שנעלם — מי שניווט/ה במקלדת היה נופל/ת לתחילת העמוד. הכפתור נשלף מחדש
   בכל פעם ולא נשמר: הרצועה מורכבת מ-innerHTML בכל רינדור, והצומת שהיה
   כאן קודם כבר לא בעץ.

   ‏Escape סוגר גם הוא: הפאנל נפתח מעל תוכן שהגולש/ת קרא/ה, וכל דבר
   שנפתח כך צריך דרך יציאה שאינה דורשת לחפש כפתור. */
function closeOwnerLead(){
  const panel = document.getElementById('ownerLeadPanel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  const opener = document.getElementById('aiPropLead');
  if (opener) opener.focus({ preventScroll:true });
}

function initOwnerLeadForm(){
  const form = document.getElementById('ownerLeadForm');
  if (!form) return;

  const closeBtn = document.getElementById('olClose');
  if (closeBtn) closeBtn.addEventListener('click', closeOwnerLead);
  document.addEventListener('keydown', (ev)=>{
    if (ev.key !== 'Escape') return;
    const panel = document.getElementById('ownerLeadPanel');
    if (panel && !panel.hidden) closeOwnerLead();
  });

  form.querySelectorAll('.owner-lead-toggle button[data-kind]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      ownerLeadKind = btn.dataset.kind;
      form.querySelectorAll('.owner-lead-toggle button[data-kind]').forEach(b=>{
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
    });
  });

  form.querySelectorAll('.owner-lead-toggle button[data-deal]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      ownerLeadDeal = btn.dataset.deal;
      form.querySelectorAll('.owner-lead-toggle button[data-deal]').forEach(b=>{
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      const title = document.getElementById('olTitle');
      if (title) title.textContent = ownerLeadDeal === 'rent' ? 'חושבים להשכיר?' : 'חושבים למכור?';
    });
  });

  form.addEventListener('submit', submitOwnerLead);
}

async function submitOwnerLead(ev){
  ev.preventDefault();
  const err  = document.getElementById('olError');
  const btn  = document.getElementById('olSubmit');
  const name  = document.getElementById('olName').value.trim();
  const phone = document.getElementById('olPhone').value.trim();
  const address = document.getElementById('olAddress').value.trim();
  err.textContent = '';
  if (!name || !phone){ err.textContent = 'יש למלא שם וטלפון'; return; }

  const original = btn.textContent;
  btn.disabled = true; btn.textContent = 'שולח…';
  try{
    const p = currentProperty || {};
    const res = await fetch(OWNER_LEAD_FUNCTION_URL, {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization':'Bearer ' + SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        agent_slug:  p.agency_members?.slug || null,
        agency_slug: p.agencies?.slug || null,
        // עירו של הנכס שבעמוד היא ההערכה הטובה ביותר שיש כאן לעיר של
        // הפונה: מי שמתעניין/ת בנכס בעפולה מוכר/ת בעפולה. השדה חובה
        // בפונקציה, והכתובת המדויקת ממילא נשלחת לצדו.
        city: p.city || 'עפולה',
        // מגורים או מסחרי, כמו באשף שבדף הסוכן/ת. הטופס הזה לא שואל על
        // סוג המשנה (דירה, בית, משרד), והסוכן/ת מברר/ת בשיחה. ‏'מסחרי' הוא
        // הערך שבהעדפות הלידים של הסוכנים, והניתוב משווה אליו.
        property_type: ownerLeadKind === 'commercial' ? 'מסחרי' : 'דירה',
        deal_type: ownerLeadDeal,
        address: address || null,
        name, phone,
        // נכנס ל-property_details, כלומר נראה לסוכן/ת כבר בליד המוסתר —
        // וזה כל הערך שלו: בלי ההקשר אי אפשר לדעת על מה לחזור.
        note: 'פנייה מתיבת ההדמיות בדף הנכס',
        source: 'property_page_owner_wizard',
      }),
    });
    const data = await res.json().catch(()=>({}));
    if (!res.ok || data.error) throw new Error(data.error || 'שגיאה');
    /* רק אחרי שהשרת אישר. ליד שנכשל בשליחה אינו ליד. */
    if (window.shukTrack) shukTrack('generate_lead', { form_id: 'property_owner_lead', is_duplicate: !!data.duplicate });

    rememberContact(name, phone, p.id || vizState.propertyId);
    document.getElementById('ownerLeadForm').hidden = true;
    document.getElementById('olDone').hidden = false;
  } catch(e){
    console.error('owner-lead-intake נכשל:', e);
    err.textContent = 'השליחה נכשלה - בדקו חיבור לאינטרנט ונסו שוב';
    btn.textContent = original;
    btn.disabled = false;
  }
}

/* טופס הבקשה מוצג *בתוך* הרצועה, מעל הכפתור — אבל הרצועה מוחקת ובונה את
   עצמה מחדש מ-innerHTML בכל רינדור, וכל מה שבתוכה נהרס איתה. לכן הטופס
   נשלף החוצה לפני הבנייה וחוזר לחריץ ‎#aiPropAsk‎ אחריה.

   ‏appendChild *מזיז* צומת קיים ולא משכפל אותו, ולכן מה שהוקלד בשדות
   והמאזינים שעליהם שורדים את המסע. שתי ההזזות והבנייה שביניהן סינכרוניות
   ברצף אחד — הדפדפן לא מצייר באמצע — ולכן אין הבהוב.

   מה שההזזה כן שוברת הוא המיקוד: דפדפן מוציא מיקוד מצומת שנעקר מהעץ.
   רינדור בזמן שהמיקוד בשדה הוא נדיר (תוצאה שנכנסת באמצע הקלדה), אבל
   כשהוא קורה הוא מפיל את הסמן באמצע מילה — ולכן הוא נלכד ומוחזר.

   ‏**שורת השגיאה נוסעת יחד עם הטופס.** היא ישבה ב-‎#vizSection‎ מתחת
   לרצועה — כלומר מתחת לרשת ההדמיות *ומתחת* להזמנה לפגישה שאחריה. הכפתור
   היחיד שמייצר הדמיה יושב בתוך הרצועה, ולכן במובייל התשובה על הלחיצה
   נחתה בערך מסך שלם מתחת למקום שבו לחצו: מי שלחץ/ה "יצירת הדמיה לעסק
   שלכם" וקיבל/ה 400 ראה/תה בדיוק שום דבר קורה, ודיווח/ה שההדמיה "לא
   עובדת" — כשהסיבה הייתה כתובה למטה. עכשיו היא נכנסת ל-‎#aiPropAsk‎ ממש
   מעל הכפתור, ורק כשיש בה מה להגיד: פסקה ריקה בחריץ הייתה מוסיפה לו
   שוליים בכל ביקור רגיל. */
function withAskPreserved(bandEl, render){
  const ask  = document.getElementById('vizCta');
  const err  = document.getElementById('vizError');
  const home = document.getElementById('vizSection');

  const focused = ask && ask.contains(document.activeElement) ? document.activeElement : null;
  const start = focused ? focused.selectionStart : null;
  const end   = focused ? focused.selectionEnd   : null;

  // חילוץ לפני המחיקה. ‎#vizSection‎ הוא הבית שממנו הטופס יצא, והוא שורד
  // את הרינדור — הרצועה היא רק ילד שלו.
  [ask, err].forEach(node=>{
    if (node && home && bandEl.contains(node)) home.appendChild(node);
  });

  render();

  const slot = bandEl.querySelector('#aiPropAsk');
  if (slot){
    if (ask && !ask.hidden) slot.appendChild(ask);
    if (err && vizState.error) slot.appendChild(err);
  }

  // הכתיבה אחרי ההשתלה — ראו vizState.error.
  applyVizError();

  if (focused && focused.isConnected){
    focused.focus();
    try{ if (start !== null) focused.setSelectionRange(start, end); }catch(_){}
  }
}

/* כותב את ההודעה לפסקה, ורק אם היא באמת השתנתה: כתיבה חוזרת של אותו טקסט
   ל-‎role="alert"‎ מכריזה אותו שוב באוזני מי שמקשיב/ה. */
function applyVizError(){
  const el = document.getElementById('vizError');
  if (el && el.textContent !== vizState.error) el.textContent = vizState.error;
}

/* נקודת הכניסה היחידה לשגיאה: מעדכנת את המצב, מרנדרת (ושם הפסקה מוצאת את
   מקומה מעל הכפתור), ומוודאת שהטקסט נכתב גם כשהרצועה עצמה לא נבנתה. */
function setVizError(msg){
  vizState.error = msg || '';
  renderPropertyShowcase();
  applyVizError();
}

function selectVizStyle(styleKey){
  vizState.current = styleKey;
  setVizError('');
}

/* ---------- מה עובד ברקע ----------
   הרשת של "יוצרים את המטבח…" ירדה יחד עם הרשת עצמה; מה שנשאר הוא שורת
   מצב אחת מתחת לתיבה. שני החדרים של אותה בקשה מסתיימים בפער של שניות,
   ורשת שמראה אריח ממתין לכל אחד מהם הייתה רעש ולא מידע. */
function renderVizPending(targets){
  const el = document.getElementById('vizPending');
  if (!el) return;
  const list = targets || [];
  if (!list.length){ el.hidden = true; el.textContent = ''; return; }
  /* כשהתיבה עצמה מציגה את מסך "יוצרים לך את ההדמיה" — כלומר בסגנון שאין
     לו עדיין אף הדמיה — השורה הזאת היא הודעה שנייה על אותו דבר, בשני
     ניסוחים ובשני אומדני זמן. במצב הזה היא יורדת, והמסגרת עצמה מדברת.
     כשכבר יש הדמיה בסגנון הנבחר הווילון תופס את המסגרת, אין שם מסך
     המתנה, והשורה היא הסימן היחיד שמשהו רץ ברקע. */
  if (!(vizState.byStyle.get(vizState.current) || []).length){
    el.hidden = true; el.textContent = ''; return;
  }
  const names = list.map(vizTargetLabel).join(', ');
  el.textContent = `יוצרים את ${names}… זה יכול לקחת עד דקה.`;
  el.hidden = false;
}

/* ---------- זיכרון הפרטים של המבקר/ת ----------
   שתי בקשות מאותו אדם על אותו נכס הן אותה פנייה, וטופס שנשאל פעמיים
   מרגיש כמו מחסום ולא כמו שירות. מה שנשמר הוא המינימום: שם, טלפון, ורשימת
   הנכסים שכבר נמסרו להם פרטים.

   הכול ב-localStorage של הדפדפן ולא בשרת: זו נוחות של המבקר/ת, לא זהות.
   מי שמנקה את הדפדפן פשוט יישאל שוב, וזו התנהגות נכונה — אין לנו דרך
   לדעת שזה אותו אדם, ואין סיבה שתהיה. */
const VIZ_CONTACT_KEY   = 'shuknadlan_visitor_contact';
const VIZ_CONTACTED_KEY = 'shuknadlan_contacted_properties';

function readStored(key, fallback){
  try{
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch(e){ return fallback; }
}
function writeStored(key, value){
  try{ localStorage.setItem(key, JSON.stringify(value)); } catch(e){ /* מצב פרטי */ }
}

function savedContact(){
  const c = readStored(VIZ_CONTACT_KEY, null);
  return c && c.name && c.phone ? c : null;
}
function contactedProperty(id){
  return !!id && (readStored(VIZ_CONTACTED_KEY, []) || []).indexOf(id) !== -1;
}
/* נקרא גם מטופס "תיאום ביקור": מי שכבר השאיר/ה פרטים לנכס הזה בטופס אחד
   לא יידרש/תידרש להם שוב בטופס השני. */
function rememberContact(name, phone, propertyId){
  if (name && phone) writeStored(VIZ_CONTACT_KEY, { name, phone });
  const list = readStored(VIZ_CONTACTED_KEY, []) || [];
  if (propertyId && list.indexOf(propertyId) === -1){
    list.push(propertyId);
    // ‏50 הנכסים האחרונים: הרשימה היא נוחות, לא ארכיון
    writeStored(VIZ_CONTACTED_KEY, list.slice(-50));
  }
}

/* מי בכלל נדרש/ת לפרטים:
     נכס פרטי  — אף אחד. ההדמיה היא המוצר, ומסך שדורש שם וטלפון לפני
                 שרואים אותה הוא מחסום לפני הערך ולא אחריו.
     נכס מסחרי — כן, פעם אחת. מי שמדמה עסק בנכס מסחרי הוא לקוח בפועל,
                 וזו הפנייה שהסוכן/ת מקבל/ת. */
function vizNeedsContact(){
  if (vizState.isPrivate) return false;
  return !(savedContact() && contactedProperty(vizState.propertyId));
}

function applyVizContactFields(){
  const box = document.getElementById('vizContact');
  if (box) box.hidden = !vizNeedsContact();
}

/* ---------- הבקשה עצמה ----------
   נקודת כניסה אחת לשני המסלולים: הכפתור בסקציה, הכפתור ברצועה, ושליחת
   הטופס — כולם מגיעים לכאן, ולכן הכללים (מה נדרש, מה נשמר, מה קורה
   בזמן העבודה) נכתבים פעם אחת. */
async function requestVisualization(){
  if (vizState.busy) return;

  const business = document.getElementById('vizBusiness');
  // ניקוי בלי רינדור: כל מסלול מכאן והלאה מרנדר בעצמו — הכישלונות דרך
  // setVizError, וההצלחה דרך הרינדור של vizState.busy שמתחתיהם.
  vizState.error = '';

  let name = '', phone = '';
  if (!vizState.isPrivate){
    if (!(business && business.value.trim())){
      setVizError('יש לציין איזה עסק תפתחו בנכס'); return;
    }
    if (vizNeedsContact()){
      name  = document.getElementById('vizName').value.trim();
      phone = document.getElementById('vizPhone').value.trim();
      if (!name || !phone){ setVizError('יש למלא שם וטלפון'); return; }
    } else {
      const saved = savedContact();
      name = saved.name; phone = saved.phone;
    }
  }

  /* במסחרי העסק המבוקש הוא השבב הפעיל, עוד לפני שהבקשה יוצאת: אם הוא
     כבר הודמה, ההדמיה שלו על המסך מיד; אם לא, המסגרת שלו מציגה את מסך
     ההמתנה ומשם תוצאה חדשה נכנסת תחתיו (mergeVizResults). */
  const prevCurrent = vizState.current;
  /* עסק שכבר הודמה בנכס הזה: ההדמיה שלו עולה על המסך מיד, והבקשה עדיין
     יוצאת — היא הפנייה שהסוכן/ת מקבל/ת, והשרת מחזיר את הקיימת בלי לשלם על
     קריאה חדשה. מה שמשתנה הוא ההודעה: "ההדמיה מוכנה" הייתה אומרת שנוצרה
     עכשיו הדמיה חדשה, כשעל המסך אותה תמונה שכבר הייתה שם. */
  let alreadyDone = false;
  if (!vizState.isPrivate){
    const key = bizKey(business.value);
    alreadyDone = (vizState.byStyle.get(key) || []).length > 0;
    if (!vizState.bizLabels.has(key)){
      // חדש נכנס בראש הרשימה — הוא העסק האחרון שהודמה
      vizState.bizLabels = new Map([[key, business.value.trim()], ...vizState.bizLabels]);
    }
    vizState.current = key;
  }

  vizState.busy = true;
  vizState.busySince = Date.now();
  // הכפתור היחיד נמצא ברצועה, בתוך innerHTML שמורכב מחדש, ולכן מצב
  // ה"יוצרים…" שלו עובר דרך vizState.busy ולא דרך נגיעה ישירה באלמנט.
  renderPropertyShowcase();

  try{
    const payload = { property_id: vizState.propertyId };
    if (name && phone){ payload.name = name; payload.phone = phone; }
    if (vizState.isPrivate) payload.style = vizState.current;
    else payload.business_type = business.value.trim();

    const res = await fetch(VIZ_FUNCTION_URL, {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify(payload),
    });
    const out = await res.json().catch(()=>({}));
    /* ‏out.error הוא קוד מכונה (gemini_not_configured, db_error) ולא טקסט
       לגולש/ת. הפונקציה מצרפת message בעברית בכל מקרה שהגולש/ת יכול/ה
       לעשות איתו משהו — "יש למלא שם וטלפון", "הגעתם למכסה היומית" — וכל
       מה שאין לו message הוא תקלה שלנו, שאין לה שום ניסוח מועיל בצד הזה.
       הקוד עצמו נשמר ל-console כדי שלא ילך לאיבוד באבחון. */
    if (!res.ok || out.error){
      if (out.error) console.error('property-visualize נכשל:', out.error, out.detail || '');
      /* ‏no_suitable_images אינו תקלה רגעית: בנכס אין צילום שאפשר לדמות ממנו, וכל לחיצה
         נוספת תיכשל אותו דבר. בנכס פרטי שאין לו אף הדמיה - התיבה יורדת יחד עם קיצור הדרך
         אליה, במקום להשאיר כפתור שתמיד נכשל (אותו עיקרון כמו נכס בלי תמונות ב-loadVisualizations).
         רק כש-all_classified: סיווג שנכשל רגעית מחזיר את אותה שגיאה, ושם הלחיצה הבאה עשויה להצליח. */
      if (out.error === 'no_suitable_images' && out.all_classified && vizState.isPrivate && !vizItemsFlat().length){
        const sec = document.getElementById('vizSection');
        const jump = document.getElementById('vizJumpBtn');
        if (sec) sec.hidden = true;
        if (jump) jump.hidden = true;
        showToast(out.message || 'אין בנכס הזה צילום שאפשר להדמות ממנו');
        return;
      }
      throw new Error(out.message || 'לא הצלחנו ליצור את ההדמיה כרגע. נסו שוב מאוחר יותר.');
    }

    /* ליד נוצר רק כשהשרת החזיר lead_id (בקשה עם פרטים). הדמיה בלי פרטים אינה ליד. */
    /* כל הדמיה נוספת של אותו אדם באותו נכס יוצרת שורת ליד בשרת, אבל היא אותה פנייה:
       הראשונה נספרת, והבאות מסומנות is_duplicate כדי שלא ייספרו כהמרות נוספות. */
    if (out.lead_id && window.shukTrack){
      shukTrack('generate_lead', { form_id: 'visualize', is_duplicate: vizLeadTracked });
      vizLeadTracked = true;
    }
    if (name && phone) rememberContact(name, phone, vizState.propertyId);
    // הפרטים כבר נמסרו — הבלוק סוגר את עצמו, וההדמיה הבאה לאותו נכס
    // תיווצר בלחיצה אחת.
    if (!vizState.isPrivate) applyVizContactFields();

    mergeVizResults(out.ready || []);

    /* ‏already_exists מגיע מהשרת גם כשהדף לא ידע — מבקר/ת אחר/ת יצר/ה את
       ההדמיה אחרי שהדף נטען. ההודעה יושבת בפסקה שמעל הכפתור ולא בטוסט
       שנעלם: היא תשובה ללחיצה, וצריך שתישאר עד שקוראים אותה. */
    if (!vizState.isPrivate && (alreadyDone || out.already_exists) && !out.job_id){
      vizState.error = `כבר בוצעה הדמיה ל"${business.value.trim()}" בנכס הזה - היא מוצגת כאן.`;
      return;
    }

    if (out.job_id) await pollVisualizationJob(out.job_id, out.pending_targets || []);

    showToast(vizState.isPrivate
      ? 'ההדמיה מוכנה'
      : 'ההדמיה מוכנה. הפרטים יועברו למפרסם המודעה');
  } catch(e){
    // המצב בלבד — ‎finally‎ שמתחת מרנדר, ושם הפסקה נשתלת מעל הכפתור ונכתבת.
    vizState.error = e.message || 'שגיאה ביצירת ההדמיה';
    // עסק שלא נוצרה לו אף הדמיה לא נשאר כשבב ריק: חוזרים למה שהוצג
    if (!vizState.isPrivate && !(vizState.byStyle.get(vizState.current) || []).length){
      vizState.bizLabels.delete(vizState.current);
      vizState.current = prevCurrent;
    }
  } finally{
    vizState.busy = false;
    renderVizPending([]);
    renderPropertyShowcase();
    applyVizError();
  }
}

/* ‏Enter בתוך הטופס שולח אותו. עם שדה טקסט אחד גלוי (מבקר/ת חוזר/ת שכבר
   מסר/ה פרטים) זו שליחה משתמעת של הדפדפן; עם שלושה שדות הדפדפן מוותר עליה,
   ולכן היא נכתבת כאן במפורש. שני המסלולים מגיעים ל-requestVisualization,
   ושמירת ה-busy שבראשה מונעת בקשה כפולה אם שניהם ייורו יחד. */
function initVisualizationForm(){
  const form = document.getElementById('vizCta');
  if (!form) return;
  form.addEventListener('submit', (ev)=>{
    ev.preventDefault();
    requestVisualization();
  });
  form.addEventListener('keydown', (ev)=>{
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    requestVisualization();
  });
}

/* ‏source_image_url נכנס כאן בדיוק כמו ב-loadVisualizations. הוא נשמט מהמסלול
   הזה, ולכן כל הדמיה שנוצרה *בזמן הצפייה* הגיעה לרצועה בלי תמונת המקור שלה:
   הווילון נפל ל-fallback, וב"חלל העסק" של נכס מסחרי הצד ה"לפני" הראה את
   חזית הבניין מול פנים העסק בצד ה"אחרי" — שני מקומות שונים שמוצגים כאותו
   מקום לפני ואחרי. הדמיה שנטענה מהשרת לא סבלה מזה, וזו הסיבה שהתקלה נראתה
   רק אחרי לחיצה על הכפתור. */
function mergeVizResults(rows){
  /* מרנדרים רק כשמשהו השתנה. עם בדיקה כל שנייה, רינדור מחדש בכל אחת מהן
     היה מחליף את מסך ההמתנה פעם בשנייה, ומאפס את הווילון באמצע גרירה
     (הבדיקה מחזירה שוב ושוב גם את החדרים שכבר נגמרו). */
  const key = vizState.current || '_';
  const list = vizState.byStyle.get(key) || [];
  let changed = false;
  (rows || []).forEach(r=>{
    if (!r || !r.result_url) return;
    const source = r.source_image_url || null;
    const existing = list.find(x=>x.target === r.target);
    if (existing){
      if (existing.result_url === r.result_url && (!source || existing.source_image_url === source)) return;
      changed = true;
      existing.result_url = r.result_url;
      if (source) existing.source_image_url = source;
    } else {
      changed = true;
      list.push({ target:r.target, result_url:r.result_url, source_image_url:source });
    }
  });
  if (!changed) return;
  vizState.byStyle.set(key, list);
  // הדמיה שהרגע נוצרה נכנסת לרצועה בלי לרענן את הדף
  renderPropertyShowcase();
}

/* ההדמיה רצה ברקע ב-Edge Function ולכן המעקב הוא polling על ה-RPC.
   ה-job_id הוא כרטיס הכניסה לתוצאה — הוא נמסר רק למי שביקש/ה. */
async function pollVisualizationJob(jobId, pendingTargets){
  const sb = sbClient();
  const DEADLINE = Date.now() + 180000;
  let remaining = pendingTargets.slice();

  renderVizPending(remaining);

  /* ‏viz-speed (1.11.2026): כל שנייה ב-20 השניות הראשונות - שם נגמרות כמעט כל
     ההדמיות (p50 בשרת כ-11 שניות) - ואז כל 3 שניות. קודם 4 שניות קבוע, כלומר
     עד 4 שניות של המתנה אחרי שהתמונה כבר הייתה מוכנה. */
  const started = Date.now();
  while (Date.now() < DEADLINE){
    await new Promise(r=>setTimeout(r, Date.now() - started < 20000 ? 1000 : 3000));
    const { data } = await sb.rpc('visualization_job_status', { p_job_id: jobId });
    const rows = data || [];

    mergeVizResults(rows.filter(r=>r.item_status === 'done'));
    remaining = remaining.filter(t=>!rows.some(r=>r.target === t && r.item_status !== 'pending' && r.item_status !== 'processing'));
    renderVizPending(remaining);

    const jobStatus = rows[0] && rows[0].job_status;
    if (jobStatus === 'done' || jobStatus === 'failed') break;
  }

  renderVizPending([]);
}

/* ---------- נכסים דומים ----------
   שני תנאים קשיחים, וכל השאר ניקוד:

   * **אותה עסקה** — מכירה לא מציעה השכרה, ולהפך. דירה ב-4,400 ₪ לחודש
     בדף של בית ב-4 מיליון היא בדיוק ה"לא קשור" שהסקציה הזו נועדה למנוע.
   * **אותה משפחת סוג** — בית מול בית, דירה מול דירה, מסחרי מול מסחרי.
     סוג שאיננו מכירים אינו נפסל, רק אינו מקבל ניקוד על סוג.

   בתוך זה המועמדים מדורגים: סוג זהה, שכונה, טווח מחיר, חדרים ושטח.
   מחיר ושכונה הם ניקוד ולא סינון בכוונה — כשההיצע דל הם פשוט לא
   מתקיימים, והנכסים הבאים בתור עדיין מוצגים. נכסים מעיר אחרת (מאותו סוג
   בדיוק) נכנסים רק כשבעיר אין מספיק, ותמיד אחרי כל מי שבעיר.

   אין תוצאות בכלל — הסקציה כולה מוסתרת, בדיוק כמו "משרדי תיווך מובילים"
   ריק בדף הבית. */
const SIMILAR_MAX = 8;
const SIMILAR_MIN_SAME_CITY = 4;   // מתחת לזה משלימים מערים אחרות
const TYPE_FAMILIES = {
  'בית פרטי/קוטג\'':'house', 'קוטג\'':'house', 'וילה':'house', 'דו משפחתי':'house',
  'דירה':'apartment', 'דירות':'apartment', 'דירת גן':'apartment', 'גג/פנטהאוז':'apartment',
  'פנטהאוז':'apartment', 'מיני פנטהאוז':'apartment', 'דופלקס':'apartment', 'טריפלקס':'apartment',
  'יחידת דיור':'apartment', 'סטודיו':'apartment', 'דירת סטודיו':'apartment',
  'חנויות/שטח מסחרי':'commercial', 'משרדים':'commercial', 'מבני תעשייה':'commercial',
  'בנין':'commercial', 'בניין':'commercial', 'מחסן':'commercial', 'חנות':'commercial',
  'משרד':'commercial', 'מבנה מסחרי':'commercial', 'אולם':'commercial',
  'מחסנים':'commercial', 'מרלו״ג/מרכז לוגיסטי':'commercial',
  'מגרש':'land', 'מגרשים':'land', 'קרקע':'land', 'קרקעות':'land', 'נחלה':'land', 'משק':'land'
};
function typeFamily(t){ return TYPE_FAMILIES[String(t || '').trim()] || null; }

// קרבה יחסית בין שני מספרים: 1 כשהם זהים, 0 כשהפער גדול מ-tolerance
function closeness(a, b, tolerance){
  a = Number(a); b = Number(b);
  if (!(a > 0) || !(b > 0)) return 0;
  const gap = Math.abs(a - b) / Math.max(a, b);
  return gap >= tolerance ? 0 : 1 - gap / tolerance;
}

function similarityScore(p, c){
  let s = 0;
  if (p.property_type && c.property_type === p.property_type) s += 40;
  else if (typeFamily(p.property_type) && typeFamily(c.property_type) === typeFamily(p.property_type)) s += 20;
  const sameHood = (p.neighborhood_id && c.neighborhood_id === p.neighborhood_id)
    || (p.neighborhood_name && c.neighborhood_name === p.neighborhood_name);
  if (sameHood) s += 20;
  s += 20 * closeness(p.price, c.price, 0.5);
  if (p.rooms && c.rooms){
    const d = Math.abs(Number(p.rooms) - Number(c.rooms));
    s += d <= 0.5 ? 15 : d <= 1.5 ? 7 : 0;
  }
  s += 5 * closeness(p.size_sqm, c.size_sqm, 0.4);
  if (isPromoted(c)) s += 2;   // שובר שוויון, לא יותר
  return s;
}

/* אותה שכונה, אותו סוג עסקה ואותו סוג נכס. מתחת ל-3 נשאר הבלוק הקיים. */
async function loadHoodSimilar(p){
  const hood = publicNeighborhoodName(p);
  if (!hood || !p || !p.id || !p.deal_type || !p.property_type) return [];
  if (!p.neighborhood_id && !p.city) return [];
  if (!window.supabase) return [];
  try{
    const sb = sbClient();
    let q = sb.from('properties').select('*, agencies!properties_agency_id_fkey(name, logo_url), neighborhoods(name, is_planned)')
      .eq('status', 'active').neq('id', p.id)
      .eq('deal_type', p.deal_type)
      .eq('property_type', p.property_type)
      .order('updated_at', { ascending: false })
      .limit(6);
    if (p.neighborhood_id) q = q.eq('neighborhood_id', p.neighborhood_id);
    else q = q.eq('city', p.city);
    const { data, error } = await q;
    if (error) return [];
    return (data || []).filter(c => {
      if (p.neighborhood_id) return true;
      const n = c.neighborhoods;
      const row = Array.isArray(n) ? n[0] : n;
      return row && !row.is_planned && row.name === hood;
    }).slice(0, 6);
  } catch (e){
    return [];
  }
}

function setSimilarMode(hood){
  const section = document.getElementById('similarSection');
  const title = document.getElementById('similarTitle');
  if (!section) return;
  if (hood){
    section.classList.add('is-hood');
    if (title) title.textContent = 'נכסים דומים ב' + hood;
  } else {
    section.classList.remove('is-hood');
    if (title) title.textContent = 'נכסים דומים שעשויים לעניין אתכם';
  }
}

async function loadAndRenderSimilar(p){
  const hood = publicNeighborhoodName(p);
  const hoodList = hood ? await loadHoodSimilar(p) : [];
  if (hood && hoodList.length >= 3){
    setSimilarMode(hood);
    renderSimilarProperties(hoodList.slice(0, 6));
    return;
  }
  setSimilarMode('');
  renderSimilarProperties(await loadSimilarProperties(p));
}

async function loadSimilarProperties(p){
  if (!window.supabase) return [];
  try{
    const sb = sbClient();
    // הלוגו של המשרד נטען יחד עם הנכס כדי שאריח בלי תמונות יציג את מיתוגו
    const base = () => {
      let q = sb.from('properties').select('*, agencies!properties_agency_id_fkey(name, logo_url)').eq('status', 'active').neq('id', p.id);
      if (p.deal_type) q = q.eq('deal_type', p.deal_type);
      return q;
    };

    // שתי השאילתות במקביל: המאגר העירוני, ורשת ביטחון מאותו סוג בדיוק
    // לערים קטנות. השנייה זולה, והמתנה לראשונה כדי להחליט עליה עולה RTT.
    const [cityRes, typeRes] = await Promise.all([
      p.city ? base().eq('city', p.city).order('created_at', { ascending:false }).limit(60)
             : Promise.resolve({ data: [] }),
      p.property_type ? base().eq('property_type', p.property_type).neq('city', p.city || '')
                          .order('created_at', { ascending:false }).limit(20)
                      : Promise.resolve({ data: [] })
    ]);
    if (cityRes.error) throw cityRes.error;

    const family = typeFamily(p.property_type);
    const compatible = c => !family || !typeFamily(c.property_type) || typeFamily(c.property_type) === family;
    const rank = list => (list || []).filter(compatible)
      .map(c => ({ c, s: similarityScore(p, c) }))
      .sort((a, b) => b.s - a.s)
      .map(x => x.c);

    const results = rank(cityRes.data).slice(0, SIMILAR_MAX);
    if (results.length < SIMILAR_MIN_SAME_CITY){
      results.push(...rank(typeRes.data).slice(0, SIMILAR_MAX - results.length));
    }
    return results;
  } catch(e){
    console.warn('טעינת נכסים דומים נכשלה:', e);
    return [];
  }
}

function similarLinkText(p){
  const title = String(p.title || p.property_type || 'נכס').replace(/\s+/g, ' ').trim() || 'נכס';
  const n = Number(p.price);
  const price = Number.isFinite(n) && n > 0
    ? '₪' + n.toLocaleString('he-IL') + (p.deal_type === 'rent' ? ' לחודש' : '')
    : '';
  return price ? title + ' · ' + price : title;
}
function renderSimilarProperties(list){
  const section = document.getElementById('similarSection');
  const scroll = document.getElementById('similarScroll');
  if (!list.length){ section.hidden = true; return; }

  scroll.innerHTML = '';
  // הסדר הוא סדר הדמיון מ-loadSimilarProperties, ולא ממוין מחדש לפי מדיה:
  // את האריח הראשון ברצועה רואים גם מי שלא גולל/ת אותה, ולכן הוא צריך
  // להיות הנכס הדומה ביותר ולא זה שיש לו וידאו.
  list.forEach((sp, i)=>{
    const card = document.createElement('div');
    card.className = 'prop-card';
    // ‏A-SEO-2: קישור אמיתי שנמתח על האריח (‏.pc-link, ‏assets/prop-shelf.css) - לא ניווט ב-JS
    card.innerHTML = `
      <a class="pc-link" href="/property?id=${encodeURIComponent(sp.id)}"><span class="pc-link-text">${escapeHtml(similarLinkText(sp))}</span></a>
      <div class="thumb">
        ${(sp.images && sp.images[0] && typeof ListingMedia !== 'undefined')
          ? ListingMedia.imgTag(sp.images[0], sp, {
              className: 'pc-photo', widths: ListingMedia.CARD_WIDTHS, srcWidth: 800,
              sizes: '(min-width:640px) 250px, 70vw', width: 800, height: 500, lazy: true,
            })
          : (sp.images && sp.images[0] ? `<img class="pc-photo" src="${escapeAttr(cardImgUrl(sp.images[0], 800))}" alt="" width="800" height="500" loading="lazy">` : '')}
        ${thumbFallback(sp)}
        ${isPromoted(sp) ? '<span class="ribbon">מקודם</span>' : ''}
        ${PropertyCard.badgesHtml(sp, { photo: !!(sp.images && sp.images[0]) })}
      </div>
      <div class="body">
        ${PropertyCard.priceHtml(sp)}
        ${PropertyCard.titleHtml(sp)}
        ${PropertyCard.whereHtml(sp)}
        ${PropertyCard.factsHtml(sp)}
      </div>`;
    scroll.appendChild(card);
  });
  section.hidden = false;
}

/* ---------- סרגל הנתונים המהיר ----------
   ארבע קפסולות לכל היותר, לפי סדר החשיבות שגולש/ת בודק/ת קודם: שטח, חדרים,
   קומה, מחיר למ״ר, מיקום. שדה שלא מולא פשוט לא תופס מקום — מודעה דלילה
   מציגה שתי קפסולות, לא ארבע עם מקפים.                                     */
function floorText(p){
  if (p.floor === null || p.floor === undefined) return '';
  const base = p.floor === 0 ? 'קומת קרקע' : 'קומה ' + p.floor;
  return p.total_floors ? base + ' מ־' + p.total_floors : base;
}

/* השדה garden_sqm הוא "גינה / מרפסת" בטופס, והוצג תמיד כ"גינה" - גם לפנטהאוז בקומה 8.
   פנטהאוז / גג, או קומה 4 ומעלה - מרפסת; כל השאר - גינה. הסף כמו properties.has_own_garden
   (20271211120000: שטח צמוד עד קומה 3 הוא גינה, ו"דירה עם גינה" בחיפוש מוצא אותו). העתק זהה ב-og-tags.ts (specPillsHtml),
   ב-showcase.js, ב-marketing-copy.ts וב-reel_worker/tools/queue.py. */
function outdoorLabel(p){
  const t = String(p.property_type || '');
  if (/פנטהאוז|גג/.test(t)) return 'מרפסת';
  return Number(p.floor) >= 4 ? 'מרפסת' : 'גינה';
}
function renderSpecPills(p){
  const isRent = p.deal_type === 'rent';
  const moveIn = p.move_in_date
    ? new Date(p.move_in_date).toLocaleDateString('he-IL')
    : (p.move_in_soon ? 'כניסה מיידית' : '');
  // איזור אחד לכל נתוני הנכס. עיר וסוג נכס לא חוזרים כאן — הם כבר בתגיות
  // שמעל הכותרת ובשורת הכתובת, ומקומם שמור לנתונים שאין להם מקום אחר.
  const candidates = [
    p.size_sqm       ? { icon:'ruler',  v:Number(p.size_sqm).toLocaleString('he-IL') + ' מ״ר', k:'שטח הנכס' } : null,
    p.rooms          ? { icon:'bed',    v:Number(p.rooms).toLocaleString('he-IL') + ' חדרים',  k:'חדרים' } : null,
    floorText(p)     ? { icon:'stairs', v:floorText(p), k: p.floor === 0 ? 'גישה ישירה' : 'קומה' } : null,
    p.price_per_sqm  ? { icon:'shekel', v:Number(p.price_per_sqm).toLocaleString('he-IL') + ' ₪',
                         k:isRent ? 'למ״ר לחודש' : 'מחיר למ״ר', accent:true } : null,
    p.built_size_sqm ? { icon:'area',   v:Number(p.built_size_sqm).toLocaleString('he-IL') + ' מ״ר', k:'שטח בנוי' } : null,
    p.garden_sqm     ? { icon:'balcony',v:Number(p.garden_sqm).toLocaleString('he-IL') + ' מ״ר', k:outdoorLabel(p) } : null,
    (window.ShukAirLiving && ShukAirLiving.customerLivingLine(p.living_room_sqm))
      ? { icon:'balcony', v:ShukAirLiving.customerLivingLine(p.living_room_sqm), k:'' } : null,
    (window.ShukAirLiving && ShukAirLiving.customerAirLine(p.air_directions))
      ? { icon:'window', v:ShukAirLiving.customerAirLine(p.air_directions), k:'' } : null,
    CONDITION_LABELS[p.condition] ? { icon:'sparkle', v:CONDITION_LABELS[p.condition], k:'מצב הנכס' } : null,
    moveIn           ? { icon:'key',    v:moveIn, k:'תאריך כניסה', accent:true } : null,
    PROJECT_STATUS_LABELS[p.project_status] ? { icon:'key', v:PROJECT_STATUS_LABELS[p.project_status], k:'סטטוס הפרויקט' } : null,
    p.furniture_details ? { icon:'sofa', v:p.furniture_details, k:'ריהוט', wide:true } : null,
    // עלויות שוטפות. הארנונה נשמרת כפי שהיא בשובר, ותקופת החיוב נגזרת
    // מהקטגוריה: לחודשיים במגורים, לחודש במסחרי. docs/property-form.md
    p.maintenance_fee ? { icon:'shekel', v:Number(p.maintenance_fee).toLocaleString('he-IL') + ' ₪ לחודש', k:'ועד בית / דמי ניהול' } : null,
    p.arnona          ? { icon:'shekel', v:Number(p.arnona).toLocaleString('he-IL') + (p.category === 'commercial' ? ' ₪ לחודש' : ' ₪ לחודשיים'), k:'ארנונה' } : null,
  ].filter(Boolean);

  document.getElementById('specPills').innerHTML = pillsHtml(candidates);
}

/* ---------- יתרונות הנכס ----------
   המאפיינים שהוזנו במודעה, כרשימה מאוירת ולא כענן צ׳יפים: כל שורה היא טיעון
   מכירה אחד. מצב הנכס ("חדש מקבלן") וכניסה מיידית מצטרפים לרשימה כי הם
   נקראים בדיוק כמו מאפיין.                                                 */
/* מרחב מוגן ראשון: זו השאלה הראשונה שקונים ושוכרים שואלים היום, ולכן היא
   פותחת את הרשימה כשהיא קיימת - לפני מצב הנכס ולפני כל מאפיין אחר.
   במגורים זה מאפיין (mamad/mamak/building_shelter), ובמסחרי הטופס שומר
   *מיקום* (‏mamad_location: בנכס/בבניין) ולא מאפיין - ולכן שניהם נקראים כאן.
   אותו דבר למחסן ולשירותים במסחרי, שעד היום לא הוצגו בדף בכלל. */
const PROTECTION_FEATURES = ['mamad', 'mamak', 'building_shelter'];
const LOCATION_WORD = { unit:'בנכס', building:'בבניין' };

function renderHighlights(p){
  const items = [];
  const features = p.features || [];
  const locationItem = (loc, icon, noun) =>
    LOCATION_WORD[loc] ? { icon, label: noun + ' ' + LOCATION_WORD[loc] } : null;

  // 1. מרחב מוגן
  const mamadLoc = locationItem(p.mamad_location, 'shield', 'ממ״ד');
  if (mamadLoc) items.push(mamadLoc);
  PROTECTION_FEATURES.forEach(code=>{
    if (code === 'mamad' && mamadLoc) return;   // "ממ״ד בנכס" אומר יותר מ"ממ״ד"
    if (features.includes(code)) items.push({ icon:FEATURE_ICONS[code], label:FEATURE_LABELS[code] });
  });

  // 2. מצב וכניסה
  const cond = CONDITION_HIGHLIGHTS[p.condition];
  if (cond) items.push(cond);
  if (p.move_in_soon) items.push({ icon:'key', label:'כניסה מיידית' });

  // 3. מיקומים במסחרי
  const storageLoc = locationItem(p.storage_location, 'box', 'מחסן');
  if (storageLoc) items.push(storageLoc);
  const restroomsLoc = locationItem(p.restrooms_location, 'check', 'שירותים');
  if (restroomsLoc) items.push(restroomsLoc);

  // 4. שאר המאפיינים
  features.forEach(code=>{
    if (PROTECTION_FEATURES.includes(code)) return;
    if (code === 'storage' && storageLoc) return;
    const label = FEATURE_LABELS[code];
    if (label) items.push({ icon:FEATURE_ICONS[code] || 'check', label });
  });

  const section = document.getElementById('highlightsSection');
  if (!items.length){ section.hidden = true; return; }
  document.getElementById('highlightsList').innerHTML = items.map(it => `
    <div class="highlight">
      <span class="ic" aria-hidden="true">${ICON[it.icon] || ICON.check}</span>
      <span>${escapeHtml(it.label)}</span>
    </div>`).join('');
  section.hidden = false;
}

/* ---------- התיאור ומספר המודעה ----------
   הפאנל "פרטי הנכס" ירד: תוכנו התמזג לקפסולות שמעליו, ושתי טבלאות נתונים
   באותו עמוד רק פיצלו את תשומת הלב. מה שנשאר כאן הוא הטקסט החופשי — ומספר
   המודעה, שיורד לשורה מוצנעת בתחתית.                                       */
function renderDescription(p){
  // ‏marketing_description קודם: זה הנוסח שהסוכן/ת מרענן/ת ושומר/ת מה-CRM
  // ("התיאור השיווקי נשמר ומוצג בדף הנכס"). בסדר ההפוך כל נכס שיש לו גם
  // תיאור מודעה הציג את הישן לנצח, והרענון נשמר במסד ולא נראה בשום מקום.
  //
  // חוץ מנוסח **מתיישן**: הנתונים (מחיר, שטח, תיאור המודעה עצמו) השתנו אחרי
  // שנכתב, ולכן הוא עלול לצטט מחיר של אתמול. אז תיאור המודעה עדיף - ובמיוחד
  // כשהסוכן/ת בדיוק ערך/ה אותו, שאחרת לא היה נראה בדף. ‏docs/marketing-description.md
  const marketing = p.marketing_description_stale && p.description ? '' : p.marketing_description;
  const description = marketing || p.description || '';
  const block = document.getElementById('descSection');
  const textEl = document.getElementById('propDescription');
  textEl.textContent = description;
  block.hidden = !description;

  if (description){
    // כפתור ההרחבה מוצג רק כשהטקסט באמת נחתך — אחרת הוא מבטיח המשך שאין
    requestAnimationFrame(()=>{
      const toggle = document.getElementById('descToggle');
      const clipped = textEl.scrollHeight > textEl.clientHeight + 2;
      toggle.hidden = !clipped;
      if (clipped && !toggle.dataset.wired){
        toggle.dataset.wired = '1';
        toggle.addEventListener('click', ()=>{
          const open = block.classList.toggle('open');
          toggle.textContent = open ? 'הצגה מקוצרת' : 'המשך קריאה';
        });
      }
    });
  }

}

/* הלוגו של המשרד ברצועה שמתחת למפה. כשאין לוגו נשארת האות הראשונה של השם,
   ולוגו שנכשל בטעינה חוזר אליה — ריבוע ריק גרוע משתיהן. */
function renderAgencyAvatar(agency){
  const el = document.getElementById('agencyAvatar');
  const name = (agency && agency.name) || '';
  const initial = (name || '?')[0];
  const raw = (agency && typeof agency.logo_url === 'string') ? agency.logo_url.trim() : '';
  const logo = /^(https?:\/\/|\/|assets\/)/i.test(raw) ? raw : '';
  el.classList.remove('has-logo');
  el.textContent = initial;
  if (!logo) return;
  const img = document.createElement('img');
  img.src = logo;
  img.alt = name;
  img.loading = 'lazy';
  img.addEventListener('error', ()=>{
    el.classList.remove('has-logo');
    el.textContent = initial;
  });
  el.classList.add('has-logo');
  el.textContent = '';
  el.appendChild(img);
}

/* מספר המודעה הוא מה שהסוכן/ת מחפש/ת כדי לזהות על איזה נכס מדובר. במקום שורה
   מוצנעת בתחתית העמוד, שאיש לא מעתיק ממנה, הוא נכנס מראש לתיבת ההודעה בטופס
   הפנייה — הודעה מוכנה לשליחה שכבר נושאת את המספר. */
/* חלונית גבריאלה (assets/gabriela-widget.js): "פרטים על הנכס הזה" נושא את הנכס
   ואת המזהה שלו, ו-public-agent.ts טוען אותו לפי המזהה. הכותרת כאן ממוסכת:
   הדף עצמו מציג מספר בית, וההודעה שנפתחת בוואטסאפ לא. */
function setGabWidgetContext(p){
  const hood = publicNeighborhoodName(p) || p.sales_area || '';
  window.gabWidgetContext = { property: {
    id: p.id,
    title: maskedListingTitle(p),
    hood,
    rooms: p.rooms ? Number(p.rooms).toLocaleString('he-IL') : '',
    price: p.price ? priceLabel(p) : '',
  } };
  window.dispatchEvent(new Event('gabwidget:context'));
}

/* "בקשו תמונות מהמפרסם" (v10, סבב 4 חלק 3): הטופס הקיים, עם ההודעה המלאה והמקור
   photo_request. שום דבר לא נשלח בלחיצה - שם, טלפון ושליחה נשארים לגולש/ת */
let inquirySource = '';
function openInquiry(askPhotos){
  const form = document.getElementById('inquiryForm');
  if (!form) return;
  if (askPhotos && window.NoPhoto && currentProperty){
    document.getElementById('inqMessage').value = NoPhoto.STR.msg(currentProperty.title || 'הנכס');
    inquirySource = 'photo_request';
  }
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // ההודעה כבר מולאה - ישר לשלב הפרטים; אחרת מתחילים מהבקשה
  inquiryStep(askPhotos ? 2 : 1);
  setTimeout(()=>document.getElementById(askPhotos ? 'inqName' : 'inqMessage').focus({ preventScroll: true }), 350);
}
function prefillInquiryMessage(p){
  if (!p.listing_number) return;
  const box = document.getElementById('inqMessage');
  if (box.value.trim()) return;
  box.value = INQUIRY_AUTO_PREFIX + p.listing_number + ' ורציתי לקבל עוד פרטים';
}

/* מי שכבר מסר/ה שם וטלפון באתר לא מקליד/ה אותם שוב. השדות מלאים מראש
   ולא נעולים: זו נוחות, ומי שרוצה לשלוח בשם מישהו אחר פשוט מוחק/ת. */
function prefillInquiryContact(){
  const saved = savedContact();
  if (!saved) return;
  const nameEl = document.getElementById('inqName');
  const phoneEl = document.getElementById('inqPhone');
  if (nameEl && !nameEl.value.trim()) nameEl.value = saved.name;
  if (phoneEl && !phoneEl.value.trim()) phoneEl.value = saved.phone;
}

// ‏escapeHtml עצמה מגיעה מ-assets/esc.js — הגדרה אחת לכל האתר.
// כתובות תמונה נכנסות לתוך src="…" — גרשיים בכתובת היו שוברות את התגית
function escapeAttr(s){ return escapeHtml(s); }

/* ---------- צבעי המשרד בכרטיס המשרד ----------
   דף הנכס שייך לפלטפורמה ולא למשרד, ולכן הצבעים שמנהל/ת המשרד בחר/ה לא
   נוגעים בטוקנים הגלובליים — הם נכנסים כמשתני CSS על רצועת המשרד בלבד.
   כך נכס נושא סימן ויזואלי של המשרד שמפרסם אותו, בלי שהמרקטפלייס יתחלף
   בצבעים בין מודעה למודעה. */
const AGENCY_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
function agencyHex(value){
  return typeof value === 'string' && AGENCY_HEX_RE.test(value.trim()) ? value.trim() : null;
}
// טקסט לבן על גוון בהיר אינו קריא — אותה בדיקה שדף המשרד עושה
function agencyReadableOn(hex){
  const full = hex.length === 4 ? '#' + hex.slice(1).split('').map(c=>c+c).join('') : hex;
  const lum = [1,3,5].map(i=>{
    const ch = parseInt(full.slice(i, i+2), 16) / 255;
    return ch <= 0.03928 ? ch/12.92 : Math.pow((ch+0.055)/1.055, 2.4);
  }).reduce((acc, ch, i)=> acc + [0.2126,0.7152,0.0722][i] * ch, 0);
  return (1.05 / (lum + 0.05)) >= 3.2 ? '#fff' : '#0d1b3d';
}
/* מתחת לרצועת המשרד, לא בתוכה: הרצועה עצמה היא קישור, וקישור בתוך קישור נשבר. */
function renderAgencyCityLink(p){
  const el = document.getElementById('agencyCityLink');
  if (!el) return;
  if (!p || String(p.city || '').trim() !== 'עפולה'){
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.innerHTML = '<a class="btn agency-city-btn" href="/afula/מתווכים">משרדי תיווך בעפולה</a>';
  el.hidden = false;
}

function applyAgencyAccent(agency){
  const brand = agencyHex(agency && agency.colors && agency.colors.primary);
  if (!brand) return;
  const strip = document.getElementById('agencyStrip');
  strip.style.setProperty('--ag-brand', brand);
  strip.style.setProperty('--ag-brand-dark', agencyHex(agency.colors.primary_dark) || brand);
  strip.style.setProperty('--ag-accent', agencyHex(agency.colors.accent) || brand);
  strip.style.setProperty('--ag-on-brand', agencyReadableOn(brand));
}

/* ---------- תגיות הסטטוס שמעל התמונה ---------- */
function renderTags(p){
  const promotionActive = isPromoted(p);
  const features = p.features || [];

  /* הכל יושב על התמונה הראשית ולא בשורה מתחתיה. שני סוגי תגיות באותה רצועה,
     ומה שמפריד ביניהן הוא צבע: קטגוריה (עסקה, סוג נכס, אזור) בזכוכית ניטרלית,
     סטטוס (מקודם, בבלעדיות) בצבע. סוג העסקה ראשון כי הוא הלייבל שמכוון קודם
     כל — "להשכרה" או "למכירה" קובע אם המודעה בכלל רלוונטית לקורא/ת. */
  const badges = [
    { cls:'badge-deal', icon:'', text: p.deal_type === 'rent' ? 'להשכרה' : 'למכירה' },
  ];
  if (promotionActive) badges.push({ cls:'badge-promo', icon:ICON.sparkle, text:'מקודם' });
  // היריד בא לפני הבלעדיות ואחרי הקידום: מתוך כל התגיות כאן זו היחידה
  // שמשנה את הסכום שהקונה ישלם בפועל.
  if (OpenHouse.live(p)) badges.push({ cls:'badge-openhouse', icon:'', text:OpenHouse.NO_FEE });
  // הסוכן/ת בחר/ה להשאיר את המודעה באתר בזמן משא ומתן (properties.negotiation_on_site)
  if (p.negotiation_on_site === true) badges.push({ cls:'badge-promo', icon:'', text:'במשא ומתן' });
  if (features.includes('exclusive')) badges.push({ cls:'badge-exclusive', icon:ICON.star, text:'בבלעדיות' });
  if (p.property_type) badges.push({ cls:'', icon:'', text:p.property_type });
  if (p.sales_area) badges.push({ cls:'', icon:ICON.pin, text:p.sales_area });
  // הסיור מיוצג בכפתור שעל התמונה, שמוביל אליו בפועל. התגית שהוצגה כאן על
  // הדגל היבש ‎tour_3d‎ הבטיחה סיור בלי לתת דרך להגיע אליו, והדגל עצמו כבר
  // לא קיים בטופס הנכס.
  if (features.includes('price_dropped')) badges.push({ cls:'', icon:ICON.trend, text:'המחיר ירד' });

  document.getElementById('heroBadges').innerHTML = badges.map(b =>
    `<span class="badge ${b.cls}">${b.icon}${escapeHtml(b.text)}</span>`).join('');
}

/* ---------- כותרת וכתובת ציבוריות ----------
   הכותרת בדף הנכס היא "<סוג> <חדרים> חד׳ ב<רחוב> <מספר>, <עיר>" כשיש
   סוג ורחוב. מספר הבית נכתב פעם אחת, אחרי שם הרחוב. חסר אחד מהשניים,
   והכותרת חוזרת לכותרת שנשמרה במסד אחרי מיסוך המספר, כדי לא להמציא כתובת.

   שורת הכתובת ושורת המפה מציגות רחוב ומספר, שכונה ועיר. גוש, חלקה
   וקואורדינטות לא נכתבים ל-HTML. אריחי הרשימה (property-card.js) נשארים
   בלי מספר בית. גבריאלה בוואטסאפ עדיין ממסכת את המספר כשהיא עונה מהמסד
   (public-agent.ts). חלון הוואטסאפ מהדף שולח את הכותרת הממוסכת, לא את
   הכותרת עם המספר, כדי שהשיחה לא תיפתח עם מספר הדלת.

   maskHouseNumber מוחקת מספר ולא מילה: גבול ספרה משני הצדדים, כדי
   ש-"52" לא ייחתך מתוך "152" ולא מתוך "128 מ״ר". העתק ב-og-tags.ts. */
function maskHouseNumber(text, houseNumber){
  const t = String(text || '');
  const hn = String(houseNumber ?? '').trim();
  if (!t || !hn) return t;
  const re = new RegExp('(^|[^\\d])' + hn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\d)', 'g');
  return t.replace(re, '$1')
          .replace(/\s+/g, ' ')
          .replace(/\s+([,\u00B7])/g, '$1')
          .replace(/^[\s,\u00B7\u2014\u2013-]+|[\s,\u00B7\u2014\u2013-]+$/g, '')
          .trim();
}

/* השכונה מגיעה מטבלת ה-neighborhoods; ‏sales_area הוא הגיבוי כשלנכס לא
   שויכה שכונה. שכונה ששמה כשם העיר לא נכתבת פעמיים.
   אזור בתכנון (is_planned) אינו שם שאפשר להציג. */
function publicNeighborhoodName(p){
  var n = p && p.neighborhoods;
  if (!n || n.is_planned) return '';
  return n.name || '';
}

function roomsShort(n){
  if (n === null || n === undefined || String(n).trim() === '') return '';
  const v = Number(n);
  if (!isFinite(v) || v <= 0) return '';
  return String(Number(v.toFixed(1)));
}

function streetNameOf(p){
  const raw = String((p && (p.street || p.address)) || '').trim();
  return maskHouseNumber(raw, p && p.house_number)
    .replace(/^רחוב\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function publicStreetLine(p){
  const street = streetNameOf(p);
  const hn = String((p && p.house_number) ?? '').trim();
  if (!street) return '';
  return hn ? street + ' ' + hn : street;
}

/* כותרת הדף. בלי סוג או בלי רחוב אין דפוס, ונשארת הכותרת הממוסכת. */
function publicHeadline(p){
  const type = String((p && p.property_type) || '').trim();
  const street = streetNameOf(p);
  const city = String((p && p.city) || '').trim();
  const hn = String((p && p.house_number) ?? '').trim();
  const rooms = roomsShort(p && p.rooms);
  const fallback = maskHouseNumber((p && p.title) || '', p && p.house_number) || String((p && p.title) || '');
  if (!type || !street) return fallback;
  let head = type;
  if (rooms) head += ' ' + rooms + ' חד׳';
  head += ' ב' + street;
  if (hn) head += ' ' + hn;
  if (city) head += ', ' + city;
  return head;
}

function publicAddressText(p){
  const hood = publicNeighborhoodName(p) || p.sales_area || '';
  const line = publicStreetLine(p);
  return [line, hood && hood !== p.city ? hood : '', p.city]
    .filter(Boolean).join(', ');
}

/* קישור לדף השכונה כשה-slug ידוע, כולל מודעה מסחרית. בלי slug אין קישור. */
function hoodPageHref(p){
  const name = publicNeighborhoodName(p);
  if (!name || !p || !p.city || name === p.city) return '';
  if (String(p.city).trim() !== 'עפולה') return '';
  const slug = AFULA_HOOD_SLUGS[name];
  return slug ? '/n/afula/' + encodeURIComponent(slug) : '';
}
// ‏noStreet: בדף התצוגה הרחוב כבר בכותרת ("... באדמונית 5"), ושורת הכתובת שמתחתיה רק חזרה עליו
function publicAddressHtml(p, noStreet){
  const hood = publicNeighborhoodName(p) || (p && p.sales_area) || '';
  const line = noStreet ? '' : publicStreetLine(p);
  const href = hoodPageHref(p);
  const bits = [];
  if (line) bits.push(escapeHtml(line));
  if (hood && hood !== p.city){
    bits.push(href
      ? '<a href="' + escapeHtml(href) + '">' + escapeHtml(hood) + '</a>'
      : escapeHtml(hood));
  }
  if (p && p.city) bits.push(escapeHtml(p.city));
  return bits.join(', ');
}

/* שכונות עפולה שה-slug שלהן ידוע. אותו מילון כמו AFULA_HOODS ב-og-tags.ts.
   בלי slug אין קישור, כדי לא להמציא כתובת /n/. */
var AFULA_HOOD_SLUGS = {
  'אזור התעשייה': 'אזור-התעשייה',
  'גבעת המורה': 'גבעת-המורה',
  'דרום העיר': 'דרום-העיר',
  'השכונה הצפון מערבית': 'השכונה-הצפון-מערבית',
  'לב העמק C1': 'לב-העמק-c1',
  'מזרח העיר': 'מזרח-העיר',
  'מערב העיר (שיכון גאולים)': 'מערב-העיר-שיכון-גאולים',
  'מרכז העיר': 'מרכז-העיר',
  'עפולה הירוקה': 'עפולה-הירוקה',
  'עפולה עלית': 'עפולה-עלית',
  'רובע יזרעאל': 'רובע-יזרעאל'
};

/* עפולה מובילה ל-/afula, וטבריה ל-/n/tiberias. אותו נתיב כמו cityCrumbPath ב-og-tags.ts. */
function cityCrumbPath(p){
  var city = String((p && p.city) || '').trim();
  if (city === 'עפולה') return '/afula';
  if (city === 'טבריה') return '/n/tiberias';
  return '';
}

/* פירור גלוי. אותו סדר כמו BreadcrumbList: האתר, העיר, השכונה, המודעה.
   השרת ממלא את #propCrumbs; כאן אותו HTML כשהוא עוד ריק, או כשהנכס נטען מחדש. */
function renderPropCrumbs(p){
  var nav = document.getElementById('propCrumbs');
  if (!nav || !p) return;
  var city = String(p.city || '').trim();
  var hoodName = publicNeighborhoodName(p);
  hoodName = String(hoodName || '').trim();
  var bits = ['<li><a href="/">דף הבית</a></li>'];
  if (city){
    var path = cityCrumbPath(p);
    bits.push(path
      ? '<li><a href="' + escapeHtml(path) + '">' + escapeHtml(city) + '</a></li>'
      : '<li><span>' + escapeHtml(city) + '</span></li>');
  }
  if (hoodName && hoodName !== city){
    /* הקישור שהשרת כבר כתב (דף השכונה מהמסד, גם בעיר שאינה עפולה) נשמר; המילון
       של עפולה הוא רק גיבוי כשהשרת לא הספיק. אחרת הפירור הגלוי היה מאבד את הקישור
       ברגע שה-JS רץ, והוא שונה מה-BreadcrumbList. */
    var prev = nav.querySelector('a[href^="/n/"]');
    var href = prev && String(prev.textContent || '').trim() === hoodName ? prev.getAttribute('href') : '';
    if (!href){
      var slug = city === 'עפולה' ? AFULA_HOOD_SLUGS[hoodName] : '';
      href = slug ? '/n/afula/' + slug : '';
    }
    bits.push(href
      ? '<li><a href="' + escapeHtml(href) + '">' + escapeHtml(hoodName) + '</a></li>'
      : '<li><span>' + escapeHtml(hoodName) + '</span></li>');
  }
  bits.push('<li aria-current="page"><span>' + escapeHtml(publicTitle(p)) + '</span></li>');
  nav.innerHTML = '<ol>' + bits.join('') + '</ol>';
  nav.hidden = false;
}

/* כרטיס "רוצים לדעת עוד על השכונה?" - קישור לדף השכונה (‏/n/{עיר}/{שכונה},
   docs/neighborhood-pages.md), רק לשכונה שיש לה דף שנכנס לאינדקס: ‏neighborhood_pages_public
   (מודעה פעילה או חמש עסקאות) ושוק חי, כמו ‏hoodCard ב-netlify/edge-functions/og-tags.ts.
   השרת ממלא את הכרטיס ב-HTML הראשון (‏#hoodCard כבר מכיל קישור) והפונקציה כאן עוזבת אותו;
   היא רק משלימה כשהשרת לא הספיק (timeout, או נכס שעבר דרך מטמון). קריאה נפרדת ולא חלק
   מהשליפה של הנכס: היא נשענת על מיגרציה (20270728090000), והאתר עולה לפני המסד; כשל
   פשוט משאיר את הכרטיס מוסתר. המבנה זהה ל-hoodCardHtml בשרת (scripts/hood_card_test.ts). */
function renderHoodCard(p){
  const card = document.getElementById('hoodCard');
  const name = publicNeighborhoodName(p);
  if (!card || card.querySelector('[data-hood-card]')) return;
  if (!name || !p.city || name === p.city) return;
  // ‏GET עם סינון על תוצאת הפונקציה - שורה אחת ולא כל השכונות
  const q = 'name=eq.' + encodeURIComponent(name) + '&city=eq.' + encodeURIComponent(p.city)
    + '&limit=1';
  fetch(SUPABASE_URL + '/rest/v1/rpc/neighborhood_pages_public?' + q, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
  }).then(r => r.ok ? r.json() : null).then(rows => {
    const hit = Array.isArray(rows) && rows[0];
    if (!hit || !hit.city_slug || !hit.slug || (!(Number(hit.props) > 0) && hit.content !== true)) return;
    // שוק חי: אותו כלל כמו בשרת. בלי קואורדינטות או בלי רשימת השווקים - בלי כרטיס
    const lat = Number(p.lat), lng = Number(p.lng);
    const M = window.ShukMarkets;
    if (!M || p.lat == null || p.lng == null || !isFinite(lat) || !isFinite(lng) || !M.locate(lat, lng, true)) return;
    const href = '/n/' + encodeURIComponent(hit.city_slug) + '/' + encodeURIComponent(hit.slug);
    card.innerHTML = '<a class="hood-card-link" href="' + escapeHtml(href) + '" data-hood-card>'
      + '<img class="hood-card-ava" src="/assets/gabriela-avatar.webp" alt="" width="56" height="56" loading="lazy" decoding="async">'
      + '<span class="hood-card-txt"><b>רוצים לדעת עוד על השכונה?</b>'
      + '<span>נכסים נוספים ב' + escapeHtml(name) + ', מחירי עסקאות ושכונות סמוכות</span></span>'
      + '<span class="hood-card-go" aria-hidden="true">←</span></a>';
    card.hidden = false;
  }).catch(() => {});
}

function publicTitle(p){
  return publicHeadline(p) || maskHouseNumber(p.title || '', p.house_number) || (p.title || '');
}

/* מבדיל את <title> רק כשיש עוד מודעה פעילה עם אותה כותרת. כותרת יחידה
   נשארת publicTitle כמו שהייתה. אותו סדר כמו titleSuffix ב-og-tags.ts:
   שטח, קומה, מכירה/השכרה, מחיר. ה-H1 (#propTitle) לא משתנה. */
function bitSqm(p){
  const n = roomsShort(p && p.size_sqm);
  return n ? n + ' מ״ר' : '';
}
function bitFloor(p){
  if (!p || p.floor === null || p.floor === undefined || String(p.floor).trim() === '') return '';
  const floor = Number(p.floor);
  if (!isFinite(floor)) return '';
  return floor === 0 ? 'קומת קרקע' : 'קומה ' + String(floor);
}
function bitDeal(p){
  if (!p) return '';
  if (p.deal_type === 'rent') return 'להשכרה';
  if (p.deal_type === 'sale') return 'למכירה';
  return '';
}
/* מחיר חסר או 0 אינו מבדיל. אותו תנאי כמו bitPrice ב-og-tags.ts. */
function bitPrice(p){
  const v = Number(p && p.price);
  return isFinite(v) && v > 0 ? '₪' + v.toLocaleString('he-IL') : '';
}
function distinctTitleSuffix(self, rows){
  const base = publicHeadline(self);
  const group = (rows || []).filter(function(row){ return publicHeadline(row) === base; });
  const selfId = String((self && self.id) || '');
  if (!group.some(function(row){ return String((row && row.id) || '') === selfId; })) group.push(self);
  if (group.length < 2) return '';
  const picks = [bitSqm, bitFloor, bitDeal, bitPrice];
  const parts = [];
  let left = group;
  for (let i = 0; i < picks.length; i++){
    const mine = picks[i](self);
    if (!mine) continue;
    const same = left.filter(function(row){ return picks[i](row) === mine; });
    if (same.length < left.length){
      parts.push(mine);
      left = same;
      if (left.length < 2) break;
    }
  }
  return parts.length ? ' · ' + parts.join(' · ') : '';
}
/* אותו siblingFilter ו-pageTitle כמו ב-og-tags, מ-assets/listing-title.js.
   neighborhood נשאר באובייקט ולא נכנס לשאילתה: publicHeadline לא כולל שכונה. */
function listingHoodName(p){
  var n = p && p.neighborhoods;
  var row = Array.isArray(n) ? n[0] : n;
  var name = row && row.name ? String(row.name).trim() : '';
  var city = String((p && p.city) || '').trim();
  return name && name !== city ? name : '';
}
function siblingQuery(p){
  return ShukListingTitle.siblingFilter({
    city: p && p.city,
    property_type: p && p.property_type,
    streetName: streetNameOf(p),
    neighborhood: listingHoodName(p),
  });
}
function loadSiblings(p){
  var filter = siblingQuery(p);
  if (!filter) return Promise.resolve(null);
  var headers = { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, Accept: 'application/json' };
  var pageSize = ShukListingTitle.SIBLING_PAGE;
  var all = [];
  function page(offset){
    return fetch(SUPABASE_URL + '/rest/v1/properties?' + filter + '&offset=' + offset, { headers: headers })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(rows){
        if (!Array.isArray(rows)) return null;
        all = all.concat(rows);
        if (rows.length < pageSize) return all;
        if (offset >= pageSize * 5) return null;
        return page(offset + pageSize);
      });
  }
  return page(0).catch(function(){ return null; });
}
/* כשהשאילתה מצליחה, אותה כותרת כמו בשרת. כשל לא דורס את כותרת השרת. */
function applyDistinctTitle(p){
  var base = publicTitle(p);
  if (!siblingQuery(p)){
    document.title = ShukListingTitle.pageTitle(base, '');
    return;
  }
  loadSiblings(p).then(function(rows){
    if (!Array.isArray(rows)) return;
    document.title = ShukListingTitle.pageTitle(base, distinctTitleSuffix(p, rows));
  });
}

function maskedListingTitle(p){
  return maskHouseNumber(p.title || '', p.house_number) || (p.title || '');
}

/* ---------- יריד הבתים הפתוחים ----------
   הרצועה נבנית רק כשהחלון פתוח *עכשיו*: ‏open_house לבדו נכבה ב-cron כל
   רבע שעה, והבטחה של "ללא עמלת תיווך" שממשיכה להופיע רבע שעה אחרי שהחלון
   נסגר היא בדיוק סוג הטעות שיריד לא יכול להרשות לעצמו. אותה בדיקה בדיוק
   מפעילה את התגית שעל התמונה, את הסימן על המפה בדף הבית ואת האריח במדף —
   כולן דרך ‎OpenHouse.live()‎ ב-assets/open-house.js. */
function renderOpenHouseBand(p){
  const host = document.getElementById('openHouseBand');
  if (!host) return;
  if (!OpenHouse.live(p)){ host.hidden = true; host.innerHTML = ''; return; }

  host.innerHTML =
    '<div class="oh-band">' +
      '<span class="oh-tile">' + OpenHouse.icon({ size:42 }) + '</span>' +
      '<div class="oh-band-body">' +
        '<b>' + OpenHouse.NO_FEE + ' - הנכס ביריד הבתים הפתוחים</b>' +
        '<span>הנכס מוצע לקונים ללא עמלת תיווך בתקופה ' +
          escapeHtml(OpenHouse.rangeLabel(p)) + '</span>' +
      '</div>' +
      // הספירה לאחור ולא רק התאריך: "נותרו 2 ימים 04:11" הוא אותו מידע
      // בדיוק, אבל הוא זה שגורם להרים טלפון היום ולא בשבוע הבא
      OpenHouse.countdownHtml(p) +
      '<a href="/open-house">לכל נכסי היריד ←</a>' +
    '</div>';
  host.hidden = false;
}

function renderProperty(p){
  try {
    if (p && p.id) document.documentElement.setAttribute('data-property-id', String(p.id));
    else document.documentElement.removeAttribute('data-property-id');
  } catch (e) { /* מזהה חסר - הלחיצה נספרת בלי נכס */ }
  applyDistinctTitle(p);
  renderGallery(p);
  renderMediaButtons(p);
  // הקידום נמכר לחלון של 72 שעות. ‏expire_promotions ב-DB מכבה את is_promoted
  // כל רבע שעה, ובדיקת promoted_until כאן סוגרת גם את הפער הזה.
  // ‏promoted_until ריק = קידום ידני/היסטורי בלי מועד סיום.
  renderTags(p);

  const price = priceParts(p);
  document.getElementById('heroPriceNum').innerHTML =
    escapeHtml(price.num) + (price.suffix ? `<span class="suffix">${escapeHtml(price.suffix)}</span>` : '');
  // ‏price_per_sqm מתעלמת מ-price_unit (ב-13 מסחריים יצא 0-2 ₪): כשהמחיר כבר למ״ר - הוא עצמו (P1-N, ד-9)
  const ppsqm = ppsqmOf(p);
  document.getElementById('heroPriceSub').textContent =
    ppsqm ? ppsqm.toLocaleString('he-IL') + ' ₪ למ״ר' : (p.deal_type === 'rent' ? 'להשכרה' : 'למכירה');
  document.getElementById('heroPrice').hidden = false;

  document.getElementById('propTitle').textContent = publicTitle(p);
  if (p.listing_number){
    document.getElementById('listingNoN').textContent = p.listing_number;
    document.getElementById('listingNoLabel').hidden = false;
  }
  // השורה מוצגת גם בלי מספר מודעה: כפתור גודל הטקסט יושב בה
  document.getElementById('listingNo').hidden = false;
  // הרחוב יורד רק כשהכותרת באמת אומרת אותו (כותרת חופשית של היועץ/ת אינה)
  const streetLine = publicStreetLine(p);
  const addressText = publicAddressHtml(p, document.body.classList.contains('lux') && !!streetLine && publicTitle(p).includes(streetLine));
  const addressEl = document.getElementById('propAddress');
  addressEl.innerHTML = addressText ? ICON.pin + `<span>${addressText}</span>` : '';
  renderPropCrumbs(p);
  renderHoodCard(p);
  renderMarketDistance(p, addressEl);
  renderOpenHouseBand(p);
  loadRecentDeals(p);

  renderSpecPills(p);
  renderHighlights(p);
  renderDescription(p);

  // המחיר חוזר בכרטיס ההמרה ובסרגל התחתון — שם הוא צמוד לכפתור הפעולה
  const perSqm = priceUnitOf(p) === 'sqm';
  const priceLabelText = perSqm ? (p.deal_type === 'rent' ? 'שכירות למ״ר לחודש' : 'מחיר למ״ר')
    : p.deal_type === 'rent' ? 'שכר דירה חודשי' : 'מחיר מבוקש';
  document.getElementById('agentPriceLabel').textContent = priceLabelText;
  const flatPrice = priceFlat(p);
  document.getElementById('agentPriceValue').textContent = flatPrice;
  document.getElementById('sbPriceLabel').textContent = perSqm ? 'למ״ר' : p.deal_type === 'rent' ? 'לחודש' : 'מחיר';
  document.getElementById('sbPriceValue').textContent = flatPrice;

  document.getElementById('agencyName').textContent = p.agencies?.name || 'משרד תיווך';
  renderAgencyCityLink(p);
  renderAgencyAvatar(p.agencies);
  applyAgencyAccent(p.agencies);
  // שם הסוכן/ת המטפל/ת לא חוזר כאן: הרצועה היא הקישור למשרד, והכרטיס שמתחתיה
  // כבר נושא את השם, התמונה, הרישיון וכפתורי הפנייה. שתי הופעות של אותו שם
  // בשתי שורות סמוכות רק גזלו מקום מהזהות של המשרד.
  // הטלפון של סוכן/ת 2 לא מוצג באתר, בדיוק כמו של סוכן/ת 1 — הפנייה עוברת
  // בטופס או בכפתורי הוואטסאפ של הסוכן/ת הראשי/ת
  const agentLine = p.agent2_name ? 'בשיתוף: ' + p.agent2_name : '';
  const agentLineEl = document.getElementById('agentName');
  agentLineEl.textContent = agentLine;
  agentLineEl.hidden = !agentLine;
  renderAgentCard(p);
  renderContactButtons(p);
  renderWaShare(p);
  initFinBtn(p);
  prefillInquiryMessage(p);
  setGabWidgetContext(p);
  applyOwnerLeadAgent(p);
  prefillInquiryContact();
  const strip = document.getElementById('agencyStrip');
  if (strip && p.agencies?.slug) {
    strip.href = '/agency?slug=' + encodeURIComponent(p.agencies.slug);
  }

  // המפה נטענת ברקע: היא דורשת בדיקת זכאות נוספת מול ה-DB, ואין סיבה שהיא
  // תעכב את רינדור הנכס עצמו.
  // טקסט ולא ה-HTML של השורה: המפה כותבת אותו ב-textContent ובכותרת המסך המלא
  initPropertyMap(p, publicAddressText(p));

  document.getElementById('loadingState').style.display = 'none';
  document.getElementById('propertyContent').style.display = 'block';

  // מחשבון משכנתא על מודעת השכרה הוא שטות: אין מחיר רכישה ואין מימון.
  // הכרטיס כולו יורד, ואיתו כפתור הליד — אין טעם לייצר ליד משכנתא משוכר/ת.
  const isRent = p.deal_type === 'rent';
  document.querySelector('.calc-card').style.display = isRent ? 'none' : 'flex';
  if (!isRent){
    syncEquityRangeToProperty();
    updateCalculator();
  }
}

/* ---------- כרטיס הסוכן/ת ----------
   תמונה אמיתית כשיש אחת, אחרת ראשי תיבות. תג "מתווך/ת מורשה/ית" מוצג רק
   כשיש מספר רישיון במסד — תג אמון בלי כיסוי גרוע מהיעדר תג.               */
function renderAgentCard(p){
  const agent = p.agency_members;
  /* ‏P1-V (v10): הכרטיס המשותף (‏assets/agent-card.js) במקום ראש הכרטיס, בלי כפתור ובלי
     וואטסאפ משלו - הטופס ודרכי הקשר שמתחתיו נשארים (§C.4a, בלי כפילות) */
  if (agent && window.AgentCard && document.documentElement.classList.contains('beta-hero')){
    const top = document.querySelector('.agent-top');
    const box = document.createElement('div');
    box.className = 'agent-agc';
    // התג "✓ רישיון מאומת" מגיע מ-license_verified ב-agency_members_public (verified או manual); המספר מוצג כעובדה לצידו
    box.innerHTML = AgentCard.html(agent, { agency: p.agencies?.name || '', actions: false, showLicense: true });
    top.hidden = true;
    top.after(box);
  }
  const name = agent?.display_name || p.agencies?.name || 'צוות שוק נדל״ן';
  document.getElementById('agentCardName').textContent = name;
  document.getElementById('agentCardAgency').textContent = p.agencies?.name || '';

  const photoEl = document.getElementById('agentPhoto');
  // אותה תמונה משרתת את כרטיס ההמרה ואת הסרגל התחתון: זה אותו אדם בשני
  // רגעים שונים בגלילה, ולא שני אנשי קשר
  const avatarEl = document.getElementById('sbAvatar');
  if (agent?.photo_url){
    const focus = /^\d{1,3}% \d{1,3}%$/.test(agent.photo_position || '') ? agent.photo_position : '';
    const img = `<img src="${escapeAttr(agent.photo_url)}" alt="${escapeAttr(name)}"${focus ? ` style="--photo-pos:${focus}"` : ''}>`;
    photoEl.innerHTML = img;
    avatarEl.innerHTML = img;
  } else {
    photoEl.textContent = (name || '?')[0];
    avatarEl.textContent = (name || '?')[0];
  }

  if (agent?.license_number){
    const licenseEl = document.getElementById('agentCredLicense');
    licenseEl.textContent = 'רישיון: ' + agent.license_number;
    licenseEl.hidden = false;
    document.getElementById('agentCred').hidden = false;
  }

  // ראש הכרטיס מוביל לעמוד הסוכן/ת. ‏slug ובהיעדרו ה-id הגולמי — בדיוק
  // המפתח ש-agent.html יודע לקבל, ואותו קישור שכבר קיים ב-agents.html
  // וב-agency.html. אין שורת סוכן/ת במסד = אין קישור: ראש הכרטיס נושא אז
  // את שם המשרד בלבד, ואין עמוד להוביל אליו.
  const agentKey = agent && (agent.slug || p.agent_id);
  if (agentKey){
    const topEl = document.querySelector('.agent-top');
    topEl.classList.add('is-link');
    topEl.setAttribute('role', 'link');
    topEl.tabIndex = 0;
    topEl.setAttribute('aria-label', 'לעמוד של ' + name);
    const openAgent = ()=>{ window.location.href = '/agent?slug=' + encodeURIComponent(agentKey); };
    topEl.addEventListener('click', openAgent);
    // ‏role=link בלי מקלדת הוא תג ריק: אנטר ורווח חייבים לעשות את מה
    // שהעכבר עושה, כי הראש הוא ‎div‎ ולא ‎a‎.
    topEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openAgent(); }
    });
  }

  // תו האיכות של הסוכן/ת המטפל/ת, לצד התמונה שלו/ה בראש כרטיס ההמרה: זה
  // הרגע שבו הגולש/ת מחליט/ה אם להשאיר פרטים, ולכן זה המקום שבו התו עובד.
  if (agent?.has_ethics_badge && window.QualityBadge){
    QualityBadge.mount('agentBadge', { size:'md', tone:'dark', subject:name });
  }
}

/* ---------- כפתורי יצירת קשר ----------
   ‏phone_e164 מגיע מהמסד כספרות בלבד בפורמט 972521112222 — בדיוק מה שגם
   wa.me וגם tel: מצפים לו, ולכן אין כאן נרמול בצד הלקוח. אין טלפון (או שאין
   סוכן/ת משויך/ת) = אין כפתורים: קישור וואטסאפ לשום מקום גרוע מהיעדר כפתור,
   ואז הסרגל התחתון מציג כפתור שגולל לטופס.
   ההודעה נפתחת מוכנה עם שם הנכס, המחיר וקישור לעמוד, כדי שהסוכן/ת יידע/תדע
   על איזה נכס מדובר עוד לפני שהגולש/ת מקליד/ה מילה.                        */
/* ---------- מתי הסרגל התחתון נדלק ----------
   כשכרטיס ההמרה יוצא מהמסך, ולא מרגע הטעינה. ‏IntersectionObserver ולא
   מאזין scroll — הדפדפן כבר יודע לענות על השאלה הזו בלי לחשב מיקומים
   בכל פריים. */
function watchStickyBar(){
  const card = document.querySelector('.agent-card');
  if (!('IntersectionObserver' in window) || !card){
    // בלי Observer עדיף סרגל שנוכח תמיד מאשר סרגל שלא נדלק לעולם
    document.body.classList.add('sticky-on');
    return;
  }
  new IntersectionObserver(([entry])=>{
    document.body.classList.toggle('sticky-on', !entry.isIntersecting);
  }, { rootMargin: '-60px 0px 0px 0px' }).observe(card);
}

let stickyWatched = false;
let fairEndTimer = 0;
/* ---------- שיתוף בוואטסאפ ----------
   ‏wa.me/?text= בלי מספר: וואטסאפ נפתח והגולש/ת בוחר/ת למי לשלוח. גם
   במובייל עם navigator.share - הכפתור אומר "וואטסאפ", ולכן הוא פותח
   וואטסאפ ולא את תפריט השיתוף הכללי (‏#shareBtn בתמונה עושה את זה).
   בטקסט רק מה שמתאר את המודעה: שורת פתיחה, כותרת ציבורית (בלי מספר בית),
   מחיר, שכונה ועיר, וקישור. לא טלפון של המפרסם ולא שם או רישיון. הקישור
   הוא הקצר (‏/p/{מספר מודעה}, ‏short-link.ts מפנה ב-302 לכתובת הקנונית
   ושומר את ה-utm), ובלי מספר מודעה - ‎/property?id=‎. בשני המקרים התצוגה
   המקדימה בוואטסאפ מקבלת מהשרת (‏og-tags.ts) את התמונה והכותרת. */
function waShareText(p){
  const title = publicTitle(p) || 'נכס בשוק נדל״ן';
  const head = Number(p.price) > 0 ? title + ' · ' + priceFlat(p) : title;
  const hood = publicNeighborhoodName(p) || p.sales_area || '';
  const where = [hood && hood !== p.city ? hood : '', p.city || ''].filter(Boolean).join(', ');
  const utm = 'utm_source=whatsapp&utm_medium=share&utm_campaign=property_share';
  const url = p.listing_number
    ? 'https://shuknadlan.co.il/p/' + encodeURIComponent(p.listing_number) + '?' + utm
    : 'https://shuknadlan.co.il/property?id=' + encodeURIComponent(p.id) + '&' + utm;
  return ['ראיתי בשוק נדל״ן נכס שאולי יעניין אותך:', head, where, url].filter(Boolean).join('\n');
}
function renderWaShare(p){
  const a = document.getElementById('waShareBtn');
  if (!a || !p || !p.id) return;
  a.href = 'https://wa.me/?text=' + encodeURIComponent(waShareText(p));
  a.setAttribute('data-share-id', p.id);
  a.hidden = false;
}

function renderContactButtons(p){
  document.body.classList.add('has-sticky-bar');
  if (!stickyWatched){ watchStickyBar(); stickyWatched = true; }
  /* נכס ביריד: הטופס, וגם וואטסאפ וחיוג. הלחיצה נרשמת ברקע
     (assets/fair-contact.js) בלי לעכב את הפתיחה. דף שנשאר פתוח אחרי
     סוף היריד מוריד את הסימון, ולכן הפונקציה רצה שוב ברגע הסיום. */
  const fair = OpenHouse.live(p);
  const lineEl = document.getElementById('fairFormLine');
  const line = fair ? OpenHouse.formLine(p) : '';
  if (lineEl){ lineEl.textContent = line; lineEl.hidden = !line; }
  if (fair && !fairEndTimer){
    const ms = OpenHouse.endsAt(p) - Date.now();
    if (ms > 0 && ms < 2 ** 31 - 1) fairEndTimer = setTimeout(()=> renderContactButtons(p), ms + 1000);
  }
  const phone = p.agency_members?.phone_e164;
  const fairAttr = (channel) => fair && p.id
    ? ` data-fair-contact="${channel}" data-fair-property="${escapeAttr(p.id)}" data-fair-page="property"`
    : '';
  const markPid = (el) => {
    if (!el || !p.id) return;
    el.setAttribute('data-property-id', p.id);
  };
  const pidAttr = p.id ? ` data-property-id="${escapeAttr(p.id)}"` : '';
  const markFair = (el, channel) => {
    if (!el) return;
    markPid(el);
    if (fair && p.id){
      el.setAttribute('data-fair-contact', channel);
      el.setAttribute('data-fair-property', p.id);
      el.setAttribute('data-fair-page', 'property');
    } else {
      el.removeAttribute('data-fair-contact');
      el.removeAttribute('data-fair-property');
      el.removeAttribute('data-fair-page');
    }
  };
  const agentName = p.agency_members?.display_name || '';
  const formBtn = document.getElementById('sbFormBtn');
  formBtn.onclick = ()=>{
    document.querySelector('.agent-card').scrollIntoView({ behavior:'smooth', block:'center' });
    setTimeout(()=> document.getElementById('inqMessage').focus(), 420);
  };

  if (!phone){
    // בלי טלפון נשארת רק דרך אחת ליצור קשר: הטופס. שורת הגילוי נשארת מתחתיו.
    formBtn.hidden = false;
    document.getElementById('agentActions').innerHTML =
      '<p class="contact-note">הפנייה מגיעה ליועץ/ת הנדל״ן של הנכס בלבד. שוק נדל״ן אינו מעביר את הפרטים לאף גורם אחר.</p>';
    return;
  }
  formBtn.hidden = true;

  // הקישור בשורה נפרדת בסוף: הקצר (‏/p/{מספר מודעה}, ‏short-link.ts), ובלי מספר - הכתובת
  const link = p.listing_number ? 'https://shuknadlan.co.il/p/' + p.listing_number : window.location.href;
  const text = [
    'היי' + (agentName ? ' ' + agentName : '') + ',',
    `ראיתי בשוק נדל״ן את הנכס "${p.title}" (${priceLabel(p)}) ואשמח לקבל פרטים נוספים.`,
    link,
  ].join('\n');
  const waHref = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
  const telHref = 'tel:+' + phone;
  const waAria = agentName ? 'שליחת הודעת וואטסאפ ל' + agentName : 'שליחת הודעת וואטסאפ לסוכן המטפל';

  // בועה צפה (דסקטופ)
  const bubble = document.getElementById('waBubble');
  bubble.href = waHref;
  bubble.setAttribute('aria-label', waAria);
  document.getElementById('waBubbleLabel').textContent = agentName ? 'וואטסאפ · ' + agentName : 'וואטסאפ לסוכן';
  bubble.hidden = false;
  markPid(bubble);
  markFair(bubble, 'whatsapp');

  // סרגל תחתון (מובייל)
  const sbWa = document.getElementById('sbWaBtn');
  sbWa.href = waHref;
  sbWa.setAttribute('aria-label', waAria);
  sbWa.hidden = false;
  markFair(sbWa, 'whatsapp');
  const sbCall = document.getElementById('sbCallBtn');
  sbCall.href = telHref;
  sbCall.hidden = false;
  markFair(sbCall, 'call');

  // כפתורים בכרטיס ההמרה, ושורת הגילוי: מי מקבל את הפרטים. privacy.html מבטיח את זה; כאן זה
  // נאמר במקום שבו לוחצים (ההשראה: "Request a Call" של Eretzly)
  document.getElementById('agentActions').innerHTML = `
    <a class="btn-wa" href="${escapeAttr(waHref)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeAttr(waAria)}"${pidAttr}${fairAttr('whatsapp')}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm5.6 14.2c-.2.7-1.2 1.3-1.9 1.4-.5.1-1.2.1-1.9-.1a13 13 0 0 1-5.6-4.6c-.6-.9-1-1.9-1-2.8 0-1 .5-1.7 1-2 .2-.2.4-.3.6-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2 0 .4-.1.5l-.4.5c-.1.2-.3.3-.1.6.5.9 1.1 1.6 2 2.2.3.2.5.2.7 0l.7-.8c.2-.2.3-.2.6-.1l1.8.9c.3.1.4.2.4.4.1.2.1.7-.1 1.4Z"></path></svg>
      וואטסאפ מהיר
    </a>
    <a class="btn-call" href="${escapeAttr(telHref)}" aria-label="חיוג לסוכן"${pidAttr}${fairAttr('call')}>
      ${ICON.call}<span>חייגו</span>
    </a>
    <p class="contact-note">הפנייה מגיעה ליועץ/ת הנדל״ן של הנכס בלבד. שוק נדל״ן אינו מעביר את הפרטים לאף גורם אחר.</p>`;
}

/* ---------- "אפשרויות מימון" בשורת השמירה והשיתוף (7.11.2026) ----------
   לא יכולת חדשה אלא פתח למחשבון שכבר בדף (#calcCard, עם מחיר הנכס): גלילה אליו ופוקוס על
   סליידר ההון העצמי. ההשראה: כפתור Financing בכרטיס של eretzly.com. הכפתור סטטי ב-
   property.html (‏#finBtn, ‏.prop-fin) ומוסתר עד כאן; במודעת השכרה המחשבון כולו יורד, ולכן גם
   הכפתור. ישב קודם מתחת לכפתורי הקשר ("כמה מזומן ומשכנתא צריך לנכס הזה?") וקרוב מדי למחשבון. */
function initFinBtn(p){
  const btn = document.getElementById('finBtn');
  if (!btn) return;
  btn.hidden = !p || p.deal_type === 'rent';
  if (btn.dataset.bound) return;
  btn.dataset.bound = '1';
  btn.addEventListener('click', ()=>{
    const card = document.getElementById('calcCard');
    if (!card) return;
    card.scrollIntoView({ behavior:'smooth', block:'start' });
    setTimeout(()=> document.getElementById('calcEquity')?.focus({ preventScroll:true }), 450);
  });
}

/* ---------- עסקאות אחרונות בסביבה (6.11.2026, PR B) ----------
   property_recent_deals במסד (20271106130000): עד 5 עסקאות רשמיות מאותו סוג
   (same_type של cma_deal_pool) ברדיוס 2,000 מ' ו-24 חודשים, רחוב בלבד.
   עובדות, בלי "מעל/מתחת למחיר": המחיר למ"ר של הנכס וחציון העסקאות מוצגים
   זה ליד זה והגולש/ת משווה. הפונקציה חסרה (האתר עלה לפני המיגרציה) או
   נכשלת - הבלוק נשאר מוסתר. docs/cma.md. */
/* מקום העסקאות לפי רוחב: בטלפון (עמודה אחת) הן איבר ברשת אחרי עמודת הצד, כלומר מתחת למחשבון המשכנתא; מ-760px
   (שתי עמודות) הן עוברות לסוף עמודת התוכן. כאיבר בשורה השנייה של הרשת הן התחילו רק אחרי סוף עמודת הצד, ומעליהן
   נשאר חלל לבן כשהיא ארוכה מהתוכן (ההערה ליד .content-col ב-property.html) */
(function placeDeals(){
  /* scripts/property_hero_video_test.ts מריצה את הקובץ עם document חלקי, בלי querySelector ובלי matchMedia */
  if (typeof document.querySelector !== 'function' || typeof matchMedia !== 'function') return;
  const deals = document.getElementById('dealsSection'), grid = document.querySelector('.content-grid');
  const main = document.querySelector('.content-col .main-col');
  if (!deals || !grid || !main) return;
  const mq = matchMedia('(min-width:760px)');
  const put = ()=>{ const to = mq.matches ? main : grid; if (deals.parentElement !== to) to.appendChild(deals); };
  put();
  mq.addEventListener ? mq.addEventListener('change', put) : mq.addListener(put);
})();

async function loadRecentDeals(p){
  const sec = document.getElementById('dealsSection');
  if (!sec || !p || p.deal_type === 'rent' || !window.supabase) return;
  try{
    const { data, error } = await sbClient().rpc('property_recent_deals', { p_property_id: p.id });
    if (error || !Array.isArray(data) || !data.length) return;
    renderRecentDeals(p, data);
  } catch(e){ /* הבלוק נשאר מוסתר */ }
}
function renderRecentDeals(p, rows){
  const body = document.getElementById('dealsBody');
  const month = (d)=>{ const dt = new Date(d); return isNaN(dt) ? '' : String(dt.getMonth() + 1).padStart(2, '0') + '/' + dt.getFullYear(); };
  body.innerHTML = rows.map(r => `<tr>
    <td>${escapeHtml(month(r.sold_month))}</td>
    <td>${escapeHtml(r.street ? 'רח׳ ' + r.street : (r.city || ''))}</td>
    <td>${r.rooms ? escapeHtml(String(Number(r.rooms))) : '-'}</td>
    <td>${r.size_sqm ? escapeHtml(String(Math.round(r.size_sqm))) : '-'}</td>
    <td class="num">${nis(r.sale_price)} ₪</td>
    <td>${r.price_per_sqm ? nis(r.price_per_sqm) + ' ₪' : '-'}</td>
  </tr>`).join('');
  const per = rows.map(r => Number(r.price_per_sqm)).filter(n => n > 0).sort((a, b)=> a - b);
  const cmp = document.getElementById('dealsCompare');
  const chips = [];
  if (per.length >= 3){
    const mid = per.length >> 1;
    const med = per.length % 2 ? per[mid] : (per[mid - 1] + per[mid]) / 2;
    chips.push(`חציון ${per.length} העסקאות: ${nis(med)} ₪ למ״ר`);
    // אותו מספר שמוצג בגלולות הנכס (price_per_sqm, או המחיר עצמו כשהוא למ"ר)
    const ppsqm = ppsqmOf(p);
    if (ppsqm > 0) chips.push(`הנכס הזה: ${nis(ppsqm)} ₪ למ״ר (לפי המחיר המבוקש)`);
  }
  cmp.innerHTML = chips.map(t => `<span>${escapeHtml(t)}</span>`).join('');
  cmp.hidden = !chips.length;
  document.getElementById('dealsSection').hidden = false;
}

/* ---------- מרחק מהעיר המרכזית של השוק (6.11.2026, PR B) ----------
   לנכס ביישוב שאינו העיר המרכזית: "כ-12 ק״מ מעפולה". השוק לפי הקואורדינטות
   (ShukMarkets.locate), המרכז הוא center של השוק (מסגור, לא "מרכז העיר";
   assets/markets.js) - ולכן בעיגול לק״מ שלם ורק מ-2 ק״מ. */
function renderMarketDistance(p, el){
  const M = window.ShukMarkets;
  if (!M || !el || !p || !p.lat || !p.lng || !p.city) return;
  let m = null;
  try { m = M.locate ? M.locate(Number(p.lat), Number(p.lng)) : null; } catch(e){ m = null; }
  // העיר המרכזית בכל כתיב ("קריית אתא" ב-markets.js, "קרית אתא" במסד). לא places:
  // שם יושבים גם יישובי הסביבה, וכפר תבור כן מקבל "כ-15 ק״מ מעפולה"
  const normCity = (s)=> String(s || '').replace(/קריית/g, 'קרית').replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();
  if (!m || !m.city || !m.center || normCity(p.city) === normCity(m.city)) return;
  let km = null;
  try { km = M.km ? M.km(Number(p.lat), Number(p.lng), m.center[0], m.center[1]) : null; } catch(e){ km = null; }
  if (!(km >= 2)) return;
  const span = document.createElement('span');
  span.className = 'prop-dist';
  span.textContent = ' · כ-' + Math.round(km) + ' ק״מ מ' + m.city;
  el.appendChild(span);
}

/* ---------- גודל טקסט (6.11.2026, PR B) ----------
   נשמר במכשיר בלבד (sk_text_size); חל על עמודת התוכן דרך html[data-text]. */
(function initTextSize(){
  const btn = document.getElementById('textSizeBtn');
  if (!btn) return;
  let on = false;
  try { on = localStorage.getItem('sk_text_size') === 'lg'; } catch(e){ on = false; }
  const apply = ()=>{
    if (on) document.documentElement.setAttribute('data-text', 'lg');
    else document.documentElement.removeAttribute('data-text');
    btn.setAttribute('aria-pressed', String(on));
  };
  apply();
  btn.addEventListener('click', ()=>{
    on = !on;
    try { localStorage.setItem('sk_text_size', on ? 'lg' : 'base'); } catch(e){ /* אחסון חסום */ }
    apply();
  });
})();

/* ---------- שמירה (§6, v10 בלבד) ----------
   אותה רשימה של "המועדפים" בהחלקה ובבועה: ‏sk_swipe_likes, מזהים, החדש בסוף,
   200 אחרונים. לשונית אחרת מתעדכנת מאירוע storage; הבועה באותה לשונית -
   דרך LikesBubble.sync(). */
function loadLikes(){
  if (window.ShukLikes) return ShukLikes.list();
  try { return (JSON.parse(localStorage.getItem('sk_swipe_likes') || '[]') || []).filter(Boolean); }
  catch(e){ return []; }
}
function initSave(id){
  if (!document.documentElement.classList.contains('beta-hero')) return;
  const btns = [document.getElementById('saveBtn'), document.getElementById('sbSaveBtn')].filter(Boolean);
  const paint = ()=>{
    const saved = loadLikes().indexOf(id) >= 0;
    btns.forEach(b => {
      b.setAttribute('aria-pressed', String(saved));
      b.setAttribute('aria-label', saved ? 'שמירה, נשמר במועדפים' : 'שמירה');
    });
  };
  btns.forEach(b => { b.onclick = ()=>{
    let saved;
    if (window.ShukLikes) saved = ShukLikes.toggle(id);   // קריאה טרייה, תקרת 200, ומשדר shuk-likes
    else {
      const list = loadLikes().filter(x => x !== id);
      saved = list.length === loadLikes().length;
      if (saved) list.push(id);
      try { localStorage.setItem('sk_swipe_likes', JSON.stringify(list.slice(-200))); } catch(e){}
    }
    paint();
    if (window.LikesBubble) LikesBubble.sync();
    showToast(saved ? 'נשמר במועדפים' : 'הוסר מהמועדפים');
    if (window.shukTrack) shukTrack('property_save_toggle', { property_id: id, saved });
  }; });
  window.addEventListener('storage', e => { if (e.key === 'sk_swipe_likes') paint(); });
  // אותה לשונית: הסרה בפאנל שבכותרת (‏likes-bubble.js) משנה את הכפתור מיד
  window.addEventListener('shuk-likes', paint);
  paint();
}

/* ---------- שיתוף ----------
   ‏navigator.share קיים בכל דפדפני המובייל ומוביל ישירות לוואטסאפ של
   הגולש/ת; בדסקטופ נופלים להעתקת הקישור. */
document.getElementById('shareBtn').addEventListener('click', async ()=>{
  const url = window.location.href;
  const title = currentProperty?.title || 'נכס בשוק נדל״ן';
  try{
    if (navigator.share){
      await navigator.share({ title, url });
      /* אחרי ה-await ולא לפניו: תפריט שיתוף שנסגר בלי לשתף זורק AbortError
         ומטופל למטה, ולכן ביטול לא נספר כשיתוף. */
      if (window.shukTrack) shukTrack('share', { method:'web_share', item_name: title });
      return;
    }
    await navigator.clipboard.writeText(url);
    if (window.shukTrack) shukTrack('share', { method:'copy_link', item_name: title });
    showToast('הקישור לנכס הועתק');
  } catch(e){
    if (e && e.name === 'AbortError') return; // הגולש/ת ביטל/ה את תפריט השיתוף
    showToast('לא הצלחנו לשתף - אפשר להעתיק את הכתובת מהדפדפן');
  }
});

/* ---------- Mortgage calculator, price pre-filled from this property ----------
   בניגוד למחשבון בדף הבית, כאן מחיר הנכס אינו נתון לבחירה — הוא המחיר של
   הנכס שבעמוד. לכן הסליידר היחיד הוא ההון העצמי, והטווח שלו נגזר מהמחיר
   ברגע שהנכס נטען.                                                        */
const nis = n => Math.round(n).toLocaleString('he-IL');

function paintRange(el){
  const min = parseFloat(el.min) || 0, max = parseFloat(el.max) || 100;
  const pct = max > min ? ((parseFloat(el.value) - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--p', pct.toFixed(2) + '%');
}

// טווח ההון העצמי נקבע לפי הנכס: אין טעם לאפשר 3 מיליון הון עצמי על דירה
// ב-900 אלף. ברירת המחדל היא 25% מהמחיר — הון עצמי מינימלי לדירה יחידה.
function syncEquityRangeToProperty(){
  const price = Number(currentProperty?.price) || 0;
  const equityEl = document.getElementById('calcEquity');
  if (price <= 0) return;
  equityEl.max = Math.round(price);
  equityEl.step = Math.max(1000, Math.round(price / 200 / 1000) * 1000);
  equityEl.value = Math.round(price * 0.25);
}

function updateCalculator(){
  if (!currentProperty) return;
  const price = Number(currentProperty.price) || 0;
  const equityEl = document.getElementById('calcEquity');
  const equity = parseFloat(equityEl.value) || 0;
  const annualRate = parseFloat(document.getElementById('calcRate').value) || 0;
  const years = parseFloat(document.getElementById('calcYears').value) || 1;

  paintRange(equityEl);
  document.getElementById('calcPriceLabel').textContent = nis(price) + ' ₪';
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

  const warn = document.getElementById('ltvWarn');
  // התקרה לפי מה שנבחר ב"כמה מזומן": דירה יחידה 75%, דירה נוספת 50%
  const capKey = cashBuyer === 'extra' ? 'investment' : 'single';
  const capPct = Math.round(LTV_THRESHOLDS[capKey] * 100);
  warn.textContent = (ltvPct > capPct)
    ? `אחוז המימון הנדרש (${ltvPct}%) חורג מהתקרה המקובלת ל${cashBuyer === 'extra' ? 'דירה נוספת' : 'דירה יחידה'} (${capPct}%)`
    : '';
  updateCashNeeded(price, equity);
}

/* ---------- "כמה מזומן צריך להביא" (6.11.2026, PR B) ----------
   השאלה שקודמת ל"כמה אחזיר בחודש": הון עצמי + מס רכישה + עו״ד + תיווך +
   פתיחת תיק. ההשראה: גיליון ה-Financing של eretzly.com ("your own cash,
   total"). docs/mortgage-leads.md.

   החישוב והמדרגות ב-assets/purchase-costs.js (‏PurchaseCosts), משותפים למחשבון
   של דף הבית: מדרגות מס הרכישה (קפואות עד 15.1.2028, לעדכן ב-16.1.2028) יושבות
   רק שם. נטען כ-<script> רגיל לפני הקובץ הזה; אם לא נטען, הבלוק פשוט מוסתר
   והמחשבון נשאר עובד. */
let cashBuyer = 'single';

function updateCashNeeded(price, equity){
  const box = document.getElementById('calcCash');
  if (!box || !currentProperty) return;
  // מחיר למ"ר אינו מחיר הנכס: מס, עו"ד ותיווך על 12,000 ₪ היו שטות. הבלוק יורד
  // וגם בנכס מסחרי ובמגרש: מדרגות מס הרכישה הן של דירת מגורים בלבד (מסחרי וקרקע - 6% קבוע),
  // והצגתן הייתה מורידה מאות אלפי שקלים מהמזומן הנדרש
  const notHome = currentProperty.category === 'commercial' || isLandProperty(currentProperty);
  if (!window.PurchaseCosts || !(price > 0) || notHome || priceUnitOf(currentProperty) === 'sqm'){ box.hidden = true; return; }
  box.hidden = false;
  // נכס ביריד הבתים הפתוחים נמכר בלי עמלת תיווך (assets/open-house.js)
  // וכך גם "חדש מקבלן - ללא עמלת תיווך" (properties.no_broker_fee, נבחר בטופס הנכס): שיווק ישיר מהקבלן
  // נמכר בלי דמי תיווך לקונה, והשורה יורדת לגמרי. "חדש מקבלן" רגיל נשאר עם דמי תיווך: יועץ/ת שאינו/ה
  // המשווק/ת של הקבלן גובה אותם (תומר, 2.12.2026). בלי העמודה (האתר עלה לפני המיגרציה) השורה מוצגת
  // הדגל תקף רק יחד עם "חדש מקבלן": כותב אחר (גבריאלה, ייבוא) יכול לשנות את המצב ולהשאיר אותו דלוק
  const fromBuilder = currentProperty.no_broker_fee === true && currentProperty.condition === 'new_from_contractor';
  const inFair = !!(window.OpenHouse && OpenHouse.live(currentProperty));
  const noFee = fromBuilder || inFair;
  const c = PurchaseCosts.breakdown({ price, equity, buyer: cashBuyer, noBrokerFee: noFee });
  document.getElementById('calcCashTotal').textContent = nis(c.total);
  document.getElementById('cashEquity').textContent = nis(c.equity) + ' ₪';
  document.getElementById('cashTax').textContent = c.tax ? nis(c.tax) + ' ₪' : '0 ₪ (פטור במדרגה הראשונה)';
  document.getElementById('cashLawyer').textContent = nis(c.lawyer) + ' ₪';
  // ביריד הבתים הפתוחים השורה נשארת עם 0 ₪, כמו בשאר נכסי היריד
  document.getElementById('cashBrokerRow').hidden = fromBuilder && !inFair;
  document.getElementById('cashBroker').textContent = noFee ? '0 ₪ (ללא עמלת תיווך)' : nis(c.broker) + ' ₪';
  document.getElementById('cashBankRow').hidden = !c.bank;
  document.getElementById('cashBank').textContent = nis(c.bank) + ' ₪';
  document.getElementById('calcCashFine').textContent =
    `מס רכישה לפי מדרגות ${PurchaseCosts.TAX_AS_OF} ל${cashBuyer === 'single' ? 'דירה יחידה' : 'דירה נוספת'}; ${fromBuilder && !inFair ? 'שכר טרחת עו״ד לפי שיעור מקובל, ובפועל לפי ההסכם. הנכס נמכר ישירות מהקבלן, ללא דמי תיווך.' : 'עו״ד ותיווך לפי שיעורים מקובלים, ובפועל לפי ההסכם.'} הערכה בלבד, לא ייעוץ מס.`;
}
document.querySelectorAll('.calc-buyer button[data-buyer]').forEach(b => {
  b.addEventListener('click', ()=>{
    cashBuyer = b.dataset.buyer;
    document.querySelectorAll('.calc-buyer button[data-buyer]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    updateCalculator();
  });
});
['calcEquity','calcRate','calcYears'].forEach(id=>{
  document.getElementById(id).addEventListener('input', updateCalculator);
});
/* כפתורי ‎−/+‎. clamp ל-min/max ועיגול לפי ה-step כדי שלא ייווצרו שאריות
   float כמו 4.800000000000001. */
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

/* ---------- בלון ליד ייעוץ משכנתאות ----------
   זהה לבלון שבדף הבית, עם הבדל אחד מהותי: הליד נושא איתו את property_id
   ו-source='property_page'. ליד שנולד מול נכס ספציפי הוא ליד אחר מבחינת
   היועצ/ת, וזה מה שהיא רואה במדף לפני שהיא משלמת.                       */
const MORTGAGE_LEAD_FUNCTION_URL = SUPABASE_URL + '/functions/v1/mortgage-lead-intake';

const mleadModal   = document.getElementById('mleadModal');
const mleadForm    = document.getElementById('mleadForm');
const mleadDone    = document.getElementById('mleadDone');
const mleadErrorEl = document.getElementById('mleadError');
let mleadSnapshot = {};

// המספר שעל המסך הוא המספר שנשלח — קריאה חוזרת לנוסחה רק תפתח פתח לסטייה
function mleadMonthlyFromDisplay(){
  const digits = document.getElementById('calcMonthly').textContent.replace(/[^\d]/g, '');
  return digits ? Number(digits) : null;
}

function mleadOpen(){
  const price  = Number(currentProperty?.price) || 0;
  const equity = parseFloat(document.getElementById('calcEquity').value) || 0;
  const loan   = Math.max(price - equity, 0);
  mleadSnapshot = {
    property_price: price,
    equity: equity,
    interest_rate: parseFloat(document.getElementById('calcRate').value) || null,
    years: parseInt(document.getElementById('calcYears').value, 10) || null,
    monthly_payment: mleadMonthlyFromDisplay(),
    property_id: currentProperty?.id || null,
    source: 'property_page',
  };
  const ltv = price > 0 ? Math.round((loan/price)*100) : 0;
  document.getElementById('mleadRecap').textContent =
    `${currentProperty?.title || 'הנכס'} · ${nis(price)} ₪ · הון עצמי ${nis(equity)} ₪ · ` +
    `${ltv}% מימון · ${mleadSnapshot.years} שנים בריבית ${mleadSnapshot.interest_rate}%`;
  mleadErrorEl.textContent = '';
  // "יש ברשותי דירה" מתחיל ממה שנבחר במחשבון (דירה יחידה / נוספת), עד שהגולש/ת נגע/ה בו
  if (!mleadOwnsTouched) document.getElementById('mleadOwns').checked = cashBuyer === 'extra';
  mleadStep(1);
  mleadModal.classList.add('open');
  document.getElementById('mleadOwns').focus();
}
function mleadClose(){ mleadModal.classList.remove('open'); }
let mleadOwnsTouched = false;
document.getElementById('mleadOwns').addEventListener('change', ()=>{ mleadOwnsTouched = true; });

/* שני שלבים: הבקשה (מה היועץ/ת צריך/ה לדעת) ואז הפרטים. אותו payload. */
function mleadStep(n){
  mleadForm.querySelectorAll('.form-step').forEach(el => { el.hidden = el.dataset.step !== String(n); });
  document.getElementById('mleadNextBtn').hidden = n !== 1;
  document.getElementById('mleadSubmitBtn').hidden = n !== 2;
  document.getElementById('mleadBackBtn').hidden = n !== 2;
}
document.getElementById('mleadNextBtn').addEventListener('click', ()=>{
  mleadStep(2);
  document.getElementById('mleadName').focus();
});
document.getElementById('mleadBackBtn').addEventListener('click', ()=> mleadStep(1));

document.getElementById('mleadOpenBtn').addEventListener('click', ()=>{
  if (!currentProperty){ showToast('הנכס עדיין נטען, נסו שוב בעוד רגע'); return; }
  mleadOpen();
});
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

  // אותן בדיקות רצות שוב ב-Edge Function — כאן רק כדי לחסוך הלוך-ושוב לשרת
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
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({
        full_name, phone, email,
        owns_property: document.getElementById('mleadOwns').checked,
        ...mleadSnapshot,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'שגיאה');
    /* רק אחרי שהשרת אישר. ליד שנכשל בשליחה אינו ליד. */
    if (window.shukTrack) shukTrack('generate_lead', { form_id: 'mortgage', is_duplicate: !!data.duplicate });
    mleadForm.hidden = true;
    mleadDone.hidden = false;
  } catch(err){
    console.error('mortgage-lead-intake failed:', err);
    mleadErrorEl.textContent = 'השליחה נכשלה - בדקו חיבור לאינטרנט ונסו שוב';
    btn.textContent = originalLabel;
    btn.disabled = false;
  }
});

/* ---------- שאלה לעורך דין ---------- */
/* אותה צורה כמו בלון המשכנתא: שני שלבים (השאלה, אחר כך הפרטים), ואז שלב שלישי שהוא האימות: הפונה שולח/ת הודעת
   וואטסאפ מוכנה מהנייד שהזין/ה, והליד עולה למדף העו"ד רק אחרי שהשרת אישר. הדף שואל את השרת ("אומת?") ולא מניח
   שהכפתור נלחץ. כל הכללים (נייד, אורכים, העיר מהנכס, ליד פתוח אחד לטלפון, בלם הצפה) בשרת. docs/lawyer-leads.md. */
const LQ_FUNCTION_URL = SUPABASE_URL + '/functions/v1/lawyer-lead-intake';
const lqModal   = document.getElementById('lqModal');
const lqForm    = document.getElementById('lqForm');
const lqWait    = document.getElementById('lqWait');
const lqDone    = document.getElementById('lqDone');
const lqErrorEl = document.getElementById('lqError');
let lqPoll = null;

const LQ_ERRORS = {
  invalid_name: 'נא להזין שם מלא',
  invalid_phone: 'נא להזין מספר נייד ישראלי (למשל 050-1234567)',
  invalid_email: 'נא להזין כתובת אימייל תקינה, או להשאיר ריק',
  invalid_question: 'נא לכתוב שאלה של 10 תווים לפחות',
  property_not_found: 'הנכס אינו זמין כרגע לשאלות',
  rate_limited: 'נשלחו הרבה בקשות בזמן קצר. נסו שוב מאוחר יותר.',
  try_again: 'לא הצלחנו לקלוט כרגע. נסו שוב בעוד רגע.',
};

function lqStep(n){
  lqForm.querySelectorAll('.form-step').forEach(el => { el.hidden = el.dataset.step !== String(n); });
  document.getElementById('lqNextBtn').hidden = n !== 1;
  document.getElementById('lqSubmitBtn').hidden = n !== 2;
  document.getElementById('lqBackBtn').hidden = n !== 2;
}
function lqStopPolling(){ if (lqPoll){ clearInterval(lqPoll); lqPoll = null; } }
function lqOpen(){
  lqStopPolling();
  lqForm.hidden = false; lqWait.hidden = true; lqDone.hidden = true;
  document.getElementById('lqRecap').textContent = currentProperty?.title || 'הנכס';
  lqErrorEl.textContent = '';
  // אחרי שליחה קודמת הכפתור נשאר "שולח…" ומושבת; פתיחה מחדש (לתיקון) חייבת להחזיר אותו
  const lqBtn = document.getElementById('lqSubmitBtn');
  lqBtn.disabled = false;
  lqBtn.textContent = 'שליחה ואימות בוואטסאפ';
  lqStep(1);
  lqModal.classList.add('open');
  document.getElementById('lqQuestion').focus();
}
function lqClose(){ lqStopPolling(); lqModal.classList.remove('open'); }

function lqShowDone(text){
  lqStopPolling();
  lqForm.hidden = true; lqWait.hidden = true; lqDone.hidden = false;
  if (text) document.getElementById('lqDoneText').textContent = text;
}

/* שואלים את השרת כל 3 שניות עד 10 דקות. אחרי זה הליד נשאר pending עד 30 דקות מהבקשה, והכפתור עדיין עובד */
function lqStartPolling(leadId){
  lqStopPolling();
  const startedAt = Date.now();
  lqPoll = setInterval(async ()=>{
    if (Date.now() - startedAt > 10 * 60 * 1000){
      lqStopPolling();
      document.getElementById('lqWaitStatus').textContent = 'עדיין לא קיבלנו את ההודעה. אם שלחתם אותה, היא תיקלט ותקבלו אישור בוואטסאפ.';
      return;
    }
    try{
      const res = await fetch(LQ_FUNCTION_URL, {
        method:'POST',
        headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + SUPABASE_ANON_KEY },
        body: JSON.stringify({ action:'status', lead_id: leadId }),
      });
      const data = await res.json();
      if (res.ok && data.verified === true) lqShowDone();
    } catch(_){ /* ניסיון נוסף בסבב הבא */ }
  }, 3000);
}

document.getElementById('lqOpenBtn').addEventListener('click', ()=>{
  if (!currentProperty){ showToast('הנכס עדיין נטען, נסו שוב בעוד רגע'); return; }
  lqOpen();
});
document.getElementById('lqCloseBtn').addEventListener('click', lqClose);
lqModal.addEventListener('click', (e)=>{ if (e.target === lqModal) lqClose(); });
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape' && lqModal.classList.contains('open')) lqClose();
});
document.getElementById('lqNextBtn').addEventListener('click', ()=>{
  const q = document.getElementById('lqQuestion');
  const bad = q.value.trim().length < 10;
  q.classList.toggle('invalid', bad);
  if (bad){ lqErrorEl.textContent = ''; showToast(LQ_ERRORS.invalid_question); q.focus(); return; }
  lqStep(2);
  document.getElementById('lqName').focus();
});
document.getElementById('lqBackBtn').addEventListener('click', ()=> lqStep(1));

lqForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const nameEl = document.getElementById('lqName');
  const phoneEl = document.getElementById('lqPhone');
  const emailEl = document.getElementById('lqEmail');
  const full_name = nameEl.value.trim();
  const phone = phoneEl.value.trim();
  const email = emailEl.value.trim();
  const phoneDigits = phone.replace(/\D/g, '');
  const bad = {
    name: full_name.length < 2,
    phone: !/^(972|0)?5\d{8}$/.test(phoneDigits),
    email: email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
  };
  nameEl.classList.toggle('invalid', bad.name);
  phoneEl.classList.toggle('invalid', bad.phone);
  emailEl.classList.toggle('invalid', bad.email);
  if (bad.name)  { lqErrorEl.textContent = LQ_ERRORS.invalid_name; nameEl.focus(); return; }
  if (bad.phone) { lqErrorEl.textContent = LQ_ERRORS.invalid_phone; phoneEl.focus(); return; }
  if (bad.email) { lqErrorEl.textContent = LQ_ERRORS.invalid_email; emailEl.focus(); return; }
  lqErrorEl.textContent = '';

  const btn = document.getElementById('lqSubmitBtn');
  const originalLabel = btn.textContent;
  btn.textContent = 'שולח…';
  btn.disabled = true;
  try{
    const res = await fetch(LQ_FUNCTION_URL, {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({
        action:'submit',
        property_id: currentProperty?.id || null,
        question: document.getElementById('lqQuestion').value.trim(),
        full_name, phone, email,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error){
      lqErrorEl.textContent = LQ_ERRORS[data.error] || 'השליחה נכשלה, נסו שוב';
      btn.textContent = originalLabel; btn.disabled = false;
      return;
    }
    if (data.verified){
      // כבר יש שאלה פתוחה מהטלפון הזה, והיא אומתה: אין מה לאמת שוב
      lqShowDone('כבר יש לכם שאלה פתוחה אצלנו, והיא הועברה לעורכי דין מהאזור.');
      return;
    }
    const waBtn = document.getElementById('lqWaBtn');
    waBtn.href = data.wa_url;
    lqForm.hidden = true; lqWait.hidden = false;
    document.getElementById('lqWaitStatus').textContent = 'ממתינים לאימות…';
    lqStartPolling(data.lead_id);
  } catch(err){
    console.error('lawyer-lead-intake failed:', err);
    lqErrorEl.textContent = 'השליחה נכשלה - בדקו חיבור לאינטרנט ונסו שוב';
    btn.textContent = originalLabel; btn.disabled = false;
  }
});

/* ---------- Inquiry form ---------- */
/* שני שלבים בטופס הפנייה (6.11.2026, PR B): קודם הבקשה, אחר כך הפרטים.
   ההשראה: "Request a Call" ו-"Ask a Lawyer" של eretzly.com. אותו payload. */
function inquiryStep(n){
  document.querySelectorAll('#inquiryForm .form-step').forEach(el => { el.hidden = el.dataset.step !== String(n); });
}
document.getElementById('inquiryNext').addEventListener('click', ()=>{
  inquiryStep(2);
  document.getElementById('inqName').focus({ preventScroll:true });
});
document.getElementById('inquiryBack').addEventListener('click', ()=> inquiryStep(1));
// הודעת בקשת התמונות שנמחקה או שוכתבה ביד אינה בקשת תמונות עוד
document.getElementById('inqMessage').addEventListener('input', ()=>{
  if (inquirySource !== 'photo_request' || !window.NoPhoto || !currentProperty) return;
  const auto = NoPhoto.STR.msg(currentProperty.title || 'הנכס');
  if (document.getElementById('inqMessage').value.trim() !== String(auto).trim()) inquirySource = '';
});
document.querySelectorAll('.inq-quick button[data-quick]').forEach(b => {
  b.addEventListener('click', ()=>{
    document.querySelectorAll('.inq-quick button[data-quick]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const box = document.getElementById('inqMessage');
    // הבקשה המהירה מחליפה רק טקסט אוטומטי; מה שהגולש/ת כתב/ה ביד נשאר
    if (!box.value.trim() || box.value.startsWith(INQUIRY_AUTO_PREFIX) || [...document.querySelectorAll('.inq-quick button[data-quick]')].some(x => x.dataset.quick === box.value.trim())) box.value = b.dataset.quick;
    inquirySource = '';   // בקשה מהירה אינה בקשת תמונות
    inquiryStep(2);
    document.getElementById('inqName').focus({ preventScroll:true });
  });
});

document.getElementById('inquiryForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  if (!currentProperty){ showToast('הנכס עדיין נטען, נסו שוב בעוד רגע'); return; }
  const btn = document.getElementById('inquirySubmit');
  const feedback = document.getElementById('inquiryFeedback');
  const original = btn.textContent;
  btn.disabled = true; btn.textContent = 'שולח…'; feedback.textContent = '';
  try{
    const res = await fetch(INQUIRY_FUNCTION_URL, {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify({
        property_id: currentProperty.id,
        name: document.getElementById('inqName').value,
        phone: document.getElementById('inqPhone').value,
        message: document.getElementById('inqMessage').value || null,
        ...(inquirySource ? { source: inquirySource } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'שגיאה');
    feedback.style.color = 'var(--teal)';
    feedback.textContent = 'הפנייה נשלחה. הפרטים יועברו למפרסם המודעה';
    /* רק אחרי שהשרת אישר. ליד שנכשל בשליחה אינו ליד. */
    if (window.shukTrack) shukTrack('generate_lead', {
      form_id: inquirySource === 'photo_request' ? 'photo_request' : 'property_inquiry',
      item_name: currentProperty.title || '',
      value: Number(currentProperty.price) || 0,
      currency: 'ILS',
      is_duplicate: !!data.duplicate,
    });
    /* אותם פרטים לא נשאלים שוב באותו נכס — גם לא בטופס ההדמיה */
    rememberContact(
      document.getElementById('inqName').value.trim(),
      document.getElementById('inqPhone').value.trim(),
      currentProperty.id
    );
    document.getElementById('inquiryForm').reset();
    inquiryStep(1);
    document.querySelectorAll('.inq-quick button[data-quick]').forEach(x => x.removeAttribute('aria-pressed'));
    inquirySource = '';
    // reset מחזיר את השדות לערך שב-HTML (ריק) — ההודעה המוכנה והפרטים
    // השמורים נכתבים שוב
    prefillInquiryMessage(currentProperty);
    prefillInquiryContact();
  } catch(err){
    console.error(err);
    feedback.style.color = 'var(--brick)';
    feedback.textContent = 'שגיאה בשליחה - נסו שוב';
  } finally {
    setTimeout(()=>{ btn.disabled = false; btn.textContent = original; }, 400);
  }
});

initVisualizationForm();
initOwnerLeadForm();
loadProperty();
