// WS183 (owner, 2026-12-14): "the implementation of the longpress on flashes is
// supposed to create the flashes fold down settings menu to appear seemlessly as
// a layer on top of the homescreen, not as you did now a link to the settings
// card. please create that now and remove what you just did".
//
// So the home FLASHAR heading opens a panel that belongs to the section and
// rises over the home. It carries the same two settings, through the SAME
// writers the settings card uses — a second surface, never a second rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function body(name) {
  const start = src.indexOf(`function ${name}(`);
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
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

test('the home heading opens the panel itself, not the settings card', () => {
  assert.match(src, /addLongPress\(newsToggle, \(\) => openFlashesPanel\(\)\)/,
    'the gesture must reach the fold-down panel');
  assert.doesNotMatch(strip(src), /focusFlashes/,
    'the settings-card link I added first must be gone — its option, its landing '
    + 'code and its name');
  assert.doesNotMatch(strip(src), /markFlashesHeading/,
    'and so must the painted heading mark it carried');
});

// ---- SUPERSEDED 2026-12-14 (WS184, owner) ---------------------------
// WHAT IT SAID: the panel must contain the sources list, both headings and the
// single-source buttons itself. OWNER: "remove the separate buttons for sports
// and news and put the slider ... on the same row as the remaining settings drop
// down button" and "do the same design changes where applicable on the settings
// card. it should look the same". The controls moved into ONE builder both
// surfaces call — which is what makes them look the same.
test('the panel and the settings card share ONE flash-controls block', () => {
  const panel = strip(body('openFlashesPanel'));
  const sheet = strip(body('openSheet'));
  assert.match(panel, /buildFlashesControls\(\)/, 'the panel uses the shared block');
  assert.match(sheet, /buildFlashesControls\(\)/, 'and so does the settings card');
  const builder = strip(body('buildFlashesControls'));
  assert.match(builder, /saveNewsSelection\(/, 'sources write through the same store');
  assert.match(builder, /saveNewsCount\(/, 'and so does the count');
  assert.match(builder, /NEWS_SOURCE_ORDER/, 'the multi-source list is the source of truth');
  assert.doesNotMatch(builder, /NEWS_SINGLE/,
    'the Nyheter / Sport shortcut buttons are gone at the owner\'s request');
  // One row: dropdown left, slider right.
  assert.match(builder, /class: 'setting-row flashes-row'[\s\S]*?multiBtn,[\s\S]*?setting-slider-wrap/,
    'the dropdown must sit left of the slider in ONE row');
});

test('it closes on a tap anywhere outside, and the home re-reads the choices', () => {
  const panel = strip(body('openFlashesPanel'));
  assert.match(panel, /overlay\.addEventListener\('click', \(e\) => \{ if \(e\.target === overlay\) close\(\); \}\)/,
    'a tap on the backdrop is the "goes away" the owner asked for');
  assert.match(panel, /renderHome\(\);[\s\S]*?\}$/,
    'closing must repaint the home, or the Flashes section still shows the old '
    + 'sources and count');
});