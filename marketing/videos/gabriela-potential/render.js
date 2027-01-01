// רינדור stage.html לפריימים. node render.js <תיקיית עבודה> <all | 5.2,11.3> [מהירות]
// זמנים לבדיקה - ביחידות של stage.html. ‏all כותב fr/%04d.jpg ‏(1080x1920, ‏30fps).
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [W, what, speed = '1.15'] = process.argv.slice(2);
const K = 1.25 / +speed, FPS = 30, N = Math.round(26.68 * K * FPS), WORKERS = 6;
(async () => {
  for (const f of ['stage.html', 'fonts.css']) fs.copyFileSync(path.join(__dirname, f), path.join(W, f));
  const b = await chromium.launch();
  const open = async scale => {
    const p = await b.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: scale });
    await p.goto('file://' + path.resolve(W, 'stage.html'));
    await p.evaluate(async () => {
      await Promise.all([500, 700, 900].map(w => document.fonts.load(w + ' 20px H', 'אa')));
      await Promise.all([...document.images].map(i => i.decode()));
    });
    return p;
  };
  if (what !== 'all') {
    const p = await open(1);
    for (const t of what.split(',')) {
      await p.evaluate(t => setT(+t), t);
      await p.screenshot({ path: path.join(W, `t${t}.png`) });
    }
  } else {
    const out = path.join(W, 'fr');
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out);
    await Promise.all([...Array(WORKERS)].map(async (_, w) => {
      const p = await open(1.5);
      for (let n = w; n < N; n += WORKERS) {
        await p.evaluate(t => setT(t), n / FPS / K);
        await p.screenshot({ path: path.join(out, String(n).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 93 });
      }
    }));
  }
  await b.close();
})();
