/**
 * WS234 — Garmin sync for the Forerunner 965 (episode playlist relay).
 *
 * What the owner gets: a Connect IQ audio-content-provider app under garmin/.
 * The Min Radio app publishes its current episode playlist as one tab-separated
 * snapshot line (v3) to a random topic on a public ntfy relay; the watch's SyncDelegate reads the
 * latest line and mirrors the playlist directly (downloads each selected
 * episode's audio URL, deletes episodes removed from the playlist).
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
const STORE = read('garmin/source/Store.mc');
const ITERATOR = read('garmin/source/ContentIterator.mc');
const SYNC_VIEW = read('garmin/source/ConfigureSyncView.mc');
const CONTENT = read('garmin/source/ContentDelegate.mc');
const PLAYBACK = read('garmin/source/ConfigurePlaybackView.mc');

test('WS234: the watch app is an audio content provider for the Forerunner 965', () => {
  assert.match(MANIFEST, /type="audio-content-provider-app"/);
  assert.match(MANIFEST, /<iq:product id="fr965"\s*\/>/);
  assert.match(MANIFEST, /<iq:uses-permission id="Communications"\s*\/>/);
  assert.match(MANIFEST, /entry="MinRadioApp"/);
  // WS239: the package covers the modern audio-provider models (API 5.0–6.0),
  // checks from the same family as fr965 to the latest API-level devices, and
  // keeps the API 4.2.4 minimum required by the skip-interval controls.
  assert.match(MANIFEST, /version="1\.13\.2"/);
  assert.match(MANIFEST, /minApiLevel="4\.2\.4"/);
  assert.equal((MANIFEST.match(/<iq:product id=/g) || []).length, 61,
    'all compatible modern audio-provider product IDs are listed');
  for (const p of ['fr965', 'fr970', 'fenix9pro47mm', 'venu2', 'venux1']) {
    assert.match(MANIFEST, new RegExp(`<iq:product id="${p}"\\s*/>`), `${p} must be in the package`);
  }
  assert.ok(!/<iq:product id="fr245m"/.test(MANIFEST),
    'older API 3.x watches are excluded by the API 4.2.4 feature requirement');
  assert.match(APP, /extends Application\.AudioContentProviderApp/);
  assert.match(APP, /function getContentDelegate\(/);
  assert.match(APP, /function getSyncDelegate\(/);
  assert.match(APP, /function getSyncConfigurationView\(/);
  assert.match(APP, /function getPlaybackConfigurationView\(/);
  assert.match(APP, /function getProviderIconInfo\(/);
  assert.match(CONTENT, /extends Media\.ContentDelegate/);
  assert.match(ITERATOR, /extends Media\.ContentIterator/);
});

test('WS234: watch config views wire their input delegates so Back and Menu work', () => {
  // SUPERSEDED in 1.6: the initial playback view is a refreshed Menu2, not a
  // wrapper View with a BehaviorDelegate; Back is handled by ConfigurePlaybackDelegate.
  assert.match(APP, /return \[new PlaybackMenu\(\), new ConfigurePlaybackDelegate\(\)\]/);
  assert.match(APP, /return \[new ConfigureSyncView\(\), new ConfigureSyncDelegate\(\)\]/);
  assert.match(PLAYBACK, /class PlaybackMenu extends WatchUi\.Menu2/);
  assert.match(PLAYBACK, /function onShow\(\) as Void/);
  assert.match(PLAYBACK, /function onBack\(\) as Void/);
  assert.match(PLAYBACK, /Communications\.startSync\(\)/);
  assert.match(SYNC_VIEW, /class ConfigureSyncDelegate extends WatchUi\.BehaviorDelegate/);
  assert.match(SYNC_VIEW, /function onBack\(\) as Boolean/);
  // Callbacks passed with method(:...) must be public; a private symbol is not
  // found by the indirect callback lookup and crashes the watch at sync start.
  assert.ok(!/private function onQueueResponse/.test(SYNC));
  assert.ok(!/private function onAudio/.test(SYNC));
});

test('WS234: the watch app uses the Min Radio PWA logo at the Forerunner 965 icon size', () => {
  const drawables = read('garmin/resources/drawables/drawables.xml');
  const logo = fs.readFileSync(path.join(ROOT, 'garmin/resources/drawables/logo.png'));
  assert.equal(logo.slice(1, 4).toString(), 'PNG');
  assert.equal(logo.readUInt32BE(16), 65, 'Forerunner 965 launcher icons are 65x65');
  assert.equal(logo.readUInt32BE(20), 65, 'Forerunner 965 launcher icons are 65x65');
  assert.match(MANIFEST, /launcherIcon="@Drawables\.LauncherIcon"/);
  assert.match(drawables, /<bitmap id="LauncherIcon" filename="logo\.png"/);
  assert.match(drawables, /<bitmap id="Logo" filename="logo\.png"/);
  assert.match(APP, /Rez\.Drawables\.Logo/);
});

test('WS234: app and watch share the same relay topic and v3 episode payload', () => {
  const topicApp = /const GARMIN_RELAY_TOPIC = '([^']+)'/.exec(APP_JS)?.[1];
  const baseApp = /const GARMIN_RELAY_BASE = '([^']+)'/.exec(APP_JS)?.[1];
  const topicWatch = /const QUEUE_TOPIC = "([^"]+)"/.exec(CONSTANTS)?.[1];
  const baseWatch = /const RELAY_BASE = "([^"]+)"/.exec(CONSTANTS)?.[1];
  assert.equal(topicApp, topicWatch, 'the app publishes to the topic the watch reads');
  assert.equal(baseApp, baseWatch, 'both sides use the same relay host');
  assert.match(topicApp, /^minradio-garmin-[a-f0-9]{16,}$/);
  assert.equal(baseApp, 'https://ntfy.envs.net');
  // App publishes the v3 tab-separated snapshot with artwork; watch parses v3.
  assert.match(APP_JS, /const tokens = \['v3'\]/);
  assert.match(APP_JS, /tokens\.join\('\\t'\)/);
  assert.match(APP_JS, /tokens\.push\(item\.provider === 'itunes' \? 'it' : 'sr'\)/);
  assert.match(APP_JS, /tokens\.push\(garminRelayField\(item\.episodeId, 40\)\)/);
  assert.match(APP_JS, /tokens\.push\(garminRelayField\(item\.audioUrl, 900\)\)/);
  assert.match(APP_JS, /tokens\.push\(garminRelayField\(item\.artwork \|\| '-', 900\)\)/);
  assert.match(SYNC, /MinRadioConst\.RELAY_BASE \+ "\/" \+ MinRadioConst\.QUEUE_TOPIC \+ "\/raw"/);
  assert.match(SYNC, /splitBy\(payload, "\\t"\)/);
  assert.match(SYNC, /"poll" => 1, "since" => "all"/);
  assert.match(SYNC, /\.equals\("v3"\)/);
  assert.match(SYNC, /"provider" => provider/);
  assert.match(SYNC, /"key" => provider \+ ":" \+ episodeId/);
  assert.match(SYNC, /"audioUrl" => audioUrl/);
  assert.match(SYNC, /var stride = isV3 \? 7 : 6/);
  assert.match(SYNC, /i \+= stride/);
  assert.match(SYNC, /"artworkUrl" => artworkUrl/);
  assert.match(SYNC, /version\.equals\("v2"\)/, 'the watch still accepts an older v2 snapshot without artwork');
});

test('WS234: the watch downloads the selected episode directly, not the latest of a show', () => {
  assert.match(SYNC, /HTTP_RESPONSE_CONTENT_TYPE_TEXT_PLAIN/);
  assert.match(SYNC, /startAudio\(entry\["audioUrl"\]\.toString\(\), encoding, pending\)/);
  assert.match(SYNC, /HTTP_RESPONSE_CONTENT_TYPE_AUDIO/);
  assert.match(SYNC, /:mediaEncoding => encoding/);
  assert.match(SYNC, /Media\.ENCODING_MP3/);
  assert.match(SYNC, /Media\.ENCODING_M4A/);
  assert.match(SYNC, /Communications\.notifySyncProgress\(/);
  assert.match(SYNC, /Communications\.notifySyncComplete\(/);
  assert.match(SYNC, /contentRef\.getId\(\)/);
  assert.match(SYNC, /MinRadioStore\.setDownload\(ctx\["key"\]\.toString\(\), info\)/);
  // No "latest episode" resolution remains on the watch.
  assert.doesNotMatch(SYNC, /EPISODES_API/);
  assert.doesNotMatch(SYNC, /programid/);
  assert.doesNotMatch(SYNC, /onEpisodes/);
  // No login/account/token path on the watch or in the sync config view.
  assert.ok(!/registerForOAuthMessages|makeOAuthRequest|onOAuthMessage/.test(APP + SYNC_VIEW + SYNC),
    'the watch must not depend on an account or Garmin web login');
  assert.ok(!/password|Authorization|Bearer|login/i.test(SYNC));
});

test('WS234: the watch mirrors deletions and plays the playlist in queue order', () => {
  // Empty v3 snapshot is valid and removes all downloads.
  assert.match(SYNC, /if \(mQueue\.size\(\) == 0\) \{\s*cleanup\(\);/);
  // Cleanup deletes cached episodes whose key is no longer in the playlist.
  assert.match(SYNC, /if \(active\.indexOf\(key\) == -1\)/);
  // SUPERSEDED in 1.5: ref ids are normalised to strings before any ContentRef
  // lookup or cleanup, so legacy numeric ids do not throw.
  assert.match(SYNC, /Media\.deleteCachedItem\(new Media\.ContentRef\(info\["refId"\]\.toString\(\), Media\.CONTENT_TYPE_AUDIO\)\)/);
  assert.match(SYNC, /downloads\.remove\(keys\[i\]\)/);
  assert.match(SYNC, /MinRadioStore\.setQueueOrder\(active\)/);
  // Store and iterator use episode keys/order.
  assert.match(STORE, /const KEY_QUEUE_ORDER = "queueOrder"/);
  assert.match(STORE, /function getQueueOrder\(\)/);
  assert.match(STORE, /function setQueueOrder\(keys as Array\)/);
  assert.doesNotMatch(STORE, /syncSpec|getSyncIds/);
  assert.match(ITERATOR, /MinRadioStore\.getVisibleQueueRefIds\(\)/);
  assert.match(CONTENT, /function resetContentIterator\(\)/);
  assert.match(CONTENT, /mIterator = new ContentIterator\(null\)/);
  assert.match(PLAYBACK, /MinRadioStore\.getVisibleQueueRefIds\(\)/);
  assert.match(PLAYBACK, /refs\[\(selected \+ i\) % refs\.size\(\)\]/);
  assert.match(ITERATOR, /profile\.skipPreviousThreshold = 4/);
  // Only the two seek buttons receive custom artwork.
  assert.match(STORE, /function getSkipInterval\(\)/);
  assert.match(STORE, /function setSkipInterval\(seconds as Number\)/);
  assert.match(read('garmin/source/SkipButton.mc'), /extends Media\.SystemButton/);
  assert.match(ITERATOR, /Media\.PLAYBACK_CONTROL_SKIP_FORWARD/);
  assert.match(ITERATOR, /Media\.PLAYBACK_CONTROL_SKIP_BACKWARD/);
  assert.match(ITERATOR, /profile\.skipForwardTimeDelta = delta/);
  assert.match(ITERATOR, /profile\.skipBackwardTimeDelta = delta/);
  assert.match(PLAYBACK, /Skip interval/);
  assert.match(PLAYBACK, /class ConfigureSkipDelegate extends WatchUi\.Menu2InputDelegate/);
  // Native player owns pause/resume; WS242 adds position persistence on the
  // same callback. Artwork still follows START/RESUME, and the app never
  // calls stopPlayback/startPlayback itself.
  assert.match(CONTENT, /function onSong\(/);
  assert.match(CONTENT, /if \(songEvent == Media\.SONG_EVENT_START\) \{\s*showArtwork\(contentRefId\);/);
  assert.match(CONTENT, /if \(songEvent == Media\.SONG_EVENT_RESUME\) \{\s*showArtwork\(contentRefId\);/);
  assert.doesNotMatch(CONTENT, /stopPlayback|startPlayback/);
  // A failed download is counted and does not stop the rest of the sync.
  assert.match(SYNC, /mFailed\+\+;\s*advance\(\);/);
  assert.match(SYNC, /Some episodes could not be downloaded/);
  assert.match(SYNC, /Communications\.makeImageRequest\(/);
  assert.match(SYNC, /MinRadioStore\.getArtwork\(existing\["refId"\]\) == null/);
  assert.match(SYNC, /MinRadioStore\.deleteArtwork\(info\["refId"\]\)/);
  assert.match(CONTENT, /Media\.setAlbumArt\(MinRadioStore\.getArtworkBitmap\(contentRefId\)\)/);
  assert.match(STORE, /function getArtworkBitmap\(refId as Object\)/);
  // The Sync menu item is in the refreshed PlaybackMenu.
  assert.match(PLAYBACK, /Communications\.startSync\(\)/);
});

test('WS236+237: Garmin menu refreshes counts, groups items, and attaches artwork', () => {
  const manifest = read('garmin/manifest.xml');
  assert.match(manifest, /id="a6d6bf8208aa455685727ca835136fc8"/);
  assert.match(manifest, /version="1\.13\.2"/);

  const menuClass = /class PlaybackMenu extends WatchUi\.Menu2[\s\S]*?class ConfigurePlaybackDelegate/.exec(PLAYBACK)?.[0] || '';
  assert.match(menuClass, /function onShow\(\) as Void \{[\s\S]*?deleteItem\(0\)[\s\S]*?fill\(\);[\s\S]*?Menu2\.onShow\(\);/);
  assert.match(menuClass, /var downloads = MinRadioStore\.getDownloads\(\);/);
  assert.match(menuClass, /add\(new WatchUi\.MenuItem\("Playlist", countLabel, "playlist", null\)\)/);
  assert.match(menuClass, /add\(new WatchUi\.MenuItem\("Settings", "Skip interval", "settings", null\)\)/);
  assert.match(menuClass, /add\(new WatchUi\.MenuItem\("Sync", "Get playlist from phone", "sync", null\)\)/);
  assert.match(PLAYBACK, /if \(key\.equals\("playlist"\)\) \{\s*pushPlaylistMenu\(\);/);
  assert.match(PLAYBACK, /else if \(key\.equals\("settings"\)\) \{\s*pushSettingsMenu\(\);/);
  assert.match(PLAYBACK, /else if \(key\.equals\("sync"\)\) \{\s*Communications\.startSync\(\);/);

  // The custom playlist draws cached thumbnails and uses a fallback.
  assert.match(PLAYBACK, /new WatchUi\.CustomMenu\(/);
  assert.match(PLAYBACK, /class PlaylistArtworkItem extends WatchUi\.CustomMenuItem/);
  assert.match(PLAYBACK, /MinRadioStore\.getArtworkBitmap\(mEpisodeRef\)/);
  assert.match(PLAYBACK, /if \(!drawn\) \{[\s\S]*?dc\.fillRectangle\(/);
  assert.match(PLAYBACK, /new WatchUi\.MenuItem\("About", "Version 1\.13\.2", "about", null\)/);
  assert.match(PLAYBACK, /key\.equals\("about"\)/);
  assert.match(PLAYBACK, /class ConfigurePlaylistDelegate extends WatchUi\.Menu2InputDelegate/);
  const settingsMenu = /private function pushSettingsMenu\(\)[\s\S]*?WatchUi\.pushView\(menu, new ConfigureSettingsDelegate\(skipItem, completedItem\)/.exec(PLAYBACK)?.[0] || '';
  assert.match(settingsMenu, /new WatchUi\.Menu2\(\{:title => "Settings"\}\)/);
  assert.match(settingsMenu, /new WatchUi\.MenuItem\("Skip interval", current\.toString\(\) \+ " s", "skip", null\)/);
});

test('WS237: playback passes the chosen ref and returns plain cached content', () => {
  // The selected episode ref goes through Media.startPlayback(ref) into
  // getContentDelegate(args), not through a null argument.
  assert.match(APP, /var startRef = args instanceof String \? args\.toString\(\) : null;/);
  assert.match(APP, /return new ContentDelegate\(startRef\);/);
  assert.match(CONTENT, /function initialize\(startRef as String or Null\)/);
  assert.match(CONTENT, /mIterator = new ContentIterator\(startRef\)/);
  assert.match(ITERATOR, /function initialize\(startRef as String or Null\)/);
  assert.match(ITERATOR, /mPlaylist\[i\]\.toString\(\)\.equals\(startRef\)/);
  assert.match(PLAYBACK, /Media\.startPlayback\(list\[0\]\.toString\(\)\);/);
  assert.match(PLAYBACK, /Media\.startPlayback\(refs\[selected\]\.toString\(\)\);/);
  assert.match(PLAYBACK, /Media\.startPlayback\(key\);/);
  const playlistDelegate = /class ConfigurePlaylistDelegate[\s\S]*?class ConfigureSettingsDelegate/.exec(PLAYBACK)?.[0] || '';
  assert.doesNotMatch(playlistDelegate, /WatchUi\.popView\([\s\S]*?Media\.startPlayback/,
    'do not pop the playlist submenu before starting playback');
  // SUPERSEDED in 1.7: return the cached Content directly, as the working
  // Garmin podcast providers do for start-at-zero playback. WS239 applies
  // episode metadata from the download record before returning it.
  assert.match(ITERATOR, /var content = contentFromCached\(refId, info\);/);
  assert.match(ITERATOR, /applyInfo\(content, info\);/);
  assert.match(ITERATOR, /private function applyInfo\(content as Media\.Content, info as Dictionary or Null\)/);
  assert.match(ITERATOR, /md\.title = title\.toString\(\);/);
  assert.match(ITERATOR, /md\.artist = program\.toString\(\);/);
  assert.match(ITERATOR, /content\.setMetadata\(md\);/);
  assert.match(ITERATOR, /profile\.playbackControls = \[\s*Media\.PLAYBACK_CONTROL_NEXT,\s*Media\.PLAYBACK_CONTROL_PREVIOUS,\s*new SkipButton\(Media\.PLAYBACK_CONTROL_SKIP_FORWARD, delta\),\s*new SkipButton\(Media\.PLAYBACK_CONTROL_SKIP_BACKWARD, delta\),/);
  assert.doesNotMatch(ITERATOR, /PLAYBACK_CONTROL_PLAYBACK/);
  // Artwork also applies as soon as the player asks for the current item.
  assert.match(ITERATOR, /private function applyArtwork\(content as Media\.Content\)/);
  assert.match(ITERATOR, /Media\.setAlbumArt\(MinRadioStore\.getArtworkBitmap\(ref\.getId\(\)\)\)/);
  assert.match(ITERATOR, /if \(content != null\) \{\s*applyArtwork\(content\);/);
});

test('WS238: 1.7 hardens audio and artwork downloads', () => {
  assert.match(SYNC, /MinRadioStore\.deleteArtwork\(oldRefId\)/);
  // Progress callback present and public; Garmin's -400-with-valid-data response accepted.
  assert.match(SYNC, /:fileDownloadProgressCallback => method\(:onAudioProgress\)/);
  assert.match(SYNC, /function onAudioProgress\(bytesTransferred as Number, fileSize as Number or Null\) as Void/);
  assert.ok(!/private function onAudioProgress/.test(SYNC), 'progress callback must be public');
  assert.match(SYNC, /var okCode = responseCode == 200 \|\| responseCode == -400;\s*if \(!okCode \|\| data == null/);
  assert.match(SYNC, /var okCode = responseCode == 200 \|\| responseCode == -400;\s*if \(okCode && data != null && mArtworkRef != null\)/);
});

test('WS236: picking a skip interval updates the Settings row immediately', () => {
  const skipDelegate = /class ConfigureSkipDelegate[\s\S]*$/.exec(PLAYBACK)?.[0] || '';
  assert.match(skipDelegate, /mSkipItem\.setSubLabel\(seconds\.toString\(\) \+ " s"\);/);
  assert.match(skipDelegate, /Media\.requestPlaybackProfileUpdate\(\);/);
  assert.match(skipDelegate, /WatchUi\.popView\(WatchUi\.SLIDE_IMMEDIATE\);/);
  // The Settings delegate passes the row through, so the update targets the
  // visible Settings item rather than rebuilding only on next open.
  assert.match(PLAYBACK, /new ConfigureSkipDelegate\(mSkipItem\)/);
  assert.match(PLAYBACK, /new ConfigureSettingsDelegate\(skipItem, completedItem\)/);
});

test('WS236: Garmin iterator resolves stale ref ids against cached audio', () => {
  // Sync stores audio ref ids as strings; older entries may still be numeric.
  assert.match(SYNC, /var refId = rawRefId\.toString\(\);/);
  assert.match(STORE, /var target = refId\.toString\(\);/);
  assert.match(STORE, /out\.add\(info\["refId"\]\.toString\(\)\);/);
  // Lookup is exception-safe, then scans cached audio by id/title.
  assert.match(ITERATOR, /try \{\s*var content = Media\.getCachedContentObj\(ref\);/);
  assert.match(ITERATOR, /catch \(e\) \{\s*\}/);
  assert.match(ITERATOR, /Media\.getContentRefIter\(\{:contentType => Media\.CONTENT_TYPE_AUDIO\}\)/);
  assert.match(ITERATOR, /cachedId\.toString\(\)\.equals\(refId\)/);
  assert.match(ITERATOR, /matchesInfo\(cached, info\)/);
  assert.match(ITERATOR, /if \(count == 1 && mPlaylist\.size\(\) == 1\) \{\s*return only;/);
  assert.match(ITERATOR, /var content = contentFromCached\(refId, info\);/);
  // Both actions still use the native skip operations.
  assert.match(ITERATOR, /Media\.PLAYBACK_CONTROL_SKIP_FORWARD/);
  assert.match(ITERATOR, /Media\.PLAYBACK_CONTROL_SKIP_BACKWARD/);
});

// ---------------------------------------------------------------------------
// WS242 — persistent episode resume and start-position hand-off.
// ---------------------------------------------------------------------------
test('WS242: persistent resume positions are stored and cleaned up', () => {
  assert.match(STORE, /const KEY_PLAYBACK_POSITIONS = "playbackPositions"/);
  assert.match(STORE, /function getPlaybackPositions\(\) as Dictionary/);
  assert.match(STORE, /function getPlaybackPosition\(refId as Object\) as Number/);
  assert.match(STORE, /function setPlaybackPosition\(refId as Object, seconds as Number\) as Void/);
  assert.match(STORE, /function clearPlaybackPosition\(refId as Object\) as Void/);
  assert.match(STORE, /positions\[refId\.toString\(\)\] = seconds\.toNumber\(\);/);
  assert.match(STORE, /Application\.Storage\.setValue\(KEY_PLAYBACK_POSITIONS, positions\);/);
  assert.match(SYNC, /MinRadioStore\.clearPlaybackPosition\(oldRefId\.toString\(\)\)/);
  assert.match(SYNC, /MinRadioStore\.clearPlaybackPosition\(info\["refId"\]\)/);
});

test('1.11: bookmarks follow real selections, including adjacent episodes', () => {
  assert.match(ITERATOR, /if \(startRef == null\) \{\s*startRef = MinRadioStore\.lastEpisode\(\)/);
  assert.match(ITERATOR, /function next\(\)[\s\S]*?adjacent\(1, true\)/);
  assert.match(ITERATOR, /function peekNext\(\)[\s\S]*?adjacent\(1, false\)/);
  assert.match(ITERATOR, /var content = contentAt\(i, true\)/);
  assert.match(ITERATOR, /if \(allowResume\) \{ saved = MinRadioStore\.getPlaybackPosition\(refId\); \}/);
  assert.match(ITERATOR, /var ref = content\.getContentRef\(\);[\s\S]*?new Media\.ActiveContent\(ref, md, saved\)/);
  assert.match(ITERATOR, /profile\.requirePlaybackNotification = true/);
});

// Run the actual onSong branches with simulated Garmin callbacks and storage.
// Translate the few Monkey C expressions in this method that differ from JS.
function watchEvents(initial) {
  const positions = new Map(initial);
  const store = {
    getPlaybackPosition: key => positions.get(key) || 0,
    setPlaybackPosition: (key, n) => n ? positions.set(key, n) : positions.delete(key),
    clearPlaybackPosition: key => positions.delete(key),
    rememberEpisode: key => { store.last = key; },
    setCompleted: (key, value) => { if (value) store.completed.add(key); else store.completed.delete(key); },
    completed: new Set(),
  };
  const body = CONTENT.split('function onSong(')[1].split('as Void {')[1]
    .split('\n    }')[0].replaceAll('.equals(refKey)', ' === refKey')
    .replace('playbackPosition instanceof Number', 'Number.isInteger(playbackPosition)')
    .replace('playbackPosition as Number', 'playbackPosition');
  const create = new Function('Media', 'MinRadioStore', 'showArtwork',
    'let mCompletedRef=null, mLastSavedRef=null, mLastSavedPos=-1; return function(contentRefId,songEvent,playbackPosition){' + body + '}');
  const send = create(new Proxy({}, {get: (_, name) => name}), store, () => {});
  return { positions, store, emit: (name, n, ref='a') => send(ref, 'SONG_EVENT_' + name, n) };
}

test('1.11: resume, backward seek and pause save the actual offset without adding the old bookmark', () => {
  const { emit, positions, store } = watchEvents([['a', 600]]);
  emit('START', 0);
  emit('RESUME', 0);
  assert.equal(positions.get('a'), 600);
  emit('SKIP_BACKWARD', 570);
  assert.equal(positions.get('a'), 570);
  emit('PAUSE', 572);
  emit('STOP', -1);
  assert.equal(positions.get('a'), 572);
  emit('START', 0, 'b');
  emit('PLAYBACK_NOTIFY', 10, 'b');
  assert.equal(store.last, 'b');
  assert.equal(positions.get('b'), 10);
  assert.equal(positions.get('a'), 572);
});

test('1.11: restart at zero and completion clear saved progress', () => {
  const { emit, positions } = watchEvents([['a', 100]]);
  emit('START', 0);
  emit('SKIP_BACKWARD', 0);
  assert.equal(positions.has('a'), false);
  emit('STOP', 38);
  assert.equal(positions.get('a'), 38);
  emit('COMPLETE', 45);
  emit('STOP', 45);
  assert.equal(positions.has('a'), false);
});

test('1.11: each seek interval has two distinct packaged icons', () => {
  const xml = read('garmin/resources/drawables/drawables.xml');
  const button = read('garmin/source/SkipButton.mc');
  const images = new Set();
  for (const direction of ['Forward', 'Back']) {
    for (const seconds of [15,30,45,60]) {
      const id = direction + seconds;
      assert.ok(button.includes('Rez.Drawables.' + id));
      assert.ok(xml.includes('id="' + id + '" filename="' + id + '.png"'));
      images.add(fs.readFileSync(path.join(ROOT, 'garmin/resources/drawables/' + id + '.png')).toString('base64'));
    }
  }
  assert.equal(images.size, 8);
});

test('private beta covers the FR965 and only declared device profiles', () => {
  const devices = read('garmin/beta-devices.txt').trim().split(/\s+/);
  assert.ok(devices.includes('fr965'));
  assert.equal(new Set(devices).size, devices.length);
  for (const id of devices) assert.ok(MANIFEST.includes(`<iq:product id="${id}"`));
});

test('1.13.2: About version matches the packaged manifest', () => {
  const version = MANIFEST.match(/version="(\d+\.\d+\.\d+)"/)?.[1];
  assert.ok(version);
  assert.ok(PLAYBACK.includes('"Version ' + version + '"'));
});

test('1.13.2: playback handoff uses the resolved audio reference and tolerates missing bookmarks', () => {
  const body = ITERATOR.split('private function contentAt(')[1]
    .split('as Media.Content or Null {')[1].split('\n    }')[0]
    .replace('mPlaylist.size()', 'mPlaylist.length');
  const resolvedRef = { id: 'real-cached-ref' };
  const cached = { getContentRef: () => resolvedRef, getMetadata: () => ({}) };
  const media = {
    ActiveContent: class { constructor(ref, metadata, saved) { Object.assign(this, {ref, saved}); } },
    ContentMetadata: class {},
  };
  const make = new Function('mPlaylist', 'MinRadioStore', 'contentFromCached', 'applyInfo', 'Media',
    'return function(index, allowResume) {' + body + '}');
  const makeHandler = store => make(['old-ref'], store, () => cached, () => {}, media);
  const store = { findDownloadByRefId: () => ({}), getPlaybackPosition: () => 42 };
  const resumed = makeHandler(store)(0, true);
  assert.equal(resumed.ref, resolvedRef);
  assert.equal(resumed.saved, 42);
  assert.equal(makeHandler(store)(0, false), cached);
  const brokenStore = { ...store, getPlaybackPosition: () => { throw new Error('storage'); } };
  assert.equal(makeHandler(brokenStore)(0, true), cached);
});

test('playlist navigation wraps, skips missing and completed items, and peeks without moving or consuming bookmarks', () => {
  const body = ITERATOR.split('private function adjacent(')[1]
    .split('as Media.Content or Null {')[1].split('\n    }')[0]
    .replaceAll('.size()', '.length');
  const invoked = [];
  const completed = new Set(['b']);
  const refs = ['a', 'b', 'c'];
  const store = {hideCompleted: () => true, isCompleted: id => completed.has(id)};
  const contentAt = (i, resume) => {
    invoked.push([refs[i], resume]);
    if (refs[i] === 'c') return {id: 'c', position: resume ? 95 : 0};
    return {id: refs[i], position: resume ? 10 : 0};
  };
  const make = new Function('mPlaylist', 'MinRadioStore', 'contentAt', 'applyArtwork',
    'let mIndex=0; return { adjacent: function(step, advance) {' + body +
    '}, index: () => mIndex };');
  const iter = make(refs, store, contentAt, () => {});
  assert.deepEqual(iter.adjacent(1, false), {id:'c', position:95});
  assert.equal(iter.index(), 0);
  assert.deepEqual(iter.adjacent(1, true), {id:'c', position:95});
  assert.equal(iter.index(), 2);
  assert.equal(iter.adjacent(1, true).id, 'a');
  assert.equal(iter.index(), 0);
  assert.ok(invoked.every(([, resume]) => resume));
  const one = make(['a'], store, contentAt, () => {});
  assert.equal(one.adjacent(1, true), null);
  const broken = make(refs, {hideCompleted: () => false, isCompleted: () => false},
    () => null, () => {});
  assert.equal(broken.adjacent(1, true), null);
  assert.equal(broken.index(), 0);
});

test('completed events are recorded independently from the playback bookmark', () => {
  const { emit, positions, store } = watchEvents([['a', 250]]);
  emit('START', 0);
  emit('COMPLETE', 300);
  assert.equal(positions.has('a'), false);
  assert.equal(store.completed.has('a'), true);
  emit('STOP', 300);
  assert.equal(store.completed.has('a'), true);
  emit('START', 0);
  assert.equal(store.completed.has('a'), false);
});

test('duration metadata applies only to the exact ordered playlist and ignores stale snapshots', () => {
  const body = SYNC.split('private function parseDurations(')[1].split('as Void {')[1]
    .split('\n    }')[0]
    .replaceAll('.size()', '.length')
    .replace('!tokens[0].toString().equals("v1")', "tokens[0].toString() !== 'v1'")
    .replace('{} as Dictionary', '{}')
    .replace('mQueue[i] as Dictionary', 'mQueue[i]')
    .replace('!key.equals(entry["key"].toString())', "key !== entry['key'].toString()")
    .replace('tokens[2 + i * 2].toString().toNumber()', "Number(tokens[2 + i * 2])");
  const make = new Function('line', 'mQueue', `
    let mDurationsValid=false, mDurations={};
    const splitBy = (text, sep) => text.split(sep).filter(Boolean);
    function run() { ${body} }
    run();
    return {mDurationsValid, mDurations};
  `);
  const queue = [{key:'sr:12'}, {key:'itunes:34'}];
  assert.deepEqual(make('v1\tsr:12\t1800\titunes:34\t2400', queue),
    {mDurationsValid:true, mDurations:{'sr:12':1800,'itunes:34':2400}});
  assert.equal(make('v1\tsr:12\t1800\titunes:35\t2400', queue).mDurationsValid, false);
  assert.equal(make('v1\tsr:12\t1800', queue).mDurationsValid, false);
  assert.deepEqual(make('v1\tsr:12\t0\titunes:34\t2400', queue).mDurations,
    {'itunes:34':2400});
  assert.match(SYNC, /parseDurations\(lines\[lines\.size\(\) - 2\]/);
  assert.match(SYNC, /if \(mDurationsValid\) \{ fetchNext\(\); \}/);
});

test('the watch-only completed setting filters visible episodes and keeps cached audio', () => {
  const body = STORE.split('function getVisibleQueueRefIds()')[1]
    .split('as Array {')[1].split('\n    }')[0]
    .replaceAll('.size()', '.length')
    .replace('[] as Array', '[]')
    .replaceAll('.add(', '.push(');
  const evaluate = new Function('getQueueRefIds', 'hideCompleted', 'isCompleted', body);
  const refs = ['a', 'b', 'c'];
  assert.deepEqual(evaluate(() => refs, () => false, id => id === 'b'), refs);
  assert.deepEqual(evaluate(() => refs, () => true, id => id === 'b'), ['a','c']);
  assert.deepEqual(refs, ['a','b','c'], 'phone queue and downloaded records are untouched');
});

test('playlist progress bars show known partial and completed states without guessing missing duration', () => {
  const piece = PLAYBACK.split('if (mEpisodeRef != null && available > 0) {')[1]
    .split('\n        }\n    }')[0]
    .replaceAll('position.toFloat()', 'position')
    .replaceAll('duration.toFloat()', 'duration')
    .replace('(available * fraction).toNumber()', 'Math.floor(available * fraction)');
  const draw = new Function('MinRadioStore', 'dc', 'Graphics',
    'let mEpisodeRef="a", available=100, textX=0; ' + piece);
  const bars = (complete, duration, pos) => {
    const rects = [];
    const store = {isCompleted:()=>complete, getDuration:()=>duration, getPlaybackPosition:()=>pos};
    const dc = {getHeight:()=>100, setColor:()=>{}, fillRectangle:(x,y,w,h)=>rects.push(w), drawText:(x,y,f,text)=>rects.push(text)};
    draw(store, dc, {COLOR_DK_GRAY:0, COLOR_TRANSPARENT:0, COLOR_WHITE:1, FONT_XTINY:0, TEXT_JUSTIFY_LEFT:0, TEXT_JUSTIFY_VCENTER:0});
    return rects;
  };
  assert.deepEqual(bars(false, 100, 25), [100, 25]);
  assert.deepEqual(bars(true, 0, 0), [100, 100]);
  assert.deepEqual(bars(false, 0, 25), [100]);
  assert.deepEqual(bars(false, 100, 150), [100, 100]);
});

test('playback callbacks feed the playlist bar for the reported seven-minute episode', () => {
  const { emit, positions, store } = watchEvents([]);
  const piece = PLAYBACK.split('if (mEpisodeRef != null && available > 0) {')[1]
    .split('\n        }\n    }')[0]
    .replaceAll('position.toFloat()', 'position')
    .replaceAll('duration.toFloat()', 'duration')
    .replace('(available * fraction).toNumber()', 'Math.floor(available * fraction)');
  const draw = new Function('MinRadioStore', 'dc', 'Graphics',
    'let mEpisodeRef="a", available=100, textX=0; ' + piece);
  const widths = () => {
    const rects = [];
    const watchStore = { isCompleted: ref => store.completed.has(ref),
      getDuration: () => 415, getPlaybackPosition: ref => positions.get(ref) || 0 };
    const dc = {getHeight: () => 100, setColor: () => {},
      fillRectangle: (x, y, w) => rects.push(w)};
    draw(watchStore, dc, {COLOR_DK_GRAY: 0, COLOR_TRANSPARENT: 0});
    return rects;
  };
  emit('START', 0);
  emit('PLAYBACK_NOTIFY', 83);
  assert.deepEqual(widths(), [100, 20], '83 seconds of 415 shows 20%');
  emit('PAUSE', 83);
  assert.deepEqual(widths(), [100, 20], 'opening the list after pause preserves progress');
  emit('RESUME', 83);
  emit('PLAYBACK_NOTIFY', 413);
  assert.deepEqual(widths(), [100, 99], 'near-end position shows near-full progress');
  emit('COMPLETE', 415);
  assert.deepEqual(widths(), [100, 100], 'completion shows full progress');
  assert.equal(store.completed.has('a'), true);
});

test('a zero-position stop or track change does not erase the last paused bookmark', () => {
  const { emit, positions } = watchEvents([['a', 200]]);
  emit('START', 0);
  emit('PAUSE', 230);
  emit('PAUSE', 0);
  emit('SKIP_NEXT', 0);
  emit('STOP', 0);
  assert.equal(positions.get('a'), 230);
  emit('SKIP_BACKWARD', 0);
  assert.equal(positions.has('a'), false);
});

test('playlist progress indicator stays inside the item and is visible', () => {
  assert.match(PLAYBACK, /var barY = dc\.getHeight\(\) - 13/);
  assert.match(PLAYBACK, /dc\.fillRectangle\(textX, barY, available, 6\)/);
  assert.match(PLAYBACK, /dc\.fillRectangle\(textX, barY, filled, 6\)/);
});

test('pause, zero-position next event, peek and next preserve the target episode bookmark', () => {
  const events = watchEvents([['b', 500]]);
  events.emit('START', 0, 'b');
  events.emit('PAUSE', 530, 'b');
  events.emit('SKIP_NEXT', 0, 'b');
  events.emit('START', 0, 'a');
  const body = ITERATOR.split('private function adjacent(')[1]
    .split('as Media.Content or Null {')[1].split('\n    }')[0]
    .replaceAll('.size()', '.length');
  const ref = {id:'b'};
  const make = new Function('mPlaylist', 'MinRadioStore', 'contentAt', 'applyArtwork',
    'let mIndex=0; return { adjacent: function(step, advance) {' + body +
    '}, index: () => mIndex };');
  const iter = make(['a','b'], {hideCompleted:()=>false, isCompleted:()=>false},
    (index, allowResume) => ({ref, position: allowResume ? (events.positions.get('b') || 0) : 0}), () => {});
  assert.equal(iter.adjacent(1, false).position, 530);
  assert.equal(iter.index(), 0);
  assert.equal(iter.adjacent(1, true).position, 530);
  assert.equal(iter.index(), 1);
});

test('the current watch beta has a distinct provider name from the old installation', () => {
  const strings = read('garmin/resources/strings/strings.xml');
  assert.match(strings, /<string id="AppName">Min Radio watch<\/string>/);
});
