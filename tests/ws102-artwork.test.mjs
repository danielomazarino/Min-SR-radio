import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CODE = stripComments(APP_JS);

/**
 * Extract a whole function DECLARATION by brace matching, from the real source.
 *
 * Returns from `function NAME(` -- not from the opening brace. Returning the
 * brace-to-brace slice gives a BLOCK, and `new Function('return (' + block + ')')`
 * then parses as an object literal and throws "Unexpected identifier". That cost
 * a debugging round; the slice starts at the declaration on purpose.
 */
function fnBody(name) {
  const start = CODE.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  const open = CODE.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < CODE.length; i++) {
    if (CODE[i] === '{') depth++;
    else if (CODE[i] === '}') { depth--; if (depth === 0) return CODE.slice(start, i + 1); }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

// ---------------------------------------------------------------------------
// WS102 — the three artwork flaws the owner reported, 2026-12-05
// ---------------------------------------------------------------------------
//
// OWNER: "there seems to be a flakyness in the way album art covers are fetched
// by the application. go through the implementation and see if you find flaws.
// i note that for example P3 is normally quicker and more complete in loading
// covers and P2 Musik, P2 and podcasts not as good generally speaking."
//
// Three separate defects were measured. Each guard below asserts the BEHAVIOUR
// that was wrong, not the shape of the fix.

test('WS102 1: a result that is not the song asked for is never used', () => {
  // THE FAILURE THIS CATCHES, measured against iTunes with a real P2 song:
  //   query   "Enda Scahill, Joel Andersson, … The Hag With The Money / The Orphan"
  //   returns "The Port Hole of the Kelp / Miss McLeod's"   <- a DIFFERENT song
  // The app took results[0] with no check, so a stranger's album appeared under
  // a Swedish radio programme -- and was then cached, so it stayed.
  const body = fnBody('refreshNowPlayingArtwork');
  assert.ok(/artworkTitleMatches\(/.test(body),
    'every iTunes result must be TITLE-CHECKED before it is used -- taking '
    + 'results[0] unchecked is how a different song\'s cover was shown');
  assert.ok(!/results\?\.\[0\]\?\.artworkUrl100/.test(body),
    'the unchecked `results[0]` read must be gone');
  assert.ok(/limit=5/.test(body),
    'the search must ask for more than one result, or a title check has nothing '
    + 'to choose from');

  // The matcher itself, exercised on the real strings.
  // Parenthesised: the body starts with `{`, and `return {` would parse as an
  // object literal rather than a function declaration.
  const matcher = new Function(`return (${fnBody('artworkTitleMatches')})`)();
  const cases = [
    // [query title, result title, expected]
    ['The Hag With The Money / The Orphan', "The Port Hole of the Kelp / Miss McLeod's", false],
    ['The Hag With The Money / The Orphan',
      'The Hag with the Money / The Orphan (feat. Simon Crehan & Francesco Turrisi)', true],
    ['The Hag With The Money / The Orphan',
      'An Choisir / The Scartaglen / The Rocky Road to Dublin (feat. Simon Crehan)', false],
    ["Don't Think Twice, It's Alright (Live At The American Legion Post 82)",
      "Don't Think Twice, It's Alright (Live At The American Legion Post 82)", true],
    ['Fairytale Of New York', 'Fairytale of New York (feat. Kirsty MacColl)', true],
    ['Stad i ljus', 'Some Other Song', false],
    ['Stad i ljus', 'Stad i ljus', true],
  ];
  for (const [q, r, expected] of cases) {
    assert.equal(matcher(q, r), expected,
      `artworkTitleMatches(${JSON.stringify(q)}, ${JSON.stringify(r)}) must be `
      + `${expected} -- a wrong answer here is either a wrong cover or a lost one`);
  }
});

test('WS102 1b: the query is retried with the FIRST artist only', () => {
  // THE FAILURE THIS CATCHES: the full SR credit is a comma-separated list, and
  // for the measured P2 case the correct track is not in the top 5 for the full
  // query at all -- but "Enda Scahill The Hag With The Money / The Orphan"
  // returns it FIRST. Without the fallback the fix would turn a wrong cover
  // into no cover, which is better but still a regression for that song.
  const body = fnBody('refreshNowPlayingArtwork');
  assert.ok(/split\(','\)\[0\]/.test(body),
    'the first artist must be taken from the comma-separated SR credit');
  assert.ok(/for \(const term of queries\)/.test(body),
    'the query forms must be tried in order, not just the first one');
});

test('WS102 2: a miss is NOT cached, so it is retried', () => {
  // THE FAILURE THIS CATCHES: `artworkCache.set(key, big)` ran even when `big`
  // was null, and the cache is never cleared. One transient failure or one
  // genuine miss meant that song showed the ♪ placeholder for the REST OF THE
  // SESSION. This is the most likely cause of "P2 and podcasts not as good":
  // talk-heavy channels produce more misses, and every miss was permanent.
  const body = fnBody('refreshNowPlayingArtwork');
  assert.ok(/if \(big\) artworkCache\.set\(key, big\)/.test(body),
    'only a HIT may be cached -- caching a null freezes the placeholder for the '
    + 'whole session');
  assert.ok(!/[^)]\bartworkCache\.set\(key, big\);/.test(
    body.replace(/if \(big\) artworkCache\.set\(key, big\);/, '')),
  'no unguarded cache write may remain');
  // And the cache must still be consulted, or every song refetches forever.
  assert.ok(/artworkCache\.has\(key\)/.test(body),
    'the cache must still be read, or the fix trades a stale miss for a request '
    + 'on every poll');
});

test('WS102 3: each writer has its own sequence, so a poll cannot cancel a seek', () => {
  // THE FAILURE THIS CATCHES: `const seq = ++artworkSeq` ran on EVERY call, and
  // the 45 s poll calls this function. A poll landing during the 400 ms seek
  // debounce invalidated the seek's in-flight request, and the seek path never
  // retried because `seekArtworkSongKey` was already set -- so the cover stayed
  // blank until the song changed.
  const body = fnBody('refreshNowPlayingArtwork');
  assert.ok(/const seq = \+\+artworkSeqByKind\[kind\]/.test(body),
    'the sequence must be taken from the WRITER, so a poll can only supersede a '
    + 'poll and a seek can only supersede a seek');
  assert.ok(!/\+\+artworkSeq\b/.test(CODE),
    'the single shared counter must be gone -- it is what let the poll cancel '
    + 'the seek');
  // Every writer must exist in the map, or one of them silently shares a slot.
  const map = CODE.match(/const artworkSeqByKind = \{([^}]*)\}/);
  assert.ok(map, 'the per-writer map must exist');
  for (const w of ['poll', 'playhead', 'episode']) {
    assert.ok(new RegExp(`${w}:\\s*0`).test(map[1]),
      `the map must carry a counter for '${w}'`);
  }
  // And a channel switch must invalidate ALL of them.
  const stop = CODE.slice(CODE.indexOf('function stopNowPlayingPoll()'),
    CODE.indexOf('async function fetchNowPlaying'));
  for (const w of ['poll', 'playhead', 'episode']) {
    assert.ok(stop.includes(`artworkSeqByKind.${w} += 1`),
      `a channel switch must invalidate the '${w}' writer, or the old channel's `
      + 'cover can land in the new one');
  }
});
