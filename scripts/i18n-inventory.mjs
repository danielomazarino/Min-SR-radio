#!/usr/bin/env node
/**
 * WS148 — the copy inventory for the English workstream (phase 2).
 *
 * OWNER: "Go ahead with phase 2 — the copy table and the guard test."
 *
 * WHY THIS EXISTS FIRST. The table is keyed by the app's own Swedish text, so
 * the table can only be complete if the corpus of that text is known exactly.
 * This scans `app.js` for the strings that actually reach the screen — the copy
 * that `el()` receives as `text` / `aria-label` / `title` / `placeholder`, the
 * `showToast()` messages, and `textContent` assignments — and separates them
 * into two groups:
 *
 *   COMPLETE   a single literal. This is a table key as-is.
 *   FRAGMENT   a literal glued to another with `+` (the long Info-page
 *              paragraphs). The final on-screen sentence is the CONCATENATION,
 *              so a fragment is not a valid key: translating the pieces would
 *              produce word salad in English. These must be normalised to one
 *              literal before the table can cover them, and the guard refuses
 *              to call the corpus complete while any remain.
 *
 * Run: node scripts/i18n-inventory.mjs [--json]
 * Exit code 1 when fragments remain, so it can gate the switch in phase 3.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(__dirname, '..', 'app.js');

/** Strip comments without eating the `//` inside a URL (a real trap here). */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const COPY_SLOTS = [
  /text: '((?:[^'\\]|\\.)*)'/g,
  /'aria-label': '((?:[^'\\]|\\.)*)'/g,
  /title: '((?:[^'\\]|\\.)*)'/g,
  /placeholder: '((?:[^'\\]|\\.)*)'/g,
  /showToast\('((?:[^'\\]|\\.)*)'/g,
  /textContent = (?:tr\()?'((?:[^'\\]|\\.)*)'/g,
  // WS149: copy that is explicitly translated at its call site — the ternary
  // hints and the placeholder assignments — is copy the extractor must see, or
  // the guard would call its entry dead while the screen shows the English.
  /tr\('((?:[^'\\]|\\.)*)'\)/g,
  // WS157: the Info page's lists are arrays of [title, description] pairs and of
  // single lines, and their copy reaches the screen through a loop variable, so
  // no `text:` slot sees it. Without these the guard was blind to that page.
  /\[\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*\]/g,
  // a list of single-line array items (the Info page's "good to know" bullets)
  /^\s*'((?:[^'\\]|\\.)*)',\s*$/gm,
  // the What's-new card's month labels, which now go through the table
  /month: '((?:[^'\\]|\\.)*)'/g,
];

/**
 * The corpus of user-visible copy.
 *
 * A string is a FRAGMENT when the source continues it with `+` on the same
 * expression — `'a' \n + 'b'` is one sentence. Detected by looking past the
 * closing quote for `+` after optional whitespace and newlines.
 */
export function collectCopy(source) {
  const s = stripComments(source);
  const complete = new Set();
  const fragments = new Set();
  for (const re of COPY_SLOTS) {
    let m;
    while ((m = re.exec(s)) !== null) {
      // A slot may capture more than one string (the [title, description] pairs);
      // taking only group 1 was how the descriptions stayed invisible.
      for (const value of m.slice(1)) {
      if (typeof value !== 'string') continue;
      if (!value.trim()) continue;
      if (!/[A-Za-zÅÄÖåäö]/.test(value)) continue;  // "20", "4" — numbers, not copy
      // A bare lower-case token with no space is a STATE value ('ekot', 'today',
      // 'waiting'), not copy the reader sees — the broad line slot finds those
      // inside arrays too.
      if (/^[a-z]+$/.test(value)) continue;
      const rest = s.slice(m.index + m[0].length);
      const glued = /^\s*\+/.test(rest);
      (glued ? fragments : complete).add(value);
      }
    }
  }
  return { complete: [...complete].sort(), fragments: [...fragments].sort() };
}

if (process.argv[1] && process.argv[1].endsWith('i18n-inventory.mjs')) {
  const { complete, fragments } = collectCopy(fs.readFileSync(APP, 'utf8'));
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ complete, fragments }, null, 2));
  } else {
    console.log(`complete strings: ${complete.length}`);
    for (const s of complete) console.log(`  ${s}`);
    console.log(`\nfragments (need one literal each): ${fragments.length}`);
    for (const s of fragments) console.log(`  ${s}`);
  }
  process.exitCode = fragments.length ? 1 : 0;
}