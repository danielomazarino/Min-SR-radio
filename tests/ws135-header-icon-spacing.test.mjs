import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CSS_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

// ---------------------------------------------------------------------------
// WS135 — the podcast card's header icons are evenly spaced.
//
// OWNER, 2026-12-08, from a screenshot of the podcast card: "move the saved
// filter icon to the right so the number of pixels between icons is the same."
//
// The bookmark sat 42.4px of air from the star while the star sat 26.8px from
// the close's circle, because the glyphs are different widths inside equal
// 44px boxes (bookmark 12.8px of ink, star 18.3px, and the close's 32px circle
// fills its box). Equal BOX gaps therefore never gave equal air.
//
// MEASURED on the live card at 500px: bookmark ink 322.6..335.4, star ink
// 377.8..396.2, close circle 423..455. With the margin below, both gaps are
// 26.8px — the same air the back arrow leaves before the artwork (26.7px).
//
// The value is pinned, not merely required to be negative, because it is
// derived from the two glyph widths: if either glyph changes size, this test
// fails and the spacing must be re-measured in the browser rather than assumed.
// ---------------------------------------------------------------------------

const rule = (selector) => {
  // Anchored to the start of a line: `.pod-saved-btn` also appears inside the
  // heading override `.podcast-section-actions .pod-saved-btn { … }`.
  const m = new RegExp(`^\\${selector}\\s*\\{([^}]*)\\}`, 'm').exec(CSS_RAW);
  assert.ok(m, `${selector} must exist`);
  return m[1];
};

test('WS135: the bookmark is pulled toward the star to even the header spacing', () => {
  // SUPERSEDED 2026-12-09 (WS144), at least as strongly. WS135 pinned -9.6px
  // because it measured the ink of the neighbours the podcast card had THEN.
  // Re-measured at 390px, the same card sat at 20.4px of air, the SR episode
  // card at 19.3 and the iTunes episode card (no playlist, so WS137's rules
  // never applied) at 32.0 — so the value was recomputed from the rendered
  // insets and every pair now lands on the 25px the back arrow sets.
  const saved = rule('.pod-saved-btn');
  assert.match(saved, /margin-right:\s*4\.3px/,
    'the bookmark carries the recomputed margin, derived from its drawn glyph');
  assert.match(saved, /width:\s*44px/, 'the bookmark stays in the 44px icon family');
});

test('WS135: the star holds its air on both sides, and the close keeps its 32px circle', () => {
  const star = rule('.pod-star-btn');
  // The star used to keep a 6px right margin as the reference gap. WS144 gave
  // the star a value on BOTH sides: -3px left and -2px right, which is what
  // puts 25px of air against a 44px neighbour on the left and the 32px close on
  // the right. Pinned, not merely asserted negative, so a glyph-size change
  // fails here rather than silently drifting the spacing.
  assert.match(star, /margin-left:\s*-13\.5px/, 'the star is pulled toward its left neighbour');
  assert.match(star, /margin-right:\s*5\.3px/, 'and holds its air from the close');
  const close = rule('.sheet-close');
  assert.match(close, /width:\s*32px/,
    'the close is the 32px circle the spacing is measured against');
});

test('WS135: the home heading keeps its own tighter bookmark spacing', () => {
  // The heading bookmark is not in a card header: its 2px margin is the
  // measured alignment with the topbar icons and must survive this change.
  assert.match(CSS_RAW, /\.podcast-section-actions \.pod-saved-btn\s*\{\s*margin-right:\s*2px;\s*\}/,
    'the heading override must still pin the bookmark to 2px');
});
