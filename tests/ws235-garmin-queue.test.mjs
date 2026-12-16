/**
 * WS235 — the Garmin queue in the Min Radio app.
 *
 * OWNER: "i need all podcasts we have in the app searchable, and a garmin
 * watch icon on the cards for podcasts ... pressing on the watch icon should
 * open a card with the playlist queue pods and include the Skicka till klockan
 * button ... the queue should be growing and be cached until the user sends to
 * the watch ... remove ... simple by swiping preferably."
 *
 * Source-shape checks for the app side: persistent queue, watch icon on both
 * podcast cards, the queue card with search + send + swipe removal, and the
 * payload encoder. The UI itself is driven in the browser rig.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

test('WS235: the Garmin queue is persisted in localStorage, capped and deduplicated', () => {
  assert.match(APP, /const GARMIN_QUEUE_KEY = 'minradio\.garmin\.queue\.v1'/);
  assert.match(APP, /const GARMIN_QUEUE_MAX = 12/);
  assert.match(APP, /function loadGarminQueue\(\)/);
  assert.match(APP, /function saveGarminQueue\(list\)/);
  assert.match(APP, /localStorage\.setItem\(GARMIN_QUEUE_KEY/);
  assert.match(APP, /localStorage\.getItem\(GARMIN_QUEUE_KEY\)/);
  // Duplicate guard by provider+id, and the cap refuses a 13th.
  assert.match(APP, /function garminQueueHas\(provider, id\)/);
  assert.match(APP, /if \(list\.length >= GARMIN_QUEUE_MAX\) return false;/);
});

test('WS235: the watch icon sits on both podcast cards and opens the queue card', () => {
  assert.match(APP, /function buildGarminWatchButton\(pod\)/);
  assert.match(APP, /class: 'pod-share-btn pod-garmin-btn'/);
  assert.match(APP, /'aria-label': 'Lägg till i Garmin-kön'/);
  // Both the SR podcast card and the external podcast card add it.
  assert.equal((APP.match(/addHeaderControl\(header, buildGarminWatchButton\(pod\)\)/g) || []).length, 2,
    'the watch icon must be on the SR podcast card and the external podcast card');
  // The click adds the podcast to the queue and opens the queue card.
  assert.match(APP, /addGarminQueueItem\(item\)/);
  assert.match(APP, /openGarminQueueCard\(\)/);
});

test('WS235: the queue card searches all SR podcasts and external iTunes podcasts', () => {
  assert.match(APP, /function openGarminQueueCard\(\)/);
  assert.match(APP, /title: 'Garmin-kö'/);
  assert.match(APP, /text: 'Skicka till klockan'/);
  assert.match(APP, /const all = await fetchPodcasts\(\)/);
  assert.match(APP, /extSearch\(q\)/);
  // Results can be added to the queue; the same search result toggles out.
  assert.match(APP, /addGarminQueueItem\(\{ provider, id: item\.id, name: item\.name/);
  assert.match(APP, /removeGarminQueueItem\(provider, item\.id\)/);
});

test('WS235: queue rows can be removed by swiping, with an undo and a button', () => {
  assert.match(APP, /function enableGarminQueueSwipe\(container, onRemove\)/);
  assert.match(APP, /class: 'selected-item garmin-queue-row'/);
  assert.match(APP, /class: 'swipe-reveal'/);
  assert.match(APP, /onRemove\(st\.row\.dataset\.provider \|\| 'sr', st\.row\.dataset\.id \|\| ''\)/);
  assert.match(APP, /selected-btn-remove/);
  assert.match(APP, /showUndoToast\(tr\('Borttaget från Garmin-kön'\)/);
});

test('WS235: Skicka till klockan publishes the queue to the relay and clears it on success', () => {
  assert.match(APP, /async function buildGarminRelayPayload\(list\)/);
  assert.match(APP, /const tokens = \['v1'\]/);
  assert.match(APP, /tokens\.push\('sr'\)/);
  assert.match(APP, /tokens\.push\('it'\)/);
  assert.match(APP, /tokens\.join\('\\t'\)/);
  assert.match(APP, /method: 'POST'/);
  assert.match(APP, /body: payload/);
  assert.match(APP, /saveGarminQueue\(\[\]\)/);
  assert.match(APP, /Kön skickad till klockan – starta synken på klockan\./);
  assert.match(APP, /Kunde inte skicka kön\. Försök igen\./);
  // The queue is only cleared after a successful response.
  assert.match(APP, /if \(!res\.ok\) throw new Error\(String\(res\.status\)\);\s+saveGarminQueue\(\[\]\)/);
});

test('WS235: the queue card and icon styles exist', () => {
  assert.match(STYLES, /\.pod-garmin-btn \{/);
  assert.match(STYLES, /\.garmin-send-btn \{/);
  assert.match(STYLES, /\.garmin-queue-list \{/);
});
