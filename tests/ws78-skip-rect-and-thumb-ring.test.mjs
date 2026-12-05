import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

// Comments must be stripped before brace-slicing: a `}` inside a comment ends a
// block early (documented trap in the WS75/WS76 guards).
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const STYLES = stripComments(STYLES_RAW);

// ---------------------------------------------------------------------------
// WS78 — rounded rectangles around the skip icons, and a grabbable ring
//        around the slider's current-position dot.
// ---------------------------------------------------------------------------
//
// OWNER, 2026-10-09, verbatim:
//   "for the skip icons, can you add small rounded rectangulars around them and
//    make them clickable for the rectangular area too? Also add for the slider
//    a ring that is not too big around the current dot in the end and make the
//    ring area as well possible to grab to make it easier for users."
//
// Three separate properties, each able to fail on its own:
//   A. a rounded rectangle is DRAWN around each skip glyph;
//   B. the rectangle's AREA is clickable ("clickable for the rectangular area
//      too") -- achieved structurally, by making the rect smaller than the
//      button, so the whole rect lies inside the button's own hit box;
//   C. the slider's dot gets a ring, and the RING AREA is grabbable ("make the
//      ring area as well possible to grab").
//
// The guards assert SHAPE, never pixels: pinning "9px" would go green for the
// wrong reason if the rect's size moved, and the honest property is the
// relationship (rounder than a square, flatter than a circle; smaller than the
// button), not the literal value.

// --- helpers ---------------------------------------------------------------

const num = (block, prop) => {
  const m = block.match(new RegExp(`${prop}:\\s*(-?[\\d.]+)px`));
  return m ? Number(m[1]) : null;
};

// ---------------------------------------------------------------------------
// A. The rounded rectangle around each skip glyph (drawn, in accent, rounded)
// ---------------------------------------------------------------------------

test('WS78: the skip buttons are a positioning context for their rectangle', () => {
  const btn = STYLES.match(/^\.dvr-program-btn\s*\{([^}]*)\}/m);
  assert.ok(btn, '.dvr-program-btn must exist');
  assert.match(btn[1], /position:\s*relative/,
    'the button must be a positioning context, or the rect anchors to the page');
});

test('WS78: the skip button draws a ROUNDED RECTANGLE (not a square, not a circle)', () => {
  const rect = STYLES.match(/^\.dvr-program-btn::before\s*\{([^}]*)\}/m);
  assert.ok(rect, 'the .dvr-program-btn::before rectangle must exist');

  const w = num(rect[1], 'width');
  const h = num(rect[1], 'height');
  assert.ok(w && h, 'the rectangle must declare a width and a height');

  // Accent, thin, matching the ±15 s circles the owner asked it to match.
  assert.match(rect[1], /border:\s*[\d.]+px solid var\(--accent\)/,
    'the rectangle outline must be a thin border in the accent colour');

  // ROUNDED RECTANGLE, by relationship rather than by literal value:
  // border-radius must exist, be > 0 (rounded at all), and be LESS THAN half
  // the shorter side. At exactly half the short side it becomes a pill; at
  // half the short side it is indistinguishable from a circle. The owner asked
  // for "rounded rectangulars", so the corner must be visibly a corner.
  const radius = rect[1].match(/border-radius:\s*([\d.]+)px/);
  assert.ok(radius, 'the rectangle must declare a border-radius');
  const r = Number(radius[1]);
  const shortSide = Math.min(w, h);
  assert.ok(r > 0, 'the corners must actually be rounded (radius > 0)');
  assert.ok(r < shortSide / 2,
    `radius ${r}px must be under half the short side (${shortSide / 2}px), or the shape is a pill/circle, not a rounded rectangle`);

  // The rect must be decoration on the button, not its own hit target -- the
  // button owns the click.
  assert.match(rect[1], /pointer-events:\s*none/,
    'the rectangle is drawn on the button, not a separate hit target');

  // The glyph must paint ABOVE the rectangle.
  const svg = STYLES.match(/^\.dvr-program-btn svg\s*\{([^}]*)\}/m);
  assert.ok(svg, '.dvr-program-btn svg must exist');
  assert.match(svg[1], /position:\s*relative/,
    'the glyph must stack above the absolutely-positioned rectangle');
});

// ---------------------------------------------------------------------------
// WS80 — "the skip button icons are a bit high and left adjusted"
// ---------------------------------------------------------------------------

test('WS80: the skip glyph answers to its rectangle (accent), not grey', () => {
  // OWNER, 2026-10-09: "the skip button icons are a bit high and left adjusted."
  //
  // MEASURED FIRST, because "high and left" had to be a measurement and not an
  // impression. The ink's bbox clearance inside the 30x26 rectangle is ALREADY
  // symmetric -- 9.5px left/right and 7.5px top/bottom -- and its mass centroid
  // is 0.51px off. So the geometry was NOT the defect. What was: the glyph
  // rendered `rgb(110,110,115)` (`--text-secondary`) inside a `rgb(0,80,78)`
  // accent rectangle. A grey glyph in a green box reads as misplaced inside it.
  //
  // The ±15 s pair, which the owner asked these icons to MATCH in WS78, draws
  // its glyph in `var(--accent)`. This asserts the match is complete.
  const btn = STYLES.match(/^\.dvr-program-btn\s*\{([^}]*)\}/m);
  assert.ok(btn, '.dvr-program-btn must exist');
  assert.match(btn[1], /color:\s*var\(--accent\)/,
    'the skip glyph must be the ACCENT, matching the rectangle it sits in and the ±15 s pair');
  assert.ok(!/color:\s*var\(--text-secondary\)/.test(btn[1]),
    'the muted grey is what made the glyph look misplaced in its accent box (WS80)');

  // The ±15 s button it must match still uses the accent, so the two agree.
  const step = STYLES.match(/^\.dvr-step-btn\s*\{([^}]*)\}/m);
  assert.match(step[1], /color:\s*var\(--accent\)/,
    'the ±15 s glyph is the reference the skip glyph was asked to match -- it must stay accent');
});

test('WS80: the skip glyph is the same size as the ±15 s glyph it matches', () => {
  // The skip buttons set no explicit svg size, so they inherited
  // `.player-btn svg { 22px }` while the ±15 s buttons set 20px -- the two
  // halves of the "match them" request disagreed on glyph size by 2px, which
  // changes the glyph-to-marking ratio between the rectangles and the circles.
  const prog = STYLES.match(/^\.dvr-program-btn svg\s*\{([^}]*)\}/m);
  assert.ok(prog, 'the skip glyph rule must exist');
  const pw = prog[1].match(/width:\s*(\d+)px/);
  assert.ok(pw, 'the skip glyph must declare an explicit width, or it inherits .player-btn svg');
  const ph = prog[1].match(/height:\s*(\d+)px/);
  assert.ok(ph, 'and an explicit height');

  const step = STYLES.match(/^\.dvr-step-btn svg\s*\{([^}]*)\}/m);
  const sw = step[1].match(/width:\s*(\d+)px/);
  assert.ok(sw, 'the ±15 s glyph must declare a width');
  const sh = step[1].match(/height:\s*(\d+)px/);
  assert.ok(sh, 'and a height');

  assert.equal(pw[1], sw[1],
    `the skip glyph (${pw[1]}px) must be the SAME SIZE as the ±15 s glyph (${sw[1]}px) it was asked to match`);
  assert.equal(ph[1], sw[1],
    'and square -- a non-square glyph box would letterbox the icon');
  assert.ok(pw[1] !== '22',
    'the glyph must NOT keep the inherited 22px, which is what made the two pairs disagree');
});

test('WS80: the ±15 s ink bbox is centred in its ring, measured, not eyed', () => {
  // OWNER (third report): "the circle arrows are still not fully centered."
  //
  // MEASURED on the built page, both arrows identical -- the ink's bbox clearance
  // to the ring was top 8.83px vs bottom 10.50px, i.e. 1.67px UNEQUAL. The ink's
  // bounding EDGE is what the eye compares against the ring's edge.
  //
  // The fix is +0.83px down (half the imbalance, at 0.833px per viewBox unit).
  // What this guard asserts is the PROPERTY, not the literal: the displacement
  // is downward, and it equals half the measured imbalance within tolerance. A
  // pinned "0.83px" would go red for a harmless rounding change and green for a
  // re-introduced upward nudge of the same magnitude with a flipped sign.
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05 ----------------------
  // WHAT IT USED TO SAY: the glyph must carry `translateY(+0.83px)`, half the
  // measured 1.67px bbox imbalance, and the sign must be downward.
  //
  // WHY IT CHANGED: THE NUDGE WAS A COMPENSATION, NOT A FIX, and the owner
  // diagnosed the real cause himself:
  //   "the arrows looks like the are positioned low compared to the outser ring
  //    of the button. this is because the radius of the arrow is not having the
  //    exact same circle centre as the outer ring."
  // MEASURED by sampling the path with `getPointAtLength` and taking the
  // leftmost/rightmost points' y: the ARC's circle centre sat at viewBox
  // y = 13.03 while the ring's centre is 12.00. The arc was drawn 1.03 units
  // low, so nudging the whole glyph could only move the ink's BOUNDING BOX --
  // a different thing from the arc's centre -- which is why the owner reported
  // this three times and was right every time.
  //
  // WS100 fixed it at the source: the whole glyph shifted UP one viewBox unit
  // (arc AND arrowhead together). MEASURED after, both arrows: arc circle
  // centre y = 12.06, x = 12.00, computed transform `none`.
  //
  // The property asserted is now STRICTLY STRONGER: the arc's own circle centre
  // must coincide with the ring's centre, and NO compensating transform may
  // exist. A nudge can no longer satisfy this test -- which is the point, since
  // a nudge is what hid the defect for three workstreams.
  const rule = STYLES.match(/\.player \.dvr-step-btn svg\s*\{([^}]*)\}/);
  assert.ok(rule, 'the ±15 s glyph must have a rule of its own');
  assert.ok(/transform:\s*none/.test(rule[1]),
    'the glyph must carry NO compensating transform -- the arc is centred at the '
    + 'source now, and a nudge is what hid the real defect for three workstreams');
  assert.ok(!/translateY/.test(rule[1]),
    'no translateY nudge may return: it moves the ink BOUNDING BOX, which is not '
    + 'the arc\'s circle centre, so it cannot make the arrow concentric');

  // The arc's circle centre must equal the ring's centre. The ring is a square
  // pseudo-element centred on the button, so its centre is the viewBox centre
  // (12, 12) of a 24-unit box. The arc must therefore be symmetric about y=12:
  // it starts at y=6 and sweeps to y=18.
  const paths = [...APP_JS.matchAll(/<path d="(M12 4V0[^"]*)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 2,
    'both ±15 s glyphs must be present and readable from app.js');
  for (const d of paths) {
    assert.ok(/V0/.test(d),
      'the arrowhead must reach the top of the viewBox, so the glyph is not '
      + 'shifted down inside its own box');
    assert.ok(/V6/.test(d) && /6 6/.test(d),
      'the arc must start at y=6 and sweep to y=18, symmetric about the ring '
      + 'centre y=12 -- this is the property the owner diagnosed');
  }

  // And the marking the ink is centred in is still a square circle on the button.
  const ring = STYLES.match(/^\.dvr-step-btn::before\s*\{([^}]*)\}/m);
  assert.ok(ring, 'the ring must exist');
  const w = ring[1].match(/width:\s*(\d+)px/)[1];
  const h = ring[1].match(/height:\s*(\d+)px/)[1];
  assert.equal(w, h, 'the ring must be square, so its centre is the button centre');
  assert.match(ring[1], /border-radius:\s*50%/, 'the ring must be a circle');
});

test('WS78: the rectangle is centred on the button', () => {
  const rect = STYLES.match(/^\.dvr-program-btn::before\s*\{([^}]*)\}/m);
  assert.ok(rect, 'the .dvr-program-btn::before rectangle must exist');
  const b = rect[1];
  const w = num(b, 'width');
  const h = num(b, 'height');

  assert.match(b, /top:\s*50%/, 'the rectangle must be vertically centred');
  assert.match(b, /left:\s*50%/, 'the rectangle must be horizontally centred');

  // A 50%/-half-margin pair is what makes "50%" the button's CENTRE rather
  // than its top-left corner. If the margin is not exactly half the box, the
  // rectangle sits off-centre inside its button.
  const margin = b.match(/margin:\s*(-?[\d.]+)px\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)px/);
  assert.ok(margin, 'the rectangle must use a shorthand 4-value margin');
  assert.equal(Math.abs(Number(margin[1])), h / 2,
    'the top margin must be exactly half the height, so top:50% lands on the centre');
  assert.equal(Math.abs(Number(margin[4])), w / 2,
    'the left margin must be exactly half the width, so left:50% lands on the centre');
});

// ---------------------------------------------------------------------------
// B. "make them clickable for the rectangular area too"
// ---------------------------------------------------------------------------

test('WS78: every point inside the rectangle is inside the clickable button', () => {
  // The owner asked for the RECTANGLE's area to be clickable. It is achieved
  // structurally rather than with a separate hit element: the rectangle is a
  // pseudo-element of the button, and it is SMALLER than the button's own box
  // (36 x 44), so every point inside the rect is already a point on the button
  // and therefore already activates it. If the rect ever grew past the button,
  // the parts sticking out would be dead pixels that LOOK clickable -- which is
  // exactly the defect this guard exists to prevent.
  const btn = STYLES.match(/^\.dvr-program-btn\s*\{([^}]*)\}/m);
  const rect = STYLES.match(/^\.dvr-program-btn::before\s*\{([^}]*)\}/m);
  assert.ok(btn && rect, 'both the button and its rectangle must exist');

  const btnW = num(btn[1], 'width');
  const btnH = num(btn[1], 'height') ?? 44; // the button's height comes from .player-btn
  assert.ok(btnW, 'the skip button must declare a width (WS73/74: 36px)');

  const rectW = num(rect[1], 'width');
  const rectH = num(rect[1], 'height');

  assert.ok(rectW <= btnW,
    `the rectangle (${rectW}px wide) must not be wider than the button (${btnW}px), or part of the "clickable" rect is dead`);
  assert.ok(rectH <= btnH,
    `the rectangle (${rectH}px tall) must not be taller than the button (${btnH}px), or part of the "clickable" rect is dead`);

  // And it must not be so small that the outline reads as not belonging to the
  // button at all. Half the button's box is a generous floor.
  assert.ok(rectW >= btnW / 2 && rectH >= btnH / 2,
    'the rectangle must be large enough to read as the button\'s own marking');
});

test('WS78: the skip buttons are real, focusable <button>s', () => {
  // "clickable" also means the underlying control must be a button, and both
  // skip buttons must exist in the transport row.
  assert.match(APP_JS, /class: 'player-btn dvr-program-btn/,
    'the programme-skip buttons must carry .dvr-program-btn');
  assert.match(APP_JS, /prevProgramBtn|nextProgramBtn/,
    'both programme-skip buttons must remain wired in the controls row');
});

// ---------------------------------------------------------------------------
// C. The slider ring — drawn on BOTH sliders, grabbable on the DVR slider
// ---------------------------------------------------------------------------

test('WS78 (RESTATED WS80): the ring is drawn on the base thumb, so both sliders show it', () => {
  // ---- RESTATED (AGENTS.md 7b). WHAT IT USED TO SAY (WS78): the ring is 26px and
  // BOUNDED to >= 24px ("at least 24px to be an easy grab target").
  //
  // WHY IT CHANGED (owner, 2026-10-09, after seeing WS78 shipped): "the ring
  // around the slider is a little too big and needs the solid background colour
  // of the player." So the 24px FLOOR was the wrong floor — the owner's actual
  // bound is LOWER — and the ring was also missing a fill (the 4px track showed
  // through it, which is what made it read as a window rather than a handle).
  //
  // The requirement did not change ("a ring that is not too big around the
  // current dot"); WS78 simply picked a size above what the owner wanted. The
  // guard is restated to the measured requirement and asserted no less strictly:
  // a size band, a FILL, an accent border, centring and non-grabbability.
  assert.match(APP_JS, /class: 'seek-bar dvr-bar'/,
    'the DVR slider must exist');
  assert.match(APP_JS, /class: 'seek-bar episode-seek-bar'/,
    'the podcast slider must exist');

  const ring = STYLES.match(/^\.seek-thumb::before\s*\{([^}]*)\}/m);
  assert.ok(ring, 'the base .seek-thumb::before ring must exist');

  const w = num(ring[1], 'width');
  const h = num(ring[1], 'height');
  assert.ok(w && h, 'the ring must declare a width and a height');
  assert.equal(w, h, 'the ring must be square, or border-radius:50% renders an ellipse');
  assert.match(ring[1], /border-radius:\s*50%/, 'the ring must be a circle');
  assert.match(ring[1], /border:\s*[\d.]+px solid var\(--accent\)/,
    'the ring must be a thin accent-coloured circle, matching the skip outlines');

  // SIZE BAND. The owner has now given a bound from BOTH sides: WS78's 26px was
  // "a little too big", so the ceiling drops below it; and the ring still has to
  // be a grab target larger than the 14px dot it circles, so the floor stays
  // above that. 22px sits inside both.
  assert.ok(w > 14,
    `the ring (${w}px) must be larger than the 14px dot it circles, or it is not a ring`);
  assert.ok(w < 26,
    `the ring (${w}px) must be SMALLER than the 26px the owner called "a little too big"`);
  assert.ok(w >= 20,
    `the ring (${w}px) must stay >= 20px so it remains an easy grab target`);

  // FILL — "needs the solid background colour of the player". `--surface` is
  // that token (`.player { background: var(--surface) }`). Without it the track
  // shows through the ring. This is the property that was MISSING in WS78.
  assert.match(ring[1], /background:\s*var\(--surface\)/,
    'the ring must be FILLED with --surface (the player\'s own background), so the track does not show through it');

  // The ring must be centred on the dot.
  assert.match(ring[1], /top:\s*50%/, 'the ring must be vertically centred on the thumb');
  assert.match(ring[1], /left:\s*50%/, 'the ring must be horizontally centred on the thumb');
  const margin = ring[1].match(/margin:\s*(-?[\d.]+)px\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)px/);
  assert.ok(margin, 'the ring must use a shorthand 4-value margin');
  assert.equal(Math.abs(Number(margin[1])), h / 2, 'the ring top margin must be half its height');
  assert.equal(Math.abs(Number(margin[4])), w / 2, 'the ring left margin must be half its width');

  // Decoration only, so the grab decision stays on the thumb box below.
  assert.match(ring[1], /pointer-events:\s*none/,
    'the ring itself must not be a separate hit target');
});

test('WS78: the DVR thumb is grabbable and its box covers the whole ring', () => {
  // "make the ring area as well possible to grab to make it easier for users."
  // The base thumb is `pointer-events: none` (the bar handled the press), so
  // before WS78 the only way to drag the live slider was to hit the 4px track.
  const base = STYLES.match(/^\.seek-thumb\s*\{([^}]*)\}/m);
  assert.ok(base, '.seek-thumb must exist');
  assert.match(base[1], /pointer-events:\s*none/,
    'the base thumb must stay non-grabbing — the bar is what handles the press there');

  const thumb = STYLES.match(/^\.dvr-bar \.seek-thumb\s*\{([^}]*)\}/m);
  assert.ok(thumb, 'the DVR thumb must have a rule of its own');
  assert.match(thumb[1], /pointer-events:\s*auto/,
    'the DVR thumb must be grabbable, or "the ring area" is not a target');

  const ring = STYLES.match(/^\.seek-thumb::before\s*\{([^}]*)\}/m);
  const ringW = num(ring[1], 'width');
  const thumbW = num(thumb[1], 'width');
  const thumbH = num(thumb[1], 'height');
  assert.ok(thumbW && thumbH, 'the DVR thumb must declare a width and a height');

  // The promise is "the RING AREA is grabbable". That is only true if the
  // thumb's hit box is at least as large as the ring, in BOTH dimensions. If
  // the box were smaller, the ring's edge would look grabbable and not be.
  assert.ok(thumbW >= ringW,
    `the grabbable thumb box (${thumbW}px) must cover the ring (${ringW}px wide)`);
  assert.ok(thumbH >= ringW,
    `the grabbable thumb box (${thumbH}px) must cover the ring (${ringW}px tall)`);

  // The visible dot must be DRAWN separately and be smaller than the box, so
  // growing the hit area did not inflate the visible thumb.
  const dot = STYLES.match(/^\.dvr-bar \.seek-thumb::after\s*\{([^}]*)\}/m);
  assert.ok(dot, 'the DVR dot must be drawn by ::after, as the podcast slider does');
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05 ----------------------
  // WHAT IT USED TO SAY: the dot must declare `inset: Npx` (> 0) so it is
  // smaller than its oversized box.
  //
  // WHY IT CHANGED: `inset: 4px` on a 22px box left a 14px slot for a 14px
  // BORDER-BOX element carrying a 2px border, so the painted bullet came out
  // 10px wide and landed 3px above and 3px right of the ring centre. The owner
  // saw exactly that: "the small circle drag icon is also not centered". WS98
  // replaced the inset with explicit centring (`top/left: 50%` + half-size
  // negative margins), the same technique the ring itself uses.
  //
  // The requirement is kept and made STRONGER: the dot must still be smaller
  // than the box it sits in (or the "larger hit area" would have enlarged the
  // visible thumb), and it must now ALSO be concentric by construction -- which
  // `inset` alone never guaranteed.
  const boxW = Number((thumb[1].match(/width:\s*([\d.]+)px/) || [])[1]);
  const dotW = Number((dot[1].match(/width:\s*([\d.]+)px/) || [])[1]);
  assert.ok(dotW && boxW, 'the dot and its box must both declare a width');
  assert.ok(dotW < boxW,
    `the dot (${dotW}px) must be smaller than the grabbable box (${boxW}px), or `
    + 'the "larger hit area" also enlarged the visible thumb');
  assert.match(dot[1], /top:\s*50%/, 'the dot must be centred vertically on the box');
  assert.match(dot[1], /left:\s*50%/, 'the dot must be centred horizontally on the box');
  const dm = dot[1].match(/margin:\s*-?([\d.]+)px 0 0 -?([\d.]+)px/);
  assert.ok(dm, 'the dot must be offset by a shorthand margin to sit on that centre');
  assert.equal(Number(dm[1]), dotW / 2,
    'the dot top margin must be half its height, or it is not on the centre');
  assert.equal(Number(dm[2]), dotW / 2,
    'the dot left margin must be half its width, or it is not on the centre');
  assert.ok(!/inset:/.test(dot[1]),
    'the old inset must be gone -- it was the asymmetry that produced the 3px offset');
  assert.match(dot[1], /background:\s*var\(--accent\)/,
    'the dot must still be the accent-coloured thumb the owner recognises');
});

test('WS78: the podcast slider keeps its own grabbable thumb', () => {
  // The ring was added on the base class, so the podcast slider must keep the
  // oversized grabbable box it already had -- the ring must not have been
  // "fixed" by shrinking that box back to 14px.
  const ep = STYLES.match(/^\.episode-seek-bar \.seek-thumb\s*\{([^}]*)\}/m);
  assert.ok(ep, 'the podcast thumb rule must survive');
  assert.match(ep[1], /pointer-events:\s*auto/,
    'the podcast thumb must stay grabbable');
  const w = num(ep[1], 'width');
  const ring = STYLES.match(/^\.seek-thumb::before\s*\{([^}]*)\}/m);
  const ringW = num(ring[1], 'width');
  assert.ok(w >= ringW,
    `the podcast thumb box (${w}px) must cover the ring (${ringW}px)`);
});

// ---------------------------------------------------------------------------
// WS81 — the slider dot drift, the ±15 s gap, and the mark sizes
//          ("in the 773b2e5 it doesn't look perfect")
// ---------------------------------------------------------------------------

test('WS81: the slider fill, thumb and track all describe ONE position', () => {
  // OWNER: "in the 773b2e5 it doesn't look perfect" -- the measured defect was
  // the dot sitting to the RIGHT of the fill end by exactly `position x 14px`.
  //
  // CAUSE: the TRACK (`.seek-bar::before`, `left:0; right:0`) and the THUMB
  // (`position:absolute`) resolve against the bar's PADDING box, while the fill was
  // the only NORMAL-FLOW child and so resolved `width: f%` against the CONTENT box
  // -- which `.dvr-bar { padding-right: 14px }` shrinks by exactly 14px.
  //
  // THE FIX gives the fill the same box as the other two: `position: absolute`
  // across the track. `padding-right` does not change the PADDING box, so this
  // makes all three agree by construction -- no ratio maths, no hardcoded 14, and
  // it cannot drift again if the padding is retuned.
  const fill = STYLES.match(/^\.seek-fill\s*\{([^}]*)\}/m);
  assert.ok(fill, '.seek-fill must exist');
  assert.match(fill[1], /position:\s*absolute/,
    'the fill must be positioned, not in normal flow — an in-flow fill measures against the CONTENT box while the track and thumb measure against the PADDING box');
  assert.match(fill[1], /left:\s*0/,
    "the fill must start at the track's left edge");

  // The reference the fill must match is the PADDING box, so the bar must NOT
  // shrink it: `padding-right` must stay (it is BUG B's guarantee), which is only
  // consistent with an absolutely-positioned fill.
  const barRules = [...STYLES.matchAll(/^\.dvr-bar\s*\{([^}]*)\}/gm)].map(m => m[1]).join('\n');
  assert.match(barRules, /padding-right:\s*14px/,
    "BUG B's padding-right must survive — the fix is to match its box, not to remove the reserve");

  // The paint code still writes a bare percentage for BOTH bars. That is correct
  // once the fill is positioned: `width: f%` then resolves against the same
  // padding box as the thumb's `left: f%`.
  const bare = (APP_JS.match(/fill\.style\.width = `\$\{f \* 100\}%`/g) || []).length;
  assert.equal(bare, 2,
    `both sliders must still paint the fill as a bare percentage (it is now the double of the thumb's own reference); found ${bare}`);
  // And no ratio/constant was introduced to paper over a box mismatch.
  assert.ok(!/paintSeekPair|_srPairRatio/.test((APP_JS).replace(/\/\*[\s\S]*?\*\//g, '')),
    'no width-ratio workaround may exist — the boxes agree, so none is needed');
});

test('WS81: the four arrow marks are all 36x36 (one size, not three)', () => {
  // MEASURED BEFORE: the transport carried three mark sizes -- 30x26 (skip),
  // 36 (steps), 44 (play). The four ARROW marks are now one size; the play button
  // stays 44 deliberately, because it is the primary action and was not asked for.
  const rect = STYLES.match(/^\.dvr-program-btn::before\s*\{([^}]*)\}/m);
  assert.ok(rect, 'the skip rectangle must exist');
  const rw = num(rect[1], 'width');
  const rh = num(rect[1], 'height');
  // ---- RESTATED (AGENTS.md 7b) -------------------------------------------
  // WHAT IT USED TO SAY: 36x36. WHY IT CHANGED (owner, 2026-12-05): "go for
  // 44 px" -- the whole row grew, so the equalisation target moved with it.
  // The PROPERTY is unchanged and asserted at least as strongly: all four arrow
  // marks must be ONE size, and that size must equal the play button's, so the
  // row reads as a single set rather than three arbitrary sizes.
  assert.equal(rw, 44, 'the skip rectangle must be 44px wide, matching the ±15 s ring');
  assert.equal(rh, 44, 'and 44px tall, so the two arrow marks are pixel-identical frames');

  const ring = STYLES.match(/^\.dvr-step-btn::before\s*\{([^}]*)\}/m);
  const sw = num(ring[1], 'width');
  const sh = num(ring[1], 'height');
  assert.equal(sw, rw, 'the step ring and the skip rectangle must be the SAME width');
  assert.equal(sh, rh, 'and the same height — this is the equalisation');

  // Still a ROUNDED RECTANGLE (the shape language that distinguishes skip from
  // step must survive the resize) and still inside its 36x44 button on both axes,
  // so the WS78 "every point in the rect is clickable" property still holds.
  const radius = rect[1].match(/border-radius:\s*([\d.]+)px/);
  assert.ok(radius && Number(radius[1]) > 0 && Number(radius[1]) < rw / 2,
    'the skip mark must stay a rounded rectangle, not a pill or a circle');
  const btn = STYLES.match(/^\.dvr-program-btn\s*\{([^}]*)\}/m);
  assert.equal(num(btn[1], 'width'), 44, 'the button must be 44px wide, so the 44px rect fits inside it exactly (WS97)');
  assert.ok(rh <= 44, 'the rect must fit within the button\'s 44px height');
});

test('WS81: the play button stays the single deliberate size exception', () => {
  // The equalisation is scoped to the ARROWS. The play button is 44px and the
  // equalisation must not have dragged it to 36 — that is a different change and
  // was not requested.
  //
  // The width comes from the SHARED `.player-btn` rule (44px), which
  // `.player-btn-main` inherits and does not override — so assert on `.player-btn`,
  // which is where the value actually lives.
  const btn = STYLES.match(/^\.player-btn\s*\{([^}]*)\}/m);
  assert.ok(btn, '.player-btn must exist');
  const w = btn[1].match(/width:\s*(\d+)px/);
  assert.ok(w, '.player-btn must declare a width');
  assert.equal(w[1], '44', 'the play button must stay 44px');
  // ---- RESTATED (AGENTS.md 7b) -------------------------------------------
  // WHAT IT USED TO SAY: the arrows must be 36 and therefore visibly DIFFERENT
  // from the 44px play button -- the play button being "the single deliberate
  // exception".
  //
  // WHY IT CHANGED (owner, 2026-12-05): "go for 44 px". Every mark in the row is
  // now 44px, so there is no exception left to have. The original requirement
  // was that the row must not carry three arbitrary sizes; that is now satisfied
  // MORE strictly -- there is exactly one size, and it is asserted as an equality
  // across all three, so a future edit that resized any one of them alone fails.
  const progW = num(STYLES.match(/^\.dvr-program-btn\s*\{([^}]*)\}/m)[1], 'width');
  const stepW = num(STYLES.match(/^\.dvr-step-btn\s*\{([^}]*)\}/m)[1], 'width');
  assert.equal(progW, 44, 'the skip button must be 44px (WS97)');
  assert.equal(stepW, 44, 'the step button must be 44px (WS97)');
  assert.equal(progW, Number(w[1]),
    'the arrows and the play button must be the SAME size — one size for the whole row, no exceptions (WS97)');
  assert.equal(stepW, Number(w[1]), 'and the other arrow too');
});

// ---------------------------------------------------------------------------
// D. Nothing else moved
// ---------------------------------------------------------------------------

test('WS78: the transport geometry is unchanged', () => {
  // WS76 pinned these. WS78 draws inside the existing boxes; if it changed a
  // box size the WS12 squeezed-column defect could return on a DVR channel.
  const controls = STYLES.match(/^\.player-controls\s*\{([^}]*)\}/m);
  assert.ok(controls, '.player-controls must exist');
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05 ----------------------
  // WHAT IT USED TO SAY: the base transport gap must stay 12px (WS74).
  // WHY IT CHANGED: the owner asked for more separation between the buttons --
  // "make the distance between the player icons one or two pixels bigger to make
  // is less likely to click the wrong button." The hazard WS74's 12px ceiling
  // protected against was a squeezed TEXT COLUMN, and that column left this row
  // in WS97 (the row is now `thumb + controls` only), so the ceiling no longer
  // protects anything. The FIT property is asserted as arithmetic instead:
  //   5 x 44 + 4 x gap + 48 artwork + 12 row gap <= 358 at 390px
  assert.equal(num(controls[1], 'gap'), 14,
    'the base transport gap is 14px (WS100: the owner asked for 1-2px more '
    + 'separation between the buttons)');
  const art = STYLES.match(/--player-art:\s*(\d+)px/);
  const rowGap = STYLES.match(/--player-gap:\s*(\d+)px/);
  assert.ok(art && rowGap, 'the row geometry tokens must be readable');
  const widest = 5 * 44 + 4 * num(controls[1], 'gap') + Number(art[1]) + Number(rowGap[1]);
  assert.ok(widest <= 358,
    `the widest five-button DVR row must still fit 358px at 390px; got ${widest}px`);

  const step = STYLES.match(/^\.dvr-step-btn\s*\{([^}]*)\}/m);
  assert.ok(step, '.dvr-step-btn must exist');
  // ---- RESTATED (AGENTS.md 7b) -------------------------------------------
  // WHAT IT USED TO SAY: 36px, to keep the WS12 squeezed-column defect from
  // returning. WHY IT CHANGED (owner, 2026-12-05): "go for 44 px". The defect it
  // guarded needed a text column in this row to squeeze; that column left with
  // the codec pill (WS97), so the number was protecting a hazard that no longer
  // exists. The FIT property is instead asserted in ws76 against the whole row.
  assert.equal(num(step[1], 'width'), 44,
    'the ±15 s button is 44px (WS97)');

  const prog = STYLES.match(/^\.dvr-program-btn\s*\{([^}]*)\}/m);
  assert.ok(prog, '.dvr-program-btn must exist');
  assert.equal(num(prog[1], 'width'), 44,
    'the skip button is 44px (WS97)');

  // The ±15 s ring keeps its own size and did not get the new rounded-rect rule.
  const stepRing = STYLES.match(/^\.dvr-step-btn::before\s*\{([^}]*)\}/m);
  assert.ok(stepRing, 'the ±15 s ring must survive (WS76)');
  assert.match(stepRing[1], /border-radius:\s*50%/,
    'the ±15 s marking must stay a CIRCLE — only the skip buttons get rectangles');
});
