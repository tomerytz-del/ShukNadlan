/* ייבוא עסקאות מקובץ Govmap - "יישובים לעסקאות" ב-CRM (מנהל/ת הפלטפורמה).
   --------------------------------------------------------------------------
   הקובץ נוצר בדפדפן, בעמוד של Govmap, על ידי הסקיל govmap-deals-sync. כאן הוא
   מושווה למאגר (‏deal_import_existing), מוצג, ורק אחרי לחיצה נכתב - דרך
   ‏upsert_deals, כמו כל עסקה. מחיר שהשתנה ב-Govmap מתוקן ב-deal_price_fix, שבודקת
   במסד שזה מקרה ברור. docs/settlement-deals.md, "ייבוא מקובץ".
   ‏DealsFile (פענוח והתאמה) הוא קוד טהור, ונבדק ב-scripts/deals_file_test.mjs. */
(function (global) {
  'use strict';

  var DAY = 864e5;
  function dayOf(iso) { return Math.round(Date.parse(iso + 'T00:00:00Z') / DAY); }
  function thousand(n) { return Math.floor(n / 1000) * 1000; }
  function keyOf(gush, helka, sqm) { return gush + '-' + helka + ':' + (sqm == null ? '' : Number(sqm)); }

  /* שורה: [gush, helka, tat, date, price, sqm, street, house, hood, type, rooms, floor, parts] */
  function parse(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { return { error: 'הקובץ אינו תקין או שנחתך בהורדה' }; }
    if (!d || d.format !== 'govmap-deals' || !Array.isArray(d.settlements)) return { error: 'זה לא קובץ עסקאות מ-Govmap' };
    if (d.version !== 1) return { error: 'גרסת הקובץ אינה מוכרת. רעננו את הדף ונסו שוב' };
    for (var i = 0; i < d.settlements.length; i++) {
      var s = d.settlements[i];
      if (!s || !s.name || !/^\d{4}-\d\d-\d\d$/.test(s.from || '') || !Array.isArray(s.rows) || s.rows.length !== s.count) {
        return { error: 'הנתונים של ' + ((s && s.name) || 'יישוב ' + (i + 1)) + ' חסרים בקובץ' };
      }
    }
    return { settlements: d.settlements, failed: Array.isArray(d.failed) ? d.failed : [] };
  }

  /* למה המחיר במאגר שונה: עיגול לאלפים, חצי, או חלק אחד ממכירה בחלקים. אותם
     תנאים כמו ב-deal_price_fix, שהיא זו שמכריעה. */
  function priceKind(oldP, newP, parts) {
    if (!(newP > oldP)) return null;
    if (oldP % 1000 === 0 && thousand(newP) === oldP) return 'rounded';
    if (oldP * 2 === newP || thousand(newP / 2) === oldP) return 'half';
    var sum = parts.reduce(function (n, p) { return n + p; }, 0);
    if (parts.length > 1 && Math.abs(sum - newP) <= parts.length && parts.some(function (p) { return p === oldP || thousand(p) === oldP; })) return 'part';
    return null;
  }

  /* התאמה לפי ספירה, כמו upsert_deals: כל עסקה קיימת סופגת שורה אחת.
     הסדר חשוב: קודם מחיר זהה לכל השורות, אחר כך מחיר שהשתנה, ומה שנשאר חדש.
     בתוך שלב, תת-חלקה זהה ותאריך קרוב קודמים. */
  function classify(rows, existing) {
    var old = existing.map(function (e) {
      return { id: e[0], k: keyOf(e[1], e[2], e[6]), tat: e[3] || '', day: dayOf(e[4]), price: Number(e[5]), used: false };
    });
    var byKey = {};
    old.forEach(function (o) { (byKey[o.k] = byKey[o.k] || []).push(o); });
    var list = rows.map(function (r) {
      return { r: r, k: keyOf(r[0], r[1], r[5]), tat: r[2] || '', day: dayOf(r[3]), price: Number(r[4]),
        parts: String(r[12] || '').split(',').filter(Boolean).map(Number), kind: null };
    });
    function pass(test, exactTat, days, mark) {
      list.forEach(function (a) {
        if (a.kind) return;
        var hit = (byKey[a.k] || []).find(function (o) {
          return !o.used && Math.abs(o.day - a.day) <= days && (!exactTat || o.tat === a.tat) && test(o, a);
        });
        if (hit) { hit.used = true; mark(a, hit); }
      });
    }
    function sweep(test, mark) {
      [[true, 0], [false, 0], [true, 1], [false, 1]].forEach(function (s) { pass(test, s[0], s[1], mark); });
    }
    var same = function (o, a) { return o.price === a.price; };
    var markSame = function (a) { a.kind = 'same'; };
    sweep(same, markSame);
    var why = function (o, a) { return priceKind(o.price, a.price, a.parts); };
    var rounded = function (o, a) { return why(o, a) === 'rounded'; };
    var markFix = function (a, o) { a.kind = 'fix'; a.old = o; a.why = why(o, a); };
    var markUnclear = function (a, o) { a.kind = 'unclear'; a.old = o; };
    sweep(rounded, markFix);
    /* חצי או חלק: תיקון רק באותה תת-חלקה ובאותו יום. במגרשים זהים שנמכרו יחד (מזרע,
       22 ביום אחד) מחיר כפול יכול להיות מגרש אחר, ולכן בלי תת-חלקה זהה - לבדיקה. */
    pass(why, true, 0, markFix);
    pass(why, false, 1, markUnclear);
    /* אותה תת-חלקה, אותו יום ושטח, ומחיר אחר לגמרי: לא כותבים ולא מנחשים. */
    pass(function () { return true; }, true, 0, markUnclear);
    list.forEach(function (a) { if (!a.kind) a.kind = 'new'; });
    var pick = function (k) { return list.filter(function (a) { return a.kind === k; }); };
    return { same: pick('same'), fix: pick('fix'), unclear: pick('unclear'), fresh: pick('new') };
  }

  /* הסדר ל-upsert_deals, שמתאימה שורה אחר שורה: קודם מה שתוקן, אחר כך הקיימות, ובסוף
     החדשות. חדשה שנשלחת לפני דירה זהה שמחירה תוקן נספגת בה, ונעלמת. */
  function sendRows(c, fixed) {
    return fixed.concat(c.same, c.fresh).map(function (a) { return a.r.slice(0, 12); });
  }

  /* רשימה של יישוב אחר: Govmap פותח לפעמים את העסקאות של השכן (מלאה - אומן). */
  function looksForeign(c, rows, existing, gushim) {
    if (!rows.length) return false;
    if (existing.length && !c.same.length && !c.fix.length) return true;
    var known = {};
    (gushim || []).forEach(function (g) { known[g] = 1; });
    return gushim && gushim.length > 0 && !rows.some(function (r) { return known[r[0]]; });
  }

  global.DealsFile = { parse: parse, classify: classify, sendRows: sendRows, looksForeign: looksForeign };
  if (typeof document === 'undefined') return;

  var state = null;
  var WHY = { rounded: 'המחיר במאגר מעוגל לאלפים', half: 'במאגר חצי מהמחיר', part: 'במאגר חלק אחד מהמכירה' };
  function el(id) { return document.getElementById(id); }
  function place(r) { return (r[6] ? r[6] + (r[7] ? ' ' + r[7] : '') + ', ' : '') + 'גוש ' + r[0] + ' חלקה ' + r[1]; }
  function heDay(iso) { return iso.split('-').reverse().join('.'); }
  function prevDay(iso) { return new Date((dayOf(iso) - 1) * DAY).toISOString().slice(0, 10); }

  async function call(fn, args) {
    var res = await sb.rpc(fn, args);
    if (res.error) {
      if (rpcMissing(res.error)) throw new Error('הייבוא עוד לא מוכן במסד. נסו שוב בעוד כמה דקות');
      throw new Error(heErr(res.error));
    }
    if (res.data && res.data.error) {
      throw new Error(res.data.error === 'unknown_settlement' ? 'היישוב אינו ברשימת היישובים'
        : res.data.error === 'forbidden' ? 'הפעולה למנהל/ת הפלטפורמה בלבד' : 'המסד דחה את הנתונים');
    }
    return res.data;
  }

  async function compare(s) {
    var it = { s: s, on: false };
    try {
      var ex = await call('deal_import_existing', { p_settlement: s.name, p_from: prevDay(s.from) });
      it.c = classify(s.rows, ex.rows);
      it.foreign = looksForeign(it.c, s.rows, ex.rows, ex.gushim);
      it.on = !it.foreign;
    } catch (e) { it.error = e.message; }
    return it;
  }

  async function open(file) {
    var box = el('dealsFileBox');
    var p = parse(await file.text());
    if (p.error) { state = null; box.innerHTML = ''; showToast(p.error); return; }
    /* busy כבר בהשוואה: קובץ שני שנבחר באמצע היה מערבב את היישובים שלו בראשון */
    state = { file: p, items: [], busy: 'משווה למאגר' };
    /* קריאות בלבד, ולכן חמש במקביל. הכתיבה ב-save נשארת בטור: כולה נועלת את אותה הרצה */
    var next = 0, done = 0, total = p.settlements.length;
    async function worker() {
      while (next < total) {
        var i = next++;
        state.items[i] = await compare(p.settlements[i]);
        done++;
        box.innerHTML = '<p class="acc-sub">משווה למאגר: ' + done + ' מתוך ' + total + '</p>';
      }
    }
    await Promise.all([1, 2, 3, 4, 5].map(worker));
    state.busy = false;
    render();
  }

  function rowsHtml(list) {
    return list.map(function (a) {
      return '<li>' + escapeHtml(heDay(a.r[3]) + ' · ' + place(a.r) + ' · במאגר ' + shekel(a.old.price) + ', ב-Govmap ' + shekel(a.price))
        + (a.why ? ' <span class="acc-sub" style="margin:0">(' + escapeHtml(WHY[a.why]) + ')</span>' : '') + '</li>';
    }).join('');
  }

  function render() {
    var box = el('dealsFileBox');
    var on = state.items.filter(function (x) { return x.on; });
    var sum = function (k) { return on.reduce(function (n, x) { return n + x.c[k].length; }, 0); };
    var fixes = sum('fix');
    box.innerHTML = '<div style="overflow-x:auto"><table class="cma-table"><thead><tr>'
      + '<th></th><th>יישוב</th><th>בקובץ</th><th>כבר במאגר</th><th>חדשות</th><th>מחיר לתיקון</th><th>לבדיקה</th><th></th></tr></thead><tbody>'
      + state.items.map(function (x, i) {
        var note = x.error ? x.error : x.done ? x.done
          : x.foreign ? 'נראה שאלה עסקאות של יישוב אחר. בלי סימון יירשם ככישלון'
          : x.s.capped ? 'Govmap נתן רק עד ' + heDay(x.s.oldest) : '';
        return '<tr><td><input type="checkbox" data-df-on="' + i + '" aria-label="' + escapeHtml('לייבא את ' + x.s.name) + '"' + (x.on ? ' checked' : '') + (x.error || state.busy || x.done ? ' disabled' : '') + '></td>'
          + '<td><strong>' + escapeHtml(x.s.name) + '</strong></td><td>' + admInt(x.s.rows.length) + '</td>'
          + (x.c ? '<td>' + admInt(x.c.same.length) + '</td><td>' + admInt(x.c.fresh.length) + '</td><td>' + admInt(x.c.fix.length) + '</td><td>' + admInt(x.c.unclear.length) + '</td>' : '<td colspan="4">-</td>')
          + '<td' + (x.error || x.foreign ? ' style="color:var(--danger,#c0392b)"' : '') + '>' + escapeHtml(note) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      + details('מחירים לתיקון', 'fix') + details('לבדיקה ידנית (לא ייכתבו)', 'unclear')
      + (state.file.failed.length ? '<p class="acc-sub">' + admInt(state.file.failed.length) + ' יישובים נכשלו בסריקה וירשמו ככישלון: '
        + escapeHtml(state.file.failed.slice(0, 12).map(function (f) { return f.name; }).join(', ')) + (state.file.failed.length > 12 ? ' ועוד' : '') + '</p>' : '')
      + (state.summary ? '<pre style="white-space:pre-wrap;font-family:inherit">' + escapeHtml(state.summary) + '</pre>'
        : '<label style="display:flex;align-items:center;gap:6px;margin:10px 0;cursor:pointer"><input type="checkbox" id="dealsFileFix"' + (state.noFix ? '' : ' checked') + (state.busy ? ' disabled' : '') + '> לתקן גם ' + admInt(fixes) + ' מחירים של עסקאות קיימות</label>'
        + '<button type="button" class="btn btn-gold" id="dealsFileSave"' + (state.busy || !(on.length || state.file.failed.length) ? ' disabled' : '') + '>'
        + (state.busy ? escapeHtml(state.busy) : 'ייבוא ' + admInt(sum('fresh')) + ' עסקאות חדשות מ-' + admInt(on.length) + ' יישובים') + '</button>');
  }

  function details(title, k) {
    var n = 0;
    var body = state.items.filter(function (x) { return x.c && x.c[k].length; }).map(function (x) {
      n += x.c[k].length;
      return '<strong>' + escapeHtml(x.s.name) + '</strong><ul style="margin:4px 0 10px">' + rowsHtml(x.c[k]) + '</ul>';
    }).join('');
    return n ? '<details style="margin-top:10px"><summary style="cursor:pointer">' + escapeHtml(title) + ' (' + admInt(n) + ')</summary><div style="margin-top:8px">' + body + '</div></details>' : '';
  }

  async function importOne(x) {
    var fixed = [], refused = 0;
    if (x.c.fix.length && !state.noFix) {
      var f = await call('deal_price_fix', { p_settlement: x.s.name, p_fixes: x.c.fix.map(function (a) {
        return { id: a.old.id, old: a.old.price, 'new': a.price, parts: a.parts };
      }) });
      var skipped = {};
      (f.skipped || []).forEach(function (s) { skipped[s.id] = 1; });
      fixed = x.c.fix.filter(function (a) { return !skipped[a.old.id]; });
      refused = x.c.fix.length - fixed.length;
    }
    /* שולחים גם את מה שכבר במאגר: upsert_deals מתאימה לפי ספירה, ובלי השורות
       הקיימות דירה זהה שנוספה בפרויקט הייתה נספגת בקיימת ונעלמת. */
    var rows = sendRows(x.c, fixed);
    var added = 0, rejected = 0;
    for (var i = 0; i === 0 || i < rows.length; i += 150) {
      var r = await call('upsert_deals', { p_settlement: x.s.name, p_rows: rows.slice(i, i + 150) });
      added += r.added; rejected += r.rejected_count;
    }
    x.done = 'נוספו ' + admInt(added) + (fixed.length ? ', תוקנו ' + admInt(fixed.length) + ' מחירים' : '')
      + (refused ? ', ' + admInt(refused) + ' תיקוני מחיר לא בוצעו' : '') + (rejected ? ', נדחו ' + admInt(rejected) : '');
  }

  async function save() {
    if (!state || state.busy) return;
    var broken = [];
    var todo = state.items.filter(function (x) { return x.on && !x.done; });
    state.busy = 'מתחיל ייבוא';
    render();
    /* ייבוא קודם שנקטע (לשונית שנסגרה) משאיר הרצה פתוחה, שבה עסקאות קיימות כבר "נספגו":
       ייבוא חוזר לתוכה היה מכניס אותן שוב. סוגרים אותה, ומתחילים חדשה. */
    try {
      var open = await sb.from('deal_sync_runs').select('id').is('finished_at', null).limit(1);
      if (open.error) throw new Error(heErr(open.error));
      if (open.data.length) await call('deal_sync_run_finish', {});
    } catch (e) {
      state.busy = false;
      render();
      showToast('הייבוא לא התחיל: ' + e.message);
      return;
    }
    for (var i = 0; i < todo.length; i++) {
      state.busy = 'מייבא ' + (i + 1) + ' מתוך ' + todo.length + ': ' + todo[i].s.name;
      render();
      try { await importOne(todo[i]); }
      catch (e) { todo[i].error = 'נכשל: ' + e.message; todo[i].on = false; broken.push({ name: todo[i].s.name, error: 'הייבוא נקטע: ' + e.message }); }
    }
    /* יישוב שנקטע אחרי מנה ראשונה כבר רשום כהצלחה, ולכן גם הוא נרשם ככישלון.
       גם רשימה של יישוב אחר שלא סומנה נרשמת, אחרת היישוב חוזר בראש כל סריקה */
    var failed = state.file.failed.concat(broken, state.items.filter(function (x) { return x.foreign && !x.on && !x.done && !x.error; })
      .map(function (x) { return { name: x.s.name, error: 'עיר אחרת: העסקאות בקובץ אינן של היישוב' }; }));
    var lost = 0;
    if (failed.length) { state.busy = 'רושם כישלונות'; render(); }
    for (var j = 0; j < failed.length; j++) {
      try { await call('deal_sync_fail', { p_settlement: failed[j].name, p_error: String(failed[j].error || '').slice(0, 300) }); }
      catch (e) { lost++; }
    }
    try {
      var fin = await call('deal_sync_run_finish', {});
      state.summary = (fin && fin.summary) || 'הייבוא הסתיים';
      if (lost) state.summary += '\n' + lost + ' יישובים שנכשלו לא נרשמו.';
    } catch (e) { state.summary = 'הייבוא הסתיים, אבל הסיכום לא נוצר: ' + e.message; }
    state.busy = false;
    render();
    if (typeof loadDealSettlements === 'function') loadDealSettlements();
    if (typeof loadDealSyncRuns === 'function') loadDealSyncRuns();
  }

  global.dealsFileInit = function () {
    var inp = el('dealsFileInput');
    var box = el('dealsFileBox');
    if (!inp || inp.dataset.ready) return;
    inp.dataset.ready = '1';
    inp.disabled = false;
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      inp.value = '';
      if (!f || (state && state.busy)) return;
      open(f).catch(function (e) { state = null; box.innerHTML = ''; showToast('קריאת הקובץ נכשלה: ' + heErr(e)); });
    });
    box.addEventListener('change', function (e) {
      if (!state) return;
      if (e.target.dataset.dfOn != null) state.items[+e.target.dataset.dfOn].on = e.target.checked;
      else if (e.target.id === 'dealsFileFix') state.noFix = !e.target.checked;
      render();
    });
    box.addEventListener('click', function (e) { if (e.target.closest('#dealsFileSave')) save(); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
