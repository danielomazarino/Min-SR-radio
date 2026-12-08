/**
 * WS136 — skip between flashes from the player.
 *
 * OWNER, 2026-12-08: "add the skip buttons on the flash player, so users can
 * move quicker between flashes manually both when autoplay and manual selection
 * is made".
 *
 * WHAT THE USER-VISIBLE FAILURE WOULD BE
 * The pair promises to walk the SAME list the rows show, in the same order, in
 * BOTH autoplay modes, and to stop at the ends. A regression that wrapped from
 * the last flash to the first, that played the previous one twice, that walked
 * a different order than the visible list, or that only worked while autoplay
 * was on, would each pass a suite that only checked "two buttons exist".
 *
 * These tests EXECUTE the real functions extracted from app.js (AGENTS.md §7)
 * with a canary, and they drive the real render block for the buttons' guard.
 * The headless rig cannot fire a real `ended` (no audio), so autoplay's own
 * advance is covered by tests/news-autoplay.test.mjs, which is untouched.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src[i] === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      i = end === -1 ? src.length : end;
      continue;
    }
    if (src[i] === '"' || src[i] === "'" || src[i] === '`') {
      const q = src[i];
      out += src[i];
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        out += src[i];
        if (src[i] === q) { i += 1; break; }
        i += 1;
      }
      continue;
    }
    out += src[i];
    i += 1;
  }
  return out;
}

function grab(name) {
  const src = stripComments(APP_JS);
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  let i = src.indexOf('(', start);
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
  return src.slice(start, end + 1);
}

// The two functions under test, executed against a stubbed state and a stubbed
// playNews. `playNews` is a parameter so the extracted skipNewsFlash resolves
// the identifier to the stub, exactly as news-autoplay.test.mjs does with
// playNewsTrack.
function loadSkipHarness({ news, current }) {
  const canary = { skips: 0, played: [] };
  const factory = new Function('state', 'playNews', 'canary', `
    ${grab('flashList')}
    ${grab('skipNewsFlash')}
    return {
      skip(dir) { canary.skips++; skipNewsFlash(dir); },
      list() { return flashList().map((n) => n.id); },
      canary,
      state,
    };
  `);
  const state = { news, current: current ?? null };
  const playNews = (item) => { canary.played.push(item.id); };
  return factory(state, playNews, canary);
}

// Newest first, as the feed is sorted. id 7 is a text-only flash (no clip id)
// and must never be a step target — the row for it says the clip is missing.
const FLASHES = [
  { id: 1, audioDbId: 'd1' }, { id: 2, audioDbId: 'd2' },
  { id: 3, audioDbId: 'd3' }, { id: 7, audioDbId: null },
  { id: 4, audioDbId: 'd4' }, { id: 5, audioDbId: 'd5' },
];

test('CANARY: the harness executes the functions extracted from app.js', () => {
  const h = loadSkipHarness({ news: FLASHES, current: FLASHES[1] });
  h.skip(1);
  assert.ok(h.canary.skips > 0, 'canary: skipNewsFlash never ran');
  assert.ok(h.list().length > 0, 'canary: flashList never ran');
});

test('the reach is every flash with a clip, in display order', () => {
  const h = loadSkipHarness({ news: FLASHES, current: FLASHES[0] });
  assert.deepEqual(h.list(), [1, 2, 3, 4, 5],
    'the text-only flash must not be a step target, and order must not change');
});

test('next plays the FOLLOWING flash and prev the one before it', () => {
  const h = loadSkipHarness({ news: FLASHES, current: FLASHES[2] }); // id 3
  h.skip(1);
  assert.deepEqual(h.canary.played, [4], 'next must play the next playable flash');
  h.skip(-1);
  assert.deepEqual(h.canary.played, [4, 2], 'prev must play the one before');
});

test('the pair stops at both ends instead of wrapping', () => {
  const first = loadSkipHarness({ news: FLASHES, current: FLASHES[0] });
  first.skip(-1);
  assert.deepEqual(first.canary.played, [], 'nothing may play before the first flash');
  const last = loadSkipHarness({ news: FLASHES, current: FLASHES[5] });
  last.skip(1);
  assert.deepEqual(last.canary.played, [], 'nothing may wrap past the last flash');
});

test('a current flash that is no longer in the list plays nothing', () => {
  const h = loadSkipHarness({ news: FLASHES, current: { id: 4242 } });
  h.skip(1);
  h.skip(-1);
  assert.deepEqual(h.canary.played, [],
    'an unknown current must not guess a neighbour');
});

test('the skip pair is built ONLY for a flash, and is disabled at the ends', () => {
  // The render block is the shipped code: slice it from the buttons' own
  // comment to the row assembly, so a later edit cannot quietly move them.
  const src = stripComments(APP_JS);
  const start = src.indexOf('const controls = el(\'div\', { class: \'player-controls\' })');
  assert.notEqual(start, -1, 'the controls row must exist');
  const block = src.slice(start, src.indexOf('controls.appendChild(playPause)', start));
  assert.match(block, /if \(cur\.isNewsBroadcast === true\)/,
    'the pair must be gated on a news flash, never on a podcast or a channel');
  assert.match(block, /class: 'player-btn flash-skip-btn flash-skip-prev'/, 'prev must be rendered');
  assert.match(block, /class: 'player-btn flash-skip-btn flash-skip-next'/, 'next must be rendered');
  assert.match(block, /disabled: !hasPrev/, 'prev must be disabled on the first flash');
  assert.match(block, /disabled: !hasNext/, 'next must be disabled on the last flash');
  assert.match(block, /onclick: \(\) => skipNewsFlash\(-1\)/, 'prev must step backwards');
  assert.match(block, /onclick: \(\) => skipNewsFlash\(1\)/, 'next must step forwards');
  // And they must actually be mounted into the transport row.
  assert.match(src, /if \(prevFlashBtn\) controls\.appendChild\(prevFlashBtn\)/);
  assert.match(src, /if \(nextFlashBtn\) controls\.appendChild\(nextFlashBtn\)/);
});

test('the skip path is the tap path, so a clip resolves and reports like a tap', () => {
  const skip = grab('skipNewsFlash');
  assert.match(skip, /playNews\(target\)/,
    'skipping must go through playNews, not a second playback path');
});
