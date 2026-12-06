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
// WS119 — remember the last player across app restarts.
//
// OWNER, relaying the Android tester (2026-12-06): closing the app and
// reopening it shows nothing of what was playing. WS83 already remembers the
// POSITION per episode; this workstream remembers WHICH track was loaded and
// offers it as a "Fortsätt lyssna" row on the home screen.
//
// These tests execute the real functions extracted from app.js (AGENTS.md §7):
// the store round-trips, the live resolver prefers the fresh catalogue entry,
// and the card is built and clicked through the real DOM builder.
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
  const factory = new Function('localStorage', `
    ${grab('safeStr')}
    ${CONSTS}
    ${grab('lastPlaybackSnapshot')}
    ${grab('saveLastPlayback')}
    ${grab('loadLastPlayback')}
    return { lastPlaybackSnapshot, saveLastPlayback, loadLastPlayback,
      _raw: () => localStorage.getItem(LAST_PLAYBACK_KEY),
      _set: (v) => localStorage.setItem(LAST_PLAYBACK_KEY, v) };
  `);
  return factory(localStorage);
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

test('WS119: a news flash is remembered and marked so no resume is offered', () => {
  const s = makeStore();
  s.saveLastPlayback({ ...EPISODE, id: 42, isNewsBroadcast: true, title: 'Nyhet' });
  const got = s.loadLastPlayback();
  assert.equal(got.isNewsBroadcast, true);
  assert.equal(got.title, 'Nyhet');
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

// ---- the card: built with the real `el` helper, clicked through its handler ----
function makeFakeDoc() {
  const createElement = (tag) => ({
    tag, children: [], className: '', textContent: '', attrs: {}, listeners: {},
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(t, fn) { this.listeners[t] = fn; },
    remove() { this.removed = true; },
    closest() { return null; },
  });
  return { createElement, createTextNode: (t) => ({ text: t }) };
}

function buildCard(snap, { current = null, pos = null } = {}) {
  const doc = makeFakeDoc();
  const elFactory = new Function('document', `return (${grab('el')});`);
  const el = elFactory(doc);
  const played = [];
  const factory = new Function(
    'el', 'state', 'loadLastPlayback', 'savedResumePosition', 'fmtDur', 'lastPlaybackTrack', 'toggleTrack',
    `return (${grab('buildLastPlayedCard')});`,
  );
  const build = factory(
    el, { current }, () => snap, () => pos,
    (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`,
    () => snap, (t) => played.push(t),
  );
  return { section: build(), played };
}

test('WS119: the card shows the stop place and reopens the track on tap', () => {
  const { section, played } = buildCard(EPISODE, { pos: { positionS: 734 } });
  assert.equal(section.children[0].textContent, 'Fortsätt lyssna');
  const card = section.children[1];
  assert.equal(card.className, 'news-item');
  assert.equal(card.children[1].children[0].textContent, 'Ett avsnitt');
  assert.equal(card.children[1].children[1].textContent, 'Fortsätt från 12:14 · P3 Dokumentär');
  card.onclick();
  assert.equal(played.length, 1);
  assert.equal(played[0], EPISODE);
  assert.equal(section.removed, true, 'the card must leave once it has been used');
});

test('WS119: live reads "Lyssna live" and no position is asked for', () => {
  const snap = { kind: 'live', id: 164, title: 'P3', audioUrl: 'https://x.test/a' };
  const { section } = buildCard(snap);
  assert.equal(section.children[1].children[1].children[1].textContent, 'Lyssna live');
});

test('WS119: an episode without a saved position reads "Spela igen"', () => {
  const { section } = buildCard(EPISODE);
  assert.equal(section.children[1].children[1].children[1].textContent, 'Spela igen · P3 Dokumentär');
});

test('WS119: no card while a player is already open', () => {
  const { section } = buildCard(EPISODE, { current: { kind: 'live', id: 1 } });
  assert.equal(section, null);
});

test('WS119: the home renders the card above the catalogue', () => {
  const home = grab('renderHome');
  assert.match(home, /buildLastPlayedCard\(\)/);
  assert.ok(home.indexOf('buildLastPlayedCard()') < home.indexOf("buildIconSection('channels'"),
    'the remembered track must sit above the channel row');
});
