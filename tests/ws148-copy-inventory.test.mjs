/**
 * WS148 — the copy inventory that phase 2 is built on.
 *
 * The table is keyed by the app's own Swedish strings, so the guard can only be
 * trusted if the corpus is known exactly. These drive `collectCopy` on small
 * sources where the right answer is obvious, then on the real app.js.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectCopy } from '../scripts/i18n-inventory.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('WS148: a single literal is a table key, a glued one is a fragment', () => {
  const src = [
    "el('div', { text: 'En hel mening' });",
    "el('p', { text: 'En mening som ' +",
    "  'fortsätter här' });",
    "showToast('Sparat');",
  ].join('\n');
  const { complete, fragments } = collectCopy(src);
  assert.deepEqual(complete.sort(), ['En hel mening', 'Sparat']);
  assert.deepEqual(fragments, ['En mening som '],
    'the glued piece must NOT be offered as a key — the screen shows the concatenation');
});

test('WS148: numbers and comments are not copy', () => {
  const src = [
    "// text: 'En kommentar som inte syns'",
    "el('span', { text: '20' });",
    "el('span', { 'aria-label': 'Bakåt 15 sekunder' });",
  ].join('\n');
  const { complete } = collectCopy(src);
  assert.deepEqual(complete, ['Bakåt 15 sekunder'],
    'the number is not copy, and the comment is not code');
});

test('WS148: the real app yields a corpus, and the gate is honest about fragments', () => {
  const { complete, fragments } = collectCopy(APP);
  // CANARY: an empty corpus would make every later check vacuous.
  assert.ok(complete.length > 50, `expected a real corpus, got ${complete.length}`);
  assert.ok(complete.includes('Bakåt 15 sekunder'), 'a known string must be in it');
  // SUPERSEDED later the same workstream: the five chains were normalised, so
  // the gate the tool reports on is now CLOSED. Asserting "there are fragments"
  // would have turned this test into a demand for the defect; it now demands the
  // fixed state, which is what the table needs.
  assert.deepEqual(fragments, [],
    'every sentence must be one literal, or the copy table cannot key it');
});
