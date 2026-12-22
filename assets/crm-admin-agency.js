/* ==========================================================================
   כרטיס משרד אחד למנהל/ת הפלטפורמה (docs/admin-redesign/v2-plan.md, "כרטיס
   משרד אחד"; docs/admin-navigation.md, "כרטיס משרד")
   --------------------------------------------------------------------------
   עד 22.12.2026 מה שידוע על משרד היה מפוזר בחמישה מסכים (מצבת, הטמעה,
   מנויים, למה מוחקים, הדף הציבורי), ולחיצה על משרד בחיפוש פתחה רק את הדף
   הציבורי. ‏openAgencyCard(id) פותחת חלון אחד מ-admin_agency_card
   (20280522110000): האם המשרד באוויר, הסוכנים עם המסלול, הרישיון, הכניסה
   האחרונה ושלב ההטמעה, והמספרים של נכסים ולידים.

   **הכרטיס לקריאה בלבד.** כל פעולה (שינוי מסלול, אישור רישיון, שיחת הטמעה)
   נשארת במסך שלה, עם הרישום ביומן שכבר יש לו - מכאן רק מקשרים אליו. ובלי
   טלפון, מייל ות.ז.: ה-RPC אינו מחזיר אותם.

   נטען בקבוצה adminAgency (assets/crm-lazy.js, עם csm בשביל CSM_STAGES),
   ונפתח דרך openAgencyCardLazy (crm.js). משתמש בגלובלים של crm.js (sb, esc,
   heErr, gotoSection, Tiers, srchDate, opsAgo, admTile) רק בזמן קריאה.
   ========================================================================== */

let agcSeq = 0;

/* כניסה אחרונה: "לפני 3 ימים" (opsAgo), ומעל חודש - התאריך עצמו */
function agcAgo(v){
  const t = v ? new Date(v).getTime() : NaN;
  if (isNaN(t)) return 'לא נכנס/ה';
  const min = (Date.now() - t) / 60000;
  return min < 31 * 1440 ? opsAgo(min) : srchDate(v);
}

function agcTierText(a){
  const name = a.tier && window.Tiers ? Tiers.label(a.tier) : (a.tier || '');
  if (!name) return '';
  if (a.promo_ends_at && new Date(a.promo_ends_at) > new Date()) return name + ' בהטבת השקה עד ' + srchDate(a.promo_ends_at);
  if (a.paid_until) return name + ' משולם עד ' + srchDate(a.paid_until);
  return name;
}

function agcAgentHtml(a){
  const stage = a.stage && (CSM_STAGES.find(s => s.key === a.stage) || {}).label;
  const tags = [
    a.role === 'manager' ? '<span class="ui-tag">מנהל/ת</span>' : '',
    a.license_ok ? '' : '<span class="ui-tag ui-tag--urgent">רישיון לא אומת</span>',
    a.onboarding_done ? '<span class="ui-tag ui-tag--ok">סיים/ה את מדריך ההתחלה</span>' : '',
  ].join('');
  const meta = [
    agcTierText(a),
    (Number(a.active_listings) || 0) + ' מודעות פעילות',
    'כניסה אחרונה: ' + agcAgo(a.last_login_at),
    'הצטרף/ה ' + srchDate(a.joined_at),
    stage ? 'הטמעה: ' + stage : '',
  ].filter(Boolean).join(' · ');
  const label = a.name || 'סוכן/ת';
  return '<div class="agc-agent"><div class="agc-agent-head">'
    + (a.slug ? '<a href="/agent?slug=' + esc(encodeURIComponent(a.slug)) + '" target="_blank" rel="noopener"'
        + ' aria-label="' + esc(label + ' - הדף באתר, נפתח בלשונית חדשה') + '">' + esc(label) + '</a>'
      : '<b>' + esc(label) + '</b>')
    + tags + '</div><div class="agc-agent-meta">' + esc(meta) + '</div></div>';
}

function agcRender(card, body){
  const g = card.agency || {};
  const agents = Array.isArray(card.agents) ? card.agents : [];
  const props = card.properties || {};

  const status = g.is_demo ? '<span class="ui-tag">משרד הדגמה</span>'
    : g.live ? '<span class="ui-tag ui-tag--ok">באוויר</span>'
    : '<span class="ui-tag ui-tag--urgent">לא באוויר</span>';
  const sub = [g.city, g.created_at ? 'נפתח ' + srchDate(g.created_at) : ''].filter(Boolean).map(esc).join(' · ');
  const noLicense = agents.filter(a => !a.license_ok).length;

  body.innerHTML = '<p class="agc-sub">' + status + (sub ? '<span>' + sub + '</span>' : '') + '</p>'
    + '<div class="adm-tiles" id="agcTiles"></div>'
    + '<section class="agc-sec"><h3 class="ui-h3">הסוכנים' + (noLicense ? ' · ' + noLicense + ' בלי רישיון מאומת' : '') + '</h3>'
    + (agents.length ? agents.map(agcAgentHtml).join('') : '<div class="empty-state">אין במשרד סוכנים פעילים.</div>')
    + '</section>'
    + '<div class="agc-acts">'
    + (g.slug ? '<a class="ui-btn ui-btn--secondary" href="/agency?slug=' + esc(encodeURIComponent(g.slug))
        + '" target="_blank" rel="noopener" aria-label="הדף של המשרד באתר, נפתח בלשונית חדשה">הדף באתר</a>' : '')
    + '<button type="button" class="ui-btn ui-btn--secondary" data-agc-goto="accCsm">הטמעה</button>'
    + '<button type="button" class="ui-btn ui-btn--secondary" data-agc-goto="accSubscriptions">מנויים ושדרוגים</button>'
    + '</div>';
  body.querySelector('#agcTiles').append(
    admTile(agents.length === 1 ? 'סוכן/ת פעיל/ה' : 'סוכנים פעילים', admInt(agents.length)),
    admTile('מודעות פעילות', admInt(props.active)),
    admTile('נכסים במערכת', admInt(props.total)),
    admTile('לידים ב-30 יום', admInt(card.leads_30d)));
}

async function openAgencyCard(agencyId){
  const dlg = document.getElementById('agcDialog');
  const body = document.getElementById('agcBody');
  const title = document.getElementById('agcTitle');
  if (!dlg || !body || !title || !agencyId) return;
  const seq = ++agcSeq;
  title.textContent = 'משרד';
  body.innerHTML = '<div class="empty-state">טוען…</div>';
  if (!dlg.open) dlg.showModal();

  const { data, error } = await sb.rpc('admin_agency_card', { p_agency_id: agencyId });
  if (seq !== agcSeq) return;   // נפתח משרד אחר בינתיים
  if (error){
    body.innerHTML = '<div class="empty-state">' + esc(
      (error.code === 'PGRST202' || error.code === '42883')
        ? 'כרטיס המשרד עוד לא קיים במסד - המיגרציה 20280522110000_admin_agency_card.sql טרם רצה.'
        : 'שגיאה בטעינת המשרד: ' + heErr(error)) + '</div>';
    return;
  }
  if (!data){
    body.innerHTML = '<div class="empty-state">המשרד לא נמצא. ייתכן שנמחק.</div>';
    return;
  }
  title.textContent = (data.agency && data.agency.name) || 'משרד';
  agcRender(data, body);
}

(function wireAgencyCard(){
  const dlg = document.getElementById('agcDialog');
  if (!dlg) return;
  document.getElementById('agcClose').addEventListener('click', () => dlg.close());
  // לחיצה על הרקע סוגרת רק כשגם הלחיצה התחילה שם, כמו ב"מה חדש"
  // (crm-whats-new.js): גרירת סימון טקסט שמשתחררת על הרקע אינה סגירה
  let downOnBackdrop = false;
  dlg.addEventListener('mousedown', e => { downOnBackdrop = e.target === dlg; });
  dlg.addEventListener('click', e => { if (e.target === dlg && downOnBackdrop) dlg.close(); });
  document.getElementById('agcBody').addEventListener('click', e => {
    const go = e.target.closest('[data-agc-goto]');
    if (!go) return;
    dlg.close();
    gotoSection(go.dataset.agcGoto);
  });
})();
