import Toybox.Communications;
import Toybox.Lang;
import Toybox.Media;

// Syncs the latest episode of every podcast selected in Min Radio on the phone.
// The watch talks directly to Sveriges Radio's public API and audio URLs; there
// is no Min Radio account or server in this path.
class SyncDelegate extends Communications.SyncDelegate {
    private var mIds as Array;
    private var mIndex as Number;

    function initialize() {
        SyncDelegate.initialize();
        mIds = [];
        mIndex = 0;
    }

    function isSyncNeeded() as Boolean {
        var ids = MinRadioStore.getSyncIds();
        return ids != null && ids.size() > 0;
    }

    function onStartSync() as Void {
        var ids = MinRadioStore.getSyncIds();
        if (ids == null || ids.size() == 0) {
            Communications.notifySyncComplete(null);
            return;
        }
        mIds = ids;
        mIndex = 0;
        Communications.notifySyncProgress(0);
        fetchNext();
    }

    function onStopSync() as Void {
        Communications.cancelAllRequests();
        Communications.notifySyncComplete(null);
    }

    private function progressPercent() as Number {
        if (mIds.size() == 0) {
            return 100;
        }
        return (100 * mIndex) / mIds.size();
    }

    private function fetchNext() as Void {
        if (mIndex >= mIds.size()) {
            cleanup();
            Communications.notifySyncProgress(100);
            Communications.notifySyncComplete(null);
            return;
        }
        var programId = mIds[mIndex];
        var params = {
            "programid" => programId,
            "size" => 1,
            "format" => "json",
        };
        var options = {
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON,
            :context => programId,
        };
        Communications.makeWebRequest(MinRadioConst.EPISODES_API, params, options, method(:onEpisodes));
    }

    private function onEpisodes(responseCode as Number, data as Communications.ContentType or Null, context as Object) as Void {
        if (responseCode != 200 || data == null || !(data instanceof Dictionary)) {
            Communications.notifySyncComplete("Could not fetch from Sveriges Radio (" + responseCode + ")");
            return;
        }
        var payload = data as Dictionary;
        if (!payload.hasKey("episodes")) {
            Communications.notifySyncComplete("Unexpected answer from Sveriges Radio");
            return;
        }
        var episodes = payload["episodes"];
        if (episodes == null || !(episodes instanceof Array) || episodes.size() == 0) {
            advance();
            return;
        }
        var ep = episodes[0];
        if (!(ep instanceof Dictionary)) {
            advance();
            return;
        }
        var epd = ep as Dictionary;
        var episodeId = "";
        if (epd.hasKey("id") && epd["id"] != null) {
            episodeId = epd["id"].toString();
        }
        var title = "";
        if (epd.hasKey("title") && epd["title"] != null) {
            title = epd["title"].toString();
        }
        var programName = "";
        if (epd.hasKey("program") && epd["program"] instanceof Dictionary) {
            var prog = epd["program"] as Dictionary;
            if (prog.hasKey("name") && prog["name"] != null) {
                programName = prog["name"].toString();
            }
        }
        var audioUrl = null;
        if (epd.hasKey("listenpodfile") && epd["listenpodfile"] instanceof Dictionary) {
            var lp = epd["listenpodfile"] as Dictionary;
            if (lp.hasKey("url") && lp["url"] != null) {
                audioUrl = lp["url"].toString();
            }
        }
        if (audioUrl == null && epd.hasKey("broadcast") && epd["broadcast"] instanceof Dictionary) {
            var bc = epd["broadcast"] as Dictionary;
            if (bc.hasKey("broadcastfiles") && bc["broadcastfiles"] instanceof Array && bc["broadcastfiles"].size() > 0) {
                var bf = bc["broadcastfiles"][0];
                if (bf instanceof Dictionary && bf.hasKey("url") && bf["url"] != null) {
                    audioUrl = bf["url"].toString();
                }
            }
        }
        if (audioUrl == null) {
            advance();
            return;
        }
        var programId = context.toString();
        var existing = MinRadioStore.getDownload(programId);
        if (existing != null && existing["episodeId"] != null && existing["episodeId"].equals(episodeId)) {
            // Latest episode is already on the watch.
            advance();
            return;
        }
        var encoding = Media.ENCODING_MP3;
        if (audioUrl.find(".m4a") != null || audioUrl.find(".aac") != null) {
            encoding = Media.ENCODING_M4A;
        }
        var pending = {
            "programId" => programId,
            "episodeId" => episodeId,
            "title" => title,
            "programName" => programName,
            "oldRefId" => existing == null ? null : existing["refId"],
        };
        var options = {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_AUDIO,
            :mediaEncoding => encoding,
            :context => pending,
        };
        Communications.makeWebRequest(audioUrl, null, options, method(:onAudio));
    }

    private function onAudio(responseCode as Number, data as Communications.ContentType or Null, context as Object) as Void {
        if (responseCode != 200 || data == null || !(context instanceof Dictionary)) {
            Communications.notifySyncComplete("Could not download the episode");
            return;
        }
        var ctx = context as Dictionary;
        // An audio response hands back a Media.ContentRef, not bytes (the SDK's
        // callback type union does not list it, so recover it by cast).
        var contentRef = data as Media.ContentRef;
        if (!(contentRef instanceof Media.ContentRef)) {
            Communications.notifySyncComplete("Could not store the episode");
            return;
        }
        var refId = contentRef.getId();
        if (refId == null) {
            Communications.notifySyncComplete("Could not store the episode");
            return;
        }
        var programId = ctx["programId"] as String;
        var oldRefId = ctx["oldRefId"];
        if (oldRefId != null && oldRefId instanceof String) {
            try {
                Media.deleteCachedItem(new Media.ContentRef(oldRefId, Media.CONTENT_TYPE_AUDIO));
            } catch (e) {
            }
        }
        try {
            var ref = new Media.ContentRef(refId, Media.CONTENT_TYPE_AUDIO);
            var content = Media.getCachedContentObj(ref);
            if (content != null) {
                var md = new Media.ContentMetadata();
                md.title = ctx["title"];
                md.artist = ctx["programName"];
                md.album = ctx["programName"];
                content.setMetadata(md);
            }
        } catch (e) {
        }
        var info = {
            "episodeId" => ctx["episodeId"],
            "refId" => refId,
            "title" => ctx["title"],
            "programName" => ctx["programName"],
        };
        MinRadioStore.setDownload(programId, info);
        MinRadioStore.clearPlaylist();
        advance();
    }

    private function advance() as Void {
        mIndex++;
        Communications.notifySyncProgress(progressPercent());
        fetchNext();
    }

    private function cleanup() as Void {
        var ids = MinRadioStore.getSyncIds();
        var downloads = MinRadioStore.getDownloads();
        var keys = downloads.keys();
        var changed = false;
        for (var i = 0; i < keys.size(); i++) {
            var programId = keys[i];
            if (ids == null || ids.indexOf(programId) == -1) {
                var info = downloads[programId];
                if (info instanceof Dictionary && info["refId"] != null) {
                    try {
                        Media.deleteCachedItem(new Media.ContentRef(info["refId"], Media.CONTENT_TYPE_AUDIO));
                    } catch (e) {
                    }
                }
                downloads.remove(programId);
                changed = true;
            }
        }
        if (changed) {
            MinRadioStore.saveDownloads(downloads);
        }
    }
}
