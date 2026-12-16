/* ============================================================================
   ‏GovMap — טעינה עצלה, מקום אחד לטוקן, ושליפת מיקום ומידע תכנוני

   **הטוקן ציבורי מטבעו.** מפ"י משייכת אותו לדומיין shuknadlan.co.il והוא
   נשלח מהדפדפן בכל קריאה, ולכן אין דרך להסתיר אותו - בדיוק כמו
   ‏sb_publishable_… ב-crm.js. ההגנה היא נעילת הדומיין, לא הסודיות.
   כתוצאה מכך הוא **אינו עובד** מ-localhost או מ-deploy preview.

   קבוע אחד כאן, ולא בכל דף: שני עותקים של ערך הם שני ערכים ביום שמחליפים
   אחד (אותה סיבה כמו escapeHtml ב-esc.js).

   הסקריפט של GovMap נטען **רק בקריאה ל-govmapReady()** ולא בטעינת הדף -
   הוא צד שלישי, וטעינה מוקדמת מוסיפה RTT לכל גולש/ת בשביל פיצ'ר שרובם לא
   יפעילו. אין להוריד אותו ל-assets: מפ"י דורשת לעבוד מול הגרסה החיה.

   ## החוזה של GovmapLookup - אותו חוזה של _shared/geocode/types.ts

     null   = תשובה **סופית**: GovMap ענה, ואין שם מה שביקשנו.
     throw  = תשובה **זמנית**: לא הצלחנו לשאול. לא לסמן כ"לא נמצא".

   ## כל מה שכאן נמדד מול האתר החי ב-24.9.2026 (docs/govmap.md)

   - ‏search עם isAccurate:true החזיר **"כורש 8 עפולה"** לשאלה "חורש 8
     עפולה", ו-isAccurate:false החזיר את **הפרסה 5 בהרצליה** לשאלה על
     עפולה. לכן `lookupAddress` מאמת רחוב, מספר ויישוב בעצמו.
   - ‏getLayerFeaturesByLocation מחזירה שגיאה **בתוך** תשובה תקינה
     (`errors: {LAYER: [...]}`) ומערך ריק לצידה. לכן `errors` נבדק תמיד.
   - ‏getLayerFilterFields מחזירה מערך ולא `{data}` כמו בתיעוד (לא בשימוש כאן:
     השדות קבועים למטה, כדי לא לשלם קריאה נוספת בכל שמירה).

   הכללים המלאים: .claude/skills/govmap/SKILL.md · הרקע: docs/govmap.md
   ============================================================================ */
(function () {
  // ריק = GovMap כבוי. govmapReady() נדחית, והקוראים נופלים להתנהגות הקיימת.
  // הטוקן נעול לדומיין האתר; החלפה (אם מפ"י תנפיק חדש) היא השורה הזו בלבד.
  var GOVMAP_TOKEN = 'a888579d-2bc4-4768-97d5-bd1642e2633b';
  var SRC = 'https://www.govmap.gov.il/govmap/api/govmap.api.js';
  var PROJ4_SRC = 'https://cdn.jsdelivr.net/npm/proj4@2.9.0/dist/proj4.js';

  // **אותה מחרוזת בדיוק** כמו ITM_DEF ב-supabase/functions/_shared/geocode/itm.ts.
  // שני עותקים הם מחיר של דף סטטי בלי מודול משותף; מי שמשנה אחד משנה את
  // השני, אחרת הפין בטופס והפין מהסורק זזים במטרים זה מזה.
  var ITM_DEF = '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=23.772,17.49,17.859,-0.3132,-1.85274,1.67299,-5.4262 +units=m +no_defs +type=crs';

  // שדות מפורשים: בלעדיהם getLayerFeaturesByLocation עונה "No fields specified".
  var LAYER_FIELDS = {
    PARCEL_ALL: ['gush_num', 'gush_suffix', 'parcel', 'legal_area', 'status_text'],
    retzefMigrashim: ['kodyeud', 'migrash', 'tochnit', 'kodishuv', 'taarich', 'kvuz_trg', 'targumyeud'],
    neighborhoods_area: ['fname', 'setl_name', 'nbr_code'],
  };

  /* התוכניות החלות (מפ"י, 12.10.2026; נמדד 22.10.2026 - docs/govmap.md).
     ‏203 = גבול כל תוכנית (קו כחול), 14 = ייעודי הקרקע של מבא"ת לכל תוכנית.
     **השם נשלח כמחרוזת:** ‏`name: 203` כמספר עונה 400 ומפיל את כל הבקשה.
     שאילתה נפרדת מ-LAYER_FIELDS: אלה העשרה, ותקלה בהן אינה מפילה את הגוש,
     החלקה והייעוד. ‏203 אינה מכילה את התוכניות המפורטות הוותיקות - אלה
     מגיעות מ-tochnit של retzefMigrashim או משכבת העירייה. */
  var PLAN_LAYER_FIELDS = {
    '203': ['pl_number', 'pl_name', 'entity_subtype_desc', 'depositing_date', 'pl_date_8',
            'plan_charactor_name', 'pl_url'],
    '14': ['mavat_name', 'mavat_code', 'pl_number'],
  };
  // "ייעוד עפ"י תכנית מאושרת אחרת" ו"גבול הודעה" אינם ייעוד - הם אומרים "לא כאן"
  var MAVAT_NOT_A_DESIGNATION = { 994: 1, 995: 1 };
  var MAVAT_URL_RE = /^https:\/\/mavat\.iplan\.gov\.il\/[A-Za-z0-9\/]+$/;

  var pending = null;
  var projPending = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('failed to load ' + src)); };
      document.head.appendChild(s);
    });
  }

  function govmapReady() {
    if (!GOVMAP_TOKEN) return Promise.reject(new Error('govmap: no token'));
    if (window.govmap) return Promise.resolve(window.govmap);
    if (pending) return pending;
    pending = loadScript(SRC).then(function () {
      if (!window.govmap) throw new Error('govmap: script loaded without govmap global');
      return window.govmap;
    }, function (e) {
      pending = null; // לאפשר ניסיון חוזר אחרי תקלת רשת
      throw e;
    });
    return pending;
  }

  function projReady() {
    if (window.proj4) return Promise.resolve(window.proj4);
    if (projPending) return projPending;
    projPending = loadScript(PROJ4_SRC).then(function () {
      if (!window.proj4) throw new Error('proj4 not available');
      return window.proj4;
    }, function (e) { projPending = null; throw e; });
    return projPending;
  }

  /* ‏[lng, lat] - אותו סדר כמו itmToWgs84 בשרת. */
  function itmToWgs84(proj4, x, y) {
    return proj4(ITM_DEF, 'WGS84', [x, y]);
  }

  /* ‏"POINT (227406.71 724372.49)" -> {x, y}, או null. */
  function parsePoint(wkt) {
    var m = /POINT\s*Z?\s*\(\s*([-\d.]+)\s+([-\d.]+)/i.exec(String(wkt || ''));
    return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  }

  /* ‏"MULTIPOLYGON Z (((x y 0, ...)), ((...)))" -> מערך פוליגונים של טבעות
     של [x, y]. מספיק למה ש-getSearchResultData מחזירה לחלקה. */
  function parseMultiPolygon(wkt) {
    var s = String(wkt || '');
    if (!/^\s*(MULTI)?POLYGON/i.test(s)) return null;
    var polys = [];
    var polyRe = /\(\(([^()]*(?:\)\s*,\s*\([^()]*)*)\)\)/g;
    var pm;
    while ((pm = polyRe.exec(s))) {
      var rings = pm[1].split(/\)\s*,\s*\(/).map(function (ring) {
        return ring.split(',').map(function (pt) {
          var n = pt.trim().split(/\s+/).map(Number);
          return [n[0], n[1]];
        }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
      });
      polys.push(rings);
    }
    return polys.length ? polys : null;
  }

  /* מפתח השוואה למחרוזת "רחוב מספר יישוב".
     מילה-מילה, בכוונה בלי תלות בגבול בין רחוב ליישוב: "הפרסה 5 עפולה"
     ו-"פרסה 5 עפולה" מתכנסים, ו-"חורש" ו-"כורש" לא. ה"א פותחת/סופית ויו"ד
     כפולה הם שלושת הצירים של street_name_key; וי"ו כפולה היא הציר של
     city_name_key. */
  function textKey(s) {
    return String(s == null ? '' : s)
      .replace(/['"`׳״‘’“”]/g, '')
      .replace(/[־\-,]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(רחוב|רח|שדרות|שדרת|שד)\s+/, '')
      .split(' ')
      .map(function (w) {
        return w.replace(/^ה(?=.{2,})/, '').replace(/י{2,}/g, 'י').replace(/ו{2,}/g, 'ו').replace(/ה$/, '');
      })
      .join(' ');
  }

  // הכשלים שמותר לבלוע הם "אין תשובה"; כל השאר זמני.
  function assertSearchShape(r) {
    if (!r || !Array.isArray(r.results)) throw new Error('govmap search: unexpected response');
  }

  function assertNoLayerErrors(r) {
    if (!r || !r.layers) throw new Error('govmap layers: unexpected response');
    var errs = r.errors || {};
    var keys = Object.keys(errs).filter(function (k) { return errs[k] && errs[k].length; });
    if (keys.length) throw new Error('govmap layers: ' + keys.map(function (k) { return k + ': ' + errs[k].join('; '); }).join(' | '));
  }

  /**
   * כתובת -> נקודת בית. `precision: 'rooftop'` רק כשהרחוב, המספר והיישוב
   * זהים למה שביקשנו. תוצאה אחרת נדחית ולא "מתוקנת" - פין ברחוב כורש
   * שנראה מושלם גרוע בהרבה מ"לא נמצא".
   */
  /* שגיאות כתיב שנצפו בפועל במסד (docs/street-registry.md) ושאינן ציר של
     textKey: וי"ו של אם קריאה ושיכול אותיות. רשימה סגורה ולא כלל - כלל
     כללי ("מחק ו' אחרי ש'") היה ממזג שמות אחרים בשקט. */
  var STREET_TYPOS = { 'יהושוע': 'יהושע', 'אושיסקין': 'אוסישקין' };

  /**
   * הצורות שבהן שואלים את GovMap על רחוב, לפי הסדר:
   *   1. השם כפי שהוזן, אחרי תיקון STREET_TYPOS
   *   2. בלי תחילית (שדרות / שד / רחוב / רח / כיכר)
   *   3. המילה האחרונה בלבד - "מנחם אוסישקין" -> "אוסישקין", "יצחק רבין" -> "רבין"
   *      (GovMap רושם לעיתים קרובות את שם המשפחה בלבד)
   * כל צורה עולה קריאת search, ולכן עוצרים בהתאמה הראשונה.
   */
  function streetCandidates(street) {
    var fixed = String(street || '').trim().split(/\s+/)
      .map(function (w) { return STREET_TYPOS[w] || w; }).join(' ');
    var bare = fixed.replace(/^(שדרות|שד'?|רחוב|רח'?|כיכר)\s+/, '').trim();
    var words = bare.split(/\s+/);
    var out = [fixed, bare];
    if (words.length > 1 && words[words.length - 1].length >= 3) out.push(words[words.length - 1]);
    return out.filter(function (v, i) { return v && out.indexOf(v) === i; });
  }

  /* האם "רחוב מספר יישוב" שחזר מ-GovMap הוא מה שביקשנו. שוויון מלא, או
     שאחד הוא סיומת-מילים של השני: "מנחם אוסישקין 5 עפול" מול "אוסישקין 5
     עפול", לשני הכיוונים. המספר והיישוב נמצאים בסוף שתי המחרוזות, ולכן
     סיומת-מילים תמיד כוללת אותם במלואם - "חורש" מול "כורש" עדיין נדחה.

     ‏`want` הוא תמיד השם **המלא** שביקשנו, גם כשהשאילתה נשלחה בצורה
     מקוצרת (המילה האחרונה). השוואה מול הצורה המקוצרת קיבלה כל רחוב שנגמר
     באותה מילה: "קהילת ציון 35" נשאל כ-"ציון 35", ‏"שיבת ציון 35" חזר
     ונקלט - פין במרחק 2,162 מ' (השוואת עפולה, 24.9.2026). */
  function sameAddress(got, want) {
    return got === want
        || got.slice(-(want.length + 1)) === ' ' + want
        || want.slice(-(got.length + 1)) === ' ' + got;
  }

  /**
   * כתובת -> נקודת בית. `precision: 'rooftop'` רק כשהרחוב, המספר והיישוב
   * זהים למה שביקשנו (sameAddress). תוצאה אחרת נדחית ולא "מתוקנת" - פין
   * ברחוב כורש שנראה מושלם גרוע בהרבה מ"לא נמצא".
   */
  function lookupAddress(q) {
    var street = String(q.street || '').trim();
    var num = String(q.houseNumber || '').trim();
    var city = String(q.city || '').trim();
    if (!street || !num || !city) return Promise.resolve(null);
    var candidates = streetCandidates(street);
    var want = textKey(candidates[0] + ' ' + num + ' ' + city);

    function tryAt(i) {
      if (i >= candidates.length) return Promise.resolve(null);
      var v = candidates[i];
      return govmapReady().then(function (gm) {
        return gm.search({ apiKey: GOVMAP_TOKEN, searchText: v + ' ' + num + ' ' + city,
                           isAccurate: true, maxResults: 5, language: 'he' });
      }).then(function (r) {
        assertSearchShape(r);
        for (var j = 0; j < r.results.length; j++) {
          var hit = r.results[j];
          if (hit.type !== 'address') continue;
          // בחלק מהערים `text` באנגלית (HERZELIA) ו-originalText בעברית.
          var got = textKey(hit.originalText || hit.text);
          if (!sameAddress(got, want)) continue;
          var p = parsePoint(hit.centroid);
          if (p) return { x: p.x, y: p.y, precision: 'rooftop', matched: hit.originalText || hit.text };
        }
        return tryAt(i + 1);
      });
    }
    return tryAt(0);
  }

  /** גוש/חלקה -> מרכז החלקה ו-SearchData (לשליפת הגאומטריה). */
  function lookupParcel(gush, helka) {
    var g = String(gush || '').trim(), h = String(helka || '').trim();
    if (!/^\d+$/.test(g) || !/^\d+$/.test(h)) return Promise.resolve(null);
    var want = 'גוש ' + g + ' חלקה ' + h;
    return govmapReady().then(function (gm) {
      return gm.search({ apiKey: GOVMAP_TOKEN, searchText: g + '/' + h, isAccurate: true, maxResults: 3, language: 'he' });
    }).then(function (r) {
      assertSearchShape(r);
      for (var i = 0; i < r.results.length; i++) {
        var hit = r.results[i];
        if (hit.type === 'parcel' && String(hit.text).trim() === want) {
          var p = parsePoint(hit.centroid);
          if (p) return { x: p.x, y: p.y, hit: hit };
        }
      }
      return null;
    });
  }

  function layersAt(point, radius) {
    return govmapReady().then(function (gm) {
      return gm.getLayerFeaturesByLocation({
        geometry: 'POINT(' + point.x + ' ' + point.y + ')',
        radius: radius,
        layers: Object.keys(LAYER_FIELDS).map(function (name) { return { name: name, fields: LAYER_FIELDS[name] }; }),
      }, GOVMAP_TOKEN);
    }).then(function (r) {
      assertNoLayerErrors(r);
      return r.layers;
    });
  }

  function first(arr) { return (arr && arr.length) ? arr[0].attributes || {} : null; }

  /* איזו חלקה מתוך מה שחזר בנקודה. מחזירה { feature } או { count }.
     - רשומה בלי גוש או חלקה אינה חלקה, ורשומות כפולות של אותה חלקה (אותו גוש,
       תת-גוש וחלקה) נספרות כאחת.
     - בלי `want`: רק תוצאה יחידה. שתי חלקות בטווח פירושן שאיננו יודעים איזו.
     - עם `want` (הגוש והחלקה ידועים): בין כמה חלקות נבחרת זו שביקשנו.
     - `strict` (הנקודה עצמה באה מחיפוש הגוש/חלקה): **רק** החלקה שביקשנו. מרכז
       של חלקה גדולה או קעורה יכול ליפול על שכנה, ואז "החלקה היחידה בנקודה"
       היא החלקה הלא נכונה. בנקודת כתובת זה לא חל: שם הכתובת היא האמת, וגוש
       מהעסקה משמש רק להכרעה בין שתיים.
     תת-גוש אינו נבדק מול `want`: הבקשה אינה נושאת אותו. */
  function pickParcel(features, want, strict) {
    var seen = {}, uniq = [], match = null;
    var wg = want ? String(want.gush == null ? '' : want.gush).trim() : '';
    var wh = want ? String(want.helka == null ? '' : want.helka).trim() : '';
    (features || []).forEach(function (f) {
      var a = (f && f.attributes) || {};
      if (a.gush_num == null || a.parcel == null) return;
      var k = a.gush_num + '|' + (a.gush_suffix || 0) + '|' + a.parcel;
      if (seen[k]) return;
      seen[k] = true; uniq.push(f);
      if (!match && wg && wh && String(a.gush_num) === wg && String(a.parcel) === wh) match = f;
    });
    if (strict) return match ? { feature: match } : { count: 0 };
    if (uniq.length === 1) return { feature: uniq[0] };
    return match ? { feature: match } : { count: uniq.length };
  }

  /**
   * מידע תכנוני בנקודה, בצורה של שורת property_planning_info, עם הסיבה כשאין:
   * { planning, reason, offPoint }. ‏reason: 'no_parcel_at_point' (אין חלקה גם
   * ב-10 מטר - כתובת על כביש או בשטח לא מוסדר, או שהחלקה שביקשנו אינה שם) או
   * 'ambiguous_parcel' (שתי חלקות ויותר בטווח, ואין לנו דרך לבחור).
   *
   * ‏offPoint: החלקה שביקשנו (strict) נמצאה רק בטווח, כלומר הנקודה עצמה **אינה
   * בתוכה**. המגרש, הייעוד והתוכניות שבנקודה שייכים אז לשכנה, ולכן הרשומה
   * חוזרת עם פרטי החלקה בלבד - והקורא אינו שואל את plansAt על הנקודה הזו.
   */
  function planningAtWhy(point, want, strict) {
    return layersAt(point, 0).then(function (layers) {
      var got = pickParcel(layers.PARCEL_ALL, want, strict);
      if (got.feature) { layers.PARCEL_ALL = [got.feature]; return { layers: layers }; }
      // נקודת כתובת שנפלה על קו חלקה או על המדרכה.
      return layersAt(point, 10).then(function (l2) {
        var g2 = pickParcel(l2.PARCEL_ALL, want, strict);
        if (!g2.feature) return { layers: null, reason: g2.count > 1 ? 'ambiguous_parcel' : 'no_parcel_at_point' };
        l2.PARCEL_ALL = [g2.feature];
        if (strict) { l2.retzefMigrashim = []; return { layers: l2, offPoint: true }; }
        return { layers: l2 };
      });
    }).then(function (res) {
      return { planning: res.layers ? planningFromLayers(res.layers) : null,
               reason: res.layers ? null : res.reason, offPoint: !!res.offPoint };
    });
  }

  /** החוזה הוותיק: הרשומה, או null כשאין חלקה אחת בנקודה. */
  function planningAt(point) {
    return planningAtWhy(point).then(function (out) { return out.planning; });
  }

  /* הגוש והחלקה שבבקשה, אם יש: להכרעה בין חלקות (pickParcel) */
  function wantOf(q) {
    return q && q.gush && q.helka ? { gush: q.gush, helka: q.helka } : null;
  }

  function planningFromLayers(layers) {
      var parcel = first(layers.PARCEL_ALL);
      var lot = first(layers.retzefMigrashim);
      var nbr = first(layers.neighborhoods_area);
      var plans = [];
      if (lot && lot.tochnit) {
        plans.push({ number: String(lot.tochnit), description: null,
                     date: lot.taarich ? String(lot.taarich).slice(0, 10) : null, area_sqm: null });
      }
      return {
        gush: parcel.gush_num != null ? String(parcel.gush_num) : null,
        helka: parcel.parcel != null ? String(parcel.parcel) : null,
        gush_suffix: parcel.gush_suffix || 0,
        parcel_area_sqm: parcel.legal_area != null ? Number(parcel.legal_area) : null,
        parcel_status: parcel.status_text || null,
        // ‏kvuz_trg הוא הנוסח שעפולה מציגה ("מגורים ב"); targumyeud הוא קבוצת-על.
        land_use_designation: (lot && (lot.kvuz_trg || lot.targumyeud)) || null,
        applicable_plans: plans,
        neighborhood: nbr ? nbr.fname || null : null,
        cbs_settlement_code: lot && lot.kodishuv ? Number(lot.kodishuv) : null,
      };
  }

  /* מפתח השוואה למספר תוכנית: ‏203 כותבת "תמא/ 15/ ד", העירייה "תמא/15/ד". */
  function planKey(n) { return String(n || '').replace(/\s+/g, ''); }

  function dateOnly(v) {
    var s = v == null ? '' : String(v);
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  }

  /* תשובת השכבות 203 ו-14 -> רשימת תוכניות בצורה של govmap_plans. טהורה,
     כדי שתיבדק בלי GovMap (scripts/govmap_plans_test.cjs). */
  function cleanPlanLayers(layers) {
    var byKey = {};
    var out = [];
    ((layers && layers['203']) || []).forEach(function (f) {
      var a = (f && f.attributes) || {};
      var number = String(a.pl_number || '').replace(/\s+/g, ' ').trim();
      if (!number || byKey[planKey(number)]) return;
      var kind = String(a.entity_subtype_desc || '').trim();
      var notice = /סעיף\s*-?\s*77/.test(kind + ' ' + number);
      var chr = String(a.plan_charactor_name || '');
      var approved = dateOnly(a.pl_date_8);
      var p = {
        number: number,
        name: String(a.pl_name || '').trim() || null,
        kind: notice ? 'הודעה על הכנת תוכנית (סעיף 77-78)' : (kind || null),
        // ‏pl_date_8 בהודעה הוא תאריך פרסום ההודעה, לא אישור תוכנית
        stage: notice ? 'notice' : approved ? 'approved' : dateOnly(a.depositing_date) ? 'deposited' : null,
        date: approved || dateOnly(a.depositing_date),
        // ‏"שמכוחה ניתן להוציא היתרים" מול "לא ניתן" - שני הנוסחים כוללים "ניתן"
        permits: /לא ניתן/.test(chr) ? false : /ניתן/.test(chr) ? true : null,
        notice: notice,
        url: MAVAT_URL_RE.test(String(a.pl_url || '')) ? String(a.pl_url) : null,
        designation: null,
      };
      byKey[planKey(number)] = p;
      out.push(p);
    });
    ((layers && layers['14']) || []).forEach(function (f) {
      var a = (f && f.attributes) || {};
      var p = byKey[planKey(a.pl_number)];
      var name = String(a.mavat_name || '').trim();
      if (p && name && !p.designation && !MAVAT_NOT_A_DESIGNATION[Number(a.mavat_code)]) p.designation = name;
    });
    return out;
  }

  /** התוכניות משכבות 203/14 בנקודה (ITM). ‏[] = ענה ואין. ‏throw = לא הצלחנו. */
  function plansAt(point) {
    return govmapReady().then(function (gm) {
      return gm.getLayerFeaturesByLocation({
        geometry: 'POINT(' + point.x + ' ' + point.y + ')',
        radius: 0,
        layers: Object.keys(PLAN_LAYER_FIELDS).map(function (name) { return { name: name, fields: PLAN_LAYER_FIELDS[name] }; }),
      }, GOVMAP_TOKEN);
    }).then(function (r) {
      assertNoLayerErrors(r);
      return cleanPlanLayers(r.layers);
    });
  }

  /** אותו דבר מ-lat/lng - לנכס שכבר יש לו פין (עפולה, וההשלמה לנכסים קיימים). */
  function plansAtLatLng(lat, lng) {
    return itmOf(lat, lng).then(plansAt);
  }

  /** {lat, lng} -> נקודה ב-ITM. הכיוון ההפוך של latLngOf; ‏proj4 מקבל [lng, lat]. */
  function itmOf(lat, lng) {
    return projReady().then(function (proj4) {
      var xy = proj4('WGS84', ITM_DEF, [Number(lng), Number(lat)]);
      return { x: xy[0], y: xy[1] };
    });
  }

  /** נקודה ב-ITM -> {lat, lng}. לשמירה במטמון הכתובות (govmap_address_planning). */
  function latLngOf(point) {
    return projReady().then(function (proj4) {
      var ll = itmToWgs84(proj4, point.x, point.y);
      return { lat: ll[1], lng: ll[0] };
    });
  }

  /** גאומטריית החלקה ב-WGS84 (GeoJSON MultiPolygon), או null. לא זורקת:
      צורת החלקה היא העשרה, ואסור לה להפיל את כל השליפה. */
  function parcelGeometryWgs84(gush, helka) {
    return lookupParcel(gush, helka).then(function (p) {
      if (!p) return null;
      return Promise.all([govmapReady(), projReady()]).then(function (mods) {
        return mods[0].getSearchResultData(p.hit, GOVMAP_TOKEN).then(function (d) {
          var polys = parseMultiPolygon(d && d.geom);
          if (!polys) return null;
          return { type: 'MultiPolygon', coordinates: polys.map(function (rings) {
            return rings.map(function (ring) { return ring.map(function (pt) { return itmToWgs84(mods[1], pt[0], pt[1]); }); });
          }) };
        });
      });
    }).catch(function (e) {
      console.warn('govmap: parcel geometry failed', e);
      return null;
    });
  }

  /**
   * הכול בקריאה אחת, לטופס הנכס: כתובת (ואם לא נמצאה - גוש/חלקה) ->
   * lat/lng + שורת תכנון. מחזירה null כשאין לא כתובת ולא חלקה.
   *
   * ‏`source: 'address'` = הפין הוא נקודת הבית. ‏`'parcel'` = הפין הוא מרכז
   * החלקה, כי הכתובת אינה בשכבת הכתובות של GovMap (כך החורש 8 בעפולה).
   */
  function lookupProperty(q) {
    return lookupAddress(q).then(function (addr) {
      if (addr) return { point: addr, pinSource: 'address' };
      return lookupParcel(q.gush, q.helka).then(function (p) {
        return p ? { point: p, pinSource: 'parcel' } : null;
      });
    }).then(function (found) {
      if (!found) return null;
      return Promise.all([projReady(), planningAtWhy(found.point, wantOf(q), found.pinSource === 'parcel')]).then(function (res) {
        var ll = itmToWgs84(res[0], found.point.x, found.point.y);
        var planning = res[1].planning;
        var out = { lat: ll[1], lng: ll[0], pinSource: found.pinSource, itm: found.point, planning: planning };
        if (!planning || !planning.gush || !planning.helka) return out;
        return parcelGeometryWgs84(planning.gush, planning.helka).then(function (geom) {
          planning.geometry_wgs84 = geom;
          return out;
        });
      });
    });
  }

  /** כתובת -> {lat, lng} בלבד, בלי מידע תכנוני. לפין בשמירת נכס ולחיפוש
      עסקאות לפי כתובת: קריאת search אחת, ו-proj4 שנטען פעם אחת. */
  function addressLatLng(q) {
    return lookupAddress(q).then(function (addr) {
      if (!addr) return null;
      return projReady().then(function (proj4) {
        var ll = itmToWgs84(proj4, addr.x, addr.y);
        return { lat: ll[1], lng: ll[0], matched: addr.matched, precision: addr.precision || null };
      });
    });
  }

  /**
   * גוש/חלקה -> מרכז החלקה ב-{lat, lng}, **רק כשהחלקה קטנה מספיק**.
   *
   * חלקה חקלאית או חלקת משק במושב יכולה להשתרע על מאות מטרים, ומרכז שלה
   * הוא פין שנראה מדויק ואינו כזה - בדיוק מה ש-docs/property-map.md אוסר.
   * לכן: `maxSpanMeters` (ברירת מחדל 250) על הצלע הארוכה של התיבה החוסמת,
   * ב-ITM שבו היחידה היא מטר. חלקה גדולה יותר = `{ tooLarge: true }`,
   * תשובה סופית ולא תקלה.
   */
  function parcelLatLng(gush, helka, maxSpanMeters) {
    var maxSpan = maxSpanMeters || 250;
    return lookupParcel(gush, helka).then(function (p) {
      if (!p) return null;
      return Promise.all([govmapReady(), projReady()]).then(function (mods) {
        return mods[0].getSearchResultData(p.hit, GOVMAP_TOKEN).then(function (d) {
          var polys = parseMultiPolygon(d && d.geom);
          if (!polys) throw new Error('govmap parcel: no geometry');
          var xs = [], ys = [];
          polys.forEach(function (rings) { rings[0].forEach(function (pt) { xs.push(pt[0]); ys.push(pt[1]); }); });
          var span = Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs),
                              Math.max.apply(null, ys) - Math.min.apply(null, ys));
          if (span > maxSpan) return { tooLarge: true, span: span };
          var ll = itmToWgs84(mods[1], p.x, p.y);
          return { lat: ll[1], lng: ll[0], span: span };
        });
      });
    });
  }

  /* ==========================================================================
     שכונות של אזור - ייבוא חד-פעמי לרישום השכונות (docs/regional-pages.md)

     ‏neighborhoods_area אינה ניתנת לשאילתה "כל השכונות של יישוב X" בלי מפה,
     ולכן הסריקה היא **רשת של נקודות** על תיבת השוק: בכל נקודה
     getLayerFeaturesByLocation ברדיוס 2,500 מ', והתוצאות מאוחדות לפי
     (יישוב, שם). הרווח בין הנקודות (3.5 ק"מ) קטן מהקוטר, כך שאין חור
     ביניהן. תיבת חיפה והקריות היא כ-25 נקודות - קריאה אחת לכל אחת.

     הגבול מגיע מ-search על "<שכונה> <יישוב>" עם layers:['neighborhood']
     ו-getSearchResultData - **ורק כשהטקסט שחזר מתאים** לשכונה וליישוב
     (אותו כלל של lookupAddress: תוצאה אחרת נדחית, לא "מתוקנת"). בלי
     התאמה השכונה נכנסת בלי גבול, והמפה מציגה לה עיגול - עדיף על מצולע
     של שכונה אחרת.

     זו פעולה של מנהל/ת, פעם אחת לשוק, והתוצאה נשמרת במסד (סעיף 7 בסקיל:
     לא קוראים ל-GovMap בכל צפייה). הטוקן נעול לדומיין - רץ רק מהאתר החי.
     ========================================================================== */

  /* מפתח ליישוב: "קרית"/"קריית", רווחים ומקפים. אותם צירים של city_name_key. */
  function settlementKey(s) {
    return String(s == null ? '' : s).replace(/['"`׳״]/g, '').replace(/[־\-]/g, ' ')
      .replace(/\s+/g, ' ').trim().replace(/י{2,}/g, 'י').replace(/ו{2,}/g, 'ו');
  }

  /* נקודה ברשת של GovMap -> [lat, lng]. רוב התשובות ב-ITM, אבל identify כבר
     הוכיח ש-3857 מופיע לצידו (SKILL.md, סעיף 2) - ולכן מזהים לפי הטווח:
     ‏ITM הוא מאות אלפים, Web Mercator מיליונים. */
  function toLatLng(proj4, x, y) {
    var ll = Math.abs(x) > 1e6 ? proj4('EPSG:3857', 'WGS84', [x, y]) : itmToWgs84(proj4, x, y);
    return [Math.round(ll[1] * 1e6) / 1e6, Math.round(ll[0] * 1e6) / 1e6];
  }

  /* הטבעת החיצונית הגדולה ביותר, כ-[lat, lng] (הפורמט של neighborhoods.boundary),
     מדוללת לכ-160 נקודות: הגבול מצויר על מפת החיפוש, לא נמדד בה. */
  function outerRingLatLng(proj4, polys) {
    var best = null, bestLen = 0;
    polys.forEach(function (rings) { if (rings[0] && rings[0].length > bestLen) { best = rings[0]; bestLen = rings[0].length; } });
    if (!best || best.length < 3) return null;
    var step = Math.max(1, Math.ceil(best.length / 160));
    var out = [];
    for (var i = 0; i < best.length; i += step) out.push(toLatLng(proj4, best[i][0], best[i][1]));
    return out.length >= 3 ? out : null;
  }

  /* מצולע מכל צורה ש-GovMap עשוי להחזיר: מחרוזת WKT בכל שדה של הישות או
     של attributes, או ‏Esri JSON (`{rings: [...]}`). הצורה המדויקת של
     getLayerFeaturesByLocation ושל getSearchResultData לשכונה לא נמדדה
     (הריצה הראשונה, 25.9.2026, חזרה בלי אף גבול) - ולכן מחפשים, לא מניחים. */
  function findPolys(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var bags = [obj, obj.attributes, obj.data, obj.geometry].filter(function (b) { return b && typeof b === 'object'; });
    for (var i = 0; i < bags.length; i++) {
      var b = bags[i];
      if (Array.isArray(b.rings) && b.rings.length) {
        return [b.rings.map(function (r) { return r.map(function (p) { return [Number(p[0]), Number(p[1])]; }); })];
      }
      for (var k in b) {
        if (typeof b[k] === 'string' && /^\s*(MULTI)?POLYGON/i.test(b[k])) {
          var polys = parseMultiPolygon(b[k]);
          if (polys) return polys;
        }
      }
    }
    return null;
  }

  function ringCenter(ring) {
    var la = 0, ln = 0;
    ring.forEach(function (p) { la += p[0]; ln += p[1]; });
    return [Math.round(la / ring.length * 1e6) / 1e6, Math.round(ln / ring.length * 1e6) / 1e6];
  }

  /* אבחון: התשובות הגולמיות הראשונות, כדי שכשל יהיה לחיצה אחת בתצוגת המנהל/ת
     ולא סשן בקונסול. קטוע - זה לקריאה, לא לשמירה. */
  function sample(v) {
    try { var s = JSON.stringify(v); return s && s.length > 3000 ? s.slice(0, 3000) + '…' : s; }
    catch (e) { return String(v); }
  }

  /* האם בנקודה הזו יש את השכונה הזו? ‏getLayerFeaturesByLocation קטנה על
     המרכז שחזר מהחיפוש - הוכחה שאינה תלויה בנוסח הטקסט של החיפוש, שבו
     היישוב לפעמים חסר ("נווה שאנן" בלבד). */
  function sameHoodAt(gm, pt, name, settlement) {
    return gm.getLayerFeaturesByLocation({
      geometry: 'POINT(' + pt.x + ' ' + pt.y + ')', radius: 30,
      layers: [{ name: 'neighborhoods_area', fields: LAYER_FIELDS.neighborhoods_area }],
    }, GOVMAP_TOKEN).then(function (r) {
      assertNoLayerErrors(r);
      return (r.layers.neighborhoods_area || []).some(function (f) {
        var a = f.attributes || {};
        return textKey(a.fname) === textKey(name) && settlementKey(a.setl_name) === settlementKey(settlement);
      });
    }).catch(function () { return false; });
  }

  /* ניסיון חוזר ל-getSearchResultData. בריצה של 25.9.2026 השרת של GovMap
     החזיר 500 לחלק מהשכונות בלבד (10 מ-144), ובאותה ריצה שכונות סמוכות עברו
     - תקלה זמנית בצד שלהם, לא תשובה על השכונה. שלושה ניסיונות בהשהיה
     עולה; אחריהם - בלי גבול (ולא גבול של מועמד אחר שלא אומת). */
  var RETRY_MS = [700, 2000];
  function withRetry(fn) {
    function attempt(i) {
      return fn().catch(function (e) {
        if (i >= RETRY_MS.length) throw e;
        return new Promise(function (r) { setTimeout(r, RETRY_MS[i]); }).then(function () { return attempt(i + 1); });
      });
    }
    return attempt(0);
  }

  function isHoodHit(h) { return h && h.type === 'neighborhood'; }

  function neighborhoodBoundary(gm, proj4, name, settlement, diag) {
    var wantName = textKey(name), wantSet = settlementKey(settlement);
    var q = { apiKey: GOVMAP_TOKEN, searchText: name + ' ' + settlement, isAccurate: false, maxResults: 5, language: 'he' };
    var withLayer = {}; for (var k in q) withLayer[k] = q[k]; withLayer.layers = ['neighborhood'];

    function ask(p, tag) {
      return withRetry(function () { return gm.search(p); }).then(function (r) {
        if (diag && !diag[tag]) diag[tag] = sample(r);
        assertSearchShape(r);
        return r.results;
      }, function (e) {
        if (diag && !diag[tag]) diag[tag] = 'ERR ' + (e && e.message ? e.message : e);
        return [];
      });
    }

    // עם סינון לשכונות, ואם לא יצא ממנו כלום - בלעדיו. התשובה של GovMap
    // ל-layers לא נמדדה, ואסור שהיא תהיה נקודת כשל יחידה.
    return ask(withLayer, 'searchHood').then(function (res) {
      return res.length ? res : ask(q, 'searchPlain');
    }).then(function (res) {
      // שם **מדויק**, לא "מכיל": בחיפוש "גאולה חיפה" התוצאה הראשונה היא
      // "מעונות גאולה חיפה" - שכונה אחרת, שהכלה הייתה מקבלת (נמדד 26.9.2026).
      // שכונה קודמת לרחוב באותו שם, וכל רישומי השכונה נוסים: לפארק הקישון
      // יש שניים, ולפעמים רק אחד מהם מחזיר מצולע.
      var full = textKey(name + ' ' + settlement);
      var cands = res.filter(function (h) {
        var k = textKey(String(h.originalText || h.text || ''));
        return k === full || k === wantName;
      }).sort(function (a, b) {
        return (a.type === 'neighborhood' ? 0 : 1) - (b.type === 'neighborhood' ? 0 : 1);
      }).slice(0, 4);
      // מועמד שאומת אבל בלי מצולע (500 גם אחרי הניסיונות) - שומרים את המרכז
      // שלו וממשיכים למועמד הבא; אם אף אחד לא נתן מצולע, חוזרים עם המרכז.
      var pointOnly = null;
      return cands.reduce(function (chain, hit) {
        return chain.then(function (got) {
          if (got) return got;
          var txt = String(hit.originalText || hit.text || '');
          var c = parsePoint(hit.centroid);
          // בלי אימות רק שכונה שהיישוב בטקסט שלה. רחוב באותו שם (רחוב ביאליק
          // בטירת כרמל, רחוב גאולה בחיפה) יכול לשבת בשכונה אחרת - מאומת בשכבה.
          var named = isHoodHit(hit) && settlementKey(txt).indexOf(wantSet) !== -1;
          return (named ? Promise.resolve(true) : (c ? sameHoodAt(gm, c, name, settlement) : Promise.resolve(false)))
            .then(function (okHit) {
              if (!okHit) return null;
              return withRetry(function () { return gm.getSearchResultData(hit, GOVMAP_TOKEN); }).then(function (d) {
                if (diag && !diag.resultData) diag.resultData = sample(d);
                return d;
              }, function (e) {
                if (diag && !diag.resultDataError) diag.resultDataError = name + ': ' + (e && e.message ? e.message : e);
                return null;
              }).then(function (d) {
                var polys = findPolys(d) || findPolys(hit);
                var ll = c ? toLatLng(proj4, c.x, c.y) : null;
                var out = { boundary: polys ? outerRingLatLng(proj4, polys) : null, lat: ll ? ll[0] : null, lng: ll ? ll[1] : null };
                if (out.boundary) return out;
                if (!pointOnly && out.lat != null) pointOnly = out;
                return null;
              });
            });
        });
      }, Promise.resolve(null)).then(function (got) { return got || pointOnly; });
    }).catch(function (e) { console.warn('govmap: neighborhood boundary failed', name, e); return null; });
  }

  /**
   * השכונות ביישובים `cities` שבתוך `bbox` ([lat_min, lng_min, lat_max, lng_max]).
   * מחזירה [{settlement, name, code, boundary|null, lat|null, lng|null}], ועל
   * המערך `diag` - התשובות הגולמיות הראשונות, לאבחון כשהגבולות לא חזרו.
   * ‏onProgress(done, total, phase) - לסרגל ההתקדמות. זורקת על תקלת GovMap
   * בסריקה עצמה: רשימה חלקית בשקט היא בדיוק מה שאסור כאן.
   *
   * הגבול, לפי הסדר: המצולע שחזר עם הישות בסריקה עצמה (אם השכבה מחזירה
   * גיאומטריה - בלי קריאה נוספת), ואחרת חיפוש השכונה (neighborhoodBoundary).
   * **כל גבול נבדק מול תיבת השוק** (בשוליים): ציר הפוך או רשת אחרת נותנים
   * מצולע בירדן, ועדיף בלי גבול (SKILL.md, "סדר הצירים").
   */
  function neighborhoodsInArea(bbox, cities, onProgress) {
    // ‏cities: שמות, או { name, as } - כתיב של GovMap (כינוי מ-city_aliases,
    // "זיכרון יעקב") שנשמר אצלנו בשם שלנו ("זכרון יעקב"). זכרון יעקב חזרה
    // עם 0 שכונות בייבוא של 21.11.2026 בעוד שכנותיה חזרו מלאות - כתיב שונה
    // ביישוב הוא ההסבר הראשון לבדוק, לפני "אין בשכבה".
    var want = {};
    (cities || []).forEach(function (c) {
      if (c && typeof c === 'object') want[settlementKey(c.name)] = c.as || c.name;
      else want[settlementKey(c)] = c;
    });
    var tick = typeof onProgress === 'function' ? onProgress : function () {};
    var diag = {};
    var M = 0.05;
    function inArea(ll) {
      return ll && ll[0] >= bbox[0] - M && ll[0] <= bbox[2] + M && ll[1] >= bbox[1] - M && ll[1] <= bbox[3] + M;
    }

    return Promise.all([govmapReady(), projReady()]).then(function (mods) {
      var gm = mods[0], proj4 = mods[1];
      var latStep = 3.5 / 111, midLat = (bbox[0] + bbox[2]) / 2;
      var lngStep = 3.5 / (111 * Math.cos(midLat * Math.PI / 180));
      var points = [];
      for (var la = bbox[0]; la <= bbox[2] + latStep / 2; la += latStep) {
        for (var ln = bbox[1]; ln <= bbox[3] + lngStep / 2; ln += lngStep) points.push([la, ln]);
      }
      var found = {};
      var done = 0;
      /* קיטוע: GovMap מחזירה לכל קריאה לכל היותר ~44 תכונות, ממוינות לפי יישוב
         ושם, בלי לומר שקצצה. נמדד בחדרה (21.11.2026): הסריקה הראשונה החזירה
         בדיוק 44 - אור עקיבא 17, בנימינה 20, חדרה 7 עד האות ב' - ובסריקה עם
         פיצול הקריאה הצפופה ביותר החזירה 43. תל אביב (17.10.2026): 24 עד כ'.
         לכן עיגול שחזר עם DENSE תכונות ומעלה נחשב חשוד ומתחלק לארבעה עיגולים
         (רדיוס 0.75 מהמקורי, במרכזים ±r/2 - מכסים אותו), עד MIN_RADIUS.
         DENSE יושב מתחת לתקרה שנמדדה ומעל לכל עיר אמיתית בעיגול אחד: סף 8
         פיצל 184 עיגולים, הגיע לתקרת הקריאות, ונפל על שגיאת רשת אחת מתוך 800.
         diag.maxFeatures אומר אחרי הריצה מה הקריאה הצפופה ביותר החזירה. */
      var DENSE = 40, MIN_RADIUS = 600, MAX_CALLS = 800;
      var queue = points.map(function (pt) { return { pt: pt, radius: 2500 }; });
      diag.maxFeatures = 0; diag.splits = 0; diag.capped = false;

      function scanOne(job) {
        var xy = proj4('WGS84', ITM_DEF, [job.pt[1], job.pt[0]]);
        // ניסיון חוזר על כשל רשת: בסריקה של מאות קריאות מטלפון, ERR_NETWORK
        // אחד הפיל את כולה (21.11.2026). שגיאה בתוך תשובה תקינה עדיין זורקת.
        return withRetry(function () {
          return gm.getLayerFeaturesByLocation({
            geometry: 'POINT(' + xy[0] + ' ' + xy[1] + ')',
            radius: job.radius,
            layers: [{ name: 'neighborhoods_area', fields: LAYER_FIELDS.neighborhoods_area }],
          }, GOVMAP_TOKEN);
        }).then(function (r) {
          assertNoLayerErrors(r);
          var feats = r.layers.neighborhoods_area || [];
          if (!diag.layerFeature && feats.length) diag.layerFeature = sample(feats[0]);
          if (feats.length > diag.maxFeatures) diag.maxFeatures = feats.length;
          feats.forEach(function (f) {
            var a = f.attributes || {};
            var city = want[settlementKey(a.setl_name)];
            var name = String(a.fname || '').trim();
            if (!city || !name) return;
            var key = settlementKey(city) + '|' + textKey(name);
            if (!found[key]) found[key] = { settlement: city, name: name, code: a.nbr_code != null ? String(a.nbr_code) : null, boundary: null };
            if (!found[key].boundary) {
              var polys = findPolys(f);
              var ring = polys ? outerRingLatLng(proj4, polys) : null;
              if (ring && inArea(ringCenter(ring))) found[key].boundary = ring;
            }
          });
          if (feats.length >= DENSE && job.radius > MIN_RADIUS) {
            if (queue.length + 4 > MAX_CALLS) diag.capped = true;
            else {
              diag.splits++;
              var r2 = job.radius * 0.75, d = job.radius / 2;
              var dLat = d / 111000, dLng = d / (111000 * Math.cos(job.pt[0] * Math.PI / 180));
              [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (sgn) {
                queue.push({ pt: [job.pt[0] + sgn[0] * dLat, job.pt[1] + sgn[1] * dLng], radius: r2 });
              });
            }
          }
          tick(++done, queue.length, 'scan');
        });
      }
      function drain() {
        if (done >= queue.length) return Promise.resolve();
        return scanOne(queue[done]).then(drain);
      }

      return drain().then(function () {
        var list = Object.keys(found).map(function (k) { return found[k]; });
        var n = 0;
        return list.reduce(function (chain, h) {
          return chain.then(function () {
            var got = h.boundary ? Promise.resolve({ boundary: h.boundary }) : neighborhoodBoundary(gm, proj4, h.name, h.settlement, diag);
            return got.then(function (b) {
              var ring = b && b.boundary && inArea(ringCenter(b.boundary)) ? b.boundary : null;
              var ll = b && b.lat != null && inArea([b.lat, b.lng]) ? [b.lat, b.lng] : (ring ? ringCenter(ring) : null);
              h.boundary = ring; h.lat = ll ? ll[0] : null; h.lng = ll ? ll[1] : null;
              tick(++n, list.length, 'boundary');
            });
          });
        }, Promise.resolve()).then(function () { list.diag = diag; return list; });
      });
    });
  }

  /* רשומת מידע תכנוני לכתובת (או לגוש/חלקה כשאין כתובת): גוש, חלקה, ייעוד,
     התוכנית המפורטת, ושכבות 203/14. הצורה של govmap_address_save /
     _govmap_address_store. משותפת להשלמה ב-CRM (‏govmapAddressRecord) ולדף
     הבדיקה (‏assets/plan.js).

     מחזירה { record, reason }. כש-record הוא null, ‏reason אומר **באיזה שלב**:
       no_address        - החיפוש לא החזיר כתובת שתואמת למה שביקשנו
       no_parcel         - הגוש והחלקה שבבקשה לא נמצאו בחיפוש
       no_parcel_at_point - נקודה נמצאה, ואין בה חלקה גם בטווח 10 מ'
       ambiguous_parcel   - נקודת כתובת עם שתי חלקות ויותר בטווח (לא מנחשים)
     עד 18.11.2026 שלושתם היו null אחד, ודף הבדיקה אמר על כולם "GovMap לא מצא
     את הכתובת" - גם כשהכתובת נמצאה. */
  /* גיבוי לחיפוש הגוש/חלקה: מרכז החלקה מהשכבה הפתוחה (‏parcels_open), שהשרת מצרף
     לקישור (‏planning-link, ‏parcel_point). החיפוש של GovMap לא מצא את 16712/155 -
     חלקה רשומה שהכתובת שלה נמצאת (16.12.2026). הנקודה עוברת ב-strict כמו נקודה
     מהחיפוש: רק החלקה שביקשנו מתקבלת, ומרכז שנפל על שכנה נותן offPoint או "לא נמצא".
     מחוץ לתיבת ישראל (צירים הפוכים) - null. */
  function parcelPointItm(p) {
    var lat = p && Number(p.lat), lng = p && Number(p.lng);
    return lat > 29 && lat < 33.5 && lng > 34 && lng < 36 ? itmOf(lat, lng) : Promise.resolve(null);
  }

  function addressRecordWhy(r) {
    var pinSource = 'address', fallback = false;
    var hasAddress = !!(r.street && r.house_number);
    var byAddress = hasAddress
      ? lookupAddress({ street: r.street, houseNumber: r.house_number, city: r.city })
      : Promise.resolve(null);
    return byAddress.then(function (pt) {
      // הכתובת אינה בשכבת הכתובות: הגוש והחלקה שבעסקה עצמה
      if (pt || !(r.gush && r.helka)) return pt;
      pinSource = 'parcel';
      return lookupParcel(r.gush, r.helka).then(function (found) {
        if (found) return found;
        fallback = true;
        return parcelPointItm(r.parcel_point);
      });
    }).then(function (pt) {
      if (!pt) return { record: null, reason: pinSource === 'parcel' ? 'no_parcel' : 'no_address' };
      return planningAtWhy(pt, wantOf(r), pinSource === 'parcel').then(function (at) {
        var planning = at.planning;
        // נקודת הגיבוי שלא נתנה את החלקה: החיפוש הוא שלא מצא, ולא "נמצאה בחיפוש ואינה בנקודה"
        if (!planning) return { record: null, reason: fallback ? 'no_parcel' : at.reason };
        // ארציות, מתאר ו-77-78 הן העשרה: תקלה בהן אינה מפילה את הגוש והייעוד.
        // offPoint: הנקודה על חלקה שכנה, והתוכניות שבה אינן של החלקה שביקשנו.
        return Promise.all([
          at.offPoint ? null : plansAt(pt).catch(function (err) { console.warn('GovMap plans:', err); return null; }),
          latLngOf(pt),
        ]).then(function (res) {
          var out = Object.assign({}, planning, { lat: res[1].lat, lng: res[1].lng, pin_source: pinSource });
          if (res[0]) out.govmap_plans = res[0];
          return { record: out, reason: null };
        });
      });
    });
  }

  /* החוזה הוותיק: הרשומה, או null = לא נמצא. לולאות ההשלמה ב-CRM נשענות עליו. */
  function addressRecord(r) {
    return addressRecordWhy(r).then(function (out) { return out.record; });
  }

  window.GOVMAP_TOKEN = GOVMAP_TOKEN;
  window.govmapReady = govmapReady;
  window.GovmapLookup = {
    projReady: projReady,              // גם ל-area3d.js: הגדרה אחת של ITM_DEF באתר
    itmToWgs84: itmToWgs84,
    lookupAddress: lookupAddress,
    lookupParcel: lookupParcel,
    planningAt: planningAt,
    plansAt: plansAt,
    plansAtLatLng: plansAtLatLng,
    latLngOf: latLngOf,
    lookupProperty: lookupProperty,
    addressRecord: addressRecord,
    addressRecordWhy: addressRecordWhy,
    _pickParcel: pickParcel,           // לבדיקות בלבד
    _cleanPlanLayers: cleanPlanLayers,
    addressLatLng: addressLatLng,
    parcelLatLng: parcelLatLng,
    _textKey: textKey,                 // לבדיקות בלבד
    _streetCandidates: streetCandidates,
    _sameAddress: sameAddress,
    _parseMultiPolygon: parseMultiPolygon,
    neighborhoodsInArea: neighborhoodsInArea,
    _settlementKey: settlementKey,
  };
})();
