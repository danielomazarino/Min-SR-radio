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
// WS119b — remember the last player, ask with a pop-up over the restored
// player, and leave the home's section order untouched.
//
// OWNER, on the first WS119 design (a home row): "i don't accept the design you
// used ... use a pop-up card over the player ... one button to continue where
// left and one for not to continue. one of the most important thing for me is
// that the order of sections is fixed."
//
// The real functions are extracted from app.js and driven (AGENTS.md §7).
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

const CONSTS = [
  APP.match(/const LAST_PLAYBACK_KEY = '[^']*';/)[0],
  APP.match(/const LAST_PLAYBACK_TTL_MS = [^;]+;/)[0],
].join('\n');

function makeStore(seed = {}) {
  const storage = new Map(Object.entries(seed));
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
  };
  const state = { current: null };
  const audioEl = { currentTime: 0, duration: NaN };
  const factory = new Function('localStorage', 'state', 'audioEl', `
    ${grab('safeStr')}
    ${CONSTS}
    ${grab('lastPlaybackSnapshot')}
    ${grab('playheadWallMs')}
    ${grab('writeLastPlayback')}
    ${grab('saveLastPlayback')}
    ${grab('saveLastPlaybackPosition')}
    ${grab('loadLastPlayback')}
    ${grab('clearLastPlayback')}
    return { lastPlaybackSnapshot, saveLastPlayback, saveLastPlaybackPosition,
      loadLastPlayback, clearLastPlayback,
      _state: state, _audio: audioEl,
      _raw: () => localStorage.getItem(LAST_PLAYBACK_KEY),
      _set: (v) => localStorage.setItem(LAST_PLAYBACK_KEY, v) };
  `);
  return factory(localStorage, state, audioEl);
}

const EPISODE = {
  kind: 'episode', id: 9357094, title: 'Ett avsnitt', subtitle: 'P3 Dokumentär',
  artwork: 'https://example.test/a.jpg', duration: 1820, provider: 'sr',
  programId: 164, programName: 'P3 Dokumentär', url: 'https://example.test/ep',
  description: 'Om något.', audioUrl: 'https://example.test/a.m4a',
  isNewsBroadcast: false,
};

test('WS119: an episode round-trips with its metadata', () => {
  const s = makeStore();
  s.saveLastPlayback(EPISODE);
  const got = s.loadLastPlayback();
  assert.equal(got.kind, 'episode');
  assert.equal(got.id, 9357094);
  assert.equal(got.title, 'Ett avsnitt');
  assert.equal(got.programName, 'P3 Dokumentär');
  assert.equal(got.audioUrl, 'https://example.test/a.m4a');
  assert.equal(got.duration, 1820);
});

test('WS119: a live track round-trips with its candidates', () => {
  const s = makeStore();
  s.saveLastPlayback({
    kind: 'live', id: 164, title: 'P3', subtitle: 'Direkt',
    audioUrl: 'https://example.test/live.m3u8', artwork: 'https://example.test/p3.png',
    candidates: [{ url: 'https://example.test/live.m3u8', transport: 'hls' }],
  });
  const got = s.loadLastPlayback();
  assert.equal(got.kind, 'live');
  assert.equal(got.id, 164);
  assert.equal(got.audioUrl, 'https://example.test/live.m3u8');
  assert.equal(got.candidates[0].transport, 'hls');
});

test('WS119: a snapshot older than 30 days is ignored', () => {
  const s = makeStore();
  s.saveLastPlayback(EPISODE);
  const raw = JSON.parse(s._raw());
  raw.savedAt = Date.now() - 31 * 24 * 60 * 60 * 1000;
  s._set(JSON.stringify(raw));
  assert.equal(s.loadLastPlayback(), null);
});

test('WS119: corrupt storage and a missing URL are ignored, never thrown', () => {
  const s = makeStore();
  s._set('{not json');
  assert.equal(s.loadLastPlayback(), null);
  s.saveLastPlayback({ ...EPISODE, audioUrl: null });
  assert.equal(s.loadLastPlayback(), null, 'a track that cannot be played is not offered');
});

test('WS119: "Inte nu" clears the remembered track so it cannot nag', () => {
  const s = makeStore();
  s.saveLastPlayback(EPISODE);
  assert.ok(s.loadLastPlayback());
  s.clearLastPlayback();
  assert.equal(s.loadLastPlayback(), null);
});

test('WS119: playTrack is the one writer of the remembered track', () => {
  assert.match(grab('playTrack'), /saveLastPlayback\(track\)/);
});

function runLive(snap, { channels = [], bauer = [], intl = [] } = {}) {
  const factory = new Function(
    'snap', 'state', 'loadBauerFavorites', 'loadIntlFavorites', 'liveCandidates',
    `return (${grab('lastPlaybackTrack')})(snap);`,
  );
  return factory(snap, { channels }, () => bauer, () => intl,
    (c) => [{ url: `${c.liveaudioUrl}?cand`, transport: 'hls' }]);
}

test('WS119: a live snapshot resolves against the FRESH channel entry', () => {
  const snap = { kind: 'live', id: 164, title: 'Gammal', audioUrl: 'https://old.test/x' };
  const got = runLive(snap, {
    channels: [{ id: 164, name: 'P3', liveaudioUrl: 'https://new.test/p3', image: 'img', tagline: 'Musik' }],
  });
  assert.equal(got.title, 'P3');
  assert.equal(got.audioUrl, 'https://new.test/p3', 'the saved URL must not win over the catalogue');
  assert.equal(got.candidates[0].url, 'https://new.test/p3?cand');
  assert.equal(got.subtitle, 'Direkt');
});

test('WS119: a channel gone from the catalogue falls back to the snapshot', () => {
  const snap = { kind: 'live', id: 164, title: 'P3', audioUrl: 'https://old.test/x' };
  const got = runLive(snap, { channels: [] });
  assert.equal(got.audioUrl, 'https://old.test/x');
});

test('WS119: an episode snapshot is returned unchanged', () => {
  assert.equal(runLive(EPISODE), EPISODE);
});

// ---- the pop-up's words ----
function promptFor(snap, pos) {
  const fmtFactory = new Function(`return (${grab('fmtDur')});`);
  const fmtDur = fmtFactory();
  const factory = new Function('snap', 'pos', 'fmtDur',
    `return (${grab('lastPlaybackPrompt')})(snap, pos);`);
  return factory(snap, pos, fmtDur);
}

test('WS119c: an episode with a stop place offers "Fortsätt från 12:14"', () => {
  const p = promptFor(EPISODE, { positionS: 734 });
  assert.equal(p.line, 'Du stannade vid 12:14.');
  assert.equal(p.continueLabel, 'Fortsätt från 12:14');
});

test('WS119c: an episode without a stop place still offers only "Fortsätt"', () => {
  const p = promptFor(EPISODE, null);
  assert.equal(p.line, 'Spelades senast.');
  assert.equal(p.continueLabel, 'Fortsätt');
});

test('WS119c: a live track offers only "Fortsätt"', () => {
  const p = promptFor({ kind: 'live', id: 164, title: 'P3' }, null);
  assert.equal(p.line, 'Spelades senast.');
  assert.equal(p.continueLabel, 'Fortsätt');
});

test('WS119c: no "Spela igen" or "Lyssna live" survives anywhere in the prompt', () => {
  const src = grab('lastPlaybackPrompt') + grab('openLastPlaybackSheet');
  assert.ok(!/Spela igen/.test(src), 'the owner rejected a replay choice');
  assert.ok(!/Lyssna live/.test(src), 'the only continue choice is Fortsätt');
});

// ---- WS122: live is offered only when skipped back AND still in the window ----
function liveResume(snap, nowMs) {
  const factory = new Function('snap', 'nowMs', 'dvrClockLabel',
    `return (${grab('lastPlaybackLiveResume')})(snap, nowMs);`);
  return factory(snap, nowMs, (d) => d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }));
}

test('WS122: a live-edge snapshot is excluded from the card', () => {
  const now = Date.now();
  assert.equal(liveResume({ kind: 'live', live: { atLiveEdge: true, playheadWallMs: null, seekableDuration: 10800 } }, now), null,
    'a channel at the live edge must not offer a card');
  assert.equal(liveResume({ kind: 'live', live: null }, now), null,
    'an unknown live state is excluded too, not guessed at');
});

test('WS122: a skipped-back snapshot inside the DVR window offers its clock position', () => {
  const now = Date.now();
  const wall = now - 12 * 60 * 1000;
  const pos = liveResume({ kind: 'live', live: { atLiveEdge: false, playheadWallMs: wall, seekableDuration: 10800 } }, now);
  assert.ok(pos, 'a skipped-back channel inside the window is offered');
  assert.equal(Math.round(pos.behindS), 720);
  assert.equal(pos.liveWallMs, wall);
  assert.match(pos.label, /^\d{2}:\d{2}$/);
});

test('WS122: a skipped-back snapshot that has rolled out of the window is excluded', () => {
  const now = Date.now();
  const wall = now - (3 * 3600 + 60) * 1000;
  assert.equal(liveResume({ kind: 'live', live: { atLiveEdge: false, playheadWallMs: wall, seekableDuration: 3 * 3600 } }, now), null,
    'a position the DVR no longer holds must not become a jump to live');
});

test('WS122: no saved window means no card', () => {
  const now = Date.now();
  assert.equal(liveResume({ kind: 'live', live: { atLiveEdge: false, playheadWallMs: now - 60000, seekableDuration: null } }, now), null);
});

test('WS122: the live prompt says where it was and continues there', () => {
  const p = promptFor({ kind: 'live' }, { liveWallMs: Date.now() - 720000, behindS: 720, label: '22:52' });
  assert.equal(p.line, 'Du lyssnade 22:52.');
  assert.equal(p.continueLabel, 'Fortsätt från 22:52');
});

test('WS122: Fortsätt on a live card carries the wall-clock position into the player', () => {
  const sheet = grab('openLastPlaybackSheet');
  assert.match(sheet, /__resumeWallMs = pos\.liveWallMs/);
  assert.match(grab('updateSeekableState'), /__resumeWallMs/,
    'the player must apply the wall-clock position when the window is known');
  assert.match(grab('restoreLastPlaybackPrompt'), /lastPlaybackLiveResume\(snap, Date\.now\(\)\)/,
    'the card gate must run before the player is restored');
});

test('WS122: a skipped-back live track saves its DVR state', () => {
  const s = makeStore();
  const live = { kind: 'live', id: 164, title: 'P2', audioUrl: 'https://x.test/live', provider: 'sr' };
  s.saveLastPlayback(live);
  s._state.current = live;
  live.dvrAvailable = true;
  live.seekableDuration = 10800;
  live.seekableEnd = 100;
  live.atLiveEdge = false;
  s._audio.currentTime = 40;
  s.saveLastPlaybackPosition();
  const got = s.loadLastPlayback();
  assert.equal(got.live.atLiveEdge, false);
  assert.equal(got.live.seekableDuration, 10800);
  assert.ok(Number.isFinite(got.live.playheadWallMs), 'the playhead clock must be saved');
});

test('WS122: a live-edge track saves atLiveEdge true and no clock', () => {
  const s = makeStore();
  const live = { kind: 'live', id: 164, title: 'P2', audioUrl: 'https://x.test/live', provider: 'sr' };
  s.saveLastPlayback(live);
  s._state.current = live;
  live.dvrAvailable = true;
  live.seekableDuration = 10800;
  live.seekableEnd = 100;
  live.atLiveEdge = true;
  s._audio.currentTime = 98;
  s.saveLastPlaybackPosition();
  const got = s.loadLastPlayback();
  assert.equal(got.live.atLiveEdge, true);
  assert.equal(got.live.playheadWallMs, null);
});

test('WS119c: the snapshot carries the playhead, news included', () => {
  const s = makeStore();
  const news = { ...EPISODE, isNewsBroadcast: true };
  s.saveLastPlayback(news);
  assert.equal(s.loadLastPlayback().positionS, null);
  s._state.current = news;
  s._audio.currentTime = 734;
  s.saveLastPlaybackPosition();
  assert.equal(s.loadLastPlayback().positionS, 734, 'a flash must resume where it stopped');
});

test('WS119c: a superseded track must not write its playhead', () => {
  const s = makeStore();
  s.saveLastPlayback(EPISODE);
  s._state.current = { ...EPISODE, id: 999 };
  s._audio.currentTime = 500;
  s.saveLastPlaybackPosition();
  assert.equal(s.loadLastPlayback().positionS, null);
});

test('WS119c: the pop-up is the app CARD, with exactly the two choices', () => {
  const sheet = grab('openLastPlaybackSheet');
  assert.match(sheet, /openContextCard\(\{/,
    'the prompt must use the app card, not a sleep-sheet clone');
  assert.match(sheet, /onClose: \(\) => \{ if \(!proceeding\) decline\(\); \}/,
    'the close gesture must mean Inte nu');
  assert.match(sheet, /text: 'Inte nu'/, 'the decline button');
  assert.match(sheet, /__resumeFromS = pos\.positionS/, 'continue must carry the stop place');
  assert.match(sheet, /clearLastPlayback\(\)/, 'decline must forget the snapshot');
  assert.match(sheet, /stopAndClosePlayer\(\{ savePosition: false \}\)/,
    'decline must close the restored player without saving a 0 position over the real one');
});

test('WS119b: boot restores the track and opens the pop-up', () => {
  assert.match(grab('boot'), /restoreLastPlaybackPrompt\(\)/);
  assert.match(grab('restoreLastPlaybackPrompt'), /openLastPlaybackSheet\(snap, track, pos\)/);
  assert.match(grab('restoreLastPlaybackPrompt'), /renderPlayer\(\)/,
    'the player behind the pop-up must be rendered');
});

test('WS119b: stopAndClosePlayer can skip the position save', () => {
  const fn = grab('stopAndClosePlayer');
  assert.match(fn, /\{ savePosition = true \} = \{\}/);
  assert.match(fn, /if \(savePosition\) \{\s*savePlaybackPosition\(\);\s*saveLastPlaybackPosition\(\);/,
    'the normal close saves both stores; the Inte nu close skips both');
});

test('WS119b: the home keeps its fixed section order and grows no new section', () => {
  const home = grab('renderHome');
  assert.ok(!/buildLastPlayedCard|last-played-section/.test(home),
    'the remembered track must not become a home section');
  assert.ok(home.indexOf("buildIconSection('channels'") < home.indexOf("buildIconSection('podcasts'"),
    'Kanaler must stay above Poddar');
});
