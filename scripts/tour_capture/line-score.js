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
//   window.lineBase(key, rawSrc)   - קצוות הגולמית, מורחבים, נשמרים בדף תחת key (פעם אחת לנקודה)
//   window.lineScore(key, outSrc)  -> מספר בין 0 ל-1 מול הבסיס שנשמר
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

  function gray(img) {
    var c = document.createElement("canvas");
    c.width = W; c.height = H;
    var x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, W, H);
    var d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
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

  var bases = {};
  window.lineBase = async function (key, rawSrc) {
    bases[key] = dilate(edges(await load(rawSrc)), 4);
  };
  window.lineScore = async function (key, outSrc) {
    var base = bases[key], e = edges(await load(outSrc)), hit = 0, all = 0;
    for (var i = 0; i < e.length; i++) if (e[i]) { all++; hit += base[i]; }
    return all ? hit / all : 0;
  };
  window.lineDrop = function (key) { delete bases[key]; };
})();
