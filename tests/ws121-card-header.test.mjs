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
  // WS134 SUPERSEDED (AGENTS.md 7b): WS121 made the BASE `.sheet-header` a
  // column to stack the card's controls row above its title. Five other sheets
  // put the title and the ✕ directly in that header, so they all inherited the
  // column and the close dropped under the heading (owner's screenshot,
  // 2026-12-08). The column now belongs to the card's own header, which is the
  // only one with two rows -- the property asserted here, at least as strongly
  // as before: the card's header must stack.
  const headerRules = [...CSS_RAW.matchAll(/^\.sheet-header\s*\{([^}]*)\}/gm)].map((m) => m[1]);
  assert.ok(headerRules.length, '.sheet-header must exist');
  // Several rules target the card header (sticky offset, padding, layout); the
  // one under test is the layout rule, so look for the column among all of them.
  const cardRules = [...CSS_RAW.matchAll(/\.sheet\.context-card\s*>\s*\.sheet-header\s*\{([^}]*)\}/g)]
    .map((m) => m[1]);
  assert.ok(cardRules.length, 'the card header must have its own rule');
  assert.ok(cardRules.some((r) => /flex-direction:\s*column/.test(r)),
    'the card header must stack the controls row above the title row');
  const row = /\.sheet-header-row\s*\{([^}]*)\}/.exec(CSS_RAW);
  assert.ok(row, '.sheet-header-row must exist');
  assert.match(row[1], /min-height:\s*44px/);
  assert.match(CSS_RAW, /\.card-title-block\s*\{/);
});

test('WS134: the plain sheet header is a ROW, so the close stays beside the title', () => {
  // The owner's screenshot: "Fortsätt spela" with the ✕ on its own line under
  // the heading. The regression is a base `.sheet-header` that stacks, so this
  // asserts the row and the right-hand placement that the five simple sheets
  // (resume, sleep, Info, About, settings) rely on. It fails on the WS121 CSS.
  const headerRules = [...CSS_RAW.matchAll(/^\.sheet-header\s*\{([^}]*)\}/gm)].map((m) => m[1]);
  assert.ok(headerRules.length, '.sheet-header must exist');
  // One of the `.sheet-header` rules is the flex container; the others only add
  // padding or a sticky offset. Assert on the container itself.
  const layout = headerRules.filter((r) => /display:\s*flex/.test(r));
  assert.strictEqual(layout.length, 1, 'exactly one .sheet-header rule lays out the row');
  assert.ok(!/flex-direction:\s*column/.test(layout[0]),
    'the base sheet header must not stack the title and the close');
  assert.match(layout[0], /justify-content:\s*space-between/,
    'the close must sit at the far end of the title line');
  assert.match(layout[0], /align-items:\s*center/,
    'the close must be vertically level with the title');
});
