/**
 * WS235 — the Garmin edition playlist in the Min Radio app.
 *
 * OWNER: selected EPISODES go into the Garmin playlist (never "the latest
 * episode of a show"), and the playlist is what syncs with the watch at all
 * times: every addition and deletion is published as the current playlist
 * snapshot to the relay, and the watch mirrors it on sync.
 *
 * The persistence/payload/publish functions are extracted and driven with a
 * stubbed localStorage + fetch; the UI wiring is checked on the real card
 * builders and builders' behaviour.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const APP = APP_RAW.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const STYLES = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

function grab(name, src = APP) {
  const start = src.indexOf(`function ${name}(`);
  const asyncStart = src.indexOf(`async function ${name}(`);
  const from = asyncStart !== -1 && (start === -1 || asyncStart < start) ? asyncStart : start;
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

const APP_CONST = {
  GARMIN_QUEUE_KEY: /const GARMIN_QUEUE_KEY = '([^']+)'/.exec(APP_RAW)?.[1],
  GARMIN_QUEUE_MAX: Number(/const GARMIN_QUEUE_MAX = (\d+)/.exec(APP_RAW)?.[1]),
  GARMIN_RELAY_BASE: /const GARMIN_RELAY_BASE = '([^']+)'/.exec(APP_RAW)?.[1],
  GARMIN_RELAY_TOPIC: /const GARMIN_RELAY_TOPIC = '([^']+)'/.exec(APP_RAW)?.[1],
};

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

function makeWorld({ fetchImpl } = {}) {
  const requests = [];
  const toasts = [];
  const storage = makeStorage();
  const fetch = fetchImpl || (async (url, opts = {}) => {
    requests.push({ url, opts });
    return { ok: true, status: 200 };
  });
  const factory = new Function('deps', `
    const { localStorage, fetch, showToast } = deps;
    const GARMIN_QUEUE_KEY = ${JSON.stringify(APP_CONST.GARMIN_QUEUE_KEY)};
    const GARMIN_QUEUE_MAX = ${APP_CONST.GARMIN_QUEUE_MAX};
    const GARMIN_RELAY_BASE = ${JSON.stringify(APP_CONST.GARMIN_RELAY_BASE)};
    const GARMIN_RELAY_TOPIC = ${JSON.stringify(APP_CONST.GARMIN_RELAY_TOPIC)};
    const safeStr = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const garminButtonPaints = new Set();
    const garminDurationMisses = new Map();
    let garminPublishChain = Promise.resolve();
    let garminDurationWarning = false;
    ${grab('notifyGarminButtons')}
    ${grab('garminQueueKey')}
    ${grab('normalizeGarminQueueItem')}
    ${grab('loadGarminQueue')}
    ${grab('saveGarminQueue')}
    ${grab('garminQueueHas')}
    ${grab('addGarminQueueItem')}
    ${grab('removeGarminQueueItem')}
    ${grab('garminRelayField')}
    ${grab('garminAudioEncoding')}
    ${grab('buildGarminRelayPayload')}
    ${grab('resolveGarminDurations')}
    ${grab('publishGarminQueue')}
    return {
      notifyGarminButtons, garminQueueKey, normalizeGarminQueueItem,
      loadGarminQueue, saveGarminQueue, garminQueueHas,
      addGarminQueueItem, removeGarminQueueItem,
      garminRelayField, garminAudioEncoding, buildGarminRelayPayload,
      publishGarminQueue,
    };
  `);
  return {
    requests,
    toasts,
    storage,
    ...factory({ localStorage: storage, fetch, showToast: (m) => toasts.push(m) }),
  };
}

const SR_EPISODE = {
  provider: 'sr',
  episodeId: 12345,
  podcastId: 2519,
  title: 'Palmemordet',
  podcastName: 'P3 Dokumentär',
  audioUrl: 'https://static-cdn.sr.se/podradio/palmemordet.mp3',
  duration: 1800,
  publishDateUtc: Date.parse('2026-12-10T00:00:00Z'),
  artwork: 'https://static-cdn.sr.se/cover.jpg',
};
const IT_EPISODE = {
  provider: 'itunes',
  episodeId: 98765,
  podcastId: 302534426,
  title: 'Ambulansen',
  podcastName: 'P1 Dokumentär',
  audioUrl: 'https://media.example.test/ambulansen.m4a?token=1',
  duration: 2400,
  publishDateUtc: Date.parse('2026-12-09T00:00:00Z'),
  artwork: 'https://media.example.test/cover.jpg',
};

test('WS235: the Garmin playlist stores selected episodes, deduplicated and capped', () => {
  assert.equal(APP_CONST.GARMIN_QUEUE_KEY, 'minradio.garmin.queue.v2');
  assert.equal(APP_CONST.GARMIN_QUEUE_MAX, 12);
  const w = makeWorld();
  assert.equal(w.addGarminQueueItem(SR_EPISODE), true);
  assert.equal(w.addGarminQueueItem(SR_EPISODE), true, 'duplicate is a no-op, not a failure');
  assert.equal(w.addGarminQueueItem(IT_EPISODE), true);
  assert.equal(w.loadGarminQueue().length, 2);
  const stored = JSON.parse(w.storage.getItem(APP_CONST.GARMIN_QUEUE_KEY));
  assert.equal(stored.length, 2);
  assert.equal(stored[0].episodeId, 12345);
  assert.equal(stored[0].audioUrl, SR_EPISODE.audioUrl);
  assert.equal(stored[0].title, 'Palmemordet');
  assert.equal(stored[0].podcastName, 'P3 Dokumentär');
  assert.equal(stored[1].provider, 'itunes');
  // A missing audio URL or title cannot be queued: the watch downloads the
  // selected episode directly, so an incomplete item would be a dead row.
  assert.equal(w.addGarminQueueItem({ ...SR_EPISODE, episodeId: 2, audioUrl: '' }), false);
  assert.equal(w.addGarminQueueItem({ ...SR_EPISODE, episodeId: 3, title: '' }), false);
  assert.equal(w.loadGarminQueue().length, 2);
  // http is upgraded to https (iOS/Connect IQ do not mix content down).
  w.addGarminQueueItem({ ...SR_EPISODE, episodeId: 4, audioUrl: 'http://e.test/a.mp3' });
  assert.equal(w.loadGarminQueue().at(-1).audioUrl, 'https://e.test/a.mp3');
  // The 13th distinct episode is refused.
  for (let n = 5; n <= 16; n++) w.addGarminQueueItem({ ...SR_EPISODE, episodeId: n });
  assert.equal(w.loadGarminQueue().length, 12);
  assert.equal(w.addGarminQueueItem({ ...SR_EPISODE, episodeId: 17 }), false);
  assert.equal(w.garminQueueHas('sr', 12345), true);
  assert.equal(w.garminQueueHas('itunes', 12345), false, 'provider is part of the identity');
  assert.ok(w.removeGarminQueueItem('sr', 12345));
  assert.equal(w.garminQueueHas('sr', 12345), false);
  assert.equal(w.loadGarminQueue().length, 11);
});

test('WS235: the relay payload carries the selected episode and artwork directly (v3, tab-separated)', () => {
  const w = makeWorld();
  const payload = w.buildGarminRelayPayload([
    w.normalizeGarminQueueItem(SR_EPISODE),
    w.normalizeGarminQueueItem(IT_EPISODE),
  ]);
  assert.equal(payload, [
    'v3',
    'sr', '12345', 'Palmemordet', 'P3 Dokumentär', SR_EPISODE.audioUrl, SR_EPISODE.artwork, 'mp3',
    'it', '98765', 'Ambulansen', 'P1 Dokumentär', IT_EPISODE.audioUrl, IT_EPISODE.artwork, 'm4a',
  ].join('\t'));
  assert.equal(w.buildGarminRelayPayload([]), 'v3', 'an empty playlist is still a valid snapshot');
  const dirty = w.buildGarminRelayPayload([{
    ...w.normalizeGarminQueueItem(SR_EPISODE),
    title: 'Line\tbreak\nhere',
    podcastName: 'Show\r\nname',
  }]);
  assert.equal(dirty.includes('\n'), false);
  assert.equal(dirty.includes('\r'), false);
});

test('WS235: publishing sends the current snapshot and never clears the playlist', async () => {
  const w = makeWorld();
  w.addGarminQueueItem(SR_EPISODE);
  w.addGarminQueueItem(IT_EPISODE);
  await w.publishGarminQueue();
  assert.equal(w.requests.length, 2);
  assert.equal(w.requests[0].url, 'https://ntfy.envs.net/minradio-garmin-dde01e03342e3d03564d');
  assert.equal(w.requests[1].url, w.requests[0].url);
  assert.equal(w.requests[0].opts.body, 'v1\tsr:12345\t1800\titunes:98765\t2400');
  assert.equal(w.requests[1].opts.method, 'POST');
  assert.equal(w.requests[1].opts.headers['Content-Type'], 'text/plain');
  assert.match(w.requests[1].opts.body, /^v3\tsr\t12345\tPalmemordet\tP3 Dokumentär\t/);
  assert.match(w.requests[1].opts.body, /\tit\t98765\tAmbulansen\tP1 Dokumentär\t/);
  assert.match(w.requests[1].opts.body, /cover\.jpg\tmp3/);
  // The local playlist remains the source of truth; only a deletion removes it.
  assert.equal(w.loadGarminQueue().length, 2);

  w.removeGarminQueueItem('sr', 12345);
  w.removeGarminQueueItem('itunes', 98765);
  await w.publishGarminQueue();
  assert.equal(w.requests[3].opts.body, 'v3', 'an emptied playlist publishes an empty snapshot');
  assert.equal(w.loadGarminQueue().length, 0);

  const failing = makeWorld({ fetchImpl: async () => ({ ok: false, status: 500 }) });
  failing.addGarminQueueItem(SR_EPISODE);
  await assert.rejects(() => failing.publishGarminQueue(), /500/);
  assert.equal(failing.loadGarminQueue().length, 1, 'a failed publish must not clear the playlist');
});

test('WS235: every mutation publishes a new snapshot (add, remove, undo)', () => {
  const queueCard = grab('openGarminQueueCard');
  const button = grab('buildGarminEpisodeButton');
  const boot = grab('boot');
  assert.match(boot, /publishGarminQueue\(\)\.catch\(\(\) => null\)/,
    'opening the app must publish its current snapshot (empty included) so the relay cannot go stale');
  assert.match(button, /addGarminQueueItem\(normalized\)/);
  assert.match(button, /syncGarminQueueSilently\(\)/);
  assert.match(button, /openGarminQueueCard\(\)/);
  assert.match(queueCard, /saveGarminQueue\(before\.filter/);
  assert.match(queueCard, /syncGarminQueueSilently\(\)/);
  assert.match(queueCard, /showUndoToast\(tr\('Borttaget från Garmin-kön'\)/);
  assert.match(queueCard, /saveGarminQueue\(now\);\s*notifyGarminButtons\(\);\s*syncGarminQueueSilently\(\);/);
  // Skicka till klockan only re-publishes; it must not clear the playlist.
  assert.match(queueCard, /await publishGarminQueue\(\)/);
  assert.doesNotMatch(queueCard, /saveGarminQueue\(\[\]\)/);
});

test('WS235+239: the watch icon is on episode info cards, not on podcast episode rows or headers', () => {
  assert.match(APP_RAW, /function buildGarminEpisodeButton\(item\)/);
  assert.doesNotMatch(APP, /buildGarminWatchButton/);
  assert.doesNotMatch(APP, /addHeaderControl\(header, buildGarminEpisodeButton/);
  // WS239: the episode rows on both podcast cards stay uncluttered.
  for (const name of ['openPodcastCard', 'openExternalPodcastCard']) {
    const fn = grab(name);
    assert.doesNotMatch(fn, /buildGarminEpisodeButton/, `${name} must not mount a watch button on episode rows`);
    assert.doesNotMatch(fn, /row\.appendChild\(garminBtn\)/, `${name} must not append a watch button`);
  }
  const infoCard = grab('openEpisodeInfoCard');
  assert.match(infoCard, /buildGarminEpisodeButton\(\{/);
  assert.match(infoCard, /addHeaderControl\(header, garminBtn, '\.playlist-btn'\)/,
    'the watch follows the playlist icon when one exists');
  assert.match(infoCard, /controlsRow\.classList\.add\('with-watch'\)/,
    'the row carries the measured with-watch spacing class');
  assert.match(infoCard, /episodeId/);
  assert.match(infoCard, /audioUrl: garminAudioUrl/);
});

test('WS235+239: the queue card lists queued episodes, removes by swipe, and has no search box', () => {
  const queueCard = grab('openGarminQueueCard');
  assert.match(queueCard, /title: 'Garmin-kö'/);
  assert.match(queueCard, /'data-key': garminQueueKey\(item\)/);
  assert.match(queueCard, /class: 'garmin-queue-title', text: item\.title/);
  assert.match(queueCard, /class: 'garmin-queue-pod', text: item\.podcastName/);
  assert.match(queueCard, /text: 'Skicka till klockan'/);
  // WS239 SUPERSEDES the queue-card search: the owner asked to remove it.
  assert.doesNotMatch(queueCard, /garmin-queue-search|Sök podd|fetchPodcasts|extSearch|renderResults/);
  assert.doesNotMatch(queueCard, /openPodcastCard/);
  assert.match(queueCard, /enableGarminQueueSwipe\(queueWrap, \(key\) =>/);
  assert.match(APP, /function enableGarminQueueSwipe\(container, onRemove\)/);
  assert.match(APP, /onRemove\(st\.row\.dataset\.key \|\| ''\)/);
  assert.match(queueCard, /class: 'selected-item garmin-queue-row'/);
  assert.match(queueCard, /class: 'swipe-reveal'/);
  assert.match(queueCard, /selected-btn-remove/);
  assert.match(queueCard, /Ta bort från Garmin-kön/);
});

test('WS235+239: the episode watch header and queue styles exist', () => {
  // WS239 pins the measured spacing around the narrow 11px watch glyph; the
  // browser rig measured all six card-header gaps at 25.69–25.78px at 390px.
  assert.match(STYLES, /\.sheet-header-row\.with-watch \.garmin-episode-btn \{[^}]*margin-left:\s*-17\.35px;[^}]*margin-right:\s*0\.95px;/);
  assert.match(STYLES, /\.sheet-header-row\.with-watch \.pod-share-app-btn \+ \.pod-share-btn \{ margin-left: -10\.65px; \}/);
  assert.match(STYLES, /\.sheet-header-row\.with-watch \.epi-bookmark-btn \{ margin-left: -7\.72px; margin-right: 6\.95px; \}/);
  assert.doesNotMatch(STYLES, /\.card-row \.garmin-episode-btn \{/,
    'the removed episode-row watch icon must not leave dead styles');
  assert.doesNotMatch(STYLES, /\.garmin-queue-search|\.garmin-search-results/,
    'the removed queue search must not leave dead styles');
  assert.match(STYLES, /\.garmin-send-btn \{/);
  assert.match(STYLES, /\.garmin-queue-list \{/);
  assert.match(STYLES, /\.garmin-queue-title \{/);
});

test('optional metadata failure still publishes the compatible v3 queue', async () => {
  const calls = [];
  const w = makeWorld({ fetchImpl: async (url, opts = {}) => {
    calls.push({url, opts});
    if (opts.body?.startsWith('v1')) throw new Error('offline');
    return {ok:true, status:200};
  }});
  w.addGarminQueueItem(SR_EPISODE);
  assert.equal(await w.publishGarminQueue(), 1);
  assert.match(calls[0].opts.body, /^v1\t/);
  assert.match(calls[1].opts.body, /^v3\t/);
  assert.equal(w.loadGarminQueue().length, 1);
});

test('missing durations are recovered without changing the existing queue', async () => {
  const calls = [];
  const w = makeWorld({ fetchImpl: async (url, opts = {}) => {
    calls.push({url, opts});
    if (url.startsWith('https://api.sr.se/')) {
      return {ok:true, json:async () => ({episode:{id:12345, listenpodfile:{duration:1800}}})};
    }
    return {ok:true,status:200};
  }});
  w.addGarminQueueItem({...SR_EPISODE, duration: null});
  assert.equal(await w.publishGarminQueue(), 1);
  const posts = calls.filter(c => c.opts.method === 'POST');
  assert.equal(posts[0].opts.body, 'v1\tsr:12345\t1800');
  assert.match(posts[1].opts.body, /^v3\t/);
  assert.equal(w.loadGarminQueue()[0].duration, 1800);
});

test('legacy watches see the v3 playlist after the metadata message on the existing topic', async () => {
  const w = makeWorld();
  w.addGarminQueueItem(SR_EPISODE);
  await w.publishGarminQueue();
  const raw = w.requests.map((req) => req.opts.body.replaceAll('\n', ' ')).join('\n') + '\n';
  const lines = raw.split('\n').filter(Boolean);
  assert.equal(lines.at(-2), 'v1\tsr:12345\t1800');
  assert.match(lines.at(-1), /^v3\tsr\t12345\t/);
  assert.equal(lines.at(-1), w.buildGarminRelayPayload(w.loadGarminQueue()));
});

test('duration lookup never restores a phone episode removed during the lookup', async () => {
  let started;
  let finish;
  const posts = [];
  const waiting = new Promise(resolve => { finish = resolve; });
  const began = new Promise(resolve => { started = resolve; });
  const w = makeWorld({ fetchImpl: async (url, opts = {}) => {
    if (url.startsWith('https://api.sr.se/')) {
      started();
      await waiting;
      return {ok:true, json:async () => ({episode:{id:12345, listenpodfile:{duration:1800}}})};
    }
    if (opts.method === 'POST') posts.push(opts.body);
    return {ok:true,status:200};
  }});
  w.addGarminQueueItem({...SR_EPISODE, duration:null});
  const publishing = w.publishGarminQueue();
  await began;
  w.removeGarminQueueItem('sr', 12345);
  finish();
  await publishing;
  assert.equal(w.loadGarminQueue().length, 0);
  assert.deepEqual(posts, ['v1', 'v3'], 'publish the current empty queue, not the stale snapshot');
});

test('wrong or unavailable duration metadata never invents a progress percentage', async () => {
  const calls = [];
  const w = makeWorld({ fetchImpl: async (url, opts = {}) => {
    calls.push({url, opts});
    if (url.startsWith('https://api.sr.se/')) {
      return {ok:true, json:async () => ({episode:{id:999, listenpodfile:{duration:1800}}})};
    }
    return {ok:true,status:200};
  }});
  w.addGarminQueueItem({...SR_EPISODE, duration:null});
  await w.publishGarminQueue();
  const posts = calls.filter(c => c.opts.method === 'POST');
  assert.equal(posts[0].opts.body, 'v1\tsr:12345\t0');
  assert.match(posts[1].opts.body, /^v3\t/);
  assert.equal(w.loadGarminQueue()[0].duration, null);
});

test('missing iTunes duration is recovered only for the matching episode', async () => {
  const calls = [];
  const w = makeWorld({ fetchImpl: async (url, opts = {}) => {
    calls.push({url, opts});
    if (url.startsWith('https://itunes.apple.com/')) {
      return {ok:true, json:async () => ({results:[
        {trackId: 111, trackTimeMillis: 1000},
        {trackId: 98765, trackTimeMillis: 2400000},
      ]})};
    }
    return {ok:true,status:200};
  }});
  w.addGarminQueueItem({...IT_EPISODE, duration:null});
  await w.publishGarminQueue();
  const posts = calls.filter(c => c.opts.method === 'POST');
  assert.equal(posts[0].opts.body, 'v1\titunes:98765\t2400');
  assert.equal(w.loadGarminQueue()[0].duration, 2400);
});

test('missing duration lookups are bounded and retry later instead of on every publish', async () => {
  let lookups = 0;
  const w = makeWorld({ fetchImpl: async (url, opts = {}) => {
    if (url.startsWith('https://api.sr.se/')) { lookups++; return {ok:false,status:404}; }
    return {ok:true,status:200};
  }});
  w.addGarminQueueItem({...SR_EPISODE, duration:null});
  await w.publishGarminQueue();
  await w.publishGarminQueue();
  assert.equal(lookups, 1);
  assert.equal(w.loadGarminQueue()[0].duration, null);
});

test('WS243: the Podcastuppdatering rows carry the watch icon, left of the save bookmark', () => {
  // OWNER, 2026-12-29, with a screenshot of the Podcastuppdatering card:
  // "add the watch icon again left of the save button to add to playlist".
  // The row already has save + ⓘ; the watch is the third control and its
  // POSITION (immediately left of save) is the request.
  const row = grab('buildFreshnessList');
  assert.match(row, /buildGarminEpisodeButton\(\{/,
    'the freshness row must build the watch button');
  assert.match(row, /episodeId: ep\.id/,
    'the watch must queue the row\'s newest episode, the same one save and ⓘ describe');
  assert.match(row, /audioUrl,/,
    'the queued item must carry the episode audio URL, or the watch has nothing to download');
  assert.match(row, /const garminBtn = audioUrl \? buildGarminEpisodeButton/,
    'a row with no audio URL gets no watch button (nothing the watch could download)');
  const watchAt = row.indexOf('row.appendChild(garminBtn)');
  const saveAt = row.indexOf('row.appendChild(buildEpisodeBookmarkButton(');
  assert.notEqual(watchAt, -1, 'the row must append the watch button');
  assert.ok(saveAt !== -1 && watchAt < saveAt,
    'the watch icon must sit LEFT of the save bookmark (watch · save · ⓘ)');
  // The header's 44px watch box would grow the row; the row-scoped rule
  // sizes it like the bookmark it sits beside and keeps margin-block -5px,
  // so the row height is unchanged (measured 59.95px before and after).
  assert.match(STYLES, /\.fresh-row \.garmin-episode-btn \{[^}]*width:\s*32px;[^}]*height:\s*32px;[^}]*margin-block:\s*-5px;/,
    'the row watch button must keep the row height unchanged');
  assert.match(STYLES, /\.fresh-row \.garmin-episode-btn\.active \{ color: var\(--accent\); \}/,
    'a queued episode must show the same active colour as the save bookmark');
});
