import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const CSS_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);

// ---------------------------------------------------------------------------
// WS121 — card header: full-width title, left arrow on every card.
//
// OWNER, 2026-12-06: "look at the implemention of two backbuttons ... these
// were positioned easily accessable as arrows left on the cards, but as the
// top card is not in the functionalities the ux design is not good then long
// texts of titles."
//
// MEASURED on the live build: a 92-character episode title had 252px and took
// FOUR lines; the 133px header centred the back/close in the middle of the
// text. The title now has its own full-width row under a 44px controls row,
// and the left arrow exists on every card (top card: it closes).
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

test('WS121: the title owns a full-width row BELOW the controls', () => {
  const src = grab('openContextCard');
  const rowAt = src.indexOf("class: 'sheet-header-row'");
  const headAt = src.indexOf("class: 'card-head'");
  const titleAt = src.indexOf("class: 'card-title-block'");
  assert.ok(rowAt !== -1, 'the controls must own a row');
  assert.ok(titleAt !== -1, 'the title must own a row');
  assert.ok(headAt !== -1 && headAt < titleAt,
    'the title must not sit inside the controls/card-head row');
  assert.ok(rowAt < titleAt, 'the controls come first, the title below');
});

test('WS121: the left arrow is on EVERY card, not only a child', () => {
  const src = grab('openContextCard');
  assert.match(src, /class: 'sheet-back'/, 'the arrow must be rendered');
  assert.ok(!/parent\s*\?\s*el\('button'/.test(src),
    'the arrow must not be conditional on having a parent');
});

test('WS121: the star and the share ride in the controls row, left of the close', () => {
  assert.match(grab('addStarToHeader'), /querySelector\('\.sheet-header-row'\)/);
  assert.match(grab('openEpisodeInfoCard'), /querySelector\('\.sheet-header-row'\)/);
});

test('WS121: the header is a column with a 44px controls row', () => {
  // There are several `.sheet-header` rules (padding, context-card sticky
  // offsets); the one under test is the flex container with the column.
  const headerRules = [...CSS_RAW.matchAll(/^\.sheet-header\s*\{([^}]*)\}/gm)].map((m) => m[1]);
  assert.ok(headerRules.length, '.sheet-header must exist');
  assert.ok(headerRules.some((r) => /flex-direction:\s*column/.test(r)),
    'the header must stack the controls row above the title row');
  const row = /\.sheet-header-row\s*\{([^}]*)\}/.exec(CSS_RAW);
  assert.ok(row, '.sheet-header-row must exist');
  assert.match(row[1], /min-height:\s*44px/);
  assert.match(CSS_RAW, /\.card-title-block\s*\{/);
});
