/* השלמת שורות מקובץ לידים או לקוחות שגבריאלה קלטה, ושחסר בהן פרט. docs/gabriela-live-crm-plan.md
   נפתח מהכרטיס "5 שורות להשלמה" בשיחה החיה (?goto=accLeads&import=<id>). נטען בעצלות (peopleFix).
   השורות נשמרות ב-lead_import_jobs שסגור לדפדפן, ולכן הכול דרך gabriela-live-file. */
let fxJob = '', fxTarget = 'leads', fxDirty = false;
const fxCall = payload => edgeCall(SUPABASE_URL + '/functions/v1/gabriela-live-file', payload).catch(err => ({ ok: false, data: err }));
const FX_KIND = [['', 'לבחור'], ['owner', 'בעל/ת נכס'], ['seeker', 'מחפש/ת']];
const FX_DEAL = [['', 'לבחור'], ['sale', 'מכירה'], ['rent', 'השכרה']];

function fxDialog(){
  let d = document.getElementById('fxDialog');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'fxDialog';
  d.className = 'ui-scope wn-dialog';
  d.setAttribute('aria-labelledby', 'fxTitle');
  d.innerHTML = '<div class="wn-head"><h2 class="ui-h2" id="fxTitle" tabindex="-1">השלמת פרטים מהקובץ</h2>'
    + '<button type="button" class="wn-close" data-fx="close" aria-label="סגירה"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'
    + '<p class="wn-note" id="fxNote" role="status"></p><div class="wn-list" id="fxList"></div>'
    + '<div class="wn-foot"><button type="button" class="ui-btn" id="fxSave" data-fx="save">שמירה</button>'
    + '<small class="wn-foot-text">שורה שעדיין חסר בה פרט נשארת כאן.</small></div>';
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-fx]');
    if (b && b.dataset.fx === 'close') d.close();
    if (b && b.dataset.fx === 'save') fxSave();
  });
  d.addEventListener('input', () => { fxDirty = true; });
  d.addEventListener('keydown', e => { if (e.key === 'Escape') d.close(); });
  d.addEventListener('change', e => { if (e.target.dataset.fxAll) fxApplyAll(e.target); else delete e.target.dataset.fromAll; });
  document.body.appendChild(d);
  return d;
}
// ההודעות בתוך החלון: toast נשאר מאחורי dialog פתוח
const fxSay = text => { document.getElementById('fxNote').textContent = text || ''; };

async function openPeopleFix(jobId){
  const d = fxDialog();
  // בשיחה חיה החלון נפתח לבד, גם שוב על אותו קובץ, ומחק את מה שהוקלד
  if (d.open && fxDirty){ if (fxJob !== jobId) fxSay('קודם שומרים את השורות האלה. הקובץ השני מחכה בכרטיס שלו.'); return; }
  fxJob = jobId;
  fxDirty = false;
  fxSay('');
  document.getElementById('fxList').innerHTML = '<div class="empty-state">טוען…</div>';
  document.getElementById('fxSave').hidden = true;
  // בשיחה חיה לא מודאלי: showModal נועל את "סיום" ואת "השתקה" כשהמיקרופון פתוח
  if (!d.open) document.documentElement.classList.contains('lv-on') ? d.show() : d.showModal();
  const r = await fxCall({ action: 'rows', job_id: jobId });
  if (fxJob !== jobId) return;
  if (!r.ok){ document.getElementById('fxList').innerHTML = ''; fxSay(heErr(r.data)); return; }
  fxTarget = r.data.target;
  fxPaint(r.data.rows);
}

const fxOptions = (list, value) => list.map(([v, label]) => '<option value="' + v + '"' + (v === value ? ' selected' : '') + '>' + label + '</option>').join('');
function fxField(row, key, need, label, control){
  const miss = row.missing.includes(need);
  return '<label' + (miss ? ' class="is-missing"' : '') + '>' + label + (miss ? ' (חסר)' : '') + control(key) + '</label>';
}
function fxPaint(rows){
  fxDirty = false;
  const box = document.getElementById('fxList');
  document.getElementById('fxSave').hidden = !rows.length;
  if (!rows.length){ box.innerHTML = '<div class="empty-state">אין שורות שמחכות להשלמה.</div>'; return; }
  const input = (row, extra) => key => '<input class="wn-input" name="' + key + '" value="' + escapeHtml(row[key] || '') + '" ' + extra + '>';
  const select = (row, list) => key => '<select class="wn-input" name="' + key + '">' + fxOptions(list, row[key]) + '</select>';
  const all = [['kind', 'kind', 'מי הם', FX_KIND], ['deal_type', 'deal', 'עסקה', FX_DEAL]]
    .filter(([, need]) => rows.filter(r => r.missing.includes(need)).length > 1);
  box.innerHTML = (all.length ? '<div class="fx-row"><b>לכל השורות שחסר בהן</b>' + all.map(([key, , label, list]) =>
      '<label>' + label + '<select class="wn-input" data-fx-all="' + key + '">' + fxOptions(list, '') + '</select></label>').join('') + '</div>' : '')
    + rows.map(r => '<div class="fx-row" data-index="' + Number(r.index) + '"><b>שורה ' + Number(r.row)
      + '<label class="fx-skip"><input type="checkbox" name="skip"> לדלג</label></b>'
      + fxField(r, 'full_name', 'name', 'שם', input(r, 'maxlength="80" autocomplete="off"'))
      + fxField(r, 'phone', 'phone', 'טלפון', input(r.phone ? r : { phone: r.bad_phone }, 'type="tel" dir="ltr" autocomplete="off"'))
      + fxField(r, 'kind', 'kind', 'מי זה', select(r, FX_KIND))
      + fxField(r, 'deal_type', 'deal', 'עסקה', select(r, FX_DEAL)) + '</div>').join('');
}
function fxApplyAll(from){
  document.querySelectorAll('#fxList [data-index] .is-missing [name="' + from.dataset.fxAll + '"]').forEach(s => { if (!s.value || s.dataset.fromAll){ s.value = from.value; s.dataset.fromAll = '1'; } });
}

async function fxSave(){
  const btn = document.getElementById('fxSave'), job = fxJob;
  if (btn.disabled) return;
  const answers = [...document.querySelectorAll('#fxList [data-index]')].map(el => {
    const v = name => el.querySelector('[name="' + name + '"]').value.trim();
    return el.querySelector('[name="skip"]').checked ? { index: Number(el.dataset.index), skip: true }
      : { index: Number(el.dataset.index), full_name: v('full_name'), phone: v('phone'), kind: v('kind'), deal_type: v('deal_type') };
  });
  btn.disabled = true;
  fxSay('שומר…');
  const r = await fxCall({ action: 'answer', job_id: job, answers });
  btn.disabled = false;
  if (fxJob !== job) return;
  if (!r.ok){ fxSay(heErr(r.data)); return; }
  const n = r.data.inserted, left = r.data.rows.length;
  fxPaint(r.data.rows);
  const what = fxTarget === 'clients' ? ['לקוח/ה אחד/ת נכנס/ה', ' לקוחות נכנסו'] : ['ליד אחד נכנס', ' לידים נכנסו'];
  fxSay([n ? (n === 1 ? what[0] : n + what[1]) : 'לא נכנסו שורות חדשות',
    r.data.failed ? r.data.failed + ' לא נשמרו' : '', left ? (left === 1 ? 'שורה אחת עוד מחכה להשלמה' : left + ' שורות עוד מחכות להשלמה') : ''].filter(Boolean).join(', ') + '.');
  if (n) (fxTarget === 'clients' ? loadClients() : loadLeads(currentAgent.id));
}
