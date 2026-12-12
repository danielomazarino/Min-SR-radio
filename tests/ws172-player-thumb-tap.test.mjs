// WS172 (owner, 2026-12-12): "check if the is any functionality connected to
// the smaller image attached in the player. if not make it open the full player
// with its existing functionality of showing artwork etcetera, no changes to
// the full player just a new ability to open it from the small images".
//
// MEASURED BEFORE: that cover was a plain DIV with aria-hidden="true", no role
// and no handler — a tap did nothing. After: it opens the SAME openAlbumView()
// the bigger cover in the expanded panel has used since WS103.
//
// The failure this must catch is a control that looks like one and is not (a
// div with a cursor and no handler), and the opposite one: an element hidden
// from assistive tech becoming the only way to reach a surface.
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

const render = body('renderPlayer');

test('the row cover opens the album view when there is artwork to look at', () => {
  // Locate the row cover's construction, not the mini-bar's (two elements share
  // the class). The row one is the plain `el('div'` form followed by the img
  // fallback used only when `thumbOpenable` is true.
  const at = render.indexOf('const thumbOpenable');
  assert.ok(at > -1, 'the row cover must be built behind an artwork check');
  const block = render.slice(at, at + 1400);
  assert.match(block, /onclick: \(\) => openAlbumView\(\)/,
    'a tap on the row cover must open the full view — the same function the '
    + 'bigger cover uses, not a second implementation');
  assert.match(block, /role: 'button'/,
    'it must be a control in the accessibility tree, or it is decoration that '
    + 'responds to a finger');
  assert.match(block, /'aria-label': `Visa stor bild: \$\{cur\.title \|\| ''\}`/,
    'the control must say what it does');
});

test('the placeholder stays inert and hidden from assistive tech', () => {
  const at = render.indexOf('const thumbOpenable');
  const block = render.slice(at, at + 1400);
  assert.match(block, /: \{ 'aria-hidden': 'true' \}/,
    'with no artwork the box is the ♪ placeholder: hidden, and not a button '
    + 'that opens nothing');
});

test('the full view itself is unchanged by this workstream', () => {
  const view = body('openAlbumView');
  assert.match(view, /albumViewRepaint = paint;/,
    'the view keeps its one repaint hook');
  assert.doesNotMatch(view, /thumbOpenable/,
    'the new affordance belongs to the player row; the view must not gain a '
    + 'second entry point of its own');
  const tap = css.match(/^\.player-thumb-tap \{([^}]*)\}/m);
  assert.ok(tap, 'the tappable cover must be marked in CSS');
  assert.match(tap[1], /cursor:\s*zoom-in/,
    'it must read as something that enlarges, matching the bigger cover');
});