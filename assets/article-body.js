/* ============================================================================
   גוף הכתבה - מטקסט חופשי למבנה, ול-HTML אחד לשרת ולדפדפן
   ----------------------------------------------------------------------------
   ‏מקור אחד לשרת ולדפדפן, כמו `assets/prices-render.js`: הקובץ נטען כ-
   `<script src>` ב-`article.html`, **ומיובא** ב-`netlify/edge-functions/og-tags.ts`.
   שני הצדדים מכניסים את אותו `html()` ל-`#articleBody`. מי שבונה את הקישורים
   רק בצד אחד משאיר סורק בלי קישור, או גולש שהדף קופץ לו אחרי הטעינה.

   ‏`parse` מפרק את הטקסט למבנה: שורה ריקה מפרידה פסקאות; שורה קצרה
   שמסתיימת בנקודתיים היא כותרת ביניים; שורה שנפתחת ב-"- " היא פריט
   ברשימה; ושורה שנפתחת במירכאות היא ציטוט. ‏docs/articles.md.

   ‏`html` הוא מה שנכנס לדף. הטקסט מוברח. כתובת http או https בלבד הופכת
   ל-`<a>`, **וכך גם כתובת של האתר עצמו בלי סכמה** (‏`shuknadlan.co.il/prices`,
   עם או בלי `www`): כותבים אותה כך מההרגל, והיא נשארה טקסט שאי אפשר ללחוץ עליו.
   רק האתר שלנו, לא מארח אחר בלי סכמה. הקישור שנבנה הוא `https://`: כתובת של shuknadlan.co.il נפתחת באותה לשונית, והטקסט שלה הוא
   הנתיב המפוענח (לא הכתובת המקודדת); כתובת חיצונית חשופה נפתחת בלשונית חדשה עם
   ‏rel="noopener nofollow". ‏`[טקסט](כתובת)` הוא קישור שהטקסט שלו נבחר:
   נתיב או האתר שלנו באותה לשונית, וכתובת חיצונית בלשונית חדשה עם
   ‏rel="noopener" בלי nofollow. סכמה אחרת נשארת טקסט. אין כאן HTML שנשמר במסד.
   ========================================================================== */
(function (root) {
  /* ‏עותק משלו ולא escapeHtml: הקובץ רץ גם בשרת, שם אין esc.js. לכן כל
     חמשת התווים (‏scripts/check_escapers.py). */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ‏[{ tag:'p'|'h2'|'blockquote', text, lead? } | { tag:'ul', items:[…] }] */
  function parse(text) {
    var out = [];
    var blocks = String(text || '').replace(/\r\n/g, '\n').split(/\n{2,}/);
    blocks.forEach(function (raw) {
      var lines = raw.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) return;

      var list = null;
      var para = [];
      // שורות רגילות רצופות בתוך אותה פסקה מתחברות לפסקה אחת - כך שגלישת
      // שורה בעורך לא מפצלת את הטקסט לפסקאות באתר.
      function flush() {
        if (!para.length) return;
        out.push({ tag: 'p', text: para.join(' ') });
        para = [];
      }

      lines.forEach(function (line) {
        if (/^[-•*]\s+/.test(line)) {
          flush();
          if (!list) { list = { tag: 'ul', items: [] }; out.push(list); }
          list.items.push(line.replace(/^[-•*]\s+/, ''));
          return;
        }
        list = null;

        /* ‏`> ` אחרי ציטוט הוא ייחוס, לא פסקה. הסימן לא מוצג. שורה כזו
           בלי ציטוט לפניה נשארת טקסט. */
        if (/^>\s+\S/.test(line)) {
          var prev = out[out.length - 1];
          if (prev && prev.tag === 'blockquote' && !prev.cite && !para.length) {
            prev.cite = line.replace(/^>\s+/, '');
            return;
          }
        }

        if (line.length <= 70 && /:$/.test(line)) {
          flush();
          out.push({ tag: 'h2', text: line.replace(/:$/, '') });
          return;
        }
        if (/^["'״”“«]/.test(line)) {
          flush();
          out.push({ tag: 'blockquote', text: line });
          return;
        }
        para.push(line);
      });
      flush();
    });

    // האות המוגדלת מוצגת רק כשהכתבה נפתחת בפסקה שיש בה מספיק טקסט כדי
    // לעטוף אותה. פתיחה של שורה אחת הייתה משאירה אות ענקית תלויה מעל חלל ריק.
    if (out[0] && out[0].tag === 'p' && out[0].text.length >= 150) out[0].lead = true;
    return out;
  }

  /* נתיב מוצג של קישור פנימי. ארוך מזה נחתך, והנתיב המלא נשאר ב-title. */
  var LABEL_MAX = 64;

  function countChar(s, c) {
    var n = 0;
    for (var i = 0; i < s.length; i++) if (s.charAt(i) === c) n++;
    return n;
  }

  /* רווח, מרכאות ותווי בקרה עוצרים כתובת. עברית באמצע נתיב נשארת חלק ממנה,
     כי כתובת שהודבקה משורת הכתובת מגיעה לפעמים מפוענחת ולא באחוזים. */
  function isUrlChar(c) {
    return !/[\s<>"'`\\\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/.test(c);
  }

  function trimUrlTail(raw) {
    var s = raw;
    while (s.length > 8) {
      var c = s.charAt(s.length - 1);
      if ('.,;:!?'.indexOf(c) !== -1 || c === '\u2026' || c === '\u00BB' || c === '\u05F4' || c === '\u05F3') {
        s = s.slice(0, -1);
        continue;
      }
      if ((c === ')' && countChar(s, '(') < countChar(s, ')')) ||
          (c === ']' && countChar(s, '[') < countChar(s, ']')) ||
          (c === '}' && countChar(s, '{') < countChar(s, '}'))) {
        s = s.slice(0, -1);
        continue;
      }
      break;
    }
    return s;
  }

  function safeDecode(s) {
    var str = String(s || '');
    try { return decodeURIComponent(str); }
    catch (e) {
      return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, function (run) {
        try { return decodeURIComponent(run); }
        catch (e2) { return run; }
      });
    }
  }

  function isSameSite(url) {
    var host = String(url.hostname || '').toLowerCase().replace(/\.$/, '');
    return host === 'shuknadlan.co.il' || host === 'www.shuknadlan.co.il';
  }

  function shortenLabel(label) {
    if (label.length <= LABEL_MAX) return label;
    var cut = label.slice(0, LABEL_MAX - 1);
    var tail = cut.charCodeAt(cut.length - 1);
    if (tail >= 0xD800 && tail <= 0xDBFF) cut = cut.slice(0, -1);
    return cut + '\u2026';
  }

  function sameSiteLabel(url) {
    var path = safeDecode(url.pathname || '/');
    var search = safeDecode(url.search || '');
    var full = (path || '/') + search;
    if (full === '/' || full === '') {
      return { text: String(url.hostname || '').replace(/^www\./i, '').replace(/\.$/, ''), title: '' };
    }
    var text = shortenLabel(full);
    return { text: text, title: text === full ? '' : full };
  }

  /* ‏`raw` בלי סכמה הוא כתובת של האתר שלנו (linkify מוצא רק אותה): נבנה לה https. */
  function linkFor(raw) {
    var bare = !/^https?:\/\//i.test(raw);
    var full = bare ? 'https://' + raw : raw;
    if (/[\u0000-\u0020\u007F]/.test(full)) return null;
    var url;
    try { url = new URL(full); }
    catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (bare && !isSameSite(url)) return null;
    var href = escapeHtml(full);
    if (isSameSite(url)) {
      var label = sameSiteLabel(url);
      var title = label.title ? ' title="' + escapeHtml(label.title) + '"' : '';
      return '<a href="' + href + '" dir="ltr"' + title + '>' + escapeHtml(label.text) + '</a>';
    }
    return '<a href="' + href + '" dir="ltr" rel="noopener nofollow" target="_blank">' + escapeHtml(raw) + '</a>';
  }

  /* ‏קישור שהטקסט שלו נבחר. נתיב יחסי או כתובת של האתר נשארים באותה לשונית.
     כתובת חיצונית: לשונית חדשה ו-rel=noopener, בלי nofollow, כי מי שכתב/ה
     את הטקסט בחר/ה לצטט. סכמה אחרת, או כתובת שבורה, נשארת טקסט. */
  function labeledLink(label, rawHref) {
    var text = String(label || '').trim();
    var href = String(rawHref || '').trim();
    if (!text || !href) return null;
    if (/[\s<>"'`\\\u0000-\u001F\u007F]/.test(href)) return null;
    var external = false;
    if (href.charAt(0) === '/') {
      if (href.charAt(1) === '/' || href.charAt(1) === '\\') return null;
    } else if (/^https?:\/\//i.test(href)) {
      var url;
      try { url = new URL(href); }
      catch (e) { return null; }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (url.username || url.password) return null;
      external = !isSameSite(url);
    } else {
      return null;
    }
    var safeHref = escapeHtml(href);
    var safeText = escapeHtml(text);
    if (external) {
      return '<a href="' + safeHref + '" rel="noopener" target="_blank">' + safeText + '</a>';
    }
    /* עוגן קצר נשאר בשורה אחת, כדי ש«דירות» לא תישאר לבד בסוף השורה ב-360. */
    var nowrap = text.length <= 36 ? ' class="nw"' : '';
    return '<a href="' + safeHref + '"' + nowrap + '>' + safeText + '</a>';
  }

  function linkifyBare(text) {
    var src = String(text || '');
    var re = /https?:\/\/|(?:www\.)?shuknadlan\.co\.il/gi;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(src)) !== null) {
      var start = m.index;
      if (start > 0 && /[A-Za-z0-9]/.test(src.charAt(start - 1))) continue;
      /* ‏כתובת בלי סכמה: לא חלק ממארח או נתיב או מייל אחר (‏a.shuknadlan.co.il,
         ‏x@shuknadlan.co.il, ‏evil.com/shuknadlan.co.il), ולא תחילת מארח ארוך יותר. */
      if (!/^https?:/i.test(m[0])) {
        var prev = start > 0 ? src.charAt(start - 1) : '';
        if (/[@./_%]/.test(prev)) continue;
        /* ‏"ב-shuknadlan.co.il" (מקף של קידומת עברית) מותר; "my-shuknadlan.co.il" הוא מארח אחר. */
        if (prev === '-' && start > 1 && /[A-Za-z0-9]/.test(src.charAt(start - 2))) continue;
        var after = src.charAt(start + m[0].length);
        if (after && !/[\/?#\s.,;:!)\]}\u2026\u00BB\u05F4\u05F3]/.test(after)) continue;
      }
      var i = start + m[0].length;
      while (i < src.length && isUrlChar(src.charAt(i))) i++;
      var raw = trimUrlTail(src.slice(start, i));
      var anchor = linkFor(raw);
      if (!anchor) {
        re.lastIndex = start + m[0].length;
        continue;
      }
      re.lastIndex = start + raw.length;
      out += escapeHtml(src.slice(last, start));
      out += anchor;
      last = start + raw.length;
    }
    out += escapeHtml(src.slice(last));
    return out;
  }

  function linkify(text) {
    var src = String(text || '');
    var re = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(src)) !== null) {
      var anchor = labeledLink(m[1], m[2]);
      if (!anchor) continue;
      out += linkifyBare(src.slice(last, m.index));
      out += anchor;
      last = m.index + m[0].length;
    }
    out += linkifyBare(src.slice(last));
    return out;
  }

  function html(text) {
    return parse(text).map(function (b) {
      if (b.tag === 'ul') {
        return '<ul>' + (b.items || []).map(function (item) {
          return '<li>' + linkify(item) + '</li>';
        }).join('') + '</ul>';
      }
      var inner = linkify(b.text || '');
      if (b.tag === 'blockquote' && b.cite) inner += '<footer>' + linkify(b.cite) + '</footer>';
      var cls = b.lead ? ' class="lead-para"' : '';
      return '<' + b.tag + cls + '>' + inner + '</' + b.tag + '>';
    }).join('');
  }

  /* ‏סיכום הכתבה במגזין הבלוק. הדף שלנו הוא Article, לא NewsArticle.
     ה-H1 קצר מכותרת המסמך, וכותרת המשנה היא תיאור המטא ולא נחשפת בגוף.
     האדם ב-about הוא שם בלבד: בלי רישיון ובלי מזהה. */
  var PRESS_SLUG = 'איך-זה-לא-קרה-קודם-מגזין-הבלוק';
  var PRESS_H1 = 'איך זה לא קרה קודם?';
  var PRESS_SOURCE = 'https://www.theblock.co.il/2026/11/30/shuk-nadlan-tomer-yitzhak/';

  function isPressSummary(a) {
    return !!a && String(a.slug || '') === PRESS_SLUG;
  }

  function pageH1(a) {
    if (isPressSummary(a)) return PRESS_H1;
    return String((a && a.title) || 'כתבה');
  }

  function pressDocumentTitle(a) {
    return String((a && a.title) || '').trim();
  }

  function pressDescription(a) {
    return String((a && a.subtitle) || '').replace(/\s+/g, ' ').trim();
  }

  function pressJsonLd(a, canonical) {
    var source = {
      '@type': 'NewsArticle',
      '@id': PRESS_SOURCE + '#source',
      url: PRESS_SOURCE,
      headline: PRESS_H1,
      datePublished: '2026-11-30',
      inLanguage: 'he',
      author: { '@type': 'Person', name: 'קרן שרה חיות' },
      publisher: { '@type': 'Organization', name: 'מגזין הבלוק' }
    };
    var title = pressDocumentTitle(a);
    var description = pressDescription(a);
    var pageId = canonical + '#webpage';
    var articleId = canonical + '#article';
    var article = {
      '@type': 'Article',
      '@id': articleId,
      headline: PRESS_H1,
      name: title,
      description: description,
      inLanguage: 'he',
      url: canonical,
      mainEntityOfPage: { '@id': pageId },
      author: { '@type': 'Organization', name: 'שוק נדל״ן', url: 'https://shuknadlan.co.il/' },
      publisher: { '@type': 'Organization', name: 'שוק נדל״ן', url: 'https://shuknadlan.co.il/' },
      about: { '@type': 'Person', name: 'תומר יצחק' },
      isBasedOn: source,
      citation: source
    };
    var published = String((a && a.published_at) || '').trim();
    if (published) article.datePublished = published;
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': pageId,
          url: canonical,
          name: title,
          description: description,
          inLanguage: 'he',
          mainEntity: { '@id': articleId }
        },
        article
      ]
    };
  }

  /* מדריך שכונה או יישוב: about הוא Place. ה-slug לא משתנה עם הכותרת. */
  var GUIDE_ABOUT = {
    'מדריך-שכונת-גבעת-המורה-בעפולה-נוף-יער-וקהילה-על-ההר': { name: 'גבעת המורה, עפולה', url: '/n/afula/גבעת-המורה', city: 'עפולה' },
    'מדריך-שכונת-לב-העמק-C1-בעפולה-שכונת-הרכבת-החדשה-301685': { name: 'לב העמק C1, עפולה', url: '/n/afula/לב-העמק-c1', city: 'עפולה' },
    'מדריך-גן-נר-בגלבוע-יישוב-קהילתי-בשיפולי-ההר-עשר-דקות-מעפולה': { name: 'גן נר', council: 'המועצה האזורית הגלבוע' },
    'מדריך-אחוזת-ברק-בעמק-יזרעאל-יישוב-קהילתי-ליד-עפולה-3b0af1': { name: 'אחוזת ברק', council: 'המועצה האזורית עמק יזרעאל' }
  };

  function guideAbout(a, origin) {
    var g = GUIDE_ABOUT[String((a && a.slug) || '')];
    if (!g) return null;
    var place = { '@type': 'Place', name: g.name };
    var base = String(origin || '').replace(/\/$/, '');
    if (g.url) place.url = base + encodeURI(g.url);
    if (g.city) place.containedInPlace = { '@type': 'City', name: g.city };
    else if (g.council) place.containedInPlace = { '@type': 'AdministrativeArea', name: g.council };
    return place;
  }

  root.ShukArticleBody = {
    parse: parse,
    html: html,
    guideAbout: guideAbout,
    isPressSummary: isPressSummary,
    pageH1: pageH1,
    pressDocumentTitle: pressDocumentTitle,
    pressDescription: pressDescription,
    pressJsonLd: pressJsonLd
  };
})(typeof window !== 'undefined' ? window : globalThis);
