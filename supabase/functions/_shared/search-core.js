/* ============================================================================
   ליבת החיפוש - הכללים שכל מנגנון חיפוש בפלטפורמה חייב לחלוק
   (docs/search-core.md)

   ארבעה מקומות מחליטים "האם הנכס הזה מתאים לבקשה": שורת החיפוש באתר
   (‏sentence-search.js + home.js, בדפדפן), שני הבוטים בוואטסאפ
   (‏property-search.ts, שאילתה למסד), וההתראות וההתאמות במסד
   (‏saved_search_matches, ‏client_property_match, ב-SQL). כלל שתוקן באחד לא
   תוקן באחרים: "מרפסת כוללת מרפסת שמש" תוקן פעמיים בנפרד, וחיפוש של
   "3 חדרים עם ממ״ד" החזיר באתר דירות בלי ממ״ד (‏#874).

   כאן יושבים הכללים עצמם, פעם אחת:
     ‏• FEATURES   - מה נחשב "יש בנכס" (‏hasFeature), ואותו דבר כתנאי
                    PostgREST (‏featureFilter) לבוטים. מרפסת ← גם מרפסת שמש;
                    ממ״ד ← גם mamad_location = 'unit' (נכס מסחרי).
     ‏• featuresIn - המילים שגולש/ת כותב/ת ("עם ממד", "מעלית") ← קודים,
                    ו"בלי מעלית" / "לא צריך חניה" **אינם** בקשה.
     ‏• dealFromPrice - "עד 4,000" הוא שכירות, "עד 1.5 מיליון" קנייה.
     ‏• typeIn     - סוג הנכס מהמילים ("וילה" ← בית פרטי), והקבוצות שלו
                    במסד (‏PROPERTY_TYPES, ‏botTypes לבוטים).
     ‏• norm       - נרמול הטקסט שכל הפירוש נשען עליו.

   **הקובץ קיים פעמיים, זהה בבית:** ‏assets/search-core.js (נטען בדף הבית לפני
   sentence-search.js) ו-supabase/functions/_shared/search-core.js (‏import
   לצד-אפקט בשרת). ‏scripts/check_search_core.py חוסם ב-CI שני עותקים שונים -
   עורכים את assets/ ומעתיקים (‏--fix). ה-SQL אינו יכול להריץ את הקובץ, ולכן
   scripts/search_feature_cases.json הוא החוזה: אותן דוגמאות רצות מול הליבה
   ב-CI ומול שתי פונקציות המסד בסוכן התפעולי (‏search_rules_drift).

   סקריפט רגיל ולא מודול, כמו ליבת הייבוא: בדף הבית הכול סקריפטים רגילים,
   ובשרת `import` של קובץ שאינו מייצא דבר משאיר את globalThis.SearchCore.
   ============================================================================ */
(function (root) {
  'use strict';

  function normRaw(s) {
    return String(s || '').toLowerCase()
      .replace(/(\d),(?=\d{3})/g, '$1')        // 1,600,000 → 1600000
      .replace(/(\d)\.(?=\d)/g, '$1\u0000')     // 2.8 שורד את ניקוי הנקודות
      .replace(/[׳'"״`]/g, '')
      .replace(/[-־–—.,:;!?()]/g, ' ')
      .replace(/עילית/g, 'עלית')
      .replace(/\u0000/g, '.')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ‏norm, areaKey ו-wordForms הן פונקציות טהורות על מחרוזת, והן רצות על אותו
     טקסט של כל נכס בכל הקשה (‏textHas בכל שורה, ‏compileQuery על כל התיק).
     פרופיל CPU של חיפוש הנכסים ב-CRM (1,000 נכסים, מעבד איטי פי 4) הראה
     ‏norm ו-areaKey ו-wordForms כ-80% מ-filterProperties.

     **המטמון כבוי כברירת מחדל ונדלק ב-enableMemo()** - ה-CRM קורא לה, והבוטים
     (שמריצים את אותו עותק בתהליך ארוך ועל טקסט של בעלים וטלפונים) לא. כך אין
     שם זיכרון שגדל ואין טקסט של משתמש שנשאר בין בקשות. כשהוא דלוק הוא מוגבל
     ב-MEMO_MAX ערכים לכל פונקציה ונמחק כשהוא מתמלא. ‏wordForms מחזירה מערך
     משותף ומוקפא: מי שינסה לשנות אותו יקבל שגיאה במקום להרעיל את המטמון. */
  var MEMO_MAX = 20000;
  var memoOn = false;
  function enableMemo() { memoOn = true; }
  function memoStr(compute) {
    var cache = new Map();
    return function (s) {
      var k = String(s || '');
      if (!memoOn) return compute(k);
      var hit = cache.get(k);
      if (hit !== undefined) return hit;
      var v = compute(k);
      if (cache.size >= MEMO_MAX) cache.clear();
      cache.set(k, v);
      return v;
    };
  }
  var normMemo = null;
  function norm(s) { return (normMemo || (normMemo = memoStr(normRaw)))(s); }

  /* ---------- מה נחשב "יש בנכס" ----------
     ‏also: קודים נוספים במערך features שמקיימים את המאפיין. ‏column: עמודה
     שערך בה מקיים אותו. כל השאר - הקוד עצמו במערך, ותו לא. */
  var FEATURES = {
    // ‏14.10.2026: 15 מודעות פעילות מסמנות רק sun_balcony, ונעלמו מחיפוש של מרפסת
    balcony: { also: ['sun_balcony'] },
    // ממ״ד בנכס מסחרי יושב בעמודת מיקום ולא במערך (3 נכסים פעילים, 21.10.2026)
    mamad: { column: ['mamad_location', 'unit'] },
  };

  function hasFeature(p, code) {
    var feats = p && Array.isArray(p.features) ? p.features : [];
    if (feats.indexOf(code) >= 0) return true;
    var rule = FEATURES[code];
    if (!rule) return false;
    if (rule.also && rule.also.some(function (c) { return feats.indexOf(c) >= 0; })) return true;
    if (rule.column && p && p[rule.column[0]] === rule.column[1]) return true;
    return false;
  }

  function hasFeatures(p, codes) {
    return (codes || []).every(function (c) { return hasFeature(p, c); });
  }

  /* אותו כלל כתנאי PostgREST: ‏strict - קודים שמספיק להם `contains`,
     ‏groups - קבוצת "או" לכל קוד שיש לו כלל (ל-`or`, ‏property-search.ts). */
  function featureFilter(codes) {
    var strict = [], groups = [];
    (codes || []).forEach(function (c) {
      var rule = FEATURES[c];
      if (!rule) { strict.push(c); return; }
      var g = ['features.cs.{' + c + '}'];
      (rule.also || []).forEach(function (a) { g.push('features.cs.{' + a + '}'); });
      if (rule.column) g.push(rule.column[0] + '.eq.' + rule.column[1]);
      groups.push(g);
    });
    return { strict: strict, groups: groups };
  }

  /* ---------- המילים ----------
     על טקסט אחרי norm(). ‏"מרפסת שמש" גוברת על "מרפסת" (היא כבר כוללת אותה). */
  var FEATURE_WORDS = [
    [/חני[יה]|חנייה|חניות/, 'parking'],
    [/(^| )[ובלה]?מעלית( |$)/, 'elevator'],
    [/מרפסת שמש/, 'sun_balcony'],
    [/מרפסת|מרפסות/, 'balcony'],
    [/(^| )[ובלה]?ממד( |$)/, 'mamad'],
    [/מרוהט/, 'furnished'],
    [/מיזוג|ממוזג|מזגן/, 'ac'],
    [/משופצ/, 'renovated_feature'],
    [/נגיש|גישה לנכים/, 'accessible'],
    [/עמדת טעינה|טעינה לרכב/, 'ev_charger'],
    /* ‏24.10.2026: קודים שכבר יש במלאי ולא הייתה להם מילה - "דירה עם סורגים"
       או "משרד עם חדר ישיבות" לא סיננו כלום. מילה כאן אינה כלל (‏FEATURES), ולכן
       אינה מחייבת מיגרציה; הדוגמאות ב-search_feature_cases.json. */
    [/סורגים/, 'bars'],
    [/(^| )[ובלה]?ממק( |$)/, 'mamak'],
    [/(^| )[ובלה]?מקלט( |$)/, 'building_shelter'],
    [/תקרה גבוהה|תקרות גבוהות|גובה תקרה/, 'high_ceiling'],
    [/מטבחון/, 'kitchenette'],
    [/חדר ישיבות|חדרי ישיבות/, 'meeting_room'],
    [/רמפ[הת] העמסה|רמפת פריקה/, 'loading_ramp'],
    [/אזעקה/, 'alarm'],
    [/מצלמות/, 'cameras'],
    [/חדר קירור|חדרי קירור/, 'cold_room'],
  ];
  var STORAGE_WORD = /(^| )[ובלה]?מחסן( |$)/;
  var FEATURE_LABELS = { parking: 'חניה', elevator: 'מעלית', sun_balcony: 'מרפסת שמש', balcony: 'מרפסת',
    mamad: 'ממ״ד', furnished: 'מרוהטת', ac: 'מיזוג', renovated_feature: 'משופצת', accessible: 'נגישה',
    ev_charger: 'עמדת טעינה', storage: 'מחסן', bars: 'סורגים', mamak: 'ממ״ק', building_shelter: 'מקלט בבניין',
    high_ceiling: 'תקרה גבוהה', kitchenette: 'מטבחון', meeting_room: 'חדר ישיבות', loading_ramp: 'רמפת העמסה',
    alarm: 'אזעקה', cameras: 'מצלמות', cold_room: 'חדר קירור' };

  /* ‏**כל הקודים שנכס יכול לשאת** - איחוד שתי הרשימות של טופס הנכס
     (‏RESIDENTIAL_FEATURES / COMMERCIAL_FEATURES ב-agent.ts, ‏check_search_core.py
     מצליב). קוד שאינו כאן אינו יכול להימצא בשום נכס: עד 24.10.2026 מודל ששלח
     "garden" סינן `contains {garden}` וקיבל אפס תוצאות בשקט. עכשיו הבוטים
     מורידים אותו מהסינון, אומרים זאת, ורושמים אותו ל"מילים שלא זוהו". */
  var FEATURE_CODES = [
    'parking', 'elevator', 'balcony', 'sun_balcony', 'ac', 'bars', 'accessible', 'renovated_feature',
    'furnished', 'mamad', 'exclusive', 'building_shelter', 'mamak', 'storage', 'ev_charger',
    'high_ceiling', 'cameras', 'kitchenette', 'alarm', 'meeting_room', 'loading_ramp', 'comms', 'cold_room',
  ];
  function knownFeature(code) { return FEATURE_CODES.indexOf(String(code || '')) >= 0; }

  /* ‏"בלי מעלית", "ללא חניה", "לא צריך ממד" - שלילה ממש לפני המילה. עד
     21.10.2026 הן נקראו כבקשה, ו"דירה בלי מעלית" סיננה דווקא דירות עם מעלית. */
  var NEGATION = /(^| )ו?(בלי|ללא|לא|אין|לא צריך|לא צריכה|לא צריכים|לא חייב|לא חייבת|לא חייבים|אין צורך ב?|לא משנה) ?$/;

  function wanted(t, re) {
    var g = new RegExp(re.source, 'g');
    var m;
    while ((m = g.exec(t))) {
      var start = m.index + (m[1] ? m[1].length : 0);
      if (!NEGATION.test(t.slice(Math.max(0, start - 16), start))) return true;
      if (g.lastIndex === m.index) g.lastIndex++;
    }
    return false;
  }

  /* ‏opts.residential: מחסן הוא מאפיין רק בנכס למגורים (במסחרי זה מיקום). */
  function featuresIn(text, opts) {
    var t = norm(text);
    var out = [];
    if (!t) return out;
    FEATURE_WORDS.forEach(function (fw) {
      if (out.indexOf(fw[1]) < 0 && wanted(t, fw[0])) out.push(fw[1]);
    });
    if (out.indexOf('sun_balcony') >= 0) out = out.filter(function (f) { return f !== 'balcony'; });
    if (opts && opts.residential && wanted(t, STORAGE_WORD)) out.push('storage');
    return out;
  }

  function featuresNote(list) {
    return (list || []).map(function (f) { return FEATURE_LABELS[f] || f; }).join(', ');
  }

  /* ---------- המחיר שמשווים לתקציב ----------
     ‏price_unit = 'sqm' (‏docs/price-unit.md): חנות ב-140 ₪ למ״ר עברה כל
     "עד 5,000 ₪". המחיר להשוואה הוא המחיר כפול השטח - בדיוק העמודה
     המחושבת price_total במסד, שהשאילתות בשרת ובבוטים משוות מולה. נכס שלא
     נטענה לו price_total מחושב כאן באותה נוסחה. */
  function comparablePrice(p) {
    if (!p) return null;
    if (p.price_total !== undefined && p.price_total !== null) return Number(p.price_total);
    if (p.price === null || p.price === undefined) return null;
    var price = Number(p.price);
    if (p.price_unit !== 'sqm') return price;
    var area = Number(p.built_size_sqm) || Number(p.size_sqm) || 0;
    return area > 0 ? Math.round(price * area) : price;
  }

  /* ---------- עסקה מתוך תקציב ----------
     ‏"דירה עד 4,000" בלי "להשכרה" היא שכירות, ו"עד 1.5 מיליון" קנייה. באמצע -
     אין הכרעה. */
  var RENT_MAX = 30000, SALE_MIN = 200000;
  function dealFromPrice(n) {
    n = Number(n);
    if (!isFinite(n) || n <= 0) return null;
    if (n <= RENT_MAX) return 'rent';
    if (n >= SALE_MIN) return 'sale';
    return null;
  }

  /* ---------- סוגי הנכס ----------
     עד 24.10.2026 שני מפענחים: האתר זיהה מילים ("וילה" ← בית פרטי, "גג" ←
     פנטהאוז) וסינן לפי קבוצות, והבוטים שלחו את מה שהמודל כתב כ-ilike חלקי -
     ולכן "וילה" אצל גבריאלה החזיר אפס, ו"דירה" לא כלל דופלקס. עכשיו שניהם
     קוראים לכאן: ‏typeIn - המילים ← מפתח קבוצה, ‏typePtypes - הקבוצה ← ערכי
     property_type שבמסד. ‏'raw:<ערך>' - סוג שאינו קבוצה (‏"דופלקס").

     ‏PTYPE_NAMES - כל הערכים שטופס הנכס מכיר (‏RESIDENTIAL_PTYPES /
     COMMERCIAL_PTYPES ב-agent.ts, ‏check_search_core.py מצליב). */
  var PROPERTY_TYPES = {
    apt: ['דירה', 'דופלקס', 'טריפלקס', 'סטודיו/לופט', 'יחידת דיור', 'מרתף/פרטר'],
    garden: ['דירת גן'],
    penthouse: ['גג/פנטהאוז', 'מיני פנטהאוז'],
    house: ["בית פרטי/קוטג'", 'דו משפחתי', 'משק חקלאי/נחלה', 'משק עזר'],
    land: ['מגרש', 'מגרשים'],
    shop: ['חנויות/שטח מסחרי'],
    office: ['משרדים'],
    industry: ['מבני תעשייה'],
    comm_land: ['מגרשים'],
    /* ‏6.11.2026: "מרלו״ג" הופיע בתיאורים של 8 נכסים (4 מחסנים, 3 מבני תעשייה,
       אולם אחד) ולא היה סוג לבחירה ולא מילה בחיפוש. עכשיו הוא סוג משלו, וחיפוש
       של "מרלו״ג" / "מרכז לוגיסטי" מוצא גם מחסנים ומבני תעשייה - כי שם יושב
       המלאי שפורסם לפני שהסוג נולד. ומחסן כולל מרלו״ג, בכיוון ההפוך. */
    warehouse: ['מחסנים', 'מרלו״ג/מרכז לוגיסטי'],
    logistics: ['מרלו״ג/מרכז לוגיסטי', 'מחסנים', 'מבני תעשייה'],
  };
  /* ערך גולמי שבמסד יש לו גם איות נוסף: "סטודיו" (מסחרי) ו"סטודיו/לופט" (מגורים) -
     חיפוש סטודיו מצא רק את השני (נכס אחד פעיל נעלם, 24.10.2026). */
  var RAW_ALSO = { 'סטודיו/לופט': ['סטודיו'] };
  var PTYPE_NAMES = [
    'דירה', 'דירת גן', 'גג/פנטהאוז', 'מיני פנטהאוז', 'דופלקס', 'מרתף/פרטר', 'טריפלקס', 'יחידת דיור', 'סטודיו/לופט',
    "בית פרטי/קוטג'", 'דו משפחתי', 'משק חקלאי/נחלה', 'משק עזר', 'מגרש', 'בניין מגורים', 'מחסן', 'חניה',
    "קב' רכישה/זכות לנכס",
    'משרדים', 'חנויות/שטח מסחרי', 'מבני תעשייה', 'אולמות', 'חלל עבודה משותף', 'בניין משרדים', 'מגרשים',
    'מחסנים', 'סטודיו', 'כללי', 'מרתף', 'חניון', 'בית מלון', 'קליניקות', 'מרלו״ג/מרכז לוגיסטי',
  ];

  /* הסדר הוא ההכרעה: "דירת גן" לפני "דירה", "דירה עם מחסן" היא דירה. על טקסט
     אחרי norm(). ← מפתח, 'raw:<ערך>', 'commercial' (מסחרי בלי סוג), או null. */
  function typeIn(text) {
    var t = norm(text);
    if (!t) return null;
    if (/פנטהאוז|פנטהאוס|פנטהויז|דירת גג|(^| )גג( |$)/.test(t)) return 'penthouse';
    if (/דירות? גן|(^| )גן( |$)/.test(t)) return 'garden';
    if (/(^| )[ובלה]?בית( |$)|בתים|וילה|וילות|קוטג|דו משפחתי|צמוד קרקע/.test(t)) return 'house';
    if (/מגרש|(^| )קרקע/.test(t)) return /מסחר/.test(t) ? 'comm_land' : 'land';
    if (/חנות|חנויות|שטח מסחרי/.test(t)) return 'shop';
    if (/משרד/.test(t)) return 'office';
    if (/מבנה תעשי|מבני תעשי|מפעל/.test(t)) return 'industry';
    // ‏"אולם" לפני "מסחרי": ארבעה אולמות פעילים לא נמצאו בשום חיפוש (24.10.2026)
    if (/(^| )[ובלה]?אולם( |$)|אולמות/.test(t)) return 'raw:אולמות';
    if (/מסחרי|(^| )עסק|(^| )[בלה]?חלל( |$)/.test(t)) return 'commercial';
    /* ‏"דופלקס" ו"סטודיו" לא זוהו, והחיפוש החזיר את כל 202 הנכסים
       (‏14.10.2026). הם סוגים גולמיים - בדיוק הערך שבמסד. */
    if (/דופלקס/.test(t)) return 'raw:דופלקס';
    if (/טריפלקס/.test(t)) return 'raw:טריפלקס';
    if (/סטודיו|לופט/.test(t)) return 'raw:סטודיו/לופט';
    /* ‏"דירה עם גינה" היא דירת גן (תומר, 27.11.2026), וגם "4 חדרים עם גינה" בלי "דירה".
       בית, וילה, פנטהאוז וכל סוג אחר שכבר זוהה למעלה נשארים כמו שהם ("בית עם גינה" הוא בית). */
    if (/דיר/.test(t)) return gardenWanted(t) ? 'garden' : 'apt';
    /* אחרי "דיר", כמו מחסן: "דירה ליד המרכז הלוגיסטי" היא דירה. ‏norm מוריד
       את הגרשיים, ולכן "מרלו״ג" ו-"מרלו"ג" הם "מרלוג". לפני מחסן, כי "מחסן
       לוגיסטי" הוא מרלו״ג. */
    if (/מרלוג|לוגיסט/.test(t)) return 'logistics';
    // "דירה עם מחסן" היא דירה, ומחסן הוא שם רק מאפיין
    if (/(^| )מחסן( |$)|מחסנים/.test(t)) return 'warehouse';
    if (gardenWanted(t)) return 'garden';
    return null;
  }

  /* גינה כבקשה: לא "בלי גינה", ולא גינה משותפת או ציבורית של הבניין */
  var GARDEN_WORD = /(^| )ו?ב?גינה( |$)/;
  function gardenWanted(t) {
    if (/גינה (משותפת|ציבורית|שכונתית)/.test(t)) return false;
    return wanted(t, GARDEN_WORD);
  }

  /* ← ערכי property_type, או null כשאין קבוצה (‏'commercial' - כל המסחרי) */
  function typePtypes(key) {
    if (typeof key === 'string' && key.indexOf('raw:') === 0) {
      var v = key.slice(4);
      return [v].concat(RAW_ALSO[v] || []);
    }
    return PROPERTY_TYPES[key] ? PROPERTY_TYPES[key].slice() : null;
  }

  /* מה שהבוט מקבל מהמודל: ‏["וילה"] ← ‏["בית פרטי/קוטג'", "דו משפחתי", ...] -
     כמו באתר. ערך שכבר במסד נשאר כמו שהוא (המודל ביקש בדיוק אותו). ‏unknown -
     מה שאינו ערך במסד ואין לו מילה, ל"מילים שלא זוהו".
     ‏GROUP_HEADS - ערך במסד שהוא גם שם הקבוצה באתר: "דירה" באתר כולל דופלקס
     וסטודיו, ולכן גם כאן. */
  var GROUP_HEADS = { 'דירה': 'apt', "בית פרטי/קוטג'": 'house', 'מגרש': 'land',
    // 2.12.2026: פנטהאוז ומיני פנטהאוז משפחה אחת, כמו ב-client_property_match (20271219090000)
    'גג/פנטהאוז': 'penthouse', 'מיני פנטהאוז': 'penthouse',
    // המודל מקבל את הערך המדויק מרשימת הטופס, ובלי זה הבוט היה מחפש רק את
    // הסוג החדש ומפספס את המרלו״גים שעדיין רשומים כמחסנים (6.11.2026)
    'מרלו״ג/מרכז לוגיסטי': 'logistics' };
  function botTypes(list) {
    var out = [], unknown = [];
    (list || []).forEach(function (raw) {
      var s = String(raw || '').trim();
      if (!s) return;
      var add = function (v) { if (out.indexOf(v) < 0) out.push(v); };
      if (GROUP_HEADS[s]) { PROPERTY_TYPES[GROUP_HEADS[s]].forEach(add); return; }
      if (PTYPE_NAMES.indexOf(s) >= 0) { add(s); return; }
      var pt = typePtypes(typeIn(s));
      if (pt) { pt.forEach(add); return; }
      add(s);
      var ns = norm(s);
      if (!PTYPE_NAMES.some(function (n) { return norm(n).indexOf(ns) >= 0 || ns.indexOf(norm(n)) >= 0; })) unknown.push(s);
    });
    return { types: out, unknown: unknown };
  }

  /* ---------- אזורים ושכונות ----------
     שני כללים, אחד לכל צד של השאלה "האם הנכס בשכונה שביקשו":

     ‏1. **איפה הנכס.** ‏`neighborhood_id` - שיוך מהמצולע במפה או מבחירת
        סוכן/ת (‏docs/neighborhood-assignment.md). ‏`sales_area` הוא טקסט חופשי
        שהסוכן/ת כותב/ת, ואינו אמין: "מרכז העיר" כתוב על נכסים באזור
        התעשייה, ו"אזור עפולה והעמקים" על חצי עיר (‏47 נכסים פעילים שבהם הוא
        סותר את השכונה, 21.10.2026). לכן הוא נקרא **רק** כשאין שכונה, ורק דרך
        אותו מפענח שמות - לא בהתאמה חלקית. עד כאן הבוט התאים לו כ-substring,
        וחיפוש "מרכז העיר" החזיר נכסים באזור התעשייה.
     ‏2. **מה ביקשו.** שמות השכונות ועוד הכינויים מ-`neighborhood_aliases`
        (מקור אחד לאתר ולבוטים; עד כאן לאתר היו כינויים משלו בקוד), במפתח
        השוואה אחד (‏areaKey: "סי 1" = "C-1" = "c1"), כמילה שלמה עם אותיות
        השימוש ("בגבעת המורה"). ההתאמה הארוכה גוברת, ובשוויון - שם השכונה על
        הכינוי: "מרכז עפולה עלית" הוא עפולה עלית ולא "מרכז עפולה". כינוי
        משותף ("הדר" בחיפה) מחזיר כמה שכונות. ‏"מעלית" אינה "עלית".

     ‏opts.partial - התאמה חלקית למפתח (‏"המורה" ← גבעת המורה), רק כשידוע
     שהטקסט הוא שם של אזור (שדה area של הבוט). בשורת החיפוש באתר הטקסט הוא
     משפט שלם, ושם היא הייתה תופסת כל מילה. */
  var HEB_LATIN = [
    // אותיות השימוש לפני האות ("בסי 1") נשארות - hasWord מדלג עליהן
    [/(^| )([ובלמה]{0,2})סי(?= ?\d)/g, '$1$2c'], [/(^| )([ובלמה]{0,2})בי(?= ?\d)/g, '$1$2b'],
    [/(^| )([ובלמה]{0,2})די(?= ?\d)/g, '$1$2d'], [/(^| )([ובלמה]{0,2})אי(?= ?\d)/g, '$1$2a'],
  ];
  function areaKeyRaw(s) {
    var t = norm(s);
    HEB_LATIN.forEach(function (r) { t = t.replace(r[0], r[1]); });
    return t.replace(/([a-z]) +(?=\d)/g, '$1')
      .replace(/[^0-9a-zא-ת ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var areaKeyMemo = null;
  function areaKey(s) { return (areaKeyMemo || (areaKeyMemo = memoStr(areaKeyRaw)))(s); }
  function compactKey(s) { return areaKey(s).replace(/ /g, ''); }

  // מילים שאינן שם: "שכונה 5" בלי המספר היא "שכונה", והיא הייתה תופסת כל משפט
  var GENERIC = ['שכונה', 'שכונת', 'אזור', 'איזור', 'העיר', 'עיר', 'רובע'];

  /* השמות שהשכונה נקראת בהם: השם המלא, בלי הסוגריים, מה שבתוכם, בלי הסיומת
     הלטינית ("לב העמק C1" ← "לב העמק"), ובלי ה' הידיעה ("ביוגב"). */
  function areaNames(label) {
    var label0 = String(label || '');
    var full = areaKey(label0);
    var out = [full];
    var add = function (n) { if (n && n.length >= 2 && out.indexOf(n) < 0 && GENERIC.indexOf(n) < 0) out.push(n); };
    add(areaKey(label0.replace(/\([^)]*\)/g, '')));
    var paren = label0.match(/\(([^)]*)\)/);
    if (paren) add(areaKey(paren[1]));
    add(areaKey(label0.replace(/[A-Za-z0-9]+/g, '')));
    if (/^ה[^ ]{3,}/.test(full)) add(full.slice(1));
    return out.filter(function (n) { return n.length >= 2; });
  }

  /* האינדקס: ‏areas = [{ target, label, aliases? }]. ‏target הוא מה שחוזר -
     ‏'hood:<id>' באתר, מזהה השכונה בבוט, ‏'city:<שם>' ליישוב באתר. */
  /* ‏opts.stop - שמות שמילה מתוכם לעולם אינה "מזהה" (היישוב העיקרי, העיר
     של הבוט): "בעפולה" אינו עפולה עלית. */
  var NOT_DISTINCT = ['שכונה', 'שכונת', 'השכונה', 'אזור', 'איזור', 'האזור', 'עיר', 'העיר'];
  function areaIndex(areas, opts) {
    var entries = [];
    (areas || []).forEach(function (a) {
      areaNames(a.label).forEach(function (k) { entries.push({ key: k, target: a.target, name: true, text: a.label }); });
      (a.aliases || []).forEach(function (al) {
        var k = areaKey(al);
        if (k.length >= 2) entries.push({ key: k, target: a.target, name: false, text: al });
      });
    });
    /* מילה מזהה: מופיעה בשמות ובכינויים של אזור אחד בלבד ("רובע" ← רובע
       יזרעאל, "המורה" ← גבעת המורה). מילה של שני אזורים - אינה מזהה. */
    var stop = {};
    ((opts && opts.stop) || []).forEach(function (x) { areaKey(x).split(' ').forEach(function (w) { if (w) stop[w] = true; }); });
    var owners = {};
    entries.forEach(function (e) {
      e.words = e.key.split(' ');
      e.words.forEach(function (w) { (owners[w] = owners[w] || {})[e.target] = e.text; });
    });
    var distinct = {};
    Object.keys(owners).forEach(function (w) {
      var targets = Object.keys(owners[w]);
      if (targets.length === 1 && w.length >= 3 && !/^\d+$/.test(w) && !stop[w] && NOT_DISTINCT.indexOf(w) < 0) distinct[w] = targets[0];
    });
    entries.distinct = distinct;
    return entries;
  }

  function hasLocWord(t, key) {
    var esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^| )(?:ו?ב|ו?מה?|ו?ל)' + esc + '( |$)').test(t);
  }

  function hasWord(t, key) {
    var esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^| )[ובלמהשכ]{0,3}' + esc + '( |$)').test(t);
  }

  /* ← { targets: [...], text: מה שזוהה, exact } או null */
  function findAreas(text, index, opts) {
    var t = areaKey(text).replace(/(^| )[ובלה]?מעלית(?= |$)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t || !index || !index.length) return null;
    var best = null;
    index.forEach(function (e) {
      if (!hasWord(t, e.key)) return;
      var better = !best || e.key.length > best.key.length || (e.key.length === best.key.length && e.name && !best.name);
      if (better) best = e;
    });
    if (best) {
      var targets = [];
      index.forEach(function (e) {
        if (e.key === best.key && e.name === best.name && targets.indexOf(e.target) < 0) targets.push(e.target);
      });
      return { targets: targets, text: best.text, exact: true };
    }
    /* כל המילים של שם, בסדר אחר: "המורה גבעת", "יזרעאל רובע" */
    var multi = null;
    index.forEach(function (e) {
      if (e.words.length < 2 || !e.words.every(function (w) { return hasWord(t, w); })) return;
      if (!multi || e.key.length > multi.key.length || (e.key.length === multi.key.length && e.name && !multi.name)) multi = e;
    });
    if (multi) return { targets: [multi.target], text: multi.text, exact: false };
    /* מילה מזהה אחת: "ברובע" ← רובע יזרעאל. בשורת החיפוש באתר רק אחרי מילת
       מקום ("ב", "מה", "ל") - שם הטקסט הוא משפט שלם; בשדה area של הבוט בכל מקום. */
    var dist = index.distinct || {}, found = {}, foundText = '';
    Object.keys(dist).forEach(function (w) {
      if (opts && opts.partial ? hasWord(t, w) : hasLocWord(t, w)) { found[dist[w]] = true; foundText = foundText || w; }
    });
    var ft = Object.keys(found);
    if (ft.length === 1) {
      var lbl = index.filter(function (e) { return e.target === ft[0] && e.name; })[0];
      return { targets: ft, text: lbl ? lbl.text : foundText, exact: false };
    }
    if (opts && opts.partial) {
      var needle = t.replace(/^(?:(?:שכונת|שכונה|אזור|איזור|באזור|בשכונת) )+/, '').replace(/ /g, '');
      needle = needle.replace(/^(וב|ב|ה)(?=.{3})/, '');
      if (needle.length < 3) return null;
      var hits = [];
      index.forEach(function (e) {
        if (e.key.replace(/ /g, '').indexOf(needle) >= 0 && hits.indexOf(e.target) < 0) hits.push(e.target);
      });
      if (hits.length) return { targets: hits, text: text, exact: false };
      /* טעות של אות אחת בשם המלא ("גבעתהמונה"), רק כשיש יעד אחד. האתר
         לא מגיע לכאן: opts.partial הוא שדה area של הבוט, לא משפט בדף. */
      if (needle.length >= 5) {
        var fuzzy = [];
        index.forEach(function (e) {
          var key = e.key.replace(/ /g, '');
          if (key.length < 5 || !oneEdit(needle, key)) return;
          if (fuzzy.indexOf(e.target) < 0) fuzzy.push(e.target);
        });
        if (fuzzy.length === 1) {
          var flbl = index.filter(function (e) { return e.target === fuzzy[0] && e.name; })[0];
          return { targets: fuzzy, text: flbl ? flbl.text : text, exact: false };
        }
      }
    }
    return null;
  }

  /* מרחק עריכה 1: החלפה, או אות אחת שנוספה או נשמטה. לא 0. */
  function oneEdit(a, b) {
    if (a === b) return false;
    var la = a.length, lb = b.length, d = la - lb;
    if (d > 1 || d < -1) return false;
    if (la === lb) {
      var diff = 0;
      for (var i = 0; i < la; i++) if (a.charCodeAt(i) !== b.charCodeAt(i) && ++diff > 1) return false;
      return diff === 1;
    }
    var s = la < lb ? a : b, l = la < lb ? b : a, i = 0, j = 0, skipped = 0;
    while (i < s.length && j < l.length) {
      if (s.charCodeAt(i) === l.charCodeAt(j)) { i++; j++; }
      else { skipped++; j++; if (skipped > 1) return false; }
    }
    return skipped + (l.length - j) === 1;
  }

  /* השכונות של נכס, כ-targets של האינדקס. ‏hoodTarget(id) ממיר מזהה לצורת
     ה-target (באתר 'hood:'+id). ‏sales_area רק כשאין שכונה (ראו למעלה). */
  function propertyAreas(p, index, hoodTarget) {
    if (!p) return [];
    if (p.neighborhood_id !== null && p.neighborhood_id !== undefined && p.neighborhood_id !== '') {
      return [hoodTarget ? hoodTarget(p.neighborhood_id) : String(p.neighborhood_id)];
    }
    if (!p.sales_area) return [];
    var hit = findAreas(p.sales_area, index);
    return hit ? hit.targets : [];
  }

  function inAreas(p, targets, index, hoodTarget) {
    var mine = propertyAreas(p, index, hoodTarget);
    return mine.some(function (t) { return targets.indexOf(t) >= 0; });
  }

  /* שם שאינו שכונה (רחוב, יישוב, שם פרויקט - "עפולה ירוקה", "יוקה פארק"):
     הטקסט של הנכס. כאן `sales_area` כן נקרא - הוא בדיוק המקום שבו סוכן/ת
     כותב/ת שם פרויקט - כי השאלה אינה "באיזו שכונה" אלא "איפה כתוב". */
  /* ‏**בכל סדר, וחלק מהשם מספיק** (21.10.2026): "רום יעל" הוא "יעל רום",
     ו"הנשיא" הוא "הנשיא ויצמן". כל מילה של החיפוש צריכה להופיע כמילה (או
     כתחילת מילה) בטקסט של הנכס; ה' הידיעה ו"רחוב"/"שדרות" אינם חלק מההשוואה. */
  /* ‏**כתיב מלא וחסר** (31.10.2026): "העלייה", "העליה" ו"עלייה" הם מילה אחת -
     יו"ד ווי"ו כפולות מתכווצות, וה"א סופית יורדת (במילה של יותר משלוש
     אותיות, כמו ה' הידיעה). אותה פונקציה על החיפוש ועל הטקסט של הנכס, כך
     שההשוואה סימטרית והנתונים עצמם אינם משתנים. */
  var STREET_WORDS = ['רחוב', 'רח', 'שדרות', 'שד', 'דרך', 'סמטת', 'כיכר'];
  /* ‏cut מסמן מילה שאיבדה ה"א סופית. היא מתאימה רק כמילה שלמה ולא כתחילת
     מילה: "עליה" ← "עלי", ו"עלי" כתחילת מילה היה תופס את "עלית" (עפולה
     עלית) - מילה אחרת ולא כתיב אחר של אותה מילה. */
  function wordFormsRaw(s) {
    return Object.freeze(areaKey(s).split(' ').filter(function (w) { return w && STREET_WORDS.indexOf(w) < 0; })
      .map(function (w) {
        if (w.length > 3) w = w.replace(/^ה/, '');
        w = w.replace(/יי+/g, 'י').replace(/וו+/g, 'ו');
        var cut = w.length > 3 && /ה$/.test(w);
        return Object.freeze({ w: cut ? w.slice(0, -1) : w, cut: cut });
      }));
  }
  var wordFormsMemo = null;
  function wordForms(s) { return (wordFormsMemo || (wordFormsMemo = memoStr(wordFormsRaw)))(s); }
  function textWords(s) {
    return wordForms(s).map(function (f) { return f.w; });
  }

  /* ---------- מפתח שם הרחוב ----------
     העתק מדויק של public.street_name_key במסד (‏20261109090000_street_registry.sql),
     שהוא הקובע: הוא מחשב את properties.street_key ואת האינדקס הייחודי של
     רשימת הרחובות. הסדר אינו שרירותי - ה"א פותחת יורדת לפני כיווץ היו"ד
     ולפני ה"א סופית, אחרת "העליה" ו"עלייה" אינם מתכנסים. כלל כתיב חדש
     משנה את שלושתם יחד (‏SQL, כאן, והעותק ב-_shared שהבוט טוען), ו-
     scripts/street_key_test.py משווה ביניהם. ‏docs/street-registry.md. */
  function streetNameKey(name) {
    var base = String(name == null ? '' : name)
      .replace(/['"`׳״‘’“”]/g, '')
      .replace(/[־-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    var key = base
      .replace(/^(רחוב|רח|שדרות|שדרת|שד)\s+/, '')
      .replace(/^ה/, '')
      .replace(/י{2,}/g, 'י')
      .replace(/ה$/, '');
    // כמו ב-SQL: מפתח ריק חוזר לשם המקורי בלי רווחים בקצוות (‏btrim), לא לשם המנוקה
    return key || String(name == null ? '' : name).replace(/^ +| +$/g, '');
  }
  function textMatches(p, q) {
    var hood = p.neighborhood_name || (p.neighborhoods && p.neighborhoods.name) || '';
    return textHas([p.title, p.street, p.address, p.city, hood, p.sales_area].join(' '), q);
  }

  /* אותו כלל על כל טקסט - ב-CRM גם שם הבעלים, הטלפון ומספר המודעה. */
  function textHas(hay, q) {
    var needle = norm(q);
    if (!needle) return true;
    if (norm(hay).indexOf(needle) >= 0) return true;
    var qw = wordForms(q);
    if (!qw.length) return false;
    var hw = textWords(hay);
    return qw.every(function (f) {
      return hw.some(function (h) { return h === f.w || (!f.cut && f.w.length >= 3 && h.indexOf(f.w) === 0); });
    });
  }

  /* ---------- שם מקום שלא זוהה ----------
     מה שגולש/ת כתב/ה אחרי "ב" ואינו שכונה, יישוב או מילה מוכרת: "דירה ביוקה
     פארק עם ממד" ← "יוקה פארק". זה מה שנרשם ל-area_name_misses, ומשם
     מנהל/ת מאשר/ת אותו ככינוי - כך האתר והבוטים לומדים את השמות המקומיים
     (‏docs/search-core.md, "הלולאה"). עד 3 מילים, בלי ספרות, ועד המילה
     המוכרת הבאה. ‏opts.exclude - שמות שאינם חסרים (היישוב העיקרי);
     ‏opts.whole - כשלא זוהה דבר, הטקסט כולו (עד 3 מילים) הוא המועמד. */
  var KNOWN_WORD = new RegExp('^(?:' + [
    'דירה', 'דירת', 'דירות', 'בית', 'בתים', 'נכס', 'נכסים', 'משרד', 'משרדים', 'חנות', 'חנויות', 'מגרש', 'מגרשים',
    'פנטהאוז', 'פנטהאוס', 'דופלקס', 'סטודיו', 'קוטג', 'וילה', 'גג', 'גן', 'יחידת', 'יחידה', 'דיור', 'מחסן',
    'חדר', 'חדרים', 'חד', 'עם', 'בלי', 'ללא', 'עד', 'מעל', 'מתחת', 'מיליון', 'אלף', 'אלפים', 'שח', 'שקל', 'שקלים',
    'למכירה', 'להשכרה', 'לקנות', 'לקנייה', 'לקניה', 'לשכור', 'קנייה', 'קניה', 'מכירה', 'השכרה', 'שכירות',
    'מחיר', 'תקציב', 'זול', 'זולה', 'גדול', 'גדולה', 'קטן', 'קטנה', 'חדש', 'חדשה', 'קומה', 'קומת', 'קרקע',
    'מעלית', 'חניה', 'חנייה', 'ממד', 'ממק', 'מרפסת', 'מרפסות', 'שמש', 'מרוהטת', 'מרוהט', 'משופצת', 'משופץ', 'מיזוג',
    'ו', 'או', 'של', 'את', 'יש', 'רוצה', 'רוצים', 'מחפש', 'מחפשת', 'מחפשים', 'אני', 'אנחנו', 'לי', 'לנו', 'גם', 'כל',
    'גינה', 'אזור', 'האזור', 'שכונה', 'השכונה', 'העיר', 'עיר', 'מרכזי', 'מיידית', 'כניסה', 'מיידי', 'משפחה', 'זוג', 'ילדים',
    'כולל', 'סורגים', 'מקלט', 'תקרה', 'גבוהה', 'מטבחון', 'ישיבות', 'אזעקה', 'מצלמות', 'קירור', 'מזגן', 'מיזוג',
    'נגישה', 'נגיש', 'מעליות', 'חניות', 'אולם', 'אולמות', 'מסחרי', 'עסק', 'חלל', 'וילה', 'קוטג', 'סטודיו', 'דופלקס',
  ].join('|') + ')$');
  var AREA_LEAD = /^ו?(?:באזור|בשכונת|בשכונה|ברחוב|בישוב|ביישוב|בקיבוץ|במושב)$/;

  function areaCandidate(text, opts) {
    opts = opts || {};
    var words = areaKey(text).split(' ').filter(Boolean);
    var known = function (w) { return /\d/.test(w) || KNOWN_WORD.test(w) || KNOWN_WORD.test(w.replace(/^[ובלה]/, '')); };
    var out = null;
    for (var i = 0; i < words.length && !out; i++) {
      var w = words[i], first = null, start = i + 1;
      if (AREA_LEAD.test(w)) { first = words[i + 1]; start = i + 2; if (first && known(first)) first = null; }
      else {
        var m = w.match(/^ו?ב(.{2,})$/);
        if (m && !known(w) && !known(m[1])) first = m[1];
      }
      if (!first) continue;
      var got = [first];
      for (var j = start; j < words.length && got.length < 3 && !known(words[j]); j++) got.push(words[j]);
      out = got.join(' ');
    }
    if (!out && opts.whole && words.length && words.length <= 3 && !words.some(known)) out = words.join(' ');
    /* ‏bare: "חנות החשמל", "דירה הרצל" - שם בלי "ב" ובלי "ברחוב". המילים שאינן מוכרות,
       ברצף אחד של עד שלוש (הראשון). מי שקורא עם bare מוודא שיש נכסים שהשם כתוב
       אצלם (‏compileQuery), אחרת מילה לא מוכרת הייתה הופכת לאזור ריק. */
    if (!out && opts.bare) {
      for (var b = 0; b < words.length && !out; b++) {
        if (known(words[b]) || AREA_LEAD.test(words[b])) continue;
        var run = [];
        for (var c = b; c < words.length && run.length < 3 && !known(words[c]) && !AREA_LEAD.test(words[c]); c++) run.push(words[c]);
        out = run.join(' ');
      }
    }
    if (!out || out.length < 2) return null;
    var key = compactKey(out);
    if ((opts.exclude || []).some(function (x) { return x && compactKey(x) === key; })) return null;
    return out;
  }

  /* ---------- מאפיין שלא זוהה ----------
     אותה לולאה של שמות המקום, למאפיינים (24.10.2026): מה שאחרי "עם" / "כולל"
     ואינו מילה מוכרת ואינו מאפיין שזוהה - "דירה עם גינה" ← "גינה", "משרד עם
     נוף לעמק" ← "נוף לעמק". זה מה שנרשם ל-search_word_misses, ומשם מנהל/ת
     רואה מה מבקשים ואין לו מילה. **ההוספה עצמה היא קוד** (‏FEATURE_WORDS
     ודוגמה בחוזה) ולא טבלה: מאפיין חדש נוגע בטופס הנכס ובמסד, לא רק במילה. */
  var FEATURE_LEAD = /^ו?(?:עם|כולל)$/;
  function featureCandidate(text) {
    // "גינה" היא סוג (דירת גן), לא מאפיין: לא עוצרת את הסריקה ולא נרשמת ("דירה עם גינה ובריכה" ← "בריכה")
    var words = areaKey(text).split(' ').filter(function (w) { return w && !GARDEN_WORD.test(' ' + w + ' '); });
    var known = function (w) { return /\d/.test(w) || KNOWN_WORD.test(w) || KNOWN_WORD.test(w.replace(/^[ובלה]/, '')); };
    for (var i = 0; i < words.length; i++) {
      if (!FEATURE_LEAD.test(words[i])) continue;
      var got = [];
      for (var j = i + 1; j < words.length && got.length < 2 && !known(words[j]); j++) got.push(words[j]);
      var out = got.join(' ');
      if (out.length >= 2 && !featuresIn(out, { residential: true }).length && !GARDEN_WORD.test(' ' + out + ' ')) return out;
    }
    return null;
  }

  var SearchCore = {
    enableMemo: enableMemo, _raw: { norm: normRaw, areaKey: areaKeyRaw, wordForms: wordFormsRaw },
    norm: norm, textMatches: textMatches, textHas: textHas, textWords: textWords, streetNameKey: streetNameKey,
    areaCandidate: areaCandidate,
    areaKey: areaKey, compactKey: compactKey, areaNames: areaNames, areaIndex: areaIndex,
    findAreas: findAreas, propertyAreas: propertyAreas, inAreas: inAreas, hasWord: hasWord,
    FEATURES: FEATURES, hasFeature: hasFeature, hasFeatures: hasFeatures, featureFilter: featureFilter,
    FEATURE_WORDS: FEATURE_WORDS, FEATURE_LABELS: FEATURE_LABELS, featuresIn: featuresIn, featuresNote: featuresNote,
    RENT_MAX: RENT_MAX, SALE_MIN: SALE_MIN, dealFromPrice: dealFromPrice, comparablePrice: comparablePrice,
    gardenWanted: gardenWanted, FEATURE_CODES: FEATURE_CODES, knownFeature: knownFeature, featureCandidate: featureCandidate,
    PROPERTY_TYPES: PROPERTY_TYPES, PTYPE_NAMES: PTYPE_NAMES, typeIn: typeIn, typePtypes: typePtypes, botTypes: botTypes,
  };
  root.SearchCore = SearchCore;
  if (typeof module !== 'undefined' && module.exports) module.exports = SearchCore;
})(typeof window !== 'undefined' ? window : globalThis);
