/* מדידת קירות מתמונת תוכנית (docs/plan-3d-tour.md, "קירות מהפיקסלים").
   מקבל פיקסלים (RGBA) ומחזיר את פסי הקירות כמו שהם מצוירים. בלי שמות, בלי דלתות ובלי ניחוש: את אלה
   _shared/plan-pixels.ts בשרת מצרף לקריאה של מודל הראייה. הגרסה הקודמת: scripts/plan_cv_walls.py ו-plan_cv_filter.py.

   אף סף אינו בפיקסלים קבועים: הכול ביחס לגודל התמונה, או לעובי הקיר החיצוני שנמדד באותה תוכנית. */
(function(root){
'use strict';

/* רצפים ארוכים בכיוון אחד -> פסים [line, a, b, th]. get(i, j): i לאורך הקו, j בין הקווים */
function bands(mask,W,H,vert,minLen,maxTh){
  var N=vert?H:W,M=vert?W:H,open=[],segs=[],j,i;
  for(j=0;j<=M;j++){
    var cur=[];
    if(j<M){
      var s=-1;
      for(i=0;i<=N;i++){
        var on=i<N&&mask[vert?i*W+j:j*W+i];
        if(on&&s<0)s=i;else if(!on&&s>=0){if(i-s>=minLen)cur.push([s,i]);s=-1}
      }
    }
    var next=[],used=cur.map(function(){return false});
    open.forEach(function(o){
      var hit=-1;
      for(var c=0;c<cur.length;c++)if(!used[c]&&Math.min(cur[c][1],o.b)-Math.max(cur[c][0],o.a)>=.5*Math.min(cur[c][1]-cur[c][0],o.b-o.a)){hit=c;break}
      if(hit<0){segs.push(o);return}
      used[hit]=true;o.j1=j;o.n.push(cur[hit][1]-cur[hit][0]);o.a=Math.min(o.a,cur[hit][0]);o.b=Math.max(o.b,cur[hit][1]);next.push(o);
    });
    cur.forEach(function(r,c){if(!used[c])next.push({j0:j,j1:j,a:r[0],b:r[1],n:[r[1]-r[0]]})});
    open=next;
  }
  /* עמוד עבה שצמוד לקיר ארוך מעבה את הפס כולו: נשארות רק השורות שאורכן לפחות חצי מהארוכה */
  segs.forEach(function(o){
    if(o.j1-o.j0+1<=maxTh)return;
    var top=Math.max.apply(null,o.n)*.5,x=0,y=o.n.length-1;
    while(x<y&&o.n[x]<top)x++;while(y>x&&o.n[y]<top)y--;
    o.j1=o.j0+y;o.j0+=x;
  });
  return segs.filter(function(o){return o.j1-o.j0+1<=maxTh}).map(function(o){return [(o.j0+o.j1)/2,o.a,o.b,o.j1-o.j0+1]});
}

/* צבע הקיר: לא נקבע מראש ולא לפי שכיחות (הגוון הכהה השכיח הוא לפעמים הרקע). בוחרים את הצבע שנותן הכי הרבה
   פסים ארוכים וצרים: רקע הוא כתם ומפסיד */
function pickWalls(d,W,H){
  var SZ=Math.max(W,H),n=W*H,minLen=Math.round(SZ*.02),maxTh=Math.round(SZ*.024),i,k;
  var mx=new Uint8Array(n),neu=new Uint8Array(n),hist=new Float64Array(30),cnt=new Uint32Array(4096),mask=new Uint8Array(n),best=null;
  for(i=0;i<n;i++){
    var r=d[4*i],g=d[4*i+1],b=d[4*i+2],hi=Math.max(r,g,b);mx[i]=hi;neu[i]=hi-Math.min(r,g,b)<16?1:0;
    if(neu[i]){if(hi<150)hist[Math.floor(hi/5)]++}else if(hi<130)cnt[(r>>4)<<8|(g>>4)<<4|b>>4]++;
  }
  function tryMask(){
    var tot=0;for(i=0;i<n;i++)tot+=mask[i];
    var h=bands(mask,W,H,false,minLen,maxTh),v=bands(mask,W,H,true,minLen,maxTh),ln=0,ar=0;
    h.concat(v).forEach(function(s){if(s[3]>=3){ln+=s[2]-s[1];ar+=(s[2]-s[1])*s[3]}});
    var f=Math.min(1,ar/Math.max(1,tot)),sc=ln*f*f;
    if(!best||sc>best.sc)best={sc:sc,h:h,v:v};
  }
  var sm=[];for(k=0;k<30;k++)sm.push((k?hist[k-1]:0)+2*hist[k]+(k<29?hist[k+1]:0));
  for(k=0;k<30;k++){
    if(sm[k]<.016*n||sm[k]<sm[Math.max(0,k-1)]||sm[k]<sm[Math.min(29,k+1)])continue;
    var pk=5*k+2,lo=Math.max(-1,pk-28),j=29;
    if(k+3<30){j=k+3;for(var t=k+3;t<Math.min(30,k+13);t++)if(sm[t]<sm[j])j=t}
    var top=Math.min(160,Math.max(pk+28,5*j+2));
    for(i=0;i<n;i++)mask[i]=neu[i]&&mx[i]>lo&&mx[i]<top?1:0;
    tryMask();
  }
  /* קיר צבעוני (כחול כהה, חום): אותה בחירה על גושי צבע כהים */
  var order=Array.from(cnt.keys()).sort(function(a,b){return cnt[b]-cnt[a]}).slice(0,12),taken=[];
  order.forEach(function(q){
    if(cnt[q]<.004*n)return;
    var c=[0,0,0],m=0;
    for(i=0;i<n;i++)if(!neu[i]&&mx[i]<130&&(d[4*i]>>4<<8|d[4*i+1]>>4<<4|d[4*i+2]>>4)===q){c[0]+=d[4*i];c[1]+=d[4*i+1];c[2]+=d[4*i+2];m++}
    c=c.map(function(x){return x/m});
    if(taken.some(function(t){return Math.max(Math.abs(t[0]-c[0]),Math.abs(t[1]-c[1]),Math.abs(t[2]-c[2]))<30}))return;
    taken.push(c);
    for(i=0;i<n;i++)mask[i]=Math.abs(d[4*i]-c[0])<30&&Math.abs(d[4*i+1]-c[1])<30&&Math.abs(d[4*i+2]-c[2])<30?1:0;
    tryMask();
  });
  return best;
}

/* מה מהפסים הוא קיר: רכיב מחובר עם קיר עבה. רהיט שעומד לבד ותוכנית המפתח נופלים */
function keepWalls(p,W,H){
  var SZ=Math.max(W,H),TH=Math.max(6,Math.round(SZ*.0065)),T=Math.round(SZ*.011),GAP=Math.round(SZ*.16);
  var segs=p.h.map(function(s){return {k:'h',l:s[0],a:s[1],b:s[2],t:s[3]}}).concat(p.v.map(function(s){return {k:'v',l:s[0],a:s[1],b:s[2],t:s[3]}}));
  var w={},len=function(s){return s.b-s.a};
  segs.forEach(function(s){if(s.t>=Math.max(4,TH*.6))w[s.t]=(w[s.t]||0)+len(s)});
  var ext=TH,top=-1;
  Object.keys(w).map(Number).forEach(function(t){var v=w[t]+(w[t-1]||0)+(w[t+1]||0);if(v>top){top=v;ext=t}});
  segs=segs.filter(function(s){return s.t>=Math.max(2,Math.round(ext*.3))});
  var par=segs.map(function(_,i){return i}),find=function(i){while(par[i]!==i)i=par[i]=par[par[i]];return i};
  var touch=function(p,q){
    if(p.k===q.k)return Math.abs(p.l-q.l)<=5&&Math.min(p.b,q.b)-Math.max(p.a,q.a)>=-T&&Math.abs(p.t-q.t)<=Math.max(4,TH>>1);
    var h=p.k==='h'?p:q,v=h===p?q:p;
    return h.a-T<=v.l&&v.l<=h.b+T&&v.a-T<=h.l&&h.l<=v.b+T;
  };
  segs.forEach(function(s,i){for(var j=i+1;j<segs.length;j++)if(touch(s,segs[j]))par[find(i)]=find(j)});
  /* גרעינים: כל רכיב שפרוש על פני חלק ניכר מהתוכנית ויש בו קיר עבה. לא רק הגדול ביותר, כי דלתות מנתקות חצי דירה.
     קטע קצר (קיר בין שני חלונות) מצטרף דרך הפתח לקיר על אותו קו. ספה אפורה אינה: היא קטנה, ואין לה קיר על הקו שלה */
  var comp={},good={};
  segs.forEach(function(s,i){var r=find(i);(comp[r]=comp[r]||[]).push(s)});
  var thick=function(c){return c.reduce(function(n,s){return n+(s.t>=ext*.75?len(s):0)},0)},big=0;
  Object.keys(comp).forEach(function(r){big=Math.max(big,thick(comp[r]))});
  Object.keys(comp).forEach(function(r){
    var x0=W,x1=0,y0=H,y1=0;
    comp[r].forEach(function(s){
      if(s.k==='h'){x0=Math.min(x0,s.a);x1=Math.max(x1,s.b);y0=Math.min(y0,s.l);y1=Math.max(y1,s.l)}
      else{y0=Math.min(y0,s.a);y1=Math.max(y1,s.b);x0=Math.min(x0,s.l);x1=Math.max(x1,s.l)}
    });
    good[r]=Math.max(x1-x0,y1-y0)>=SZ*.15&&thick(comp[r])>=Math.max(SZ*.055,.08*big);
  });
  for(var again=true;again;){
    again=false;
    segs.forEach(function(s,i){
      if(good[find(i)]||s.t<ext*.6)return;
      if(segs.some(function(q,j){return good[find(j)]&&q.k===s.k&&q.t>=ext*.6&&Math.abs(q.l-s.l)<=3&&Math.min(q.b,s.b)-Math.max(q.a,s.a)>=-GAP})){good[find(i)]=again=true}
    });
  }
  var kept=segs.filter(function(_,i){return good[find(i)]});
  return {ext:ext,walls:kept.map(function(s){return [s.k==='h'?0:1,Math.round(s.l*2)/2,s.a,s.b,s.t]})};
}

/* {w,h,ext,walls:[[0 אופקי / 1 אנכי, line, a, b, th]]}, או null כשאין מה למדוד */
function measure(rgba,W,H){
  var p=pickWalls(rgba,W,H),k=p&&keepWalls(p,W,H);
  return k&&k.walls.length>=6&&k.walls.length<=400?{w:W,h:H,ext:k.ext,walls:k.walls}:null;
}
/* מקובץ תמונה. נמדד עד SIDE פיקסלים ומוחזר בקואורדינטות של התמונה המלאה, כמו שהשרת קורא אותה */
var SIDE=2000;
async function fromBlob(blob){
  var im=await createImageBitmap(blob),W=im.width,H=im.height,k=Math.min(1,SIDE/Math.max(W,H)),w=Math.round(W*k),h=Math.round(H*k);
  var c=document.createElement('canvas');c.width=w;c.height=h;
  try{
    var x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);
    var m=measure(x.getImageData(0,0,w,h).data,w,h);
    if(!m)return null;
    var r=function(n){return Math.round(n/k*2)/2};
    return {w:W,h:H,ext:r(m.ext),walls:m.walls.map(function(q){return [q[0],r(q[1]),r(q[2]),r(q[3]),r(q[4])]})};
  }finally{im.close();c.width=c.height=0}
}
root.PlanPixels={measure:measure,fromBlob:fromBlob};
})(typeof globalThis!=='undefined'?globalThis:this);
