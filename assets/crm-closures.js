/* ==========================================================================
   "למה מוחקים" - הפאנל של מנהלי הפלטפורמה (docs/account-closure.md)
   --------------------------------------------------------------------------
   קורא את account_closure_events (מיגרציה 20280408090000): שורה לכל בקשת
   מחיקה של יועץ/ת, חברה יזמית או בעל/ת מקצוע, בלי שם, טלפון או מייל. ה-RLS
   פותח את הטבלה למנהלי פלטפורמה בלבד, ולכן אין כאן בדיקת הרשאה משלנו.

   מה מוצג, לתקופה שנבחרה (30 / 90 / 365 יום):
     * כמה ביקשו למחוק, כמה ביטלו, ולפי סוג חשבון.
     * הסיבות - כל סיבה מהרשימה הסגורה נספרת בנפרד (אפשר לסמן כמה), כפי
       שנשמרה ב-closure_reason (closureReasonText ב-assets/crm.js):
       "סיבות: א; ב | פירוט: ...". טקסט חופשי בלי רשימה (חברות יזמיות, בעלי
       מקצוע, ובקשות מלפני 18.12.2026) נספר כ"טקסט חופשי בלבד".
     * מסלול ווותק, ומה היה בחשבון (נכסים, לידים, גבריאלה) - לפי snapshot.
     * הרשימה עצמה, מהחדש לישן.

   הקובץ נטען בעצלות (crmNeed('closures'), assets/crm-lazy.js).
   ========================================================================== */

let closureRows = [];
let closureDays = 90;
let closureOffices = {};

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

async function loadClosuresAdmin(){
  const list = document.getElementById('closureList');
  if (!list) return;
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const { data, error } = await sb.from('account_closure_events')
    .select('id, account_kind, requested_at, effective_at, cancelled_at, reason, tier, tenure_days, snapshot')
    .gte('requested_at', since)
    .order('requested_at', { ascending: false })
    .limit(1000);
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
    const p = closureParseReason(r.reason);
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
      const p = closureParseReason(r.reason);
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
        + (office ? `<span class="ui-muted">${escapeHtml(office)}</span>` : '')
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

(function wireClosuresAdmin(){
  const box = document.getElementById('accClosures');
  if (!box) return;
  box.addEventListener('input', e => {
    if (!e.target.closest('#closureTabs')) return;
    closureDays = Number(uiChipValues(document.getElementById('closureTabs'))[0]) || 90;
    renderClosuresAdmin();
  });
})();
