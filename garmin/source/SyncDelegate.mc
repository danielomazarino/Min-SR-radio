import Toybox.Communications;
import Toybox.Lang;
import Toybox.Media;

// Reads the queue the Min Radio app published to the relay topic and downloads
// the latest episode of each entry. SR entries are resolved through SR's open
// episodes API; iTunes entries already carry the latest episode URL from the
// phone page (the watch cannot parse Apple's text/javascript JSON).
class SyncDelegate extends Communications.SyncDelegate {
    private var mQueue as Array;
    private var mIndex as Number;

    function initialize() {
        SyncDelegate.initialize();
        mQueue = [];
        mIndex = 0;
    }

    function isSyncNeeded() as Boolean {
        // The queue lives in the relay; onStartSync fetches it and reports
        // "No queue sent from Min Radio" when it is empty.
        return true;
    }

    function onStartSync() as Void {
        mQueue = [];
        mIndex = 0;
        Communications.notifySyncProgress(0);
        fetchQueue();
    }

    function onStopSync() as Void {
        Communications.cancelAllRequests();
        Communications.notifySyncComplete(null);
    }

    private function fetchQueue() as Void {
        var url = MinRadioConst.RELAY_BASE + "/" + MinRadioConst.QUEUE_TOPIC + "/raw";
        var params = { "poll" => 1, "since" => "all" };
        var options = {
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_TEXT_PLAIN,
            :context => "queue",
        };
        Communications.makeWebRequest(url, params, options, method(:onQueueResponse));
    }

    private function onQueueResponse(responseCode as Number, data as Communications.ContentType or Null, context as Object) as Void {
        if (responseCode != 200 || data == null || !(data instanceof String)) {
            Communications.notifySyncComplete("Could not reach the Min Radio queue");
            return;
        }
        var line = lastLine(data as String);
        if (line == null || line.length() == 0) {
            Communications.notifySyncComplete("No queue sent from Min Radio");
            return;
        }
        mQueue = parseQueue(line);
        if (mQueue.size() == 0) {
            Communications.notifySyncComplete("The Min Radio queue is empty");
            return;
        }
        fetchNext();
    }

    private function splitBy(text as String, sep as String) as Array {
        var out = [] as Array;
        var rest = text;
        while (rest != null && rest.length() > 0) {
            var idx = rest.find(sep);
            if (idx == null) {
                out.add(rest);
                break;
            }
            if (idx > 0) {
                out.add(rest.substring(0, idx));
            }
            rest = rest.substring(idx + 1, rest.length());
        }
        return out;
    }

    private function lastLine(text as String) as String or Null {
        var lines = splitBy(text, "\n");
        for (var i = lines.size() - 1; i >= 0; i--) {
            var s = lines[i].toString();
            if (s.length() > 0) {
                return s;
            }
        }
        return null;
    }

    private function parseQueue(payload as String) as Array {
        var out = [] as Array;
        var tokens = splitBy(payload, "\t");
        if (tokens.size() == 0 || !tokens[0].equals("v1")) {
            return out;
        }
        var i = 1;
        while (i < tokens.size()) {
            var kind = tokens[i];
            if (kind.equals("sr") && i + 1 < tokens.size()) {
                var id = tokens[i + 1].toString();
                out.add({ "provider" => "sr", "programId" => id, "key" => id });
                i += 2;
            } else if (kind.equals("it") && i + 6 < tokens.size()) {
                out.add({
                    "provider" => "itunes",
                    "key" => tokens[i + 1].toString(),
                    "episodeId" => tokens[i + 2].toString(),
                    "title" => tokens[i + 3].toString(),
                    "programName" => tokens[i + 4].toString(),
                    "audioUrl" => tokens[i + 5].toString(),
                    "encoding" => tokens[i + 6].toString(),
                });
                i += 7;
            } else {
                break;
            }
        }
        return out;
    }

    private function progressPercent() as Number {
        if (mQueue.size() == 0) {
            return 100;
        }
        return (100 * mIndex) / mQueue.size();
    }

    private function fetchNext() as Void {
        if (mIndex >= mQueue.size()) {
            cleanup();
            Communications.notifySyncProgress(100);
            Communications.notifySyncComplete(null);
            return;
        }
        var entry = mQueue[mIndex] as Dictionary;
        if (entry["provider"].equals("itunes")) {
            startItunesEntry(entry);
            return;
        }
        var programId = entry["programId"];
        var params = {
            "programid" => programId,
            "size" => 1,
            "format" => "json",
        };
        var options = {
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON,
            :context => entry,
        };
        Communications.makeWebRequest(MinRadioConst.EPISODES_API, params, options, method(:onEpisodes));
    }

    private function startItunesEntry(entry as Dictionary) as Void {
        var programId = entry["key"].toString();
        var episodeId = entry["episodeId"].toString();
        var existing = MinRadioStore.getDownload(programId);
        if (existing != null && existing["episodeId"] != null && existing["episodeId"].equals(episodeId)) {
            advance();
            return;
        }
        var encoding = Media.ENCODING_MP3;
        if (entry["encoding"].toString().equals("m4a")) {
            encoding = Media.ENCODING_M4A;
        }
        var pending = {
            "programId" => programId,
            "episodeId" => episodeId,
            "title" => entry["title"],
            "programName" => entry["programName"],
            "oldRefId" => existing == null ? null : existing["refId"],
        };
        startAudio(entry["audioUrl"].toString(), encoding, pending);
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
        var entry = context as Dictionary;
        var programId = entry["programId"].toString();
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
        startAudio(audioUrl, encoding, pending);
    }

    private function startAudio(audioUrl as String, encoding as Media.Encoding, pending as Dictionary) as Void {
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
        var downloads = MinRadioStore.getDownloads();
        var keys = downloads.keys();
        var active = [] as Array;
        for (var i = 0; i < mQueue.size(); i++) {
            var entry = mQueue[i] as Dictionary;
            active.add(entry["key"]);
        }
        var changed = false;
        for (var i = 0; i < keys.size(); i++) {
            var programId = keys[i];
            if (active.indexOf(programId) == -1) {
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
