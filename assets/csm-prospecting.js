/* ============================================================================
   csm-prospecting.js - גיוס באזור ההטמעה: תור החיוג, מאגר הטלפונים הגולמי ודוח המשפך
   ----------------------------------------------------------------------------
   נטען אחרי crm-csm.js (ב-csm.html, ובפיקוח ב-CRM דרך crm-lazy.js) ונשען על הגלובלים שלו:
   sb, csmTab, csmRender, csmCtx, csmStartC2c, csmLocalPhone, csmFmtDateTime, showToast, heErr,
   escapeHtml. שלוש לשוניות: queue (תור חיוג - צוות בלבד), raw (מאגר טלפונים), funnel (דוח משפך).

   הכתיבה רק בפונקציות המסד (csm_raw_save / csm_raw_import / csm_raw_outcome / csm_raw_promote /
   csm_suppress), שבודקות "לא לפנות", סוכנים קיימים וכפילויות. הדפדפן רק קורא (RLS).
   docs/csm-adoption.md, "מאגר טלפונים ותור חיוג"; הסקיל csm-prospecting.
   ========================================================================== */

const CSM_RAW_STATUS = {
  new: 'חדש', no_answer: 'אין מענה', callback: 'לחזור', not_relevant: 'לא רלוונטי',
  wrong_number: 'מספר שגוי', do_not_contact: 'לא לפנות', promoted: 'הועבר לצנרת',
};
// תוצאת שיחה ← הצעד הבא נקבע במסד (csm_raw_outcome)
const CSM_RAW_OUTCOMES = [
  ['no_answer', 'אין מענה'], ['busy', 'תפוס'], ['callback', 'לחזור במועד…'], ['interested', 'מעוניין/ת ← לצנרת'],
  ['not_relevant', 'לא רלוונטי'], ['wrong_number', 'מספר שגוי'], ['do_not_contact', 'לא לפנות שוב'],
];
const CSM_RAW_ERR = {
  invalid: 'מספר הטלפון אינו תקין. אפשר נייד, קו קבוע או 07x ישראלי.',
  suppressed: 'המספר ברשימת "לא לפנות".', agent: 'המספר שייך ליועץ/ת נדל״ן שכבר במערכת.',
  staff: 'המספר שייך לצוות ההטמעה.', prospect: 'המספר כבר ברשימת המתעניינים.', raw: 'המספר כבר במאגר.',
  promoted: 'המספר כבר עבר לצנרת - ממשיכים איתו במתעניינים.', invalid_outcome: 'תוצאה לא מוכרת.',
  invalid_email: 'כתובת המייל אינה תקינה.', invalid_time: 'צריך מועד עתידי.', not_found: 'השורה לא נמצאה.',
  source_required: 'צריך לכתוב מאיפה הגיעו המספרים (מקור).', empty: 'לא נמצאו שורות.', too_many: 'עד 5,000 שורות בכל העלאה.',
};
const CSM_RAW_KIND = {
  ok: 'ייכנסו', in_file: 'כפולים בקובץ', invalid: 'מספר לא תקין', suppressed: 'ברשימת "לא לפנות"',
  agent: 'כבר יועצים במערכת', staff: 'צוות ההטמעה', prospect: 'כבר מתעניינים', raw: 'כבר במאגר',
};
const CSM_RAW_PAGE = 100;

let csmQueue = null;                 // השורות בתור (null = לא נטען)
let csmQueueOpen = null;             // השורה שתפריט התוצאה שלה פתוח
let csmRaw = [], csmRawMore = false, csmRawQ = '', csmRawStatus = 'open', csmRawSearchT = null;
let csmRawCity = '', csmRawSort = 'new', csmRawCities = [];
let csmRawKind = '', csmRawKinds = [];   // "סוג" מהקובץ (משרד / סוכן / בעלים) - יושב ב-extra, והסינון ב-@>
const CSM_RAW_KIND_KEY = 'סוג';
let csmRawSeq = 0;                   // תשובה של בקשה ישנה (חיפוש, עיר, מיון) לא דורסת את החדשה
let csmRawExtraSearch = true;        // כבה אם העמודה extra_text עוד לא קיימת (האתר עולה לפני המיגרציה)
const CSM_RAW_SORTS = [['new', 'חדשים קודם'], ['name', 'לפי שם'], ['city', 'לפי עיר'], ['office', 'לפי משרד']];
let csmRawEdit = null;               // null / 'new' / id
let csmRawImport = null;             // { rows, headers, map, file, source, report }
let csmFunnelDays = 30;

/* ---------- עזר ---------- */
function csmRawWho(r){ return r.name || csmLocalPhone(r.phone_e164); }
function csmRawErr(code){ return CSM_RAW_ERR[code] || 'לא נשמר: ' + heErr({ code, message: code }); }
async function csmRawRpc(fn, args){
  const { data, error } = await sb.rpc(fn, args);
  if (error) return { error: heErr(error) };
  if (data && data.error) return { error: csmRawErr(data.error), code: data.error };
  return data || {};
}

/* ---------- תור החיוג ----------
   חדשים, ומי שמועד הפעולה שלו הגיע (לחזור / אין מענה). "לחזור" קודם, לפי המועד. */
async function csmLoadQueue(){
  const now = new Date().toISOString();
  const { data, error } = await sb.from('csm_raw_contacts').select('*')
    .or(`status.eq.new,and(status.in.(no_answer,callback),next_action_at.lte.${now})`)
    .order('next_action_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true }).limit(60);
  if (csmTab !== 'queue') return;
  const host = document.getElementById('csmBody');
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  const rank = r => r.status === 'callback' ? 0 : r.status === 'no_answer' ? 1 : 2;
  csmQueue = (data || []).sort((a, b) => rank(a) - rank(b));
  host.innerHTML = csmQueueHtml();
}

function csmQueueHtml(){
  const rows = csmQueue || [];
  // ההסבר כבר בכותרת המסך (data-sub); כאן רק כמה ממתינים
  const head = rows.length ? `<p class="csm-hint">${rows.length} ממתינים לשיחה${rows.length === 60 ? ' (60 הראשונים)' : ''}</p>` : '';
  if (!rows.length) return head + '<div class="empty-state">אין למי להתקשר עכשיו. מספרים חדשים נכנסים מ"מאגר טלפונים".</div>';
  return head + rows.map(csmQueueCardHtml).join('');
}

/* "לחזור" שהמועד שלו עבר לפני יותר מחצי שעה - באיחור (אדום); התור כבר ממוין לפי המועד, כך שהם ראשונים */
function csmRawOverdue(r){
  return r.status === 'callback' && r.next_action_at && Date.parse(r.next_action_at) < Date.now() - 30 * 60000;
}
function csmRawEmail(r){ return r.email ? `<span dir="ltr">${escapeHtml(r.email)}</span>` : ''; }
function csmRawAttempts(n){ return n === 1 ? 'ניסיון אחד' : `${n} ניסיונות`; }
const CSM_EDIT_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

/* הפרטים הנוספים מהקובץ (extra: [{k, v}] לפי סדר העמודות). ארבעה גלויים, השאר ב"עוד פרטים" */
function csmRawExtraHtml(r){
  const ex = Array.isArray(r.extra) ? r.extra.filter(x => x && x.k && x.v) : [];
  if (!ex.length) return '';
  const item = x => {
    const v = String(x.v), url = /^https?:\/\/\S+$/i.test(v);
    return `<div><dt>${escapeHtml(x.k)}</dt><dd dir="auto">${url
      ? `<a href="${escapeHtml(v)}" target="_blank" rel="noopener noreferrer">${escapeHtml(v.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 40))}</a>`
      : escapeHtml(v)}</dd></div>`;
  };
  return `<dl class="csm-raw-extra">${ex.slice(0, 4).map(item).join('')}</dl>` +
    (ex.length > 4 ? `<details class="csm-more"><summary>עוד ${ex.length - 4} פרטים</summary><dl class="csm-raw-extra">${ex.slice(4).map(item).join('')}</dl></details>` : '');
}

function csmQueueCardHtml(r){
  const who = escapeHtml(csmRawWho(r));
  const late = csmRawOverdue(r);
  const meta = [escapeHtml(r.office || ''), escapeHtml(r.city || ''), csmRawEmail(r),
    r.name ? `<span dir="ltr">${escapeHtml(csmLocalPhone(r.phone_e164))}</span>` : '', escapeHtml(r.source || '')]
    .filter(Boolean).join(' · ');
  const due = r.status === 'callback'
    ? `<span class="csm-tag ${late ? 'miss' : 'rec'}">${late ? 'באיחור' : 'לחזור'} · ${escapeHtml(csmFmtDateTime(r.next_action_at))}</span>`
    : r.status === 'no_answer' ? `<span class="csm-tag">אין מענה · ניסיון ${r.attempts + 1} מתוך 3</span>` : '<span class="csm-tag seen">חדש</span>';
  return `<article class="csm-card csm-q-card${late ? ' is-late' : ''}" data-raw="${escapeHtml(r.id)}">
    <div class="csm-card-head">
      <span class="csm-av" aria-hidden="true">${r.name ? escapeHtml(csmInitials(r.name)) : CSM_PHONE_SVG}</span>
      <div class="csm-card-id"><strong${r.name ? '' : ' dir="ltr"'}>${who}</strong>
        <div class="csm-card-meta">${meta}</div></div>
      ${due}
    </div>
    ${r.notes ? `<p class="csm-fb-desc">${escapeHtml(r.notes).replace(/\n/g, '<br>')}</p>` : ''}
    ${csmRawExtraHtml(r)}
    <div class="csm-card-actions csm-raw-acts">
      ${csmRawCallMenu(r)}
      <button type="button" class="btn btn-ghost" data-csm-raw-outcome-open="${escapeHtml(r.id)}" aria-expanded="${csmQueueOpen === r.id}">תוצאת שיחה</button>
    </div>
    ${csmQueueOpen === r.id ? csmRawOutcomeHtml(r) : ''}
  </article>`;
}

/* התקשרות: מהנייד, או מוקלט דרך המספר של ההטמעה (twilio-voice, raw_id - נשאר במאגר) */
function csmRawCallMenu(r){
  const who = escapeHtml(csmRawWho(r));
  if (r.status === 'do_not_contact') return '<span class="csm-tag rec">לא לפנות</span>';
  const rec = csmCtx().isStaff
    ? `<button type="button" class="csm-menu-item" data-csm-c2c-raw="${escapeHtml(r.id)}" data-name="${who}"><b>מוקלט, דרך המספר של ההטמעה</b><small>מצלצל אלייך ואז מחבר. ההקלטה, התמלול והניתוח יגיעו ליומן השיחות</small></button>` : '';
  const tel = `<a class="csm-menu-item" href="tel:+${escapeHtml(r.phone_e164)}"><b>מהנייד שלי</b><small>חיוג רגיל, בלי הקלטה</small></a>`;
  return `<details class="csm-call-menu"><summary class="btn btn-call" aria-label="התקשרות ל${who}">${CSM_PHONE_SVG} התקשרות ▾</summary>
    <div class="csm-menu-panel">${tel}${rec}</div></details>`;
}

function csmRawOutcomeHtml(r){
  const tomorrow = new Date(Date.now() + 86400000);
  const d = tomorrow.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  return `<div class="csm-q-outcome" role="group" aria-label="תוצאת השיחה עם ${escapeHtml(csmRawWho(r))}">
    <div class="field"><label for="csmQNote">הערה (לא חובה)</label><input type="text" id="csmQNote" maxlength="300" placeholder="למשל: מנהל המשרד, ביקש פרטים במייל"></div>
    <div class="csm-q-when" id="csmQWhen" hidden>
      <label>תאריך <input type="date" id="csmQDate" value="${d}"></label>
      <label>שעה <input type="time" id="csmQTime" value="10:00"></label>
      <button type="button" class="btn btn-gold" data-csm-raw-outcome="callback" data-id="${escapeHtml(r.id)}">שמירה</button>
    </div>
    <div class="csm-q-btns">${CSM_RAW_OUTCOMES.map(([k, l]) => k === 'callback'
      ? `<button type="button" class="btn btn-ghost" data-csm-raw-callback>${l}</button>`
      : `<button type="button" class="btn ${k === 'interested' ? 'btn-gold' : k === 'do_not_contact' ? 'btn-ghost csm-danger' : 'btn-ghost'}" data-csm-raw-outcome="${k}" data-id="${escapeHtml(r.id)}">${l}</button>`).join('')}</div>
  </div>`;
}

async function csmRawSetOutcome(btn){
  const outcome = btn.dataset.csmRawOutcome, id = btn.dataset.id;
  let at = null;
  if (outcome === 'callback'){
    const dt = (document.getElementById('csmQDate') || {}).value, tm = (document.getElementById('csmQTime') || {}).value || '10:00';
    if (!dt){ showToast('צריך תאריך'); return; }
    at = csmIlIso(dt, tm);
  }
  if (outcome === 'do_not_contact' && !confirm('המספר ייכנס לרשימת "לא לפנות" ולא ייכנס שוב גם בהעלאה חוזרת. להמשיך?')) return;
  btn.disabled = true;
  const note = (document.getElementById('csmQNote') || {}).value || null;
  const r = await csmRawRpc('csm_raw_outcome', { p_id: id, p_outcome: outcome, p_at: at, p_note: note });
  if (r.error){ btn.disabled = false; showToast(r.error); return; }
  csmQueueOpen = null;
  showToast(outcome === 'interested' ? 'עבר/ה לצנרת (מתעניינים).' : outcome === 'callback' ? 'נשמר. יופיע בתור במועד.' : 'נשמר.');
  if (outcome === 'interested') csmProspLoaded = false;
  if (csmTab === 'queue') csmLoadQueue(); else { csmLoadRaw(); csmLoadRawCities(); }
}

/* תאריך ושעה בשעון ישראל ← ISO (גם בחורף וגם בקיץ) */
function csmIlIso(date, time){
  const guess = new Date(`${date}T${time}:00Z`);
  const il = new Date(guess.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() - (il - utc)).toISOString();
}

/* ---------- מאגר הטלפונים ---------- */
async function csmLoadRaw(more){
  const from = more ? csmRaw.length : 0;
  let q = sb.from('csm_raw_contacts').select('*');
  // מיון לפי שדה: ריקים בסוף, ואחריו תמיד created_at ו-id כדי שהדפדוף ("עוד") יהיה יציב
  if (csmRawSort !== 'new') q = q.order(csmRawSort, { ascending: true, nullsFirst: false });
  q = q.order('created_at', { ascending: false }).order('id').range(from, from + CSM_RAW_PAGE - 1);
  if (csmRawCity) q = q.eq('city', csmRawCity);
  // מחרוזת JSON ולא מערך: supabase-js הופך מערך ל-{...} של Postgres, וכאן צריך jsonb
  if (csmRawKind) q = q.contains('extra', JSON.stringify([{ k: CSM_RAW_KIND_KEY, v: csmRawKind }]));
  if (csmRawStatus === 'open') q = q.in('status', ['new', 'no_answer', 'callback']);
  else if (csmRawStatus !== 'all') q = q.eq('status', csmRawStatus);
  const s = csmRawQ.trim().replace(/[,()*%]/g, ' ').trim();
  if (s){
    const digits = s.replace(/\D/g, '');
    const parts = [`name.ilike.*${s}*`, `office.ilike.*${s}*`, `city.ilike.*${s}*`, `source.ilike.*${s}*`, `notes.ilike.*${s}*`, `email.ilike.*${s}*`];
    if (csmRawExtraSearch) parts.push(`extra_text.ilike.*${s}*`);
    if (digits.length >= 3) parts.push(`phone_e164.like.*${digits.replace(/^0/, '')}*`);
    q = q.or(parts.join(','));
  }
  const seq = ++csmRawSeq;
  const { data, error } = await q;
  if (csmTab !== 'raw' || seq !== csmRawSeq) return;
  if (error && s && csmRawExtraSearch && error.code === '42703'){ csmRawExtraSearch = false; return csmLoadRaw(more); }
  const host = document.getElementById('csmRawList');
  if (error){ if (host) host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  csmRaw = more ? csmRaw.concat(data || []) : (data || []);
  csmRawMore = (data || []).length === CSM_RAW_PAGE;
  if (host) host.innerHTML = csmRawListHtml(); else document.getElementById('csmBody').innerHTML = csmRawHtml();
}

/* הלשונית: כלים (חיפוש, סינון, הוספה, העלאה) נבנים פעם אחת, והרשימה מתחלפת - כמו יומן השיחות */
function csmRenderRaw(){
  document.getElementById('csmBody').innerHTML = csmRawHtml();
  csmLoadRaw();
  csmLoadImports();
  csmLoadRawCities();
}

/* הערים והסוגים שבמאגר, לתפריטי הסינון (csm_raw_cities, csm_raw_kinds). נכשל - התפריט נשאר "הכל" */
async function csmLoadRawCities(){
  const [c, k] = await Promise.all([sb.rpc('csm_raw_cities'), sb.rpc('csm_raw_kinds')]);
  if (!c.error && Array.isArray(c.data)) csmRawCities = c.data.map(r => ({ v: r.city, n: r.n }));
  if (!k.error && Array.isArray(k.data)) csmRawKinds = k.data.map(r => ({ v: r.kind, n: r.n }));
  const cs = document.getElementById('csmRawCity'), ks = document.getElementById('csmRawKind');
  if (cs) cs.innerHTML = csmRawFacetOptions('כל הערים', csmRawCities, csmRawCity);
  if (ks){ ks.innerHTML = csmRawFacetOptions('כל הסוגים', csmRawKinds, csmRawKind); ks.hidden = !csmRawKinds.length && !csmRawKind; }
}
function csmRawFacetOptions(all, list, cur){
  // ערך שנבחר ואינו ברשימה (עוד לא נטענה, או שהמספר האחרון בו נמחק) נשאר בתפריט, שלא ייראה "הכל" על רשימה מסוננת
  const rows = cur && !list.some(x => x.v === cur) ? [{ v: cur }].concat(list) : list;
  return `<option value="">${all}</option>` + rows.map(x =>
    `<option value="${escapeHtml(x.v)}"${x.v === cur ? ' selected' : ''}>${escapeHtml(x.v)}${x.n ? ` (${x.n})` : ''}</option>`).join('');
}

function csmRawHtml(){
  const chips = [['open', 'פתוחים'], ['promoted', 'הועברו לצנרת'], ['not_relevant', 'לא רלוונטי'], ['wrong_number', 'מספר שגוי'],
    ['do_not_contact', 'לא לפנות'], ['all', 'הכל']].map(([k, l]) =>
    `<button type="button" role="tab" data-csm-raw-filter="${k}" aria-selected="${csmRawStatus === k}">${l}</button>`).join('');
  return `${csmHasPageHead() ? '' : `<div class="csm-card-actions">${csmPageActionHtml('raw')}</div>`}
    <div id="csmRawForm">${csmRawEdit ? csmRawFormHtml(csmRawEdit === 'new' ? null : csmRaw.find(x => x.id === csmRawEdit)) : ''}</div>
    <div id="csmRawImport">${csmRawImport ? csmRawImportHtml() : ''}</div>
    <div class="csm-call-tools">
      <input type="search" class="csm-search" id="csmRawSearch" value="${escapeHtml(csmRawQ)}" placeholder="חיפוש: שם, טלפון, משרד, עיר, מקור או כל פרט מהקובץ" aria-label="חיפוש במאגר">
      <select id="csmRawCity" aria-label="סינון לפי עיר">${csmRawFacetOptions('כל הערים', csmRawCities, csmRawCity)}</select>
      <select id="csmRawKind" aria-label="סינון לפי סוג"${csmRawKinds.length || csmRawKind ? '' : ' hidden'}>${csmRawFacetOptions('כל הסוגים', csmRawKinds, csmRawKind)}</select>
      <select id="csmRawSort" aria-label="מיון">${CSM_RAW_SORTS.map(([k, l]) => `<option value="${k}"${csmRawSort === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="csm-stage-chips" role="tablist" aria-label="סינון לפי סטטוס">${chips}</div>
    <div id="csmRawList"><div class="empty-state">טוען…</div></div>
    <details class="csm-more" id="csmRawImports"><summary>העלאות אחרונות</summary><div id="csmRawImportsList"><p class="csm-hint">טוען…</p></div></details>
    <details class="csm-more"><summary>רשימת "לא לפנות"</summary>
      <p class="csm-hint">מספר שנכנס לכאן לא ייכנס למאגר שוב (גם בהעלאה חוזרת), לא יעבור לצנרת ולא יחויג.</p>
      <div class="csm-fb-row"><input type="tel" id="csmSuppPhone" placeholder="מספר טלפון" aria-label="מספר להוספה לרשימת לא לפנות" dir="ltr">
        <input type="text" id="csmSuppReason" placeholder="סיבה (לא חובה)" maxlength="300" aria-label="סיבה">
        <button type="button" class="btn btn-ghost" data-csm-supp-add>הוספה</button></div>
    </details>`;
}

function csmRawListHtml(){
  if (!csmRaw.length) return `<div class="empty-state">${csmRawQ || csmRawCity || csmRawKind ? 'לא נמצאו מספרים בחיפוש הזה.' : 'המאגר ריק. "+ מספר" מוסיף אחד, ו"העלאת קובץ" - רשימה שלמה.'}</div>`;
  return csmRaw.map(csmRawRowHtml).join('') +
    (csmRawMore ? '<button type="button" class="btn btn-ghost" data-csm-raw-more>עוד</button>' : '');
}

function csmRawRowHtml(r){
  const who = escapeHtml(csmRawWho(r));
  const meta = [r.office, r.city].filter(Boolean).map(escapeHtml).join(' · ');
  const st = CSM_RAW_STATUS[r.status] || r.status;
  const cls = r.status === 'promoted' ? 'seen' : r.status === 'do_not_contact' || r.status === 'wrong_number' ? 'rec' : '';
  const open = csmQueueOpen === r.id;
  const late = csmRawOverdue(r);
  // התגית - הסטטוס בלבד; המועד והניסיונות בשורת הפרטים. "העברה לצנרת" בתוך "תוצאה / סטטוס" (מעוניין/ת)
  const when = [r.status === 'callback' && r.next_action_at ? `${late ? 'באיחור' : 'לחזור'} ${csmFmtDateTime(r.next_action_at)}` : '',
    r.attempts ? csmRawAttempts(r.attempts) : ''].filter(Boolean).map(escapeHtml).join(' · ');
  return `<article class="csm-card csm-raw-row${late ? ' is-late' : ''}" data-raw="${escapeHtml(r.id)}">
    <div class="csm-card-head">
      <div class="csm-card-id"><strong${r.name ? '' : ' dir="ltr"'}>${who}</strong>
        <div class="csm-card-meta">${[meta, csmRawEmail(r), r.name ? `<span dir="ltr">${escapeHtml(csmLocalPhone(r.phone_e164))}</span>` : '', escapeHtml(r.source)].filter(Boolean).join(' · ')}</div>
        ${when ? `<div class="csm-card-meta">${when}</div>` : ''}</div>
      <span class="csm-tag ${late ? 'miss' : cls}">${escapeHtml(st)}</span>
      <button type="button" class="csm-icon-btn" data-csm-raw-edit="${escapeHtml(r.id)}" aria-label="עריכת ${who}" title="עריכה">${CSM_EDIT_SVG}</button>
    </div>
    ${r.notes ? `<p class="csm-fb-desc">${escapeHtml(r.notes).replace(/\n/g, '<br>')}</p>` : ''}
    ${csmRawExtraHtml(r)}
    <div class="csm-card-actions csm-raw-acts">
      ${r.status === 'promoted' ? '<button type="button" class="btn btn-ghost" data-csm-tab="prospects">למתעניינים</button>' : csmRawCallMenu(r)}
      ${r.status !== 'promoted' && r.status !== 'do_not_contact' ? `<button type="button" class="btn btn-ghost" data-csm-raw-outcome-open="${escapeHtml(r.id)}" aria-expanded="${open}">תוצאה / סטטוס</button>` : ''}
    </div>
    ${open ? csmRawOutcomeHtml(r) : ''}
  </article>`;
}

function csmRawFormHtml(r){
  const v = k => escapeHtml(r ? r[k] || '' : '');
  return `<section class="csm-card" data-id="${r ? escapeHtml(r.id) : ''}" id="csmRawFormCard">
    <h3>${r ? 'עריכה' : 'מספר חדש במאגר'}</h3>
    <div class="csm-fb-row">
      <div class="field"><label for="csmRPhone">טלפון</label><input type="tel" id="csmRPhone" dir="ltr" value="${r ? escapeHtml(csmLocalPhone(r.phone_e164)) : ''}" ${r ? 'disabled' : 'required'}></div>
      <div class="field"><label for="csmRName">שם</label><input type="text" id="csmRName" maxlength="120" value="${v('name')}"></div>
    </div>
    <div class="csm-fb-row">
      <div class="field"><label for="csmROffice">משרד</label><input type="text" id="csmROffice" maxlength="160" value="${v('office')}"></div>
      <div class="field"><label for="csmRCity">עיר</label><input type="text" id="csmRCity" maxlength="80" value="${v('city')}"></div>
    </div>
    <div class="csm-fb-row">
      <div class="field"><label for="csmREmail">מייל</label><input type="email" id="csmREmail" dir="ltr" maxlength="200" value="${v('email')}"></div>
      ${r ? '' : '<div class="field"><label for="csmRSource">מאיפה הגיע המספר (חובה)</label><input type="text" id="csmRSource" maxlength="200" required placeholder="למשל: כנס יזמים, המלצה של דנה"></div>'}
    </div>
    <div class="field"><label for="csmRNotes">הערות</label><textarea id="csmRNotes" rows="2" maxlength="2000">${v('notes')}</textarea></div>
    ${r ? csmRawExtraHtml(r) : ''}
    <div class="csm-card-actions"><button type="button" class="btn btn-gold" data-csm-raw-save>שמירה</button>
      <button type="button" class="btn btn-ghost" data-csm-raw-cancel>ביטול</button></div>
  </section>`;
}

async function csmRawSave(btn){
  const card = document.getElementById('csmRawFormCard');
  const v = id => ((document.getElementById(id) || {}).value || '').trim();
  if (!card.dataset.id && !v('csmRSource')){ showToast(CSM_RAW_ERR.source_required); return; }
  // '' מוחק את ההערה במסד. נשלח רק כשהמשתמשת שינתה את השדה: אחרת הערה שנוספה בינתיים (עמיתה, גבריאלה) הייתה נמחקת
  const notes = document.getElementById('csmRNotes');
  const notesArg = notes && notes.value !== notes.defaultValue ? v('csmRNotes') : null;
  btn.disabled = true;
  const r = await csmRawRpc('csm_raw_save', {
    p_id: card.dataset.id || null, p_phone: v('csmRPhone'), p_name: v('csmRName'), p_office: v('csmROffice'),
    p_city: v('csmRCity'), p_email: v('csmREmail'), p_notes: notesArg, p_source: v('csmRSource') || null });
  // (עריכה: p_source לא נשלח לשורה קיימת - המקור לא משתנה)
  btn.disabled = false;
  if (r.error){ showToast(r.error); return; }
  csmRawEdit = null;
  showToast('נשמר במאגר.');
  csmRenderRaw();
}

/* ---------- העלאה: קובץ (xlsx / csv) או הדבקה ---------- */
const CSM_RAW_FIELDS = [['phone', 'טלפון'], ['name', 'שם'], ['office', 'משרד'], ['city', 'עיר'], ['email', 'מייל'], ['notes', 'הערות']];
const CSM_RAW_GUESS = {
  phone: /טלפון|נייד|פלאפון|phone|mobile|tel/i, name: /שם|name|איש קשר|contact/i, office: /משרד|חברה|office|company|agency|סוכנות/i,
  city: /עיר|ישוב|יישוב|city|town/i, email: /מייל|דוא|email|e-mail/i, notes: /הער|notes?|comment/i,
};
// "אזור" הוא העיר רק כשאין עמודת עיר, ורק ככותרת שלמה (לא "אזור חיוג"). מקביל ל-CITY_FALLBACK ב-csm-raw-file.ts
const CSM_RAW_CITY_FALLBACK = /^(אזור|איזור)$/;
let csmXlsxP = null;
function csmLoadXlsx(){
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return csmXlsxP || (csmXlsxP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = () => window.XLSX ? res(window.XLSX) : rej(new Error('xlsx'));
    s.onerror = () => { csmXlsxP = null; s.remove(); rej(new Error('טעינת רכיב קריאת הקבצים נכשלה. אפשר לנסות שוב, או להדביק את הרשימה.')); };
    document.head.appendChild(s);
  }));
}

function csmRawImportHtml(){
  const im = csmRawImport;
  if (!im.rows){
    return `<section class="csm-card"><h3>העלאת רשימה</h3>
      <p class="csm-hint">קובץ Excel או CSV (שורה ראשונה - כותרות), או הדבקה של רשימה: מספר בכל שורה, ואפשר שם ומשרד אחריו בפסיקים. לפני השמירה תראי מה ייכנס ומה יידחה.</p>
      <div class="field"><label for="csmRawFile">קובץ</label><input type="file" id="csmRawFile" accept=".xlsx,.xls,.csv,text/csv"></div>
      <div class="field"><label for="csmRawPaste">או הדבקה</label><textarea id="csmRawPaste" rows="4" dir="auto" placeholder="050-1234567, משה כהן, רימקס עפולה"></textarea></div>
      <div class="csm-card-actions"><button type="button" class="btn btn-gold" data-csm-raw-paste>המשך</button>
        <button type="button" class="btn btn-ghost" data-csm-raw-import-cancel>ביטול</button></div></section>`;
  }
  const opts = ['<option value="">-</option>'].concat(im.headers.map((_, i) => `<option value="${i}">${escapeHtml(csmRawColName(i))}</option>`)).join('');
  const maps = CSM_RAW_FIELDS.map(([k, l]) => `<div class="field"><label for="csmMap_${k}">${l}</label>
    <select id="csmMap_${k}" data-csm-raw-map="${k}">${opts.replace(`value="${im.map[k]}"`, `value="${im.map[k]}" selected`)}</select></div>`).join('');
  const rep = im.report;
  // אותן עמודות שנשמרו ב-extra של השורות (csmRawRows) - כלל אחד, לא שניים
  const rest = [...new Set(im.rows.flatMap(o => (o.extra || []).map(x => x.k)))];
  const restHtml = rest.length ? `<p class="csm-hint">עמודות נוספות שיישמרו ויוצגו בכרטיס: ${rest.map(escapeHtml).join(', ')}. אם אחת מהן היא עיר, משרד או מייל - אפשר לבחור אותה למעלה.</p>` : '';
  const fill = rep ? Number(rep.fill) || 0 : 0;
  const counts = rep ? Object.entries(rep.counts).filter(([, n]) => n).map(([k, n]) =>
    `<li><b>${n}</b> ${escapeHtml(CSM_RAW_KIND[k] || k)}</li>`).join('') : '';
  const issues = rep && rep.issues.length ? `<details class="csm-more"><summary>מה לא ייכנס כמספר חדש (${rep.issues.length}${rep.issues.length === 60 ? '+' : ''})</summary>
    <ul class="csm-rv-list">${rep.issues.map(x => `<li>שורה ${x.line}: <span dir="ltr">${escapeHtml(x.phone)}</span> ${escapeHtml(x.name)} - ${escapeHtml(CSM_RAW_KIND[x.kind] || x.kind)}</li>`).join('')}</ul></details>` : '';
  return `<section class="csm-card"><h3>העלאה: ${escapeHtml(im.file || 'הדבקה')} · ${im.rows.length} שורות</h3>
    <div class="field"><label for="csmRawSource">מאיפה הגיעו המספרים (חובה)</label>
      <input type="text" id="csmRawSource" maxlength="200" value="${escapeHtml(im.source || '')}" placeholder="למשל: רשימת משתתפי כנס, המלצות מדנה"></div>
    ${im.headers.length > 1 ? `<div class="csm-raw-map">${maps}</div>` : ''}
    ${restHtml}
    ${rep ? `<h4>מה ייכנס</h4><ul class="csm-raw-counts">${counts}</ul>
      ${fill ? `<p class="csm-hint"><b>${fill}</b> מהמספרים שכבר במאגר יקבלו מהקובץ פרטים שחסרים להם. מה שכבר כתוב בכרטיס לא משתנה.</p>` : ''}${issues}` : ''}
    <div class="csm-card-actions">
      ${rep && (rep.counts.ok || fill) ? `<button type="button" class="btn btn-gold" data-csm-raw-commit>${rep.counts.ok ? `הכנסה למאגר (${rep.counts.ok})` : `השלמת פרטים (${fill})`}</button>` : ''}
      <button type="button" class="btn ${rep ? 'btn-ghost' : 'btn-gold'}" data-csm-raw-check>${rep ? 'בדיקה מחדש' : 'בדיקה'}</button>
      <button type="button" class="btn btn-ghost" data-csm-raw-import-cancel>ביטול</button></div></section>`;
}

// אותו זיהוי של rowsFromGrid (supabase/functions/whatsapp-webhook/csm-raw-file.ts): שורה ראשונה עם טלפון היא נתונים
const csmLooksLikePhone = v => /^[+\d][\d\s\-().]{7,}$/.test(String(v || '').trim()) && String(v).replace(/\D/g, '').length >= 9;
function csmRawGuessMap(headers, body){
  const map = {}, used = new Set();
  CSM_RAW_FIELDS.forEach(([k]) => {
    const i = headers.findIndex((h, idx) => !used.has(idx) && CSM_RAW_GUESS[k].test(String(h || '')));
    map[k] = i >= 0 ? String(i) : '';
    if (i >= 0) used.add(i);
  });
  if (map.city === ''){
    const i = headers.findIndex((h, idx) => !used.has(idx) && CSM_RAW_CITY_FALLBACK.test(String(h || '').trim()));
    if (i >= 0){ map.city = String(i); used.add(i); }
  }
  if (map.phone === ''){
    const w = Math.max(...body.map(r => r.length), 1);
    for (let i = 0; i < w; i++) if (body.filter(r => csmLooksLikePhone(r[i])).length >= Math.ceil(body.length / 2)){ map.phone = String(i); break; }
    if (map.phone === '') map.phone = '0';
    // בלי כותרות: העמודה שאחרי הטלפון היא השם (כמו rowsFromGrid)
    const p = Number(map.phone);
    if (map.name === '' && w > 1) map.name = String(p + 1 < w ? p + 1 : p - 1);
  }
  return map;
}

/* CSV מ-Excel בעברית נשמר לרוב ב-windows-1255, ובלי BOM: מפענחים בעצמנו (UTF-8 קודם), כמו האשף ב-crm.js */
function csmDecodeCsv(buf){
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (_){ text = new TextDecoder('windows-1255').decode(buf); }
  return text.replace(/^\uFEFF/, '');
}

async function csmRawReadFile(file){
  if (file.size > 5 * 1024 * 1024){ showToast('הקובץ גדול מ-5MB.'); return; }
  try {
    const XLSX = await csmLoadXlsx();
    const buf = await file.arrayBuffer();
    const wb = /\.csv$/i.test(file.name) || /csv/.test(file.type)
      ? XLSX.read(csmDecodeCsv(buf), { type: 'string' }) : XLSX.read(buf, { type: 'array' });
    const grid = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' })
      .map(r => r.map(c => String(c).trim())).filter(r => r.some(Boolean));
    if (!grid.length){ showToast('לא נמצאו שורות בקובץ.'); return; }
    // שורה ראשונה עם טלפון = אין כותרות; אז העמודות ממוספרות, ושום מספר לא נשמט
    const hasHead = !grid[0].some(csmLooksLikePhone);
    const body = hasHead ? grid.slice(1) : grid;
    // כותרות לכל רוחב הקובץ (שורה רחבה מהראשונה מקבלת "עמודה N"), כדי שכל עמודה תהיה ניתנת לבחירה
    const width = Math.max(...grid.map(r => r.length));
    const headers = Array.from({ length: width }, (_, i) => (hasHead && grid[0][i]) || 'עמודה ' + (i + 1));
    csmRawImport = { file: file.name, source: file.name.replace(/\.[^.]+$/, ''), headers, grid: body, map: csmRawGuessMap(hasHead ? headers : [], body), channel: 'upload' };
    csmRawImport.rows = csmRawRows();
    document.getElementById('csmRawImport').innerHTML = csmRawImportHtml();
  } catch (err){ showToast(/[\u0590-\u05FF]/.test(String(err && err.message)) ? err.message : 'לא ניתן לקרוא את הקובץ. אפשר לשמור אותו מחדש כ-xlsx או csv, או להדביק את הרשימה.'); }
}

function csmRawReadPaste(text){
  const grid = String(text || '').split(/\r?\n/).map(l => l.split(/[,\t;]/).map(s => s.trim())).filter(r => r[0]);
  if (!grid.length){ showToast('אין מה להעלות.'); return; }
  csmRawImport = { file: '', source: '', headers: Array.from({ length: Math.max(...grid.map(r => r.length), 1) }, (_, i) => ['טלפון', 'שם', 'משרד', 'עיר'][i] || 'עמודה ' + (i + 1)),
    grid, map: { phone: '0', name: '1', office: '2', city: '3', email: '', notes: '' }, channel: 'paste' };
  csmRawImport.rows = csmRawRows();
  document.getElementById('csmRawImport').innerHTML = csmRawImportHtml();
}

function csmRawUsedCols(){
  return new Set(CSM_RAW_FIELDS.map(([k]) => csmRawImport.map[k]).filter(i => i !== '' && i != null).map(Number));
}
function csmRawColName(i){ return String(csmRawImport.headers[i] || 'עמודה ' + (i + 1)).trim().slice(0, 60); }

function csmRawRows(){
  const im = csmRawImport, used = csmRawUsedCols(), names = [];
  return im.grid.map(r => {
    const o = {};
    CSM_RAW_FIELDS.forEach(([k]) => { const i = im.map[k]; if (i !== '' && i != null && r[i] != null) o[k] = String(r[i]).trim(); });
    // כל עמודה שלא שויכה לשדה נשמרת עם הכותרת שלה (extra), ומוצגת בכרטיס - שום דבר מהקובץ לא נזרק
    const extra = [];
    r.forEach((c, i) => { const val = String(c == null ? '' : c).trim(); if (val && !used.has(i)) extra.push({ k: names[i] || (names[i] = csmRawColName(i)), v: val.slice(0, 500) }); });
    if (extra.length) o.extra = extra.slice(0, 30);
    return o;
  }).filter(o => o.phone);
}

async function csmRawImportRun(commit, btn){
  const im = csmRawImport;
  im.source = ((document.getElementById('csmRawSource') || {}).value || '').trim();
  if (!im.source){ showToast(CSM_RAW_ERR.source_required); return; }
  im.rows = csmRawRows();
  btn.disabled = true;
  const r = await csmRawRpc('csm_raw_import', { p_rows: im.rows, p_source: im.source, p_file: im.file || null, p_channel: im.channel, p_commit: commit });
  btn.disabled = false;
  if (r.error){ showToast(r.error); return; }
  if (commit){
    if (!r.committed){ showToast('אין בקובץ מספרים חדשים או פרטים חסרים.'); return; }
    showToast([r.added ? `נכנסו ${r.added} מספרים למאגר.` : '', r.fill ? `הושלמו פרטים ב-${r.fill} מספרים.` : ''].filter(Boolean).join(' '));
    csmRawImport = null;
    csmRenderRaw();
    return;
  }
  im.report = r;
  document.getElementById('csmRawImport').innerHTML = csmRawImportHtml();
}

async function csmLoadImports(){
  const { data } = await sb.from('csm_raw_imports').select('*').order('created_at', { ascending: false }).limit(10);
  const host = document.getElementById('csmRawImportsList');
  if (!host) return;
  host.innerHTML = (data || []).length ? `<ul class="csm-rv-list">${data.map(b => `<li>
    <strong>${escapeHtml(b.source)}</strong> · ${escapeHtml(csmFmtDateTime(b.created_at))} · נכנסו ${b.added} מתוך ${b.total}${b.filled ? ` · הושלמו פרטים ב-${b.filled}` : ''}
    ${b.undone_at ? ' · <span class="csm-tag">בוטלה</span>' : ` <button type="button" class="btn btn-ghost" data-csm-raw-undo="${escapeHtml(b.id)}">ביטול ההעלאה</button>`}</li>`).join('')}</ul>`
    : '<p class="csm-hint">עוד לא היו העלאות.</p>';
}

/* ---------- דוח המשפך ---------- */
async function csmLoadFunnel(){
  const { data, error } = await sb.rpc('csm_funnel', { p_days: csmFunnelDays });
  if (csmTab !== 'funnel') return;
  const host = document.getElementById('csmBody');
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  host.innerHTML = csmFunnelHtml(data || {});
}

function csmFunnelHtml(f){
  const n = x => Number(x) || 0;
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
  const st = f.stages || {};
  const tile = (num, lbl, sub) => `<div class="csm-kpi is-static"><strong>${num}</strong><span>${lbl}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const days = [7, 30, 90].map(d => `<option value="${d}"${d === csmFunnelDays ? ' selected' : ''}>${d} ימים</option>`).join('');
  const steps = [
    ['במאגר', n(f.raw_total), `${n(f.raw_added)} נוספו בתקופה`],
    ['שוחחנו', n(f.reached), 'ענו ונתנו תשובה'],
    ['מתעניינים חדשים', n(f.prospects_new), `${n(f.promoted)} מהמאגר`],
    ['נקבעה פגישה', n(f.prospects_meeting), 'כרגע'],
    ['הצטרפו', n(f.prospects_joined), 'בתקופה'],
  ];
  const max = Math.max(1, ...steps.map(s => s[1]));
  return `<div class="csm-fb-row"><label>תקופה <select data-csm-funnel-days>${days}</select></label></div>
    <div class="csm-kpis csm-kpis-2">
      ${tile(n(f.raw_due), 'בתור החיוג עכשיו')}
      ${tile(n(f.calls_out), 'שיחות יוצאות', `${pct(n(f.calls_answered), n(f.calls_out))} נענו`)}
      ${tile(n(f.calls_in), 'שיחות נכנסות')}
      ${tile(n(f.suppressed), 'ברשימת "לא לפנות"')}
    </div>
    <h4>המשפך (${n(f.days)} ימים)</h4>
    <ul class="csm-bars">${steps.map(([l, v, sub]) => `<li><span class="csm-bar-lbl">${l}</span>
      <span class="csm-bar"><i style="width:${Math.round(v / max * 100)}%"></i></span><b>${v}</b><span class="csm-hint">${escapeHtml(sub)}</span></li>`).join('')}</ul>
    <h4>ההטמעה (כרגע)</h4>
    <div class="csm-kpis csm-kpis-3">
      ${tile(n(st.registered), 'נרשמו')}${tile(n(st.onboarded), 'עברו הדרכה')}
      ${tile(n(st.active_pilot), 'פיילוט פעיל')}${tile(n(st.champion), 'עצמאיים')}${tile(n(st.at_risk), 'בסיכון')}
    </div>
    <h4>לפי מקור</h4>
    ${(f.by_source || []).length ? `<ul class="csm-rv-list csm-src-list">${f.by_source.map(s => `<li><strong>${escapeHtml(s.source)}</strong>
      <div class="csm-card-meta">${n(s.total)} במאגר · ${n(s.open)} פתוחים · ${n(s.reached)} שוחחנו (${pct(n(s.reached), n(s.total))}) · ${n(s.promoted)} לצנרת</div></li>`).join('')}</ul>`
      : '<p class="csm-hint">עוד אין מספרים במאגר.</p>'}`;
}

/* ---------- חיבורים ---------- */
(function wireProspecting(){
  const acc = document.getElementById('accCsm');
  if (!acc) return;
  acc.addEventListener('click', async e => {
    const t = e.target;
    const c2c = t.closest('[data-csm-c2c-raw]');
    if (c2c){ csmStartC2c(c2c, { raw_id: c2c.dataset.csmC2cRaw }, c2c.dataset.name || 'המספר'); return; }
    const oo = t.closest('[data-csm-raw-outcome-open]');
    if (oo){
      csmQueueOpen = csmQueueOpen === oo.dataset.csmRawOutcomeOpen ? null : oo.dataset.csmRawOutcomeOpen;
      if (csmTab === 'queue') document.getElementById('csmBody').innerHTML = csmQueueHtml();
      else document.getElementById('csmRawList').innerHTML = csmRawListHtml();
      return;
    }
    if (t.closest('[data-csm-raw-callback]')){ const w = document.getElementById('csmQWhen'); if (w){ w.hidden = false; (document.getElementById('csmQDate') || {}).focus && document.getElementById('csmQDate').focus(); } return; }
    const out = t.closest('[data-csm-raw-outcome]');
    if (out){ csmRawSetOutcome(out); return; }
    const rf = t.closest('[data-csm-raw-filter]');
    if (rf){ csmRawStatus = rf.dataset.csmRawFilter; acc.querySelectorAll('[data-csm-raw-filter]').forEach(b => b.setAttribute('aria-selected', String(b === rf))); csmLoadRaw(); return; }
    if (t.closest('[data-csm-raw-more]')){ csmLoadRaw(true); return; }
    if (t.closest('[data-csm-raw-new]')){ csmRawEdit = 'new'; csmRawImport = null; if (csmTab !== 'raw'){ csmTab = 'raw'; csmRender(); } else { document.getElementById('csmRawForm').innerHTML = csmRawFormHtml(null); document.getElementById('csmRawImport').innerHTML = ''; } return; }
    const ed = t.closest('[data-csm-raw-edit]');
    if (ed){ csmRawEdit = ed.dataset.csmRawEdit; document.getElementById('csmRawForm').innerHTML = csmRawFormHtml(csmRaw.find(x => x.id === csmRawEdit)); document.getElementById('csmRawForm').scrollIntoView({ block: 'start' }); return; }
    if (t.closest('[data-csm-raw-cancel]')){ csmRawEdit = null; document.getElementById('csmRawForm').innerHTML = ''; return; }
    const sv = t.closest('[data-csm-raw-save]');
    if (sv){ csmRawSave(sv); return; }
    if (t.closest('[data-csm-raw-upload]')){ csmRawImport = {}; csmRawEdit = null; if (csmTab !== 'raw'){ csmTab = 'raw'; csmRender(); } else { document.getElementById('csmRawImport').innerHTML = csmRawImportHtml(); document.getElementById('csmRawForm').innerHTML = ''; } return; }
    if (t.closest('[data-csm-raw-import-cancel]')){ csmRawImport = null; document.getElementById('csmRawImport').innerHTML = ''; return; }
    if (t.closest('[data-csm-raw-paste]')){ csmRawReadPaste((document.getElementById('csmRawPaste') || {}).value); return; }
    const chk = t.closest('[data-csm-raw-check]');
    if (chk){ csmRawImportRun(false, chk); return; }
    const com = t.closest('[data-csm-raw-commit]');
    if (com){ csmRawImportRun(true, com); return; }
    const und = t.closest('[data-csm-raw-undo]');
    if (und){
      if (!confirm('לבטל את ההעלאה? יימחקו רק מספרים שעוד לא טופלו (חדשים, בלי ניסיונות), ופרטים שההעלאה השלימה בכרטיסים קיימים יוסרו.')) return;
      und.disabled = true;
      const r = await csmRawRpc('csm_raw_import_undo', { p_batch: und.dataset.csmRawUndo });
      if (r.error){ und.disabled = false; showToast(r.error); return; }
      showToast(`נמחקו ${r.removed} מספרים${r.kept ? `, ${r.kept} נשארו כי כבר טופלו` : ''}.${r.reverted ? ` הפרטים שהושלמו ב-${r.reverted} כרטיסים הוסרו.` : ''}`);
      csmLoadRaw(); csmLoadImports(); csmLoadRawCities();
      return;
    }
    const sp = t.closest('[data-csm-supp-add]');
    if (sp){
      const ph = document.getElementById('csmSuppPhone'), rs = document.getElementById('csmSuppReason');
      if (!ph.value.trim() || !confirm('להוסיף את המספר לרשימת "לא לפנות"?')) return;
      sp.disabled = true;
      const r = await csmRawRpc('csm_suppress', { p_phone: ph.value, p_reason: rs.value || null });
      sp.disabled = false;
      if (r.error){ showToast(r.error); return; }
      ph.value = rs.value = '';
      showToast('נוסף לרשימת "לא לפנות".');
      csmLoadRaw();
    }
  });
  acc.addEventListener('input', e => {
    if (e.target.id === 'csmRawSearch'){
      csmRawQ = e.target.value;
      clearTimeout(csmRawSearchT);
      csmRawSearchT = setTimeout(() => csmLoadRaw(), 300);
    }
  });
  acc.addEventListener('change', e => {
    if (e.target.id === 'csmRawFile' && e.target.files[0]){ csmRawReadFile(e.target.files[0]); return; }
    if (e.target.id === 'csmRawCity'){ csmRawCity = e.target.value; csmLoadRaw(); return; }
    if (e.target.id === 'csmRawKind'){ csmRawKind = e.target.value; csmLoadRaw(); return; }
    if (e.target.id === 'csmRawSort'){ csmRawSort = e.target.value; csmLoadRaw(); return; }
    const m = e.target.closest('[data-csm-raw-map]');
    if (m && csmRawImport){ csmRawImport.map[m.dataset.csmRawMap] = m.value; csmRawImport.rows = csmRawRows(); csmRawImport.report = null; document.getElementById('csmRawImport').innerHTML = csmRawImportHtml(); return; }
    const fd = e.target.closest('[data-csm-funnel-days]');
    if (fd){ csmFunnelDays = Number(fd.value) || 30; csmLoadFunnel(); }
  });
})();
