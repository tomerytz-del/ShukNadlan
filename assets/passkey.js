/* כניסה עם טביעת אצבע או זיהוי פנים (passkey), בנוסף לכל דרכי הכניסה - docs/passkey-login.md
 *
 * הקוד של האימות עצמו הוא של Supabase Auth (signInWithPasskey / registerPasskey / passkey.*).
 * טביעת האצבע אינה מגיעה אלינו: המכשיר מאמת אותה אצלו, וחותם על אתגר במפתח שלא יוצא ממנו.
 *
 * הלקוח של הדף חייב להיווצר עם clientOptions, אחרת הפונקציות זורקות:
 *   createClient(url, key, { auth: { experimental: { passkey: true } } })
 *
 *   mountLogin({ sb, google, divider, message, onSession }) - כפתור במסך הכניסה. אפשר לקרוא שוב ושוב.
 *   mountManage({ sb, host, titleTag, titleClass })         - הפעלה, רשימה והסרה, למי שמחובר/ת. גם היא חוזרת.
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
  var ICON = '<svg style="flex:none" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></svg>';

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
    insufficient_aal: 'בחשבון הזה פועלת אפליקציית אימות, ולכן כאן צריך כניסה עם קוד ממנה (לא בוואטסאפ ולא ממכשיר זכור). ב-CRM, תחת "אימות כניסה", בוחרים "לשכוח את כל המכשירים", יוצאים, נכנסים שוב עם הקוד, וחוזרים לכאן.',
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

  function render(o, ready, keys, note) {
    var host = o.host;
    var soft = 'margin:0 0 10px;font-size:.82rem;line-height:1.6;color:var(--ink-soft)';
    host.replaceChildren();
    host.hidden = false;
    host.appendChild(node(o.titleTag || 'p', 'כניסה עם טביעת אצבע או זיהוי פנים', '', o.titleClass));
    host.appendChild(node('p', 'נכנסים בנגיעה אחת, בלי סיסמה. טביעת האצבע והפנים נשארות במכשיר ואינן מגיעות אלינו. מפעילים רק במכשיר שלכם: מי שיכול/ה לפתוח את הנעילה שלו יוכל/תוכל להיכנס. כל שאר דרכי הכניסה ממשיכות לעבוד. שינוי סיסמה מסיר את כל המכשירים שברשימה.', soft));
    var msg = node('p', note, 'margin:8px 0 0;font-size:.82rem;line-height:1.5;min-height:1.2em');
    msg.setAttribute('role', 'status');

    (keys || []).forEach(function (k) {
      var row = node('div', '', 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid var(--line)');
      var info = node('div', '', 'min-width:0;font-size:.84rem;line-height:1.5');
      var name = node('bdi', k.friendly_name || 'מכשיר', 'font-weight:700');
      info.appendChild(name);
      info.appendChild(node('div', 'הופעל ב-' + day(k.created_at) + (k.last_used_at ? ' · כניסה אחרונה ב-' + day(k.last_used_at) : ''), 'color:var(--ink-soft);font-size:.78rem'));
      var del = node('button', 'הסרה', 'flex:none', 'btn btn-ghost');
      del.type = 'button';
      del.setAttribute('aria-label', 'הסרת ' + name.textContent);
      del.addEventListener('click', async function () {
        if (!confirm('להסיר את הכניסה עם טביעת אצבע של "' + name.textContent + '"? שאר דרכי הכניסה ימשיכו לעבוד.')) return;
        del.disabled = true;
        var res = await o.sb.auth.passkey.delete({ passkeyId: k.id });
        if (res.error) { del.disabled = false; msg.textContent = errorText(res.error); return; }
        var left = keys.filter(function (x) { return x !== k; });
        if (!left.length) setUsed(false);
        render(o, ready, left, 'הוסר.');
      });
      row.appendChild(info);
      row.appendChild(del);
      host.appendChild(row);
    });

    if (!ready) {
      host.appendChild(node('p', inNativeApp()
        ? 'ההפעלה זמינה כרגע בדפדפן ולא מתוך האפליקציה.'
        : 'במכשיר או בדפדפן הזה אין טביעת אצבע או זיהוי פנים זמינים. אפשר להפעיל ממכשיר אחר.', soft));
    } else if (keys) {
      var add = node('button', keys.length ? 'הפעלה גם במכשיר הזה' : 'הפעלה במכשיר הזה', 'width:100%', 'btn btn-ghost');
      add.type = 'button';
      add.addEventListener('click', async function () {
        msg.textContent = '';
        add.disabled = true;
        try {
          var res = await o.sb.auth.registerPasskey();
          if (res.error) throw res.error;
          setUsed(true);
          // מ-session מאומת, המפתח פוטר מאימות הכניסה. כשל = הכניסה הראשונה תבקש אותו פעם אחת
          try { await o.sb.rpc('passkey_trust', { p_id: res.data.id }); } catch (e) { /* לא חוסם */ }
          var list = await o.sb.auth.passkey.list();
          render(o, ready, list.error ? keys.concat(res.data) : list.data, 'הופעל. בכניסה הבאה לוחצים על "' + LABEL + '".');
        } catch (err) {
          add.disabled = false;
          if (alreadyHere(err)) { setUsed(true); msg.textContent = 'כבר מופעל במכשיר הזה.'; return; }
          if (cancelled(err)) { msg.textContent = 'ההפעלה לא הושלמה. אפשר לנסות שוב.'; return; }
          console.error('passkey register failed', err);
          msg.textContent = errorText(err);
        }
      });
      host.appendChild(add);
    }
    host.appendChild(msg);
  }

  window.ShukPasskey = {
    clientOptions: { auth: { experimental: { passkey: true } } },
    mountLogin: mountLogin,
    mountManage: mountManage,
  };
})();
