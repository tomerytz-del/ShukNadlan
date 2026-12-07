const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const plan = [['chat', [2, 3, 4, 6]], ['chat2', [2, 4]]];
  for (const [name, counts] of plan) {
    for (const n of counts) {
      await p.goto('file://' + __dirname + '/' + name + '.html');
      await p.evaluate((n) => { const kids = [...document.querySelector('.chat').children]; kids.forEach((k, i) => { if (i >= n) k.remove(); }); }, n);
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${__dirname}/${name}_s${n}.png` });
    }
  }
  await b.close();
})();
