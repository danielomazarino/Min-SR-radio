/**
 * WS234 — Garmin sync for the Forerunner 965 (queue relay).
 *
 * What the owner gets: a Connect IQ audio-content-provider app under garmin/.
 * The Min Radio app stores a persistent Garmin queue and publishes it as one
 * tab-separated line to a random ntfy.sh topic; the watch's SyncDelegate
 * reads the latest line from the same topic and downloads the latest episode
 * of every entry (SR API for SR entries, a direct URL for external podcasts).
 *
 * These source-shape checks guard the contract between app.js and the watch
 * sources. The app UI is exercised in the browser rig.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const APP_JS = read('app.js');
const MANIFEST = read('garmin/manifest.xml');
const CONSTANTS = read('garmin/source/Constants.mc');
const APP = read('garmin/source/MinRadioApp.mc');
const SYNC = read('garmin/source/SyncDelegate.mc');
const SYNC_VIEW = read('garmin/source/ConfigureSyncView.mc');
const CONTENT = read('garmin/source/ContentDelegate.mc');
const ITERATOR = read('garmin/source/ContentIterator.mc');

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
  assert.match(CONTENT, /extends Media\.ContentDelegate/);
  assert.match(ITERATOR, /extends Media\.ContentIterator/);
});

test('WS234: app and watch share the same relay topic and endpoint', () => {
  const topicApp = /const GARMIN_RELAY_TOPIC = '([^']+)'/.exec(APP_JS)?.[1];
  const baseApp = /const GARMIN_RELAY_BASE = '([^']+)'/.exec(APP_JS)?.[1];
  const topicWatch = /const QUEUE_TOPIC = "([^"]+)"/.exec(CONSTANTS)?.[1];
  const baseWatch = /const RELAY_BASE = "([^"]+)"/.exec(CONSTANTS)?.[1];
  assert.equal(topicApp, topicWatch, 'the app publishes to the topic the watch reads');
  assert.equal(baseApp, baseWatch, 'both sides use the same relay host');
  assert.match(topicApp, /^minradio-garmin-[a-f0-9]{16,}$/);
  assert.equal(baseApp, 'https://ntfy.sh');
  // App publishes the v1 tab-separated line; watch reads /raw and splits on tab.
  assert.match(APP_JS, /const tokens = \['v1'\]/);
  assert.match(APP_JS, /tokens\.join\('\\t'\)/);
  assert.match(SYNC, /MinRadioConst\.RELAY_BASE \+ "\/" \+ MinRadioConst\.QUEUE_TOPIC \+ "\/raw"/);
  assert.match(SYNC, /splitBy\(payload, "\\t"\)/);
  assert.match(SYNC, /"poll" => 1, "since" => "all"/);
});

test('WS234: the watch reads the queue and downloads from Sveriges Radio without an account', () => {
  assert.match(SYNC, /HTTP_RESPONSE_CONTENT_TYPE_TEXT_PLAIN/);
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
  assert.match(SYNC, /"provider" => "itunes"/);
  // No login/account/token path on the watch or in the sync config view.
  assert.ok(!/registerForOAuthMessages|makeOAuthRequest|onOAuthMessage/.test(APP + SYNC_VIEW + SYNC),
    'the watch must not depend on an account or Garmin web login');
  assert.ok(!/password|Authorization|Bearer|login/i.test(SYNC));
});
