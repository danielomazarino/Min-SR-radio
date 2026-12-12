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

// SUPERSEDED 2026-12-12 (WS173, owner): "can we make the full player open from
// all places also when no artwork is present". This file used to assert that the
// row cover was a control ONLY when artwork existed, and that the ♪ box stayed
// hidden and inert. The owner asked for the opposite, so the property is
// restated to the stronger one: EVERY row cover is a control, and the view it
// opens handles the missing picture itself.
test('the row cover opens the album view, with or without artwork', () => {
  const at = render.indexOf('// WS173: ALWAYS a control');
  assert.ok(at > -1, 'the row cover must be built as an unconditional control');
  const block = render.slice(at, at + 1200);
  assert.match(block, /onclick: \(\) => openAlbumView\(\)/,
    'a tap on the row cover must open the full view — the same function the '
    + 'bigger cover uses, not a second implementation');
  assert.match(block, /role: 'button'/,
    'it must be a control in the accessibility tree, or it is decoration that '
    + 'responds to a finger');
  assert.match(block, /'aria-label': `Visa stor bild: \$\{cur\.title \|\| ''\}`/,
    'the control must say what it does');
});

test('the ♪ box is a control too — the view opens without a picture', () => {
  const at = render.indexOf('// WS173: ALWAYS a control');
  const block = render.slice(at, at + 1200);
  assert.doesNotMatch(block, /aria-hidden/,
    'the ♪ box is a way in now, so it must not be hidden from assistive tech');
  assert.match(block, /player-thumb-letter/,
    'and it still renders its letter when there is no image');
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