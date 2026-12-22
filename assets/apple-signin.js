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
    return location.origin + location.pathname;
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

  function mountOne(google) {
    if (!google || google.getAttribute('data-apple-mounted') === '1') return;
    google.setAttribute('data-apple-mounted', '1');
    var idle = 'התחברות עם Apple';
    var gl = google.querySelector('.gl-label');
    if (gl && String(gl.textContent || '').indexOf('הרשמה') === 0) idle = 'הרשמה עם Apple';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-block auth-apple';
    btn.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:10px;width:100%;margin:8px 0 0;background:#000;color:#fff;border:1.5px solid #000;border-radius:12px;padding:14px 20px;font:inherit;font-weight:700;cursor:pointer';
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
    if (google.insertAdjacentElement) google.insertAdjacentElement('afterend', btn);
  }

  function mount() {
    var ids = ['googleLoginBtn', 'googleBtn', 'csmGoogle'];
    for (var i = 0; i < ids.length; i++) mountOne(document.getElementById(ids[i]));
    // קישור "הצטרפות מהירה עם Apple" בדף שאין בו OAuth משלו (agency-signup):
    // הוא מוביל ל-CRM, ושם הכפתור עצמו. מוסתר ב-HTML עד שהדגל דולק.
    var links = document.querySelectorAll('[data-apple-link]');
    for (var j = 0; j < links.length; j++) links[j].hidden = false;
    paintReturn();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
