/* ==========================================================================
   מה גבריאלה לא הצליחה (accGabGaps) - לשונית בתיבת המשימות של הניהול
   --------------------------------------------------------------------------
   ‏gabriela-gaps סורקת כל בוקר את השיחות של אתמול, וכותבת נושאים עם המלצה. כאן
   מנהל/ת הפלטפורמה מסמן/ת: לתקן, טופל, לא רלוונטי. נושא שטופל וחוזר נפתח שוב
   מעצמו (gabriela_gap_save). ‏docs/gabriela-gaps.md.

   משתמש בגלובלים של crm.js (sb, esc, heErr, showToast, accSetCount, edgeCall).
   ========================================================================== */
const GG_KINDS = { missing: 'יכולת חסרה', fault: 'תקלה', wrong: 'תשובה שגויה' };
const GG_STATUS = { open: 'פתוחים', planned: 'לתיקון', done: 'טופלו', dismissed: 'לא רלוונטיים' };
const GG_CHANNELS = { agent: 'סוכנים', public: 'גולשים', csm: 'צוות ההטמעה', live: 'שיחה קולית' };
let ggData = null;
let ggStatus = null;   // null = עוד לא נבחר: פתוחים, וכשאין כאלה - "לתיקון". מסך ריק נראה כמו סריקה שלא מצאה כלום
let ggSeq = 0;
let ggScanning = false;

const ggDay = d => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });

async function loadGabGaps(){
  const host = document.getElementById('gabGapsBox');
  if (!host) return;
  const seq = ++ggSeq;
  const { data, error } = await sb.rpc('admin_gabriela_gaps');
  if (seq !== ggSeq) return;
  if (error){
    // האתר עולה לפני המיגרציה (הסקיל deploy-path)
    host.innerHTML = '<div class="empty-state">' + esc(rpcMissing(error)
      ? 'הסריקה עוד לא הופעלה. אפשר לנסות שוב בעוד כמה דקות.' : 'שגיאה בטעינה: ' + heErr(error)) + '</div>';
    return;
  }
  ggData = data;
  ggRender();
}

function ggRender(){
  const host = document.getElementById('gabGapsBox');
  if (!host || !ggData) return;
  const gaps = ggData.gaps || [];
  const count = s => gaps.filter(g => g.status === s).length;
  const shown = ggStatus || (!count('open') && count('planned') ? 'planned' : 'open');
  accSetCount('accGabGaps', count('open') + count('planned') || '');
  const last = ggData.last;
  const pending = Number(ggData.pending) || 0;
  const failed = ggData.failed || [];
  const rows = gaps.filter(g => g.status === shown);
  host.innerHTML = '<div class="gg-top"><select class="rm-sel" id="ggStatus" aria-label="אילו נושאים להציג">'
    + Object.keys(GG_STATUS).map(s => '<option value="' + s + '"' + (s === shown ? ' selected' : '') + '>'
        + GG_STATUS[s] + ' (' + count(s) + ')</option>').join('') + '</select>'
    + '<span>' + (last ? 'סריקה אחרונה: ' + esc(ggDay(last.day)) + ', ' + esc(String(last.messages)) + ' הודעות'
        + (Number(last.declined) ? ', ' + esc(String(last.declined)) + ' סירובים מוצדקים' : '') : 'עוד לא הייתה סריקה') + '</span>'
    + (pending ? '<button type="button" class="btn btn-ghost" id="ggScan"' + (ggScanning ? ' disabled' : '') + '>'
        + (ggScanning ? 'סורק… (עד שתי דקות)' : 'סריקה עכשיו (' + (pending === 1 ? 'יום אחד מחכה' : pending + ' ימים מחכים') + ')') + '</button>' : '')
    + '</div>'
    + (failed.length ? '<p class="gg-meta">לא נסרקו בגלל תקלה: ' + esc(failed.map(ggDay).join(', ')) + '</p>' : '')
    + (rows.length ? rows.map(ggItem).join('')
      : '<div class="empty-state">' + (shown === 'open' && last ? 'אין נושאים פתוחים.' : 'אין כאן נושאים.') + '</div>');
}

function ggItem(g){
  const times = Number(g.times) || 0, people = Number(g.people) || 0;
  const btn = (s, label, cls) => g.status === s ? ''
    : '<button type="button" class="btn ' + cls + '" data-gg-set="' + s + '">' + label + '</button>';
  return '<div class="gg-item" data-id="' + esc(g.id) + '"><h4>' + esc(g.title) + '</h4>'
    + '<div class="gg-meta">' + esc([GG_KINDS[g.kind] || g.kind, times === 1 ? 'פעם אחת' : times + ' פעמים',
        people === 1 ? 'פונה אחד/ת' : people + ' פונים', (g.channels || []).map(c => GG_CHANNELS[c] || c).join(', '),
        'לאחרונה ' + ggDay(g.last_at)].join(' · ')) + (g.reopened_at && g.status === 'open' ? ' · <b>טופל וחזר</b>' : '') + '</div>'
    + (g.detail ? '<p>' + esc(g.detail) + '</p>' : '')
    + (g.recommendation ? '<p><b>המלצה:</b> ' + esc(g.recommendation) + '</p>' : '')
    + (g.exists_today ? '<p class="gg-exists"><b>ייתכן שכבר תוקן:</b> ' + esc(g.exists_today) + '</p>' : '')
    + '<div class="gg-acts">' + btn('planned', 'לתקן', 'btn-gold') + btn('done', 'טופל', 'btn-ghost')
    + btn('dismissed', 'לא רלוונטי', 'btn-ghost') + btn('open', 'החזרה לפתוחים', 'btn-ghost')
    + '<button type="button" class="btn btn-ghost" data-gg-copy>העתקה</button></div></div>';
}

async function ggSet(btn){
  const item = btn.closest('.gg-item');
  const g = ggData.gaps.find(x => x.id === item.dataset.id);
  item.querySelectorAll('button').forEach(b => { b.disabled = true; });
  const { error } = await sb.rpc('admin_gabriela_gap_set', { p_id: g.id, p_status: btn.dataset.ggSet });
  if (error){
    ggRender();
    showToast('לא נשמר: ' + heErr(error));
    return;
  }
  g.status = btn.dataset.ggSet;
  g.reopened_at = null;
  showToast(g.status === 'done' ? 'סומן כטופל. אם זה יקרה שוב, הנושא ייפתח מחדש.' : 'נשמר');
  ggRender();
}

async function ggCopy(btn){
  const g = ggData.gaps.find(x => x.id === btn.closest('.gg-item').dataset.id);
  const text = ['גבריאלה - ' + (GG_KINDS[g.kind] || '') + ': ' + g.title, g.detail, 'המלצה: ' + g.recommendation,
    g.exists_today ? 'ייתכן שכבר תוקן: ' + g.exists_today : ''].filter(Boolean).join('\n');
  try { await navigator.clipboard.writeText(text); showToast('הועתק'); }
  catch (e){ showToast('ההעתקה נחסמה בדפדפן'); }
}

/* אותה פונקציה של הבוקר, עם ה-JWT של מנהל/ת הפלטפורמה. סורקת כמה ימים שנכנסים בהרצה */
async function ggScanNow(){
  if (ggScanning) return;
  ggScanning = true;
  ggRender();
  try {
    const res = await edgeCall(SUPABASE_URL + '/functions/v1/gabriela-gaps', {});
    const days = (res.data && res.data.days) || [];
    if (!res.ok || days.some(d => d.error)) throw new Error('scan');
    showToast(days.length ? (days.length === 1 ? 'נסרק יום אחד' : 'נסרקו ' + days.length + ' ימים') : 'אין כרגע יום לסריקה. אפשר לנסות שוב בעוד חצי שעה.');
  } catch (e){
    showToast('הסריקה לא הושלמה. היא תנסה שוב מעצמה בבוקר.');
  }
  ggScanning = false;
  await loadGabGaps();
}

(function wireGabGaps(){
  const acc = document.getElementById('accGabGaps');
  const host = document.getElementById('gabGapsBox');
  if (!acc || !host) return;
  acc.addEventListener('toggle', () => { if (acc.open) loadGabGaps(); });
  host.addEventListener('change', e => { if (e.target.id === 'ggStatus'){ ggStatus = e.target.value; ggRender(); } });
  host.addEventListener('click', e => {
    const set = e.target.closest('[data-gg-set]'), copy = e.target.closest('[data-gg-copy]');
    if (set) ggSet(set);
    else if (copy) ggCopy(copy);
    else if (e.target.closest('#ggScan')) ggScanNow();
  });
  if (acc.open) loadGabGaps();
})();
