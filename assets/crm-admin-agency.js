/* ==========================================================================
   כרטיס משרד אחד למנהל/ת הפלטפורמה (docs/admin-redesign/v2-plan.md, "כרטיס
   משרד אחד"; docs/admin-navigation.md, "כרטיס משרד")
   --------------------------------------------------------------------------
   עד 22.12.2026 מה שידוע על משרד היה מפוזר בחמישה מסכים (מצבת, הטמעה,
   מנויים, למה מוחקים, הדף הציבורי), ולחיצה על משרד בחיפוש פתחה רק את הדף
   הציבורי. ‏openAgencyCard(id) פותחת חלון אחד מ-admin_agency_card
   (20280522090000): האם המשרד באוויר, הסוכנים עם המסלול, הרישיון, הכניסה
   האחרונה ושלב ההטמעה, והמספרים של נכסים ולידים.

   **הכרטיס לקריאה בלבד.** כל פעולה (שינוי מסלול, אישור רישיון, שיחת הטמעה)
   נשארת במסך שלה, עם הרישום ביומן שכבר יש לו - מכאן רק מקשרים אליו. ובלי
   טלפון, מייל ות.ז.: ה-RPC אינו מחזיר אותם.

   נטען בקבוצה adminInbox (assets/crm-lazy.js), ומי שקורא/ת מקוד אחר עוטף/ת
   ב-crmNeedThen('adminInbox', ...). משתמש בגלובלים של crm.js (sb, esc,
   heErr, gotoSection, Tiers) רק בזמן קריאה.
   ========================================================================== */

let agcSeq = 0;

function agcDate(v){
  const d = v ? new Date(v) : null;
  return d && !isNaN(d) ? d.toLocaleDateString('he-IL', { day:'numeric', month:'numeric', year:'2-digit' }) : '';
}

/* "לפני 3 ימים" - לכניסה האחרונה. מעל חודש: התאריך עצמו */
function agcAgo(v){
  const t = v ? new Date(v).getTime() : NaN;
  if (isNaN(t)) return 'לא נכנס/ה';
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return 'היום';
  if (days === 1) return 'אתמול';
  if (days < 31) return 'לפני ' + days + ' ימים';
  return agcDate(v);
}

function agcTile(value, label){
  return '<div class="agc-tile"><b>' + esc(String(value)) + '</b><span>' + esc(label) + '</span></div>';
}

function agcTierText(a){
  const name = a.tier && window.Tiers ? Tiers.label(a.tier) : (a.tier || '');
  if (!name) return '';
  if (a.promo_ends_at && new Date(a.promo_ends_at) > new Date()) return name + ' בהטבת השקה עד ' + agcDate(a.promo_ends_at);
  if (a.paid_until) return name + ' משולם עד ' + agcDate(a.paid_until);
  return name;
}

function agcAgentHtml(a){
  const stages = typeof CSM_STAGES !== 'undefined' ? CSM_STAGES : [];
  const stage = a.stage && (stages.find(s => s.key === a.stage) || {}).label;
  const tags = [
    a.role === 'manager' ? '<span class="agc-tag">מנהל/ת</span>' : '',
    a.license_ok ? '' : '<span class="agc-tag is-bad">רישיון לא אומת</span>',
    a.onboarding_done ? '<span class="agc-tag is-ok">סיים/ה את מדריך ההתחלה</span>' : '',
  ].join('');
  const meta = [
    agcTierText(a),
    (Number(a.active_listings) || 0) + ' מודעות פעילות',
    'כניסה אחרונה: ' + agcAgo(a.last_login_at),
    'הצטרף/ה ' + agcDate(a.joined_at),
    stage ? 'הטמעה: ' + stage : '',
  ].filter(Boolean).join(' · ');
  const name = esc(a.name || 'סוכן/ת');
  return '<div class="agc-agent"><div class="agc-agent-head">'
    + (a.slug ? '<a href="/agent?slug=' + esc(encodeURIComponent(a.slug)) + '" target="_blank" rel="noopener"'
        + ' aria-label="' + esc((a.name || 'סוכן/ת') + ' - הדף באתר, נפתח בלשונית חדשה') + '">' + name + '</a>'
      : '<b>' + name + '</b>')
    + tags + '</div><div class="agc-agent-meta">' + esc(meta) + '</div></div>';
}

function agcRender(card){
  const g = card.agency || {};
  const agents = Array.isArray(card.agents) ? card.agents : [];
  const props = card.properties || {};
  const title = document.getElementById('agcTitle');
  if (title) title.textContent = g.name || 'משרד';

  const status = g.is_demo ? '<span class="agc-tag">משרד הדגמה</span>'
    : g.live ? '<span class="agc-tag is-ok">באוויר</span>'
    : '<span class="agc-tag is-bad">לא באוויר</span>';
  const sub = [g.city, g.created_at ? 'נפתח ' + agcDate(g.created_at) : ''].filter(Boolean).map(esc).join(' · ');
  const noLicense = agents.filter(a => !a.license_ok).length;

  let html = '<p class="agc-sub">' + status + (sub ? '<span>' + sub + '</span>' : '') + '</p>'
    + '<div class="agc-tiles">'
    + agcTile(agents.length, agents.length === 1 ? 'סוכן/ת פעיל/ה' : 'סוכנים פעילים')
    + agcTile(Number(props.active) || 0, 'מודעות פעילות')
    + agcTile(Number(props.total) || 0, 'נכסים במערכת')
    + agcTile(Number(card.leads_30d) || 0, 'לידים ב-30 יום')
    + '</div>';

  html += '<section class="agc-sec"><h3 class="ui-h3">הסוכנים' + (noLicense ? ' · ' + noLicense + ' בלי רישיון מאומת' : '') + '</h3>'
    + (agents.length ? agents.map(agcAgentHtml).join('') : '<div class="empty-state">אין במשרד סוכנים פעילים.</div>')
    + '</section>';

  html += '<div class="agc-acts">'
    + (g.slug ? '<a class="ui-btn ui-btn--secondary" href="/agency?slug=' + esc(encodeURIComponent(g.slug))
        + '" target="_blank" rel="noopener" aria-label="הדף של המשרד באתר, נפתח בלשונית חדשה">הדף באתר</a>' : '')
    + '<button type="button" class="ui-btn ui-btn--secondary" data-agc-goto="accCsm">הטמעה</button>'
    + '<button type="button" class="ui-btn ui-btn--secondary" data-agc-goto="accSubscriptions">מנויים ושדרוגים</button>'
    + '</div>';

  document.getElementById('agcBody').innerHTML = html;
}

async function openAgencyCard(agencyId){
  const dlg = document.getElementById('agcDialog');
  const body = document.getElementById('agcBody');
  if (!dlg || !body || !agencyId) return;
  const seq = ++agcSeq;
  document.getElementById('agcTitle').textContent = 'משרד';
  body.innerHTML = '<div class="empty-state">טוען…</div>';
  if (!dlg.open) dlg.showModal();

  const { data, error } = await sb.rpc('admin_agency_card', { p_agency_id: agencyId });
  if (seq !== agcSeq) return;   // נפתח משרד אחר בינתיים
  if (error){
    body.innerHTML = '<div class="empty-state">' + esc(
      (error.code === 'PGRST202' || error.code === '42883')
        ? 'כרטיס המשרד עוד לא קיים במסד - המיגרציה 20280522090000_admin_agency_card.sql טרם רצה.'
        : 'שגיאה בטעינת המשרד: ' + heErr(error)) + '</div>';
    return;
  }
  if (!data){
    body.innerHTML = '<div class="empty-state">המשרד לא נמצא. ייתכן שנמחק.</div>';
    return;
  }
  agcRender(data);
}

(function wireAgencyCard(){
  const dlg = document.getElementById('agcDialog');
  if (!dlg) return;
  document.getElementById('agcClose').addEventListener('click', () => dlg.close());
  // לחיצה על הרקע סוגרת, כמו ב"מה חדש"
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  document.getElementById('agcBody').addEventListener('click', e => {
    const go = e.target.closest('[data-agc-goto]');
    if (!go) return;
    dlg.close();
    gotoSection(go.dataset.agcGoto);
  });
})();
