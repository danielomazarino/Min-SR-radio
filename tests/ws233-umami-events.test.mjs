/**
 * WS232 events — the three small Umami usage events.
 *
 * OWNER, 2026-12-16: "i want to see how others do, add the small custom events
 * if it doesn't change any in the current setup or causes consent popups".
 *
 * WHAT THE USER-VISIBLE FAILURE WOULD BE
 *   - An event fires on pause/resume instead of a real playback start → the
 *     numbers double-count one listen.
 *   - A missing or blocked tracker throws inside playTrack → playback breaks.
 *   - A resume prompt (which returns before playback) sends a play event → a
 *     dismissed prompt still counts as a listen.
 *
 * The extracted function runs against a stubbed `window.umami`, and the call
 * site is checked in the real `playTrack`.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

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

function grabFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

const CODE = stripComments(APP);
const FN = grabFunction(CODE, 'trackPlaybackStart');

function loadTracker(umami) {
  const calls = [];
  const win = umami === undefined ? {} : { umami };
  const fn = new Function('window', `${FN}; return trackPlaybackStart;`)(win);
  return { fn, calls };
}

test('WS232 events: CANARY — a live channel sends play_channel with its name', () => {
  const calls = [];
  const { fn } = loadTracker({ track: (name, data) => calls.push([name, data]) });
  fn({ kind: 'live', id: 132, title: 'P1' });
  assert.deepEqual(calls, [['play_channel', { name: 'P1' }]]);
});

test('WS232 events: episode, flash and unknown kinds map to the right event', () => {
  const calls = [];
  const { fn } = loadTracker({ track: (name, data) => calls.push([name, data]) });
  fn({ kind: 'episode', id: 1, title: 'Avsnitt', subtitle: 'P3 Dokumentär', programName: 'P3 Dokumentär' });
  fn({ kind: 'episode', id: 2, title: 'Avsnitt', subtitle: 'P1 Dokumentär' });
  fn({ kind: 'episode', id: 3, title: 'Ensamt avsnitt' });
  fn({ kind: 'episode', id: 4, isNewsBroadcast: true, title: 'Rubrik', programName: 'Ekot' });
  fn({ kind: 'episode', id: 5, isNewsBroadcast: true, title: 'Rubrik', subtitle: 'Radiosporten' });
  fn({ kind: 'other', id: 6, title: 'Okänd' });
  assert.deepEqual(calls, [
    ['play_podcast', { name: 'P3 Dokumentär' }],
    ['play_podcast', { name: 'P1 Dokumentär' }],
    ['play_podcast', { name: 'Ensamt avsnitt' }],
    ['play_flash', { source: 'Ekot' }],
    ['play_flash', { source: 'Radiosporten' }],
  ]);
});

test('WS232 events: a missing or throwing tracker never breaks playback', () => {
  const absent = loadTracker(undefined);
  assert.doesNotThrow(() => absent.fn({ kind: 'live', title: 'P2' }));
  const broken = loadTracker({ track: () => { throw new Error('blocked'); } });
  assert.doesNotThrow(() => broken.fn({ kind: 'live', title: 'P2' }));
  // No direct network/storage access in the helper itself: it only calls the
  // tracker that the existing script provides.
  assert.ok(!/localStorage|cookie|document\.|fetch\(/.test(FN),
    'the event helper must not add its own storage, cookies or network calls');
});

test('WS232 events: names are trimmed to 80 characters', () => {
  const calls = [];
  const { fn } = loadTracker({ track: (name, data) => calls.push([name, data]) });
  fn({ kind: 'live', title: 'x'.repeat(200) });
  assert.equal(calls[0][1].name.length, 80);
});

test('WS232 events: playTrack counts a real start, not a resume, and not before the resume prompt', () => {
  const playTrack = grabFunction(CODE, 'playTrack');
  const call = "if (!isCurrent(track.kind, track.id)) trackPlaybackStart(track);";
  assert.ok(playTrack.includes(call), 'playTrack must count a non-resume playback start');
  // The resume prompt returns BEFORE this line, so opening (or dismissing) the
  // "Fortsätt spela" sheet cannot count as a play.
  const promptAt = playTrack.indexOf('openResumeSheet(track, entry);');
  const callAt = playTrack.indexOf(call);
  assert.ok(promptAt !== -1 && callAt > promptAt,
    'the event must sit after the resume-prompt early return');
  // Exactly one call site in the whole app, so nothing double-counts.
  assert.equal((CODE.match(/trackPlaybackStart\(/g) || []).length, 2,
    'one definition and one call site');
});
