/* כניסה עם טביעת אצבע או זיהוי פנים (passkey), בנוסף לכל דרכי הכניסה - docs/passkey-login.md
 *
 * הקוד של האימות עצמו הוא של Supabase Auth (signInWithPasskey / registerPasskey / passkey.*).
 * טביעת האצבע אינה מגיעה אלינו: המכשיר מאמת אותה אצלו, וחותם על אתגר במפתח שלא יוצא ממנו.
 *
 * הלקוח של הדף חייב להיווצר עם clientOptions, אחרת הפונקציות זורקות:
 *   createClient(url, key, { auth: { experimental: { passkey: true } } })
 *
 *   mountLogin({ sb, google, divider, message, onSession }) - כפתור במסך הכניסה. אפשר לקרוא שוב ושוב.
 *   mountManage({ sb, host, titleTag })  - כרטיס ההפעלה, הרשימה וההסרה, למי שמחובר/ת. גם היא חוזרת.
 *   offer({ sb, uid, canShow })          - החלונית שמציעה להפעיל, למי שעוד לא הפעיל/ה באף מכשיר.
 *
 * הכפתור מוצג רק כשהספק דלוק ב-Supabase (passkeys_enabled ב-/auth/v1/settings, נקרא רק כאן
 * ולכן רק כשמסך הכניסה באמת מוצג), ורק במכשיר שיש בו מאמת מובנה. ההדלקה בדשבורד מספיקה, בלי דיפלוי. */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
  // "במכשיר הזה כבר הופעלה": תצוגה בלבד - מעלה את הכפתור לראש המסך, בלי לחכות לשרת
  var USED_KEY = 'shuknadlan.passkey_used';
  var LABEL = 'טביעת אצבע או זיהוי פנים';
  function svg(paths) { return '<svg style="flex:none" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + paths + '</svg>'; }
  var ICON = svg('<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>');
  var CHECK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>');

  function used() { try { return localStorage.getItem(USED_KEY) === '1'; } catch (e) { return false; } }
  function setUsed(on) {
    try { if (on) localStorage.setItem(USED_KEY, '1'); else localStorage.removeItem(USED_KEY); } catch (e) { /* גלישה פרטית */ }
  }

  // ב-WebView של אפליקציות החנות passkey דורש הגדרה בצד האפליקציה, שעוד אין
  function inNativeApp() {
    return /ShukNadlanApp/i.test(navigator.userAgent || '') || !!(window.ShukNadlanApp || window.__SHUK_NATIVE_BRIDGE__);
  }
  function supported() {
    return !inNativeApp() && !!(window.PublicKeyCredential && navigator.credentials
      && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable);
  }
  function deviceReady() {
    if (!supported()) return Promise.resolve(false);
    return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
  }

  var enabledP = null;
  function enabled() {
    if (!enabledP) {
      enabledP = fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_ANON_KEY } })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('settings ' + r.status)); })
        .then(function (s) { return s.passkeys_enabled === true; })
        .catch(function (err) { enabledP = null; console.warn('passkey settings failed', err); return false; });
    }
    return enabledP;
  }

  // ביטול, "אין מפתח במכשיר" ותום הזמן מגיעים מהדפדפן כאותה שגיאה בדיוק (NotAllowedError), בכוונה שלו
  function cancelled(error) {
    var name = (error && error.cause && error.cause.name) || (error && error.name);
    return name === 'NotAllowedError' || name === 'AbortError';
  }
  function alreadyHere(error) {
    return error.code === 'webauthn_credential_exists' || error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
      || !!(error.cause && error.cause.name === 'InvalidStateError');
  }
  var ERRORS = {
    passkey_disabled: 'הכניסה עם טביעת אצבע אינה זמינה כרגע. אפשר להיכנס בדרך אחרת.',
    too_many_passkeys: 'הגעתם למספר המכשירים המרבי. מסירים מכשיר ישן ומנסים שוב.',
    // מי שיש לו/ה אפליקציית אימות: Supabase מתירה להוסיף ולהסיר מפתח רק ב-aal2. אימות בוואטסאפ
    // או מכשיר זכור נשארים aal1, ולכן ההודעה הכללית ("לרענן ולאמת") הייתה מובילה במעגל
    insufficient_aal: 'בחשבון הזה פועלת אפליקציית אימות, ולכן כאן צריך כניסה עם קוד ממנה (לא בוואטסאפ ולא ממכשיר זכור). ב-CRM, תחת "אימות כניסה", ליד "מכשירים זכורים" בוחרים "לשכוח הכול", יוצאים, נכנסים שוב עם הקוד, וחוזרים לכאן.',
    webauthn_challenge_not_found: 'עבר יותר מדי זמן. אפשר לנסות שוב.',
    webauthn_challenge_expired: 'עבר יותר מדי זמן. אפשר לנסות שוב.',
    webauthn_verification_failed: 'האימות לא הצליח. אפשר לנסות שוב, או להיכנס בדרך אחרת.',
  };
  // מפתח שהוסר מהחשבון ועדיין שמור במכשיר: השרת עשוי להחזיר כל אחד משני הקודים
  var REMOVED = ['webauthn_credential_not_found', 'webauthn_verification_failed'];
  var REMOVED_TEXT = 'לא הצלחנו להיכנס כך. ייתכן שהמכשיר הזה הוסר מהחשבון, או שהסיסמה הוחלפה מאז: נכנסים בדרך אחרת, ומפעילים מחדש בהגדרות.';
  function errorText(error) {
    return ERRORS[error && error.code] || (window.FriendlyError ? FriendlyError.text(error) : 'משהו השתבש. אפשר לנסות שוב.');
  }

  /* ---------- מסך הכניסה ---------- */
  function mountLogin(o) {
    if (!o.sb || !o.google) return;
    if (o.google.passkeyBtn || o.google.passkeyPending) return;
    // המכשיר הזה כבר נכנס כך: ראשון במסך, מיד. אחרת, כשידוע שזה זמין - אחרון מבין הכפתורים
    if (used() && supported()) { addButton(o, true); return; }
    o.google.passkeyPending = true;
    deviceReady().then(function (ok) { return ok && enabled(); }).then(function (ok) {
      o.google.passkeyPending = false;
      if (ok) addButton(o, false);
    });
  }

  function addButton(o, first) {
    var btn = document.createElement('button');
    btn.type = 'button';
    // המראה של כפתור Google באותו דף, כמו apple-signin.js. ‏auth-apple נושא את אותו CSS בלי הזיהוי
    // של auth-google, שלפיו האפליקציה מחליפה את התווית
    btn.className = String(o.google.className || '').replace(/\bauth-google\b/, 'auth-apple').trim();
    btn.style.cssText = first ? 'margin-bottom:10px' : 'margin-top:12px';
    btn.innerHTML = ICON + '<span></span>';
    var label = btn.querySelector('span');
    label.textContent = LABEL;
    btn.addEventListener('click', async function () {
      o.message('');
      btn.disabled = true;
      label.textContent = 'ממתינים לאימות במכשיר…';
      try {
        var res = await o.sb.auth.signInWithPasskey();
        if (res.error) throw res.error;
        setUsed(true);
        // הכניסה עצמה הצליחה. כשל מכאן הוא בטעינת המערכת, ולא בטביעת האצבע
        try { await o.onSession(res.data.session); } catch (err) {
          console.error('post passkey sign-in load failed', err);
          o.message('הכניסה הצליחה, אבל המערכת לא נטענה. כדאי לרענן את הדף.');
        }
      } catch (err) {
        if (cancelled(err)) {
          o.message('הכניסה לא הושלמה. עוד לא הפעלתם טביעת אצבע לחשבון? נכנסים בדרך אחרת, ומפעילים אותה בהגדרות.');
        } else {
          console.error('passkey sign-in failed', err);
          var removed = !!err && REMOVED.indexOf(err.code) !== -1;
          // הכפתור לא יישאר ראשון במסך בכניסה הבאה
          if (removed || (err && err.code === 'passkey_disabled')) setUsed(false);
          o.message(removed ? REMOVED_TEXT : errorText(err));
        }
      } finally {
        btn.disabled = false;
        label.textContent = LABEL;
      }
    });
    (first ? o.google : o.divider).before(btn);
    o.google.passkeyBtn = btn;
  }

  /* ---------- הפעלה וניהול, למי שמחובר/ת ----------
     ‏host נשאר ריק ומוסתר כשהספק כבוי. במכשיר שאינו תומך הרשימה עדיין מוצגת: משם מסירים טלפון שאבד. */
  // חשבון שנפתח בוואטסאפ בלבד: הנייד שבכרטיס הוא השליטה בחשבון, ומפתח היה ממשיך לעבוד אחרי
  // שהנייד הוחלף. הבדיקה כאן ולא בדף, כי ה-session משותף לכל הדפים. כמו isPhoneAccount ב-crm.js
  function phoneOnly(user) { return /@users\.shuknadlan\.co\.il$/i.test(user.email || ''); }

  // לפי המשתמש/ת ולא פעם אחת לדף: אחרי יציאה בלי רענון הבא/ה אחריו/ה לא יראה מכשירים של אחר/ת
  async function mountManage(o) {
    var host = o.host;
    var uid = null;
    try {
      var s = (await o.sb.auth.getSession()).data.session;
      if (!s || host.passkeyUser === s.user.id) return;
      uid = host.passkeyUser = s.user.id;
      host.hidden = true;
      host.replaceChildren();
      if (phoneOnly(s.user)) return;
      if (!(await enabled())) { host.passkeyUser = null; return; }   // כבוי או כשל זמני: הקריאה הבאה תנסה שוב
      var r = await Promise.all([deviceReady(), o.sb.auth.passkey.list()]);
      if (host.passkeyUser !== uid) return;
      render(o, r[0], r[1].error ? null : (r[1].data || []), r[1].error ? errorText(r[1].error) : '');
      if (r[1].error) host.passkeyUser = null;
    } catch (err) {
      if (host.passkeyUser === uid) host.passkeyUser = null;
      console.warn('passkey manage failed', err);
    }
  }

  function node(tag, text, css, cls) {
    var n = document.createElement(tag);
    if (text) n.textContent = text;
    if (css) n.style.cssText = css;
    if (cls) n.className = cls;
    return n;
  }
  function day(iso) { return new Date(iso).toLocaleDateString('he-IL'); }

  // הכרטיס והחלונית מוצגים בשלושה דפים בלי גיליון סגנון משותף, ולכן העיצוב נוסע עם הקובץ
  var CSS = '.pk{color:#0E1A33;text-align:center;font-family:Heebo,sans-serif;line-height:1.5}'
    + '.pk-art{width:112px;height:112px;margin:0 auto 14px;border-radius:50%;display:grid;place-items:center;background:#EAF0FF;color:#1F5BF0}'
    + '.pk-art.is-on{background:#E6F4EC;color:#166534}'
    + '.pk-art svg{width:64px;height:64px;stroke-width:1.5}'
    + '.pk-art path{stroke-dasharray:1;animation:pkDraw .9s ease-out}'
    + '@keyframes pkDraw{from{stroke-dashoffset:1}}'
    + '.pk .pk-title{margin:0 0 4px;font:800 1.3rem/1.3 Heebo,sans-serif;color:inherit}'
    + '.pk-sub{margin:0 0 18px;text-wrap:balance;font-size:.95rem;color:#5A6478}'
    + '.pk-go{display:block;width:100%;min-height:52px;border:0;border-radius:16px;background:#1F5BF0;color:#fff;font:700 1.05rem Heebo,sans-serif;cursor:pointer}'
    + '.pk-go:hover{background:#1846C2}.pk-go:disabled{opacity:.6}'
    + '.pk-link{min-height:44px;padding:0 12px;border:0;background:none;color:#5A6478;font:500 .92rem Heebo,sans-serif;cursor:pointer}'
    + '.pk-link.is-act{color:#1846C2;font-weight:700}.pk-link.is-del{color:#9A3412;font-weight:700}'
    + '.pk button:focus-visible{outline:2px solid #1F5BF0;outline-offset:2px}'
    + '.pk-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #EEF1F6;text-align:start}'
    + '.pk-row div{flex:1;min-width:0;font-size:.95rem;overflow-wrap:anywhere}.pk-row small{display:block;color:#5A6478;font-size:.8rem}'
    + '.pk-msg{margin:8px 0 0;font-size:.88rem;color:#5A6478}.pk-msg:empty{display:none}'
    + '.pk-sheet{outline:0;box-sizing:border-box;width:100%;max-width:460px;max-height:92dvh;overflow:auto;margin:auto auto 0;border:0;background:#fff;'
    + 'border-radius:28px 28px 0 0;padding:32px 24px calc(16px + env(safe-area-inset-bottom,0px));animation:pkUp .32s cubic-bezier(.32,.72,0,1)}'
    + '.pk-sheet::backdrop{background:rgba(14,26,51,.45);animation:pkFade .2s ease-out}'
    + '.pk-sheet .pk-art{width:132px;height:132px;margin-bottom:20px}.pk-sheet .pk-art svg{width:76px;height:76px}'
    + '.pk-sheet .pk-title{font-size:1.55rem}.pk-sheet .pk-sub{font-size:1rem;margin-bottom:22px}'
    + '.pk-more{display:flex;justify-content:center;gap:4px;margin-top:8px}'
    + '@keyframes pkUp{from{transform:translateY(100%)}}@keyframes pkFade{from{opacity:0}}'
    + '@media(min-width:760px){.pk-sheet{margin-bottom:24px;border-radius:28px}}'
    + '@media(prefers-reduced-motion:reduce){.pk-sheet,.pk-sheet::backdrop,.pk-art path{animation:none}}';
  var SUB_OFF = 'טביעת אצבע או זיהוי פנים, רק במכשיר אישי';
  function addCss() {
    if (document.getElementById('pkCss')) return;
    var st = node('style', CSS);
    st.id = 'pkCss';
    document.head.appendChild(st);
  }
  // הציור הגדול: אותו סמל של הכפתור, וקוויו נמתחים פעם אחת (pathLength)
  function art(on, icon) {
    var a = node('div', '', '', 'pk-art' + (on ? ' is-on' : ''));
    a.innerHTML = (icon || ICON).replace(/<path /g, '<path pathLength="1" ');
    return a;
  }
  function button(text, cls, onClick) {
    var b = node('button', text, '', cls);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function status(text) {
    var m = node('p', text, '', 'pk-msg');
    m.setAttribute('role', 'status');
    return m;
  }

  // ההפעלה עצמה, מהכרטיס ומהחלונית. נקראת ישר מהלחיצה: Safari פותח את אימות המכשיר רק ממחווה.
  // מחזירה { key } כשהופעל, ‏{ already } כשהמכשיר כבר רשום, או { text } עם ההסבר
  async function register(sb) {
    try {
      var res = await sb.auth.registerPasskey();
      if (res.error) throw res.error;
      setUsed(true);
      // מ-session מאומת, המפתח פוטר מאימות הכניסה. כשל = הכניסה הראשונה תבקש אותו פעם אחת
      try { await sb.rpc('passkey_trust', { p_id: res.data.id }); } catch (e) { /* לא חוסם */ }
      return { key: res.data };
    } catch (err) {
      if (alreadyHere(err)) { setUsed(true); return { already: true }; }
      if (cancelled(err)) return { text: 'לא הושלם. אפשר לנסות שוב.' };
      console.error('passkey register failed', err);
      return { text: errorText(err) };
    }
  }

  function render(o, ready, keys, note) {
    addCss();
    var host = o.host;
    var on = !!(keys && keys.length);
    var card = node('div', '', '', 'pk');
    var msg = status(note);
    card.append(art(on),
      node(o.titleTag || 'p', on ? 'טביעת האצבע פעילה' : 'כניסה בנגיעה אחת', '', 'pk-title'),
      node('p', on ? 'רק במכשירים אישיים. שינוי סיסמה מסיר אותם.' : SUB_OFF, '', 'pk-sub'));

    (keys || []).forEach(function (k) {
      var row = node('div', '', '', 'pk-row');
      var info = node('div');
      var name = node('bdi', k.friendly_name || 'מכשיר', 'font-weight:700');
      info.append(name, node('small', k.last_used_at ? 'כניסה אחרונה: ' + day(k.last_used_at) : 'הופעל: ' + day(k.created_at)));
      var del = button('הסרה', 'pk-link is-del', async function () {
        if (!confirm('להסיר את הכניסה עם טביעת אצבע של "' + name.textContent + '"? שאר דרכי הכניסה ימשיכו לעבוד.')) return;
        del.disabled = true;
        var res = await o.sb.auth.passkey.delete({ passkeyId: k.id });
        if (res.error) { del.disabled = false; msg.textContent = errorText(res.error); return; }
        var left = keys.filter(function (x) { return x !== k; });
        if (!left.length) setUsed(false);
        render(o, ready, left, 'הוסר.');
      });
      del.setAttribute('aria-label', 'הסרת ' + name.textContent);
      row.append(info, del);
      card.appendChild(row);
    });

    if (!ready) {
      card.appendChild(node('p', inNativeApp() ? 'מפעילים מהדפדפן, עדיין לא מתוך האפליקציה.' : 'במכשיר הזה אין טביעת אצבע או זיהוי פנים. אפשר להפעיל ממכשיר אחר.', '', 'pk-msg'));
    } else if (keys) {
      var add = button(on ? 'הפעלה גם במכשיר הזה' : 'הפעלה במכשיר הזה', on ? 'pk-link is-act' : 'pk-go', async function () {
        msg.textContent = '';
        add.disabled = true;
        var r = await register(o.sb);
        if (!r.key) { add.disabled = false; msg.textContent = r.already ? 'כבר מופעל במכשיר הזה.' : r.text; return; }
        var list = await o.sb.auth.passkey.list();
        render(o, ready, list.error ? keys.concat(r.key) : list.data, 'מוכן. בכניסה הבאה פשוט נוגעים.');
      });
      card.appendChild(add);
    }
    card.appendChild(msg);
    host.replaceChildren(card);
    host.hidden = false;
  }

  /* ---------- החלונית שמציעה להפעיל (בקשת תומר, 30.12.2026) ----------
     למי שאין לו/ה מפתח באף מכשיר, במכשיר שיש בו מאמת. "אחר כך" (וגם סגירה) = שבועיים. "לא להזכיר לי יותר"
     נשמר גם במכשיר וגם ב-user_metadata, כדי שהמחשב לא ישאל שוב את מי שסירב/ה בטלפון. */
  var OFFER_KEY = 'shuknadlan.passkey_offer.';
  var OFFER_SNOOZE = 14 * 864e5;
  function readOffer(uid) { try { return localStorage.getItem(OFFER_KEY + uid) || ''; } catch (e) { return ''; } }
  function saveOffer(uid, value) { try { localStorage.setItem(OFFER_KEY + uid, value); } catch (e) { /* גלישה פרטית */ } }
  // מחזירה true כשהחלונית הוצגה
  async function offer(o) {
    var seen = readOffer(o.uid);
    if (used() || !supported() || seen === 'never' || Date.now() - Number(seen || 0) < OFFER_SNOOZE) return;
    var s = (await o.sb.auth.getSession()).data.session;
    if (!s || s.user.id !== o.uid || phoneOnly(s.user) || (s.user.user_metadata || {}).passkey_offer === 'never') return;
    // אפליקציית אימות פעילה וה-session בלי קוד ממנה: ההפעלה הייתה נכשלת (insufficient_aal)
    var aal = (await o.sb.auth.mfa.getAuthenticatorAssuranceLevel()).data;
    if (aal && aal.nextLevel !== aal.currentLevel) return;
    if (!(await deviceReady()) || !o.canShow()) return;
    var r = await Promise.all([enabled(), o.sb.auth.passkey.list()]);
    if (!r[0] || r[1].error) return;
    var has = (r[1].data || []).length > 0;
    if (!has && !o.canShow()) return;
    // גם כשכבר יש מפתח במכשיר אחר: בלי הסימון כל כניסה מכאן הייתה שואלת את השרת שוב
    saveOffer(o.uid, String(Date.now()));
    if (!has) openOffer(o);
    return !has;
  }
  function openOffer(o) {
    addCss();
    var d = node('dialog', '', '', 'pk pk-sheet');
    d.setAttribute('aria-labelledby', 'pkOfferTitle');
    d.dir = 'rtl';
    d.tabIndex = -1;
    var title = node('h2', 'כניסה בנגיעה אחת', '', 'pk-title');
    title.id = 'pkOfferTitle';
    var msg = status('');
    var close = function () { d.close(); };
    var go = button('הפעלה עכשיו', 'pk-go', async function () {
      msg.textContent = '';
      go.disabled = true;
      var r = await register(o.sb);
      go.disabled = false;
      if (r.text) { msg.textContent = r.text; return; }
      title.textContent = 'מוכן!';
      var ok = button('מעולה', 'pk-go', close);
      d.replaceChildren(art(true, CHECK), title, node('p', 'בכניסה הבאה פשוט נוגעים ונכנסים', '', 'pk-sub'), ok);
      ok.focus();
    });
    var more = node('div', '', '', 'pk-more');
    more.append(button('אחר כך', 'pk-link', close), button('לא להזכיר לי יותר', 'pk-link', function () {
      saveOffer(o.uid, 'never');
      close();
      o.sb.auth.updateUser({ data: { passkey_offer: 'never' } })
        .then(function (r) { if (r.error) throw r.error; })
        .catch(function (err) { console.warn('passkey offer preference not saved to account', err); });
    }));
    d.append(art(), title, node('p', SUB_OFF, '', 'pk-sub'), go, msg, more);
    // לחיצה ברקע סוגרת. לפי המיקום ולא לפי target: גם הריווח שבתוך החלונית הוא ה-dialog עצמו
    d.addEventListener('click', function (e) {
      var r = d.getBoundingClientRect();
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (e.target === d && !inside && !go.disabled) close();
    });
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d);
    d.showModal();
    d.focus();   // על החלונית ולא על הכפתור: בלי מסגרת מיקוד סביבו בפתיחה
  }

  window.ShukPasskey = {
    clientOptions: { auth: { experimental: { passkey: true } } },
    mountLogin: mountLogin,
    mountManage: mountManage,
    offer: offer,
  };
})();
