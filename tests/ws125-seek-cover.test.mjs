/**
 * WS125 — a DVR seek/resume must ask for the cover when the song is merged.
 *
 * OWNER, 2026-12-07: after a DVR resume "the artwork that was before i closed
 * the app for the played song doesn't show ... i had the song playing for a
 * minute and the artwork didn't come up". It arrived after ~50-60 s, which is
 * the NEXT 45 s poll -- a delay, not a lookup failure.
 *
 * THE MECHANISM. The seek's own resolveMetadataForPosition() runs on the
 * `seeked` event, BEFORE the debounced SR episode-track lookup has merged the
 * playhead's songs into the timeline. At that moment the playhead has no
 * timeline entry, so that call clears the cover and returns. The merge then
 * paints the song, and before WS125 nothing asked for its cover.
 *
 * This test DRIVES the real resolveSeekTracksFromSr (extracted from app.js)
 * and asserts the resolver is asked on a successful merge -- and NOT on the
 * empty-track / superseded paths, where there is nothing new to resolve.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const APP_CODE = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function sliceFunction(startMarker, endMarker) {
  const a = APP_CODE.indexOf(startMarker);
  assert.notEqual(a, -1, `${startMarker} must exist`);
  let d = 0;
  let e = a;
  for (let i = a; i < APP_CODE.length; i++) {
    if (APP_CODE[i] === '{') d++;
    else if (APP_CODE[i] === '}') {
      d--;
      if (d === 0) { e = i; break; }
    }
  }
  if (endMarker) {
    // A named end marker is a readability check only; the brace match above is
    // what guarantees the slice is the whole function.
    assert.ok(APP_CODE.indexOf(endMarker, a) > a, `${endMarker} must follow`);
  }
  return APP_CODE.slice(a, e + 1);
}

const RUNNER = new Function('deps', `
  const { nowPlaying, state, audioEl, scheduleCache, localDateStr, localDateStrOffset,
          paintNowPlaying, repaintExpandPanel, resolveMetadataForPosition,
          pickByPosition, playheadWallMs, episodeTracksById, hmsToSec,
          SEEK_TRACKS_DEBOUNCE_MS, NOW_PLAYING_TIMELINE_MAX, metaDiagTrackSource,
          log } = deps;
  let seekTracksSeq = 0;
  const fetch = async () => ({ ok: true, json: async () => ({ tracks: log.tracks }) });
  ${sliceFunction('function mergeTimelineEntries(', 'async function resolveSeekTracksFromSr(')}
  ${sliceFunction('async function fetchEpisodeTracks(', 'function mergeTimelineEntries(')}
  ${sliceFunction('async function resolveSeekTracksFromSr(', 'let seekArtworkTimer')}
  return resolveSeekTracksFromSr;
`);

function makeRun(tracks) {
  const log = { tracks, calls: [], diag: [] };
  const nowPlaying = {
    timeline: [
      { title: 'Earlier Song', artist: 'A', startMs: 1000, stopMs: 2000 },
      { title: 'On Air Song', artist: 'B', startMs: 2000, stopMs: 9000 },
    ],
    channelId: 164,
  };
  const deps = {
    log,
    nowPlaying,
    state: {
      current: {
        kind: 'live',
        id: 164,
        _srSchedule: [{ startMs: 0, endMs: 3_600_000, title: 'Vaken', episodeId: 2864965 }],
      },
    },
    audioEl: { currentTime: 0 },
    scheduleCache: new Map(),
    localDateStr: () => '2026-12-07',
    localDateStrOffset: () => '2026-12-06',
    paintNowPlaying: () => log.calls.push('paint'),
    repaintExpandPanel: () => log.calls.push('repaint'),
    resolveMetadataForPosition: () => log.calls.push('resolve'),
    pickByPosition: (arr, at) => arr.find((e) => e.startMs <= at && at < e.stopMs) || null,
    playheadWallMs: () => 3000,
    episodeTracksById: new Map(),
    hmsToSec: (s) => {
      if (typeof s !== 'string') return null;
      const p = s.split(':').map(Number);
      return p.length === 3 && p.every(Number.isFinite) ? p[0] * 3600 + p[1] * 60 + p[2] : null;
    },
    SEEK_TRACKS_DEBOUNCE_MS: 250,
    NOW_PLAYING_TIMELINE_MAX: 60,
    metaDiagTrackSource: (source, episodeId, count, episodeStartMs) => {
      log.diag.push({ source, episodeId, count, episodeStartMs });
    },
  };
  return { run: RUNNER(deps), nowPlaying, log };
}

test('WS125: a successful DVR-track merge asks the resolver for the cover', async () => {
  const tracks = [
    { title: 'Historic 0', artist: 'H', relativeStartTime: '00:00:00', relativeEndTime: '00:00:30' },
    { title: 'Historic 1', artist: 'H', relativeStartTime: '00:03:00', relativeEndTime: '00:03:30' },
  ];
  const { run, nowPlaying, log } = makeRun(tracks);
  await run();
  assert.equal(nowPlaying.timeline.length, 4, 'the two SR tracks must merge (the harness must execute)');
  // The order is load-bearing: the cover is resolved through the same path
  // that repaints, AFTER the merge has made the song resolvable.
  assert.deepEqual(log.calls, ['paint', 'repaint', 'resolve'],
    'the merge must repaint AND ask the resolver for the cover');
});

test('WS125: an empty track list must not ask for a cover', async () => {
  const { run, nowPlaying, log } = makeRun([]);
  await run();
  assert.equal(nowPlaying.timeline.length, 2, 'a talk programme must leave the polled timeline intact');
  assert.deepEqual(log.calls, [],
    'nothing merged, so there is no new song whose cover needs resolving');
});


