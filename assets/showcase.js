/* ============================================================================
   המיניסייט האישי ללקוח/ה - showcase.html?t=<token>
   ----------------------------------------------------------------------------
   כל הנתונים מגיעים מ-client-showcase (‏Edge Function), שכבר סיננה מה שאסור
   שיגיע לכאן: משרד מפרסם של נכס בשת"פ, מספר בית, תמונה עם לוגו. הדף הזה
   אינו פונה למסד ישירות ואינו יודע מאיזה משרד כל נכס - וזה בכוונה: מה שלא
   נשלח לדפדפן אינו יכול לדלוף מה-DevTools.

   שלוש לשוניות: "לבחירה" (נכסים שעוד לא הגיבו עליהם), "אהבתי", ו"הודעות
   וסיורים". נכס שסומן "לא בשבילי" יורד מהעמוד מיד, עם "ביטול" לכמה שניות.
   הפרטים: docs/client-showcase.md
   ========================================================================== */
(function(){
  'use strict';

  const SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
  const FN_URL = SUPABASE_URL + '/functions/v1/client-showcase';

  const params = new URLSearchParams(location.search);
  const TOKEN = (params.get('t') || '').trim();
  // תצוגה מקדימה מה-CRM: אינה נספרת כפתיחה של הלקוח/ה
  const PREVIEW = params.get('preview') === '1';

  const FEATURE_LABELS = {
    parking:'חניה', elevator:'מעלית', balcony:'מרפסת', sun_balcony:'מרפסת שמש', ac:'מיזוג', bars:'סורגים',
    accessible:'גישה לנכים', renovated_feature:'משופצת', furnished:'מרוהטת', mamad:'ממ״ד',
    building_shelter:'מקלט בבניין', mamak:'ממ״ק', storage:'מחסן', high_ceiling:'תקרה גבוהה', cameras:'מצלמות',
    kitchenette:'מטבחון', alarm:'אזעקה', meeting_room:'חדר ישיבות', loading_ramp:'רמפת העמסה',
    comms:'תקשורת', cold_room:'חדר קירור', ev_charger:'עמדת טעינה לרכב חשמלי', moshav_kibbutz_only:'במושב/קיבוץ',
  };
  const REASONS = [
    ['price','המחיר'], ['location','המיקום'], ['size','הגודל'], ['condition','מצב הנכס'],
    ['layout','החלוקה'], ['floor','הקומה'], ['photos','לא אהבתי מהתמונות'], ['other','משהו אחר'],
  ];

  let state = null;
  let tab = 'pending';
  const openThreads = new Set();
  /* סומן "אהבתי" ונשאר במקומו בלשונית "לבחירה" עד שעוברים לשונית: כרטיס שנעלם
     מתחת לאצבע, והדף שקופץ, השאירו את הלקוח/ה בלי לדעת מה קרה. */
  const keepInPlace = new Set();
  const app = document.getElementById('app');

  /* ---------- רשת ---------- */
  async function call(action, payload){
    const res = await fetch(FN_URL, {
      method:'POST',
      headers:{ 'Content-Type':'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(Object.assign({ action, t: TOKEN }, payload || {})),
      keepalive: true,   // גם צפיות ששולחים כשהדף נסגר; הגופים כאן קטנים
    });
    let data = {};
    try { data = await res.json(); } catch(_){ /* גוף ריק */ }
    if (!res.ok || data.error) {
      const err = new Error(data.error || ('HTTP ' + res.status));
      err.code = data.error || res.status;
      throw err;
    }
    return data;
  }

  /* ---------- צפיות לכל נכס ----------
     כרטיס שהיה גלוי (60%, או חצי מסך) שנייה וחצי נחשב נצפה. שולחים בקבוצות, פעם אחת לנכס
     בלשונית הדפדפן (sessionStorage), ובכשל לא עושים כלום: זו מדידה. תצוגה
     מקדימה של הסוכן/ת אינה נספרת. הספירה עצמה (ביקור כל 30 דקות) במסד. */
  const viewSeen = new Set();
  const viewQueue = new Set();
  let viewTimer = null;
  let viewObserver = null;
  const viewKey = id => 'sc-iv-' + TOKEN.slice(0, 12) + '-' + id;
  function unmarkViews(ids){
    ids.forEach(id => {
      viewSeen.delete(id);
      try { sessionStorage.removeItem(viewKey(id)); } catch(_){ /* מצב פרטי */ }
    });
  }
  function flushViews(){
    clearTimeout(viewTimer); viewTimer = null;
    if (!viewQueue.size) return;
    const ids = Array.from(viewQueue); viewQueue.clear();
    // כשל (רשת, או ok:false לפני שהמיגרציה רצה) מבטל את הסימון, והנכס ייספר בפעם הבאה
    call('item_view', { ids }).then(r => { if (!r || r.ok === false) unmarkViews(ids); }, () => unmarkViews(ids));
  }
  function trackView(el, it){
    if (PREVIEW || !('IntersectionObserver' in window) || viewSeen.has(it.id)) return;
    try { if (sessionStorage.getItem(viewKey(it.id))) return; } catch(_){ /* מצב פרטי */ }
    if (!viewObserver){
      const arm = target => {
        if (target._viewTimer) return;   // טיימר אחד לכרטיס, גם כשהסף נחצה כמה פעמים
        target._viewTimer = setTimeout(()=>{
          target._viewTimer = null;
          const id = target.dataset.itemView;
          if (document.visibilityState !== 'visible' || viewSeen.has(id)) return;   // טאב ברקע אינו צפייה
          viewObserver.unobserve(target);
          viewSeen.add(id); viewQueue.add(id);
          try { sessionStorage.setItem(viewKey(id), '1'); } catch(_){ /* מצב פרטי */ }
          clearTimeout(viewTimer); viewTimer = setTimeout(flushViews, 2000);
        }, 1500);
      };
      const disarm = target => { clearTimeout(target._viewTimer); target._viewTimer = null; };
      viewObserver = new IntersectionObserver(entries => entries.forEach(en => {
        // 60% מהכרטיס, או מחצית מהמסך כשהכרטיס גבוה ממנו (תמונות ותיאור ארוך)
        const seen = en.isIntersecting && (en.intersectionRatio >= 0.6
          || en.intersectionRect.height >= window.innerHeight * 0.5);
        if (seen) arm(en.target); else disarm(en.target);
      }), { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });   // צעדים של 10% כדי לבדוק גם את כלל חצי המסך בכרטיס גבוה
      document.addEventListener('visibilitychange', ()=>{ if (document.visibilityState === 'hidden') flushViews(); });
    }
    el.dataset.itemView = it.id;
    viewObserver.observe(el);
  }

  /* ---------- עזרי תצוגה ---------- */
  function esc(s){ return escapeHtml(s == null ? '' : String(s)); }
  const shekel = n => n == null || n === '' ? '' : '₪' + Number(n).toLocaleString('he-IL');
  function priceText(it){
    if (it.price == null) return 'מחיר לפי פנייה';
    // יחידת המחיר (‏price_unit, docs/price-unit.md): 'sqm' = למ״ר, ריק = לפי סוג העסקה
    const unit = it.price_unit || (it.deal_type === 'rent' ? 'month' : 'total');
    const per = unit === 'sqm' ? (it.deal_type === 'rent' ? ' למ״ר לחודש' : ' למ״ר') : unit === 'month' ? ' לחודש' : '';
    return shekel(it.price) + per + (it.price_includes_vat ? ' כולל מע״מ' : '');
  }
  function whatText(it){
    const parts = [it.property_type || 'נכס'];
    if (it.rooms) parts.push(it.rooms + ' חדרים');
    return parts.join(' · ') + (it.deal_type === 'rent' ? ' להשכרה' : ' למכירה');
  }
  function whereText(it){
    return [it.street, it.neighborhood, it.city].filter(Boolean).join(', ');
  }
  function shortWhere(it){
    return [it.property_type || 'נכס', [it.street, it.city].filter(Boolean).join(', ')].filter(Boolean).join(' ב');
  }
  function fmtWhen(iso){
    return new Date(iso).toLocaleString('he-IL', { timeZone:'Asia/Jerusalem', weekday:'long', day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit' });
  }
  function fmtTime(iso){
    return new Date(iso).toLocaleString('he-IL', { timeZone:'Asia/Jerusalem', day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit' });
  }
  function phoneDigits(p){ return String(p || '').replace(/[^\d+]/g, ''); }
  function waNumber(p){
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '972' + d.slice(1);
    return d.length >= 11 ? d : '';
  }

  let toastTimer = null;
  function toast(text, undo){
    const box = document.getElementById('toast');
    document.getElementById('toastText').textContent = text;
    const btn = document.getElementById('toastUndo');
    btn.hidden = !undo;
    btn.onclick = ()=>{ box.hidden = true; if (undo) undo(); };
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(()=>{ box.hidden = true; }, undo ? 7000 : 3500);
  }

  function errorText(code){
    return ({
      rate_limited:'נשלחו הרבה הודעות בשעה האחרונה. נסו שוב מעט מאוחר יותר.',
      slot_taken:'המועד הזה נתפס בינתיים. בחרו מועד אחר.',
      too_many_open:'יש כבר כמה בקשות סיור שממתינות לאישור.',
      bad_time:'המועד שנבחר אינו זמין.',
    })[code] || 'משהו השתבש. נסו שוב בעוד רגע.';
  }

  /* ---------- טעינה ---------- */
  async function load(){
    if (!/^[0-9a-f]{48}$/.test(TOKEN)) return showState('הקישור אינו תקין', 'כדאי לבקש מהסוכן/ת קישור חדש.');
    try {
      state = await call('view', { preview: PREVIEW });
    } catch(err){
      if (err.code === 'closed') return showState('המיניסייט הזה נסגר', 'הסוכן/ת סגר/ה את הרשימה. אפשר לפנות אליו/ה ישירות.');
      if (err.code === 'not_found') return showState('הקישור אינו תקין', 'כדאי לבקש מהסוכן/ת קישור חדש.');
      return showState('לא הצלחנו לטעון את הנכסים', 'נסו לרענן את הדף בעוד רגע.');
    }
    const brandName = state.agent.agency_name || 'שוק נדל״ן';
    document.title = (state.agent.name ? 'הנכסים ש' + state.agent.name + ' בחר/ה בשבילך' : 'הנכסים שנבחרו בשבילך') + ' | ' + brandName;
    applyBrand(state.agent.colors || {});
    // מי שחוזר/ת אחרי שעבר/ה על הכול - ישר למה שאהב/ה, ולא למסך ריק
    if (tab === 'pending' && state.items.length && state.items.every(i => i.reaction === 'liked')) tab = 'liked';
    renderContactSheet();
    render();
  }

  function showState(title, sub){
    app.innerHTML = `<div class="card state"><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`;
  }

  /* ---------- מיתוג המשרד ----------
     הדף נושא את הצבעים, הלוגו והסוכן/ת של מי ששלח/ה אותו. הצבעים מגיעים
     מהשרת אחרי בדיקת hex, וכאן נבדק רק שטקסט לבן קריא עליהם - אותה בדיקה
     של agencyReadableOn בדף הנכס. גוון בהיר מדי נופל ל-primary_dark, ואם
     גם הוא בהיר - לכחול של ברירת המחדל. */
  function readableOn(hex){
    const full = hex.length === 4 ? '#' + hex.slice(1).split('').map(c => c + c).join('') : hex;
    const lum = [1, 3, 5].map(i => {
      const ch = parseInt(full.slice(i, i + 2), 16) / 255;
      return ch <= 0.03928 ? ch / 12.92 : Math.pow((ch + 0.055) / 1.055, 2.4);
    });
    const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
    return (1.05) / (L + 0.05) >= 3;
  }
  function applyBrand(c){
    const root = document.documentElement.style;
    const main = [c.primary, c.primary_dark].find(h => h && readableOn(h));
    if (main){
      root.setProperty('--blue', main);
      root.setProperty('--blue-tint', main + '14');
    }
    if (c.accent && readableOn(c.accent)) root.setProperty('--love', c.accent);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && main) meta.setAttribute('content', main);
  }

  /* ---------- כל הדרכים לסוכן/ת ---------- */
  function contactLinks(){
    const a = state.agent;
    const wa = waNumber(a.phone);
    const greet = `היי ${a.name || ''}, לגבי הנכסים ששלחת לי`.replace(/\s+,/, ',');
    return [
      a.phone && { icon:'📞', label:'חיוג', href:'tel:' + phoneDigits(a.phone) },
      wa && { icon:'💬', label:'וואטסאפ', href:'https://wa.me/' + wa + '?text=' + encodeURIComponent(greet), blank:true },
      a.phone && { icon:'📩', label:'SMS', href:'sms:' + phoneDigits(a.phone) },
      a.email && { icon:'✉️', label:'מייל', href:'mailto:' + a.email + '?subject=' + encodeURIComponent('הנכסים ששלחת לי') },
      a.slug && { icon:'👤', label:'העמוד שלי', href:'/agent?slug=' + encodeURIComponent(a.slug), blank:true },
      a.agency_slug && { icon:'🏢', label:'המשרד', href:'/agency?slug=' + encodeURIComponent(a.agency_slug), blank:true },
    ].filter(Boolean);
  }
  function contactHtml(cls){
    return contactLinks().map(l => `<a class="${cls}" href="${esc(l.href)}"${l.blank ? ' target="_blank" rel="noopener noreferrer"' : ''}><span aria-hidden="true">${l.icon}</span> ${esc(l.label)}</a>`).join('');
  }
  const firstName = ()=> (state.agent.name || 'הסוכן/ת').split(' ')[0];
  function renderContactSheet(){
    const btn = document.getElementById('barChat');
    const sheet = document.getElementById('chatSheet');
    btn.hidden = !contactLinks().length;
    btn.textContent = '💬 דברו עם ' + firstName();
    sheet.innerHTML = `
      <div class="fab-head">${state.agent.photo_url ? `<img src="${esc(state.agent.photo_url)}" alt="">` : ''}<b>${esc(state.agent.name || 'הסוכן/ת')}</b></div>
      <div class="fab-links">${contactHtml('fab-link')}</div>`;
  }
  function toggleSheet(open){
    document.getElementById('chatSheet').hidden = !open;
    document.getElementById('barChat').setAttribute('aria-expanded', String(open));
  }
  document.getElementById('barChat').addEventListener('click', ()=> toggleSheet(document.getElementById('chatSheet').hidden));
  document.addEventListener('click', e => { if (!e.target.closest('#chatSheet, #barChat')) toggleSheet(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleSheet(false); });

  /* ---------- שיתוף העמוד ----------
     מי שמחליט/ה יחד (בן/בת זוג, הורים) רואה/ה את אותו עמוד ואת אותן העדפות.
     הקישור הוא המפתח, ולכן משתפים אותו כמו שהוא - בלי ?preview. */
  async function sharePage(){
    const url = location.origin + '/m/' + encodeURIComponent(TOKEN);
    const text = 'הנכסים ש' + (state.agent.name || 'הסוכן/ת') + ' בחר/ה בשבילנו - מה דעתך?';
    if (navigator.share){
      try { await navigator.share({ title: document.title, text, url }); return; }
      catch(err){ if (err && err.name === 'AbortError') return; }
    }
    window.open('https://wa.me/?text=' + encodeURIComponent(text + '\n' + url), '_blank', 'noopener');
  }

  /* ---------- ציור ---------- */
  function render(){
    const pending = state.items.filter(i => !i.reaction || (tab === 'pending' && keepInPlace.has(i.id)));
    const liked = state.items.filter(i => i.reaction === 'liked');
    const a = state.agent;

    app.innerHTML = `
      ${(a.agency_logo || a.agency_name) ? `<header class="brandbar">
        ${a.agency_logo ? `<img src="${esc(a.agency_logo)}" alt="${esc(a.agency_name || '')}">` : ''}
        ${a.agency_name ? `<span>${esc(a.agency_name)}</span>` : ''}
      </header>` : ''}
      <section class="card hero">
        ${a.photo_url ? `<img class="agent" src="${esc(a.photo_url)}" alt="${esc(a.name)}">` : ''}
        <div style="min-width:0">
          <h1 id="heroTitle"></h1>
          <div class="sub">סמנו ❤️ על מה שאהבתם, ונתאם סיור.</div>
        </div>
      </section>
      ${state.intro ? `<section class="card intro">${esc(state.intro)}</section>` : ''}
      <nav class="tabs" role="tablist">
        <button type="button" role="tab" data-tab="pending" aria-selected="${tab === 'pending'}">לבחירה<span class="n" id="nPending"></span></button>
        <button type="button" role="tab" data-tab="liked" aria-selected="${tab === 'liked'}">❤️ אהבתי<span class="n" id="nLiked"></span></button>
        <button type="button" role="tab" data-tab="talk" aria-selected="${tab === 'talk'}">💬 הודעות וסיורים</button>
      </nav>
      <div id="tabBody"></div>
      <section class="card about">
        <div class="about-top">
          ${a.photo_url ? `<img class="agent" src="${esc(a.photo_url)}" alt="" loading="lazy">` : ''}
          <div style="min-width:0">
            <div class="agent-name">${esc(a.name || '')}</div>
            <div class="agent-sub">${esc(['יועץ נדל״ן', a.license_number && 'רישיון ' + a.license_number, a.agency_name].filter(Boolean).join(' · '))}</div>
          </div>
        </div>
        <div class="contact-grid">${contactHtml('pill-btn')}</div>
        <p class="always">🔖 העמוד הזה שלך וזמין תמיד - נכסים חדשים יתווספו כאן.</p>
        <button type="button" class="share-btn" data-share-page>📤 שיתוף עם המשפחה</button>
        <label class="wa-pref"><input type="checkbox" data-wa-pref ${state.wa_notify !== false ? 'checked' : ''}>
          <span>📲 עדכון בוואטסאפ כש${esc(firstName())} עונה או מאשר/ת סיור</span></label>
      </section>
      <p class="foot">מיניסייט אישי ופרטי${a.agency_name ? ' מ' + esc(a.agency_name) : ''}<br><small>באמצעות שוק נדל״ן</small></p>
    `;
    app.querySelector('[data-share-page]').addEventListener('click', sharePage);
    app.querySelector('[data-wa-pref]').addEventListener('change', async e => {
      const on = e.target.checked;
      try {
        await call('wa_pref', { on });
        state.wa_notify = on;
        toast(on ? 'נעדכן אותך בוואטסאפ' : 'לא יישלחו עדכונים בוואטסאפ');
      } catch(err){
        e.target.checked = !on;
        toast(errorText(err.code));
      }
    });
    app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', ()=>{ tab = b.dataset.tab; keepInPlace.clear(); render(); window.scrollTo({ top: 0 }); }));

    const body = document.getElementById('tabBody');
    if (tab === 'pending'){
      if (!pending.length) body.innerHTML = `<div class="card empty">${liked.length ? 'עברת על הכול. הנכסים שאהבת מחכים בלשונית "אהבתי".' : 'אין כרגע נכסים חדשים. הסוכן/ת יוסיף/תוסיף כאן נכסים כשימצאו.'}</div>`;
      pending.forEach(it => body.appendChild(propCard(it)));
    } else if (tab === 'liked'){
      if (!liked.length) body.innerHTML = '<div class="card empty">עוד לא סימנת נכס שאהבת. הלב שבכרטיס שומר אותו כאן.</div>';
      else {
        const cta = document.createElement('button');
        cta.type = 'button';
        cta.className = 'tour-cta tour-cta-top';
        cta.textContent = liked.length === 1 ? '📅 לתאם סיור בנכס שאהבת' : `📅 לתאם סיור ב-${liked.length} הנכסים שאהבת`;
        cta.addEventListener('click', ()=> openTour(null));
        body.appendChild(cta);
      }
      liked.forEach(it => body.appendChild(propCard(it)));
    } else {
      renderTalk(body);
    }
    refreshCounts();
  }

  /* הכותרת, המונים והסרגל התחתון - בלי לצייר מחדש את הכרטיסים, כדי שתגובה לא
     תזיז את הגלילה ולא תאפס את הגלריה ואת קו ההשוואה. */
  function refreshCounts(){
    const n = state.items.length;
    document.getElementById('heroTitle').textContent =
      `${state.client_name}, ${state.agent.name ? 'בחרתי' : 'נבחרו'} בשבילך ${n === 1 ? 'נכס אחד' : n + ' נכסים'}`;
    document.getElementById('nPending').textContent = state.items.filter(i => !i.reaction).length;
    document.getElementById('nLiked').textContent = state.items.filter(i => i.reaction === 'liked').length;
    renderBar();
  }

  /* ---------- לפני ואחרי ----------
     גוררים את התמונה עצמה, נוגעים בנקודה, או לוחצים "לפני / חצי-חצי / אחרי".
     מתחת יש input range אמיתי ומוסתר, למקלדת ולקורא מסך. ההדמיה תמיד מסומנת
     כהדמיה, והנוסח בהשכרה אומר "ריהוט ועיצוב" ולא "שיפוץ": שוכר/ת אינו/ה
     מקבל/ת קיר חדש. */
  const VIZ_TARGETS = { exterior:'החזית והחצר', living_room:'הסלון', kitchen:'המטבח', bedroom:'חדר השינה', business:'הנכס', interior_main:'החלל' };
  const VIZ_STYLES = { modern_clean:'מודרני נקי', mediterranean_white:'ים תיכוני לבן', warm_scandi:'סקנדינבי חמים', modern_luxury:'יוקרה מודרנית' };
  function vizHtml(it){
    const list = it.viz || [];
    if (!list.length) return '';
    const note = it.deal_type === 'rent'
      ? 'הדמיית AI של ריהוט ועיצוב, להמחשה בלבד. הנכס מושכר כפי שהוא.'
      : 'הדמיית AI של שיפוץ ועיצוב, להמחשה בלבד ואינה התחייבות לביצוע.';
    return `<div class="viz" data-viz>
      <h3>✨ כך זה יכול להיראות</h3>
      ${list.length > 1 ? `<div class="viz-tabs">${list.map((v, i) => `<button type="button" data-viz-tab="${i}" aria-pressed="${i === 0}">${esc(VIZ_TARGETS[v.target] || 'הדמיה')}</button>`).join('')}</div>` : ''}
      <div class="viz-box" style="--pos:50%">
        <img class="viz-before" alt="לפני" loading="lazy" draggable="false">
        <img class="viz-after" alt="" loading="lazy" draggable="false">
        <input type="range" class="viz-range" min="0" max="100" value="50" aria-label="השוואה בין לפני לאחרי">
        <span class="viz-tag viz-tag-b">לפני</span><span class="viz-tag viz-tag-a">אחרי (הדמיה)</span>
        <div class="viz-line"><span class="viz-knob"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5"/></svg></span></div>
        <span class="viz-hint" aria-hidden="true">גררו את הקו לצדדים</span>
      </div>
      <div class="viz-seg" role="group" aria-label="מה להציג">
        <button type="button" data-viz-to="0">לפני</button><button type="button" data-viz-to="50">חצי-חצי</button><button type="button" data-viz-to="100">אחרי</button>
      </div>
      <p class="viz-note">${esc(note)}<span class="viz-style"></span></p>
    </div>`;
  }

  const reducedMotion = ()=> !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let vizNudged = false;   // הרמז זז פעם אחת בדף, בהדמיה הראשונה שנראית

  function wireViz(el, it){
    const root = el.querySelector('[data-viz]');
    if (!root) return;
    const list = it.viz;
    const box = root.querySelector('.viz-box');
    const range = root.querySelector('.viz-range');
    const hint = root.querySelector('.viz-hint');
    let pos = 50;
    let touched = false;

    // ‏v = כמה אחוזים מה"אחרי" חשופים, משמאל. זה גם מקום הקו, ולכן הוא נשאר מתחת לאצבע
    const setPos = (v, glide)=>{
      pos = Math.max(0, Math.min(100, v));
      box.classList.toggle('glide', !!glide);
      box.style.setProperty('--pos', (100 - pos) + '%');
      range.value = Math.round(pos);
      range.setAttribute('aria-valuetext', pos <= 0 ? 'לפני' : pos >= 100 ? 'אחרי, הדמיה' : Math.round(pos) + '% הדמיה');
      root.querySelector('.viz-tag-b').hidden = pos >= 100;
      root.querySelector('.viz-tag-a').hidden = pos <= 0;
      root.querySelectorAll('[data-viz-to]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.vizTo) === pos)));
    };
    const take = ()=>{ touched = true; vizNudged = true; hint.hidden = true; };

    const show = i => {
      const v = list[i];
      box.querySelector('.viz-before').src = v.before;
      const after = box.querySelector('.viz-after');
      after.src = v.after;
      after.alt = 'הדמיה של ' + (VIZ_TARGETS[v.target] || 'הנכס');
      root.querySelector('.viz-style').textContent = VIZ_STYLES[v.style_key] ? ' סגנון: ' + VIZ_STYLES[v.style_key] + '.' : '';
      root.querySelectorAll('[data-viz-tab]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.vizTab) === i)));
    };

    /* הגרירה. במגע לא מזיזים כלום עד שהתנועה ברורה כאופקית (6px, ויותר מהאנכית):
       תנועה אנכית היא גלילה, הדפדפן לוקח אותה ושולח pointercancel, והקו נשאר
       במקומו. נגיעה שמתחילה בשפת המסך היא מחוות "חזרה" של הטלפון ולא שלנו.
       בגרירה הקו נעצר ב-6% מהקצה, כדי שהידית תישאר נתפסת; עד הסוף - בכפתורים. */
    let drag = null;
    const posAt = x => { const r = box.getBoundingClientRect(); return (x - r.left) / r.width * 100; };
    const clamp = v => Math.max(6, Math.min(94, v));
    box.addEventListener('pointerdown', e => {
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.pointerType !== 'mouse' && (e.clientX < 24 || e.clientX > window.innerWidth - 24)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    });
    box.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.on){
        const dx = Math.abs(e.clientX - drag.x);
        if (dx < 6 || dx <= Math.abs(e.clientY - drag.y)) return;
        drag.on = true;
        take();
        try { box.setPointerCapture(e.pointerId); } catch(_){ /* המצביע כבר שוחרר */ }
      }
      setPos(clamp(posAt(e.clientX)));
    });
    box.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.id) return;
      // הקשה בלי תנועה: הקו מגיע לנקודה
      if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10){ take(); setPos(clamp(posAt(e.clientX)), true); }
      drag = null;
    });
    box.addEventListener('pointercancel', ()=>{ drag = null; });

    range.addEventListener('input', ()=>{ take(); setPos(Number(range.value)); });
    root.querySelectorAll('[data-viz-to]').forEach(b => b.addEventListener('click', ()=>{ take(); setPos(Number(b.dataset.vizTo), true); }));
    root.querySelectorAll('[data-viz-tab]').forEach(b => b.addEventListener('click', ()=> show(Number(b.dataset.vizTab))));
    show(0);
    setPos(50);

    // רמז: הקו זז מעט פעם אחת כשההדמיה נכנסת למסך. ב-reduced-motion נשאר רק הטקסט
    if (!vizNudged && !reducedMotion() && 'IntersectionObserver' in window){
      const io = new IntersectionObserver(entries => {
        if (!entries.some(en => en.isIntersecting)) return;
        io.disconnect();
        if (vizNudged) return;
        vizNudged = true;
        [[500, 66], [950, 36], [1400, 50]].forEach(([ms, v]) => setTimeout(()=>{ if (!touched) setPos(v, true); }, ms));
      }, { threshold: 0.7 });
      io.observe(box);
    }
  }

  /* ---------- גלריה ----------
     מונה וחצים על התמונה, לצד ההחלקה: "החליקו לצפייה" מתחת לתמונה לא נקרא. */
  function wireGallery(el){
    const g = el.querySelector('.gallery');
    const count = el.querySelector('.gal-count');
    const viz = el.querySelector('.gal-viz');
    if (viz) viz.addEventListener('click', ()=> goTo(el.querySelector('[data-viz]'), 'start'));
    if (!count) return;
    const n = g.children.length;
    const prev = el.querySelector('.gal-prev'), next = el.querySelector('.gal-next');
    // ‏scrollLeft שלילי ב-RTL
    const at = ()=> Math.round(Math.abs(g.scrollLeft) / (g.clientWidth || 1));
    const draw = ()=>{ const i = at(); count.textContent = (i + 1) + ' / ' + n; prev.disabled = i <= 0; next.disabled = i >= n - 1; };
    const go = d => g.scrollTo({ left: -(at() + d) * g.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
    g.addEventListener('scroll', draw, { passive: true });
    prev.addEventListener('click', ()=> go(-1));
    next.addEventListener('click', ()=> go(1));
    draw();
  }

  function propCard(it){
    const el = document.createElement('article');
    el.className = 'card prop';
    el.dataset.item = it.id;
    const specs = [
      it.size_sqm && `📐 ${it.size_sqm} מ״ר`,
      it.built_size_sqm && it.built_size_sqm !== it.size_sqm && `בנוי ${it.built_size_sqm} מ״ר`,
      it.garden_sqm && (/פנטהאוז|גג/.test(it.property_type || '') || it.floor >= 4
        ? `☀️ מרפסת ${it.garden_sqm} מ״ר` : `🌿 גינה ${it.garden_sqm} מ״ר`),   // outdoorLabel ב-assets/property.js
      it.floor != null && `🏢 קומה ${it.floor}${it.total_floors ? ' מתוך ' + it.total_floors : ''}`,
      it.condition && `✨ ${it.condition}`,
      it.move_in_soon ? '🔑 כניסה מיידית' : (it.move_in_date && `🔑 כניסה ${new Date(it.move_in_date).toLocaleDateString('he-IL')}`),
      it.maintenance_fee && `ועד בית ${shekel(it.maintenance_fee)}`,
      it.arnona && `ארנונה ${shekel(it.arnona)}`,
    ].filter(Boolean);
    const feats = (it.features || []).map(f => FEATURE_LABELS[f]).filter(Boolean);
    const msgs = state.messages.filter(m => m.item_id === it.id);
    const imgs = it.images || [];

    el.innerHTML = `
      <div class="gal">
        <div class="gallery">${imgs.length
          ? imgs.map((u, i) => `<img src="${esc(u)}" alt="${esc(shortWhere(it))} - תמונה ${i + 1}" loading="${i ? 'lazy' : 'eager'}">`).join('')
          : '<div class="noimg">תמונות יישלחו בהמשך</div>'}</div>
        ${imgs.length > 1 ? `
          <button type="button" class="gal-nav gal-prev" aria-label="התמונה הקודמת"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>
          <button type="button" class="gal-nav gal-next" aria-label="התמונה הבאה"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
          <span class="gal-count"></span>` : ''}
        ${(it.viz || []).length ? '<button type="button" class="gal-viz">✨ לפני ואחרי</button>' : ''}
      </div>
      <div class="prop-body">
        <div class="price">${esc(priceText(it))}</div>
        <div class="what">${esc(whatText(it))}</div>
        <div class="where">📍 ${esc(whereText(it))}</div>
        ${specs.length ? `<div class="specs">${specs.map(s => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
        ${it.agent_note ? `<div class="note"><b>${esc(state.agent.name || 'הסוכן/ת')}:</b> ${esc(it.agent_note)}</div>` : ''}
        <!-- הפעולה העיקרית של העמוד, מיד מתחת למחיר ולמפרט ולא אחרי התיאור:
             כך רואים אותה בכל כרטיס בלי לגלול. -->
        <div class="react">
          <button type="button" class="love"></button>
          <button type="button" class="nope">✕ לא בשבילי</button>
        </div>
        <button type="button" class="tour-cta" data-tour-one>📅 לתאם סיור בנכס הזה</button>
        <div class="reasons" hidden></div>
        ${vizHtml(it)}
        ${it.description ? `<div class="desc">${esc(it.description)}</div><button type="button" class="more" hidden>המשך קריאה</button>` : ''}
        ${feats.length ? `<div class="feats">${feats.map(f => `<span>✓ ${esc(f)}</span>`).join('')}</div>` : ''}
        <button type="button" class="ask">💬 שאלה על הנכס${msgs.length ? ` (${msgs.length})` : ''}</button>
        <div class="thread" ${openThreads.has(it.id) ? '' : 'hidden'}></div>
      </div>`;

    const desc = el.querySelector('.desc');
    if (desc){
      const more = el.querySelector('.more');
      requestAnimationFrame(()=>{ more.hidden = desc.scrollHeight <= desc.clientHeight + 2; });
      more.addEventListener('click', ()=>{
        const open = desc.classList.toggle('open');
        more.textContent = open ? 'הצגה מקוצרת' : 'המשך קריאה';
      });
    }

    el.querySelector('.love').addEventListener('click', ()=> react(el, it, it.reaction === 'liked' ? null : 'liked'));
    el.querySelector('.nope').addEventListener('click', ()=> openReasons(el, it));
    el.querySelector('[data-tour-one]').addEventListener('click', ()=> openTour(it.id));
    drawReaction(el, it);
    el.querySelector('.ask').addEventListener('click', ()=>{
      const th = el.querySelector('.thread');
      if (th.hidden){ openThreads.add(it.id); th.hidden = false; drawThread(th, it.id); th.querySelector('textarea').focus(); }
      else { openThreads.delete(it.id); th.hidden = true; }
    });
    if (openThreads.has(it.id)) drawThread(el.querySelector('.thread'), it.id);
    wireGallery(el);
    wireViz(el, it);
    trackView(el, it);
    return el;
  }

  function drawReaction(el, it){
    const liked = it.reaction === 'liked';
    const love = el.querySelector('.love');
    love.textContent = liked ? '✓ אהבתי' : '❤️ אהבתי';
    love.setAttribute('aria-pressed', String(liked));
    el.classList.toggle('is-liked', liked);
    el.querySelector('[data-tour-one]').hidden = !liked;
    if (liked) el.querySelector('.reasons').hidden = true;
  }

  function openReasons(el, it){
    const box = el.querySelector('.reasons');
    if (!box.hidden){ box.hidden = true; return; }
    /* לוח אחד: הסיבות (רשות), מה יקרה, ו"להסיר". הרשימה משותפת ללקוח/ה ולסוכן/ת,
       ולכן ההסרה היא תמיד לחיצה שנייה ומפורשת, במקום אחר מ"לא בשבילי". */
    const picked = new Set();
    const agentName = firstName();
    box.innerHTML = `
      <p>מה לא התאים? (לא חובה)</p>
      <div class="chips">${REASONS.map(([k, l]) => `<button type="button" data-r="${k}" aria-pressed="false">${esc(l)}</button>`).join('')}</div>
      <p class="say">הנכס יירד מהרשימה המשותפת, ו${esc(agentName)} יראה/תראה מה סימנת כדי לדייק את הבא.</p>
      <div class="row"><button type="button" class="btn btn-primary" data-go>להסיר מהרשימה</button><button type="button" class="btn btn-ghost" data-cancel>להשאיר</button></div>`;
    box.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', ()=>{
      const on = !picked.has(b.dataset.r);
      on ? picked.add(b.dataset.r) : picked.delete(b.dataset.r);
      b.setAttribute('aria-pressed', String(on));
    }));
    box.querySelector('[data-cancel]').addEventListener('click', ()=>{ box.hidden = true; });
    box.querySelector('[data-go]').addEventListener('click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      await react(el, it, 'disliked', [...picked]);
      btn.disabled = false;
    });
    box.hidden = false;
    document.getElementById('toast').hidden = true;   // שלא תכסה את הכפתורים של הלוח
    goTo(box, 'nearest');
  }

  async function react(el, it, reaction, reasons){
    const prev = it.reaction;
    try {
      await call('react', { item_id: it.id, reaction, reasons: reasons || [] });
    } catch(err){
      toast(errorText(err.code));
      return;
    }
    if (reaction === 'disliked'){
      // ‏"יורד מהמיניסייט": השרת לא יחזיר אותו בטעינה הבאה, וכאן הוא יוצא מיד
      const at = state.items.indexOf(it);
      state.items = state.items.filter(x => x.id !== it.id);
      keepInPlace.delete(it.id);
      el.remove();
      // הכרטיס האחרון בלשונית: ציור מלא, כדי שתופיע הודעת הסיום
      if (document.querySelector('[data-item]')) refreshCounts(); else render();
      toast('הנכס הוסר מהרשימה', async ()=>{
        try {
          await call('react', { item_id: it.id, reaction: prev || null });
          it.reaction = prev || null;
          state.items.splice(at, 0, it);
          render();
        } catch(_){ toast('לא הצלחנו להחזיר את הנכס'); }
      });
      return;
    }
    it.reaction = reaction;
    if (tab === 'pending'){
      if (reaction === 'liked') keepInPlace.add(it.id);
      drawReaction(el, it);
      refreshCounts();
    } else {
      render();
    }
    if (reaction === 'liked') toast('נשמר ב"אהבתי" ❤️');
  }

  /* ---------- שיחה ---------- */
  function drawThread(box, itemId){
    const msgs = state.messages.filter(m => (m.item_id || null) === (itemId || null));
    box.innerHTML = `
      ${msgs.map(m => `<div class="msg ${m.author === 'client' ? 'client' : 'agent'}">${esc(m.body)}<time>${esc(fmtTime(m.created_at))}</time></div>`).join('')
        || `<div class="lead-meta" style="font-size:.86rem;color:var(--ink-soft)">${itemId ? 'שאלה על הנכס הזה תגיע ישירות ל' : 'הודעה כללית תגיע ישירות ל'}${esc(state.agent.name || 'סוכן/ת')}.</div>`}
      <form class="compose">
        <textarea maxlength="1000" rows="2" placeholder="${itemId ? 'למשל: יש חניה צמודה? אפשר לראות בערב?' : 'כתבו כאן...'}" aria-label="הודעה"></textarea>
        <button type="submit" class="btn btn-primary">שליחה</button>
      </form>`;
    const form = box.querySelector('form');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const ta = form.querySelector('textarea');
      const text = ta.value.trim();
      if (!text) return;
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        const res = await call('message', { item_id: itemId || null, body: text });
        state.messages.push(res.message);
        ta.value = '';
        drawThread(box, itemId);
        toast('ההודעה נשלחה');
      } catch(err){
        toast(errorText(err.code));
        btn.disabled = false;
      }
    });
  }

  function renderTalk(body){
    const meetings = state.meetings || [];
    const itemById = new Map(state.items.map(i => [i.id, i]));
    const general = document.createElement('section');
    general.className = 'card tour';
    general.innerHTML = '<h2>הודעה ל' + esc(state.agent.name || 'סוכן/ת') + '</h2><div class="thread"></div>';
    drawThread(general.querySelector('.thread'), null);

    const meets = document.createElement('section');
    meets.className = 'card tour';
    meets.style.marginTop = '12px';
    const ST = { requested:'ממתין לאישור', confirmed:'מאושר', declined:'לא מתאים' };
    meets.innerHTML = `<h2>סיורים</h2>${meetings.length ? meetings.map(m => `
      <div class="meet">
        <div>
          <b>${esc(fmtWhen(m.starts_at))}</b>
          <div style="color:var(--ink-soft);font-size:.86rem">${esc((m.item_ids || []).map(id => itemById.get(id)).filter(Boolean).map(shortWhere).join(' · '))}</div>
          ${m.agent_note ? `<div style="font-size:.86rem">💬 ${esc(m.agent_note)}</div>` : ''}
        </div>
        <div style="text-align:left">
          <span class="st st-${esc(m.status)}">${esc(ST[m.status] || m.status)}</span>
          ${m.status !== 'declined' && new Date(m.starts_at) > new Date() ? `<div><button type="button" class="more" data-cancel-meet="${esc(m.id)}">ביטול</button></div>` : ''}
        </div>
      </div>`).join('') : '<p style="color:var(--ink-soft);margin:0">עוד לא נקבע סיור. אחרי שתסמנו נכסים שאהבתם, אפשר לבחור מועד.</p>'}`;
    meets.querySelectorAll('[data-cancel-meet]').forEach(b => b.addEventListener('click', async ()=>{
      if (!confirm('לבטל את הסיור?')) return;
      try {
        await call('cancel_meeting', { meeting_id: b.dataset.cancelMeet });
        state.meetings = state.meetings.filter(m => m.id !== b.dataset.cancelMeet);
        render();
        toast('הסיור בוטל');
      } catch(err){ toast(errorText(err.code)); }
    }));

    body.appendChild(meets);
    body.appendChild(general);
    // סיור שכבר ממתין או אושר: הטופס מתקפל לכפתור, כדי שלא ייראה כאילו הבקשה לא נקלטה
    const intent = tourIntent;
    tourIntent = null;
    if (state.items.some(i => i.reaction === 'liked')){
      const upcoming = meetings.some(m => m.status !== 'declined' && new Date(m.starts_at) > new Date());
      // לחיצה על "לתאם סיור" פותחת את הטופס גם כשכבר יש סיור ממתין - הלקוח/ה ביקש/ה במפורש
      if (!upcoming || intent){
        const form = tourForm(intent && intent.itemId);
        body.insertBefore(form, meets);
        if (intent) requestAnimationFrame(()=> goTo(form.querySelector('[data-days-set]'), 'start'));
      } else {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'ask';
        more.style.marginBottom = '12px';
        more.textContent = '📅 בקשת סיור נוסף';
        more.addEventListener('click', ()=>{
          const form = tourForm(null);
          more.replaceWith(form);
          goTo(form.querySelector('[data-days-set]'), 'start');
        });
        body.insertBefore(more, meets);
      }
    }
  }

  /* ‏"לתאם סיור" מכל מקום בדף: עוברים ללשונית ומגיעים ישר לבחירת היום, ולא לראש
     העמוד - שם הכותרת והסוכן/ת ממלאים את המסך, והטופס נשאר מתחת לגלילה. */
  let tourIntent = null;
  function openTour(itemId){
    tourIntent = { itemId: itemId || null };
    tab = 'talk';
    keepInPlace.clear();
    render();
  }
  function goTo(el, block){
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: block || 'start' });
  }

  /* ---------- קביעת סיור ---------- */
  /* הסרגל התחתון: הצעד הבא של הלקוח/ה. אהב/ה משהו - לתאם סיור; עוד לא - הנכס הבא
     שלא סומן. בלשונית ההודעות, או כשכבר יש סיור פתוח ואין מה לבחור - קשר בלבד. */
  function renderBar(){
    const next = document.getElementById('barNext');
    const liked = state.items.filter(i => i.reaction === 'liked').length;
    const left = state.items.filter(i => !i.reaction).length;
    const open = (state.meetings || []).some(m => m.status !== 'declined' && new Date(m.starts_at) > new Date());
    next.hidden = false;
    if (tab !== 'talk' && liked && !open){
      next.textContent = liked === 1 ? '📅 לתאם סיור' : `📅 לתאם סיור (${liked})`;
      next.onclick = ()=> openTour(null);
    } else if (tab === 'pending' && left > 1){
      next.textContent = 'לנכס הבא ↓';
      next.onclick = goNextCard;
    } else next.hidden = true;
    document.getElementById('bar').hidden = next.hidden && document.getElementById('barChat').hidden;
  }
  function goNextCard(){
    const open = new Set(state.items.filter(i => !i.reaction).map(i => i.id));
    const cards = [...document.querySelectorAll('[data-item]')].filter(c => open.has(c.dataset.item));
    // הראשון שמתחת לזה שמוצג עכשיו; אחרי האחרון חוזרים לראשון שלא סומן
    goTo(cards.find(c => c.getBoundingClientRect().top > 80) || cards[0], 'start');
  }

  /* ‏Asia/Jerusalem → UTC. הדפדפן של הלקוח/ה לא בהכרח בישראל, והשעה שהוא/היא
     בוחר/ת היא שעה בישראל - כי שם הסיור. */
  function ilToIso(dateStr, hh, mm){
    const [y, m, d] = dateStr.split('-').map(Number);
    const guess = Date.UTC(y, m - 1, d, hh, mm);
    const parts = new Intl.DateTimeFormat('en-US', { timeZone:'Asia/Jerusalem', hourCycle:'h23',
      year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' }).formatToParts(new Date(guess));
    const g = Object.fromEntries(parts.map(p => [p.type, p.value]));
    const asIl = Date.UTC(+g.year, +g.month - 1, +g.day, +g.hour, +g.minute);
    return new Date(guess - (asIl - guess)).toISOString();
  }
  function ilDateKey(dt){
    return new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Jerusalem' }).format(dt);
  }
  function ilWeekday(dateStr){
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  }

  function tourForm(onlyItemId){
    const liked = state.items.filter(i => i.reaction === 'liked');
    const sec = document.createElement('section');
    sec.className = 'card tour';
    sec.style.marginBottom = '12px';

    // 14 ימים קדימה, בלי שבת. שישי עד 13:30.
    const days = [];
    for (let i = 0; days.length < 12 && i < 20; i++){
      const key = ilDateKey(new Date(Date.now() + i * 86400000));
      if (ilWeekday(key) === 6) continue;
      days.push(key);
    }
    // ‏"לתאם סיור בנכס הזה" - רק הנכס הזה מסומן; הלקוח/ה יכול/ה להוסיף את השאר
    const chosen = new Set(liked.some(i => i.id === onlyItemId) ? [onlyItemId] : liked.map(i => i.id));
    let day = days[0];
    let slot = null;

    sec.innerHTML = `
      <h2>📅 תיאום סיור</h2>
      ${state.has_agreement ? '' : `<div class="legal">לפני הסיור ${esc(state.agent.name || 'הסוכן/ת')} ישלח/תשלח לך הזמנת שירותי תיווך לחתימה דיגיטלית - כך מחייב חוק המתווכים, ולוקח דקה.</div>`}
      <fieldset><legend>אילו נכסים?</legend>
        ${liked.map(i => `<label class="pick"><input type="checkbox" value="${esc(i.id)}" ${chosen.has(i.id) ? 'checked' : ''}> ${esc(shortWhere(i))} · ${esc(priceText(i))}</label>`).join('')}
      </fieldset>
      <fieldset data-days-set><legend>1. באיזה יום?</legend><div class="days"></div></fieldset>
      <fieldset data-slots-set><legend>2. באיזו שעה?</legend><div class="slots"></div></fieldset>
      <fieldset data-send-set><legend>3. הערה (לא חובה)</legend>
        <textarea maxlength="600" rows="2" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:8px" placeholder="למשל: מעדיפים אחרי העבודה, נגיע עם הילדים"></textarea>
      </fieldset>
      <button type="button" class="btn btn-primary tour-send" data-send>בחרו יום ושעה</button>`;

    const daysBox = sec.querySelector('.days');
    const slotsBox = sec.querySelector('.slots');
    const busy = (state.busy || []).map(b => [new Date(b.from).getTime(), new Date(b.to).getTime()]);

    function drawDays(){
      daysBox.innerHTML = days.map(k => {
        const label = new Date(ilToIso(k, 12, 0)).toLocaleDateString('he-IL', { timeZone:'Asia/Jerusalem', weekday:'short', day:'numeric', month:'numeric' });
        return `<button type="button" data-day="${k}" aria-pressed="${k === day}">${esc(label)}</button>`;
      }).join('');
      daysBox.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', ()=>{
        day = b.dataset.day; slot = null; drawDays(); drawSlots(); drawSend();
        goTo(sec.querySelector('[data-slots-set]'), 'start');
      }));
    }
    // הכפתור אומר מה ייבחר ונשלח, כדי שיהיה ברור שזה הצעד הבא ולא עוד שדה בטופס
    const sendBtn = sec.querySelector('[data-send]');
    function drawSend(){
      sendBtn.classList.toggle('ready', !!slot);
      sendBtn.textContent = slot
        ? '📅 שליחת בקשה לסיור · ' + new Date(slot).toLocaleString('he-IL', { timeZone:'Asia/Jerusalem', weekday:'short', day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit' })
        : 'בחרו יום ושעה';
    }
    function drawSlots(){
      const lastHour = ilWeekday(day) === 5 ? 13.5 : 20;
      const out = [];
      for (let h = 9; h <= lastHour; h += 0.5){
        const hh = Math.floor(h), mm = h % 1 ? 30 : 0;
        const iso = ilToIso(day, hh, mm);
        const t = new Date(iso).getTime();
        // שעה מעכשיו לפחות, ולא בתוך שעה מפגישה קיימת ביומן
        const taken = t < Date.now() + 3600000 || busy.some(([f, to]) => t > f - 3600000 && t < to);
        out.push(`<button type="button" data-slot="${iso}" ${taken ? 'disabled' : ''} aria-pressed="${iso === slot}">${String(hh).padStart(2, '0')}:${mm ? '30' : '00'}</button>`);
      }
      slotsBox.innerHTML = out.join('');
      slotsBox.querySelectorAll('[data-slot]:not([disabled])').forEach(b => b.addEventListener('click', ()=>{
        slot = b.dataset.slot; drawSlots(); drawSend();
        goTo(sec.querySelector('[data-send-set]'), 'start');
      }));
      if (!slotsBox.querySelector('[data-slot]:not([disabled])')) slotsBox.innerHTML = '<span style="color:var(--ink-soft);font-size:.88rem">אין שעות פנויות ביום הזה. בחרו יום אחר.</span>';
    }
    drawDays(); drawSlots(); drawSend();

    sec.querySelectorAll('.pick input').forEach(cb => cb.addEventListener('change', ()=>{
      cb.checked ? chosen.add(cb.value) : chosen.delete(cb.value);
    }));
    sendBtn.addEventListener('click', async e => {
      if (!chosen.size) return toast('סמנו לפחות נכס אחד');
      if (!slot){ goTo(sec.querySelector('[data-days-set]'), 'start'); return toast('בחרו יום ושעה'); }
      e.target.disabled = true;
      try {
        const res = await call('meeting', { item_ids: [...chosen], starts_at: slot, note: sec.querySelector('textarea').value });
        state.meetings.push(res.meeting);
        render();
        toast('הבקשה נשלחה. נעדכן כאן כשהסיור יאושר.');
      } catch(err){
        toast(errorText(err.code));
        e.target.disabled = false;
        if (err.code === 'slot_taken') load();
      }
    });
    return sec;
  }

  load();
})();
