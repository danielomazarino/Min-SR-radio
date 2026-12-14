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

/** Brace-match a named function out of app.js. */
function grabFn(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} must exist`);
  let i = src.indexOf('(', start), p = 0;
  for (; i < src.length; i++) {
    if (src[i] === '(') p++;
    else if (src[i] === ')') { p--; if (p === 0) { i++; break; } }
  }
  while (i < src.length && src[i] !== '{') i++;
  let d = 0, end = i;
  for (; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  return src.slice(start, end + 1);
}

const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

test('the home heading opens the panel itself, not the settings card', () => {
  assert.match(src, /addLongPress\(newsToggle, \(\) => openFlashesPanel\(\)\)/,
    'the gesture must reach the fold-down panel');
  assert.doesNotMatch(strip(src), /focusFlashes/,
    'the settings-card link I added first must be gone — its option, its landing '
    + 'code and its name');
  // ---- RESTATED 2026-12-14 (WS187, owner): "the header doesn't become blue".
  // The mark is back for THIS panel only; what stays gone is the settings-card
  // route it originally rode in on.
  assert.match(strip(body('openFlashesPanel')), /markFlashesHeading\(true\)/,
    'opening the panel marks the home heading');
  assert.match(strip(body('openFlashesPanel')), /markFlashesHeading\(false\)/,
    'and closing it clears the mark');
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
  assert.match(panel, /buildFlashesControls\(/, 'the panel uses the shared block');
  assert.match(sheet, /buildFlashesControls\(/, 'and so does the settings card');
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

// ---- WS187 (owner, 2026-12-14): "the card to open with the selection choices
// expanded by default, and if the user folds it, that the app remembers it next
// time ... in settings card always start folded".
test('the panel remembers its folded state; the settings card never does', () => {
  const panel = strip(body('openFlashesPanel'));
  assert.match(panel, /startExpanded: loadFlashesPanelOpen\(\)/,
    'the panel must open in the state it was left in');
  assert.match(panel, /onExpandedChange: saveFlashesPanelOpen/,
    'and must write that state when the owner folds it');
  const builder = strip(body('buildFlashesControls'));
  assert.match(builder, /if \(startExpanded\) \{[\s\S]*?feedPanel\.hidden = false;/,
    'the starting state is the caller\'s decision, not the builder\'s');
  const sheet = strip(body('openSheet'));
  assert.match(sheet, /buildFlashesControls\(\);/,
    'the settings card passes nothing, so it always starts folded');
});

test('the remembered state defaults to expanded, and a fold survives', () => {
  // Executed: the real loader against a stub store.
  const fn = new Function('localStorage', `
    const FLASHES_PANEL_OPEN_KEY = 'minradio.flashesPanelOpen.v1';
    ${grabFn('loadFlashesPanelOpen')}
    ${grabFn('saveFlashesPanelOpen')}
    return { loadFlashesPanelOpen, saveFlashesPanelOpen };
  `);
  const store = new Map();
  const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const w = fn(ls);
  assert.equal(w.loadFlashesPanelOpen(), true, 'first ever open is expanded');
  w.saveFlashesPanelOpen(false);
  assert.equal(w.loadFlashesPanelOpen(), false, 'a fold is remembered');
  w.saveFlashesPanelOpen(true);
  assert.equal(w.loadFlashesPanelOpen(), true, 'and so is an expansion');
});
