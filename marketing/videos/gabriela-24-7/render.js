// Renders every overlay and full frame of the Gabriela reel as 1080x1920 PNGs.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const D = __dirname;
const F = '/opt/node22/lib/node_modules/reelkit-cli/node_modules/@fontsource/heebo/files/';
const face = [500, 700, 800, 900].map(w => `
@font-face{font-family:H;font-weight:${w};src:url(file://${F}heebo-hebrew-${w}-normal.woff2) format('woff2');unicode-range:U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F;}
@font-face{font-family:H;font-weight:${w};src:url(file://${F}heebo-latin-${w}-normal.woff2) format('woff2');}`).join('');
const NAVY = '#0e2a6b', GOLD = '#c9a227';
const base = `<style>${face}*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1920px;background:transparent;font-family:H;direction:rtl;overflow:hidden}
.abs{position:absolute}.nw{white-space:nowrap}
.plate{background:rgba(255,255,255,.94);border-radius:28px;box-shadow:0 10px 40px rgba(14,42,107,.25)}
.chipai{display:inline-flex;align-items:center;gap:12px;background:rgba(14,42,107,.88);color:#fff;font-weight:700;font-size:34px;padding:12px 26px;border-radius:999px}
.chipai b{background:${GOLD};color:${NAVY};font-weight:800;font-size:26px;padding:2px 12px;border-radius:10px;direction:ltr}
.cap{left:0;right:0;bottom:200px;display:flex;justify-content:center}
.cap span{background:rgba(10,20,45,.62);color:#fff;font-weight:800;font-size:62px;line-height:1.35;padding:6px 30px;border-radius:24px;text-shadow:0 2px 10px rgba(0,0,0,.4)}
</style>`;
const img = f => 'file://' + path.join(D, f);

async function shot(page, name, html, opaque = false) {
  fs.writeFileSync(path.join(D, '_t.html'), `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8">${base}</head><body>${html}</body></html>`);
  await page.goto('file://' + path.join(D, '_t.html'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(D, 'o', name + '.png'), omitBackground: !opaque });
}

(async () => {
  fs.mkdirSync(path.join(D, 'o'), { recursive: true });
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const ai = `<div class="abs" style="top:70px;right:56px"><span class="chipai nw">גבריאלה · עוזרת דיגיטלית <b>AI</b></span></div>`;

  // Hook: the question in two lines, then 24/7.
  const head = (two) => `<div class="abs plate" style="top:170px;left:60px;right:60px;padding:34px 30px;text-align:center">
    <div class="nw" style="font-weight:900;font-size:76px;color:${NAVY};line-height:1.15">מה אם היה לכם מישהו</div>
    <div class="nw" style="font-weight:900;font-size:76px;color:${GOLD};line-height:1.15;opacity:${two ? 1 : 0}">שמחפש דירה בשבילכם?</div></div>`;
  await shot(page, 'hook1', ai + head(false));
  await shot(page, 'hook2', ai + head(true));
  await shot(page, 'hook3', ai + head(true) + `<div class="abs" style="top:720px;right:60px">
    <div class="nw" style="direction:ltr;background:${GOLD};color:${NAVY};font-weight:900;font-size:150px;line-height:1;padding:18px 56px 26px;border-radius:40px;box-shadow:0 14px 40px rgba(0,0,0,.25)">24/7</div></div>`);

  // Intro: the label stays, a name card on the side she points to.
  await shot(page, 'intro', ai + `<div class="abs plate" style="top:330px;right:50px;width:440px;padding:30px 30px 34px;text-align:center">
    <img src="${img('logo.png')}" style="height:92px;margin-bottom:10px">
    <div class="nw" style="font-weight:900;font-size:64px;color:${NAVY};line-height:1.1">גבריאלה</div>
    <div class="nw" style="font-weight:700;font-size:32px;color:#4a5a7a;margin-top:8px">העוזרת הדיגיטלית</div>
    <div class="nw" style="font-weight:700;font-size:32px;color:#4a5a7a">של שוק נדל״ן</div></div>`);
  await shot(page, 'label', ai);

  // WhatsApp screens in a phone. Screenshot 1170x2532 shown at 700 wide.
  const PW = 660, BZ = 16, PX = (1080 - PW - 2 * BZ) / 2, PY = 120, S = PW / 390;
  const phone = (f, extra = '') => `<img class="abs" src="${img('bg_chat.png')}" style="inset:0;width:1080px;height:1920px">
    <div class="abs" style="left:${PX}px;top:${PY}px;padding:${BZ}px;background:${NAVY};border-radius:78px;box-shadow:0 30px 80px rgba(0,0,0,.35)">
      <img src="${img(f)}" style="display:block;width:${PW}px;border-radius:62px"></div>${extra}`;
  for (const f of ['chat_s2', 'chat_s3', 'chat_s4', 'chat_s6', 'chat2_s2', 'chat2_s4']) await shot(page, 'p_' + f, phone(f + '.png'), true);
  // The tap on "שמרי לי את החיפוש" (390-wide coords of the button centre: 193, 722).
  const tx = PX + BZ + 193 * S, ty = PY + BZ + 722 * S;
  await shot(page, 'p_tap', phone('chat_s6.png', `<div class="abs" style="left:${tx - 70}px;top:${ty - 70}px;width:140px;height:140px;border-radius:50%;background:rgba(255,255,255,.35);border:8px solid #fff;box-shadow:0 0 0 6px rgba(14,42,107,.35)"></div>`), true);

  // End card.
  await shot(page, 'end', `<img class="abs" src="${img('bg_end.png')}" style="inset:0;width:1080px;height:1920px">
    <div class="abs" style="inset:0;background:rgba(247,245,240,.55)"></div>
    <div class="abs" style="top:520px;left:0;right:0;text-align:center">
      <img src="${img('logo.png')}" style="height:170px">
      <div class="nw" style="font-weight:900;font-size:92px;color:${NAVY};margin-top:30px;line-height:1.1">תנו לגבריאלה</div>
      <div class="nw" style="font-weight:900;font-size:92px;color:${NAVY};line-height:1.1">לחפש בשבילכם</div>
      <div style="display:flex;justify-content:center;margin-top:60px"><div class="nw" style="background:#25d366;color:#fff;font-weight:800;font-size:56px;padding:26px 60px;border-radius:999px;box-shadow:0 16px 40px rgba(37,211,102,.4)">כתבו לה בוואטסאפ</div></div>
      <div class="nw" style="direction:ltr;font-weight:700;font-size:40px;color:#4a5a7a;margin-top:44px">shuknadlan.co.il</div>
      <div style="display:flex;justify-content:center;margin-top:34px"><span class="chipai nw" style="font-size:28px">גבריאלה היא עוזרת דיגיטלית <b>AI</b></span></div>
    </div>`, true);

  // Captions.
  const caps = JSON.parse(fs.readFileSync(path.join(D, 'caps.json'), 'utf8'));
  for (let i = 0; i < caps.length; i++) {
    const t = caps[i][0].replace('24/7', '<span style="direction:ltr;unicode-bidi:isolate">24/7</span>');
    await shot(page, 'cap' + i, `<div class="abs cap"><span class="nw">${t}</span></div>`);
  }
  await b.close();
})();
