/* ==========================================================================
   "הלידים שלי" - רשימה אחת לפי סדר עדיפות
   --------------------------------------------------------------------------
   שלב 4 בעיצוב מחדש (סעיף 3.10; docs/leads-unified.md). מאז מיגרציה
   20270712090000 גם שיחה למספר וירטואלי וגם ליד שנרכש בחנות הם שורה ב-leads
   (lead_type 'call' / 'store'), ולכן יש לכולם שלב, ארכיון וזמן תגובה.

   **מה כאן ומה לא:** כאן הכרטיס העליון של כל ליד - שם ותגית, מקור וזמן, מה
   רוצה, מה זוהה בשיחה, וחיוג / וואטסאפ / "תוצאה" (docs/lead-card.md). הצורך,
   השלב וההערה והשיחה נפתחים ב"פרטים" (leadNeedHtml ו-buildLeadWork, ב-crm.js),
   והפעולות המשניות ב-"⋯" (leadSecondaryActions). כל פתח פנייה קורא ל-
   markLeadResponded (הסקיל lead-card, כלל 2).

   סדר העדיפות: ליד בעלים ← ליד שנרכש ← שיחה ← פנייה מהאתר, ובתוך כל רמה
   החדש קודם. מוצגים 8, ו"עוד 8".

   הקובץ נטען לפני assets/crm.js; הפונקציות נקראות רק אחרי שהוא רץ.
   ========================================================================== */

const LEAD_SRC = {
  owner: { label:'ליד בעלים',   tone:'urgent' },
  store: { label:'חנות הלידים', tone:'navy' },
  call:  { label:'שיחה',        tone:'warn' },
  prop:  { label:'דף נכס',      tone:'accent' },
  agent: { label:'דף הסוכן',    tone:'accent' },
  site:  { label:'האתר',        tone:'accent' },
  own:   { label:'הוזן על ידך',  tone:'accent' },
  social:{ label:'רשתות חברתיות', tone:'accent' },
};
const LEAD_SRC_FILTERS = [['all', 'כל המקורות'], ['owner', 'לידי בעלים'], ['call', 'שיחות'], ['prop', 'דפי נכסים'], ['agent', 'דף הסוכן'], ['social', 'רשתות חברתיות'], ['own', 'הוזנו על ידך'], ['store', 'חנות הלידים']];
const LEAD_PRIO = { owner:0, store:1, call:2, prop:3, agent:3, site:3, social:3, own:3 };
/* גבריאלה בפייסבוק ובאינסטגרם (social-lead-intake, docs/social-leads.md) */
const LEAD_SOCIAL_SOURCES = new Set(['facebook_dm', 'facebook_comment', 'instagram_dm', 'instagram_comment',
  // פוסט בקבוצה או במרקטפלייס אחרי הסכמה. מדלן ויד2: מתקשרים למספר, בלי פניה לבעלים מצד המערכת (docs/scraped-leads.md)
  'facebook_group', 'facebook_marketplace', 'madlan', 'yad2']);
/* ליד שנפתח ממודעה בלוח (יד2/מדלן): אין אדם שפנה ומחכה לתשובה. הוא
   נשאר ברשימה, אבל לא במונים, לא "לא נקרא" ולא ב"לחזור אליהם קודם". עותק של
   lead_is_board() במסד (20271203120000), שמוציאה אותו גם מהמענה בדשבורדים. */
const LEAD_BOARD_QUOTA = new Set(['yad2_free', 'madlan_free']);
function leadIsBoard(l){ return LEAD_BOARD_QUOTA.has(l.quota_source); }
/* ליד שמחכה למענה: מה שנספר במונים, מודגש כלא נקרא ונכנס ל"לחזור אליהם קודם".
   הגדרה אחת לכל האתרים, כדי שהתג והרשימה לא יתפצלו. */
function leadAwaitsReply(l){ return !archivedLeadIds.has(l.id) && leadStageOf(l) === 'new' && !leadIsBoard(l) && !leadScheduledLater(l); }
/* מתי לחזור (lead_work.next_action_at, ‏20280105090000): ליד שנקבע לו מועד עתידי
   יושב ב"מתוזמנים" ואינו "מחכה למענה"; כשהמועד עבר הוא חוזר ללשונית שלו,
   ראשון, עם "באיחור". ליד בארכיון או בשלב סופי - בלי מועד (גם המסד מאפס,
   lead_work_final_stage, אבל השורה שבזיכרון נשמרה לפני הטריגר). */
function leadNextMs(l){
  const w = !archivedLeadIds.has(l.id) && leadWork.get(l.id);
  if (!w || !w.next_action_at || LEAD_FINAL_STAGES.includes(w.stage)) return 0;
  // מפוענח פעם אחת לשורה: הרשימה, המונים והמיון שואלים שוב ושוב, והשורה מוחלפת בכל כתיבה
  if (w._nextMs === undefined) w._nextMs = Date.parse(w.next_action_at) || 0;
  return w._nextMs;
}
function leadScheduledLater(l){ return leadNextMs(l) > Date.now(); }
function leadIsLate(l){ const ms = leadNextMs(l); return !!ms && ms <= Date.now(); }
function leadWhenText(ms){ return agendaWhenText({ due_at: new Date(ms).toISOString() }); }
function leadAttemptsText(n){ return n ? plural(n, 'ניסיון אחד בלי מענה', 'ניסיונות בלי מענה') : ''; }
/* כשהמועד הקרוב מגיע הליד עובר מ"מתוזמנים" ללשונית שלו עם "באיחור" - ציור מחדש
   בטיימר אחד (לא אינטרוול), שכל ציור מכוון מחדש. תקרה של יום: setTimeout גולש מעל ~24 יום */
let leadDueTimer = 0;
function leadArmDueTimer(sched, agentId){
  clearTimeout(leadDueTimer);
  const next = Math.min(...sched.map(leadNextMs));
  if (isFinite(next)) leadDueTimer = setTimeout(leadsRenderSafe, Math.min(next - Date.now() + 1000, 864e5));
}
/* ציור שלא נובע מפעולה של הסוכן/ת (המועד הגיע, רוחב, המפענח נטען): לא באמצע הקלדה
   או בחירה בכרטיס - הציור מחליף את הכרטיסים, ומה שהוקלד (הערה, מועד חופשי) היה נעלם.
   חיפוש הלידים עצמו אינו נחשב: שם הציור הוא מה שהוקלד בשבילו. */
let leadsSafeTimer = 0;
function leadsRenderSafe(){
  clearTimeout(leadsSafeTimer);
  const a = document.activeElement;
  if (a && a.id !== 'leadsSearch' && a.closest && a.closest('#accLeads') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){
    leadsSafeTimer = setTimeout(leadsRenderSafe, 60e3);
  } else renderLeads(currentAgent && currentAgent.id);
}
// פיצול לשתי רשימות במעבר אחד
function leadSplit(list, pred){ const yes = [], no = []; list.forEach(l => (pred(l) ? yes : no).push(l)); return [yes, no]; }
/* סדר השלבים הפתוחים (lead_work.stage): "תוצאה" מקדמת ולא מחזירה. "לא רלוונטי" הוא ארכוב */
const LEAD_STAGE_ORDER = ['new', 'contacted', 'meeting', 'won'];
const LEADS_STEP = 8;

let leadsTab = 'new';
let leadsSrc = 'all';
let leadsShown = LEADS_STEP;
let leadsOpenDetails = new Set();
let leadsQuery = '';              // חיפוש לפי שם, טלפון או עיר (#leadsSearch)
let leadsSelected = null;         // במחשב: הליד שבחלונית הפרטים (#leadsPane)
let leadCallById = new Map();     // lead_id -> השיחה (לידי שיחה)

function leadSrcKey(l){
  // ליד שהסוכן/ת הזין/ה בגבריאלה (agent_lead_add): לפני 'owner', כדי שלא ייראה כליד בעלים מהאתר
  if (l.source === 'agent_entered') return 'own';
  if (l.lead_type === 'owner_inbound') return 'owner';
  if (l.lead_type === 'store') return 'store';
  if (l.lead_type === 'call') return 'call';
  if (l.source === 'agent_page' || l.source === 'agency_page') return 'agent';
  // לפני 'prop': פנייה מפייסבוק על נכס נושאת property_id, והייתה נספרת כדף נכס
  if (LEAD_SOCIAL_SOURCES.has(l.source)) return 'social';
  if (l.property_id || l.lead_type === 'property_inquiry' || l.lead_type === 'visualization') return 'prop';
  return 'site';
}

function leadStageOf(l){ return (leadWork.get(l.id) || {}).stage || 'new'; }

/* סוף הבלעדיות של ליד בעלים: יצירה + owner_lead_exclusivity_hours, ובלי
   חלון לליד שהגיע מהדף של הסוכן/ת או המשרד (claim_lead, 20261230090000) */
function leadExclusiveEnd(l){
  if (l.lead_type !== 'owner_inbound' || l.status === 'unlocked') return null;
  if (l.source === 'agent_page' || l.source === 'agency_page') return null;
  const end = new Date(l.created_at).getTime() + priceOf('owner_lead_exclusivity_hours', 12) * 3600e3;
  return end > Date.now() ? end : null;
}

/* זמן יחסי לליד. "אתמול" הוא יום לוח, לא 24 שעות. התאריך המלא יושב
   ב-title וב-aria (leadWhen), כי "לפני 12 דק׳" בלי התאריך נעלם אחרי רענון. */
function leadAgo(iso){
  const d = new Date(iso);
  const ms = Date.now() - d.getTime();
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60e3);
  if (min < 1) return 'עכשיו';
  if (min < 60) return 'לפני ' + min + ' דק׳';
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  if (d >= startToday) return 'לפני ' + plural(Math.floor(ms / 3600e3), 'שעה', 'שעות');
  const startYest = new Date(startToday);
  startYest.setDate(startYest.getDate() - 1);
  if (d >= startYest) return 'אתמול';
  const days = Math.round((startToday - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  if (days > 0 && days < 7) return 'לפני ' + plural(days, 'יום', 'ימים');
  return d.toLocaleDateString('he-IL', { day:'numeric', month:'numeric' });
}

function leadWhen(iso){
  const d = new Date(iso);
  const title = Number.isFinite(d.getTime())
    ? d.toLocaleString('he-IL', { weekday:'long', day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit' })
    : '';
  return { text: leadAgo(iso), title };
}

/* שלב מהרשימה הקיימת של lead_work בלבד. ערך לא מוכר נופל ל"חדש",
   כמו בורר הכרטיס, ולא ממציא תווית. */
function leadStageClass(stage){
  return ({ new:1, contacted:1, meeting:1, not_relevant:1, won:1 })[stage] ? stage : 'new';
}

function leadStageTagHtml(lead){
  const stage = leadStageClass(leadStageOf(lead));
  const label = (typeof LEAD_STAGE_LABEL !== 'undefined' && LEAD_STAGE_LABEL[stage])
    || ({ new:'חדש', contacted:'נוצר קשר ראשוני', meeting:'בתיאום פגישה / סיור', not_relevant:'לא רלוונטי / לא ענה', won:'נסגר בהצלחה' })[stage];
  return `<span class="lp-st lp-st-${stage}">${esc(label)}</span>`;
}

/* הפונה הוא יועץ/ת רשום/ה (lead_agent_phone_flags): סימון בלבד, בליד פתוח בלבד.
   "המספר שלך" = בדיקה של הסוכן/ת עצמו/ה. אחר = ייתכן שאינו פונה אמיתי/ת (סיבת broker
   בדיווח על ליד לא תקין). המסד מחזיר רק ליד פתוח, והבדיקה כאן היא רשת שנייה. */
function leadAgentPhoneTagHtml(lead){
  if (!lead || lead.status !== 'unlocked' || typeof leadAgentPhoneOf === 'undefined' || !leadAgentPhoneOf.has(lead.id)) return '';
  const self = leadAgentPhoneOf.get(lead.id);
  return '<span class="ui-tag ui-tag--warn" title="' + (self
    ? 'הטלפון בליד הוא הטלפון שלך. נראה שזו בדיקה שלך, לא פנייה של גולש/ת.'
    : 'הטלפון בליד רשום אצלנו כיועץ/ת נדל״ן. ייתכן שזו פנייה מקצועית ולא של לקוח/ה.') + '">'
    + (self ? 'בדיקה: המספר שלך' : 'הפונה רשום/ה כיועץ/ת') + '</span>';
}

/* מה זוהה בשיחה - extracted.facts מהסיכום (twilio-voice). שיחה שסוכמה לפני
   שהשדה נולד - נגזר מ-extracted.needs */
function leadCallFacts(call){
  const x = (call && call.extracted) || {};
  if (Array.isArray(x.facts) && x.facts.length) return x.facts.slice(0, 6);
  const n = x.needs || {};
  const out = [];
  if (n.deal_type === 'sale') out.push('קנייה');
  if (n.deal_type === 'rent') out.push('שכירות');
  (Array.isArray(n.cities) ? n.cities : []).slice(0, 2).forEach(c => out.push(c));
  if (n.min_rooms != null) out.push(n.min_rooms + ' חדרים');
  if (n.min_price != null || n.max_price != null){
    const lo = n.min_price != null ? shekelCompact(n.min_price) : '';
    const hi = n.max_price != null ? shekelCompact(n.max_price) : '';
    out.push(lo && hi ? `${lo}-${hi}` : (hi ? 'עד ' + hi : 'מ-' + lo));
  }
  return out;
}

/* שיחה שנקטעה באמצע (extracted.call_status) - "כדאי לחזור" */
function callCutOff(c){
  return !!(c && c.extracted && c.extracted.call_status === 'cut_off');
}

/* תגיות "מה זוהה" והצעד הבא - אותו בלוק בשורת השיחה ובתצוגת המשרד */
function callInsightsHtml(c){
  const facts = leadCallFacts(c);
  const next = c && c.extracted && c.extracted.next_step;
  return (facts.length ? `<div class="call-facts" aria-label="מה זוהה בשיחה">${facts.map(f => `<span class="call-fact">${esc(f)}</span>`).join('')}</div>` : '')
    + (next ? `<p class="call-next"><b>הצעד הבא:</b> ${esc(next)}</p>` : '')
    + (callCutOff(c) ? '<p class="call-cut">כדאי לחזור: השיחה לא הסתיימה</p>' : '');
}

function leadWants(l, call){
  if (call && call.extracted && call.extracted.needs_text) return call.extracted.needs_text;
  const parts = [l.deal_type === 'rent' ? 'השכרה' : l.deal_type === 'sale' ? 'מכירה' : '', l.property_type, l.city].filter(Boolean);
  if (parts.length) return parts.join(' · ');
  return (l.display_message || '').slice(0, 120);
}

/* השיחות של לידי השיחה - בקשה אחת, רק כשיש לידים כאלה */
async function loadLeadCalls(leads){
  const ids = leads.filter(l => l.lead_type === 'call').map(l => l.id);
  if (!ids.length){ leadCallById = new Map(); return; }
  const { data, error } = await sb.from('agent_calls')
    .select('id, lead_id, agent_id, client_id, status, duration_sec, recording_path, summary, transcript, extracted, from_number, created_at, error, archived_at, handled_at')
    .in('lead_id', ids).order('created_at', { ascending:false });
  if (error){ leadCallById = new Map(); return; }
  leadCallById = new Map();
  (data || []).forEach(c => { if (!leadCallById.has(c.lead_id)) leadCallById.set(c.lead_id, c); });
}

/* ---------- הציור ---------- */
/* סדר העדיפות: בעלים, נרכש, שיחה, אתר - ובתוך כל מקור החדש ביותר.
   ‏boardLast: מודעות מהלוח אחרי השאר - רק בלשונית "חדשים", שבה הן מחכות לצד
   לידים אמיתיים. ליד מהלוח שהסוכן/ת קידם/ה לשלב שומר על מקומו הרגיל. */
function leadsPrioritySort(list, boardLast){
  return list.slice().sort((a, b) => (boardLast ? leadIsBoard(a) - leadIsBoard(b) : 0)
    || (LEAD_PRIO[leadSrcKey(a)] - LEAD_PRIO[leadSrcKey(b)])
    || (new Date(b.created_at) - new Date(a.created_at)));
}

/* הלידים החדשים שלי בסדר העדיפות, מקובצים לפי פונה - "לחזור אליהם קודם"
   ו"מחכה לך" בדף הבית (crm-home.js) קוראים מכאן, כדי שהסדר יהיה אותו סדר */
function leadsPriorityGroups(){
  if (typeof allLeads === 'undefined' || !currentAgent) return [];
  const fresh = allLeads.filter(l => leadAwaitsReply(l) && (!l.agent_id || l.agent_id === currentAgent.id));
  return groupLeadsByVisitor(leadsPrioritySort(fresh));
}

function paintFairClicks(){
  const host = document.getElementById('fairClickHost');
  if (!host) return;
  const html = leadsTab === 'demand' || typeof fairClickBlockHtml !== 'function' ? '' : fairClickBlockHtml();
  host.innerHTML = html;
  host.hidden = !html;
}

function renderLeadsUnified(agentId){
  const listEl = document.getElementById('leadsList');
  if (!listEl) return;
  paintFairClicks();
  const active = allLeads.filter(l => !archivedLeadIds.has(l.id));
  const archived = allLeads.filter(l => archivedLeadIds.has(l.id));
  const [sched, current] = leadSplit(active, leadScheduledLater);
  leadArmDueTimer(sched, agentId);
  const [fresh, work] = leadSplit(current, l => leadStageOf(l) === 'new');

  /* כל מונה כאן סופר פונים ולא שורות ב-leads, כמו הרשימה: פונה עם שתי
     פניות הוא כרטיס אחד, ו"4" מעל רשימה של 2 נקרא כבאג (docs/lead-card.md) */
  const people = list => groupLeadsByVisitor(list).length;
  // מודעות מהלוח לא בתג שבסרגל ובסיכום (nFresh). המונה של הלשונית "חדשים"
  // סופר את מה שהיא מציגה, כולל אותן, אחרת "1" מעל ארבעה כרטיסים
  const nFresh = people(active.filter(leadAwaitsReply)), nActive = people(active);
  const nLate = people(active.filter(leadIsLate));

  accSetCount('accLeads', nFresh);
  syncLeadsSettings();
  renderClientsTop();
  accSetSummary('accLeads', nActive
    ? plural(nActive, 'ליד פתוח אחד', 'לידים פתוחים') + (nFresh ? ' · ' + plural(nFresh, 'אחד חדש', 'חדשים') : '')
      + (nLate ? ' · ' + nLate + ' באיחור' : '')
    : '');

  // הלשוניות
  const counts = { new: people(fresh), work: people(work), sched: people(sched), archive: people(archived),
                   demand: openDemandRows ? openDemandRows.filter(d => !d.mine).length : '·' };
  const schedTab = document.querySelector('#leadsTabs [data-leads-tab="sched"]');
  if (schedTab) schedTab.hidden = !leadNextReady;
  document.querySelectorAll('#leadsTabs [data-leads-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.leadsTab === leadsTab));
    b.querySelector('[data-n]').textContent = counts[b.dataset.leadsTab];
  });
  syncDemandTab();
  // המונה של "ביקוש פתוח" נטען פעם אחת גם בלי לפתוח את הלשונית, כדי שתודגש כשיש
  if (openDemandRows === null && !openDemandLoading) loadOpenDemand(true);
  alignScrollTabs(document.getElementById('leadsTabs'));
  document.getElementById('leadsSrc').hidden = leadsTab === 'demand';
  document.getElementById('leadsSearch').hidden = leadsTab === 'demand';
  const pane = document.getElementById('leadsPane');
  const split = document.getElementById('leadsSplit');
  const wide = leadsWideNow();
  leadsWatchWidth(wide);
  // ביקוש פתוח ורשימה ריקה - בלי חלונית, והרשימה ברוחב מלא
  const noPane = () => { pane.replaceChildren(); split.classList.remove('has-pane'); };
  if (leadsTab === 'demand'){ noPane(); renderOpenDemand(listEl); return; }

  const pool = { archive: archived, work, sched, new: fresh }[leadsTab] || fresh;

  // צ'יפים של מקור - רק מקורות שיש בהם משהו בלשונית הזו
  // המונה הוא מספר הכרטיסים שהלחיצה על הצ'יפ תציג
  const inSrc = (l, src) => src === 'all' || leadSrcKey(l) === src || (src === 'prop' && leadSrcKey(l) === 'site');
  const srcCount = {};
  LEAD_SRC_FILTERS.forEach(([k]) => { srcCount[k] = people(pool.filter(l => inSrc(l, k))); });
  if (leadsSrc !== 'all' && !srcCount[leadsSrc]) leadsSrc = 'all';
  document.getElementById('leadsSrc').innerHTML = LEAD_SRC_FILTERS
    .filter(([k]) => k === 'all' || srcCount[k])
    .map(([k, label]) => uiChip(label, { value:k, on: leadsSrc === k, icon:false, count: srcCount[k] })).join('');

  const q = leadsQueryParts(leadsQuery);
  const filtered = pool.filter(l => inSrc(l, leadsSrc) && leadMatchesQuery(l, q));
  // באיחור קודם (המאוחר ביותר ראשון), ו"מתוזמנים" לפי המועד הקרוב
  const byNext = (a, b) => leadNextMs(a) - leadNextMs(b);
  const [late, onTime] = leadSplit(filtered, leadIsLate);
  const sorted = leadsTab === 'archive'
    ? filtered.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    : leadsTab === 'sched' ? filtered.slice().sort(byNext)
    : late.sort(byNext).concat(leadsPrioritySort(onTime, leadsTab === 'new'));

  // לידים של אותו/ה פונה יחד - הכרטיס של הדחוף, והשאר ב"פרטים"
  const groups = groupLeadsByVisitor(sorted);

  // באנר: ליד בעלים שמחכה יותר משעה ובלעדיות עוד רצה
  const waiting = fresh.filter(l => leadExclusiveEnd(l) && Date.now() - new Date(l.created_at) > 3600e3)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0];
  const banner = document.getElementById('leadsUrgent');
  // כשהוא כבר הכרטיס הראשון (לשונית "חדשים" בלי סינון), הבלעדיות בתגית שלו
  banner.hidden = !waiting || (groups.length > 0 && groups[0].some(l => l.id === waiting.id));
  if (waiting){
    const hrs = Math.floor((Date.now() - new Date(waiting.created_at)) / 3600e3);
    document.getElementById('leadsUrgentText').textContent =
      `ליד בעלים${waiting.city ? ' ב' + waiting.city : ''} מחכה לתגובה כבר ${plural(hrs, 'שעה', 'שעות')}. הבלעדיות שלך נגמרת בקרוב.`;
    banner.dataset.lead = waiting.id;
  }

  // במחשב כל הרשימה (שורות קצרות, החלונית דביקה), בלי "עוד" - חוץ מהארכיון, שאין לו תקרה
  const paged = !wide || leadsTab === 'archive';
  const shown = paged ? Math.min(Math.max(leadsShown, LEADS_STEP), groups.length) : groups.length;
  const n = groups.length;
  let countLine = '';
  if (q) countLine = plural(n, 'ליד אחד שמתאים לחיפוש', 'לידים שמתאימים לחיפוש');
  else if (!paged) countLine = plural(n, 'ליד אחד', 'לידים');
  else if (leadsTab === 'archive') countLine = `מוצגים ${shown} מתוך ${n}`;
  else countLine = (leadsTab === 'sched' ? 'לפי המועד: ' : 'לפי סדר עדיפות: ') + `${shown} מתוך ${n}`;
  document.getElementById('leadsCountLine').textContent = n ? countLine : '';

  if (!groups.length){
    noPane();
    listEl.innerHTML = q ? '<div class="empty-state"><p>לא נמצאו לידים שמתאימים לחיפוש בלשונית הזו.</p></div>' : leadsEmptyHtml();
    const add = listEl.querySelector('[data-leads-empty]');
    if (add) add.addEventListener('click', () => {
      if (typeof openInlineForm === 'function') openInlineForm('accProperties', 'addPropertyForm', 'toggleAddProperty');
    });
    document.getElementById('leadsMore').innerHTML = '';
    return;
  }

  listEl.innerHTML = '';
  const visible = groups.slice(0, shown);
  if (wide){
    const sel = visible.find(g => g.some(l => l.id === leadsSelected)) || visible[0];
    leadsSelected = sel[0].id;
    visible.forEach(g => listEl.appendChild(buildLeadRow(g, g === sel, agentId)));
    pane.replaceChildren(buildLeadPriorityCard(sel, agentId, true));
    split.classList.add('has-pane');
  } else {
    noPane();
    visible.forEach(g => listEl.appendChild(buildLeadPriorityCard(g, agentId)));
  }

  const left = groups.length - shown;
  document.getElementById('leadsMore').innerHTML =
    (left > 0 ? `<button type="button" class="ui-more" data-leads-more>עוד ${Math.min(LEADS_STEP, left)} לידים (נשארו ${left})</button>` : '')
    + (paged && shown > LEADS_STEP && left === 0 ? `<button type="button" class="ui-link" data-leads-less>הצגת ${LEADS_STEP} בלבד</button>` : '');
}

/* ---------- במחשב: רשימה ופרטים זה לצד זה ----------
   מתי - לפי ה-CSS (‏@container על #leadsSplitWrap, ‏#leadsPane מוצגת רק ברוחב),
   כדי שהסף יהיה במקום אחד. כשהרוחב חוצה את הסף - ציור מחדש. */
function leadsWideNow(){
  const pane = document.getElementById('leadsPane');
  return !!pane && getComputedStyle(pane).display !== 'none';
}
let leadsWideObs = null, leadsWideWas = null;
function leadsWatchWidth(wide){
  leadsWideWas = wide;
  if (leadsWideObs || typeof ResizeObserver !== 'function') return;
  leadsWideObs = new ResizeObserver(entries => {
    // רוחב 0 = האזור הוסתר (ניווט, אקורדיון סגור): לא מציירים מה שלא נראה
    if (!entries[0].contentRect.width) return;
    if (leadsWideNow() !== leadsWideWas) leadsRenderSafe();
  });
  leadsWideObs.observe(document.getElementById('leadsSplitWrap'));
}
// בחירת שורה: רק השורה המסומנת והחלונית, בלי לצייר את הרשימה (הפוקוס נשאר בשורה)
function leadsPick(group, agentId){
  const id = group[0].id;
  leadsSelected = id;
  document.querySelectorAll('#leadsList .lp-row').forEach(r => {
    if (r.dataset.leadId === id) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');
  });
  document.getElementById('leadsPane').replaceChildren(buildLeadPriorityCard(group, agentId, true));
}

/* מעבר ללשונית ולמקור (קישור עמוק, באנר, אריח): גם מנקה את החיפוש, אחרת חיפוש
   שנשאר מסתיר את הליד שעוברים אליו. ‏select - הליד שנפתח (פרטים, החלונית במחשב). */
function leadsResetView(tab, src, select){
  leadsTab = tab; leadsSrc = src || 'all'; leadsShown = LEADS_STEP;
  leadsQuery = '';
  const search = document.getElementById('leadsSearch');
  if (search) search.value = '';
  if (select){ leadsSelected = select; leadsOpenDetails.add(select); }
}

/* החיפוש: מילים בשם או בעיר, ומספר (3 ספרות ומעלה) בטלפון. בליד נעול הטלפון ממוסך,
   ולכן נמצא רק לפי מה שגלוי בו. הטקסט - SearchCore.textHas כמו חיפוש הנכסים
   (גרשיים, "בעפולה"), כשהוא כבר נטען; הטלפון - כמו החיפוש בכותרת
   (‏_crm_search_phone_match: ‏972 → 0, ומ-9 ספרות - 9 האחרונות). */
let leadsCoreAsked = false;
function leadsQueryParts(text){
  const t = String(text || '').trim();
  if (!t) return null;
  const digits = callLocalPhone(t);
  const q = { text: t.replace(/[\d\-+()]/g, ' ').replace(/\s+/g, ' ').trim(), digits: digits.length >= 3 ? digits : '' };
  // המפענח נטען פעם אחת; ציור מחדש רק אם נטען בהצלחה (כשל = נשארים עם ההתאמה הפשוטה)
  if (q.text && !crmQueryReady() && !leadsCoreAsked){
    leadsCoreAsked = true;
    ensureCrmQuery().then(ok => { if (ok && crmQueryReady() && leadsQuery) leadsRenderSafe(); }).catch(() => {});
  }
  return q.text || q.digits ? q : null;
}
function leadMatchesQuery(l, q){
  if (!q) return true;
  if (q.text){
    const hay = leadDisplayName(l, leadCallById.get(l.id)) + ' ' + (l.city || '');
    const ok = crmQueryReady() ? SearchCore.textHas(hay, q.text)
      : q.text.toLowerCase().split(' ').every(w => hay.toLowerCase().includes(w));
    if (!ok) return false;
  }
  if (q.digits){
    // בליד נעול הטלפון ממוסך: הספרות הגלויות אינן המספר, והתאמה עליהן הייתה מסגירה ממנו
    if (l.status !== 'unlocked') return false;
    const ph = callLocalPhone(l.display_phone);
    if (!(q.digits.length >= 9 ? ph.endsWith(q.digits.slice(-9)) : ph.includes(q.digits))) return false;
  }
  return true;
}
// השם שהכרטיס, השורה והחיפוש מציגים: מהליד, מהשיחה, ובליד שיחה בלי שם - הטלפון
function leadDisplayName(lead, call){
  return lead.display_name || (call && call.extracted && call.extracted.caller_name)
    || (leadSrcKey(lead) === 'call' ? callLocalPhone(lead.display_phone) : 'ללא שם');
}

function leadsEmptyHtml(){
  if (leadsTab === 'archive') return '<div class="empty-state"><p>אין לידים בארכיון.</p></div>';
  if (leadsTab === 'work') return '<div class="empty-state"><p>אין לידים בטיפול.</p><p>ליד שסימנת טופל עובר לכאן.</p></div>';
  if (leadsTab === 'sched') return '<div class="empty-state"><p>אין לידים מתוזמנים.</p><p>ב"תוצאה" ← "לחזור במועד" קובעים מתי לחזור, והליד מחכה כאן עד המועד.</p></div>';
  if (allLeads.length === 0){
    return '<div class="empty-state"><p>אין לידים עדיין.</p>'
      + '<p>פנייה מהאתר, שיחה למספר וירטואלי או ליד שנרכש יופיעו כאן.</p>'
      + '<button type="button" class="ui-btn" data-leads-empty="property">נכס חדש</button></div>';
  }
  return '<div class="empty-state"><p>אין לידים חדשים. כל הכבוד.</p></div>';
}

function leadsSkeletonHtml(){
  const bar = '<div class="lp-skel" aria-hidden="true"><span></span><span><i></i><i></i></span></div>';
  return '<div class="lp-skel-wrap" role="status"><span class="sr-only">טוען לידים</span>' + bar + bar + bar + '</div>';
}

/* ליד שנמסר בהפנייה נשאר ברשימה של מי שמסר/ה (גלוי לו/ה בכוונה, docs/office-referrals.md),
   ולכן הכרטיס אומר מפורשות למי, ממי ומתי. בלי השורה הזו הוא נראה כליד שעדיין שלך */
function leadReferralLineHtml(lead){
  const t = typeof referralNote === 'function' ? referralNote(lead, true) : '';
  return t ? `<p class="lp-referral"><span class="ui-tag ui-tag--accent">${esc(t)}</span></p>` : '';
}

/* מה שהכרטיס ושורת הרשימה (במחשב) מציגים על הליד - חישוב אחד לשניהם */
function leadCardInfo(group){
  const lead = group[0];
  const src = leadSrcKey(lead);
  const meta = LEAD_SRC[src];
  const call = leadCallById.get(lead.id);
  const stage = leadStageOf(lead);
  const locked = lead.status !== 'unlocked';
  const archived = archivedLeadIds.has(lead.id);
  const excl = leadExclusiveEnd(lead);
  const urgent = !!excl && stage === 'new';
  const name = leadDisplayName(lead, call);

  const nextMs = leadNextMs(lead);
  const late = leadIsLate(lead);
  // תגית אחת: בלעדיות שרצה על ליד חדש, אחר כך "באיחור", אחרת השלב. המקור והזמן בשורת הפרטים.
  // לא "חדש": ליד שמחכה מסומן בנקודה ובפס, ו"חדש" על כל כרטיס בלשונית "חדשים" הוא רעש
  const tag = urgent
    ? `<span class="ui-tag ui-tag--urgent">בלעדיות עוד ${esc(plural(Math.max(1, Math.ceil((excl - Date.now()) / 3600e3)), 'שעה', 'שעות'))}</span>`
    : late ? '<span class="ui-tag ui-tag--urgent">באיחור</span>'
    : stage !== 'new' ? leadStageTagHtml(lead) : '';
  const nextLine = [nextMs ? 'לחזור: ' + leadWhenText(nextMs) : '',
    leadAttemptsText((leadWork.get(lead.id) || {}).attempts)].filter(Boolean).join(' · ');
  let srcLine = meta.label;
  if (group.length > 1) srcLine += ' · ' + plural(group.length, 'פנייה אחת', 'פניות');
  else if (lead.source_detail && src !== 'owner') srcLine += ' · ' + lead.source_detail;
  // "למה עכשיו" רק כשהוא אומר משהו שהתגית והמקור לא אומרים
  let why = '';
  if (src === 'call' && call && call.status && call.status !== 'answered') why = 'התקשר/ה ולא נענה/תה';
  else if (src === 'call' && callCutOff(call)) why = 'השיחה לא הסתיימה - כדאי לחזור';
  // ליד שמסרתי הלאה: הטיפול אצל מישהו/י אחר/ת
  if (lead.referred_by && currentAgent && lead.referred_by === currentAgent.id && lead.agent_id !== currentAgent.id){
    const handler = typeof officeMemberName === 'function' ? officeMemberName(lead.agent_id) : '';
    why = 'הופנה לטיפול ' + (handler || 'סוכן/ת אחר/ת') + '. מעקב בלבד';
  }
  const wants = leadWants(lead, call);
  const when = leadWhen(lead.created_at);
  const unread = leadAwaitsReply(lead);
  return { lead, src, call, locked, archived, urgent, name, late, tag, nextLine, srcLine, why, wants, when, unread };
}

/* כרטיס העדיפות (סקירת העיצוב 4.12.2026, docs/lead-card.md): מי, מה רוצה, ושלוש
   פעולות - חיוג, וואטסאפ ו"תוצאה". שאר הפעולות בתפריט "⋯" (leadSecondaryActions
   ב-crm.js, אותה רשימה של הכרטיס המלא), והצורך, השלב, ההערה והשיחה נפתחים ב"פרטים"
   בלי לחזור על השם והטלפון. הסדר הוא העדיפות, בלי מספר.
   ‏inPane: בחלונית הפרטים במחשב - הפרטים פתוחים תמיד, בלי הכפתור שלהם, ובלי
   leadsOpenDetails (אחרת כל ליד שנצפה בחלונית נפתח מורחב כשחוזרים לרוחב טלפון). */
function buildLeadPriorityCard(group, agentId, inPane){
  const { lead, src, call, locked, archived, urgent, name, late, tag, nextLine, srcLine, why, wants, when, unread } = leadCardInfo(group);
  const facts = src === 'call' ? leadCallFacts(call) : [];
  const phone = locked ? '' : (lead.display_phone || '');
  const el = document.createElement('article');
  el.className = 'ui-scope lp-card' + (urgent || late ? ' is-urgent' : '') + (unread ? ' is-unread' : '');
  el.dataset.leadId = lead.id;
  el.innerHTML =
    `<div class="lp-head">`
    + `<span class="lp-avatar" aria-hidden="true">${esc(String(name).trim().charAt(0) || '?')}</span>`
    + `<div class="lp-who"><div class="lp-top"><div class="lp-name">${unread ? '<span class="lp-dot" aria-hidden="true"></span>' : ''}<bdi dir="auto">${esc(name)}</bdi></div>`
    + `<div class="lp-tags">${tag}${leadAgentPhoneTagHtml(lead)}</div></div>`
    + `<div class="lp-meta">${phone ? `<bdi class="lp-phone" dir="ltr">${esc(phone)}</bdi><span aria-hidden="true">·</span>` : ''}`
    + `<span>${esc(srcLine)}</span><span aria-hidden="true">·</span>`
    + `<span class="lp-time" title="${esc(when.title)}"${when.title ? ` aria-label="${esc(when.title)}"` : ''}>${esc(when.text)}</span></div></div>`
    + `</div>`
    + leadReferralLineHtml(lead)
    + (wants ? `<p class="lp-wants">${esc(wants)}</p>` : '')
    + (nextLine && !archived ? `<p class="lp-next${late ? ' is-late' : ''}">${esc(nextLine)}</p>` : '')
    + (why ? `<p class="lp-why">${esc(why)}</p>` : '')
    + (facts.length ? `<div class="lp-facts" aria-label="מה זוהה בשיחה">${facts.map(f => `<span class="ui-tag">${esc(f)}</span>`).join('')}</div>` : '')
    + `<div class="lp-quick"></div>`
    + `<div class="lp-outcome" hidden></div>`
    + `<div class="lp-foot"></div>`
    + `<div class="lp-details" hidden></div>`;

  const quick = el.querySelector('.lp-quick');
  const foot = el.querySelector('.lp-foot');
  const tel = String(lead.display_phone || '').replace(/[^\d+]/g, '');
  const telOk = tel.replace(/\D/g, '').length >= 9;
  const wa = !locked ? waLink(lead.display_phone) : null;
  const addBtn = (parent, label, cls, attrs, fn) => {
    const isLink = attrs && attrs.href;
    const b = document.createElement(isLink ? 'a' : 'button');
    if (!isLink) b.type = 'button';
    b.className = cls;
    b.innerHTML = label;
    Object.entries(attrs || {}).forEach(([k, v]) => b.setAttribute(k, v));
    if (fn) b.addEventListener('click', fn);
    parent.appendChild(b);
    return b;
  };
  // חיוג ווואטסאפ: מתעדים מענה (markLeadResponded) ומקדמים ל"יצרתי קשר".
  // "תוצאה" היא רק השלב, בלי first_response_at (הסקיל lead-card, כלל 2).
  const contacted = (kind) => {
    crmTrackLead(kind);
    markLeadResponded(lead);
    if (leadWorkReady && leadStageOf(lead) === 'new') saveLeadWork(lead, { stage:'contacted' }).then(ok => { if (ok) renderLeads(agentId); });
  };
  if (locked){
    // הרכישה עצמה (המחיר, המכסה, האישור) ב-claimLead, כמו בכרטיס המלא
    const cost = claimCost(lead);
    addBtn(quick, cost.price > 0 ? 'פתיחת הליד · ' + esc(shekel(cost.price)) : 'פתיחת הליד', 'ui-btn lp-q lp-q-unlock',
      null, e => claimLead(lead, e.currentTarget, agentId));
    // למה המחיר הזה (מכסה, חסימה) - גלוי ולא ב-title, שאין לו מקום במגע
    const costWhy = cost.blocked || cost.note;
    if (costWhy) quick.insertAdjacentHTML('beforeend', `<p class="lp-hint">${esc(costWhy)}</p>`);
  } else {
    if (telOk) addBtn(quick, 'חיוג', 'ui-btn lp-q lp-q-call', { href:'tel:' + tel, 'aria-label':'חיוג אל ' + name }, () => contacted('call'));
    if (wa) addBtn(quick, 'וואטסאפ', 'ui-btn lp-q lp-q-wa', {
      href: wa + '?text=' + encodeURIComponent(leadWhatsAppText(lead, leadPropertyContext(lead))),
      target:'_blank', rel:'noopener', 'aria-label':'וואטסאפ אל ' + name,
    }, () => contacted('whatsapp'));
    // מודעה בלוח בלי מספר: הדרך היחידה היא המודעה, והלחיצה נספרת כמענה
    const boardUrl = !telOk && !wa ? leadCardListingHref(lead) : '';
    const boardLabel = boardUrl ? boardListingLabel(lead) : '';
    if (boardUrl && boardLabel){
      addBtn(quick, esc(boardLabel), 'ui-btn lp-q lp-q-call', { href: boardUrl, target:'_blank', rel:'noopener',
        title:'המודעה המקורית. המערכת לא פונה לבעלים' }, () => markLeadResponded(lead));
    }
    if (!archived && leadWorkReady){
      const oc = addBtn(quick, 'תוצאה', 'ui-btn ui-btn--secondary lp-q lp-q-outcome',
        { 'aria-expanded':'false', 'aria-label':'מה קרה עם ' + name }, () => toggleLeadOutcome(el, lead, agentId, call));
      oc.dataset.lpOutcome = '1';
    }
  }
  if (!quick.childElementCount) quick.hidden = true;

  if (inPane){
    const box = el.querySelector('.lp-details');
    box.hidden = false;
    fillLeadDetails(box, group, agentId);
  } else {
    const det = addBtn(foot, 'פרטים', 'ui-link lp-details-btn', { 'aria-expanded':'false' }, () => toggleLeadDetails(el, group, agentId));
    det.dataset.lpDetails = '1';
  }
  foot.appendChild(leadMoreMenu(lead, agentId, archived, call));

  if (!inPane && leadsOpenDetails.has(lead.id)) toggleLeadDetails(el, group, agentId, true);
  return el;
}

/* שורה ברשימה של המחשב: מי, תגית אחת, ומה רוצה (או המקור והזמן). הפעולות בחלונית */
function buildLeadRow(group, selected, agentId){
  const { lead, urgent, late, name, tag, srcLine, wants, when, unread } = leadCardInfo(group);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lp-row' + (urgent || late ? ' is-urgent' : '') + (unread ? ' is-unread' : '');
  b.dataset.leadId = lead.id;
  b.addEventListener('click', () => leadsPick(group, agentId));
  if (selected) b.setAttribute('aria-current', 'true');
  b.innerHTML = `<span class="lp-avatar" aria-hidden="true">${esc(String(name).trim().charAt(0) || '?')}</span>`
    + `<span class="lp-row-main"><span class="lp-row-top"><span class="lp-name">${unread ? '<span class="lp-dot" aria-hidden="true"></span>' : ''}<bdi dir="auto">${esc(name)}</bdi></span>`
    + `<span class="lp-row-time">${esc(when.text)}</span></span>`
    + `<span class="lp-row-sub"><span class="lp-row-text">${esc(wants || srcLine)}</span>${tag}</span></span>`;
  return b;
}

/* תפריט "⋯": הפעולות המשניות של הכרטיס המלא (leadSecondaryActions), ו"הוספה
   כלקוח/ה". נבנה בפתיחה, כי בכל כרטיס הוא נשאר סגור כמעט תמיד. */
function leadMoreMenu(lead, agentId, archived, call){
  const menu = document.createElement('details');
  menu.className = 'lp-more';
  menu.innerHTML = '<summary class="ui-icon-btn" aria-label="עוד פעולות"><span aria-hidden="true">⋯</span></summary><div class="lp-more-list" role="group" aria-label="עוד פעולות"></div>';
  menu.addEventListener('toggle', () => {
    const list = menu.querySelector('.lp-more-list');
    if (!menu.open || list.childElementCount) return;
    if (lead.status === 'unlocked' && !archived){
      addCardAction(list, { label:'👤 הוספה כלקוח/ה', onClick: () => leadToClient(lead, call) });
    }
    leadSecondaryActions(list, lead, agentId, archived);
  });
  // ‏<details> לא נסגר לבד בבחירת פריט וב-Escape (הלחיצה בחוץ - המאזין למטה)
  menu.addEventListener('click', e => {
    if (e.target.closest('.lp-more-list button, .lp-more-list a')) menu.open = false;
  });
  menu.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus();
  });
  return menu;
}

// לחיצה מחוץ לתפריט "⋯" סוגרת אותו - מאזין אחד לכל הכרטיסים
document.addEventListener('click', e => {
  document.querySelectorAll('details.lp-more[open]').forEach(m => { if (!m.contains(e.target)) m.open = false; });
});

/* "תוצאה": מה קרה עם הליד, בבחירה אחת. השלב נשמר ב-lead_work (saveLeadWork, לפי
   הסוכן/ת), ולא זז אחורה. "לא ענה" ו"לחזור במועד" פותחים בורר מועד (מתי לחזור,
   leadSetNext), "נקבעה פגישה" את טופס היומן, "הפך/ה ללקוח/ה" את טופס הלקוח/ה,
   ו"לא רלוונטי" את הארכוב (ששואל על השלב הסופי). "דיברנו", "לקוח/ה" ו"נסגר"
   מסירים את המועד שנקבע. זה דיווח עצמי: לא markLeadResponded (הסקיל lead-card, כלל 2).
   [תוצאה, תווית, השלב שאליו היא מקדמת, מה עוד קורה]. בלי "מה עוד" - שם השלב
   מ-LEAD_STAGE_LABEL (crm.js), כדי ששינוי שם של שלב יגיע גם לכאן. */
const LEAD_OUTCOMES = [
  ['contacted', 'דיברנו', 'contacted', ''],
  ['no_answer', 'לא ענה', '', 'ניסיון בלי מענה, ומתי לנסות שוב'],
  ['callback', 'לחזור במועד', 'contacted', 'מתי לחזור'],
  ['meeting', 'נקבעה פגישה / סיור', 'meeting', 'פגישה ביומן'],
  ['client', 'הפך/ה ללקוח/ה', 'contacted', 'כרטיס לקוח/ה עם מה שזוהה'],
  ['won', 'נסגר בהצלחה', 'won', ''],
  ['not_relevant', 'לא רלוונטי', '', 'לארכיון'],
];
function toggleLeadOutcome(card, lead, agentId, call){
  const box = card.querySelector('.lp-outcome');
  const btn = card.querySelector('[data-lp-outcome]');
  const open = box.hidden;
  box.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const stage = leadStageOf(lead);
  // לפני המיגרציה אין עמודת ניסיונות, ו"לא ענה" לא היה נשמר. ליד שנסגר - בלי מועד
  // (lead_set_next דוחה final_stage): רק הערה, "לקוח/ה" ו"לא רלוונטי"
  const closed = LEAD_FINAL_STAGES.includes(stage);
  const list = LEAD_OUTCOMES.filter(o => (leadNextReady || o[0] !== 'no_answer')
    && !(closed && ['no_answer', 'callback', 'meeting', 'contacted'].includes(o[0])));
  box.innerHTML = `<div class="lp-oc-list" role="group" aria-label="מה קרה עם הליד">`
    + list.map(([k, label, to, sub]) => `<button type="button" class="lp-oc" data-oc="${k}"${k === stage ? ' aria-pressed="true"' : ''}>`
      + `<b>${esc(label)}</b><span>${esc(sub || 'השלב: ' + LEAD_STAGE_LABEL[to])}</span></button>`).join('')
    + `</div><label class="lp-oc-note-wrap"><span class="sr-only">הערה</span>`
    + `<textarea class="lp-oc-note" rows="2" maxlength="500" placeholder="הערה למעקב (לא חובה)"></textarea></label>`;
  box.querySelector('.lp-oc-list').addEventListener('click', e => {
    const b = e.target.closest('[data-oc]');
    if (b) applyLeadOutcome(lead, b.dataset.oc, box.querySelector('.lp-oc-note').value, agentId, call, b);
  });
  box.querySelector('[data-oc]').focus();
}

/* הכתיבה עצמה במסד (‏lead_apply_outcome, ‏20280105090000): השלב, ההערה, הניסיונות
   ומה נסגר ביומן - בטרנזקציה אחת, והשורה חוזרת אחרי הטריגרים. לפני שהמיגרציה
   רצה (leadNextReady = false) - השלב וההערה ישירות, כמו בשלב 1. */
async function applyLeadOutcome(lead, kind, noteText, agentId, call, btn){
  const card = btn.closest('.lp-card');
  const name = lead.display_name || '';
  if (kind === 'not_relevant'){ archiveLead(lead, btn, agentId); return; }
  const was = leadStageOf(lead);
  btn.disabled = true;
  let row;
  if (leadNextReady){
    const { data, error } = await sb.rpc('lead_apply_outcome', { p_lead_id: lead.id, p_kind: kind, p_note: noteText || null });
    if (error){ btn.disabled = false; showToast('השמירה נכשלה: ' + heErr(error)); return; }
    row = data;
    leadWork.set(lead.id, row);
    scheduleNavCounts();
  } else {
    const cur = leadWork.get(lead.id) || {};
    const patch = {};
    const text = String(noteText || '').trim();
    if (text) patch.note = ((cur.note ? cur.note + '\n' : '') + tabShortDate(new Date()) + ': ' + text).slice(-2000);
    const target = (LEAD_OUTCOMES.find(o => o[0] === kind) || [])[2];
    if (target && LEAD_STAGE_ORDER.indexOf(target) > LEAD_STAGE_ORDER.indexOf(was)) patch.stage = target;
    if (Object.keys(patch).length && !(await saveLeadWork(lead, patch))){ btn.disabled = false; return; }
    row = leadWork.get(lead.id) || {};
  }
  btn.disabled = false;
  const moved = (row.stage || 'new') !== was;
  if (was === 'new' && moved) crmTrackLead('handled');
  // "פגישה" במסלול בלי יומן: המועד שלה הוא "מתי לחזור". ‏row.agenda - הגייט של המסד
  // (מסלול וחיוב), לא assistantTierOk שבודק מסלול בלבד
  const pick = kind === 'no_answer' || kind === 'callback' || (kind === 'meeting' && row.agenda === false);
  if (pick && leadNextReady && card){ leadShowScheduler(card, lead, agentId, kind); return; }
  renderLeads(agentId);
  if (kind === 'callback') openAgendaForm({ kind:'task', title: name ? 'לחזור ל' + name : 'לחזור לליד', leadId: lead.id });
  else if (kind === 'meeting') openAgendaForm({ kind:'meeting', title: name ? 'פגישה עם ' + name : 'פגישה', leadId: lead.id });
  else if (kind === 'client') leadToClient(lead, call);
  else showToast(moved ? 'השלב עודכן: ' + LEAD_STAGE_LABEL[row.stage]
    : String(noteText || '').trim() ? 'ההערה נשמרה' : 'השלב כבר ' + LEAD_STAGE_LABEL[was] + ', בלי שינוי');
}

/* בורר "מתי לחזור" בתוך "תוצאה": ארבע אפשרויות מהירות (המועד המדויק מתחת לכל
   אחת) ומועד חופשי. יום שנופל בשבת עובר ליום ראשון. */
function leadSchedOptions(){
  const at = (days, h) => {
    const d = agendaDayStart(days); d.setHours(h);
    if (d.getDay() === 6) d.setDate(d.getDate() + 1);
    return d;
  };
  // התווית נגזרת מהתאריך הסופי (אחרי דילוג השבת), כדי שלא תאמר "מחר" על יום ראשון
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const label = d => {
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((day - agendaDayStart(0)) / 864e5);
    return (diff === 0 ? 'היום' : diff === 1 ? 'מחר' : 'ביום ' + DAYS[d.getDay()]) + (d.getHours() < 12 ? ' בבוקר' : ' אחר הצהריים');
  };
  const soon = new Date(Date.now() + 2 * 3600e3);
  soon.setMinutes(Math.ceil(soon.getMinutes() / 15) * 15, 0, 0);
  // "בעוד שעתיים" רק בשעות שמתקשרים (8:00-21:00) ולא בשבת. אחרת אחר הצהריים:
  // היום אם 16:00 עוד לפנינו (אחרי חצות), ואם לא - מחר
  const today16 = at(0, 16);
  const firstAt = soon.getHours() >= 8 && soon.getHours() < 21 && soon.getDay() !== 6 ? null
    : today16 > Date.now() + 3600e3 ? today16 : at(1, 16);
  const second = at(1, 10);
  let third = at(2, 10);
  if (third <= second) third = at(3, 10);   // שישי: מחר ומחרתיים נופלים שניהם על יום ראשון
  return [firstAt ? [label(firstAt), firstAt] : ['בעוד שעתיים', soon],
    [label(second), second], [label(third), third], ['בעוד שבוע', at(7, 10)]].sort((x, y) => x[1] - y[1]);
}

function leadShowScheduler(card, lead, agentId, kind){
  const box = card.querySelector('.lp-outcome');
  box.hidden = false;
  const opts = leadSchedOptions();
  const attempts = leadAttemptsText((leadWork.get(lead.id) || {}).attempts);
  const head = kind === 'meeting' ? 'מתי הפגישה?'
    : kind === 'no_answer' ? (attempts || 'לא ענה') + '. מתי לנסות שוב?' : 'מתי לחזור?';
  // אלמנט חדש ולא innerHTML על הקופסה: המאזין יושב עליו ונעלם איתו, ולא נצבר בפתיחה הבאה
  const wrap = document.createElement('div');
  wrap.className = 'lp-sched';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', head);
  wrap.innerHTML = `<p class="lp-sched-h">${esc(head)}</p>`
    + `<div class="lp-sched-opts">` + opts.map(([label, d], i) => `<button type="button" class="lp-oc" data-sched="${i}">`
      + `<b>${esc(label)}</b><span>${esc(leadWhenText(d.getTime()))}</span></button>`).join('') + `</div>`
    + `<div class="lp-sched-custom"><label><span>מועד אחר</span><input type="datetime-local" class="lp-sched-input"></label>`
    + `<button type="button" class="ui-btn ui-btn--secondary" data-sched="custom">קביעה</button></div>`
    + `<button type="button" class="ui-link" data-sched="none">בלי מועד</button>`;
  box.replaceChildren(wrap);
  wrap.addEventListener('click', async e => {
    const b = e.target.closest('[data-sched]');
    if (!b) return;
    const v = b.dataset.sched;
    if (v === 'none'){ renderLeads(agentId); return; }
    const d = v === 'custom' ? new Date(wrap.querySelector('.lp-sched-input').value) : opts[Number(v)][1];
    if (!d || isNaN(d)){ showToast('צריך לבחור תאריך ושעה'); return; }
    if (d < Date.now()){ showToast('המועד כבר עבר - צריך לבחור מועד עתידי'); return; }
    b.disabled = true;
    const mode = await leadSetNext(lead, d, kind === 'meeting' ? 'פגישה' : 'לחזור');
    b.disabled = false;
    if (!mode) return;
    renderLeads(agentId);
    showToast((kind === 'meeting' ? 'פגישה ' : 'לחזור ') + leadWhenText(d.getTime()) + (mode === 'agenda' ? ' · נוסף ליומן עם תזכורת' : ''));
  });
  wrap.querySelector('[data-sched]').focus();
}

/* קביעת המועד במסד (‏lead_set_next): במסלול עם יומן - משימת "שיחה" עם התזכורות
   שלה במקום המשימות הקודמות של הליד, וב-Pay&GO - המועד בלבד (החלטת תומר,
   5.12.2026). איזה מסלול - המסד מחליט, באותו גייט של היומן. מחזיר 'agenda' / 'lead' / null. */
async function leadSetNext(lead, at, verb){
  const name = lead.display_name || '';
  const { data, error } = await sb.rpc('lead_set_next', { p_lead_id: lead.id, p_at: at.toISOString(),
    p_title: verb === 'פגישה' ? (name ? 'פגישה עם ' + name : 'פגישה') : (name ? 'לחזור ל' + name : 'לחזור לליד') });
  const msg = (error && error.message) || '';
  if (error || !data){ showToast(/bad_time/.test(msg) ? 'המועד צריך להיות מעכשיו ועד שנה קדימה'
    : /final_stage/.test(msg) ? 'הליד סגור. כדי לקבוע מועד, צריך קודם להחזיר אותו לשלב פתוח ב"פרטים"' : agendaErrorText(error)); return null; }
  leadWork.set(lead.id, data);
  scheduleNavCounts();
  if (data.mode === 'agenda') loadAgenda().catch(() => {});
  return data.mode;
}

/* מדידה של הפעולות בלי לפתוח את הכרטיס. ב-CRM אין events.js, אז בלי
   shukTrack אותה דחיפה יוצאת ל-dataLayer. בלי שם, טלפון או מזהה ליד. */
function crmTrackLead(kind){
  try {
    if (typeof window.shukTrack === 'function'){
      if (kind === 'call') window.shukTrack('crm_lead_call', {});
      else if (kind === 'whatsapp') window.shukTrack('crm_lead_whatsapp', {});
      else if (kind === 'handled') window.shukTrack('crm_lead_handled', {});
      else if (kind === 'undo') window.shukTrack('crm_lead_handled_undo', {});
      return;
    }
    const name = kind === 'call' ? 'crm_lead_call'
      : kind === 'whatsapp' ? 'crm_lead_whatsapp'
      : kind === 'handled' ? 'crm_lead_handled'
      : kind === 'undo' ? 'crm_lead_handled_undo' : '';
    if (!name) return;
    window.dataLayer = window.dataLayer || [];
    const path = ((location.pathname || '').split('/').pop() || 'crm').replace(/\.html$/, '') || 'crm';
    window.dataLayer.push({ event: name, page_type: path });
  } catch (e) { /* מדידה לא חוסמת חיוג */ }
}

/* "טופל" מהרשימה: השלב עובר מ"חדש" ל"נוצר קשר ראשוני" (saveLeadWork),
   בלי mark_lead_responded. ביטול בטוסט מחזיר את השלב הקודם כחמש שניות. */
function leadMarkHandled(lead, agentId){
  if (!lead || !leadWorkReady || lead.status !== 'unlocked') return;
  if (archivedLeadIds.has(lead.id) || leadStageOf(lead) !== 'new') return;
  const who = agentId || (currentAgent && currentAgent.id);
  saveLeadWork(lead, { stage:'contacted' }).then(ok => {
    if (!ok) return;
    renderLeads(who);
    crmTrackLead('handled');
    const undo = () => {
      saveLeadWork(lead, { stage:'new' }).then(back => {
        if (!back) return;
        crmTrackLead('undo');
        renderLeads(who);
        showToast('הסימון בוטל');
      });
    };
    if (typeof showUndoToast === 'function') showUndoToast('הליד סומן כטופל', undo, 5000);
    else showToast('הליד סומן כטופל');
  });
}

/* "פרטים": מה שהכרטיס לא מציג - הצורך, הנכס וההודעה, השלב וההערה, והשיחה.
   ליד יחיד - "מה רוצה" של הכרטיס המלא (leadNeedHtml), בלי השם, הטלפון והפעולות
   שכבר למעלה, ואחריו השיחה.
   כמה לידים של אותו/ה פונה - הקבוצה כמו קודם, ליד ליד. */
function toggleLeadDetails(card, group, agentId, forceOpen){
  const box = card.querySelector('.lp-details');
  const btn = card.querySelector('[data-lp-details]');
  const open = forceOpen || box.hidden;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'סגירת הפרטים' : 'פרטים';
  const id = group[0].id;
  if (!open){ leadsOpenDetails.delete(id); return; }
  leadsOpenDetails.add(id);
  if (!box.firstChild) fillLeadDetails(box, group, agentId);
}

function fillLeadDetails(box, group, agentId){
  if (group.length > 1){
    const tab = buildLeadGroupTab(group, agentId);
    box.appendChild(tab);
    const head = tab.querySelector('.prop-tab-head');
    if (head && head.getAttribute('aria-expanded') !== 'true') head.click();
    return;
  }
  const lead = group[0];
  box.innerHTML = '<div class="lead-card lc lp-need">' + leadNeedHtml(lead, true) + '</div>';
  if (lead.status !== 'unlocked') return;
  const work = box.querySelector('.lc-work');
  if (leadWorkReady) buildLeadWork(work, lead, archivedLeadIds.has(lead.id), () => renderLeads(agentId));
  const call = leadCallById.get(lead.id);
  if (call) box.appendChild(leadCallBlock(call, leadWorkReady ? work : null, lead.id));
  fillLeadExtras(box, lead, call);
}

/* "היסטוריה" ו"התאמות" בפרטי ליד פתוח (שלב 5, docs/lead-card.md). ההיסטוריה היא אותו יומן
   של כרטיס הלקוח/ה (lead_timeline -> _contact_timeline: פניות קודמות של אותו טלפון, יומן
   התוצאות, היומן, וואטסאפ ומיניסייט) ולצדו השיחות מאותו מספר; ההתאמות - lead_matches: לליד
   של מחפש/ת נכסים משלושת המאגרים לפי client_property_match, ולליד של בעלים - לקוחות שמחפשים
   נכס כזה. ליד נעול לא מגיע לכאן (fillLeadDetails), והמסד מחזיר לו null בכל מקרה. אם
   הפונקציות עוד לא במסד (האתר עולה לפני המיגרציה) - בלי החלק הזה, בשקט. */
/* החלונית מציירת את הפרטים מחדש בכל renderLeads (כל שמירה, לשונית או סינון). ההיסטוריה נטענת
   שוב, כי "תוצאה" שנבחרה צריכה להופיע בה; ההתאמות (client_property_match על כל המאגר) נשמרות לליד
   עד שקובץ הלקוחות נטען מחדש (loadClients מנקה). כשל לא נשמר. */
const leadMatchesCache = new Map();
function leadMatchesLoad(id){
  if (!leadMatchesCache.has(id)){
    leadMatchesCache.set(id, sb.rpc('lead_matches', { p_lead_id: id })
      .then(res => { if (res.error) leadMatchesCache.delete(id); return res; }));
  }
  return leadMatchesCache.get(id);
}
function fillLeadExtras(box, lead, call){
  const wrap = document.createElement('div');
  wrap.className = 'lp-extra';
  wrap.innerHTML = '<p class="lp-sec-note">טוען היסטוריה והתאמות...</p>';
  box.appendChild(wrap);
  Promise.all([
    sb.rpc('lead_timeline', { p_lead_id: lead.id }),
    leadMatchesLoad(lead.id),
    loadClientCalls({ phone: lead.display_phone }),
  ]).then(([tl, m, calls]) => {
    if (rpcMissing(tl.error) && rpcMissing(m.error)){ wrap.remove(); return; }
    wrap.innerHTML = (rpcMissing(m.error) ? '' : leadMatchesHtml(m.error ? { failed: true } : m.data))
      + '<section class="lp-sec"><h4 class="lp-sec-h">היסטוריה</h4><div class="lp-hist">'
      + contactHistoryHtml(calls, tl, '<p class="lp-sec-note">אין עדיין קשר מתועד מעבר לפנייה הזו. מה שתבחר/י ב"תוצאה" יירשם כאן.</p>',
        true, call && call.id)
      + '</div></section>';
  }).catch(() => {
    wrap.innerHTML = '<p class="lp-sec-note">ההיסטוריה וההתאמות לא נטענו. אפשר לסגור את הפרטים ולפתוח שוב.</p>';
  });
}

/* ההתאמות. הכותרת אומרת לפי מה נספר (עיר, עסקה וסוג, ובחדרים ובמחיר רק כשידועים),
   כי "3 נכסים מתאימים" בלי זה נראה כמו התאמה מלאה לליד שאמר רק עיר. */
function leadRoomsText(min, max){
  if (!min && !max) return '';
  return (min && max ? (min === max ? min : min + '-' + max) : min ? 'מ-' + min : 'עד ' + max) + ' חד׳';
}
function leadMatchCriteria(c){
  if (!c) return '';
  const price = c.price || c.max_price;
  // מצד המחפש/ת: גם בליד של בעלים שמוכר/ת, מי שמחפש/ת נכס כזה רוצה לקנות
  return [c.deal_type === 'rent' ? 'שכירות' : 'קנייה', c.property_type, c.city,
    c.rooms ? c.rooms + ' חד׳' : leadRoomsText(c.min_rooms, c.max_rooms),
    price ? 'עד ' + shekel(price) : ''].filter(Boolean).join(' · ');
}
// קישור לכרטיס בתוך ה-CRM, בלי טעינה מחדש (כמו bindMatchedClients)
function leadClientLink(id, html, cls){
  return `<a class="${cls || ''}" href="/crm?goto=accClients&client=${encodeURIComponent(id)}" data-lp-client="${esc(id)}">${html}</a>`;
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-lp-client]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  e.preventDefault();
  gotoSection('accClients');
  openClientFromParam(a.dataset.lpClient, 'matches');
});
function leadMatchesHtml(r){
  if (!r) return '';
  const owner = r.kind === 'clients';
  const head = '<section class="lp-sec"><h4 class="lp-sec-h">' + (owner ? 'לקוחות שמחפשים נכס כזה' : 'נכסים שמתאימים') + '</h4>';
  if (r.failed) return head + '<p class="lp-sec-note">ההתאמות לא נטענו. אפשר לסגור את הפרטים ולפתוח שוב.</p></section>';
  const inFile = r.client_id
    ? `<p class="lp-sec-note">הפונה כבר בקובץ הלקוחות: ${leadClientLink(r.client_id, 'לכרטיס הלקוח/ה')}${owner ? '' : ', ושם כל ההתאמות'}.</p>`
    : '';
  const miss = Array.isArray(r.missing) ? r.missing : [];
  if (miss.length){
    const what = miss.map(k => k === 'city' ? 'עיר' : 'סוג עסקה (קנייה או שכירות)').join(' ו');
    return head + `<p class="lp-sec-note">כדי להציג התאמות חסר בליד: ${esc(what)}. אחרי שיחה, "הפך/ה ללקוח/ה" ב"תוצאה" פותח כרטיס עם הפרטים, ושם ההתאמות.</p>` + inFile + '</section>';
  }
  const crit = esc(leadMatchCriteria(r.criteria));
  const total = Number(r.total) || 0;
  const items = Array.isArray(r.items) ? r.items : [];
  let body;
  if (owner){
    const office = Number(r.office_total) || 0;
    body = `<p class="lp-sec-note">${total ? `${total} מהלקוחות שלך מחפשים` : 'אין בלקוחות שלך מי שמחפש/ת'}: ${crit}.`
      + (office ? ` ועוד ${office} אצל יועצים אחרים במשרד.` : '') + '</p>'
      + items.map(c => {
          const need = [(c.property_types || []).join(', '), leadRoomsText(c.min_rooms, c.max_rooms),
            c.max_price ? 'עד ' + shekel(c.max_price) : ''].filter(Boolean).join(' · ');
          return leadClientLink(c.id, `<b>${esc(c.name || 'לקוח/ה')}</b>` + (need ? `<span>${esc(need)}</span>` : ''), 'lp-mrow');
        }).join('');
  } else {
    body = `<p class="lp-sec-note">${total ? (total > items.length ? `מוצגים ${items.length} מתוך ${total}` : total) + ' נכסים מהמאגר שלך, של המשרד ובשת״פ שמתאימים'
        : 'אין כרגע נכס במאגר שלך, של המשרד או בשת״פ שמתאים'}${r.from === 'property' ? ' (דומים לנכס שעליו פנו)' : ''} לפי: ${crit}.</p>`
      + items.map(p => `<a class="lp-mrow" href="/property?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener noreferrer">`
          + `<b>${esc(p.title || [p.street, p.city].filter(Boolean).join(', ') || 'נכס')}</b>`
          + `<span>${esc([p.rooms ? p.rooms + ' חד׳' : '', p.price ? shekel(p.price) : '', MATCH_SOURCE_LABELS[p.src] || ''].filter(Boolean).join(' · '))}</span>`
          + `<span class="lp-mscore">${esc(p.score)}%</span></a>`).join('')
      + '<div class="match-board">' + boardMatchesHtml(r.board) + '</div>';
  }
  return head + body + inFile + '</section>';
}

/* השיחה בפרטים, בלשוניות כמו שיחה באזור ההטמעה: "סיכום" הוא אותה שורה של יומן
   השיחות (callRowHtml, ‏callById והמאזין data-call-act ב-crm.js) - הסיכום, הצעד הבא
   וההקלטה - בלי ארכוב ומחיקה; "המנטור" הוא ניתוח ההתנגדויות והעצות (callReviewLoad,
   נטען כשנפתח); "תמלול" הוא הטקסט המלא; "הערות" הוא השלב וההערה של
   הליד (lead_work), שעוברים לכאן מהכרטיס. הלשונית שנבחרה נשמרת בין לידים. */
let leadCallTab = 'summary';
function leadCallBlock(call, work, leadId){
  // אותו אובייקט של יומן השיחות אם הוא כבר נטען, כדי ש"חזרתי" יעדכן את שניהם
  if (callById.has(call.id)) call = callById.get(call.id);
  else callById.set(call.id, call);
  const hasNote = !!(work && leadWork.get(leadId)?.note);
  const tabs = [['summary', 'סיכום']];
  if (callReviewable(call)) tabs.push(['mentor', 'המנטור']);
  tabs.push(['transcript', 'תמלול']);
  if (work) tabs.push(['notes', 'הערות']);
  // ההעדפה נשמרת גם כשבבלוק הזה אין את הלשונית שלה (לפני ש-lead_work נטען)
  let sel = tabs.some(t => t[0] === leadCallTab) ? leadCallTab : 'summary';
  const transcript = call.transcript
    ? '<div class="call-transcript">' + esc(call.transcript) + '</div>'
    : '<p class="lp-call-empty">' + (call.status === 'ringing' ? 'השיחה עדיין פעילה.'
      : call.status === 'answered' && call.recording_path && !call.summary && !call.error ? 'התמלול עוד בעבודה.'
      : 'אין תמלול לשיחה הזו.') + '</p>';
  const body = { summary: callRowHtml(call, true, true), mentor: '', transcript, notes: '' };
  const uid = 'lpc-' + String(call.id).replace(/[^\w-]/g, '');
  const sec = document.createElement('section');
  sec.className = 'lp-call';
  sec.innerHTML = '<h4 class="lp-call-h">השיחה</h4>'
    + '<div class="ui-tabs lp-call-tabs" role="tablist" aria-label="השיחה">'
    + tabs.map(([k, label]) => `<button type="button" class="ui-tab" role="tab" id="${uid}-t-${k}" aria-controls="${uid}-p-${k}" data-call-tab="${k}"`
      + (k === 'notes' && hasNote ? ` aria-label="הערות - יש הערה"><span class="lp-dot" aria-hidden="true"></span>${label}` : `>${label}`) + '</button>').join('')
    + '</div>'
    + tabs.map(([k]) => `<div class="lp-call-panel" role="tabpanel" id="${uid}-p-${k}" aria-labelledby="${uid}-t-${k}" data-call-panel="${k}">${body[k]}</div>`).join('');
  if (work) sec.querySelector('[data-call-panel="notes"]').appendChild(work);
  const show = () => {
    sec.querySelectorAll('[data-call-tab]').forEach(b => {
      const on = b.dataset.callTab === sel;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    sec.querySelectorAll('[data-call-panel]').forEach(p => { p.hidden = p.dataset.callPanel !== sel; });
    // ניתוח המנטור נטען בפעם הראשונה שהלשונית נפתחת (callReviewLoad ב-crm.js)
    const mentor = sel === 'mentor' && sec.querySelector('[data-call-panel="mentor"]');
    if (mentor && !mentor.dataset.loaded){ mentor.dataset.loaded = '1'; mentor.classList.add('call-review'); callReviewLoad(mentor, call); }
  };
  sec.querySelector('.lp-call-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-call-tab]');
    if (!b) return;
    sel = leadCallTab = b.dataset.callTab;
    show();
  });
  show();
  return sec;
}

/* "הוספה כלקוח/ה" - אותו טופס של "הוספה לקובץ" משיחה */
function leadToClient(lead, call){
  const phone = callLocalPhone(lead.display_phone);
  gotoSection('accClients');
  openClientFormWithContact({ name: lead.display_name || (call && call.extracted && call.extracted.caller_name) || '',
    phone, phones: phone ? [phone] : [], email:'' });
  if (call && call.extracted && call.extracted.needs) fillClientFormNeeds(call.extracted.needs);
  else if (lead.deal_type) setClientFormDeal(lead.deal_type);
  const notes = document.getElementById('clNotes');
  const text = (call && call.extracted && call.extracted.needs_text) || lead.display_message;
  if (notes && !notes.value && text) notes.value = 'מהליד: ' + String(text).slice(0, 400);
}

/* קישור עמוק לליד (?lead=, התראה): הלשונית שלו, בלי סינון, מספיק מנות כדי
   שיופיע, והפרטים פתוחים */
function openLeadUnified(id){
  const lead = allLeads.find(l => l.id === id);
  if (!lead) return;
  leadsResetView(archivedLeadIds.has(id) ? 'archive' : leadScheduledLater(lead) ? 'sched' : leadStageOf(lead) === 'new' ? 'new' : 'work', 'all', id);
  const visitor = leadVisitorOf.get(id);
  if (visitor){
    const first = allLeads.find(l => leadVisitorOf.get(l.id) === visitor && l.id !== id);
    if (first) leadsOpenDetails.add(first.id);
  }
  leadsShown = Math.max(leadsShown, allLeads.length);
}

/* ---------- ביקוש פתוח ----------
   פוסט בפייסבוק שבעליו לא ענה/תה לבקשת ההסכמה 7 ימים (scraped_leads_lifecycle,
   docs/scraped-leads.md), ובתקופת ההשקה - כל פוסט מרגע הקליטה, במקביל לבקשת
   ההסכמה (open_demand_list). אינו ליד: בלי שם, טלפון או טקסט, בלי מכסה ובלי
   תשלום. בפייסבוק הדרך לפנות היא הפוסט עצמו. מדלן: מתקשרים למספר, בלי פניה
   לבעלים מצד המערכת, והטלפון בכרטיס. "אני פונה" (open_demand_claim) תופס את
   הביקוש לסוכן/ת אחד/ת, עד תקרה יומית. נטען רק כשהלשונית נפתחת. */
let openDemandRows = null;
let openDemandStats = null;
let openDemandLoading = false;
// משפט פייסבוק, זהה לנוסח ההתראה על פוסט. מודעת מדלן/יד2: ההתראה בלי טלפון
// ועם כפתור למודעה, והכרטיס כאן נשאר עם ההנחיה שלו.
const OPEN_DEMAND_RULE = 'אפשר להגיב רק בפוסט או בהודעת פייסבוק, לא ב-SMS ולא בוואטסאפ';
// "ללא תיווך": בפוסט - הצעה לשיווק; בשם הקבוצה - כלל של הקבוצה, ולכן רק בפרטי
const OPEN_DEMAND_NO_BROKER = {
  post:  { tag: 'כתב/ה ללא תיווך',
           rule: 'הצעה אחת ומנומסת לשיווק מקצועי, עדיף בהודעה פרטית בפייסבוק. לא להציע קונים.' },
  group: { tag: 'קבוצה ללא תיווך',
           rule: 'לא להגיב בפוסט, רק בהודעה פרטית בפייסבוק. הצעה אחת ומנומסת לשיווק מקצועי.' },
};

let openDemandP = null;
let openDemandQuiet = false;
function loadOpenDemand(silent){
  // אותה הבטחה לקוראים שנכנסו באמצע (קישור עמוק, וציור הלשונית שביקש שוב).
  // קריאה רגילה באמצע טעינה שקטה עדיין מציגה שגיאה.
  if (openDemandP) {
    if (!silent) openDemandQuiet = false;
    return openDemandP;
  }
  openDemandQuiet = !!silent;
  openDemandLoading = true;
  openDemandP = Promise.all([sb.rpc('open_demand_list'), sb.rpc('open_demand_stats')]).then(([list, stats]) => {
    if (list.error){ if (!openDemandQuiet) showToast(heErr(list.error)); openDemandRows = []; }
    else openDemandRows = list.data || [];
    openDemandStats = stats.error ? null : stats.data;
    if (leadsTab === 'demand') renderLeads(currentAgent && currentAgent.id);
    else syncDemandTab();
  }).finally(() => {
    openDemandLoading = false;
    openDemandP = null;
  });
  return openDemandP;
}

/* מונה והדגשה של "ביקוש פתוח" - ביקושים שעוד לא תפסתי */
function syncDemandTab(){
  const b = document.querySelector('#leadsTabs [data-leads-tab="demand"]');
  if (!b) return;
  const n = openDemandRows ? openDemandRows.filter(d => !d.mine).length : null;
  if (n !== null) b.querySelector('[data-n]').textContent = n;
  b.classList.toggle('has-open', !!n);
}

function openDemandWants(d){
  const owner = d.lead_type === 'owner_inbound';
  const rent = d.deal_type === 'rent';
  const who = owner ? (rent ? 'משכיר/ה' : 'מוכר/ת') : (rent ? 'מחפשים לשכור' : 'מחפשים לקנות');
  const hood = d.neighborhood_id && typeof allNeighborhoods !== 'undefined'
    ? (allNeighborhoods.find(n => n.id === d.neighborhood_id) || {}).name : '';
  return [who + ' ' + (d.property_type || 'נכס'), hood ? hood + ', ' + d.city : d.city,
    d.rooms ? d.rooms + ' חדרים' : '', d.budget ? (owner ? 'מחיר ' : 'עד ') + shekelCompact(d.budget) : '',
    d.move_in ? 'כניסה: ' + d.move_in : '', d.summary || ''].filter(Boolean).join(' · ');
}

function openDemandCapLeft(){
  const st = openDemandStats;
  return st ? Math.max(0, (st.daily_cap || 0) - (st.my_today || 0)) : null;
}

/* לא נתפס קודם, ובתוך זה פייסבוק קודם. בתוך כל רביעייה נשאר הסדר
   ש-open_demand_rows כבר החזיר (posted_at יורד). פוסט פייסבוק שכבר
   נתפס לא עולה מעל ביקוש פתוח ממקור אחר. */
function openDemandFacebookFirst(rows){
  const openFb = [], openRest = [], mineFb = [], mineRest = [];
  for (const d of rows || []){
    const fb = String(d.source || '').indexOf('facebook') === 0;
    (d.mine ? (fb ? mineFb : mineRest) : (fb ? openFb : openRest)).push(d);
  }
  return openFb.concat(openRest, mineFb, mineRest);
}

function renderOpenDemand(listEl){
  document.getElementById('leadsMore').innerHTML = '';
  const st = openDemandStats, left = openDemandCapLeft();
  const open = (openDemandRows || []).filter(d => !d.mine).length;
  document.getElementById('leadsCountLine').textContent = openDemandRows === null ? '' : [
    open ? plural(open, 'ביקוש פתוח אחד', 'ביקושים פתוחים') + ' בעיר שלך' : '',
    st && st.claimed_today ? 'נתפסו היום: ' + st.claimed_today : '',
    left !== null ? 'נשארו לך היום: ' + left + ' מתוך ' + st.daily_cap : '',
  ].filter(Boolean).join(' · ');
  if (openDemandRows === null){
    listEl.innerHTML = '<div class="empty-state">טוען...</div>';
    loadOpenDemand();
    return;
  }
  const hint = '<p class="ui-hint lp-demand-hint"><span>אנשים פרטיים שפרסמו בפייסבוק, במדלן או ביד2 מה הם מחפשים או מציעים.'
    + ' "אני פונה" שומר את הביקוש לך בלבד.</span>'
    + '<span><strong>בפייסבוק מגיבים בפוסט או בהודעה. במדלן וביד2, אם יש מספר בכרטיס מתקשרים אליו. במדלן לרוב זה מספר של המרכזיה (073, 083, 093 או 033), והוא מעביר את השיחה. בלי מספר, המודעה נפתחת בכפתור נפרד. הכפתור הזה לא תופס את הביקוש. "אני פונה" כן. המערכת לא פונה לבעלים.</strong></span></p>';
  if (!openDemandRows.length){
    listEl.innerHTML = hint + '<div class="empty-state">אין כרגע ביקוש פתוח בעיר שלך.</div>';
    return;
  }
  listEl.innerHTML = hint + openDemandFacebookFirst(openDemandRows).map(d => {
    const socialTalk = d.source === 'instagram_dm' || d.source === 'instagram_comment' || d.source === 'facebook_dm' || d.source === 'facebook_comment';
    const src = socialTalk
      ? (d.source.indexOf('instagram') === 0 ? 'אינסטגרם' : 'פייסבוק')
      : d.source === 'facebook_marketplace' ? 'מרקטפלייס'
      : d.source === 'madlan' ? 'מדלן'
      : d.source === 'yad2' ? 'יד2' : 'קבוצת פייסבוק';
    const url = /^https:\/\//.test(d.post_url || '') ? d.post_url : '';
    const board = d.source === 'yad2' || d.source === 'madlan';
    const boardLabel = d.source === 'yad2' ? 'פתיחה ביד2' : (d.source === 'madlan' ? 'פתיחה במדלן' : '');
    // קישור המודעה לא נושא data-demand-claim, ולכן אינו נספר בתקרה.
    const listingLink = board && url
      ? `<a class="ui-btn ui-btn--secondary" href="${esc(url)}" target="_blank" rel="noopener">${esc(boardLabel)}</a>`
      : '';
    const nb = OPEN_DEMAND_NO_BROKER[d.no_broker];
    const rule = socialTalk && !url
      ? 'הפנייה הגיעה משיחה עם גבריאלה. אין כאן מספר, לא ב-SMS ולא בוואטסאפ.'
      : (d.source === 'madlan'
          ? 'אם יש מספר בכרטיס, אפשר להתקשר אליו. לרוב זה מספר של מדלן (073, 083, 093 או 033), והוא מעביר את השיחה. בלי מספר, המודעה נפתחת בכפתור נפרד. הכפתור הזה לא תופס את הביקוש. "אני פונה" כן. המערכת לא פונה לבעלים.'
          : (d.source === 'yad2'
              ? 'אם יש מספר בכרטיס, אפשר להתקשר אליו. בלי מספר, המודעה נפתחת בכפתור נפרד. הכפתור הזה לא תופס את הביקוש. "אני פונה" כן. המערכת לא פונה לבעלים.'
              : (nb ? nb.rule : OPEN_DEMAND_RULE)));
    const claimBtn = left === 0
      ? '<span class="ui-muted">הגעת לתקרה היומית. מחר אפשר שוב.</span>'
      : `<button type="button" class="ui-btn" data-demand-claim="${esc(d.id)}"${url && !board ? ' data-open-post="1"' : ''}>${url && !board ? 'אני פונה בפוסט ↗' : 'אני פונה'}</button>`;
    const act = d.mine
      ? (listingLink || (url
          ? `<a class="ui-btn ui-btn--secondary" href="${esc(url)}" target="_blank" rel="noopener">לפוסט המקורי ↗</a>`
          : (socialTalk ? '<span class="ui-muted">פרטי הקשר עדיין לא נמסרים כאן.</span>' : '')))
      : claimBtn + listingLink;
    return `<article class="ui-scope lp-card" data-demand-id="${esc(d.id)}">`
      + `<div class="lp-head"><span class="lp-avatar" aria-hidden="true">📣</span>`
      + `<div class="lp-who"><div class="lp-name">${esc(openDemandWants(d).split(' · ')[0])}</div>`
      + `<div class="lp-meta"><span class="ui-tag ui-tag--accent">${esc(src)}${d.source_detail ? ' · ' + esc(d.source_detail) : ''}</span>`
      + (d.mine ? '<span class="ui-tag ui-tag--ok">פנית</span>' : '')
      + (nb ? `<span class="ui-tag ui-tag--warn">${esc(nb.tag)}</span>` : '')
      + `<span class="ui-muted">${esc(leadAgo(d.posted_at))}</span></div></div></div>`
      + `<p class="lp-wants">${esc(openDemandWants(d))}</p>`
      + (d.mine ? '' : `<p class="lp-why"><strong>בלי עלות:</strong> הסוכן הראשון שלוחץ "אני פונה". אחרי הלחיצה הביקוש יורד מהרשימה של כל השאר.</p>`)
      + `<p class="lp-why"><strong>${esc(rule)}</strong></p>`
      + `<div class="lp-acts">${act}</div>`
      + `</article>`;
  }).join('');
}

const OPEN_DEMAND_CLAIM_ERR = {
  claimed: 'סוכן/ת אחר/ת כבר פנה/תה לביקוש הזה.',
  daily_cap: 'הגעת לתקרה היומית של ביקושים. מחר אפשר שוב.',
  not_found: 'הביקוש כבר לא פתוח.',
};

async function claimOpenDemand(id, btn){
  // החלון נפתח בתוך הלחיצה, אחרת חוסם החלונות של הדפדפן עוצר אותו אחרי ה-await.
  // בלי פוסט (שיחה עם גבריאלה) אין לאן לפתוח, וחלון ריק רק מפריע.
  const openPost = !!(btn && btn.getAttribute('data-open-post') === '1');
  const win = openPost ? window.open('', '_blank') : null;
  if (btn) btn.disabled = true;
  const { data, error } = await sb.rpc('open_demand_claim', { p_id: id });
  const err = error ? heErr(error) : (data && data.error ? (OPEN_DEMAND_CLAIM_ERR[data.error] || heErr(data.error)) : '');
  const posted = !err && data && (/^https:\/\//.test(data.post_url || '') ? data.post_url
    : /^https:\/\//.test(data.source_post_url || '') ? data.source_post_url : '');
  const url = posted || '';
  if (win){
    if (url){ win.opener = null; win.location.href = url; }
    else win.close();
  }
  if (err) showToast(err);
  openDemandRows = null;
  renderLeads(currentAgent && currentAgent.id);
}

/* הכניסה הראשונה מ-?goto=accLeads&tab=demand משאירה את הטעינה שכבר
   יצאה עם הדשבורד. כל קריאה אחרת, כולל הפעמון, מאפסת ומושכת מחדש:
   ביקוש נוסף ונמחק כל שעה, ודשבורד פתוח שעות היה מראה רשימה ישנה. */
let openDemandLinkKept = false;
function openLeadsDemand(opts){
  leadsTab = 'demand';
  const keep = !!(opts && opts.fromLink) && !openDemandLinkKept;
  if (opts && opts.fromLink) openDemandLinkKept = true;
  if (!keep) openDemandRows = null;
  renderLeads(currentAgent && currentAgent.id);
}

/* ---------- המאזינים ---------- */
(function wireLeads(){
  const tabs = document.getElementById('leadsTabs');
  if (!tabs) return;
  const rerender = () => renderLeads(currentAgent && currentAgent.id);
  tabs.addEventListener('click', e => {
    const b = e.target.closest('[data-leads-tab]');
    if (!b) return;
    leadsTab = b.dataset.leadsTab; leadsShown = LEADS_STEP;
    if (leadsTab === 'demand') openDemandRows = null;   // תמיד טרי: נוסף ונמחק כל שעה
    rerender();
  });
  document.getElementById('leadsSrc').addEventListener('input', () => {
    leadsSrc = uiChipValues(document.getElementById('leadsSrc'))[0] || 'all'; leadsShown = LEADS_STEP; rerender();
  });
  document.getElementById('leadsList').addEventListener('click', e => {
    const b = e.target.closest('[data-demand-claim]');
    if (b && !b.disabled) claimOpenDemand(b.dataset.demandClaim, b);
  });
  // חיפוש: ציור אחד אחרי הפסקה קצרה בהקלדה, לא לכל הקשה
  let searchTimer = 0;
  document.getElementById('leadsSearch').addEventListener('input', e => {
    leadsQuery = e.currentTarget.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(rerender, 150);
  });
  document.getElementById('leadsMore').addEventListener('click', e => {
    if (e.target.closest('[data-leads-more]')){ leadsShown += LEADS_STEP; rerender(); }
    if (e.target.closest('[data-leads-less]')){ leadsShown = LEADS_STEP; rerender(); }
  });
  document.getElementById('leadsUrgentGo').addEventListener('click', () => {
    const id = document.getElementById('leadsUrgent').dataset.lead;
    leadsResetView('new', 'all', allLeads.some(l => l.id === id) ? id : null);
    rerender();
    document.querySelector(`#leadsList [data-lead-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block:'center' });
  });
  // "לחזור לליד חדש תוך שעה" - אותה משימה אוטומטית של היומן (lead_followup)
  document.getElementById('leadsFollowupSwitch').addEventListener('input', async e => {
    const sw = e.currentTarget;
    const on = sw.getAttribute('aria-pressed') === 'true';
    if (!currentAgent) return;
    const off = on ? agendaAutoOff.filter(k => k !== 'lead_followup') : [...new Set(agendaAutoOff.concat('lead_followup'))];
    sw.disabled = true;
    const { error } = await sb.from('agent_agenda_preferences').upsert({
      agent_id: currentAgent.id, auto_off: off, updated_at: new Date().toISOString(),
    }, { onConflict:'agent_id' });
    sw.disabled = false;
    if (error){ sw.setAttribute('aria-pressed', String(!on)); showToast(heErr(error)); return; }
    agendaAutoOff = off;
    if (typeof renderAgendaAuto === 'function') renderAgendaAuto();
    syncLeadsSettings();
  });
  // המתג של לידי הבעלים - אותו מתג של "ההגדרות שלי", מסונכרן
  document.getElementById('leadsOwnerSwitch').addEventListener('input', async e => {
    const main = document.getElementById('setOwnerSwitch');
    if (!main) return;
    main.setAttribute('aria-pressed', e.currentTarget.getAttribute('aria-pressed'));
    if (typeof setOwnerLeadsActive !== 'function' && window.crmNeed) {
      try { await crmNeed('settings'); } catch (err) {}
    }
    if (typeof setOwnerLeadsActive === 'function') setOwnerLeadsActive(main);
  });
  const openLeadPrefsGuarded = () => {
    const run = () => { if (typeof openLeadPrefs === 'function') openLeadPrefs(); };
    if (typeof openLeadPrefs === 'function' || !window.crmNeed) { run(); return; }
    crmNeed('settings').then(run).catch(() => {});
  };
  document.getElementById('leadsEditPrefs').addEventListener('click', () => openLeadPrefsGuarded());
  const prefEdit = document.getElementById('leadsPrefEdit');
  if (prefEdit) prefEdit.addEventListener('click', () => openLeadPrefsGuarded());
  const sheetClose = document.getElementById('leadPrefsSheetClose');
  const sheetBackdrop = document.getElementById('leadPrefsSheetBackdrop');
  if (sheetClose) sheetClose.addEventListener('click', closeLeadPrefsSheet);
  if (sheetBackdrop) sheetBackdrop.addEventListener('click', closeLeadPrefsSheet);
  watchScrollTabs(document.getElementById('leadsTabs'));
  watchScrollTabs(document.getElementById('clientsKindTabs'));
  document.addEventListener('keydown', e => {
    const sheet = document.getElementById('leadPrefsSheet');
    if (e.key === 'Escape' && sheet && !sheet.hidden) closeLeadPrefsSheetNow();
  });
})();

/* לשוניות ארוכות במובייל: הגלילה ב-RTL נפתחת על הקצה השמאלי וחותכת את
   הלשונית הראשונה. מחזירים את הנבחרת (או הראשונה) אל תוך המסך, ומשאירים
   סימן שהשורה גוללת. */
function markScrollEdges(tabs){
  const items = tabs.querySelectorAll('[role="tab"]');
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  const box = tabs.getBoundingClientRect();
  const fr = first.getBoundingClientRect();
  const lr = last.getBoundingClientRect();
  tabs.classList.toggle('is-more-right', fr.right > box.right + 2);
  tabs.classList.toggle('is-more-left', lr.left < box.left - 2);
}

function alignScrollTabs(tabs){
  if (!tabs || !tabs.clientWidth) return;
  const overflow = tabs.scrollWidth > tabs.clientWidth + 2;
  if (!overflow){
    tabs.classList.remove('is-more-left', 'is-more-right');
    return;
  }
  const target = tabs.querySelector('[aria-selected="true"]') || tabs.querySelector('[role="tab"]');
  if (target){
    const box = tabs.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    // scrollBy לפי ציר המסך, לא לפי scrollLeft: בכרום RTL הערך 0 הוא הקצה
    // השמאלי, ושם נחתכת הלשונית הראשונה.
    let dx = 0;
    if (rect.width > box.width + 1) dx = rect.right - box.right;
    else {
      if (rect.right > box.right + 1) dx += rect.right - box.right;
      if (rect.left < box.left - 1) dx -= box.left - rect.left;
    }
    if (Math.abs(dx) > 1) tabs.scrollBy({ left: dx });
  }
  markScrollEdges(tabs);
}

function watchScrollTabs(tabs){
  if (!tabs || tabs.dataset.scrollWatch || typeof ResizeObserver === 'undefined') return;
  tabs.dataset.scrollWatch = '1';
  new ResizeObserver(() => alignScrollTabs(tabs)).observe(tabs);
  tabs.addEventListener('scroll', () => markScrollEdges(tabs), { passive:true });
}

const LEAD_PREFS_MQ = window.matchMedia('(max-width:1023px)');
function leadPrefsMobile(){ return !!(LEAD_PREFS_MQ && LEAD_PREFS_MQ.matches); }

let leadPrefsHome = null;
function openLeadPrefsSheet(focusId){
  if (!leadPrefsMobile()) return false;
  const section = document.getElementById('setLeadPrefs');
  const sheet = document.getElementById('leadPrefsSheet');
  const slot = document.getElementById('leadPrefsSheetSlot');
  if (!section || !sheet || !slot) return false;
  const already = !sheet.hidden && section.parentNode === slot;
  if (!already && typeof closeNavLayers === 'function') closeNavLayers();
  if (!leadPrefsHome) leadPrefsHome = { parent: section.parentNode, next: section.nextSibling };
  if (section.parentNode !== slot) slot.appendChild(section);
  const follow = document.getElementById('leadsFollowRow');
  const links = document.getElementById('leadsSetLinks');
  if (follow && follow.parentNode !== slot) slot.appendChild(follow);
  if (links && links.parentNode !== slot) slot.appendChild(links);
  if (typeof uiFoldOpen === 'function') uiFoldOpen('setLeadPrefs', true);
  // פתיחה באמצע יציאה מבטלת אותה (סעיפי ההגדרות עדיין בגיליון)
  if (typeof cancelLeave === 'function'){ cancelLeave(sheet); sheet.inert = false; }
  sheet.hidden = false;
  document.body.classList.add('lp-sheet-open');
  const focus = focusId && document.getElementById(focusId);
  if (focus) setTimeout(() => { try { focus.focus({ preventScroll:true }); } catch (e) { /* */ } }, 60);
  return true;
}

/* החזרת סעיפי ההגדרות מהגיליון למקומם בדף. אידמפוטנטית: closeNavLayers קוראת לסגירה בכל פתיחה של שכבה */
function restoreLeadPrefsHome(){
  const section = document.getElementById('setLeadPrefs');
  if (leadPrefsHome && section && leadPrefsHome.parent){
    // האח הבא נשמר בפתיחה הראשונה. אם הוא כבר אינו ילד של ההורה (הדף נבנה מחדש), insertBefore זורקת,
    // וכשההחזרה רצה בטיימר היציאה הסעיפים נשארים בגיליון הסגור: במקרה כזה מוסיפים בסוף
    const next = leadPrefsHome.next && leadPrefsHome.next.parentNode === leadPrefsHome.parent
      ? leadPrefsHome.next : null;
    leadPrefsHome.parent.insertBefore(section, next);
  }
  const body = document.getElementById('leadsSetBody');
  const follow = document.getElementById('leadsFollowRow');
  const links = document.getElementById('leadsSetLinks');
  const edit = document.getElementById('leadsEditPrefs');
  if (body && follow && follow.parentNode !== body){
    if (edit && edit.parentNode === body) edit.insertAdjacentElement('afterend', follow);
    else body.appendChild(follow);
  }
  if (body && links && links.parentNode !== body) body.appendChild(links);
}

/* סגירה מיידית: Escape (מהמקלדת), חילוף שכבה (closeNavLayers), ומעבר לרוחב מחשב */
function closeLeadPrefsSheetNow(){
  const sheet = document.getElementById('leadPrefsSheet');
  if (sheet){
    if (typeof cancelLeave === 'function') cancelLeave(sheet);
    sheet.inert = false;
    sheet.hidden = true;
  }
  restoreLeadPrefsHome();
  document.body.classList.remove('lp-sheet-open');
}

/* סגירה ב-X וברקע, עם יציאה מונפשת (הסקיל animate). ‏hidden נקבע מיד, כך שכל מי שקורא את מצב הגיליון
   (‏openLeadPrefsSheet, ‏resize, ‏Escape) רואה אותו סגור, ו-is-leaving משאיר אותו מצויר 200ms. סעיפי
   ההגדרות נשארים בגיליון עד סוף היציאה: החזרתם למקומם מיד הייתה מראה גיליון ריק. הפונקציה משמשת
   כמאזין לחיצה (מקבלת event), ולכן אינה מקבלת פרמטרים */
function closeLeadPrefsSheet(){
  const sheet = document.getElementById('leadPrefsSheet');
  if (!sheet || sheet.hidden || typeof leaveAnimated !== 'function' || !leadPrefsMobile()){
    closeLeadPrefsSheetNow();
    return;
  }
  sheet.hidden = true;
  document.body.classList.remove('lp-sheet-open');
  sheet.inert = true;
  leaveAnimated(sheet, () => { sheet.inert = false; restoreLeadPrefsHome(); });
}

function leadPrefsFromHash(){
  const id = (location.hash || '').replace(/^#/, '');
  if (id !== 'setLeadPrefs' && id !== 'setOwnerSwitch') return;
  if (openLeadPrefsSheet(id)) return;
  if (id === 'setLeadPrefs' && typeof openLeadPrefs === 'function') openLeadPrefs();
  else if (typeof gotoSection === 'function') gotoSection('accPrefs', id, { scrollTo:'#' + id });
}

window.addEventListener('resize', () => {
  alignScrollTabs(document.getElementById('leadsTabs'));
  alignScrollTabs(document.getElementById('clientsKindTabs'));
  const sheet = document.getElementById('leadPrefsSheet');
  if (sheet && !sheet.hidden && !leadPrefsMobile()) closeLeadPrefsSheetNow();
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', leadPrefsFromHash);
else leadPrefsFromHash();

/* שורת הסיכום והמתגים של "הגדרות לידים" */
function syncLeadsSettings(){
  const sum = document.getElementById('leadsSetSummary');
  const stripSum = document.getElementById('leadsPrefSummary');
  const strip = document.getElementById('leadsPrefStrip');
  if (!sum && !stripSum) return;
  const row = typeof leadPrefsRow !== 'undefined' ? leadPrefsRow : null;
  const ownerOn = !!(row && row.active);
  const followOn = assistantTierOk() && !(typeof agendaAutoOff !== 'undefined' && agendaAutoOff.includes('lead_followup'));
  const ownerSwitch = document.getElementById('leadsOwnerSwitch');
  if (ownerSwitch){
    ownerSwitch.setAttribute('aria-pressed', String(ownerOn));
    ownerSwitch.disabled = !row;
  }
  const fs = document.getElementById('leadsFollowupSwitch');
  if (fs){
    fs.setAttribute('aria-pressed', String(followOn));
    fs.disabled = !assistantTierOk();
  }
  const text = [
    !row ? 'לידי בעלים לא הוגדרו' : ownerOn ? 'לידי בעלים פעילים · ' + plural((row.preferred_neighborhoods || []).length, 'שכונה אחת', 'שכונות') : 'לידי בעלים מושהים',
    followOn ? 'משימה לחזור תוך שעה' : '',
  ].filter(Boolean).join(' · ');
  if (sum) sum.textContent = text;
  if (strip) strip.classList.toggle('is-unset', !row);
  if (stripSum) stripSum.textContent = !row ? 'הגדירו אילו לידים לקבל' : text;
}

/* ==========================================================================
   קובץ הלקוחות - הראש (סעיף 3.11)
   ========================================================================== */
let clientsKind = 'seekers';

/* השורה ללידים, שלושת האריחים והמונים בלשוניות. נקרא מ-renderClients ומ-
   renderLeadsUnified - הנתונים של שניהם נטענים בזמנים שונים */
function renderClientsTop(){
  const tiles = document.getElementById('clientsTiles');
  if (!tiles) return;
  const rows = typeof clientRows !== 'undefined' ? clientRows : [];
  const owners = rows.filter(c => isOwnerClient(c)).length;
  const counts = { seekers: rows.length - owners, owners, all: rows.length };
  document.querySelectorAll('#clientsKindTabs [data-clients-kind]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.clientsKind === clientsKind));
    b.querySelector('[data-n]').textContent = counts[b.dataset.clientsKind];
  });
  alignScrollTabs(document.getElementById('clientsKindTabs'));

  const leads = typeof allLeads !== 'undefined' ? allLeads : [];
  const freshLeads = leads.filter(leadAwaitsReply);
  const callLeads = freshLeads.filter(l => l.lead_type === 'call').length;
  const link = document.getElementById('clientsLeadsLink');
  link.hidden = !freshLeads.length;
  document.getElementById('clientsLeadsText').textContent =
    freshLeads.length ? plural(freshLeads.length, 'ליד חדש אחד מחכה', 'לידים חדשים מחכים') + ' לך ב"הלידים שלי"' : '';

  const matches = accCountOf('accAlerts');
  tiles.innerHTML =
    `<div class="clients-tile"><b>${rows.length}</b><span>לקוחות בקובץ</span></div>`
    + `<button type="button" class="clients-tile is-dark" data-goto="accAlerts"><b>${matches}</b><span>התאמות שמחכות לך ←</span></button>`
    + `<button type="button" class="clients-tile" data-clients-calls><b>${callLeads}</b><span>שיחות שמחכות להחלטה</span></button>`;
}

(function wireClientsTop(){
  const tabs = document.getElementById('clientsKindTabs');
  if (!tabs) return;
  tabs.addEventListener('click', e => {
    const b = e.target.closest('[data-clients-kind]');
    if (!b) return;
    clientsKind = b.dataset.clientsKind;
    renderClientsFromTop();
  });
  // שיחות שמחכות להחלטה = לידי שיחה חדשים, ב"הלידים שלי" עם סינון לשיחות
  document.getElementById('clientsTiles').addEventListener('click', e => {
    if (!e.target.closest('[data-clients-calls]')) return;
    leadsResetView('new', 'call');
    gotoSection('accLeads');
    renderLeads(currentAgent && currentAgent.id);
  });
})();
