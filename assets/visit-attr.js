/* ==========================================================================
   ייחוס ביקור ראשון - מקומי, בלי שליחה ל-GA4
   --------------------------------------------------------------------------
   /go/<code> מפנה לדף הבית עם utm_*. הדף שומר את החמישייה ב-localStorage
   ל-90 יום. ביקור ראשון מנצח. בטופס ליד או הרשמה השדות נכנסים לגוף
   הבקשה כ-visit_attr, והשרת כותב רק אותם.

   אין כאן שם, טלפון, מייל או כתובת. המפתח אינו נשלח ל-dataLayer.

   מזהי לחיצה פרסומיים (docs/click-tracking.md): gclid, gbraid, wbraid או
   fbclid בכתובת נשמרים ב-shukClickIds ל-90 יום. כאן הלחיצה האחרונה מנצחת:
   לחיצת גוגל חדשה מחליפה את שלושת ערכי גוגל, ולחיצת מטא את fbclid. בשליחה
   לאינטייק הם נכנסים לגוף כ-click_ids, יחד עם _fbp ו-_fbc מהעוגיות ועם
   event_id (UUID חדש לכל בקשה). הערכים אינם נדחפים ל-dataLayer ואינם
   נרשמים בקונסול. רק event_id יוצא ל-dataLayer, דרך takeEventId().
   ========================================================================== */
(function (global) {
  'use strict';

  /* טעינה שנייה של הקובץ (תגית בדף ועוד הזרקה מ-events.js) אינה מאתחלת מחדש:
     העטיפה על fetch שייכת לעותק הראשון, ועותק שני היה מחליף את ShukVisitAttr
     באובייקט ש-takeEventId שלו אינו רואה את הבקשות. */
  if (global.ShukVisitAttr && typeof global.ShukVisitAttr.takeEventId === 'function') return;

  var KEY = 'shukVisitAttr';
  var MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
  var SLUG = /^[a-z0-9][a-z0-9_-]{0,39}$/;
  var CLICK_KEY = 'shukClickIds';
  /* אותן תבניות כמו ב-_shared/visit-attr.ts ובאילוצים של ad_click_ids */
  var CLICK_ID = /^[A-Za-z0-9_-]{10,200}$/;
  var FBP = /^fb\.[0-2]\.[0-9]{10,13}\.[0-9]{5,20}$/;
  var FBC = /^fb\.[0-2]\.[0-9]{10,13}\.[A-Za-z0-9_-]{10,200}$/;
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var GOOGLE_KEYS = ['gclid', 'gbraid', 'wbraid'];
  var EVENT_ID_MAX_AGE_MS = 2 * 60 * 1000;
  var CRM_INTAKE = '/functions/v1/create-own-agency';
  /* אינטייקים שמקבלים ייחוס ומזהי לחיצה, אבל אינם דוחפים generate_lead או sign_up.
     ה-event_id שלהם אינו נדרך ל-takeEventId, כדי שאירוע אחר לא ייקח אותו. */
  var NO_EVENT = ['/functions/v1/newsletter-subscribe', '/functions/v1/developer-signup'];
  var INTAKES = [
    '/functions/v1/owner-lead-intake',
    '/functions/v1/property-inquiry-intake',
    '/functions/v1/agent-direct-inquiry-intake',
    '/functions/v1/mortgage-lead-intake',
    '/functions/v1/saved-search-intake',
    '/functions/v1/project-lead-intake',
    '/functions/v1/property-visualize',
    '/functions/v1/agency-signup',
    '/functions/v1/create-own-agency',
    '/functions/v1/developer-signup',
    '/functions/v1/newsletter-subscribe'
  ];

  function slug(value) {
    var s = String(value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    return SLUG.test(s) ? s : '';
  }

  function fromSearch(search) {
    var q;
    try { q = new URLSearchParams(search || ''); }
    catch (e) { return null; }
    var source = slug(q.get('utm_source'));
    var medium = slug(q.get('utm_medium'));
    var campaign = slug(q.get('utm_campaign'));
    var content = slug(q.get('utm_content'));
    if (!source && !medium && !campaign && !content) return null;
    return {
      attr_source: source || null,
      attr_medium: medium || null,
      attr_campaign: campaign || null,
      attr_content: content || null,
      attr_code: content || null
    };
  }

  function validStored(stored, now) {
    if (!stored || typeof stored !== 'object') return null;
    if (typeof stored.exp !== 'number' || stored.exp <= now) return null;
    var out = fromSearch(
      '?utm_source=' + (stored.attr_source || '') +
      '&utm_medium=' + (stored.attr_medium || '') +
      '&utm_campaign=' + (stored.attr_campaign || '') +
      '&utm_content=' + (stored.attr_content || '')
    );
    if (!out) return null;
    out.exp = stored.exp;
    return out;
  }

  /* ביקור ראשון שעוד לא פג נשאר. אין ביקור - נשמר מה שכתוב בכתובת. */
  function decide(stored, search, now) {
    var fresh = validStored(stored, now);
    if (fresh) return fresh;
    var next = fromSearch(search);
    if (!next) return null;
    next.exp = now + MAX_AGE_MS;
    return next;
  }

  function payload(stored, now) {
    var fresh = validStored(stored, now);
    if (!fresh) return null;
    return {
      attr_source: fresh.attr_source,
      attr_medium: fresh.attr_medium,
      attr_campaign: fresh.attr_campaign,
      attr_content: fresh.attr_content,
      attr_code: fresh.attr_code
    };
  }

  /* ---------- מזהי לחיצה ---------- */

  function clickId(value) {
    var s = String(value == null ? '' : value);
    return CLICK_ID.test(s) ? s : '';
  }

  function validClicks(stored, now) {
    var out = {};
    if (!stored || typeof stored !== 'object') return out;
    var g = stored.g, fb = stored.fb;
    if (g && typeof g === 'object' && typeof g.ts === 'number' && g.ts + MAX_AGE_MS > now) {
      var keep = { ts: g.ts }, any = false;
      for (var i = 0; i < GOOGLE_KEYS.length; i++) {
        var v = clickId(g[GOOGLE_KEYS[i]]);
        if (v) { keep[GOOGLE_KEYS[i]] = v; any = true; }
      }
      if (any) out.g = keep;
    }
    if (fb && typeof fb === 'object' && typeof fb.ts === 'number' && fb.ts + MAX_AGE_MS > now && clickId(fb.fbclid)) {
      out.fb = { ts: fb.ts, fbclid: clickId(fb.fbclid) };
    }
    return out;
  }

  /* הלחיצה האחרונה מנצחת, לכל רשת בנפרד. מחזיר null כשאין מה לשמור. */
  function decideClicks(stored, search, now) {
    var out = validClicks(stored, now);
    var q = null;
    try { q = new URLSearchParams(search || ''); } catch (e) { q = null; }
    if (q) {
      var g = { ts: now }, anyG = false;
      for (var i = 0; i < GOOGLE_KEYS.length; i++) {
        var v = clickId(q.get(GOOGLE_KEYS[i]));
        if (v) { g[GOOGLE_KEYS[i]] = v; anyG = true; }
      }
      if (anyG) out.g = g;
      var f = clickId(q.get('fbclid'));
      if (f) out.fb = { ts: now, fbclid: f };
    }
    return (out.g || out.fb) ? out : null;
  }

  function cookieValue(cookie, name) {
    var parts = String(cookie || '').split(';');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].replace(/^\s+/, '');
      if (p.indexOf(name + '=') === 0) {
        try { return decodeURIComponent(p.slice(name.length + 1)); } catch (e) { return ''; }
      }
    }
    return '';
  }

  /* מה שנכנס לגוף הבקשה. null כשאין אף ערך. */
  function clickPayload(stored, now, cookie) {
    var c = validClicks(stored, now);
    var out = {}, any = false;
    if (c.g) {
      for (var i = 0; i < GOOGLE_KEYS.length; i++) {
        if (c.g[GOOGLE_KEYS[i]]) { out[GOOGLE_KEYS[i]] = c.g[GOOGLE_KEYS[i]]; any = true; }
      }
    }
    if (c.fb) { out.fbclid = c.fb.fbclid; any = true; }
    var fbc = cookieValue(cookie, '_fbc');
    if (!FBC.test(fbc)) fbc = c.fb ? 'fb.1.' + c.fb.ts + '.' + c.fb.fbclid : '';
    if (FBC.test(fbc)) { out.fbc = fbc; any = true; }
    var fbp = cookieValue(cookie, '_fbp');
    if (FBP.test(fbp)) { out.fbp = fbp; any = true; }
    return any ? out : null;
  }

  /* ---------- event_id ---------- */

  function newEventId() {
    try {
      var c = global.crypto;
      if (c && typeof c.randomUUID === 'function') return c.randomUUID();
      if (c && typeof c.getRandomValues === 'function') {
        var b = c.getRandomValues(new Uint8Array(16));
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        var h = '';
        for (var i = 0; i < 16; i++) h += (b[i] + 0x100).toString(16).slice(1);
        return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
      }
    } catch (e) { /* ממשיכים לגיבוי */ }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (ch) {
      var r = Math.random() * 16 | 0;
      return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  var lastEvent = null;

  /* המזהה נדרך כשהתשובה חוזרת בהצלחה, ושוב כשהגוף שלה נקרא - לא כשהבקשה יוצאת.
     הדחיפה ל-dataLayer רצה מיד אחרי קריאת הגוף של אותה תשובה, ולכן שתי בקשות במקביל
     אינן מחליפות מזהים, ובקשה שנכשלה אינה משאירה מזהה שאירוע אחר ייקח. */
  function armEventId(id, now) {
    if (id) lastEvent = { id: String(id), at: typeof now === 'number' ? now : Date.now() };
  }

  /* ה-event_id של הבקשה האחרונה שהשרת אישר, אם היא מהשתי הדקות האחרונות.
     נקרא פעם אחת: אחרי הקריאה הוא מתאפס, כדי ששני אירועים לא יחלקו מזהה. */
  function takeEventId(now) {
    var at = typeof now === 'number' ? now : Date.now();
    var ev = lastEvent;
    lastEvent = null;
    if (!ev || at - ev.at >= EVENT_ID_MAX_AGE_MS || at < ev.at) return '';
    return ev.id;
  }

  /* המזהה לדחיפה: של הבקשה שאושרה, ואם אין - חדש. לעולם לא זורק. */
  function eventId() {
    try { return takeEventId() || newEventId(); } catch (e) { return ''; }
  }

  /* ה-CRM הוא דף של הסוכן/ת. ה-UTM שבדפדפן שלו/ה הוא של הקמפיין שלו/ה,
     לא של ליד שנוצר מבפנים. לא שומרים ולא מדביקים משם. */
  function onCrmPage() {
    try {
      var path = String((global.location && global.location.pathname) || '');
      if (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
      return path.replace(/\.html$/, '') === '/crm';
    } catch (e) {
      return false;
    }
  }

  function isIntake(url) {
    var s = String(url || '');
    for (var i = 0; i < INTAKES.length; i++) {
      if (s.indexOf(INTAKES[i]) !== -1) return true;
    }
    return false;
  }

  /* extra = { clicks, eventId }. בלי extra ההתנהגות היא של הייחוס בלבד.
     ב-/crm מדביקים רק לפתיחת משרד (create-own-agency): שם ה-UTM והלחיצה הם
     של מי שנרשם/ה עכשיו. כל שאר הבקשות מה-CRM יוצאות כמו שהן. */
  function decorate(input, init, attr, extra) {
    var url = '';
    if (typeof input === 'string') url = input;
    else if (input && input.url) url = input.url;
    if (!isIntake(url)) return init;
    if (onCrmPage() && String(url).indexOf(CRM_INTAKE) === -1) return init;
    var clicks = extra && extra.clicks ? extra.clicks : null;
    var eventId = extra && extra.eventId ? String(extra.eventId) : '';
    if (!attr && !clicks && !eventId) return init;
    if (!init || typeof init.body !== 'string') return init;
    try {
      var data = JSON.parse(init.body);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return init;
      var changed = false;
      if (attr && !data.visit_attr) { data.visit_attr = attr; changed = true; }
      if (clicks && !data.click_ids) { data.click_ids = clicks; changed = true; }
      if (eventId) {
        if (typeof data.event_id === 'string' && UUID.test(data.event_id)) eventId = data.event_id;
        else { data.event_id = eventId; changed = true; }
      }
      if (!changed) return init;
      var next = {};
      for (var k in init) {
        if (Object.prototype.hasOwnProperty.call(init, k)) next[k] = init[k];
      }
      next.body = JSON.stringify(data);
      return next;
    } catch (e) {
      return init;
    }
  }

  function readKey(key) {
    try { return JSON.parse(global.localStorage.getItem(key) || 'null'); }
    catch (e) { return null; }
  }

  function writeKey(key, row) {
    try {
      if (!row) global.localStorage.removeItem(key);
      else global.localStorage.setItem(key, JSON.stringify(row));
    } catch (e) { /* אחסון חסום - הייחוס יורד, הטופס נשאר */ }
  }

  function readStored() { return readKey(KEY); }
  function writeStored(row) { writeKey(KEY, row); }

  function currentPayload() {
    return payload(readStored(), Date.now());
  }

  function readClicks() { return readKey(CLICK_KEY); }
  function writeClicks(row) { writeKey(CLICK_KEY, row); }

  function currentClicks(now) {
    var cookie = '';
    try { cookie = (global.document && global.document.cookie) || ''; } catch (e) { cookie = ''; }
    return clickPayload(readClicks(), now, cookie);
  }

  /* מוסיף visit_attr לגוף שנשלח ביד. לא נוגע בגוף שכבר נושא ייחוס,
     ולא בדף ה-CRM. בלי ייחוס שמור מחזיר את הגוף כמו שהוא. */
  function stamp(body) {
    try {
      if (onCrmPage()) return body;
      if (!body || typeof body !== "object" || Array.isArray(body) || body.visit_attr) return body;
      var attr = currentPayload();
      if (!attr) return body;
      var next = {};
      for (var k in body) {
        if (Object.prototype.hasOwnProperty.call(body, k)) next[k] = body[k];
      }
      next.visit_attr = attr;
      return next;
    } catch (e) {
      return body;
    }
  }

  function boot() {
    if (typeof global.location === 'undefined') return;
    /* ב-/crm לא שומרים מהכתובת (זה הדפדפן של הסוכן/ת), אבל העטיפה נשארת
       בשביל create-own-agency. */
    if (!onCrmPage()) {
      var row = decide(readStored(), global.location.search || '', Date.now());
      if (row) writeStored(row);
      else if (readStored()) writeStored(null);

      var hadClicks = readClicks();
      var clicks = decideClicks(hadClicks, global.location.search || '', Date.now());
      /* כותבים רק כשמשהו השתנה: לחיצה חדשה בכתובת, או ערך שפג */
      if (JSON.stringify(clicks) !== JSON.stringify(hadClicks)) writeClicks(clicks);
    }

    if (typeof global.fetch !== 'function' || global.fetch.__shukVisitAttr) return;
    var orig = global.fetch;
    function wrapped(input, init) {
      var id = '';
      try {
        var target = typeof input === 'string' ? input : (input && input.url) || '';
        if (!isIntake(target)) return orig.call(this, input, init);
        init = decorate(input, init, currentPayload(), { clicks: currentClicks(Date.now()), eventId: newEventId() });
        /* המזהה שבאמת יצא בגוף (גם כשהקוד שלח אחד משלו). אינטייק בלי אירוע אינו נדרך. */
        try { id = (init && typeof init.body === 'string' && JSON.parse(init.body).event_id) || ''; } catch (e) { id = ''; }
        for (var i = 0; i < NO_EVENT.length; i++) {
          if (String(target).indexOf(NO_EVENT[i]) !== -1) id = '';
        }
      } catch (e) { /* מדידה לא שוברת שליחה */ }
      var out = orig.call(this, input, init);
      if (!id || !out || typeof out.then !== 'function') return out;
      return out.then(function (res) {
        try {
          if (res && res.ok) {
            armEventId(id);
            /* הקוד שדוחף את האירוע קורא קודם את הגוף. דריכה נוספת ברגע שהגוף נקרא שומרת
               על הזיווג גם כשתשובה של בקשה אחרת הגיעה בין הכותרות לגוף. */
            var readJson = res.json;
            if (typeof readJson === 'function') {
              res.json = function () {
                return readJson.apply(res, arguments).then(function (data) { armEventId(id); return data; });
              };
            }
          }
        } catch (e) { /* מדידה לא שוברת שליחה */ }
        return res;
      });
    }
    wrapped.__shukVisitAttr = true;
    global.fetch = wrapped;
  }

  try { boot(); } catch (e) { /* הייחוס אופציונלי */ }

  global.ShukVisitAttr = {
    decide: decide,
    payload: payload,
    decorate: decorate,
    stamp: stamp,
    isIntake: isIntake,
    onCrmPage: onCrmPage,
    fromSearch: fromSearch,
    decideClicks: decideClicks,
    clickPayload: clickPayload,
    newEventId: newEventId,
    takeEventId: takeEventId,
    eventId: eventId
  };
})(typeof window !== 'undefined' ? window : globalThis);
