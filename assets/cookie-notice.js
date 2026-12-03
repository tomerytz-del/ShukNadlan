/* ==========================================================================
   הודעת העוגיות — רצועה בתחתית המסך בביקור הראשון
   --------------------------------------------------------------------------
   האתר מודד ומפרסם (GA4, הפיקסל של Meta, מזהי לחיצה — ראו `privacy.html`),
   והרצועה הזו אומרת את זה לגולש/ת ברגע הכניסה ומפנה למדיניות. היא **הודעה
   ולא שער הסכמה**: היא אינה חוסמת את GTM ואינה משנה מה נמדד. מי שירצה
   להפוך אותה לשער (לא לטעון תגיות עד "הבנתי") משנה את קטע ה-GTM בכל דף,
   וזו החלטה אחרת לגמרי.

   **נטען רק למי שעוד לא אישר/ה.** `events.js` בודק את המפתח ב-localStorage
   ומזריק את הקובץ הזה רק כשהוא חסר, כך שגולש/ת חוזר/ת אינו/ה משלם/ת עליו
   בקשה. דף ציבורי שאינו טוען את `events.js` (‏`agency-signup.html`) נושא
   תגית משלו.

   **רצועה ולא חלון:** היא אינה חוסמת את הדף ואינה תופסת פוקוס. בדף הבית
   הכפתור לגבריאלה חייב להישאר גלוי במסך הראשון בטלפון (הסקיל `home-page`),
   ולכן הגובה שלה נמדד ב-320×568.
   ========================================================================== */
(function(){
  'use strict';

  var KEY = 'shukCookieNotice';

  /* localStorage, ועוגייה כגיבוי: כשהאחסון חסום (חלק מהגלישות הפרטיות) הרצועה
     הייתה חוזרת בכל דף. העוגייה עצמה היא של האתר ואינה מזהה את הגולש/ת. */
  function seen(){
    try { if (window.localStorage.getItem(KEY)) return true; } catch (e) {}
    return document.cookie.indexOf(KEY + '=1') !== -1;
  }

  function remember(){
    try { window.localStorage.setItem(KEY, String(Date.now())); return; } catch (e) {}
    try { document.cookie = KEY + '=1; max-age=31536000; path=/; SameSite=Lax'; } catch (e) {}
  }

  if (window.shukCookieNoticeLoaded || seen()) return;
  window.shukCookieNoticeLoaded = true;

  /* ‏`html body` לפני כל כלל, ומידות ב-px: הרצועה חיה בתוך דפים שה-CSS
     שלהם קובע גודל ל-`p` ול-`button`, ו-`design-system.css` נטען אחריהם. */
  var CSS = [
    'html body .shuk-cookie{position:fixed;z-index:2147482990;inset-inline:0;bottom:0;',
    '  display:flex;align-items:center;justify-content:center;gap:12px;',
    '  padding:8px 12px calc(8px + env(safe-area-inset-bottom,0px));direction:rtl;',
    '  background:#fff;color:#0d1b3d;border-top:1px solid #d9dfec;',
    '  box-shadow:0 -6px 22px rgba(13,27,61,.14);',
    '  font-family:Heebo,system-ui,-apple-system,sans-serif}',
    'html body .shuk-cookie .shuk-cookie__text{margin:0;padding:0;flex:1 1 0;min-width:0;max-width:760px;',
    '  font-size:12.5px;line-height:1.4;font-weight:400;color:#0d1b3d;text-align:start}',
    'html body .shuk-cookie .shuk-cookie__text a{color:#0e2a6b;font-weight:700;text-decoration:underline}',
    'html body .shuk-cookie .shuk-cookie__ok{flex:0 0 auto;min-height:40px;margin:0;padding:0 14px;border:0;',
    '  border-radius:10px;background:#0d1b3d;color:#fff;font-family:inherit;font-size:13px;',
    '  font-weight:700;line-height:1;cursor:pointer;white-space:nowrap}',
    'html body .shuk-cookie .shuk-cookie__ok:focus-visible{outline:3px solid #f5b301;outline-offset:2px}',
    '@media (min-width:700px){html body .shuk-cookie .shuk-cookie__text{font-size:14px;flex:0 1 auto}}',
    '@media print{html body .shuk-cookie{display:none}}',
    /* כל מה שצף בתחתית המסך עולה מעל הרצועה כל עוד היא מוצגת: כפתור
       הנגישות והחלונית שלו, הבועה והחלונית של גבריאלה, סרגל הקשר ובועת
       הוואטסאפ בדף הנכס, ורצועת ההתקנה. `margin-bottom` על אלמנט `fixed`
       שמעוגן ב-`bottom` מרים אותו **בנוסף** ל-`bottom` שלו, ולכן אינו
       מתנגש בשרשרת המשתנים שכבר קובעת אותו (`--a11y-bottom`,
       `--gw-bottom` על תנאיו, `sticky-on`). כפתור צף חדש מצטרף לרשימה. */
    '.a11y-fab,.a11y-hide,.a11y-panel,#gabW .gw-bubble,#gabW .gw-tip,#gabW .gw-panel,',
    '.sticky-bar,.ss-dock,.wa-bubble,.toast,.shuk-pwa{margin-bottom:var(--shuk-cookie-h,0px)!important}'
  ].join('');

  function show(){
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    var bar = document.createElement('div');
    bar.className = 'shuk-cookie';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'הודעה על שימוש בעוגיות');

    var text = document.createElement('p');
    text.className = 'shuk-cookie__text';
    text.appendChild(document.createTextNode(
      'האתר משתמש בעוגיות ובמזהי פרסום למדידה ולהתאמת פרסום. ' +
      'המשך השימוש באתר מהווה הסכמה לכך. פרטים ב'));
    var link = document.createElement('a');
    link.href = '/privacy';
    link.textContent = 'מדיניות הפרטיות';
    text.appendChild(link);
    text.appendChild(document.createTextNode('.'));

    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'shuk-cookie__ok';
    ok.textContent = 'הבנתי, תודה';
    /* גובה הרצועה כמשתנה על body. נכתב רק כשהוא משתנה: המשתנה עובר
       בירושה, וכתיבה שלו מחשבת מחדש את הסגנון של כל הדף. */
    var height = 0;
    function measure(){
      var h = bar.offsetHeight;
      if (h === height) return;
      height = h;
      document.body.style.setProperty('--shuk-cookie-h', h + 'px');
    }
    var watcher = window.ResizeObserver ? new ResizeObserver(measure) : null;

    ok.addEventListener('click', function(){
      remember();
      if (watcher) watcher.disconnect();
      document.body.style.removeProperty('--shuk-cookie-h');
      bar.remove();
      /* גם הסגנון: כלל ה-margin-bottom שלו עם !important דורס margin קיים של הכפתורים הצפים */
      style.remove();
    });

    bar.appendChild(text);
    bar.appendChild(ok);
    document.body.appendChild(bar);
    measure();
    if (watcher) watcher.observe(bar);
  }

  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show);
})();
