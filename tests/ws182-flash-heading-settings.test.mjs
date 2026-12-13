// WS182 (owner, 2026-12-14): "make longpress on Flashes meny on the home screen
// open the settings menu attached, and make sure that the users changes syncs to
// the settings page. at long press blue mark the header the same way as you did
// for the other two headers and make tapping anywhere including on the blue
// header make the flashes menu go away from being visible".
//
// Sync is structural rather than a second path: the long-press opens the SAME
// settings sheet, so a source or count changed there is written by the same
// writers the settings page uses. What this file guards is that the shortcut
// lands on the right section, marks the heading, and that the mark cannot
// outlive the card.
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

test('a long-press on the home FLASHAR heading opens the settings there', () => {
  assert.match(src, /addLongPress\(newsToggle, \(\) => \{[\s\S]*?openSheet\(\{ focusFlashes: true, onDone: boot \}\)/,
    'the heading is the handle, and it opens the same settings card');
  const sheet = body('openSheet');
  assert.match(src, /function openSheet\(\{ initialTab, onDone, focusFlashes \}\)/,
    'the card must accept the landing section');
  assert.match(sheet, /if \(focusFlashes\) \{[\s\S]*?markFlashesHeading\(true\)/,
    'and the home heading is marked while it is open');
  assert.match(sheet, /scrollSheetTo\(flashesHeading, 'center'\)/,
    "centred, not 'top' — MEASURED: 'top' parked the group title under the sticky band");
});

test('the source list is opened by the ONE handler that owns it', () => {
  const sheet = body('openSheet');
  const focus = sheet.slice(sheet.indexOf('if (focusFlashes)'), sheet.indexOf("scrollSheetTo(flashesHeading"));
  assert.match(focus, /multiBtn\.click\(\)/,
    'the panel opens through the button that already owns that state');
  assert.doesNotMatch(focus, /setAttribute\('aria-expanded'/,
    'a third writer of aria-expanded broke the WS116 count (measured) — do not add one');
});

test('the blue mark cannot outlive the card', () => {
  const close = body('closeSheet');
  assert.match(close, /markFlashesHeading\(false\)/,
    'every close path goes through closeSheet, so clearing there covers the ×, '
    + 'a tap on the overlay and a tap on the marked heading alike');
  const mark = body('markFlashesHeading');
  assert.match(mark, /querySelector\('\.news-section \.section-title'\)/,
    'the mark is put on the home heading itself, not on a copy');
});

test('the mark is the same blue as the other two headers', () => {
  const rule = css.match(/\.section-title\.armed,\s*\n\.section\.reordering \.section-title \{([^}]*)\}/);
  assert.ok(rule, 'the armed heading must share the reorder mark rule');
  assert.match(rule[1], /rgba\(10, 132, 255/,
    'one blue, so the three headings look like the same app');
});