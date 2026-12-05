// node render.js <mode 916|45> <w> <h> <outdir> <nFrames|times,comma> [fps]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const [mode, w, h, out, spec, fpsArg] = process.argv.slice(2);
  const fps = +(fpsArg || 24);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(__dirname, 'overlay.html') + `?mode=${mode}&w=${w}&h=${h}`);
  await page.waitForFunction(() => window.__ready === true);
  await page.waitForTimeout(300);
  const times = spec.includes(',') || spec.includes('.') ? spec.split(',').map(Number)
    : Array.from({ length: +spec }, (_, i) => i / fps);
  for (let i = 0; i < times.length; i++) {
    await page.evaluate(t => window.renderAt(t), times[i]);
    await page.screenshot({ path: path.join(out, String(i).padStart(5, '0') + '.png'), omitBackground: true });
    if (i % 200 === 0) console.log('frame', i);
  }
  await browser.close();
})();
