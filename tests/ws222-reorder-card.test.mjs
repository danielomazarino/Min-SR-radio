/**
 * WS222 — the pill that opens the reorder card, and the card reusing the
 * settings reorder list.
 *
 * OWNER (2026-12-15): "add when channels or podcasts wiggles a pill that opens
 * a new card with the latest design that we've used. the card should show a
 * synced and exact copy of the respective part for reordering in the settings
 * page (which stays as is)".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function body(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`${name} is not balanced`);
}

test('WS222: the wiggle mode shows a pill that opens the reorder card', () => {
  const start = body('startHomeReorder');
  assert.match(start, /class: 'reorder-open'/, 'the pill class must exist');
  assert.match(start, /text: 'Ändra ordning'/, 'its visible label');
  assert.match(start, /sec\.insertBefore\(reorderBar, scroller\)/,
    'the bar goes between the heading and the row, like the old Klar bar, so it never covers an icon');
  assert.match(start, /finish\(\); openSheet\(\{ reorderOnly: kind, onDone: \(\) => renderHome\(\) \}\)/,
    'the pill opens the reorder card for that kind and refreshes home when it closes');
  assert.match(start, /reorderBar\.remove\(\);/, 'the bar must be removed when the mode ends');
});

test('WS222: the reorder card is the settings reorder list, reduced to one row', () => {
  // openSheet has a destructured parameter, which ends a brace matcher at the
  // parameter list — slice to the NEXT top-level function instead.
  const at = src.indexOf('function openSheet(');
  assert.notEqual(at, -1, 'openSheet must exist');
  const sheet = src.slice(at, src.indexOf('\n  function ', at + 10));
  assert.match(sheet, /function openSheet\(\{ initialTab, onDone, reorderOnly \}\)/,
    'openSheet gains the reorderOnly mode');
  assert.match(sheet, /let tab = reorderOnly \|\| initialTab \|\| 'channels';/);
  assert.match(sheet, /reorderOnly \? tr\('Ändra ordning'\) : tr\('Inställningar'\)/,
    'the reorder card is titled Ändra ordning; the settings card stays Inställningar');
  // The card shows only the chosen kind's group, built by the SAME function.
  assert.match(sheet, /if \(!reorderOnly \|\| reorderOnly === 'channels'\) \{\s*selectedWrap\.appendChild\(buildSelectedGroup\('channels'/);
  assert.match(sheet, /if \(!reorderOnly \|\| reorderOnly === 'podcasts'\) \{\s*selectedWrap\.appendChild\(buildSelectedGroup\('podcasts'/);
  // The settings-only sections are absent from the reorder card.
  assert.match(sheet, /if \(!reorderOnly\) \{\s*sheet\.appendChild\(el\('h3', \{ class: 'section-title', text: 'Välj favoriter' \}\)\);/);
  assert.match(sheet, /if \(!reorderOnly\) sheet\.appendChild\(el\('h3', \{ class: 'section-title', text: 'Flashar' \}\)\);/);
  // The `.sheet-actions` swipe band is absent in this mode, so its binding is guarded.
  assert.match(sheet, /if \(sheet\.querySelector\('\.sheet-actions'\)\) \{/);
});

test('WS222: the pill looks like the app\'s existing pills and sits in a flow bar', () => {
  assert.match(css, /\.reorder-bar \{[^}]*display: flex;/);
  assert.match(css, /\.reorder-open \{[^}]*border-radius: 999px;/);
  assert.match(css, /\.reorder-open \{[^}]*background: var\(--accent\);/);
});
