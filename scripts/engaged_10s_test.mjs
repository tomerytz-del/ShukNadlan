/* engaged_10s: 10 שניות מצטברות, עצירה כשהלשונית מוסתרת, פעם אחת,
   רק /agency-signup, ובלי שאילתה. השעון מזויף - אין המתנה אמיתית.

       node --test scripts/engaged_10s_test.mjs
*/

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../assets/engaged-10s.js', import.meta.url), 'utf8');

function boot(pathname, opts = {}) {
  let now = 0;
  let hidden = !!opts.hidden;
  const timers = [];
  let seq = 1;
  const pushes = [];
  const tracked = [];
  const listeners = [];
  const doc = {
    get hidden() { return hidden; },
    addEventListener(type, fn) {
      if (type === 'visibilitychange') listeners.push(fn);
    },
    removeEventListener(type, fn) {
      if (type !== 'visibilitychange') return;
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  const sandbox = {
    document: doc,
    location: { pathname, search: opts.search || '' },
    Date: { now: () => now },
    setTimeout(fn, ms) {
      const id = seq++;
      timers.push({ id, fn, at: now + ms, cleared: false });
      return id;
    },
    clearTimeout(id) {
      const t = timers.find((item) => item.id === id);
      if (t) t.cleared = true;
    },
    dataLayer: { push(payload) { pushes.push(JSON.parse(JSON.stringify(payload))); } },
  };
  sandbox.window = sandbox;
  if (opts.shukTrack) {
    sandbox.shukTrack = (name, params) => {
      tracked.push({ name, params: JSON.parse(JSON.stringify(params)) });
      sandbox.dataLayer.push(Object.assign({ event: name }, params));
    };
  }
  vm.runInNewContext(SRC, sandbox);

  function advance(ms) {
    const target = now + ms;
    for (;;) {
      const due = timers
        .filter((t) => !t.cleared && t.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id);
      if (!due.length) break;
      const t = due[0];
      now = t.at;
      t.cleared = true;
      t.fn();
    }
    now = target;
  }

  function setHidden(value) {
    hidden = value;
    listeners.slice().forEach((fn) => fn());
  }

  return { pushes, tracked, advance, setHidden, listeners };
}

test('fires once at 10 visible seconds with path only', () => {
  const page = boot('/agency-signup', { search: '?email=secret@example.com&phone=050' });
  page.advance(9999);
  assert.equal(page.pushes.length, 0);
  page.advance(1);
  assert.equal(page.pushes.length, 1);
  assert.deepEqual(page.pushes[0], { event: 'engaged_10s', page_path: '/agency-signup' });
  page.advance(60000);
  assert.equal(page.pushes.length, 1);
  assert.equal(JSON.stringify(page.pushes).includes('secret'), false);
  assert.equal(JSON.stringify(page.pushes).includes('050'), false);
});

test('pauses while document.hidden and resumes the remainder', () => {
  const page = boot('/agency-signup');
  page.advance(3000);
  page.setHidden(true);
  page.advance(120000);
  assert.equal(page.pushes.length, 0);
  page.setHidden(false);
  page.advance(3000);
  page.setHidden(true);
  page.advance(8000);
  assert.equal(page.pushes.length, 0);
  page.setHidden(false);
  page.advance(3999);
  assert.equal(page.pushes.length, 0);
  page.advance(1);
  assert.equal(page.pushes.length, 1);
});

test('a hidden tab does not start until it is visible', () => {
  const page = boot('/agency-signup', { hidden: true });
  page.advance(20000);
  assert.equal(page.pushes.length, 0);
  page.setHidden(false);
  page.advance(10000);
  assert.equal(page.pushes.length, 1);
});

test('other paths, the html suffix and a trailing slash', () => {
  const other = boot('/pricing');
  other.advance(20000);
  assert.equal(other.pushes.length, 0);
  assert.equal(other.listeners.length, 0);

  const html = boot('/agency-signup.html');
  html.advance(10000);
  assert.equal(html.pushes[0].page_path, '/agency-signup');

  const slash = boot('/agency-signup/');
  slash.advance(10000);
  assert.equal(slash.pushes[0].page_path, '/agency-signup');
});

test('shukTrack is used when it exists, still once, still without the query', () => {
  const page = boot('/agency-signup', {
    shukTrack: true,
    search: '?email=secret@example.com',
  });
  page.advance(10000);
  assert.equal(page.tracked.length, 1);
  assert.equal(page.tracked[0].name, 'engaged_10s');
  assert.deepEqual(page.tracked[0].params, { page_path: '/agency-signup' });
  assert.equal(page.pushes.length, 1);
  assert.equal(JSON.stringify(page.pushes).includes('secret'), false);
});
