/* עוזרי הסריקה ב-Govmap. מדביקים את כל הקובץ ב-javascript_tool, פעם אחת לכל טעינת עמוד.
   נבדק על הממשק של 29.12.2026. הפקודות: SKILL.md, שלב 3. */
{
const sleep = ms => new Promise(r => setTimeout(r, ms)), $$ = s => [...document.querySelectorAll(s)];
const G = window.__G = { file: {}, failed: {}, last: '', busy: Promise.resolve() };
try { const s = JSON.parse(localStorage.getItem('shuk_deals') || 'null'); if (s) { G.file = s.file || {}; G.failed = s.failed || {}; } } catch (e) {}
G.save = () => { try { localStorage.setItem('shuk_deals', JSON.stringify({ file: G.file, failed: G.failed })); G.full = false; } catch (e) { G.full = true; } };
/* הטבלה קובעת כמה שורות להציג לפי גובה החלון: כך כל 1,500 בעמוד אחד */
Object.defineProperty(window, 'innerHeight', { get: () => 80000, configurable: true }); window.dispatchEvent(new Event('resize'));
G.tx = c => { const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), o = []; let n; while (n = w.nextNode()) { const s = n.data.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim(); if (s) o.push(s); } return o; };
G.nz = s => s.replace(/[-\u2013]/g, ' ').replace(/יי/g, 'י').replace(/\s+/g, ' ').trim();
const no = s => !s || s === '-' || s === 'אין מידע' || s === 'ללא מידע';
const num = s => { const m = String(s || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const iso = d => { const [a, b, c] = d.split('.'); return `${c}-${b}-${a}`; };
/* gush, helka, tat, date, price, sqm, street, house, hood, type, rooms, floor, parts.
   רק השורה הראשונה בתא המחיר היא המחיר; אחריה "מחיר לא סטנדרטי" ופירוט "נמכר ב-N חלקים" */
G.row = tr => { const c = [...tr.children].map(G.tx); if (c.length < 8 || !/^\d\d\.\d\d\.\d{4}$/.test(c[1][0] || '')) return null;
  const [g, h, t] = (c[2][0] || '').split('-'), a = c[0][0], p = c[7]; let st = null, hn = null;
  if (!no(a)) { const m = a.match(/^(.*?)\s+(\d+\S*)$/); if (m) { st = m[1]; hn = m[2]; } else st = a; }
  const parts = p.some(x => /^נמכר ב/.test(x)) ? p.slice(1).filter(x => /₪/.test(x)).map(num) : [];
  return [g, h, t || null, iso(c[1][0]), num(p[0]), num(c[6][0]), st, hn, no(c[0][1]) ? null : c[0][1], no(c[3][0]) ? null : c[3][0], num(c[4][0]), no(c[5][0]) ? null : c[5][0], parts.length > 1 ? parts.join(',') : null]; };
const leaf = re => $$('span,div').filter(e => e.children.length === 0 && re.test((e.textContent || '').trim()));
G.fire = (x, y) => { const t = document.elementFromPoint(x, y); if (!t) return; const o = { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, pointerType: 'mouse', view: window };
  t.dispatchEvent(new PointerEvent('pointerdown', o)); t.dispatchEvent(new MouseEvent('mousedown', o)); o.buttons = 0; t.dispatchEvent(new PointerEvent('pointerup', o)); t.dispatchEvent(new MouseEvent('mouseup', o)); t.dispatchEvent(new MouseEvent('click', o)); };
G.close = () => { let p = leaf(/^עסקאות נדל/)[0]; for (let i = 0; i < 4 && p; i++) { p = p.parentElement; const b = p && p.querySelector('button'); if (b) { b.click(); return 1; } } return 0; };
G.results = addr => leaf(addr ? /^כתובת$/ : /^יישוב$/).map(e => { let b = e.parentElement; while (b && G.tx(b).length < 2) b = b.parentElement; return b; }).filter(Boolean);
/* המתאר של היישוב הוא קו כחול בלי מילוי (לא תמיד מוצג); חלקות עם עסקאות - קו סגול.
   יש מתאר: הסגול שבתוכו, הקרוב למרכזו. אין: הסגול הקרוב למרכז המפה */
G.pick = () => { const c = document.querySelector('canvas'), W = c.width, H = c.height, sx = W / c.getBoundingClientRect().width, d = c.getContext('2d').getImageData(0, 0, W, H).data, S = 2, gw = W >> 1, gh = H >> 1;
  const vi = i => d[i + 2] > 180 && d[i] < 130 && d[i + 1] < 90, wl = i => d[i] <= 75 && d[i + 1] >= 85 && d[i + 1] <= 135 && d[i + 2] >= 135 && d[i + 2] <= 190, wall = new Uint8Array(gw * gh); let nw = 0;
  for (let y = 0; y < gh * 2; y++) for (let x = 0; x < gw * 2; x++) if (wl((y * W + x) * 4)) { nw++; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const X = (x >> 1) + a, Y = (y >> 1) + b; if (X >= 0 && Y >= 0 && X < gw && Y < gh) wall[Y * gw + X] = 1; } }
  const out = new Uint8Array(gw * gh), st = [], pu = q => { if (!out[q] && !wall[q]) { out[q] = 1; st.push(q); } };
  for (let x = 0; x < gw; x++) { pu(x); pu((gh - 1) * gw + x); } for (let y = 0; y < gh; y++) { pu(y * gw); pu(y * gw + gw - 1); }
  while (st.length) { const p = st.pop(), x = p % gw, y = (p - x) / gw; if (x) pu(p - 1); if (x < gw - 1) pu(p + 1); if (y) pu(p - gw); if (y < gh - 1) pu(p + gw); }
  let n = 0, cx = 0, cy = 0; for (let q = 0; q < gw * gh; q++) if (!out[q] && !wall[q]) { n++; cx += q % gw; cy += (q - q % gw) / gw; }
  const poly = nw >= 60 && n >= 40; if (poly) { cx /= n; cy /= n; } else { cx = gw / 2; cy = gh / 2; }
  const cand = []; for (let q = 0; q < gw * gh; q++) { const x = q % gw, y = (q - x) / gw; if ((poly ? (!out[q] && !wall[q]) : Math.hypot(x - cx, y - cy) < 110) && vi((y * S * W + x * S) * 4) && y * S / sx > 90) cand.push([x * S / sx, y * S / sx, Math.hypot(x - cx, y - cy)]); }
  cand.sort((a, b) => a[2] - b[2]); const pts = []; for (const p of cand) { if (pts.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 40)) pts.push([Math.round(p[0]), Math.round(p[1])]); if (pts.length > 2) break; }
  return { poly, n, pts }; };
const tabs = () => leaf(/^עסקאות ב/), town = () => tabs().find(e => /^עסקאות ביישוב/.test(e.textContent.trim()));
const cards = () => leaf(/^צפייה בנתוני עסקאות/).map(e => ({ btn: e.closest('[role=button],button') || e.parentElement, txt: G.nz(G.tx(e.closest('[class*=cardContainer]') || e.parentElement.parentElement.parentElement).join(' ')) }));
const log = (n, m) => (G.last = n + ': ' + m);
const fail = (n, m) => { G.failed[n] = m; delete G.file[n]; G.save(); return log(n, 'FAIL ' + m); };
async function go(name, from, o) {
  const names = [name].concat(o.alias || []).map(G.nz); let el;
  for (let i = 0; i < 16 && !el; i++) { const rs = G.results(o.addr); el = o.addr ? rs.find(b => names.some(n => G.nz(G.tx(b).join(' ')).includes(n))) : rs.find(b => names.includes(G.nz(G.tx(b)[0]))); if (!el) await sleep(400); }
  if (!el) return fail(name, 'שם: לא נמצא בחיפוש. הוצעו: ' + G.results(o.addr).slice(0, 4).map(b => G.tx(b)[0]).join(', '));
  const r = el.getBoundingClientRect(); G.fire(r.x + r.width / 2, r.y + r.height / 2); await sleep(o.addr ? 4000 : 2500);
  let pk, prev = ''; for (let i = 0; i < 8; i++) { pk = G.pick(); const k = JSON.stringify(pk); if (pk.pts.length && k === prev) break; prev = k; await sleep(900); }
  if (!pk.pts.length) return fail(name, 'אין נתונים: אין חלקות עם עסקאות בתחום היישוב');
  let other = '';
  for (const [x, y] of pk.pts) {
    G.close(); await sleep(500); G.fire(x, y); let cs = [];
    for (let k = 0; k < 16; k++) { await sleep(400); if (tabs().length) break; cs = cards(); if (cs.length) break; }
    if (!tabs().length && cs.length) { const c = cs.find(c => names.some(n => c.txt.includes(' ' + n + ' בוצעו'))); if (!c) { other = cs[0].txt.slice(0, 60); continue; } c.btn.click(); for (let k = 0; k < 20 && !tabs().length; k++) await sleep(400); }
    const t = town(); if (!t) continue;
    /* הטבלה מוכנה רק כשמספר השורות הוא המספר שבלשונית: לפני כן אלה עסקאות החלקה */
    const total = Number((t.textContent.match(/\d+/) || [0])[0]), want = Math.min(total, 1500); (t.closest('button') || t.parentElement).click();
    let trs = []; for (let k = 0; k < 60; k++) { await sleep(400); trs = $$('table tr'); if (trs.length - 1 === want) break; }
    if (trs.length - 1 !== want) return fail(name, 'הטבלה לא נטענה: ' + (trs.length - 1) + ' מתוך ' + want);
    const all = trs.map(G.row).filter(Boolean), rows = all.filter(r => r[3] >= from), oldest = all.length ? all[all.length - 1][3] : null, g = {};
    rows.forEach(r => g[r[0]] = (g[r[0]] || 0) + 1); delete G.failed[name];
    G.file[name] = { name, from, total, oldest, capped: total > 1500 && oldest >= from, poly: pk.poly, count: rows.length, rows }; G.save();
    return log(name, `OK ${rows.length} מתוך ${total}, ישנה ${oldest}${G.file[name].capped ? ' CAPPED' : ''}${all.length < want ? ' DROPPED ' + (want - all.length) : ''}${pk.poly || o.addr ? '' : ' NOPOLY'} גושים ${Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x.join(':')).join(' ')}`);
  }
  return fail(name, other ? 'עיר אחרת: ' + other : 'אין נתונים: אין לשונית "עסקאות ביישוב"');
}
/* o: {alias: ['שם נוסף'], addr: true}. יישוב אחד בכל רגע: קריאה שנייה מחכה לראשונה */
G.run = (name, from, o) => { const p = G.busy.then(async () => { G.last = 'pending ' + name; try { return await go(name, from, o || {}); } catch (e) { return fail(name, 'תקלה: ' + e.message); } finally { G.close(); } }); G.busy = p.catch(() => 0); return Promise.race([p, sleep(25000).then(() => 'WAIT ' + name)]); };
G.wait = async () => { for (let i = 0; i < 48 && /^pending/.test(G.last); i++) await sleep(500); return G.last; };
G.status = () => { const s = Object.values(G.file); return s.length + ' יישובים, ' + s.reduce((n, x) => n + x.count, 0) + ' עסקאות. נכשלו: ' + JSON.stringify(G.failed) + (G.full ? '. NOTSAVED' : ''); };
G.drop = n => { delete G.file[n]; delete G.failed[n]; G.save(); return G.status(); };
G.dl = () => { const s = Object.values(G.file), failed = Object.entries(G.failed).map(([name, error]) => ({ name, error })), d = new Date(), fn = `govmap-deals-${d.toISOString().slice(0, 10)}-${s.length}.json`, a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'govmap-deals', version: 1, created: d.toISOString(), settlements: s, failed })], { type: 'application/json' })); a.download = fn; document.body.appendChild(a); a.click(); a.remove(); return fn + ' | ' + G.status(); };
G.reset = () => { G.file = {}; G.failed = {}; G.save(); return 'reset'; };
}
'מוכן. ' + window.__G.status()
