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
    var likes = window.ShukLikes ? ShukLikes.list() : stored('localStorage', 'sk_swipe_likes', []);
    var paid = window.ShukPaidSocial();
    var ok = cards.filter(function (c) {
      return !items[c.id] && likes.indexOf(c.id) < 0 && (!paid || (c.deal === 'sale' && !/משרד|חנו|מסחרי|קליניק|תעשי|מחסן|מרלו/.test(c.type)));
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

  var cn = navigator.connection;
  var lean = !!(cn && (cn.saveData || /(^|-)2g$/.test(cn.effectiveType || '')));
  /* אותן כתובות בדיוק כמו heroAttr ב-swipe.js, אחרת התמונה יורדת פעמיים */
  function sized(u, w) {
    return u.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/').split(/[?#]/)[0] + '?width=' + w + '&resize=contain&quality=70';
  }
  function own(u) { return u.indexOf('/storage/v1/object/public/') > 0; }
  function srcset(u) { return sized(u, 400) + ' 400w' + (lean ? '' : ', ' + sized(u, 800) + ' 800w'); }
  function src(u) { return sized(u, lean ? 400 : 800); }
  function setImg(im, u) { im.sizes = '100vw'; im.srcset = srcset(u); im.src = src(u); }

  var pre = document.createElement('link');
  pre.id = 'swHeroPre'; pre.rel = 'preload'; pre.as = 'image';
  pre.setAttribute('imagesrcset', srcset(card.ph[0]));
  pre.setAttribute('imagesizes', '100vw');
  pre.setAttribute('fetchpriority', 'high');
  pre.href = src(card.ph[0]);
  document.head.appendChild(pre);

  /* רק התמונות הרצופות מהאחסון שלנו: על מה שאחריהן מחליפים רק ב-swipe.js */
  var ph = [];
  for (var i = 0; i < card.ph.length && own(card.ph[i]); i++) ph.push(card.ph[i]);

  var at = 0, asked = null, box = null, img = null, size = {}, ahead = {};

  /* התמונה הבאה, אחרי שהנוכחית הגיעה ובעדיפות נמוכה - לא מתחרה בה (הסקיל swipe-photos) */
  function warmNext(low) {
    var n = at + 1;
    if (n >= ph.length || ahead[n]) return ahead[n];
    var im = ahead[n] = new Image();
    im.decoding = 'async';
    im.fetchPriority = low ? 'low' : 'high';
    im.addEventListener('load', function () { size[ph[n]] = [im.naturalWidth, im.naturalHeight]; });
    setImg(im, ph[n]);
    return im;
  }
  /* כמו fitCard ב-swipe.js: לרוחב בטלפון - חלון, במחשב - מסגרת, לאורך - כל הכרטיס, ותמונה קטנה
     (המקור צר ממה שביקשנו) לא נמתחת מעבר ל-1.5×. ‏size: ‏[רוחב, גובה] של התמונה */
  function fit(size) {
    var cardEl = box.firstChild, w = cardEl.offsetWidth, h = cardEl.offsetHeight;
    if (!w || !h) return;
    var r = size[0] / size[1], c = w / h, mode = 'cover', phone = window.innerWidth < 760 && c < 1;
    var dpr = Math.min(window.devicePixelRatio || 1, 2), small = size[0] < (lean ? 400 : 800) - 2;
    if (Math.min(r, c) / Math.max(r, c) < 0.72) {
      if (small && (phone ? size[1] * 1.5 < h : size[0] * 1.5 / dpr < w)) mode = 'low';
      else mode = !phone ? 'frame' : r < 0.9 ? 'cover' : 'window';
    }
    cardEl.setAttribute('data-fit', mode);
    if (mode === 'window') cardEl.style.setProperty('--win-h', Math.round(Math.min(h * 0.62, w / (r * 0.6))) + 'px');
    else cardEl.style.removeProperty('--win-h');
    img.style.width = mode === 'low' ? Math.round(Math.min(w * 0.92, size[0] * 1.5 / dpr)) + 'px' : '';
  }
  function shown() {
    if (!box || !img.naturalWidth) return;
    size[ph[at]] = [img.naturalWidth, img.naturalHeight];
    fit(size[ph[at]]);
    img.classList.remove('sw-wait');
    warmNext(true);
  }
  function go(step) {
    var n = at + step;
    if (n < 0 || n >= ph.length) return;
    var next = step > 0 ? warmNext(false) : null;
    var swap = function () {
      if (!box || at + step !== n) return;
      at = n;
      if (size[ph[n]]) fit(size[ph[n]]);
      setImg(img, ph[n]);
      if (img.complete) shown();
      box.querySelectorAll('.sw-bars span').forEach(function (b, k) { b.className = k === at ? 'on' : ''; });
      box.querySelector('.sw-count').textContent = (at + 1) + '/' + card.n;
    };
    if (next && !next.complete) next.addEventListener('load', swap, { once: true }); else swap();
  }

  /* לחיצה לפני ש-swipe.js מוכן: נשמרת האחרונה ומבוצעת ב-take(). בלי זה הכפתור נראה חי ולא עושה כלום */
  var BUTTONS = '#swLike,#swSkip,#swRailAdv,#swRailSpec,#swRailShare';
  function onClick(e) {
    var b = e.target.closest(BUTTONS);
    if (b) asked = '#' + b.id;
    else if (box.contains(e.target) && e.target.closest('[data-up]')) asked = '[data-up]';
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
    if (Math.abs(dx) > 100) asked = dx > 0 ? '#swLike' : '#swSkip';
    else if (dy < -90) asked = '[data-up]';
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
        '<img class="sw-cblur" aria-hidden="true" alt="" src="' + e(sized(card.ph[0], 40)) + '">' +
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
      box = null;
      var urls = ph.filter(function (u, k) { return !k || ahead[k]; });
      return { id: card.id, at: at, img: img, urls: urls, size: size, asked: asked };
    }
  };
})();
