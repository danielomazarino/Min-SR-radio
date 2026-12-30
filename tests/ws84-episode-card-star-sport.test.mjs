import { test } from 'node:test';
import { dayLabel } from '../src/i18n.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);

// ---------------------------------------------------------------------------
// WS84 — episode info card, podcast favourite star, selectable news source.
//
// OWNER, 2026-11-11: (1) long-press on a podcast episode shows the episode
// information card; (2) a star button on the podcast card, filled when the
// podcast is a favourite, clicking removes it from favourites; (3) a sport
// news option with a settings toggle.
//
// These tests assert BEHAVIOUR (AGENTS.md §2): the real functions are
// extracted from app.js by brace matching and executed against a driven
// world. Nothing here re-implements the logic under test.
// ---------------------------------------------------------------------------

function grab(name, src = APP) {
  const start = src.indexOf(`function ${name}(`);
  const asyncStart = src.indexOf(`async function ${name}(`);
  const from = asyncStart !== -1 && (start === -1 || asyncStart < start) ? asyncStart : start;
  assert.notEqual(from, -1, `${name} must exist in app.js`);
  let d = 0, end = from;
  for (let i = from; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  return src.slice(from, end + 1);
}

function grabConst(name, src = APP) {
  const start = src.indexOf(`const ${name} =`);
  assert.notEqual(start, -1, `const ${name} must exist in app.js`);
  let d = 0, end = -1;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  assert.notEqual(end, -1, `const ${name} must be an object literal`);
  return src.slice(start, end + 1) + ';';
}

// Array literals (NEWS_SOURCE_ORDER / NEWS_SINGLE) are not object literals, so
// grabConst's brace matcher cannot read them. Extracted, never retyped, so a
// change to the app's source list cannot go unnoticed by this harness.
function grabArray(name, src = APP) {
  const m = new RegExp(`const ${name} = (\\[[^\\]]*\\]);`).exec(src);
  assert.ok(m, `const ${name} must be an array literal`);
  return `const ${name} = ${m[1]};`;
}

// A world with the real store functions, the news-feed store, and a DOM stub
// sufficient for buildFavStarButton (classList/setAttribute on one node).
function makeWorld() {
  const storage = new Map();
  const localStorageStub = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
  };
  const toasts = [];
  const factory = new Function('deps', `
    const { localStorage, showToast } = deps;
    const FAVORITES_KEY = 'minradio.favorites.v1';
    const EXTERNAL_PODCASTS_KEY = 'minradio.podcasts.ext.v1';
    const MAX_FAVORITES = 4;
    const HARD_CAP = MAX_FAVORITES * 4;
    const PODCAST_ORDER_KEY = 'minradio.podcasts.order.v1';
    ${grabConst('NEWS_FEEDS').replace(/^  /gm, '')}
    const NEWS_FEED_KEY = 'minradio.newsfeed.v1';
    ${grabArray('NEWS_SOURCE_ORDER')}
    ${grabArray('NEWS_SINGLE')}
    ${grab('normalizeNewsSelection').replace(/^  /gm, '')}
    ${grab('loadNewsSelection').replace(/^  /gm, '')}
    ${grab('saveNewsSelection').replace(/^  /gm, '')}
    ${grab('newsSelectionLabel').replace(/^  /gm, '')}
    ${grab('safeStr').replace(/^  /gm, '')}
    ${grab('loadFavorites').replace(/^  /gm, '')}
    ${grab('saveFavorites').replace(/^  /gm, '')}
    ${grab('loadExternalPodcasts').replace(/^  /gm, '')}
    ${grab('saveExternalPodcasts').replace(/^  /gm, '')}
    const BAUER_FAV_KEY = 'minradio.channels.bauer.v1';
    const INTL_FAV_KEY = 'minradio.channels.intl.v1';
    const CHANNEL_ORDER_KEY = 'minradio.channel-order.v1';
    const mapBauerStation = (s) => (s && Number.isInteger(s.id) ? s : null);
    const mapIntlStation = (s) => (s && Number.isInteger(s.id) ? s : null);
    ${grab('loadBauerFavorites').replace(/^  /gm, '')}
    ${grab('saveBauerFavorites').replace(/^  /gm, '')}
    ${grab('loadIntlFavorites').replace(/^  /gm, '')}
    ${grab('saveIntlFavorites').replace(/^  /gm, '')}
    ${grab('loadChannelOrder').replace(/^  /gm, '')}
    ${grab('saveChannelOrder').replace(/^  /gm, '')}
    ${grab('channelRowOrder').replace(/^  /gm, '')}
    ${grab('persistChannelRowOrder').replace(/^  /gm, '')}
    ${grab('toggleExternalPodcast').replace(/^  /gm, '')}
    ${grab('toggleBauerFavorite').replace(/^  /gm, '')}
    ${grab('toggleIntlFavorite').replace(/^  /gm, '')}
    ${grab('addFavoriteRow').replace(/^  /gm, '')}
    ${grab('removeFavoriteRow').replace(/^  /gm, '')}
    // WS175: the star re-renders the home row after a change. The harness has no
    // DOM for the home screen, so the call is recorded instead.
    const renderHome = () => { deps.onRenderHome(); };
    // WS176: a saved podcast outside SR's podcast catalogue is fetched by id so
    // its icon can be drawn at once. The harness stubs the network: the point
    // under test is that the WRITE reaches the catalogue the home row reads.
    const state = { podcasts: [] };
    const pendingProgrammeFetches = new Set();
    const fetchProgrammesByIds = async (ids) => ids.map((id) => ({
      id, name: 'Fetched ' + id, description: '', image: null, siteurl: null,
    }));
    ${grab('ensureProgrammeInCatalogue').replace(/^  /gm, '')}
    ${grab('loadPodcastOrder').replace(/^  /gm, '')}
    ${grab('savePodcastOrder').replace(/^  /gm, '')}
    ${grab('podcastRowOrder').replace(/^  /gm, '')}
    ${grab('persistPodcastRowOrder').replace(/^  /gm, '')}
    const STAR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';
    ${grab('buildFavStarButton').replace(/^  /gm, '')}
    ${grab('addStarToHeader').replace(/^  /gm, '')}
    const el = (tag, attrs = {}) => {
      const node = deps.makeNodeStub();
      node._tag = tag;
      node._attrs = attrs;
      if (attrs.class) node.classList.add(...attrs.class.split(' ').filter(Boolean));
      return node;
    };
    return { state, ensureProgrammeInCatalogue, loadNewsSelection, saveNewsSelection, newsSelectionLabel, loadFavorites, saveFavorites,
      loadExternalPodcasts, saveExternalPodcasts, removeFavoriteRow, addFavoriteRow,
      podcastRowOrder, persistPodcastRowOrder, buildFavStarButton, addStarToHeader,
      raw: (k) => localStorage.getItem(k) };
  `);
  const homeRenders = [];
  const world = factory({
    localStorage: localStorageStub,
    showToast: (m) => toasts.push(m),
    onRenderHome: () => homeRenders.push(Date.now()),
    makeNodeStub,
  });
  return { storage, toasts, homeRenders, ...world };
}

// A minimal DOM node stub for the star button. el() assigns node._attrs =
// attrs, so setAttribute must write THERE — the closure attrs object from
// makeNodeStub is not the same object the real el() hands the node.
function makeNodeStub() {
  const classes = new Set();
  const node = {
    classList: {
      toggle: (c, on) => { on ? classes.add(c) : classes.delete(c); },
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (c) => classes.delete(c),
    },
    setAttribute(k, v) { node._attrs[k] = v; },
    _classes: classes, _attrs: {},
  };
  return node;
}

// ---- Feature 3: the news source toggle -------------------------------------

test('WS84/WS116: the news selection defaults to Ekot and a corrupt value falls back to Ekot', () => {
  const w = makeWorld();
  assert.deepEqual(w.loadNewsSelection(), ['ekot'], 'no stored value → Ekot');
  w.saveNewsSelection(['nonsense']);
  assert.deepEqual(w.loadNewsSelection(), ['ekot'], 'a corrupt value must not break the feed');
});

test('WS84/WS116: the single choice persists, and the legacy strings still load', () => {
  const w = makeWorld();
  w.saveNewsSelection(['sport']);
  assert.deepEqual(w.loadNewsSelection(), ['sport'], 'sport must be selectable');
  assert.equal(w.raw('minradio.newsfeed.v1'), '["sport"]', 'the choice must persist as a list');
  w.saveNewsSelection(['ekot']);
  assert.deepEqual(w.loadNewsSelection(), ['ekot'], 'switching back must work');
  // An existing user who stored the old single string keeps their choice.
  w.storage.set('minradio.newsfeed.v1', 'sport');
  assert.deepEqual(w.loadNewsSelection(), ['sport'], 'legacy single string must still load');
  w.storage.set('minradio.newsfeed.v1', 'alla');
  assert.deepEqual(w.loadNewsSelection(), ['ekot', 'sport', 'kultur', 'vetenskap'],
    'legacy "alla" must become all four sources');
});

test('WS116: a multi-select is deduped, put in source order, and never empty', () => {
  const w = makeWorld();
  assert.deepEqual(w.saveNewsSelection(['vetenskap', 'ekot', 'kultur', 'ekot', 'nonsense']),
    ['ekot', 'kultur', 'vetenskap'],
    'duplicates and unknown keys are dropped; the source order is stable');
  assert.deepEqual(w.saveNewsSelection([]), ['ekot'], 'an empty selection falls back to Ekot');
});

test('WS116: the all-sources selection is exactly the four verified feeds', () => {
  const w = makeWorld();
  assert.deepEqual(w.saveNewsSelection(['ekot', 'sport', 'kultur', 'vetenskap']),
    ['ekot', 'sport', 'kultur', 'vetenskap'],
    'the "Alla källor" selection must be the four feeds the app verified');
});

test('WS116: all four verified feeds are registered, with the parser following the selection', () => {
  // The parser must read the SELECTED sources, not a hardcoded one — otherwise
  // the setting would change the label while the app kept fetching Ekot.
  const fn = grab('fetchNewsFlashes');
  assert.match(fn, /const selection = loadNewsSelection\(\);/,
    'fetchNewsFlashes must read the selected sources, not a constant');
  assert.match(fn, /selection\.map\(\(name\) => NEWS_FEEDS\[name\]\?\.url\)/,
    'every selected source must be fetched');
  const feeds = grabConst('NEWS_FEEDS');
  assert.match(feeds, /ekot: \{ url: 'https:\/\/api\.sr\.se\/api\/rss\/program\/83\?format=145'/,
    'Ekot stays the default feed');
  assert.match(feeds, /sport: \{ url: 'https:\/\/api\.sr\.se\/api\/rss\/program\/179\?format=145'/,
    'sport is the Radiosporten feed (verified live 2026-11-11, same Atom shape)');
  assert.match(feeds, /kultur: \{ url: 'https:\/\/api\.sr\.se\/api\/rss\/program\/478\?format=145'/,
    'Kulturnytt (478) measured 2026-12-06: 20 entries, 20 Lyssna clips');
  assert.match(feeds, /vetenskap: \{ url: 'https:\/\/api\.sr\.se\/api\/rss\/program\/406\?format=145'/,
    'Vetenskapsradion (406) measured 2026-12-06: 20 entries, 20 Lyssna clips');
});

test('WS84/WS116: the home section title follows the selection', () => {
  const w = makeWorld();
  assert.equal(w.newsSelectionLabel(['ekot']), 'Nyheter');
  assert.equal(w.newsSelectionLabel(['sport']), 'Sport');
  assert.equal(w.newsSelectionLabel(['kultur']), 'Kulturnytt');
  assert.equal(w.newsSelectionLabel(['ekot', 'kultur']), 'Flashar');
});

test('the settings heading spells Nyhetskälla and offers the Flashar dropdown', () => {
  const src = APP;
  // SUPERSEDED 2026-12-10 (WS154): the owner renames these settings out of
  // "news" — "the flashes part should not be titled news any more" — so the
  // heading is now Flashkällor. The property that survives is the SPELLING
  // guard: the old misspelling must never come back.
  // ---- RESTATED 2026-12-14 (WS184, owner): the sources SHORTCUT buttons and
  // their headings are gone; the list itself carries the choices, and the
  // dropdown says what it is for.
  assert.match(src, /'aria-label': 'Välj nyhetskällor'/,
    'the sources control is now one clearly-labelled dropdown');
  assert.doesNotMatch(src, /text: 'Nyhetskälla'/,
    'the news-titled heading the owner removed must not return');
  assert.ok(!src.includes('Nyhedskälla'), 'the old misspelling must be gone');
  // WS116: the "Flashar" single button became a multi-select dropdown; the
  // two single choices (Ekot, Sport) stay as buttons.
  assert.ok(src.includes("'aria-label': 'Välj nyhetskällor'"), 'the dropdown must exist');
  assert.ok(src.includes('news-feed-panel'), 'the dropdown panel must exist');
  assert.ok(src.includes("text: 'Alla källor'"), 'the all-sources option must exist');
  const feeds = grabConst('NEWS_FEEDS');
  for (const name of ['Ekot', 'Radiosporten', 'Kulturnytt', 'Vetenskapsradion']) {
    assert.ok(feeds.includes(`name: '${name}'`), `the dropdown must offer ${name}`);
  }
});

test('Alla flashar fetches both feeds and merges them newest-first', async () => {
  const fn = grab('fetchNewsFlashes');
  const asyncFn = fn.replace(/^  /gm, '');
  const factory = new Function('deps', `
    const { localStorage, fetch, NEWS_FEEDS, NEWS_FEED_KEY, FETCH_TIMEOUT_MS,
      unescapeXml, stripTags, textToParagraphs, newsClipDbId, newsImageUuid } = deps;
    ${grabArray('NEWS_SOURCE_ORDER')}
    ${grabArray('NEWS_SINGLE')}
    ${grab('normalizeNewsSelection').replace(/^  /gm, '')}
    ${grab('loadNewsSelection').replace(/^  /gm, '')}
    ${asyncFn}
    return { fetchNewsFlashes };
  `);
  const entry = (title, published, id) => `<entry><title type="text">${title}</title>` +
    `<published>${published}</published>` +
    `<link href="https://www.sverigesradio.se/artikel/${id}" />` +
    '<content type="html">&lt;p&gt;En lagom lång ingress för testet.&lt;/p&gt;</content>' +
    '<author><name>Test</name></author></entry>';
  const ekotXml = `<feed>${entry('Ekot ny', '2026-11-18T20:00:00+01:00', 111)}` +
    `${entry('Ekot gammal', '2026-11-18T10:00:00+01:00', 112)}</feed>`;
  const sportXml = `<feed>${entry('Sport mitt', '2026-11-18T15:00:00+01:00', 113)}` +
    `${entry('Sport nyast', '2026-11-18T22:00:00+01:00', 114)}</feed>`;
  const calls = [];
  const world = factory({
    localStorage: { getItem: () => 'alla' },
    NEWS_FEEDS: {
      ekot: { url: 'https://example.test/ekot' },
      sport: { url: 'https://example.test/sport' },
      alla: { url: null, sources: ['ekot', 'sport'] },
    },
    NEWS_FEED_KEY: 'minradio.newsfeed.v1',
    FETCH_TIMEOUT_MS: 10000,
    fetch: async (url) => {
      calls.push(url);
      return { ok: true, text: async () => url.includes('ekot') ? ekotXml : sportXml };
    },
    unescapeXml: (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'),
    stripTags: (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    textToParagraphs: () => ['En lagom lång ingress för testet.'],
    newsClipDbId: () => null,
    newsImageUuid: () => null,
  });
  const items = await world.fetchNewsFlashes(4);
  assert.deepEqual(calls, ['https://example.test/ekot', 'https://example.test/sport'],
    'both sources must be fetched');
  assert.deepEqual(items.map((i) => i.title),
    ['Sport nyast', 'Ekot ny', 'Sport mitt', 'Ekot gammal'],
    'the merged list must be ordered by publish time across both sources');
});

test('Alla flashar still shows the other source when one feed fails', async () => {
  const fn = grab('fetchNewsFlashes');
  const asyncFn = fn.replace(/^  /gm, '');
  const factory = new Function('deps', `
    const { localStorage, fetch, NEWS_FEEDS, NEWS_FEED_KEY, FETCH_TIMEOUT_MS,
      unescapeXml, stripTags, textToParagraphs, newsClipDbId, newsImageUuid } = deps;
    ${grabArray('NEWS_SOURCE_ORDER')}
    ${grabArray('NEWS_SINGLE')}
    ${grab('normalizeNewsSelection').replace(/^  /gm, '')}
    ${grab('loadNewsSelection').replace(/^  /gm, '')}
    ${asyncFn}
    return { fetchNewsFlashes };
  `);
  const xml = '<feed><entry><title type="text">Sport bara</title>' +
    '<published>2026-11-18T21:00:00+01:00</published>' +
    '<link href="https://www.sverigesradio.se/artikel/115" /></entry></feed>';
  const world = factory({
    localStorage: { getItem: () => 'alla' },
    NEWS_FEEDS: {
      ekot: { url: 'https://example.test/ekot' },
      sport: { url: 'https://example.test/sport' },
      alla: { url: null, sources: ['ekot', 'sport'] },
    },
    NEWS_FEED_KEY: 'minradio.newsfeed.v1',
    FETCH_TIMEOUT_MS: 10000,
    fetch: async (url) => {
      if (url.includes('ekot')) throw new Error('Ekot nere');
      return { ok: true, text: async () => xml };
    },
    unescapeXml: (s) => String(s),
    stripTags: (s) => String(s),
    textToParagraphs: () => [],
    newsClipDbId: () => null,
    newsImageUuid: () => null,
  });
  const items = await world.fetchNewsFlashes(4);
  assert.deepEqual(items.map((i) => i.title), ['Sport bara'],
    'a single failed source must not blank the combined feed');
});

// ---- Feature 2: the favourite star ------------------------------------------

test('WS84: the star is filled when the podcast is an SR favourite and clicking removes it', () => {
  const w = makeWorld();
  w.saveFavorites({ channels: [], podcasts: [164] });
  const pod = { id: 164, name: 'Sommar i P1' };
  const btn = w.buildFavStarButton(pod, 'podcasts', 'sr');
  assert.ok(btn._classes.has('active'), 'a favourited podcast shows the filled star');
  assert.equal(btn._attrs['aria-pressed'], 'true');
  // Click → removed from the store, star unfills.
  btn._attrs.onclick();
  assert.deepEqual(w.loadFavorites().podcasts, [], 'clicking the filled star removes the favourite');
  assert.ok(!btn._classes.has('active'), 'the star unfills after removal');
  assert.equal(btn._attrs['aria-pressed'], 'false');
  assert.ok(w.toasts.some((t) => t.includes('Sommar i P1')), 'the removal is confirmed to the user');
  // ---- SUPERSEDED 2026-12-13 (WS175, owner) ---------------------------
  // WHAT IT USED TO SAY: "a second click is a no-op (nothing left to remove)".
  // OWNER: "check howcome the star marking is not working for Andliga sängor,
  // and why all programs are not possible to save". The outline star was inert
  // for every provider, so no programme could be saved from its own card.
  // Restated to the behaviour the owner asked for, and stronger: the star now
  // toggles, so the second click must ADD it back into the same store.
  btn._attrs.onclick();
  assert.deepEqual(w.loadFavorites().podcasts, [164],
    'clicking the unfilled star must SAVE the programme again');
  assert.ok(btn._classes.has('active'), 'and the star fills');
  assert.equal(btn._attrs['aria-pressed'], 'true');
  assert.ok(w.toasts.some((t) => t.startsWith('Sparat')), 'saving is confirmed');
  assert.ok(w.homeRenders.length > 0,
    'the home row must be re-rendered, or the saved programme is missing from '
    + 'the icons until the next launch');
});

test('WS84: the star works for an iTunes podcast against the external store', () => {
  const w = makeWorld();
  const pod = { id: 700, name: 'Ext Pod' };
  w.saveExternalPodcasts([{ id: 700, name: 'Ext Pod', provider: 'itunes' }]);
  const btn = w.buildFavStarButton(pod, 'podcasts', 'itunes');
  assert.ok(btn._classes.has('active'), 'an iTunes favourite shows the filled star');
  btn._attrs.onclick();
  assert.deepEqual(w.loadExternalPodcasts(), [], 'clicking removes the iTunes favourite');
  assert.ok(!btn._classes.has('active'));
  // WS175: and it adds it back, against the SAME store — the add path must not
  // exist for SR only.
  btn._attrs.onclick();
  assert.deepEqual(w.loadExternalPodcasts().map((p) => p.id), [700],
    'clicking the unfilled iTunes star must save the podcast again');
  assert.ok(btn._classes.has('active'));
});

test('WS84 (RESTATED WS175): an unfilled star SAVES the programme', async () => {
  // WHAT IT USED TO SAY: "... and clicking does nothing".
  // OWNER, 2026-12-13: the star on Andliga sånger did not mark anything, and
  // no programme could be saved from its card. The inert outline star was the
  // cause, so the guard is restated to the opposite — and to the stronger
  // property that the id lands in the RIGHT store, not merely that a click ran.
  const w = makeWorld();
  const btn = w.buildFavStarButton({ id: 999, name: 'Not a favourite' }, 'podcasts', 'sr');
  assert.ok(!btn._classes.has('active'), 'unfilled when not favourited');
  assert.equal(btn._attrs['aria-pressed'], 'false');
  btn._attrs.onclick();
  assert.deepEqual(w.loadFavorites().podcasts, [999],
    'clicking an unfilled star must save the programme');
  assert.ok(btn._classes.has('active'), 'and fill in place, without rebuilding the card');
  assert.ok(w.toasts.some((t) => t.startsWith('Sparat: Not a favourite')));
  // WS176 (owner, 2026-12-13): the ICON has to appear too, and the home row only
  // draws programmes that are in `state.podcasts`. A programme SR publishes
  // without a podcast feed is not there, so the save must put it there.
  // `ensureProgrammeInCatalogue` is async; drain the microtask queue.
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(w.state.podcasts.map((p) => p.id), [999],
    'the saved programme must reach the catalogue the home row draws from, or '
    + 'the icon only appears after a relaunch');
});

test('WS84: star removal writes to the provider store and cleans the order key', () => {
  const w = makeWorld();
  // Seed: SR favourite 164 + iTunes favourite 700 + an order key holding both.
  w.saveFavorites({ channels: [], podcasts: [164] });
  w.saveExternalPodcasts([{ id: 700, name: 'Ext Pod', provider: 'itunes' }]);
  w.persistPodcastRowOrder([164, 700]);

  // SR removal through the REAL removeFavoriteRow path the star calls.
  const removedSr = w.removeFavoriteRow('podcasts', 164, 'Sommar i P1');
  assert.ok(removedSr, 'the SR favourite must be removable');
  assert.deepEqual(w.loadFavorites().podcasts, [], 'the SR store must no longer hold it');
  w.persistPodcastRowOrder(
    w.podcastRowOrder(w.loadFavorites().podcasts, w.loadExternalPodcasts()).filter((x) => x !== 164));
  assert.ok(!w.raw('minradio.podcasts.order.v1').includes('164'),
    'the order key must forget the removed id');

  // iTunes removal through the same path.
  const removedExt = w.removeFavoriteRow('podcasts', 700, 'Ext Pod');
  assert.ok(removedExt, 'the iTunes favourite must be removable');
  assert.deepEqual(w.loadExternalPodcasts(), [], 'the iTunes store must no longer hold it');
  w.persistPodcastRowOrder(
    w.podcastRowOrder(w.loadFavorites().podcasts, w.loadExternalPodcasts()).filter((x) => x !== 700));
  assert.ok(!w.raw('minradio.podcasts.order.v1').includes('700'),
    'the order key must forget the removed iTunes id');
});

test('WS84: the star reads the provider-explicit store, not the other one', () => {
  // An iTunes podcast is NOT in the SR numeric array; the star must check the
  // external store for it, and vice versa. The builder's isFav() is the
  // behaviour under test — asserted on the extracted source, because the
  // builder needs the full DOM to run.
  const fn = grab('buildFavStarButton');
  assert.match(fn, /provider === 'itunes'\) return loadExternalPodcasts\(\)\.some/,
    'an iTunes star must read the external store');
  assert.match(fn, /provider === 'bauer'\) return loadBauerFavorites\(\)\.some/,
    'a Bauer channel star must read the Bauer store');
  assert.match(fn, /provider === 'intl'\) return loadIntlFavorites\(\)\.some/,
    'an international channel star must read the intl store');
  assert.match(fn, /return loadFavorites\(\)\[kind\]\.includes/,
    'an SR star must read the SR favourites array');
  assert.match(fn, /removeFavoriteRow\(kind, item\.id, item\.name\)/,
    'the star must remove through the ONE shared removal path, not its own');
});

// ---- Feature 1: the episode info card ----------------------------------------

test('WS84: long-press on episode rows opens the info card, in BOTH card variants', () => {
  // SUPERSEDED by WS133, not weakened. The requirement is unchanged — the row
  // long-press opens the episode info card — but the callback is now hoisted
  // into `openInfo` so the discreet info button can share it (one resolver for
  // both entry points). Asserted at least as strongly: the long-press must be
  // wired to that SAME openInfo that calls openEpisodeInfoCard.
  const sr = grab('openPodcastCard');
  const ext = grab('openExternalPodcastCard');
  for (const [name, fn] of [['SR', sr], ['iTunes', ext]]) {
    assert.match(fn, /const openInfo = \(\) => openEpisodeInfoCard\(/,
      `${name} episode rows must define the info callback`);
    assert.match(fn, /addLongPress\(row, openInfo\)/,
      `${name} episode rows must open the info card on long-press`);
  }
  // Tap must still play: the onclick stays on the row.
  assert.match(sr, /row\.onclick = \(\) => \{/, 'SR tap must still play');
  assert.match(ext, /row\.onclick = \(\) => \{/, 'iTunes tap must still play');
});

test('WS84: the info card shows description, date, duration and a play path through playTrack', () => {
  const fn = grab('openEpisodeInfoCard');
  assert.match(fn, /openContextCard\(\{/, 'the info card must use the standard card chrome');
  assert.match(fn, /ep\.description/, 'the description must be shown');
  assert.match(fn, /formatTime\(ep\.publishDateUtc\)/, 'the publish date must be shown');
  assert.match(fn, /fmtDur\(ep\.duration\)/, 'the duration must be shown');
  assert.match(fn, /playTrack\(playArgs\(\)\)/,
    'the Spela button must go through playTrack — the same path as the row tap, so the WS83 resume gate applies');
  assert.match(fn, /Inget ljud för detta avsnitt\./,
    'an episode without audio must say so instead of offering a dead button');
});

// ---------------------------------------------------------------------------
// WS85 — owner, 2026-11-14: four follow-ups.
// ---------------------------------------------------------------------------

test('WS85: the star sits LEFT of the close button in the card header', () => {
  // The behaviour: insertion BEFORE .sheet-close, not appended after it.
  const fn = grab('addStarToHeader');
  assert.match(fn, /insertBefore\(star, closeBtn\)/,
    'the star must be inserted before the close button');
  // The extra spacing that makes a mis-tap harder.
  //
  // SUPERSEDED 2026-12-09 (WS144), and stronger: WS85 asked for a positive 6px
  // from the close because a 6px BOX margin happened to look roomy. When the
  // owner reported the header gaps uneven, the air was measured from rendered
  // pixels: the star's glyph is 17px in a 44px box while the close is a 32px
  // disc, so a box margin of 6 put the glyph only 20px from the DISC — visibly
  // tighter than every other pair. The star now carries 5.3px right and is
  // pulled 13.5px left, which puts 26.8px of air on BOTH sides — the value
  // WS135 measured against the close's circle. The mis-tap protection is
  // therefore larger, not smaller.
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  const rule = css.slice(css.indexOf('.pod-star-btn {'), css.indexOf('}', css.indexOf('.pod-star-btn {')));
  assert.match(rule, /margin-right:\s*5\.3px/, 'the star must carry extra spacing from the close button');
  assert.match(rule, /margin-left:\s*-13\.5px/, 'and the same air from the icon on its left');
});

test('WS85: the tablå card carries the star for channels, Bauer and international', () => {
  const fn = grab('openChannelCard');
  assert.match(fn, /addStarToHeader\(header, buildFavStarButton\(channel, 'channels'/,
    'the channel card must show the star');
  assert.match(fn, /channel\.provider === 'bauer' \? 'bauer'/,
    'a Bauer channel card must read the Bauer store');
  assert.match(fn, /channel\.provider === 'intl' \? 'intl'/,
    'an international channel card must read the intl store');
  // The home row must pass the provider through, or every card would read SR.
  const home = grab('renderHome');
  assert.match(home, /openChannelCard\(\{ \.\.\.item, provider: item\.provider \|\| 'sr' \}\)/,
    'the home row must pass the provider into the channel card');
});

test('WS85: the description renders as separate paragraphs from both newline and HTML sources', () => {
  const w = makeWorld();
  // Drive the REAL function: SR-style newlines.
  // The function is self-contained (it does its own tag strip and entity
  // decode, preserving newlines) — no stubs needed, so a change to the real
  // helpers in app.js cannot silently desync the test.
  const factory = new Function('deps', `
    ${grab('descriptionParagraphs').replace(/^  /gm, '')}
    return { descriptionParagraphs };
  `);
  const { descriptionParagraphs } = factory({});
  // SR plain text with newlines → one paragraph per line.
  const sr = descriptionParagraphs('Programledare: Jesper Hofmann\nPanel: Björn Johnson & Sabri Suvakci\nAnsvarig utgivare: Dawid Fjäll');
  assert.deepEqual(sr, ['Programledare: Jesper Hofmann', 'Panel: Björn Johnson & Sabri Suvakci', 'Ansvarig utgivare: Dawid Fjäll'],
    'newline-separated text becomes separate paragraphs');
  // iTunes HTML with <p> and <br> → same treatment, tags stripped.
  const html = descriptionParagraphs('<p>First para</p><p>Second para</p>Line one<br>Line two');
  assert.deepEqual(html, ['First para', 'Second para', 'Line one', 'Line two'],
    'HTML block tags and <br> become paragraph breaks');
  // Empty/absent → no paragraphs, so the card shows no empty block.
  assert.deepEqual(descriptionParagraphs(null), []);
  assert.deepEqual(descriptionParagraphs(''), []);
  // The card must render the paragraphs as <p> children of the desc block.
  const card = grab('openEpisodeInfoCard');
  assert.match(card, /descriptionParagraphs\(ep\.description\)/,
    'the card must format the description through the paragraph splitter');
  assert.match(card, /paras\.map\(\(p\) => el\('p'/,
    'each paragraph must be its own <p>');
});

test('WS85: the selection UI sits above the Valda favoriter section in the settings sheet', () => {
  const src = APP;
  // The append order IS the visual order: selection UI first, then selected.
  const selIdx = src.indexOf("sheet.appendChild(el('h3', { class: 'section-title', text: 'Välj favoriter' }));");
  const listIdx = src.indexOf('sheet.appendChild(searchInput);');
  const selectedIdx = src.indexOf('sheet.appendChild(selectedSection);');
  assert.notEqual(selIdx, -1, 'the selection heading must exist');
  assert.notEqual(listIdx, -1, 'the search box must exist');
  assert.notEqual(selectedIdx, -1, 'the selected section must exist');
  assert.ok(selIdx < listIdx && listIdx < selectedIdx,
    'the order must be: heading → search → selected list (search ABOVE the selected list)');
});

test('WS85: the tablå rows open the episode info card on long-press, tap still plays', () => {
  const fn = grab('openChannelCard');
  // Long-press opens the info card, fetching the FULL episode so the
  // description is the real one, not the schedule row's short summary.
  assert.match(fn, /addLongPress\(row, async \(\) => \{/,
    'tablå rows must open the info card on long-press');
  assert.match(fn, /episodes\/get\?id=\$\{ev\.episodeId\}/,
    'the info card must fetch the full episode, not trust the schedule summary');
  assert.match(fn, /openEpisodeInfoCard\(ep, \{ name: ev\.programName \|\| channel\.name \}, playArgs\)/,
    'the card must open with the programme name as its subtitle');
  // Tap still plays through the same path as before.
  assert.match(fn, /row\.onclick = async \(\) => \{/, 'tablå tap must still play');
  // A row without an episode id still opens the card with schedule data.
  assert.match(fn, /if \(ev\.episodeId\) \{/,
    'a non-playable slot must still open the card with what the schedule carries');
});

test('WS133: the episode rows show the publish DATE only, never a clock time', () => {
  // OWNER, 2026-12-08: "to save space remove the podcast publishing time and
  // just keep the date."
  //
  // SUPERSEDED 2026-12-09 (WS147), at least as strongly: the formatter now lives
  // in `src/i18n.mjs` so a row date can follow the app's language. Driving the
  // old extracted body would have been testing code that no longer decides the
  // output. This drives the real `dayLabel` and then pins that `formatDay`
  // delegates to it, so the row still cannot print a clock.
  const today = new Date();
  today.setHours(9, 30, 0, 0);
  assert.equal(dayLabel(today.getTime(), 'sv', Date.now()), 'idag',
    'today stays the word a listener scans for');
  const old = new Date(2026, 0, 5, 13, 45).getTime();
  const label = dayLabel(old, 'sv', Date.now());
  assert.doesNotMatch(label, /:/, 'the row date must carry no clock time');
  assert.match(label, /5/, 'the day of month must still be shown');
  assert.equal(dayLabel(NaN, 'sv'), '', 'a missing date renders nothing');
  assert.match(grab('formatDay'), /return dayLabel\(ms, lang\(\)\)/,
    'the app function must delegate to the language-aware formatter');

  // REACHABILITY: the rows must actually use it, in both card variants and in
  // the saved view.
  for (const name of ['openPodcastCard', 'openExternalPodcastCard', 'savedRow']) {
    const fn = grab(name);
    assert.match(fn, /text: (formatDay|when)/, `${name} must render a date label`);
    assert.doesNotMatch(fn, /text: formatTime\(/, `${name} must not print a clock time`);
    assert.match(fn, /formatDay\(/, `${name} must use the date-only formatter`);
  }
});

test('WS133: every episode row carries the discreet info button', () => {
  // OWNER, 2026-12-07: "as a complement to longpress introduce the discreet
  // info icon used on the flashes to the right of the save cards." The row's
  // long-press and the icon share ONE openInfo callback, so they cannot show
  // different episodes; the icon sits after the bookmark.
  const sr = grab('openPodcastCard');
  const ext = grab('openExternalPodcastCard');
  for (const [name, fn] of [['SR', sr], ['external', ext]]) {
    assert.match(fn, /addLongPress\(row, openInfo\)/,
      `${name} rows must keep the long-press on the same openInfo`);
    assert.match(fn, /row\.appendChild\(buildEpisodeInfoButton\(openInfo\)\)/,
      `${name} rows must carry the info button after the bookmark`);
    const bookmarkAt = fn.indexOf('buildEpisodeBookmarkButton(');
    const infoAt = fn.indexOf('buildEpisodeInfoButton(openInfo)');
    assert.ok(bookmarkAt !== -1 && infoAt > bookmarkAt,
      `${name}: the info icon must come after the save bookmark`);
  }
});

test('WS133: the discreet info button EXISTS and opens the card without playing', () => {
  // DRIVEN, because the shape test above passed while the builder did not
  // exist at all: `buildEpisodeInfoButton(openInfo)` was called from both rows
  // but never defined, so every podcast card threw and rendered "Avsnitten
  // kunde inte hämtas." (§7a — a correct-looking call that never runs.)
  const makeNode = () => {
    const listeners = {};
    const classes = new Set();
    const node = {
      className: '', innerHTML: '', disabled: false,
      classList: {
        add: (...cs) => cs.forEach((c) => classes.add(c)),
        remove: (c) => classes.delete(c),
        toggle: (c, on) => { on ? classes.add(c) : classes.delete(c); },
      },
      _classes: classes,
      _listeners: listeners,
      setAttribute(k, v) { node[k] = String(v); },
      getAttribute(k) { return node[k]; },
      addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
    };
    return node;
  };
  const factory = new Function('deps', `
    const { makeNode } = deps;
    const el = (tag, attrs = {}) => {
      const n = makeNode();
      n.tag = tag;
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') { n.className = v; v.split(' ').filter(Boolean).forEach((c) => n.classList.add(c)); }
        else if (k === 'html') n.innerHTML = v;
        else n.setAttribute(k, v);
      }
      return n;
    };
    const INFO_ICON_SVG = ${JSON.stringify(APP.match(/const INFO_ICON_SVG = '([^']*)'/)[1])};
    ${grab('buildEpisodeInfoButton')}
    return { buildEpisodeInfoButton, INFO_ICON_SVG };
  `);
  const world = factory({ makeNode });

  let opened = 0;
  const btn = world.buildEpisodeInfoButton(() => { opened++; });
  assert.equal(btn.tag, 'button', 'it must be a real button');
  assert.match(btn.className, /epi-info-btn/, 'it must carry its own class for the CSS');
  assert.equal(btn.innerHTML, world.INFO_ICON_SVG, 'it must show the SAME ⓘ the flash cards use');
  assert.equal(btn.getAttribute('aria-label'), 'Om avsnittet');

  // One tap opens exactly once, and must NOT reach the row (the row is a
  // <button>, so an unstopped tap would also play the episode).
  let stopped = false;
  const ev = { stopPropagation() { stopped = true; }, preventDefault() {} };
  for (const fn of btn._listeners.click || []) fn(ev);
  assert.equal(opened, 1, 'the tap must open the info card once');
  assert.equal(stopped, true, 'the tap must not bubble to the row and play');
});

test('WS133: the episode card carries the save bookmark between share and close', () => {
  // OWNER: "also add the save card on the episode card right of the sharing
  // button and left of the close one." The save is inserted before the close
  // AFTER the share was, so the order is [share][save][close].
  const fn = grab('openEpisodeInfoCard');
  assert.match(fn, /buildEpisodeBookmarkButton\(provider, episodeId, \{/,
    'the episode card must carry the save bookmark');
  assert.match(fn, /row\.insertBefore\(saveBtn, closeBtn\)/,
    'the save must be inserted before the close, i.e. right of the share');
  const shareAt = fn.indexOf('buildShareButton(share)');
  const saveAt = fn.indexOf('buildEpisodeBookmarkButton(provider, episodeId, {');
  assert.ok(shareAt !== -1 && saveAt > shareAt,
    'the save must come after the share');
});

test('WS86: the player opens the episode info card for what the playhead is sitting on', () => {
  // WS87 restated: the playhead resolution moved into resolveNowPlayingInfo()
  // (shared with the panel preview), so the assertions moved with it. The
  // requirement is unchanged — the card must describe the PLAYHEAD's
  // programme, not the on-air one (the R5 rule, on a third surface).
  const fn = grab('resolveNowPlayingInfo');
  assert.match(fn, /pickByPosition\(schedule\.map/,
    'the live programme must resolve from the playhead schedule');
  assert.match(fn, /playheadWallMs\(\)/,
    'the resolution must use the playhead wall clock, not Date.now()');
  assert.match(fn, /description: ev\.description \|\| null/,
    'the schedule entry\'s description must be shown');
  assert.match(fn, /description: cur\.description \|\| null/,
    'an episode must show the track description');
  const card = grab('openNowPlayingInfoCard');
  assert.match(card, /openEpisodeInfoCard\(/, 'the player path must open the shared card');
  assert.match(card, /showNoAudioNote: false/,
    'the player path must suppress the no-audio note — the programme IS playing');
});

test('WS87: the expanded panel shows the description preview and it survives repaints', () => {
  // WS87 SUPERSEDES WS86's row (owner, 2026-11-15): "i don't like the 'Vad
  // handlar det här om' and the info icon. instead show some lines of the
  // episode information directly under the episode name in the player ...
  // when clicking on the episode text shown open the big card". The
  // requirement is the same access to the card, delivered as a description
  // preview instead of a labelled row — restated, not weakened.
  //
  // buildExpandPanel is a `const ... = () => {` arrow, not a `function`
  // declaration, so grab() (which keys on `function NAME(`) cannot see it —
  // the exact silent-extraction trap AGENTS.md §7 warns about. Extract by
  // brace matching from the const declaration instead.
  const start = APP.indexOf('const buildExpandPanel = () => {');
  assert.notEqual(start, -1, 'const buildExpandPanel must exist in app.js');
  let d = 0, end = start;
  for (let i = start; i < APP.length; i++) {
    if (APP[i] === '{') d++;
    else if (APP[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  const fn = APP.slice(start, end + 1);
  assert.match(fn, /expand-desc-btn/, 'the panel must carry the description preview');
  assert.match(fn, /openNowPlayingInfoCard\(\)/,
    'the preview must open the now-playing info card');
  // WS87b (owner, 2026-11-15): the preview must align with the TITLE, not
  // the image — mounted INSIDE the .expand-text column, by structure, not by
  // a margin kept in sync with the image width.
  assert.match(fn, /\.expand-row:last-child \.expand-text/,
    'the preview must mount into the text column, aligned with the title');
  // The repaint must re-render the preview, or the first metadata update
  // would erase the only way to open the card.
  assert.match(fn, /baseRepaint\(\);[\s\S]*?infoPreview = mountInfoPreview\(\)/,
    'the repaint must re-mount the description preview');
  // The old labelled row must be gone, not hidden behind the new one.
  assert.ok(!/expand-info-row/.test(fn),
    'the WS86 "Vad handlar det här?" row must be gone (owner, 2026-11-15)');
});

test('WS87: the panel preview and the info card read the SAME resolver', () => {
  // One fact, one source: the preview lines and the card must both come from
  // resolveNowPlayingInfo(), or the two surfaces could describe different
  // programmes (the R6 rule on a third surface).
  const fn = grab('resolveNowPlayingInfo');
  assert.match(fn, /pickByPosition\(schedule\.map/,
    'the live programme must resolve from the playhead schedule');
  assert.match(fn, /playheadWallMs\(\)/,
    'the resolution must use the playhead wall clock, not Date.now()');
  const card = grab('openNowPlayingInfoCard');
  assert.match(card, /resolveNowPlayingInfo\(\)/,
    'the card must read the same resolver the preview reads');
  const panel = APP.slice(APP.indexOf('const buildExpandPanel = () => {'),
    APP.indexOf('expandPanelToggle = function'));
  assert.match(panel, /mountInfoPreview = \(\) => \{[\s\S]*?resolveNowPlayingInfo\(\)/,
    'the preview must read the same resolver the card reads');
});

test('WS88: the played episode carries its OWN description, not the series blurb', () => {
  // OWNER, 2026-11-15: P3 Soul's player showed the podcast-level blurb
  // ("Mats Nileskär ger dig möten och soulvärlden") instead of the episode's
  // own description that SR's app shows. Root cause: fetchLatestEpisode
  // dropped ep.description and playPodcast fell back to pod.description.
  const fetch = grab('fetchLatestEpisode');
  assert.match(fetch, /description: safeStr\(ep\.description, 600\) \|\| null/,
    'fetchLatestEpisode must extract the EPISODE description');
  const play = grab('playPodcast');
  assert.match(play, /description: ep\.description \|\| pod\.description \|\| null/,
    'playPodcast must prefer the episode description over the series blurb');
  // Every play path must carry the description, or the player preview goes
  // blank for episodes started from a card row.
  const srCard = grab('openPodcastCard');
  assert.match(srCard, /description: ep\.description \|\| null/,
    'the SR podcast card rows must carry the episode description');
  const extCard = grab('openExternalPodcastCard');
  assert.match(extCard, /description: ep\.description \|\| null/,
    'the iTunes card rows must carry the episode description');
  const chan = grab('openChannelCard');
  assert.match(chan, /description: ep\.description \|\| ev\.description \|\| null/,
    'the tablå play paths must carry the episode description');
});

test('WS88: a live SONG is never shown with the programme description unlabelled', () => {
  // OWNER, 2026-11-15, P3 live: the song "Det Lyser I Fönstret Hos Mor" sat
  // above the programme blurb "Musik, tävlingar och samtal…" — reading as if
  // it described the song. SR publishes no song descriptions (verified:
  // rightnow dead, HLS carries no metadata), so the programme text must be
  // LABELLED with the programme name when a song is playing.
  const fn = grab('resolveNowPlayingInfo');
  assert.match(fn, /descriptionIsProgramme: songPlaying/,
    'the resolver must carry whether the description is programme-level');
  assert.match(fn, /const songPlaying = Boolean\(head && head\.song && head\.song\.title\)/,
    'the flag must be decided by whether a SONG is playing');
  // The preview and the card must both apply the label.
  const panel = APP.slice(APP.indexOf('const buildExpandPanel = () => {'),
    APP.indexOf('expandPanelToggle = function'));
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-30 --------------------------
  // WHAT IT USED TO SAY: the preview builds one template string,
  // `${info.programName}: ${info.description}`, whenever the description is
  // programme-level.
  // WHY IT CHANGED: the owner asked for the show name to be bold in the
  // extended player ("in the extended player add bold to the show ... keep
  // the font size"), so the label is now its own <strong> node and the colon
  // + description follow as a text node. The requirement -- the preview is
  // LABELLED with the programme name when the text is programme-level -- is
  // unchanged, and is asserted at least as strongly: the same flag gates it,
  // the label is the programme name, and the colon + description still follow
  // it in that order.
  assert.match(panel, /const labelled = info\.descriptionIsProgramme && info\.programName;/,
    'the preview must label programme-level text with the programme name');
  assert.match(panel, /labelled \? el\('strong', \{ class: 'expand-desc-show', text: info\.programName \}\) : null/,
    'the show name must be its own bold node in the preview');
  assert.match(panel, /labelled \? `: \$\{info\.description\}` : info\.description/,
    'the colon and description must follow the show name');
  const card = grab('openNowPlayingInfoCard');
  assert.match(card, /descriptionIsProgramme && info\.programName/,
    'the card must apply the same labelling as the preview');
  // An episode's description IS about the episode — never labelled.
  assert.match(fn, /descriptionIsProgramme: false/,
    'an episode description must never be labelled as programme-level');
});

test('WS89: the player info card is capped at the expanded player top edge', () => {
  // OWNER, 2026-11-15: "i would like it to stop at the same height as the
  // extended player top if not in need for being higher in case of text not
  // becoming visible then."
  const card = grab('openNowPlayingInfoCard');
  // The cap is MEASURED from the live player, not a constant — the player's
  // height varies and a hard-coded number is the fudge this repo forbids.
  assert.match(card, /\$player\.classList\.contains\('visible'\)/,
    'the cap must be measured from the live player');
  assert.match(card, /getBoundingClientRect\(\)\.top/,
    'the cap must be the player top edge');
  assert.match(card, /openEpisodeInfoCard\([\s\S]*playerTop\)/,
    'the measured cap must reach the card');
  // grab() cannot extract openContextCard: its signature has a DESTRUCTURING
  // brace pair, and the matcher closes at the destructuring's '}' — the exact
  // silent-extraction trap AGENTS.md §7 warns about. Extract by brace-matching
  // from the BODY opening brace instead.
  const sigStart = APP.indexOf('function openContextCard(');
  assert.notEqual(sigStart, -1, 'openContextCard must exist');
  const bodyOpen = APP.indexOf('{', APP.indexOf(')', sigStart));
  let d = 0, bodyEnd = bodyOpen;
  for (let i = bodyOpen; i < APP.length; i++) {
    if (APP[i] === '{') d++;
    else if (APP[i] === '}') { d--; if (d === 0) { bodyEnd = i; break; } }
  }
  const ctx = APP.slice(sigStart, bodyEnd + 1);
  assert.match(ctx, /maxHeightPx/, 'openContextCard must accept the cap');
  assert.match(ctx, /--card-max-h/, 'the cap must be published as a CSS variable');
  assert.match(ctx, /card-capped/, 'the capped sheet must carry the capped class');
  // The cap is a MAXIMUM: the sheet stays content-sized below it.
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  const rule = css.slice(css.indexOf('.sheet.context-card.card-capped'),
    css.indexOf('}', css.indexOf('.sheet.context-card.card-capped')));
  assert.match(rule, /max-height:\s*var\(--card-max-h/, 'the cap must be a max-height');
  assert.match(rule, /min-height:\s*var\(--card-min-h/,
    'the WS62 short-list floor must be relaxed for the capped card');
});

test('WS90: the player info card REACHES the player top edge (a floor, not just a cap)', () => {
  // OWNER, 2026-11-15, with a screenshot: "i meant for the card if little
  // information to go up to the same level as the extended player. as you see
  // attached it doesn't and there is a small vertical visibility of the
  // extended player visually. that is ux visually only."
  //
  // WS89's cap was a MAXIMUM, and a maximum only ever pulls the top edge
  // DOWN. The overlay is bottom-anchored, so a short card grew up from the
  // bottom and stopped wherever its content ended — leaving the strip of
  // expanded player visible above it that the screenshot shows. The fix is a
  // FLOOR: the sheet's height becomes exactly the distance from the player's
  // top edge to the viewport bottom, so the top edge sits ON the player's top
  // edge whether the text is two lines or twenty.
  const sigStart = APP.indexOf('function openContextCard(');
  assert.notEqual(sigStart, -1, 'openContextCard must exist');
  const bodyOpen = APP.indexOf('{', APP.indexOf(')', sigStart));
  let d = 0, bodyEnd = bodyOpen;
  for (let i = bodyOpen; i < APP.length; i++) {
    if (APP[i] === '{') d++;
    else if (APP[i] === '}') { d--; if (d === 0) { bodyEnd = i; break; } }
  }
  const ctx = APP.slice(sigStart, bodyEnd + 1);
  // The floor must be measured from the SAME live player measurement, not a
  // constant — one source of truth, no number to drift.
  assert.match(ctx, /window\.innerHeight - maxHeightPx/,
    'the floor must be derived from the measured player top, not a constant');
  // The sheet's own padding must be accounted for (border-box), or the card
  // lands short by exactly the padding.
  assert.match(ctx, /sheetPadTop/, 'the sheet top padding must be accounted for');
  assert.match(ctx, /sheetPadBottom/, 'the sheet bottom padding must be accounted for');
  assert.match(ctx, /card-floored/, 'the floored sheet must carry the floored class');
  // The CSS must apply the floor as a HEIGHT (not min-height alone — a
  // min-height on a bottom-anchored flex child still leaves the top edge
  // wherever the content ends... no: min-height DOES grow the box. But height
  // pins it exactly, which is what "go up to the same level" asks for).
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  const rule = css.slice(css.indexOf('.sheet.context-card.card-floored'),
    css.indexOf('}', css.indexOf('.sheet.context-card.card-floored')));
  // Anchored so `min-height` cannot satisfy it — a bare /height:/ matches
  // inside `min-height:` and the guard would be green while the floor was
  // gone (found by the mutation run: removing the height line left 23/23).
  assert.match(rule, /(^|[^-])height:\s*var\(--card-min-h/,
    'the floor must pin the sheet height exactly');
});
