/**
 * WS148 — the copy table and the guard the owner asked for.
 *
 * OWNER: "make sure that all new features and changes always makes both swedish
 * and english wordings updated so it is never forgotten."
 *
 * Two directions, because either one alone can pass while the app is broken:
 *
 *   MISSING   a string the app shows has no English entry — the app would fall
 *             back to Swedish inside an English screen.
 *   DEAD      an entry the app no longer shows — the table slowly becomes a
 *             museum of deleted copy and nobody notices.
 *
 * The corpus is not a list maintained by hand in this test; it is extracted from
 * app.js itself, so a NEW string is caught the moment it is written, which is
 * the whole point.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectCopy } from '../scripts/i18n-inventory.mjs';
import { COPY_EN, copyKeys, tr, setLang, coveredByRule, trPatterns } from '../src/i18n.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('WS148: the corpus is fully normalised — no sentence is a chain of literals', () => {
  const { fragments } = collectCopy(APP);
  assert.deepEqual(fragments, [],
    'a fragmented sentence cannot be keyed: normalise it to one literal first');
});

test('WS148: every string the app shows has an English entry', () => {
  const { complete } = collectCopy(APP);
  const missing = complete.filter((s) => COPY_EN[s] === undefined);
  assert.deepEqual(missing, [],
    `these strings would stay Swedish in English mode: ${JSON.stringify(missing)}`);
});

test('WS148: no entry outlives the string it translated', () => {
  const { complete } = collectCopy(APP);
  const corpus = new Set(complete);
  const dead = copyKeys().filter((k) => !corpus.has(k));
  assert.deepEqual(dead, [], `these entries are dead: ${JSON.stringify(dead)}`);
});

test('WS148: translations are actually different text', () => {
  // A copy-paste that leaves English identical to Swedish is invisible in every
  // other check here, and it is the most likely mistake when adding an entry.
  const same = copyKeys().filter((k) => COPY_EN[k] === k && /[åäöÅÄÖ]/.test(k));
  assert.deepEqual(same, [], `untranslated entries: ${JSON.stringify(same)}`);
});

test('WS149: every sentence with a value inside it has a rule that covers it', () => {
  // A template is not a table key, so it is translated by rule. Without this,
  // a new `` `Kanaler (${n} valda)` `` would render half Swedish in English and
  // nothing above would notice — the table checks only see literals.
  const templates = [...APP.matchAll(/text: `([^`]*)`/g)]
    .map((m) => m[1])
    .filter((t) => /\$\{/.test(t))
    // A pure composition (`${title}${program}`, ` — ${artist}`) holds no words of
    // its own, so there is nothing to translate and nothing to rule over.
    .filter((t) => /[A-Za-zÅÄÖåäö]/.test(t.replace(/\$\{[^}]*\}/g, '')));
  assert.ok(templates.length > 0, 'the probe must find the templates, or it proves nothing');
  const uncovered = templates.filter((t) => !coveredByRule(t));
  assert.deepEqual(uncovered, [], `no rule for: ${JSON.stringify(uncovered)}`);
  // CANARY: the probe's substitution must be able to answer both ways.
  assert.equal(coveredByRule('Kanaler (${n} valda)'), true);
  assert.equal(coveredByRule('En mening utan regel (${n})'), false);
  assert.ok(trPatterns().length >= 2);
});

test('WS148: tr() answers in the right language, and passes unknown text through', () => {
  setLang('sv');
  assert.equal(tr('Tillbaka'), 'Tillbaka');
  setLang('en');
  assert.equal(tr('Tillbaka'), 'Back');
  assert.equal(tr('Ingen sådan sträng'), 'Ingen sådan sträng',
    'unknown text must survive rather than vanish');
  assert.equal(tr('P3 Dokumentär'), 'P3 Dokumentär', 'SR names are not ours to translate');
  setLang('sv');
});
