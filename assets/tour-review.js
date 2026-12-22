/* בדיקה ופרסום של חבילת סיור 360 מתוכנית דירה (docs/virtual-tour-360.md, "פרסום"). הבעלים של הדגם והנכס, או
   מנהל/ת פלטפורמה: ההרשאה והמכסה (הפקה אחת לדגם) ב-tour-package. נטען בלחיצה, מ-assets/tour3d.js.

   מה שבודקים כאן הוא הטעיה: השדרוג לפעמים ממציא חלון או נוף. לכן כל חדר מוצג בפנורמה המלאה, ומה שהבדיקה
   האוטומטית סימנה אינו מסומן לפרסום עד שאדם מסמן אותו. */
(function(){
'use strict';
var PANN='https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum';
var ERR={
  model_without_property:'הדגם אינו מקושר לנכס. מקשרים אותו ברשימה, ואז מפיקים.',
  job_running:'הפקה של הדגם הזה כבר רצה.',
  model_not_ready:'הדגם עוד לא מוכן.',
  package_used:'הסיור של הדגם הזה כבר הופק. המחיר כולל הפקה אחת.',
  package_attempts:'ההפקה נכשלה כמה פעמים. כתבו לנו ונטפל בזה.',
  dispatch_failed:'ההפקה לא התחילה. נסו שוב בעוד רגע.',
  storage_error:'האחסון לא ענה. נסו שוב בעוד רגע.',
  copy_failed:'העתקת הקבצים נכשלה, ושום דבר לא פורסם. נסו שוב.',
  published_elsewhere:'הסיור מפורסם בנכס שהדגם היה מקושר אליו קודם. מסירים אותו משם, ואז מפרסמים בנכס החדש.',
  approval_required:'צריך לאשר את החדרים לפני הפרסום.',
  too_many_scenes:'אפשר לפרסם עד 20 חללים בסיור.',
  not_published:'החבילה הזו כבר אינה הסיור שבדף הנכס, ולכן אין מה להסיר.'
};
var STATUS={queued:'ממתינה לעובד',capturing:'מצלמת את החדרים',captured:'צולמה בלי שדרוג',upgrading:'משדרגת את התמונות',failed:'נכשלה'};
/* סיבה שהסוכן/ת יכול/ה לעשות איתה משהו. כל שאר הקודים - תקלה שלנו, ואין טעם להציג אותם */
var WHY={too_many_rooms:' כי במודל יש יותר מ-20 חללים. מאחדים חללים בעורך ומנסים שוב',no_shots:' כי לא נמצאו חדרים במודל',no_images:' כי שירות התמונות לא ענה'};
/* ברשימה תמונה מוקטנת: המקור הוא כמה MB לחדר. הקישור והתצוגה המקדימה על המקור */
function thumb(u){return u.replace('/storage/v1/object/public/','/storage/v1/render/image/public/')+'?width=800&resize=contain&quality=70'}
var pannP=null;
function pannellumLib(){
  return pannP||(pannP=new Promise(function(ok,no){
    var l=document.createElement('link');l.rel='stylesheet';l.href=PANN+'.css';document.head.appendChild(l);
    var s=document.createElement('script');s.src=PANN+'.js';s.onload=function(){ok(window.pannellum)};
    s.onerror=function(){pannP=null;no({detail:'הנגן לא נטען. בדקו את החיבור ונסו שוב.'})};document.head.appendChild(s);
  }));
}

/* o: {modelId, name, call(body) אל tour-package, errText(e)} */
function open(o){
  var esc=function(s){return escapeHtml(s)},job=null,left='ok',viewer=null,timer=null,box=document.createElement('div');
  box.className='lb trWin';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','חבילת סיור 360');
  box.innerHTML='<div class="lbBar"><b>סיור 360: '+esc(o.name)+'</b><button class="btn sm" type="button" data-a="start" hidden>הפקת הסיור</button>'+
    '<button class="btn sm" type="button" data-a="load">רענון</button><button class="btn sm pri" type="button" data-a="close">סגירה</button></div>'+
    '<div class="trBody"><p class="trMsg" role="status"></p><div class="trView" hidden></div><div class="trGrid"></div></div>'+
    '<div class="trFoot" hidden><span class="trCount"></span><button class="btn" type="button" data-a="preview">תצוגה מקדימה</button>'+
    '<button class="btn" type="button" data-a="unpublish">הסרה מדף הנכס</button><button class="btn pri" type="button" data-a="publish"></button></div>';
  document.body.appendChild(box);
  var q=function(s){return box.querySelector(s)};
  function say(t,bad,html){var m=q('.trMsg');m.textContent=t;m.classList.toggle('bad',!!bad);if(html)m.insertAdjacentHTML('beforeend',' '+html)}
  function err(e){
    if(e&&e.error==='rooms_unreachable')return say('אין דרך להגיע אל: '+names(e.rooms)+'. מוסיפים את החדר שמוביל אליהם, או מורידים גם אותם.',true);
    say(ERR[e&&e.error]||o.errText(e),true);
  }
  function names(ids){return (ids||[]).map(function(id){var s=job.shots.find(function(x){return x.id===id});return s?s.title:id}).join(', ')}
  function picked(){return [].map.call(box.querySelectorAll('.trGrid input:checked'),function(i){return i.value})}
  function count(){
    var n=picked().length;q('.trCount').textContent=n+' מתוך '+job.shots.length+' חדרים';
    q('[data-a=publish]').disabled=q('[data-a=preview]').disabled=!n;
  }
  function dropViewer(){if(viewer){viewer.destroy();viewer=null}q('.trView').hidden=true}
  function close(){clearTimeout(timer);dropViewer();box.remove();document.removeEventListener('keydown',key)}
  function key(e){if(e.key==='Escape')close()}

  function paint(){
    q('.trFoot').hidden=!job;q('.trGrid').innerHTML=!job?'':job.shots.map(function(s){
      var on=s.pano&&(job.live?s.live:!s.review);
      return '<div class="trCard'+(s.review?' flagged':'')+'">'+
        (s.pano?'<a href="'+esc(s.pano)+'" target="_blank" rel="noopener" title="פתיחת התמונה המלאה"><img loading="lazy" alt="'+esc(s.title)+'" src="'+esc(thumb(s.pano))+'"></a>':'<div class="trNone">אין תמונה</div>')+
        '<label><input type="checkbox" value="'+esc(s.id)+'"'+(on?' checked':'')+(s.pano?'':' disabled')+'> <b>'+esc(s.title)+'</b>'+(s.area?' <small>'+esc(s.area)+' מ"ר</small>':'')+'</label>'+
        (s.review?'<small class="trFlag">לבדיקה: ייתכן שנוסף חלון או נוף שאינם בתוכנית</small>':'')+
        (s.audio?'<audio controls preload="none" src="'+esc(s.audio)+'"></audio>':'<small>בלי קריינות</small>')+'</div>'}).join('');
    if(!job)return;
    q('[data-a=publish]').textContent=job.live?'עדכון הסיור בדף הנכס':'פרסום לדף הנכס';
    q('[data-a=unpublish]').hidden=!job.live;count();
  }
  async function load(){
    clearTimeout(timer);say('טוענים...');dropViewer();
    var d=await o.call({action:'review',plan_model_id:o.modelId}),active=!!d.latest&&['queued','capturing','upgrading'].indexOf(d.latest.status)>=0;
    if(!box.isConnected)return;
    job=d.job;left=d.left;paint();
    var sb=q('[data-a=start]');sb.hidden=active||left!=='ok';sb.textContent=job?'הפקה חדשה':'הפקת הסיור';
    /* בזמן הפקה המסך מתעדכן לבד. כשכבר יש חבילה לבדוק - לא, כדי לא לאפס את הסימונים */
    if(active&&!job)timer=setTimeout(function(){load().catch(err)},30000);
    var run=d.latest&&d.latest.status!=='upgraded'?'ההפקה האחרונה: '+(STATUS[d.latest.status]||d.latest.status)+(WHY[d.latest.error]||'')+'. ':'';
    if(!job)return say(active?run+'ההפקה נמשכת כרבע שעה, ואפשר לסגור את הדף ולחזור.':run?run+(ERR[left]||'אפשר להפיק שוב, בלי חיוב.'):'הסיור נבנה מהמודל התלת-ממדי ומתפרסם בדף הנכס. לפני ההפקה בודקים בעורך שהקירות, הפתחים והריהוט נכונים: המחיר כולל הפקה אחת.');
    var gone=job.shots.filter(function(s){return !s.pano}).length;
    if(gone&&left==='ok')run+='ב-'+gone+' חדרים אין תמונה, ואפשר להפיק שוב בלי חיוב. ';
    say(run+(job.property?'הנכס: '+job.property+'. ':'')+(!job.property_id?ERR.model_without_property:job.moved?ERR.published_elsewhere:job.live?'החבילה מפורסמת בדף הנכס.':job.other_tour?'לנכס יש כבר סיור אחר. פרסום יחליף אותו, והסרה תחזיר אותו.':'החבילה עוד לא פורסמה. עוברים על כל חדר, מסמנים מה שנאמן לתוכנית, ומפרסמים.'),false,
      job.live?'<a href="/property?id='+encodeURIComponent(job.property_id)+'" target="_blank" rel="noopener">לדף הנכס</a>':'');
  }
  var ACT={
    load:load,
    start:async function(){
      if(!confirm('להפיק סיור 360 מהמודל כמו שהוא עכשיו? בלי חיוב נוסף. המחיר כולל הפקה אחת, ושינויים במודל אחרי ההפקה לא ייכנסו לסיור.'))return;
      await o.call({action:'start',plan_model_id:o.modelId});await load();
    },
    preview:async function(){
      say('מכינים את התצוגה המקדימה...');
      var r=await Promise.all([o.call({action:'publish',dry:true,job_id:job.id,include:picked()}),pannellumLib()]),d=r[0];
      dropViewer();var v=q('.trView');v.hidden=false;v.innerHTML='<div></div>';
      /* שם חדר מגיע מהתוכנית, ו-Pannellum מכניסה טקסט כ-HTML בלי escapeHTML */
      viewer=r[1].viewer(v.firstChild,{escapeHTML:true,default:{firstScene:d.initial,autoLoad:true,sceneFadeDuration:300},scenes:d.scenes});
      if(d.unreachable.length)err({error:'rooms_unreachable',rooms:d.unreachable});
      else say('כך הסיור ייפתח. עוברים בין החדרים בחצים, ובודקים שכל חץ יושב על הפתח הנכון.');
      v.scrollIntoView({block:'start'});
    },
    publish:async function(){
      var ids=picked();
      if(ids.length>20)return err({error:'too_many_scenes'});
      var flag=job.shots.filter(function(s){return s.review&&ids.indexOf(s.id)>=0});
      if(!confirm('לפרסם '+ids.length+' חדרים בדף הנכס'+(job.property?' ('+job.property+')':'')+'?\nאני מאשר/ת שעברתי על החדרים ושהם תואמים לתוכנית.'+(flag.length?'\nכולל חדרים שסומנו לבדיקה: '+flag.map(function(s){return s.title}).join(', ')+'.':'')+(job.other_tour?'\nהסיור הקיים בנכס יוחלף, ואפשר להחזיר אותו.':job.live?'\nשינויים שנעשו בסיור בעורך שב-CRM יידרסו.':'')))return;
      say('מפרסמים...');await o.call({action:'publish',approved:true,job_id:job.id,include:ids});await load();
    },
    unpublish:async function(){
      if(!confirm('להסיר את החבילה מדף הנכס? אם היה סיור קודם, הוא יחזור. שינויים שנעשו בסיור בעורך שב-CRM יימחקו.'))return;
      say('מסירים...');var d=await o.call({action:'unpublish',job_id:job.id});await load();
      say(d.restored?'החבילה הוסרה, והסיור הקודם חזר לדף הנכס.':'החבילה הוסרה, ובדף הנכס אין סיור 360.');
    }
  };
  box.addEventListener('click',async function(e){
    var b=e.target.closest('[data-a]');if(!b)return;
    if(b.dataset.a==='close')return close();
    var all=box.querySelectorAll('[data-a]:not([data-a=close])');all.forEach(function(x){x.disabled=true});
    try{await ACT[b.dataset.a]()}catch(x){err(x)}
    all.forEach(function(x){x.disabled=false});if(job)count();
  });
  box.addEventListener('change',function(e){if(e.target.type==='checkbox')count()});
  document.addEventListener('keydown',key);
  load().catch(err);
}
window.TourReview={open:open};
})();
