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
// WS124 — the app-switcher swipe must not disturb the player.
//
// OWNER, 2026-12-07: "when swiping up from to bottom of the screen to go to
// another open app ... the expanded player every time moves down and stays in
// a half closed mode ... i would prefer if the player almost stays in the mode
// it is in instead."
//
// Two protections: the iOS home-indicator strip never starts a player drag, and
// a gesture the system steals (touchcancel/pointercancel/hidden/blur) restores
// the panel mode the player was in instead of leaving the drag's half-open panel.
// ---------------------------------------------------------------------------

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

test('WS124: the home-indicator strip never starts a player drag', () => {
  const start = grab('onTouchStart');
  assert.match(start, /--safe-bottom/, 'the strip height is the measured safe area');
  assert.match(start, /ignored = .*innerHeight/, 'a touch in the strip is ignored');
  assert.match(start, /if \(ignored\) return/);
  assert.match(grab('onTouchMove'), /if \(ignored\) return/,
    'a move after an ignored start must not drag either');
  assert.match(grab('finish'), /if \(ignored\)/,
    'the release of an ignored touch must not commit or spring back');
});

test('WS124: a cancelled drag restores the pre-gesture panel', () => {
  const finish = grab('finish');
  assert.match(finish, /e\.type === 'touchcancel'/);
  assert.match(finish, /restorePanelAfterCancel\(\)/);
  const restore = grab('restorePanelAfterCancel');
  assert.match(restore, /hadPanel/, 'the pre-gesture mode must be captured');
  assert.match(restore, /panel\.style\.height = ''/, 'an open panel stays open at its settled height');
  assert.match(restore, /panel\.remove\(\)/, 'a panel the drag created is folded away');
  assert.match(restore, /setExpandOpen\(false\)/);
});

test('WS124: every stolen-touch path restores the panel', () => {
  ['onPointerCancel', 'onHidden', 'onBlur'].forEach((name) => {
    const src = grab(name);
    assert.match(src, /releaseDragStyles\(\)/, `${name} must reset the transform`);
    assert.match(src, /restorePanelAfterCancel\(\)/, `${name} must restore the panel mode`);
  });
});
