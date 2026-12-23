/* ==========================================================================
   "דברו עם גבריאלה" - שיחה קולית חיה מה-CRM (docs/gabriela-live-crm-plan.md)
   --------------------------------------------------------------------------
   הדפדפן מדבר ישירות עם ElevenLabs (ה-SDK שלהם, נטען רק בלחיצה), והיא קוראת
   ל-gabriela-live-llm בשביל התשובה. gabriela-live-session פותחת וסוגרת, וסופרת.

   מה שנשבר בשקט:
   * **החלון אינו שכבת ניווט** (navLayer). ‏navGo קורא ל-closeNavLayers, ושם מעבר
     מסך היה מנתק את השיחה. מזעור משאיר פס, ורק "סיום" (או ניתוק) מסיים.
   * **המיקרופון לפני start.** בקשה לשרת לפני האישור הייתה פותחת שיחה וסופרת
     דקות למי שלחץ/ה "חסימה".
   * **ה-worklets מ-/vendor/ ובאותה גרסה של ה-SDK.** ה-CSP חוסם blob: ו-data:,
     וגרסה אחרת של הקובץ מפילה את החיבור (שם המעבד כולל hash).
   * הכפתורים מוצגים רק אחרי תשובת השרת (המתג, המסלול). "כבוי" אינו נשמר.
   ========================================================================== */
(function(){
  'use strict';

  const SDK = 'https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.44.1/dist/lib.iife.js';
  const SDK_SRI = 'sha384-AUl/tAQmuVUoco9GkTXXh+GHROBZn/JRbMoomSQMh4rywV66LRAuHOm3BdWKqvsS';
  const WORKLETS = '/vendor/elevenlabs-client@1.44.1/';
  const WAVE = '<span class="lv-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';

  let gate = 'unknown';   // unknown / off / on / locked - נקבע בשרת
  let probing = false;
  let call = null;        // השיחה הפעילה (או זו שהסתיימה ועוד מוצגת)
  let opener = null;

  const api = payload => edgeCall(SUPABASE_URL + '/functions/v1/gabriela-live-session', payload);
  const $ = id => document.getElementById(id);
  const active = () => !!call && !call.over;

  /* ---------- הכניסות ---------- */
  async function probe(){
    if (probing || gate !== 'unknown' || typeof currentAgent === 'undefined' || !currentAgent) return;
    const who = currentAgent.id;
    probing = true;
    let r;
    try { r = await api({ action: 'status' }); } catch(_){ r = { ok: false }; }
    probing = false;
    // תקלה אינה "כבוי": הציור הבא של דף הבית ישאל שוב
    if (!r.ok || !currentAgent || currentAgent.id !== who) return;
    gate = r.data.state;
    if (gate !== 'off') paintEntries();
  }
  function paintEntries(){
    const home = $('homeLive');
    if (home) home.hidden = gate !== 'on';
    if (typeof renderSideNav === 'function') renderSideNav();
  }
  window.liveStateKey = () => gate;
  window.liveNavButton = function(rail){
    if (gate !== 'on' && gate !== 'locked') return null;
    const locked = gate === 'locked';
    const btn = navAssistButton(rail, { icon: WAVE, name: 'דברו עם גבריאלה',
      sub: locked ? '🔒 ב-PROFESSIONAL וב-Elite' : 'שיחה קולית, כאן במסך',
      aria: 'דברו עם גבריאלה' + (locked ? ' - זמין ב-PROFESSIONAL וב-Elite' : ', שיחה קולית') });
    btn.classList.add('is-live');
    btn.addEventListener('click', () => {
      closeMenuPanel();
      if (locked) window.open('/pricing', '_blank', 'noopener');
      else open(btn);
    });
    return btn;
  };

  /* ---------- החלון והפס ---------- */
  const STATE = {
    connecting: ['מתחברת...', ''],
    listening:  ['מקשיבה לך', ''],
    thinking:   ['רגע, בודקת', ''],
    speaking:   ['גבריאלה מדברת', 'אפשר לקטוע אותי'],
  };

  function build(){
    if ($('liveDialog')) return;
    const d = document.createElement('dialog');
    d.id = 'liveDialog';
    d.className = 'lv-dialog';
    d.setAttribute('aria-labelledby', 'lvTitle');
    d.innerHTML = '<div class="lv-top"><button type="button" class="lv-min" id="lvMin" aria-label="מזעור. השיחה ממשיכה">⌄</button>'
      + '<h2 id="lvTitle" tabindex="-1">שיחה עם גבריאלה</h2><span class="lv-time" id="lvTime" aria-live="off"></span></div>'
      + '<div class="lv-mid">' + WAVE + '<p class="lv-state" id="lvState"></p><p class="lv-sub" id="lvSub"></p>'
      + '<p class="sr-only" role="status" id="lvLive"></p></div>'
      + '<div class="lv-items" id="lvItems" hidden></div>'
      + '<div class="lv-acts" id="lvActs"></div>';
    document.body.appendChild(d);
    const bar = document.createElement('div');
    bar.id = 'liveBar';
    bar.className = 'lv-bar';
    bar.hidden = true;
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'שיחה פעילה עם גבריאלה');
    bar.innerHTML = '<button type="button" class="lv-back" id="lvBack">' + WAVE + '<span>חזרה לשיחה</span><span class="lv-time" id="lvBarTime"></span></button>'
      + '<button type="button" class="lv-end" id="lvBarEnd">סיום</button>';
    document.body.appendChild(bar);

    $('lvMin').addEventListener('click', () => d.close());
    // גם Escape מגיע לכאן: סגירת החלון אינה סיום השיחה
    d.addEventListener('close', () => {
      if (active()) showBar(true); else call = null;
      if (opener && opener.isConnected) opener.focus();
    });
    $('lvBack').addEventListener('click', () => { showBar(false); d.showModal(); });
    $('lvBarEnd').addEventListener('click', () => finish('user'));
    d.addEventListener('click', onClick);
  }
  function showBar(on){
    $('liveBar').hidden = !on;
    document.documentElement.classList.toggle('lv-bar-open', on);
  }
  function onClick(e){
    const act = e.target.closest('[data-lv]');
    const link = e.target.closest('a[data-crm]');
    if (link){
      // קישור ל-CRM נפתח כאן: לשונית חדשה הייתה משתיקה את המיקרופון בנייד
      e.preventDefault();
      $('liveDialog').close();
      const u = new URL(link.href);
      if (!openStoredActionPath(u.pathname + u.search)) window.open(link.href, '_blank', 'noopener');
      return;
    }
    if (!act) return;
    if (act.dataset.lv === 'end') finish('user');
    else if (act.dataset.lv === 'mute') toggleMute(act);
    else if (act.dataset.lv === 'again') start();
    else if (act.dataset.lv === 'close') $('liveDialog').close();
    else if (act.dataset.lv === 'wa'){ $('liveDialog').close(); openGabrielaChat(); }
  }
  function acts(list){
    $('lvActs').innerHTML = list.map(([key, label, cls]) =>
      '<button type="button" class="' + cls + '" data-lv="' + key + '"' + (key === 'mute' ? ' aria-pressed="false"' : '') + '>' + label + '</button>').join('');
  }
  function say(state, sub){
    $('lvState').textContent = state;
    $('lvSub').textContent = sub || '';
  }
  const announce = text => { $('lvLive').textContent = text; };
  function setState(name){
    if (!active() || call.state === name) return;
    call.state = name;
    $('liveDialog').dataset.state = $('liveBar').dataset.state = name;
    say(STATE[name][0], STATE[name][1]);
  }
  function endView(title, sub, retry){
    $('lvTime').textContent = '';
    $('liveDialog').dataset.state = $('liveBar').dataset.state = 'over';
    say(title, sub);
    acts([...(retry ? [['again', retry, 'lv-btn lv-btn--main']] : []), ['wa', 'המשך בוואטסאפ', 'lv-btn'], ['close', 'סגירה', 'lv-btn']]);
    announce(title + '. ' + (sub || ''));
    // הסתיימה כשהחלון ממוזער: הפס יורד, והסיבה מוצגת בהודעה
    if (!$('liveDialog').open){
      showBar(false);
      showToast(title + '. ' + (sub || ''), 5000);
      call = null;
    }
  }

  /* ---------- השיחה ---------- */
  function open(from){
    build();
    opener = from || null;
    showBar(false);
    if (!$('liveDialog').open) $('liveDialog').showModal();
    $('lvTitle').focus();
    if (!active()) start();
  }

  let sdkP = null;
  function sdk(){
    sdkP = sdkP || new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SDK; s.integrity = SDK_SRI; s.crossOrigin = 'anonymous';
      s.onload = () => window.ElevenLabsClient ? resolve(window.ElevenLabsClient) : reject(new Error('sdk'));
      s.onerror = () => { s.remove(); sdkP = null; reject(new Error('sdk')); };
      document.head.appendChild(s);
    });
    return sdkP;
  }

  async function start(){
    const me = call = { state: '', over: false, conv: null, id: null, t0: 0, limit: 0, muted: false, timer: 0, items: 0, loading: false, reported: false, headers: null };
    $('lvItems').innerHTML = ''; $('lvItems').hidden = true;
    $('lvTime').textContent = $('lvBarTime').textContent = '';
    $('lvTime').classList.remove('is-last');
    acts([['end', 'סיום', 'lv-end lv-end--big']]);
    setState('connecting');
    announce('מתחברת');
    sdk().catch(() => {});   // יורד בזמן שמאשרים את המיקרופון

    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      mic.getTracks().forEach(t => t.stop());
    } catch(_){
      me.over = true;
      if (call === me) endView('אין גישה למיקרופון', 'צריך לאשר את המיקרופון בהגדרות האתר בדפדפן, ואז לנסות שוב.', 'ניסיון חוזר');
      return;
    }
    if (me.over) return;

    let r, lib;
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (session) me.headers = edgeHeaders(session);
      lib = await sdk();
      if (me.over) return;
      r = await api({ action: 'start' });
    } catch(_){ r = { ok: false }; }
    if (r.ok) me.id = r.data.call_id;
    if (me.over){ report(me, 'connect_failed'); return; }
    if (!r.ok){ fail(me, r.data && r.data.error); return; }

    me.limit = r.data.limit_seconds;
    try {
      const conv = await lib.Conversation.startSession({
        signedUrl: r.data.signed_url,
        connectionType: 'websocket',
        dynamicVariables: { secret__call_token: r.data.call_token, agent_name: r.data.first_name || '' },
        workletPaths: { rawAudioProcessor: WORKLETS + 'rawAudioProcessor.js', audioConcatProcessor: WORKLETS + 'audioConcatProcessor.js' },
        onModeChange: ({ mode }) => {
          if (call !== me || me.over) return;
          setState(mode === 'speaking' ? 'speaking' : 'listening');
          loadItems(me);   // גם בסוף הדיבור: הכרטיס נכתב אחרי שהתשובה הסתיימה
        },
        onMessage: ({ role, source }) => {
          if (call !== me || me.over) return;
          if ((role || source) === 'user') setState('thinking');
        },
        onDisconnect: () => { if (!me.over) finish('disconnected', me); },
        onError: msg => console.warn('live call', msg),
      });
      if (me.over){ conv.endSession(); return; }
      me.conv = conv;
    } catch(err){
      console.warn('live call failed', err);
      if (!me.over){ report(me, 'connect_failed'); fail(me, 'live_connect_failed'); }
      return;
    }
    me.t0 = Date.now();
    acts([['mute', 'השתקה', 'lv-btn'], ['end', 'סיום', 'lv-end lv-end--big']]);
    if (me.state === 'connecting') setState('listening');
    announce('השיחה התחילה');
    me.timer = setInterval(() => tick(me), 1000);
    tick(me);
    draw(me);
  }

  const FAIL = {
    live_day_cap: ['הדקות להיום נוצלו', 'אפשר להמשיך עם גבריאלה בוואטסאפ. הדקות מתחדשות בחצות.'],
    live_global_cap: ['השיחות החיות עמוסות היום', 'גבריאלה זמינה כרגיל בוואטסאפ.'],
    live_off: ['השיחה לא זמינה כרגע', 'גבריאלה זמינה בוואטסאפ.'],
    live_tier: ['השיחה זמינה ב-PROFESSIONAL וב-Elite', ''],
  };
  function fail(me, code){
    me.over = true;
    if (call === me) endView(...(FAIL[code] || ['לא הצלחתי להתחבר', 'כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.', 'ניסיון חוזר']));
  }

  function tick(me){
    if (me.over) return;
    const left = me.limit - Math.floor((Date.now() - me.t0) / 1000);
    if (left <= 0){ finish('limit', me); return; }
    const text = left <= 60 ? 'נשארו ' + fmtClock(left) : fmtClock(me.limit - left);
    $('lvTime').textContent = $('lvBarTime').textContent = text;
    $('lvTime').classList.toggle('is-last', left <= 60);
    if (left === 60) announce('נשארה דקה לשיחה');
  }

  function draw(me){
    const bars = [...document.querySelectorAll('#liveDialog .lv-wave i, #liveBar .lv-wave i')];
    const still = navReduceMotion();
    const shape = [.55, 1, .7, .95, .5];
    const step = () => {
      if (me.over || call !== me){ bars.forEach(b => { b.style.transform = ''; }); return; }
      if (!still && me.state !== 'thinking'){
        const v = me.state === 'speaking' ? me.conv.getOutputVolume() : me.muted ? 0 : me.conv.getInputVolume();
        bars.forEach((b, i) => { b.style.transform = 'scaleY(' + (0.25 + Math.min(1, v * 2.2) * shape[i % 5] * 0.75).toFixed(2) + ')'; });
      } else bars.forEach(b => { b.style.transform = ''; });
      requestAnimationFrame(step);
    };
    step();
  }

  function toggleMute(btn){
    if (!active() || !call.conv) return;
    call.muted = !call.muted;
    call.conv.setMicMuted(call.muted);
    btn.setAttribute('aria-pressed', String(call.muted));
    btn.textContent = call.muted ? 'ביטול השתקה' : 'השתקה';
  }

  async function loadItems(me){
    if (!me.id || me.loading) return;
    me.loading = true;
    let r;
    try { r = await api({ action: 'items', call_id: me.id }); } catch(_){ r = { ok: false }; }
    me.loading = false;
    const items = r.ok ? r.data.items || [] : [];
    if (call !== me || items.length <= me.items) return;
    me.items = items.length;
    const box = $('lvItems');
    box.innerHTML = items.slice().reverse().map(i => {
      let u;
      try { u = new URL(i.url); } catch(_){ return ''; }   // כרטיס פגום אחד לא מפיל את השאר
      if (u.protocol !== 'https:') return '';
      const crm = u.hostname.replace(/^www\./, '') === 'shuknadlan.co.il' && u.pathname === '/crm' && u.searchParams.has('goto');
      return '<a href="' + escapeHtml(i.url) + '"' + (crm ? ' data-crm' : ' target="_blank" rel="noopener"') + '><span>'
        + escapeHtml(i.title) + '</span><b>' + escapeHtml(i.label) + '</b></a>';
    }).join('');
    box.hidden = !box.innerHTML;
  }

  /* הדיווח לשרת סוגר את הספירה ומעביר את השיחה להיסטוריה של גבריאלה. ‏keepalive:
     גם כשהדף נסגר. */
  function report(me, reason){
    if (!me.id || me.reported || !me.headers) return;
    me.reported = true;
    fetch(SUPABASE_URL + '/functions/v1/gabriela-live-session', { method: 'POST', keepalive: true, headers: me.headers,
      body: JSON.stringify({ action: 'end', call_id: me.id, reason }) }).catch(() => {});
  }
  function finish(reason, me){
    me = me || call;
    if (!me || me.over) return;
    me.over = true;
    clearInterval(me.timer);
    if (me.conv) me.conv.endSession().catch(() => {});
    report(me, me.conv ? reason : 'connect_failed');
    if (call !== me) return;
    const secs = me.t0 ? Math.round((Date.now() - me.t0) / 1000) : 0;
    endView('השיחה הסתיימה', reason === 'limit' ? 'הגענו לסוף הזמן. אפשר להמשיך עם גבריאלה בוואטסאפ.'
      : secs ? 'משך השיחה ' + fmtClock(secs) + '. אפשר להמשיך עם גבריאלה גם בוואטסאפ.' : '', reason === 'limit' ? null : 'שיחה חדשה');
  }

  // יציאה מהחשבון בלי טעינה מחדש: בלי זה המיקרופון נשאר פתוח, וגבריאלה עונה על הלקוחות
  // של מי שיצא/ה למי שעומד/ת ליד המחשב. והמצב הוא של החשבון הקודם
  sb.auth.onAuthStateChange(event => {
    if (event !== 'SIGNED_OUT') return;
    finish('user');
    if ($('liveDialog') && $('liveDialog').open) $('liveDialog').close();
    gate = 'unknown';
    if ($('homeLive')) $('homeLive').hidden = true;
  });
  window.addEventListener('pagehide', () => { if (active()) finish('page_closed'); });
  window.addEventListener('beforeunload', e => { if (active() && call.conv) e.preventDefault(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-open-live]');
    if (b) open(b);
  });
  probe();
  // הקובץ נטען גם במסך הכניסה, לפני שיש סוכן/ת: אז renderHomeBoard קורא שוב
  window.liveProbe = probe;
})();
