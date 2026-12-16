/**
 * WS234 — Garmin sync for the Forerunner 965.
 *
 * What the owner gets: a Connect IQ audio-content-provider app under garmin/
 * and a small static page (garmin.html) on the Min Radio site. The watch asks
 * Garmin Connect to open garmin.html in the phone web view; the page lets the
 * owner pick SR podcasts and redirects to http://localhost?sync=<ids>; Garmin
 * returns that value to the watch, and the watch downloads the latest episode
 * of each selected podcast directly from Sveriges Radio.
 *
 * The source-shape checks below guard the contract between those pieces (the
 * URL, the query parameter, the manifest type and the no-account design). The
 * page itself is exercised in the browser rig.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const HTML = read('garmin.html');
const MANIFEST = read('garmin/manifest.xml');
const CONSTANTS = read('garmin/source/Constants.mc');
const APP = read('garmin/source/MinRadioApp.mc');
const SYNC = read('garmin/source/SyncDelegate.mc');
const SYNC_VIEW = read('garmin/source/ConfigureSyncView.mc');
const BUILD = read('scripts/build-pages.mjs');

test('WS234: the watch app is an audio content provider for the Forerunner 965', () => {
  assert.match(MANIFEST, /type="audio-content-provider-app"/);
  assert.match(MANIFEST, /<iq:product id="fr965"\s*\/>/);
  assert.match(MANIFEST, /<iq:uses-permission id="Communications"\s*\/>/);
  assert.match(MANIFEST, /entry="MinRadioApp"/);
  assert.match(APP, /extends Application\.AudioContentProviderApp/);
  assert.match(APP, /function getContentDelegate\(/);
  assert.match(APP, /function getSyncDelegate\(/);
  assert.match(APP, /function getSyncConfigurationView\(/);
  assert.match(APP, /function getPlaybackConfigurationView\(/);
  assert.match(APP, /function getProviderIconInfo\(/);
});

test('WS234: watch and page agree on the sync URL, result URL and parameter', () => {
  const page = /const SYNC_PAGE_URL = "([^"]+)"/.exec(CONSTANTS)?.[1];
  const result = /const RESULT_URL = "([^"]+)"/.exec(CONSTANTS)?.[1];
  const param = /const SYNC_PARAM = "([^"]+)"/.exec(CONSTANTS)?.[1];
  assert.equal(page, 'https://danielomazarino.github.io/Min-SR-radio/garmin.html');
  assert.equal(result, 'http://localhost');
  assert.equal(param, 'sync');
  // The page redirects to exactly the URL the watch listens for. Assert the
  // JS expression (not just a comment mentioning the URL).
  assert.match(HTML, /'http:\/\/localhost\?sync='\s*\+\s*selected\.join\(','\)/,
    'garmin.html must build the redirect from resultUrl + ? + sync parameter + selected ids');
  assert.match(HTML, /programs\/index\?filter=program\.haspod&filtervalue=true&size=500&format=json/,
    'the page lists SR programmes that have podcasts');
  assert.match(HTML, /Skicka till klockan/);
  assert.match(HTML, /localStorage/);
});

test('WS234: sign-in uses the Garmin Connect web view and the OAuth callback', () => {
  assert.match(SYNC_VIEW, /Communications\.makeOAuthRequest\(\s*MinRadioConst\.SYNC_PAGE_URL/);
  assert.match(SYNC_VIEW, /MinRadioConst\.RESULT_URL/);
  assert.match(SYNC_VIEW, /Communications\.OAUTH_RESULT_TYPE_URL/);
  assert.match(SYNC_VIEW, /MinRadioConst\.SYNC_PARAM\s*=>\s*MinRadioConst\.SYNC_PARAM/);
  assert.match(APP, /Communications\.registerForOAuthMessages\(method\(:onOAuthMessage\)\)/);
  assert.match(APP, /function onOAuthMessage\(message as Communications\.OAuthMessage\)/);
  assert.match(APP, /MinRadioStore\.setSyncSpec\(spec\)/);
});

test('WS234: sync fetches directly from Sveriges Radio with no account system', () => {
  assert.match(SYNC, /MinRadioConst\.EPISODES_API/);
  assert.match(SYNC, /"programid" => programId/);
  assert.match(SYNC, /HTTP_RESPONSE_CONTENT_TYPE_JSON/);
  assert.match(SYNC, /HTTP_RESPONSE_CONTENT_TYPE_AUDIO/);
  assert.match(SYNC, /:mediaEncoding => encoding/);
  assert.match(SYNC, /Media\.ENCODING_MP3/);
  assert.match(SYNC, /Media\.ENCODING_M4A/);
  assert.match(SYNC, /Communications\.notifySyncProgress\(/);
  assert.match(SYNC, /Communications\.notifySyncComplete\(/);
  assert.match(SYNC, /contentRef\.getId\(\)/);
  // No login/account/token in the sync path.
  assert.ok(!/password|Authorization|Bearer|login/i.test(SYNC),
    'the watch sync must not depend on an account');
});

test('WS234: the build ships garmin.html with the site', () => {
  assert.match(BUILD, /const assets = \[[^\]]*'garmin\.html'/);
  assert.match(BUILD, /for \(const file of \[[^\]]*'garmin\.html'\]\) copyFile\(file\)/);
});
