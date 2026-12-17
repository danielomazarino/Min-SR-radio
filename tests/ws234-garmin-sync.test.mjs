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
  assert.match(MANIFEST, /version="1\.10\.0"/);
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
  assert.match(ITERATOR, /MinRadioStore\.getQueueRefIds\(\)/);
  assert.match(CONTENT, /function resetContentIterator\(\)/);
  assert.match(CONTENT, /mIterator = new ContentIterator\(null\)/);
  assert.match(PLAYBACK, /MinRadioStore\.getQueueRefIds\(\)/);
  assert.match(PLAYBACK, /refs\[\(selected \+ i\) % refs\.size\(\)\]/);
  assert.match(ITERATOR, /profile\.skipPreviousThreshold = 4/);
  // Configurable skip interval (15/30/45/60 s). SUPERSEDED in 1.5: the 1.4
  // custom 48x48 SystemButton replacement was suspected in the two-play-button
  // regression, so 1.5 lets Garmin draw its native skip controls and applies
  // the chosen interval through the profile deltas.
  assert.match(STORE, /function getSkipInterval\(\)/);
  assert.match(STORE, /function setSkipInterval\(seconds as Number\)/);
  assert.ok(!/SkipButton/.test(ITERATOR), '1.5 uses native skip controls, not custom SystemButton icons');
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
  assert.match(manifest, /id="a37031ddc99046db93fac17f794fcd12"/);
  assert.match(manifest, /version="1\.10\.0"/);

  const menuClass = /class PlaybackMenu extends WatchUi\.Menu2[\s\S]*?class ConfigurePlaybackDelegate/.exec(PLAYBACK)?.[0] || '';
  assert.match(menuClass, /function onShow\(\) as Void \{[\s\S]*?deleteItem\(0\)[\s\S]*?fill\(\);[\s\S]*?Menu2\.onShow\(\);/);
  assert.match(menuClass, /var downloads = MinRadioStore\.getDownloads\(\);/);
  assert.match(menuClass, /add\(new WatchUi\.MenuItem\("Playlist", countLabel, "playlist", null\)\)/);
  assert.match(menuClass, /add\(new WatchUi\.MenuItem\("Settings", "Skip interval", "settings", null\)\)/);
  assert.match(menuClass, /add\(new WatchUi\.MenuItem\("Sync", "Get playlist from phone", "sync", null\)\)/);
  assert.match(PLAYBACK, /if \(key\.equals\("playlist"\)\) \{\s*pushPlaylistMenu\(\);/);
  assert.match(PLAYBACK, /else if \(key\.equals\("settings"\)\) \{\s*pushSettingsMenu\(\);/);
  assert.match(PLAYBACK, /else if \(key\.equals\("sync"\)\) \{\s*Communications\.startSync\(\);/);

  // Playlist submenu holds episodes with artwork icons + Play all.
  const playlistMenu = /private function pushPlaylistMenu\(\)[\s\S]*?WatchUi\.pushView\(menu, new ConfigurePlaylistDelegate\(\)/.exec(PLAYBACK)?.[0] || '';
  assert.match(playlistMenu, /new WatchUi\.Menu2\(\{:title => "Playlist"\}\)/);
  assert.match(playlistMenu, /new WatchUi\.MenuItem\("Play all", "Every downloaded episode", "all", null\)/);
  assert.match(playlistMenu, /new WatchUi\.MenuItem\("No episodes yet", "Use Sync to add episodes", "noop", null\)/);
  assert.match(playlistMenu, /menu\.addItem\(playlistItem\(/);
  assert.match(PLAYBACK, /private function playlistItem\(label as String, sub as String or Null, refId as String\)[\s\S]*?var art = MinRadioStore\.getArtworkBitmap\(refId\);[\s\S]*?return new WatchUi\.MenuItem\(label, sub, refId, \{:icon => art\}\);/);
  assert.match(PLAYBACK, /class ConfigurePlaylistDelegate extends WatchUi\.Menu2InputDelegate/);
  const settingsMenu = /private function pushSettingsMenu\(\)[\s\S]*?WatchUi\.pushView\(menu, new ConfigureSettingsDelegate\(skipItem\)/.exec(PLAYBACK)?.[0] || '';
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
  // SUPERSEDED in 1.10 (WS242): a normal start-at-zero still returns plain
  // cached Content, while an episode with a saved position uses ActiveContent
  // only for its first hand-off so the player begins at that position.
  assert.match(ITERATOR, /if \(allowResume && mResumePending && mResumeRefId != null/);
  assert.match(ITERATOR, /new Media\.ActiveContent\(ref, md, mResumePos\)/);
  assert.match(ITERATOR, /function get\(\)[\s\S]*?contentAt\(mIndex, true\)/);
  assert.match(ITERATOR, /function next\(\)[\s\S]*?clearResume\(\)[\s\S]*?contentAt\(mIndex, false\)/);
  assert.match(ITERATOR, /function peekNext\(\)[\s\S]*?contentAt\(i, false\)/);
  // NEXT leads (the watch's lower-left hotkey); PLAYBACK is Garmin's own
  // hardware control and is omitted so it cannot duplicate.
  assert.match(ITERATOR, /profile\.playbackControls = \[\s*Media\.PLAYBACK_CONTROL_NEXT,\s*Media\.PLAYBACK_CONTROL_PREVIOUS,\s*Media\.PLAYBACK_CONTROL_SKIP_FORWARD,\s*Media\.PLAYBACK_CONTROL_SKIP_BACKWARD,/);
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
  assert.match(PLAYBACK, /new ConfigureSettingsDelegate\(skipItem\)/);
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
  // The native controls stay plain after removing the custom 48x48 override.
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

test('WS242: a saved episode is handed to the player with its start position', () => {
  assert.match(ITERATOR, /var saved = MinRadioStore\.getPlaybackPosition\(startRef\);/);
  assert.match(ITERATOR, /mResumePos = saved;\s*mResumePending = true;/);
  assert.match(ITERATOR, /private function contentAt\(index as Number, allowResume as Boolean\)/);
  assert.match(ITERATOR, /var md = content\.getMetadata\(\);\s*if \(md == null\) \{\s*md = new Media\.ContentMetadata\(\);\s*\}\s*var resumed = new Media\.ActiveContent\(ref, md, mResumePos\);/);
  assert.match(ITERATOR, /mResumeAppliedRef = refId;\s*mResumeAppliedPos = mResumePos;\s*return resumed;/);
  assert.match(ITERATOR, /catch \(e\) \{\s*\/\/ Construction failed[\s\S]*?\}\s*\}\s*return content;/);
  assert.match(ITERATOR, /function resumeStartFor\(refId as Object\) as Number/);
  assert.match(ITERATOR, /mResumePending = false;\s*try \{/);
  assert.match(ITERATOR, /function next\(\)[\s\S]*?clearResume\(\)/);
  assert.match(ITERATOR, /function previous\(\)[\s\S]*?clearResume\(\)/);
});

test('WS242: pause, stop, skip, periodic notify and completion update saved positions', () => {
  assert.match(CONTENT, /private const WRITE_THRESHOLD = 10;/);
  assert.match(CONTENT, /private function saveProgress\(refKey as String, position as Number, force as Boolean\)/);
  assert.match(CONTENT, /MinRadioStore\.setPlaybackPosition\(refKey, position\);/);
  assert.match(CONTENT, /songEvent == Media\.SONG_EVENT_PAUSE[\s\S]*?songEvent == Media\.SONG_EVENT_STOP[\s\S]*?SONG_EVENT_SKIP_NEXT[\s\S]*?SONG_EVENT_SKIP_PREVIOUS/);
  assert.match(CONTENT, /if \(!isCheckpoint && songEvent != Media\.SONG_EVENT_PLAYBACK_NOTIFY\)/);
  assert.match(CONTENT, /if \(raw < 0\) \{/);
  assert.match(CONTENT, /if \(songEvent == Media\.SONG_EVENT_COMPLETE\) \{\s*MinRadioStore\.clearPlaybackPosition\(refKey\);/);
  assert.match(CONTENT, /mResumeOffset = \(raw \+ 2 < mResumeStart\) \? mResumeStart : 0;/);
  assert.match(CONTENT, /mLastSavedPos = resumeStart;/);
});
