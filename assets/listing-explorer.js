/* ============================================================================
   ‏ListingExplorer - חיפוש, סינון, מיון ותצוגות בדפי הנכסים (‏/afula/דירות-למכירה וחבריו)
   ----------------------------------------------------------------------------
   קובץ אחד לשרת ולדפדפן, כמו silo-render.js:

     · ‏toolbarHtml - הסרגל עצמו. silo-render.js קורא לו בתוך render(), ולכן
       silo-page.ts כותב אותו ב-HTML הראשון, וכל דף ב-PAGES (עיר חדשה, שוק חדש,
       סוג חדש) מקבל אותו בלי שורת קוד נוספת. הסרגל נולד עם הערכים של הדף
       (‏baseState), ולכן ההידרציה אינה משנה אותו ואין קפיצה.
     · ‏baseState / readQuery / writeQuery / matches / sortRows / swipeHref -
       פונקציות טהורות, נבדקות ב-node (‏scripts/listing_explorer_test.mjs).
     · ‏mount - רק בדפדפן: מוריד את כל המלאי של העיר פעם אחת, ומסנן בזיכרון.

   **מה נחשב "יש בנכס" ומה תואם טקסט חופשי - ב-assets/search-core.js**, אותה ליבה
   של דף הבית ושל הבוטים (‏docs/search-core.md). אין כאן כלל סינון משלו.
   סוגי הנכס הם המפתחות של PROPERTY_TYPES בליבה, והמיון והתצוגות הם של /swipe.

   ה-canonical של הדף נשאר עצמי: הסינון נכתב לכתובת ב-replaceState, וכתובת
   עם פרמטרים מוגשת באותו HTML עם אותה canonical (‏silo-page.ts, ‏withUrl).
   הפרטים: docs/search-landing-pages.md, "חיפוש וסינון בדף".
   ========================================================================== */
(function (root) {
  "use strict";

  var SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
  var SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";

  /* המיון של /swipe (‏SORTS ב-assets/swipe.js), באותם מפתחות, כדי שהמעבר להחלקה ישמור אותו. */
  var SORTS = [
    ["rec", "מומלצים"],
    ["new", "חדשים ביותר"],
    ["price_asc", "מחיר: מהנמוך לגבוה"],
    ["price_desc", "מחיר: מהגבוה לנמוך"],
    ["ppsqm", "מחיר למ״ר"],
    ["size", "שטח: מהגדול לקטן"],
  ];
  /* מפתחות PROPERTY_TYPES בליבה. "בתים" בלי משקים, כמו באתר (‏FilterConfig.FARM_PTYPES). */
  var TYPES = [
    ["", "כל הסוגים"],
    ["flats", "דירות"],
    ["garden", "דירות גן"],
    ["penthouse", "גג ופנטהאוז"],
    ["house", "בתים"],
    ["farm", "משקים ונחלות"],
    ["land", "מגרשים"],
  ];
  var ROOMS = [["", "כל החדרים"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5 ומעלה"]];
  /* מאפייני מגורים מטופס הנכס. התוויות מהליבה (‏FEATURE_LABELS). */
  var FEATURES = ["parking", "elevator", "balcony", "mamad", "storage", "ac", "accessible", "renovated_feature", "furnished"];
  var FIRST_PAGE = 9;   // כמו cards() ב-silo-render.js: אותם כרטיסים שהשרת כתב
  var MORE_PAGE = 12;
  var KEYS = ["q", "deal", "city", "hood", "ptype", "rooms", "minPrice", "maxPrice", "minSize", "maxSize", "f", "sort", "view"];

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function core() { return root.SearchCore || null; }
  /* ‏num ו-hoodName של silo-render.js, כדי שהשכונות בבורר יהיו אותם שמות של צ'יפי השכונות.
     נקראות רק אחרי ש-silo-render.js נטען (‏render, ‏mount). */
  function num(n) { return root.ShukSilo.num(n); }
  function hoodName(p) { return root.ShukSilo.hoodName(p); }
  function posNum(v) {
    var n = Number(String(v == null ? "" : v).replace(/[,\s₪]/g, ""));
    return isFinite(n) && n > 0 ? Math.round(n) : null;
  }

  /* ---------- סוגי הנכס ---------- */
  function coreTypes(key) {
    var C = core();
    var T = C && C.PROPERTY_TYPES;
    if (!T) return null;
    if (key === "flats") return [].concat(T.apt || [], T.garden || [], T.penthouse || []);
    if (key === "house") return (T.house || []).filter(function (t) { return !/^משק/.test(t); });
    if (key === "farm") return (T.house || []).filter(function (t) { return /^משק/.test(t); });
    return T[key] ? T[key].slice() : null;
  }
  function pageTypes(page) {
    if (page && page.property_types && page.property_types.length) return page.property_types.slice();
    if (page && page.property_type) return [page.property_type];
    return null;
  }
  function sameSet(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) < 0) return false;
    return true;
  }
  /* הסוגים שמפתח מסנן עליהם. "page" - בדיוק הרשימה של הדף, כשאין לה מפתח זהה בליבה. */
  function typeList(key, page) {
    if (!key) return null;
    if (key === "page") return pageTypes(page);
    return coreTypes(key);
  }
  /* המפתח שהדף נועל: "" (כל הסוגים), מפתח בליבה, או "page" כשאין מפתח זהה. */
  function pageTypeKey(page) {
    var own = pageTypes(page);
    if (!own) return "";
    for (var i = 1; i < TYPES.length; i++) if (sameSet(coreTypes(TYPES[i][0]), own)) return TYPES[i][0];
    return "page";
  }
  function typeOptions(page) {
    if (pageTypeKey(page) !== "page") return TYPES;
    return [TYPES[0], ["page", page.what || pageTypes(page).join(", ")]].concat(TYPES.slice(1));
  }

  /* ---------- המצב ---------- */
  function baseState(page) {
    var rooms = "";
    var exact = false;
    if (page && page.roomsMin != null) rooms = String(page.roomsMin);
    else if (page && page.rooms != null) { rooms = String(page.rooms); exact = true; }
    return {
      q: "",
      deal: page && page.deal === "rent" ? "rent" : "sale",
      city: "",
      hood: "",
      ptype: pageTypeKey(page),
      rooms: rooms,
      /* ‏דף 3 חדרים שואל rooms=eq.3 (בלי 3.5). כל עוד החדרים לא שונו, הסינון זהה לשרת. */
      roomsExact: exact,
      minPrice: null,
      maxPrice: null,
      minSize: null,
      maxSize: null,
      features: [],
      sort: "rec",
      view: "list",
    };
  }
  function copy(s) {
    var o = {};
    for (var k in s) o[k] = Array.isArray(s[k]) ? s[k].slice() : s[k];
    return o;
  }
  function valueOf(s, key) {
    if (key === "f") return s.features.join(",");
    var v = s[key];
    return v == null ? "" : String(v);
  }
  function isBase(s, base) {
    for (var i = 0; i < KEYS.length; i++) {
      if (KEYS[i] === "view") continue;
      if (valueOf(s, KEYS[i]) !== valueOf(base, KEYS[i])) return false;
    }
    return true;
  }
  function inList(list, v) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return true;
    return false;
  }

  /* הכתובת גוברת על הדף, וכל ערך נבדק מול הרשימה שלו. ערך לא מוכר נזרק. */
  function readQuery(base, params, page) {
    var s = copy(base);
    if (!params || typeof params.get !== "function") return s;
    var get = function (k) { var v = params.get(k); return v == null ? "" : String(v).trim(); };
    var q = get("q");
    if (q) s.q = q.slice(0, 80);
    var deal = get("deal");
    if (deal === "sale" || deal === "rent") s.deal = deal;
    if (get("city")) s.city = get("city").slice(0, 60);
    if (get("hood")) s.hood = get("hood").slice(0, 80);
    var ptype = params.get("ptype");
    if (ptype != null && inList(typeOptions(page), ptype)) s.ptype = ptype;
    var rooms = params.get("rooms");
    if (rooms != null && inList(ROOMS, rooms) && rooms !== base.rooms) { s.rooms = rooms; s.roomsExact = false; }
    ["minPrice", "maxPrice", "minSize", "maxSize"].forEach(function (k) {
      var v = posNum(get(k));
      if (v) s[k] = v;
    });
    var f = get("f");
    if (f) {
      s.features = f.split(",").filter(function (c, i, a) { return FEATURES.indexOf(c) >= 0 && a.indexOf(c) === i; });
    }
    var sort = get("sort");
    if (inList(SORTS, sort)) s.sort = sort;
    if (get("view") === "map") s.view = "map";
    return s;
  }

  /* רק מה ששונה מהדף. ‏rooms ו-ptype ריקים נכתבים כשהדף נועל ערך. */
  function writeQuery(s, base) {
    var parts = [];
    for (var i = 0; i < KEYS.length; i++) {
      var k = KEYS[i];
      var v = valueOf(s, k);
      if (v === valueOf(base, k)) continue;
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
    }
    return parts.join("&");
  }

  /* ---------- הסינון ---------- */
  function roomsOk(p, s) {
    if (!s.rooms) return true;
    var r = Number(p.rooms);
    if (!isFinite(r) || r <= 0) return false;
    var n = Number(s.rooms);
    if (s.roomsExact) return r === n;
    if (n >= 5) return r >= 5;
    return r >= n && r < n + 1;
  }
  function between(v, lo, hi) {
    if (!lo && !hi) return true;
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return false;
    if (lo && n < lo) return false;
    if (hi && n > hi) return false;
    return true;
  }
  /* ‏types - typeList של המצב, מחושב פעם אחת ב-results ולא לכל שורה */
  function matches(p, s, types, C) {
    if (!p) return false;
    if (s.deal && p.deal_type !== s.deal) return false;
    if (s.city && p.city !== s.city) return false;
    if (s.hood && hoodName(p) !== s.hood) return false;
    if (types && types.indexOf(p.property_type) < 0) return false;
    if (!roomsOk(p, s)) return false;
    if (!between(p.price, s.minPrice, s.maxPrice)) return false;
    if (!between(p.size_sqm, s.minSize, s.maxSize)) return false;
    if (s.features.length && !C.hasFeatures(p, s.features)) return false;
    if (s.q && !C.textMatches(p, s.q)) return false;
    return true;
  }

  function ts(p) { var t = Date.parse(p && (p.listed_at || p.created_at) || ""); return isFinite(t) ? t : 0; }
  function price(p) { var v = Number(p && p.price); return isFinite(v) && v > 0 ? v : 0; }
  function size(p) { var v = Number(p && p.size_sqm); return isFinite(v) && v > 0 ? v : 0; }
  /* ‏"מומלצים" הוא הסדר של דף הבית ושל השרת (‏recOrder ב-silo-render.js): מקודם, אחריו
     נכס עם תמונה, ואז החדש - כדי שהכרטיסים שהשרת כתב יישארו במקומם. בשאר המיונים התמונה
     שוברת שוויון (כמו sortSearchRows ב-assets/home.js). נכס בלי מחיר או בלי שטח יורד לסוף, לא לראש. */
  /* המפתח של כל מיון, וכיוונו. 0 = "אין ערך", ויורד לסוף. */
  var SORT_KEY = {
    rec: [function (p) { return p.is_promoted ? 1 : 0; }, -1, true],
    "new": null,
    price_asc: [price, 1],
    price_desc: [price, -1],
    ppsqm: [function (p) { return price(p) && size(p) ? price(p) / size(p) : 0; }, 1],
    size: [size, -1],
  };
  function sortRows(rows, key) {
    if (!(key in SORT_KEY)) return rows.slice();
    var spec = SORT_KEY[key];
    /* המפתחות מחושבים פעם אחת לשורה, לא בכל השוואה. מיון יציב: הסדר המקורי שובר שוויון. */
    var S = root.ShukSilo;
    var ph = S && S.photoRank ? S.photoRank : function () { return 0; };
    var list = rows.map(function (p, i) { return { p: p, i: i, k: spec ? spec[0](p) : 0, t: ts(p), h: ph(p) }; });
    list.sort(function (x, y) {
      var d = 0;
      if (spec) {
        if (spec[2]) d = spec[1] * (x.k - y.k);          // ‏rec: גם 0 הוא ערך
        else if (!x.k || !y.k) d = (x.k ? 0 : 1) - (y.k ? 0 : 1);
        else d = spec[1] * (x.k - y.k);
      }
      if (!spec) return y.t - x.t || y.h - x.h || x.i - y.i;   // ‏"חדש": התאריך קודם לתמונה
      return d || y.h - x.h || y.t - x.t || x.i - y.i;
    });
    return list.map(function (x) { return x.p; });
  }

  function results(rows, s, page) {
    var out = [];
    var types = typeList(s.ptype, page);
    var C = core();
    for (var i = 0; i < rows.length; i++) if (matches(rows[i], s, types, C)) out.push(rows[i]);
    return sortRows(out, s.sort);
  }

  /* ---------- ‏/swipe ---------- */
  /* ‏swipe.js קורא deal, ‏area=city:<עיר>, ‏rooms (3-5), ‏type, ‏pmin, ‏pmax ו-sort (‏readUrl). */
  function swipeHref(s, page) {
    var q = [["deal", s.deal]];
    var city = s.city || (page && !page.names ? page.cityName : "");
    if (city) q.push(["area", "city:" + city]);
    if (s.rooms === "3" || s.rooms === "4" || s.rooms === "5") q.push(["rooms", s.rooms]);
    /* ‏swipe.js ממפה garden/penthouse/apt ל-flats (‏TYPE_ALIAS), ומתעלם מסוג שאינו מכיר.
       סוג של דף בלי מפתח - מהשם שלו, באותה ליבה שמפענחת טקסט (‏typeIn). */
    var t = s.ptype === "page" ? core().typeIn(page.what || "") : s.ptype;
    if (t) q.push(["type", t]);
    if (s.minPrice) q.push(["pmin", String(s.minPrice)]);
    if (s.maxPrice) q.push(["pmax", String(s.maxPrice)]);
    if (s.sort && s.sort !== "rec") q.push(["sort", s.sort]);
    return "/swipe?" + q.map(function (x) { return encodeURIComponent(x[0]) + "=" + encodeURIComponent(x[1]); }).join("&");
  }

  /* ---------- הסרגל (שרת ודפדפן) ---------- */
  function options(list, value) {
    var html = "";
    for (var i = 0; i < list.length; i++) {
      html += '<option value="' + escapeHtml(list[i][0]) + '"' + (list[i][0] === value ? " selected" : "") + ">" + escapeHtml(list[i][1]) + "</option>";
    }
    return html;
  }
  function distinct(rows, pick, first) {
    var seen = {};
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var v = pick(rows[i]);
      if (!v || seen[v]) continue;
      seen[v] = 1;
      out.push(v);
    }
    out.sort(function (a, b) { return a.localeCompare(b, "he"); });
    return [["", first]].concat(out.map(function (v) { return [v, v]; }));
  }
  function hoodOptions(rows) { return distinct(rows, hoodName, "כל השכונות"); }
  function cityOptions(rows) { return distinct(rows, function (p) { return p && p.city ? String(p.city) : ""; }, "כל היישובים"); }
  function unit(deal) { return deal === "rent" ? "₪ לחודש" : "₪"; }
  function featLabel(code) {
    var C = core();
    return (C && C.FEATURE_LABELS && C.FEATURE_LABELS[code]) || code;
  }
  /* אייקונים בקו (‏currentColor), ‏aria-hidden: הטקסט שלידם הוא השם */
  function svg(d) {
    return '<svg class="lx-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>";
  }
  var ICON = {
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
    map: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
    swipe: svg('<rect x="7" y="3" width="11" height="15" rx="2.5"/><path d="M4 7v11.5A2.5 2.5 0 0 0 6.5 21H14"/>'),
    sliders: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    sort: svg('<path d="M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4"/>'),
  };
  /* ‏הודעת הפתיחה לגבריאלה: הדף והסינון שהגולש/ת בחר/ה, כדי שהתשובה הראשונה תהיה על
     החיפוש הזה ולא "מה אתם מחפשים" (‏bot-link.js, "הודעת הפתיחה אינה קישוט") */
  function labelOf(list, v) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1];
    return "";
  }
  /* ‏"הגעתי מהאתר" הוא מה שהשרת מזהה כהגעה מהאתר (‏SITE_ENTRY_PHRASES, ‏check_bot_entry.py) */
  var SILO_HELLO = 'היי גבריאלה, הגעתי מהאתר';
  function gabHello(s, page) {
    var base = baseState(page);
    var parts = [];
    if (s.deal !== base.deal) parts.push(s.deal === "rent" ? "להשכרה" : "למכירה");
    if (s.ptype !== base.ptype && s.ptype) parts.push(labelOf(typeOptions(page), s.ptype));
    if (s.rooms && (s.rooms !== base.rooms || s.roomsExact !== base.roomsExact)) parts.push((s.rooms === "5" ? "5 ומעלה" : s.rooms) + " חדרים");
    if (s.city) parts.push("ב" + s.city);
    if (s.hood) parts.push("בשכונה " + s.hood);
    if (s.minPrice) parts.push("מ-" + num(s.minPrice) + " ₪");
    if (s.maxPrice) parts.push("עד " + num(s.maxPrice) + " ₪");
    if (s.minSize) parts.push("מ-" + s.minSize + " מ״ר");
    if (s.maxSize) parts.push("עד " + s.maxSize + " מ״ר");
    for (var i = 0; i < s.features.length; i++) parts.push(featLabel(s.features[i]));
    if (s.q) parts.push("\"" + String(s.q).slice(0, 40) + "\"");
    return SILO_HELLO + (page && page.h1 ? ", מהדף \"" + page.h1 + "\"" : "") + (parts.length ? " וחיפשתי: " + parts.join(", ") + "." : ".") + " אשמח שתחפשי לי נכס מתאים";
  }
  function countHtml(n) {
    return n === 1 ? "מודעה אחת" : "<bdi>" + num(n) + "</bdi> מודעות";
  }

  /* ‏rows - מה שהשרת שלף (עד 24), ‏count - מספר המודעות בדף. ה-action הוא החיפוש
     בדף הבית: בלי JS, Enter בשדה החיפוש מגיע לתוצאות שם. שמות השדות הם מה שהמשפט
     שם קורא (‏fromParams ב-sentence-search.js): ‏type=<מפתח>, ‏city, ‏q, ‏rooms ו-minPrice/maxPrice.
     בדפדפן הסרגל כותב לכתובת של הדף את המפתחות שלו (‏KEYS), לא את שמות השדות. */
  function toolbarHtml(page, rows, count, home) {
    var s = baseState(page);
    var list = Array.isArray(rows) ? rows : [];
    var multi = !!(page && page.names && page.names.length);
    var deal = function (v, label) {
      return '<button type="button" class="lx-seg-btn" data-lx-deal="' + v + '" aria-pressed="' + (s.deal === v) + '">' + label + "</button>";
    };
    /* אריח: התווית בתוך המסגרת, מעל הערך */
    var cell = function (id, label, inner, cls) {
      return '<div class="lx-cell' + (cls ? " " + cls : "") + '"><label class="lx-label" for="' + id + '">' + label + "</label>" + inner + "</div>";
    };
    var input = function (id, name, ph, val) {
      return '<input class="lx-input" type="number" inputmode="numeric" min="0" step="1" id="' + id + '" name="' + name + '" placeholder="' + ph + '"' + (val ? ' value="' + val + '"' : "") + ">";
    };
    var range = function (legend, a, b) {
      return '<fieldset class="lx-cell lx-range"><legend class="lx-label">' + legend + "</legend>"
        + '<div class="lx-pair"><label class="lx-sr" for="' + a[0] + '">' + a[2] + "</label>" + input(a[0], a[1], "מ-")
        + '<span class="lx-pair-sep" aria-hidden="true"></span>'
        + '<label class="lx-sr" for="' + b[0] + '">' + b[2] + "</label>" + input(b[0], b[1], "עד") + "</div></fieldset>";
    };
    var feats = "";
    for (var i = 0; i < FEATURES.length; i++) {
      feats += '<label class="lx-chip"><input type="checkbox" name="f" value="' + FEATURES[i] + '"><span>' + escapeHtml(featLabel(FEATURES[i])) + "</span></label>";
    }
    /* התצוגה למעלה, ליד העסקה: היא בוחרת איך רואים את התוצאות, ולא מסננת אותן */
    var views = '<div class="lx-views" role="group" aria-label="תצוגה">'
      + '<button type="button" class="lx-view" data-lx-view="list" aria-pressed="true">' + ICON.list + "<span>רשימה</span></button>"
      + '<button type="button" class="lx-view" data-lx-view="map" aria-pressed="false">' + ICON.map + "<span>מפה</span></button>"
      + '<a class="lx-view" data-lx-view="swipe" href="' + escapeHtml(swipeHref(s, page)) + '">' + ICON.swipe + "<span>החלקה</span></a>"
      + "</div>";
    return '<section class="lx" id="siloExplorer" aria-label="חיפוש וסינון נכסים" data-lx-total="' + (count > 0 ? count : 0) + '">'
      + '<form class="lx-bar" id="lxForm" role="search" action="' + escapeHtml(home || "/") + '" method="get">'
      + '<input type="hidden" name="deal" value="' + s.deal + '" data-lx-deal-field>'
      + (multi || !page || !page.cityName ? "" : '<input type="hidden" name="city" value="' + escapeHtml(page.cityName) + '">')
      + '<div class="lx-head">'
      + '<div class="lx-q">' + ICON.search + '<label class="lx-sr" for="lxQ">חיפוש חופשי</label>'
      + '<input class="lx-q-input" type="search" id="lxQ" name="q" placeholder="רחוב, שכונה או מילה מהמודעה" enterkeyhint="search" autocomplete="off" maxlength="80">'
      + '<button type="submit" class="lx-go">חיפוש</button></div>'
      + '<div class="lx-modes">'
      + '<div class="lx-seg" role="group" aria-label="סוג עסקה">' + deal("sale", "למכירה") + deal("rent", "להשכרה") + "</div>"
      + views
      + "</div></div>"
      + '<div class="lx-body" id="lxBody">'
      + '<div class="lx-grid">'
      + (multi ? cell("lxCity", "יישוב", '<select class="lx-input" id="lxCity" name="city">' + options(cityOptions(list), "") + "</select>") : "")
      + cell("lxHood", "שכונה", '<select class="lx-input" id="lxHood" name="hood">' + options(hoodOptions(list), "") + "</select>")
      + cell("lxType", "סוג נכס", '<select class="lx-input" id="lxType" name="type">' + options(typeOptions(page), s.ptype) + "</select>")
      + cell("lxRooms", "חדרים", '<select class="lx-input" id="lxRooms" name="rooms">' + options(ROOMS, s.rooms) + "</select>")
      + range('מחיר <span class="lx-unit" data-lx-unit>' + unit(s.deal) + "</span>", ["lxMinPrice", "minPrice", "מחיר מינימום"], ["lxMaxPrice", "maxPrice", "מחיר מקסימום"])
      + "</div>"
      + '<details class="lx-more"><summary>' + ICON.sliders + "<span>עוד סינונים</span></summary><div class=\"lx-more-body\">"
      + range("שטח (מ״ר)", ["lxMinSize", "minSize", "שטח מינימום"], ["lxMaxSize", "maxSize", "שטח מקסימום"])
      + '<fieldset class="lx-feats"><legend class="lx-label">בנכס</legend><div class="lx-chips">' + feats + "</div></fieldset>"
      + "</div></details>"
      + "</div>"
      + '<div class="lx-tools">'
      + '<button type="button" class="lx-filter-toggle" data-lx-filter-toggle aria-expanded="false" aria-controls="lxBody">סינון</button>'
      + '<p class="lx-count" id="lxCount" aria-live="polite">' + (count > 0 ? countHtml(count) : "") + "</p>"
      + '<button type="button" class="lx-reset" id="lxReset" data-lx-reset hidden>ניקוי הסינון</button>'
      + '<div class="lx-sort"><label class="lx-sr" for="lxSort">מיון</label>' + ICON.sort + '<select class="lx-input" id="lxSort" name="sort">' + options(SORTS, "rec") + "</select></div>"
      + "</div>"
      + "</form>"
      + '<div class="lx-map" id="lxMap" hidden></div>'
      + "</section>";
  }
  /* גבריאלה: במעבר בין הנכסים למידע, לא בתוך תיבת הסינון. */
  function gabHtml() {
    return '<a class="lx-gab" id="lxGab" href="#buyerBanner" data-bot="1" data-bot-entry="silo_search">'
      + '<img class="lx-gab-img" src="/assets/gabriela-avatar.webp" alt="" width="40" height="40" loading="lazy" decoding="async">'
      + '<span class="lx-gab-t"><b>לא מוצאים בדיוק?</b> <span>גבריאלה תחפש בשבילכם בוואטסאפ</span></span>'
      + '<span class="lx-gab-go" data-lx-gab-go>שאלו את גבריאלה</span></a>';
  }

  var API = {
    baseState: baseState,
    readQuery: readQuery,
    writeQuery: writeQuery,
    isBase: isBase,
    sortRows: sortRows,
    results: results,
    swipeHref: swipeHref,
    gabHello: gabHello,
    toolbarHtml: toolbarHtml,
    gabHtml: gabHtml,
    current: function () { return null; },
  };
  root.ListingExplorer = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;

  /* =========================================================================
     הדפדפן
     ========================================================================= */
  if (typeof document === "undefined" || typeof window === "undefined") return;

  function loadScript(src, integrity) {
    return new Promise(function (resolve, reject) {
      var sc = document.createElement("script");
      sc.src = src;
      if (integrity) { sc.integrity = integrity; sc.crossOrigin = "anonymous"; }
      sc.onload = resolve;
      sc.onerror = reject;
      document.head.appendChild(sc);
    });
  }
  function loadCss(href) {
    if (document.querySelector('link[href="' + href + '"]')) return;
    var l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    document.head.appendChild(l);
  }
  var leafletP = null;
  function leaflet() {
    if (!leafletP) {
      loadCss("/vendor/leaflet@1.9.4/leaflet.css");
      leafletP = (root.L ? Promise.resolve() : loadScript("/vendor/leaflet@1.9.4/leaflet.js", "sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH"))
        .then(function () {
          return Promise.all([
            root.MapTiles ? null : loadScript("/assets/map-tiles.js"),
            /* מיקום משוער (אזור, חלקה, רחוב) מסומן כמו בשאר המפות; בלעדיו הפין נראה מדויק */
            root.ApproxLocation ? null : loadScript("/assets/approx-location.js").catch(function () {}),
          ]);
        })
        /* כשל אינו נשמר: לחיצה נוספת על "מפה" מנסה שוב, בלי רענון */
        .catch(function (err) { leafletP = null; throw err; });
    }
    return leafletP;
  }
  function track(action) {
    if (typeof root.shukTrack === "function") root.shukTrack("search_submit", { landing_action: action });
  }
  function shortPrice(p) {
    var v = price(p);
    if (!v) return "";
    if (p.deal_type === "rent") return "₪" + num(v) + " לחודש";
    if (v >= 1000000) return "₪" + (Math.round(v / 100000) / 10) + " מיליון";
    return "₪" + num(v);
  }

  function mount() {
    var box = document.getElementById("siloExplorer");
    var S = root.ShukSilo;
    if (!box || box.getAttribute("data-lx") === "1" || !S) return;
    var page = S.pageOf(location.pathname);
    if (!page || (S.isCommercial && S.isCommercial(page))) return;
    box.setAttribute("data-lx", "1");
    /* ‏textMatches מנרמל את אותו טקסט בכל הקשה. מטמון חסום בגודל, כמו ב-CRM. */
    if (core() && core().enableMemo) core().enableMemo();

    var form = document.getElementById("lxForm");
    var resultsBox = document.getElementById("lxResults");
    var mapBox = document.getElementById("lxMap");
    var countEl = document.getElementById("lxCount");
    var resetBtn = document.getElementById("lxReset");
    var swipeLink = box.querySelector('[data-lx-view="swipe"]');
    var base = baseState(page);
    var state = readQuery(base, new URLSearchParams(location.search), page);
    var rows = null;       // כל המלאי של העיר, אחרי ההורדה
    var shown = FIRST_PAGE;
    var lastList = [];
    var map = null;
    var mapLayer = null;
    var filterTimer = 0;
    /* "לכל הנכסים" של השרת: חוזר כשהסינון חוזר לדף (ניקוי), ולא נמחק לתמיד */
    var moreOrig = el("siloMore") ? el("siloMore").innerHTML : null;

    API.current = function () { return copy(state); };

    /* ‏ShukBot כבוי (או נחסם): אותו כפתור פותח את ההתראה, כמו renderGabrielaCta בדף הבית */
    var gab = el("lxGab");
    var bot = root.ShukBot && root.ShukBot.enabled && root.ShukBot.enabled() ? root.ShukBot : null;
    if (gab && !bot) {
      gab.removeAttribute("data-bot");
      gab.removeAttribute("data-bot-entry");
      gab.setAttribute("data-land-alert", "");
      var gabGo = gab.querySelector("[data-lx-gab-go]");
      if (gabGo) gabGo.textContent = "עדכנו אותי";
      var gabT = gab.querySelector(".lx-gab-t span");
      if (gabT) gabT.textContent = "ספרו לגבריאלה מה אתם מחפשים, והיא תעדכן אתכם";
    } else if (gab) {
      gab.target = "_blank";
      gab.rel = "noopener";
    }

    function el(id) { return document.getElementById(id); }
    function syncForm() {
      var set = function (id, v) {
        var n = el(id);
        var want = v == null ? "" : String(v);
        if (!n || n.value === want) return;
        /* ערך מקישור עמוק שאינו ברשימה (שכונה שלא הייתה ב-24 השורות של השרת) נוסף כאפשרות,
           אחרת הבורר מציג "כל השכונות" בזמן שהסינון מסנן לפיה */
        if (n.tagName === "SELECT" && want && !Array.prototype.some.call(n.options, function (o) { return o.value === want; })) {
          n.insertAdjacentHTML("beforeend", options([[want, want]], want));
        }
        n.value = want;
      };
      set("lxQ", state.q);
      set("lxCity", state.city);
      set("lxHood", state.hood);
      set("lxType", state.ptype);
      set("lxRooms", state.rooms);
      set("lxMinPrice", state.minPrice);
      set("lxMaxPrice", state.maxPrice);
      set("lxMinSize", state.minSize);
      set("lxMaxSize", state.maxSize);
      set("lxSort", state.sort);
      var dealField = form.querySelector("[data-lx-deal-field]");
      if (dealField) dealField.value = state.deal;
      box.querySelectorAll("[data-lx-deal]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-lx-deal") === state.deal));
      });
      box.querySelectorAll("[data-lx-view]").forEach(function (b) {
        if (b.tagName === "BUTTON") b.setAttribute("aria-pressed", String(b.getAttribute("data-lx-view") === state.view));
      });
      form.querySelectorAll('input[name="f"]').forEach(function (c) { c.checked = state.features.indexOf(c.value) >= 0; });
      if (state.features.length || state.minSize || state.maxSize) {
        var more = form.querySelector(".lx-more");
        if (more) more.open = true;
      }
      box.querySelectorAll("[data-lx-unit]").forEach(function (u) { u.textContent = unit(state.deal); });
      if (swipeLink) swipeLink.setAttribute("href", swipeHref(state, page));
      if (resetBtn) resetBtn.hidden = isBase(state, base);
      if (gab && bot) {
        var hello = gabHello(state, page);
        gab.setAttribute("href", bot.link(hello));
      }
    }
    function writeUrl() {
      var qs = writeQuery(state, base);
      try {
        history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
      } catch (e) { /* בלי History API - המצב רק בזיכרון */ }
    }
    function readForm() {
      var v = function (id) { var n = el(id); return n ? n.value : ""; };
      state.q = v("lxQ").trim().slice(0, 80);
      state.city = v("lxCity");
      state.hood = v("lxHood");
      state.ptype = v("lxType");
      var rooms = v("lxRooms");
      /* חזרה לחדרים של הדף מחזירה את ההתאמה המדויקת שלו (‏3 ולא 3.5), כמו בכתובת בלי פרמטר */
      if (rooms !== state.rooms) state.roomsExact = rooms === base.rooms && base.roomsExact;
      state.rooms = rooms;
      state.minPrice = posNum(v("lxMinPrice"));
      state.maxPrice = posNum(v("lxMaxPrice"));
      state.minSize = posNum(v("lxMinSize"));
      state.maxSize = posNum(v("lxMaxSize"));
      state.sort = v("lxSort") || "rec";
      state.features = [];
      form.querySelectorAll('input[name="f"]:checked').forEach(function (c) { state.features.push(c.value); });
    }

    function fillOptions(id, list, want) {
      var sel = el(id);
      if (!sel) return;
      want = want == null ? "" : String(want);
      sel.innerHTML = options(list, want);
      if (!inList(list, want)) {
        sel.insertAdjacentHTML("beforeend", options([[want, want]], want));
      }
      sel.value = want;
    }
    function moreBox() {
      var p = el("siloMore");
      if (!p) {
        p = document.createElement("p");
        p.className = "land-more";
        p.id = "siloMore";
        resultsBox.parentNode.insertBefore(p, resultsBox.nextSibling);
      }
      return p;
    }
    function renderMore(total) {
      var p = moreBox();
      var left = total - shown;
      if (left > 0) {
        p.hidden = false;
        p.innerHTML = '<button type="button" class="land-btn land-btn-primary" data-lx-more>הצגת עוד '
          + (left === 1 ? "נכס אחד" : "<bdi>" + num(Math.min(left, MORE_PAGE)) + "</bdi> נכסים") + "</button>";
      } else if (isBase(state, base) && moreOrig) {
        p.hidden = false;
        p.innerHTML = moreOrig;
      } else {
        p.hidden = true;
        p.innerHTML = "";
      }
    }
    function emptyHtml() {
      return '<div class="land-empty"><p>אין כרגע מודעות שמתאימות לסינון.</p>'
        + '<p class="lx-empty-actions"><button type="button" class="land-btn land-btn-ghost lx-empty-reset" data-lx-reset>ניקוי הסינון</button>'
        + '<button type="button" class="land-btn land-btn-primary" data-land-alert>קבלו התראה</button></p></div>';
    }
    function sameIds(list, grid) {
      var cards = grid ? grid.querySelectorAll("a.land-card") : [];
      if (!grid || cards.length !== Math.min(list.length, shown)) return false;
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].getAttribute("href") !== "/property?id=" + encodeURIComponent(list[i].id)) return false;
      }
      return true;
    }
    function cardsHtml(list, from, to) {
      var html = "";
      for (var i = from; i < Math.min(list.length, to); i++) html += S.card(list[i]);
      return html;
    }
    function paintList(list, keepIfSame) {
      var grid = el("lxGrid");
      if (keepIfSame && sameIds(list, grid)) return;
      if (!list.length) {
        resultsBox.innerHTML = emptyHtml();
        return;
      }
      var html = cardsHtml(list, 0, shown);
      if (grid) grid.innerHTML = html;
      else resultsBox.innerHTML = '<h2>מודעות פעילות</h2><ul class="land-grid" id="lxGrid">' + html + "</ul>";
    }
    function paintMap(list) {
      if (!map || !root.L) return;
      var L = root.L;
      if (mapLayer) mapLayer.remove();
      mapLayer = L.layerGroup().addTo(map);
      var pts = [];
      var missing = 0;
      list.forEach(function (p) {
        var lat = Number(p.lat), lng = Number(p.lng);
        if (!isFinite(lat) || !isFinite(lng) || !lat || !lng) { missing++; return; }
        pts.push([lat, lng]);
        var label = shortPrice(p) || "נכס";
        var A = root.ApproxLocation;
        var approx = !!(A && A.isApprox(p));
        var icon = L.divIcon({ className: "lx-pin" + (approx ? " is-approx" : ""), html: "<span>" + escapeHtml(label) + "</span>", iconSize: null });
        L.marker([lat, lng], { icon: icon, title: approx ? A.label(p) : String(p.title || "נכס"), keyboard: true })
          .bindPopup(function () {
            return (approx ? '<p class="lx-pop-approx">' + A.badgeHtml(p) + "</p>" : "") + '<ul class="land-grid lx-pop">' + S.card(p) + "</ul>";
          }, { maxWidth: 280, minWidth: 220 })
          .addTo(mapLayer);
      });
      var note = el("lxMapNote");
      if (!note) {
        note = document.createElement("p");
        note.id = "lxMapNote";
        note.className = "lx-map-note";
        mapBox.parentNode.insertBefore(note, mapBox.nextSibling);
      }
      note.hidden = state.view !== "map" || !missing;
      note.textContent = missing ? (missing === 1 ? "נכס אחד בלי מיקום אינו על המפה. הוא מופיע בתצוגת הרשימה." : missing + " נכסים בלי מיקום אינם על המפה. הם מופיעים בתצוגת הרשימה.") : "";
      if (pts.length) map.fitBounds(pts, { padding: [36, 36], maxZoom: 15 });
    }
    function openMap() {
      mapBox.hidden = false;
      document.body.classList.add("lx-map-on");
      leaflet().then(function () {
        if (!map) {
          mapBox.innerHTML = "";   // הודעת כשל מניסיון קודם
          var L = root.L;
          map = L.map(mapBox, { scrollWheelZoom: false, zoomControl: true }).setView(root.CityContext ? root.CityContext.center() : [32.6078, 35.2897], 13);
          if (root.MapTiles) root.MapTiles.addTo(map);
        }
        map.invalidateSize();
        paintMap(lastList);
      }).catch(function () {
        /* בלי מפה - הרשימה חוזרת (‏lx-map-on מסתיר אותה) */
        document.body.classList.remove("lx-map-on");
        mapBox.innerHTML = '<p class="lx-map-err">לא הצלחנו לטעון את המפה. הרשימה מוצגת למטה.</p>';
        /* המצב, הכפתורים והכתובת חוזרים לרשימה - אחרת ?view=map נשאר על דף בלי מפה */
        state.view = "list";
        syncForm();
        writeUrl();
      });
    }
    function applyView() {
      var onMap = state.view === "map";
      if (onMap) openMap();
      else {
        mapBox.hidden = true;
        document.body.classList.remove("lx-map-on");
        var note = el("lxMapNote");
        if (note) note.hidden = true;
      }
    }

    function update(opts) {
      var o = opts || {};
      syncForm();
      if (!o.silentUrl) writeUrl();
      /* שינוי לפני שהמלאי ירד (גם בלי מגע בסרגל) - מוריד, ו-load מצייר בסוף */
      if (!rows) { load(); return; }
      var list = results(rows, state, page);
      lastList = list;
      if (!o.keepShown) shown = FIRST_PAGE;
      paintList(list, !!o.hydrate);
      renderMore(list.length);
      if (countEl) countEl.innerHTML = list.length ? countHtml(list.length) : "אין מודעות מתאימות";
      if (state.view === "map") paintMap(list);
    }
    function changed(action) {
      update();
      clearTimeout(filterTimer);
      filterTimer = setTimeout(function () { track(action || "filter"); }, 1500);
    }

    /* ---------- אירועים ---------- */
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      readForm();
      changed("filter");
      var q = el("lxQ");
      if (q && q.blur) q.blur();
    });
    /* השכונות של היישוב שנבחר */
    function refreshHoods() {
      if (!rows) return;
      fillOptions("lxHood", hoodOptions(rows.filter(function (p) { return !state.city || p.city === state.city; })), state.hood);
    }
    form.addEventListener("change", function (e) {
      if (e.target && e.target.id === "lxQ") return;
      if (e.target && e.target.id === "lxCity") {
        el("lxHood").value = "";
        state.city = e.target.value;
        refreshHoods();
      }
      readForm();
      changed(e.target && e.target.id === "lxSort" ? "sort" : "filter");
    });
    var qTimer = 0;
    var qEl = el("lxQ");
    if (qEl) qEl.addEventListener("input", function () {
      clearTimeout(qTimer);
      qTimer = setTimeout(function () { readForm(); changed("search"); }, 250);
    });
    box.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var d = t.closest("[data-lx-deal]");
      if (d) {
        var next = d.getAttribute("data-lx-deal");
        if (next !== state.deal) {
          readForm();
          state.deal = next;
          /* מחיר מכירה אינו תקציב שכירות, ולהפך */
          state.minPrice = null;
          state.maxPrice = null;
          changed("deal");
        }
        return;
      }
      var v = t.closest("[data-lx-view]");
      if (v && v.tagName === "BUTTON") {
        state.view = v.getAttribute("data-lx-view") === "map" ? "map" : "list";
        syncForm();
        writeUrl();
        applyView();
        /* מפה בלי מלאי (ההורדה הראשונה נכשלה, או טרם החלה) - מורידים עכשיו */
        if (state.view === "map" && !rows) load();
        track(state.view === "map" ? "map" : "list");
        return;
      }
      if (v) track("swipe");
    });
    function resetAll() {
      var view = state.view;
      state = copy(base);
      state.view = view;
      update();
      track("reset");
    }
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      if (t.closest("[data-lx-more]")) {
        /* רק הכרטיסים החדשים נוספים לרשימה, בלי לסנן ולצייר מחדש */
        var from = shown;
        shown += MORE_PAGE;
        var grid = el("lxGrid");
        if (grid) grid.insertAdjacentHTML("beforeend", cardsHtml(lastList, from, shown));
        renderMore(lastList.length);
        return;
      }
      if (t.closest("[data-lx-reset]")) { resetAll(); return; }
      var filterToggle = t.closest("[data-lx-filter-toggle]");
      if (filterToggle) {
        var open = box.classList.toggle("is-filters-open");
        filterToggle.setAttribute("aria-expanded", open ? "true" : "false");
        return;
      }
      /* צ'יפ מחיר מהיר: מסנן בדף, במקום לעבור לדף הבית */
      var chip = t.closest("[data-lx-set]");
      if (chip) {
        e.preventDefault();
        var parts = String(chip.getAttribute("data-lx-set")).split("=");
        /* הצ'יפים הם תקציבים של עסקת הדף - גם אם הסרגל הוחלף לעסקה ההפוכה */
        state.deal = base.deal;
        state.minPrice = null;
        state.maxPrice = null;
        if (parts[0] === "maxPrice" || parts[0] === "minPrice") state[parts[0]] = posNum(parts[1]);
        changed("chip");
        box.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      /* «נכסים פעילים» בשער מוביל לרשימה שבדף */
      var all = t.closest("#landSwitchList");
      if (all) {
        e.preventDefault();
        var results = el("lxResults") || box;
        results.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });

    /* ---------- המלאי ---------- */
    function load() {
      if (load.started) return;
      load.started = true;
      var headers = { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY, Accept: "application/json" };
      fetch(SUPABASE_URL + "/rest/v1/properties?" + S.listQuery(page), { headers: headers })
        .then(function (res) { if (!res.ok) throw new Error("status"); return res.json(); })
        .then(function (data) {
          if (!Array.isArray(data)) throw new Error("shape");
          rows = data.map(function (r) {
            if (r && r.images == null) {
              r.images = [r.i0, r.i1, r.i2, r.i3].filter(function (u) { return typeof u === "string"; });
            }
            return r;
          });
          refreshHoods();
          if (el("lxCity")) fillOptions("lxCity", cityOptions(rows), state.city);
          update({ hydrate: isBase(state, base), silentUrl: true });
        })
        .catch(function () {
          load.started = false;
          if (countEl && (!isBase(state, base) || state.view === "map")) countEl.textContent = "לא הצלחנו לטעון את כל הנכסים. נסו לרענן את הדף.";
        });
    }

    syncForm();
    if (state.view === "map") applyView();
    if (!isBase(state, base) || state.view === "map") load();
    else {
      /* ההורדה אחרי שהדף עומד, ולפני כן אם נוגעים בסרגל */
      box.addEventListener("focusin", load, { once: true });
      box.addEventListener("pointerdown", load, { once: true });
      /* ב-idle רק כשהשרת לא כתב את כל המודעות ("הצגת עוד" צריך את השאר).
         אחרת אין סיבה להוריד עד 1,000 שורות לכל ביקור - רק כשנוגעים בסרגל. */
      var grid = el("lxGrid");
      var drawn = grid ? grid.querySelectorAll("a.land-card").length : 0;
      if (Number(box.getAttribute("data-lx-total")) > drawn) {
        var idle = function () {
          if ("requestIdleCallback" in window) window.requestIdleCallback(load, { timeout: 4000 });
          else setTimeout(load, 2000);
        };
        if (document.readyState === "complete") idle();
        else window.addEventListener("load", idle, { once: true });
      }
    }
  }

  /* ‏defer רץ לפני DOMContentLoaded, ו-silo-render.js (‏ShukSilo) נטען אחרי הקובץ הזה */
  if (document.readyState === "complete") mount();
  else document.addEventListener("DOMContentLoaded", mount);
  /* ‏silo.js ממלא את הדף בדפדפן כשאין data-ssr (‏503), ואז הסרגל נולד אחרי הטעינה */
  API.mount = mount;
})(typeof globalThis !== "undefined" ? globalThis : window);
