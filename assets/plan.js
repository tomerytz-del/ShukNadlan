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
      // GovMap לא מצא, אבל דף מידע שכבר נשמר לגוש ולחלקה של הקישור אינו תלוי בו:
      // הזכויות מוצגות מתחת להודעה (16712/155, ‏16.12.2026 - הדף נשמר והוסתר)
      const parcel = notFoundParcel(link);
      app.innerHTML = '<div class="card"><h1>' + esc(label(link)) + '</h1>' +
        '<p class="sub">' + esc(notFoundText(link, reason)) + '</p>' +
        (parcel ? '<p class="sub">זכויות הבנייה למטה הן מדף המידע התכנוני שנשמר לגוש ' + esc(parcel.gush) +
          ' חלקה ' + esc(parcel.helka) + ', ואינן תלויות ב-GovMap.</p></div><div id="sheetBox"></div>' : '</div>');
      if (parcel) sheetUi.mount(document.getElementById('sheetBox'), parcel);
      return;
    }
    const withSheet = sheetAllowed(link, s);
    // לפני הטקסט לשיתוף: הוא כולל את הזכויות של החלקה הזו
    if (withSheet) sheetUi.setParcel(sheetParcel(s));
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
      '<div id="nearbyBox">' + nearbyHtml() + '</div>' +
      (withSheet ? '<div id="sheetBox"></div>' : '') +
      actionsHtml(shareState.text) +
      '<p class="note">המידע כללי, מבוסס על GovMap (המרכז למיפוי ישראל) ומבא"ת, ואינו תחליף לבדיקה מול הוועדה המקומית לתכנון ובנייה. ' +
      (s.ownership ? 'סוג הבעלות מפנקסי המקרקעין' + (s.ownership.as_of ? ' (נכון ל-' + esc(s.ownership.as_of) + ')' : '') +
        ' ואינו קובע זכות משפטית. ' : '') +
      'כל זכויות היוצרים שמורות למרכז למיפוי ישראל.</p>';
    if (withSheet) sheetUi.mount(document.getElementById('sheetBox'), sheetParcel(s));
    loadNearby(s);
  }

  /* ---------- תוכניות בסביבה (‏assets/plan-nearby.js) ----------
     נטען מ-XPlan אחרי שהדף כבר מוצג, פעם אחת לטעינה. כשל - החלק אינו מוצג.
     ‏undefined: עוד לא התחיל; 'loading'; ‏null: נכשל; אחרת { active, approved, more }. */
  let nearby;

  function loadNearby(s){
    if (nearby !== undefined || !window.PlanNearby || s.lat == null || s.lng == null) return;
    nearby = 'loading';
    const onParcel = (s.plans || []).map(p => p.number).concat(s.detailed || []);
    PlanNearby.query(s.lat, s.lng)
      .then(f => { nearby = PlanNearby.pick(f, onParcel); })
      .catch(err => { console.warn('XPlan nearby:', err); nearby = null; })
      .then(() => {
        const box = document.getElementById('nearbyBox');
        if (box) box.innerHTML = nearbyHtml();
        refreshShare();
      });
  }

  function monthYear(ms){
    return ms ? new Date(ms).toLocaleDateString('he-IL', { month: '2-digit', year: 'numeric' }) : '';
  }

  function nearbyHtml(){
    if (!nearby) return '';
    const title = '<p class="sec-title">תוכניות בסביבה (עד ' + PlanNearby.RADIUS_M + " מ')</p>";
    if (nearby === 'loading') return '<div class="card">' + title + '<p class="sub">בודקת במינהל התכנון…</p></div>';
    const item = p => '<div class="plan"><div class="plan-num">' + esc(p.name || p.number) + '</div>' +
      '<div class="plan-meta">' + esc([p.status, p.name ? p.number : '',
        p.date ? (p.dated === 'approval' ? 'אושרה ' : 'עודכנה ') + monthYear(p.date) : ''].filter(Boolean).join(' · ')) + '</div>' +
      (p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">התוכנית במבא"ת</a>' : '') + '</div>';
    const group = (head, list) => list.length ? '<p class="sub"><b>' + head + '</b></p>' + list.map(item).join('') : '';
    const body = nearby.active.length || nearby.approved.length
      ? group('בתהליך', nearby.active) + group('מאושרות, עם אישור או עדכון בשלוש השנים האחרונות', nearby.approved) +
        (nearby.more ? '<p class="sub">ועוד ' + nearby.more + ' תוכניות - במבא"ת.</p>' : '')
      : '<p class="sub">לא נמצאו ברדיוס הזה תוכניות בתהליך, או מאושרות שאושרו או עודכנו בשלוש השנים האחרונות.</p>';
    return '<div class="card">' + title + body +
      '<p class="sub">מתוך XPlan של מינהל התכנון: תוכניות מקוונות בלבד, בלי תוכניות ארציות ותוכניות לעיר כולה.</p></div>';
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
    if (nearby?.active?.length) {
      lines.push('', 'תוכניות בתהליך בסביבה (עד ' + PlanNearby.RADIUS_M + " מ'):",
        ...nearby.active.slice(0, 3).map(p => '• ' + (p.name || p.number) + ' (' + p.status + ')'));
    }
    if (sheetAllowed(link, s)) lines.push(...sheetUi.shareLines());
    lines.push('', 'המידע כללי, מבוסס על GovMap (המרכז למיפוי ישראל) ומבא"ת, ואינו תחליף לבדיקה מול הוועדה המקומית לתכנון ובנייה.',
      'נבדק ב' + new Date().toLocaleDateString('he-IL') + ' דרך שוק נדל״ן');
    return lines.join('\n');
  }

  function shareHrefs(text){
    return { wa: 'https://wa.me/?text=' + encodeURIComponent(text),
      mail: 'mailto:?subject=' + encodeURIComponent('מידע תכנוני') + '&body=' + encodeURIComponent(text) };
  }

  function actionsHtml(text){
    const { wa, mail } = shareHrefs(text);
    return '<div class="card actions"><p class="sec-title">שיתוף והורדה</p><div class="act-grid">' +
      '<a class="act act-wa" data-share href="' + esc(wa) + '" target="_blank" rel="noopener">שיתוף בוואטסאפ</a>' +
      (navigator.share ? '<button class="act" type="button" data-act="share">שיתוף…</button>' : '') +
      '<button class="act" type="button" data-act="copy">העתקה</button>' +
      '<a class="act act-mail" data-share href="' + esc(mail) + '">שליחה במייל</a>' +
      '<button class="act" type="button" data-act="pdf">הורדה כ-PDF</button>' +
      '<button class="act" type="button" data-act="txt">הורדה כקובץ טקסט</button>' +
      '</div><p class="act-msg" id="actMsg" role="status"></p></div>';
  }

  function fileName(link){
    return ('מידע-תכנוני-' + label(link)).replace(/[\\/:*?"<>|,]+/g, ' ').replace(/\s+/g, '-').slice(0, 80);
  }

  function actMsg(t){ const el = document.getElementById('actMsg'); if (el) el.textContent = t; }

  app.addEventListener('click', async function(e){
    const btn = e.target.closest('[data-act]');
    if (!btn || !shareState) return;
    const { link, text } = shareState;
    const act = btn.getAttribute('data-act');
    if (act === 'share') {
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
     התצוגה, ההעלאה והמחשבון ברכיב משותף עם ה-CRM (‏assets/planning-sheet-ui.js).
     כאן רק מה שמיוחד לדף: השמירה עוברת דרך הקישור (‏planning-link, הפעולה
     sheet), והשרת בודק שהדף שייך לחלקה של הקישור. ‏docs/govmap.md. */
  const PSU = window.PlanningSheet && window.PlanningSheetUI || null;   // עותק ישן של plan.html במטמון - בלי הרכיב
  let sheetOn = false;   // השרת מכיר את הפעולה sheet, והתוצאה של הקישור כבר שמורה
  let sheetSaved = false;   // ויש דף שמור לחלקה של הקישור
  const sheetUi = PSU ? PSU.create({
    save: payload => call('sheet', payload),
    // הסיכום לשיתוף כולל את הזכויות ואת "נשאר לבנות", ולכן הקישורים מתעדכנים איתם
    onChange: refreshShare,
  }) : null;

  /* הטקסט לשיתוף אחרי שינוי שלא מצייר את הדף מחדש (זכויות, תוכניות בסביבה) */
  function refreshShare(){
    if (!shareState) return;
    const href = shareHrefs(shareState.text = shareText(shareState.link, shareState.s));
    const wa = app.querySelector('.act-wa'), mail = app.querySelector('.act-mail');
    if (wa) wa.href = href.wa;
    if (mail) mail.href = href.mail;
  }

  /* תשובה של open/complete. שרת מלפני המיגרציה אינו מחזיר את המפתח, ואז החלק
     הזה של הדף פשוט אינו מוצג. */
  function takeSheet(res){
    if (!sheetUi || !res || !('sheet' in res)) return;
    sheetOn = true;
    sheetSaved = !!(res.sheet && res.sheet.sheet);   // אותה בדיקה של set ברכיב
    sheetUi.set(res.sheet);
  }

  /* "לא נמצא" עם דף שמור: החלקה מהקישור עצמו. רק כשיש דף - בלי GovMap אין
     עיר לבדוק (‏sheetAllowed), והשרת שומר דף רק כשהליבה זיהתה דף של עפולה. */
  function notFoundParcel(link){
    if (!sheetOn || !sheetSaved) return null;
    const gush = nz(link.gush), helka = nz(link.helka);
    return /^\d+$/.test(gush) && /^\d+$/.test(helka) ? { gush, helka, areaSqm: null } : null;
  }

  function sheetAllowed(link, s){
    return !!(sheetOn && s && s.gush && s.helka && PSU.isAfula(link.city, s.settlement_code));
  }
  /** גוש/חלקה להשוואה: הקישור שומר את מה שהוקלד ("016712"), GovMap מחזיר מספר */
  function nz(v){ return String(v == null ? '' : v).replace(/^0+/, ''); }
  function sheetParcel(s){ return { gush: s.gush, helka: s.helka, areaSqm: s.area_sqm }; }

  /* הנקודה, ל"תוכניות בסביבה" (‏summary.ts שומר אותה, כדי שגם קישור שנפתח שוב יציג אותן) */
  function point(r){
    const lat = Number(r.lat), lng = Number(r.lng);
    return lat >= 29.3 && lat <= 33.5 && lng >= 34.2 && lng <= 35.9
      ? { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 } : { lat: null, lng: null };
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
      settlement_code: Number.isInteger(r.cbs_settlement_code) && r.cbs_settlement_code > 0 ? r.cbs_settlement_code : null,
      ...point(r),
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
      takeSheet(res);
      // סוג הבעלות בטאבו מגיע מהשרת (‏land_ownership_of) - הדף מוצג מחדש איתו
      // ומאותה תשובה - דף המידע שהסוכן/ת כבר העלה/תה לחלקה הזו, אם יש
      if (s) {
        if (res.ownership) s.ownership = res.ownership;
        if (res.ownership || sheetOn) render(link, s);
      } else if (notFoundParcel(link)) {
        // לא נמצא: דף שכבר נשמר לגוש ולחלקה של הקישור מוצג בכל זאת
        render(link, null, reason);
      }
    } catch(err) {
      console.warn('planning-link complete:', err);
    }
  }

  run();
})();
