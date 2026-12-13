// WS178 (owner, 2026-12-13): "longpress on the headers kanaler and poddar make
// the icons wiggle like they do on ios ... then build so that the user can
// reorganise the sort order from the home screen directly and make sure that it
// syncs with the settings order".
//
// The failure this must catch is a home-screen order stored somewhere the
// settings list does not read: the icons would look rearranged until the next
// render, then snap back. Both surfaces must write and read the ONE order key.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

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

test('a long-press on either section heading arms the reorder mode', () => {
  const build = strip(body('buildIconSection'));
  assert.match(build, /addLongPress\(heading, \(\) => startHomeReorder\(kind, sec, scroller\)\)/,
    'the HEADING is the handle — the icons keep their tap-to-play and '
    + 'long-press-to-open-card meanings until the mode is armed');
  const start = body('startHomeReorder');
  assert.match(start, /class: 'reorder-done'/,
    'there must be a way out that is not a hidden gesture');
});

test('the mode takes the taps, so the icon handlers stay untouched', () => {
  const start = body('startHomeReorder');
  assert.match(start, /class: 'reorder-shield'/,
    'a transparent layer over the row is what stops a tap in the row from '
    + 'playing or opening a card while rearranging');
  // The suite extracts the icon's onclick and executes it with a fixed argument
  // list; a guard inside it that reads `sec` broke two guards (measured). The
  // shield exists so that guard is not needed.
  const build = strip(body('buildIconSection'));
  const click = build.slice(build.indexOf('onclick: () => {'), build.indexOf('onclick: () => {') + 400);
  assert.doesNotMatch(click, /reordering/,
    'the icon click handler must not consult the reorder state — the shield '
    + 'already prevents it from being reached');
});

test('the drop writes the ONE order key both surfaces read', () => {
  const start = body('startHomeReorder');
  assert.match(start, /persistHomeRowOrder\(kind, order\)/,
    'letting go must write the order, or the row snaps back on the next render');
  const persist = body('persistHomeRowOrder');
  assert.match(persist, /persistPodcastRowOrder\(order\)/,
    'podcasts go into the same key the settings sheet reads');
  assert.match(persist, /persistChannelRowOrder\(order\)/,
    'and so do channels');
  // Provider stores keep their own members, in the dragged relative order: the
  // settings sheet reads BOTH, so a stale slice would undo half the drag.
  assert.match(persist, /saveExternalPodcasts\(/,
    'external podcasts must follow the drag in their own store');
  assert.match(persist, /saveBauerFavorites\(/,
    'Bauer channels too');
  assert.match(persist, /saveIntlFavorites\(/,
    'and international channels');
});

test('the wiggle is the iOS idiom, and it stops when the mode does', () => {
  assert.match(css, /@keyframes sr-wiggle/,
    'the row must actually jiggle, or the mode is invisible');
  assert.match(css, /\.section\.reordering \.stream-icon\.wiggle \{[^}]*animation: sr-wiggle/,
    'and only while rearranging');
  const start = body('startHomeReorder');
  assert.match(start, /classList\.remove\('wiggle', 'dragging'\)/,
    'the animation must be removed on exit, not left running');
});