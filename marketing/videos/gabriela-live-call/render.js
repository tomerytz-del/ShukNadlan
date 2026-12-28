// NODE_PATH=<playwright> node render.js <repo> <work> <916|11> <sec,sec,...|all>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const [repo, W, mode, spec] = process.argv.slice(2), SQ = mode === '11', [w, h] = SQ ? [1080, 1080] : [1080, 1920], FPS = 30;
const b64 = (f, t) => 'data:' + t + ';base64,' + fs.readFileSync(f).toString('base64');
const crm = fs.readFileSync(repo + '/crm.html', 'utf8');
const font = n => ['hebrew', 'latin'].map(s => `@font-face{font-family:Heebo;font-weight:${n};src:url(${b64(`${W}/package/files/heebo-${s}-${n}-normal.woff2`, 'font/woff2')}) format("woff2");unicode-range:${s === 'hebrew' ? 'U+0590-05FF,U+20AA,U+200C-2010,U+FB1D-FB4F' : 'U+0000-00FF,U+2000-206F,U+2032,U+2033'}}`).join('');
const fonts = [400, 700, 800, 900].map(font).join('');
const css = fonts + [...crm.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
// הסימון של כרטיס השיחה נלקח מהקוד עצמו, כדי שהסרטון יראה את המסך האמיתי
const live = fs.readFileSync(repo + '/assets/crm-live.js', 'utf8');
const grab = n => new Function('return ' + live.match(new RegExp('const ' + n + " = ([\\s\\S]*?);\\n"))[1])();
const WAVE = grab('WAVE'), MIC = grab('MIC');
const inner = new Function('WAVE', 'MIC', 'return ' + live.match(/c\.innerHTML = ([\s\S]*?);\n/)[1])(WAVE, MIC);
const card = `<section id="liveCard" class="lv-card">${inner}</section>`;
const home = `<div style="background:#0b1433;color:#fff;padding:34px 18px 22px;border-radius:0 0 26px 26px"><small style="opacity:.75;font-size:14px">שוק נדל״ן · CRM</small><h2 style="font:800 25px Heebo;color:#fff;margin:4px 0 18px">בוקר טוב</h2><button class="hm-live" id="homeLive">${WAVE}<span><b>דברו עם גבריאלה</b><small>שיחה קולית, כאן במסך</small></span></button></div><div style="padding:18px;display:grid;gap:14px">${[92, 128, 92, 92].map(x => `<div style="height:${x}px;border-radius:18px;background:#fff;border:1px solid #E1E6F0;padding:18px"><div style="height:12px;width:45%;border-radius:8px;background:#dfe5f1"></div><div style="height:10px;width:72%;border-radius:8px;background:#edf0f7;margin-top:12px"></div></div>`).join('')}</div>`;
const js = x => JSON.stringify(x).replace(/<\//g, '<\\/');
const html = Object.entries({ FONTS: fonts + `:root{--w:${w}px;--h:${h}px}`, LOGO: b64(repo + '/assets/logo-shuknadlan.png', 'image/png'), FACE: b64(W + '/face.png', 'image/png'), TL: fs.readFileSync(W + '/timeline.json', 'utf8'), CSS: js(css), CARD: js(card), SQ: String(SQ), HOME: js(home) })
  .reduce((s, [k, v]) => s.split('/*' + k + '*/').join(v), fs.readFileSync(path.join(__dirname, 'stage.html'), 'utf8'));
const file = `${W}/stage-${mode}.html`; fs.writeFileSync(file, html);
(async () => {
  const total = JSON.parse(fs.readFileSync(W + '/timeline.json')).total, b = await chromium.launch();
  const page = async () => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => { console.log('ERR', e.message); }); await p.goto('file://' + file); await p.waitForFunction(() => window.__ready, null, { timeout: 20000 }); return p; };
  if (spec !== 'all') { const p = await page(); for (const t of spec.split(',').map(Number)) { await p.evaluate(t => renderAt(t), t); await p.screenshot({ path: `${W}/f${mode}-${t}.png` }); } return b.close(); }
  const N = Math.round(total * FPS), K = 4, parts = [];
  await Promise.all([...Array(K)].map(async (_, k) => {
    const from = Math.floor(N * k / K), to = Math.floor(N * (k + 1) / K), out = `${W}/part-${mode}-${k}.mp4`; parts[k] = out;
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-threads', '1', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const p = await page();
    for (let i = from; i < to; i++) { await p.evaluate(t => renderAt(t), i / FPS); const s = await p.screenshot({ type: 'jpeg', quality: 95 }); if (!ff.stdin.write(s)) await new Promise(r => ff.stdin.once('drain', r)); }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
  }));
  fs.writeFileSync(`${W}/list-${mode}.txt`, parts.map(p => `file '${p}'`).join('\n')); console.log('frames', N); await b.close();
})().catch(e => { console.log(e); process.exit(1); });
