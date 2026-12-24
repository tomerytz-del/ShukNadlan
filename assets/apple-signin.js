/* התחברות עם Apple דרך Supabase Auth.
   דלוק מ-22.12.2026, אחרי שהספק הוגדר ב-Apple וב-Supabase ונבדק בכניסה אמיתית.
   ‏false מסתיר שוב את הכפתור ואת הקישור בדף פתיחת המשרד, בלי שום שינוי אחר
   (למשל אם הסוד ב-Supabase פג ועוד לא הוחלף - docs/native-apps.md). */
window.SHUK_APPLE_SIGNIN = true;

(function () {
  if (window.SHUK_APPLE_SIGNIN !== true) return;

  var SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
  var FAILED = 'ההתחברות עם Apple נכשלה: אפשר לנסות שוב, או להיכנס עם אימייל וסיסמה.';

  function client() {
    if (!window.supabase || !window.supabase.createClient) return null;
    return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }

  function redirectTo() {
    if (location.pathname.indexOf('developer-signup') !== -1) return location.origin + '/developer-crm';
    return location.origin + '/' + String(location.pathname || '/').replace(/^\/+/, '');
  }

  // רושם גם את הספק: הדף שחוזרים אליו מנסח את הודעת השגיאה לפי
  // AuthReturn.readError().provider. בלי AuthReturn - רישום ישיר.
  function remember() {
    if (!window.AuthReturn || !window.AuthReturn.remember) {
      try { sessionStorage.setItem('shuk_oauth_provider', 'apple'); } catch (e) {}
      return;
    }
    if (location.pathname.indexOf('developer-signup') !== -1) window.AuthReturn.remember('/developer-crm', 'apple');
    else window.AuthReturn.remember(undefined, 'apple');
  }

  function showError(text) {
    var ids = ['loginError', 'lgMsg', 'csmLoginMsg', 'feedback'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el) continue;
      el.textContent = text;
      if (ids[i] === 'feedback') el.style.color = 'var(--red)';
    }
  }

  function resetButton(btn, idle) {
    btn.disabled = false;
    var label = btn.querySelector('.al-label');
    if (label) label.textContent = idle;
  }

  // חזרה עם שגיאה: ההודעה עצמה של הדף ("ההתחברות עם Apple בוטלה", לפי
  // AuthReturn.readError().provider). כאן רק מחזירים את הכפתור למצב רגיל.
  function paintReturn() {
    var provider = '';
    try { provider = sessionStorage.getItem('shuk_oauth_provider') || ''; } catch (e) {}
    if (provider !== 'apple') return;
    var code = '';
    var desc = '';
    try {
      var q = new URLSearchParams(location.search);
      code = q.get('error') || q.get('error_code') || '';
      desc = q.get('error_description') || '';
    } catch (e3) { return; }
    if (!code && !desc) return;
    var buttons = document.querySelectorAll('.auth-apple');
    for (var i = 0; i < buttons.length; i++) {
      var label = buttons[i].querySelector('.al-label');
      var idle = (label && label.getAttribute('data-idle')) || 'התחברות עם Apple';
      resetButton(buttons[i], idle);
    }
  }

  var LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16.37 12.73c-.03-2.65 2.17-3.93 2.27-3.99-1.24-1.81-3.16-2.06-3.84-2.08-1.63-.17-3.19.96-4.02.96-.83 0-2.11-.94-3.47-.91-1.78.03-3.43 1.04-4.35 2.63-1.86 3.22-.47 7.98 1.33 10.6.89 1.28 1.94 2.71 3.32 2.66 1.34-.05 1.84-.86 3.46-.86 1.61 0 2.07.86 3.47.83 1.44-.02 2.35-1.3 3.22-2.59 1.02-1.48 1.43-2.92 1.45-3-.03-.01-2.78-1.07-2.84-4.25zM13.74 4.98c.73-.89 1.23-2.12 1.09-3.35-1.06.04-2.34.71-3.1 1.59-.68.78-1.27 2.04-1.11 3.24 1.18.09 2.39-.6 3.12-1.48z"/></svg>';
  var NOTE = 'נכנסים באותה דרך שבה נפתח החשבון. Apple עם אימייל אחר פותח חשבון חדש.';

  function mountOne(google) {
    if (!google || google.getAttribute('data-apple-mounted') === '1') return;
    google.setAttribute('data-apple-mounted', '1');
    var gl = google.querySelector('.gl-label');
    var signup = gl && String(gl.textContent || '').indexOf('הרשמה') === 0;
    var idle = signup ? 'הרשמה עם Apple' : 'התחברות עם Apple';
    var btn = document.createElement('button');
    btn.type = 'button';
    // המראה של כפתור Google באותו דף (לבן עם מסגרת ולוגו, כמו שהומלץ
    // ב-22.12.2026: שחור מלא היה הבולט ביותר בכרטיס, ולחיצה בטעות של מי
    // שנרשם/ה עם Google פותחת חשבון ריק). לכן לוקחים את ה-class שלו, כולל hover
    // ו-focus. בלי auth-google: native-bridge.js מזהה לפיו כפתור Google ומחליף
    // את התווית - בדף שמשתמש בו, ה-CSS שלו כולל גם את .auth-apple.
    btn.className = String(google.className || '').replace(/\bauth-google\b/, '').trim() + ' auth-apple';
    btn.style.marginTop = '10px';
    btn.insertAdjacentHTML('afterbegin', LOGO);
    var span = document.createElement('span');
    span.className = 'al-label';
    span.setAttribute('data-idle', idle);
    span.textContent = idle;
    btn.appendChild(span);
    btn.addEventListener('click', function () {
      var sb = client();
      if (!sb) {
        showError(FAILED);
        return;
      }
      btn.disabled = true;
      span.textContent = 'מעבירים ל-Apple…';
      remember();
      sb.auth.signInWithOAuth({
        provider: 'apple',
        options: { redirectTo: redirectTo() },
      }).then(function (result) {
        if (result && result.error) {
          resetButton(btn, idle);
          showError(FAILED);
        }
      }).catch(function () {
        resetButton(btn, idle);
        showError(FAILED);
      });
    });
    google.insertAdjacentElement('afterend', btn);
    // שורת עזר בכניסה בלבד: בהרשמה חשבון חדש הוא מה שמבקשים.
    if (signup) return;
    var note = document.createElement('p');
    note.className = 'auth-apple-note';
    note.style.cssText = 'margin:8px 0 0;font-size:.8rem;line-height:1.5;color:var(--ink-soft,#565C63)';
    note.textContent = NOTE;
    btn.insertAdjacentElement('afterend', note);
  }

  function mount() {
    var ids = ['googleLoginBtn', 'googleBtn', 'csmGoogle'];
    for (var i = 0; i < ids.length; i++) mountOne(document.getElementById(ids[i]));
    // קישור "הצטרפות מהירה עם Apple" בדף שאין בו OAuth משלו (agency-signup):
    // הוא מוביל ל-CRM, ושם הכפתור עצמו. מוסתר ב-HTML עד שהדגל דולק.
    var links = document.querySelectorAll('[data-apple-link]');
    for (var j = 0; j < links.length; j++) links[j].hidden = false;
    // שורה שמזכירה רק את Google מקבלת נוסח עם Apple, רק כשהכפתור באמת מוצג.
    var hints = document.querySelectorAll('[data-apple-text]');
    for (var k = 0; k < hints.length; k++) hints[k].textContent = hints[k].getAttribute('data-apple-text');
    paintReturn();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
