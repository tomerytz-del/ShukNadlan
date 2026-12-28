/* ==========================================================================
   "דברו עם גבריאלה" - שיחה קולית חיה מה-CRM (docs/gabriela-live-crm-plan.md)
   --------------------------------------------------------------------------
   הדפדפן מדבר ישירות עם ElevenLabs (ה-SDK שלהם, נטען רק בלחיצה), והיא קוראת
   ל-gabriela-live-llm בשביל התשובה. gabriela-live-session פותחת וסוגרת, וסופרת.

   מה שנשבר בשקט:
   * **בטלפון השיחה נפתחת במסך מלא** (תומר, 27.12.2026), וממוזערת לבאנר שלה: בכפתור, ב"חזור", ולבד כשנפתח
     מסך ב-CRM (openInCrm). זה אותו אלמנט (#liveCard, ‏html.lv-full): ממוזער הוא יושב במקום הכפתור בדף הבית, או צף
     מעל הסרגל כשהמקום אינו על המסך. הוא אינו שכבת ניווט: closeNavLayers בכל מעבר מסך היה מנתק את השיחה.
     רק "סיום" (או ניתוק) מסיים. במחשב הוא תמיד צף בפינה.
   * **המקום בדף הבית שומר על הגובה כשהכרטיס צף** (dock). בלי זה הדף מתכווץ, המקום
     חוזר למסך, והכרטיס קופץ הלוך ושוב.
   * **מיקרופון שקט אינו שגיאה, ולכן פותחים אותו פעם אחת.** ה-SDK פותח שניים במקביל עם
     הגדרות שונות, ואצלנו היה שלישי. באנדרואיד 8 שיחות מ-14 יצאו שקטות (23.12.2026).
     ‏lendMic נותן ל-SDK עותקים של המיקרופון שלנו, ו-wakeMic מוודא שמגיע ממנו קול לפני
     שמתחברים. פתיחה חוזרת: קודם סוגרים הכול, ורק אז פותחים.
   * **את הקול שולחים אנחנו ולא ה-SDK** (uplink). בארבע שיחות מאנדרואיד (24.12.2026) המד שלנו שמע
     דיבור חזק, וה-SDK שמע אפס גם כשקיבל את הקול מהמד. הוא נשאר גיבוי: שולח רק כשאנחנו לא.
   * **המיקרופון יכול להילקח באמצע** (שיחת טלפון, אפליקציה אחרת), ולא תמיד באירוע. watchMic בודק כל שנייה,
     הבאנר אומר "בהשהיה", והוא נפתח שוב לבד. ElevenLabs מנתקת אחרי 30 שניות של שקט: אז "להמשיך את השיחה".
   * **"+" שואל קודם מה מעלים** (pick): הסכם בלעדיות עולה לדלי הפרטי, ותמונות לציבורי. בבחירת הקבצים הדף
     מוסתר והשיחה יכולה להתנתק: מה שעלה נרשם בכל זאת, והשיחה שממשיכה לוקחת אותו.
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
  let full = false;       // מסך מלא (בטלפון)
  let homeSeen = false;   // המקום של הבאנר בדף הבית על המסך

  const api = payload => edgeCall(SUPABASE_URL + '/functions/v1/gabriela-live-session', payload);
  const $ = id => document.getElementById(id);
  const active = () => !!call && !call.over;
  // רטט קצר כשהיא עולה לקו ובסיום. רק באנדרואיד: הדפדפן באייפון לא מאפשר
  const buzz = pattern => { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch(_){} };
  /* ה-SDK מחכה באנדרואיד 3 שניות לפני החיבור, עד שהטלפון עובר למצב שיחה. המעבר מתחיל כשהמיקרופון נפתח, ואצלנו
     זה קורה הרבה לפניו: סופרים מהפתיחה. קצר מדי = תחילת הברכה נחתכת, ובאוזניות המעבר איטי יותר */
  const androidAudioMs = me => ['bluetooth', 'headset'].includes(micKind(me)) ? 3000 : 1500;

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
    connecting: ['מתחברת לגבריאלה', 'עוד רגע מתחילים'],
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
    c.innerHTML = '<button type="button" class="lv-close lv-min" id="lvMin" data-lv="min" aria-label="מזעור השיחה"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>'
      + '<div class="lv-row"><button type="button" class="lv-max" id="lvMax" data-lv="max" aria-label="השיחה במסך מלא">' + WAVE + '</button>'
      + '<div class="lv-text"><b id="lvState" tabindex="-1"></b><small><span id="lvTime"></span> <span id="lvSub"></span></small></div>'
      + '<button type="button" class="lv-mute lv-plus" id="lvPlus" data-lv="add" aria-expanded="false" aria-controls="lvAdd" aria-label="צירוף תמונות, הסכם או קובץ"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span class="lv-lbl">צירוף</span></button>'
      + '<button type="button" class="lv-mute" id="lvMute" data-lv="mute" aria-pressed="false" aria-label="השתקה של המיקרופון">' + MIC + '<span class="lv-lbl">השתקה</span></button>'
      + '<button type="button" class="lv-end" id="lvEnd" data-lv="end">סיום</button>'
      + '<button type="button" class="lv-close" id="lvClose" data-lv="close" aria-label="סגירה" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
      + '<p class="lv-note" id="lvNote" hidden></p>'
      + '<p class="lv-hint">אפשר לבקש למשל: "תוסיפי לקוח", "תמצאי לו דירות" או "תקבעי פגישה למחר"</p>'
      + '<div class="lv-acts" id="lvAdd" hidden><button type="button" class="lv-btn" data-lv="images">תמונות לנכס</button><button type="button" class="lv-btn" data-lv="doc">הסכם בלעדיות</button><button type="button" class="lv-btn" data-lv="file">קובץ</button>'
      + '<small>קובץ: אקסל של נכסים, לידים או לקוחות, אנשי קשר, או דף מידע תכנוני</small></div>'
      + '<div class="lv-acts lv-parcels" id="lvParcels" hidden></div>'
      + '<div class="lv-acts" id="lvActs" hidden></div>'
      + '<details class="lv-box" id="lvBox" hidden><summary id="lvCount"></summary><div class="lv-items" id="lvItems"></div></details>'
      + '<p class="sr-only" role="status" id="lvLive"></p>';
    c.addEventListener('click', onClick);
    document.body.appendChild(c);
    const mark = document.createElement('span');
    mark.className = 'lv-mark';
    $('homeLiveSlot').appendChild(mark);
    new IntersectionObserver(es => { homeSeen = es[es.length - 1].isIntersecting; redock(); },
      { rootMargin: '-70px 0px -84px 0px', threshold: .5 }).observe(mark);
  }
  // במחשב הכניסה בסרגל הצד: תמיד צף
  const redock = () => { if (!full && !$('liveCard').hidden) dock(homeSeen && !SIDE_NAV_MQ.matches); };
  /* מסך מלא, או חזרה לבאנר. מה שמתחת הוא inert כדי שהמקלדת וקורא המסך לא יגיעו לשם. ‏"חזור" בטלפון ממזער:
     בלי הרשומה בהיסטוריה הוא היה יוצא מה-CRM ומנתק. היא נשארת אחרי מזעור: back() היה סוגר גם טופס פתוח */
  function expand(on){
    if (on === full || (on && SIDE_NAV_MQ.matches)) return;
    if (on) dock(false);
    full = on;
    document.documentElement.classList.toggle('lv-full', on);
    ['dashboard', 'bottomNav'].forEach(id => { if ($(id)) $(id).inert = on; });
    if (on){
      $('lvBox').open = true;
      try { if (!(history.state && history.state.liveFull)) history.pushState({ liveFull: true }, ''); } catch(_){}
    } else {
      redock();
      if ($('liveCard').parentNode === document.body) $('lvBox').open = SIDE_NAV_MQ.matches;   // צף מעל המסך שנפתח: בלי הרשימה
    }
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
  function clearItems(){
    $('lvItems').innerHTML = '';
    $('lvBox').hidden = $('lvBox').open = true;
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
    expand(false);
    clearItems();   // שמות של לקוחות לא נשארים בדף אחרי יציאה
    $('homeLiveSlot').style.minHeight = '';
    float();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  // נפתח מסך ב-CRM: השיחה ממוזערת כדי שיראו אותו. קודם מזעור, אחרת הפוקוס של המסך החדש נופל על inert
  const openInCrm = href => {
    const u = new URL(href), was = full;
    expand(false);
    const ok = openStoredActionPath(u.pathname + u.search);
    if (!ok) expand(was);
    return ok;
  };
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
    if (!act){ if (!full && e.target.closest('.lv-text')) expand(true); return; }
    if (act.dataset.lv === 'min' || act.dataset.lv === 'max'){ expand(!full); $(full ? 'lvMin' : 'lvMax').focus({ preventScroll: true }); }
    else if (act.dataset.lv === 'end') finish('user');
    else if (act.dataset.lv === 'mute') toggleMute();
    else if (act.dataset.lv === 'add') openAdd($('lvAdd').hidden);
    else if (ATTACH[act.dataset.lv]) pick(act.dataset.lv);
    else if (act.dataset.lv === 'parcel') pickedParcel(Number(act.dataset.parcel));
    else if (act.dataset.lv === 'again') start(call.resumeId);
    else if (act.dataset.lv === 'close') dismiss();
    else if (act.dataset.lv === 'wa'){ const text = call && call.asr ? 'היי גבריאלה, נמשיך מהשיחה הקולית שלנו' : ''; dismiss(); openGabrielaChat(text); }
  }
  function say(state, sub){
    $('lvState').textContent = state;
    const long = active() && (sub || '').length > 20;   // ליד ארבעה כפתורים אין לו מקום: שורה משלו
    $('lvSub').textContent = long ? '' : sub || '';
    $('lvNote').textContent = long ? sub : '';
    $('lvNote').hidden = !long;
  }
  const announce = text => { $('lvLive').textContent = text; };
  function paintState(){
    const c = $('liveCard');
    c.dataset.state = call.paused ? 'paused' : call.state;
    if (call.paused) say('השיחה בהשהיה', 'המיקרופון תפוס או מושתק. ממשיכים כשהוא חוזר.');
    else if (call.busy) say(call.busy, '');
    else if (call.muted) say('המיקרופון מושתק', '');
    else if (call.mic === 'silent' && call.state === 'listening') say('לא שומעת אותך', 'לא נקלט קול מהמיקרופון. כדאי לסיים ולהתחיל שוב.');
    else say(...STATE[call.state]);
  }
  function setState(name){
    if (!active() || call.state === name) return;
    call.state = name;
    call.stateAt = Date.now();
    paintState();
  }
  function endView(title, sub, retry){
    $('liveCard').dataset.state = 'over';
    $('lvTime').textContent = '';
    $('lvMute').hidden = $('lvEnd').hidden = $('lvPlus').hidden = true;
    openAdd(false);
    $('lvClose').hidden = false;
    say(title, sub);
    $('lvActs').innerHTML = [...(retry ? [['again', retry]] : []), ['wa', 'להמשיך בוואטסאפ']]
      .map(([key, label]) => '<button type="button" class="lv-btn" data-lv="' + key + '">' + label + '</button>').join('');
    $('lvActs').hidden = false;
    announce(title + '. ' + (sub || ''));
    float();
  }

  /* ---------- השיחה ---------- */
  function open(from){
    build();
    if (active()){ expand(true); $('lvState').focus(); return; }
    opener = from || null;
    if ($('liveCard').hidden) dock(from === $('homeLive'));
    start();
    expand(true);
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

  // הטקסט זהה ל-RESUME_TEXT בשרת (speech.ts), והבדיקה משווה ביניהם
  const RESUME_TEXT = 'ממשיכים מאיפה שהפסקנו';
  async function start(resume){
    const me = call = { resumeId: resume, busy: '', picking: null, files: '', ended: '', typed: new Set(), state: '', stateAt: 0, asks: false, paused: false, taken: false, hides: 0, quietFor: 0, gated: false, gaps: 0, triedAt: 0, over: false, conv: null, id: null, t0: 0, limit: 0, muted: false, mic: '', heard: [], asr: 0, sentAt: 0, sdkAt: 0, tracks: [], stream: null, reopening: null, reported: false, meter: null, healing: false, saved: new Set(), heals: 0, healAt: 6, vol: 0, micAt: 0, timer: 0, items: '', loading: false, again: false, said: 0, hushed: false, probing: false, held: false, opened: '', headers: null };
    $('homeLive').hidden = true;
    $('liveCard').hidden = $('lvEnd').hidden = false;
    $('lvClose').hidden = $('lvMute').hidden = $('lvPlus').hidden = $('lvActs').hidden = true;
    openAdd(false);
    $('lvMute').setAttribute('aria-pressed', 'false');
    $('lvTime').textContent = '';
    if (!resume) clearItems();   // בהמשך של שיחה הכרטיסים נשארים
    $('lvTime').classList.remove('is-last');
    float();
    setState('connecting');
    announce('מתחברת');
    sdk().catch(() => {});   // יורד בזמן שמאשרים את המיקרופון
    meter(me);   // בתוך הלחיצה, אחרת הדפדפן משאיר אותו מושהה

    try { lendMic(); await openMic(me, SPEECH); }
    catch(_){ fail(me, 'mic_denied'); return; }
    if (me.over) return;

    let lib;
    const connect = async () => {
      try {
        const { data: { session } } = await sb.auth.getSession();
        if (session) me.headers = edgeHeaders(session);
        lib = await sdk();
        if (me.over) return { ok: false };
        const r = await api({ action: 'start', ...(resume ? { resume } : {}) });
        if (r.ok) me.id = r.data.call_id;
        return r;
      } catch(_){ return { ok: false }; }
    };
    const waking = wakeMic(me).catch(err => { console.warn('live mic', err); return false; });
    const r = await connect();
    if (!me.over && !r.ok){ fail(me, r.data && r.data.error); return; }   // בלי לחכות לבדיקת המיקרופון
    const awake = await waking;
    if (me.over){ report(me, 'connect_failed'); return; }
    if (!awake){ me.mic = 'dead'; report(me, 'connect_failed'); fail(me, me.held ? 'mic_busy' : 'mic_dead'); return; }

    me.limit = r.data.limit_seconds;
    const resumed = r.data.resumed === true;
    if (resume && !resumed) clearItems();   // עבר יותר מדי זמן: שיחה חדשה
    try {
      const conv = await lib.Conversation.startSession({
        signedUrl: r.data.signed_url,
        connectionType: 'websocket',
        connectionDelay: { default: 0, android: Math.max(0, me.micAt + androidAudioMs(me) - Date.now()) },
        dynamicVariables: { secret__call_token: r.data.call_token, agent_name: r.data.first_name || '' },
        workletPaths: { rawAudioProcessor: WORKLETS + 'rawAudioProcessor.js', audioConcatProcessor: WORKLETS + 'audioConcatProcessor.js' },
        onModeChange: ({ mode }) => {
          if (call !== me || me.over) return;
          // "מתחברת" עד שהברכה נשמעת, ולא "מקשיבה" שמתחלף מיד
          if (mode === 'speaking' || me.state !== 'connecting') setState(mode === 'speaking' ? 'speaking' : 'listening');
          loadItems(me);   // גם בסוף הדיבור: הכרטיס נכתב אחרי שהתשובה הסתיימה
          // התשובה מתחילה להישמע לפני שהכרטיסים נשמרו, ובלי בדיקה נוספת הם חיכו לסוף הדיבור
          if (mode === 'speaking'){ clearTimeout(me.recheck); me.recheck = setTimeout(() => { if (call === me && !me.over) loadItems(me); }, 1200); }
        },
        onMessage: ({ role, source, message }) => {
          if (call !== me || me.over) return;
          if ((role || source) === 'user'){ if (message !== RESUME_TEXT && !me.typed.has(message)) me.asr++; setState('thinking'); return; }
          me.asks = /\?/.test(message || '');
          me.stateAt = Date.now();
          if (++me.said === 2) unhush(me);   // הראשונה היא ברכת הפתיחה
        },
        onDisconnect: () => { if (!me.over) finish('disconnected', me); },
        onError: msg => console.warn('live call', msg),
      });
      if (me.over){ conv.endSession(); return; }
      me.conv = conv;
      uplink(me);
      if (resumed){
        // במקום "היי, מה לבדוק?" היא אומרת איפה עצרנו. הברכה מושתקת עד התשובה הזו
        me.hushed = true;
        volume(me);
        conv.sendUserMessage(RESUME_TEXT);
        loadItems(me);
        setTimeout(() => unhush(me), 8000);
      }
    } catch(err){
      console.warn('live call failed', err);
      if (!me.over){ report(me, 'connect_failed'); fail(me, 'live_connect_failed'); }
      return;
    }
    me.t0 = Date.now();
    if (me.meter) me.meter.peak = me.meter.loud = 0;   // מה שנאמר בזמן החיבור לא נשלח
    $('lvMute').hidden = $('lvPlus').hidden = false;
    setTimeout(() => { if (call === me && me.state === 'connecting') setState('listening'); }, 2500);
    buzz(40);
    setTimeout(() => { if (me.meter) me.meter.peak = me.meter.loud = 0; }, 300);   // הרטט נקלט במיקרופון, ו-checkMic היה חושב שהוא שומע
    announce('השיחה התחילה');
    me.timer = setInterval(() => tick(me), 1000);
    tick(me);
    draw(me);
  }

  /* בזמן שיחת טלפון שמכסה את הדף, ובברכה של שיחה שממשיכה, לא שומעים אותה. מיקרופון שהושתק באוזניות
     נראה אותו דבר, ולכן כשהדף גלוי היא ממשיכה להישמע */
  const volume = me => { try { me.conv.setVolume({ volume: me.hushed || (me.paused && document.hidden) ? 0 : 1 }); } catch(_){} };
  function unhush(me){
    if (!me.hushed || me.over) return;
    me.hushed = false;
    volume(me);
  }

  /* ---------- המיקרופון ---------- */
  const SPEECH = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 } };
  const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  const wait = ms => new Promise(done => setTimeout(done, ms));
  async function openMic(me, audio){
    const s = await realMic({ audio });
    me.stream = s;
    me.micAt = Date.now();
    me.tracks.push(...s.getTracks());
    listen(me);
    if (me.over) freeMic(me);   // סיימו בזמן שהוא נפתח
  }
  function freeMic(me){
    me.tracks.forEach(t => t.stop());   // גם העותקים של ה-SDK: כל עוד אחד מהם פתוח, המכשיר לא נסגר
    me.tracks = [];
    me.stream = null;
    if (me.meter && me.meter.src){ me.meter.src.disconnect(); me.meter.src = null; }   // הפתיחה הבאה יכולה להיכשל
    if (me.over) closeMeter(me);
  }
  function reopenMic(me, audio){
    const p = me.reopening = (async () => {
      freeMic(me);
      await wait(300);
      if (!me.over) await openMic(me, audio);
      if (!me.taken) me.quietFor = 0;   // האפסים היו שלנו. ב-watchMic אפס הוא "חזר"
    })().finally(() => { if (me.reopening === p) me.reopening = null; });
    return p;
  }
  /* בקשה של ה-SDK למיקרופון (voiceIsolation, או audio: true בזמן החיבור) מקבלת עותק של שלנו.
     פעם אחת ולתמיד, ולא מסביב לכל קריאה: ה-SDK פותח אותו מעצמו גם כשהרשאה משתנה באמצע. */
  let realMic = null;
  function lendMic(){
    if (realMic) return;
    const md = navigator.mediaDevices;
    realMic = md.getUserMedia.bind(md);
    md.getUserMedia = async want => {
      const a = want && want.audio;
      const me = call;
      // הקלטה למנטור מבקשת גם היא audio: true, ואסור שתיפסק עם השיחה
      if (!active() || !(me.stream || me.reopening) || !(a && (a.voiceIsolation || (a === true && !me.conv)))) return realMic(want);
      // ההרשאה בוטלה ואושרה באמצע: העותק של מיקרופון שנסגר סגור גם הוא
      // שתי בקשות יחד מחכות לאותה פתיחה
      const track = me.stream && me.stream.getAudioTracks()[0];
      if (!track || track.readyState !== 'live') await (me.reopening || reopenMic(me, SPEECH));
      if (!me.stream) throw new DOMException('closed', 'AbortError');
      const copy = me.stream.clone();
      me.tracks.push(...copy.getTracks());
      return copy;
    };
  }
  /* מד אחד לכל השיחה, על המיקרופון שלנו ולא על מה שה-SDK שומע. ‏peak: השיא מאז המדידה הקודמת.
     ‏loud: מילישניות של דיבור רצוף. ‏level: עכשיו, לגלים. ‏node: הקול שיוצא לגבריאלה (uplink). */
  function meter(me){
    try {
      const ctx = new window.AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize);
      const m = me.meter = { ctx, an, src: null, peak: 0, loud: 0, quiet: 0, level: 0, node: null, timer: 0 };
      ctx.resume().catch(() => {});
      m.timer = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        const p = buf.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
        m.peak = Math.max(m.peak, p);
        m.level = p;
        if (p > 1e-5 && me.quietFor >= 500 && me.quietFor < 5000 && me.t0 && !me.taken && !me.healing && !me.reopening && ++me.gaps > 1) gated(me);   // אחת יכולה להיות צלצול שנדחה
        me.quietFor = p > 1e-5 ? 0 : me.quietFor + (me.state === 'speaking' ? 0 : 50);   // פתיחה מחדש כשהיא מדברת הייתה קוטעת אותה
        if (p > .02 && !me.muted && me.state !== 'speaking'){ m.loud += 50; m.quiet = 0; }
        else if ((m.quiet += 50) > 150) m.loud = 0;   // הפסקה בין הברות אינה שקט; נקישות נפרדות אינן דיבור
      }, 50);
      m.ready = Promise.resolve().then(() => ctx.audioWorklet.addModule('/assets/live-mic-worklet.js')).catch(err => console.warn('live worklet', err));
      ctx.onstatechange = () => { if (!me.over && ctx.state !== 'running') ctx.resume().catch(() => {}); };   // שיחת טלפון שנכנסה עצרה אותו
    } catch(_){ closeMeter(me); }   // תקלה במד אינה מיקרופון מת
  }
  function listen(me){
    const m = me.meter;
    if (!m || me.over) return;
    try {
      m.src = m.ctx.createMediaStreamSource(me.stream);
      m.src.connect(m.an);
      m.peak = m.loud = 0;
    } catch(_){ closeMeter(me); }   // Firefox זורק על קצב דגימה שונה. השיחה עצמה תקינה
  }
  const flowing = me => Date.now() - me.sentAt < 400;   // הקול שלנו יוצא עכשיו (מנה כל 25ms)
  /* הקול מהמד ישר ל-ElevenLabs, בחיבור של ה-SDK. מה שהוא עצמו שולח נחסם כל עוד שלנו זורם: שני
     מקורות יחד הם דיבור מקוטע. נעצר אצלנו (או שהדפדפן לא תומך)? אחרי 400ms הוא ממשיך לבד. */
  async function uplink(me){
    const m = me.meter, link = me.conv.connection, format = link && link.inputFormat;
    if (!m || !format || format.format !== 'pcm') return;
    try {
      await m.ready;
      if (me.over || me.meter !== m) return;
      const node = m.node = new AudioWorkletNode(m.ctx, 'live-mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit', processorOptions: { rate: format.sampleRate } });
      const send = link.sendMessage.bind(link);
      link.sendMessage = msg => { if (msg.user_audio_chunk){ if (flowing(me)) return; me.sdkAt = Date.now(); } send(msg); };
      node.port.onmessage = ({ data }) => {
        if (me.over) return;
        me.sentAt = Date.now();
        if (me.muted || me.probing) data.fill(0);
        try { send({ user_audio_chunk: btoa(String.fromCharCode(...new Uint8Array(data.buffer))) }); } catch(_){}   // נותק: onDisconnect מטפל
      };
      m.an.connect(node);   // על ה-analyser ולא על המקור: פתיחה חוזרת מחליפה את המקור
    } catch(err){ console.warn('live uplink', err); }
  }
  function closeMeter(me){
    const m = me.meter;
    if (!m) return;
    me.meter = null;
    clearInterval(m.timer);
    m.ctx.close().catch(() => {});
  }
  const note = (me, text) => { if (me.heard.length < 14) me.heard.push(text); };   // השרת חותך את השורה, והסוף שלה חשוב
  /* רושם את השיא בדציבלים: דיבור הוא בערך 30- ומעלה, רחש של מכשיר 60- ומטה. */
  function noteLevel(me, name){
    const m = me.meter;
    note(me, name + '=' + (!m || m.ctx.state !== 'running' ? 'unknown' : m.peak ? Math.round(20 * Math.log10(m.peak)) : 'zero'));
    if (m) m.peak = m.loud = 0;
  }
  /* מיקרופון חי אינו נותן אפסים מוחלטים, גם בחדר שקט. ‏null: הדפדפן לא נתן לבדוק. */
  async function micAlive(me, ms){
    const m = me.meter;
    if (!m) return null;
    m.peak = 0;
    for (const end = Date.now() + ms; Date.now() < end && !me.over; await wait(40)) if (m.peak > 1e-5) return true;
    return m.ctx.state === 'running' ? false : null;
  }
  async function noteMic(me, name, ms){
    const live = await micAlive(me, ms);
    noteLevel(me, name);
    return live;
  }
  /* האם יש קול לפני שמתחברים (ולפני שמשלמים). הפתיחה השנייה בלי עיבוד: סינון רעשים יכול
     לאפס חדר שקט, ומיקרופון גולמי שנותן אפסים הוא מת. */
  async function wakeMic(me, again){
    if (await noteMic(me, 'open', 1200) !== false) return true;
    if (me.over) return false;
    if (!again && micGone(me) === 'muted'){   // באמצע שיחה watchMic ממתין לו
      if (!await unmuted(me)) return false;
      if (await noteMic(me, 'late', 1200) !== false) return true;   // עדיין אפס? אולי רק סינון הרעשים בחדר שקט: הבדיקה הגולמית
      if (me.over) return false;
    }
    if (!again) say('בודקת את המיקרופון', '');
    me.probing = true;   // בלי ביטול הד: באמצע שיחה היא הייתה שומעת את עצמה
    let raw;
    try {
      await reopenMic(me, RAW);
      raw = await noteMic(me, 'raw', 1200);
      await reopenMic(me, SPEECH);
    } finally { me.probing = false; }
    if (again && raw) gated(me);   // הגולמי שומע והמסונן אפס: זה הסינון
    const last = noteMic(me, 'again', 1200);
    return raw !== false || await last !== false;   // הגולמי חי: לא מחכים לבדיקה השלישית
  }
  /* באייפון מערכת ההפעלה יכולה להשתיק מיקרופון שזה עתה נפתח (muted), והוא חוזר אחרי כמה שניות: 28.12.2026,
     ניסיון שנכשל ואחד שהצליח 38 שניות אחריו. ממתינים לו ופותחים שוב עד פעמיים. פתיחה שנדחתה היא "תפוס" ולא סוף הניסיון. */
  async function unmuted(me){
    say('המיקרופון מתעורר', 'עוד כמה שניות, לא צריך ללחוץ שוב');
    const held = () => ['muted', 'ended'].includes(micGone(me));
    for (let tries = 0; !me.over; tries++){
      for (const end = Date.now() + 2000; Date.now() < end && !me.over && held();) await wait(100);
      if (me.over) return false;
      if (!held()){ if (me.meter) me.meter.ctx.resume().catch(() => {}); return true; }
      if (tries === 2) break;
      await reopenMic(me, SPEECH).catch(err => console.warn('live mic', err));
    }
    me.held = true;
    return false;
  }
  /* סינון הרעשים של הטלפון נותן אפסים מוחלטים בכל שתיקה (26.12.2026: שלוש פעמים בשיחה אחת). מיקרופון
     כזה חוזר לבד, והפתיחה מחדש היא שהשאירה אותה 4 שניות בלי לשמוע. מזוהה אחרי שתי שתיקות קצרות שנגמרו מעצמן. */
  function gated(me){
    if (me.gated) return;
    me.gated = true;
    note(me, 'gated=1');
  }
  /* למה המיקרופון לא מעביר קול עכשיו. ‏zero: אפסים מוחלטים, כמו שאנדרואיד נותן לדפדפן בזמן שיחת טלפון. */
  function micGone(me){
    const t = me.stream && me.stream.getAudioTracks()[0], m = me.meter;
    return !t || t.readyState === 'ended' ? 'ended' : t.muted ? 'muted' : m && m.ctx.state !== 'running' ? 'ctx' : me.quietFor >= (me.gated && !document.hidden ? 20000 : 5000) ? 'zero' : '';
  }
  function pause(me, on){
    if (me.paused === on || me.over) return;
    me.paused = on;
    volume(me);
    paintState();
    announce(on ? 'השיחה בהשהיה' : 'השיחה ממשיכה');
  }
  /* רץ מ-tick. רק אחרי שהמיקרופון כבר עבד: לפני זה checkMic מטפל. */
  async function watchMic(me){
    if (me.taken || me.healing || me.mic !== 'ok') return;
    const why = micGone(me);
    if (!why) return;
    me.taken = true;
    note(me, 'lost=' + why);
    const from = Date.now();
    let reopened = false;
    while (!me.over){
      if (why === 'zero' ? me.quietFor === 0 : !micGone(me)) break;   // חזר לבד
      // אפסים יכולים להיות גם חדר שקט עם סינון רעשים: "בהשהיה" רק אם גם פתיחה מחדש לא עזרה. כשהדף מוסתר
      // אי אפשר לפתוח, וזו כנראה שיחת טלפון שמכסה אותו
      if (why !== 'zero' || document.hidden) pause(me, true);
      if (!document.hidden && Date.now() - me.triedAt > 4000){   // ברקע הפתיחה נכשלת
        reopened = true;
        if (me.meter) me.meter.ctx.resume().catch(() => {});
        const ok = await (me.meter && me.stream ? wakeMic(me, true) : reopenMic(me, SPEECH).then(() => true)).catch(() => false);
        me.triedAt = Date.now();
        if (ok && !['ended', 'muted', 'ctx'].includes(micGone(me))) break;
        pause(me, true);
      }
      await wait(500);
    }
    if (me.over) return;
    me.quietFor = -Infinity;   // חדר שקט: לא פותחים שוב עד שנשמע משהו
    note(me, 'back=' + Math.round((Date.now() - from) / 1000));
    pause(me, false);
    me.taken = false;
    if (reopened) me.conv.changeInputDevice({ format: 'pcm', sampleRate: 16000 }).catch(err => console.warn('live mic', err));
  }
  const KINDS = [
    ['bluetooth', /bluetooth|airpod|buds|בלוטות/i],
    ['phone', /earpiece|iphone|ipad|built-?in|internal|מובנה|מובנית|אפרכסת/i],
    ['headset', /headset|headphone|wired|usb|אוזני/i],
    ['speakerphone', /speaker|רמקול|דיבורית/i],
    ['default', /default|ברירת/i],
  ];
  function micKind(me){
    const t = me.stream && me.stream.getAudioTracks()[0];
    const label = t ? t.label : '';
    // השם מגיע בשפת המכשיר. ‏earpiece לפני headset: "Headset earpiece" באנדרואיד הוא הטלפון עצמו
    return !t ? 'none' : !label ? 'unnamed' : (KINDS.find(([, re]) => re.test(label)) || [/[א-ת]/.test(label) ? 'other-he' : 'other'])[0];
  }
  function micInfo(me){
    const t = me.stream && me.stream.getAudioTracks()[0];
    return ['kind=' + micKind(me), 'os=' + (IS_ANDROID ? 'android' : /iphone|ipad/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ios' : 'desktop'), ...(t && t.muted ? ['muted=1'] : []), ...me.heard, 'up=' + (me.sentAt ? 1 : 0), 'vol=' + Math.round(me.vol * 1000), 'hid=' + me.hides, 'asr=' + me.asr].join(' ');
  }

  const FAIL = {
    mic_denied: ['אין גישה למיקרופון', 'צריך לאשר את המיקרופון בהגדרות האתר בדפדפן, ואז לנסות שוב.', 'ניסיון חוזר'],
    mic_dead: ['המיקרופון לא מעביר קול', 'הוא פתוח, אבל הטלפון או המחשב שולחים שקט. כדאי לנסות שוב, ואם זה חוזר - לסגור את הדפדפן ולפתוח מחדש.', 'ניסיון חוזר'],
    mic_busy: ['המיקרופון תפוס', 'כנראה שיחה או אפליקציה אחרת משתמשת בו. כדאי לסגור אותה ולנסות שוב.', 'ניסיון חוזר'],
    live_day_cap: ['הדקות להיום נוצלו', 'אפשר להמשיך עם גבריאלה בוואטסאפ. הדקות מתחדשות בחצות.'],
    live_global_cap: ['השיחות החיות עמוסות היום', 'גבריאלה זמינה כרגיל בוואטסאפ.'],
    live_off: ['השיחה לא זמינה כרגע', 'גבריאלה זמינה בוואטסאפ.'],
    live_tier: ['השיחה זמינה ב-PROFESSIONAL וב-Elite', ''],
  };
  function fail(me, code){
    me.over = true;
    freeMic(me);
    if (call === me) endView(...(FAIL[code] || ['לא הצלחתי להתחבר', 'כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.', 'ניסיון חוזר']));
  }

  function tick(me){
    if (me.over) return;
    const now = Date.now(), sent = Math.max(me.sentAt, me.sdkAt), silent = sent ? now - sent : 0;
    // הדף ישן ברקע: ElevenLabs כבר ניתקה על שקט, וההודעה על כך לא תמיד מגיעה
    if (silent > 40000){ finish('disconnected', me); return; }
    const left = me.limit - Math.floor((now - me.t0) / 1000);
    if (left <= 0){
      // לא מנתקים באמצע תשובה, או כשהיא מחכה ל"כן"
      const busy = me.state !== 'listening' || (me.asks && now - me.stateAt < 8000);
      if (silent > 5000) finish('disconnected', me);
      else if (left <= -25 || me.paused || !busy) finish('limit', me);
      else $('lvTime').textContent = 'הזמן נגמר';
      return;
    }
    const text = left <= 60 ? 'נשארו ' + fmtClock(left) : fmtClock(me.limit - left);
    $('lvTime').textContent = text;
    $('lvTime').classList.toggle('is-last', left <= 60);
    if (left === 60) announce('נשארה דקה לשיחה');
    checkMic(me, me.limit - left);
    watchMic(me);
  }

  /* לא נשמע כלום מתחילת השיחה: קודם מיקרופון הדיבורית במפורש (לא כשמחוברות אוזניות: הקול שלה היה
     עובר לרמקול), ואז בלי סינון רעשים. מי שפשוט שותק/ת רואה את ההודעה עד המילה הראשונה. */
  function checkMic(me, secs){
    if (me.mic === 'ok' || me.muted || document.hidden) return;   // בלשונית מוסתרת draw לא רץ, ו-ok לא היה מגיע
    const m = me.meter;
    // חדר שקט אינו מיקרופון חלש: מחליפים מיד רק כשגם רחש כמעט אין
    if (!me.healing && secs >= me.healAt && me.heals < 2 && (!m || m.peak < .003 || secs >= 12)) heal(me, me.heals ? 'plain' : 'speaker', secs);
    if (me.mic !== 'silent' && secs >= 12){
      me.mic = 'silent';
      paintState();
      if (me.state === 'listening') announce($('lvState').textContent + '. ' + ($('lvSub').textContent || $('lvNote').textContent));
    }
  }

  async function heal(me, how, secs){
    me.healing = true;
    me.mic = me.mic || 'retry';
    me.healAt = secs + 6;
    try {
      const id = how === 'speaker' && micKind(me) === 'default' && await speakerphone();
      if (how === 'speaker' && !id){ how = 'plain'; me.heals++; }   // אין דיבורית לעבור אליה: ישר לניסיון האחרון, ולא פעמיים אותו דבר
      if (me.mic === 'ok' || me.over) return;   // התחילו לדבר בינתיים: לא קוטעים
      noteLevel(me, how);   // מה נשמע לפני הניסיון הזה
      me.heals++;
      const audio = id ? { ...SPEECH, deviceId: { exact: id } } : { ...SPEECH, noiseSuppression: false };
      await reopenMic(me, audio).catch(() => reopenMic(me, SPEECH));
      if (!me.over) await me.conv.changeInputDevice({ format: 'pcm', sampleRate: 16000 });
    } catch(err){ console.warn('live mic', err); }
    finally { me.healing = false; }
  }
  async function speakerphone(){
    const re = KINDS.find(([k]) => k === 'speakerphone')[1];
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const d = all.find(x => x.kind === 'audioinput' && re.test(x.label));
    return d && d.deviceId;
  }

  function draw(me){
    const bars = [...document.querySelectorAll('#liveCard .lv-wave i')];
    const still = navReduceMotion();
    const shape = [.55, 1, .7, .95, .5];
    const step = () => {
      if (me.over || call !== me){ bars.forEach(b => { b.style.transform = ''; }); return; }
      const ours = me.meter && flowing(me);   // רק מה שבאמת יוצא: בלעדיו ה-SDK שולח, והוא זה שלא שומע
      const heard = me.muted || (me.mic === 'ok' && me.state !== 'listening') ? 0 : ours ? me.meter.level : me.conv.getInputVolume();
      me.vol = Math.max(me.vol, heard);
      // משפט שתומלל הוא הוכחה. מהמד שלנו צריך דיבור רצוף, ולא נקישה על הטלפון או הד של גבריאלה. הסולם של ה-SDK אחר
      if (me.mic !== 'ok' && (me.asr || (ours ? me.meter.loud >= 300 : heard > .01))){
        if (me.mic) note(me, 'fixed=' + me.heals);
        me.mic = 'ok';
        paintState();
      }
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
    if (call.meter) call.meter.peak = call.meter.loud = 0;
    $('lvMute').setAttribute('aria-pressed', String(call.muted));
    paintState();
  }

  /* ---------- צירוף קבצים ---------- */
  const DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], DOC_MAX = 7 * 1024 * 1024, MAX_PHOTOS = 20;
  // סיומות וגם סוגים: באנדרואיד אקסל מגיע לפעמים בלי סוג, ובאייפון הסינון הוא לפי הסוג
  const FILE_TYPES = '.xlsx,.xls,.csv,.vcf,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/vcard,text/x-vcard,application/pdf';
  const FILE_MAX = 5 * 1024 * 1024;
  const ATTACH = {
    images: { accept: 'image/*', wait: 'מחכה לתמונות', done: 'התמונות עלו' },
    doc: { accept: DOC_TYPES.join(','), wait: 'מחכה להסכם', done: 'ההסכם עלה' },
    file: { accept: FILE_TYPES, wait: 'מחכה לקובץ', done: 'הקובץ עלה' },
  };
  function openAdd(on){
    $('lvParcels').hidden = true;
    $('lvAdd').hidden = !on;
    $('lvPlus').setAttribute('aria-expanded', String(on));
  }
  function busy(me, text){
    me.busy = text;
    if (call === me && !me.over) paintState();
    if (text) announce(text);
  }
  function pick(kind){
    const me = call;
    openAdd(false);
    if (!active() || !me.conv || (me.busy && !me.picking)) return;   // בחירה שנשכחה פתוחה - החדשה מחליפה אותה
    const input = me.picking = document.createElement('input');   // נשמר: ספארי אוסף אלמנט שאינו בדף באמצע הבחירה
    input.type = 'file';
    input.accept = ATTACH[kind].accept;
    input.multiple = kind === 'images';
    me.files = me.files || 'pick';   // נותקה בזמן הבחירה? יש מה להמשיך גם אם עוד לא דיברו
    busy(me, ATTACH[kind].wait);
    // בזמן הבחירה שותקים: בלי זה היא שואלת "אפשר להמשיך?" ו-ElevenLabs מנתקת על שקט. עד שתי דקות
    let keep = 0;
    const alive = () => {
      const from = Date.now();
      clearInterval(keep);
      keep = setInterval(() => {
        if (me.over || Date.now() - from > 120000) stop();
        else try { me.conv.sendUserActivity(); } catch(_){}
      }, 3000);
    };
    const stop = () => {
      clearInterval(keep);
      if (me.picking && me.picking !== input) return;   // כבר בוחרים משהו אחר
      me.picking = null;
      busy(me, '');
    };
    alive();
    input.addEventListener('cancel', stop);
    input.addEventListener('change', () => {
      const files = [...input.files];
      if (!files.length || (me.picking && me.picking !== input)){ stop(); return; }
      me.picking = null;
      alive();
      send(me, kind, files).catch(uploadFailed).finally(stop);
    });
    input.click();
  }
  const uploadFailed = err => { console.warn('live attach', err); showToast('ההעלאה לא הצליחה. ' + heErr(err), 7000); };

  /* ‏"קובץ": השרת מזהה מה יש בו ואינו קולט דבר, וגבריאלה שואלת אם לקלוט. מחזיר את המשפט שנשלח לה, או null.
     אנשי קשר נקראים כאן ולא עולים: ספר טלפונים שלם אינו יוצא מהמכשיר (docs/crm-contacts-import.md) */
  async function sendFile(me, f, parcel){
    if (f.size > FILE_MAX){ showToast('הקובץ גדול מדי. עד 5MB.', 6000); return null; }
    if (/\.vcf$/i.test(f.name) || /vcard/i.test(f.type)) return openContacts(f);
    busy(me, 'קוראת את הקובץ');
    const r = await edgeCall(SUPABASE_URL + '/functions/v1/gabriela-live-file', { action: 'file', call_id: me.id, file_name: f.name,
      parcel, file_base64: String(await readAsDataUrl(f)).split(',')[1] || '' });
    if (!r.ok) throw r.data;
    const d = r.data;
    if (d.kind === 'properties') return 'העליתי קובץ נכסים';
    if (d.kind === 'people') return 'העליתי קובץ של אנשים';
    if (d.kind === 'planning'){
      if (d.message) showToast(d.message, 8000);
      loadItems(call);
      return 'העליתי דף מידע תכנוני, והוא נשמר לחלקה';
    }
    if (d.kind === 'parcel'){ askParcel(me, f, d.parcels); return null; }
    const text = /\.csv$/i.test(f.name) ? await openContacts(f, true) : null;   // ייצוא מ-Google Contacts
    if (!text) showToast(/\.pdf$/i.test(f.name) ? 'זה לא דף מידע תכנוני שאני מכירה (כרגע רק של עפולה). הסכם בלעדיות מעלים בכפתור שלידו.'
      : 'לא זיהיתי נכסים או אנשים בקובץ. צריך שורת כותרות, ובה למשל "שם" ו"טלפון", או "סוג נכס", "סוג עסקה" ו"מחיר".', 9000);
    return text;
  }
  async function openContacts(f, quiet){
    await crmNeed('contacts');
    const list = await window.ContactImport.parseFile(f);
    if (!list.length){ if (!quiet) showToast('לא נמצאו אנשי קשר בקובץ.', 6000); return null; }
    expand(false);
    ciShowList(list, 'file');
    return 'פתחתי קובץ אנשי קשר במסך, ושם בוחרים מי נכנס ללקוחות';
  }
  let parcelFile = null;
  function askParcel(me, f, parcels){
    parcelFile = { me, f };
    $('lvParcels').innerHTML = '<small>הדף כולל כמה חלקות. לאיזו לשמור אותו?</small>'
      + parcels.map(n => Number(n)).filter(Boolean).map(n => '<button type="button" class="lv-btn" data-lv="parcel" data-parcel="' + n + '">חלקה ' + n + '</button>').join('');
    $('lvParcels').hidden = false;
    announce('הדף כולל כמה חלקות. לאיזו לשמור אותו?');
  }
  function pickedParcel(n){
    const { me, f } = parcelFile || {};
    parcelFile = null;
    $('lvParcels').hidden = true;
    if (!f || call !== me || me.over || me.busy) return;
    send(me, 'file', [f], n).catch(uploadFailed).finally(() => busy(me, ''));
  }

  async function send(me, kind, files, parcel){
    let text;
    const paths = [];
    if (kind === 'doc'){
      const f = files[0];
      if (!DOC_TYPES.includes(f.type)){ showToast('אפשר להעלות PDF או תמונה (JPG, PNG, WEBP).', 6000); return; }
      if (f.size > DOC_MAX){ showToast('הקובץ גדול מדי. עד 7MB.', 6000); return; }
      busy(me, 'מעלה את ההסכם');
      const r = await edgeCall(SUPABASE_URL + '/functions/v1/agreement-upload', { action: 'stage', mime: f.type, file_name: f.name,
        file_base64: String(await readAsDataUrl(f)).split(',')[1] || '' });
      if (!r.ok) throw new Error(r.data && r.data.error || 'stage');
      text = 'העליתי הסכם בלעדיות חתום';
    } else if (kind === 'file'){
      text = await sendFile(me, files[0], parcel);
      if (!text) return;
    } else {
      const all = files.slice(0, MAX_PHOTOS), store = sb.storage.from(IMAGES_BUCKET), agentId = currentAgent.id;
      let next = 0, done = 0;
      const worker = async () => {
        while (next < all.length){
          const i = next++;
          try {
            const blob = await fileToResizedBlob(all[i], MAX_IMAGE_DIM, .82, IMAGE_TYPE_EXTERNAL), path = agentId + '/live/' + crypto.randomUUID() + '.jpg';
            const { error } = await store.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
            if (error) throw error;
            paths[i] = path;   // לפי הסדר שנבחר: הראשונה היא הראשית
          } catch(err){ console.warn('live photo', err); }
          busy(me, 'מעלה ' + (++done) + ' מתוך ' + all.length);
        }
      };
      busy(me, 'מעלה תמונות');
      await Promise.all([worker(), worker(), worker()]);
      const ok = paths.filter(Boolean);
      if (!ok.length) throw new Error('no photos');
      if (ok.length < files.length) showToast((files.length > MAX_PHOTOS ? 'אפשר עד ' + MAX_PHOTOS + ' תמונות בפעם אחת. ' : '') + 'עלו ' + ok.length + ' מתוך ' + files.length + '.', 7000);
      paths.splice(0, paths.length, ...ok);
      text = ok.length === 1 ? 'העליתי תמונה אחת' : 'העליתי ' + ok.length + ' תמונות';
    }
    const undo = () => { if (paths.length) sb.storage.from(IMAGES_BUCKET).remove(paths).catch(() => {}); };   // הדלי ציבורי
    if (me.ended === 'user'){ undo(); return; }
    // נותקה בזמן הבחירה, ואולי כבר ממשיכים אותה: רושמים בשיחה שפתוחה עכשיו
    while (active() && !call.id) await wait(200);
    const to = active() ? call : me;
    if (paths.length){
      const r = await api({ action: 'attach', call_id: to.id, paths });
      if (!r.ok){ undo(); throw new Error(r.data && r.data.error || 'attach'); }
    }
    to.files = 'sent';
    if (to.over){
      if (call === to && to.resumeId) say('השיחה נעצרה', ATTACH[kind].done + '. אפשר להמשיך מאותו מקום.');
      return;
    }
    while (!to.over && !to.conv) await wait(200);
    if (to.over) return;
    to.typed.add(text);
    to.conv.sendUserMessage(text);
    setState('thinking');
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
    const key = items.map(i => i.id + i.created_at).join();
    if (items.length && key !== me.items){ me.items = key; paintItems(items); }
    // נשמר משהו בקול: הרשימה ב-CRM נטענת מחדש, ופתיחה של כרטיס מחכה לה
    const fresh = (r.data && r.data.changed || []).filter(c => !me.saved.has(c.id));
    fresh.forEach(c => me.saved.add(c.id));
    if (fresh.length) me.reload = Promise.allSettled([me.reload, ...new Set(fresh.map(c => c.list))].map(async l => RELOAD[l] ? RELOAD[l]() : l));
    // "תפתחי לי את הנכס": הכרטיס שזמן הפתיחה שלו חדש. רק ל-CRM, ורק בזמן השיחה
    const go = items.reduce((a, i) => i.open_at > (a ? a.open_at : me.opened) ? i : a, null);
    if (!go) return;
    me.opened = go.open_at;
    await me.reload;
    const u = parse(go.url);
    if (call !== me || me.over || me.opened !== go.open_at || !isCrm(u)) return;
    openInCrm(go.url);
    if (u.searchParams.has('focus')) $('lvBox').open = false;   // טופס: הרשימה לא מכסה אותו
  }
  const RELOAD = {
    properties: () => loadProperties(myPropertyAgentId), clients: () => loadClients(), agenda: () => loadAgenda(),
    leads: () => loadLeads(currentAgent.id), agreements: () => loadAgreements(),
  };

  function paintItems(items){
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
    box.scrollTop = $('lvBox').scrollTop = 0;   // במסך מלא נגללת כל הרשימה עם הכותרת
    $('lvBox').hidden = !box.innerHTML;
    $('lvCount').textContent = 'על המסך: ' + box.children.length;
  }

  /* הדיווח לשרת סוגר את הספירה ומעביר את השיחה להיסטוריה של גבריאלה. ‏keepalive:
     גם כשהדף נסגר. */
  function report(me, reason){
    if (!me.id || !me.headers || me.reported) return;
    me.reported = true;   // "סיום" בזמן החיבור מגיע לכאן פעמיים
    fetch(SUPABASE_URL + '/functions/v1/gabriela-live-session', { method: 'POST', keepalive: true, headers: me.headers,
      body: JSON.stringify({ action: 'end', call_id: me.id, reason, mic: me.mic, mic_info: micInfo(me) }) }).catch(() => {});
  }
  function finish(reason, me){
    me = me || call;
    if (!me || me.over) return;
    me.over = true;
    me.ended = reason;
    clearInterval(me.timer);
    if (me.conv) me.conv.endSession().catch(() => {});
    report(me, me.conv ? reason : 'connect_failed');
    freeMic(me);
    if (call !== me) return;
    if (me.t0) buzz([30, 60, 30]);
    const time = me.t0 ? fmtClock(Math.round((Date.now() - me.t0) / 1000)) : '';
    // לא דיברו ואין תוצאות על המסך: אין מה להשאיר, והבאנר חוזר להיות כפתור. דיברו? נשאר "להמשיך בוואטסאפ"
    // נותק בלי שביקשו: ממשיכים מאותו מקום. לא נאמר בה דבר? אז מהשיחה שהיא עצמה המשיכה
    me.resumeId = reason !== 'disconnected' ? '' : me.asr || me.files ? me.id : me.resumeId;
    if (me.resumeId){ endView('השיחה נעצרה', 'אפשר להמשיך מאותו מקום.', 'להמשיך את השיחה'); return; }
    if (reason === 'user' && !me.items && !me.asr){ dismiss(); if (time) showToast('השיחה הסתיימה (' + time + ')'); return; }
    if (reason === 'limit' && me.files === 'sent'){ endView('השיחה הסתיימה', 'הגענו לסוף הזמן. קבצים שהעלית ועוד לא טופלו יחכו לשיחה חדשה בחצי השעה הקרובה.', 'שיחה חדשה'); return; }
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
  document.addEventListener('visibilitychange', () => {
    if (!active() || !call.t0) return;
    volume(call);
    if (document.hidden) call.hides++;
    else { call.triedAt = 0; tick(call); }   // חזרו: לא מחכים לשנייה הבאה
  });
  // ‏capture: טופס או תמונה שפתוחים מתחת לא נסגרים באותו "חזור"
  window.addEventListener('popstate', e => {
    if (!full) return;
    e.stopImmediatePropagation();
    // טופס שסיים להישמר מתחת הוציא רשומה אחת, וזו הייתה שלנו: שלו הופכת לשלנו, והשיחה נשארת
    if (e.state && e.state.pfSheet && !pfHistoryEntry) history.replaceState({ liveFull: true }, '');
    else expand(false);
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && full) expand(false); });
  SIDE_NAV_MQ.addEventListener('change', () => { if (SIDE_NAV_MQ.matches) expand(false); });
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
