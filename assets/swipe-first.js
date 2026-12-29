/* ============================================================================
   ‏/swipe: הכרטיס הראשון, לפני swipe.js ולפני רשימת הנכסים
   ----------------------------------------------------------------------------
   ‏netlify/edge-functions/swipe-first.ts שם בדף כמה מועמדים (‏#swFirstData).
   כאן, עוד ב-head: בוחרים אחד שהגולש/ת לא ראה/תה ולא שמר/ה, ומתחילים להוריד
   את התמונה. ‏paint() (מיד אחרי ‎#swDeck‎) מצייר אותו, והקשה על התמונה מחליפה
   תמונה כבר עכשיו. ‏swipe.js קורא ל-take() כשהרשימה הגיעה וממשיך מאותה תמונה;
   לחיצה על כפתור או החלקה שנעשו לפני כן מבוצעות אז.
   בלי מועמדים, או כשאיש לא מתאים - לא קורה כלום והדף נטען כמו קודם.
   ‏docs/swipe-mode.md, "הכרטיס הראשון מהשרת".
   ============================================================================ */
(function () {
  'use strict';
  /* נחיתה ממודעה ממומנת. עותק אחד: גבריאלה (הבועית), ‏swipe.js (הסינון) והבחירה כאן */
  window.ShukPaidSocial = function () {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return false; }
    var medium = (q.get('utm_medium') || '').toLowerCase();
    var source = (q.get('utm_source') || '').toLowerCase();
    return medium === 'paid' || source === 'facebook' || source === 'instagram' || source === 'fb' || source === 'ig' || q.has('fbclid');
  };

  function parse(raw, fb) { try { return JSON.parse(raw) || fb; } catch (e) { return fb; } }
  function stored(box, key, fb) { try { return parse(window[box].getItem(key), fb); } catch (e) { return fb; } }

  function pick(cards) {
    var seen = stored('localStorage', 'sk_swipe_seen_v1', {}), items = seen.items || {};
    var likes = window.ShukLikes ? ShukLikes.list() : [];
    var paid = window.ShukPaidSocial();
    var ok = cards.filter(function (c) {
      return !items[c.id] && likes.indexOf(c.id) < 0 && (!paid || (c.deal === 'sale' && c.res));
    });
    /* מי שחוזר/ת רואה קודם את מה שעלה מאז הביקור הקודם (‏seenState ב-swipe.js) */
    var visit = stored('sessionStorage', 'sk_swipe_visit', null), since = visit ? (visit.r ? visit.p : 0) : seen.last;
    if (since && Object.keys(items).length) {
      var news = ok.filter(function (c) { return c.at > since; });
      if (news.length) return news[0];
    }
    var pool = ok.filter(function (c) { return !c.fresh; });
    return pool[Math.floor(Math.random() * pool.length)] || null;
  }

  var el = document.getElementById('swFirstData');
  if (!el || !document.documentElement.classList.contains('beta-hero')) return;
  if (!window.CityContext || !CityContext.isDefault()) return;
  var card = pick(parse(el.textContent, []));
  if (!card) return;
  el = null;

  /* אותן כתובות ואותה התאמה כמו ב-swipe.js (‏SwipeCard), אחרת התמונה יורדת פעמיים או קופצת */
  var C = window.SwipeCard, ph = card.ph;
  function setImg(im, u) { var h = C.hero(u); im.sizes = '100vw'; im.srcset = h.srcset; im.src = h.src; }
  C.preload(ph[0]);

  var at = 0, want = 0, asked = null, box = null, img = null, size = {}, ahead = {};

  /* התמונה הבאה מתחילה אחרי שהנוכחית הגיעה ובעדיפות נמוכה - לא מתחרה בה (הסקיל swipe-photos) */
  function warm(n, low) {
    if (!n || n >= ph.length || ahead[n]) return ahead[n];
    var im = ahead[n] = new Image();
    im.decoding = 'async';
    im.fetchPriority = low ? 'low' : 'high';
    im.addEventListener('load', function () { size[ph[n]] = [im.naturalWidth, im.naturalHeight]; });
    setImg(im, ph[n]);
    return im;
  }
  function fit(z) {
    var el_ = box.firstChild;
    if (el_.offsetWidth) C.fitImg(el_, img, z[0], z[1], el_.offsetWidth, el_.offsetHeight);
  }
  function shown() {
    if (!box || !img.naturalWidth) return;
    size[ph[at]] = [img.naturalWidth, img.naturalHeight];
    fit(size[ph[at]]);
    img.classList.remove('sw-wait');
    warm(at + 1, true);
  }
  /* המונה והפסים זזים מיד עם ההקשה, והתמונה כשהיא מגיעה. ‏want יכול לעבור את מה שיש כאן (‏ph): את
     ההמשך משלים swipe.js, שמקבל כמה הקשות עוד לא הוצגו */
  function go(step) {
    want = Math.max(0, Math.min(card.n - 1, want + step));
    box.querySelectorAll('.sw-bars span').forEach(function (b, k) { b.className = k === want ? 'on' : ''; });
    box.querySelector('.sw-count').textContent = (want + 1) + '/' + card.n;
    settle();
  }
  function settle() {
    if (!box) return;
    var n = Math.min(want, ph.length - 1), im = warm(n, false);
    if (n === at) return;
    if (im && !im.complete) { im.addEventListener('load', settle, { once: true }); return; }
    at = n;
    setImg(img, ph[n]);
    if (size[ph[n]]) fit(size[ph[n]]);
    if (img.complete) shown();
  }

  /* לחיצה לפני ש-swipe.js מוכן: נשמרת האחרונה ומבוצעת ב-take(). בלי זה הכפתור נראה חי ולא עושה כלום */
  var DETAILS = '#swTopCard [data-up]';
  /* טבעת על מה שנלחץ, עד שהלחיצה מבוצעת (‏.is-asked ב-swipe.css). רק על האחרון, כי רק הוא יבוצע */
  function ask(sel) {
    asked = sel;
    unmark();
    (sel === DETAILS ? box : document).querySelectorAll(sel === DETAILS ? '[data-up]' : sel).forEach(function (b) {
      b.classList.add('is-asked');
      b.setAttribute('aria-busy', 'true');
    });
  }
  function unmark() {
    document.querySelectorAll('.is-asked').forEach(function (b) { b.classList.remove('is-asked'); b.removeAttribute('aria-busy'); });
  }
  function onClick(e) {
    var b = e.target.closest('#swLike,#swSkip,#swRail button');
    if (b && b.id === 'swRailShare') {
      /* שיתוף מותר רק בתוך הלחיצה עצמה, ולכן כאן ולא אחר כך */
      if (navigator.share) navigator.share({ title: card.title, url: 'https://shuknadlan.co.il/property?id=' + encodeURIComponent(card.id) }).then(function () {
        window.shukTrack && shukTrack('share', { method: 'web_share', item_id: card.id, source: 'swipe_rail' });
      }, function () {});
    } else if (b) ask('#' + b.id);
    else if (box.contains(e.target) && e.target.closest('[data-up]')) ask(DETAILS);
    else return;
    e.stopImmediatePropagation();
    e.preventDefault();
  }
  var down = null;
  function onDown(e) { down = e.target.closest('a,button') ? null : [e.clientX, e.clientY, !e.target.closest('.sw-cbody,.sw-ctop')]; }
  function onUp(e) {
    if (!down) return;
    var dx = e.clientX - down[0], dy = e.clientY - down[1], tap = down[2];
    down = null;
    if (Math.abs(dx) > 100) ask(dx > 0 ? '#swLike' : '#swSkip');
    else if (dy < -90) ask(DETAILS);
    else if (tap && Math.abs(dx) < 7 && Math.abs(dy) < 7) {
      var r = box.getBoundingClientRect();
      go(e.clientX - r.left < r.width / 2 ? 1 : -1);   // ‏RTL: צד שמאל = הבאה
    }
  }

  window.SwipeFirst = {
    paint: function () {
      var deck = document.getElementById('swDeck');
      if (!deck || box) return;
      document.body.dataset.view = 'deck';
      var e = window.escapeHtml, bars = '';
      for (var k = 0; k < Math.min(card.n, 10) && card.n > 1; k++) bars += '<span' + (k ? '' : ' class="on"') + '></span>';
      box = document.createElement('div');
      box.className = 'sw-top-card';
      box.innerHTML = '<article class="sw-card" data-slot="property" data-fit="cover" aria-label="' + e(card.title + ', ' + card.price) + '">' +
        '<img class="sw-cblur" aria-hidden="true" alt="" src="' + e(C.sized(ph[0], 40)) + '">' +
        '<img class="sw-cimg sw-wait" draggable="false" alt="' + e(card.title) + '" fetchpriority="high" decoding="async">' +
        '<div class="sw-bars" aria-hidden="true">' + bars + '</div>' +
        '<div class="sw-ctop"><span class="sw-tag ' + (card.deal === 'rent' ? 'is-rent' : 'is-sale') + '">' + e(card.tag) + '</span>' +
        (card.type ? '<span class="sw-tag is-type">' + e(card.type) + '</span>' : '') +
        '<span class="sw-count" aria-hidden="true"' + (card.n > 1 ? '' : ' hidden') + '>1/' + card.n + '</span></div>' +
        '<div class="sw-cbody"><p class="sw-price">' + e(card.price) + '</p>' +
        (card.area ? '<p class="sw-area"><span aria-hidden="true">📍</span> ' + e(card.area) + '</p>' : '') +
        '<h2 class="sw-ctitle">' + e(card.title) + '</h2>' +
        (card.facts ? '<p class="sw-facts">' + e(card.facts) + '</p>' : '') +
        '<p class="sw-where"><span aria-hidden="true">📍</span> ' + e(card.where) + '</p>' +
        '<div class="sw-acts"><a class="sw-open" href="/property?id=' + encodeURIComponent(card.id) + '">לפרטי הנכס ←</a>' +
        '<button type="button" class="sw-up" data-up>פרטים ויצירת קשר <span class="sw-upic" aria-hidden="true">↑</span></button></div>' +
        '<button type="button" class="sw-gold sw-cmain" data-up><span class="sw-upic" aria-hidden="true">↑</span> לפרטים ויצירת קשר</button></div></article>';
      img = box.querySelector('.sw-cimg');
      img.addEventListener('load', shown);
      setImg(img, ph[0]);
      deck.appendChild(box);
      box.addEventListener('pointerdown', onDown);
      box.addEventListener('pointerup', onUp);
      box.addEventListener('dragstart', function (ev) { ev.preventDefault(); });
      document.addEventListener('click', onClick, true);
      if (img.complete) shown();
    },
    /* ‏swipe.js מוכן: מה מוצג, באיזו תמונה, אילו תמונות כבר התבקשו (והמידות, אם הגיעו) ומה לחצו. פעם אחת */
    take: function () {
      if (!box) return null;
      document.removeEventListener('click', onClick, true);
      img.removeEventListener('load', shown);
      unmark();
      var urls = ph.filter(function (u, k) { return !k || ahead[k]; });
      var out = { id: card.id, at: at, step: want - at, img: img, urls: urls, size: size, asked: asked };
      box = img = null; ahead = {};   // לא מחזיקים את התמונות לאורך כל הביקור
      return out;
    }
  };
})();
