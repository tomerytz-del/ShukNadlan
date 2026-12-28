/* ==========================================================================
   תיבת המשימות של מנהל/ת הפלטפורמה (שלב 3 בשדרוג האדמין, docs/admin-inbox.md)
   --------------------------------------------------------------------------
   ארבעת התורים שמחכים למנהל/ת - לידים ללא יעד, בקשות החזר, ערעורי רישיון
   ו"חסר למנטור" - ברשימה אחת, לפי הדחיפות ביחס לזמן היעד (admin_inbox,
   מיגרציה 20270719090000). צבע לפי ההמתנה: ירוק בזמן, צהוב מעבר לחצי, אדום
   כשחרג.

   **ההחלטה עצמה נשארת במסך של כל תור.** "פתיחה" עוברת לאקורדיון הקיים, עם
   האישורים, המיילים והרישום שכבר יש לו - ובמיוחד ההחזר, שעובר רק דרך ה-Edge
   Function שלו. כך אין כאן עותק שני של לוגיקה של כסף או של רישיון.

   הקובץ נטען לפני assets/crm.js ומשתמש בגלובלים שלו (sb, esc, shekel,
   accSetCount, gotoSection, heErr, showToast, admEl, admInt, plural, motionOff) רק
   בזמן קריאה.

   כאן גם "שמות שלא זוהו" (accAreaMisses) - התור היחיד שההכרעה בו לא הייתה
   במסך משלו אלא בתוך הדוח החודשי.
   ========================================================================== */

/* הסוג → איך הוא נקרא, ולאיזה מסך "פתיחה" עוברת */
const ADMIN_INBOX_KINDS = {
  unrouted_lead:  { label:'ליד ללא יעד',    acc:'accUnroutedLeads' },
  license_appeal: { label:'ערעור רישיון',   acc:'accLicenseAppeals' },
  refund:         { label:'בקשת החזר',      acc:'accRefundQueue' },
  coach_gap:      { label:'חסר למנטור',     acc:'accCoachGaps' },
  // טיוטת AI לדף שכונה - האישור ב"SEO ושכונות" (assets/crm-hood-drafts.js)
  hood_draft:     { label:'תיאור שכונה',    acc:'accNeighborhoods' },
  // דיווח על ליד לא תקין שעבר את תקרת הניצול - ההחלטה ב"דיווחי לידים" (docs/lead-refunds.md)
  lead_report:    { label:'דיווח על ליד',   acc:'accLeadReports' },
  // ארבעת התורים שנכנסו לתיבה במיגרציה 20280501090000. עד שהיא רצה ה-RPC פשוט
  // אינו מחזיר אותם, והצ'יפים שלהם ריקים - לכן הם כאן לפני המסד (deploy-path)
  ext_exclusivity:{ label:'בלעדיות חיצונית', acc:'accExtExcl' },
  suggestion:     { label:'הצעה לשיפור',    acc:'accSuggestions' },
  tier_request:   { label:'שינוי מסלול',    acc:'accSubscriptions' },
  // ההחלטה בשורה עצמה: אישור או דחייה (admin_phone_request_decide)
  phone_request:  { label:'החלפת טלפון',    acc:'accAdminInbox', decide: decidePhoneRequest },
  // שורה אחת לכל הנושאים (docs/gabriela-gaps.md)
  gabriela_gap:   { label:'לשפר בגבריאלה',  acc:'accGabGaps' },
  // שורה אחת לכל השמות, וההכרעה בלשונית "שמות שלא זוהו" (accAreaMisses, למטה).
  // עד 22.12.2026 היא ישבה בתוך הדוח החודשי - פעולת כתיבה בדוח לקריאה
  area_miss:      { label:'שמות שלא זוהו',  acc:'accAreaMisses' },
};

let adminInboxKind = null;      // הצ'יפ הנבחר; null = הכל
let adminInboxBusy = false;
// הפריט האחרון שנפתח, כדי לסמן את הבא כשחוזרים לתיבה: { key, index }.
// אם הוא עוד בתיבה (לא טופל) - הוא המסומן; אם יצא - מי שתפס את מקומו
let adminInboxLast = null;

const inboxKey = row => row.kind + '|' + row.ref_id;

function inboxWaitText(min){
  const m = Math.max(0, Number(min) || 0);
  if (m < 60) return m + ' דק׳';
  const h = Math.floor(m / 60);
  if (h < 48) return h + ' שע׳';
  return Math.floor(h / 24) + ' ימים';
}

/* ירוק עד חצי מזמן היעד, צהוב עד הזמן, אדום מעבר לו (HANDOFF סעיף 4.3) */
function inboxWaitClass(row){
  const ratio = (Number(row.waiting_minutes) || 0) / Math.max(1, Number(row.sla_minutes) || 1);
  return ratio >= 1 ? 'is-late' : ratio >= 0.5 ? 'is-warn' : 'is-ok';
}

/* כותרת ושורת משנה לכל סוג. **אין כאן טלפון, מייל או תוכן פנייה** - גם
   ה-RPC אינו מחזיר אותם (חוץ מהטלפון של הסוכן/ת בבקשה להחליף אותו). מי שצריך/ה אותם פותח/ת את המסך של התור. */
function inboxRowText(row){
  const m = row.meta || {};
  if (row.kind === 'unrouted_lead'){
    const kinds = typeof UNROUTED_KIND_LABELS !== 'undefined' ? UNROUTED_KIND_LABELS : {};
    const reasons = typeof UNROUTED_REASONS !== 'undefined' ? UNROUTED_REASONS : {};
    return { title: kinds[m.lead_kind] || 'ליד', sub: [m.city, reasons[m.reason] || ''].filter(Boolean).join(' · ') };
  }
  if (row.kind === 'refund'){
    return { title: m.agent || 'סוכן/ת', sub: typeof shekel === 'function' ? shekel(m.amount) : String(m.amount || '') };
  }
  if (row.kind === 'license_appeal'){
    return { title: m.name || 'פונה', sub: m.license ? 'רישיון ' + m.license : '' };
  }
  if (row.kind === 'lead_report'){
    const reasons = typeof LEAD_REPORT_REASON_LABEL !== 'undefined' ? LEAD_REPORT_REASON_LABEL : {};
    return { title: m.agent || 'סוכן/ת', sub: [reasons[m.reason] || '', m.lead_type === 'store' ? 'ליד מהחנות' : '', m.city].filter(Boolean).join(' · ') };
  }
  if (row.kind === 'hood_draft'){
    return { title: m.name || 'שכונה', sub: [m.city, 'טיוטת AI לאישור'].filter(Boolean).join(' · ') };
  }
  if (row.kind === 'coach_gap'){
    const n = Number(m.asked) || 0;
    return { title: m.topic || 'נושא', sub: n === 1 ? 'שאלה אחת' : n + ' שאלות' };
  }
  if (row.kind === 'ext_exclusivity'){
    return { title: m.agent || 'סוכן/ת', sub: [m.city, m.failed ? 'הקריאה האוטומטית נכשלה' : 'לבדיקה ידנית'].filter(Boolean).join(' · ') };
  }
  if (row.kind === 'suggestion'){
    return { title: m.agent || 'סוכן/ת', sub: m.screen ? 'במסך: ' + m.screen : '' };
  }
  if (row.kind === 'tier_request'){
    return { title: m.agent || 'סוכן/ת', sub: (m.from ? 'מ-' + Tiers.label(m.from) + ' ' : '') + 'ל-' + Tiers.label(m.to) };
  }
  if (row.kind === 'area_miss'){
    const n = Number(m.count) || 0;
    return { title: n === 1 ? 'שם אחד שלא זוהה' : n + ' שמות שלא זוהו', sub: m.top ? 'המוביל: ' + m.top : '' };
  }
  if (row.kind === 'gabriela_gap'){
    const open = Number(m.open) || 0, planned = Number(m.planned) || 0;
    return { title: plural(open + planned, 'נושא אחד', 'נושאים'),
      sub: [open ? plural(open, 'אחד מחכה להחלטה', 'מחכים להחלטה') : '', planned ? planned + ' לתיקון' : ''].filter(Boolean).join(' · ') };
  }
  if (row.kind === 'phone_request'){
    return { title: m.agent || 'סוכן/ת', sub: 'מ-' + (m.from || '(אין)') + ' ל-' + m.to };
  }
  return { title: (ADMIN_INBOX_KINDS[row.kind] || {}).label || 'פריט', sub: '' };
}

async function loadAdminInbox(){
  const list = document.getElementById('adminInboxList');
  if (!list || adminInboxBusy) return;
  adminInboxBusy = true;
  const [inbox, counts] = await Promise.all([
    sb.rpc('admin_inbox', { p_kind: adminInboxKind, p_limit: 100, p_offset: 0 }),
    sb.rpc('admin_inbox_counts'),
  ]);
  adminInboxBusy = false;

  const err = inbox.error || counts.error;
  if (err){
    // ‏PGRST202/42883 - האתר עולה לפני המסד (docs/netlify-usage.md, הסקיל
    // deploy-path): בדקות שבין הדיפלוי למיגרציה הפונקציה עוד לא קיימת
    list.innerHTML = '<div class="empty-state">' + esc(
      (err.code === 'PGRST202' || err.code === '42883')
        ? 'תיבת המשימות עוד לא קיימת במסד - המיגרציה 20270719090000_admin_inbox.sql טרם רצה.'
        : 'שגיאה בטעינת תיבת המשימות: ' + heErr(err)) + '</div>';
    return;
  }

  const c = counts.data || {};
  const total = Number(c.total) || 0;
  const overdue = Number(c.overdue) || 0;
  // המונה בתפריט: כל מה שממתין. אדום רק כשמשהו חרג (navHotNow ב-crm.js)
  if (typeof navHotNow !== 'undefined'){
    if (overdue) navHotNow.add('accAdminInbox'); else navHotNow.delete('accAdminInbox');
  }
  window.adminInboxCounts = c;
  accSetCount('accAdminInbox', total || '');

  renderAdminInboxChips(c);
  renderAdminInboxRows(Array.isArray(inbox.data) ? inbox.data : []);
  renderAdminSla(c.sla || {});
}

function renderAdminInboxChips(c){
  const host = document.getElementById('adminInboxChips');
  if (!host) return;
  const kinds = c.kinds || {};
  host.innerHTML = '';
  [[null, 'הכל', Number(c.total) || 0, Number(c.overdue) || 0]]
    .concat(Object.keys(ADMIN_INBOX_KINDS).map(k => [k, ADMIN_INBOX_KINDS[k].label,
      Number((kinds[k] || {}).total) || 0, Number((kinds[k] || {}).overdue) || 0]))
    .forEach(([key, label, n, late]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'inbx-chip';
      b.setAttribute('aria-pressed', String(adminInboxKind === key));
      b.innerHTML = esc(label) + (n ? ' · <span class="n' + (late ? ' is-late' : '') + '">' + esc(String(n)) + '</span>' : '');
      if (late) b.title = late + ' חרגו מזמן היעד';
      b.addEventListener('click', () => {
        if (adminInboxKind === key) return;
        adminInboxKind = key;
        adminInboxLast = null;   // הסימון שייך לרשימה שממנה יצאו, לא לסינון אחר
        loadAdminInbox();
      });
      host.appendChild(b);
    });
}

function renderAdminInboxRows(rows){
  const list = document.getElementById('adminInboxList');
  if (!list) return;
  // הסימון חד-פעמי: נצרך בציור שאחרי החזרה - גם כשהתיבה התרוקנה, אחרת הוא
  // היה נדבק לפריט שיגיע בעוד שעות
  const last = adminInboxLast;
  adminInboxLast = null;
  if (!rows.length){
    list.innerHTML = '<div class="empty-state">' + (adminInboxKind
      ? 'אין כרגע פריטים מהסוג הזה.' : 'אין כרגע שום דבר שמחכה לך. 🎯') + '</div>';
    return;
  }
  list.innerHTML = '';
  let nextIdx = -1;
  if (last){
    nextIdx = rows.findIndex(r => inboxKey(r) === last.key);
    if (nextIdx < 0) nextIdx = Math.min(last.index, rows.length - 1);
  }
  const tabIdx = Math.max(0, nextIdx);   // roving tabindex: Tab נכנס לשורה אחת, J/K זזים
  rows.forEach((row, i) => {
    const el = buildInboxRow(row, () => {
      adminInboxLast = { key: inboxKey(row), index: i };
      // התיבה נסגרת ביציאה, כדי שהחזרה אליה (openAcc) תפתח אותה מחדש ותטען
      // אותה - בלי זה היא נשארת פתוחה, ה-toggle לא יורה והרשימה ישנה
      const acc = document.getElementById('accAdminInbox');
      if (acc && acc.open) acc.open = false;
    });
    if (i === nextIdx) el.classList.add('is-next');
    el.tabIndex = i === tabIdx ? 0 : -1;
    list.appendChild(el);
  });
}

/* שורה אחת - גם לתיבה וגם ל"דורש אותך היום" במרכז הפיקוד. ‏onOpen רץ לפני
   המעבר למסך. סוג שהאתר אינו מכיר עובר לתיבה עצמה. */
function buildInboxRow(row, onOpen){
  const def = ADMIN_INBOX_KINDS[row.kind] || { label: 'פריט', acc: 'accAdminInbox' };
  const t = inboxRowText(row);
  const el = document.createElement('div');
  el.className = 'inbx-row';
  const slaH = Math.round((Number(row.sla_minutes) || 0) / 60);
  el.innerHTML =
    '<div class="inbx-main">'
    + '<div class="inbx-kind">' + esc(def.label) + '</div>'
    + '<div class="inbx-title">' + esc(t.title) + '</div>'
    + (t.sub ? '<div class="inbx-sub">' + esc(t.sub) + '</div>' : '')
    + '</div>'
    + '<span class="inbx-wait ' + inboxWaitClass(row) + '" title="' + esc('זמן היעד: ' + slaH + ' שעות') + '">'
    +   esc((row.overdue ? 'חרג · ' : '') + inboxWaitText(row.waiting_minutes)) + '</span>';
  if (def.decide){
    [[true, 'אישור'], [false, 'דחייה']].forEach(([ok, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = ok ? 'inbx-open inbx-decide' : 'btn btn-ghost';
      b.textContent = label;
      b.setAttribute('aria-label', label + ' - ' + def.label + ': ' + t.title);
      b.addEventListener('click', () => def.decide(row, ok, el));
      el.appendChild(b);
    });
    return el;
  }
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'inbx-open';
  open.textContent = 'פתיחה';
  open.setAttribute('aria-label', 'פתיחת ' + def.label + ': ' + t.title);
  open.addEventListener('click', () => {
    if (onOpen) onOpen();
    gotoSection(def.acc);
  });
  el.appendChild(open);
  return el;
}

const PHONE_REQUEST_ERRORS = {
  phone_taken: 'המספר כבר רשום אצל סוכן/ת אחר/ת.', bad_phone: 'המספר אינו תקין.', no_member: 'הכרטיס כבר אינו פעיל.',
  phone_only: 'הסוכן/ת נכנס/ת רק עם וואטסאפ מהנייד הנוכחי. קודם צריך להוסיף לחשבון מייל וסיסמה.',
};
async function decidePhoneRequest(row, ok, el){
  const m = row.meta || {};
  if (ok && !confirm('להחליף את הטלפון של ' + (m.agent || 'הסוכן/ת') + ' ל-' + m.to
    + '?\nהמספר יופיע בכל המודעות, וגבריאלה תזהה את הסוכן/ת רק ממנו.')) return;
  const btns = el.querySelectorAll('button');
  btns.forEach(b => { b.disabled = true; });
  const { data, error } = await sb.rpc('admin_phone_request_decide', { p_id: row.ref_id, p_approve: ok });
  if (error || !data || (!data.ok && data.reason !== 'not_pending')){
    btns.forEach(b => { b.disabled = false; });
    showToast('לא נשמר: ' + (error ? heErr(error) : PHONE_REQUEST_ERRORS[data && data.reason] || 'אפשר לנסות שוב.'));
    return;
  }
  el.remove();
  showToast(!data.ok ? 'הבקשה כבר אינה ממתינה.' : ok ? 'הטלפון הוחלף, ונשלחת הודעה לסוכן/ת.' : 'הבקשה נדחתה, ונשלחת הודעה לסוכן/ת.');
  loadAdminInbox();
}

/* מקלדת - התיבה כתור עבודה: J/↓ לבא, K/↑ לקודם, Enter פותח. רק כשהפוקוס
   על שורה, ולכן הקלדה בשדה (זמן היעד) או בכל מקום אחר ב-CRM אינה נתפסת. */
function inboxKeydown(e){
  const row = e.target.closest && e.target.closest('.inbx-row');
  if (!row || e.target !== row || e.altKey || e.ctrlKey || e.metaKey) return;
  // ‏e.code ולא e.key: בפריסה עברית J ו-K הם ח ו-ל (כמו הקיצורים ב-crm.js)
  const k = e.key, c = e.code;
  if (k === 'Enter'){
    const open = row.querySelector('.inbx-open:not(.inbx-decide)');   // אישור רק בלחיצה עליו
    if (open){ e.preventDefault(); open.click(); }
    return;
  }
  const step = (c === 'KeyJ' || k === 'ArrowDown') ? 1
             : (c === 'KeyK' || k === 'ArrowUp') ? -1 : 0;
  if (!step) return;
  const to = step > 0 ? row.nextElementSibling : row.previousElementSibling;
  if (!to) return;
  e.preventDefault();
  row.tabIndex = -1;
  to.tabIndex = 0;
  to.focus();
}

/* "כללי זמן תגובה" - בשעות, לארבעת הסוגים שיש להם תור. admin_sla_set בודקת
   הרשאה וטווח (15 דקות עד 30 יום) בעצמה. */
function renderAdminSla(sla){
  const host = document.getElementById('adminSlaList');
  if (!host) return;
  host.innerHTML = '';
  Object.keys(ADMIN_INBOX_KINDS).forEach(kind => {
    if (sla[kind] == null) return;
    const row = document.createElement('div');
    row.className = 'inbx-sla-row';
    const id = 'adminSla-' + kind;
    row.innerHTML = '<label for="' + esc(id) + '">' + esc(ADMIN_INBOX_KINDS[kind].label) + ' (שעות)</label>'
      + '<input type="number" min="1" max="720" step="1" id="' + esc(id) + '" value="'
      + esc(String(Math.round(Number(sla[kind]) / 60 * 10) / 10)) + '">';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-ghost';
    save.textContent = 'שמירה';
    save.addEventListener('click', async () => {
      const hours = Number(row.querySelector('input').value);
      if (!(hours > 0)){ showToast('צריך מספר שעות חיובי'); return; }
      save.disabled = true;
      const { error } = await sb.rpc('admin_sla_set', { p_kind: kind, p_minutes: Math.round(hours * 60) });
      save.disabled = false;
      if (error){ showToast('שגיאה: ' + heErr(error)); return; }
      showToast('זמן היעד עודכן');
      loadAdminInbox();
    });
    row.appendChild(save);
    host.appendChild(row);
  });
}

/* פתיחת התיבה טוענת אותה מחדש: החלטה שהתקבלה במסך של תור אחר (החזר שסומן
   "בוצע", ערעור שאושר) מוציאה את הפריט מהתיבה, ובלי זה הוא היה נשאר בה עד
   הטעינה הבאה של הדף. */
(function wireAdminInbox(){
  const acc = document.getElementById('accAdminInbox');
  if (acc) acc.addEventListener('toggle', () => { if (acc.open) loadAdminInbox(); });
  const list = document.getElementById('adminInboxList');
  if (list) list.addEventListener('keydown', inboxKeydown);
  if (acc && acc.open) loadAdminInbox();
})();

/* ---------- שמות שלא זוהו (accAreaMisses) ----------
   הצד המאשר של הלולאה (docs/search-core.md, "הלולאה"): שם מקום שגולש/ת כתב/ה
   באתר או לגבריאלה, ושאינו שכונה, כינוי או יישוב שאנחנו מכירים - ולכן
   החיפוש התעלם ממנו. "אישור" כותב שורה ל-neighborhood_aliases
   (area_alias_approve), ומאותו רגע האתר, שני הבוטים ושיוך העסקאות מזהים
   את השם. "דחייה" (רחוב, טעות הקלדה, לא מקום) מוציאה אותו מהרשימה. שום דבר
   כאן אינו נכתב מעצמו - ההצעה היא רק ברירת המחדל בבורר.

   30 יום, כמו השורה בתיבה (_area_miss_report(30) ב-admin_inbox), כדי שהמונה
   בלשונית והמספר בתיבה יספרו את אותם שמות. עד 22.12.2026 זה היה בלוק בדוח
   החודשי, לפי התקופה שנבחרה בו. */
const AREA_MISS_DAYS = 30;
const AREA_MISS_SOURCE = { site: 'באתר', whatsapp: 'אצל גבריאלה' };
let areaMissSeq = 0;

async function loadAreaMisses(){
  const host = document.getElementById('areaMissList');
  if (!host) return;
  const seq = ++areaMissSeq;
  const { data, error } = await sb.rpc('area_miss_report', { p_days: AREA_MISS_DAYS });
  if (seq !== areaMissSeq) return;

  if (error){
    host.replaceChildren(admEl('div', 'empty-state', 'שגיאה בטעינת השמות שלא זוהו: ' + heErr(error)));
    return;
  }
  const rows = Array.isArray(data) ? data : [];
  let left = rows.length;
  accSetCount('accAreaMisses', left || '');
  if (!rows.length){
    host.replaceChildren(admEl('div', 'empty-state',
      'אין כרגע שמות שלא זוהו. כל שם מקום שגולש/ת יכתוב ולא נזהה יופיע כאן.'));
    return;
  }

  // השכונות לבחירה - של הערים שברשימה בלבד: כינוי שייך לשכונה בעיר שלו
  const cities = [...new Set(rows.map(r => r.city).filter(Boolean))];
  let hoods = [];
  if (cities.length){
    const res = await sb.from('neighborhoods').select('id, name, city').in('city', cities).order('name');
    if (seq !== areaMissSeq) return;
    hoods = res.data || [];
  }

  const list = admEl('div', 'adm-facts adm-facts-wide');
  rows.forEach(r => list.appendChild(areaMissItem(r, hoods, item => {
    // ההכרעה מוציאה את השם מהתור: הוא מתקפל, והבא עולה למקומו. התיבה עצמה
    // נטענת מחדש כשחוזרים אליה
    left -= 1;
    accSetCount('accAreaMisses', left || '');
    collapseOut(item, () => {
      // טעינה חדשה שהתחילה בזמן הקיפול כבר ציירה רשימה משלה
      if (!left && seq === areaMissSeq) host.replaceChildren(admEl('div', 'empty-state', 'כל השמות טופלו.'));
    });
  })));
  host.replaceChildren(list);
}

function areaMissItem(r, hoods, onDecided){
  const item = admEl('div', 'adm-fact amiss-item');
  // textContent ולא innerHTML: זה טקסט שגולש/ת הקליד/ה
  item.appendChild(admEl('span', 'adm-fact-lbl', r.phrase + (r.city ? ' · ' + r.city : '')));
  const srcs = (r.sources || []).map(x => AREA_MISS_SOURCE[x] || x).join(' ו');
  item.appendChild(admEl('span', 'adm-fact-val',
    plural(Number(r.sessions) || 0, 'מבקר/ת אחד/ת', 'מבקרים', admInt(r.sessions)) + ' · ' +
    plural(Number(r.searches) || 0, 'חיפוש אחד', 'חיפושים', admInt(r.searches)) + (srcs ? ' · ' + srcs : '')));

  const opts = hoods.filter(h => h.city === r.city);
  if (!opts.length && r.suggestion_id) opts.push({ id: r.suggestion_id, name: r.suggestion_name });
  const ctl = admEl('div', 'amiss-ctl');
  const sel = document.createElement('select');
  sel.className = 'rm-sel amiss-sel';
  sel.setAttribute('aria-label', 'השכונה ש"' + r.phrase + '" הוא כינוי שלה');
  sel.appendChild(new Option('בחרו שכונה', ''));
  opts.forEach(h => sel.appendChild(new Option(h.name + (h.id === r.suggestion_id ? ' (הצעה)' : ''), h.id)));
  if (r.suggestion_id) sel.value = r.suggestion_id;
  const ok = admEl('button', 'btn btn-gold', 'אישור ככינוי');
  ok.type = 'button';
  const no = admEl('button', 'btn btn-ghost', 'דחייה');
  no.type = 'button';
  // מה קרה נאמר בהודעה, כי השורה עצמה מתקפלת ויוצאת מהרשימה
  const done = text => { showToast(text); onDecided(item); };
  ok.addEventListener('click', async () => {
    if (!sel.value){ showToast('בחרו את השכונה שהשם הוא כינוי שלה'); return; }
    ok.disabled = no.disabled = true;
    const { data: added, error: e } = await sb.rpc('area_alias_approve', { p_phrase: r.phrase, p_neighborhood_id: sel.value });
    if (e){ ok.disabled = no.disabled = false; showToast('האישור נכשל: ' + heErr(e)); return; }
    const hood = sel.options[sel.selectedIndex].text.replace(' (הצעה)', '');
    done(added ? '✓ "' + r.phrase + '" הוא עכשיו כינוי של ' + hood : '"' + r.phrase + '" כבר היה כינוי של ' + hood);
  });
  no.addEventListener('click', async () => {
    ok.disabled = no.disabled = true;
    const { error: e } = await sb.rpc('area_miss_dismiss', { p_phrase_key: r.phrase_key, p_city: r.city || '' });
    if (e){ ok.disabled = no.disabled = false; showToast('הדחייה נכשלה: ' + heErr(e)); return; }
    done('נדחה - לא יופיע שוב');
  });
  ctl.append(sel, ok, no);
  item.appendChild(ctl);
  return item;
}

(function wireAreaMisses(){
  const acc = document.getElementById('accAreaMisses');
  if (acc) acc.addEventListener('toggle', () => { if (acc.open) loadAreaMisses(); });
  if (acc && acc.open) loadAreaMisses();
})();

/* פריט שטופל מתקפל מהרשימה ב-200ms (docs/admin-navigation.md, "תנועה"): גובה
   ושקיפות לאפס, ואז יוצא מה-DOM. בלי תנועה (prefers-reduced-motion או "עצירת
   אנימציות" בתפריט הנגישות) - יוצא מיד. */
function collapseOut(el, then){
  const finish = () => { el.remove(); if (then) then(); };
  if (motionOff() || !el.animate) return finish();   // motionOff (crm.js): המערכת או תפריט הנגישות
  const h = el.offsetHeight;
  el.style.overflow = 'hidden';
  el.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px' }],
    { duration: 200, easing: 'ease-out' }).finished.then(finish, finish);
}
