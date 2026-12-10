// WS168 (owner, 2026-12-10): "make a change so that the speed selection resets
// to x1 for any manual selection not only radio channels but as well podcasts
// and flashes."
//
// The behaviour that would be wrong if this regressed: choose 1,2x on one
// podcast, pick another podcast (or channel, or flash) and it plays slow too.
//
// Every kind of selection starts audio through `playTrack`, so the reset has to
// live inside it and run before the track is handed to the audio element.
// Asserting "the text is gone" is not enough (§7a): assert the reset is INSIDE
// playTrack, before the audio element is loaded, and that the element's rate is
// forced there rather than waiting for an event headless never fires.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

/** The body of `playTrack`, from its opening brace to its matching close. */
function playTrackBody(text) {
  const start = text.indexOf('function playTrack(track)');
  assert.ok(start > -1, 'playTrack must exist');
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open, i + 1);
  }
  throw new Error('playTrack body did not close');
}

const body = playTrackBody(src);

test('a new selection resets the speed to 1x inside playTrack', () => {
  assert.match(
    body,
    /playbackSpeed = 1;\s*saveSpeed\(1\);/,
    'playTrack must reset the speed and persist 1, so no selection path can carry 1,2x over',
  );
});

test('the reset happens before the track is loaded, and forces the element', () => {
  const reset = body.search(/playbackSpeed = 1;/);
  const load = body.search(/saveLastPlayback\(track\)/);
  assert.ok(reset > -1 && load > -1, 'both markers must be in playTrack');
  assert.ok(reset < load, 'reset must run before the track is handed to the element');
  assert.match(
    body.slice(reset, load),
    /applyPlaybackSpeed\(\)/,
    'the element keeps the old rate until an event re-applies it; force it here',
  );
});

test('the speed is reset in exactly one place', () => {
  const all = src.match(/playbackSpeed = 1;/g) || [];
  assert.equal(all.length, 1, 'one writer for the reset (see AGENTS §3)');
});
