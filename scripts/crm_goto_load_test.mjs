/**
 * קישור עמוק טוען רק את המסך שלו.
 * client_match_top יושב בתוך טעינת הלקוחות, ולכן מפתח clients אסור
 * להופיע בקישור ללידים, לנכס או לביקוש פתוח.
 *
 *     node scripts/crm_goto_load_test.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const src = readFileSync(join(root, 'crm.js'), 'utf8');
const leadsJs = readFileSync(join(root, 'crm-leads.js'), 'utf8');
const block = src.match(/function gotoLoadKeys\(raw, tab\)\{[\s\S]*?\n\}/);
if (!block) throw new Error('gotoLoadKeys לא נמצא ב-crm.js');
const gotoLoadKeys = new Function(block[0] + '\nreturn gotoLoadKeys;')();

test('ביקוש פתוח לא מחכה ללידים ולא ללקוחות', () => {
  const keys = gotoLoadKeys('accLeads', 'demand');
  assert.deepEqual(keys, ['demand']);
  assert.equal(keys.includes('clients'), false);
  assert.equal(keys.includes('leads'), false);
});

test('ליד לא מחכה ל-client_match_top', () => {
  const keys = gotoLoadKeys('accLeads', '');
  assert.deepEqual(keys, ['props', 'leads']);
  assert.equal(keys.includes('clients'), false);
});

test('נכס לא מחכה ללקוחות', () => {
  assert.deepEqual(gotoLoadKeys('accProperties', ''), ['props']);
  assert.deepEqual(gotoLoadKeys('cma', ''), ['props']);
});

test('לקוח/ה כן טוען את שרשרת הלקוחות', () => {
  assert.deepEqual(gotoLoadKeys('accClients', ''), ['props', 'clients']);
});

test('בלי יעד אין טעינה מוקדמת', () => {
  assert.deepEqual(gotoLoadKeys('', ''), []);
  assert.deepEqual(gotoLoadKeys('accPlanning', ''), []);
  assert.deepEqual(gotoLoadKeys('mentor', ''), []);
});

test('הפעמון טוען רק את ההתראות', () => {
  assert.deepEqual(gotoLoadKeys('bell', ''), ['notifications']);
});

/* כפתור "ניהול ההתראות" בוואטסאפ. המסך כבר ב-HTML. מפתח prefs הישן
   חיכה גם ל-loadPreferences (כל השכונות) לפני handleGotoParam, והלחיצה
   נרשמה abandoned בזמן שהסוכן/ת כבר מחובר/ת. */
const loaderSrc = src.match(/async function loadRequestedGoto\(keys, waitPrice\)\{[\s\S]*?\n  \}/);
if (!loaderSrc) throw new Error('loadRequestedGoto לא נמצא ב-crm.js');

function loadRequestedGotoWith(stubs){
  const names = Object.keys(stubs);
  return new Function(...names, `${loaderSrc[0]}\nreturn loadRequestedGoto;`)(...names.map(n => stubs[n]));
}

test('התראות והודעות לא מחכות לשכונות, גם כשהטעינה שלהן תקועה', async () => {
  assert.deepEqual(gotoLoadKeys('accNotifPrefs', ''), ['notifPrefs']);
  assert.deepEqual(gotoLoadKeys('accPrefs', ''), ['prefs']);
  let notifStarted = false;
  let prefsStarted = false;
  const hung = new Promise(() => {});
  const loader = loadRequestedGotoWith({
    propertiesP: () => hung,
    pricingP: () => hung,
    start(key, fn){
      if (key === 'preferences'){ prefsStarted = true; return hung; }
      if (key === 'notifPrefs'){
        notifStarted = true;
        return Promise.resolve().then(fn);
      }
      return hung;
    },
    loadLeads(){ return hung; },
    agent: { id: 'agent', role: 'agent' },
    clientsListP: () => hung,
    loadOpenDemand(){ return hung; },
    crmNeed(){ return hung; },
    loadSharedWithMe(){ return hung; },
    loadAgreements(){ return hung; },
    loadAgenda(){ return hung; },
    loadPendingReviews(){ return hung; },
    loadNotifPrefs(){ return Promise.resolve(); },
    loadPreferences(){ prefsStarted = true; return hung; },
    crmNeedThen(){ return hung; },
    loadNotifications(){ return hung; },
    ADMIN_LOAD_FNS: {},
  });
  const raced = await Promise.race([
    loader(['notifPrefs'], false).then(() => 'opened'),
    new Promise(resolve => setTimeout(() => resolve('hung'), 80)),
  ]);
  assert.equal(raced, 'opened');
  assert.equal(notifStarted, true);
  assert.equal(prefsStarted, false);
});

test('ההגדרות שלי עדיין מחכות לשכונות לפני שהמסך נפתח', async () => {
  const hung = new Promise(() => {});
  const loader = loadRequestedGotoWith({
    propertiesP: () => hung,
    pricingP: () => hung,
    start(key, fn){
      if (key === 'preferences') return hung;
      return Promise.resolve().then(fn);
    },
    loadLeads(){ return hung; },
    agent: { id: 'agent', role: 'agent' },
    clientsListP: () => hung,
    loadOpenDemand(){ return hung; },
    crmNeed(){ return hung; },
    loadSharedWithMe(){ return hung; },
    loadAgreements(){ return hung; },
    loadAgenda(){ return hung; },
    loadPendingReviews(){ return hung; },
    loadNotifPrefs(){ return Promise.resolve(); },
    loadPreferences(){ return hung; },
    crmNeedThen(){ return hung; },
    loadNotifications(){ return hung; },
    ADMIN_LOAD_FNS: {},
  });
  const raced = await Promise.race([
    loader(gotoLoadKeys('accPrefs', ''), false).then(() => 'opened'),
    new Promise(resolve => setTimeout(() => resolve('hung'), 80)),
  ]);
  assert.equal(raced, 'hung');
});

test('יעד ניהול טוען רק את הטעינה שלו, באותו מפתח של adminLoadsP', () => {
  assert.deepEqual(gotoLoadKeys('accRefundQueue', ''), ['adm:refundQueue']);
  assert.deepEqual(gotoLoadKeys('accDealsImport', ''), []);
  const fns = src.match(/const ADMIN_LOAD_FNS = \{([\s\S]*?)\n\};/);
  assert.ok(fns, 'ADMIN_LOAD_FNS לא נמצא');
  const map = src.match(/const ADMIN_GOTO_LOADS = \{([\s\S]*?)\n  \};/);
  assert.ok(map, 'ADMIN_GOTO_LOADS לא נמצא');
  for (const k of map[1].match(/'adm:[A-Za-z]+'/g)) assert.ok(fns[1].includes(k), k + ' חסר ב-ADMIN_LOAD_FNS');
  assert.match(src, /Object\.keys\(ADMIN_LOAD_FNS\)\.map\(k => (?:crmQuiet\()?start\(k, ADMIN_LOAD_FNS\[k\]\)\)?\)/);
});

test('ליד, CMA וקידום מחכים למחיר שכבר התחיל', () => {
  const start = src.indexOf('if (gotoRaw && gotoOpensEarly');
  const block = src.slice(start, start + 1100);
  assert.match(block, /const waitPrice = gotoRaw === 'cma'/);
  assert.ok(block.indexOf('pricingP()') < block.indexOf('revealGotoTarget'));
  assert.match(block, /if \(waitPrice\) await pricingP\(\)/);
  const leads = src.indexOf("key === 'leads'");
  const leadBranch = src.slice(leads, leads + 320);
  assert.ok(leadBranch.includes('pricingP()') && leadBranch.indexOf('pricingP()') < leadBranch.indexOf('loadLeads'));
});

test('קריאה רגילה לא בולעת שגיאה של טעינה שקטה', () => {
  assert.match(leadsJs, /if \(!silent\) openDemandQuiet = false/);
  assert.match(leadsJs, /if \(!openDemandQuiet\) showToast/);
});
