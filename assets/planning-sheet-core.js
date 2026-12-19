// planning-sheet-core.js — קריאת "דף מידע תכנוני" של ועדה מקומית (מערכת UP).
//
// פונקציה טהורה: טקסט נכנס, רשומה יוצאת. בלי DOM, בלי רשת ובלי מודל.
// הדף מופק לפי סעיף 119א לחוק התכנון והבנייה, והזכויות בו כתובות בשורות
// קבועות ("תכסית - 75 % מתוכנית: ג/5681"), ולכן אפשר לקרוא אותו בלי לנחש.
//
// שלושה כללים שהקובץ הזה קיים בשבילם:
//
// 1. ערך נלקח רק משורה מתויגת. שדה שלא נמצא חוזר null ונרשם ב-missing —
//    לעולם לא מושלם מהקשר, מממוצע או מתוכנית דומה. מספר שגוי כאן הופך
//    להבטחה ללקוח/ה על מ"ר שאין.
// 2. ערך שאינו מספר ("ע+4", "כמסומן בתשריט") נשמר כטקסט (text) ואינו נכנס
//    לחישוב. compute() סופר רק value מספרי.
// 3. מה שאחרי "פרטי עורך המידע" נחתך לפני כל עיבוד: שם שמות וטלפונים של
//    עובדי הוועדה, והם אינם נשמרים ואינם מוצגים.
//
// אותו טקסט מגיע בשלוש צורות, והמפענח מכיר את כולן:
//   - pdf.js בדפדפן:   "תכסית - 75 % מתוכנית: ג/ 5681"
//   - הדבקה מהטלפון:    "תכסית - 75 % מתוכנית: ג5681/"   (המספר והלוכסן הפוכים)
//   - pdftotext:        "תכסית" / "% 75 -" / "מתוכנית: ג5681/"   (שלוש שורות)
//
// הבדיקה: scripts/planning_sheet_test.cjs, מול שני דפים אמיתיים של עפולה.

(function (root) {
  'use strict';

  var BIDI = /[‎‏‪-‮⁦-⁩﻿]/g;
  // מספר העמוד נכתב "(עמוד 3 )", "(עמוד )3" או ")עמוד 3(" — לפי מי שחילץ.
  var PAGE_MARK = /[()]\s*עמוד\s*\d*\s*[()]\s*\d*/g;
  var FURNITURE = /הופק על ידי|הצג במערכת UP/g;
  var STAFF_FROM = /פרטי עורך המידע/;
  var PLAN_REF = /מתוכנית\s*:\s*(.*)$/;
  var DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

  // הסדר קובע: תווית ארוכה לפני הקצרה שהיא מתחילה בה.
  var FIELDS = [
    ['min_lot', 'sqm', /^גודל מגרש מינימלי/],
    ['main_above', 'pct', /^שטחים למטרות עיקריות\s*-\s*על קרקעי/],
    ['main_below', 'pct', /^שטחים למטרות עיקריות\s*-\s*תת קרקעי/],
    ['main_total', 'pct', /^סה"כ שטחים למטרות עיקריות/],
    ['service_above', 'pct', /^שטחי שי?רות\s*-\s*על קרקעי/],
    ['service_below', 'pct', /^שטחי שי?רות\s*-\s*תת קרקעי/],
    ['service_total', 'pct', /^סה"כ שטחי שי?רות/],
    ['total', 'pct', /^סה"כ שטחי בניה/],
    ['units_per_dunam', 'units', /^מספר יחידות דיור לדונם/],
    ['coverage', 'pct', /^תכסית/],
    ['setback_front', 'm', /^מי?רווח\s*-\s*קדמי/],
    ['setback_rear', 'm', /^מי?רווח\s*-\s*אחורי/],
    ['setback_side_right', 'm', /^מי?רווח\s*-\s*צי?די ימני/],
    ['setback_side_left', 'm', /^מי?רווח\s*-\s*צי?די שמאלי/],
    ['setback_side', 'm', /^מי?רווח\s*-\s*צי?די/],
    ['floors_above', 'floors', /^מספר קומות מעל מפלס הכניסה למבנה/],
    ['floors_below', 'floors', /^מספר קומות מתחת מפלס הכניסה למבנה/],
    ['floors', 'floors', /^מספר קומות/],
    ['height', 'm', /^גובה מבנה/]
  ];

  // היחידה כפי שהיא נכתבת בדף. מספר בלי היחידה של השדה אינו ערך.
  var UNIT = {
    pct: /%/,
    sqm: /מ"ר/,
    m: /מ'|מטר/,
    units: /יח"ד/,
    floors: /קומות/
  };

  // מה שחייב להיות בדף כדי שהחישוב יהיה שלם. מה שחסר כאן מוצג "לא חולץ".
  var CORE_KEYS = ['total', 'coverage', 'units_per_dunam', 'height'];

  function clean(line) {
    // גרשיים וגרש עבריים (סה״כ, מ׳) הם אותם סימנים כמו ב-ASCII שהתוויות נכתבות בו.
    return String(line).replace(BIDI, '').replace(/״/g, '"').replace(/׳/g, "'")
      .replace(PAGE_MARK, ' ').replace(FURNITURE, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function toLines(text) {
    var out = [];
    String(text == null ? '' : text).split(/\r?\n|\f/).forEach(function (raw) {
      var s = clean(raw);
      if (s) out.push(s);
    });
    return out;
  }

  function num(s) {
    var m = /\d[\d,]*(?:\.\d+)?/.exec(s || '');
    if (!m) return null;
    var n = Number(m[0].replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }

  // "ג/ 5681", "ג5681/" ו-"ג,11425/" הם אותה תוכנית. הלוכסן שנדד לסוף חוזר
  // לגבול שבין האותיות לספרות: "עפ/מק22/302/" הוא "עפ/מק/22/302".
  function normPlan(raw) {
    var s = String(raw || '').replace(BIDI, '').replace(/[\s,]+/g, '');
    if (!s) return null;
    if (/\/$/.test(s) && /\d/.test(s)) {
      s = s.replace(/\/$/, '');
      var i = s.search(/\d/);
      if (i > 0 && s.charAt(i - 1) !== '/') s = s.slice(0, i) + '/' + s.slice(i);
    }
    s = s.replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, '');
    return /\d/.test(s) ? s : null;
  }

  function isoDate(s) {
    var m = DATE.exec(s || '');
    if (!m) return null;
    var d = Number(m[1]), mo = Number(m[2]);
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
    return m[3] + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
  }

  function indexOfLine(lines, re) {
    for (var i = 0; i < lines.length; i++) if (re.test(lines[i])) return i;
    return -1;
  }

  // ── פרטי הקרקע ────────────────────────────────────────────────────────────

  function parseLand(lines) {
    var land = { plan: null, lot: null, zoning: null, lotArea: null, gush: null, parcels: [], address: null };
    // תוויות העמודה ("נתוני המגרש") נוחתות באמצע הערך, לפניו או אחריו.
    var s = lines.join(' ').replace(/נתוני המגרש|נתוני המקרקעין/g, ' ').replace(/\s+/g, ' ');

    var m = /תוכנית\s*(.+?)\s*מגרש\s*(.+?)\s*יעוד קרקע\s*-?\s*(.+?)\s*,?\s*שטח מחושב[\s-]*(\d[\d,]*(?:\.\d+)?)[\s-]*מ"ר/.exec(s);
    if (m) {
      land.plan = normPlan(m[1]);
      land.lot = m[2].replace(/[\s,]+/g, '') || null;
      land.zoning = m[3].replace(/\s*,\s*$/, '').replace(/\s+,/g, ',').trim() || null;
      land.lotArea = num(m[4]);
    }

    // "חלקה" ביחיד היא מספר אחד: בלי זה מספר הבית שאחריה ("52" ואז "308 ...")
    // היה נכנס לרשימה, והדף היה מתקבל גם לחלקה 308. ברבים הרשימה נמשכת עד
    // המילה הראשונה, ומספר של יותר מחמש ספרות אינו חלקה.
    var g = /גוש\s*(\d{1,7})\s*(?:חלקה\s*(\d{1,5})(?!\d)|חלקות\s*((?:\d+[\s,]*)+))/.exec(s);
    if (g) {
      land.gush = Number(g[1]);
      var seen = {};
      ((g[2] || g[3]).match(/\d+/g) || []).forEach(function (p) { if (p.length <= 5) seen[Number(p)] = 1; });
      land.parcels = Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
      var rest = s.slice(g.index + g[0].length).replace(/(^|\s)כתובת(\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
      // הכתובת מועתקת כמו שהיא, ורק כשיש בה אותיות: היא לזיהוי בעין, לא לחישוב.
      // בהדבקה וב-pdftotext הפסיק נודד לפני המספר: "וייצמן ,32 משה" הוא "וייצמן 32, משה".
      if (/[א-ת]/.test(rest)) {
        land.address = rest.replace(/\s*,(\d[\d+]*)\s*/g, ' $1, ').replace(/\s+,/g, ',')
          .replace(/\s+/g, ' ').replace(/,\s*$/, '').trim().slice(0, 300);
      }
    }
    return land;
  }

  // ── טבלאות התוכניות ───────────────────────────────────────────────────────

  var TABLE_HEAD = /^(?:תוכנית|סטטוס|תאריך|תקנון|תשריטים|נספחים|אתר|הנדסי)$/;

  // מחזיר null כשהעמודות הפוכות (pdftotext -layout: התאריך לפני התוכנית).
  // שם כל תאריך היה נצמד לתוכנית שמעליו, בלי שום סימן שמשהו השתבש.
  function parsePlanTable(lines) {
    var rows = [], cur = null, reversed = false;
    function flush() {
      if (!cur) return;
      // "תמ"א" + "38" היא "תמ"א 38"; קידומת עם לוכסן ("עפ/מק/") נדבקת בלי רווח.
      var word = cur.parts.length > 1 && !/[\d\/]/.test(cur.parts[0]) ? cur.parts[0] : null;
      var plan = normPlan(cur.parts.slice(word ? 1 : 0).join(''));
      if (word && plan) plan = word + ' ' + plan;
      if (plan) rows.push({ plan: plan, status: cur.status.join(' ') || null, date: cur.date });
      cur = null;
    }
    lines.join(' ').split(' ').forEach(function (tok) {
      if (!tok || tok === '-' || TABLE_HEAD.test(tok)) return;
      if (DATE.test(tok)) {
        if (!cur || cur.date) reversed = true; else cur.date = isoDate(tok);
        return;
      }
      // סטטוס הוא מילה בלי ספרה ובלי לוכסן ("בתוקף"); קידומת תוכנית נושאת לוכסן.
      // אחרי שלשורה כבר יש תאריך, מילה כזו פותחת תוכנית חדשה ("תמ"א 38").
      if (!/[\d\/]/.test(tok)) {
        if (cur && !cur.date) { cur.status.push(tok); return; }
        if (!cur) return;
        flush();
        cur = { parts: [tok], status: [], date: null };
        return;
      }
      // מספר תוכנית ארוך נשבר לשתי שורות: "עפ/מק/" ואחריה "6/5681". ההמשך
      // מצטרף רק לקידומת שעדיין אין בה ספרה, אחרת הוא תוכנית חדשה.
      var started = cur && (cur.status.length || cur.date);
      var prefixOnly = cur && !/\d/.test(cur.parts.join(''));
      if (cur && (prefixOnly || !started)) { cur.parts.push(tok); return; }
      flush();
      cur = { parts: [tok], status: [], date: null };
    });
    flush();
    return reversed ? null : rows;
  }

  // ── זכויות הבנייה ─────────────────────────────────────────────────────────

  function fieldOf(line) {
    for (var i = 0; i < FIELDS.length; i++) {
      var m = FIELDS[i][2].exec(line);
      if (!m) continue;
      var rest = line.slice(m[0].length);
      // אחרי התווית מותר רק סוף שורה, " - ערך" או "מתוכנית:". כל המשך אחר
      // אומר שזו שורת טקסט חופשי שמתחילה במקרה באותן מילים.
      if (rest && !/^\s*(?:-|מתוכנית\s*:)/.test(rest)) return null;
      return { key: FIELDS[i][0], kind: FIELDS[i][1], rest: rest };
    }
    return null;
  }

  function barePlan(line) {
    return isBarePlan(line) ? normPlan(PLAN_REF.exec(line)[1]) : null;
  }

  function isBarePlan(line) { return /^מתוכנית\s*:/.test(line); }

  // שבר ערך של pdftotext: "% 180 -", "- 600 מ"ר", "10 - יח"ד".
  function isValueFragment(line, kind) {
    return /\d/.test(line) && UNIT[kind].test(line) && /-/.test(line) && line.length <= 24 &&
      !/[א-ת]{4,}/.test(line.replace(/מטר|קומות/g, ''));
  }

  function valueFrom(s, kind) {
    if (!s || !UNIT[kind].test(s)) return null;
    return num(s);
  }

  // השורה שמתחת לערך חוזרת עליו ("%180", "6 מטר"). היא הערה רק כשיש בה יותר.
  function restates(note, value) {
    if (value == null) return false;
    var m = /^%?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:%|מטר|מ'|מ"ר|יח"ד(?: לדונם)?)?\s*\.?$/.exec(note);
    return !!m && Number(m[1].replace(/,/g, '')) === value;
  }

  function parseRights(lines, flags) {
    // בצורה ה"שורתית" (pdf.js, הדבקה) התווית והתוכנית באותה שורה, ושורת
    // "מתוכנית:" בודדת שייכת לתווית שאחריה. ב-pdftotext היא שייכת לקודמת.
    // לפי הרוב ולא לפי שורה אחת: משפט בגוף תוכנית יכול להכיל "מתוכנית:".
    var same = 0, alone = 0;
    lines.forEach(function (l) {
      if (isBarePlan(l)) alone++; else if (/מתוכנית\s*:/.test(l)) same++;
    });
    var inline = same >= alone;
    var found = {};

    for (var i = 0; i < lines.length; i++) {
      var f = fieldOf(lines[i]);
      if (!f) continue;

      var plan = null, valueText = f.rest;
      var ref = PLAN_REF.exec(f.rest);
      if (ref) { plan = normPlan(ref[1]); valueText = f.rest.slice(0, ref.index); }

      var j = i + 1;
      if (!inline) {
        if (j < lines.length && !/\d/.test(valueText) && isValueFragment(lines[j], f.kind)) { valueText = lines[j]; j++; }
        if (!plan && j < lines.length && isBarePlan(lines[j])) { plan = barePlan(lines[j]); j++; }
      } else if (!plan && i > 0 && isBarePlan(lines[i - 1])) {
        plan = barePlan(lines[i - 1]);
      }

      // גוף הסעיף: עד הכותרת הבאה. שלוש שורות מספיקות כדי לדעת מה ההערה
      // והאם יש עוד; את ההוראות עצמן קוראים בדף.
      var body = [];
      for (var b = j; b < lines.length && body.length < 3; b++) {
        if (/מתוכנית\s*:/.test(lines[b]) || fieldOf(lines[b]) ||
            (!inline && b + 1 < lines.length && isBarePlan(lines[b + 1]))) break;
        body.push(lines[b]);
      }

      var value = valueFrom(valueText, f.kind);
      // תווית בלי ערך, והשורה שמתחתיה היא הערך ("%75", "6 מטר"): עדיין שורה
      // מתויגת. שורה שרק פותחת במספר ("40 % משטח הגג") היא משפט על משהו אחר -
      // חוץ מגובה מבנה, שכך הוא נכתב בדף ("18 מטר גובה ק. קרקע מקס' 5.9 מ'").
      if (value == null && body.length) {
        var lead = /^%?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|מטר|מ'|מ"ר|יח"ד|קומות)/.exec(body[0]);
        var bare = /^%?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:%|מטר|מ'|מ"ר|יח"ד(?: לדונם)?|קומות)?\s*\.?$/.test(body[0]);
        if (bare) value = valueFrom(body[0], f.kind);
        else if (lead && f.key === 'height') value = valueFrom(lead[0], f.kind);
      }
      // השורה שחוזרת על הערך ("0 מטר.") אינה הערה; ההערה היא מה שאחריה.
      if (body.length && restates(body[0], value)) body.shift();
      var note = body[0] || null;

      var entry = {
        value: value,
        unit: f.kind,
        // "ע+ 4" ו-"ע4+" (pdftotext) הם אותו "ע+4".
        text: value == null && note
          ? note.replace(/\s*\+\s*/g, '+').replace(/^ע(\d+)\+$/, 'ע+$1').slice(0, 200) : null,
        plan: plan,
        note: value != null && note ? note.slice(0, 200) : null
      };
      // אחרי ההערה יש עוד הוראות בדף (קו בניין 0 "רק בקומה המסחרית", למשל).
      if (body.length > 1) entry.more = true;
      // "3 מטר כמסומן בתשריט": המספר שבדף כפוף לתשריט, והתשריט אינו בדף.
      // הערך נשאר, ומי שמציג אותו חייב לומר שהוא לאימות מול התשריט.
      if (note && /תשריט/.test(note)) entry.perTashrit = true;
      (found[f.key] = found[f.key] || []).push(entry);
      i = j - 1;
    }

    var rights = {};
    Object.keys(found).forEach(function (key) {
      var list = found[key];
      var withValue = list.filter(function (e) { return e.value != null; });
      var pick = withValue[0] || list.filter(function (e) { return e.text; })[0] || null;
      if (!pick) return;
      // אותו שדה משתי תוכניות עם מספרים שונים: לא בוחרים בשביל הסוכן/ת.
      if (withValue.some(function (e) { return e.value !== withValue[0].value; })) {
        flags.push('conflict:' + key);
        pick = { value: null, unit: pick.unit, text: null, plan: null, note: null,
          options: withValue.map(function (e) { return { value: e.value, plan: e.plan }; }) };
      }
      rights[key] = pick;
    });
    return rights;
  }

  function val(rights, key) { return rights[key] && rights[key].value != null ? rights[key].value : null; }

  // עיקרי ושירות: ה"סה"כ" של הדף קודם, ובלעדיו העל-קרקעי.
  function pctOf(rights, kind) {
    var t = val(rights, kind + '_total');
    return t != null ? t : val(rights, kind + '_above');
  }
  function mainPct(rights) { return pctOf(rights, 'main'); }
  function servicePct(rights) { return pctOf(rights, 'service'); }

  // ── הכניסה ────────────────────────────────────────────────────────────────

  function parse(text) {
    var lines = toLines(text);
    var cut = indexOfLine(lines, STAFF_FROM);
    if (cut >= 0) lines = lines.slice(0, cut);

    if (lines.join('').replace(/\s/g, '').length < 200) return { ok: false, reason: 'no_text' };

    var iLand = indexOfLine(lines, /^פרטי הקרקע/);
    var iApproved = indexOfLine(lines, /^תוכניות מאושרות/);
    var iDeposited = indexOfLine(lines, /^תוכניות מופקדות/);
    var iRights = indexOfLine(lines, /^זכויות בנייה ותכליות/);
    var hasTitle = indexOfLine(lines, /דף מידע תכנוני/) >= 0;
    // סעיף הזכויות, ועוד אחד משני הסימנים האחרים (בהדבקה הכותרת לפעמים נחתכת).
    if (iRights < 0 || (!hasTitle && iLand < 0)) {
      return { ok: false, reason: 'not_sheet' };
    }

    var flags = [];
    var issued = null;
    lines.some(function (l) {
      var m = /הופק בתאריך\s*(\d{1,2}\/\d{1,2}\/\d{4})/.exec(l);
      if (m) issued = isoDate(m[1]);
      return !!m;
    });

    var land = parseLand(iLand >= 0
      ? lines.slice(iLand + 1, iApproved > iLand ? iApproved : (iRights > iLand ? iRights : lines.length))
        // בהדבקה מהטלפון כותרת העמוד הבא נדבקת לסוף הבלוק.
        .filter(function (l) { return !/^(?:הופק בתאריך|לכבוד|מס' בקשה|מהות ה?בקשה)/.test(l) && l !== 'כתובת:'; })
      : []);

    var endApproved = iDeposited > iApproved ? iDeposited : iRights;
    var plans = iApproved >= 0 && endApproved > iApproved ? parsePlanTable(lines.slice(iApproved + 1, endApproved)) : [];
    var deposited = iDeposited >= 0 && iRights > iDeposited ? parsePlanTable(lines.slice(iDeposited + 1, iRights)) : [];
    if (!plans || !deposited) flags.push('plans_unread');
    plans = plans || [];
    deposited = deposited || [];

    var rightsLines = lines.slice(iRights + 1);
    var rights = parseRights(rightsLines, flags);

    // תוכנית כוללנית אינה מקנה זכויות, והדף עצמו אומר זאת במפורש.
    var comprehensive = [];
    rightsLines.forEach(function (l) {
      var m = /תכנית\s*(\d{3}-\d{7}|\S+?)\s*היא תכנית כוללנית/.exec(l);
      var p = m && normPlan(m[1]);
      if (p && comprehensive.indexOf(p) < 0) comprehensive.push(p);
    });

    var main = mainPct(rights), service = servicePct(rights), total = val(rights, 'total');
    if (main != null && service != null && total != null && Math.abs(main + service - total) > 0.01) {
      flags.push('sum_mismatch');
    }

    var missing = CORE_KEYS.filter(function (k) { return !rights[k] || (rights[k].value == null && !rights[k].text); });
    if (land.gush == null || !land.parcels.length) missing.push('parcel');
    if (land.lotArea == null) missing.push('lot_area');

    return {
      ok: true,
      issued: issued,
      land: land,
      plans: plans,
      deposited: deposited,
      comprehensive: comprehensive,
      rights: rights,
      flags: flags,
      missing: missing
    };
  }

  // רשומה של parse, או אותה רשומה כפי שהיא חוזרת מהמסד (‏cleanSheet בשרת אינה
  // שומרת את ok). נבדק לפי מה שהפונקציות קוראות, לא לפי הדגל.
  function isRecord(record) {
    return !!record && record.ok !== false && !!record.land && !!record.rights;
  }

  // הדף שייך לחלקה שנבדקת? מגרש יכול לכלול כמה חלקות, ודי שאחת מהן תתאים.
  function matchesParcel(record, gush, helka) {
    if (!isRecord(record) || record.land.gush == null) return false;
    return Number(record.land.gush) === Number(gush) && record.land.parcels.indexOf(Number(helka)) >= 0;
  }

  function sqm(pct, area) { return pct == null ? null : Math.round(pct * area) / 100; }

  // כמה מותר, כמה בנוי, כמה נשאר — לפי שטח החלקה ולפי מה שהסוכן/ת הזין/ה
  // מההיתר (עיקרי ושירות, או builtTotal לבד). בלי שטח בנוי אין "נשאר": שדה ריק אינו אפס.
  function compute(record, input) {
    var area = Number(input && input.area);
    if (!isRecord(record) || !(area > 0)) return null;
    var r = record.rights;
    var main = mainPct(r), service = servicePct(r), total = val(r, 'total');
    // סה"כ שחסר בדף משלימים מעיקרי ועוד שירות. סה"כ שיש עליו סתירה בין
    // תוכניות - לא: הליבה סירבה לבחור, והחישוב אינו בוחר במקומה.
    if (total == null && !r.total && main != null && service != null) total = main + service;

    function built(v) { return v === '' || v == null || !isFinite(Number(v)) || Number(v) < 0 ? null : Number(v); }
    function left(allowed, used) { return allowed == null || used == null ? null : Math.round((allowed - used) * 100) / 100; }

    var bMain = built(input.builtMain), bService = built(input.builtService);
    // builtTotal: סה"כ בנוי בלי פירוק לעיקרי ושירות (כיתוב לגבריאלה, "בנוי 140 מ"ר").
    var bTotal = bMain != null && bService != null ? bMain + bService : built(input.builtTotal);
    var allowed = { main: sqm(main, area), service: sqm(service, area), total: sqm(total, area) };
    var units = val(r, 'units_per_dunam');

    return {
      area: area,
      allowed: allowed,
      built: { main: bMain, service: bService, total: bTotal },
      remaining: {
        main: left(allowed.main, bMain),
        service: left(allowed.service, bService),
        total: left(allowed.total, bTotal)
      },
      coverage: sqm(val(r, 'coverage'), area),
      units: units == null ? null : Math.floor(units * area / 1000 + 1e-9),
      // חריגה אינה "0 נשאר": היא אומרת שהמספרים שהוזנו אינם תואמים את הדף.
      over: bTotal != null && allowed.total != null && bTotal > allowed.total
    };
  }

  // ── תצוגה ────────────────────────────────────────────────────────────────
  // שם לכל שדה, בסדר שבו הוא מוצג. הדף, ואחריו ה-CRM וגבריאלה, מציגים מאותה
  // רשימה: שדה שנוסף ל-FIELDS בלי שם כאן היה מחולץ, נשמר ולא מוצג, ולכן
  // scripts/planning_sheet_test.cjs משווה את שתי הרשימות.
  var LABELS = [
    ['total', 'סה"כ שטחי בנייה'], ['main_total', 'שטח עיקרי'], ['main_above', 'עיקרי - על קרקעי'],
    ['main_below', 'עיקרי - תת קרקעי'], ['service_total', 'שטחי שירות'], ['service_above', 'שירות - על קרקעי'],
    ['service_below', 'שירות - תת קרקעי'], ['coverage', 'תכסית'], ['units_per_dunam', 'יחידות דיור לדונם'],
    ['floors', 'מספר קומות'], ['floors_above', 'קומות מעל מפלס הכניסה'], ['floors_below', 'קומות מתחת למפלס הכניסה'],
    ['height', 'גובה מבנה'], ['setback_front', 'קו בניין קדמי'], ['setback_rear', 'קו בניין אחורי'],
    ['setback_side', 'קו בניין צדדי'], ['setback_side_right', 'קו בניין צדדי ימני'],
    ['setback_side_left', 'קו בניין צדדי שמאלי'], ['min_lot', 'גודל מגרש מינימלי']
  ];
  var UNIT_TEXT = { pct: '%', sqm: ' מ"ר', m: " מ'", units: ' יח"ד', floors: ' קומות' };

  function fmt(n) { return Number(n).toLocaleString('he-IL', { maximumFractionDigits: 2 }); }

  // השורות להצגה: מה שחולץ, ועוד שדה מרכזי שהדף לא נתן (value: null, "לא חולץ").
  // value הוא טקסט מוכן: מספר עם יחידה, הערכים שהתוכניות חלוקות בהם, או נוסח הדף.
  function describe(record) {
    if (!isRecord(record)) return [];
    var missing = record.missing || [], rows = [];
    LABELS.forEach(function (pair) {
      var r = record.rights[pair[0]];
      if (!r) {
        if (missing.indexOf(pair[0]) >= 0) rows.push({ key: pair[0], label: pair[1], value: null, isText: false, notes: [] });
        return;
      }
      var u = UNIT_TEXT[r.unit] || '', split = !!(r.options && r.options.length), value;
      if (r.value != null) value = fmt(r.value) + u;
      else if (split) value = r.options.map(function (o) { return fmt(o.value) + u + (o.plan ? ' (' + o.plan + ')' : ''); }).join(' או ');
      else value = r.text || '';
      rows.push({
        key: pair[0], label: pair[1], value: value, isText: r.value == null, perTashrit: !!r.perTashrit,
        notes: [
          split ? 'התוכניות חלוקות, ולכן לא נבחר ערך' : (r.plan ? 'מתוכנית ' + r.plan : ''),
          r.note || '',
          r.perTashrit ? 'הדף מפנה לתשריט - הערך בפועל לפי התשריט' : '',
          r.more ? 'יש הוראות נוספות בדף המידע' : ''
        ].filter(Boolean)
      });
    });
    return rows;
  }

  // שטח המגרש לחישוב. האחוזים בדף הם משטח המגרש, והדף נותן אותו - אבל מגרש של
  // כמה חלקות (עפ/מק/22/302: 21 חלקות) אינו השטח של החלקה שנבדקה, ואז ברירת
  // המחדל היא השטח הרשום שלה. from אומר מאיפה המספר, כדי שיוצג ליד השדה.
  function lotArea(record, registered) {
    var land = (record && record.land) || {};
    var sheet = Number(land.lotArea) > 0 ? Number(land.lotArea) : null;
    var reg = Number(registered) > 0 ? Number(registered) : null;
    var single = (land.parcels || []).length === 1;
    if (sheet && (single || !reg)) return { area: sheet, from: 'sheet' };
    return reg ? { area: reg, from: 'registered' } : { area: null, from: null };
  }

  // פריטי הטקסט של pdf.js -> הטקסט ש-parse קורא: פריטים באותו גובה הם שורה,
  // מימין לשמאל, והעמודים מופרדים. pages: מערך לכל עמוד של { str, transform }.
  // זו הצורה של scripts/fixtures/planning_sheet/*.pdfjs.txt - שינוי כאן משנה
  // את מה שהמפענח נבדק מולו.
  var ROW_GAP = 2.5;   // בנקודות PDF. שורות הדף רחוקות זו מזו פי כמה
  function textFromItems(pages) {
    return pages.map(function (items) {
      var list = [];
      items.forEach(function (it) {
        if (it && it.str && it.str.trim()) list.push({ x: it.transform[4], y: it.transform[5], s: it.str });
      });
      list.sort(function (a, b) { return b.y - a.y; });
      // שורה = פריטים שהגובה שלהם קרוב לראשון בה. לא עיגול לרשת קבועה: תווית
      // ב-700.4 והערך שלה ב-700.6 היו נופלים לשני צדי הגבול ונקראים כשתי שורות.
      var rows = [], top = null;
      list.forEach(function (it) {
        if (top === null || top - it.y > ROW_GAP) { rows.push([]); top = it.y; }
        rows[rows.length - 1].push(it);
      });
      return rows.map(function (row) {
        return row.sort(function (a, b) { return b.x - a.x; }).map(function (i) { return i.s; }).join(' ');
      }).join('\n');
    }).join('\n\f\n');
  }

  // דף שהופק לפני יותר מזה מקבל הערה להפיק עדכני - בדף, ב-CRM ובתשובה של גבריאלה
  var STALE_DAYS = 90;

  root.PlanningSheet = {
    parse: parse,
    compute: compute,
    matchesParcel: matchesParcel,
    normPlan: normPlan,
    describe: describe,
    lotArea: lotArea,
    textFromItems: textFromItems,
    fmt: fmt,
    STALE_DAYS: STALE_DAYS,
    isStale: function (sheet, now) {
      var t = sheet && sheet.issued ? Date.parse(sheet.issued) : NaN;
      return isFinite(t) && (now == null ? Date.now() : now) - t > STALE_DAYS * 86400000;
    },
    // תקרות הקובץ, לדפדפן ולשרת כאחד: קובץ שמתקבל ב-/plan מתקבל גם בוואטסאפ
    MAX_PDF_BYTES: 15 * 1024 * 1024,
    MAX_PAGES: 40,
    // העמוד הראשון מספיק כדי לדעת שזה *אינו* דף מידע (הכותרת ו"פרטי הקרקע"
    // יושבים בו) - השרת עוצר שם, ואינו מחלץ 40 עמודים של חוזה
    firstPageLooksLikeSheet: function (text) {
      // אותו ניקוי של parse (סימני כיוון, רווחים), אחרת דף שמתקבל ב-/plan נדחה כאן
      return toLines(text).some(function (l) { return /דף מידע תכנוני|^פרטי הקרקע/.test(l); });
    },
    CORE_KEYS: CORE_KEYS,
    LABELS: LABELS,
    FIELD_KEYS: FIELDS.map(function (f) { return f[0]; })
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
