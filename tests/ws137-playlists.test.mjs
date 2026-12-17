/**
 * WS137 — playlists for a channel and for a programme.
 *
 * OWNER, 2026-12-08: "i'm thinking of playlists per radio programme via the
 * channel card, and for the specific programme via the programme card. Same
 * icon and filled if playlists exists for the show and empty non clickable if
 * no playlist."
 *
 * WHAT THE USER-VISIBLE FAILURE WOULD BE
 * The icon's whole promise is "there is something behind this". A regression
 * that opened an empty card, that offered a playlist on a talk bulletin with no
 * songs, that grouped a song under the wrong programme, that listed a programme
 * twice, or that lost the newest programme would each pass a suite that only
 * checked "a button exists".
 *
 * The grouping and parsing are EXECUTED from app.js with a canary (AGENTS.md
 * §7); the button's contract is asserted on the shipped source, because this
 * repo has no DOM in its tests. The API shape below is the one MEASURED against
 * api.sr.se on 2026-12-08, not an invented one.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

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
  // AGENTS.md §7: a matcher keyed on `function NAME(` silently turns
  // `async function NAME(` into a SYNC function, and the extracted body then
  // fails to compile on its own `await`. Take the `async` with it.
  const asyncAt = src.indexOf(`async function ${name}(`);
  const start = asyncAt !== -1 ? asyncAt : src.indexOf(`function ${name}(`);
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

// The real functions, with the module-scope names they read supplied as
// parameters. `apiFetch` is a stub so the fixture is the only input.
function loadHarness({ body, fail = false }) {
  const canary = { fetches: 0, groups: 0 };
  const factory = new Function(
    'apiFetch', 'parseSrDate', 'safeStr', 'SR_API', 'canary', `
    const channelPlaylistCache = new Map();
    const CHANNEL_PLAYLIST_TTL_MS = 10 * 60 * 1000;
    const CHANNEL_PLAYLIST_MAX = 500;
    ${grab('clockOf')}
    ${grab('fetchChannelPlaylist')}
    ${grab('playlistGroupsFromSchedule')}
    return {
      fetch(s, e) { return fetchChannelPlaylist(1, s, e); },
      group(songs, schedule) { canary.groups++; return playlistGroupsFromSchedule(songs, schedule); },
      cache: channelPlaylistCache,
      canary,
    };
  `);
  const apiFetch = async () => {
    canary.fetches += 1; // a NETWORK request, not a call: the cache must not count
    if (fail) throw new Error('network');
    return body;
  };
  const parseSrDate = (v) => {
    const m = /\/Date\((\d+)\)\//.exec(v || '');
    return m ? Number(m[1]) : null;
  };
  const safeStr = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return factory(apiFetch, parseSrDate, safeStr, 'https://api.sr.se/api/v2', canary);
}

// MEASURED shape (2026-12-08): { copyright, song: [ { title, artist,
// starttimeutc: '/Date(ms)/', stoptimeutc } ] }, newest first in the body.
const BODY = {
  copyright: 'x',
  song: [
    { title: 'Kolmården', artist: 'Jonas Lundqvist', starttimeutc: '/Date(3000)/' },
    { title: 'A Nonsense Christmas', artist: 'Sabrina Carpenter', starttimeutc: '/Date(1000)/' },
    { title: 'no clock', artist: 'Nobody', starttimeutc: null },
    { title: '', artist: '', starttimeutc: '/Date(2000)/' },
  ],
};

test('CANARY: the harness executes the functions extracted from app.js', () => {
  const h = loadHarness({ body: BODY });
  h.fetch(0, 10);
  h.group([], []);
  assert.ok(h.canary.fetches > 0, 'canary: fetchChannelPlaylist never ran');
  assert.ok(h.canary.groups > 0, 'canary: playlistGroupsFromSchedule never ran');
});

test('the playlist body becomes clocked songs, oldest first, junk dropped', async () => {
  const h = loadHarness({ body: BODY });
  const songs = await h.fetch(0, 10);
  assert.deepEqual(songs.map((s) => [s.startMs, s.title]), [[1000, 'A Nonsense Christmas'], [3000, 'Kolmården']],
    'a song without a clock, and a row with no title or artist, must not appear');
});

test('a song is grouped under the programme that was on air when it started', async () => {
  const h = loadHarness({ body: BODY });
  const songs = await h.fetch(0, 10);
  const schedule = [
    { startMs: 0, endMs: 2000, title: 'Programme A' },
    { startMs: 2000, endMs: 4000, title: 'Programme B' },
    { startMs: 4000, endMs: 6000, title: 'Empty programme' },
  ];
  const groups = h.group(songs, schedule);
  assert.deepEqual(groups.map((g) => g.songs.map((s) => s.title)).flat(),
    ['Kolmården', 'A Nonsense Christmas'],
    'both songs must survive the grouping');
  // Newest programme first: Programme B holds the 3000 song.
  assert.match(groups[0].label, /Programme B$/);
  assert.match(groups[1].label, /Programme A$/);
  assert.equal(groups.length, 2, 'a programme with no songs is not a playlist');
});

test('a failed fetch is not cached, so an outage can be retried', async () => {
  const h = loadHarness({ body: BODY, fail: true });
  assert.equal(await h.fetch(0, 10), null);
  assert.equal(h.cache.size, 0, 'a failure must not be remembered as "no playlist"');
  await h.fetch(0, 10);
  assert.equal(h.canary.fetches, 2, 'the second call must really ask again');
});

test('a successful empty playlist IS cached — a talk channel has none', async () => {
  const h = loadHarness({ body: { song: [] } });
  assert.deepEqual(await h.fetch(0, 10), []);
  assert.equal(h.cache.size, 1);
  await h.fetch(0, 10);
  assert.equal(h.canary.fetches, 1, 'the empty answer must be reused, not re-asked');
});

test('the icon is disabled until the answer arrives, and when there is nothing', () => {
  const btn = grab('buildPlaylistButton');
  assert.match(btn, /disabled: true/, 'it must start disabled — nothing is known yet');
  assert.match(btn, /btn\.disabled = !has/, 'it must be enabled only when a list exists');
  assert.match(btn, /btn\.classList\.toggle\('active', has\)/, 'the filled state must follow the answer');
  assert.match(btn, /PLAYLIST_FILLED_SVG : PLAYLIST_OUTLINE_SVG/,
    'filled when there is a playlist, outline when there is not');
  assert.match(btn, /if \(groups && groups\.length\) open\(groups\)/,
    'a click must never open an empty card');
});

test('the playlist control rides at the LEFT of the header icons, evenly spaced', () => {
  // The owner: "the icon positioning left of current icons with the same
  // distance between them if multiple".
  const add = grab('addHeaderControl');
  assert.match(add, /row\.insertBefore\(btn, existing\)/,
    'a new control goes before the icons that are already there');
  // WS239: the watch icon anchors after the playlist icon on episode cards,
  // leaving the playlist in the left slot and the watch in its normal slot.
  assert.match(add, /if \(afterSelector\) \{[\s\S]*?row\.insertBefore\(btn, anchor\.nextSibling\);/,
    'an anchor places a control immediately right of the named control');
  // SUPERSEDED 2026-12-09 (WS144), at least as strongly. WS137 gated its
  // spacing on a `.has-playlist` marker, so a card WITHOUT a playlist — an
  // iTunes episode, a podcast card — kept uneven gaps, which the owner then
  // reported from a screenshot. The spacing is no longer conditional: every
  // header carries the same 25px air, so there is no marker to set and none to
  // lose. This test now pins BOTH halves: the rules exist, and no spacing rule
  // is gated on the playlist.
  assert.doesNotMatch(add, /has-playlist/,
    'the spacing must not be gated on the playlist — a card without one needs it too');
  assert.ok(STYLES.includes('.sheet-header-row .epi-bookmark-btn { margin-left: -4.7px; margin-right: 8.8px; }'),
    'the header bookmark override must exist (a row keeps its margin-left: auto)');
  assert.doesNotMatch(STYLES, /\.has-playlist\s+\.(pod-star|pod-share|epi-bookmark|playlist)/,
    'no header spacing may be scoped to the playlist marker again');
});

test('a channel without an SR playlist gets no control at all', () => {
  const channelCard = grab('openChannelCard');
  assert.match(channelCard, /if \(isSrChannel\)/,
    'the playlist control must be gated on an SR channel');
  const episodeCard = grab('openEpisodeInfoCard');
  assert.match(episodeCard, /isItunes \? null : episodeId/,
    'an iTunes episode has no SR playlist, so it must get no icon');
});

// ---------------------------------------------------------------------------
// WS138 (owner, 2026-12-08): the row's own YouTube / Spotify search links.
//
// The owner asked at T-01a254e4 for "youtube and spotify search icon buttons
// related to the songs". WS137 shipped the playlist list with those buttons out
// of scope, so the requirement is restored here. The DATA is executed in
// itunes-podcast.test.mjs (`songSearchTargets`); what is checked here is the
// wiring that decides WHICH song a row's icons search for -- the failure that
// would actually matter, because borrowing the playhead's song would produce
// two icons that look right and search for something else.
// ---------------------------------------------------------------------------

test('WS138: each playlist row builds its links from ITS OWN song', () => {
  const src = grab('openPlaylistCard');
  const loopAt = src.indexOf('for (const song of group.songs)');
  const targetsAt = src.indexOf('songSearchTargets(song.artist, song.title)');
  const rowAt = src.indexOf("class: 'playlist-row'");
  assert.ok(loopAt !== -1, 'the rows must still come from the group');
  assert.ok(targetsAt > loopAt, 'the links must be built inside the row loop');
  assert.ok(rowAt > targetsAt, 'the targets must exist before the row is appended');
  assert.match(src, /className: 'song-link playlist-link'/,
    'the row icons must reuse the app-wide 36px link box');
  assert.doesNotMatch(src, /nowPlaying|resolvePlayheadMeta|state\.current/,
    'a row must never borrow the playhead song -- that is the R6 mistake again');
});

test('WS138: the pair is pinned right and cannot be squeezed', () => {
  const css = stripComments(STYLES);
  const at = css.indexOf('.playlist-links {');
  assert.ok(at !== -1, '.playlist-links must have a rule');
  const rule = css.slice(at, css.indexOf('}', at));
  assert.match(rule, /margin-left:\s*auto/,
    'the pair must sit at the right edge at every title length');
  assert.match(rule, /flex:\s*none/, 'a long title must not squeeze the tap targets');
  assert.match(rule, /gap:\s*8px/, 'the gap is the separator between two thumb targets');
  assert.match(rule, /align-self:\s*center/,
    'the row keeps its text baseline; the icons centre themselves');
});
