/* ==========================================================================
   engaged_10s - 10 שניות מצטברות שהדף גלוי, פעם אחת
   --------------------------------------------------------------------------
   נטען ב-defer מ-agency-signup.html בלבד, וגם שם יוצא מיד אם הנתיב אינו
   /agency-signup. לא חוסם ציור: אין עבודה בזמן הטעינה חוץ מרישום מאזין
   וטיימר אחד.

   השעון נעצר כש-document.hidden (לשונית ברקע, מסך נעול). הזמן שכבר נצבר
   נשמר, וההמשך הוא מאותה נקודה. אין שאילתה, אין שם ואין אימייל:
   page_path הוא הנתיב בלבד.

   הדף אינו טוען את events.js, ולכן כש-shukTrack אינו קיים הדחיפה יוצאת
   ישר ל-dataLayer. התגית ב-GTM: docs/gtm-production-host-import.json.
   עד הפרסום האירוע ב-PENDING_GTM_EVENTS (scripts/check_gtm_container.py).
   ========================================================================== */
(function () {
  'use strict';

  var LIMIT_MS = 10000;

  function pagePath(loc) {
    var p = String((loc && loc.pathname) || '/').toLowerCase();
    p = p.replace(/\.html$/, '');
    if (p.length > 1 && p.charAt(p.length - 1) === '/') p = p.slice(0, -1);
    return p || '/';
  }

  function start(win) {
    var doc = win.document;
    if (!doc) return;
    var path = pagePath(win.location);
    if (path !== '/agency-signup') return;

    var left = LIMIT_MS;
    var last = 0;
    var running = false;
    var timer = 0;
    var done = false;

    function clear() {
      if (!timer) return;
      win.clearTimeout(timer);
      timer = 0;
    }

    function fire() {
      if (done) return;
      done = true;
      running = false;
      clear();
      if (doc.removeEventListener) doc.removeEventListener('visibilitychange', onVis);
      win.dataLayer = win.dataLayer || [];
      try {
        if (typeof win.shukTrack === 'function') {
          win.shukTrack('engaged_10s', { page_path: path });
          return;
        }
      } catch (e) { /* נופלים לדחיפה הישירה */ }
      win.dataLayer.push({ event: 'engaged_10s', page_path: path });
    }

    function arm() {
      clear();
      if (done || doc.hidden) return;
      last = win.Date.now();
      running = true;
      timer = win.setTimeout(step, left);
    }

    function step() {
      timer = 0;
      if (done || doc.hidden) return;
      var now = win.Date.now();
      if (running) left -= (now - last);
      running = false;
      if (left <= 0) fire();
      else arm();
    }

    function onVis() {
      if (done) return;
      if (doc.hidden) {
        if (running) left -= (win.Date.now() - last);
        running = false;
        if (left < 0) left = 0;
        clear();
      } else {
        arm();
      }
    }

    if (doc.addEventListener) doc.addEventListener('visibilitychange', onVis);
    if (!doc.hidden) arm();
  }

  if (typeof window !== 'undefined' && window.document) start(window);
})();
