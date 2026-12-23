/* ==========================================================================
   "דברו עם גבריאלה" - שיחה קולית חיה מה-CRM (docs/gabriela-live-crm-plan.md)
   --------------------------------------------------------------------------
   הדפדפן מדבר ישירות עם ElevenLabs (ה-SDK שלהם, נטען רק בלחיצה), והיא קוראת
   ל-gabriela-live-llm בשביל התשובה. gabriela-live-session פותחת וסוגרת, וסופרת.

   מה שנשבר בשקט:
   * **השיחה מתנהלת בתוך הבאנר ולא בחלון** (תומר, 23.12.2026). אותו אלמנט (#liveCard)
     יושב במקום הכפתור בדף הבית, וצף מעל הסרגל כשהמקום אינו על המסך. הוא אינו שכבת
     ניווט: closeNavLayers בכל מעבר מסך היה מנתק את השיחה. רק "סיום" (או ניתוק) מסיים.
   * **המקום בדף הבית שומר על הגובה כשהכרטיס צף** (dock). בלי זה הדף מתכווץ, המקום
     חוזר למסך, והכרטיס קופץ הלוך ושוב.
   * **מיקרופון שקט אינו שגיאה.** אנדרואיד נותן שקט מוחלט כשאפליקציה אחרת מקליטה,
     והשיחה נראית תקינה. ‏checkMic פותח אותו שוב, ואז אומר זאת.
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
    if (home) home.hidden = gate !== 'on' || !!call;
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

  /* ---------- הכרטיס ---------- */
  const STATE = {
    connecting: ['מתחברת...', ''],
    listening:  ['מקשיבה לך', ''],
    thinking:   ['רגע, בודקת', ''],
    speaking:   ['גבריאלה מדברת', 'אפשר לקטוע'],
  };
  const MIC = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'
    + '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/><path class="lv-slash" d="M4 4l16 16"/></svg>';

  function build(){
    if ($('liveCard')) return;
    const c = document.createElement('section');
    c.id = 'liveCard';
    c.className = 'lv-card';
    c.hidden = true;
    c.setAttribute('aria-label', 'שיחה עם גבריאלה');
    c.innerHTML = '<div class="lv-row">' + WAVE
      + '<div class="lv-text"><b id="lvState" tabindex="-1"></b><small><span id="lvTime"></span> <span id="lvSub"></span></small></div>'
      + '<button type="button" class="lv-mute" id="lvMute" data-lv="mute" aria-pressed="false" aria-label="השתקת המיקרופון">' + MIC + '</button>'
      + '<button type="button" class="lv-end" id="lvEnd" data-lv="end">סיום</button>'
      + '<button type="button" class="lv-close" id="lvClose" data-lv="close" aria-label="סגירה" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
      + '<div class="lv-acts" id="lvActs" hidden></div>'
      + '<details class="lv-box" id="lvBox" hidden><summary id="lvCount"></summary><div class="lv-items" id="lvItems"></div></details>'
      + '<p class="sr-only" role="status" id="lvLive"></p>';
    c.addEventListener('click', onClick);
    document.body.appendChild(c);
    const mark = document.createElement('span');
    mark.className = 'lv-mark';
    $('homeLiveSlot').appendChild(mark);
    new IntersectionObserver(es => { if (!c.hidden) dock(es[es.length - 1].isIntersecting && !SIDE_NAV_MQ.matches); },   // במחשב הכניסה בסרגל הצד: תמיד צף
      { rootMargin: '-70px 0px -84px 0px', threshold: .5 }).observe(mark);
  }
  function dock(home){
    const c = $('liveCard'), slot = $('homeLiveSlot');
    if (home === (c.parentNode === slot)) return;
    const focused = c.contains(document.activeElement) ? document.activeElement : null;
    slot.style.minHeight = home ? '' : slot.offsetHeight + 'px';
    (home ? slot : document.body).appendChild(c);
    if (!home) $('lvBox').open = SIDE_NAV_MQ.matches;   // צף מעל מסך אחר: רק המספר, בלי לכסות אותו
    float();
    if (focused) focused.focus({ preventScroll: true });
  }
  function float(){
    const c = $('liveCard');
    document.documentElement.classList.toggle('lv-float', !c.hidden && c.parentNode === document.body);
    document.documentElement.classList.toggle('lv-on', active());
  }
  function dismiss(){
    call = null;
    const c = $('liveCard');
    $('homeLive').hidden = gate !== 'on';
    if (!c || c.hidden) return;
    c.hidden = true;
    $('lvItems').innerHTML = '';   // שמות של לקוחות לא נשארים בדף אחרי יציאה
    $('homeLiveSlot').style.minHeight = '';
    float();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  const openInCrm = href => { const u = new URL(href); return openStoredActionPath(u.pathname + u.search); };
  const parse = href => { try { return new URL(href); } catch(_){ return null; } };
  const isCrm = u => !!u && u.hostname.replace(/^www\./, '') === 'shuknadlan.co.il' && u.pathname === '/crm' && u.searchParams.has('goto');
  function onClick(e){
    const link = e.target.closest('a[data-crm]');
    if (link){
      // קישור ל-CRM נפתח כאן: לשונית חדשה הייתה משתיקה את המיקרופון בנייד
      e.preventDefault();
      if (!openInCrm(link.href)) window.open(link.href, '_blank', 'noopener');
      return;
    }
    const act = e.target.closest('[data-lv]');
    if (!act) return;
    if (act.dataset.lv === 'end') finish('user');
    else if (act.dataset.lv === 'mute') toggleMute();
    else if (act.dataset.lv === 'again') start();
    else if (act.dataset.lv === 'close') dismiss();
    else if (act.dataset.lv === 'wa'){ dismiss(); openGabrielaChat(); }
  }
  function say(state, sub){
    $('lvState').textContent = state;
    $('lvSub').textContent = sub || '';
  }
  const announce = text => { $('lvLive').textContent = text; };
  function paintState(){
    const c = $('liveCard');
    c.dataset.state = call.state;
    if (call.muted) say('המיקרופון מושתק', '');
    else if (call.mic === 'silent' && call.state === 'listening') say('לא שומעת אותך', 'אם אפליקציה אחרת מקליטה או בשיחה, צריך לסגור אותה.');
    else say(...STATE[call.state]);
  }
  function setState(name){
    if (!active() || call.state === name) return;
    call.state = name;
    paintState();
  }
  function endView(title, sub, retry){
    $('liveCard').dataset.state = 'over';
    $('lvTime').textContent = '';
    $('lvMute').hidden = $('lvEnd').hidden = true;
    $('lvClose').hidden = false;
    say(title, sub);
    $('lvActs').innerHTML = [...(retry ? [['again', retry]] : []), ['wa', 'המשך בוואטסאפ']]
      .map(([key, label]) => '<button type="button" class="lv-btn" data-lv="' + key + '">' + label + '</button>').join('');
    $('lvActs').hidden = false;
    announce(title + '. ' + (sub || ''));
    float();
  }

  /* ---------- השיחה ---------- */
  function open(from){
    build();
    if (active()){ $('lvState').focus(); return; }
    opener = from || null;
    if ($('liveCard').hidden) dock(from === $('homeLive'));
    start();
    $('lvState').focus({ preventScroll: true });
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
    const me = call = { state: '', over: false, conv: null, id: null, t0: 0, limit: 0, muted: false, mic: '', timer: 0, items: '', loading: false, again: false, opened: '', headers: null };
    $('homeLive').hidden = true;
    $('liveCard').hidden = $('lvEnd').hidden = false;
    $('lvClose').hidden = $('lvMute').hidden = $('lvActs').hidden = $('lvBox').hidden = true;
    $('lvMute').setAttribute('aria-pressed', 'false');
    $('lvBox').open = true;
    $('lvItems').innerHTML = $('lvTime').textContent = '';
    $('lvTime').classList.remove('is-last');
    float();
    setState('connecting');
    announce('מתחברת');
    sdk().catch(() => {});   // יורד בזמן שמאשרים את המיקרופון

    // נשאר פתוח עד שה-SDK פותח את שלו: סגירה ופתיחה מיד אחריה עלולות לחזור שקטות באנדרואיד
    let mic;
    const freeMic = () => mic.getTracks().forEach(t => t.stop());
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch(_){ fail(me, 'mic_denied'); return; }
    if (me.over){ freeMic(); return; }

    let r, lib;
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (session) me.headers = edgeHeaders(session);
      lib = await sdk();
      if (me.over){ freeMic(); return; }
      r = await api({ action: 'start' });
    } catch(_){ r = { ok: false }; }
    if (r.ok) me.id = r.data.call_id;
    if (me.over){ freeMic(); report(me, 'connect_failed'); return; }
    if (!r.ok){ freeMic(); fail(me, r.data && r.data.error); return; }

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
          // התשובה מתחילה להישמע לפני שהכרטיסים נשמרו, ובלי בדיקה נוספת הם חיכו לסוף הדיבור
          if (mode === 'speaking'){ clearTimeout(me.recheck); me.recheck = setTimeout(() => { if (call === me && !me.over) loadItems(me); }, 1200); }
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
    } finally { freeMic(); }
    me.t0 = Date.now();
    $('lvMute').hidden = false;
    if (me.state === 'connecting') setState('listening');
    announce('השיחה התחילה');
    me.timer = setInterval(() => tick(me), 1000);
    tick(me);
    draw(me);
  }

  const FAIL = {
    mic_denied: ['אין גישה למיקרופון', 'צריך לאשר את המיקרופון בהגדרות האתר בדפדפן, ואז לנסות שוב.', 'ניסיון חוזר'],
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
    $('lvTime').textContent = text;
    $('lvTime').classList.toggle('is-last', left <= 60);
    if (left === 60) announce('נשארה דקה לשיחה');
    checkMic(me, me.limit - left);
  }

  /* שום קול מתחילת השיחה: פעם אחת פותחים את המיקרופון מחדש, ואם עדיין שקט - אומרים. מי
     שפשוט שותק/ת בחדר שקט רואה את ההודעה עד המילה הראשונה. */
  function checkMic(me, secs){
    if (me.mic === 'ok' || me.muted) return;
    if (!me.mic && secs >= 6){
      me.mic = 'retry';
      me.conv.changeInputDevice({ format: 'pcm', sampleRate: 16000 }).catch(err => console.warn('live mic', err));
    } else if (me.mic === 'retry' && secs >= 12){
      me.mic = 'silent';
      paintState();
      if (me.state === 'listening') announce($('lvState').textContent + '. ' + $('lvSub').textContent);
    }
  }

  function draw(me){
    const bars = [...document.querySelectorAll('#liveCard .lv-wave i')];
    const still = navReduceMotion();
    const shape = [.55, 1, .7, .95, .5];
    const step = () => {
      if (me.over || call !== me){ bars.forEach(b => { b.style.transform = ''; }); return; }
      const heard = me.muted || (me.mic === 'ok' && me.state !== 'listening') ? 0 : me.conv.getInputVolume();
      if (heard > .01 && me.mic !== 'ok'){ me.mic = 'ok'; paintState(); }
      if (!still && me.state !== 'thinking'){
        const v = me.state === 'speaking' ? me.conv.getOutputVolume() : heard;
        bars.forEach((b, i) => { b.style.transform = 'scaleY(' + (0.25 + Math.min(1, v * 2.2) * shape[i % 5] * 0.75).toFixed(2) + ')'; });
      } else bars.forEach(b => { b.style.transform = ''; });
      requestAnimationFrame(step);
    };
    step();
  }

  function toggleMute(){
    if (!active() || !call.conv) return;
    call.muted = !call.muted;
    call.conv.setMicMuted(call.muted);
    $('lvMute').setAttribute('aria-pressed', String(call.muted));
    paintState();
  }

  async function loadItems(me){
    if (!me.id) return;
    if (me.loading){ me.again = true; return; }   // תשובה קצרה מסתיימת לפני שהטעינה הקודמת חזרה
    me.loading = true;
    let r;
    try { r = await api({ action: 'items', call_id: me.id }); } catch(_){ r = { ok: false }; }
    me.loading = false;
    if (call !== me) return;
    if (me.again){ me.again = false; loadItems(me); }
    const items = r.ok ? r.data.items || [] : [];
    // "תפתחי לי את הנכס": הכרטיס שזמן הפתיחה שלו חדש. רק ל-CRM, ורק בזמן השיחה
    const go = items.reduce((a, i) => i.open_at > (a ? a.open_at : me.opened) ? i : a, null);
    if (go){
      me.opened = go.open_at;
      if (!me.over && isCrm(parse(go.url))) openInCrm(go.url);
    }
    const key = items.map(i => i.id + i.created_at).join();
    if (!items.length || key === me.items) return;
    me.items = key;
    const box = $('lvItems');
    box.innerHTML = items.map(i => {
      const u = parse(i.url);
      if (!u || u.protocol !== 'https:') return '';   // כרטיס פגום אחד לא מפיל את השאר
      const [name, ...more] = i.title.split(' · ');   // השם בשורה אחת, הפרטים מתחתיו
      return '<a href="' + escapeHtml(i.url) + '"' + (isCrm(u) ? ' data-crm' : ' target="_blank" rel="noopener"') + '><span>'
        + '<strong>' + escapeHtml(name) + '</strong>'
        + (more.length ? '<small>' + more.map(t => '<i' + (t === 'באיחור' ? ' class="is-late"' : '') + '>' + escapeHtml(t) + '</i>').join(' ') + '</small>' : '')
        + '</span><b>' + escapeHtml(i.label) + '</b></a>';
    }).join('');
    box.scrollTop = 0;
    $('lvBox').hidden = !box.innerHTML;
    $('lvCount').textContent = 'על המסך: ' + box.children.length;
  }

  /* הדיווח לשרת סוגר את הספירה ומעביר את השיחה להיסטוריה של גבריאלה. ‏keepalive:
     גם כשהדף נסגר. */
  function report(me, reason){
    if (!me.id || !me.headers) return;
    fetch(SUPABASE_URL + '/functions/v1/gabriela-live-session', { method: 'POST', keepalive: true, headers: me.headers,
      body: JSON.stringify({ action: 'end', call_id: me.id, reason, mic: me.mic }) }).catch(() => {});
  }
  function finish(reason, me){
    me = me || call;
    if (!me || me.over) return;
    me.over = true;
    clearInterval(me.timer);
    if (me.conv) me.conv.endSession().catch(() => {});
    report(me, me.conv ? reason : 'connect_failed');
    if (call !== me) return;
    const time = me.t0 ? fmtClock(Math.round((Date.now() - me.t0) / 1000)) : '';
    // בלי תוצאות על המסך אין מה להשאיר: הבאנר חוזר להיות כפתור
    if (reason === 'user' && !me.items){ dismiss(); if (time) showToast('השיחה הסתיימה (' + time + ')'); return; }
    endView('השיחה הסתיימה', reason === 'limit' ? 'הגענו לסוף הזמן. אפשר להמשיך עם גבריאלה בוואטסאפ.' : time && 'משך השיחה ' + time, reason === 'limit' ? null : 'שיחה חדשה');
  }

  // יציאה מהחשבון בלי טעינה מחדש: בלי זה המיקרופון נשאר פתוח, וגבריאלה עונה על הלקוחות
  // של מי שיצא/ה למי שעומד/ת ליד המחשב. והמצב הוא של החשבון הקודם
  sb.auth.onAuthStateChange(event => {
    if (event !== 'SIGNED_OUT') return;
    finish('user');
    gate = 'unknown';
    dismiss();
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
