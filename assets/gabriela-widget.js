/* ==========================================================================
   חלונית גבריאלה הצפה — "צ'אט" באתר שממשיך בוואטסאפ
   --------------------------------------------------------------------------
   אין כאן צ'אט: כל כפתור הוא קישור wa.me לבוט הציבורי הקיים (whatsapp-webhook
   / public-agent.ts) עם הודעה מוקלדת מראש. החוויה של חלון שיחה באתר, והקשר
   נשאר בוואטסאפ — שם גבריאלה יכולה לחזור לגולש/ת עם התאמות.

   נטען כך (‏defer, בסוף ה-body):
     <script defer src="/assets/gabriela-widget.js" data-page="home"></script>
   ‏data-page הוא תג המקור שנכנס להודעה ("[site:home]"). הערכים חייבים להופיע
   ב-SITE_TAGS ב-whatsapp-webhook/index.ts — ‏scripts/check_bot_entry.py מצליב.

   מה נשבר בשקט, ולכן כתוב כאן:
   * **המספר והקישור רק דרך ShukBot** (‏bot-link.js) — המתג ENABLED וקוד
     המודעה ("(מודעה google:x)") עוברים משם. כשהעוזרת כבויה אין חלונית.
   * **כל קישור נושא data-bot**, אחרת events.js סופר אותו כ-contact_agent.
     ‏data-bot-entry = ‏widget_<בחירה> — כך contact_bot אומר איזה כפתור נלחץ.
   * **בדף נכס ההודעה נושאת "(מזהה: <uuid>)"**, ו-public-agent.ts טוען את הנכס
     לפי המזהה לפני שהמודל עונה (‏askedPropertyOf).
   * **החלונית נפתחת רק בלחיצה.** בעבר היא נפתחה לבד, והסתירה בדפי נכס
     ותוצאות את מה שהגולש/ת קרא/ה. במקומה עולה בועית קטנה ליד הכפתור ל-4
     שניות (‏showTip), פעם אחת בביקור. **ולעולם לא מעל כרטיס הקשר**
     (‏CONTACT): חלונית פתוחה שכרטיס הקשר נכנס מתחתיה נסגרת, ובועית שהייתה
     נוחתת עליו לא עולה.
   * **הבועה זזה מפני מה שכבר יושב בפינה** — כפתור הנגישות בדף הבית, בועת
     הסוכן/ת והסרגל התחתון בדפי נכס/סוכן/משרד — **ונעלמת מעל טופס** בתחתית
     המסך (‏AVOID) ובזמן הקלדה בשדה בדף, כדי לא להסתיר את מה שהגולש/ת ממלא/ת.
   ‏docs/gabriela-widget.md.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__gabWidget) return;
  window.__gabWidget = true;

  var script = document.currentScript;
  var PAGE = (script && script.getAttribute('data-page')) || 'page';
  var AUTO_KEY = 'gabWidgetAuto';   // הבועית כבר הוצגה (או החלונית נפתחה) בביקור הזה
  var AUTO_DELAY = 8000;
  var AUTO_SCROLL = 0.4;
  var TIP_MS = 4000;
  var TIP_TEXT = 'היי, אני גבריאלה 👋 צריכים עזרה?';
  var AVATAR = '/assets/gabriela-avatar.webp';
  /* טפסים שהבועה לא יושבת עליהם כשהם בתחתית המסך */
  var AVOID = '#ownerWizardForm, #buyerWizardForm, #inquiryForm, #ownerLeadForm, #mleadForm, #ssaForm, #vizCta';
  /* כרטיסי הקשר עם הסוכן/ת או המשרד - החלונית והבועית לא יושבות עליהם */
  var CONTACT = '.agent-card, #contactCard, #stickyBar, #waBubble';

  /* כפתורי הבחירה המהירה. ההודעה היא מה שגבריאלה מקבלת - כל אחת מהן היא
     דבר שהבוט עושה (search_properties, owner_lead, open_house_signup). */
  var CHOICES = [
    // התוויות ניטרליות (משימה 1 בבריף); ה-text שנשלח לבוט וה-entry לא השתנו
    { key: 'buy',   label: 'לקנות נכס',             text: 'היי גבריאלה, אני מחפש/ת דירה לקנייה' },
    { key: 'rent',  label: 'לשכור נכס',             text: 'היי גבריאלה, אני רוצה לשכור דירה' },
    { key: 'owner', label: 'למכור נכס',             text: 'היי גבריאלה, אני רוצה למכור או להשכיר נכס' },
    { key: 'fair',  label: 'יריד הבתים הפתוחים',     text: 'היי גבריאלה, אשמח לשמוע על יריד הבתים הפתוחים ללא עמלת תיווך' }
  ];
  var FREE_DEFAULT = 'היי גבריאלה, אשמח לעזרה';
  // ‏P1-P: התחומים לפי professionals.html (‏TYPE_PLURAL); "כל בעלי המקצוע" - בלי type
  var GW_PROS = [['mortgage_advisor', 'יועצי משכנתאות'], ['appraiser', 'שמאי מקרקעין'], ['real_estate_lawyer', 'עורכי דין מקרקעין'],
    ['architect', 'אדריכלים'], ['interior_designer', 'מעצבי פנים'], ['contractor', 'קבלני בנייה ושיפוצים'],
    ['planning_consultant', 'יועצי תכנון ובנייה'], ['surveyor', 'מודדים מוסמכים'], ['electrician', 'חשמלאים'],
    ['plumber', 'אינסטלטורים'], ['cleaning', 'חברות ניקיון'], ['', 'כל בעלי המקצוע']];
  /* תחום בלי אף בעל/ת מקצוע פעיל/ה לא מוצג, כדי שלא ינחתו על דף ריק. אותו מקור כמו
     professionals.html (‏professional_cards_public). כשל - רק "כל בעלי המקצוע" */
  /* ‏P2-6: מקור אחד לכתובת ולמפתח הציבורי - window.SHUK_SB (‏home.js), ובדף שאינו מגדיר אותו
     ברירת המחדל כאן. אותו מפתח publishable שבכל הדפים */
  function sbConf() {
    var c = window.SHUK_SB || {};
    return { url: c.url || 'https://obookujgolazrwycsiyn.supabase.co', key: c.key || 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx' };
  }
  function sbGet(path) {
    var c = sbConf();
    return fetch(c.url + '/rest/v1/' + path, { headers: { apikey: c.key, Authorization: 'Bearer ' + c.key } })
      .then(function (r) { return r.ok ? r.json() : []; });
  }
  var prosTypesP = null;
  function prosTypes() {
    if (prosTypesP) return prosTypesP;
    prosTypesP = sbGet('professional_cards_public?select=advertiser_type&limit=500').then(function (rows) {
      var set = {};
      (rows || []).forEach(function (x) { if (x && x.advertiser_type) set[x.advertiser_type] = 1; });
      return set;
    }).catch(function () { return {}; });
    return prosTypesP;
  }
  /* ‏P0-1: יש לפחות פרויקט אחד באוויר? כשל = לא (השאלה על פרויקטים מדולגת) */
  var projectsLiveP = null;
  function projectsLive() {
    if (projectsLiveP) return projectsLiveP;
    projectsLiveP = sbGet('projects_public?select=id&limit=1').then(function (rows) { return !!(rows && rows.length); })
      .catch(function () { return false; });
    return projectsLiveP;
  }
  var PRO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg>';
  /* ‏P1-Q: דוגמאות שאלות שמוקלדות בשדה (v10). ניטרליות, בלי מספרים שמשתנים מיום ליום.
     הנוסח אושר בידי גבריאלה (28.10); ‏docs/qa/gab-hints-answers.md. ‏when: השאלה מוצגת רק
     כשיש בפועל שמאי/ת פעיל/ה או פרויקט באוויר - בלי שינוי קוד כשהם מגיעים */
  var GW_HINTS = [
    { k: 'buy4',  t: 'דירת 4 חדרים בעפולה עד 1.5 מיליון?' },
    { k: 'rent',  t: 'מה יש להשכרה במרכז עפולה?' },
    { k: 'value', t: 'כמה שווה הדירה שלי?' },
    { k: 'nofee', t: 'יש נכסים בלי עמלת תיווך?' },
    { k: 'viz',   t: 'אפשר לראות הדמיה של הנכס משופץ?' },
    { k: 'house', t: 'מחפשים בית פרטי בעמק' },
    { k: 'shop',  t: 'חנות להשכרה בעפולה' },
    { k: 'appr',  t: 'רוצים להתייעץ עם שמאי', when: 'appraiser' },
    { k: 'proj',  t: 'פרויקטים חדשים בעפולה עילית', when: 'projects' },
    { k: 'balc',  t: 'דירה עם מרפסת וחניה' }
  ];
  /* הנוסח למעלה הוא של שוק ברירת המחדל (עפולה והעמק), כפי שאושר. בשוק אחר
     (‏/tel-aviv, /ramat-gan) השאלות על עפולה מטעות - "דירת 4 חדרים בעפולה"
     למי שגולש/ת בתל אביב. שם העיר מתחלף בעיר הראשית של השוק (‏places[0]
     ב-markets.js), והתקציב יורד, כי 1.5 מיליון בעפולה אינו 1.5 מיליון בתל
     אביב. המפתח (k) נשאר, ולכן hint_index במדידה יציב. */
  var GW_HINTS_MARKET = {
    buy4:  function (city) { return 'מחפשים דירת 4 חדרים ב' + city; },
    rent:  function (city) { return 'מה יש להשכרה במרכז ' + city + '?'; },
    house: function () { return 'מחפשים בית פרטי או דירת גן באזור'; },
    shop:  function (city) { return 'חנות להשכרה ב' + city; },
    proj:  function (city) { return 'פרויקטים חדשים ב' + city; }
  };
  function marketHint(h) {
    var m = window.CityContext && window.CityContext.market && window.CityContext.market();
    if (!m || m.isDefault || !GW_HINTS_MARKET[h.k]) return h;
    var city = (m.places && m.places[0]) || m.city || m.label;
    return { k: h.k, t: GW_HINTS_MARKET[h.k](city), when: h.when };
  }
  function hintIndex(h) {
    for (var i = 0; i < GW_HINTS.length; i++) if (GW_HINTS[i].k === h.k) return i;
    return -1;
  }
  /* השאלות שעברו את תנאי ה-when. עד שהבדיקות חוזרות - רק אלה שאין להן תנאי */
  var hintsLiveP = null;
  function liveHints() {
    if (hintsLiveP) return hintsLiveP;
    hintsLiveP = Promise.all([prosTypes(), projectsLive()]).then(function (r) {
      var ok = { appraiser: !!r[0].appraiser, projects: !!r[1] };
      return GW_HINTS.filter(function (h) { return !h.when || ok[h.when]; });
    }).catch(function () { return GW_HINTS.filter(function (h) { return !h.when; }); });
    return hintsLiveP;
  }
  /* הנוסח לשוק מחושב בזמן הקריאה ולא נשמר ברשימה: אם השוק נפתר אחרי
     שהרשימה כבר נבנתה, הגולש/ת בתל אביב לא נשאר/ת עם שאלות על עפולה. */
  function hintWording(h) { return h ? marketHint(h).t : ''; }
  /* ‏surface של אירועי הווידג'ט: שם הדף בלי סיומת ("home" לדף הבית) */
  function surfaceName() {
    var p = location.pathname.replace(/^\/+|\.html$|\/+$/g, '');
    p = p.split('/')[0];
    return !p || p === 'index' ? 'home' : p;
  }

  /* ---------- v10 (‏html.beta-hero בלבד): שיחה קצרה בתוך האתר ----------
     בחירה מהירה לא פותחת וואטסאפ: היא מוסיפה בועה של הגולש/ת, שלוש נקודות
     של הקלדה, ואת התשובה של גבריאלה - לפעמים עם כפתור לגלישה בהחלקה. "המשך
     בוואטסאפ" (הכפתור הירוק היחיד) לוקח את ההודעה של הבחירה האחרונה, עם אותו
     data-bot-entry, כך שהבוט מקבל בדיוק את מה שקיבל קודם. אין כאן שליחה לשרת.
     ‏GAB_SWIPE_CHIP: הבחירה החמישית, "רוצים לגלות נכסים בהחלקה?". כבויה מ-28.10 (החלטת תומר, אישור גבריאלה):
     כפולה לתשובות "לקנות"/"לשכור", שכבר מציעות "גלו נכסים בהחלקה". */
  var GAB_SWIPE_CHIP = false;
  var V10_TITLE = 'גבריאלה · עוזרת הנדל״ן החכמה';
  var V10_TIP = 'צריכים עזרה למצוא? אני כאן 👋';
  var V10_TIP_DELAY = 20000;
  /* דף תוצאות = דף הבית עם סינון בכתובת. רק שם עולה הבועית, ולעולם לא בדף נכס */
  var RESULTS_PARAMS = ['deal', 'ptype', 'q', 'rooms', 'maxPrice'];
  /* כרטיסי נכס ומחירים - הבועית לא יושבת עליהם */
  var CARDS = '.prop-card, [data-property-card], .sr-row, .sr-price';
  var TYPING_MS = 900;
  /* "לרוב הנכסים יש הדמיה" - רק כשזה נכון: ‏window.ShukViz.coverage (חלק הנכסים הפעילים
     בשוק שיש להם הדמיה, home.js / swipe.js) לפחות חצי. בלי נתון - בלי המשפט */
  function vizMost() { var v = window.ShukViz; return !!(v && v.total && v.coverage >= 0.5); }
  function v10Reply(key) {
    var mkt = (window.CityContext && window.CityContext.label && window.CityContext.label()) || 'עפולה והעמק';
    var viz = vizMost() ? ' ולרוב הנכסים יש ✨ הדמיית AI שמראה איך הם יכולים להיראות.' : '';
    return {
      buy: { text: 'מעולה! ספרו לי עיר וחדרים ואשלח התאמות. בינתיים, רוצים לגלות נכסים למכירה בהחלקה?' + viz, cta: 'גלו נכסים למכירה בהחלקה', href: '/swipe?deal=sale' },
      rent: { text: 'בכיף! באיזו שכונה ועד כמה בחודש? אפשר גם להתחיל מהחלקה מהירה על כל השכירויות.' + viz, cta: 'גלו שכירויות בהחלקה', href: '/swipe?deal=rent' },
      owner: { text: 'אחבר אתכם למשרד תיווך מוביל באזור, כולל הערכת שווי חינם והדמיית AI לנכס שלכם.' },
      // ‏?fair=1 - ‏swipe.js מסנן לנכסים שביריד עכשיו
      fair: { text: 'ביריד יש דירות ב' + mkt + ' ללא עמלת תיווך, לזמן מוגבל. רוצים לעבור עליהן בהחלקה?', cta: 'להחליק על דירות היריד', href: '/swipe?deal=sale&fair=1' },
      // ‏P1-P: בלי בוט - קישורים לדפי בעלי המקצוע לפי תחום
      pro: { text: 'באיזה תחום תרצו עזרה?', pros: true },
      swipe: { text: vizMost() ? 'יאללה! ימינה שומרים, שמאלה מדלגים, ולרוב הנכסים יש ✨ הדמיה.' : 'יאללה! ימינה שומרים, שמאלה מדלגים.', cta: 'התחילו להחליק', href: '/swipe' }
    }[key];
  }

  var ctx = window.gabWidgetContext || null;   // ‏{ property: {...} } מ-property.js

  function storageGet(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } }
  function storageSet(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) { /* בלי אחסון - רק לדף הזה */ } }

  /* תג השוק אחרי תג המקור: "[region:tel-aviv]" - השוק שהדף מציג (‏CityContext),
     כדי שגבריאלה תדע מאיזה אזור הפונה ותציג את עצמה נכון (‏regionLabelOf
     ב-index.ts מוריד אותו מהטקסט). בלי CityContext - בלי תג, והבוט עונה כללי. */
  function regionTag() {
    var m = window.CityContext && window.CityContext.market && window.CityContext.market();
    return m && m.slug ? ' [region:' + m.slug + ']' : '';
  }

  /* תג המקור בסוף ההודעה. ‏siteEntryOf ב-index.ts קורא אותו ומוריד אותו לפני
     שגבריאלה רואה את הטקסט. */
  function taggedHello(text) {
    return String(text || FREE_DEFAULT).trim() + ' [site:' + PAGE + ']' + regionTag();
  }

  function propertyLine(p) {
    var parts = [];
    if (p.title) parts.push(p.title);
    if (p.hood && (!p.title || p.title.indexOf(p.hood) < 0)) parts.push(p.hood);
    if (p.rooms && (!p.title || p.title.indexOf('חדר') < 0)) parts.push(p.rooms + ' חדרים');
    if (p.price) parts.push(p.price);
    return 'היי גבריאלה, אשמח לפרטים על הנכס: ' + parts.join(', ') + ' (מזהה: ' + p.id + ')';
  }

  function waHref(text) {
    return window.ShukBot.link(taggedHello(text));
  }

  /* ---------- סגנון ----------
     מוזרק לסוף ה-head, אחרי design-system.css, וכל כלל נושא #gabW — כדי
     שכללי הכפתורים והפינות של design-system לא יגברו עליו. */
  var CSS = [
    '#gabW{--gw-navy:#0e2a6b;--gw-ink:#1d2a44;--gw-muted:#4a5872;--gw-wa:#157a3c;--gw-wa-h:#106231;--gw-line:#e3e8f2;',
    '  --gw-bottom:calc(16px + env(safe-area-inset-bottom,0px));--gw-left:16px;font-family:inherit;direction:rtl}',
    'body:has(.a11y-fab) #gabW{--gw-bottom:calc(78px + env(safe-area-inset-bottom,0px));--gw-left:18px}',
    '@media(min-width:760px){body:has(#waBubble:not([hidden])) #gabW{--gw-bottom:calc(88px + env(safe-area-inset-bottom,0px))}}',
    'body.sticky-on #gabW{--gw-bottom:calc(90px + env(safe-area-inset-bottom,0px))}',
    '@media(max-width:600px){body:has(.a11y-fab) #gabW{--gw-bottom:calc(66px + env(safe-area-inset-bottom,0px));--gw-left:12px}',
    '  #gabW{--gw-left:12px}}',
    'body.map-is-open #gabW,body:has(#ssDock:not([hidden])) #gabW,body:has(.shuk-pwa.is-open) #gabW{display:none}',

    '#gabW .gw-bubble{position:fixed;left:var(--gw-left);bottom:var(--gw-bottom);z-index:205;width:60px;height:60px;padding:0;',
    '  border-radius:50%;border:3px solid #fff;background:#fff1c9;cursor:pointer;box-shadow:0 10px 26px rgba(14,42,107,.35);',
    '  transition:transform .2s ease,opacity .2s ease,visibility .2s}',
    '#gabW .gw-bubble img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}',
    '#gabW .gw-bubble:hover{transform:translateY(-2px)}',
    '#gabW .gw-bubble:focus-visible,#gabW .gw-panel :focus-visible{outline:3px solid #f2b705;outline-offset:2px}',
    '#gabW .gw-dot{position:absolute;bottom:1px;right:1px;width:15px;height:15px;border-radius:50%;background:#25d366;border:2px solid #fff}',
    '#gabW.is-away .gw-bubble,#gabW.is-hidden .gw-bubble{opacity:0;visibility:hidden;transform:translateY(12px)}',
    '#gabW.is-open .gw-bubble{opacity:1;visibility:visible;transform:none}',

    '#gabW .gw-tip{position:fixed;left:calc(var(--gw-left) + 70px);bottom:calc(var(--gw-bottom) + 10px);z-index:205;',
    '  max-width:calc(100vw - var(--gw-left) - 90px);padding:9px 14px;border:0;border-radius:14px 14px 14px 4px;background:#fff;',
    '  color:var(--gw-ink);font:inherit;font-size:14.5px;font-weight:700;line-height:1.35;text-align:right;cursor:pointer;',
    '  box-shadow:0 8px 22px rgba(14,42,107,.25);opacity:0;visibility:hidden;transform:translateX(-8px);',
    '  transition:opacity .25s ease,transform .25s ease,visibility .25s}',
    '#gabW.is-tip .gw-tip{opacity:1;visibility:visible;transform:none}',
    '#gabW.is-open .gw-tip,#gabW.is-away .gw-tip,#gabW.is-hidden .gw-tip{opacity:0;visibility:hidden}',

    '#gabW .gw-panel{position:fixed;left:var(--gw-left);bottom:calc(var(--gw-bottom) + 72px);z-index:206;width:340px;',
    '  max-width:calc(100vw - 24px);max-height:calc(100vh - var(--gw-bottom) - 96px);overflow:auto;background:#fff;color:var(--gw-ink);',
    '  border-radius:18px;border:1px solid var(--gw-line);box-shadow:0 24px 50px -16px rgba(14,42,107,.5),0 4px 14px rgba(14,42,107,.12);',
    '  text-align:right;opacity:0;visibility:hidden;transform:translateY(14px);transition:opacity .25s ease,transform .25s ease,visibility .25s}',
    '#gabW.is-open .gw-panel{opacity:1;visibility:visible;transform:none}',
    '@media(max-width:600px){#gabW .gw-panel{left:12px;right:12px;width:auto;max-width:none}}',
    '#gabW .gw-head{display:flex;align-items:center;gap:10px;padding:12px 14px;background:var(--gw-navy);color:#fff;border-radius:17px 17px 0 0}',
    '#gabW .gw-head img{width:40px;height:40px;border-radius:50%;object-fit:cover;background:#fff1c9;flex:none}',
    '#gabW .gw-head b{display:block;font-size:16px;line-height:1.2}',
    '#gabW .gw-status{display:flex;align-items:center;gap:6px;font-size:13px;color:#d9e2f5}',
    '#gabW .gw-status i{width:8px;height:8px;border-radius:50%;background:#25d366;display:inline-block}',
    '#gabW .gw-x{margin-inline-start:auto;width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:#fff;',
    '  font-size:22px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}',
    '#gabW .gw-x:hover{background:rgba(255,255,255,.14)}',
    '#gabW .gw-body{padding:14px}',
    '#gabW .gw-msg{background:#f1f4f9;border-radius:4px 14px 14px 14px;padding:10px 12px;font-size:15px;line-height:1.5;margin:0 0 12px}',
    '#gabW .gw-choices{display:grid;gap:8px;margin:0 0 12px;padding:0;list-style:none}',
    '#gabW a.gw-choice{display:block;padding:10px 12px;border:1.5px solid var(--gw-navy);border-radius:999px;color:var(--gw-navy);',
    '  background:#fff;font-weight:700;font-size:15px;text-decoration:none;text-align:center;line-height:1.3}',
    '#gabW a.gw-choice:hover{background:var(--gw-navy);color:#fff}',
    '#gabW a.gw-choice.is-prop{background:var(--gw-navy);color:#fff}',
    '#gabW .gw-free{display:flex;flex-direction:column;gap:8px}',
    '#gabW .gw-free input{width:100%;box-sizing:border-box;min-height:44px;padding:10px 12px;border:1.5px solid #c9d2e3;border-radius:10px;',
    '  font:inherit;font-size:16px;color:var(--gw-ink);background:#fff}',
    '#gabW a.gw-go{display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;border-radius:999px;background:var(--gw-wa);',
    '  color:#fff;font-weight:700;font-size:16px;text-decoration:none}',
    '#gabW a.gw-go:hover{background:var(--gw-wa-h);color:#fff}',
    '#gabW a.gw-go svg{width:20px;height:20px;flex:none}',
    '#gabW .gw-note{margin:10px 0 0;font-size:12.5px;color:var(--gw-muted);text-align:center}',
    '@media(prefers-reduced-motion:reduce){#gabW .gw-bubble,#gabW .gw-panel,#gabW .gw-tip{transition:none}}',
    /* v10 (html.beta-hero בלבד) */
    'html.beta-hero body:has(.a11y-fab) #gabW{--gw-bottom:calc(16px + env(safe-area-inset-bottom,0px));--gw-left:16px}',
    '@media(max-width:600px){html.beta-hero body:has(.a11y-fab) #gabW{--gw-bottom:calc(12px + env(safe-area-inset-bottom,0px));--gw-left:12px}}',
    'html.beta-hero body.sticky-on #gabW{--gw-bottom:calc(90px + env(safe-area-inset-bottom,0px))}',
    '#gabW .gw-pill,#gabW .gw-min{display:none}',
    '@media(min-width:1024px){',
    '  #gabW.is-v10:not(.is-min) .gw-bubble{width:auto;height:64px;padding:0 18px 0 6px;border-radius:999px;border:2.5px solid #1a8a4a;',
    '    background:#fff;display:flex;align-items:center;gap:10px;flex-direction:row-reverse}',
    '  #gabW.is-v10:not(.is-min) .gw-bubble img{width:52px;height:52px;flex:none;background:#fff1c9}',
    '  #gabW.is-v10:not(.is-min) .gw-dot{right:auto;left:42px;bottom:6px}',
    '  #gabW.is-v10:not(.is-min) .gw-pill{display:flex;flex-direction:column;align-items:flex-start;text-align:right;line-height:1.25}',
    '  #gabW.is-v10 .gw-pill b{font-size:16px;color:#0d1b3d}',
    '  #gabW.is-v10 .gw-pill small{font-size:12.5px;color:#4a5060}',
    '  #gabW.is-v10:not(.is-min):not(.is-hidden):not(.is-away):not(.is-open) .gw-min{display:flex;position:fixed;z-index:207;',
    '    left:calc(var(--gw-left) - 6px);bottom:calc(var(--gw-bottom) + 46px);width:22px;height:22px;padding:0;border:1px solid #e3e8f2;',
    '    border-radius:50%;background:#fff;color:#0e2a6b;font-size:15px;line-height:1;align-items:center;justify-content:center;cursor:pointer;',
    '    box-shadow:0 2px 6px rgba(13,27,61,.2)}',
    '  #gabW.is-v10 .gw-min::before{content:"";position:absolute;inset:-11px}',
    '  #gabW.is-v10 .gw-min:focus-visible{outline:3px solid #c9a227;outline-offset:2px}',
    '  #gabW.is-v10 .gw-tip{left:calc(var(--gw-left) + 230px)}',
    '}',
    /* סבב 5 §3: בטלפון ✕ בפינה העליונה של הבועה (רחוק מקצה המסך), ומזעור ללשונית צרה בקצה */
    '@media(max-width:1023px){',
    '  #gabW.is-v10:not(.is-min):not(.is-hidden):not(.is-away):not(.is-open) .gw-min{display:flex;position:fixed;z-index:207;',
    '    left:calc(var(--gw-left) + 44px);bottom:calc(var(--gw-bottom) + 42px);width:22px;height:22px;padding:0;border:1px solid #e3e8f2;',
    '    border-radius:50%;background:#fff;color:#0e2a6b;font-size:15px;line-height:1;align-items:center;justify-content:center;cursor:pointer;',
    '    box-shadow:0 2px 6px rgba(13,27,61,.2)}',
    '  #gabW.is-v10 .gw-min::before{content:"";position:absolute;inset:-11px}',
    '  #gabW.is-v10 .gw-min:focus-visible{outline:3px solid #c9a227;outline-offset:2px}',
    /* ‏gabi-tab (31.10): הלשונית הנראית נשארת 18px בקצה, אבל אזור הלחיצה 44×56, ממורכז כ-28px מהקצה - מחוץ
       לאזור של מחוות "חזרה" באנדרואיד, שבלעה את הנגיעה בקצה. לכן ‏overflow:visible, והתמונה נחתכת ב-clip-path */
    '  #gabW.is-v10.is-min .gw-bubble{left:0;width:18px;height:44px;border:0;border-radius:0 10px 10px 0;overflow:visible;touch-action:manipulation;',
    '    box-shadow:inset 0 0 0 2px #c9a227,2px 2px 8px rgba(13,27,61,.25)}',
    '  #gabW.is-v10.is-min .gw-bubble::before{content:"";position:absolute;left:6px;top:50%;width:44px;height:56px;transform:translateY(-50%)}',
    '  #gabW.is-v10.is-min .gw-bubble img{width:44px;height:44px;max-width:none;object-fit:cover;object-position:30% 10%;margin-left:-13px;',
    '    clip-path:inset(0 13px 0 13px round 0 10px 10px 0)}',
    '  #gabW.is-v10.is-min .gw-dot{display:none}',
    '}',
    '@media(min-width:1024px){#gabW.is-v10.is-min .gw-bubble{width:44px;height:44px;border:0;box-shadow:0 0 0 2.5px #c9a227,0 6px 16px rgba(14,42,107,.3)}',
    '#gabW.is-v10.is-min .gw-dot{width:11px;height:11px}}',
    '#gabW.is-v10.is-min .gw-panel{bottom:calc(var(--gw-bottom) + 56px)}',
    '#gabW.is-v10.is-min .gw-tip{opacity:0;visibility:hidden}',
    /* v10: בועה של 56px בטלפון, והשיחה הקצרה בתוך החלונית */
    '#gabW.is-v10 .gw-bubble{width:56px;height:56px;border-width:2px}',
    '#gabW.is-v10 .gw-tip{display:flex;align-items:flex-start;gap:8px;padding:8px 12px 8px 8px;cursor:default}',
    '@media(max-width:1023px){#gabW.is-v10 .gw-tip{left:calc(var(--gw-left) + 66px)}}',
    '#gabW .gw-tip-t{all:unset;flex:1;cursor:pointer;font:inherit;font-size:14px;font-weight:700;line-height:1.35;color:var(--gw-ink)}',
    '#gabW .gw-tip-x{position:relative;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:50%;background:#f1f4f9;color:var(--gw-navy);',
    '  font:inherit;font-size:15px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}',
    '#gabW .gw-tip-x::before{content:"";position:absolute;inset:-10px}',
    '#gabW .gw-tip :focus-visible{outline:3px solid #c9a227;outline-offset:2px}',
    '#gabW .gw-conv{display:flex;flex-direction:column;gap:8px;margin:0 0 12px}',
    '#gabW .gw-conv:empty{display:none}',
    '#gabW .gw-me{align-self:flex-start;max-width:85%;margin:0;padding:8px 12px;border-radius:14px 14px 14px 4px;background:#eaf0fb;color:#0d1b3d;font-size:13px;line-height:1.5;font-weight:600}',
    '#gabW .gw-reply,#gabW .gw-typing{align-self:flex-end;max-width:88%;padding:9px 12px;border:1px solid var(--gw-line);border-radius:14px 14px 4px 14px;background:#fff;color:var(--gw-ink)}',
    '#gabW .gw-reply p{margin:0;font-size:13px;line-height:1.5}',
    '#gabW a.gw-cta{display:inline-flex;align-items:center;justify-content:center;gap:6px;margin-top:8px;min-height:40px;padding:0 14px;border-radius:12px;',
    '  background:var(--gw-navy);color:#fff;font-weight:800;font-size:13.5px;text-decoration:none}',
    '#gabW a.gw-cta:hover{background:#0a1f52;color:#fff}',
    '#gabW .gw-typing{display:inline-flex;gap:4px;align-items:center}',
    '#gabW .gw-typing i{width:6px;height:6px;border-radius:50%;background:#8a93a8;animation:gwDot 1s ease-in-out infinite}',
    '#gabW .gw-typing i:nth-child(2){animation-delay:.15s}#gabW .gw-typing i:nth-child(3){animation-delay:.3s}',
    '@keyframes gwDot{0%,60%,100%{opacity:.35;transform:none}30%{opacity:1;transform:translateY(-3px)}}',
    '#gabW button.gw-choice{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:42px;padding:9px 12px;',
    '  border:1.5px solid var(--gw-navy);border-radius:999px;background:#fff;color:var(--gw-navy);font:inherit;font-weight:700;font-size:15px;line-height:1.3;cursor:pointer}',
    '@media(hover:hover){#gabW button.gw-choice:hover{background:var(--gw-navy);color:#fff}}',
    '#gabW button.gw-choice svg{width:18px;height:18px;flex:none}',
    '#gabW button.gw-choice.is-swipe{border-width:2px;background:rgba(14,42,107,.06)}',
    '@media(hover:hover){#gabW button.gw-choice.is-swipe:hover{background:var(--gw-navy);color:#fff}}',
    '@media(prefers-reduced-motion:reduce){#gabW .gw-typing i{animation:none;opacity:.7}}',
    /* v10: כותרת קבועה עם ×, גלילה רק בגוף השיחה, ושורת וואטסאפ קבועה למטה */
    '#gabW.is-v10 .gw-panel{display:flex;flex-direction:column;overflow:hidden}',
    '#gabW.is-v10 .gw-head{flex:none}',
    '#gabW.is-v10 .gw-body{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding-bottom:6px}',
    '#gabW .gw-foot{flex:none;padding:10px 14px 12px;border-top:1px solid var(--gw-line);background:#fff;border-radius:0 0 17px 17px}',
    '#gabW .gw-foot .gw-note{margin-top:6px}',
    '@media(max-width:600px){#gabW.is-v10 .gw-panel{max-height:min(72dvh,580px);bottom:var(--gw-bottom)}',
    '  #gabW.is-v10.is-open .gw-bubble{display:none}}',
    '@media(min-width:601px){#gabW.is-v10 .gw-panel{width:360px;max-height:min(620px,calc(100dvh - 120px))}}',
    /* אחרי הבחירה הראשונה: שורה אחת של צ'יפים קטנים שנגללת לרוחב */
    /* ‏P1-A: רשת של שתי עמודות, לפני הבחירה הראשונה ואחריה - שורה אחת נגללת לרוחב הסתירה
       צ'יפים מחוץ לפאנל. "רוצים לגלות נכסים בהחלקה?" והנכס שבדף - שורה מלאה */
    '#gabW.is-v10 .gw-choices{grid-template-columns:1fr 1fr;overflow:visible}',
    '#gabW.is-v10 .gw-choices li.gw-full{grid-column:1/-1}',
    '#gabW.is-v10 .gw-choice{white-space:normal;min-height:44px;width:100%;box-sizing:border-box}',
    '#gabW .gw-choices.is-compact{gap:6px;margin:0;padding:2px 0}',
    '#gabW .gw-choices.is-compact .gw-choice{min-height:44px;padding:6px 10px;font-size:13px;border-width:1.5px}',
    '#gabW .gw-choices.is-compact .gw-choice svg{width:15px;height:15px}',
    '#gabW .gw-pros{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0 0;padding:0;list-style:none}',
    /* מספר אי-זוגי של תחומים (הרשימה דינמית): האחרון בשורה מלאה, בלי תא ריק */
    '#gabW .gw-pros>li:last-child:nth-child(odd){grid-column:1/-1}',
    '#gabW .gw-pro{display:flex;align-items:center;justify-content:center;min-height:44px;padding:6px 10px;border:1.5px solid var(--gw-navy);border-radius:12px;background:#fff;color:var(--gw-navy);font-weight:700;font-size:13.5px;text-align:center;text-decoration:none;line-height:1.3}',
    '#gabW .gw-pro:focus-visible{outline:3px solid #c9a227;outline-offset:2px}',
    '@media(hover:hover){#gabW .gw-pro:hover{background:var(--gw-navy);color:#fff}}',
    '#gabW .gw-inwrap{position:relative}',
    '#gabW .gw-type{position:absolute;inset-inline-start:13px;max-width:calc(100% - 26px);top:50%;transform:translateY(-50%);color:#6b7280;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:text;pointer-events:auto}',
    '#gabW .gw-type:not(.is-static)::after{content:"|";margin-inline-start:1px;animation:gwCaret 1s steps(1) infinite}',
    '@keyframes gwCaret{50%{opacity:0}}',
    '@media(prefers-reduced-motion:reduce){#gabW .gw-type::after{animation:none}}',
    '#gabW .gw-ex{display:flex;flex-direction:column;gap:8px}',
    '#gabW .gw-ex.is-old .gw-reply{display:none}',
    '#gabW .gw-ex.is-old .gw-me{opacity:.65}'
  ].join('\n');
  var CARDS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="3" width="12" height="16" rx="2.5"/><path d="M4.5 6.5v11A2.5 2.5 0 0 0 7 20h8"/></svg>';

  var WA_ICON = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.7-.3-1.4-.7-2-1.3-.5-.5-1-1.1-1.3-1.7-.1-.2 0-.4.1-.5l.4-.5.3-.5v-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.6.6-.9 1.4-.9 2.2.1.9.4 1.8 1 2.6 1.1 1.6 2.5 2.9 4.2 3.7.5.2.9.4 1.4.5.5.2 1 .2 1.5.1.6-.1 1.1-.5 1.4-1 .2-.3.2-.7.1-1-.1-.1-.3-.2-.5-.3z"/></svg>';

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    for (var k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    if (text) n.textContent = text;
    return n;
  }

  function waLink(cls, entry, text, label) {
    var a = el('a', { 'class': cls, href: waHref(text), target: '_blank', rel: 'noopener', 'data-bot': '1', 'data-bot-entry': entry }, label);
    return a;
  }

  function build() {
    var v10 = document.documentElement.classList.contains('beta-hero');
    var style = el('style', { id: 'gabWStyle' });
    style.textContent = CSS;
    document.head.appendChild(style);

    var root = el('div', { id: 'gabW', 'class': 'is-hidden', 'data-browse': 'gabriela' });

    var panel = el('div', { 'class': 'gw-panel', id: 'gabWPanel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'gabWTitle' });
    var head = el('div', { 'class': 'gw-head' });
    head.appendChild(el('img', { src: AVATAR, width: '40', height: '40', alt: '' }));
    var who = el('div');
    who.appendChild(el('b', { id: 'gabWTitle' }, v10 ? V10_TITLE : 'גבריאלה'));
    var status = el('span', { 'class': 'gw-status' });
    status.appendChild(el('i', { 'aria-hidden': 'true' }));
    status.appendChild(document.createTextNode('זמינה עכשיו בוואטסאפ'));
    who.appendChild(status);
    head.appendChild(who);
    var x = el('button', { type: 'button', 'class': 'gw-x', 'aria-label': 'סגירת החלונית' }, '×');
    head.appendChild(x);
    panel.appendChild(head);

    var body = el('div', { 'class': 'gw-body' });
    body.appendChild(el('p', { 'class': 'gw-msg' }, v10
      ? 'היי, אני גבריאלה, העוזרת החכמה של שוק הנדל״ן. אעזור לכם למצוא את הנכס הנכון. מה מחפשים?'
      : 'היי, אני גבריאלה, העוזרת החכמה של שוק הנדל״ן. אעזור לך למצוא את הנכס הנכון. מה מחפשים?'));
    // v10: השיחה הקצרה - בין הפתיח לבחירות, שנשארות מתחתיה
    var conv = el('div', { 'class': 'gw-conv', role: 'log', 'aria-live': 'polite', 'aria-label': 'השיחה עם גבריאלה' });
    if (v10) body.appendChild(conv);
    var list = el('ul', { 'class': 'gw-choices', 'aria-label': 'בחירה מהירה' });
    body.appendChild(list);

    var free = el('form', { 'class': 'gw-free', novalidate: '' });
    var input = el('input', { type: 'text', id: 'gabWText', maxlength: '300', autocomplete: 'off', enterkeyhint: 'send',
      placeholder: 'או כתבו לגבריאלה מה מחפשים', 'aria-label': 'הודעה לגבריאלה' });
    var go = waLink('gw-go', 'widget_free', FREE_DEFAULT, '');
    go.innerHTML = WA_ICON + '<span>המשך בוואטסאפ</span>';
    // ‏P1-Q: השכבה עם השאלה המוקלדת יושבת מעל השדה, ואינה משנה את ה-placeholder (קורא מסך)
    var inWrap = v10 ? el('div', { 'class': 'gw-inwrap' }) : null;
    var typeEl = v10 ? el('span', { 'class': 'gw-type', 'aria-hidden': 'true' }) : null;
    if (v10) { inWrap.appendChild(input); inWrap.appendChild(typeEl); free.appendChild(inWrap); }
    else free.appendChild(input);
    free.appendChild(go);
    // v10: הטקסט החופשי ו"המשך בוואטסאפ" בשורה קבועה בתחתית - לא נגללים עם השיחה
    var foot = v10 ? el('div', { 'class': 'gw-foot' }) : body;
    foot.appendChild(free);
    foot.appendChild(el('p', { 'class': 'gw-note' }, 'השיחה ממשיכה בוואטסאפ, וגבריאלה עונה מיד'));
    panel.appendChild(body);
    if (v10) panel.appendChild(foot);

    var BUBBLE_LABEL = v10 ? 'צ׳אט עם גבריאלה' : 'שיחה עם גבריאלה, העוזרת בוואטסאפ';
    var bubble = el('button', { type: 'button', 'class': 'gw-bubble', 'aria-expanded': 'false', 'aria-controls': 'gabWPanel',
      'aria-label': BUBBLE_LABEL });
    bubble.appendChild(el('img', { src: AVATAR, width: '60', height: '60', alt: '' }));
    bubble.appendChild(el('span', { 'class': 'gw-dot', 'aria-hidden': 'true' }));

    var tip, tipGo, tipX = null;
    if (v10) {
      // v10: הבועית נשארת עד ✕ או לחיצה, ולכן היא נגישה למקלדת
      tip = el('div', { 'class': 'gw-tip' });
      tipGo = el('button', { type: 'button', 'class': 'gw-tip-t' }, V10_TIP);
      tipX = el('button', { type: 'button', 'class': 'gw-tip-x', 'aria-label': 'סגירת ההודעה' }, '×');
      tip.appendChild(tipGo);
      tip.appendChild(tipX);
    } else {
      tip = tipGo = el('button', { type: 'button', 'class': 'gw-tip', tabindex: '-1', 'aria-hidden': 'true' }, TIP_TEXT);
    }

    root.appendChild(panel);
    root.appendChild(tip);
    root.appendChild(bubble);
    document.body.appendChild(root);

    /* ---------- v10 (רק עם html.beta-hero): גלולה במחשב, מזעור, והתקפלות ליד הפוטר ----------
       ‏✕ מקפל לאווטאר של 44px באותה פינה (לחיצה עליו פותחת כרגיל), נשמר
       לסשן (‏sk_gabi_min). כשהפוטר על המסך - אווטאר, בלי בועית, כדי שהשורה
       המשפטית תישאר קריאה. לעולם לא נעלמת לגמרי. */
    var manualMin = false, footerMin = false, restored = false;
    var desk = window.matchMedia('(min-width:1024px)');
    /* ‏/swipe בטלפון (סבב 5 §3): מתחילה כלשונית בקצה, כדי לא לשבת על הכרטיס */
    var swipePage = !!document.querySelector('body.sw-body');
    var MIN_KEY = swipePage ? 'sk_gabi_min_sw' : 'sk_gabi_min';   // ב-/swipe ההתחלה אחרת, ולכן מפתח משלו
    /* ‏gabi-tab (31.10): בטלפון, בתצוגת המועדפים של ‏/swipe - הבועה המלאה מעל הפס התחתון ולא הלשונית.
       המזעור של ההחלקה (‏sk_gabi_min_sw) לא חל שם; ✕ במועדפים ממזער רק את המועדפים, לביקור הזה */
    var LIKES_KEY = 'sk_gabi_min_sw_likes', likesMin = storageGet(LIKES_KEY) === '1';
    function likesView() { return swipePage && !desk.matches && document.body.getAttribute('data-view') === 'likes'; }
    function syncMin() {
      // ליד הפוטר: מזעור גם בטלפון (השורה המשפטית נשארת גלויה), אלא אם הוחזרה בביקור הזה
      var min = likesView() ? likesMin : manualMin || (footerMin && (desk.matches || !restored));
      root.classList.toggle('is-min', min);
      bubble.setAttribute('aria-label', min && !desk.matches ? 'פתיחת גבריאלה' : BUBBLE_LABEL);
      if (min) hideTip();
    }
    if (v10) {
      root.classList.add('is-v10');
      var pill = el('span', { 'class': 'gw-pill', 'aria-hidden': 'true' });
      pill.appendChild(el('b', null, 'גבריאלה'));
      pill.appendChild(el('small', null, 'עוזרת הנדל״ן החכמה'));
      bubble.appendChild(pill);
      var minBtn = el('button', { type: 'button', 'class': 'gw-min', 'aria-label': 'מזעור גבריאלה' }, '×');
      root.appendChild(minBtn);
      minBtn.addEventListener('click', function () {
        if (likesView()) { likesMin = true; storageSet(LIKES_KEY, '1'); syncMin(); bubble.focus(); return; }
        manualMin = true;
        storageSet(MIN_KEY, '1');
        syncMin();
        bubble.focus();
      });
      var st0 = storageGet(MIN_KEY);
      manualMin = st0 === '1' || (swipePage && !desk.matches && st0 !== '0');
      restored = st0 === '0';
      /* בטלפון לחיצה על הלשונית מחזירה את הבועה (ב-/swipe היא פותחת את השיחה, כמו הבועה) */
      bubble.addEventListener('click', function (e) {
        if (desk.matches || swipePage || !root.classList.contains('is-min')) return;
        e.stopImmediatePropagation();
        manualMin = false; restored = true;
        storageSet(MIN_KEY, '0');
        syncMin();
      }, true);
      if (swipePage && 'MutationObserver' in window) {
        new MutationObserver(syncMin).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
      }
      var feet = document.querySelectorAll('footer');
      var foot = document.querySelector('footer.site') || feet[feet.length - 1];
      if (foot && 'IntersectionObserver' in window) {
        new IntersectionObserver(function (en) { footerMin = en[0].isIntersecting; syncMin(); }, { threshold: 0 }).observe(foot);
      }
      // תמונה שנכשלה: הגזירה על רקע קרם, אף פעם לא תמונה שבורה
      Array.prototype.forEach.call(root.querySelectorAll('img'), function (im) {
        im.addEventListener('error', function once() {
          im.removeEventListener('error', once);
          im.src = '/assets/gabriela-cutout-400.webp';
          im.style.background = '#f6f1e7';
        });
      });
      syncMin();
      // רשימת המועדפים נפתחת מהלב בכותרת (‏assets/likes-bubble.js), לא מכפתור צף מעל גבריאלה
    }

    function fillChoices() {
      list.innerHTML = '';
      var p = ctx && ctx.property;
      if (p && p.id) {
        var li = el('li', { 'class': 'gw-full' });
        li.appendChild(waLink('gw-choice is-prop', 'widget_property', propertyLine(p), 'פרטים על הנכס הזה'));
        list.appendChild(li);
      }
      CHOICES.forEach(function (c, i) {
        // ‏v10 בשתי עמודות: מספר בחירות אי-זוגי - האחרונה בשורה מלאה, בלי תא ריק לידה
        var li = el('li', v10 && CHOICES.length % 2 && i === CHOICES.length - 1 ? { 'class': 'gw-full' } : null);
        if (v10) li.appendChild(el('button', { type: 'button', 'class': 'gw-choice', 'data-pick': c.key }, c.label));
        else li.appendChild(waLink('gw-choice', 'widget_' + c.key, c.text, c.label));
        list.appendChild(li);
      });
      // ‏P1-P (v10): אחרי "יריד הבתים הפתוחים" - בעלי מקצוע, בלי וואטסאפ
      if (v10) {
        // ‏R5-9: בשורה מלאה - בחצי שורה הטקסט נשבר לשתי שורות ומשאיר חור
        var pl = el('li', { 'class': 'gw-full' });
        var pb = el('button', { type: 'button', 'class': 'gw-choice', 'data-pick': 'pro' });
        pb.innerHTML = PRO_ICON + '<span>התייעצות עם בעלי מקצוע</span>';
        pl.appendChild(pb);
        list.appendChild(pl);
      }
      // בדף ההחלקה עצמו אין טעם להציע החלקה
      if (v10 && GAB_SWIPE_CHIP && !/^\/swipe/.test(location.pathname)) {
        var sl = el('li', { 'class': 'gw-full' });
        var sb = el('button', { type: 'button', 'class': 'gw-choice is-swipe', 'data-pick': 'swipe' });
        sb.innerHTML = CARDS_ICON + '<span>רוצים לגלות נכסים בהחלקה?</span>';
        sl.appendChild(sb);
        list.appendChild(sl);
      }
      syncFree();
    }
    /* v10: בחירה מהירה - בועה של הגולש/ת, הקלדה, ואז התשובה. בלי וואטסאפ ובלי רשת */
    var lastPick = null;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* רק גוף השיחה נגלל - הכותרת וה-× נשארים על המסך. ‏P1-A: לא לתחתית (ההודעה האחרונה
       נחתכה מלמעלה), אלא לראש ההודעה האחרונה של גבריאלה; בזמן ההקלדה - לבועה של הגולש/ת */
    function scrollToLatest() {
      var mine = conv.querySelector('.gw-ex:last-child .gw-typing') ? conv.querySelector('.gw-ex:last-child .gw-me') : null;
      var replies = conv.querySelectorAll('.gw-reply');
      var last = mine || replies[replies.length - 1] || body.querySelector('.gw-msg');
      if (!last) return;
      body.scrollTop = Math.max(0, last.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 8);
    }
    function pick(key, label) {
      // בחירת ההחלקה אינה הודעה לבוט - וואטסאפ נשאר עם הבחירה הקודמת
      lastPick = CHOICES.filter(function (c) { return c.key === key; })[0] || lastPick;
      syncFree();
      // shukTrack ישירות ולא עוטף: check_gtm_container.py מוצא אירועים לפי השם הזה
      if (window.shukTrack) window.shukTrack('gab_quick_pick', { choice: key });
      // אחרי הבחירה הראשונה: הבחירות הופכות לשורה אחת קטנה, ורק שתי השיחות האחרונות פתוחות
      list.classList.add('is-compact');
      var ex = el('div', { 'class': 'gw-ex' });
      ex.appendChild(el('p', { 'class': 'gw-me' }, label));
      var typing = el('div', { 'class': 'gw-typing', 'aria-label': 'גבריאלה מקלידה' });
      typing.innerHTML = '<i></i><i></i><i></i>';
      ex.appendChild(typing);
      conv.appendChild(ex);
      var exs = conv.querySelectorAll('.gw-ex');
      for (var i = 0; i < exs.length - 2; i++) exs[i].classList.add('is-old');
      scrollToLatest();
      setTimeout(function () {
        var r = v10Reply(key);
        var box = el('div', { 'class': 'gw-reply' });
        box.appendChild(el('p', null, r.text));
        if (r.cta) {
          var a = el('a', { 'class': 'gw-cta', href: r.href, 'data-swipe-via': 'gabriela' }, r.cta);
          box.appendChild(a);
        }
        if (r.pros) {
          var ul = el('ul', { 'class': 'gw-pros', 'aria-label': 'תחומי בעלי המקצוע' });
          box.appendChild(ul);
          prosTypes().then(function (active) {
            GW_PROS.filter(function (x) { return !x[0] || active[x[0]]; }).forEach(function (x) {
              var li = el('li');
              li.appendChild(el('a', { 'class': 'gw-pro', href: '/professionals' + (x[0] ? '?type=' + x[0] : ''), 'data-pro-type': x[0] || 'all' }, x[1]));
              ul.appendChild(li);
            });
            scrollToLatest();
          });
        }
        typing.replaceWith(box);
        scrollToLatest();
      }, reduceMotion ? 0 : TYPING_MS);
    }
    if (v10) {
      list.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('button[data-pick]');
        if (b) pick(b.getAttribute('data-pick'), b.textContent.trim());
      });
      /* הכפתור הכחול: ‏gab_swipe_cta (הסדרה הקיימת), ומחוץ ל-/swipe גם swipe_start עם
         ‏via: gabriela - מ-1.11.2026 ‏swipe_start נספר בלחיצה שמובילה להחלקה, והסינון
         בתוך ההחלקה שולח swipe_filter_apply. בדף /swipe עצמו הכפתור מחיל את הסינון
         במקום (‏window.SwipeApp) ולא טוען את הדף מחדש, ולכן אינו התחלה */
      conv.addEventListener('click', function (e) {
        var pa = e.target.closest && e.target.closest('a.gw-pro');
        if (pa && window.shukTrack) { window.shukTrack('gab_pro_pick', { type: pa.getAttribute('data-pro-type') }); return; }
        var a = e.target.closest && e.target.closest('a.gw-cta');
        if (!a) return;
        var q = new URLSearchParams((a.getAttribute('href') || '').split('?')[1] || '');
        var region = (window.CityContext && window.CityContext.market && (window.CityContext.market() || {}).slug) || '';
        if (window.shukTrack) window.shukTrack('gab_swipe_cta', { deal: q.get('deal') || '', region: region });
        // בדף הבית home.js סופר כל a[data-swipe-via] (כולל הכפתור הזה) - שם לא סופרים פעמיים
        if (window.shukTrack && !window.__homeSwipeStart && !/^\/swipe/.test(location.pathname)) {
          var gs = { deal: q.get('deal') || '', region: region, via: 'gabriela' };
          if (q.get('fair') === '1') gs.fair = 1;
          window.shukTrack('swipe_start', gs);
        }
        if (/^\/swipe/.test(location.pathname) && window.SwipeApp && window.SwipeApp.apply) {
          e.preventDefault();
          setOpen(false);
          window.SwipeApp.apply({ deal: q.get('deal') || '', fair: q.get('fair') === '1' });
        }
      });
    }
    /* הקישור של "המשך בוואטסאפ" מתעדכן בכל הקלדה, כדי שהלחיצה תהיה לחיצה
       רגילה על <a> - נספרת ב-events.js ונפתחת כקישור ולא כ-window.open
       (שחוסם חלונות קופצים חוסם). בדף נכס הנכס מצורף גם להודעה החופשית. */
    function syncFree() {
      var t = input.value.trim();
      var p = ctx && ctx.property;
      var msg = t ? 'היי גבריאלה, ' + t : FREE_DEFAULT;
      if (p && p.id) msg += ' (לגבי הנכס: ' + (p.title || '') + ', מזהה: ' + p.id + ')';
      // v10: בלי טקסט חופשי - ההודעה והכניסה של הבחירה האחרונה, כמו שהבוט קיבל אותן קודם
      var entry = 'widget_free';
      if (!t && lastPick) { msg = lastPick.text; entry = 'widget_' + lastPick.key; }
      go.setAttribute('data-bot-entry', entry);
      go.href = waHref(msg);
    }
    fillChoices();
    input.addEventListener('input', syncFree);

    /* ---------- ‏P1-Q: מכונת כתיבה בשדה ----------
       הקלדה 45ms לתו, השהייה 1.8 שניות, מחיקה 25ms לתו, הפסקה 0.4 שניות. טיימר אחד, רץ רק
       כשהחלונית פתוחה, הדף גלוי, השדה ריק ובלי פוקוס. ‏reduced-motion: שאלה אחת קבועה. */
    var hint = { on: false, t: 0, order: [], i: 0, txt: '', pos: 0, phase: 'type', seen: false, list: null };
    function hintOrder() {
      var list = hint.list || [];
      var idx = list.map(function (_, i) { return i; });
      for (var k = idx.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)); var tmp = idx[k]; idx[k] = idx[j]; idx[j] = tmp; }
      // בעמודי שכירות, מסחרי ופרויקטים - השאלה שמתאימה לעמוד קודם, אם היא עברה את ה-when
      var q = location.search + location.pathname;
      var key = /deal=rent/.test(q) ? 'rent' : /commercial/.test(q) ? 'shop' : /projects/.test(q) ? 'proj' : '';
      var fi = -1;
      list.forEach(function (h, i) { if (h.k === key) fi = i; });
      var first = fi >= 0 ? [fi] : [];
      return first.concat(idx.filter(function (x) { return first.indexOf(x) < 0; }));
    }
    function hintText(n) { var h = hint.list && hint.list[hint.order[n]]; return hintWording(h); }
    function hintCanRun() { return v10 && open && !document.hidden && !input.value && document.activeElement !== input; }
    function hintTick() {
      hint.t = 0;
      if (!hintCanRun()) { hintStop(); return; }
      var full = hintText(hint.i);
      var delay = 45;
      if (hint.phase === 'type') {
        hint.pos++;
        if (hint.pos >= full.length) { hint.phase = 'hold'; delay = 1800; }
      } else if (hint.phase === 'hold') { hint.phase = 'erase'; delay = 25; }
      else if (hint.phase === 'erase') {
        hint.pos--; delay = 25;
        if (hint.pos <= 0) { hint.phase = 'pause'; delay = 400; }
      } else {
        hint.phase = 'type'; hint.pos = 0;
        hint.i = (hint.i + 1) % hint.order.length;
        if (hint.i === 0) hint.order = hintOrder();
      }
      typeEl.textContent = hintText(hint.i).slice(0, hint.pos);
      hint.t = setTimeout(hintTick, delay);
    }
    function hintStart() {
      if (!v10 || hint.on || !hintCanRun()) return;
      // הרשימה נקבעת פעם אחת, אחרי שתי הבדיקות (שמאים, פרויקטים)
      if (!hint.list) { liveHints().then(function (l) { hint.list = l; hintStart(); }); return; }
      if (!hint.list.length) return;
      hint.on = true; hint.seen = true;
      if (!hint.order.length) hint.order = hintOrder();
      input.setAttribute('placeholder', '');
      typeEl.hidden = false;
      if (reduceMotion) { typeEl.textContent = hintText(0); typeEl.classList.add('is-static'); return; }
      hint.phase = 'type'; hint.pos = 0;
      hint.t = setTimeout(hintTick, 400);
    }
    function hintStop() {
      if (!v10) return;
      clearTimeout(hint.t); hint.t = 0; hint.on = false;
      typeEl.hidden = true;
      input.setAttribute('placeholder', 'כתבו לגבריאלה…');
    }
    if (v10) {
      input.addEventListener('focus', hintStop);
      input.addEventListener('input', hintStop);
      input.addEventListener('blur', function () { setTimeout(hintStart, 600); });
      document.addEventListener('visibilitychange', function () { if (document.hidden) hintStop(); else hintStart(); });
      // לחיצה על השאלה ממלאת אותה בשדה
      typeEl.addEventListener('mousedown', function (e) {
        e.preventDefault();
        var h = hint.list && hint.list[hint.order[reduceMotion ? 0 : hint.i]];
        if (!h) return;
        hintStop();
        // הנוסח המדויק של GW_HINTS (או של GW_HINTS_MARKET בשוק אחר), בלי תוספת:
        // גבריאלה מזהה כך שיחות שהתחילו משאלה לדוגמה (docs/qa/gab-hints-answers.md)
        input.value = hintWording(h);
        syncFree();
        input.focus();
        // ‏hint_index: המקום ב-GW_HINTS (לא ברשימה המסוננת), כדי שהמספר יציב
        if (window.shukTrack) window.shukTrack('gab_hint_click', { hint_index: hintIndex(h) });
      });
    }
    free.addEventListener('submit', function (e) { e.preventDefault(); syncFree(); go.click(); });
    /* ‏P0-4: טקסט חופשי שיוצא לוואטסאפ - האם הגולש/ת ראה/תה שאלה לדוגמה. בסיס לבדיקת 48
       השעות של גבריאלה. נורה לפני שהקישור נפתח (לחיצה על "המשך בוואטסאפ" או Enter) */
    go.addEventListener('click', function () {
      if (!input.value.trim()) return;
      if (window.shukTrack) window.shukTrack('gab_free_submit', { hint_seen: hint.seen ? 1 : 0, surface: surfaceName() });
    });

    /* ---------- פתיחה וסגירה ---------- */
    var open = false;
    var returnFocus = null;
    function setOpen(on, why, source) {
      if (on === open) return;
      open = on;
      if (on) hideTip();
      root.classList.toggle('is-open', on);
      if (on) setTimeout(hintStart, 300); else hintStop();
      bubble.setAttribute('aria-expanded', on ? 'true' : 'false');
      bubble.setAttribute('aria-label', on ? 'סגירת החלונית של גבריאלה' : BUBBLE_LABEL);
      if (on) {
        storageSet(AUTO_KEY, '1');
        // shukTrack ישירות ולא עוטף: check_gtm_container.py מוצא אירועים לפי השם הזה.
        // ‏source רק מהפתיחה החיצונית (‏GabWidget.open, ה-hero של v10) - בלעדיה האירוע כמו קודם
        var params = { trigger: why };
        if (source) params.source = source;
        if (window.shukTrack) window.shukTrack('gab_widget_open', params);
        if (why === 'click') setTimeout(function () { var f = list.querySelector('a,button.gw-choice'); if (f) f.focus({ preventScroll: true }); }, 60);
        if (v10) requestAnimationFrame(scrollToLatest);
      }
      sync();
    }
    /* פתיחה מבחוץ: כרטיס גבריאלה ב-hero של v10 (‏assets/home.js). Escape וה-✕
       מחזירים את הפוקוס למי שפתח. מחזיר false כשאין חלונית (העוזרת כבויה). */
    window.GabWidget = {
      /* קישור wa.me לגבריאלה עם תג המקור (‏taggedHello) - "שליחת הרשימה לגבריאלה" ב-/swipe */
      link: function (text) { return waHref(text); },
      open: function (source) {
        returnFocus = document.activeElement;
        setOpen(true, 'click', source || 'external');
        return true;
      }
    };
    function closeAndFocus() {
      setOpen(false);
      var back = returnFocus;
      returnFocus = null;
      // ‏preventScroll: סגירה לא מקפיצה את הדף אל מי שפתח (כרטיס ה-hero בראש הדף)
      if (back && back.focus && document.contains(back) && back.offsetParent !== null) back.focus({ preventScroll: true });
      else bubble.focus({ preventScroll: true });
    }
    bubble.addEventListener('click', function () { returnFocus = null; setOpen(!open, 'click'); });
    tipGo.addEventListener('click', function () { returnFocus = null; setOpen(true, 'tip'); });
    if (tipX) tipX.addEventListener('click', function () { hideTip(); bubble.focus(); });
    x.addEventListener('click', closeAndFocus);
    document.addEventListener('keydown', function (e) {
      if (open && e.key === 'Escape') closeAndFocus();
    });
    // מעבר לוואטסאפ סוגר את החלונית - בחזרה לדף היא לא מחכה פתוחה
    root.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a[data-bot]')) setTimeout(function () { setOpen(false); }, 300);
    });

    /* ---------- מתי הבועה בצד ----------
       ‏heroOn: בדף הבית, כרטיס גבריאלה שב-hero כבר על המסך - הבועה מיותרת.
       ‏avoidOn: טופס יושב בתחתית המסך, שם הבועה הייתה מסתירה אותו.
       ‏typing: הקלדה בשדה בדף (בנייד המקלדת דוחפת הכול למטה). */
    var heroOn = false, avoidOn = false, typing = false;
    var avoiding = new Set();
    function sync() {
      root.classList.toggle('is-hidden', heroOn && !open);
      root.classList.toggle('is-away', !open && (avoidOn || typing));
    }
    // ‏v10 (‏html.beta-hero): הכרטיס הישן מוסתר, ו-[data-gab-hero] הוא מה שעל המסך
    var heroCta = PAGE === 'home' && (document.documentElement.classList.contains('beta-hero')
      ? document.querySelector('[data-gab-hero]')
      : document.querySelector('#gabCtaWrap .gab-cta'));
    if ('IntersectionObserver' in window) {
      if (heroCta) {
        heroOn = true;
        new IntersectionObserver(function (en) { heroOn = en[0].isIntersecting; sync(); maybeAuto(); }).observe(heroCta);
      }
      // רק רצועת 150 הפיקסלים התחתונה של המסך: שם יושבת הבועה
      var band = new IntersectionObserver(function (en) {
        en.forEach(function (x) { if (x.isIntersecting) avoiding.add(x.target); else avoiding.delete(x.target); });
        avoidOn = avoiding.size > 0;
        sync();
      }, { rootMargin: '-' + Math.max(0, window.innerHeight - 150) + 'px 0px 0px 0px' });
      Array.prototype.forEach.call(document.querySelectorAll(AVOID), function (f) { band.observe(f); });
    }
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      typing = !root.contains(t) && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && window.innerWidth <= 760;
      sync();
    });
    document.addEventListener('focusout', function () { typing = false; setTimeout(sync, 0); });

    /* ---------- כרטיס הקשר ----------
       ‏overlapsContact: האם המלבן נוגע בכרטיס קשר שעל המסך. חלונית פתוחה
       שכרטיס כזה נכנס מתחתיה (גלילה, סרגל תחתון שעלה) נסגרת. */
    function overlapsContact(node) {
      var r = node.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      var cards = document.querySelectorAll(CONTACT);
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        if (c.hidden || root.contains(c)) continue;
        var q = c.getBoundingClientRect();
        if (!q.width || !q.height) continue;
        if (q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) return true;
      }
      return false;
    }
    /* v10: הבועית לא יושבת על כרטיס נכס או על מחיר */
    function overlapsCard(node) {
      var r = node.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      var cards = document.querySelectorAll(CARDS);
      for (var i = 0; i < cards.length; i++) {
        var q = cards[i].getBoundingClientRect();
        if (q.width && q.height && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) return true;
      }
      return false;
    }
    var guardQueued = false;
    function guardContact() {
      if (guardQueued) return;
      guardQueued = true;
      requestAnimationFrame(function () {
        guardQueued = false;
        if (open && overlapsContact(panel)) setOpen(false);
        if (tipOn && (overlapsContact(tip) || (v10 && overlapsCard(tip)))) hideTip();
      });
    }
    window.addEventListener('scroll', guardContact, { passive: true });
    window.addEventListener('resize', guardContact);

    /* ---------- הבועית: פעם אחת בביקור, ל-4 שניות ----------
       אחרי 8 שניות או 40% גלילה, מה שקודם. בדף הבית - רק כשכרטיס גבריאלה
       שב-hero כבר לא על המסך, אחרת זה אותו דבר פעמיים. החלונית עצמה לא
       נפתחת לבד - רק לחיצה על הבועה או על הבועית. */
    var due = false, tipOn = false, tipTimer = 0;
    function hideTip() {
      tipOn = false;
      clearTimeout(tipTimer);
      root.classList.remove('is-tip');
    }
    function showTip() {
      storageSet(AUTO_KEY, '1');
      root.classList.add('is-tip');
      tipOn = true;
      if (overlapsContact(tip) || (v10 && overlapsCard(tip))) { hideTip(); return; }
      // v10: נשארת עד ✕, לחיצה, או עד שהיא נוגעת בכרטיס
      if (!v10) tipTimer = setTimeout(hideTip, TIP_MS);
    }
    /* v10: רק בדף תוצאות (דף הבית עם סינון בכתובת), אחרי 20 שניות, פעם בביקור */
    function resultsPage() {
      if (PAGE !== 'home') return false;
      var q = new URLSearchParams(location.search);
      return RESULTS_PARAMS.some(function (k) { return q.get(k); });
    }
    /* ב-/swipe שמגיע ממודעה ממומנת הבועית לא קופצת. הבועה עצמה נשארת.
       הכלל עצמו ב-window.ShukPaidSocial (swipe-first.js), לא עותק שני. */
    function paidSwipeLanding() {
      if (!document.body || !document.body.classList.contains('sw-body')) return false;
      return typeof window.ShukPaidSocial === 'function' && window.ShukPaidSocial();
    }
    function maybeAuto() {
      if (!due || open || tipOn || storageGet(AUTO_KEY) || heroOn || avoidOn || typing) return;
      if (paidSwipeLanding()) return;
      if (v10 && (!resultsPage() || root.classList.contains('is-min'))) return;
      showTip();
    }
    setTimeout(function () { due = true; maybeAuto(); }, v10 ? V10_TIP_DELAY : AUTO_DELAY);
    window.addEventListener('scroll', function () {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (!v10 && !due && h > 0 && window.scrollY / h >= AUTO_SCROLL) { due = true; }
      maybeAuto();
    }, { passive: true });

    /* דף נכס: property.js מודיע כשהנכס נטען */
    window.addEventListener('gabwidget:context', function () {
      ctx = window.gabWidgetContext || null;
      fillChoices();
    });

    sync();
  }

  function start() {
    if (!window.ShukBot || !window.ShukBot.enabled || !window.ShukBot.enabled()) return;
    build();
  }

  /* ‏bot-link.js נטען רק בחלק מהדפים. כשהוא חסר - טוענים אותו, ולא מעתיקים
     את המספר לכאן (מקור אמת יחיד). */
  function boot() {
    if (window.ShukBot) return start();
    var s = document.createElement('script');
    s.src = '/assets/bot-link.js';
    s.onload = start;
    document.head.appendChild(s);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
