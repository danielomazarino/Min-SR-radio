import { test } from 'node:test';
// WS150: card copy is translated through tr(); `new Function` sandboxes have no
// module scope, so the extracted code resolves it on the global object.
globalThis.tr = (sv) => sv;
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const CSS_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);
const CSS = stripComments(CSS_RAW);

// ---------------------------------------------------------------------------
// WS114 — saved podcast episodes.
//
// OWNER BRIEF, 2026-12-06: "Add the ability to save individual podcast episodes
// ... IMPORTANT: The application ALREADY supports marking entire podcasts as
// favorites using a star icon. Do not change, replace or reinterpret this
// existing functionality. We are introducing a separate concept: Saved
// episodes."
//
// These tests EXECUTE the real store functions against a real localStorage stub
// (AGENTS.md §2/§7). A source-text assertion could not tell a store that
// persists from one that writes and forgets, and the brief's central
// requirement — that favourites and saved episodes stay independent — is a
// BEHAVIOUR, not a shape.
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
  // Brace-match from the BODY's opening brace, not the signature: a default
  // parameter would otherwise close the matcher at the parameter list.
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

/** A localStorage stub with the real API surface the store uses. */
function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    _dump: () => Object.fromEntries(map),
  };
}

/**
 * Build a world containing the REAL saved-episode store, wired to a storage
 * stub. Every function under test is extracted from app.js — none is retyped.
 */
function makeStoreWorld(seed) {
  const storage = makeStorage(seed);
  const toasts = [];
  const factory = new Function('deps', `
    const { localStorage, console, showToast, safeStr } = deps;
    // WS132: the store's writes notify the mounted bookmark buttons. This
    // harness has no buttons; the notifier is the store's only new dependency.
    const notifySavedButtons = () => {};
    ${grab('savedEpisodeKey')}
    ${grab('loadSavedEpisodes')}
    ${grab('saveSavedEpisodes')}
    ${grab('isEpisodeSaved')}
    ${grab('toggleSavedEpisode')}
    ${grab('removeSavedEpisode')}
    const SAVED_EPISODES_KEY = 'minradio.savedepisodes.v1';
    const SAVED_EPISODES_MAX = 200;
    return {
      savedEpisodeKey, loadSavedEpisodes, saveSavedEpisodes,
      isEpisodeSaved, toggleSavedEpisode, removeSavedEpisode,
      SAVED_EPISODES_KEY, SAVED_EPISODES_MAX,
    };
  `);
  const world = factory({
    localStorage: storage,
    console: { warn: () => {} },
    showToast: (m) => toasts.push(m),
    safeStr: (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''),
  });
  world._storage = storage;
  world._toasts = toasts;
  return world;
}

const EP = (id, title, extra = {}) => ({
  title,
  podcastName: 'P3 Dokumentär',
  podcastId: 2519,
  audioUrl: `https://example.test/${id}.mp3`,
  duration: 1800,
  publishDateUtc: Date.parse('2026-01-01T00:00:00Z'),
  artwork: 'https://example.test/art.jpg',
  description: 'desc',
  url: `https://www.sverigesradio.se/avsnitt/${id}`,
  ...extra,
});

// ---------------------------------------------------------------------------
// 1. Saving and unsaving
// ---------------------------------------------------------------------------

test('WS114 1: saving an episode stores it, and saving again removes it', () => {
  const w = makeStoreWorld();
  assert.equal(w.isEpisodeSaved('sr', 111), false, 'nothing is saved to begin with');

  const saved = w.toggleSavedEpisode('sr', 111, EP(111, 'Första'));
  assert.equal(saved, true, 'the first toggle must SAVE');
  assert.equal(w.isEpisodeSaved('sr', 111), true, 'the episode must now be saved');
  assert.equal(w.loadSavedEpisodes().length, 1, 'exactly one entry must be stored');

  const unsaved = w.toggleSavedEpisode('sr', 111, EP(111, 'Första'));
  assert.equal(unsaved, false, 'the second toggle must UNSAVE');
  assert.equal(w.isEpisodeSaved('sr', 111), false, 'the episode must be gone');
  assert.equal(w.loadSavedEpisodes().length, 0, 'the store must be empty again');
});

test('WS114 2: the storage key is stable and provider-scoped, never an index', () => {
  const w = makeStoreWorld();
  // The brief: "Use stable episode IDs, never array indexes or display
  // positions." A key that embeds a position would change when a feed
  // reorders, which is exactly what must not happen.
  assert.equal(w.savedEpisodeKey('sr', 111), 'sr:111');
  assert.equal(w.savedEpisodeKey('itunes', 111), 'itunes:111');
  assert.notEqual(w.savedEpisodeKey('sr', 111), w.savedEpisodeKey('itunes', 111),
    'the same numeric id from two providers must not collide');
  // No id -> no key. A key built from a missing id would be a key the user
  // cannot delete.
  assert.equal(w.savedEpisodeKey('sr', null), null);
  assert.equal(w.savedEpisodeKey('sr', undefined), null);
  assert.equal(w.savedEpisodeKey('sr', ''), null);
  // And an episode with no id cannot be saved at all.
  assert.equal(w.toggleSavedEpisode('sr', null, EP(1, 'x')), false);
  assert.equal(w.loadSavedEpisodes().length, 0);
});

test('WS114 3: saving the same episode twice does not duplicate it', () => {
  const w = makeStoreWorld();
  w.toggleSavedEpisode('sr', 111, EP(111, 'A'));
  // A second SAVE of the same key is an UNSAVE by design, so drive the store
  // directly to prove the read path cannot produce two rows for one episode.
  const list = w.loadSavedEpisodes();
  list.push({ ...list[0] });
  w.saveSavedEpisodes(list);
  assert.equal(w.loadSavedEpisodes().length, 2, 'the raw store can hold a duplicate');
  // The VIEW de-duplicates on read; that is asserted in the view test below.
  // Here the guarantee is that toggle() never creates one.
  const w2 = makeStoreWorld();
  w2.toggleSavedEpisode('sr', 111, EP(111, 'A'));
  w2.toggleSavedEpisode('sr', 111, EP(111, 'A')); // unsave
  w2.toggleSavedEpisode('sr', 111, EP(111, 'A')); // save again
  assert.equal(w2.loadSavedEpisodes().length, 1, 'toggle must never accumulate duplicates');
});

// ---------------------------------------------------------------------------
// 2. Independence from podcast favourites
// ---------------------------------------------------------------------------

test('WS114 4: saving an episode never touches the podcast favourites store', () => {
  // THE CENTRAL REQUIREMENT OF THE BRIEF. The favourites store is seeded with
  // real content and must be BYTE-IDENTICAL after every saved-episode write.
  const FAVS = JSON.stringify({ channels: [164], podcasts: [2680] });
  const w = makeStoreWorld({ 'minradio.favorites.v1': FAVS });

  w.toggleSavedEpisode('sr', 111, EP(111, 'A'));
  assert.equal(w._storage.getItem('minradio.favorites.v1'), FAVS,
    'saving an episode must not write the favourites key');

  w.toggleSavedEpisode('sr', 111, EP(111, 'A')); // unsave
  assert.equal(w._storage.getItem('minradio.favorites.v1'), FAVS,
    'unsaving an episode must not write the favourites key');

  w.removeSavedEpisode('sr:111');
  assert.equal(w._storage.getItem('minradio.favorites.v1'), FAVS,
    'removing a saved episode must not write the favourites key');
});

test('WS114 5: the saved store is a SEPARATE key, and no favourites key is read', () => {
  // Structural, and it is the property that makes the independence durable:
  // the store's own source must not mention any favourites key at all.
  const store = [
    grab('loadSavedEpisodes'), grab('saveSavedEpisodes'),
    grab('isEpisodeSaved'), grab('toggleSavedEpisode'), grab('removeSavedEpisode'),
  ].join('\n');
  for (const key of ['minradio.favorites.v1', 'minradio.channels.bauer.v1',
    'minradio.channels.intl.v1', 'minradio.podcasts.external']) {
    assert.ok(!store.includes(key),
      `the saved-episode store must not reference ${key}`);
  }
  assert.ok(store.includes('SAVED_EPISODES_KEY'),
    'the store must use its own key constant');
  // And the key constant itself must be its own value.
  assert.match(APP, /const SAVED_EPISODES_KEY = 'minradio\.savedepisodes\.v1';/,
    'the saved-episode key must be its own, distinct storage key');
});

test('WS114 6: a saved episode does not favourite its podcast, and vice versa', () => {
  // Both directions, driven. The favourites store is the only thing that can
  // make a podcast a favourite, and nothing here writes it.
  const w = makeStoreWorld();
  w.toggleSavedEpisode('sr', 111, EP(111, 'A'));
  assert.equal(w._storage.getItem('minradio.favorites.v1'), null,
    'saving an episode must not create a favourites entry');

  // The reverse: a favourites entry must not create a saved episode.
  const w2 = makeStoreWorld({ 'minradio.favorites.v1': JSON.stringify({ channels: [], podcasts: [2519] }) });
  assert.equal(w2.loadSavedEpisodes().length, 0,
    'a favourited podcast must not produce saved episodes');
});

// ---------------------------------------------------------------------------
// 3. Persistence
// ---------------------------------------------------------------------------

test('WS114 7: saved episodes survive a reload (a fresh read of the same storage)', () => {
  // A reload is modelled honestly: the FIRST world writes, and a SECOND world
  // is built over the SAME storage with no shared in-memory state. If the
  // store kept anything in a module variable, this would fail.
  const first = makeStoreWorld();
  first.toggleSavedEpisode('sr', 111, EP(111, 'A'));
  first.toggleSavedEpisode('sr', 222, EP(222, 'B'));
  assert.equal(first.loadSavedEpisodes().length, 2, 'both must be written');

  // The reload: a NEW world over the SAME storage object. Nothing is carried
  // over except the bytes in localStorage.
  const afterReload = makeStoreWorld(first._storage._dump());
  assert.equal(afterReload.loadSavedEpisodes().length, 2,
    'both saved episodes must survive a reload');
  assert.equal(afterReload.isEpisodeSaved('sr', 111), true);
  assert.equal(afterReload.isEpisodeSaved('sr', 222), true);
  // And the reloaded store must still be writable.
  assert.equal(afterReload.toggleSavedEpisode('sr', 333, EP(333, 'C')), true);
  assert.equal(afterReload.loadSavedEpisodes().length, 3);
});

test('WS114 8: a metadata refresh cannot lose a saved episode', () => {
  // The brief: "Handle metadata refreshes without losing saved items." The
  // store is never rewritten from a fetch, so a refresh can only add or
  // remove. Driven: save, then re-save a DIFFERENT episode (a "refresh"
  // arriving), and confirm the first is untouched.
  const w = makeStoreWorld();
  w.toggleSavedEpisode('sr', 111, EP(111, 'Original title'));
  const before = w.loadSavedEpisodes()[0];

  w.toggleSavedEpisode('sr', 222, EP(222, 'Another'));
  const after = w.loadSavedEpisodes().find((e) => e.key === 'sr:111');
  assert.deepEqual(after, before,
    'an existing saved entry must be byte-identical after another save');
});

test('WS114 9: a corrupted store degrades to empty instead of throwing', () => {
  const w = makeStoreWorld({ 'minradio.savedepisodes.v1': '{not json' });
  assert.deepEqual(w.loadSavedEpisodes(), [], 'corrupt JSON must read as empty');
  // And the store must still be usable afterwards.
  assert.equal(w.toggleSavedEpisode('sr', 111, EP(111, 'A')), true);
  assert.equal(w.loadSavedEpisodes().length, 1);
});

test('WS114 10: malformed entries are dropped, not repaired', () => {
  // An entry with no key cannot be removed, and one with no title cannot be
  // rendered. Inventing either would create a row the user cannot delete.
  const w = makeStoreWorld({
    'minradio.savedepisodes.v1': JSON.stringify([
      { key: 'sr:1', title: 'Good' },
      { title: 'No key' },
      { key: 'sr:2' },
      { key: '', title: 'Empty key' },
      null,
      'not an object',
    ]),
  });
  const list = w.loadSavedEpisodes();
  assert.equal(list.length, 1, 'only the well-formed entry may survive');
  assert.equal(list[0].key, 'sr:1');
});

// ---------------------------------------------------------------------------
// 4. Across different podcasts
// ---------------------------------------------------------------------------

test('WS114 11: the store holds episodes from DIFFERENT podcasts', () => {
  const w = makeStoreWorld();
  w.toggleSavedEpisode('sr', 111, EP(111, 'A', { podcastName: 'P3 Dokumentär', podcastId: 2519 }));
  w.toggleSavedEpisode('sr', 222, EP(222, 'B', { podcastName: 'P3 Soul', podcastId: 2680 }));
  w.toggleSavedEpisode('itunes', 333, EP(333, 'C', { podcastName: 'External Show', podcastId: 999 }));

  const list = w.loadSavedEpisodes();
  assert.equal(list.length, 3, 'all three must be stored');
  const names = list.map((e) => e.podcastName).sort();
  assert.deepEqual(names, ['External Show', 'P3 Dokumentär', 'P3 Soul'],
    'the parent podcast name must be preserved per episode');
  // The keys must remain distinct across providers.
  assert.equal(new Set(list.map((e) => e.key)).size, 3);
});

test('WS114 12: an episode whose parent is unknown is still saved and removable', () => {
  // The brief: "Handle episodes whose parent podcast or metadata is
  // temporarily unavailable gracefully." A missing parent must not block the
  // save, and must not block the removal.
  const w = makeStoreWorld();
  const ok = w.toggleSavedEpisode('sr', 111, {
    title: 'Orphan episode', podcastName: null, podcastId: null,
    audioUrl: 'https://example.test/1.mp3',
  });
  assert.equal(ok, true, 'an episode with no parent must still be saveable');
  const entry = w.loadSavedEpisodes()[0];
  assert.equal(entry.podcastName, null, 'an unknown parent stays null, never a guess');
  assert.equal(entry.podcastId, null);
  assert.equal(w.removeSavedEpisode('sr:111'), true, 'it must still be removable');
  assert.equal(w.loadSavedEpisodes().length, 0);
});

// ---------------------------------------------------------------------------
// 5. The view
// ---------------------------------------------------------------------------

/** A DOM stub rich enough for el() and the saved view. */
function makeDocument() {
  const node = (tag) => {
    const n = {
      tag, children: [], attrs: {}, listeners: {}, className: '', innerHTML: '',
      hidden: false, value: '', disabled: false,
      // `el()` assigns `disabled` as a PROPERTY when the value is truthy, so
      // the stub must carry it as one. Reading it back via getAttribute would
      // report undefined for a genuinely disabled row.
      classList: {
        _s: new Set(),
        add(c) { this._s.add(c); },
        remove(c) { this._s.delete(c); },
        toggle(c, on) { if (on === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else if (on) this._s.add(c); else this._s.delete(c); },
        contains(c) { return this._s.has(c); },
      },
      setAttribute(k, v) {
        n.attrs[k] = String(v);
        // A real element reflects `disabled` onto the property, and the tests
        // read the property because that is what a browser reports. Without
        // this the stub would say a disabled row is enabled.
        if (k === 'disabled') n.disabled = true;
      },
      getAttribute(k) { return n.attrs[k]; },
      appendChild(c) { n.children.push(c); return c; },
      insertBefore(c, ref) { const i = n.children.indexOf(ref); if (i === -1) n.children.push(c); else n.children.splice(i, 0, c); return c; },
      addEventListener(t, fn) { (n.listeners[t] ||= []).push(fn); },
      removeEventListener() {},
      remove() {},
      fire(t, ev = {}) {
        // `onclick` is an ASSIGNED handler, not an addEventListener one, and
        // the real rows use it. A stub that only fired listeners would report
        // "the row does not play" for a row that plays perfectly.
        const assigned = n['on' + t];
        if (typeof assigned === 'function') assigned({ target: n, stopPropagation() {}, preventDefault() {}, ...ev });
        for (const fn of n.listeners[t] || []) fn({ target: n, stopPropagation() {}, preventDefault() {}, ...ev });
      },
      querySelector() { return null; },
    };
    Object.defineProperty(n, 'textContent', {
      get() { return n._text || ''; },
      set(v) { n._text = v; if (v === '') n.children.length = 0; },
    });
    return n;
  };
  return { createElement: node, createTextNode: (t) => ({ text: t, children: [] }), body: node('body') };
}

function findAll(root, cls) {
  const out = [];
  const walk = (x) => {
    for (const c of x.children || []) {
      if (typeof c.className === 'string' && c.className.split(/\s+/).includes(cls)) out.push(c);
      walk(c);
    }
  };
  walk(root);
  return out;
}

/** Build a world with the REAL saved view, over a given storage dump. */
function makeViewWorld(dump) {
  const storage = makeStorage(dump);
  const doc = makeDocument();
  const played = [];
  const factory = new Function('deps', `
    const { document, localStorage, console, showToast, safeStr, playTrack,
            formatTime, formatDay, fmtDur, closeAllCards } = deps;
    // WS132: the store's writes notify the mounted bookmark buttons; this
    // view harness has none.
    const notifySavedButtons = () => {};
    ${grab('savedEpisodeKey')}
    ${grab('loadSavedEpisodes')}
    ${grab('saveSavedEpisodes')}
    ${grab('isEpisodeSaved')}
    ${grab('toggleSavedEpisode')}
    ${grab('removeSavedEpisode')}
    ${grab('el')}
    ${grab('savedRow')}
    ${grab('savedEpisodesForPod')}
    ${grab('groupSavedByPodcast')}
    ${grab('openSavedEpisodesCard')}
    const SAVED_EPISODES_KEY = 'minradio.savedepisodes.v1';
    const SAVED_EPISODES_MAX = 200;
    const BOOKMARK_FILLED_SVG = '<svg></svg>';
    const BOOKMARK_OUTLINE_SVG = '<svg></svg>';
    let lastCard = null;
    const openContextCard = (cfg) => { lastCard = cfg; };
    return { openSavedEpisodesCard, getLastCard: () => lastCard };
  `);
  const world = factory({
    document: doc,
    localStorage: storage,
    console: { warn: () => {} },
    showToast: () => {},
    safeStr: (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''),
    playTrack: (t) => played.push(t),
    // WS117: `savedRow`'s play path now dismisses the WHOLE card stack rather
    // than one card, so the extracted function needs that sibling. Injected as
    // a no-op because this test's property is "playback plays THAT episode" --
    // what happens to the cards is asserted in the WS117 tests, against the
    // real stack.
    closeAllCards: () => {},
    formatTime: () => '1 jan',
    formatDay: () => '1 jan',
    fmtDur: (s) => `${Math.round(s / 60)} min`,
  });
  world._doc = doc;
  world._played = played;
  world._storage = storage;
  return world;
}

/** Open the saved view and return its rendered body. */
function renderSavedView(world) {
  // WS131: the generic view tests (de-dupe, remove) use the ALL-podcasts view
  // -- the properties are view-agnostic, and the global view is the one the
  // home's PODDAR heading opens.
  world.openSavedEpisodesCard();
  const cfg = world.getLastCard();
  assert.ok(cfg, 'the saved view must open a context card');
  const body = world._doc.createElement('div');
  cfg.buildBody(body, () => {}, world._doc.createElement('div'));
  return { cfg, body };
}

const TWO_SAVED = {
  'minradio.savedepisodes.v1': JSON.stringify([
    { key: 'sr:1', provider: 'sr', episodeId: 1, title: 'Ett', podcastName: 'P3 Dokumentär', audioUrl: 'https://e.test/1.mp3', duration: 1800, publishDateUtc: Date.parse('2026-01-01'), savedAt: 1 },
    { key: 'sr:2', provider: 'sr', episodeId: 2, title: 'Två', podcastName: 'P3 Soul', audioUrl: 'https://e.test/2.mp3', duration: 900, publishDateUtc: Date.parse('2026-01-02'), savedAt: 2 },
  ]),
};

test('WS131: a podcast card shows only that podcast\'s saved episodes', () => {
  // OWNER (the tester): "for the save filter icon on each podcast show the
  // episodes saved for that podcast specifically." The bookmark in the podcast
  // card's header passes its pod; the view must filter to it. These snapshots
  // carry no parent id, so the name is the fallback the store allows.
  const w = makeViewWorld(TWO_SAVED);
  w.openSavedEpisodesCard({ id: 2519, name: 'P3 Dokumentär' });
  const cfg = w.getLastCard();
  const body = w._doc.createElement('div');
  cfg.buildBody(body, () => {}, w._doc.createElement('div'));
  const rows = findAll(body, 'saved-row');
  assert.equal(rows.length, 1, 'only the matching podcast\'s episode must be listed');
  assert.equal(findAll(rows[0], 'card-title')[0].textContent, 'Ett');
  assert.equal(cfg.subtitle, 'P3 Dokumentär · 1 sparade',
    'the card must name the podcast it is scoped to');
});

test('WS131: the home saved view groups the episodes per podcast', () => {
  // OWNER (the tester): "group the card per podcast." The global view (the
  // heading's bookmark, no pod) groups; the group title names the show once.
  const w = makeViewWorld(TWO_SAVED);
  w.openSavedEpisodesCard();
  const cfg = w.getLastCard();
  const body = w._doc.createElement('div');
  cfg.buildBody(body, () => {}, w._doc.createElement('div'));
  assert.equal(cfg.title, 'Sparade avsnitt');
  const groups = findAll(body, 'saved-group');
  assert.equal(groups.length, 2, 'one group per podcast');
  const titles = findAll(body, 'saved-group-title').map((t) => t.textContent);
  assert.deepEqual(titles, ['P3 Soul', 'P3 Dokumentär'],
    'groups follow their newest save -- the most recent one first');
  assert.equal(findAll(body, 'saved-row').length, 2, 'every saved episode still appears');
  assert.equal(findAll(groups[0], 'saved-row').length, 1,
    'each group holds only its own podcast\'s episodes');
  assert.equal(findAll(groups[0], 'card-title')[0].textContent, 'Två');
  assert.equal(findAll(groups[1], 'card-title')[0].textContent, 'Ett');
});

test('WS131: the PODDAR heading carries the global saved-view bookmark', () => {
  // OWNER (the tester): the saved filter button "attached as marked with a
  // handwritten red sign" -- the right of the PODDAR heading, left of the
  // update bolt. No pod, so it is the all-podcasts view.
  const fn = grab('buildPodcastSectionHeading');
  assert.match(fn, /buildSavedEpisodesButton\(null\)/,
    'the heading must carry the global saved-view button');
  assert.match(fn, /class: 'podcast-section-actions'/,
    'the bookmark and the update bolt share the heading\'s action row');
  // WS132: the bookmark's centre must sit in the same column as the topbar's ⓘ
  // and the news chevron. MEASURED: it was 4px left (the card header's 6px
  // spacing against the topbar's 2px gap); the heading override is 2px.
  assert.match(CSS, /\.podcast-section-actions \.pod-saved-btn \{ margin-right: 2px; \}/,
    'the heading bookmark must align with the icon column above and below');
});

test('WS114 14: the saved view de-duplicates on read', () => {
  // A hand-edited or older store could hold two entries for one key. The view
  // must not render two rows for one episode.
  const w = makeViewWorld({
    'minradio.savedepisodes.v1': JSON.stringify([
      { key: 'sr:1', provider: 'sr', episodeId: 1, title: 'Ett', podcastName: 'P', audioUrl: 'https://e.test/1.mp3', savedAt: 1 },
      { key: 'sr:1', provider: 'sr', episodeId: 1, title: 'Ett', podcastName: 'P', audioUrl: 'https://e.test/1.mp3', savedAt: 1 },
    ]),
  });
  const { body } = renderSavedView(w);
  assert.equal(findAll(body, 'saved-row').length, 1,
    'one episode must render one row, however many times it is stored');
});

test('WS114 15: removing from the saved view removes it and re-renders', () => {
  const w = makeViewWorld({
    'minradio.savedepisodes.v1': JSON.stringify([
      { key: 'sr:1', provider: 'sr', episodeId: 1, title: 'Ett', podcastName: 'P', audioUrl: 'https://e.test/1.mp3', savedAt: 1 },
      { key: 'sr:2', provider: 'sr', episodeId: 2, title: 'Två', podcastName: 'P', audioUrl: 'https://e.test/2.mp3', savedAt: 2 },
    ]),
  });
  const { body } = renderSavedView(w);
  const rows = findAll(body, 'saved-row');
  assert.equal(rows.length, 2);
  // The remove control is the row's own filled bookmark.
  const remove = findAll(rows[0], 'saved-remove')[0];
  assert.ok(remove, 'each row must carry its own remove control');
  remove.fire('click');
  // The store must have lost exactly that one.
  const left = JSON.parse(w._storage.getItem('minradio.savedepisodes.v1'));
  assert.equal(left.length, 1, 'exactly one episode must be removed');
  assert.equal(left[0].key, 'sr:1', 'the OTHER episode must survive');
  // And the list must have re-rendered without it.
  assert.equal(findAll(body, 'saved-row').length, 1,
    'the view must re-render after a removal');
});

test('WS114 16: playback from the saved view plays THAT episode', () => {
  const w = makeViewWorld({
    'minradio.savedepisodes.v1': JSON.stringify([
      { key: 'sr:7', provider: 'sr', episodeId: 7, title: 'Spela mig', podcastName: 'P3 Soul',
        podcastId: 2680, audioUrl: 'https://e.test/7.mp3', duration: 1200,
        artwork: 'https://e.test/a.jpg', description: 'd', url: 'https://sr.se/avsnitt/7', savedAt: 1 },
    ]),
  });
  const { body } = renderSavedView(w);
  const row = findAll(body, 'saved-row')[0];
  row.fire('click');
  assert.equal(w._played.length, 1, 'the row must start playback');
  const t = w._played[0];
  assert.equal(t.kind, 'episode');
  assert.equal(t.id, 7, 'the episode id must be the saved one');
  assert.equal(t.audioUrl, 'https://e.test/7.mp3', 'the saved audio URL must be used');
  assert.equal(t.subtitle, 'P3 Soul', 'the parent podcast must travel with the track');
  assert.equal(t.programId, 2680, 'the parent id must travel, for the title-tap card');
});

test('WS114 17: an episode with no audio is listed but not playable', () => {
  const w = makeViewWorld({
    'minradio.savedepisodes.v1': JSON.stringify([
      { key: 'sr:9', provider: 'sr', episodeId: 9, title: 'Utan ljud', podcastName: 'P', audioUrl: null, savedAt: 1 },
    ]),
  });
  const { body } = renderSavedView(w);
  const row = findAll(body, 'saved-row')[0];
  assert.ok(row, 'the episode must still be listed');
  assert.equal(row.disabled, true, 'a row with no audio must not be tappable');
  row.fire('click');
  assert.equal(w._played.length, 0, 'nothing may be played');
});

test('WS114 18: the empty state is useful, not blank', () => {
  const w = makeViewWorld({});
  const { cfg, body } = renderSavedView(w);
  assert.equal(cfg.subtitle, 'Inga sparade', 'the card must say the list is empty');
  assert.equal(findAll(body, 'saved-row').length, 0, 'no rows may be rendered');
  const title = findAll(body, 'saved-empty-title')[0];
  const hint = findAll(body, 'saved-empty-hint')[0];
  assert.ok(title, 'the empty state must have a heading');
  assert.ok(hint, 'the empty state must say how to add an episode');
  assert.match(hint.textContent, /bokmärket/i,
    'the hint must point at the bookmark control');
});

// ---------------------------------------------------------------------------
// 6. Placement and the untouched star
// ---------------------------------------------------------------------------

test('WS114 19: the podcast-card bookmark is inserted IMMEDIATELY LEFT of the star', () => {
  // The brief is explicit about position. Both cards must insert the bookmark
  // BEFORE the star, so the header order is [bookmark][star][close].
  const srCard = grab('openPodcastCard');
  const extCard = grab('openExternalPodcastCard');
  for (const [name, body] of [['SR', srCard], ['iTunes', extCard]]) {
    const savedAt = body.indexOf('buildSavedEpisodesButton(pod)');
    const starAt = body.indexOf('buildFavStarButton(pod');
    assert.notEqual(savedAt, -1, `${name} card must build the saved-episodes button`);
    assert.notEqual(starAt, -1, `${name} card must still build the star`);
    assert.ok(savedAt < starAt,
      `${name} card: the bookmark must be inserted BEFORE the star, so it `
      + 'renders immediately to its left');
  }
});

test('WS114 20: the existing star is unchanged in appearance and behaviour', () => {
  // The brief: "The existing star must remain unchanged in both appearance and
  // behaviour." Asserted on the star's own builder and CSS, which this change
  // must not have touched.
  const star = grab('buildFavStarButton');
  assert.ok(/class: `pod-star-btn\$\{isFav\(\) \? ' active' : ''\}`/.test(star),
    'the star must keep its own class and active state');
  assert.ok(/loadFavorites\(\)\[kind\]\.includes\(item\.id\)/.test(star),
    'the star must keep reading the favourites store');
  assert.ok(/removeFavoriteRow\(kind, item\.id, item\.name\)/.test(star),
    'the star must keep using the single favourites writer');
  // The star's CSS must be untouched: same 44px box, same 22px glyph.
  assert.match(CSS, /\.pod-star-btn \{[^}]*width: 44px;[^}]*height: 44px;/,
    'the star must keep its 44px box');
  assert.match(CSS, /\.pod-star-btn svg \{[^}]*width: 22px;[^}]*height: 22px;/,
    'the star must keep its 22px glyph');
});

test('WS114 21: the bookmark does not grow the episode row', () => {
  // The brief: "Not unnecessarily increase card height or width." MEASURED in
  // the browser: a 32px button plus the row's 10px padding made every row 53px
  // instead of 44px. The negative block margins are what keep it at 44px, so
  // they are asserted rather than left to be rediscovered.
  const rule = /\.epi-bookmark-btn \{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'the episode bookmark must have its own rule');
  const body = rule[1];
  assert.match(body, /width: 32px;/, 'the control must be 32px wide');
  assert.match(body, /height: 32px;/, 'the control must be 32px tall');
  assert.match(body, /margin-block: -5px;/,
    'the negative block margin is what keeps the row at its original height');
  assert.match(body, /margin-left: auto;/,
    'the control must sit at the row\'s right edge, not squeeze the title');
});

test('WS114 22: the bookmark has an accessible label and a clear active state', () => {
  const btn = grab('buildEpisodeBookmarkButton');
  assert.ok(/setAttribute\('aria-label'/.test(btn), 'the control must be labelled');
  assert.ok(/setAttribute\('aria-pressed'/.test(btn),
    'a toggle must expose its state to assistive tech');
  assert.ok(/classList\.toggle\('active'/.test(btn),
    'the saved state must be visible, not only in storage');
  assert.ok(/BOOKMARK_FILLED_SVG : BOOKMARK_OUTLINE_SVG/.test(btn),
    'saved must be filled and unsaved outlined, as the brief requires');
  // The card-level button must be labelled too.
  const cardBtn = grab('buildSavedEpisodesButton');
  assert.ok(/aria-label': 'Sparade avsnitt'/.test(cardBtn),
    'the card bookmark must be labelled');
  // ---- WS132 (owner, 2026-12-07): THE HEADER BOOKMARK SHOWS THE SAVED STATE ----
  // Filled when its scope has saved episodes, outlined when not; every store
  // write re-paints the mounted buttons, so an open card cannot go stale.
  assert.ok(/filled \? BOOKMARK_FILLED_SVG : BOOKMARK_OUTLINE_SVG/.test(cardBtn),
    'the header bookmark must show the saved state');
  assert.ok(/savedButtonPaints\.add\(paint\)/.test(cardBtn),
    'the button must register its paint for later store changes');
  assert.match(grab('toggleSavedEpisode'), /notifySavedButtons\(\)/,
    'a save must re-paint the mounted bookmarks');
  assert.match(grab('removeSavedEpisode'), /notifySavedButtons\(\)/,
    'a remove must re-paint the mounted bookmarks');
});

test('WS114 23: saving from a row does not also play the episode', () => {
  // The row is a <button>; without stopPropagation a tap on the bookmark would
  // bubble to the row and start playback. That is a real defect, not a detail.
  const btn = grab('buildEpisodeBookmarkButton');
  assert.ok(/ev\.stopPropagation\(\)/.test(btn),
    'the bookmark must stop the click reaching the row');
  assert.ok(/ev\.preventDefault\(\)/.test(btn),
    'the bookmark must not trigger the row\'s default action');
  // And the same rule in the saved view's remove control.
  const row = grab('savedRow');
  assert.ok(/ev\.stopPropagation\(\)/.test(row),
    'the saved view\'s remove control must not also play the episode');
});

test('WS114 24: the episode bookmark is on BOTH podcast cards', () => {
  // "Add a bookmark control to every podcast episode" — SR and iTunes alike.
  const srCard = grab('openPodcastCard');
  const extCard = grab('openExternalPodcastCard');
  assert.ok(/buildEpisodeBookmarkButton\('sr', ep\.id/.test(srCard),
    'the SR card must put a bookmark on every episode row');
  assert.ok(/buildEpisodeBookmarkButton\('itunes', ep\.id/.test(extCard),
    'the iTunes card must put a bookmark on every episode row');
});
