/* ============================================================================
   חיפוש במשפט — "אני רוצה [לקנות] [דירה] ב[גבעת המורה] עם [3-4 חדרים] ב[עד 1.6 מ׳]"

   הכרטיס שמחליף את סרגל החיפוש בדף הבית. שלוש שכבות: המשפט (כל ערך בו
   הוא כפתור), הבורר שנפתח מתחתיו (בטלפון - בפאנל התחתון, ליד האגודל),
   והשדה החכם שמפרש טקסט חופשי. ‏docs/sentence-search.md.

   ## שתי שכבות בקובץ אחד

   ‏**Core** — טהור, בלי DOM: המצב, רשימות האפשרויות, ההתאמה, הספירה,
   הפירוש והמיפוי לכתובת. הוא נבדק ב-Node (‏scripts/sentence_search_test.cjs),
   ולכן אין בו גישה ל-window או ל-document.
   ‏**mount()** — הממשק: מצייר, מאזין למקלדת ולעכבר, ומודיע לדף על כל שינוי.
   הוא אינו יודע דבר על המפה, על Supabase או על מדפי הנכסים; את כל אלה
   הדף (‏assets/home.js) מחבר דרך onChange/onSubmit.

   ## הספירה נעשית בדפדפן, על המלאי שכבר נטען

   המפה ממילא טוענת את כל הנכסים הפעילים בשוק (‏loadProperties, עד 300),
   ולכן כל מונה בבורר הוא ‎filter().length‎ על אותה רשימה - בלי שאילתה נוספת,
   בלי debounce ובלי מטמון, ומה שהמונה אומר הוא בדיוק מה שהמפה תציג: אותה
   פונקציה (‏matches) מזינה את שניהם. מעבר ל-~2,000 נכסים בשוק אחד זה
   צריך endpoint של facets במסד - ראו התיעוד.
   ============================================================================ */
(function (root) {
  'use strict';

  /* הכללים המשותפים לכל מנגנוני החיפוש - נרמול, מאפיינים, עסקה מתוך תקציב
     (‏assets/search-core.js, נטען לפני הקובץ הזה; ‏docs/search-core.md). */
  var SC = (typeof require === 'function' ? require('./search-core.js') : null) || root.SearchCore;
  if (!SC) throw new Error('search-core.js לא נטען לפני sentence-search.js');

  /* ---------- סוגי הנכס ----------
     כל סוג הוא קבוצה של ערכי property_type מהמסד (אותן מחרוזות שב-
     RESIDENTIAL_PTYPES / COMMERCIAL_PTYPES ב-home.js). ‏url הוא הערך
     הקנוני שנכתב ל-‎?ptype=‎ - אותו ערך שעמודי החיפוש הפופולרי כבר
     משתמשים בו (‏netlify/edge-functions/search-pages.ts), ולכן
     ‎?deal=sale&ptype=דירת גן‎ ממשיך לנחות על אותו חיפוש.
     ‏noRooms: סוגים שאין להם "חדרים" - שם החלק "עם N חדרים" יורד מהמשפט.
     ‏ptypes - מהליבה (‏SC.PROPERTY_TYPES), כדי שהבוטים יחפשו באותן קבוצות. */
  var PT = SC.PROPERTY_TYPES;
  /* ‏C3 (תומר 22:12): משקים ונחלות - קטגוריה משלה באתר (‏assets/filter-config.js). בליבה ובבוטים
     הם עדיין "בית"; farm הוא סוג נפרד, ועם ‏ctx.farmSplit (דף הבית עם הדגל) "בית פרטי" בלעדיהם */
  var FC = root.FilterConfig || (typeof require === 'function' ? require('./filter-config.js') : null);
  var FARM_PTYPES = FC ? FC.FARM_PTYPES : ['משק חקלאי/נחלה', 'משק עזר'];
  var TYPES = [
    { key: 'any', label: 'נכס' },
    { key: 'apt', label: 'דירה', ptypes: PT.apt, residential: true },
    { key: 'garden', label: 'דירת גן', ptypes: PT.garden, url: 'דירת גן', residential: true },
    { key: 'penthouse', label: 'פנטהאוז', ptypes: PT.penthouse, url: 'גג/פנטהאוז', residential: true },
    { key: 'house', label: 'בית פרטי', ptypes: PT.house, url: "בית פרטי/קוטג'", residential: true },
    { key: 'farm', label: 'משק/נחלה', optionLabel: 'משקים ונחלות', ptypes: FARM_PTYPES, url: 'משק חקלאי/נחלה', residential: true },
    { key: 'land', label: 'מגרש', ptypes: PT.land, noRooms: true },
    { key: 'shop', label: 'חנות', ptypes: PT.shop, url: 'חנויות/שטח מסחרי', commercial: true, noRooms: true },
    { key: 'office', label: 'משרד', ptypes: PT.office, url: 'משרדים', commercial: true, noRooms: true },
    /* שלושת הבאים נוספו אחרי שבמלאי היו מבני תעשייה ומגרשים מסחריים, ובחירת
       "מסחרי" בפאנל שמתחת לשורת החיפוש הציעה רק חנות ומשרד. ‏"מגרשים" (רבים)
       הוא הערך המסחרי במסד ו"מגרש" (יחיד) הוא המגורים - לכן comm_land לוקח
       רק את הראשון, ו-land שלמעלה נשאר לשניהם. */
    { key: 'industry', label: 'מבנה תעשייה', ptypes: PT.industry, url: 'מבני תעשייה', commercial: true, noRooms: true },
    { key: 'comm_land', label: 'מגרש מסחרי', ptypes: PT.comm_land, url: 'מגרשים', commercial: true, noRooms: true },
    { key: 'warehouse', label: 'מחסן', ptypes: PT.warehouse, url: 'מחסנים', commercial: true, noRooms: true },
    /* ‏6.11.2026: מרלו״ג - סוג משלו במסד, והקבוצה כוללת גם מחסנים ומבני תעשייה
       (הליבה, PROPERTY_TYPES.logistics). ‏url הוא הערך במסד, כמו בשאר */
    { key: 'logistics', label: 'מרלו״ג', optionLabel: 'מרלו״ג / מרכז לוגיסטי', ptypes: PT.logistics, url: 'מרלו״ג/מרכז לוגיסטי', commercial: true, noRooms: true },
    { key: 'commercial', label: 'נכס מסחרי', commercial: true, noRooms: true },
    /* ‏"דירות" בשורת סוג הנכס מעל התוצאות (‏KIND_CHIPS ב-home.js): כל דירה -
       רגילה, גן וגג. ‏chipOnly: לא מוצע בבורר של המשפט, שם "דירה", "דירת גן"
       ו"פנטהאוז" כבר עומדים בנפרד. בלי ‏url, ולכן נכתב ‎?type=flats‎. */
    { key: 'flats', label: 'דירה', optionLabel: 'כל סוגי הדירות', ptypes: PT.apt.concat(PT.garden, PT.penthouse), residential: true, chipOnly: true },
  ];
  var TYPED_FLAT = 'flats';   // הסוג ש"דירה" בהקלדה (ו"4 חדרים" בלי סוג) נהפכת אליו
  var TYPE_BY_KEY = {};
  TYPES.forEach(function (t) { TYPE_BY_KEY[t.key] = t; });
  /* חדרים הם של מגורים. משרד עם "3" (המלאכה 21) אינו דירת 3 חדרים, וגם
     חנות, מחסן ומגרש מסחרי אינם. הקטגוריה במסד היא המקור; סוג המסחרי
     נשאר גם כשהקטגוריה חסרה. */
  var COMMERCIAL_PTYPES = {};
  TYPES.forEach(function (t) {
    if (!t.commercial || !t.ptypes) return;
    t.ptypes.forEach(function (name) { COMMERCIAL_PTYPES[name] = true; });
  });

  /* ‏?ptype=‏ שאינו אחת הקבוצות (‏"דופלקס", "מחסנים") נשמר כסוג "גולמי": הוא
     מוצג במשפט כמו שהוא ומסנן בשוויון, כמו שעשה החיפוש הקודם. */
  function typeDef(key) {
    if (TYPE_BY_KEY[key]) return TYPE_BY_KEY[key];
    if (typeof key === 'string' && key.indexOf('raw:') === 0) {
      var v = key.slice(4);
      return { key: key, label: v, ptypes: SC.typePtypes(key), url: v, raw: true };
    }
    return TYPE_BY_KEY.any;
  }

  /* ---------- חדרים ----------
     טווח סגור [מ, עד]. חצאים נכללים בכוונה: "3-4 חדרים" הוא [3, 4.5], אחרת
     דירת 4.5 חדרים לא הייתה נופלת באף מדרגה חוץ מ"כל גודל". 99 = "ומעלה". */
  var ROOM_BUCKETS = [[2, 2.5], [3, 4.5], [4, 5.5], [5, 99]];
  var ROOMS_OPEN = 99;

  function roomsInLabel(list) {
    var parts = list.slice().sort(function (a, b) { return a - b; }).map(function (n) { return n >= 6 ? '6+' : String(n); });
    return (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' או ' + parts[parts.length - 1] : parts[0]) + ' חדרים';
  }
  function roomsMatchIn(r, list) {
    return list.some(function (n) { return n >= 6 ? r >= 6 : (r >= n && r <= n + 0.5); });
  }

  function roomsLabel(r) {
    if (!r) return 'כל גודל';
    var lo = r[0], hi = r[1];
    if (hi >= ROOMS_OPEN) return lo + '+ חדרים';
    var top = Math.floor(hi);
    if (top <= lo) return lo + ' חדרים';
    return lo + '-' + top + ' חדרים';
  }

  /* ---------- תקציב ----------
     הסולם תלוי בעסקה, ובשכירות גם בסוג: שכר דירה למשרד בעפולה נע בין 2,000
     ל-70,000, וסולם של דירות (עד 7,000) היה משאיר את רובם תחת "כל תקציב". */
  function priceScale(deal, typeKey) {
    if (deal === 'rent') {
      return typeDef(typeKey).commercial ? [5000, 10000, 20000, null] : [4000, 5500, 7000, null];
    }
    return [1200000, 1600000, 2000000, 2800000, null];
  }

  function trimNum(n) { return String(Math.round(n * 100) / 100); }

  function priceLabel(v, deal) {
    if (v === null || v === undefined) return 'כל תקציב';
    if (deal === 'rent' || v < 100000) return 'עד ₪' + Number(v).toLocaleString('en-US');
    if (v >= 1000000) return 'עד ' + trimNum(v / 1000000) + ' מ׳';
    return 'עד ' + trimNum(v / 1000) + ' אלף';
  }

  function defaultState() {
    /* ‏deal: null - לפני שנבחר משהו, המשפט אינו מסנן כלום: המפה והכפתור
       מציגים את כל הנכסים, כמו לפני החיפוש במשפט. "לקנות" כברירת מחדל
       היה מציג "הצג 36 נכסים" לגולש/ת שעוד לא ביקש/ה דבר. */
    /* ‏R5-4: בחירה מרובה - roomsIn ‏([3,5,6]; ‏N = ‏N ו-N.5, ‏6 = ‏6+), ‏types (מפתחות סוג),
       ‏hoods (מפתחות hood:). כשהם קיימים rooms / type / area הם "הכל". OR בתוך שדה, AND בין שדות. */
    return { deal: null, type: 'any', area: 'all', rooms: null, priceMax: null, priceMin: null, ai: false, city: null,
      roomsIn: null, types: null, hoods: null };
  }

  /* ---------- נרמול עברית ----------
     אותו נרמול לשמות האזורים ולטקסט החופשי: בלי גרשיים ומרכאות, מקף הוא
     רווח, ו"עילית" היא "עלית" - כך כתוב במסד ("עפולה עלית"), ואילו גולשים
     כותבים בשתי הצורות. */
  function norm(s) { return SC.norm(s); }

  /* ---------- אזורים ----------
     נגזרים מהנכסים עצמם ולא מרשימה קבועה: מוצג רק מה שיש בו לפחות נכס אחד.
     שכונות לפי ‎neighborhood_id‎, ויישובים לפי ‎city‎ - חוץ מהיישוב העיקרי
     של השוק, שהוא ממילא "כל ‎<השוק>‎" ("עפולה" לבד = כל עפולה).

     **איך שם שהוקלד הופך לשכונה, ואיזו שכונה של נכס - בליבה המשותפת**
     (‏SearchCore.findAreas / propertyAreas, ‏docs/search-core.md): אותו מפתח
     השוואה ("סי 1" = C1), הכינויים מ-`neighborhood_aliases` (‏aliases =
     ‎[{ neighborhood_id, alias }]‎ מהדף; עד 21.10.2026 היו כאן כינויים משלו
     בקוד, והבוט הכיר אחרים), ו-`sales_area` רק לנכס בלי שכונה. השכונות של
     כל נכס נשמרות ב-`p._areas`, כי המונים מריצים את matches אלפי פעמים. */
  function groupAliasesByCity(groups) {
    var byCity = {};
    (groups || []).forEach(function (g) {
      if (!g) return;
      var als = [];
      (g.aliases || []).concat(g.name ? [g.name] : []).forEach(function (al) {
        if (al && als.indexOf(al) < 0) als.push(al);
      });
      (g.member_names || []).forEach(function (name) {
        // ‏"רם-און" ביישובים, "רם און" בנכס: מקף הוא רווח (‏cityKey), כמו city_name_key במסד
        var ck = cityKey(name);
        if (!ck) return;
        var cur = byCity[ck] || (byCity[ck] = []);
        als.forEach(function (al) { if (cur.indexOf(al) < 0) cur.push(al); });
      });
    });
    return byCity;
  }
  function cityKey(name) { return SC.areaKey(name); }
  function pushAlias(index, target, al) {
    var k = SC.areaKey(al);
    if (k.length < 2) return;
    index.push({ key: k, target: target, name: false, text: al, words: k.split(' ') });
  }

  /* ‏rows - ‏[{ city, alias }] מ-city_aliases_public ← { מפתח העיר: [כינויים] } */
  function cityAliasMap(rows) {
    var by = {};
    (rows || []).forEach(function (r) {
      if (!r || !r.city || !r.alias) return;
      var k = cityKey(r.city);
      (by[k] = by[k] || []).push(r.alias);
    });
    return by;
  }

  /* ‏cityAliases - כינויי הערים מהמסד ("מבואות גלבוע" ← מבואות הגלבוע), ל-city:
     של עיר שיש לה נכסים בשוק. **כביטוי שלם בלבד** (‏pushAlias אחרי areaIndex):
     בתוך האינדקס כל מילה של כינוי הייתה נעשית מילה מזהה, ו"דירה קרובה לפארק"
     הייתה מצטמצמת למבואות הגלבוע בגלל "פארק תעשיות מבואות גלבוע". */
  function deriveAreas(props, aliases, groups, cityAliases) {
    var hoods = {}, cities = {};
    (props || []).forEach(function (p) {
      if (p._away) return;   // נכס משוק אחר אינו אזור של השוק הזה (findPlace)
      if (p.neighborhood_id && p.neighborhood_name) {
        var h = hoods[p.neighborhood_id] || (hoods[p.neighborhood_id] = { key: 'hood:' + p.neighborhood_id, label: p.neighborhood_name, count: 0 });
        h.count++;
      }
      if (p.city) cities[p.city] = (cities[p.city] || 0) + 1;
    });
    var cityNames = Object.keys(cities).sort(function (a, b) { return cities[b] - cities[a]; });
    var mainCity = cityNames[0] || '';
    var byHood = {};
    (aliases || []).forEach(function (a) {
      if (a && a.alias && a.neighborhood_id) (byHood[a.neighborhood_id] = byHood[a.neighborhood_id] || []).push(a.alias);
    });
    var aliasByCity = groupAliasesByCity(groups);
    var ownAliases = cityAliasMap(cityAliases);
    var list = Object.keys(hoods).map(function (k) { return hoods[k]; });
    list.forEach(function (a) { a.aliases = byHood[a.key.slice(5)] || []; });
    cityNames.slice(1).forEach(function (c) {
      list.push({ key: 'city:' + c, label: c, count: cities[c], aliases: aliasByCity[cityKey(c)] || [] });
    });
    // stop: "בעפולה" הוא כל השוק ולא עפולה עלית (מילה מזהה, SearchCore.areaIndex)
    var index = SC.areaIndex(list.map(function (a) { return { target: a.key, label: a.label, aliases: a.aliases }; }), { stop: [mainCity] });
    // היישוב העיקרי אינו city: (השם שלו הוא "כל השוק"). אם הוא חבר בקבוצה,
    // הכינויים של הקבוצה עדיין מגיעים אליו, בלי שהשם עצמו יגנוב את "כל השוק".
    var mainAliases = mainCity ? aliasByCity[cityKey(mainCity)] : null;
    if (mainAliases && mainAliases.length &&
        !list.some(function (a) { return a.key === 'city:' + mainCity; })) {
      mainAliases.forEach(function (al) { pushAlias(index, 'city:' + mainCity, al); });
    }
    cityNames.forEach(function (c) {
      (ownAliases[cityKey(c)] || []).forEach(function (al) { pushAlias(index, 'city:' + c, al); });
    });
    // נכס בלי שכונה: ‏sales_area דרך אותו מפענח - ונספר באזור שזוהה
    (props || []).forEach(function (p) {
      p._areas = SC.propertyAreas(p, index, hoodKey);
      if (!p._away && !p.neighborhood_id && p._areas.length === 1 && hoods[p._areas[0].slice(5)]) hoods[p._areas[0].slice(5)].count++;
    });
    list.sort(function (a, b) {
      var ah = a.key.indexOf('hood:') === 0, bh = b.key.indexOf('hood:') === 0;
      if (ah !== bh) return ah ? -1 : 1;
      return ah ? (b.count - a.count || a.label.localeCompare(b.label, 'he')) : 0;
    });
    list.mainCity = mainCity;
    list.index = index;
    return list;
  }
  function hoodKey(id) { return 'hood:' + id; }

  function hasWord(t, name) { return SC.hasWord(t, name); }

  /* אזור אחד מהרשימה, או - לכינוי שמכסה כמה שכונות ("הדר") - ‎text:‎ שמתפענח
     שוב ב-matches לאותן שכונות. */
  function findArea(text, areas) {
    var hit = SC.findAreas(text, areas && areas.index);
    if (!hit) return null;
    if (hit.targets.length === 1) return (areas || []).filter(function (a) { return a.key === hit.targets[0]; })[0] || null;
    return { key: 'text:' + hit.text, label: hit.text };
  }

  function areaLabel(key, areas, ctx) {
    if (!key || key === 'all') return 'כל ' + ((ctx && ctx.marketLabel) || 'האזור');
    if (key === 'near') return 'לידי';
    if (key === 'drawn') return 'האזור שסימנתי';
    if (key.indexOf('text:') === 0) return key.slice(5);
    var a = (areas || []).filter(function (x) { return x.key === key; })[0];
    if (a) return a.label;
    return key.replace(/^(hood|city):/, '');
  }

  /* המילית שלפני האזור. "לידי" עומד בלי "ב", ו"האזור שסימנתי" נבלע בה. */
  function areaPrefix(key) {
    if (key === 'near') return '';
    return 'ב';
  }

  var NEAR_KM = 2.5;
  function distanceKm(a, b) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* ---------- ההתאמה ----------
     פונקציה אחת לכל מה שמוצג: המפה, השורות, המונה בכפתור, המונים בבורר
     והמקרא. ‏skip מדלג על slot אחד - לחישוב "כמה יהיו אם אשנה רק אותו". */
  /* ‏חיפוש קולי: מחברים קטעי תמלול. ‏Chrome באנדרואיד מחזיר כל קטע כמשפט המצטבר עד אליו
     ("מחפש", "מחפש דירת", "מחפש דירת ארבעה"), ושרשור תמים יצר "מחפשמחפש דירתמחפש..."
     (דיווח של תומר, 29.10). קטע שמתחיל במה שכבר נצבר מחליף אותו; קטע שכבר כלול בו נזרק */
  function joinSpeech(parts) {
    var acc = '';
    (parts || []).forEach(function (raw) {
      var seg = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!seg) return;
      if (!acc || seg.indexOf(acc) === 0) acc = seg;
      else if (acc.indexOf(seg) < 0) acc = acc + ' ' + seg;
    });
    return acc;
  }

  function matches(p, st, ctx, skip) {
    ctx = ctx || {};
    /* נכס משוק אחר (‏_away, נטען כשהגולש/ת כתב/ה עיר משם) עונה רק לחיפוש
       של העיר שלו - לא ל"כל <השוק>", לא לשכונה ולא למונים של שאר האזורים. */
    if (p._away && (skip === 'area' || !st.area || st.area.indexOf('text:') !== 0 ||
        norm(p.city).indexOf(norm(st.area.slice(5))) < 0)) return false;   // גם לא לחיפוש רחוב אחרי
    if (skip !== 'deal' && st.deal && p.deal_type !== st.deal) return false;

    if (skip !== 'type' && st.types && st.types.length) {
      if (!st.types.some(function (k) { return typeMatches(p, k, ctx); })) return false;
    } else if (skip !== 'type' && st.type && st.type !== 'any' && !typeMatches(p, st.type, ctx)) return false;
    /* ‏C4 (תומר 22:13, ‏ctx.saleResidential - דף הבית עם הדגל): "למכירה" ו"להשכרה" בלי סוג הם
       מגורים בלבד (כולל משקים ונחלות); המסחרי - רק בלשונית "מסחרי". גם המונים והשכונות */
    else if (skip !== 'type' && ctx.saleResidential && st.deal && (!st.type || st.type === 'any') &&
      (p.category === 'commercial' || COMMERCIAL_PTYPES[p.property_type])) return false;

    if (skip !== 'area' && st.hoods && st.hoods.length) {
      var mineH = p._areas || (p.neighborhood_id ? [hoodKey(p.neighborhood_id)] : []);
      if (!st.hoods.some(function (h) { return mineH.indexOf(h) >= 0; })) return false;
    }

    if (skip !== 'area' && !(st.hoods && st.hoods.length) && st.area && st.area !== 'all') {
      var a = st.area;
      // ‏p._areas - מ-deriveAreas (‏SearchCore.propertyAreas); בלעדיו, השכונה עצמה
      var mine = p._areas || (p.neighborhood_id ? [hoodKey(p.neighborhood_id)] : []);
      if (a.indexOf('hood:') === 0) { if (mine.indexOf(a) < 0) return false; }
      else if (a.indexOf('city:') === 0) { if (p.city !== a.slice(5)) return false; }
      else if (a.indexOf('text:') === 0) {
        var q = norm(a.slice(5));
        // כינוי של כמה שכונות ("הדר") - השכונות שלו; אחרת רחוב, כותרת או עיר
        var named = ctx.areaIndex ? SC.findAreas(q, ctx.areaIndex) : null;
        if (named) {
          var areaHit = named.targets.some(function (x) {
            if (String(x).indexOf('city:') === 0) return p.city === String(x).slice(5);
            return mine.indexOf(x) >= 0;
          });
          if (!areaHit) return false;
        }
        else if (!SC.textMatches(p, q)) return false;
      }
      else if (a === 'near') {
        if (!ctx.near || !p.lat || !p.lng) return false;
        if (distanceKm(ctx.near, { lat: +p.lat, lng: +p.lng }) > NEAR_KM) return false;
      }
      else if (a === 'drawn') {
        if (ctx.inDrawn && !ctx.inDrawn(p)) return false;
      }
    }

    /* ‏city= בכתובת, לא דרך q: היישוב העיקרי ב-q הוא "כל השוק" (resolveArea),
       ולכן "עפולה" לבדה החזירה גם את מגדל העמק ונוף הגליל. */
    if (st.city && norm(p.city) !== norm(st.city)) return false;

    if (skip !== 'rooms' && st.rooms && !typeDef(st.type).noRooms) {
      /* חדרים בלי סוג מסחרי מפורש הם מגורים: משרד, חנות ושאר המסחרי יוצאים,
         ודירת גן, בית ופנטהאוז עם אותו מספר חדרים נשארים. */
      var picked = typeDef(st.type);
      if (!picked.commercial && (p.category === 'commercial' || COMMERCIAL_PTYPES[p.property_type])) return false;
      var r = Number(p.rooms);
      if (p.rooms === null || p.rooms === undefined || !isFinite(r)) return false;
      if (r < st.rooms[0] || r > st.rooms[1]) return false;
    }
    if (skip !== 'rooms' && st.roomsIn && st.roomsIn.length && !typeDef(st.type).noRooms) {
      var pickedIn = typeDef(st.type);
      if (!pickedIn.commercial && (p.category === 'commercial' || COMMERCIAL_PTYPES[p.property_type])) return false;
      var ri = Number(p.rooms);
      if (p.rooms === null || p.rooms === undefined || !isFinite(ri) || !roomsMatchIn(ri, st.roomsIn)) return false;
    }

    if (skip !== 'price') {
      // מחיר למ״ר - כפול השטח (‏SC.comparablePrice, docs/price-unit.md)
      var price = SC.comparablePrice(p);
      var priced = price !== null && isFinite(price);
      if (st.priceMax !== null && st.priceMax !== undefined && (!priced || price > st.priceMax)) return false;
      if (st.priceMin && (!priced || price < st.priceMin)) return false;
    }

    if (st.ai && ctx.aiIds && !ctx.aiIds.has(p.id)) return false;
    /* הסינון המתקדם (קומה, מ״ר, מאפיינים…) מגיע מהדף כפרדיקט: הוא חל על
       כל מונה בדיוק כמו ה-slots, ולכן המספרים נשארים נכונים גם איתו. */
    if (skip !== 'extra' && ctx.extra && !ctx.extra(p)) return false;
    return true;
  }

  function typeMatches(p, key, ctx) {
    var t = typeDef(key);
    if (key === 'house' && ctx && ctx.farmSplit && FARM_PTYPES.indexOf(p.property_type) >= 0) return false;
    /* ‏F2: עם saleResidential סוג שאינו מסחרי אינו כולל נכס מסחרי - "מגרשים" במכירה הם המגרשים
       למגורים בלבד (‏"מגרשים · 4", כמו בחלון ובהחלקה), ושני המגרשים המסחריים רק תחת מסחרי */
    if (ctx && ctx.saleResidential && !t.commercial && p.category === 'commercial') return false;
    if (t.commercial && p.category !== 'commercial') return false;
    if (t.residential && p.category === 'commercial') return false;
    /* ‏"דירה עם גינה" היא גם דירה רגילה שיש לה גינה (‏has_own_garden: שטח גינה בקומה נמוכה או גינה
       בתיאור, 27.11.2026 - דירות בקומה 2 עם גינה צמודה). רק דירות, לא בתים. הדגל נטען בנפרד
       (‏loadGardenIds ב-home.js) ובלעדיו הסוג הוא דירת גן בלבד. */
    if (key === 'garden' && p.has_own_garden && SC.typePtypes('apt').indexOf(p.property_type) >= 0) return true;
    if (t.ptypes && t.ptypes.indexOf(p.property_type) < 0) return false;
    return true;
  }

  function filter(props, st, ctx, skip) {
    return (props || []).filter(function (p) { return matches(p, st, ctx, skip); });
  }

  function assign(a, b) {
    var o = {};
    Object.keys(a).forEach(function (k) { o[k] = a[k]; });
    Object.keys(b || {}).forEach(function (k) { o[k] = b[k]; });
    return o;
  }

  /* שינוי אחד במצב, עם התוצאות הנגררות שלו - במקום אחד, כדי שהבורר,
     הפירוש, המקרא והכתובת לא יוכלו להיפרד:
       - עסקה שהתחלפה → התקציב מתאפס (‏₪5,500 אינו מחיר של דירה למכירה).
       - סוג שאין לו חדרים → החדרים יורדים. */
  function applyPatch(st, patch) {
    var next = assign(st, patch);
    if ('deal' in patch && patch.deal !== st.deal && !('priceMax' in patch)) next.priceMax = null;
    // בחירה אחת מחליפה את המרובה, ולהפך
    if ('rooms' in patch && patch.rooms) next.roomsIn = null;
    if ('roomsIn' in patch && patch.roomsIn && patch.roomsIn.length) next.rooms = null;
    if ('roomsIn' in patch && patch.roomsIn && !patch.roomsIn.length) next.roomsIn = null;
    if ('type' in patch && !('types' in patch)) next.types = null;
    if ('types' in patch && patch.types && patch.types.length > 1) next.type = typeDef(patch.types[0]).commercial ? 'commercial' : 'any';
    if ('types' in patch && patch.types && patch.types.length < 2) { next.type = patch.types[0] || next.type; next.types = null; }
    if ('area' in patch && !('hoods' in patch)) next.hoods = null;
    if ('hoods' in patch && patch.hoods && patch.hoods.length > 1) next.area = 'all';
    if ('hoods' in patch && patch.hoods && patch.hoods.length < 2) { next.area = patch.hoods[0] || next.area; next.hoods = null; }
    if (typeDef(next.type).noRooms) { next.rooms = null; next.roomsIn = null; }
    return next;
  }

  /* ---------- ה-slots והאפשרויות ---------- */
  var SLOT_ORDER = ['deal', 'type', 'area', 'rooms', 'price'];
  var SLOT_TITLES = { deal: 'מה בא לכם?', type: 'איזה נכס?', area: 'איפה?', rooms: 'כמה חדרים?', price: 'מה התקציב?' };
  var SLOT_NAMES = { deal: 'סוג עסקה', type: 'סוג נכס', area: 'אזור', rooms: 'חדרים', price: 'תקציב' };

  function dealLabel(d) { return d === 'rent' ? 'לשכור' : d === 'sale' ? 'לקנות' : 'למצוא'; }

  function slotsFor(st, areas, ctx) {
    var areaKey = st.area;
    var areaValue = areaLabel(areaKey, areas, ctx);
    /* עיר מהכתובת כשהאזור הוא "הכל": המשפט אומר "בעפולה" ולא "כל העמק". */
    if (st.city && (!areaKey || areaKey === 'all')) {
      areaKey = 'city:' + st.city;
      areaValue = st.city;
    }
    var out = [
      { slot: 'deal', pre: '', value: dealLabel(st.deal) },
      { slot: 'type', pre: '', value: typesLabel(st) },
      { slot: 'area', pre: areaPrefix(areaKey), value: st.hoods && st.hoods.length ? hoodsLabel(st.hoods, areas, ctx) : areaValue },
    ];
    if (!typeDef(st.type).noRooms) out.push({ slot: 'rooms', pre: 'עם', value: st.roomsIn && st.roomsIn.length ? roomsInLabel(st.roomsIn) : roomsLabel(st.rooms) });
    out.push({ slot: 'price', pre: 'ב', value: priceLabel(st.priceMax, st.deal) });
    return out;
  }

  function typesLabel(st) {
    if (!st.types || !st.types.length) return typeDef(st.type).label;
    var names = st.types.map(function (k) { return typeDef(k).label; });
    return names.length > 2 ? names[0] + ' ועוד ' + (names.length - 1) + ' סוגים' : names.join(' או ');
  }
  function hoodsLabel(list, areas, ctx) {
    var first = areaLabel(list[0], areas, ctx);
    return list.length > 1 ? first + ' ובעוד ' + (list.length === 2 ? 'שכונה אחת' : (list.length - 1) + ' שכונות') : first;
  }

  function sameRooms(a, b) { return (!a && !b) || (a && b && a[0] === b[0] && a[1] === b[1]); }

  function options(slot, st, props, ctx, areas) {
    var list = [];
    var count = function (patch) { return filter(props, applyPatch(st, patch), ctx).length; };
    if (slot === 'deal') {
      list = ['sale', 'rent', null].map(function (d) {
        return { value: d, label: d ? dealLabel(d) : 'לקנות או לשכור', count: count({ deal: d }), selected: st.deal === d };
      });
    } else if (slot === 'type') {
      /* ‏P1-N1: במסחרי - רק סוגים מסחריים שיש בהם נכסים, ובסוף "← חיפוש מגורים"; במגורים
         (או בלי סוג) - סוגי המגורים ו"נכס מסחרי" אחד, בלי חנות/משרד/מחסן בנפרד. כך דירה
         ופנטהאוז לא מוצעים למי שמחפש/ת משרד, ולהפך */
      var comm = !!typeDef(st.type).commercial;
      var keys = TYPES.filter(function (t) {
        if (t.chipOnly) return false;
        if (comm) return t.commercial && t.key !== 'commercial';
        return !t.commercial || t.key === 'commercial';
      }).map(function (t) { return t.key; });
      /* סוג שאינו ברשימה (גולמי, או "כל סוגי הדירות" מהקלדת "דירה") מצטרף אליה.
         הקבוצה נכנסת לפני "דירה", כדי שהאפשרות המסומנת לא תסתתר בסוף הרשימה */
      if (keys.indexOf(st.type) < 0 && !(comm && st.type === 'commercial')) {
        if (typeDef(st.type).chipOnly && keys.indexOf('apt') >= 0) keys.splice(keys.indexOf('apt'), 0, st.type);
        else keys.push(st.type);
      }
      list = keys.map(function (k) {
        var t = typeDef(k);
        return { value: k, label: t.optionLabel || t.label, count: count({ type: k }), selected: st.type === k };
      }).filter(function (o) { return !comm || o.count > 0 || o.selected; });
      if (comm) {
        list.unshift({ value: 'commercial', label: 'כל הנכסים המסחריים', count: count({ type: 'commercial' }), selected: st.type === 'commercial' });
        list.push({ value: 'any', label: '← חיפוש מגורים', count: count({ type: 'any' }), selected: false });
      }
    } else if (slot === 'area') {
      list.push({ value: 'all', label: areaLabel('all', areas, ctx), count: count({ area: 'all' }), selected: st.area === 'all' });
      if (ctx && ctx.canNear) list.push({ value: 'near', label: '📍 לידי', count: st.area === 'near' ? count({ area: 'near' }) : null, selected: st.area === 'near' });
      if (st.area === 'drawn') list.push({ value: 'drawn', label: 'האזור שסימנתי', count: count({ area: 'drawn' }), selected: true });
      if (st.area.indexOf('text:') === 0) list.push({ value: st.area, label: st.area.slice(5), count: count({ area: st.area }), selected: true });
      (areas || []).forEach(function (a) {
        var c = count({ area: a.key });
        /* אזור בלי אף התאמה יורד מהרשימה (בשונה משאר ה-slots): רשימת
           שכונות היא ארוכה, ואפס בה הוא רעש ולא מידע. הנבחר נשאר תמיד. */
        if (c > 0 || st.area === a.key) list.push({ value: a.key, label: a.label, count: c, selected: st.area === a.key });
      });
    } else if (slot === 'rooms') {
      var buckets = ROOM_BUCKETS.slice();
      if (st.rooms && !buckets.some(function (b) { return sameRooms(b, st.rooms); })) buckets.push(st.rooms);
      list = buckets.map(function (b) {
        return { value: b, label: roomsLabel(b), count: count({ rooms: b }), selected: sameRooms(b, st.rooms) };
      });
      list.push({ value: null, label: 'כל גודל', count: count({ rooms: null }), selected: !st.rooms });
    } else if (slot === 'price') {
      var scale = priceScale(st.deal, st.type);
      if (st.priceMax !== null && scale.indexOf(st.priceMax) < 0) {
        scale = scale.filter(function (v) { return v !== null; }).concat([st.priceMax]).sort(function (a, b) { return a - b; }).concat([null]);
      }
      list = scale.map(function (v) {
        return { value: v, label: v === null ? 'בלי הגבלה' : priceLabel(v, st.deal), count: count({ priceMax: v }), selected: st.priceMax === v };
      });
    }
    return list;
  }

  /* סדר השלבים של המשפט כפי שהוא עכשיו: סוג בלי חדרים (חנות, מגרש) מוריד
     את שלב החדרים, ולכן "שלב X מתוך Y" נגזר מכאן ולא ממספר קבוע. */
  function slotOrder(st) {
    return SLOT_ORDER.filter(function (s) { return !(s === 'rooms' && typeDef(st.type).noRooms); });
  }

  function nextSlot(slot, st) {
    var order = slotOrder(st);
    var i = order.indexOf(slot);
    return i >= 0 && i < order.length - 1 ? order[i + 1] : null;
  }

  /* ‏{ index, total } - ‏index מ-1, לכותרת "שלב 2 מתוך 5" */
  function stepOf(slot, st) {
    var order = slotOrder(st);
    return { index: order.indexOf(slot) + 1, total: order.length };
  }

  /* הזרימה האוטומטית: אחרי בחירה ב-slot, הבורר עובר ל-slot הבא *שעוד לא
     נבחר*. בכניסה ראשונה זה פשוט הבא בתור; מי שחוזר/ת לתקן מילה אחת לא
     נגרר/ת שוב דרך כל מה שכבר בחר/ה. ‏null = סוף הזרימה. */
  function nextOpenSlot(slot, st, touched) {
    var order = slotOrder(st);
    for (var i = order.indexOf(slot) + 1; i > 0 && i < order.length; i++) {
      if (!(touched && touched[order[i]])) return order[i];
    }
    return null;
  }

  /* ---------- כשאין תוצאה ----------
     לעולם לא נגמרים במסך ריק: מחפשים את ה-slot האחד שהרחבה שלו מחזירה
     משהו, בסדר של מה שהכי סביר שהגולש/ת מוכן/ה לוותר עליו. */
  var WIDEN = [
    { slot: 'price', patch: { priceMax: null, priceMin: null }, text: 'בהרחבת התקציב', action: 'הרחב תקציב' },
    { slot: 'rooms', patch: { rooms: null }, text: 'בכל מספר חדרים', action: 'כל גודל' },
    { slot: 'area', patch: { area: 'all' }, text: 'בכל האזור', action: 'הרחב אזור' },
    { slot: 'type', patch: { type: 'any' }, text: 'בכל סוגי הנכסים', action: 'כל נכס' },
    { slot: 'ai', patch: { ai: false }, text: 'בלי מסנן ההדמיות', action: 'בטל מסנן' },
  ];
  function widenHint(st, props, ctx) {
    if (ctx && ctx.extra) {
      var withoutExtra = filter(props, st, ctx, 'extra').length;
      /* ‏extraLabel: כשהסינון המתקדם הוא רק מאפיינים, אומרים מה מוותרים -
         "בלי ממ״ד יש 12 נכסים" ולא "בלי הסינון המתקדם". */
      var lbl = ctx.extraLabel;
      if (withoutExtra > 0) return lbl
        ? { slot: 'extra', patch: {}, count: withoutExtra, text: 'בלי ' + lbl, action: lbl.length <= 14 ? 'גם בלי ' + lbl : 'בלי המאפיינים' }
        : { slot: 'extra', patch: {}, count: withoutExtra, text: 'בלי הסינון המתקדם', action: 'נקה סינון מתקדם' };
    }
    for (var i = 0; i < WIDEN.length; i++) {
      var w = WIDEN[i];
      var changes = Object.keys(w.patch).some(function (k) {
        return JSON.stringify(st[k]) !== JSON.stringify(w.patch[k]);
      });
      if (!changes) continue;
      var n = filter(props, applyPatch(st, w.patch), ctx).length;
      if (n > 0) return { slot: w.slot, patch: w.patch, count: n, text: w.text, action: w.action };
    }
    return null;
  }

  /* ---------- המילה המתחלפת ----------
     ה-slot הבא שהגולש/ת עוד לא בחר/ה מתחלף בין כמה מהאפשרויות שלו - כמו
     "מחפשים [דירה למשפחה]" בדף הבית הקודם - כדי שיהיה ברור שזו שורת חיפוש
     ולא עוד כותרת. רק אפשרויות שיש בהן נכסים, וקצרות: ה-slot מקבל את רוחב
     הארוכה שבהן, ושם של 25 תווים היה מותח את כל המשפט. */
  function rollLabels(slot, st, props, ctx, areas) {
    /* גם העסקה מתחלפת רק בין אפשרויות שיש בהן נכסים: "אני רוצה לשכור דירה
       בגבעת המורה" מעל שתי דירות למכירה הוא משפט שמשקר. כשרק אחת קיימת אין
       חילוף, וה-slot עומד על "למצוא". */
    if (slot === 'deal') {
      return ['sale', 'rent'].filter(function (d) {
        return filter(props, applyPatch(st, { deal: d }), ctx).length > 0;
      }).map(dealLabel);
    }
    var list = options(slot, st, props, ctx, areas).filter(function (o) {
      if (o.value === null || o.value === 'all' || o.value === 'any' || o.value === 'near') return false;
      return (o.count === null || o.count > 0) && String(o.label).length <= 14;
    });
    if (slot === 'area') list.sort(function (a, b) { return b.count - a.count; });
    return list.slice(0, 5).map(function (o) { return o.label; });
  }

  /* ---------- הפירוש של הטקסט החופשי ----------
     חוקים ולא מודל: מה שזוהה מעדכן את ה-slot שלו, ומה שלא זוהה נשאר כפי
     שהיה במשפט. מחזיר ‎{ patch, fields }‎ - ‏fields הם שמות ה-slots שזוהו,
     לשורת "הבנתי" ולאנליטיקס. */
  var NUM_WORDS = { 'שני': 2, 'שתי': 2, 'שניים': 2, 'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'ארבעה': 4, 'חמש': 5, 'חמישה': 5, 'שש': 6, 'שישה': 6 };

  /* ‏"4 חדרים" הוא 4 עד 4.5 - לא המדרגה "4-5" של הבורר. מי שהקליד/ה מספר
     ביקש/ה את המספר הזה, ודירת 5 חדרים בתוצאות נראית כמו באג. החצי נכלל
     מאותה סיבה שבמדרגות (4.5 הוא "4 חדרים וחצי"), ו-"4.5 חדרים" הוא בדיוק
     4.5. רק "+" פותח טווח למעלה. */
  function roomsFromNumber(n, plus) {
    if (plus) return [n, ROOMS_OPEN];
    return n % 1 === 0 ? [n, n + 0.5] : [n, n];
  }

  /* ---------- מספרים שנאמרו בקול (R8) ----------
     הזיהוי בכרום מחזיר בדרך כלל ספרות, אבל לא תמיד (וספארי משתנה): "מיליון ושבע מאות",
     "שני מיליון", "מיליון וחצי", "חמשת אלפים", "שלושת וחצי", "שבע מאות אלף". הופכים אותם
     לספרות לפני הפענוח, שמבין רק ספרות. רק בצירוף למיליון/אלף/מאות - "ארבעה חדרים" לא נוגעים */
  var SPOKEN_UNITS = { 'אחד': 1, 'אחת': 1, 'שני': 2, 'שתי': 2, 'שניים': 2, 'שתיים': 2, 'שלוש': 3, 'שלושה': 3, 'שלושת': 3,
    'ארבע': 4, 'ארבעה': 4, 'ארבעת': 4, 'חמש': 5, 'חמישה': 5, 'חמשת': 5, 'שש': 6, 'שישה': 6, 'ששת': 6,
    'שבע': 7, 'שבעה': 7, 'שבעת': 7, 'שמונה': 8, 'שמונת': 8, 'תשע': 9, 'תשעה': 9, 'תשעת': 9, 'עשר': 10, 'עשרה': 10, 'עשרת': 10 };
  var SPOKEN_TENS = { 'עשרים': 20, 'שלושים': 30, 'ארבעים': 40, 'חמישים': 50, 'שישים': 60, 'שבעים': 70, 'שמונים': 80, 'תשעים': 90 };
  var SU = Object.keys(SPOKEN_UNITS).sort(function (a, b) { return b.length - a.length; }).join('|');
  var ST = Object.keys(SPOKEN_TENS).join('|');
  var SH = '(?:מאה|מאתיים|(?:' + SU + ') מאות)';
  function hundreds(w) {
    if (!w) return 0;
    if (w === 'מאה') return 1;
    if (w === 'מאתיים') return 2;
    return SPOKEN_UNITS[w.split(' ')[0]] || 0;
  }
  function spokenNumbers(text) {
    var t = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
    var B = '(?=[ ,.?!])';
    // "שבע מאות (ו)חמישים אלף" → 750000
    t = t.replace(new RegExp(' (' + SH + ')(?: ו(' + ST + '|' + SU + '))? אלף' + B, 'g'), function (m, h, x) {
      return ' ' + (hundreds(h) * 100 + (SPOKEN_TENS[x] || SPOKEN_UNITS[x] || 0)) * 1000;
    });
    // "(שני|2) מיליון (ו)(חצי|רבע|שבע מאות (אלף))" / "שניים וחצי מיליון"
    t = t.replace(new RegExp(' (' + SU + ') וחצי (?:מיליון|מליון)' + B, 'g'), function (m, u) { return ' ' + (SPOKEN_UNITS[u] + 0.5) + ' מיליון'; });
    t = t.replace(new RegExp('(?: (' + SU + '|\\d+(?:\\.\\d+)?))? (?:מיליון|מליון)(?: ו?(חצי|רבע|' + SH + ')(?: אלף)?)?' + B, 'g'), function (m, u, f) {
      var base = u ? (SPOKEN_UNITS[u] || parseFloat(u)) : 1;
      var add = f === 'חצי' ? 0.5 : f === 'רבע' ? 0.25 : f ? hundreds(f) / 10 : 0;
      return ' ' + Math.round((base + add) * 100) / 100 + ' מיליון';
    });
    // "חמשת אלפים (ו)(חצי|חמש מאות)" → 5500; "אלף וחמש מאות" → 1500
    t = t.replace(new RegExp(' (?:(' + SU + '|' + ST + ') )?(?:אלפים|אלף)(?: ו(חצי|' + SH + '))?' + B, 'g'), function (m, u, f, at, all) {
      // ‏"5 אלף" כבר מובן לפענוח - רק מילים
      if (!u && (!/^ אלף/.test(m) || /\d$/.test(all.slice(0, at)))) return m;
      var base = u ? (SPOKEN_UNITS[u] || SPOKEN_TENS[u]) : 1;
      var add = f === 'חצי' ? 500 : f ? hundreds(f) * 100 : 0;
      return ' ' + (base * 1000 + add);
    });
    // "שלושת וחצי" (צורת סמיכות = אלפים) → 3500
    t = t.replace(/ (שלושת|ארבעת|חמשת|ששת|שבעת|שמונת|תשעת|עשרת) וחצי(?=[ ,.?!])/g, function (m, u) { return ' ' + (SPOKEN_UNITS[u] * 1000 + 500); });
    return t.trim();
  }

  function parse(text, st, areas, places) {
    var patch = {}, fields = [];
    var t = norm(text);
    if (!t) return { patch: patch, fields: fields };
    var padded = ' ' + t + ' ';

    if (/שכיר|לשכור|השכר|שכד/.test(t)) patch.deal = 'rent';
    else if (/לקנות|קני|מכיר|לרכוש|רכיש/.test(t)) patch.deal = 'sale';

    /* סוג הנכס - מהליבה (‏SC.typeIn), אותן מילים שגבריאלה מתרגמת בהן */
    // ‏C3: משק ונחלה - לפני הליבה, שבה הם "בית"
    var tk = /(^| )[ובלה]?(משק|משקים|נחלה|נחלות)( |$)/.test(t) ? 'farm' : SC.typeIn(t);
    /* "דירה" בהקלדה היא כל סוגי הדירות (רגילה, גן, גג) - אותה קבוצה של הכפתור
       "דירות" שמעל התוצאות. כשהייתה apt, "דירה בטבריה" הציג 5 נכסים, הכפתור
       הבטיח 7 ואף כפתור לא סומן (19.12.2026). באתר בלבד: הליבה והבוטים לא זזו. */
    /* אבל "דירה בלי גינה" ו"דירה רגילה" מבקשים דווקא את הרגילה */
    if (tk === 'apt' && !/(^| )(בלי|ללא|לא) (גינה|גן)|רגיל/.test(t)) tk = TYPED_FLAT;
    if (tk) patch.type = tk;

    var rest = t;
    var rm = t.match(/(\d+(?:\.5)?)\s*(\+)?\s*(?:חד|ח( |$))/);
    if (rm) {
      patch.rooms = roomsFromNumber(parseFloat(rm[1]), !!rm[2]);
      rest = t.replace(rm[0], ' ');
    } else {
      var wm = padded.match(/ (שני|שתי|שניים|שלוש|שלושה|ארבע|ארבעה|חמש|חמישה|שש|שישה) (\+ )?חדר/);
      if (wm) { patch.rooms = roomsFromNumber(NUM_WORDS[wm[1]], !!wm[2]); rest = padded.replace(wm[0], ' '); }
    }
    /* ‏"4 חדרים" בלי סוג הוא כמעט תמיד דירה - וכך גם הדוגמה שבאפיון
       ("לשכור 4 חדרים בגבעת המורה" → דירה). על סוג שכבר נבחר ויש לו חדרים
       (בית, דירת גן) זה לא דורס. */
    if (patch.rooms && !patch.type && (st.type === 'any' || typeDef(st.type).noRooms)) patch.type = TYPED_FLAT;

    var value = null;
    var mm = rest.match(/(\d+(?:\.\d+)?)\s*(?:מיליון|מליון|מלין|מ(?= |$)|m(?= |$))/);
    var km = rest.match(/(\d+(?:\.\d+)?)\s*(?:אלף|אלפים|k(?= |$))/);
    var nm = rest.replace(/(\d),(\d{3})/g, '$1$2').match(/(\d{4,})/);
    if (mm) value = parseFloat(mm[1]) * 1000000;
    else if (km) value = parseFloat(km[1]) * 1000;
    else if (nm) value = parseInt(nm[1], 10);

    if (value) {
      /* סכום בלי מילת עסקה מספר בעצמו מה מחפשים: 1.7 מיליון אינו שכר דירה,
         ו-5,500 אינו מחיר של דירה. */
      var byPrice = patch.deal ? null : SC.dealFromPrice(value);
      if (byPrice && st.deal !== byPrice) patch.deal = byPrice;
      /* התקציב שנאמר הוא התקציב. עד 14.10.2026 הוא עוגל **למעלה** למדרגת
         הבורר ("עד 1.5 מיליון" ← עד 1.6, "עד 3000" ← עד 4000), והתוצאות
         הציגו נכסים מעל מה שהגולש/ת אמר/ה. הבורר מוסיף ערך שאינו מדרגה
         (‏options), ולכן אין צורך בעיגול. */
      patch.priceMax = value;
    }

    /* מאפיינים ("עם מעלית", "מרוהטת") - נזרקו בשקט, והתוצאות הציגו נכסים
       בלעדיהם. הם אינם חלק מהמשפט; הדף מחיל אותם כמו את הסינון המתקדם
       (‏opts.onFeatures). המילים, השלילה ("בלי מעלית") והמחסן - בליבה. */
    var features = SC.featuresIn(t, { residential: !!typeDef(patch.type || st.type).residential });

    var area = findArea(t, areas);
    var place = null;
    if (area) patch.area = area.key;
    else if (areas && areas.mainCity && t.indexOf(norm(areas.mainCity)) >= 0) patch.area = 'all';
    else if ((place = findPlace(t, places))) patch.area = 'text:' + place.name;

    SLOT_ORDER.forEach(function (s) {
      var k = s === 'price' ? 'priceMax' : s;
      if (k in patch) fields.push(s);
    });
    return { patch: patch, fields: fields, place: place, features: features };
  }

  function featuresNote(list) { return SC.featuresNote(list); }

  /* ‏"דירה בנוף הגליל" באתר של עפולה: האזורים נגזרים מהנכסים, ולכן עיר בלי
     נכסים בשוק הזה לא זוהתה, נזרקה בשקט, והחיפוש החזיר את כל הדירות בעפולה.
     ‏places - ‏`[{ name, market: { label, live, path }, here, main }]` מ-
     ‏ShukMarkets (‏`places` ב-assets/markets.js). עיר שזוהתה כאן נעשית
     ‏`text:<עיר>`, כלומר אפס תוצאות ולא "הכול" - והדף אומר למה. */
  function findPlace(t, places) {
    var best = null, bestLen = 0;
    (places || []).forEach(function (pl) {
      // היישוב העיקרי של השוק הוא "הכול" ולא עיר בלי נכסים - גם לפני שהמלאי נטען
      if (pl.here && pl.main) return;
      // ‏aliases - כינויי העיר מהמסד ("יבניאל" ← יבנאל), ‏setProperties(extra.cityAliases)
      [pl.name].concat(pl.aliases || []).forEach(function (name) {
        var n = norm(name);
        [n, n.replace(/קריית/g, 'קרית')].forEach(function (v) {
          if (v.length > bestLen && hasWord(t, v)) { best = pl; bestLen = v.length; }
        });
      });
    });
    return best;
  }

  /* כינוי נכנס רק לעיר שכבר ברשימה (‏places ב-markets.js); עיר שאינה בה
     נשארת לא מזוהה כמו קודם. */
  function setPlaceAliases(places, rows) {
    var by = cityAliasMap(rows);
    (places || []).forEach(function (pl) { pl.aliases = by[cityKey(pl.name)] || []; });
  }

  /* מה שהשורה "הבנתי" מוסיפה על עיר שזוהתה בלי נכסים במלאי של הדף.
     ‏count - כמה נכסים נמצאו בה אחרי הטעינה (‏null = עוד נטען). */
  function placeNote(place, count, marketLabel) {
    if (!place) return '';
    if (count === null || count === undefined) return place.here ? '' : 'מחפשים נכסים ב' + place.name + '…';
    if (!count) return 'אין כרגע נכסים ב' + place.name;
    return (count === 1 ? 'נכס אחד' : count + ' נכסים') + ' ב' + place.name + ' - מחוץ ל' + (marketLabel || 'אזור הזה');
  }

  /* הקישור לשוק של העיר ("יבנאל" באתר של עפולה ← טבריה והכנרת), לשוק חי בלבד.
     יש נכסים בעיר - אותו חיפוש שם; אין - אותו חיפוש בלי העיר, כלומר כל השוק
     ההוא, כדי שהקישור לא יוביל לעוד דף ריק. ‏null כשאין לאן. */
  function placeLink(place, count, st, areas, ctx) {
    var m = place && !place.here && place.market;
    if (!m || !m.live || !m.path) return null;
    var qs = toParams(count ? st : applyPatch(st, { area: 'all' }), areas, ctx);
    return {
      href: m.path + (qs ? '?' + qs : ''),
      text: (count ? 'לחיפוש הזה באתר של ' : 'לנכסים באתר של ') + m.label,
    };
  }

  /* "הבנתי: שכירות · גבעת המורה · 4 חדרים · עד ₪5,500" - מה שהפירוש שינה,
     כפי שהוא מופיע עכשיו במשפט. */
  /* ---------- טקסט חופשי ← מצב ----------
     ‏parse, ואחריו מה שאפשר להכריע רק מול המלאי: רחוב, או שם שאינו שכונה,
     אם יש נכסים שהוא כתוב אצלם (‏SearchCore.textMatches - בכל סדר, וחלק
     מהשם מספיק). **פונקציה אחת לשדה החכם בדף הבית ולחיפוש בנכסים ב-CRM**
     ("הנכסים שלי", "נכסים ששותפו") - כך סוכן/ת וגולש/ת מקבלים אותה תשובה
     לאותה מילה. ‏docs/search-core.md. */
  function compileQuery(text, st, areas, props, ctx, places) {
    text = String(text || '').trim();
    var res = parse(text, st, areas, places);
    var fields = res.fields.slice();
    var patch = res.patch;
    /* לא זוהה כלום - אולי זה שם רחוב. השדה הישן ("עיר, שכונה או רחוב")
       ידע לחפש כתובת, ומי שכותב/ת "הנרקיס" לא צריך/ה ללמוד שזה כבר לא
       עובד: אם יש נכסים שהטקסט מופיע בכתובת או בכותרת שלהם, זה האזור. */
    if (!fields.length && text.length >= 2 && text.length <= 40) {
      var asText = 'text:' + text;
      if (filter(props, applyPatch(st, { area: asText }), ctx, 'price').length) { patch = { area: asText }; fields = ['area']; }
    } else if (!('area' in patch) && !res.place) {
      /* ‏"דירה ברחוב רום יעל עם ממד": זוהו סוג ומאפיין, והרחוב נזרק בשקט -
         החיפוש היה בכל האזור (21.10.2026). שם מקום שאינו שכונה, ושיש נכסים
         שהוא כתוב אצלם, הוא האזור. אחרת - הוא שם שלא זוהה (‏onAreaMiss). */
      var ex = { exclude: [areas && areas.mainCity] };
      var cand = SC.areaCandidate(text, ex);
      /* ‏bare ("חנות החשמל") - רק אם הוא רחוב או כתובת של נכס. בכותרת מספיק מילה כמו
         "שקטה" ("דירה שקטה 4 חדרים") כדי לצמצם את החיפוש לנכס אחד. */
      var bareCand = cand ? null : SC.areaCandidate(text, assign({ bare: true }, ex));
      if (bareCand && props.some(function (p) { return SC.textHas([p.street, p.address].join(' '), bareCand); })) cand = bareCand;
      if (cand && filter(props, applyPatch(st, assign(patch, { area: 'text:' + cand })), ctx, 'price').length) {
        patch = assign(patch, { area: 'text:' + cand });
        fields = SLOT_ORDER.filter(function (sl) { return fields.indexOf(sl) >= 0 || sl === 'area'; });
      }
    }
    return { res: res, patch: patch, fields: fields, features: res.features || [] };
  }

  /* התווית של שדה אחד שפוענח, כפי שהוא עכשיו במשפט. משמשת גם לשורה "הבנתי"
     וגם לשבבים מתחתיה (‏renderChips), כדי ששניהם יגידו אותו דבר. */
  function fieldLabel(s, st, areas, ctx) {
    if (s === 'deal') return st.deal === 'rent' ? 'שכירות' : 'קנייה';
    if (s === 'type') return typesLabel(st);
    if (s === 'area') return st.hoods && st.hoods.length ? hoodsLabel(st.hoods, areas, ctx) : areaLabel(st.area, areas, ctx);
    if (s === 'rooms') return st.roomsIn && st.roomsIn.length ? roomsInLabel(st.roomsIn) : roomsLabel(st.rooms);
    if (s === 'price') return st.priceMax === null ? 'כל תקציב' : priceLabel(st.priceMax, st.deal);
    return '';
  }

  function parsedNote(fields, st, areas, ctx) {
    return fields.map(function (s) { return fieldLabel(s, st, areas, ctx); }).filter(Boolean).join(' · ');
  }

  function sentenceText(st, areas, ctx) {
    return ['אני רוצה'].concat(slotsFor(st, areas, ctx).map(function (s) {
      return s.pre ? (s.pre.length === 1 ? s.pre + s.value : s.pre + ' ' + s.value) : s.value;
    })).join(' ');
  }

  /* ---------- הכתובת ----------
     אותם שמות פרמטרים שהאתר כבר מדבר בהם (‏deal, ptype, rooms, minPrice,
     maxPrice, q, city, ai) ובאותו סדר - כך ‎?deal=sale&rooms=4‎, הכתובת של
     עמוד חיפוש פופולרי, נקראת כאן כמו שהיא ונכתבת בחזרה בדיוק כך.
     ‏city הוא סינון נוסף ולא תחליף ל-q: q של היישוב העיקרי הוא כל השוק. */
  function parseRooms(raw) {
    if (!raw) return null;
    var s = String(raw).trim();
    var m;
    if ((m = s.match(/^(\d+(?:\.5)?)-(\d+)$/))) return [parseFloat(m[1]), parseFloat(m[2]) + 0.5];
    if ((m = s.match(/^\+?(\d+(?:\.5)?)\+?$/)) && /\+/.test(s)) return [parseFloat(m[1]), ROOMS_OPEN];
    var nums = s.split(',').map(function (v) {
      v = v.trim();
      if (v === '+6') return { n: 6, open: true };
      var n = parseFloat(v);
      return isFinite(n) ? { n: n, open: false } : null;
    }).filter(Boolean);
    if (!nums.length) return null;
    var lo = Math.min.apply(null, nums.map(function (x) { return x.n; }));
    var hi = Math.max.apply(null, nums.map(function (x) { return x.n; }));
    if (nums.some(function (x) { return x.open; })) hi = ROOMS_OPEN;
    if (lo <= 0 || lo > 20) return null;
    /* מספר שלם לבד הוא "N חדרים": 3 וגם 3.5, כמו roomsFromNumber. חצי
       (‏3.5) נשאר מדויק, וטווח (‏3-4, ‏3,3.5,4) נשאר כמו שהיה. */
    if (nums.length === 1 && !nums[0].open && nums[0].n % 1 === 0) return [lo, lo + 0.5];
    return [lo, hi];
  }

  /* עיר בכתובת: עברית, רווח, גרש ומקף. ערך אחר (תג, מספר, עיר ארוכה) נזרק
     ולא מסנן - כדי שפרמטר שבור לא ירוקן את הדף. */
  function parseCity(raw) {
    var s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s || s.length > 40) return null;
    if (!/^[\u0590-\u05FF][\u0590-\u05FF '"״׳-]{0,39}$/.test(s)) return null;
    return s;
  }

  function fromParams(params) {
    var st = defaultState();
    var get = function (k) { var v = params.get(k); return v === null ? '' : String(v).trim(); };
    var deal = get('deal');
    if (deal === 'sale' || deal === 'rent') st.deal = deal;
    else if (deal === 'commercial') {
      st.deal = null;
      st.type = 'commercial';
      /* cdeal מסנן מכירה או השכרה בתוך המסחרי. בלי הפרמטר נשארים שניהם. */
      var cdeal = get('cdeal');
      if (cdeal === 'sale' || cdeal === 'rent') st.deal = cdeal;
    }

    var ptype = get('ptype');
    var tkey = get('type');
    if (ptype && ptype.indexOf(',') > 0) {
      var keys = [];
      ptype.split(',').forEach(function (v) {
        v = v.trim();
        var g = TYPES.filter(function (t) { return t.url === v; })[0];
        // ערך קנוני (‏url), מפתח של קבוצה בלי url (‏apt), או ערך גולמי מהמסד
        var k = g ? g.key : TYPE_BY_KEY[v] ? v : (/^[֐-׿\w'"/ .-]{1,40}$/.test(v) ? 'raw:' + v : null);
        if (k && keys.indexOf(k) < 0) keys.push(k);
      });
      if (keys.length > 1) { st.types = keys; st.type = typeDef(keys[0]).commercial ? 'commercial' : 'any'; }
      else if (keys.length) st.type = keys[0];
    } else if (ptype) {
      var group = TYPES.filter(function (t) { return t.url === ptype; })[0];
      if (group) st.type = group.key;
      else if (/^[֐-׿\w'"/ .-]{1,40}$/.test(ptype)) st.type = 'raw:' + ptype;
    } else if (tkey) {
      // ‏type=<מפתח>, ‏type=a,b ו-type=raw:<ערך> (‏R5) - מפתח לא מוכר נזרק
      var tk2 = tkey.split(',').map(function (v) { return v.trim(); }).filter(function (v) {
        return TYPE_BY_KEY[v] || /^raw:[֐-׿\w'"/ .-]{1,40}$/.test(v);
      });
      if (tk2.length > 1) { st.types = tk2; st.type = typeDef(tk2[0]).commercial ? 'commercial' : 'any'; }
      else if (tk2.length) st.type = tk2[0];
    }

    /* ‏R5-4: ‏rooms=3,5,6+ (שלמים בפסיקים) = בחירה מרובה. עם חצי (‏3,3.5) - הטווח הישן */
    var rawRooms = get('rooms');
    if (/^\s*\d+\+?\s*(,\s*\+?\d+\+?\s*)+$/.test(rawRooms) && !/\./.test(rawRooms)) {
      var ins = [];
      rawRooms.split(',').forEach(function (v) {
        var n = parseInt(v.replace(/\+/g, ''), 10);
        if (n >= 1 && n <= 20) { n = Math.min(n, 6); if (ins.indexOf(n) < 0) ins.push(n); }
      });
      if (ins.length > 1) st.roomsIn = ins.sort(function (a, b) { return a - b; });
      else st.rooms = parseRooms(rawRooms);
    } else st.rooms = parseRooms(rawRooms);
    var num = function (k) { var n = Number(get(k)); return get(k) && isFinite(n) && n > 0 ? Math.round(n) : null; };
    st.priceMax = num('maxPrice');
    st.priceMin = num('minPrice');
    var q = get('q').slice(0, 80);
    if (q) st.area = 'text:' + q;
    var hoodsRaw = get('hoods').split(',').map(function (v) { return v.trim(); })
      .filter(function (v) { return /^[\w-]{1,64}$/.test(v); });
    if (hoodsRaw.length > 1) { st.hoods = hoodsRaw.slice(0, 20).map(hoodKey); st.area = 'all'; }
    else if (hoodsRaw.length === 1 && !q) st.area = hoodKey(hoodsRaw[0]);
    st.city = parseCity(get('city'));
    st.ai = get('ai') === '1';
    if (typeDef(st.type).noRooms) { st.rooms = null; st.roomsIn = null; }
    return st;
  }

  /* ‏text:גבעת המורה (מה שנקרא מ-‎?q=‎) הופך לשכונה עצמה ברגע שהאזורים ידועים. */
  function resolveArea(st, areas) {
    if (!st.area || st.area.indexOf('text:') !== 0) return st;
    var q = norm(st.area.slice(5));
    if (areas && areas.mainCity && q === norm(areas.mainCity)) return assign(st, { area: 'all' });
    var hit = findArea(q, areas);
    return hit && hit.key !== st.area ? assign(st, { area: hit.key }) : st;
  }

  /* ‏"3-4" הוא [3, 4.5]. "4" לבד הוא 4 וגם 4.5 - כמו "4 חדרים" שהוקלד, וכמו
     עמודי החיפוש הפופולרי שנכתבים rooms=4. טווח רחב יותר נשאר "3-4",
     וזוג שאינו מדרגה נכתב כרשימה ("3,4"). */
  function roomsParam(r) {
    if (!r) return '';
    if (r[1] >= ROOMS_OPEN) return r[0] + '+';
    if (r[0] === r[1]) return String(r[0]);
    if (r[1] === r[0] + 0.5 && r[0] % 1 === 0) return String(r[0]);
    if (r[1] % 1 === 0.5 && Math.floor(r[1]) > r[0]) return r[0] + '-' + Math.floor(r[1]);
    return r[0] + ',' + r[1];
  }

  function toParams(st, areas, ctx) {
    var p = [];
    var t = typeDef(st.type);
    if (st.deal) p.push(['deal', st.deal]);
    else if (t.commercial) p.push(['deal', 'commercial']);
    /* ‏R5 (‏A3-1, ‏ctx.typeParam - דף הבית עם הדגל): ‏type=<מפתח> בלבד, גם לכמה סוגים
       (‏type=flats,farm) ולסוג גולמי (‏type=raw:דופלקס). ‏ptype= עדיין נקרא (‏fromParams) */
    if (ctx && ctx.typeParam) {
      var keys = st.types && st.types.length ? st.types : (st.type && st.type !== 'any' && !(t.key === 'commercial' && !st.deal) ? [st.type] : []);
      if (keys.length) p.push(['type', keys.join(',')]);
    }
    else if (st.types && st.types.length) p.push(['ptype', st.types.map(function (k) { var d = typeDef(k); return d.url || k.replace(/^raw:/, ''); }).join(',')]);
    else if (t.url) p.push(['ptype', t.url]);
    else if (st.type && st.type !== 'any' && !(t.key === 'commercial' && !st.deal)) p.push(['type', st.type]);
    if (st.roomsIn && st.roomsIn.length) p.push(['rooms', st.roomsIn.map(function (n) { return n >= 6 ? '6+' : String(n); }).join(',')]);
    else if (st.rooms) p.push(['rooms', roomsParam(st.rooms)]);
    if (st.priceMin) p.push(['minPrice', String(st.priceMin)]);
    if (st.priceMax !== null && st.priceMax !== undefined) p.push(['maxPrice', String(st.priceMax)]);
    /* ‏"לידי" ו"האזור שסימנתי" אינם נכתבים: הם תלויים במיקום ובציור של מי
       שנמצא/ת כאן עכשיו, וקישור ששותף איתם היה נוחת על משהו אחר לגמרי. */
    if (st.hoods && st.hoods.length) p.push(['hoods', st.hoods.map(function (h) { return h.replace(/^hood:/, ''); }).join(',')]);
    else if (st.area && st.area !== 'all' && st.area !== 'near' && st.area !== 'drawn') p.push(['q', areaLabel(st.area, areas, ctx)]);
    if (st.city) p.push(['city', st.city]);
    if (st.ai) p.push(['ai', '1']);
    return p.map(function (kv) { return kv[0] + '=' + encodeURIComponent(kv[1]); }).join('&');
  }

  /* ---------- דוגמאות שמוקלדות בשדה החופשי ----------
     נבנות מהמלאי של השוק הנוכחי (השכונות והיישובים שיש בהם נכסים) ולא
     מרשימה של עפולה: בשוק אחר הדוגמה צריכה להיות של העיר שלו. וכל דוגמה
     עוברת כאן ב-parse() ונשמרת רק אם זוהו בה לפחות שני שדות - דוגמה
     שגולש/ת מקליד/ה כמו שהיא ומקבל/ת "לא זיהיתי" שוברת אמון.
     ‏short: לטלפון, עד SHORT_MAX תווים, כדי שהביטוי ייכנס לשדה בלי חיתוך. */
  var SHORT_MAX = 22;

  function examplePhrases(areas, short) {
    var list = areas || [];
    var hoods = list.filter(function (a) { return a.key.indexOf('hood:') === 0; }).map(function (a) { return a.label; });
    var towns = list.filter(function (a) { return a.key.indexOf('city:') === 0; }).map(function (a) { return a.label; });
    var city = list.mainCity || '';
    var pick = function (arr, i) { return arr.length ? arr[i % arr.length] : ''; };
    var h1 = pick(hoods, 0), h2 = pick(hoods, 1), h3 = pick(hoods, 2), h4 = pick(hoods, 3);
    var town = towns[0] || h2;
    var raw = short ? [
      '4 חדרים עד 1.7 מיליון',
      'להשכרה עד 4,000 ₪',
      h2 && 'פנטהאוז ב' + h2,
      'דירת גן עד 2.3 מיליון',
      town && 'בית פרטי ב' + town,
      'משרד להשכרה',
      h4 && '3 חדרים ב' + h4,
    ] : [
      h1 && 'דירת 4 חדרים ב' + h1 + ' עד 1.7 מיליון',
      city && 'דירה להשכרה ב' + city + ' עד 4,000 ₪',
      h2 && 'פנטהאוז ב' + h2,
      'דירת גן 5 חדרים עד 2.3 מיליון',
      town && 'בית פרטי ב' + town,
      h3 && 'משרד להשכרה ב' + h3,
      h4 && 'דירת 3 חדרים ב' + h4,
    ];
    var seen = {};
    return raw.filter(function (p) {
      if (!p || seen[p]) return false;
      seen[p] = true;
      if (short && p.length > SHORT_MAX) return false;
      return parse(p, defaultState(), list).fields.length >= 2;
    });
  }

  /* דוגמאות לבעלי מקצוע (19.11.2026): בין דוגמאות הנכסים מוקלדות גם "עורך דין מקרקעין", "חברת ניקיון"
     ו"יועץ משכנתאות", כדי שגולשים ידעו שאפשר לחפש גם אותם ולא רק נכסים. **אינן עוברות ב-parse()**:
     הן אינן חיפוש נכסים, ו-PRO_INTENTS ב-home.js הוא שמזהה אותן. כל דוגמה כאן חייבת להיות מזוהה שם
     (‏scripts/sentence_search_test.cjs מריץ את שני הצדדים), אחרת גולש/ת שמקליד/ה אותה מקבל/ת חיפוש נכסים
     ריק. בלי עיר ובלי אזור: שוק אחר לא צריך שורה אחרת, ושם עיר כמו "בית שאן" מבטל זיהוי של תחום bare. */
  var PRO_EXAMPLES = ['עורך דין מקרקעין', 'חברת ניקיון', 'יועץ משכנתאות', 'קבלן שיפוצים', 'הנדימן'];
  function proExamplePhrases() { return PRO_EXAMPLES.slice(); }
  /* משלבת את דוגמאות בעלי המקצוע בין דוגמאות הנכסים, בפיזור שווה ולא בזנב: כך הן מופיעות כבר בסבב הראשון,
     ואין שתי דוגמאות מקצועיות ברצף כשיש מספיק דוגמאות נכסים. הראשונה תמיד נכס: זה מה שהשדה נועד לו. בלי דוגמאות נכסים (שוק ריק) - רק הן. */
  function mixProExamples(base, pro) {
    var l = [], bi = 0, pi = 0, total = base.length + pro.length;
    for (var k = 0; k < total; k++) {
      var wantPro = pi < pro.length && (bi >= base.length || pi < Math.floor((k + 1) * pro.length / total));
      if (wantPro) l.push(pro[pi++]); else l.push(base[bi++]);
    }
    return l;
  }

  /* ---------- הסינון המתקדם מהכתובת, לדף אחר (‏R5-5) ----------
     ‏/swipe מקבל את הכתובת של דף הבית ומחיל אותה כמו שהיא. אותם פרמטרים של
     ‏ADV_URL_PARAMS ב-home.js ואותם תנאים של applyAdvancedFilters - שינוי שם חייב
     להיכנס גם לכאן. ‏items: תווית לכל מסנן (הצ'יפים "מדף הבית"), ‏test: הפרדיקט. */
  var ADV_LABELS = { has_photo: 'עם תמונה', has_price: 'עם מחיר', price_dropped: 'מחיר ירד', tour_3d: 'סיור 3D', moshav_kibbutz_only: 'מושבים וקיבוצים' };
  var LOC_LABELS = { building: 'בבניין', unit: 'בנכס' };
  function advancedFromParams(params) {
    var get = function (k) { var v = params.get(k); return v === null ? '' : String(v).trim(); };
    var items = [], tests = [];
    var numOf = function (k) { var v = get(k); if (!v) return null; var n = Number(v); return isFinite(n) ? n : null; };
    var feats = get('features').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return SC.knownFeature ? SC.knownFeature(x) : !!x; });
    feats.forEach(function (code) {
      var lbl = (SC.FEATURE_LABELS && SC.FEATURE_LABELS[code]) || code;
      items.push({ params: { features: code }, label: lbl });
      tests.push(function (p) { return SC.hasFeatures(p, [code]); });
    });
    get('listing').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return ADV_LABELS[x]; }).forEach(function (code) {
      items.push({ params: { listing: code }, label: ADV_LABELS[code] });
      tests.push(function (p) {
        if (code === 'has_photo') return Array.isArray(p.images) && p.images.length > 0;
        if (code === 'has_price') return p.price !== null && p.price !== undefined;
        if (code === 'tour_3d') return /^http/i.test(p.tour_3d_url || '') || p.has_virtual_tour === true;
        return Array.isArray(p.features) && p.features.indexOf(code) >= 0;
      });
    });
    function range(lo, hi, field, label, unit, get) {
      var a = numOf(lo), b = numOf(hi);
      if (a === null && b === null) return;
      var o = {}; if (a !== null) o[lo] = a; if (b !== null) o[hi] = b;
      items.push({ params: o, label: label + ' ' + (a !== null && b !== null ? a.toLocaleString('he-IL') + '-' + b.toLocaleString('he-IL') : a !== null ? 'מ-' + a.toLocaleString('he-IL') : 'עד ' + b.toLocaleString('he-IL')) + unit });
      tests.push(function (p) {
        var v = get ? get(p) : (p[field] === null || p[field] === undefined || p[field] === '' ? null : Number(p[field]));
        return v !== null && isFinite(v) && (a === null || v >= a) && (b === null || v <= b);
      });
    }
    range('floorMin', 'floorMax', 'floor', 'קומה', '');
    range('sizeMin', 'sizeMax', 'size_sqm', 'שטח', ' מ״ר');
    range('ppsqmMin', 'ppsqmMax', null, 'מחיר למ״ר', ' ₪', function (p) {
      var price = Number(p.price), size = Number(p.size_sqm);
      if (!isFinite(price) || price <= 0) return null;
      if (p.price_unit === 'sqm') return price;
      return isFinite(size) && size > 0 ? Math.round(price / size) : null;
    });
    var cond = get('condition');
    if (/^[a-z_]{2,30}$/.test(cond)) { items.push({ params: { condition: cond }, label: 'מצב הנכס' }); tests.push(function (p) { return p.condition === cond; }); }
    var status = get('status');
    if (/^[a-z_]{2,30}$/.test(status)) { items.push({ params: { status: status }, label: 'סטטוס פרויקט' }); tests.push(function (p) { return p.project_status === status; }); }
    if (get('newOnly') === '1') { items.push({ params: { newOnly: '1' }, label: 'פרויקטים חדשים' }); tests.push(function (p) { return !!p.project_status || p.condition === 'new_from_contractor'; }); }
    if (get('soon') === '1') { items.push({ params: { soon: '1' }, label: 'כניסה מיידית' }); tests.push(function (p) { return p.move_in_soon === true; }); }
    var mv = get('moveIn');
    if (/^\d{4}-\d{2}-\d{2}$/.test(mv)) { items.push({ params: { moveIn: mv }, label: 'כניסה מ-' + mv }); tests.push(function (p) { return !!p.move_in_date && p.move_in_date >= mv; }); }
    [['restrooms', 'restrooms_location', 'שירותים'], ['storageAt', 'storage_location', 'מחסן'], ['mamadAt', 'mamad_location', 'ממ״ד']].forEach(function (x) {
      var v = get(x[0]);
      if (!LOC_LABELS[v]) return;
      var o = {}; o[x[0]] = v;
      items.push({ params: o, label: x[2] + ' ' + LOC_LABELS[v] });
      tests.push(function (p) { return p[x[1]] === v; });
    });
    var text = get('text').slice(0, 80);
    if (text) {
      items.push({ params: { text: text }, label: '"' + text + '"' });
      // ‏textHas: אותו כלל של שורת החיפוש - כתיב מלא וחסר ("העלייה" = "עלייה")
      tests.push(function (p) { return SC.textHas([p.title, p.street, p.address, p.city, p.neighborhood_name].join(' '), text); });
    }
    return { items: items, test: function (p) { return tests.every(function (t) { return t(p); }); } };
  }

  /* פרמטרים שהמשפט והסינון המתקדם כותבים. כל השאר (utm_*, gclid, fbclid,
     beta, src, dm_tab) נשאר בכתובת כשהיא מתעדכנת. */
  var URL_OWNED = {
    deal: 1, type: 1, ptype: 1, rooms: 1, minPrice: 1, maxPrice: 1, q: 1, hoods: 1, city: 1, ai: 1,
    features: 1, listing: 1, floorMin: 1, floorMax: 1, sizeMin: 1, sizeMax: 1,
    condition: 1, status: 1, moveIn: 1, soon: 1, text: 1,
    restrooms: 1, storageAt: 1, mamadAt: 1, ppsqmMin: 1, ppsqmMax: 1, newOnly: 1,
  };

  /* מחרוזת החיפוש נכתבת על הכתובת הקיימת בלי למחוק פרמטרים שאינם של החיפוש.
     ‏deal=sale שנבחר במפורש נשאר: מחיקה שלו מאבדת את הבחירה בחזרה מדף נכס
     כש-v10 כבוי. "למכירה" של טעינה אינה נכתבת כאן - זה #1110 (סיבת default).
     qs הוא הפלט של toParams (מקודד). מחזיר pathname + search + hash. */
  function applySearchToUrl(href, qs) {
    var url = new URL(href, 'https://shuknadlan.co.il/');
    var keep = [];
    var raw = url.search.charAt(0) === '?' ? url.search.slice(1) : url.search;
    if (raw) {
      raw.split('&').forEach(function (pair) {
        if (!pair) return;
        var key = pair.split('=')[0].replace(/\+/g, ' ');
        try { key = decodeURIComponent(key); } catch (e) { /* מפתח שבור נשאר */ }
        if (!URL_OWNED[key]) keep.push(pair);
      });
    }
    var parts = qs ? keep.concat(qs.split('&').filter(Boolean)) : keep;
    return url.pathname + (parts.length ? '?' + parts.join('&') : '') + url.hash;
  }

  var Core = {
    TYPES: TYPES, SHORT_MAX: SHORT_MAX, examplePhrases: examplePhrases, proExamplePhrases: proExamplePhrases, mixProExamples: mixProExamples, ROOM_BUCKETS: ROOM_BUCKETS, SLOT_ORDER: SLOT_ORDER, NEAR_KM: NEAR_KM,
    typeDef: typeDef, roomsLabel: roomsLabel, priceLabel: priceLabel, priceScale: priceScale,
    defaultState: defaultState, norm: norm, deriveAreas: deriveAreas, findArea: findArea,
    areaLabel: areaLabel, matches: matches, filter: filter, applyPatch: applyPatch,
    slotsFor: slotsFor, options: options, nextSlot: nextSlot, slotOrder: slotOrder, stepOf: stepOf,
    nextOpenSlot: nextOpenSlot, SLOT_TITLES: SLOT_TITLES, widenHint: widenHint, rollLabels: rollLabels,
    parse: parse, compileQuery: compileQuery, parsedNote: parsedNote, placeNote: placeNote, placeLink: placeLink, setPlaceAliases: setPlaceAliases, featuresNote: featuresNote, sentenceText: sentenceText,
    fromParams: fromParams, resolveArea: resolveArea, joinSpeech: joinSpeech, toParams: toParams, parseRooms: parseRooms,
    advancedFromParams: advancedFromParams, typesLabel: typesLabel, hoodsLabel: hoodsLabel, roomsInLabel: roomsInLabel,
    spokenNumbers: spokenNumbers, applySearchToUrl: applySearchToUrl,
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = Core; return; }

  /* ==========================================================================
     הממשק
     ========================================================================== */
  var doc = root.document;
  var MOBILE_MQ = '(max-width:759px)';


  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function fmtCount(n) { return Number(n).toLocaleString('he-IL'); }

  /* ‏mount({ ... }) - מחבר את הכרטיס שב-index.html. מחזיר API קטן שהדף
     משתמש בו: setProperties, setDrawn, setAi, setDeal, setType, reset, state. */
  function mount(opts) {
    var ids = function (id) { return doc.getElementById(id); };
    var card = ids('ssCard');
    if (!card) return null;
    // המשפט מוסתר בדף הבית (אוקטובר 2026): נשארים השדה החופשי והכפתור
    var freeOnly = card.classList.contains('ss-free-only');
    var sentenceEl = ids('ssSentence');
    var picker = ids('ssPicker');
    var pickerStep = ids('ssPickerStep');
    var pickerQ = ids('ssPickerQ');
    var pickerBar = ids('ssPickerBar');
    var optionsEl = ids('ssOptions');
    var form = ids('ssSmart');
    var input = ids('ssQuery');
    var goBtns = [].slice.call(doc.querySelectorAll('[data-ss-go]'));
    var countEls = [].slice.call(doc.querySelectorAll('[data-ss-count]'));
    var noteEl = ids('ssNote');
    var chipsEl = ids('ssChips');
    var emptyEl = ids('ssEmpty');
    var emptyText = ids('ssEmptyText');
    var emptyBtn = ids('ssEmptyBtn');
    var dock = ids('ssDock');
    var closeBtn = ids('ssPickerClose');
    var micBtn = ids('ssMic');
    var liveEl = ids('ssLive');

    var props = [];
    var aliasList = [];           // ‏neighborhood_aliases מהדף (‏setProperties)
    var cityAliasList = [];       // ‏city_aliases_public, כינויי עיר על city: ועל places
    var groupList = [];           // ‏city_groups_public, כינויי קבוצה על city:
    var lastMiss = '';            // שם שלא זוהה נרשם פעם אחת ברצף (‏onAreaMiss)
    var lastWordMiss = '';        // וכך גם מילה של מאפיין (‏onWordMiss)
    var areas = [];
    var loaded = false;
    var ctx = {
      marketLabel: opts.marketLabel || 'האזור',
      saleResidential: !!opts.saleResidential,   // ‏C4
      farmSplit: !!opts.farmSplit,               // ‏C3
      typeParam: !!opts.typeParam,               // ‏R5
      aiIds: null,
      inDrawn: null,
      near: null,
      canNear: !!(root.navigator && 'geolocation' in root.navigator),
    };
    var st = defaultState();
    var active = null;            // ה-slot שהבורר שלו פתוח
    var keyboardOpen = false;     // הבורר נפתח מהמקלדת → הפוקוס עובר אליו
    var parsedText = '';          // הטקסט שכבר פורש, כדי ש"הצג" לא יפרש אותו שוב
    var urlTouched = false;       // הכתובת נכתבת רק אחרי שינוי של הגולש/ת
    /* ה-slots שהגולש/ת כבר בחר/ה בהם. הראשון שעוד לא נבחר הוא "המילה הבאה"
       - היחיד שמתחלף. אף פעם לא שתי מילים מתחלפות בו זמנית. */
    var touched = {};
    var rollIndex = 0, rollSlot = null;
    var shownSlot = null;         // ה-slot שהבורר הציג בציור הקודם - לכיוון האנימציה
    var readyTimer = 0;
    var reduceMq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    var mq = root.matchMedia ? root.matchMedia(MOBILE_MQ) : { matches: false, addEventListener: function () {} };

    function track(name, params) {
      if (typeof opts.track === 'function') opts.track(name, params || {});
    }

    function results() { return filter(props, st, ctx); }

    function noMotion() {
      return reduceMq.matches || doc.documentElement.classList.contains('a11y-nomotion');
    }

    function hintSlot() {
      var list = slotsFor(st, areas, ctx);
      for (var i = 0; i < list.length; i++) if (!touched[list[i].slot]) return list[i].slot;
      return null;
    }

    /* ערך שהגיע מקישור אמיתי (עמוד חיפוש פופולרי, קישור ששותף) הוא בחירה:
       הוא מוצג קבוע, והמילה המתחלפת היא הראשונה שעוד לא נבחרה. כתובת שהדף
       עצמו כתב אינה מגיעה לכאן בכלל - היא מתחילה נקייה (initSentenceSearch
       ב-home.js), ולכן
       בכניסה רגילה המילה הראשונה היא זו שמתחלפת. מילה מתחלפת שיש לה ערך
       שמסנן הייתה מראה "לשכור" מעל מונה של נכסי מכירה. */
    function touchNonDefault() {
      var d = defaultState();
      if (st.deal !== d.deal) touched.deal = true;
      if (st.type !== d.type) touched.type = true;
      if (st.area !== d.area || st.city) touched.area = true;
      if (st.rooms) touched.rooms = true;
      if (st.priceMax !== null && st.priceMax !== undefined) touched.price = true;
    }

    /* ---------- ציור ---------- */
    function renderSentence() {
      var hadFocus = doc.activeElement && doc.activeElement.dataset && doc.activeElement.dataset.slot;
      sentenceEl.textContent = '';
      sentenceEl.appendChild(el('span', 'ss-lead', 'אני רוצה'));
      var hint = hintSlot();
      slotsFor(st, areas, ctx).forEach(function (s) {
        var seg = el('span', 'ss-seg' + (s.pre.length === 1 ? ' is-tight' : ''));
        if (s.pre) seg.appendChild(el('span', 'ss-pre', s.pre));
        var isNext = s.slot === hint && !active;
        var labels = isNext && loaded && !noMotion() ? rollLabels(s.slot, st, props, ctx, areas) : [];
        var b;
        if (labels.length >= 2) {
          /* כל התוויות באותו תא של grid: ה-slot מקבל את רוחב הארוכה שבהן,
             ולכן החילוף אינו מזיז את שאר המשפט. */
          if (rollSlot !== s.slot) { rollSlot = s.slot; rollIndex = 0; }
          b = el('button', 'ss-slot is-next is-rolling');
          var roll = el('span', 'ss-roll');
          roll.setAttribute('aria-hidden', 'true');
          labels.forEach(function (l, i) { roll.appendChild(el('span', 'ss-roll-item' + (i === rollIndex % labels.length ? ' is-on' : ''), l)); });
          b.appendChild(roll);
        } else {
          b = el('button', 'ss-slot' + (active === s.slot ? ' is-active' : '') + (isNext ? ' is-next' : ''), s.value);
        }
        /* סמן הלחיצה מוביל את המשפט: הוא יושב על המילה הבאה, ואחרי כל בחירה
           עובר לבאה אחריה, עד סוף המשפט. גולשים קראו את המשפט כטקסט מתחלף
           לקישוט ולא הבינו שהמילים נלחצות. בכל טעינה הוא מתחיל מחדש. */
        if (isNext && loaded && !noMotion()) b.appendChild(tapCursor());
        b.type = 'button';
        b.dataset.slot = s.slot;
        b.setAttribute('aria-haspopup', 'listbox');
        b.setAttribute('aria-expanded', String(active === s.slot));
        b.setAttribute('aria-controls', 'ssOptions');
        b.setAttribute('aria-label', SLOT_NAMES[s.slot] + ': ' + s.value + (isNext ? ' - לחצו לבחירה' : ''));
        seg.appendChild(b);
        sentenceEl.appendChild(seg);
        /* שבירת שורה אחרי האזור - בטלפון בלבד (‏‎.ss-break‎ ב-CSS): "עם N
           חדרים" ו"בתקציב" יורדים יחד לשורה האחרונה, במקום שהחדרים ייתלו
           בסוף שורת האזור והתקציב יישאר לבד מתחתיה. */
        if (s.slot === 'area') sentenceEl.appendChild(el('span', 'ss-break'));
      });
      if (hadFocus) {
        var again = sentenceEl.querySelector('[data-slot="' + hadFocus + '"]');
        if (again) again.focus();
      }
    }

    /* חץ עכבר עם "קרני לחיצה" - ‏aria-hidden, ה-aria-label של ה-slot כבר
       אומר "לחצו לבחירה". האנימציה עצמה ב-CSS (‏.ss-tap ב-index.html). */
    function tapCursor() {
      var wrap = el('span', 'ss-tap');
      wrap.setAttribute('aria-hidden', 'true');
      wrap.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
        '<g class="ss-tap-rays" stroke-width="2"><path d="M14 4.1 12 6"/><path d="m5.1 8-2.9-.8"/><path d="m6 12-1.9 2"/><path d="M7.2 2.2 8 5.1"/></g>' +
        '<path class="ss-tap-arrow" stroke-width="1.6" d="M9.04 9.69a.5.5 0 0 1 .65-.65l11 4.5a.5.5 0 0 1-.07.95l-4.35 1.04a1 1 0 0 0-.74.74l-1.04 4.35a.5.5 0 0 1-.95.07z"/>' +
        '</svg>';
      return wrap;
    }

    /* המעבר בין שלבים: קדימה התוכן נכנס משמאל (כיוון הקריאה ב-RTL), אחורה
       מימין, ובפתיחה ראשונה - דהייה קצרה. המחלקה מוסרת ומוחזרת כדי
       שהאנימציה תרוץ מחדש בכל שלב. */
    function animateStep(kind) {
      picker.classList.remove('is-step-fwd', 'is-step-back', 'is-step-open');
      if (noMotion()) return;
      void picker.offsetWidth;
      picker.classList.add('is-step-' + kind);
    }

    /* ---------- מיקום הבורר ----------
       בטלפון הבורר בזרימה, צמוד מתחת למשפט (ה-CSS עושה הכול). מ-760px הוא
       popover מוחלט בתוך הכרטיס: ממורכז מתחת למילה הפעילה ככל שהכרטיס
       מאפשר, והחץ שבראשו (‏--ss-arrow-x) מצביע על מרכז המילה. במעבר שלב
       ה-left/top מקבלים transition, ולכן ה-popover "מחליק" אל המילה הבאה;
       בפתיחה הוא מונח במקום בלי מעבר (‏is-placing).
       ‏.hero הוא overflow:hidden בגובה קבוע, ולכן גובה הרשימה נחתך לפי מה
       שנשאר עד תחתיתו - אחרת אפשרויות של רשימת שכונות ארוכה נעלמות. */
    var POP_W = 440, POP_GUTTER = 12;
    function placePicker(fresh) {
      if (mq.matches) {
        ['left', 'top', 'width', '--ss-arrow-x'].forEach(function (p) { picker.style.removeProperty(p); });
        optionsEl.style.removeProperty('max-height');
        return;
      }
      var slotBtn = sentenceEl.querySelector('[data-slot="' + active + '"]');
      if (!slotBtn) return;
      var cr = card.getBoundingClientRect();
      var sr = slotBtn.getBoundingClientRect();
      var w = Math.min(POP_W, cr.width - POP_GUTTER * 2);
      var center = sr.left + sr.width / 2 - cr.left;
      var left = Math.max(POP_GUTTER, Math.min(center - w / 2, cr.width - w - POP_GUTTER));
      if (fresh) picker.classList.add('is-placing');
      picker.style.width = w + 'px';
      picker.style.left = left + 'px';
      picker.style.top = (sr.bottom - cr.top + 14) + 'px';
      picker.style.setProperty('--ss-arrow-x', Math.max(18, Math.min(center - left, w - 18)) + 'px');
      var clip = card.closest('.hero');
      var floor = clip ? clip.getBoundingClientRect().bottom : root.innerHeight;
      var chrome = picker.offsetHeight - optionsEl.offsetHeight;
      optionsEl.style.maxHeight = Math.max(140, Math.min(320, floor - sr.bottom - 14 - chrome - 12)) + 'px';
      if (fresh) { void picker.offsetWidth; picker.classList.remove('is-placing'); }
    }

    function renderPicker() {
      if (!active) {
        picker.hidden = true;
        card.classList.remove('has-picker');
        picker.classList.remove('is-step-fwd', 'is-step-back', 'is-step-open');
        shownSlot = null;
        return;
      }
      var step = stepOf(active, st);
      var stepText = 'שלב ' + step.index + ' מתוך ' + step.total;
      pickerStep.textContent = stepText;
      pickerQ.textContent = SLOT_TITLES[active];
      if (pickerBar) pickerBar.style.width = Math.round(step.index / step.total * 100) + '%';
      optionsEl.setAttribute('aria-label', stepText + ': ' + SLOT_TITLES[active]);
      optionsEl.textContent = '';
      var opts2 = options(active, st, props, ctx, areas);
      var selIndex = 0;
      opts2.forEach(function (o, i) {
        var b = el('button', 'ss-opt' + (o.selected ? ' is-selected' : '') + (loaded && o.count === 0 ? ' is-zero' : '') +
          (String(o.label).length > 15 ? ' is-wide' : ''));
        b.type = 'button';
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', String(!!o.selected));
        b.tabIndex = -1;
        b.appendChild(el('span', 'ss-opt-label', o.label));
        if (loaded && o.count !== null && o.count !== undefined && !o.selected) {
          b.appendChild(el('span', 'ss-opt-count', fmtCount(o.count)));
          b.setAttribute('aria-label', o.label + ', ' + o.count + ' נכסים');
        }
        b._ssValue = o.value;
        if (o.selected) selIndex = i;
        optionsEl.appendChild(b);
      });
      var all = optionsEl.children;
      if (all[selIndex]) all[selIndex].tabIndex = 0;
      var fresh = picker.hidden;
      picker.hidden = false;
      card.classList.add('has-picker');
      if (active !== shownSlot) {
        var order = slotOrder(st);
        animateStep(fresh || !shownSlot ? 'open' : order.indexOf(active) > order.indexOf(shownSlot) ? 'fwd' : 'back');
        shownSlot = active;
      }
      placePicker(fresh);
      /* ‏preventScroll: ‏.hero הוא overflow:hidden, ו-focus() רגיל גולל גם
         מכל כזה כדי להביא את האפשרות לתצוגה - כל התוכן של ה-hero היה קופץ. */
      if (keyboardOpen && all[selIndex]) all[selIndex].focus({ preventScroll: true });
    }

    function renderCount() {
      var n = results().length;
      countEls.forEach(function (c) { c.textContent = loaded ? fmtCount(n) : ''; });
      goBtns.forEach(function (b) {
        b.setAttribute('aria-label', loaded ? 'הצג ' + n + ' נכסים' : 'הצג נכסים');
      });
      if (liveEl && loaded) liveEl.textContent = n === 1 ? 'נכס אחד תואם' : n + ' נכסים תואמים';

      var hint = loaded && n === 0 ? widenHint(st, props, ctx) : null;
      if (emptyEl) {
        emptyEl.hidden = !(loaded && n === 0);
        if (loaded && n === 0) {
          emptyText.textContent = hint
            ? 'אין כרגע התאמה מדויקת. ' + hint.text + ' יש ' + (hint.count === 1 ? 'נכס אחד' : fmtCount(hint.count) + ' נכסים') + '.'
            : 'אין כרגע נכסים שמתאימים לחיפוש הזה.';
          emptyBtn.hidden = !hint;
          if (hint) { emptyBtn.textContent = hint.action; emptyBtn._ssHint = hint; }
        }
      }
    }

    function render() {
      renderSentence();
      renderPicker();
      renderCount();
    }

    /* ---------- שינוי מצב ---------- */
    function commitUrl() {
      if (!urlTouched || !root.history || !root.history.replaceState) return;
      try {
        var qs = toParams(st, areas, ctx);
        /* המאפיינים (‏"עם ממ״ד") אינם חלק מהמשפט, והדף כותב אותם (‏opts.urlExtra).
           בלעדיהם חזרה מדף נכס פתחה את אותו חיפוש בלי ממ״ד, והוצגו דירות בלעדיו. */
        var extraQs = ctx.extra && typeof opts.urlExtra === 'function' ? opts.urlExtra() : '';
        if (extraQs) qs = qs ? qs + '&' + extraQs : extraQs;
        var next = applySearchToUrl(root.location.href, qs);
        var here = root.location.pathname + root.location.search + root.location.hash;
        if (next === here) return;
        root.history.replaceState(root.history.state, '', next);
      } catch (e) { /* דפדפן שחוסם היסטוריה - החיפוש עדיין עובד */ }
    }

    function change(patch, reason) {
      var prev = st;
      st = applyPatch(st, patch);
      if (prev.area === 'drawn' && st.area !== 'drawn' && typeof opts.onLeaveDrawn === 'function') opts.onLeaveDrawn();
      /* ‏'default' - שינוי שהקוד עושה בטעינה ולא הגולש/ת - אינו נכתב לכתובת. עד 1.11 "למכירה" שסומנה
         בטעינה נכתבה, ו"חזרה" לדף הבית נטענה כדף הנחיתה /?deal=sale וגללה לתוצאות */
      if (reason !== 'init' && reason !== 'default') urlTouched = true;
      commitUrl();
      render();
      if (loaded && typeof opts.onChange === 'function') opts.onChange(results(), st, reason || 'change');
    }

    function open(slot, viaKeyboard) {
      keyboardOpen = !!viaKeyboard;
      active = slot;
      render();
      if (slot) track('search_slot_open', { slot: slot });
    }

    function close(returnFocus) {
      var was = active;
      active = null;
      keyboardOpen = false;
      render();
      if (returnFocus && was) {
        var b = sentenceEl.querySelector('[data-slot="' + was + '"]');
        if (b) b.focus({ preventScroll: true });
      }
    }

    function pick(value) {
      var slot = active;
      var patch = {};
      if (slot === 'deal') patch.deal = value;
      else if (slot === 'type') patch.type = value;
      else if (slot === 'rooms') patch.rooms = value;
      else if (slot === 'price') patch.priceMax = value;
      else if (slot === 'area') {
        if (value === 'near') { locateNear(); return; }
        patch.area = value;
      }
      touched[slot] = true;
      advance(slot, patch, keyboardOpen);
      /* ‏option ולא value: ‏value שמור ב-GA4 לערך כספי (המרות). מפתח של
         אפשרות ולא טקסט - שם שכונה נשלח כ-'area' בלבד. */
      track('search_slot_select', { slot: slot, option: slot === 'area' ? (value === 'all' ? 'all' : 'area') : String(value) });
    }

    /* ---------- הזרימה האוטומטית ----------
       בחירה אינה סוגרת את הבורר: הוא עובר מיד לשלב הבא שעוד לא נבחר
       (‏nextOpenSlot), בציור אחד - המשפט מתעדכן והבורר של השלב הבא נפתח
       באותה מסגרת. בגרסה הקודמת הבורר נסגר אחרי כל בחירה, והגולש/ת נדרש/ה
       למצוא ולהקיש בעצמו/ה את המילה הבאה; בטלפון רבים עצרו שם.
       מהמקלדת הפוקוס עובר לאפשרות הנבחרת בשלב הבא, ו-Enter ממשיך.
       ‏search_slot_open אינו נדחף במעבר אוטומטי: הוא מודד פתיחה *יזומה*
       של מילה (ראו סמן הלחיצה). ‏search_slot_select נדחף בכל בחירה. */
    function advance(slot, patch, viaKeyboard) {
      var next = nextOpenSlot(slot, applyPatch(st, patch), touched);
      active = next;
      keyboardOpen = !!(next && viaKeyboard);
      change(patch, 'slot');
      if (next) {
        var step = stepOf(next, st);
        if (liveEl) liveEl.textContent = 'שלב ' + step.index + ' מתוך ' + step.total + ': ' + SLOT_TITLES[next] + '. ' + liveEl.textContent;
      } else {
        finishFlow(slot);
      }
    }

    /* סוף הזרימה: הבורר סגור, והפוקוס עובר לכפתור "הצג N נכסים" הגלוי -
       בכרטיס בדסקטופ, בפאנל התחתון בטלפון - עם פעימה קצרה של הזהב. לא
       שולחים לתוצאות אוטומטית: בטלפון "הצג" פותח את המפה המלאה, וזו החלטה
       של הגולש/ת. ‏getClientRects ולא offsetParent - הפאנל הוא position:fixed. */
    function finishFlow(slot) {
      var btn = goBtns.filter(function (b) { return b.getClientRects().length > 0; })[0];
      if (!btn) {
        /* אין כפתור גלוי (בטלפון כשהמפה נכשלה הפאנל מוסתר) - הפוקוס חוזר
           למילה, ולא נופל ל-body */
        var s = sentenceEl.querySelector('[data-slot="' + slot + '"]');
        if (s) s.focus({ preventScroll: true });
        return;
      }
      btn.focus({ preventScroll: true });
      if (liveEl) liveEl.textContent = liveEl.textContent + '. אפשר להציג את התוצאות';
      if (noMotion()) return;
      goBtns.forEach(function (b) { b.classList.remove('is-ready'); });
      void btn.offsetWidth;
      btn.classList.add('is-ready');
      root.clearTimeout(readyTimer);
      readyTimer = root.setTimeout(function () { btn.classList.remove('is-ready'); }, 2400);
    }

    /* ‏"📍 לידי": מיקום מהדפדפן, רק בלחיצה (ראו assets/near-me.js - אותם
       נימוקים). מי שנמצא/ת בשוק אחר עובר/ת אליו דרך הכפתור הקיים של
       near-me.js, שיודע לשמור את הבחירה ולנווט; מי שנמצא/ת כאן מקבל/ת את
       הנכסים ברדיוס NEAR_KM. הקואורדינטות נשמרות בזיכרון בלבד. */
    function locateNear() {
      var say = function (t) { if (noteEl) noteEl.textContent = t; };
      if (!ctx.canNear) return;
      say('מאתרים את המיקום שלך...');
      root.navigator.geolocation.getCurrentPosition(function (pos) {
        var here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        var M = root.ShukMarkets, C = root.CityContext;
        var m = M && M.locate ? M.locate(here.lat, here.lng, false) : null;
        var cur = C && C.market ? C.market() : null;
        if (m && cur && m.slug !== cur.slug) {
          var nearBtn = doc.getElementById('heroNearBtn');
          if (nearBtn && !nearBtn.hidden) { nearBtn.click(); return; }
        }
        ctx.near = here;
        var n = filter(props, applyPatch(st, { area: 'near' }), ctx).length;
        say(n ? 'הבנתי: נכסים ברדיוס ' + NEAR_KM + ' ק״מ ממך' : 'אין כרגע נכסים ברדיוס ' + NEAR_KM + ' ק״מ ממך - אפשר להרחיב את האזור.');
        touched.area = true;
        if (active === 'area') advance('area', { area: 'near' }, keyboardOpen);
        else change({ area: 'near' }, 'slot');
      }, function (err) {
        say(err && err.code === 1
          ? 'לא התקבלה הרשאה למיקום. אפשר לאשר אותה בהגדרות הדפדפן ולנסות שוב.'
          : 'לא הצלחנו לאתר את המיקום כרגע. אפשר לנסות שוב בעוד רגע.');
      }, { enableHighAccuracy: false, maximumAge: 600000, timeout: 12000 });
    }

    /* ---------- עיר משוק אחר ----------
       ‏"דירה במגדל העמק" באתר של עפולה: הדף טוען (‏opts.loadPlace) את
       הנכסים הפעילים של העיר הזו ומוסיף אותם ל-props בסימון ‏_away -
       הם עונים רק לחיפוש של העיר שלהם (‏matches), ולא נוגעים במלאי של
       השוק. עיר אחת בכל פעם: חיפוש של עיר אחרת מחליף אותם. */
    var awayFor = null;
    /* ‏done נקרא אחרי שהנכסים כבר ב-props - והקורא הוא שמחיל את השינוי,
       כדי שהמונה והמפה לא יקפצו קודם לאפס (ו-noteSentenceZero בדף לא
       ירשום חיפוש ריק שלא היה). */
    var awayTried = null;   // העיר שהטעינה שלה הסתיימה (גם בכשל): עד אז אין מה לומר עליה
    /* האזור הנוכחי הוא עיר של שוק אחר (‏null אם לא) */
    function awayPlace() {
      if (!st.area || st.area.indexOf('text:') !== 0) return null;
      var name = st.area.slice(5), pl = findPlace(norm(name), opts.places);
      return pl && !pl.here && norm(pl.name) === norm(name) ? pl : null;
    }
    /* מה לומר על החיפוש בעיר הזו ולאן לקשר - לשורה "הבנתי" ולרצועה שמעל
       התוצאות, מאותו מקום. מהמצב ולא מההקלדה, ולכן גם ‎?q=‎ מקישור מקבל אותו. */
    function awayInfo() {
      var pl = awayPlace();
      if (!pl || awayTried !== pl.name) return null;
      var n = results().length;
      return { text: placeNote(pl, n, ctx.marketLabel), link: placeLink(pl, n, st, areas, ctx) };
    }
    var awaySeq = 0;   // תשובה של עיר קודמת שחזרה באיחור אינה דורסת את האחרונה
    function loadAway(pl, done) {
      var seq = ++awaySeq;
      var fin = function () { if (seq === awaySeq) awayTried = pl.name; done(); };
      if (awayFor === pl.name || typeof opts.loadPlace !== 'function') { fin(); return; }
      Promise.resolve(opts.loadPlace(pl)).then(function (list) {
        if (seq !== awaySeq) return;
        props = props.filter(function (p) { return !p._away; }).concat((list || []).map(function (p) {
          return assign(p, { _away: true });
        }));
        awayFor = pl.name;
      }, function () { /* רשת - נשארים עם אפס, והשורה אומרת "אין כרגע" */ }).then(fin);
    }

    /* ---------- השדה החכם ---------- */
    var parsedFieldsLast = '';

    /* מה שפוענח, כשבבים מתחת לשדה (6.11.2026; ההשראה: "Jerusalem · 3 rooms ·
       up to $626,100" אחרי חיפוש ב-Eretzly, ושבב העיר במדלן). השורה "הבנתי"
       נשארת כמו שהיא (החיפוש הקולי קורא אותה); השבבים הם אותן תוויות
       (‏fieldLabel), ולחיצה על שבב פותחת את הבורר של אותו שדה במשפט - "תקנו
       כאן". מאפיין ("עם ממ״ד") הוא שבב בלי בורר, כמו בסינון המתקדם. */
    function renderChips(fields, stFor, feats) {
      if (!chipsEl) return;
      chipsEl.textContent = '';
      var n = 0;
      (fields || []).forEach(function (s) {
        var label = fieldLabel(s, stFor, areas, ctx);
        if (!label) return;
        var b = doc.createElement('button');
        b.type = 'button';
        b.className = 'ss-chip';
        b.setAttribute('data-chip-slot', s);
        b.title = 'שינוי';
        b.textContent = label;
        chipsEl.appendChild(b); n++;
      });
      (feats || []).forEach(function (f) {
        var c = doc.createElement('span');
        c.className = 'ss-chip is-feature';
        c.textContent = SC.featuresNote([f]);
        chipsEl.appendChild(c); n++;
      });
      chipsEl.hidden = !n;
    }
    if (chipsEl) chipsEl.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-chip-slot]');
      if (!b) return;
      open(b.getAttribute('data-chip-slot'), false);
      var slotBtn = sentenceEl && sentenceEl.querySelector('[data-slot="' + b.getAttribute('data-chip-slot') + '"]');
      if (slotBtn && slotBtn.scrollIntoView) slotBtn.scrollIntoView({ block: 'nearest' });
    });

    function runParse() {
      var text = (input.value || '').trim();
      parsedText = text;
      if (!text) { renderChips([], st, []); return false; }
      // אותו פענוח לשדה החכם כאן ולחיפוש בנכסים ב-CRM (‏compileQuery, למעלה)
      var cq = compileQuery(text, st, areas, props, ctx, opts.places);
      var res = cq.res, fields = cq.fields, patch = cq.patch;
      active = null;
      keyboardOpen = false;
      /* המאפיינים - דרך הדף, כמו הסינון המתקדם. נקרא גם עם רשימה ריקה, כדי
         שמאפיין מהחיפוש הקודם לא יישאר בשקט על החיפוש הבא. */
      var feats = res.features || [];
      // אחרי שהמשפט כבר עודכן - הדף קורא ממנו את הלשונית (מגורים/מסחרי)
      var applyFeats = function () { if (typeof opts.onFeatures === 'function') opts.onFeatures(feats); };
      var featNote = feats.length ? ' · ' + featuresNote(feats) : '';
      var pl = res.place && patch.area === 'text:' + res.place.name ? res.place : null;
      if (fields.length && pl && !pl.here) {
        fields.forEach(function (f) { touched[f] = true; });
        var heardAway = 'הבנתי: ' + parsedNote(fields, applyPatch(st, patch), areas, ctx);
        heardAway += featNote;
        noteEl.textContent = heardAway + '. ' + placeNote(pl, null);
        renderChips(fields, applyPatch(st, patch), feats);
        awayPending = true;
        loadAway(pl, function () {
          awayPending = false;
          if (parsedText !== text) { submitAfterAway = false; return; }   // הגולש/ת כבר כתב/ה משהו אחר
          change(patch, 'freetext');
          applyFeats();
          var aw = awayInfo() || { text: placeNote(pl, 0), link: null };
          noteEl.textContent = heardAway + '. ' + aw.text;
          // הקישור הוא ילד של השורה, ולכן כל textContent הבא מנקה אותו יחד איתה
          if (aw.link) {
            var a = document.createElement('a');
            a.href = aw.link.href;
            a.textContent = aw.link.text;
            a.className = 'ss-note-link';
            noteEl.appendChild(document.createTextNode(' · '));
            noteEl.appendChild(a);
          }
          if (submitAfterAway) { submitAfterAway = false; finishSubmit(); }
        });
      } else if (fields.length) {
        fields.forEach(function (f) { touched[f] = true; });
        change(patch, 'freetext');
        applyFeats();
        var heard = 'הבנתי: ' + parsedNote(fields, st, areas, ctx) + featNote;
        noteEl.textContent = heard + (pl && !filter(props, st, ctx).length ? '. ' + placeNote(pl, 0) : '');
        renderChips(fields, st, feats);
      } else if (feats.length) {
        applyFeats();
        render();
        noteEl.textContent = 'הבנתי: ' + featuresNote(feats);
        renderChips([], st, feats);
      } else {
        applyFeats();
        render();
        renderChips([], st, []);
        if (freeOnly) {
          var ex = examplePhrases(areas, mq.matches)[0];
          noteEl.textContent = 'לא זיהיתי - נסו לכתוב סוג נכס, אזור או תקציב' + (ex ? ', למשל: ' + ex : '');
        } else {
          noteEl.textContent = 'לא זיהיתי - נסו לבחור במשפט למעלה';
        }
      }
      /* שם מקום שלא זוהה ("דירה ביוקה פארק") - לדוח "שמות שלא זוהו" במסד, ומשם
         מנהל/ת מאשר/ת אותו ככינוי והוא נלמד כאן ובבוטים (‏docs/search-core.md). */
      if (!('area' in patch) && !res.place) {
        var miss = SC.areaCandidate(text, { exclude: [areas.mainCity], whole: !fields.length && !feats.length });
        if (miss && noteEl && fields.length + feats.length) {
          // לא בשקט: מי שכתב/ה מקום צריך/ה לדעת שהחיפוש אינו מצומצם אליו
          noteEl.textContent += ' · את "' + miss + '" לא זיהיתי, אז מחפשים ב' + areaLabel('all', areas, ctx);
        }
        if (miss && miss !== lastMiss && typeof opts.onAreaMiss === 'function') {
          lastMiss = miss;
          opts.onAreaMiss(miss, filter(props, st, ctx).length, areas.mainCity || '');
        }
      }
      /* מאפיין שלא זוהה ("דירה עם גינה") - אותה לולאה, לדוח "מילים שלא זוהו"
         (‏SC.featureCandidate, ‏docs/search-core.md). גם הוא לא בשקט. */
      var wordMiss = SC.featureCandidate(text);
      if (wordMiss) {
        if (noteEl && fields.length + feats.length) noteEl.textContent += ' · את "' + wordMiss + '" אין לי איך לסנן';
        if (wordMiss !== lastWordMiss && typeof opts.onWordMiss === 'function') {
          lastWordMiss = wordMiss;
          opts.onWordMiss('feature', wordMiss, areas.mainCity || '');
        }
      }
      parsedFieldsLast = fields.concat(feats.length ? ['features'] : []).join(',');
      track('search_freetext_submit', { parsed_fields: parsedFieldsLast || 'none', field_count: fields.length, source: querySource });
      return fields.length > 0 || feats.length > 0;
    }

    /* ‏"דירה במגדל העמק" + Enter: התוצאות מוצגות רק אחרי שהנכסים של העיר
       הגיעו, ולא על המצב הקודם (כל הדירות בשוק). */
    var awayPending = false, submitAfterAway = false;
    function submit() {
      if ((input.value || '').trim() && input.value.trim() !== parsedText) runParse();
      if (awayPending) { submitAfterAway = true; return; }
      finishSubmit();
    }

    function finishSubmit() {
      active = null;
      keyboardOpen = false;
      render();
      var list = results();
      track('search_submit', { result_count: list.length, source: querySource });
      if (typeof opts.onSubmit === 'function') opts.onSubmit(list, st);
    }

    /* ---------- אירועים ---------- */
    sentenceEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-slot]');
      if (!b) return;
      var slot = b.dataset.slot;
      /* ‏detail===0 הוא Enter/רווח על הכפתור - אז הפוקוס עובר לבורר */
      if (active === slot) close(false); else open(slot, e.detail === 0);
    });
    sentenceEl.addEventListener('keydown', function (e) {
      var b = e.target.closest('[data-slot]');
      if (!b) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); open(b.dataset.slot, true); }
      if (e.key === 'Escape' && active) { e.preventDefault(); close(true); }
    });

    optionsEl.addEventListener('click', function (e) {
      var b = e.target.closest('.ss-opt');
      if (!b) return;
      if (e.detail === 0) keyboardOpen = true;
      pick(b._ssValue);
    });
    optionsEl.addEventListener('keydown', function (e) {
      var items = [].slice.call(optionsEl.children);
      var i = items.indexOf(doc.activeElement);
      var go = function (j) {
        if (!items.length) return;
        j = (j + items.length) % items.length;
        items.forEach(function (x) { x.tabIndex = -1; });
        items[j].tabIndex = 0;
        items[j].focus();
      };
      /* ‏RTL: החץ הימני הוא "אחורה" */
      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); go(i + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); go(i - 1); }
      else if (e.key === 'Home') { e.preventDefault(); go(0); }
      else if (e.key === 'End') { e.preventDefault(); go(items.length - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    });
    if (closeBtn) closeBtn.addEventListener('click', function () { close(true); });

    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && active && !card.contains(e.target) && !(dock && dock.contains(e.target))) close(false);
    });
    /* לחיצה מחוץ לכרטיס סוגרת את הבורר בדסקטופ. בטלפון הבורר בפאנל התחתון
       נסגר רק מ"סגור" או מבחירה - גלילה של המפה היא לא "התחרטתי". */
    doc.addEventListener('click', function (e) {
      if (!active || mq.matches) return;
      /* ‏isConnected: הלחיצה שפתחה את הבורר מגיעה לכאן אחרי שהמשפט צויר
         מחדש, כלומר הכפתור שנלחץ כבר אינו בדף - והוא אינו "מחוץ לכרטיס". */
      if (!e.target.isConnected || card.contains(e.target)) return;
      close(false);
    });

    /* ‏Enter בשדה מפרש את הטקסט ומעדכן את המשפט - הוא לא "הצג". בשליחה
       מרומזת (Enter) הדפדפן מדווח את כפתור הזהב כ-submitter, ולכן בלי
       הסימון הזה כל Enter היה פותח את התוצאות ואת התצוגה המפוצלת. */
    var enterSubmit = false;
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') enterSubmit = true; });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fromButton = !enterSubmit && e.submitter && e.submitter.hasAttribute('data-ss-go');
      enterSubmit = false;
      if (fromButton) { submit(); return; }
      /* בלי משפט על המסך (‏.ss-free-only) אין מה "לבדוק לפני שמציגים": Enter
         שזיהה משהו מציג את התוצאות מיד. במשפט המלא Enter רק ממלא אותו. */
      if (freeOnly) { if (runParse()) submit(); return; }
      runParse();
    });
    goBtns.forEach(function (b) {
      if (b.form === form) return;           // הכפתור שבתוך הטופס נתפס ב-submit
      b.addEventListener('click', submit);
    });
    if (emptyBtn) emptyBtn.addEventListener('click', function () {
      var h = emptyBtn._ssHint;
      if (!h) return;
      track('search_empty_widen', { slot: h.slot });
      if (h.slot === 'extra') { if (typeof opts.onClearExtra === 'function') opts.onClearExtra(); return; }
      change(h.patch, 'widen');
    });

    /* ---------- חיפוש קולי (R8, אושר בידי תומר 28.10.2026) ----------
       לחיצה אחת מתחילה; הטיימר שלנו מסיים 1.6 שניות אחרי המילה האחרונה; לחיצה נוספת
       מסיימת מוקדם; ✕ (או Esc, או מעבר לשונית) מבטל בלי לחפש. אין "החזקה": היא לא
       קיימת בחיפוש (Google, YouTube, Airbnb), ‏continuous=false סגר את ההקלטה גם
       כשהאצבע עוד על הכפתור, והתחלה ב-pointerdown אינה מחווה מוכרת ב-iOS. ‏click בלבד -
       אותו מסלול גם למקלדת ולקורא מסך. התוצאה עוברת באותו מסלול כמו Enter
       (‏opts.onQuery - מספר מודעה, בעלי מקצוע), והתמלול לא נשלח לשום מקום.
       הנוסח: גבריאלה (קשר עם לקוחות). ‏docs/sentence-search.md, "חיפוש קולי". */
    var Rec = root.SpeechRecognition || root.webkitSpeechRecognition;
    var voiceOn = false;            // הטייפר (למטה) לא רץ בזמן הקשבה
    var typerApi = null;
    var querySource = 'typed';      // ‏source באירועי החיפוש
    var VOICE_OFF_KEY = 'ss_voice_off';
    var UA = root.navigator ? root.navigator.userAgent || '' : '';
    var IN_APP = /FBAN|FBAV|Instagram|Line\/|TikTok|Snapchat/i.test(UA);
    var IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && root.navigator && root.navigator.maxTouchPoints > 1);
    var IOS_SAFARI = IOS && /Safari\//.test(UA) && !/CriOS|FxiOS|EdgiOS|GSA\//.test(UA) && !IN_APP;
    var WEBKIT = /AppleWebKit/.test(UA) && !/Chrome|Chromium|CriOS|Edg\//.test(UA);
    var uaClass = IN_APP ? 'in_app' : IOS_SAFARI ? 'ios_safari' : IOS ? 'ios_other' : WEBKIT ? 'webkit' : 'chromium';
    var VOICE = {
      wait: 'רגע…',
      perm: 'הדפדפן יבקש אישור למיקרופון. אנחנו לא שומרים את ההקלטה.',
      hearing: 'מקשיבים… לחיצה נוספת מסיימת',
      busy: 'מחפשים…',
      none: 'לא שמענו כלום. אפשר לנסות שוב או לכתוב בשדה.',
      cancel: 'החיפוש הקולי בוטל.',
      denied: 'אין אישור למיקרופון. אפשר לאשר אותו בהגדרות האתר בדפדפן, או לכתוב בשדה.',
      browser: 'בדפדפן הזה החיפוש הקולי לא זמין. אפשר לפתוח את האתר ב-Chrome או ב-Safari, או לכתוב בשדה.',
      iphone: 'כדי לחפש בקול באייפון צריך להפעיל את ההכתבה בהגדרות המקלדת. בינתיים אפשר לכתוב בשדה.',
      nomic: 'לא מצאנו מיקרופון במכשיר. אפשר לכתוב בשדה.',
      network: 'אין חיבור לשירות הזיהוי כרגע. אפשר לנסות שוב או לכתוב בשדה.',
      other: 'החיפוש הקולי לא עבד הפעם. אפשר לנסות שוב או לכתוב בשדה.'
    };
    var VOICE_SILENCE = 1600, VOICE_NO_SPEECH = 6000, VOICE_MAX = 12000, VOICE_WATCHDOG = 4000;
    function sessFlag(k, v) { try { if (v === undefined) return root.sessionStorage.getItem(k); root.sessionStorage.setItem(k, v); } catch (e) { return null; } }
    if (micBtn) {
      if (!Rec || sessFlag(VOICE_OFF_KEY)) micBtn.hidden = true;
      else {
        micBtn.hidden = false;
        micBtn.setAttribute('aria-pressed', 'false');
        // ✕ בזמן הקשבה - במקום כפתור הסינון שלידו (‏.is-voice על הכרטיס)
        var cancelBtn = doc.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'ss-mic-cancel';
        cancelBtn.hidden = true;
        cancelBtn.setAttribute('aria-label', 'ביטול החיפוש הקולי');
        cancelBtn.textContent = '✕';
        micBtn.parentNode.insertBefore(cancelBtn, micBtn.nextSibling);
        // הודעה לקורא מסך על התוצאה (‏noteEl כבר מציג את "שמענו")
        var srEl = doc.createElement('span');
        srEl.className = 'ss-sr';
        srEl.setAttribute('aria-live', 'polite');
        srEl.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
        card.appendChild(srEl);

        var permState = 'unknown';
        try {
          if (root.navigator.permissions && root.navigator.permissions.query) {
            root.navigator.permissions.query({ name: 'microphone' }).then(function (r) {
              permState = r.state;
              r.onchange = function () { permState = r.state; };
            }, function () {});
          }
        } catch (e) { /* לא נתמך */ }

        var vs = null;   // ההקלטה הפעילה
        var buzz = function () { try { if (root.navigator.vibrate) root.navigator.vibrate(10); } catch (e) {} };
        var setNote = function (t) { if (noteEl) noteEl.textContent = t; };
        var uiOn = function () {
          voiceOn = true;
          micBtn.classList.add('is-listening');
          micBtn.setAttribute('aria-pressed', 'true');
          card.classList.add('is-voice');
          cancelBtn.hidden = false;
          if (typerApi) typerApi.clear();
          input.setAttribute('placeholder', 'מקשיבים…');
        };
        var uiOff = function () {
          voiceOn = false;
          micBtn.classList.remove('is-listening', 'is-busy');
          micBtn.setAttribute('aria-pressed', 'false');
          card.classList.remove('is-voice');
          input.classList.remove('is-interim');
          cancelBtn.hidden = true;
          placeholder();
          if (typerApi && input.value === '') root.setTimeout(typerApi.start, 600);
        };
        var clearTimers = function (v) { ['tWatch', 'tNoSpeech', 'tSilence', 'tMax', 'tEnd'].forEach(function (k) { root.clearTimeout(v[k]); }); };
        var hideForSession = function () { sessFlag(VOICE_OFF_KEY, '1'); micBtn.hidden = true; cancelBtn.hidden = true; };
        var fail = function (v, code) {
          if (v.done) return;
          v.done = true;
          clearTimers(v);
          try { v.rec.abort(); } catch (e) {}
          if (vs === v) vs = null;
          input.value = v.typed;
          uiOff();
          track('voice_error', { code: code, ua_class: uaClass });
          var hide = code === 'service-not-allowed' || code === 'watchdog' || (code === 'not-allowed' && permState !== 'prompt');
          if (IN_APP && hide) { setNote(VOICE.browser); hideForSession(); return; }
          setNote(code === 'not-allowed' ? VOICE.denied
            : code === 'service-not-allowed' ? (IOS_SAFARI ? VOICE.iphone : VOICE.browser)
            : code === 'watchdog' ? VOICE.browser
            : code === 'audio-capture' ? VOICE.nomic
            : code === 'network' ? VOICE.network : VOICE.other);
        };
        /* סיום: הטיימר שלנו, לחיצה, מקסימום - עוצרים את הזיהוי, והעיבוד ב-onend (התוצאה
           האחרונה מגיעה אחרי stop). ‏onend שלא מגיע - מעבדים אחרי שנייה וחצי בכל זאת */
        var finish = function (v, reason) {
          if (v.done || v.ending) return;
          v.ending = true;
          v.reason = reason;
          clearTimers(v);
          micBtn.classList.add('is-busy');
          setNote(VOICE.busy);
          buzz();
          if (reason !== 'browser') { try { v.rec.stop(); } catch (e) {} v.tEnd = root.setTimeout(function () { process(v); }, 1500); }
          else process(v);
        };
        var process = function (v) {
          if (v.done) return;
          v.done = true;
          clearTimers(v);
          if (vs === v) vs = null;
          var text = (v.final + ' ' + v.interim).replace(/\s+/g, ' ').trim();
          uiOff();
          if (!text) {
            input.value = v.typed;
            setNote(VOICE.none);
            track('voice_no_speech', {});
            if (typerApi && input.value === '') typerApi.start();
            return;
          }
          var spoken = spokenNumbers(text);
          input.value = spoken;
          // ‏input: מה שהדף עושה על הקלדה (הצעת בעלי מקצוע) קורה גם לדיבור
          input.dispatchEvent(new root.Event('input', { bubbles: true }));
          var base = { chars: text.length, words: text.split(' ').length, duration_ms: Date.now() - v.t0, end_reason: v.reason || 'browser' };
          var lowConf = v.conf != null && v.conf < 0.5;
          var go = function (handled) {
            if (handled) { track('voice_result', Object.assign(base, { parsed_fields: 'routed' })); setNote('שמענו: ' + text); return; }
            querySource = 'voice';
            var ok = false;
            try { ok = lowConf ? false : runParse(); } finally { querySource = 'typed'; }
            var parsed = noteEl ? noteEl.textContent.replace(/^הבנתי: /, '') : '';
            track('voice_result', Object.assign(base, { parsed_fields: ok ? (parsedFieldsLast || 'features') : 'none' }));
            if (!ok) { setNote('שמענו: "' + text + '", אבל לא זיהינו מה לחפש. אפשר לתקן בשדה ולחפש.'); return; }
            querySource = 'voice';
            try { submit(); } finally { querySource = 'typed'; }
            setNote('שמענו: ' + text + ' · הבנו: ' + parsed);
            var n = results().length;
            srEl.textContent = n === 0 ? 'לא נמצאו נכסים עבור: ' + text : n === 1 ? 'נמצא נכס אחד עבור: ' + text : 'נמצאו ' + n + ' נכסים עבור: ' + text;
          };
          var r = typeof opts.onQuery === 'function' ? opts.onQuery(spoken, 'voice') : false;
          if (r && typeof r.then === 'function') r.then(go, function () { go(false); }); else go(!!r);
        };
        var cancel = function (why) {
          var v = vs;
          if (!v || v.done) return;
          v.done = true;
          clearTimers(v);
          try { v.rec.abort(); } catch (e) {}
          vs = null;
          input.value = v.typed;
          uiOff();
          track('voice_cancel', { at_ms: Date.now() - v.t0 });
          if (why === 'hidden') return;
          setNote(VOICE.cancel);
          root.setTimeout(function () { if (noteEl && noteEl.textContent === VOICE.cancel) noteEl.textContent = ''; }, 3000);
        };
        var start = function () {
          if (permState === 'denied') { setNote(VOICE.denied); track('voice_error', { code: 'denied', ua_class: uaClass }); return; }
          var v = { typed: input.value, final: '', interim: '', t0: Date.now(), conf: null, done: false, ending: false, heardAny: false };
          var rec;
          try { rec = new Rec(); } catch (e) { fail({ typed: input.value, rec: {}, done: false }, 'other'); return; }
          v.rec = rec;
          rec.lang = 'he-IL';
          rec.interimResults = true;
          rec.maxAlternatives = 1;
          // ‏Chromium: ‏continuous כדי שהדפדפן לא יחתוך אחרי חצי שנייה - הטיימר שלנו מסיים.
          // ‏WebKit: ‏false (היו שם תוצאות כפולות ב-continuous) - צריך בדיקה על מכשיר
          rec.continuous = !WEBKIT;
          vs = v;
          uiOn();
          buzz();
          setNote(permState === 'prompt' ? VOICE.wait + ' ' + VOICE.perm : VOICE.wait);
          track('voice_start', { surface: opts.surface || 'home', perm_state: permState });
          v.tWatch = root.setTimeout(function () { if (!v.started) fail(v, 'watchdog'); }, VOICE_WATCHDOG);
          rec.onstart = function () {
            if (vs !== v || v.done) return;
            v.started = true;
            root.clearTimeout(v.tWatch);
            var ex = examplePhrases(areas, false)[0];
            setNote('מקשיבים…' + (ex ? ' אפשר לומר למשל: ' + ex : ''));
            track('voice_listening', {});
            v.tNoSpeech = root.setTimeout(function () { if (!v.heardAny) finish(v, 'silence'); }, VOICE_NO_SPEECH);
            v.tMax = root.setTimeout(function () { finish(v, 'max'); }, VOICE_MAX);
          };
          rec.onresult = function (ev) {
            if (vs !== v || v.done) return;
            var fin = [], mid = [];
            for (var i = 0; i < ev.results.length; i++) {
              var r_ = ev.results[i];
              if (!r_ || !r_[0]) continue;
              if (r_.isFinal) { fin.push(r_[0].transcript); if (typeof r_[0].confidence === 'number' && r_[0].confidence > 0) v.conf = v.conf == null ? r_[0].confidence : Math.min(v.conf, r_[0].confidence); }
              else mid.push(r_[0].transcript);
            }
            // ‏Chrome באנדרואיד: כל תוצאה היא המשפט המצטבר ("מחפש", "מחפש דירת"...) - לא מחברים אותן
            v.final = joinSpeech(fin); v.interim = joinSpeech(mid);
            if (v.interim && v.final && v.interim.indexOf(v.final) === 0) v.final = '';
            var shown = (v.final + ' ' + v.interim).trim();
            if (!shown) return;
            if (!v.heardAny) { v.heardAny = true; root.clearTimeout(v.tNoSpeech); setNote(VOICE.hearing); }
            input.value = shown;
            input.classList.toggle('is-interim', !!v.interim);
            root.clearTimeout(v.tSilence);
            v.tSilence = root.setTimeout(function () { finish(v, 'silence'); }, VOICE_SILENCE);
          };
          rec.onerror = function (ev) {
            var code = ev && ev.error;
            if (vs !== v || v.done) return;
            if (code === 'aborted') return;
            if (code === 'no-speech') { finish(v, 'browser'); return; }
            // מה שנשמע עד הכשל (‏network באמצע משפט) עדיין מעובד
            if (v.heardAny) { finish(v, 'browser'); return; }
            fail(v, code || 'other');
          };
          rec.onend = function () {
            if (v.done) return;
            if (!v.ending) { v.ending = true; v.reason = 'browser'; }
            process(v);
          };
          try { rec.start(); } catch (e) { fail(v, 'other'); }
        };
        micBtn.addEventListener('click', function () {
          if (vs && !vs.done) { if (!vs.ending) finish(vs, 'tap'); return; }
          start();
        });
        cancelBtn.addEventListener('click', function () { cancel('btn'); micBtn.focus(); });
        card.addEventListener('keydown', function (e) { if (e.key === 'Escape' && vs && !vs.done) { e.preventDefault(); cancel('esc'); } });
        doc.addEventListener('visibilitychange', function () { if (doc.hidden && vs) cancel('hidden'); });
        root.addEventListener('pagehide', function () { if (vs) cancel('hidden'); });
      }
    }

    /* הבורר עובר לפאנל התחתון בטלפון, ובחזרה לכרטיס מעל 760px. אלמנט אחד
       שזז, ולא שני עותקים - כדי שלא יהיו שני listbox עם אותו id. */
    var longPlaceholder = input.getAttribute('placeholder') || '';
    var shortPlaceholder = input.getAttribute('data-short-placeholder') || longPlaceholder;

    function placeholder() {
      input.setAttribute('placeholder', mq.matches ? shortPlaceholder : longPlaceholder);
    }
    placeholder();
    if (mq.addEventListener) mq.addEventListener('change', placeholder);

    /* ---------- חיפושים נפוצים שמוקלדים בשדה ----------
       אות אחר אות עם עצירה בסוף מילה, ואז מחיקה ומעבר לבא. השכבה (‏.ss-typer,
       ‏aria-hidden) יושבת *מעל* input ריק ולא בתוך ה-placeholder: קורא מסך
       שומע את התווית הקיימת פעם אחת, ולא מאות שינויים.
       נעצרת בפוקוס, כשיש טקסט, בלשונית מוסתרת וכששדה יצא מהמסך - אין טיימר
       שרץ ברקע בלי סיבה. ‏prefers-reduced-motion: הביטוי השלם מתחלף כל 3.5
       שניות, בלי הקלדה. הביטויים עצמם: examplePhrases() ב-Core. */
    (function typer() {
      var field = input.closest && input.closest('.ss-field');
      var out = field && field.querySelector('.ss-typer-text');
      if (!out) return;
      var CHAR_MS = 55, WORD_PAUSE = 170, HOLD_MS = 1900, DEL_MS = 22, GAP_MS = 380, SWAP_MS = 3500;
      var i = 0, timer = 0, running = false, visible = true;

      function list() {
        var l = mixProExamples(examplePhrases(areas, mq.matches), proExamplePhrases());
        return l.length ? l : [mq.matches ? shortPlaceholder : longPlaceholder].filter(Boolean);
      }
      function blocked() {
        return voiceOn || doc.hidden || !visible || doc.activeElement === input || input.value !== '' || !list().length;
      }
      function sync() {
        field.classList.toggle('has-value', input.value !== '');
        field.classList.toggle('is-typing', running);
      }
      function stop() { running = false; root.clearTimeout(timer); sync(); }
      function start() {
        if (running || blocked()) return;
        running = true; sync();
        if (noMotion()) swap(); else type(0);
      }
      function phrase() { var l = list(); return l[i % l.length]; }
      function type(n) {
        if (blocked()) return stop();
        var p = phrase();
        out.textContent = p.slice(0, n);
        if (n >= p.length) { timer = root.setTimeout(function () { erase(p.length); }, HOLD_MS); return; }
        timer = root.setTimeout(function () { type(n + 1); }, CHAR_MS + (p.charAt(n) === ' ' ? WORD_PAUSE : 0));
      }
      function erase(n) {
        if (blocked()) return stop();
        out.textContent = out.textContent.slice(0, n);
        if (n <= 0) { i++; timer = root.setTimeout(function () { type(0); }, GAP_MS); return; }
        timer = root.setTimeout(function () { erase(n - 1); }, DEL_MS);
      }
      function swap() {
        if (blocked()) return stop();
        out.textContent = phrase(); i++;
        timer = root.setTimeout(swap, SWAP_MS);
      }

      input.addEventListener('focus', stop);
      input.addEventListener('input', function () { if (input.value !== '') stop(); sync(); });
      input.addEventListener('blur', function () { sync(); root.setTimeout(start, 600); });
      doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); else start(); });
      if (mq.addEventListener) mq.addEventListener('change', function () { i = 0; });
      if ('IntersectionObserver' in root) {
        new root.IntersectionObserver(function (e) {
          visible = e[0].isIntersecting;
          if (visible) start(); else stop();
        }).observe(field);
      }
      // החיפוש הקולי עוצר ומנקה את הטייפר, ומפעיל אותו שוב כשהשדה נשאר ריק
      typerApi = { start: start, clear: function () { stop(); out.textContent = ''; } };
      sync();
      start();
    })();
    /* הבורר עובר בין popover (דסקטופ) לזרימה (טלפון) ומתמקם מחדש כשהרוחב
       משתנה - בלי מעבר, כדי שלא "ירדוף" אחרי המילה בזמן גרירת החלון. */
    if (mq.addEventListener) mq.addEventListener('change', function () { if (active) render(); });
    root.addEventListener('resize', function () { if (active) placePicker(true); });

    /* טיימר אחד למילה המתחלפת. הוא מחפש אותה בכל פעימה (המשפט מצויר מחדש
       עם כל שינוי) ועוצר כשהבורר פתוח, כשאין מילה הבאה, או כשהגולש/ת ביקש/ה
       בלי אנימציות. */
    root.setInterval(function () {
      if (active || doc.hidden) return;
      var roll = sentenceEl.querySelector('.ss-roll');
      if (!roll) return;
      var items = roll.children;
      if (items.length < 2) return;
      /* קודם היוצאת נעלמת, ורק אחרי שנעלמה הנכנסת מופיעה - אף פעם לא שתיהן */
      items[rollIndex % items.length].classList.remove('is-on');
      rollIndex = (rollIndex + 1) % items.length;
      var next = rollIndex;
      root.setTimeout(function () {
        var now = sentenceEl.querySelector('.ss-roll');
        if (now === roll && roll.children[next]) roll.children[next].classList.add('is-on');
      }, 260);
    }, 2200);

    render();

    return {
      Core: Core,
      state: function () { return assign(st, {}); },
      results: results,
      areas: function () { return areas; },
      loaded: function () { return loaded; },
      away: awayInfo,
      /* הנכסים הגיעו: האזורים נגזרים, ‎?q=‎ נפתר לשכונה, והדף מקבל את
         הרשימה המסוננת הראשונה. */
      setProperties: function (list, extra) {
        props = (list || []).slice();
        awayFor = null;
        awayTried = null;
        if (extra && extra.aliases) aliasList = extra.aliases;
        if (extra && extra.groups) groupList = extra.groups;
        if (extra && extra.cityAliases) { cityAliasList = extra.cityAliases; setPlaceAliases(opts.places, cityAliasList); }
        areas = deriveAreas(props, aliasList, groupList, cityAliasList);
        ctx.areaIndex = areas.index;
        loaded = true;
        if (extra && extra.aiIds) ctx.aiIds = extra.aiIds;
        st = resolveArea(st, areas);
        render();
        if (typeof opts.onChange === 'function') opts.onChange(results(), st, 'load');
        // ‏?q=מגדל העמק מקישור: אותה טעינה כמו אחרי הקלדה
        var q = awayPlace();
        if (q) {
          loadAway(q, function () { if (st.area === 'text:' + q.name) change({}, 'load'); });
        }
      },
      setAiIds: function (set) { ctx.aiIds = set; if (st.ai) change({}, 'ai'); else render(); },
      /* מצב מהכתובת. נקרא לפני שהנכסים נטענו, ולכן בלי onChange. */
      setFromParams: function (params) {
        st = fromParams(params);
        if (loaded) st = resolveArea(st, areas);
        touchNonDefault();
        render();
      },
      setAi: function (on) { change({ ai: !!on }, 'ai'); },
      setDeal: function (deal, reason) {
        touched.deal = true;
        var patch = { deal: deal };
        if (typeDef(st.type).commercial) patch.type = 'any';
        change(patch, reason || 'legend');
      },
      setType: function (type) { touched.type = true; change({ type: type }, 'legend'); },
      /* הסינון המתקדם: פרדיקט מהדף (או null לניקוי) */
      setExtra: function (fn) { ctx.extra = fn || null; ctx.extraLabel = null; change({}, 'extra'); },
      /* המודאל של הסינון המתקדם: מה שיש לו מקום במשפט (חדרים, מחיר, סוג,
         עסקה) נכנס למשפט, והשאר הוא הפרדיקט. שינוי אחד, ציור אחד. */
      applyAdvanced: function (patch, fn, label) {
        ctx.extra = fn || null;
        ctx.extraLabel = fn && label ? String(label) : null;
        var d = defaultState();
        Object.keys(patch).forEach(function (k) {
          var slot = k === 'priceMax' ? 'price' : k;
          if (JSON.stringify(patch[k]) !== JSON.stringify(d[k]) && slot in SLOT_NAMES) touched[slot] = true;
        });
        change(patch, 'extra');
      },
      hasExtra: function () { return !!ctx.extra; },
      /* שינוי ישיר של המצב מבחוץ - פאנל הסינון שמתחת לשורת החיפוש בדף הבית
         (עסקה, אזור, סוג). כל שדה שנקבע כאן נספר כ"נבחר" (‏touched), כמו
         בחירה במשפט עצמו. */
      patch: function (p) {
        Object.keys(p || {}).forEach(function (k) {
          var slot = k === 'priceMax' ? 'price' : k;
          if (slot in SLOT_NAMES) touched[slot] = true;
        });
        change(p || {}, 'panel');
      },
      setDrawn: function (on, inDrawn) {
        ctx.inDrawn = inDrawn || null;
        if (on) touched.area = true;
        if (on) change({ area: 'drawn' }, 'drawn');
        else if (st.area === 'drawn') change({ area: 'all' }, 'drawn');
      },
      reset: function () {
        input.value = '';
        parsedText = '';
        if (noteEl) noteEl.textContent = '';
        renderChips([], st, []);
        active = null;
        touched = {};
        rollIndex = 0;
        ctx.extra = null;
        ctx.extraLabel = null;
        change(defaultState(), 'reset');
      },
      count: function (patch) { return filter(props, applyPatch(st, patch || {}), ctx).length; },
      /* ‏FilterSheet (‏A3-2): כמה נכסים יוצגו עם טיוטה - שינוי במשפט ופרדיקט מתקדם אחר מזה
         שמוחל עכשיו (‏null - בלי). אותו filter של התוצאות, ולכן המונה בחלון שווה לתוצאה */
      countWith: function (patch, extra) { return filter(props, applyPatch(st, patch || {}), assign(ctx, { extra: extra || null })).length; },
      /* יש מה לנקות: משפט שאינו ברירת המחדל, סינון מתקדם, או טקסט בשדה */
      isClean: function () {
        return JSON.stringify(st) === JSON.stringify(defaultState()) && !ctx.extra && !(input.value || '').trim();
      },
      describe: function () { return sentenceText(st, areas, ctx); },
      /* מה שהוקלד בשדה החופשי ופורש (ריק אם החיפוש היה בבורר בלבד). למונה החיפושים. */
      typed: function () { return parsedText; },
      close: function () { close(false); },
    };
  }

  root.SentenceSearch = { Core: Core, mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);
