/* ============================================================================
   plan3d.js - הסיור התלת-ממדי מתוכנית דירה (docs/plan-3d-tour.md, הסקיל plan-3d-tour)

   מנוע אחד לצופה ולעורך. הדף (tour3d.html, assets/tour3d.js) טוען את Three.js, קורא את
   הדגם מהמסד וקורא ל-Plan3D.start({model, settings, views, lights, editable, planUrl, onSave}).
   המנוע אינו מדבר עם המסד: כל שמירה עוברת ב-onSave, ולצופה (editable=false) אין שמירה כלל.

   המודל בקואורדינטות של תמונת התוכנית (פיקסלים), וקנה המידה ב-settings.scale (ס"מ לפיקסל).
   המבנה נקבע ב-supabase/functions/_shared/plan-model.ts (PlanModel): שדה חדש נכנס שם,
   ב-mirrorModel וכאן באותו PR.

   שלושה דברים שאסור לשבור (כולם כשלים שקטים, ראו הסקיל):
     * הקירות והרצפה תמיד בגוונים שונים (ensureContrast).
     * מקשי ההליכה לפי e.code, לא e.key: במקלדת בעברית W אינו "w".
     * כפתור חדש על הבמה נכנס לשורת הכלים (.hud.tl) שנגללת בנייד, לא לפינה משלו.
   ============================================================================ */
window.Plan3D={start:function(OPTS){
'use strict';
var T=THREE;
var $=function(id){return document.getElementById(id)};
var rad=function(d){return d*Math.PI/180}, deg=function(r){return r*180/Math.PI};
var clamp=function(v,a,b){return Math.max(a,Math.min(b,v))};
var MODEL=OPTS.model;
['rooms','solids','walls','labels','lamps','furniture'].forEach(function(k){if(!Array.isArray(MODEL[k]))MODEL[k]=[]});
var PLAN_IMG=OPTS.planUrl||'';
var EDIT=!!OPTS.editable;
var SETTINGS=Object.assign({},OPTS.settings||{});
/* גבולות הדירה בפיקסלים של התוכנית: כל מה שהיה מספר קבוע של דירת הדוגמה נגזר מכאן */
var BOUNDS=(function(){var x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  MODEL.rooms.forEach(function(r){r.r.forEach(function(q){x1=Math.min(x1,q[0]);y1=Math.min(y1,q[1]);x2=Math.max(x2,q[2]);y2=Math.max(y2,q[3])})});
  if(x1>x2){x1=0;y1=0;x2=MODEL.imgW||1000;y2=MODEL.imgH||800}
  return {x1:x1,y1:y1,x2:x2,y2:y2}})();

/* ================= קטלוג ריהוט (ס"מ) ================= */
var CAT={
  bed2:{n:'מיטה זוגית',w:160,d:200},bed1:{n:'מיטה יחיד',w:90,d:200},sofa:{n:'ספה',w:220,d:95},arm:{n:'כורסה',w:85,d:85},
  coffee:{n:'שולחן סלון',w:100,d:60},coffeeR:{n:'שולחן עגול',w:90,d:90},table:{n:'שולחן אוכל',w:240,d:100},chair:{n:'כיסא',w:44,d:44},
  wardrobe:{n:'ארון',w:200,d:60},desk:{n:'שולחן כתיבה',w:140,d:60},tv:{n:'מזנון טלוויזיה',w:200,d:40},island:{n:'אי מטבח',w:270,d:90},
  kitchen:{n:'יחידת מטבח',w:300,d:65},rug:{n:'שטיח',w:250,d:170,noBlob:1},plant:{n:'עציץ',w:50,d:50},lamp:{n:'מנורה עומדת',w:40,d:40},
  tub:{n:'אמבטיה',w:170,d:75},toilet:{n:'אסלה',w:40,d:60},sink:{n:'כיור וארון',w:60,d:48},shower:{n:'מקלחון',w:100,d:90},
  osofa:{n:'ספת חוץ',w:220,d:90},otable:{n:'שולחן חוץ',w:220,d:90},ochair:{n:'כיסא חוץ',w:48,d:48},
  personM:{n:'דמות: גבר (178 ס"מ)',w:56,d:30},personF:{n:'דמות: אישה (165 ס"מ)',w:50,d:28},child:{n:'דמות: ילד (125 ס"מ)',w:40,d:24},lounger:{n:'מיטת שיזוף',w:70,d:190},umbrella:{n:'שמשייה',w:260,d:260,noBlob:1},planter:{n:'אדנית',w:90,d:40},pool:{n:'בריכת שחייה',w:310,d:555,noBlob:1}
};

/* ================= סגנונות ================= */
/* fl: [טקסטורה, צבע, גודל אריח]. הגוונים נבחרו כך שהקיר בהיר/כהה מהרצפה בלפחות 0.15 בבהירות */
var STYLES={
  base:{label:'בסיס',sub:'דגם לבן, בלי צבעים וטקסטורות',flat:1,wall:'#f1efea',
    fl:{tile:['flat','#c4c0b8'],wood:['flat','#c4c0b8'],wet:['flat','#c4c0b8'],deck:['flat','#b8b3a8']},
    f:{fabric:'#d6d3cc',wood:'#d0cdc6',dark:'#bdbab3',accent:'#d6d3cc',case:'#dedbd4',top:'#e6e3dc',rug:'#d0cdc6',green:'#cdcac3',white:'#e6e3dc'},lamp:0xfff0d8,sw:['#f1efea','#cfcbc3','#d0cdc6']},
  modern_clean:{label:'מודרני נקי',sub:'לבן, אפור בהיר ואלון טבעי',wall:'#f0f0ee',
    fl:{tile:['tile','#aeb2b4',60],wood:['plank','#a87c4f'],wet:['tile','#8c969b',30],deck:['plank','#7d684d']},
    f:{fabric:'#a9adb2',wood:'#c2a06f',dark:'#2f3237',accent:'#4b5560',case:'#f2f2f0',top:'#f7f7f5',rug:'#8e939a',green:'#5d8a58',white:'#f3f3f1'},lamp:0xfff0d8,sw:['#f0f0ee','#aeb2b4','#a87c4f']},
  mediterranean_white:{label:'ים תיכוני לבן',sub:'לבן, אבן בהירה ותכלת ים',wall:'#fcfbf7',
    fl:{tile:['stone','#d3c9b4'],wood:['plank','#c9b088'],wet:['tile','#9fbdcd',20],deck:['plank','#a77f4f']},
    f:{fabric:'#cdc3ae',wood:'#c9a877',dark:'#3b3a38',accent:'#3f84ad',case:'#f8f6f0',top:'#f4f1ea',rug:'#e6dcc8',green:'#4f8a4b',white:'#fbfaf6'},lamp:0xfff1d9,sw:['#fcfbf7','#d3c9b4','#3f84ad']},
  warm_scandi:{label:'סקנדינבי חם',sub:'עץ בהיר, טקסטיל חם וחרדל',wall:'#f5efe5',
    fl:{tile:['plank','#c9a06a'],wood:['plank','#c9a06a'],wet:['tile','#c4bdae',30],deck:['plank','#9c774b']},
    f:{fabric:'#cdb99d',wood:'#dcb887',dark:'#3a352f',accent:'#c98a3c',case:'#efe3cf',top:'#e8d9bf',rug:'#e9dfce',green:'#6b8f5b',white:'#f6f1e8'},lamp:0xffe6c0,sw:['#f5efe5','#c9a06a','#c98a3c']},
  modern_luxury:{label:'יוקרתי',sub:'שיש, אגוז, קטיפה ופליז',wall:'#f2efe9',
    fl:{tile:['marble','#ebe7df'],wood:['plank','#5b3d2a'],wet:['marble','#34373b'],deck:['plank','#6b5a49']},
    f:{fabric:'#2d3441',wood:'#5b3d2a',dark:'#1d1f23',accent:'#b8924a',case:'#3a3a3c',top:'#ebe7df',rug:'#8d867a',green:'#44703f',white:'#eeebe5'},lamp:0xffd9a0,sw:['#f2efe9','#2d3441','#b8924a']}
};
var STYLE_KEYS=['base','modern_clean','mediterranean_white','warm_scandi','modern_luxury'];

var CITIES={
  'עפולה':[32.6078,35.2897],'תל אביב':[32.0853,34.7818],'ירושלים':[31.7683,35.2137],'חיפה':[32.794,34.9896],'באר שבע':[31.253,34.7915],
  'נתניה':[32.3215,34.8532],'חדרה':[32.434,34.9196],'אשדוד':[31.8044,34.6553],'ראשון לציון':[31.973,34.7925],'פתח תקווה':[32.0841,34.8878],
  'רמת גן':[32.0684,34.8248],'מודיעין':[31.8969,35.0104],'טבריה':[32.7922,35.5312],'נצרת':[32.6996,35.3035],'קריית אתא':[32.8091,35.1055],'אילת':[29.5577,34.9519]
};

/* ================= מצב ================= */
function todayStr(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
var S={scale:1.56,ceil:270,wExt:22,wInt:10,sill:90,winH:130,doorH:210,
  north:0,city:'עפולה',date:todayStr(),time:11,lamps:'auto',style:'modern_clean',
  mat:null,fpGoal:null,mode:'drone',cut:false,plan:false,labels:true,edit:false,
  drone:{az:0.25,pol:0.85,rad:2700,tx:0,tz:0},fp:{x:0,z:0,yaw:0,pitch:0}};
var FURN=[];var VIEWS=[];var LIGHTS=[];var selId=null;var uid=1;

/* סוג ריהוט שאינו בקטלוג נזרק: המודל נערך מהדפדפן ונקרא מהמסד, ושורה כזו הפילה את בניית הרשימה */
function resetFurn(){FURN=MODEL.furniture.filter(function(a){return Array.isArray(a)&&Object.prototype.hasOwnProperty.call(CAT,a[0])}).map(function(a){return {id:'f'+(uid++),t:a[0],x:a[1],y:a[2],rot:a[3]||0,w:a[4]||0,d:a[5]||0}})}
function center(){return {x:(BOUNDS.x1+BOUNDS.x2)/2*S.scale,z:(BOUNDS.y1+BOUNDS.y2)/2*S.scale}}
function span(){return Math.max(BOUNDS.x2-BOUNDS.x1,BOUNDS.y2-BOUNDS.y1)*S.scale}
/* נקודת מבט ראשון בחדר: מרכז החדר, עם הפנים למרכז הדירה */
function roomSpot(r){var c=center(),q=r.r[0],x=(q[0]+q[2])/2*S.scale,z=(q[1]+q[3])/2*S.scale;
  return {x:x,z:z,yaw:Math.atan2(c.x-x,-(c.z-z)),pitch:-0.05}}
/* נקודת הפתיחה של מבט ראשון: פתח הבית, עם הפנים פנימה.
   מחפשים את חלל הכניסה (לפי המזהה או לפי תווית "כניסה"/"מבואה"), ואת הפתח שבגבולו:
   דלת בקיר חיצוני היא דלת הכניסה, ועומדים בה. פתח פנימי הוא המעבר לדירה, ועומדים מולו בקצה הרחוק */
function startFp(){
  var s=S.scale,IN=60,rooms=MODEL.rooms,r=null,i;
  /* נקודת פתיחה שנקבעה ידנית (settings.start: x ו-y בפיקסלים של התוכנית, yaw במעלות כמו הצפון): גוברת על החיפוש.
     בלי זה הפתיחה היא ניצב לקיר הדלת, וזה לא תמיד מה שרוצים להראות ראשון (למשל המטבח) */
  var st=SETTINGS.start;
  if(st&&isFinite(+st.x)&&isFinite(+st.y)&&isFinite(+st.yaw))return {x:+st.x*s,z:+st.y*s,yaw:+st.yaw*Math.PI/180,pitch:isFinite(+st.pitch)?+st.pitch*Math.PI/180:-0.04};
  /* קודם כול: תווית "כניסה" והדלת הקרובה אליה. התווית יושבת בצד של הדירה, ולכן היא גם אומרת לאיזה צד מסתכלים */
  /* האחרונה: תווית דלת הכניסה נכתבת אחרי תווית של חדר ששמו "כניסה". דלת בקיר חיצוני קודמת לדלת פנימית קרובה יותר */
  var labs=MODEL.labels.filter(function(l){return /כניסה/.test(l[0])}),lab=labs[labs.length-1];
  if(lab){var bd=170,dr=null;
    MODEL.walls.forEach(function(w){(w.o||[]).forEach(function(o){if(o[0]!=='d')return;var hz=w.h!==undefined,c=hz?w.h:w.v,mid=(o[1]+o[2])/2;
      var d=hz?Math.hypot(mid-lab[1],c-lab[2]):Math.hypot(c-lab[1],mid-lab[2]);if(d>=170)return;var ex=w.t==='ext';
      if(!dr||(ex&&!dr.ex)||(ex===dr.ex&&d<bd)){bd=d;dr={hz:hz,c:c,mid:mid,ex:ex}}})});
    if(dr){var sg=(dr.hz?lab[2]-dr.c:lab[1]-dr.c)>=0?1:-1,ddx=dr.hz?0:sg,ddz=dr.hz?sg:0;
      return {x:(dr.hz?dr.mid:dr.c)*s+ddx*IN,z:(dr.hz?dr.c:dr.mid)*s+ddz*IN,yaw:Math.atan2(ddx,-ddz),pitch:-0.04}}}
  var has=function(q,x,y){return x>=q[0]&&x<=q[2]&&y>=q[1]&&y<=q[3]};
  /* "כניסה" קודמת ל"מבואה": מבואה היא לפעמים המעבר לחדר ההורים, ולא פתח הבית */
  [/כניסה/,/מבואה/].forEach(function(re,n){
    for(i=0;i<rooms.length&&!r;i++)if((!n&&/^(entry|entrance|foyer)/.test(rooms[i].id))||re.test(rooms[i].name||''))r=rooms[i];
    if(!r)MODEL.labels.forEach(function(l){if(r||!re.test(l[0]))return;
      r=rooms.filter(function(x){return has(x.r[0],l[1],l[2])})[0]||null})});
  if(!r){var pick=function(p){return rooms.filter(function(x){return x.id.indexOf(p)===0})[0]};
    r=pick('living')||rooms.filter(function(x){return !x.nc})[0]||rooms[0];
    return r?roomSpot(r):{x:center().x,z:center().z,yaw:0,pitch:-0.05}}
  var q=r.r[0],best=null;
  MODEL.walls.forEach(function(w){(w.o||[]).forEach(function(o){
    if(o[0]!=='d')return;var mid=(o[1]+o[2])/2,horiz=w.h!==undefined,c=horiz?w.h:w.v,side=null;
    if(horiz&&mid>q[0]-4&&mid<q[2]+4){if(Math.abs(c-q[1])<10)side='top';else if(Math.abs(c-q[3])<10)side='bottom'}
    if(!horiz&&mid>q[1]-4&&mid<q[3]+4){if(Math.abs(c-q[0])<10)side='left';else if(Math.abs(c-q[2])<10)side='right'}
    if(side&&(!best||(w.t==='ext'&&!best.ext)))best={side:side,mid:mid,ext:w.t==='ext'}})});
  if(!best)return roomSpot(r);
  /* dir: לאן מסתכלים. מדלת חיצונית פנימה לחדר; מול פתח פנימי, אליו */
  var D={top:[0,-1],bottom:[0,1],left:[-1,0],right:[1,0]}[best.side],dx=best.ext?-D[0]:D[0],dz=best.ext?-D[1]:D[1];
  var x=(D[0]?(dx>0?q[0]:q[2]):clamp(best.mid,q[0],q[2]))*s,z=(D[1]?(dz>0?q[1]:q[3]):clamp(best.mid,q[1],q[3]))*s;
  return {x:x+dx*IN,z:z+dz*IN,yaw:Math.atan2(dx,-dz),pitch:-0.04};
}
function defaultViews(){var c=center(),R=span(),seen={},out=[
  {n:'מבט על',mode:'drone',drone:{az:0,pol:0.06,rad:R*1.65,tx:c.x,tz:c.z}},
  {n:'מבט אלכסוני',mode:'drone',drone:{az:0.45,pol:0.85,rad:R*1.55,tx:c.x,tz:c.z}}];
  MODEL.rooms.forEach(function(r){var q=r.r[0];
    if(r.svc||Math.min(q[2]-q[0],q[3]-q[1])*S.scale<150)return;
    seen[r.name]=(seen[r.name]||0)+1;
    out.push({n:r.name+(seen[r.name]>1?' '+seen[r.name]:''),mode:'fp',fp:roomSpot(r)})});
  return out}
function defaultLights(){return [
  {n:'בוקר',t:8,lamps:'off'},{n:'צהריים',t:12.5,lamps:'off'},{n:'אחר הצהריים',t:16,lamps:'off'},
  {n:'שקיעה',t:'sunset',lamps:'auto'},{n:'ערב',t:'dusk',lamps:'on'}
]}

/* ================= שמש (NOAA) ================= */
function tzOffMin(ms){
  var f=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jerusalem',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  var p={};f.formatToParts(new Date(ms)).forEach(function(x){p[x.type]=x.value});
  var asUtc=Date.UTC(+p.year,+p.month-1,+p.day,(+p.hour)%24,+p.minute,+p.second);
  return Math.round((asUtc-ms)/60000);
}
function sunPos(lat,lng,ds,h){
  var a=ds.split('-').map(Number);
  var local=Date.UTC(a[0],a[1]-1,a[2])+h*3600000;
  var off=tzOffMin(local-2*3600000);
  var ms=local-off*60000;
  var jd=ms/86400000+2440587.5, t=(jd-2451545)/36525;
  var L0=(280.46646+t*(36000.76983+t*0.0003032))%360;
  var M=357.52911+t*(35999.05029-0.0001537*t);
  var e=0.016708634-t*(0.000042037+0.0000001267*t);
  var Mr=rad(M);
  var C=Math.sin(Mr)*(1.914602-t*(0.004817+0.000014*t))+Math.sin(2*Mr)*(0.019993-0.000101*t)+Math.sin(3*Mr)*0.000289;
  var om=125.04-1934.136*t;
  var lam=L0+C-0.00569-0.00478*Math.sin(rad(om));
  var eps0=23+(26+(21.448-t*(46.815+t*(0.00059-t*0.001813)))/60)/60;
  var eps=eps0+0.00256*Math.cos(rad(om));
  var decl=Math.asin(Math.sin(rad(eps))*Math.sin(rad(lam)));
  var yy=Math.pow(Math.tan(rad(eps)/2),2), L0r=rad(L0);
  var eq=4*deg(yy*Math.sin(2*L0r)-2*e*Math.sin(Mr)+4*e*yy*Math.sin(Mr)*Math.cos(2*L0r)-0.5*yy*yy*Math.sin(4*L0r)-1.25*e*e*Math.sin(2*Mr));
  var utcMin=((ms/60000)%1440+1440)%1440;
  var tst=((utcMin+eq+4*lng)%1440+1440)%1440;
  var ha=tst/4-180, lr=rad(lat);
  var cz=clamp(Math.sin(lr)*Math.sin(decl)+Math.cos(lr)*Math.cos(decl)*Math.cos(rad(ha)),-1,1);
  var zen=Math.acos(cz), sz=Math.sin(zen);
  var az=0;
  if(sz>1e-6){var ca=clamp((Math.sin(lr)*cz-Math.sin(decl))/(Math.cos(lr)*sz),-1,1);az=deg(Math.acos(ca));az=ha>0?(az+180)%360:(540-az)%360}
  return {el:90-deg(zen),az:az};
}
var dayCache={};
function sunDay(lat,lng,ds){
  var k=lat+'|'+lng+'|'+ds;if(dayCache[k])return dayCache[k];
  var rise=null,set=null,prev=null;
  for(var h=0;h<=24;h+=0.05){var e=sunPos(lat,lng,ds,h).el;
    if(prev!==null){if(prev<-0.833&&e>=-0.833&&rise===null)rise=h;if(prev>=-0.833&&e<-0.833)set=h}
    prev=e}
  return dayCache[k]={rise:rise,set:set};
}
function fmtH(h){if(h==null)return '-';var m=Math.round(h*60);var hh=Math.floor(m/60)%24,mm=m%60;return String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0')}
var DIRS=['צפון','צפון-מזרח','מזרח','דרום-מזרח','דרום','דרום-מערב','מערב','צפון-מערב'];
function dirName(az){return DIRS[Math.round(az/45)%8]}

/* ================= סצנה ================= */
var canvas=$('c'),stage=$('stage');
var renderer=new T.WebGLRenderer({canvas:canvas,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
var COARSE=matchMedia('(pointer:coarse)').matches;
renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
/* מפת הצל (2048 בטלפון) מצוירת רק כשמשהו שמטיל צל השתנה, לא בכל פריים: זה רוב העבודה של
   הכרטיס הגרפי כשעומדים במקום. מי שמזיז מטיל צל או את השמש קורא ל-shadowDirty() */
renderer.shadowMap.autoUpdate=false;
function shadowDirty(){renderer.shadowMap.needsUpdate=true}
function lin(c){return new T.Color(c).convertSRGBToLinear()}
renderer.localClippingEnabled=true;
var scene=new T.Scene();scene.background=new T.Color('#cfe3ee');
var camera=new T.PerspectiveCamera(45,1,5,12000);camera.rotation.order='YXZ';
var hemi=new T.HemisphereLight(0xdfeeff,0xcfcabd,0.6);scene.add(hemi);
var amb=new T.AmbientLight(0xffffff,0.3);scene.add(amb);
var sun=new T.DirectionalLight(0xfff4e0,0.9);sun.castShadow=true;
sun.shadow.mapSize.set(COARSE?2048:4096,COARSE?2048:4096);sun.shadow.bias=-0.0006;sun.shadow.normalBias=1.2;
var sc=sun.shadow.camera;sc.left=-1700;sc.right=1700;sc.top=1700;sc.bottom=-1700;sc.near=50;sc.far=9000;
scene.add(sun);scene.add(sun.target);
var ground=new T.Mesh(new T.PlaneGeometry(40000,40000),new T.MeshStandardMaterial({color:lin(0xb9c3bf),roughness:1}));
ground.rotation.x=-Math.PI/2;ground.position.y=-2;ground.receiveShadow=true;scene.add(ground);
/* סביבה: כיפת שמיים פרוצדורלית שנצרבת ל-PMREM. שלוש גרסאות (יום, דמדומים, לילה), כדי שהשתקפויות בזכוכית וברצפה יתאימו לשעה */
var ENV={},ENV_ROOM={};
/* צריבת סביבה מקנבס 256x128 שצויר ב-paint, למטמון לפי מפתח */
function bakeEnv(cache,key,paint){
  if(cache[key])return cache[key];
  var cv=document.createElement('canvas');cv.width=256;cv.height=128;paint(cv.getContext('2d'));
  var tx=new T.CanvasTexture(cv);tx.encoding=T.sRGBEncoding;tx.mapping=T.EquirectangularReflectionMapping;
  var pm=new T.PMREMGenerator(renderer),rt=pm.fromEquirectangular(tx);cache[key]=rt.texture;pm.dispose();tx.dispose();return cache[key];
}
function envFor(kind){
  var cols={day:['#7fb0d8','#dbe9f2','#8d8a80'],dusk:['#3f4f7a','#f0b37a','#3a3430'],night:['#05080f','#10192b','#0a0b0d']}[kind];
  return bakeEnv(ENV,kind,function(g){var gr=g.createLinearGradient(0,0,0,128);
    gr.addColorStop(0,cols[0]);gr.addColorStop(.5,cols[1]);gr.addColorStop(.52,cols[2]);gr.addColorStop(1,cols[2]);g.fillStyle=gr;g.fillRect(0,0,256,128)});
}
/* סביבה למראה: חדר (תקרה, קירות, רצפה), לא שמיים. מראה ששיקפה את כיפת השמיים נראתה כחלון,
   והשדרוג לצילום (שלב 4 בחבילת הסיורים) הפך אותה לחלון עם נוף (19.12.2026).
   גוון קיר קבוע ולא צבע הקיר של הדגם: ההשתקפות מטושטשת ממילא, ומפתח לפי צבע היה משאיר על ה-GPU סביבה לכל צבע שנבחר בגרירה */
function envRoom(){
  return bakeEnv(ENV_ROOM,'room',function(g){
    g.fillStyle='#f4f2ee';g.fillRect(0,0,256,40);g.fillStyle='#e9e6e0';g.fillRect(0,40,256,52);g.fillStyle='#8f8c86';g.fillRect(0,92,256,36);
    g.fillStyle='#2a2c30';for(var i=0;i<3;i++)g.fillRect(30+i*85,48,3,44)});
}
var cutPlane=new T.Plane(new T.Vector3(0,-1,0),130);

var world=new T.Group();scene.add(world);
var CUT_H=125,edgeGroup=null;
var wallGroup,floorGroup,furnGroup,labelGroup,lampGroup,ceilGroup,planMesh,boxes=[],floorMeshes=[],furnMap={};
var texCache={};
var aoTex=null;
function aoTexture(){
  if(aoTex)return aoTex;var cv=document.createElement('canvas');cv.width=4;cv.height=64;var g=cv.getContext('2d'),gr=g.createLinearGradient(0,0,0,64);
  gr.addColorStop(0,'rgba(0,0,0,.42)');gr.addColorStop(.35,'rgba(0,0,0,.14)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,4,64);
  aoTex=new T.CanvasTexture(cv);return aoTex;
}
var aoMat=null;
function aoStrip(g,x0,z0,x1,z1,ox,oz){
  /* מקטע מהקצה (x0,z0)-(x1,z1) החוצה לפי (ox,oz): גרדיאנט כהה שמחקה הצללת פינות (AO) */
  if(!aoMat)aoMat=new T.MeshBasicMaterial({map:aoTexture(),transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  var geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([x0,.5,z0, x1,.5,z1, x1+ox,.5,z1+oz, x0+ox,.5,z0+oz],3));
  geo.setAttribute('uv',new T.Float32BufferAttribute([0,1, 1,1, 1,0, 0,0],2));
  geo.setIndex([0,1,2,0,2,3]);
  var m=new T.Mesh(geo,aoMat);m.renderOrder=1;g.add(m);
}
var blobTex=null;
var blobM=null;
function blobMat(){return blobM||(blobM=new T.MeshBasicMaterial({map:blobTexture(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))}
function blobTexture(){
  if(blobTex)return blobTex;var cv=document.createElement('canvas');cv.width=cv.height=64;var g=cv.getContext('2d'),gr=g.createRadialGradient(32,32,6,32,32,32);
  gr.addColorStop(0,'rgba(0,0,0,.55)');gr.addColorStop(.6,'rgba(0,0,0,.25)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);
  blobTex=new T.CanvasTexture(cv);return blobTex;
}

function rng(seed){var s=seed>>>0;return function(){s=(s+0x6D2B79F5)>>>0;var t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
function shade(hex,k){var c=new T.Color(hex);c.multiplyScalar(k);return '#'+c.getHexString()}
function makeTex(spec){
  var key=JSON.stringify(spec);if(texCache[key])return texCache[key];
  var N=256,cv=document.createElement('canvas');cv.width=cv.height=N;var g=cv.getContext('2d'),R=rng(key.length*97+spec.a.charCodeAt(1));
  g.fillStyle=spec.a;g.fillRect(0,0,N,N);
  if(spec.k==='tile'){
    for(var i=0;i<2;i++)for(var j=0;j<2;j++){g.fillStyle=((i+j)%2?spec.b:spec.a);g.fillRect(i*128,j*128,128,128);
      g.fillStyle='rgba(255,255,255,'+(0.04*R())+')';g.fillRect(i*128,j*128,128,128)}
    g.strokeStyle=spec.j;g.lineWidth=3;for(var q=0;q<=2;q++){g.beginPath();g.moveTo(q*128,0);g.lineTo(q*128,N);g.moveTo(0,q*128);g.lineTo(N,q*128);g.stroke()}
  }else if(spec.k==='plank'){
    var rows=8,rh=N/rows;
    for(var r=0;r<rows;r++){var cut=R()*N;
      for(var s2=0;s2<2;s2++){var x0=s2?cut:0,x1=s2?N:cut;g.fillStyle=R()>.5?spec.a:spec.b;g.fillRect(x0,r*rh,x1-x0,rh);
        g.fillStyle='rgba(0,0,0,'+(0.03+0.1*R())+')';g.fillRect(x0,r*rh,x1-x0,rh);
        g.strokeStyle='rgba(0,0,0,.07)';g.lineWidth=1;for(var gl=0;gl<4;gl++){var yy=r*rh+R()*rh;g.beginPath();g.moveTo(x0,yy);g.lineTo(x1,yy);g.stroke()}}
      g.strokeStyle=spec.j;g.lineWidth=1.6;g.beginPath();g.moveTo(0,r*rh);g.lineTo(N,r*rh);g.moveTo(cut,r*rh);g.lineTo(cut,(r+1)*rh);g.stroke()}
  }else if(spec.k==='stone'){
    for(var a=0;a<3;a++)for(var b=0;b<3;b++){var jx=(R()-.5)*14,jy=(R()-.5)*14;g.fillStyle=R()>.5?spec.a:spec.b;
      g.fillRect(a*85+jx,b*85+jy,85,85);g.fillStyle='rgba(0,0,0,'+(0.06*R())+')';g.fillRect(a*85+jx,b*85+jy,85,85)}
    g.strokeStyle=spec.j;g.lineWidth=3;for(var m=0;m<=3;m++){g.beginPath();g.moveTo(m*85,0);g.lineTo(m*85,N);g.moveTo(0,m*85);g.lineTo(N,m*85);g.stroke()}
  }else if(spec.k==='concrete'){
    for(var n=0;n<900;n++){g.fillStyle='rgba('+(R()>.5?'255,255,255':'0,0,0')+','+(0.02+0.04*R())+')';g.fillRect(R()*N,R()*N,2+R()*10,2+R()*10)}
    g.fillStyle=spec.b;g.globalAlpha=.4;for(var q2=0;q2<5;q2++){g.beginPath();g.arc(R()*N,R()*N,30+R()*70,0,6.3);g.fill()}g.globalAlpha=1;
    g.strokeStyle=spec.j;g.lineWidth=1;g.strokeRect(0,0,N,N);
  }else if(spec.k==='marble'){
    g.fillStyle=spec.b;g.globalAlpha=.35;for(var p=0;p<6;p++){g.beginPath();g.arc(R()*N,R()*N,40+R()*80,0,6.3);g.fill()}g.globalAlpha=1;
    g.strokeStyle=spec.j;for(var v=0;v<12;v++){g.globalAlpha=.18+R()*.25;g.lineWidth=.6+R()*1.8;g.beginPath();var px=R()*N,py=0;g.moveTo(px,py);
      for(var st=0;st<9;st++){px+=(R()-.45)*50;py+=N/9;g.lineTo(px,py)}g.stroke()}g.globalAlpha=1;
    g.strokeStyle=spec.j;g.globalAlpha=.5;g.lineWidth=1.5;g.strokeRect(0,0,N,N);g.globalAlpha=1;
  }
  var t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  texCache[key]=t;return t;
}
function texCm(spec){return spec.k==='plank'?100:spec.k==='stone'?120:spec.k==='marble'||spec.k==='concrete'?150:(spec.c||60)*2}

var MATS;
function buildMats(){
  /* החומרים של הבנייה הקודמת משתחררים (הטקסטורות במטמון ונשארות): בלי זה כל שינוי צבע דלף כ-45 חומרים */
  var old=MATS||{};Object.keys(old).concat(Object.keys(old.fx||{})).forEach(function(k){var m=old[k]||(old.fx||{})[k];if(m&&m.isMaterial)m.dispose()});
  var st=STYLES[S.style];MATS={};var wc=S.mat.wall;
  var mk=function(c,r,o){return new T.MeshStandardMaterial(Object.assign({color:lin(c),roughness:r==null?.85:r,envMapIntensity:.3},o||{}))};
  MATS.wall=(!st.flat&&photoMaterial('plaster',wc,1,{side:T.DoubleSide,clippingPlanes:[cutPlane],envMapIntensity:.3,normalScale:new T.Vector2(.4,.4)}))||mk(wc,.95,{side:T.DoubleSide,clippingPlanes:[cutPlane]});
  MATS.scr=MATS.wall;
  MATS.trim=mk(shade(wc,.68),.7,{clippingPlanes:[cutPlane]});
  /* הליבה באותו גוון של הקירות: גוון כהה יותר נקרא כ"קיר בצבע אחר" (תומר, 22.11.2026) */
  var wetC=S.mat.fl.wet.a;
  MATS.wtile=mk(st.flat?shade(wc,.86):mixC(wetC,'#ffffff',.3),.3,{clippingPlanes:[cutPlane]});MATS.wtrim=mk(st.flat?shade(wc,.7):shade(wetC,.8),.4,{clippingPlanes:[cutPlane]});
  MATS.core=(!st.flat&&photoMaterial('plaster',wc,1,{side:T.DoubleSide,clippingPlanes:[cutPlane],envMapIntensity:.3,normalScale:new T.Vector2(.4,.4)}))||mk(wc,.95,{side:T.DoubleSide,clippingPlanes:[cutPlane]});
  MATS.rail=new T.MeshStandardMaterial({color:lin(0xaed0e0),roughness:.05,metalness:.1,envMapIntensity:1.2,transparent:true,opacity:.14,depthWrite:false,side:T.DoubleSide,clippingPlanes:[cutPlane]});
  MATS.glass=new T.MeshStandardMaterial({color:lin(0x9fc4d8),roughness:.03,metalness:.1,envMapIntensity:1.4,transparent:true,opacity:.22,depthWrite:false,side:T.DoubleSide,clippingPlanes:[cutPlane]});
  MATS.frame=new T.MeshStandardMaterial({color:lin(st.flat?0xc9c6bf:0x30343a),roughness:.45,metalness:.3,clippingPlanes:[cutPlane]});
  var A=!st.flat&&ARCH[S.style]||null;
  if(A){MATS.frame=new T.MeshStandardMaterial({color:lin(A.frameC),roughness:A.frameMetal?.3:.5,metalness:A.frameMetal?.85:.1,envMapIntensity:A.frameMetal?1.2:.4,clippingPlanes:[cutPlane]});
    MATS.skirt=mk(A.skirtC,.55,{clippingPlanes:[cutPlane]})}else MATS.skirt=MATS.trim;
  MATS.ceil=(!st.flat&&photoMaterial('plaster',mixC(wc,'#ffffff',.55),1,{envMapIntensity:.2,normalScale:new T.Vector2(.3,.3)}))||mk(mixC(wc,'#ffffff',.55),1);
  MATS.fx={};Object.keys(st.f).forEach(function(k){MATS.fx[k]=mk(st.f[k],k==='top'?.3:k==='dark'?.4:k==='wood'?.6:.9)});
  MATS.fx.lampshade=mk('#fff3dc',.9,{emissive:lin('#ffe2a8'),emissiveIntensity:.35});
  MATS.fx.sglass=new T.MeshStandardMaterial({color:lin(0xbfe0ea),roughness:.04,transparent:true,opacity:.2,envMapIntensity:1.3,depthWrite:false,side:T.DoubleSide});MATS.fx.pLeg=mk('#3b4047',.85);MATS.fx.pTop=mk('#2f7f86',.8);MATS.fx.pSkin=mk('#c8a98f',.7);
  MATS.fx.tvscreen=mk('#0b0c0e',.12,{metalness:.2,envMapIntensity:1});
  /* חומרי הריהוט. ב"בסיס" הכול נשאר אפור ובלי טקסטורה */
  var F=st.f;
  /* הכריות נבדלות מגוף הספה: בבד בהיר הן כהות מעט, בבד כהה בהירות. ספה לבנה על קיר לבן נבלעה (תומר, 22.11.2026) */
  MATS.fx.cushion=mk(hslOf(F.fabric).l>.7?shade(F.fabric,.9):mixC(F.fabric,'#ffffff',.2),.95);
  MATS.fx.rug2=mk(shade(F.rug,.86),.95);
  MATS.fx.green2=mk(shade(F.green,.7),.9);
  MATS.fx.mirror=mk(st.flat?'#c4c1ba':'#dfe2e0',.05,{metalness:.9,envMapIntensity:1.2});try{MATS.fx.mirror.envMap=envRoom()}catch(err){}
  /* שפת הצורה של הסגנון (sk) והחומרים שלה. הבנאים ב-BUILD מסתעפים לפי m.sk; המידות זהות בכל סגנון */
  var sk=MATS.fx.sk=st.flat?'base':S.style,lux=sk==='modern_luxury';
  MATS.fx.metal=lux?mk('#b8924a',.3,{metalness:.85,envMapIntensity:1.2}):mk(st.flat?F.dark:'#2b2e33',.45,{metalness:.5});
  MATS.fx.woodP=mk(F.wood,.6);
  MATS.fx.rattan=mk(st.flat?F.wood:'#c8a97a',.9);
  MATS.fx.pot=mk(st.flat?F.case:({modern_clean:'#c5c8c9',mediterranean_white:'#c2714a',warm_scandi:'#efe9df',modern_luxury:'#1d1f23'}[sk]||'#e7e1d6'),lux?.25:.7);
  MATS.fx.leafD=mk(st.flat?F.green:'#3e6b45',.8);MATS.fx.olive=mk(st.flat?F.green:'#8a9a78',.9);
  MATS.fx.marble=st.flat?mk(F.top,.3):mk('#ffffff',.18,{map:marbleTex(),envMapIntensity:.8});
  MATS.fx.rugTop=st.flat?mk(F.rug,.95):mk('#ffffff',.95,{map:rugTex(sk,F.rug,F.accent)});
  if(st.flat){MATS.fx.wood2=mk(shade(F.wood,.85),.7)}
  else{MATS.fx.wood=mk('#ffffff',.55,{map:woodTex(F.wood)});MATS.fx.wood2=mk('#ffffff',.5,{map:woodTex(shade(F.wood,.6))})}
  /* מטבח: חזיתות בגוון שנבדל מהקיר, משטח בהיר, ונירוסטה. ארון לבן על קיר לבן נראה כגוש אחד
     (תומר, 22.11.2026). הגוונים לפי סגנון; ב"בסיס" הם אפורים, כמו כל השאר */
  var K=(KITCHEN[S.style]||KITCHEN.modern_clean).slice(),wardC=K[0];
  if(!st.flat&&S.mat.kitchen)K[0]=S.mat.kitchen;   /* בחירת המשתמש/ת חלה על המטבח, לא על ארונות הבגדים */
  MATS.fx.kcase=(!st.flat&&(S.style==='warm_scandi'||S.style==='modern_luxury'))?mk('#ffffff',.55,{map:woodTex(K[0])}):mk(K[0],.7);   /* עץ אמיתי בחזיתות הסגנונות החמים; השאר צבועים */
  MATS.fx.dome=mk(st.flat?F.wood:'#c8a97a',.85,{side:T.DoubleSide});MATS.fx.ward=mk(st.flat?F.case:mixC(wardC,'#ffffff',.55),.75);MATS.fx.ktop=(!st.flat&&photoMaterial('quartz',K[1],1,{envMapIntensity:.9}))||mk(K[1],.25);MATS.fx.ksplash=(!st.flat&&photoMaterial('quartz',K[2],1,{envMapIntensity:.7}))||mk(K[2],.35);
  MATS.fx.water=mk('#1b78b8',.08,{metalness:0,envMapIntensity:1.7,normalMap:waterNormal(),normalScale:new T.Vector2(.3,.3)});MATS.fx.waterShallow=mk('#58b8de',.1,{envMapIntensity:1.5,normalMap:waterNormal(),normalScale:new T.Vector2(.3,.3)});MATS.fx.coping=mk(st.flat?'#e6e3dc':'#d9d3c6',.7);
  if(!st.flat&&ARCH[S.style]){var AR=ARCH[S.style],cl2={clippingPlanes:[cutPlane]};
    MATS.fx.wslat=mk('#ffffff',.55,Object.assign({map:woodTex('#c9a672')},cl2));MATS.fx.wslatBack=mk('#4a4036',.9,cl2);
    MATS.fx.wpanel=mk(shade(wc,.97),.8,cl2);MATS.fx.wframe=mk(shade(wc,.88),.7,cl2);
    MATS.fx.wdado=mk('#f6f3ec',.7,cl2);MATS.fx.wdadoF=mk('#e8e3d6',.8,cl2);
    var cc={blind:'#f2f0ea',linen:'#efe9dc',light:'#d9ccb6',velvet:'#2b3447'}[AR.curtain]||'#eee';
    MATS.fx.curtain=mk(cc,AR.curtain==='velvet'?.75:.95,Object.assign({side:T.DoubleSide},cl2));
    MATS.fx.curRod=AR.curtain==='velvet'?mk('#b8924a',.3,Object.assign({metalness:.85},cl2)):AR.curtain==='light'?mk('#a98450',.6,cl2):mk('#2b2e33',.5,cl2);
    MATS.fx.curSheer=new T.MeshStandardMaterial({color:lin('#f4f1ea'),roughness:.9,transparent:true,opacity:.38,side:T.DoubleSide,depthWrite:false,clippingPlanes:[cutPlane]});
    MATS.crown=mk(mixC(wc,'#ffffff',.55),.8,cl2)}
  MATS.fx.spot=mk('#ffffff',.4,{emissive:lin('#ffffff'),emissiveIntensity:1.3});MATS.fx.beamW=mk('#f1eee6',.85);MATS.fx.cove=mk('#fff0c8',.5,{emissive:lin('#ffd98a'),emissiveIntensity:1.1});
  MATS.fx.steel=mk(st.flat?'#b9b6af':'#b4babf',.3,{metalness:.7,envMapIntensity:1});
  MATS.fx.hob=mk(st.flat?'#a8a59e':'#111315',.12,{metalness:.2,envMapIntensity:1});
}
/* מפת normal למים: סכום גלים בתדרים שלמים (לכן חוזרת בלי תפר), ומוזזת בלולאה כדי שהמים יזוזו. נוצרת בקוד, בלי קובץ */
var waterTex=null;
function waterNormal(){
  if(waterTex)return waterTex;
  var N=128,cv=document.createElement('canvas');cv.width=cv.height=N;var g=cv.getContext('2d'),im=g.createImageData(N,N),W=[[2,1,.9,0],[1,3,.7,1.7],[4,2,.5,3.1],[3,5,.35,4.4],[6,1,.3,2.2]],x,y,k;
  for(y=0;y<N;y++)for(x=0;x<N;x++){var dx=0,dy=0;
    for(k=0;k<W.length;k++){var w=W[k],ph=2*Math.PI*(w[0]*x+w[1]*y)/N+w[3],c=Math.cos(ph)*w[2]*2*Math.PI/N;dx+=c*w[0];dy+=c*w[1]}
    var nx=-dx*6,ny=-dy*6,nz=1,l=Math.sqrt(nx*nx+ny*ny+nz*nz),i=(y*N+x)*4;
    im.data[i]=(nx/l*.5+.5)*255;im.data[i+1]=(ny/l*.5+.5)*255;im.data[i+2]=(nz/l*.5+.5)*255;im.data[i+3]=255}
  g.putImageData(im,0,0);waterTex=new T.CanvasTexture(cv);waterTex.wrapS=waterTex.wrapT=T.RepeatWrapping;waterTex.repeat.set(3,4);waterTex.isShared=true;return waterTex;
}
/* ---- טקסטורות צילומיות (Poly Haven, CC0, assets/textures): נטענות לפי חומר, ועד שהגיעו הרצפה פרוצדורלית ----
   שלוש מפות לחומר (צבע, normal, roughness), 1024 פיקסל. הטקסטורה משותפת לכל החדרים והחזרה נעשית ב-UV של הגאומטריה,
   כי clone לכל חדר מעלה את אותן 3MB לכרטיס הגרפי פעם לכל חדר. גוון הסגנון נשמר: צבע הרצפה של הסגנון חלקי הממוצע של התמונה. */
var PHOTO_CM={wood:170,tile:400,wet:300,marble:150,concrete:200,deck:170,plaster:150,quartz:150};   /* רוחב אריח התמונה בסנטימטרים אמיתיים */
var photoCache={},photoTimer=null;
function photoSlot(kind,k){
  if(kind==='deck')return 'deck';
  if(kind==='wet')return k==='marble'?'marble':'wet';
  return {plank:'wood',tile:'tile',stone:'tile',marble:'marble',concrete:'concrete'}[k]||null;   /* אבן: אותו חומר כמו אריח. large_grey_tiles נפסל, עם סדקים וטחב */
}
function photoSet(slot){
  var c=photoCache[slot];if(c)return c.ready?c:null;
  c=photoCache[slot]={ready:false,failed:false};
  var base=window.PLAN3D_TEX_BASE||'/assets/textures/',over=window.PLAN3D_TEX||{},n=3,L=new T.TextureLoader();
  var done=function(){if(--n)return;if(c.failed)return;
    try{var cv=document.createElement('canvas');cv.width=cv.height=8;var g=cv.getContext('2d');g.drawImage(c.map.image,0,0,8,8);
      var px=g.getImageData(0,0,8,8).data,r=0,gg=0,b=0,i;for(i=0;i<px.length;i+=4){r+=px[i];gg+=px[i+1];b+=px[i+2]}
      var m=px.length/4*255;c.mean=new T.Color(r/m,gg/m,b/m).convertSRGBToLinear();c.ready=true;
      clearTimeout(photoTimer);photoTimer=setTimeout(function(){rebuild();shadowDirty()},60)}catch(e){c.failed=true}};
  var ld=function(kind,srgb){var t=L.load(over[slot+'_'+kind]||(base+slot+'_'+kind+'.jpg'),done,undefined,function(){c.failed=true;done()});
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());t.isShared=true;if(srgb)t.encoding=T.sRGBEncoding;return t};
  c.map=ld('diff',true);c.nor=ld('nor');c.rough=ld('rough');return null;
}
/* חומר מטקסטורה צילומית, או null עד שהקבצים הגיעו. hue: כמה מהגוון של hex עובר (0 = בהירות בלבד, 1 = מלא).
   ריצוף: .4, כי חלוקה מלאה בממוצע התמונה צבעה עץ בכתום. קיר וצבע: 1, כי שם הצבע הוא ההחלטה. extra: מאפיינים נוספים לחומר */
function photoMaterial(slot,hex,hue,extra){
  if(window.PLAN3D_NO_PHOTO)return null;
  var c=photoSet(slot);if(!c)return null;
  var want=lin(hex),m=c.mean,cl=function(v){return Math.max(.2,Math.min(2,v))},
      lum=function(k){return .2126*k.r+.7152*k.g+.0722*k.b},lr=lum(want)/lum(m),
      mix=function(a,b){return cl(lr+(a/b-lr)*hue)};
  var mat=new T.MeshStandardMaterial(Object.assign({map:c.map,normalMap:c.nor,roughnessMap:c.rough,roughness:1,metalness:0,
    color:new T.Color(mix(want.r,m.r),mix(want.g,m.g),mix(want.b,m.b))},extra||{}));
  mat.userData.cm=PHOTO_CM[slot];mat.userData.rot=slot==='tile'||slot==='marble';return mat;
}
function photoMat(kind,spec){
  var slot=photoSlot(kind,spec.k);if(!slot)return null;
  return photoMaterial(slot,spec.a,.4,{envMapIntensity:slot==='marble'||slot==='tile'?.9:.4});
}
/* UV של תיבה לפי מידות הפנים שלה (ס"מ): בלי זה כל פן נמתח את הטקסטורה על כל הקיר. סדר הפנים ב-BoxGeometry: +x, -x, +y, -y, +z, -z */
function boxUV(geo,w,h,d,cm){
  var uv=geo.attributes.uv,f=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]],i,j;
  for(i=0;i<6;i++)for(j=0;j<4;j++){var k=i*4+j;uv.setXY(k,uv.getX(k)*f[i][0]/cm,uv.getY(k)*f[i][1]/cm)}
  uv.needsUpdate=true;
}
/* חזרה של הטקסטורה לפי גודל החדר: סקאלת ה-UV של המשטח (בלי clone לטקסטורה) */
function uvScale(geo,ru,rv,rot){var uv=geo.attributes.uv,c=Math.cos(rot||0),sn=Math.sin(rot||0);for(var i=0;i<uv.count;i++){var x=uv.getX(i)*ru,y=uv.getY(i)*rv;uv.setXY(i,x*c-y*sn,x*sn+y*c)}uv.needsUpdate=true}
function floorMat(kind,w,d){
  var spec=S.mat.fl[kind];
  if(spec.k==='flat')return new T.MeshStandardMaterial({color:lin(spec.a),roughness:.9});
  var ph=photoMat(kind,spec);if(ph)return ph;
  var t=makeTex(spec).clone();t.needsUpdate=true;var cm=texCm(spec);t.repeat.set(w/cm,d/cm);
  return new T.MeshStandardMaterial({map:t,roughness:spec.k==='marble'?.22:spec.k==='tile'?.4:.62,metalness:0,envMapIntensity:spec.k==='marble'||spec.k==='tile'?.9:.4});
}

/* ---- קירות ---- */
function box(g,mat,x1,x2,y0,y1,z1,z2,collide,shadow){
  if(x2-x1<.3||y1-y0<.3||z2-z1<.3)return;
  var m=new T.Mesh(new T.BoxGeometry(x2-x1,y1-y0,z2-z1),mat);if(mat.userData.cm)boxUV(m.geometry,x2-x1,y1-y0,z2-z1,mat.userData.cm);
  m.position.set((x1+x2)/2,(y0+y1)/2,(z1+z2)/2);
  m.castShadow=shadow!==false;m.receiveShadow=true;g.add(m);
  if(collide&&y0<100)boxes.push({x1:x1,x2:x2,z1:z1,z2:z2});
  return m;
}
/* חיפוי קרמיקה בחדרים הרטובים, עד 150 ס"מ. בלי זה אסלה, כיור ואמבטיה לבנים נבלעים בקיר לבן
   (תומר, 22.11.2026). לכל קיר או גוש ליבה שיושב על גבול של חדר רטוב נוסף לוח דק בצד של החדר,
   עם דילוג על פתחים */
function wetTiles(g){
  var s=S.scale,TH=150,faces=[];
  MODEL.walls.forEach(function(w){if(w.t!=='ext'&&w.t!=='int')return;var hz=w.h!==undefined;
    faces.push({hz:hz,c:hz?w.h:w.v,lo:Math.min(w.a,w.b),hi:Math.max(w.a,w.b),th:w.t==='ext'?S.wExt:S.wInt,o:(w.o||[]).map(function(o){return [o[1],o[2]]})})});
  MODEL.solids.forEach(function(q){[[true,q[1],q[0],q[2]],[true,q[3],q[0],q[2]],[false,q[0],q[1],q[3]],[false,q[2],q[1],q[3]]].forEach(function(e){
    faces.push({hz:e[0],c:e[1],lo:e[2],hi:e[3],th:0,o:[]})})});
  MODEL.rooms.forEach(function(r){if(r.f!=='wet')return;r.r.forEach(function(q){faces.forEach(function(f){
    var e1=f.hz?q[1]:q[0],e2=f.hz?q[3]:q[2],side=Math.abs(f.c-e1)<6?1:Math.abs(f.c-e2)<6?-1:0;if(!side)return;
    var a=Math.max(f.lo,f.hz?q[0]:q[1]),b=Math.min(f.hi,f.hz?q[2]:q[3]);if(b-a<8)return;
    var segs=[[a,b]];
    f.o.forEach(function(o){var out=[];segs.forEach(function(sg){
      if(o[1]<=sg[0]||o[0]>=sg[1]){out.push(sg);return}
      if(o[0]-sg[0]>4)out.push([sg[0],o[0]]);if(sg[1]-o[1]>4)out.push([o[1],sg[1]])});segs=out});
    var p1=f.c*s+side*(f.th/2),p2=p1+side*1.2,lo=Math.min(p1,p2),hi=Math.max(p1,p2);
    segs.forEach(function(sg){var x1=sg[0]*s,x2=sg[1]*s;
      if(f.hz){box(g,MATS.wtile,x1,x2,0,TH,lo,hi,false,false);box(g,MATS.wtrim,x1,x2,TH,TH+3,lo-.3,hi+.3,false,false)}
      else{box(g,MATS.wtile,lo,hi,0,TH,x1,x2,false,false);box(g,MATS.wtrim,lo-.3,hi+.3,TH,TH+3,x1,x2,false,false)}})})})});
}
/* סגנון "בסיס": קווי מתאר על כל קצוות הקירות (רצפה, תקרה, פינות ופתחים). דגם לבן בלי צבעים
   נראה במבט ראשון כמשטח אחד, ואין איפה שהקיר נגמר (תומר, 22.11.2026).
   הקו הוא תיבה דקה (2.2 ס"מ) ולא LineSegments, שהוא פיקסל אחד ונעלם בטלפון; כולן מופע אחד (InstancedMesh) */
function wallOutlines(g,soft){
  /* E: מרחק נקודות הבדיקה מהקצה. 6 ס"מ, כדי שגם מדרגה של כמה ס"מ בין קיר לגוש ליבה (אי-דיוק
     של המודל, לא פינה) תיחשב תפר. קטן מעובי קיר פנימי, אחרת קצה של קיר דק ייעלם */
  /* soft: בסגנונות עם צבע ומרקם. קו דק ובגוון כהה-אפור, כדי להפריד קיר מתקרה ורצפה בלי למשוך את העין (תומר, 29.11.2026: "לא רואים את הגבולות") */
  var t=soft?1.5:2.2,E=6,STEP=14,list=[],bx=[];
  g.children.forEach(function(m){
    if(!m.isMesh||(m.material!==MATS.wall&&m.material!==MATS.core&&m.material!==MATS.trim))return;
    var gp=m.geometry.parameters,p=m.position;
    bx.push([p.x-gp.width/2,p.x+gp.width/2,p.y-gp.height/2,p.y+gp.height/2,p.z-gp.depth/2,p.z+gp.depth/2])});
  /* קצה אמיתי מול תפר: קיר נבנה מכמה תיבות (משני צדי פתח, מעל משקוף, במפגש עם הליבה), והקצה
     המשותף שלהן באמצע קיר ישר אינו קצה. בודקים ארבע נקודות סביב הקצה: שתיים סמוכות בתוך החומר
     הן משטח ישר (תפר), ארבע הן פנים הקיר. הקצה נבדק בקטעים, כי חלקו יכול להיות תפר וחלקו פינה */
  var inAny=function(near,x,y,z){for(var i=0;i<near.length;i++){var b=near[i];if(x>b[0]&&x<b[1]&&y>b[2]&&y<b[3]&&z>b[4]&&z<b[5])return true}return false};
  var edge=function(ax,c1,c2,lo,hi){
    /* ax: 0 לאורך x, 1 לאורך y, 2 לאורך z. c1,c2: שתי הקואורדינטות האחרות, בסדר (x,y,z) בלי ax */
    var near=bx.filter(function(b){var o=[0,1,2].filter(function(k){return k!==ax});
      return b[o[0]*2]<c1+E+1&&b[o[0]*2+1]>c1-E-1&&b[o[1]*2]<c2+E+1&&b[o[1]*2+1]>c2-E-1&&b[ax*2]<hi&&b[ax*2+1]>lo});
    var n=Math.max(1,Math.ceil((hi-lo)/STEP)),st=(hi-lo)/n,run=null,i,k;
    var P=function(u,d1,d2){return ax===0?inAny(near,u,c1+d1,c2+d2):ax===1?inAny(near,c1+d1,u,c2+d2):inAny(near,c1+d1,c2+d2,u)};
    var flush=function(){if(!run)return;var L=run[1]-run[0],m=(run[0]+run[1])/2;
      list.push(ax===0?[m,c1,c2,L+t,t,t]:ax===1?[c1,m,c2,t,L+t,t]:[c1,c2,m,t,t,L+t]);run=null};
    for(i=0;i<n;i++){var u=lo+st*(i+.5),a=P(u,E,E),b=P(u,E,-E),c=P(u,-E,-E),d=P(u,-E,E);k=a+b+c+d;
      var real=k===1||k===3||(k===2&&((a&&c)||(b&&d)));
      if(real){if(run)run[1]=lo+st*(i+1);else run=[lo+st*i,lo+st*(i+1)]}else flush()}
    flush();
  };
  bx.forEach(function(b){[0,1].forEach(function(i){[0,1].forEach(function(j){
    edge(0,b[2+i],b[4+j],b[0],b[1]);edge(1,b[i],b[4+j],b[2],b[3]);edge(2,b[i],b[2+j],b[4],b[5])})})});
  var im=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:soft?0x4a5157:0x14181b,clippingPlanes:[cutPlane]}),Math.max(1,list.length));
  var M=new T.Matrix4(),q=new T.Quaternion(),v=new T.Vector3(),sc=new T.Vector3();
  list.forEach(function(e,k){M.compose(v.set(e[0],e[1],e[2]),q,sc.set(e[3],e[4],e[5]));im.setMatrixAt(k,M)});
  im.count=list.length;im.instanceMatrix.needsUpdate=true;im.frustumCulled=false;g.add(im);
}
/* עובי הקיר בס"מ לפי סוגו - אותו עובי בציור ובהצמדת רהיטים (wallNudge) */
function wallTh(w){return w.t==='ext'?S.wExt:w.t==='int'?S.wInt:w.t==='rail'?4:8}
function addWall(g,w){
  var s=S.scale,H=S.ceil,rail=w.t==='rail';
  var th=wallTh(w), hh=rail?110:H;
  var horiz=w.h!==undefined, line=(horiz?w.h:w.v)*s;
  var lo=Math.min(w.a,w.b)*s, hi=Math.max(w.a,w.b)*s;
  if(!rail){lo-=th/2;hi+=th/2}
  var mat=rail?MATS.rail:(w.t==='scr'?MATS.scr:MATS.wall);
  var P=function(a,b,y0,y1,m,coll,sh){
    if(horiz)box(g,m||mat,a,b,y0,y1,line-th/2,line+th/2,coll,sh);else box(g,m||mat,line-th/2,line+th/2,y0,y1,a,b,coll,sh);
    /* פריפרף: פס כהה יותר בתחתית הקיר, כדי להפריד בין קיר לרצפה */
    if(!m&&y0===0&&!rail&&y1>30){var e=.9,W=46;
      if(horiz){aoStrip(floorGroup,a,line-th/2,b,line-th/2,0,-W);aoStrip(floorGroup,a,line+th/2,b,line+th/2,0,W)}
      else{aoStrip(floorGroup,line-th/2,a,line-th/2,b,-W,0);aoStrip(floorGroup,line+th/2,a,line+th/2,b,W,0)}
      var sk=arch(),sh=sk?sk.skirtH:8,sm=MATS.skirt;
      if(horiz)box(g,sm,a,b,0,sh,line-th/2-e,line+th/2+e,false,false);else box(g,sm,line-th/2-e,line+th/2+e,0,sh,a,b,false,false);
      if(sk&&sk.crown&&Math.abs(y1-hh)<1){var cw=sk.crown,e3=e+(sk.brass?2.2:1.2);if(horiz)box(g,MATS.crown,a,b,hh-cw,hh,line-th/2-e3,line+th/2+e3,false,false);else box(g,MATS.crown,line-th/2-e3,line+th/2+e3,hh-cw,hh,a,b,false,false)}
      if(sk&&sk.brass){var e2=e+.3;if(horiz)box(g,MATS.fx.metal,a,b,sh,sh+1.2,line-th/2-e2,line+th/2+e2,false,false);else box(g,MATS.fx.metal,line-th/2-e2,line+th/2+e2,sh,sh+1.2,a,b,false,false)}}};
  var os=(w.o||[]).map(function(o){return [o[0],clamp(o[1]*s,lo,hi),clamp(o[2]*s,lo,hi)]}).sort(function(p,q){return p[1]-q[1]});
  var cur=lo;
  var glass=function(a,b,y0,y1,mull){
    var gm=MATS.glass;
    if(horiz)box(g,gm,a,b,y0,y1,line-1.5,line+1.5,false,false);else box(g,gm,line-1.5,line+1.5,y0,y1,a,b,false,false);
    var fr=MATS.frame,A=arch(),fw=A?A.frameW:4;
    P(a,b,y0,y0+fw,fr,false,false);P(a,b,y1-fw,y1,fr,false,false);
    if(horiz){box(g,fr,a,a+fw,y0,y1,line-th/2-.5,line+th/2+.5,false,false);box(g,fr,b-fw,b,y0,y1,line-th/2-.5,line+th/2+.5,false,false)}
    else{box(g,fr,line-th/2-.5,line+th/2+.5,y0,y1,a,a+fw,false,false);box(g,fr,line-th/2-.5,line+th/2+.5,y0,y1,b-fw,b,false,false)}
    if(mull&&(!A||A.mull)){var n=Math.max(1,Math.round((b-a)/110));for(var i=1;i<=n;i++){var c=a+(b-a)*i/(n+1);P(c-2,c+2,y0,y1,fr,false,false)}}
    if(A&&A.grid&&mull){var ym=y0+(y1-y0)*.68;P(a,b,ym-1.5,ym+1.5,fr,false,false)}   /* פס אופקי: חלון משובץ */
  };
  os.forEach(function(o){
    P(cur,o[1],0,hh,null,true);
    if(o[0]==='d'){P(o[1],o[2],S.doorH,hh,null,false);
      var fr=MATS.frame,A2=arch(),fd=A2?Math.max(3,A2.frameW-1):3;P(o[1]-0,o[1]+fd,0,S.doorH,fr,false,false);P(o[2]-fd,o[2],0,S.doorH,fr,false,false);P(o[1],o[2],S.doorH-fd,S.doorH,fr,false,false)}
    else if(o[0]==='w'){P(o[1],o[2],0,S.sill,null,true);P(o[1],o[2],S.sill+S.winH,hh,null,false);glass(o[1],o[2],S.sill,S.sill+S.winH,true)}
    else{var sh=Math.min(H-20,225);P(o[1],o[2],sh,hh,null,false);glass(o[1],o[2],0,sh,true)}
    cur=o[2];
  });
  P(cur,hi,0,hh,null,true);
  if(rail){P(lo,hi,108,112,MATS.frame,false,false)}
}

/* עיצוב אדריכלי לפי סגנון, לא רק צבע: פנל תחתון (גובה, חומר), מסגרות חלון (עובי, חלוקה), תקרה ופריסת ריצוף.
   מודרני: פנל דק כהה, חלון גדול בלי חלוקה, ספוטים שקועים, אריחי ענק. ים תיכוני: פנל לבן גבוה, חלון מחולק לשבצים, קורות טיח, אריחים קטנים.
   סקנדינבי: פנל עץ, קורות עץ גלויות, קרשים רחבים. יוקרתי: פנל כהה גבוה עם פס פליז, תקרת מדרגה עם תאורה סמויה, ריצוף באלכסון. בסיס (flat): ללא שינוי */
var ARCH={
  modern_clean:{skirtH:4,skirtC:'#2b2e33',frameW:3,frameC:'#23262a',mull:0,grid:0,ceil:'spots',floorK:1.6,rot:0,wall:'',curtain:'blind',crown:0},
  mediterranean_white:{skirtH:12,skirtC:'#f3efe6',frameW:6,frameC:'#f3efe6',mull:1,grid:1,ceil:'beamsW',floorK:.7,rot:0,wall:'dado',curtain:'linen',crown:5},
  warm_scandi:{skirtH:9,skirtC:'#c39f6c',frameW:5,frameC:'#a98450',mull:1,grid:0,ceil:'beamsWood',floorK:1.3,rot:0,wall:'slats',curtain:'light',crown:0},
  modern_luxury:{skirtH:16,skirtC:'#2a2420',frameW:4,frameC:'#b8924a',frameMetal:1,mull:1,grid:1,ceil:'tray',floorK:1,rot:.785,brass:1,wall:'panels',curtain:'velvet',crown:9}
};
function arch(){return S.style&&ARCH[S.style]&&!STYLES[S.style].flat?ARCH[S.style]:null}
/* פנל קיר בסלון לפי הסגנון: סקנדינבי שלבי עץ אנכיים, יוקרתי פנלים מעוצבים בגובה מלא, ים תיכוני פנל תחתון לבן (דאדו). מודרני: קיר נקי.
   הקיר: הקטע הארוך ביותר בלי פתחים שנושק לחדר, ולפחות 220 ס"מ */
function wallFeatures(g){
  var A=arch();if(!A||!A.wall)return;
  var s=S.scale,H=S.ceil;
  MODEL.rooms.forEach(function(r){
    if(!/^living/.test(r.id))return;var q=r.r[0],best=null;
    MODEL.walls.forEach(function(w){
      if(w.t==='rail')return;var hz=w.h!==undefined,line=hz?w.h:w.v,e,n;
      var lo=hz?q[0]:q[1],hi=hz?q[2]:q[3];
      if(hz){if(Math.abs(line-q[1])<8){e=q[1];n=1}else if(Math.abs(line-q[3])<8){e=q[3];n=-1}else return}
      else{if(Math.abs(line-q[0])<8){e=q[0];n=1}else if(Math.abs(line-q[2])<8){e=q[2];n=-1}else return}
      var a=Math.max(w.a,lo),b=Math.min(w.b,hi);if(b-a<20)return;
      var segs=[[a,b]];(w.o||[]).forEach(function(o){var nx=[];segs.forEach(function(sg){
        if(o[2]+8<=sg[0]||o[1]-8>=sg[1]){nx.push(sg);return}
        if(o[1]-8>sg[0])nx.push([sg[0],o[1]-8]);if(o[2]+8<sg[1])nx.push([o[2]+8,sg[1]])});segs=nx});
      segs.forEach(function(sg){var len=(sg[1]-sg[0])*s;if(len>=220&&(!best||len>best.len))best={hz:hz,line:line*s,a:sg[0]*s,b:sg[1]*s,len:len,n:n,th:w.t==='ext'?S.wExt:S.wInt}})});
    if(!best)return;
    var m=MATS.fx,off=best.n*(best.th/2),a0=best.a+14,b0=best.b-14,L=b0-a0;
    /* תיבת עזר: ט, ג לאורך הקיר (מרחק מ-a0), עומק פנימה d0..d1 מפני הקיר */
    var put=function(mat,u0,u1,y0,y1,d0,d1){
      var o0=off+best.n*d0,o1=off+best.n*d1,lo2=Math.min(o0,o1),hi2=Math.max(o0,o1);
      if(best.hz)box(g,mat,a0+u0,a0+u1,y0,y1,best.line+lo2,best.line+hi2,false,false);else box(g,mat,best.line+lo2,best.line+hi2,y0,y1,a0+u0,a0+u1,false,false)};
    if(A.wall==='slats'){
      put(m.wslatBack,0,L,0,H-6,0,1.2);
      var n2=Math.min(120,Math.floor(L/5.8));
      for(var i=0;i<n2;i++)put(m.wslat,i*L/n2,i*L/n2+3.2,6,H-12,1.2,3.6)}
    else if(A.wall==='panels'){
      var pc=Math.max(2,Math.round(L/105)),pw=L/pc;
      for(var j=0;j<pc;j++){var x0=j*pw+6,x1=(j+1)*pw-6,fw2=3.4,fh=H-62;
        put(m.wpanel,x0,x1,8,H-14,0,1.0);
        put(m.wframe,x0+8,x1-8,26,26+fw2,1.0,2.4);put(m.wframe,x0+8,x1-8,26+fh-fw2,26+fh,1.0,2.4);
        put(m.wframe,x0+8,x0+8+fw2,26,26+fh,1.0,2.4);put(m.wframe,x1-8-fw2,x1-8,26,26+fh,1.0,2.4);
        put(m.metal,x0+8+fw2,x1-8-fw2,26+fw2,26+fw2+.8,2.0,2.8);put(m.metal,x0+8+fw2,x1-8-fw2,26+fh-fw2-.8,26+fh-fw2,2.0,2.8)}}
    else if(A.wall==='dado'){
      put(m.wdado,0,L,0,100,0,1.6);put(m.wdado,0,L,100,104,0,3);
      var dc=Math.max(2,Math.round(L/70));for(var k=0;k<dc;k++)put(m.wdadoF,k*L/dc+5,(k+1)*L/dc-5,12,88,1.6,2.4)}
  });
}
/* וילונות ותריסים בחלונות החיצוניים של הסלון וחדרי השינה (WINS). הסגנון קובע את סוג הווילון ולא רק את צבעו:
   מודרני: תריס גלילה עם קופסה, ים תיכוני: פשתן לבן, סקנדינבי: פשתן בהיר על מוט עץ, יוקרתי: קטיפה כהה על מוט פליז עם וילון שקוף */
function curtains(g){
  var A=arch();if(!A||!A.curtain)return;
  var s=S.scale,H=S.ceil,m=MATS.fx,off0=S.wExt/2+1.5;
  var roomAt=function(x,y){return MODEL.rooms.filter(function(r){return !r.bal&&r.r.some(function(q){return x>q[0]&&x<q[2]&&y>q[1]&&y<q[3]})})[0]};
  WINS.forEach(function(wn){
    var mid=(wn.a+wn.b)/2,r=roomAt((wn.hz?mid:wn.c+wn.n*40)/s,(wn.hz?wn.c+wn.n*40:mid)/s);
    if(!r||!/^(living|bedroom|master)/.test(r.id))return;
    var L=wn.b-wn.a,top=Math.min(H-4,wn.y1+14);
    var put=function(mat,u0,u1,y0,y1,d0,d1){
      var o0=wn.n*(off0+d0),o1=wn.n*(off0+d1),lo=Math.min(o0,o1),hi=Math.max(o0,o1);
      if(wn.hz)box(g,mat,wn.a+u0,wn.a+u1,y0,y1,wn.c+lo,wn.c+hi,false,false);else box(g,mat,wn.c+lo,wn.c+hi,y0,y1,wn.a+u0,wn.a+u1,false,false)};
    if(A.curtain==='blind'){
      put(m.curRod,-3,L+3,top-3,top+7,0,8);put(m.curtain,0,L,top-30,top-3,2,2.8);put(m.curRod,0,L,top-33,top-30,1.6,3.2)}
    else{
      var vel=A.curtain==='velvet',pw=L*(vel?.34:.27),folds=vel?7:4,i,rodE=vel?10:6;
      var panel=function(u0){var fw=pw/folds;for(i=0;i<folds;i++){var dd=i%2?5.2:2.2;put(m.curtain,u0+i*fw,u0+(i+1)*fw+.4,6,top-2,dd,dd+2.6)}};
      panel(-pw*.55);panel(L-pw*.45);
      put(m.curRod,-pw*.55-rodE,L+pw*.55+rodE,top+1,top+4,6,9);
      if(vel){put(m.curSheer,0,L,6,top-2,.8,1.1);put(m.metal,-pw*.55-rodE-3,-pw*.55-rodE,top-1,top+6,5.6,9.4);put(m.metal,L+pw*.55+rodE,L+pw*.55+rodE+3,top-1,top+6,5.6,9.4)}}
  });
}
/* פס כתר בראש הקירות (ים תיכוני דק, יוקרתי רחב): החלק העליון של כל קטע קיר מלא */
function crownStrip(sk){return sk&&sk.crown}
/* מנורה תלויה מעל שולחן האוכל לפי הסגנון: מודרני פס לד, ים תיכוני כיפת קש, סקנדינבי שלושה גלובוסים, יוקרתי נברשת פליז */
function diningLight(g,m,w,d){
  var k=m.sk,py=Math.min(S.ceil-6,245),i;
  if(k==='modern_clean'){B(g,m.metal,w*.6,3,5,0,150,0);B(g,m.spot,w*.56,.8,3,0,149.4,0);[-1,1].forEach(function(s2){Cy(g,m.dark,.3,.3,py-153,s2*w*.25,153,0,6)})}
  else if(k==='mediterranean_white'){Cy(g,m.dark,.35,.35,py-175,0,175,0,6);var dm=new T.Mesh(new T.SphereGeometry(26,20,12,0,Math.PI*2,0,Math.PI/2),m.dome);dm.position.set(0,150,0);dm.castShadow=true;g.add(dm)}
  else if(k==='warm_scandi'){[[-w*.28,175],[0,155],[w*.28,168]].forEach(function(c){Cy(g,m.dark,.3,.3,py-c[1],c[0],c[1],0,6);var gl=new T.Mesh(new T.SphereGeometry(13,16,12),m.lampshade);gl.position.set(c[0],c[1]-6,0);gl.castShadow=true;g.add(gl)})}
  else if(k==='modern_luxury'){
    var ring=new T.Mesh(new T.TorusGeometry(34,1.4,8,36),m.metal);ring.rotation.x=Math.PI/2;ring.position.set(0,135,0);g.add(ring);
    var ring2=new T.Mesh(new T.TorusGeometry(18,1.1,8,28),m.metal);ring2.rotation.x=Math.PI/2;ring2.position.set(0,148,0);g.add(ring2);
    for(i=0;i<8;i++){var a=i*Math.PI/4,bx=Math.cos(a)*34,bz=Math.sin(a)*34;Cy(g,m.metal,.4,.4,py-137,bx*.5,137,bz*.5,5).rotation.z=0;
      var bu=new T.Mesh(new T.SphereGeometry(3.2,10,8),m.lampshade);bu.position.set(bx,140,bz);g.add(bu)}
    Cy(g,m.metal,.5,.5,py-148,0,148,0,6)}
}
/* תקרה: קורות, ספוטים או מדרגה, לפי הסגנון. q: מלבן החדר בפיקסלים */
function ceilFeatures(g,q,H){
  var A=arch();if(!A||!A.ceil)return;
  var sc=S.scale,x1=q[0]*sc,x2=q[2]*sc,z1=q[1]*sc,z2=q[3]*sc,w=x2-x1,d=z2-z1,i,j,n;
  if(A.ceil==='spots'){
    var gx=Math.max(1,Math.floor(w/150)),gz=Math.max(1,Math.floor(d/150));
    for(i=0;i<gx;i++)for(j=0;j<gz;j++){var sp=new T.Mesh(new T.CylinderGeometry(5,5,.6,14),MATS.fx.spot);sp.position.set(x1+w*(i+.5)/gx,H-.4,z1+d*(j+.5)/gz);g.add(sp)}
  }else if(A.ceil==='beamsW'||A.ceil==='beamsWood'){
    if(Math.min(w,d)<170)return;
    var alongX=w<d,long=Math.max(w,d),bm=A.ceil==='beamsW'?MATS.fx.beamW:MATS.fx.wood2,bw=A.ceil==='beamsW'?15:10,bh=A.ceil==='beamsW'?17:15;
    n=Math.max(2,Math.floor(long/110));
    for(i=0;i<n;i++){var t=(i+.5)/n,b;
      if(alongX){b=new T.Mesh(new T.BoxGeometry(w,bh,bw),bm);b.position.set(x1+w/2,H-bh/2,z1+d*t)}
      else{b=new T.Mesh(new T.BoxGeometry(bw,bh,d),bm);b.position.set(x1+w*t,H-bh/2,z1+d/2)}
      b.castShadow=true;b.receiveShadow=true;g.add(b)}
  }else if(A.ceil==='tray'){
    if(Math.min(w,d)<220)return;
    var bd=24,hh=11,add=function(bw2,bd2,x,z){var b=new T.Mesh(new T.BoxGeometry(bw2,hh,bd2),MATS.ceil);b.position.set(x,H-hh/2,z);b.castShadow=true;b.receiveShadow=true;g.add(b)};
    add(w,bd,x1+w/2,z1+bd/2);add(w,bd,x1+w/2,z2-bd/2);add(bd,d-2*bd,x1+bd/2,z1+d/2);add(bd,d-2*bd,x2-bd/2,z1+d/2);
    var st2=function(bw2,bd2,x,z){var b=new T.Mesh(new T.BoxGeometry(bw2,1.2,bd2),MATS.fx.cove);b.position.set(x,H-hh-.3,z);g.add(b)};   /* תאורה סמויה בשפת המדרגה */
    st2(w-2*bd,2,x1+w/2,z1+bd+1);st2(w-2*bd,2,x1+w/2,z2-bd-1);st2(2,d-2*bd,x1+bd+1,z1+d/2);st2(2,d-2*bd,x2-bd-1,z1+d/2)
  }
}
/* ---- ריהוט ---- */
function B(g,mat,w,h,d,x,y,z){var m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);if(mat.userData.cm)boxUV(m.geometry,w,h,d,mat.userData.cm);m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m}
function Cy(g,mat,rt,rb,h,x,y,z,seg){var m=new T.Mesh(new T.CylinderGeometry(rt,rb,h,seg||16),mat);m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m}
/* חזיתות, משטח וחיפוי המטבח לכל סגנון: [חזית, משטח, חיפוי קיר] */
var KITCHEN={base:['#c4c1ba','#aaa79f','#d2cfc8'],modern_clean:['#7f878e','#f4f4f2','#dfe3e4'],mediterranean_white:['#3f84ad','#f6f3ec','#e3edf1'],
  warm_scandi:['#c39f6c','#f6f1e8','#ece3d2'],modern_luxury:['#2f3033','#ebe7df','#8f8672']};
/* שורת ארונות: גוף, פסי דלתות וידיות. y0 תחתית, h גובה, z חזית */
/* שורת ארונות מטבח. עיצוב החזית לפי הסגנון: מודרני בלי ידיות (חריץ אחיזה), ים תיכוני עם מסגרת שייקר וכפתור,
   סקנדינבי בעץ עם ידית אנכית שחורה דקה, יוקרתי עם ידית פליז ארוכה. בסיס: ידית נירוסטה אופקית */
/* [lo,hi] פחות רשימת טווחים: מחזיר את הקטעים שנשארו */
function segsMinus(lo,hi,cuts){
  var out=[[lo,hi]];
  cuts.forEach(function(c){var nx=[];out.forEach(function(sg){
    if(c[1]<=sg[0]||c[0]>=sg[1]){nx.push(sg);return}
    if(c[0]>sg[0])nx.push([sg[0],c[0]]);if(c[1]<sg[1])nx.push([c[1],sg[1]])});out=nx});
  return out;
}
/* חלונות על הקיר שמאחורי יחידת מטבח, בקואורדינטות היחידה (רק בסיבובים של 90 מעלות) */
function kitchenGaps(f,w,d){
  /* f.x/f.y ופתחי הקירות בפיקסלי תוכנית; w,d וה-gaps שמוחזרים בסנטימטרים של העולם (S.scale = ס"מ לפיקסל).
     ערבוב היחידות הזיז את הפתחים בדגם שה-scale שלו אינו 1 */
  var r=((Math.round(f.rot)%360)+360)%360;if(r%90)return [];
  var hz=r===0||r===180,sg=(r===0||r===90)?1:-1,gaps=[],k=S.scale||1,dp=d/2/k;
  /* הקיר מאחור: r=0 צפון (y קטן), 90 מזרח, 180 דרום, 270 מערב */
  var back=r===0?f.y-dp:r===90?f.x+dp:r===180?f.y+dp:f.x-dp,ctr=hz?f.x:f.y;
  MODEL.walls.forEach(function(wl){
    if((wl.h!==undefined)!==hz)return;var c=hz?wl.h:wl.v;if(Math.abs(c-back)*k>30)return;
    (wl.o||[]).forEach(function(o){if(o[0]!=='w'&&o[0]!=='s')return;
      var a=(o[1]-ctr)*sg*k,b=(o[2]-ctr)*sg*k;gaps.push([Math.min(a,b)-8,Math.max(a,b)+8])})});
  return gaps;
}
function cabRow(g,m,w,h,d,y0,zc,handleTop){
  var k=m.sk,n=Math.max(2,Math.round(w/60)),zf=zc+d/2,dw=w/n,i;
  B(g,m.kcase,w,h,d,0,y0,zc);
  for(i=1;i<n;i++)B(g,m.dark,1,h-4,.8,-w/2+dw*i,y0+2,zf);
  if(k==='modern_clean'){B(g,m.dark,w-2,1.4,1,0,y0+h-3,zf+.1);return}
  for(i=0;i<n;i++){var cx=-w/2+dw*(i+.5);
    if(k==='mediterranean_white'){
      var fw=3.2,ww=dw-6;
      B(g,m.kcase,ww,fw,1,cx,y0+4,zf+.5);B(g,m.kcase,ww,fw,1,cx,y0+h-4-fw,zf+.5);
      B(g,m.kcase,fw,h-8-2*fw,1,cx-ww/2+fw/2,y0+4+fw,zf+.5);B(g,m.kcase,fw,h-8-2*fw,1,cx+ww/2-fw/2,y0+4+fw,zf+.5);
      Cy(g,m.steel,1.5,1.5,2.4,cx+dw/2-9,handleTop?y0+h-14:y0+12,zf+1.4,12).rotation.x=Math.PI/2}
    else if(k==='warm_scandi')B(g,m.dark,1.1,Math.min(18,h*.3),1.6,cx+dw/2-6,y0+(handleTop?h-26:8),zf+.9);
    else if(k==='modern_luxury')B(g,m.metal,1.2,Math.min(h*.5,40),2.2,cx+dw/2-5,y0+(handleTop?h*.3:h*.18),zf+1);
    else B(g,m.steel,Math.min(26,dw-14),1.6,2.4,cx,handleTop?y0+h-9:y0+7,zf+1.2)}
}
/* טקסטורת עץ: סיבים לאורך ה-u. נשמרת במטמון לפי צבע, כי rebuild רץ בכל שינוי סגנון */
var woodCache={};
function woodTex(hex){
  if(woodCache[hex])return woodCache[hex];
  var cv=document.createElement('canvas');cv.width=256;cv.height=256;var c=cv.getContext('2d');
  c.fillStyle=hex;c.fillRect(0,0,256,256);
  var seed=7;var rnd=function(){seed=(seed*16807)%2147483647;return seed/2147483647};
  for(var i=0;i<110;i++){
    var y=rnd()*256,dark=rnd()>.35;c.strokeStyle=dark?'rgba(40,24,10,'+(0.03+rnd()*.06)+')':'rgba(255,240,215,'+(0.03+rnd()*.07)+')';
    c.lineWidth=.6+rnd()*2.2;c.beginPath();c.moveTo(0,y);
    var amp=rnd()*5;c.bezierCurveTo(85,y+amp,170,y-amp,256,y);c.stroke();
  }
  var t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  woodCache[hex]=t;return t;
}
/* קופסה מעוגלת: כריות, מזרנים, פינות רכות. r רדיוס הפינה בס"מ */
function R(g,mat,w,h,d,x,y,z,r){
  r=Math.max(.4,Math.min(r==null?3:r,w/2-.2,d/2-.2,h/2-.1));
  var b=r*.6,hw=w/2-b,hd=d/2-b,rr=Math.max(.2,r-b),s=new T.Shape();
  s.moveTo(-hw+rr,-hd);s.lineTo(hw-rr,-hd);s.quadraticCurveTo(hw,-hd,hw,-hd+rr);s.lineTo(hw,hd-rr);s.quadraticCurveTo(hw,hd,hw-rr,hd);
  s.lineTo(-hw+rr,hd);s.quadraticCurveTo(-hw,hd,-hw,hd-rr);s.lineTo(-hw,-hd+rr);s.quadraticCurveTo(-hw,-hd,-hw+rr,-hd);
  var geo=new T.ExtrudeGeometry(s,{depth:Math.max(.1,h-2*b),bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:2,curveSegments:4});
  geo.rotateX(-Math.PI/2);geo.center();
  var m=new T.Mesh(geo,mat);m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
}
/* לוח עץ: קופסה שה-UV שלה לפי המידות, כדי שהסיבים יהיו באותו גודל בכל רהיט (חזרה כל 120 ס"מ) */
function W(g,mat,w,h,d,x,y,z){
  var geo=new T.BoxGeometry(w,h,d),uv=geo.attributes.uv,dim=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
  for(var f=0;f<6;f++)for(var i=0;i<4;i++){var k=f*4+i;uv.setXY(k,uv.getX(k)*dim[f][0]/120,uv.getY(k)*dim[f][1]/120)}
  var m=new T.Mesh(geo,mat);m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
}
var CORNERS=[[-1,-1],[1,-1],[-1,1],[1,1]];
var texMisc={};
function marbleTex(){
  if(texMisc.marble)return texMisc.marble;
  var cv=document.createElement('canvas');cv.width=256;cv.height=256;var c=cv.getContext('2d');
  c.fillStyle='#f1eee9';c.fillRect(0,0,256,256);
  var seed=11,rnd=function(){seed=(seed*16807)%2147483647;return seed/2147483647};
  for(var i=0;i<16;i++){c.strokeStyle='rgba(90,90,96,'+(0.1+rnd()*.22)+')';c.lineWidth=.5+rnd()*1.4;c.beginPath();
    var x=rnd()*256,y=rnd()*256;c.moveTo(x,y);for(var j=0;j<5;j++){x+=(rnd()-.3)*70;y+=(rnd()-.5)*60;c.lineTo(x,y)}c.stroke()}
  var t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;t.wrapS=t.wrapT=T.RepeatWrapping;texMisc.marble=t;return t;
}
/* דוגמת השטיח לפי סגנון: מסגרת (מודרני), פסים (ים תיכוני), מעוינים (סקנדינבי), מסגרת כפולה (יוקרתי) */
function rugTex(k,base,acc){
  var key='rug'+k+base+acc;if(texMisc[key])return texMisc[key];
  var cv=document.createElement('canvas');cv.width=256;cv.height=256;var c=cv.getContext('2d'),i;
  c.fillStyle=base;c.fillRect(0,0,256,256);
  if(k==='mediterranean_white'){c.fillStyle=acc;c.globalAlpha=.6;for(i=0;i<7;i++)c.fillRect(0,14+i*36,256,i%2?5:13);c.globalAlpha=1}
  else if(k==='warm_scandi'){c.strokeStyle='rgba(255,255,255,.75)';c.lineWidth=3;for(i=-8;i<16;i++){c.beginPath();c.moveTo(i*32,0);c.lineTo(i*32+256,256);c.stroke();c.beginPath();c.moveTo(i*32+256,0);c.lineTo(i*32,256);c.stroke()}}
  else if(k==='modern_luxury'){c.fillStyle='rgba(0,0,0,.22)';c.fillRect(26,26,204,204);c.strokeStyle=acc;c.lineWidth=5;c.strokeRect(10,10,236,236);c.lineWidth=2;c.strokeRect(20,20,216,216)}
  else{c.strokeStyle='rgba(0,0,0,.2)';c.lineWidth=4;c.strokeRect(14,14,228,228)}
  var t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;texMisc[key]=t;return t;
}
/* עלה ארוך ומחודד שיוצא מנקודה: tilt הטיה מהאנך, ang הכיוון */
function blade(g,mat,x,y,z,len,tilt,ang,wd){
  var geo=new T.CylinderGeometry(.2,wd,len,5);geo.translate(0,len/2,0);
  var m=new T.Mesh(geo,mat);m.scale.z=.3;m.rotation.order='YXZ';m.rotation.y=ang;m.rotation.x=tilt;m.position.set(x,y,z);m.castShadow=true;g.add(m);return m;
}
/* שלוש רגליים נוטות לשולחן או למעמד עגול */
function tripod(g,mat,rad,h,r0,r1,splay){for(var i=0;i<3;i++){var a=i*2.094+.5,l=Cy(g,mat,r0,r1,h,Math.sin(a)*rad,0,Math.cos(a)*rad,8);l.rotation.z=-Math.sin(a)*splay;l.rotation.x=Math.cos(a)*splay}}
/* ארבע רגליים מחודדות, נוטות מעט החוצה */
function legs(g,mat,w,d,h,inset,r0,r1,splay){
  CORNERS.forEach(function(c){var l=Cy(g,mat,r0,r1,h,c[0]*(w/2-inset),0,c[1]*(d/2-inset),10);
    if(splay){l.rotation.z=-c[0]*splay;l.rotation.x=c[1]*splay}});
}
function leaves(g,m,list){list.forEach(function(c,i){var s=new T.Mesh(new T.IcosahedronGeometry(c[3],1),i%2?m.green2:m.green);
  s.position.set(c[0],c[1],c[2]);s.scale.y=.82;s.castShadow=true;s.receiveShadow=false;g.add(s)})}
function books(g,m,x,y,z,rot){var a=R(g,m.accent,24,3,17,x,y,z,.8);a.rotation.y=rot;var b=R(g,m.white,21,2.6,15,x+1,y+3,z,.8);b.rotation.y=rot+.25}
/* גוף ספה. o: r רדיוס הפינות, arm רוחב משענת, armH גובהה, legH גובה הרגליים (0 = חצאית עד הרצפה),
   legMat, box (רגל מרובעת), splay (נטייה) */
function sofaBody(g,m,w,d,n,o){
  o=o||{};var r=o.r||5,aw=o.arm||17,lh=o.legH==null?9:o.legH,ah=o.armH||61;
  if(lh>0){if(o.box)CORNERS.forEach(function(c){B(g,o.legMat||m.dark,3,lh,3,c[0]*(w/2-6),0,c[1]*(d/2-6))});
    else legs(g,o.legMat||m.dark,w,d,lh,7,2.2,1.5,o.splay||0)}
  R(g,m.fabric,w,31-lh,d,0,lh,0,r);
  [-1,1].forEach(function(s){R(g,m.fabric,aw,ah-lh-2,d,s*(w/2-aw/2),lh+2,0,Math.min(r+2,aw/2-1))});
  R(g,m.fabric,w-2*aw+4,52,18,0,26,-d/2+9,r+2);
  var cw=(w-2*aw-2)/n;
  for(var i=0;i<n;i++){var x=-w/2+aw+1+cw*(i+.5);
    R(g,m.cushion,cw-1.6,14,d-30,x,31,9,r);
    var bc=R(g,m.cushion,cw-3,34,14,x,45,-d/2+25,r+1);bc.rotation.x=-.16}
}
function sofaOpt(m){return {
  modern_clean:{r:2.5,arm:12,armH:56,legH:12,legMat:m.metal,box:true},
  mediterranean_white:{r:8,arm:20,armH:60,legH:0},
  warm_scandi:{r:6,arm:14,armH:58,legH:14,legMat:m.wood2,splay:.12},
  modern_luxury:{r:6,arm:22,armH:76,legH:8,legMat:m.metal}
}[m.sk]||{}}
function pillow(g,mat,x,z,s,tz){var p=R(g,mat,s,s-2,11,x,47,z,5);p.rotation.x=-.3;p.rotation.z=tz;return p}
var BUILD={
  bed2:function(g,m,w,d){bed(g,m,w,d,2)},bed1:function(g,m,w,d){bed(g,m,w,d,1)},
  sofa:function(g,m,w,d){
    var o=sofaOpt(m),aw=o.arm||17,k=m.sk,z=-d/2+36;
    sofaBody(g,m,w,d,Math.max(2,Math.round((w-36)/72)),o);
    pillow(g,m.accent,-w/2+aw+22,z,38,.12);
    if(k!=='modern_clean')pillow(g,m.white,w/2-aw-20,z,34,-.1);
    if(k==='mediterranean_white'){pillow(g,m.accent,w/2-aw-48,z+3,30,.2);pillow(g,m.white,-w/2+aw+52,z+3,30,-.15)}
    if(k==='warm_scandi'){R(g,m.accent,aw+3,1.8,d*.55,w/2-aw/2,58,6,.8);R(g,m.accent,1.8,26,d*.55,w/2+.6,33,6,.8)}   /* שמיכה על המשענת */
    if(k==='modern_luxury')[-1,1].forEach(function(s){var c=Cy(g,m.fabric,10,10,d,s*(w/2-aw/2),0,0,14);c.rotation.x=Math.PI/2;c.position.y=74});  /* משענת מגולגלת */
  },
  arm:function(g,m,w,d){var o=Object.assign({},sofaOpt(m));o.arm=Math.min(o.arm||17,14);sofaBody(g,Object.assign({},m,{fabric:m.accent,cushion:m.accent}),w,d,1,o)},
  coffee:function(g,m,w,d){
    var k=m.sk;
    if(k==='modern_clean'){W(g,m.wood,w,3,d,0,35,0);CORNERS.forEach(function(c){B(g,m.metal,2.5,35,2.5,c[0]*(w/2-3),0,c[1]*(d/2-3))});
      B(g,m.metal,w-6,2,2,0,6,d/2-3);B(g,m.metal,w-6,2,2,0,6,-d/2+3)}
    else if(k==='mediterranean_white'){W(g,m.wood,w,6,d,0,32,0);CORNERS.forEach(function(c){W(g,m.wood2,7,32,7,c[0]*(w/2-8),0,c[1]*(d/2-8))});R(g,m.rattan,w-22,2,d-22,0,10,0,1)}
    else if(k==='modern_luxury'){W(g,m.marble,w,4,d,0,34,0);CORNERS.forEach(function(c){B(g,m.metal,2.5,34,2.5,c[0]*(w/2-4),0,c[1]*(d/2-4))});
      B(g,m.metal,w-8,2,2,0,0,d/2-4);B(g,m.metal,w-8,2,2,0,0,-d/2+4);B(g,m.metal,2,2,d-8,w/2-4,0,0);B(g,m.metal,2,2,d-8,-w/2+4,0,0)}
    else{W(g,m.wood,w,3.5,d,0,36,0);W(g,m.wood,w-16,2,d-16,0,13,0);legs(g,m.wood2,w,d,36,6,1.8,1.2,.08)}
    /* גובה פני השולחן, לספרים ולקערה */
    var top={modern_clean:38,mediterranean_white:38,modern_luxury:38}[k]||39.5;
    books(g,m,-w*.2,top,0,.2);Cy(g,m.pot,10,6,6,w*.22,top,-2,20)},
  coffeeR:function(g,m,w){
    var k=m.sk,r=w/2;
    if(k==='mediterranean_white'){Cy(g,m.rattan,r-3,r-3,33,0,0,0,28);Cy(g,m.wood,r,r,4,0,33,0,36)}
    else if(k==='modern_luxury'){Cy(g,m.marble,r,r,4,0,35,0,36);tripod(g,m.metal,r*.6,35,1.4,1.4,0);Cy(g,m.metal,r*.62,r*.62,1.5,0,0,0,28)}
    else if(k==='modern_clean'){Cy(g,m.wood,r,r,3,0,36,0,36);Cy(g,m.metal,2.5,2.5,34,0,2,0,10);Cy(g,m.metal,r*.6,r*.6,2,0,0,0,24)}
    else{Cy(g,m.wood,r,r,3.5,0,36,0,36);tripod(g,m.wood2,r*.62,36,1.8,1.2,.16)}
    books(g,m,-6,39.5,4,.5)},
  table:function(g,m,w,d){
    var k=m.sk;
    if(k==='modern_clean'){
      W(g,m.wood,w,3,d,0,72,0);
      [-1,1].forEach(function(s){var x=s*(w/2-20);B(g,m.metal,4,72,4,x,0,d/2-8);B(g,m.metal,4,72,4,x,0,-d/2+8);B(g,m.metal,4,4,d-16,x,68,0);B(g,m.metal,4,3,d-16,x,0,0)});
      Cy(g,m.pot,11,7,5,0,75,0,24)}
    else if(k==='mediterranean_white'){
      W(g,m.wood,w,6,d,0,69,0);CORNERS.forEach(function(c){W(g,m.wood2,9,69,9,c[0]*(w/2-14),0,c[1]*(d/2-12))});
      W(g,m.wood2,w-37,6,6,0,18,0);W(g,m.wood2,6,6,d-33,w/2-14,18,0);W(g,m.wood2,6,6,d-33,-w/2+14,18,0);
      Cy(g,m.pot,7,9,20,0,75,0,16);Cy(g,m.pot,4,6,6,0,95,0,16);leaves(g,Object.assign({},m,{green:m.olive,green2:m.green}),[[0,120,0,11],[-8,112,4,8],[8,113,-4,9]])}
    else if(k==='modern_luxury'){
      W(g,m.marble,w,5,d,0,70,0);var pd=Math.min(d-36,48);
      [-1,1].forEach(function(s){var x=s*w*.27;R(g,m.dark,46,64,pd,x,6,0,6);B(g,m.metal,50,3,pd+4,x,3,0);B(g,m.metal,54,3,pd+8,x,0,0)});
      Cy(g,m.metal,7,5,3,0,75,0,20);Cy(g,m.pot,5,7,18,0,78,0,16);leaves(g,m,[[0,106,0,10],[-6,100,3,7],[6,101,-3,7]])}
    else{
      W(g,m.wood,w,4,d,0,71,0);
      W(g,m.wood2,w-26,7,2.5,0,64,d/2-13);W(g,m.wood2,w-26,7,2.5,0,64,-d/2+13);W(g,m.wood2,2.5,7,d-26,w/2-13,64,0);W(g,m.wood2,2.5,7,d-26,-w/2+13,64,0);
      legs(g,m.wood2,w,d,71,11,3.4,2.2,.05);
      if(w>=150){Cy(g,m.pot,5,7,22,0,75,0,16);leaves(g,m,[[0,106,0,10],[-7,100,3,8],[7,101,-3,8]])}}
  },
  otable:function(g,m,w,d){W(g,m.wood,w,4,d,0,71,0);legs(g,m.dark,w,d,71,10,2.6,2.6,0)},
  chair:function(g,m,w,d){
    var k=m.sk,bk;
    if(k==='modern_clean'){
      CORNERS.forEach(function(c){B(g,m.metal,2,44,2,c[0]*(w/2-4),0,c[1]*(d/2-4))});
      R(g,m.fabric,w-3,7,d-3,0,43,1,3);bk=R(g,m.fabric,w-5,36,5,0,52,-d/2+3.5,2.5);bk.rotation.x=-.1}
    else if(k==='mediterranean_white'){
      /* מסגרת עץ, מושב וגב קלועים */
      CORNERS.forEach(function(c){W(g,m.wood2,3.5,c[1]<0?90:44,3.5,c[0]*(w/2-3),0,c[1]*(d/2-3))});
      R(g,m.rattan,w-4,4,d-4,0,43,0,1.5);B(g,m.wood2,w-6,5,2.5,0,85,-d/2+3);B(g,m.rattan,w-9,27,1.2,0,57,-d/2+3);B(g,m.wood2,w-6,3,2.5,0,54,-d/2+3)}
    else if(k==='modern_luxury'){
      /* כיסא קטיפה עם גב גבוה, ידיות ורגליים עם קצה פליז */
      legs(g,m.dark,w,d,40,5,1.6,1.1,0);CORNERS.forEach(function(c){Cy(g,m.metal,1.25,1.15,6,c[0]*(w/2-5),0,c[1]*(d/2-5),8)});
      R(g,m.accent,w,10,d,0,40,0,4);bk=R(g,m.accent,w,50,8,0,46,-d/2+5,5);bk.rotation.x=-.1;
      [-1,1].forEach(function(s){R(g,m.accent,6,15,d-12,s*(w/2-3),50,3,2.5)})}
    else{
      /* כיסא עץ: מושב וגב מעץ, רגליים נוטות וכרית מושב */
      legs(g,m.wood2,w,d,44,5,1.7,1.1,.09);R(g,m.woodP,w-3,4,d-3,0,43,1,2);
      [-1,1].forEach(function(s){Cy(g,m.wood2,1.1,1.1,24,s*(w/2-9),46,-d/2+4,6)});
      bk=R(g,m.woodP,w-2,17,3.5,0,66,-d/2+3,2);bk.rotation.x=-.12;
      R(g,m.cushion,w-9,2.5,d-9,0,47,1,1.2)}
  },
  ochair:function(g,m,w,d){BUILD.chair(g,Object.assign({},m,{sk:'out',woodP:m.white,cushion:m.white,wood2:m.dark}),w,d)},
  wardrobe:function(g,m,w,d){
    var k=m.sk;
    B(g,m.dark,w-2,8,d-5,0,0,-1);B(g,m.ward,w,222,d-2,0,8,-1);
    var n=Math.max(2,Math.round(w/50)),dw=w/n;
    for(var i=0;i<n;i++){var x=-w/2+dw*(i+.5),zf=d/2;
      B(g,k==='warm_scandi'?m.wood:k==='modern_luxury'?m.dark:m.ward,dw-1.2,218,2,x,10,zf-1);   /* דלת בולטת, והרווח ביניהן הוא הצל */
      if(k==='modern_clean')B(g,m.dark,.8,214,.8,x+dw/2-.6,12,zf+.1);
      else if(k==='mediterranean_white'){var fw=4,ww=dw-8;
        B(g,m.ward,ww,fw,1,x,18,zf+.5);B(g,m.ward,ww,fw,1,x,218-fw,zf+.5);B(g,m.ward,fw,196-2*fw,1,x-ww/2+fw/2,18+fw,zf+.5);B(g,m.ward,fw,196-2*fw,1,x+ww/2-fw/2,18+fw,zf+.5);
        Cy(g,m.steel,1.6,1.6,2.6,x+(i%2?-1:1)*(dw/2-8),105,zf+1.6,12).rotation.x=Math.PI/2}
      else if(k==='warm_scandi')B(g,m.dark,1.2,40,1.8,x+(i%2?-1:1)*(dw/2-5),95,zf+.9);
      else if(k==='modern_luxury'){B(g,m.mirror,dw-14,170,.6,x,30,zf+.1);B(g,m.metal,1.4,70,2.6,x+(i%2?-1:1)*(dw/2-4),95,zf+1)}
      else B(g,m.steel,1.4,60,2.4,x+(i%2?-1:1)*(dw/2-5),95,zf+1)}
  },
  desk:function(g,m,w,d){
    W(g,m.wood,w,3.5,d,0,72,0);B(g,m.dark,3,72,3,-w/2+5,0,d/2-5);B(g,m.dark,3,72,3,-w/2+5,0,-d/2+5);
    W(g,m.wood2,38,56,d-6,w/2-21,14,0);B(g,m.dark,38,.8,.8,w/2-21,42,d/2-2.6);B(g,m.steel,14,1.4,2,w/2-21,58,d/2-2);B(g,m.steel,14,1.4,2,w/2-21,30,d/2-2);
    B(g,m.tvscreen,56,32,2.2,-8,88,-d/2+13);B(g,m.dark,3,13,3,-8,75.5,-d/2+14);B(g,m.dark,20,1.2,13,-8,75.5,-d/2+14);
    B(g,m.dark,40,1.4,13,-8,75.5,d/2-18)},
  tv:function(g,m,w,d){
    var k=m.sk,top=46,n=Math.max(3,Math.round(w/55)),i;
    if(k==='modern_clean'){
      /* מזנון צף: גוף תלוי בלי רגליים ובלי ידיות, ומדף עץ דק מעליו */
      B(g,m.ward,w,30,d,0,22,0);for(i=1;i<n;i++)B(g,m.dark,.8,26,.8,-w/2+w*i/n,24,d/2);W(g,m.wood,w+2,2.5,d+1,0,52,.5);top=54.5}
    else if(k==='mediterranean_white'){
      CORNERS.forEach(function(c){W(g,m.wood2,5,14,5,c[0]*(w/2-6),0,c[1]*(d/2-6))});W(g,m.wood,w,36,d,0,14,0);
      for(i=0;i<n;i++){var x=-w/2+w*(i+.5)/n;B(g,m.rattan,w/n-10,24,.8,x,20,d/2+.2);Cy(g,m.steel,1.2,1.2,1.5,x+w/n/2-8,32,d/2+.5,8).rotation.x=Math.PI/2}
      top=50}
    else if(k==='modern_luxury'){
      CORNERS.forEach(function(c){Cy(g,m.metal,1.5,1.1,12,c[0]*(w/2-8),0,c[1]*(d/2-7),8)});
      B(g,m.dark,w,32,d,0,12,0);for(i=1;i<n;i++)B(g,m.metal,.8,28,.8,-w/2+w*i/n,14,d/2+.2);B(g,m.metal,w-8,1.2,1,0,40,d/2+.3);
      W(g,m.marble,w+2,3,d+1,0,44,.5);top=47}
    else{
      legs(g,m.wood2,w,d,12,8,1.8,1.3,.08);W(g,m.wood,w,34,d,0,12,0);
      for(i=1;i<n;i++)B(g,m.dark,.8,30,.8,-w/2+w*i/n,14,d/2);
      for(i=0;i<n;i++)B(g,m.steel,10,1.2,1.6,-w/2+w*(i+.5)/n,39,d/2+.8)}
    var sw=Math.min(w*.7,150),sh=sw*.5625;
    B(g,m.dark,sw+2.4,sh+2.4,2.4,0,top+36,-d/2+2.2);B(g,m.tvscreen,sw,sh,1,0,top+37.2,-d/2+3.6);
    R(g,m.dark,Math.min(90,sw*.6),6,8,0,top,-d/2+12,2);
    if(w>=140){books(g,m,w/2-22,top,2,.15);var px=-w/2+18;Cy(g,m.pot,6,5,10,px,top,2,16);leaves(g,m,[[px,top+20,2,9],[px-5,top+15,5,7],[px+5,top+16,0,7]])}
  },
  island:function(g,m,w,d){
    var k=m.sk,py=Math.min(S.ceil-6,240),i,sx;
    B(g,m.dark,w-8,10,d-10,0,0,0);cabRow(g,m,w,78,d,10,0,true);B(g,m.ktop,w+6,4,d+26,0,88,10);
    if(k==='modern_luxury')[-1,1].forEach(function(s2){B(g,m.ktop,4,88,d+2,s2*(w/2+1),0,0)});   /* צדי שיש נופלים */
    for(i=0;i<3;i++){sx=-w*.3+i*w*.3;Cy(g,m.steel,2,2,62,sx,0,d/2+34,8);Cy(g,m.wood,17,17,5,sx,62,d/2+34,18);Cy(g,m.steel,14,14,1.5,sx,0,d/2+34,16)}
    /* שלוש מנורות תלויות מעל האי: צורת הכיפה לפי הסגנון */
    for(i=0;i<3;i++){sx=-w*.3+i*w*.3;var drop=py-165;
      Cy(g,m.dark,.35,.35,drop,sx,165,5,6);
      if(k==='mediterranean_white'){var dm=new T.Mesh(new T.SphereGeometry(14,18,10,0,Math.PI*2,0,Math.PI/2),m.dome);dm.position.set(sx,150,5);dm.castShadow=true;g.add(dm)}
      else if(k==='warm_scandi'||k==='modern_luxury'){var gl=new T.Mesh(new T.SphereGeometry(10,16,12),k==='modern_luxury'?m.metal:m.lampshade);gl.position.set(sx,155,5);gl.castShadow=true;g.add(gl)}
      else Cy(g,m.metal,6.5,6.5,22,sx,142,5,20)}
  },
  kitchen:function(g,m,w,d,gaps){
    /* תחתונים: צוקל שקוע, ארונות, משטח עם בליטה */
    B(g,m.dark,w,10,d-6,0,0,-3);cabRow(g,m,w,76,d,10,0,true);B(g,m.ktop,w,4,d+3,0,86,1.5);
    /* חיפוי קיר בין המשטח לעליונים, ועליונים: לא מול חלון (בתוכנית החלון מעל הכיור/הדלפק).
       gaps הם טווחי חלון בקואורדינטות היחידה; מה שנשאר בין הטווחים נבנה כקטעים נפרדים */
    segsMinus(-w/2,w/2,gaps||[]).forEach(function(sg){var sw=sg[1]-sg[0];if(sw<30)return;
      var u=new T.Group();u.position.x=(sg[0]+sg[1])/2;g.add(u);
      B(u,m.ksplash,sw,60,1.5,0,90,-d/2+.8);cabRow(u,m,sw,72,35,150,-d/2+17.5,false)});
    /* כיריים: זכוכית שחורה וארבע להבות */
    var hx=-w*.24;B(g,m.hob,60,1,50,hx,90,0);
    [[-14,-11],[14,-11],[-14,12],[14,12]].forEach(function(c){Cy(g,m.steel,8,8,.6,hx+c[0],91,c[1],20)});
    /* כיור נירוסטה וברז */
    var sx=w*.2;B(g,m.steel,56,1,42,sx,90,2);B(g,m.dark,48,.6,34,sx,91,2);
    Cy(g,m.steel,1.6,1.6,30,sx,90,-d/2+8,8);B(g,m.steel,2.4,2.4,18,sx,119,-d/2+16);
  },
  rug:function(g,m,w,d){B(g,m.rug2,w,1,d,0,0.3,0);var t=new T.Mesh(new T.PlaneGeometry(w-2,d-2),m.rugTop);t.rotation.x=-Math.PI/2;t.position.y=1.45;t.receiveShadow=true;g.add(t)},
  plant:function(g,m){
    var k=m.sk,i,a;
    if(k==='modern_clean'){
      /* עציץ בטון גלילי ולשון חמות: עלים זקופים */
      Cy(g,m.pot,13,13,40,0,0,0,24);Cy(g,m.dark,11.5,11.5,1,0,39.5,0,20);
      for(i=0;i<9;i++){a=i*2.4;blade(g,i%2?m.leafD:m.green,Math.sin(a)*5,40,Math.cos(a)*5,52+(i*13)%34,.1+(i%3)*.07,a,3.4)}}
    else if(k==='mediterranean_white'){
      /* כד טרקוטה ועץ זית */
      Cy(g,m.pot,17,12,32,0,0,0,20);Cy(g,m.pot,18.5,18.5,4,0,30,0,20);Cy(g,m.dark,16,16,1,0,33.5,0,20);
      var tr=Cy(g,m.wood2,1.6,2.6,78,2,34,0,8);tr.rotation.z=-.06;
      leaves(g,Object.assign({},m,{green:m.olive,green2:m.leafD}),[[4,128,0,15],[-9,118,7,11],[15,120,-6,12],[2,112,-13,10],[-4,140,-3,11],[11,136,9,10],[-13,131,-7,9]])}
    else if(k==='modern_luxury'){
      /* עציץ שחור גבוה עם טבעת פליז, ודקל */
      Cy(g,m.pot,12,9,48,0,0,0,24);Cy(g,m.metal,12.4,12.2,2.2,0,43,0,24);
      for(i=0;i<11;i++){a=i*2.25;blade(g,i%2?m.leafD:m.green,0,48,0,58+(i*17)%30,.25+(i%4)*.22,a,2.6)}}
    else{
      /* עציץ לבן על מעמד עץ, ועלים עגולים */
      tripod(g,m.wood2,9,22,1.4,1,.14);Cy(g,m.pot,15,12,26,0,18,0,20);Cy(g,m.dark,13.5,13.5,1,0,43.5,0,18);Cy(g,m.wood2,1.6,2.2,40,0,44,0,8);
      leaves(g,m,[[0,104,0,24],[-14,90,8,17],[15,92,-6,16],[4,82,-14,14],[-6,116,-4,15],[10,110,10,13]])}
  },
  lamp:function(g,m){Cy(g,m.dark,14,14,2.5,0,0,0,20);Cy(g,m.steel,1.3,1.3,150,0,2.5,0,8);Cy(g,m.lampshade,17,24,30,0,150,0,20)},
  tub:function(g,m,w,d){R(g,m.white,w,56,d,0,0,0,12);R(g,m.ksplash,w-14,1,d-14,0,55.5,0,8);
    Cy(g,m.steel,1.6,1.6,18,w/2-12,56,0,8);B(g,m.steel,12,2.2,2.2,w/2-17,72,0)},
  toilet:function(g,m,w,d){
    /* אחורה = -z (הקיר). מיכל, בסיס, קערה אליפטית, מושב ומכסה, וכפתור שטיפה */
    R(g,m.white,38,40,17,0,42,-d/2+9,3);B(g,m.steel,10,1.5,5,0,82,-d/2+9);
    B(g,m.white,28,42,18,0,0,-d/2+12);
    var bowl=Cy(g,m.white,17,13,40,0,0,2,28);bowl.scale.z=1.35;
    var seat=Cy(g,m.top,18.5,18.5,3,0,40,2,28);seat.scale.z=1.35;
    var lid=Cy(g,m.white,17.5,17.5,2,0,43,2,28);lid.scale.z=1.3;
  },
  shower:function(g,m,w,d){
    B(g,m.white,w,5,d,0,0,0);
    var s1=B(g,m.sglass,w,200,1.5,0,5,d/2-1);var s2=B(g,m.sglass,1.5,200,d,w/2-1,5,0);s1.castShadow=false;s2.castShadow=false;
    B(g,m.steel,w,3,2.5,0,203,d/2-1);B(g,m.steel,2.5,3,d,w/2-1,203,0);
    Cy(g,m.steel,1.2,1.2,150,-w/2+8,5,-d/2+8,6);Cy(g,m.steel,8,8,2,-w/2+8,152,-d/2+14,16);
  },
  sink:function(g,m,w,d){
    /* ארון תלוי מעץ, משטח, כיור מונח, ברז ומראה (משקפת חדר, envRoom) */
    W(g,m.wood,w,50,d-3,0,30,-1.5);B(g,m.dark,w-6,.8,.8,0,55,d/2-2.6);R(g,m.white,w+2,4,d,0,80,0,1.5);
    var bs=Cy(g,m.white,15,11,9,0,84,3,24);bs.scale.z=.82;var hole=Cy(g,m.ksplash,12.5,12.5,.5,0,92.8,3,24);hole.scale.z=.82;
    Cy(g,m.steel,1.3,1.3,20,0,84,-d/2+5,8);B(g,m.steel,2,2,11,0,103,-d/2+10);
    B(g,m.mirror,w-4,74,.8,0,112,-d/2+1)},   /* מראה בלי מסגרת כהה: מלבן ממוסגר בשחור נראה כחלון */
  osofa:function(g,m,w,d){BUILD.sofa(g,Object.assign({},m,{sk:'out',fabric:m.wood,cushion:m.white,accent:m.accent}),w,d)},
  lounger:function(g,m,w,d){W(g,m.wood,w,22,d,0,0,0);R(g,m.white,w-6,7,d-6,0,22,0,3);var b=R(g,m.white,w-6,7,70,0,38,-d/2+18,3);b.rotation.x=-0.75},
  /* בריכה: מסגרת אבן מוגבהת סביב מים כחולים, ומדרגת כניסה בהירה בצד הדרומי (+z). לא שקועה ברצפה: הרצפה אינה נחתכת */
  pool:function(g,m,w,d){
    var c=22,iw=w-2*c,id=d-2*c;
    B(g,m.coping,w,4,c,0,0,-d/2+c/2);B(g,m.coping,w,4,c,0,0,d/2-c/2);
    B(g,m.coping,c,4,id,-w/2+c/2,0,0);B(g,m.coping,c,4,id,w/2-c/2,0,0);
    B(g,m.water,iw,2.6,id,0,.4,0);
    B(g,m.waterShallow,iw,3,id*.2,0,.4,id/2-id*.1);
  },
  umbrella:function(g,m,w){Cy(g,m.dark,2.5,2.5,230,0,0,0,8);Cy(g,m.white,3,w/2,30,0,205,0,20);Cy(g,m.accent,w/2.05,w/2.05,.6,0,206,0,20)},
  planter:function(g,m,w,d){B(g,m.dark,w,45,d,0,0,0);var L=[];for(var i=0;i<4;i++)L.push([-w/2+w*(i+.5)/4,62+(i%2)*4,0,19]);leaves(g,m,L)}
};
function person(g,m,h,sw){
  var legH=h*.47,torsoH=h*.31,headR=h*.066,neck=h*.03,lw=sw*.15;
  Cy(g,m.pLeg,lw*.6,lw*.45,legH,-sw*.2,0,0,10);Cy(g,m.pLeg,lw*.6,lw*.45,legH,sw*.2,0,0,10);
  var t=Cy(g,m.pTop,sw*.42,sw*.34,torsoH,0,legH,0,14);t.scale.z=.55;
  Cy(g,m.pSkin,3.3,2.6,torsoH*1.02,-sw*.5,legH+torsoH*.0,0,8);Cy(g,m.pSkin,3.3,2.6,torsoH*1.02,sw*.5,legH+torsoH*.0,0,8);
  Cy(g,m.pSkin,4.2,4.2,neck*1.3,0,legH+torsoH,0,8);
  var hd=new T.Mesh(new T.SphereGeometry(headR,14,10),m.pSkin);hd.position.set(0,legH+torsoH+neck+headR,0);hd.castShadow=true;g.add(hd);
}
/* מנורה מעל שולחן האוכל: מעטפת, כדי לא לגעת בארבעת ענפי הסגנון של השולחן */
(function(){var base=BUILD.table;BUILD.table=function(g,m,w,d){base(g,m,w,d);if(w>=140&&m.sk&&m.sk!=='base')diningLight(g,m,w,d)}})();
BUILD.personM=function(g,m){person(g,m,178,50)};BUILD.personF=function(g,m){person(g,m,165,42)};BUILD.child=function(g,m){person(g,m,125,32)};
/* גב המיטה לפי הסגנון: מודרני פנל עץ נמוך, ים תיכוני קש מקושת, סקנדינבי שלבי עץ אנכיים, יוקרתי פנל מרופד גבוה עם מסגרת וכפתורי פליז */
function headboard(g,m,w,d){
  var k=m.sk,z=-d/2-4.5,i,c;
  if(k==='modern_clean')W(g,m.wood,w+6,82,5,0,0,z);
  else if(k==='mediterranean_white'){R(g,m.rattan,w+8,118,6,0,0,z,26);R(g,m.white,w-14,60,2,0,34,z+3.6,5)}
  else if(k==='warm_scandi'){B(g,m.wood2,w+8,92,3,0,0,z-.5);c=Math.round((w+4)/9);for(i=0;i<c;i++)B(g,m.wood,5,98,3,-(w+4)/2+(w+4)*(i+.5)/c,0,z+1.8)}
  else if(k==='modern_luxury'){
    R(g,m.accent,w+16,128,10,0,0,z,5);B(g,m.metal,w+16.6,2,10.6,0,126,z);B(g,m.metal,2,128,10.6,-w/2-8,0,z);B(g,m.metal,2,128,10.6,w/2+8,0,z);
    c=Math.max(3,Math.round(w/24));for(i=0;i<c;i++)[44,72,100].forEach(function(y){var b=Cy(g,m.metal,1.4,1.4,1.2,-w/2+4+(w-8)*(i+.5)/c,y,z+5.4,10);b.rotation.x=Math.PI/2})}
  else R(g,m.accent,w+10,105,9,0,0,z,4);
}
/* שידת לילה צמודה למיטה, בגובה המזרן, עם מנורה קטנה. הסגנון קובע את הרגליים והחומר */
function nightstand(g,m,x,z){
  var k=m.sk;
  if(k==='modern_clean')B(g,m.ward,38,22,34,x,30,z);
  else if(k==='mediterranean_white'){CORNERS.forEach(function(c){Cy(g,m.wood2,1.8,1.4,24,x+c[0]*15,0,z+c[1]*13,8)});W(g,m.rattan,38,30,34,x,24,z)}
  else if(k==='modern_luxury'){B(g,m.dark,38,42,34,x,10,z);B(g,m.metal,40,2,36,x,52,z);[-1,1].forEach(function(s){Cy(g,m.metal,1.2,.9,10,x+s*16,0,z+13,8)})}
  else{B(g,m.wood,38,34,34,x,20,z)}
  var top=k==='modern_clean'?52:54;
  Cy(g,m.dark,4.5,4.5,2,x,top,z,14);Cy(g,m.steel,1,1,18,x,top+2,z,6);Cy(g,m.lampshade,5,8,13,x,top+16,z,14);
}
function bed(g,m,w,d,n){
  legs(g,m.wood2,w,d,7,6,2.4,1.8,0);
  W(g,m.wood,w+4,20,d+4,0,7,0);                                   /* מסגרת */
  R(g,m.white,w-2,20,d-6,0,27,3,6);                                /* מזרן */
  R(g,m.fabric,w+3,9,d*.6,0,44,d*.2,4);                            /* שמיכה */
  R(g,m.white,w+3,5,18,0,49,d*.2-d*.3+9,2.5);                      /* קיפול הסדין */
  R(g,m.accent,w+4,2.6,46,0,53,d/2-44,1.2);                        /* כיסוי לרגלי המיטה */
  var pw=n===2?w/2-12:w-26;
  for(var i=0;i<n;i++){var x=n===2?(i?1:-1)*(w/4):0;
    var p=R(g,m.white,pw,13,40,x,47,-d/2+27,6);p.rotation.x=.3;
    var q=R(g,m.accent,pw*.62,11,28,x,49,-d/2+50,5);q.rotation.x=.45}
  headboard(g,m,w,d);
  if(m.sk!=='base'){var nx=w/2+24;nightstand(g,m,nx,-d/2+17);if(n===2)nightstand(g,m,-nx,-d/2+17)}
}
function buildFurn(f){
  var def=CAT[f.t],w=f.w||def.w,d=f.d||def.d,g=new T.Group();
  BUILD[f.t](g,MATS.fx,w,d,f.t==='kitchen'?kitchenGaps(f,w,d):null);
  if(!def.noBlob){var bl=new T.Mesh(new T.PlaneGeometry(w*1.25+16,d*1.25+16),blobMat());
    bl.rotation.x=-Math.PI/2;bl.position.y=.45;bl.renderOrder=1;g.add(bl)}
  g.userData.fid=f.id;g.userData.w=w;g.userData.d=d;
  g.traverse(function(o){if(o.isMesh)o.userData.fid=f.id});
  placeFurn(g,f);return g;
}
function placeFurn(g,f){var n=wallNudge(f);g.position.set((f.x+n[0])*S.scale,0,(f.y+n[1])*S.scale);g.rotation.y=-rad(f.rot)}
/* רהיט שגבו שקוע בקיר שמאחוריו (עד 15 ס"מ) מצויר צמוד לפני הקיר. הקריאה מהתוכנית מניחה כיור במרכז הקיר ולא בפניו,
   והמראה שעל גב הכיור נקברה בקיר: בצילום לא הייתה מראה, וחבילת הסיורים "הוסיפה" אחת (20.12.2026). רק הציור זז:
   f.x/f.y נשמרים כמו שהם. סיבוב שאינו כפולה של 90 - בלי תיקון */
function wallNudge(f){
  var r=((Math.round(f.rot)%360)+360)%360,dd=f.d||(CAT[f.t]||{}).d;if(r%90||!dd)return [0,0];
  var bx=Math.round(Math.sin(rad(r))),by=-Math.round(Math.cos(rad(r))),half=dd/2/S.scale,max=15/S.scale,best=0;
  (MODEL.walls||[]).forEach(function(w){
    var hz=w.h!=null;if(hz?!by:!bx)return;
    var c=hz?w.h:w.v,along=hz?f.x:f.y,lo=Math.min(w.a,w.b),hi=Math.max(w.a,w.b);if(along<lo||along>hi)return;
    var dir=hz?by:bx,pos=hz?f.y:f.x,ht=wallTh(w)/S.scale/2;
    if((c-pos)*dir<=0)return;   /* הקיר מלפני הרהיט, לא מאחוריו */
    var pen=(pos+dir*half-(c-dir*ht))*dir;if(pen>0&&pen<=max&&pen>best)best=pen});
  return [-bx*best,-by*best];
}

/* ---- בניית הסצנה ---- */
function dispose(g){if(!g)return;g.traverse(function(o){if(o.geometry)o.geometry.dispose()});world.remove(g)}
var selBox=null;
/* שטח סגור בין קירות שאין לו חדר: בלעדיו רואים דרך הרצפה והתקרה החוצה (מבואה שהקריאה לא סימנה).
   סריג של 10 פיקסלים: חדרים וקירות (חוץ מפתחי דלת) חוסמים, ומה שלא מגיע מהחוץ ושטחו מעל 2 מ"ר מקבל רצפה ותקרה */
function gapRects(){
  var G=10,x1=1e9,y1=1e9,x2=-1e9,y2=-1e9,a;
  MODEL.rooms.forEach(function(r){r.r.forEach(function(q){x1=Math.min(x1,q[0]);y1=Math.min(y1,q[1]);x2=Math.max(x2,q[2]);y2=Math.max(y2,q[3])})});
  if(x1>x2)return [];
  x1=Math.floor(x1/G)-3;y1=Math.floor(y1/G)-3;x2=Math.ceil(x2/G)+3;y2=Math.ceil(y2/G)+3;
  var W=x2-x1+1,H=y2-y1+1,blk=new Uint8Array(W*H),seen=new Uint8Array(W*H);
  function ix(i,j){return (j-y1)*W+(i-x1)}
  MODEL.rooms.forEach(function(r){r.r.forEach(function(q){for(var j=Math.floor(q[1]/G);j<=q[3]/G;j++)for(var i=Math.floor(q[0]/G);i<=q[2]/G;i++)if(i>=x1&&i<=x2&&j>=y1&&j<=y2)blk[ix(i,j)]=1})});
  (MODEL.walls||[]).forEach(function(w){var hz=w.h!=null,L=hz?w.h:w.v;
    for(var p=Math.floor(w.a/G);p<=w.b/G;p++){
      if((w.o||[]).some(function(o){return o[0]==='d'&&o[1]<=p*G&&p*G<=o[2]}))continue;
      var i=hz?p:Math.round(L/G),j=hz?Math.round(L/G):p;
      if(i>=x1&&i<=x2&&j>=y1&&j<=y2)blk[ix(i,j)]=1}});
  var q=[[x1,y1]];seen[0]=1;
  while(q.length){var c=q.pop(),d=[[1,0],[-1,0],[0,1],[0,-1]];
    d.forEach(function(v){var i=c[0]+v[0],j=c[1]+v[1];if(i<x1||i>x2||j<y1||j>y2)return;var k=ix(i,j);if(seen[k]||blk[k])return;seen[k]=1;q.push([i,j])})}
  var out=[],minC=20000/(S.scale*S.scale)/(G*G);
  for(var j=y1;j<=y2;j++)for(var i=x1;i<=x2;i++){
    if(seen[ix(i,j)]||blk[ix(i,j)])continue;
    var cells=[],st=[[i,j]];seen[ix(i,j)]=1;
    while(st.length){var c2=st.pop();cells.push(c2);
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(v){var a2=c2[0]+v[0],b2=c2[1]+v[1];if(a2<x1||a2>x2||b2<y1||b2>y2)return;var k=ix(a2,b2);if(seen[k]||blk[k])return;seen[k]=1;st.push([a2,b2])})}
    if(cells.length<minC)continue;
    var rows={};cells.forEach(function(c3){(rows[c3[1]]=rows[c3[1]]||[]).push(c3[0])});
    var open={};
    Object.keys(rows).map(Number).sort(function(a,b){return a-b}).concat([1e9]).forEach(function(jj){
      var runs=[],xs=(rows[jj]||[]).sort(function(a,b){return a-b}),st2=null,pv=null;
      xs.forEach(function(xx){if(st2===null){st2=xx}else if(xx!==pv+1){runs.push([st2,pv]);st2=xx}pv=xx});
      if(st2!==null)runs.push([st2,pv]);
      var next={};runs.forEach(function(r){var key=r[0]+'_'+r[1];if(open[key]&&open[key].j2===jj-1){open[key].j2=jj;next[key]=open[key]}else next[key]={i1:r[0],i2:r[1],j1:jj,j2:jj}});
      Object.keys(open).forEach(function(k){if(!next[k]){var o=open[k];out.push([o.i1*G,o.j1*G,(o.i2+1)*G,(o.j2+1)*G])}});
      open=next});
  }
  return out}
/* פסים פתוחים בתוך הדירה: בין שולי חדר לפני הקיר, בסף של דלת ובשולי מילוי של gapRects. כל אחד צר, ויחד הם קווים
   שרואים דרכם את הנוף ברצפה ובתקרה. סריג של 3 פיקסלים: תא "מכוסה" רק כשחדר, קיר או גוש מכילים אותו כולו, ותא ריק
   שאינו מגיע מהחוץ מקבל רצפה בחומר של החדר שגובל בו הכי הרבה (ותקרה, אם לחדר הזה יש תקרה) */
function seamRects(gaps){
  var G=3,x1=1e9,y1=1e9,x2=-1e9,y2=-1e9,R=MODEL.rooms;
  R.forEach(function(r){r.r.forEach(function(q){x1=Math.min(x1,q[0]);y1=Math.min(y1,q[1]);x2=Math.max(x2,q[2]);y2=Math.max(y2,q[3])})});
  if(x1>x2)return [];
  x1=Math.floor(x1/G)-4;y1=Math.floor(y1/G)-4;x2=Math.ceil(x2/G)+4;y2=Math.ceil(y2/G)+4;
  var W=x2-x1+1,Hh=y2-y1+1,lab=new Int16Array(W*Hh);   /* 0 ריק, ‎-1 חסום, ‎-2 סף דלת, k+1 חדר */
  function mark(q,v){var a=Math.ceil(Math.min(q[0],q[2])/G),b=Math.floor(Math.max(q[0],q[2])/G)-1,c=Math.ceil(Math.min(q[1],q[3])/G),d=Math.floor(Math.max(q[1],q[3])/G)-1;
    for(var j=Math.max(c,y1);j<=Math.min(d,y2);j++)for(var i=Math.max(a,x1);i<=Math.min(b,x2);i++){var k=(j-y1)*W+i-x1;if(!lab[k])lab[k]=v}}
  /* מתחת לדלת בקיר פנימי אין קיר (addWall): הסף מסומן ‎-2, חוסם את ההצפה מהחוץ (דלת למרפסת שירות פתוחה) ומתמלא כמו פס */
  (MODEL.walls||[]).forEach(function(w){var th=w.t==='ext'?S.wExt:w.t==='int'?S.wInt:4;th=th/S.scale/2;
    var rect=function(p,q){return w.h!=null?[p,w.h-th,q,w.h+th]:[w.v-th,p,w.v+th,q]};
    if(w.t==='int')(w.o||[]).forEach(function(o){if(o[0]==='d')mark(rect(o[1],o[2]),-2)});
    mark(rect(w.a,w.b),-1)});
  (MODEL.solids||[]).forEach(function(q){mark(q,-1)});(gaps||[]).forEach(function(q){mark(q,-1)});
  R.forEach(function(r,n){r.r.forEach(function(q){mark(q,n+1)})});
  var out=new Uint8Array(W*Hh),st=[],k,i,j;
  for(i=0;i<W;i++)st.push(i,(Hh-1)*W+i);for(j=0;j<Hh;j++)st.push(j*W,j*W+W-1);
  function nb(c,f){var x=c%W;if(x>0)f(c-1);if(x<W-1)f(c+1);if(c>=W)f(c-W);if(c<W*(Hh-1))f(c+W)}
  while(st.length){k=st.pop();if(out[k]||lab[k])continue;out[k]=1;nb(k,function(d){st.push(d)})}
  var res=[];
  var free=function(v){return !v||v===-2};
  for(k=0;k<W*Hh;k++){if(!free(lab[k])||out[k])continue;
    var cells=[],vote={},s2=[k];out[k]=1;
    while(s2.length){var c=s2.pop();cells.push(c);nb(c,function(d){if(lab[d]>0)vote[lab[d]]=(vote[lab[d]]||0)+1;else if(free(lab[d])&&!out[d]){out[d]=1;s2.push(d)}})}
    var best=0;Object.keys(vote).forEach(function(v){if(!best||vote[v]>vote[best])best=v});
    var r=best?R[best-1]:null,f=r?r.f:'tile',ceil=!r||!r.nc;
    /* שורות של תאים רצופים, ושורות זהות זו מתחת לזו מתאחדות למלבן */
    var rows={};cells.forEach(function(c3){var y=(c3/W)|0;(rows[y]=rows[y]||[]).push(c3%W)});
    var open={};Object.keys(rows).map(Number).sort(function(a,b){return a-b}).concat([1e9]).forEach(function(y){
      var runs=[],xs=(rows[y]||[]).sort(function(a,b){return a-b}),a0=null,pv=null;
      xs.forEach(function(x){if(a0===null)a0=x;else if(x!==pv+1){runs.push([a0,pv]);a0=x}pv=x});if(a0!==null)runs.push([a0,pv]);
      var next={};runs.forEach(function(u){var key=u[0]+'_'+u[1],o=open[key];if(o&&o.y2===y-1){o.y2=y;next[key]=o}else next[key]={a:u[0],b:u[1],y1:y,y2:y}});
      Object.keys(open).forEach(function(key){if(next[key]!==open[key]){var o=open[key];res.push({q:[(o.a+x1)*G,(o.y1+y1)*G,(o.b+x1+1)*G,(o.y2+y1+1)*G],f:f,ceil:ceil})}});
      open=next});
  }
  return res}
function rebuild(){
  [wallGroup,floorGroup,furnGroup,labelGroup,lampGroup,ceilGroup,edgeGroup].forEach(dispose);
  /* dispose() משחרר גאומטריה בלבד. לרצפות, לתוויות ולשכבת התוכנית יש טקסטורה וחומר משלהן לכל בנייה,
     ובלי שחרור כל שינוי צבע דלף כמה MB בכרטיס הגרפי */
  var freeMat=function(o){if(o&&o.material){if(o.material.map&&!o.material.map.isShared)o.material.map.dispose();o.material.dispose()}};
  floorMeshes.forEach(freeMat);if(labelGroup)labelGroup.children.forEach(freeMat);
  if(planMesh){world.remove(planMesh);freeMat(planMesh);planMesh.geometry.dispose();planMesh=null}
  if(selBox){world.remove(selBox);selBox=null}
  boxes=[];floorMeshes=[];furnMap={};
  buildMats();
  var s=S.scale,H=S.ceil;
  scene.background=scene.background||new T.Color('#cfe3ee');
  /* רצפות ותקרות */
  floorGroup=new T.Group();ceilGroup=new T.Group();
  /* לוח רצפה (ותקרה) למלבן אחד בפיקסלי התוכנית. y נמוך מ-.2 ותקרה מעל H: מילוי שחופף לחדר נבלע מתחתיו ולא מהבהב */
  var slab=function(q,f,y,ceil,room){var w=(q[2]-q[0])*s,d=(q[3]-q[1])*s,cx=(q[0]+q[2])/2*s,cz=(q[1]+q[3])/2*s;
    var fm=floorMat(f,w,d),m=new T.Mesh(new T.PlaneGeometry(w,d),fm);if(fm.userData.cm){var fa=arch(),fk=fa?fa.floorK:1;uvScale(m.geometry,w/(fm.userData.cm*fk),d/(fm.userData.cm*fk),fa&&fm.userData.rot?fa.rot:0)}m.rotation.x=-Math.PI/2;
    m.position.set(cx,y,cz);m.receiveShadow=true;if(room)m.userData.room=room;floorGroup.add(m);floorMeshes.push(m);
    if(ceil){var c=new T.Mesh(new T.PlaneGeometry(w,d),MATS.ceil);if(MATS.ceil.userData.cm)uvScale(c.geometry,w/MATS.ceil.userData.cm,d/MATS.ceil.userData.cm);c.rotation.x=Math.PI/2;c.position.set(cx,H+(y<.2?.1:0),cz);c.castShadow=true;c.receiveShadow=true;ceilGroup.add(c)}};
  MODEL.rooms.forEach(function(r){r.r.forEach(function(q){slab(q,r.f,.2,!r.nc,r.id);if(!r.nc)ceilFeatures(ceilGroup,q,H)})});
  var gaps=gapRects();gaps.forEach(function(q){slab(q,'tile',.2,true)});
  seamRects(gaps).forEach(function(g){slab(g.q,g.f,.1,g.ceil)});
  world.add(floorGroup);world.add(ceilGroup);
  /* קירות וליבה */
  wallGroup=new T.Group();
  /* כל תיבה של קיר נושאת את מספר הקיר (wi): כך לחיצה בעורך הקירות יודעת איזה קיר נבחר */
  MODEL.walls.forEach(function(w,i){var n0=wallGroup.children.length;addWall(wallGroup,w);for(var k=n0;k<wallGroup.children.length;k++)wallGroup.children[k].userData.wi=i});
  MODEL.solids.forEach(function(q){box(wallGroup,MATS.core,q[0]*s,q[2]*s,0,H,q[1]*s,q[3]*s,true)});
  wetTiles(wallGroup);collectWindows();wallFeatures(wallGroup);curtains(wallGroup);
  wallOutlines(wallGroup,!STYLES[S.style].flat);
  world.add(wallGroup);
  /* ריהוט */
  furnGroup=new T.Group();
  FURN.forEach(function(f){var g=buildFurn(f);furnMap[f.id]=g;furnGroup.add(g)});
  world.add(furnGroup);
  /* תוויות */
  labelGroup=new T.Group();
  MODEL.labels.forEach(function(l){labelGroup.add(makeLabel(l[0],l[1]*s,l[2]*s))});
  labelGroup.visible=S.labels&&S.mode==='drone';world.add(labelGroup);
  /* מנורות */
  lampGroup=new T.Group();
  MODEL.lamps.forEach(function(p){var L=new T.PointLight(STYLES[S.style].lamp,0.5,650,1.3);L.position.set(p[0]*s,H-30,p[1]*s);lampGroup.add(L)});
  world.add(lampGroup);
  /* תוכנית מקור */
  if(PLAN_IMG){
  var tex=new T.TextureLoader().load(PLAN_IMG,function(){});tex.encoding=T.sRGBEncoding;
  planMesh=new T.Mesh(new T.PlaneGeometry(MODEL.imgW*s,MODEL.imgH*s),new T.MeshBasicMaterial({map:tex,transparent:true,opacity:.38,depthWrite:false}));
  planMesh.rotation.x=-Math.PI/2;planMesh.position.set(MODEL.imgW/2*s,1.2,MODEL.imgH/2*s);planMesh.visible=S.plan;planMesh.renderOrder=2;
  world.add(planMesh);
  }
  var c=center();sun.target.position.set(c.x,0,c.z);
  applyCut();ceilShadow();updateSun();refreshLists();shadowDirty();showWSel();
  if(selId&&furnMap[selId])showSel();
}
var labelFont='500 30px Heebo, Rubik, sans-serif';
function makeLabel(text,x,z){
  var cv=document.createElement('canvas'),g=cv.getContext('2d');g.font=labelFont;
  var tw=Math.ceil(g.measureText(text).width)+28;cv.width=tw;cv.height=52;
  g=cv.getContext('2d');g.font=labelFont;g.fillStyle='rgba(15,28,33,.72)';
  var r=26;g.beginPath();g.moveTo(r,0);g.arcTo(tw,0,tw,52,r);g.arcTo(tw,52,0,52,r);g.arcTo(0,52,0,0,r);g.arcTo(0,0,tw,0,r);g.fill();
  g.fillStyle='#fff';g.textBaseline='middle';g.textAlign='center';g.direction='rtl';g.fillText(text,tw/2,27);
  var t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;var sp=new T.Sprite(new T.SpriteMaterial({map:t,depthTest:false,transparent:true}));
  sp.scale.set(tw*0.62,52*0.62,1);sp.position.set(x,45,z);sp.renderOrder=5;return sp;
}
/* ראש הקיר החתוך: משטח בגוון כהה מעט וקו מתאר כהה. בלי זה קיר לבן על רצפה בהירה
   נבלע בזוויות מסוימות, ולא ברור איפה הקיר נגמר (תומר, 22.11.2026) */
function buildCutEdges(){
  edgeGroup=new T.Group();
  var wc=new T.Color().copy(MATS.wall.color);
  /* המתאר הוא גאומטריה ולא קו: קו של פיקסל אחד נעלם במסך צפוף. משטח כהה בגודל הקיר,
     ומעליו משטח בגוון הקיר שקטן ב-EDGE מכל צד. הקו הדק נשאר כרצפה למבט רחוק */
  var EDGE=3;
  var capM=new T.MeshBasicMaterial({color:wc.clone().multiplyScalar(.74)});
  var rimM=new T.MeshBasicMaterial({color:0x1d2529});
  var lineM=new T.LineBasicMaterial({color:0x1d2529});
  var pts=[];
  var flat=function(w,d,mat,x,y,z){var c=new T.Mesh(new T.PlaneGeometry(w,d),mat);c.rotation.x=-Math.PI/2;c.position.set(x,y,z);edgeGroup.add(c)};
  wallGroup.traverse(function(m){
    if(!m.isMesh||(m.material!==MATS.wall&&m.material!==MATS.core))return;
    /* במרחב של world (ס"מ) */
    var gp=m.geometry.parameters,ps=m.position;
    /* חתוך: המתאר בגובה החיתוך. שלם: בראש הקיר, ורק לקירות שמגיעים לתקרה (לא לאדני חלונות) */
    var top=ps.y+gp.height/2,L;
    if(S.cut){if(ps.y-gp.height/2>CUT_H-1||top<CUT_H+1)return;L=CUT_H}
    else{if(top<S.ceil-1)return;L=top+.1}
    var x1=ps.x-gp.width/2,x2=ps.x+gp.width/2,z1=ps.z-gp.depth/2,z2=ps.z+gp.depth/2,y=L+2.2;
    if(x2-x1<1||z2-z1<1)return;
    flat(x2-x1,z2-z1,rimM,(x1+x2)/2,L+.6,(z1+z2)/2);
    if(x2-x1>2*EDGE+1&&z2-z1>2*EDGE+1)flat(x2-x1-2*EDGE,z2-z1-2*EDGE,capM,(x1+x2)/2,L+1.8,(z1+z2)/2);   /* מרווח של ס"מ: פחות מזה מהבהב בפסים במבט רחוק (z-fighting) */
    pts.push(x1,y,z1,x2,y,z1, x2,y,z1,x2,y,z2, x2,y,z2,x1,y,z2, x1,y,z2,x1,y,z1);
  });
  var g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  edgeGroup.add(new T.LineSegments(g,lineM));
  edgeGroup.visible=S.mode==='drone';
  world.add(edgeGroup);
}
function applyCut(){
  cutPlane.constant=S.cut&&S.mode==='drone'?CUT_H:100000;
  /* המתאר יושב בגובה אחר בכל מצב, ולכן נבנה מחדש (כמה עשרות משטחים) */
  if(wallGroup&&MATS.wall){dispose(edgeGroup);buildCutEdges()}
  showWSel();
  ceilGroup.visible=true;
}

/* ================= שמש ותאורה ================= */
var lastSun={el:30,az:180};
function mixC(a,b,t){return new T.Color(a).lerp(new T.Color(b),clamp(t,0,1))}
/* קרני שמש: אלומה שקופה מכל חלון שפונה לשמש אל כתם האור שלו על הרצפה. בלי זה רואים רק את
   הכתם, ובמבט ראשון לא מרגישים מאיפה האור בא (תומר, 22.11.2026). WINS נבנה ב-rebuild */
var WINS=[],beamMesh=null,beamMat=new T.MeshBasicMaterial({transparent:true,opacity:.055,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false});
function collectWindows(){
  WINS=[];var s=S.scale;
  var inside=function(x,y){return MODEL.rooms.some(function(r){return !r.bal&&r.r.some(function(q){return x>q[0]&&x<q[2]&&y>q[1]&&y<q[3]})})};
  MODEL.walls.forEach(function(w){if(w.t!=='ext')return;var hz=w.h!==undefined,c=hz?w.h:w.v;
    (w.o||[]).forEach(function(o){if(o[0]!=='w'&&o[0]!=='s')return;var m=(o[1]+o[2])/2;
      var a=hz?inside(m,c+14):inside(c+14,m),b=hz?inside(m,c-14):inside(c-14,m);if(a===b)return;
      var y0=o[0]==='w'?S.sill:2,y1=o[0]==='w'?S.sill+S.winH:S.doorH;
      /* n: הנורמל פנימה. הקרן נכנסת רק כשהאור נע בכיוון הזה */
      WINS.push({hz:hz,c:c*s,a:o[1]*s,b:o[2]*s,y0:y0,y1:y1,n:a?1:-1})})});
}
function sunBeams(L,warm){
  if(beamMesh){world.remove(beamMesh);beamMesh.geometry.dispose();beamMesh=null}
  if(!L||!WINS.length)return;
  var pos=[],idx=[],MAXD=520;
  WINS.forEach(function(w){
    var into=(w.hz?L.z:L.x)*w.n;if(into<.12)return;
    var P=[[w.a,w.y1],[w.b,w.y1],[w.b,w.y0],[w.a,w.y0]].map(function(e){return w.hz?[e[0],e[1],w.c]:[w.c,e[1],e[0]]});
    var Q=P.map(function(v){var t=v[1]/(-L.y),h=Math.hypot(L.x,L.z)*t;if(h>MAXD)t*=MAXD/h;return [v[0]+L.x*t,Math.max(1.5,v[1]+L.y*t),v[2]+L.z*t]});
    var b=pos.length/3;P.concat(Q).forEach(function(v){pos.push(v[0],v[1],v[2])});
    [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].forEach(function(f){idx.push(b+f[0],b+f[1],b+f[2],b+f[0],b+f[2],b+f[3])})});
  if(!pos.length)return;
  var g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
  beamMat.color.copy(mixC(0xffb066,0xfff1cf,warm));beamMesh=new T.Mesh(g,beamMat);
  beamMesh.renderOrder=4;world.add(beamMesh);
}
function updateSun(){
  var ll=CITIES[S.city]||CITIES['עפולה'];
  var p=sunPos(ll[0],ll[1],S.date,S.time);lastSun=p;
  var psi=rad(S.north+p.az),el=rad(p.el),c=center();
  var dx=Math.sin(psi),dz=-Math.cos(psi);
  sun.position.set(c.x+dx*Math.cos(el)*4500,Math.sin(el)*4500,c.z+dz*Math.cos(el)*4500);
  sun.target.position.set(c.x,0,c.z);
  var up=clamp(Math.sin(el)*3,0,1);
  sun.visible=p.el>0.3;
  /* שמש חזקה ביחס למילוי: כתמי האור שנכנסים מהחלונות הם מה שמרגישים כשמזיזים את השעה */
  sun.intensity=1.9*Math.pow(clamp(Math.sin(el),0,1),0.45);
  sun.color.copy(mixC(0xff9a4d,0xfff4e0,clamp(p.el/22,0,1)));
  var dayT=clamp((p.el+6)/14,0,1);
  /* מילוי אחיד חזק: בלי זה קיר מוצל וקיר מואר נראים כשני צבעים שונים */
  hemi.intensity=0.08+0.2*dayT;amb.intensity=0.05+0.27*dayT;
  hemi.color.copy(mixC(0x2a3a5c,0xdfeeff,dayT));
  var sky=mixC('#0d1626','#cfe3ee',dayT);
  if(p.el>-4&&p.el<10)sky.lerp(new T.Color('#f0c79a'),0.45*(1-Math.abs(p.el-3)/7));
  scene.background=sky;shadowDirty();
  sunBeams(p.el>2?new T.Vector3(-dx*Math.cos(el),-Math.sin(el),-dz*Math.cos(el)):null,clamp(p.el/22,0,1));
  var ek=p.el>8?'day':p.el>-3?'dusk':'night';try{var ev=envFor(ek);if(scene.environment!==ev)scene.environment=ev}catch(err){scene.environment=null}
  renderer.toneMappingExposure=p.el>8?0.95:p.el>-3?0.9:0.85;
  ground.material.color.copy(mixC('#161d1c','#b9c3bf',dayT).convertSRGBToLinear());
  var lampsOn=!EDIT||S.lamps==='on'||   /* בצופה המנורות דלוקות תמיד, ואין לו בורר (תומר, 12.12.2026) */
    (S.lamps==='auto'&&p.el<6);
  lampGroup.children.forEach(function(L){L.intensity=lampsOn?0.55:0});
  lampGroup.visible=true;
  var ll2=sunDay(ll[0],ll[1],S.date);
  $('timeLbl').textContent='שעה: '+fmtH(S.time);$('timeBig').textContent=fmtH(S.time);
  $('sunDesc').textContent=p.el>0?'שמש ב'+dirName(p.az)+', גובה '+Math.round(p.el)+'°':'השמש מתחת לאופק';
  $('time').value=S.time;
  $('info').innerHTML='<span>'+esc(S.city)+' · '+esc(S.date.split('-').reverse().join('.'))+' · <b>'+fmtH(S.time)+'</b></span>'+
    '<span>שמש: גובה <b>'+Math.round(p.el)+'°</b> · '+(p.el>0?dirName(p.az):'מתחת לאופק')+'</span>';
  $('sunTbl').innerHTML='<tr><th>זריחה</th><td class="n">'+fmtH(ll2.rise)+'</td><th>שקיעה</th><td class="n">'+fmtH(ll2.set)+'</td></tr>'+
    '<tr><th>גובה</th><td class="n">'+Math.round(p.el)+'°</td><th>אזימוט</th><td class="n">'+Math.round(p.az)+'° ('+dirName(p.az)+')</td></tr>';
}

/* ================= מצלמה ================= */
var tmpCam=new T.PerspectiveCamera();
function poseDrone(d){
  var pos=new T.Vector3(d.tx+d.rad*Math.sin(d.pol)*Math.sin(d.az),d.rad*Math.cos(d.pol),d.tz+d.rad*Math.sin(d.pol)*Math.cos(d.az));
  tmpCam.position.copy(pos);tmpCam.up.set(0,1,0);
  if(d.pol<0.08)tmpCam.up.set(-Math.sin(d.az),0,-Math.cos(d.az));
  tmpCam.lookAt(d.tx,0,d.tz);tmpCam.updateMatrixWorld();
  return {p:pos,q:tmpCam.quaternion.clone(),fov:42};
}
function poseFP(f){
  var e=new T.Euler(f.pitch,-f.yaw,0,'YXZ');
  return {p:new T.Vector3(f.x,EYE_H,f.z),q:new T.Quaternion().setFromEuler(e),fov:fpFov()};
}
function poseOf(v){return v.mode==='fp'?poseFP(v.fp):poseDrone(v.drone)}
function applyCamera(){
  if(tw)return;
  var P=S.mode==='fp'?poseFP(S.fp):poseDrone(S.drone);
  camera.position.copy(P.p);camera.quaternion.copy(P.q);
  if(camera.fov!==P.fov){camera.fov=P.fov;camera.updateProjectionMatrix()}
}
var tw=null;
/* גובה העיניים. 160 הרגיש כמו מבט מלמעלה על הרהיטים (תומר, 22.11.2026) */
var EYE_H=148;
/* זווית המבט במבט ראשון. fov ב-Three הוא אנכי, ולכן בטלפון זקוף 72 מעלות נותנות רק כ-40 לרוחב,
   והחדר נראה כמו דרך חור מנעול. מרחיבים עד שהרוחב מגיע ל-78 מעלות, עם תקרה של 92 (מעבר לזה
   הקצוות נמתחים) */
function fpFov(){var a=camera.aspect||1;return clamp(deg(2*Math.atan(Math.tan(rad(39))/a)),72,92)}
function goView(v,quick){
  var to=poseOf(v);
  if(quick){commitView(v);return}
  tw={t0:performance.now(),dur:900,p0:camera.position.clone(),q0:camera.quaternion.clone(),f0:camera.fov,to:to,v:v};
  if(v.mode==='fp')labelGroup.visible=false;
}
function commitView(v){
  S.mode=v.mode;if(v.mode==='fp')S.fp=Object.assign({},v.fp);else S.drone=Object.assign({},v.drone);
  syncMode();applyCut();applyCamera();
}
/* התקרה מטילה צל רק במבט ראשון. במבט מלמעלה היא שקופה, ואם היא מטילה צל כל הדירה אפורה
   ושטוחה והשמש לא מורגשת; בלי הצל שלה הקירות מטילים צללים שזזים עם השעה */
function ceilShadow(){if(ceilGroup)ceilGroup.children.forEach(function(c){c.castShadow=S.mode==='fp'});shadowDirty()}
/* מה שהסצנה עצמה צריכה כשהמצב משתנה, בלי הממשק (רמז, מיקוד, ג'ויסטיק). גם תמונת השער קוראת לזה */
function modeScene(){labelGroup.visible=S.labels&&S.mode==='drone';ceilShadow()}
function syncMode(){
  $('mDrone').setAttribute('aria-pressed',S.mode==='drone');$('mFp').setAttribute('aria-pressed',S.mode==='fp');
  modeScene();
  $('stage').dataset.mode=S.mode;
  if(S.mode==='fp'){try{canvas.focus({preventScroll:true})}catch(e){}}else{if(document.pointerLockElement)document.exitPointerLock();if(marker)marker.visible=false}
  $('joy').classList.toggle('on',S.mode==='fp'&&matchMedia('(pointer:coarse)').matches);
  showHint();
}
function stepTween(now){
  if(!tw)return;
  var k=clamp((now-tw.t0)/tw.dur,0,1),e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
  camera.position.lerpVectors(tw.p0,tw.to.p,e);camera.quaternion.slerpQuaternions(tw.q0,tw.to.q,e);
  camera.fov=tw.f0+(tw.to.fov-tw.f0)*e;camera.updateProjectionMatrix();
  if(S.mode==='drone'&&tw.v.mode==='fp'&&k>.15){cutPlane.constant=100000;if(edgeGroup)edgeGroup.visible=false}
  if(k>=1){var v=tw.v;tw=null;commitView(v)}
}
var hintT=null;
function showHint(){
  var h=$('hint');h.style.opacity=1;
  var touch=matchMedia('(pointer:coarse)').matches;
  h.textContent=S.mode==='drone'
    ?(touch?'אצבע אחת לסיבוב, שתי אצבעות לזום ולהזזה':'גרירה לסיבוב, גלגלת לזום, לחצן ימני להזזה')
    :(touch?'גררו כדי להסתכל, העיגול להליכה, הקשה על הרצפה או על המפה למעבר':'גרירה להסתכלות, W A S D להליכה, לחיצה על הרצפה או על המפה למעבר');
  clearTimeout(hintT);hintT=setTimeout(function(){h.style.opacity=0},5200);
}
function curView(name){return {n:name,mode:S.mode,drone:Object.assign({},S.drone),fp:Object.assign({},S.fp)}}

/* ---- קלט ---- */
var ptrs=new Map(),drag=null,keys={};
var ray=new T.Raycaster(),ndc=new T.Vector2();
function setNdc(e){var r=canvas.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height*2-1))}
function pickFurn(e){setNdc(e);ray.setFromCamera(ndc,camera);var h=ray.intersectObjects(furnGroup.children,true);
  for(var i=0;i<h.length;i++){var id=h[i].object.userData.fid;if(id&&!((getF(id)||{}).t==='rug'&&h.length>1&&i<h.length-1))return {id:id,pt:h[i].point}}return null}
function groundPt(e){setNdc(e);ray.setFromCamera(ndc,camera);var pl=new T.Plane(new T.Vector3(0,1,0),0),p=new T.Vector3();return ray.ray.intersectPlane(pl,p)?p:null}
canvas.addEventListener('contextmenu',function(e){e.preventDefault()});
canvas.addEventListener('pointerdown',function(e){
  if(tw)return;canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,moved:0});
  if(ptrs.size===1){
    drag={kind:null,btn:e.button,shift:e.shiftKey};
    if(S.mode==='drone'&&S.edit&&e.button===0){var h=pickFurn(e);
      if(h){selectF(h.id);var f=getF(h.id),gp=groundPt(e);drag={kind:'furn',id:h.id,dx:gp?f.x*S.scale-gp.x:0,dz:gp?f.y*S.scale-gp.z:0}}}
  }else if(ptrs.size===2){drag={kind:'pinch'};var a=Array.from(ptrs.values());drag.d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);drag.mx=(a[0].x+a[1].x)/2;drag.my=(a[0].y+a[1].y)/2}
});
canvas.addEventListener('pointermove',function(e){
  var p=ptrs.get(e.pointerId);if(!p||tw)return;
  var dx=e.clientX-p.x,dy=e.clientY-p.y;p.moved+=Math.abs(dx)+Math.abs(dy);p.x=e.clientX;p.y=e.clientY;
  if(!drag)return;
  if(drag.kind==='furn'){var gp=groundPt(e);if(gp){var f=getF(drag.id);
      f.x=clamp((gp.x+drag.dx)/S.scale,BOUNDS.x1-20,BOUNDS.x2+20);f.y=clamp((gp.z+drag.dz)/S.scale,BOUNDS.y1-20,BOUNDS.y2+20);placeFurn(furnMap[f.id],f);updSel();dirty()}return}
  if(drag.kind==='pinch'&&ptrs.size>=2){
    var a=Array.from(ptrs.values()),d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),mx=(a[0].x+a[1].x)/2,my=(a[0].y+a[1].y)/2;
    if(S.mode==='drone'){S.drone.rad=clamp(S.drone.rad*drag.d/Math.max(d,1),300,6500);panDrone(mx-drag.mx,my-drag.my)}
    drag.d=d;drag.mx=mx;drag.my=my;return}
  if(S.mode==='drone'){
    if(drag.btn===2||drag.shift||drag.btn===1)panDrone(dx,dy);
    else{S.drone.az-=dx*0.006;S.drone.pol=clamp(S.drone.pol-dy*0.005,0.04,1.45)}
  }else{S.fp.yaw-=dx*0.0045;S.fp.pitch=clamp(S.fp.pitch+dy*0.004,-1.2,1.2)}
});
function panDrone(dx,dy){var d=S.drone,s=d.rad*0.0013;
  d.tx-= Math.cos(d.az)*dx*s;d.tz-=-Math.sin(d.az)*dx*s;
  d.tx+= -Math.sin(d.az)*dy*s;d.tz+=-Math.cos(d.az)*dy*s}
function endPtr(e){
  var p=ptrs.get(e.pointerId);ptrs.delete(e.pointerId);
  if(drag&&drag.kind==='furn')reKitchen(getF(drag.id));
  if(p&&p.moved<6&&ptrs.size===0&&!tw){
    if(S.mode==='fp'){tapMove(e,locked)}
    else if(S.wedit){wSel=pickWall(e);showWSel();wTools()}
    else if(S.edit){var h=pickFurn(e);selectF(h?h.id:null)}
  }
  if(ptrs.size===0)drag=null;
}
canvas.addEventListener('pointerup',endPtr);canvas.addEventListener('pointercancel',endPtr);
canvas.addEventListener('wheel',function(e){e.preventDefault();if(tw)return;
  if(S.mode==='drone')S.drone.rad=clamp(S.drone.rad*Math.exp(e.deltaY*0.0011),300,6500);
  else{var f=S.fp,st=clamp(-e.deltaY*0.4,-70,70);S.fpGoal=null;
    var r=resolve(f.x+Math.sin(f.yaw)*st,f.z-Math.cos(f.yaw)*st);f.x=r.x;f.z=r.z}},{passive:false});
function tapMove(e,center){
  if(center)ndc.set(0,0);else setNdc(e);
  ray.setFromCamera(ndc,camera);var h=ray.intersectObjects(floorMeshes,false);
  if(h.length)goTo(h[0].point.x,h[0].point.z);
}
/* סמן מעבר על הרצפה במבט ראשון (עכבר) */
var marker=null,locked=false;
canvas.addEventListener('pointermove',function(e){
  if(!marker)return;
  if(S.mode!=='fp'||e.pointerType!=='mouse'||e.buttons||locked||tw){marker.visible=false;return}
  setNdc(e);ray.setFromCamera(ndc,camera);var h=ray.intersectObjects(floorMeshes,false);
  if(h.length){marker.position.set(h[0].point.x,1.5,h[0].point.z);marker.visible=true}else marker.visible=false;
});
canvas.addEventListener('pointerleave',function(){if(marker)marker.visible=false});
function togglePerson(){
  var ex=FURN.filter(function(f){return f.auto})[0];
  if(ex){furnGroup.remove(furnMap[ex.id]);delete furnMap[ex.id];FURN=FURN.filter(function(f){return f!==ex});if(selId===ex.id){selId=null;if(selBox){world.remove(selBox);selBox=null}}refreshLists();selTools();$('tgPerson').setAttribute('aria-pressed',false);shadowDirty();return}
  var f0=S.fp,fx=Math.sin(f0.yaw),fz=-Math.cos(f0.yaw),d=300,x=f0.x+fx*d,z=f0.z+fz*d;
  while(d>110&&inside(x,z)){d-=30;x=f0.x+fx*d;z=f0.z+fz*d}
  var f={id:'f'+(uid++),t:'personM',x:x/S.scale,y:z/S.scale,rot:(deg(f0.yaw)+180)%360,w:0,d:0,auto:1};
  FURN.push(f);var g=buildFurn(f);furnMap[f.id]=g;furnGroup.add(g);refreshLists();$('tgPerson').setAttribute('aria-pressed',true);dirty();
}
$('tgPerson').addEventListener('click',togglePerson);
$('tgLock').addEventListener('click',function(){
  if(document.pointerLockElement===canvas){document.exitPointerLock();return}
  try{var r=canvas.requestPointerLock();if(r&&r.catch)r.catch(function(){$('tgLock').textContent='לא נתמך כאן'})}catch(e){$('tgLock').textContent='לא נתמך כאן'}
});
document.addEventListener('pointerlockchange',function(){locked=document.pointerLockElement===canvas;$('tgLock').setAttribute('aria-pressed',locked);if(marker)marker.visible=false});
document.addEventListener('mousemove',function(e){if(!locked||S.mode!=='fp'||tw)return;S.fp.yaw+=e.movementX*0.0022;S.fp.pitch=clamp(S.fp.pitch-e.movementY*0.002,-1.2,1.2)});
/* מקשים לפי e.code ולא e.key: במקלדת בעברית W הוא פסיק עליון ולא "w", והליכה לא עבדה */
window.addEventListener('keydown',function(e){
  var tg=e.target.tagName;if(tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT')return;
  keys[e.code]=true;keys.shift=e.shiftKey;
  if(S.edit&&selId){if(e.code==='KeyR'){rotSel(e.shiftKey?-15:15)}else if(e.code==='Delete'||e.code==='Backspace'){delSel();e.preventDefault()}}
  /* רווח נחסם רק על הבמה: על כפתור הוא הלחיצה של מי שמנווט במקלדת */
  if(e.code.indexOf('Arrow')===0||(e.code==='Space'&&(e.target===canvas||e.target===document.body)))e.preventDefault();
});
window.addEventListener('keyup',function(e){keys[e.code]=false;keys.shift=e.shiftKey});
window.addEventListener('blur',function(){keys={}});
var joy={f:0,t:0};
/* ג'ויסטיק: גוררים את העיגול. למעלה ולמטה הליכה, ימינה ושמאלה פנייה. אזור מת קטן במרכז */
(function(){
  var el=$('joy'),kn=$('joyKnob'),id=null,R=38;
  var set=function(e){var r=el.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),l=Math.hypot(dx,dy)||1,k=Math.min(1,R/l);
    dx*=k;dy*=k;kn.style.transform='translate('+dx+'px,'+dy+'px)';
    var dz=function(v){return Math.abs(v)<.18?0:v};joy.f=dz(-dy/R);joy.t=dz(dx/R)*.9};
  var end=function(){id=null;joy.f=joy.t=0;kn.style.transform=''};
  el.addEventListener('pointerdown',function(e){e.preventDefault();id=e.pointerId;el.setPointerCapture(id);set(e)});
  el.addEventListener('pointermove',function(e){if(e.pointerId===id)set(e)});
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
})();
/* ---- הליכה והתנגשות ---- */
var PR=24;
function resolve(x,z){
  for(var it=0;it<3;it++)for(var i=0;i<boxes.length;i++){var b=boxes[i];
    var cx=clamp(x,b.x1,b.x2),cz=clamp(z,b.z1,b.z2),dx=x-cx,dz=z-cz,d2=dx*dx+dz*dz;
    if(d2<PR*PR){
      if(d2>1e-6){var d=Math.sqrt(d2);x=cx+dx/d*PR;z=cz+dz/d*PR}
      else{var l=x-b.x1,r=b.x2-x,t=z-b.z1,bt=b.z2-z,m=Math.min(l,r,t,bt);
        if(m===l)x=b.x1-PR;else if(m===r)x=b.x2+PR;else if(m===t)z=b.z1-PR;else z=b.z2+PR}}}
  return {x:x,z:z};
}
function inside(x,z){var k=PR*.8;for(var i=0;i<boxes.length;i++){var b=boxes[i];if(x>b.x1-k&&x<b.x2+k&&z>b.z1-k&&z<b.z2+k)return true}return false}
function clearPath(x0,z0,x1,z1){var d=Math.hypot(x1-x0,z1-z0),n=Math.ceil(d/18);for(var i=1;i<=n;i++){var t=i/n;if(inside(x0+(x1-x0)*t,z0+(z1-z0)*t))return false}return true}
function goTo(x,z){
  var r=resolve(x,z);
  if(clearPath(S.fp.x,S.fp.z,r.x,r.z))S.fpGoal={x:r.x,z:r.z};
  else{S.fpGoal=null;goView({mode:'fp',fp:{x:r.x,z:r.z,yaw:S.fp.yaw,pitch:S.fp.pitch}})}
}
function walk(dt){
  var f=S.fp,sp=(keys.shift?300:170)*dt,mv=0,st=0,tr=0;
  if(keys.KeyW||keys.ArrowUp)mv+=1;if(keys.KeyS||keys.ArrowDown)mv-=1;
  if(keys.KeyD)st+=1;if(keys.KeyA)st-=1;
  if(keys.KeyE||keys.ArrowRight)tr+=1;if(keys.KeyQ||keys.ArrowLeft)tr-=1;
  mv+=joy.f;tr+=joy.t;   /* הג'ויסטיק אנלוגי: דחיפה קלה היא הליכה איטית */
  if(tr)f.yaw+=tr*1.5*dt;
  if(mv||st){S.fpGoal=null;
    var fx=Math.sin(f.yaw),fz=-Math.cos(f.yaw),rx=Math.cos(f.yaw),rz=Math.sin(f.yaw);
    var nx=f.x+(fx*mv+rx*st)*sp,nz=f.z+(fz*mv+rz*st)*sp;var r=resolve(nx,nz);f.x=r.x;f.z=r.z}
  else if(S.fpGoal){
    var g=S.fpGoal,dx=g.x-f.x,dz=g.z-f.z,dist=Math.hypot(dx,dz);
    if(dist<10){S.fpGoal=null}else{
      var want=Math.atan2(dx,-dz),dy=((want-f.yaw+Math.PI*3)%(Math.PI*2))-Math.PI;
      if(dist>130)f.yaw+=dy*Math.min(1,dt*3.5);
      var stp=Math.min(dist,330*dt),nx2=f.x+dx/dist*stp,nz2=f.z+dz/dist*stp,r2=resolve(nx2,nz2);
      if(Math.hypot(r2.x-nx2,r2.z-nz2)>stp*.8)S.fpGoal=null;
      f.x=r2.x;f.z=r2.z}
  }
}

/* ================= מצפן ================= */
function drawCompass(){
  if(!EDIT)return;   /* בצופה המצפן מוסתר */
  var fwd=new T.Vector3();camera.getWorldDirection(fwd);
  var angF=Math.atan2(fwd.x,-fwd.z),rotN=deg(rad(S.north)-angF),rotS=deg(rad(S.north+lastSun.az)-angF);
  $('compass').innerHTML='<circle r="42" fill="none" stroke="currentColor" opacity=".25"/>'+
    '<g transform="rotate('+rotN.toFixed(1)+')"><path d="M0 -36 L7 -4 L0 -10 L-7 -4Z" fill="var(--accent)"/><text y="-38" font-size="11" text-anchor="middle" fill="currentColor" font-family="Heebo" transform="translate(0,-2)">צ</text><path d="M0 36 L5 6 L0 10 L-5 6Z" fill="currentColor" opacity=".35"/></g>'+
    (lastSun.el>0?'<g transform="rotate('+rotS.toFixed(1)+')"><circle cy="-27" r="6.5" fill="var(--sun)"/></g>':'');
}

/* ================= ריהוט: בחירה ועריכה ================= */
function getF(id){return FURN.filter(function(f){return f.id===id})[0]}
function selectF(id){selId=id;if(id)showSel();else{if(selBox){world.remove(selBox);selBox=null}}refreshLists();selTools()}
function showSel(){if(selBox)world.remove(selBox);var g=furnMap[selId];if(!g)return;selBox=new T.BoxHelper(g,0x0b9aa5);selBox.material.depthTest=false;selBox.renderOrder=9;world.add(selBox)}
function updSel(){if(selBox&&furnMap[selId])selBox.update()}
function reKitchen(f){if(f&&f.t==='kitchen'){furnGroup.remove(furnMap[f.id]);var g=buildFurn(f);furnMap[f.id]=g;furnGroup.add(g)}}
function rotSel(a){var f=getF(selId);if(!f)return;f.rot=(f.rot+a+360)%360;placeFurn(furnMap[f.id],f);reKitchen(f);updSel();dirty()}
function delSel(){var f=getF(selId);if(!f)return;furnGroup.remove(furnMap[f.id]);delete furnMap[f.id];FURN=FURN.filter(function(x){return x.id!==f.id});selId=null;
  if(selBox){world.remove(selBox);selBox=null}refreshLists();selTools();dirty()}
function addFurn(){
  var t=$('cat').value,def=CAT[t];var c=new T.Vector3();
  var hit=null;setNdcCenter();ray.setFromCamera(ndc,camera);var pl=new T.Plane(new T.Vector3(0,1,0),0);
  if(S.mode==='drone'&&ray.ray.intersectPlane(pl,c))hit=c;
  var x=hit?hit.x/S.scale:(BOUNDS.x1+BOUNDS.x2)/2,y=hit?hit.z/S.scale:(BOUNDS.y1+BOUNDS.y2)/2;if(S.mode==='fp'){x=S.fp.x/S.scale+Math.sin(S.fp.yaw)*70;y=S.fp.z/S.scale-Math.cos(S.fp.yaw)*70}
  var f={id:'f'+(uid++),t:t,x:clamp(x,BOUNDS.x1,BOUNDS.x2),y:clamp(y,BOUNDS.y1,BOUNDS.y2),rot:0,w:0,d:0};FURN.push(f);
  var g=buildFurn(f);furnMap[f.id]=g;furnGroup.add(g);selectF(f.id);dirty();
}
function setNdcCenter(){ndc.set(0,0)}
function selTools(){
  var el=$('selTools'),f=getF(selId);
  if(!f){el.innerHTML='<span class="note">בחרו פריט ברשימה או לחצו עליו במודל.</span>';return}
  var d=CAT[f.t],w=f.w||d.w,dd=f.d||d.d;
  el.innerHTML='<b>'+d.n+'</b> <button class="btn sm" data-a="rl">סיבוב ‎-15°‎</button><button class="btn sm" data-a="rr">סיבוב ‎+15°‎</button>'+
    '<button class="btn sm danger" data-a="del">הסרה</button>'+
    '<div class="row" style="width:100%;margin-top:6px"><div class="f"><label for="fw">רוחב (ס"מ)</label><input id="fw" type="number" min="20" max="600" value="'+Math.round(w)+'"></div>'+
    '<div class="f"><label for="fd">עומק (ס"מ)</label><input id="fd" type="number" min="20" max="600" value="'+Math.round(dd)+'"></div></div>';
}
$('selTools').addEventListener('click',function(e){var a=e.target.dataset&&e.target.dataset.a;if(a==='rl')rotSel(-15);else if(a==='rr')rotSel(15);else if(a==='del')delSel()});
$('selTools').addEventListener('change',function(e){var f=getF(selId);if(!f)return;var v=+e.target.value;if(!(v>=20))return;
  if(e.target.id==='fw')f.w=v;else if(e.target.id==='fd')f.d=v;else return;
  furnGroup.remove(furnMap[f.id]);var g=buildFurn(f);furnMap[f.id]=g;furnGroup.add(g);showSel();dirty()});
function refreshLists(){
  $('furnList').innerHTML=FURN.map(function(f){return '<div class="li'+(f.id===selId?' sel':'')+'" data-id="'+f.id+'"><span>'+CAT[f.t].n+'</span><button class="btn sm" data-x="'+f.id+'" aria-label="הסרה">×</button></div>'}).join('');
}
$('furnList').addEventListener('click',function(e){var x=e.target.dataset&&e.target.dataset.x;if(x){selId=x;delSel();return}
  var li=e.target.closest('.li');if(li)selectF(li.dataset.id)});

/* ================= שמירה ================= */
var saveT=null;
function dirty(){shadowDirty();clearTimeout(saveT);saveT=setTimeout(save,400)}
/* מה שנשמר: בלי תאריך, שעה ומנורות (מצב של צפייה, לא של הדגם). שדות שהמנוע אינו מכיר
   (scale_source, checks, declared_*, mirrored) עוברים כמו שהם */
function settingsOut(){var o=Object.assign({},SETTINGS);['scale','ceil','wExt','wInt','sill','winH','doorH','north','city','style','labels','mat'].forEach(function(k){o[k]=S[k]});return o}
function furnOut(){return FURN.filter(function(f){return !f.auto}).map(function(f){var a=[f.t,Math.round(f.x),Math.round(f.y),Math.round(f.rot)||0];if(f.w||f.d)a.push(Math.round(f.w)||0);if(f.d)a.push(Math.round(f.d));return a})}
function dataOut(){return {v:1,settings:settingsOut(),furniture:FURN,views:VIEWS,lights:LIGHTS}}
function payload(){return {settings:settingsOut(),furniture:furnOut(),walls:JSON.parse(JSON.stringify(MODEL.walls)),views:VIEWS,lights:LIGHTS}}
function save(){if(EDIT&&OPTS.onSave)OPTS.onSave(payload())}
function load(o){
  if(!o)return false;
  if(o.settings)Object.keys(o.settings).forEach(function(k){if(k in S&&k!=='date'&&k!=='mat')S[k]=o.settings[k]});
  if(!STYLES[S.style])S.style='modern_clean';
  S.mat=(o.settings&&validMat(o.settings.mat))||styleMat(S.style);baseWall=S.mat.wall;
  if(Array.isArray(o.furniture)&&o.furniture.every(function(f){return CAT[f.t]})){FURN=o.furniture.map(function(f){return {id:'f'+(uid++),t:f.t,x:+f.x,y:+f.y,rot:+f.rot||0,w:+f.w||0,d:+f.d||0}})}
  if(Array.isArray(o.views))VIEWS=o.views;if(Array.isArray(o.lights))LIGHTS=o.lights;
  return true;
}

/* ================= ממשק ================= */
function fillCities(){$('city').innerHTML=Object.keys(CITIES).map(function(c){return '<option>'+c+'</option>'}).join('')}
function fillCat(){$('cat').innerHTML=Object.keys(CAT).map(function(k){return '<option value="'+k+'">'+CAT[k].n+'</option>'}).join('')}
function fillStyles(){
  $('styles').innerHTML=STYLE_KEYS.map(function(k){var s=STYLES[k];
    return '<button class="style" data-k="'+k+'" aria-pressed="'+(S.style===k)+'"><span class="sw">'+s.sw.map(function(c){return '<i style="background:'+c+'"></i>'}).join('')+'</span><b>'+s.label+'</b><small>'+s.sub+'</small></button>'}).join('');
}
function fillCal(){
  $('calRoom').innerHTML=MODEL.rooms.filter(function(r){return !r.svc}).map(function(r,i){return '<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>'}).join('');
  calHint();
}
/* מקצה לקצה, על פני כל מלבני החדר: כך מודדים חדר שלם, וסלון בצורת L הוא כמה מלבנים */
function spanOf(rects){var b=[1e9,1e9,-1e9,-1e9];rects.forEach(function(q){b=[Math.min(b[0],q[0]),Math.min(b[1],q[1]),Math.max(b[2],q[2]),Math.max(b[3],q[3])]});return {w:b[2]-b[0],d:b[3]-b[1]}}
function roomBox(id){var r=MODEL.rooms.filter(function(x){return x.id===id})[0]||MODEL.rooms[0];return r?spanOf(r.r):{w:1,d:1}}
function calHint(){var b=roomBox($('calRoom').value),ax=$('calAxis').value;$('calCm').value=Math.round((ax==='w'?b.w:b.d)*S.scale)}
$('calRoom').addEventListener('change',calHint);$('calAxis').addEventListener('change',calHint);
$('calGo').addEventListener('click',function(){
  var cm=+$('calCm').value;if(!(cm>=50))return;var b=roomBox($('calRoom').value),px=$('calAxis').value==='w'?b.w:b.d;
  S.scale=Math.round(clamp(cm/px,0.2,12)*1000)/1000;SETTINGS.scale_source='manual';dropChecks(['scale_estimated','scale_inconsistent']);rebuildAll()});
function areas(){
  var rows=[],apt=0,bal=0,ln=0;
  MODEL.rooms.forEach(function(r){var a=0;r.r.forEach(function(q){a+=(q[2]-q[0])*(q[3]-q[1])});a=a*S.scale*S.scale/10000;
    if(r.bal)bal+=a;else if(!r.svc)apt+=a;else ln+=a;
    if(!r.svc)rows.push([r.name,a])});
  return {rows:rows,apt:apt,bal:bal};
}
function fillAreas(){
  var A=areas(),pct=function(v,t){var d=(v-t)/t*100;return '<span class="'+(Math.abs(d)<=3?'ok':'bad')+'">'+(d>0?'+':'')+d.toFixed(1)+'%</span>'};
  $('areaTbl').innerHTML='<tr><th>חלל</th><th class="n">מ"ר</th></tr>'+A.rows.map(function(r){return '<tr><td>'+esc(r[0])+'</td><td class="n">'+r[1].toFixed(1)+'</td></tr>'}).join('')+
    '<tr><th>סה"כ דירה (בלי קירות)</th><th class="n">'+A.apt.toFixed(1)+'</th></tr><tr><th>מרפסת</th><th class="n">'+A.bal.toFixed(1)+'</th></tr>';
  var da=+SETTINGS.declared_area_sqm,db=+SETTINGS.declared_balcony_sqm,parts=[];
  if(da>0)parts.push('דירה '+da+' מ"ר ('+pct(A.apt,da)+')');
  if(db>0&&A.bal>0)parts.push('מרפסת '+db+' מ"ר ('+pct(A.bal,db)+')');
  $('areaNote').innerHTML=parts.length?'לפי התוכנית: '+parts.join(', ')+'. סטייה קטנה מ-3% טבעית, כי השטח הרשמי כולל עובי קירות.':'בתוכנית לא נמצא שטח כתוב להשוואה.';
}
function syncInputs(){
  $('scale').value=+(+S.scale).toFixed(3);$('ceil').value=S.ceil;$('wExt').value=S.wExt;$('wInt').value=S.wInt;$('sill').value=S.sill;$('winH').value=S.winH;$('doorH').value=S.doorH;
  $('city').value=S.city;$('date').value=S.date;$('north').value=S.north;$('time').value=S.time;$('lamps').value=S.lamps;
  $('labels').checked=S.labels;$('edit').checked=S.edit;
  $('tgCut').setAttribute('aria-pressed',S.cut);$('tgPlan').setAttribute('aria-pressed',S.plan);
  fillStyles();fillAreas();
}
function rebuildAll(){syncInputs();calHint();rebuild();dirty()}
['scale','ceil','wExt','wInt','sill','winH','doorH'].forEach(function(id){$(id).addEventListener('change',function(){var v=+this.value;if(!isFinite(v)||v<=0){syncInputs();return}S[id]=id==='scale'?Math.round(v*1000)/1000:v;rebuildAll()})});
$('city').addEventListener('change',function(){S.city=this.value;updateSun();dirty()});
$('date').addEventListener('change',function(){if(this.value){S.date=this.value;updateSun();dirty()}});
$('north').addEventListener('change',function(){var v=+this.value;if(isFinite(v)){S.north=clamp(v,-180,180);dropChecks(['no_north']);updateSun();dirty()}});
$('time').addEventListener('input',function(){S.time=+this.value;updateSun();dirty()});
$('lamps').addEventListener('change',function(){S.lamps=this.value;updateSun();dirty()});
$('labels').addEventListener('change',function(){S.labels=this.checked;labelGroup.visible=S.labels&&S.mode==='drone';dirty()});
$('edit').addEventListener('change',function(){S.edit=this.checked;
  if(S.edit&&S.wedit){S.wedit=false;$('wEdit').checked=false;wSel=-1;showWSel();wTools()}   /* עריכת ריהוט ועריכת קירות לא יחד */
  if(!S.edit)selectF(null);else if(S.mode!=='drone')goView(curDroneView())});
function curDroneView(){var c=center();return {mode:'drone',drone:{az:S.drone.az,pol:S.drone.pol,rad:S.drone.rad,tx:S.drone.tx||c.x,tz:S.drone.tz||c.z}}}
$('styles').addEventListener('click',function(e){var b=e.target.closest('.style');if(!b)return;S.style=b.dataset.k;S.mat=styleMat(S.style);baseWall=S.mat.wall;syncMat();$('contrastNote').hidden=true;fillStyles();rebuild();dirty()});
$('tgCut').addEventListener('click',function(){S.cut=!S.cut;this.setAttribute('aria-pressed',S.cut);applyCut()});
$('tgPlan').addEventListener('click',function(){S.plan=!S.plan;this.setAttribute('aria-pressed',S.plan);if(planMesh)planMesh.visible=S.plan});
$('tgPlan').hidden=!PLAN_IMG;
$('mDrone').addEventListener('click',function(){if(S.mode!=='drone')goView(curDroneView())});
$('mFp').addEventListener('click',function(){if(S.mode==='fp')return;
  var f=S.fp;if(!f.x&&!f.z){f=startFp()}goView({mode:'fp',fp:f})});
$('addF').addEventListener('click',addFurn);
$('resetF').addEventListener('click',function(){resetFurn();selId=null;rebuild();selTools();dirty()});
function selTab(t){
  Array.prototype.forEach.call(document.querySelectorAll('.tab'),function(b){b.setAttribute('aria-selected',b.dataset.t===t)});
  Array.prototype.forEach.call(document.querySelectorAll('.sec'),function(s){s.classList.toggle('on',s.dataset.s===t)});
  sunPeek()}
/* בנייד הלוח הוא מגירה תחתונה: סגורה היא שורת הלשוניות בלבד, והסיור על כל המסך.
   לשונית פותחת אותה, נגיעה בסיור סוגרת. במחשב המחלקה sheet-open אינה משנה דבר */
var appEl=$('app');
function sheet(open){appEl.classList.toggle('sheet-open',open);$('grab').setAttribute('aria-expanded',open)}
$('tabs').addEventListener('click',function(e){var b=e.target.closest('.tab');if(!b)return;
  var same=b.getAttribute('aria-selected')==='true'&&appEl.classList.contains('sheet-open');
  selTab(b.dataset.t);sheet(!same)});
$('grab').addEventListener('click',function(){sheet(!appEl.classList.contains('sheet-open'))});
$('c').addEventListener('pointerdown',function(){if(appEl.classList.contains('sheet-open'))sheet(false)});
/* מגש השמש מתכווץ לשעה ולציר בזמן גרירה והפעלת יום, כדי שההדמיה והצל ייראו. הפריסה אינה משתנה (רק שקיפות):
   אחרת הציר היה קופץ מתחת לאצבע. pointerup נשמע ב-window, כי האצבע משתחררת לא תמיד מעל הציר */
var sunDrag=false;
function sunPeek(){if(!appEl)return;appEl.classList.toggle('sun-peek',(sunDrag||playing)&&$('sunSec').classList.contains('on'))}   /* רק כשלשונית השמש פתוחה: בלשונית אחרת המגש היה שקוף ולא לחיץ */
function sunEnd(){sunDrag=false;sunPeek();window.removeEventListener('pointerup',sunEnd);window.removeEventListener('pointercancel',sunEnd)}
$('time').addEventListener('pointerdown',function(){sunDrag=true;sunPeek();window.addEventListener('pointerup',sunEnd);window.addEventListener('pointercancel',sunEnd)});
$('info').addEventListener('click',function(){selTab('sun');sheet(true)});
/* מסך מלא: הלוח נעלם לגמרי. באייפון אין requestFullscreen לאלמנט, והמחלקה לבדה עושה את העבודה */
function setFull(on){
  appEl.classList.toggle('full',on);$('tgFull').setAttribute('aria-pressed',on);sheet(false);
  try{
    if(on&&appEl.requestFullscreen&&!document.fullscreenElement)appEl.requestFullscreen().catch(function(){});
    else if(!on&&document.fullscreenElement)document.exitFullscreen();
  }catch(e){}
}
$('tgFull').addEventListener('click',function(){setFull(!appEl.classList.contains('full'))});
document.addEventListener('fullscreenchange',function(){if(!document.fullscreenElement&&appEl.classList.contains('full'))setFull(false)});

/* ================= עורך קירות ודלתות =================
   הקריאה האוטומטית מפספסת קירות, דלתות ואת גרעין הבניין (docs/plan-3d-tour.md), ועד עכשיו לבעלים לא
   הייתה דרך לתקן. בוחרים קיר בלחיצה במבט מלמעלה, ומזיזים, מאריכים, מחליפים סוג ומוסיפים פתחים בכפתורים.
   כל שינוי בונה מחדש ושומר. הרצפות (rooms) אינן נערכות כאן */
var wSel=-1,wBox=null;
function pickWall(e){setNdc(e);ray.setFromCamera(ndc,camera);var h=ray.intersectObjects(wallGroup.children,false);
  for(var i=0;i<h.length;i++){var wi=h[i].object.userData.wi;if(wi!==undefined)return wi}return -1}
function showWSel(){
  if(wBox){world.remove(wBox);wBox.geometry.dispose();wBox=null}
  var w=MODEL.walls[wSel];if(!w||!S.wedit)return;
  var s=S.scale,hz=w.h!==undefined,len=(w.b-w.a)*s,c=(hz?w.h:w.v)*s,mid=(w.a+w.b)/2*s,top=(S.cut?CUT_H:S.ceil)+14;
  wBox=new T.Mesh(new T.BoxGeometry(hz?len:44,8,hz?44:len),new T.MeshBasicMaterial({color:0x0b9aa5,transparent:true,opacity:.6,depthTest:false}));
  wBox.position.set(hz?mid:c,top,hz?c:mid);wBox.renderOrder=9;world.add(wBox);
}
var W_KIND={ext:'חיצוני',int:'פנימי',rail:'מעקה'},O_KIND={d:'דלת',w:'חלון',s:'ויטרינה'};
function wTools(){
  var el=$('wTools'),w=MODEL.walls[wSel];
  if(!w){el.innerHTML='<span class="note">'+(S.wedit?'לחצו על קיר במבט מלמעלה.':'הפעילו את עריכת הקירות.')+'</span>';return}
  var hz=w.h!==undefined,cm=function(px){return Math.round(px*S.scale)},b=function(a,t){return '<button class="btn sm" type="button" data-w="'+a+'">'+t+'</button>'};
  var h='<p class="note"><b>'+(hz?'קיר אופקי':'קיר אנכי')+'</b>, '+cm(w.b-w.a)+' ס"מ</p>'+
    '<div class="chips">'+b('mv-',hz?'הזזה למעלה':'הזזה שמאלה')+b('mv+',hz?'הזזה למטה':'הזזה ימינה')+'</div>'+
    '<div class="chips">'+b('a-',(hz?'קצה שמאלי':'קצה עליון')+': הארכה')+b('a+','קיצור')+'</div>'+
    '<div class="chips">'+b('b+',(hz?'קצה ימני':'קצה תחתון')+': הארכה')+b('b-','קיצור')+'</div>'+
    '<div class="f"><label for="wType">סוג הקיר</label><select id="wType">'+Object.keys(W_KIND).map(function(k){return '<option value="'+k+'"'+(w.t===k?' selected':'')+'>'+W_KIND[k]+'</option>'}).join('')+'</select></div>';
  (w.o||[]).forEach(function(o,j){
    h+='<div class="wop"><select data-ok="'+j+'" aria-label="סוג הפתח">'+Object.keys(O_KIND).map(function(k){return '<option value="'+k+'"'+(o[0]===k?' selected':'')+'>'+O_KIND[k]+'</option>'}).join('')+'</select>'+
      '<span class="note">'+cm(o[2]-o[1])+' ס"מ</span>'+
      '<button class="btn sm" type="button" data-o="'+j+':m-" aria-label="הזזת הפתח אחורה">◀</button><button class="btn sm" type="button" data-o="'+j+':m+" aria-label="הזזת הפתח קדימה">▶</button>'+
      '<button class="btn sm" type="button" data-o="'+j+':w-">צר</button><button class="btn sm" type="button" data-o="'+j+':w+">רחב</button>'+
      '<button class="btn sm danger" type="button" data-o="'+j+':x" aria-label="מחיקת הפתח">×</button></div>'});
  if(w.t!=='rail')h+='<div class="chips">'+b('od','הוספת דלת')+b('ow','הוספת חלון')+b('os','הוספת ויטרינה')+'</div>';
  h+='<div class="chips">'+b('del','<span class="danger">מחיקת הקיר</span>')+'</div>';
  el.innerHTML=h;
}
/* אחרי כל שינוי: קיר באורך סביר, ופתחים בתוך הקיר, ממוינים ובלי חפיפה */
function wFix(w){
  var mn=Math.max(6,Math.round(30/S.scale));if(w.b-w.a<mn)w.b=w.a+mn;
  var o=(w.o||[]).map(function(p){var a=Math.max(w.a+2,p[1]),b=Math.min(w.b-2,p[2]);return [p[0],Math.round(a),Math.round(b)]}).filter(function(p){return p[2]-p[1]>=mn}).sort(function(p,q){return p[1]-q[1]});
  var out=[];o.forEach(function(p){if(!out.length||p[1]>=out[out.length-1][2])out.push(p)});
  if(out.length&&w.t!=='rail')w.o=out;else delete w.o;
}
function wChanged(){var w=MODEL.walls[wSel];if(w)wFix(w);rebuild();showWSel();wTools();dirty()}
$('wTools').addEventListener('click',function(e){
  var bt=e.target.closest('button');if(!bt)return;var w=MODEL.walls[wSel];if(!w)return;
  var st=Math.max(1,Math.round(5/S.scale)),big=st*2,hz=w.h!==undefined,a=bt.dataset.w,od=bt.dataset.o;
  if(a){
    if(a==='mv-'||a==='mv+'){var dl=a==='mv+'?st:-st;if(hz)w.h+=dl;else w.v+=dl}
    else if(a==='a-')w.a-=big;else if(a==='a+')w.a+=big;else if(a==='b+')w.b+=big;else if(a==='b-')w.b-=big;
    else if(a==='del'){MODEL.walls.splice(wSel,1);wSel=-1;rebuild();showWSel();wTools();dirty();return}
    else if(a==='od'||a==='ow'||a==='os'){var wd=Math.round((a==='od'?85:a==='ow'?120:200)/S.scale),mid=(w.a+w.b)/2;
      /* פתח חדש באמצע הקיר, ואם תפוס, ברווח הפנוי הראשון שמספיק לו. בלי רווח כזה לא מוסיפים, ואומרים */
      var os=(w.o||[]).slice().sort(function(p,q){return p[1]-q[1]}),free=function(f){return f>=w.a+2&&f+wd<=w.b-2&&!os.some(function(p){return p[1]<f+wd&&p[2]>f})};
      var from=Math.round(mid-wd/2);
      if(!free(from)){var cand=[w.a+big].concat(os.map(function(p){return p[2]+big}));from=null;for(var ci=0;ci<cand.length&&from===null;ci++)if(free(cand[ci]))from=cand[ci]}
      if(from===null){var nt=document.createElement('p');nt.className='note bad';nt.textContent='אין בקיר הזה מקום לפתח נוסף. קצרו או מחקו פתח קיים.';$('wTools').appendChild(nt);return}
      (w.o=w.o||[]).push([a.charAt(1),from,from+wd]);if(a==='od')dropChecks(['no_entrance'])}
  }else if(od){
    var pr=od.split(':'),o=w.o[+pr[0]],k=pr[1];if(!o)return;
    if(k==='m-'){o[1]-=big;o[2]-=big}else if(k==='m+'){o[1]+=big;o[2]+=big}
    else if(k==='w-'){o[2]-=big}else if(k==='w+'){o[2]+=big}else if(k==='x'){w.o.splice(+pr[0],1)}
  }
  wChanged();
});
$('wTools').addEventListener('change',function(e){
  var w=MODEL.walls[wSel];if(!w)return;
  if(e.target.id==='wType'&&W_KIND[e.target.value])w.t=e.target.value;
  else if(e.target.dataset.ok!==undefined&&O_KIND[e.target.value]&&w.o[+e.target.dataset.ok])w.o[+e.target.dataset.ok][0]=e.target.value;
  wChanged();
});
$('wEdit').addEventListener('change',function(){
  S.wedit=this.checked;
  if(S.wedit){
    /* עריכה נעשית מלמעלה, בקירות חתוכים ומול תוכנית המקור */
    if($('edit').checked){$('edit').checked=false;S.edit=false;selectF(null)}
    S.cut=true;$('tgCut').setAttribute('aria-pressed',true);
    if(planMesh){S.plan=true;planMesh.visible=true;$('tgPlan').setAttribute('aria-pressed',true)}
    if(S.mode!=='drone')goView(curDroneView());else applyCut();
  }else wSel=-1;
  showWSel();wTools();
});
function wAdd(hz){
  var cx=Math.round((S.drone.tx||center().x)/S.scale),cy=Math.round((S.drone.tz||center().z)/S.scale),L=Math.round(100/S.scale);
  MODEL.walls.push(hz?{h:cy,a:cx-L,b:cx+L,t:'int'}:{v:cx,a:cy-L,b:cy+L,t:'int'});
  wSel=MODEL.walls.length-1;if(!$('wEdit').checked){$('wEdit').checked=true;$('wEdit').dispatchEvent(new Event('change'))}
  wChanged();
}
$('wAddH').addEventListener('click',function(){wAdd(true)});$('wAddV').addEventListener('click',function(){wAdd(false)});

/* זמן: מקשי קיצור והפעלת יום */
var playing=false,playT=0;
$('play').addEventListener('click',function(){playing=!playing;this.textContent=playing?'עצירה':'הפעלת יום';playT=performance.now();sunPeek()});
document.querySelectorAll('[data-time]').forEach(function(b){b.addEventListener('click',function(){
  var ll=CITIES[S.city],d=sunDay(ll[0],ll[1],S.date),q=b.dataset.time;
  S.time=q==='sunset'?Math.max(0,(d.set||18)-0.35):+q;playing=false;sunPeek();$('play').textContent='הפעלת יום';updateSun();dirty()})});

/* זוויות ותבניות */
function chipHtml(arr,kind){return arr.map(function(v,i){return '<span class="chip" tabindex="0" role="button" data-k="'+kind+'" data-i="'+i+'"><b>'+esc(v.n)+'</b>'+(EDIT?'<button class="x" data-del="'+i+'" aria-label="מחיקה">×</button>':'')+'</span>'}).join('')}
function fillChips(){$('viewChips').innerHTML=chipHtml(VIEWS,'v');$('lightChips').innerHTML=chipHtml(LIGHTS,'l');
  $('fpSel').innerHTML='<option value="">קפיצה לחדר...</option>'+VIEWS.map(function(v,i){return v.mode==='fp'?'<option value="'+i+'">'+esc(v.n)+'</option>':''}).join('')}
$('fpSel').addEventListener('change',function(){var v=VIEWS[+this.value];this.value='';if(v)goView(v)});
function chipClick(e,kind,arr){
  var del=e.target.dataset&&e.target.dataset.del;if(EDIT&&del!==undefined&&del!==''){arr.splice(+del,1);fillChips();dirty();return}
  var c=e.target.closest('.chip');if(!c)return;var v=arr[+c.dataset.i];if(!v)return;
  if(kind==='v'){goView(v);sheet(false)}
  else{var ll=CITIES[v.city||S.city],d=sunDay(ll[0],ll[1],v.date||S.date);
    if(v.city){S.city=v.city;}if(v.date)S.date=v.date;   /* בלי north: הוא שייך לדגם, ותבנית ישנה (או של דגם המקור במראה) הייתה מחזירה אותו */
    S.time=v.t==='sunset'?Math.max(0,(d.set||18)-0.35):v.t==='dusk'?Math.min(24,(d.set||18)+0.9):v.t;
    if(v.lamps)S.lamps=v.lamps;syncInputs();updateSun();dirty()}
}
$('viewChips').addEventListener('click',function(e){chipClick(e,'v',VIEWS)});$('lightChips').addEventListener('click',function(e){chipClick(e,'l',LIGHTS)});
['viewChips','lightChips'].forEach(function(id){$(id).addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.click()}})});
$('saveView').addEventListener('click',function(){var n=$('viewName').value.trim();if(!n)n='זווית '+(VIEWS.length+1);VIEWS.push(curView(n));$('viewName').value='';fillChips();dirty()});
$('saveLight').addEventListener('click',function(){var n=$('lightName').value.trim();if(!n)n='תאורה '+(LIGHTS.length+1);
  LIGHTS.push({n:n,city:S.city,date:S.date,t:S.time,lamps:S.lamps});$('lightName').value='';fillChips();dirty()});
$('expJson').addEventListener('click',function(){$('json').value=JSON.stringify(dataOut(),null,1);$('jsonMsg').textContent='הנתונים מוכנים להעתקה.'});
$('copyJson').addEventListener('click',function(){var t=$('json');if(!t.value)t.value=JSON.stringify(dataOut(),null,1);t.select();
  var ok=function(){$('jsonMsg').textContent='הועתק.'},no=function(){$('jsonMsg').textContent='ההעתקה נחסמה. הטקסט מסומן, לחצו Ctrl+C.'};
  try{navigator.clipboard.writeText(t.value).then(ok,no)}catch(e){no()}});
$('impJson').addEventListener('click',function(){try{var o=JSON.parse($('json').value);if(!load(o))throw 0;selId=null;
  fillChips();rebuildAll();selTools();$('jsonMsg').textContent='נטען.'}catch(e){$('jsonMsg').textContent='הנתונים אינם תקינים.'}});

/* ================= צבעים, חומרים והבחנה בין קיר לרצפה ================= */
var ZONES=[['tile','ריצוף ראשי: סלון, מסדרונות, מחסן'],['wood','חדרי שינה וממ"ד'],['wet','חדרים רטובים'],['deck','מרפסת']];
var TEXKINDS=[['tile','אריחי פורצלן'],['plank','פרקט או עץ'],['stone','אבן'],['marble','שיש'],['concrete','בטון מוחלק'],['flat','חלק, בלי טקסטורה']];
var HEX=/^#[0-9a-fA-F]{6}$/, MIN_DL=0.1;
function hslOf(hex){var o={};new T.Color(hex).getHSL(o);return o}
function hexHSL(h,sat,l){return '#'+new T.Color().setHSL(h,sat,clamp(l,.04,.98)).getHexString()}
function withL(hex,l,maxS){var o=hslOf(hex);return hexHSL(o.h,maxS==null?o.s:Math.min(o.s,maxS),l)}
function mkSpec(k,a,zone,cell){
  var dark=hslOf(a).l<.4,sp={k:k,a:a,c:cell||(zone==='wet'?30:60)};
  var d={tile:[.95,.78],plank:[.9,.7],stone:[.94,.8],marble:[.88,.6],concrete:[.96,.9],flat:[1,1]}[k]||[.95,.78];
  sp.b=shade(a,d[0]);sp.j=shade(a,d[1]);if(k==='plank'){sp.b=shade(a,.84);sp.j=shade(a,.6)}if(k==='stone'){sp.b=shade(a,.88);sp.j=shade(a,.68)}
  if(dark&&(k==='marble')){sp.j=withL(a,.55);sp.b=withL(a,.3)}
  return sp;
}
/* צבע הקיר שנבחר (בסגנון או ביד). תיקון הניגוד מתחיל ממנו בכל בחירת ריצוף, כדי שקיר שהוכהה
   בגלל ריצוף אחד יחזור לעצמו כשבוחרים ריצוף אחר */
var baseWall=null;
function styleMat(key){var st=STYLES[key],m={wall:st.wall,fl:{}};
  ['tile','wood','wet','deck'].forEach(function(z){var f=st.fl[z];m.fl[z]=mkSpec(f[0],f[1],z,f[2])});return m}
function validMat(m){
  if(!m||!HEX.test(m.wall||'')||!m.fl)return null;var out={wall:m.wall,fl:{}};
  if(HEX.test(m.kitchen||''))out.kitchen=m.kitchen;
  for(var i=0;i<ZONES.length;i++){var z=ZONES[i][0],f=m.fl[z];
    if(!f||!HEX.test(f.a||'')||!TEXKINDS.some(function(t){return t[0]===f.k}))return null;
    out.fl[z]=mkSpec(f.k,f.a,z,+f.c>=10&&+f.c<=200?+f.c:0)}
  return out;
}
/* ensureContrast: הקיר והרצפה (ראשי, שינה, רטוב) חייבים להיות שונים בבהירות. מי שלא שונה הוא מה שהמשתמש/ת לא נגע/ה בו */
function ensureContrast(changed){
  /* בלי החדרים הרטובים: שם הקיר מחופה קרמיקה (wetTiles), והריצוף שם אינו סיבה להכהות את כל הדירה */
  var zs=['tile','wood'],note='';var wl=hslOf(S.mat.wall).l;
  var bad=zs.filter(function(z){return Math.abs(hslOf(S.mat.fl[z].a).l-wl)<MIN_DL});
  if(!bad.length)return '';
  if(changed==='wall'){
    bad.forEach(function(z){var fl=hslOf(S.mat.fl[z].a).l,nl=wl>=fl?wl-MIN_DL-.01:wl+MIN_DL+.01;
      if(nl<.04||nl>.98)nl=wl>=.5?wl-MIN_DL-.01:wl+MIN_DL+.01;
      S.mat.fl[z]=mkSpec(S.mat.fl[z].k,withL(S.mat.fl[z].a,nl),z,S.mat.fl[z].c)});
    note='הרצפה הייתה קרובה מדי בגוון לקירות, ולכן שינינו את גוון הריצוף כדי שיהיה קל להבדיל.';
  }else{
    var ls=zs.map(function(z){return hslOf(S.mat.fl[z].a).l});
    var lighter=wl>=(ls.reduce(function(a,b){return a+b},0)/ls.length);
    /* הגוון הקרוב ביותר לקיר הנוכחי שרחוק מספיק מכל הרצפות: קיר בהיר נשאר בהיר ככל האפשר.
       קודם הקיר קפץ אל מתחת לרצפה הכהה ביותר, וריצוף שיש בהיר הפך קירות לבנים לאפור כהה */
    var ok=function(l){return ls.every(function(x){return Math.abs(x-l)>=MIN_DL+.005})},target=null,st;
    for(st=0;st<95&&target==null;st++){var up=wl+st*.01,dn=wl-st*.01;
      if(lighter){if(up<=.98&&ok(up))target=up;else if(dn>=.04&&ok(dn))target=dn}
      else{if(dn>=.04&&ok(dn))target=dn;else if(up<=.98&&ok(up))target=up}}
    if(target==null)target=lighter?.98:.04;
    /* הרוויה מוגבלת: לבן חמים (#fcfbf7) שמכהים אותו באותה רוויה יוצא חרדל, לא אפור (תומר, 22.11.2026) */
    S.mat.wall=withL(S.mat.wall,clamp(target,.04,.98),.1);
    note='הקירות היו קרובים מדי בגוון לרצפה, ולכן שינינו את גוון הקירות כדי שיהיה קל להבדיל.';
  }
  return note;
}
function buildMatUI(){
  $('floorBox').innerHTML=ZONES.map(function(z){return '<div class="mrow"><div class="f"><label for="fk_'+z[0]+'">'+z[1]+'</label><select id="fk_'+z[0]+'" data-z="'+z[0]+'">'+
    TEXKINDS.map(function(t){return '<option value="'+t[0]+'">'+t[1]+'</option>'}).join('')+'</select></div><div class="f"><label for="fc_'+z[0]+'">צבע</label><input id="fc_'+z[0]+'" data-z="'+z[0]+'" type="color"></div></div>'}).join('');
}
/* בחירה מהירה, גם לצופה: צבע חזיתות המטבח וריצוף הדירה. לצופה זה לא נשמר (אין onSave) */
var KIT_SW=[['לבן','#f2f2f0'],['אפור בהיר','#b9bec2'],['אפור כהה','#4a4f55'],['שחור','#232527'],['קרם','#e8dfcc'],['עץ','#c39f6c'],['זית','#7c8a6a'],['כחול','#3f84ad'],['נייבי','#27384f'],['טרקוטה','#b5654a']];
var FLOOR_SW=[['אפור בהיר','tile','#c9cdd0'],['אפור כהה','tile','#6f757b'],['קרם בהיר','tile','#e9e0cf'],['קרם כהה','tile','#cdbd9f'],['פרקט אלון','plank','#b88a5a'],['פרקט כהה','plank','#6e4a2f'],['שיש בהיר','marble','#eeeae4'],['בטון','concrete','#aaa9a5']];
function qShow(q){Array.prototype.forEach.call($('qSeg').children,function(b){b.setAttribute('aria-pressed',b.dataset.qs===q)});
  Array.prototype.forEach.call(document.querySelectorAll('.qsec'),function(s){s.classList.toggle('on',s.dataset.qs===q)})}
$('qSeg').addEventListener('click',function(e){var b=e.target.closest('button');if(b&&!b.disabled)qShow(b.dataset.qs)});
function fillQuick(){
  var kc=(S.mat.kitchen||(KITCHEN[S.style]||KITCHEN.modern_clean)[0]).toLowerCase(),fl=S.mat.fl.tile;
  $('kitSw').innerHTML=KIT_SW.map(function(c){return '<button type="button" class="swb" data-c="'+c[1]+'" aria-label="'+c[0]+'" title="'+c[0]+'" aria-pressed="'+(c[1]===kc)+'" style="background:'+c[1]+'"></button>'}).join('');
  $('kitColor').value=kc;
  $('floorSw').innerHTML=FLOOR_SW.map(function(c,i){return '<button type="button" class="flb" data-i="'+i+'" aria-pressed="'+(fl.k===c[1]&&fl.a.toLowerCase()===c[2])+'"><i class="k-'+c[1]+'" style="background-color:'+c[2]+'"></i>'+c[0]+'</button>'}).join('');
  var kn=KIT_SW.filter(function(c){return c[1]===kc})[0],fn=FLOOR_SW.filter(function(c){return fl.k===c[1]&&fl.a.toLowerCase()===c[2]})[0];
  $('kitName').textContent=!S.mat.kitchen?'לפי הסגנון':kn?kn[0]:'צבע אישי';$('floorName').textContent=fn?fn[0]:'לפי הסגנון';$('styleName').textContent=STYLES[S.style].label;
  /* ב"בסיס" אין צבעים: שתי הלשוניות כבויות */
  var flat=!!STYLES[S.style].flat;Array.prototype.forEach.call($('qSeg').children,function(b){if(b.dataset.qs!=='style')b.disabled=flat});
  if(flat)qShow('style');
}
function syncMat(){
  fillQuick();
  $('wallColor').value=S.mat.wall;
  ZONES.forEach(function(z){var sp=S.mat.fl[z[0]];$('fk_'+z[0]).value=sp.k;$('fc_'+z[0]).value=sp.a})
}
var rbT=null;
/* matApply: מציירים מחדש. matChanged: קודם אוכפים ניגוד בין קיר לרצפה, ורק בעורך, כשבוחרים צבע חופשי.
   בחירה מהירה (מטבח, ריצוף מוכן) קוראת ל-matApply ואינה נוגעת בקירות: שינוי קיר שלא ביקשו נקרא
   כתקלה (תומר, 22.11.2026) */
function matApply(){$('contrastNote').hidden=true;syncMat();clearTimeout(rbT);rbT=setTimeout(function(){rebuild();dirty()},140)}
function matChanged(zone){
  var n=ensureContrast(zone);matApply();var el=$('contrastNote');el.hidden=!n;el.textContent=n;
}
$('wallColor').addEventListener('input',function(){S.mat.wall=baseWall=this.value;matChanged('wall')});
$('kitSw').addEventListener('click',function(e){var b=e.target.closest('.swb');if(!b)return;S.mat.kitchen=b.dataset.c;matApply()});
$('kitColor').addEventListener('input',function(){S.mat.kitchen=this.value;matApply()});
$('floorSw').addEventListener('click',function(e){var b=e.target.closest('.flb');if(!b)return;var c=FLOOR_SW[+b.dataset.i];
  /* ריצוף אחד לכל הדירה חוץ מהחדרים הרטובים והמרפסת */
  S.mat.fl.tile=mkSpec(c[1],c[2],'tile');S.mat.fl.wood=mkSpec(c[1],c[2],'wood');if(baseWall)S.mat.wall=baseWall;matApply()});
$('floorBox').addEventListener('input',function(e){var z=e.target.dataset.z;if(!z)return;var sp=S.mat.fl[z];
  if(e.target.type==='color')S.mat.fl[z]=mkSpec(sp.k,e.target.value,z);
  else S.mat.fl[z]=mkSpec(e.target.value,sp.a,z);
  if(baseWall)S.mat.wall=baseWall;   /* הניגוד מחושב מהקיר שנבחר, לא מקיר שכבר הוזז בגלל ריצוף קודם */
  matChanged(z)});
$('matReset').addEventListener('click',function(){S.mat=styleMat(S.style);baseWall=S.mat.wall;syncMat();$('contrastNote').hidden=true;rebuild();dirty()});

/* ================= מיני-מפה במבט ראשון ================= */
var planImg=new Image();if(PLAN_IMG){planImg.crossOrigin='anonymous';planImg.src=PLAN_IMG}
var MM={x0:BOUNDS.x1-20,y0:BOUNDS.y1-20,w:BOUNDS.x2-BOUNDS.x1+40,h:BOUNDS.y2-BOUNDS.y1+40},miniC=$('miniC'),mctx=miniC.getContext('2d');
/* איפה אני: שם החדר במבט ראשון, שם הדגם במבט מלמעלה. פעם ברבע שנייה, לא בכל פריים */
var nowT=0,nowTxt='';
function nowLabel(t){
  if(t-nowT<250)return;nowT=t;var txt=OPTS.title||'';
  if(S.mode==='fp'){var x=S.fp.x/S.scale,y=S.fp.z/S.scale,r=MODEL.rooms.filter(function(r){return r.r.some(function(q){return x>=q[0]&&x<=q[2]&&y>=q[1]&&y<=q[3]})})[0];if(r)txt=r.name}
  if(txt!==nowTxt){nowTxt=txt;$('nowRoom').textContent=txt;
    $('nowSub').textContent=(S.mode==='fp'&&OPTS.title?OPTS.title+' · ':'')+'הדמיה להמחשה בלבד'}
}
var miniKey='';
function drawMini(){
  if(S.mode!=='fp')return;
  var g0=S.fpGoal,key=[S.fp.x|0,S.fp.z|0,S.fp.yaw.toFixed(2),g0?g0.x|0:'',g0?g0.z|0:'',planImg.complete,miniC.width,S.scale].join();
  if(key===miniKey)return;miniKey=key;
  var W=miniC.width,H=miniC.height,k=Math.min(W/MM.w,H/MM.h);
  mctx.fillStyle='#fff';mctx.fillRect(0,0,W,H);
  if(planImg.complete&&planImg.naturalWidth){var sx=planImg.naturalWidth/MODEL.imgW;mctx.drawImage(planImg,MM.x0*sx,MM.y0*sx,MM.w*sx,MM.h*sx,0,0,MM.w*k,MM.h*k)}
  else{
    /* לצופה אין תוכנית מקור (הדלי פרטי): המפה מצוירת מהמודל עצמו */
    MODEL.rooms.forEach(function(r){r.r.forEach(function(q){mctx.fillStyle=r.bal?'#e7dcc8':'#e9eef0';mctx.fillRect((q[0]-MM.x0)*k,(q[1]-MM.y0)*k,(q[2]-q[0])*k,(q[3]-q[1])*k)})});
    mctx.strokeStyle='#6f8188';mctx.lineWidth=2.5;
    MODEL.walls.forEach(function(w){mctx.beginPath();
      if(w.h!==undefined){mctx.moveTo((w.a-MM.x0)*k,(w.h-MM.y0)*k);mctx.lineTo((w.b-MM.x0)*k,(w.h-MM.y0)*k)}
      else{mctx.moveTo((w.v-MM.x0)*k,(w.a-MM.y0)*k);mctx.lineTo((w.v-MM.x0)*k,(w.b-MM.y0)*k)}
      mctx.stroke()});
  }
  var px=(S.fp.x/S.scale-MM.x0)*k,py=(S.fp.z/S.scale-MM.y0)*k;
  if(S.fpGoal){var gx=(S.fpGoal.x/S.scale-MM.x0)*k,gy=(S.fpGoal.z/S.scale-MM.y0)*k;mctx.strokeStyle='#0b9aa5';mctx.lineWidth=3;mctx.beginPath();mctx.arc(gx,gy,9,0,6.3);mctx.stroke()}
  mctx.save();mctx.translate(px,py);mctx.rotate(S.fp.yaw);mctx.fillStyle='rgba(11,154,165,.3)';
  mctx.beginPath();mctx.moveTo(0,0);mctx.arc(0,0,70,-Math.PI/2-0.7,-Math.PI/2+0.7);mctx.closePath();mctx.fill();mctx.restore();
  mctx.fillStyle='#0b9aa5';mctx.strokeStyle='#fff';mctx.lineWidth=3;mctx.beginPath();mctx.arc(px,py,8,0,6.3);mctx.fill();mctx.stroke();
}
function inRooms(x,y){return MODEL.rooms.some(function(r){return !r.svc&&r.r.some(function(q){return x>=q[0]&&x<=q[2]&&y>=q[1]&&y<=q[3]})})}
$('mini').addEventListener('pointerdown',function(e){
  e.preventDefault();e.stopPropagation();
  var r=this.getBoundingClientRect(),k=Math.min(miniC.width/MM.w,miniC.height/MM.h);
  var px=(e.clientX-r.left)/r.width*miniC.width/k+MM.x0,py=(e.clientY-r.top)/r.height*miniC.height/k+MM.y0;
  if(inRooms(px,py))goTo(px*S.scale,py*S.scale);
});

/* נוף מהחלונות (ניסיוני): settings.view = רשימה של {dir:'n'|'e'|'s'|'w', url, arc?, horizon?}, או אובייקט אחד (צפון). כל פנורמה על קשת
   מאחורי הדירה בכיוון שלה (n = מעל התוכנית), בגובה שבו קו האופק של התמונה יושב בגובה העיניים. הרצפה האינסופית מוסתרת בתוך הדירה, אחרת היא
   חותכת את מה שמתחת לאופק (הבניינים). הקשתות לא חופפות (ברירת מחדל 1.5 רדיאן, פחות מ-90 מעלות). כתובת יחסית באתר בלבד (לא https חיצוני).
   בלי settings.view הצופה לא משתנה */
var backdrop=[],bdLoading=false;
/* נוף ברירת מחדל לכל דירה בעיר, כשלמודל אין settings.view משלו. הפנורמות הן הדמיה (לא צילום) של עפולה. רק כש-`settings.city` נקבעה במפורש
   (`S.city` היא עיר השמש ויש לה ברירת מחדל), והצפון ידוע וקרוב ל-0. אחרת הכיוונים לא יתאימו לחלונות, ואז אין נוף ולא ניחוש */
var CITY_VIEWS={'עפולה':[{dir:'n',url:'/assets/views/afula-n.jpg',arc:1.55},{dir:'e',url:'/assets/views/afula-e.jpg',arc:1.55},{dir:'s',url:'/assets/views/afula-s.jpg',arc:1.55},{dir:'w',url:'/assets/views/afula-s.jpg',arc:1.55}]};
function cityViewOk(){var c=SETTINGS.checks;
  return !!CITY_VIEWS[SETTINGS.city]&&Math.abs(+SETTINGS.north||0)<15&&!(Array.isArray(c)&&c.some(function(x){return x&&x.code==='no_north'}))}
var BD_THETA={s:0,e:Math.PI/2,n:Math.PI,w:-Math.PI/2};
function buildBackdrop(){
  if(bdLoading)return;bdLoading=true;
  var list=[].concat(SETTINGS.view||(cityViewOk()?CITY_VIEWS[SETTINGS.city]:0)||[]).slice(0,4);
  list.forEach(function(v){
    if(!v||!/^\/(?!\/)/.test(String(v.url||'')))return;
    new T.TextureLoader().load(v.url,function(tex){
      tex.encoding=T.sRGBEncoding;tex.wrapS=T.RepeatWrapping;tex.repeat.x=-1;tex.offset.x=1;
      var c=center(),R=span()*2.2,arc=clamp(+v.arc||1.5,.8,1.55),w=R*arc,h=w/(tex.image.width/tex.image.height),hz=clamp(+v.horizon||.42,.2,.8),
        th=BD_THETA[v.dir]!=null?BD_THETA[v.dir]:Math.PI;
      var m=new T.Mesh(new T.CylinderGeometry(R,R,h,32,1,true,th-arc/2,arc),new T.MeshBasicMaterial({map:tex,side:T.BackSide,fog:false,toneMapped:false}));
      m.position.set(c.x,EYE_H-(1-hz)*h+h/2,c.z);m.renderOrder=-1;m.visible=bdInside===true;if(m.visible){ground.visible=false;var vn=$('vnote');if(vn)vn.hidden=false}scene.add(m);backdrop.push(m);
    });
  });
}
/* ================= סיכות חדרים וכרטיס חדר (צופה בלבד) =================
   סיכה ממוספרת על כל חדר שיש בו מה להראות, וכרטיס עם שם, שטח ומידות. "כניסה לחדר" מעבירה למבט ראשון באותו חדר.
   חדר שנקרא בכמה חתיכות סמוכות (סלון שחלקו בולט, סוויטה בצורת L) הוא סיכה אחת. הכול מהמודל: אין תמונות ואין טקסט ממולא */
var PINS=[],pinSel=-1,pinsEl=null,rcardEl=null,pinV=new T.Vector3();
function rectsTouch(a,b){return a[0]<=b[2]+6&&b[0]<=a[2]+6&&a[1]<=b[3]+6&&b[1]<=a[3]+6}
function buildPins(){
  var grp=[],minPx=150/S.scale;
  MODEL.rooms.forEach(function(r){
    if(r.svc||!r.r.length||/^(corridor|other)/.test(r.id))return;
    var g=grp.filter(function(x){return x.name===r.name&&x.rooms.some(function(y){return y.r.some(function(a){return r.r.some(function(b){return rectsTouch(a,b)})})})})[0];
    if(g)g.rooms.push(r);else grp.push({name:r.name,rooms:[r]})});
  PINS=[];
  grp.forEach(function(g){
    var big=null,area=0,bal=false;
    g.rooms.forEach(function(r){bal=bal||!!r.bal;r.r.forEach(function(q){var a=(q[2]-q[0])*(q[3]-q[1]);area+=a;if(!big||a>big.a)big={a:a,q:q,r:r}})});
    if(Math.min(big.q[2]-big.q[0],big.q[3]-big.q[1])<minPx)return;
    PINS.push({name:g.name,room:big.r,ids:g.rooms.map(function(r){return r.id}),x:(big.q[0]+big.q[2])/2,z:(big.q[1]+big.q[3])/2,
      area:area*S.scale*S.scale/10000,w:(big.q[2]-big.q[0])*S.scale/100,d:(big.q[3]-big.q[1])*S.scale/100,part:big.a<.9*area,bal:bal})});
}
function initPins(){
  if(EDIT)return;buildPins();if(!PINS.length)return;
  pinsEl=document.createElement('div');pinsEl.className='pins';
  pinsEl.innerHTML=PINS.map(function(o,i){return '<button class="pin" type="button" data-i="'+i+'" aria-pressed="false" aria-label="'+esc(o.name)+'"><span>'+(i+1)+'</span></button>'}).join('');
  stage.appendChild(pinsEl);
  /* הסיכות נושאות את שם החדר: תוויות השם התלת-ממדיות מעליהן הן כפילות (צופה בלבד, ההגדרה אינה נשמרת) */
  S.labels=false;if($('labels'))$('labels').checked=false;modeScene();
  rcardEl=document.createElement('div');rcardEl.className='rcard';rcardEl.hidden=true;
  rcardEl.innerHTML='<button class="rx" type="button" aria-label="סגירה">×</button><div class="rimg" role="button" tabindex="0" aria-label="הגדלת התמונה" hidden><img alt="" decoding="async"><span>הדמיה להמחשה בלבד</span><i class="rzi" aria-hidden="true"></i></div><div class="rk"></div><h3 class="rn"></h3>'+
    '<div class="rs"><div><small>שטח</small><b class="ra"></b></div><div><small>מידות</small><b class="rd"></b></div></div>'+
    '<div class="ra2"><button class="go" type="button">כניסה לחדר</button><button class="nx" type="button">החדר הבא</button></div>';
  stage.appendChild(rcardEl);
  pinsEl.addEventListener('click',function(e){var b=e.target.closest('.pin');if(b)pickPin(+b.dataset.i)});
  rcardEl.querySelector('.rimg img').addEventListener('error',function(){this.parentNode.hidden=true});
  rcardEl.querySelector('.go').addEventListener('click',function(){enterPin(pinSel)});
  rcardEl.querySelector('.nx').addEventListener('click',function(){pickPin((pinSel+1)%PINS.length)});
  rcardEl.querySelector('.rx').addEventListener('click',closePin);
  var rb=rcardEl.querySelector('.rimg');rb.addEventListener('click',roomZoomOpen);
  rb.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();roomZoomOpen()}});
}
/* הגדלת תמונת ההדמיה: אותה תמונה עוברת מהכרטיס למסך (FLIP עם clip-path, כך שגם החיתוך 5:2 נפתח בתנועה),
   ולחיצה נוספת, Esc או סגירת הכרטיס מחזירות אותה למקומה. בלי תנועה למי שביקש/ה פחות תנועה */
var rzEl=null;
function rzMotion(){return !(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}
function rzFrames(img,src,out){
  var r0=src.getBoundingClientRect(),r1=img.getBoundingClientRect();if(!r1.width||!r0.width)return null;
  var k=r0.width/r1.width,ty=r0.top+r0.height/2-r1.top-r1.height*k/2,tx=r0.left-r1.left,v=Math.max(0,(r1.height*k-r0.height)/2/k);
  var a={transform:'translate('+tx+'px,'+ty+'px) scale('+k+')',clipPath:'inset('+v+'px 0px round '+(22/k)+'px '+(22/k)+'px 0 0)'},b={transform:'none',clipPath:'inset(0px 0px round 14px)'};
  return out?[b,a]:[a,b];
}
function roomZoomOpen(){
  if(rzEl||!rcardEl)return;var box=rcardEl.querySelector('.rimg'),im=box.firstChild,u=im.getAttribute('src');if(!u)return;
  rzEl=document.createElement('div');rzEl.className='rzoom';rzEl.setAttribute('role','dialog');rzEl.setAttribute('aria-label','הדמיית החדר בהגדלה');
  rzEl.innerHTML='<figure><img alt="" decoding="async"><figcaption>'+esc(rcardEl.querySelector('.rn').textContent)+' · הדמיה להמחשה בלבד</figcaption></figure><button type="button" class="rzc" aria-label="סגירה">×</button>';
  var zi=rzEl.querySelector('img');zi.alt=im.alt;zi.src=u;stage.appendChild(rzEl);rzEl.querySelector('.rzc').focus({preventScroll:true});
  rzEl.addEventListener('click',roomZoomClose);
  var go=function(){if(!rzEl)return;var fr=rzMotion()&&rzFrames(zi,box,false);rzEl.classList.add('on');box.classList.add('lift');
    if(fr){zi.animate(fr,{duration:460,easing:'cubic-bezier(.2,.85,.2,1)'});rzEl.querySelector('figcaption').animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:380,delay:220,easing:'ease-out',fill:'backwards'})}};
  if(zi.complete)go();else{zi.addEventListener('load',go);zi.addEventListener('error',roomZoomClose)}
}
function roomZoomClose(now){
  if(!rzEl)return;var el=rzEl,box=rcardEl&&rcardEl.querySelector('.rimg'),zi=el.querySelector('img');rzEl=null;
  var done=function(){el.remove();if(box)box.classList.remove('lift');if(box&&now!==true&&box.offsetParent)box.focus({preventScroll:true})};
  var fr=now!==true&&rzMotion()&&box&&box.offsetParent&&rzFrames(zi,box,true);
  el.classList.remove('on');
  if(!fr){done();return}
  var a=zi.animate(fr,{duration:360,easing:'cubic-bezier(.5,0,.2,1)',fill:'forwards'});a.onfinish=done;a.oncancel=done;
}
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&rzEl){e.stopPropagation();roomZoomClose()}},true);
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!rzEl&&window.parent!==window)try{window.parent.postMessage('t3-esc',location.origin)}catch(_){}});
/* settings.room_images = {מזהה חדר: כתובת}: הדמיית AI לחדר, בכתובת יחסית באתר בלבד. בלעדיה הכרטיס נשאר כמו שהיה */
function roomImage(o){var m=SETTINGS.room_images,u;if(!m||typeof m!=='object')return '';
  for(var i=0;i<o.ids.length;i++){u=m[o.ids[i]];if(typeof u==='string'&&/^\/assets\/tour-rooms\/[\w.-]+$/.test(u))return u}return ''}
function pickPin(i){
  var o=PINS[i];if(!o)return;pinSel=i;
  var ri=roomImage(o),box=rcardEl.querySelector('.rimg');
  var im=box.firstChild;box.hidden=!ri;
  if(ri){if(im.getAttribute('src')!==ri){im.removeAttribute('src');im.src=ri}im.alt='הדמיה של '+o.name}else im.removeAttribute('src');
  rcardEl.hidden=false;rcardEl.querySelector('.rk').textContent='חדר '+(i+1)+' מתוך '+PINS.length;rcardEl.querySelector('.rn').textContent=o.name;
  rcardEl.querySelector('.ra').textContent=o.area.toFixed(1)+' מ"ר';rcardEl.querySelector('.rd').textContent=o.w.toFixed(1)+' × '+o.d.toFixed(1)+' מ\'';
  /* חדר שאינו מלבן: המידות הן של המלבן הגדול שבו, והשטח של כולו. בלי לומר את זה הם סותרים זה את זה */
  rcardEl.querySelector('.rd').previousSibling.textContent=o.part?'מידות החלק הראשי':'מידות';
  [].forEach.call(pinsEl.children,function(b,k){b.setAttribute('aria-pressed',k===i)});
  sheet(false);
  /* קרוב לחדר, בלי לאבד את הזווית שהצופה בחר */
  var rad=clamp(Math.max(o.w,o.d)*100*2.3,520,span()*1.55);
  goView({mode:'drone',drone:{az:S.drone.az,pol:Math.min(S.drone.pol,0.9),rad:rad,tx:o.x*S.scale,tz:o.z*S.scale}});
}
function enterPin(i){var o=PINS[i];if(!o)return;closePin(true);goView({mode:'fp',fp:roomSpot(o.room)})}
function closePin(keepView){
  roomZoomClose(true);pinSel=-1;if(!rcardEl)return;rcardEl.hidden=true;[].forEach.call(pinsEl.children,function(b){b.setAttribute('aria-pressed','false')});
  if(keepView!==true)goView({mode:'drone',drone:homeDrone()});
}
var bdInside=null;
function headingFp(){return S.mode==='fp'||!!(tw&&tw.v.mode==='fp')}
function drawPins(){
  var fp=headingFp(),inside=S.mode==='fp';
  if(fp)buildBackdrop();
  if(inside!==bdInside){bdInside=inside;if(backdrop.length){backdrop.forEach(function(m){m.visible=inside});ground.visible=!inside;var vn=$('vnote');if(vn)vn.hidden=!inside}}
  if(!pinsEl)return;
  var on=S.mode==='drone'&&!fp;
  if(pinsEl.hidden!==!on)pinsEl.hidden=!on;
  if(!on){if(rcardEl&&!rcardEl.hidden&&S.mode==='fp')closePin(true);return}
  var w=stage.clientWidth,h=stage.clientHeight;camera.updateMatrixWorld();
  for(var i=0;i<PINS.length;i++){var o=PINS[i],b=pinsEl.children[i];
    pinV.set(o.x*S.scale,90,o.z*S.scale).project(camera);
    var vis=pinV.z<1&&Math.abs(pinV.x)<1.05&&Math.abs(pinV.y)<1.05;
    b.style.display=vis?'':'none';if(vis)b.style.transform='translate('+Math.round((pinV.x+1)/2*w)+'px,'+Math.round((1-pinV.y)/2*h)+'px)'}
}

/* ================= לולאה ================= */
function resize(){var r=stage.getBoundingClientRect();if(!r.width)return;renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();if(S.mode==='fp'&&!tw)applyCamera()}
new ResizeObserver(resize).observe(stage);
var last=performance.now();
/* מדידת ביצועים: ?perf=1 בכתובת מציג בפינה FPS, קריאות ציור, משולשים, טקסטורות וגאומטריות. נועד להרצה בטלפון אמיתי (בדפדפן בלי כרטיס מסך FPS אינו אמין) */
var perfEl=null,perfFrames=0,perfT=0,perfWorst=0;
if(/[?&]perf=1/.test(location.search)){
  perfEl=document.createElement('div');perfEl.setAttribute('aria-hidden','true');
  perfEl.style.cssText='position:fixed;left:6px;bottom:96px;z-index:99;background:rgba(0,0,0,.72);color:#9ff;font:11px/1.35 monospace;padding:5px 7px;border-radius:6px;white-space:pre;direction:ltr;pointer-events:none';
  document.body.appendChild(perfEl);
}
function perfTick(now,dt){
  if(!perfEl)return;perfFrames++;perfT+=dt;perfWorst=Math.max(perfWorst,dt);
  if(perfT<1)return;var i=renderer.info,mem=window.performance&&performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576)+'MB':'-';
  perfEl.textContent='FPS '+Math.round(perfFrames/perfT)+'  worst '+Math.round(perfWorst*1000)+'ms\ncalls '+i.render.calls+'  tris '+i.render.triangles+'\ntex '+i.memory.textures+'  geo '+i.memory.geometries+'  heap '+mem+'\nstyle '+S.style+'  dpr '+renderer.getPixelRatio();
  perfFrames=0;perfT=0;perfWorst=0;
}
function loop(now){
  requestAnimationFrame(loop);
  var raw=(now-last)/1000,dt=Math.min(.05,raw);last=now;perfTick(now,raw);
  if(playing){S.time=(S.time+dt*1.6)%24;updateSun()}
  stepTween(now);
  if(!tw&&S.mode==='fp')walk(dt);
  if(waterTex){waterTex.offset.x=now*.000025;waterTex.offset.y=now*.000018}
  applyCamera();updSel();drawCompass();drawMini();nowLabel(now);drawPins();
  renderer.render(scene,camera);
}

/* ================= אתחול ================= */
/* מה שדורש בדיקה אחרי קריאה אוטומטית (settings.checks, קודים מ-_shared/plan-model.ts). הניסוח כאן */
var CHECK_TEXT={
  rooms_dropped:function(c){return c.n+' חללים לא זוהו והושמטו. השוו לתוכנית המקור.'},
  diagonal_walls:function(c){return c.n+' קירות אלכסוניים לא נכנסו למודל.'},
  scale_estimated:function(c){return 'קנה המידה משוער ('+({area:'לפי שטח הדירה',door:'לפי רוחב דלת',default:'ברירת מחדל'}[c.source]||'הערכה')+'). כיילו לפי מידה ידועה.'},
  scale_inconsistent:function(){return 'המידות הכתובות בתוכנית אינן עקביות. כיילו לפי מידה ידועה.'},
  walls_inferred:function(){return 'הקירות הפנימיים והדלתות שוחזרו מגבולות החדרים, כי לא נקראו מהתוכנית. השוו לתוכנית המקור.'},
  no_north:function(){return 'לא נמצא חץ צפון בתוכנית. הזינו את כיוון הצפון בלשונית "שמש".'},
  no_entrance:function(){return 'דלת הכניסה לא נקראה מהתוכנית. הוסיפו דלת בקיר החיצוני בלשונית "קירות", כדי שההליכה בסיור תתחיל משם.'},
  rooms_mismatch:function(c){return 'ציינתם '+c.declared+' חדרים, והתוכנית נקראה עם '+c.found+'. בדקו שלא חסר חדר.'},
  model_uncertain:function(c){return 'לא היה ברור בקריאה: '+(Array.isArray(c.notes)?c.notes.join(' · '):'')+'. השוו לתוכנית המקור.'}
};
function fillChecks(){
  var box=$('checksBox');if(!box)return;
  var list=(Array.isArray(SETTINGS.checks)?SETTINGS.checks:[]).filter(function(c){return c&&CHECK_TEXT[c.code]});
  box.hidden=!EDIT||!list.length;
  box.innerHTML=list.length?'<b>מה לבדוק לפני פרסום</b><ul>'+list.map(function(c){return '<li>'+esc(CHECK_TEXT[c.code](c))+'</li>'}).join('')+'</ul>':'';
}
function dropChecks(codes){
  if(!Array.isArray(SETTINGS.checks))return;
  SETTINGS.checks=SETTINGS.checks.filter(function(c){return codes.indexOf(c&&c.code)<0});fillChecks();
}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]})}

/* המבט מלמעלה שבו הסיור נפתח, וגם זה של תמונת השער */
function homeDrone(){var c=center();return {az:0.35,pol:0.95,rad:span()*1.55,tx:c.x,tz:c.z}}
/* תמונת השער של הסיור (דף הנכס): מבט מלמעלה קרוב, קירות חתוכים (כך רואים את החדרים), 4:3, בלי תוויות.
   מחזירה Promise של Blob (JPEG), או null כשאי אפשר לצלם עכשיו (באמצע מעבר, במה בלי גודל).
   הציור וההעתקה באותה משימה, ולכן המסך אינו מהבהב: עד הציור הבא של הלולאה המצב של הבעלים כבר חזר.
   **התמונה ציבורית:** שכבות של העורך (תוכנית המקור, סימוני בחירה) מוסתרות לפני הציור. שכבת עזר חדשה נכנסת לרשימה.
   modeScene ולא syncMode, כדי שהרמז והמיקוד לא יקפצו בכל שמירה */
var POSTER_W=1200,POSTER_H=900;
function poster(){
  if(tw||!stage.getBoundingClientRect().width)return null;
  var prev={mode:S.mode,drone:S.drone,cut:S.cut,labels:S.labels},pr=renderer.getPixelRatio(),size=renderer.getSize(new T.Vector2()),asp=camera.aspect;
  var h=homeDrone(),hid=[],out=document.createElement('canvas');
  h.pol=0.8;h.rad=span()*1.42;
  /* applyCut בונה מחדש את המתאר, ולכן רק כשהחיתוך באמת משתנה */
  function set(o){var ch=S.mode!==o.mode||S.cut!==o.cut;S.mode=o.mode;S.drone=o.drone;S.cut=o.cut;S.labels=o.labels;modeScene();if(ch)applyCut()}
  try{
    set({mode:'drone',drone:h,cut:true,labels:false});
    [planMesh,selBox,wBox,marker].forEach(function(o){if(o&&o.visible){o.visible=false;hid.push(o)}});
    renderer.setPixelRatio(1);renderer.setSize(POSTER_W,POSTER_H,false);
    camera.aspect=POSTER_W/POSTER_H;camera.updateProjectionMatrix();applyCamera();
    renderer.render(scene,camera);
    out.width=POSTER_W;out.height=POSTER_H;
    out.getContext('2d').drawImage(canvas,0,0,POSTER_W,POSTER_H);
  }finally{
    hid.forEach(function(o){o.visible=true});
    renderer.setPixelRatio(pr);renderer.setSize(size.x,size.y,false);
    camera.aspect=asp;camera.updateProjectionMatrix();
    set(prev);
  }
  return new Promise(function(ok){out.toBlob(ok,'image/jpeg',.82)});
}

/* פנורמה 360 (equirectangular, יחס 2:1) מנקודה בתוכנית, בגובה העיניים: שש פאות של 90 מעלות שנתפרות בצד הלקוח.
   מרכז התמונה הוא "צפונה" בתוכנית (מינוס z) וימינה הוא x חיובי, כמו yaw של Pannellum. אותו הליך ניקוי כמו poster() */
function pano(px,py,W){
  if(tw||!stage.getBoundingClientRect().width)return null;
  W=W||4096;var F=W/4,H=W/2,s=S.scale;
  var prev={mode:S.mode,drone:S.drone,cut:S.cut,labels:S.labels},pr=renderer.getPixelRatio(),size=renderer.getSize(new T.Vector2()),asp=camera.aspect,fov=camera.fov;
  var pos=camera.position.clone(),quat=camera.quaternion.clone(),hid=[];
  function set(o){var ch=S.mode!==o.mode||S.cut!==o.cut;S.mode=o.mode;S.drone=o.drone;S.cut=o.cut;S.labels=o.labels;modeScene();if(ch)applyCut()}
  var DIRS=[[1,0,0,0,1,0],[-1,0,0,0,1,0],[0,0,1,0,1,0],[0,0,-1,0,1,0],[0,1,0,0,0,-1],[0,-1,0,0,0,1]],faces=[],tmp=document.createElement('canvas');
  tmp.width=tmp.height=F;var tc=tmp.getContext('2d');
  try{
    set({mode:'fp',drone:S.drone,cut:false,labels:false});
    [planMesh,selBox,wBox,marker].forEach(function(o){if(o&&o.visible){o.visible=false;hid.push(o)}});
    renderer.setPixelRatio(1);renderer.setSize(F,F,false);
    camera.aspect=1;camera.fov=90;camera.updateProjectionMatrix();
    DIRS.forEach(function(d){
      var f=new T.Vector3(d[0],d[1],d[2]),u=new T.Vector3(d[3],d[4],d[5]);
      camera.position.set(px*s,EYE_H,py*s);camera.up.copy(u);camera.lookAt(camera.position.clone().add(f));camera.updateMatrixWorld(true);
      renderer.render(scene,camera);tc.drawImage(canvas,0,0,F,F);
      faces.push({f:f,u:u,r:new T.Vector3().crossVectors(f,u),px:tc.getImageData(0,0,F,F).data});
    });
  }finally{
    hid.forEach(function(o){o.visible=true});
    camera.up.set(0,1,0);camera.position.copy(pos);camera.quaternion.copy(quat);
    renderer.setPixelRatio(pr);renderer.setSize(size.x,size.y,false);
    camera.aspect=asp;camera.fov=fov;camera.updateProjectionMatrix();
    set(prev);
  }
  var out=document.createElement('canvas');out.width=W;out.height=H;
  var oc=out.getContext('2d'),img=oc.createImageData(W,H),o=img.data,d=new T.Vector3();
  for(var y=0;y<H;y++){var lat=Math.PI/2-(y+.5)/H*Math.PI,cl=Math.cos(lat),sl=Math.sin(lat);
    for(var x=0;x<W;x++){var lon=(x+.5)/W*2*Math.PI-Math.PI;
      d.set(Math.sin(lon)*cl,sl,-Math.cos(lon)*cl);
      var best=null,bd=-2;for(var i=0;i<6;i++){var dd=d.dot(faces[i].f);if(dd>bd){bd=dd;best=faces[i]}}
      var X=(d.dot(best.r)/bd+1)/2*F,Y=(1-d.dot(best.u)/bd)/2*F,xi=Math.min(F-1,Math.max(0,X|0)),yi=Math.min(F-1,Math.max(0,Y|0)),k=(yi*F+xi)*4,q=(y*W+x)*4;
      o[q]=best.px[k];o[q+1]=best.px[k+1];o[q+2]=best.px[k+2];o[q+3]=255}}
  oc.putImageData(img,0,0);
  return new Promise(function(ok){out.toBlob(ok,'image/jpeg',.92)});
}

function init(){
  fillCities();fillCat();fillCal();buildMatUI();
  resetFurn();
  /* ההגדרות קודם: זוויות ברירת המחדל תלויות בקנה המידה */
  load({settings:OPTS.settings||{},views:OPTS.views,lights:OPTS.lights});
  if(!VIEWS.length)VIEWS=defaultViews();
  if(!LIGHTS.length)LIGHTS=defaultLights();
  if(!CITIES[S.city])S.city='עפולה';
  S.fp=startFp();
  S.drone=homeDrone();
  $('app').classList.toggle('viewer',!EDIT);
  selTab(EDIT?'dims':'style');
  fillChecks();
  marker=new T.Mesh(new T.RingGeometry(14,22,32),new T.MeshBasicMaterial({color:lin(0x0b9aa5),transparent:true,opacity:.9,depthTest:false,side:T.DoubleSide}));
  marker.rotation.x=-Math.PI/2;marker.renderOrder=8;marker.visible=false;scene.add(marker);
  syncInputs();syncMat();fillChips();rebuild();selTools();resize();syncMode();applyCamera();initPins();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){rebuild()});
  requestAnimationFrame(loop);
}
init();
return {data:payload,poster:poster,pano:pano};
}};
