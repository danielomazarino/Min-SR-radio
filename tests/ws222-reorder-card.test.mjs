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

test('WS224: the pill is two arrows beside the heading word, not a cog at the edge', () => {
  // OWNER (2026-12-15): "make the pill a pill by arrows next to each other with
  // the same design as on the settings page. place the pill where i proposed
  // earlier to the right of kanaler and podcasts. i don't like the position now
  // as it moves the existing icons to the left."
  const start = body('startHomeReorder');
  assert.match(start, /class: 'reorder-open'/, 'the pill class exists');
  // Two chevrons side by side, the same two paths the settings rows use.
  assert.match(start, /<path d="M7 14l5-5 5 5z"\/>/, 'up chevron (settings row up arrow)');
  assert.match(start, /<path d="M7 10l5 5 5-5z"\/>/, 'down chevron (settings row down arrow)');
  // WS225 (owner): the cog is BACK, left of the two arrows, so the pill is wider.
  assert.match(start, /M19\.14 12\.94/, 'the cog from the settings button is present');
  assert.match(start, /title: 'Ändra ordning'/);
  // Podcast heading: inserted inside the existing flex row, right after the
  // title, so the bookmark and bolt do not move.
  assert.match(start, /if \(heading\.classList && heading\.classList\.contains\('podcast-section-heading'\)\)/);
  assert.match(start, /heading\.insertBefore\(openList, titleEl \? titleEl\.nextSibling : heading\.firstChild\);/);
  assert.match(start, /reorderHead\.appendChild\(openList\);/);
  assert.match(start, /if \(openList\.parentNode\) openList\.remove\(\);/,
    'finish() removes the pill wherever it was inserted');
  assert.match(start, /finish\(\); openSheet\(\{ reorderOnly: kind, onDone: \(\) => renderHome\(\) \}\)/);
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
  // ---- RESTATED 2026-12-15 (WS229, owner): "add the cog wheel icon in front of
  // reorder, and change from reorder simply to Radio channels and Podcasts" ----
  assert.match(sheet, /title\.textContent = tr\('Inställningar'\)/, 'settings keeps Inställningar');
  assert.match(sheet, /nameSpan\.textContent = tr\('Radiokanaler'\)/, 'channels card: Radiokanaler');
  assert.match(sheet, /nameSpan\.textContent = tr\('Poddar'\)/, 'podcasts card: Poddar');
  assert.match(sheet, /class: 'sheet-title-icon'/, 'cog icon in front of the name');
  // The card shows only the chosen kind's group, built by the SAME function.
  assert.match(sheet, /if \(!reorderOnly \|\| reorderOnly === 'channels'\) \{\s*selectedWrap\.appendChild\(buildSelectedGroup\('channels'/);
  assert.match(sheet, /if \(!reorderOnly \|\| reorderOnly === 'podcasts'\) \{\s*selectedWrap\.appendChild\(buildSelectedGroup\('podcasts'/);
  // The settings-only sections are absent from the reorder card.
  assert.match(sheet, /if \(!reorderOnly\) \{\s*sheet\.appendChild\(el\('h3', \{ class: 'section-title', text: 'Välj favoriter' \}\)\);/);
  assert.match(sheet, /if \(!reorderOnly\) sheet\.appendChild\(el\('h3', \{ class: 'section-title', text: 'Flashar' \}\)\);/);
  // The `.sheet-actions` swipe band is absent in this mode, so its binding is guarded.
  assert.match(sheet, /if \(sheet\.querySelector\('\.sheet-actions'\)\) \{/);
});

test('WS224: the pill is a rounded two-arrow pill placed right after the heading', () => {
  assert.match(css, /\.reorder-head \{[^}]*display: flex;/);
  assert.match(css, /\.reorder-open \{[^}]*border-radius: 999px;/);
  assert.match(css, /\.reorder-open \{[^}]*background: var\(--accent\);/);
  assert.match(css, /\.reorder-open \{[^}]*display: inline-flex;/, 'the two arrows sit side by side');
  // In the podcast heading the auto margin absorbs the free space AFTER the pill,
  // so the existing bookmark/bolt stay on the right where they were.
  // WS226: 10px gap on the podcast heading too (it measured 0px while the
  // channel heading measured 10px), with auto on the right so the actions stay put.
  assert.match(css, /\.podcast-section-heading \.reorder-open \{ margin-left: 10px; margin-right: auto; \}/);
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

test('WS227: the reorder card carries the search box and results, without explanation', () => {
  // OWNER (2026-12-15): "on the reorder cards add the search box without
  // explanation texts so users can add new podcasts or channels too".
  const at = src.indexOf('function openSheet(');
  const sheet = src.slice(at, src.indexOf('\n  function ', at + 10));
  assert.match(sheet,
    /if \(reorderOnly\) \{\s*sheet\.appendChild\(el\('div', \{ class: 'setting-section reorder-add' \}, searchInput, listWrap\)\);/,
    'the reorder card gets the same search box and result list');
  assert.match(sheet,
    /if \(!reorderOnly\) \{\s*sheet\.appendChild\(el\('h3', \{ class: 'section-title', text: 'Välj favoriter' \}\)\);/,
    'and the heading/tabs stay settings-only');
});

test('WS228: the reorder card puts the search box ABOVE the existing list', () => {
  // OWNER (2026-12-15): "place search just above all existing podcasts or
  // channels for both cards". Source order: the reorderOnly search block comes
  // before selectedSection is appended.
  const at = src.indexOf('function openSheet(');
  const sheet = src.slice(at, src.indexOf('\n  function ', at + 10));
  const searchAt = sheet.indexOf("if (reorderOnly) {\n      sheet.appendChild(el('div', { class: 'setting-section reorder-add' }, searchInput, listWrap));");
  const listAt = sheet.indexOf('sheet.appendChild(selectedSection);');
  assert.ok(searchAt > -1, 'the reorder-only search block must exist');
  assert.ok(searchAt < listAt, 'search must come before the existing list');
});
