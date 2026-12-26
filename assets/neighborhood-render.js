/* ============================================================================
   דף שכונה - /n/{עיר}/{שכונה}
   ----------------------------------------------------------------------------
   מקור אחד לשרת ולדפדפן, כמו assets/deals-render.js: הקובץ נטען כ-
   <script src> בדף, ומיובא ב-netlify/edge-functions/neighborhood-page.ts
   לתופעת הלוואי שלו (globalThis.ShukHood). אין כאן export.

   12 הכרטיסים הראשונים נכתבים ל-HTML. שאר הסינון רץ בדפדפן על הרשימה
   שב-textarea, בלי פרמטרים בכתובת. docs/neighborhood-pages.md.
   ========================================================================== */
(function (root) {
  /* עותק משלו ולא escapeHtml: הקובץ רץ גם בשרת, שם אין esc.js. לכן כל
     חמשת התווים (scripts/check_escapers.py). */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ‏`[טקסט](/נתיב)` הופך לקישור פנימי. נתיב שמתחיל ב-`/` בלבד, לא `//`
     ולא סכמה. כל השאר נשאר טקסט מוברח: אין כאן HTML מהמסד. */
  function internalHref(href) {
    var h = String(href || '').trim();
    if (h.charAt(0) !== '/' || h.charAt(1) === '/' || h.charAt(1) === '\\') return '';
    if (/[\s<>"'`\\\u0000-\u001F\u007F]/.test(h)) return '';
    return h;
  }
  function internalHtml(text) {
    var src = String(text || '');
    var re = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(src)) !== null) {
      var href = internalHref(m[2]);
      if (!href) continue;
      out += escapeHtml(src.slice(last, m.index));
      out += '<a href="' + escapeHtml(href) + '">' + escapeHtml(m[1]) + '</a>';
      last = m.index + m[0].length;
    }
    return out + escapeHtml(src.slice(last));
  }

  var MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי',
                'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  var IMG_HOST = 'https://obookujgolazrwycsiyn.supabase.co/storage/v1/object/public/';
  var ORIGIN = 'https://obookujgolazrwycsiyn.supabase.co';
  var COVER_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

  function num(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
  function money(n) { return n == null || n === '' ? '' : '₪' + num(n); }
  function monthYear(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
    return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : '';
  }
  function roomsLabel(r) {
    if (r <= 3) return 'עד 3 חדרים';
    if (r >= 6) return '5.5 חדרים ומעלה';
    return r + ' חדרים';
  }
  function path(citySlug, slug) {
    return '/n/' + encodeURIComponent(citySlug) + '/' + encodeURIComponent(slug);
  }

  /* "השכונה הצפון מערבית" כבר אומרת שכונה. "שכונת השכונה" הוא הכפילות. */
  function hoodLabel(name) {
    var n = String(name || '').trim();
    if (!n) return 'שכונה';
    if (/^(השכונה|שכונת|שכונה)(\s|$)/.test(n)) return n;
    return 'שכונת ' + n;
  }
  /* "הגעתי מהאתר" חייב להישאר במחרוזת הזו: check_bot_entry.py קורא
     משתנה שמסתיים ב-HELLO. hoodHello מרכיב ממנה את ההודעה שרצה. */
  var SITE_HELLO = 'שלום, הגעתי מהאתר, מדף ';
  /* העיר נשמטת רק כמילה שלמה: "יהוד" אינו בתוך "יהודה".
     גבול הוא התחלה, סוף, רווח, מקף, מקף עברי, גרש או גרשיים.
     קידומת בת אות אחת (ב או ה) עדיין נחשבת: "העפולה" ו"בעפולה". */
  function cityInLabel(label, city) {
    var c = String(city || '').trim();
    if (!c) return false;
    var esc = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var edge = '(?:^|[\\s\\-־׳״\'"])';
    var tail = '(?:$|[\\s\\-־׳״\'"])';
    return new RegExp(edge + '(?:[בה])?' + esc + tail).test(label);
  }
  /* "ב{עיר}" תמיד, אלא אם שם השכונה כבר מכיל את העיר כמילה, או שאין עיר. */
  function hoodPlace(name, city) {
    var label = hoodLabel(name);
    var c = String(city || '').trim();
    if (!c || cityInLabel(label, c)) return label;
    return label + ' ב' + c;
  }
  function hoodHello(name, city) {
    return SITE_HELLO + hoodPlace(name, city) + ', ואשמח לעזרה במציאת נכס';
  }
  function heading(d) { return hoodLabel(d.name) + (d.city ? ', ' + d.city : ''); }
  function inHood(name) {
    var n = String(name || '').trim();
    if (/^השכונה(\s|$)/.test(n)) return 'ב' + n.slice(1);
    if (/^(שכונת|שכונה)(\s|$)/.test(n)) return 'ב' + n;
    return 'בשכונת ' + n;
  }

  function hasDeals(d) {
    return Number(d && d.deals) > 0;
  }
  function priceOk(n) {
    if (n == null || n === '') return false;
    var v = Number(n);
    return isFinite(v) && v > 0;
  }
  /* ‏השם כפי שהוא שמור. בלי "שכונת" מוסף, ובלי לתקן כתיב (עפולה עלית).
     כשהשם כבר מכיל את העיר כמילה ("מורדות טבריה", "טבריה המושבה") העיר
     לא נוספת שוב. כותרות עפולה נשארות {שם} {עיר} גם אז ("עפולה עלית עפולה"):
     הן כבר באינדקס. */
  function titleHead(d) {
    var name = String(d && d.name || '').replace(/\s+/g, ' ').trim();
    var city = String(d && d.city || '').replace(/\s+/g, ' ').trim();
    if (name && city && city !== 'עפולה' && cityInLabel(name, city)) return name;
    if (name && city) return name + ' ' + city;
    return name || city;
  }
  function title(d) {
    /* ‏לב העמק C1: נוסח קבוע. שאר השכונות לפי יש/אין עסקאות.
       הסיומת "| שוק הנדל״ן" מתווספת במזריק, לא כאן. */
    if (d && d.slug === 'לב-העמק-c1') return 'לב העמק C1 עפולה (שכונת הרכבת): דירות ונכסים';
    var head = titleHead(d);
    var tail = hasDeals(d) ? 'דירות למכירה ומחירי עסקאות' : 'דירות ונכסים בשכונה';
    return head ? (head + ': ' + tail) : tail;
  }

  /* ‏ב' היחס. ה' הידיעה בתחילת שם כללי נבלעת: "העמק" → "בעמק", לא "בהעמק".
     שם פרטי שמתחיל ב-ה (הרצליה, הוד השרון, הזורע) נשאר "בהרצליה".
     זו רשימת שמות כלליים, לא רשימת ערים. */
  var DEFINITE_PLACE = {
    'עמק': 1, 'עמקים': 1, 'שרון': 1, 'גליל': 1, 'גולן': 1,
    'נגב': 1, 'כרמל': 1, 'שפלה': 1, 'חוף': 1, 'מושבה': 1,
    'קריות': 1, 'בקעה': 1
  };
  function inPlace(name) {
    var s = String(name || '').trim();
    if (!s) return '';
    if (s.charAt(0) === 'ה') {
      var rest = s.slice(1);
      var word = rest.split(/[\s-]/)[0];
      if (DEFINITE_PLACE[word]) return 'ב' + rest;
    }
    return 'ב' + s;
  }

  /* ‏"נכסים" רק כשיש מודעות בדף, "מחירים" רק כשיש מקטע מחירי עסקאות,
     "שכונות סמוכות" רק כשיש שכונות נוספות. בלי ספירת מודעות. */
  function hasListings(d) {
    return (Array.isArray(d.props) && d.props.length > 0) || Number(d.props_active) > 0;
  }
  function topicTail(d) {
    var bits = [];
    if (hasListings(d)) bits.push('נכסים');
    if (Number(d.deals) > 0) bits.push('מחירים');
    if (Array.isArray(d.siblings) && d.siblings.length) bits.push('שכונות סמוכות');
    if (!bits.length) return '';
    if (bits.length === 1) return bits[0];
    return bits.slice(0, -1).join(', ') + ' ו' + bits[bits.length - 1];
  }
  function heroIntro(d) {
    var t = d.about && d.about.hero_intro != null ? String(d.about.hero_intro).replace(/\s+/g, ' ').trim() : '';
    return t;
  }
  /* ‏הפסקה הגלויה. אינה תגית ה-meta: פתיחה מאושרת קודמת,
     ואחרת המשפט הישן בלי ספירת מודעות. */
  function leadSentence(d) {
    var parts = [hoodLabel(d.name) + ' ' + inPlace(d.city)];
    if (d.deals && d.median_price != null) {
      parts.push(num(d.deals) + ' עסקאות שדווחו לרשות המסים בשנתיים האחרונות, מחיר חציוני ₪' + num(d.median_price)
        + (d.median_ppsqm != null ? ' ו-₪' + num(d.median_ppsqm) + ' למ״ר' : ''));
    }
    var tail = topicTail(d);
    return parts.join('. ') + (tail ? '. ' + tail : '') + '.';
  }
  function metaWhere(d) {
    var name = String(d && d.name || '').replace(/\s+/g, ' ').trim();
    var city = String(d && d.city || '').replace(/\s+/g, ' ').trim();
    if (name && city) return name + ' ' + inPlace(city);
    return name || (city ? inPlace(city) : '');
  }
  /* ‏תגית ה-meta. מחירים רק כששניהם קיימים. בלי ספירת מודעות. */
  function description(d) {
    if (d && d.slug === 'לב-העמק-c1') {
      return 'לב העמק C1, שכונת הרכבת בצפון עפולה: בנייה חדשה, פארק שכונתי וקרבה לתחנת הרכבת. נכסים פעילים למכירה ולהשכרה ומשרדי התיווך שפועלים בשכונה.';
    }
    var where = metaWhere(d);
    var head = where ? (where + ': ') : '';
    if (hasDeals(d) && priceOk(d.median_price) && priceOk(d.median_ppsqm)) {
      return head + 'מחיר חציוני ₪' + num(d.median_price) + ' ו-₪' + num(d.median_ppsqm)
        + ' למ״ר לפי עסקאות שדווחו לרשות המסים, נכסים פעילים למכירה ולהשכרה, משרדי התיווך שפועלים בשכונה ושכונות סמוכות.';
    }
    return head + 'נכסים פעילים למכירה ולהשכרה, משרדי התיווך שפועלים בשכונה ושכונות סמוכות.';
  }
  function firstPara(text) {
    var src = String(text || '').trim();
    if (!src) return '';
    return src.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
  }
  function normLead(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }
  /* הפתיחה הגלויה ב-Zone 2. פתיחה קצרה קודמת; אחרת הפסקה הראשונה של
     «על השכונה» במלואה, בלי חיתוך באמצע משפט; אחרת המשפט הישן. */
  function heroLead(d) {
    var lead = heroIntro(d);
    if (lead) return lead;
    var intro = d.about && d.about.intro ? firstPara(d.about.intro) : '';
    if (intro) return intro;
    return leadSentence(d);
  }
  function leadRepeatsAbout(d) {
    var lead = normLead(heroLead(d));
    var intro = d.about && d.about.intro ? normLead(firstPara(d.about.intro)) : '';
    if (!lead || !intro) return false;
    return intro === lead || intro.indexOf(lead) === 0 || lead.indexOf(intro) === 0;
  }
  function aboutIntroRest(d) {
    var src = d.about && d.about.intro ? String(d.about.intro).trim() : '';
    if (!src) return '';
    if (!leadRepeatsAbout(d)) return src;
    var parts = src.split(/\n\s*\n/);
    return parts.slice(1).join('\n\n').trim();
  }
  function rewriteStalePlace(text) {
    return String(text || '').replace(
      /העסקאות האחרונות והנכסים הפעילים מופיעים בהמשך הדף\.?/g,
      'הנכסים הפעילים מופיעים בראש הדף, ונתוני העסקאות בטבלה שלמטה.'
    );
  }
  /* אחרי כ-120 מילים, בסוף משפט. השאר נשאר ב-HTML ומוסתר ב-CSS. */
  function splitIntro(text) {
    var src = String(text || '').trim();
    var re = /\S+/g;
    var count = 0;
    var cut = -1;
    var m;
    while ((m = re.exec(src))) {
      count++;
      if (count >= 120 && /[.!?]["'"״']?$/.test(m[0])) {
        cut = m.index + m[0].length;
        break;
      }
    }
    if (count <= 120) return { head: src, rest: '' };
    if (cut < 0) {
      var n = 0;
      re.lastIndex = 0;
      while ((m = re.exec(src))) {
        n++;
        if (n === 120) { cut = m.index + m[0].length; break; }
      }
    }
    if (cut < 0 || cut >= src.length) return { head: src, rest: '' };
    return { head: src.slice(0, cut).trim(), rest: src.slice(cut).trim() };
  }

  function renderUrl(url, w) {
    var LM = root.ListingMedia;
    if (LM) {
      var out = LM.renderUrl(url, w);
      return out && String(out).indexOf('/storage/v1/render/image/') >= 0 ? out : '';
    }
    var marker = '/storage/v1/object/public/';
    var s = String(url || '');
    var at = s.indexOf(marker);
    if (at < 0) return '';
    var p = s.slice(at + marker.length).split(/[?#]/)[0];
    if (!p) return '';
    return s.slice(0, at) + '/storage/v1/render/image/public/' + p + '?width=' + w + '&resize=contain&quality=70';
  }

  function coverModel(d) {
    var p = String(d && d.cover_path || '').trim();
    if (!COVER_RE.test(p)) return null;
    var base = ORIGIN + '/storage/v1/render/image/public/neighborhood-covers/' + p;
    function u(w, h, fmt) {
      return base + '?width=' + w + '&height=' + h + '&resize=cover&quality=60' + (fmt ? '&format=' + fmt : '');
    }
    var src = u(800, 347, 'webp');
    return {
      src: src,
      srcset: src + ' 800w, ' + u(1200, 520, 'webp') + ' 1200w',
      jpg: u(800, 347, ''),
      full: ORIGIN + '/storage/v1/object/public/neighborhood-covers/' + p,
      og: u(1200, 630, ''),
      alt: String(d.cover_alt || '').trim(),
      credit: d.cover_credit || '',
    };
  }
  /* מחרוזת ישנה, או אובייקט. תמיד "צילום:", והרישיון הוא הקישור. */
  function creditHtml(raw) {
    if (typeof raw === 'string') {
      var t = raw.trim();
      return t ? 'צילום: ' + escapeHtml(t) : '';
    }
    if (!raw || typeof raw !== 'object') return '';
    var author = String(raw.author || '').trim();
    var license = String(raw.license || '').trim();
    var url = String(raw.url || '').trim();
    if (!/^https:\/\//i.test(url)) url = '';
    if (!author && !license) return '';
    var html = 'צילום:';
    if (author) html += ' ' + escapeHtml(author);
    if (license) {
      html += author ? ' · ' : ' ';
      html += url
        ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(license) + '</a>'
        : escapeHtml(license);
    }
    return html;
  }
  function lcpHref(d) {
    var c = coverModel(d);
    if (c) return c.src;
    var props = Array.isArray(d.props) ? d.props : [];
    for (var i = 0; i < props.length; i++) {
      var img = props[i] && typeof props[i].image === 'string' && props[i].image.indexOf(IMG_HOST) === 0
        ? props[i].image : '';
      if (!img) continue;
      return renderUrl(img, 800) || img;
    }
    return '';
  }
  /* בלי שער ה-LCP הוא הכותרת, לא כרטיס. preload של 800w מול srcset של 400w
     היה מוריד את התמונה הגדולה בלי שהיא ה-LCP. */
  function lcpPreload(d) {
    var c = coverModel(d);
    if (!c) return '';
    return '<link rel="preload" as="image" href="' + escapeHtml(c.src) + '" imagesrcset="'
      + escapeHtml(c.srcset) + '" imagesizes="100vw" fetchpriority="high">\n';
  }
  function ogImage(d) {
    var c = coverModel(d);
    return c ? c.og : '';
  }

  function propCard(p, eager) {
    var img = typeof p.image === 'string' && p.image.indexOf(IMG_HOST) === 0 ? p.image : '';
    var meta = [p.property_type, p.rooms ? p.rooms + ' חדרים' : '', p.size_sqm ? num(p.size_sqm) + ' מ״ר' : '']
      .filter(Boolean).join(' · ');
    var price = p.price ? money(p.price) + (p.deal_type === 'rent' ? ' לחודש' : '') : 'מחיר לפי פנייה';
    var pic = '<span class="hood-noimg"><img src="/assets/property-placeholder.jpg" alt="" width="320" height="200">'
      + '<span class="hood-nophoto"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">'
      + '<path fill="currentColor" d="M12 4 3 11h2v8h6v-5h2v5h6v-8h2L12 4z"></path></svg>תמונת הנכס</span></span>';
    if (img) {
      var pri = eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"';
      var small = renderUrl(img, 400);
      var mid = renderUrl(img, 800);
      var big = renderUrl(img, 1200);
      var photoAlt = root.ListingMedia ? root.ListingMedia.alt(p) : '';
      if (small && mid && big) {
        pic = '<img src="' + escapeHtml(mid) + '" srcset="' + escapeHtml(small) + ' 400w, ' + escapeHtml(mid) + ' 800w, ' + escapeHtml(big) + ' 1200w"'
          + ' sizes="(min-width:900px) 320px, 50vw" alt="' + escapeHtml(photoAlt) + '"'
          + ' width="320" height="200"' + pri
          + ' data-full="' + escapeHtml(img) + '"'
          + ' onerror="this.onerror=null;this.removeAttribute(\'srcset\');this.src=this.getAttribute(\'data-full\')">';
      } else {
        pic = '<img src="' + escapeHtml(img) + '" alt="' + escapeHtml(photoAlt) + '" width="320" height="200"' + pri + '>';
      }
    }
    return '<li><a class="hood-prop" href="/property?id=' + encodeURIComponent(p.id) + '">'
      + pic
      + '<span class="hood-prop-body"><strong>' + escapeHtml(p.title || 'נכס') + '</strong>'
      + '<span>' + escapeHtml(meta) + '</span>'
      + '<b>' + escapeHtml(price) + '</b>'
      + '</span></a></li>';
  }

  var LIST_CAP = 240;
  /* מתוך X הוא props_active, לא כמה שורות כבר ירדו. מעל 240 אומרים את התקרה. */
  function countLine(shown, loaded, total) {
    var n = Math.min(Number(shown) || 0, Number(loaded) || 0);
    var all = Number(total);
    if (isFinite(all) && all > LIST_CAP) {
      return 'מציג ' + num(n) + ' מתוך ' + num(LIST_CAP) + ' נכסים. הסינון חל על '
        + num(LIST_CAP) + ' הראשונים, מתוך ' + num(Math.round(all)) + ' פעילים';
    }
    var denom = Number(loaded) || 0;
    if (isFinite(all) && all > denom) denom = Math.round(all);
    return 'מציג ' + num(n) + ' מתוך ' + num(denom) + ' נכסים';
  }
  function emptyHoodHtml(d) {
    var sib = d && Array.isArray(d.siblings) ? d.siblings : [];
    var near = '';
    if (sib.length) {
      near = '<div class="hood-near">' + sib.slice(0, 6).map(function (s) {
        return '<a href="' + escapeHtml(path(d.city_slug, s.slug)) + '">' + escapeHtml(s.name) + '</a>';
      }).join('') + '</div>';
    }
    return '<div class="hood-empty-card">'
      + '<p class="hood-empty-title">כרגע אין נכסים פעילים בשכונה</p>'
      + '<p class="hood-empty-copy">אפשר לקבל עדכון כשיעלה נכס, או לעבור לשכונה סמוכה.</p>'
      + '<button type="button" class="hood-btn hood-btn-line" data-hood-alert>עדכנו אותי כשיעלה נכס</button>'
      + near
      + '</div>';
  }
  /* eagerFirst רק ב-SSR ובלי תמונת שער: אז הכרטיס הראשון הוא ה-LCP.
     hoodEmpty הוא אובייקט השכונה כשאין מלאי בכלל, לא כשסינון לא מצא. */
  function resultsHtml(list, shown, eagerFirst, total, hoodEmpty) {
    var rows = Array.isArray(list) ? list : [];
    var n = Math.min(shown || rows.length, rows.length);
    if (hoodEmpty && typeof hoodEmpty === 'object') return emptyHoodHtml(hoodEmpty);
    var html = '<p class="hood-count">' + escapeHtml(countLine(n, rows.length, total)) + '</p>';
    if (!rows.length) {
      return html + '<p class="hood-empty">אין נכסים שמתאימים לסינון. <button type="button" data-hood="clear">ניקוי הסינון</button></p>';
    }
    var firstPic = true;
    html += '<ul class="hood-props">' + rows.slice(0, n).map(function (p) {
      var own = p && typeof p.image === 'string' && p.image.indexOf(IMG_HOST) === 0;
      var eager = !!(eagerFirst && own && firstPic);
      if (eager) firstPic = false;
      return propCard(p, eager);
    }).join('') + '</ul>';
    if (n < rows.length) {
      html += '<p class="hood-more-wrap"><button type="button" class="hood-btn hood-btn-line" data-hood="more">עוד נכסים</button></p>';
    }
    return html;
  }

  function paras(t) {
    return String(t || '').split(/\n\s*\n/).map(function (x) { return rewriteStalePlace(x.trim()); }).filter(Boolean)
      .map(function (x) { return '<p>' + escapeHtml(x) + '</p>'; }).join('');
  }
  /* שאילתה מדויקת: slug השכונה כמפתח שלם (שווה, או תחום במקפים), לא ilike פתוח.
     בלי limit נמוך שחותך את המדריך הנכון. */
  function guideQuery(slug) {
    var raw = String(slug || '').trim();
    if (!raw) return '';
    /* % _ * הם תווי ilike. פסיק וגרשיים שייכים לתחביר של or, ולכן הערך
       עטוף בגרשיים כפולים כפי ש-PostgREST דורש. */
    var safe = raw.replace(/[%_*]/g, function (ch) { return '\\' + ch; }).replace(/"/g, '""');
    function pat(s) { return 'slug.ilike.' + encodeURIComponent('"' + s + '"'); }
    return 'or=(' + [pat(safe), pat('*-' + safe + '-*'), pat('*-' + safe), pat(safe + '-*')].join(',') + ')';
  }

  /* slug של המדריך מכיל את slug השכונה כקטע שלם בין מקפים, לא כתת-מחרוזת
     של שם ארוך יותר. העיר (שם או slug) חייבת להופיע בכותרת או ב-slug,
     והשוק של הכתבה חייב להיות השוק של השכונה. בלי עיר או בלי שוק - אין
     מדריך: התאמה יחידה מעיר אחרת אינה ניחוש. אותו כלל ב-
     neighborhood_has_published_guide. */
  function pickGuide(rows, d) {
    if (!Array.isArray(rows) || !d || !d.slug) return null;
    var hood = String(d.slug).toLowerCase();
    var city = String(d.city || '').trim().toLowerCase();
    var citySlug = String(d.city_slug || '').trim().toLowerCase();
    var market = String(d.market_slug || '').trim();
    if (!city && !citySlug) return null;
    if (!market) return null;
    function hasHood(slug) {
      var a = String(slug || '').toLowerCase();
      return a === hood || a.indexOf('-' + hood + '-') !== -1 || a.slice(-(hood.length + 1)) === '-' + hood || a.indexOf(hood + '-') === 0;
    }
    function cityHit(r) {
      var hay = (String(r.slug || '') + ' ' + String(r.title || '')).toLowerCase();
      return (city && hay.indexOf(city) !== -1) || (citySlug && hay.indexOf(citySlug) !== -1);
    }
    function marketHit(r) {
      if (r.is_all_markets === true) return true;
      if (String(r.market_slug || '') === market) return true;
      return Array.isArray(r.market_slugs) && r.market_slugs.indexOf(market) !== -1;
    }
    var hits = rows.filter(function (r) {
      return r && hasHood(r.slug) && cityHit(r) && marketHit(r);
    });
    if (!hits.length) return null;
    hits.sort(function (a, b) {
      var ag = String(a.slug || '').indexOf('מדריך-שכונת') === 0 ? 0 : 1;
      var bg = String(b.slug || '').indexOf('מדריך-שכונת') === 0 ? 0 : 1;
      return ag - bg;
    });
    return hits[0] && hits[0].slug ? { slug: String(hits[0].slug) } : null;
  }

  function guideHtml(d) {
    var g = d && d.guide;
    var name = String((d && d.name) || '').trim();
    if (!g || !g.slug || !name) return '';
    return '<a class="hood-guide" href="/article?slug=' + encodeURIComponent(g.slug) + '">'
      + escapeHtml('מדריך שכונת ' + name) + '</a>';
  }

  /* משפט מאושר אחרי פסקת הפתיחה של «על השכונה», רק ברובע יזרעאל.
     הפתיחה מתחת ל-H1 נשארת כמו שהיא: היא חתוכה ל-180 תווים. */
  var YIZRAEL_GUIDE = 'מי ששוקל לגור באזור יכול לקרוא גם את המדריך על [גבעת המורה](/article?slug=%D7%9E%D7%93%D7%A8%D7%99%D7%9A-%D7%A9%D7%9B%D7%95%D7%A0%D7%AA-%D7%92%D7%91%D7%A2%D7%AA-%D7%94%D7%9E%D7%95%D7%A8%D7%94-%D7%91%D7%A2%D7%A4%D7%95%D7%9C%D7%94-%D7%A0%D7%95%D7%A3-%D7%99%D7%A2%D7%A8-%D7%95%D7%A7%D7%94%D7%99%D7%9C%D7%94-%D7%A2%D7%9C-%D7%94%D7%94%D7%A8).';
  function yizraelGuideHtml(d) {
    if (!d || d.city_slug !== 'afula' || d.slug !== 'רובע-יזרעאל') return '';
    return '<p>' + internalHtml(YIZRAEL_GUIDE) + '</p>';
  }
  function aboutClipHtml(d, head) {
    var html = paras(head);
    /* המשפט של רובע יזרעאל יושב אחרי #dealsLead, שהוא פסקת הפתיחה. */
    return html;
  }

  function aboutBlock(d) {
    var a = d.about;
    var guide = guideHtml(d);
    var lead = rewriteStalePlace(heroLead(d));
    var restIntro = aboutIntroRest(d);
    if ((!a || !a.intro) && !guide && !lead) return '';
    var head = '<div class="hood-about-head"><h2>על השכונה</h2>' + guide + '</div>';
    var html = '<section class="hood-about">' + head
      + '<p id="dealsLead">' + escapeHtml(lead) + '</p>'
      + yizraelGuideHtml(d);
    if (!restIntro) return html + poiHtml(d) + '</section>';
    var parts = splitIntro(rewriteStalePlace(restIntro));
    html += '<div class="hood-about-clip" id="hoodAboutClip">' + aboutClipHtml(d, parts.head) + '</div>';
    if (parts.rest) {
      html += '<input type="checkbox" id="hoodAboutOpen" class="hood-about-toggle">'
        + '<div class="hood-about-rest">' + paras(parts.rest) + '</div>'
        + '<label class="hood-about-more" for="hoodAboutOpen"><span class="hood-read">להמשך קריאה ←</span><span class="hood-less">פחות</span></label>';
    }
    return html + poiHtml(d) + '</section>';
  }

  function poiHtml(d) {
    var poi = d.poi;
    if (!poi || typeof poi !== 'object') return '';
    var groups = [['parks', 'פארקים'], ['transport', 'תחבורה'], ['education', 'חינוך'], ['leisure', 'פנאי']];
    var html = '';
    groups.forEach(function (g) {
      var items = Array.isArray(poi[g[0]]) ? poi[g[0]] : [];
      var clean = [];
      items.forEach(function (x) {
        var t = String(x || '').trim();
        if (t && clean.length < 8) clean.push(t);
      });
      if (!clean.length) return;
      html += '<div class="hood-poi"><span class="hood-poi-k">' + g[1] + '</span>'
        + clean.map(function (x) { return '<span class="hood-chip">' + escapeHtml(x) + '</span>'; }).join('')
        + '</div>';
    });
    return html ? '<div class="hood-pois">' + html + '</div>' : '';
  }

  function fitsBlock(d) {
    var text = d.about && d.about.fits ? String(d.about.fits).trim() : '';
    if (!text) return '';
    var lines = text.split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    var bullets = lines.length && lines.every(function (line) { return line.charAt(0) === '•'; });
    var inner = bullets
      ? '<ul class="hood-fits-list">' + lines.map(function (line) {
          return '<li>' + escapeHtml(line.replace(/^•\s*/, '')) + '</li>';
        }).join('') + '</ul>'
      : '<div class="hood-fit-prose">' + paras(text) + '</div>';
    return '<section class="hood-fits"><h2>למי השכונה מתאימה</h2>' + inner + '</section>';
  }

  function faqBlock(d) {
    var faq = d.about && Array.isArray(d.about.faq) ? d.about.faq : [];
    var rows = faq.filter(function (f) { return f && f.q && f.a; }).slice(0, 3);
    if (!rows.length) return '';
    return '<section class="hood-faq"><h2>שאלות נפוצות על ' + escapeHtml(hoodLabel(d.name)) + '</h2>'
      + '<div class="hood-faq-list">' + rows.map(function (f) {
        return '<details class="hood-faq-item"><summary><span class="hood-faq-plus" aria-hidden="true">+</span><span class="hood-faq-minus" aria-hidden="true">-</span><h3>' + escapeHtml(f.q) + '</h3></summary><p>'
          + escapeHtml(f.a) + '</p></details>';
      }).join('') + '</div></section>';
  }

  function withMoney(s) {
    return escapeHtml(s).replace(/₪[\d,]+/g, function (m) { return '<bdi dir="ltr">' + m + '</bdi>'; });
  }
  function kpi(label, value, note) {
    return '<div class="hood-kpi"><span class="hood-kpi-l">' + escapeHtml(label) + '</span>'
      + '<strong class="hood-kpi-v">' + (value ? withMoney(value) : 'אין נתון') + '</strong>'
      + (note ? '<span class="hood-kpi-n">' + withMoney(note) + '</span>' : '')
      + '</div>';
  }
  /* deals, median_price ו-median_ppsqm הם אותו חלון: 24 חודשים אחורה
     מהעסקה האחרונה (neighborhood_deal_stats_refresh, interval '24 months').
     "נכסים פעילים" הוא המלאי עכשיו, בלי חלון. אין לכתוב כאן "12 חודשים". */
  /* קישור עליון למדריך. המחלקה אינה hood-guide: neighborhood.js מוסיף את
     הכפתור «מדריך שכונת …» רק כשאין .hood-guide בדף. */
  function topGuideLink(d) {
    var g = d && d.guide;
    var name = String((d && d.name) || '').trim();
    if (!g || !g.slug || !name) return '';
    return '<p class="hood-guide-top"><a class="hood-guide-link" href="/article?slug=' + encodeURIComponent(g.slug) + '">'
      + escapeHtml('איך זה לגור ב' + name + '? מדריך לשכונה') + '</a></p>';
  }

  function kpis(d) {
    var bits = [num(d.props_active || 0) + ' נכסים פעילים'];
    if (d.median_price != null) bits.push('חציון ' + money(d.median_price));
    if (d.deals) bits.push(num(d.deals) + ' עסקאות · שנתיים');
    var dealsLink = d.deals
      ? ' <a class="hood-metrics-link" href="#hoodDeals">לנתוני העסקאות</a>'
      : '';
    return '<p class="hood-metrics hood-kpis" id="hoodMetrics">' + withMoney(bits.join(' · '))
      + dealsLink + '</p>';
  }

  /* vis בוליאני אומר שהעמודה כבר במסד. בלי זה המתג לא מסנן כלום. */
  function visAvailable(rows) {
    var list = Array.isArray(rows) ? rows : [];
    for (var i = 0; i < list.length; i++) {
      var v = list[i] && list[i].vis;
      if (v === true || v === false) return true;
    }
    return false;
  }
  function filters(d) {
    var visBtn = visAvailable(catalog(d))
      ? '<button type="button" class="hood-switch" role="switch" data-hood="vis" aria-checked="false"><span class="hood-switch-ui" aria-hidden="true"></span>רק עם הדמיה</button>'
      : '';
    return '<div class="hood-filters" id="hoodFilters">'
      + '<div class="hood-filters-bar">'
      + '<div class="hood-seg" role="group" aria-label="סוג עסקה בשכונה">'
      + '<button type="button" data-hood="deal" data-v="" aria-pressed="true">הכל</button>'
      + '<button type="button" data-hood="deal" data-v="sale" aria-pressed="false">קנייה <span>' + num(d.props_sale || 0) + '</span></button>'
      + '<button type="button" data-hood="deal" data-v="rent" aria-pressed="false">שכירות <span>' + num(d.props_rent || 0) + '</span></button>'
      + '</div>'
      + '<div class="hood-tools">'
      + '<button type="button" data-hood="panel" data-v="filter" aria-expanded="false">סינון</button>'
      + '<button type="button" data-hood="panel" data-v="sort" aria-expanded="false">מיון: <span id="hoodSortLabel">מומלצים</span></button>'
      + '<button type="button" class="hood-view" data-hood="view" aria-pressed="false" aria-label="תצוגת רשת או רשימה">▦</button>'
      + '</div></div>'
      + '<div class="hood-panel" id="hoodFilterPanel" hidden>'
      + '<select data-hood="kind" aria-label="סוג נכס">'
      + '<option value="">כל הסוגים</option><option value="flats">דירות</option>'
      + '<option value="house">בתים</option><option value="land">מגרשים</option>'
      + '<option value="commercial">מסחרי</option></select>'
      + '<select data-hood="rooms" aria-label="חדרים">'
      + '<option value="0">חדרים</option><option value="2">2+</option><option value="3">3+</option>'
      + '<option value="4">4+</option><option value="5">5+</option></select>'
      + '<input data-hood="min" inputmode="numeric" placeholder="מ-" aria-label="ממחיר">'
      + '<input data-hood="max" inputmode="numeric" placeholder="עד" aria-label="עד מחיר">'
      + visBtn
      + '<button type="button" data-hood="clear">ניקוי</button>'
      + '</div>'
      + '<div class="hood-panel" id="hoodSortPanel" hidden>'
      + '<button type="button" data-hood="sort" data-v="default" aria-pressed="true">מומלצים</button>'
      + '<button type="button" data-hood="sort" data-v="new" aria-pressed="false">חדשים</button>'
      + '<button type="button" data-hood="sort" data-v="price-asc" aria-pressed="false">מחיר עולה</button>'
      + '<button type="button" data-hood="sort" data-v="price-desc" aria-pressed="false">מחיר יורד</button>'
      + '</div></div>';
  }

  function cta(d) {
    return '<section class="hood-cta" id="hoodCta">'
      + '<p class="hood-cta-k">גבריאלה · עוזרת החיפוש של שוק נדל״ן</p>'
      + '<h2>מחפשים ' + escapeHtml(inHood(d.name)) + '? גבריאלה תעזור למצוא</h2>'
      + '<span id="hoodBotSlot" data-hood-name="' + escapeHtml(d.name || '') + '" data-hood-city="' + escapeHtml(d.city || '') + '"></span>'
      + '</section>';
  }

  function dealsBlock(d) {
    var rows = Array.isArray(d.by_rooms) ? d.by_rooms : [];
    if (!d.deals) return '';
    var html = '<section class="hood-deals" id="hoodDeals"><h2>מחירי עסקאות לפי חדרים</h2>'
      + '<p class="hood-note">' + escapeHtml(num(d.deals) + ' עסקאות למגורים שדווחו לרשות המסים'
        + (d.period_start && d.period_end ? ', ' + monthYear(d.period_start) + ' עד ' + monthYear(d.period_end) : '')
        + '. קבוצה עם פחות מ-5 עסקאות מוצגת בלי חציון.') + '</p>';
    if (rows.length) {
      html += '<div class="deals-scroll"><table class="deals-table deals-rooms"><thead><tr>'
        + '<th>חדרים</th><th>עסקאות</th><th><span class="hood-th-long">מחיר חציוני</span><span class="hood-th-short">מחיר</span></th>'
        + '<th><span class="hood-th-long">חציון למ״ר</span><span class="hood-th-short">למ״ר</span></th>'
        + '</tr></thead><tbody>'
        + rows.map(function (r) {
          return '<tr><td>' + escapeHtml(roomsLabel(r.rooms)) + '</td><td>' + num(r.deals) + '</td>'
            + '<td class="deals-price">' + escapeHtml(r.median_price == null ? '-' : money(r.median_price)) + '</td><td>'
            + escapeHtml(r.median_ppsqm == null ? '-' : money(r.median_ppsqm)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if (d.city_slug) html += '<p class="hood-note"><a href="/deals/' + encodeURIComponent(d.city_slug) + '">לכל העסקאות ב'
      + escapeHtml(d.city) + '</a></p>';
    html += '<p class="hood-kpi-src">מקור העסקאות: רשות המסים</p>';
    return html + '</section>';
  }

  function officeName(s) {
    return String(s || '')
      .replace(/(\+?972|0)[\d\-\s]{7,}/g, '')
      .replace(/\S+@\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  /* גרשיים יורדים קודם, ואז פיצול ברווח ובנקודה. "נדל״ן עפולה" הוא נע. */
  function initials(name) {
    var s = officeName(name).replace(/["״׳']/g, '');
    var letters = [];
    var words = s.split(/[\s.]+/).filter(Boolean);
    for (var i = 0; i < words.length && letters.length < 2; i++) {
      var ch = words[i].charAt(0);
      if (!/[A-Za-z\u05D0-\u05EA]/.test(ch)) continue;
      if (/[A-Za-z]/.test(ch)) ch = ch.toUpperCase();
      letters.push(ch);
    }
    return letters.join('') || 'מ';
  }
  function agenciesBlock(d) {
    var list = Array.isArray(d.agencies) ? d.agencies : [];
    var cards = [];
    list.forEach(function (a) {
      if (!a || cards.length >= 8) return;
      var name = officeName(a.name);
      if (!name) return;
      var n = Number(a.n) || 0;
      var logo = typeof a.logo === 'string' && a.logo.indexOf(IMG_HOST) === 0 ? a.logo : '';
      var mark = logo
        ? '<img src="' + escapeHtml(logo) + '" alt="' + escapeHtml('לוגו ' + name) + '" width="56" height="56" loading="lazy" decoding="async" onerror="this.remove()">'
        : '';
      var count = n === 1 ? 'נכס אחד בשכונה' : num(n) + ' נכסים בשכונה';
      var inner = '<span class="hood-logo">' + mark + escapeHtml(initials(name)) + '</span>'
        + '<span class="hood-office-name">' + escapeHtml(name) + '</span>'
        + '<span class="hood-office-n">' + escapeHtml(count) + '</span>';
      var slug = String(a.slug || '').trim();
      cards.push(slug
        ? '<a class="hood-office" href="/agency?slug=' + encodeURIComponent(slug) + '">' + inner + '</a>'
        : '<div class="hood-office">' + inner + '</div>');
    });
    if (!cards.length) return '';
    return '<section class="hood-agencies"><h2>יועצי נדל״ן ומשרדים שפעילים בשכונה</h2>'
      + '<div class="hood-agencies-row">' + cards.join('') + '</div>'
      + '<p class="hood-note"><a href="/agencies">כל המשרדים</a></p></section>';
  }

  function nearby(d) {
    var sib = Array.isArray(d.siblings) ? d.siblings : [];
    if (!sib.length) return '';
    return '<section class="hood-nearby"><h2>שכונות סמוכות ' + escapeHtml(inPlace(d.city || '')) + '</h2>'
      + '<div class="hood-near">' + sib.map(function (s) {
        var n = Number(s.props) > 0 ? ' <span>· ' + num(s.props) + '</span>' : '';   // ‏"· 0" על קישור נראה ריק
        return '<a href="' + escapeHtml(path(d.city_slug, s.slug)) + '">' + escapeHtml(s.name) + n + '</a>';
      }).join('') + '</div></section>';
  }

  /* ‏אזור התעשייה של עפולה הוא המקום שבו מפורסם רוב הנדל״ן המסחרי, ולכן קישור
     לדף המסחרי (docs/search-landing-pages.md). שכונה אחרת לא מקבלת אותו. */
  function commercialLink(d) {
    if (d.city_slug !== 'afula' || d.slug !== 'אזור-התעשייה') return '';
    return '<p class="hood-note hood-commercial"><a href="/afula/' + encodeURIComponent('נדלן-מסחרי') + '">משרדים, חנויות ומחסנים להשכרה ולמכירה בעפולה</a></p>';
  }

  function mapBlock(d) {
    var lat = Number(d.lat);
    var lng = Number(d.lng);
    var radius = Number(d.radius_m);
    var attrs = '';
    if (isFinite(lat) && isFinite(lng)) {
      attrs = ' data-lat="' + lat + '" data-lng="' + lng + '"'
        + (isFinite(radius) && radius > 0 ? ' data-radius="' + Math.round(radius) + '"' : '');
    }
    return '<div class="hood-map" id="hoodMap"' + attrs + '>'
      + '<div class="hood-map-ph" aria-hidden="true"><svg viewBox="0 0 400 220" width="400" height="220" preserveAspectRatio="xMidYMid slice">'
      + '<rect width="400" height="220" fill="#e7ebf3"></rect>'
      + '<path d="M120 48 L286 38 L312 148 L198 184 L104 150 Z" fill="rgba(14,42,107,.12)" stroke="#0e2a6b" stroke-width="2" stroke-dasharray="6 4"></path>'
      + '<circle cx="205" cy="110" r="7" fill="#c9a227" stroke="#fff" stroke-width="2"></circle>'
      + '</svg></div>'
      + '<span class="hood-map-cap">מפת השכונה · נטענת כשנכנסת למסך</span></div>';
  }

  function switcher(d) {
    var n = Number(d.props_active) || 0;
    var label = n > 0 ? ('נכסים פעילים (' + num(n) + ')') : 'נכסים פעילים';
    return '<nav class="hood-switcher" aria-label="מעבר בין נכסים למידע">'
      + '<a class="hood-switcher-btn is-on" href="#hoodListings">' + escapeHtml(label) + '</a>'
      + '<a class="hood-switcher-btn" href="#hoodInfo">מידע על השכונה</a>'
      + '</nav>';
  }
  function hero(d) {
    var c = coverModel(d);
    var h = '<p class="hood-hero-kicker">נכסים ומידע על השכונה</p>'
      + '<h1 id="dealsH1">' + escapeHtml(heading(d)) + '</h1>'
      + switcher(d);
    var media = '';
    var caption = '';
    if (c) {
      var alt = c.alt || heading(d);
      media = '<img src="' + escapeHtml(c.src) + '" srcset="' + escapeHtml(c.srcset) + '" sizes="100vw"'
        + ' width="1200" height="520" alt="' + escapeHtml(alt) + '" fetchpriority="high" decoding="async"'
        + ' data-jpg="' + escapeHtml(c.jpg) + '" data-full="' + escapeHtml(c.full) + '"'
        + ' onerror="this.onerror=null;if(this.getAttribute(\'data-tried\')){this.remove();return;}this.setAttribute(\'data-tried\',\'1\');this.removeAttribute(\'srcset\');this.src=this.getAttribute(\'data-jpg\')">';
      var credit = creditHtml(c.credit);
      if (credit) caption = '<figcaption class="hood-credit">' + credit + '</figcaption>';
      else if (c.alt) caption = '<figcaption class="hood-credit">' + escapeHtml(c.alt) + '</figcaption>';
    }
    return '<figure class="hood-figure">'
      + '<div class="hood-hero' + (c ? '' : ' hood-hero-empty') + '">' + media
      + '<div class="hood-hero-shade" aria-hidden="true"></div>'
      + '<div class="hood-hero-copy">' + h + '</div></div>'
      + caption + '</figure>';
  }

  /* עפולה מובילה ל-/afula. טבריה מובילה ל-/n/tiberias: /tiberias הוא דף
     השוק, לא דף העיר (city-hub-render.js, forPath). שאר היישובים נשארים
     על דף העסקאות. */
  function cityCrumbHref(d) {
    if (d && d.city_slug === 'afula') return '/afula';
    if (d && d.city_slug === 'tiberias') return '/n/tiberias';
    return '/deals/' + encodeURIComponent(d && d.city_slug || '');
  }

  function crumbs(d) {
    var cityHref = cityCrumbHref(d);
    return '<nav class="hood-crumbs" aria-label="פירורי לחם">'
      + '<a href="/">דף הבית</a><span aria-hidden="true"> › </span>'
      + '<a href="' + escapeHtml(cityHref) + '">' + escapeHtml(d.city || '') + '</a>'
      + '<span aria-hidden="true"> › </span><span class="hood-crumbs-here">' + escapeHtml(hoodLabel(d.name)) + '</span>'
      + '</nav>';
  }

  /* הסדר של דף הבית (‏photosFirst ב-assets/property-card.js): מודעה עם תמונה לפני מודעה בלי,
     ובתוך כל קבוצה הסדר של המסד. השרת והדפדפן מציירים מאותה רשימה (‏dataBlob), ולכן
     הכרטיסים לא זזים; ובמיון במחיר או בחדש המיון היציב שומר את התמונה קודם בשוויון. */
  function catalog(d) {
    var list = Array.isArray(d.listings) && d.listings.length ? d.listings : (Array.isArray(d.props) ? d.props : []);
    var withPhoto = [], without = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      (p && typeof p.image === 'string' && p.image.indexOf(IMG_HOST) === 0 ? withPhoto : without).push(p);
    }
    return withPhoto.concat(without);
  }
  function placeOn(p, d) {
    if (!p || typeof p !== 'object') return p;
    var city = p.city || (d && d.city) || '';
    var hood = p.neighborhood_name || p.sales_area || (d && d.name) || '';
    if ((p.city || !city) && (p.neighborhood_name || p.sales_area || !hood)) return p;
    var o = {};
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) o[k] = p[k];
    if (!o.city && city) o.city = city;
    if (!o.neighborhood_name && !o.sales_area && hood) o.neighborhood_name = hood;
    return o;
  }
  function publicListing(p) {
    var row = {
      id: p.id, title: p.title || '', property_type: p.property_type || '', deal_type: p.deal_type || '',
      price: p.price == null ? null : p.price, price_unit: p.price_unit || null,
      rooms: p.rooms == null ? null : p.rooms, size_sqm: p.size_sqm == null ? null : p.size_sqm,
      built_size_sqm: p.built_size_sqm == null ? null : p.built_size_sqm,
      city: p.city || '', neighborhood_name: p.neighborhood_name || '',
      image: typeof p.image === 'string' && p.image.indexOf(IMG_HOST) === 0 ? p.image : null,
      updated_at: p.updated_at || null, created_at: p.created_at || null,
    };
    if (p.vis === true || p.vis === false) row.vis = p.vis;
    return row;
  }
  function dataBlob(d, rows) {
    var json = JSON.stringify({
      listings: rows.map(publicListing),
      total: Number(d.props_active) || rows.length,
      id: d.id || null,
      city_id: d.city_id || null,
      city: d.city || '',
      name: d.name || '',
      city_slug: d.city_slug || '',
      market_slug: d.market_slug || '',
      slug: d.slug || '',
      siblings: Array.isArray(d.siblings) ? d.siblings.map(function (s) {
        return { name: s && s.name || '', slug: s && s.slug || '', props: s && s.props };
      }) : [],
    }).replace(/&/g, '\\u0026').replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
    return '<textarea id="hoodData" hidden readonly>' + json + '</textarea>';
  }

  function render(d) {
    var all = catalog(d).map(function (p) { return placeOn(p, d); });
    var cover = coverModel(d);
    var empty = !hasListings(d);
    var html = '<div class="hood-page">'
      + crumbs(d)
      + hero(d)
      + kpis(d)
      + topGuideLink(d)
      + '<div class="hood-zone hood-zone-1" id="hoodListings">'
      + '<div class="hood-layout"><div class="hood-main">'
      + (empty ? '' : filters(d))
      + '<div id="hoodResults"><h2>נכסים בשכונה</h2>'
      + resultsHtml(all, 12, !cover, d.props_active, empty ? d : false) + '</div>'
      + '</div><aside class="hood-side">'
      + mapBlock(d)
      + cta(d)
      + '</aside></div></div>'
      + '<div class="hood-zone hood-zone-2" id="hoodInfo">'
      + '<p class="hood-zone-badge">מדריך שכונתי</p>'
      + aboutBlock(d)
      + fitsBlock(d)
      + dealsBlock(d)
      + agenciesBlock(d)
      + faqBlock(d)
      + nearby(d)
      + commercialLink(d)
      + '</div>'
      + dataBlob(d, all)
      + '</div>';
    return html;
  }

  function jsonLd(d, site) {
    var url = site + path(d.city_slug, d.slug);
    var cityUrl = site + cityCrumbHref(d);
    var place = { '@type': 'Place', name: heading(d), url: url,
      description: description(d),
      containedInPlace: { '@type': 'City', name: d.city } };
    var lat = Number(d.lat), lng = Number(d.lng);
    if (d.lat != null && d.lng != null && d.lat !== '' && d.lng !== '' && isFinite(lat) && isFinite(lng)) {
      place.geo = { '@type': 'GeoCoordinates', latitude: lat, longitude: lng };
    }
    var graph = [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'דף הבית', item: site + '/' },
        { '@type': 'ListItem', position: 2, name: d.city, item: cityUrl },
        { '@type': 'ListItem', position: 3, name: hoodLabel(d.name), item: url },
      ] },
      place,
    ];
    var c = coverModel(d);
    if (c) graph[1].image = c.full;
    var faq = d.about && Array.isArray(d.about.faq) ? d.about.faq.filter(function (f) { return f && f.q && f.a; }).slice(0, 3) : [];
    if (faq.length) graph.push({ '@type': 'FAQPage', mainEntity: faq.map(function (f) {
      return { '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } };
    }) });
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  }

  root.ShukHood = {
    render: render, title: title, description: description, jsonLd: jsonLd, path: path,
    lcpHref: lcpHref, lcpPreload: lcpPreload, ogImage: ogImage, heading: heading,
    hoodLabel: hoodLabel, hoodPlace: hoodPlace, hoodHello: hoodHello, visAvailable: visAvailable,
    pickGuide: pickGuide, guideQuery: guideQuery,
    countLine: countLine,
    resultsHtml: resultsHtml,
    emptyHoodHtml: emptyHoodHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
