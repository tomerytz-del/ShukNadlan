/* ============================================================================
   שיוך כתבות ובעלי מקצוע לשוק - מקור אחד לדף הבית, ל-/articles ול-/professionals

   market.other = שוק שאינו ברירת המחדל. בלי שדה market_slug בשורות,
   שוק כזה אינו מציג כתבות (לא נופלים לעפולה).

   כתבה מוצגת בשוק M אם is_all_markets או M ב-market_slugs (מ-
   20280426090000, docs/articles.md "כמה שווקים"). אותו כלל בשאילתה
   (articleMarketFilter) ובשורות (articleInMarket). keepArticles שומר את
   השיפוט הישן לפי market_slug רק לשורות בלי market_slugs.

   אזור שירות של בעל מקצוע הוא טקסט חופשי, לא slug של שוק.
   התאמה רק לטוקן שלם (פסיק או |), לשם מקום של השוק, או ל"כל הארץ".
   "מגדל העמק" אינו "מגדל". רשימה ריקה אינה אומרת שהאדם משרת את השוק.

   אין export: הקובץ נטען כ-<script src> רגיל בדפדפן.
   הבדיקה: scripts/market_home_strips_test.mjs
   ============================================================================ */
(function (global) {
  'use strict';

  var NATIONWIDE = { 'כל הארץ': 1, 'בכל הארץ': 1, 'ארצי': 1 };

  function articleMarketOf(ctx){
    return marketShape(ctx && typeof ctx.market === 'function' ? ctx.market() : null);
  }

  function marketShape(m){
    return {
      slug: (m && m.slug) || 'afula-emek',
      label: (m && m.label) || '',
      city: (m && m.city) || '',
      places: (m && m.places) || [],
      path: (m && m.path) || '/',
      other: !!(m && !m.isDefault),
    };
  }

  /* העמודות שהכלל צריך, לשאילתה על articles_public. */
  var ARTICLE_MARKET_COLS = 'market_slug, is_all_markets, market_slugs';

  /* מסנן PostgREST ל-.or(): כתבת כל השווקים, או שהשוק ברשימה. */
  function articleMarketFilter(slug){
    return 'is_all_markets.eq.true,market_slugs.cs.{' + slug + '}';
  }

  function articleInMarket(a, slug){
    return !!a && (a.is_all_markets === true ||
      (Array.isArray(a.market_slugs) && a.market_slugs.indexOf(slug) >= 0));
  }

  /* שוק לפי slug (?market= ב-/articles). שוק שהרישום אינו מכיר - null. */
  function articleMarketBySlug(slug){
    var M = global.ShukMarkets;
    var m = M && M.bySlug && slug ? M.bySlug(String(slug)) : null;
    return m ? marketShape(m) : null;
  }

  /* הארכיון של השוק. ברירת המחדל בלי פרמטר; canonical נשאר /articles. */
  function articlesUrl(market){
    return market && market.other ? '/articles?market=' + encodeURIComponent(market.slug) : '/articles';
  }

  function keepArticles(rows, market){
    var list = Array.isArray(rows) ? rows : [];
    if (list.length && Object.prototype.hasOwnProperty.call(list[0], 'market_slugs')){
      var slug = (market && market.slug) || 'afula-emek';
      return list.filter(function (a){ return articleInMarket(a, slug); });
    }
    if (!market || !market.other){
      if (!list.length || !Object.prototype.hasOwnProperty.call(list[0], 'market_slug')) return list;
      return list.filter(function (a){ return a && (!a.market_slug || a.market_slug === market.slug); });
    }
    return list.filter(function (a){ return a && a.market_slug === market.slug; });
  }

  function proServiceTokens(areas){
    if (!Array.isArray(areas)) return [];
    var out = [];
    areas.forEach(function (raw){
      String(raw || '').split(/[,|]/).forEach(function (part){
        var t = part.replace(/\s+/g, ' ').trim().replace(/^[.\s]+|[.\s]+$/g, '');
        if (t) out.push(t);
      });
    });
    return out;
  }

  function marketNames(market){
    var names = {};
    function add(s){
      var n = String(s || '').replace(/\s+/g, ' ').trim();
      if (n) names[n] = 1;
    }
    ((market && market.places) || []).forEach(add);
    add(market && market.city);
    add(market && market.label);
    return names;
  }

  function professionalServesMarket(areas, market){
    if (!market || !market.other) return true;
    var tokens = proServiceTokens(areas);
    if (!tokens.length) return false;
    var names = marketNames(market);
    return tokens.some(function (t){ return NATIONWIDE[t] || names[t]; });
  }

  /* תווית המיקום על הכרטיס. בעפולה נשאר target_region כמו שהוא.
     בשוק אחר: ארצי מוצג "כל הארץ", ומי שמשרת את השוק אינו נושא "עפולה". */
  function professionalLocationLabel(targetRegion, serviceAreas, market){
    var region = String(targetRegion || '').trim();
    if (!market || !market.other) return region;
    var tokens = proServiceTokens(serviceAreas);
    if (tokens.some(function (t){ return NATIONWIDE[t]; })) return 'כל הארץ';
    var names = marketNames(market);
    if (region && names[region]) return region;
    for (var i = 0; i < tokens.length; i++){
      if (names[tokens[i]]) return tokens[i];
    }
    return String((market && (market.city || market.label)) || '').trim();
  }

  /* שורת האזורים ב-/professionals. בעפולה: שלושה אזורים כמו קודם, ואם
     הרשימה ריקה - target_region. בשוק אחר: אותה תווית כמו בכרטיס הבית. */
  function professionalCardAreasText(areas, region, market){
    if (!market || !market.other){
      var list = Array.isArray(areas) ? areas.map(function (v){ return String(v || '').trim(); }).filter(Boolean) : [];
      if (!list.length) return String(region || '').trim();
      return list.slice(0, 3).join(' · ') + (list.length > 3 ? ' ועוד ' + (list.length - 3) : '');
    }
    return professionalLocationLabel(region, areas, market);
  }

  /* אפשרויות בורר האזור ב-/professionals. בעפולה: הערכים הגולמיים כמו
     שהוקלדו. בשוק אחר: רק טוקן של השוק או "כל הארץ", כמו על הכרטיס. */
  function professionalMarketAreaOptions(areaLists, market){
    var seen = {};
    var out = [];
    function add(label){
      var t = String(label || '').trim();
      if (!t || seen[t]) return;
      seen[t] = 1;
      out.push(t);
    }
    (Array.isArray(areaLists) ? areaLists : []).forEach(function (areas){
      if (!market || !market.other){
        (Array.isArray(areas) ? areas : []).forEach(add);
        return;
      }
      var names = marketNames(market);
      proServiceTokens(areas).forEach(function (t){
        if (NATIONWIDE[t]) add('כל הארץ');
        else if (names[t]) add(t);
      });
    });
    return out.sort(function (a, b){ return a.localeCompare(b, 'he'); });
  }

  function professionalMatchesMarketArea(areas, key, market){
    if (!key || key === 'all') return true;
    if (!market || !market.other){
      return (Array.isArray(areas) ? areas : []).indexOf(key) >= 0;
    }
    var tokens = proServiceTokens(areas);
    if (key === 'כל הארץ') return tokens.some(function (t){ return NATIONWIDE[t]; });
    var names = marketNames(market);
    return !!names[key] && tokens.indexOf(key) >= 0;
  }

  function proWaLine(market){
    if (!market || !market.other) return 'הגעתי דרך שוק הנדל״ן של עפולה והסביבה ואשמח לשמוע פרטים.';
    return 'הגעתי דרך שוק הנדל״ן של ' + (market.label || '') + ' ואשמח לשמוע פרטים.';
  }

  function professionalsWaLine(market){
    if (!market || !market.other) return 'הגעתי דרך רשימת בעלי המקצוע בשוק הנדל״ן של עפולה והסביבה ואשמח לפרטים.';
    return 'הגעתי דרך רשימת בעלי המקצוע בשוק הנדל״ן של ' + (market.label || '') + ' ואשמח לפרטים.';
  }

  global.MarketStrips = {
    ARTICLE_MARKET_COLS: ARTICLE_MARKET_COLS,
    articleMarketOf: articleMarketOf,
    articleMarketBySlug: articleMarketBySlug,
    articleMarketFilter: articleMarketFilter,
    articlesUrl: articlesUrl,
    articleInMarket: articleInMarket,
    keepArticles: keepArticles,
    proServiceTokens: proServiceTokens,
    professionalServesMarket: professionalServesMarket,
    professionalLocationLabel: professionalLocationLabel,
    professionalCardAreasText: professionalCardAreasText,
    professionalMarketAreaOptions: professionalMarketAreaOptions,
    professionalMatchesMarketArea: professionalMatchesMarketArea,
    proWaLine: proWaLine,
    professionalsWaLine: professionalsWaLine,
  };
})(typeof window !== 'undefined' ? window : globalThis);
