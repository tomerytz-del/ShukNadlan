/* ==========================================================================
   "נכסים" - מסך אחד לנכסים שלי ולנכסים ששותפו איתי
   --------------------------------------------------------------------------
   שלב 5 בעיצוב מחדש (סעיפים 3.13-3.16; docs/properties-unified.md). מה שכאן
   הוא מה שנוסף מעל הרשימות הקיימות, ולא מנוע חדש:

     · שתי הלשוניות - "הנכסים שלי" ו"שיתופים" (propOwnerTab). ‏accSharedWithMe
       הפך לכינוי של accProperties + הלשונית השנייה (ACC_ALIAS), כדי שקישורים
       מהתראות שכבר נשלחו ומ-notification-push ימשיכו לעבוד
     · "דורש תשומת לב" - צ'יפים עם מונים מעל הרשימה (PR_SMART). הערך נשמר
       בשדה הנסתר #propSmartFilter, שהוא עוד פקד ב-PROP_FILTER_IDS
     · עסקאות באזור ומידע תכנוני, ממולאים מכתובת הנכס (prOpenDeals, prOpenPlanning)
     · החלון "שליחה ללקוח/ה" (openPropertySend)
     · בלשונית השיתופים: התאמה ללקוחות שלי, חדשים מהשבוע, וסימנייה לשמירה
       (property_bookmarks, 20270713090000). שני אלה נטענים רק כשהלשונית
       נפתחת בפעם הראשונה, כדי לא להוסיף בקשות לכניסה ל-CRM

   הסינון, הכרטיס והפעולות עצמם נשארו ב-assets/crm.js. הקובץ נטען לפני
   crm.js; הפונקציות נקראות רק אחרי שהוא רץ.
   ========================================================================== */

/* ---------- כינויים לקטגוריות שאוחדו ---------- */
const ACC_ALIAS = {
  accSharedWithMe: { acc:'accProperties', tab:'shared' },
};
function accAliasTarget(id){ return ACC_ALIAS[id] ? ACC_ALIAS[id].acc : id; }
function accResolve(id){
  const a = ACC_ALIAS[id];
  if (!a) return id;
  propOwnerTab(a.tab);
  return a.acc;
}

/* ---------- שתי הלשוניות ---------- */
let prOwner = 'mine';

function propOwnerTab(tab){
  if (tab !== 'mine' && tab !== 'shared') return;
  prOwner = tab;
  document.querySelectorAll('[data-pr-owner]').forEach(b => {
    const on = b.dataset.prOwner === tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  const mine = document.getElementById('prMinePane');
  const shared = document.getElementById('prSharedPane');
  if (mine) mine.hidden = tab !== 'mine';
  if (shared) shared.hidden = tab !== 'shared';
  if (tab === 'shared') prEnsureSharedExtras();
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-pr-owner]');
  if (b) propOwnerTab(b.dataset.prOwner);
});
document.addEventListener('keydown', e => {
  const b = e.target.closest('[data-pr-owner]');
  if (!b || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
  e.preventDefault();
  const next = b.dataset.prOwner === 'mine' ? 'shared' : 'mine';
  propOwnerTab(e.key === 'Home' ? 'mine' : e.key === 'End' ? 'shared' : next);
  document.querySelector(`[data-pr-owner="${prOwner}"]`).focus();
});

function prSyncOwnerSubs(){
  const mineSub = document.getElementById('prMineSub');
  if (mineSub && typeof myPropertyRows !== 'undefined'){
    const live = myPropertyRows.filter(p => p.status === 'active').length;
    const arch = myPropertyRows.filter(p => p.status === 'archived').length;
    mineSub.textContent = myPropertyRows.length
      ? [`${live} מפורסמים`, arch ? `${arch} בארכיון` : ''].filter(Boolean).join(' · ')
      : myPropertyAgentId ? 'עוד אין נכסים' : '';   // לפני שהרשימה נטענה לא יודעים
  }
  const sharedSub = document.getElementById('prSharedSub');
  if (sharedSub && typeof sharedWithMeRows !== 'undefined'){
    const n = sharedWithMeRows.length;
    sharedSub.textContent = n === 1 ? 'נכס אחד שקיבלת' : `${n} נכסים שקיבלת`;
  }
}

/* ---------- "דורש תשומת לב" ----------
   warn: צהוב - מה שדורש פעולה. צ'יפ בלי נכסים לא מוצג (סעיף 2.1: בלי מונה
   כשאין מה לעשות), חוץ מזה שנבחר - אחרת אי אפשר היה לבטל אותו. */
const PR_SMART = [
  { key:'today',   label:'עלו היום',        warn:false,
    test:p => p.status === 'active' && propertyDaysOnMarket(p) === 0 },
  { key:'stale14', label:'14+ ימים בשוק',   warn:true,
    test:p => p.status === 'active' && (propertyDaysOnMarket(p) ?? 0) >= 14 },
  { key:'nophoto', label:'בלי תמונות',      warn:true,
    test:p => p.status === 'active' && !propertyHasImage(p) },
  { key:'excl',    label:'בלעדיות מסתיימת', warn:true,
    test:p => { const d = exclusivityDaysLeft(p); return d !== null && d <= PR_EXCL_SOON_DAYS; } },
  // נכסים שירדו מהאתר עד לחתימה. לפי ההיקף שעל המסך, כך שמנהל/ת רואה את של המשרד
  { key:'negotiation', label:'במשא ומתן',  warn:false,
    test:p => propertyInNegotiation(p) },
  { key:'archive', label:'בארכיון',          warn:false,
    test:p => p.status === 'archived' },
];
// "מסתיימת" - שבועיים, כמו "תוקף נגמר בקרוב" (agent_reminder_expiry_days)
const PR_EXCL_SOON_DAYS = 14;

function prSmartTest(p, key){
  const s = PR_SMART.find(x => x.key === key);
  return !s || s.test(p);
}

function prRenderSmart(){
  const box = document.getElementById('prSmart');
  const input = document.getElementById('propSmartFilter');
  if (!box || !input) return;
  const cur = input.value;
  // לפי ההיקף שעל המסך: שלי, או נכסי המשרד שמנהל/ת בחר/ה (propScopeRows)
  const rows = typeof propScopeRows === 'function' ? propScopeRows() : [];
  const chips = PR_SMART.map(s => ({ s, n: rows.filter(s.test).length }))
    .filter(c => c.n || c.s.key === cur);
  box.hidden = !chips.length;
  box.innerHTML = chips.map(({ s, n }) =>
    `<button type="button" class="ui-chip" data-pr-smart="${s.key}" aria-pressed="${s.key === cur}">`
    + `${escapeHtml(s.label)} <span class="ui-chip-n${s.warn && n ? ' is-warn' : ''}">${n}</span></button>`).join('');
}

document.addEventListener('click', e => {
  const chip = e.target.closest('[data-pr-smart]');
  if (!chip) return;
  const input = document.getElementById('propSmartFilter');
  input.value = input.value === chip.dataset.prSmart ? '' : chip.dataset.prSmart;
  /* "בארכיון" מראה את מה שבארכיון גם כשבורר הסטטוס מסנן אחרת */
  if (input.value === 'archive' || input.value === 'negotiation') document.getElementById('propStatusFilter').value = '';
  renderPropertiesFromTop();
});

/* ---------- אייקון הסוג בשורה ---------- */
const PR_ICONS = {
  office:   'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2',
  apt:      'M4 21V4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v17M2 21h20M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2',
  house:    'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  industry: 'M2 20h20M4 20V10l5 3V10l5 3V6h6v14',
  shop:     'M3 9l1.5-5h15L21 9M4 9v11h16V9M9 20v-6h6v6',
  land:     'M3 20h18M5 20l4-8 3 5 2-3 5 6',
};
function prTypeIcon(p){
  const t = String(p.property_type || '');
  const key = /משרד/.test(t) ? 'office'
    : /תעשי|מחסן|לוגיסט/.test(t) ? 'industry'
    : /חנו|מסחר/.test(t) ? 'shop'
    : /קרקע|מגרש|חקלא/.test(t) ? 'land'
    : /בית|קוטג|וילה|דו.?משפ|משק/.test(t) ? 'house'
    : 'apt';
  return `<span class="pr-thumb" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${PR_ICONS[key]}"></path></svg></span>`;
}

/* תגית המצב בשורה: עלה היום (ירוק) / X ימים בשוק / 14+ (צהוב) / בארכיון
   (אפור). סטטוס אחר (ירד מפרסום, נמכר, ממתין לאישור רישיון) - בשמו. */
function prStatusPill(p){
  if (p.status === 'archived') return '<span class="pr-st is-off">בארכיון</span>';
  if (typeof propertyHeldForLicense === 'function' && propertyHeldForLicense(p))
    return `<span class="pr-st is-stale">${escapeHtml(propertyStatusLabel(p))}</span>`;
  if (p.status !== 'active') return `<span class="pr-st is-off">${escapeHtml(propertyStatusLabel(p))}</span>`;
  const d = propertyDaysOnMarket(p);
  if (d === null) return `<span class="pr-st">${escapeHtml(propertyStatusLabel(p))}</span>`;
  if (d === 0) return '<span class="pr-st is-new">עלה היום</span>';
  const text = d === 1 ? 'יום אחד בשוק' : `${d} ימים בשוק`;
  return `<span class="pr-st${d >= 14 ? ' is-stale' : ''}">${text}</span>`;
}

/* ---------- עסקאות ומידע תכנוני לנכס (הקבוצה "נתוני שוק ותכנון" בכרטיס) ---------- */
function prSetVal(id, v){
  const el = document.getElementById(id);
  if (el) el.value = v == null ? '' : String(v);
}

function prOpenDeals(p){
  prSetVal('mdCity', p.city);
  prSetVal('mdStreet', p.street);
  prSetVal('mdHouseNum', p.house_number);
  const type = document.getElementById('mdType');
  if (type) type.value = [...type.options].some(o => o.value && o.value === p.property_type) ? p.property_type : '';
  gotoSection('accDealsLookup', null, { scrollTo:'#mdResults' });
  document.getElementById('mdLookupBtn')?.click();
}

function prOpenPlanning(p, planning){
  if (planning && typeof renderPlanningResult === 'function'){
    renderPlanningResult(planning, p.city);
    gotoSection('accPlanning', null, { scrollTo:'#planResultPanel' });
    return;
  }
  prSetVal('planCity', p.city);
  if (typeof refreshStreetOptions === 'function') refreshStreetOptions();
  prSetVal('planStreet', p.street);
  prSetVal('planHouseNum', p.house_number);
  prSetVal('planGush', '');
  prSetVal('planHelka', '');
  gotoSection('accPlanning', null, { scrollTo:'#planResultPanel' });
  document.getElementById('planLookupBtn')?.click();
}

/* ---------- "שליחה ללקוח/ה" ----------
   מה שדף הנכס הציבורי מציע ב"שיתוף", מתוך הכרטיס ובקול של היועץ/ת. הקישור הוא
   הקצר (‏/p/<מספר>), והתמונה והכותרת בתצוגה המקדימה מגיעות מ-og-tags.
   הנוסח נבנה מהשדות ולא מ-title: הכותרת נכתבת ביד ועלולה לשאת מספר בית.
   הטלפונים של הלקוחות המתאימים נקראים רק כאן, בפתיחה, ולא עם כל הרשימה. */
function propertySendUrl(p, source){
  const utm = source ? `utm_source=${source}&utm_medium=share&utm_campaign=agent_share` : '';
  return p.listing_number
    ? 'https://shuknadlan.co.il/p/' + encodeURIComponent(p.listing_number) + (utm ? '?' + utm : '')
    : 'https://shuknadlan.co.il/property?id=' + encodeURIComponent(p.id) + (utm ? '&' + utm : '');
}
function propertySendParts(p){
  const rooms = Number(p.rooms) > 0 ? ' ' + plural(Number(p.rooms), 'חדר אחד', 'חדרים') : '';
  // השכונה המשויכת קודם, כמו בדף הנכס: ‏sales_area הוא טקסט חופשי ולפעמים סותר אותה
  const hood = (allNeighborhoods || []).find(n => n.id === p.neighborhood_id && !n.is_planned);
  const where = [...new Set([hood ? hood.name : p.sales_area, p.city].map(v => String(v || '').trim()).filter(Boolean))].join(', ');
  const price = propPriceMissingHtml(p) ? '' : `${shekel(p.price)} ${propPriceNote(p)}`.trim();
  const kind = (p.property_type || 'נכס') + rooms, deal = p.deal_type === 'rent' ? 'להשכרה' : 'למכירה';
  return { what: `${kind} ${deal}`, kind, deal, where, price };
}
function propertySendHead(p){
  const { what, where, price } = propertySendParts(p);
  return [what, where, price].filter(Boolean).join(' · ');
}
function propertySendText(p, source, name){
  const first = String(name || '').trim().split(/\s+/)[0];
  return [`היי${first ? ' ' + first : ''}, זה נכס שחשבתי שיתאים לך:`, propertySendHead(p), propertySendUrl(p, source)].join('\n');
}

/* שני דברים בלבד: למי לשלוח (לקוחות מהקובץ, ואנשי הקשר של הטלפון כשהדפדפן מרשה),
   וכפתור "שיתוף" אחד שפותח את כל הדרכים. מדבקת ה-QR אינה כאן: היא להדפסה לשלט. */
async function openPropertySend(p, matched){
  try { await ensureNeighborhoodsLoaded(); } catch (e) {}
  document.getElementById('propSendDialog')?.remove();   // אחרי ההמתנה: גם לחיצה כפולה פותחת חלון אחד
  const dlg = document.createElement('dialog');
  dlg.id = 'propSendDialog';
  dlg.className = 'ps-dialog';
  dlg.setAttribute('aria-labelledby', 'psTitle');
  const clients = (matched || []).slice();   // {id, name, score, phone}; phone חסר = עוד נטען
  const picked = [];                         // אנשי קשר מהטלפון. לא נשמרים בשום מקום
  // ‏Contact Picker - אנדרואיד בכרום. באייפון ובמחשב אין, ושם נשארים החיפוש והשיתוף
  const canPick = !!navigator.contacts && 'ContactsManager' in window;
  const enc = src => encodeURIComponent(propertySendText(p, src));
  const url = src => encodeURIComponent(propertySendUrl(p, src));
  const way = (label, icon, attrs, cls) =>
    `<a class="ps-way ${cls || ''}" data-share ${attrs} target="_blank" rel="noopener noreferrer"><span>${cardIconSvg(icon)}</span>${label}</a>`;
  const act = (label, icon, name) =>
    `<button type="button" class="ps-way" data-ps="${name}"><span>${cardIconSvg(icon)}</span>${label}</button>`;
  const ways = [
    way('וואטסאפ', 'chat', `href="https://wa.me/?text=${enc('whatsapp')}"`, 'ps-wa'),
    way('הודעת SMS', 'phone', `href="sms:?&body=${enc('sms')}"`),
    way('מייל', 'mail', `href="mailto:?subject=${encodeURIComponent(propertySendHead(p))}&body=${enc('email')}"`),
    way('פייסבוק', 'facebook', `href="https://www.facebook.com/sharer/sharer.php?u=${url('facebook')}"`),
    act('העתקת קישור', 'copy', 'copy'),
    navigator.share ? act('עוד אפליקציות', 'dots', 'more') : '',
  ].join('');
  const pickBtn = canPick
    ? `<button type="button" class="ps-main" data-ps="pick">${cardIconSvg('person')}אנשי קשר</button>` : '';
  dlg.innerHTML = `
    <div class="ps-head"><h2 id="psTitle" tabindex="-1">שליחה ללקוח/ה</h2>
      <button type="button" class="ps-close" data-ps="close" aria-label="סגירה">${cardIconSvg('close')}</button></div>
    <div class="ps-body">
      <div class="ps-msg"><p>היי, זה נכס שחשבתי שיתאים לך:</p><p><b>${escapeHtml(propertySendHead(p))}</b></p>
        <p class="ps-url"><bdi dir="ltr">${escapeHtml(propertySendUrl(p).replace('https://', ''))}</bdi></p></div>
      <div class="ps-mains">${pickBtn}
        <button type="button" class="ps-main ps-main-share" data-ps="share" aria-expanded="false" aria-controls="psWays">${cardIconSvg('share')}שיתוף</button></div>
      <div class="ps-ways" id="psWays" hidden>${ways}</div>
      <div class="ps-people"><div class="ps-picked"></div>
      <input type="search" class="ps-search" placeholder="חיפוש בקובץ הלקוחות שלך" aria-label="חיפוש בקובץ הלקוחות שלך" autocomplete="off">
      <h3 class="ps-list-title"></h3><div class="ps-clients" aria-live="polite"></div></div>
    </div>`;
  document.body.appendChild(dlg);

  const search = dlg.querySelector('.ps-search');
  const rowsHtml = list => list.map(c => propertySendRow(p, c)).join('');
  const drawClients = ()=>{
    const q = search.value.trim();
    const list = q ? propertySendSearch(q) : clients;
    dlg.querySelector('.ps-list-title').textContent = q ? (list.length ? 'מקובץ הלקוחות' : 'לא נמצאו לקוחות בשם או בטלפון הזה')
      : list.length ? 'לקוחות שהנכס מתאים להם' : '';
    dlg.querySelector('.ps-clients').innerHTML = rowsHtml(list);
  };
  search.addEventListener('input', drawClients);
  // דרכי השיתוף או רשימת האנשים, לא שתיהן: יחד הן גבוהות ממסך של טלפון
  const showWays = open => {
    dlg.querySelector('.ps-ways').hidden = !open;
    dlg.querySelector('.ps-people').hidden = open;
    revealIn(dlg.querySelector(open ? '.ps-ways' : '.ps-people'));
    dlg.querySelector('[data-ps=share]').setAttribute('aria-expanded', String(open));
  };
  removeOnClose(dlg);
  dlg.addEventListener('click', async e => {
    if (e.target === dlg){ dlg.close(); return; }
    const btn = e.target.closest('[data-ps]');
    if (!btn) return;
    const what = btn.dataset.ps;
    if (what === 'share'){
      showWays(dlg.querySelector('.ps-ways').hidden);
      return;
    }
    if (what === 'more'){
      try { await navigator.share({ text: propertySendText(p, 'app') }); } catch (err) {}
      return;
    }
    if (what === 'pick'){
      // הבחירה מגיעה אחרי המתנה, ושם פתיחת חלון נחסמת. לכן שורה עם כפתור שליחה ולא מעבר אוטומטי
      let rows = [];
      try { await crmNeed('contacts'); rows = await ContactImport.pick(true); } catch (err) {}
      rows.forEach(c => { if (!picked.some(x => x.phone === c.phone && x.name === c.name)) picked.push({ name:c.name, phone:c.phone || '' }); });
      showWays(false);
      if (picked.length) dlg.querySelector('.ps-picked').innerHTML = '<h3>מאנשי הקשר</h3>' + rowsHtml(picked);
      return;
    }
    // החלון נסגר לפני השאר: ‏showToast יושב מתחת ל-<dialog> פתוח
    dlg.close();
    if (what === 'copy'){
      const link = propertySendUrl(p);
      try { await navigator.clipboard.writeText(link); showToast('הקישור לדף הנכס הועתק'); }
      catch (err) { prompt('הקישור לדף הנכס:', link); }
    } else if (what === 'client') openMatchedClient(btn.dataset.client);
  });
  drawClients();
  dlg.showModal();
  dlg.querySelector('#psTitle').focus();
  // מראש, כדי שהלחיצה על אנשי הקשר לא תחכה לקובץ ותאבד את ההרשאה של הלחיצה
  if (canPick) crmNeed('contacts').catch(()=>{});
  if (clients.length) propertySendPhones(clients).then(drawClients);
  if (!clientRows.length && clientsListReady) Promise.resolve(clientsListReady()).then(drawClients, ()=>{});
}

function propertySendSearch(q){
  const digitsOf = v => String(v || '').replace(/\D/g, '');
  const local = v => digitsOf(v).replace(/^(00)?972/, '0').replace(/^00/, '');
  const raw = digitsOf(q);
  // קידומת ישראל לבדה מתאימה כמעט לכולם, ולכן אינה חיפוש. רצף קצר עלול להיות אמצע של מספר, ואינו מנורמל
  const byPhone = raw.length > 2 && !/^(00)?972\d{0,2}$/.test(raw);
  const full = /^\s*(\+|00)/.test(q) || raw.length > 7 ? local(q) : raw;
  return clientRows.filter(c => c.status !== 'closed' && (String(c.full_name || '').includes(q)
      || (byPhone && (local(c.phone).includes(full) || digitsOf(c.phone).includes(raw)))))
    .slice(0, 8).map(c => ({ id:c.id, name:c.full_name, phone:c.phone || '' }));
}

function propertySendRow(p, c){
  const name = escapeHtml(c.name || 'איש קשר');
  const wa = c.phone ? waLink(c.phone) : '';
  const label = c.id ? `<button type="button" class="ps-name" data-ps="client" data-client="${escapeHtml(c.id)}" title="פתיחת כרטיס הלקוח/ה">${name}</button>`
    : `<span class="ps-name">${name}</span>`;
  const score = c.score ? `<span class="ps-score">התאמה ${escapeHtml(String(c.score))}%</span>` : '';
  const go = wa ? `<a data-share href="${escapeHtml(wa + '?text=' + encodeURIComponent(propertySendText(p, 'whatsapp', c.name)))}" target="_blank" rel="noopener noreferrer" aria-label="שליחה בוואטסאפ ל${name}">שליחה</a>`
    : c.phone === undefined ? '' : `<small>${c.phone === null ? 'הטלפון לא נטען' : 'אין טלפון'}</small>`;
  return `<div class="ps-client">${label}${score}<span class="ps-go">${go}</span></div>`;
}

/* ---------- "פוסט לרשתות שלי" ----------
   פוסט מוכן לפרופיל האישי של היועץ/ת. ‏Meta אינה מאפשרת לאתר לפרסם בפרופיל אישי או
   למלא בו טקסט, ולכן: הטקסט מועתק באותה לחיצה, והתמונות עוברות בתפריט השיתוף של
   הטלפון. הפרסום בדפים של שוק נדל״ן הוא מסלול אחר (docs/facebook-auto-publish.md). */
function propertyPostText(p){
  const { kind, deal, where, price } = propertySendParts(p);
  const city = String(p.city || '').trim();
  const lead = String(p.post_text || p.marketing_description || '').trim();
  const size = Number(p.size_sqm) > 0 ? ` · ${Number(p.size_sqm).toLocaleString('he-IL')} מ״ר` : '';
  // חוק המתווכים: שם ומספר רישיון בכל פרסום
  const me = currentAgent || {};
  const license = me.license_number ? `רישיון תיווך ${me.license_number}` : '';
  const contact = [[me.display_name, license].filter(Boolean).join(', '), window.currentAgency?.name, me.phone].filter(Boolean).join(' · ');
  // הקישור בלי utm: כאן הוא טקסט שהגולשים קוראים
  // סוג העסקה קודם לכול: ברשת רואים רק את תחילת הפוסט, עד "עוד"
  return [`🏠 ${deal}${city ? ` ב${city}` : ''}: ${kind}${size}`, '', lead || null, lead ? '' : null, where && `📍 ${where}`, price && `💰 ${price}`, '',
    contact && `לפרטים: ${contact}`, `👇 כל התמונות והפרטים: ${propertySendUrl(p)}`]
    .filter(line => line === '' || line).join('\n').replace(/[\u2013\u2014]/g, '-');
}

/* עד שש תמונות כ-JPEG ברוחב 1440: חלק מהאפליקציות דוחות webp. תמונה שלא נטענה מדולגת */
async function propertyPostFiles(p){
  const urls = [...new Set([p.marketing_image, ...(p.images || [])].filter(Boolean))].slice(0, 6);
  const files = await Promise.all(urls.map(async (url, i) => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const bmp = await createImageBitmap(await res.blob());
      const scale = Math.min(1, 1440 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .88));
      return blob && new File([blob], `property-${p.listing_number || 'photo'}-${i + 1}.jpg`, { type:'image/jpeg' });
    } catch (e) { return null; }
  }));
  return files.filter(Boolean);
}

async function openPropertyPost(p){
  try { await ensureNeighborhoodsLoaded(); } catch (e) {}
  document.getElementById('propPostDialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'propPostDialog';
  dlg.className = 'ps-dialog';
  dlg.setAttribute('aria-labelledby', 'ppTitle');
  let files = [];
  const probe = new File(['x'], 'x.jpg', { type:'image/jpeg' });
  const hasPhotos = !!(p.marketing_image || (p.images || []).length);
  // באפליקציה navigator.share מוחלף בגרסה בלי קבצים (mobile/www/native-bridge.js)
  const inApp = !!window.Capacitor?.isNativePlatform?.();
  const canFiles = hasPhotos && !inApp && !!navigator.share && !!navigator.canShare && navigator.canShare({ files:[probe] });
  const siteOnly = Array.isArray(p.publish_channels) && p.publish_channels.length && !p.publish_channels.includes('social');
  const fb = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(propertySendUrl(p, 'facebook'));
  const mainBtn = canFiles
    ? `<button type="button" class="ps-main" data-pp="share" disabled>${cardIconSvg('share')}<span>מכין את התמונות…</span></button>` : '';
  const warn = siteOnly ? '<p class="ps-note ps-warn">יעד הפרסום של הנכס אינו כולל רשתות. כדאי לוודא מול הבעלים לפני שמפרסמים.</p>' : '';
  const noLicense = currentAgent?.license_number ? ''
    : '<p class="ps-note ps-warn">אין מספר רישיון תיווך בפרופיל שלך, ולכן הוא חסר בפוסט. חוק המתווכים דורש שם ומספר רישיון בכל פרסום - הוסיפו אותו לפני שמפרסמים.</p>';
  const noText = p.post_text || p.marketing_description ? ''
    : '<p class="ps-note">לנכס אין עדיין נוסח שיווקי, ולכן הפוסט בנוי מהנתונים בלבד. אפשר להוסיף משפט פתיחה.</p>';
  const stale = p.marketing_description_stale
    ? '<p class="ps-note ps-warn">נתוני הנכס השתנו מאז שהנוסח נכתב. כדאי לעבור על הטקסט לפני הפרסום.</p>' : '';
  dlg.innerHTML = `
    <div class="ps-head"><h2 id="ppTitle" tabindex="-1">פוסט לרשתות שלי</h2>
      <button type="button" class="ps-close" data-pp="close" aria-label="סגירה">${cardIconSvg('close')}</button></div>
    <div class="ps-body">
      ${noLicense}${warn}${stale}${noText}
      <textarea class="ps-post" rows="8" aria-label="טקסט הפוסט"></textarea>
      <div class="ps-mains">${mainBtn}
        <button type="button" class="ps-main ps-main-share" data-pp="ways" aria-expanded="false" aria-controls="ppWays">${cardIconSvg('share')}${canFiles ? 'עוד דרכים' : 'שיתוף'}</button></div>
      <p class="ps-note" role="status"></p>
      <div class="ps-ways" id="ppWays" hidden>
        <a class="ps-way" data-share data-pp="fb" href="${fb}" target="_blank" rel="noopener noreferrer"><span>${cardIconSvg('facebook')}</span>פייסבוק, עם קישור</a>
        <a class="ps-way ps-wa" data-share data-pp="wa" href="https://wa.me/?text=" target="_blank" rel="noopener noreferrer"><span>${cardIconSvg('chat')}</span>קבוצת וואטסאפ</a>
        <button type="button" class="ps-way" data-pp="copy"><span>${cardIconSvg('copy')}</span>העתקת הטקסט</button>
      </div>
    </div>`;
  const text = dlg.querySelector('.ps-post');
  text.value = propertyPostText(p);
  const status = dlg.querySelector('[role=status]');
  status.textContent = 'הטקסט מועתק לבד. בפייסבוק ובאינסטגרם מדביקים אותו בפוסט.';
  const showWays = open => {
    const box = dlg.querySelector('.ps-ways');
    box.hidden = !open;
    dlg.querySelector('[data-pp=ways]').setAttribute('aria-expanded', String(open));
    if (open){ box.scrollIntoView({ block:'nearest' }); revealIn(box); }
  };
  // הכתובת מעודכנת תמיד ולא בלחיצה: האפליקציה קוראת את ה-href לפני המאזין של החלון
  const wa = dlg.querySelector('[data-pp=wa]');
  const syncWa = () => { wa.href = 'https://wa.me/?text=' + encodeURIComponent(text.value); };
  text.addEventListener('input', syncWa);
  syncWa();
  // בלי await לפני הפתיחה או השיתוף: המתנה מאבדת את ההרשאה של הלחיצה
  const copy = () => {
    const fail = () => { text.focus(); text.select(); status.textContent = 'ההעתקה נחסמה. הטקסט מסומן, אפשר להעתיק אותו ביד.'; };
    try { navigator.clipboard.writeText(text.value).then(() => { status.textContent = 'הטקסט הועתק. נשאר להדביק אותו בפוסט.'; }, fail); }
    catch (e) { fail(); }
  };
  document.body.appendChild(dlg);
  removeOnClose(dlg);
  dlg.addEventListener('click', async e => {
    const btn = e.target.closest('[data-pp]');
    if (!btn) return;
    const what = btn.dataset.pp;
    if (what === 'close') dlg.close();
    else if (what === 'ways'){
      showWays(dlg.querySelector('.ps-ways').hidden);
    } else if (what === 'wa') return;   // הקישור נפתח מעצמו
    else if (what === 'share'){
      copy();
      try { await navigator.share({ files, text: text.value }); }
      catch (err) {
        if (err?.name === 'AbortError') return;
        status.textContent = 'השיתוף לא נפתח. אפשר לפרסם עם הכפתורים שלמטה.';
        showWays(true);
      }
    } else copy();   // ‏fb: הקישור נפתח מעצמו
  });
  dlg.showModal();
  dlg.querySelector('#ppTitle').focus();
  if (!canFiles) return;
  // מראש, מאותה סיבה: השיתוף חייב לצאת ישר מהלחיצה
  files = await propertyPostFiles(p);
  const main = dlg.querySelector('[data-pp=share]');
  if (files.length && navigator.canShare({ files })){
    main.disabled = false;
    main.querySelector('span').textContent = files.length > 1 ? `פרסום עם ${files.length} תמונות` : 'פרסום עם התמונה';
  } else main.remove();
}

async function propertySendPhones(clients){
  const { data, error } = await sb.from('agent_clients').select('id, phone').in('id', clients.map(c => c.id));
  const phones = new Map((data || []).map(r => [r.id, r.phone]));
  clients.forEach((c, i) => { clients[i] = { ...c, phone: error ? null : phones.get(c.id) || '' }; });
}

/* ---------- שיתופים: התאמות, סימניות ---------- */
let sharedMatchedClients = {};   // property_id → הלקוחות שלי שהנכס מתאים להם [{id,name,score}], מהציון הגבוה לנמוך
let prBookmarks = new Set();     // property_id
let prBookmarksReady = false;    // הטבלה קיימת (המיגרציה רצה)
let prSharedExtrasP = null;

/* נטען בפתיחה הראשונה של הלשונית, ושוב אחרי "רענון" */
function prEnsureSharedExtras(force){
  if (prSharedExtrasP && !force) return prSharedExtrasP;
  prSharedExtrasP = prLoadSharedExtras().then(() => {
    if (typeof renderSharedWithMe === 'function') renderSharedWithMe();
  });
  return prSharedExtrasP;
}

async function prLoadSharedExtras(){
  if (typeof sb === 'undefined' || !currentAgent) return;
  // בלי כפולים: נכס שנמצא בשתי מנות היה מחזיר כל לקוח/ה פעמיים
  const ids = [...new Set((typeof sharedWithMeRows !== 'undefined' ? sharedWithMeRows : []).map(r => r.property_id).filter(Boolean))];
  const chunks = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const [bm, ...matchRes] = await Promise.all([
    sb.from('property_bookmarks').select('property_id'),
    ...chunks.map(c => sb.from('client_match_alerts')
      .select('property_id, client_id, score, agent_clients(full_name, status)')
      .in('property_id', c).neq('status', 'dismissed')),
  ]);
  prBookmarksReady = !bm.error;
  prBookmarks = new Set((bm.data || []).map(r => r.property_id));
  sharedMatchedClients = groupMatchedClients(matchRes.flatMap(r => r.data || []));
  prSyncPartnersSub();
}

const PR_MARK_SVG = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>';

/* הסימנייה ליד כותרת השורה (buildSharedTab) */
function prAddBookmark(el, r){
  if (!prBookmarksReady || !r.property_id) return;
  const on = prBookmarks.has(r.property_id);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pr-mark';
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', (on ? 'הסרה מהשמורים: ' : 'שמירה: ') + propertyTabAddress(r));
  btn.innerHTML = PR_MARK_SVG;
  btn.addEventListener('click', () => prToggleBookmark(r, btn));
  el.classList.add('has-mark');
  el.querySelector('.prop-tab-head').insertAdjacentElement('afterend', btn);
}

async function prToggleBookmark(r, btn){
  const id = r.property_id;
  const on = !prBookmarks.has(id);
  btn.disabled = true;
  const { error } = on
    ? await sb.from('property_bookmarks').insert({ agent_id: currentAgent.id, property_id: id })
    : await sb.from('property_bookmarks').delete().eq('agent_id', currentAgent.id).eq('property_id', id);
  btn.disabled = false;
  if (error && !(on && /duplicate|23505/.test(error.message || error.code || ''))){
    showToast('השמירה נכשלה: ' + heErr(error));
    return;
  }
  if (on) prBookmarks.add(id); else prBookmarks.delete(id);
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', (on ? 'הסרה מהשמורים: ' : 'שמירה: ') + propertyTabAddress(r));
  // הרשימה מסוננת לפי "שמורים"? נכס שהוסר יוצא ממנה
  renderSharedWithMe();
}

/* "32 מתוך 32 משרדים" - כשרשימת משרדי השת"פ כבר נטענה (loadSharePartners) */
function prSyncPartnersSub(){
  const el = document.getElementById('prPartnersSub');
  if (!el || typeof sharePartnerAgencies === 'undefined' || !sharePartnerAgencies.length) return;
  const total = sharePartnerAgencies.length;
  const on = total - sharePartnerAgencies.filter(a => shareExcludedIds.has(a.id)).length;
  el.textContent = `${on} מתוך ${total} משרדים · אפשר להוסיף ולהסיר`;
}

/* קיבוץ לפי תאריך השיתוף (3.14) */
function prSharedGroup(ts){
  const t = ts ? new Date(ts).getTime() : NaN;
  if (!Number.isFinite(t)) return 'קודם';
  const days = (Date.now() - t) / 86400000;
  if (days < 1) return 'היום';
  if (days < 7) return 'השבוע';
  if (days < 31) return 'החודש';
  return 'קודם';
}
