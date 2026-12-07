// Overlays for the Gabriela 24/7 reel v2, all 1080x1920 PNGs.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const D = __dirname;
const SQ = process.env.SQ === '1', H = SQ ? 1080 : 1920, OUT = SQ ? 'o_sq' : 'o';
const F = '/opt/node22/lib/node_modules/reelkit-cli/node_modules/@fontsource/heebo/files/';
const face = [500, 700, 800, 900].map(w => `
@font-face{font-family:H;font-weight:${w};src:url(file://${F}heebo-hebrew-${w}-normal.woff2) format('woff2');unicode-range:U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F;}
@font-face{font-family:H;font-weight:${w};src:url(file://${F}heebo-latin-${w}-normal.woff2) format('woff2');}`).join('');
const NAVY = '#0e2a6b', GOLD = '#c9a227';
const base = `<style>${face}*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:${H}px;background:transparent;font-family:H;direction:rtl;overflow:hidden}
.abs{position:absolute}.nw{white-space:nowrap}
.plate{background:rgba(255,255,255,.94);border-radius:28px;box-shadow:0 10px 40px rgba(14,42,107,.25)}
.chipai{display:inline-flex;align-items:center;gap:12px;background:rgba(14,42,107,.88);color:#fff;font-weight:700;font-size:34px;padding:12px 26px;border-radius:999px}
.chipai b{background:${GOLD};color:${NAVY};font-weight:800;font-size:26px;padding:2px 12px;border-radius:10px;direction:ltr}
.cap{left:0;right:0;bottom:${SQ ? 40 : 200}px;display:flex;justify-content:center}
.cap span{background:rgba(10,20,45,.62);color:#fff;font-weight:800;font-size:${SQ ? 54 : 62}px;line-height:1.35;padding:6px 30px;border-radius:24px;text-shadow:0 2px 10px rgba(0,0,0,.4)}
.ben{display:inline-flex;align-items:center;gap:12px;background:${GOLD};color:${NAVY};font-weight:900;font-size:40px;padding:12px 26px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.3)}
</style>`;
const img = f => 'file://' + path.join(D, f);
async function shot(page, name, html) {
  fs.writeFileSync(path.join(D, '_t.html'), `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8">${base}</head><body>${html}</body></html>`);
  await page.goto('file://' + path.join(D, '_t.html'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(D, OUT, name + '.png'), omitBackground: true });
}
(async () => {
  fs.mkdirSync(path.join(D, OUT), { recursive: true });
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1080, height: H }, deviceScaleFactor: 1 });
  const ai = `<div class="abs" style="top:70px;right:56px"><span class="chipai nw">גבריאלה · עוזרת דיגיטלית <b>AI</b></span></div>`;

  if (!SQ) {
  // Hook: the question, then the promise.
  const head = n => `<div class="abs plate" style="top:170px;left:60px;right:60px;padding:30px 30px 34px;text-align:center">
    <div class="nw" style="font-weight:900;font-size:84px;color:${NAVY};line-height:1.15">מחפשים דירה?</div>
    <div class="nw" style="font-weight:900;font-size:66px;color:${GOLD};line-height:1.2;margin-top:8px;opacity:${n > 1 ? 1 : 0}">תנו לי לעשות את העבודה</div>
    <div class="nw" style="font-weight:900;font-size:66px;color:${GOLD};line-height:1.2;opacity:${n > 1 ? 1 : 0}">בשבילכם</div></div>`;
  await shot(page, 'hook1', ai + head(1));
  await shot(page, 'hook2', ai + head(2));

  // Intro: name card, then 24/7 under it.
  const card = `<div class="abs plate" style="top:330px;right:50px;width:440px;padding:30px 30px 34px;text-align:center">
    <img src="${img('logo.png')}" style="height:92px;margin-bottom:10px">
    <div class="nw" style="font-weight:900;font-size:64px;color:${NAVY};line-height:1.1">גבריאלה</div>
    <div class="nw" style="font-weight:700;font-size:32px;color:#4a5a7a;margin-top:8px">העוזרת הדיגיטלית</div>
    <div class="nw" style="font-weight:700;font-size:32px;color:#4a5a7a">של שוק נדל״ן</div></div>`;
  await shot(page, 'intro', ai + card);
  await shot(page, 'intro247', ai + card + `<div class="abs" style="top:740px;right:90px">
    <div class="nw" style="direction:ltr;background:${GOLD};color:${NAVY};font-weight:900;font-size:130px;line-height:1;padding:16px 50px 24px;border-radius:36px;box-shadow:0 14px 40px rgba(0,0,0,.25)">24/7</div></div>`);
  await shot(page, 'label', ai);

  // Chat frame: navy top with the AI chip, the WhatsApp header, a navy band at the bottom for captions.
  await shot(page, 'chatbg', `<div class="abs" style="inset:0;background:#efeae2"></div>
    <div class="abs" style="top:0;left:0;right:0;height:130px;background:${NAVY}"></div>
    <div class="abs" style="top:30px;left:0;right:0;display:flex;justify-content:center"><span class="chipai nw" style="font-size:30px;background:rgba(255,255,255,.12)">גבריאלה · שוק נדל״ן · עוזרת דיגיטלית <b>AI</b></span></div>
    <img class="abs" src="${img('c_head.png')}" style="top:130px;left:0;width:1080px">
    <div class="abs" style="top:1560px;left:0;right:0;bottom:0;background:${NAVY}"></div>`);
  // What the search was: three chips, added one by one.
  const ben = ['💰 עד 1.5 מיליון', '📍 עפולה', '🛏️ 4 חדרים'];
  for (let n = 1; n <= 3; n++)
    await shot(page, 'ben' + n, `<div class="abs" style="top:330px;left:0;right:0;display:flex;justify-content:center;gap:18px">${ben.map((t, i) => `<span class="ben nw" style="opacity:${i < n ? 1 : 0}">${t}</span>`).join('')}</div>`);
  // The tap on "שמרי לי את החיפוש" (drawn by the build at its position).
  await shot(page, 'ring', `<div class="abs" style="left:0;top:0;width:160px;height:160px;border-radius:50%;background:rgba(255,255,255,.35);border:9px solid #fff;box-shadow:0 0 0 7px rgba(14,42,107,.45)"></div>`);

  // End card.
  await shot(page, 'end', `<img class="abs" src="${img('bg_end.png')}" style="inset:0;width:1080px;height:1920px">
    <div class="abs" style="inset:0;background:rgba(247,245,240,.55)"></div>
    <div class="abs" style="top:470px;left:0;right:0;text-align:center">
      <img src="${img('logo.png')}" style="height:160px">
      <div class="nw" style="font-weight:900;font-size:84px;color:${NAVY};margin-top:30px;line-height:1.12">הדירה הבאה שלכם</div>
      <div class="nw" style="font-weight:900;font-size:84px;color:${NAVY};line-height:1.12">מתחילה כאן</div>
      <div class="nw" style="font-weight:700;font-size:46px;color:#4a5a7a;margin-top:26px">גבריאלה כבר מחכה לכם בוואטסאפ</div>
      <div style="display:flex;justify-content:center;margin-top:50px"><div class="nw" style="background:#25d366;color:#fff;font-weight:800;font-size:56px;padding:26px 60px;border-radius:999px;box-shadow:0 16px 40px rgba(37,211,102,.4)">דברו עם גבריאלה עכשיו</div></div>
      <div class="nw" style="direction:ltr;font-weight:700;font-size:40px;color:#4a5a7a;margin-top:44px">shuknadlan.co.il</div>
      <div style="display:flex;justify-content:center;margin-top:34px"><span class="chipai nw" style="font-size:28px">גבריאלה היא עוזרת דיגיטלית <b>AI</b></span></div>
    </div>`);

  } else {
  // Square: she stands on the left, so the text sits on the free right side.
  const aiS = `<div class="abs" style="top:36px;right:40px"><span class="chipai nw" style="font-size:30px">גבריאלה · עוזרת דיגיטלית <b>AI</b></span></div>`;
  const headS = n => `<div class="abs plate" style="top:150px;right:40px;width:500px;padding:26px 20px 30px;text-align:center">
    <div class="nw" style="font-weight:900;font-size:62px;color:${NAVY};line-height:1.15">מחפשים דירה?</div>
    <div style="opacity:${n > 1 ? 1 : 0};margin-top:8px">${['תנו לי לעשות', 'את העבודה', 'בשבילכם'].map(t => `<div class="nw" style="font-weight:900;font-size:58px;color:${GOLD};line-height:1.2">${t}</div>`).join('')}</div></div>`;
  await shot(page, 'hook1', aiS + headS(1));
  await shot(page, 'hook2', aiS + headS(2));
  const cardS = `<div class="abs plate" style="top:150px;right:50px;width:420px;padding:26px 26px 30px;text-align:center">
    <img src="${img('logo.png')}" style="height:84px;margin-bottom:8px">
    <div class="nw" style="font-weight:900;font-size:60px;color:${NAVY};line-height:1.1">גבריאלה</div>
    <div class="nw" style="font-weight:700;font-size:30px;color:#4a5a7a;margin-top:8px">העוזרת הדיגיטלית</div>
    <div class="nw" style="font-weight:700;font-size:30px;color:#4a5a7a">של שוק נדל״ן</div></div>`;
  await shot(page, 'intro', aiS + cardS);
  await shot(page, 'intro247', aiS + cardS + `<div class="abs" style="top:520px;right:110px">
    <div class="nw" style="direction:ltr;background:${GOLD};color:${NAVY};font-weight:900;font-size:110px;line-height:1;padding:14px 44px 20px;border-radius:32px;box-shadow:0 14px 40px rgba(0,0,0,.25)">24/7</div></div>`);
  await shot(page, 'label', aiS);
  // Chat: a thin navy top with the label, the WhatsApp header, and the list to the bottom (captions sit on it).
  // Chat: the WhatsApp header on top (the AI label on its empty left side), a navy band for the captions.
  await shot(page, 'chatbg', `<div class="abs" style="inset:0;background:#efeae2"></div>
    <img class="abs" src="${img('c_head.png')}" style="top:0;left:0;width:1080px">
    <div class="abs" style="top:56px;left:30px"><span class="chipai nw" style="font-size:28px;padding:8px 20px">עוזרת דיגיטלית <b>AI</b></span></div>
    <div class="abs" style="top:960px;left:0;right:0;bottom:0;background:${NAVY}"></div>`);
  const ben = ['💰 עד 1.5 מיליון', '📍 עפולה', '🛏️ 4 חדרים'];
  for (let n = 1; n <= 3; n++)
    await shot(page, 'ben' + n, `<div class="abs" style="top:195px;left:0;right:0;display:flex;justify-content:center;gap:16px">${ben.map((t, i) => `<span class="ben nw" style="font-size:36px;opacity:${i < n ? 1 : 0}">${t}</span>`).join('')}</div>`);
  await shot(page, 'ring', `<div class="abs" style="left:0;top:0;width:160px;height:160px;border-radius:50%;background:rgba(255,255,255,.35);border:9px solid #fff;box-shadow:0 0 0 7px rgba(14,42,107,.45)"></div>`);
  await shot(page, 'end', `<img class="abs" src="${img('bg_end.png')}" style="left:0;top:-420px;width:1080px;height:1920px">
    <div class="abs" style="inset:0;background:rgba(247,245,240,.6)"></div>
    <div class="abs" style="top:60px;left:0;right:0;text-align:center">
      <img src="${img('logo.png')}" style="height:110px">
      <div class="nw" style="font-weight:900;font-size:76px;color:${NAVY};margin-top:16px;line-height:1.12">הדירה הבאה שלכם</div>
      <div class="nw" style="font-weight:900;font-size:76px;color:${NAVY};line-height:1.12">מתחילה כאן</div>
      <div class="nw" style="font-weight:700;font-size:44px;color:#4a5a7a;margin-top:22px">גבריאלה כבר מחכה לכם בוואטסאפ</div>
      <div style="display:flex;justify-content:center;margin-top:44px"><div class="nw" style="background:#25d366;color:#fff;font-weight:800;font-size:54px;padding:24px 58px;border-radius:999px;box-shadow:0 16px 40px rgba(37,211,102,.4)">דברו עם גבריאלה עכשיו</div></div>
      <div class="nw" style="direction:ltr;font-weight:700;font-size:38px;color:#4a5a7a;margin-top:40px">shuknadlan.co.il</div>
      <div style="display:flex;justify-content:center;margin-top:30px"><span class="chipai nw" style="font-size:28px">גבריאלה היא עוזרת דיגיטלית <b>AI</b></span></div>
    </div>`);
  }
  const caps = JSON.parse(fs.readFileSync(path.join(D, 'caps.json'), 'utf8'));
  for (let i = 0; i < caps.length; i++) {
    const t = caps[i][0].replace('24/7', '<span style="direction:ltr;unicode-bidi:isolate">24/7</span>');
    await shot(page, 'cap' + i, `<div class="abs cap"><span class="nw">${t}</span></div>`);
  }
  await b.close();
})();
