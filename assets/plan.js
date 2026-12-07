/* ============================================================================
   דף הבדיקה התכנונית - plan.html?k=<קישור>
   ----------------------------------------------------------------------------
   גבריאלה שולחת את הקישור כשהיא לא יכולה לענות מהשרת: GovMap מותר מצד
   הלקוח בלבד (מפ"י). כאן הבדיקה רצה מיד בדפדפן - בלי כניסה ובלי ה-CRM, שטעינה
   שלו לקחה זמן וסוכנים נטשו באמצע (22.10.2026).

     1. GovMap מתחיל להיטען מיד, במקביל לשאלה על הקישור
     2. planning-link (‏open) - הכתובת או הגוש/חלקה של הקישור
     3. GovmapLookup.addressRecord - אותה רשומה כמו בהשלמה ב-CRM
     4. התוצאה מוצגת, ונשלחת ל-planning-link (‏complete): נשמרת לגבריאלה
        ויוצאת לסוכן/ת בוואטסאפ

   ‏docs/govmap.md, "דף הבדיקה".
   ========================================================================== */
(function(){
  'use strict';

  const SUPABASE_URL = 'https://obookujgolazrwycsiyn.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx';
  const FN_URL = SUPABASE_URL + '/functions/v1/planning-link';
  const K = (new URLSearchParams(location.search).get('k') || '').trim();
  const app = document.getElementById('app');

  function esc(s){ return escapeHtml(s == null ? '' : String(s)); }

  async function call(action, payload){
    const res = await fetch(FN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(Object.assign({ action, k: K }, payload || {})),
    });
    let data = {};
    try { data = await res.json(); } catch(_){ /* גוף ריק */ }
    if (!res.ok || data.error) {
      const err = new Error(data.message || data.error || ('HTTP ' + res.status));
      err.userMessage = data.message || '';
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function label(l){
    if (l.street && l.house_number) return l.street + ' ' + l.house_number + (l.city ? ', ' + l.city : '');
    return 'גוש ' + l.gush + ' חלקה ' + l.helka;
  }

  function showError(title, text, retry){
    app.innerHTML = '<div class="card"><h1>' + esc(title) + '</h1><p class="sub">' + esc(text) + '</p>' +
      (retry ? '<button class="btn" id="retry" type="button">לנסות שוב</button>' : '') + '</div>';
    if (retry) document.getElementById('retry').addEventListener('click', run);
  }

  const STAGE = { approved: 'מאושרת', deposited: 'בהפקדה', notice: 'הודעה לפי סעיף 77-78' };
  const MAVAT_RE = /^https:\/\/mavat\.iplan\.gov\.il\/[A-Za-z0-9\/]+$/;

  /* הסיכום כאן מגיע או מהדפדפן (‏addressRecord) או מהשרת (‏result של קישור
     שכבר נענה) - ובשני המקרים כל ערך עובר esc, וקישור יוצא רק למבא"ת. */
  /* "לא נמצא" הוא שלושה מצבים שונים (‏addressRecordWhy ב-govmap.js), ולכל אחד
     נוסח משלו: עד 18.11.2026 כולם אמרו "GovMap לא מצא את הכתובת", גם כשהכתובת
     נמצאה והנקודה שלה נפלה בין שתי חלקות. סיבה לא מוכרת (קישור ישן) - הנוסח הכללי. */
  const HAS_PARCEL = 'אם הגוש והחלקה ידועים, שלח/י אותם לגבריאלה בוואטסאפ והיא תבדוק לפיהם.';
  function notFoundText(link, reason){
    const byAddress = !!(link.street && link.house_number);
    if (reason === 'ambiguous_parcel' && byAddress) {
      return 'הכתובת נמצאה ב-GovMap, אבל הנקודה שלה יושבת בין שתי חלקות ולכן לא ניחשנו לאיזו מהן היא שייכת. ' + HAS_PARCEL;
    }
    if (reason === 'no_parcel_at_point' || reason === 'ambiguous_parcel') {
      return byAddress
        ? 'הכתובת נמצאה ב-GovMap, אבל בנקודה שלה אין חלקה רשומה (למשל כתובת על דרך או בשטח שאינו מוסדר). ' + HAS_PARCEL
        : 'החלקה נמצאה בחיפוש של GovMap, אבל שכבת החלקות לא החזירה אותה בנקודה שלה. אם הכתובת ידועה, שלח/י אותה לגבריאלה בוואטסאפ והיא תבדוק לפיה.';
    }
    if (reason === 'no_parcel') {
      return 'GovMap לא מצא גוש וחלקה כאלה. כדאי לבדוק את המספרים ולשלוח אותם שוב לגבריאלה בוואטסאפ.';
    }
    // קישור של גוש/חלקה שנענה לפני שהסיבה נשמרה: לא יודעים איזה שלב נפל, ולא טוענים
    if (!byAddress) {
      return 'GovMap לא החזיר מידע על הגוש והחלקה האלה. כדאי לבדוק את המספרים, או לבקש מגבריאלה קישור חדש.';
    }
    // 'no_address', וגם קישור של כתובת שנענה לפני שהסיבה נשמרה
    return 'GovMap לא מצא את הכתובת בשכבת הכתובות. ' + HAS_PARCEL;
  }

  function render(link, s, reason){
    if (!s) {
      app.innerHTML = '<div class="card"><h1>' + esc(label(link)) + '</h1>' +
        '<p class="sub">' + esc(notFoundText(link, reason)) + '</p></div>';
      return;
    }
    shareState = { link, s, text: shareText(link, s) };
    const facts = [];
    if (s.gush && s.helka) facts.push(['גוש ' + s.gush + ' חלקה ' + s.helka, 'גוש וחלקה']);
    if (s.area_sqm) facts.push([Number(s.area_sqm).toLocaleString('he-IL') + ' מ"ר', 'שטח רשום']);
    if (s.parcel_status) facts.push([s.parcel_status, 'סטטוס']);
    if (s.neighborhood) facts.push([s.neighborhood, 'שכונה']);
    if (s.ownership && s.ownership.type) {
      facts.push([s.ownership.type + (s.ownership.mixed_units ? ' (מעורבת ביחידות)' : ''), 'בעלות בטאבו']);
    }
    const plans = (s.plans || []).map(p =>
      '<div class="plan"><div class="plan-num">' + esc(p.number) + (p.name ? ' · ' + esc(p.name) : '') + '</div>' +
      '<div class="plan-meta">' + esc([p.notice ? STAGE.notice : p.kind, !p.notice && p.stage ? STAGE[p.stage] : '',
        p.designation ? 'ייעוד: ' + p.designation : ''].filter(Boolean).join(' · ')) + '</div>' +
      (p.url && MAVAT_RE.test(p.url) ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">התוכנית במבא"ת</a>' : '') +
      '</div>').join('');
    const detailed = (s.detailed || []).map(n =>
      '<div class="plan"><div class="plan-num">' + esc(n) + '</div><div class="plan-meta">תוכנית מפורטת</div></div>').join('');
    app.innerHTML =
      '<div class="card"><h1>' + esc(label(link)) + '</h1>' +
      (s.pin_source === 'parcel' && link.street && link.house_number ? '<p class="sub">הכתובת אינה בשכבת הכתובות - המידע לפי הגוש והחלקה.</p>' : '') +
      '<div class="facts">' + facts.map(f => '<div class="fact"><b>' + esc(f[0]) + '</b><span>' + esc(f[1]) + '</span></div>').join('') +
      '<div class="fact wide"><b>' + esc(s.designation || 'לא נמצא בשכבות') + '</b><span>ייעוד קרקע</span></div></div>' +
      ((s.plans || []).some(p => p.notice)
        ? '<div class="notice">יש הודעה לפי סעיף 77-78: ייתכנו מגבלות על היתרים באזור עד שהתוכנית תאושר או תבוטל.</div>' : '') +
      (s.ownership && s.ownership.type === 'מדינה'
        ? '<div class="notice">קרקע מדינה: בדרך כלל בניהול רמ"י ומוחכרת ולא נמכרת - העברה עשויה לדרוש הסכמת רמ"י, ' +
          'ולפעמים דמי היתר. כדאי לבדוק בנסח טאבו.</div>' : '') +
      '</div>' +
      ((plans || detailed) ? '<div class="card"><p class="sec-title">תוכניות החלות במקום</p>' + detailed + plans + '</div>' : '') +
      sheetHtml(link, s) +
      actionsHtml(shareState.text) +
      '<p class="note">המידע כללי, מבוסס על GovMap (המרכז למיפוי ישראל) ומבא"ת, ואינו תחליף לבדיקה מול הוועדה המקומית לתכנון ובנייה. ' +
      (s.ownership ? 'סוג הבעלות מפנקסי המקרקעין' + (s.ownership.as_of ? ' (נכון ל-' + esc(s.ownership.as_of) + ')' : '') +
        ' ואינו קובע זכות משפטית. ' : '') +
      'כל זכויות היוצרים שמורות למרכז למיפוי ישראל.</p>';
    paintCalc();
  }

  /* ---------- שיתוף והורדה ----------
     הטקסט הוא אותו סיכום של ההודעה בוואטסאפ (‏summary.ts), **בלי הקישור לדף**:
     הקישור אישי לסוכן/ת, ואין סיבה שיגיע ללקוח/ה. ה-disclaimer נוסע תמיד. */
  let shareState = null;

  function shareText(link, s){
    const lines = ['מידע תכנוני - ' + label(link)];
    const parcel = [s.gush && s.helka ? 'גוש ' + s.gush + ' חלקה ' + s.helka : '',
      s.area_sqm ? Number(s.area_sqm).toLocaleString('he-IL') + ' מ"ר' : '', s.parcel_status || '']
      .filter(Boolean).join(' · ');
    if (parcel) lines.push(parcel);
    lines.push('ייעוד: ' + (s.designation || 'לא נמצא בשכבות'));
    if (s.ownership && s.ownership.type) lines.push('בעלות בטאבו: ' + s.ownership.type);
    const plans = (s.detailed || []).slice(0, 3).map(n => '• ' + n + ' (תוכנית מפורטת)')
      .concat((s.plans || []).map(p => '• ' + p.number + (p.name ? ' ' + p.name : '') +
        (p.notice ? ' (הודעה לפי סעיף 77-78)' : p.stage && STAGE[p.stage] ? ' (' + STAGE[p.stage] + ')' : '') +
        (p.url && MAVAT_RE.test(p.url) ? '\n  ' + p.url : '')));
    if (plans.length) lines.push('', 'תוכניות:', ...plans);
    if ((s.plans || []).some(p => p.notice)) {
      lines.push('', 'יש הודעה לפי סעיף 77-78: ייתכנו מגבלות על היתרים באזור עד שהתוכנית תאושר או תבוטל.');
    }
    lines.push(...sheetShareLines(link, s));
    lines.push('', 'המידע כללי, מבוסס על GovMap (המרכז למיפוי ישראל) ומבא"ת, ואינו תחליף לבדיקה מול הוועדה המקומית לתכנון ובנייה.',
      'נבדק ב' + new Date().toLocaleDateString('he-IL') + ' דרך שוק נדל״ן');
    return lines.join('\n');
  }

  function actionsHtml(text){
    const wa = 'https://wa.me/?text=' + encodeURIComponent(text);
    const mail = 'mailto:?subject=' + encodeURIComponent('מידע תכנוני') + '&body=' + encodeURIComponent(text);
    return '<div class="card actions"><p class="sec-title">שיתוף והורדה</p><div class="act-grid">' +
      '<a class="act act-wa" data-share href="' + esc(wa) + '" target="_blank" rel="noopener">שיתוף בוואטסאפ</a>' +
      (navigator.share ? '<button class="act" type="button" data-act="share">שיתוף…</button>' : '') +
      '<button class="act" type="button" data-act="copy">העתקה</button>' +
      '<a class="act" data-share href="' + esc(mail) + '">שליחה במייל</a>' +
      '<button class="act" type="button" data-act="pdf">הורדה כ-PDF</button>' +
      '<button class="act" type="button" data-act="txt">הורדה כקובץ טקסט</button>' +
      '</div><p class="act-msg" id="actMsg" role="status"></p></div>';
  }

  function fileName(link){
    return ('מידע-תכנוני-' + label(link)).replace(/[\\/:*?"<>|,]+/g, ' ').replace(/\s+/g, '-').slice(0, 80);
  }

  function actMsg(t){
    const el = document.getElementById('actMsg');
    if (el) el.textContent = t;
  }

  app.addEventListener('click', async function(e){
    const btn = e.target.closest('[data-act]');
    if (!btn || !shareState) return;
    const { link, text } = shareState;
    const act = btn.getAttribute('data-act');
    if (act === 'sheet-pick') {
      const input = document.getElementById('sheetFile');
      if (input) input.click();
    } else if (act === 'built-save') {
      saveBuilt(btn);
    } else if (act === 'share') {
      try { await navigator.share({ title: 'מידע תכנוני - ' + label(link), text }); }
      catch(_){ /* בוטל */ }
    } else if (act === 'copy') {
      try { await navigator.clipboard.writeText(text); actMsg('הועתק. אפשר להדביק בכל מקום.'); }
      catch(_){ actMsg('ההעתקה לא הצליחה בדפדפן הזה - אפשר לסמן את הטקסט ולהעתיק ידנית.'); }
    } else if (act === 'pdf') {
      // ‏"שמירה כ-PDF" בחלון ההדפסה - עובד במחשב ובטלפון, בלי ספרייה
      const prev = document.title;
      document.title = fileName(link);
      window.print();
      setTimeout(() => { document.title = prev; }, 1000);
    } else if (act === 'txt') {
      const url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a');
      // שם באנגלית: דפדפנים מוחקים שם עברי בהורדת blob ומורידים "download" (נבדק ב-Chromium)
      const id = shareState.s && shareState.s.gush && shareState.s.helka
        ? shareState.s.gush + '-' + shareState.s.helka : new Date().toISOString().slice(0, 10);
      a.href = url; a.download = 'planning-' + id + '.txt';
      document.body.appendChild(a); a.click();
      // הסרה מיידית אחרי click מוחקת את שם הקובץ בחלק מהדפדפנים ("download")
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
      actMsg('הקובץ ירד.');
    }
  });

  /* ---------- זכויות בנייה מדף מידע תכנוני ----------
     הסוכן/ת מפיק/ה את הדף באתר הוועדה ומעלה/ה את ה-PDF. הקובץ נקרא **כאן,
     בדפדפן** (‏pdf.js שבאתר, ‏PlanningSheet.parse) - לשרת יוצאים רק השדות,
     והוא בודק שהדף שייך לחלקה של הקישור (‏planning-link, הפעולה sheet).

     מה שהדף לא אמר מוצג "לא חולץ", ולא מנוחש. ערך שהדף מפנה בו לתשריט מסומן:
     במשה שרת 2 הדף כותב קו בניין קדמי 3 מ', והתשריט קובע 0.

     כרגע עפולה בלבד: זה המבנה היחיד שהליבה מכירה. ‏docs/govmap.md. */
  const PS = window.PlanningSheet || null;   // עותק ישן של plan.html במטמון - בלי הליבה
  const PDF_BASE = '/vendor/pdfjs-dist@6.5.438/';
  const UP_SITE = 'https://up.intertown.co.il/afl/public';
  const MAX_PDF = 15 * 1024 * 1024, MAX_PAGES = 40, STALE_DAYS = 90;
  let sheetOn = false;   // השרת מכיר את הפעולה sheet, והתוצאה של הקישור כבר שמורה
  let saved = null;      // { sheet, built_main, built_service, saved_at }
  let draft = null;      // מה שהוקלד במחשבון: { area, main, service } כמחרוזות

  /* תשובה של open/complete/sheet. שרת מלפני המיגרציה אינו מחזיר את המפתח, ואז
     החלק הזה של הדף פשוט אינו מוצג. */
  function takeSheet(res){
    if (!res || !('sheet' in res)) return;
    sheetOn = true;
    saved = res.sheet && res.sheet.sheet ? res.sheet : null;
    draft = null;
  }

  const RIGHT_ROWS = [
    ['total', 'סה"כ שטחי בנייה'], ['main_total', 'שטח עיקרי'], ['main_above', 'עיקרי - על קרקעי'],
    ['main_below', 'עיקרי - תת קרקעי'], ['service_total', 'שטחי שירות'], ['service_above', 'שירות - על קרקעי'],
    ['service_below', 'שירות - תת קרקעי'], ['coverage', 'תכסית'], ['units_per_dunam', 'יחידות דיור לדונם'],
    ['floors', 'מספר קומות'], ['floors_above', 'קומות מעל מפלס הכניסה'], ['floors_below', 'קומות מתחת למפלס הכניסה'],
    ['height', 'גובה מבנה'], ['setback_front', 'קו בניין קדמי'], ['setback_rear', 'קו בניין אחורי'],
    ['setback_side', 'קו בניין צדדי'], ['setback_side_right', 'קו בניין צדדי ימני'],
    ['setback_side_left', 'קו בניין צדדי שמאלי'], ['min_lot', 'גודל מגרש מינימלי'],
  ];
  const RIGHT_UNIT = { pct: '%', sqm: ' מ"ר', m: " מ'", units: ' יח"ד', floors: ' קומות' };

  function fmt(n){ return Number(n).toLocaleString('he-IL', { maximumFractionDigits: 2 }); }
  function heDate(iso){ const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '.' + m[2] + '.' + m[1] : ''; }

  /* ערך של שורה כטקסט: מספר עם יחידה, שני ערכים שהתוכניות חלוקות בהם, או הנוסח שבדף */
  function rightValue(r){
    const u = RIGHT_UNIT[r.unit] || '';
    if (r.value != null) return fmt(r.value) + u;
    if (r.options && r.options.length) return r.options.map(o => fmt(o.value) + u + (o.plan ? ' (' + o.plan + ')' : '')).join(' או ');
    return r.text || '';
  }
  function rightNotes(r){
    return [
      r.options && r.options.length ? 'התוכניות חלוקות, ולכן לא נבחר ערך' : (r.plan ? 'מתוכנית ' + r.plan : ''),
      r.note || '',
      r.perTashrit ? 'הדף מפנה לתשריט - הערך בפועל לפי התשריט' : '',
      r.more ? 'יש הוראות נוספות בדף המידע' : '',
    ].filter(Boolean);
  }
  /* השורות שמוצגות: מה שחולץ, ועוד שדה מרכזי שהדף לא נתן ("לא חולץ") */
  function rightRows(sheet){
    const rights = sheet.rights || {}, missing = sheet.missing || [];
    return RIGHT_ROWS.map(([key, label]) => rights[key] ? { label, r: rights[key] }
      : missing.indexOf(key) !== -1 ? { label, r: null } : null).filter(Boolean);
  }

  function sheetAllowed(link, s){
    return !!(sheetOn && PS && s && s.gush && s.helka && (!link.city || /עפולה/.test(link.city)));
  }
  function sheetIsStale(sheet){
    const t = sheet.issued ? Date.parse(sheet.issued) : NaN;
    return isFinite(t) && Date.now() - t > STALE_DAYS * 86400000;
  }

  function uploadHtml(replace){
    return '<div class="sheet-up">' +
      '<input type="file" id="sheetFile" accept="application/pdf,.pdf" hidden>' +
      '<button class="' + (replace ? 'act' : 'btn') + '" type="button" data-act="sheet-pick">' +
      (replace ? 'העלאת דף מידע עדכני' : 'העלאת דף מידע תכנוני (PDF)') + '</button>' +
      '<p class="act-msg" id="sheetMsg" role="status"></p></div>';
  }

  function sheetHtml(link, s){
    if (!sheetAllowed(link, s)) return '';
    if (!saved) {
      return '<div class="card sheet-card"><p class="sec-title">זכויות בנייה</p>' +
        '<p class="sub">כדי לראות אחוזי בנייה, תכסית, קומות וקווי בניין - מעלים את דף המידע התכנוני של החלקה, ואנחנו קוראים ממנו את הזכויות.</p>' +
        '<details class="how"><summary>איך מפיקים את הדף?</summary><ol>' +
        '<li>נכנסים ל<a href="' + UP_SITE + '" target="_blank" rel="noopener">אתר המידע התכנוני של עיריית עפולה</a>.</li>' +
        '<li>מחפשים את גוש ' + esc(s.gush) + ' חלקה ' + esc(s.helka) + '.</li>' +
        '<li>בוחרים "דף מידע תכנוני", ושומרים את הקובץ כ-PDF.</li>' +
        '<li>חוזרים לכאן ומעלים את הקובץ.</li></ol></details>' +
        uploadHtml(false) +
        '<p class="note">כרגע לחלקות בעפולה. הקובץ נקרא בדפדפן שלך ואינו נשמר אצלנו - נשמרים רק נתוני הזכויות.</p></div>';
    }
    const sh = saved.sheet, land = sh.land || {}, flags = sh.flags || [];
    const rows = rightRows(sh).map(({ label, r }) =>
      '<div class="right' + (r && r.value == null ? ' wide' : '') + '"><span class="right-l">' + esc(label) + '</span>' +
      (r ? '<b class="right-v">' + esc(rightValue(r)) + '</b>' : '<b class="right-v miss">לא חולץ</b>') +
      (r && rightNotes(r).length ? '<span class="right-n">' + esc(rightNotes(r).join(' · ')) + '</span>' : '') +
      '</div>').join('');
    const head = [land.zoning ? 'ייעוד: ' + land.zoning : '', land.lot ? 'מגרש ' + land.lot : '',
      land.lotArea ? 'שטח מגרש ' + fmt(land.lotArea) + ' מ"ר' : '', land.plan ? 'תוכנית ' + land.plan : ''].filter(Boolean).join(' · ');
    const deposited = (sh.deposited || []).map(p => p.plan).filter(Boolean);
    return '<div class="card sheet-card"><p class="sec-title">זכויות בנייה</p>' +
      '<p class="sub">מדף המידע התכנוני' + (sh.issued ? ' שהופק ב-' + esc(heDate(sh.issued)) : '') + '</p>' +
      (head ? '<p class="sub">' + esc(head) + '</p>' : '') +
      (sheetIsStale(sh) ? '<div class="notice">הדף הופק לפני יותר מ-' + STALE_DAYS + ' יום. תוכניות משתנות - כדאי להפיק דף עדכני.</div>' : '') +
      '<div class="rights">' + (rows || '<p class="sub">לא חולצו זכויות מהדף הזה.</p>') + '</div>' +
      (flags.indexOf('sum_mismatch') !== -1 ? '<div class="notice">בדף, העיקרי ועוד השירות אינם שווים לסה"כ. כדאי לוודא מול הוועדה איזה מספר קובע.</div>' : '') +
      (deposited.length ? '<div class="notice">לפי הדף יש תוכניות בהפקדה: ' + esc(deposited.join(', ')) + '. הן עשויות לשנות את הזכויות.</div>' : '') +
      ((sh.comprehensive || []).length ? '<p class="note">תוכנית כוללנית: ' + esc(sh.comprehensive.join(', ')) + '</p>' : '') +
      (flags.indexOf('plans_unread') !== -1 ? '<p class="note">רשימת התוכניות שבדף לא נקראה מהקובץ הזה.</p>' : '') +
      '</div>' + calcHtml(s) +
      '<div class="card sheet-card sheet-replace">' + uploadHtml(true) +
      '<p class="note">זכויות הבנייה נקראו מדף המידע שהועלה, כפי שהפיקה אותו הוועדה. הן אינן תחליף לדף מידע עדכני, לתשריט ולבדיקה מול הוועדה המקומית.</p></div>';
  }

  /* ---------- המחשבון ----------
     השטח המותר = האחוז מהדף כפול שטח המגרש. שטח המגרש מגיע מהדף כשהוא חלקה
     אחת; מגרש של כמה חלקות (עפ/מק/22/302: 21 חלקות) אינו השטח של החלקה שנבדקה,
     ואז ברירת המחדל היא השטח הרשום - והסוכן/ת יכול/ה לשנות. */
  function calcDefaults(s){
    const land = saved.sheet.land || {};
    const one = (land.parcels || []).length === 1 && land.lotArea;
    const area = one ? land.lotArea : (s.area_sqm || land.lotArea || '');
    const str = v => v == null || v === '' ? '' : String(v);
    return { area: str(area), main: str(saved.built_main), service: str(saved.built_service),
      areaFrom: one ? 'שטח המגרש מדף המידע' : s.area_sqm ? 'השטח הרשום של החלקה' : 'שטח המגרש מדף המידע' };
  }

  function calcHtml(s){
    const d = calcDefaults(s);
    if (!draft) draft = { area: d.area, main: d.main, service: d.service };
    const field = (id, label, key) => '<label class="calc-f">' + esc(label) +
      '<input id="' + id + '" data-calc="' + key + '" inputmode="decimal" autocomplete="off" value="' + esc(draft[key]) + '"></label>';
    return '<div class="card sheet-card"><p class="sec-title">כמה נשאר לבנות</p>' +
      '<div class="calc-in">' + field('calcArea', 'שטח המגרש (מ"ר)', 'area') +
      field('calcMain', 'בנוי היום - עיקרי (מ"ר)', 'main') + field('calcService', 'בנוי היום - שירות (מ"ר)', 'service') + '</div>' +
      '<p class="note">' + esc(d.areaFrom) + ', ואפשר לשנות. השטח הבנוי אינו מופיע בדף המידע: לוקחים אותו מהיתר הבנייה או מתיק הבניין.</p>' +
      '<div id="calcOut"></div>' +
      '<button class="act no-print" type="button" data-act="built-save">שמירת השטח הבנוי</button>' +
      '<p class="act-msg" id="calcMsg" role="status"></p></div>';
  }

  function calcResult(){
    if (!saved || !draft || !PS) return null;
    return PS.compute(Object.assign({ ok: true }, saved.sheet),
      { area: draft.area, builtMain: draft.main, builtService: draft.service });
  }

  function paintCalc(){
    const out = document.getElementById('calcOut');
    if (!out) return;
    const c = calcResult();
    if (!c) { out.innerHTML = '<p class="sub">מזינים שטח מגרש כדי לחשב.</p>'; return; }
    const cell = v => v == null ? '<td class="miss">-</td>' : '<td>' + esc(fmt(v)) + '</td>';
    const row = (label, k) => c.allowed[k] == null && c.built[k] == null ? '' :
      '<tr><th>' + label + '</th>' + cell(c.allowed[k]) + cell(c.built[k]) + cell(c.remaining[k]) + '</tr>';
    const rows = row('עיקרי', 'main') + row('שירות', 'service') + row('סה"כ', 'total');
    const extra = [c.coverage != null ? 'תכסית מותרת: ' + fmt(c.coverage) + ' מ"ר' : '',
      c.units != null ? 'יחידות דיור מותרות: ' + fmt(c.units) : ''].filter(Boolean).join(' · ');
    out.innerHTML = (rows
      ? '<table class="calc-t"><thead><tr><th></th><th>מותר</th><th>בנוי</th><th>נשאר</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="note">במ"ר, לפי ' + esc(fmt(c.area)) + ' מ"ר מגרש.</p>'
      : '<p class="sub">בדף אין אחוזי בנייה במספרים, ולכן אין מה לחשב.</p>') +
      (extra ? '<p class="sub">' + esc(extra) + '</p>' : '') +
      (c.over ? '<div class="notice">השטח הבנוי שהוזן גדול מהמותר לפי הדף. כדאי לבדוק את המספרים, או אם חלה על המקום תוכנית נוספת.</div>' : '');
  }

  app.addEventListener('input', function(e){
    const key = e.target.getAttribute && e.target.getAttribute('data-calc');
    if (!key || !draft) return;
    draft[key] = e.target.value.trim();
    paintCalc();
    if (!shareState) return;
    // הסיכום לשיתוף כולל את "נשאר לבנות", ולכן הקישורים מתעדכנים עם ההקלדה
    const text = shareState.text = shareText(shareState.link, shareState.s);
    const wa = app.querySelector('.act-wa'), mail = app.querySelector('a.act[href^="mailto:"]');
    if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(text);
    if (mail) mail.href = 'mailto:?subject=' + encodeURIComponent('מידע תכנוני') + '&body=' + encodeURIComponent(text);
  });

  function setMsg(id, text, bad){
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('bad', !!bad);
  }

  async function saveBuilt(btn){
    const val = v => v === '' ? null : v;
    if ([draft.main, draft.service].some(v => v !== '' && !/^\d{1,7}(\.\d{1,2})?$/.test(v))) {
      setMsg('calcMsg', 'שטח בנוי נכתב במספר בלבד, למשל 120 או 85.5.', true);
      return;
    }
    btn.disabled = true;
    try {
      const res = await call('sheet', { built: { main: val(draft.main), service: val(draft.service) } });
      if (res.sheet && res.sheet.sheet) saved = res.sheet;
      setMsg('calcMsg', 'נשמר. בפעם הבאה שהחלקה תיבדק, המספרים יחכו כאן.');
    } catch(err) {
      console.warn('planning-link built:', err);
      setMsg('calcMsg', err.userMessage || 'השמירה לא הצליחה. נסה/י שוב בעוד רגע.', true);
    }
    btn.disabled = false;
  }

  /* הטקסט כפי ש-pdf.js נותן אותו, בשורות: פריטים באותו גובה הם שורה, מימין
     לשמאל. זו הצורה שהליבה נבדקת מולה (‏scripts/fixtures/planning_sheet/*.pdfjs.txt). */
  async function pdfText(file){
    const lib = await import(PDF_BASE + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDF_BASE + 'pdf.worker.min.mjs';
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = [];
    for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const rows = new Map();
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const y = Math.round(it.transform[5] / 3) * 3;
        if (!rows.has(y)) rows.set(y, []);
        rows.get(y).push({ x: it.transform[4], s: it.str });
      }
      pages.push([...rows.entries()].sort((a, b) => b[0] - a[0])
        .map(([, r]) => r.sort((a, b) => b.x - a.x).map(i => i.s).join(' ')).join('\n'));
    }
    return pages.join('\n\f\n');
  }

  async function uploadSheet(file){
    const { link, s } = shareState;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setMsg('sheetMsg', 'צריך קובץ PDF - הדף כפי שנשמר מאתר הוועדה.', true); return;
    }
    if (file.size > MAX_PDF) { setMsg('sheetMsg', 'הקובץ גדול מדי (עד 15MB).', true); return; }
    setMsg('sheetMsg', 'קוראת את הדף…');
    let rec;
    try {
      rec = PS.parse(await pdfText(file));
    } catch(err) {
      console.warn('planning sheet pdf:', err);
      setMsg('sheetMsg', 'לא הצלחנו לקרוא את הקובץ. כדאי לשמור אותו שוב מאתר הוועדה ולנסות שוב.', true);
      return;
    }
    if (!rec.ok) {
      setMsg('sheetMsg', rec.reason === 'no_text'
        ? 'בקובץ אין טקסט (נראה כמו סריקה או צילום). צריך את ה-PDF שנשמר מאתר הוועדה.'
        : 'לא זיהינו דף מידע תכנוני בקובץ הזה.', true);
      return;
    }
    if (!PS.matchesParcel(rec, s.gush, s.helka)) {
      setMsg('sheetMsg', 'הדף שהועלה שייך לגוש ' + rec.land.gush + (rec.land.parcels && rec.land.parcels.length
        ? ' חלקה ' + rec.land.parcels.slice(0, 6).join(', ') : '') + ', והבדיקה כאן היא על גוש ' + s.gush + ' חלקה ' + s.helka + '. הדף לא צורף.', true);
      return;
    }
    try {
      takeSheet(await call('sheet', { sheet: rec }));
    } catch(err) {
      console.warn('planning-link sheet:', err);
      setMsg('sheetMsg', err.userMessage || 'השמירה לא הצליחה. נסה/י שוב בעוד רגע.', true);
      return;
    }
    render(link, s);
    setMsg('sheetMsg', 'הדף נקרא ונשמר לחלקה.');
  }

  app.addEventListener('change', function(e){
    if (e.target.id !== 'sheetFile' || !shareState) return;
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) uploadSheet(file);
  });

  /* מה שנכנס לשיתוף: הזכויות שחולצו, ומה שנשאר לבנות אם הוזן שטח בנוי */
  function sheetShareLines(link, s){
    if (!saved || !sheetAllowed(link, s)) return [];
    const sh = saved.sheet;
    const rows = rightRows(sh).filter(x => x.r).map(({ label, r }) =>
      '• ' + label + ': ' + rightValue(r) + (r.perTashrit ? ' (הדף מפנה לתשריט)' : ''));
    if (!rows.length) return [];
    const lines = ['', 'זכויות בנייה (דף מידע תכנוני' + (sh.issued ? ' מ-' + heDate(sh.issued) : '') + '):', ...rows];
    const c = calcResult();
    if (c && c.allowed.total != null) {
      lines.push('סה"כ מותר: ' + fmt(c.allowed.total) + ' מ"ר (לפי ' + fmt(c.area) + ' מ"ר מגרש)' +
        (c.remaining.total != null ? ', בנוי ' + fmt(c.built.total) + ', נשאר ' + fmt(c.remaining.total) : ''));
    }
    lines.push('הזכויות מדף המידע שהפיקה הוועדה, ואינן תחליף לדף מידע עדכני ולתשריט.');
    return lines;
  }

  /* אותו סיכום שהשרת שומר (‏summary.ts) - כדי שהדף והוואטסאפ יראו אותו דבר */
  function summarize(r){
    if (!r) return null;
    const plans = (r.govmap_plans || []).slice(0, 8);
    const approved = plans.find(p => p.designation && !p.notice && p.stage === 'approved');
    return {
      gush: r.gush || null, helka: r.helka || null,
      area_sqm: r.parcel_area_sqm || null, parcel_status: r.parcel_status || null,
      designation: r.land_use_designation || (approved ? approved.designation : null),
      neighborhood: r.neighborhood || null, pin_source: r.pin_source || null,
      plans, detailed: (r.applicable_plans || []).map(p => p && p.number).filter(Boolean).slice(0, 8),
    };
  }

  async function run(){
    if (!/^[0-9a-f]{32}$/.test(K)) {
      showError('הקישור אינו תקין', 'בקש/י מגבריאלה בוואטסאפ קישור חדש לבדיקה.');
      return;
    }
    app.innerHTML = '<div class="card state"><div class="spin"></div><p>בודקת את הכתובת ב-GovMap…</p></div>';
    // ‏GovMap ו-proj4 נטענים במקביל לשאלה על הקישור - זה רוב הזמן
    const ready = window.govmapReady ? window.govmapReady().catch(() => null) : Promise.resolve(null);
    let link;
    try {
      const opened = await call('open');
      link = opened.link;
      // דף מידע שכבר הועלה לחלקה. רק לקישור שנענה: עד אז המסד אינו יודע את החלקה
      if (link.done) takeSheet(opened);
    } catch(err) {
      if (err.status === 404 || err.status === 401) {
        showError('הקישור פג תוקף', err.userMessage || 'בקש/י מגבריאלה בוואטסאפ קישור חדש לבדיקה.');
      } else {
        showError('משהו השתבש', 'לא הצלחנו לפתוח את הבדיקה. נסה/י שוב בעוד רגע.', true);
      }
      return;
    }
    if (link.done) {
      // "לא נמצא" נשמר בקישור עם הסיבה (‏planning-link), כדי שפתיחה חוזרת תגיד אותו דבר
      const saved = link.result || null;
      if (saved && saved.not_found) render(link, null, saved.reason);
      else render(link, saved);
      return;
    }
    app.querySelector('p').textContent = 'בודקת את ' + label(link) + ' ב-GovMap…';

    let record, reason = null;
    try {
      await ready;
      // עותק ישן של govmap.js במטמון עדיין בלי addressRecordWhy
      if (GovmapLookup.addressRecordWhy) {
        const out = await GovmapLookup.addressRecordWhy(link);
        record = out.record; reason = out.reason;
      } else {
        record = await GovmapLookup.addressRecord(link);
      }
    } catch(err) {
      console.warn('GovMap:', err);
      showError('GovMap לא ענה', 'שכבות המיפוי לא ענו כרגע. נסה/י שוב בעוד רגע.', true);
      return;
    }
    const s = summarize(record);
    render(link, s, reason);
    try {
      const res = await call('complete', { record, reason });
      // סוג הבעלות בטאבו מגיע מהשרת (‏land_ownership_of) - הדף מוצג מחדש איתו
      // ומאותה תשובה - דף המידע שהסוכן/ת כבר העלה/תה לחלקה הזו, אם יש
      if (s) {
        if (res.ownership) s.ownership = res.ownership;
        takeSheet(res);
        if (res.ownership || sheetOn) render(link, s);
      }
    } catch(err) {
      console.warn('planning-link complete:', err);
    }
  }

  run();
})();
