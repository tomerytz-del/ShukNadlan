/* ==========================================================================
   "למה מוחקים" - הפאנל של מנהלי הפלטפורמה (docs/account-closure.md)
   --------------------------------------------------------------------------
   קורא את account_closure_events (מיגרציה 20280408090000): שורה לכל בקשת
   מחיקה של יועץ/ת, חברה יזמית או בעל/ת מקצוע, בלי שם, טלפון או מייל. ה-RLS
   פותח את הטבלה למנהלי פלטפורמה בלבד, ולכן אין כאן בדיקת הרשאה משלנו.

   מה מוצג, לתקופה שנבחרה (30 / 90 / 365 יום):
     * כמה ביקשו למחוק, כמה ביטלו, ולפי סוג חשבון.
     * הסיבות - כל סיבה נספרת בנפרד (אפשר לסמן כמה), לפי הקוד הקבוע שלה
       (reason_codes, account_closure_reasons, מ-20280412090000), ומוצגת בנוסח
       העדכני. בקשה בלי קודים (לפני הקודים) נקראת מהטקסט, "סיבות: א; ב | פירוט: ...".
       טקסט חופשי בלי רשימה (חברות יזמיות, בעלי מקצוע) - "טקסט חופשי בלבד".
     * מסלול ווותק, ומה היה בחשבון (נכסים, לידים, גבריאלה) - לפי snapshot.
     * הרשימה עצמה, מהחדש לישן.
     * היו פעילים ונעצרו (closure_risk_agents, 20280416090000): יועצים עם פעולות ב-3 ימים ומעלה
       בימים 21-90, ובלי פעולה ב-21 הימים האחרונים - כדי לפנות לפני שהם מבקשים למחוק.
     * ניהול הסיבות שבטופס: סיבה חדשה ונוסח חדש נשמרים כטיוטה, ומגיעים ליועצים
       רק אחרי "אישור" (closure_reason_propose / _approve / _discard / _retire).

   הקובץ נטען בעצלות (crmNeed('closures'), assets/crm-lazy.js).
   ========================================================================== */

let closureRows = [];
let closureDays = 90;
let closureOffices = {};
let closureReasons = [];

const CLOSURE_REASON_STATUS = { active: 'בטופס', draft: 'ממתינה לאישור', retired: 'הוצאה מהטופס' };
let closureReasonByCode = new Map();

const CLOSURE_KIND = { agent: 'יועץ/ת', developer: 'חברה יזמית', professional: 'בעל/ת מקצוע' };
const CLOSURE_NO_REASON = 'לא נמסרה סיבה';
const CLOSURE_FREE_TEXT = 'טקסט חופשי בלבד';

/* "סיבות: א; ב | פירוט: ג" -> { why:['א','ב'], more:'ג' }. כל דבר אחר הוא טקסט חופשי. */
function closureParseReason(text){
  let t = String(text || '').trim();
  if (!t) return { why: [], more: '' };
  // הפירוט הוא תמיד האחרון, ומה שהוקלד בו יכול להכיל " | " - חותכים רק במופע הראשון
  let more = '';
  const cut = t.startsWith('פירוט: ') ? 0 : t.indexOf(' | פירוט: ');
  if (cut >= 0){ more = t.slice(cut + (cut ? 10 : 7)).trim(); t = t.slice(0, cut); }
  if (t.startsWith('סיבות: ')) return { why: t.slice(7).split('; ').map(x => x.trim()).filter(Boolean), more };
  return cut >= 0 ? { why: [], more } : { why: [], more: t };
}

/* המזהים במסד הם free / mid / premium; השם לתצוגה מ-assets/tiers.js */
function closureTier(t){
  return t ? ((window.Tiers && Tiers.label(t)) || t) : '';
}

function closureTenureBucket(d){
  if (d == null) return 'לא ידוע';
  if (d < 30) return 'פחות מחודש';
  if (d < 90) return '1-3 חודשים';
  if (d < 365) return '3-12 חודשים';
  return 'מעל שנה';
}

/* ‏הנוסח לתצוגה של קוד: הנוסח המאושר, ואם עוד אין - הטיוטה */
function closureReasonLabel(code){
  const r = closureReasonByCode.get(code);
  if (!r) return code;
  const label = r.label || r.draft_label || code;
  return r.status === 'retired' ? label + ' (הוצאה מהטופס)' : label;
}

/* הסיבות של בקשה: לפי הקודים כשיש, ולפי הטקסט בבקשות שקדמו להם */
function closureWhyOf(r){
  const p = closureParseReason(r.reason);
  return { why: (r.reason_codes || []).length ? r.reason_codes.map(closureReasonLabel) : p.why, more: p.more };
}

async function loadClosuresAdmin(){
  const list = document.getElementById('closureList');
  if (!list) return;
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const cols = 'id, account_kind, requested_at, effective_at, cancelled_at, reason, tier, tenure_days, snapshot';
  const query = c => sb.from('account_closure_events').select(c)
    .gte('requested_at', since).order('requested_at', { ascending: false }).limit(1000);
  // האתר עולה לפני המיגרציה: עד שהיא רצה אין reason_codes (42703), והפאנל נטען בלעדיה.
  // הסיבות נטענות במקביל, כדי שהספירה תצויר פעם אחת ובנוסח העדכני
  const reasonsP = fetchClosureReasons();
  loadClosureRisk();
  let { data, error } = await query(cols + ', reason_codes');
  if (error && error.code === '42703') ({ data, error } = await query(cols));
  await reasonsP;
  if (error){
    list.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>';
    return;
  }
  closureRows = data || [];
  // המונה בתפריט: בקשות שלא בוטלו ב-30 הימים האחרונים. אינו תלוי בתקופה שנבחרה
  accSetCount('accClosures', closureSince(30).filter(r => !r.cancelled_at).length || '');
  closureOffices = {};
  renderClosuresAdmin();
  // שם המשרד מהטבלה החיה, לא מהיומן (היומן אינו מחזיק שמות). רק הרשימה צריכה אותו,
  // ולכן היא מצוירת קודם ומצוירת שוב כשהשמות מגיעים.
  const ids = Array.from(new Set(closureRows.map(r => r.snapshot && r.snapshot.agency_id).filter(Boolean)));
  if (!ids.length) return;
  const { data: ag } = await sb.from('agencies').select('id, name').in('id', ids);
  closureOffices = Object.fromEntries((ag || []).map(a => [a.id, a.name]));
  renderClosuresAdmin();
}

function closureSince(days){
  const from = Date.now() - days * 864e5;
  return closureRows.filter(r => Date.parse(r.requested_at) >= from);
}

/* ‏[[תווית, מספר], ...] ממוין מהגדול לקטן, כשורות עם אחוז מתוך total */
function closureTally(pairs, total){
  if (!pairs.length) return '<p class="ui-muted">אין נתונים בתקופה.</p>';
  return '<ul class="cls-tally">' + pairs.map(([label, n]) =>
    `<li><span>${escapeHtml(label)}</span><strong>${n}</strong>`
    + `<span class="ui-muted">${total ? Math.round(n * 100 / total) : 0}%</span></li>`).join('') + '</ul>';
}

function closureCount(rows, keyFn){
  const m = new Map();
  rows.forEach(r => [].concat(keyFn(r)).forEach(k => m.set(k, (m.get(k) || 0) + 1)));
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
}

function renderClosuresAdmin(){
  const list = document.getElementById('closureList');
  if (!list) return;
  const rows = closureSince(closureDays);
  const live = rows.filter(r => !r.cancelled_at);

  document.getElementById('closureTabs').innerHTML = [30, 90, 365].map(d =>
    uiChip(d === 365 ? 'שנה' : d + ' יום', { value: String(d), on: closureDays === d, icon: false })).join('');

  const agents = live.filter(r => r.account_kind === 'agent');
  const snapAvg = key => agents.length
    ? Math.round(agents.reduce((s, r) => s + (Number(r.snapshot && r.snapshot[key]) || 0), 0) / agents.length * 10) / 10 : 0;
  const gab = agents.filter(r => r.snapshot && r.snapshot.gabriela_used).length;
  const nothing = agents.filter(r => r.snapshot && !Number(r.snapshot.active_listings)).length;

  const reasons = closureCount(live, r => {
    const p = closureWhyOf(r);
    if (p.why.length) return p.why;
    return p.more ? CLOSURE_FREE_TEXT : CLOSURE_NO_REASON;
  });

  const sec = (h, body) => `<section><h4 class="ui-h3">${h}</h4>${body}</section>`;
  const avg = (label, v) => `<li><span>${label}</span><strong>${v}</strong><span></span></li>`;
  document.getElementById('closureSummary').innerHTML =
    `<p class="cls-lead"><strong>${live.length}</strong> בקשות מחיקה ${closureDays === 365 ? 'בשנה האחרונה' : 'ב-' + closureDays + ' הימים האחרונים'}`
    + (rows.length - live.length ? `, ועוד ${rows.length - live.length} שבוטלו` : '') + '.</p>'
    + (live.length ? '<div class="cls-grid">'
      + sec('למה', closureTally(reasons, live.length)
        + '<p class="ui-hint">אפשר לסמן כמה סיבות, ולכן הסכום עולה על מספר הבקשות.</p>')
      + sec('סוג חשבון', closureTally(closureCount(live, r => CLOSURE_KIND[r.account_kind] || r.account_kind), live.length))
      + sec('ותק', closureTally(closureCount(live, r => closureTenureBucket(r.tenure_days)), live.length))
      + sec('מסלול (יועצים)', closureTally(closureCount(agents, r => closureTier(r.tier) || 'לא ידוע'), agents.length))
      + (agents.length ? sec('מה היה בחשבון (יועצים)',
          closureTally([['בלי אף נכס פעיל', nothing], ['השתמשו בגבריאלה', gab]], agents.length)
          + '<ul class="cls-tally">' + avg('ממוצע נכסים פעילים', snapAvg('active_listings'))
          + avg('ממוצע לידים ב-30 יום', snapAvg('leads_30d')) + '</ul>') : '')
      + '</div>' : '');

  uiPager({
    mount: list, step: 10, noun: 'בקשות', countEl: document.getElementById('closureCountLine'),
    empty: '<div class="empty-state">אין בקשות מחיקה בתקופה הזו.</div>',
    render: r => {
      const s = r.snapshot || {};
      const p = closureWhyOf(r);
      const when = new Date(r.requested_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' });
      const office = s.agency_id && closureOffices[s.agency_id];
      const status = r.cancelled_at ? '<span class="ui-tag">בוטלה</span>'
        : (r.effective_at && new Date(r.effective_at) > new Date()
          ? `<span class="ui-tag ui-tag--accent">מתוזמנת ל-${escapeHtml(hebDate(r.effective_at))}</span>` : '');
      const facts = r.account_kind === 'agent'
        ? `נכסים פעילים ${Number(s.active_listings) || 0} · לידים ב-30 יום ${Number(s.leads_30d) || 0} · לקוחות ${Number(s.clients) || 0}`
          + ` · גבריאלה ${s.gabriela_used ? 'כן' : 'לא'}` + (s.role === 'manager' ? ' · מנהל/ת משרד' : '')
        : (r.account_kind === 'developer' ? `פרויקטים ${Number(s.projects) || 0}` : (s.kind ? 'תחום: ' + ((typeof PRO_TYPE_LABELS !== 'undefined' && PRO_TYPE_LABELS[s.kind]) || s.kind) : ''));
      return '<article class="sug-item">'
        + `<div class="sug-item-head"><strong>${escapeHtml(CLOSURE_KIND[r.account_kind] || r.account_kind)}</strong>`
        + (office ? `<button type="button" class="agc-link" data-agency-card="${escapeHtml(s.agency_id)}">${escapeHtml(office)}</button>` : '')
        + (r.tier ? `<span class="ui-tag">${escapeHtml(closureTier(r.tier))}</span>` : '')
        + (r.tenure_days != null ? `<span class="ui-muted">ותק ${Number(r.tenure_days)} ימים</span>` : '')
        + status + `<span class="ui-muted sug-when">${escapeHtml(when)}</span></div>`
        + (p.why.length ? `<div class="cls-why">${p.why.map(w => `<span class="ui-tag ui-tag--accent">${escapeHtml(w)}</span>`).join('')}</div>` : '')
        + (p.more ? `<p class="sug-body">${escapeHtml(p.more)}</p>` : '')
        + (!p.why.length && !p.more ? `<p class="ui-muted cls-facts">${CLOSURE_NO_REASON}</p>` : '')
        + (facts ? `<p class="ui-muted cls-facts">${escapeHtml(facts)}</p>` : '')
        + '</article>';
    },
  }).setItems(rows);
}

/* ---------- היו פעילים ונעצרו ---------- */

async function loadClosureRisk(){
  const box = document.getElementById('closureRiskAdmin');
  if (!box) return;
  const { data, error } = await sb.rpc('closure_risk_agents');
  if (error){
    // לפני שהמיגרציה רצה הפונקציה אינה קיימת (PGRST202), והחלק הזה פשוט לא מוצג
    box.innerHTML = error.code === 'PGRST202' ? '' : '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>';
    return;
  }
  const rows = data || [];
  const days = at => Math.floor((Date.now() - new Date(at)) / 864e5);
  box.innerHTML = '<h4 class="ui-h3">היו פעילים ונעצרו' + (rows.length ? ' (' + rows.length + ')' : '') + '</h4>'
    + '<p class="ui-hint"><span>יועצים שעבדו במערכת ב-3 ימים לפחות בחודשיים שלפני, ובלי שום פעולה ב-21 הימים האחרונים'
    + ' (גבריאלה, נכסים, לקוחות, לידים והסכמים). כדאי לפנות לפני שהם מבקשים למחוק.</span>'
    + '<span>מי שלא התחיל/ה לעבוד בכלל נמצא/ת באזור ההטמעה.</span></p>'
    + (rows.length ? '<div class="sug-list">' + rows.map(r => {
      const wa = waLink(r.phone);
      return '<article class="sug-item">'
        + `<div class="sug-item-head"><strong>${escapeHtml(r.display_name || 'ללא שם')}</strong>`
        + (r.agency_name ? `<span class="ui-muted">${escapeHtml(r.agency_name)}</span>` : '')
        + (r.tier ? `<span class="ui-tag">${escapeHtml(closureTier(r.tier))}</span>` : '')
        + (r.role === 'manager' ? '<span class="ui-tag">מנהל/ת משרד</span>' : '')
        + `<span class="ui-tag ui-tag--warn">${days(r.last_action_at)} ימים בלי פעולה</span></div>`
        + `<p class="ui-muted cls-facts">${escapeHtml('פעיל/ה ב-' + Number(r.active_days_before) + ' ימים בחודשיים שלפני · פעולה אחרונה '
          + hebDate(r.last_action_at) + ' · נכסים פעילים ' + Number(r.active_listings) + ' · לידים ב-30 יום ' + Number(r.leads_30d))}</p>`
        + (wa ? `<div class="cls-reason-acts"><a class="ui-btn ui-btn--secondary ui-btn--sm" href="${escapeHtml(wa)}" target="_blank" rel="noopener">וואטסאפ</a></div>` : '')
        + '</article>';
    }).join('') + '</div>'
      : '<div class="empty-state">אין כרגע יועצים שהיו פעילים ונעצרו.</div>');
}

/* ---------- ניהול הסיבות שבטופס ---------- */

async function fetchClosureReasons(){
  const box = document.getElementById('closureReasonsAdmin');
  if (!box) return;
  const { data, error } = await sb.from('account_closure_reasons')
    .select('code, label, draft_label, sort, status').order('sort').order('code');
  if (error){
    // לפני שהמיגרציה רצה אין מה לנהל, והחלק הזה פשוט לא מוצג
    box.innerHTML = isMissingTableError(error) ? '' : '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>';
    return;
  }
  closureReasons = data || [];
  closureReasonByCode = new Map(closureReasons.map(r => [r.code, r]));
  renderClosureReasonsAdmin();
}

function renderClosureReasonsAdmin(){
  const box = document.getElementById('closureReasonsAdmin');
  if (!box) return;
  // ממתינות לאישור קודם: זה מה שדורש פעולה
  const pending = r => r.status === 'draft' || !!r.draft_label;
  const rows = closureReasons.slice().sort((a, b) => (pending(b) - pending(a)) || (a.sort - b.sort));
  const btn = (act, label, primary) =>
    `<button type="button" class="ui-btn${primary ? '' : ' ui-btn--secondary'} ui-btn--sm" data-cr-act="${act}">${label}</button>`;
  box.innerHTML = '<h4 class="ui-h3">הסיבות בטופס המחיקה</h4>'
    + '<p class="ui-hint"><span>סיבה חדשה ונוסח חדש נשמרים כטיוטה, ויועצים רואים אותם רק אחרי "אישור".</span>'
    + '<span>הספירה לפי קוד קבוע, ולכן שינוי נוסח אינו מפצל סיבה לשתי שורות.</span></p>'
    + '<div class="cls-reasons">' + rows.map(r => {
      const p = pending(r);
      const draft = r.draft_label && r.label ? `<span class="ui-muted">נוסח מוצע: ${escapeHtml(r.draft_label)}</span>` : '';
      const acts = p
        ? btn('approve', 'אישור', true) + btn('discard', r.label ? 'ביטול הנוסח המוצע' : 'מחיקת הטיוטה')
        : (r.status === 'active' ? btn('edit', 'שינוי נוסח') + btn('retire', 'הוצאה מהטופס')
          : btn('approve', 'החזרה לטופס'));
      return `<div class="cls-reason" data-code="${escapeHtml(r.code)}">`
        + `<div class="cls-reason-main"><strong>${escapeHtml(r.label || r.draft_label)}</strong>`
        + `<span class="ui-tag${p ? ' ui-tag--warn' : ''}">${CLOSURE_REASON_STATUS[p ? 'draft' : r.status]}</span>`
        + `<code class="ui-muted">${escapeHtml(r.code)}</code>${draft}</div>`
        + `<div class="cls-reason-acts">${acts}</div></div>`;
    }).join('') + '</div>'
    + '<form class="cls-reason-add" id="closureReasonAdd">'
    + '<input type="text" id="closureReasonNew" maxlength="80" placeholder="סיבה חדשה, בנוסח שיועצים יראו" aria-label="סיבה חדשה">'
    + '<button type="submit" class="ui-btn ui-btn--secondary ui-btn--sm">הוספה כטיוטה</button></form>';
}

async function closureReasonRpc(fn, args){
  const { error } = await sb.rpc(fn, args);
  if (error){ showToast(heErr(error)); return; }
  await fetchClosureReasons();
  // רק אישור משנה נוסח שמוצג בספירה וברשימה
  if (fn === 'closure_reason_approve' && closureRows.length) renderClosuresAdmin();
}

function closureReasonAct(code, act){
  const r = closureReasons.find(x => x.code === code);
  if (!r) return;
  if (act === 'approve') return closureReasonRpc('closure_reason_approve', { p_code: code });
  if (act === 'discard') return closureReasonRpc('closure_reason_discard', { p_code: code });
  if (act === 'retire'){
    if (!confirm('להוציא את "' + r.label + '" מהטופס? בקשות שכבר סימנו אותה ימשיכו להיספר.')) return;
    return closureReasonRpc('closure_reason_retire', { p_code: code });
  }
  if (act === 'edit'){
    const next = (prompt('נוסח חדש (נשמר כטיוטה עד האישור):', r.label) || '').trim();
    if (next.length < 2 || next === r.label) return;
    return closureReasonRpc('closure_reason_propose', { p_label: next, p_code: code });
  }
}

(function wireClosuresAdmin(){
  const box = document.getElementById('accClosures');
  if (!box) return;
  box.addEventListener('input', e => {
    if (!e.target.closest('#closureTabs')) return;
    closureDays = Number(uiChipValues(document.getElementById('closureTabs'))[0]) || 90;
    renderClosuresAdmin();
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-cr-act]');
    if (b) closureReasonAct(b.closest('[data-code]').dataset.code, b.dataset.crAct);
  });
  box.addEventListener('submit', async e => {
    if (e.target.id !== 'closureReasonAdd') return;
    e.preventDefault();
    const input = document.getElementById('closureReasonNew');
    const label = input.value.trim();
    if (label.length < 2) return;
    await closureReasonRpc('closure_reason_propose', { p_label: label });
  });
})();
