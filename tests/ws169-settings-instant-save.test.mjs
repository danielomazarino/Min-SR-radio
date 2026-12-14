// WS169 (owner, 2026-12-11): "can we put the test diagnostic button last on the
// card under a technical section header? and remove the Save button and make all
// selects made on the card be saved instantly instead of?"
//
// The user-visible property this guards: there is no Save button, every choice
// in the settings card is stored as it is made, closing the card shows the
// choice on the home screen, and the diagnostics are the LAST thing on the card
// under their own heading.
//
// Why this shape: the defect that would come back is a setting that is staged in
// a variable and only written on a button press that no longer exists. That
// leaves the owner picking a favourite and seeing it vanish on close, with
// nothing to press. Asserting "Spara is gone" alone would pass against exactly
// that bug, so the writers are asserted too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function sheetBody() {
  const start = src.indexOf('function openSheet(');
  assert.ok(start > -1, 'openSheet must exist');
  // The signature destructures its argument (`openSheet({ initialTab, onDone })`),
  // so the first `{` after the name is the PARAMETER object, not the body — the
  // trap AGENTS.md §12 records. Take the brace after the closing paren instead.
  const sigEnd = src.indexOf(') {', start);
  assert.ok(sigEnd > -1, 'openSheet signature must close');
  const open = src.indexOf('{', sigEnd);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error('openSheet body did not close');
}
const sheet = sheetBody();

test('the settings card has no Save button and no disabled state to hide behind', () => {
  assert.doesNotMatch(src, /sheet-save/,
    'the Save button is retired; a styled button for it must not come back');
  assert.doesNotMatch(src, /tr\('Spara'\)/,
    'the Save label must be gone with the button');
  assert.doesNotMatch(sheet, /doneBtn/,
    'no staged "save state" may survive the button it existed for');
});

test('the diagnostics are last, under their own heading', () => {
  const tech = sheet.indexOf("text: 'Tekniskt'");
  const testsBtn = sheet.indexOf('onclick: openAbout');
  const favourites = sheet.indexOf('sheet.appendChild(selectedSection)');
  assert.ok(tech > -1 && testsBtn > tech,
    'the Tests button must sit under the Tekniskt heading, not beside a setting');
  assert.ok(testsBtn > favourites,
    'the diagnostics must come after every setting in the card');
});

test('every setting is written as it is made, not on a button press', () => {
  // Flash count: written inside the slider's own input handler. WS184 moved the
  // slider into the shared builder both surfaces use, so the property is
  // asserted where it now lives.
  const bStart = src.indexOf('function buildFlashesControls(');
  assert.ok(bStart > -1, 'the shared flash-controls builder must exist');
  const bOpen = src.indexOf('{', src.indexOf(') {', bStart));
  let depth = 0, bEnd = -1;
  for (let i = bOpen; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) { bEnd = i; break; }
  }
  const builder = src.slice(bOpen, bEnd + 1);
  assert.match(builder, /range\.addEventListener\('input', \(\) => \{\s*saveNewsCount/,
    'the flash count must be stored as the slider moves');
  // Flash sources: the selection helper persists before it repaints.
  assert.match(builder, /function applySelection\([^)]*\) \{[\s\S]*?saveNewsSelection\(next\)/,
    'a source choice must be stored the moment it is made');
  // Favourites: SR picks persist inside togglePick; the provider rows write to
  // their own stores through their own toggles.
  assert.match(src, /function togglePick\([\s\S]*?saveFavorites\(/,
    'a favourite must be stored as its row is tapped');
});

test('closing the card applies what is already stored', () => {
  assert.match(sheet, /const closeWithDone = \(\) => \{ closeSheet\(\); onDone\?\.\(\); \}/,
    'swipe and overlay close must re-read the settings, or a pick would only take effect on reload');
  const header = sheet.match(/const closeBtn = el\('button', \{[\s\S]*?\}\);/);
  assert.ok(header, 'the header close button must exist');
  assert.match(header[0], /onDone\?\.\(\)/,
    'the × must apply the settings too — it is now the only close the owner can reach');
});