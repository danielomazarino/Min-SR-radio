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

test('WS223: the wiggle mode shows an icon pill on the heading line', () => {
  // OWNER (2026-12-15): "the pill positions got wrong. names of pills can show
  // instead a cog wheel and up and down arrows to save space."
  const start = body('startHomeReorder');
  assert.match(start, /class: 'reorder-open'/, 'the pill class must exist');
  assert.match(start, /html: REORDER_ICON/, 'it is an icon, not a word pill');
  assert.match(start, /const REORDER_ICON = '<svg/);
  assert.match(start, /M19 2l3 3\.5h-2V10/, 'with an up arrow');
  assert.match(start, /<path d="M19 22l-3-3\.5h2V14h2v4\.5h2z"/, 'and a down arrow');
  assert.match(start, /title: 'Ändra ordning'/, 'the accessible title still names the action');
  // The heading is wrapped in a flex row for the mode, so the pill sits beside
  // it and costs no vertical space; unwrapped in finish().
  assert.match(start, /const reorderHead = el\('div', \{ class: 'reorder-head' \}\);/);
  assert.match(start, /heading\.parentNode\.insertBefore\(reorderHead, heading\);/);
  assert.match(start, /reorderHead\.appendChild\(heading\);/);
  assert.match(start, /reorderHead\.appendChild\(openList\);/);
  assert.match(start, /reorderHead\.parentNode\.insertBefore\(heading, reorderHead\);\s*reorderHead\.remove\(\);/,
    'finish() must unwrap the heading');
  assert.match(start, /finish\(\); openSheet\(\{ reorderOnly: kind, onDone: \(\) => renderHome\(\) \}\)/,
    'the pill opens the reorder card for that kind and refreshes home when it closes');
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

test('WS223: the pill is a round icon button and the heading row is flex', () => {
  assert.match(css, /\.reorder-head \{[^}]*display: flex;/);
  assert.match(css, /\.reorder-open \{[^}]*border-radius: 999px;/);
  assert.match(css, /\.reorder-open \{[^}]*background: var\(--accent\);/);
  assert.match(css, /\.reorder-open \{[^}]*width: 36px;/, 'icon-sized, not a word pill');
});

test('WS223: an arrow press swaps the two rows in place instead of rebuilding the list', () => {
  // OWNER: "clicking on a row in the reorder card is a bit flaky and the card
  // jumps." Move used to call rebuildSelected() — the card collapsed and
  // re-grew and the button was replaced.
  const at = src.indexOf('function buildSelectedGroup(');
  const grp = src.slice(at, src.indexOf('function enableDragSort', at));
  assert.match(grp, /const swapRowInDom = \(direction\) => \{/);
  assert.match(grp, /parent\.insertBefore\(rowEl, sib\)/);
  assert.match(grp, /if \(r\._upBtn\) r\._upBtn\.disabled = i === 0;/);
  // No rebuildSelected() inside move(): all three move branches swap in place.
  const moveAt = grp.indexOf('const move = (direction) => {');
  const moveBody = grp.slice(moveAt, grp.indexOf('controls.appendChild', moveAt));
  assert.equal(/rebuildSelected\(\)/.test(moveBody), false,
    'move must not rebuild the whole list');
  assert.equal((moveBody.match(/swapRowInDom\(direction\)/g) || []).length, 3,
    'all three move branches swap in place');
});

test('WS223: an active row drag owns the gesture and never reaches the sheet', () => {
  // OWNER: "with the card row press i meant that i testing longpress" and "the
  // card 'jumps'". The sheet's swipe-to-close is bound to the whole sheet in the
  // bubble phase, so an un-stopped row-drag touchmove translated the sheet down
  // under the finger. Once the drag has started, it must not propagate.
  const at = src.indexOf('function enableDragSort(');
  const drag = src.slice(at, src.indexOf('function enableSwipeToRemove', at));
  assert.equal((drag.match(/if \(touchState\.started\) e\.stopPropagation\(\);/g) || []).length, 2,
    'both touchmove and touchend must be stopped once the drag is active');
});
