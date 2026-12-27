/* ============================================================================
   מדף הנכסים — מנוע אחד לכל הדפים
   ----------------------------------------------------------------------------
   גריד לפי סדר ההעלאה, עד שני נכסים מקודמים בראש, שורת תגיות שנבנית
   מהמלאי עצמו, בורר מיון וכפתור "עוד נכסים".

   התצוגה הזו נולדה בדף הבית והחליפה שם שלוש קרוסלות שהציגו עשרה־שנים־עשר
   נכסים כל אחת וקצה חתוך. באותה שאלה נתקלו גם דף המשרד ודף הסוכן/ת: שם
   ישבו שלוש רצועות ("פרטי להשכרה", "פרטי למכירה", "מסחרי") שסוג העסקה
   הפך בהן ממאפיין של הנכס למבנה של הדף, ומי שרצה לראות מה יש למשרד נאלץ
   לגלול שלושה מסלולים אופקיים. עכשיו שלושתם מציגים את אותו הדבר באותה
   צורה, וזה הקובץ שמצייר אותם.

   **בדף הבית זהו היום מדף אחד ולא שניים.** אותה טענה שהורידה את הרצועות
   הופעלה גם על הקטגוריה: "פרטי" ו"מסחרי" הם מאפיין של הנכס, ולכן הם
   תגית בשורת התגיות (‏cfg.categoryTags) ולא שתי סקציות. מה שנשאר משתי
   הסקציות הוא ‎cfg.box‎ — מסגרת אחת שסוגרת את התצוגה — ו-‎cfg.rows‎, שפותח
   אותה על שתי שורות במקום על אחת. בדף המשרד ובדף הסוכן/ת עדיין יושבים
   שני מדפים, פרטי ומסחרי, כי שם המלאי קטן ומי ששואל "מה יש למשרד"
   מקבל את שניהם על מסך אחד ממילא.

     PropShelf.create(cfg)  →  { set(list), setVisualized(ids), selectTag(key, add) }

   ‏cfg.afterGrid מקבל אלמנט שיושב בין הגריד לכפתור "עוד" — בדף הבית
   זה באנר ההדמיות.

   מי שקורא מביא את הנכסים; המדף לא יורה שאילתות משלו. ה-CSS יושב
   ב-assets/prop-shelf.css, והאריח עצמו מגיע מ-assets/property-card.js,
   ולכן הוא זהה בשלושת הדפים.

   ‏JS גולמי בלי תלויות, בדיוק כמו שאר הקבצים ב-assets.
   ========================================================================== */
(function (global) {
  'use strict';

  /* המדף נפתח על **שורה אחת** של נכסים ותו לא: הוא ויטרינה ולא הקטלוג.
     כמה אריחים יש בשורה נגזר מ-‎--pp-cols‎ של הגריד עצמו (ppCols), ובטלפון
     "שורה אחת" היא הכרטיס המקודם ואחריו PP_MOBILE_ROWS שורות דחוסות.

     ‏PP_PAGE הוא רק מה ש"עוד נכסים" מוסיף בכל לחיצה — לא מה שנפתח בהתחלה
     — כדי שלחיצה אחת תיתן נתח אמיתי ולא עוד ארבעה אריחים.

     עשר ולא שתים־עשרה: המספר שעל הכפתור נקרא כהבטחה ("להצגת 10 תוצאות
     נוספות"), ומי שסופר/ת כמה הוסיף/ה סופר/ת בעשרות. */
  var PP_PAGE = 10;
  var PP_MOBILE_ROWS = 2;
  /* שני המקומות הראשונים שמורים לנכסים מקודמים. */
  var PP_PROMOTED = 2;
  /* כמה תגיות "סוג נכס" מוצגות לכל היותר. מעבר לזה שורת התגיות מתחילה
     להתחרות בנכסים עצמם על גובה המסך. ‏cfg.kindTagsMax מרים את התקרה
     במדף שמחזיק שני מלאים (דף הבית): שם הסוגים הפרטיים והמסחריים
     מתחרים על אותם שמונה מקומות, והמסחריים — המיעוט — נחתכו כולם. */
  var PP_KIND_TAGS_MAX = 8;

  /* ---------- טלפון: ויטרינה אחת ואחריה שתי שורות ----------
     אריח כיסוי ברוחב מסך מלא הוא כשליש ממסך טלפון, וגריד של עשרה כאלה הוא
     עשר גלילות. אבל אריח אחד כזה בראש הוא בדיוק מה שמושך את העין לתצוגה —
     ולכן הראשון נשאר כרטיס מלא, ואחריו PP_MOBILE_ROWS שורות של propRow().

     ‏matchMedia ולא נקודת שבירה ב-CSS: אלה שני markup-ים שונים ולא אותו
     markup בשני גדלים, ולכן הבחירה נעשית בזמן הציור. ‏PP_MQ מחזיקה את
     אותן נקודות שבירה של ‎--pp-cols‎ ב-CSS, וכל מדף מצויר מחדש בחצייה של
     כל אחת מהן — כדי ששורה אחת תישאר שורה אחת גם אחרי סיבוב מכשיר. */
  var PP_MQ = [
    global.matchMedia('(max-width:520px)'),
    global.matchMedia('(max-width:820px)'),
    global.matchMedia('(max-width:1100px)'),
  ];
  var ppNarrow = PP_MQ[0];

  var CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>';

  var SITE_LOGO = 'assets/logo-shuknadlan.svg';
  var NO_PHOTOS_NOTE = 'תמונות של הנכס יעלו בקרוב';

  function escAttr(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/[&<>"']/g, function (c) {
        return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
      });
  }

  function hasPhoto(p) {
    var img = p && p.images && p.images[0];
    return typeof img === 'string' && img.trim() !== '';
  }

  function photoTag(p, sizes) {
    if (!hasPhoto(p)) return '';
    var LM = global.ListingMedia;
    if (!LM) {
      return '<img class="pc-photo" src="' + escAttr(p.images[0]) + '" alt="" width="800" height="500" loading="lazy" decoding="async">';
    }
    return LM.imgTag(p.images[0], p, {
      className: 'pc-photo',
      widths: LM.CARD_WIDTHS,
      srcWidth: 800,
      sizes: sizes || '(min-width:900px) 280px, (min-width:520px) 45vw, 100vw',
      width: 800,
      height: 500,
      lazy: true,
    });
  }

  /* ממלא־המקום של נכס בלי תמונות. בדף הבית הלוגו הוא של המשרד שהנכס שייך
     אליו (‏agency_logo על השורה), ובדף המשרד ובדף הסוכן/ת הוא של המשרד
     שבכותרת הדף — ולכן הוא נמסר כ-‎cfg.fallback‎ ולא נגזר כאן. */
  function defaultFallback(p) {
    if (hasPhoto(p)) return '';
    // v10 (סבב 4 חלק 3): אווטאר, הסבר וקישור "בקשו תמונות מהמפרסם" - assets/no-photo.js
    if (global.NoPhoto && global.NoPhoto.on()) return global.NoPhoto.html(p, {}, 'card');
    var name = (p && p.agency_name) || '';
    var logo = (p && p.agency_logo) || (name ? '' : SITE_LOGO);
    var mark = logo
      ? '<img class="tf-logo" src="' + escAttr(logo) + '" alt="' + escAttr(name) +
        '" loading="lazy" onerror="this.remove()">'
      : '<span class="tf-logo tf-initial" aria-hidden="true">' +
        escAttr(name.trim()[0] || '?') + '</span>';
    return '<div class="thumb-fallback">' + mark +
      (name ? '<span class="tf-agency">' + escAttr(name) + '</span>' : '') +
      '<span class="tf-note">' + NO_PHOTOS_NOTE + '</span></div>';
  }

  function defaultPromoted(p) {
    return !!(p && p.is_promoted) && (!p.promoted_until || new Date(p.promoted_until) > new Date());
  }


  /* הרשימה חוזרת מה-DB ממוינת מקודמים־קודם, ולכן נכס מקודם ישן היה נכנס
     ל"החדשים ביותר" לפני נכס חדש שלא שולם עליו. כאן היא ממוינת לפי
     ‎listed_at‎ בלבד (הפרסום או ההקפצה, המאוחר מביניהם); ‏Array.sort יציב ב-JS מודרני, כך שרשומות בלי תאריך
     שומרות על סדר המקור. */
  function newestFirst(list) {
    return list.slice().sort(function (a, b) {
      return (Date.parse(b.listed_at || b.created_at || '') || 0) - (Date.parse(a.listed_at || a.created_at || '') || 0);
    });
  }

  /* כמה אריחים נכנסים לשורה אחת. הערך נקרא מהגריד עצמו ולא מרשימת נקודות
     שבירה מקבילה ב-JS: עותק שני נפרד מה-CSS בפעם הראשונה שמישהו משנה שם
     מספר, והתוצאה היא שורה וחצי. */
  function ppCols(grid) {
    var n = grid ? parseInt(getComputedStyle(grid).getPropertyValue('--pp-cols'), 10) : NaN;
    return (isFinite(n) && n > 0) ? n : 4;
  }

  function ppTypeOf(p) { return String((p && p.property_type) || '').trim(); }

  /* 4.0 → "4", 3.5 נשאר 3.5 — אותה נורמליזציה של שורת המאפיינים באריח */
  function ppRoomsKey(p) {
    var n = Number(p && p.rooms);
    if (!isFinite(n) || n <= 0) return '';
    return String(Math.round(n * 10) / 10);
  }

  /* ---------- גלילת שורת התגיות ----------
     שורת התגיות היא שורה אחת שגוללת אופקית (ראו ‎.pp-tags‎ ב-CSS). מה שחסר
     היה לא הגלילה אלא הסימן שהיא קיימת: בדסקטופ אין גלגלת אופקית, ולכן
     התגית שנחתכה בקצה הייתה בלתי-נגישה; בטלפון ההחלקה עובדת, אבל אף אחד
     לא ניחש שיש לאן.

     ‏data-can-start/‎data-can-end על המעטפת הם המקור היחיד לאמת: הם
     מדליקים את הדהייה, את החצים ואת הרמז, וכולם כבים כשכל התגיות נכנסות
     במסך. */
  function bindTagsScroller(box) {
    var wrap = box && box.closest('.pp-tags-wrap');
    if (!wrap) return { refresh: function () {} };

    // ב-RTL הדפדפנים המודרניים מודדים ‎scrollLeft‎ כשלילי ככל שגוללים אל
    // הקצה. ‏sign הופך את שני המקרים למרחק *מההתחלה*, שהוא מה שנמדד כאן.
    var sign = getComputedStyle(box).direction === 'rtl' ? -1 : 1;
    var pos = function () { return box.scrollLeft * sign; };
    var max = function () { return box.scrollWidth - box.clientWidth; };

    function refresh() {
      var overflow = max() > 1;
      wrap.toggleAttribute('data-can-start', overflow && pos() > 1);
      wrap.toggleAttribute('data-can-end', overflow && pos() < max() - 1);
      // ‏hidden ולא רק CSS: כפתור שאין לאן לגלול איתו לא צריך להיות ב-DOM
      // הנגיש. הוא ממילא ‎tabindex="-1"‎ — הגלילה עצמה אינה תחנת מקלדת,
      // והתגיות שאחריה כן.
      wrap.querySelector('.pp-tags-prev').hidden = !wrap.hasAttribute('data-can-start');
      wrap.querySelector('.pp-tags-next').hidden = !wrap.hasAttribute('data-can-end');
    }

    wrap.querySelectorAll('.pp-tags-nav').forEach(function (btn) {
      btn.addEventListener('click', function () {
        // כ-‎70%‎ מהרוחב הנראה: מספיק כדי להתקדם, ומעט מכדי לדלג על תגית
        var step = Math.max(box.clientWidth * 0.7, 120);
        box.scrollBy({ left: sign * step * (btn.dataset.tagsDir === 'end' ? 1 : -1), behavior: 'smooth' });
      });
    });

    box.addEventListener('scroll', refresh, { passive: true });
    global.addEventListener('resize', refresh);

    /* הרמז בטלפון: דחיפה קטנה של השורה וחזרה, פעם אחת, ברגע שהיא נכנסת
       לתצוגה. רק במסך מגע (בדסקטופ יש חצים), רק כשיש באמת לאן לגלול, ורק
       פעם אחת — תזוזה שחוזרת בכל גלילה היא רעש. */
    var coarse = global.matchMedia('(hover:none),(pointer:coarse)');
    var calm = global.matchMedia('(prefers-reduced-motion:reduce)');
    var hinted = false;
    function nudgeTags() {
      if (hinted || !coarse.matches || !wrap.hasAttribute('data-can-end')) return;
      hinted = true;
      wrap.classList.add('is-hinting');
      if (calm.matches) return;             // החץ מוצג, בלי תנועה
      box.scrollBy({ left: sign * 34, behavior: 'smooth' });
      setTimeout(function () { box.scrollTo({ left: 0, behavior: 'smooth' }); }, 460);
    }

    if ('IntersectionObserver' in global) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          refresh();
          nudgeTags();
          if (hinted) io.disconnect();
        });
      }, { threshold: 0.6 });
      io.observe(wrap);
    }

    return { refresh: refresh };
  }

  /* ---------- השלד ----------
     המדף בונה את ה-markup שלו בעצמו ולא מחפש אלמנטים שהעמוד הכין: שלושה
     עמודים שכותבים את אותן ארבעים שורות HTML הם שלושה מקומות שבהם צריך
     לזכור לשנות aria כשמשהו זז. מה שהעמוד מספק הוא המעטפת בלבד — אלמנט
     אחד ריק, שהמדף גם מסתיר כשאין בו נכסים. */
  function buildSkeleton(root, cfg) {
    var tag = cfg.headingTag || 'h2';
    var info = cfg.info
      ? '<button type="button" class="info-dot" aria-label="מידע על התצוגה"' + (cfg.infoId ? ' data-info-id="' + escAttr(cfg.infoId) + '"' : '') + ' data-info="' +
        escAttr(cfg.info) + '">i</button>'
      : '';
    var head = cfg.title
      ? '<div class="pp-head"><div class="head-line"><' + tag + ' id="' + escAttr(cfg.titleId) + '">' +
        escAttr(cfg.title) + info + '</' + tag + '></div>' +
        '<p class="pp-count" data-pp="count" aria-live="polite"></p></div>'
      : '';

    var body = head +
      '<div class="pp-controls">' +
        /* התגיות נבנות ב-JS מתוך המלאי (renderTags). המעטפת מחזיקה את שני
           חצי הגלילה ואת מסכות הדהייה בקצוות — ראו bindTagsScroller. */
        '<div class="pp-tags-wrap" data-tags-wrap>' +
          '<button type="button" class="pp-tags-nav pp-tags-prev" data-tags-dir="start" ' +
            'aria-label="גלילת התגיות אחורה" tabindex="-1" hidden>' + CHEVRON + '</button>' +
          '<div class="pp-tags" data-pp="tags" role="group" aria-label="תגיות סינון מהירות"></div>' +
          '<button type="button" class="pp-tags-nav pp-tags-next" data-tags-dir="end" ' +
            'aria-label="גלילת התגיות קדימה" tabindex="-1" hidden>' + CHEVRON + '</button>' +
          '<span class="pp-tags-hint" aria-hidden="true">' + CHEVRON + '</span>' +
        '</div>' +
        '<label class="pp-sort" for="' + escAttr(cfg.sortId) + '"><span>מיון</span>' +
          '<select id="' + escAttr(cfg.sortId) + '" data-pp="sort">' +
            '<option value="new">חדשים ראשונים</option>' +
            '<option value="price-asc">מחיר: מהנמוך לגבוה</option>' +
            '<option value="price-desc">מחיר: מהגבוה לנמוך</option>' +
          '</select></label>' +
      '</div>' +
      '<div class="pp-grid" data-pp="grid"></div>' +
      /* שני כפתורים ולא אחד. "להצגת 10 תוצאות נוספות" מאריך את הרשימה, וכל
         לחיצה מאריכה אותה עוד — ואחרי שלוש לחיצות המדף הוא מסך וחצי של
         גלילה בלי שום דרך חזרה חוץ מגלילה ידנית עד לראשו. ‏.pp-less הוא
         הדרך חזרה, והוא מופיע רק כשיש מה לקפל. */
      '<div class="pp-more-wrap">' +
        '<button type="button" class="pp-more" data-pp="more" hidden></button>' +
        '<button type="button" class="pp-less" data-pp="less" hidden>הצגה מצומצמת</button>' +
      '</div>';

    /* ‏cfg.box — מסגרת אחת סביב הכול (כותרת, תגיות, מיון, גריד וכפתור
       "עוד"). היא נולדה בדף הבית, כשהמדף הפרטי והמדף המסחרי התמזגו למדף
       אחד: שתי סקציות זו אחר זו על רקע העמוד נקראו כשתי תצוגות גם אחרי
       שהמלאי שלהן התאחד, ומה שאומר "זו תצוגה אחת" הוא הקו שסוגר אותה.
       המסגרת היא ‎div‎ פנימי ולא הסקציה עצמה: הסקציה היא ‎.wrap‎, והגבול
       עליה היה נצמד לשפת המסך בטלפון במקום להישמר בתוך השוליים. */
    root.innerHTML = cfg.box ? '<div class="pp-box">' + body + '</div>' : body;

    /* ‏cfg.afterGrid — אלמנט שהעמוד הכין (או ה-id שלו) ושיושב בין הגריד
       לכפתור "עוד". הוא מועבר לכאן פעם אחת, כמו שהוא: הגריד מצויר מחדש
       בכל סינון, אבל השלד לא, ולכן הוא נשאר במקומו. בדף הבית זה באנר
       ההדמיות (‏#aiPromo) — ראו initAiPromo() ב-assets/home.js. */
    var after = typeof cfg.afterGrid === 'string' ? document.getElementById(cfg.afterGrid) : cfg.afterGrid;
    var moreWrap = root.querySelector('.pp-more-wrap');
    if (after && moreWrap) moreWrap.parentNode.insertBefore(after, moreWrap);

    if (cfg.title && cfg.titleId) root.setAttribute('aria-labelledby', cfg.titleId);
  }

  /* כותרת ומחיר כטקסט של קישור האריח. מחיר חסר אינו "₪0". */
  function tileLinkText(p) {
    var title = String(p.title || p.property_type || 'נכס').replace(/\s+/g, ' ').trim() || 'נכס';
    var price = Number(p.price);
    var priceText = isFinite(price) && price > 0
      ? '₪' + price.toLocaleString('he-IL') + (p.deal_type === 'rent' ? ' לחודש' : '')
      : '';
    return priceText ? title + ' · ' + priceText : title;
  }

  function createShelf(cfg) {
    var root = typeof cfg.mount === 'string' ? document.getElementById(cfg.mount) : cfg.mount;
    if (!root) return { set: function () {}, setVisualized: function () {}, selectTag: function () { return false; } };

    var fallback = cfg.fallback || defaultFallback;
    var isPromoted = cfg.promoted || defaultPromoted;
    var visualized = new Set();

    buildSkeleton(root, cfg);
    var $ = function (name) { return root.querySelector('[data-pp="' + name + '"]'); };
    var tagsBox = $('tags'), grid = $('grid'), countEl = $('count'),
        moreBtn = $('more'), lessBtn = $('less');

    // shown:0 = "מה שנפתח בהתחלה" — שורה אחת, שמחושבת בזמן הציור לפי הרוחב
    // הנוכחי. לחיצה על "עוד נכסים" קובעת מספר מפורש שגדול ממנה.
    var state = { all: [], tags: new Set(), sort: 'new', shown: 0 };
    var tags = [], byKey = new Map();
    var tagsScroller = bindTagsScroller(tagsBox);

    /* ---------- האריח ----------
       המחיר, הכותרת, שתי שורות המיקום, שורת המאפיינים והתגיות שעל התמונה
       מגיעים כולם מ-assets/property-card.js, ולכן האריח כאן זהה בשלושת
       הדפים. מה שנשאר לעמוד הוא ממלא־המקום (‏cfg.fallback) ומה שהוא רוצה
       להוסיף על התמונה (‏cfg.overlay — כפתור המועדפים בדף הסוכן/ת, סרט
       הספירה לאחור בדף היריד; ‏cfg.rowExtra הוא אותו הדבר לשורה הדחוסה).
       ‏cfg.priceExtra הוא שורה שיושבת **מתחת למחיר** ולא על התמונה — "חוסכים
       כ-₪X בעמלה" בדף היריד — והוא חל גם על האריח וגם על השורה הדחוסה, כי
       משפט שמפרש את המחיר שייך ליד המחיר בשתי התצוגות. */
    function propCard(p) {
      var el = document.createElement('div');
      el.className = 'prop-card pc-cover';
      if (cfg.rowViz) el.dataset.pid = p.id;
      el.innerHTML =
        '<div class="thumb' + (hasPhoto(p) ? '' : ' no-photo') + '">' +
          photoTag(p) +
          fallback(p) +
          PropertyCard.coverVideoHtml(p) +
          (isPromoted(p) ? '<span class="ribbon">מקודם</span>' : '') +
          /* ‏cfg.rowViz (דף הבית עם דגל v10, סבב 4 חלק 2): התג "הדמיית AI" יורד מהתמונה
             לשורת הטקסט - תמונה אמיתית לעולם אינה מסומנת כהדמיה */
          PropertyCard.badgesHtml(p, { aiViz: !cfg.rowViz && visualized.has(p.id), photo: hasPhoto(p) }) +
          PropertyCard.mediaHtml(p) +
          (cfg.overlay ? cfg.overlay(p) : '') +
        '</div>' +
        '<div class="body">' +
          PropertyCard.priceHtml(p) +
          (cfg.priceExtra ? cfg.priceExtra(p) : '') +
          (cfg.rowViz && visualized.has(p.id) ? '<span class="pr-ai pc-ai-row" data-viz-jump>✨ הדמיית AI</span>' : '') +
          PropertyCard.titleHtml(p) +
          PropertyCard.whereHtml(p, cfg.whereOpts) +
          PropertyCard.factsHtml(p) +
        '</div>';
      /* האריח הוא קישור לכל דבר. ‏A-SEO-2 (סבב SEO 1, 28.10.2026): עד עכשיו ‏role="link"‎
         עם ניווט ב-JS - ובדף הבית לא היה קישור אחד לנכס ב-HTML שגוגל רואה. עכשיו ‏<a>‎
         אמיתי שנמתח על כל האריח (‏.pc-link, ‏assets/prop-shelf.css), ולא האריח כולו כעוגן:
         בתוכו יושבים כפתורים וקישורים (מועדפים, "בקשו תמונות") ועוגן בתוך עוגן אינו HTML
         תקין. הם עולים מעליו ב-z-index. המקלדת, הלשונית החדשה ותפריט ההקשר - מה-‏<a>‎. */
      var link = document.createElement('a');
      link.className = 'pc-link';
      link.href = '/property?id=' + encodeURIComponent(p.id);
      /* הטקסט של הקישור, לא רק aria-label: הכותרת והמחיר כבר מצוירים באריח,
         והעותק כאן הוא שם הקישור בלי להגדיל אותו (‏.pc-link-text). */
      var linkText = document.createElement('span');
      linkText.className = 'pc-link-text';
      linkText.textContent = tileLinkText(p);
      link.appendChild(linkText);
      link.addEventListener('click', function (e) {
        /* שכבות האריח (‏assets/property-card.js) יוצרות הקשר ערימה משלהן, ולכן כפתור או
           תגית לחיצה בתוכן אינם יכולים לעלות מעל הקישור. לחיצה שנחתה מעל אחד מהם עוברת
           אליו, כמו לפני A-SEO-2 */
        var under = global.document.elementsFromPoint ? global.document.elementsFromPoint(e.clientX, e.clientY) : [];
        for (var i = 0; i < under.length; i++) {
          var t = under[i];
          if (t === link || !el.contains(t)) continue;
          var hit = t.closest('button, a, [data-viz-jump], .pc-badge.is-ai');
          if (hit && hit !== link && el.contains(hit)) { e.preventDefault(); hit.click(); return; }
        }
        // ‏P1-M: מקור החשיפה נרשם לפני הניווט (‏events.js)
        var box = el.closest && el.closest('[data-browse]');
        if (box && global.shukBrowseMark) global.shukBrowseMark(box.getAttribute('data-browse'), p.id);
      });
      // ראשון באריח: כל מה שבא אחריו ומוצב באותה שכבה נצבע מעליו
      el.insertBefore(link, el.firstChild);
      if (cfg.bindCard) cfg.bindCard(el, p);
      return el;
    }

    /* ---------- שורת הנכס ----------
       האריח שלמעלה הוא ויטרינה: הוא מוכר נכס אחד בכל פעם, ולכן התמונה בו
       היא הכרטיס. בטלפון, מהשורה השנייה ומטה, צריך כלי סריקה — שלוש שורות
       ותמונונת, בדיוק כמו "הנכסים שלי" ב-CRM.

       השורה כולה היא הקישור ולא כפתור בקצה: שטח נגיעה של 74px על 400px
       גדול פי כמה מכפתור, וה-‎<a>‎ נותן גם פתיחה בלשונית חדשה ותפריט הקשר.
       החץ הוא הסימן שזה קישור. */
    function propRow(p) {
      var el = document.createElement('a');
      el.className = 'prop-row';
      el.href = '/property?id=' + encodeURIComponent(p.id);
      // התגית אומרת מכירה או השכרה, ולכן גם הגוון שלה נגזר מזה בלבד. גוון
      // "מסחרי" על תגית שכתוב בה "למכירה" הוא שני מסרים באותו מקום.
      el.setAttribute('data-deal', p.deal_type === 'rent' ? 'rent' : 'sale');

      var hood = p.neighborhood_name || p.city || '';
      var what = [p.property_type, hood].filter(Boolean).join(' · ');

      // אותם מאפיינים ובאותו סדר של האריח, כדי ששתי התצוגות לא יספרו סיפור שונה
      var facts = [];
      if (p.rooms) facts.push((Math.round(Number(p.rooms) * 10) / 10) + ' חד׳');
      if (p.size_sqm) facts.push(Number(p.size_sqm).toLocaleString('he-IL') + ' מ״ר');
      if (p.floor !== null && p.floor !== undefined && p.floor !== '') {
        facts.push(Number(p.floor) === 0 ? 'קומת קרקע' : 'קומה ' + p.floor);
      }
      if (PropertyCard.hasFeature(p, 'parking')) facts.push('חניה');

      var price = Number(p.price);
      var priceText = (isFinite(price) && price > 0)
        ? '<span class="pr-num">₪' + price.toLocaleString('he-IL') + '</span>' +
          (p.deal_type === 'rent' ? '<span class="per"> לחודש</span>' : '')
        : 'לפי בקשה';
      var deal = p.deal_type === 'rent' ? 'להשכרה' : 'למכירה';

      el.innerHTML =
        /* ‏cfg.rowExtra הוא המקבילה של cfg.overlay לשורה הדחוסה: מה שהעמוד
           רוצה להוסיף על התמונונת (ספירת היריד בדף הבתים הפתוחים). בלעדיו
           הטלפון היה מציג את אותם נכסים בלי מה שמבדיל אותם, כי מ-520px
           ומטה כל האריחים מלבד הראשון הם שורות. */
        '<span class="pr-thumb">' + photoTag(p, '74px') + fallback(p) +
          (isPromoted(p) ? '<span class="pr-promo">מקודם</span>' : '') +
          (cfg.rowExtra ? cfg.rowExtra(p) : '') + '</span>' +
        '<span class="pr-main">' +
          '<span class="pr-line pr-what">' + escAttr(what) + '</span>' +
          '<span class="pr-line pr-facts">' + escAttr(facts.join(' · ')) + '</span>' +
          '<span class="pr-line pr-price"><span class="pr-amt">' + priceText + '</span><span class="pr-deal">' + deal + '</span>' +
            // ‏cfg.rowViz (דף הבית עם דגל v10): אותה תגית של האריח, גם בשורה הדחוסה
            (cfg.rowViz && visualized.has(p.id) ? '<span class="pr-ai" data-viz-jump>✨ הדמיית AI</span>' : '') + '</span>' +
          (cfg.priceExtra ? cfg.priceExtra(p) : '') +
        '</span>' +
        '<svg class="pr-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
      return el;
    }

    /* ---------- רצועת הרילס (טלפון, ‏cfg.reels) ----------
       הרילס של המערכת הוא 9:16, והוויטרינה שבראש המדף בטלפון היא אריח
       לרוחב: הסרטון נכנס אליה שלם (‏pc-portrait) עם פס שחור מכל צד, וזה
       מה שהגולש/ת ראה/תה ראשון. כשיש במלאי ולו רילס אחד, האריח הזה מתחלף
       ברצועה של אריחים אנכיים - שניים וחצי במסך, השלישי חצוי - שגוללת
       על כל הרילסים של המדף (אחרי התגיות, בסדר אקראי שמתחלף בכל טעינת
       דף - ראו reelOrder). כל אריח הוא קישור לדף הנכס, כמו כל אריח אחר.

       מנגן רילס אחד: זה שבתחילת הרצועה מבין אלה שנראים בה בשלמותם,
       ורק כשהרצועה עצמה על המסך. ‏src נכתב רק אז ונמחק כשהוא יוצא
       (‏PropertyCard.playVideo / stopVideo - אותה תקרה של האריחים,
       MAX_PLAYING = 1), ולכן בכל רגע יורד סרטון אחד לכל היותר.
       ‏reduced-motion, Save-Data ו-2G: פוסטרים בלבד, בלי אלמנט וידאו
       (‏PropertyCard.motionAllowed).

       אלמנט הווידאו נוצר בעצלתיים: הרצועה מחזיקה את כל הרילסים של המדף,
       ו-‎<video>‎ לכל אחד מהם - גם עם preload="none" - הוא עשרות אלמנטי
       מדיה בשביל שניים וחצי שרואים. האריח נולד עם ‎data-reel‎ בלבד, והווידאו
       נכנס אליו כשהוא מתקרב לחלון הרצועה (‏rootMargin של רוחב מסך). */
    /* הפוסטר: אריח 9:16 ברוחב של כ-40% מהמסך, שעל טלפון עם DPR 3 הוא
       כ-450×800 פיקסלים אמיתיים. ‏resize=cover לממדים האלה - האריח ממילא
       מציג אותו ב-object-fit:cover, ותמונה ראשונה לרוחב (המקרה הנפוץ כשאין
       video_poster_url) ב-240 לרוחב הייתה נמתחת פי שש ומטושטשת. */
    var REEL_POSTER_W = 450, REEL_POSTER_H = 800;
    var REEL_SETTLE_MS = 500;
    var REEL_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
    var REEL_FILM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>';

    function reelPoster(p) {
      var u = p.video_poster_url;
      if (typeof u !== 'string' || !/^https?:\/\//i.test(u.trim())) u = hasPhoto(p) ? p.images[0] : '';
      return u ? PropertyCard.imageUrl(u.trim(), REEL_POSTER_W, REEL_POSTER_H) : '';
    }

    function reelTile(p) {
      var src = PropertyCard.reelUrl(p);
      var poster = reelPoster(p);
      var hood = p.neighborhood_name || p.city || '';
      var what = [p.property_type, hood].filter(Boolean).join(' · ');
      var price = Number(p.price);
      // בלי "לחודש": ברוחב של כ-100px הוא דחף את המספר ל-ellipsis, והתגית "להשכרה" שעל האריח כבר אומרת זאת
      var priceText = (isFinite(price) && price > 0) ? '₪' + price.toLocaleString('he-IL') : 'לפי בקשה';
      var el = document.createElement('a');
      el.className = 'pp-reel';
      el.href = '/property?id=' + encodeURIComponent(p.id);
      el.setAttribute('data-deal', p.deal_type === 'rent' ? 'rent' : 'sale');
      // הווידאו עצמו נוצר ב-bindReelsStrip כשהאריח מתקרב לחלון הרצועה
      if (PropertyCard.motionAllowed()) el.setAttribute('data-reel', src);
      el.innerHTML =
        '<span class="pp-reel-media">' +
          (poster ? '<img class="pp-reel-poster" src="' + escAttr(poster) + '" alt="' + escAttr(global.ListingMedia ? global.ListingMedia.alt(p) : '') + '" loading="lazy" decoding="async">' : '') +
          '<span class="pp-reel-play" aria-hidden="true">' + REEL_ICON + '</span>' +
          '<span class="pp-reel-deal">' + (p.deal_type === 'rent' ? 'להשכרה' : 'למכירה') + '</span>' +
          // הצבע של "מקודם" מגיע מ-design-system.css (‏.promoted-flag); כאן רק המיקום
          (isPromoted(p) ? '<span class="promoted-flag pp-reel-promo">מקודם</span>' : '') +
        '</span>' +
        '<span class="pp-reel-price">' + priceText + '</span>' +
        '<span class="pp-reel-what">' + escAttr(what) + '</span>' +
        '<span class="pc-link-text">' + escAttr(tileLinkText(p)) + '</span>';
      el.addEventListener('click', function () {
        // ‏P1-M: מקור החשיפה נרשם לפני הניווט, כמו באריח (‏events.js)
        var box = el.closest('[data-browse]');
        if (box && global.shukBrowseMark) global.shukBrowseMark(box.getAttribute('data-browse'), p.id);
      });
      return el;
    }

    /* המפתח של הרצועה: מי בפנים ובאיזה סדר. ‏renderGrid רץ גם כשהרילסים לא
       השתנו (‏setVisualized מיד אחרי הציור הראשון, "עוד", מיון שלא נגע בהם),
       ורצועה שנבנית מחדש מוחקת את ה-src של הרילס שמנגן ומורידה אותו שוב
       מאפס. רצועה עם אותו מפתח נשארת כמו שהיא ורק חוזרת לגריד. */
    function reelsKey(reels) { return reels.map(function (p) { return p.id; }).join('|'); }

    /* הסדר ברצועה אקראי, ומתחלף בכל טעינת דף (תומר, 11.11.2026): בסדר
       של המדף אותו רילס - החדש ביותר - היה פותח את הרצועה לכל מבקר/ת, בכל
       ביקור, והשאר לא נראו. הגרלה אחת לכל נכס לכל טעינה (‏reelRank), ולא
       בכל ציור: תגית או מיון שמציירים את הגריד מחדש משאירים את הסדר כמו
       שהוא, אחרת הרצועה הייתה מתערבבת מול העיניים ונבנית מחדש (‏reelsKey)
       באמצע ניגון. מקודמים נשארים ראשונים - כמו בשאר המדף - ומוגרלים בינם
       לבין עצמם. */
    var reelRank = new Map();
    function reelOrder(list) {
      return list.slice().sort(function (a, b) {
        var pa = isPromoted(a) ? 1 : 0, pb = isPromoted(b) ? 1 : 0;
        if (pa !== pb) return pb - pa;
        if (!reelRank.has(a.id)) reelRank.set(a.id, Math.random());
        if (!reelRank.has(b.id)) reelRank.set(b.id, Math.random());
        return reelRank.get(a.id) - reelRank.get(b.id);
      });
    }

    function reelsStrip(reels) {
      var strip = document.createElement('div');
      strip.className = 'pp-reels';
      strip.setAttribute('role', 'region');
      strip.setAttribute('aria-label', 'רילס של נכסים');
      strip.dataset.key = reelsKey(reels);
      strip.innerHTML =
        '<div class="pp-reels-head">' +
          '<span class="pp-reels-title">' + REEL_FILM + 'רילס של נכסים</span>' +
          '<span class="pp-reels-n">' + (reels.length === 1 ? 'סרטון אחד'
            : reels.length.toLocaleString('he-IL') + ' סרטונים') + '</span>' +
        '</div>' +
        '<div class="pp-reels-track" data-pp="reels"></div>';
      var track = strip.querySelector('[data-pp="reels"]');
      reels.forEach(function (p) { track.appendChild(reelTile(p)); });
      bindReelsStrip(strip, track);
      return strip;
    }

    function bindReelsStrip(strip, track) {
      var tiles = Array.prototype.slice.call(track.querySelectorAll('.pp-reel[data-reel]'));
      if (!tiles.length || !('IntersectionObserver' in global)) return;

      var inView = false;          // הרצועה עצמה על המסך
      var fully = new Set();       // אריחים שנראים בשלמותם בתוך הרצועה
      var current = null;          // הווידאו שאמור לנגן עכשיו
      var pending = null;          // הווידאו שימתין REEL_SETTLE_MS לפני שיתחיל
      var settleTimer = null;

      /* אלמנט הווידאו של אריח - נוצר בפעם הראשונה שמבקשים אותו (האריח
         התקרב לחלון הרצועה), ומאז נשאר בו. */
      function videoOf(t) {
        var v = t.querySelector('video.pp-reel-video');
        if (v) return v;
        v = document.createElement('video');
        v.className = 'pp-reel-video';
        v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'none';
        v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
        v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
        v.setAttribute('data-pc-video', t.getAttribute('data-reel'));
        // המחלקה נקבעת ממה שקרה בפועל ולא מהבקשה: ניגון שנחסם משאיר את הפוסטר ואת הסימן
        v.addEventListener('playing', function () { t.classList.add('is-playing'); });
        v.addEventListener('pause', function () { t.classList.remove('is-playing'); });
        v.addEventListener('error', function () {
          v.dataset.err = '1';
          t.classList.remove('is-playing');
          if (current === v) { current = null; pick(); }
        });
        var media = t.querySelector('.pp-reel-media');
        media.insertBefore(v, media.querySelector('.pp-reel-play'));
        return v;
      }

      function pick() {
        var next = null;
        if (inView) {
          for (var i = 0; i < tiles.length; i++) {
            if (!fully.has(tiles[i])) continue;
            var v = videoOf(tiles[i]);
            if (!v.dataset.err) { next = v; break; }
          }
        }
        if (next === current) {
          clearTimeout(settleTimer); settleTimer = null; pending = null;
          /* אריח אחר בדף (ריחוף, פוקוס מהמקלדת) יכול לתפוס את התקרה ולהשהות
             את הרילס בלי שהבחירה כאן השתנתה - חוזרים לנגן אותו */
          if (current && current.paused) PropertyCard.playVideo(current);
          return;
        }
        if (current) {
          /* ‏stopVideo מוחק את ה-src וקורא ל-load(), וזה מבטל את אירוע ה-pause
             שהיה בדרך - המחלקה יורדת כאן ולא מחכה לאירוע שלא יגיע */
          PropertyCard.stopVideo(current, true);
          current.closest('.pp-reel').classList.remove('is-playing');
          current = null;
        }
        /* הרילס הבא מתחיל רק אחרי שהבחירה עמדה REEL_SETTLE_MS: ניגון הוא
           הורדה של הקובץ (כ-5MB), וגלילה לאורך הרצועה התחילה אחד בכל אריח
           שחלף - שבעה רילסים וכ-40MB ב-25 שניות (המדידה ב-docs/home-property-shelves.md).
           אותה בחירה שכבר ממתינה אינה מאפסת את השעון. */
        if (next === pending) return;
        clearTimeout(settleTimer); settleTimer = null;
        pending = next;
        if (!next) return;
        settleTimer = setTimeout(function () {
          settleTimer = null;
          current = pending; pending = null;
          PropertyCard.playVideo(current);
        }, REEL_SETTLE_MS);
      }

      // אריח שמתקרב לחלון הרצועה (רוחב מסך מכל צד) מקבל את אלמנט הווידאו שלו
      var near = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { videoOf(en.target); near.unobserve(en.target); } });
      }, { root: track, rootMargin: '0px 100%' });
      tiles.forEach(function (t) { near.observe(t); });

      var inTrack = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting && en.intersectionRatio >= 0.9) fully.add(en.target);
          else fully.delete(en.target);
        });
        pick();
      }, { root: track, threshold: [0, 0.9] });
      tiles.forEach(function (t) { inTrack.observe(t); });

      var onScreen = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { inView = en.isIntersecting && en.intersectionRatio >= 0.5; });
        pick();
      }, { threshold: [0, 0.5] });
      onScreen.observe(strip);

      /* רצועה שיורדת מה-DOM (הרילסים השתנו) משחררת את הצופים ואת הווידאו
         שלה - אחרת הם ממשיכים להחזיק אותה ואת הקובץ. ‏renderGrid קורא לזה
         לפני שהוא מרוקן את הגריד. */
      strip._teardown = function () {
        near.disconnect();
        inTrack.disconnect();
        onScreen.disconnect();
        clearTimeout(settleTimer); settleTimer = null; pending = null;
        if (current) PropertyCard.stopVideo(current, true);
        current = null;
      };
    }

    /* ---------- התגיות המובנות ----------
       שתי קבוצות. **עסקה** — מכירה/השכרה, מה שהפרדת הרצועות אמרה קודם בלי
       שאפשר היה לבטל אותה. **סוג נכס** — נבנית מהמלאי עצמו ולא מרשימה
       קשיחה: בתצוגה הפרטית "דירה" מתפצלת לפי מספר חדרים ("דירות 4 חד׳"),
       וכל סוג אחר נכנס בשמו. תגית שאין מאחוריה ולו נכס אחד פשוט לא נבנית,
       ולכן אין כאן לחיצה שמחזירה רשימה ריקה.

       קבוצה שנשארה עם תגית אחת יורדת כולה: תגית שמסמנת את *כל* המלאי לא
       מסננת כלום, והיא רק תופסת שורה ומזמינה לחיצה שלא משנה דבר.

       בתוך קבוצה התגיות מצטברות (מכירה *או* השכרה), ובין הקבוצות הן
       מצטלבות (השכרה *וגם* 3 חדרים).

       ‏הספירה שעל התגית היא מתוך כל מלאי המדף ולא מתוך התוצאה הנוכחית:
       מספר שמשתנה בכל לחיצה מפסיק לענות על השאלה שבגללה מסתכלים עליו. */
    function buildTags() {
      var list = state.all;

      /* תגית מקבלת את הספירה שלה מתוך כל מלאי המדף, ותגית ריקה לא נבנית. */
      function counted(defs) {
        return defs.map(function (t) {
          return { key: t.key, group: t.group, label: t.label, test: t.test, count: list.filter(t.test).length };
        }).filter(function (t) { return t.count > 0; });
      }

      /* **קטגוריה** — פרטי מול מסחרי. היא נבנית רק במדף שמחזיק את שני
         המלאים (‏cfg.categoryTags — דף הבית), ובדיוק מאותו נימוק שבגללו
         "מכירה/השכרה" היא תגית ולא שתי רצועות: הקטגוריה היא מאפיין של
         הנכס ולא מבנה של העמוד. בדף המשרד ובדף הסוכן/ת יש מדף לכל
         קטגוריה, ושם התגית הייתה מסמנת את כל המלאי בלי לסנן דבר. */
      var cats = cfg.categoryTags ? counted([
        { key: 'cat:private', group: 'cat', label: 'פרטי', test: function (p) { return !isCommercial(p); } },
        { key: 'cat:commercial', group: 'cat', label: 'מסחרי', test: isCommercial },
      ]) : [];

      var deals = counted([
        /* ‏cfg.saleResidential (‏F4, ‏C4 - דף הבית עם הדגל): "מכירה" ו"השכרה" הם מגורים בלבד, כמו
           המשפט ("הכול · 120"); המסחרי - בתגית "מסחרי" */
        { key: 'sale', group: 'deal', label: 'מכירה', test: function (p) { return p.deal_type !== 'rent' && !(cfg.saleResidential && isCommercial(p)); } },
        { key: 'rent', group: 'deal', label: 'השכרה', test: function (p) { return p.deal_type === 'rent' && !(cfg.saleResidential && isCommercial(p)); } },
      ]);

      var rooms = new Map();   // '4' → כמה דירות 4 חדרים
      var types = new Map();   // 'יחידת דיור' → כמה
      list.forEach(function (p) {
        var type = ppTypeOf(p);
        var key = ppRoomsKey(p);
        if (cfg.roomsType && type === cfg.roomsType && key) {
          rooms.set(key, (rooms.get(key) || 0) + 1);
        } else if (type) {
          types.set(type, (types.get(type) || 0) + 1);
        }
      });

      var roomTags = Array.from(rooms.entries())
        .sort(function (a, b) { return Number(a[0]) - Number(b[0]); })
        .map(function (entry) {
          var key = entry[0];
          return {
            key: 'rooms:' + key, group: 'kind', label: cfg.roomsLabel + ' ' + key + ' חד׳', count: entry[1],
            test: function (p) { return ppTypeOf(p) === cfg.roomsType && ppRoomsKey(p) === key; },
          };
        });

      var typeTags = Array.from(types.entries())
        .sort(function (a, b) { return b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'he'); })
        .map(function (entry) {
          var type = entry[0];
          return {
            key: 'type:' + type, group: 'kind', label: type, count: entry[1],
            test: function (p) { return ppTypeOf(p) === type; },
          };
        });

      /* החדרים קודם — הם השאלה הראשונה של מי שמחפש דירה — ושאר הסוגים
         ממלאים את מה שנשאר עד התקרה, לפי כמה מהם יש. */
      // ‏kindTagsMax: 0 - בלי תגיות חדרים וסוגים (דף הבית ב-v10: הם בחלון הסינון, R5-3C)
      var kinds = roomTags.concat(typeTags).slice(0, cfg.kindTagsMax == null ? PP_KIND_TAGS_MAX : cfg.kindTagsMax);

      /* ‏cfg.vizTag (דף הבית עם דגל v10): "✨ עם הדמיה" ראשונה בשורה - נכסים שיש להם
         הדמיית AI מפורסמת (‏setVisualized). בלי הדמיות במלאי - אין תגית */
      var vizTags = cfg.vizTag && visualized.size ? counted([
        { key: 'viz', group: 'viz', label: '✨ עם הדמיה', test: function (p) { return visualized.has(p.id); } },
      ]) : [];

      tags = [].concat(
        vizTags,
        cats.length > 1 ? cats : [],
        deals.length > 1 ? deals : [],
        kinds.length > 1 ? kinds : []
      );
      byKey = new Map(tags.map(function (t) { return [t.key, t]; }));
      // תגית שנעלמה מהמלאי (הנכס האחרון שלה ירד) לא נשארת דלוקה בשקט
      state.tags = new Set(Array.from(state.tags).filter(function (k) { return byKey.has(k); }));
    }

    function matches(p) {
      var byGroup = new Map();
      state.tags.forEach(function (key) {
        var tag = byKey.get(key);
        if (!tag) return;
        if (!byGroup.has(tag.group)) byGroup.set(tag.group, []);
        byGroup.get(tag.group).push(tag);
      });
      var groups = Array.from(byGroup.values());
      for (var i = 0; i < groups.length; i++) {
        var hit = groups[i].some(function (t) { return t.test(p); });
        if (!hit) return false;
      }
      return true;
    }

    /* הסדר: סדר ההעלאה (החדשים ראשונים), עדיפות למי שיש לו מה להראות,
       ובראש הכול עד שני נכסים מקודמים.

       ‏sortByMedia הוא מה שמפריד בין "לפי סדר ההעלאה" לבין מדף שמתחיל
       בשלושה ממלאי־מקום: סרטון קודם לתמונות, תמונות קודמות לאין־תמונה.
       הוא מיון *יציב*, ולכן בתוך כל דרגת מדיה סדר ההעלאה נשמר במלואו —
       כלומר זו העדפה בתצוגה ולא דירוג מחדש של המלאי.

       הקידום מוצמד לראש אחרי כן, ולכן הוא גובר גם על תמונה — זה מה שנקנה.

       במיון לפי מחיר אין אף אחת משתי השכבות האחרונות: רשימה שמתחילה במחיר
       הגבוה ביותר כשביקשו "מהנמוך לגבוה" היא רשימה שבורה, וגם נכס בתשלום
       לא שווה את זה. */
    /* מחיר למ״ר (‏price_unit = 'sqm') - כפול השטח, אחרת חנות ב-140 ₪ למ״ר היא
       "הזולה ביותר". ‏price_total מהמסד, ובלעדיה אותה נוסחה - כמו
       SearchCore.comparablePrice, שאינו נטען בכל דף שמצייר מדף. docs/price-unit.md */
    function comparablePrice(p) {
      if (p.price_total !== undefined && p.price_total !== null) return Number(p.price_total);
      if (p.price === null || p.price === undefined) return null;
      var price = Number(p.price);
      if (p.price_unit !== 'sqm') return price;
      var area = Number(p.built_size_sqm) || Number(p.size_sqm) || 0;
      return area > 0 ? Math.round(price * area) : price;
    }

    function ordered() {
      var list = state.all.filter(matches);

      if (state.sort === 'price-asc' || state.sort === 'price-desc') {
        var dir = state.sort === 'price-asc' ? 1 : -1;
        var value = function (p) { var n = comparablePrice(p); return (n !== null && isFinite(n) && n > 0) ? n : null; };
        // "לפי בקשה" יורד לסוף בשני הכיוונים: הוא לא המחיר הנמוך ביותר, הוא
        // היעדר מחיר.
        return list.slice().sort(function (a, b) {
          var x = value(a), y = value(b);
          // v10 (סבב 4 חלק 3 §8): בשוויון - נכס עם תמונה קודם
          var ph = global.NoPhoto && global.NoPhoto.on() ? (hasPhoto(b) - hasPhoto(a)) : 0;
          if (x === null || y === null) return ((x === null) - (y === null)) || ph;
          return ((x - y) * dir) || ph;
        });
      }

      var pool = PropertyCard.sortByMedia(newestFirst(list));
      var promoted = pool.filter(isPromoted).slice(0, PP_PROMOTED);
      var promotedIds = new Set(promoted.map(function (p) { return p.id; }));
      return promoted.concat(pool.filter(function (p) { return !promotedIds.has(p.id); }));
    }

    function renderTags() {
      if (!tagsBox) return;
      tagsBox.innerHTML = '';

      /* "ניקוי הכל" בתחילת השורה ולא בסופה: השורה גוללת, וכפתור שמבטל את
         הסינון שיושב אחרי שתים-עשרה תגיות הוא כפתור שצריך לחפש. */
      if (state.tags.size) {
        var clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'pp-clear';
        clear.textContent = '✕ ניקוי הכל';
        tagsBox.appendChild(clear);
      }

      tags.forEach(function (tag) {
        var on = state.tags.has(tag.key);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pp-tag';
        btn.dataset.ppTag = tag.key;
        btn.setAttribute('aria-pressed', String(on));
        // ה-✕ על תגית דלוקה הוא מה שאומר שאפשר לכבות אותה. הוא אינו כפתור
        // נפרד — כל התגית היא שטח הלחיצה שמסיר את הסינון — ולכן
        // ‎aria-hidden‎: מקריא מסך כבר שומע "לחוץ" מ-‎aria-pressed‎.
        btn.innerHTML = escAttr(tag.label) +
          '<span class="pp-tag-n">' + tag.count.toLocaleString('he-IL') + '</span>' +
          (on ? '<span class="pp-tag-x" aria-hidden="true">✕</span>' : '');
        btn.title = on ? 'הסרת הסינון "' + tag.label + '"' : 'סינון לפי "' + tag.label + '"';
        tagsBox.appendChild(btn);
      });

      // אחרי כל ציור: מספר התגיות והרוחב שלהן השתנו, ואיתם מה שיש לאן לגלול
      tagsScroller.refresh();
    }

    /* מדף בלי נכסים יורד לגמרי: כותרת מעל גריד ריק נראית כמו תקלה, ובעפולה
       יש ימים שאין בהם ולו נכס מסחרי אחד. */
    function renderGrid() {
      root.hidden = !state.all.length;
      if (!state.all.length) return;

      var items = ordered();
      /* ‏cfg.invite (דף הבית עם דגל v10): כרטיס הזמנה להחלקה כתא הראשון. הוא אינו נכס - לא
         נספר, ובמחשב תופס תא אחד מהשורה הראשונה במקום הנכס האחרון בה, כדי שלא תיווצר שורה יתומה */
      var invite = cfg.invite && items.length ? cfg.invite() : null;
      var compact = ppNarrow.matches;

      /* ‏cfg.reels בטלפון: כשיש רילס במלאי המסונן, רצועת הרילס תופסת את
         מקום הוויטרינה (האריח שהרילס ישב בו עם פסים שחורים), והנכסים
         שנפתחים הם שורות דחוסות. **הרילסים עצמם אינם חוזרים כשורות**:
         ‏sortByMedia מעלה אותם לראש, ובלי זה שתי השורות הראשונות היו אותם
         שני נכסים שבדיוק מוצגים ברצועה מעליהן. הם נספרים במונה ובמפה כרגיל -
         רק התצוגה שלהם כאן היא הרצועה, ולכן גם "עוד" סופר/ת את מה שנשאר
         בלעדיהם. בלי רילס - כמו קודם. */
      var reels = (compact && cfg.reels && items.length) ? reelOrder(items.filter(PropertyCard.isReel)) : [];
      var pool = items;
      if (reels.length) {
        var reelIds = new Set(reels.map(function (p) { return p.id; }));
        pool = items.filter(function (p) { return !reelIds.has(p.id); });
      }
      var shown = pool.slice(0, Math.max(1, limit() - (invite && !compact && state.shown === 0 ? 1 : 0)));

      /* הרצועה הקודמת נשארת אם הרילסים לא השתנו (‏reelsKey) - ציור מחדש
         בגלל "עוד", מיון או setVisualized אינו מפיל את הרילס שמנגן. רצועה
         עם רילסים אחרים משחררת קודם את הצופים ואת הווידאו שלה. */
      var oldStrip = grid.querySelector('.pp-reels');
      var strip = null;
      if (oldStrip) {
        if (reels.length && oldStrip.dataset.key === reelsKey(reels)) strip = oldStrip;
        else if (oldStrip._teardown) oldStrip._teardown();
      }
      /* הרצועה שנשארת אינה יוצאת מה-DOM ולו לרגע: הוצאה והחזרה מדליקות את
         הצופים שלה ב"לא נראית" ואז ב"נראית", וזה מוחק את ה-src ומתחיל את
         הרילס מאפס - בדיוק מה שהשמירה באה למנוע. מוחקים את כל השאר סביבה. */
      if (strip) Array.prototype.forEach.call(Array.prototype.slice.call(grid.children), function (c) { if (c !== strip) c.remove(); });
      else grid.innerHTML = '';
      if (invite) grid.insertBefore(invite, strip);
      if (!items.length) {
        var empty = document.createElement('p');
        empty.className = 'pp-empty';
        empty.textContent = 'אין נכסים שמתאימים לתגיות שנבחרו.';
        grid.appendChild(empty);
      } else {
        if (reels.length && !strip) grid.appendChild(reelsStrip(reels));
        shown.forEach(function (p, i) {
          grid.appendChild((compact && (i > 0 || reels.length)) ? propRow(p) : propCard(p));
        });
      }

      if (countEl && cfg.countText) {
        countEl.textContent = cfg.countText(items.length, state.all.length);
      }

      if (moreBtn) {
        var rest = pool.length - shown.length;
        moreBtn.hidden = rest <= 0;
        // המספר על הכפתור הוא מה שהלחיצה תוסיף, ולא הזנב כולו: כפתור
        // שמבטיח "עוד 62 נכסים" ומוסיף עשרה משקר פעם אחת לכל לחיצה.
        var add = Math.min(rest, PP_PAGE);
        moreBtn.textContent = add === 1
          ? 'להצגת תוצאה אחת נוספת'
          : 'להצגת ' + add.toLocaleString('he-IL') + ' תוצאות נוספות';
      }

      /* "הצגה מצומצמת" מופיע רק כשהרשימה באמת התארכה מעבר למה שנפתח
         מעצמו — כלומר רק אחרי לחיצה על "עוד". כפתור קיפול מתחת למדף שלא
         נפתח הוא כפתור שלא עושה כלום. */
      if (lessBtn) lessBtn.hidden = shown.length <= firstPage();
    }

    /* כמה אריחים לצייר עכשיו. הרצפה היא ‎cfg.rows‎ שורות מלאות ברוחב
       הנוכחי (ברירת המחדל: אחת), ומעליה יושב מה שלחיצות "עוד נכסים"
       הוסיפו.

       ‏cfg.rows קיים בגלל דף הבית: שני מדפים בני שורה אחת התמזגו שם למדף
       אחד, ושורה אחת במקום שתיים הייתה מורידה חצי מהמלאי שנפתח. בטלפון
       הרצפה אינה מושפעת — שם היא הכרטיס המוגדל ואחריו ‎PP_MOBILE_ROWS‎
       שורות דחוסות, בכל מדף. */
    var shelfRows = Math.max(1, Number(cfg.rows) || 1);
    function firstPage() {
      return ppNarrow.matches ? (1 + PP_MOBILE_ROWS) : ppCols(grid) * shelfRows;
    }
    function limit() {
      var first = firstPage();
      return state.shown > first ? state.shown : first;
    }

    /* כל שינוי בסינון או במיון מחזיר לעמוד הראשון: "עוד נכסים" שנלחץ לפני
       הסינון היה משאיר גריד ארוך של תוצאות אחרות. */
    function reset() { state.shown = 0; }

    /* ---------- התגיות הן חיפוש, ולכן מישהו מעליהן צריך לדעת ----------
       תגיות המדף סיננו עד כה את הגריד בלבד. בדף הבית יש מעליו מפה שמציגה
       את אותו מלאי בדיוק, והיא נשארה מלאה בפינים של נכסים שהסינון כבר
       הוריד — כלומר המשתמש/ת סיננ/ה ל"דירות 3 חדרים" וראה/תה מעל זה את כל
       המלאי. ‏cfg.onFilter מוסר את הרשימה המסוננת למי שהרכיב את המדף, והוא
       מחליט מה לעשות איתה; מדף שלא מסר onFilter (דף המשרד, דף הסוכן/ת)
       מתנהג בדיוק כמו קודם.

       ‏filtered=false אינו "רשימה ריקה" אלא "אין סינון" — זה מה שמחזיר את
       המפה למה שהיה לפני התגיות במקום לצייר עליה את כל המלאי כתוצאת חיפוש. */
    function notifyFilter() {
      if (typeof cfg.onFilter !== 'function') return;
      cfg.onFilter(ordered(), state.tags.size > 0);
    }

    // המאזינים נקשרים פעם אחת לקונטיינרים שנבנו כאן, ולא לכפתורים שנבנים
    // מחדש בכל ציור.
    if (tagsBox) tagsBox.addEventListener('click', function (e) {
      if (e.target.closest('.pp-clear')) {
        state.tags.clear();
      } else {
        var btn = e.target.closest('.pp-tag');
        if (!btn) return;
        var key = btn.dataset.ppTag;
        if (state.tags.has(key)) state.tags.delete(key);
        else state.tags.add(key);
      }
      reset();
      renderTags();
      renderGrid();
      notifyFilter();
    });

    var sortEl = $('sort');
    if (sortEl) sortEl.addEventListener('change', function (e) {
      state.sort = e.target.value;
      reset();
      renderGrid();
    });

    if (moreBtn) moreBtn.addEventListener('click', function () {
      state.shown = limit() + PP_PAGE;
      renderGrid();
    });

    /* קיפול חזרה למה שנפתח מעצמו. הגלילה אל ראש המדף היא חלק מהפעולה ולא
       תוספת: אחרי שלוש לחיצות על "עוד" הכפתור נמצא מסך וחצי מתחת לכותרת,
       והקיפול לבדו היה משאיר את העין בתוך פוטר העמוד בלי שום הקשר.
       ‏block:'start' ולא scrollTop — המדף יושב בתוך הזרימה הרגילה של העמוד. */
    if (lessBtn) lessBtn.addEventListener('click', function () {
      reset();
      renderGrid();
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    /* חצייה של נקודת שבירה (סיבוב מכשיר, שינוי גודל חלון) מציירת מחדש: גם
       כדי שלא יישאר גריד של שורות דחוסות ברוחב דסקטופ, וגם כדי שהשורה
       הראשונה תמשיך למלא בדיוק עמודה־עמודה. ‏addListener הוא הנפילה־לאחור
       ל-Safari שלפני 14, שבו ל-MediaQueryList אין addEventListener. */
    PP_MQ.forEach(function (mq) {
      if (mq.addEventListener) mq.addEventListener('change', function () { renderGrid(); });
      else if (mq.addListener) mq.addListener(function () { renderGrid(); });
    });

    return {
      set: function (list) {
        state.all = Array.isArray(list) ? list : [];
        buildTags();
        renderTags();
        renderGrid();
        /* מלאי שנחת אחרי שכבר נבחרה תגית (המסחריים מגיעים משאילתה שנייה
           ולא מסונכרנת) משנה את הרשימה המסוננת, ולכן מי שמאזין לה חייב
           לקבל אותה מחדש. בלי סינון פעיל אין מה לעדכן — המפה מציגה ממילא
           את מה שהחיפוש החזיר לה. */
        if (state.tags.size) notifyFilter();
      },
      /* תגית "הדמיית AI" מגיעה בשאילתה שנייה שלא מעכבת את ההצגה הראשונה,
         ולכן היא נמסרת בנפרד ומציירת מחדש רק את מה שכבר על המסך. */
      setVisualized: function (ids) {
        visualized = ids || new Set();
        if (cfg.vizTag && state.all.length) { buildTags(); renderTags(); }
        if (state.all.length) renderGrid();
      },
      /* הדלקת תגית מבחוץ (עוגן הפוטר). מחזירה false כשאין תגית כזו במלאי,
         כדי שהעוגן לא יגלול לתצוגה שלא השתנתה. ‏key ריק מכבה את הסינון
         כולו — זה מה ש"כל הנכסים" בפוטר אומר, כשמגיעים אליו מתוך עוגן
         שהדליק תגית. */
      /* ‏add (‏A2-5): מוסיף לתגיות שכבר דלוקות במקום להחליף אותן - "מכירה" ו"דירות 4 חד׳"
         יחד, כשמגיעים לדף היריד מרשימת ההחלקה */
      selectTag: function (key, add) {
        if (!key) {
          if (!state.tags.size) return true;
          state.tags.clear();
          reset();
          renderTags();
          renderGrid();
          notifyFilter();
          return true;
        }
        if (!byKey.has(key)) return false;
        if (add) state.tags.add(key); else state.tags = new Set([key]);
        reset();
        renderTags();
        renderGrid();
        notifyFilter();
        return true;
      },
      /* המדף הפרטי והמסחרי חולקים את כפתורי "עוד" והתגיות, אבל העמוד
         לפעמים צריך לדעת אם יש בו בכלל מלאי (לשתילת ווידג'ט אחריו). */
      get count() { return state.all.length; },
      el: root,
    };
  }

  /* ---------- מסחרי מול פרטי ----------
     ‏category הוא מה שמפריד בין נדל״ן פרטי למסחרי בכל המרקטפלייס — עמודה
     ‏NOT NULL עם ברירת מחדל 'residential' וערכים 'residential'/'commercial'
     בלבד. "נכסים פרטיים" הוא בדיוק מה שמסחרי איננו, ולכן ההפרדה נעשית
     במקום אחד וכל הדפים קוראים לו. */
  function isCommercial(p) { return p && p.category === 'commercial'; }

  global.PropShelf = {
    create: createShelf,
    isCommercial: isCommercial,
    private: function (list) { return (list || []).filter(function (p) { return !isCommercial(p); }); },
    commercial: function (list) { return (list || []).filter(isCommercial); },
    PAGE: PP_PAGE,
  };
})(window);
