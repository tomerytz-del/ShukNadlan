// Before/after reel: every frame drawn in the browser from draw(t), piped to ffmpeg.
// SQ=1 renders the square (1:1) composition from the same timeline.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const D = __dirname, SQ = process.env.SQ === '1', W = 1080, H = SQ ? 1080 : 1920, FPS = 30, T = 23.0;
const F = '/opt/node22/lib/node_modules/reelkit-cli/node_modules/@fontsource/heebo/files/';
const face = [500, 700, 800, 900].map(w => `
@font-face{font-family:H;font-weight:${w};src:url(file://${F}heebo-hebrew-${w}-normal.woff2);unicode-range:U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F}
@font-face{font-family:H;font-weight:${w};src:url(file://${F}heebo-latin-${w}-normal.woff2)}`).join('');
const caps = JSON.parse(fs.readFileSync(path.join(D, 'caps.json'), 'utf8'));

// The timeline. Pairs are real listings and their visualizations (street and price, no house number).
const S = {
  pairs: [
    { b: 'b9.jpg', a: 'a9.jpg', info: 'רחוב ירושלים, עפולה · 1,100,000 ₪', t0: 0, t1: 6.4, sweep: [3.2, 4.6] },
    { b: 'b1.jpg', a: 'a1.jpg', info: 'רחוב קינמון, עפולה · 1,450,000 ₪', t0: 6.4, t1: 8.2, sweep: [6.6, 7.3] },
    { b: 'b4.jpg', a: 'a4.jpg', info: 'פנטהאוז, רחוב ירושלים, עפולה · 1,450,000 ₪', t0: 8.2, t1: 10.0, sweep: [8.4, 9.1] },
  ],
  room: { b: 's_before.jpg', info: 'רחוב משה שרת, עפולה · 1,170,000 ₪', t0: 10.0, t1: 16.15,
    styles: [['s_modern.jpg', 'מודרני נקי', 12.014], ['s_scandi.jpg', 'סקנדינבי חמים', 12.982], ['s_lux.jpg', 'יוקרה מודרנית', 13.95], ['s_med.jpg', 'ים תיכוני לבן', 14.918]] },
  deck: { t0: 16.15, t1: 18.3, cards: ['a9.jpg', 's_scandi.jpg', 'a1.jpg', 'a4.jpg'] },
  end: 18.3,
};
const html = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>${face}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;overflow:clip;background:#0b1530;font-family:H;direction:rtl}
.abs{position:absolute}.nw{white-space:nowrap}
#bg{position:absolute;inset:0;transform:scale(1.15);background-size:cover;background-position:center;filter:blur(38px) brightness(.55)}
#box{position:absolute;left:0;width:${W}px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.45)}
#box img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#bclip{position:absolute;left:0;top:0;bottom:0;overflow:hidden}
#bclip img{width:${W}px}
#bar{position:absolute;top:0;bottom:0;width:12px;margin-left:-6px;background:#fff;box-shadow:0 0 14px rgba(0,0,0,.4)}
#knob{position:absolute;top:50%;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;background:#fff;border:12px solid #c9a227;box-shadow:0 6px 20px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:44px;color:#0e2a6b;font-weight:900}
.pill{display:inline-flex;align-items:center;gap:10px;font-weight:800;border-radius:999px;padding:10px 26px;font-size:${SQ ? 30 : 34}px}
#today{background:rgba(255,255,255,.95);color:#0e2a6b}
#ai,.cai{background:rgba(14,42,107,.92);color:#fff}
#ai b,.cai b{background:#c9a227;color:#0e2a6b;font-weight:900;border-radius:10px;padding:0 10px;direction:ltr}
#tr{justify-content:flex-start}
#info{left:0;right:0;display:flex;justify-content:center}
#info span{background:rgba(255,255,255,.14);color:#fff;font-weight:700;font-size:${SQ ? 30 : 36}px;padding:10px 28px;border-radius:999px;backdrop-filter:blur(4px)}
#style{left:0;right:0;display:flex;justify-content:center}
#style span{background:#c9a227;color:#0e2a6b;font-weight:900;font-size:${SQ ? 48 : 58}px;padding:12px 40px;border-radius:999px;box-shadow:0 12px 30px rgba(0,0,0,.35)}
#cap{left:0;right:0;display:flex;justify-content:center}
#cap span{background:rgba(10,20,45,.72);color:#fff;font-weight:800;font-size:${SQ ? 50 : 60}px;line-height:1.35;padding:6px 30px;border-radius:24px}
.card{position:absolute;border-radius:36px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.45);background:#222}
.card img{width:100%;height:100%;object-fit:cover}
.cai{position:absolute;top:24px;right:24px}
.stamp{position:absolute;top:40px;font-weight:900;font-size:64px;padding:6px 26px;border:8px solid;border-radius:20px}
#end{position:absolute;inset:0;background:#f7f5f0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
</style></head><body>
<div class="abs" style="inset:0;overflow:hidden"><div id="bg"></div></div>
<div id="box"><img id="ia"><div id="bclip"><img id="ib"></div><div id="bar"><div id="knob">‹ ›</div></div></div>
<div class="abs" id="tl"><span class="pill nw" id="today">היום</span></div>
<div class="abs" id="tr"><span class="pill nw" id="ai">הדמיית <b>AI</b> · להמחשה בלבד</span></div>
<div class="abs" id="info"><span class="nw" id="infot"></span></div>
<div class="abs" id="style"><span class="nw" id="stylet"></span></div>
<div id="deck" class="abs" style="inset:0;overflow:hidden"></div>
<div id="end">
  <img src="logo.png" style="height:${SQ ? 120 : 170}px">
  <div style="margin-top:${SQ ? 22 : 36}px;font-weight:900;font-size:${SQ ? 84 : 100}px;line-height:1.12;color:#0e2a6b">
    <div class="nw">מחפשים.</div><div class="nw">מחליקים.</div><div class="nw" style="color:#c9a227">מדמיינים.</div></div>
  <div class="nw" style="margin-top:${SQ ? 30 : 50}px;background:#0e2a6b;color:#fff;font-weight:800;font-size:${SQ ? 48 : 56}px;padding:22px 56px;border-radius:999px;direction:ltr">shuknadlan.co.il/swipe</div>
  <div class="nw" style="margin-top:${SQ ? 22 : 34}px;font-weight:700;font-size:${SQ ? 30 : 34}px;color:#4a5a7a">ההדמיות באתר הן להמחשה בלבד</div>
</div>
<div class="abs" id="cap"><span class="nw" id="capt"></span></div>
</body></html>`;
fs.writeFileSync(path.join(D, '_r.html'), html);

const geo = SQ ? { maxH: 690, top: 150, capB: 34 } : { maxH: 1240, top: 330, capB: 300 };
const draw = (t, S, geo, caps, W, H, SQ) => {
  const $ = id => document.getElementById(id);
  const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const setImg = (el, src) => { if (el.getAttribute('src') !== src) el.setAttribute('src', src); };
  const ratio = { 'b9.jpg': .5625, 'b1.jpg': 1.31, 'b4.jpg': .777, 's_before.jpg': 1.334 };
  let before = null, after = null, p = 1, info = '', style = '', zoom = 1, cutIn = 0;
  for (const q of S.pairs) if (t >= q.t0 && t < q.t1) {
    before = q.b; after = q.a; info = q.info; p = 1 - ease((t - q.sweep[0]) / (q.sweep[1] - q.sweep[0]));
    zoom = 1 + 0.04 * ((t - q.t0) / (q.t1 - q.t0)); cutIn = t - q.t0;
  }
  const R = S.room;
  if (t >= R.t0 && t < R.t1) {
    before = R.b; info = R.info; zoom = 1 + 0.03 * ((t - R.t0) / (R.t1 - R.t0)); cutIn = t - R.t0;
    after = R.b; p = 1;
    for (const [img, name, at] of R.styles) if (t >= at) { after = img; style = name; p = 0; }
  }
  const inMain = !!before;
  $('box').style.display = $('bg').style.display = inMain ? 'block' : 'none';
  ['tl', 'tr', 'info', 'style'].forEach(i => $(i).style.display = 'none');
  if (inMain) {
    const r = ratio[before];
    const bh = Math.min(geo.maxH, Math.round(W / r)), top = Math.round(geo.top + (geo.maxH - bh) / 2);
    const box = $('box'); box.style.top = top + 'px'; box.style.height = bh + 'px';
    // A quick flash of scale when a new picture cuts in, so cuts read as beats, not jumps.
    const pop = cutIn < 0.25 ? 1.06 - 0.06 * ease(cutIn / 0.25) : 1;
    box.style.transform = `scale(${pop})`;
    $('bg').style.backgroundImage = `url(${after && p < 0.5 ? after : before})`;
    setImg($('ia'), after); setImg($('ib'), before);
    $('ia').style.transform = $('ib').style.transform = `scale(${zoom})`;
    $('ib').style.height = bh + 'px';
    const x = W * p; $('bclip').style.width = x + 'px';
    const sweeping = p > 0.001 && p < 0.999;
    $('bar').style.display = sweeping ? 'block' : 'none'; $('bar').style.left = x + 'px';
    const lt = $('tl'); lt.style.top = (top + 24) + 'px'; lt.style.left = '24px';
    if (p > 0.25) lt.style.display = 'block';
    const rt = $('tr'); rt.style.top = (top + 24) + 'px'; rt.style.left = '24px'; rt.style.right = '24px';
    if (p < 0.75 || style) rt.style.display = 'flex';
    if (info) { $('info').style.display = 'flex'; $('info').style.top = (top - (SQ ? 66 : 84)) + 'px'; $('infot').textContent = info; }
    if (style) { $('style').style.display = 'flex'; $('style').style.top = (top + bh - (SQ ? 100 : 120)) + 'px'; $('stylet').textContent = style;
      const since = t - R.styles.find(s => s[1] === style)[2]; $('stylet').style.transform = `scale(${since < 0.18 ? 0.8 + 0.2 * ease(since / 0.18) : 1})`; }
  }
  // The swipe deck: cards fly off right and left, as on /swipe.
  const dk = $('deck');
  if (!dk.dataset.built) {
    dk.dataset.built = 1;
    dk.innerHTML = `<div class="abs" style="inset:0;background:#0b1530"></div>` + S.deck.cards.map((src, i) =>
      `<div class="card" id="cd${i}" style="z-index:${10 - i}"><img src="${src}"><span class="pill nw cai">הדמיית <b>AI</b> · להמחשה בלבד</span><div class="stamp" id="st${i}"></div></div>`).join('');
  }
  const deckOn = t >= S.deck.t0 && t < S.end + 0.4;
  dk.style.display = deckOn ? 'block' : 'none';
  if (deckOn) {
    const cw = SQ ? 560 : 860, ch = SQ ? 700 : 1075, cx = (W - cw) / 2, cy = SQ ? 150 : 360;
    const flyAt = [16.6, 17.25, 17.85];
    S.deck.cards.forEach((src, i) => {
      const f = flyAt[i], el = $('cd' + i), st = $('st' + i);
      let dx = 0, rot = 0, op = 1;
      const flown = f !== undefined && t > f;
      if (flown) { const k = ease((t - f) / 0.45); const dir = i % 2 ? -1 : 1; dx = dir * k * W * 1.2; rot = dir * k * 18; op = 1 - k * 0.3; }
      const depth = Math.max(0, i - flyAt.filter(x => t > x + 0.2).length);
      const sc = 1 - depth * 0.05, dy = depth * 28;
      Object.assign(el.style, { left: (cx + dx) + 'px', top: (cy + dy) + 'px', width: cw + 'px', height: ch + 'px', transform: `rotate(${rot}deg) scale(${sc})`, opacity: op });
      st.style.display = flown ? 'block' : 'none';
      if (i % 2) Object.assign(st.style, { right: '40px', left: 'auto', color: '#e0435a', borderColor: '#e0435a', transform: 'rotate(12deg)' }), st.textContent = 'דלג';
      else Object.assign(st.style, { left: '40px', right: 'auto', color: '#25b467', borderColor: '#25b467', transform: 'rotate(-12deg)' }), st.textContent = '♥ שמור';
    });
  }
  const e = $('end'); const ek = clamp((t - S.end) / 0.4);
  e.style.display = ek > 0 ? 'flex' : 'none'; e.style.opacity = ek;
  const c = caps.find(c => t >= c[1] && t < c[2]);
  $('cap').style.display = c ? 'flex' : 'none'; $('cap').style.bottom = (t >= S.end ? (SQ ? 30 : 230) : geo.capB) + 'px';
  if (c) $('capt').textContent = c[0];
};

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(D, '_r.html'));
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(D, SQ ? 'video_1x1.mp4' : 'video_916.mp4');
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS), out]);
  const only = process.env.FRAMES ? process.env.FRAMES.split(',').map(Number) : null;
  const N = Math.round(T * FPS);
  for (let i = 0; i < N; i++) {
    const t = i / FPS;
    if (only && !only.some(x => Math.abs(x - t) < 0.5 / FPS)) continue;
    await page.evaluate(([fn, t, S, geo, caps, W, H, SQ]) => { (new Function('return ' + fn)())(t, S, geo, caps, W, H, SQ); return new Promise(r => requestAnimationFrame(() => r())); }, [draw.toString(), t, S, geo, caps, W, H, SQ]);
    await page.waitForFunction(() => [...document.images].every(i => i.complete));
    if (only && process.env.DBG) console.log(t.toFixed(2), await page.evaluate(() => [scrollX, innerWidth, document.documentElement.scrollWidth, document.getElementById('box').getBoundingClientRect().left, document.getElementById('cap').getBoundingClientRect().left, document.getElementById('cap').getBoundingClientRect().width]), await page.evaluate(() => [0,1,2,3].map(i => { const e = document.getElementById('cd' + i); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), getComputedStyle(e).opacity, getComputedStyle(e.parentNode).display]; })));
    const buf = await page.screenshot({ type: 'jpeg', quality: 93 });
    if (only) fs.writeFileSync(path.join(D, `f_${SQ ? 'sq' : 'v'}_${t.toFixed(2)}.jpg`), buf); else ff.stdin.write(buf);
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close();
})();
