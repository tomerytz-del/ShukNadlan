const { chromium } = require('playwright');
const S = 1080/390;
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:S});
await p.goto('file://'+__dirname+'/chat3.html');await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
await (await p.$('#head')).screenshot({path:__dirname+'/c_head.png'});
await (await p.$('#bar')).screenshot({path:__dirname+'/c_bar.png'});
const L=await p.$('#list');
await L.screenshot({path:__dirname+'/c_full.png'});
const pos=await p.evaluate(()=>{const l=document.getElementById('list').getBoundingClientRect().top;return [...document.querySelectorAll('#list > *')].map((e,i)=>{const r=e.getBoundingClientRect();return [i,e.className,Math.round(r.top-l),Math.round(r.bottom-l),Math.round(r.left),Math.round(r.right)]})});
console.log(JSON.stringify(pos));
// stage 1: only day + first out message
await p.evaluate(()=>{[...document.querySelectorAll('#list > *')].forEach((e,i)=>{if(i>1)e.style.visibility='hidden'})});
await L.screenshot({path:__dirname+'/c_s1.png'});
await b.close();})();
