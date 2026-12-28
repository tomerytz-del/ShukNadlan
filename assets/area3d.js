/* ============================================================================
   הסביבה בתלת-ממד (/area3d?p=<property_id>) - docs/area-3d.md

   השכונה נבנית בדפדפן מאריחי הווקטור של OpenFreeMap (נתוני OpenStreetMap):
   בניינים, כבישים, פארקים ועצים. הבניין של הנכס מודגש, וקשתות יוצאות ממנו
   לנקודות העניין שהסוכן/ת אישר/ה (property_area_get / property_area_save).

   * הגבהים משוערים: ב-OSM כמעט אין מספר קומות בישראל, ולכן גובה לפי שטח
     הבניין. ההסתייגות "גובה הבניינים משוער" נשארת תמיד על המסך.
   * המצלמה מסתכלת מתוך השכונה החוצה: מהצד הרחוק מהכביש הראשי הקרוב, כדי
     שהכביש לא יהיה בפרונט (בקשת תומר, 13.12.2026).
   * ‏?edit=1: עורך לסוכן/ת. ההצעות מגיעות מהדפדפן - נקודות בשכבת ה-poi של
     האריחים, ומאגר מוסדות החינוך של משרד החינוך ב-data.gov.il (ITM, ולכן
     proj4). הבדיקה של מה נשמר - במסד, ב-property_area_save.
   * ‏CATS זהה לרשימה ב-property_area_save. קטגוריה חדשה נכנסת לשניהם.
   * osmCat, walkMin ו-cityVariants קיימים גם בשרת (supabase/functions/_shared/area-auto.ts),
     שבוחר את הנקודות אוטומטית לכל נכס זכאי. שינוי כאן נכנס גם לשם.
   ============================================================================ */
(function(){
'use strict';
var SUPABASE_URL='https://obookujgolazrwycsiyn.supabase.co';
var SUPABASE_ANON_KEY='sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
/* אותו קובץ ואותו SRI כמו ב-assets/tour3d.js */
var THREE_SRI='sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu';
var THREE_SRC=['https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js','https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'];
var MOE_URL='https://data.gov.il/api/3/action/datastore_search';
var MOE_RESOURCE='2055063b-93e8-4d6a-b2c5-c253d18c0cf6';   /* "מוסדות חינוך", משרד החינוך */
var TILEJSON='https://tiles.openfreemap.org/planet';
var Z=14,RADIUS=900,MAX_POIS=10,SUGGEST_M=1200,MAX_DIST=2400,MAX_VIEW_D=2600;// MAX_DIST: מתחת ל-2,500 מ׳ שהמסד מקבל (property_area_save)
var CATS={
  edu:{n:'חינוך',i:'🎓',c:'#2563eb'},
  bus:{n:'תחבורה',i:'🚆',c:'#7c3aed'},
  park:{n:'פארקים',i:'🌳',c:'#16a34a'},
  sport:{n:'פנאי וספורט',i:'🏀',c:'#ea580c'},
  shop:{n:'קניות',i:'🛒',c:'#db2777'},
  worship:{n:'בתי כנסת',i:'🕍',c:'#a16207'},
  health:{n:'בריאות',i:'🩺',c:'#0891b2'}
};
var Q=new URLSearchParams(location.search);
var PID=Q.get('p')||'',EDIT=Q.get('edit')==='1',EMBED=Q.get('embed')==='1',INLINE=EMBED&&Q.get('inline')==='1';
/* במסגרת שבדף הנכס הנקודות הן סיכות, ורק לנקודה שנבחרה יש כרטיס וקשת: עשר תוויות עם שם אינן נכנסות
   למסגרת של טלפון (הן כיסו זו את זו ואת הנכס). השמות עצמם ברשימה שבדף (mountArea3d ב-property.js),
   והבחירה מסונכרנת בין השניים ב-postMessage. במסך המלא ובעורך התוויות נשארות */
/* PINS: נקודות העניין כסיכות, וכרטיס רק לנבחרת - בכל תצוגה לגולשים. בעורך התוויות נשארות, כי הסוכן/ת
   צריך/ה לזהות כל נקודה. PANEL: במסך המלא (ובדף העצמאי) הרשימה והסינון יושבים בתוך ההדמיה; במסגרת
   שבדף הנכס הרשימה היא של הדף */
var PINS=!EDIT,PANEL=!EDIT&&!INLINE,SEL=-1,CAT=null;
function tellParent(m){if(EMBED&&parent!==window)parent.postMessage(m,location.origin)}
var $=function(id){return document.getElementById(id)};
var sb=window.supabase?window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY):null;
function esc(s){return escapeHtml(s)}
function heText(e){return window.FriendlyError?FriendlyError.text(e):'משהו השתבש. נסו שוב.'}

function fail(msg){tellParent({a3:'fail'});$('a3Panel').hidden=true;document.body.classList.remove('a3-haspanel');$('a3Load').hidden=true;$('a3Fail').hidden=false;$('a3FailMsg').textContent=msg}
function loadScript(src,sri){
  return new Promise(function(ok,no){
    var s=document.createElement('script');if(sri){s.integrity=sri;s.crossOrigin='anonymous'}s.referrerPolicy='no-referrer';
    s.onload=function(){ok()};s.onerror=function(){no(new Error('script'))};s.src=src;document.head.appendChild(s);
  });
}
function loadThree(i){
  i=i||0;if(window.THREE)return Promise.resolve();
  if(i>=THREE_SRC.length)return Promise.reject(new Error('three'));
  return loadScript(THREE_SRC[i],THREE_SRI).catch(function(){return loadThree(i+1)});
}

/* ---------------- אריח וקטורי (Mapbox Vector Tile) ----------------
   מפענח מינימלי: שכבות, תכונות, תגיות וגיאומטריה. בלי ספרייה, כי MapLibre
   (שכבר באתר) אינו חושף את המפענח שלו. */
function Pbf(b){this.b=b;this.p=0}
Pbf.prototype.varint=function(){var v=0,s=1,x;do{x=this.b[this.p++];v+=(x&127)*s;s*=128}while(x&128);return v};
Pbf.prototype.bytes=function(){var n=this.varint(),st=this.p;this.p+=n;return this.b.subarray(st,st+n)};
Pbf.prototype.skip=function(w){if(w===0)this.varint();else if(w===1)this.p+=8;else if(w===2)this.p+=this.varint();else if(w===5)this.p+=4;else throw new Error('wire')};
var TD=new TextDecoder();
function packed(b){var r=new Pbf(b),o=[];while(r.p<b.length)o.push(r.varint());return o}
function readValue(b){
  var r=new Pbf(b),v=null;
  while(r.p<b.length){var t=r.varint(),f=t>>3,w=t&7;
    if(f===1)v=TD.decode(r.bytes());
    else if(f===2){v=new DataView(b.buffer,b.byteOffset+r.p,4).getFloat32(0,true);r.p+=4}
    else if(f===3){v=new DataView(b.buffer,b.byteOffset+r.p,8).getFloat64(0,true);r.p+=8}
    else if(f===4||f===5)v=r.varint();
    else if(f===6){var z=r.varint();v=(z%2)?-(z+1)/2:z/2}
    else if(f===7)v=!!r.varint();
    else r.skip(w)}
  return v;
}
function readTile(buf,want){
  var r=new Pbf(new Uint8Array(buf)),out={};
  while(r.p<r.b.length){var t=r.varint();
    if((t>>3)!==3){r.skip(t&7);continue}
    var lb=r.bytes(),l=new Pbf(lb),name='',feats=[],keys=[],vals=[],ext=4096;
    while(l.p<lb.length){var lt=l.varint(),lf=lt>>3;
      if(lf===1)name=TD.decode(l.bytes());else if(lf===2)feats.push(l.bytes());else if(lf===3)keys.push(TD.decode(l.bytes()));
      else if(lf===4)vals.push(readValue(l.bytes()));else if(lf===5)ext=l.varint();else l.skip(lt&7)}
    if(want.indexOf(name)<0)continue;
    out[name]=feats.map(function(fb){
      var f=new Pbf(fb),tags=[],type=0,geom=[];
      while(f.p<fb.length){var ft=f.varint(),ff=ft>>3;
        if(ff===2)tags=packed(f.bytes());else if(ff===3)type=f.varint();else if(ff===4)geom=packed(f.bytes());else f.skip(ft&7)}
      var props={};for(var i=0;i+1<tags.length;i+=2)props[keys[tags[i]]]=vals[tags[i+1]];
      return {type:type,props:props,geom:geom,ext:ext};
    });
  }
  return out;
}
/* פקודות הגיאומטריה -> קווים (מערכים של [x,y] באריח) */
function lines(g){
  var out=[],cur=null,x=0,y=0,i=0;
  while(i<g.length){var c=g[i++],id=c&7,n=c>>3;
    if(id===7){if(cur&&cur.length)cur.push(cur[0]);continue}
    for(var k=0;k<n;k++){var dx=g[i++],dy=g[i++];x+=(dx%2)?-(dx+1)/2:dx/2;y+=(dy%2)?-(dy+1)/2:dy/2;
      if(id===1){cur=[];out.push(cur)}cur.push([x,y])}}
  return out;
}
function ringArea(r){var a=0;for(var i=0,j=r.length-1;i<r.length;j=i++)a+=(r[j][0]-r[i][0])*(r[j][1]+r[i][1]);return a/2}

/* ---------------- הנתונים סביב הנכס ---------------- */
var LAT,LNG,MLAT=111320,MLNG;
function toLocal(lng,lat){return [(lng-LNG)*MLNG,(lat-LAT)*MLAT]}
function toLngLat(x,y){return [LNG+x/MLNG,LAT+y/MLAT]}
function tileXY(lat,lng){var n=Math.pow(2,Z);return [(lng+180)/360*n,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n]}

async function fetchArea(){
  var tj=await (await fetch(TILEJSON)).json();var tpl=tj&&tj.tiles&&tj.tiles[0];if(!tpl)throw new Error('tilejson');
  var dLat=(RADIUS+200)/MLAT,dLng=(RADIUS+200)/MLNG;
  var a=tileXY(LAT+dLat,LNG-dLng),b=tileXY(LAT-dLat,LNG+dLng),jobs=[];
  for(var tx=Math.floor(a[0]);tx<=Math.floor(b[0]);tx++)for(var ty=Math.floor(a[1]);ty<=Math.floor(b[1]);ty++)(function(tx,ty){
    jobs.push(fetch(tpl.replace('{z}',Z).replace('{x}',tx).replace('{y}',ty)).then(function(r){if(!r.ok)throw new Error('tile');return r.arrayBuffer()})
      .then(function(buf){return {tx:tx,ty:ty,l:readTile(buf,['building','transportation','park','landcover','water','poi'])}}));
  })(tx,ty);
  var tiles=await Promise.all(jobs),A={B:[],R:[],G:[],W:[],P:[]},seenB={},n=Math.pow(2,Z);
  tiles.forEach(function(t){
    function conv(p,ext){var px=(t.tx+p[0]/ext)/n,py=(t.ty+p[1]/ext)/n,lng=px*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*py)))*180/Math.PI;return toLocal(lng,lat)}
    function each(name,fn){(t.l[name]||[]).forEach(function(f){fn(f,lines(f.geom).map(function(l){return l.map(function(p){return conv(p,f.ext)})}))})}
    each('building',function(f,ls){ls.forEach(function(r){
      if(r.length<4)return;var ar=ringArea(r);if(ar>=0)return;   /* חיצוני: נגד כיוון השעון אחרי היפוך ציר ה-y */
      var cx=0,cy=0;r.forEach(function(p){cx+=p[0];cy+=p[1]});cx/=r.length;cy/=r.length;
      if(Math.hypot(cx,cy)>RADIUS+150)return;
      var key=Math.round(cx/3)+':'+Math.round(cy/3);if(seenB[key])return;seenB[key]=1;
      A.B.push({r:r,c:[cx,cy],a:-ar,h:+f.props.render_height||0});
    })});
    each('transportation',function(f,ls){if(f.type!==2)return;ls.forEach(function(l){if(l.some(function(p){return Math.hypot(p[0],p[1])<RADIUS+300}))A.R.push({c:f.props.class,l:l,b:f.props.brunnel})})});
    each('park',function(f,ls){if(f.type===3)ls.forEach(function(r){if(ringArea(r)<0)A.G.push(r)})});
    each('landcover',function(f,ls){if(f.type===3&&/grass|wood|farmland/.test(f.props.class||''))ls.forEach(function(r){if(ringArea(r)<0)A.G.push(r)})});
    each('water',function(f,ls){if(f.type===3)ls.forEach(function(r){if(ringArea(r)<0)A.W.push(r)})});
    each('poi',function(f,ls){var p=ls[0]&&ls[0][0];if(p&&f.props.name&&Math.hypot(p[0],p[1])<SUGGEST_M)A.P.push({p:p,c:f.props.class,s:f.props.subclass,n:f.props['name:he']||f.props.name})});
  });
  return A;
}

/* קטגוריה לנקודה בשכבת ה-poi של OpenMapTiles, או null */
function osmCat(p){
  var c=p.c,s=p.s||'';
  if(c==='railway'&&/station|halt/.test(s))return 'bus';
  if(c==='park'&&s==='park')return 'park';
  if(c==='school'||c==='college')return 'edu';
  if(c==='place_of_worship')return 'worship';
  if(c==='sports_centre'||c==='swimming_pool'||c==='stadium'||c==='library'||(c==='town_hall'&&s==='community_centre'))return 'sport';
  if(c==='grocery'&&/supermarket|marketplace/.test(s))return 'shop';
  if(c==='shop'&&s==='mall')return 'shop';
  if(c==='hospital'||c==='pharmacy'||c==='doctors')return 'health';
  return null;
}

/* ---------------- הסצנה ---------------- */
var T,R,SC,CAM,W,H,SITE=null,TGT,ARCS=[],LABS=[],ON={},view={az:0,el:1.1,d:900},introT=1,need=true;
function walkMin(d){return Math.max(1,Math.round(d*1.3/80))}

function heightOf(b,i){
  if(b.h&&b.h!==5)return b.h;            /* render_height אמיתי. 5 הוא ברירת המחדל של OpenMapTiles */
  var r=((i*2654435761)>>>0)/4294967296,a=b.a;
  var f=a<150?1+Math.round(r):a<350?2+Math.round(r*2):a<900?4+Math.round(r*4):3+Math.round(r*3);
  return f*3.1;
}
function winTex(){
  var c=document.createElement('canvas');c.width=64;c.height=64;var x=c.getContext('2d');
  x.fillStyle='#f3efe6';x.fillRect(0,0,64,64);x.fillStyle='#9aa3ab';
  for(var i=0;i<4;i++)for(var j=0;j<2;j++)x.fillRect(4+i*15,8+j*32,9,14);
  var t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}
function shape(r){var s=new T.Shape();r.forEach(function(q,i){i?s.lineTo(q[0],q[1]):s.moveTo(q[0],q[1])});return s}
function flat(r,col,y){var g=new T.ShapeGeometry(shape(r));g.rotateX(-Math.PI/2);var m=new T.Mesh(g,new T.MeshLambertMaterial({color:col}));m.position.y=y;m.receiveShadow=true;SC.add(m);return m}
function inPoly(poly,x,y){var c=false;for(var i=0,j=poly.length-1;i<poly.length;j=i++){var xi=poly[i][0],yi=poly[i][1],xj=poly[j][0],yj=poly[j][1];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c}return c}
var ROAD_W={motorway:16,trunk:14,primary:12,secondary:10,tertiary:8,minor:6,service:4,track:3,path:1.6,rail:3};
var MAJOR={motorway:1,trunk:1,primary:1,secondary:1};

function buildScene(A,site){
  W=$('a3Stage').clientWidth;H=$('a3Stage').clientHeight;
  R=new T.WebGLRenderer({antialias:true});R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setSize(W,H);
  R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
  $('a3Stage').prepend(R.domElement);
  SC=new T.Scene();SC.background=new T.Color('#e9e4d8');SC.fog=new T.Fog('#e9e4d8',1300,2600);
  CAM=new T.PerspectiveCamera(W<H?44:34,W/H,5,4000);
  SC.add(new T.HemisphereLight('#fffaf0','#b9b29f',.62));
  var sun=new T.DirectionalLight('#fff3df',.72);sun.position.set(-260,420,180);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-700,right:700,top:700,bottom:-700,near:10,far:1500});sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-0.0006;SC.add(sun);

  var ground=new T.Mesh(new T.CircleGeometry(2600,48),new T.MeshLambertMaterial({color:'#e3dccb'}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;SC.add(ground);
  A.G.forEach(function(r){flat(r,'#bcd29a',.15)});
  A.W.forEach(function(r){flat(r,'#9cc3d9',.2)});

  /* כבישים: רצועות שטוחות, וקו מקווקו באמצע כביש ראשי */
  var asph=new T.MeshLambertMaterial({color:'#5b5a57'}),railM=new T.MeshLambertMaterial({color:'#7d7368'}),pathM=new T.MeshLambertMaterial({color:'#efe7d6'}),dash=new T.MeshBasicMaterial({color:'#f5f1e6'});
  var box=new T.BoxGeometry(1,1,1);
  /* מופע אחד לכל חומר (InstancedMesh), ולא Mesh לכל קטע: אלפי קריאות ציור בכל פריים */
  var segs=new Map(),q=new T.Quaternion(),up=new T.Vector3(0,1,0);
  function seg(mat,x,y,z,sx,sy,sz,rot){if(!segs.has(mat))segs.set(mat,[]);q.setFromAxisAngle(up,rot);segs.get(mat).push(new T.Matrix4().compose(new T.Vector3(x,y,z),q.clone(),new T.Vector3(sx,sy,sz)))}
  A.R.forEach(function(rd){
    var w=ROAD_W[rd.c]||5,mat=rd.c==='rail'?railM:rd.c==='path'?pathM:asph,y=rd.b==='bridge'?3:.3;
    for(var i=0;i<rd.l.length-1;i++){var a=rd.l[i],b=rd.l[i+1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);if(L<.1)continue;
      var rot=Math.atan2(dy,dx);seg(mat,(a[0]+b[0])/2,y,-(a[1]+b[1])/2,L+w*.5,.2,w,rot);
      if(w>=10)for(var s=6;s<L;s+=12)seg(dash,a[0]+dx*s/L,y+.05,-(a[1]+dy*s/L),4,.22,.5,rot)}
  });
  segs.forEach(function(list,mat){var im=new T.InstancedMesh(box,mat,list.length);list.forEach(function(m,i){im.setMatrixAt(i,m)});im.receiveShadow=mat!==dash;SC.add(im)});

  /* בניינים */
  var wt=winTex(),wallM=new T.MeshLambertMaterial({map:wt,color:'#ece6da'}),wallSite=new T.MeshLambertMaterial({map:wt,color:'#8fe3d6'}),roofM=new T.MeshLambertMaterial({color:'#d9d2c4'}),roofSite=new T.MeshLambertMaterial({color:'#5eead4'});
  A.B.forEach(function(b,i){
    var isSite=b===site,h=isSite?site.hh:heightOf(b,i);
    var g=new T.ExtrudeGeometry(shape(b.r),{depth:h,bevelEnabled:false});g.rotateX(-Math.PI/2);
    var pos=g.attributes.position,nor=g.attributes.normal,uv=g.attributes.uv;
    for(var k=0;k<pos.count;k++)if(Math.abs(nor.getY(k))<.5){var along=Math.abs(nor.getX(k))>Math.abs(nor.getZ(k))?pos.getZ(k):pos.getX(k);uv.setXY(k,along/4,pos.getY(k)/3.1)}
    var m=new T.Mesh(g,isSite?[roofSite,wallSite]:[roofM,wallM]);m.castShadow=m.receiveShadow=true;SC.add(m);
    if(isSite){var pts=b.r.map(function(q){return new T.Vector3(q[0],h+.4,-q[1])});SC.add(new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:'#0f766e'})));
      var lot=new T.Mesh(new T.ShapeGeometry(shape(b.r.map(function(q){return [b.c[0]+(q[0]-b.c[0])*1.35,b.c[1]+(q[1]-b.c[1])*1.35]}))),new T.MeshBasicMaterial({color:'#14b8a6',transparent:true,opacity:.35}));
      lot.geometry.rotateX(-Math.PI/2);lot.position.y=.4;SC.add(lot)}
  });

  /* עצים: בפארקים ולאורך רחובות. בלי עצים בתוך בניין */
  var spots=[],rnd=(function(s){return function(){s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff}})(7);
  A.G.forEach(function(r){var xs=r.map(function(p){return p[0]}),ys=r.map(function(p){return p[1]}),x0=Math.min.apply(0,xs),x1=Math.max.apply(0,xs),y0=Math.min.apply(0,ys),y1=Math.max.apply(0,ys);
    var n=Math.min(60,Math.round((x1-x0)*(y1-y0)/500));for(var i=0;i<n;i++){var x=x0+rnd()*(x1-x0),y=y0+rnd()*(y1-y0);if(inPoly(r,x,y))spots.push([x,y])}});
  A.R.forEach(function(rd){if(!/minor|tertiary|secondary/.test(rd.c||''))return;var w=(ROAD_W[rd.c]||6)/2+3;
    for(var i=0;i<rd.l.length-1;i++){var a=rd.l[i],b=rd.l[i+1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);if(L<1)continue;
      for(var s=7;s<L;s+=16){var nx=-dy/L,ny=dx/L,px=a[0]+dx*s/L,py=a[1]+dy*s/L;spots.push([px+nx*w,py+ny*w],[px-nx*w,py-ny*w])}}});
  spots=spots.filter(function(p){return Math.hypot(p[0],p[1])<RADIUS&&!A.B.some(function(b){return Math.abs(b.c[0]-p[0])<60&&Math.abs(b.c[1]-p[1])<60&&inPoly(b.r,p[0],p[1])})}).slice(0,2500);
  if(spots.length){
    var crown=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshLambertMaterial({color:'#5f9a4a'}),spots.length);crown.castShadow=true;
    var mtx=new T.Matrix4();spots.forEach(function(p,i){var s=2.4+rnd()*1.6;mtx.compose(new T.Vector3(p[0],2+s,-p[1]),new T.Quaternion(),new T.Vector3(s,s*.9,s));crown.setMatrixAt(i,mtx)});SC.add(crown);
  }

  /* מבט מתוך השכונה: המצלמה בצד הרחוק מהכביש הראשי הקרוב */
  var best=null;
  A.R.forEach(function(rd){if(!MAJOR[rd.c])return;for(var i=0;i<rd.l.length-1;i++){var a=rd.l[i],b=rd.l[i+1],dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy;if(!L2)continue;
    var t=Math.max(0,Math.min(1,((site.c[0]-a[0])*dx+(site.c[1]-a[1])*dy)/L2)),px=a[0]+dx*t,py=a[1]+dy*t,d=Math.hypot(px-site.c[0],py-site.c[1]);
    if(d<350&&(!best||d<best.d))best={d:d,x:px-site.c[0],y:py-site.c[1]}}});
  /* במערכת של three: x מזרח, z = -צפון. המצלמה בכיוון ההפוך לכביש */
  view.az=best?Math.atan2(best.y,-best.x):2.2;
  TGT=new T.Vector3(site.c[0],10,-site.c[1]);
}

/* ---------------- קשתות ותוויות ---------------- */
function clearArcs(){ARCS.forEach(function(a){[a.m,a.ring].forEach(function(o){SC.remove(o);o.geometry.dispose();o.material.dispose()})});ARCS=[];
  LABS=LABS.filter(function(l){if(l.poi){l.d.remove();return false}return true})}
function addLabel(html,x,y,h,cls,color){
  var d=document.createElement('div');d.className='a3-lab '+(cls||'');d.innerHTML=html+'<div class="stem"></div><div class="dot"></div>';
  if(color)d.style.setProperty('--c',color);$('a3Labs').appendChild(d);
  var l={d:d,v:new T.Vector3(x,h,-y)};LABS.push(l);return l;
}
function drawPois(pois){
  clearArcs();
  var S0=new T.Vector3(SITE.c[0],SITE.hh+1,-SITE.c[1]);
  pois.forEach(function(p,j){
    var C=CATS[p.k];if(!C)return;var xy=toLocal(p.lng,p.lat),d=distSite(xy[0],xy[1]);
    var E=new T.Vector3(xy[0],1.5,-xy[1]),M=S0.clone().lerp(E,.5);M.y=SITE.hh+8+d*.12;
    var g=new T.TubeGeometry(new T.QuadraticBezierCurve3(S0,M,E),80,2.2,8,false);
    var m=new T.Mesh(g,new T.MeshBasicMaterial({color:C.c}));SC.add(m);
    var ring=new T.Mesh(new T.RingGeometry(6,9,32),new T.MeshBasicMaterial({color:C.c,side:T.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.set(E.x,1.2,E.z);SC.add(ring);
    var l=addLabel('<div class="card"><i>'+C.i+'</i>'+esc(p.n)+'<small>'+walkMin(d)+' דק\' הליכה · '+Math.round(d/10)*10+' מ\'</small></div>',xy[0],xy[1],14,'poi',C.c);
    l.poi=true;l.k=p.k;l.j=j;
    if(PINS){l.d.classList.add('pinm');var dot=l.d.querySelector('.dot');dot.textContent=C.i;
      dot.addEventListener('click',function(){setSel(SEL===j?-1:j)})}
    ARCS.push({k:p.k,m:m,ring:ring,l:l,n:g.index.count,j:j});
  });
  if(SEL>=pois.length)SEL=-1;
  renderChips(pois);need=true;
}
/* בחירת נקודה במסגרת: הסיכה הופכת לתווית עם כרטיס וקשת. quiet - הבחירה הגיעה מהדף, ואין מה להחזיר לו */
function setSel(j,quiet){
  if(!PINS)return;SEL=j;
  LABS.forEach(function(l){if(l.poi){l.d.classList.toggle('sel',l.j===j);l.k=null}});
  if(PANEL)$('a3Rows').querySelectorAll('.a3-prow').forEach(function(b){var on=+b.dataset.j===j;b.setAttribute('aria-pressed',String(on));
    if(on)b.scrollIntoView({block:'nearest'})});
  need=true;if(!quiet)tellParent({a3:'sel',i:j});
}
/* במסך המלא: קטגוריה אחת בכל פעם (או הכול), ורשימה של מה שמוצג. בעורך: הדלקה וכיבוי של כל קטגוריה */
function renderPanel(pois){
  var have={},box=$('a3Chips');pois.forEach(function(p){if(CATS[p.k])have[p.k]=1});
  if(CAT&&!have[CAT])CAT=null;
  Object.keys(CATS).forEach(function(k){ON[k]=!CAT||CAT===k});
  /* הכפתורים נבנים פעם אחת ורק מתעדכנים, כדי שהמיקוד במקלדת יישאר על הכפתור שנלחץ */
  function chip(k,text,color){var b=document.createElement('button');b.type='button';b.className='a3-chip';b.a3k=k;
    b.style.setProperty('--c',color);b.textContent=text;
    b.addEventListener('click',function(){CAT=k;var s=STATE.pois[SEL];if(s&&k&&s.k!==k)setSel(-1);renderPanel(STATE.pois);need=true});box.appendChild(b)}
  var cats=Object.keys(CATS).filter(function(k){return have[k]});
  if(!box.children.length&&cats.length>1){chip(null,'הכול','#2b2a26');cats.forEach(function(k){chip(k,CATS[k].i+' '+CATS[k].n,CATS[k].c)})}
  Array.prototype.forEach.call(box.children,function(b){var on=CAT===b.a3k;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
  box.hidden=!box.children.length;
  var rows=pois.map(function(p,j){var xy=toLocal(p.lng,p.lat);return {p:p,j:j,d:distSite(xy[0],xy[1])}})
    .filter(function(r){return CATS[r.p.k]&&ON[r.p.k]}).sort(function(a,b){return a.d-b.d});
  $('a3Rows').innerHTML=rows.map(function(r){var C=CATS[r.p.k];
    return '<button type="button" class="a3-prow" data-j="'+r.j+'" aria-pressed="'+(r.j===SEL)+'" style="--c:'+C.c+'"><span class="ic" aria-hidden="true">'+C.i+'</span>'
      +'<span class="nm"><b>'+esc(r.p.n)+'</b><small>'+C.n+'</small></span><span class="mn">'+walkMin(r.d)+' דק\'</span></button>'}).join('');
  $('a3PanelTitle').textContent=rows.length+(rows.length===1?' מקום':' מקומות')+' בהליכה מהנכס';
  $('a3Panel').hidden=!pois.length;document.body.classList.toggle('a3-haspanel',!!pois.length);resize();
}
function renderChips(pois){
  if(PANEL)return renderPanel(pois);
  var have={};pois.forEach(function(p){have[p.k]=1});
  var box=$('a3Chips');box.replaceChildren();
  Object.keys(CATS).forEach(function(k){if(!have[k])return;if(!(k in ON))ON[k]=true;
    var C=CATS[k],b=document.createElement('button');b.type='button';b.className='a3-chip'+(ON[k]?' on':'');b.style.setProperty('--c',C.c);
    b.textContent=C.i+' '+C.n;function set(){b.classList.toggle('on',ON[k]);b.setAttribute('aria-pressed',String(ON[k]))}set();
    b.addEventListener('click',function(){ON[k]=!ON[k];set();need=true});
    box.appendChild(b)});
  box.hidden=!box.children.length;
}

/* ---------------- מצלמה ומסגרת ---------------- */
function frameCam(e){
  if(e==null)e=1;
  var d=view.d*(1.6-.6*e),el=view.el+(1.35-view.el)*(1-e);
  CAM.position.set(TGT.x+Math.cos(view.az)*Math.cos(el)*d,TGT.y+Math.sin(el)*d,TGT.z+Math.sin(view.az)*Math.cos(el)*d);
  CAM.lookAt(TGT);CAM.updateMatrixWorld();
}
function frame(){
  var e=introT<.5?2*introT*introT:1-Math.pow(-2*introT+2,2)/2;
  frameCam(e);
  var grow=Math.max(0,Math.min(1,(introT-.35)/.6))*1.5;
  ARCS.forEach(function(a){var on=ON[a.k]!==false,g=on?Math.max(0,Math.min(1,(grow-a.j*.1)/.4)):0,f=PINS&&a.j!==SEL?0:g;
    a.m.visible=f>0;a.ring.visible=g>0;a.m.geometry.setDrawRange(0,Math.floor(a.n*f/6)*6);a.ring.scale.setScalar(g>=1?1:.01);
    a.l.hide=!on;var op=on?(PINS?g:Math.max(0,(f-.75)/.25)):0;if(a.op!==op){a.op=op;a.l.d.style.opacity=op}});
  R.render(SC,CAM);place();
}
var PV=null;
/* פריסת התוויות: לכל תווית כמה מקומות אפשריים - מעל הנקודה בשלושה גבהים, מתחתיה בשלושה, וכל אחד גם מוזז
   הצידה (העמוד נשאר על הנקודה ונוגע בכרטיס). נבחר הראשון שלא חופף לכרטיס קודם ולא מכסה נקודה של תווית
   אחרת, ושנשאר בתוך המסך מעל שורת ההסתייגות. בלי מקום נקי - זה שהחפיפה בו הכי קטנה. במסגרת המפה בדף
   הנכס (טלפון) חמש תוויות מעל הנקודה בלבד כיסו זו את זו */
function place(){
  if(!PV)PV=new T.Vector3();
  var dots=[],all=[],pins=[],BOT=H-(INLINE?44:72),TOP=INLINE?50:(PANEL?58:4);/* במסגרת: הפינות העליונות שייכות לכפתורי הדף; במסך המלא: לשורת הקטגוריות */
  LABS.forEach(function(l){
    var v=PV.copy(l.v).project(CAM);l.vis=!l.hide&&v.z<1&&Math.abs(v.x)<1.05&&Math.abs(v.y)<1.05;
    l.d.style.display=l.vis?'':'none';if(!l.vis)return;
    l.x=(v.x+1)/2*W;l.y=(1-v.y)/2*H;
    /* סיכה: יושבת על הנקודה, בלי כרטיס שצריך למצוא לו מקום. היא עדיין מכשול לכרטיסים (all) */
    if(PINS&&l.poi&&l.j!==SEL){l.d.classList.remove('dn');l.px=l.x;l.py=l.y;pins.push(l)}else dots.push(l);
    all.push(l);
  });
  /* סיכות צמודות נדחפות זו מזו עד 26 פיקסלים בין מרכזים, ולא יותר מ-18 מהנקודה שלהן: שלוש סיכות ליד
     הנכס כיסו זו את זו. הסדר קבוע (לפי המקום ברשימה), ולכן אין קפיצות בסיבוב */
  for(var it=0;it<4;it++)for(var a=0;a<pins.length;a++)for(var b=a+1;b<pins.length;b++){
    var p=pins[a],q=pins[b],dx=q.px-p.px,dy=q.py-p.py,dd=Math.hypot(dx,dy);
    if(dd>=26)continue;if(dd<.01){dx=1;dy=0;dd=1}
    var mv=(26-dd)/2;dx*=mv/dd;dy*=mv/dd;p.px-=dx;p.py-=dy;q.px+=dx;q.py+=dy}
  pins.forEach(function(l){var ox=l.px-l.x,oy=l.py-l.y,o=Math.hypot(ox,oy);if(o>18){ox*=18/o;oy*=18/o}
    l.d.style.left=(l.x+ox)+'px';l.d.style.top=(l.y+oy)+'px'});
  function ov(a,b){var w=Math.min(a.r,b.r)-Math.max(a.l,b.l),h=Math.min(a.b,b.b)-Math.max(a.t,b.t);return w>0&&h>0?w*h:0}
  /* המועמדים של כל תווית */
  dots.forEach(function(l){
    var x=l.x,y=l.y,cw=l.w||(l.w=l.d.firstChild.offsetWidth)||140,ch=(l.h||(l.h=l.d.firstChild.offsetHeight)||40)+6;
    var sh=Math.max(0,cw/2-14),k=0;l.cand=[];
    [[0,34],[0,34+ch],[0,34+2*ch],[1,26],[1,26+ch],[1,26+2*ch]].forEach(function(st){
      [0,-sh,sh,-sh/2,sh/2].forEach(function(dx){
        var c=x+dx,r={l:c-cw/2,r:c+cw/2,t:st[0]?y+st[1]:y-st[1]-ch,b:st[0]?y+st[1]+ch:y-st[1]};
        /* סדר ההעדפה, ומחוץ למסך (או מתחת לכפתורים / להסתייגות) - כמעט אסור */
        var base=k*3+(Math.max(0,TOP-r.t)+Math.max(0,r.b-BOT)+Math.max(0,4-r.l)+Math.max(0,r.r-(W-4)))*400;
        all.forEach(function(o){if(o!==l)base+=ov(r,{l:o.x-9,r:o.x+9,t:o.y-9,b:o.y+9})*4});
        l.cand.push({r:r,dx:dx,dn:st[0],stem:st[1],k:k,base:base});k++;
      });
    });
  });
  /* בחירה חמדנית ואחריה שלושה סבבי שיפור: כל תווית בוחרת מחדש מול המקום הנוכחי של כל השאר. המקום
     הקודם (מהפריים הקודם) מקבל העדפה, כדי שהתוויות לא יקפצו בזמן סיבוב */
  function pick(l,others){
    var best=null;l.cand.forEach(function(c){
      var cost=c.base-(l.k===c.k?60:0);others.forEach(function(o){cost+=ov(c.r,o.sel.r)});
      if(!best||cost<best.cost)best={cost:cost,c:c};
    });l.sel=best.c;
  }
  dots.forEach(function(l,i){pick(l,dots.slice(0,i))});
  for(var pass=0;pass<3;pass++)dots.forEach(function(l){pick(l,dots.filter(function(o){return o!==l}))});
  dots.forEach(function(l){var c=l.sel;
    l.k=c.k;l.d.classList.toggle('dn',!!c.dn);
    l.d.querySelector('.stem').style.height=c.stem+'px';
    l.d.firstChild.style.transform=c.dx?'translateX('+Math.round(c.dx)+'px)':'';
    l.d.style.left=l.x+'px';l.d.style.top=l.y+'px';
  });
}
var lastT=0;
function loop(now){
  /* הפתיח לפי זמן ולא לפי פריימים: בטלפון איטי הוא נמשך אותן 3.5 שניות */
  if(introT<1&&lastT){introT=Math.min(1,introT+Math.min(100,now-lastT)/3500);need=true}
  lastT=now||0;
  if(need){need=false;frame()}
  requestAnimationFrame(loop);
}
function fit(){
  /* המרכז: באמצע בין הבניין לנקודות. המרחק: הקטן שבו כל הנקודות והבניין בתוך המסך */
  var pts=[[SITE.c[0],SITE.c[1]]].concat(STATE.pois.map(function(p){return toLocal(p.lng,p.lat)}));
  var xs=pts.map(function(p){return p[0]}),ys=pts.map(function(p){return p[1]});
  var cx=(Math.min.apply(0,xs)+Math.max.apply(0,xs))/2,cy=(Math.min.apply(0,ys)+Math.max.apply(0,ys))/2;
  /* נקודות קרובות: באמצע בין הבניין למרכזן. פרושות על יותר מק"מ: מרכז המלבן שכולל את הבניין,
     אחרת הצד הרחוק יוצא מהמסך */
  var span=Math.max(Math.max.apply(0,xs)-Math.min.apply(0,xs),Math.max.apply(0,ys)-Math.min.apply(0,ys));
  TGT.set(span>1000?cx:(cx+SITE.c[0])/2,10,-(span>1000?cy:(cy+SITE.c[1])/2));
  view.el=W<H?1.0:.85;introT=1;
  /* בטלפון לאורך המסך צר: אם הנקודות פרושות לרוחב (מזרח-מערב), סיבוב קטן אינו מספיק,
     ולכן מנסים סיבוב מלא, ובוחרים את הקרוב ביותר שבו הכול נכנס. סטייה מהכיוון שנבחר (הצד
     הרחוק מהכביש) עולה, כדי לא לסובב בלי צורך. בלי פתרון: הסיבוב שבו נכנסות הכי הרבה נקודות */
  var az0=view.az,best=null,most=null,P=new T.Vector3();
  /* השוליים בפיקסלים ולא רק בשבר מהמסך: התווית (כרטיס ועמוד, כ-130 פיקסלים) עולה מעל הנקודה, וכשהמסך
     נמוך (מסגרת המפה בדף הנכס) נקודה ב-0.62 הייתה משאירה את הכרטיס מחוץ למסך */
  var XL=Math.min(.8,1-180/W),YT=Math.min(.62,1-260/H),YB=Math.max(-.82,-1+120/H);
  /* סיכות: בלי כרטיס מעל כל נקודה השוליים קטנים, והמצלמה מתקרבת (הכפתורים של הדף למעלה, ההסתייגות למטה) */
  if(PINS){XL=Math.min(.9,1-48/W);YT=Math.min(.8,1-150/H);YB=Math.max(-.86,-1+110/H)}
  function inView(p){P.set(p[0],0,-p[1]).project(CAM);return Math.abs(P.x)<XL&&P.y>YB&&P.y<YT}
  /* וגם זווית נמוכה יותר: מבט משופע פורש יותר קרקע לעומק, כשהנקודות רחוקות זו מזו */
  var el0=view.el;
  [el0,el0-.2,el0-.35].forEach(function(el){view.el=el;
  for(var k=0;k<=31;k++){var off=(k%2?1:-1)*Math.ceil(k/2)*.2,az=az0+off;view.az=az;
    for(var d=420;d<=MAX_VIEW_D;d+=60){view.d=d;frameCam();var n=0;for(var i=0;i<pts.length;i++)if(inView(pts[i]))n++;
      var score=d*(1+Math.abs(off)*.25)*(1+(el0-el));
      /* בלי פתרון מלא: הכי הרבה נקודות, ובשוויון אותו ציון (בלי להסתובב אל הכביש בלי צורך) */
      if(!most||n>most.n||(n===most.n&&score<most.s))most={n:n,s:score,az:az,d:d,el:el};
      if(n===pts.length){if(!best||score<best.s)best={s:score,az:az,d:d,el:el};break}}}});
  if(!best)best=most;
  view.el=best.el;
  view.az=best.az;view.d=best.d;
  /* ערפל לפי המרחק, כדי שמבט רחוק לא ייבלע בו */
  SC.fog.near=view.d*1.25;SC.fog.far=view.d*2.6;
  /* והמישור הרחוק: הפתיח מתחיל ב-1.6 מהמרחק, ובמבט רחוק הוא היה חותך את כל הסצנה */
  CAM.far=Math.max(4000,view.d*2.8);CAM.updateProjectionMatrix();
}
function controls(el){
  var pts={},last=null,pinch=0;
  var tap=null;
  el.addEventListener('pointerdown',function(e){if(EDIT&&addMode)return;tap=[e.clientX,e.clientY];pts[e.pointerId]=[e.clientX,e.clientY];el.setPointerCapture(e.pointerId);introT=1});
  el.addEventListener('pointermove',function(e){if(!pts[e.pointerId])return;var p=pts[e.pointerId],ids=Object.keys(pts);
    if(ids.length===1){view.az+=(e.clientX-p[0])*.006;view.el=Math.max(.35,Math.min(1.4,view.el+(e.clientY-p[1])*.004))}
    pts[e.pointerId]=[e.clientX,e.clientY];
    if(ids.length===2){var a=pts[ids[0]],b=pts[ids[1]],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)view.d=Math.max(200,Math.min(MAX_VIEW_D,view.d*pinch/d));pinch=d}
    need=true});
  function up(e){delete pts[e.pointerId];pinch=0}
  /* הקשה על הרקע (בלי גרירה) מנקה את הבחירה */
  el.addEventListener('pointerup',function(e){if(tap&&SEL>=0&&Math.hypot(e.clientX-tap[0],e.clientY-tap[1])<8)setSel(-1);tap=null});
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  /* בתוך הדף הגלגלת גוללת את הדף, וזום רק עם Ctrl (גם צביטה במשטח מגע) */
  el.addEventListener('wheel',function(e){if(INLINE&&!e.ctrlKey)return;e.preventDefault();view.d=Math.max(200,Math.min(MAX_VIEW_D,view.d*(e.deltaY>0?1.1:.9)));introT=1;need=true},{passive:false});
  addEventListener('resize',resize);
}
/* גם כשהמגירה נפתחת או מתקפלת: הבמה משנה גובה בלי שהחלון השתנה */
function resize(){if(!R)return;var w=$('a3Stage').clientWidth,h=$('a3Stage').clientHeight;if(w===W&&h===H)return;
  W=w;H=h;R.setSize(W,H);CAM.aspect=W/H;CAM.fov=W<H?44:34;CAM.updateProjectionMatrix();need=true}

/* ---------------- עורך ---------------- */
var STATE={pois:[],published:false,eligible:false,auto:false},SUG=[],addMode=false;
/* השם מנורמל כמו ב-property_area_save, אחרת נקודה שנשמרה לא מזוהה כהצעה שממנה באה */
function key(p){return p.k+':'+String(p.n||'').replace(/[<>\u0000-\u001f]/g,'').replace(/[\u2013\u2014]/g,'-').trim()}
async function suggestions(A,city){
  var list=[];
  A.P.forEach(function(p){var k=osmCat(p);if(!k)return;var ll=toLngLat(p.p[0],p.p[1]),nm=String(p.n);
    if(p.c==='railway'&&nm.indexOf('רכבת')<0)nm='תחנת רכבת '+nm.replace(/\s*\(.*\)\s*$/,'');
    list.push({k:k,n:nm.slice(0,40),lat:ll[1],lng:ll[0],src:'osm',x:p.p[0],y:p.p[1],d:distSite(p.p[0],p.p[1])})});
  try{
    var moe=await moeNear(city);list=list.filter(function(o){return o.k!=='edu'||!moe.some(function(m){return Math.hypot(m.x-o.x,m.y-o.y)<150})}).concat(moe);
  }catch(e){console.warn('מאגר מוסדות החינוך לא נטען',e);$('a3MoeNote').hidden=false}
  /* אותו שם ואותה קטגוריה: הקרובה בלבד */
  var seen={};list.sort(function(a,b){return a.d-b.d});
  return list.filter(function(o){var k2=key(o);if(seen[k2]||o.d>SUGGEST_M)return false;seen[k2]=1;return true});
}
/* שם היישוב במאגר משרד החינוך אינו תמיד בכתיב שלנו ("קרית"/"קריית", מקף או רווח). מסנן
   של CKAN מקבל מערך, ולכן כל הווריאציות בבקשה אחת. בלי זה, יישוב בכתיב אחר לא מקבל הצעות */
function cityVariants(city){
  var c=String(city||'').trim(),out=[c];
  function add(v){if(out.indexOf(v)<0)out.push(v)}
  /* במאגר העיר רשומה רק כ"תל אביב - יפו", ובכתובות שלנו לרוב "תל אביב" */
  if(/^תל[ -]אביב$/.test(c))add('תל אביב - יפו');
  out.slice().forEach(function(v){add(v.replace(/קריית/g,'קרית'));add(v.replace(/קרית(?!ת)/g,'קריית'))});
  out.slice().forEach(function(v){var b=v.replace(/\s*-\s*/g,'-');add(b);add(b.replace(/-/g,' '));add(b.replace(/-/g,' - '));add(v.replace(/ /g,'-'))});
  out.slice().forEach(function(v){add(v.replace(/[״"]/g,'"').replace(/[׳']/g,"'"));add(v.replace(/[״"]/g,'״').replace(/[׳']/g,'׳'))});
  return out;
}
async function moeNear(city){
  /* ההמרה מ-ITM דרך govmap.js: הגדרה אחת של ITM_DEF באתר (ולא נטען שם GovMap עצמו) */
  if(!window.GovmapLookup)await loadScript('/assets/govmap.js');
  var u=MOE_URL+'?resource_id='+MOE_RESOURCE+'&limit=1500&fields=SHEM_MOSAD,TEUR_TAT_SUG_MISGERET,X,Y'
    +'&filters='+encodeURIComponent(JSON.stringify({ISV_SHEM_ISHUV:cityVariants(city),TEUR_STATUS:'פעיל'}));
  var res=await Promise.all([GovmapLookup.projReady(),fetch(u)]),proj4=res[0],r=res[1];
  if(!r.ok)throw new Error('moe');var j=await r.json();
  return ((j.result&&j.result.records)||[]).filter(function(x){return +x.X&&+x.Y&&/גן ילדים|בית ספר/.test(x.TEUR_TAT_SUG_MISGERET||'')})
    .map(function(x){var ll=GovmapLookup.itmToWgs84(proj4,+x.X,+x.Y),xy=toLocal(ll[0],ll[1]);
      return {k:'edu',n:String(x.SHEM_MOSAD||'').slice(0,40),lat:ll[1],lng:ll[0],src:'moe',x:xy[0],y:xy[1],d:distSite(xy[0],xy[1])}})
    .filter(function(o){return o.n&&o.d<SUGGEST_M});
}
function renderEditor(){
  var chosen={};STATE.pois.forEach(function(p){chosen[key(p)]=1});
  var all=STATE.pois.filter(function(p){return !SUG.some(function(s){return key(s)===key(p)})}).map(function(p){var xy=toLocal(p.lng,p.lat);return Object.assign({d:distSite(xy[0],xy[1])},p)}).concat(SUG);
  var box=$('a3List');box.replaceChildren();
  Object.keys(CATS).forEach(function(k){
    var rows=all.filter(function(o){return o.k===k});if(!rows.length)return;
    var h=document.createElement('h3');h.textContent=CATS[k].i+' '+CATS[k].n;box.appendChild(h);
    rows.slice(0,k==='edu'?14:8).forEach(function(o){
      var lab=document.createElement('label');lab.className='a3-row';
      var cb=document.createElement('input');cb.type='checkbox';cb.checked=!!chosen[key(o)];
      cb.addEventListener('change',function(){
        if(cb.checked){if(STATE.pois.length>=MAX_POIS){cb.checked=false;say('עד '+MAX_POIS+' נקודות. הסירו נקודה כדי להוסיף אחרת.');return}
          STATE.pois.push({k:o.k,n:o.n,lat:o.lat,lng:o.lng,src:o.src})}
        else STATE.pois=STATE.pois.filter(function(p){return key(p)!==key(o)});
        changed();});
      var t=document.createElement('span');t.innerHTML=esc(o.n)+' <small>'+walkMin(o.d)+' דק\' · '+(o.src==='moe'?'משרד החינוך':o.src==='osm'?'מפה':'נוספה ידנית')+'</small>';
      lab.append(cb,t);box.appendChild(lab);
    });
  });
  $('a3Count').textContent=STATE.pois.length+' / '+MAX_POIS;
  $('a3Status').textContent=(STATE.published?'מוצג בדף הנכס':'טיוטה - לא מוצג בדף הנכס')+(STATE.auto?' · הנקודות נבחרו אוטומטית, אפשר לשנות':'');
  $('a3Publish').textContent=STATE.published?'עדכון בדף הנכס':'פרסום בדף הנכס';
  $('a3Unpublish').hidden=!STATE.published;
  $('a3Elig').hidden=STATE.eligible;$('a3Publish').disabled=!STATE.eligible;
}
var isDirty=false;
function distSite(x,y){return Math.hypot(x-SITE.c[0],y-SITE.c[1])}
// כל שינוי ברשימה: מסמן שיש מה לשמור, ומצייר מחדש את העורך ואת הקשתות
function changed(){isDirty=true;renderEditor();drawPois(STATE.pois)}
function say(m){var el=$('a3Say');el.textContent=m;el.hidden=!m}
async function save(pub){
  say('');var btns=document.querySelectorAll('.a3-actions button');btns.forEach(function(b){b.disabled=true});
  try{
    var r=await sb.rpc('property_area_save',{p_property_id:PID,p_pois:STATE.pois.map(function(p){return {k:p.k,n:p.n,lat:p.lat,lng:p.lng,src:p.src}}),p_published:pub});
    if(r.error)throw r.error;
    STATE.published=!!r.data.published;STATE.pois=r.data.pois||[];STATE.auto=!!r.data.auto;isDirty=false;
    say(pub?'נשמר ומוצג בדף הנכס.':'נשמר.');
  }catch(e){
    say(heText(e));
  }finally{btns.forEach(function(b){b.disabled=false});renderEditor();drawPois(STATE.pois)}
}
function setAdd(on){addMode=on;$('a3AddBtn').classList.toggle('on',on);$('a3AddHint').hidden=!on;document.body.classList.toggle('a3-adding',on)}
function initEditor(A,city){
  $('a3Edit').hidden=false;
  $('a3Publish').addEventListener('click',function(){save(true)});
  $('a3Draft').addEventListener('click',function(){save(false)});
  $('a3Unpublish').addEventListener('click',function(){save(false)});
  $('a3AddBtn').addEventListener('click',function(){setAdd(!addMode)});
  $('a3AddCat').replaceChildren.apply($('a3AddCat'),Object.keys(CATS).map(function(k){var o=document.createElement('option');o.value=k;o.textContent=CATS[k].i+' '+CATS[k].n;return o}));
  R.domElement.addEventListener('click',function(e){
    if(!addMode)return;
    var rc=R.domElement.getBoundingClientRect(),ray=new T.Raycaster(),v=new T.Vector2((e.clientX-rc.left)/W*2-1,-((e.clientY-rc.top)/H)*2+1);ray.setFromCamera(v,CAM);
    var hit=new T.Vector3();if(!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),hit))return;
    var x=hit.x,y=-hit.z;if(Math.hypot(x,y)>MAX_DIST){say('הנקודה רחוקה מדי מהנכס.');return}
    var name=($('a3AddName').value||'').trim().slice(0,40);if(!name){say('כתבו שם לנקודה, ואז לחצו על המקום במפה.');$('a3AddName').focus();return}
    if(STATE.pois.length>=MAX_POIS){say('עד '+MAX_POIS+' נקודות.');return}
    var ll=toLngLat(x,y);STATE.pois.push({k:$('a3AddCat').value,n:name,lat:ll[1],lng:ll[0],src:'manual'});
    $('a3AddName').value='';setAdd(false);
    changed();say('הנקודה נוספה. שמרו כדי שתישאר.');
  });
  addEventListener('beforeunload',function(e){if(isDirty){e.preventDefault();e.returnValue=''}});
  renderEditor();
  suggestions(A,city).then(function(s){SUG=s;$('a3SugLoad').hidden=true;renderEditor()},function(e){console.warn(e);$('a3SugLoad').hidden=true;say('לא הצלחנו להציע נקודות. אפשר להוסיף נקודה ידנית מהמפה.')});
}

/* ---------------- כניסה ---------------- */
async function main(){
  if(EMBED)document.body.classList.add('a3-embed');
  if(PINS)document.body.classList.add('a3-pins');
  if(INLINE){document.body.classList.add('a3-inline');
    /* במסגרת אין מקום לשורת הרמז מעל ההסתייגות: הוא מוצג כמה שניות ונעלם, והתוויות יכולות לרדת לשם */
    var hint=document.querySelector('.a3-hint');hint.textContent=matchMedia('(pointer:coarse)').matches?'גררו הצידה לסיבוב':'גררו לסיבוב · Ctrl וגלגלת לזום';
    setTimeout(function(){hint.hidden=true},5000)}
  if(!sb)return fail('הדף לא נטען. רעננו את הדף.');
  if(!/^[0-9a-f-]{36}$/i.test(PID))return fail('הקישור אינו נכון.');
  var threeP=loadThree();threeP.catch(function(){});
  var r=await sb.rpc('property_area_get',{p_property_id:PID});
  if(r.error)return fail(heText(r.error));
  var d=r.data;
  if(!d||d.lat==null)return fail(EDIT?'אין הרשאה לערוך את הנכס הזה, או שאין לו מיקום. התחברו ל-CRM עם החשבון של הנכס ופתחו שוב מכרטיס הנכס.':'ההדמיה אינה זמינה לנכס הזה.');
  if(EDIT&&!d.can_edit)return fail('אין הרשאה לערוך את הנכס הזה.');
  LAT=+d.lat;LNG=+d.lng;MLNG=111320*Math.cos(LAT*Math.PI/180);
  STATE={pois:d.pois||[],published:!!d.published,eligible:!!d.eligible,auto:!!d.auto};
  /* הלוח תופס מקום עוד לפני שהבמה נמדדת, כדי שהמצלמה תתמקם לפי הגודל הסופי */
  if(PANEL&&STATE.pois.length){document.body.classList.add('a3-haspanel');$('a3Panel').hidden=false}
  var A;
  try{A=await fetchArea();await threeP}catch(e){console.warn(e);return fail('ההדמיה לא נטענה. בדקו את החיבור לרשת ורעננו.')}
  T=window.THREE;
  /* הבניין של הנכס: זה שהנקודה בתוכו, אחרת הקרוב עד 40 מ' */
  var site=null,bd=1e9;A.B.forEach(function(b){var dd=inPoly(b.r,0,0)?0:Math.hypot(b.c[0],b.c[1]);if(dd<bd){bd=dd;site=b}});
  if(!site||bd>40){site={r:[[-8,-8],[8,-8],[8,8],[-8,8],[-8,-8]],c:[0,0],a:256,h:0};A.B.push(site)}
  /* בלי מספר קומות: ההערכה לפי שטח (בית פרטי אינו מגדל של 27 מ') */
  site.hh=+d.floors>0?Math.max(heightOf(site,0),d.floors*3.1):heightOf(site,0);
  SITE=site;
  if(EDIT)document.body.classList.add('a3-editing');
  buildScene(A,site);
  addLabel('<div class="card">'+esc(d.label||'הנכס')+(d.city?'<small>'+esc(d.city)+'</small>':'')+'</div>',site.c[0],site.c[1],site.hh+2,'site');
  fit();
  introT=Q.get('t')!=null?+Q.get('t'):(matchMedia('(prefers-reduced-motion: reduce)').matches?1:0);
  drawPois(STATE.pois);
  controls(R.domElement);
  if(PANEL){
    $('a3Rows').addEventListener('click',function(e){var b=e.target.closest('.a3-prow');if(b)setSel(+b.dataset.j===SEL?-1:+b.dataset.j)});
    $('a3PanelToggle').addEventListener('click',function(){if(!matchMedia('(max-width:760px)').matches)return;/* במחשב הלוח בצד ואינו מתקפל */var min=document.body.classList.toggle('a3-panel-min');this.setAttribute('aria-expanded',String(!min));resize()});
  }
  $('a3Load').hidden=true;$('a3Credit').innerHTML='© OpenStreetMap contributors'+(STATE.pois.some(function(p){return p.src==='moe'})||EDIT?' · מוסדות חינוך: משרד החינוך':'');
  if(EDIT)initEditor(A,d.city||'');
  requestAnimationFrame(loop);window.a3Ready=true;tellParent({a3:'ready'});
  if(INLINE)addEventListener('message',function(e){var m=e.data;
    if(e.origin===location.origin&&m&&m.a3==='sel'&&Number.isInteger(m.i)&&m.i>=-1&&m.i<STATE.pois.length)setSel(m.i,true)});
}
/* סגירה: בתוך דף הנכס (iframe) ההורה סוגר. בדף עצמאי - חזרה, ואם אין לאן (לשונית חדשה מה-CRM) הכפתור לא מוצג */
if(INLINE)$('a3Close').hidden=true;
else if(EMBED&&parent!==window){$('a3Close').addEventListener('click',function(){parent.postMessage('a3-close',location.origin)});
  addEventListener('keydown',function(e){if(e.key==='Escape')parent.postMessage('a3-close',location.origin)})}
/* לשונית חדשה מה-CRM, או חלון של האפליקציה המותקנת: אין לאן לחזור ואין כפתור סגירה של הדפדפן.
   מנסים לסגור את הלשונית, ואם הדפדפן מסרב (לשונית שלא נפתחה בסקריפט) עוברים לנכס ב-CRM או לדף הנכס.
   שינויים שלא נשמרו בעורך עוצרים ב-beforeunload כמו בכל יציאה אחרת. */
else $('a3Close').addEventListener('click',function(){
  if(history.length>1)return history.back();
  window.close();
  /* עם שינויים שלא נשמרו הדפדפן כבר שאל, ומי שבחר/ה להישאר נשאר/ת: בלי שאלה שנייה */
  if(!isDirty)setTimeout(function(){location.href=EDIT?'/crm?goto=accProperties&property='+encodeURIComponent(PID):'/property?id='+encodeURIComponent(PID)},200);
});
main().catch(function(e){console.error(e);fail('ההדמיה לא נטענה. רעננו את הדף.')});
window.a3SetT=function(t){introT=+t;need=true;frame()};
})();
