/**
 * News audio: the per-item "Lyssna:" clip becomes playable through SR's NEW
 * player API.
 *
 * WHAT CHANGED (WS115, 2026-12-06)
 * SR retired the Topsy resolver this file used to pin:
 * `/topsy/ljudfil/{dbId}?publicationId={id}` now 302s to an HTML outage page,
 * and SR's own web bundle labels that URL family "topsy audio URLs are
 * decommissioned". The replacement is
 *   GET https://web-api.sr.se/v1/player/ondemand?id={articleId}&type=article
 * which returns a lyssna-cdn.sr.se .m4a.
 *
 * The feed's numeric <link> id is a legacy publication id, NOT the article id
 * the new API needs (feed 9357098 -> article 9357092). SR's HTML pages are
 * CORS-blocked, so the app cannot read the article page. The only CORS-enabled
 * mapping is the search API, and identity is proved by the shared image UUID
 * or by title-overlap + publish-date window.
 *
 * THE PROPERTIES THAT MUST HOLD (and would break if this regressed):
 *   1. a feed item whose article can be proved the same story resolves to a
 *      lyssna-cdn.sr.se .m4a, and NOT to a topsy URL;
 *   2. a hit that is NOT provably the same story is never played (a wrong
 *      story is the R6 defect on a fourth surface);
 *   3. the article reader is the row's LONG-PRESS action (WS127); the tap
 *      either plays or says the clip is unavailable, never opens the reader;
 *   4. the existing player is reused -- no second audio path.
 *
 * These tests EXECUTE the real extracted functions from app.js (AGENTS.md §7).
 * A canary counts invocations, because a harness that reports success without
 * running the code under test is worse than no harness at all.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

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

// Brace-matched extraction. `async` must be included in the search string, or
// `function NAME(` matches inside `async function NAME(` and drops the
// `async` -- the body then contains `await` and is not a valid function
// (AGENTS.md §7).
function grabFrom(src, name, isAsync) {
  const prefix = isAsync ? `async function ${name}(` : `function ${name}(`;
  const start = src.indexOf(prefix);
  assert.notEqual(start, -1, `${prefix} must exist in app.js`);
  let d = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`unbalanced ${name}`);
}
function grab(name) { return grabFrom(stripComments(APP_JS), name, false); }
function grabAsync(name) { return grabFrom(stripComments(APP_JS), name, true); }

// Load the app's REAL functions.
//
// The API host and the two identity thresholds are EXTRACTED from app.js,
// never re-declared here: a test that asserts against its own copy of a
// load-bearing constant goes green when the app's copy changes.
function loadNewsAudio() {
  const canary = { dbId: 0, uuid: 0, pick: 0, audio: 0 };
  const api = /const SR_PLAYER_API = (['"][^'"]*['"]);/.exec(APP_JS);
  const win = /const NEWS_MATCH_WINDOW_MS = ([^;]+);/.exec(APP_JS);
  const ov = /const NEWS_MATCH_MIN_OVERLAP = ([^;]+);/.exec(APP_JS);
  assert.ok(api, 'SR_PLAYER_API must exist in app.js');
  assert.ok(win, 'NEWS_MATCH_WINDOW_MS must exist in app.js');
  assert.ok(ov, 'NEWS_MATCH_MIN_OVERLAP must exist in app.js');
  const factory = new Function('canary', `
    const FETCH_TIMEOUT_MS = 15000;
    const SR_PLAYER_API = ${api[1]};
    const NEWS_MATCH_WINDOW_MS = ${win[1]};
    const NEWS_MATCH_MIN_OVERLAP = ${ov[1]};
    ${grab('newsClipDbId')}
    ${grab('newsImageUuid')}
    ${grab('newsTokens')}
    ${grab('newsOverlap')}
    ${grab('newsSearchQueries')}
    ${grab('newsPickHit')}
    ${grab('newsAudioFromOnDemand')}
    ${grabAsync('newsFetchJson')}
    ${grab('resolveNewsAudio')}
    return {
      newsClipDbId(s) { canary.dbId++; return newsClipDbId(s); },
      newsImageUuid(s) { canary.uuid++; return newsImageUuid(s); },
      newsPickHit(i, h) { canary.pick++; return newsPickHit(i, h); },
      newsAudioFromOnDemand(j) { canary.audio++; return newsAudioFromOnDemand(j); },
      newsTokens, newsOverlap, newsSearchQueries, resolveNewsAudio,
    };
  `);
  return { ...factory(canary), canary };
}

// A verbatim shape of one real entry's decoded content, trimmed to what the
// parser reads. The href is post-unescape: `&` not `&amp;`.
const REAL_CONTENT = '<p><div><img src="https://static-cdn.sr.se/images/83/51af0368-2092-417b-b61c-9a6cfb47c350.png" />' +
  '<p><i>En 20-årig kvinna dömdes.</i></p></div></p>' +
  '<p><strong>Lyssna:</strong> <a href="http://api.sr.se/api/radio/radio.aspx' +
  '?type=db&id=10317199&codingformat=.m4a&metafile=m3u">Blomsterbud med pistol</a></p>' +
  '<p>20-årig kvinna får nästan tolv års fängelse.</p>';

const FEED_ITEM = {
  title: 'Samiska offergåvor lämnas tillbaka efter 111 år på museum',
  audioDbId: '10369187',
  audioUrl: null,
  duration: null,
  publishDateUtc: Date.parse('2026-12-06T17:58:00+01:00'),
  imageUuid: '51af0368-2092-417b-b61c-9a6cfb47c350',
  programName: 'Ekot',
};

const MATCHING_HIT = {
  document: {
    id: '9356374',
    title: 'Efter 111 år på museum - samiska offergåvor vänder hem till Sápmi',
    publishUtc: '2026-12-06T15:10:00Z',
    // Same image UUID as the feed item: the strongest identity proof.
    imageUrl: 'https://static-cdn.sr.se/images/83/51af0368-2092-417b-b61c-9a6cfb47c350.png',
    publishedBy: 'Sameradion',
  },
};

const ONDEMAND = {
  item: {
    audio: { src: [
      'https://lyssna-cdn.sr.se/isidor/2026/12/x_a32.m4a?_h_publicationId=9356374',
      'https://lyssna-cdn.sr.se/isidor/2026/12/x_a96.m4a?_h_publicationId=9356374',
      'https://lyssna-cdn.sr.se/isidor/2026/12/x_a192.m4a?_h_publicationId=9356374',
    ] },
    duration: 87,
    trackingProps: { audioId: '10369187' },
  },
};

// A fetch stub: routes(url) returns a JSON body, or null for a 404.
function stubFetch(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const body = routes(url);
    if (body == null) return { ok: false, status: 404, json: async () => null };
    return { ok: true, status: 200, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

// ---------------------------------------------------------------------------
// 1. Extracting the DBID (unchanged from the previous requirement)
// ---------------------------------------------------------------------------

test('newsClipDbId pulls the DBID out of the real Lyssna link', () => {
  const h = loadNewsAudio();
  const dbId = h.newsClipDbId(REAL_CONTENT);
  assert.ok(h.canary.dbId > 0, 'canary: the extracted function never ran');
  assert.equal(dbId, '10317199');
});

test('newsClipDbId survives the entity-escaped form of the same link', () => {
  const h = loadNewsAudio();
  const escaped = REAL_CONTENT.replace('?type=db&id=', '?type=db&amp;id=');
  assert.equal(h.newsClipDbId(escaped), '10317199',
    'an unescaped &amp; must not cost every clip');
});

test('newsClipDbId returns null when the entry has no Lyssna link', () => {
  const h = loadNewsAudio();
  assert.equal(h.newsClipDbId('<p> Bara ingress, ingen ljudfil. </p>'), null);
});

test('newsClipDbId is null, not a partial match, for a malformed id', () => {
  const h = loadNewsAudio();
  assert.equal(h.newsClipDbId('radio.aspx?type=db&id=abc&x=1'), null);
  assert.equal(h.newsClipDbId('radio.aspx?type=db&id='), null);
});

// ---------------------------------------------------------------------------
// 2. The image UUID identity signal
// ---------------------------------------------------------------------------

test('newsImageUuid extracts the stable UUID from the feed image URL', () => {
  const h = loadNewsAudio();
  const uuid = h.newsImageUuid(REAL_CONTENT);
  assert.ok(h.canary.uuid > 0, 'canary: the extracted function never ran');
  assert.equal(uuid, '51af0368-2092-417b-b61c-9a6cfb47c350');
});

test('newsImageUuid is null when the entry has no image', () => {
  const h = loadNewsAudio();
  assert.equal(h.newsImageUuid('<p>Ingen bild.</p>'), null);
});

// ---------------------------------------------------------------------------
// 3. Title overlap and query generation
// ---------------------------------------------------------------------------

test('a retitled but same story clears the overlap floor', () => {
  const h = loadNewsAudio();
  // Measured pair: feed "Kläbo bäst genom tiderna: 'Historisk'" vs article
  // "Kläbo historisk – tog 115:e världscupsegern". The floor is 0.4, so this
  // must pass; a different story must not.
  assert.ok(h.newsOverlap('Kläbo bäst genom tiderna: ”Historisk”',
    'Kläbo historisk – tog 115:e världscupsegern') >= 0.4,
    'a retitled same-story title must clear the floor');
  assert.ok(h.newsOverlap('Svensk storseger i handbolls-EM',
    'Något helt annat om vädret i morgon') < 0.4,
    'an unrelated title must not clear the floor');
});

test('newsSearchQueries tries the full title, prefixes and the longest terms', () => {
  const h = loadNewsAudio();
  const qs = h.newsSearchQueries('Öbergs monsterklättring: ”Bästa jag kunde göra”');
  assert.ok(qs.length >= 3 && qs.length <= 6, 'queries must be bounded');
  assert.ok(qs.includes('öbergs monsterklättring bästa jag kunde göra'), 'full title');
  assert.ok(qs.includes('öbergs monsterklättring'), 'first-two-word prefix');
  // "öbergs" is a distinctive single term the prefixes miss; it must be tried.
  assert.ok(qs.includes('öbergs'), 'the longest content terms must be tried alone');
  assert.ok(qs.every((q) => q.length >= 3), 'no empty or one-letter queries');
});

// ---------------------------------------------------------------------------
// 4. Identity guard: never play a different story
// ---------------------------------------------------------------------------

test('an image match is proof even when the title was rewritten', () => {
  const h = loadNewsAudio();
  const hit = h.newsPickHit(FEED_ITEM, [{ document: {
    id: '9356374', title: 'Helt annan rubrik', publishUtc: '2026-12-06T15:10:00Z',
    imageUrl: 'https://static-cdn.sr.se/images/2327/51af0368-2092-417b-b61c-9a6cfb47c350.png',
  } }]);
  assert.ok(h.canary.pick > 0, 'canary: the extracted function never ran');
  assert.equal(hit && hit.id, '9356374');
});

test('a same-words story OUTSIDE the date window is rejected', () => {
  const h = loadNewsAudio();
  const hit = h.newsPickHit(FEED_ITEM, [{ document: {
    id: '1', title: 'Samiska offergåvor lämnas tillbaka efter 111 år på museum',
    publishUtc: '2026-12-01T15:10:00Z', // 5 days earlier
    imageUrl: 'https://static-cdn.sr.se/images/83/other.png',
  } }]);
  assert.equal(hit, null, 'the date window is the guard against an old story');
});

test('a low-overlap hit INSIDE the window is rejected', () => {
  const h = loadNewsAudio();
  const hit = h.newsPickHit(FEED_ITEM, [{ document: {
    id: '2', title: 'Något helt annat om vädret',
    publishUtc: '2026-12-06T15:10:00Z',
    imageUrl: 'https://static-cdn.sr.se/images/83/other.png',
  } }]);
  assert.equal(hit, null, 'words that do not match must not win');
});

test('a cross-desk match is accepted (feed author is not the article desk)', () => {
  const h = loadNewsAudio();
  // Measured: the Ekot feed's author is "Ekot", but the same story is
  // published by "Sameradion". A publisher GATE rejected every such match.
  const hit = h.newsPickHit(FEED_ITEM, [MATCHING_HIT]);
  assert.equal(hit && hit.id, '9356374');
});

test('no hits means no playable audio', () => {
  const h = loadNewsAudio();
  assert.equal(h.newsPickHit(FEED_ITEM, []), null);
});

// ---------------------------------------------------------------------------
// 5. The on-demand payload
// ---------------------------------------------------------------------------

test('newsAudioFromOnDemand picks the a96 variant from the CDN', () => {
  const h = loadNewsAudio();
  const url = h.newsAudioFromOnDemand(ONDEMAND);
  assert.ok(h.canary.audio > 0, 'canary: the extracted function never ran');
  assert.ok(url.endsWith('x_a96.m4a?_h_publicationId=9356374'), 'the middle quality');
  assert.ok(url.startsWith('https://lyssna-cdn.sr.se/'), 'must be the SR CDN');
});

test('newsAudioFromOnDemand refuses a non-CDN source', () => {
  const h = loadNewsAudio();
  assert.equal(h.newsAudioFromOnDemand({ item: { audio: { src: ['https://evil.example/x.m4a'] } } }), null);
  assert.equal(h.newsAudioFromOnDemand({ item: { audio: { src: [] } } }), null);
  assert.equal(h.newsAudioFromOnDemand(null), null);
});

// ---------------------------------------------------------------------------
// 6. The async resolver, executed against a stubbed fetch
// ---------------------------------------------------------------------------

test('resolveNewsAudio resolves a provable match to a CDN .m4a and caches it', async () => {
  const h = loadNewsAudio();
  const fetchFn = stubFetch((url) => {
    if (url.includes('/v1/search/article')) return { hits: [MATCHING_HIT] };
    if (url.includes('/v1/player/ondemand')) return ONDEMAND;
    return null;
  });
  const item = { ...FEED_ITEM };
  const url = await h.resolveNewsAudio(item, fetchFn);
  assert.ok(url && url.startsWith('https://lyssna-cdn.sr.se/'),
    'a provable match must produce a CDN URL');
  assert.ok(!/topsy/.test(url), 'the retired topsy route must never be produced');
  assert.equal(item.audioUrl, url, 'the resolved URL must be cached on the item');
  assert.equal(item.resolvedArticleId, '9356374');
  assert.equal(item.duration, 87, 'duration comes from the API payload');
  // A second tap must reuse the cache, not repeat the network.
  const calls = fetchFn.calls.length;
  const again = await h.resolveNewsAudio(item, fetchFn);
  assert.equal(again, url);
  assert.equal(fetchFn.calls.length, calls, 'a resolved item must not re-fetch');
});

test('resolveNewsAudio returns null when no hit is provably the same story', async () => {
  const h = loadNewsAudio();
  const fetchFn = stubFetch((url) => {
    if (url.includes('/v1/search/article')) {
      return { hits: [{ document: {
        id: '9', title: 'Något helt annat om vädret',
        publishUtc: '2026-12-06T15:10:00Z',
        imageUrl: 'https://static-cdn.sr.se/images/83/other.png',
      } }] };
    }
    if (url.includes('/v1/player/ondemand')) throw new Error('ondemand must not be called');
    return null;
  });
  const item = { ...FEED_ITEM };
  assert.equal(await h.resolveNewsAudio(item, fetchFn), null);
  assert.equal(item.audioUrl, null, 'no URL may be cached for an unmatched item');
  // WS128: the reason travels with the item so the tap can say the news is not
  // indexed yet, instead of the generic "clip unavailable".
  assert.equal(item._audioMiss, 'not-indexed',
    'a missing search hit must be recorded as not-indexed');
  assert.ok(!fetchFn.calls.some((u) => u.includes('/v1/player/ondemand')),
    'ondemand must not be called for an unmatched item');
});

test('resolveNewsAudio is null for an item with no clip id', async () => {
  const h = loadNewsAudio();
  const fetchFn = stubFetch(() => { throw new Error('no fetch expected'); });
  assert.equal(await h.resolveNewsAudio({ ...FEED_ITEM, audioDbId: null }, fetchFn), null);
});

// ---------------------------------------------------------------------------
// 7. The wiring: fetchNewsFlashes must carry the identity, not a URL
// ---------------------------------------------------------------------------

test('fetchNewsFlashes carries the clip id and image UUID and leaves audioUrl lazy', () => {
  const body = grab('fetchNewsFlashes');
  assert.ok(body.includes('newsClipDbId(decoded)'),
    'the entry content must be scanned for the clip id');
  assert.ok(body.includes('audioDbId,'),
    'the raw DBID must travel with the item');
  assert.ok(body.includes('newsImageUuid(imgMatch ? imgMatch[1] : \'\')'),
    'the image UUID must travel with the item');
  assert.ok(/audioUrl:\s*null/.test(body),
    'audioUrl must start null: it is resolved lazily on tap');
  // The retired route must not come back anywhere in the feed path.
  assert.ok(!/topsy|ljudfil|newsAudioUrl/.test(body),
    'the feed path must not build a topsy URL');
});

// ---------------------------------------------------------------------------
// 8. The existing player is reused; one handoff only
// ---------------------------------------------------------------------------

// WS127 RESTATEMENT (AGENTS.md §7b, SUPERSEDED). The owner, 2026-12-07: the
// newest flash "doesn't play as all other flashes i tried, but opens the card
// i was thinking could be on longpress instead." The property is UNCHANGED
// where it matters -- the tap resolves before playing and never leaves a
// silent dead end -- and is STRONGER on the reader: the tap must NEVER open
// it, because the same gesture meant two things depending on search-index lag.
// The reader moved to the long-press action on the row.
test('WS127: playNews resolves before playing and never opens the reader', () => {
  const pn = grabAsync('playNews');
  assert.ok(pn.includes('resolveNewsAudio(item)'),
    'the tap path must resolve the new API URL');
  assert.ok(pn.includes('playNewsTrack(item)'),
    'a resolved item goes to the shared player handoff');
  assert.ok(!pn.includes('openArticle'),
    'the tap must never open the reader -- that is the long-press action');
  assert.ok(pn.includes("showToast('Klippet är inte tillgängligt.')"),
    'an unavailable clip must say so instead of opening the reader');
  assert.ok(pn.includes('if (!item.audioDbId)'),
    'an item with no clip id is a text flash from the start');
});

test('WS127: the news row opens the reader on long-press', () => {
  // The reader is the SAME article card the owner photographed; only the
  // gesture changed. Same pattern as the episode rows (WS84/WS85, R7).
  assert.ok(APP_JS.includes('addLongPress(btn, () => openArticle(item))'),
    'the news row must open the article reader on long-press');
});

test('WS127: a long-press suppresses the click that follows it', () => {
  // Without this, the browser's click on touchend ran the row's tap action
  // behind the card that had just opened (the news reader started a clip, the
  // episode rows played). Source-text guard only; the gesture was driven in
  // the browser.
  const fn = grab('addLongPress');
  assert.ok(fn.includes("document.addEventListener('click', swallowClick, true)"),
    'the follow-up click must be swallowed at the DOCUMENT capture phase');
  assert.ok(fn.includes('e.stopPropagation()'),
    'the row tap action must not run after a long-press');
});

// ---------------------------------------------------------------------------
// WS128 — the article card surface, its links, and the not-indexed message
// ---------------------------------------------------------------------------

test('WS128: the article card is the bottom sheet, not the full-screen reader', () => {
  // OWNER: "change the info card to the type that is not full screen but comes
  // up from below." The article now reuses the SAME context card as the
  // episode info card; the full-screen reader is gone.
  const fn = grab('openArticle');
  assert.ok(fn.includes('openContextCard({'),
    'the article must open the context card (the sheet from below)');
  assert.ok(!fn.includes('reader-overlay'),
    'the full-screen reader must be gone');
  assert.ok(fn.includes('compact: true'),
    'the article card is content-sized, not a full page');
});

test('WS128: the card link opens from the tap, not a blank target', () => {
  // OWNER: "check why the url links on the cards are not working." MEASURED:
  // an <a target="_blank"> click opened nothing. The tap now goes through
  // openExternalLink: window.open() from the gesture, then a navigation
  // fallback so the link can never silently do nothing.
  const article = grab('openArticle');
  assert.ok(article.includes('openExternalLink(articleLinkFor(item))'),
    'the article link must open through the shared helper');
  const helper = grab('openExternalLink');
  assert.ok(helper.includes("window.open(url, '_blank')"),
    'window.open is the gesture-supported path');
  assert.ok(helper.includes('location.href = url'),
    'a refused popup must fall back to a same-window navigation');
});

test('WS128: the tap says the news is not indexed when the lookup has no hit', () => {
  const pn = grabAsync('playNews');
  assert.ok(pn.includes("item._audioMiss === 'not-indexed'"),
    'playNews must read the miss reason');
  assert.ok(pn.includes('Nyheten är inte indexerad ännu. Försök igen om en stund.'),
    'the not-indexed case must say so');
});

test('WS129: the card link says it searches for the original article', () => {
  // The destination is SR's search page, so the label must not imply the
  // article itself. The owner supplied the wording.
  assert.ok(APP_JS.includes('Sök efter originalartikeln på sverigesradio.se'),
    'the article card link must describe the search destination');
});

test('WS129: the flash card carries a small info control without growing', () => {
  // OWNER: "see if there is space for a small info icon button on the flash
  // cards that doesn't increase the size of the cards." The control is
  // absolutely positioned inside the card's existing corner, so it adds no
  // layout box; this test pins both the control and the no-growth property.
  assert.ok(APP_JS.includes("class: 'news-info'"),
    'the flash card must render the info control');
  assert.ok(APP_JS.includes('openArticle(item)'),
    'the info control must open the article card');
  const STYLES = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  const item = /\.news-item\s*\{([^}]*)\}/.exec(STYLES);
  assert.ok(item && /position:\s*relative/.test(item[1]),
    'the card must anchor the absolutely positioned control');
  const info = /\.news-info\s*\{([^}]*)\}/.exec(STYLES);
  assert.ok(info, '.news-info must exist');
  assert.ok(/position:\s*absolute/.test(info[1]),
    'the control must be out of flow, or the card grows');
  assert.ok(/width:\s*24px/.test(info[1]) && /height:\s*24px/.test(info[1]),
    'the control must stay small');
});

test('playNewsTrack is the single handoff to the existing player', () => {
  const pn = grab('playNewsTrack');
  assert.ok(pn.includes('toggleTrack({'), 'a playable item goes to the existing player');
  assert.ok(pn.includes('audioUrl: item.audioUrl'), 'the resolved URL is what is played');
  assert.ok(pn.includes('isNewsBroadcast: true'), 'the news mark must survive');
  // No second audio element, no direct .play(), no new <audio> construction.
  assert.ok(!/new Audio\(/.test(pn), 'no second player');
  assert.ok(!/\.play\(\)/.test(pn), 'no direct play()');
});

test('the renderer branches on the clip id, not the lazy URL', () => {
  assert.ok(APP_JS.includes('const hasAudio = Boolean(item.audioDbId);'),
    'the row must be playable before the URL is resolved');
  assert.ok(APP_JS.includes('`Spela nyhetssändning: ${item.title}`'),
    'the playable label must still exist');
  // WS127 RESTATEMENT (SUPERSEDED): the text flash's label described the old
  // tap action ("Öppna artikel"). The tap now says the clip is unavailable;
  // the reader is the long-press, so the label describes the tap honestly.
  assert.ok(APP_JS.includes('`Nyhet: ${item.title}`'),
    'the text-flash label must describe the tap, not the moved reader');
});

// ---------------------------------------------------------------------------
// 9. Feed, ordering, links, timestamps and styling are untouched
// ---------------------------------------------------------------------------

test('feed, ordering, links, timestamps and styling are untouched', () => {
  assert.ok(APP_JS.includes("ekot: { url: 'https://api.sr.se/api/rss/program/83?format=145'"),
    'the default feed must stay the Ekot Atom feed');
  assert.ok(APP_JS.includes("sport: { url: 'https://api.sr.se/api/rss/program/179?format=145'"),
    'the sport feed must be the Radiosporten Atom feed');
  assert.ok(APP_JS.includes("kultur: { url: 'https://api.sr.se/api/rss/program/478?format=145'"),
    'Kulturnytt must be a registered source');
  assert.ok(APP_JS.includes("vetenskap: { url: 'https://api.sr.se/api/rss/program/406?format=145'"),
    'Vetenskapsradion must be a registered source');
  // WS116: a stored selection is a list; a corrupt or empty one still falls
  // back to Ekot. Asserted on the app's own normaliser, not a retyped copy.
  assert.ok(APP_JS.includes("return valid.length ? valid : ['ekot'];"),
    'an empty/corrupt selection must fall back to Ekot');
  assert.ok(APP_JS.includes('items.sort((a, b) => (b.publishDateUtc ?? 0) - (a.publishDateUtc ?? 0))'),
    'news ordering must stay newest-first');
  assert.ok(APP_JS.includes('return items.slice(0, count)'),
    'the news count setting must still be honoured');
  assert.ok(APP_JS.includes('href: articleLinkFor(item)'),
    'article links must still use articleLinkFor');
  assert.ok(APP_JS.includes('lead: textToParagraphs(decoded)'), 'lead text extraction must survive');
  assert.ok(APP_JS.includes('publishDateUtc: publishedMs'), 'timestamp parsing must survive');
  assert.ok(APP_JS.includes("!/^Lyssna:/i.test(t)"),
    'the Lyssna label must not appear in the article body');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.ok(styles.includes('.news-item'), 'existing news styling must be intact');
});

// ---------------------------------------------------------------------------
// 10. Out of scope: nothing here may touch DVR/HLS
// ---------------------------------------------------------------------------

test('this change touches no DVR, HLS or seek symbol', () => {
  for (const fn of ['fetchNewsFlashes', 'resolveNewsAudio', 'playNews', 'playNewsTrack']) {
    const body = grab(fn);
    assert.ok(!/HLS_CONFIG|seekableStart|seekableEnd|getStartDate|sampleStreamEdgeClock|trueEdgeWallMs|parseVariantEdge|readFreshSeekableEnd|seekToProgramTime|updateSeekableState/.test(body),
      `${fn} must not reference any DVR/HLS symbol`);
  }
});

// ---------------------------------------------------------------------------
// 11. When SR is the reason, the message says so (owner, 2026-11-28)
// ---------------------------------------------------------------------------

function loadFailureWording() {
  const decl = /const SR_OUTAGE_MESSAGE = (['"][^'"]*['"]);/.exec(APP_JS);
  assert.ok(decl, 'SR_OUTAGE_MESSAGE must exist in app.js');
  const outage = new Function(`return ${decl[1]};`)();
  const factory = new Function(
    `const SR_OUTAGE_MESSAGE = ${decl[1]}; ${grab('playbackFailureMessage')} return playbackFailureMessage;`
  );
  return { fn: factory(), outage };
}

const GENERIC_FAILURE = 'Kunde inte starta uppspelning. Försök igen.';
const NEWS_CLIP = { kind: 'episode', isNewsBroadcast: true, audioUrl: 'https://example/x.m4a' };
const PODCAST = { kind: 'episode', audioUrl: 'https://example/x.m4a' };

test('a news clip whose source is not audio names SR instead of asking for a retry', () => {
  const { fn, outage } = loadFailureWording();
  const msg = fn(GENERIC_FAILURE, NEWS_CLIP, { name: 'NotSupportedError' }, { error: null });
  assert.equal(msg, outage);
  assert.notEqual(msg, GENERIC_FAILURE, 'the whole point: the wording must change');
});

test('MEDIA_ERR_SRC_NOT_SUPPORTED (code 4) on a news clip also names SR', () => {
  const { fn, outage } = loadFailureWording();
  assert.equal(fn(GENERIC_FAILURE, NEWS_CLIP, null, { error: { code: 4 } }), outage);
});

test('a network-style rejection on a news clip keeps the generic wording', () => {
  const { fn } = loadFailureWording();
  assert.equal(fn(GENERIC_FAILURE, NEWS_CLIP, { name: 'AbortError' }, { error: { code: 2 } }), GENERIC_FAILURE);
  assert.equal(fn(GENERIC_FAILURE, NEWS_CLIP, null, { error: { code: 2 } }), GENERIC_FAILURE);
});

test('a podcast failure is never labelled as an SR outage', () => {
  const { fn, outage } = loadFailureWording();
  const msg = fn(GENERIC_FAILURE, PODCAST, { name: 'NotSupportedError' }, { error: null });
  assert.equal(msg, GENERIC_FAILURE);
  assert.notEqual(msg, outage);
});

test('with no track there is nothing to attribute, so the generic wording stays', () => {
  const { fn } = loadFailureWording();
  assert.equal(fn(GENERIC_FAILURE, null, { name: 'NotSupportedError' }, { error: null }), GENERIC_FAILURE);
});

test('REACHABILITY: every playback-failure site asks the helper, not a literal', () => {
  const src = stripComments(APP_JS);
  const calls = (src.match(/playbackFailureMessage\(/g) || []).length;
  assert.ok(calls >= 6, `expected the helper at every failure site (definition + 6 calls), found ${calls}`);
  assert.ok(!/showToast\('Kunde inte starta uppspelning\. Försök igen\.'\)/.test(src),
    'a failure site still shows the bare generic toast');
  assert.ok(!/showToast\('Uppspelningsfel\. Försök igen\.'\)/.test(src),
    'the audio error listener still shows the bare generic toast');
});
