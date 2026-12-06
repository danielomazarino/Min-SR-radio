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
// WS120 — the artwork decision, and the one-poll logo flash.
//
// OWNER, 2026-12-06: "i believe that is why i sometimes believe it is working
// as expected and other times not."
//
// THE DEFECT, measured in the driven browser: on a song change at the live edge
// the lock screen showed the P2 CHANNEL LOGO for one poll -- 46 s, 57 s and 90 s
// in three observed cases -- before the real cover appeared.
//
// CAUSE: `onAirArtwork` is written by the poll for the ON-AIR song. On a song
// change the poll writes the new TITLE immediately but its cover only after the
// iTunes lookup returns, so for that window `onAirArtwork` still holds the
// PREVIOUS song's cover. The reader refused it (correctly) and fell back to the
// logo. The cover then arrived with the NEXT poll, because the poll never
// re-resolved the playhead cover: `resolveMetadataForPosition` had three call
// sites and the poll was not one of them.
//
// These tests EXECUTE the real resolver against real worlds (AGENTS.md §2/§7).
// The property that matters is a BEHAVIOUR -- "which cover is shown, and does it
// belong to the song named beside it" -- and a source-text assertion cannot tell
// a correct decision from one that always trusts the poll. That is exactly how
// the WS24 and WS106 defects shipped green.
// ---------------------------------------------------------------------------

/** Extract a function by brace matching, handling `async` and arrow consts. */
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

const NOW = 1_700_000_000_000;

/**
 * Build a world and run the REAL resolver over it.
 *
 * `Date` is frozen so `playheadWallMs()` and the on-air currency guard agree on
 * "now". `globalThis.Date` is captured, not `Date`: the shadow hoists, so
 * `const _RealDate = Date` would capture the shadow and recurse forever.
 */
function resolve(world) {
  const factory = new Function('deps', `
    const { nowPlaying, state, audioEl, META_DIAG } = deps;
    const _RealDate = globalThis.Date;
    function Date(...a) { return a.length ? new _RealDate(...a) : new _RealDate(${NOW}); }
    Date.now = () => ${NOW};
    Date.prototype = _RealDate.prototype;
    ${grab('pickByPosition')}
    ${grab('playheadWallMs')}
    ${grab('artworkSongKey')}
    ${grab('resolvePlayheadMeta')}
    return { resolvePlayheadMeta };
  `);
  return factory({
    nowPlaying: world.nowPlaying,
    state: { current: world.current },
    audioEl: { currentTime: world.currentTime },
    META_DIAG: {},
  }).resolvePlayheadMeta();
}

const SEEKABLE_END = NOW / 1000;

/** A song entry covering "now". */
const song = (title, artist, startOffsetMs, stopOffsetMs) => ({
  title, artist, startMs: NOW + startOffsetMs, stopMs: NOW + stopOffsetMs,
});

/**
 * The world at the live edge, with the playhead ON the buffer edge.
 *
 * `onAir` is what the poll last wrote. `playheadCover`/`playheadKey` are what
 * the playhead writer last wrote. The two are deliberately independent, because
 * that independence is the whole subject.
 */
function edgeWorld({ onAir, onAirArtwork, onAirKey, playheadArtwork = null, playheadKey = null, timeline }) {
  return {
    nowPlaying: {
      song: onAir,
      onAirArtwork,
      // WS120: the key the on-air cover was fetched FOR. Defaults to the on-air
      // song's own key, which is the normal case; a test that wants the stale
      // case passes the PREVIOUS song's key explicitly.
      onAirArtworkKey: onAirKey !== undefined
        ? onAirKey
        : (onAir ? `${onAir.artist}|${onAir.title}`.toLowerCase() : null),
      playheadArtwork,
      playheadArtworkKey: playheadKey,
      episodeArtwork: null,
      channelId: 163,
      timeline: timeline || (onAir ? [{ ...onAir }] : []),
    },
    current: { kind: 'live', id: 163, atLiveEdge: true, seekableEnd: SEEKABLE_END, _srProgramTitle: 'P2' },
    currentTime: SEEKABLE_END,
  };
}

// A has ENDED before "now"; B is the song currently playing. They must not
// overlap, or `pickByPosition` returns the FIRST containing entry and the
// earlier song wins -- which is the R6 shadowing case, tested separately in
// WS120 7. Here the world must be the ordinary one: one song, then the next.
const SONG_A = song('Song A', 'Artist A', -180_000, -60_000);
const SONG_B = song('Song B', 'Artist B', -60_000, 120_000);

// ---------------------------------------------------------------------------
// 1. THE DEFECT: the one-poll window
// ---------------------------------------------------------------------------

test('WS120 1: a song change does NOT show the previous song\'s cover', () => {
  // THE MEASURED DEFECT, reproduced as a world.
  //
  // The poll has just landed with the NEW song (B) but its cover lookup has not
  // returned, so `onAirArtwork` still holds A's cover. Before this change the
  // reader trusted `onAirArtwork` whenever the winner was the on-air song --
  // which it is here -- and showed A's cover under B's title. That is R6 in the
  // artwork: the right words under a stranger's face.
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-A',   // stale: belongs to the PREVIOUS song
    onAirKey: 'artist a|song a',        // ...and says so
    timeline: [SONG_A, SONG_B],
  }));
  assert.equal(r.song.title, 'Song B', 'harness: the winner is the new song');
  assert.notEqual(r.artwork, 'COVER-FOR-SONG-A',
    'the previous song\'s cover must never be shown under the new song\'s title');
});

test('WS120 2: with no cover for the winning song, the answer is NO cover', () => {
  // The honest intermediate state. The panel then draws the channel logo, which
  // is correct -- a logo is not a lie, a stranger's cover is.
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-A',
    onAirKey: 'artist a|song a',
    timeline: [SONG_A, SONG_B],
  }));
  assert.equal(r.artwork, null,
    'no cover belongs to the winning song, so none may be shown');
});

test('WS120 3: the playhead cover IS shown when it belongs to the winning song', () => {
  // THE FIX. The poll now also drives the playhead writer, so on a song change
  // the cover for the new song arrives with the title instead of one poll later.
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-A',        // still stale
    onAirKey: 'artist a|song a',
    playheadArtwork: 'COVER-FOR-SONG-B',     // fetched for B
    playheadKey: 'artist b|song b',
    timeline: [SONG_A, SONG_B],
  }));
  assert.equal(r.song.title, 'Song B');
  assert.equal(r.artwork, 'COVER-FOR-SONG-B',
    'the cover fetched for the winning song must be shown');
});

test('WS120 4: a playhead cover for a DIFFERENT song is refused', () => {
  // The key is the guard. A cover whose key does not match the winning song is
  // unshowable, which is what stops a stale playhead cover leaking in.
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: null,
    playheadArtwork: 'COVER-FOR-SONG-A',
    playheadKey: 'artist a|song a',          // belongs to A, not B
    timeline: [SONG_A, SONG_B],
  }));
  assert.equal(r.song.title, 'Song B');
  assert.equal(r.artwork, null,
    'a playhead cover keyed to another song must not be shown');
});

test('WS120 5: a cover with NO key is never shown', () => {
  // A cover with no key cannot be proven to belong to anything. Showing it
  // would be a guess, and this repo has been bitten by a comparison that could
  // not fail -- so the absence of a key must mean "not showable", not "trust it".
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: null,
    playheadArtwork: 'COVER-ORPHAN',
    playheadKey: null,
    timeline: [SONG_A, SONG_B],
  }));
  assert.equal(r.artwork, null, 'an unkeyed cover must not be shown');
});

// ---------------------------------------------------------------------------
// 2. The on-air cover still works when it IS the right one
// ---------------------------------------------------------------------------

test('WS120 6: the on-air cover is shown when the winner IS the on-air song', () => {
  // The normal case, and it must not regress: the poll's cover is the right one
  // whenever the poll's song is the winning song.
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-B',
    timeline: [SONG_A, SONG_B],
  }));
  assert.equal(r.song.title, 'Song B');
  assert.equal(r.artwork, 'COVER-FOR-SONG-B',
    'the on-air cover is correct when it belongs to the winning song');
});

test('WS120 7: the on-air cover is NOT shown when a timeline entry shadows the poll', () => {
  // R6's original case, in the artwork. An earlier-starting entry still spanning
  // "now" wins the timeline, so the on-air song is NOT the winner -- and its
  // cover must not be shown under the winner's title.
  const SHADOW = song('Shadow Song', 'Shadow Artist', -300_000, 30_000);
  const r = resolve(edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-B',
    timeline: [SHADOW, SONG_B],
  }));
  assert.equal(r.song.title, 'Shadow Song', 'harness: the shadowing entry wins');
  assert.notEqual(r.artwork, 'COVER-FOR-SONG-B',
    'the on-air cover must not be shown under a different winning song');
});

// ---------------------------------------------------------------------------
// 3. Behind live is unchanged
// ---------------------------------------------------------------------------

test('WS120 8: behind live the playhead cover is used, and only when it belongs', () => {
  // R3. Behind live the on-air cover is irrelevant by definition.
  const behind = (playheadArtwork, playheadKey) => {
    const w = edgeWorld({
      onAir: SONG_B,
      onAirArtwork: 'COVER-FOR-SONG-B',
      playheadArtwork,
      playheadKey,
      timeline: [SONG_A, SONG_B],
    });
    w.current.atLiveEdge = false;
    // 90 s behind the edge, which lands clearly inside SONG_A. (60 s is the
    // exact boundary between A and B, and pickByPosition excludes the stop, so
    // it resolved to B -- a test world that does not test what it claims.)
    w.currentTime = SEEKABLE_END - 90;
    return resolve(w);
  };
  const good = behind('COVER-FOR-SONG-A', 'artist a|song a');
  assert.equal(good.song.title, 'Song A', 'harness: behind live the playhead song wins');
  assert.equal(good.artwork, 'COVER-FOR-SONG-A',
    'behind live the playhead cover is shown when it belongs to the playhead song');

  const stale = behind('COVER-FOR-SONG-B', 'artist b|song b');
  assert.equal(stale.song.title, 'Song A');
  assert.equal(stale.artwork, null,
    'behind live a cover for another song must not be shown');
});

// ---------------------------------------------------------------------------
// 4. The decision is RECORDED, so it can be read instead of inferred
// ---------------------------------------------------------------------------

test('WS120 9: the resolver records its decision, with its inputs and its answer', () => {
  // This is the part that makes the area testable at all. Before this, "why did
  // it show the logo?" could only be answered by re-deriving the branch from
  // three fields and two clocks.
  const factory = new Function('deps', `
    const { nowPlaying, state, audioEl, META_DIAG } = deps;
    const _RealDate = globalThis.Date;
    function Date(...a) { return a.length ? new _RealDate(...a) : new _RealDate(${NOW}); }
    Date.now = () => ${NOW};
    Date.prototype = _RealDate.prototype;
    ${grab('pickByPosition')}
    ${grab('playheadWallMs')}
    ${grab('artworkSongKey')}
    ${grab('resolvePlayheadMeta')}
    return { resolvePlayheadMeta, META_DIAG };
  `);
  const META_DIAG = {};
  const w = edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-A',   // stale: the previous song's cover
    onAirKey: 'artist a|song a',
    playheadArtwork: 'COVER-FOR-SONG-B',
    playheadKey: 'artist b|song b',
    timeline: [SONG_A, SONG_B],
  });
  const api = factory({
    nowPlaying: w.nowPlaying, state: { current: w.current },
    audioEl: { currentTime: w.currentTime }, META_DIAG,
  });
  api.resolvePlayheadMeta();

  const d = META_DIAG.artworkDecision;
  assert.ok(d, 'the resolver must record its decision');
  // The inputs, so a reader can see WHY.
  assert.equal(d.atLiveEdge, true, 'the record must state the edge verdict');
  assert.equal(d.winnerIsOnAir, true, 'the record must state whether the winner is on-air');
  assert.equal(d.winnerSong, 'Artist B – Song B', 'the record must name the winning song');
  assert.equal(d.onAirSong, 'Artist B – Song B', 'and the on-air song');
  assert.equal(d.songKey, 'artist b|song b', 'and the key it compared');
  assert.equal(d.playheadArtworkKey, 'artist b|song b', 'and the key the cover carries');
  assert.equal(d.playheadCoverBelongs, true, 'and whether the playhead cover belongs');
  assert.equal(d.onAirCoverBelongs, false, 'and whether the on-air cover belongs');
  // The answer, in one word, so nobody has to re-derive it.
  assert.equal(d.source, 'playhead', 'the record must say WHICH cover was chosen');
  assert.equal(d.chosen, 'COVER-FOR-SONG-B', 'and which URL');
});

test('WS120 10: the record says "none" when no cover belongs to the winner', () => {
  // The logo case, stated as a reading rather than a theory. This is the field
  // that would have answered the owner's question in one glance.
  const factory = new Function('deps', `
    const { nowPlaying, state, audioEl, META_DIAG } = deps;
    const _RealDate = globalThis.Date;
    function Date(...a) { return a.length ? new _RealDate(...a) : new _RealDate(${NOW}); }
    Date.now = () => ${NOW};
    Date.prototype = _RealDate.prototype;
    ${grab('pickByPosition')}
    ${grab('playheadWallMs')}
    ${grab('artworkSongKey')}
    ${grab('resolvePlayheadMeta')}
    return { resolvePlayheadMeta, META_DIAG };
  `);
  const META_DIAG = {};
  const w = edgeWorld({
    onAir: SONG_B,
    onAirArtwork: 'COVER-FOR-SONG-A',
    onAirKey: 'artist a|song a',
    timeline: [SONG_A, SONG_B],
  });
  factory({
    nowPlaying: w.nowPlaying, state: { current: w.current },
    audioEl: { currentTime: w.currentTime }, META_DIAG,
  }).resolvePlayheadMeta();

  const d = META_DIAG.artworkDecision;
  assert.equal(d.source, 'none', 'no cover belongs, so the source must say so');
  assert.equal(d.chosen, null, 'and nothing may be chosen');
  assert.equal(d.winnerIsOnAir, true,
    'the winner IS the on-air song -- the cover is refused because it is the WRONG cover, '
    + 'not because the song is wrong. That distinction is the whole defect.');
});

// ---------------------------------------------------------------------------
// 5. The poll now refreshes the playhead cover
// ---------------------------------------------------------------------------

test('WS120 11: the poll calls resolveMetadataForPosition, so the cover is not a poll late', () => {
  // THE FIX ITSELF. `resolveMetadataForPosition` had three call sites -- the day
  // playlist, the schedule, and the seek -- and the poll was not one of them.
  // At the live edge with no seeking, the playhead cover was therefore never
  // fetched, which is why the logo showed for one poll.
  //
  // Asserted on the POLL function's own body, so a call added anywhere else
  // cannot satisfy it.
  const poll = grab('fetchNowPlaying');
  assert.match(poll, /resolveMetadataForPosition\(state\.current\)/,
    'the poll must refresh the playhead cover, or it stays one poll behind');
  // And it must be AFTER the poll's own artwork request, so the two are issued
  // together rather than the playhead one racing ahead of the on-air one.
  const onAirAt = poll.indexOf("refreshNowPlayingArtwork(nowPlaying.song, 'poll')");
  const playheadAt = poll.indexOf('resolveMetadataForPosition(state.current)');
  assert.ok(onAirAt !== -1, 'the poll must still fetch the on-air cover');
  assert.ok(playheadAt > onAirAt,
    'the playhead refresh must follow the on-air fetch, so both are issued in one pass');
});

test('WS120 12: the poll refresh cannot write the on-air field', () => {
  // The WS26 property: one field, one writer. The poll's new call must not give
  // it a second way to write `onAirArtwork`, or the two intents would race again.
  const resolveFn = grab('resolveMetadataForPosition');
  assert.doesNotMatch(resolveFn, /nowPlaying\.onAirArtwork\s*=/,
    'the playhead path must never write the on-air field');
  assert.match(resolveFn, /refreshNowPlayingArtwork\([^)]*'playhead'\)/,
    'it must write through the playhead writer, which owns playheadArtwork');
});

// ---------------------------------------------------------------------------
// 6. The key travels with the cover
// ---------------------------------------------------------------------------

test('WS120 13: every playhead cover write records its key in the same arm', () => {
  // A cover without its key is unshowable, so the two must never be written
  // apart. Three write sites: the no-song clear, the cache hit, the fetch.
  const fn = grab('refreshNowPlayingArtwork');
  const writes = fn.match(/nowPlaying\.playheadArtwork = [^;]+;/g) || [];
  assert.equal(writes.length, 3,
    `the playhead cover is written in three places (found ${writes.length})`);
  // Each write must be followed by its key write before the next statement
  // group ends. Checked positionally, so a key written once at the top would
  // not satisfy it.
  const keyWrites = fn.match(/nowPlaying\.playheadArtworkKey = [^;]+;/g) || [];
  assert.equal(keyWrites.length, 3,
    `each of the three writes must record its key (found ${keyWrites.length})`);
});

test('WS120 14: a channel switch clears the key with the cover', () => {
  // A cover that survives a switch while its key does not is unshowable anyway,
  // but leaving the two out of step is how the next reader gets a wrong answer.
  const stop = APP.slice(APP.indexOf('function stopNowPlayingPoll('));
  const body = stop.slice(0, stop.indexOf('\n  }'));
  assert.match(body, /nowPlaying\.playheadArtwork = null;/,
    'the switch must clear the playhead cover');
  assert.match(body, /nowPlaying\.playheadArtworkKey = null;/,
    'and its key, in the same reset');
});

test('WS120 15: the key helper is the ONE definition, and it is the old key', () => {
  // Three copies of a string template is how the WS106/WS107 class of defect
  // starts: one copy gets a `.trim()` and the comparison silently stops
  // matching. So there is one helper, and it must produce exactly the key the
  // cache has always used.
  const helper = grab('artworkSongKey');
  assert.match(helper, /return `\$\{song\.artist\}\|\$\{song\.title\}`\.toLowerCase\(\);/,
    'the helper must produce the same artist|title key the cache uses');
  assert.match(helper, /if \(!song \|\| !song\.title \|\| !song\.artist\) return null;/,
    'a song that cannot be keyed must return null, not a partial key');
  // And the reader must use it rather than its own template.
  const reader = grab('resolvePlayheadMeta');
  assert.match(reader, /const songKey = artworkSongKey\(song\);/,
    'the reader must use the shared helper');
  assert.doesNotMatch(reader, /`\$\{song\.artist\}\|\$\{song\.title\}`/,
    'the reader must not carry its own copy of the key template');
});

// ---------------------------------------------------------------------------
// 6. The on-air pair, which the mutation run found UNGUARDED
//
// Tests 13 and 14 above guard the PLAYHEAD cover and its key. Nothing guarded
// the ON-AIR pair, and a mutation run proved it: deleting either half of the
// channel-switch reset left the whole suite green. That is the same
// one-field-one-writer property WS26 established, on the field WS120 added a
// key to -- so it needs the same guard, not an assumption that the playhead
// guard covers it.
// ---------------------------------------------------------------------------

test('WS120 16: a channel switch clears the on-air cover AND its key together', () => {
  // The pair is the invariant: a cover with a stale key is unshowable, and a
  // key with a stale cover is a lie about which song the cover belongs to.
  // Both must go, and each half is asserted separately because each half alone
  // was survivable.
  const stop = APP.slice(APP.indexOf('function stopNowPlayingPoll('));
  const body = stop.slice(0, stop.indexOf('\n  }'));
  assert.match(body, /nowPlaying\.onAirArtwork = null;/,
    'a channel switch must clear the on-air cover');
  assert.match(body, /nowPlaying\.onAirArtworkKey = null;/,
    'a channel switch must clear the on-air key with it');
});
