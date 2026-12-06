import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);

// ---------------------------------------------------------------------------
// WS118 — the last news flash must be reachable above the minimised player.
//
// OWNER, with screenshots: "even with the minimised player the last news is
// not visible ... it's good if we can show the last flash."
//
// MEASURED in the driven browser before the fix (390x844, mini-bar up): the
// news scroller's 4-row cap ended BELOW the bar's top edge, its content fitted
// its own height, so it had NO internal scroll range and its last row was
// painted behind the fixed bar. The fix caps the scroller to the space above
// the bar, which gives it a real scroll range.
//
// These tests EXECUTE the real function extracted from app.js (AGENTS.md §7):
// the scrolled-page case is the one that separates the correct document-space
// arithmetic from a naive viewport-space one, so it cannot pass by accident.
// ---------------------------------------------------------------------------

/** Extract a function by brace matching (same helper shape as WS114's test). */
function grab(name, src = APP) {
  const decl = src.indexOf(`function ${name}(`);
  const asyncDecl = src.indexOf(`async function ${name}(`);
  const arrow = src.indexOf(`const ${name} = `);
  let from = -1;
  if (asyncDecl !== -1) from = asyncDecl;
  else if (decl !== -1) from = decl;
  else if (arrow !== -1) from = arrow;
  assert.notEqual(from, -1, `${name} must exist in app.js`);
  let i = src.indexOf('(', from);
  let p = 0;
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
  return src.slice(from, end + 1);
}

/**
 * Run the REAL syncNewsScrollerHeight against stubs.
 * `rectTop` is the scroller's viewport top, so the document top is
 * rectTop + scrollY. The mini-bar's settled top is innerHeight - offsetHeight;
 * its getBoundingClientRect() deliberately reports the swipe transform's value
 * (762.6) so a rect-based implementation would be caught.
 */
function run({ mini = true, visible = true, hidden = false, noScroller = false,
  scrollY = 0, rectTop = 477, innerHeight = 757, offsetHeight = 56 } = {}) {
  const style = {};
  const scroller = {
    getClientRects: () => (hidden ? [] : [{}]),
    getBoundingClientRect: () => ({ top: rectTop }),
    style,
  };
  const document = {
    querySelector: (sel) => (noScroller || sel !== '.news-scroller' ? null : scroller),
  };
  const window = { scrollY, innerHeight };
  const $player = {
    classList: {
      contains: (c) => (visible || c !== 'visible') && (mini || c !== 'minimized'),
    },
    offsetHeight,
    // The measured drag offset at the moment minimizePlayer() runs. The old
    // rect-based cap read this and came out 276px; the settled top is 701.
    getBoundingClientRect: () => ({ top: 762.6 }),
  };
  const factory = new Function('document', 'window', '$player', `return (${grab('syncNewsScrollerHeight')});`);
  factory(document, window, $player)();
  return style.maxHeight;
}

test('WS118b: the cap uses the bar SETTLED top, not the swipe transform', () => {
  // innerHeight 757 - offsetHeight 56 = 701; 701 - 477 - 8 = 216. The rect
  // (762.6) would give 276 and put the last row back behind the bar.
  assert.equal(run(), '216px');
  assert.notEqual(run(), '276px', 'the swipe transform must not influence the cap');
});

test('WS118: the cap uses the scroller DOCUMENT position, not its viewport position', () => {
  // Same page, scrolled down 100px: rect.top is 377, but the document top is
  // still 477, so the cap must not change. A viewport-space implementation
  // would return 701-377-8 = 316px and this case would catch it.
  assert.equal(run({ scrollY: 100, rectTop: 377 }), '216px');
  assert.notEqual(run({ scrollY: 100, rectTop: 377 }), '316px');
});

test('WS118: no mini-bar means the CSS 4-row cap is restored', () => {
  assert.equal(run({ mini: false }), '', 'a restored player must clear the inline cap');
  assert.equal(run({ visible: false }), '', 'a closed player must clear the inline cap');
});

test('WS118: a very short viewport keeps one row (106px floor)', () => {
  // Settled top 500 - 56 = 444; 444 - 477 - 8 = -41, which would hide the list.
  assert.equal(run({ innerHeight: 500 }), '106px');
});

test('WS118: nothing to measure is a no-op, not a throw', () => {
  assert.equal(run({ noScroller: true }), undefined);
  assert.equal(run({ hidden: true }), undefined, 'collapsed news is display:none');
});

test('WS118: the cap is applied on every path that changes the bar or the fold', () => {
  // Reachability (AGENTS.md §7a): the function must be called from the paths
  // the owner uses -- the home render (via the fold), the swipe that minimises,
  // the restore, and a viewport change.
  assert.match(grab('updateNewsFold'), /syncNewsScrollerHeight\(\)/,
    'the home render and fold toggles must re-measure');
  assert.match(grab('minimizePlayer'), /syncNewsScrollerHeight\(\)/,
    'the swipe-to-minimise path must re-measure');
  assert.match(grab('restorePlayer'), /syncNewsScrollerHeight\(\)/,
    'restoring the player must hand the scroller back to its CSS cap');
  assert.match(grab('renderHome'), /updateNewsFold\(\)/,
    'renderHome must run the fold, which applies the cap');
  assert.match(APP, /addEventListener\('resize', syncNewsScrollerHeight\)/,
    'a viewport change must re-measure the cap');
});
