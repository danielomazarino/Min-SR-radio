/**
 * WS193 — the blank app: a header, and nothing under it.
 *
 * OWNER (2026-12-14): "i clicked on the pwa app icon a minute ago, and it
 * opened like attached" — the Min Radio header, an empty screen.
 *
 * MEASURED cause, reproduced in the browser: the service worker cached WHATEVER
 * the network returned, including a 404, and let the browser's HTTP cache answer
 * for the shell. GitHub Pages publishes a deploy's files over several minutes,
 * and the bundle's hashed name changes with every build, so a client could hold
 * an index.html from before the deploy naming a bundle that had just been
 * deleted. The script 404'd, the static header still painted, and the cached 404
 * kept it broken after the file existed again.
 *
 * Proven both ways at 390x757 with the bundle hidden from the server:
 *   old worker -> body text was exactly "Min Radio", no welcome screen
 *   this worker -> the welcome screen rendered from the cache
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const fetchHandler = sw.slice(sw.indexOf("self.addEventListener('fetch'"));

test('WS193: a failed response is never cached', () => {
  assert.match(fetchHandler, /if \(!res\.ok\) \{/,
    'the handler must branch on a failed response');
  const guardAt = fetchHandler.indexOf('if (!res.ok) {');
  const putAt = fetchHandler.indexOf('c.put(');
  assert.ok(guardAt > -1 && guardAt < putAt,
    'the guard must come BEFORE the write, or a 404 is stored as if it were the app');
  // And when one is cached, the cached copy is what the user gets.
  assert.match(fetchHandler, /caches\.match\(event\.request, { cacheName: CACHE_NAME }\)\.then\(\(cached\) => cached \|\| res\)/,
    'a failed fetch must fall back to the cached copy before the failure');
});

test('WS193: a navigation asks the network for the shell', () => {
  // The HTML names the bundle. If the HTML may come from the browser's HTTP
  // cache while the bundle's name has changed, the two can disagree — which is
  // exactly the blank screen.
  assert.match(fetchHandler, /const isNavigation = event\.request\.mode === 'navigate';/,
    'navigations must be recognised');
  assert.match(fetchHandler, /fetch\(event\.request, isNavigation \? \{ cache: 'no-store' \} : undefined\)/,
    'and fetched past the HTTP cache');
  // Offline must still work: the cache fallback stays.
  assert.match(fetchHandler, /caches\.match\('\.\/index\.html', { cacheName: CACHE_NAME }\)/,
    'the offline fallback to the shell must remain');
});

import vm from 'node:vm';

function worker(caches) {
  const handlers = {};
  vm.runInNewContext(sw, {
    self: {
      location: { origin: 'https://example.org' },
      addEventListener(name, fn) { handlers[name] = fn; },
      clients: { claim() {} },
    },
    caches, URL, Response,
    fetch: async () => { throw new Error('offline'); },
  });
  return handlers;
}

test('activation removes only obsolete Min Radio caches', async () => {
  const current = sw.match(/const CACHE_NAME = '([^']+)'/)[1];
  const deleted = [];
  const handlers = worker({
    keys: async () => [current, 'minradio-old', 'another-app'],
    delete: async key => deleted.push(key),
  });
  await new Promise(resolve => handlers.activate({ waitUntil: resolve }));
  assert.deepEqual(deleted, ['minradio-old']);
});

test('offline shell is reserved for navigation and cached assets still work', async () => {
  const handlers = worker({
    match: async key => key === './index.html' ? 'shell' : key.url.endsWith('.css') ? 'styles' : undefined,
  });
  const request = (path, mode) => new Promise(resolve => handlers.fetch({
    request: { url: 'https://example.org/' + path, method: 'GET', mode },
    respondWith: resolve,
  }));
  assert.equal(await request('?deep', 'navigate'), 'shell');
  assert.equal(await request('app.css', 'cors'), 'styles');
  assert.equal((await request('missing.png', 'no-cors')).type, 'error');
});
