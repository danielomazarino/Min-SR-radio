// WS177 (owner, 2026-12-13): "add search programs that are not sent as podcasts
// so that they show up also in the podcast search result".
//
// The defect: the catalogue was `filter=program.haspod`, i.e. only the 349
// programmes SR publishes a podcast feed for. Andliga sånger and Jazzradion air
// with full episodes and are not podcasted, so the search — the only way into
// the long list — could not find them, and a saved id could not be drawn.
// MEASURED: the unfiltered index answers with all 486 programmes in one page,
// contains both, and contains no radio channels (P1/P3), so the podcast rows
// gain no channel duplicates.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function body(name) {
  const start = src.indexOf(`async function ${name}(`);
  assert.ok(start > -1, `${name} must exist`);
  const sigEnd = src.indexOf(') {', start);
  const open = src.indexOf('{', sigEnd);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`${name} body did not close`);
}

/** Drop comments: this file's own docs name the old filter, and the code under
 * test must not be judged by its comments. */
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

test('the podcast catalogue is every SR programme, not only the podcasted ones', () => {
  const fn = strip(body('fetchPodcasts'));
  assert.doesNotMatch(fn, /program\.haspod/,
    'the haspod filter is what hid Andliga sånger and Jazzradion from the search');
  // One page must hold the whole list, or the search silently covers a subset.
  assert.match(fn, /size=500&pagination=true/,
    'the query must ask for the whole catalogue in one page (486 measured)');
  assert.match(fn, /programs\/index\?format=json/,
    'it must still be SR program documents, in the same shape the row builder reads');
});

test('the search is client-side over that one catalogue', () => {
  // The settings search filters the list it was handed; if the list is the
  // podcast catalogue, widening that catalogue is the whole fix.
  const load = body('loadItems');
  assert.match(load, /fetchPodcasts\(\)/,
    'the podcasts tab must load its rows from the catalogue under test');
  assert.match(src, /state\.podcasts = results\[1\]\.value/,
    'and the boot path must put it in state.podcasts, which the home row and the '
    + 'search both read');
});