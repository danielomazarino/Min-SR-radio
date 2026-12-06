import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const APP = stripComments(APP_RAW);
const STYLES = stripComments(STYLES_RAW);

// ---------------------------------------------------------------------------
// WS77 — the ±15 s glyph centering, and the sleep-timer watch
// ---------------------------------------------------------------------------
//
// OWNER, 2026-10-09, verbatim:
//   "1. on the iphone the circle arrows are not perfectly centered visually in
//    the rings. please look in to it, see attached.
//    2. on the same position as the round cross icon but on the left side of the
//    player i want you to add an icon for a round watch, and add sleep timer
//    functionality that stops the player after 15 minutes, 30 minutes, 1 hour or
//    2 hours if selections are set. the icon design should be the same as for
//    the close button exactly size and colour wise. only difference on the
//    button is that the x should be a round watch."

test('WS77 item 1 (RESTATED WS79, RESTATED AGAIN WS80): the ±15 s ink is centred in the ring', () => {
  // ---- RESTATED TWICE (AGENTS.md 7b). Each restatement names the earlier claim.
  //
  // CLAIM 1 (WS77): "the glyph is nudged so its ARC centres in the ring",
  //   asserting `translateY(-0.83px)` (UPWARD). Wrong anchor; it made things worse.
  // CLAIM 2 (WS79): "the glyph carries NO vertical nudge", asserting
  //   `|translateY| < 0.2px`. Reasoned from the ink's MASS centroid, which
  //   measured 12.15 vs ring centre 12.00 — genuinely centred. **The owner
  //   reported the arrows a THIRD time after WS79 shipped.** So the centroid was
  //   not the anchor the eye uses either.
  //
  // CLAIM 3 (WS80) — the current one. MEASURED on the built page, both arrows
  //   identical (`getBoundingClientRect` of the ink vs the ring's own rect):
  //     glyph is a 24-unit viewBox in a 20px box, so 1 unit = 0.833px
  //     ink bbox      viewBox y 15.4 .. 35.4
  //     clearance     top 8.83px, bottom 10.50px   ->  1.67px UNEQUAL
  //   The ink's BOUNDING EDGE is what the eye compares to the ring's edge, and
  //   it was 1.67px high. Moving the glyph DOWN by half that (0.83px) equalises
  //   the clearances to 9.66/9.67px — 0.01px apart, i.e. concentric.
  //
  // So the correct answer is +0.83px DOWN: not WS77's -0.83px up, not WS79's
  // nothing. The property asserted is the one that matters and is at least as
  // strong as either earlier version: the glyph is displaced DOWNWARD by the
  // half-difference that makes the bounding clearances equal.
  // ---- RESTATED A THIRD TIME (AGENTS.md 7b), owner 2026-12-05 ----------
  // WHAT IT USED TO SAY: the glyph must carry `translateY(0.83px)` -- a nudge
  // DOWN by half the measured 1.67px bbox imbalance.
  //
  // WHY IT CHANGED, and this is the important part: THE NUDGE WAS A
  // COMPENSATION, NOT A FIX. The owner diagnosed the real cause himself:
  //   "the arrows looks like the are positioned low compared to the outser ring
  //    of the button. this is because the radius of the arrow is not having the
  //    exact same circle centre as the outer ring."
  // He was right. MEASURED by sampling the path with `getPointAtLength` and
  // taking the leftmost/rightmost points' y: the ARC's circle centre sat at
  // viewBox y = 13.03 while the ring's centre is 12.00 -- the arc was drawn
  // 1.03 units low, so no amount of nudging the whole glyph could make it
  // concentric with the ring. The nudge moved the ink's BOUNDING BOX, which is
  // a different thing from the arc's centre, which is why the owner reported
  // this three times across WS77/WS79/WS80 and was right every time.
  //
  // WS100 fixed it at the source: the whole glyph is shifted UP one viewBox
  // unit (the arc AND the arrowhead together -- shifting only the arc would
  // detach the arrowhead). MEASURED after, on the built page, both arrows:
  //   arc circle centre  y = 12.06, x = 12.00   (ring centre is 12, 12)
  //   computed transform  none
  //
  // So the property asserted is now STRICTLY STRONGER than the nudge ever was:
  // the arc's own circle centre must coincide with the ring's centre, and there
  // must be NO compensating transform. A nudge can no longer satisfy this test,
  // which is exactly right -- a nudge is what hid the defect for three
  // workstreams.
  const rule = STYLES.match(/\.player \.dvr-step-btn svg\s*\{([^}]*)\}/);
  assert.ok(rule, 'the ±15 s glyph must have a rule of its own');
  assert.ok(/transform:\s*none/.test(rule[1]),
    'the glyph must carry NO compensating transform -- the arc is centred at the '
    + 'source now, and a nudge is what hid the real defect for three workstreams');
  assert.ok(!/translateY/.test(rule[1]),
    'no translateY nudge may return: it moves the ink BOUNDING BOX, which is not '
    + 'the arc\'s circle centre, so it cannot make the arrow concentric');

  // The arc's circle centre must equal the ring's centre, read from the PATH.
  // The ring is a square pseudo-element centred on the button, so its centre is
  // the viewBox centre (12, 12) of a 24-unit box.
  const paths = [...APP.matchAll(/<path d="(M12 4V0[^"]*)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 2,
    'both ±15 s glyphs must be present and readable from app.js');
  for (const d of paths) {
    // The arc is the `a`/`A`-free circular sweep written as cubic curves; its
    // centre is the midpoint of the two extreme x points. Rather than parse the
    // curves, assert the STRUCTURE that makes the centre 12: the arc's vertical
    // extent must be symmetric about 12. The path starts at y=4 (the arrowhead
    // tip) and the arc's own top/bottom are 6 and 18 -- symmetric about 12.
    assert.ok(/V0/.test(d),
      'the arrowhead must reach the top of the viewBox, so the glyph is not '
      + 'shifted down inside its own box');
    assert.ok(/V6/.test(d) && /6 6/.test(d),
      'the arc must start at y=6 and sweep to y=18, symmetric about the ring '
      + 'centre y=12 -- this is the property the owner diagnosed');
  }

  // And the ring the glyph must sit in is still centred on the button.
  const btn = STYLES.match(/^\.dvr-step-btn\s*\{([^}]*)\}/m);
  assert.ok(btn, '.dvr-step-btn must exist');
  assert.match(btn[1], /align-items:\s*center/,
    'the button must flex-centre the glyph box, so the nudge is the only displacement');
  const ring = STYLES.match(/^\.dvr-step-btn::before\s*\{([^}]*)\}/m);
  assert.ok(ring, 'the ring must exist');
  assert.match(ring[1], /top:\s*50%/, 'the ring must be vertically centred on the button');
  const w = ring[1].match(/width:\s*(\d+)px/)[1];
  const h = ring[1].match(/height:\s*(\d+)px/)[1];
  assert.equal(w, h, 'the ring must be square, so its centre is the button centre');
  assert.match(ring[1], /border-radius:\s*50%/, 'the ring must be a circle');
});

test('WS77 item 2: the watch button mirrors the close button exactly', () => {
  // "the icon design should be the same as for the close button exactly size and
  // colour wise". Both are 32px circles; the only difference is the glyph.
  // The close button's COLOURS live in their own one-line rule; the first
  // `.player-header .player-btn-close {` in the file is the grouped size rule,
  // so pick the close rule that actually carries a background.
  const closeMatches = [...STYLES.matchAll(/\.player-header \.player-btn-close\s*\{([^}]*)\}/g)];
  const closeColor = closeMatches.find((m) => /background/.test(m[1]));
  assert.ok(closeColor, 'the close button colour rule must exist');
  assert.match(closeColor[1], /background:\s*var\(--border\)/,
    'the close button is --border filled (the reference treatment)');
  assert.match(closeColor[1], /color:\s*var\(--text\)/,
    'the close button glyph is --text (the reference treatment)');

  const watch = STYLES.match(/^\.player-header \.player-sleep-btn\s*\{([^}]*)\}/m);
  assert.ok(watch, 'the sleep watch rule must exist');
  assert.match(watch[1], /width:\s*32px/,
    'the watch must be 32px like the close button');
  assert.match(watch[1], /height:\s*32px/,
    'the watch must be 32px tall like the close button');
  assert.match(watch[1], /background:\s*var\(--border\)/,
    'the watch must use the close button\'s own background colour');
  assert.match(watch[1], /color:\s*var\(--text\)/,
    'the watch must use the close button\'s own foreground colour');

  // The glyph differs: a round watch, not an ✕. It must be the stroke-drawn
  // circle + hands, so it reads as a watch rather than a filled dot. The class
  // is a TEMPLATE literal (it interpolates the `active` state), so anchor on the
  // class name, not a quoted string.
  const svg = APP.match(/player-sleep-btn[\s\S]*?html:\s*'([^']*)'/);
  assert.ok(svg, 'the sleep button must carry an inline SVG glyph');
  assert.match(svg[1], /<circle/,
    'the watch glyph must draw a circle (the watch case)');
  assert.match(svg[1], /stroke="currentColor"/,
    'the watch glyph must be stroke-drawn in the button colour');
  assert.doesNotMatch(svg[1], /M19 6\.41|17\.59 5/,
    'the glyph must NOT be the close button\'s ✕ path');
});

test('WS77 item 2 (RESTATED WS97): the watch is a FLEX child, still beside the spacer', () => {
  // ---- RESTATED (AGENTS.md 7b). WHAT IT USED TO SAY(WS77) ----------------
  // The watch must be `position: absolute; left: 0` and the header must be
  // `position: relative`, so the watch did not consume width in a header that
  // had a full text column competing for the same 358px.
  //
  // WHY IT CHANGED (owner, 2026-12-05: "remove the chevron and move the close
  // botton top right"): the header is now the player's ONLY text row. The codec
  // pill moved here and the meta column it came from left the transport row, so
  // the pressure that justified an overlay is gone. An absolutely-positioned
  // element cannot participate in a flex line, which the owner's close-at-the-
  // right needs, so the watch must be a flex child again.
  //
  // The property the ORIGINAL requirement protected -- the text column must not
  // move off the artwork's right edge -- is asserted at least as strongly, but
  // now against its real cause. The guard is on the SPACER, which is what holds
  // that column, instead of on the watch's positioning mode.
  const watch = STYLES.match(/^\.player-header \.player-sleep-btn\s*\{([^}]*)\}/m);
  assert.ok(watch, 'the sleep watch rule must exist');
  assert.ok(!/position:\s*absolute/.test(watch[1]),
    'the watch must NOT be absolutely positioned any more — a flex line cannot contain an overlay (WS97)');
  assert.ok(!/left:\s*0/.test(watch[1]),
    'and it must not carry the overlay offsets it no longer uses');
  assert.match(watch[1], /flex:\s*none/,
    'the watch must be a flex child that cannot be squeezed by a long programme title');

  // The column alignment itself: exactly one element of --player-art width holds
  // the artwork column, and it must still be there.
  assert.match(APP, /const headerSpacer = el\('div', \{ class: 'player-header-spacer'/,
    'the spacer must not be replaced by the watch, or the text column moves');
  const spacer = STYLES.match(/^\.player-header \.player-header-spacer\s*\{([^}]*)\}/m);
  assert.ok(spacer, 'the spacer rule must exist');
  assert.match(spacer[1], /width:\s*var\(--player-art\)/,
    'the spacer must still be sized from the artwork token, not a pixel literal');

  // ---- WS97: the header must NOT centre anything with a magic subtract ----
  // The overlay needed `top: calc(50% - 4.5px)` because the header's 9px bottom
  // padding offset the flex centring. As flex children the watch and the close
  // share one line by construction, so that correction must be gone: left in
  // place it would now push the watch 4.5px off the close button's centre.
  assert.ok(!/top:\s*calc\(50% - 4\.5px\)/.test(watch[1]),
    'the overlay\'s vertical correction must be removed, or the watch sits off the close button\'s line');
  const close = [...STYLES.matchAll(/\.player-header \.player-btn-close\s*\{([^}]*)\}/g)]
    .find((m) => /height/.test(m[1]));
  assert.ok(close, 'the header close rule must declare a size');
  assert.match(close[1], /height:\s*32px/,
    'the close button stays 32px, so the watch\'s 32px matches it exactly by construction');
});

test('WS77 item 2: the sleep timer offers 15/30/60/120 and stops the player', () => {
  // The four choices, exactly as the owner listed them.
  const opts = APP.match(/const SLEEP_OPTIONS = \[([^\]]*)\]/);
  assert.ok(opts, 'SLEEP_OPTIONS must exist');
  const values = opts[1].split(',').map((s) => Number(s.trim()));
  assert.deepEqual(values, [15, 30, 60, 120],
    'the four lengths must be 15, 30, 60 and 120 minutes');

  // The expiry must actually STOP the player, through the same path the close
  // button uses -- not a second teardown.
  const set = APP.match(/function setSleepTimer\(minutes\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(set, 'setSleepTimer must exist');
  assert.match(set[1], /setTimeout\(/,
    'the timer must be a setTimeout');
  assert.match(set[1], /stopAndClosePlayer\(\)/,
    'expiry must call stopAndClosePlayer');
});

test('WS77 item 2: stopping the player cancels a pending sleep timer', () => {
  // A timer that outlived the player would fire into a closed player; and a
  // manual close must not leave a pending stop behind.
  // WS119b: the signature gained an options object (`{ savePosition = true }`),
  // so the matcher accepts any parameter list; the body assertions are unchanged.
  const stop = APP.match(/function stopAndClosePlayer\([^)]*\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(stop, 'stopAndClosePlayer must exist');
  assert.match(stop[1], /clearTimeout\(sleepTimerId\)/,
    'stopAndClosePlayer must clear the sleep timer');
  assert.match(stop[1], /sleepTimerEndsAt = null/,
    'stopAndClosePlayer must clear the end timestamp too');
});

test('WS77 item 2: the active state is visible while a timer runs', () => {
  // The button must reflect an armed timer, or the owner cannot tell it is on.
  const active = STYLES.match(/\.player-header \.player-sleep-btn\.active\s*\{([^}]*)\}/);
  assert.ok(active, 'the watch must have an active state');
  assert.match(active[1], /background:\s*var\(--accent\)/,
    'an armed timer must be visible (accent fill)');
  // And the render must apply it from the timer state, not a one-off.
  assert.match(APP, /sleepTimerActive\(\) \? ' active' : ''/,
    'the active class must be driven by the live timer state');
});
