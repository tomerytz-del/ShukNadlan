/* ==========================================================================
   "מה חדש" - יומן העדכונים של המערכת לסוכנים ולמנהלי המשרדים
   --------------------------------------------------------------------------
   בקשה של תומר (5.12.2026; docs/whats-new.md, הסקיל whats-new). החלון
   (#wnDialog) מציג את העדכונים שפורסמו, מהחדש לישן, עם נקודה צהובה על מה
   שעוד לא נראה, ובתחתיתו המתג "הצג תמיד בכניסה למערכת".

   שום עדכון אינו עולה בלי אישור: PR מציע טיוטה (crm_update_propose במיגרציה),
   והטיוטות מוצגות כאן **רק למנהל/ת הפלטפורמה** (wnFeed.can_approve), עם
   עריכה, "אישור ופרסום" ודחייה. הבדיקה במסד (crm_update_save), לא כאן.

   הקריאה הראשונה, המונה והפתיחה האוטומטית ב-assets/crm.js (wnFetch,
   wnBadgeCount, wnAutoOpen); הקובץ הזה נטען כשהחלון נפתח (crm-lazy.js).
   ========================================================================== */

/* מה שהיה "חדש" כשהחלון נפתח. נשמר עד הפתיחה הבאה, כי seen_at מתעדכן מיד
   והנקודות היו נעלמות מול העיניים. */
let wnFresh = new Set();
let wnEditing = null;   // id של עדכון בעריכה, 'new' לעדכון חדש, או null

function wnDate(iso){
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('he-IL', { day:'2-digit', month:'2-digit', year:'numeric' });
}

function wnNoteFresh(){
  wnNewItems().forEach(u => wnFresh.add(u.id));
}

const WN_CHEV = '<svg class="wn-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';

/* המסכים שעדכון יכול לקשר אליהם: אותן שורות של התפריט, בשמות שהסוכן/ת מכיר/ה */
const WN_SCREEN_RE = /^acc[A-Za-z0-9]{1,40}$/;
let wnGotoCache = null;   // NAV_GROUPS קבועה, ולכן נבנה פעם אחת
function wnGotoOptions(){
  if (wnGotoCache) return wnGotoCache;
  const out = [];
  NAV_GROUPS.forEach(g => {
    if (g.adminOnly) return;
    g.items.forEach(it => {
      // שורה עם שמות לשוניות (הדפים שלי באתר): כל לשונית היא יעד
      if (it.tabLabels) Object.entries(it.tabLabels).forEach(([key, label]) => out.push({ key, label }));
      else if (WN_SCREEN_RE.test(it.acc)) out.push({ key: it.acc, label: it.label });
    });
  });
  return (wnGotoCache = out);
}

/* גם מסך שיושב תחת שורה אחרת בתפריט (also: accAlerts תחת "התאמות") */
function wnGotoLabel(key){
  return navScreenLabel(key);
}

/* כפתור רק ליעד שהסוכן/ת הזה/ו יכול/ה לפתוח: gotoSection על מסך שמוסתר
   לתפקיד משאיר דשבורד ריק (אותה בדיקה כמו ב-revealGotoTarget) */
function wnGotoUsable(key){
  if (Object.prototype.hasOwnProperty.call(CRM_ACTIONS, key)) return true;
  return WN_SCREEN_RE.test(key) && NAV_TAB_OF.get(key) !== 'admin' && navAccVisible(accAliasTarget(key));
}

function wnAudienceTag(u){
  return u.audience === 'managers' ? '<span class="ui-tag ui-tag--navy">למנהלי משרד</span>' : '';
}

function wnGotoButton(u){
  if (!u.goto || !wnGotoUsable(u.goto)) return '';
  const label = wnGotoLabel(u.goto);
  return '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-goto="' + esc(u.goto) + '">'
    + esc(label ? 'למסך ' + label : 'לפתיחה') + '</button>';
}

function wnFormHtml(u){
  const isNew = !u.id;
  const published = !!u.published_at;
  const opts = wnGotoOptions();
  const known = !u.goto || opts.some(o => o.key === u.goto);
  return '<div class="wn-draft"><form class="wn-form" data-wn-form="' + esc(u.id || 'new') + '">'
    + '<label class="set-field-label" for="wnFTitle">כותרת (עד 80 תווים)</label>'
    + '<input type="text" id="wnFTitle" class="wn-input" maxlength="80" required value="' + esc(u.title || '') + '">'
    + '<label class="set-field-label" for="wnFBody">מה חדש, ואיך משתמשים בזה (עד 1,500 תווים)</label>'
    + '<textarea id="wnFBody" class="wn-input wn-text" rows="6" maxlength="1500" required>' + esc(u.body || '') + '</textarea>'
    + '<div class="wn-form-row">'
    +   '<div><label class="set-field-label" for="wnFAud">מי רואה</label>'
    +   '<select id="wnFAud" class="wn-input">'
    +     '<option value="all"' + (u.audience !== 'managers' ? ' selected' : '') + '>כל הסוכנים</option>'
    +     '<option value="managers"' + (u.audience === 'managers' ? ' selected' : '') + '>מנהלי משרד בלבד</option>'
    +   '</select></div>'
    +   '<div><label class="set-field-label" for="wnFGoto">כפתור למסך (לא חובה)</label>'
    +   '<select id="wnFGoto" class="wn-input"><option value="">בלי כפתור</option>'
    +     opts.map(o => '<option value="' + esc(o.key) + '"' + (o.key === u.goto ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('')
    +     (known ? '' : '<option value="' + esc(u.goto) + '" selected>' + esc(wnGotoLabel(u.goto) || u.goto) + '</option>')
    +   '</select></div>'
    + '</div>'
    + '<p class="wn-err" id="wnFErr" role="alert"></p>'
    + '<div class="wn-acts">'
    +   (published ? '' : '<button type="submit" class="ui-btn ui-btn--sm" data-wn-submit="publish">' + (isNew ? 'פרסום לסוכנים' : 'אישור ופרסום') + '</button>')
    +   '<button type="submit" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-submit="save">' + (published ? 'שמירת התיקון' : 'שמירה כטיוטה') + '</button>'
    +   '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-act="cancel">ביטול</button>'
    + '</div></form></div>';
}

function wnDraftHtml(u){
  if (wnEditing === u.id) return wnFormHtml(u);
  return '<div class="wn-draft" data-id="' + esc(u.id) + '">'
    + '<div class="wn-draft-head"><b class="wn-title">' + esc(u.title) + '</b>' + wnAudienceTag(u) + '</div>'
    + '<p class="wn-text-body">' + esc(u.body) + '</p>'
    + (u.goto ? '<p class="wn-draft-goto">כפתור למסך: ' + esc(wnGotoLabel(u.goto) || u.goto) + '</p>' : '')
    + '<div class="wn-acts">'
    +   '<button type="button" class="ui-btn ui-btn--sm" data-wn-act="approve">אישור ופרסום</button>'
    +   '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-act="edit">עריכה</button>'
    +   '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-act="reject">דחייה</button>'
    + '</div></div>';
}

function wnItemHtml(u, first, admin){
  if (wnEditing === u.id) return wnFormHtml(u);
  const isNew = wnFresh.has(u.id);
  return '<details class="wn-item' + (isNew ? ' is-new' : '') + '" data-id="' + esc(u.id) + '"' + (first ? ' open' : '') + '>'
    + '<summary>'
    +   '<span class="wn-dot" aria-hidden="true"></span>'
    +   '<span class="wn-sum"><b class="wn-title">' + esc(u.title) + '</b>'
    +   '<span class="wn-meta"><time>' + esc(wnDate(u.published_at)) + '</time>'
    +     (isNew ? '<span class="ui-tag ui-tag--warn">חדש</span>' : '') + wnAudienceTag(u) + '</span></span>'
    +   WN_CHEV
    + '</summary>'
    + '<div class="wn-item-body"><p class="wn-text-body">' + esc(u.body) + '</p>'
    +   ((wnGotoButton(u) || admin) ? '<div class="wn-acts">' + wnGotoButton(u)
          + (admin ? '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-act="edit">תיקון נוסח</button>'
                   + '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-act="reject">הורדה</button>' : '')
          + '</div>' : '')
    + '</div></details>';
}

function wnRender(loading){
  const host = document.getElementById('wnList');
  if (!host) return;
  const sw = document.getElementById('wnShowSwitch');
  if (sw) sw.setAttribute('aria-pressed', String(!!(wnFeed && wnFeed.show_on_login)));
  if (!wnFeed){
    host.innerHTML = '<div class="empty-state">' + (loading ? 'טוען…' : 'עוד אין עדכונים.') + '</div>';
    return;
  }
  const admin = !!wnFeed.can_approve;
  const drafts = wnFeed.drafts || [];
  const items = wnFeed.items || [];
  let html = '';
  if (admin){
    html += '<section class="wn-admin">'
      + '<div class="wn-admin-head"><b>ממתינים לאישור שלך' + (drafts.length ? ' (' + drafts.length + ')' : '') + '</b>'
      +   (wnEditing === 'new' ? '' : '<button type="button" class="ui-btn ui-btn--secondary ui-btn--sm" data-wn-act="new">＋ עדכון חדש</button>')
      + '</div>'
      + '<p class="wn-admin-hint">רק את/ה רואה את החלק הזה. עדכון מגיע לסוכנים רק אחרי "אישור ופרסום".</p>'
      + (wnEditing === 'new' ? wnFormHtml({}) : '')
      + (drafts.length ? drafts.map(wnDraftHtml).join('')
          : (wnEditing === 'new' ? '' : '<p class="wn-admin-empty">אין טיוטות שממתינות.</p>'))
      + '</section>';
  }
  html += items.length
    ? items.map((u, i) => wnItemHtml(u, i === 0, admin)).join('')
    : '<div class="empty-state">עוד אין עדכונים. כשתעלה יכולת חדשה, היא תופיע כאן.</div>';
  host.innerHTML = html;
}

/* הודעה בתוך החלון ולא ב-showToast: dialog פתוח יושב בשכבה העליונה של
   הדפדפן, וה-toast (z-index 5000) נשאר מאחוריו - פעולה שנכשלה נראתה כאילו
   לא נלחצה (הסקיל crm-navigation, סעיף 5). */
function wnSay(msg){
  const note = document.getElementById('wnNote');
  if (note) note.textContent = msg || '';
}

function wnFind(id){
  if (!wnFeed) return null;
  return (wnFeed.drafts || []).concat(wnFeed.items || []).find(u => u.id === id) || null;
}

async function wnReload(){
  try { await wnFetch(); }
  catch (err){
    /* המיגרציה עולה דקות אחרי האתר: עד אז הפונקציה אינה קיימת, וזו לא שגיאה */
    if (!(err && (err.code === 'PGRST202' || err.code === '42883'))) wnSay('שגיאה בטעינה: ' + heErr(err));
  }
  wnNoteFresh();
  wnRender();
  wnSyncBadge();
}

async function wnOpen(){
  const dlg = document.getElementById('wnDialog');
  if (!dlg) return;
  wnFresh = new Set();
  wnEditing = null;
  wnSay('');
  wnNoteFresh();
  wnRender(true);
  if (!dlg.open){
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    /* המיקוד לכותרת ולא לכפתור הסגירה: חלון שנפתח לבד עם טבעת מיקוד על
       ה-X נראה כמו הזמנה לסגור אותו, וקורא מסך מתחיל משם ולא מהכותרת */
    document.getElementById('wnTitle').focus();
  }
  /* בפתיחה האוטומטית בדיקת ה-idle הביאה את אותו מענה רגע קודם */
  if (!wnFeed || Date.now() - wnFetchedAt > 60000) await wnReload();
  await wnMarkSeen();
}

async function wnMarkSeen(){
  if (!wnFeed || !wnNewCount()) return;
  wnFeed.seen_at = new Date().toISOString();
  wnSyncBadge();
  const { error } = await sb.rpc('crm_updates_mark', { p_seen: true });
  if (error) console.warn('סימון "מה חדש" כנקרא נכשל:', error);
}

function wnClose(){
  const dlg = document.getElementById('wnDialog');
  if (!dlg) return;
  if (dlg.open && typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
}

function wnPublishAsk(audience){
  return audience === 'managers' ? 'לפרסם לכל מנהלי המשרדים' : 'לפרסם לכל הסוכנים';
}

async function wnSave(form, publish){
  const id = form.dataset.wnForm === 'new' ? null : form.dataset.wnForm;
  const err = form.querySelector('#wnFErr');
  const title = form.querySelector('#wnFTitle').value.trim();
  const body = form.querySelector('#wnFBody').value.trim();
  const audience = form.querySelector('#wnFAud').value;
  if (title.length < 2 || body.length < 2){ err.textContent = 'צריך כותרת ותוכן.'; return; }
  if (publish && !confirm(wnPublishAsk(audience) + ': "' + title + '"?')) return;
  const btns = form.querySelectorAll('button');
  btns.forEach(b => { b.disabled = true; });
  const { error } = await sb.rpc('crm_update_save', {
    p_id: id, p_title: title, p_body: body, p_audience: audience,
    p_goto: form.querySelector('#wnFGoto').value || null, p_publish: !!publish,
  });
  if (error){
    btns.forEach(b => { b.disabled = false; });
    err.textContent = 'השמירה נכשלה: ' + heErr(error);
    return;
  }
  wnEditing = null;
  wnSay(publish ? 'העדכון פורסם' : 'נשמר');
  await wnReload();
  await wnMarkSeen();   // מי שפרסם/ה ראה/תה: בלי זה המונה שלו/ה עולה והחלון נפתח לו/ה בכניסה הבאה
}

async function wnApprove(u){
  if (!confirm(wnPublishAsk(u.audience) + ': "' + u.title + '"?')) return;
  const { error } = await sb.rpc('crm_update_save', {
    p_id: u.id, p_title: u.title, p_body: u.body, p_audience: u.audience,
    p_goto: u.goto || null, p_publish: true,
  });
  if (error){ wnSay('הפרסום נכשל: ' + heErr(error)); return; }
  wnSay('העדכון פורסם');
  await wnReload();
  await wnMarkSeen();
}

async function wnReject(u){
  if (!confirm(u.published_at
      ? 'להוריד את העדכון "' + u.title + '"? הסוכנים יפסיקו לראות אותו.'
      : 'לדחות את הטיוטה "' + u.title + '"? היא לא תפורסם.')) return;
  const { error } = await sb.rpc('crm_update_reject', { p_id: u.id });
  if (error){ wnSay('הפעולה נכשלה: ' + heErr(error)); return; }
  await wnReload();
}

function wnGo(key){
  wnClose();
  if (Object.prototype.hasOwnProperty.call(CRM_ACTIONS, key)){ CRM_ACTIONS[key](); return; }
  revealGotoTarget(key);
}

async function wnToggleShow(sw){
  const on = sw.getAttribute('aria-pressed') !== 'true';
  sw.setAttribute('aria-pressed', String(on));
  if (wnFeed) wnFeed.show_on_login = on;
  const { error } = await sb.rpc('crm_updates_mark', { p_show_on_login: on });
  if (error){
    sw.setAttribute('aria-pressed', String(!on));
    if (wnFeed) wnFeed.show_on_login = !on;
    wnSay('ההגדרה לא נשמרה: ' + heErr(error));
  }
}

(function wireWhatsNew(){
  const dlg = document.getElementById('wnDialog');
  if (!dlg) return;
  document.getElementById('wnClose').addEventListener('click', wnClose);
  // לחיצה על הרקע (ה-dialog עצמו, לא התוכן שבו) סוגרת
  // רק כשגם הלחיצה התחילה שם: גרירת סימון טקסט שמשתחררת על הרקע אינה סגירה
  let downOnBackdrop = false;
  dlg.addEventListener('mousedown', e => { downOnBackdrop = e.target === dlg; });
  dlg.addEventListener('click', e => { if (e.target === dlg && downOnBackdrop) wnClose(); });
  document.getElementById('wnShowSwitch').addEventListener('click', e => wnToggleShow(e.currentTarget));
  const list = document.getElementById('wnList');
  list.addEventListener('click', e => {
    const go = e.target.closest('[data-wn-goto]');
    if (go){ wnGo(go.dataset.wnGoto); return; }
    const act = e.target.closest('[data-wn-act]');
    if (!act) return;
    const kind = act.dataset.wnAct;
    wnSay('');
    if (kind === 'new'){ wnEditing = 'new'; wnRender(); document.getElementById('wnFTitle').focus(); return; }
    if (kind === 'cancel'){ wnEditing = null; wnRender(); return; }
    const card = act.closest('[data-id]');
    const u = card && wnFind(card.dataset.id);
    if (!u) return;
    if (kind === 'edit'){ wnEditing = u.id; wnRender(); document.getElementById('wnFTitle').focus(); }
    else if (kind === 'approve') wnApprove(u);
    else if (kind === 'reject') wnReject(u);
  });
  list.addEventListener('submit', e => {
    const form = e.target.closest('[data-wn-form]');
    if (!form) return;
    e.preventDefault();
    wnSave(form, !!(e.submitter && e.submitter.dataset.wnSubmit === 'publish'));
  });
})();
