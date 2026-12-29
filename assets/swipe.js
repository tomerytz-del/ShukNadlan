/* ============================================================
   גלישה בהחלקה (‏/swipe) - רק עם דגל v10 (‏html.beta-hero, ברירת המחדל מ-31.10.2026).
   ‏docs/swipe-mode.md. הסדר בקובץ:
     1. נתונים: הנכסים של השוק, הסוכנים, והכתבות
     2. הסינון לפני ההחלקה (אזור ויישוב, תקציב, חדרים)
     3. החפיסה: SEQ_CONFIG, הכרטיסים, מחוות ומקלדת
     4. גיליון הפרטים: באנר קשר, טופס סגור, פרטי הנכס, CTA דביק
     5. כרטיס הסוף, רשימה ומפה, וההדרכה
   כל אירוע עובר ב-shukTrack, בלי פרטים אישיים.
   ============================================================ */
(function () {
  'use strict';
  /* נחיתה ממודעה ממומנת. עותק אחד: גבריאלה קוראת ל-window.ShukPaidSocial
     (הבועית), וההחלקה לסינון. בלי סקריפט חדש ובלי שינוי סדר הטעינה. */
  window.ShukPaidSocial = function () {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return false; }
    var medium = (q.get('utm_medium') || '').toLowerCase();
    var source = (q.get('utm_source') || '').toLowerCase();
    return medium === 'paid' || source === 'facebook' || source === 'instagram' || source === 'fb' || source === 'ig' || q.has('fbclid');
  };
  var H = document.documentElement;
  if (!H.classList.contains('beta-hero')) return;

  var SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
  var INQUIRY_URL = SUPABASE_URL + '/functions/v1/property-inquiry-intake';
  var SAVED_SEARCH_URL = SUPABASE_URL + '/functions/v1/saved-search-intake';
  /* ‏בלי description ו-marketing_description: שליש ממשקל הרשימה, ומוצגים רק בגיליון (‏loadDesc) */
  var COLS = 'id, price, price_unit, title, rooms, size_sqm, floor, city, city_id, street, address, house_number, ' +
    'property_type, deal_type, category, price_includes_vat, created_at, listed_at, lat, lng, is_promoted, images, features, agent_id, agency_id, listing_number, ' +
    'neighborhood_id, sales_area, open_house, open_house_start, open_house_end, video_url, video_poster_url, agencies!properties_agency_id_fkey(name, slug, logo_url, cover_url), neighborhoods(name,is_planned), ' +
    /* ‏R5-5: הסינון המתקדם שמגיע מדף הבית (‏hf=) */
    'condition, project_status, move_in_soon, move_in_date, mamad_location, storage_location, restrooms_location';
  var PIN_SVG = '<img src="/assets/logo-shuknadlan.svg" alt="" width="27" height="32">';

  /* ‏מתג כיבוי לכרטיסים הממומנים (החלטת A2): כבוי - כל משבצת ממומנת הופכת לנכס,
     גם כש-sponsors מלא, ולכן אין "ממומן", אין sponsored_impression/click ואין ליד
     ממומן. מדליקים רק אחרי שיש מפרסם משלם וצינור ליד שנבדק (‏docs/swipe-mode.md). */
  var SPONSORED_ENABLED = false;
  /* יצירת הדמיה מתוך ההחלקה (חלק 2 §5.3): דלוק מ-6.11.2026, אחרי שהבלם לגולש/ת
     (‏supabase/migrations/20271106160000_visualization_visitor_cap.sql, 10 ב-24 שעות
     לפי מכשיר או IP ב-property-visualize) באוויר. כבוי - הקריאה, שקופית לפני/אחרי
     והסטודיו עובדים גם כך, ובמקום הכפתור יש קישור לדף הנכס. */
  var VIZ_SWIPE_GENERATE = true;

  /* ---------- סדר הכרטיסים (‏seq-v2, חלק 5 §7 - מקור האמת היחיד) ----------
     המקומות סופרים כל כרטיס בחפיסה (1-based). כרטיס שאינו נכס שהגיע זמנו
     ונחסם בכלל הרווח (R1) נדחה עד 6 מקומות ואז נשמט - לעולם לא שניים ברצף.
     ‏sponsors ריק או SPONSORED_ENABLED כבוי = אין כרטיסים ממומנים */
  var SEQ_CONFIG = {
    version: 'seq-v2',
    slots: [
      { at: 6, kind: 'spon_agency', firstSessionAt: 8 },
      { at: 9, kind: 'nc_promo' },
      { at: 12, kind: 'article', longAt: 20 },   // ‏longAt: חפיסה עם 30 נכסים עם תמונה ומעלה
      { at: 16, kind: 'spon_pro' },
      { at: 18, kind: 'seller' },
      { at: 26, kind: 'spon_agency' }
    ],
    cycleEvery: 12,
    cyclePattern: ['spon_any'],
    gap: 3,          // R1: לפחות 3 נכסים בין שני כרטיסים שאינם נכס
    sponGap: 4,      // ולפחות 4 בין שני ממומנים
    deferMax: 6,
    maxSponsored: 3,
    fairBoost: { first: 2, every: 5, max: 6 },   // R3
    /* ממלאים כאן (בעל האתר). משרד/סוכן/ת עצמאי/ת:
         { id, kind:'agency', name, slug, logo, desc, aud:'afula-emek|sale,rent' }
       בעל/ת מקצוע עם סרטון:
         { id, kind:'pro', field:'ייעוץ משכנתאות'|'שמאות'|'עריכת דין'|'הובלות', name, slug, video, poster, mortgage:true|false, aud }
       לעולם לא שם או רישיון של בעל האתר. */
    sponsors: []
  };
  /* R2: כששניים בשלים יחד */
  var SEQ_PRIO = ['deal_pick', 'spon_agency', 'spon_pro', 'spon_any', 'nc_promo', 'seller', 'article', 'advice'];
  /* R8: התוויות של ‎?seqdebug=1‎ */
  var SLOT_LABEL = { property: 'נכס', property_fair: 'נכס · יריד', spon_agency: 'ממומן · משרד', spon_pro: 'ממומן · בעלי מקצוע',
    nc_promo: 'יריד · הזמנה', seller: 'חושבים למכור', article: 'כתבה', advice: 'עצה מגבריאלה', deal_pick: 'בחירת עסקה', np_bridge: 'גשר · בלי תמונות', end: 'כרטיס סיום' };
  var PROMO = { nc_promo: 1, seller: 1, article: 1, advice: 1, deal_pick: 1 };
  /* ‏deal-pick (תומר 1.11.2026): בהחלקה על "כל הנכסים", אחרי 4 נכסים - כרטיס של גבריאלה ששואל מה
     להמשיך לראות (מכירה / השכרה / מסחרי). דילוג, ✕ או החלקה - ממשיכים בכל הנכסים. פעם בביקור,
     ו"לא להציע לי שוב" - לתמיד במכשיר (‏sk_swipe_dealpick_off). ‏docs/swipe-mode.md */
  var DEAL_PICK_AT = 5;
  var DEAL_LABEL = { all: 'כל הנכסים', sale: 'למכירה', rent: 'להשכרה', commercial: 'מסחרי' };

  /* ---------- §5b: "קבלו עצה ממומחה" - כרטיס עצה מגבריאלה בחפיסה (Phase 2) ----------
     **העצות לא אושרו** - הן ממתינות לעורך דין (מס רכישה, תב״ע, שכירות הוגנת) ולתומר (גם
     תנוחות ה-AI). עד אז הכרטיס מופיע רק עם v10 וגם ‎?advice=1‎ בכתובת, בלי זיכרון בדפדפן.
     כרטיס בערך כל 11 נכסים, לעולם לא ראשון, וכל עצה פעם אחת בביקור. הקהל לפי העסקה
     בסינון. התנוחה לכל עצה מהטבלה שבקובץ העצות.
     ‏cut - קצה הגוף בקנבס (שבר מגובה הקנבס), כדי שהחיתוך יישב צמוד לשמאל הכרטיס */
  var ADVICE = {
    sale: { aud: 'לקונים', tips: [
      ['c', 'בקשו נסח טאבו או אישור זכויות עדכני', 'בדקו בעלות, משכנתאות ועיקולים על הנכס, ועברו עליו עם עורך דין.'],
      ['a', 'היתרי בנייה וחריגות', 'ודאו בוועדה המקומית לתכנון ובנייה שהבנוי תואם להיתר, כי חריגות בנייה עלולות לעבור אליכם.'],
      ['b', 'אישור עקרוני למשכנתא', 'קבלו אישור עקרוני מהבנק לפני שמציעים מחיר, כדי לדעת מה התקציב שלכם.'],
      ['a', 'חשבו מס רכישה מראש', 'מס הרכישה תלוי במצב שלכם, למשל אם זו הדירה היחידה. בדקו אותו מראש מול עורך דין או רואה חשבון.'],
      ['e', 'שמאי ובדק בית', 'שמאי מקרקעין בודק אם המחיר תואם לשוק, ובדק בית חושף ליקויים לפני החתימה.']] },
    rent: { aud: 'לשוכרים', tips: [
      ['c', 'קראו את החוזה עד הסוף', 'שימו לב לתקופה, לאופציה ולתנאי היציאה, והתייעצו עם עורך דין כשמשהו לא ברור.'],
      ['a', 'ערבויות וביטחונות', 'סכמו מראש איזה ביטחון נדרש, אצל מי הוא נשמר ומתי הוא מוחזר.'],
      ['d', 'צלמו את הדירה בכניסה', 'תעדו כל פגם בתמונות ובסרטון, ושלחו אותם למשכיר עוד ביום הכניסה.'],
      ['b', 'שכירות הוגנת: הזכויות שלכם', 'לשוכרי דירות למגורים יש זכויות בחוק, כמו דירה ראויה למגורים ותיקון ליקויים בזמן סביר.'],
      ['e', 'מי משלם על תיקונים?', 'קבעו בחוזה מי אחראי על אילו תיקונים, ותוך כמה זמן מטפלים בהם.']] },
    commercial: { aud: 'לעסקים ומשרדים', tips: [
      ['f', 'רישיון עסק לפני חתימה', 'בדקו מול העירייה שאפשר לקבל רישיון עסק לפעילות שלכם בנכס הזה.'],
      ['a', 'ייעוד הנכס בתב״ע', 'ודאו שהתב״ע מתירה את השימוש שלכם, ואם לא, בררו על היתר לשימוש חורג.'],
      ['e', 'ארנונה לפי סיווג', 'סיווג הנכס בעירייה קובע את גובה הארנונה, בררו אותו לפני שמשווים מחירים.'],
      ['c', 'אופציות בחוזה', 'תקופות אופציה ותנאי הארכה שווים כסף, נסחו אותם יחד עם עורך דין.'],
      ['a', 'נגישות ובטיחות אש', 'בדקו מה נדרש מהעסק בנגישות ובכיבוי אש, ומי מממן את ההתאמות.']] }
  };
  var ADVICE_CUT = { d: 80 / 1090 };
  var ADVICE_EVERY = 11;

  var REGION_GROUPS = {
    north: ['afula-emek', 'haifa', 'krayot', 'akko-nahariya', 'karmiel-misgav', 'nof-hagalil-migdal', 'kiryat-shmona', 'safed', 'golan', 'tiberias', 'beit-shean', 'yokneam'],
    center: ['hadera', 'netanya', 'kfar-saba-raanana', 'herzliya', 'tel-aviv', 'ramat-gan', 'bnei-brak-elad', 'petah-tikva', 'holon-bat-yam', 'rishon', 'rehovot', 'modiin', 'lod-ramla', 'jerusalem', 'beit-shemesh', 'samaria', 'binyamin', 'gush-etzion'],
    south: ['ashdod', 'ashkelon', 'kiryat-gat', 'sderot-netivot', 'beer-sheva', 'dimona-arad', 'eilat']
  };

  var Q_SALE = [['מתי מתכננים לקנות?', ['מיידי', 'בחצי שנה הקרובה', 'קודם צריך למכור נכס']], ['יש אישור עקרוני למשכנתא?', ['כן', 'עוד לא', 'לא צריך']]];
  var Q_RENT = [['מתי להיכנס?', ['מיידי', 'חודש-חודשיים', 'בחצי שנה הקרובה']]];
  /* TODO-ASK 28: האפשרויות למסחרי - ההצעה מהאבטיפוס, עד אישור בעל האתר */
  var Q_COMM = [['לאיזה שימוש?', ['משרד', 'חנות', 'מחסן או תעשייה', 'אחר']], ['גודל נדרש', ['עד 100 מ״ר', '100-300 מ״ר', '300+ מ״ר']]];
  var Q_SPON_INTEREST = ['קנייה', 'מכירה', 'השכרה', 'הערכת שווי', 'להתייעץ עם סוכן'];
  var Q_ENTRY_BUY = ['מיידי', 'בחצי שנה הקרובה', 'קודם צריך למכור נכס'];
  var Q_ENTRY_RENT = ['מיידי', 'חודש-חודשיים', 'בחצי שנה הקרובה'];

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return escapeHtml(s == null ? '' : String(s)); };
  /* כינוי מקומי ל-shukTrack של events.js - בשם הזה כדי ש-check_gtm_container.py ימצא את האירועים */
  var shukTrack = function (name, params) { if (window.shukTrack) window.shukTrack(name, params || {}); };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  var params = new URLSearchParams(location.search);
  var DEBUG = params.get('seqdebug') === '1';
  var isDesktop = function () { return window.matchMedia('(min-width:1024px)').matches; };
  // ‏Variant C: הפריסה החדשה של ההחלקה היא בטלפון בלבד (עד 759px, כמו ב-swipe.css)
  var phoneC = function () { return window.matchMedia('(max-width:759px)').matches; };
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. נתונים ---------- */
  var sb = null;
  var all = [];          // כל הנכסים הפעילים בשוק
  var agents = new Map();
  var articles = [];
  var market = (window.CityContext && CityContext.market && CityContext.market()) ||
    (window.ShukMarkets && ShukMarkets.defaultMarket && ShukMarkets.defaultMarket()) || null;
  var marketLabel = (window.CityContext && CityContext.label()) || 'עפולה והעמק';
  // העיר הראשית של השוק - היישוב הראשון ב-places (‏CityContext.name() מחזיר את שם השוק)
  var mainCity = (market && market.places && market.places[0]) || 'עפולה';

  function photos(p) {
    var ok = function (u) { return typeof u === 'string' && (/^https?:\/\//i.test(u.trim()) || /^(\/(?!\/)|assets\/)/i.test(u.trim())); };
    var list = (Array.isArray(p.images) ? p.images : []).filter(ok);
    // נכס בלי תמונות שיש לו סרטון: הפוסטר הוא התמונה (חלק 3 §1)
    return list.length || !ok(p.video_poster_url) ? list : [p.video_poster_url];
  }
  /* ---------- נכס בלי תמונות (סבב 4, חלק 3, ‏assets/no-photo.js) ---------- */
  function hasPhoto(p) { return photos(p).length > 0; }
  function npCtx(p) {
    var a = p.agent_id ? agents.get(p.agent_id) : null;
    return { agent: a || null, agency: p.agencies || null, private: advertiser(p).type === 'private' };
  }
  function npHtml(p, surface) { return window.NoPhoto ? NoPhoto.html(p, npCtx(p), surface) : ''; }
  function npMsg(p) { return window.NoPhoto ? NoPhoto.STR.msg(title(p)) : 'היי, ראיתי את ' + title(p) + ' בשוק הנדל״ן ואשמח לקבל תמונות של הנכס'; }
  /* "רק נכסים עם תמונות": דלוק כברירת מחדל, '0' = כבוי */
  function photosOnlyPref() { return store('sk_swipe_photos_only') !== '0'; }
  function npOrder(list) {
    return list.slice().sort(function (a, b) {
      return (!!b.is_promoted - !!a.is_promoted) || ((Date.parse(b.listed_at || b.created_at || '') || 0) - (Date.parse(a.listed_at || a.created_at || '') || 0));
    });
  }
  /* תמונה מוקטנת מהאחסון (‏render/image). כתובת שאינה מהאחסון שלנו - כמו שהיא.
     ‏data-orig מאפשר חזרה למקור אם ההקטנה נכשלה.
     **תמיד resize=contain** (חלק 6 §0, §4): ‏width לבדו אינו מקטין אלא חותך רצועה
     מהמרכז (ברירת המחדל של Supabase היא cover), ולכן תמונה של 1600×1200 חזרה
     כ-800×1200 - חצי מהתמונה - ולפני ואחרי של אותו זוג נחתכו כל אחד אחרת.
     רוחב של כרטיס מעוגל ל-200 (מטמון), ולא מעל 1600. */
  function sized(u, w) {
    var s = String(u || ''), marker = '/storage/v1/object/public/', at = s.indexOf(marker);
    if (at < 0) return s;
    var path = s.slice(at + marker.length).split(/[?#]/)[0];
    if (w >= 400) w = Math.min(1600, Math.ceil(w / 200) * 200);
    return path ? s.slice(0, at) + '/storage/v1/render/image/public/' + path + '?width=' + w + '&resize=contain&quality=70' : s;
  }
  /* הרוחב שכרטיס צריך: cover לתמונה לאורך (גובה × 0.75) או frame לרוחב (רוחב × 1.22), לפי DPR עד 2 */
  function cardW() {
    var d = $('swDeck'), r = d ? d.getBoundingClientRect() : null, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!r || !r.width) return 1000;
    // ‏R8 (טלפון): תמונה לרוחב ממלאת כרטיס לאורך (cover) - הרוחב לפי הגובה, כדי שהחיתוך יישאר חד
    if (mobileCover(r.width, r.height)) return Math.max(r.height * dpr * 1.6, r.width * dpr);
    return Math.max(r.height * dpr * 0.75, r.width * dpr * 1.22);
  }
  /* ‏R8 (P0, תומר 28.10): בטלפון הכרטיס לאורך, ותמונה לרוחב שהוצגה כרצועה (frame) באמצע
     כרטיס כחול הפכה את "חלון התמונה" לקטן. בטלפון - cover תמיד; במחשב כמו קודם */
  function mobileCover(cw, ch) { return window.innerWidth < 760 && cw && ch && cw / ch < 1; }
  /* התאמה לכל תמונה (חלק 6 §3): לאורך - cover עם 50% 42%; לרוחב או ריבוע - frame (ברוחב
     הכרטיס, ממורכזת לגובה, מעל העתק מטושטש); רזולוציה נמוכה - בלי הגדלה מעבר ל-1.5× */
  function fitMode(nw, nh, cw, ch) {
    if (!nw || !nh || !cw || !ch) return 'cover';
    var r = nw / nh, c = cw / ch, v = Math.min(r, c) / Math.max(r, c);
    if (v >= 0.72) return 'cover';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    /* בכרטיס לאורך רזולוציה נמוכה נמדדת בגובה (שם התמונה נמתחת), בפיקסלים של CSS: תמונה רגילה
       של 1280×720 נמתחת ל-737 בטלפון גבוה - רכה מעט, אבל לא שוב "חלון קטן". ‏low רק מתחת ל-1.5× */
    /* ‏אפשרות E (תומר 30.10): בטלפון תמונה לרוחב מוצגת במלואה כ"חלון" ברוחב מלא בראש
       הכרטיס, מעל העתק מטושטש שלה (‏--win-h ב-fitCard). לאורך - cover כמו קודם. ‏low קודם */
    if (mobileCover(cw, ch)) {
      if (nh * 1.5 < ch) return 'low';
      return r < 0.9 ? 'cover' : 'window';
    }
    return nw * 1.5 / dpr < cw ? 'low' : 'frame';
  }
  /* גובה החלון: הקטן מבין 62% מגובה הכרטיס, והגובה שבו נראים לפחות 60% מרוחב התמונה */
  function windowH(nw, nh, cw, ch) { return Math.round(Math.min(ch * 0.62, cw / ((nw / nh) * 0.6))); }
  /* ‏swipe-smooth P0-1 (31.10): ההתאמה נקבעת **לפני הציור**, ולא באירוע load. ‏WebP מצויר בהדרגה,
     ותמונה שהתאמתה נקבעה רק ב-load הופיעה קודם בחיתוך cover ואז קפצה לחלון.
     ‏RATIO: כתובת המקור → רוחב/גובה. מגיע מהטשטוש (‏sized(u, 40), ‏resize=contain - אותו יחס בכ-1KB),
     מהתמונה עצמה, או מהטעינה מראש. כשהיחס ידוע, ‏cardHtml כותב ‏data-fit ו-‏--win-h כבר ב-HTML.
     כשאינו ידוע: ‏data-fit="pending" - הטשטוש מוצג, התמונה ‏sw-wait (שקופה) עד שהיא מסווגת ומפוענחת.
     ‏SRCW: הרוחב שכבר התבקש לכתובת - אותה כתובת בכל מקום, כלומר מטמון */
  var RATIO = new Map(), SRCW = new Map(), WARM = new Set();
  function noteRatio(u, w, h, exact) {
    if (u && w > 0 && h > 0 && (exact || !RATIO.has(u))) RATIO.set(u, w / h);
  }
  function deckSize() { var d = $('swDeck'); return { w: d ? d.offsetWidth : 0, h: d ? d.offsetHeight : 0 }; }
  /* ‏P0-3: הרוחב לפי הכיוון - חלון או מסגרת ברוחב הכרטיס, ‏cover לפי הגובה (התמונה ממלאת אותו) */
  function wantW(r, cw, ch) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), m = fitMode(r * 4000, 4000, cw, ch);
    if (m === 'window') return cw * dpr;
    if (m === 'frame') return cw * dpr * 1.22;
    return Math.max(cw, ch * r) * dpr;
  }
  function srcW(u) {
    if (SRCW.has(u)) return SRCW.get(u);
    var b = deckSize(), r = RATIO.get(u), w = r && b.w ? wantW(r, b.w, b.h) : cardW();
    SRCW.set(u, w);
    return w;
  }
  function reqW(src) { var m = /[?&]width=(\d+)/.exec(src || ''); return m ? Number(m[1]) : 0; }
  function setFit(card, mode, nw, nh, cw, ch) {
    card.setAttribute('data-fit', mode);
    if (mode === 'window') card.style.setProperty('--win-h', windowH(nw, nh, cw, ch) + 'px');
    else card.style.removeProperty('--win-h');
  }
  /* היחס בלבד, לפני שהתמונה עצמה הגיעה. ‏low נקבע רק מהתמונה (‏fitCard) */
  function fitByRatio(card, r) {
    var w = card.offsetWidth, h = card.offsetHeight;
    if (!w || !h || !r || card.classList.contains('is-ba') || card.hasAttribute('data-vlock')) return;
    setFit(card, fitMode(r * 4000, 4000, w, h), r * 4000, 4000, w, h);
  }
  function fitCard(img) {
    var card = img && img.closest('.sw-card');
    if (!card || card.classList.contains('is-ba') || !img.naturalWidth) return;
    noteRatio(img.getAttribute('data-u'), img.naturalWidth, img.naturalHeight, true);
    if (card.hasAttribute('data-vlock')) { reveal(img); return; }   // כרטיס תחתון של רילס - בפריסה של הסרטון
    // גודל הפריסה ולא getBoundingClientRect: הכרטיס עשוי להיות מוטה או מוגדל (גרירה, נענוע)
    var r = { width: card.offsetWidth, height: card.offsetHeight };
    /* תמונה שהגיעה ברוחב שביקשנו הוקטנה - המקור גדול ממנה, ו"רזולוציה נמוכה" אינה חלה עליה.
       רק תמונה צרה מהבקשה (או המקור עצמו) היא הרזולוציה האמיתית */
    var nw = img.naturalWidth, nh = img.naturalHeight, req = reqW(img.getAttribute('src'));
    var big = req && nw >= req - 2;
    var mode = fitMode(big ? nw * 4 : nw, big ? nh * 4 : nh, r.width, r.height);
    setFit(card, mode, nw, nh, r.width, r.height);
    // רזולוציה נמוכה: הרוחב המוצג לא יותר מפי 1.5 מהמקור (חלק 6 §3)
    img.style.width = mode === 'low' ? Math.round(Math.min(r.width * 0.92, img.naturalWidth * 1.5 / Math.min(window.devicePixelRatio || 1, 2))) + 'px' : '';
  }
  /* תמונה שמוסתרת עד שהיא מסווגת: מופיעה רק אחרי decode, ב-fade של 120ms (‏swipe.css) */
  function reveal(img) {
    if (!img || !img.classList.contains('sw-wait')) return;
    var fin = function () { img.classList.remove('sw-wait'); };
    if (img.decode) img.decode().then(fin, fin); else fin();
  }
  /* הסיווג לפי naturalWidth > 0 (ידוע כבר מהכותרת של הקובץ) בבדיקה של rAF, ולא לפי load */
  function watchFit(img) {
    if (!img || img.tagName !== 'IMG' || img.getAttribute('data-watch') === '1') return;
    img.setAttribute('data-watch', '1');
    var t0 = Date.now();
    (function tick() {
      if (!img.isConnected || img.getAttribute('data-watch') !== '1') return;
      if (img.naturalWidth > 0) { fitCard(img); reveal(img); return; }
      if (Date.now() - t0 < 15000) requestAnimationFrame(tick);
    })();
  }
  /* תמונה שנבנתה בלי src (היחס עוד לא ידוע): מתחילה כשהטשטוש נותן את היחס, או אחרי 1.2 שניות */
  function startMain(img) {
    if (!img || !img.hasAttribute('data-pend')) return;
    img.removeAttribute('data-pend');
    var u = img.getAttribute('data-u'), s = sized(u, srcW(u));
    if (s !== u) img.setAttribute('data-orig', u);
    img.src = s;
    watchFit(img);
  }
  document.addEventListener('load', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG') return;
    if (t.classList.contains('sw-cimg')) { fitCard(t); reveal(t); return; }
    if (t.classList.contains('sw-cblur')) {
      var u = t.getAttribute('data-u'), cd = t.closest('.sw-card'), ci = cd && cd.querySelector('img.sw-cimg');
      noteRatio(u, t.naturalWidth, t.naturalHeight, false);
      // ‏§3.1: רילס שעוד אין לו מטא-דאטה - הניחוש מהפוסטר ברגע שהיחס שלו ידוע
      var rw = cd && cd.querySelector('.sw-reel-wrap[data-vfit=pending]');
      if (rw && RATIO.get(u)) applyReelFit(rw, reelGuess(u), true);
      if (!ci || ci.getAttribute('data-u') !== u) return;
      if (cd.getAttribute('data-fit') === 'pending' && RATIO.get(u)) fitByRatio(cd, RATIO.get(u));
      startMain(ci);
    }
  }, true);
  /* ‏swipe-smooth P0-5 (31.10): 32 מתוך 63 הסרטונים צולמו לרוחב, והם מילאו את הכרטיס ב-cover - כלומר
     נחתכו לרצועה צרה מהאמצע. סרטון לרוחב מוצג עכשיו כחלון באמצע הכרטיס (מרכז ב-42%, כמו תמונה
     לרוחב), בגובה ‏min(62% מהכרטיס, רוחב/יחס × 1.15) - חיתוך קל מהצדדים במקום רצועה של 30% -
     והטשטוש של הפוסטר מעליו ומתחתיו. לאורך - על כל הכרטיס כמו קודם.
     ‏VRATIO: כתובת הסרטון → רוחב/גובה, מ-loadedmetadata (‏videoWidth כבר אחרי הסיבוב שבקובץ).
     הכרטיס התחתון של נכס עם רילס מוצג באותה פריסה, כדי שלא תהיה קפיצה כשהוא עולה */
  var VRATIO = new Map(), VWARM = new Set();
  function reelUrl(p) { return hasReel(p) ? p.video_url.trim() : ''; }
  function reelFit(r, cw, ch) {
    if (!r || !cw || !ch) return { vfit: 'pending', h: 0 };
    if (r < 1.1 || cw / ch >= 1) return { vfit: 'port', h: 0 };
    return { vfit: 'land', h: Math.round(Math.min(ch * 0.62, cw / r * 1.15)) };
  }
  /* ‏swipe-all §3.1 (1.11.2026): עד שהמטא-דאטה מגיעה - ניחוש מהפוסטר, כדי שהכרטיס לא יקפוץ מכל
     הכרטיס לחלון. הפוסטר הוא לרוב התמונה הראשונה של הנכס (ל-9 מתוך 63 בלבד יש פוסטר משלו), ולכן
     רק הכיוון נלקח ממנו, והיחס הוא של הסרטונים שלנו: 31 מתוך 32 הסרטונים לרוחב הם 16:9 (‏SELECT
     על property_video_jobs). ניחוש שגוי מתוקן כשהמטא-דאטה מגיעה, במעבר של 150ms. היחס המדויק
     שמור במסד רק ב-property_video_jobs, ולכן ההצעה ל-properties.video_aspect: docs/proposals/video_aspect.sql */
  function reelGuess(posterU) {
    var r = posterU && RATIO.get(posterU);
    return r ? (r >= 1.1 ? 16 / 9 : 9 / 16) : 0;
  }
  function applyReelFit(wrap, r, guess) {
    var card = wrap && wrap.closest('.sw-card');
    if (!card) return;
    var f = reelFit(r, card.offsetWidth, card.offsetHeight);
    wrap.setAttribute('data-vfit', f.vfit);
    if (guess) wrap.setAttribute('data-vguess', '1'); else wrap.removeAttribute('data-vguess');
    if (f.h) wrap.style.setProperty('--vwin-h', f.h + 'px'); else wrap.style.removeProperty('--vwin-h');
    // מחלקות על הכרטיס במקום :has() - הטשטוש וההצללה של סרטון לרוחב גם בדפדפן בלי :has (הערת הסקירה ל-1104)
    card.classList.toggle('is-vland', f.vfit === 'land');
    card.classList.toggle('is-vpend', f.vfit === 'pending');
  }
  /* הכרטיס התחתון: ההתאמה של הסרטון ולא של התמונה (הפוסטר או התמונה הראשונה בחלון של הסרטון) */
  function underReelFit(card, r) {
    var f = reelFit(r, card.offsetWidth, card.offsetHeight);
    if (f.vfit === 'land') { card.setAttribute('data-fit', 'window'); card.style.setProperty('--win-h', f.h + 'px'); }
    else if (f.vfit === 'port') { card.setAttribute('data-fit', 'cover'); card.style.removeProperty('--win-h'); }
    if (f.vfit !== 'pending') card.setAttribute('data-vlock', '1');
  }
  /* ‏P1-5: המטא-דאטה של הסרטון (‏preload=metadata, בלי להוריד את הסרטון) לכרטיסים +1 ו-+2 */
  /* כשל (שגיאה או 6 שניות בלי מטא-דאטה): ניסיון חוזר אחד, ואחריו הכתובת ב-VBAD - הכרטיס התחתון נשאר
     עם התמונה או הפוסטר בהתאמה הרגילה שלהם, ולא בחלון של סרטון שלא ייטען (הערת הסקירה ל-1104) */
  var VBAD = new Set();
  function warmReel(c, retry) {
    var u = c && c.slot === 'property' ? reelUrl(c.p) : '';
    if (!u || VRATIO.has(u) || VBAD.has(u) || (VWARM.has(u) && !retry)) return;
    VWARM.add(u);
    var v = document.createElement('video'), over = false, t;
    v.muted = true; v.preload = 'metadata';
    function stop() { clearTimeout(t); v.removeAttribute('src'); try { v.load(); } catch (e) {} }
    function fail() {
      if (over) return;
      over = true; stop();
      if (!retry) { warmReel(c, true); return; }
      VBAD.add(u);
    }
    v.addEventListener('loadedmetadata', function () {
      if (over) return;
      over = true;
      if (v.videoWidth && v.videoHeight) {
        VRATIO.set(u, v.videoWidth / v.videoHeight);
        document.querySelectorAll('.sw-under .sw-card[data-reel]').forEach(function (cd) { if (cd.getAttribute('data-reel') === u) underReelFit(cd, VRATIO.get(u)); });
      } else VBAD.add(u);   // ‏swipe-all §3: סרטון 0×0 (‏d7fa600c) - כמו סרטון שנכשל
      stop();
    }, { once: true });
    v.addEventListener('error', fail, { once: true });
    t = setTimeout(fail, 6000);
    v.src = u;
  }
  /* ‏P0-4: טעינה מראש - היחס מהטשטוש, ואז התמונה בגודל הנכון, מפוענחת */
  function warm(u, low) {
    if (!u || WARM.has(u)) return;
    WARM.add(u);
    var go = function () {
      var im = new Image();
      im.decoding = 'async';
      // חימום של קרוסלה ושל התמונה השנייה בעדיפות נמוכה: לא תוקע תמונה שמישהו מחכה לה עכשיו.
      // התמונה הראשונה של כרטיס +2/+3 נשארת רגילה, כי עוד רגע היא תהיה התמונה שמחכים לה
      if (low) im.fetchPriority = 'low';
      im.onload = function () { noteRatio(u, im.naturalWidth, im.naturalHeight, true); };
      im.src = sized(u, srcW(u));
      if (im.decode) im.decode().then(null, function () {});
    };
    if (RATIO.has(u) || SRCW.has(u)) { go(); return; }
    var th = new Image();
    // הטשטוש (כ-1KB) בעדיפות רגילה, בכוונה: ‏go() מתחיל רק אחריו, ועדיפות נמוכה יכולה לעכב את התמונה עצמה בשניות
    th.onload = function () { noteRatio(u, th.naturalWidth, th.naturalHeight, false); go(); };
    th.onerror = go;
    th.src = sized(u, 40);
  }
  /* סיבוב או שינוי גודל: אותה התאמה מחדש לכל כרטיס שתמונתו כבר נטענה (‏--win-h ומצב) */
  var refitT = 0;
  function refit() {
    clearTimeout(refitT);
    refitT = setTimeout(function () {
      Array.prototype.forEach.call(document.querySelectorAll('.sw-card .sw-cimg'), function (im) { if (im.complete) fitCard(im); });
    }, 120);
  }
  window.addEventListener('resize', refit);
  /* גם כשהחפיסה עצמה משנה גודל בלי resize של החלון: רצועת העוגיות מקצרת אותה, וסגירתה מחזירה */
  if (window.ResizeObserver) new ResizeObserver(function () {
    if (!$('swDeck').offsetHeight) return;   // החפיסה מוסתרת (רשימה, מפה, אהבתי) - אין מידה, והתאמה ל-0 מוחקת את הנכונה
    refit();
    if (!$('swTour').hidden) placeTour();
    var ba = document.querySelector('#swTopCard .sw-ba');
    if (ba) placeBa(ba);
  }).observe($('swDeck'));
  function imgSrc(u, w) {
    var small = sized(u, w);
    return 'src="' + esc(small) + '"' + (small !== u ? ' data-orig="' + esc(u) + '"' : '');
  }
  /* כרטיס ראשון: תמונה חדה מיד ב-400/800, בלי לחכות לטשטוש של 40px.
     ‏SRCW ננעל לאותו רוחב כדי ש-warm לא יבקש כתובת שנייה. הטשטוש נשאר רק כרקע.
     שאר הכרטיסים ממשיכים ב-warm (הסקיל swipe-photos). */
  function heroW() { return lean() ? 400 : 800; }
  function heroAttr(u) {
    var w = heroW();
    SRCW.set(u, w);
    var src = sized(u, w), set = sized(u, 400) + ' 400w, ' + sized(u, 800) + ' 800w';
    if (lean()) set = sized(u, 400) + ' 400w';
    return 'src="' + esc(src) + '" srcset="' + esc(set) + '" sizes="100vw"' + (src !== u ? ' data-orig="' + esc(u) + '"' : '');
  }
  function preloadHero(u) {
    if (!u) return;
    var w = heroW(), href = sized(u, w);
    var link = $('swHeroPre');
    if (!link) {
      link = document.createElement('link');
      link.id = 'swHeroPre';
      link.rel = 'preload';
      link.as = 'image';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') === href) return;
    link.href = href;
    link.setAttribute('imagesrcset', lean() ? (sized(u, 400) + ' 400w') : (sized(u, 400) + ' 400w, ' + sized(u, 800) + ' 800w'));
    link.setAttribute('imagesizes', '100vw');
    link.setAttribute('fetchpriority', 'high');
    try { link.fetchPriority = 'high'; } catch (e) { /* דפדפן בלי המאפיין */ }
  }
  function isComm(p) { return p.category === 'commercial'; }
  /* ---------- הדמיות AI בהחלקה (סבב 4, חלק 2) ----------
     ‏property_visualizations_recent ולא ‎_public‎: השני הוא סט הבסיס בלבד, ו-recent
     כולל גם הדמיות לפי דרישה - מה שדף הנכס מציג. נטען אחרי הנכסים ובלי לעכב את
     הכרטיס הראשון. ‏vizMap: מזהה נכס → כל השורות, ממוינות כמו pickViz (בסיס קודם,
     אחר כך סלון → חלל העסק → מטבח → חזית, אחר כך החדש).
     **תמונה אמיתית לעולם אינה מסומנת כהדמיה:** ההדמיה היא שקופית אחת בסוף הקרוסלה,
     לפני/אחרי, ורק אחרי ששתי התמונות שלה נטענו (‏vizPrep). אם אף זוג לא נטען -
     שקופית הזמנה ("✨ צרו הדמיה לנכס הזה") במקומה. */
  var vizMap = new Map(), vizBase = new Set(), vizReady = false;
  var vizPair = new Map(), vizPrepP = new Map(), vizBad = new Set(), vizElig = new Map(), vizEligP = new Map();
  var VIZ_ORDER = ['living_room', 'interior_main', 'kitchen', 'exterior'];
  var LAND_RE = /מגרש|קרקע|נחל|משק|חקלא/;   // זהה ל-isLandType ב-_shared/visualization.ts
  function isLand(p) { return LAND_RE.test((p && p.property_type) || ''); }
  function vizOf(p) { return (p && vizMap.get(p.id)) || null; }
  /* השקופית המיוחדת של הנכס: ‏'ba' (לפני/אחרי), ‏'invite' (הזמנה) או '' */
  function vizSpecial(p) {
    if (!p || !photos(p).length) return '';
    if (vizPair.get(p.id)) return 'ba';
    if (!vizReady || isLand(p) || vizElig.get(p.id) !== true) return '';
    if (vizMap.has(p.id) && vizPair.get(p.id) !== null) return '';   // הזוג עוד נטען
    return 'invite';
  }
  /* ---------- רילס (סבב 5 §2): ‏video_url של הנכס, שקופית ראשונה, מושתק עם הצעה להפעיל קול ---------- */
  function hasReel(p) { return !!(p && typeof p.video_url === 'string' && /^https:\/\//i.test(p.video_url.trim())); }
  function slides(p) {
    var sp = vizSpecial(p), list = photos(p);
    if (hasReel(p)) list = ['#reel'].concat(list);
    return sp ? list.concat(['#viz:' + sp]) : list;
  }
  function slideKind(s) { return s === '#viz:ba' ? 'ba' : s === '#viz:invite' ? 'invite' : s === '#reel' ? 'reel' : ''; }
  function slideBase(p, s) {
    var k = slideKind(s);
    if (k === 'reel') return (p.video_poster_url && /^https?:\/\//.test(p.video_poster_url) && p.video_poster_url) || photos(p)[0] || '';
    if (k === 'ba') return vizPair.get(p.id).after;
    if (k === 'invite') return photos(p)[0];
    return s;
  }
  function loadViz(rows) {
    var ids = rows.map(function (p) { return p.id; });
    if (!ids.length || !sb) return Promise.resolve();
    var COLS = 'property_id, target, style_key, source_image_url, result_url, is_base, created_at';
    var chunks = [];
    for (var i = 0; i < ids.length; i += 80) chunks.push(ids.slice(i, i + 80));
    function q(part, cols) {
      return sb.from('property_visualizations_recent').select(cols).in('property_id', part).order('created_at', { ascending: false });
    }
    return Promise.all(chunks.map(function (part) {
      // ‏business_type נוסף ל-view מאוחר יותר; בלעדיו - אותה שאילתה בלי העמודה (כמו property.js)
      return q(part, COLS + ', business_type').then(function (r) {
        if (r && !r.error) return r.data || [];
        return q(part, COLS).then(function (r2) { return (r2 && !r2.error && r2.data) || []; });
      }).then(null, function () { return []; });
    })).then(function (parts) {
      var by = {};
      parts.forEach(function (list) {
        list.forEach(function (v) {
          if (!v || !v.result_url) return;
          (by[v.property_id] = by[v.property_id] || []).push({ target: v.target || '', style: v.style_key || '', biz: v.business_type || '',
            after: v.result_url, before: v.source_image_url || '', base: !!v.is_base, at: v.created_at || '' });
          if (v.is_base) vizBase.add(v.property_id);
        });
      });
      Object.keys(by).forEach(function (id) {
        var rank = function (t) { var i = VIZ_ORDER.indexOf(t); return i < 0 ? 9 : i; };
        vizMap.set(id, by[id].sort(function (a, b) {
          return (b.base - a.base) || (rank(a.target) - rank(b.target)) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
        }));
      });
      vizReady = true;
      /* מספרי הכותרת נשארים על סט הבסיס (‏_public, חלק 2 §5.1) - זה מה ש-recent
         מסמן ‏is_base. אותו נתון לגבריאלה: "לרוב הנכסים יש הדמיה" רק כשזה נכון */
      var n = rows.filter(function (p) { return vizBase.has(p.id); }).length;
      window.ShukViz = { n: n, total: rows.length, coverage: rows.length ? n / rows.length : 0 };
    });
  }
  /* תמונה שנטענה באמת (או נכשלה / 8 שניות) - לפני שמציירים זוג לפני/אחרי */
  function loadImg(u) {
    return new Promise(function (ok, bad) {
      if (!u || vizBad.has(u)) { bad('load_error'); return; }
      var im = new Image(), t = setTimeout(function () { vizBad.add(u); bad('timeout'); }, 8000);
      im.onload = function () { clearTimeout(t); if (im.naturalWidth > 0) ok(im); else { vizBad.add(u); bad('load_error'); } };
      im.onerror = function () { clearTimeout(t); vizBad.add(u); bad('load_error'); };
      im.src = sized(u, cardW());   // אותו רוחב לשתי השכבות, ואותה כתובת שהכרטיס יבקש (מטמון)
    });
  }
  function vizPrep(p) {
    if (!vizMap.has(p.id) || vizPrepP.has(p.id)) return vizPrepP.get(p.id) || Promise.resolve();
    var list = vizMap.get(p.id).filter(function (v) { return v.before && v.after; }), reason = 'no_pair';
    var pr = (function tryAt(i) {
      if (i >= list.length) return Promise.reject(reason);
      return Promise.all([loadImg(list[i].after), loadImg(list[i].before)]).then(function (ims) {
        // היחס של ה"לפני" קובע את המצב של שתי השכבות (חלק 6 §5)
        list[i].bw = ims[1].naturalWidth; list[i].bh = ims[1].naturalHeight;
        return list[i];
      },
        function (r) { reason = r || 'load_error'; return tryAt(i + 1); });
    })(0).then(function (v) { vizPair.set(p.id, v); }, function (r) {
      vizPair.set(p.id, null);
      shukTrack('viz_ba_fallback', { property_id: p.id, reason: String(r || 'load_error') });
      return vizEligible(p);   // אין זוג שנטען - שקופית הזמנה במקומו, אם הנכס זכאי
    });
    vizPrepP.set(p.id, pr);
    return pr;
  }
  /* הזכאות נשאלת מהמסד (‏property_visualizations_enabled), כמו בדף הנכס */
  function vizEligible(p) {
    if (vizEligP.has(p.id)) return vizEligP.get(p.id);
    // ‏P1-K1: עזר אחד (‏assets/viz-eligibility.js) - הכלל עצמו רק ב-RPC, לא כאן
    var pr = window.canVisualize ? window.canVisualize(Object.assign({}, p, { images: photos(p) }), sb)
      : !sb || isLand(p) || !photos(p).length ? Promise.resolve(false)
      : sb.rpc('property_visualizations_enabled', { p_property_id: p.id }).then(function (r) { return !!(r && !r.error && r.data); }, function () { return false; });
    pr = pr.then(function (ok) { vizElig.set(p.id, ok); });
    vizEligP.set(p.id, pr);
    return pr;
  }
  /* הכרטיס שעל המסך ואחד אחריו: הזוג נטען מראש, והשקופית מצטרפת כשהוא מוכן. רק אחרי שהתמונה
     העליונה הגיעה - זוג הוא שתי תמונות ברוחב מלא, והוא התחרה בה על הרשת */
  function vizPrime() {
    if (!vizReady) return;
    var at = cur();
    afterHeroPaint($('swTopCard'), function () { if (cur() === at) vizPrimeNow(); });
  }
  function vizPrimeNow() {
    for (var i = idx; i < Math.min(deck.length, idx + 2); i++) {
      (function (c) {
        if (!c || c.slot !== 'property' || !photos(c.p).length) return;
        var pr = vizMap.has(c.p.id) ? vizPrep(c.p) : vizEligible(c.p);
        pr.then(function () { if (cur() === c && $('swTopCard')) syncSlide($('swTopCard'), c); });
      })(deck[i]);
    }
  }
  function fmtPrice(p) {
    var n = Number(p.price);
    if (!isFinite(n) || n <= 0) return 'לפי בקשה';
    var unit = p.price_unit || (p.deal_type === 'rent' ? 'month' : 'total');
    var s = '₪' + n.toLocaleString('he-IL');
    if (unit === 'sqm') s += p.deal_type === 'rent' ? ' למ״ר לחודש' : ' למ״ר';
    else if (unit === 'month') s += ' לחודש';
    if (isComm(p) && p.price_includes_vat !== true) s += ' + מע״מ';
    return s;
  }
  function maskHouse(t, hn) {
    t = String(t || ''); hn = String(hn == null ? '' : hn).trim();
    if (!t || !hn) return t;
    var re = new RegExp('(^|[^\\d])' + hn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\d)', 'g');
    // "עלייה 5, עפולה" בלי המספר הוא "עלייה, עפולה" ולא "עלייה , עפולה"
    return t.replace(re, '$1').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/^[\s,·-]+|[\s,·-]+$/g, '').trim();
  }
  function street(p) { return maskHouse(p.street || p.address || '', p.house_number).replace(/^רחוב\s+/, ''); }
  function hood(p) {
    var n = p && p.neighborhoods;
    if (n && n.is_planned) return p.sales_area || '';
    return (n && n.name) || p.sales_area || '';
  }
  function where(p) { var h = hood(p); return [street(p), h && h !== p.city ? h : '', p.city].filter(Boolean).join(', '); }
  // ‏Variant C: שכונה ועיר על הכרטיס בטלפון, בלי רחוב ומספר בית (הגיליון נשאר עם where)
  function area(p) { var h = hood(p); return [h && h !== p.city ? h : '', p.city].filter(Boolean).join(', '); }
  function title(p) { return maskHouse(p.title || '', p.house_number) || p.property_type || 'נכס'; }
  /* הקישור בהודעות וואטסאפ: הקצר (‏/p/{מספר מודעה}, ‏short-link.ts), ובלי מספר מודעה - דף הנכס */
  function shortUrl(p) {
    return 'https://shuknadlan.co.il/' + (p.listing_number ? 'p/' + p.listing_number : 'property?id=' + encodeURIComponent(p.id));
  }
  /* ההודעה המוכנה בוואטסאפ ליועץ/ת (§3, 30.10): מזהה את המודעה בלי לשאול - כותרת, איפה, מחיר,
     מספר מודעה, והקישור בשורה נפרדת בסוף. אחת לכפתור בשורת העיגולים, לבורר "איך נוח לכם?" ולגיליון */
  function waHref(p, phone) {
    var w = area(p), price = fmtPrice(p);
    var text = 'היי, ראיתי בשוק נדל״ן את ' + title(p) + (w ? ', ' + w : '') + (price ? ', ' + price : '') +
      (p.listing_number ? ' (מודעה #' + p.listing_number + ')' : '') + '. אשמח לפרטים.\n' + shortUrl(p);
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
  }
  function rooms(p) { var r = Number(p.rooms); return isFinite(r) && r > 0 ? String(Number(r.toFixed(1))) : ''; }
  function initials(name) {
    var w = String(name || '').replace(/["״׳']/g, '').trim().split(/\s+/).filter(Boolean);
    return (w[0] ? w[0][0] : '') + (w[1] ? w[1][0] : '');
  }
  function advertiser(p) {
    var a = p.agent_id ? agents.get(p.agent_id) : null;
    var ag = p.agencies || null;
    if (a) return { type: 'agent', name: a.display_name || 'יועץ נדל״ן', sub: 'יועץ נדל״ן' + (ag && ag.name ? ' · ' + ag.name : ''),
      img: a.photo_url || (ag && ag.logo_url) || '', slug: a.slug || '', href: a.slug ? '/agent?slug=' + encodeURIComponent(a.slug) : '', phone: a.phone_e164 || '' };
    if (ag && ag.name) return { type: 'agency', name: ag.name, sub: 'משרד תיווך', img: ag.logo_url || '', slug: ag.slug || '',
      href: ag.slug ? '/agency?slug=' + encodeURIComponent(ag.slug) : '', phone: '' };
    return { type: 'private', name: 'מודעה פרטית', sub: 'מודעה פרטית · בעלי הנכס', img: '', slug: '', href: '', phone: '' };
  }
  function ctaLabel(adv) {
    return adv.type === 'agent' ? 'יצירת קשר עם יועץ הנדל״ן' : adv.type === 'agency' ? 'יצירת קשר עם המשרד' : 'יצירת קשר עם המפרסם';
  }
  function imgFallback(alt) {
    return '<div class="sw-img-fb" role="img" aria-label="' + esc(alt) + '">' + PIN_SVG + '</div>';
  }
  /* תמונה שנכשלה בטעינה מתחלפת בגרדיאנט עם הסיכה - אף פעם לא מסגרת ריקה */
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.hasAttribute('data-fb-art')) { t.outerHTML = artBrand(t.getAttribute('data-fb-art')); return; }
    if (!t || t.tagName !== 'IMG' || !t.hasAttribute('data-fb')) return;
    // קודם המקור בגודל מלא (פעם אחת), ורק אם גם הוא נכשל - הגרדיאנט
    var orig = t.getAttribute('data-orig');
    if (orig) { t.removeAttribute('data-orig'); t.src = orig; return; }
    var cd = t.classList.contains('sw-cimg') && t.closest('.sw-card');
    if (cd && cd.getAttribute('data-fit') === 'pending') cd.removeAttribute('data-fit');
    var box = document.createElement('div');
    box.className = 'sw-img-fb ' + (t.getAttribute('data-fb') || '');
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', t.alt || '');
    box.innerHTML = PIN_SVG;
    t.replaceWith(box);
  }, true);
  function avatarHtml(adv, size) {
    if (adv.type === 'private') return '<span class="sw-av sw-av-pin" style="--av:' + size + 'px">' + PIN_SVG + '</span>';
    var ini = '<span class="sw-av sw-av-ini" style="--av:' + size + 'px" aria-hidden="true">' + esc(initials(adv.name)) + '</span>';
    if (!adv.img) return ini;
    return '<span class="sw-av" style="--av:' + size + 'px"><img src="' + esc(adv.img) + '" alt="" loading="lazy" ' +
      'onerror="this.parentNode.classList.add(\'sw-av-ini\');this.parentNode.textContent=' + esc(JSON.stringify(initials(adv.name))) + '"></span>';
  }

  var SWIPE_MAX = 2000;
  function load() {
    if (!window.supabase) return Promise.resolve([]);
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    var specP = window.MarketScope ? MarketScope.spec(sb) : Promise.resolve(null);
    /* כתבות לכרטיס הכתבה (§6.1): 12 האחרונות עם הגוף (זמן קריאה ותקציר). יוצאות במקביל
       לנכסים ולא מעכבות את הכרטיס הראשון - מה שלא הגיע רבע שנייה אחריהם פשוט לא בחפיסה הזו */
    /* רק כתבות של השוק הזה או של "כל השווקים" (‏20280426090000), ו-{עיר}
       בכתבה כללית הוא שם העיר של השוק (ShukMarkets.cityText) */
    var artQ = sb.from('articles_public').select('id, slug, title, subtitle, category, cover_url, body, published_at');
    if (market && market.slug && window.MarketStrips) artQ = artQ.or(MarketStrips.articleMarketFilter(market.slug));
    var artP = artQ.order('published_at', { ascending: false }).limit(12)
      .then(function (r) {
        articles = ((r && r.data) || []).map(function (a) { return ShukMarkets.cityArticle(a, market); });
      }, function () {});
    /* כל היועצים במקביל לנכסים (עשרות שורות) ולא אחריהם: סבב פחות לשרת לפני הכרטיס הראשון.
       מי שלא הגיע ברשימה (מעל 1,000) מושלם אחר כך לפי מזהה. */
    var AG_COLS = 'id, display_name, slug, phone_e164, photo_url, photo_position, cover_url';
    var addAgents = function (r) { ((r && r.data) || []).forEach(function (a) { agents.set(a.id, a); }); };
    var agentsP = sb.from('agency_members_public').select(AG_COLS).limit(1000).then(addAgents, function () {});
    // הנכסים לא מחכים למיפוי הערים בשוק ברירת המחדל (‏querySpec): הוא נדרש רק ל-keepRows שאחריהם
    return (window.MarketScope ? MarketScope.querySpec(sb) : specP).then(function (spec) {
      /* הסינון כאן בצד הלקוח, ולכן מה שלא נטען לא יופיע לעולם לגולש/ת שסינן/ה.
         עמוד של 1,000 (התקרה של PostgREST), ואם הוא מלא - ממשיכים בעמודים עד שהנכסים נגמרים
         (תקרת ביטחון 2,000). id כמפתח מיון אחרון כדי שהעמודים לא יחפפו. */
      var PAGE = 1000, MAX = SWIPE_MAX, all = [];
      function page(from) {
        var q = sb.from('properties').select(COLS).eq('status', 'active');
        if (window.MarketScope) q = MarketScope.apply(q, spec);
        return q.order('is_promoted', { ascending: false }).order('listed_at', { ascending: false }).order('id')
          .range(from, from + PAGE - 1).then(function (r) {
            if (!r || r.error) { console.warn('swipe: טעינת עמוד נכסים נכשלה, החפיסה חלקית (' + all.length + ')', r && r.error); return all; }
            var d = r.data || [];
            all = all.concat(d.slice(0, MAX - all.length));   // התקרה נבדקת לפני ההוספה, לא אחריה
            if (d.length < PAGE || all.length >= MAX) return all;
            return page(from + PAGE);
          });
      }
      return Promise.all([page(0), specP]);
    }).then(function (res) {
      var rows = res[0] || [], mspec = res[1];
      if (rows.length >= SWIPE_MAX) console.warn('swipe: נטענו ' + SWIPE_MAX + ' נכסים - ייתכן שיש עוד שלא נטענו');
      // סבב 5 §1: בלי נכסים מעיר של שוק אחר (שדה נחום, נוף הגליל...) - הסינון בשרת עוד לא חל על אנונימיים
      if (window.MarketScope && MarketScope.keepRows) rows = MarketScope.keepRows(rows, mspec);
      var agentsAll = agentsP.then(function () {
        var miss = rows.map(function (p) { return p.agent_id; }).filter(function (v, i, a) { return v && !agents.has(v) && a.indexOf(v) === i; });
        return miss.length ? sb.from('agency_members_public').select(AG_COLS).in('id', miss).then(addAgents, function () {}) : null;
      });
      // הכתבות יצאו עם הנכסים; מה שעוד לא הגיע לא מעכב את הכרטיס הראשון
      var artWait = Promise.race([artP, new Promise(function (ok) { setTimeout(ok, 250); })]);
      return Promise.all([agentsAll, artWait]).then(function () { return rows; });
    }).catch(function (e) { console.warn('swipe: טעינת הנכסים נכשלה', e); return []; });
  }
  /* התיאור נטען כשהגיליון נפתח, פעם אחת לנכס. כישלון - בלי תיאור, ופתיחה הבאה מנסה שוב */
  function descHtml(p) {
    var d = p.marketing_description || p.description || '';
    return d ? '<h3 class="sw-sub-h">תיאור</h3><p class="sw-desc">' + esc(d) + '</p>' : '';
  }
  function loadDesc(p) {
    if (!sb || p.description !== undefined || p.descBusy) return;
    p.descBusy = true;
    sb.from('properties').select('description, marketing_description').eq('id', p.id).maybeSingle().then(function (r) {
      p.descBusy = false;
      if (!r || r.error) return;
      p.description = (r.data && r.data.description) || '';
      p.marketing_description = (r.data && r.data.marketing_description) || '';
      var box = $('swDescBox');
      if (box && sheetCard && sheetCard.p === p) box.innerHTML = descHtml(p);
    }, function () { p.descBusy = false; });
  }

  /* ---------- 2. הסינון ---------- */
  var filter = { deal: 'all', area: 'all', budget: 0, priceMin: 0, rooms: 0, near: null, type: '', residential: false, photos: photosOnlyPref() };
  /* ‏P0-3: סוג נכס - בחירה אחת. ‏sort אחד להחלקה, לרשימה ולמפה; "מומלצים" = סדר החפיסה */
  /* ‏R6 (‏A3-1): המפתחות והתוויות של FilterConfig.TYPES (‏assets/filter-config.js) - אותם סוגים כמו
     בצ'יפים מעל התוצאות ובחלון הסינון בדף הבית: דירות, בתים, משקים ונחלות (‏C3), מגרשים; ובמסחרי
     משרדים, חנויות, מבני תעשייה, מחסנים, מגרשים מסחריים. ‏[מפתח, תווית, ביטוי על property_type, מסחרי] */
  var FC_LABEL = {};
  ((window.FilterConfig && FilterConfig.TYPES) ? FilterConfig.TYPES.res.concat(FilterConfig.TYPES.comm) : []).forEach(function (t) { FC_LABEL[t.key] = t.label; });
  function fcl(k, fb) { return FC_LABEL[k] || fb; }
  var TYPES = [['flats', fcl('flats', 'דירות'), /^(דירה|דופלקס|טריפלקס|סטודיו|יחידת דיור|מרתף)|דירת גן|גג|פנטהאוז/], ['house', fcl('house', 'בתים'), /בית פרטי|קוטג|דו משפחתי|וילה/],
    ['farm', fcl('farm', 'משקים ונחלות'), /^(משק חקלאי\/נחלה|משק עזר)$/], ['land', fcl('land', 'מגרשים'), /מגרש|קרקע/], ['comm', 'מסחרי', null],
    /* ‏P1-N1: תת-סוגים מסחריים - מוצגים רק כשהעסקה "מסחרי" */
    ['office', fcl('office', 'משרדים'), /משרד/, 1], ['shop', fcl('shop', 'חנויות'), /חנו|שטח מסחרי|קליניק/, 1], ['industry', fcl('industry', 'מבני תעשייה'), /תעשי/, 1],
    /* מרלו״ג (6.11.2026) - אותן קבוצות של הליבה (‏PROPERTY_TYPES ב-search-core.js, שאינו נטען כאן):
       "מחסנים" כולל מרלו״ג, ו"מרלו״ג" כולל גם מחסנים ומבני תעשייה - המלאי שפורסם לפני שהסוג נולד */
    ['warehouse', fcl('warehouse', 'מחסנים'), /מחס[ןנ]|לוגיסט/, 1], ['logistics', fcl('logistics', 'מרלו״ג'), /לוגיסט|מרלו|מחס[ןנ]|תעשי/, 1],
    ['comm_land', fcl('comm_land', 'מגרשים מסחריים'), /מגרש/, 1]];
  // קישורים ישנים עם המפתחות הקודמים של /swipe (‏?type=apt, ‏c_office...)
  var TYPE_ALIAS = { apt: 'flats', garden: 'flats', roof: 'flats', penthouse: 'flats', c_office: 'office', c_shop: 'shop', c_industry: 'industry', c_storage: 'warehouse', c_land: 'comm_land' };
  function typeOk(p, key) {
    if (!key) return true;
    var t = TYPES.filter(function (x) { return x[0] === key; })[0];
    if (!t) return true;
    if (key === 'comm') return isComm(p);
    if (t[3]) return isComm(p) && t[2].test(p.property_type || '');
    return !isComm(p) && t[2].test(p.property_type || '');
  }
  /* מגורים למודעה: לא מסחרי, ולא משרד/חנות/תעשייה/מחסן/מרלו״ג לפי אותם ביטויים.
     מגרש למגורים נשאר (הביטוי של מגרש מסחרי רחב מדי). */
  var RES_SKIP = { office: 1, shop: 1, industry: 1, warehouse: 1, logistics: 1 };
  function residentialOk(p) {
    if (isComm(p)) return false;
    var t = p.property_type || '';
    for (var i = 0; i < TYPES.length; i++) {
      if (RES_SKIP[TYPES[i][0]] && TYPES[i][2] && TYPES[i][2].test(t)) return false;
    }
    return true;
  }
  var SORTS = [['rec', 'מומלצים'], ['new', 'חדשים ביותר'], ['price_asc', 'מחיר: מהנמוך לגבוה'], ['price_desc', 'מחיר: מהגבוה לנמוך'], ['ppsqm', 'מחיר למ״ר'], ['size', 'שטח: מהגדול לקטן']];
  var sortKey = 'rec';
  function sortLabel() { return (SORTS.filter(function (x) { return x[0] === sortKey; })[0] || SORTS[0])[1]; }
  function sortProps(list) {
    if (sortKey === 'rec') return list;
    var pr = function (p) { var n = Number(p.price); return isFinite(n) && n > 0 ? n : null; };
    var key = {
      'new': function (p) { return -(Date.parse(p.listed_at || p.created_at || '') || 0); },
      price_asc: function (p) { return pr(p); },
      price_desc: function (p) { var n = pr(p); return n === null ? null : -n; },
      ppsqm: function (p) { var n = pr(p), a = Number(p.size_sqm); return n !== null && a > 0 ? n / a : null; },
      size: function (p) { var a = Number(p.size_sqm); return a > 0 ? -a : null; }
    }[sortKey];
    // בלי ערך (מחיר "לפי בקשה", בלי שטח) - בסוף; בשוויון - נכס עם תמונה קודם (חלק 3 §8)
    return list.slice().sort(function (a, b) {
      var x = key(a), y = key(b);
      if (x === null || y === null) return ((x === null) - (y === null)) || (hasPhoto(b) - hasPhoto(a));
      return (x - y) || (hasPhoto(b) - hasPhoto(a));
    });
  }
  function activeFilters() {
    return extItems().length + (filter.deal === 'commercial' && filter.cdeal ? 1 : 0) + (filter.near || filter.area !== 'all' ? 1 : 0) + (filter.budget || filter.priceMin ? 1 : 0) + (filter.rooms ? 1 : 0) + (filter.type ? 1 : 0) +
      (filter.viz ? 1 : 0) + (filter.fair ? 1 : 0) + (filter.reel ? 1 : 0) + (filter.photos ? 0 : 1);
  }
  /* המצב בכתובת (‏replaceState): ערכי ברירת המחדל לא נכתבים, ו-reload משחזר */
  function writeUrl() {
    try {
      var q = new URLSearchParams(location.search);
      ['deal', 'cdeal', 'area', 'rooms', 'budget', 'pmin', 'pmax', 'type', 'photos', 'fair', 'sort', 'view', 'layout', 'hf', 'pid'].forEach(function (k) { q.delete(k); });
      if (extQs) q.set('hf', extQs);
      if (view === 'list' && listLayout === 'rows') q.set('layout', 'rows');
      // התצוגה בכתובת (‏P1-L): "אחורה" מדף נכס חוזר לרשימה או למפה, ולא להחלקה
      if (view === 'list' || view === 'map' || view === 'likes') q.set('view', view);
      // ‏utm_*, fbclid ושאר פרמטרי המודעה נשארים: מוחקים רק מפתחות הסינון.
      // במודעה ממומנת גם "הכל" נכתב, כדי שרענון לא יחזיר את ברירת המחדל (מכירה)
      if (filter.deal !== 'all') q.set('deal', filter.deal);
      else if (paidSocial()) q.set('deal', 'all');
      if (filter.deal === 'commercial' && filter.cdeal) q.set('cdeal', filter.cdeal);
      if (filter.area !== 'all' && !filter.near) q.set('area', filter.area);
      if (filter.rooms) q.set('rooms', String(filter.rooms));
      // §1: טווח מחיר במספרים. ‏?budget=<אינדקס> (הכתובת הישנה) עדיין נקרא, ונכתב מחדש כ-pmax
      if (filter.priceMin) q.set('pmin', String(filter.priceMin));
      if (filter.budget) q.set('pmax', String(filter.budget));
      if (filter.type) q.set('type', filter.type);
      if (!filter.photos) q.set('photos', '0');
      if (filter.fair) q.set('fair', '1');
      if (sortKey !== 'rec') q.set('sort', sortKey);
      var qs = q.toString();
      history.replaceState(history.state, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    } catch (e) { /* בלי History API - המצב רק בזיכרון */ }
  }
  function readUrl() {
    var d = params.get('deal');
    if (d === 'rent' || d === 'sale' || d === 'commercial' || d === 'all') filter.deal = d;
    else if (paidSocial()) filter.deal = 'sale';
    var a = params.get('area');
    if (a && (a === 'main' || a === 'around' || a.indexOf('city:') === 0)) filter.area = a;
    var r = Number(params.get('rooms')); if ([3, 4, 5].indexOf(r) >= 0) filter.rooms = r;
    var cdl0 = params.get('cdeal'); if (filter.deal === 'commercial' && (cdl0 === 'rent' || cdl0 === 'sale')) filter.cdeal = cdl0;
    var b = Number(params.get('budget')), bl = budgetsFor();
    if (b > 0 && b < bl.length) filter.budget = bl[b];
    var pmn = Number(params.get('pmin')), pmx = Number(params.get('pmax'));
    if (pmn > 0 && isFinite(pmn)) filter.priceMin = Math.round(pmn);
    if (pmx > 0 && isFinite(pmx)) filter.budget = Math.round(pmx);
    var t = params.get('type'); t = TYPE_ALIAS[t] || t; if (TYPES.some(function (x) { return x[0] === t; })) filter.type = t;
    var cdl = params.get('cdeal'); if (cdl === 'rent' || cdl === 'sale') filter.cdeal = cdl;
    if (params.get('photos') === '0') filter.photos = false;
    if (params.get('fair') === '1') filter.fair = true;
    var s_ = params.get('sort'); if (SORTS.some(function (x) { return x[0] === s_; })) sortKey = s_;
    /* מודעה ממומנת (מטא): בלי type - מגורים (בלי מסחרי/משרד/חנות/תעשייה),
       ובלי deal - מכירה. פרמטר מפורש בכתובת גובר. */
    if (paidSocial() && !params.has('type')) filter.residential = true;
  }
  function paidSocial() { return window.ShukPaidSocial(); }
  var BUDGETS = {
    sale: [0, 1500000, 2500000, 3500000],
    rent: [0, 4000, 6000, 8000],
    commercial: [0, 5000, 15000, 2000000]
  };
  /* מסחרי: התקציב לפי העסקה שנבחרה - שכירות חודשית או מחיר מכירה (בקשת תומר 28.10).
     בלי בחירה ("הכול") - הסולם המשותף, כמו קודם */
  var COMM_BUDGETS = { rent: [0, 5000, 10000, 20000], sale: [0, 1000000, 2000000, 4000000] };
  function budgetsFor(f) {
    f = f || filter;
    return (f.deal === 'commercial' && COMM_BUDGETS[f.cdeal]) || BUDGETS[f.deal] || [];
  }
  function dealOk(p, deal, cdeal) {
    // ‏cdeal: במסחרי בלבד - '' (הכול) | 'rent' | 'sale'. ‏'all' - כל הנכסים (ברירת המחדל בלי עסקה)
    if (deal === 'all' || !deal) return true;
    if (deal === 'commercial') return isComm(p) && (!cdeal || p.deal_type === cdeal);
    return !isComm(p) && p.deal_type === deal;
  }
  function areaOk(p, area) {
    if (area === 'all') return true;
    if (area === 'main') return p.city === mainCity;
    if (area === 'around') return p.city && p.city !== mainCity;
    if (area.indexOf('city:') === 0) return p.city === area.slice(5);
    return true;
  }
  function km(a, b, c, d) {
    var R = 6371, t = Math.PI / 180, x = (c - a) * t, y = (d - b) * t;
    var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * t) * Math.cos(c * t) * Math.sin(y / 2) * Math.sin(y / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  /* ‏?fair=1 (מגבריאלה): רק נכסים שביריד הבתים הפתוחים עכשיו - אותו תנאי של הבאנר בדף הבית */
  function fairLive(p) {
    if (window.OpenHouse) return OpenHouse.live(p);
    var now = Date.now(), s = Date.parse(p.open_house_start), e = Date.parse(p.open_house_end);
    return !!p.open_house && s <= now && e > now;
  }
  /* ---------- ‏R5-5: הסינון מדף הבית ----------
     ‏hf=<הכתובת של דף הבית> - המשפט והסינון המתקדם, בדיוק כמו בדף הבית (אותה ליבה,
     ‏SentenceSearch.Core). שני הקבצים נטענים רק כשיש hf. כל מסנן מוצג בגיליון כצ'יפ
     "מדף הבית" עם ✕, כדי שלא יהיה מסנן נסתר. העסקה נשארת של הגיליון (‏deal). */
  var extQs = params.get('hf') || '';
  var ext = null;   // { Core, st, areas, ctx, advQs, adv }
  function loadScript(src) {
    return new Promise(function (ok) { var el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = ok; document.head.appendChild(el); });
  }
  var extReady = extQs
    ? (window.SearchCore ? Promise.resolve() : loadScript('/assets/search-core.js'))
      .then(function () { return window.SentenceSearch ? null : loadScript('/assets/sentence-search.js'); })
    : Promise.resolve();
  var EXT_SENTENCE_KEYS = ['ptype', 'type', 'rooms', 'minPrice', 'maxPrice', 'q', 'hoods', 'city', 'ai', 'deal'];
  function initExt(rows) {
    if (!extQs || !window.SentenceSearch) return;
    var Core = window.SentenceSearch.Core;
    rows.forEach(function (p) {
      if (p.neighborhood_name) return;
      var n = p.neighborhoods;
      p.neighborhood_name = (n && !n.is_planned && n.name) || '';
    });
    var areas = Core.deriveAreas(rows);
    var qp = new URLSearchParams(extQs);
    var st = Core.resolveArea(Core.fromParams(qp), areas);
    st.deal = null;
    if (st.type === 'commercial') st.type = 'any';   // מסחרי הוא העסקה של הגיליון
    var adv = new URLSearchParams();
    qp.forEach(function (v, k) { if (EXT_SENTENCE_KEYS.indexOf(k) < 0) adv.append(k, v); });
    // ‏ai=1: אותה מפת הדמיות של הגיליון (‏vizMap), שנטענת אחרי הנכסים
    ext = { Core: Core, st: st, areas: areas, ctx: { areaIndex: areas.index, aiIds: { has: function (id) { return vizMap.has(id); } } }, adv: adv };
    ext.test = Core.advancedFromParams(adv).test;
  }
  function extItems() {
    if (!ext) return [];
    var C = ext.Core, st = ext.st, out = [];
    if ((st.types && st.types.length) || (st.type && st.type !== 'any')) out.push({ k: 'type', label: C.typesLabel(st) });
    if (st.hoods && st.hoods.length) out.push({ k: 'area', label: C.hoodsLabel(st.hoods, ext.areas, ext.ctx) });
    else if (st.area && st.area !== 'all') out.push({ k: 'area', label: C.areaLabel(st.area, ext.areas, ext.ctx) });
    if (st.city) out.push({ k: 'city', label: st.city });
    if (st.roomsIn && st.roomsIn.length) out.push({ k: 'rooms', label: C.roomsInLabel(st.roomsIn) });
    else if (st.rooms) out.push({ k: 'rooms', label: C.roomsLabel(st.rooms) });
    if (st.priceMin || st.priceMax) {
      out.push({ k: 'price', label: (st.priceMin ? 'מ-₪' + Number(st.priceMin).toLocaleString('he-IL') + ' ' : '') +
        (st.priceMax ? 'עד ₪' + Number(st.priceMax).toLocaleString('he-IL') : '') });
    }
    if (st.ai) out.push({ k: 'ai', label: 'עם הדמיה' });
    C.advancedFromParams(ext.adv).items.forEach(function (it, i) { out.push({ k: 'adv:' + i, label: it.label, params: it.params }); });
    return out;
  }
  function removeExt(k) {
    if (!ext) return;
    var st = ext.st;
    if (k === 'type') { st.type = 'any'; st.types = null; }
    else if (k === 'area') { st.area = 'all'; st.hoods = null; }
    else if (k === 'city') st.city = null;
    else if (k === 'rooms') { st.rooms = null; st.roomsIn = null; }
    else if (k === 'price') { st.priceMin = null; st.priceMax = null; }
    else if (k === 'ai') st.ai = false;
    else if (k.indexOf('adv:') === 0) {
      var it = extItems().filter(function (x) { return x.k === k; })[0];
      if (it && it.params) Object.keys(it.params).forEach(function (pk) {
        var vals = ext.adv.get(pk);
        if (pk === 'features' || pk === 'listing') {
          var left = String(vals || '').split(',').filter(function (v) { return v && v !== String(it.params[pk]); });
          if (left.length) ext.adv.set(pk, left.join(',')); else ext.adv.delete(pk);
        } else ext.adv.delete(pk);
      });
      ext.test = ext.Core.advancedFromParams(ext.adv).test;
    }
    var qs = [ext.Core.toParams(st, ext.areas, ext.ctx), ext.adv.toString()].filter(Boolean).join('&');
    extQs = qs;
    if (!extItems().length) { ext = null; extQs = ''; }
  }
  function extOk(p) {
    return !ext || (ext.Core.matches(p, ext.st, ext.ctx) && ext.test(p));
  }
  function totalPrice(p) {
    var pv = Number(p.price), sz = Number(p.size_sqm);
    return p.price_unit === 'sqm' && sz > 0 ? pv * sz : pv;
  }
  function matches(p, f) {
    if (!dealOk(p, f.deal, f.cdeal)) return false;
    if (!extOk(p)) return false;
    if (f.fair && !fairLive(p)) return false;
    if (f.viz && !vizMap.has(p.id)) return false;
    if (f.photos && !hasPhoto(p)) return false;
    if (f.type && !typeOk(p, f.type)) return false;
    if (f.residential && !f.type && f.deal !== 'commercial' && !residentialOk(p)) return false;
    if (f.reel && !hasReel(p)) return false;
    if (f.near) { if (!p.lat || !p.lng || km(f.near[0], f.near[1], +p.lat, +p.lng) > 12) return false; }
    else if (!areaOk(p, f.area)) return false;
    // מחיר למ״ר (‏price_unit=sqm) נמדד מול התקציב כפול השטח, כמו בדף הבית (‏docs/price-unit.md)
    if (f.budget || f.priceMin) {
      var pv = totalPrice(p);
      if (f.budget && pv > f.budget) return false;
      if (f.priceMin && !(pv >= f.priceMin)) return false;
    }
    if (f.rooms && f.deal !== 'commercial' && !(Number(p.rooms) >= f.rooms)) return false;
    return true;
  }
  function filtered(f) {
    var list = all.filter(function (p) { return matches(p, f || filter); });
    if ((f || filter).near) {
      var n = (f || filter).near;
      list.sort(function (a, b) { return km(n[0], n[1], +a.lat, +a.lng) - km(n[0], n[1], +b.lat, +b.lng); });
    }
    return list;
  }
  /* ‏P0-C: מונה אחד לשורת המיון ולגיליון - כמה נכסים יוצגו בפועל. עם "רק נכסים עם
     תמונות" אלה שבלי תמונות עדיין מגיעים אחרי הגשר (‏deckProps, ‏npRest), ולכן נספרים */
  function shownCount(f) {
    f = f || filter;
    var c = filtered(f).length;
    if (f.photos) c += filtered(Object.assign({}, f, { photos: false })).filter(function (p) { return !hasPhoto(p); }).length;
    return c;
  }
  function countLabel(c) { return c === 1 ? 'נכס אחד' : c + ' נכסים'; }
  // ‏P2-3: אותה ספירה של הכפתור "הצגת N נכסים" (כולל הנכסים בלי תמונה שאחרי הגשר)
  function countFor(patch) { return shownCount(Object.assign({}, filter, patch)); }
  function chip(label, attrs, on, extra) {
    return '<button type="button" class="sw-chip' + (extra ? ' ' + extra : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" ' + attrs + '>' + label + '</button>';
  }
  function n(v) { return '<span class="sw-chip-n">' + v + '</span>'; }
  var townsOpen = false, otherOpen = false, otherGroup = 'north', otherCounts = null;

  function renderExtChips() {
    var box = $('swFExt');
    if (!box) return;
    var items = extItems();
    box.hidden = !items.length;
    box.innerHTML = items.length ? '<span class="sw-fext-h">מדף הבית:</span>' + items.map(function (it) {
      return '<button type="button" class="sw-chip is-on sw-fext-chip" data-ext="' + esc(it.k) + '" aria-label="הסרת ' + esc(it.label) + '">' +
        esc(it.label) + ' <span aria-hidden="true">✕</span></button>';
    }).join('') : '';
  }
  /* ---------- §1: טווח מחיר - שתי ידיות (תומר 29.10) ----------
     במקום צ'יפים של "עד X". פתוח לגמרי (0 / קצה הטווח) = בלי הגבלה, ולא מסנן כלום.
     ‏filter.priceMin, ו-filter.budget הוא המקסימום (השם הישן נשאר: ‏?budget= ישן, שמירת חיפוש).
     הקצה העליון - המחיר הגבוה בנכסים של העסקה (מחיר למ״ר - כפול השטח). כשהגיעו ממשפט בדף
     הבית עם "מ-₪… עד ₪…", הידיות מראות אותו וכותבות אליו, כדי שהתג והטווח לא יסתרו.
     ‏RTL: הזול בצד ימין. */
  /* מסחרי בלי בחירה ("הכול"): הטווח של השכרה, כי שכירות חודשית ומחיר מכירה על אותה מסילה
     היו דוחסים אחד מהם לפיקסל. מי שמחפש/ת מכירה בוחר/ת "למכירה" ומקבל/ת את הטווח שלה */
  function priceDeal() { return filter.deal === 'commercial' ? (filter.cdeal || 'rent') : filter.deal; }
  function priceStep() {
    var d = priceDeal();
    return d === 'rent' ? (filter.deal === 'commercial' ? 500 : 250) : 50000;
  }
  /* הקצה העליון - האחוזון ה-95 של המחירים בעסקה, ולא היקר ביותר: נכס אחד במחיר חריג (שכירות
     מסחרית של 326 אלף) היה דוחס את כל השאר ל-2-5% מהמסילה. מעליו - "ללא הגבלה" */
  function priceTop() {
    var cdeal = filter.deal === 'commercial' ? priceDeal() : filter.cdeal;
    var vals = [];
    all.forEach(function (p) { if (dealOk(p, filter.deal, cdeal)) { var v = totalPrice(p); if (v > 0 && isFinite(v)) vals.push(v); } });
    if (!vals.length) return 0;
    vals.sort(function (a, b) { return a - b; });
    return vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))];
  }
  function extPrice() { return ext && ext.st && (ext.st.priceMin || ext.st.priceMax) ? ext.st : null; }
  function priceGet() {
    var e = extPrice();
    return e ? { min: Number(e.priceMin) || 0, max: Number(e.priceMax) || 0 } : { min: filter.priceMin || 0, max: filter.budget || 0 };
  }
  function priceSet(min, max) {
    var e = extPrice();
    if (e) { e.priceMin = min || null; e.priceMax = max || null; }
    else { filter.priceMin = min || 0; filter.budget = max || 0; }
  }
  function priceRange() {
    var step = priceStep(), v = priceGet();
    var top = Math.max(priceTop(), v.max, v.min, step);
    return { step: step, top: Math.ceil(top / step) * step };
  }
  function moneyText(v) {
    return v >= 1000000 ? (v / 1000000).toLocaleString('he-IL', { maximumFractionDigits: 2 }) + ' מיליון ₪' : '₪' + Math.round(v).toLocaleString('he-IL');
  }
  var priceDragT = 0;
  function renderPrice() {
    var host = $('swFBudget'), r = priceRange(), v = priceGet();
    if (!host.querySelector('.sw-range')) {
      host.innerHTML = '<div class="sw-range-out"><span id="swPMinOut"></span><span id="swPMaxOut"></span></div>' +
        '<div class="sw-range"><div class="sw-range-track"><div class="sw-range-fill"></div></div>' +
        '<div class="sw-range-h" role="slider" tabindex="0" data-h="min" aria-label="מחיר מינימלי"></div>' +
        '<div class="sw-range-h" role="slider" tabindex="0" data-h="max" aria-label="מחיר מקסימלי"></div></div>';
      bindPrice(host);
    }
    var lo = Math.min(v.min, r.top), hi = v.max ? Math.min(v.max, r.top) : r.top;
    var pl = lo / r.top * 100, ph = hi / r.top * 100;
    var hs = host.querySelectorAll('.sw-range-h');
    hs[0].style.right = pl + '%'; hs[1].style.right = ph + '%';
    var fill = host.querySelector('.sw-range-fill');
    fill.style.right = pl + '%'; fill.style.width = (ph - pl) + '%';
    var minT = lo ? 'מ-' + moneyText(lo) : 'ללא הגבלה', maxT = v.max && v.max < r.top ? 'עד ' + moneyText(hi) : 'ללא הגבלה';
    $('swPMinOut').textContent = minT; $('swPMaxOut').textContent = maxT;
    [[hs[0], lo, minT], [hs[1], hi, maxT]].forEach(function (x) {
      x[0].setAttribute('aria-valuemin', '0'); x[0].setAttribute('aria-valuemax', String(r.top));
      x[0].setAttribute('aria-valuenow', String(x[1])); x[0].setAttribute('aria-valuetext', x[2]);
    });
  }
  function priceMove(which, val) {
    var r = priceRange(), v = priceGet();
    val = Math.max(0, Math.min(r.top, Math.round(val / r.step) * r.step));
    var lo = v.min, hi = v.max || r.top;
    if (which === 'min') lo = Math.min(val, hi - r.step);
    else hi = Math.max(val, lo + r.step);
    lo = Math.max(0, lo);
    priceSet(lo, hi >= r.top ? 0 : hi);
    renderPrice();
    // המונה על "הצגת N נכסים" מתעדכן תוך כדי גרירה, בקצב סביר
    if (!priceDragT) priceDragT = setTimeout(function () { priceDragT = 0; renderFilter(); }, 120);
  }
  function bindPrice(host) {
    var track = host.querySelector('.sw-range'), drag = null;
    function valAt(x) {
      var b = track.getBoundingClientRect();
      return (b.right - x) / b.width * priceRange().top;   // ‏RTL: הזול מימין
    }
    track.addEventListener('pointerdown', function (e) {
      var h = e.target.closest('.sw-range-h');
      if (!h) {   // הקשה על המסילה - הידית הקרובה זזה לשם
        var v = valAt(e.clientX), g = priceGet(), hi = g.max || priceRange().top;
        h = host.querySelector('[data-h="' + (Math.abs(v - g.min) <= Math.abs(v - hi) ? 'min' : 'max') + '"]');
        priceMove(h.dataset.h, v);
      }
      drag = h.dataset.h; h.focus();
      track.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    track.addEventListener('pointermove', function (e) { if (drag) priceMove(drag, valAt(e.clientX)); });
    function end() { if (drag) { drag = null; clearTimeout(priceDragT); priceDragT = 0; renderFilter(); } }
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    host.addEventListener('keydown', function (e) {
      var h = e.target.closest('.sw-range-h');
      if (!h) return;
      var r = priceRange(), g = priceGet(), cur = h.dataset.h === 'min' ? g.min : (g.max || r.top);
      // ‏RTL: חץ שמאלה מעלה את הערך (הזול מימין), כמו input range בכיוון rtl
      var k = { ArrowLeft: r.step, ArrowUp: r.step, ArrowRight: -r.step, ArrowDown: -r.step, PageUp: 10 * r.step, PageDown: -10 * r.step }[e.key];
      if (e.key === 'Home') k = -cur;
      if (e.key === 'End') k = r.top - cur;
      if (k === undefined) return;
      e.preventDefault();
      priceMove(h.dataset.h, cur + k);
      clearTimeout(priceDragT); priceDragT = 0; renderFilter();
    });
  }
  function renderFilter() {
    renderExtChips();
    document.querySelectorAll('#swFDeal [data-deal]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.deal === filter.deal));
    });
    var cd = $('swFCDeal');
    cd.hidden = filter.deal !== 'commercial';
    if (!cd.hidden) {
      cd.innerHTML = [['', 'הכול'], ['sale', 'למכירה'], ['rent', 'להשכרה']].map(function (x) {
        // בלי התקציב: הוא מתאפס במעבר בין השכרה למכירה, ומונה מולו היה מסתיר את האפשרות השנייה
        var n = countFor({ cdeal: x[0], budget: 0, priceMin: 0 });
        return n || x[0] === (filter.cdeal || '') ? chip(esc(x[1]) + ' · ' + n, 'data-cdeal="' + x[0] + '"', x[0] === (filter.cdeal || '')) : '';
      }).join('');
    }
    var base = { area: 'all', near: null };
    var aroundN = countFor({ area: 'around', near: null });
    var towns = {};
    all.forEach(function (p) { if (p.city && dealOk(p, filter.deal)) towns[p.city] = (towns[p.city] || 0) + 1; });
    var aroundLabel = mainCity === 'עפולה' ? 'יישובי העמק סביב עפולה' : 'יישובים סביב ' + mainCity;
    var html = chip('<span aria-hidden="true">📍</span> לפי המיקום שלי', 'data-area="near"', !!filter.near) +
      chip('כל ' + esc(marketLabel) + ' · ' + countFor(base), 'data-area="all"', !filter.near && filter.area === 'all') +
      chip(esc(mainCity) + ' · ' + countFor({ area: 'main', near: null }), 'data-area="main"', !filter.near && filter.area === 'main');
    if (aroundN) html += chip(esc(aroundLabel) + ' · ' + aroundN, 'data-area="around"', !filter.near && filter.area === 'around');
    if (Object.keys(towns).length) html += chip('לפי יישוב ' + (townsOpen ? '▴' : '▾'), 'data-toggle="towns" aria-expanded="' + townsOpen + '"', townsOpen || filter.area.indexOf('city:') === 0, 'sw-chip-tg');
    // "אזור אחר" רק כשיש שוק חי נוסף עם נכסים - אף פעם לא אזור ריק
    if (!otherCounts) loadOtherCounts();
    else if (otherGroups().length) html += chip('אזור אחר ' + (otherOpen ? '▴' : '▾'), 'data-toggle="other" aria-expanded="' + otherOpen + '"', otherOpen, 'sw-chip-tg');
    $('swFArea').innerHTML = html;

    var tw = $('swFTowns');
    tw.hidden = !townsOpen;
    tw.innerHTML = Object.keys(towns).sort(function (a, b) { return towns[b] - towns[a]; }).map(function (c) {
      return chip(esc(c) + ' · ' + towns[c], 'data-area="city:' + esc(c) + '"', filter.area === 'city:' + c);
    }).join('');

    $('swFOther').hidden = !otherOpen;
    if (otherOpen) renderOther();

    // "כל הנכסים": מחירי מכירה ושכירות על אותה מסילה הם חסרי משמעות - המחיר מופיע אחרי בחירת עסקה
    var mixedDeal = filter.deal === 'all';
    $('swFBudget').hidden = $('swFBudgetL').hidden = mixedDeal;
    if (!mixedDeal) renderPrice();
    var showRooms = filter.deal !== 'commercial';
    $('swFRooms').hidden = $('swFRoomsL').hidden = !showRooms;
    $('swFRooms').innerHTML = [0, 3, 4, 5].map(function (v) { return chip(v ? v + '+' : 'הכול', 'data-rooms="' + v + '"', filter.rooms === v); }).join('');
    // ‏V3: "✨ רק נכסים עם הדמיה" - רק אחרי שההדמיות נטענו, ורק כשיש כאלה בסינון
    var vizN = vizReady ? countFor({ viz: true }) : 0;
    $('swFViz').hidden = $('swFVizL').hidden = !vizReady || (!vizN && !filter.viz);
    $('swFViz').innerHTML = chip('✨ רק נכסים עם הדמיה ' + n(vizN), 'data-viz="1"', !!filter.viz);
    // סוג בלי אף נכס בסינון אינו מוצג (חוץ מהנבחר) - לעולם לא בחירה שמובילה לאפס
    var commDeal = filter.deal === 'commercial';
    $('swFType').innerHTML = chip('הכול', 'data-type=""', !filter.type) + TYPES.filter(function (t) {
      return mixedDeal ? !t[3] : commDeal ? !!t[3] : !t[3] && t[0] !== 'comm';
    }).map(function (t) {
      var k = countFor({ type: t[0] });
      return k || filter.type === t[0] ? chip(esc(t[1]) + ' ' + n(k), 'data-type="' + t[0] + '"', filter.type === t[0]) : '';
    }).join('');
    var reelN = countFor({ reel: true });
    $('swFReel').hidden = $('swFReelL').hidden = !reelN && !filter.reel;
    $('swFReel').innerHTML = chip('▶ רק נכסים עם סרטון ' + n(reelN), 'data-reelchip="1"', !!filter.reel);
    // §2: רק כשבשוק ובעסקה הזו יש לפחות דירה אחת ביריד עכשיו - אחרת לא מוצג בכלל (לא מתג כבוי ולא "0")
    var fairN = countFor({ fair: true, area: 'all', near: null, budget: 0, priceMin: 0, rooms: 0, type: '', viz: false, reel: false });
    $('swFFair').hidden = $('swFFairL').hidden = $('swFFairH').hidden = !fairN && !filter.fair;
    $('swFFair').innerHTML = chip('רק דירות מהיריד', 'data-fairchip="1"', !!filter.fair);
    $('swFPhotos').innerHTML = chip(esc(window.NoPhoto ? NoPhoto.STR.toggle : 'רק נכסים עם תמונות'), 'data-photos="1"', !!filter.photos);
    var c = shownCount();
    $('swFCount').textContent = c === 1 ? 'נכס אחד מתאים' : c + ' נכסים מתאימים';
    // ‏A4 (גבריאלה 20:30): השורה לקורא מסך, בהשהיה כדי שלא תוקרא אחרי כל לחיצה
    clearTimeout(fSrT);
    fSrT = setTimeout(function () { var sr = $('swFSr'); if (sr) sr.textContent = c === 0 ? 'אין נכסים שמתאימים לסינון' : c === 1 ? 'מוצג נכס אחד' : 'מוצגים ' + c + ' נכסים'; }, 700);
    // הכפתור אומר מה יקרה בתצוגה שבה נמצאים (P0-3 §4); מ"אהבתי" - בתצוגה שאליה נחזור (‏P0-E)
    var dest = view === 'likes' ? likesReturnView() : view;
    $('swFGo').textContent = dest === 'list' ? (view === 'likes' ? 'הצגת ' + c + ' נכסים ברשימה' : 'הצגת ' + c + ' נכסים') : dest === 'map' ? 'הצגת ' + c + ' נכסים במפה' : 'הצגת ' + c + ' נכסים בהחלקה';
    $('swFLikesNote').hidden = view !== 'likes';
    var nf = activeFilters(), badge = $('swFBadge'), sb = $('swSumBadge');
    badge.hidden = !nf; badge.textContent = nf || '';
    // בטלפון הסינון נפתח רק מהגלולה שבראש המסך - המונה עליה
    if (sb) { sb.hidden = !nf; sb.textContent = nf || ''; }
    var fl = nf ? 'סינון, ' + nf + ' פעילים' : 'סינון';
    $('swFilterBtn').setAttribute('aria-label', fl); $('swFilterBtn').title = fl;
    /* ‏A4: אפס תוצאות - הכפתור מושבת עם "אין תוצאות. אפשר לשנות את הסינון". חוץ מהיריד: שם
       אפס הוא כרטיס "כרגע אין יריד פעיל" עם ההרשמה, ולכן הכפתור נשאר */
    var none = c === 0 && !filter.fair;
    $('swFGo').disabled = none;
    $('swFGo').setAttribute('aria-disabled', String(none));
    if (none) $('swFGo').textContent = 'אין תוצאות. אפשר לשנות את הסינון';
    renderSummary();
  }
  var fSrT = 0;
  function summaryDeal() {
    if (filter.deal === 'commercial') {
      return 'מסחרי' + (filter.cdeal ? (filter.cdeal === 'rent' ? ' להשכרה' : ' למכירה') : '');
    }
    var typeLab = '';
    if (filter.type) {
      var row = TYPES.filter(function (x) { return x[0] === filter.type; })[0];
      typeLab = row ? row[1] : '';
    }
    var noun = typeLab || (filter.residential ? 'דירות' : '');
    if (filter.deal === 'sale') return noun ? noun + ' למכירה' : 'למכירה';
    if (filter.deal === 'rent') return noun ? noun + ' להשכרה' : 'להשכרה';
    return noun || 'כל הנכסים';
  }
  function renderSummary() {
    var deal = summaryDeal();
    var area = filter.near ? 'לידי' : filter.area === 'all' ? marketLabel : filter.area === 'main' ? mainCity :
      filter.area === 'around' ? 'יישובי הסביבה' : filter.area.slice(5);
    $('swSumText').textContent = (filter.fair ? 'יריד הבתים הפתוחים · ' : '') + deal + ' · ' + area + (filter.viz ? ' · ✨ הדמיה' : '');
  }
  function marketOfCity(city) {
    var list = (window.ShukMarkets && ShukMarkets.list) || [];
    for (var i = 0; i < list.length; i++) if ((list[i].places || []).indexOf(city) >= 0) return list[i];
    return null;
  }
  function otherIn(group) {
    return ((window.ShukMarkets && ShukMarkets.list) || []).filter(function (m) {
      return m.live && REGION_GROUPS[group].indexOf(m.slug) >= 0 && (!market || m.slug !== market.slug) && otherCounts && otherCounts[m.slug];
    });
  }
  function otherGroups() { return Object.keys(REGION_GROUPS).filter(function (g) { return otherIn(g).length; }); }
  function renderOther() {
    var groups = otherGroups();
    if (groups.length && groups.indexOf(otherGroup) < 0) otherGroup = groups[0];
    document.querySelectorAll('#swFOtherTabs [data-group]').forEach(function (b) {
      b.hidden = groups.indexOf(b.dataset.group) < 0;   // לשונית בלי שווקים עם נכסים - מוסתרת
      b.setAttribute('aria-selected', String(b.dataset.group === otherGroup));
    });
    var box = $('swFOtherList');
    if (!otherCounts) { box.innerHTML = '<p class="sw-fnote">טוען…</p>'; loadOtherCounts(); return; }
    var list = ((window.ShukMarkets && ShukMarkets.list) || []).filter(function (m) {
      return m.live && REGION_GROUPS[otherGroup].indexOf(m.slug) >= 0 && (!market || m.slug !== market.slug) && otherCounts[m.slug];
    });
    // אזורים בלי נכסים אינם מוצגים כלל
    box.innerHTML = list.length ? list.map(function (m) {
      return chip(esc(m.label) + ' · ' + otherCounts[m.slug], 'data-market="' + esc(m.slug) + '"', false);
    }).join('') : '';
    box.hidden = !list.length;
  }
  var otherLoading = false;
  function loadOtherCounts() {
    if (otherLoading || otherCounts) return;
    if (!sb) { otherCounts = {}; return; }
    otherLoading = true;
    var done = function () { otherLoading = false; renderFilter(); };
    sb.from('properties').select('city').eq('status', 'active').limit(1000).then(function (r) {
      otherCounts = {};
      ((r && r.data) || []).forEach(function (row) {
        var m = marketOfCity(row.city);
        if (m) otherCounts[m.slug] = (otherCounts[m.slug] || 0) + 1;
      });
      done();
    }, function () { otherCounts = {}; done(); });
  }

  var filterOpener = null;
  function openFilter(opener) {
    filterOpener = opener || document.activeElement;
    renderFilter();
    openDialog($('swFilter'));
  }
  function closeFilter() { closeDialog($('swFilter'), filterOpener); }

  $('swFilter').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.deal) { if (b.dataset.deal !== filter.deal) { filter.type = ''; filter.cdeal = ''; } filter.deal = b.dataset.deal; filter.budget = 0; filter.priceMin = 0; if (filter.deal === 'commercial') filter.rooms = 0; renderFilter(); return; }
    if (b.hasAttribute('data-cdeal')) { filter.cdeal = b.getAttribute('data-cdeal'); filter.budget = 0; filter.priceMin = 0; renderFilter(); return; }
    if (b.dataset.toggle === 'towns') { townsOpen = !townsOpen; renderFilter(); return; }
    if (b.dataset.toggle === 'other') { otherOpen = !otherOpen; renderFilter(); return; }
    if (b.dataset.group) { otherGroup = b.dataset.group; renderOther(); return; }
    if (b.dataset.market) {
      var m = window.ShukMarkets && ShukMarkets.bySlug(b.dataset.market);
      if (m && window.CityContext) {
        shukTrack('region_select', { region: m.slug, group: otherGroup, via: 'swipe_filter' });
        CityContext.choose(m, 'choice');
        location.reload();
      }
      return;
    }
    if (b.dataset.area === 'near') { askLocation(); return; }
    if (b.dataset.area) {
      filter.area = b.dataset.area; filter.near = null;
      shukTrack('region_select', { region: market ? market.slug : '', group: 'live', via: 'swipe_filter' });
      renderFilter(); return;
    }
    if (b.dataset.rooms) { filter.rooms = Number(b.dataset.rooms); renderFilter(); return; }
    if (b.dataset.viz) { filter.viz = !filter.viz; renderFilter(); return; }
    if (b.dataset.type !== undefined) { filter.type = b.dataset.type; renderFilter(); return; }
    if (b.dataset.fairchip) { filter.fair = !filter.fair; shukTrack('swipe_filter_nofee', { on: filter.fair ? 1 : 0 }); renderFilter(); return; }
    if (b.dataset.reelchip) { filter.reel = !filter.reel; renderFilter(); return; }
    if (b.dataset.photos) { filter.photos = !filter.photos; store('sk_swipe_photos_only', filter.photos ? null : '0'); renderFilter(); return; }
  });
  function askLocation() {
    var note = $('swFLocNote');
    if (!navigator.geolocation) { note.textContent = 'הדפדפן לא מאפשר לאתר מיקום.'; return; }
    note.textContent = 'מאתרים את המיקום…';
    navigator.geolocation.getCurrentPosition(function (pos) {
      filter.near = [pos.coords.latitude, pos.coords.longitude];
      note.textContent = '';
      shukTrack('region_select', { region: market ? market.slug : '', group: 'live', via: 'my_location' });
      renderFilter();
    }, function () {
      // סירוב משאיר את הבחירה הקודמת
      note.textContent = 'לא התקבלה הרשאה למיקום. הבחירה הקודמת נשארה.';
    }, { timeout: 10000, maximumAge: 300000 });
  }
  // ‏R5-5: ✕ על צ'יפ "מדף הבית" מוריד את המסנן הזה בלבד
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-ext]');
    if (!b) return;
    removeExt(b.getAttribute('data-ext'));
    renderFilter();
  });
  $('swFReset').addEventListener('click', function () {
    ext = null; extQs = '';   // ‏"ניקוי הכול" - גם מה שהגיע מדף הבית
    // "ניקוי הכול": גם היריד, סוג הנכס והמיון; "רק עם תמונות" חוזר לדלוק
    filter = { deal: filter.deal, area: 'all', budget: 0, priceMin: 0, rooms: 0, near: null, type: '', residential: filter.residential, photos: true, fair: false, viz: false, reel: false };
    sortKey = 'rec'; syncSortBtn();
    store('sk_swipe_photos_only', null);
    shukTrack('swipe_filter_clear', { view: view });
    townsOpen = otherOpen = false; renderFilter();
  });
  $('swFGo').addEventListener('click', function () {
    /* ‏1.11.2026: ‏swipe_start נספר בלחיצה שמובילה להחלקה (דף הבית, גבריאלה, המועדפים,
       היריד). כאן זה החלת סינון בתוך ההחלקה, ולכן אירוע משלו - אחרת כניסה מדף הבית
       ואחריה סינון נספרו כשתי התחלות. */
    var sp = { deal: filter.deal, region: market ? market.slug : '' };
    if (filter.viz) sp.viz = 1;
    if (filter.fair) sp.fair = 1;
    shukTrack('swipe_filter_apply', sp);
    closeFilter();
    buildDeck();
    /* ‏P0-E: מ"אהבתי" הסינון לא משנה את הרשימה השמורה - עוברים לתצוגה שממנה הגיעו */
    if (view === 'likes') { setView(likesReturnView()); window.scrollTo(0, 0); }
    if (view === 'deck') maybeTour();
    maybeResume();
  });
  $('swSum').addEventListener('click', function () { openFilter(this); });
  $('swFilterBtn').addEventListener('click', function () { openFilter(this); });

  /* ---------- דיאלוגים: מלכודת פוקוס, Escape, והחזרת הפוקוס ---------- */
  var openStack = [];
  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll('a[href],button:not([disabled]),input,textarea,select,[tabindex]:not([tabindex="-1"]),[role="button"]'),
      function (el) { return el.offsetParent !== null; });
  }
  /* גובה שורת הפעולות: הגיליון נעצר מעליה, וכפתור הנגישות וגבריאלה יושבים מעליה (‏swipe.css) */
  function measureActions() {
    var act = $('swActions');
    var hgt = act && act.getBoundingClientRect().height;
    if (hgt) document.documentElement.style.setProperty('--sw-act-h', Math.ceil(hgt) + 'px');
  }
  measureActions();
  window.addEventListener('resize', measureActions);
  /* ‏P1-L: חלון שנפתח עם תוכן מתחיל בראש הגולל. רינדור מחדש בתוך חלון פתוח (שבב בסינון)
     אינו עובר כאן, ולכן שומר את המיקום */
  function resetScroll(el) { if (el) { el.scrollTop = 0; el.scrollLeft = 0; } }
  function resetDialogScroll(el) { el.querySelectorAll('.sw-dscroll, .sw-fbody').forEach(resetScroll); }
  function openDialog(el) {
    resetDialogScroll(el);
    // ושוב אחרי שהתמונות התחילו להיטען - נגד עיגון גלילה
    requestAnimationFrame(function () { resetDialogScroll(el); });
    el.hidden = false;
    document.body.classList.add('sw-locked');
    openStack.push(el);
    setTimeout(reelSync, 0);
    /* הפוקוס על כותרת החלון (‏tabindex=-1, בלי טבעת) ולא על הכפתור הראשון: בטלפון "ניקוי הכול"
       נפתח עם מסגרת זהב, כאילו נבחר (דיווח של תומר, 29.10). קורא מסך מקריא את הכותרת */
    setTimeout(function () {
      var h = el.querySelector('h2, h3');
      if (h && h.getClientRects().length) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); return; }
      var f = focusables(el)[0]; if (f) f.focus({ preventScroll: true });
    }, 30);
  }
  function closeDialog(el, back) {
    if (el.hidden) return;
    el.hidden = true;
    openStack = openStack.filter(function (x) { return x !== el; });
    if (!openStack.length) document.body.classList.remove('sw-locked');
    if (back && back.focus && document.contains(back)) back.focus({ preventScroll: true });
    setTimeout(reelSync, 0);
    // גיליון תחתון שחיכה בתור עולה 600ms אחרי שהדיאלוג נסגר
    setTimeout(bsDrain, 600);
  }
  document.addEventListener('keydown', function (e) {
    var top = openStack[openStack.length - 1];
    if (top && e.key === 'Escape') {
      e.preventDefault();
      if (top === $('swSheet')) closeSheet(); else if (top === $('swFilter')) closeFilter(); else if (top === $('swTour')) endTour(false);
      else if (top === $('swBsWrap')) bsClose('esc');
      return;
    }
    if (top && e.key === 'Tab') {
      var f = focusables(top);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-close]');
    if (!c) return;
    if (c.closest('#swSheet')) closeSheet();
    else if (c.closest('#swFilter')) closeFilter();
  });

  /* ---------- 3. החפיסה ---------- */
  var deck = [], idx = 0, history_ = [], likes = loadLikes(), view = 'deck';

  /* ---------- 3א. "ממשיכים מאיפה שעצרתם" (R8, 28.10.2026) ----------
     רשימת הנכסים שכבר הוצגו נשמרת **במכשיר בלבד** (‏sk_swipe_seen_v1), עד 500 נכסים ועד 60 יום:
     ‏{v, last: תחילת הביקור הקודם, items: {id: [ts, 'v' נצפה | 'p' דילוג, מחיר, יחידת מחיר]}}.
     בלי פרטים אישיים ובלי שליחה לשרת. אחסון חסום (Safari פרטי) - ‏sessionStorage, ואז זיכרון.
     כתיבה: קוראים, ממזגים (החדש מנצח) וכותבים - שתי לשוניות לא דורסות זו את זו. ‏docs/swipe-mode.md */
  var SEEN_KEY = 'sk_swipe_seen_v1', SEEN_MAX = 500, SEEN_TTL = 60 * 864e5;
  var seenBack = (function () {
    var t = 'sk_swipe_seen_t';
    try { localStorage.setItem(t, '1'); localStorage.removeItem(t); return localStorage; } catch (e) {}
    try { sessionStorage.setItem(t, '1'); sessionStorage.removeItem(t); return sessionStorage; } catch (e) {}
    return null;
  })();
  var seenMem = null;
  function seenPrune(o) {
    var now = Date.now(), it = {};
    Object.keys(o.items).filter(function (k) { var r = o.items[k]; return Array.isArray(r) && now - r[0] < SEEN_TTL; })
      .sort(function (a, b) { return o.items[b][0] - o.items[a][0]; }).slice(0, SEEN_MAX)
      .forEach(function (k) { it[k] = o.items[k]; });
    o.items = it;
    return o;
  }
  function seenLoad() {
    var o = null;
    try { o = JSON.parse((seenBack ? seenBack.getItem(SEEN_KEY) : seenMem) || 'null'); } catch (e) { o = null; }
    if (!o || o.v !== 1 || !o.items || typeof o.items !== 'object') o = { v: 1, last: 0, items: {} };
    // ‏A2-4: המקום בחפיסה לכל מצב (‏fair - היריד, ‏all - שאר הנכסים): מזהה הכרטיס העליון, או 'end'
    if (!o.pos || typeof o.pos !== 'object') o.pos = {};
    return seenPrune(o);
  }
  var seen = seenLoad(), seenDirty = {}, seenWipe = false, seenT = 0;
  function seenFlush() {
    clearTimeout(seenT); seenT = 0;
    var o = seenLoad();
    if (seenWipe) { o.items = {}; seenWipe = false; }
    Object.keys(seenDirty).forEach(function (k) { if (!o.items[k] || o.items[k][0] <= seenDirty[k][0]) o.items[k] = seenDirty[k]; });
    o.last = Math.max(o.last || 0, seen.last || 0);
    o.pos = Object.assign({}, o.pos, seen.pos);
    seenPrune(o);
    var raw = JSON.stringify(o);
    try { if (seenBack) seenBack.setItem(SEEN_KEY, raw); else seenMem = raw; } catch (e) { seenMem = raw; seenBack = null; }
    seen = o; seenDirty = {};
  }
  function seenSoon() { if (!seenT) seenT = setTimeout(seenFlush, 500); }
  window.addEventListener('pagehide', function () { if (seenT || seenWipe) seenFlush(); });
  // לשונית אחרת כתבה: רק הזיכרון מתעדכן - החפיסה הנוכחית לא קופצת באמצע החלקה
  window.addEventListener('storage', function (e) {
    if (e.key !== SEEN_KEY) return;
    seen = seenLoad();
    Object.keys(seenDirty).forEach(function (k) { seen.items[k] = seenDirty[k]; });
  });
  function seenMark(p, act) {
    if (!p || !p.id) return;
    var old = seen.items[p.id];
    // דילוג גובר על צפייה; צפייה חוזרת מעדכנת זמן ומחיר (כך "המחיר ירד" מופיע פעם אחת)
    var rec = [Date.now(), act === 'v' && old && old[1] === 'p' ? 'p' : act, Number(p.price) || 0, p.price_unit || ''];
    seen.items[p.id] = rec; seenDirty[p.id] = rec;
    seenSoon();
  }
  function seenCount() { return Object.keys(seen.items).length; }
  /* גבול הביקור: פעם אחת ללשונית. ‏prev = תחילת הביקור הקודם; "חוזר/ת" - היה ביקור, עברו
     יותר מ-30 דקות, ויש נכסים שכבר נראו */
  var visit = (function () {
    var g = null;
    try { g = JSON.parse(sessionStorage.getItem('sk_swipe_visit') || 'null'); } catch (e) { g = null; }
    if (g && typeof g.p === 'number') return g;
    var now = Date.now(), prev = seen.last || 0;
    g = { p: prev, r: !!(prev && now - prev > 30 * 60000 && seenCount()) };
    seen.last = now; seenFlush();
    try { sessionStorage.setItem('sk_swipe_visit', JSON.stringify(g)); } catch (e) {}
    return g;
  })();
  /* מצב הנכס בחפיסה: liked (לא בחפיסה - הוא ב"אהבתי") · new (נוסף מאז הביקור הקודם) · drop
     (המחיר ירד מאז שנראה, אותה יחידה) · unseen · seen. מחיר 0 או ריק ("לפי בקשה") - לא ירידה */
  function seenState(p) {
    if (likes.indexOf(p.id) >= 0) return 'liked';
    var r = seen.items[p.id];
    if (!r) return visit.r && visit.p && Date.parse(p.created_at) > visit.p ? 'new' : 'unseen';
    var pr = Number(p.price) || 0;
    if (pr > 0 && r[2] > 0 && (p.price_unit || '') === (r[3] || '') && pr < r[2]) return 'drop';
    return 'seen';
  }
  /* חלוקה יציבה: הסדר שבתוך כל דלי נשאר הסדר של היום (מיון, רילס, מרחק, יריד) */
  function seenSplit(list) {
    var b = { fresh: [], again: [], state: new Map() }, n = [], d = [], u = [];
    list.forEach(function (p) {
      var s_ = seenState(p);
      b.state.set(p.id, s_);
      if (s_ === 'new') n.push(p); else if (s_ === 'drop') d.push(p); else if (s_ === 'unseen') u.push(p);
      else if (s_ === 'seen') b.again.push(p);
    });
    b.fresh = n.concat(d, u);
    b.again.sort(function (x, y) { return seen.items[x.id][0] - seen.items[y.id][0]; });
    return b;
  }
  var pidWant = params.get('pid');   // ‏?pid=<id>: הכרטיס הזה ראשון, גם אם נראה או נשמר; לא נכתב חזרה לכתובת
  /* ‏shown: כמה ממומנים וכתבות **הוצגו** בביקור (התקרה היא לביקור). ‏counts: כמה
     נכנסו לחפיסה הנוכחית, ומתחיל ממה שכבר הוצג. עד כאן ספרנו כרטיס כשנבנה, ולכן
     החפיסה שנבנית מאחורי חלון הסינון בטעינה - ואיש לא רואה - "ניצלה" את הכתבה
     ואת הממומנים, ואחרי "התחילו להחליק" הם לא הופיעו בכלל */
  var shown = { sponsored: 0, articles: 0 };
  var counts = { sponsored: 0, articles: 0 };
  var firstSession = (function () {
    var key = 'sk_feed_session_counted', n;
    try {
      n = Number(localStorage.getItem('sk_feed_sessions')) || 0;
      if (!sessionStorage.getItem(key)) { n += 1; localStorage.setItem('sk_feed_sessions', String(n)); sessionStorage.setItem(key, '1'); }
    } catch (e) { n = 1; }
    return n <= 1;
  })();
  function loadLikes() {
    if (window.ShukLikes) return window.ShukLikes.list();
    try { return JSON.parse(store('sk_swipe_likes') || '[]') || []; } catch (e) { return []; }
  }
  function saveLikes() { store('sk_swipe_likes', JSON.stringify(likes.slice(-200))); renderLikes(); }
  /* הרשימה בזיכרון מתעדכנת כשלשונית אחרת שומרת (הלב בדף היועץ, הפאנל בכותרת) - אחרת
     הלייק הבא כאן היה כותב את העותק הישן ומוחק את מה שנשמר שם */
  window.addEventListener('storage', function (e) {
    if (e.key !== 'sk_swipe_likes') return;
    likes = loadLikes(); renderLikes(); syncActions();
    if (view === 'likes') renderLikesView();
  });
  /* אחרי הלייק הראשון הלב שבראש המסך הופך לגלולה "♥ N · המועדפים" */
  function renderLikes() {
    $('swLikesN').textContent = likes.length;
    $('swLikesL').hidden = !likes.length;
    $('swLikes').classList.toggle('is-pill', likes.length > 0);
    // ‏P1-H: נוסח אחד לכל כפתורי הלב באתר (גם בכותרת, ‏P1-E)
    var ll = likes.length ? 'המועדפים (' + likes.length + ')' : 'המועדפים';
    $('swLikes').setAttribute('aria-label', ll); $('swLikes').title = ll;
    // ‏Variant C: אותו מונה במסילה, ומוסתר באפס
    $('swRailLikesN').textContent = likes.length;
    $('swRailLikesN').hidden = !likes.length;
    $('swRailLikes').setAttribute('aria-label', ll);
    if (view === 'likes') renderLikesView();
  }

  /* הכרטיסים שבשלים במקום הזה (לפני הדחייה של R1) */
  function slotsAt(pos, longDeck) {
    var out = [];
    SEQ_CONFIG.slots.forEach(function (s) {
      var at = firstSession && s.firstSessionAt ? s.firstSessionAt : longDeck && s.longAt ? s.longAt : s.at;
      if (at === pos) out.push(s.kind);
    });
    if (filter.deal === 'all' && pos === DEAL_PICK_AT) out.push('deal_pick');
    if (adviceOn() && pos >= ADVICE_EVERY && pos % ADVICE_EVERY === 0) out.push('advice');
    var last = SEQ_CONFIG.slots[SEQ_CONFIG.slots.length - 1].at;
    if (pos > last && (pos - last) % SEQ_CONFIG.cycleEvery === 0) {
      var k = (pos - last) / SEQ_CONFIG.cycleEvery - 1;
      out.push(SEQ_CONFIG.cyclePattern[k % SEQ_CONFIG.cyclePattern.length]);
    }
    return out;
  }
  /* ‏aud של מפרסם: 'שוק|עסקאות' (‏'afula-emek|sale,rent'); ריק - כולם */
  function sponAud(s) {
    if (!s.aud) return true;
    var parts = String(s.aud).split('|'), m = parts[0], deals = (parts[1] || '').split(',').filter(Boolean);
    var dk = filter.deal === 'commercial' ? 'com' : filter.deal;
    return (!m || !market || m === market.slug) && (!deals.length || deals.indexOf(dk) >= 0);
  }
  var sponAlt = 0, fastSkips = 0;
  function fillSlot(kind, used) {
    if (kind === 'spon_any') kind = sponAlt++ % 2 ? 'spon_pro' : 'spon_agency';
    if (kind === 'spon_agency' || kind === 'spon_pro') {
      if (!SPONSORED_ENABLED || fastSkips >= 2) return null;   // R6: שני ממומנים שדולגו מהר - הבא נשמט
      if (counts.sponsored >= SEQ_CONFIG.maxSponsored) return null;
      var want = kind === 'spon_agency' ? 'agency' : 'pro';
      var s = SEQ_CONFIG.sponsors.filter(function (x) { return x.kind === want && !used[x.id] && sponAud(x); })[0];
      if (!s) return null;
      used[s.id] = 1; counts.sponsored++;
      return { slot: kind, sponsor: s };
    }
    if (kind === 'deal_pick') { var dc = dealPickCounts(); return dc ? { slot: 'deal_pick', counts: dc } : null; }
    if (kind === 'nc_promo') return ncPromoOk() ? { slot: 'nc_promo', variant: all.some(fairLive) ? 'live' : 'wait' } : null;
    if (kind === 'seller') return sellerOk() ? { slot: 'seller' } : null;
    if (kind === 'advice') {
      if (filter.fair) return null;
      var aud = ADVICE[filter.deal] ? filter.deal : 'sale';
      for (var ti = 0; ti < ADVICE[aud].tips.length; ti++) {
        if (used['adv:' + aud + ti] || shownGet('advice_' + aud + '_' + ti)) continue;
        used['adv:' + aud + ti] = 1;
        return { slot: 'advice', aud: aud, tip: ti };
      }
      return null;
    }
    if (kind === 'article') {
      if (shownGet('article')) return null;
      var a = pickArticle();
      return a ? { slot: 'article', article: a } : null;
    }
    return null;
  }
  /* ---------- כרטיסי הזמנה: יריד, חושבים למכור, כתבה (חלק 5 §3, §5, §6) ----------
     פעם בביקור כל אחד (‏sessionStorage, נספר כשהכרטיס נצפה), ודחייה נשמרת במכשיר */
  var DAY = 864e5;
  function shownGet(k) { return sessGet('sk_swipe_shown_' + k); }
  function adviceOn() {
    if (!document.documentElement.classList.contains('beta-hero')) return false;
    return params.get('advice') === '1';
  }
  function poseImg(k, cls, cut) {
    return '<img class="' + cls + '" src="/assets/gabriela-pose-' + k + '-400.webp" srcset="/assets/gabriela-pose-' + k + '-400.webp 400w, /assets/gabriela-pose-' + k + '-800.webp 800w"' +
      ' sizes="(max-width:760px) 90vw, 420px" width="400" height="379" alt="" decoding="async"' + (cut ? ' style="--cut:' + cut + '"' : '') + ' onerror="this.style.visibility=\'hidden\'">';
  }
  function ago(k) { var t = Number(store(k)) || 0; return t ? Date.now() - t : Infinity; }
  function ncPromoOk() {
    if (filter.fair || shownGet('nc_promo') || store('sk_fair_signed') === '1') return false;
    if (ago('sk_nc_promo_dismiss') < 14 * DAY) return false;
    if (!all.some(fairLive) && ago('sk_nc_promo_wait_seen') < 7 * DAY) return false;   // גרסת ההמתנה: פעם בשבוע
    return true;
  }
  /* מתי מוצע: "כל הנכסים", לא ביריד, לא הוצע בביקור הזה, לא "לא להציע לי שוב", ויש לפחות שתי עסקאות
     עם נכסים (בחירה אחת אינה בחירה). המונים - עם שאר הסינון */
  function dealPickCounts() {
    if (filter.deal !== 'all' || filter.fair || shownGet('deal_pick') || store('sk_swipe_dealpick_off') === '1') return null;
    var cn = { sale: countFor({ deal: 'sale' }), rent: countFor({ deal: 'rent' }), commercial: countFor({ deal: 'commercial', cdeal: '' }) };
    return ['sale', 'rent', 'commercial'].filter(function (k) { return cn[k] > 0; }).length >= 2 ? cn : null;
  }
  function dealPickChoose(c, k) {
    c.acted = true;
    sessSet('sk_swipe_shown_deal_pick');
    shukTrack('swipe_deal_pick', { choice: k, position: c.pos });
    filter.deal = k; filter.cdeal = ''; filter.type = ''; filter.budget = 0; filter.priceMin = 0;
    if (k === 'commercial') filter.rooms = 0;
    // כמו בכרטיס היריד: החפיסה נבנית מחדש עם העסקה שנבחרה; מה שכבר נצפה עובר לסוף (‏seenSplit)
    buildDeck(); renderSummary(); renderFilter();
    toast('מעכשיו: נכסים ' + (k === 'commercial' ? 'מסחריים' : DEAL_LABEL[k]) + '. אפשר לשנות בסינון', 3200);
  }
  function sellerOk() {
    if (filter.fair || shownGet('seller')) return false;
    return ago('sk_seller_dismiss') >= 30 * DAY && ago('sk_seller_sent') >= 180 * DAY;
  }
  /* "דחייה" = המשך בלי פעולה. שתיים (גם בין ביקורים) - הכרטיס יורד ל-14 / 30 יום */
  function promoDismiss(c, how) {
    if (c.slot === 'deal_pick') { shukTrack('swipe_deal_pick', { choice: 'skip', position: c.pos }); return; }
    if (c.slot === 'nc_promo') {
      shukTrack('nc_promo_dismiss', { how: how });
      var n = (Number(store('sk_nc_promo_dn')) || 0) + 1;
      if (n >= 2) { store('sk_nc_promo_dismiss', String(Date.now())); n = 0; }
      store('sk_nc_promo_dn', String(n));
    } else if (c.slot === 'seller') {
      if (how === 'later') { store('sk_seller_dismiss', String(Date.now())); return; }
      var m = (Number(store('sk_seller_dn')) || 0) + 1;
      if (m >= 2) { store('sk_seller_dismiss', String(Date.now())); m = 0; }
      store('sk_seller_dn', String(m));
    }
  }
  /* §6.1: אין במסד עמודת קהל לכתבה, ולכן היא נגזרת מהכותרת - במקום אחד */
  function articleDeal(a) {
    var t = [a.title, a.subtitle, a.slug].join(' ');
    if (a.category === 'בלוג המתווכים' || /שכונות/.test(t)) return '*';
    if (/שכר[\s-]?(ה)?דירה|שכירות|להשכרה|שוכר/.test(t)) return 'rent';
    if (/מסחרי|משרד(ים)?(\s|$)|השקעה|תשואה/.test(t)) return 'com';
    if (/למוכרים|למכירת|בלעדיות|הערכת שווי/.test(t)) return 'seller';
    return 'sale';
  }
  function artSeen() {
    var m = {};
    try { m = JSON.parse(store('sk_swipe_art_seen') || '{}') || {}; } catch (e) { m = {}; }
    Object.keys(m).forEach(function (k) { if (Date.now() - m[k] > 7 * DAY) delete m[k]; });
    return m;
  }
  function pickArticle() {
    var seen = artSeen(), fresh = articles.filter(function (a) { return !seen[a.id]; });
    var want = filter.deal === 'commercial' ? 'com' : filter.deal;
    var sellerDone = ago('sk_seller_dismiss') < 30 * DAY || ago('sk_seller_sent') < 180 * DAY;
    var ok = function (a) {
      var d = articleDeal(a);
      if (d === 'seller') d = want === 'sale' && sellerDone ? 'sale' : 'x';
      return d === want || (d === '*' && want !== 'com') || (want === 'sale' && d === '*');
    };
    return fresh.filter(ok)[0] || fresh.filter(function (a) { return articleDeal(a) !== 'seller' || sellerDone; })[0] || null;
  }
  /* סדר הנכסים בלי תמונות (חלק 3 §7). "רק עם תמונות" דלוק: כל הנכסים עם תמונה, ואחריהם כרטיס
     גשר אחד ואז אלה שבלי (מקודמים, ואז החדשים). כבוי: אלה שבלי נשזרים רק בזנב - 7 עם ואחד בלי,
     לעולם לא שניים ברצף ולא יותר מאחד בכל 8 כרטיסים; מה שלא נכנס בזנב מופיע ברשימה ובמפה */
  var npRest = [];
  /* רילס בסדר "מומלצים": אחד במקומות 2, 6, 10, 14… של הנכסים (מאלה שמתאימים לסינון, בלי חזרה) */
  function promoteReels(list) {
    if (sortKey !== 'rec') return list;
    var reels = list.filter(hasReel);
    if (!reels.length) return list;
    /* ‏list-view ד (31.10): כל נכס שנכנס מסומן ב-used, גם כשהגיע בתורו הרגיל. רילס שכבר נכנס בתורו
       (למשל המקודם הראשון) נבחר שוב למקום של רילס, ‏indexOf החזיר -1, ו-splice(-1, 1) מחק את הנכס
       האחרון ברשימה - כלומר נכס כפול בחפיסה וברשימה, ונכס אחר שנעלם. בשלושה כאלה: 3 כפולים, 3 חסרים */
    var used = new Set(), rest = list.slice(), out = [];
    for (var i = 0; rest.length; i++) {
      var slot = i === 1 || (i > 1 && (i - 1) % 4 === 0);
      var r = slot ? reels.filter(function (x) { return !used.has(x); })[0] : null;
      if (r) { used.add(r); var at = rest.indexOf(r); if (at >= 0) rest.splice(at, 1); out.push(r); continue; }
      var nxt = rest.shift();
      if (used.has(nxt)) { i--; continue; }
      used.add(nxt);
      out.push(nxt);
    }
    return out;
  }
  /* "כל הנכסים" במיון "מומלצים": סדר מעורבב - אקראי אבל קבוע לאורך הביקור (זרע ב-sessionStorage),
     כדי ש"חזרה" מדף נכס או רענון לא יערבבו מחדש. מקודמים נשארים ראשונים */
  function mixSeed() {
    var sd = sessGet('sk_swipe_mix_seed');
    if (!sd || sd === '1') { sd = String(Math.floor(Math.random() * 1e9)); try { sessionStorage.setItem('sk_swipe_mix_seed', sd); } catch (e) {} }
    return sd;
  }
  function mixHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mixOrder(list) {
    var sd = mixSeed(), key = {};
    list.forEach(function (p) { key[p.id] = mixHash(sd + ':' + p.id); });
    return list.slice().sort(function (a, b) { return (!!b.is_promoted - !!a.is_promoted) || (key[a.id] - key[b.id]); });
  }
  function mixedDeck() { return filter.deal === 'all' && sortKey === 'rec'; }
  function deckProps() {
    var props = promoteReels(mixedDeck() ? mixOrder(filtered()) : sortProps(filtered()));
    npRest = [];
    if (filter.photos) {
      var rest = filtered(Object.assign({}, filter, { photos: false })).filter(function (p) { return !hasPhoto(p); });
      npRest = mixedDeck() ? mixOrder(rest) : sortKey === 'rec' ? npOrder(rest) : sortProps(rest);
      return props;
    }
    var W = props.filter(hasPhoto), N = props.filter(function (p) { return !hasPhoto(p); });
    if (sortKey === 'rec') N = npOrder(N);
    var k = Math.min(N.length, Math.floor(W.length / 7)), head = W.length - 7 * k, out = W.slice(0, head);
    for (var i = 0; i < k; i++) out = out.concat(W.slice(head + 7 * i, head + 7 * i + 7), [N[i]]);
    return out;
  }
  function buildDeck() {
    var props = deckProps();
    /* ‏R8: מי שכבר ראה נכסים - קודם חדשים, ירידות מחיר ומה שעוד לא נראה; אחריהם כרטיס "ראיתם
       את כל הנכסים בסינון הזה", ורק ממנו מה שכבר נראה (הישן קודם). ביקור ראשון - כמו היום */
    var part = seenCount() ? seenSplit(props) : null, npAgain = [];
    if (part) {
      props = part.fresh;
      if (npRest.length) { var npp = seenSplit(npRest); npRest = npp.fresh; npAgain = npp.again; npp.state.forEach(function (v, k) { part.state.set(k, v); }); }
    }
    var pinned = null;
    if (pidWant) {
      var pidWant0 = String(pidWant);
      pinned = all.filter(function (x) { return String(x.id) === pidWant0; })[0] || null;
      pidWant = null;
      if (pinned) {
        var notPin = function (x) { return String(x.id) !== pidWant0; };
        props = props.filter(notPin);
        npRest = npRest.filter(notPin);
        if (part) { part.again = part.again.filter(notPin); npAgain = npAgain.filter(notPin); }
      }
    }
    writeUrl();
    counts = { sponsored: shown.sponsored };
    var photoN = props.filter(hasPhoto).length, longDeck = photoN >= 30;
    /* R3: נכסי היריד (עם תמונה) - הראשון במקום 2 ואחריו כל 5, עד 6; השאר בסדר הרגיל */
    var fb = SEQ_CONFIG.fairBoost, fairQ = filter.fair ? [] : props.filter(function (p) { return fairLive(p) && hasPhoto(p); }).slice(0, fb.max);
    var rest = props.filter(function (p) { return fairQ.indexOf(p) < 0; });
    var out = [], used = {}, pos = 1, sinceNon = Infinity, sinceSpon = Infinity, due = [], boostDue = false, lastBoost = false, propN = 0;
    var placed = {};
    var ssOf = function (p) { var s_ = part && part.state.get(p.id); return s_ === 'new' || s_ === 'drop' ? s_ : part ? (s_ === 'seen' ? 'seen' : 'unseen') : ''; };
    if (pinned) { out.push({ slot: 'property', p: pinned, ss: ssOf(pinned), pos: pos++ }); propN++; sinceNon = 1; }
    while (rest.length || fairQ.length) {
      slotsAt(pos, longDeck).forEach(function (k) { due.push({ kind: k, until: pos + SEQ_CONFIG.deferMax }); });
      due = due.filter(function (d) { return d.until >= pos; });
      if (pos === fb.first || (pos > fb.first && (pos - fb.first) % fb.every === 0)) boostDue = true;
      var card = null;
      if (due.length && sinceNon >= SEQ_CONFIG.gap) {
        due.sort(function (a, b) { return SEQ_PRIO.indexOf(a.kind) - SEQ_PRIO.indexOf(b.kind); });
        for (var i = 0; i < due.length && !card; i++) {
          var spon = /^spon/.test(due[i].kind);
          if (spon && sinceSpon < SEQ_CONFIG.sponGap) continue;
          card = fillSlot(due[i].kind, used);
          if (card) { placed[card.slot] = 1; if (spon) sinceSpon = 0; }
          due.splice(i, 1); i--;   // נשמט אם לא מולא (אין מפרסם, נצפה כבר, נדחה)
        }
      }
      if (card) sinceNon = 0;
      else {
        var p;
        if (boostDue && fairQ.length && !lastBoost) { p = fairQ.shift(); boostDue = false; lastBoost = true; }
        else { p = rest.length ? rest.shift() : fairQ.shift(); lastBoost = false; }
        card = { slot: 'property', p: p, ss: ssOf(p) };
        sinceNon++; sinceSpon++; propN++;
      }
      card.pos = pos++;
      out.push(card);
    }
    /* R4: "חושבים למכור" שלא הגיע למקומו בחפיסה קצרה, אחרי 10 נכסים לפחות - פעם אחת לפני הגשר/הסיום,
       ורק כשכלל הרווח (R1) מתקיים; אחרת הוא פשוט לא בחפיסה הזו */
    if (!placed.seller && propN >= 10 && sinceNon >= SEQ_CONFIG.gap) {
      var sc = fillSlot('seller', used);
      if (sc) { sc.pos = pos++; out.push(sc); }
    }
    // הגשר: פעם אחת בחפיסה, רק כשנשארו נכסים מתאימים בלי תמונות. אחריו אין כרטיסי הזמנה
    if (npRest.length) {
      out.push({ slot: 'np_bridge', count: npRest.length, pos: pos++ });
      npRest.forEach(function (p) { out.push({ slot: 'property', p: p, ss: ssOf(p), pos: pos++ }); });
    }
    var again = part ? part.again.concat(npAgain) : [];
    if (again.length) {
      out.push({ slot: 'seen_end', passed: again.filter(function (p) { return seen.items[p.id] && seen.items[p.id][1] === 'p'; }).length, pos: pos++ });
      again.forEach(function (p) { out.push({ slot: 'property', p: p, ss: 'seen', pos: pos++ }); });
    }
    out.push({ slot: 'end', pos: pos });
    /* הגנה: לעולם לא אותו נכס פעמיים בחפיסה (השוואה לפי מזהה, לא לפי האובייקט) */
    var seenIds = {}, dupN = 0;
    out = out.filter(function (c) {
      if (c.slot !== 'property') return true;
      var k = String(c.p.id);
      if (seenIds[k]) { dupN++; return false; }
      seenIds[k] = 1;
      return true;
    });
    if (dupN) { out.forEach(function (c, i) { c.pos = i + 1; }); if (DEBUG) console.assert(false, 'swipe: ' + dupN + ' נכסים כפולים בחפיסה'); }
    if (DEBUG) { npAssert(out); seqAssert(out); }
    deck = out; idx = 0; history_ = [];
    $('swSortN').textContent = countLabel(shownCount());
    renderDeck();
    syncResetSeen();
    // הרשימה מצוירת רק כשהיא מוצגת (‏setView מצייר בכניסה אליה): ציור נסתר הוריד עשרות תמונות קטנות
    if (view === 'list') renderList();
    if (mapReady) drawMapMarkers();
  }
  /* R1 ב-DEBUG: לפחות 3 נכסים בין שני כרטיסים שאינם נכס (חוץ מהגשר והסיום) */
  function seqAssert(out) {
    var last = -Infinity;
    out.forEach(function (c, i) {
      if (c.slot === 'property' || c.slot === 'np_bridge' || c.slot === 'end' || c.slot === 'seen_end') return;
      console.assert(i - last > SEQ_CONFIG.gap, 'swipe seq-v2 R1: ' + c.slot + ' במקום ' + c.pos + ' קרוב מדי לכרטיס הקודם');
      last = i;
    });
  }

  function syncSortBtn() {
    $('swSortBtn').textContent = $('swFSort').textContent = 'מיון: ' + sortLabel() + ' ▾';
    $('swSortBtn').classList.toggle('is-on', sortKey !== 'rec');
    $('swFSort').classList.toggle('is-on', sortKey !== 'rec');
  }
  $('swSortBtn').addEventListener('click', function () { bsOpen('sort'); });
  /* ‏Variant C: בראש גיליון הסינון בטלפון. המיון נפתח אחרי שהסינון נסגר (אחרת bsBlocked מכניס אותו לתור) */
  $('swFTop').addEventListener('click', function (e) {
    var b = e.target.closest('[data-fview]');
    if (b) { closeFilter(); setView(b.dataset.fview); return; }
    if (e.target.closest('#swFSort')) { closeFilter(); setTimeout(function () { bsOpen('sort'); }, 250); }
  });
  function npAssert(out) {
    if (filter.photos) return;
    out.forEach(function (c, i) {
      var win = out.slice(i, i + 8).filter(function (x) { return x.slot === 'property' && !hasPhoto(x.p); }).length;
      if (win > 1) console.error('swipe: יותר מנכס אחד בלי תמונות ב-8 כרטיסים, מקום ' + c.pos);
    });
  }
  var cur = function () { return deck[idx]; };
  function cardHtml(c, top) {
    var dbg = DEBUG ? '<span class="sw-dbg">' + esc(SLOT_LABEL[c.slot === 'property' && fairLive(c.p) ? 'property_fair' : c.slot] || c.slot) + ' · ' + c.pos + '</span>' : '';
    if (c.slot === 'property') {
      var p = c.p, ph = slides(p), adv = advertiser(p), at = (top && c.photo) || 0;
      if (at >= ph.length) at = c.photo = 0;
      var sp = top ? slideKind(ph[at]) : '';
      var np = !ph.length && window.NoPhoto ? npHtml(p, 'swipe') : '';
      var base = ph.length ? slideBase(p, ph[at]) : '';
      /* ‏P0-1: היחס ידוע - ‏data-fit ו-‏--win-h כבר ב-HTML. לא ידוע - ‏pending: הטשטוש, והתמונה
         מתחילה רק כשהיחס הגיע (‏startMain), כדי לבקש את הרוחב הנכון. שקופית לפני/אחרי - כמו קודם */
      var dk = deckSize(), rt = sp === 'ba' ? 0 : RATIO.get(base), fit = '', winH = 0, go = true;
      var ru = !top && slideKind(ph[0]) === 'reel' && !VBAD.has(reelUrl(p)) ? reelUrl(p) : '', vr = ru && (VRATIO.get(ru) || reelGuess(base)), vlock = false;
      if (vr && dk.w) {
        var rf = reelFit(vr, dk.w, dk.h);
        fit = rf.vfit === 'land' ? 'window' : 'cover'; winH = rf.h; vlock = true;
      }       else if (base && sp !== 'ba') {
        if (rt && dk.w) { fit = fitMode(rt * 4000, 4000, dk.w, dk.h); if (fit === 'window') winH = windowH(rt * 4000, 4000, dk.w, dk.h); }
        else { fit = 'pending'; go = SRCW.has(base); }
      }
      /* הכרטיס העליון: התמונה החדה יוצאת מיד (srcset 400/800), והטשטוש רק ברקע */
      var heroNow = !!(top && base && sp !== 'ba');
      if (heroNow) { go = true; preloadHero(base); }
      var img = ph.length ? '<img class="sw-cblur" aria-hidden="true" alt="" data-u="' + esc(base) + '" src="' + esc(sized(base, 40)) + '">' +
        '<img class="sw-cimg' + (fit === 'pending' ? ' sw-wait' : '') + '" draggable="false" data-fb="sw-cimg" data-u="' + esc(base) + '" ' +
        (heroNow ? heroAttr(base) : (go ? imgSrc(base, sp === 'ba' ? cardW() : srcW(base)) : 'data-pend="1"')) + ' alt="' + esc(title(p)) + '"' + (top ? ' fetchpriority="high"' : '') + ' decoding="async">'
        : np || imgFallback(title(p)).replace('sw-img-fb', 'sw-img-fb sw-cimg');
      var gestureHint = (top && !gestured && idx === 0) ? '<p class="sw-gesture-hint">ימינה שומרים · שמאלה מדלגים</p>' : '';
      var bars = '<div class="sw-bars" aria-hidden="true">' + barsHtml(ph, at) + '</div>';
      var facts = [rooms(p) ? rooms(p) + ' חד׳' : '', p.size_sqm ? p.size_sqm + ' מ״ר' : '', p.floor != null && p.floor !== '' ? 'קומה ' + p.floor : ''].filter(Boolean).join(' · ');
      // ‏OpenHouse.live נבדק בכל ציור: חלון שנסגר בזמן שהדף פתוח מוריד את התג בכרטיס הבא
      var nofee = fairLive(p);
      return '<article class="sw-card' + (sp ? ' is-' + sp : '') + (np ? ' is-np' : '') + (hasReel(p) && VBAD.has(reelUrl(p)) ? ' reel-err' : '') + '" data-slot="property"' + (nofee ? ' data-nofee' : '') +
        (fit ? ' data-fit="' + fit + '"' : '') + (winH ? ' style="--win-h:' + winH + 'px"' : '') +
        (ru ? ' data-reel="' + esc(ru) + '"' : '') + (vlock ? ' data-vlock="1"' : '') +
        ' aria-label="' + esc((nofee ? NO_FEE + ', ' : '') + title(p) + ', ' + fmtPrice(p)) + '">' + img + gestureHint +
        '<div class="sw-vlayer">' + (sp ? layerHtml(p, sp) : '') + '</div>' + bars + dbg +
        '<div class="sw-ctop"><span class="sw-tag ' + (p.deal_type === 'rent' ? 'is-rent' : 'is-sale') + '">' + (isComm(p) ? 'מסחרי' : p.deal_type === 'rent' ? 'להשכרה' : 'למכירה') + '</span>' +
        (nofee ? nofeeTag() : '') +
        (c.ss === 'new' ? '<span class="sw-tag is-new">חדש</span>' : c.ss === 'drop' ? '<span class="sw-tag is-drop">המחיר ירד</span>' : '') +
        (p.property_type ? '<span class="sw-tag is-type">' + esc(p.property_type) + '</span>' : '') +
        (hasReel(p) ? '<span class="sw-tag sw-reel-tag"><i aria-hidden="true">▶</i> רילס<b></b></span>' : '') +
        '<span class="sw-count" aria-hidden="true"' + (ph.length > 1 ? '' : ' hidden') + '>' + (at + 1) + '/' + ph.length + '</span></div>' +
        '<button type="button" class="sw-vpill" data-vpill aria-label="איך זה יכול להיראות? מעבר להשוואת לפני ואחרי"' + (top && vizPair.get(p.id) && !sp ? '' : ' hidden') + '>✨ איך זה יכול להיראות?</button>' +
        '<div class="sw-cbody"><p class="sw-price">' + esc(fmtPrice(p)) + '</p>' +
        (nofee ? '<p class="sw-nofee-end">' + esc(FAIR_NAME + ' · ' + OpenHouse.endLabel(p)) + '</p>' : '') +
        (area(p) ? '<p class="sw-area"><span aria-hidden="true">📍</span> ' + esc(area(p)) + '</p>' : '') +
        '<h2 class="sw-ctitle">' + esc(title(p)) + '</h2>' +
        (facts ? '<p class="sw-facts">' + esc(facts) + '</p>' : '') +
        '<p class="sw-where"><span aria-hidden="true">📍</span> ' + esc(where(p)) + '</p>' +
        '<p class="sw-by">' + esc(adv.type === 'private' ? 'מודעה פרטית' : adv.name) + '</p>' +
        // ‏P0-1: כפתור ראשי לדף הנכס בכל שקופית; "פרטים ויצירת קשר" (הגיליון) משני, ובשקופית לפני/אחרי - ההדמיה במקומו
        '<div class="sw-acts"><a class="sw-open" href="/property?id=' + encodeURIComponent(p.id) + '" data-open>לפרטי הנכס ←</a>' +
        '<button type="button" class="sw-up" data-up' + (sp === 'ba' ? ' hidden' : '') + '>פרטים ויצירת קשר <span aria-hidden="true">↑</span></button>' +
        // בנכס מסחרי המוצר הוא "העסק שלך", לא "סגנון אחר" (תומר 6.11)
        '<button type="button" class="sw-vcta" data-studio="slide_cta"' + (sp === 'ba' ? '' : ' hidden') + '>' + (isComm(p) ? 'יש לכם עסק אחר בראש? <b>✨ הדמיה לעסק שלי</b>' : 'רוצים לראות בסגנון אחר? <b>✨ צרו הדמיה</b>') + '</button></div>' +
        // ‏Variant C: בטלפון כפתור זהב אחד במקום שורת sw-acts (מוצג רק שם, ‏swipe.css)
        '<button type="button" class="sw-gold sw-cmain" data-up>לפרטים ויצירת קשר</button></div>' +
        '<span class="sw-stamp is-like" aria-hidden="true">שמירה</span><span class="sw-stamp is-skip" aria-hidden="true">דילוג</span></article>';
    }
    if (c.slot === 'spon_agency') {
      var s = c.sponsor, sa = { type: 'agency', name: s.name, img: s.logo || '' };
      return '<article class="sw-card sw-spon" data-slot="spon_agency" aria-label="' + esc('ממומן: ' + s.name) + '">' + dbg +
        '<span class="sw-spon-badge">ממומן</span><div class="sw-spon-in">' + avatarHtml(sa, 84) +
        '<h2 class="sw-ctitle">' + esc(s.name) + '</h2><p class="sw-spon-desc">' + esc(s.desc || '') + '</p>' +
        (s.count ? '<p class="sw-spon-n">' + esc(s.count) + ' נכסים פעילים</p>' : '') +
        '<button type="button" class="sw-gold" data-spon-cta>השאירו פרטים</button></div></article>';
    }
    if (c.slot === 'spon_pro') {
      var pro = c.sponsor;
      return '<article class="sw-card sw-spon sw-pro" data-slot="spon_pro" aria-label="' + esc('ממומן: ' + pro.field + ', ' + pro.name) + '">' + dbg +
        (pro.video ? '<video class="sw-cimg" muted playsinline loop preload="none" poster="' + esc(pro.poster || '') + '" src="' + esc(pro.video) + '"></video>' : imgFallback(pro.name).replace('sw-img-fb', 'sw-img-fb sw-cimg')) +
        '<span class="sw-spon-badge">ממומן · בעלי מקצוע</span><div class="sw-cbody"><p class="sw-facts">' + esc(pro.field) + '</p><h2 class="sw-ctitle">' + esc(pro.name) + '</h2>' +
        (pro.mortgage ? '<button type="button" class="sw-gold" data-spon-cta>השאירו פרטים</button>'
          : '<a class="sw-gold" data-spon-link data-professional href="/professional?slug=' + encodeURIComponent(pro.slug || '') + '">לדף בעל המקצוע ←</a>') + '</div></article>';
    }
    if (c.slot === 'advice') {
      var ad = ADVICE[c.aud], tip = ad.tips[c.tip];
      return '<article class="sw-card sw-adv" data-slot="advice" aria-label="' + esc('עצה מגבריאלה: ' + tip[1]) + '">' + dbg +
        '<div class="sw-adv-hero">' + poseImg(tip[0], 'sw-adv-gab', ADVICE_CUT[tip[0]] || 0) +
        '<div class="sw-adv-copy"><span class="sw-adv-lbl"><i aria-hidden="true"></i>עצה מגבריאלה</span>' +
        '<h2 class="sw-adv-h">קבלו עצה ממומחה</h2><p class="sw-adv-aud">' + esc(ad.aud) + '</p></div></div>' +
        '<div class="sw-adv-panel"><p class="sw-adv-n">עצה ' + (c.tip + 1) + ' מתוך ' + ad.tips.length + '</p>' +
        '<h3 class="sw-adv-t">' + esc(tip[1]) + '</h3><p class="sw-adv-x">' + esc(tip[2]) + '</p>' +
        '<button type="button" class="sw-navy sw-wide" data-promo-go>לעוד עצות</button>' +
        '<p class="sw-adv-hint">החליקו להמשך לנכסים</p></div></article>';
    }
    if (c.slot === 'article') {
      var a = c.article;
      return '<article class="sw-card sw-art" data-slot="article" aria-label="' + esc('כתבה: ' + a.title) + '">' + dbg +
        artCover(a, 'sw-cimg') + '<span class="sw-art-shade" aria-hidden="true"></span>' +
        '<div class="sw-art-in"><p class="sw-art-pills"><span class="sw-art-mag">מגזין שוק נדל״ן</span><span class="sw-art-cat">' + esc(catLabel(a.category) + ' · ' + readTime(a)) + '</span></p>' +
        '<h2 class="sw-art-title">' + esc(a.title) + '</h2>' + (a.subtitle ? '<p class="sw-art-sub">' + esc(a.subtitle) + '</p>' : '') +
        '<button type="button" class="sw-outline" data-promo-go>לקריאה ←</button>' +
        '<p class="sw-art-hint">החליקו למעלה לקריאה · הצידה כדי להמשיך</p></div></article>';
    }
    if (c.slot === 'nc_promo') {
      var live = c.variant === 'live';
      return '<article class="sw-card sw-promo sw-nc" data-slot="nc_promo" aria-label="יריד הבתים הפתוחים: דירות ללא עמלת תיווך">' + dbg +
        '<div class="sw-promo-in"><span class="sw-promo-gab"><img src="/assets/gabriela-cutout-400.webp" alt="" width="84" height="84" onerror="this.parentNode.hidden=true"></span>' +
        (window.OpenHouse ? OpenHouse.zeroArt('sw-nc-art') : '') +
        '<p class="sw-promo-kick">' + esc(FAIR_NAME) + '</p>' +
        '<h2 class="sw-promo-title">דירות ללא עמלת תיווך, לזמן מוגבל</h2>' +
        '<p class="sw-promo-sub">' + (live ? '<span class="sw-l">יועצי נדל״ן מהאזור מכניסים דירות ליריד,</span> <span class="sw-l">ואתם קונים בלי לשלם עמלת תיווך.</span>' : 'דירות נכנסות ליריד לזמן מוגבל. השאירו פרטים ונעדכן אתכם ראשונים.') + '</p>' +
        '<button type="button" class="sw-gold sw-wide" data-promo-go>' + (live ? 'לדירות ביריד' : 'עדכנו אותי') + '</button>' +
        (live ? '<button type="button" class="sw-promo-link" data-nc-signup>עדכנו אותי כשנכנסת דירה</button>'
          : '<a class="sw-promo-link" href="/open-house" data-nc-page>מה זה היריד? ←</a>') + '</div></article>';
    }
    if (c.slot === 'deal_pick') {
      var cn = c.counts;
      var opt = function (k, label) {
        return cn[k] ? '<button type="button" class="sw-dpick-opt" data-dpick-opt="' + k + '"><span>' + esc(label) + '</span><b>' + cn[k] + '</b></button>' : '';
      };
      return '<article class="sw-card sw-promo sw-dpick" data-slot="deal_pick" aria-label="גבריאלה: מה תרצו לראות מעכשיו? למכירה, להשכרה או מסחרי">' + dbg +
        '<button type="button" class="sw-dpick-x" data-dpick="close" aria-label="סגירה, להמשיך בכל הנכסים"><span aria-hidden="true">✕</span></button>' +
        '<div class="sw-promo-in"><span class="sw-promo-gab"><img src="/assets/gabriela-cutout-400.webp" alt="" width="84" height="84" onerror="this.parentNode.hidden=true"></span>' +
        '<p class="sw-promo-kick">גבריאלה</p>' +
        '<h2 class="sw-promo-title">מה תרצו לראות מעכשיו?</h2>' +
        '<p class="sw-promo-sub">עד עכשיו ראיתם נכסים מכל הסוגים. בחרו, ואמשיך להציג רק את מה שמעניין אתכם.</p>' +
        '<div class="sw-dpick-opts" role="group" aria-label="סוג עסקה">' + opt('sale', 'למכירה') + opt('rent', 'להשכרה') + opt('commercial', 'מסחרי') + '</div>' +
        '<button type="button" class="sw-promo-link" data-dpick="skip">דלגו, המשיכו בכל הנכסים</button>' +
        '<label class="sw-dpick-never"><input type="checkbox" data-dpick-never> <span>לא להציע לי שוב</span></label>' +
        '</div></article>';
    }
    if (c.slot === 'seller') {
      var rent = filter.deal === 'rent';
      return '<article class="sw-card sw-promo sw-seller" data-slot="seller" aria-label="' + esc('לבעלי נכסים: ' + (rent ? 'חושבים להשכיר?' : 'חושבים למכור?') + ' השאירו פרטים') + '">' + dbg +
        '<div class="sw-promo-in">' + SELLER_ART +
        '<p class="sw-promo-kick">לבעלי נכסים</p>' +
        '<h2 class="sw-promo-title">' + (rent ? 'חושבים להשכיר?' : 'חושבים למכור?') + '</h2>' +
        '<p class="sw-promo-sub">משאירים פרטים, והם יועברו ליועץ נדל״ן מהאזור.</p>' +
        '<p class="sw-promo-gold">הערכת שווי ללא עלות · הנכס יכול להתפרסם כאן עם הדמיות AI</p>' +
        '<button type="button" class="sw-gold sw-wide" data-promo-go>השאירו פרטים</button>' +
        '<button type="button" class="sw-promo-link" data-seller-later>לא עכשיו</button></div></article>';
    }
    if (c.slot === 'np_bridge') {
      var bs = window.NoPhoto ? NoPhoto.STR : null;
      return '<article class="sw-card sw-np-bridge" data-slot="np_bridge" aria-label="' + esc(bs ? bs.bridge : '') + '">' + dbg +
        '<span class="sw-npb-brand"><img src="/assets/logo-shuknadlan-dark.svg" alt="" width="20" height="24">שוק הנדל״ן</span>' +
        '<div class="sw-end-in"><span class="sw-end-av"><img src="/assets/gabriela-cutout-400.webp" alt="" width="84" height="84" ' +
        'onerror="this.onerror=null;this.src=\'/assets/logo-shuknadlan.svg\'"></span>' +
        '<h2 class="sw-end-title">' + esc(bs ? bs.bridge : '') + '</h2>' +
        '<p class="sw-npb-sub">' + esc(bs ? bs.bridgeSub(c.count) : '') + '</p></div>' +
        '<button type="button" class="sw-npb-list" data-np-list>' + esc(bs ? bs.bridgeList : '') + '</button></article>';
    }
    // ‏A2-4: ביריד, "ראיתם את כל הנכסים" הוא כרטיס סוף היריד - עם ההמשך לשאר הנכסים
    if (c.slot === 'seen_end') return filter.fair ? fairEndHtml(dbg, 'seen_end') : seenEndHtml(c, dbg);
    return endCardHtml(dbg);
  }
  /* ‏R8: "ראיתם את כל הנכסים בסינון הזה" - לפני הנכסים שכבר נראו. כל כפתור רק כשהוא רלוונטי.
     ההתראה היא אותו טופס בדיוק (‏alertBlock/submitAlert); לא מוצעת שוב לאותו סינון (גבריאלה) */
  function alertSig() {
    return JSON.stringify([filter.deal, filter.cdeal || '', filter.area, filter.rooms || 0, filter.budget || 0, filter.priceMin || 0, filter.type || '', extQs || '']);
  }
  function alertSentFor(sig) {
    try { return (JSON.parse(store('sk_swipe_alert_sigs') || '[]') || []).indexOf(sig) >= 0; } catch (e) { return false; }
  }
  function seenEndHtml(c, dbg) {
    var btns = '';
    if (c.passed > 0) btns += '<button type="button" class="sw-gold sw-wide" data-seen-cta="passed">לראות שוב נכסים שדילגתם עליהם</button>';
    if (likes.length) btns += '<button type="button" class="sw-white sw-wide" data-seen-cta="likes">הנכסים ששמרתם (' + likes.length + ')</button>';
    var alert_ = alertSentFor(alertSig()) ? '' : alertBlock('seen', 'קבלת התראה על נכסים חדשים');
    btns += alert_ + '<button type="button" class="sw-link sw-link-light" data-seen-cta="filter">שינוי הסינון</button>';
    return '<article class="sw-card sw-end sw-seen-end" data-slot="seen_end" aria-label="ראיתם את כל הנכסים בסינון הזה">' + (dbg || '') +
      '<div class="sw-end-in"><span class="sw-end-av"><img src="/assets/gabriela-cutout-400.webp" alt="" width="84" height="84" ' +
      'onerror="this.onerror=null;this.src=\'/assets/logo-shuknadlan.svg\'"></span>' +
      '<h2 class="sw-end-title">ראיתם את כל הנכסים בסינון הזה</h2>' +
      '<p class="sw-end-line">נכסים חדשים נכנסים כל הזמן. בינתיים אפשר:</p>' + btns + '</div></article>';
  }
  function barsHtml(ph, at) {
    if (ph.length < 2) return '';
    return ph.slice(0, 10).map(function (u, i) {
      var cl = [i === at ? 'on' : '', slideKind(u) === 'ba' ? 'is-viz' : '', slideKind(u) === 'reel' ? 'is-reel' : ''].filter(Boolean).join(' ');
      return '<span' + (cl ? ' class="' + cl + '"' : '') + '></span>';
    }).join('');
  }
  /* השכבה שמעל התמונה בשקופית המיוחדת: לפני/אחרי (התמונה עצמה היא ה"אחרי"), או ההזמנה */
  var reelSound = false;   // אחרי הפעלת קול פעם אחת - הרילסים הבאים בביקור מתחילים עם קול (אם הדפדפן מרשה)
  function reelLayer(p) {
    var poster = slideBase(p, '#reel'), dk = deckSize(), known = VRATIO.get(reelUrl(p)), rf = reelFit(known || reelGuess(poster), dk.w, dk.h);
    var posterW = poster && SRCW.has(poster) ? SRCW.get(poster) : 800;
    return '<div class="sw-reel-wrap" data-vfit="' + rf.vfit + '"' + (rf.h ? ' style="--vwin-h:' + rf.h + 'px"' : '') + (!known && rf.vfit !== 'pending' ? ' data-vguess="1"' : '') + '>' +
      '<video class="sw-reel" muted playsinline loop preload="none" draggable="false"' +
      (poster ? ' poster="' + esc(sized(poster, posterW)) + '"' : '') + ' data-src="' + esc(p.video_url.trim()) + '"></video>' +
      (reduceMotion ? '<button type="button" class="sw-reel-play" data-reel-play aria-label="הפעלת הסרטון">▶</button>' : '') +
      '<button type="button" class="sw-reel-snd" data-reel-snd' + (reelSound ? ' hidden' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>הפעילו קול לשמוע את הקריינות</button>' +
      '<button type="button" class="sw-reel-mute" data-reel-mute aria-label="השתקה" title="השתקה"' + (reelSound ? '' : ' hidden') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m23 9-6 6M17 9l6 6"/></svg></button></div>';
  }
  /* הסרטון עולה רק אחרי שהתמונה החדה של הכרטיס כבר צוירה, והכרטיס על המסך.
     עד אז אין src (preload=none), כדי שקובץ של כמה מגה לא יתחרה בתמונה. */
  function heroReady(top) {
    var im = top && top.querySelector('img.sw-cimg');
    if (!im || im.tagName !== 'IMG') return true;
    return !!(im.complete && im.naturalWidth > 0);
  }
  function armVisibleReel(top) {
    var v = top && top.querySelector('video.sw-reel');
    if (!v || v.getAttribute('src') || !heroReady(top) || view !== 'deck') return;
    var src = v.getAttribute('data-src');
    if (!src) return;
    var r = top.getBoundingClientRect();
    if (r.width < 20 || r.bottom <= 0 || r.top >= window.innerHeight) return;
    /* אחרי שהתמונה החדה צוירה: metadata בלבד, כדי שהיחס יגיע גם כשהסרטון לא מתנגן
       (גיליון פתוח, reduced-motion). הקובץ המלא עדיין לא מתחיל לפני play. */
    v.preload = 'metadata';
    v.src = src;
  }
  function afterHeroPaint(top, cb) {
    var im = top && top.querySelector('img.sw-cimg');
    var go = function () { requestAnimationFrame(function () { requestAnimationFrame(cb); }); };
    if (!top || !top.isConnected) return;
    if (!im || im.tagName !== 'IMG' || (im.complete && im.naturalWidth > 0)) { go(); return; }
    im.addEventListener('load', go, { once: true });
    im.addEventListener('error', go, { once: true });
  }
  /* רק וידאו אחד מתנגן: של הכרטיס העליון, כשהשקופית שלו היא הרילס, בלי גיליון/הדרכה/תצוגה אחרת */
  function reelSync() {
    var top = $('swTopCard');
    if (top) armVisibleReel(top);
    var v = top && top.querySelector('.sw-card.is-reel video.sw-reel');
    document.querySelectorAll('#swDeck video.sw-reel').forEach(function (x) { if (x !== v && !x.paused) x.pause(); });
    if (!v || !v.getAttribute('src')) return;
    var ok = view === 'deck' && !openStack.length && $('swTour').hidden && !reduceMotion && !v.dataset.err;
    if (!ok) { if (!v.paused) v.pause(); return; }
    if (!v.paused) return;
    v.muted = !reelSound;
    var c = cur();
    var go = v.play();
    if (go && go.then) go.then(function () {
      if (c && c.p && !c.reelPlayed) { c.reelPlayed = true; shukTrack('swipe_reel_play', { property_id: c.p.id }); }
    }, function () {
      // עם קול הדפדפן חוסם לפעמים - משתיקים ומנסים פעם אחת
      if (!v.muted) { v.muted = true; reelSound = false; reelUi(top); v.play().catch(function () {}); }
    });
  }
  /* ‏P0-D: ל-43 מתוך 59 הסרטונים אין ערוץ שמע, ו"הפעילו קול" הבטיח קריינות שלא קיימת.
     הכפתורים מוצגים רק כש-data-audio="yes": ‏Safari ‏audioTracks, ‏Firefox ‏mozHasAudio, ‏Chrome
     ‏webkitAudioDecodedByteCount אחרי חצי שנייה של ניגון (מפוענח גם כשהסרטון מושתק).
     עמודה במסד (‏video_has_audio) - הצעה ב-docs/proposals/video_has_audio.sql, לא בשימוש עד שתרוץ. */
  function detectAudio(v, w) {
    function set(yes) { w.dataset.audio = yes ? 'yes' : 'no'; if (!yes) v.dataset.noAudio = '1'; }
    function check() {
      if (v.audioTracks && typeof v.audioTracks.length === 'number') return set(v.audioTracks.length > 0);
      if (typeof v.mozHasAudio === 'boolean') return set(v.mozHasAudio);
      if (typeof v.webkitAudioDecodedByteCount === 'number') {
        var probe = function () {
          if (v.currentTime < 0.5 && !v.paused) return;
          v.removeEventListener('timeupdate', probe);
          set(v.webkitAudioDecodedByteCount > 0);
        };
        v.addEventListener('timeupdate', probe);
        return;
      }
      set(false);   // דפדפן שאינו מדווח - בלי כפתור, כמו בסרטון בלי קול
    }
    if (v.readyState >= 1) check(); else v.addEventListener('loadedmetadata', check, { once: true });
  }
  function reelUi(top) {
    var snd = top && top.querySelector('[data-reel-snd]'), mute = top && top.querySelector('[data-reel-mute]');
    if (snd) snd.hidden = reelSound;
    if (mute) mute.hidden = !reelSound;
  }
  function bindReel(top, c) {
    var v = top && top.querySelector('video.sw-reel');
    if (!v || v._bound) return;
    v._bound = true;
    // הכפתור "הפעילו קול" יושב מעל בלוק הטקסט של הכרטיס
    var body = top.querySelector('.sw-cbody'), w = top.querySelector('.sw-reel-wrap');
    if (body && w) w.style.setProperty('--cbody-h', body.offsetHeight + 'px');
    if (w) detectAudio(v, w);
    function failReel() {
      if (v.dataset.err) return;
      v.dataset.err = '1'; v.hidden = true;
      var cd = v.closest('.sw-card');
      if (!cd) return;
      cd.classList.add('reel-err');   // התמונה שמתחת (הפוסטר) נשארת
      // בלי חלון של סרטון ובלי טשטוש של "ממתין": התמונה בהתאמה הרגילה שלה
      if (w) { w.setAttribute('data-vfit', 'err'); w.removeAttribute('data-vguess'); }
      cd.classList.remove('is-vland', 'is-vpend');
      VBAD.add(v.getAttribute('src'));
      if (cd.hasAttribute('data-vlock')) { cd.removeAttribute('data-vlock'); var im = cd.querySelector('img.sw-cimg'); if (im && im.naturalWidth) fitCard(im); }
      reelSync();
    }
    v.addEventListener('error', failReel);
    // המפתח הוא ה-src כמו שנכתב (‏currentSrc מקודד, ו-reelUrl/VRATIO משתמשים בכתובת כמו שהיא)
    var pim = top.querySelector('img.sw-cimg'), pu = pim && pim.getAttribute('data-u');
    if (w && VRATIO.get(v.getAttribute('src'))) applyReelFit(w, VRATIO.get(v.getAttribute('src')));
    else if (w && reelGuess(pu)) applyReelFit(w, reelGuess(pu), true);
    if (v.readyState >= 1 && v.videoWidth && w) { VRATIO.set(v.getAttribute('src'), v.videoWidth / v.videoHeight); applyReelFit(w, v.videoWidth / v.videoHeight); }
    v.addEventListener('loadedmetadata', function () {
      if (v.videoWidth && v.videoHeight) {
        VRATIO.set(v.getAttribute('src'), v.videoWidth / v.videoHeight);
        if (w) applyReelFit(w, v.videoWidth / v.videoHeight);
      } else { failReel(); return; }   // ‏§3: סרטון 0×0 - תמונה, ולא "ממתין" לנצח
      var d = Math.round(v.duration || 0), tag = top.querySelector('.sw-reel-tag b');
      if (tag && d) tag.textContent = ' · ' + Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0');
    });
    v.addEventListener('timeupdate', function () {
      var seg = top.querySelector('.sw-bars span:first-child');
      if (seg && v.duration) seg.style.setProperty('--p', (v.currentTime / v.duration * 100).toFixed(1) + '%');
    });
  }
  function layerHtml(p, sp) {
    if (sp === 'reel') return reelLayer(p);
    // בנכס מסחרי השקופית אומרת לאיזה עסק זו דוגמה ("דוגמה: משרד"), כדי שיהיה ברור שאפשר לבקש אחר
    if (sp === 'ba') { var v = vizPair.get(p.id); return baHtml(v, true, baFit(v), isComm(p) ? bizName(v.biz) : ''); }
    if (sp !== 'invite') return '';
    var line = isComm(p) ? 'ראו איך הוא יכול להיראות כעסק שלכם'
      : p.deal_type === 'rent' ? 'ראו איך הוא יכול להיראות מרוהט ומעוצב' : 'ראו איך הוא יכול להיראות אחרי שיפוץ';
    return '<div class="sw-inv"><h3 class="sw-inv-t">✨ צרו הדמיה לנכס הזה</h3><p class="sw-inv-s">' + esc(line) + '</p>' +
      '<button type="button" class="sw-gold sw-inv-b" data-studio="invite">✨ צרו הדמיה</button></div>';
  }
  var baHintGone = false;   // "גררו להשוואה" עד הגרירה הראשונה בביקור
  function baHandDone(pid, set) {
    var k = 'sk_ba_hand_done', l = [];
    try { l = JSON.parse(sessionStorage.getItem(k) || '[]') || []; } catch (e) { l = []; }
    if (!set) return l.indexOf(pid) >= 0;
    if (l.indexOf(pid) < 0) { l.push(pid); try { sessionStorage.setItem(k, JSON.stringify(l.slice(-200))); } catch (e) {} }
  }
  /* תיבה אחת לשתי השכבות (חלק 6 §5): אותו רוחב, אותו מצב ואותו object-position, ולכן הן
     מיושרות. המצב נקבע לפי ה"לפני": לאורך - כל הכרטיס; לרוחב - ברוחב הכרטיס, ממורכז לגובה */
  function baFit(v) {
    var d = $('swDeck'), r = d ? d.getBoundingClientRect() : { width: 0, height: 0 };
    return fitMode(v.bw, v.bh, r.width, r.height) === 'cover' ? 'cover' : 'frame';
  }
  /* ‏tag - שם העסק שההדמיה מדגימה ("דוגמה: משרד"), רק בנכס מסחרי. החותמת "הדמיית AI" נשארת תמיד */
  function baHtml(v, withAfter, fit, tag) {
    var w = cardW(), ratio = v.bw && v.bh ? (v.bw / v.bh).toFixed(4) : '0.75';
    return '<div class="sw-ba' + (baHintGone ? ' is-touched' : '') + '" data-fit="' + (fit || 'cover') + '" style="--pos:50%;--r:' + ratio + '">' +
      '<div class="sw-ba-box">' +
      (withAfter ? '<img class="sw-ba-after" draggable="false" data-fb="sw-ba-after" ' + imgSrc(v.after, w) + ' alt="אחרי - הדמיית AI">' : '') +
      '<img class="sw-ba-before" draggable="false" data-fb="sw-ba-before" ' + imgSrc(v.before, w) + ' alt="לפני - הצילום האמיתי"></div>' +
      '<span class="sw-ba-line" aria-hidden="true"></span><span class="sw-ba-knob" aria-hidden="true">‹ ›</span>' +
      '<span class="sw-ba-lbl is-before" aria-hidden="true">לפני</span><span class="sw-ba-lbl is-after" aria-hidden="true">אחרי · ✨ הדמיית AI' + (tag ? ' · דוגמה: ' + esc(tag) : '') + '</span>' +
      '<span class="sw-ba-hint" aria-hidden="true">גררו להשוואה</span>' +
      '<span class="sw-ba-hand" aria-hidden="true" hidden>' + HAND + '</span>' +
      '<div class="sw-ba-strip" role="slider" tabindex="0" aria-label="ידית השוואה: גררו להשוואה בין לפני לאחרי" aria-valuemin="3" aria-valuemax="97" aria-valuenow="50"></div></div>';
  }
  /* בכרטיס (‏inCard) רק הידית גוררת את הווילון (תומר 29.12.2026: "ההדמיות תוך כדי גלישה מפריעות"):
     בשאר התמונה המגע עולה למטפל של הכרטיס, ולכן שומרים, מדלגים, פותחים פרטים ומחליפים תמונה
     כמו בכל שקופית. בסטודיו שבגיליון אין מה להחליק, ושם כל התמונה גוררת. */
  function bindBa(el, inCard) {
    if (!el) return;
    var strip = el.querySelector('.sw-ba-strip'), on = false, sx = 0, sy = 0, axis = '';
    /* ‏Variant C: בטלפון הווילון נעצר 56px מהקצה - שולי הידית (48px) לפחות 32px מהמסך, ולעולם לא
       על הלשונית של גבריאלה (18px). במחשב 3-97 כמו קודם */
    function bounds() {
      var w = el.getBoundingClientRect().width || 1;
      return phoneC() ? [Math.max(8, 56 / w * 100), Math.min(92, 100 - 56 / w * 100)] : [3, 97];
    }
    function set(pos) {
      var b = bounds();
      pos = Math.max(b[0], Math.min(b[1], pos));
      el.style.setProperty('--pos', pos + '%');
      strip.setAttribute('aria-valuenow', String(Math.round(pos)));
    }
    // ‏‎.sw-ba-strip‎ הוא עיגול של 64px סביב הידית - גדול מהאצבע, בלי לתפוס את התמונה
    function onKnob(e) { var k = strip.getBoundingClientRect(); return Math.hypot(e.clientX - k.left - k.width / 2, e.clientY - k.top - k.height / 2) <= k.width / 2; }
    function touched() { baHintGone = true; el.classList.add('is-touched'); }
    /* ‏D1 (תומר 29.10): יד קטנה שגוררת את ידית הווילון, בפעם הראשונה בכל נכס בביקור. נעלמת
       בנגיעה הראשונה בווילון ולא חוזרת לאותו נכס (‏sessionStorage). ‏pointer-events:none */
    var hand = el.querySelector('.sw-ba-hand'), pid = inCard && cur() && cur().p ? String(cur().p.id) : '';
    if (hand && pid && !baHandDone(pid)) { hand.hidden = false; el.classList.add('has-hand'); }
    function handGone() { if (hand && !hand.hidden) { hand.hidden = true; el.classList.remove('has-hand'); baHandDone(pid, true); } }
    function fromX(x) { var r = el.getBoundingClientRect(); if (r.width) set((x - r.left) / r.width * 100); }
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button,a') || (inCard && !onKnob(e))) return;
      handGone();
      e.stopPropagation(); e.preventDefault();
      on = true; axis = ''; sx = e.clientX; sy = e.clientY;
      try { el.setPointerCapture(e.pointerId); } catch (er) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!on) return;
      e.stopPropagation();
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        if (axis === 'x') { el.classList.add('is-dragging'); touched(); }
      }
      if (axis === 'x') fromX(e.clientX);
    });
    ['pointerup', 'pointercancel'].forEach(function (t) {
      el.addEventListener(t, function (e) {
        if (!on) return;
        e.stopPropagation(); on = false; el.classList.remove('is-dragging');
      });
    });
    el.addEventListener('click', function (e) { if (!e.target.closest('button,a')) e.stopPropagation(); });
    strip.addEventListener('keydown', function (e) {
      var k = e.key, v = Number(strip.getAttribute('aria-valuenow')) || 50;
      var d = k === 'ArrowLeft' ? -5 : k === 'ArrowRight' ? 5 : k === 'Home' ? -100 : k === 'End' ? 100 : 0;
      if (!d && k !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      if (d) { set(v + d); touched(); handGone(); }
    });
    el._set = set;
    var b0 = bounds();
    strip.setAttribute('aria-valuemin', String(Math.ceil(b0[0])));
    strip.setAttribute('aria-valuemax', String(Math.floor(b0[1])));
    if (inCard) placeBa(el);
  }
  /* ‏P0-2: הידית והרמז בחלק העליון של התמונה, מעל בלוק הטקסט (‏--ba-y לפי גובה ‎.sw-cbody‎) */
  function placeBa(el) {
    var card = el.closest('.sw-card'), body = card && card.querySelector('.sw-cbody');
    if (!card || !body) return;
    var h = card.clientHeight, bh = body.offsetHeight, y = Math.max(70, Math.min(h * 0.38, h - bh - 60));
    // ‏Variant C: בטלפון הידית מעל המסילה, כדי שבעצירה השמאלית היא לא תשב עליה
    var rail = $('swRail');
    if (phoneC() && rail && !rail.hidden && rail.offsetHeight) y = Math.min(y, rail.getBoundingClientRect().top - card.getBoundingClientRect().top - 40);
    el.style.setProperty('--ba-y', y + 'px');
    el.style.setProperty('--cbody-h', bh + 'px');
  }
  /* פעם במכשיר: הידית זזה 50% → 70% וחוזרת, כשהשקופית גלויה ואין גיליון מעליה */
  function baIntro() {
    // ‏P0-8: פעם במכשיר - הידית משווה, והתמונה מחליקה
    // ‏Variant C: בטלפון היד שעל הידית מסבירה, בלי הודעה כפולה
    if (!store('sk_ba_hint') && !phoneC()) { store('sk_ba_hint', '1'); toast('גררו את הידית כדי להשוות. כדי לעבור לנכס הבא, החליקו על התמונה או לחצו על ❤ או ✕.', 6000); }
    if (store('sk_viz_ba_intro') || reduceMotion) return;
    setTimeout(function () {
      var c = cur(), top = $('swTopCard'), el = top && top.querySelector('.sw-card.is-ba .sw-ba');
      if (!el || !el._set || openStack.length || bsKind || store('sk_viz_ba_intro')) return;
      store('sk_viz_ba_intro', '1');
      var legs = [[50, 70], [70, 50]], t0 = 0, leg = 0, D = 850;
      var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
      function frame(ts) {
        if (!t0) t0 = ts;
        var k = Math.min(1, (ts - t0) / D), a = legs[leg];
        if (el.classList.contains('is-dragging') || cur() !== c) return;
        el._set(a[0] + (a[1] - a[0]) * ease(k));
        if (k < 1) requestAnimationFrame(frame);
        else if (++leg < legs.length) { t0 = 0; requestAnimationFrame(frame); }
      }
      requestAnimationFrame(frame);
    }, 450);
  }
  function vizSlideSeen(c, sp) {
    c.vizSeen = c.vizSeen || {};
    if (!c.vizSeen[sp]) { c.vizSeen[sp] = true; shukTrack('viz_slide_view', { property_id: c.p.id, kind: sp }); }
    if (sp !== 'ba') return;
    if (!store('sk_viz_intro_sheet')) {
      store('sk_viz_intro_sheet', '1');
      bsOpen('viz', { onStudio: function () { openSheetFor(c, { tab: 'viz', from: 'nudge' }); } });
    } else baIntro();
  }
  /* §6.2: לפי גוף הכתבה, 200 מילים לדקה */
  function readTime(a) { var w = String(a.body || '').split(/\s+/).filter(Boolean).length; return Math.max(2, Math.round(w / 200)) + ' דק׳ קריאה'; }
  /* קטגוריה במסד מול התצוגה (סבב 5 §6) */
  function catLabel(c) { return c === 'בלוג המתווכים' ? 'הבלוג של יועצי הנדל״ן' : (c || 'מגזין'); }
  /* תמונת שער, ובלי שער (או כשהיא נכשלת) - כרטיס מותג כחול, לעולם לא תמונה שבורה */
  function artCover(a, cls) {
    return a.cover_url ? '<img class="' + cls + ' sw-art-img" draggable="false" src="' + esc(a.cover_url) + '" alt="" loading="lazy" data-fb-art="' + cls + '">' : artBrand(cls);
  }
  function artBrand(cls) { return '<span class="sw-art-brand ' + cls + '" aria-hidden="true"><img src="/assets/logo-shuknadlan.svg" alt="" width="40" height="47"></span>'; }
  var NO_FEE = 'ללא עמלת תיווך', FAIR_NAME = 'יריד הבתים הפתוחים';
  /* בית עם דלת פתוחה (לא ✦/✨ - אלה ההדמיה באותו כרטיס) */
  var NOFEE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6l4-1v7"/></svg>';
  function nofeeTag() { return '<span class="sw-tag is-nofee">' + NOFEE_SVG + esc(window.OpenHouse ? OpenHouse.NO_FEE : NO_FEE) + '</span>'; }
  var SELLER_ART = '<span class="sw-seller-art" aria-hidden="true"><svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="#c9a227" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M14 31 32 17l18 14"/><path d="M18 28v19h14"/><path d="M46 28v6"/><circle cx="44" cy="43" r="5"/><path d="M40 47l-6 6M37 50l2 2M35 52l2 2"/></svg></span>';

  /* ‏A2-4 (תומר 19:58, הנוסח של גבריאלה 20:11): סוף היריד אינו סוף הדרך - כמה נכסים שמחוץ
     ליריד, באותו סינון, עוד לא נראו (כולל אלה שבלי תמונה, כמו shownCount) */
  function nonFairPool() {
    var f = Object.assign({}, filter, { fair: false });
    var list = filtered(f);
    if (f.photos) list = list.concat(filtered(Object.assign({}, f, { photos: false })).filter(function (p) { return !hasPhoto(p); }));
    return list.filter(function (p) { return !fairLive(p) && likes.indexOf(p.id) < 0; });
  }
  function fairEndCounts() {
    var pool = nonFairPool();
    var fresh = pool.filter(function (p) { var s_ = seenState(p); return s_ === 'new' || s_ === 'drop' || s_ === 'unseen'; }).length;
    return { total: pool.length, fresh: fresh };
  }
  function fairEndHtml(dbg, slot) {
    var k = fairEndCounts(), body;
    if (k.fresh > 0) {
      body = '<button type="button" class="sw-gold sw-wide sw-fair-go" data-fair-continue="continue">להמשיך לשאר הנכסים' +
          '<span class="sw-fair-go-n">' + (k.fresh === 1 ? 'נכס אחד שעוד לא ראיתם' : k.fresh.toLocaleString('he-IL') + ' נכסים שעוד לא ראיתם') + '</span></button>' +
        '<p class="sw-end-line">מחוץ ליריד יש גם נכסים עם עמלת תיווך.</p>';
    } else if (k.total > 0) {
      body = '<p class="sw-end-line">ראיתם גם את כל הנכסים שמחוץ ליריד. אפשר <button type="button" class="sw-link sw-link-inline" data-fair-widen>להרחיב את החיפוש</button>.</p>' +
        '<button type="button" class="sw-link sw-link-light" data-fair-continue="again">לעבור שוב על הנכסים שמחוץ ליריד</button>';
    } else {
      body = '<p class="sw-end-line">כרגע אין נכסים נוספים שמתאימים לחיפוש.</p>' +
        '<p class="sw-end-line"><button type="button" class="sw-link sw-link-inline" data-fair-widen>אפשר להרחיב את החיפוש.</button></p>';
    }
    var share = likes.length ? '<button type="button" class="sw-link sw-link-light" id="swShare">שיתוף הרשימה (' + likes.length + ')</button>' : '';
    return '<article class="sw-card sw-end sw-fair-end" data-slot="' + (slot || 'end') + '" data-fair-end="' + k.fresh + '" aria-label="ראיתם את כל הנכסים ביריד">' + (dbg || '') +
      '<div class="sw-end-in"><span class="sw-end-av"><img src="/assets/gabriela-cutout-400.webp" alt="" width="84" height="84" ' +
      'onerror="this.onerror=null;this.src=\'/assets/logo-shuknadlan.svg\'"></span>' +
      '<h2 class="sw-end-title">ראיתם את כל הנכסים ביריד</h2>' + body + share + '</div></article>';
  }
  /* מעבר בין היריד לשאר הנכסים (‏A2-4): ‏pushState בלי טעינה, ו"אחורה" מחזיר לכרטיס סוף היריד.
     המקום בכל מצב נשמר ב-seen.pos (אותו אחסון של "ממשיכים מאיפה שעצרתם") */
  function fairMode() { return filter.fair ? 'fair' : 'all'; }
  function rememberPos() {
    var c = cur();
    if (!c) return;
    seen.pos = seen.pos || {};
    seen.pos[fairMode()] = c.slot === 'end' || c.slot === 'seen_end' ? c.slot : c.p ? String(c.p.id) : seen.pos[fairMode()];
    seenFlush();
  }
  function resumePos() {
    var want = seen.pos && seen.pos[fairMode()];
    if (!want) return;
    // שני כרטיסי הסוף של היריד הם אותו כרטיס - בלי ציור (ואירוע צפייה) נוסף
    if ((want === 'end' || want === 'seen_end') && cur() && /end$/.test(cur().slot)) return;
    for (var i = 0; i < deck.length; i++) {
      var c = deck[i];
      if (c.slot === want || (c.p && String(c.p.id) === want)) { idx = i; renderDeck(); return; }
    }
  }
  function setFairMode(on, how) {
    rememberPos();
    if (how === 'push') {
      try {
        history.replaceState(Object.assign({}, history.state, { swFair: fairMode() }), '');
        history.pushState({ swFair: on ? 'fair' : 'all' }, '');
      } catch (e) { /* בלי History API - רק המצב בזיכרון */ }
    }
    filter.fair = !!on; deck = []; buildDeck(); renderSummary(); renderFilter();
    resumePos();
  }
  window.addEventListener('popstate', function (e) {
    var m = e.state && e.state.swFair;
    if (!m || m === fairMode()) return;
    setFairMode(m === 'fair', 'pop');
    shukTrack('swipe_fair_back', { to: m });
  });

  function endCardHtml(dbg) {
    if (filter.fair && deck.some(function (x) { return x.slot === 'property'; })) return fairEndHtml(dbg);
    /* יריד בלי דירות (כפתור היריד של גבריאלה, וכרגע אין יריד חי): לא חפיסה ריקה אלא הסבר ושתי דרכים */
    if (filter.fair && !deck.some(function (x) { return x.slot === 'property'; })) {
      return '<article class="sw-card sw-end" data-slot="end" aria-label="כרגע אין יריד פעיל">' + (dbg || '') +
        '<div class="sw-end-in"><h2 class="sw-end-title">כרגע אין יריד פעיל</h2>' +
        '<p class="sw-end-line">כשיועצי הנדל״ן באזור יכניסו דירות ליריד הבתים הפתוחים, הן יופיעו כאן.</p>' +
        '<button type="button" class="sw-navy sw-wide" data-fair-off>לכל הנכסים למכירה</button>' +
        '<button type="button" class="sw-gold sw-wide" data-fair-signup>עדכנו אותי</button>' +
        '</div></article>';
    }
    var share = likes.length ? '<button type="button" class="sw-link sw-link-light" id="swShare">שיתוף הרשימה (' + likes.length + ')</button>' : '';
    return '<article class="sw-card sw-end" data-slot="end" aria-label="ראיתם את כל הנכסים באזור">' + (dbg || '') +
      '<div class="sw-end-in"><span class="sw-end-av"><img src="/assets/gabriela-cutout-400.webp" alt="" width="84" height="84" ' +
      'onerror="this.onerror=null;this.src=\'/assets/logo-shuknadlan.svg\'"></span>' +
      '<h2 class="sw-end-title">ראיתם את כל הנכסים באזור</h2>' +
      '<p class="sw-end-line">לצפייה בנכסים נוספים אפשר להרחיב את החיפוש, או להשאיר פרטים ולהתעדכן ראשונים כשנכס חדש ייכנס לשוק.</p>' +
      '<button type="button" class="sw-gold sw-wide" id="swWiden">הרחבת החיפוש</button>' +
      alertBlock('end') + share + '</div></article>';
  }
  function alertBlock(where_, label) {
    var id = 'swAlert_' + where_;
    return '<div class="sw-alert" data-alert="' + where_ + '">' +
      '<button type="button" class="sw-white sw-wide" data-alert-open aria-expanded="false" aria-controls="' + id + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>' +
      esc(label || 'עדכנו אותי על נכס חדש') + '</button>' +
      '<form class="sw-aform" id="' + id + '" hidden novalidate>' +
      (filter.deal === 'all' ? '<fieldset class="sw-adeal"><legend>מה מחפשים?</legend>' +
        '<label><input type="radio" name="adeal" value="sale"> <span>לקנות</span></label>' +
        '<label><input type="radio" name="adeal" value="rent"> <span>לשכור</span></label></fieldset>' : '') +
      '<label class="sw-field"><span>שם</span><input name="name" autocomplete="name" required></label>' +
      '<label class="sw-field"><span>טלפון או אימייל</span><input name="contact" autocomplete="tel" inputmode="email" required></label>' +
      '<label class="sw-consent"><input type="checkbox" name="consent"> <span>מאשרים לקבל משוק נדל״ן הודעות וואטסאפ או SMS על נכסים חדשים שמתאימים לחיפוש הזה. אפשר להפסיק בכל רגע.</span></label>' +
      '<p class="sw-ferr" role="alert"></p>' +
      '<button type="submit" class="sw-gold sw-wide">שליחה</button></form>' +
      '<p class="sw-done" hidden>✅ נרשמתם. נשלח רק נכסים חדשים שמתאימים לחיפוש הזה.</p></div>';
  }

  /* ‏P0-4: הכרטיסים +2 ו-+3 והתמונה הבאה בקרוסלה - אחרי שהתמונה העליונה הגיעה (לא מתחרים בה) */
  function firstImg(c) {
    if (!c || c.slot !== 'property') return '';
    var ph = slides(c.p);
    return ph.length && slideKind(ph[0]) !== 'ba' ? slideBase(c.p, ph[0]) : '';
  }
  /* ‏swipe-photos-ahead: מי שמקיש בקרוסלה מחכה לרשת אם רק התמונה הבאה נטענה. שתיים קדימה (נכנס גם
     מ-nextPhoto, כדי שהחלון יזוז עם ההקשה), והתמונה השנייה של הכרטיסים +1 ו-+2. סדר הבקשות הוא
     העדיפות, ו-‏warm עצמה בעדיפות נמוכה. ב-‏Save-Data נשארת התמונה הבאה בלבד. אחורה לא נטען: נמדד,
     ואין בו תועלת (תמונה שכבר נראתה במטמון), ובעטיפה מ-0 זה בייטים לשקופית שכמעט אף אחד לא פותח */
  function lean() { var cn = navigator.connection; return !!(cn && (cn.saveData || /(^|-)2g$/.test(cn.effectiveType || ''))); }
  function warmCarousel(c) {
    if (!c || c.slot !== 'property') return;
    var ph = slides(c.p), n = ph.length, at = c.photo || 0;
    if (n < 2) return;
    // שתי התמונות הבאות, בלי עטיפה (הראשונה כבר נטענה כשהכרטיס הוצג), ובדילוג על שקופית מיוחדת
    // (רילס, לפני/אחרי, הזמנה) כדי לחמם את התמונה שאחריה ולא לוותר עליה
    for (var i = at + 1, got = 0, max = lean() ? 1 : 2; i < n && i <= at + 3 && got < max; i++) {   // עד שלוש שקופיות קדימה
      var u = ph[i];
      if (u && !slideKind(u)) { warm(u, true); got++; }
    }
  }
  /* התמונה שאחרי הראשונה בכרטיס +1/+2. אחרי רילס (או שקופית מיוחדת אחרת) ph[1] היא התמונה האמיתית
     הראשונה, ו-firstImg מחמם רק את הפוסטר: היא בעדיפות רגילה, אחרת היא עלולה להיתקע כשמגיעים אליה */
  function warmSecond(c) {
    if (lean() || !c || c.slot !== 'property') return;
    var ph = slides(c.p), u = ph[1];
    if (u && !slideKind(u)) warm(u, !slideKind(ph[0]));
  }
  function warmAhead(top, c) {
    var run = function () {
      if (c.slot === 'property') {
        warmCarousel(c);
        var ph = slides(c.p);
        // היחס של כל התמונות בכרטיס (כ-1KB כל אחת), כדי שכל הקשה תבקש את הרוחב הנכון
        ph.forEach(function (x) { if (!slideKind(x) && !RATIO.has(x)) { var th = new Image(); th.onload = function () { noteRatio(x, th.naturalWidth, th.naturalHeight, false); }; th.src = sized(x, 40); } });
      }
      warm(firstImg(deck[idx + 2]));
      warm(firstImg(deck[idx + 3]));
      warmSecond(deck[idx + 1]);
      warmSecond(deck[idx + 2]);
      warmReel(deck[idx + 1]);
      warmReel(deck[idx + 2]);
    };
    /* מטא-דאטה של הרילס הבא רק אחרי שהתמונה העליונה הגיעה, לא במקביל אליה */
    var im = top && top.querySelector('img.sw-cimg');
    if (!im || (im.complete && im.naturalWidth)) { setTimeout(run, 0); return; }
    var once = false, t = setTimeout(function () { if (!once) { once = true; run(); } }, 2500);
    im.addEventListener('load', function () { if (!once) { once = true; clearTimeout(t); run(); } }, { once: true });
  }
  /* ‏P0-2: אחרי החלטה הכרטיס התחתון **עולה** למעלה, עם התמונה שכבר הותאמה ונטענה, ורק כרטיס
     תחתון חדש נבנה. בנייה מחדש של שניהם זרקה את ההתאמה והתחילה את הכרטיס העליון בלי ‏data-fit.
     ‏promote רק מ-decide; ביטול, סינון וכל השאר בונים מחדש כמו קודם */
  function renderDeck(promote) {
    var box = $('swDeck');
    var c = cur();
    if (!c) { box.innerHTML = ''; return; }
    var next = deck[idx + 1];
    var under = box.querySelector('.sw-under'), top;
    /* ‏התג "ללא עמלת תיווך" ו-data-nofee נקבעו כשהכרטיס נבנה למטה. אם חלון היריד נסגר (או נפתח)
       בינתיים - בונים מחדש, כדי שהתג לא יישאר (הערת הסקירה ל-1103) */
    var uc0 = under && under.querySelector('.sw-card');
    if (promote && under && under._c === c && c.slot === 'property' && uc0 && !!fairLive(c.p) === uc0.hasAttribute('data-nofee')) {
      var old = $('swTopCard');
      if (old) old.remove();
      under.className = 'sw-top-card';
      under.id = 'swTopCard';
      under._c = null;
      var ci = under.querySelector('img.sw-cimg');
      if (ci) ci.setAttribute('fetchpriority', 'high');
      var uc = under.querySelector('.sw-card');
      if (uc) uc.removeAttribute('data-vlock');
      if (next) {
        var nu = document.createElement('div');
        nu.className = 'sw-under';
        nu.innerHTML = cardHtml(next, false);
        nu._c = next;
        box.insertBefore(nu, under);
      }
      top = under;
      syncSlide(top, c);   // שקופית מיוחדת (רילס, לפני/אחרי, הזמנה), הגלולה, הפסים והמונה
    } else {
      box.innerHTML = (next ? '<div class="sw-under">' + cardHtml(next, false) + '</div>' : '') +
        '<div class="sw-top-card" id="swTopCard">' + cardHtml(c, true) + '</div>';
      under = box.querySelector('.sw-under');
      if (under) under._c = next;
      top = $('swTopCard');
    }
    box.querySelectorAll('img.sw-cimg').forEach(function (im) {
      watchFit(im);
      if (im.hasAttribute('data-pend')) setTimeout(function () { startMain(im); }, 1200);
    });
    warmAhead(top, c);
    top.querySelectorAll('.sw-card').forEach(function (el) { el.setAttribute('tabindex', '0'); });
    bindGestures(top);
    var tc = top.querySelector('.sw-card.is-ba,.sw-card.is-invite');
    if (tc) { bindBa(tc.querySelector('.sw-ba'), true); vizSlideSeen(c, tc.classList.contains('is-ba') ? 'ba' : 'invite'); }
    bindReel(top, c);
    afterHeroPaint(top, function () { if (top.isConnected) reelSync(); });
    syncActions();
    onCardView(c);
    vizPrime();
    if (tourPending && !gestured && view === 'deck' && !openStack.length) maybeTour();
  }
  var impTimer = 0, seenTimer = 0;
  function onCardView(c) {
    clearTimeout(impTimer); clearTimeout(seenTimer);
    document.querySelectorAll('#swDeck video').forEach(function (v) { v.pause(); });
    // כרטיס שמאחורי חלון הסינון עוד לא נצפה - ‏swipe_start בונה את החפיסה מחדש
    if (!$('swFilter').hidden) return;
    if (c.slot === 'end') {
      var fe_ = document.querySelector('#swTopCard [data-fair-end]');
      if (fe_) shukTrack('swipe_fair_end_view', { unseen_n: Number(fe_.dataset.fairEnd) || 0, likes: likes.length });
      else shukTrack('swipe_end_view', { likes: likes.length });
      return;
    }
    if (c.slot === 'seen_end' && filter.fair) {
      var fs_ = document.querySelector('#swTopCard [data-fair-end]');
      shukTrack('swipe_fair_end_view', { unseen_n: fs_ ? Number(fs_.dataset.fairEnd) || 0 : 0, likes: likes.length });
      return;
    }
    if (c.slot === 'seen_end') { shukTrack('swipe_seen_end_view', { passed_n: c.passed, likes: likes.length }); return; }
    var nofee = c.slot === 'property' && fairLive(c.p);
    var cv = nofee ? { slot: c.slot, position: c.pos, nofee: 1 } : { slot: c.slot, position: c.pos };
    if (c.ss) cv.seen_state = c.ss;
    shukTrack('swipe_card_view', cv);
    // ‏R8: נכס נחשב "נצפה" אחרי שנייה למעלה (טיימר נפרד - impTimer משותף לכרטיסי ההזמנה)
    try {
      if (c.slot === 'property' && c.p && c.p.id) document.documentElement.setAttribute('data-property-id', String(c.p.id));
      else document.documentElement.removeAttribute('data-property-id');
    } catch (e) { /* מזהה חסר - הלחיצה נספרת בלי נכס */ }
    if (c.slot === 'property') seenTimer = setTimeout(function () { if (cur() === c) seenMark(c.p, 'v'); }, 1000);
    c.viewAt = Date.now();
    if (nofee && !sessGet('sk_nofee_seen_' + c.p.id)) { sessSet('sk_nofee_seen_' + c.p.id); shukTrack('nofee_badge_view', { property_id: c.p.id, position: c.pos }); }
    if (c.slot === 'property') maybeAlertSheet();
    if (!c.counted && c.sponsor) { c.counted = true; shown.sponsored++; }
    // R7: כרטיס הזמנה נספר (פעם בביקור) כשהוא פעיל שנייה
    if (PROMO[c.slot]) impTimer = setTimeout(function () { if (cur() === c) promoSeen(c); }, 1000);
    if (c.sponsor) {
      impTimer = setTimeout(function () { if (cur() === c) shukTrack('sponsored_impression', { slot: c.slot, sponsor_id: c.sponsor.id, position: c.pos }); }, 1000);
      var v = document.querySelector('#swTopCard video');
      if (v && !reduceMotion) v.play().catch(function () {});
    }
  }
  function syncActions() {
    var c = cur(), p = c && c.p, adv = p ? advertiser(p) : null;
    var end = !c || c.slot === 'end' || c.slot === 'seen_end';
    $('swSkip').disabled = $('swLike').disabled = end;
    $('swUndo').disabled = !history_.length;
    // ‏P0-7: ‏phone_e164 שמור בלי '+', ו-tel:9725… מחייג בטלפון מספר מקומי שגוי
    // נכס ביריד: אותם כפתורים, והלחיצה נרשמת ב-data-fair-contact (fair-contact.js)
    var phone = adv && adv.phone ? adv.phone.replace(/\D/g, '') : '';
    $('swCall').hidden = !phone; $('swWa').hidden = !phone;
    if (phone) {
      $('swCall').href = 'tel:+' + phone;
      $('swWa').href = waHref(p, phone);
      if (p.id) {
        $('swCall').setAttribute('data-property-id', String(p.id));
        $('swWa').setAttribute('data-property-id', String(p.id));
      } else {
        $('swCall').removeAttribute('data-property-id');
        $('swWa').removeAttribute('data-property-id');
      }
    } else {
      $('swCall').removeAttribute('data-property-id');
      $('swWa').removeAttribute('data-property-id');
    }
    markFairContact($('swCall'), 'call', phone ? p : null);
    markFairContact($('swWa'), 'whatsapp', phone ? p : null);
    var liked_ = !!(p && likes.indexOf(p.id) >= 0);
    $('swLike').setAttribute('aria-pressed', String(liked_));
    // ‏§10 (תומר 31.10): השם הנגיש מכיל את המילה הגלויה (WCAG 2.5.3) - "שמירה" או "נשמר" לפי המצב; המצב גם ב-aria-pressed
    $('swLike').setAttribute('aria-label', liked_ ? 'נשמר במועדפים' : 'שמירה במועדפים');
    // ‏pr1095-saved-label (גבריאלה ותומר 31.10): הכיתוב הגלוי מתחת ללב - "נשמר" כשהנכס שמור
    var likeLbl = $('swLike').querySelector('.sw-act-lbl');
    if (likeLbl) likeLbl.textContent = liked_ ? 'נשמר' : 'שמירה';
    $('swUndo').setAttribute('aria-label', phoneC() ? 'ביטול' : 'ביטול Z');
    syncRail(c, adv, phone);
  }
  /* ‏Variant C: המסילה רק על כרטיס נכס. "יצירת קשר" בכל סוג מפרסם (גבריאלה 29.10 02:36): עם טלפון -
     וואטסאפ או חיוג (‏BS.contact), בלי טלפון - הטופס שבגיליון הפרטים.
     בנכס ביריד הכפתורים נושאים data-fair-contact כדי שהלחיצה תירשם. */
  function markFairContact(el, channel, p) {
    if (!el) return;
    if (p && fairLive(p) && p.id) {
      el.setAttribute('data-fair-contact', channel);
      el.setAttribute('data-fair-property', String(p.id));
      el.setAttribute('data-fair-page', 'swipe');
    } else {
      el.removeAttribute('data-fair-contact');
      el.removeAttribute('data-fair-property');
      el.removeAttribute('data-fair-page');
    }
  }
  function fairSheetAttr(channel) {
    var c = cur(), p = c && c.p;
    if (!p || !fairLive(p) || !p.id) return '';
    return ' data-fair-contact="' + channel + '" data-fair-property="' + esc(p.id) + '" data-fair-page="swipe"';
  }
  function syncRail(c, adv, phone) {
    var rail = $('swRail');
    rail.hidden = !(c && c.slot === 'property');
    if (rail.hidden) return;
    // ‏<svg> אינו HTMLElement ואין לו המאפיין hidden - רק התכונה עצמה מחליפה את האייקון
    $('swRailAdvIc').querySelector('.sw-ric-wa').toggleAttribute('hidden', !phone);
    $('swRailAdvIc').querySelector('.sw-ric-chat').toggleAttribute('hidden', !!phone);
    $('swRailAdv').dataset.phone = phone ? '1' : '';
    measureRail();
  }
  function measureRail() {
    var h = $('swRail').offsetHeight;
    if (h) document.documentElement.style.setProperty('--sw-rail-h', h + 'px');
  }
  window.addEventListener('resize', function () { if (!$('swRail').hidden) measureRail(); });
  $('swRailLikes').addEventListener('click', function () { setView('likes'); });
  $('swRailAdv').addEventListener('click', function () {
    var c = cur();
    if (!c || c.slot !== 'property') return;
    if (this.dataset.phone) bsOpen('contact');
    else openSheetFor(c, { form: true });
  });
  /* ‏swipe-share (31.10): שיתוף נכס אחד - הקישור הקנוני של דף הנכס (בלי beta, ‏pid או hf), וטקסט רק
     מפרטי הנכס: כותרת · אזור, עיר · מחיר - בלי שם או טלפון של יועץ/ת. ‏Web Share בטלפון; בלי -
     העתקה ו"הקישור הועתק"; ואם גם היא נכשלה - וואטסאפ (‏wa.me/?text=, ‏data-share). סגירת חלון
     השיתוף (‏AbortError) אינה שיתוף ואינה שגיאה. ‏share נמדד רק אחרי שיתוף שהצליח */
  var SITE = 'https://shuknadlan.co.il';
  function shareProp(p, source) {
    if (!p) return;
    var url = SITE + propHref(p), text = [title(p), area(p), fmtPrice(p)].filter(Boolean).join(' · ');
    var done = function (m) { shukTrack('share', { method: m, item_id: String(p.id), source: source }); };
    var wa = function () {
      var a = document.createElement('a');
      a.href = 'https://wa.me/?text=' + encodeURIComponent(text + '\n' + url);
      a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('data-share', '');
      document.body.appendChild(a); a.click(); a.remove();
      done('whatsapp');
    };
    var copy = function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) { wa(); return; }
      navigator.clipboard.writeText(url).then(function () { toast('הקישור הועתק'); done('copy'); }, wa);
    };
    if (navigator.share) {
      navigator.share({ title: title(p), text: text, url: url }).then(function () { done('web_share'); },
        function (e) { if (!(e && e.name === 'AbortError')) copy(); });
      return;
    }
    copy();
  }
  $('swRailShare').addEventListener('click', function (e) {
    e.stopPropagation();
    var c = cur();
    if (c && c.slot === 'property') shareProp(c.p, 'swipe_rail');
  });
  $('swSheetBody').addEventListener('click', function (e) {
    if (!e.target.closest('[data-share-prop]')) return;
    e.stopPropagation();
    if (sheetCard && sheetCard.p) shareProp(sheetCard.p, 'swipe_sheet');
  });
  $('swRailSpec').addEventListener('click', function () {
    var c = cur();
    if (!c || c.slot !== 'property') return;
    openSheetFor(c);
    // אחרי האיפוס של openDialog (‏rAF) - גוללים לנתוני הנכס, כדי שזה לא יהיה עוד כפתור "לפרטים"
    setTimeout(function () { var t = $('swSheetBody').querySelector('.sw-tiles'); if (t) t.scrollIntoView({ block: 'center' }); }, 80);
  });

  /* לחיצה כפולה על כפתור (או מקש) לא מחליטה על נכס שעוד לא נראה: 220ms בין החלטות. בהחלקה
     האצבע חייבת לעבור דרך, ולכן מספיק 120ms נגד אירוע כפול. הכרטיס עצמו מתחלף מיד בשני המקרים */
  var decidedAt = -1e9, DECIDE_GAP = { swipe: 120, btn: 220, key: 220 }, nudgeT = 0;
  /* הכרטיס שהוחלט עליו עף כשכבה מנותקת מעל החפיסה, והכרטיס הבא כבר פעיל מתחתיו. ‏animate ולא
     מחלקה: הגרירה כותבת transform מוטבע, והוא גבר על ‎.fly-*‎ - הכרטיס דהה במקום שבו האצבע עזבה */
  function flyOut(top, dir) {
    var card = top && top.querySelector('.sw-card');
    if (!card || reduceMotion || !card.animate) return;
    var from = card.style.transform || 'none', w = $('swDeck').offsetWidth || 390, s = dir === 'like' ? 1 : -1;
    top.removeAttribute('id');
    top.className = 'sw-top-card sw-fly';
    top.setAttribute('aria-hidden', 'true');
    top.inert = true;
    card.style.transition = 'none';
    $('swDeck').appendChild(top);
    card.animate([{ transform: from, opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: 'translate(' + s * w * 1.3 + 'px,0) rotate(' + s * 16 + 'deg)', opacity: 0 }],
      { duration: 240, easing: 'cubic-bezier(.3,.4,.6,1)', fill: 'forwards' });
    setTimeout(function () { top.remove(); }, 240);
  }
  /* מעבר לכרטיס הבא מיד, והישן עף מעליו */
  function advance(dir, promote) {
    var top = $('swTopCard');
    decidedAt = performance.now();
    idx = Math.min(idx + 1, deck.length - 1);
    renderDeck(promote);
    flyOut(top, dir);
  }
  var gestured = false;
  function noteGesture() {
    if (gestured) return;
    gestured = true;
    tourPending = false;
    document.querySelectorAll('.sw-gesture-hint').forEach(function (el) { el.remove(); });
  }
  function decide(dir, via) {
    noteGesture();
    var c = cur();
    if (performance.now() - decidedAt < DECIDE_GAP[via || 'swipe'] || !c || c.slot === 'end' || c.slot === 'seen_end') return;
    var added = false;
    /* כרטיסי הזמנה אינם "אהבתי" ואינם "דילוג": ♥ = הפעולה הראשית, וכל השאר ממשיך הלאה */
    if (PROMO[c.slot]) {
      if (dir === 'like' && via === 'btn') { promoGo(c, 'like'); return; }
      promoNext(c, via === 'btn' ? 'x' : via === 'key' ? 'key' : 'swipe', dir);
      return;
    }
    if (c.sponsor && dir === 'skip' && c.viewAt && Date.now() - c.viewAt < 1000) fastSkips++;   // R6
    // הגשר אינו "אהבתי" ואינו "דילוג": כל כיוון פשוט ממשיך לנכסים שבלי תמונות
    if (c.slot === 'np_bridge') {
      shukTrack('swipe_nophoto_bridge', { count: c.count });
      history_.push({ i: idx, liked: null });
      advance(dir);
      return;
    }
    if (dir === 'like' && c.p && likes.indexOf(c.p.id) < 0) { likes.push(c.p.id); saveLikes(); added = true; sessionLikes++; lastLiked = c; }
    // R5: לא מפריעים מיד אחרי לייק - כרטיס הזמנה שבא אחריו מתחלף עם הנכס שאחריו
    var n1 = deck[idx + 1], n2 = deck[idx + 2];
    if (dir === 'like' && n1 && n2 && (PROMO[n1.slot] || n1.sponsor) && n2.slot === 'property') {
      deck[idx + 1] = n2; deck[idx + 2] = n1; var tp = n1.pos; n1.pos = n2.pos; n2.pos = tp;
    }
    // שני שמות מפורשים ולא ביטוי: כך check_gtm_container.py מוצא את שניהם
    if (dir === 'like') shukTrack('swipe_like', { slot: c.slot, position: c.pos });
    else { shukTrack('swipe_skip', { slot: c.slot, position: c.pos }); if (c.slot === 'property') seenMark(c.p, 'p'); }
    // ‏liked רק כשהלייק נוסף עכשיו - ביטול לא מוחק לייק ותיק
    history_.push({ i: idx, liked: added ? c.p.id : null });
    advance(dir, true);
    tourAdvance();
    // אחרי התעופה. נגיעה בכרטיס הבא או ביטול מבטלים: הגיליון לא נפתח מתחת לאצבע (הלייק הבא יציע שוב)
    clearTimeout(nudgeT);
    if (added) nudgeT = setTimeout(maybeNudge, reduceMotion ? 0 : 220);
  }
  function undo() {
    var h = history_.pop();
    if (!h) return;
    clearTimeout(nudgeT);
    if (h.liked) { likes = likes.filter(function (x) { return x !== h.liked; }); saveLikes(); }
    idx = h.i;
    renderDeck();
  }
  $('swSkip').addEventListener('click', function () { decide('skip', 'btn'); });
  $('swLike').addEventListener('click', function () { decide('like', 'btn'); });
  /* ---------- כרטיסי ההזמנה: המשך, פעולה ראשית, צפייה ---------- */
  function promoNext(c, how, dir) {
    if (!c.acted) promoDismiss(c, how);
    history_.push({ i: idx, liked: null });
    advance(dir);
  }
  function promoGo(c, via) {
    // בחירת עסקה: אין פעולה ראשית אחת - ♥ או החלקה למעלה ממשיכים בכל הנכסים, והקשה על הכרטיס לא עושה דבר
    if (c.slot === 'deal_pick') { if (via !== 'tap') { shukTrack('swipe_deal_pick', { choice: 'skip', position: c.pos }); c.acted = true; promoNext(c, via, 'skip'); } return; }
    c.acted = true;
    if (c.slot === 'nc_promo') {
      if (c.variant === 'live') {
        shukTrack('nc_promo_click', { cta: 'deck' });
        // בתוך הדף: החפיסה נבנית מחדש עם דירות היריד בלבד, הלייקים נשארים
        filter.fair = true; buildDeck(); renderSummary(); renderFilter();
      } else { shukTrack('nc_promo_click', { cta: 'signup' }); openFairSignup('swipe_promo'); }
    } else if (c.slot === 'seller') { shukTrack('seller_card_click', { cta: 'open' }); openSeller(); }
    else if (c.slot === 'article') openArticle(c, via);
    else if (c.slot === 'advice') { shukTrack('advice_more_open', { audience: c.aud, tip: c.tip + 1 }); bsOpen('advice', c); }
  }
  function promoSeen(c) {
    sessSet('sk_swipe_shown_' + c.slot);
    if (c.slot === 'nc_promo') {
      if (c.variant === 'wait') store('sk_nc_promo_wait_seen', String(Date.now()));
      shukTrack('nc_promo_view', { variant: c.variant, position: c.pos });
    } else if (c.slot === 'deal_pick') shukTrack('swipe_deal_pick', { choice: 'view', position: c.pos });
    else if (c.slot === 'seller') shukTrack('seller_card_view', { position: c.pos, deal: filter.deal });
    else if (c.slot === 'advice') {
      sessSet('sk_swipe_shown_advice_' + c.aud + '_' + c.tip);
      shukTrack('advice_card_view', { audience: c.aud, tip: c.tip + 1, position: c.pos });
    } else if (c.slot === 'article') {
      var m = artSeen(); m[c.article.id] = Date.now(); store('sk_swipe_art_seen', JSON.stringify(m));
      shukTrack('article_card_view', { article_id: String(c.article.id), position: c.pos, deal: articleDeal(c.article) });
    }
  }
  $('swUndo').addEventListener('click', undo);

  function nextPhoto(top, step) {
    var c = cur();
    if (!c || !c.p) return;
    var ph = slides(c.p);
    if (ph.length < 2) return;
    c.photo = ((c.photo || 0) + step + ph.length) % ph.length;
    syncSlide(top, c);
  }
  /* היחס לפני הבקשה: בלי יחס הרוחב הוא הגדול (‏cardW), ותמונה לרוחב הייתה יורדת פי 3 */
  function ratioFirst(u, cb) {
    if (RATIO.has(u) || SRCW.has(u)) { cb(); return; }
    var th = new Image(), fired = false, fin = function () { if (!fired) { fired = true; cb(); } };
    th.onload = function () { noteRatio(u, th.naturalWidth, th.naturalHeight, false); fin(); };
    th.onerror = fin;
    setTimeout(fin, 500);
    th.src = sized(u, 40);
  }
  function swapImg(card, img, blur, u, fixedW) {
    var tok = (img._tok || 0) + 1;
    img._tok = tok;
    img.setAttribute('data-u', u);
    img.removeAttribute('data-pend');
    ratioFirst(u, function () { if (img._tok === tok) swapNow(card, img, blur, u, fixedW || srcW(u), tok); });
  }
  function swapNow(card, img, blur, u, w, tok) {
    var s = sized(u, w), done = false;
    var pre = new Image();
    pre.decoding = 'async';
    pre.fetchPriority = 'high';
    pre.src = s;
    function apply(ready) {
      if (done || img._tok !== tok || !img.isConnected) return;
      done = true;
      if (pre.naturalWidth) noteRatio(u, pre.naturalWidth, pre.naturalHeight, true);
      if (RATIO.get(u)) fitByRatio(card, RATIO.get(u));
      if (!ready) img.classList.add('sw-wait');
      img.style.width = '';
      if (s !== u) img.setAttribute('data-orig', u); else img.removeAttribute('data-orig');
      img.setAttribute('data-watch', '');
      var same = img.getAttribute('src') === s;   // אותה כתובת: אין אירוע load
      img.src = s;
      // החלון של הקרוסלה זז רק אחרי שהתמונה שביקשו הגיעה (‏warm מוותרת על מה שכבר התבקש). המאזין
      // יוצא גם בשגיאה, כדי שלא יישאר תלוי על הצומת המשותף
      var adv = function () { var cc = cur(); if (cc && cc.p && img.getAttribute('data-u') === u) warmCarousel(cc); };
      if (same && img.complete && img.naturalWidth) setTimeout(adv, 0);
      else {
        var onErr = function () { img.removeEventListener('load', onLoad); };
        var onLoad = function () { img.removeEventListener('error', onErr); adv(); };
        img.addEventListener('load', onLoad, { once: true });
        img.addEventListener('error', onErr, { once: true });
      }
      if (blur) { blur.setAttribute('data-u', u); blur.src = sized(u, 40); }
      watchFit(img);
    }
    (pre.decode ? pre.decode() : Promise.reject()).then(function () { apply(true); }, function () { apply(false); });
    setTimeout(function () { apply(false); }, 600);
  }
  /* השקופית הנוכחית: התמונה, השכבה (לפני/אחרי או הזמנה), הפסים, המונה, הגלולה והכפתור שבתחתית.
     נקרא גם כשהזוג או הזכאות מגיעים אחרי שהכרטיס כבר על המסך */
  function syncSlide(top, c) {
    var card = top && top.querySelector('.sw-card');
    if (!card || !c || !c.p) return;
    var ph = slides(c.p);
    if ((c.photo || 0) >= ph.length) c.photo = 0;
    var at = c.photo || 0, s = ph[at], sp = slideKind(s);
    var img = top.querySelector('.sw-cimg'), blur = top.querySelector('.sw-cblur');
    // בשקופית לפני/אחרי התמונה של הכרטיס מוסתרת, והטשטוש שמאחור הוא של ה"לפני"
    var u = s ? (sp === 'ba' ? vizPair.get(c.p.id).before : slideBase(c.p, s)) : '';
    /* ‏P0-4: ‏data-fit לא נמחק לפני שהתמונה החדשה סווגה. התמונה הקודמת נשארת עד שהחדשה מפוענחת
       (בדרך כלל מיד - היא נטענה מראש), ואז שתיהן מתחלפות יחד עם ההתאמה */
    if (img && img.tagName === 'IMG' && u && img.getAttribute('data-u') !== u) swapImg(card, img, blur, u, sp === 'ba' ? cardW() : 0);
    else if (blur && u && blur.getAttribute('data-u') !== u) { blur.setAttribute('data-u', u); blur.src = sized(u, 40); }
    var was = card.classList.contains('is-ba') ? 'ba' : card.classList.contains('is-invite') ? 'invite' : card.classList.contains('is-reel') ? 'reel' : '';
    card.classList.toggle('is-ba', sp === 'ba');
    card.classList.toggle('is-invite', sp === 'invite');
    card.classList.toggle('is-reel', sp === 'reel');
    if (sp === 'ba') card.setAttribute('data-fit', baFit(vizPair.get(c.p.id)));
    else if (was === 'ba' && img && img.complete) fitCard(img);
    var layer = top.querySelector('.sw-vlayer');
    if (layer && was !== sp) { layer.innerHTML = layerHtml(c.p, sp); bindBa(layer.querySelector('.sw-ba'), true); bindReel(top, c); }
    var bars = top.querySelector('.sw-bars');
    if (bars) bars.innerHTML = barsHtml(ph, at);
    var cnt = top.querySelector('.sw-count');
    if (cnt) { cnt.textContent = (at + 1) + '/' + ph.length; cnt.hidden = ph.length < 2; }
    var pill = top.querySelector('.sw-vpill');
    if (pill) pill.hidden = !(vizPair.get(c.p.id) && !sp);
    var up = top.querySelector('.sw-up'), vc = top.querySelector('.sw-vcta');
    if (up) up.hidden = sp === 'ba';
    if (vc) vc.hidden = sp !== 'ba';
    if ((sp === 'ba' || sp === 'invite') && was !== sp) vizSlideSeen(c, sp);
    reelSync();
  }

  /* הגיליון נפתח ב"פרטים" מכל שקופית, ובנכס ביריד - עם הטופס פתוח (תומר 29.10 02:20) */
  function sheetOpts() {
    var c = cur();
    return { form: !!(c && c.p && fairLive(c.p)) };
  }
  /* "פונים דרך הטופס, בוואטסאפ או בחיוג עד שבת 31.10 בשעה 23:59 ולא משלמים עמלת תיווך", מחושב
     מסיום היריד של הנכס. הכול בשעון ישראל ולא בשעון הדפדפן: בדפדפן ב-UTC אותו סיום יצא "בשעה 21:59".
     השורה עצמה ב-assets/open-house.js (‏OpenHouse.formLine), אחת עם דף הנכס */
  function fairFormLine(p) { return window.OpenHouse && OpenHouse.formLine ? OpenHouse.formLine(p) : ''; }
  /* מחוות: גרירה לצדדים (אהבתי/דילוג), למעלה (פרטים), והקשה על צידי התמונה (תמונה) */
  function bindGestures(top) {
    var card = top.querySelector('.sw-card');
    if (!card) return;
    // במחשב: בלי גרירה מקורית של תמונה (אחרת הכרטיס לא זז והחותמת נשארת ב-0)
    top.addEventListener('dragstart', function (e) { e.preventDefault(); });
    var sx = 0, sy = 0, dx = 0, dy = 0, drag = false, moved = false, tapPromo = false, tapOk = true, pid = null, track = [];
    var stampLike = card.querySelector('.sw-stamp.is-like'), stampSkip = card.querySelector('.sw-stamp.is-skip');
    // החותמת מתמלאת עם הגרירה (‏dx/100), ובמאה פיקסלים ההחלטה נופלת
    function stamps(v) {
      if (stampLike) stampLike.style.opacity = String(Math.max(0, Math.min(1, v / 100)));
      if (stampSkip) stampSkip.style.opacity = String(Math.max(0, Math.min(1, -v / 100)));
    }
    card.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button,a,input,label,form,textarea')) return;
      if (e.button || (drag && e.pointerId !== pid)) return;   // כפתור ימני, או אצבע שנייה
      clearTimeout(nudgeT);
      pid = e.pointerId; track = [[e.timeStamp, e.clientX, e.clientY]];
      drag = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0;
      // הקשה על התגיות, הפסים או בלוק המחיר לא מחליפה תמונה; גרירה משם עדיין מחליקה
      tapOk = !phoneC() || !e.target.closest('.sw-ctop,.sw-bars,.sw-cbody');
      card.setPointerCapture(e.pointerId);
      card.style.transition = 'none';
    });
    card.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== pid) return;
      moveTo(e);
      track.push([e.timeStamp, e.clientX, e.clientY]);
      card.style.transform = 'translate(' + dx + 'px,' + Math.min(0, dy) + 'px) rotate(' + (dx / 22) + 'deg)';
      stamps(dx);
    });
    function moveTo(e) {
      dx = e.clientX - sx; dy = e.clientY - sy;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
    }
    function rest() { card.style.transition = ''; card.style.transform = ''; stamps(0); }
    /* המהירות ב-100ms האחרונים (פיקסלים למילישנייה): החלקה קצרה ומהירה היא החלטה גם בלי 100 פיקסלים.
       אצבע שנעצרה לפני שעזבה - מהירות אפס */
    function speed(e) {
      var a = null;
      for (var i = track.length - 1; i >= 0 && e.timeStamp - track[i][0] <= 100; i--) a = track[i];
      var dt = a ? e.timeStamp - a[0] : 0;
      return dt > 0 ? [(e.clientX - a[1]) / dt, (e.clientY - a[2]) / dt] : [0, 0];
    }
    function end(e) {
      if (!drag || e.pointerId !== pid) return;
      drag = false;
      moveTo(e);
      var c = cur(), v = speed(e), side = Math.abs(dx) > Math.abs(dy);
      if (c && c.slot !== 'end' && c.slot !== 'seen_end' && (Math.abs(dx) > 100 || (side && Math.abs(dx) > 40 && v[0] * dx > 0 && Math.abs(v[0]) > 0.5))) {
        var before = idx;
        decide(dx > 0 ? 'like' : 'skip');
        if (idx === before) rest();   // ההחלטה לא התקבלה (נגיעה כפולה, כרטיס אחרון)
        return;
      }
      rest();
      if ((dy < -90 && Math.abs(dx) < 80) || (!side && dy < -40 && v[1] < -0.5)) { if (c && PROMO[c.slot]) promoGo(c, 'up'); else openSheetFor(c, sheetOpts()); return; }
      if (!moved && c && PROMO[c.slot]) { tapPromo = true; return; }
      if (!moved && tapOk && c && c.slot === 'property') {
        var r = card.getBoundingClientRect();
        // RTL: הקשה בצד ימין = התמונה הקודמת, בצד שמאל = הבאה
        nextPhoto(top, (sx - r.left) < r.width / 2 ? 1 : -1);
      }
    }
    card.addEventListener('pointerup', end);
    // המערכת לקחה את האצבע (התראה, מחוות של הטלפון) - זו לא החלטה, הכרטיס חוזר למקומו
    card.addEventListener('pointercancel', function (e) { if (drag && e.pointerId === pid) { drag = false; rest(); } });
    card.addEventListener('click', function (e) {
      var c = cur();
      if (e.target.closest('[data-up]')) { openSheetFor(c, sheetOpts()); return; }
      if (c && PROMO[c.slot]) {
        var wasTap = tapPromo; tapPromo = false;
        if (e.target.closest('[data-promo-go]')) { promoGo(c, 'button'); return; }
        var dpo = e.target.closest('[data-dpick-opt]');
        if (dpo) { dealPickChoose(c, dpo.dataset.dpickOpt); return; }
        var dpx = e.target.closest('[data-dpick]');
        if (dpx) { shukTrack('swipe_deal_pick', { choice: dpx.dataset.dpick, position: c.pos }); c.acted = true; promoNext(c, dpx.dataset.dpick, 'skip'); return; }
        if (e.target.matches && e.target.matches('input[data-dpick-never]')) {
          if (e.target.checked) { store('sk_swipe_dealpick_off', '1'); shukTrack('swipe_deal_pick', { choice: 'never', position: c.pos }); }
          else store('sk_swipe_dealpick_off', null);
          return;
        }
        if (e.target.closest('[data-nc-signup]')) { c.acted = true; shukTrack('nc_promo_click', { cta: 'signup' }); openFairSignup('swipe_promo'); return; }
        if (e.target.closest('[data-nc-page]')) { c.acted = true; shukTrack('nc_promo_click', { cta: 'page' }); return; }
        if (e.target.closest('[data-seller-later]')) { shukTrack('seller_card_click', { cta: 'later' }); promoDismiss(c, 'later'); c.acted = true; promoNext(c, 'later', 'skip'); return; }
        if (wasTap && !e.target.closest('a,button')) promoGo(c, 'tap');
        return;
      }
      // רילס: קול, השתקה, והפעלה ידנית ב-reduced motion
      var rv = top.querySelector('video.sw-reel');
      if (e.target.closest('[data-reel-snd]') && rv) {
        e.stopPropagation(); reelSound = true; rv.muted = false; reelUi(top);
        rv.play().catch(function () { rv.muted = true; reelSound = false; reelUi(top); });
        shukTrack('swipe_reel_unmute', { property_id: c.p.id }); return;
      }
      if (e.target.closest('[data-reel-mute]') && rv) { e.stopPropagation(); reelSound = false; rv.muted = true; reelUi(top); return; }
      if (e.target.closest('[data-reel-play]') && rv) {
        e.stopPropagation(); rv.muted = !reelSound; rv.play().catch(function () {});
        e.target.closest('[data-reel-play]').hidden = true; return;
      }
      // ‏"לפרטי הנכס ←" - קישור רגיל; רק נמדד, ולא נבלע בגרירה (P0-1)
      if (e.target.closest('[data-open]')) {
        e.stopPropagation();
        var cc = top.querySelector('.sw-card');
        shukTrack('swipe_open_property', { property_id: c.p.id, slide: cc.classList.contains('is-ba') ? 'ba' : cc.classList.contains('is-invite') ? 'invite' : cc.classList.contains('is-np') ? 'no_photo' : 'photo' });
        return;
      }
      var npc = e.target.closest('[data-np-cta]');
      if (npc) { e.stopPropagation(); npRequest(c, npc.dataset.level, 'swipe'); return; }
      if (e.target.closest('[data-np-list]')) {
        e.stopPropagation();
        shukTrack('swipe_nophoto_list', { count: c.count });
        setView('list', false, true); return;
      }
      // ‏✨ איך זה יכול להיראות? - ישר לשקופית לפני/אחרי (האחרונה)
      if (e.target.closest('[data-vpill]')) {
        shukTrack('viz_pill_click', { property_id: c.p.id });
        c.photo = slides(c.p).length - 1; syncSlide(top, c); return;
      }
      var st_ = e.target.closest('[data-studio]');
      // "✨ הדמיה לעסק שלי" מהשקופית של נכס מסחרי פותח ישר את שדה העסק, לא את הדוגמה שוב
      if (st_) { openSheetFor(c, { tab: 'viz', from: st_.dataset.studio, own: st_.dataset.studio === 'slide_cta' && !!c.p && isComm(c.p) }); return; }
      if (e.target.closest('[data-spon-cta]')) { shukTrack('sponsored_click', { slot: c.slot, sponsor_id: c.sponsor.id }); openSheetFor(c); return; }
      if (e.target.closest('[data-spon-link]')) { shukTrack('sponsored_click', { slot: c.slot, sponsor_id: c.sponsor.id }); return; }
      if (e.target.closest('#swWiden')) { openFilter(e.target); return; }
      if (e.target.closest('[data-fair-signup]')) { openFairSignup('empty_fair'); return; }
      if (e.target.closest('[data-fair-off]')) { shukTrack('swipe_fair_continue', { cta: 'fair_off', unseen_n: 0 }); setFairMode(false, 'push'); return; }
      var fc_ = e.target.closest('[data-fair-continue]');
      if (fc_) {
        var fe_ = fc_.closest('[data-fair-end]'), fn_ = fe_ ? Number(fe_.dataset.fairEnd) || 0 : 0;
        shukTrack('swipe_fair_continue', { cta: fc_.dataset.fairContinue, unseen_n: fn_ });
        setFairMode(false, 'push');
        if (fc_.dataset.fairContinue === 'continue') toast('ממשיכים לנכסים שמחוץ ליריד');
        return;
      }
      if (e.target.closest('[data-fair-widen]')) { shukTrack('swipe_fair_widen', { unseen_n: 0 }); openFilter(e.target); return; }
      if (e.target.closest('#swShare')) { shareLikes(); return; }
      var sc_ = e.target.closest('[data-seen-cta]');
      if (sc_) {
        var k_ = sc_.dataset.seenCta;
        shukTrack('swipe_seen_end_click', { cta: k_ });
        if (k_ === 'passed') { history_.push({ i: idx, liked: null }); idx = Math.min(idx + 1, deck.length - 1); renderDeck(); }
        else if (k_ === 'likes') setView('likes');
        else if (k_ === 'filter') openFilter(sc_);
        return;
      }
      var ao = e.target.closest('[data-alert-open]');
      if (ao && ao.closest('[data-alert="seen"]')) shukTrack('swipe_seen_end_click', { cta: 'alert' });
      if (ao) {
        var form = ao.parentNode.querySelector('form');
        form.hidden = false; ao.hidden = true; ao.setAttribute('aria-expanded', 'true');
        form.querySelector('input').focus();
      }
    });
    card.addEventListener('submit', function (e) {
      var f = e.target.closest('.sw-aform');
      if (!f) return;
      e.preventDefault();
      submitAlert(f);
    });
  }

  document.addEventListener('keydown', function (e) {
    if (openStack.length || view !== 'deck') return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    // חיצים ורווח בתוך גבריאלה או תפריט הנגישות שייכים להם, לא לחפיסה
    if (e.target.closest && e.target.closest('#gabW,.a11y-panel')) return;
    var c = cur();
    if (e.key === 'ArrowRight') { e.preventDefault(); if (!e.repeat) decide('like', 'key'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (!e.repeat) decide('skip', 'key'); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (c && PROMO[c.slot]) promoGo(c, 'up'); else if (c && c.slot !== 'end' && c.slot !== 'seen_end') openSheetFor(c); }
    else if (e.key === 'z' || e.key === 'Z' || e.key === 'ז') { undo(); }
    else if (e.key === ' ' && c && c.slot === 'property' && !(e.target.closest && e.target.closest('button,a,[role=button],[role=tab]'))) { e.preventDefault(); nextPhoto($('swTopCard'), 1); }
  });

  /* ---------- 4. גיליון הפרטים ---------- */
  var sheetCard = null, sheetOpener = null, sheetPushed = false, formOpen = false, sent = false;
  var answers = {};
  function questionsFor(c) {
    if (c.sponsor) return null;
    var p = c.p;
    if (isComm(p)) return Q_COMM;
    return p.deal_type === 'rent' ? Q_RENT : Q_SALE;
  }
  function qHtml(qs) {
    return '<fieldset class="sw-q"><legend>כמה שאלות קצרות</legend>' + qs.map(function (q, qi) {
      return '<p class="sw-qt" id="swQ' + qi + '">' + esc(q[0]) + '</p><div class="sw-chips" role="group" aria-labelledby="swQ' + qi + '">' +
        q[1].map(function (o) { return chip(esc(o), 'data-q="' + qi + '" data-a="' + esc(o) + '"', answers[qi] === o); }).join('') + '</div>';
    }).join('') + '</fieldset>';
  }
  function sponQHtml() {
    var interest = answers.interest || '';
    var entry = interest === 'השכרה' ? Q_ENTRY_RENT : Q_ENTRY_BUY;
    return '<fieldset class="sw-q"><legend>כמה שאלות קצרות</legend>' +
      '<p class="sw-qt" id="swQi">מה מעניין אתכם?</p><div class="sw-chips" role="group" aria-labelledby="swQi">' +
      Q_SPON_INTEREST.map(function (o) { return chip(esc(o), 'data-q="interest" data-a="' + esc(o) + '"', interest === o); }).join('') + '</div>' +
      '<p class="sw-qt" id="swQe">מתי להיכנס?</p><div class="sw-chips" role="group" aria-labelledby="swQe">' +
      entry.map(function (o) { return chip(esc(o), 'data-q="entry" data-a="' + esc(o) + '"', answers.entry === o); }).join('') + '</div></fieldset>';
  }
  function bannerHtml(adv, label) {
    var verified = adv.slug ? '<span class="sw-ver">✓ מאומת ' + PIN_SVG + '</span>' : '';
    var prof = adv.href && adv.type !== 'private' ? '<a class="sw-prof" href="' + esc(adv.href) + '" data-prof>' + (adv.type === 'agency' && sheetCard && sheetCard.sponsor ? 'לדף המפרסם ←' : 'לפרופיל ←') + '</a>' : '';
    return '<div class="sw-banner" role="button" tabindex="0" aria-expanded="false" aria-controls="leadForm" id="swBanner">' +
      avatarHtml(adv, 52) + '<div class="sw-bn-txt"><p class="sw-bn-name" id="swSheetTitle">' + esc(adv.name) + '</p>' +
      '<p class="sw-bn-sub">' + esc(adv.sub) + ' ' + verified + '</p></div>' + prof +
      '<span class="sw-bn-pill">' + esc(label) + ' <span aria-hidden="true" class="sw-bn-caret">▾</span></span></div>';
  }
  function propInfoHtml(p) {
    var ph = photos(p), shown = ph.slice(0, 12);
    var tiles = [['חדרים', rooms(p) || '-'], ['שטח', p.size_sqm ? p.size_sqm + ' מ״ר' : '-'], ['קומה', p.floor != null && p.floor !== '' ? p.floor : '-'], ['סוג', p.property_type || '-']];
    var feats = Array.isArray(p.features) ? p.features : [];
    var FEAT = { elevator: 'מעלית', parking: 'חניה', balcony: 'מרפסת', mamad: 'ממ״ד', storage: 'מחסן', ac: 'מיזוג', furnished: 'מרוהטת', accessible: 'נגישות', ev_charger: 'עמדת טעינה', exclusive: 'בלעדיות', renovated: 'משופצת' };
    var gm = p.lat && p.lng ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.lat + ',' + p.lng) : '';
    return '<h3 class="sw-sub-h">פרטי הנכס</h3>' +
      (shown.length ? '<div class="sw-gal">' + shown.map(function (u, i) { return '<img ' + imgSrc(u, 480) + ' alt="' + esc(title(p) + ' - תמונה ' + (i + 1)) + '" loading="lazy" width="220" height="150" data-fb="sw-gimg">'; }).join('') + '</div>' +
        '<p class="sw-gal-n">' + ph.length + ' תמונות בנכס · מוצגות ' + shown.length + '</p>'
        : '<div class="sw-gal">' + (window.NoPhoto ? '<div class="sw-gal-np">' + npHtml(p, 'card') + '</div>' : imgFallback(title(p)).replace('sw-img-fb', 'sw-img-fb sw-gimg')) + '</div>') +
      '<p class="sw-dprice">' + esc(fmtPrice(p)) + '</p><p class="sw-dtitle">' + esc(title(p)) + '</p>' +
      '<p class="sw-daddr"><span aria-hidden="true">📍</span> ' + esc(where(p)) + '</p>' +
      '<div class="sw-tiles">' + tiles.map(function (t) { return '<div><span>' + esc(t[0]) + '</span><b>' + esc(t[1]) + '</b></div>'; }).join('') + '</div>' +
      (feats.length ? '<div class="sw-feats">' + feats.filter(function (f) { return FEAT[f]; }).map(function (f) { return '<span>' + esc(FEAT[f]) + '</span>'; }).join('') + '</div>' : '') +
      '<div id="swDescBox">' + descHtml(p) + '</div>' +
      (p.lat && p.lng ? '<h3 class="sw-sub-h">מיקום</h3><div class="sw-minimap" id="swMiniMap"></div>' +
        '<p class="sw-gm"><a href="' + esc(gm) + '" target="_blank" rel="noopener">פתיחה ב-Google Maps ←</a></p>' : '') +
      '<p class="sw-full"><a href="/property?id=' + encodeURIComponent(p.id) + '">לדף הנכס המלא ←</a></p>';
  }
  function formHtml(c, preset, fullMsg) {
    var p = c.p;
    // ברירת המחדל: המותג, והקישור הקצר בשורה נפרדת בסוף (כמו בוואטסאפ, ‏shortUrl)
    var msg = p ? (fullMsg || (preset ? 'היי, ' + preset + ': ' + title(p) : 'היי, ראיתי את ' + title(p) + ' בשוק נדל״ן ואשמח לפרטים\n' + shortUrl(p))) : '';
    return '<form class="sw-lead" id="leadForm" hidden novalidate>' +
      '<label class="sw-field"><span>שם</span><input id="swLName" autocomplete="name" required></label>' +
      '<label class="sw-field"><span>טלפון</span><input id="swLPhone" type="tel" inputmode="tel" autocomplete="tel" required></label>' +
      '<label class="sw-consent"><input type="checkbox" id="swLConsent" form="leadForm" required> <span>מאשרים פנייה חוזרת מהמפרסם בנוגע לפנייה הזו, בהתאם ל<a href="/terms" target="_blank">תנאי השימוש</a> ול<a href="/privacy" target="_blank">מדיניות הפרטיות</a>.</span></label>' +
      '<p class="sw-ferr" id="swLErr" role="alert"></p>' +
      (p ? '<label class="sw-field"><span>הודעה</span><textarea id="swLMsg" rows="3">' + esc(msg) + '</textarea></label>' : '') +
      (p ? qHtml(questionsFor(c)) : sponQHtml()) + '</form>' +
      '<p class="sw-done" id="swLDone" hidden>✅ הפנייה נשלחה. הפרטים יועברו למפרסם המודעה.</p>';
  }
  /* "בקשו תמונות מהמפרסם": הגיליון נפתח עם הטופס וההודעה המלאה. שום דבר לא נשלח בלחיצה */
  function npRequest(c, level, surface) {
    if (!c || !c.p) return;
    shukTrack('photo_request', { property_id: c.p.id, level: level || (window.NoPhoto ? NoPhoto.level(c.p, npCtx(c.p)) : 'c'), surface: surface });
    openSheetFor(c, { form: true, fullMsg: npMsg(c.p), source: 'photo_request' });
  }
  /* ‏opts.msg - הודעה מוכנה ("אשמח לתאם ביקור בנכס"), ‏opts.form - הטופס פתוח. אף פעם לא שליחה */
  var SHARE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
  function openSheetFor(c, opts) {
    opts = opts || {};
    if (!c || (c.slot !== 'property' && !(c.sponsor && (c.slot === 'spon_agency' || c.sponsor.mortgage)))) return;
    if (!$('swTour').hidden) endTour(false);
    /* תיבת האישור הקודמת יושבת בפס, מחוץ לגוף הגיליון. בלי להסיר אותה,
       innerHTML מוסיף תיבה שנייה עם אותו id והשליחה קוראת את הלא-מסומנת. */
    releaseLeadConsent();
    sheetCard = c; sheetOpener = document.activeElement; formOpen = false; sent = false; answers = {};
    c.source = opts.source || '';   // ‏photo_request - בקשת תמונות (חלק 3 §5)
    var adv = c.p ? advertiser(c.p) : { type: 'agency', name: c.sponsor.name, sub: c.sponsor.kind === 'pro' ? c.sponsor.field : 'משרד תיווך',
      img: c.sponsor.logo || '', slug: c.sponsor.slug || '', href: c.sponsor.slug ? (c.sponsor.kind === 'pro' ? '/professional?slug=' : '/agency?slug=') + encodeURIComponent(c.sponsor.slug) : '' };
    var label = c.p ? ctaLabel(adv) : (c.sponsor.kind === 'agency' ? 'יצירת קשר עם המשרד' : 'יצירת קשר עם המפרסם');
    sheetCard.label = label;
    measureActions();
    var studio = studioOk(c);
    $('swSheetBody').innerHTML = (studio ? '<div class="sw-tabs" role="tablist" aria-label="פרטי הנכס והדמיה">' +
        '<button type="button" role="tab" id="swTabBtnInfo" data-tab="info" aria-controls="swTabInfo" aria-selected="true">פרטים</button>' +
        '<button type="button" role="tab" id="swTabBtnViz" data-tab="viz" aria-controls="swTabViz" aria-selected="false" tabindex="-1">' + (c.p && isComm(c.p) ? '✨ העסק שלכם כאן' : '✨ הדמיה') + '</button></div>' : '') +
      '<div id="swTabInfo"' + (studio ? ' role="tabpanel" aria-labelledby="swTabBtnInfo"' : '') + '>' + bannerHtml(adv, label) + formHtml(c, opts.msg, opts.fullMsg) +
        (c.p && fairLive(c.p) ? '<div class="sw-fairband"><p>' + esc(FAIR_NAME + ' · ' + NO_FEE + ' לקונה ' + OpenHouse.rangeLabel(c.p)) + '</p>' + (fairFormLine(c.p) ? '<p class="sw-fairform">' + esc(fairFormLine(c.p)) + '</p>' : '') + '<a href="/open-house">מה זה היריד? ←</a></div>' : '') +
        (c.p ? '<div class="sw-sh-share"><button type="button" class="sw-white sw-wide" data-share-prop>' + SHARE_SVG + 'שיתוף הנכס</button></div>' : '') +
        (c.p ? propInfoHtml(c.p) : '') +
        // ‏P1-P: מספר המודעה בתחתית הפרטים
        (c.p && c.p.listing_number ? '<p class="sw-listing-no">מודעה #' + esc(String(c.p.listing_number)) + '</p>' : '') + '</div>' +
      (studio ? '<div id="swTabViz" class="sw-studio" role="tabpanel" aria-labelledby="swTabBtnViz" hidden></div>' : '');
    $('swCtaBar').hidden = false;
    st = null;
    $('swSheet').querySelector('.sw-sheet').classList.remove('is-studio');   // מתאפס יחד עם st, גם כשהגיליון כבר פתוח
    syncCta();
    if (opts.form) toggleForm(true);
    // בלוק המחיר של הכרטיס מוסתר כל עוד הגיליון פתוח - אחרת הוא מציץ מעל הגיליון (תומר 6.11)
    document.body.classList.add('sw-sheet-open');
    openDialog($('swSheet'));
    if (opts.form) setTimeout(scrollLeadIntoView, 70);
    // ‏own אחרי הפוקוס של openDialog (30ms על הכותרת), אחרת הכותרת לוקחת את הפוקוס מהשדה
    if (studio && opts.tab === 'viz') { setTab('viz', opts.from); if (opts.own) setTimeout(studioOwn, 80); }
    try { history.pushState({ swSheet: 1 }, ''); sheetPushed = true; } catch (e) { sheetPushed = false; }
    shukTrack('swipe_up_open', { slot: c.slot, position: c.pos });
    if (c.slot === 'property') seenMark(c.p, 'v');
    // ‏P1-M: הנכס נפתח מהתצוגה הזו - "לפרטי הנכס" בגיליון יורש את המקור
    if (c.p && window.shukBrowseMark) shukBrowseMark(view === 'list' ? 'swipe_list' : view === 'map' ? 'swipe_map' : view === 'likes' ? 'likes' : 'swipe', c.p.id);
    if (c.p && c.p.lat && c.p.lng) setTimeout(function () { miniMap(c.p); }, 60);
    if (c.p) loadDesc(c.p);
  }
  /* ---------- 4א. הסטודיו: לשונית "✨ הדמיה" בגיליון (חלק 2 §4) ----------
     נפתחת מהגלולה, מהכפתור שמתחת לשקופית ומההזמנה; כל דרך אחרת פותחת "פרטים".
     התוצאות נשמרות על הנכס ומוצגות לכל מבקר/ת (כמו בדף הנכס) - ההערה אומרת זאת. */
  var VIZ_STYLES = [['modern_clean', 'מודרני נקי'], ['mediterranean_white', 'ים תיכוני לבן'], ['warm_scandi', 'סקנדינבי חמים'], ['modern_luxury', 'יוקרה מודרנית']];
  /* סגנון בלי הדמיה לחדר = הזמנה מעוצבת לדף הנכס (‏?viz_style=<key>#viz), לא ריבוע ריק: תמונת
     החדר מרוככת מתחת לצבעי הסגנון (או הצבעים לבד), אייקון, שם הסגנון וכפתור. החלטת תומר 28.10 */
  var VIZ_SVG0 = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">';
  var VIZ_MOTIF = {
    modern_clean: VIZ_SVG0 + '<path d="M12 3v5"/><path d="M6 14a6 6 0 0 1 12 0z"/><path d="M4 20h16"/></svg>',
    mediterranean_white: VIZ_SVG0 + '<path d="M5 21V11a7 7 0 0 1 14 0v10"/><path d="M9 21v-5a3 3 0 0 1 6 0v5"/><path d="M3 21h18"/></svg>',
    warm_scandi: VIZ_SVG0 + '<path d="M12 14c0-5 3-8 7-9 0 5-3 8-7 9z"/><path d="M12 14c0-4-2-6-6-7 0 4 2 6 6 7z"/><path d="M8 14h8l-1.2 7H9.2z"/></svg>',
    modern_luxury: VIZ_SVG0 + '<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18"/><path d="M9.5 4 12 20 14.5 4"/></svg>'
  };
  function vizInvite(p, key, label, src, big, current) {
    var href = '/property?id=' + encodeURIComponent(p.id) + '&viz_style=' + key + '#viz';
    return '<a class="' + (big ? 'sw-st-empty sw-st-big' : 'sw-st-style') + ' sw-st-inv is-' + key + '" href="' + href + '" data-viz-invite="' + key + '"' +
      (current ? ' aria-current="true"' : '') + ' aria-label="' + esc('יצירת הדמיה בסגנון ' + label + ' בדף הנכס') + '">' +
      '<span class="sw-st-art" aria-hidden="true">' + (src ? '<img ' + imgSrc(src, big ? 800 : 240) + ' alt="" loading="lazy">' : '') +
      '<span class="sw-st-motif">' + VIZ_MOTIF[key] + '</span><span class="sw-st-tease">' + esc(label) + '</span>' +
      '<span class="sw-st-cta">' + (big ? esc('ליצירת הדמיה בסגנון ' + label + ' בדף הנכס') : 'ליצירת הדמיה בדף הנכס') + '</span></span></a>';
  }
  function vizSameSrc(p, target) {
    var same = (vizMap.get(p.id) || []).filter(function (v) { return v.target === target && v.before; })[0];
    return (same && same.before) || '';
  }
  var VIZ_ICON = { living_room: '🛋️', kitchen: '🍳', bedroom: '🛏️', exterior: '🏡', interior_main: '🏪' };
  var VIZ_DAILY = 10, VIZ_URL = SUPABASE_URL + '/functions/v1/property-visualize';
  var VIZ_FAIL = 'לא הצלחנו ליצור את ההדמיה כרגע. נסו שוב מאוחר יותר.';
  var VIZ_LIMIT = 'הגעתם למכסה היומית של ההדמיות. נשמח לראותכם מחר ✨';
  var st = null, vizToken = 0;
  function studioOk(c) {
    var p = c && c.p;
    return !!(p && photos(p).length && !isLand(p) && (vizMap.has(p.id) || vizElig.get(p.id) === true));
  }
  function vizTargets(p) {
    return isComm(p) ? ['interior_main', 'exterior'] : p.deal_type === 'rent' ? ['living_room', 'bedroom', 'exterior'] : ['living_room', 'kitchen', 'exterior'];
  }
  function vizRoom(p, t) {
    if (t === 'exterior') return isComm(p) ? 'חזית העסק' : p.deal_type === 'rent' ? 'החצר' : 'החזית';
    return { living_room: 'הסלון', kitchen: 'המטבח', bedroom: 'חדר השינה', interior_main: 'חלל העסק' }[t] || t;
  }
  /* זהה ל-bizKey ב-assets/property.js ול-businessKey ב-property-visualize */
  function bizKey(x) {
    var k = String(x == null ? '' : x).normalize('NFKC').toLowerCase().replace(/["'`\u05F3\u05F4.,!?()\-\u2013\u2014]/g, ' ').replace(/\s+/g, ' ').trim();
    return k ? 'biz:' + k : '_';
  }
  function vizKeyOf(p, v) { return isComm(p) ? bizKey(v.biz) : (v.style || '_'); }
  function vizFind(p, target, key) {
    var hit = null;
    (vizMap.get(p.id) || []).forEach(function (v) {
      if (v.target === target && vizKeyOf(p, v) === key && (!hit || v.at > hit.at)) hit = v;
    });
    return hit;
  }
  function vizDay() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function vizUsed() { return Number(store('sk_viz_gen_' + vizDay())) || 0; }
  function vizLeft() { return Math.max(0, VIZ_DAILY - vizUsed()); }
  function deviceId() {
    var id = store('sk_device_id');
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
      store('sk_device_id', id);
    }
    return id;
  }
  function setTab(t, from) {
    var info = $('swTabInfo'), viz = $('swTabViz');
    if (!viz) return;
    info.hidden = t !== 'info'; viz.hidden = t !== 'viz';
    ['Info', 'Viz'].forEach(function (k) {
      var b = $('swTabBtn' + k), on = k.toLowerCase() === t;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    });
    $('swCtaBar').hidden = t === 'viz';
    // בלשונית ההדמיה הגיליון נפתח גבוה יותר בטלפון (‏swipe.css), כדי שהתמונה תקבל מקום
    $('swSheet').querySelector('.sw-sheet').classList.toggle('is-studio', t === 'viz');
    if (t === 'viz') {
      if (!st) studioInit(sheetCard.p);
      renderStudio();
      shukTrack('viz_studio_open', { property_id: sheetCard.p.id, from: from || 'tab' });
    }
    $('swSheetBody').scrollTop = 0;
  }
  function studioInit(p) {
    var first = vizPair.get(p.id) || (vizMap.get(p.id) || [])[0] || null;
    st = { p: p, comm: isComm(p), target: first ? first.target : vizTargets(p)[0], key: '', bizLabel: '', other: false,
      busy: false, t0: 0, pending: null, total: 0, msg: '', limit: false, saved: false };
    if (vizTargets(p).indexOf(st.target) < 0) st.target = vizTargets(p)[0];
    if (first) { st.key = vizKeyOf(p, first); st.bizLabel = first.biz || ''; }
    else if (!st.comm) st.key = VIZ_STYLES[0][0];
    if (st.comm && !st.key) st.other = true;
  }
  function bizChips(p) {
    var seen = {}, out = [];
    (vizMap.get(p.id) || []).slice().sort(function (a, b) { return a.at < b.at ? 1 : -1; }).forEach(function (v) {
      var k = bizKey(v.biz);
      if (k === '_' || !bizName(v.biz) || seen[k] || out.length >= 6) return;
      seen[k] = 1; out.push([k, v.biz.trim()]);
    });
    return out;
  }
  /* עסקים מוצעים לפי סוג הנכס (תומר 6.11): שבבים לבחירה מהירה, ותמיד "עסק אחר…" בטקסט חופשי.
     מה שכבר הודמה בנכס קודם להם (‏bizChips) - הוא מוכן ובחינם */
  /* הביטויים מול הרשימה הסגורה של סוגי הנכס המסחריים ב-search-core.js (‏'משרדים',
     'חנויות/שטח מסחרי', 'מבני תעשייה', 'אולמות', 'חלל עבודה משותף', 'מחסנים', 'סטודיו',
     'מרתף', 'בית מלון', 'קליניקות', 'מרלו״ג/מרכז לוגיסטי'); מה שלא נתפס - ברירת המחדל */
  var BIZ_SUGGEST = [
    [/משרד|קליניק|חלל עבודה/, ['משרד רו״ח', 'קליניקה', 'סטודיו', 'משרד הייטק']],
    [/חנו|מסחר/, ['בית קפה', 'חנות בגדים', 'מספרה', 'מרפאה']],
    [/מחסן|תעשי|מרלו|לוגיסט/, ['מרלו״ג', 'חדר כושר', 'נגרייה', 'אולם תצוגה']],
    [/אולם|מלון/, ['אולם אירועים', 'חדר כושר', 'גלריה', 'סטודיו לריקוד']],
    [/סטודיו|מרתף/, ['סטודיו לצילום', 'חדר כושר', 'סטודיו ליוגה', 'גלריה']]
  ];
  function bizSuggest(p) {
    var t = p.property_type || '', hit = BIZ_SUGGEST.filter(function (x) { return x[0].test(t); })[0];
    return hit ? hit[1] : ['בית קפה', 'משרד', 'קליניקה', 'חנות'];
  }
  /* התווית עוברת ב-bizName - כלל אחד לטקסט חופשי של גולש/ת (חיתוך ל-40, בלי רצף ספרות) */
  function bizChipHtml(key, label, done) {
    return '<button type="button" class="sw-st-chip" data-biz="' + esc(key) + '" data-biz-label="' + esc(label) + '" aria-pressed="' + (!st.other && key === st.key) + '"' + (st.busy ? ' disabled' : '') + '>' +
      esc(bizName(label)) + (done ? ' <b aria-hidden="true">✦</b>' : '') + '</button>';
  }
  /* "העסק שלי": שדה עסק ריק והטופס מתחתיו, עם פוקוס. מהכפתור שבסטודיו, מ"עסק אחר…" ומכפתור השקופית */
  function studioOwn() {
    if (!st || !st.comm) return;
    st.other = true; st.key = '_'; st.bizLabel = ''; st.msg = ''; st.saved = false; renderStudio();
    var bi = $('swStBiz');
    if (bi) { bi.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }); bi.focus({ preventScroll: true }); }
  }
  function studioStage() {
    /* ‏P1-K1: בלי הדמיה - לא התמונה הראשונה (לפעמים צילום חוץ מתחת ל"חלל העסק"), אלא
       המקור שהצינור היה בוחר לאותה מטרה, כשהוא ידוע מהדמיה אחרת; אחרת בלי תמונת רקע */
    var p = st.p, r = vizFind(p, st.target, st.key);
    var same = (vizMap.get(p.id) || []).filter(function (v) { return v.target === st.target && v.before; })[0];
    var src = (r && r.before) || (same && same.before) || '';
    if (st.busy) {
      var sec = (Date.now() - st.t0) / 1000;
      var step = sec < 12 ? 'מזהים את החדר בתמונה…' : sec < 45 ? 'מעצבים: ' + studioStyleLabel() + '…' : 'מלטשים פרטים אחרונים…';
      var pct = st.total ? Math.min(92, Math.round(((st.total - (st.pending || []).length) / st.total) * 80 + Math.min(12, sec / 10))) : Math.min(92, Math.round(sec / 1.8));
      return '<div class="sw-st-busy">' + (src ? '<img data-fb="sw-st-src" class="sw-st-src" ' + imgSrc(src, 800) + ' alt="" aria-hidden="true">' : '') + '<span class="sw-st-shim" aria-hidden="true"></span>' +
        '<div class="sw-st-prog" role="status" aria-live="polite"><p>' + esc(step) + '</p>' +
        (st.total > 1 ? '<p class="sw-st-k">מוכנות ' + (st.total - (st.pending || []).length) + ' מתוך ' + st.total + '</p>' : '') +
        '<span class="sw-st-bar"><i style="width:' + pct + '%"></i></span><b>' + pct + '%</b></div></div>';
    }
    // בנכס מסחרי התמונה אומרת לאיזה עסק היא דוגמה, ולפני/אחרי מתחלפים גם בהקשה (לא רק בגרירה)
    var tag = st.comm && r ? '<span class="sw-st-ex">דוגמה: ' + esc(bizName(r.biz) || studioStyleLabel()) + '</span>' : '';
    if (r && r.before) {
      return baHtml({ before: r.before, after: r.after }, true) + tag +
        '<div class="sw-ba-tog" role="group" aria-label="לפני ואחרי"><button type="button" data-ba-set="before">לפני</button><button type="button" data-ba-set="after">אחרי</button></div>';
    }
    if (r) return '<img data-fb="sw-st-src" class="sw-st-src is-only" ' + imgSrc(r.after, 800) + ' alt="' + esc('הדמיית AI - ' + vizRoom(p, st.target)) + '">' + tag;
    var over = '';
    if (st.msg) over = '<div class="sw-st-err" role="alert"><p>' + esc(st.msg) + '</p>' + (st.limit ? '' : '<button type="button" class="sw-white" data-gen-retry>נסו שוב</button>') + '</div>';
    else if (!VIZ_SWIPE_GENERATE && !st.comm) return vizInvite(p, st.key, studioStyleLabel(), src, true);
    else if (VIZ_SWIPE_GENERATE && !st.comm) over = '<button type="button" class="sw-gold sw-st-gen" data-gen' + (vizLeft() ? '' : ' disabled') + '>' + (vizLeft() ? '✨ צור הדמיה' : 'הגעתם למכסה היומית') + '</button>';
    return '<div class="sw-st-empty' + (src ? '' : ' is-blank') + '">' + (src ? '<img data-fb="sw-st-src" class="sw-st-src" ' + imgSrc(src, 800) + ' alt="' + esc(title(p)) + '">' : '') + (over ? '<div class="sw-st-over">' + over + '</div>' : '') + '</div>';
  }
  function studioStyleLabel() {
    if (st.comm) return st.bizLabel || 'העסק';
    var s_ = VIZ_STYLES.filter(function (x) { return x[0] === st.key; })[0];
    return s_ ? s_[1] : '';
  }
  /* ‏P1-K2: לשונית "✨ הדמיה" בנכס מסחרי - שתי ההדמיות האחרונות של אחרים (עסק אחד לכל חלל),
     עדיפות למה שנוצר לפי דרישה, וכפתור זהב לדף הנכס. בלי תאריכים, מונים או מי ביקש.
     שם העסק הוא טקסט חופשי של גולש/ת: נחתך ל-40, ולא מוצג אם יש בו רצף ספרות */
  function bizName(b) { b = String(b || '').trim(); return !b || /\d{5,}/.test(b) ? '' : (b.length > 40 ? b.slice(0, 39) + '…' : b); }
  function commShowcase(p) {
    var seen = {}, list = (vizMap.get(p.id) || []).slice()
      .sort(function (a, b) { return (a.base - b.base) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0); })
      .filter(function (v) { var k = bizKey(v.biz) + '|' + v.target; if (seen[k]) return false; seen[k] = 1; return true; })
      .slice(0, 2);
    var go = '<a class="sw-gold sw-wide sw-st-go" href="/property?id=' + encodeURIComponent(p.id) + '#viz">✨ יצירת הדמיה לעסק שלכם בדף הנכס ←</a>';
    if (!list.length) {
      return '<div class="sw-st-none"><h3 class="sw-sub-h">איך ייראה כאן העסק שלכם?</h3><p>מקלידים סוג עסק ומקבלים הדמיית AI של החלל</p>' + go + '</div>';
    }
    return '<div class="sw-st-recent">' + list.map(function (v) {
      var name = bizName(v.biz);
      return '<figure class="sw-st-item">' + (v.before ? baHtml({ before: v.before, after: v.after }, true, 'contain')
        : '<img class="sw-st-src is-only" ' + imgSrc(v.after, 800) + ' alt="הדמיית AI" loading="lazy">') +
        '<figcaption>' + (name ? '<b>' + esc(name) + '</b> · ' : '') + 'הדמיית AI</figcaption></figure>';
    }).join('') + '</div>' + go;
  }
  function renderStudio() {
    var box = $('swTabViz');
    if (!box || !st) return;
    // כשהיצירה כבויה, נכס מסחרי מקבל תצוגה בלבד וקישור לדף הנכס (‏P1-K2)
    if (st.comm && !VIZ_SWIPE_GENERATE) {
      box.innerHTML = '<p class="sw-st-head"><b>הדמיות עסקים בנכס</b></p>' + commShowcase(st.p);
      box.querySelectorAll('.sw-ba').forEach(function (b) { bindBa(b); });
      return;
    }
    var p = st.p, r = vizFind(p, st.target, st.key);
    var kind = st.comm ? 'הדמיית עסק' : p.deal_type === 'rent' ? 'הדמיית הום סטיילינג' : 'הדמיית שיפוץ';
    // בלי הדמיה בסגנון הזה - בלי שם הסגנון בכותרת, שלא תבטיח תמונה שאין
    var head = [kind, vizRoom(p, st.target), r || st.busy || VIZ_SWIPE_GENERATE ? studioStyleLabel() : ''].filter(Boolean).join(' · ');
    var rooms_ = vizTargets(p).map(function (t) {
      var has = (vizMap.get(p.id) || []).some(function (v) { return v.target === t; });
      return '<button type="button" class="sw-st-chip" data-room="' + t + '" aria-pressed="' + (t === st.target) + '"' + (st.busy ? ' disabled' : '') + '>' +
        '<span aria-hidden="true">' + (VIZ_ICON[t] || '') + '</span> ' + esc(vizRoom(p, t)) + (has ? '<i class="sw-st-dot" aria-label="יש הדמיה"></i>' : '') + '</button>';
    }).join('');
    var styles_;
    if (!st.comm) {
      var same = vizSameSrc(p, st.target);
      styles_ = '<div class="sw-st-styles">' + VIZ_STYLES.map(function (x) {
        var v = vizFind(p, st.target, x[0]);
        if (!v && !VIZ_SWIPE_GENERATE) return vizInvite(p, x[0], x[1], same, false, x[0] === st.key);
        return '<button type="button" class="sw-st-style" data-style="' + x[0] + '" aria-pressed="' + (x[0] === st.key) + '"' + (st.busy ? ' disabled' : '') + '>' +
          (v ? '<img ' + imgSrc(v.after, 240) + ' alt="" loading="lazy" data-fb="sw-st-th">' : '<span class="sw-st-th" aria-hidden="true">✨</span>') +
          '<span>' + esc(x[1]) + (v ? ' <b aria-label="יש הדמיה">✦</b>' : '') + '</span></button>';
      }).join('') + '</div>';
    } else {
      // מה שכבר הודמה כאן (מוכן ובחינם) קודם, ואחריו הצעות לפי סוג הנכס ו"עסק אחר…"
      var done_ = bizChips(p), seen_ = {};
      done_.forEach(function (b) { seen_[b[0]] = 1; });
      var sugg_ = bizSuggest(p).filter(function (l) { return !seen_[bizKey(l)]; });
      styles_ = (done_.length ? '<p class="sw-st-sub">כבר הודמו כאן, מוכנות לצפייה:</p><div class="sw-st-row">' + done_.map(function (b) { return bizChipHtml(b[0], b[1], true); }).join('') + '</div>' : '') +
        '<div class="sw-st-row">' + sugg_.map(function (l) { return bizChipHtml(bizKey(l), l, false); }).join('') +
        '<button type="button" class="sw-st-chip" data-biz-other aria-pressed="' + st.other + '"' + (st.busy ? ' disabled' : '') + '>עסק אחר…</button></div>' +
        (st.other ? '<label class="sw-field"><span>איזה עסק?</span><input id="swStBiz" maxlength="80" placeholder="למשל: בית קפה, קליניקה, חנות בגדים" value="' + esc(st.bizLabel) + '"></label>' : '');
    }
    // מסחרי עם דוגמה על המסך: לקרוא לדבר בשמו, ודרך קצרה ל"העסק שלי" (תומר 6.11)
    var askOwn = st.comm && r && !st.busy ? '<div class="sw-st-line"><p>ככה זה יכול להיראות כ' + esc(bizName(r.biz) || studioStyleLabel()) + '. יש לכם עסק אחר בראש?</p>' +
      '<button type="button" class="sw-gold" data-biz-focus>✨ הדמיה לעסק שלי</button></div>' : '';
    var stageR = r && r.bw && r.bh ? ' style="--st-r:' + (r.bw / r.bh).toFixed(4) + '"' : '';
    var contact = st.comm && VIZ_SWIPE_GENERATE && !r ? '<form class="sw-st-form" id="swStForm" novalidate>' +
      '<label class="sw-field"><span>שם</span><input id="swStName" autocomplete="name" required></label>' +
      '<label class="sw-field"><span>טלפון</span><input id="swStPhone" type="tel" inputmode="tel" autocomplete="tel" required></label>' +
      '<label class="sw-consent"><input type="checkbox" id="swStConsent"> <span>מאשרים פנייה חוזרת מהמשרד המפרסם בנוגע להדמיה, בהתאם ל<a href="/terms" target="_blank">תנאי השימוש</a> ול<a href="/privacy" target="_blank">מדיניות הפרטיות</a>.</span></label>' +
      '<p class="sw-ferr" id="swStErr" role="alert"></p>' +
      '<button type="submit" class="sw-gold sw-wide"' + (st.busy || !vizLeft() ? ' disabled' : '') + '>צור הדמיה ושליחת פרטים</button></form>' : '';
    var quota = VIZ_SWIPE_GENERATE && !r ? (vizLeft() ? '<p class="sw-st-q">נותרו ' + vizLeft() + ' מתוך ' + VIZ_DAILY + ' הדמיות היום</p>'
      : '<p class="sw-st-q is-soft">' + esc(VIZ_LIMIT) + '</p>') : '';
    box.innerHTML = '<p class="sw-st-head"><b>' + esc(head) + '</b>' + (r ? ' <span class="sw-st-real">הדמיה אמיתית</span>' : '') + '</p>' +
      '<div class="sw-st-stage"' + stageR + '>' + studioStage() + '</div>' + askOwn + (st.busy ? '' : quota) +
      (r && !st.busy ? '<button type="button" class="sw-navy sw-wide sw-st-save" data-viz-save' + (st.saved ? ' disabled' : '') + '>' + (st.saved ? '✓ נשמר במועדפים' : '♡ שמירה במועדפים') + '</button>' : '') +
      '<h3 class="sw-sub-h"><span class="sw-st-n">1</span> ' + (st.comm ? 'איזה חלל?' : 'איזה חדר?') + '</h3><div class="sw-st-row">' + rooms_ + '</div>' +
      '<h3 class="sw-sub-h"><span class="sw-st-n">2</span> ' + (st.comm ? 'איזה עסק תפתחו כאן?' : 'איזה סגנון?') + '</h3>' + styles_ + contact +
      '<p class="sw-st-note">' + (st.comm ? 'בנכס מסחרי נבקש שם וטלפון, והפרטים יועברו למפרסם המודעה. ההדמיה נשמרת בדף הנכס ותוצג גם למבקרים אחרים; זו המחשה ממוחשבת ולא התחייבות.' : 'ההדמיה נשמרת בדף הנכס ותוצג גם למבקרים אחרים. זו המחשה ממוחשבת ולא התחייבות לשיפוץ.') + '</p>';
    bindBa(box.querySelector('.sw-ba'));
    // יחס התמונה לבמה (‏--st-r, בטלפון מקצה לקצה): מה-bw/bh של הזוג כשיש, ואחרת מהתמונה עצמה כשנטענה -
    // רק הזוג של השקופית עובר vizPrep, וההדמיות האחרות (וכל מה שנוצר עכשיו) מגיעות בלי מידות
    var stage_ = box.querySelector('.sw-st-stage'), im_ = stage_ && stage_.querySelector('.sw-ba-before, img.sw-st-src.is-only');
    if (stage_ && im_ && !stageR) {
      var setR_ = function () { if (im_.naturalWidth && im_.naturalHeight) stage_.style.setProperty('--st-r', (im_.naturalWidth / im_.naturalHeight).toFixed(4)); };
      if (im_.complete) setR_(); else im_.addEventListener('load', setR_, { once: true });
    }
  }
  /* הדמיה ראשונה עם פרטים בנכס היא הליד; הבאות באותו נכס מסומנות is_duplicate */
  var vizLeadSeen = {};
  function vizGenerate(contact) {
    if (!VIZ_SWIPE_GENERATE || !st || st.busy) return;
    if (!vizLeft()) { st.msg = VIZ_LIMIT; st.limit = true; renderStudio(); return; }
    var p = st.p, body = { property_id: p.id };
    if (st.comm) { body.business_type = st.bizLabel; body.name = contact.name; body.phone = contact.phone; body.source = 'swipe'; }
    else body.style = st.key;
    var token = ++vizToken, key = st.key, target = st.target, space = target;
    var styleP = st.comm ? ('biz:' + bizKey(st.bizLabel).slice(4)).slice(0, 40) : key;
    st.busy = true; st.msg = ''; st.limit = false; st.t0 = Date.now(); st.pending = null; st.total = 0;
    renderStudio();
    var stage = $('swTabViz').querySelector('.sw-st-stage');
    if (stage) stage.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    var tick = setInterval(function () { if (token !== vizToken || !st || !st.busy) clearInterval(tick); else renderStudioStage(); }, 1500);
    function done(result, msg) {
      clearInterval(tick);
      shukTrack('viz_generate', { property_id: p.id, space: space, style: styleP, result: result, source: 'swipe' });
      if (token !== vizToken || !st) return;
      st.busy = false;
      if (msg) { st.msg = msg; st.limit = result === 'visitor_rate_limited' || result === 'rate_limited'; }
      renderStudio();
    }
    function merge(rows) {
      var list = vizMap.get(p.id) || [];
      (rows || []).forEach(function (r) {
        if (!r || !r.result_url) return;
        list.push({ target: r.target || '', style: st.comm ? '' : key, biz: st.comm ? st.bizLabel : '', after: r.result_url, before: r.source_image_url || '', base: false, at: new Date().toISOString() });
      });
      vizMap.set(p.id, list);
    }
    fetch(VIZ_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'x-sk-device': deviceId() }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(null, function () { return {}; }).then(function (d) { return { ok: r.ok, d: d || {} }; }); })
      .then(function (x) {
        var d = x.d;
        if (!x.ok || d.error) {
          var code = d.error || 'error';
          var res = { visitor_rate_limited: 'visitor_rate_limited', rate_limited: 'rate_limited', busy: 'busy', not_available: 'not_available', land_not_supported: 'land' }[code] || 'error';
          done(res, d.message || (res === 'visitor_rate_limited' ? VIZ_LIMIT : VIZ_FAIL));
          return;
        }
        /* ליד נוצר רק כשהשרת החזיר lead_id (בקשה עם פרטים) */
        if (d.lead_id) { shukTrack('generate_lead', { form_id: 'visualize', is_duplicate: !!vizLeadSeen[p.id] }); vizLeadSeen[p.id] = 1; }
        merge(d.ready);
        if (!d.job_id) { done('cached'); return; }
        store('sk_viz_gen_' + vizDay(), String(vizUsed() + 1));   // רק בקשה שיצרה עבודה נספרת
        st.pending = (d.pending_targets || []).slice(); st.total = st.pending.length;
        /* ‏viz-speed (1.11.2026): כל שנייה ב-20 השניות הראשונות, ואז כל 3 (קודם 4 קבוע) */
        var deadline = Date.now() + 180000, pollT0 = Date.now();
        (function poll() {
          setTimeout(function () {
            if (token !== vizToken) { clearInterval(tick); return; }   // הגיליון נסגר: העבודה ממשיכה בשרת
            sb.rpc('visualization_job_status', { p_job_id: d.job_id }).then(function (rs) {
              var rows = (rs && rs.data) || [];
              merge(rows.filter(function (r) { return r.item_status === 'done' && !vizFind(p, r.target, key); }));
              st.pending = st.pending.filter(function (t) { return !rows.some(function (r) { return r.target === t && r.item_status !== 'pending' && r.item_status !== 'processing'; }); });
              var js = rows[0] && rows[0].job_status;
              if (js === 'done') { if (vizFind(p, target, key)) done('done'); else done('error', VIZ_FAIL); }
              else if (js === 'failed') done('error', VIZ_FAIL);
              else if (Date.now() > deadline) done('timeout', VIZ_FAIL);
              else poll();
            }, function () { if (Date.now() > deadline) done('timeout', VIZ_FAIL); else poll(); });
          }, Date.now() - pollT0 < 20000 ? 1000 : 3000);
        })();
      }, function () { done('error', VIZ_FAIL); });
  }
  function renderStudioStage() {
    var el = $('swTabViz') && $('swTabViz').querySelector('.sw-st-stage');
    if (el && st) el.innerHTML = studioStage();
  }
  function studioSave() {
    var p = st.p, r = vizFind(p, st.target, st.key);
    if (!r) return;
    if (likes.indexOf(p.id) < 0) { likes.push(p.id); saveLikes(); syncActions(); }
    var map = {};
    try { map = JSON.parse(store('sk_swipe_likes_viz') || '{}') || {}; } catch (e) { map = {}; }
    map[p.id] = { style: st.comm ? bizKey(st.bizLabel) : st.key, result_url: r.after };
    store('sk_swipe_likes_viz', JSON.stringify(map));
    st.saved = true;
    shukTrack('viz_save', { property_id: p.id, style: st.comm ? ('biz:' + bizKey(st.bizLabel).slice(4)).slice(0, 40) : st.key });
    renderStudio();
    toast('נשמר במועדפים');
  }
  function likedViz(id) {
    try { var m = JSON.parse(store('sk_swipe_likes_viz') || '{}') || {}; return m[id] && m[id].result_url; } catch (e) { return ''; }
  }
  var toastT = 0;
  function toast(msg, ms, actLabel, act) {
    var t = $('swToast');
    t.textContent = msg; t.hidden = false;
    if (actLabel) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'sw-toast-act'; b.textContent = actLabel;
      b.addEventListener('click', function () { t.hidden = true; act(); });
      t.appendChild(document.createTextNode(' · ')); t.appendChild(b);
    }
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, ms || 3200);
  }
  $('swSheetBody').addEventListener('click', function (e) {
    var tb = e.target.closest('[data-tab]');
    if (tb) { setTab(tb.dataset.tab, 'tab'); return; }
    if (!st || !e.target.closest('#swTabViz')) return;
    var b;
    if ((b = e.target.closest('[data-viz-invite]'))) {
      // קישור רגיל לדף הנכס - בלי preventDefault
      shukTrack('viz_style_invite_click', { property_id: st.p.id, style: b.dataset.vizInvite, space: st.target, source: 'swipe' });
      if (window.shukBrowseMark) shukBrowseMark('swipe', st.p.id);
      return;
    }
    if ((b = e.target.closest('[data-room]'))) {
      st.target = b.dataset.room; st.msg = ''; st.saved = false;
      // בחדר שאין בו הדמיה בסגנון הנוכחי - הסגנון החדש ביותר שיש לחדר, כדי שתוצג תמונה אמיתית
      if (!st.comm && !vizFind(st.p, st.target, st.key)) {
        var newest = null;
        (vizMap.get(st.p.id) || []).forEach(function (v) { if (v.target === st.target && v.style && (!newest || v.at > newest.at)) newest = v; });
        if (newest) st.key = newest.style;
      }
      renderStudio(); return;
    }
    if ((b = e.target.closest('[data-style]'))) {
      st.key = b.dataset.style; st.msg = ''; st.saved = false; renderStudio();
      shukTrack('viz_style_select', { property_id: st.p.id, style: st.key, space: st.target, source: 'swipe' });
      // השינוי קורה בתמונה למעלה - אם הכותרת מעליה מחוץ למסך, גוללים אליה (מתחת ללשוניות הדביקות)
      var hd = $('swTabViz').querySelector('.sw-st-head'), body_ = $('swSheetBody');
      if (hd && hd.getBoundingClientRect().top < body_.getBoundingClientRect().top + 56) hd.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
      return;
    }
    if ((b = e.target.closest('[data-biz]'))) { st.key = b.dataset.biz; st.bizLabel = b.dataset.bizLabel; st.other = false; st.msg = ''; st.saved = false; renderStudio(); return; }
    // "עסק אחר…" ו-"✨ הדמיה לעסק שלי": שדה ריק (לא העסק של הדוגמה - אחרת הטופס לא מופיע, כי יש לו כבר הדמיה)
    if (e.target.closest('[data-biz-other]') || e.target.closest('[data-biz-focus]')) { studioOwn(); return; }
    // הקשה על "לפני"/"אחרי" מזיזה את הידית לקצה - חלופה לגרירה
    if ((b = e.target.closest('[data-ba-set]'))) {
      var ba = b.closest('.sw-st-stage') && b.closest('.sw-st-stage').querySelector('.sw-ba');
      if (ba && ba._set) { ba._set(b.dataset.baSet === 'before' ? 0 : 100); baHintGone = true; ba.classList.add('is-touched'); }
      return;
    }
    if (e.target.closest('[data-gen]') || e.target.closest('[data-gen-retry]')) {
      st.msg = '';
      if (st.comm) { renderStudio(); var n_ = $('swStName'); if (n_) n_.focus(); return; }
      vizGenerate(); return;
    }
    if (e.target.closest('[data-viz-save]')) studioSave();
  });
  $('swSheetBody').addEventListener('keydown', function (e) {
    if (e.target.getAttribute('role') !== 'tab' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    var next = e.target.dataset.tab === 'info' ? 'viz' : 'info';
    setTab(next, 'tab'); $(next === 'viz' ? 'swTabBtnViz' : 'swTabBtnInfo').focus();
  });
  $('swSheetBody').addEventListener('input', function (e) {
    if (e.target.id === 'swStBiz' && st) { st.bizLabel = e.target.value; st.key = bizKey(e.target.value); }
  });
  $('swSheetBody').addEventListener('submit', function (e) {
    if (e.target.id !== 'swStForm') return;
    e.preventDefault();
    var name = $('swStName').value.trim(), phone = $('swStPhone').value.trim(), err = $('swStErr');
    var miss = !st.bizLabel.trim() ? 'יש לציין איזה עסק תפתחו בנכס' : name.length < 2 ? 'נא להזין שם' : phone.replace(/\D/g, '').length < 9 ? 'נא להזין מספר טלפון תקין'
      : !$('swStConsent').checked ? 'צריך לסמן את האישור כדי לשלוח' : '';
    if (miss) { err.textContent = miss; return; }
    vizGenerate({ name: name, phone: phone });
  });

  var ownBack = false;   // ‏history.back() שלנו - ה-popstate שלו לא סוגר גיליון שנפתח בינתיים
  function closeSheet(fromPop) {
    if ($('swSheet').hidden) return;
    releaseLeadConsent();
    vizToken++;   // הפסקת ה-polling; העבודה עצמה ממשיכה בשרת
    st = null;
    document.body.classList.remove('sw-sheet-open');
    $('swSheet').querySelector('.sw-sheet').classList.remove('is-studio');
    closeDialog($('swSheet'), sheetOpener);
    if (sheetPushed && !fromPop) { sheetPushed = false; ownBack = true; history.back(); }
    sheetPushed = false;
  }
  window.addEventListener('popstate', function () {
    if (ownBack) { ownBack = false; return; }
    if (!$('swSheet').hidden) { sheetPushed = false; closeSheet(true); }
  });

  /* האישור של הטופס הפתוח הוא תיבה אחת. סגירה או פתיחה מחדש מורידות
     כל תיבה שנשארה בפס, כדי שהנכס הבא יתחיל עם תיבה חדשה ולא מסומנת. */
  function releaseLeadConsent() {
    var bar = $('swCtaBar');
    if (bar) {
      var nodes = bar.querySelectorAll('.sw-consent');
      for (var i = nodes.length - 1; i >= 0; i--) nodes[i].remove();
    }
    var sheet = $('swSheet');
    if (sheet) sheet.classList.remove('is-lead');
    formOpen = false;
  }
  function placeConsent(open) {
    var bar = $('swCtaBar'), f = $('leadForm');
    if (!bar || !f) return;
    var box = f.querySelector('.sw-consent') || bar.querySelector('.sw-consent');
    if (!box) return;
    if (open) {
      var stale = bar.querySelectorAll('.sw-consent');
      for (var i = stale.length - 1; i >= 0; i--) if (stale[i] !== box) stale[i].remove();
      if (box.parentNode !== bar) bar.insertBefore(box, $('swCta'));
    } else if (box.parentNode !== f) {
      var err = $('swLErr');
      if (err && err.parentNode === f) f.insertBefore(box, err); else f.appendChild(box);
    }
  }
  function scrollLeadIntoView() {
    var sc = $('swSheetBody'), n = $('swLName');
    if (!sc || !n) return;
    var label = n.closest ? (n.closest('.sw-field') || n) : n;
    var top = label.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
    sc.scrollTop = Math.max(0, top);
  }
  function toggleForm(open) {
    formOpen = open === undefined ? !formOpen : open;
    var f = $('leadForm'), b = $('swBanner');
    if (!f) return;
    f.hidden = !formOpen;
    placeConsent(formOpen);
    $('swSheet').classList.toggle('is-lead', !!formOpen);
    b.setAttribute('aria-expanded', String(formOpen));
    b.querySelector('.sw-bn-caret').textContent = formOpen ? '▴' : '▾';
    syncCta();
  }
  /* מה שמוצג: בטופס פתוח התיבה בפס. אחרת זו שבטופס. לא getElementById כשיש כפילות. */
  function leadConsentInput() {
    var barInput = document.querySelector('#swCtaBar .sw-consent input');
    if (formOpen && barInput) return barInput;
    return document.querySelector('#leadForm .sw-consent input') || barInput;
  }
  function validLead() {
    var name = ($('swLName') || {}).value || '', phone = ($('swLPhone') || {}).value || '';
    var consent = leadConsentInput();
    return { name: name.trim().length >= 2, phone: phone.replace(/\D/g, '').length >= 9, consent: !!(consent && consent.checked) };
  }
  function syncCta() {
    var btn = $('swCta');
    if (!btn || !sheetCard) return;
    var v = validLead();
    var ready = formOpen && v.name && v.phone && v.consent;
    btn.textContent = ready ? 'שליחת הפנייה ←' : sheetCard.label;
  }
  $('swSheetBody').addEventListener('click', function (e) {
    if (e.target.closest('[data-prof]')) { e.stopPropagation(); return; }
    if (e.target.closest('#swBanner')) { toggleForm(); if (formOpen) $('swLName').focus(); return; }
    var q = e.target.closest('[data-q]');
    if (q) {
      var k = q.dataset.q, a = q.dataset.a;
      answers[k] = answers[k] === a ? undefined : a;   // כל שאלה רשות, ולחיצה שנייה מבטלת
      var fs = q.closest('fieldset');
      var fresh = document.createElement('div');
      fresh.innerHTML = sheetCard.p ? qHtml(questionsFor(sheetCard)) : sponQHtml();
      fs.replaceWith(fresh.firstChild);
    }
  });
  $('swSheetBody').addEventListener('keydown', function (e) {
    if (e.target.id === 'swBanner' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleForm(); }
  });
  $('swSheetBody').addEventListener('input', syncCta);
  $('swSheetBody').addEventListener('change', syncCta);
  /* תיבת האישור עוברת אל #swCtaBar כשהטופס פתוח (placeConsent), מחוץ
     לגוף הגיליון. בלי המאזין כאן סימון האישור לא מעדכן את טקסט הכפתור. */
  $('swCtaBar').addEventListener('input', syncCta);
  $('swCtaBar').addEventListener('change', syncCta);
  $('swCta').addEventListener('click', function () {
    if (sent) return;
    var v = validLead();
    if (!formOpen) toggleForm(true);
    var miss = !v.name ? 'swLName' : !v.phone ? 'swLPhone' : !v.consent ? 'swLConsent' : null;
    if (miss) {
      var el = miss === 'swLConsent' ? (leadConsentInput() || $(miss)) : $(miss);
      el.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      el.focus({ preventScroll: true });
      if (formOpen && document.activeElement === el && (miss !== 'swLName' || $('swLName').value)) {
        $('swLErr').textContent = miss === 'swLPhone' ? 'נא להזין מספר טלפון תקין' : miss === 'swLConsent' ? 'צריך לסמן את האישור כדי לשלוח' : 'נא להזין שם';
      }
      return;
    }
    submitLead();
  });
  function answerLine() {
    var c = sheetCard, qs = questionsFor(c) || [];
    var map = { 'מתי מתכננים לקנות?': 'תזמון', 'יש אישור עקרוני למשכנתא?': 'אישור עקרוני', 'מתי להיכנס?': 'כניסה', 'לאיזה שימוש?': 'שימוש', 'גודל נדרש': 'גודל' };
    return qs.map(function (q, i) { return answers[i] ? (map[q[0]] || q[0]) + ': ' + answers[i] : ''; }).filter(Boolean).join(' · ');
  }
  function post(url, body) {
    /* העטיפה ב-visit-attr.js מדביקה את אותו אובייקט לכל כתובת ברשימה.
       כאן גם במפורש: ליד והתראה נושאים visit_attr גם אם העטיפה לא תפסה
       את הקריאה. בלי הסקריפט השליחה נמשכת. */
    try {
      if (body && window.ShukVisitAttr && typeof window.ShukVisitAttr.stamp === 'function') body = window.ShukVisitAttr.stamp(body);
    } catch (e) { /* ייחוס לא שובר שליחה */ }
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.error) { var er = new Error(d.error || 'error'); er.code = d.error; er.limit = d.limit; throw er; }
        return d;
      }); });
  }
  /* קוד שגיאה מהשרת → הודעה בעברית (אותן הודעות של home.js). בלי קוד - בעיית חיבור */
  function errText(e, fallback) {
    var code = e && e.code;
    var m = {
      too_many_searches: 'הגעתם למקסימום החיפושים השמורים (' + ((e && e.limit) || 5) + '). אפשר להפסיק חיפוש קיים מהקישור שבהתראה.',
      no_criteria: 'הוסיפו לפחות תנאי אחד - אזור, סוג נכס, חדרים או תקציב',
      invalid_phone: 'נא להזין מספר טלפון תקין',
      invalid_email: 'נא להזין כתובת אימייל תקינה',
      invalid_name: 'נא להזין שם מלא'
    };
    return (code && m[code]) || fallback;
  }
  var SOURCE_LINE = 'מקור: גלישה בהחלקה';
  function submitLead() {
    var c = sheetCard, btn = $('swCta');
    btn.disabled = true; btn.textContent = 'שולחים…'; $('swLErr').textContent = '';
    var name = $('swLName').value.trim(), phone = $('swLPhone').value.trim();
    var req;
    if (c.p) {
      var line = answerLine();
      var msg = (($('swLMsg') || {}).value || '').trim();
      // מקור הליד ב-CRM: ‏swipe (‏KNOWN_SOURCES ב-lead-routing.ts). השורה האחרונה בהודעה אומרת לסוכן/ת מאיפה הגיע
      var src = c.source === 'photo_request' ? 'photo_request' : 'swipe';
      req = post(INQUIRY_URL, { property_id: c.p.id, name: name, phone: phone, message: (msg ? msg + '\n' : '') + (line ? line + '\n' : '') + SOURCE_LINE + (fairLive(c.p) ? ' · ביריד הבתים הפתוחים' : ''), source: src })
        .then(function (d) { shukTrack('generate_lead', { form_id: src === 'photo_request' ? 'photo_request' : 'swipe_up', item_name: c.p.title || '', value: Number(c.p.price) || 0, currency: 'ILS', is_duplicate: !!(d && d.duplicate) }); });
    } else if (c.sponsor.kind === 'pro') {
      // משכנתאות - לצינור הקיים (‏mortgage-lead-intake), כמו הטופס בדף הבית
      req = c.sponsor.mortgage
        ? post(SUPABASE_URL + '/functions/v1/mortgage-lead-intake', { full_name: name, phone: phone, owns_property: false })
            .then(function (d) { shukTrack('generate_lead', { form_id: 'mortgage', is_duplicate: !!(d && d.duplicate) }); })
        : Promise.reject(new Error('no_pipeline'));
    } else {
      var interest = answers.interest || '';
      var body = { full_name: name, phone: phone, agency_slug: c.sponsor.slug, consent_agent_contact: true, lead_only: true,
        free_text: 'עניין: ' + (interest || '-') + ' · כניסה: ' + (answers.entry || '-') + '\n' + SOURCE_LINE, source: 'swipe_sponsored',
        /* ‏saved-search-intake דוחה חיפוש בלי קריטריון - העיר של השוק, בלי חדרים ובלי מחיר */
        cities: [mainCity] };
      if (interest === 'קנייה') body.deal_type = 'sale';
      if (interest === 'השכרה') body.deal_type = 'rent';
      req = post(SAVED_SEARCH_URL, body).then(function (d) { shukTrack('generate_lead', { form_id: 'swipe_sponsored', is_duplicate: !!(d && d.duplicate) }); });
    }
    req.then(function () {
      sent = true;
      $('leadForm').hidden = true; $('swLDone').hidden = false;
      $('swCtaBar').hidden = true;
    }, function (e) {
      $('swLErr').textContent = errText(e, 'השליחה לא הצליחה. בדקו את החיבור ונסו שוב.');
      btn.disabled = false; syncCta();
    }).then(function () { btn.disabled = false; });
  }
  function submitAlert(form) {
    var name = form.name.value.trim(), contact = form.contact.value.trim(), err = form.querySelector('.sw-ferr');
    var isMail = /@/.test(contact);
    // "כל הנכסים": החיפוש השמור צריך עסקה אחת - שואלים במקום להניח מכירה
    var adeal = form.adeal ? (form.querySelector('input[name=adeal]:checked') || {}).value : '';
    if (form.adeal && !adeal) { err.textContent = 'בחרו אם מחפשים לקנות או לשכור'; form.querySelector('input[name=adeal]').focus(); return; }
    if (name.length < 2) { err.textContent = 'נא להזין שם'; form.name.focus(); return; }
    if (isMail ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) : contact.replace(/\D/g, '').length < 9) { err.textContent = 'נא להזין טלפון או אימייל תקינים'; form.contact.focus(); return; }
    if (!form.consent.checked) { err.textContent = 'צריך לסמן את האישור כדי לשלוח'; form.consent.focus(); return; }
    err.textContent = '';
    var f = filter;
    var body = { full_name: name, consent_agent_contact: false, source: 'swipe_end',
      deal_type: adeal || (f.deal === 'rent' ? 'rent' : 'sale'), category: f.deal === 'commercial' ? 'commercial' : 'residential',
      contact_channel: isMail ? 'email' : 'whatsapp' };
    if (isMail) body.email = contact; else body.phone = contact;
    if (f.budget) body.max_price = f.budget;
    if (f.priceMin) body.min_price = f.priceMin;
    if (f.rooms) body.min_rooms = f.rooms;
    body.cities = f.area === 'main' ? [mainCity] : f.area.indexOf('city:') === 0 ? [f.area.slice(5)]
      : (market && market.places ? market.places.slice(0, 10) : [mainCity]);
    var btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    post(SAVED_SEARCH_URL, body).then(function (d) {
      shukTrack('generate_lead', { form_id: 'swipe_end_alert', is_duplicate: !!(d && d.duplicate) });
      store('sk_swipe_alert_sent', '1');
      try { var sg = JSON.parse(store('sk_swipe_alert_sigs') || '[]') || []; if (sg.indexOf(alertSig()) < 0) sg.push(alertSig()); store('sk_swipe_alert_sigs', JSON.stringify(sg.slice(-20))); } catch (e) {}
      form.hidden = true;
      form.parentNode.querySelector('.sw-done').hidden = false;
    }, function (e) { err.textContent = errText(e, 'השליחה לא הצליחה. בדקו את החיבור ונסו שוב.'); btn.disabled = false; });
  }
  function shareLikes() {
    var urls = likedProps().map(shortUrl);
    var text = 'הנכסים ששמרתי בשוק נדל״ן:\n' + urls.join('\n');
    shukTrack('swipe_share', { method: navigator.share ? 'native' : 'whatsapp', count: likes.length });
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    var a = document.createElement('a');
    a.href = 'https://wa.me/?text=' + encodeURIComponent(text);
    a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('data-share', '');
    document.body.appendChild(a); a.click(); a.remove();
  }
  $('swLikes').addEventListener('click', function () {
    setView('likes');
  });

  /* ---------- הגיליון התחתון (סבב 4, PART 1 §9 + PART 2 §6) ----------
     רכיב אחד לכל ההכוונה בהחלקה, כמו באפליקציות היכרויות: עולה מלמטה, לא
     מסתיר את התמונה ואת המחיר, **אחד בכל פעם** (תור), ונסגר ב-×, בלחיצה על
     הרקע, ב-Escape או בהחלקה למטה. לא נפתח כשההדרכה, גיליון הפרטים או הסינון
     פתוחים - נכנס לתור ועולה 600ms אחרי שהם נסגרים. אף כפתור לא שולח דבר
     בעצמו. אירועים: swipe_nudge_view / swipe_nudge_click / swipe_nudge_dismiss. */
  var sessionLikes = 0, lastLiked = null;
  function sessGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sessSet(k) { try { sessionStorage.setItem(k, '1'); } catch (e) {} }
  // ‏D3 מקום 2 (תומר 29.10 00:52): גבריאלה בגזירה בקצה השמאלי של הגיליון אחרי "אהבתי"
  var GAB_ART = '<span class="sw-bs-fig" aria-hidden="true"><img src="/assets/gabriela-cutout-400.webp" alt="" width="400" height="695" decoding="async" onerror="this.parentNode.style.visibility=\'hidden\'"></span>';
  var BELL_ART = '<svg class="sw-bs-svg" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#0e2a6b"/><path d="M22 38c2-2 3-5 3-10a7 7 0 0 1 14 0c0 5 1 8 3 10z" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><path d="M29 42a3 3 0 0 0 6 0" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="41" cy="22" r="4" fill="#c9a227"/></svg>';
  var HAND_ART = '<svg class="sw-bs-svg" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#0e2a6b"/><g transform="translate(16 14) scale(1.35)" fill="none" stroke="#e5c76a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11v-1a2 2 0 0 0-4 0"/><path d="M14 10V9a2 2 0 0 0-4 0v1"/><path d="M10 9.5V4a2 2 0 0 0-4 0v10"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></g></svg>';
  /* ‏viz: איור טהור (בלי <img>) - אף פעם לא אייקון של תמונה שבורה */
  var VIZ_ART = '<svg class="sw-bs-viz" viewBox="0 0 168 96" aria-hidden="true"><rect width="168" height="96" rx="14" fill="#e9edf5"/>' +
    '<rect x="0" y="0" width="84" height="96" rx="14" fill="#f3e7d3"/><rect x="70" y="0" width="14" height="96" fill="#f3e7d3"/>' +
    '<rect x="14" y="54" width="46" height="18" rx="5" fill="#c08a5b"/><rect x="18" y="44" width="16" height="12" rx="4" fill="#e5c76a"/><rect x="40" y="44" width="16" height="12" rx="4" fill="#e5c76a"/>' +
    '<rect x="20" y="16" width="22" height="18" rx="2" fill="#fff" stroke="#c08a5b" stroke-width="2"/><circle cx="62" cy="24" r="6" fill="#7aa36b"/>' +
    '<rect x="100" y="20" width="26" height="22" rx="2" fill="#fff" stroke="#b9c1d1" stroke-width="2"/><line x1="84" y1="78" x2="168" y2="78" stroke="#c9cfdb" stroke-width="2"/>' +
    '<rect x="83" y="0" width="3" height="96" fill="#fff"/><circle cx="84.5" cy="48" r="13" fill="#fff" stroke="#0e2a6b" stroke-width="1.5"/>' +
    '<text x="84.5" y="53" text-anchor="middle" font-size="13" font-weight="800" fill="#0e2a6b" font-family="Heebo,sans-serif">‹ ›</text></svg>';
  function helpBody() {
    var c = cur(), multi = !!(c && c.p && slides(c.p).length > 1);
    var rows = [['→', 'ימינה', 'שמירה במועדפים'], ['←', 'שמאלה', 'דילוג לנכס הבא'], ['↑', 'למעלה', 'פרטים, ✨ הדמיה ויצירת קשר']];
    if (multi) rows.push(['👆', 'הקשה בצדי התמונה', 'מעבר בין התמונות']);
    /* ‏Variant C בטלפון (הנוסח ממתין לגבריאלה). כיוון ההקשה כמו היום - שמאל לתמונה הבאה (תומר 29.10 01:49) */
    if (phoneC()) {
      rows = [['→', 'ימינה', 'שמירה במועדפים'], ['←', 'שמאלה', 'דילוג לנכס הבא'], ['↑', 'למעלה', 'פרטים ויצירת קשר']];
      if (multi) rows.push(['👆', 'הקשה בצדי התמונה', 'שמאל: התמונה הבאה, ימין: הקודמת']);
      rows.push(['↶', 'ביטול', 'חזרה לנכס הקודם'], ['‹ ›', 'ידית ההשוואה', 'בנכסים עם ✨ הדמיה, גוררים כדי להשוות']);
    }
    return '<ul class="sw-bs-help">' + rows.map(function (r) {
      return '<li><span class="sw-bs-ic" aria-hidden="true">' + r[0] + '</span><span><b>' + esc(r[1]) + '</b> · ' + esc(r[2]) + '</span></li>';
    }).join('') + '</ul>' + (isDesktop() ? '<p class="sw-bs-keys">במקלדת: → שמירה · ← דילוג · ↑ פרטים · רווח תמונה</p>' : '');
  }
  function resetSeen() {
    var n = seenCount();
    shukTrack('swipe_reset_seen', { seen_n: n });
    seen.items = {}; seenDirty = {}; seenWipe = true; seenFlush();
    buildDeck();
    toast('מתחילים מההתחלה');
  }
  /* "התחלה מחדש" בתחתית גיליון הסינון - רק כשיש מה לאפס */
  function syncResetSeen() { var b = $('swFResetSeen'); if (b) b.hidden = !seenCount(); }
  if ($('swFResetSeen')) $('swFResetSeen').addEventListener('click', function () { closeFilter(); setTimeout(function () { bsOpen('reset'); }, 250); });
  /* ‏R8 B.5: שורת "ממשיכים מאיפה שעצרתם" - פעם אחת בביקור למי שחוזר/ת, אחרי שהחפיסה מוצגת
     והסינון סגור (לא מעל הגיליון שנפתח מעצמו). אין מה להמשיך - בלי הודעה, והחפיסה כבר
     נפתחת על "ראיתם את כל הנכסים" */
  var resumePending = visit.r && !sessGet('sk_swipe_resume_shown');
  function maybeResume() {
    if (!resumePending || !$('swFilter').hidden || view !== 'deck' || !deck.length) return;
    resumePending = false; sessSet('sk_swipe_resume_shown');
    var n = { new_n: 0, drop_n: 0, unseen_n: 0, seen_n: 0 };
    deck.forEach(function (c) { if (c.slot === 'property' && c.ss) n[(c.ss === 'unseen' ? 'unseen' : c.ss) + '_n']++; });
    shukTrack('swipe_resume', n);
    if (!(n.new_n + n.drop_n + n.unseen_n)) return;
    toast(n.new_n >= 2 ? 'ממשיכים מאיפה שעצרתם · ' + n.new_n + ' נכסים חדשים מאז הביקור הקודם'
      : n.new_n === 1 ? 'ממשיכים מאיפה שעצרתם · נכס חדש אחד מאז הביקור הקודם' : 'ממשיכים מאיפה שעצרתם', 4000);
  }
  /* הסרה מ"המועדפים" אחרי אישור, עם "ביטול" בהודעה למשך 5 שניות (P0-9) */
  function unlike(id) {
    var at = likes.indexOf(id);
    if (at < 0) return;
    likes.splice(at, 1); saveLikes(); syncActions();
    toast('הוסר מהמועדפים', 5000, 'ביטול', function () {
      if (likes.indexOf(id) < 0) { likes.splice(Math.min(at, likes.length), 0, id); saveLikes(); syncActions(); }
    });
  }
  /* ---------- ההרשמה ליריד (§4.3) ו"חושבים למכור?" (§5) - שתיהן בגיליון התחתון ---------- */
  function openFairSignup(via) {
    if (!window.FairSignup) { location.href = '/open-house#fairSignup'; return; }
    shukTrack('fair_signup_open', { via: via });
    bsOpen('fair_signup');
  }
  var SELLER_URL = SUPABASE_URL + '/functions/v1/owner-lead-intake';
  var SELLER_CONSENT = 'מאשרים שיועץ נדל״ן מטעם שוק הנדל״ן יחזור אליי בטלפון, בוואטסאפ או ב-SMS בעניין הנכס.';
  var SELLER_TYPES = ['דירה', 'בית פרטי / קוטג׳', 'דירת גן', 'פנטהאוז', 'מגרש', 'מסחרי'];
  var SELLER_WHEN = ['מיידי', 'בחצי שנה הקרובה', 'רק בודקים'];
  var sellerSent = false;
  function openSeller() { sellerSent = false; bsOpen('seller'); }
  function sellerHtml() {
    var places = (market && market.places) || [mainCity];
    var city = filter.area.indexOf('city:') === 0 ? filter.area.slice(5) : mainCity;
    var ch = function (q, v, on) { return '<button type="button" class="sw-chip" data-sq="' + q + '" data-v="' + esc(v) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(v) + '</button>'; };
    var rent = filter.deal === 'rent';
    // ‏D3 מקום 3: גזירה בפינת התיבה, לא עיגול
    return '<div class="sw-seller-sheet"><p class="sw-seller-gab"><img src="/assets/gabriela-cutout-400.webp" alt="" width="400" height="695" decoding="async" onerror="this.style.visibility=\'hidden\'">' +
      '<span>גבריאלה: כמה פרטים קצרים, ואעביר אותם ליועץ נדל״ן אחד מהאזור.</span></p>' +
      '<form class="sw-sform" id="swSellerForm" novalidate>' +
      '<fieldset><legend>מה תרצו לעשות?</legend><div class="sw-chips">' + ch('deal', 'למכור', !rent) + ch('deal', 'להשכיר', rent) + '</div></fieldset>' +
      '<fieldset><legend>סוג הנכס</legend><div class="sw-chips">' + SELLER_TYPES.map(function (t, i) { return ch('type', t, i === 0); }).join('') + '</div></fieldset>' +
      '<fieldset><legend>איפה הנכס?</legend><div class="sw-sel2"><label class="sw-field"><span>יישוב</span><select id="swSCity">' +
        places.map(function (c) { return '<option' + (c === city ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
        '<label class="sw-field"><span>שכונה (לא חובה)</span><select id="swSHood"><option value="">בלי שכונה</option></select></label></div><p class="sw-ferr" data-serr="city" role="alert"></p></fieldset>' +
      '<fieldset id="swSRooms"><legend>חדרים</legend><div class="sw-chips">' + ['2', '3', '4', '5', '6+'].map(function (r) { return ch('rooms', r, false); }).join('') + '</div></fieldset>' +
      '<fieldset><legend>מתי?</legend><div class="sw-chips">' + SELLER_WHEN.map(function (w) { return ch('timing', w, false); }).join('') + '</div></fieldset>' +
      '<label class="sw-field"><span>שם מלא</span><input id="swSName" autocomplete="name" required></label><p class="sw-ferr" data-serr="name" role="alert"></p>' +
      '<label class="sw-field"><span>טלפון</span><input id="swSPhone" type="tel" inputmode="tel" autocomplete="tel" required></label><p class="sw-ferr" data-serr="phone" role="alert"></p>' +
      '<p class="sw-consent"><input type="checkbox" id="swSConsent"><label for="swSConsent">' + esc(SELLER_CONSENT) + '</label></p><p class="sw-ferr" data-serr="consent" role="alert"></p>' +
      '<p class="sw-snote">הפרטים עוברים ליועץ נדל״ן אחד מהאזור, ולא מתפרסמים באתר.</p>' +
      '<p class="sw-ferr" data-serr="send" role="alert"></p>' +
      '<div class="sw-sbar"><button type="submit" class="sw-gold sw-wide" id="swSGo">שליחה ליועץ נדל״ן</button></div></form>' +
      '<div class="sw-sdone" hidden role="status"><p>תודה! הפרטים יועברו ליועץ נדל״ן מהאזור.</p><button type="button" class="sw-navy sw-wide" data-sback>חזרה להחלקה</button></div></div>';
  }
  function bindSeller() {
    var box = $('swBsBody'), form = $('swSellerForm'), stepped = {};
    $('swBs').classList.add('is-tall', 'is-form');
    var hoods = function () {
      var sel = $('swSHood'), city = $('swSCity').value;
      sel.innerHTML = '<option value="">בלי שכונה</option>';
      if (!sb) return;
      sb.from('neighborhoods').select('id, name').eq('city', city).eq('is_planned', false).order('name').limit(200).then(function (r) {
        if ($('swSCity').value !== city) return;
        sel.innerHTML = '<option value="">בלי שכונה</option>' + ((r && r.data) || []).map(function (n_) { return '<option value="' + esc(n_.id) + '">' + esc(n_.name) + '</option>'; }).join('');
      }, function () {});
    };
    var syncRooms = function () {
      var t = box.querySelector('[data-sq="type"][aria-pressed="true"]');
      $('swSRooms').hidden = !!(t && (t.dataset.v === 'מגרש' || t.dataset.v === 'מסחרי'));
    };
    var step = function (q) { if (!stepped[q]) { stepped[q] = 1; shukTrack('seller_sheet_step', { q: q }); } };
    hoods();
    $('swSCity').addEventListener('change', function () { step('area'); hoods(); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sq]');
      if (b) {
        step(b.dataset.sq);
        b.parentNode.querySelectorAll('[data-sq]').forEach(function (x) { if (x !== b) x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', b.dataset.sq === 'deal' || b.dataset.sq === 'type' ? 'true' : String(b.getAttribute('aria-pressed') !== 'true'));
        if (b.dataset.sq === 'type') syncRooms();
        return;
      }
      if (e.target.closest('[data-sback]')) bsClose();
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = function (k, m) { box.querySelector('[data-serr="' + k + '"]').textContent = m || ''; };
      ['city', 'name', 'phone', 'consent', 'send'].forEach(function (k) { err(k, ''); });
      var city = $('swSCity').value, name = $('swSName').value.trim(), phone = $('swSPhone').value.replace(/\D/g, '');
      if (phone.indexOf('972') === 0) phone = '0' + phone.slice(3);
      var first = null;
      if (!city) { err('city', 'נא לבחור יישוב'); first = first || $('swSCity'); }
      if (name.length < 2) { err('name', 'נא להזין שם מלא'); first = first || $('swSName'); }
      if (!/^0?5\d{8}$/.test(phone)) { err('phone', 'נא להזין מספר טלפון תקין'); first = first || $('swSPhone'); }
      if (!$('swSConsent').checked) { err('consent', 'כדי לשלוח צריך לאשר שיועץ נדל״ן מהאזור יוכל לפנות אליכם'); first = first || $('swSConsent'); }
      if (first) { first.focus(); return; }
      var pick = function (q) { var x = box.querySelector('[data-sq="' + q + '"][aria-pressed="true"]'); return x ? x.dataset.v : ''; };
      var type = pick('type') || 'דירה', when = pick('timing'), rooms = $('swSRooms').hidden ? '' : pick('rooms');
      var body = { city: city, neighborhood_id: $('swSHood').value || null, property_type: type === 'מסחרי' ? 'מסחרי' : 'דירה', property_subtype: type,
        deal_type: pick('deal') === 'להשכיר' ? 'rent' : 'sale', rooms: rooms || null, name: name, phone: phone,
        note: (when ? 'תזמון: ' + when + ' · ' : '') + 'מקור: גלישה בהחלקה (חושבים למכור)',
        consent_contact: true, consent_text: SELLER_CONSENT, consent_version: 'seller-v1', source: 'swipe_seller' };
      var btn = $('swSGo'); btn.disabled = true;
      post(SELLER_URL, body).then(function (d) {
        sellerSent = true;
        store('sk_seller_sent', String(Date.now()));
        shukTrack('generate_lead', { form_id: 'swipe_seller', is_duplicate: !!(d && d.duplicate) });
        form.hidden = true; box.querySelector('.sw-sdone').hidden = false;
        box.querySelector('[data-sback]').focus();
      }, function () { err('send', 'השליחה נכשלה - בדקו חיבור לאינטרנט ונסו שוב'); }).then(function () { btn.disabled = false; });
    });
  }
  /* ---------- גיליון הכתבה (§6.3) - באותה מעטפת של גיליון הנכס ---------- */
  function openArticle(c, via) {
    var a = c.article;
    shukTrack('article_card_open', { article_id: String(a.id), via: via });
    if (!$('swTour').hidden) endTour(false);
    sheetCard = c; sheetOpener = document.activeElement; st = null;
    var out = [], n_ = 0;
    String(a.body || '').split('\n').map(function (t) { return t.trim(); }).filter(Boolean).some(function (t) {
      if (/:$/.test(t)) { out.push('<h3 class="sw-art-h">' + esc(t) + '</h3>'); return false; }
      out.push('<p>' + esc(t) + '</p>');
      return ++n_ >= 5;
    });
    $('swSheetBody').innerHTML = '<div class="sw-artsheet"><p class="sw-art-head" id="swSheetTitle">' + esc('מגזין שוק נדל״ן · ' + catLabel(a.category)) + '</p>' +
      '<div class="sw-art-cover">' + artCover(a, 'sw-art-cimg') + '</div>' +
      '<h2 class="sw-art-stitle">' + esc(a.title) + '</h2>' + (a.subtitle ? '<p class="sw-art-ssub">' + esc(a.subtitle) + '</p>' : '') +
      '<p class="sw-art-meta">' + esc(readTime(a)) + '</p><div class="sw-art-body">' + out.join('') + '</div>' +
      '<p class="sw-art-more"><a href="/article?slug=' + encodeURIComponent(a.slug || a.id) + '" data-art-full>להמשך קריאה ←</a></p>' +
      '<button type="button" class="sw-navy sw-wide" data-art-back>חזרה להחלקה</button></div>';
    $('swCtaBar').hidden = true;
    $('swSheet').querySelector('.sw-sheet').classList.remove('is-studio');
    document.body.classList.add('sw-sheet-open');
    openDialog($('swSheet'));
    try { history.pushState({ swSheet: 1 }, ''); sheetPushed = true; } catch (e) { sheetPushed = false; }
  }
  $('swSheetBody').addEventListener('click', function (e) {
    if (e.target.closest('[data-art-back]')) { closeSheet(); return; }
    if (e.target.closest('[data-art-full]') && sheetCard && sheetCard.article) shukTrack('article_sheet_full_click', { article_id: String(sheetCard.article.id) });
  });
  var BS = {
    // ‏Variant C: בטלפון המונה עבר מהשורה שמעל ההחלקה לכותרת המיון, ומחושב בפתיחה
    sort: { art: '', title: function () { return phoneC() ? 'מיון · ' + countLabel(shownCount()) : 'מיון'; }, sub: '', body: function () {
      return '<div class="sw-chips sw-sort-chips" role="radiogroup" aria-label="מיון">' + SORTS.map(function (x) {
        return '<button type="button" class="sw-chip" role="radio" aria-checked="' + (x[0] === sortKey) + '" aria-pressed="' + (x[0] === sortKey) + '" data-sort="' + x[0] + '">' + esc(x[1]) + '</button>';
      }).join('') + '</div>';
    }, btns: [] },
    unlike: { art: '', title: 'להסיר את הנכס מהמועדפים?', sub: '', btns: [['remove', 'sw-red', 'הסרה'], ['cancel', 'sw-white', 'ביטול']] },
    // "שמירה" ו"המועדפים" (גבריאלה 02:36; תומר 29.10: גם במחשב). הנוסח המדויק ממתין לגבריאלה
    like1: { art: GAB_ART + '<span class="sw-bs-heart" aria-hidden="true">♥</span>', title: '♥ נשמר במועדפים', sub: 'כל הנכסים ששמרתם מחכים במועדפים, לצפייה ולשיתוף',
      btns: [['list', 'sw-navy', 'למועדפים'], ['share', 'sw-white', 'שיתוף']] },
    like3: { art: GAB_ART, title: 'שמרתם 3 נכסים 👏', sub: 'רוצים לתאם ביקור או לשתף את המועדפים?',
      btns: [['visit', 'sw-navy', 'תיאום ביקור'], ['share', 'sw-white', 'שיתוף המועדפים']] },
    like6: { art: GAB_ART, title: 'כבר 6 נכסים במועדפים 🎯', sub: 'אפשר לשלוח אותם לגבריאלה לתיאום',
      btns: [['gab_list', 'sw-navy', 'שליחת המועדפים לגבריאלה'], ['later', 'sw-link', 'אחר כך']] },
    alert: { art: BELL_ART, title: 'רוצים שנעדכן כשנכס כזה ייכנס?', sub: 'נשמור את החיפוש ונשלח רק נכסים חדשים שמתאימים לו.',
      body: function () { return alertBlock('bs'); }, btns: [['later', 'sw-link', 'לא עכשיו']] },
    /* אחרי הלייק השלישי בביקור: אותו טופס התראה כמו ב-alert, עם הנוסח של מי ששמר/ה שלושה נכסים.
       מי ששמר/ה שלושה הראה/תה כוונה. נמדד ב-swipe_nudge_view/click עם kind=alert3, והליד כמו תמיד
       generate_lead swipe_end_alert. תיאום ביקור ושיתוף נשארים ככפתורים כמו ב-like3, ונמדדים ב-swipe_nudge_click עם kind=alert3 מול kind=like3 */
    alert3: { art: BELL_ART, title: 'שמרתם 3 נכסים 👏', sub: 'רוצים שנעדכן כשנכס כזה ייכנס? נשמור את החיפוש ונשלח רק נכסים חדשים שמתאימים לו.',
      body: function () { return alertBlock('bs'); },
      btns: [['visit', 'sw-navy', 'תיאום ביקור'], ['share', 'sw-white', 'שיתוף המועדפים'], ['later', 'sw-link', 'לא עכשיו']] },
    tour_end: { art: HAND_ART, title: 'מוכנים? בואו נתחיל', sub: 'ימינה שומרים, שמאלה מדלגים, ולמעלה כל הפרטים. ✨ בנכסים עם הדמיה, התמונה האחרונה מראה איך הנכס יכול להיראות.',
      btns: [['start', 'sw-navy', 'התחלת החלקה'], ['gabriela', 'sw-link', 'שאלו את גבריאלה']], onClose: tourEndClose },
    help: { art: '', title: 'איך מחליקים', sub: '', body: helpBody,
      btns: [['tour', 'sw-navy', 'הצגת ההדרכה מחדש'], ['reset', 'sw-white', 'התחלה מחדש'], ['gabriela', 'sw-link', 'שאלו את גבריאלה']] },
    // ‏R8: איפוס סימון הנכסים שכבר נראו - "אהבתי" לא נוגעים בו
    reset: { art: '', title: 'להתחיל את ההחלקה מההתחלה?', sub: 'הנכסים ששמרתם נשארים שמורים. רק סימון הנכסים שכבר ראיתם יתאפס.',
      btns: [['reset_ok', 'sw-navy', 'התחלה מחדש'], ['later', 'sw-link', 'ביטול']] },
    fair_signup: { art: '', title: 'דירה חדשה נכנסה ליריד? תדעו ראשונים.', sub: '', btns: [],
      body: function () {
        return window.FairSignup ? FairSignup.html({ where: 'swipe', places: (market && market.places) || [mainCity], deal: filter.deal === 'rent' ? 'rent' : 'sale',
          city: filter.area.indexOf('city:') === 0 ? filter.area.slice(5) : mainCity, noTitle: true }) : '';
      },
      onOpen: function () { $('swBs').classList.add('is-tall', 'is-form'); FairSignup.bind($('swBsBody'), { where: 'swipe', onBack: function () { bsClose(); } }); } },
    seller: { art: '', title: 'ספרו לנו על הנכס', sub: '', btns: [], body: sellerHtml, onOpen: bindSeller,
      onClose: function () { shukTrack('seller_sheet_close', { sent: sellerSent ? 1 : 0 }); } },
    // ‏Variant C: "יצירת קשר" במסילה, כשיש מספר - וואטסאפ או חיוג
    contact: { art: '', title: 'איך נוח לכם?', sub: '', btns: [], body: function () {
      var c = cur(), pid = c && c.p && c.p.id ? ' data-property-id="' + esc(c.p.id) + '"' : '';
      return '<div class="sw-bs-row">' +
        '<button type="button" class="sw-gold sw-bs-lead" data-bs-lead>השארת פרטים</button>' +
        '<a class="sw-wa-btn" href="' + esc($('swWa').href) + '" target="_blank" rel="noopener" data-contact="wa"' + pid + fairSheetAttr('whatsapp') + '>וואטסאפ</a>' +
        '<a class="sw-white" href="' + esc($('swCall').href) + '" data-contact="call"' + pid + fairSheetAttr('call') + '>חיוג</a></div>';
    } },
    // §5b: חמש העצות של הקהל, ההסתייגות, והפנייה ליועץ הנדל״ן של הנכס
    advice: { art: '', title: 'קבלו עצה ממומחה', sub: '', btns: [], body: function (c) {
      var ad = ADVICE[(c && c.aud) || 'sale'];
      return '<p class="sw-adv-sh-aud">' + esc(ad.aud) + '</p><ol class="sw-adv-list">' + ad.tips.map(function (t, i) {
        return '<li' + (c && c.tip === i ? ' class="is-cur"' : '') + '><span class="sw-adv-num" aria-hidden="true">' + (i + 1) + '</span><div><h3>' + esc(t[1]) + '</h3><p>' + esc(t[2]) + '</p></div></li>';
      }).join('') + '</ol><p class="sw-adv-ask">יש שאלה על נכס מסוים? אפשר לפנות ליועץ הנדל״ן שמטפל בו, דרך דף הנכס.</p>' +
        '<p class="sw-adv-disc">מידע כללי בלבד, ואינו מחליף ייעוץ משפטי, מיסויי או מקצועי.</p>';
    } },
    viz: { art: VIZ_ART, title: 'ככה זה יכול להיראות', sub: 'גררו את הידית שבאמצע כדי להשוות בין הצילום האמיתי להדמיית AI של הנכס.',
      btns: [['viz_ok', 'sw-navy', 'הבנתי, בואו נשווה'], ['studio', 'sw-white', '✨ צרו הדמיה בסגנון אחר']] }
  };
  var bsQueue = [], bsKind = '', bsOpener = null, bsT = 0, bsCtx = null;
  function bsBlocked() { return !$('swTour').hidden || !$('swSheet').hidden || !$('swFilter').hidden; }
  function bsOpen(kind, ctx, force) {
    if (bsKind === kind || bsQueue.some(function (q) { return q.kind === kind; })) return;
    if (bsKind || (!force && bsBlocked())) { bsQueue.push({ kind: kind, ctx: ctx }); return; }
    var d = BS[kind], wrap = $('swBsWrap');
    if (!d) return;
    bsKind = kind; bsCtx = ctx || null;
    bsOpener = document.activeElement;
    $('swBs').className = 'sw-bs is-' + kind;
    $('swBsArt').innerHTML = d.art || '';
    $('swBsArt').hidden = !d.art;
    var title_ = typeof d.title === 'function' ? d.title(ctx) : d.title;
    $('swBsTitle').textContent = title_;
    // ‏♥ בכותרת (‏like1) בירוק של המועדפים - אותו טקסט, רק הסימן עטוף (‏.fav-ico)
    if (/^♥ /.test(title_)) $('swBsTitle').innerHTML = '<span class="fav-ico" aria-hidden="true">♥</span> ' + esc(title_.slice(2));
    var sub_ = (ctx && ctx.sub) || d.sub || '';
    $('swBsSub').textContent = sub_;
    $('swBsSub').hidden = !sub_;
    $('swBsBody').innerHTML = d.body ? d.body(ctx) : '';
    resetScroll($('swBs'));
    $('swBsBtns').innerHTML = d.btns.map(function (b) {
      return '<button type="button" class="' + b[1] + ' sw-bs-btn" data-bs-cta="' + b[0] + '">' + esc(b[2]) + '</button>';
    }).join('');
    wrap.hidden = false;
    document.body.classList.add('sw-locked');
    openStack.push(wrap);
    if (d.onOpen) d.onOpen(ctx);
    $('swBs').style.transform = '';
    var first = $('swBsBtns').querySelector('button');
    setTimeout(function () { if (first) first.focus({ preventScroll: true }); }, 40);
    shukTrack('swipe_nudge_view', { kind: kind });
    if (kind === 'help') shukTrack('swipe_help_open', {});
    setTimeout(reelSync, 0);
    clearTimeout(bsT);
  }
  function bsClose(how) {
    var wrap = $('swBsWrap');
    if (wrap.hidden) return;
    var kind = bsKind;
    clearTimeout(bsT);
    wrap.hidden = true;
    bsKind = ''; bsCtx = null;
    openStack = openStack.filter(function (x) { return x !== wrap; });
    if (!openStack.length) document.body.classList.remove('sw-locked');
    if (how) shukTrack('swipe_nudge_dismiss', { kind: kind, how: how });
    if (BS[kind] && BS[kind].onClose) BS[kind].onClose(how);
    setTimeout(reelSync, 0);
    if (kind === 'viz') setTimeout(baIntro, 0);   // "הבנתי, בואו נשווה" (או סגירה) - ואז הידית זזה
    var back = bsOpener && document.contains(bsOpener) && bsOpener.offsetParent !== null ? bsOpener : (document.querySelector('#swTopCard .sw-card'));
    if (back && back.focus) back.focus({ preventScroll: true });
    setTimeout(bsDrain, 600);
  }
  function bsDrain() {
    if (bsKind || !bsQueue.length || bsBlocked()) return;
    var n_ = bsQueue.shift();
    bsOpen(n_.kind, n_.ctx);
  }
  $('swBsWrap').addEventListener('click', function (e) {
    var x = e.target.closest('[data-bs-close]');
    if (x) { bsClose(x.dataset.bsClose); return; }
    var leadBtn = e.target.closest('[data-bs-lead]');
    if (leadBtn) {
      var lc = cur();
      shukTrack('swipe_contact_click', { via: 'rail', method: 'form', property_id: lc && lc.p ? lc.p.id : '' });
      bsClose();
      if (lc && lc.slot === 'property') openSheetFor(lc, { form: true });
      return;
    }
    var ct = e.target.closest('[data-contact]');
    if (ct) {
      // הקישור עצמו ממשיך (וואטסאפ בלשונית חדשה, ‏tel:) - רק סוגרים את הגיליון
      shukTrack('swipe_contact_click', { via: 'rail', method: ct.dataset.contact, property_id: cur() && cur().p ? cur().p.id : '' });
      bsClose(); return;
    }
    var b = e.target.closest('[data-bs-cta]');
    if (b) {
      var kind = bsKind, cta = b.dataset.bsCta, ctx = bsCtx;
      // "שאלו את גבריאלה" בסוף ההדרכה: גיליון הפרטים נשאר פתוח מאחוריה (תומר 30.10 20:54)
      tourEndGab = kind === 'tour_end' && cta === 'gabriela';
      shukTrack('swipe_nudge_click', { kind: kind, cta: cta });
      if (kind === 'help' && (cta === 'tour' || cta === 'gabriela')) shukTrack('swipe_help_click', { cta: cta });
      bsClose();
      if (cta === 'list') setView('likes');
      else if (cta === 'share') shareLikes();
      else if (cta === 'visit' && lastLiked) openSheetFor(lastLiked, { msg: 'אשמח לתאם ביקור בנכס', form: true });
      else if (cta === 'gab_list') { var g = gabListHref(); if (g) { var a = document.createElement('a'); a.href = g; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('data-bot', ''); a.setAttribute('data-bot-entry', 'swipe_likes'); document.body.appendChild(a); a.click(); a.remove(); } }
      else if (cta === 'tour') maybeTour(true);
      else if (cta === 'reset') setTimeout(function () { bsOpen('reset'); }, 0);
      else if (cta === 'reset_ok') resetSeen();
      else if (cta === 'start') { var tc = document.querySelector('#swTopCard .sw-card'); if (tc) tc.focus({ preventScroll: true }); }
      else if (cta === 'gabriela') { if (window.GabWidget) window.GabWidget.open('swipe_' + kind); }
      else if (cta === 'viz_ok' && ctx && ctx.onOk) ctx.onOk();
      else if (cta === 'remove' && ctx && ctx.id) unlike(ctx.id);
      else if (cta === 'studio' && ctx && ctx.onStudio) ctx.onStudio();
      return;
    }
    var so = e.target.closest('[data-sort]');
    if (so) {
      sortKey = so.dataset.sort; syncSortBtn();
      shukTrack('swipe_sort', { sort: sortKey, view: view });
      bsClose(); buildDeck(); return;
    }
    // טופס ההתראה בתוך הגיליון ("עדכנו אותי על נכס חדש" פותח את הטופס; שליחה רק בכפתור)
    var open_ = e.target.closest('[data-alert-open]');
    if (open_) {
      var f = $('swBs').querySelector('.sw-aform');
      f.hidden = !f.hidden; open_.setAttribute('aria-expanded', String(!f.hidden));
      $('swBs').classList.toggle('is-tall', !f.hidden);
      if (!f.hidden) f.querySelector('input').focus({ preventScroll: true });
    }
  });
  $('swBs').addEventListener('submit', function (e) {
    var f = e.target.closest('.sw-aform');
    if (!f) return;
    e.preventDefault();
    submitAlert(f);
  });
  /* החלקה למטה על הגיליון: יותר מ-70px (או מהיר) סוגר, פחות - חוזר למקום */
  (function () {
    var bs = $('swBs'), y0 = 0, dy = 0, t0 = 0, on = false;
    bs.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button,a,input,textarea,select,label')) return;
      on = true; y0 = e.clientY; dy = 0; t0 = Date.now(); bs.style.transition = 'none';
    });
    window.addEventListener('pointermove', function (e) {
      if (!on) return;
      dy = Math.max(0, e.clientY - y0);
      bs.style.transform = 'translateY(' + dy + 'px)';
    });
    window.addEventListener('pointerup', function () {
      if (!on) return;
      on = false; bs.style.transition = '';
      var v = dy / Math.max(1, Date.now() - t0);
      if (dy > 70 || v > 0.5) bsClose('swipe'); else bs.style.transform = '';
    });
  })();

  function maybeNudge() {
    if (sessionLikes >= 6 && !sessGet('sk_swipe_nudge6')) { sessSet('sk_swipe_nudge6'); bsOpen('like6'); return; }
    if (sessionLikes >= 3 && !sessGet('sk_swipe_nudge3')) {
      sessSet('sk_swipe_nudge3');
      // מי שכבר נרשם/ה (או כבר ראה/תה את הצעת ההתראה בביקור) - הגיליון הרגיל, בלי טופס
      if (alertEligible()) { sessSet('sk_swipe_alert_bs'); bsOpen('alert3'); } else bsOpen('like3');
      return;
    }
    if (!store('sk_swipe_nudge1')) { store('sk_swipe_nudge1', '1'); bsOpen('like1'); }
  }
  /* הצעת ההתראה: פעם בביקור (ביקור = sessionStorage, כמו שאר המונים), ולא למי שכבר נרשם/ה */
  function alertEligible() { return !sessGet('sk_swipe_alert_bs') && !store('sk_swipe_alert_sent'); }
  /* ‏alert: אחרי הכרטיס ה-12 שנצפה בביקור, פעם בביקור, ולא למי שכבר נרשם/ה */
  var seenThisSession = 0;
  function maybeAlertSheet() {
    seenThisSession++;
    if (seenThisSession < 12 || sessGet('sk_swipe_alert_bs') || store('sk_swipe_alert_sent')) return;
    sessSet('sk_swipe_alert_bs');
    bsOpen('alert');
  }

  /* ---------- "אהבתי (N)" ----------
     כל הלייקים, מכל סינון: מה שלא נמצא בנכסים שנטענו נשלף לפי מזהה. ♥ מסיר מהרשימה,
     שורה פותחת את הגיליון, ובתחתית שיתוף ושליחה לגבריאלה (לתיאום ביקורים). */
  var likedExtra = {};
  function likedProps() {
    var byId = {};
    all.forEach(function (p) { byId[p.id] = p; });
    return likes.slice().reverse().map(function (id) { return byId[id] || likedExtra[id]; }).filter(Boolean);
  }
  function fetchMissingLikes() {
    var have = {};
    all.forEach(function (p) { have[p.id] = 1; });
    var missing = likes.filter(function (id) { return !have[id] && !likedExtra[id]; });
    if (!missing.length || !sb) return;
    // רק נכסים פעילים (כמו בחפיסה). מזהה שלא חזר - נמכר או ירד - נמחק מהרשימה בשקט
    var ask = missing.slice(0, 100);
    sb.from('properties').select(COLS).eq('status', 'active').in('id', ask).then(function (r) {
      if (!r || r.error) return;
      var got = {};
      (r.data || []).forEach(function (p) { likedExtra[p.id] = p; got[p.id] = 1; });
      var gone = ask.filter(function (id) { return !got[id]; });
      if (gone.length) { likes = likes.filter(function (id) { return gone.indexOf(id) < 0; }); saveLikes(); }
      else if (view === 'likes') renderLikesView();
    }, function () {});
  }
  function propHref(p) { return '/property?id=' + encodeURIComponent(p.id); }
  /* פתיחת דף הנכס מקישור ברשימה או ב"אהבתי": ניווט רגיל של ה-<a>, ורק מדידה כאן */
  function propLinkOpen(p, from) {
    shukTrack('swipe_list_open', { property_id: String(p.id), from: from });
    if (window.shukBrowseMark) shukBrowseMark('swipe', p.id);
  }
  function renderLikesView() {
    var list = likedProps();
    // ‏§10: הכותרת היא "המועדפים" בלבד; המספר (השורות שעל המסך) בכפתור השיתוף
    $('swLvShare').textContent = 'שיתוף המועדפים (' + list.length + ')';
    $('swLvEmpty').hidden = likes.length > 0;
    $('swLvBar').hidden = !likes.length;
    $('swLvList').innerHTML = list.map(function (p) {
      var ph = photos(p);
      return '<div class="sw-li sw-lv-row"><a class="sw-lv-open" href="' + propHref(p) + '" data-like-open="' + esc(p.id) + '">' +
        (ph.length ? '<img ' + imgSrc(likedViz(p.id) || ph[0], 240) + ' alt="" loading="lazy" width="112" height="84" data-fb="sw-liimg">' : window.NoPhoto ? '<span class="sw-liimg sw-np-thumb">' + npHtml(p, 'row') + '</span>' : imgFallback('').replace('sw-img-fb', 'sw-img-fb sw-liimg')) +
        '<span class="sw-li-txt"><b>' + esc(fmtPrice(p)) + '</b><span>' + esc(title(p)) + '</span><small>' + esc(where(p)) + '</small></span></a>' +
        // ‏P0-9: הלב רק מסמן שהנכס שמור; ההסרה - כפתור ✕ אדום, עם אישור וביטול
        '<span class="sw-lv-heart" role="img" aria-label="נשמר במועדפים">♥</span>' +
        '<button type="button" class="sw-lv-rm" data-like-remove="' + esc(p.id) + '" aria-label="הסרה מהמועדפים"><span aria-hidden="true">✕</span></button></div>';
    }).join('');
    var gab = $('swLvGab'), gh = gabListHref();
    gab.hidden = !gh;
    if (gh) gab.href = gh;
    fetchMissingLikes();
  }
  /* "שליחת המועדפים לגבריאלה": עד 10 קישורים, ואם יש יותר - "ועוד X נכסים ששמרתי" */
  function gabListHref() {
    if (!window.GabWidget || !window.GabWidget.link || !likes.length) return '';
    var ids = likes.slice().reverse(), shown_ = ids.slice(0, 10);
    var msg = 'היי גבריאלה, שמרתי את הנכסים האלה ואשמח לתאם ביקורים:\n' +
      shown_.map(function (id) { return location.origin + '/property?id=' + encodeURIComponent(id); }).join('\n') +
      // גבריאלה 10:07: "ועוד נכס אחד ששמרתי", ומשניים "ועוד X נכסים ששמרתי". בהודעה רק קישורים - בלי שורת
      // "ללא עמלת תיווך" לנכס ביריד, כי פנייה בוואטסאפ עוד לא נרשמת כפנייה ליריד
      (ids.length === 11 ? '\nועוד נכס אחד ששמרתי' : ids.length > 11 ? '\nועוד ' + (ids.length - 10) + ' נכסים ששמרתי' : '');
    return window.GabWidget.link(msg);
  }
  $('swLvList').addEventListener('click', function (e) {
    var rm = e.target.closest('[data-like-remove]');
    if (rm) {
      var rp = likedProps().filter(function (x) { return String(x.id) === rm.dataset.likeRemove; })[0];
      bsOpen('unlike', { id: rm.dataset.likeRemove, sub: rp ? title(rp) : '' });
      return;
    }
    /* ‏C10 (תומר 22:35): נכס ב"אהבתי" נפתח בדף הנכס המלא, כמו ברשימה. הרשימה עצמה נשארת
       במכשיר (‏sk_swipe_likes), ו"אחורה" חוזר למסך הזה (‏view=likes בכתובת) */
    var o = e.target.closest('[data-like-open]');
    if (!o) return;
    var p = likedProps().filter(function (x) { return String(x.id) === o.dataset.likeOpen; })[0];
    if (p) propLinkOpen(p, 'likes');
  });
  $('swLvShare').addEventListener('click', function () { shareLikes(); });
  /* §9: הכפתור שבמועדפים חוזר לאותו מקום כמו "אחורה" של הדפדפן - התצוגה שממנה הגיעו.
     הנוסחים למפה ולרשימה - הצעה, ממתינים לגבריאלה */
  // החץ הוא אייקון נפרד בכפתור (‏swipe.html, ‏.sw-back-ico), ולכן הטקסט בלעדיו
  var LV_BACK = { deck: 'חזרה להחלקה', map: 'חזרה למפה', list: 'חזרה לרשימה' };
  function syncLvBack() { $('swLvBackT').textContent = LV_BACK[likesReturnView()] || LV_BACK.deck; }
  $('swLvBack').addEventListener('click', function () { setView(view === 'likes' ? likesReturnView() : 'deck'); });
  $('swLvStart').addEventListener('click', function () { setView('deck'); });

  /* גבריאלה (‏gabriela-widget.js) בדף הזה: הכפתור הכחול מחיל את הסינון במקום ולא טוען מחדש */
  window.SwipeApp = {
    apply: function (o) {
      o = o || {};
      if (o.deal === 'sale' || o.deal === 'rent' || o.deal === 'commercial' || o.deal === 'all') filter.deal = o.deal;
      filter.fair = !!o.fair;
      if (!$('swFilter').hidden) closeFilter();
      buildDeck();
      renderSummary();
      setView('deck');
    }
  };

  /* ---------- 5. מפה, רשימה וההדרכה ---------- */
  var map = null, mapReady = false, markers = null, lastView = 'deck', preLikes = 'deck';
  function tileFallback(box, chipEl) {
    var failed = function () {
      if (box.classList.contains('tiles-off')) return;
      box.classList.add('tiles-off');
      if (chipEl && !chipEl.dataset.closed) chipEl.hidden = false;
    };
    return failed;
  }
  function addTiles(m, failed) {
    if (window.MapTiles) {
      MapTiles.addTo(m).then(function (tl) {
        if (!tl) return;
        if (tl.on) tl.on('tileerror', failed);
        var gl = tl.getMaplibreMap && tl.getMaplibreMap();
        if (gl && gl.on) gl.on('error', failed);
      }, failed);
    } else failed();
  }
  function initMap() {
    if (mapReady || !window.L) return;
    var center = (window.CityContext && CityContext.center()) || [32.6078, 35.2897];
    map = L.map('swMap', { zoomControl: true, scrollWheelZoom: true }).setView(center, 13);
    /* ✕ מעל ה-+ וה-−, באותה עמודה ובאותו סגנון */
    var zoom = map.zoomControl.getContainer();
    var x = L.DomUtil.create('a', 'sw-map-x', zoom);
    x.href = '#'; x.setAttribute('role', 'button'); x.setAttribute('aria-label', 'סגירת המפה'); x.title = 'סגירת המפה';
    x.innerHTML = '<span aria-hidden="true">✕</span>';
    zoom.insertBefore(x, zoom.firstChild);
    [['.leaflet-control-zoom-in', 'הגדלה'], ['.leaflet-control-zoom-out', 'הקטנה']].forEach(function (z) {
      var b = zoom.querySelector(z[0]); if (b) { b.setAttribute('aria-label', z[1]); b.title = z[1]; }
    });
    L.DomEvent.on(x, 'click', function (e) { L.DomEvent.preventDefault(e); L.DomEvent.stopPropagation(e); setView(lastView === 'map' ? 'list' : lastView); });
    addTiles(map, tileFallback($('swMap'), $('swMapChip')));
    markers = L.layerGroup().addTo(map);
    map.on('zoomend', clusterDraw);
    var lg = L.DomUtil.create('div', 'sw-map-legend', $('swMap'));
    lg.id = 'swMapLegend'; lg.setAttribute('role', 'group'); lg.setAttribute('aria-label', 'סוגי עסקה במפה');
    L.DomEvent.disableClickPropagation(lg);
    lg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-kind]');
      if (!b || b.dataset.kind === filter.deal) return;
      shukTrack('map_legend_toggle', { kind: b.dataset.kind, on: 1, view: 'swipe_map' });
      filter.deal = b.dataset.kind; filter.budget = 0; filter.priceMin = 0; if (filter.deal === 'commercial') filter.rooms = 0;
      filter.type = '';   // סוג של עסקה אחת (דירה) מול אחרת (מסחרי) היה מוביל לאפס
      buildDeck(); renderFilter();
    });
    mapReady = true;
    drawMapMarkers();
  }
  $('swMapChipX').addEventListener('click', function () { $('swMapChip').hidden = true; $('swMapChip').dataset.closed = '1'; });
  function shortPrice(p) {
    var v = Number(p.price);
    if (!v) return 'לפי בקשה';
    return v >= 1000000 ? '₪' + (v / 1000000).toFixed(v % 1000000 ? 2 : 0).replace(/\.?0+$/, '') + 'M' : '₪' + v.toLocaleString('he-IL');
  }
  /* ‏P1-I: צבע קבוע לכל סוג עסקה (בורדו מכירה, נייבי השכרה, חום מסחרי), סימן שאינו צבע
     (‏"/חוד׳", אייקון חנות, ‏"/מ״ר"), מקרא שהוא מתג, ואשכולות במקום גלולות שנערמות */
  function dealKindOf(p) { return isComm(p) ? 'commercial' : p.deal_type === 'rent' ? 'rent' : 'sale'; }
  var KIND_LABEL = { sale: 'למכירה', rent: 'להשכרה', commercial: 'מסחרי' };
  var SHOP_ICON = '<svg class="sw-pin-ic" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM9 20v-6h6v6"/></svg>';
  function pinLabel(p) {
    var k = dealKindOf(p), v = Number(p.price);
    if (!v) return esc('לפי בקשה');
    if (k === 'rent') return esc('₪' + v.toLocaleString('he-IL') + '/חוד׳');
    if (k === 'commercial') return SHOP_ICON + esc(p.price_unit === 'sqm' ? '₪' + v.toLocaleString('he-IL') + '/מ״ר' : shortPrice(p));
    return esc(shortPrice(p));
  }
  var mapProps = [], mapFitted = false;
  function drawMapMarkers() {
    if (!mapReady) return;
    mapProps = deck.filter(function (c) { return c.slot === 'property' && c.p.lat && c.p.lng; });
    renderLegend();
    clusterDraw();
    /* ‏C10: המפה מתמקדת בתוצאות המסוננות. נקודה מחוץ לישראל, או רחוקה יותר
       מ-25 ק"מ מהחציון (קואורדינטות שגויות במסד), אינה מושכת את המפה לכל הארץ */
    var pts = mapProps.map(function (c) { return [+c.p.lat, +c.p.lng]; })
      .filter(function (q) { return q[0] > 29 && q[0] < 33.6 && q[1] > 34 && q[1] < 36; });
    if (pts.length > 2) {
      var med = function (i) { var v = pts.map(function (q) { return q[i]; }).sort(function (a, b) { return a - b; }); return v[v.length >> 1]; };
      var mLat = med(0), mLng = med(1);
      var near = pts.filter(function (q) { return km(mLat, mLng, q[0], q[1]) <= 25; });
      if (near.length) pts = near;
    }
    if (pts.length) {
      map.invalidateSize();
      try { map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 15 }); } catch (e) {}
    }
  }
  /* אשכול: כל נקודה מצטרפת לאשכול שמרכזו (בפיקסלים, בזום הנוכחי) קרוב מ-48px, אחרת פותחת
     אשכול חדש. מצויר מחדש בכל zoomend */
  var CLUSTER_PX = 48;
  function clusterDraw() {
    if (!mapReady) return;
    markers.clearLayers();
    var z = map.getZoom(), groups = [];
    mapProps.forEach(function (c) {
      var pt = map.project([+c.p.lat, +c.p.lng], z), hit = null;
      for (var i = 0; i < groups.length && !hit; i++) {
        var g = groups[i];
        // הגלולה רחבה מגובהה (‏"₪990,000" עם אייקון), ולכן הרוחב שנבדק גדול יותר
        if (Math.abs(g.x - pt.x) < CLUSTER_PX * 1.75 && Math.abs(g.y - pt.y) < CLUSTER_PX * 0.75) hit = g;
      }
      if (!hit) { hit = { x: pt.x, y: pt.y, list: [] }; groups.push(hit); }
      hit.list.push(c);
      hit.x += (pt.x - hit.x) / hit.list.length; hit.y += (pt.y - hit.y) / hit.list.length;
    });
    // מרכז שזז כשנקודות מצטרפות יכול לנחות על אשכול שכן - מאחדים עד שאין שניים נוגעים
    for (var merged = true; merged;) {
      merged = false;
      for (var i = 0; i < groups.length && !merged; i++) for (var j = i + 1; j < groups.length && !merged; j++) {
        var a = groups[i], b = groups[j], big = a.list.length > 1 || b.list.length > 1;
        if (big && Math.abs(a.x - b.x) < CLUSTER_PX && Math.abs(a.y - b.y) < CLUSTER_PX) {
          var n = a.list.length + b.list.length;
          a.x = (a.x * a.list.length + b.x * b.list.length) / n; a.y = (a.y * a.list.length + b.y * b.list.length) / n;
          a.list = a.list.concat(b.list); groups.splice(j, 1); merged = true;
        }
      }
    }
    groups.forEach(function (gr) {
      var group = gr.list;
      if (group.length === 1 || z >= 17) { group.forEach(pinMarker); return; }
      var kinds = group.map(function (c) { return dealKindOf(c.p); }).filter(function (k, i, a) { return a.indexOf(k) === i; });
      var lat = 0, lng = 0;
      group.forEach(function (c) { lat += +c.p.lat; lng += +c.p.lng; });
      var cls = 'sw-cluster ' + (kinds.length === 1 ? 'is-' + kinds[0] : 'is-mixed');
      var label = group.length + ' נכסים' + (kinds.length === 1 ? ' ' + KIND_LABEL[kinds[0]] : '') + ', הגדלת המפה';
      var m = L.marker([lat / group.length, lng / group.length], { icon: L.divIcon({ className: '', iconSize: null,
        html: '<span class="' + cls + '">' + group.length + '</span>' }), keyboard: true, title: label }).addTo(markers);
      var el = m.getElement();
      if (el) el.setAttribute('aria-label', label);
      m.on('click', function () {
        shukTrack('map_cluster_click', { count: group.length, zoom: map.getZoom() });
        var b = L.latLngBounds(group.map(function (c) { return [+c.p.lat, +c.p.lng]; }));
        if (b.getNorthEast().equals(b.getSouthWest())) map.setView(b.getCenter(), 17);
        else map.fitBounds(b, { padding: [48, 48], maxZoom: 18 });
      });
    });
  }
  function pinMarker(c) {
    var k = dealKindOf(c.p);
    var m = L.marker([+c.p.lat, +c.p.lng], { icon: L.divIcon({ className: '', iconSize: null,
      html: '<span class="sw-pin is-' + k + (fairLive(c.p) ? ' is-nofee' : '') + '">' + pinLabel(c.p) + '</span>' }), keyboard: true }).addTo(markers);
    var el = m.getElement();
    if (el) el.setAttribute('aria-label', KIND_LABEL[k] + ', ' + (fairLive(c.p) ? NO_FEE + ', ' : '') + title(c.p) + ', ' + fmtPrice(c.p));
    m.on('click', function () {
      shukTrack('map_marker_open', { property_id: String(c.p.id), deal: k });
      openSheetFor(c);
    });
  }
  /* המקרא: שלושה מתגים עם מונה. בהחלקה הסינון מחזיק סוג עסקה אחד (‏filter.deal), ולכן
     לחיצה על סוג כבוי מחליפה אליו את הסינון ואת הכתובת, והסוג הדלוק אינו נכבה (ד-29) */
  function renderLegend() {
    var box = $('swMapLegend');
    if (!box) return;
    box.innerHTML = ['sale', 'rent', 'commercial'].map(function (k) {
      var n_ = countFor({ deal: k });
      if (!n_ && filter.deal !== k) return '';
      return '<button type="button" class="sw-lg is-' + k + '" data-kind="' + k + '" aria-pressed="' + (filter.deal === k || filter.deal === 'all') + '">' +
        '<i aria-hidden="true"></i>' + esc({ sale: 'מכירה', rent: 'השכרה', commercial: 'מסחרי' }[k]) + ' <b>' + n_ + '</b></button>';
    }).join('');
  }
  function renderList() {
    var props = deck.filter(function (c) { return c.slot === 'property'; });
    $('swListCount').textContent = props.length === 1 ? 'נכס אחד' : props.length + ' נכסים';
    var likedFirst = view === 'list' && listLikedOnly ? props.filter(function (c) { return likes.indexOf(c.p.id) >= 0; }) : props;
    // מכרטיס הגשר: רק הנכסים בלי תמונות
    if (view === 'list' && listNpOnly) likedFirst = likedFirst.filter(function (c) { return !hasPhoto(c.p); });
    $('swListCount').textContent = view === 'list' && listNpOnly ? (likedFirst.length === 1 ? 'נכס אחד' : likedFirst.length + ' נכסים') : $('swListCount').textContent;
    $('swList').innerHTML = likedFirst.map(function (c) {
      var p = c.p, ph = photos(p);
      var heart = likes.indexOf(p.id) >= 0 ? '<span class="sw-li-heart" aria-label="שמור">♥</span>' : '';
      if (!ph.length && window.NoPhoto) {
        return '<div class="sw-li sw-lv-row sw-li-np" data-pid="' + esc(p.id) + '"><a class="sw-lv-open" href="' + propHref(p) + '" data-pos="' + c.pos + '">' +
          '<span class="sw-li-media"><span class="sw-liimg sw-np-thumb">' + npHtml(p, 'row') + '</span>' + heart + '</span>' + liText(p) + '</a>' +
          '<button type="button" class="sw-np-req" data-np-req="' + c.pos + '">' + esc(NoPhoto.STR.ctaSm) + '</button></div>';
      }
      return '<a class="sw-li" href="' + propHref(p) + '" data-pos="' + c.pos + '" data-pid="' + esc(p.id) + '">' +
        '<span class="sw-li-media">' + (ph.length ? '<img ' + imgSrc(likedViz(p.id) || ph[0], 480) + ' alt="" loading="lazy" width="160" height="120" data-fb="sw-liimg">' : imgFallback('').replace('sw-img-fb', 'sw-img-fb sw-liimg')) +
        heart + '</span>' + liText(p) + '</a>';
    }).join('') || '<p class="sw-fnote">אין נכסים בסינון הזה.</p>';
  }
  var listLikedOnly = false, listNpOnly = false;
  /* ‏list-view (31.10): טקסט אחד לשתי התצוגות, ו-CSS בוחר מה מוצג. **המחיר תמיד ראשון ובשורה משלו** -
     עד כאן "שורות" חיברו כותרת · כתובת · מחיר לשורה אחת שנחתכה, והמחיר כמעט לא נראה.
     רשת: מחיר, חדרים · מ״ר, אזור (והכותרת רק ממסך רחב). שורות: מחיר, כותרת, כתובת · חדרים · קומה · מ״ר */
  function liText(p) {
    var r = rooms(p) ? rooms(p) + ' חד׳' : '', m = p.size_sqm ? p.size_sqm + ' מ״ר' : '', fl = p.floor != null && p.floor !== '' ? 'קומה ' + p.floor : '';
    return '<span class="sw-li-txt"><span class="sw-li-top"><b class="sw-li-price">' + esc(fmtPrice(p)) + '</b>' +
      (fairLive(p) ? '<i class="sw-li-nofee">' + esc(NO_FEE) + '</i>' : '') + '</span>' +
      '<span class="sw-li-title">' + esc(title(p)) + '</span>' +
      '<span class="sw-li-facts">' + esc([r, m].filter(Boolean).join(' · ')) + '</span>' +
      '<small class="sw-li-area">' + esc(area(p) || where(p)) + '</small>' +
      '<span class="sw-li-meta">' + esc([where(p), r, fl, m].filter(Boolean).join(' · ')) + '</span></span>';
  }
  var listLayout = (function () {
    if (params.get('layout') === 'rows') return 'rows';
    try { return localStorage.getItem('sk_swipe_layout') === 'rows' ? 'rows' : 'grid'; } catch (e) { return 'grid'; }
  })();
  function applyLayout() {
    $('swList').classList.toggle('is-rows', listLayout === 'rows');
    document.querySelectorAll('.sw-layout [data-layout]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.layout === listLayout)); });
  }
  applyLayout();
  if (window.shukObserveList) shukObserveList($('swList'), 'swipe_list', function () { return listLayout; });
  document.querySelector('.sw-layout').addEventListener('click', function (e) {
    var b = e.target.closest('[data-layout]');
    if (!b || b.dataset.layout === listLayout) return;
    listLayout = b.dataset.layout;
    try { localStorage.setItem('sk_swipe_layout', listLayout); } catch (err) { /* מצב פרטי */ }
    applyLayout();
    writeUrl();
    shukTrack('swipe_list_layout', { layout: listLayout });
  });
  $('swList').addEventListener('click', function (e) {
    var rq = e.target.closest('[data-np-req]');
    if (rq) {
      var rc = deck.filter(function (x) { return String(x.pos) === rq.dataset.npReq; })[0];
      if (rc) npRequest(rc, window.NoPhoto ? NoPhoto.level(rc.p, npCtx(rc.p)) : 'c', 'row');
      return;
    }
    /* ‏A2-5 (תומר 20:03): שורה ואריח ברשימה הם קישור לדף הנכס - בלי הגיליון התחתון. "אחורה"
       מדף הנכס חוזר לרשימה (‏view=list בכתובת, ‏restoreListScroll). הגיליון נשאר להחלקה
       למעלה, ל-ArrowUp ולפינים במפה */
    var b = e.target.closest('a[data-pos]');
    if (!b) return;
    var c = deck.filter(function (x) { return String(x.pos) === b.dataset.pos; })[0];
    if (c && c.p) propLinkOpen(c.p, 'list');
  });
  function likesReturnView() { return preLikes === 'map' || preLikes === 'list' ? preLikes : 'deck'; }
  /* §9 (תומר 30.10): "אחורה" מ"המועדפים" - של הדפדפן או של הטלפון - חוזר לתצוגה שממנה הגיעו, באותו
     מצב, כמו הכפתורים שבדף. הכניסה דוחפת רשומה אחת; יציאה מכפתור בדף מוציאה אותה (‏history.back),
     כדי שלא תישאר רשומה ישנה ו"אחורה" אחר כך יתנהג כמו קודם. גיליון שנפתח מעל המועדפים נסגר קודם
     (הרשומה שלו מעל זו). הגלילה ברשימה נשמרת ומשוחזרת */
  var likesPushed = false, likesOwnBack = false, likesScroll = 0, likesResume = null;
  /* רשומות התצוגה (ראו setView): התצוגה של הרשומה שאליה חזרנו. רשומה בלי swView היא ההחלקה
     (הכניסה לדף, מעבר היריד), חוץ מרשומת גיליון (‏swSheet), שהקוד שלה מטפל בה.
     ‏viewRestore: הכניסה ל-?view=map בטעינה אינה מעבר ואינה דוחפת */
  var viewRestore = false;
  function stateView(st) {
    if (st && (st.swView === 'deck' || st.swView === 'map' || st.swView === 'list')) return st.swView;
    if (st && (st.swView || st.swSheet)) return null;
    return 'deck';
  }
  window.addEventListener('popstate', function (e) {
    if (view === 'likes' || likesOwnBack) return;   // המועדפים מטפלים ברשומה שלהם
    var tv = stateView(e.state);
    if (tv && tv !== view) setView(tv, false, false, true);
  });
  window.addEventListener('popstate', function (e) {
    // הכתובת נכתבת רק עכשיו, על הרשומה שאליה חזרנו - ולא על רשומת המועדפים שיצאה (סינון שהשתנה במועדפים)
    if (likesOwnBack) {
      likesOwnBack = false;
      /* מהמועדפים לתצוגה אחרת מזו שממנה נפתחו: הרשומה שלה נדחפת רק עכשיו, אחרי שהמועדפים יצאו */
      if (view !== 'likes' && stateView(history.state) !== view) {
        try { history.pushState(Object.assign({}, history.state, { swView: view }), ''); } catch (e2) { /* בזיכרון בלבד */ }
      }
      writeUrl(); syncLvBack(); return;
    }
    if (!likesPushed || view !== 'likes') return;
    if (e.state && e.state.swView === 'likes') return;   // רק הגיליון שמעל נסגר
    likesPushed = false;
    setView(likesReturnView(), false, false, true);
  });
  /* ‏A2-5 (תומר 20:03): בהחלקה על היריד, "רשימה" היא דף היריד עצמו - שם הספירה לאחור, הטופס
     וההסבר. אותו סינון שאפשר להעביר: עסקה, יישוב וחדרים (‏open-house-v10.js מדליק את התגיות) */
  function fairListHref(src) {
    var q = new URLSearchParams();
    if (filter.area && filter.area.indexOf('city:') === 0) q.set('city', filter.area.slice(5));
    if (filter.deal === 'sale' || filter.deal === 'rent') q.set('deal', filter.deal);
    if (filter.rooms) q.set('rooms', String(filter.rooms));
    if (params.get('beta') === '1') q.set('beta', '1');
    q.set('src', src || 'swipe_list');
    return '/open-house?' + q.toString();
  }
  function setView(v, likedOnly, npOnly, fromPop) {
    /* ‏F8a: ההדרכה שייכת להחלקה - מעבר לרשימה, למפה או ל"אהבתי" סוגר אותה, בלי לסמן אותה
       כ"נראתה" (בביקור הבא היא תוצג שוב, כמו מי שלא סיים/ה אותה) */
    if (v !== 'deck' && !$('swTour').hidden) {
      clearTimeout(tourT);
      var tc = $('swTopCard') && $('swTopCard').querySelector('.sw-card');
      if (tc) tc.classList.remove('sw-co-wig', 'sw-co-upc', 'sw-touring', 'sw-touring-up', 'sw-co-still');
      closeDialog($('swTour'));
    }
    if (v === 'list' && filter.fair && !likedOnly && !npOnly) {
      shukTrack('swipe_fair_list', { deal: filter.deal, rooms: filter.rooms || 0 });
      location.href = fairListHref('swipe_list');
      return;
    }
    var deferUrl = false;
    if (v === 'likes' && view !== 'likes') {
      likesScroll = window.scrollY;
      if (likesResume !== null) {
        // חזרה ב"אחורה" מדף נכס אל ‎?view=likes‎: הרשומה כבר כאן - לא דוחפים שנייה, והמקור נשמר בה
        preLikes = likesResume; likesResume = null; likesPushed = true;
      } else {
        preLikes = view;
        try { history.pushState({ swView: 'likes', from: preLikes }, ''); likesPushed = true; } catch (e) { likesPushed = false; }
      }
    } else if (view === 'likes' && v !== 'likes' && likesPushed && !fromPop) {
      likesPushed = false; likesOwnBack = true;
      try { history.back(); deferUrl = true; } catch (e) { likesOwnBack = false; }
    }
    /* ‏1.11.2026 (תומר): כל מעבר בין החלקה, מפה ורשימה דוחף רשומה בהיסטוריה (‏swView), ולכן
       "אחורה" חוזר לתצוגה הקודמת, בסדר שבו נפתחו (רשימה ← מפה ← החלקה), ולא יוצא מ-/swipe.
       המועדפים מנהלים רשומה משלהם (למטה) */
    if ((v === 'deck' || v === 'map' || v === 'list') && v !== view && view !== 'likes' && !fromPop && !viewRestore) {
      try { history.pushState(Object.assign({}, history.state, { swView: v }), ''); } catch (e) { /* בזיכרון בלבד */ }
    }
    var backToList = view === 'likes' && v === 'list' && preLikes === 'list';
    // ‏"אהבתי" אינה תצוגה שחוזרים אליה מהמפה (‏P0-E)
    if (v !== 'map' && v !== 'likes') lastView = v;
    else if (v === 'map' && view !== 'map' && view !== 'likes') lastView = view;
    view = v;
    document.body.dataset.view = v;
    listLikedOnly = !!likedOnly && v === 'list';
    listNpOnly = !!npOnly && v === 'list';
    // ‏D2: רק שתי התצוגות האחרות; "אהבתי" אינה אחת מהן, ולכן בה מוצגת החזרה להחלקה ולרשימה
    var shownView = v === 'likes' ? 'map' : v;
    document.querySelectorAll('.sw-views [data-view]').forEach(function (b) { b.hidden = b.dataset.view === shownView; });
    $('swDeckView').hidden = v !== 'deck';
    $('swListView').hidden = v !== 'list';
    $('swMapView').hidden = v !== 'map';
    $('swLikesView').hidden = v !== 'likes';
    if (v === 'likes') $('swLikes').setAttribute('aria-current', 'page'); else $('swLikes').removeAttribute('aria-current');
    setTimeout(reelSync, 0);
    if (v === 'list') renderList();
    if (backToList) window.scrollTo(0, likesScroll);
    if (v === 'likes') { renderLikesView(); window.scrollTo(0, 0); }
    if (v === 'map') { initMap(); if (map) setTimeout(function () { map.invalidateSize(); drawMapMarkers(); }, 30); }
    if (!deferUrl) writeUrl();
    if (v === 'likes') syncLvBack();
    /* ‏P1-G: "?" מסביר איך מחליקים - רק בהחלקה. visibility ולא display, כדי שהפס לא יקפוץ */
    var help = $('swHelp'), onDeck = v === 'deck';
    help.style.visibility = onDeck ? '' : 'hidden';
    if (onDeck) { help.removeAttribute('aria-hidden'); help.removeAttribute('tabindex'); }
    else { help.setAttribute('aria-hidden', 'true'); help.setAttribute('tabindex', '-1'); }
  }
  document.querySelectorAll('.sw-views [data-view]').forEach(function (b) {
    b.addEventListener('click', function () { setView(b.dataset.view); });
  });
  // ‏Variant C: בטלפון בהחלקה שורת התצוגות מוסתרת, והמפה בכותרת
  $('swMapBtn').addEventListener('click', function () { setView('map'); });
  /* ‏Variant C: בכותרת כפתור הנגישות נראה כפתור מלא, אבל a11y-menu.js מתחיל ב-/swipe בטלפון "מקופל"
     (‏a11y-min), ושם הלחיצה הראשונה רק מחזירה אותו. כאן הלחיצה הזו פותחת גם את התפריט - בלי לגעת בקובץ */
  function bindA11yHeader() {
    var fab = document.getElementById('a11yFab');
    if (!fab) return;
    var wasMin = false;
    function mark() { wasMin = phoneC() && view === 'deck' && document.documentElement.classList.contains('a11y-min'); }
    fab.addEventListener('pointerdown', mark);
    fab.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') mark(); });
    fab.addEventListener('click', function () {
      if (!wasMin) return;
      wasMin = false;
      setTimeout(function () { fab.click(); }, 0);
    });
  }
  if (document.getElementById('a11yFab')) bindA11yHeader();
  else document.addEventListener('DOMContentLoaded', bindA11yHeader);

  var miniMapObj = null;
  function miniMap(p) {
    var box = $('swMiniMap');
    if (!box || !window.L) return;
    if (miniMapObj) { try { miniMapObj.remove(); } catch (e) {} }
    miniMapObj = L.map(box, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, keyboard: false, touchZoom: false })
      .setView([+p.lat, +p.lng], 15);
    addTiles(miniMapObj, tileFallback(box, null));
    L.marker([+p.lat, +p.lng], { icon: L.divIcon({ className: '', iconSize: [27, 32], iconAnchor: [13, 32], html: PIN_SVG }), keyboard: false }).addTo(miniMapObj);
  }

  /* ההדרכה: **בביקור הראשון בלבד** בכל סוג מכשיר (‏localStorage), ואחר כך רק דרך "?".
     עד שלושה טיפים קצרים; כל טיפ מתקדם לבד 5 שניות אחרי שהתנועה שלו נגמרת,
     והחלקה אמיתית מתקדמת מיד. בטיפ ההחלקה אותן חותמות "אהבתי"/"דילוג" של
     הגרירה עצמה (לא תגיות נפרדות), והיד ממשיכה בלולאה עד שנוגעים בכרטיס.
     ההדרכה נגמרת בגיליון התחתון "מוכנים? בואו נתחיל" (‏tour_end).
     שכבה על הכרטיס העליון ולא חלון: שלושה טיפים כמו באבטיפוס (‏Coach) -
     החלקה לצדדים (יד שזזה, "אהבתי" / "דילוג"), הקשה על צדי התמונה (קו
     מקווקו ושתי ידיים מקישות, רק כשיש לכרטיס יותר מתמונה אחת), והחלקה למעלה
     (יד עולה ופאנל "פרטי הנכס" שמציץ). ‏prefers-reduced-motion - בלי תנועה. */
  var HAND = '<svg class="sw-hand" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 14a8 8 0 0 1-8 8"/><path d="M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1"/><path d="M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>';
  var UP = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>';
  function tourSteps(base) {
    var d = isDesktop(), c = cur(), multi = !!(c && c.p && slides(c.p).length > 1);
    if (!base && phoneC()) return tourStepsPhone(multi);
    var steps = [{
      kind: 'swipe',
      text: 'החליקו ימינה לשמירה, שמאלה לדילוג',
      sub: d ? 'או במקלדת: → שמירה · ← דילוג · וגם בכפתורים שלמטה' : 'אפשר גם בכפתורים ♥ ו-✕ שבתחתית המסך',
      // החותמות הן של הכרטיס עצמו (‏.sw-stamp) - אותה מילה, צבע ומקום כמו בגרירה
      art: '<span class="sw-co-hline"></span><span class="sw-co-arrows"><span>‹</span><span>›</span></span>' +
        '<span class="sw-co-hand-x">' + HAND + '</span>'
    }];
    if (multi) steps.push({
      kind: 'tap',
      text: d ? 'לחצו שמאלה לתמונה הבאה, ימינה לקודמת' : 'הקישו שמאלה לתמונה הבאה, ימינה לקודמת',
      // ‏V5: ההבטחה על ההדמיה נאמרת רק במקום שבו היא באמת מופיעה - בתמונה האחרונה של הכרטיס
      sub: (d ? 'או מקש רווח לתמונה הבאה. ' : '') + 'בנכסים עם ✨ הדמיה, התמונה האחרונה מראה איך הנכס יכול להיראות',
      art: '<span class="sw-co-vline"></span>' +
        '<span class="sw-co-zone is-left"><span class="sw-co-tapwrap"><span class="sw-co-rip"></span><span class="sw-co-tap">' + HAND + '</span></span><b>התמונה<br>הבאה</b></span>' +
        '<span class="sw-co-zone is-right"><span class="sw-co-tapwrap"><span class="sw-co-rip is-late"></span><span class="sw-co-tap is-late">' + HAND + '</span></span><b>התמונה<br>הקודמת</b></span>'
    });
    /* ‏D1 (תומר 29.10): צעד על כרטיס ההדמיה - לפני/אחרי עם ווילון שגוררים */
    steps.push({
      kind: 'ba',
      // גבריאלה 29.10 01:42: "ידית" ולא "ווילון", כמו בגיליון ההדמיה
      text: 'בנכסים עם ✨ הדמיה: גררו את הידית כדי להשוות',
      sub: 'לפני: הצילום האמיתי. אחרי: הדמיית AI.',
      art: '<span class="sw-co-ba"><span class="sw-co-ba-line"></span><span class="sw-co-ba-knob">‹ ›</span><span class="sw-co-ba-hand">' + HAND + '</span>' +
        '<b class="is-before">לפני</b><b class="is-after">אחרי · ✨ הדמיית AI</b></span>'
    });
    steps.push({
      kind: 'up',
      text: d ? 'גררו למעלה או הקישו ↑ לפרטי הנכס ויצירת קשר' : 'החליקו למעלה לפרטי הנכס ויצירת קשר',
      sub: d ? 'הפרטים ויצירת הקשר נפתחים בגיליון על הכרטיס' : 'בגיליון הפרטים: תמונות, מפה, תיאור ויצירת קשר',
      art: '<span class="sw-co-uline"></span><b class="sw-co-uword">לפרטי<br>הנכס</b>' +
        '<span class="sw-co-ups">' + UP + UP + '</span><span class="sw-co-hand-y"><span class="sw-co-rip"></span>' + HAND + '</span>' +
        '<span class="sw-co-peek"><i></i><b>פרטי הנכס</b><span><em>תמונות</em><em>מפה ותיאור</em><em>יצירת קשר</em></span></span>'
    });
    return steps;
  }
  var tourList = [], tourStep = 0, tourVisit = 0;
  function tourKey() { return 'sk_swipe_tour_seen_' + (isDesktop() ? 'desktop' : 'mobile'); }
  var tourThisVisit = false;   // ביקור = טעינת דף; "התחילו להחליק" שוב באותו ביקור אינו ביקור חדש
  var tourWait = 0, tourT = 0;
  function maybeTour(force) {
    if (!force && gestured) { tourPending = false; return; }
    var seen = Number(store(tourKey())) || 0;
    if (!force && (seen >= 1 || tourThisVisit)) return;
    if (!$('swTopCard')) return;
    if (bsKind) bsClose();
    /* רק על כרטיס שהתמונה האמיתית שלו נטענה - לא על ממלא־המקום. עד 3 שניות, ואחרת בכרטיס הבא */
    var img = $('swTopCard').querySelector('img.sw-cimg');
    if (!force && (!img || !(img.complete && img.naturalWidth > 0))) {
      if (img && !img.complete && tourWait < 30) { tourWait++; setTimeout(function () { maybeTour(force); }, 100); }
      else { tourWait = 0; tourPending = true; }
      return;
    }
    tourWait = 0; tourPending = false;
    if (!force) { tourThisVisit = true; tourVisit = seen + 1; store(tourKey(), String(tourVisit)); }
    var t = $('swTour');
    tourList = tourSteps();
    placeTour();
    tourStep = 0; showTip();
    openDialog(t);
    setTimeout(function () { $('swTourOk').focus({ preventScroll: true }); }, 40);
  }
  var tourPending = false;
  /* השכבה יושבת מחוץ ל-#swDeck (שנבנה מחדש בכל החלקה) ומונחת בדיוק מעל הכרטיס */
  /* ‏Variant C בטלפון: אותם ציורים, נוסח חדש (ממתין לגבריאלה, חוץ מצעד הידית שאושר). צעד הווילון רק כשבחפיסה יש נכס עם
     לפני/אחרי - בלי הבטחה שלא מופיעה. כיוון ההקשה כמו היום: שמאל לתמונה הבאה (תומר 29.10 01:49) */
  function tourStepsPhone(multi) {
    var byKind = {};
    tourSteps(true).forEach(function (x) { byKind[x.kind] = x; });
    var steps = [{ kind: 'swipe', text: 'ימינה שומרים, שמאלה מדלגים', sub: 'אפשר גם בכפתורים ♥ ו-✕ שלמטה. טעיתם? ↶ מחזיר את הנכס הקודם', art: byKind.swipe.art }];
    if (multi) steps.push({ kind: 'tap', text: 'הקישו בצד שמאל לתמונה הבאה, בצד ימין לקודמת', sub: 'הפסים למעלה מראים כמה תמונות יש בנכס', art: byKind.tap.art });
    if (deck.some(function (x) { return x.p && vizPair.get(x.p.id); }))
      // הנוסח שגבריאלה אישרה ב-29.10 01:42 ("ידית", לא "ווילון")
      steps.push({ kind: 'ba', text: 'בנכסים עם ✨ הדמיה: גררו את הידית כדי להשוות', sub: 'לפני: הצילום האמיתי. אחרי: הדמיית AI.', art: byKind.ba.art });
    steps.push({ kind: 'up', text: 'החליקו למעלה או הקישו על ״לפרטים ויצירת קשר״', sub: 'שם תמצאו את כל התמונות, המפה, התיאור, כפתור יצירת קשר והדמיה בסגנון אחר', art: byKind.up.art });
    return steps;
  }
  function placeTour() {
    var r = $('swDeck').getBoundingClientRect(), t = $('swTour');
    t.style.top = r.top + 'px'; t.style.left = r.left + 'px';
    t.style.width = r.width + 'px'; t.style.height = r.height + 'px';
  }
  window.addEventListener('resize', function () { if (!$('swTour').hidden) placeTour(); });
  function showTip() {
    var s = tourList[tourStep], t = $('swTour');
    t.className = 'sw-tour is-' + s.kind;
    $('swTourStep').innerHTML = esc('טיפ ' + (tourStep + 1) + ' מתוך ' + tourList.length) +
      '<span class="sw-tour-dots" aria-hidden="true">' + tourList.map(function (_, i) { return '<i' + (i === tourStep ? ' class="on"' : '') + '></i>'; }).join('') + '</span>';
    $('swTourText').textContent = s.text;
    $('swTourSub').textContent = s.sub;
    $('swTourArt').innerHTML = s.art;
    var card = $('swTopCard') && $('swTopCard').querySelector('.sw-card');
    if (card) {
      card.classList.remove('sw-co-wig', 'sw-co-upc', 'sw-touring-up', 'sw-co-still');
      card.classList.add('sw-touring');
      void card.offsetWidth;   // מתחילים את התנועה מחדש בכל טיפ
      if (s.kind === 'swipe') card.classList.add('sw-co-wig');
      // רק בטיפ ההחלקה למעלה פרטי הכרטיס מוסתרים (הפאנל שמציץ צריך את המקום); בשאר - מעומעמים
      if (s.kind === 'up') card.classList.add('sw-co-upc', 'sw-touring-up');
      card.addEventListener('pointerdown', stillHand, { once: true });
    }
    $('swTour').classList.remove('is-still');
    // מתקדם לבד: התנועה נמשכת כ-3 שניות, ועוד 5 שניות בלי מגע
    clearTimeout(tourT);
    tourT = setTimeout(tourAdvance, 8000);
  }
  function stillHand() {
    $('swTour').classList.add('is-still');
    var card = $('swTopCard') && $('swTopCard').querySelector('.sw-card');
    if (card) card.classList.add('sw-co-still');
  }
  // החלקה בזמן ההדרכה (כמו באבטיפוס): הטיפ הבא, או סיום אחרי האחרון
  function tourAdvance() {
    if ($('swTour').hidden) return;
    if (tourStep < tourList.length - 1) { tourStep++; showTip(); placeTour(); } else endTour(false);
  }
  function endTour(skipped) {
    clearTimeout(tourT);
    if (skipped) { store(tourKey(), '2'); shukTrack('swipe_tour_skip', { visit: tourVisit || 1 }); }
    var card = $('swTopCard') && $('swTopCard').querySelector('.sw-card');
    if (card) card.classList.remove('sw-co-wig', 'sw-co-upc', 'sw-touring', 'sw-touring-up', 'sw-co-still');
    closeDialog($('swTour'), card);
    // סוף ההדרכה (לא דילוג): גיליון "מוכנים? בואו נתחיל"
    // ‏Variant C: בטלפון שורת סיום אחרת (ממתינה לגבריאלה)
    /* הטיפ האחרון הוא "החליקו למעלה", ולכן ההדרכה נגמרת לרוב כשגיליון הפרטים נפתח (‏openSheetFor):
       "מוכנים?" עולה מעליו, וגם אם הגיליון כבר פתוח (נפתח ביד באמצע ההדרכה) - ולא נדחה לתור.
       סגירת "מוכנים?" סוגרת גם את הגיליון (‏tourEndClose).
       הדגל נדלק רק אם "מוכנים?" באמת פתוח אחרי הקריאה. גיליון תחתון אחר שכבר פתוח
       מכניס את tour_end לתור, ו-tour_end שכבר בתור לא נפתח שוב; סגירה מאוחרת שלו
       לא מנקה את התור ולא גוללת לראש החפיסה. */
    if (!skipped) bsOpen('tour_end', phoneC() ? { sub: 'ימינה שומרים, שמאלה מדלגים, ולמעלה כל הפרטים. הנכסים ששמרתם מחכים במועדפים.' } : null, true);
    tourSheet = !skipped && bsKind === 'tour_end';
  }
  /* תומר 30.10: בסוף ההדרכה "התחלת החלקה" (או ✕, רקע, Escape, גרירה למטה) מחזירה לחפיסה מוכנה -
     גיליון הפרטים נסגר בדרך הרגילה (‏closeSheet, כולל רשומת ההיסטוריה שלו), הגלילה למעלה, הפוקוס
     על הכרטיס, ושום גיליון שחיכה בתור לא קופץ מיד אחרי. "שאלו את גבריאלה" - הגיליון נשאר */
  var tourSheet = false, tourEndGab = false;
  function tourEndClose() {
    var keep = tourEndGab;
    tourEndGab = false;
    if (!tourSheet) return;
    tourSheet = false;
    if (keep) return;
    bsQueue.length = 0;
    if (!$('swSheet').hidden) closeSheet();
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) { window.scrollTo(0, 0); }
    setTimeout(function () { var tc = document.querySelector('#swTopCard .sw-card'); if (tc) tc.focus({ preventScroll: true }); }, 0);
  }
  $('swTourOk').addEventListener('click', function () { if (tourStep < tourList.length - 1) { tourStep++; showTip(); } else endTour(false); });
  $('swTourSkip').addEventListener('click', function () { endTour(true); });
  // "?" בכל רוחב: גיליון "איך מחליקים", ומשם אפשר להריץ את ההדרכה מחדש
  $('swHelp').addEventListener('click', function () { if (view === 'deck') bsOpen('help'); });

  /* ‏P1-H: לכל כפתור שהוא אייקון בלבד - title זהה ל-aria-label (מקור אחד), כדי שבמחשב
     יופיע הסבר בריחוף. רק כשאין טקסט גלוי בכפתור; מתעדכן כשה-aria-label משתנה */
  function iconTitles(root) {
    (root || document).querySelectorAll('button[aria-label], a[aria-label], [role=button][aria-label]').forEach(function (b) {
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

  /* ---------- התחלה ---------- */
  // ‏P1-S: מי שנכנס/ה להחלקה פעם אחת - בלי נענוע לכפתור בדף הבית
  try { localStorage.setItem('sk_swipe_used', '1'); } catch (e) { /* מצב פרטי */ }
  var urlHasFilter = ['deal', 'area', 'rooms', 'budget', 'pmin', 'pmax', 'type', 'photos', 'fair', 'sort', 'view', 'hf'].some(function (k) { return params.has(k); });
  /* ‏P1-L: חזרה מדף נכס לרשימה - אותו נכס באותו מקום. נשמר ב-pagehide לפי הכתובת, עם עוגן
     (הנכס העליון שנראה) ולא רק פיקסלים, כי תמונות שעוד לא נטענו מזיזות את הגובה */
  var SCROLL_KEY = 'sk_sw_scroll';
  try { history.scrollRestoration = 'manual'; } catch (e) { /* דפדפן ישן */ }
  window.addEventListener('pagehide', function () {
    if (view !== 'list') return;
    var rows = document.querySelectorAll('#swList [data-pid]'), top = null;
    for (var i = 0; i < rows.length; i++) { var r = rows[i].getBoundingClientRect(); if (r.bottom > 80) { top = rows[i]; break; } }
    try {
      sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ key: location.pathname + location.search, y: window.scrollY,
        id: top ? top.dataset.pid : null, off: top ? Math.round(top.getBoundingClientRect().top) : 0 }));
    } catch (e) { /* אחסון חסום */ }
  });
  function restoreListScroll() {
    var m = null;
    try { m = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || 'null'); } catch (e) { m = null; }
    if (!m || m.key !== location.pathname + location.search || view !== 'list') return;
    function go() {
      var el = m.id && document.querySelector('#swList [data-pid="' + (window.CSS && CSS.escape ? CSS.escape(m.id) : m.id) + '"]');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - m.off);
      else window.scrollTo(0, m.y);
    }
    go(); requestAnimationFrame(go); setTimeout(go, 400);
  }
  function cameBack() {
    try { var nav = performance.getEntriesByType('navigation')[0]; return !!nav && nav.type === 'back_forward'; } catch (e) { return false; }
  }
  readUrl();
  renderSummary();
  // ‏A2-5: קישור ישן לרשימה של היריד (‏?fair=1&view=list) - ישר לדף היריד, בלי רשומה בהיסטוריה
  if (filter.fair && params.get('view') === 'list') { location.replace(fairListHref('swipe_list_link')); return; }
  syncSortBtn();
  var urlDeal = params.get('deal');
  if (urlDeal === 'rent' || urlDeal === 'sale' || urlDeal === 'commercial' || urlDeal === 'all') filter.deal = urlDeal;
  if (params.get('fair') === '1') filter.fair = true;
  renderLikes();
  document.body.dataset.view = 'deck';
  $('swDeck').innerHTML = '<div class="sw-loading" role="status">טוענים נכסים…</div>';
  function start() {
    load().then(function (rows) { return extReady.then(function () { initExt(rows); return rows; }); }).then(function (rows) {
      all = rows;
      /* ‏1.11.2026 (תומר): הסינון כבר לא נפתח מעצמו בכניסה - הגולש/ת רואה נכסים
         מיד, ומי שרוצה מסנן/ת דרך כפתור הסינון. ההדרכה, שעד עכשיו התחילה אחרי
         "התחילו להחליק" בגיליון, מתחילה כאן בכניסה נקייה (בלי סינון בכתובת ובלי
         "אחורה" מדף נכס). */
      buildDeck();
      if (!urlHasFilter && !cameBack() && view === 'deck') maybeTour();
      maybeResume();
      var v0 = params.get('view');
      var hs = history.state;
      if (v0 === 'likes' && hs && hs.swView === 'likes') likesResume = hs.from === 'map' || hs.from === 'list' ? hs.from : 'deck';
      viewRestore = true;
      if (v0 === 'list' || v0 === 'map' || v0 === 'likes') setView(v0);
      viewRestore = false;
      // כניסה ישירה ל-?view=map: הרשומה הנוכחית מסומנת כמפה, כדי ש"אחורה" מרשימה שתיפתח אחריה יחזור אליה
      if ((view === 'map' || view === 'list') && stateView(hs) !== view) {
        try { history.replaceState(Object.assign({}, hs, { swView: view }), ''); } catch (e) { /* בזיכרון בלבד */ }
      }
      if (cameBack()) restoreListScroll();
      loadViz(rows).then(function () {
        if (ext && ext.st.ai) buildDeck();   // ‏hf עם ai=1 - החפיסה אחרי שההדמיות ידועות
        renderFilter();
        // הכרטיס שעל המסך מקבל את שקופית ההדמיה שלו כשהזוג נטען, בלי לצייר אותו מחדש
        vizPrime();
      });
    });
  }
  if (window.supabase) start(); else window.addEventListener('load', start);
})();
