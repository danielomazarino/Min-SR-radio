// Persistent state in the Garmin object store.
//   syncSpec  — comma-separated SR programme ids chosen on the phone page
//   downloads — { programId => { episodeId, refId, title, programName } }
//   playlist  — optional array of refIds selected in Configure Playback
import Toybox.Application;
import Toybox.Lang;

module MinRadioStore {
    const KEY_SYNC_SPEC = "syncSpec";
    const KEY_DOWNLOADS = "downloads";
    const KEY_PLAYLIST = "playlist";

    function getSyncSpec() as String or Null {
        var v = Application.Storage.getValue(KEY_SYNC_SPEC);
        if (v instanceof String) {
            return v as String;
        }
        return null;
    }

    function setSyncSpec(spec as String) as Void {
        Application.Storage.setValue(KEY_SYNC_SPEC, spec);
    }

    function clearSyncSpec() as Void {
        Application.Storage.deleteValue(KEY_SYNC_SPEC);
        Application.Storage.deleteValue(KEY_PLAYLIST);
    }

    // Split "2519,909,2024" into an Array<String>; null when nothing is chosen.
    function getSyncIds() as Array or Null {
        var spec = getSyncSpec();
        if (spec == null || spec.length() == 0) {
            return null;
        }
        var ids = [] as Array;
        var rest = spec;
        while (rest != null && rest.length() > 0) {
            var idx = rest.find(",");
            var part = null;
            if (idx == null) {
                part = rest;
                rest = "";
            } else {
                part = rest.substring(0, idx);
                rest = rest.substring(idx + 1, rest.length());
            }
            if (part != null && part.length() > 0) {
                ids.add(part);
            }
        }
        return ids.size() > 0 ? ids : null;
    }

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

    function getDownload(programId as String) as Dictionary or Null {
        var d = getDownloads();
        if (d.hasKey(programId)) {
            var v = d[programId];
            if (v instanceof Dictionary) {
                return v as Dictionary;
            }
        }
        return null;
    }

    function setDownload(programId as String, info as Dictionary) as Void {
        var d = getDownloads();
        d[programId] = info;
        saveDownloads(d);
    }

    function findDownloadByRefId(refId as Object) as Dictionary or Null {
        var d = getDownloads();
        var keys = d.keys();
        for (var i = 0; i < keys.size(); i++) {
            var info = d[keys[i]];
            if (info instanceof Dictionary && info["refId"] != null && info["refId"].equals(refId)) {
                return info as Dictionary;
            }
        }
        return null;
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
}
