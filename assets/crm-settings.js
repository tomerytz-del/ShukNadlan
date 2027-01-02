/* ==========================================================================
   "ההגדרות שלי" ו"התראות והודעות"
   --------------------------------------------------------------------------
   שלב 2 בעיצוב מחדש (docs/handoff/crm-settings-redesign/HANDOFF.md, סעיפים
   3.1 ו-3.6; docs/crm-settings.md). שני המסכים בנויים מערכת הרכיבים
   (assets/crm-ui.js) ואין בהם שום מסד חדש - אותן שלוש טבלאות:

     agent_lead_preferences        - העדפות לידים מבעלי נכסים
     agent_notification_preferences - הפעמון והוואטסאפ לכל סוג התראה
     agent_reminder_preferences    - שעות השקט, הימים השקטים וסיכום התזכורות

   ‏**שעות השקט נערכות בשני מקומות** - בחלק המקופל של "ההגדרות שלי" ובראש
   "התראות והודעות" - ולכן הן עורך אחד (quietEditorHtml) עם שני מופעים. כל
   שמירה מעדכנת את reminderPrefs ומציירת מחדש את המופע השני, אם אין בו שינוי
   שלא נשמר.

   ‏**מה כבר לא כאן:** תיבות הסימון של שני הטפסים הישנים (‏prefsForm,
   ‏notifPrefsForm). הטעינה נשארה ב-crm.js (loadNotifPrefs, loadReminders),
   והיא קוראת ל-renderNotifPrefs ול-renderReminderPrefs שמוגדרות כאן.

   הקובץ נטען לפני assets/crm.js; הפונקציות נקראות רק אחרי שהוא רץ.
   ========================================================================== */

const SET_ICONS = {
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
};
function setIcon(name, size = 20){
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SET_ICONS[name] || ''}</svg>`;
}

function setHour(h){ return String(h).padStart(2, '0') + ':00'; }

/* ==========================================================================
   הפרופיל: שבע הבדיקות של "הפרופיל מלא ב-X%" (סעיף 3.4)
   ========================================================================== */
function profileChecks(agent){
  const a = agent || {};
  const markets = Array.isArray(a.service_markets) ? a.service_markets.length > 0 : !!(a.service_area || '').trim();
  return [
    { key:'photo',       label:'תמונת פרופיל', done: !!a.photo_url },
    { key:'license',     label:'רישיון תיווך',  done: !!String(a.license_number || '').trim() },
    { key:'bio',         label:'תיאור מקצועי',  done: !!String(a.bio || '').trim() },
    { key:'markets',     label:'אזור פעילות',   done: markets },
    { key:'specialties', label:'תחומי התמחות',  done: Array.isArray(a.specialties) && a.specialties.length > 0 },
    { key:'gallery',     label:'תמונות בגלריה', done: Array.isArray(a.gallery) && a.gallery.some(g => g && g.url) },
    { key:'gender',      label:'לשון פנייה',    done: !!a.gender },
  ];
}

function renderSettingsProfile(){
  const el = document.getElementById('setProfileCard');
  if (!el || !currentAgent) return;
  const checks = profileChecks(currentAgent);
  const missing = checks.filter(c => !c.done).map(c => c.label);
  const pct = Math.round((checks.length - missing.length) / checks.length * 100);
  const name = currentAgent.display_name || '';
  const img = currentAgent.photo_url
    ? `<img class="set-profile-img" src="${escapeHtml(currentAgent.photo_url)}" alt="" style="object-position:${escapeHtml(photoPositionCss(parsePhotoPosition(currentAgent.photo_position)))}">`
    : `<span class="set-profile-img is-empty" aria-hidden="true">${escapeHtml(name.trim().charAt(0))}</span>`;
  el.innerHTML = img
    + `<span class="set-profile-main">`
    +   `<span class="set-profile-top"><span class="set-profile-name">הדף שלי באתר</span><span class="ui-muted">מה שלקוחות רואים בדף שלך</span></span>`
    +   `<span class="set-bar" role="progressbar" aria-label="מילוי הפרופיל" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></span>`
    +   `<span class="set-profile-state${missing.length ? ' is-warn' : ''}">`
    +     (missing.length ? `מלא ב-${pct}% · חסר: ${escapeHtml(missing.join(', '))}` : 'הפרופיל מלא')
    +   `</span>`
    + `</span>`
    + `<span class="ui-btn" aria-hidden="true">${missing.length ? 'להשלמת הפרופיל' : 'לפרופיל'}</span>`;
}

/* ==========================================================================
   אריחי המצב: מספרים, יומן Google, ארנק, גבריאלה. כל אחד קישור לקטגוריה שלו, ומוצג
   רק כשהקטגוריה גלויה לסוכן/ת הזה/זו (navAccVisible)
   ========================================================================== */
let setTilesHtml = '';
function renderSettingsTiles(){
  const el = document.getElementById('setTiles');
  if (!el || !currentAgent) return;
  const tiles = [];

  if (navAccVisible('accLines')){
    const lines = (typeof lineRows !== 'undefined' ? lineRows : []).filter(l => l.active);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const calls = (typeof callRows !== 'undefined' ? callRows : []).filter(c => new Date(c.created_at) >= monthStart).length;
    tiles.push({ acc:'accLines', icon:'phone', tone:'accent', label:'מספרים וירטואליים',
      value: lines.length
        ? `${plural(lines.length, 'מספר אחד', 'מספרים')} · ${plural(calls, 'שיחה אחת', 'שיחות')} החודש`
        : 'עוד אין מספר' });
  }

  if (navAccVisible('accGcal')){
    const c = agendaGcal;
    const on = c && c.status === 'active';
    const synced = on && c.last_sync_at ? ' · סונכרן ' + new Date(c.last_sync_at).toLocaleString('he-IL', { day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit' }) : '';
    tiles.push({ acc:'accGcal', icon:'calendar', tone: on ? 'ok' : c && c.status === 'error' ? 'warn' : 'accent', label:'יומן Google',
      value: on ? 'מחובר' + synced : c && c.status === 'error' ? 'החיבור נותק'
        : c === undefined ? 'למצב החיבור' : 'לא מחובר' });
  }

  if (navAccVisible('accWallet')){
    const balance = Number(currentAgent.credit_balance) || 0;
    // צהוב כשהיתרה לא מכסה חודש של מספר וירטואלי - השירות שיורד מהארנק כל חודש
    const low = balance < priceOf('phone_line_monthly_price', 89);
    tiles.push({ acc:'accWallet', icon:'wallet', tone: low ? 'warn' : 'accent', label:'הארנק שלי',
      value: shekelShort(balance) + (low ? ' · כדאי לטעון' : '') });
  }

  // הדרך לעדכן את המספר, מאז ש"גבריאלה" בתפריט פותחת שיחה ולא את הכרטיס
  if (navAccVisible('accWhatsapp')){
    const phone = String(currentAgent.phone || '').trim();
    tiles.push({ acc:'accWhatsapp', icon:'chat', tone: phone ? 'ok' : 'warn', label:'המספר שלי מול גבריאלה',
      value: phone || 'חסר מספר וואטסאפ' });
  }

  const html = tiles.map(t =>
    `<button type="button" class="set-tile" data-goto="${t.acc}">`
    + `<span class="set-tile-ico is-${t.tone}">${setIcon(t.icon)}</span>`
    + `<span class="set-tile-text"><span class="set-tile-label">${escapeHtml(t.label)}</span>`
    + `<span class="set-tile-value${t.tone === 'accent' ? '' : ' is-' + t.tone}">${escapeHtml(t.value)}</span></span>`
    + `</button>`).join('');
  // נקראת גם מכל שינוי מונה (refreshNavCounts): בלי שינוי לא בונים, כדי לא לאבד מיקוד
  if (setTilesHtml !== html) el.innerHTML = setTilesHtml = html;
  el.hidden = !tiles.length;
}

/* ניהול המשרד - שורות קישור עם מצב. "חסר תיאור" נלקח מטופס המיתוג, שכבר
   נטען למנהל/ת (brandingState) */
function renderSettingsManage(){
  const box = document.getElementById('setManage');
  const rowsEl = document.getElementById('setManageRows');
  if (!box || !rowsEl) return;
  const isManager = !!(currentAgent && currentAgent.role === 'manager');
  const desc = document.getElementById('brDescription');
  const noAbout = typeof brandingState !== 'undefined' && brandingState && desc && !desc.value.trim();
  const rows = [
    { acc:'accBranding', title:'דף המשרד', sub: noAbout ? 'חסר תיאור "על המשרד"' : 'לוגו, תיאור, צבעים וגלריה', warn: noAbout },
    { acc:'accTeam', title:'צוותים וסוכנים', sub:'הסוכנים במשרד, צוותים ותפקידים' },
    { acc:'accOfficeCalls', title:'שיחות המשרד', sub:'השיחות במספרים של כל הסוכנים' },
    { acc:'accSharePartners', title:'משרדי שיתוף פעולה', sub:'עם אילו משרדים הנכסים שלכם משותפים' },
  ].filter(r => navAccVisible(r.acc));
  box.hidden = !isManager || !rows.length;
  rowsEl.innerHTML = rows.map(r =>
    `<button type="button" class="ui-row-link" data-goto="${r.acc}">`
    + `<span><span class="ui-row-title">${escapeHtml(r.title)}</span><span class="ui-row-sub${r.warn ? ' is-warn' : ''}">${escapeHtml(r.sub)}</span></span>`
    + `<span class="ui-muted">${setIcon('back', 18)}</span></button>`).join('');
}

/* כל "ההגדרות שלי" - בפתיחת הקטגוריה, כי הנתונים של האריחים (שיחות, יומן,
   ארנק) נטענים במקומות אחרים ובזמנים אחרים, ומה שמוצג צריך להיות העדכני */
function renderSettingsHub(){
  ensureSettingsMounted();
  renderSettingsProfile();
  renderSettingsTiles();
  renderSettingsManage();
  syncQuietSummaries();
  syncNotifScreen();
}
document.getElementById('accPrefs').addEventListener('toggle', e => {
  if (e.target.open) renderSettingsHub();
});
/* הקריאה כשהקטגוריה כבר פתוחה יושבת בסוף הקובץ: כאן let settingsMounted
   עוד לא רץ, וקריאה עכשיו זורקת ReferenceError וקוטעת את שאר הקובץ. */

/* ==========================================================================
   העדפות לידים מבעלי נכסים (agent_lead_preferences)
   ========================================================================== */
/* ‏'מסחרי' הוא מה שאשף בעלי הנכסים שולח לנכס מסחרי (משרד, חנות, מחסן...),
   וסוג המשנה נכנס לפרטי הנכס שבליד. בלי הצ'יפ הזה ליד מסחרי לא היה
   מתאים לאף סוכן/ת. מי שעוסק/ת במסחרי מקבל/ת אותו מטריגר במסד
   (‏_commercial_lead_prefs_apply, 20270807090000) - ושם יש עותק של הרשימה,
   בשורת ברירת המחדל. */
const LEAD_PREF_TYPES = [['דירה', 'דירה'], ['בית פרטי', 'בית פרטי'], ['דירת גן', 'דירת גן'], ['מגרש', 'מגרש'], ['מסחרי', 'מסחרי']];
const LEAD_PREF_DEALS = [['sale', 'מכירה'], ['rent', 'השכרה']];
/* שלוש הקבוצות לפי שני הדגלים שכבר במסד (neighborhoods.is_industrial,
   ‏is_planned). שכונה שהיא גם וגם - בתעשייה, כי זה מה שמבדיל אותה ללקוח/ה */
const LEAD_HOOD_GROUPS = [
  { key:'res',  title:'שכונות מגורים' },
  { key:'ind',  title:'אזורי תעשייה ומסחר' },
  { key:'plan', title:'שכונות בתכנון' },
];
function leadHoodGroup(n){ return n.is_industrial ? 'ind' : n.is_planned ? 'plan' : 'res'; }

let leadPrefsRow = null;        // השורה במסד, או null כשעוד לא הוגדרו העדפות
let leadPrefsBar = null;
let leadPrefsAutoOpened = false;
let leadPrefsLoaded = false;   // השאילתה הסתיימה. לפני כן שמירה הייתה דורסת שורה אמיתית בטופס ריק

async function loadPreferences(agentId){
  await loadAllNeighborhoods();
  const { data, error } = await sb
    .from('agent_lead_preferences')
    .select('preferred_neighborhoods, preferred_property_types, preferred_deal_types, active')
    .eq('agent_id', agentId)
    .maybeSingle();
  leadPrefsLoaded = !error;
  leadPrefsRow = error ? null : (data || null);
  renderLeadPrefs();
}

function leadPrefsState(){
  return {
    hoods: uiChipValues(document.getElementById('setHoodGroups')).sort(),
    types: uiChipValues(document.getElementById('setTypes')).sort(),
    deals: uiChipValues(document.getElementById('setDeals')).sort(),
  };
}

function renderLeadPrefs(){
  ensureSettingsMounted();
  const prefsBody = document.getElementById('setLeadPrefsBody');
  if (prefsBody && leadPrefsLoaded) {
    var gave = prefsBody.querySelector('[data-prefs-gave-up]');
    if (gave) gave.remove();
  }
  if (prefsBody) {
    if (leadPrefsLoaded) prefsBody.removeAttribute('data-ui-lock');
    else prefsBody.setAttribute('data-ui-lock', '');
  }
  const groupsEl = document.getElementById('setHoodGroups');
  if (!groupsEl) return;
  const row = leadPrefsRow;
  const sel = new Set(row ? row.preferred_neighborhoods || [] : []);

  /* השכונות בשוק של הסוכן/ת, ושכונה שכבר נבחרה ואינה בשוק (בחירה ישנה)
     נשארת - כדי ששמירה לא תמחק אותה בשקט. בשוק של כמה ערים השם נושא את
     העיר, כי "מרכז העיר" קיים בכמה מהן. */
  const list = marketNeighborhoods();
  const extra = allNeighborhoods.filter(n => sel.has(n.id) && !list.includes(n));
  const all = [...list, ...extra];
  const multiCity = new Set(all.map(n => n.city || '')).size > 1;
  groupsEl.innerHTML = LEAD_HOOD_GROUPS.map(g => {
    const items = all.filter(n => leadHoodGroup(n) === g.key);
    if (!items.length) return '';
    return `<div class="set-hood-group" data-hood-group="${g.key}">`
      + `<div class="set-group-head"><span class="set-group-title" id="setHoodG-${g.key}">${escapeHtml(g.title)}</span>`
      + `<span class="set-group-n" data-hood-n></span><span class="set-group-line" aria-hidden="true"></span>`
      + `<button type="button" class="ui-link" data-hood-all></button></div>`
      + `<div class="ui-chips" role="group" aria-labelledby="setHoodG-${g.key}">`
      + items.map(n => uiChip(multiCity && n.city ? `${n.name} · ${n.city}` : n.name, { value:n.id, on: sel.has(n.id) })).join('')
      + `</div></div>`;
  }).join('') || '<p class="ui-hint"><span>עוד אין שכונות באזור שלך. כתבו לנו דרך "עזרה" ונוסיף.</span></p>';

  const types = new Set(row ? row.preferred_property_types || [] : []);
  document.getElementById('setTypes').innerHTML = LEAD_PREF_TYPES.map(([v, l]) => uiChip(l, { value:v, on: types.has(v) })).join('');
  const deals = new Set(row ? row.preferred_deal_types || [] : []);
  document.getElementById('setDeals').innerHTML = LEAD_PREF_DEALS.map(([v, l]) => uiChip(l, { value:v, on: deals.has(v) })).join('');

  // בלי שורה הלידים לא מגיעים בכלל, ולכן המתג מוצג דלוק - זה מה שיישמר
  document.getElementById('setOwnerSwitch').setAttribute('aria-pressed', String(row ? row.active : true));
  const hours = priceOf('owner_lead_exclusivity_hours', 12);
  document.getElementById('setLeadInfoText').innerHTML =
    `כשבעלי נכס שמוכרים או משכירים משאירים פרטים באזור ובסוג שסימנת, מגיעה התראה ויש לך <strong>${escapeHtml(hours)} שעות בלעדיות</strong> ליצור איתם קשר. `
    + 'לידים מאזורים וסוגים שלא סומנו לא יגיעו אליך.';

  if (!leadPrefsBar){
    leadPrefsBar = uiSaveBar(document.getElementById('setLeadPrefsBody'), {
      read: leadPrefsState,
      apply: s => {
        uiSetChips(document.getElementById('setHoodGroups'), s.hoods);
        uiSetChips(document.getElementById('setTypes'), s.types);
        uiSetChips(document.getElementById('setDeals'), s.deals);
        syncLeadPrefsUi();
      },
      save: saveLeadPrefs,
      labels: { clean:'כל ההעדפות שמורות' },
    });
  }
  leadPrefsBar.setBaseline();
  if (leadPrefsBar.refresh) leadPrefsBar.refresh();
  syncLeadPrefsUi();

  // מי שעוד לא הגדיר/ה העדפות - החלק נפתח מעצמו, פעם אחת
  if (!row && !leadPrefsAutoOpened){
    leadPrefsAutoOpened = true;
    uiFoldOpen('setLeadPrefs');
  }
}

/* המונים, "בחירת הכל / ניקוי", שורת הסיכום, התגית והבאנר - מהמצב שעל המסך */
function syncLeadPrefsUi(){
  const groupsEl = document.getElementById('setHoodGroups');
  if (!groupsEl) return;
  groupsEl.querySelectorAll('[data-hood-group]').forEach(g => {
    const chips = g.querySelectorAll('[data-ui-chip]');
    const on = g.querySelectorAll('[data-ui-chip][aria-pressed="true"]').length;
    g.querySelector('[data-hood-n]').textContent = `${on}/${chips.length}`;
    g.querySelector('[data-hood-all]').textContent = on === chips.length ? 'ניקוי' : 'בחירת הכל';
  });
  const s = leadPrefsState();
  const hoodTotal = groupsEl.querySelectorAll('[data-ui-chip]').length;
  document.getElementById('setHoodCount').innerHTML = `נבחרו <strong>${s.hoods.length}</strong> מתוך ${hoodTotal}`;
  document.getElementById('setTypesCount').textContent = `${s.types.length} מתוך ${LEAD_PREF_TYPES.length}`;
  document.getElementById('setDealsCount').textContent = `${s.deals.length} מתוך ${LEAD_PREF_DEALS.length}`;
  document.getElementById('setLeadSummary').textContent = leadPrefsSummary(s);

  const active = document.getElementById('setOwnerSwitch').getAttribute('aria-pressed') === 'true';
  const tag = document.getElementById('setOwnerTag');
  const unset = !leadPrefsRow;
  tag.className = 'ui-tag ' + (unset ? 'ui-tag--warn' : active ? 'ui-tag--ok' : '');
  tag.textContent = unset ? 'לא הוגדר' : active ? 'פעיל' : 'כבוי';
  document.getElementById('setLeadPaused').hidden = active;
  document.getElementById('setLeadInfo').hidden = !active;
  accSetCount('accPrefs', unset ? 'להגדרה' : '');
  syncLeadPrefsLink();
}

function leadPrefsSummary(s){
  const deal = s.deals.length === 2 ? 'מכירה והשכרה'
    : s.deals.length === 1 ? (s.deals[0] === 'sale' ? 'מכירה בלבד' : 'השכרה בלבד') : 'בלי סוג עסקה';
  return `${plural(s.hoods.length, 'שכונה אחת', 'שכונות')} · ${plural(s.types.length, 'סוג נכס אחד', 'סוגי נכס')} · ${deal}`;
}

async function saveLeadPrefs(s){
  if (!leadPrefsLoaded) {
    if (window.crmGaveUp && window.crmGaveUp('settings')) {
      throw new Error('ההעדפות לא נטענו. רעננו את הדף ונסו שוב.');
    }
    throw new Error('ההעדפות עדיין נטענות. נסו שוב בעוד רגע.');
  }
  if (!currentAgent) throw new Error('not_ready');
  const active = document.getElementById('setOwnerSwitch').getAttribute('aria-pressed') === 'true';
  const { error } = await sb.from('agent_lead_preferences').upsert({
    agent_id: currentAgent.id,
    preferred_neighborhoods: s.hoods,
    preferred_property_types: s.types,
    preferred_deal_types: s.deals,
    active,
    updated_at: new Date().toISOString(),
  }, { onConflict:'agent_id' });
  if (error) throw error;
  leadPrefsRow = { preferred_neighborhoods: s.hoods, preferred_property_types: s.types, preferred_deal_types: s.deals, active };
  syncLeadPrefsUi();
  // צעד "העדפות לידים" במדריך ההתחלה נסגר בשמירה הזו
  if (window.crmNeed) { try { await crmNeed('onboarding'); } catch (e) {} }
  if (typeof refreshOnboarding === 'function') refreshOnboarding();
}

/* המתג בכותרת נשמר מיד ועובד גם כשהחלק סגור. מי שעוד אין לו/ה שורה -
   המתג רק משנה את מה שיישמר בפס השמירה, כי שורה בלי אזורים אינה העדפה */
async function setOwnerLeadsActive(sw){
  syncLeadPrefsUi();
  if (!leadPrefsRow || !currentAgent) return;
  const on = sw.getAttribute('aria-pressed') === 'true';
  sw.disabled = true;
  const { error } = await sb.from('agent_lead_preferences')
    .update({ active: on, updated_at: new Date().toISOString() })
    .eq('agent_id', currentAgent.id)
    .select('agent_id');
  sw.disabled = false;
  if (error){
    sw.setAttribute('aria-pressed', String(!on));
    syncLeadPrefsUi();
    showToast(heErr(error));
    return;
  }
  leadPrefsRow.active = on;
  syncLeadPrefsUi();
  showToast(on ? 'לידים מבעלי נכסים הופעלו' : 'קבלת לידים מבעלי נכסים הושהתה');
}

(function wireLeadPrefs(){
  const body = document.getElementById('setLeadPrefsBody');
  body.addEventListener('input', syncLeadPrefsUi);
  body.addEventListener('click', e => {
    const all = e.target.closest('[data-hood-all]');
    if (!all) return;
    const group = all.closest('[data-hood-group]');
    const chips = group.querySelectorAll('[data-ui-chip]');
    const allOn = group.querySelectorAll('[data-ui-chip][aria-pressed="true"]').length === chips.length;
    chips.forEach(c => c.setAttribute('aria-pressed', String(!allOn)));
    all.dispatchEvent(new Event('input', { bubbles:true }));
  });
  // ‏input ולא click: הסימון עצמו כבר נעשה במאזין המואצל של crm-ui.js
  document.getElementById('setOwnerSwitch').addEventListener('input', e => setOwnerLeadsActive(e.currentTarget));
})();

/* קיצור דרך מ"הלידים שלי" (החלטה של תומר, 20.10.2026): ההגדרות עצמן נשארות
   ב"ההגדרות שלי", והקיצור פותח אותן שם */
function openLeadPrefs(){
  if (typeof openLeadPrefsSheet === 'function' && openLeadPrefsSheet('setLeadPrefs')) return;
  uiFoldOpen('setLeadPrefs');
  gotoSection('accPrefs', null, { scrollTo:'#setLeadPrefs' });
}

function syncLeadPrefsLink(){
  const sub = document.getElementById('leadPrefsLinkSub');
  if (!sub) return;
  // "הגדרות לידים" שבתחתית "הלידים שלי" (assets/crm-leads.js)
  if (typeof syncLeadsSettings === 'function') syncLeadsSettings();
  const row = leadPrefsRow;
  if (!row){
    sub.textContent = 'עוד לא הוגדרו, ולכן לידים מבעלי נכסים לא מגיעים אליך';
    sub.classList.add('is-warn');
    return;
  }
  sub.classList.toggle('is-warn', !row.active);
  sub.textContent = row.active
    ? 'פעיל · ' + leadPrefsSummary({
        hoods: row.preferred_neighborhoods || [], types: row.preferred_property_types || [], deals: row.preferred_deal_types || [] })
    : 'מושהה. ההגדרות נשמרות.';
}


/* ==========================================================================
   שעות השקט והימים השקטים - עורך אחד, שני מופעים ('set' ו-'np')
   ========================================================================== */
const QUIET_PREFIXES = ['set', 'np'];
const quietBars = {};

function quietEditorHtml(p){
  const opts = Array.from({ length:24 }, (_, h) => `<option value="${h}">${setHour(h)}</option>`).join('');
  const days = REMINDER_WEEKDAYS.map((name, d) =>
    `<button type="button" class="set-day" data-ui-chip data-value="${d}" aria-pressed="false" aria-label="יום ${escapeHtml(name)}">${escapeHtml(REMINDER_WEEKDAY_SHORT[d].replace('׳', ''))}</button>`).join('');
  return `<div class="set-quiet" id="${p}Quiet">`
    + `<div class="set-quiet-row">`
    +   `<div class="set-field"><label for="${p}QFrom">משעה</label><select class="set-select" id="${p}QFrom">${opts}</select></div>`
    +   `<div class="set-field"><label for="${p}QTo">עד שעה</label><select class="set-select" id="${p}QTo">${opts}</select></div>`
    +   `<div class="set-quiet-viz" aria-hidden="true">`
    +     `<div class="set-quiet-bar" dir="ltr" id="${p}QBar"></div>`
    +     `<div class="set-quiet-scale" dir="ltr"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>`
    +     `<div class="set-quiet-legend"><span><i class="is-quiet"></i><span id="${p}QLen"></span></span><span><i></i>התראות פעילות</span></div>`
    +   `</div>`
    + `</div>`
    + `<div class="set-field"><span class="set-field-label" id="${p}QDaysLabel">ימי שקט</span>`
    +   `<div class="set-days" id="${p}QDays" role="group" aria-labelledby="${p}QDaysLabel">${days}</div></div>`
    + `<p class="ui-hint"><span>בימים המסומנים לא נשלחות הודעות כל היום. בשאר הימים - רק בשעות השקט.</span>`
    + `<span>הפעמון בדשבורד ותזכורות לפגישות מהיומן לא מושפעים.</span></p>`
    + `</div>`;
}

function quietRead(p){
  const from = document.getElementById(p + 'QFrom');
  if (!from) return null;
  return {
    from: Number(from.value),
    to: Number(document.getElementById(p + 'QTo').value),
    days: uiChipValues(document.getElementById(p + 'QDays')).map(Number).sort((a, b) => a - b),
  };
}

function quietApply(p, q){
  const from = document.getElementById(p + 'QFrom');
  if (!from) return;
  from.value = String(q.from);
  document.getElementById(p + 'QTo').value = String(q.to);
  uiSetChips(document.getElementById(p + 'QDays'), q.days);
  quietPaint(p);
}

/* הפס של 24 השעות: חלון השקט בנייבי, וחלון שחוצה חצות הוא שני קטעים */
function quietPaint(p){
  const q = quietRead(p);
  const bar = document.getElementById(p + 'QBar');
  if (!q || !bar) return;
  const seg = (a, b) => `<span style="left:${a / 24 * 100}%;width:${(b - a) / 24 * 100}%"></span>`;
  bar.innerHTML = q.from === q.to ? ''
    : q.from < q.to ? seg(q.from, q.to) : seg(0, q.to) + seg(q.from, 24);
  const len = (q.to - q.from + 24) % 24;
  document.getElementById(p + 'QLen').textContent = len ? `שקט - ${len} שעות` : 'בלי שעות שקט';
}

function quietPrefs(){
  return { from: reminderPrefs.quiet_from_hour, to: reminderPrefs.quiet_to_hour, days: reminderPrefs.quiet_days.slice().sort((a, b) => a - b) };
}

function quietSummary(q){
  const hours = q.from === q.to ? 'בלי שעות שקט' : `שעות שקט ${setHour(q.from)}-${setHour(q.to)}`;
  const days = q.days.length ? 'ימי שקט: ' + q.days.map(d => REMINDER_WEEKDAY_SHORT[d]).join(', ') : 'בלי ימי שקט';
  return hours + ' · ' + days;
}

function syncQuietSummaries(){
  const el = document.getElementById('setQuietSummary');
  if (el) el.textContent = quietSummary(quietPrefs());
}

/* מצייר מחדש את המופעים מ-reminderPrefs. מופע עם שינוי שלא נשמר לא נדרס */
function renderQuietEditors(except){
  ensureSettingsMounted();
  QUIET_PREFIXES.forEach(p => {
    if (p === except) return;
    const bar = quietBars[p];
    if (bar && bar.isDirty()) return;
    quietApply(p, quietPrefs());
    if (bar) bar.setBaseline();
  });
  syncQuietSummaries();
}

let remindersReady = false;
function remindersNotReady(){
  return new Error('ההגדרות עוד נטענות. נסו שוב בעוד רגע.');
}

/* ההרכבה של שני העורכים ושל המאזינים - בפעם הראשונה שצריך אותם ולא בטעינת
   הקובץ: הם נשענים על REMINDER_WEEKDAYS ו-reminderPrefs, שמוגדרים ב-crm.js
   שנטען אחרי הקובץ הזה */
let settingsMounted = false;
function ensureSettingsMounted(){
  if (settingsMounted) return;
  settingsMounted = true;
  mountHubQuiet();
  wireNotifScreen();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureSettingsMounted);
else ensureSettingsMounted();

function mountHubQuiet(){
  const host = document.getElementById('setQuietEditor');
  host.innerHTML = quietEditorHtml('set');
  host.addEventListener('input', () => quietPaint('set'));
  host.addEventListener('change', () => quietPaint('set'));
  quietApply('set', quietPrefs());
  // רק שלושת שדות השקט: שאר השורה (ערוצים, תדירות) נשמרת ב"התראות והודעות"
  quietBars.set = uiSaveBar(document.getElementById('setQuietBody'), {
    read: () => quietRead('set'),
    apply: q => quietApply('set', q),
    save: async q => {
      if (!remindersReady || !currentAgent) throw remindersNotReady();
      const { error } = await sb.from('agent_reminder_preferences').upsert({
        agent_id: currentAgent.id,
        quiet_from_hour: q.from, quiet_to_hour: q.to, quiet_days: q.days,
        updated_at: new Date().toISOString(),
      }, { onConflict:'agent_id' });
      if (error) throw error;
      Object.assign(reminderPrefs, { quiet_from_hour: q.from, quiet_to_hour: q.to, quiet_days: q.days });
      renderQuietEditors('set');
    },
    labels: { clean:'כל ההגדרות שמורות' },
  });
}

/* ==========================================================================
   התראות והודעות (סעיף 3.6)
   ========================================================================== */

/* חמש הקבוצות, והסדר בתוך כל אחת. סוג התראה חדש ב-NOTIF_TYPES שאינו רשום
   כאן נכנס לקבוצת העסקאות (או לניהול הפלטפורמה, אם הוא view:'admin') - כך
   הוא לא נעלם מהמסך גם אם שכחו להוסיף אותו */
const NOTIF_GROUPS = [
  { key:'leads',   title:'לידים ולקוחות', types:['new_lead', 'open_demand', 'scraped_lead_digest', 'showcase_meeting', 'showcase_activity', 'match_digest', 'retention_warning', 'client_match'] },
  { key:'agenda',  title:'יומן והמנטור', types:['agenda_reminder', 'coach_daily', '__reminders', 'onboarding_property', 'onboarding_client', 'onboarding_agreement', 'onboarding_lead', 'onboarding_license'] },
  { key:'deals',   title:'עסקאות, הסכמים ונכסים', types:['agreement_signed', 'deal_closed', 'marketing_copy', 'system', 'share_digest', 'listing_match', 'call_deleted_by_manager'] },
  { key:'reviews', title:'ביקורות', types:['review_new', 'review_request'] },
  { key:'admin',   title:'ניהול הפלטפורמה', admin:true, types:['review_alert', 'lead_unrouted', 'platform_signup', 'deal_data_gap', 'deal_sync_summary', 'access_review', 'security_alert', 'platform_upgrade', 'improvement_suggestion'] },
];
/* "רק דחוף" בוואטסאפ: אדם מחכה בצד השני, או שהשעה נקבעה מראש */
const NOTIF_URGENT = new Set(['new_lead', 'showcase_meeting', 'agenda_reminder', 'agreement_signed', 'lead_unrouted', 'security_alert']);
const NOTIF_FREQ = { match_digest:'3 פעמים ביום', coach_daily:'כל בוקר', scraped_lead_digest:'פעם ביום' };
const REMINDER_CADENCES = [['weekly', 'פעם בשבוע'], ['daily', 'עד פעם ביום'], ['off', 'כבוי']];

/* אותן חמש קבוצות כמו CADENCE_GROUPS. סוג לא ממופה הוא system_mentor. */
const NOTIF_CADENCE_GROUPS = [
  { id:'new_leads', title:'לידים חדשים', mode:'choices',
    choices:[['each','על כל ליד'],['daily','פעם ביום'],['thrice','3 פעמים ביום'],['off','ללא']],
    hint:'בלי התראה המענה איטי יותר, וליד בלי מענה עלול לעבור הלאה. הלידים גם בלשונית הלידים, בפעמון, ואצל גבריאלה.' },
  { id:'meetings', title:'פגישות וסיורים', mode:'locked', choices:[],
    hint:'יוצא תמיד, בלי בחירת קצב. גם ביומן במערכת.' },
  { id:'open_demand', title:'ביקוש פתוח', mode:'choices',
    choices:[['each','על כל פריט'],['daily','פעם ביום'],['thrice','3 פעמים ביום'],['off','ללא']],
    hint:'בלי התראה סוכנים מהירים יותר יתפסו את הביקוש. הוא גם בלשונית ביקוש פתוח, בפעמון, ואצל גבריאלה.' },
  { id:'matches', title:'התאמות', mode:'choices',
    choices:[['each','על כל התאמה'],['daily','פעם ביום'],['thrice','3 פעמים ביום'],['off','ללא']],
    hint:'בלי התראה מפסידים עסקאות שת״פ, ולקוחות שאהבו נכס מחכים. ההתאמות גם אצל הלקוחות ובפעמון.' },
  { id:'system_mentor', title:'מערכת ומנטור', mode:'digest',
    choices:[['digest','בסיכום היומי'],['off','רק בפעמון']],
    hint:'לא יוצא כוואטסאפ נפרד. אפשר לכלול בסיכום היומי, והוא תמיד בפעמון.' },
];
const NOTIF_CADENCE_GROUP_IDS = NOTIF_CADENCE_GROUPS.map(g => g.id);

/* אותו מיפוי כמו notif_cadence_group_map. סוג מוחרג הוא null.
   סוג אחר שלא ברשימה הוא system_mentor, כמו בפונקציה. */
const NOTIF_CADENCE_EXCLUDED = new Set([
  'ops_alert', 'security_alert', 'platform_signup', 'platform_upgrade',
  'deal_sync_summary', 'deal_data_gap', 'review_alert', 'lead_unrouted',
  'access_review', 'admin_overdue', 'market_nudge', 'budget_alert',
  'improvement_suggestion', 'email_intake', 'lead_entered', 'share_digest',
  'passkey_added',
]);
const NOTIF_CADENCE_TYPE_GROUP = {
  new_lead: 'new_leads',
  onboarding_lead: 'new_leads',
  agenda_reminder: 'meetings',
  agenda_daily: 'meetings',
  board_price_drop: 'matches',
  showcase_meeting: 'meetings',
  open_demand: 'open_demand',
  scraped_lead_digest: 'open_demand',
  listing_match: 'matches',
  client_match: 'matches',
  match_digest: 'matches',
  showcase_activity: 'matches',
  system: 'system_mentor',
  coach_daily: 'system_mentor',
  platform_coach: 'system_mentor',
  marketing_copy: 'system_mentor',
  review_request: 'system_mentor',
  agreement_signed: 'system_mentor',
  deal_closed: 'system_mentor',
  lead_prefs_default: 'system_mentor',
  onboarding_property: 'system_mentor',
  onboarding_client: 'system_mentor',
  onboarding_agreement: 'system_mentor',
  onboarding_license: 'system_mentor',
  review_new: 'system_mentor',
  lead_response_reminder: 'new_leads',
  lead_response_escalation: 'new_leads',
  leads_digest: 'new_leads',
  market_alert: 'system_mentor',
  collab_offer: 'system_mentor',
  exclusivity_taken: 'system_mentor',
  external_exclusivity: 'system_mentor',
  retention_warning: 'system_mentor',
  platform_broadcast: 'system_mentor',
  unpublished_nudge: 'system_mentor',
  negotiation_check: 'system_mentor',
  publish_ask_nudge: 'system_mentor',
  call_deleted_by_manager: 'system_mentor',
};

function cadenceGroupForType(type) {
  if (NOTIF_CADENCE_EXCLUDED.has(type)) return null;
  return NOTIF_CADENCE_TYPE_GROUP[type] || 'system_mentor';
}

/* מתג הסוג גובר. מעבר לקבוצה כבויה מכבה את המתגים שלה, ומעבר חזרה מדליק.
   סוג שמדליקים אחרי כיבוי הקבוצה נשאר דלוק. */
let cadenceChipSeen = null;

function readCadenceSelection() {
  const out = {};
  NOTIF_CADENCE_GROUPS.forEach(g => {
    if (g.mode === 'locked') return;
    const chips = document.getElementById('npCadenceChips-' + g.id);
    out[g.id] = chips ? (uiChipValues(chips)[0] || notifGroupCadence(g.id)) : notifGroupCadence(g.id);
  });
  return out;
}

function seedCadenceChips() {
  cadenceChipSeen = readCadenceSelection();
}

function applyCadenceGroupToTypeToggles() {
  if (!cadenceChipsVisible() || !cadenceChipSeen) return;
  const now = readCadenceSelection();
  Object.keys(now).forEach(id => {
    const prev = cadenceChipSeen[id];
    const selected = now[id];
    if (prev === selected) return;
    const turnOff = selected === 'off' && prev !== 'off';
    const turnOn = selected !== 'off' && prev === 'off';
    if (!turnOff && !turnOn) return;
    document.querySelectorAll('#npGroups .np2-row[data-type]').forEach(row => {
      if (cadenceGroupForType(row.dataset.type) !== id) return;
      const wa = row.querySelector('[data-np-wa]');
      const bell = row.querySelector('[data-np-bell]');
      if (!wa) return;
      if (turnOff) {
        if (!wa.disabled) wa.setAttribute('aria-pressed', 'false');
        return;
      }
      if (bell && bell.getAttribute('aria-pressed') === 'true' && assistantTierOk()) {
        wa.disabled = false;
        wa.setAttribute('aria-pressed', 'true');
      }
    });
  });
  cadenceChipSeen = now;
}

function notifGroupCadence(groupId) {
  const spec = NOTIF_CADENCE_GROUPS.find(g => g.id === groupId);
  if (!spec || spec.mode === 'locked') return 'each';
  const raw = notifWhatsappCadence && notifWhatsappCadence[groupId];
  if (spec.mode === 'digest') return raw === 'off' ? 'off' : 'digest';
  if (raw === 'each' || raw === 'daily' || raw === 'thrice' || raw === 'off') return raw;
  return 'each';
}

let notifCadenceFlag = false;
const cadenceOffArmed = new Set();

function cadenceChipsVisible() {
  return notifCadenceFlag === true && typeof assistantTierOk === 'function' && assistantTierOk();
}

function cadenceGroupsHtml() {
  if (!cadenceChipsVisible()) return '';
  return `<section class="np2-cadence" id="npCadenceGroups">`
    + `<p class="ui-hint">מתג של סוג אחד גובר על הקבוצה. קבוצה כבויה מכבה את הוואטסאפ של הסוגים שבה, וסוג שהמתג שלו דלוק יישלח בכל זאת.</p>`
    + NOTIF_CADENCE_GROUPS.map(g => {
      const current = notifGroupCadence(g.id);
      const chips = g.mode === 'locked' ? '' : `<div class="ui-chips" data-ui-single id="npCadenceChips-${g.id}" role="group" aria-labelledby="npCadLbl-${g.id}">`
        + g.choices.map(([v, l]) => uiChip(l, { value:v, on: v === current, icon:false })).join('')
        + `</div>`;
      const offYes = g.choices.some(([v]) => v === 'off')
        ? `<p class="ui-hint" data-cadence-off-box="${g.id}" hidden><button type="button" class="ui-btn ui-btn--secondary" data-cadence-off-yes="${g.id}">מאשר/ת, ללא התראות</button></p>`
        : '';
      return `<div class="np2-rem" id="npCadence-${g.id}" data-cadence-for="${g.id}">`
        + `<div class="set-field"><span class="set-field-label" id="npCadLbl-${g.id}">${escapeHtml(g.title)}</span>`
        + chips
        + `<p class="ui-hint">${escapeHtml(g.hint)}</p>`
        + offYes
        + `</div></div>`;
    }).join('')
    + `</section>`;
}

function syncCadenceOffConfirm() {
  document.querySelectorAll('[data-cadence-off-box]').forEach(box => {
    const id = box.getAttribute('data-cadence-off-box');
    const chips = document.getElementById('npCadenceChips-' + id);
    const selected = chips ? (uiChipValues(chips)[0] || '') : '';
    const saved = notifGroupCadence(id);
    box.hidden = !(selected === 'off' && saved !== 'off' && !cadenceOffArmed.has(id));
  });
}

/* קישור עם focus מצייר רק אחרי ששורת ההעדפות נטענה. ציור מוקדם מראה
   ברירות מחדל, ושמירה בחלון הזה נחסמת (notifPrefsReady) ואז נדרסת
   בציור שאחרי הטעינה. בלי focus אין המתנה: סימון ההגעה לא נחסם. */
function lockNotifScreen(on){
  const screen = document.getElementById('npScreen');
  if (!screen) return;
  if (on && !notifPrefsReady) screen.setAttribute('data-ui-lock', '');
  else screen.removeAttribute('data-ui-lock');
}

async function focusNotifCadence(focus) {
  let id = focus === 'lead_wa' || focus === 'cadence_new_lead' ? 'new_leads' : String(focus || '').replace(/^cadence_/, '');
  if (!NOTIF_CADENCE_GROUP_IDS.includes(id)) id = 'new_leads';
  lockNotifScreen(true);
  let pending = typeof notifPrefsLoad !== 'undefined' ? notifPrefsLoad : null;
  if (!pending && typeof notifPrefsWhenStarted === 'function') {
    // אין טעינה עדיין. מנעול בלי הבטחה נשאר לתמיד, אז משחררים עד שהיא מתחילה.
    lockNotifScreen(false);
    await notifPrefsWhenStarted();
    pending = typeof notifPrefsLoad !== 'undefined' ? notifPrefsLoad : null;
    lockNotifScreen(true);
  }
  if (pending && typeof pending.then === 'function') {
    try { await pending; } catch (e) { /* בלי השורה לא מציירים ברירת מחדל */ }
  }
  // כשל ראשון (crmNeed) נגמר בלי notifPrefsReady. המנעול נשאר עד הציור
  // של הניסיון הבא: renderNotifPrefs מוריד אותו.
  if (!notifPrefsReady) return;
  lockNotifScreen(false);
  const el = document.getElementById('npCadence-' + id);
  if (el && typeof scrollToTopOf === 'function') scrollToTopOf(el);
}

let notifPrefsReady = false;
let notifBar = null;
let notifOpenGroup = 'leads';

function notifGroupsVisible(){
  const types = notifVisibleTypes();
  const placed = new Set();
  const groups = NOTIF_GROUPS.map(g => {
    const rows = [];
    g.types.forEach(type => {
      if (type === '__reminders'){ rows.push({ reminders:true }); return; }
      const t = types.find(x => x.type === type);
      if (t){ rows.push(t); placed.add(type); }
    });
    return { ...g, rows };
  });
  types.filter(t => !placed.has(t.type)).forEach(t => {
    groups.find(g => g.key === (t.view === 'admin' ? 'admin' : 'deals')).rows.push(t);
  });
  return groups.filter(g => g.rows.some(r => !r.reminders) || g.rows.some(r => r.reminders));
}

function notifRowHtml(t){
  const muted = notifMutedTypes.includes(t.type);
  const tierOk = assistantTierOk();
  const tag = NOTIF_URGENT.has(t.type) ? '<span class="ui-tag ui-tag--urgent">דחוף</span>'
    : NOTIF_FREQ[t.type] ? `<span class="ui-tag">${escapeHtml(NOTIF_FREQ[t.type])}</span>` : '';
  return `<div class="np2-row" data-type="${escapeHtml(t.type)}">`
    + `<div class="np2-text"><div class="np2-title">${escapeHtml(t.title)}${tag}</div><div class="np2-sub">${escapeHtml(t.sub)}</div></div>`
    + `<div class="np2-ch">`
    +   `<button type="button" class="np2-ch-btn is-bell" data-np-bell aria-pressed="${!muted}" aria-label="${escapeHtml(t.title)} - בפעמון">${setIcon('bell')}</button>`
    +   `<button type="button" class="np2-ch-btn is-wa" data-np-wa aria-pressed="${!muted && notifWaOn(t)}" aria-label="${escapeHtml(t.title)} - בוואטסאפ"${muted || !tierOk ? ' disabled' : ''}>${setIcon('chat')}</button>`
    + `</div></div>`;
}

function reminderRowHtml(){
  const rp = reminderPrefs;
  const shown = reminderChannelsForScreen(rp.channels);
  const waOk = reminderWaAllowed();
  const kinds = REMINDER_KINDS.map(k =>
    `<div class="np2-kind"><div class="np2-text"><div class="np2-title" id="npKind-${escapeHtml(k.kind)}">${escapeHtml(k.title)}</div><div class="np2-sub">${escapeHtml(k.sub)}</div></div>`
    + `<button type="button" class="ui-switch" data-ui-switch data-kind="${escapeHtml(k.kind)}" aria-pressed="${!rp.muted_kinds.includes(k.kind)}" aria-labelledby="npKind-${escapeHtml(k.kind)}"></button></div>`).join('');
  const cadence = ['daily', 'weekly', 'off'].includes(rp.cadence) ? rp.cadence : 'weekly';
  const where = waOk ? 'בוואטסאפ או במייל, לא בפעמון.' : 'במייל, לא בפעמון.';
  const waChip = waOk ? uiChip('וואטסאפ', { value:'whatsapp', on: shown.includes('whatsapp') }) : '';
  return `<div class="np2-row np2-row--rem">`
    + `<div class="np2-text"><div class="np2-title">סיכום תזכורות<span class="ui-tag" id="npRemFreq"></span></div>`
    + `<div class="np2-sub">כל מה שכדאי לטפל בו במודעות שלך, בהודעה אחת. ${where}</div></div>`
    + `<button type="button" class="ui-link" data-np-rem aria-expanded="false" aria-controls="npRemBody">הגדרות הסיכום</button>`
    + `</div>`
    + `<div class="np2-rem" id="npRemBody" hidden>`
    +   `<div class="set-field"><span class="set-field-label" id="npRemChLabel">לאן לשלוח</span>`
    +     `<div class="ui-chips" id="npRemCh" role="group" aria-labelledby="npRemChLabel">`
    +       waChip
    +       uiChip('מייל', { value:'email', on: shown.includes('email') })
    +     `</div><p class="ui-hint" id="npRemChNote"></p></div>`
    +   `<div class="set-field"><span class="set-field-label" id="npRemCadLabel">תדירות</span>`
    +     `<div class="ui-chips" data-ui-single id="npRemCadence" role="group" aria-labelledby="npRemCadLabel">`
    +       REMINDER_CADENCES.map(([v, l]) => uiChip(l, { value:v, on: v === cadence, icon:false })).join('')
    +     `</div></div>`
    +   `<div class="set-field"><label for="npRemCap">מקסימום הודעות ב-30 יום</label>`
    +     `<input type="number" class="set-select set-num" id="npRemCap" min="0" max="60" step="1" inputmode="numeric" value="${escapeHtml(rp.max_per_30_days)}"></div>`
    +   `<div class="set-field"><span class="set-field-label">אילו תזכורות יישלחו</span><div class="np2-kinds">${kinds}</div>`
    +     `<p class="ui-hint"><span>כיבוי מכבה את ההודעה בלבד.</span><span>הממצא ממשיך להופיע ב"תזכורות וטיפים".</span></p></div>`
    +   `<p class="ui-hint" id="rmLastSent"></p>`
    + `</div>`;
}

// זהה ל-LESS_KEPT_TYPES ול-notification_push_less_kept_types().
// lead_followup אינו סוג התראה: המשימה ביומן, וההודעה היא agenda_reminder.
const NOTIF_LESS_KEPT = new Set([
  'agenda_reminder',
  'showcase_meeting',
  'new_lead',
  'lead_unrouted',
  'security_alert',
  'budget_alert',
  'ops_alert',
  'passkey_added',
]);

function notifTypeTitle(type){
  const t = (typeof NOTIF_TYPES !== 'undefined' ? NOTIF_TYPES : []).find(x => x.type === type);
  return t ? t.title : 'עדכון';
}

function renderNotifLess(){
  const box = document.getElementById('npLessBox');
  const list = document.getElementById('npLessList');
  if (!box || !list) return;
  const now = Date.now();
  const rows = (notifLessRows || []).filter(r => !r.expires_at || Date.parse(r.expires_at) > now);
  box.hidden = rows.length === 0;
  list.innerHTML = rows.map(r => {
    const until = r.expires_at ? new Date(r.expires_at).toLocaleDateString('he-IL') : '';
    const kept = NOTIF_LESS_KEPT.has(r.notif_type);
    const sub = kept
      ? 'הסוג הזה דחוף והוא ממשיך לצאת כרגיל. אפשר למחוק את הבקשה.'
      : (until ? `יוצא רק בחלון, עד ${until}.` : 'יוצא רק בחלון.');
    return `<div class="np2-row">`
      + `<div class="np2-text"><div class="np2-title">${escapeHtml(notifTypeTitle(r.notif_type))}</div>`
      + `<div class="np2-sub">${escapeHtml(sub)}</div></div>`
      + `<button type="button" class="ui-btn ui-btn--secondary" data-np-less-restore="${escapeHtml(r.notif_type)}">החזר</button>`
      + `</div>`;
  }).join('');
}

function renderNotifScreen(){
  ensureSettingsMounted();
  const groupsEl = document.getElementById('npGroups');
  if (!groupsEl) return;
  quietApply('np', quietPrefs());

  // השורה "ההודעה האחרונה נשלחה" נטענת פעם אחת (loadReminderLastSent ב-crm.js)
  // ונשמרת בין ציורים, בלי בקשה נוספת בכל ציור
  const lastSent = document.getElementById('rmLastSent');
  const lastSentText = lastSent ? lastSent.textContent : '';
  const groups = notifGroupsVisible();
  if (!groups.some(g => g.key === notifOpenGroup)) notifOpenGroup = groups.length ? groups[0].key : null;
  groupsEl.innerHTML = cadenceGroupsHtml() + groups.map(g => {
    const open = g.key === notifOpenGroup;
    return `<section class="ui-fold np2-group${open ? ' is-open' : ''}" id="npG-${g.key}" data-ui-fold-group="np" data-group="${g.key}">`
      + `<div class="ui-fold-head"><div class="ui-fold-title"><div><h4 class="ui-h3">${escapeHtml(g.title)}</h4><div class="ui-fold-summary" data-np-sum></div></div></div>`
      + `<div class="ui-fold-tools">${g.admin ? '<span class="ui-tag ui-tag--navy">אדמין</span>' : ''}`
      + `<button type="button" class="ui-icon-btn" data-ui-fold aria-expanded="${open}" aria-controls="npG-${g.key}-body" aria-label="פתיחה וסגירה: ${escapeHtml(g.title)}">${UI_ICON_CHEV}</button></div></div>`
      + `<div class="ui-fold-body" id="npG-${g.key}-body"${open ? '' : ' hidden'}>`
      + g.rows.map(r => r.reminders ? reminderRowHtml() : notifRowHtml(r)).join('')
      + `</div></section>`;
  }).join('');

  if (!notifBar){
    notifBar = uiSaveBar(document.getElementById('npScreen'), {
      read: notifScreenState,
      apply: notifScreenApply,
      save: async s => {
        const [notif, rem] = await Promise.all([saveNotifPrefsRows(s), saveReminderPrefs(s)]);
        if (notif.error || rem.error) throw (notif.error || rem.error);
        renderQuietEditors('np');
      },
      labels: { clean:'כל ההגדרות שמורות' },
    });
  }
  notifBar.setBaseline();
  syncNotifScreen();
  const ls = document.getElementById('rmLastSent');
  if (ls) ls.textContent = lastSentText;
  renderNotifLess();
  syncCadenceOffConfirm();
  seedCadenceChips();
}

/* המצב של כל המסך, כאובייקט אחד - לפס השמירה ולשמירה עצמה */
function notifScreenState(){
  const rows = Array.from(document.querySelectorAll('#npGroups .np2-row[data-type]'));
  const pressed = (row, sel) => row.querySelector(sel).getAttribute('aria-pressed') === 'true';
  const capEl = document.getElementById('npRemCap');
  const kindsOff = Array.from(document.querySelectorAll('#npGroups [data-kind]'))
    .filter(b => b.getAttribute('aria-pressed') !== 'true').map(b => b.dataset.kind).sort();
  return {
    bellOff: rows.filter(r => !pressed(r, '[data-np-bell]')).map(r => r.dataset.type).sort(),
    waOff: rows.filter(r => !pressed(r, '[data-np-wa]')).map(r => r.dataset.type).sort(),
    quiet: quietRead('np'),
    cadences: Object.fromEntries(NOTIF_CADENCE_GROUPS.filter(g => g.mode !== 'locked').map(g => {
      const el = document.getElementById('npCadenceChips-' + g.id);
      let raw = el ? (uiChipValues(el)[0] || notifGroupCadence(g.id)) : notifGroupCadence(g.id);
      const allowed = g.choices.map(c => c[0]);
      if (!allowed.includes(raw)) raw = notifGroupCadence(g.id);
      if (raw === 'off' && notifGroupCadence(g.id) !== 'off' && !cadenceOffArmed.has(g.id)) {
        raw = notifGroupCadence(g.id);
      }
      return [g.id, raw];
    })),
    rem: capEl ? {
      channels: uiChipValues(document.getElementById('npRemCh')).sort(),
      cadence: uiChipValues(document.getElementById('npRemCadence'))[0] || 'weekly',
      // ‏clamp כבר בקריאה: 200 בשדה היה חוזר כשגיאת constraint באנגלית
      cap: Math.min(60, Math.max(0, Math.round(Number(capEl.value) || 0))),
      mutedKinds: kindsOff,
    } : null,
  };
}

function notifScreenApply(s){
  const tierOk = assistantTierOk();
  document.querySelectorAll('#npGroups .np2-row[data-type]').forEach(row => {
    const t = row.dataset.type;
    const bellOn = !s.bellOff.includes(t);
    row.querySelector('[data-np-bell]').setAttribute('aria-pressed', String(bellOn));
    const wa = row.querySelector('[data-np-wa]');
    wa.setAttribute('aria-pressed', String(bellOn && !s.waOff.includes(t)));
    wa.disabled = !bellOn || !tierOk;
  });
  if (s.cadences) {
    Object.entries(s.cadences).forEach(([type, value]) => {
      uiSetChips(document.getElementById('npCadenceChips-' + type), [value]);
    });
  }
  if (s.quiet) quietApply('np', s.quiet);
  if (s.rem){
    uiSetChips(document.getElementById('npRemCh'), s.rem.channels);
    uiSetChips(document.getElementById('npRemCadence'), [s.rem.cadence]);
    document.getElementById('npRemCap').value = s.rem.cap;
    document.querySelectorAll('#npGroups [data-kind]').forEach(b =>
      b.setAttribute('aria-pressed', String(!s.rem.mutedKinds.includes(b.dataset.kind))));
  }
  syncNotifScreen();
}

/* כל מה שנגזר מהמצב שעל המסך: הבחירה של "מה נשלח לוואטסאפ", המונים, הסיכום
   של כל קבוצה וההערות. נקרא בכל שינוי */
function syncNotifScreen(){
  const rows = Array.from(document.querySelectorAll('#npGroups .np2-row[data-type]'));
  const on = (row, sel) => row.querySelector(sel).getAttribute('aria-pressed') === 'true';
  const total = rows.length;
  const bellN = rows.filter(r => on(r, '[data-np-bell]')).length;
  const waTypes = rows.filter(r => on(r, '[data-np-bell]') && on(r, '[data-np-wa]')).map(r => r.dataset.type);
  const tierOk = assistantTierOk();

  // הבחירה נגזרת מהשורות ואינה נשמרת: "רק דחוף" הוא בדיוק רשימת הדחופים
  const urgent = rows.map(r => r.dataset.type).filter(t => NOTIF_URGENT.has(t));
  const preset = waTypes.length === total ? 'all'
    : waTypes.length === urgent.length && urgent.every(t => waTypes.includes(t)) ? 'urgent' : 'custom';
  document.querySelectorAll('#npWaPresets [data-preset]').forEach(b => {
    b.setAttribute('aria-checked', String(b.dataset.preset === preset));
    b.disabled = !tierOk;
  });

  const count = document.getElementById('npWaCount');
  if (count) count.textContent = tierOk ? `${waTypes.length} מתוך ${total} סוגים בוואטסאפ` : '';
  const note = document.getElementById('npWaNote');
  if (note){
    if (!tierOk){
      note.innerHTML = '<span>שליחת ההתראות בוואטסאפ היא חלק מגבריאלה, שזמינה במסלולים PROFESSIONAL ו-Elite.</span>'
        + '<span>ההתראות בפעמון עובדות בכל מסלול. <a href="/pricing" target="_blank" rel="noopener">לפרטים ולשדרוג</a></span>';
    } else if (currentAgent && currentAgent.phone){
      note.innerHTML = `<span>נשלח לוואטסאפ ${escapeHtml(currentAgent.phone)}. <button type="button" class="ui-link" data-goto="accWhatsapp">שינוי</button></span>`;
    } else {
      note.innerHTML = '<span class="is-warn">כדי שההתראות יגיעו בוואטסאפ צריך מספר שמור ב"גבריאלה בוואטסאפ". <button type="button" class="ui-link" data-goto="accWhatsapp">להוספת המספר</button></span>';
    }
  }

  document.querySelectorAll('#npGroups [data-group]').forEach(g => {
    const gr = Array.from(g.querySelectorAll('.np2-row[data-type]'));
    const b = gr.filter(r => on(r, '[data-np-bell]')).length;
    const w = gr.filter(r => on(r, '[data-np-bell]') && on(r, '[data-np-wa]')).length;
    const sum = g.querySelector('[data-np-sum]');
    if (sum) sum.textContent = `${plural(gr.length, 'סוג אחד', 'סוגים')} · ${b} בפעמון · ${w} בוואטסאפ`;
  });

  const cadenceNow = cadenceChipsVisible() ? readCadenceSelection() : {};
  rows.forEach(row => {
    let note = row.querySelector('[data-cadence-note]');
    const group = cadenceGroupForType(row.dataset.type);
    const groupOff = !!(group && cadenceNow[group] === 'off');
    if (!groupOff) {
      if (note) note.remove();
      return;
    }
    const waOn = on(row, '[data-np-wa]');
    const text = waOn
      ? 'הקבוצה כבויה, והסוג הזה יישלח בכל זאת.'
      : 'הקבוצה כבויה, ולכן הסוג לא נשלח בוואטסאפ.';
    if (!note) {
      note = document.createElement('p');
      note.className = 'ui-hint';
      note.setAttribute('data-cadence-note', '');
      const host = row.querySelector('.np2-text');
      if (host) host.appendChild(note);
    }
    if (note) note.textContent = text;
  });

  const st = document.getElementById('npRemCh') ? notifScreenState().rem : null;
  if (st){
    const freq = document.getElementById('npRemFreq');
    freq.textContent = st.cadence === 'off' || !st.channels.length || !st.cap ? 'כבוי' : st.cadence === 'daily' ? 'יומי' : 'שבועי';
    const parts = [];
    if (!reminderWaAllowed()){
      parts.push('במסלול חינם התזכורות מגיעות במייל. וואטסאפ זמין במסלולים בתשלום.');
    }
    if (!st.channels.length) parts.push('בלי ערוץ מסומן לא תישלח שום הודעה.');
    if (reminderWaAllowed() && st.channels.includes('whatsapp') && !(currentAgent && currentAgent.phone))
      parts.push(st.channels.includes('email')
        ? 'לוואטסאפ צריך מספר שמור ב"גבריאלה בוואטסאפ".'
        : 'לוואטסאפ צריך מספר שמור ב"גבריאלה בוואטסאפ". עד שיישמר, התזכורות יישלחו במייל.');
    if (st.channels.includes('email') && !(currentAgent && currentAgent.email)) parts.push('לא נמצאה כתובת מייל בפרטי הסוכן/ת.');
    document.getElementById('npRemChNote').innerHTML = parts.map(p => `<span>${escapeHtml(p)}</span>`).join('');
  }

  // המונה על הקטגוריה, והשורה בתחתית "התראות והודעות" שב"ההגדרות שלי"
  if (total) accSetCount('accNotifPrefs', bellN === total ? 'הכול' : bellN + '/' + total);
  const hub = document.getElementById('setNotifSummary');
  if (hub && total){
    hub.textContent = `${total} סוגי התראות · `
      + (bellN === total ? 'כולם בפעמון' : `${bellN} בפעמון`)
      + (tierOk ? (waTypes.length === total ? ' ובוואטסאפ' : ` · ${waTypes.length} בוואטסאפ`) : '');
  }
}

/* נקראות מ-loadNotifPrefs ומ-loadReminders ב-crm.js, ומהשמירה של מספר
   הוואטסאפ (syncNotifWaNote) */
function renderNotifPrefs(){
  notifPrefsReady = true;
  // גם אם focusNotifCadence כבר חזר (כשל טעינה, או קישור לפני שהטעינה התחילה).
  const screen = document.getElementById('npScreen');
  if (screen) screen.removeAttribute('data-ui-lock');
  renderNotifScreen();
}
function renderReminderPrefs(){ remindersReady = true; renderNotifScreen(); renderQuietEditors(); }
function syncNotifWaNote(){ syncNotifScreen(); }

function notifErrText(error){
  if (!error) return '';
  return error.message || String(error);
}

/* מחזיר את צילום הקצב ואת רשימת הכיבוי. אוסף את כל הכשלונות, ואז מדווח. */
async function rollbackNotifCadence(snapshotId){
  const errors = [];
  if (!currentAgent) return errors;
  if (snapshotId) {
    const restored = await sb.rpc('notif_cadence_restore', {
      p_agent: currentAgent.id,
      p_snapshot: snapshotId,
    });
    if (restored.error) errors.push(notifErrText(restored.error));
    else if (restored.data && restored.data.ok === false) errors.push(restored.data.error || 'שחזור הקצב נכשל');
  }
  const prefs = await sb.from('agent_notification_preferences').upsert({
    agent_id: currentAgent.id,
    muted_types: notifMutedTypes,
    whatsapp_off_types: notifWhatsappOffTypes,
    updated_at: new Date().toISOString(),
  }, { onConflict:'agent_id' });
  if (prefs.error) errors.push(notifErrText(prefs.error));
  return errors;
}

function notifSaveError(primary, extra){
  const parts = [notifErrText(primary)].concat(extra || []).filter(Boolean);
  return { message: parts.join(' ') || 'השמירה נכשלה' };
}

/* שמירת חצי ההתראות (‏agent_notification_preferences). נשמרות רשימות
   ה**כבויים**: סוג שאינו גלוי לתפקיד הזה שומר על מצבו הקודם, וסוג שכובה
   בפעמון נכבה גם בוואטסאפ - הוא לא ייווצר במסד, ואין ממה לשלוח */
async function saveNotifPrefsRows(s){
  if (!notifPrefsReady || !currentAgent) return { error: remindersNotReady() };
  const shown = notifVisibleTypes().map(t => t.type);
  const muted = notifMutedTypes.filter(t => !shown.includes(t)).concat(s.bellOff);
  const shownOff = shown.filter(t => s.waOff.includes(t) || s.bellOff.includes(t));
  let carried = notifWhatsappOffTypes.filter(t => !shown.includes(t));
  // קבוצה כבויה מכבה את סוגי הקבוצה, חוץ מסוג שהמתג שלו דלוק.
  // יציאה מכיבוי, מול notifWhatsappCadence השמור, מורידה את הכיבוי הגורף.
  // שמירה כשהקבוצה כבר אינה כבויה לא מדליקה סוג מוסתר שהסוכן/ת כיבה/תה.
  if (cadenceChipsVisible() && s.cadences) {
    Object.entries(s.cadences).forEach(([groupId, choice]) => {
      const members = Object.keys(NOTIF_CADENCE_TYPE_GROUP).filter(t => NOTIF_CADENCE_TYPE_GROUP[t] === groupId);
      const prev = notifGroupCadence(groupId);
      if (choice === 'off') {
        members.forEach(type => {
          if (shown.includes(type) && !shownOff.includes(type)) return;
          if (!carried.includes(type) && !shownOff.includes(type)) carried.push(type);
        });
      } else if (prev === 'off') {
        carried = carried.filter(t => !members.includes(t));
      }
    });
  }
  const whatsappOff = carried.concat(shownOff);
  const nowIso = new Date().toISOString();
  const nextMap = {};
  const nextSince = { ...(notifWhatsappCadenceSince || {}) };
  let sinceChanged = false;
  NOTIF_CADENCE_GROUPS.filter(g => g.mode !== 'locked').forEach(g => {
    const choice = s.cadences && s.cadences[g.id] ? s.cadences[g.id] : notifGroupCadence(g.id);
    if (choice !== notifGroupCadence(g.id)) {
      nextSince[g.id] = nowIso;
      sinceChanged = true;
    }
    nextMap[g.id] = choice;
  });
  nextMap.meetings = 'each';
  const base = {
    agent_id: currentAgent.id,
    muted_types: muted,
    whatsapp_off_types: whatsappOff,
    updated_at: nowIso,
  };
  // קודם רשימת הכיבוי. אם היא נכשלת, הקצב לא זז.
  const saved = await sb.from('agent_notification_preferences').upsert(base, { onConflict:'agent_id' });
  if (saved.error) return { error: saved.error };
  // whatsapp_cadence ו-whatsapp_cadence_since נכתבים רק ב-notif_cadence_apply.
  // צילום בשרת לפני השינוי. כשלון מחזיר את הצילום, לא קורא ל-choose.
  const pendingCadence = NOTIF_CADENCE_GROUPS.filter(g => g.mode !== 'locked').filter(g => {
    const choice = nextMap[g.id];
    return choice && choice !== notifGroupCadence(g.id);
  });
  let snapshotId = null;
  if (cadenceChipsVisible() && pendingCadence.length) {
    const begun = await sb.rpc('notif_cadence_begin', { p_agent: currentAgent.id });
    if (begun.error || !begun.data || begun.data.ok === false || !begun.data.id) {
      const back = await rollbackNotifCadence(null);
      return { error: notifSaveError(begun.error || { message: (begun.data && begun.data.error) || 'לא נשמר צילום הקצב' }, back) };
    }
    snapshotId = begun.data.id;
    for (const g of pendingCadence) {
      const choice = nextMap[g.id];
      if (choice === 'off') {
        await sb.rpc('notif_cadence_apply', {
          p_agent: currentAgent.id, p_type: g.id, p_event: 'ask', p_choice: 'off',
        });
      }
      const applied = await sb.rpc('notif_cadence_apply', {
        p_agent: currentAgent.id, p_type: g.id, p_event: 'choose', p_choice: choice,
      });
      if (applied.error && !/notif_cadence_apply|42883|schema cache/i.test(applied.error.message || '')) {
        const back = await rollbackNotifCadence(snapshotId);
        return { error: notifSaveError(applied.error, back) };
      }
    }
    const again = await sb.from('agent_notification_preferences').upsert(base, { onConflict:'agent_id' });
    if (again.error) {
      const back = await rollbackNotifCadence(snapshotId);
      return { error: notifSaveError(again.error, back) };
    }
  }
  notifMutedTypes = muted;
  notifWhatsappOffTypes = whatsappOff;
  notifWhatsappCadence = nextMap;
  if (sinceChanged) notifWhatsappCadenceSince = nextSince;
  return {};
}

/* שמירת חצי התזכורות (‏agent_reminder_preferences), כולל שעות השקט.
   ‏**לא לפני שהמסך צויר מהמסד** - אחרת ברירות המחדל היו דורסות הגדרה קיימת */
async function saveReminderPrefs(s){
  if (!remindersReady || !currentAgent || !s.rem || !s.quiet) return { error: remindersNotReady() };
  const shown = REMINDER_KINDS.map(k => k.kind);
  const muted = reminderPrefs.muted_kinds.filter(k => !shown.includes(k)).concat(s.rem.mutedKinds);
  const channels = reminderChannelsToStore(s.rem.channels);
  const payload = {
    agent_id: currentAgent.id,
    channels: channels,
    muted_kinds: muted,
    cadence: s.rem.cadence,
    max_per_30_days: s.rem.cap,
    quiet_from_hour: s.quiet.from,
    quiet_to_hour: s.quiet.to,
    quiet_days: s.quiet.days,
    updated_at: new Date().toISOString(),
  };
  const { error } = await sb.from('agent_reminder_preferences').upsert(payload, { onConflict:'agent_id' });
  if (error) return { error };
  reminderPrefs = {
    channels: channels, muted_kinds: muted, cadence: s.rem.cadence, max_per_30_days: s.rem.cap,
    quiet_from_hour: s.quiet.from, quiet_to_hour: s.quiet.to, quiet_days: s.quiet.days,
  };
  document.getElementById('npRemCap').value = s.rem.cap;
  // ההשתקה משנה את השורות ב"תזכורות וטיפים" (‏is-muted)
  renderReminders();
  return {};
}

function wireNotifScreen(){
  const screen = document.getElementById('npScreen');
  document.getElementById('npQuietEditor').innerHTML = quietEditorHtml('np');
  quietApply('np', quietPrefs());
  quietBars.np = { isDirty: () => !!(notifBar && notifBar.isDirty()), setBaseline: () => notifBar && notifBar.setBaseline() };

  screen.addEventListener('input', e => {
    if (screen.hasAttribute('data-ui-lock')) return;
    if (e.target.closest('#npQuietEditor')) quietPaint('np');
    applyCadenceGroupToTypeToggles();
    syncCadenceOffConfirm();
    syncNotifScreen();
  });
  screen.addEventListener('change', e => {
    if (screen.hasAttribute('data-ui-lock')) return;
    if (e.target.closest('#npQuietEditor')) quietPaint('np');
  });

  screen.addEventListener('click', e => {
    if (screen.hasAttribute('data-ui-lock')) return;
    const offYes = e.target.closest('[data-cadence-off-yes]');
    if (offYes) {
      cadenceOffArmed.add(offYes.getAttribute('data-cadence-off-yes'));
      syncCadenceOffConfirm();
      screen.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const restore = e.target.closest('[data-np-less-restore]');
    if (restore){
      const type = restore.getAttribute('data-np-less-restore');
      restore.disabled = true;
      sb.rpc('notification_push_less_release', { p_agent: currentAgent.id, p_type: type })
        .then(({ data, error }) => {
          if (!error){
            if (data !== true){
              showToast('לא הצלחתי להחזיר את ההתראות. נסו שוב.');
              restore.disabled = false;
              return;
            }
            notifLessRows = notifLessRows.filter(r => r.notif_type !== type);
            renderNotifLess();
            showToast('ההתראות האלה חזרו לקצב הרגיל.');
            return;
          }
          // עד שהמיגרציה עולה: אותה מחיקה, הצלחה רק אם נמחקה שורה.
          return sb.from('agent_notif_less').delete().eq('agent_id', currentAgent.id).eq('notif_type', type)
            .select('notif_type')
            .then(({ data: rows, error: delErr }) => {
              if (delErr || !rows || !rows.length){
                showToast('לא הצלחתי להחזיר את ההתראות. נסו שוב.');
                restore.disabled = false;
                return;
              }
              notifLessRows = notifLessRows.filter(r => r.notif_type !== type);
              renderNotifLess();
              showToast('ההתראות האלה חזרו לקצב הרגיל.');
            });
        });
      return;
    }
    // פעמון: כיבוי מכבה גם את הוואטסאפ, והדלקה מחזירה אותו לברירת המחדל - דלוק
    const bell = e.target.closest('[data-np-bell]');
    if (bell){
      const on = bell.getAttribute('aria-pressed') !== 'true';
      bell.setAttribute('aria-pressed', String(on));
      const wa = bell.closest('.np2-row').querySelector('[data-np-wa]');
      wa.disabled = !on || !assistantTierOk();
      wa.setAttribute('aria-pressed', String(on && assistantTierOk()));
      bell.dispatchEvent(new Event('input', { bubbles:true }));
      return;
    }
    const wa = e.target.closest('[data-np-wa]');
    if (wa && !wa.disabled){
      wa.setAttribute('aria-pressed', String(wa.getAttribute('aria-pressed') !== 'true'));
      wa.dispatchEvent(new Event('input', { bubbles:true }));
      return;
    }
    const preset = e.target.closest('[data-preset]');
    if (preset && !preset.disabled){
      const rows = document.querySelectorAll('#npGroups .np2-row[data-type]');
      if (preset.dataset.preset === 'custom'){
        const first = document.querySelector('#npGroups [data-group]');
        if (first) uiFoldOpen(first);
        return;
      }
      rows.forEach(row => {
        const t = row.dataset.type;
        const b = row.querySelector('[data-np-bell]');
        const w = row.querySelector('[data-np-wa]');
        const want = preset.dataset.preset === 'all' || NOTIF_URGENT.has(t);
        // "הכל" מדליק גם את הפעמון (וואטסאפ בלי פעמון אינו אפשרי); "רק דחוף"
        // מדליק פעמון רק לדחופים, ובשאר נוגע בוואטסאפ בלבד
        if (want) b.setAttribute('aria-pressed', 'true');
        const bellOn = b.getAttribute('aria-pressed') === 'true';
        w.disabled = !bellOn;
        w.setAttribute('aria-pressed', String(want && bellOn));
      });
      preset.dispatchEvent(new Event('input', { bubbles:true }));
      return;
    }
    const rem = e.target.closest('[data-np-rem]');
    if (rem){
      const open = rem.getAttribute('aria-expanded') !== 'true';
      rem.setAttribute('aria-expanded', String(open));
      document.getElementById('npRemBody').hidden = !open;
    }
  });

  // הקבוצה הפתוחה נשמרת בין ציורים (טעינה חוזרת של ההעדפות)
  screen.addEventListener('ui-fold', e => {
    const g = e.target.closest('[data-group]');
    if (g && e.detail.open) notifOpenGroup = g.dataset.group;
  });
}

/* אחרי כל ה-let. אם "ההגדרות שלי" כבר פתוחות כשהקובץ מגיע, מציירים עכשיו. */
if (document.getElementById('accPrefs') && document.getElementById('accPrefs').open) renderSettingsHub();
