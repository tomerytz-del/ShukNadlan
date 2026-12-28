/* ============================================================================
   tour3d.js - הדף /tour3d: הסיור התלת-ממדי מתוכנית דירה (docs/plan-3d-tour.md)

   שלושה מצבים, לפי הכתובת ומי שמחובר/ת:
     /tour3d?m=<id>          צופה. כל גולש/ת, כשהדגם פורסם. בלי התחברות.
     /tour3d?m=<id>&edit=1   עורך. רק לבעלים של הדגם.
     /tour3d                 "הסיורים שלי" ויצירת סיור חדש. דורש התחברות.
     /tour3d?pkg=<id>        אותו דבר, עם חלון סיור 360 של הדגם פתוח.

   מה שהדף אינו עושה, בכוונה (הסקיל plan-3d-tour):
     * אינו כותב שורה חדשה, מחיר או סטטוס. יצירה, מראה וחיוב עוברים ב-Edge Function
       plan-model; הדפדפן מעדכן רק name, model, settings, views, lights, published.
     * אינו קורא select('*'): ההרשאה לפי עמודות, ו-* מחזיר permission denied.
     * נתיב תוכנית המקור לעולם אינו מגיע לכאן. לעורך יש כתובת חתומה לשעה (plan_url).
   ============================================================================ */
(function(){
'use strict';
var SUPABASE_URL='https://obookujgolazrwycsiyn.supabase.co';
var SUPABASE_ANON_KEY='sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
var FN_URL=SUPABASE_URL+'/functions/v1/plan-model',TOUR_FN_URL=SUPABASE_URL+'/functions/v1/tour-package';
var COLS='id,name,status,published,project_id,model,settings,views,lights,updated_at,tour_id,floor_no,floor_label';
/* Three.js r128 משני CDN, עם SRI: קובץ שהשתנה אצל הספק נחסם בדפדפן ולא רץ בדף שיש בו סשן מחובר.
   ה-hash חושב על הקובץ של jsdelivr (זהה לחבילת npm three@0.128.0), ולכן הוא ראשון. cdnjs מגיש את אותה
   חבילה; אם הקובץ שם שונה בבייט, הוא ייחסם והטעינה תיפול חזרה לראשון שהצליח */
var THREE_SRI='sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu';
var THREE_SRC=['https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js','https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'];
var MAX_FILE=6000000;   /* כמו ב-MAX_B64 בשרת (8,000,000 ב-base64): 6*1024*1024 עבר כאן ונפל שם */
/* PDF: נפתח בדפדפן ומומר לתמונה, והשרת מקבל תמונה כמו תמיד. pdf.js נטען רק כשנבחר PDF, מ-/vendor/ (ה-CSP מתיר
   עובד רק מהאתר עצמו, ולכן לא מ-CDN). בשלב הזה רק בחשבון ללא חיוב: קריאת Gemini על גיליון שלם עוד לא נבדקה */
var PDF_BASE='/vendor/pdfjs-dist@6.5.438/',PDF_MAX=20*1024*1024,PDF_SIDE=2400;
function isPdf(f){return !!f&&(f.type==='application/pdf'||/\.pdf$/i.test(f.name))}
/* העמוד של התוכנית: זה שיש בו הכי הרבה מספרים שנראים כמו מידות (355, -435-). בחוברת עמוד המפרט כמעט בלי */
async function pdfOpen(file){
  var lib=await import(PDF_BASE+'pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc=PDF_BASE+'pdf.worker.min.mjs';
  var task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false}),doc=await task.promise;
  var best=1,top=-1;
  for(var i=1;i<=Math.min(doc.numPages,12)&&doc.numPages>1;i++){
    var tc=await (await doc.getPage(i)).getTextContent(),n=tc.items.filter(function(t){return /^-?\d{2,4}-?$/.test(String(t.str).trim())}).length;
    if(n>top){top=n;best=i}
  }
  return {doc:doc,task:task,pages:doc.numPages,best:best,lib:lib};
}
/* קווי הקירות מה-PDF, באותם פיקסלים של התמונה ששולחים. ייצוא AutoCAD שומר את הקווים בקואורדינטות המקור, ולכן
   הקירות מדויקים עד הסנטימטר (docs/plan-3d-tour.md, "קירות מ-PDF וקטורי"). רק קווים ישרים אופקיים ואנכיים, לפי עובי עט;
   הבחירה איזה עט הוא הקירות נעשית בשרת (plan-vector.ts, שם גם אותן מגבלות של 6 עטים ו-2000 קווים). כל כשל כאן הוא "בלי וקטור": התמונה לבדה נקראת כמו תמיד.
   מעקב אחרי save/restore/transform, עובי קו (גם מ-ExtGState), קו מקווקו (מדלגים עליו: ציר או מידה, לא קיר) ו-form xobject, כי ה-transform של כל קו קובע את מקומו ואת עוביו */
function pdfVector(lib,ol,v){
  var O=lib.OPS,F=ol.fnArray,A=ol.argsArray;
  var STROKE={};[O.stroke,O.closeStroke,O.fillStroke,O.eoFillStroke,O.closeFillStroke,O.closeEOFillStroke].forEach(function(o){if(o!==undefined)STROKE[o]=1});
  var mul=function(m,n){return [m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]]};
  var ctm=v.transform.slice(),lw=1,dash=false,stack=[],pens={},MINLEN=4;
  function seg(m,x1,y1,x2,y2,w){
    var X1=m[0]*x1+m[2]*y1+m[4],Y1=m[1]*x1+m[3]*y1+m[5],X2=m[0]*x2+m[2]*y2+m[4],Y2=m[1]*x2+m[3]*y2+m[5];
    var key=Math.round(w*10)/10,p=pens[key]||(pens[key]={lw:key,h:[],v:[]});
    if(Math.abs(Y1-Y2)<0.3&&Math.abs(X1-X2)>=MINLEN)p.h.push([(Y1+Y2)/2,Math.min(X1,X2),Math.max(X1,X2)]);
    else if(Math.abs(X1-X2)<0.3&&Math.abs(Y1-Y2)>=MINLEN)p.v.push([(X1+X2)/2,Math.min(Y1,Y2),Math.max(Y1,Y2)]);
  }
  for(var i=0;i<F.length;i++){
    var f=F[i],a=A[i];
    if(f===O.save||f===O.paintFormXObjectBegin){stack.push([ctm,lw,dash]);if(f===O.paintFormXObjectBegin&&a&&a[0])ctm=mul(ctm,a[0])}
    else if(f===O.restore||f===O.paintFormXObjectEnd){var t=stack.pop();if(t){ctm=t[0];lw=t[1];dash=t[2]}}
    else if(f===O.transform)ctm=mul(ctm,a);
    else if(f===O.setLineWidth)lw=a[0];
    else if(f===O.setDash)dash=!!(a[0]&&a[0].length);
    else if(f===O.setGState)a[0].forEach(function(g){if(g[0]==='LW')lw=g[1];else if(g[0]==='D')dash=!!(g[1]&&g[1][0]&&g[1][0].length)});
    else if(f===O.constructPath&&STROKE[a[0]]&&!dash){
      var d=a[1]&&a[1][0];if(!d)continue;
      var w=lw*Math.sqrt(Math.abs(ctm[0]*ctm[3]-ctm[1]*ctm[2])),m=ctm,cx=0,cy=0,sx=0,sy=0;
      for(var k=0;k<d.length;){
        var op=d[k];
        if(op===0){cx=sx=d[k+1];cy=sy=d[k+2];k+=3}
        else if(op===1){seg(m,cx,cy,d[k+1],d[k+2],w);cx=d[k+1];cy=d[k+2];k+=3}
        else if(op===2){cx=d[k+5];cy=d[k+6];k+=7}
        else if(op===3){cx=d[k+3];cy=d[k+4];k+=5}
        else{seg(m,cx,cy,sx,sy,w);cx=sx;cy=sy;k+=1}
      }
    }
  }
  /* שישה העטים הכבדים, ובכל עט הקווים הארוכים ביותר (עד 2000 לכיוון): מגביל את גודל הבקשה בלי לאבד קירות */
  var out=Object.keys(pens).map(function(k){return pens[k]}).sort(function(p,q){return q.lw-p.lw}).slice(0,6).map(function(p){
    var cut=function(L){return L.sort(function(x,y){return (y[2]-y[1])-(x[2]-x[1])}).slice(0,2000).map(function(l){return [Math.round(l[0]*10)/10,Math.round(l[1]*10)/10,Math.round(l[2]*10)/10]})};
    return {lw:p.lw,h:cut(p.h),v:cut(p.v)};
  });
  return out.length?{w:Math.round(v.width),h:Math.round(v.height),pens:out}:null;
}
/* מחזיר {blob, vector}: התמונה לשרת, והווקטור (או null) לצידה */
async function pdfToJpeg(st,no){
  var doc=st.doc,page=await doc.getPage(no),v0=page.getViewport({scale:1});
  var v=page.getViewport({scale:Math.min(PDF_SIDE/Math.max(v0.width,v0.height),8)});
  var c=document.createElement('canvas');c.width=Math.round(v.width);c.height=Math.round(v.height);
  var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
  /* רשימת הפעולות נתבקשת לפני הציור ומחכים לשתיהן יחד: אחרת pdf.js מנתח את העמוד פעמיים */
  var olP=page.getOperatorList(),rd=page.render({canvasContext:x,viewport:v}).promise;
  olP.catch(function(){});await rd;
  var vector=null;try{vector=pdfVector(st.lib,await olP,v)}catch(e){vector=null}
  try{
    for(var q of [.9,.7,.5]){var b=await new Promise(function(ok){c.toBlob(ok,'image/jpeg',q)});if(b&&b.size<=MAX_FILE)return {blob:b,vector:vector}}
  }finally{c.width=c.height=0}
  throw {error:'image_too_large'};
}

var $=function(id){return document.getElementById(id)};
function esc(s){return escapeHtml(s)}
var sb=window.supabase?window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY):null;
var params=new URLSearchParams(location.search);
var MID=params.get('m'), WANT_EDIT=params.get('edit')==='1';
/* ?embed=1: הדף נטען ב-iframe בדף הנכס. בלי קישור "עריכת הסיור" (בעל הנכס שמבקר בדף הציבורי שלו) */
if(params.get('embed')==='1')document.body.classList.add('embed');
var homeBody=$('homeBody');

/* קודים שהפונקציה והמסד מחזירים. detail בעברית מהשרת גובר; השאר דרך FriendlyError */
var CODE_TEXT={
  tier_required:'יצירת סיור חדש מתוכנית אינה זמינה כרגע בחשבון הזה.',
  insufficient_balance:'אין מספיק יתרה בארנק. טענו את הארנק ונסו שוב.',
  not_your_project:'הפרויקט אינו שייך לחשבון הזה.',
  model_in_progress:'הדגם עדיין בהכנה. אפשר להעביר אותו לארכיון אחרי שהקריאה מסתיימת.',
  pdf_failed:'אי אפשר לקרוא את קובץ ה-PDF. נסו לשמור את התוכנית כתמונה.',
  image_too_large:'התמונה גדולה מדי. עד 6MB.',
  plan_multi_unit:'בקובץ יש יותר מדירה אחת. העלו קובץ נפרד לכל נכס, עם תוכנית של דירה אחת בלבד.',
  mirror_source_invalid:'אי אפשר ליצור תמונת מראה מהדגם הזה.',
  forbidden:'אין לחשבון הזה הרשאה לפעולה.',
  unauthorized:'צריך להתחבר מחדש.',
  mfa_required:'נדרש אימות דו-שלבי. היכנסו מחדש לאזור האישי ונסו שוב.',
  not_found:'הסיור לא נמצא.',
  name_required:'חסר שם לדגם.',
  missing_fields:'חסרים פרטים. בדקו את השם ואת קובץ התוכנית.',
  gemini_not_configured:'קריאת התוכנית אינה זמינה כרגע. לא בוצע חיוב.'
};
function heText(e){
  if(e&&typeof e.detail==='string'&&/[֐-׿]/.test(e.detail))return e.detail;
  var code=e&&(e.error||e.code);
  if(code&&CODE_TEXT[code])return CODE_TEXT[code];
  return window.FriendlyError?FriendlyError.text(e):'משהו השתבש. נסו שוב בעוד רגע.';
}
function tourUrl(id,edit){return '/tour3d?m='+encodeURIComponent(id)+(edit?'&edit=1':'')}
/* ברירת המחדל רק עד שהמחיר מגיע מ-plan_model_quote; המחיר האמיתי ב-pricing_config */
function priceOf(q){return q&&q.price!=null&&isFinite(+q.price)?+q.price:49}
function money(n){return '₪'+(Math.round(+n*100)/100).toLocaleString('he-IL')}
function show(html){homeBody.innerHTML=html}
function fail(text,linkHtml){show('<div class="card"><p class="msg bad">'+esc(text)+'</p>'+(linkHtml||'')+'</div>')}

async function token(){var r=await sb.auth.getSession();return r.data&&r.data.session?r.data.session.access_token:null}
/* צילום מטלפון נשמר לפעמים שכוב, עם סיבוב ב-EXIF: הדפדפן מסובב והשרת לא. מיישרים את הקובץ עצמו, כדי שהקריאה, המדידה והתצוגה יראו אותה תמונה */
async function upright(file){
  if(file.type!=='image/jpeg')return file;
  var head=new Uint8Array(await file.slice(0,65536).arrayBuffer()),exif=false;
  for(var i=2;i+10<head.length&&head[i]===0xff&&head[i+1]!==0xda;i+=2+(head[i+2]<<8|head[i+3]))if(head[i+1]===0xe1&&head[i+4]===0x45&&head[i+5]===0x78&&head[i+6]===0x69&&head[i+7]===0x66)exif=true;
  if(!exif)return file;
  var im=await createImageBitmap(file),k=Math.min(1,4000/Math.max(im.width,im.height)),c=document.createElement('canvas');
  c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);
  try{
    c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    for(var q of [.92,.8]){var b=await new Promise(function(ok){c.toBlob(ok,'image/jpeg',q)});if(b&&b.size<=MAX_FILE)return b}
    return file;
  }finally{im.close();c.width=c.height=0}
}
function blobB64(b){return new Promise(function(ok,no){var fr=new FileReader();fr.onload=function(){ok(String(fr.result).split(',')[1]||'')};fr.onerror=no;fr.readAsDataURL(b)})}
async function callFn(body,url){
  var t=await token();if(!t)throw {error:'unauthorized'};
  var res=await fetch(url||FN_URL,{method:'POST',headers:{'Content-Type':'application/json',apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+t},body:JSON.stringify(body)});
  var data=null;try{data=await res.json()}catch(e){}
  if(!res.ok||!data||data.error)throw (data||{error:'http_'+res.status});
  return data;
}
function loadScript(list,i){
  return new Promise(function(ok,no){
    if(window.THREE)return ok();
    if(i>=list.length)return no(new Error('three'));
    var s=document.createElement('script');s.integrity=THREE_SRI;s.crossOrigin='anonymous';s.referrerPolicy='no-referrer';s.src=list[i];
    s.onload=function(){ok()};s.onerror=function(){loadScript(list,i+1).then(ok,no)};
    document.head.appendChild(s);
  });
}

/* ================= צופה ועורך ================= */
async function openModel(){
  /* Three.js יורד במקביל לקריאת הדגם, לא אחריה */
  var threeP=loadScript(THREE_SRC,0);threeP.catch(function(){});
  var r=await sb.from('plan_models').select(COLS).eq('id',MID).maybeSingle();
  /* האתר עולה לפני המיגרציה: עד שעמודות הקומה קיימות במסד, קוראים בלעדיהן במקום להציג "הסיור אינו זמין" */
  if(r.error)r=await sb.from('plan_models').select(COLS.replace(',tour_id,floor_no,floor_label','')).eq('id',MID).maybeSingle();
  if(r.error)return fail(heText(r.error));
  var m=r.data;
  if(!m)return fail('הסיור אינו זמין. ייתכן שהוא עדיין לא פורסם, או שהקישור אינו נכון.');

  /* בעלות: my_plan_models מזהה לפי ה-JWT. גולש/ת לא מחובר/ת פשוט אינו/ה בעלים */
  var mine=false;
  if(await token()){
    var mm=await sb.rpc('my_plan_models');
    mine=!mm.error&&(mm.data||[]).some(function(x){return x.id===m.id});
  }
  if(m.status!=='ready'){
    return fail(m.status==='failed'?'קריאת התוכנית נכשלה, והחיוב הוחזר לארנק. אפשר לנסות שוב עם תמונה חדה יותר.':'התוכנית עדיין בקריאה. רעננו בעוד דקה.',
      mine?'<a class="btn" href="/tour3d">לכל הסיורים שלי</a>':'');
  }
  var edit=mine&&WANT_EDIT;
  var planUrl='';
  if(edit){try{planUrl=(await callFn({action:'plan_url',model_id:m.id})).url||''}catch(e){/* בלי תוכנית מקור העורך עובד, רק בלי שכבת ההשוואה */}}
  /* עיר הדירה לנוף מהחלונות: לפי הנכס שהסיור מקושר אליו. במקביל להורדת Three.js, וכל כשל הוא "בלי נוף" ולא שגיאה.
     settings.city נקבעת רק אם חסרה, ורק לעיר שיש לה פנורמות (assets/plan3d.js, CITY_VIEWS) */
  var cityP=(m.settings&&m.settings.city)?Promise.resolve(null):sb.from('plan_models').select('property_id').eq('id',m.id).maybeSingle().then(function(x){
    var pid=x&&x.data&&x.data.property_id;
    return pid?sb.from('properties').select('city').eq('id',pid).maybeSingle().then(function(y){return y&&y.data&&y.data.city||null}):null;
  }).catch(function(){return null});
  try{await threeP}catch(e){return fail('הסיור לא נטען. בדקו את החיבור לרשת ורעננו.')}

  var st=m.settings||{};
  var propCity=await cityP;if(propCity&&!st.city)st=Object.assign({},st,{city:propCity});
  document.title=m.name+' | סיור תלת-ממדי | שוק נדל״ן';
  $('mName').textContent=m.name;
  var sub=[];if(+st.declared_area_sqm>0)sub.push('שטח דירה '+st.declared_area_sqm+' מ"ר');
  if(+st.declared_balcony_sqm>0)sub.push('מרפסת '+st.declared_balcony_sqm+' מ"ר');
  $('mSub').textContent=sub.join(', ');
  $('grabTxt').textContent=m.name+' · הדמיה להמחשה בלבד';
  if(mine&&!edit){
    var a=document.createElement('a');a.className='back';a.href=tourUrl(m.id,true);a.textContent='עריכת הסיור';
    $('mSub').after(a);
  }
  /* קומות של אותו נכס: כל קומה דגם נפרד, והצופה בוחר/ת ביניהן. RLS מחזיר לצופה רק קומות שפורסמו */
  if(m.tour_id){
    /* בלי await: הסיור נפתח מיד, וכפתורי הקומות מצטרפים כשהתשובה מגיעה */
    sb.from('plan_models').select('id,floor_no,floor_label').eq('tour_id',m.tour_id).eq('status','ready').order('floor_no',{ascending:true}).then(function(fl){
      var fs=(!fl.error&&fl.data)||[];
      if(fs.length<2)return;
      var nav=document.createElement('nav');nav.className='floors';nav.setAttribute('aria-label','בחירת קומה');
      nav.innerHTML=fs.map(function(f,i){
        var lab=f.floor_label||('קומה '+(i+1));
        return f.id===m.id?'<span class="fl on" aria-current="page">'+esc(lab)+'</span>':'<a class="fl" href="'+esc(tourUrl(f.id,edit))+'">'+esc(lab)+'</a>';
      }).join('');
      $('mSub').after(nav);
    },function(){});
  }
  $('home').hidden=true;$('app').hidden=false;

  var published=!!m.published, lastFurn=JSON.stringify((m.model&&m.model.furniture)||[])+'|'+JSON.stringify((m.model&&m.model.walls)||[]), saving=0;
  function saveState(t,bad){var el=$('saveSt');el.textContent=t;el.classList.toggle('bad',!!bad)}
  async function update(patch){
    /* RLS שחוסם מחזיר 0 שורות ולא שגיאה, ולכן סופרים את מה שחזר */
    var u=await sb.from('plan_models').update(patch).eq('id',m.id).select('id');
    if(u.error)throw u.error;
    if(!u.data||!u.data.length)throw {error:'forbidden'};
  }
  /* תמונת השער שדף הנכס מציג לפני הכניסה לסיור: צילום של הדגם, נשמר דרך plan-model (הדלי plan-posters).
     מאמץ בלבד: כישלון אינו מוצג לבעלים, ודף הנכס נשאר עם האיור הכללי */
  var viewer=null,posterT=0;
  function sendPoster(delay){
    clearTimeout(posterT);
    posterT=setTimeout(async function(){
      if(!published||!viewer)return;
      try{
        var b=await viewer.poster();
        /* באמצע מעבר מצלמה אין צילום: מנסים שוב אחריו */
        if(!b)return sendPoster(1500);
        var img=await blobB64(b);
        /* הסרה מפרסום בזמן ההמרה: לא מעלים תמונה לסיור שכבר אינו ציבורי */
        if(published)await callFn({action:'poster',model_id:m.id,image:img});
      }
      catch(e){console.warn('תמונת השער לא נשמרה:',e)}
    },delay);
  }
  /* הדלי ציבורי, ולכן סיור שהוסר מפרסום לא משאיר בו תמונה. נכשל: פתיחת העורך הבאה מנסה שוב (למטה) */
  function dropPoster(){clearTimeout(posterT);callFn({action:'poster',model_id:m.id,image:null}).catch(function(e){console.warn('תמונת השער לא נמחקה:',e)})}
  function pubUi(){$('pubBtn').textContent=published?'הסרה מפרסום':'פרסום הסיור';$('shareBtn').hidden=!published}
  if(edit){
    pubUi();
    $('pubBtn').addEventListener('click',async function(){
      this.disabled=true;
      try{await update({published:!published});published=!published;pubUi();
        if(published)sendPoster(300);else dropPoster();
        saveState(published?'הסיור פורסם. כל מי שיש לו את הקישור יכול לצפות.':'הסיור הוסר מפרסום.')}
      catch(e){saveState(e&&e.code==='23514'&&/plan_models_archived_unpublished/.test(e.message||'')?'הסיור בארכיון. משחזרים אותו מרשימת הסיורים, ואז אפשר לפרסם.':heText(e),true)}
      this.disabled=false;
    });
    $('shareBtn').addEventListener('click',function(){
      var url=location.origin+tourUrl(m.id);
      (navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){saveState('הקישור הועתק.')},function(){saveState(url)});
    });
  }
  viewer=window.Plan3D.start({
    title:m.name, model:m.model, settings:st, views:m.views, lights:m.lights, planUrl:planUrl, editable:edit,
    onSave:async function(d){
      var patch={settings:d.settings,views:d.views,lights:d.lights};
      var f=JSON.stringify(d.furniture)+'|'+JSON.stringify(d.walls);
      /* המודל עד 800KB: נשלח רק כשהריהוט או הקירות השתנו */
      if(f!==lastFurn)patch.model=Object.assign({},m.model,{furniture:d.furniture,walls:d.walls});
      var n=++saving;saveState('שומר...');
      try{await update(patch);lastFurn=f;if(n===saving)saveState('נשמר');if(edit)sendPoster(10000)}
      catch(e){if(n===saving)saveState('השמירה נכשלה. '+heText(e),true)}
    }
  });
  /* בפתיחת העורך בודקים מה יש בדלי: סיור מפורסם בלי תמונה (פורסם לפני שהייתה, או שההעלאה נכשלה) מקבל אחת אחרי
     שהטקסטורות נטענו, ותמונה שנשארה לסיור שאינו מפורסם (המחיקה נכשלה) נמחקת */
  if(edit){
    var probe=new Image();
    probe.onerror=function(){if(published)sendPoster(4000)};
    probe.onload=function(){if(!published)dropPoster()};
    probe.src=SUPABASE_URL+'/storage/v1/object/public/plan-posters/'+encodeURIComponent(m.id)+'.jpg?t='+Date.now();
  }
}

/* ================= הסיורים שלי ויצירה ================= */
var STATUS_TEXT={draft:'בהכנה',reading:'התוכנית בקריאה',ready:'מוכן',failed:'נכשל, החיוב הוחזר'};
async function openHome(){
  if(!(await token())){
    return show('<h1>סיור תלת-ממדי מתוכנית דירה</h1><p class="sub">מעלים תמונה של תוכנית, ומקבלים דירה שאפשר ללכת בה, להחליף בה סגנון ולראות את השמש לפי שעה.</p>'+
      '<div class="card"><p class="msg">כדי ליצור סיור צריך להתחבר לאזור האישי.</p><div class="chips">'+
      '<a class="btn pri" href="/crm">כניסה ליועצי נדל״ן</a><a class="btn" href="/developer-crm">כניסה ליזמים ומשווקים</a></div></div>');
  }
  var ids=await Promise.all([sb.rpc('current_agent_id'),sb.rpc('current_developer_id')]);
  var kinds=[];if(ids[0].data)kinds.push('agent');if(ids[1].data)kinds.push('developer');
  if(!kinds.length)return fail('לחשבון הזה אין אזור אישי של יועץ/ת נדל״ן או של יזם.','<a class="btn" href="/">לדף הבית</a>');
  var res=await Promise.all([sb.rpc('my_plan_models')].concat(kinds.map(function(k){return sb.rpc('plan_model_quote',{p_owner_kind:k})})));
  if(res[0].error)return fail(heText(res[0].error));
  var models=res[0].data||[], quotes={}, fmap={}, archOk=true;
  /* הקומות של הדגמים שלי בלבד: בלי in() השאילתה מחזירה גם דגמים מפורסמים של אחרים, וחתוכה ב-1,000 שורות */
  if(models.length){
    /* archived_at נוסף במיגרציה שעולה אחרי האתר: עד אז השאילתה נכשלת עליו, וחוזרים לרשימה בלי ארכיון */
    var fq=function(cols){return sb.from('plan_models').select(cols).in('id',models.map(function(x){return x.id}))};
    var fr=await fq('id,tour_id,floor_no,floor_label,property_id,archived_at');
    if(fr.error){archOk=false;fr=await fq('id,tour_id,floor_no,floor_label,property_id')}
    (fr.data||[]).forEach(function(f){fmap[f.id]=f});
  }
  kinds.forEach(function(k,i){quotes[k]=res[i+1].data||{}});

  var KIND_NAME={agent:'יועץ/ת נדל״ן',developer:'יזם / משווק'};
  /* סיור אחד לנכס: דגמים עם אותו tour_id מוצגים יחד, כל קומה בשורה משלה */
  function modelRow(x,label,sub,extra){
    var open=x.status==='ready';
    return '<div class="mrow2'+(sub?' floor':'')+'"><div class="nm"><b>'+esc(label)+'</b><small>'+esc(STATUS_TEXT[x.status]||x.status)+
      (x.mirrored_from?' · תמונת מראה':'')+'</small></div>'+
      (open?'<span class="pill'+(x.published?' on':'')+'">'+(x.published?'מפורסם':'לא מפורסם')+'</span>'+
        '<a class="btn sm pri" href="/tour3d?m='+encodeURIComponent(x.id)+'&edit=1">עריכה</a>'+
        '<a class="btn sm" href="/tour3d?m='+encodeURIComponent(x.id)+'">צפייה</a>'+
        (x.has_source_plan?'<button class="btn sm" type="button" data-plan="'+esc(x.id)+'" data-name="'+esc(x.name)+'">התוכנית המקורית</button>':'')+
        (x.owner_kind==='agent'?'<button class="btn sm" type="button" data-pkg="'+esc(x.id)+'" data-name="'+esc(x.name)+'">סיור 360</button>':'')+
        (sub?'':'<button class="btn sm" type="button" data-mirror="'+esc(x.id)+'" data-kind="'+esc(x.owner_kind)+'" data-name="'+esc(x.name)+'">תמונת מראה</button>'):'')+
      (extra||'')+'</div>'}
  var groups=[],byTour={};
  models.forEach(function(x){
    /* קומה שנכשלה (הוחזרה) אינה חלק מהקבוצה */
    var f=fmap[x.id]||{},t=x.status==='failed'?null:f.tour_id;
    if(t&&byTour[t]){byTour[t].push(x);return}
    var g=[x];groups.push(g);if(t)byTour[t]=g;
  });
  /* ארכיון: הסיור כולו (כל הקומות) עובר יחד, ולכן הקבוצה נבדקת לפי הדגם הראשון שלה */
  var isArch=function(g){return !!(fmap[g[0].id]||{}).archived_at};
  var busy=function(x){return x.status==='draft'||x.status==='reading'};
  var archived=groups.filter(isArch),active=groups.filter(function(g){return !isArch(g)});
  var archList=archived.map(function(g){
    var base=g[0];
    return '<div class="mrow2"><div class="nm"><b>'+esc(base.name)+'</b><small>'+esc(g.length>1?g.length+' קומות':(STATUS_TEXT[base.status]||base.status))+'</small></div>'+
      '<button class="btn sm" type="button" data-restore="'+esc(base.id)+'">שחזור</button></div>';
  }).join('');
  var list=active.length?active.map(function(g){
    g.sort(function(a,b){return ((fmap[a.id]||{}).floor_no||0)-((fmap[b.id]||{}).floor_no||0)});
    var base=g[0];
    var add=base.status==='ready'?'<button class="btn sm" type="button" data-addfloor="'+esc(base.id)+'" data-kind="'+esc(base.owner_kind)+'" data-name="'+esc(base.name)+'">הוספת קומה</button>':'';
    if(base.status==='ready'&&base.owner_kind==='agent')add+='<button class="btn sm" type="button" data-link="'+esc(base.id)+'" data-cur="'+esc((fmap[base.id]||{}).property_id||'')+'">'+((fmap[base.id]||{}).property_id?'מקושר לנכס':'קישור לנכס')+'</button><span class="linkbox" data-linkbox="'+esc(base.id)+'"></span>';
    /* דגם שעוד נקרא אינו עובר לארכיון: הוא באמצע חיוב */
    if(archOk&&!g.some(busy))add+='<button class="btn sm" type="button" data-archive="'+esc(base.id)+'" data-name="'+esc(base.name)+'"'+(g.some(function(x){return x.published})?' data-pub="1"':'')+'>לארכיון</button>';
    if(g.length===1)return modelRow(base,base.name,false,add);
    return '<div class="mgroup"><div class="mrow2"><div class="nm"><b>'+esc(base.name)+'</b><small>'+g.length+' קומות</small></div>'+add+'</div>'+
      g.map(function(x,i){return modelRow(x,(fmap[x.id]||{}).floor_label||('קומה '+(i+1)),true)}).join('')+'</div>';
  }).join(''):'<p class="msg">'+(archived.length?'אין סיורים פעילים. הסיורים שבארכיון למטה.':'עדיין אין סיורים. הראשון נוצר מהטופס שלמטה.')+'</p>';

  show('<h1>הסיורים התלת-ממדיים שלי</h1><p class="sub">סיור אחד לכל דגם דירה. כל הדירות מאותו דגם מציגות את אותו סיור.</p>'+
    '<div class="card"><h2>הדגמים שלי</h2>'+list+'<p class="msg" id="listMsg" role="status"></p>'+
      (archived.length?'<details class="arch"><summary>ארכיון ('+archived.length+')</summary><p class="note">סיור בארכיון אינו מפורסם ואינו מופיע בדף הנכס. שחזור מחזיר אותו לרשימה, ואת הפרסום מפעילים מחדש בעריכה.</p>'+archList+'</details>':'')+'</div>'+
    '<div class="card" id="newCard"><h2 id="newTitle">סיור חדש</h2>'+
      '<div id="addFloorBox" class="addfloorbox" hidden><p class="msg"><b id="floorFor"></b></p><div class="f"><label for="nFloor">שם הקומה</label><input id="nFloor" maxlength="40" placeholder="למשל: קומה עליונה"></div>'+
        '<p class="note">קומה נוספת היא דגם נפרד באותו מחיר, והיא מופיעה בסיור של הנכס עם בחירת קומה. סיור 360 בדף הנכס מציג קומה אחת.</p><button class="btn sm" type="button" id="floorCancel">ביטול, סיור חדש לנכס אחר</button></div>'+
      (kinds.length>1?'<div class="f"><label for="nKind">החשבון שמשלם</label><select id="nKind">'+kinds.map(function(k){return '<option value="'+k+'">'+KIND_NAME[k]+'</option>'}).join('')+'</select></div>':'')+
      '<div id="quoteBox"></div>'+
      '<div class="f"><label for="nName">שם הדגם</label><input id="nName" maxlength="120" placeholder="למשל: דגם A, 4 חדרים"></div>'+
      '<div class="row"><div class="f"><label for="nArea">שטח הדירה במ"ר (אם ידוע)</label><input id="nArea" type="number" inputmode="decimal" min="20" max="1000" step="0.1"></div>'+
        '<div class="f"><label for="nRooms">מספר חדרים (אם ידוע)</label><input id="nRooms" type="number" inputmode="decimal" min="1" max="12" step="0.5" placeholder="למשל 4"></div></div>'+
      '<p class="note">רשות. השטח עוזר לקבוע קנה מידה כשהתוכנית בלי מידות, ומספר החדרים מאפשר לסמן לכם אם חדר חסר בקריאה. הם לא משנים את מה שנקרא מהתוכנית.</p>'+
      '<div class="f"><label for="nFile" id="nFileLbl">תמונת התוכנית (JPG, PNG או WebP, עד 6MB)</label><input id="nFile" type="file" accept="image/jpeg,image/png,image/webp"></div>'+
      '<p class="note">תוכנית של דירה אחת בקובץ. יש כמה נכסים או כמה דירות בגיליון? העלו קובץ נפרד לכל נכס. יש יותר מקומה אחת? כל קומה קובץ נפרד.</p>'+
      '<div class="f" id="nPageBox" hidden><label for="nPage">איזה עמוד הוא התוכנית?</label><select id="nPage"></select></div>'+
      '<p class="note">תוכנית חדה, ישרה ועם מידות כתובות נותנת את התוצאה המדויקת ביותר. אחרי הקריאה אפשר לכייל מידות ולתקן.</p>'+
      '<div class="ck"><input type="checkbox" id="nOk"><label for="nOk" id="nOkLbl"></label></div>'+
      '<div><button class="btn pri" id="nGo" type="button" disabled>יצירת הסיור</button></div>'+
      '<div id="nWait"></div>'+
      '<p class="msg" id="nMsg" role="status"></p>'+
    '</div>');

  function kind(){return $('nKind')?$('nKind').value:kinds[0]}
  function quoteUi(keep){
    var k=kind(),q=quotes[k]||{},price=priceOf(q),bal=+q.balance||0,html='';
    if(!q.eligible)html='<p class="msg bad">יצירת סיורים חדשים מתוכנית מושהית זמנית, בזמן שאנחנו משפרים את דיוק הקריאה. סיורים קיימים זמינים כרגיל.</p>';
    else{
      html='<p class="msg">'+(price?'<b>'+money(price)+(floorBase?' לקומה':' לדגם')+'</b>, לפני מע״מ, מהארנק.'+(k==='agent'?' המחיר כולל סיור תלת-ממדי וסיור 360 לדף הנכס.':''):'<b>ללא חיוב</b> בחשבון הזה.')+(price?' היתרה בארנק: '+money(bal)+'.':'')+'</p>';
      if(bal<price)html+='<a class="btn sm" href="/checkout?product='+(k==='agent'?'wallet':'developer_wallet')+'&amount=100'+(k==='agent'?'&return=tour3d':'')+'">טעינת הארנק</a>';
    }
    $('quoteBox').innerHTML=html;
    var pdfOk=pdfAllowed(q);
    $('nFile').accept='image/jpeg,image/png,image/webp'+(pdfOk?',application/pdf':'');
    $('nFileLbl').textContent=pdfOk?'תמונה או PDF של התוכנית (JPG, PNG, WebP עד 6MB, או PDF)':'תמונת התוכנית (JPG, PNG או WebP, עד 6MB)';
    $('nOkLbl').textContent=price?'אני מאשר/ת חיוב של '+money(price)+' מהארנק על '+(floorBase?'הקומה הזו':'הדגם הזה'):'אני מאשר/ת יצירת דגם, ללא חיוב';
    if(!keep)$('nOk').checked=false;gate();
  }
  /* מצב "קומה נוספת": הדגם החדש מצורף לסיור של floorBase, באותו חשבון משלם */
  var floorBase=null;
  function setFloorMode(b){
    floorBase=b;$('addFloorBox').hidden=!b;$('newTitle').textContent=b?'קומה נוספת לנכס':'סיור חדש';
    if(b){$('floorFor').textContent='קומה נוספת ל: '+b.name;if($('nKind')){$('nKind').value=b.kind;$('nKind').disabled=true}$('nFloor').value=''}
    else if($('nKind'))$('nKind').disabled=false;
    quoteUi();
  }
  var pdfState=null,autoName='';
  function pdfAllowed(q){return !!q.eligible&&priceOf(q)===0}
  /* pdfState הוא null בזמן שה-PDF נפתח ואחרי כישלון, ולכן הכפתור נעול בשני המקרים */
  function gate(){var q=quotes[kind()]||{};$('nGo').disabled=!(q.eligible&&(+q.balance||0)>=priceOf(q)&&$('nOk').checked&&$('nName').value.trim()&&$('nFile').files.length&&(!isPdf($('nFile').files[0])||(pdfState&&pdfAllowed(q))))}
  ['nOk','nName','nFile'].forEach(function(id){$(id).addEventListener('input',gate);$(id).addEventListener('change',gate)});
  if($('nKind'))$('nKind').addEventListener('change',function(){
    /* PDF שנבחר בחשבון ללא חיוב אינו עובר לחשבון משלם */
    if(isPdf($('nFile').files[0])&&!pdfAllowed(quotes[kind()]||{})){if(pdfState)pdfState.task.destroy();pdfState=null;$('nFile').value='';$('nPageBox').hidden=true;msg($('nMsg'),'קובץ PDF זמין בשלב זה רק בחשבון ללא חיוב. שמרו את התוכנית כתמונה.',true)}
    quoteUi();
  });
  /* בחירת קובץ: השם מתמלא משם הקובץ, וב-PDF נקבע העמוד (אפשר להחליף) */
  $('nFile').addEventListener('change',async function(){
    var f=this.files[0],out=$('nMsg');if(pdfState)pdfState.task.destroy();pdfState=null;$('nPageBox').hidden=true;
    if(!f)return;
    if(!$('nName').value.trim()||$('nName').value===autoName)$('nName').value=autoName=f.name.replace(/\.[^.]+$/,'').slice(0,120);
    if(!isPdf(f))return gate();
    if(!pdfAllowed(quotes[kind()]||{})){this.value='';return msg(out,'קובץ PDF זמין בשלב זה רק בחשבון ללא חיוב. שמרו את התוכנית כתמונה.',true)}
    if(f.size>PDF_MAX){this.value='';return msg(out,'קובץ ה-PDF גדול מדי. עד 20MB.',true)}
    gate();msg(out,'פותחים את ה-PDF...');
    try{
      var st=await pdfOpen(f);
      if(this.files[0]!==f)return st.task.destroy();   /* נבחר קובץ אחר בזמן שהזה נפתח */
      pdfState=st;
      var opts='';for(var i=1;i<=pdfState.pages;i++)opts+='<option value="'+i+'">עמוד '+i+(i===pdfState.best&&pdfState.pages>1?' (נבחר אוטומטית)':'')+'</option>';
      $('nPage').innerHTML=opts;$('nPage').value=pdfState.best;$('nPageBox').hidden=pdfState.pages<2;
      msg(out,pdfState.pages>1?'ה-PDF כולל '+pdfState.pages+' עמודים. בחרנו את עמוד '+pdfState.best+', כי יש בו הכי הרבה מידות.':'');
    }catch(e){if(this.files[0]===f){this.value='';msg(out,CODE_TEXT.pdf_failed,true)}}
    gate();
  });
  quoteUi();
  /* חזרה מטעינת ארנק (?topup=). success אינו הוכחה שהכסף נכנס, רק שדף התשלום החזיר לכאן:
     היתרה נקראת מחדש כמה פעמים עד שהיא גדלה, והפרמטרים יוצאים מהכתובת */
  var top=params.get('topup');
  if(top){
    history.replaceState(null,'','/tour3d');
    var note=$('nMsg');
    if(top!=='success')msg(note,'הטעינה לא הושלמה. אפשר לנסות שוב.',true);
    else{
      var k0=kind(),before=+(quotes[k0]||{}).balance||0,tries=0;
      msg(note,'התשלום התקבל. מעדכנים את היתרה...');
      var poll=async function(){
        var r=await sb.rpc('plan_model_quote',{p_owner_kind:k0});
        if(!r.error&&r.data){quotes[k0]=r.data;quoteUi(true)}   /* בלי לאפס את תיבת האישור שהמשתמש/ת כבר סימן/ה */
        if((+(quotes[k0]||{}).balance||0)>before||(+(quotes[k0]||{}).balance||0)>=priceOf(quotes[k0]))return msg(note,'הארנק נטען. אפשר ליצור את הסיור.');
        if(++tries<8)setTimeout(poll,3000);else msg(note,'היתרה עוד לא התעדכנה. רעננו את הדף בעוד דקה.');
      };
      poll();
    }
  }

  function msg(el,t,bad){el.textContent=t;el.classList.toggle('bad',!!bad)}
  $('nGo').addEventListener('click',async function(){
    var file=$('nFile').files[0],btn=this,out=$('nMsg'),vector=null,wait=null;
    if(!file)return;
    if(!isPdf(file)&&file.size>MAX_FILE)return msg(out,'התמונה גדולה מדי. עד 6MB.',true);
    btn.disabled=true;msg(out,'לא לסגור את הדף עד שהסיור נפתח.');
    if(window.WaitStage)wait=WaitStage.start($('nWait'),{scene:'plan',steps:[[0,'קוראים את התוכנית'],[8,'מזהים קירות, דלתות וחדרים'],[25,'בונים את הדגם'],[60,'לוקח יותר מהרגיל, עדיין עובדים']],usual:'בדרך כלל עד דקה'});
    try{
      if(isPdf(file)){
        var pj=await pdfToJpeg(pdfState,+$('nPage').value||pdfState.best);file=pj.blob;vector=pj.vector;
      }
      else file=await upright(file).catch(function(){return file});
      var b64=await blobB64(file);
      /* רשות. הטווחים נבדקים רק בשרת (parseHints), וערך שגוי מתעלמים ממנו */
      var hints={apartment_sqm:parseFloat($('nArea').value)||null,rooms:parseFloat($('nRooms').value)||null};
      var req={action:'create',owner_kind:kind(),name:$('nName').value.trim(),image_base64:b64,hints:hints};
      if(vector)req.vector=vector;
      /* הקירות נמדדים מאותה תמונה שנשלחת (plan-pixels.js). כל כשל כאן הוא "בלי מדידה": התוכנית נקראת כמו קודם */
      try{var px=await PlanPixels.fromBlob(file);if(px)req.pixels=px}catch(e){}
      if(floorBase){req.floor_of=floorBase.id;req.floor_label=$('nFloor').value.trim()}
      var d=await callFn(req);
      location.href=tourUrl(d.model_id,true);
    }catch(e){if(wait)wait.stop();msg(out,heText(e),true);btn.disabled=false}
  });
  // התוכנית שהועלתה, בשכבה מעל הרשימה. כתובת חתומה לשעה מ-plan_url, ורק לבעלים (הבדיקה בפונקציה)
  var lb=null;
  function closeLb(){if(lb){lb.remove();lb=null;document.removeEventListener('keydown',lbKey)}}
  function lbKey(e){if(e.key==='Escape')closeLb()}
  function openLb(name,url){
    closeLb();
    lb=document.createElement('div');lb.className='lb';lb.setAttribute('role','dialog');lb.setAttribute('aria-modal','true');lb.setAttribute('aria-label','התוכנית המקורית');
    lb.innerHTML='<div class="lbBar"><b>'+esc(name)+'</b><a class="btn sm" target="_blank" rel="noopener" href="'+esc(url)+'">פתיחה בגודל מלא</a>'+
      '<button class="btn sm pri" type="button" id="lbX">סגירה</button></div>'+
      '<div class="lbImg"><img alt="התוכנית שהועלתה לדגם '+esc(name)+'" src="'+esc(url)+'"></div>';
    document.body.appendChild(lb);
    lb.addEventListener('click',function(e){if(e.target===lb||e.target.id==='lbX')closeLb();else if(e.target.tagName==='IMG')e.target.classList.toggle('full')});
    document.addEventListener('keydown',lbKey);$('lbX').focus();
  }
  /* קישור סיור לנכס של הסוכן/ת: בחירה מרשימת הנכסים שלו/ה, ו-plan_model_link_property בודקת בעלות על שניהם.
     נכס שמקושר לו סיור מפורסם מציג אותו בדף הנכס במקום ההדמיות */
  homeBody.addEventListener('click',async function(e){
    var lb=e.target.closest('[data-link]');
    if(lb){
      var box=document.querySelector('[data-linkbox="'+lb.dataset.link+'"]');if(!box)return;
      if(box.firstChild){box.innerHTML='';return}
      box.textContent='טוענים את הנכסים...';
      var pr=await sb.from('properties').select('id,title,address').eq('agent_id',ids[0].data).eq('status','active').order('created_at',{ascending:false}).limit(100);
      if(pr.error||!pr.data){box.textContent='';return msg($('listMsg'),heText(pr.error||{}),true)}
      box.innerHTML='<select aria-label="נכס לקישור"><option value="">ללא קישור</option>'+pr.data.map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===lb.dataset.cur?' selected':'')+'>'+esc((x.address||x.title||'נכס').slice(0,60))+'</option>'}).join('')+'</select> <button class="btn sm pri" type="button" data-linksave="'+esc(lb.dataset.link)+'">שמירה</button>'+(pr.data.length>=100?' <small>מוצגים 100 הנכסים האחרונים.</small>':'');
      return;
    }
    var sv=e.target.closest('[data-linksave]');
    if(sv){
      var sel=sv.parentNode.querySelector('select');sv.disabled=true;
      var r=await sb.rpc('plan_model_link_property',{p_model_id:sv.dataset.linksave,p_property_id:sel.value||null});
      if(r.error||!r.data||!r.data.success){sv.disabled=false;return msg($('listMsg'),r.data&&r.data.error==='not_your_property'?'הנכס אינו שייך לחשבון הזה.':heText(r.error||r.data||{}),true)}
      msg($('listMsg'),sel.value?'הסיור קושר לנכס. אחרי פרסום הסיור הוא יופיע בדף הנכס.':'הקישור הוסר.');
      /* הקישור חל על כל הקומות של הסיור */
      var tid=(fmap[sv.dataset.linksave]||{}).tour_id;
      Object.keys(fmap).forEach(function(k){if(k===sv.dataset.linksave||(tid&&fmap[k].tour_id===tid))fmap[k].property_id=sel.value||null});
      var ob=document.querySelector('[data-link="'+sv.dataset.linksave+'"]');
      if(ob){ob.dataset.cur=sel.value;ob.textContent=sel.value?'מקושר לנכס':'קישור לנכס'}   /* אחרת הפתיחה הבאה נפתחת על הערך הישן, ושמירה מסירה את הקישור */
      sv.parentNode.innerHTML='';
    }
  });
  homeBody.addEventListener('click',function(e){
    var ab=e.target.closest('[data-addfloor]');
    if(ab){setFloorMode({id:ab.dataset.addfloor,kind:ab.dataset.kind,name:ab.dataset.name});$('nName').value=autoName=ab.dataset.name+' - קומה נוספת';$('newCard').scrollIntoView({behavior:'smooth',block:'start'});$('nFloor').focus();gate();return}
    if(e.target.id==='floorCancel'){setFloorMode(null);$('nName').value=autoName='';gate()}
  });
  /* ארכיון ושחזור. plan_model_archive בודקת בעלות ומסירה מפרסום; תמונות השער של מה שהוסר נמחקות מהדלי הציבורי */
  homeBody.addEventListener('click',async function(e){
    var b=e.target.closest('[data-archive],[data-restore]');if(!b)return;
    var arch=b.hasAttribute('data-archive'),out=$('listMsg');
    if(arch&&b.dataset.pub&&!confirm('הסיור "'+b.dataset.name+'" מפורסם. העברה לארכיון תסיר אותו מפרסום ומדף הנכס. להמשיך?'))return;
    b.disabled=true;
    var r=await sb.rpc('plan_model_archive',{p_model_id:arch?b.dataset.archive:b.dataset.restore,p_archive:arch});
    if(r.error||!r.data||!r.data.success){b.disabled=false;return msg(out,heText(r.error||r.data||{}),true)}
    /* ממתינים למחיקה לפני הטעינה מחדש: בקשה שעוד לא יצאה מתבטלת כשהדף נטען, והתמונה הייתה נשארת ציבורית */
    await Promise.all((r.data.unpublished||[]).map(function(id){return callFn({action:'poster',model_id:id,image:null}).catch(function(err){console.warn('תמונת השער לא נמחקה:',err)})}));
    /* טעינה מחדש ולא openHome: המאזינים של הרשימה נרשמים בתוכה, וקריאה שנייה הייתה מכפילה אותם. ההודעה עוברת את הטעינה */
    try{sessionStorage.setItem('tour3dFlash',arch?'הסיור עבר לארכיון. אפשר לשחזר אותו מתחתית הרשימה.':'הסיור שוחזר. הוא אינו מפורסם עד שמפרסמים אותו בעריכה.')}catch(err){}
    location.reload();
  });
  try{var flash=sessionStorage.getItem('tour3dFlash');if(flash){sessionStorage.removeItem('tour3dFlash');msg($('listMsg'),flash)}}catch(err){}
  homeBody.addEventListener('click',async function(e){
    var pb=e.target.closest('[data-plan]');if(!pb)return;
    var out=$('listMsg');pb.disabled=true;msg(out,'טוענים את התוכנית...');
    try{
      var d=await callFn({action:'plan_url',model_id:pb.dataset.plan});
      msg(out,'');openLb(pb.dataset.name,d.url);
    }catch(err){msg(out,err&&err.error==='not_found'?'קובץ התוכנית של הדגם הזה כבר אינו שמור.':heText(err),true)}
    pb.disabled=false;
  });
  homeBody.addEventListener('click',async function(e){
    var b=e.target.closest('[data-pkg]');if(!b)return;
    if(!(fmap[b.dataset.pkg]||{}).property_id){msg($('listMsg'),'קודם מקשרים את הדגם לנכס בכפתור "קישור לנכס", ואז מפיקים את הסיור.',true);$('listMsg').scrollIntoView({block:'center'});return}
    openPkg(b.dataset.pkg,b.dataset.name);
  });
  async function openPkg(id,name){
    try{
      /* לא loadScript: היא מאמתת את הקובץ מול הטביעה של Three.js */
      if(!window.TourReview)await new Promise(function(ok,no){var t=document.createElement('script');t.src='assets/tour-review.js';t.onload=ok;t.onerror=no;document.head.appendChild(t)});
      TourReview.open({modelId:id,name:name,call:function(x){return callFn(x,TOUR_FN_URL)},errText:heText});
    }catch(err){msg($('listMsg'),heText(err),true)}
  }
  /* ?pkg=<id>: ישר לחלון הסיור. כך מנהל/ת הפלטפורמה פותח/ת גם דגם של סוכן/ת אחר/ת, שאינו ברשימה */
  var pkg=new URLSearchParams(location.search).get('pkg');
  if(pkg)openPkg(pkg,(models.find(function(x){return x.id===pkg})||{}).name||'דגם');
  homeBody.addEventListener('click',async function(e){
    var b=e.target.closest('[data-mirror]');if(!b)return;
    var q=quotes[b.dataset.kind]||{},out=$('listMsg');
    var mp=priceOf(q);if(!confirm('תמונת מראה היא דגם נוסף, '+(mp?'בחיוב של '+money(mp)+' מהארנק':'ללא חיוב')+'. להמשיך?'))return;
    b.disabled=true;msg(out,'יוצרים את תמונת המראה...');
    try{
      var d=await callFn({action:'mirror',owner_kind:b.dataset.kind,source_model_id:b.dataset.mirror});
      location.href=tourUrl(d.model_id,true);
    }catch(err){msg(out,heText(err),true);b.disabled=false}
  });
}

(async function(){
  if(!sb)return fail('הדף לא נטען במלואו. בדקו את החיבור לרשת ורעננו.');
  try{await (MID?openModel():openHome())}
  catch(e){fail(heText(e))}
})();
})();
