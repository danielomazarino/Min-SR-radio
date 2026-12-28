// Persistent state in the Garmin object store.
//   downloads — { episodeKey => { episodeId, refId, title, programName } }
//   queueOrder — ordered array of episodeKey values (the phone playlist order)
//   playlist  — optional array of refIds selected in Configure Playback
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;

module MinRadioStore {
    const KEY_DOWNLOADS = "downloads";
    const KEY_PLAYLIST = "playlist";
    const KEY_QUEUE_ORDER = "queueOrder";
    const KEY_LAST_EPISODE = "lastEpisode";

    function lastEpisode() as String or Null {
        var ref = Application.Storage.getValue(KEY_LAST_EPISODE);
        return (ref instanceof String) ? ref.toString() : null;
    }

    function rememberEpisode(ref as String) as Void {
        Application.Storage.setValue(KEY_LAST_EPISODE, ref);
    }

    const KEY_PLAYBACK_POSITIONS = "playbackPositions";

    function getDownloads() as Dictionary {
        var v = Application.Storage.getValue(KEY_DOWNLOADS);
        if (v instanceof Dictionary) {
            return v as Dictionary;
        }
        return {} as Dictionary;
    }

    function saveDownloads(d as Dictionary) as Void {
        Application.Storage.setValue(KEY_DOWNLOADS, d);
    }

    function getDownload(key as String) as Dictionary or Null {
        var d = getDownloads();
        if (d.hasKey(key)) {
            var v = d[key];
            if (v instanceof Dictionary) {
                return v as Dictionary;
            }
        }
        return null;
    }

    function setDownload(key as String, info as Dictionary) as Void {
        var d = getDownloads();
        d[key] = info;
        saveDownloads(d);
    }

    function findDownloadByRefId(refId as Object) as Dictionary or Null {
        var d = getDownloads();
        var keys = d.keys();
        var target = refId.toString();
        for (var i = 0; i < keys.size(); i++) {
            var info = d[keys[i]];
            if (info instanceof Dictionary && info["refId"] != null
                    && info["refId"].toString().equals(target)) {
                return info as Dictionary;
            }
        }
        return null;
    }

    // All downloaded refIds in playlist order (falls back to download order).
    function getQueueRefIds() as Array {
        var out = [] as Array;
        var keys = getQueueOrder();
        if (keys != null) {
            for (var i = 0; i < keys.size(); i++) {
                var info = getDownload(keys[i].toString());
                if (info != null && info["refId"] != null) {
                    out.add(info["refId"].toString());
                }
            }
        } else {
            var downloads = getDownloads();
            var dkeys = downloads.keys();
            for (var i = 0; i < dkeys.size(); i++) {
                var info = downloads[dkeys[i]];
                if (info instanceof Dictionary && info["refId"] != null) {
                    out.add(info["refId"].toString());
                }
            }
        }
        return out;
    }

    function getVisibleQueueRefIds() as Array {
        var refs = getQueueRefIds();
        if (!hideCompleted()) { return refs; }
        var visible = [] as Array;
        for (var i = 0; i < refs.size(); i++) {
            if (!isCompleted(refs[i])) { visible.add(refs[i]); }
        }
        return visible;
    }

    function getQueueOrder() as Array or Null {
        var v = Application.Storage.getValue(KEY_QUEUE_ORDER);
        if (v instanceof Array) {
            return v as Array;
        }
        return null;
    }

    // Artwork bitmap for one downloaded episode, keyed by its content ref ID.
    function artworkKey(refId as Object) as String {
        return "artwork:" + refId.toString();
    }

    function setArtwork(refId as Object, artwork as Object) as Void {
        Application.Storage.setValue(artworkKey(refId), artwork);
    }

    function getArtwork(refId as Object) as Object or Null {
        return Application.Storage.getValue(artworkKey(refId));
    }

    // Stored artwork as a drawable/player bitmap, or null if none is saved.
    function getArtworkBitmap(refId as Object) as Graphics.BitmapType or Null {
        var art = getArtwork(refId);
        if (art == null) {
            return null;
        }
        try {
            return art as Graphics.BitmapType;
        } catch (e) {
            return null;
        }
    }

    function deleteArtwork(refId as Object) as Void {
        Application.Storage.deleteValue(artworkKey(refId));
    }

    const KEY_SKIP_INTERVAL = "skipInterval";

    function getSkipInterval() as Number {
        var v = Application.Storage.getValue(KEY_SKIP_INTERVAL);
        if (v instanceof Number) {
            var seconds = v as Number;
            if (seconds == 15 || seconds == 30 || seconds == 45 || seconds == 60) {
                return seconds;
            }
        }
        return 30;
    }

    function setSkipInterval(seconds as Number) as Void {
        if (seconds == 15 || seconds == 30 || seconds == 45 || seconds == 60) {
            Application.Storage.setValue(KEY_SKIP_INTERVAL, seconds);
        }
    }

    function setQueueOrder(keys as Array) as Void {
        Application.Storage.setValue(KEY_QUEUE_ORDER, keys);
    }

    function getPlaylist() as Array or Null {
        var v = Application.Storage.getValue(KEY_PLAYLIST);
        if (v instanceof Array) {
            return v as Array;
        }
        return null;
    }

    function setPlaylist(list as Array) as Void {
        Application.Storage.setValue(KEY_PLAYLIST, list);
    }

    function clearPlaylist() as Void {
        Application.Storage.deleteValue(KEY_PLAYLIST);
    }

    const KEY_DURATIONS = "episodeDurations";
    function getDuration(refId as Object) as Number {
        var value = Application.Storage.getValue(KEY_DURATIONS);
        if (value instanceof Dictionary && value.hasKey(refId.toString())) {
            var seconds = value[refId.toString()];
            if (seconds instanceof Number && seconds > 0) { return seconds; }
        }
        return 0;
    }
    function setDuration(refId as Object, seconds as Number) as Void {
        var value = Application.Storage.getValue(KEY_DURATIONS);
        var all = value instanceof Dictionary ? value as Dictionary : {} as Dictionary;
        var key = refId.toString();
        if (seconds > 0) { all[key] = seconds; }
        else if (all.hasKey(key)) { all.remove(key); }
        Application.Storage.setValue(KEY_DURATIONS, all);
    }

    const KEY_COMPLETED = "completedEpisodes";
    const KEY_HIDE_COMPLETED = "hideCompleted";

    function hideCompleted() as Boolean {
        try { return Application.Storage.getValue(KEY_HIDE_COMPLETED) == true; }
        catch (e) { return false; }
    }

    function setHideCompleted(value as Boolean) as Void {
        Application.Storage.setValue(KEY_HIDE_COMPLETED, value);
    }

    function isCompleted(refId as Object) as Boolean {
        try {
            var value = Application.Storage.getValue(KEY_COMPLETED);
            return value instanceof Dictionary && value.hasKey(refId.toString());
        } catch (e) { return false; }
    }

    function setCompleted(refId as Object, completed as Boolean) as Void {
        var value = Application.Storage.getValue(KEY_COMPLETED);
        var all = value instanceof Dictionary ? value as Dictionary : {} as Dictionary;
        var key = refId.toString();
        if (completed) {
            all[key] = true;
        } else if (all.hasKey(key)) {
            all.remove(key);
        }
        Application.Storage.setValue(KEY_COMPLETED, all);
    }

    // Per-episode playback positions, keyed by the downloaded ContentRef id.
    // Stored in Application.Storage so they survive a watch shutdown or battery
    // loss between listening sessions.
    function getPlaybackPositions() as Dictionary {
        var v = Application.Storage.getValue(KEY_PLAYBACK_POSITIONS);
        if (v instanceof Dictionary) {
            return v as Dictionary;
        }
        return {} as Dictionary;
    }

    function getPlaybackPosition(refId as Object) as Number {
        var positions = getPlaybackPositions();
        var key = refId.toString();
        if (positions.hasKey(key)) {
            var value = positions[key];
            if (value instanceof Number && (value as Number) > 0) {
                return value as Number;
            }
        }
        return 0;
    }

    function setPlaybackPosition(refId as Object, seconds as Number) as Void {
        if (seconds <= 0) {
            // Reset the offset without forgetting which episode is playing.
            var existing = getPlaybackPositions();
            if (existing.hasKey(refId.toString())) {
                existing.remove(refId.toString());
                Application.Storage.setValue(KEY_PLAYBACK_POSITIONS, existing);
            }
            return;
        }
        var positions = getPlaybackPositions();
        positions[refId.toString()] = seconds.toNumber();
        Application.Storage.setValue(KEY_PLAYBACK_POSITIONS, positions);
    }

    function clearPlaybackPosition(refId as Object) as Void {
        var positions = getPlaybackPositions();
        var key = refId.toString();
        var last = lastEpisode();
        if (last != null && last.equals(key)) {
            Application.Storage.deleteValue(KEY_LAST_EPISODE);
        }
        if (positions.hasKey(key)) {
            positions.remove(key);
            Application.Storage.setValue(KEY_PLAYBACK_POSITIONS, positions);
        }
    }
}
