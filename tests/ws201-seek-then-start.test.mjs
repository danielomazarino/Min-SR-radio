/**
 * WS201 — start the sound AFTER the resume seek, not before it.
 *
 * OWNER (2026-12-14): "do the change and we'll change back if it fails."
 *
 * The evidence it answers: the lock-screen clock runs but from zero, with a
 * constant offset, while the app publishes the right position ("senast skickat:
 * 1807 s av 3540 s") and nothing is refused. The system anchors its now-playing
 * clock at the position playback BEGINS and does not follow a later jump — and
 * the resume position was being applied on `loadedmetadata`, after play().
 *
 * The failure a wrong implementation would cause, and what these check: audio
 * that never starts because a deferred play waits for an event that never comes.
 * That is why the fallback timer is asserted, not just the happy path.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function grab(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`${name} is not balanced`);
}

function world({ readyState = 0 }) {
  const calls = { play: 0 };
  const track = { id: 1 };
  const body = grab('playWhenReady').replace(/^\s{2}/gm, '');
  const startBody = grab('startPlayback').replace(/^\s{2}/gm, '');
  const factory = new Function('deps', `
    const { audioEl, state, track, showToast, playbackFailureMessage, PLAY_WHEN_READY_FALLBACK_MS } = deps;
    let playWhenReadyTimer = null;
    ${startBody}
    ${body.replace('let playWhenReadyTimer = null;', '')}
    return { playWhenReady };
  `);
  const w = factory({
    audioEl: { readyState, paused: true, play: () => { calls.play += 1; return Promise.resolve(); } },
    state: { current: track },
    track,
    // The real constant, read from the app rather than retyped, so a change to
    // the fallback delay cannot leave this test asserting a number that is gone.
    PLAY_WHEN_READY_FALLBACK_MS: Number(/const PLAY_WHEN_READY_FALLBACK_MS = (\d+);/.exec(src)[1]),
    showToast: () => {},
    playbackFailureMessage: (s) => s,
  });
  return { playWhenReady: w.playWhenReady, track, calls };
}

test('WS201: with metadata still loading, the sound waits for the seek', () => {
  const w = world({ readyState: 0 });
  w.playWhenReady(w.track);
  assert.equal(w.calls.play, 0, 'playback must NOT start before the seek can land');
  assert.equal(w.track.__playAfterResume, true,
    'the loadedmetadata handler is told to start it once the seek is applied');
});

test('WS201: a metadata event that never comes cannot leave silence', () => {
  const w = world({ readyState: 0 });
  w.playWhenReady(w.track);
  // The fallback is what starts playback when `loadedmetadata` never arrives.
  const fallback = grab('playWhenReady');
  assert.match(fallback, /PLAY_WHEN_READY_FALLBACK_MS/,
    'a fallback delay must exist');
  assert.match(fallback, /setTimeout\(\(\) => \{[\s\S]*startPlayback\(track\)/,
    'and it must start playback, not merely clear the flag');
});

test('WS201: metadata already present starts immediately', () => {
  const w = world({ readyState: 2 });
  w.playWhenReady(w.track);
  assert.equal(w.calls.play, 1, 'no reason to wait when the media is ready');
  assert.equal(w.track.__playAfterResume, false, 'and no flag is left behind');
});

test('WS201: the seek is applied BEFORE playback starts', () => {
  // Order, not existence: the whole change is about which comes first.
  const start = src.indexOf("audioEl.addEventListener('loadedmetadata'");
  const listener = src.slice(start, src.indexOf('});', start));
  const seekAt = listener.indexOf('audioEl.currentTime = target');
  const playAt = listener.indexOf('startPlayback(cur)');
  assert.ok(seekAt > -1, 'the handler still applies the seek');
  assert.ok(playAt > seekAt, 'and starts playback only after it');
  // The play branch defers only when a resume is pending; otherwise unchanged.
  const branch = src.slice(src.indexOf('} else if (audioEl.src !== srcUrl) {'));
  const block = branch.slice(0, branch.indexOf('armPlaybackWatchdog()'));
  assert.match(block, /if \(Number\.isFinite\(track\.__resumeFromS\)\) \{\s*playWhenReady\(track\);/,
    'a pending resume defers the start');
  assert.match(block, /\} else \{\s*audioEl\.play\(\)/,
    'and a fresh start still plays immediately');
});
