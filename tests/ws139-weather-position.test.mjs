/**
 * WS139 — the weather follows a move, and the tap always asks.
 *
 * OWNER, 2026-12-09: "yes fix that first and then investigate a permanent fix
 * that doesn't cause regression of the ipad issue. the idea is that the user
 * ideally only should have to approve gps use once at app use and then it should
 * update automatically every five minutes."
 *
 * WHAT THE USER-VISIBLE FAILURE WOULD BE
 *   1. A tap after a move keeps showing the old town, because the freshness
 *      shortcut returned before asking. MEASURED before the fix: tap after boot
 *      -> 0 location calls, weather requested at the saved coordinates.
 *   2. A move is silently dropped because the 5-minute tick re-stamped the
 *      reading and the watcher's fix arrived seconds later. MEASURED in a
 *      5.2-minute run: the watcher reported the new city and the header kept
 *      the old one.
 *
 * Both functions are EXECUTED from app.js with stubs and a canary (AGENTS.md
 * §7). The stubs stand in for the network and the DOM; the logic under test is
 * the shipped code.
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

function grab(name) {
  const src = stripComments(APP_JS);
  // AGENTS.md §7: `async function NAME(` must keep its `async`, or the extracted
  // body fails to compile on its own `await`.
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

const GOTHENBURG = { lat: 57.7089, lon: 11.9746 };
const STOCKHOLM = { lat: 59.3293, lon: 18.0686 }; // ~400 km: a real move
const NEARBY = { lat: 57.7089 + 0.005, lon: 11.9746 }; // ~0.5 km: GPS jitter

// refreshWeather, with the module state and the network supplied as stubs.
function loadRefreshHarness({ lastFetched }) {
  const canary = { fetches: [], paints: 0 };
  const factory = new Function(
    'fetchWeather', 'fetchPlace', 'readWeatherCache', 'writeWeatherCache',
    'renderWeatherChip', 'canary', `
    let weatherBusy = false;
    let lastFetched = ${JSON.stringify(lastFetched)};
    let lastPainted = null;
    const WEATHER_MIN_MOVE_KM = 3;
    const WEATHER_MIN_INTERVAL_MS = 5 * 60 * 1000;
    ${grab('distanceKm')}
    ${grab('refreshWeather')}
    return {
      call(pos, opts) { return refreshWeather(pos, opts); },
      canary,
    };
  `);
  const fetchWeather = async (lat, lon) => { canary.fetches.push({ lat, lon }); return { temp: 1, code: 0 }; };
  const fetchPlace = async () => 'Testort';
  const readWeatherCache = () => null;
  const writeWeatherCache = () => {};
  const renderWeatherChip = () => { canary.paints += 1; };
  return factory(fetchWeather, fetchPlace, readWeatherCache, writeWeatherCache, renderWeatherChip, canary);
}

test('CANARY: the harness executes refreshWeather from app.js', async () => {
  const h = loadRefreshHarness({ lastFetched: { ...GOTHENBURG, at: Date.now(), hasPos: true } });
  await h.call(STOCKHOLM, { force: true });
  assert.ok(h.canary.fetches.length > 0, 'canary: refreshWeather never ran');
});

test('a watcher fix for a real move is NOT dropped by the five-minute gate', async () => {
  // The tick refreshed one second ago; the watcher now reports another city.
  const h = loadRefreshHarness({ lastFetched: { ...GOTHENBURG, at: Date.now() - 1000, hasPos: true } });
  const status = await h.call(STOCKHOLM, { moved: true });
  assert.equal(status, 'ok');
  assert.deepEqual(h.canary.fetches, [{ lat: STOCKHOLM.lat, lon: STOCKHOLM.lon }],
    'the header must follow the move immediately');
});

test('the same fix WITHOUT `moved` is still gated — the anti-storm property stands', async () => {
  const h = loadRefreshHarness({ lastFetched: { ...GOTHENBURG, at: Date.now() - 1000, hasPos: true } });
  assert.equal(await h.call(STOCKHOLM), 'too-soon');
  assert.equal(h.canary.fetches.length, 0, 'the periodic path must keep its time gate');
});

test('a watcher wobble under 3 km still spends nothing', async () => {
  const h = loadRefreshHarness({ lastFetched: { ...GOTHENBURG, at: Date.now() - 60_000, hasPos: true } });
  assert.equal(await h.call(NEARBY, { moved: true }), 'not-moved-enough');
  assert.equal(h.canary.fetches.length, 0, 'GPS jitter must not cost a request');
});

// refreshWeatherNow, with the cache and the fix supplied as stubs.
function loadTapHarness({ cache }) {
  const canary = { located: 0, refreshes: [], asked: 0 };
  const factory = new Function(
    'readWeatherCache', 'locate', 'refreshWeather', 'markAskedForLocation',
    'markWeatherRetry', 'fetchWeatherByPlace', 'writeWeatherCache',
    'renderWeatherChip', 'explainNoLocation', 'canary', `
    let lastPainted = null;
    ${grab('refreshWeatherNow')}
    return { tap() { return refreshWeatherNow(); }, canary };
  `);
  const readWeatherCache = () => cache;
  const locate = async () => { canary.located += 1; return { lat: STOCKHOLM.lat, lon: STOCKHOLM.lon }; };
  const refreshWeather = async (pos, opts) => { canary.refreshes.push({ pos, opts }); return 'ok'; };
  const markAskedForLocation = () => { canary.asked += 1; };
  const noop = () => {};
  return factory(readWeatherCache, locate, refreshWeather, markAskedForLocation,
    noop, async () => null, noop, noop, noop, canary);
}

test('a tap ALWAYS asks for a fresh fix, even when the reading is seconds old', async () => {
  const fresh = { temp: 9, code: 3, place: 'Göteborg', at: Date.now(), lat: GOTHENBURG.lat, lon: GOTHENBURG.lon };
  const h = loadTapHarness({ cache: fresh });
  await h.tap();
  assert.equal(h.canary.located, 1, 'the tap must consult the position, not the cache');
  assert.deepEqual(h.canary.refreshes[0].pos, STOCKHOLM,
    'the refresh must use the fix, not the saved coordinates');
  assert.equal(h.canary.refreshes[0].opts.force, true);
});

test('a failed fix still refreshes from the saved coordinates', async () => {
  const fresh = { temp: 9, code: 3, place: 'Göteborg', at: Date.now(), lat: GOTHENBURG.lat, lon: GOTHENBURG.lon };
  const h = loadTapHarness({ cache: fresh });
  // Replace the fix with a failure by driving the same function with a null fix.
  h.canary.refreshes.length = 0;
  const factory = new Function(
    'readWeatherCache', 'locate', 'refreshWeather', 'markAskedForLocation',
    'markWeatherRetry', 'fetchWeatherByPlace', 'writeWeatherCache',
    'renderWeatherChip', 'explainNoLocation', `
    let lastPainted = null;
    ${grab('refreshWeatherNow')}
    return { tap() { return refreshWeatherNow(); } };
  `);
  const calls = [];
  const refreshWeather = async (pos) => { calls.push(pos); return 'ok'; };
  await factory(() => fresh, async () => null, refreshWeather, () => {}, () => {},
    async () => null, () => {}, () => {}, () => {}).tap();
  assert.deepEqual(calls, [{ lat: GOTHENBURG.lat, lon: GOTHENBURG.lon }],
    'a dead GPS must fall back to the last known coordinates');
});

test('one watcher per app use, and none on the 5-minute tick', () => {
  const init = grab('initWeather'); // comments are already stripped
  const from = init.indexOf('if (hasAskedForLocation())');
  const to = init.indexOf('refreshWeatherSmart({ force: true })', from);
  assert.ok(from !== -1 && to > from, 'the already-asked branch must exist');
  const branch = init.slice(from, to);
  assert.match(branch, /startWeatherWatch\(\);/,
    'a launch that has already asked must still start ONE watcher');
  // WS139b: the FIRST ask must make one call too, or iOS shows two dialogs.
  const firstAsk = init.slice(init.indexOf('markAskedForLocation()', to));
  assert.equal((firstAsk.match(/startWeatherWatch\(\)/g) || []).length, 1,
    'the first ask starts the same single watcher');
  assert.doesNotMatch(firstAsk, /locate\(/,
    'and makes no second geolocation call');
  const smart = grab('refreshWeatherSmart');
  assert.ok(!/locate\(/.test(smart),
    'the automatic refresh must never make a location call (the iPad freeze)');
  // The tick and the foreground handler both go through the smart rule.
  const tick = APP_JS.slice(APP_JS.indexOf('}, WEATHER_REFRESH_MS);') - 400);
  assert.match(tick, /refreshWeatherSmart\(\)/);
});
