/* אנימציית המתנה לפעולה ארוכה (docs/wait-stage.md). סצנה לפי הפעולה, שלב במילים, ומונה שניות
   שמוכיח שלא נתקע. אין אחוזים: השרתים אינם מדווחים התקדמות, ומספר מומצא גרוע מאין מספר.

     const w = WaitStage.start(host, { scene:'write', chips:['דירה'], steps:[[0,'קוראים'],[4,'כותבים']], usual:'בדרך כלל עד 40 שניות' });
     w.step('מחברים את הסצנות');   // סטטוס אמיתי מהשרת גובר על השלבים לפי זמן
     w.stop();

   scene: write (דף שנכתב), film (התמונות של הנכס מתחלפות), plan (תוכנית דירה שמשתרטטת).
   המצב הסטטי של כל סצנה הוא ציור שלם, ולכן ב-reduced motion וב"עצירת אנימציות" רק התנועה יורדת. */
(function (global) {
  'use strict';
  var M = 'html:not(.a11y-nomotion) .ws ';
  var CSS = [
    '.ws{background:var(--teal-tint,#E1E8EF);border-radius:14px;padding:18px 14px;margin-top:10px;text-align:center}',
    '.ws .ws-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:0 0 16px}',
    '.ws .ws-chips:empty{display:none}',
    '.ws .ws-chips span{background:#fff;color:var(--teal,#1C3A5E);border-radius:999px;padding:4px 11px;font-size:.76rem;font-weight:700}',
    '.ws .ws-scene{margin:0 auto 16px}',
    '.ws .ws-step{font-size:.95rem;font-weight:800;color:var(--ink,#1B1F26);line-height:1.4;margin:0}',
    '.ws .ws-time{font-size:.76rem;font-weight:400;color:var(--ink-soft,#4B5563);margin:3px 0 0;font-variant-numeric:tabular-nums}',
    // write
    '.ws .ws-write{position:relative;width:min(100%,230px);height:128px;background:#fff;border-radius:8px;box-shadow:0 6px 18px rgba(27,31,38,.12)}',
    '.ws .ws-lines{position:absolute;top:26px;right:22px;left:22px;margin:0}',
    '.ws .ws-lines i{position:absolute;right:0;left:0;height:7px;border-radius:4px;background:var(--teal,#1C3A5E);opacity:.32;transform-origin:100% 50%}',
    '.ws .ws-lines i:nth-child(1){top:0;opacity:.7}.ws .ws-lines i:nth-child(2){top:24px}.ws .ws-lines i:nth-child(3){top:48px}',
    '.ws .ws-lines i:nth-child(4){top:72px;transform:scaleX(.6)}',
    '.ws .ws-pen{position:absolute;inset:0;height:7px;margin:0;transform:translate(-60%,72px)}',
    '.ws .ws-pen svg{position:absolute;right:-22px;bottom:0;width:26px;height:26px;fill:#fff;stroke:#1F5AF0;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transform-origin:12% 88%}',
    // film
    '.ws .ws-film{position:relative;width:118px;height:204px;border-radius:18px;border:5px solid #101B2D;background:#101B2D;overflow:hidden;box-shadow:0 10px 26px rgba(27,31,38,.25)}',
    '.ws .ws-film img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0}',
    '.ws .ws-film img:first-child{opacity:1}',
    '.ws .ws-film b{position:absolute;top:50%;left:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.92);display:flex;align-items:center;justify-content:center}',
    '.ws .ws-film b svg{width:20px;height:20px;fill:#101B2D}',
    // plan
    '.ws .ws-plan{width:190px;background:#fff;border-radius:8px;padding:14px;box-shadow:0 6px 18px rgba(27,31,38,.12);box-sizing:border-box}',
    '.ws .ws-plan svg{display:block;width:100%;fill:none;stroke:#1C3A5E;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}',
    '.ws .ws-plan path{stroke-dasharray:1}.ws .ws-plan .d{stroke:#1F5AF0;stroke-width:2}',
    '@media (prefers-reduced-motion:no-preference){',
    M + '.ws-chips span{animation:wsChip .32s cubic-bezier(.23,1,.32,1) backwards;animation-delay:calc(var(--i)*.3s)}',
    M + '.ws-lines i{animation:wsL1 7s linear infinite}',
    M + '.ws-lines i:nth-child(2){animation-name:wsL2}',
    M + '.ws-lines i:nth-child(3){animation-name:wsL3}',
    M + '.ws-lines i:nth-child(4){animation-name:wsL4}',
    M + '.ws-pen{animation:wsPen 7s linear infinite}',
    M + '.ws-pen svg{animation:wsNib .28s ease-in-out infinite alternate}',
    M + '.ws-film img{animation:wsShot calc(var(--n)*2.6s) linear infinite;animation-delay:calc(var(--i)*2.6s)}',
    M + '.ws-film img:only-of-type{animation:wsOne 9s ease-in-out infinite alternate}',
    M + '.ws-film b{animation:wsPulse 1.3s ease-in-out infinite alternate}',
    M + '.ws-plan path{animation:wsDraw 6s linear infinite backwards;animation-delay:calc(var(--i)*.45s)}',
    '}',
    '@keyframes wsChip{from{opacity:0;transform:translateY(8px) scale(.94)}}',
    '@keyframes wsL1{0%{transform:scaleX(0)}20%,94%{transform:scaleX(1);opacity:.7}100%{transform:scaleX(1);opacity:0}}',
    '@keyframes wsL2{0%,24%{transform:scaleX(0)}44%,94%{transform:scaleX(1);opacity:.32}100%{transform:scaleX(1);opacity:0}}',
    '@keyframes wsL3{0%,48%{transform:scaleX(0)}68%,94%{transform:scaleX(1);opacity:.32}100%{transform:scaleX(1);opacity:0}}',
    '@keyframes wsL4{0%,72%{transform:scaleX(0)}86%,94%{transform:scaleX(.6);opacity:.32}100%{transform:scaleX(.6);opacity:0}}',
    '@keyframes wsPen{0%{transform:translate(0,0)}20%{transform:translate(-100%,0)}24%{transform:translate(0,24px)}44%{transform:translate(-100%,24px)}48%{transform:translate(0,48px)}68%{transform:translate(-100%,48px)}72%{transform:translate(0,72px)}86%,95%{transform:translate(-60%,72px)}100%{transform:translate(0,0)}}',
    '@keyframes wsNib{from{transform:rotate(-5deg)}to{transform:rotate(6deg)}}',
    '@keyframes wsShot{0%{opacity:0;transform:scale(1)}8%,33%{opacity:1}42%{opacity:0;transform:scale(1.14)}100%{opacity:0;transform:scale(1.14)}}',
    '@keyframes wsOne{from{transform:scale(1)}to{transform:scale(1.16)}}',
    '@keyframes wsPulse{from{transform:scale(.92)}to{transform:scale(1.06)}}',
    '@keyframes wsDraw{0%{stroke-dashoffset:1;opacity:1}22%,86%{stroke-dashoffset:0;opacity:1}96%{stroke-dashoffset:0;opacity:0}100%{stroke-dashoffset:1;opacity:0}}'
  ].join('\n');

  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }

  var SCENES = {
    write: function (box) {
      box.innerHTML = '<div class="ws-lines"><i></i><i></i><i></i><i></i><div class="ws-pen">'
        + '<svg viewBox="0 0 24 24"><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></div></div>';
    },
    film: function (box, o) {
      var urls = (o.images || []).slice(0, 5);
      // wsShot בנוי לשלוש תמונות ומעלה: שתיים חוזרות פעמיים
      if (urls.length === 2) urls = urls.concat(urls);
      urls.forEach(function (u, i) {
        var im = el('img', '', box);
        im.alt = ''; im.src = u;
        im.style.setProperty('--i', i);
        im.style.setProperty('--n', urls.length);
        im.onerror = function () { im.style.visibility = 'hidden'; };
      });
      el('b', '', box).innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
    },
    plan: function (box) {
      var p = ['M5 5H155V115H5Z', 'M70 5V48', 'M70 66V115', 'M5 66H42', 'M60 66H100', 'M118 66H155', 'M110 66V115'];
      box.innerHTML = '<svg viewBox="0 0 160 120">' + p.map(function (d, i) {
        return '<path pathLength="1" style="--i:' + i + '" d="' + d + '"/>';
      }).join('') + '<path class="d" pathLength="1" style="--i:7" d="M42 66a18 18 0 0 1 18-18"/>'
        + '<path class="d" pathLength="1" style="--i:7" d="M100 66a18 18 0 0 1 18-18"/></svg>';
    }
  };

  function clock(sec) {
    return sec < 60 ? sec + ' שנ׳' : Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + ' דק׳';
  }

  function start(host, o) {
    if (!document.getElementById('ws-css')) {
      var st = el('style', '', document.head);
      st.id = 'ws-css'; st.textContent = CSS;
    }
    host.textContent = '';
    var root = el('div', 'ws', host);
    var chips = el('div', 'ws-chips', root);
    (o.chips || []).filter(Boolean).forEach(function (c, i) {
      var s = el('span', '', chips);
      s.textContent = c; s.style.setProperty('--i', i);
    });
    var scene = el('div', 'ws-scene ws-' + o.scene, root);
    scene.setAttribute('aria-hidden', 'true');
    SCENES[o.scene](scene, o);
    var step = el('div', 'ws-step', root), time = el('div', 'ws-time', root);
    step.setAttribute('role', 'status');
    time.setAttribute('aria-hidden', 'true');
    var t0 = Date.now(), fixed = '';
    function tick() {
      var sec = Math.floor((Date.now() - t0) / 1000);
      var text = fixed || (o.steps || []).filter(function (s) { return s[0] <= sec; }).pop()[1];
      if (step.textContent !== text) step.textContent = text;
      time.textContent = clock(sec) + (o.usual ? ' · ' + o.usual : '');
    }
    tick();
    var timer = setInterval(tick, 1000);
    return {
      step: function (text) { fixed = text || ''; tick(); },
      stop: function () { clearInterval(timer); root.remove(); }
    };
  }

  global.WaitStage = { start: start };
})(window);
