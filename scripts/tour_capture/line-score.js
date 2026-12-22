// בדיקת הקווים של שלב 4 (docs/virtual-tour-360.md, "שדרוג ובקרה"): כמה מהקווים בתמונה המשודרגת
// יושבים על קו שהיה כבר בפנורמה הגולמית. מודל שהמציא חלון בקיר אטום, או הפך מראה לחלון, מוסיף
// קווים שאין להם מקור, והציון יורד. רץ בדף שעובד הצילום כבר פתח (canvas), בלי ספרייה.
//
// אותו אלגוריתם כמו הבדיקה בפייתון שבה נקבע הסף (ניסוי 17-18.12.2026, 14 חדרים):
//   שתי התמונות ב-2048x1024, אפור, טשטוש גאוסי סיגמה 2, גרדיאנט בהפרש מרכזי, קצה = 8% העליונים;
//   קצוות הגולמית מורחבים בריבוע 9x9 (רדיוס 4); הציון = חלק הקצוות של המשודרגת שנופלים בתוכם.
// ההפרש מהפייתון (הקטנה בדפדפן ולא Lanczos) נמדד על 7 חדרים: עד 3 נקודות, תמיד כלפי מטה.
//
// נטען בדף כ-script ומגדיר:
//   window.lineBase(key, rawSrc, doors, rails) - קצוות הגולמית, מורחבים, ומפות האזורים החלקים, נשמרים בדף תחת key
//   window.lineScore(key, outSrc)  -> {score: 0 עד 1, view, door: פיקסלים} מול הבסיס שנשמר (הנוף והפתחים - למטה)
//   window.lineDrop(key)           - שחרור הבסיס כשהנקודה הוכרעה
(function () {
  var W = 2048, H = 1024;

  function load(src) {
    return new Promise(function (ok, fail) {
      var img = new Image();
      img.onload = function () { ok(img); };
      img.onerror = function () { fail(new Error("image_decode")); };
      img.src = src;
    });
  }

  // RGBA בגודל w×h. שתי הבדיקות עוברות כאן, ושני הספים נקבעו על ההקטנה הזו
  function pixels(img, w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }

  function gray(img) {
    var d = pixels(img, W, H), g = new Float32Array(W * H);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114;
    return g;
  }

  // טשטוש גאוסי נפרד (שורות ואז עמודות), סיגמה 2, עם שכפול השוליים
  function blur(src) {
    var s = 2, r = 6, k = [], sum = 0, i, t;
    for (i = -r; i <= r; i++) { t = Math.exp(-(i * i) / (2 * s * s)); k.push(t); sum += t; }
    for (i = 0; i < k.length; i++) k[i] /= sum;
    var tmp = new Float32Array(W * H), out = new Float32Array(W * H), y, x, a;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      a = 0;
      for (i = -r; i <= r; i++) a += k[i + r] * src[y * W + Math.min(W - 1, Math.max(0, x + i))];
      tmp[y * W + x] = a;
    }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      a = 0;
      for (i = -r; i <= r; i++) a += k[i + r] * tmp[Math.min(H - 1, Math.max(0, y + i)) * W + x];
      out[y * W + x] = a;
    }
    return out;
  }

  function edges(img) {
    var g = blur(gray(img)), m = new Float32Array(W * H), x, y, gx, gy;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      gx = x > 0 && x < W - 1 ? g[y * W + x + 1] - g[y * W + x - 1] : 0;
      gy = y > 0 && y < H - 1 ? g[(y + 1) * W + x] - g[(y - 1) * W + x] : 0;
      m[y * W + x] = Math.sqrt(gx * gx + gy * gy);
    }
    var sorted = Float32Array.from(m).sort(), thr = sorted[Math.floor(0.92 * (sorted.length - 1))];
    var e = new Uint8Array(W * H);
    for (var i = 0; i < e.length; i++) e[i] = m[i] > thr ? 1 : 0;
    return e;
  }

  // הרחבה בריבוע (2r+1): מקסימום על השורה ואז על העמודה
  function dilate(e, r) {
    var tmp = new Uint8Array(W * H), out = new Uint8Array(W * H), x, y, i, v;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      v = 0;
      for (i = Math.max(0, x - r); i <= Math.min(W - 1, x + r) && !v; i++) v = e[y * W + i];
      tmp[y * W + x] = v;
    }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      v = 0;
      for (i = Math.max(0, y - r); i <= Math.min(H - 1, y + r) && !v; i++) v = tmp[i * W + x];
      out[y * W + x] = v;
    }
    return out;
  }

  // ---- בדיקת הנוף (ניסוי 19.12.2026, 61 תמונות של דירה 19) ----
  // בדיקת הקווים אינה מבדילה בין קיר לנוף: פתח שהמודל המציא בקיר חלק נותן מעט קווים חדשים, וכמה מהם
  // נופלים על קווים קיימים (חדר הכביסה עבר ב-71-84%). כאן מחפשים את מה שהמציאו על משטח שהיה חלק:
  // אזור בהיר ואחיד בגולמית (קיר, תקרה), שבמשודרגת יש בו מרקם צבעוני (עצים, בניינים, שמיים, מראה חדשה).
  // הכול ב-512x256; התוצאה = גודל האזור הרציף הגדול ביותר בפיקסלים. ממה שהיה כבר כחלחל בגולמית (חלון,
  // שמיים אמיתיים) מתעלמים, עם שוליים של 6 פיקסלים.
  var VW = 512, VH = 256;

  // בהירות כממוצע פשוט של שלושת הערוצים (לא המשקלות של gray): הספים 150, 2.5 ו-14 נקבעו עליו
  function meanL(d) {
    var L = new Float32Array(VW * VH);
    for (var i = 0, j = 0; i < L.length; i++, j += 4) L[i] = (d[j] + d[j + 1] + d[j + 2]) / 3;
    return L;
  }

  // ממוצע בחלון k×k (השוליים משוכפלים), נפרד לשורות ועמודות
  function boxMean(src, k) {
    var r = k >> 1, tmp = new Float32Array(VW * VH), out = new Float32Array(VW * VH), x, y, i, a;
    for (y = 0; y < VH; y++) for (x = 0; x < VW; x++) {
      a = 0;
      for (i = -r; i <= r; i++) a += src[y * VW + Math.min(VW - 1, Math.max(0, x + i))];
      tmp[y * VW + x] = a / k;
    }
    for (y = 0; y < VH; y++) for (x = 0; x < VW; x++) {
      a = 0;
      for (i = -r; i <= r; i++) a += tmp[Math.min(VH - 1, Math.max(0, y + i)) * VW + x];
      out[y * VW + x] = a / k;
    }
    return out;
  }

  // סטיית התקן של הבהירות בחלון k×k
  function localStd(L, k) {
    var sq = new Float32Array(L.length);
    for (var i = 0; i < L.length; i++) sq[i] = L[i] * L[i];
    var m = boxMean(L, k), m2 = boxMean(sq, k), out = new Float32Array(L.length);
    for (i = 0; i < L.length; i++) out[i] = Math.sqrt(Math.max(m2[i] - m[i] * m[i], 0));
    return out;
  }

  // הרחבה/כרסום בצלב (4 שכנים), n פעמים - כמו scipy, שבו נקבע הסף; לא הריבוע של dilate למעלה. בכרסום מחוץ לתמונה נחשב 0
  function morph(m, n, grow) {
    for (var t = 0; t < n; t++) {
      var o = new Uint8Array(m.length);
      for (var y = 0; y < VH; y++) for (var x = 0; x < VW; x++) {
        var i = y * VW + x, l = x > 0 ? m[i - 1] : 0, r = x < VW - 1 ? m[i + 1] : 0,
          u = y > 0 ? m[i - VW] : 0, d = y < VH - 1 ? m[i + VW] : 0;
        o[i] = grow ? (m[i] | l | r | u | d) : (m[i] & l & r & u & d);
      }
      m = o;
    }
    return m;
  }

  // הרכיב הרציף (4 שכנים) הגדול ביותר
  function largest(m) {
    var seen = new Uint8Array(m.length), stack = new Int32Array(m.length), best = 0;
    for (var s = 0; s < m.length; s++) {
      if (!m[s] || seen[s]) continue;
      var top = 0, size = 0;
      stack[top++] = s; seen[s] = 1;
      while (top) {
        var i = stack[--top], x = i % VW;
        size++;
        var nb = [x > 0 ? i - 1 : -1, x < VW - 1 ? i + 1 : -1, i - VW, i + VW];
        for (var j = 0; j < 4; j++) {
          var q = nb[j];
          if (q >= 0 && q < m.length && m[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; }
        }
      }
      if (size > best) best = size;
    }
    return best;
  }

  // מהגולמית: flat - קיר בהיר וחלק (בדיקת הנוף), calm - כל מה שחלק, גם כהה, חוץ משמיים שכבר היו (בדיקת הפתחים:
  // עננים שהשדרוג מוסיף לשמיים של חלון אמיתי, שרואים דרך מסדרון עיוור, אינם המצאה. נבדק: אינו מוריד אף המצאה)
  // כחלחל ברינדור (שמיים, וחלון שרואים דרכו שמיים): כחול גבוה מאדום ב-8 ומעלה. RGBA בכל גודל
  function bluish(d) {
    var b = new Uint8Array(d.length / 4);
    for (var i = 0, j = 0; i < b.length; i++, j += 4) b[i] = d[j + 2] > d[j] + 8 ? 1 : 0;
    return b;
  }

  function rawMasks(d) {
    var n = VW * VH, L = meanL(d), blue = bluish(d), i;
    var sd = localStd(L, 7), sd5 = localStd(L, 5), near = morph(blue, 6, true), sky = morph(blue, 2, true),
      f = new Uint8Array(n), calm = new Uint8Array(n);
    for (i = 0; i < n; i++) {
      f[i] = sd[i] < 2.5 && L[i] > 150 && !near[i] ? 1 : 0;
      calm[i] = sd5[i] < 4 && !sky[i] ? 1 : 0;
    }
    return { flat: morph(f, 2, false), calm: calm };
  }

  // ---- בדיקת הפתחים (19.12.2026, 69 תמונות של חמש הריצות) ----
  // בדיקת הנוף מתעלמת מסביבת מה שהיה כחלחל ברינדור (חלון, שמיים), ולכן פספסה נוף בפתח קטן אל מרפסת שירות
  // סגורה, שמעליה רואים שמיים. כאן העובד מעביר, מהמודל, את הפתחים שמובילים לחלל בלי חלון, בלי הזזה ובלי מעקה
  // (doors: {yaw, half, top, bot} במעלות, doorWindows ב-_shared/pano-upgrade.ts), ובתוכם כל מרקם חדש הוא המצאה: דרך
  // פתח כזה רואים רק קירות, גם שני חדרים הלאה. הפתיחה (כרסום והרחבה, פעמיים) מוחקת קווים דקים - קיר שזז מעט
  // וקיבל גוון - ומשאירה כתמים של נוף. התוצאה: מספר הפיקסלים בפתח הגרוע ביותר.
  function doorScore(calm, sd, doors) {
    var n = VW * VH, m = new Uint8Array(n), best = 0, i;
    for (i = 0; i < n; i++) m[i] = calm[i] && sd[i] > 14 ? 1 : 0;
    m = morph(morph(m, 2, false), 2, true);
    doors.forEach(function (dr) {
      var cx = (dr.yaw + 180) / 360 * VW, hw = dr.half / 360 * VW, c = 0,
        y0 = Math.max(0, Math.floor((90 - dr.top) / 180 * VH)), y1 = Math.min(VH, Math.floor((90 - dr.bot) / 180 * VH) + 1);
      for (var x = Math.floor(cx - hw); x < cx + hw; x++) {
        var xx = ((x % VW) + VW) % VW;
        for (var y = y0; y < y1; y++) c += m[y * VW + xx];
      }
      if (c > best) best = c;
    });
    return best;
  }

  function invented(base, d) {
    var n = VW * VH, L = meanL(d), sat = new Float32Array(n), i, j;
    for (i = 0, j = 0; i < n; i++, j += 4) {
      var mx = Math.max(d[j], d[j + 1], d[j + 2]), mn = Math.min(d[j], d[j + 1], d[j + 2]);
      sat[i] = (mx - mn) / (mx + 1e-3);
    }
    var sd = localStd(L, 5), ms = boxMean(sat, 5), m = new Uint8Array(n);
    for (i = 0; i < n; i++) m[i] = base.flat[i] && sd[i] > 14 && ms[i] > 0.12 ? 1 : 0;
    return { view: largest(morph(morph(m, 1, false), 1, true)), door: doorScore(base.calm, sd, base.doors) };
  }

  // מסמן ב-m (W×H) את המלבנים {yaw, half, top, bot} במעלות, באותה המרה כמו doorScore. התפר (yaw ±180) נעטף
  function markBoxes(m, boxes) {
    (boxes || []).forEach(function (b) {
      var x0 = Math.floor((b.yaw - b.half + 180) / 360 * W), x1 = Math.ceil((b.yaw + b.half + 180) / 360 * W),
        y0 = Math.max(0, Math.floor((90 - b.top) / 180 * H)), y1 = Math.min(H, Math.ceil((90 - b.bot) / 180 * H));
      for (var x = x0; x <= x1; x++) {
        var xx = ((x % W) + W) % W;
        for (var y = y0; y < y1; y++) m[y * W + xx] = 1;
      }
    });
    return m;
  }

  var bases = {};
  // doors: הפתחים לחללים סגורים, מהמודל (רשות; בלי - door תמיד 0)
  // rails: במרפסת, הרצועה שמעבר למעקה (railWindows ב-_shared/pano-upgrade.ts; רשות). מוחרגת מ-score כמו השמיים
  window.lineBase = async function (key, rawSrc, doors, rails) {
    var img = await load(rawSrc);
    bases[key] = Object.assign({ edges: dilate(edges(img), 4), sky: markBoxes(bluish(pixels(img, W, H)), rails), doors: doors || [] },
      rawMasks(pixels(img, VW, VH)));
  };
  // -> {score: חלק הקווים שיש להם מקור, מחוץ למה שהיה שמיים ברינדור, view: גודל האזור שהומצא על משטח חלק, door: מרקם חדש בפתח לחלל סגור;
  //     view ו-door בפיקסלים של 512x256}
  window.lineScore = async function (key, outSrc) {
    var base = bases[key], img = await load(outSrc), e = edges(img), hit = 0, all = 0;
    // הנוף שהשדרוג מצייר במקום השמיים החלקים של הרינדור (מעבר למעקה, בחלון) מתבקש בפרומפט, וכל קו בו היה "בלי מקור":
    // כל מרפסת סומנה בכל ריצה (55-64%), גם נאמנה. בלי השמיים: 10 מ-11 המרפסות 69-82%, והחדרים זזים עד 4 נקודות (20.12.2026)
    for (var i = 0; i < e.length; i++) if (e[i] && !base.sky[i]) { all++; hit += base.edges[i]; }
    return Object.assign({ score: all ? hit / all : 0 }, invented(base, pixels(img, VW, VH)));
  };
  window.lineDrop = function (key) { delete bases[key]; };
})();
