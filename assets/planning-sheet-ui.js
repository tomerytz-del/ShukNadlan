/* ============================================================================
   זכויות בנייה מדף מידע תכנוני - התצוגה, ההעלאה והמחשבון
   ----------------------------------------------------------------------------
   רכיב אחד לשני מקומות: דף הבדיקה /plan (‏assets/plan.js) וכלי "מידע תכנוני על
   נכס" ב-CRM (‏assets/crm.js). כל אחד מהם יודע איך לשמור (קישור מול כניסה),
   והרכיב יודע את כל השאר.

   הסוכן/ת מפיק/ה את הדף באתר הוועדה ומעלה/ה את ה-PDF. הקובץ נקרא **כאן,
   בדפדפן** (‏pdf.js שבאתר, ‏PlanningSheet.parse ב-planning-sheet-core.js) -
   לשרת יוצאים רק השדות, והוא בודק שוב שהדף שייך לחלקה.

   מה שהדף לא אמר מוצג "לא חולץ", ולא מנוחש. ערך שהדף מפנה בו לתשריט מסומן:
   במשה שרת 2 הדף כותב קו בניין קדמי 3 מ', והתשריט קובע 0.

   כרגע עפולה בלבד: זה המבנה היחיד שהליבה מכירה. מי שמרכיב את הרכיב מחליט אם
   להציג אותו (‏isAfula). ‏docs/govmap.md, "זכויות בנייה מדף מידע תכנוני".

   שימוש:
     const ui = PlanningSheetUI.create({ save, onChange });
     ui.set(saved);                       // { sheet, built_main, built_service } או null
     ui.mount(el, { gush, helka, areaSqm });   // setParcel + ציור
     ui.shareLines();                     // שורות לטקסט השיתוף
   ‏save(payload) מקבלת { sheet } או { built: { main, service } }, ומחזירה
   Promise של { sheet: <הרשומה השמורה> }. שגיאה עם userMessage מוצגת כלשונה.
   ========================================================================== */
(function(root){
  'use strict';

  var PDF_BASE = '/vendor/pdfjs-dist@6.5.438/';   // אותה גרסה כמו ב-assets/tour3d.js
  var UP_SITE = 'https://up.intertown.co.il/afl/public';
  var MAX_PDF = 15 * 1024 * 1024, MAX_PAGES = 40, STALE_DAYS = 90;
  var AFULA_CODE = 7700;   // סמל היישוב בלמ"ס, כפי שהוא חוזר משכבת המגרשים
  var SAVE_FAILED = 'השמירה לא הצליחה. נסה/י שוב בעוד רגע.';

  /* ה-CSS נוסע עם הרכיב: שני הדפים שמציגים אותו אינם חולקים גיליון, ועותק בכל
     אחד מהם היה מתפצל. הצבעים הם משתנים, כדי שכל דף יצבע בשלו. */
  var CSS =
    '.psu{--psu-accent:#0e2a6b;--psu-tint:#eaf0fb;--psu-soft:#4a5578;--psu-line:#e3e8f4;--psu-bg:#fff;' +
      '--psu-warn:#7a5a00;--psu-warn-tint:#fff6e0;--psu-ok:#1e7a4c;--psu-bad:#b3261e;--psu-radius:16px;--psu-shadow:0 2px 10px rgba(18,40,64,.09)}' +
    '.psu-card{background:var(--psu-bg);border:1px solid var(--psu-line);border-radius:var(--psu-radius);box-shadow:var(--psu-shadow);padding:18px;margin-bottom:12px}' +
    '.psu-title{font-weight:700;margin:0 0 8px;font-size:1rem}' +
    '.psu-sub{color:var(--psu-soft);font-size:.9rem;margin:0}' +
    '.psu-note{color:var(--psu-soft);font-size:.8rem;margin:10px 0 0}' +
    '.psu-notice{background:var(--psu-warn-tint);color:var(--psu-warn);border-radius:12px;padding:10px 12px;font-size:.9rem;margin-top:10px}' +
    '.psu-rights{margin-top:10px}' +
    '.psu-right{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:8px 0;border-top:1px solid var(--psu-line)}' +
    '.psu-right:first-child{border-top:none}' +
    '.psu-right-l{font-size:.92rem}' +
    '.psu-right-v{color:var(--psu-accent);text-align:left}' +
    '.psu-right-n{grid-column:1 / -1;font-size:.8rem;color:var(--psu-soft)}' +
    '.psu-right.wide .psu-right-v{grid-column:1 / -1;text-align:right;font-weight:500;font-size:.9rem}' +
    '.psu-miss{color:var(--psu-soft);font-weight:500}' +
    '.psu-how{margin-top:10px;font-size:.9rem}' +
    '.psu-how summary{cursor:pointer;color:var(--psu-accent);font-weight:600}' +
    '.psu-how ol{margin:8px 0 0;padding-inline-start:20px}' +
    '.psu-how a{color:var(--psu-accent)}' +
    '.psu-btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;padding:10px 16px;margin-top:10px;' +
      'border-radius:12px;font:inherit;font-weight:700;font-size:.92rem;border:none;cursor:pointer;background:var(--psu-tint);color:var(--psu-accent)}' +
    '.psu-btn.primary{background:var(--psu-accent);color:#fff}' +
    '.psu-btn:disabled{opacity:.6;cursor:default}' +
    '.psu-msg{color:var(--psu-ok);font-size:.85rem;margin:8px 0 0;min-height:1em}' +
    '.psu-msg.bad{color:var(--psu-bad)}' +
    '.psu-calc-in{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}' +
    '.psu-calc-f{display:flex;flex-direction:column;justify-content:space-between;gap:4px;font-size:.8rem;color:var(--psu-soft)}' +
    '.psu-calc-f input{width:100%;min-width:0;padding:9px 10px;border:1px solid var(--psu-line);border-radius:10px;font:inherit;font-size:1rem;color:inherit;background:#fff}' +
    '.psu-calc-t{width:100%;border-collapse:collapse;margin-top:12px;font-size:.92rem}' +
    '.psu-calc-t th,.psu-calc-t td{padding:7px 6px;text-align:right;border-top:1px solid var(--psu-line)}' +
    '.psu-calc-t thead th{border-top:none;font-size:.8rem;color:var(--psu-soft);font-weight:500}' +
    '.psu-calc-t td:last-child{font-weight:700;color:var(--psu-accent)}' +
    '@media print{.psu .psu-no-print{display:none}.psu-card{box-shadow:none;border-color:#ccc;break-inside:avoid}}';

  function ensureCss(){
    if (document.getElementById('psuCss')) return;
    var st = document.createElement('style');
    st.id = 'psuCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function esc(s){ return escapeHtml(s == null ? '' : String(s)); }
  function heDate(iso){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '.' + m[2] + '.' + m[1] : ''; }

  /* עפולה בלבד: לפי שם העיר כשהוא ידוע, ואחרת לפי סמל היישוב של המגרש. בלי
     אחד מהם - לא: לא מנחשים עיר. */
  function isAfula(city, settlementCode){
    return city ? /עפולה/.test(city) : Number(settlementCode) === AFULA_CODE;
  }

  /* פריטי הטקסט של כל עמוד, כפי ש-pdf.js נותן אותם. ההרכבה לשורות בליבה
     (‏textFromItems), כי היא הצורה שהמפענח נבדק מולה. */
  async function pdfText(PS, file){
    var lib = await import(PDF_BASE + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDF_BASE + 'pdf.worker.min.mjs';
    var task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      var doc = await task.promise;
      // קובץ ארוך מהתקרה אינו נקרא חלקית: זכויות שבעמוד שלא נקרא היו מוצגות "לא חולץ"
      if (doc.numPages > MAX_PAGES) { var e = new Error('too_long'); e.tooLong = true; throw e; }
      var pages = [];
      for (var p = 1; p <= doc.numPages; p++) {
        pages.push((await (await doc.getPage(p)).getTextContent()).items);
      }
      return PS.textFromItems(pages);
    } finally {
      task.destroy();  // אחרת ה-worker והקובץ נשארים בזיכרון עד סגירת הלשונית
    }
  }

  function create(opts){
    var PS = root.PlanningSheet;
    var save = opts.save, onChange = opts.onChange || function(){};
    var saved = null;      // { sheet, built_main, built_service, saved_at }
    var draft = null;      // מה שהוקלד במחשבון: { area, main, service } כמחרוזות
    var uploading = false;
    var el = null, ctx = null;   // איפה מצויר, ועל איזו חלקה: { gush, helka, areaSqm }
    var fmt = PS.fmt;

    function q(sel){ return el ? el.querySelector(sel) : null; }
    function setMsg(name, text, bad){
      var m = q('[data-psu-msg="' + name + '"]');
      if (!m) return;
      m.textContent = text;
      m.classList.toggle('bad', !!bad);
    }

    function set(row){
      saved = row && row.sheet ? row : null;
      draft = null;
    }

    function sheetIsStale(sheet){
      var t = sheet.issued ? Date.parse(sheet.issued) : NaN;
      return isFinite(t) && Date.now() - t > STALE_DAYS * 86400000;
    }

    function uploadHtml(replace){
      return '<div class="psu-no-print">' +
        '<input type="file" data-psu="file" accept="application/pdf,.pdf" hidden>' +
        '<button class="psu-btn' + (replace ? '' : ' primary') + '" type="button" data-psu="pick">' +
        (replace ? 'העלאת דף מידע עדכני' : 'העלאת דף מידע תכנוני (PDF)') + '</button>' +
        '<p class="psu-msg" data-psu-msg="sheet" role="status"></p></div>';
    }

    /* ---------- המחשבון ----------
       השטח המותר = האחוז מהדף כפול שטח המגרש (‏PlanningSheet.lotArea קובעת מאיפה
       הוא בא). השדה פתוח לעריכה, ושטח המגרש אינו נשמר - רק השטח הבנוי. */
    function ensureDraft(){
      if (draft || !saved || !ctx) return;
      var str = function(v){ return v == null ? '' : String(v); };
      var lot = PS.lotArea(saved.sheet, ctx.areaSqm);
      var nParcels = ((saved.sheet.land || {}).parcels || []).length;
      draft = { area: str(lot.area), main: str(saved.built_main), service: str(saved.built_service),
        // מגרש של כמה חלקות: האחוזים בדף הם מהמגרש כולו, והחלתם על חלקה אחת היא
        // הנחה שלנו ולא עובדה מהדף - נאמר במפורש, עם מספר החלקות.
        areaFrom: lot.from === 'registered' ? (nParcels > 1 ? 'המגרש בדף המידע כולל ' + nParcels +
            ' חלקות, והחישוב כאן הוא לפי השטח הרשום של החלקה הזו בלבד. אפשר לשנות את השטח' : 'השטח הרשום של החלקה, ואפשר לשנות')
          : lot.from === 'sheet' ? 'שטח המגרש מדף המידע, ואפשר לשנות' : 'שטח המגרש לא נמצא בדף - מזינים אותו כאן' };
    }

    function calcHtml(){
      var field = function(label, key){
        return '<label class="psu-calc-f">' + esc(label) +
          '<input type="text" data-psu-calc="' + key + '" inputmode="decimal" autocomplete="off" value="' + esc(draft[key]) + '"></label>';
      };
      return '<div class="psu-card"><p class="psu-title">כמה נשאר לבנות</p>' +
        '<div class="psu-calc-in">' + field('שטח המגרש (מ"ר)', 'area') +
        field('בנוי היום - עיקרי (מ"ר)', 'main') + field('בנוי היום - שירות (מ"ר)', 'service') + '</div>' +
        '<p class="psu-note">' + esc(draft.areaFrom) + '. השטח הבנוי אינו מופיע בדף המידע: לוקחים אותו מהיתר הבנייה או מתיק הבניין.</p>' +
        '<div data-psu="calc-out"></div>' +
        '<button class="psu-btn psu-no-print" type="button" data-psu="built-save">שמירת השטח הבנוי</button>' +
        '<p class="psu-msg" data-psu-msg="calc" role="status"></p></div>';
    }

    function calcResult(){
      if (!draft || !saved) return null;
      return PS.compute(saved.sheet, { area: draft.area, builtMain: draft.main, builtService: draft.service });
    }

    function paintCalc(){
      var out = q('[data-psu="calc-out"]');
      if (!out) return;
      var c = calcResult();
      if (!c) { out.innerHTML = '<p class="psu-sub">מזינים שטח מגרש כדי לחשב.</p>'; return; }
      var cell = function(v){ return v == null ? '<td class="psu-miss">-</td>' : '<td>' + esc(fmt(v)) + '</td>'; };
      var row = function(label, k){
        return c.allowed[k] == null && c.built[k] == null ? '' :
          '<tr><th>' + label + '</th>' + cell(c.allowed[k]) + cell(c.built[k]) + cell(c.remaining[k]) + '</tr>';
      };
      var rows = row('עיקרי', 'main') + row('שירות', 'service') + row('סה"כ', 'total');
      var extra = [c.coverage != null ? 'תכסית מותרת: ' + fmt(c.coverage) + ' מ"ר' : '',
        c.units != null ? 'יחידות דיור מותרות: ' + fmt(c.units) : ''].filter(Boolean).join(' · ');
      out.innerHTML = (rows
        ? '<table class="psu-calc-t"><thead><tr><th></th><th>מותר</th><th>בנוי</th><th>נשאר</th></tr></thead><tbody>' + rows + '</tbody></table>' +
          '<p class="psu-note">במ"ר, לפי ' + esc(fmt(c.area)) + ' מ"ר מגרש.</p>'
        : '<p class="psu-sub">בדף אין אחוזי בנייה במספרים, ולכן אין מה לחשב.</p>') +
        (extra ? '<p class="psu-sub">' + esc(extra) + '</p>' : '') +
        (c.over ? '<div class="psu-notice">השטח הבנוי שהוזן גדול מהמותר לפי הדף. כדאי לבדוק את המספרים, או אם חלה על המקום תוכנית נוספת.</div>' : '');
    }

    function html(){
      if (!saved) {
        return '<div class="psu-card"><p class="psu-title">זכויות בנייה</p>' +
          '<p class="psu-sub">כדי לראות אחוזי בנייה, תכסית, קומות וקווי בניין - מעלים את דף המידע התכנוני של החלקה, ואנחנו קוראים ממנו את הזכויות.</p>' +
          '<details class="psu-how psu-no-print"><summary>איך מפיקים את הדף?</summary><ol>' +
          '<li>נכנסים ל<a href="' + UP_SITE + '" target="_blank" rel="noopener">אתר המידע התכנוני של עיריית עפולה</a>.</li>' +
          '<li>מחפשים את גוש ' + esc(ctx.gush) + ' חלקה ' + esc(ctx.helka) + '.</li>' +
          '<li>בוחרים "דף מידע תכנוני", ושומרים את הקובץ כ-PDF.</li>' +
          '<li>חוזרים לכאן ומעלים את הקובץ.</li></ol></details>' +
          uploadHtml(false) +
          '<p class="psu-note">כרגע לחלקות בעפולה. הקובץ נקרא בדפדפן שלך ואינו נשמר אצלנו - נשמרים רק נתוני הזכויות.</p></div>';
      }
      var sh = saved.sheet, land = sh.land || {}, flags = sh.flags || [];
      var rows = PS.describe(sh).map(function(r){
        return '<div class="psu-right' + (r.isText ? ' wide' : '') + '"><span class="psu-right-l">' + esc(r.label) + '</span>' +
          (r.value != null ? '<b class="psu-right-v">' + esc(r.value) + '</b>' : '<b class="psu-right-v psu-miss">לא חולץ</b>') +
          (r.notes.length ? '<span class="psu-right-n">' + esc(r.notes.join(' · ')) + '</span>' : '') +
          '</div>';
      }).join('');
      var head = [land.zoning ? 'ייעוד: ' + land.zoning : '', land.lot ? 'מגרש ' + land.lot : '',
        land.lotArea ? 'שטח מגרש ' + fmt(land.lotArea) + ' מ"ר' : '', land.plan ? 'תוכנית ' + land.plan : ''].filter(Boolean).join(' · ');
      var deposited = (sh.deposited || []).map(function(p){ return p.plan; }).filter(Boolean);
      return '<div class="psu-card"><p class="psu-title">זכויות בנייה</p>' +
        '<p class="psu-sub">מדף המידע התכנוני' + (sh.issued ? ' שהופק ב-' + esc(heDate(sh.issued)) : '') + '</p>' +
        (head ? '<p class="psu-sub">' + esc(head) + '</p>' : '') +
        (sheetIsStale(sh) ? '<div class="psu-notice">הדף הופק לפני יותר מ-' + STALE_DAYS + ' יום. תוכניות משתנות - כדאי להפיק דף עדכני.</div>' : '') +
        '<div class="psu-rights">' + (rows || '<p class="psu-sub">לא חולצו זכויות מהדף הזה.</p>') + '</div>' +
        (flags.indexOf('sum_mismatch') !== -1 ? '<div class="psu-notice">בדף, העיקרי ועוד השירות אינם שווים לסה"כ. כדאי לוודא מול הוועדה איזה מספר קובע.</div>' : '') +
        (deposited.length ? '<div class="psu-notice">לפי הדף יש תוכניות בהפקדה: ' + esc(deposited.join(', ')) + '. הן עשויות לשנות את הזכויות.</div>' : '') +
        ((sh.comprehensive || []).length ? '<p class="psu-note">תוכנית כוללנית: ' + esc(sh.comprehensive.join(', ')) + '</p>' : '') +
        (flags.indexOf('plans_unread') !== -1 ? '<p class="psu-note">רשימת התוכניות שבדף לא נקראה מהקובץ הזה.</p>' : '') +
        '</div>' + calcHtml() +
        '<div class="psu-card psu-no-print">' + uploadHtml(true) +
        '<p class="psu-note">זכויות הבנייה נקראו מדף המידע שהועלה, כפי שהפיקה אותו הוועדה. הן אינן תחליף לדף מידע עדכני, לתשריט ולבדיקה מול הוועדה המקומית.</p></div>';
    }

    function paint(){
      if (!el) return;
      ensureDraft();
      el.innerHTML = html();
      paintCalc();
    }

    async function saveBuilt(btn){
      var val = function(v){ return v === '' ? null : v; };
      if ([draft.main, draft.service].some(function(v){ return v !== '' && !/^\d{1,7}(\.\d{1,2})?$/.test(v); })) {
        setMsg('calc', 'שטח בנוי נכתב במספר בלבד, למשל 120 או 85.5.', true);
        return;
      }
      btn.disabled = true;
      try {
        var res = await save({ built: { main: val(draft.main), service: val(draft.service) } });
        if (res && res.sheet && res.sheet.sheet) saved = res.sheet;
        setMsg('calc', 'נשמר. בפעם הבאה שהחלקה תיבדק, המספרים יחכו כאן.');
      } catch(err) {
        console.warn('planning sheet built:', err);
        setMsg('calc', err.userMessage || SAVE_FAILED, true);
      }
      btn.disabled = false;
    }

    async function uploadSheet(file){
      var at = ctx;
      if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
        setMsg('sheet', 'צריך קובץ PDF - הדף כפי שנשמר מאתר הוועדה.', true); return;
      }
      if (file.size > MAX_PDF) { setMsg('sheet', 'הקובץ גדול מדי (עד ' + MAX_PDF / 1048576 + 'MB).', true); return; }
      setMsg('sheet', 'קוראת את הדף…');
      var rec;
      try {
        rec = PS.parse(await pdfText(PS, file));
      } catch(err) {
        console.warn('planning sheet pdf:', err);
        setMsg('sheet', err.tooLong ? 'הקובץ ארוך מדי (עד ' + MAX_PAGES + ' עמודים). דף מידע תכנוני קצר בהרבה - כדאי לבדוק שזה הקובץ הנכון.'
          : 'לא הצלחנו לקרוא את הקובץ. כדאי לשמור אותו שוב מאתר הוועדה ולנסות שוב.', true);
        return;
      }
      if (!rec.ok) {
        setMsg('sheet', rec.reason === 'no_text'
          ? 'בקובץ אין טקסט (נראה כמו סריקה או צילום). צריך את ה-PDF שנשמר מאתר הוועדה.'
          : 'לא זיהינו דף מידע תכנוני בקובץ הזה.', true);
        return;
      }
      if (rec.land.gush == null || !(rec.land.parcels || []).length) {
        setMsg('sheet', 'לא הצלחנו לקרוא מהדף את הגוש והחלקה, ולכן אי אפשר לוודא שהוא שייך לחלקה הזו. הדף לא צורף.', true);
        return;
      }
      if (!PS.matchesParcel(rec, at.gush, at.helka)) {
        setMsg('sheet', 'הדף שהועלה שייך לגוש ' + rec.land.gush + ' חלקה ' + rec.land.parcels.slice(0, 6).join(', ') +
          ', והבדיקה כאן היא על גוש ' + at.gush + ' חלקה ' + at.helka + '. הדף לא צורף.', true);
        return;
      }
      // מה שהוקלד במחשבון נשאר אחרי החלפת הדף: השטח הבנוי תמיד, ושטח המגרש רק אם
      // תוקן ביד. שטח שבא מהדף הקודם מתחלף בשל הדף החדש, אחרת החישוב היה לפי הישן.
      var typed = draft;
      var areaEdited = !!(typed && saved && typed.area !== String(PS.lotArea(saved.sheet, at.areaSqm).area ?? ''));
      var res;
      try {
        res = await save({ sheet: rec });
      } catch(err) {
        console.warn('planning sheet save:', err);
        setMsg('sheet', err.userMessage || SAVE_FAILED, true);
        return;
      }
      // בינתיים נבדקה חלקה אחרת: התשובה הזו כבר אינה של מה שמוצג
      if (ctx !== at) return;
      if (!res || !res.sheet || !res.sheet.sheet) {
        setMsg('sheet', 'הדף נשמר, אבל לא הצלחנו להציג אותו כרגע. רענן/י את העמוד.', true);
        return;
      }
      set(res.sheet);
      if (typed) {
        ensureDraft();
        draft.main = typed.main; draft.service = typed.service;
        if (areaEdited) draft.area = typed.area;
      }
      paint();
      setMsg('sheet', 'הדף נקרא ונשמר לחלקה.');
      onChange();
    }

    function onClick(e){
      var btn = e.target.closest('[data-psu]');
      if (!btn || !el || !el.contains(btn)) return;
      var act = btn.getAttribute('data-psu');
      if (act === 'pick') { var input = q('[data-psu="file"]'); if (input) input.click(); }
      else if (act === 'built-save') saveBuilt(btn);
    }
    function onInput(e){
      var key = e.target.getAttribute && e.target.getAttribute('data-psu-calc');
      if (!key || !draft) return;
      draft[key] = e.target.value.trim();
      paintCalc();
      onChange();   // הסיכום לשיתוף כולל את "נשאר לבנות"
    }
    function onFile(e){
      if (!e.target.getAttribute || e.target.getAttribute('data-psu') !== 'file') return;
      var file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file || uploading) return;
      // קובץ שני בזמן שהראשון נקרא: שתי התשובות היו מתחרות על מה שמוצג
      uploading = true;
      uploadSheet(file).finally(function(){ uploading = false; });
    }

    /* על איזו חלקה הרכיב עומד. אותה חלקה - מה שהוקלד במחשבון נשאר. */
    function setParcel(parcel){
      var same = ctx && String(ctx.gush) === String(parcel.gush) && String(ctx.helka) === String(parcel.helka);
      if (same) { ctx.areaSqm = parcel.areaSqm; return; }
      ctx = { gush: parcel.gush, helka: parcel.helka, areaSqm: parcel.areaSqm };
      draft = null;
    }

    /* מצייר לתוך target. אותו רכיב יכול לעבור בין אלמנטים (הדף מצייר את עצמו
       מחדש) ובין חלקות (ב-CRM בודקים חלקה אחרי חלקה). */
    function mount(target, parcel){
      ensureCss();
      if (el !== target) {
        if (el) { el.removeEventListener('click', onClick); el.removeEventListener('input', onInput); el.removeEventListener('change', onFile); }
        el = target;
        el.classList.add('psu');
        el.addEventListener('click', onClick);
        el.addEventListener('input', onInput);
        el.addEventListener('change', onFile);
      }
      setParcel(parcel);
      paint();
    }

    /* מה שנכנס לשיתוף: הזכויות שחולצו, ומה שנשאר לבנות אם הוזן שטח בנוי */
    function shareLines(){
      if (!saved) return [];
      ensureDraft();
      var sh = saved.sheet;
      var rows = PS.describe(sh).filter(function(r){ return r.value != null; }).map(function(r){
        return '• ' + r.label + ': ' + r.value + (r.perTashrit ? ' (הדף מפנה לתשריט)' : '');
      });
      if (!rows.length) return [];
      var lines = ['', 'זכויות בנייה (דף מידע תכנוני' + (sh.issued ? ' מ-' + heDate(sh.issued) : '') + '):'].concat(rows);
      var c = calcResult();
      if (c && c.allowed.total != null) {
        lines.push('סה"כ מותר: ' + fmt(c.allowed.total) + ' מ"ר (לפי ' + fmt(c.area) + ' מ"ר מגרש)' +
          (c.remaining.total != null ? ', בנוי ' + fmt(c.built.total) + ', נשאר ' + fmt(c.remaining.total) : ''));
      }
      lines.push('הזכויות מדף המידע שהפיקה הוועדה, ואינן תחליף לדף מידע עדכני ולתשריט.');
      return lines;
    }

    return { set: set, setParcel: setParcel, mount: mount, shareLines: shareLines };
  }

  root.PlanningSheetUI = { create: create, isAfula: isAfula };
})(typeof globalThis !== 'undefined' ? globalThis : this);
