/* שיפור אוטומטי ועורך תמונות לנכס - הכול בדפדפן, בלי שרת ובלי ספק חיצוני.
   נטען עצל (הקבוצה photo ב-crm-lazy.js) כשבוחרים או עורכים תמונה.

   שני חלקים:
   1. enhancePixels / enhanceCanvas - שיפור עדין שרץ על כל תמונה חדשה:
      מתיחת טווח, הבהרת תמונה חשוכה, איזון לבן קל, רוויה וחידוד. כל שלב
      חסום בתקרה, כי שיפור אגרסיבי שורף חלונות ומשנה את צבע הקירות, ותמונה
      במודעה היא מצג של הנכס. תמונה שנראית כמו מסמך (תוכנית דירה, רקע לבן)
      אינה מעובדת כלל.
   2. open() - עורך ידני: חיתוך, סיבוב, יישור, בהירות, ניגודיות וטשטוש אזור.

   מה שאין כאן בכוונה: מחיקת חפצים, החלפת שמיים וכל דבר שמשנה את מה שרואים
   בנכס. הטשטוש נועד לפרטיות (לוחית רישוי, פנים) ואינו הפיך אחרי שמירה.   */
(function (global) {
  'use strict';

  var TARGET_MEAN = 105;      // בהירות ממוצעת שמתחתיה מבהירים
  var MIN_GAMMA = 0.62;       // תקרת ההבהרה
  var MAX_BLACK = 20;         // כמה מותר להוריד מנקודת השחור
  var MIN_WHITE = 215;        // נקודת הלבן לא יורדת מתחת לזה (הגבר עד 1.19)
  var WB_LIMIT = 0.04;        // איזון לבן: עד 4% לערוץ
  var WB_NEUTRAL = 28;        // רק פיקסלים כמעט אפורים נמדדים: קיר בז' הוא צבע, לא תאורה
  var SHARPEN = 0.25;

  function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

  /* מחזיר { changed, reason }. data הוא RGBA (Uint8ClampedArray) ומשתנה במקום. */
  function enhancePixels(data, w, h) {
    var n = w * h;
    if (n < 200 * 200) return { changed: false, reason: 'small' };
    var step = Math.max(1, Math.floor(n / 40000));
    var hist = new Uint32Array(256);
    var samples = 0, nearWhite = 0;
    var nr = 0, ng = 0, nb = 0, neutral = 0;
    var i, r, g, b, lum, mx, mn;
    for (var p = 0; p < n; p += step) {
      i = p * 4;
      r = data[i]; g = data[i + 1]; b = data[i + 2];
      lum = (r * 299 + g * 587 + b * 114) / 1000 | 0;
      hist[lum]++; samples++;
      if (lum > 235) nearWhite++;
      mx = Math.max(r, g, b); mn = Math.min(r, g, b);
      if (lum > 60 && lum < 200 && mx - mn < WB_NEUTRAL) { nr += r; ng += g; nb += b; neutral++; }
    }
    // תוכנית דירה, סריקה או הדמיה על רקע לבן: לא נוגעים
    if (nearWhite / samples > 0.5) return { changed: false, reason: 'document' };

    function percentile(frac) {
      var want = samples * frac, acc = 0;
      for (var v = 0; v < 256; v++) { acc += hist[v]; if (acc >= want) return v; }
      return 255;
    }
    var black = Math.min(percentile(0.005), MAX_BLACK);
    var white = Math.max(percentile(0.995), MIN_WHITE);
    var scale = 255 / (white - black);

    var gains = [1, 1, 1];
    if (neutral / samples > 0.08) {
      var avg = (nr + ng + nb) / 3;
      [nr, ng, nb].forEach(function (sum, c) {
        var full = sum > 0 ? avg / sum : 1;
        var half = 1 + (full - 1) / 2;
        gains[c] = Math.min(1 + WB_LIMIT, Math.max(1 - WB_LIMIT, half));
      });
    }

    var total = 0;
    for (var v2 = 0; v2 < 256; v2++) total += hist[v2] * clamp255((v2 - black) * scale);
    var mean = total / samples;
    var gamma = 1;
    if (mean > 1 && mean < TARGET_MEAN) {
      gamma = Math.max(MIN_GAMMA, Math.log(TARGET_MEAN / 255) / Math.log(mean / 255));
    }

    var luts = gains.map(function (gain) {
      var lut = new Uint8ClampedArray(256);
      for (var v = 0; v < 256; v++) {
        var x = clamp255((v * gain - black) * scale) / 255;
        lut[v] = Math.round(255 * Math.pow(x, gamma));
      }
      return lut;
    });
    var sat = gamma < 1 ? 1.1 : 1.06;   // הבהרה לפי ערוץ מחווירה מעט, ולכן קצת יותר
    var lr = luts[0], lg = luts[1], lb = luts[2];
    for (i = 0; i < n * 4; i += 4) {
      r = lr[data[i]]; g = lg[data[i + 1]]; b = lb[data[i + 2]];
      lum = (r * 299 + g * 587 + b * 114) / 1000;
      data[i] = lum + (r - lum) * sat;
      data[i + 1] = lum + (g - lum) * sat;
      data[i + 2] = lum + (b - lum) * sat;
    }

    // חידוד קל: ההפרש מממוצע ארבעת השכנים, על עותק כדי לא לקרוא פיקסל שכבר שונה
    var src = new Uint8ClampedArray(data);
    var row = w * 4;
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        i = (y * w + x) * 4;
        for (var c = 0; c < 3; c++) {
          var k = i + c;
          var around = (src[k - 4] + src[k + 4] + src[k - row] + src[k + row]) / 4;
          data[k] = src[k] + (src[k] - around) * SHARPEN;
        }
      }
    }
    return { changed: true, reason: '' };
  }

  function enhanceCanvas(canvas) {
    var ctx = canvas.getContext('2d');
    var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var res = enhancePixels(img.data, canvas.width, canvas.height);
    if (res.changed) ctx.putImageData(img, 0, 0);
    return res;
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function copyCanvas(src) {
    var c = makeCanvas(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  function blobToCanvas(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var c = makeCanvas(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (first) {
        if (first && first.type === type) return resolve(first);
        canvas.toBlob(function (jpeg) {
          if (jpeg) resolve(jpeg); else reject(new Error('encode failed'));
        }, 'image/jpeg', quality);
      }, type, quality);
    });
  }

  function scaledCopy(src, maxDim) {
    var s = Math.min(1, maxDim / Math.max(src.width, src.height));
    var c = makeCanvas(src.width * s, src.height * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  /* יישור, בהירות וניגודיות על עותק. ביישור התמונה מסתובבת ונחתכת למלבן
     הגדול ביותר באותו יחס שאין בו פינות ריקות. ctx.filter לא בשימוש: ספארי
     באייפון לא תומך בו. */
  function renderAdjusted(src, adj) {
    if (!adj.angle && !adj.bright && !adj.contrast) return src;
    var w = src.width, h = src.height;
    var rad = (adj.angle || 0) * Math.PI / 180;
    var out;
    if (rad) {
      var a = Math.abs(rad);
      var k = Math.cos(a) + Math.sin(a) * Math.max(w / h, h / w);
      out = makeCanvas(w / k, h / k);
      var ctx = out.getContext('2d');
      ctx.translate(out.width / 2, out.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(src, -w / 2, -h / 2);
    } else {
      out = copyCanvas(src);
    }
    if (adj.bright || adj.contrast) {
      var gain = 1 + (adj.contrast || 0) / 100;
      var shift = (adj.bright || 0) * 0.8;
      var lut = new Uint8ClampedArray(256);
      for (var v = 0; v < 256; v++) lut[v] = (v - 128) * gain + 128 + shift;
      var octx = out.getContext('2d');
      var img = octx.getImageData(0, 0, out.width, out.height);
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) {
        d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]];
      }
      octx.putImageData(img, 0, 0);
    }
    return out;
  }

  function rotate90(src) {
    var c = makeCanvas(src.height, src.width);
    var ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }

  /* טשטוש חזק מספיק כדי שלא יהיה אפשר לקרוא לוחית רישוי: מקטינים את האזור
     לכמה פיקסלים ומותחים בחזרה. */
  function blurRegion(canvas, x, y, w, h) {
    var ctx = canvas.getContext('2d');
    var cell = Math.max(10, Math.round(Math.max(w, h) / 8));
    var tiny = makeCanvas(w / cell, h / cell);
    var tctx = tiny.getContext('2d');
    tctx.imageSmoothingEnabled = true;
    tctx.drawImage(canvas, x, y, w, h, 0, 0, tiny.width, tiny.height);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, w, h);
    ctx.restore();
  }

  var CSS = [
    '.pe-overlay{position:fixed;inset:0;z-index:450;background:rgba(15,23,42,.72);display:flex;align-items:center;justify-content:center}',
    '.pe-card{background:#fff;width:min(760px,100%);max-height:100%;display:flex;flex-direction:column;border-radius:16px;overflow:hidden}',
    '.pe-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #e2e8f0}',
    '.pe-head h3{margin:0;font-size:1rem}',
    '.pe-close{border:0;background:none;font-size:1.1rem;min-width:40px;min-height:40px;cursor:pointer}',
    '.pe-stage{position:relative;background:#0f172a;display:flex;align-items:center;justify-content:center;min-height:180px;flex:1;overflow:hidden;touch-action:none}',
    '.pe-stage canvas{display:block;max-width:100%}',
    '.pe-sel{position:absolute;border:2px solid #fff;box-shadow:0 0 0 9999px rgba(15,23,42,.5);pointer-events:none}',
    '.pe-hint{font-size:.78rem;color:#475569;padding:6px 14px 0;min-height:1.4em}',
    '.pe-tools{display:flex;flex-wrap:wrap;gap:6px;padding:8px 14px}',
    '.pe-tools button,.pe-foot button{font:inherit;font-size:.82rem;font-weight:700;border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:8px 10px;min-height:40px;cursor:pointer}',
    '.pe-tools button[aria-pressed="true"]{background:#1c3a5e;border-color:#1c3a5e;color:#fff}',
    '.pe-tools button:disabled,.pe-foot button:disabled{opacity:.45;cursor:default}',
    '.pe-sliders{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:center;padding:0 14px 8px;font-size:.8rem}',
    '.pe-sliders input{width:100%;min-height:32px}',
    '.pe-foot{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px;border-top:1px solid #e2e8f0}',
    '.pe-gap{flex:1}',
    '.pe-foot .pe-save,.pe-ai-row .pe-save{background:#1c3a5e;border-color:#1c3a5e;color:#fff}',
    '.pe-tools .pe-ai-btn{border-color:#7c3aed;color:#5b21b6}',
    '.pe-tools .pe-ai-btn small{font-weight:700;font-size:.7rem;background:#ede9fe;border-radius:6px;padding:1px 5px;margin-inline-start:4px}',
    '.pe-wait{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:4px;overflow:hidden;background:rgba(15,23,42,.5);color:#fff;font-weight:700;font-size:.9rem;padding:16px;text-align:center}',
    '.pe-wait small{font-weight:400;font-variant-numeric:tabular-nums}',
    '@media (prefers-reduced-motion:no-preference){html:not(.a11y-nomotion) .pe-wait::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 30%,rgba(255,255,255,.38) 50%,transparent 70%);animation:peSweep 1.8s cubic-bezier(.77,0,.175,1) infinite alternate}}',
    '@keyframes peSweep{from{transform:translateX(-70%)}to{transform:translateX(70%)}}',
    '.pe-ai{padding:8px 14px 0}',
    '.pe-ai p{margin:0 0 8px;font-size:.8rem;color:#475569;line-height:1.5}',
    '.pe-ai-row{display:flex;flex-wrap:wrap;gap:6px}',
    '.pe-ai-row button{font:inherit;font-size:.82rem;font-weight:700;border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:8px 10px;min-height:40px;cursor:pointer}',
    '@media (max-width:600px){.pe-card{height:100%;border-radius:0}}',
    '@media (prefers-reduced-motion:no-preference){.pe-overlay{animation:peIn .16s ease-out}}',
    '@keyframes peIn{from{opacity:0}to{opacity:1}}',
  ].join('\n');

  function ensureCss() {
    if (document.getElementById('peCss')) return;
    var st = document.createElement('style');
    st.id = 'peCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  var AI_TIMEOUT_MS = 90000;

  var HINTS = {
    idle: '',
    crop: 'גררו על התמונה כדי לסמן את האזור שיישאר, ואז "החלת החיתוך".',
    blur: 'גררו על לוחית רישוי, פנים או פרט אישי. הטשטוש אינו הפיך אחרי שמירת הנכס.',
  };

  /* opts: { blob, original, enhanced, type, quality, ai, startAi }.
     startAi (לא חובה): ה-kind של פעולה מ-ai שרצה מיד עם הפתיחה.
     ai (לא חובה): פעולה אחת או מערך של { kind, label, badge, waiting, note,
     blocked(), clicked(auto), run(blob), accept(canvas, token) }.
     run מחזירה Blob, או { blob, token } כשהקורא רוצה לקבל אחר כך מזהה של אותה תוצאה. כל אחת היא כפתור משלה:
     פעולת AI שמחזירה תמונה חדשה (ניקוי ריהוט, סידור הבית). העורך שולח את התמונה כמו
     שהיא מוצגת, מראה את התוצאה מול התמונה שלפני, ורק אחרי אישור קורא
     ל-accept, שמחזירה הודעה לסוכן/ת. התוצאה מחליפה את התמונה: העורך נסגר ומחזיר
     אותה כמו כל עריכה, עם ai:true וההודעה ב-note. blocked() מחזירה טקסט שמוצג
     במקום להריץ (מסלול), או ריק.
     מחזיר Promise ל-{ blob, blurred, cropped, autoDone, restored, ai, note } או ל-null
     כשסגרו בלי לשמור. blurred / cropped אומרים לקורא לא לשמור את המקור ולמחוק את הקובץ
     הקודם: מי שטשטש/ה לוחית רישוי או חתך/ה אדם מהשוליים לא רוצה שהגרסה
     המלאה תישאר באחסון. enhanced / autoDone: השיפור האוטומטי חל פעם אחת,
     אחרת לחיצות חוזרות עוברות את התקרות שלו. */
  function open(opts) {
    ensureCss();
    var type = opts.type || 'image/jpeg';
    var quality = opts.quality || 0.88;
    var originalBlob = opts.original || opts.blob;

    return blobToCanvas(opts.blob).then(function (first) {
      return new Promise(function (resolve) {
        var st = {
          base: first, preview: null, undo: [],
          blurred: false, cropped: false, autoDone: !!opts.enhanced,
          adj: { angle: 0, bright: 0, contrast: 0 },
          mode: 'idle', sel: null, drag: null, peeking: false, busy: false,
        };
        var origP = null, peekCanvas = null, frame = 0;
        function origCanvas() {
          if (!origP) origP = blobToCanvas(originalBlob);
          return origP;
        }
        var lastFocus = document.activeElement;
        var ov = document.createElement('div');
        ov.className = 'pe-overlay';
        ov.innerHTML =
          '<div class="pe-card" role="dialog" aria-modal="true" aria-label="עריכת תמונה">' +
            '<div class="pe-head"><h3>עריכת תמונה</h3><button type="button" class="pe-close" aria-label="סגירה">✕</button></div>' +
            '<div class="pe-stage"><canvas></canvas><div class="pe-sel" style="display:none"></div></div>' +
            '<div class="pe-hint" aria-live="polite"></div>' +
            '<div class="pe-tools">' +
              '<button type="button" data-act="crop" aria-pressed="false">✂ חיתוך</button>' +
              '<button type="button" data-act="applyCrop" style="display:none">החלת החיתוך</button>' +
              '<button type="button" data-act="blur" aria-pressed="false">טשטוש אזור</button>' +
              '<button type="button" data-act="rotate">↻ סיבוב</button>' +
              '<button type="button" data-act="auto">✨ שיפור אוטומטי</button>' +
              '<button type="button" data-act="undo" disabled>↶ ביטול פעולה</button>' +
            '</div>' +
            '<div class="pe-ai" style="display:none">' +
              '<p></p>' +
              '<div class="pe-ai-row">' +
                '<button type="button" data-act="aiPeek">החזיקו לתמונה שלפני</button>' +
                '<span class="pe-gap"></span>' +
                '<button type="button" data-act="aiDrop">ביטול</button>' +
                '<button type="button" class="pe-save" data-act="aiKeep">החלפת התמונה</button>' +
              '</div>' +
            '</div>' +
            '<div class="pe-sliders">' +
              '<label for="peAngle">יישור</label><input type="range" id="peAngle" min="-10" max="10" step="0.5" value="0">' +
              '<label for="peBright">בהירות</label><input type="range" id="peBright" min="-50" max="50" step="1" value="0">' +
              '<label for="peContrast">ניגודיות</label><input type="range" id="peContrast" min="-50" max="50" step="1" value="0">' +
            '</div>' +
            '<div class="pe-foot">' +
              '<button type="button" data-act="peek">הצגת המקור</button>' +
              '<button type="button" data-act="restore">חזרה למקור</button>' +
              '<span class="pe-gap"></span>' +
              '<button type="button" data-act="cancel">ביטול</button>' +
              '<button type="button" class="pe-save" data-act="save">שמירה</button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(ov);

        var stage = ov.querySelector('.pe-stage');
        var view = stage.querySelector('canvas');
        var selBox = ov.querySelector('.pe-sel');
        var hint = ov.querySelector('.pe-hint');
        var sliders = {
          angle: ov.querySelector('#peAngle'),
          bright: ov.querySelector('#peBright'),
          contrast: ov.querySelector('#peContrast'),
        };
        function btn(act) { return ov.querySelector('[data-act="' + act + '"]'); }

        // מצב בדיקת תוצאת AI: התוצאה על הבמה, והכלים הרגילים מוסתרים
        var ais = [].concat(opts.ai || []);
        var aiPanel = ov.querySelector('.pe-ai');
        var review = null;   // { ai, canvas, before, showBefore }
        ais.forEach(function (ai, i) {
          var aiBtn = document.createElement('button');
          aiBtn.type = 'button';
          aiBtn.className = 'pe-ai-btn';
          aiBtn.setAttribute('data-act', 'ai');
          aiBtn.setAttribute('data-ai', String(i));
          aiBtn.textContent = ai.label;
          if (ai.badge) {
            var badge = document.createElement('small');
            badge.textContent = ai.badge;
            aiBtn.appendChild(badge);
          }
          ov.querySelector('.pe-tools').appendChild(aiBtn);
        });
        function setReview(next) {
          // ספארי משחרר זיכרון של canvas באיחור
          if (review) review.canvas.width = review.canvas.height = review.before.width = review.before.height = 0;
          review = next;
          aiPanel.style.display = next ? '' : 'none';
          ['.pe-tools', '.pe-sliders', '.pe-foot'].forEach(function (sel) {
            ov.querySelector(sel).style.display = next ? 'none' : '';
          });
          if (next) aiPanel.querySelector('p').textContent = next.ai.note || '';
          draw();
        }
        function waitOn(text) {
          var w = document.createElement('div');
          w.className = 'pe-wait';
          w.setAttribute('role', 'status');
          var label = document.createElement('div');
          label.textContent = text;
          // מונה שניות: ההוכחה שהפעולה לא נתקעה (docs/wait-stage.md)
          var time = document.createElement('small');
          time.setAttribute('aria-hidden', 'true');
          w.appendChild(label); w.appendChild(time);
          stage.appendChild(w);
          var t0 = Date.now();
          var tick = function () { time.textContent = Math.floor((Date.now() - t0) / 1000) + ' שנ׳'; };
          tick();
          var timer = global.setInterval(tick, 1000);
          return function () { global.clearInterval(timer); w.remove(); };
        }

        function fitView(src) {
          var maxW = stage.clientWidth || 600;
          var maxH = Math.max(180, Math.min(global.innerHeight * 0.5, 520));
          var s = Math.min(maxW / src.width, maxH / src.height, 1);
          if (view.width !== src.width || view.height !== src.height) {
            view.width = src.width; view.height = src.height;
          }
          view.style.width = Math.round(src.width * s) + 'px';
          view.style.height = Math.round(src.height * s) + 'px';
          view.getContext('2d').drawImage(src, 0, 0);
        }

        function drawNow() {
          frame = 0;
          if (review) { fitView(review.showBefore ? review.before : review.canvas); return; }
          if (st.peeking && peekCanvas) { fitView(peekCanvas); return; }
          if (!st.preview) st.preview = scaledCopy(st.base, 1000);
          fitView(renderAdjusted(st.preview, st.adj));
          btn('undo').disabled = !st.undo.length;
          btn('auto').disabled = st.autoDone;
          drawSel();   // אחרי fitView: המסגרת נמדדת מול הגודל החדש של התמונה
        }
        // גרירת מחוון יורה עשרות אירועים בשנייה: ציור אחד לכל פריים
        function draw() {
          if (!frame) frame = global.requestAnimationFrame(drawNow);
        }
        function clearSel() { st.sel = null; draw(); }
        function selPx() {
          var s = st.sel;
          return s ? { x: Math.round(s.x * st.base.width), y: Math.round(s.y * st.base.height),
                       w: Math.round(s.w * st.base.width), h: Math.round(s.h * st.base.height) } : null;
        }

        function drawSel() {
          if (!st.sel) btn('applyCrop').style.display = 'none';
          if (!st.sel || st.peeking) { selBox.style.display = 'none'; return; }
          var vr = view.getBoundingClientRect(), sr = stage.getBoundingClientRect();
          selBox.style.display = 'block';
          selBox.style.left = (vr.left - sr.left + st.sel.x * vr.width) + 'px';
          selBox.style.top = (vr.top - sr.top + st.sel.y * vr.height) + 'px';
          selBox.style.width = (st.sel.w * vr.width) + 'px';
          selBox.style.height = (st.sel.h * vr.height) + 'px';
        }

        function setBase(next, keepUndo) {
          if (next === st.base) return;
          if (!keepUndo) {
            st.undo.push({ base: st.base, blurred: st.blurred, cropped: st.cropped, autoDone: st.autoDone, restored: st.restored });
            if (st.undo.length > 6) st.undo.shift();
          }
          st.base = next;
          st.preview = null;
        }

        function resetSliders() {
          st.adj = { angle: 0, bright: 0, contrast: 0 };
          sliders.angle.value = sliders.bright.value = sliders.contrast.value = 0;
        }

        // סימון אזור נעשה על התמונה כמו שהיא מוצגת, ולכן היישור והבהירות
        // נצרבים לפני שנכנסים למצב חיתוך או טשטוש
        function baked() {
          var out = renderAdjusted(st.base, st.adj);
          resetSliders();
          return out;
        }

        function setMode(mode) {
          st.mode = st.mode === mode ? 'idle' : mode;
          if (st.mode !== 'idle') setBase(baked());
          st.sel = null;
          btn('crop').setAttribute('aria-pressed', String(st.mode === 'crop'));
          btn('blur').setAttribute('aria-pressed', String(st.mode === 'blur'));
          hint.textContent = HINTS[st.mode];
          stage.style.cursor = st.mode === 'idle' ? '' : 'crosshair';
          draw();
        }
        // אין מה לשמור: בלי הבדיקה "שמירה" הייתה מקודדת ומעלה מחדש תמונה זהה
        function untouched() { return !st.undo.length && !st.adj.angle && !st.adj.bright && !st.adj.contrast; }
        function result(blob) {
          return { blob: blob, blurred: st.blurred, cropped: st.cropped, autoDone: st.autoDone, restored: st.restored };
        }
        function exitMode() { if (st.mode !== 'idle') setMode(st.mode); }

        function pointFrac(ev) {
          var r = view.getBoundingClientRect();
          return {
            x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)),
            y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)),
          };
        }

        stage.addEventListener('pointerdown', function (ev) {
          if (st.mode === 'idle' || st.busy) return;
          ev.preventDefault();
          st.drag = pointFrac(ev);
          st.sel = null;
          try { stage.setPointerCapture(ev.pointerId); } catch (e) {}
        });
        stage.addEventListener('pointermove', function (ev) {
          if (!st.drag) return;
          var p = pointFrac(ev);
          st.sel = {
            x: Math.min(p.x, st.drag.x), y: Math.min(p.y, st.drag.y),
            w: Math.abs(p.x - st.drag.x), h: Math.abs(p.y - st.drag.y),
          };
          drawSel();
        });
        function endDrag() {
          if (!st.drag) return;
          st.drag = null;
          var px = selPx();
          if (!px || px.w < 8 || px.h < 8) { st.sel = null; drawSel(); return; }
          if (st.mode === 'blur') {
            var next = copyCanvas(st.base);
            blurRegion(next, px.x, px.y, px.w, px.h);
            setBase(next);
            st.blurred = true;
            clearSel();
          } else if (st.mode === 'crop') {
            btn('applyCrop').style.display = (px.w >= 50 && px.h >= 50) ? '' : 'none';
          }
        }
        stage.addEventListener('pointerup', endDrag);
        stage.addEventListener('pointercancel', endDrag);

        Object.keys(sliders).forEach(function (key) {
          sliders[key].addEventListener('input', function () {
            exitMode();
            st.adj[key] = Number(sliders[key].value);
            draw();
          });
        });

        function close(result) {
          document.removeEventListener('keydown', onKey, true);
          global.removeEventListener('resize', onResize);
          if (frame) global.cancelAnimationFrame(frame);
          // ספארי משחרר זיכרון של canvas באיחור: מאפסים את מה שנשאר בערימה
          st.undo.forEach(function (u) { u.base.width = u.base.height = 0; });
          if (review) review.canvas.width = review.canvas.height = review.before.width = review.before.height = 0;
          ov.remove();
          if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
          resolve(result);
        }
        function onKey(ev) {
          if (ev.key === 'Escape') {
            ev.stopPropagation();
            if (st.busy) return;         // באמצע שמירה הסגירה הייתה זורקת את העריכה
            if (review) setReview(null); else close(null);
          } else if (ev.key === 'Tab') {
            // aria-modal: המיקוד לא יוצא אל טופס הנכס שמאחור
            var items = ov.querySelectorAll('button:not(:disabled), input');
            var shown = [];
            for (var i = 0; i < items.length; i++) if (items[i].offsetParent) shown.push(items[i]);
            var firstEl = shown[0], lastEl = shown[shown.length - 1];
            if (ev.shiftKey && document.activeElement === firstEl) { ev.preventDefault(); lastEl.focus(); }
            else if (!ev.shiftKey && document.activeElement === lastEl) { ev.preventDefault(); firstEl.focus(); }
          }
        }
        function onResize() { draw(); }
        document.addEventListener('keydown', onKey, true);
        global.addEventListener('resize', onResize);

        function peekOn() {
          st.peeking = true;
          origCanvas().then(function (c) {
            if (!peekCanvas) peekCanvas = scaledCopy(c, 1000);
            if (st.peeking) draw();
          }).catch(function () {});
        }
        function peekOff() { if (st.peeking) { st.peeking = false; draw(); } }
        var peekBtn = btn('peek');
        peekBtn.addEventListener('pointerdown', peekOn);
        ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (name) {
          peekBtn.addEventListener(name, peekOff);
        });
        peekBtn.addEventListener('keydown', function (ev) {
          if (ev.key === ' ' || ev.key === 'Enter') peekOn();
        });
        peekBtn.addEventListener('keyup', peekOff);

        function aiPeek(on) { if (review && review.showBefore !== on) { review.showBefore = on; draw(); } }
        var aiPeekBtn = btn('aiPeek');
        aiPeekBtn.addEventListener('pointerdown', function () { aiPeek(true); });
        ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'keyup'].forEach(function (name) {
          aiPeekBtn.addEventListener(name, function () { aiPeek(false); });
        });
        aiPeekBtn.addEventListener('keydown', function (ev) {
          if (ev.key === ' ' || ev.key === 'Enter') aiPeek(true);
        });

        /* מריץ פעולת AI. auto: הפעולה רצה מעצמה עם הפתיחה (startAi) ולא מלחיצה על
           הכפתור בעורך. clicked נקרא לפני blocked: גם לחיצה שנחסמה (מסלול, גלריה
           מלאה) נמדדת. */
        function runAi(ai, auto) {
          if (!ai) return;
          if (ai.clicked) ai.clicked(auto);
          var why = ai.blocked();
          if (why) { hint.textContent = why; return; }
          exitMode();
          st.busy = true;
          // נשלחת התמונה כמו שהיא מוצגת (כולל טשטוש וחיתוך), מוקטנת: המודל
          // מחזיר ממילא תמונה של כ-1,000 פיקסלים
          var before = renderAdjusted(scaledCopy(st.base, 1600), st.adj);
          var done = waitOn(ai.waiting || 'מעבדים את התמונה...');
          hint.textContent = '';
          // בלי תקרת זמן העורך נשאר נעול כל עוד הבקשה תלויה, והמוצא היחיד
          // הוא רענון שמאבד את העריכה ואת טופס הנכס. תשובה שמגיעה אחרי
          // התקרה נזרקת.
          var timer = 0;
          var late = new Promise(function (_, reject) {
            timer = global.setTimeout(function () {
              var e = new Error('timeout');
              e.userMessage = 'הפעולה לקחה יותר מדי זמן. נסו שוב.';
              reject(e);
            }, AI_TIMEOUT_MS);
          });
          canvasToBlob(before, 'image/jpeg', 0.9).then(function (blob) {
            return Promise.race([ai.run(blob), late]);
          }).then(function (out) {
            return blobToCanvas(out.blob || out).then(function (canvas) {
              setReview({ ai: ai, canvas: canvas, before: before, showBefore: false, token: out.token });
            });
          }).catch(function (err) {
            hint.textContent = (err && err.userMessage) || 'הפעולה נכשלה. נסו שוב.';
          }).then(function () { global.clearTimeout(timer); done(); st.busy = false; });
        }

        ov.addEventListener('click', function (ev) {
          var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
          if (st.busy) return;
          // במסך ההשוואה ה-X חוזר לעורך, כמו "ביטול": סגירה הייתה זורקת גם את שאר העריכה
          if (ev.target.closest && ev.target.closest('.pe-close')) return review ? setReview(null) : close(null);
          if (!el) return;
          var act = el.getAttribute('data-act');
          if (act === 'cancel') return close(null);
          if (act === 'ai') return runAi(ais[Number(el.getAttribute('data-ai'))], false);
          if (act === 'aiDrop') return setReview(null);
          if (act === 'aiKeep') {
            if (!review) return;
            var kept = review;
            st.busy = true;
            Promise.resolve().then(function () { return kept.ai.accept(kept.canvas, kept.token); }).then(function (msg) {
              return canvasToBlob(kept.canvas, type, quality).then(function (blob) {
                var out = result(blob);
                out.ai = true;
                out.note = msg;
                close(out);
              });
            }).catch(function () {
              st.busy = false;
              setReview(null);
              hint.textContent = 'התמונה לא הוחלפה. נסו שוב.';
            });
            return;
          }
          if (act === 'crop' || act === 'blur') return setMode(act);
          if (act === 'applyCrop') {
            var px = selPx();
            if (!px) return;
            var c = makeCanvas(px.w, px.h);
            c.getContext('2d').drawImage(st.base, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h);
            setBase(c);
            st.cropped = true;
            return exitMode();
          }
          if (act === 'rotate') {
            setBase(rotate90(baked()));   // יישור + סיבוב = צעד אחד ב"ביטול פעולה"
            return clearSel();
          }
          if (act === 'auto') {
            var cur = baked();
            var next = cur === st.base ? copyCanvas(cur) : cur;
            var res = enhanceCanvas(next);
            setBase(res.changed ? next : cur);
            st.autoDone = st.autoDone || res.changed;
            draw();
            if (res.changed) { hint.textContent = 'התמונה שופרה. "ביטול פעולה" מחזיר.'; }
            else hint.textContent = res.reason === 'document'
              ? 'זו נראית כמו תוכנית או מסמך, ולכן לא שופרה.'
              : 'אין מה לשפר בתמונה הזו.';
            return;
          }
          if (act === 'undo') {
            var prev = st.undo.pop();
            if (!prev) return;
            setBase(prev.base, true);
            st.blurred = prev.blurred; st.cropped = prev.cropped; st.autoDone = prev.autoDone; st.restored = prev.restored;
            resetSliders();
            return clearSel();
          }
          if (act === 'restore') {
            st.busy = true;
            origCanvas().then(function (c) {
              setBase(copyCanvas(c));
              st.blurred = st.cropped = st.autoDone = false;
              st.restored = true;
              resetSliders();
              exitMode();
              hint.textContent = 'חזרנו לתמונה המקורית.';
              draw();
            }).catch(function () {
              hint.textContent = 'התמונה המקורית לא נטענה.';
            }).then(function () { st.busy = false; });
            return;
          }
          if (act === 'save') {
            if (untouched()) return close(null);
            st.busy = true;
            el.disabled = true;
            canvasToBlob(renderAdjusted(st.base, st.adj), type, quality).then(function (blob) {
              close(result(blob));
            }).catch(function () {
              st.busy = false; el.disabled = false;
              hint.textContent = 'השמירה נכשלה. נסו שוב.';
            });
          }
        });

        drawNow();
        ov.querySelector('.pe-close').focus();
        if (opts.startAi) runAi(ais.filter(function (a) { return a.kind === opts.startAi; })[0], true);
      });
    });
  }

  global.PhotoEditor = {
    enhancePixels: enhancePixels,
    enhanceCanvas: enhanceCanvas,
    open: open,
  };
})(typeof window !== 'undefined' ? window : globalThis);
