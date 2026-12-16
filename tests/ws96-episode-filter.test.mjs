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
// WS96 — the episode filter box.
//
// OWNER (relaying the tester), 2026-11-30: "on the cards for podcast episodes
// my tester tells that he wants a free text filtering box on top that narrows
// down the episode list when many in the list. P3 dokumentär has 400 of them he
// tells and some old ones are hard to find when scrolling."
//
// These tests assert BEHAVIOUR (AGENTS.md §2): the real functions are extracted
// from app.js and executed against a driven world, and the assertions are on
// what the card actually puts on screen — which rows are visible after typing,
// and which URL the card actually requests. A source-text assertion could not
// tell a filter that narrows the list from one that renders a box and does
// nothing, which is the exact failure §7a warns about.
// ---------------------------------------------------------------------------

function grab(name, src = APP) {
  const start = src.indexOf(`function ${name}(`);
  const asyncStart = src.indexOf(`async function ${name}(`);
  const from = asyncStart !== -1 && (start === -1 || asyncStart < start) ? asyncStart : start;
  assert.notEqual(from, -1, `${name} must exist in app.js`);
  // Brace-match from the BODY's opening brace, not from the signature: a
  // default parameter like `limit = EXT_EPISODE_LIMIT` would otherwise close
  // the matcher at the parameter list (the gotcha recorded in AGENTS.md §12).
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

/**
 * A DOM stub rich enough for el(), the card body and the filter.
 *
 * `textContent = ''` CLEARS the children, because the real cards do exactly
 * that to drop the loading placeholder before rendering rows. A stub that only
 * stored the string would leave the placeholder in place and every row count
 * below would be off by one — a harness bug that reads as a product bug.
 */
function makeDocument() {
  const node = (tag) => {
    const n = {
      tag,
      children: [],
      attrs: {},
      listeners: {},
      className: '',
      innerHTML: '',
      hidden: false,
      value: '',
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute(k, v) { n.attrs[k] = String(v); },
      getAttribute(k) { return n.attrs[k]; },
      appendChild(c) { n.children.push(c); return c; },
      insertBefore(c, ref) {
        const i = n.children.indexOf(ref);
        if (i === -1) n.children.push(c); else n.children.splice(i, 0, c);
        return c;
      },
      addEventListener(type, fn) { (n.listeners[type] ||= []).push(fn); },
      removeEventListener() {},
      remove() {},
      /** Fire the listeners for `type`, as the browser would. */
      fire(type) { for (const fn of n.listeners[type] || []) fn({ target: n }); },
      querySelector() { return null; },
    };
    Object.defineProperty(n, 'textContent', {
      get() { return n._text || ''; },
      set(v) { n._text = v; if (v === '') n.children.length = 0; },
    });
    return n;
  };
  return {
    createElement: node,
    createTextNode: (t) => ({ text: t, children: [] }),
    body: node('body'),
  };
}

/** Every descendant of `root` whose className contains `cls`. */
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

const visibleRows = (list) => list.children.filter((r) => !r.hidden);

// ---------------------------------------------------------------------------
// 1. The filter itself — driven directly, so a failure names the filter.
// ---------------------------------------------------------------------------

function makeFilterWorld() {
  const factory = new Function('deps', `
    const { document } = deps;
    ${grab('el')}
    ${grab('foldForSearch')}
    ${grab('mountEpisodeFilter')}
    return { foldForSearch, mountEpisodeFilter };
  `);
  return factory({ document: makeDocument() });
}

/** Build a body + list + entries the way the cards do, then mount the filter. */
function mountOver(titles) {
  const doc = makeDocument();
  const world = makeFilterWorld();
  const body = doc.createElement('div');
  body.className = 'card-body';
  const list = doc.createElement('div');
  list.className = 'card-list';
  const entries = titles.map((t) => {
    const row = doc.createElement('button');
    row.className = 'card-row';
    list.appendChild(row);
    return { row, haystack: world.foldForSearch(t) };
  });
  body.appendChild(list);
  const input = world.mountEpisodeFilter(body, list, entries);
  return { body, list, input, entries, world };
}

const TITLES = [
  'P3 Dokumentär: Estoniakatastrofen',
  'P3 Dokumentär: Palmemordet',
  'P3 Dokumentär: Andrées polarexpedition',
  'Sommar i P1: Astrid Lindgren',
  'Ekot 17:45',
];

test('WS96: typing narrows the list to the matching rows', () => {
  const { list, input } = mountOver(TITLES);
  assert.equal(visibleRows(list).length, 5, 'all rows are visible before typing');

  input.value = 'palmemordet';
  input.fire('input');

  assert.equal(visibleRows(list).length, 1, 'only the matching episode stays visible');
  assert.equal(list.children[1].hidden, false, 'the Palmemordet row is the visible one');
  assert.equal(list.children[0].hidden, true, 'a non-matching row is hidden');
});

test('WS96: the filter folds Swedish letters, so "dokumentar" finds "Dokumentär"', () => {
  // The tester's own example. Without folding, `ä` is a different code point
  // from `a` and this search returns nothing — the box would look broken for
  // the exact podcast that prompted the request.
  const { list, input, world } = mountOver(TITLES);
  assert.equal(world.foldForSearch('Dokumentär'), 'dokumentar',
    'the fold must reduce ä to a');
  assert.equal(world.foldForSearch('Öresund'), 'oresund', 'and ö to o');
  assert.equal(world.foldForSearch('Åmål'), 'amal', 'and å to a');

  input.value = 'dokumentar';
  input.fire('input');
  assert.equal(visibleRows(list).length, 3, 'all three Dokumentär episodes match');
});

test('WS96: the search is case-insensitive in both directions', () => {
  const { list, input } = mountOver(TITLES);
  input.value = 'EKOT';
  input.fire('input');
  assert.equal(visibleRows(list).length, 1, 'an upper-case query matches a mixed-case title');
});

test('WS96: clearing the box restores the whole list', () => {
  const { list, input } = mountOver(TITLES);
  input.value = 'palmemordet';
  input.fire('input');
  assert.equal(visibleRows(list).length, 1);

  input.value = '';
  input.fire('input');
  assert.equal(visibleRows(list).length, 5, 'every row comes back');
  assert.equal(list.hidden, false, 'and the list itself is shown again');
});

test('WS96: a query that matches nothing says so, and does not claim the list is empty', () => {
  const { body, list, input } = mountOver(TITLES);
  input.value = 'zzzz';
  input.fire('input');

  assert.equal(visibleRows(list).length, 0, 'no row matches');
  assert.equal(list.hidden, true, 'the empty list is hidden rather than left as a gap');
  const msgs = findAll(body, 'state-msg');
  assert.equal(msgs.length, 1, 'exactly one message is shown');
  assert.equal(msgs[0].hidden, false, 'the no-match message is visible');
  // The wording matters: the list is NOT empty, the filter is too narrow.
  // "Inga avsnitt hittades." would be a claim the data does not support.
  assert.match(msgs[0].textContent, /matchar filtret/,
    'the message must describe the FILTER, not an empty podcast');
  assert.doesNotMatch(msgs[0].textContent, /Inga avsnitt hittades/,
    'the empty-podcast wording must not be reused for a filter miss');
});

test('WS96: the no-match message goes away as soon as something matches again', () => {
  const { body, list, input } = mountOver(TITLES);
  input.value = 'zzzz';
  input.fire('input');
  const msg = findAll(body, 'state-msg')[0];
  assert.equal(msg.hidden, false);

  input.value = 'ekot';
  input.fire('input');
  assert.equal(msg.hidden, true, 'the message must not linger over a matching list');
  assert.equal(list.hidden, false);
  assert.equal(visibleRows(list).length, 1);
});

test('WS96: the box is mounted ABOVE the list, inside the card body', () => {
  // Placement is a behaviour, not a detail: the sticky band carries
  // `touch-action: none` on every descendant (WS55/WS63), so an input placed
  // there would lose native text selection and scrolling on iOS.
  const { body, list, input } = mountOver(TITLES);
  const wrap = body.children.find((c) => c.className === 'episode-filter-wrap');
  assert.ok(wrap, 'the filter must be wrapped so it can be spaced');
  assert.equal(wrap.children[0], input, 'the input lives in the wrapper');
  assert.ok(body.children.indexOf(wrap) < body.children.indexOf(list),
    'the filter must come BEFORE the list in the body');
  assert.equal(input.attrs['aria-label'], 'Filtrera avsnitt', 'it must be labelled for a screen reader');
  assert.equal(input.attrs.type, 'search', 'a search field, so iOS offers a clear button');
});

// ---------------------------------------------------------------------------
// 2. The SR card — driven end to end, so the filter is proven REACHABLE.
//
// §7a: a correct filter that the card never mounts is the most expensive
// defect in this repo. These tests run the real openPodcastCard() and assert
// on the body it produces.
// ---------------------------------------------------------------------------

function makeSrCardWorld({ episodes, onFetch }) {
  const factory = new Function('deps', `
    const { document, apiFetch, openContextCard, addStarToHeader,
            buildFavStarButton, addLongPress, openEpisodeInfoCard, playTrack,
            buildSavedEpisodesButton, buildEpisodeBookmarkButton,
            buildEpisodeInfoButton, addHeaderControl, buildGarminEpisodeButton } = deps;
    ${grab('el')}
    ${grab('foldForSearch')}
    ${grab('mountEpisodeFilter')}
    ${grab('episodeAudioFields')}
    // WS185: the card's rows now come from ONE builder, shared with the link
    // that opens the app on an episode. Injecting it keeps this harness testing
    // the card's structure rather than a copy of the row.
    ${grab('srEpisodeCardArgs')}
    const safeStr = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const SR_API = 'https://api.sr.se/api/v2';
    const formatTime = () => '1 jan';
    const formatDay = () => '1 jan';
    const fmtDur = (s) => String(s) + ' min';
    const parseSrDate = () => Date.parse('2026-01-01T00:00:00Z');
    ${grab('openPodcastCard')}
    return { openPodcastCard };
  `);
  // The fake document is created ONCE and shared, so the stubs below can build
  // real fake elements from it.
  const doc = makeDocument();
  return factory({
    document: doc,
    apiFetch: onFetch,
    openContextCard: (cfg) => { makeSrCardWorld.last = cfg; },
    addStarToHeader: () => {},
    buildFavStarButton: () => null,
    // WS114: the card now also builds the saved-episodes bookmark and the
    // per-episode bookmark. Injected as stubs for the same reason the star
    // is: this harness tests the CARD's structure, not the controls. They
    // return a real fake ELEMENT rather than null, because the card appends
    // them to a row and this fake DOM does not skip null children.
    buildSavedEpisodesButton: () => doc.createElement('button'),
    buildEpisodeBookmarkButton: () => doc.createElement('button'),
    buildEpisodeInfoButton: () => doc.createElement('button'),
    addHeaderControl: () => {},
    buildGarminEpisodeButton: () => doc.createElement('button'),
    addLongPress: () => {},
    openEpisodeInfoCard: () => {},
    playTrack: () => {},
  });
}

/** Run the card's buildBody and wait for its async render to finish. */
async function renderSrCard(episodes, onFetch) {
  const world = makeSrCardWorld({ episodes, onFetch });
  world.openPodcastCard({ id: 2519, name: 'P3 Dokumentär', image: null });
  const cfg = makeSrCardWorld.last;
  assert.ok(cfg, 'openPodcastCard must open a context card');
  const doc = makeDocument();
  const body = doc.createElement('div');
  body.className = 'card-body';
  cfg.buildBody(body, () => {}, doc.createElement('div'));
  // The render is an async IIFE the card does not return; flush the microtask
  // queue until the rows appear.
  for (let i = 0; i < 20 && findAll(body, 'card-list').length === 0; i++) {
    await new Promise((r) => setTimeout(r, 0));
  }
  return { body, list: findAll(body, 'card-list')[0] };
}

const srEp = (n) => ({
  id: 1000 + n,
  title: `Avsnitt ${n}`,
  description: null,
  publishdateutc: '/Date(1767225600000)/',
  url: `https://www.sverigesradio.se/avsnitt/${1000 + n}`,
  listenpodfile: { url: `https://example.test/${n}.mp3`, duration: 1800 },
});

test('WS96: the SR card asks for the WHOLE list, not ten episodes', async () => {
  // The defect this prevents: a filter over ten rows cannot find an old
  // episode, which is the entire request. The card used to fetch
  // `size=10&page=1`, so the box would have been decorative.
  const urls = [];
  const { list } = await renderSrCard(
    Array.from({ length: 681 }, (_, i) => srEp(i)),
    async (url) => { urls.push(url); return { episodes: Array.from({ length: 681 }, (_, i) => srEp(i)) }; },
  );
  assert.equal(urls.length, 1, 'the full list must come in ONE request, not a page fan-out');
  assert.match(urls[0], /pagination=false/, 'the request must ask for the unpaginated list');
  assert.doesNotMatch(urls[0], /size=10/, 'the ten-row page size must be gone');
  assert.equal(list.children.length, 681, 'every episode the API returned must be rendered');
});

test('WS96: the SR card mounts a working filter over the rows it rendered', async () => {
  // REACHABILITY (§7a): the real card, driven, must produce a filter that
  // actually narrows the rows it produced. Asserting that mountEpisodeFilter
  // exists in the source would pass even if the card never called it.
  const eps = [
    { ...srEp(1), title: 'Palmemordet' },
    { ...srEp(2), title: 'Estoniakatastrofen' },
    { ...srEp(3), title: 'Andrées polarexpedition' },
  ];
  const { body, list } = await renderSrCard(eps, async () => ({ episodes: eps }));
  assert.equal(list.children.length, 3);

  const input = findAll(body, 'episode-filter')[0];
  assert.ok(input, 'the SR card must mount the filter box');

  input.value = 'palmemordet';
  input.fire('input');
  assert.equal(visibleRows(list).length, 1, 'the card\'s own filter must narrow its own rows');
});

test('WS96: the SR card still renders the empty state when the API returns nothing', async () => {
  // The filter must not swallow the genuine empty case: a podcast with no
  // episodes says so, and shows no filter box over an empty list.
  const { body } = await renderSrCard([], async () => ({ episodes: [] }));
  const msgs = findAll(body, 'state-msg');
  assert.equal(msgs.length, 1);
  assert.match(msgs[0].textContent, /Inga avsnitt hittades/);
  assert.equal(findAll(body, 'episode-filter').length, 0,
    'no filter box over a list that does not exist');
});

// ---------------------------------------------------------------------------
// 3. The iTunes card — same filter, and a list long enough to need it.
// ---------------------------------------------------------------------------

test('WS96: the iTunes card asks for the card limit, and the cache key carries it', async () => {
  // The defect this prevents: extEpisodes() cached by collectionId alone, so a
  // card asking for 200 rows would be served the 20 rows a tap-to-play had
  // already cached — and the filter would silently see a truncated list.
  const calls = [];
  const factory = new Function('deps', `
    const { fetch, ITUNES_API, EXT_EPISODE_LIMIT, EXT_EPISODE_LIMIT_CARD,
            EXT_EPISODE_TTL_MS, extEpisodeCache, sortExtEpisodes, mapExtEpisode } = deps;
    ${grab('extEpisodes')}
    return { extEpisodes };
  `);
  const rows = (n) => Array.from({ length: n }, (_, i) => ({
    wrapperType: 'podcastEpisode',
    trackId: 5000 + i,
    trackName: `Avsnitt ${i}`,
    episodeUrl: `https://example.test/${i}.mp3`,
    releaseDate: '2026-01-01T00:00:00Z',
    trackTimeMillis: 1800000,
  }));
  const world = factory({
    fetch: async (url) => {
      calls.push(url);
      const limit = Number(/limit=(\d+)/.exec(url)[1]);
      return { ok: true, json: async () => ({ results: rows(limit) }) };
    },
    ITUNES_API: 'https://itunes.test',
    EXT_EPISODE_LIMIT: 20,
    EXT_EPISODE_LIMIT_CARD: 200,
    EXT_EPISODE_TTL_MS: 60000,
    extEpisodeCache: new Map(),
    sortExtEpisodes: (l) => l,
    mapExtEpisode: (e) => ({ id: e.trackId, title: e.trackName, audioUrl: e.episodeUrl }),
  });

  const small = await world.extEpisodes(308339623);
  assert.equal(small.length, 20, 'the default stays at 20 for tap-to-play and freshness');

  const big = await world.extEpisodes(308339623, 200);
  assert.equal(big.length, 200, 'the card must get its own, longer list');
  assert.equal(calls.length, 2, 'the two limits must not share one cache entry');
  assert.match(calls[1], /limit=200/);

  // And the cache still works within one limit.
  await world.extEpisodes(308339623, 200);
  assert.equal(calls.length, 2, 'a repeat call at the same limit is served from cache');
});

test('WS96: the iTunes card mounts the filter over its rows', async () => {
  const factory = new Function('deps', `
    const { document, extEpisodes, openContextCard, addStarToHeader,
            buildFavStarButton, addLongPress, openEpisodeInfoCard, playTrack,
            buildSavedEpisodesButton, buildEpisodeBookmarkButton,
            buildEpisodeInfoButton, addHeaderControl, buildGarminEpisodeButton } = deps;
    ${grab('el')}
    ${grab('foldForSearch')}
    ${grab('mountEpisodeFilter')}
    const EXT_EPISODE_LIMIT_CARD = 200;
    const formatTime = () => '1 jan';
    const formatDay = () => '1 jan';
    const fmtDur = (s) => String(s) + ' min';
    // WS192: the row's track and card are built by extEpisodeCardArgs now, the
    // same builder the shared link uses. Extracted from app.js, not retyped.
    ${grab('extEpisodeCardArgs')}
    ${grab('openExternalPodcastCard')}
    return { openExternalPodcastCard };
  `);
  const eps = [
    { id: 1, title: 'Palmemordet', audioUrl: 'https://e.test/1.mp3', duration: 1800, publishDateUtc: null },
    { id: 2, title: 'Estoniakatastrofen', audioUrl: 'https://e.test/2.mp3', duration: 1800, publishDateUtc: null },
  ];
  let cfg = null;
  const limits = [];
  const doc = makeDocument();
  const world = factory({
    document: doc,
    extEpisodes: async (id, limit) => { limits.push(limit); return eps; },
    openContextCard: (c) => { cfg = c; },
    addStarToHeader: () => {},
    buildFavStarButton: () => null,
    // WS114: the card now also builds the saved-episodes bookmark and the
    // per-episode bookmark. Injected as stubs for the same reason the star
    // is: this harness tests the CARD's structure, not the controls. They
    // return a real fake ELEMENT rather than null, because the card appends
    // them to a row and this fake DOM does not skip null children.
    buildSavedEpisodesButton: () => doc.createElement('button'),
    buildEpisodeBookmarkButton: () => doc.createElement('button'),
    buildEpisodeInfoButton: () => doc.createElement('button'),
    addHeaderControl: () => {},
    buildGarminEpisodeButton: () => doc.createElement('button'),
    addLongPress: () => {},
    openEpisodeInfoCard: () => {},
    playTrack: () => {},
  });
  world.openExternalPodcastCard({ id: 308339623, name: 'P3 Dokumentär', provider: 'itunes' });
  assert.ok(cfg, 'the external card must open a context card');
  const body = doc.createElement('div');
  body.className = 'card-body';
  cfg.buildBody(body, () => {}, doc.createElement('div'));
  for (let i = 0; i < 20 && findAll(body, 'card-list').length === 0; i++) {
    await new Promise((r) => setTimeout(r, 0));
  }
  // The card must ask for the LONG list. Without this the filter would be
  // offered over 20 rows, which is the state the tester complained about.
  assert.deepEqual(limits, [200], 'the card must request the card limit, not the default 20');
  const list = findAll(body, 'card-list')[0];
  assert.equal(list.children.length, 2);

  const input = findAll(body, 'episode-filter')[0];
  assert.ok(input, 'the iTunes card must mount the filter box too');
  input.value = 'estonia';
  input.fire('input');
  assert.equal(visibleRows(list).length, 1, 'and it must narrow the iTunes rows');
});

// ---------------------------------------------------------------------------
// 4. Nothing else moved.
// ---------------------------------------------------------------------------

test('WS96: the freshness card keeps its own cheap page loop', () => {
  // WS143 superseded the NAME (favouriteLatestUtc -> favouriteLatest, because
  // the card's rows now need the newest EPISODE as well as its date). The
  // property is unchanged and asserted here: the probe stays a two-page, cheap
  // walk, NOT the full-list fetch.
  const fn = grab('favouriteLatest');
  assert.match(fn, /for \(const page of \[1, 2\]\)/,
    'the freshness path must keep its two-page probe');
  assert.doesNotMatch(fn, /pagination=false/,
    'the freshness path must not download a whole episode list to read one date');
});

test('WS96: the channel tablå card is untouched by the episode filter', () => {
  // The tablå card has its own .card-list and its own day labels. A filter
  // there would be a different feature with different semantics (programmes,
  // not episodes), and it was not asked for.
  const fn = grab('openChannelCard');
  assert.doesNotMatch(fn, /mountEpisodeFilter/,
    'the tablå card must not gain an episode filter');
});
