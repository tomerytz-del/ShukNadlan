/* ===========================================================================
   סביבת ההטמעה (CSM) - "הטמעת סוכנים" בניהול מערכת (docs/csm-adoption.md)
   ---------------------------------------------------------------------------
   לשוניות בתוך קטגוריה אחת, לצוות ההטמעה (is_csm) ולמנהל/ת הפלטפורמה:
     צנרת      - קנבן בשישה שלבים, ציון בריאות, התרעה על 5+ ימים בלי גבריאלה,
                 ופרטי הקשר והשימוש של כל סוכן/ת
     משרדים    - כתובת, מנהלים וטלפונים, וכמה סוכנים בכל משרד משתמשים
     יומן      - הפגישות שלה (csm_agenda), תזכורת לפני כל אחת, וסנכרון ליומן Google - צוות בלבד
     התראות    - הפעמון שלה (csm_notifications) - צוות בלבד
     המנטור    - מנטור ההטמעה (csm-workspace, ‏_shared/coach/csm.ts) - צוות בלבד
     שיחות     - יומן השיחות: כל שיחה נכנסת ויוצאת (גם שלא נענתה), הקלטה → תמלול,
                 סיכום, המנטור והערות (csm_calls, csm_call_notes). גם בפיקוח ב-CRM
     הגדרות    - שם, נייד, ההתראות, שעות שקט וברירות המחדל של היומן - צוות בלבד
     משוב      - בקשות פיתוח, וכמה סוכנים ביקשו כל אחת (csm_feedback_votes)
     הצלחות    - ציטוט, מדד ולפני/אחרי, עם הסכמה לפרסום
     ספרייה    - שלושת מסלולי ההדרכה וקטלוג הפקודות לגבריאלה
     צוות      - מנהל/ת הפלטפורמה בלבד: הזמנת צוות ההטמעה (csm_staff_*)
   ופגישת "הצלחה ראשונה" (#csmSessionModal): אבחון, צ'ק-ליסט, תסריט ומשוב.

   הנתונים: csm_agents_overview() לאותות מהמציאות, והטבלאות csm_* ישירות
   (RLS - מנהל/ת פלטפורמה). המיגרציה: 20270626090000_csm_adoption.sql.

   שני בתים לאותו קובץ: אזור ההטמעה (csm.html, ‏assets/csm-page.js - אשת הצוות)
   ותצוגת מנהל/ת הפלטפורמה ב-crm.html (פיקוח והזמנת הצוות). מה שמבדיל ביניהם
   הוא window.CSM_CTX ({ isStaff, isAdmin }), שהדף קובע. העיצוב ב-
   assets/csm-workspace.css, שנטען כאן בפתיחה הראשונה (ב-CRM - לא בעלייה).

   נטען לפני crm.js ומגדיר פונקציות בלבד; sb, showToast, heErr,
   escapeHtml ו-ASSISTANT_WA_NUMBER נקראים בזמן ריצה.
   =========================================================================== */

const CSM_STAGES = [
  { key:'registered',     label:'נרשם/ה - לא פעיל/ה' },
  { key:'call_scheduled', label:'נקבעה פגישה' },
  { key:'onboarded',      label:'עבר/ה הדרכה וביצע/ה פעולה ראשונה' },
  { key:'active_pilot',   label:'בפיילוט פעיל (30-60 יום)' },
  { key:'champion',       label:'משתמש/ת עצמאי/ת' },
  { key:'at_risk',        label:'נשירה - דורש/ת חיזוק' },
];
const CSM_STAGE_ORDER = Object.fromEntries(CSM_STAGES.map((s, i) => [s.key, i]));

/* ---------- חלק 1: שאלון האבחון ----------
   המפתחות נשמרים ב-csm_sessions.diagnostic. שאלה חדשה = שורה כאן, בלי מיגרציה. */
const CSM_DIAG = [
  { key:'experience', q:'כמה זמן את/ה פעיל/ה בתחום הנדל״ן?', opts:[
    ['lt1', 'פחות משנה'], ['1to3', '1-3 שנים'], ['gt3', 'מעל 3 שנים'] ] },
  { key:'structure', q:'איך את/ה פועל/ת ביומיום?', opts:[
    ['solo', 'סוכן/ת עצמאי/ת לחלוטין'], ['office', 'חלק ממשרד / צוות'] ],
    extra:{ when:'office', key:'office_name', ph:'שם המשרד / המנהל/ת' } },
  { key:'tools', multi:true, q:'איפה את/ה מנהל/ת היום את הלקוחות והנכסים?', opts:[
    ['paper', 'מחברת / דפים / בראש'], ['whatsapp', 'קבוצות וואטסאפ ופתקים בטלפון'],
    ['excel', 'אקסל / Google Sheets'], ['crm', 'תוכנת CRM ייעודית'] ],
    extra:{ when:'crm', key:'crm_name', ph:'איזו תוכנה?' } },
  { key:'listings', q:'כמה נכסים יש לך כרגע בשיווק פעיל?', opts:[
    ['1to3', '1-3'], ['4to10', '4-10'], ['gt10', 'מעל 10'] ] },
  { key:'pain', q:'מה לוקח ממך הכי הרבה זמן או מרגיש תקוע? (הקריטי ביותר להיום)', opts:[
    ['acquisition', 'גיוס נכסים ופגישות - קשה להשיג בלעדיות / מה להגיד בפגישה'],
    ['marketing', 'שיווק וקופירייטינג - שעות על ניסוח פוסטים'],
    ['matching', 'התאמות - יש קונים ואין זמן לבדוק מה מתאים להם'],
    ['organization', 'סדר ותיעוד - דברים נופלים, שוכח/ת לחזור ללקוחות'] ] },
];

const CSM_TRACKS = {
  new:     { label:'סוכן/ת חדש/ה', focus:'מתודולוגיה וגיוס נכסים, וגבריאלה כמנטורית' },
  veteran: { label:'סוכן/ת ותיק/ה', focus:'חיסכון בזמן ואוטומציה: שיווק, התאמות ותזכורות' },
  office:  { label:'סוכן/ת במשרד', focus:'עבודה מול המשרד: שיתוף נכסים, לידים ומה המנהל/ת רואה/ה' },
};

// הניתוב לפי השאלון: מתחת לשנה - חדש/ה; במשרד - משרד; אחרת - ותיק/ה. ניתן לשינוי בפגישה.
function csmSuggestTrack(d){
  if (d.experience === 'lt1') return 'new';
  if (d.structure === 'office') return 'office';
  return d.experience ? 'veteran' : '';
}

/* ---------- חלק 2 ו-3: הצ'ק-ליסט והפקודות ----------
   `signal` הוא מה שאפשר לראות במסד מהשורה של csm_agents_overview - רמז
   למנהלת ההטמעה ("זוהה במערכת"), לא סימון אוטומטי: מה שנספר הוא מה שבוצע
   בפגישה. ‏`pain` מסמן איזו פעולה מומלצת ראשונה לפי נקודת הכאב. */
const CSM_WIN = [
  { key:'connect', label:'חיבור ראשוני: שמירת המספר של גבריאלה ושליחת הודעת שלום',
    cmd:'שלום גבריאלה', signal: r => !!r.last_gabriela_at },
  { key:'property', label:'העלאת נכס ראשון: פרטי דירה אמיתית (טקסט / תמונות)', pain:'acquisition',
    cmd:'גבריאלה, תרשמי נכס חדש: דירת 4 חדרים ברחוב חטיבה תשע, קומה 2 עם מעלית וחניה, משופצת, מבקשים 1,380,000 ש״ח. בעל הנכס: ישראל 050-1234567.',
    signal: r => r.active_listings > 0 },
  { key:'client', label:'הזנת לקוח/ה: דרישות, תקציב ואזור של לקוח/ה אמיתי/ת',
    cmd:'גבריאלה, תוסיפי לקוחה חדשה: משפחת כהן 052-1234567, מחפשים דירת 4 חדרים בעפולה עד 1.4 מיליון.',
    signal: r => r.clients > 0 },
  { key:'match', label:'יצירת התאמה: איתור קונים לנכס שהועלה', pain:'matching',
    cmd:'גבריאלה, תראי לי איזה קונים במערכת מחפשים עכשיו דירות 4 חדרים עד 1.4 מיליון בעפולה.' },
  { key:'post', label:'תוכן שיווקי: פוסט לפייסבוק / וואטסאפ על אחד הנכסים', pain:'marketing',
    cmd:'גבריאלה, תכיני לי פוסט שיווקי מושך לפייסבוק על הדירה בחטיבה תשע, שמתאים למשפחות צעירות.',
    signal: r => !!r.has_post },
  { key:'mentor', label:'התנסות במנטור (לסוכנים חדשים): שאלת הכנה לפגישת גיוס',
    cmd:'גבריאלה, מחר יש לי פגישה עם בעל דירה כדי לגייס בלעדיות. איך כדאי לי להתכונן ומה להגיד?' },
  { key:'reminder', label:'תזכורת: משימת מעקב מול בעל/ת נכס או קונה למחר', pain:'organization',
    cmd:'גבריאלה, תזכירי לי מחר ב-10:00 לחזור לישראל לגבי הדירה בחטיבה תשע.',
    signal: r => r.open_tasks > 0 },
];

const CSM_GOALS = [
  'להעלות עוד 3 נכסים דרך גבריאלה עד יום חמישי',
  'לייצר 2 פוסטים שיווקיים לנכסים קיימים',
  'לנהל מעקב אחרי 3 פניות של קונים',
];

const CSM_FB_CATEGORY = { pilot_blocker:'חוסם פיילוט', daily_efficiency:'יעילות יומיומית', office_management:'ניהול משרד' };
const CSM_FB_SEVERITY = { blocker:'חוסם', usability:'שימושיות', enhancement:'שיפור' };
const CSM_FB_STATUS   = { open:'פתוח', planned:'בתכנון', in_progress:'בפיתוח', done:'בוצע', declined:'לא ייעשה' };

/* ---------- ספרייה: שלושת המסלולים ---------- */
const CSM_LIBRARY = [
  { track:'new', title:'מסלול סוכן/ת חדש/ה', points:[
    'יסודות: איך נראה יום עבודה, ממה מורכבת עמלה ולמה בלעדיות שווה יותר',
    'גיוס נכסים: הכנה לפגישה עם בעלים, ושאלה למנטור לפני כל פגישה',
    'סינון לקוחות: תקציב, אזור, מימון ולוח זמנים - ולהזין את זה לגבריאלה מיד',
    'גבריאלה כמנטורית: "איך עונים לבעלים שאומר/ת שיש לו/ה כבר יועץ נדל״ן?"' ],
    cmds:['mentor', 'property', 'client'] },
  { track:'veteran', title:'מסלול סוכן/ת ותיק/ה', points:[
    'חיסכון בזמן: נכס מהודעה אחת במקום טופס, ולקוח/ה מסיכום שיחה',
    'שיווק בכמויות: פוסט לכל נכס בעשר שניות, ותיאור שיווקי שמתעדכן לבד',
    'התאמות אוטומטיות: סיכום ההתאמות שלוש פעמים ביום, בלי לחפש ידנית',
    'תזכורות: כל "אחזור אליך" הופך למשימה עם מועד' ],
    cmds:['post', 'match', 'reminder'] },
  { track:'office', title:'מסלול מנהל/ת משרד', points:[
    'מה רואים על הסוכנים: דאשבורד המשרד וזמן התגובה ללידים',
    'נכסים ולקוחות של המשרד: רמות שיתוף (פרטי / משרדי / רשת) ומסירה בהפנייה',
    'הזמנת סוכנים לצוות, ותפקיד מנהל/ת',
    'המנטור של המשרד: סיכום יומי ונושאים לישיבת צוות' ],
    cmds:['match', 'post'] },
];

let csmRows = [];
let csmUserId = null;   // auth.uid() - ל-created_by / updated_by

function csmCtx(){
  if (window.CSM_CTX) return window.CSM_CTX;
  const a = typeof currentAgent !== 'undefined' ? currentAgent : null;
  return { isStaff:false, isAdmin: !!(a && a.is_platform_admin) };
}

function csmEnsureCss(){
  if (document.getElementById('csmWorkspaceCss')) return;
  const l = document.createElement('link');
  l.id = 'csmWorkspaceCss';
  l.rel = 'stylesheet';
  l.href = '/assets/csm-workspace.css';
  document.head.appendChild(l);
}
let csmLoaded = false;
let csmTab = 'pipeline';
let csmFilter = '';
let csmStage = '';      // '' = כל השלבים; אחרת שלב אחד בלבד בצנרת
let csmSession = null;   // { agent, draft }
let csmArea = '';        // slug של שוק (assets/markets.js), CSM_AREA_NONE, או '' = כל האזורים. משותף לצנרת ולמשרדים
let csmAgentOnly = '';   // כרטיס של סוכן/ת אחד/ת בצנרת (csmOpenAgent)
let csmAgentBack = '';   // הלשונית שממנה הוא נפתח, לכפתור "חזרה"
let csmAreasReady = false;   // csm_agent_areas ורשימת השווקים נטענו. בלעדיהן המסנן לא מוצג
const CSM_AREA_NONE = '-';

// תאריך ושעה בשעון ישראל, כמו היומן וההתראות. פורמט אחד שנבנה פעם אחת (לא toLocaleString לכל שורה)
const csmDateTimeFmt = new Intl.DateTimeFormat('he-IL', { timeZone:'Asia/Jerusalem', day:'numeric', month:'numeric', year:'2-digit', hour:'2-digit', minute:'2-digit' });
function csmFmtDateTime(v){ return v ? csmDateTimeFmt.format(new Date(v)) : ''; }
// תחילת יום (YYYY-MM-DD, ועוד plusDays) בשעון ישראל - גבולות טווח התאריכים, באותו שעון שבו השיחות מוצגות
function csmIlDayStart(ymd, plusDays){
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d + (plusDays || 0));
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone:'Asia/Jerusalem', hourCycle:'h23', year:'numeric', month:'numeric', day:'numeric', hour:'numeric', minute:'numeric' })
    .formatToParts(new Date(guess)).map(x => [x.type, x.value]));
  const offset = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess;
  return new Date(guess - offset);
}
function csmFmtDate(v){
  return v ? new Date(v).toLocaleDateString('he-IL', { day:'numeric', month:'numeric' }) : '';
}
function csmDaysSince(v){
  return v ? Math.floor((Date.now() - new Date(v).getTime()) / 86400000) : null;
}

/* ---------- ציון הבריאות (0-100) ----------
   גבריאלה היא הליבה, ולכן היא שווה 60: מתי לאחרונה (40) וכמה בשבוע (20).
   שאר ה-40: נכסים פעילים, לקוחות, והדירוג מהפגישה. חישוב בדפדפן ולא במסד,
   כי הוא כלי מיון להטמעה ולא מדד שמישהו אחר צורך. */
function csmHealth(r){
  const d = csmDaysSince(r.last_gabriela_at);
  let s = d == null ? 0 : d <= 2 ? 40 : d <= 5 ? 25 : d <= 14 ? 10 : 0;
  s += Math.min(r.gabriela_7d || 0, 10) * 2;
  s += Math.min(r.active_listings || 0, 5) * 3;
  s += Math.min(r.clients || 0, 5) * 3;
  const rates = [r.last_clarity, r.last_time_saving].filter(x => x != null);
  if (rates.length) s += Math.round((rates.reduce((a, b) => a + b, 0) / rates.length - 1) / 4 * 10);
  return Math.max(0, Math.min(100, s));
}
// התרעה: 5 ימים ומעלה בלי הודעה לגבריאלה, למי שנרשם/ה לפני יותר מ-5 ימים
function csmRisk(r){
  const d = csmDaysSince(r.last_gabriela_at);
  if (d != null && d < 5) return '';
  if ((csmDaysSince(r.joined_at) || 0) < 5) return '';
  return d == null ? 'עוד לא כתב/ה לגבריאלה' : d + ' ימים בלי גבריאלה';
}

/* ---------- אזורי פעילות ----------
   r.areas מ-csm_agent_areas (אותה הגדרה של agent_works_city, ברמת השוק), ותמיד עם ערך אחד לפחות
   (CSM_AREA_NONE). השמות מ-assets/markets.js: ב-csm.html הוא נטען בדף, וב-CRM דרך crmNeed.
   כל כשל = בלי מסנן, והמסכים עובדים כרגיל. */
function csmLoadMarkets(){
  if (window.ShukMarkets || typeof crmNeed !== 'function') return Promise.resolve(!!window.ShukMarkets);
  return crmNeed('markets').then(() => !!window.ShukMarkets, () => false);
}
function csmAreaLabel(slug){
  if (slug === CSM_AREA_NONE) return 'לא הוגדר אזור';
  const m = window.ShukMarkets && window.ShukMarkets.bySlug(slug);
  return m ? m.label : slug;
}
// "כל הארץ" נשמר כרשימת כל השווקים (crm-areas.js), ולכן בכרטיס הוא מזוהה ולא נפרס לעשרות שמות
function csmAreasText(areas){
  const all = window.ShukMarkets && window.ShukMarkets.list;
  return all && all.every(m => areas.includes(m.slug)) ? 'כל הארץ' : areas.map(csmAreaLabel).join(', ');
}
function csmInArea(r){ return !csmArea || r.areas.includes(csmArea); }
// groups: רשימה של רשימות סוכנים (סוכן/ת אחד/ת בצנרת, משרד שלם במשרדים). המספר = כמה מהן פועלות באזור
function csmAreaSelectHtml(groups){
  if (!csmAreasReady) return '';
  const counts = new Map();
  groups.forEach(g => new Set(g.flatMap(r => r.areas))
    .forEach(a => counts.set(a, (counts.get(a) || 0) + 1)));
  if (csmArea && !counts.has(csmArea)) counts.set(csmArea, 0);
  const rank = a => a === CSM_AREA_NONE ? -1 : counts.get(a);
  const opts = [...counts.keys()].sort((a, b) => rank(b) - rank(a)).map(a =>
    `<option value="${escapeHtml(a)}"${a === csmArea ? ' selected' : ''}>${escapeHtml(csmAreaLabel(a))} (${counts.get(a)})</option>`).join('');
  return `<select class="csm-area" id="csmArea" aria-label="סינון לפי אזור פעילות"><option value="">כל האזורים</option>${opts}</select>`;
}

async function loadCsm(force){
  const host = document.getElementById('csmBody');
  if (!host) return;
  csmEnsureCss();
  if (!csmUserId){
    const { data: { session } } = await sb.auth.getSession();
    csmUserId = session && session.user ? session.user.id : null;
  }
  // קישור ישיר לשיחה (csmCallLink): ‏?call= באזור, ‏?csmcall= בפיקוח ב-CRM. פעם אחת
  if (!csmLoaded){
    const qs = new URLSearchParams(location.search);
    const linked = qs.get('call') || qs.get('csmcall');
    if (linked && /^[0-9a-f-]{36}$/i.test(linked)){ csmTab = 'calls'; csmCallOpen = linked; }
  }
  if (csmLoaded && !force){ csmRender(); return; }
  if (!csmLoaded) host.innerHTML = '<div class="empty-state">טוען…</div>';
  const [{ data, error }, , areas, markets] = await Promise.all([
    sb.rpc('csm_agents_overview'),
    csmLoadCallCounts(),
    sb.rpc('csm_agent_areas'),
    csmLoadMarkets(),
  ]);
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  csmRows = data || [];
  csmAreasReady = !areas.error && markets;
  if (!csmAreasReady) csmArea = '';
  const areaBy = new Map((areas.data || []).map(x => [x.agent_id, x]));
  csmRows.forEach(r => { const x = areaBy.get(r.agent_id); r.areas = x && x.areas && x.areas.length ? x.areas : [CSM_AREA_NONE]; r.slug = x && x.slug || ''; });
  csmLoaded = true;
  if (!csmUnreadTimer) csmRefreshUnread();
  const atRisk = csmRows.filter(r => csmRisk(r) && r.stage !== 'champion').length;
  if (typeof accSetCount === 'function') accSetCount('accCsm', atRisk || '');
  csmRender();
}

// רשומים על csm_staff.id (היא), ולכן לא בתצוגת הפיקוח ב-CRM
// יומן השיחות (calls) אינו כאן: מנהל/ת הפלטפורמה רואה אותו כמו הצוות (csm_calls פתוחה ל-current_is_csm)
const CSM_STAFF_TABS = ['today', 'queue', 'mentor', 'insights', 'agenda', 'notifications', 'settings'];

function csmRender(){
  const ctx = csmCtx();
  // "שיחה חדשה" שנלחצה לפני שהיומן נטען (csmDialWanted) תקפה רק לביקור הזה ביומן: מעבר ללשונית אחרת מבטל אותה,
  // אחרת לוח החיוג היה נפתח מעצמו בכניסה הבאה
  if (csmTab !== 'calls') csmDialWanted = false;
  if (csmTab !== 'pipeline') csmAgentOnly = '';
  CSM_STAFF_TABS.forEach(t => document.querySelectorAll(`.csm-tabs [data-csm-tab="${t}"]`).forEach(b => { b.hidden = !ctx.isStaff; }));
  const staffTab = document.querySelector('[data-csm-tab="staff"]');
  if (staffTab) staffTab.hidden = !ctx.isAdmin;
  if (CSM_STAFF_TABS.includes(csmTab) && !ctx.isStaff) csmTab = 'pipeline';
  if (csmTab === 'staff' && !ctx.isAdmin) csmTab = 'pipeline';
  document.querySelectorAll('[data-csm-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.csmTab === csmTab)));
  // כותרת המסך ב-csm.html (‏data-label / data-sub על כפתור הניווט). ב-CRM אין
  csmPaintPageHead();
  const host = document.getElementById('csmBody');
  if (!host) return;
  if (csmTab === 'today') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadToday(); }
  else if (csmTab === 'pipeline') host.innerHTML = csmPipelineHtml();
  else if (csmTab === 'offices') host.innerHTML = csmOfficesHtml();
  else if (csmTab === 'prospects'){
    if (csmProspLoaded) host.innerHTML = csmProspectsHtml();
    else { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadProspects(); }
  }
  else if (csmTab === 'mentor') host.innerHTML = csmMentorHtml();
  else if (csmTab === 'staff') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadStaff(); }
  else if (csmTab === 'calls') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadCalls(); }
  else if (csmTab === 'insights') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadInsights(); }
  else if (csmTab === 'agenda') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadAgenda(); }
  else if (csmTab === 'notifications') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadNotifs(); }
  else if (csmTab === 'settings') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadSettings(); }
  else if (csmTab === 'feedback') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadFeedback(); }
  else if (csmTab === 'stories') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadStories(); }
  // גיוס (assets/csm-prospecting.js): תור החיוג, מאגר הטלפונים ודוח המשפך
  else if (csmTab === 'queue' && typeof csmLoadQueue === 'function') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadQueue(); }
  else if (csmTab === 'raw' && typeof csmRenderRaw === 'function') csmRenderRaw();
  else if (csmTab === 'funnel' && typeof csmLoadFunnel === 'function') { host.innerHTML = '<div class="empty-state">טוען…</div>'; csmLoadFunnel(); }
  else host.innerHTML = csmLibraryHtml();
}

/* הפעולה הראשית של כל מסך יושבת בכותרת שלו (csm.html), באותו מקום ובאותו גודל. ב-CRM אין כותרת מסך:
   מסך שמוצג גם שם (היום - הלידים) מצייר את אותו כפתור בתוך התוכן, מאותה פונקציה (csmHasPageHead) */
function csmHasPageHead(){ return !!document.getElementById('csmPageAction'); }
function csmPageActionHtml(tab){
  if (tab === 'agenda') return '<button type="button" class="btn btn-gold" data-csm-ev-new="">+ פגישה חדשה</button>';
  if (tab === 'prospects') return '<button type="button" class="btn btn-gold" data-csm-prospect-new>+ מתעניין/ת</button>';
  if (tab === 'raw') return '<button type="button" class="btn btn-gold" data-csm-raw-new>+ מספר</button> <button type="button" class="btn btn-ghost" data-csm-raw-upload>העלאת רשימה</button>';
  if (tab === 'calls' && csmCtx().isStaff) return `<button type="button" class="btn btn-gold" data-csm-call-new aria-controls="csmDialPanel" aria-expanded="false">${CSM_PHONE_SVG} שיחה חדשה</button>`;
  return '';
}

function csmPaintPageHead(){
  const title = document.getElementById('csmPageTitle');
  if (!title) return;
  const act = document.getElementById('csmPageAction');
  if (act) act.innerHTML = csmPageActionHtml(csmTab);
  // ב"היום" הברכה והתאריך הם הכותרת
  title.closest('.csm-page-head').hidden = csmTab === 'today';
  const cur = document.querySelector(`.csm-tabs [data-csm-tab="${csmTab}"]`);
  title.textContent = cur ? cur.dataset.label || cur.textContent.trim() : '';
  const sub = document.getElementById('csmPageSub');
  if (sub){ sub.textContent = cur && cur.dataset.sub || ''; sub.hidden = !sub.textContent; }
}

/* ---------- היום ----------
   מסך הפתיחה שלה (‏csm.html בלבד, צוות ההטמעה): העצה של המנטור מהבוקר, הפגישות
   של היום, ולמי לפנות היום - מתוך אותן שורות של הצנרת (csmRisk, מועד הקשר,
   ומי שנרשם/ה ועוד אין לו/ה פגישה), בלי חישוב חדש. */
/* שפופרת כ-SVG ולא כאימוג'י: 📞 צבעוני נבלע ברקע הירוק של .btn-call. החיוג המוקלט - אותה שפופרת
   עם נקודת הקלטה, ולא ☎️ אדום שנקרא כ"ניתוק" */
const CSM_PHONE_PATH = '<path d="M5 4h3l1.5 4.5-2 1.3a11 11 0 0 0 6.7 6.7l1.3-2L20 16v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>';
const CSM_PHONE_SVG = '<svg class="csm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">' + CSM_PHONE_PATH + '</svg>';
const CSM_REC_SVG = '<svg class="csm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">' + CSM_PHONE_PATH + '<circle cx="18.5" cy="5.5" r="3" fill="#C0392B" stroke="#fff" stroke-width="1.5"/></svg>';
const CSM_WA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.2.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3.9 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2.1.7 2.8.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.5-.3z"/></svg>';
let csmToday = { events:[], tip:null };

function csmInitials(name){
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  return w.length ? (w[0][0] + (w[1] ? w[1][0] : '')) : '?';
}

async function csmLoadToday(){
  const host = document.getElementById('csmBody');
  const day = csmIlDate(Date.now());
  const fromIso = csmIlToIso(day, '00:00');
  const toIso = new Date(new Date(fromIso).getTime() + 86400000).toISOString();
  const staffId = csmCtx().staffId;
  const [ev, tip] = await Promise.all([
    sb.from('csm_agenda').select('*').eq('staff_id', staffId)
      .gte('starts_at', fromIso).lt('starts_at', toIso).order('starts_at').limit(50),
    sb.from('csm_notifications').select('id,kind,title,body,read_at,created_at')
      .eq('staff_id', staffId).eq('kind', 'mentor_tip').order('created_at', { ascending:false }).limit(1),
    csmLoadProfile(),
  ]);
  if (csmTab !== 'today') return;
  if (ev.error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(ev.error)) + '</div>'; return; }
  const t = ((tip.data || []).find(n => n.kind === 'mentor_tip')) || null;
  csmToday = {
    events: (ev.data || []).filter(e => csmIlDate(new Date(e.starts_at).getTime()) === day),
    tip: t && csmIlDate(new Date(t.created_at).getTime()) === day ? t : null,
  };
  host.innerHTML = csmTodayHtml();
}

// למי לפנות היום: בסיכון, מועד קשר שהגיע, ומי שנרשם/ה ועוד אין לו/ה פגישה
function csmTodayContacts(bookedToday){
  const endOfDay = new Date(csmIlToIso(csmIlDate(Date.now() + 86400000), '00:00')).getTime();
  return csmRows.filter(r => r.stage !== 'champion' && !bookedToday.has(r.agent_id)).map(r => {
    const risk = csmRisk(r);
    const f = r.next_followup_at ? new Date(r.next_followup_at).getTime() : null;
    let why = '', rank = 0;
    if (risk){ why = risk; rank = 3; }
    else if (f != null && f < endOfDay){ why = f < Date.now() - 86400000 ? 'מועד הקשר עבר' : 'מועד קשר היום'; rank = 2; }
    else if (r.stage === 'registered' && !r.sessions){ const d = csmDaysSince(r.joined_at) || 0; why = 'נרשם/ה ' + (d ? 'לפני ' + d + ' ימים' : 'היום') + ', עוד אין פגישה'; rank = 1; }
    return { r, why, rank };
  }).filter(x => x.rank).sort((a, b) => b.rank - a.rank || csmHealth(a.r) - csmHealth(b.r));
}

function csmTodayHtml(){
  const p = csmProfile || {};
  const name = String(p.display_name || '').split(' ')[0];
  const hour = Number(csmIlTime(Date.now()).slice(0, 2));
  const hello = hour < 12 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : hour < 21 ? 'ערב טוב' : 'לילה טוב';
  const byAgent = Object.fromEntries(csmRows.map(r => [r.agent_id, r]));
  const live = csmToday.events.filter(e => e.status === 'scheduled');
  const booked = new Set(live.map(e => e.agent_id).filter(Boolean));
  const contacts = csmTodayContacts(booked);
  const risk = csmRows.filter(r => csmRisk(r) && r.stage !== 'champion').length;
  const tile = (n, label, tab, tone) => `<button type="button" class="csm-kpi${tone ? ' is-' + tone : ''}" data-csm-tab="${tab}">
      <strong>${n}</strong><span>${escapeHtml(label)}</span></button>`;
  const phoneBtns = csmPhoneBtns;
  const evRow = e => {
    const a = e.agent_id ? byAgent[e.agent_id] : null;
    return `<li class="csm-today-ev">
      <span class="csm-today-time">${escapeHtml(csmIlTime(new Date(e.starts_at).getTime()))}</span>
      <div class="csm-today-main"><strong>${escapeHtml(e.title || CSM_AG_KIND[e.kind] || 'פגישה')}</strong>
        <div class="csm-card-meta">${escapeHtml(CSM_AG_KIND[e.kind] || '')}${a && a.agency_name ? ' · ' + escapeHtml(a.agency_name) : ''}${e.location ? ' · ' + escapeHtml(e.location) : ''}</div></div>
      <div class="csm-today-btns">
        ${e.meeting_url ? `<a class="btn btn-gold btn-sm" href="${escapeHtml(e.meeting_url)}" target="_blank" rel="noopener noreferrer" aria-label="כניסה לפגישה (נפתח בלשונית חדשה)">כניסה</a>` : ''}
        ${phoneBtns(a)}
      </div></li>`;
  };
  const cRow = ({ r, why, rank }) => `<li class="csm-today-row">
      <span class="csm-av" aria-hidden="true">${escapeHtml(csmInitials(r.display_name))}</span>
      <div class="csm-today-main"><button type="button" class="csm-link" data-csm-agent-card="${escapeHtml(r.agent_id)}">${escapeHtml(r.display_name || 'ללא שם')}</button>
        <div class="csm-card-meta">${escapeHtml(r.agency_name || '')}${r.agency_name ? ' · ' : ''}<span class="${rank === 3 ? 'csm-risk-txt' : ''}">${escapeHtml(why)}</span></div></div>
      <div class="csm-today-btns">${phoneBtns(r)}
        <button type="button" class="btn btn-icon btn-ghost" data-csm-ev-new="${escapeHtml(r.agent_id)}" aria-label="קביעת פגישה עם ${escapeHtml(r.display_name || 'סוכן/ת')}">📅</button></div></li>`;
  return `<div class="csm-today">
    <div class="csm-hello"><h3>${escapeHtml(hello)}${name ? ', ' + escapeHtml(name) : ''}</h3>
      <p>${escapeHtml(csmIlDayLabel(csmIlDate(Date.now())))}</p></div>
    <div class="csm-kpis">
      ${tile(live.length, 'פגישות היום', 'agenda')}
      ${tile(contacts.length, 'לפנות היום', 'pipeline', contacts.length ? 'warn' : '')}
      ${tile(risk, 'בסיכון', 'pipeline', risk ? 'risk' : '')}
      ${tile(csmRows.length, 'סוכנים בתיק', 'pipeline')}
    </div>
    <div class="csm-today-grid">
      <section class="csm-box csm-tip-box" aria-label="העצה של המנטור">
        <h4>💡 העצה של המנטור להיום</h4>
        ${csmToday.tip ? `<p class="csm-tip-text">${escapeHtml(csmToday.tip.body || csmToday.tip.title)}</p>`
          : `<p class="csm-hint">העצה של היום מגיעה ${p.digest_time ? 'ב-' + escapeHtml(String(p.digest_time).slice(0, 5)) : 'בשעת סיכום הבוקר'} בימי העבודה שלך, כאן ובוואטסאפ. בינתיים אפשר לשאול את המנטור.</p>`}
        <button type="button" class="btn btn-ghost btn-sm" data-csm-tab="mentor">${csmToday.tip ? 'שאלת המשך למנטור' : 'שאלה למנטור'}</button>
      </section>
      <section class="csm-box csm-box-ev" aria-label="הפגישות של היום">
        <h4>📅 הפגישות של היום <span class="csm-count">${live.length}</span></h4>
        ${live.length ? `<ul class="csm-today-list">${live.map(evRow).join('')}</ul>` : '<p class="csm-hint">אין פגישות היום.</p>'}
        <button type="button" class="btn btn-ghost btn-sm" data-csm-ev-new="">+ פגישה חדשה</button>
      </section>
      <section class="csm-box csm-box-wide csm-box-contacts" aria-label="למי לפנות היום">
        <h4>📞 למי לפנות היום <span class="csm-count">${contacts.length}</span></h4>
        ${contacts.length ? `<ul class="csm-today-list">${contacts.slice(0, 8).map(cRow).join('')}</ul>
          ${contacts.length > 8 ? `<button type="button" class="btn btn-ghost btn-sm" data-csm-tab="pipeline">עוד ${contacts.length - 8} בצנרת</button>` : ''}`
          : '<p class="csm-hint">אין היום מי שמחכה לך. זה זמן טוב לתאם פגישה עם משרד חדש.</p>'}
      </section>
      <section class="csm-box csm-box-wide csm-quick" aria-label="פעולות מהירות">
        <a class="btn btn-ghost" href="https://wa.me/${escapeHtml(String(ASSISTANT_WA_NUMBER))}?text=${encodeURIComponent('היי גבריאלה')}" target="_blank" rel="noopener noreferrer" aria-label="שיחה עם גבריאלה בוואטסאפ (נפתח בלשונית חדשה)">${CSM_WA_SVG} גבריאלה</a>
        <button type="button" class="btn btn-ghost" data-csm-tab="calls">🎙 העלאת הקלטה</button>
        <button type="button" class="btn btn-ghost" data-csm-tab="library">📘 פקודות להדרכה</button>
      </section>
    </div>
  </div>`;
}

/* ---------- הצנרת ---------- */
function csmPipelineHtml(){
  if (!csmRows.length) return '<div class="empty-state">אין עדיין סוכנים פעילים במערכת.</div>';
  const only = csmAgentOnly && csmRows.find(r => r.agent_id === csmAgentOnly);
  if (only) return `<div class="csm-toolbar">
      <button type="button" class="btn btn-ghost" data-csm-tab="${csmAgentBack}">חזרה</button>
      <button type="button" class="btn btn-ghost" data-csm-tab="pipeline">לכל הסוכנים</button>
    </div>
    <div class="csm-cards">${csmCardHtml(only)}</div>`;
  const q = csmFilter.trim().toLowerCase();
  const inArea = csmRows.filter(csmInArea);
  const rows = inArea.filter(r => !q || [r.display_name, r.agency_name, r.phone].some(x => String(x || '').toLowerCase().includes(q)));
  const risk = inArea.filter(r => csmRisk(r) && r.stage !== 'champion').length;
  const head = `
    <div class="csm-toolbar">
      <input type="search" class="csm-search" id="csmSearch" placeholder="חיפוש לפי שם, משרד או טלפון" value="${escapeHtml(csmFilter)}" aria-label="חיפוש סוכן/ת">
      ${csmAreaSelectHtml(csmRows.map(r => [r]))}
      <button type="button" class="btn btn-ghost" data-csm-refresh>רענון</button>
    </div>
    <p class="acc-sub">${inArea.length} סוכנים · ${risk ? `<strong class="csm-risk-txt">${risk} בלי גבריאלה 5+ ימים</strong>` : 'אין סוכנים בסיכון כרגע'}</p>`;
  /* ‏בלי גלילה לצד: היא לא נראתה במחשב והייתה לא נוחה (18.10.2026). במקומה
     שורת שלבים עם מספר לכל אחד - לחיצה מציגה שלב אחד בלבד, והכרטיסים שלו
     מתפרסים ברשת על כל הרוחב. "כל השלבים" מציג את העמודות בשורות. */
  const sorted = list => list.slice()
    .sort((a, b) => (csmRisk(b) ? 1 : 0) - (csmRisk(a) ? 1 : 0) || csmHealth(a) - csmHealth(b));
  const chips = `<div class="csm-stage-chips" role="tablist" aria-label="סינון לפי שלב">
      <button type="button" role="tab" data-csm-stage-filter="" aria-selected="${!csmStage}">כל השלבים <span>${rows.length}</span></button>
      ${CSM_STAGES.map(st => `<button type="button" role="tab" data-csm-stage-filter="${st.key}" aria-selected="${csmStage === st.key}"${st.key === 'at_risk' ? ' class="is-risk"' : ''}>${escapeHtml(st.label)} <span>${rows.filter(r => r.stage === st.key).length}</span></button>`).join('')}
    </div>`;
  // בטלפון עמודה ריקה מוסתרת, ולכן חיפוש בלי תוצאות היה משאיר מסך ריק בלי הסבר
  if (!rows.length) return head + chips + '<div class="empty-state">אין סוכנים שתואמים לחיפוש ולאזור.</div>';
  if (csmStage){
    const st = CSM_STAGES.find(x => x.key === csmStage) || CSM_STAGES[0];
    const list = sorted(rows.filter(r => r.stage === st.key));
    return head + chips + `<div class="csm-cards">${list.map(csmCardHtml).join('') || '<div class="csm-col-empty">אין כאן אף אחד/ת</div>'}</div>`;
  }
  const cols = CSM_STAGES.map(st => {
    const list = sorted(rows.filter(r => r.stage === st.key));
    return `
      <section class="csm-col${st.key === 'at_risk' ? ' is-risk' : ''}${list.length ? '' : ' is-empty'}" aria-label="${escapeHtml(st.label)}">
        <h4>${escapeHtml(st.label)} <span class="csm-count">${list.length}</span></h4>
        ${list.map(csmCardHtml).join('') || '<div class="csm-col-empty">אין כאן אף אחד/ת</div>'}
      </section>`;
  }).join('');
  return head + chips + '<div class="csm-board">' + cols + '</div>';
}

function csmCardHtml(r){
  const h = csmHealth(r);
  const tone = h >= 60 ? 'good' : h >= 30 ? 'mid' : 'low';
  const risk = csmRisk(r);
  const follow = r.next_followup_at ? csmDaysSince(r.next_followup_at) : null;
  const who = escapeHtml(r.display_name || 'סוכן/ת');
  return `
    <article class="csm-card is-${tone}" data-agent="${escapeHtml(r.agent_id)}">
      <div class="csm-card-head">
        <span class="csm-av" aria-hidden="true">${escapeHtml(csmInitials(r.display_name))}</span>
        <div class="csm-card-id">
          <strong>${escapeHtml(r.display_name || 'ללא שם')}</strong>
          <div class="csm-card-meta">${escapeHtml(r.agency_name || '')}${r.tier ? ' · ' + escapeHtml(r.tier) : ''} · הצטרף/ה ${escapeHtml(csmFmtDate(r.joined_at))}</div>
        </div>
        <span class="csm-health ${tone}" title="ציון בריאות (0-100)">${h}</span>
      </div>
      ${risk || (follow != null && follow >= 0) ? `<div class="csm-badges">
        ${risk ? `<span class="csm-badge risk">⚠ ${escapeHtml(risk)}</span>` : ''}
        ${follow != null && follow >= 0 ? `<span class="csm-badge due">📅 קשר הבא ${follow === 0 ? 'היום' : 'עבר לפני ' + follow + ' ימים'}</span>` : ''}
      </div>` : ''}
      <div class="csm-stats">
        <span>💬 <b>${r.gabriela_7d || 0}</b> הודעות לגבריאלה (7 ימים)</span>
        <span>🏠 <b>${r.active_listings || 0}</b> נכסים פעילים</span>
        <span>👥 <b>${r.clients || 0}</b> לקוחות</span>
        <span>✅ <b>${r.open_tasks || 0}</b> משימות פתוחות</span>
        ${r.last_clarity ? `<span>⭐ דירוג בהדרכה <b>${r.last_clarity}</b></span>` : ''}
      </div>
      ${r.last_weekly_goal ? `<div class="csm-card-goal">🎯 ${escapeHtml(r.last_weekly_goal)}</div>` : ''}
      <div class="csm-card-actions">
        <button type="button" class="btn btn-gold csm-card-main" data-csm-session="${escapeHtml(r.agent_id)}">${r.sessions ? 'פגישה נוספת' : 'פגישת הצלחה ראשונה'}</button>
        ${r.phone ? `${csmCallMenu(r)}
        <a class="btn btn-icon btn-wa" href="https://wa.me/${escapeHtml(csmWaDigits(r.phone))}" target="_blank" rel="noopener noreferrer" aria-label="וואטסאפ ל${who} (נפתח בלשונית חדשה)" title="וואטסאפ">${CSM_WA_SVG}</a>` : ''}
        <button type="button" class="btn btn-icon btn-ghost" data-csm-agent-edit="${escapeHtml(r.agent_id)}" aria-label="עריכת פרטים והערות של ${who}" title="עריכת פרטים והערות">✏️</button>
        ${csmCtx().isStaff ? `<button type="button" class="btn btn-icon btn-ghost" data-csm-ev-new="${escapeHtml(r.agent_id)}" aria-label="קביעת פגישה עם ${who}" title="קביעת פגישה">📅</button>` : ''}
        ${csmCallCounts[r.agent_id] ? `<button type="button" class="btn btn-ghost" data-csm-agent-calls="${escapeHtml(r.agent_id)}" aria-label="השיחות עם ${who}">🎙 שיחות עם ${who} (${csmCallCounts[r.agent_id]})</button>` : ''}
      </div>
      ${csmContactHtml(r)}
    </article>`;
}

/* פרטי הקשר ורמת השימוש - מקופלים, כדי שהקנבן יישאר קריא */
function csmContactHtml(r){
  const days = v => { const d = csmDaysSince(v); return d == null ? 'אף פעם' : d === 0 ? 'היום' : 'לפני ' + d + ' ימים'; };
  const addr = [r.agency_address, r.agency_city].filter(Boolean).join(', ');
  const opts = CSM_STAGES.map(s => `<option value="${s.key}"${s.key === r.stage ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('');
  return `<details class="csm-more"${r.agent_id === csmAgentOnly ? ' open' : ''}><summary>פרטים, שלב ומסלולים</summary>
    <label class="csm-stage-sel"><span>השלב בצנרת</span>
      <select data-csm-stage="${escapeHtml(r.agent_id)}">${opts}</select>
    </label>
    ${r.phone ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(csmPricingWa(r))}" target="_blank" rel="noopener noreferrer" aria-label="שליחת דף המסלולים ל${escapeHtml(r.display_name || 'סוכן/ת')} בוואטסאפ (נפתח בלשונית חדשה)">💬 שליחת המסלולים</a>` : '<div class="csm-card-meta">אין טלפון בכרטיס</div>'}
    <button type="button" class="btn btn-ghost btn-sm" data-csm-agent-edit="${escapeHtml(r.agent_id)}">✏️ עריכת פרטים והערות</button>
    <dl>
      ${r.phone ? `<dt>טלפון</dt><dd><a href="tel:${escapeHtml(r.phone)}" dir="ltr">${escapeHtml(r.phone)}</a></dd>` : ''}
      ${r.email ? `<dt>מייל</dt><dd><a href="mailto:${escapeHtml(r.email)}" dir="ltr">${escapeHtml(r.email)}</a></dd>` : ''}
      ${addr ? `<dt>המשרד</dt><dd>${escapeHtml(addr)}</dd>` : ''}
      ${csmAreasReady ? `<dt>אזורי פעילות</dt><dd>${escapeHtml(csmAreasText(r.areas))}</dd>` : ''}
      ${r.slug && r.license_ok ? `<dt>הדף באתר</dt><dd><a href="/agent?slug=${escapeHtml(encodeURIComponent(r.slug))}" target="_blank" rel="noopener noreferrer" aria-label="הדף באתר של ${escapeHtml(r.display_name || 'סוכן/ת')} (נפתח בלשונית חדשה)">פתיחת הדף</a></dd>` : ''}
      <dt>תפקיד</dt><dd>${r.role === 'manager' ? 'מנהל/ת משרד' : 'סוכן/ת'}${r.license_ok ? '' : ' · רישיון לא מאושר'}</dd>
      <dt>כניסה ל-CRM</dt><dd>${escapeHtml(days(r.last_login_at))}</dd>
      <dt>גבריאלה</dt><dd>${escapeHtml(days(r.last_gabriela_at))} · ${r.gabriela_30d || 0} הודעות ב-30 יום</dd>
      <dt>נכסים</dt><dd>${r.active_listings || 0} פעילים מתוך ${r.listings_total || 0}${r.has_post ? ' · יש פוסט שיווקי' : ''}</dd>
      <dt>המנטור</dt><dd>${r.mentor_30d || 0} שאלות ב-30 יום</dd>
      ${r.stage_notes ? `<dt>הערה</dt><dd>${escapeHtml(r.stage_notes)}</dd>` : ''}
    </dl></details>`;
}

/* ---------- משרדים ----------
   מקובץ מאותן שורות של הצנרת, בלי שאילתה נוספת. הסדר לפי כללי התעדוף של
   מנטור ההטמעה (CSM_PRIORITY ב-playbook.ts): מנהל/ת שמשתמש/ת, ואז גודל. */
function csmOffices(){
  const by = new Map();
  csmRows.forEach(r => {
    const k = r.agency_id || 'none';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  });
  return [...by.values()].map(list => {
    const managers = list.filter(r => r.role === 'manager');
    return {
      name: list[0].agency_name || 'ללא משרד',
      address: [list[0].agency_address, list[0].agency_city].filter(Boolean).join(', '),
      agents: list, managers,
      managerActive: managers.some(r => { const d = csmDaysSince(r.last_gabriela_at); return d != null && d < 7; }),
      active7: list.filter(r => (r.gabriela_7d || 0) > 0).length,
      listings: list.reduce((s, r) => s + (r.active_listings || 0), 0),
      risk: list.filter(r => csmRisk(r) && r.stage !== 'champion').length,
      health: Math.round(list.reduce((s, r) => s + csmHealth(r), 0) / list.length),
    };
  }).sort((a, b) => (b.managerActive - a.managerActive) || (b.agents.length - a.agents.length));
}

// הכרטיס המלא של סוכן/ת אחד/ת, מכל לשונית (משרדים, היום, התראות), בלי לגעת בחיפוש ובמסננים
function csmOpenAgent(agentId){
  csmAgentOnly = agentId;
  csmAgentBack = csmTab;
  csmTab = 'pipeline';
  csmRender();
  if (csmHasPageHead()) window.scrollTo({ top:0 }); else document.getElementById('accCsm').scrollIntoView({ block:'start' });
}

function csmAgentCardBtn(r){
  const who = escapeHtml(r.display_name || 'ללא שם');
  return `<button type="button" class="csm-link" data-csm-agent-card="${escapeHtml(r.agent_id)}" aria-label="פתיחת הכרטיס של ${who}">${who}</button>`;
}

function csmOfficesHtml(){
  if (!csmRows.length) return '<div class="empty-state">אין עדיין משרדים.</div>';
  const q = csmFilter.trim().toLowerCase();
  const all = csmOffices();
  const list = all.filter(o => o.agents.some(csmInArea) && (!q || o.name.toLowerCase().includes(q) || o.address.toLowerCase().includes(q)));
  return `<div class="csm-toolbar">
      <input type="search" class="csm-search" id="csmSearch" placeholder="חיפוש משרד או עיר" value="${escapeHtml(csmFilter)}" aria-label="חיפוש משרד">
      ${csmAreaSelectHtml(all.map(o => o.agents))}
      <button type="button" class="btn btn-ghost" data-csm-refresh>רענון</button>
    </div>
    <p class="acc-sub">ממוין לפי מנהל/ת שמשתמש/ת בגבריאלה ואז לפי גודל. ללשונית "המנטור" אפשר לשאול עם מי כדאי להתחיל.</p>
    ${list.map(o => `<article class="csm-office">
      <div class="csm-fb-head"><strong>${escapeHtml(o.name)}</strong><span class="csm-health ${o.health >= 60 ? 'good' : o.health >= 30 ? 'mid' : 'low'}" title="ציון בריאות ממוצע">${o.health}</span></div>
      <div class="csm-card-meta">${o.address ? escapeHtml(o.address) + ' · ' : ''}${o.agents.length} סוכנים${csmArea && csmArea !== CSM_AREA_NONE ? ` (${o.agents.filter(csmInArea).length} פועלים באזור)` : ''} · ${o.active7} פעילים בגבריאלה השבוע · ${o.listings} נכסים פעילים${o.risk ? ` · <strong class="csm-risk-txt">${o.risk} בסיכון</strong>` : ''}</div>
      ${o.managers.length ? `<div class="csm-office-mgr">מנהל/ת: ${o.managers.map(m => `${csmAgentCardBtn(m)}${m.phone ? ` <a class="btn btn-call btn-sm" href="tel:${escapeHtml(m.phone)}" aria-label="התקשרות ל${escapeHtml(m.display_name || 'מנהל/ת')}">${CSM_PHONE_SVG} <span dir="ltr">${escapeHtml(m.phone)}</span></a>` : ''}`).join(' · ')}${o.managerActive ? ' <span class="csm-tag seen">משתמש/ת בגבריאלה</span>' : ''}</div>` : ''}
      <details class="csm-more"><summary>הסוכנים במשרד</summary>
        <ul class="csm-office-agents">${o.agents.map(r => `<li>
          ${csmAgentCardBtn(r)}
          <span class="csm-card-meta">${escapeHtml((CSM_STAGES.find(s => s.key === r.stage) || {}).label || '')} · 💬 ${r.gabriela_7d || 0} · 🏠 ${r.active_listings || 0}</span>
          ${r.phone ? `<a class="btn btn-call btn-sm" href="tel:${escapeHtml(r.phone)}" aria-label="התקשרות ל${escapeHtml(r.display_name || 'סוכן/ת')}">${CSM_PHONE_SVG} <span dir="ltr">${escapeHtml(r.phone)}</span></a>` : ''}
        </li>`).join('')}</ul>
      </details>
    </article>`).join('') || '<div class="empty-state">לא נמצא משרד.</div>'}`;
}

/* ---------- המנטור ----------
   מנטור ההטמעה דרך csm-workspace (‏action = ask_mentor). תשובה בלבד; השאלה והתשובה
   נשמרות עד רענון הדף, כמו בכרטיסים של שלושת המנטורים. */
const CSM_MENTOR_Q = [
  'עם איזה 3 משרדים כדאי לי להתחיל השבוע, ולמה?',
  'מי בסיכון עכשיו, ומה לכתוב לכל אחד/ת?',
  'איך לגשת למנהל/ת משרד שעוד לא התחיל/ה להשתמש?',
  'סוכן אומר "אין לי זמן ללמוד מערכת". מה עונים?',
  'איך בונים פיילוט של 30 יום במשרד?',
];
const csmMentor = { q:'', a:'', err:'', busy:false, remaining:null };

function csmMentorHtml(){
  const st = csmMentor;
  return `<div class="csm-mentor">
    <div class="csm-mentor-sugg">${CSM_MENTOR_Q.map(q => `<button type="button" class="csm-chip" data-csm-mq="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join('')}</div>
    <form class="csm-mentor-form" id="csmMentorForm">
      <label for="csmMentorQ" class="sr-only">השאלה למנטור</label>
      <textarea id="csmMentorQ" rows="4" maxlength="300" placeholder="מה תרצי לשאול?">${escapeHtml(st.busy ? st.q : '')}</textarea>
      <button type="submit" class="btn btn-gold"${st.busy ? ' disabled' : ''}>${st.busy ? 'המנטור חושב…' : 'שאלה'}</button>
    </form>
    ${st.q && !st.busy ? `<div class="csm-mentor-q">${escapeHtml(st.q)}</div>` : ''}
    ${st.err ? `<div class="empty-state">${escapeHtml(st.err)}</div>` : ''}
    ${st.a ? `<div class="csm-mentor-a">${escapeHtml(st.a)}</div>` : ''}
    ${st.remaining != null ? `<p class="csm-hint">נשארו ${st.remaining} שאלות ב-24 השעות האחרונות.</p>` : ''}
  </div>`;
}

async function csmAskMentor(question){
  const q = String(question || '').trim();
  if (!q || csmMentor.busy) return;
  if (q.length < 3){ showToast('צריך לכתוב שאלה של כמה מילים לפחות.'); return; }
  Object.assign(csmMentor, { q, a:'', err:'', busy:true });
  if (csmTab === 'mentor') csmRender();
  try {
    const data = await csmApi({ action:'ask_mentor', question:q });
    if (data.error){
      if (data.remaining != null) csmMentor.remaining = data.remaining;
      throw { code: data.error, message: data.error };
    }
    csmMentor.a = data.answer || '';
    csmMentor.remaining = data.remaining;
  } catch (err){
    csmMentor.err = heErr(err);
  }
  csmMentor.busy = false;
  if (csmTab === 'mentor') csmRender();
}

/* ---------- קריאה ל-csm-workspace ----------
   הטוקן נשלף בכל קריאה: supabase-js מרענן אותו ברקע. */
async function csmApi(body){
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return { error:'session_not_found' };
  try {
    const res = await fetch(SUPABASE_URL + '/functions/v1/csm-workspace', {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + session.access_token },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) data.error = String(res.status);
    return data;
  } catch (e){
    return { error: (e && e.message) || 'network' };
  }
}

/* ---------- הקלטות שיחה ----------
   ההקלטה עולה לדלי csm-calls, נוצרת שורה pending, ו-csm-workspace מתמללת
   ומנתחת ברקע. הדף קורא את השורה כל 4 שניות עד done/failed. */
const CSM_MOOD = { positive:'חיובי/ת ומעורב/ת', neutral:'ניטרלי/ת', hesitant:'מהסס/ת', negative:'מתנגד/ת או מתוסכל/ת' };
const CSM_CALL_STATUS = { pending:'ממתינה', processing:'מתמללת ומסכמת…', done:'מוכנה', failed:'נכשלה' };
let csmCalls = [];
let csmCallAgentFilter = '';   // הקלטות של סוכן/ת אחד/ת (מכפתור בכרטיס)
let csmCallCounts = {};        // agent_id -> כמה הקלטות משויכות אליו/ה
let csmCallProspectFilter = '';  // השיחות של ליד אחד (מכפתור בכרטיס הליד)
let csmProspCallCounts = {};     // prospect_id -> כמה שיחות
let csmCallOpen = null;
let csmCallTab = 'summary';   // לשונית בשיחה הפתוחה: summary / mentor / transcript
let csmCallPoll = null;

/* פותחים שיחה תמיד דרך כאן: שיחה שיש עליה ניתוח נפתחת על "המנטור" (שם התשובות), אחרת על "סיכום" */
function csmOpenCall(id){
  csmCallOpen = id || null;
  const c = id ? csmCalls.find(x => x.id === id) : null;
  csmCallTab = c && c.review ? 'mentor' : 'summary';   // שיחה בלי הקלטה נפתחת על "הערות" (csmCallDetailHtml)
  if (id && !csmCallNotes[id]) csmLoadCallNotes(id);
}

/* ---------- יומן השיחות: כיוון, מה קרה בשיחה, סינון ----------
   direction / call_status נכתבות ב-twilio-voice. שורה מלפני המיגרציה (או מסד שעוד לא קיבל אותה)
   נופלת לכותרת ולדגל התא הקולי, כמו שהיה. */
let csmCallFilter = 'all';     // all / inbound / outbound / answered / missed / recordings
let csmCallNotes = {};         // call_id -> הערות (נטענות בפתיחת השיחה)
const CSM_CALL_FILTERS = [['all', 'הכל'], ['inbound', 'נכנסות'], ['outbound', 'יוצאות'], ['answered', 'נענו'], ['missed', 'לא נענו'], ['callback', 'ממתינות לחזרה'], ['recordings', 'הקלטות שהועלו']];
let csmCallSearch = '', csmCallSearchT = null;        // חיפוש חופשי בשורות שנטענו: כותרת, שם, טלפון, סיכום
let csmCallFrom = '', csmCallTo = '';   // טווח תאריכים (YYYY-MM-DD) - מסונן במסד, לא רק ב-300 האחרונות
let csmStaffNames = null;      // staff_id -> שם, לעמודת "בצוות" בפיקוח (csm_staff_list - מנהל/ת הפלטפורמה בלבד)
// abandoned: השורה נפתחת עם הגעת השיחה, ומי שנשאר/ה כך ניתק/ה לפני שהחיוג אלייך התחיל (twilio-voice, csmIncoming)
const CSM_CALL_OUTCOME = { answered:['נענתה', 'seen'], no_answer:['לא נענתה', 'miss'], busy:['תפוס', 'miss'], failed:['השיחה נכשלה', 'miss'],
  voicemail:['תא קולי', 'rec'], abandoned:['ניתק/ה לפני החיבור', 'miss'], ringing:['מצלצלת', ''] };

function csmCallDirection(c){
  if (!c || c.source !== 'phone') return '';
  return c.direction || (csmCallIsOutbound(c) ? 'outbound' : 'inbound');
}
function csmCallOutcome(c){
  if (!c || c.source !== 'phone') return '';
  return c.call_status || (c.voicemail ? 'voicemail' : 'answered');
}
const csmCallMissed = c => ['no_answer', 'busy', 'failed', 'voicemail', 'abandoned'].includes(csmCallOutcome(c));
// ממתינה לחזרה: נכנסת שלא נענתה (גם עם תא קולי) ועוד לא סומן "חזרתי". ביוצאת אין למי לחזור
const csmCallMissedIn = c => csmCallDirection(c) === 'inbound' && csmCallMissed(c);
const csmCallAwaiting = c => csmCallMissedIn(c) && !c.returned_at;
function csmCallSearchHit(c, names, q, digits){
  if (!q) return true;
  const hay = [c.title, names[c.agent_id], (c.analysis || {}).summary].filter(Boolean).join(' ').toLowerCase();
  if (hay.includes(q)) return true;
  if (digits.length < 3) return false;
  // ביוצאת אין from_number: הטלפון של הסוכן/ת שבשיחה
  const agent = c.agent_id ? csmRows.find(r => r.agent_id === c.agent_id) : null;
  return [c.from_number, agent && agent.phone].some(ph => ph && csmLocalPhone(ph).replace(/\D/g, '').includes(digits));
}
function csmCallMatches(c, f){
  if (f === 'inbound' || f === 'outbound') return csmCallDirection(c) === f;
  if (f === 'answered') return csmCallOutcome(c) === 'answered';
  if (f === 'missed') return csmCallMissed(c);
  if (f === 'callback') return csmCallAwaiting(c);
  if (f === 'recordings') return c.source !== 'phone';
  return true;
}
function csmCallDirHtml(c){
  const d = csmCallDirection(c);
  if (d === 'outbound') return '<span class="csm-dir out"><span aria-hidden="true">↗</span> יוצאת</span>';
  if (d === 'inbound') return '<span class="csm-dir in"><span aria-hidden="true">↙</span> נכנסת</span>';
  return `<span class="csm-dir">${c.source === 'whatsapp' ? 'הקלטה מוואטסאפ' : 'הקלטה שהועלתה'}</span>`;
}
function csmCallOutcomeHtml(c){
  const o = CSM_CALL_OUTCOME[csmCallOutcome(c)];
  return o ? `<span class="csm-tag ${o[1]}">${o[0]}</span>` : '';
}
/* "חזרתי אליו/ה" על נכנסת שלא נענתה: כפתור כל עוד ממתינה, ותגית אחרי הסימון (לחיצה עליה מבטלת) */
function csmCallReturnHtml(c){
  if (!csmCallMissedIn(c)) return '';
  return c.returned_at
    ? ` <button type="button" class="csm-tag seen csm-ret" data-csm-call-returned="${escapeHtml(c.id)}" data-on="0" title="ביטול הסימון" aria-label="סומן שחזרת. לחיצה מבטלת את הסימון">✓ חזרת ${escapeHtml(csmFmtDate(c.returned_at))}</button>`
    : csmRetryChip(c) + ` <button type="button" class="btn btn-ghost csm-ret" data-csm-call-returned="${escapeHtml(c.id)}" data-on="1">חזרתי אליו/ה</button>`;
}

/* ---------- תזכורת לחזור (retry_at) ----------
   נקבעת במסד מעצמה לכל נכנסת שלא נענתה (csm_calls_retry, ‏_csm_next_retry), וההתראה יוצאת ב-csm_callback_run.
   חיוג יוצא שלא נענה לאותו/ה סוכן/ת או ליד הוא ניסיון נוסף, ואחרי 3 אין עוד תזכורת; חיוג שנענה מסמן "חזרת".
   כאן היא רק מזיזה או מבטלת, ותמיד דרך csm_call_retry_set: המועד ("יום העבודה הבא") והבדיקה שהוא בעתיד - במסד. */
const CSM_RETRY_MAX = 3;
function csmRetryWhen(iso){
  const ms = Date.parse(iso);
  const d = csmIlDate(ms), today = csmIlDate(Date.now()), tomorrow = csmIlDate(Date.now() + 86400000);
  return d === today ? 'היום ' + csmIlTime(ms) : d === tomorrow ? 'מחר ' + csmIlTime(ms) : csmFmtDateTime(iso);
}
// למי מחייגים חזרה: לפי המזהה (הטלפון לא עובר לדפדפן), ובמספר שלא במערכת - לפי המספר. null - אין למי
function csmCallDialTarget(c){
  return c.agent_id ? { agent_id: c.agent_id } : c.prospect_id ? { prospect_id: c.prospect_id }
    : c.from_number ? { phone: csmLocalPhone(c.from_number) } : null;
}
function csmRetryChip(c){
  const n = Number(c.retry_attempts) || 0;
  const tries = n ? ` · ניסיון ${Math.min(n + 1, CSM_RETRY_MAX)}/${CSM_RETRY_MAX}` : '';
  if (c.retry_at) return ` <span class="csm-tag${Date.parse(c.retry_at) <= Date.now() ? ' miss' : ''}" title="תזכורת לחזור">⏰ ${escapeHtml(csmRetryWhen(c.retry_at))}${tries}</span>`;
  if (n >= CSM_RETRY_MAX) return ` <span class="csm-tag" title="אחרי ${CSM_RETRY_MAX} ניסיונות אין עוד תזכורת">${CSM_RETRY_MAX} ניסיונות</span>`;
  return '';
}
/* בתוך השיחה הפתוחה: חיוג חוזר, והזזה או ביטול של התזכורת (csm_call_retry_set) */
function csmRetryHtml(c){
  if (!csmCallMissedIn(c) || c.returned_at) return '';
  const n = Number(c.retry_attempts) || 0;
  const due = c.retry_at ? Date.parse(c.retry_at) : null;
  const status = due ? 'תזכורת ' + csmRetryWhen(c.retry_at)
    : n >= CSM_RETRY_MAX ? `${CSM_RETRY_MAX} ניסיונות חזרה לא נענו, ואין עוד תזכורת` : 'אין תזכורת';
  const tried = n && n < CSM_RETRY_MAX ? ' · ' + (n === 1 ? 'ניסיון אחד לא נענה' : n + ' ניסיונות לא נענו') : '';
  const btn = (mode, label) => `<button type="button" class="btn btn-ghost" data-csm-retry-set="${escapeHtml(c.id)}" data-mode="${mode}">${label}</button>`;
  return `<div class="csm-retry">
    <strong>חזרה</strong>
    <span class="csm-hint">${escapeHtml(status + tried)}</span>
    <div class="csm-retry-btns">
      ${csmCallDialTarget(c) && csmCtx().isStaff ? `<button type="button" class="btn btn-gold" data-csm-retry-dial="${escapeHtml(c.id)}">${CSM_REC_SVG} חיוג חוזר</button>` : ''}
      ${btn('hour', 'בעוד שעה')}${btn('next_day', 'יום העבודה הבא')}
      <label class="csm-retry-at">מועד אחר <input type="datetime-local" id="csmRetryAt" value="${due ? escapeHtml(csmIlDate(due) + 'T' + csmIlTime(due)) : ''}"></label>
      <button type="button" class="btn btn-ghost" data-csm-retry-at="${escapeHtml(c.id)}">קביעה</button>
      ${due ? btn('off', 'ביטול התזכורת') : ''}
    </div></div>`;
}
/* המועד מחושב במסד (csm_call_retry_set): "יום העבודה הבא" לפי ימי העבודה ושעות השקט שלה, ולא בדפדפן */
const CSM_RETRY_ERR = { invalid_time:'צריך מועד עתידי', call_not_found:'השיחה כבר לא ביומן' };
async function csmSetRetry(c, mode, at){
  const { data, error } = await sb.rpc('csm_call_retry_set', { p_call: c.id, p_mode: mode, p_at: at || null });
  const err = csmRpcErr(error, data, CSM_RETRY_ERR);
  if (err){ showToast('התזכורת לא נשמרה: ' + err); return; }
  c.retry_at = data.retry_at || null;
  c.retry_off = mode === 'off';
  showToast(c.retry_at ? 'אזכיר לך ' + csmRetryWhen(c.retry_at) : 'התזכורת בוטלה');
  csmRenderCalls();
}
function csmCallDuration(c){
  const n = Number(c.duration_sec) || 0;
  return n ? Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') : '';
}
// הקישור לשיחה: באזור ההטמעה או בפיקוח ב-CRM, לפי המקום שבו פתוחים
function csmCallLink(id){
  return location.origin + (csmCtx().isStaff ? '/csm?tab=calls&call=' : '/crm?goto=accCsm&csmcall=') + encodeURIComponent(id);
}

async function csmLoadCallNotes(id){
  // מסד בלי הטבלה (האתר עולה לפני המיגרציה): שגיאה = אין הערות, והלשונית נשארת שמישה
  const { data } = await sb.from('csm_call_notes').select('id, body, author_name, created_at')
    .eq('call_id', id).order('created_at', { ascending:false }).limit(200);
  csmCallNotes[id] = data || [];
  if (csmTab === 'calls' && csmCallOpen === id) csmRenderCalls();
}

function csmCallNotesHtml(c){
  const list = csmNotesListHtml(csmCallNotes[c.id], 'data-csm-call-note-del', ` data-call="${escapeHtml(c.id)}"`);
  return `<div class="csm-call-notes">
    <div class="field"><label for="csmCallNote">הערה חדשה</label>
      <textarea id="csmCallNote" class="csm-text" rows="3" maxlength="2000" placeholder="מה סוכם, מה לבדוק, מתי לחזור"></textarea></div>
    <button type="button" class="btn btn-gold" data-csm-call-note-add="${escapeHtml(c.id)}">הוספת הערה</button>
    ${list}
  </div>`;
}

async function csmLoadCalls(){
  let q = sb.from('csm_calls')
    .select('*')   // כולל review/reviewed_at: כוכבית, כדי שמסד בלי העמודות עדיין לא ישבור את הלשונית
    .order('created_at', { ascending:false }).limit(300);
  if (csmCallFrom) q = q.gte('created_at', csmIlDayStart(csmCallFrom).toISOString());
  if (csmCallTo) q = q.lt('created_at', csmIlDayStart(csmCallTo, 1).toISOString());
  // מכפתור בכרטיס (סוכן/ת או ליד): השיחות שלו/ה נשלפות במסד, ולא מסוננות מתוך 300 האחרונות של כולם -
  // אחרת המונה על הכפתור (כל השיחות) והרשימה לא תאמו
  if (csmCallAgentFilter) q = q.eq('agent_id', csmCallAgentFilter);
  else if (csmCallProspectFilter) q = q.eq('prospect_id', csmCallProspectFilter);
  if (csmCtx().isAdmin && !csmStaffNames){
    csmStaffNames = {};
    sb.rpc('csm_staff_list').then(({ data: st }) => {
      (st || []).forEach(x => { csmStaffNames[x.id] = x.display_name || x.email || ''; });
      if (csmTab === 'calls' && document.getElementById('csmCallList')) csmRenderCalls();
    });
  }
  const { data, error } = await q;
  if (csmTab !== 'calls') return;
  const host = document.getElementById('csmBody');
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  csmCalls = data || [];
  // שיחה שנפתחה מקישור ואינה ב-300 האחרונות: מביאים אותה לבדה, אחרת הקישור נפתח על כלום
  if (csmCallOpen && !csmCalls.some(c => c.id === csmCallOpen)){
    const { data: one } = await sb.from('csm_calls').select('*').eq('id', csmCallOpen).maybeSingle();
    if (csmTab !== 'calls') return;
    if (one) csmCalls.push(one); else csmCallOpen = null;
  }
  if (csmCallOpen && !csmCallNotes[csmCallOpen]) csmOpenCall(csmCallOpen);
  csmRenderCalls();
  csmScheduleCallPoll();
}

/* המנטור עובר על השיחה אחרי שהסיכום מוכן: ממשיכים לבדוק עד שהניתוח מגיע (או חמש דקות).
   הבדיקה החוזרת מביאה רק את השורות שעוד בעבודה, לא את 300 השיחות עם התמלולים שלהן */
const csmCallBusy = c => c.status === 'pending' || c.status === 'processing' || csmReviewPending(c);
function csmScheduleCallPoll(){
  clearTimeout(csmCallPoll);
  if (csmCalls.some(csmCallBusy)) csmCallPoll = setTimeout(csmPollCalls, 4000);
}
async function csmPollCalls(){
  if (csmTab !== 'calls') return;
  const ids = csmCalls.filter(csmCallBusy).map(c => c.id);
  const { data, error } = await sb.from('csm_calls').select('*').in('id', ids);
  if (csmTab !== 'calls') return;
  if (!error){
    const fresh = new Map((data || []).map(c => [c.id, c]));
    // שורה שנמחקה בינתיים (מחיקה מהיומן) יוצאת מהרשימה
    csmCalls = csmCalls.flatMap(c => !ids.includes(c.id) ? [c] : fresh.has(c.id) ? [fresh.get(c.id)] : []);
    csmRenderCalls();
  }
  csmScheduleCallPoll();
}

/* כמה הקלטות משויכות לכל סוכן/ת (לכפתור בכרטיס). שורה לכל הקלטה, בלי תמלול */
async function csmLoadCallCounts(){
  const { data } = await sb.from('csm_calls').select('agent_id, prospect_id').or('agent_id.not.is.null,prospect_id.not.is.null').limit(5000);
  csmCallCounts = {}; csmProspCallCounts = {};
  (data || []).forEach(c => {
    if (c.agent_id) csmCallCounts[c.agent_id] = (csmCallCounts[c.agent_id] || 0) + 1;
    else if (c.prospect_id) csmProspCallCounts[c.prospect_id] = (csmProspCallCounts[c.prospect_id] || 0) + 1;
  });
}

/* הלשונית מצוירת בשני חלקים: חלון ההעלאה נבנה פעם אחת ונשאר (קובץ שנבחר, שדות, פתוח/סגור),
   והרשימה מתחלפת - בבדיקה החוזרת כל 4 שניות, בשיוך ובפתיחת שיחה. נגן שכבר נטען עובר
   לרשימה החדשה כמו שהוא (העברה סינכרונית ב-DOM אינה עוצרת השמעה), ולכן ההאזנה לא נקטעת. */
function csmRenderCalls(){
  const host = document.getElementById('csmBody');
  let list = document.getElementById('csmCallList');
  if (!list || !host.contains(list)){
    // העלאה - לאשת צוות בלבד: ההקלטה, הסיכום וההתראה רשומים על csm_staff.id
    host.innerHTML = `<div id="csmCallUpload" class="csm-call-top">${csmCtx().isStaff ? csmCallDialHtml() + csmCallUploadHtml() : ''}</div>${csmCallToolsHtml()}<div id="csmCallList"></div>`;
    if (csmDialWanted){ csmDialWanted = false; csmSetDialPanel(true); }
    list = document.getElementById('csmCallList');
  }
  // בחירה פתוחה ברשימה (שיוך לסוכן/ת): לא מציירים מתחתיה; הבדיקה הבאה תצייר
  const act = document.activeElement;
  if (act && (act.tagName === 'SELECT' || act.type === 'datetime-local' || (act.tagName === 'TEXTAREA' && act.value)) && list.contains(act)) return;
  const tr = list.querySelector('.csm-call.is-open .csm-transcript');
  const trScroll = tr ? tr.scrollTop : 0;
  const players = [...list.querySelectorAll('audio[data-csm-audio-path]')];
  list.innerHTML = csmCallListHtml();
  const tr2 = list.querySelector('.csm-call.is-open .csm-transcript');
  if (tr2) tr2.scrollTop = trScroll;
  players.forEach(au => {
    const slot = list.querySelector(`[data-csm-audio="${CSS.escape(au.dataset.csmAudioPath)}"]`);
    if (slot) slot.replaceWith(au);
  });
}

/* החיפוש והתאריכים נבנים פעם אחת, מחוץ לרשימה: ציור מחדש של הרשימה לא מאבד פוקוס באמצע הקלדה */
function csmCallToolsHtml(){
  return `<div class="csm-call-tools">
    <input type="search" class="csm-search" id="csmCallSearch" value="${escapeHtml(csmCallSearch)}" placeholder="שם, טלפון או מילה מהסיכום" aria-label="חיפוש ביומן השיחות">
    <label>מתאריך <input type="date" id="csmCallFrom" value="${escapeHtml(csmCallFrom)}"></label>
    <label>עד תאריך <input type="date" id="csmCallTo" value="${escapeHtml(csmCallTo)}"></label>
  </div>`;
}

/* שיחה חדשה מתוך היומן: אותו חיוג חופשי של הלידים. לאשת צוות בלבד - בפיקוח אין קו */
let csmDialWanted = false;
function csmSetDialPanel(open){
  const panel = document.getElementById('csmDialPanel');
  if (!panel) return;
  panel.hidden = !open;
  document.querySelectorAll('[data-csm-call-new]').forEach(b => b.setAttribute('aria-expanded', String(open)));
  if (open){ const ph = document.getElementById('csmDialPhone'); if (ph) ph.focus(); }
}
function csmCallDialHtml(){
  // נפתח ונסגר מהכפתור "שיחה חדשה" בכותרת המסך ([data-csm-call-new]). לאשת צוות בלבד, ולכן רק ב-csm.html
  return `<div class="csm-form" id="csmDialPanel" hidden>${csmFreeDialHtml()}</div>`;
}

function csmCallUploadHtml(){
  return `<details class="csm-upload"><summary class="btn btn-ghost">⬆ העלאת הקלטה</summary>
    <form class="csm-form" id="csmCallForm">
      <div class="field"><label for="csmCallFile">הקלטת שיחה (m4a, mp3, aac, ogg, wav - עד 25MB)</label>
        <input type="file" id="csmCallFile" aria-label="קובץ הקלטה" accept="audio/*,.m4a,.mp3,.aac,.ogg,.opus,.wav,.3gp,.webm" required></div>
      <div class="csm-fb-row">
        <div class="field"><label for="csmCallTitle">כותרת</label><input type="text" id="csmCallTitle" maxlength="200" placeholder="למשל: שיחת היכרות עם מנהל המשרד"></div>
        <div class="field"><label for="csmCallAgent">עם מי (לא חובה)</label><select id="csmCallAgent"><option value="">לא משויכת</option>${csmAgentOptions()}</select></div>
      </div>
      <button type="submit" class="btn btn-gold">העלאה לתמלול וסיכום</button>
      <p class="csm-hint">אפשר גם לשלוח את ההקלטה לגבריאלה בוואטסאפ. ההקלטה עוברת ל-OpenAI לתמלול ולמודל לסיכום, ונשמרת באזור ההטמעה בלבד.</p>
    </form></details>`;
}

function csmCallListHtml(){
  const names = Object.fromEntries(csmRows.map(r => [r.agent_id, r.display_name]));
  const mine = csmCallAgentFilter ? csmCalls.filter(c => c.agent_id === csmCallAgentFilter)
    : csmCallProspectFilter ? csmCalls.filter(c => c.prospect_id === csmCallProspectFilter) : csmCalls;
  const prosp = csmCallProspectFilter ? (csmProspects || []).find(x => x.id === csmCallProspectFilter) : null;
  const prospName = prosp ? prosp.name || csmLocalPhone(prosp.phone_e164) : 'הליד';
  const q = csmCallSearch.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  const shown = mine.filter(c => csmCallMatches(c, csmCallFilter) && csmCallSearchHit(c, names, q, digits));
  // "ממתינות לחזרה": לפי מועד התזכורת, הקרובה (או שעברה) ראשונה; בלי תזכורת - בסוף
  const dueAt = x => x.retry_at ? Date.parse(x.retry_at) : Infinity;
  if (csmCallFilter === 'callback') shown.sort((a, b) => dueAt(a) - dueAt(b));
  const staffCol = csmCtx().isAdmin;   // בפיקוח: מי מהצוות ביצעה או קיבלה את השיחה
  const cols = staffCol ? 7 : 6;
  const filterBar = csmCallAgentFilter || csmCallProspectFilter
    ? `<p class="csm-hint">מוצגות השיחות של <strong>${escapeHtml(csmCallAgentFilter ? names[csmCallAgentFilter] || 'הסוכן/ת' : prospName)}</strong>. <button type="button" class="btn btn-ghost" data-csm-calls-all>הצגת הכל</button></p>` : '';
  const chips = `<div class="csm-stage-chips csm-call-filters" role="group" aria-label="סינון השיחות">${CSM_CALL_FILTERS.map(([k, lbl]) =>
    `<button type="button" data-csm-call-filter="${k}" aria-pressed="${csmCallFilter === k}">${lbl}<span>${mine.filter(c => csmCallMatches(c, k)).length}</span></button>`).join('')}</div>`;
  const rows = shown.map(c => {
    const open = csmCallOpen === c.id;
    const pr = c.prospect_id ? (csmProspects || []).find(x => x.id === c.prospect_id) : null;
    const who = c.agent_id ? names[c.agent_id] || 'סוכן/ת' : c.prospect_id ? 'ליד' + (pr && pr.name ? ': ' + pr.name : '') : 'לא משויכת';
    // רק מה שחריג: "מוכנה" היא ברירת המחדל ולא מוצגת, כדי שהעין תיפול על "נכשלה" ו"מתמללת"
    const proc = c.status === 'logged' || c.status === 'done' ? '' : `<span class="csm-tag ${c.status === 'failed' ? 'rec' : ''}">${escapeHtml(CSM_CALL_STATUS[c.status] || c.status)}</span>`;
    return `<tr class="csm-call-row${open ? ' is-open' : ''}" data-csm-call="${escapeHtml(c.id)}">
        <td data-th="כיוון">${csmCallDirHtml(c)}</td>
        <td data-th="מתי">${escapeHtml(csmFmtDateTime(c.created_at))}</td>
        <td data-th="שיחה"><button type="button" class="csm-call-title" aria-expanded="${open}"><strong>${escapeHtml(c.title || 'שיחה')}</strong></button>
          <div class="csm-card-meta">${escapeHtml(who)}${c.from_number ? ' · <span dir="ltr">' + escapeHtml(csmLocalPhone(c.from_number)) + '</span>' : ''}</div></td>
        <td data-th="משך">${escapeHtml(csmCallDuration(c))}</td>
        ${staffCol ? `<td data-th="בצוות">${escapeHtml((csmStaffNames || {})[c.staff_id] || '')}</td>` : ''}
        <td data-th="סטטוס">${csmCallOutcomeHtml(c)}${csmCallReturnHtml(c)}</td>
        <td data-th="סיכום">${proc}</td>
      </tr>${open ? `<tr class="csm-call is-open"><td colspan="${cols}">
        ${c.status === 'failed' ? `<p class="csm-hint">${escapeHtml(c.error || '')}${csmCtx().isStaff ? ` <button type="button" class="btn btn-ghost" data-csm-call-retry="${escapeHtml(c.id)}">לנסות שוב</button>` : ''}</p>` : ''}
        ${csmCallDetailHtml(c)}</td></tr>` : ''}`;
  }).join('');
  const narrowed = csmCallSearch.trim() || csmCallFrom || csmCallTo;
  const empty = csmCallAgentFilter ? 'אין שיחות של הסוכן/ת הזה/זו בסינון הזה.'
    : csmCallProspectFilter ? 'אין עדיין שיחות עם הליד הזה. שיחה מוקלטת ("התקשרות" ← "מוקלט") תופיע כאן עם ההקלטה, התמלול והניתוח.' : csmCalls.length || narrowed ? 'אין שיחות בסינון הזה.' : 'עוד אין שיחות.';
  return `    ${filterBar}${chips}
    ${csmCalls.length === 300 ? `<p class="csm-hint">מוצגות 300 השיחות האחרונות${csmCallAgentFilter || csmCallProspectFilter ? '' : ' בטווח'}. לשיחות ישנות יותר אפשר לצמצם את התאריכים.</p>` : ''}
    ${rows ? `<div class="csm-call-wrap"><table class="csm-call-table">
      <thead><tr><th scope="col">כיוון</th><th scope="col">מתי</th><th scope="col">שיחה</th><th scope="col">משך</th>${staffCol ? '<th scope="col">בצוות</th>' : ''}<th scope="col">סטטוס</th><th scope="col">סיכום</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<div class="empty-state">' + empty + '</div>'}`;
}

/* נגן: הקישור החתום נוצר רק בלחיצה (שעה), לא לכל שורה */
function csmAudioHtml(c){
  return c.audio_path
    ? `<div class="csm-audio"><button type="button" class="btn btn-ghost" data-csm-audio="${escapeHtml(c.audio_path)}">▶ האזנה להקלטה</button></div>`
    : '<p class="csm-hint">ההקלטה עצמה לא נשמרה, יש רק תמלול וסיכום.</p>';
}

function csmCallTabBody(c, tab){
  const a = c.analysis || {};
  const sec = (t, items) => items && items.length ? `<h5>${escapeHtml(t)}</h5><ul>${items.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : '';
  if (tab === 'notes') return csmCallNotesHtml(c);
  if (tab === 'mentor') return csmReviewHtml(c) || '<p class="csm-hint">המנטור עובר על שיחות אחרי שהתמלול מוכן.</p>';
  if (tab === 'transcript') return c.transcript ? `<div class="csm-transcript">${escapeHtml(c.transcript)}</div>` : '<p class="csm-hint">אין תמלול.</p>';
  // ההתנגדויות מופיעות פעם אחת: אצל המנטור, כשהוא עבר על השיחה (ושם יש לכל אחת תשובה)
  const rv = c.review;
  const sumObjections = rv && (rv.objections || []).length ? null : a.objections;
  return `
    ${a.summary ? `<p class="csm-fb-desc">${escapeHtml(a.summary)}</p>` : '<p class="csm-hint">עוד אין סיכום.</p>'}
    ${a.mood ? `<p class="csm-hint">הטון: ${escapeHtml(CSM_MOOD[a.mood] || a.mood)}</p>` : ''}
    ${sec('נקודות כאב', a.pains)}${sec('התנגדויות', sumObjections)}${sec('התחייבויות', a.commitments)}
    ${sec('המלצות', a.recommendations)}
    ${sec('הצעדים הבאים', (a.next_steps || []).map(x => x.action + (x.when ? ' (' + x.when + ')' : '')))}
    ${a.message_draft ? `<h5>הודעה מוצעת לסוכן/ת</h5><div class="csm-cmd"><code>${escapeHtml(a.message_draft)}</code></div>` : ''}
    ${(a.feedback_items || []).length ? `<h5>לפיתוח</h5><ul>${a.feedback_items.map((f, i) => `<li>${escapeHtml(f.title)} <button type="button" class="btn btn-ghost" data-csm-call-fb="${escapeHtml(c.id)}" data-i="${i}">להוסיף למשוב</button></li>`).join('')}</ul>` : ''}`;
}

function csmCallDetailHtml(c){
  const a = c.analysis || {};
  const stageLabel = k => (CSM_STAGES.find(s => s.key === k) || {}).label || '';
  // שלב שאינו ברשימה לא מוצג (ולא "עדכון השלב ל\"\""); התאריך בעברית ולא ב-ISO
  const stage = stageLabel(a.suggested_stage);
  const fuDate = a.followup_date && /^\d{4}-\d{2}-\d{2}$/.test(a.followup_date)
    ? new Date(a.followup_date + 'T12:00:00').toLocaleDateString('he-IL', { weekday:'short', day:'numeric', month:'numeric' }) : '';
  const agent = c.agent_id ? csmRows.find(r => r.agent_id === c.agent_id) : null;
  const rv = c.review;
  // שיחה שלא נענתה (logged): אין הקלטה, תמלול או סיכום - רק הפרטים וההערות
  const logged = c.status === 'logged';
  const tab = logged ? 'notes' : ['summary', 'mentor', 'transcript', 'notes'].includes(csmCallTab) ? csmCallTab : 'summary';
  const rvCount = rv ? (rv.objections || []).length : 0;
  const noteCount = (csmCallNotes[c.id] || []).length;
  const tabs = (logged ? [] : [['summary', 'סיכום', 0], ['mentor', 'המנטור', rvCount], ['transcript', 'תמלול', 0]]).concat([['notes', 'הערות', noteCount]]);
  const dur = csmCallDuration(c);
  const facts = `<div class="csm-call-facts">${csmCallDirHtml(c)} ${csmCallOutcomeHtml(c)}
    <span>${escapeHtml(new Date(c.created_at).toLocaleString('he-IL', { timeZone: CSM_TZ, weekday:'long', day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit' }))}</span>
    ${c.from_number ? `<span dir="ltr">${escapeHtml(csmLocalPhone(c.from_number))}</span>` : ''}
    ${dur ? `<span>משך: ${escapeHtml(dur)} דקות</span>` : ''}
    <button type="button" class="btn btn-ghost" data-csm-copy="${escapeHtml(csmCallLink(c.id))}">העתקת קישור לשיחה</button></div>`;
  const tabBar = `<div class="csm-call-tabs" role="tablist" aria-label="חלקי השיחה">${tabs.map(([k, lbl, n]) =>
    `<button type="button" role="tab" data-csm-call-tab="${k}" aria-selected="${tab === k}">${lbl}${n ? ` <span class="csm-count">${n}</span>` : ''}</button>`).join('')}</div>`;
  const body = csmCallTabBody(c, tab);
  return `<div class="csm-call-detail">
    ${facts}
    ${csmRetryHtml(c)}
    ${logged ? `<p class="csm-hint">${csmCallOutcome(c) === 'abandoned' ? 'המתקשר/ת ניתק/ה לפני שהשיחה הגיעה אלייך' : csmCallOutcome(c) === 'answered' || csmCallOutcome(c) === 'ringing' ? 'ההקלטה עוד לא הגיעה' : 'השיחה לא נענתה'}, ולכן אין הקלטה, תמלול או סיכום.</p>` : csmAudioHtml(c)}
    ${tabBar}
    <div class="csm-tab-body" role="tabpanel">${body}</div>
    <div class="csm-call-actions csm-sticky">
      ${stage || fuDate ? `<button type="button" class="btn btn-gold" data-csm-call-apply="${escapeHtml(c.id)}"${c.agent_id ? '' : ' disabled title="קודם לשייך לסוכן/ת"'}>
        עדכון ${stage ? 'השלב ל"' + escapeHtml(stage) + '"' : ''}${stage && fuDate ? ' ו' : ''}${fuDate ? 'מועד הקשר ל' + escapeHtml(fuDate) : ''}</button>` : ''}
      ${a.message_draft ? `<button type="button" class="btn btn-ghost" data-csm-copy="${escapeHtml(a.message_draft)}">העתקת הודעה לסוכן/ת</button>` : ''}
      ${a.message_draft && agent && agent.phone ? `<a class="btn btn-ghost" href="https://wa.me/${escapeHtml(csmWaDigits(agent.phone))}?text=${encodeURIComponent(a.message_draft)}" target="_blank" rel="noopener noreferrer" aria-label="שליחה לסוכן/ת בוואטסאפ (נפתח בלשונית חדשה)">שליחה בוואטסאפ</a>` : ''}
      <select data-csm-call-agent="${escapeHtml(c.id)}" aria-label="שיוך לסוכן/ת"><option value="">לא משויכת</option>${csmAgentOptions().replace(`value="${escapeHtml(c.agent_id || '')}"`, `value="${escapeHtml(c.agent_id || '')}" selected`)}</select>
      <button type="button" class="btn btn-ghost" data-csm-call-del="${escapeHtml(c.id)}">מחיקה מהיומן</button>
    </div>
  </div>`;
}

/* ---------- המנטור עובר על השיחה ----------
   ניתוח נפרד אחרי הסיכום (_shared/csm-review.ts): התנגדויות עם תשובה מוצעת, שאלות, חלופות
   שעלו, הערות על התסריט ופערי ידע. התוויות משקפות את הרשימות הסגורות ב-
   _shared/csm-review-format.ts - מפתח חדש שם נכנס גם לכאן. docs/csm-adoption.md. */
const CSM_PROBLEM_HE = {
  time:'אין זמן / עומס', learning:'קושי טכנולוגי או לימוד', existing_tool:'כבר יש כלי, CRM או אקסל', trust_ai:'אמון בדיוק של ה-AI',
  privacy:'פרטיות ובעלות על הנתונים', price:'מחיר ותשואה', relevance:'לא רלוונטי לסוג העבודה', team_buyin:'אימוץ בצוות או במשרד',
  missing_feature:'חסרה יכולת', bug:'תקלה או חוויית שימוש', other:'אחר',
};
const CSM_SOLUTION_HE = {
  demo_capability:'הדגמת יכולת', workflow_shortcut:'קיצור בעבודה שלו/ה', reassurance_control:'הרגעה: שליטה ותיקון', social_proof:'דוגמה מסוכן/ת אחר/ת',
  pricing_page:'הפניה למחירים', escalate:'העברה לתומר', followup_task:'משימת המשך', none:'לא נענתה',
};
const CSM_TOPIC_HE = {
  setup:'הקמה והתחלה', gabriela:'גבריאלה', crm:'ה-CRM', matching:'התאמות', marketing:'שיווק ופרסום', pricing:'מחירים ומסלולים',
  data_privacy:'נתונים ופרטיות', integrations:'חיבורים ויומן', support:'תמיכה', other:'אחר',
};
const CSM_SCRIPT_HE = { opening:'פתיחה', discovery:'שאלות גילוי', demo:'הדגמה', objections:'התנגדויות', close:'סגירה והצעד הבא', followup:'המשך' };
const CSM_HANDLED_HE = { well:'נענתה היטב', partial:'נענתה חלקית', not_handled:'לא נענתה' };
const CSM_HANDLED_CLS = { well:'seen', partial:'', not_handled:'rec' };

/* הניתוח רץ אחרי הסיכום: שיחה מוכנה, מתומללת, בלי ניתוח ובלי כשל, עד חמש דקות מהסיום */
// הרצת המנטור עוברת ב-csm-workspace, שמקבלת אשת צוות בלבד (csm_staff). בפיקוח ב-CRM - בלי הכפתור
const csmReviewBtn = (c, label) => csmCtx().isStaff ? `<button type="button" class="btn btn-ghost" data-csm-review="${escapeHtml(c.id)}">${label}</button>` : '';
const csmReviewPending = c => c.status === 'done' && c.transcript && !c.review && !c.review_error && c.processed_at
  && Date.now() - Date.parse(c.processed_at) < 5 * 60 * 1000;
const csmRvList = (arr, f) => arr && arr.length ? `<ul class="csm-rv-list">${arr.map(f).join('')}</ul>` : '';
const csmRvReply = (label, t) => t ? `<div class="csm-rv-reply"><em>${label}</em> ${escapeHtml(t)}</div>` : '';

function csmReviewHtml(c){
  const rv = c.review;
  if (!rv){
    if (c.status !== 'done' || !c.transcript) return '';
    const pending = csmReviewPending(c);
    return `<div class="csm-review"><h5>המנטור</h5><p class="csm-hint">${c.review_error ? escapeHtml(c.review_error) : pending ? 'המנטור עובר על השיחה…' : 'המנטור עוד לא עבר על השיחה.'}
      ${csmReviewBtn(c, pending ? 'להריץ עכשיו' : c.review_error ? 'לנסות שוב' : 'שיעבור על השיחה')}</p></div>`;
  }
  // ערך חסר - בלי תגית; ערך שאינו ברשימה הסגורה - "אחר", ולא המפתח הגולמי באנגלית
  const tag = (k, map, cls) => k ? `<span class="csm-tag ${map[k] ? cls || '' : ''}">${escapeHtml(map[k] || 'אחר')}</span>` : '';
  const list = csmRvList, reply = csmRvReply;
  return `<div class="csm-review">
    <h5>המנטור עבר על השיחה</h5>
    ${rv.verdict ? `<p class="csm-fb-desc">${escapeHtml(rv.verdict)}</p>` : ''}
    ${(rv.objections || []).length ? `<h5>התנגדויות ומה כדאי לענות</h5>` + list(rv.objections, o => `<li>
      ${o.quote ? `<strong>"${escapeHtml(o.quote)}"</strong>` : ''} ${tag(o.problem_type, CSM_PROBLEM_HE)} ${tag(o.handled, CSM_HANDLED_HE, CSM_HANDLED_CLS[o.handled])}
      ${o.how_handled ? `<div class="csm-hint">נאמר: ${escapeHtml(o.how_handled)}</div>` : ''}
      ${reply('כדאי לומר:', o.suggested_reply)}
      ${o.system_feature ? `<div class="csm-hint">נשען על: ${escapeHtml(o.system_feature)}</div>` : ''}
      ${o.competitor ? `<div class="csm-hint">חלופה שהוזכרה: ${escapeHtml(o.competitor)}</div>` : ''}</li>`) : ''}
    ${(rv.questions || []).length ? `<h5>שאלות שעלו</h5>` + list(rv.questions, q => `<li>
      <strong>${escapeHtml(q.question)}</strong> ${tag(q.topic, CSM_TOPIC_HE)} ${tag(q.answered, CSM_HANDLED_HE, CSM_HANDLED_CLS[q.answered])}
      ${q.answer_given ? `<div class="csm-hint">נאמר: ${escapeHtml(q.answer_given)}</div>` : ''}
      ${reply('תשובה מומלצת:', q.suggested_answer)}</li>`) : ''}
    ${(rv.competitors || []).length ? `<h5>חלופות שהוזכרו</h5>` + list(rv.competitors, x => `<li><strong>${escapeHtml(x.name)}</strong>
      ${x.claimed_strength ? `<div class="csm-hint">לדבריו/ה היא נותנת: ${escapeHtml(x.claimed_strength)}</div>` : ''}${reply('איך עונים:', x.reply_hint)}</li>`) : ''}
    ${(rv.script_notes || []).length ? `<h5>הערות על התסריט</h5>` + list(rv.script_notes, n => `<li>${tag(n.stage, CSM_SCRIPT_HE)} ${escapeHtml(n.note)}
      ${reply('הצעה:', n.suggestion)}</li>`) : ''}
    ${(rv.knowledge_gaps || []).length ? `<h5>מה המנטור לא ידע</h5>` + list(rv.knowledge_gaps, g => `<li>${escapeHtml(g)}</li>`) : ''}
    <p class="csm-hint">${csmReviewBtn(c, 'ניתוח חוזר')}</p>
  </div>`;
}

/* ---------- תובנות: מה חוזר בשיחות, והניתוח הכולל ----------
   הספירות מ-csm_insights_overview, והניתוח הכולל (תשובות להתנגדויות ושיפורים בתסריט) מ-
   csm_insight_reports, שנכתב ברקע ע"י csm-workspace (action = insights_report). */
const CSM_MIN_REVIEWED = 3;   // כמו MIN_REVIEWED_CALLS ב-_shared/csm-insights-format.ts
let csmInsightDays = 90;
let csmInsightPoll = null;

async function csmLoadInsights(){
  const [ov, rep] = await Promise.all([
    sb.rpc('csm_insights_overview', { p_days: csmInsightDays }),
    sb.from('csm_insight_reports').select('id,status,error,calls_count,report,created_at,days').order('created_at', { ascending:false }).limit(1).maybeSingle(),
  ]);
  if (csmTab !== 'insights') return;
  const host = document.getElementById('csmBody');
  if (ov.error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(ov.error)) + '</div>'; return; }
  host.innerHTML = csmInsightsHtml(ov.data || {}, rep && rep.data);
  clearTimeout(csmInsightPoll);
  if (rep && rep.data && rep.data.status === 'processing'){
    csmInsightPoll = setTimeout(() => { if (csmTab === 'insights') csmLoadInsights(); }, 4000);
  }
}

function csmInsightsHtml(ov, rep){
  const n = x => Number(x) || 0;
  const reviewed = n(ov.calls_reviewed), total = n(ov.calls_total);
  const bars = (rows, labelOf, extra) => {
    const max = Math.max(1, ...rows.map(r => n(r.n)));
    return rows.length ? `<ul class="csm-bars">${rows.map(r => `<li><span class="csm-bar-lbl">${escapeHtml(labelOf(r))}</span>
      <span class="csm-bar"><i style="width:${Math.round(n(r.n) / max * 100)}%"></i></span><b>${n(r.n)}</b>${extra ? `<span class="csm-hint">${extra(r)}</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="csm-hint">עוד אין נתונים.</p>';
  };
  const running = rep && rep.status === 'processing';
  const canRun = reviewed >= CSM_MIN_REVIEWED && !running;
  const days = [30, 90, 180].map(d => `<option value="${d}"${d === csmInsightDays ? ' selected' : ''}>${d} ימים</option>`).join('');
  return `<div class="csm-insights">
    <div class="csm-fb-row">
      <p class="csm-fb-desc"><strong>${reviewed}</strong> שיחות נותחו על ידי המנטור, מתוך ${total} שהסתיימו.</p>
      <select data-csm-insights-days aria-label="טווח">${days}</select>
      <button type="button" class="btn btn-gold" data-csm-insights-run${canRun ? '' : ' disabled'}>${running ? 'מנתח…' : 'ניתוח כולל ושיפור תסריט'}</button>
    </div>
    ${reviewed < CSM_MIN_REVIEWED ? '<p class="csm-hint">לניתוח כולל צריך לפחות שלוש שיחות שנותחו. שיחות חדשות מנותחות לבד, ושיחות קודמות אפשר להריץ ב"שיחות" ← "שיעבור על השיחה".</p>' : ''}
    <h4 class="csm-sub">התנגדויות לפי סוג</h4>
    ${bars(ov.objections || [], r => CSM_PROBLEM_HE[r.problem_type] || r.problem_type || 'אחר', r => `נענו היטב ${n(r.handled)}, לא נענו ${n(r.missed)}`)}
    <h4 class="csm-sub">איך ענו</h4>
    ${bars(ov.solutions || [], r => CSM_SOLUTION_HE[r.solution_type] || r.solution_type, r => `מהן היטב: ${n(r.handled)}`)}
    <h4 class="csm-sub">שאלות לפי נושא</h4>
    ${bars(ov.questions || [], r => CSM_TOPIC_HE[r.topic] || r.topic || 'אחר', r => `בלי תשובה מלאה: ${n(r.unanswered)}`)}
    ${(ov.open_questions || []).length ? `<ul class="csm-rv-list">${ov.open_questions.map(q => `<li><strong>${escapeHtml(q.text)}</strong>
      ${q.reply ? `<div class="csm-rv-reply"><em>תשובה מומלצת:</em> ${escapeHtml(q.reply)}</div>` : ''}</li>`).join('')}</ul>` : ''}
    <h4 class="csm-sub">חלופות שעלו</h4>
    ${(ov.competitors || []).length ? bars(ov.competitors, r => r.name) : '<p class="csm-hint">עוד לא הוזכרה חלופה.</p>'}
    <p class="csm-hint">למנטור אין עדיין חומר על מתחרים, ולכן הוא לא טוען עליהם דבר ורק רושם מה עלה. חומר שישלח - ייכנס לידע שלו.</p>
    ${(ov.gaps || []).length ? `<h4 class="csm-sub">מה המנטור לא ידע</h4><ul class="csm-rv-list">${ov.gaps.map(g => `<li>${escapeHtml(g.text)}${n(g.n) > 1 ? ' <span class="csm-tag">' + n(g.n) + ' שיחות</span>' : ''}</li>`).join('')}</ul>` : ''}
    ${csmInsightReportHtml(rep)}
  </div>`;
}

function csmInsightReportHtml(rep){
  if (!rep) return '';
  if (rep.status === 'processing') return '<h4 class="csm-sub">הניתוח הכולל</h4><p class="csm-hint">המנטור עובר על כל השיחות. זה לוקח כדקה.</p>';
  if (rep.status === 'failed') return `<h4 class="csm-sub">הניתוח הכולל</h4><p class="csm-hint">${escapeHtml(rep.error || 'הניתוח נכשל.')}</p>`;
  const r = rep.report || {};
  const list = csmRvList;
  const conf = { low:'ביטחון נמוך - מעט שיחות', medium:'ביטחון בינוני', high:'ביטחון גבוה' }[r.confidence] || '';
  return `<h4 class="csm-sub">הניתוח הכולל</h4>
    <p class="csm-fb-desc"><strong>${escapeHtml(r.headline || '')}</strong></p>
    <p class="csm-hint">${escapeHtml(conf)} · ${escapeHtml(String(rep.calls_count || 0))} שיחות · ${escapeHtml(new Date(rep.created_at).toLocaleDateString('he-IL'))}</p>
    ${(r.objection_playbook || []).length ? '<h5>תשובות מומלצות להתנגדויות</h5>' + list(r.objection_playbook, o => `<li><strong>${escapeHtml(CSM_PROBLEM_HE[o.problem_type] || o.problem_type)}</strong>
      ${o.times ? `<span class="csm-tag">${o.times} פעמים</span>` : ''}
      <div class="csm-rv-reply"><em>כדאי לומר:</em> ${escapeHtml(o.best_reply)}</div>
      ${o.why ? `<div class="csm-hint">${escapeHtml(o.why)}</div>` : ''}
      ${(o.evidence || []).map(e => `<div class="csm-hint">"${escapeHtml(e)}"</div>`).join('')}</li>`) : ''}
    ${(r.script_improvements || []).length ? '<h5>שיפורים בתסריט השיחה</h5>' + list(r.script_improvements, x => `<li><span class="csm-tag">${escapeHtml(CSM_SCRIPT_HE[x.stage] || x.stage)}</span>
      ${x.based_on_calls === 1 ? '<span class="csm-tag">תצפית בודדת</span>' : x.based_on_calls ? `<span class="csm-tag">${x.based_on_calls} שיחות</span>` : ''}
      ${escapeHtml(x.issue)}<div class="csm-rv-reply"><em>הצעה:</em> ${escapeHtml(x.suggestion)}${x.example_line ? ' - "' + escapeHtml(x.example_line) + '"' : ''}</div></li>`) : ''}
    ${(r.question_bank || []).length ? '<h5>בנק שאלות ותשובות</h5>' + list(r.question_bank, q => `<li><strong>${escapeHtml(q.question)}</strong> <span class="csm-tag">${escapeHtml(CSM_TOPIC_HE[q.topic] || q.topic)}</span>
      <div class="csm-rv-reply">${escapeHtml(q.recommended_answer)}</div></li>`) : ''}
    ${(r.what_works || []).length ? '<h5>מה עובד</h5>' + list(r.what_works, x => `<li>${escapeHtml(x)}</li>`) : ''}
    ${(r.what_fails || []).length ? '<h5>מה נשאר בלי מענה</h5>' + list(r.what_fails, x => `<li>${escapeHtml(x)}</li>`) : ''}
    ${(r.competitor_insights || []).length ? '<h5>חלופות</h5>' + list(r.competitor_insights, x => `<li><strong>${escapeHtml(x.name)}</strong> ${escapeHtml(x.how_raised)}
      ${x.safe_reply ? `<div class="csm-rv-reply">${escapeHtml(x.safe_reply)}</div>` : ''}</li>`) : ''}
    ${(r.knowledge_gaps || []).length ? '<h5>חומר שחסר למנטור</h5>' + list(r.knowledge_gaps, g => `<li>${escapeHtml(g.topic)}${g.why ? ' - ' + escapeHtml(g.why) : ''}</li>`) : ''}
    ${(r.next_experiments || []).length ? '<h5>לנסות ב-10 השיחות הבאות</h5>' + list(r.next_experiments, x => `<li>${escapeHtml(x)}</li>`) : ''}`;
}

async function csmUploadCall(){
  const fileEl = document.getElementById('csmCallFile');
  const file = fileEl && fileEl.files && fileEl.files[0];
  if (!file) return;
  if (file.size > 25 * 1024 * 1024){ showToast('ההקלטה גדולה מ-25MB. אפשר לשלוח חלק ממנה או לייצא באיכות נמוכה יותר.'); return; }
  const ext = ((file.name.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || 'mp3').toLowerCase();
  const path = 'web/' + (csmUserId || 'x') + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
  const { error: upErr } = await sb.storage.from('csm-calls').upload(path, file, { contentType: file.type || 'audio/mpeg' });
  if (upErr) throw upErr;
  const { data, error } = await sb.from('csm_calls').insert({
    title: (document.getElementById('csmCallTitle').value || '').trim() || file.name.slice(0, 200),
    agent_id: document.getElementById('csmCallAgent').value || null,
    source: 'upload', audio_path: path,
  }).select('id').single();
  if (error) throw error;
  // מכאן ההקלטה שמורה: מנקים וסוגרים את החלון, כדי ששליחה חוזרת לא תיצור שורה כפולה
  const form = document.getElementById('csmCallForm');
  if (form){ form.reset(); const box = form.closest('details'); if (box) box.open = false; }
  csmCallOpen = data.id; csmCallTab = 'summary';
  const r = await csmApi({ action:'analyze_call', call_id: data.id });
  if (r.error){
    csmLoadCalls();   // השורה קיימת ומסומנת שנכשלה, עם "לנסות שוב"
    throw { code: r.error, message: 'ההקלטה נשמרה, אבל התמלול לא התחיל. אפשר ללחוץ "לנסות שוב" ברשימה.' };
  }
  showToast('ההקלטה עלתה. התמלול והסיכום לוקחים דקה-שתיים.');
  return true;
}

/* ---------- צוות ההטמעה (מנהל/ת הפלטפורמה בלבד) ----------
   תפקיד נפרד: לא סוכנת ולא מנהלת פלטפורמה. מזמינים לפי מייל (ונייד, בשביל
   גבריאלה), והיא נכנסת ל-/csm עם Google באותו מייל - csm_claim מחברת. */
const CSM_STAFF_ERR = {
  invalid_email:'כתובת המייל אינה תקינה.',
  phone_is_agent:'הנייד הזה רשום לסוכן/ת במערכת. גבריאלה מזהה סוכנים קודם, ולכן צריך נייד אחר.',
  phone_taken:'הנייד הזה כבר רשום לאשת צוות שכבר נכנסה לאזור.',
  already_joined:'היא כבר נכנסה לאזור, ולכן המייל נשאר כמו שהוא. אפשר לעדכן שם ונייד.',
  duplicate:'המייל או הנייד כבר רשומים בהזמנה אחרת ברשימה.',
  not_found:'ההזמנה לא נמצאה. כדאי לרענן.',
};
let csmStaffRows = [];
let csmStaffEditId = null;   // עריכה של הזמנה קיימת (csm_staff_update), או null להזמנה חדשה

async function csmLoadStaff(){
  const host = document.getElementById('csmBody');
  const [{ data, error }, { data: lines }, { data: cands }] = await Promise.all([
    sb.rpc('csm_staff_list'),
    sb.from('csm_phone_lines').select('id,staff_id,twilio_number,forward_to,twilio_sid,moved_from_line,active').eq('active', true),
    sb.rpc('csm_phone_line_candidates'),
  ]);
  if (csmTab !== 'staff') return;
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  const rows = csmStaffRows = data || [];
  const lineOf = Object.fromEntries((lines || []).map(l => [l.staff_id, l]));
  const ed = csmStaffEditId ? rows.find(r => r.id === csmStaffEditId) : null;
  if (!ed) csmStaffEditId = null;
  host.innerHTML = `
    <p class="acc-sub">מנהלת ההדרכות וההטמעה היא תפקיד נפרד: אזור משלה ב-<a href="/csm" target="_blank" rel="noopener">shuknadlan.co.il/csm</a>, בלי ניהול הפלטפורמה, בלי משרד ובלי נכסים.
      מזמינים כאן במייל שאיתו היא נכנסת ל-Google, ובנייד שממנו היא כותבת לגבריאלה.</p>
    <form class="csm-form" id="csmStaffForm">
      <div class="csm-fb-row">
        <div class="field"><label for="csmStName">שם</label><input type="text" id="csmStName" maxlength="120" value="${escapeHtml(ed ? ed.display_name || '' : '')}"></div>
        <div class="field"><label for="csmStEmail">מייל (Google)</label><input type="email" id="csmStEmail" required dir="ltr" value="${escapeHtml(ed ? ed.email : '')}"${ed && ed.joined ? ' readonly title="היא כבר נכנסה - המייל נשאר"' : ''}></div>
        <div class="field"><label for="csmStPhone">נייד (לגבריאלה)</label><input type="tel" id="csmStPhone" dir="ltr" value="${escapeHtml(ed ? ed.phone || '' : '')}"></div>
      </div>
      <button type="submit" class="btn btn-gold">${ed ? 'שמירת השינויים' : 'הזמנה'}</button>
      ${ed ? '<button type="button" class="btn btn-ghost" data-csm-staff-cancel>ביטול העריכה</button>' : ''}
      ${ed && !ed.joined ? '<p class="csm-hint">היא עוד לא נכנסה, ולכן אפשר לתקן את המייל. אחרי השמירה היא נכנסת עם Google במייל המתוקן.</p>' : ''}
    </form>
    ${rows.map(r => `<div class="csm-staff-row">
      <div><strong>${escapeHtml(r.display_name || r.email)}</strong>
        <div class="csm-card-meta" dir="auto">${escapeHtml([r.email, r.phone].filter(Boolean).join(' · '))} · ${r.joined ? 'נכנסה לאזור' : 'עוד לא נכנסה'}${r.active ? '' : ' · מושבתת'}</div></div>
      <div class="csm-staff-btns">
        <button type="button" class="btn btn-ghost" data-csm-staff-edit="${escapeHtml(r.id)}">עריכה</button>
        <button type="button" class="btn ${r.active ? 'btn-ghost' : 'btn-gold'}" data-csm-staff="${escapeHtml(r.id)}" data-on="${r.active ? '0' : '1'}">${r.active ? 'השבתה' : 'הפעלה'}</button>
      </div>
      ${r.active ? csmStaffLineHtml(r, lineOf[r.id], cands || []) : ''}
    </div>`).join('') || '<div class="empty-state">עוד אין צוות הטמעה.</div>'}`;
}

/* ---------- המספר הווירטואלי של אשת הצוות (csm_phone_lines) ----------
   שיחה למספר מגיעה לנייד שלה, מוקלטת, ומנותחת כמו הקלטה שהועלתה - והסיכום וההקלטה
   מגיעים אליה בוואטסאפ (twilio-voice, ‏csmIncoming). של הפלטפורמה: בלי מסלול,
   ארנק או תקרת דקות. שתי דרכים: קנייה ב-Twilio (twilio-voice?task=csm-line-order),
   או העברת מספר קיים של הפלטפורמה, כמו הפיילוט (csm_phone_line_assign). */
/* שיחה יוצאת (Click2Call) נשמרת עם כותרת "שיחה יוצאת ל-..." (twilio-voice, csmProcessRecording) */
function csmCallIsOutbound(c){
  return !!c && c.source === 'phone' && /^שיחה יוצאת/.test(c.title || '');
}

function csmLocalPhone(e164){
  const d = String(e164 || '').replace(/\D/g, '');
  return d.startsWith('972') ? '0' + d.slice(3) : String(e164 || '');
}

function csmStaffLineHtml(r, line, cands){
  if (line) return `<div class="csm-staff-line">📞 מספר וירטואלי: <strong dir="ltr">${escapeHtml(csmLocalPhone(line.twilio_number))}</strong>
      → ${line.forward_to ? '<span dir="ltr">' + escapeHtml(csmLocalPhone(line.forward_to)) + '</span>' : 'הנייד שלה'}
      <button type="button" class="btn btn-ghost btn-sm" data-csm-line-off="${escapeHtml(line.id)}" data-bought="${line.twilio_sid ? '1' : '0'}">${line.twilio_sid ? 'שחרור המספר' : line.moved_from_line ? 'החזרה לסוכנים' : 'ניתוק'}</button></div>`;
  if (!r.phone) return '<div class="csm-staff-line csm-hint">כדי לחבר מספר וירטואלי צריך קודם נייד בהזמנה.</div>';
  return `<div class="csm-staff-line">
      <span class="csm-hint">מספר וירטואלי: שיחות אליו יגיעו לנייד שלה, יוקלטו, והסיכום וההקלטה יגיעו אליה בוואטסאפ.</span>
      <select data-csm-line-area="${escapeHtml(r.id)}" aria-label="קידומת"><option value="4">04</option><option value="2">02</option><option value="3">03</option><option value="8">08</option><option value="9">09</option><option value="72">072</option><option value="77">077</option></select>
      <button type="button" class="btn btn-gold btn-sm" data-csm-line-buy="${escapeHtml(r.id)}">קניית מספר</button>
      ${cands.length ? `<select data-csm-line-move="${escapeHtml(r.id)}" aria-label="מספר קיים של הפלטפורמה"><option value="">או העברת מספר קיים…</option>${cands.map(c => `<option value="${escapeHtml(c.twilio_number)}">${escapeHtml(csmLocalPhone(c.twilio_number))}${c.label ? ' - ' + escapeHtml(c.label) : ''}${c.agent_name ? ' (אצל ' + escapeHtml(c.agent_name) + ')' : ''}</option>`).join('')}</select>` : ''}
    </div>`;
}

const CSM_LINE_ERR = {
  bad_number:'המספר אינו מספר ישראלי תקין.', number_in_use:'המספר הזה שייך לסוכן/ת שמשלם/ת עליו, ולא אפשר להעביר אותו.',
  staff_not_found:'אשת הצוות לא נמצאה או מושבתת.', no_phone:'אין נייד בהזמנה - אין לאן לנתב.',
  no_number_available:'אין כרגע מספר פנוי בקידומת הזו ב-Twilio. אפשר לנסות קידומת אחרת.',
  purchase_failed:'הקנייה ב-Twilio נכשלה. לא חויב דבר.', not_configured:'Twilio עוד לא מוגדר במערכת.',
  twilio_release_failed:'השחרור ב-Twilio נכשל. אפשר לנסות שוב.',
};

/* חיוג מוקלט דרך המספר הווירטואלי (twilio-voice?task=csm-click2call): Twilio מצלצלת
   אליה ואחר כך מחברת לסוכן/ת. לאשת צוות בלבד - בפיקוח של מנהל/ת הפלטפורמה אין קו. */
/* שלושת כפתורי הקשר לסוכן/ת (חיוג, חיוג מוקלט, וואטסאפ) - ב"היום" וביומן. סוכן/ת בלי טלפון - כלום */
function csmPhoneBtns(r){
  if (!r || !r.phone) return '';
  const who = escapeHtml(r.display_name || 'סוכן/ת');
  return `<a class="btn btn-icon btn-call" href="tel:${escapeHtml(r.phone)}" aria-label="התקשרות ל${who}">${CSM_PHONE_SVG}</a>
      ${csmC2cBtn(r)}
      <a class="btn btn-icon btn-wa" href="https://wa.me/${escapeHtml(csmWaDigits(r.phone))}" target="_blank" rel="noopener noreferrer" aria-label="וואטסאפ ל${who} (נפתח בלשונית חדשה)">${CSM_WA_SVG}</a>`;
}

function csmC2cBtn(r){
  if (!csmCtx().isStaff || !r || !r.agent_id) return '';
  const who = escapeHtml(r.display_name || 'סוכן/ת');
  return `<button type="button" class="btn btn-ghost csm-rec" data-csm-c2c="${escapeHtml(r.agent_id)}" data-name="${who}" aria-label="חיוג מוקלט ל${who} דרך המספר של ההטמעה" title="חיוג מוקלט דרך המספר שלך">${CSM_REC_SVG}<span class="csm-rec-lbl">מוקלט</span></button>`;
}

/* כפתור התקשרות אחד עם שתי אפשרויות, וכל אחת מסבירה מה קורה (בלי לנחש בין שני טלפונים) */
function csmCallMenu(r){
  const who = escapeHtml(r.display_name || 'סוכן/ת');
  const rec = csmC2cBtn(r)
    ? `<button type="button" class="csm-menu-item" data-csm-c2c="${escapeHtml(r.agent_id)}" data-name="${who}"><b>מוקלט, דרך המספר של ההטמעה</b><small>מצלצל אלייך ואז מחבר. ההקלטה והסיכום יגיעו ליומן השיחות</small></button>` : '';
  if (!rec) return `<a class="btn btn-call" href="tel:${escapeHtml(r.phone)}" aria-label="התקשרות ל${who}">${CSM_PHONE_SVG} התקשרות</a>`;
  return `<details class="csm-call-menu"><summary class="btn btn-call" aria-label="התקשרות ל${who}, יש שתי אפשרויות">${CSM_PHONE_SVG} התקשרות ▾</summary>
    <div class="csm-menu-panel">
      <a class="csm-menu-item" href="tel:${escapeHtml(r.phone)}"><b>מהנייד שלי</b><small>חיוג רגיל, בלי הקלטה</small></a>
      ${rec}
    </div></details>`;
}

const CSM_C2C_ERR = {
  no_line:'אין לך עדיין מספר וירטואלי, ובלעדיו אי אפשר לחייג מוקלט. לבקש מתומר.',
  no_phone:'אין נייד בשורה שלך בצוות ההטמעה, ולכן אין לאן לצלצל. לעדכן ב"הגדרות".',
  agent_not_found:'הסוכן/ת לא נמצא/ה או שאינו/ה פעיל/ה.',
  agent_no_phone:'אין לסוכן/ת טלפון במערכת.',
  same_number:'הטלפון של הסוכן/ת זהה לנייד שלך, ואי אפשר לחבר שיחה לעצמך.',
  rate_limited:'כבר חייגת הרגע. כדאי להמתין כמה שניות.',
  twilio_failed:'Twilio לא הצליחה להתחיל את השיחה. אפשר לנסות שוב.',
  staff_phone_invalid:'הנייד שרשום לך אינו תקין, ולכן אי אפשר לצלצל אלייך. יש לתקן אותו ב"הגדרות" ולחייג שוב.',
  line_blocked:'Twilio לא מאפשרת כרגע לחייג מהקו, וניסיון חוזר לא יעזור. יש לעדכן את תומר, ובינתיים לחייג ישירות מהנייד.',
  invalid_phone:'מספר הטלפון אינו תקין. אפשר נייד, קו קבוע או 07x ישראלי.', prospect_not_found:'הליד לא נמצא', prospect_no_phone:'אין טלפון בכרטיס הליד.',
  phone_is_staff:'המספר הזה שייך לצוות ההטמעה.', phone_is_agent:'המספר הזה שייך לסוכן/ת שאינו/ה פעיל/ה, ולא אפשר להוסיף אותו/ה כליד.',
  not_allowed:'החיוג זמין לצוות ההטמעה בלבד.', unauthorized:'פג תוקף החיבור. יש להתחבר מחדש.',
  do_not_contact:'המספר ברשימת "לא לפנות", ולכן אין חיוג אליו.', raw_not_found:'המספר לא נמצא במאגר.',
};

async function csmTwilio(task, body){
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return { error:'session_not_found' };
  try {
    const res = await fetch(SUPABASE_URL + '/functions/v1/twilio-voice?task=' + encodeURIComponent(task), {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization':'Bearer ' + session.access_token },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) data.error = String(res.status);
    return data;
  } catch (e){
    return { error: (e && e.message) || 'network' };
  }
}

/* "המסלולים" בכרטיס: הוואטסאפ שלה נפתח עם הודעה מוכנה וקישור לדף המסלולים.
   נשלח מהטלפון שלה, כמו כפתור "וואטסאפ" שלידו. דרך גבריאלה - csm_send_to_agent. */
function csmPricingWa(r){
  const first = String(r.display_name || '').trim().split(/\s+/)[0];
  const text = (first ? 'היי ' + first + ', ' : 'היי, ') + 'כאן המסלולים של שוק נדל״ן ומה כלול בכל אחד: https://shuknadlan.co.il/pricing';
  return 'https://wa.me/' + csmWaDigits(r.phone) + '?text=' + encodeURIComponent(text);
}

function csmWaDigits(phone){
  const d = String(phone || '').replace(/\D/g, '');
  return d.startsWith('0') ? '972' + d.slice(1) : d;
}

async function csmSetStage(agentId, stage, extra){
  const row = csmRows.find(r => r.agent_id === agentId);
  const before = row && row.stage;
  if (row) row.stage = stage;
  const payload = Object.assign({ agent_id: agentId, stage, updated_at: new Date().toISOString(),
    updated_by: csmUserId }, extra || {});
  const { error } = await sb.from('csm_agent_stage').upsert(payload, { onConflict:'agent_id' });
  if (error){
    if (row) row.stage = before;
    showToast('השלב לא נשמר: ' + heErr(error));
  }
  if (csmTab === 'pipeline') csmRender();
  return !error;
}

/* ---------- פגישת "הצלחה ראשונה" ---------- */
function csmOpenSession(agentId){
  const agent = csmRows.find(r => r.agent_id === agentId);
  if (!agent) return;
  const due = new Date(Date.now() + 5 * 86400000);
  csmSession = { agent, draft: { diagnostic:{}, track:'', first_win:{}, clarity:null, time_saving:null,
    weekly_goal:'', followup_at: due.toISOString().slice(0, 10), dev_notes:'', notes:'',
    fb_title:'', fb_category:'pilot_blocker', fb_severity:'usability' } };
  document.getElementById('csmSessionTitle').textContent = 'פגישת הצלחה ראשונה - ' + (agent.display_name || '');
  csmPaintSession();
  csmFillFeedbackTitles();
  const modal = document.getElementById('csmSessionModal');
  modal.style.display = 'flex';
  modal.scrollTop = 0;
}

function csmCloseSession(){
  document.getElementById('csmSessionModal').style.display = 'none';
  csmSession = null;
}

function csmRadio(name, value, label, checked, type){
  return `<label class="csm-opt"><input type="${type || 'radio'}" name="${name}" value="${escapeHtml(value)}"${checked ? ' checked' : ''}> <span>${escapeHtml(label)}</span></label>`;
}

function csmPaintSession(){
  const { agent, draft } = csmSession;
  const d = draft.diagnostic;
  const suggested = csmSuggestTrack(d);
  const track = draft.track || suggested;
  const pain = d.pain;

  const diag = CSM_DIAG.map(q => {
    const multi = !!q.multi;
    const cur = multi ? (d[q.key] || []) : d[q.key];
    const opts = q.opts.map(([v, l]) => csmRadio('csmd_' + q.key, v, l, multi ? cur.includes(v) : cur === v, multi ? 'checkbox' : 'radio')).join('');
    const showExtra = q.extra && (multi ? cur.includes(q.extra.when) : cur === q.extra.when);
    return `<fieldset class="csm-q"><legend>${escapeHtml(q.q)}</legend>${opts}
      ${showExtra ? `<input type="text" class="csm-text" data-csm-extra="${q.extra.key}" placeholder="${escapeHtml(q.extra.ph)}" value="${escapeHtml(d[q.extra.key] || '')}">` : ''}</fieldset>`;
  }).join('');

  const trackSel = `<div class="csm-track">
    <label for="csmTrack">מסלול</label>
    <select id="csmTrack"><option value="">-</option>${Object.entries(CSM_TRACKS).map(([k, t]) =>
      `<option value="${k}"${k === track ? ' selected' : ''}>${escapeHtml(t.label)}${k === suggested ? ' (לפי השאלון)' : ''}</option>`).join('')}</select>
    ${track ? `<p class="csm-hint">פוקוס: ${escapeHtml(CSM_TRACKS[track].focus)}</p>` : ''}</div>`;

  const win = CSM_WIN.map(w => {
    const seen = w.signal && w.signal(agent);
    const rec = pain && w.pain === pain;
    return `<div class="csm-win${rec ? ' is-rec' : ''}">
      <label class="csm-opt"><input type="checkbox" data-csm-win="${w.key}"${draft.first_win[w.key] ? ' checked' : ''}>
        <span>${escapeHtml(w.label)}</span></label>
      <div class="csm-win-tags">${rec ? '<span class="csm-tag rec">מומלץ לפי נקודת הכאב</span>' : ''}${seen ? '<span class="csm-tag seen">זוהה במערכת</span>' : ''}</div>
      <div class="csm-cmd"><code>${escapeHtml(w.cmd)}</code>
        <div class="csm-cmd-actions">
          <button type="button" class="btn btn-ghost" data-csm-copy="${escapeHtml(w.cmd)}">העתקה</button>
          ${agent.phone ? `<a class="btn btn-ghost" href="https://wa.me/${escapeHtml(csmWaDigits(agent.phone))}?text=${encodeURIComponent(w.cmd)}" target="_blank" rel="noopener noreferrer" aria-label="שליחת הפקודה לסוכן/ת בוואטסאפ (נפתח בלשונית חדשה)">לשלוח לסוכן/ת</a>` : ''}
        </div></div>
    </div>`;
  }).join('');

  const rate = (key, label) => `<fieldset class="csm-q csm-rate"><legend>${escapeHtml(label)}</legend>${
    [1, 2, 3, 4, 5].map(n => csmRadio('csmr_' + key, String(n), String(n), draft[key] === n)).join('')}</fieldset>`;

  const goalIsCustom = draft.weekly_goal && !CSM_GOALS.includes(draft.weekly_goal);
  const goals = CSM_GOALS.map(g => csmRadio('csm_goal', g, g, draft.weekly_goal === g)).join('')
    + csmRadio('csm_goal', '__other', 'יעד אחר', goalIsCustom || draft.weekly_goal === '__other')
    + ((goalIsCustom || draft.weekly_goal === '__other') ? `<input type="text" class="csm-text" id="csmGoalOther" placeholder="היעד לשבוע" value="${escapeHtml(goalIsCustom ? draft.weekly_goal : '')}">` : '');

  document.getElementById('csmSessionBody').innerHTML = `
    <section class="csm-part"><h3>חלק 1 · שאלון אבחון <small>5-7 דקות</small></h3>
      <p class="csm-hint">המטרה: לשייך למסלול ולמצוא את צוואר הבקבוק הדחוף להיום.</p>
      ${diag}${trackSel}</section>
    <section class="csm-part"><h3>חלק 2-3 · הצלחה ראשונה בוואטסאפ <small>15-20 דקות</small></h3>
      <p class="csm-hint"><strong>כלל ברזל:</strong> לא מסבירים בתיאוריה. הסוכן/ת פותח/ת את הוואטסאפ, כותב/ת לגבריאלה,
      ומסמנים לפחות פעולה אחת שבוצעה בהצלחה מלאה. אחרי כל פעולה - "רענון" כדי לראות שהיא נקלטה.</p>
      <button type="button" class="btn btn-ghost csm-refresh-signals" data-csm-signals>רענון: מה נקלט במערכת</button>
      ${win}</section>
    <section class="csm-part"><h3>חלק 4 · סיכום ומשוב <small>3-5 דקות</small></h3>
      ${rate('clarity', 'האם המערכת ברורה ואינטואיטיבית? (1-5)')}
      ${rate('time_saving', 'האם הוא/היא רואה איך זה חוסך זמן שבועי? (1-5)')}
      <fieldset class="csm-q"><legend>יעד שבועי ראשון</legend>${goals}</fieldset>
      <div class="field"><label for="csmFollow">נקודת המגע הבאה (שיחה קצרה לבדיקת שימוש)</label>
        <input type="date" id="csmFollow" value="${escapeHtml(draft.followup_at || '')}"></div>
      <div class="field"><label for="csmDevNotes">הערות פיתוח ובאגים - ניסוח שגבריאלה לא הבינה, שדה חסר בנכס</label>
        <textarea id="csmDevNotes" rows="3">${escapeHtml(draft.dev_notes)}</textarea></div>
      <div class="csm-fb-quick">
        <div class="field"><label for="csmFbTitle">בקשת פיתוח לתעדוף (לא חובה)</label>
          <input type="text" id="csmFbTitle" maxlength="160" placeholder="למשל: שדה מחסן בטופס הנכס" value="${escapeHtml(draft.fb_title)}" list="csmFbTitles"></div>
        <div class="csm-fb-row">
          <select id="csmFbCategory" aria-label="סוג הבקשה">${Object.entries(CSM_FB_CATEGORY).map(([k, l]) => `<option value="${k}"${k === draft.fb_category ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>
          <select id="csmFbSeverity" aria-label="חומרה">${Object.entries(CSM_FB_SEVERITY).map(([k, l]) => `<option value="${k}"${k === draft.fb_severity ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>
        </div>
        <p class="csm-hint">בקשה שכבר קיימת ברשימה מקבלת את הסוכן/ת כקול נוסף, ולא שורה כפולה.</p>
      </div>
      <div class="field"><label for="csmNotes">הערות לפגישה</label>
        <textarea id="csmNotes" rows="2">${escapeHtml(draft.notes)}</textarea></div>
    </section>`;
}

async function csmFillFeedbackTitles(){
  const list = document.getElementById('csmFbTitles');
  if (!list) return;
  const { data } = await sb.from('csm_feedback').select('title').in('status', ['open','planned','in_progress']).limit(300);
  list.innerHTML = (data || []).map(f => `<option value="${escapeHtml(f.title)}"></option>`).join('');
}

// קורא את הטופס לטיוטה, כדי שציור מחדש (שינוי שאלה שמשנה מסלול) לא ימחק הקלדה
function csmReadSession(){
  if (!csmSession) return;
  const draft = csmSession.draft;
  const body = document.getElementById('csmSessionBody');
  CSM_DIAG.forEach(q => {
    const checked = [...body.querySelectorAll(`[name="csmd_${q.key}"]:checked`)].map(i => i.value);
    draft.diagnostic[q.key] = q.multi ? checked : (checked[0] || undefined);
  });
  body.querySelectorAll('[data-csm-extra]').forEach(i => { draft.diagnostic[i.dataset.csmExtra] = i.value.trim(); });
  const track = document.getElementById('csmTrack');
  if (track) draft.track = track.value;
  body.querySelectorAll('[data-csm-win]').forEach(i => { draft.first_win[i.dataset.csmWin] = i.checked; });
  ['clarity', 'time_saving'].forEach(k => {
    const c = body.querySelector(`[name="csmr_${k}"]:checked`);
    draft[k] = c ? Number(c.value) : null;
  });
  const goal = body.querySelector('[name="csm_goal"]:checked');
  const other = document.getElementById('csmGoalOther');
  draft.weekly_goal = goal ? (goal.value === '__other' ? (other && other.value.trim() ? other.value.trim() : '__other') : goal.value) : '';
  draft.followup_at = (document.getElementById('csmFollow') || {}).value || '';
  draft.dev_notes = (document.getElementById('csmDevNotes') || {}).value || '';
  draft.notes = (document.getElementById('csmNotes') || {}).value || '';
  draft.fb_title = ((document.getElementById('csmFbTitle') || {}).value || '').trim();
  draft.fb_category = (document.getElementById('csmFbCategory') || {}).value || 'pilot_blocker';
  draft.fb_severity = (document.getElementById('csmFbSeverity') || {}).value || 'usability';
}

async function csmRefreshSignals(btn){
  if (!csmSession) return;
  csmReadSession();
  btn.disabled = true;
  await loadCsm(true);
  const fresh = csmRows.find(r => r.agent_id === csmSession.agent.agent_id);
  if (fresh) csmSession.agent = fresh;
  csmPaintSession();
  showToast('עודכן מהמערכת');
}

// בקשה עם אותה כותרת (בלי רווחים ורישיות) מקבלת קול; אחרת נפתחת שורה חדשה
async function csmAddFeedbackVote(title, category, severity, agentId, sessionId, note){
  const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const { data: existing, error: e1 } = await sb.from('csm_feedback').select('id,title').limit(1000);
  if (e1) throw e1;
  let fb = (existing || []).find(f => norm(f.title) === norm(title));
  if (!fb){
    const { data, error } = await sb.from('csm_feedback')
      .insert({ title: title.trim(), category, severity, created_by: csmUserId })
      .select('id').single();
    if (error) throw error;
    fb = data;
  }
  if (agentId){
    const { error } = await sb.from('csm_feedback_votes')
      .upsert({ feedback_id: fb.id, agent_id: agentId, session_id: sessionId || null, note: note || null },
              { onConflict:'feedback_id,agent_id', ignoreDuplicates:true });
    if (error) throw error;
  }
  return fb.id;
}

async function csmSaveSession(){
  if (!csmSession) return;
  csmReadSession();
  const { agent, draft } = csmSession;
  const btn = document.getElementById('csmSessionSave');
  const wins = Object.keys(draft.first_win).filter(k => draft.first_win[k]);
  const goal = draft.weekly_goal === '__other' ? '' : draft.weekly_goal;
  btn.disabled = true;
  const followIso = draft.followup_at ? new Date(draft.followup_at + 'T10:00:00').toISOString() : null;
  const { data, error } = await sb.from('csm_sessions').insert({
    agent_id: agent.agent_id,
    kind: agent.sessions ? 'followup' : 'first_win',
    diagnostic: draft.diagnostic,
    track: draft.track || csmSuggestTrack(draft.diagnostic) || null,
    first_win: draft.first_win,
    clarity: draft.clarity, time_saving: draft.time_saving,
    weekly_goal: goal || null,
    followup_at: followIso,
    dev_notes: draft.dev_notes.trim() || null,
    notes: draft.notes.trim() || null,
    created_by: csmUserId,
  }).select('id').single();
  if (error){ btn.disabled = false; showToast('הפגישה לא נשמרה: ' + heErr(error)); return; }

  if (draft.fb_title){
    try {
      await csmAddFeedbackVote(draft.fb_title, draft.fb_category, draft.fb_severity, agent.agent_id, data.id, draft.dev_notes.trim());
    } catch (e){ showToast('הפגישה נשמרה, בקשת הפיתוח לא: ' + heErr(e)); }
  }

  // הצלחה ראשונה מקדמת ל"עבר/ה הדרכה" - רק קדימה, ולא מוציאה מ"פיילוט" או "עצמאי/ת"
  const stage = wins.length && CSM_STAGE_ORDER[agent.stage] < CSM_STAGE_ORDER.onboarded ? 'onboarded'
    : agent.stage === 'at_risk' && wins.length ? 'active_pilot' : agent.stage;
  await csmSetStage(agent.agent_id, stage, { next_followup_at: followIso });
  btn.disabled = false;
  csmCloseSession();
  showToast(wins.length ? `נשמר. ${wins.length} פעולות בוצעו בפגישה` : 'נשמר. לא סומנה אף פעולה - כדאי לקבוע פגישה נוספת');
  loadCsm(true);
}

/* ---------- משוב ותעדוף ---------- */
async function csmLoadFeedback(){
  const host = document.getElementById('csmBody');
  const { data, error } = await sb.from('csm_feedback')
    .select('id,title,description,category,severity,status,created_at,csm_feedback_votes(agent_id,note,created_at)')
    .order('created_at', { ascending:false }).limit(500);
  if (csmTab !== 'feedback') return;
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  const names = Object.fromEntries(csmRows.map(r => [r.agent_id, r.display_name]));
  const items = (data || []).map(f => Object.assign(f, { votes: (f.csm_feedback_votes || []).length }));
  // הסדר: פתוחות לפני סגורות, חוסם לפני שיפור, ואז מספר המבקשים
  const sevRank = { blocker:0, usability:1, enhancement:2 };
  const closed = s => s === 'done' || s === 'declined';
  items.sort((a, b) => closed(a.status) - closed(b.status) || b.votes - a.votes || sevRank[a.severity] - sevRank[b.severity]);
  const agentOpts = csmAgentOptions();
  host.innerHTML = `
    <form class="csm-form" id="csmFbForm">
      <div class="field"><label for="csmFbNewTitle">בקשה או חיכוך חדש</label>
        <input type="text" id="csmFbNewTitle" maxlength="160" required placeholder="מה ביקשו, במשפט אחד"></div>
      <div class="field"><label for="csmFbNewDesc">פירוט</label><textarea id="csmFbNewDesc" rows="2"></textarea></div>
      <div class="csm-fb-row">
        <select id="csmFbNewAgent" aria-label="מי ביקש/ה"><option value="">מי ביקש/ה?</option>${agentOpts}</select>
        <select id="csmFbNewCategory" aria-label="סוג">${Object.entries(CSM_FB_CATEGORY).map(([k, l]) => `<option value="${k}">${escapeHtml(l)}</option>`).join('')}</select>
        <select id="csmFbNewSeverity" aria-label="חומרה">${Object.entries(CSM_FB_SEVERITY).map(([k, l]) => `<option value="${k}"${k === 'usability' ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>
        <button type="submit" class="btn btn-gold">הוספה</button>
      </div>
    </form>
    ${items.length ? items.map(f => `
      <article class="csm-fb${closed(f.status) ? ' is-closed' : ''}">
        <div class="csm-fb-head">
          <strong>${escapeHtml(f.title)}</strong>
          <span class="csm-votes${f.votes >= 3 ? ' hot' : ''}">ביקשו ${f.votes}</span>
        </div>
        <div class="csm-card-meta">${escapeHtml(CSM_FB_CATEGORY[f.category] || '')} · ${escapeHtml(CSM_FB_SEVERITY[f.severity] || '')} · ${escapeHtml(csmFmtDate(f.created_at))}</div>
        ${f.description ? `<p class="csm-fb-desc">${escapeHtml(f.description)}</p>` : ''}
        ${f.votes ? `<div class="csm-fb-who">${(f.csm_feedback_votes || []).map(v => escapeHtml(names[v.agent_id] || 'סוכן/ת')).join(' · ')}</div>` : ''}
        <div class="csm-fb-row">
          <select data-csm-fb-status="${escapeHtml(f.id)}" aria-label="סטטוס">${Object.entries(CSM_FB_STATUS).map(([k, l]) => `<option value="${k}"${k === f.status ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>
          <select data-csm-fb-vote="${escapeHtml(f.id)}" aria-label="הוספת סוכן/ת שביקש/ה"><option value="">+ סוכן/ת שביקש/ה</option>${agentOpts}</select>
        </div>
      </article>`).join('') : '<div class="empty-state">אין עדיין בקשות. בקשה מפגישה נכנסת לכאן מעצמה.</div>'}`;
}

function csmAgentOptions(){
  return csmRows.slice().sort((a, b) => String(a.display_name || '').localeCompare(String(b.display_name || ''), 'he'))
    .map(r => `<option value="${escapeHtml(r.agent_id)}">${escapeHtml(r.display_name || 'ללא שם')}${r.agency_name ? ' - ' + escapeHtml(r.agency_name) : ''}</option>`).join('');
}

/* ---------- סיפורי הצלחה ---------- */
async function csmLoadStories(){
  const host = document.getElementById('csmBody');
  const { data, error } = await sb.from('csm_success_stories').select('*').order('created_at', { ascending:false }).limit(200);
  if (csmTab !== 'stories') return;
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  const by = Object.fromEntries(csmRows.map(r => [r.agent_id, r]));
  host.innerHTML = `
    <form class="csm-form" id="csmStoryForm">
      <div class="field"><label for="csmStAgent">סוכן/ת</label>
        <select id="csmStAgent" required><option value="">בחירה</option>${csmAgentOptions()}</select></div>
      <div class="field"><label for="csmStQuote">ציטוט</label><textarea id="csmStQuote" rows="2" maxlength="1000"></textarea></div>
      <div class="field"><label for="csmStMetrics">מדד</label><input type="text" id="csmStMetrics" maxlength="300" placeholder="למשל: חוסך/ת 4 שעות בשבוע"></div>
      <div class="csm-fb-row">
        <div class="field"><label for="csmStBefore">לפני</label><textarea id="csmStBefore" rows="2" maxlength="1000"></textarea></div>
        <div class="field"><label for="csmStAfter">אחרי</label><textarea id="csmStAfter" rows="2" maxlength="1000"></textarea></div>
      </div>
      <label class="csm-opt"><input type="checkbox" id="csmStShare"> <span>יש הסכמה לפרסם בשם</span></label>
      <button type="submit" class="btn btn-gold">שמירה</button>
    </form>
    ${(data || []).map(s => {
      const a = by[s.agent_id] || {};
      return `<article class="csm-story">
        <div class="csm-fb-head"><strong>${escapeHtml(a.display_name || 'סוכן/ת')}${a.agency_name ? ' · ' + escapeHtml(a.agency_name) : ''}</strong>
          <span class="csm-tag ${s.permission_to_share ? 'seen' : ''}">${s.permission_to_share ? 'מותר לפרסם' : 'פנימי בלבד'}</span></div>
        ${s.quote ? `<blockquote>"${escapeHtml(s.quote)}"</blockquote>` : ''}
        ${s.metrics ? `<div class="csm-card-goal">📈 ${escapeHtml(s.metrics)}</div>` : ''}
        ${s.before_text || s.after_text ? `<div class="csm-ba"><div><b>לפני</b> ${escapeHtml(s.before_text || '-')}</div><div><b>אחרי</b> ${escapeHtml(s.after_text || '-')}</div></div>` : ''}
      </article>`;
    }).join('') || '<div class="empty-state">אין עדיין סיפורי הצלחה.</div>'}`;
}

/* ---------- ספרייה ---------- */
function csmLibraryHtml(){
  const byKey = Object.fromEntries(CSM_WIN.map(w => [w.key, w]));
  const tracks = CSM_LIBRARY.map(t => `
    <article class="csm-lib">
      <h4>${escapeHtml(t.title)}</h4>
      <ul>${t.points.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
      <div class="csm-hint">פקודות לתרגול: ${t.cmds.map(k => escapeHtml(byKey[k].label.split(':')[0])).join(' · ')}</div>
    </article>`).join('');
  const cmds = CSM_WIN.map(w => {
    const gab = typeof ASSISTANT_WA_NUMBER !== 'undefined' ? ASSISTANT_WA_NUMBER : '';
    return `<div class="csm-cmd" data-csm-cmd-text="${escapeHtml((w.label + ' ' + w.cmd).toLowerCase())}">
      <div class="csm-cmd-label">${escapeHtml(w.label.split(':')[0])}</div>
      <code>${escapeHtml(w.cmd)}</code>
      <div class="csm-cmd-actions">
        <button type="button" class="btn btn-ghost" data-csm-copy="${escapeHtml(w.cmd)}">העתקה</button>
        ${gab ? `<a class="btn btn-ghost" href="https://wa.me/${gab}?text=${encodeURIComponent(w.cmd)}" target="_blank" rel="noopener noreferrer" aria-label="פתיחה בוואטסאפ מול גבריאלה (נפתח בלשונית חדשה)">פתיחה מול גבריאלה</a>` : ''}
      </div></div>`;
  }).join('');
  return `<div class="csm-lib-grid">${tracks}</div>
    <h4 class="csm-sub">קטלוג פקודות לגבריאלה</h4>
    <input type="search" class="csm-search" id="csmCmdSearch" placeholder="חיפוש פקודה" aria-label="חיפוש פקודה">
    <div id="csmCmdList">${cmds}</div>`;
}

/* ---------- שעון ישראל ----------
   כל מועד ביומן נשמר ב-UTC ומוצג בשעון ישראל, גם כשהמחשב שלה בחו"ל. אותו חישוב
   של ilLocalToIso ב-csm-tools.ts (שני סבבים, בגלל המעבר לשעון קיץ/חורף). */
const CSM_TZ = 'Asia/Jerusalem';
// הפורמטים נבנים פעם אחת: יומן השיחות קורא להם לכל שורה (עד 300), ובניית Intl.DateTimeFormat היא החלק היקר
let csmIlDateFmt = null, csmIlTimeFmt = null;
function csmIlDate(ms){
  csmIlDateFmt = csmIlDateFmt || new Intl.DateTimeFormat('en-CA', { timeZone:CSM_TZ, year:'numeric', month:'2-digit', day:'2-digit' });
  return csmIlDateFmt.format(new Date(ms));
}
function csmIlTime(ms){
  csmIlTimeFmt = csmIlTimeFmt || new Intl.DateTimeFormat('en-GB', { timeZone:CSM_TZ, hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
  return csmIlTimeFmt.format(new Date(ms));
}
function csmIlOffset(ms){
  const p = new Intl.DateTimeFormat('en-US', { timeZone:CSM_TZ, hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit' }).formatToParts(new Date(ms));
  const g = t => Number((p.find(x => x.type === t) || {}).value);
  return Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - ms) / 60000);
}
function csmIlToIso(date, time){
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  const tm = /^(\d{1,2}):(\d{2})$/.exec(String(time || ''));
  if (!dm || !tm) return null;
  const naive = Date.UTC(+dm[1], +dm[2] - 1, +dm[3], +tm[1], +tm[2]);
  let utc = naive - csmIlOffset(naive) * 60000;
  utc = naive - csmIlOffset(utc) * 60000;
  return new Date(utc).toISOString();
}
function csmIlDayLabel(date){
  const ms = Date.parse(date + 'T12:00:00Z');
  const today = csmIlDate(Date.now()), tomorrow = csmIlDate(Date.now() + 86400000);
  const name = new Date(ms).toLocaleDateString('he-IL', { timeZone:'UTC', weekday:'long', day:'numeric', month:'numeric' });
  return date === today ? 'היום · ' + name : date === tomorrow ? 'מחר · ' + name : name;
}

/* ---------- הפרופיל ----------
   נטען פעם אחת (csm_profile_get) - ברירות המחדל של היומן והלשונית "הגדרות". */
let csmProfile = null;
async function csmLoadProfile(force){
  if (!csmCtx().isStaff) return null;
  if (csmProfile && !force) return csmProfile;
  const { data, error } = await sb.rpc('csm_profile_get');
  if (!error) csmProfile = data;
  return csmProfile;
}

/* ---------- יומן Google ----------
   החיבור (csm_calendar_connections, שלה בלבד). מחובר - הפגישות עוברות לבד
   (google-calendar-sync?scope=csm), ובמקום כפתור התבנית מוצג מצב הסנכרון.
   החיבור והניתוק דרך csm-workspace (gcal_start / gcal_disconnect). */
let csmGcal = null;
async function csmLoadGcal(){
  if (!csmCtx().isStaff) return null;
  const { data } = await sb.from('csm_calendar_connections')
    .select('status,google_email,scopes,last_error,last_sync_at').eq('staff_id', csmCtx().staffId).maybeSingle();
  csmGcal = data || null;
  return csmGcal;
}
function csmGcalOn(){ return !!(csmGcal && csmGcal.status === 'active'); }

// התשובה מ-Google (google-calendar-callback → /csm?tab=settings&gcal=...)
const CSM_GCAL_RESULT = {
  connected:'יומן Google חובר. הפגישות שלך יופיעו שם ביומן "שוק נדל״ן".',
  connected_no_freebusy:'יומן Google חובר, בלי הרשאת "פנוי/תפוס" - גבריאלה לא תדע מתי היומן האישי שלך תפוס.',
  denied:'החיבור ליומן Google בוטל.', scope_missing:'בלי ההרשאה לנהל את יומן "שוק נדל״ן" אין מה לחבר. אפשר לנסות שוב ולסמן אותה.',
  expired:'עבר יותר מדי זמן מהלחיצה. אפשר לנסות שוב.', not_configured:'החיבור ליומן Google עוד לא הוגדר במערכת.',
  error:'החיבור ליומן Google נכשל. אפשר לנסות שוב.',
};
function csmGcalReturn(code){
  if (code) showToast(CSM_GCAL_RESULT[code] || CSM_GCAL_RESULT.error, 7000);
}

async function csmGcalConnect(btn){
  btn.disabled = true;
  const r = await csmApi({ action:'gcal_start' });
  if (r.error || !r.url){ btn.disabled = false; showToast(r.detail || ('לא הצלחנו לפתוח את החיבור: ' + heErr({ code:r.error, message:r.error }))); return; }
  location.href = r.url;
}
async function csmGcalDisconnect(btn){
  if (!confirm('לנתק את יומן Google? יומן "שוק נדל״ן" יימחק מהחשבון שלך ב-Google, והפגישות כאן יישארו.')) return;
  btn.disabled = true;
  const r = await csmApi({ action:'gcal_disconnect' });
  if (r.error){ btn.disabled = false; showToast('הניתוק נכשל: ' + heErr({ code:r.error, message:r.error })); return; }
  showToast('יומן Google נותק');
  csmLoadSettings();
}

function csmGcalHtml(){
  const g = csmGcal;
  const on = csmGcalOn();
  const fb = on && (g.scopes || []).some(s => /calendar\.freebusy/.test(s));
  return `<h4 class="csm-sub">יומן Google</h4>
    <div class="csm-gcal${on ? ' is-on' : ''}">
      ${on ? `<p><strong>מחובר${g.google_email ? ': <span dir="ltr">' + escapeHtml(g.google_email) + '</span>' : ''}</strong></p>
        <p class="csm-hint">כל פגישה שתקבעי כאן או דרך גבריאלה מופיעה ביומן "שוק נדל״ן" בחשבון שלך, וגם הזזה וביטול עוברים לשם.${fb ? ' גבריאלה רואה מתי היומן האישי שלך תפוס (פנוי/תפוס בלבד, בלי פרטים) ותגיד כשפגישה חדשה נופלת על זמן תפוס.' : ''}${g.last_sync_at ? ' סנכרון אחרון: ' + escapeHtml(new Date(g.last_sync_at).toLocaleString('he-IL', { timeZone:CSM_TZ, day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit' })) + '.' : ''}</p>
        <button type="button" class="btn btn-ghost" data-csm-gcal-off>ניתוק</button>`
      : `${g && g.status === 'error' ? `<p class="csm-hint csm-risk-txt">${escapeHtml(g.last_error || 'החיבור נפל. צריך לחבר מחדש.')}</p>` : ''}
        <p class="csm-hint">גבריאלה מסדרת לך את הפגישות ביומן: כל פגישה עוברת לבד ליומן Google, עם הזזה וביטול, ולפני כל פגישה חדשה היא בודקת שהשעה פנויה אצלך.</p>
        <button type="button" class="btn btn-gold" data-csm-gcal-on>📅 חיבור מאובטח ל-Google Calendar</button>
        <p class="csm-hint">הסנכרון מתבצע רק עבור הפגישות שנוצרות באזור ההטמעה. מהיומן האישי רואים רק פנוי/תפוס - בלי כותרות ובלי משתתפים.</p>`}
    </div>`;
}

/* ---------- היומן ----------
   הפגישות שלה (csm_agenda, ‏staff_id = היא), שבועיים מ-csmAgendaFrom, ולצדן מי
   שמועד הקשר שלו/ה בצנרת נופל בטווח ואין לו/ה פגישה. פגישה עם מי שעוד "נרשם/ה"
   מעבירה ל"נקבעה פגישה" (טריגר במסד). התזכורת יוצאת מ-csm_notify_run. */
const CSM_AG_KIND = { first_win:'פגישת הצלחה ראשונה', followup:'פגישת מעקב', call:'שיחה',
  office_visit:'ביקור במשרד', training:'הדרכה', other:'פגישה' };
const CSM_AG_STATUS = { scheduled:'מתוכננת', done:'התקיימה', cancelled:'בוטלה', no_show:'לא הגיע/ה' };
const CSM_AG_DAYS = 14;
let csmAgenda = [];
let csmAgendaFrom = null;      // YYYY-MM-DD בשעון ישראל
let csmAgendaEdit = null;      // null | 'new' | id
let csmAgendaPreset = null;    // agent_id לטופס חדש (מהכרטיס בצנרת)

/* "הוספה ליומן Google": קישור תבנית - בלי OAuth ובלי גישה ליומן שלה. אותו
   מבנה של gcalTemplateUrl ב-csm-tools.ts. */
function csmGcalUrl(e, agent){
  const fmt = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(e.starts_at).getTime();
  const details = [agent ? 'עם ' + (agent.display_name || '') + (agent.agency_name ? ' (' + agent.agency_name + ')' : '') : '',
    agent && agent.phone ? 'טלפון: ' + agent.phone : '', e.meeting_url || '', e.notes || ''].filter(Boolean).join('\n');
  const q = new URLSearchParams({ action:'TEMPLATE', text: e.title || CSM_AG_KIND[e.kind] || 'פגישה',
    dates: fmt(start) + '/' + fmt(start + (e.duration_minutes || 45) * 60000), ctz:CSM_TZ });
  if (details) q.set('details', details.slice(0, 1200));
  if (e.location || e.meeting_url) q.set('location', e.location || e.meeting_url);
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

let csmAgendaTick = null;
async function csmLoadAgenda(){
  const host = document.getElementById('csmBody');
  if (!csmAgendaFrom) csmAgendaFrom = csmIlDate(Date.now());
  const fromIso = csmIlToIso(csmAgendaFrom, '00:00');
  const toIso = new Date(new Date(fromIso).getTime() + CSM_AG_DAYS * 86400000).toISOString();
  const staffId = csmCtx().staffId;
  const [{ data, error }] = await Promise.all([
    sb.from('csm_agenda').select('*').eq('staff_id', staffId)
      .gte('starts_at', fromIso).lt('starts_at', toIso).order('starts_at').limit(300),
    csmLoadProfile(),
    csmLoadGcal(),
  ]);
  if (csmTab !== 'agenda') return;
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  csmAgenda = data || [];
  host.innerHTML = csmAgendaHtml(toIso);
  // "התקיימה" ו"לא הגיע/ה" מופיעים משעת הפגישה: מציירים שוב כשהפגישה הבאה מתחילה (עד 12 שעות קדימה)
  clearTimeout(csmAgendaTick);
  const next = csmAgenda.filter(e => e.status === 'scheduled').map(e => Date.parse(e.starts_at)).filter(t => t > Date.now()).sort((a, b) => a - b)[0];
  if (next && next - Date.now() < 12 * 3600000) csmAgendaTick = setTimeout(() => { if (csmTab === 'agenda' && !csmAgendaEdit) host.innerHTML = csmAgendaHtml(toIso); }, next - Date.now() + 1000);
  if (csmAgendaEdit){ const f = document.getElementById('csmAgendaForm'); if (f) f.scrollIntoView({ block:'start' }); }
}

function csmAgendaHtml(toIso){
  const byAgent = Object.fromEntries(csmRows.map(r => [r.agent_id, r]));
  const days = new Map();
  csmAgenda.forEach(e => {
    const d = csmIlDate(new Date(e.starts_at).getTime());
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(e);
  });
  const booked = new Set(csmAgenda.filter(e => e.status === 'scheduled' && e.agent_id).map(e => e.agent_id));
  const due = csmRows.filter(r => r.next_followup_at && r.stage !== 'champion' && !booked.has(r.agent_id)
    && new Date(r.next_followup_at).getTime() < new Date(toIso).getTime())
    .sort((a, b) => new Date(a.next_followup_at) - new Date(b.next_followup_at)).slice(0, 30);
  const today = csmIlDate(Date.now());
  const ev = e => {
    const a = e.agent_id ? byAgent[e.agent_id] : null;
    const ms = new Date(e.starts_at).getTime();
    const live = e.status === 'scheduled';
    // "התקיימה" ו"לא הגיע/ה" רק משעת הפגישה: לפניה הם רק עוד שני כפתורים בשורה
    const started = ms <= Date.now();
    return `<article class="csm-ev${live ? '' : ' is-closed'}">
      <div class="csm-ev-time">${escapeHtml(csmIlTime(ms))}<small>${e.duration_minutes || 45} דק'</small></div>
      <div class="csm-ev-main">
        <div class="csm-fb-head"><strong>${escapeHtml(e.title || CSM_AG_KIND[e.kind] || 'פגישה')}</strong>
          <span class="csm-tag ${e.status === 'done' ? 'seen' : live ? '' : 'rec'}">${escapeHtml(CSM_AG_STATUS[e.status] || e.status)}</span></div>
        <div class="csm-card-meta">${escapeHtml(CSM_AG_KIND[e.kind] || '')}${a ? ' · ' + escapeHtml(a.display_name || '') + (a.agency_name ? ' · ' + escapeHtml(a.agency_name) : '') : ''}${e.location ? ' · ' + escapeHtml(e.location) : ''}</div>
        ${e.notes ? `<p class="csm-fb-desc">${escapeHtml(e.notes)}</p>` : ''}
        <div class="csm-card-actions">
          ${e.meeting_url && live ? `<a class="btn btn-gold" href="${escapeHtml(e.meeting_url)}" target="_blank" rel="noopener noreferrer" aria-label="כניסה לפגישה (נפתח בלשונית חדשה)">כניסה לפגישה</a>` : ''}
          ${live ? csmPhoneBtns(a) : ''}
          ${csmGcalOn() && e.google_sync_state === 'error' ? `<span class="csm-tag rec" title="${escapeHtml(e.google_sync_error || '')}">לא עבר ל-Google</span>` : ''}
          ${csmGcalOn() && e.google_sync_state === 'synced' && live ? '<span class="csm-tag seen">ביומן Google</span>' : ''}
          ${live && started ? `<button type="button" class="btn btn-ghost" data-csm-ev-status="${escapeHtml(e.id)}" data-status="done">התקיימה</button>` : ''}
          ${e.status === 'done' && a ? `<button type="button" class="btn btn-gold" data-csm-session="${escapeHtml(a.agent_id)}">רישום הפגישה</button>` : ''}
          ${!live ? `<button type="button" class="btn btn-ghost" data-csm-ev-status="${escapeHtml(e.id)}" data-status="scheduled">החזרה ליומן</button>` : ''}
          <details class="csm-call-menu csm-more-menu"><summary class="btn btn-ghost btn-icon" aria-label="עוד פעולות לפגישה">⋯</summary>
            <div class="csm-menu-panel">
              <button type="button" class="csm-menu-item" data-csm-ev-edit="${escapeHtml(e.id)}"><b>עריכה</b></button>
              ${live && !csmGcalOn() ? `<a class="csm-menu-item" href="${escapeHtml(csmGcalUrl(e, a))}" target="_blank" rel="noopener noreferrer"><b>הוספה ליומן Google</b><small>נפתח בלשונית חדשה</small></a>` : ''}
              ${live && started ? `<button type="button" class="csm-menu-item" data-csm-ev-status="${escapeHtml(e.id)}" data-status="no_show"><b>לא הגיע/ה</b></button>` : ''}
              ${live ? `<button type="button" class="csm-menu-item" data-csm-ev-status="${escapeHtml(e.id)}" data-status="cancelled"><b>ביטול הפגישה</b></button>` : ''}
            </div></details>
        </div>
      </div>
    </article>`;
  };
  const list = [...days.entries()].map(([d, evs]) => `<section class="csm-day${d === today ? ' is-today' : ''}">
      <h4>${escapeHtml(csmIlDayLabel(d))} <span class="csm-count">${evs.filter(e => e.status === 'scheduled').length}</span></h4>${evs.map(ev).join('')}</section>`).join('');
  return `<div class="csm-toolbar csm-ag-nav">
      <button type="button" class="btn btn-ghost" data-csm-ag-move="-7" aria-label="שבוע קודם">→</button>
      <button type="button" class="btn btn-ghost" data-csm-ag-move="0">היום</button>
      <button type="button" class="btn btn-ghost" data-csm-ag-move="7" aria-label="שבוע הבא">←</button>
      <span class="csm-hint">${escapeHtml(csmIlDayLabel(csmAgendaFrom))} ועד שבועיים</span>
    </div>
    ${csmAgendaEdit ? csmAgendaFormHtml() : ''}
    ${list || '<div class="empty-state">אין פגישות בטווח הזה.</div>'}
    ${due.length ? `<h4 class="csm-sub">מועד קשר בלי פגישה (${due.length})</h4>
      ${due.map(r => `<div class="csm-staff-row"><div><strong>${escapeHtml(r.display_name || 'ללא שם')}</strong>
        <div class="csm-card-meta">${escapeHtml(r.agency_name || '')} · ${escapeHtml(csmIlDayLabel(csmIlDate(new Date(r.next_followup_at).getTime())))}${new Date(r.next_followup_at) < Date.now() ? ' · <strong class="csm-risk-txt">עבר</strong>' : ''}</div></div>
        <div class="csm-staff-btns">${r.phone ? `<a class="btn btn-call btn-icon" href="tel:${escapeHtml(r.phone)}" aria-label="התקשרות ל${escapeHtml(r.display_name || 'סוכן/ת')}">${CSM_PHONE_SVG}</a>` : ''}
          <button type="button" class="btn btn-ghost" data-csm-ev-new="${escapeHtml(r.agent_id)}">קביעת פגישה</button></div></div>`).join('')}` : ''}
    <p class="csm-hint">התזכורת לפני כל פגישה יוצאת בפעמון ובוואטסאפ (כמה דקות לפני - בהגדרות). אפשר גם לבקש מגבריאלה: "תקבעי לי פגישה עם יוסי ביום שלישי ב-10:00".
      ${csmGcalOn() ? 'הפגישות עוברות לבד ליומן Google שלך.' : '<button type="button" class="btn btn-ghost btn-sm" data-csm-tab="settings">חיבור ליומן Google</button>'}</p>`;
}

function csmAgendaFormHtml(){
  const e = csmAgendaEdit === 'new' ? null : csmAgenda.find(x => x.id === csmAgendaEdit);
  const p = csmProfile || {};
  const ms = e ? new Date(e.starts_at).getTime() : null;
  const agentId = e ? e.agent_id : csmAgendaPreset;
  const kind = e ? e.kind : (agentId ? ((csmRows.find(r => r.agent_id === agentId) || {}).sessions ? 'followup' : 'first_win') : 'followup');
  const rem = e && e.reminder_minutes != null ? String(e.reminder_minutes) : '';
  const remOpts = [['', 'ברירת המחדל שלי (' + (p.reminder_minutes != null ? p.reminder_minutes + ' דק\')' : '30 דק\')')],
    ['0', 'בלי תזכורת'], ['10', '10 דקות לפני'], ['30', '30 דקות לפני'], ['60', 'שעה לפני'], ['120', 'שעתיים לפני'], ['1440', 'יום לפני']];
  return `<form class="csm-form" id="csmAgendaForm">
    <h4 class="csm-sub" style="margin-top:0">${e ? 'עריכת פגישה' : 'פגישה חדשה'}</h4>
    <div class="csm-fb-row">
      <div class="field"><label for="csmAgAgent">עם מי</label><select id="csmAgAgent"><option value="">בלי סוכן/ת (הדרכה, משרד חדש)</option>${csmAgentOptions().replace(`value="${escapeHtml(agentId || '')}"`, `value="${escapeHtml(agentId || '')}" selected`)}</select></div>
      <div class="field"><label for="csmAgKind">סוג</label><select id="csmAgKind">${Object.entries(CSM_AG_KIND).map(([k, l]) => `<option value="${k}"${k === kind ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>
    </div>
    <div class="csm-fb-row">
      <div class="field"><label for="csmAgDate">תאריך</label><input type="date" id="csmAgDate" required value="${escapeHtml(ms ? csmIlDate(ms) : csmIlDate(Date.now() + 86400000))}"></div>
      <div class="field"><label for="csmAgTime">שעה</label><input type="time" id="csmAgTime" required value="${escapeHtml(ms ? csmIlTime(ms) : '10:00')}"></div>
      <div class="field"><label for="csmAgDur">אורך (דקות)</label><input type="number" id="csmAgDur" min="5" max="600" step="5" value="${escapeHtml(String(e ? e.duration_minutes : (p.meeting_minutes || 45)))}"></div>
    </div>
    <div class="field"><label for="csmAgTitle">כותרת (לא חובה)</label><input type="text" id="csmAgTitle" maxlength="200" value="${escapeHtml(e ? e.title || '' : '')}" placeholder="ריק = לפי הסוג והשם"></div>
    <div class="csm-fb-row">
      <div class="field"><label for="csmAgLoc">איפה</label><input type="text" id="csmAgLoc" maxlength="300" value="${escapeHtml(e ? e.location || '' : '')}" placeholder="כתובת המשרד, טלפון, זום"></div>
      <div class="field"><label for="csmAgUrl">קישור לפגישה</label><input type="url" id="csmAgUrl" dir="ltr" maxlength="500" value="${escapeHtml(e ? e.meeting_url || '' : (p.meeting_link || ''))}" placeholder="https://"></div>
    </div>
    <div class="field"><label for="csmAgRem">תזכורת</label><select id="csmAgRem">${remOpts.map(([v, l]) => `<option value="${v}"${v === rem ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>
    <div class="field"><label for="csmAgNotes">הערות</label><textarea id="csmAgNotes" rows="2" maxlength="4000">${escapeHtml(e ? e.notes || '' : '')}</textarea></div>
    <div class="csm-card-actions">
      <button type="submit" class="btn btn-gold">${e ? 'שמירת השינויים' : 'קביעת הפגישה'}</button>
      <button type="button" class="btn btn-ghost" data-csm-ev-cancel>ביטול</button>
      ${e ? `<button type="button" class="btn btn-ghost" data-csm-ev-del="${escapeHtml(e.id)}">מחיקה</button>` : ''}
    </div>
  </form>`;
}

async function csmSaveAgenda(){
  const v = id => (document.getElementById(id).value || '').trim();
  const iso = csmIlToIso(v('csmAgDate'), v('csmAgTime'));
  if (!iso) throw { message:'צריך תאריך ושעה.' };
  const editing = csmAgendaEdit !== 'new' ? csmAgenda.find(x => x.id === csmAgendaEdit) : null;
  if (!editing && new Date(iso).getTime() < Date.now() - 5 * 60000) throw { message:'המועד כבר עבר. כדאי לבחור יום ושעה בעתיד.' };
  const url = v('csmAgUrl');
  if (url && !/^https?:\/\//i.test(url)) throw { message:'הקישור לפגישה צריך להתחיל ב-https://' };
  const agentId = v('csmAgAgent') || null;
  const kind = v('csmAgKind');
  const agent = agentId ? csmRows.find(r => r.agent_id === agentId) : null;
  const row = {
    agent_id: agentId, kind,
    title: v('csmAgTitle') || (CSM_AG_KIND[kind] + (agent && agent.display_name ? ' - ' + agent.display_name : '')),
    starts_at: iso,
    duration_minutes: Math.min(600, Math.max(5, Number(v('csmAgDur')) || 45)),
    location: v('csmAgLoc') || null, meeting_url: url || null,
    reminder_minutes: v('csmAgRem') === '' ? null : Number(v('csmAgRem')),
    notes: v('csmAgNotes') || null,
  };
  const { error } = editing
    ? await sb.from('csm_agenda').update(row).eq('id', editing.id)
    : await sb.from('csm_agenda').insert(Object.assign({ staff_id: csmCtx().staffId }, row));
  if (error) throw error;
  csmAgendaEdit = null;
  csmAgendaPreset = null;
  // פגישה מחוץ לטווח המוצג - הטווח זז אליה, כדי שתראה מה נשמר
  const day = csmIlDate(new Date(iso).getTime());
  const end = csmIlDate(new Date(csmIlToIso(csmAgendaFrom, '00:00')).getTime() + CSM_AG_DAYS * 86400000);
  if (day < csmAgendaFrom || day >= end) csmAgendaFrom = day;
  showToast(editing ? 'הפגישה עודכנה' : 'הפגישה נקבעה. התזכורת תגיע לפניה.');
}

/* ---------- ההתראות ----------
   הפעמון שלה (csm_notifications, נקראת רק שלה ב-RLS). נכתבות במסד בלבד -
   csm_notify_run ו-csm_calls_notify - ונשלחות לוואטסאפ לפי ההגדרות. */
const CSM_NOTIF_KIND = { new_agent:'סוכן/ת חדש/ה', at_risk:'5 ימים בלי גבריאלה', meeting_reminder:'תזכורת לפגישה',
  call_ready:'שיחות והקלטות', daily_digest:'סיכום הבוקר', mentor_tip:'עצה מהמנטור' };
/* שורת "המנטור:" על כל סוג - אותו נוסח של CSM_KIND_TIPS ב-whatsapp-webhook/csm-tips.ts,
   שיוצא בוואטסאפ (office_coach_test מוודא ששתי הרשימות זהות). */
const CSM_NOTIF_TIP = {
  new_agent: 'הימים הראשונים אחרי ההרשמה הם החלון. שיחה קצרה היום וקביעת פגישת הצלחה ראשונה עדיפות על הודעה ארוכה.',
  at_risk: 'בלי אשמה ובלי "למה לא". פעולה אחת קטנה עם פקודה מוכנה לגבריאלה, ושאלה שקל לענות עליה בכן או לא.',
  meeting_reminder: 'לצאת מהפגישה עם פעולה אחת שבוצעה בגבריאלה בזמן הפגישה, יעד שבועי אחד ומועד קשר.',
  call_ready: 'ההודעה המוצעת עובדת הכי טוב באותו יום, כשהשיחה עוד טרייה.',
};
const CSM_NOTIF_ICON = { new_agent:'🆕', at_risk:'⚠', meeting_reminder:'⏰', call_ready:'🎙', daily_digest:'☀', mentor_tip:'💡' };
let csmNotifs = [];
let csmUnread = 0;
let csmUnreadTimer = null;

function csmPaintUnread(){
  const b = document.getElementById('csmBellCount');
  if (b){ b.textContent = csmUnread > 99 ? '99+' : String(csmUnread); b.hidden = !csmUnread; }
  // ב-csm.html המספר בתגית שבתוך כפתור הניווט; ב-CRM - בטקסט הכפתור
  const t = document.querySelector('[data-csm-tab="notifications"]');
  const c = t && t.querySelector('.csm-nav-count');
  if (c){ c.textContent = csmUnread > 99 ? '99+' : String(csmUnread); c.hidden = !csmUnread; }
  else if (t) t.textContent = 'התראות' + (csmUnread ? ' (' + csmUnread + ')' : '');
}

async function csmRefreshUnread(){
  if (!csmCtx().isStaff) return;
  const { count, error } = await sb.from('csm_notifications').select('id', { count:'exact', head:true })
    .eq('staff_id', csmCtx().staffId).is('read_at', null);
  if (!error){ csmUnread = count || 0; csmPaintUnread(); }
  clearTimeout(csmUnreadTimer);
  csmUnreadTimer = setTimeout(csmRefreshUnread, 60000);
}

async function csmLoadNotifs(){
  const host = document.getElementById('csmBody');
  const { data, error } = await sb.from('csm_notifications')
    .select('id,kind,title,body,agent_id,call_id,event_id,read_at,wa_state,wa_error,created_at')
    .eq('staff_id', csmCtx().staffId).order('created_at', { ascending:false }).limit(80);
  if (csmTab !== 'notifications') return;
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  csmNotifs = data || [];
  csmUnread = csmNotifs.filter(n => !n.read_at).length;
  csmPaintUnread();
  const wa = n => n.wa_state === 'sent' ? 'נשלחה בוואטסאפ' : n.wa_state === 'failed' ? 'לא נשלחה בוואטסאפ' : n.wa_state === 'pending' ? 'ממתינה לוואטסאפ (שעות שקט)' : '';
  host.innerHTML = `<div class="csm-toolbar">
      <span class="csm-hint" style="flex:1">${csmUnread ? csmUnread + ' שלא נקראו' : 'הכול נקרא'}</span>
      ${csmUnread ? '<button type="button" class="btn btn-ghost" data-csm-notif-all>סימון הכול כנקרא</button>' : ''}
      <button type="button" class="btn btn-ghost" data-csm-tab="settings">מה מקבלים ואיך</button>
    </div>
    ${csmNotifs.map(n => `<article class="csm-notif${n.read_at ? '' : ' is-unread'}">
      <div class="csm-fb-head"><strong>${CSM_NOTIF_ICON[n.kind] || '•'} ${escapeHtml(n.title)}</strong>
        <span class="csm-card-meta">${escapeHtml(new Date(n.created_at).toLocaleString('he-IL', { timeZone:CSM_TZ, day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit' }))}</span></div>
      ${n.body ? `<p class="csm-fb-desc">${escapeHtml(n.body)}</p>` : ''}
      ${CSM_NOTIF_TIP[n.kind] ? `<p class="csm-hint csm-notif-tip">💡 המנטור: ${escapeHtml(CSM_NOTIF_TIP[n.kind])}</p>` : ''}
      <div class="csm-card-actions">
        ${n.kind === 'mentor_tip' ? '<button type="button" class="btn btn-ghost" data-csm-tab="mentor">שאלת המשך למנטור</button>' : ''}
        ${n.event_id ? `<button type="button" class="btn btn-ghost" data-csm-notif-go="agenda" data-id="${escapeHtml(n.id)}">ליומן</button>` : ''}
        ${n.call_id ? `<button type="button" class="btn btn-ghost" data-csm-notif-go="calls" data-call="${escapeHtml(n.call_id)}" data-id="${escapeHtml(n.id)}">להקלטה</button>` : ''}
        ${n.agent_id && !n.event_id ? `<button type="button" class="btn btn-ghost" data-csm-notif-go="pipeline" data-agent="${escapeHtml(n.agent_id)}" data-id="${escapeHtml(n.id)}">לכרטיס</button>
          <button type="button" class="btn btn-ghost" data-csm-ev-new="${escapeHtml(n.agent_id)}" data-id="${escapeHtml(n.id)}">קביעת פגישה</button>` : ''}
        ${!n.read_at ? `<button type="button" class="btn btn-ghost" data-csm-notif-read="${escapeHtml(n.id)}">נקרא</button>` : ''}
        ${wa(n) ? `<span class="csm-card-meta">${escapeHtml(wa(n))}</span>` : ''}
      </div>
    </article>`).join('') || '<div class="empty-state">עוד אין התראות. כאן יופיעו תזכורות לפגישות, סוכנים חדשים, מי שעבר/ה 5 ימים בלי גבריאלה וסיכום הבוקר.</div>'}`;
}

async function csmMarkRead(ids){
  const { error } = await sb.rpc('csm_notifications_read', { p_ids: ids || null });
  if (error){ showToast('לא נשמר: ' + heErr(error)); return; }
  csmNotifs.forEach(n => { if (!ids || ids.includes(n.id)) n.read_at = n.read_at || new Date().toISOString(); });
  csmUnread = csmNotifs.filter(n => !n.read_at).length;
  csmPaintUnread();
}

/* ---------- ההגדרות ----------
   csm_profile_save: שם, נייד (לגבריאלה - נדחה אם הוא של סוכן/ת), ההתראות, סיכום
   הבוקר, ימי עבודה, שעות שקט, ברירות המחדל של היומן וקישור קבוע לפגישות. המייל
   נעול: הוא מפתח ההזמנה. */
const CSM_PROFILE_ERR = {
  bad_name:'צריך שם.', bad_phone:'הנייד אינו תקין.',
  phone_is_agent:'הנייד הזה רשום לסוכן/ת במערכת. גבריאלה מזהה סוכנים קודם, ולכן צריך נייד אחר.',
  phone_taken:'הנייד הזה כבר רשום לאשת צוות אחרת.', bad_time:'שעה צריכה להיות בפורמט 08:30.',
  bad_minutes:'מספר הדקות מחוץ לטווח.', bad_link:'הקישור הקבוע צריך להתחיל ב-https://', bad_days:'ימי העבודה אינם תקינים.',
};
const CSM_DOW = ['א\'', 'ב\'', 'ג\'', 'ד\'', 'ה\'', 'ו\'', 'ש\''];

async function csmLoadSettings(){
  const host = document.getElementById('csmBody');
  const [p, , lineRes] = await Promise.all([csmLoadProfile(true), csmLoadGcal(),
    sb.from('csm_phone_lines').select('twilio_number,forward_to').eq('staff_id', csmCtx().staffId).eq('active', true).maybeSingle()]);
  if (csmTab !== 'settings') return;
  const line = lineRes && lineRes.data;
  if (!p){ host.innerHTML = '<div class="empty-state">לא הצלחנו לטעון את ההגדרות. כדאי לרענן.</div>'; return; }
  const off = new Set(p.notify_off || []);
  const days = new Set((p.work_days || []).map(Number));
  host.innerHTML = `<form class="csm-form" id="csmSettingsForm">
    <h4 class="csm-sub" style="margin-top:0">הפרופיל</h4>
    <div class="csm-fb-row">
      <div class="field"><label for="csmPfName">שם</label><input type="text" id="csmPfName" maxlength="120" required value="${escapeHtml(p.display_name || '')}"></div>
      <div class="field"><label for="csmPfPhone">נייד (לגבריאלה)</label><input type="tel" id="csmPfPhone" dir="ltr" required value="${escapeHtml(p.phone || '')}"></div>
      <div class="field"><label for="csmPfEmail">מייל (הכניסה עם Google)</label><input type="email" id="csmPfEmail" dir="ltr" readonly value="${escapeHtml(p.email || '')}" title="המייל הוא מפתח ההזמנה. לשינוי - לפנות לתומר"></div>
    </div>
    <p class="csm-hint">גבריאלה מזהה אותך לפי הנייד. אחרי שינוי - לכתוב לה מהנייד החדש.</p>
    ${line ? `<p class="csm-staff-line">📞 המספר הווירטואלי שלך: <strong dir="ltr">${escapeHtml(csmLocalPhone(line.twilio_number))}</strong>.
      שיחות אליו מגיעות ל${line.forward_to ? '<span dir="ltr">' + escapeHtml(csmLocalPhone(line.forward_to)) + '</span>' : 'נייד שלך'} ומוקלטות, והסיכום וההקלטה מגיעים אלייך בוואטסאפ וביומן השיחות. כדאי לתת אותו לסוכנים במקום הנייד.</p>`
      : '<p class="csm-hint">אין לך עדיין מספר וירטואלי. עם מספר כזה כל שיחה מסוכן/ת מוקלטת, ואת מקבלת סיכום והקלטה בוואטסאפ - לבקש מתומר.</p>'}

    <h4 class="csm-sub">התראות</h4>
    <label class="csm-opt"><input type="checkbox" id="csmPfWa"${p.notify_whatsapp ? ' checked' : ''}> <span>לשלוח לי גם בוואטסאפ (מגבריאלה). בלי הסימון - בפעמון כאן בלבד</span></label>
    <fieldset class="csm-q"><legend>מה לקבל</legend>
      ${Object.entries(CSM_NOTIF_KIND).map(([k, l]) => `<label class="csm-opt"><input type="checkbox" data-csm-pf-kind="${k}"${off.has(k) ? '' : ' checked'}> <span>${CSM_NOTIF_ICON[k]} ${escapeHtml(l)}${k === 'daily_digest' ? ' - פגישות היום, למי לחזור, כמה בסיכון ומי נרשם/ה' : k === 'at_risk' ? ' - ביום שבו הסוכן/ת עובר/ת את הסף' : k === 'call_ready' ? ' - סיכום והקלטה של כל שיחה למספר הווירטואלי, שיחה שלא נענתה ותזכורת לחזור אליה, והקלטה שהעלית' : k === 'mentor_tip' ? ' - כל בוקר עבודה, בשעת סיכום הבוקר: שלוש עצות מהתיק - עם מי להתחיל ומה לומר' : ''}</span></label>`).join('')}
    </fieldset>
    <div class="field csm-narrow"><label for="csmPfDigest">שעת סיכום הבוקר</label><input type="time" id="csmPfDigest" value="${escapeHtml(p.digest_time || '08:30')}"></div>
    <fieldset class="csm-q"><legend>שעות שקט (בלי וואטסאפ)</legend>
      <div class="csm-quiet"><label for="csmPfQf">מ-</label><input type="time" id="csmPfQf" value="${escapeHtml(p.quiet_from || '21:00')}">
        <label for="csmPfQt">עד</label><input type="time" id="csmPfQt" value="${escapeHtml(p.quiet_to || '08:00')}"></div>
    </fieldset>
    <fieldset class="csm-q"><legend>ימי עבודה (סיכום הבוקר יוצא רק בהם)</legend>
      <div class="csm-days">${CSM_DOW.map((l, i) => `<label class="csm-day-tgl"><input type="checkbox" data-csm-pf-day="${i}"${days.has(i) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
    </fieldset>
    <p class="csm-hint">בשעות השקט ההתראות מחכות ויוצאות בבוקר. תזכורת לפגישה שלך יוצאת גם בהן.
      ${p.whatsapp_window_open ? '' : ` גבריאלה יכולה לכתוב לך חופשי רק 24 שעות אחרי ההודעה האחרונה שלך, ואחר כך - בהודעת תבנית קצרה. <a href="https://wa.me/${escapeHtml(ASSISTANT_WA_NUMBER)}?text=${encodeURIComponent('שלום גבריאלה')}" target="_blank" rel="noopener noreferrer" data-bot>לכתוב לגבריאלה עכשיו</a>`}</p>

    <h4 class="csm-sub">היומן</h4>
    <div class="csm-fb-row">
      <div class="field"><label for="csmPfDur">אורך פגישה (דקות)</label><input type="number" id="csmPfDur" min="10" max="240" step="5" value="${escapeHtml(String(p.meeting_minutes || 45))}"></div>
      <div class="field"><label for="csmPfRem">תזכורת (דקות לפני, 0 = בלי)</label><input type="number" id="csmPfRem" min="0" max="1440" step="5" value="${escapeHtml(String(p.reminder_minutes != null ? p.reminder_minutes : 30))}"></div>
    </div>
    <div class="field"><label for="csmPfLink">קישור קבוע לפגישות וידאו (Zoom / Meet)</label><input type="url" id="csmPfLink" dir="ltr" maxlength="500" value="${escapeHtml(p.meeting_link || '')}" placeholder="https://"></div>
    <button type="submit" class="btn btn-gold">שמירה</button>
  </form>
  <div class="csm-form">${csmGcalHtml()}</div>
  <p class="csm-hint">הכול אפשר גם דרך גבריאלה: "תכבי לי את סיכום הבוקר", "תזכורת שעה לפני כל פגישה", "מה ההגדרות שלי?".</p>`;
}

async function csmSaveSettings(){
  const v = id => (document.getElementById(id).value || '').trim();
  const body = document.getElementById('csmBody');
  const p = {
    display_name: v('csmPfName'), phone: v('csmPfPhone'),
    notify_whatsapp: document.getElementById('csmPfWa').checked,
    notify_off: [...body.querySelectorAll('[data-csm-pf-kind]')].filter(i => !i.checked).map(i => i.dataset.csmPfKind),
    digest_time: v('csmPfDigest'), quiet_from: v('csmPfQf'), quiet_to: v('csmPfQt'),
    work_days: [...body.querySelectorAll('[data-csm-pf-day]')].filter(i => i.checked).map(i => Number(i.dataset.csmPfDay)),
    meeting_minutes: Number(v('csmPfDur')), reminder_minutes: Number(v('csmPfRem')), meeting_link: v('csmPfLink'),
  };
  if (csmProfile && p.phone === (csmProfile.phone || '')) delete p.phone;
  const { data, error } = await sb.rpc('csm_profile_save', { p });
  if (error) throw error;
  if (data && data.error){ showToast(CSM_PROFILE_ERR[data.error] || 'לא נשמר.'); return; }
  csmProfile = data.profile;
  const who = document.getElementById('csmWho');
  if (who && csmProfile && csmProfile.display_name) who.textContent = csmProfile.display_name;
  showToast('ההגדרות נשמרו');
}

// ?tab= מהקישור בהתראה בוואטסאפ (csm-page.js)
/* חיוג מוקלט: סוכן/ת (agent_id), ליד (prospect_id) או מספר חופשי (phone). אותה פונקציה, אותו אישור */
let csmDialWatch = null;
function csmWatchNewCall(since, tries){
  clearTimeout(csmDialWatch);
  if ((tries || 0) >= 20) return;
  csmDialWatch = setTimeout(async () => {
    if (csmTab !== 'calls') return;
    await csmLoadCalls();
    if (!csmCalls.some(c => Date.parse(c.created_at) >= since - 5000)) csmWatchNewCall(since, (tries || 0) + 1);
  }, 60000);
}
async function csmStartC2c(btn, body, name){
  if (!confirm('המערכת תצלצל קודם אלייך, ואחרי שתעני תחבר אותך ל' + name + '. השיחה מוקלטת ומנותחת, ואין הודעת הקלטה לצד השני - באחריותך לומר לו/ה שהשיחה מוקלטת. להמשיך?')) return;
  btn.disabled = true;
  const r = await csmTwilio('csm-click2call', body);
  // שגיאה משאירה את התפריט או את טופס החיוג פתוח, כדי לתקן את המספר ולנסות שוב
  if (r.error){ btn.disabled = false; showToast(CSM_C2C_ERR[r.error] || CSM_LINE_ERR[r.error] || 'לא יצאה שיחה: ' + heErr({ code:r.error, message:r.error })); return; }
  const menu = btn.closest('details'); if (menu) menu.removeAttribute('open');
  if (btn.closest('#csmDialPanel')) csmSetDialPanel(false);
  showToast('מצלצלים אלייך עכשיו. אחרי שתעני תחובר/י ל' + name + '. ההקלטה והסיכום יגיעו ליומן השיחות.');
  if (r.prospect_id && !csmProspects.some(x => x.id === r.prospect_id)) { csmProspLoaded = false; if (csmTab === 'prospects') csmRender(); }   // ליד חדש מהחיוג - ייטען מחדש
  if (body.phone) ['csmDialPhone', 'csmDialName'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  // מיומן השיחות: השורה נכתבת כשהשיחה נגמרת (לא נענתה - מיד, נענתה - עם ההקלטה), ולכן בודקים כל דקה
  // עד שמופיעה שיחה חדשה, ולכל היותר 20 דקות. חיוג נוסף מחליף את הבדיקה של הקודם
  if (csmTab === 'calls') csmWatchNewCall(Date.now());
  setTimeout(() => { btn.disabled = false; }, 15000);
}

/* ---------- לידים ידניים (csm_prospects) ----------
   מי שהצוות פוגשת לפני שנרשם/ה. נכתב רק ב-csm_prospect_save; מספר חופשי שחויג נקלט כליד. */
const CSM_PROSPECT_STATUS = [['new', 'חדש'], ['contacted', 'נוצר קשר'], ['meeting', 'נקבעה פגישה'], ['joined', 'הצטרף/ה'], ['dropped', 'לא רלוונטי']];
const CSM_PROSPECT_ERR = {
  invalid_name:'צריך שם', invalid_phone:'מספר הטלפון אינו תקין. אפשר נייד, קו קבוע או 07x ישראלי.',
  invalid_email:'כתובת המייל אינה תקינה', invalid_status:'שלב לא תקין', too_long:'אחד השדות ארוך מדי',
  phone_taken:'המספר הזה כבר רשום אצל ליד אחר', phone_is_agent:'המספר הזה שייך לסוכן/ת שכבר במערכת, ואפשר למצוא אותו/ה בצנרת',
  phone_is_staff:'המספר הזה שייך לצוות ההטמעה', not_found:'הליד לא נמצא'
};
/* תשובת RPC שמחזירה {error} בלי לזרוק: הודעה בעברית, או '' כשהצליח */
function csmRpcErr(error, data, map){
  if (error) return heErr(error);
  return data && data.error ? (map[data.error] || data.error) : '';
}
let csmProspects = [];
let csmProspLoaded = false;   // נטען פעם אחת; סינון, עריכה ומחיקה לא שואבים מחדש
let csmProspFilter = 'open';   // open | joined | dropped | all
let csmProspEdit = null;       // null | 'new' | מזהה

async function csmLoadProspects(){
  const { data, error } = await sb.from('csm_prospects').select('*').order('created_at', { ascending:false }).limit(500);
  if (csmTab !== 'prospects') return;
  const host = document.getElementById('csmBody');
  if (error){ host.innerHTML = '<div class="empty-state">' + escapeHtml(heErr(error)) + '</div>'; return; }
  csmProspects = data || [];
  csmProspLoaded = true;
  host.innerHTML = csmProspectsHtml();
}

function csmProspCallMenu(p){
  if (!p.phone_e164) return '';
  const who = escapeHtml(p.name || csmLocalPhone(p.phone_e164));
  const rec = csmCtx().isStaff
    ? `<button type="button" class="csm-menu-item" data-csm-c2c-prospect="${escapeHtml(p.id)}" data-name="${who}"><b>מוקלט, דרך המספר של ההטמעה</b><small>מצלצל אלייך ואז מחבר. ההקלטה והסיכום יגיעו ליומן השיחות</small></button>` : '';
  if (!rec) return `<a class="btn btn-call" href="tel:+${escapeHtml(p.phone_e164)}" aria-label="התקשרות ל${who}">${CSM_PHONE_SVG} התקשרות</a>`;
  return `<details class="csm-call-menu"><summary class="btn btn-call" aria-label="התקשרות ל${who}, יש שתי אפשרויות">${CSM_PHONE_SVG} התקשרות ▾</summary>
    <div class="csm-menu-panel">
      <a class="csm-menu-item" href="tel:+${escapeHtml(p.phone_e164)}"><b>מהנייד שלי</b><small>חיוג רגיל, בלי הקלטה</small></a>
      ${rec}
    </div></details>`;
}

function csmProspectCardHtml(p){
  const label = (CSM_PROSPECT_STATUS.find(x => x[0] === p.status) || [])[1] || p.status;
  const who = escapeHtml(p.name || csmLocalPhone(p.phone_e164) || 'ליד');
  return `<article class="csm-card" data-prospect="${escapeHtml(p.id)}">
    <div class="csm-card-head">
      <span class="csm-av" aria-hidden="true">${escapeHtml(csmInitials(p.name || ''))}</span>
      <div class="csm-card-id"><strong>${who}</strong>
        <div class="csm-card-meta">${escapeHtml(p.office || '')}${p.office ? ' · ' : ''}נוסף ${escapeHtml(csmFmtDate(p.created_at))}${p.source === 'dial' ? ' · מחיוג' : ''}</div></div>
      <span class="csm-tag">${escapeHtml(label)}</span>
    </div>
    <div class="csm-stats">
      ${p.phone_e164 ? `<span dir="ltr">📞 ${escapeHtml(csmLocalPhone(p.phone_e164))}</span>` : ''}
      ${p.email ? `<span dir="ltr">✉️ ${escapeHtml(p.email)}</span>` : ''}
    </div>
    ${p.notes ? `<p class="csm-fb-desc">${escapeHtml(p.notes).replace(/\n/g, '<br>')}</p>` : ''}
    <div class="csm-card-actions">
      ${csmProspCallMenu(p)}
      <button type="button" class="btn btn-ghost" data-csm-prospect-calls="${escapeHtml(p.id)}" aria-label="השיחות, ההקלטות והתמלול של ${who}">🎙 שיחות והקלטות${csmProspCallCounts[p.id] ? ` (${csmProspCallCounts[p.id]})` : ''}</button>
      ${p.phone_e164 ? `<a class="btn btn-icon btn-wa" href="https://wa.me/${escapeHtml(p.phone_e164)}" target="_blank" rel="noopener noreferrer" aria-label="וואטסאפ ל${who} (נפתח בלשונית חדשה)" title="וואטסאפ">${CSM_WA_SVG}</a>` : ''}
      <button type="button" class="btn btn-ghost" data-csm-prospect-edit="${escapeHtml(p.id)}">✏️ עריכה</button>
      <button type="button" class="btn btn-icon btn-ghost" data-csm-prospect-del="${escapeHtml(p.id)}" aria-label="מחיקת ${who}" title="מחיקה">🗑</button>
    </div>
  </article>`;
}

function csmProspectFormHtml(p){
  const v = k => escapeHtml(p ? p[k] || '' : '');
  const opts = CSM_PROSPECT_STATUS.map(([k, l]) => `<option value="${k}"${(p ? p.status : 'new') === k ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('');
  return `<section class="csm-card" id="csmProspectForm" data-id="${p ? escapeHtml(p.id) : ''}">
    <h3>${p ? 'עריכת ליד' : 'ליד חדש'}</h3>
    <div class="field"><label for="csmPName">שם</label><input id="csmPName" type="text" maxlength="120" value="${v('name')}"></div>
    <div class="field"><label for="csmPPhone">טלפון</label><input id="csmPPhone" type="tel" dir="ltr" maxlength="30" value="${p && p.phone_e164 ? escapeHtml(csmLocalPhone(p.phone_e164)) : ''}"></div>
    <div class="field"><label for="csmPEmail">מייל</label><input id="csmPEmail" type="email" dir="ltr" maxlength="200" value="${v('email')}"></div>
    <div class="field"><label for="csmPOffice">משרד</label><input id="csmPOffice" type="text" maxlength="160" value="${v('office')}"></div>
    <div class="field"><label for="csmPStatus">שלב</label><select id="csmPStatus">${opts}</select></div>
    <div class="field"><label for="csmPNotes">הערות</label><textarea id="csmPNotes" rows="3" maxlength="2000">${v('notes')}</textarea></div>
    <div class="csm-card-actions">
      <button type="button" class="btn btn-gold" data-csm-prospect-save>שמירה</button>
      <button type="button" class="btn btn-ghost" data-csm-prospect-cancel>ביטול</button>
    </div>
  </section>`;
}

/* חיוג מוקלט למספר חופשי (twilio-voice?task=csm-click2call עם phone): מהלידים ומיומן השיחות.
   מספר של סוכן/ת משויך אליו/ה, וכל מספר אחר נקלט כליד. הכפתור נתפס ב-[data-csm-dial] */
function csmFreeDialHtml(){
  return `<p class="csm-hint">Twilio מצלצלת קודם אלייך, ואחרי שתעני מחברת. מספר של סוכן/ת משויך אליו/ה, וכל מספר אחר נשמר כליד. ההקלטה והסיכום מגיעים ליומן השיחות. אפשר מספר ישראלי בלבד.</p>
      <div class="csm-dial-row">
        <input id="csmDialPhone" type="tel" dir="ltr" maxlength="30" placeholder="050-0000000" aria-label="מספר טלפון לחיוג">
        <input id="csmDialName" type="text" maxlength="120" placeholder="שם (לא חובה)" aria-label="שם">
        <button type="button" class="btn btn-gold" data-csm-dial>${CSM_REC_SVG} חיוג מוקלט</button>
      </div>`;
}

function csmProspectsHtml(){
  const isStaff = csmCtx().isStaff;
  const editing = csmProspEdit && csmProspEdit !== 'new' ? csmProspects.find(x => x.id === csmProspEdit) : null;
  const rows = csmProspects.filter(p => csmProspFilter === 'all' || (csmProspFilter === 'open' ? !['joined', 'dropped'].includes(p.status) : p.status === csmProspFilter));
  const chips = `<div class="csm-stage-chips" role="tablist" aria-label="סינון לידים">${[['open', 'פתוחים'], ['joined', 'הצטרפו'], ['dropped', 'לא רלוונטי'], ['all', 'הכל']].map(([k, l]) =>
    `<button type="button" role="tab" data-csm-prospect-filter="${k}" aria-selected="${csmProspFilter === k}">${escapeHtml(l)}</button>`).join('')}</div>`;
  const dialer = isStaff ? `<section class="csm-card">
      <h3>חיוג מוקלט למספר שלא במערכת</h3>
      ${csmFreeDialHtml()}</section>` : '';
  return `${dialer}
    ${csmHasPageHead() ? '' : `<div class="csm-card-actions">${csmPageActionHtml('prospects')}</div>`}
    ${csmProspEdit === 'new' ? csmProspectFormHtml(null) : editing ? csmProspectFormHtml(editing) : ''}
    ${chips}
    ${rows.map(csmProspectCardHtml).join('') || '<div class="empty-state">אין לידים להצגה. "+ ליד חדש" מוסיף ראשון.</div>'}`;
}

async function csmSaveProspect(btn){
  const form = document.getElementById('csmProspectForm');
  const v = id => (document.getElementById(id) || {}).value || '';
  btn.disabled = true;
  const { data, error } = await sb.rpc('csm_prospect_save', {
    p_id: form.dataset.id || null, p_name: v('csmPName'), p_phone: v('csmPPhone'), p_email: v('csmPEmail'),
    p_office: v('csmPOffice'), p_notes: v('csmPNotes'), p_status: v('csmPStatus') });
  btn.disabled = false;
  const err = csmRpcErr(error, data, CSM_PROSPECT_ERR);
  if (err){ showToast('לא נשמר: ' + err); return; }
  csmProspEdit = null;
  csmProspLoaded = false;
  showToast('הליד נשמר');
  csmRender();
}

/* ---------- עריכת פרטי סוכן/ת והערות ----------
   שם, טלפון ומייל - csm_agent_update (agency_members אינה פתוחה לכתיבה לצוות).
   מייל הקשר אינו מייל הכניסה: החשבון (auth.users) לא משתנה. הערות - csm_agent_notes,
   נכתבות רק ב-csm_agent_note_add. החלון נבנה בזמן ריצה, כדי שיעבוד זהה ב-csm.html וב-crm.html. */
const CSM_AGENT_EDIT_ERR = {
  invalid_name:'צריך שם', invalid_email:'כתובת המייל אינה תקינה', invalid_phone:'מספר הטלפון אינו תקין',
  phone_taken:'המספר הזה כבר רשום אצל סוכן/ת אחר/ת', phone_is_staff:'המספר הזה שייך לצוות ההטמעה',
  agent_not_found:'הסוכן/ת לא נמצא/ה', invalid_note:'ההערה ריקה או ארוכה מדי'
};
let csmAgentEdit = null;   // { id, notes }

function csmAgentEditModal(){
  let m = document.getElementById('csmAgentEditModal');
  if (m) return m;
  m = document.createElement('div');
  m.className = 'pm-overlay';
  m.id = 'csmAgentEditModal';
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.setAttribute('aria-labelledby', 'csmAgentEditTitle');
  m.style.display = 'none';
  m.addEventListener('click', csmAgentEditClick);
  document.body.appendChild(m);
  return m;
}

function csmAgentNotesHtml(){
  return csmNotesListHtml(csmAgentEdit.notes, 'data-csm-note-del');
}

/* רשימת הערות - של סוכן/ת (csm_agent_notes) ושל שיחה (csm_call_notes). delAttr הוא המאפיין שהמחיקה נתפסת לפיו */
function csmNotesListHtml(notes, delAttr, extra){
  if (!notes) return '<div class="csm-hint">טוען הערות...</div>';
  if (!notes.length) return '<div class="csm-hint">אין עדיין הערות.</div>';
  return notes.map(n => `<div class="csm-note">
      <div class="csm-card-meta">${escapeHtml(n.author_name || '')} · ${escapeHtml(csmFmtDateTime(n.created_at))}
        <button type="button" class="btn btn-ghost btn-sm" ${delAttr}="${escapeHtml(n.id)}"${extra || ''} aria-label="מחיקת ההערה">🗑</button></div>
      <p>${escapeHtml(n.body).replace(/\n/g, '<br>')}</p>
    </div>`).join('');
}

function csmPaintAgentEdit(){
  const r = csmRows.find(x => x.agent_id === csmAgentEdit.id) || {};
  const m = csmAgentEditModal();
  m.innerHTML = `<div class="pm-card csm-session-card">
    <div class="pm-title" id="csmAgentEditTitle">עריכת פרטים - ${escapeHtml(r.display_name || 'סוכן/ת')}</div>
    <div class="field"><label for="csmAeName">שם</label>
      <input id="csmAeName" type="text" maxlength="120" value="${escapeHtml(r.display_name || '')}"></div>
    <div class="field"><label for="csmAePhone">טלפון</label>
      <input id="csmAePhone" type="tel" dir="ltr" maxlength="30" value="${escapeHtml(r.phone || '')}"></div>
    <div class="field"><label for="csmAeEmail">מייל</label>
      <input id="csmAeEmail" type="email" dir="ltr" maxlength="200" value="${escapeHtml(r.email || '')}">
      <div class="csm-hint">זה מייל הקשר בכרטיס. המייל שאיתו הסוכן/ת נכנס/ת למערכת לא משתנה.</div></div>
    <div class="pm-actions">
      <button type="button" class="btn btn-gold" data-csm-ae-save>שמירת הפרטים</button>
    </div>
    <div class="csm-part"><h3>הערות</h3>
      <div class="field"><label for="csmAeNote">הערה חדשה</label>
        <textarea id="csmAeNote" rows="3" maxlength="2000"></textarea></div>
      <button type="button" class="btn btn-ghost btn-sm" data-csm-ae-note>הוספת הערה</button>
      <div id="csmAeNotes">${csmAgentNotesHtml()}</div>
    </div>
    <div class="pm-actions"><button type="button" class="btn btn-ghost" data-csm-ae-close>סגירה</button></div>
  </div>`;
}

async function csmLoadAgentNotes(){
  const id = csmAgentEdit && csmAgentEdit.id;
  const { data, error } = await sb.from('csm_agent_notes')
    .select('id,body,author_name,created_at').eq('agent_id', id).order('created_at', { ascending:false }).limit(100);
  if (!csmAgentEdit || csmAgentEdit.id !== id) return;
  if (error) showToast('ההערות לא נטענו: ' + heErr(error));
  csmAgentEdit.notes = error ? [] : (data || []);
  const box = document.getElementById('csmAeNotes');
  if (box) box.innerHTML = csmAgentNotesHtml();
}

function csmOpenAgentEdit(agentId){
  if (!csmRows.some(r => r.agent_id === agentId)) return;
  csmAgentEdit = { id: agentId, notes: null };
  csmPaintAgentEdit();
  const m = csmAgentEditModal();
  m.style.display = 'flex';
  m.scrollTop = 0;
  csmLoadAgentNotes();
}

function csmCloseAgentEdit(){
  const m = document.getElementById('csmAgentEditModal');
  if (m) m.style.display = 'none';
  csmAgentEdit = null;
}

async function csmSaveAgentEdit(btn){
  const v = id => (document.getElementById(id) || {}).value || '';
  const agentId = csmAgentEdit.id;   // החלון עלול להיסגר בזמן השמירה
  btn.disabled = true;
  const { data, error } = await sb.rpc('csm_agent_update', {
    p_agent_id: agentId, p_name: v('csmAeName'), p_phone: v('csmAePhone'), p_email: v('csmAeEmail') });
  btn.disabled = false;
  const err = csmRpcErr(error, data, CSM_AGENT_EDIT_ERR);
  if (err){ showToast('לא נשמר: ' + err); return; }
  showToast('הפרטים נשמרו');
  const row = csmRows.find(x => x.agent_id === agentId);
  if (row){ row.display_name = v('csmAeName').trim(); row.phone = v('csmAePhone').trim() || null; row.email = v('csmAeEmail').trim().toLowerCase() || null; }
  csmCloseAgentEdit();
  csmRender();
}

async function csmAddAgentNote(btn){
  const ta = document.getElementById('csmAeNote');
  const body = ta ? ta.value.trim() : '';
  if (!body){ showToast('כתבו הערה קודם'); return; }
  btn.disabled = true;
  const agentId = csmAgentEdit.id;
  const { data, error } = await sb.rpc('csm_agent_note_add', { p_agent_id: agentId, p_body: body });
  btn.disabled = false;
  const err = csmRpcErr(error, data, CSM_AGENT_EDIT_ERR);
  if (err){ showToast('ההערה לא נשמרה: ' + err); return; }
  ta.value = '';
  csmLoadAgentNotes();
}

async function csmAgentEditClick(e){
  if (e.target === e.currentTarget || e.target.closest('[data-csm-ae-close]')){ csmCloseAgentEdit(); return; }
  const save = e.target.closest('[data-csm-ae-save]');
  if (save){ csmSaveAgentEdit(save); return; }
  const add = e.target.closest('[data-csm-ae-note]');
  if (add){ csmAddAgentNote(add); return; }
  const del = e.target.closest('[data-csm-note-del]');
  if (del){
    if (!confirm('למחוק את ההערה?')) return;
    del.disabled = true;
    const { error } = await sb.from('csm_agent_notes').delete().eq('id', del.dataset.csmNoteDel);
    if (error){ del.disabled = false; showToast('לא נמחקה: ' + heErr(error)); return; }
    csmLoadAgentNotes();
  }
}

function csmSetTab(tab){
  if (['today','queue','raw','funnel','pipeline','prospects','offices','mentor','calls','agenda','notifications','settings','feedback','stories','library','staff'].includes(tab)) csmTab = tab;
}

/* ---------- חיבורים ---------- */
(function wireCsm(){
  const acc = document.getElementById('accCsm');
  if (!acc) return;
  acc.addEventListener('toggle', e => { if (e.target.open) loadCsm(); });
  if (acc.open) loadCsm();

  acc.addEventListener('click', e => {
    const tab = e.target.closest('[data-csm-tab]');
    if (tab){ csmAgentOnly = ''; csmTab = tab.dataset.csmTab; csmRender(); return; }
    const card = e.target.closest('[data-csm-agent-card]');
    if (card){ csmOpenAgent(card.dataset.csmAgentCard); return; }
    if (e.target.closest('[data-csm-refresh]')){ loadCsm(true); return; }
    const sf = e.target.closest('[data-csm-stage-filter]');
    if (sf){ csmStage = sf.dataset.csmStageFilter; csmRender(); return; }
    const aed = e.target.closest('[data-csm-agent-edit]');
    if (aed){ csmOpenAgentEdit(aed.dataset.csmAgentEdit); return; }
    const ses = e.target.closest('[data-csm-session]');
    if (ses){ csmOpenSession(ses.dataset.csmSession); return; }
    const mq = e.target.closest('[data-csm-mq]');
    if (mq){ csmAskMentor(mq.dataset.csmMq); return; }
    const staff = e.target.closest('[data-csm-staff]');
    if (staff){
      staff.disabled = true;
      sb.rpc('csm_staff_set_active', { p_id: staff.dataset.csmStaff, p_active: staff.dataset.on === '1' }).then(({ error }) => {
        if (error){ staff.disabled = false; showToast('לא נשמר: ' + heErr(error)); return; }
        csmLoadStaff();
      });
      return;
    }
    const stEdit = e.target.closest('[data-csm-staff-edit]');
    if (stEdit){
      csmStaffEditId = stEdit.dataset.csmStaffEdit;
      csmLoadStaff().then(() => { const f = document.getElementById('csmStaffForm'); if (f) f.scrollIntoView({ block:'center' }); });
      return;
    }
    if (e.target.closest('[data-csm-staff-cancel]')){ csmStaffEditId = null; csmLoadStaff(); return; }
    const c2c = e.target.closest('[data-csm-c2c]');
    if (c2c){ csmStartC2c(c2c, { agent_id: c2c.dataset.csmC2c }, c2c.dataset.name || 'הסוכן/ת'); return; }
    const c2cP = e.target.closest('[data-csm-c2c-prospect]');
    if (c2cP){ csmStartC2c(c2cP, { prospect_id: c2cP.dataset.csmC2cProspect }, c2cP.dataset.name || 'הליד'); return; }
    if (e.target.closest('[data-csm-dial]')){
      const phone = (document.getElementById('csmDialPhone') || {}).value || '';
      if (!phone.trim()){ showToast('כתבו מספר טלפון'); return; }
      // בדיאלוג - המספר ולא השם שהוקלד: מספר של סוכן/ת או ליד קיים/ת נרשם תחת השם שכבר במערכת
      csmStartC2c(e.target.closest('[data-csm-dial]'), { phone, name: (document.getElementById('csmDialName') || {}).value || '' }, phone.trim());
      return;
    }
    // ליד ידני
    const pNew = e.target.closest('[data-csm-prospect-new]');
    // הכפתור בכותרת קיים עוד לפני שהלידים נטענו: אז רק מסמנים, והטעינה שכבר רצה תצייר את הטופס
    if (pNew){ csmProspEdit = 'new'; if (csmProspLoaded) csmRender(); return; }
    const pEdit = e.target.closest('[data-csm-prospect-edit]');
    if (pEdit){ csmProspEdit = pEdit.dataset.csmProspectEdit; csmRender(); return; }
    if (e.target.closest('[data-csm-prospect-cancel]')){ csmProspEdit = null; csmRender(); return; }
    const pSave = e.target.closest('[data-csm-prospect-save]');
    if (pSave){ csmSaveProspect(pSave); return; }
    const pDel = e.target.closest('[data-csm-prospect-del]');
    if (pDel){
      if (!confirm('למחוק את הליד? ההקלטות שלו נשארות, בלי שיוך.')) return;
      sb.from('csm_prospects').delete().eq('id', pDel.dataset.csmProspectDel).then(({ error }) => {
        if (error){ showToast('לא נמחק: ' + heErr(error)); return; }
        csmProspects = csmProspects.filter(x => x.id !== pDel.dataset.csmProspectDel);
        csmRender();
      });
      return;
    }
    const pf = e.target.closest('[data-csm-prospect-filter]');
    if (pf){ csmProspFilter = pf.dataset.csmProspectFilter; csmRender(); return; }
    const lineBuy = e.target.closest('[data-csm-line-buy]');
    if (lineBuy){
      const staffId = lineBuy.dataset.csmLineBuy;
      const area = (document.querySelector(`[data-csm-line-area="${CSS.escape(staffId)}"]`) || {}).value || '4';
      if (!confirm('לקנות מספר וירטואלי חדש ב-Twilio (קידומת 0' + area + ')? המספר הוא עלות של הפלטפורמה, כ-5.5$ לחודש ועוד הדקות.')) return;
      lineBuy.disabled = true;
      csmTwilio('csm-line-order', { staff_id: staffId, area }).then(r => {
        if (r.error){ lineBuy.disabled = false; showToast(CSM_LINE_ERR[r.error] || 'לא נשמר: ' + heErr({ code:r.error, message:r.error })); return; }
        showToast('נקנה ' + csmLocalPhone(r.number) + '. שיחות אליו מגיעות עכשיו לנייד שלה.');
        csmLoadStaff();
      });
      return;
    }
    const lineOff = e.target.closest('[data-csm-line-off]');
    if (lineOff){
      const bought = lineOff.dataset.bought === '1';
      if (!confirm(bought ? 'לשחרר את המספר ב-Twilio? הוא לא יחזור.' : 'לנתק את המספר ממנה? אם הוא הועבר מהסוכנים - הוא חוזר לשם.')) return;
      lineOff.disabled = true;
      csmTwilio('csm-line-release', { line_id: lineOff.dataset.csmLineOff }).then(r => {
        if (r.error){ lineOff.disabled = false; showToast(CSM_LINE_ERR[r.error] || 'לא נשמר: ' + heErr({ code:r.error, message:r.error })); return; }
        showToast(r.returned_to_agent_line ? 'המספר נותק ממנה וחזר לסוכנים.' : 'המספר שוחרר.');
        csmLoadStaff();
      });
      return;
    }
    // היומן
    const evNew = e.target.closest('[data-csm-ev-new]');
    if (evNew){
      if (evNew.dataset.id) csmMarkRead([evNew.dataset.id]);
      csmAgendaEdit = 'new';
      csmAgendaPreset = evNew.dataset.csmEvNew || null;
      csmTab = 'agenda';
      csmRender();
      return;
    }
    const evEdit = e.target.closest('[data-csm-ev-edit]');
    if (evEdit){ csmAgendaEdit = evEdit.dataset.csmEvEdit; csmLoadAgenda(); return; }
    if (e.target.closest('[data-csm-ev-cancel]')){ csmAgendaEdit = null; csmAgendaPreset = null; csmLoadAgenda(); return; }
    const mv = e.target.closest('[data-csm-ag-move]');
    if (mv){
      const n = Number(mv.dataset.csmAgMove);
      csmAgendaFrom = n ? csmIlDate(new Date(csmIlToIso(csmAgendaFrom || csmIlDate(Date.now()), '12:00')).getTime() + n * 86400000) : csmIlDate(Date.now());
      csmLoadAgenda();
      return;
    }
    const evSt = e.target.closest('[data-csm-ev-status]');
    if (evSt){
      evSt.disabled = true;
      const ev = csmAgenda.find(x => x.id === evSt.dataset.csmEvStatus);
      sb.from('csm_agenda').update({ status: evSt.dataset.status }).eq('id', evSt.dataset.csmEvStatus).then(({ error }) => {
        if (error){ evSt.disabled = false; showToast('לא נשמר: ' + heErr(error)); return; }
        // פגישה שהתקיימה עם סוכן/ת - ישר לרישום מה בוצע, כמו בכרטיס בצנרת
        if (evSt.dataset.status === 'done' && ev && ev.agent_id && (ev.kind === 'first_win' || ev.kind === 'followup')
            && csmRows.some(r => r.agent_id === ev.agent_id)) csmOpenSession(ev.agent_id);
        csmLoadAgenda();
      });
      return;
    }
    const evDel = e.target.closest('[data-csm-ev-del]');
    if (evDel){
      if (!confirm('למחוק את הפגישה מהיומן?')) return;
      sb.from('csm_agenda').delete().eq('id', evDel.dataset.csmEvDel).then(({ error }) => {
        if (error){ showToast('לא נמחק: ' + heErr(error)); return; }
        csmAgendaEdit = null;
        csmLoadAgenda();
      });
      return;
    }
    const gOn = e.target.closest('[data-csm-gcal-on]');
    if (gOn){ csmGcalConnect(gOn); return; }
    const gOff = e.target.closest('[data-csm-gcal-off]');
    if (gOff){ csmGcalDisconnect(gOff); return; }
    // ההתראות
    if (e.target.closest('[data-csm-notif-all]')){ csmMarkRead(null).then(() => csmLoadNotifs()); return; }
    const nr = e.target.closest('[data-csm-notif-read]');
    if (nr){ csmMarkRead([nr.dataset.csmNotifRead]).then(() => csmLoadNotifs()); return; }
    const ng = e.target.closest('[data-csm-notif-go]');
    if (ng){
      csmMarkRead([ng.dataset.id]);
      const go = ng.dataset.csmNotifGo;
      if (go === 'calls') csmOpenCall(ng.dataset.call);
      if (go === 'pipeline' && ng.dataset.agent){ csmOpenAgent(ng.dataset.agent); return; }
      csmTab = go;
      csmRender();
      return;
    }
    const agentCalls = e.target.closest('[data-csm-agent-calls]');
    if (agentCalls){ csmCallAgentFilter = agentCalls.dataset.csmAgentCalls; csmCallProspectFilter = ''; csmCallFrom = csmCallTo = ''; csmTab = 'calls'; csmRender(); return; }
    const prospCalls = e.target.closest('[data-csm-prospect-calls]');
    if (prospCalls){ csmCallProspectFilter = prospCalls.dataset.csmProspectCalls; csmCallAgentFilter = ''; csmCallFrom = csmCallTo = ''; csmTab = 'calls'; csmRender(); return; }
    // הרשימה נשלפה מסוננת במסד, ולכן "הצגת הכל" טוען מחדש
    if (e.target.closest('[data-csm-calls-all]')){ csmCallAgentFilter = ''; csmCallProspectFilter = ''; csmLoadCalls(); return; }
    const reviewBtn = e.target.closest('[data-csm-review]');
    if (reviewBtn){
      reviewBtn.disabled = true;
      csmApi({ action:'review_call', call_id: reviewBtn.dataset.csmReview }).then(r => {
        if (r.error){ reviewBtn.disabled = false; showToast(r.error === 'no_transcript' ? 'אין תמלול להקלטה הזו.' : 'לא הצלחנו להתחיל: ' + heErr({ code:r.error, message:r.error })); return; }
        showToast('המנטור עובר על השיחה. התוצאה תופיע כאן בעוד כדקה.');
        csmLoadCalls();
      });
      return;
    }
    const insRun = e.target.closest('[data-csm-insights-run]');
    if (insRun){
      insRun.disabled = true;
      csmApi({ action:'insights_report', days: csmInsightDays }).then(r => {
        if (r.error){ insRun.disabled = false; showToast('לא הצלחנו להתחיל: ' + heErr({ code:r.error, message:r.error })); return; }
        csmLoadInsights();
      });
      return;
    }
    const ret = e.target.closest('[data-csm-call-returned]');
    if (ret){
      const c = csmCalls.find(x => x.id === ret.dataset.csmCallReturned);
      if (!c) return;
      const on = ret.dataset.on === '1';
      ret.disabled = true;
      sb.from('csm_calls').update({ returned_at: on ? new Date().toISOString() : null, returned_by: on ? csmUserId : null }).eq('id', c.id)
        .then(({ error }) => {
          if (error){ ret.disabled = false; showToast('הסימון לא נשמר: ' + heErr(error)); return; }
          c.returned_at = on ? new Date().toISOString() : null;
          csmRenderCalls();
        });
      return;
    }
    if (e.target.closest('[data-csm-call-new]')){
      const panel = document.getElementById('csmDialPanel');
      // לחיצה לפני שהיומן נטען: הלוח ייפתח כשהוא נבנה (csmRenderCalls)
      if (!panel){ csmDialWanted = true; return; }
      csmSetDialPanel(panel.hidden);
      return;
    }
    const rs = e.target.closest('[data-csm-retry-set]');
    if (rs){
      const c = csmCalls.find(x => x.id === rs.dataset.csmRetrySet);
      if (c){ rs.disabled = true; csmSetRetry(c, rs.dataset.mode).finally(() => { rs.disabled = false; }); }
      return;
    }
    // מועד אחר: נשמר בלחיצה על "קביעה" ולא ב-change - datetime-local יורה change על כל חלק שמשתנה (יום, שעה)
    const ra = e.target.closest('[data-csm-retry-at]');
    if (ra){
      const c = csmCalls.find(x => x.id === ra.dataset.csmRetryAt);
      const [d, t] = ((document.getElementById('csmRetryAt') || {}).value || '').split('T');
      const at = d && t ? csmIlToIso(d, t.slice(0, 5)) : null;
      if (!c || !at){ showToast('בחרו תאריך ושעה'); return; }
      csmSetRetry(c, 'at', at);
      return;
    }
    const rd = e.target.closest('[data-csm-retry-dial]');
    if (rd){
      const c = csmCalls.find(x => x.id === rd.dataset.csmRetryDial);
      const body = c && csmCallDialTarget(c);
      if (!body) return;
      const agent = c.agent_id ? csmRows.find(r => r.agent_id === c.agent_id) : null;
      csmStartC2c(rd, body, (agent && agent.display_name) || csmLocalPhone(c.from_number) || 'המתקשר/ת');
      return;
    }
    const cf = e.target.closest('[data-csm-call-filter]');
    if (cf){ csmCallFilter = cf.dataset.csmCallFilter; csmRenderCalls(); return; }
    const noteAdd = e.target.closest('[data-csm-call-note-add]');
    if (noteAdd){
      const id = noteAdd.dataset.csmCallNoteAdd;
      const ta = document.getElementById('csmCallNote');
      const body = ta ? ta.value.trim() : '';
      if (!body){ showToast('כתבו הערה לפני השמירה'); return; }
      noteAdd.disabled = true;
      sb.rpc('csm_call_note_add', { p_call_id: id, p_body: body }).then(({ data, error }) => {
        if (error || (data && data.error)){ noteAdd.disabled = false; showToast('ההערה לא נשמרה: ' + csmRpcErr(error, data, { ...CSM_AGENT_EDIT_ERR, call_not_found:'השיחה כבר לא ביומן' })); return; }
        if (ta) ta.value = '';
        showToast('ההערה נשמרה');
        csmLoadCallNotes(id);
      });
      return;
    }
    const noteDel = e.target.closest('[data-csm-call-note-del]');
    if (noteDel){
      if (!confirm('למחוק את ההערה?')) return;
      sb.from('csm_call_notes').delete().eq('id', noteDel.dataset.csmCallNoteDel).then(({ error }) => {
        if (error) showToast('לא נמחק: ' + heErr(error)); else csmLoadCallNotes(noteDel.dataset.call);
      });
      return;
    }
    const callBtn = e.target.closest('[data-csm-call]');
    if (callBtn){
      const id = callBtn.dataset.csmCall;
      csmOpenCall(csmCallOpen === id ? null : id);
      csmRenderCalls(); return;
    }
    const tabBtn = e.target.closest('[data-csm-call-tab]');
    if (tabBtn){
      // רק גוף הלשונית מתחלף: הנגן והסרגל שמעליו ומתחתיו נשארים
      csmCallTab = tabBtn.dataset.csmCallTab;
      const c = csmCalls.find(x => x.id === csmCallOpen);
      const detail = tabBtn.closest('.csm-call-detail');
      if (!c || !detail){ csmRenderCalls(); return; }
      detail.querySelectorAll('[data-csm-call-tab]').forEach(b => b.setAttribute('aria-selected', String(b === tabBtn)));
      detail.querySelector('.csm-tab-body').innerHTML = csmCallTabBody(c, csmCallTab);
      return;
    }
    const audioBtn = e.target.closest('[data-csm-audio]');
    if (audioBtn){
      const path = audioBtn.dataset.csmAudio;
      // הרשימה יכולה להצטייר מחדש בזמן ההמתנה לקישור: מחפשים את הכפתור הנוכחי, ולא מנגנים בלי נגן על המסך
      const slot = () => document.querySelector(`#csmCallList [data-csm-audio="${CSS.escape(path)}"]`);
      const fail = err => { const b = slot(); if (b) b.disabled = false; showToast('לא הצלחנו לטעון את ההקלטה: ' + heErr(err || { message:'no url' })); };
      audioBtn.disabled = true;
      sb.storage.from('csm-calls').createSignedUrl(path, 3600).then(({ data, error }) => {
        if (error || !data || !data.signedUrl){ fail(error); return; }
        const target = slot();
        if (!target) return;   // השיחה נסגרה בינתיים
        const au = document.createElement('audio');
        au.controls = true; au.preload = 'auto'; au.src = data.signedUrl; au.dataset.csmAudioPath = path; au.setAttribute('aria-label', 'הקלטת השיחה');
        target.replaceWith(au);
        au.play().catch(() => {});
      }).catch(fail);
      return;
    }
    const retry = e.target.closest('[data-csm-call-retry]');
    if (retry){
      retry.disabled = true;
      csmApi({ action:'analyze_call', call_id: retry.dataset.csmCallRetry }).then(r => {
        if (r.error) showToast('לא הצלחנו להתחיל: ' + heErr({ code:r.error, message:r.error }));
        csmLoadCalls();
      });
      return;
    }
    const del = e.target.closest('[data-csm-call-del]');
    if (del){
      const c = csmCalls.find(x => x.id === del.dataset.csmCallDel);
      if (!c || !confirm(c.status === 'logged' ? 'למחוק את השיחה מהיומן, כולל ההערות עליה?' : 'למחוק את ההקלטה, התמלול, הסיכום וההערות?')) return;
      (async () => {
        if (c.audio_path) await sb.storage.from('csm-calls').remove([c.audio_path]);
        const { error } = await sb.from('csm_calls').delete().eq('id', c.id);
        if (error) showToast('לא נמחק: ' + heErr(error)); else { csmCallOpen = null; csmLoadCalls(); }
      })();
      return;
    }
    const apply = e.target.closest('[data-csm-call-apply]');
    if (apply){
      const c = csmCalls.find(x => x.id === apply.dataset.csmCallApply);
      const a = (c && c.analysis) || {};
      if (!c || !c.agent_id) return;
      const row = csmRows.find(r => r.agent_id === c.agent_id);
      apply.disabled = true;
      const known = CSM_STAGES.some(s => s.key === a.suggested_stage);
      csmSetStage(c.agent_id, (known && a.suggested_stage) || (row && row.stage) || 'registered',
        /^\d{4}-\d{2}-\d{2}$/.test(a.followup_date || '') ? { next_followup_at: new Date(a.followup_date + 'T10:00:00').toISOString() } : {})
        .then(ok => { if (ok) showToast('עודכן בצנרת'); });
      return;
    }
    const fbBtn = e.target.closest('[data-csm-call-fb]');
    if (fbBtn){
      const c = csmCalls.find(x => x.id === fbBtn.dataset.csmCallFb);
      const f = c && c.analysis && (c.analysis.feedback_items || [])[Number(fbBtn.dataset.i)];
      if (!f) return;
      fbBtn.disabled = true;
      csmAddFeedbackVote(f.title, 'daily_efficiency', f.severity || 'usability', c.agent_id || null, null, null)
        .then(() => showToast('נוסף למשוב ותעדוף'))
        .catch(err => { fbBtn.disabled = false; showToast('לא נשמר: ' + heErr(err)); });
      return;
    }
  });

  acc.addEventListener('input', e => {
    if (e.target.id === 'csmCallSearch'){
      csmCallSearch = e.target.value;
      clearTimeout(csmCallSearchT);
      csmCallSearchT = setTimeout(csmRenderCalls, 150);
    }
  });

  acc.addEventListener('change', async e => {
    if (e.target.id === 'csmArea'){
      csmArea = e.target.value;
      csmRender();
      const again = document.getElementById('csmArea');
      if (again) again.focus();
      return;
    }
    if (e.target.id === 'csmCallFrom' || e.target.id === 'csmCallTo'){
      csmCallFrom = document.getElementById('csmCallFrom').value;
      csmCallTo = document.getElementById('csmCallTo').value;
      csmLoadCalls();
      return;
    }
    const insDays = e.target.closest('[data-csm-insights-days]');
    if (insDays){ csmInsightDays = Number(insDays.value) || 90; csmLoadInsights(); return; }
    const st = e.target.closest('[data-csm-stage]');
    if (st){ csmSetStage(st.dataset.csmStage, st.value); return; }
    const mv = e.target.closest('[data-csm-line-move]');
    if (mv && mv.value){
      if (!confirm('להעביר את ' + csmLocalPhone(mv.value) + ' אליה? שיחות אליו יפסיקו להגיע לסוכנים ויגיעו לנייד שלה.')){ mv.value = ''; return; }
      const { data, error } = await sb.rpc('csm_phone_line_assign', { p_staff_id: mv.dataset.csmLineMove, p_number: mv.value, p_forward_to: null });
      if (error || (data && data.error)){ showToast(CSM_LINE_ERR[data && data.error] || 'לא נשמר: ' + heErr(error)); mv.value = ''; return; }
      showToast('המספר הועבר. שיחות אליו מגיעות עכשיו לנייד שלה.');
      csmLoadStaff();
      return;
    }
    const fs = e.target.closest('[data-csm-fb-status]');
    if (fs){
      const { error } = await sb.from('csm_feedback').update({ status: fs.value, updated_at: new Date().toISOString() }).eq('id', fs.dataset.csmFbStatus);
      if (error) showToast('הסטטוס לא נשמר: ' + heErr(error)); else csmLoadFeedback();
      return;
    }
    const ca = e.target.closest('[data-csm-call-agent]');
    if (ca){
      const { error } = await sb.from('csm_calls').update({ agent_id: ca.value || null, ...(ca.value ? { prospect_id: null } : {}) }).eq('id', ca.dataset.csmCallAgent);
      if (error) showToast('השיוך לא נשמר: ' + heErr(error)); else { const c = csmCalls.find(x => x.id === ca.dataset.csmCallAgent); if (c) c.agent_id = ca.value || null; csmRenderCalls(); }
      return;
    }
    const fv = e.target.closest('[data-csm-fb-vote]');
    if (fv && fv.value){
      const { error } = await sb.from('csm_feedback_votes')
        .upsert({ feedback_id: fv.dataset.csmFbVote, agent_id: fv.value }, { onConflict:'feedback_id,agent_id', ignoreDuplicates:true });
      if (error) showToast('לא נשמר: ' + heErr(error)); else csmLoadFeedback();
    }
  });

  acc.addEventListener('input', e => {
    if (e.target.id === 'csmSearch'){
      csmFilter = e.target.value;
      const pos = e.target.selectionStart;
      csmRender();
      const again = document.getElementById('csmSearch');
      if (again){ again.focus(); again.setSelectionRange(pos, pos); }
    } else if (e.target.id === 'csmCmdSearch'){
      const q = e.target.value.trim().toLowerCase();
      document.querySelectorAll('#csmCmdList [data-csm-cmd-text]').forEach(el => { el.hidden = !!q && !el.dataset.csmCmdText.includes(q); });
    }
  });

  acc.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]');
    if (btn) btn.disabled = true;
    try {
      if (e.target.id === 'csmMentorForm'){
        csmAskMentor(document.getElementById('csmMentorQ').value);
        return;
      }
      if (e.target.id === 'csmAgendaForm'){
        await csmSaveAgenda();
        // הטריגר עדכן את השלב ומועד הקשר בצנרת - הסקירה נקראת שוב, והיומן איתה
        loadCsm(true);
        return;
      }
      if (e.target.id === 'csmSettingsForm'){
        await csmSaveSettings();
        return;
      }
      if (e.target.id === 'csmCallForm'){
        const label = btn ? btn.textContent : '';
        if (btn) btn.textContent = 'מעלה…';
        let ok = false;
        try { ok = await csmUploadCall(); } finally { if (btn) btn.textContent = label; }
        if (!ok) return;   // קובץ חסר או גדול מדי: החלון נשאר פתוח עם מה שנבחר
        csmLoadCalls();
        return;
      }
      if (e.target.id === 'csmStaffForm'){
        const fields = {
          p_email: document.getElementById('csmStEmail').value,
          p_name: document.getElementById('csmStName').value,
          p_phone: document.getElementById('csmStPhone').value,
        };
        const { data, error } = csmStaffEditId
          ? await sb.rpc('csm_staff_update', Object.assign({ p_id: csmStaffEditId }, fields))
          : await sb.rpc('csm_staff_save', fields);
        if (error) throw error;
        if (data && data.error){ showToast(CSM_STAFF_ERR[data.error] || 'לא נשמר.'); return; }
        showToast(data && data.replaced_email
          ? 'המייל בהזמנה תוקן (במקום ' + data.replaced_email + '). עכשיו היא נכנסת ל-shuknadlan.co.il/csm עם Google במייל החדש.'
          : 'נשמר. היא נכנסת ל-shuknadlan.co.il/csm עם Google במייל שבהזמנה.');
        csmStaffEditId = null;
        csmLoadStaff();
        return;
      }
      if (e.target.id === 'csmFbForm'){
        const title = document.getElementById('csmFbNewTitle').value.trim();
        if (!title) return;
        const id = await csmAddFeedbackVote(title, document.getElementById('csmFbNewCategory').value,
          document.getElementById('csmFbNewSeverity').value, document.getElementById('csmFbNewAgent').value || null);
        const desc = document.getElementById('csmFbNewDesc').value.trim();
        if (desc) await sb.from('csm_feedback').update({ description: desc }).eq('id', id).is('description', null);
        showToast('נשמר');
        csmLoadFeedback();
      } else if (e.target.id === 'csmStoryForm'){
        const v = id => document.getElementById(id).value.trim() || null;
        const { error } = await sb.from('csm_success_stories').insert({
          agent_id: document.getElementById('csmStAgent').value,
          quote: v('csmStQuote'), metrics: v('csmStMetrics'), before_text: v('csmStBefore'), after_text: v('csmStAfter'),
          permission_to_share: document.getElementById('csmStShare').checked,
          created_by: csmUserId,
        });
        if (error) throw error;
        showToast('נשמר');
        csmLoadStories();
      }
    } catch (err){
      showToast('לא נשמר: ' + heErr(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // תפריט ההתקשרות בכרטיס: אחד פתוח בכל פעם, ונסגר בלחיצה בחוץ או ב-Escape
  document.addEventListener('click', e => {
    const mine = e.target.closest('.csm-call-menu');
    document.querySelectorAll('.csm-call-menu[open]').forEach(d => { if (d !== mine) d.removeAttribute('open'); });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.csm-call-menu[open]').forEach(d => { d.removeAttribute('open'); const s = d.querySelector('summary'); if (s) s.focus(); });
  });

  // העתקה - גם מתוך חלון הפגישה, שיושב מחוץ לקטגוריה
  document.addEventListener('click', async e => {
    const copy = e.target.closest('[data-csm-copy]');
    if (!copy) return;
    try { await navigator.clipboard.writeText(copy.dataset.csmCopy); showToast('הועתק'); }
    catch (_){ showToast('ההעתקה נחסמה בדפדפן. אפשר לסמן את הטקסט ולהעתיק ידנית'); }
  });

  document.addEventListener('keydown', e => { if (e.key === 'Escape' && csmAgentEdit) csmCloseAgentEdit(); });

  const modal = document.getElementById('csmSessionModal');
  if (modal){
    modal.addEventListener('click', e => {
      if (e.target === modal || e.target.closest('#csmSessionCancel')){ csmCloseSession(); return; }
      if (e.target.closest('#csmSessionSave')){ csmSaveSession(); return; }
      const sig = e.target.closest('[data-csm-signals]');
      if (sig){ csmRefreshSignals(sig); }
    });
    // שינוי באבחון משנה את המסלול המומלץ ואת הפעולה המומלצת - ציור מחדש
    modal.addEventListener('change', e => {
      if (e.target.name && (e.target.name.startsWith('csmd_') || e.target.name === 'csm_goal') || e.target.id === 'csmTrack'){
        csmReadSession();
        const y = modal.scrollTop;
        csmPaintSession();
        modal.scrollTop = y;
      }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && csmSession) csmCloseSession(); });
  }
})();
