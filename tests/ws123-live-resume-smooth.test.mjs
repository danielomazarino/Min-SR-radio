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
// WS123 — a DVR resume must be smooth.
//
// OWNER, 2026-12-07: "for the dvr it is jumpy in the start line if the
// timestamp is not settled first time in the right place and then moves
// slightly. first hit gives a noise that is not so nice for half a second max."
//
// Two causes: (1) HLS starts at the live edge before the saved position can be
// applied, so the edge is audible; (2) native Safari grows the seekable window
// after play, so the first usable update used a provisional edge and the
// position moved. The resume now mutes until the seek lands and waits for the
// window length to settle before seeking once.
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

function makeMuteWorld({ pending = 12345 } = {}) {
  const audioEl = { muted: false };
  const state = { current: pending == null ? {} : { __resumeWallMs: pending } };
  let timer = null;
  let timerMs = null;
  let cleared = false;
  const setTimeoutStub = (fn, ms) => { timer = fn; timerMs = ms; return 1; };
  const clearTimeoutStub = () => { timer = null; cleared = true; };
  const factory = new Function('audioEl', 'state', 'setTimeout', 'clearTimeout', `
    const RESUME_MUTE_FALLBACK_MS = 5000;
    let resumeMuteTimer = null;
    ${grab('muteForResume')}
    ${grab('unmuteAfterResume')}
    return { muteForResume, unmuteAfterResume };
  `);
  const w = factory(audioEl, state, setTimeoutStub, clearTimeoutStub);
  return { ...w, audioEl, state, timer: () => timer, timerMs: () => timerMs, cleared: () => cleared };
}

test('WS123: a pending DVR resume mutes before play and unmutes on the seek', () => {
  const w = makeMuteWorld();
  w.muteForResume();
  assert.equal(w.audioEl.muted, true, 'the live edge must not be audible');
  assert.equal(w.timerMs(), 5000, 'a fallback timer must exist');
  w.unmuteAfterResume();
  assert.equal(w.audioEl.muted, false);
  assert.equal(w.cleared(), true, 'the fallback timer must be cleared');
});

test('WS123: the fallback unmutes a stream that never exposes a DVR window', () => {
  const w = makeMuteWorld();
  w.muteForResume();
  const timer = w.timer();
  assert.equal(typeof timer, 'function');
  timer();
  assert.equal(w.audioEl.muted, false, 'a silent app is worse than a late live edge');
});

test('WS123: no pending resume means no mute', () => {
  const w = makeMuteWorld({ pending: null });
  w.muteForResume();
  assert.equal(w.audioEl.muted, false);
});

test('WS123: the seek waits for a settled DVR window before applying once', () => {
  const src = grab('updateSeekableState');
  assert.match(src, /__resumeWallDuration/, 'the window length must be tracked');
  assert.match(src, /Math\.abs\(size - prevDur\) > 1/,
    'a growing (provisional) window must not be used for the seek');
  assert.match(src, /audioEl\.currentTime = target/, 'the settled target is applied');
  assert.match(src, /__unmuteAfterResumeSeek = true/, 'unmute only when the seek lands');
  // The existing module-scope seeked handler does the unmute; a second
  // audioEl listener would break the diagnostics listener accounting.
  const seekedAt = APP.indexOf('audioEl._srSeekedUpd = () => {');
  assert.notEqual(seekedAt, -1);
  const seeked = APP.slice(seekedAt, seekedAt + 600);
  assert.match(seeked, /__unmuteAfterResumeSeek/);
  assert.match(seeked, /unmuteAfterResume\(\)/);
});

test('WS123: playTrack clears an old mute and arms the resume mute', () => {
  const src = grab('playTrack');
  assert.match(src, /unmuteAfterResume\(\)/, 'a new session must not inherit a mute');
  assert.match(src, /muteForResume\(\)/, 'the DVR resume must mute before play');
});

test('WS123: closing the player cannot leave it muted', () => {
  assert.match(grab('stopAndClosePlayer'), /unmuteAfterResume\(\)/);
});
